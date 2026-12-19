import React, { useState, useRef, useMemo } from 'react';
import {
  FileCode2,
  UploadCloud,
  Download,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Layers,
  Users,
  Package,
  Receipt,
  ShoppingBag,
  BookOpen,
  FileText,
  Sparkles,
  Trash2,
  Calendar,
  RotateCcw,
  X,
  GitMerge,
  ShieldAlert,
  ShieldCheck,
  Lock,
  FolderArchive,
} from 'lucide-react';
import JSZip from 'jszip';
import { AppData, UserRole } from '../../types';
import { normalizeUserRole } from '../../utils/rbac';
import { verifyExternalCompanyMatch } from '../../utils/purchaseBuyerVerification';
import {
  getSafeCompanyDisplayName,
  hasConfiguredCompanyProfile,
  sanitizeCompanyNameCandidate,
} from '../../utils/companyProfile';
import {
  countTallyImportedRecords,
  decodeTallyXmlBuffer,
  generateSampleTallyXml,
  parseTallyXmlString,
  resolveTallyImportCutoffDate,
  TallyImportCommitPayload,
  TallyImportOptions,
  TallyLastImportBatch,
  TallyParsedResult,
} from '../../utils/tallyXmlImporter';
import { getFinancialYearRange, getFinancialYearStartForDate } from '../../utils/fiscalYear';
import { findDuplicateLedgersAndParties } from '../../utils/ledgerDeduplicator';
import { buildInwardPurchaseStatsMap, getItemClosingStockValue } from '../../utils/accounting';
import { PreImportSnapshot } from '../../utils/storage';

interface TallyXmlImporterProps {
  data: AppData;
  isHindi: boolean;
  onImportTallyData: (payload: TallyImportCommitPayload) => void;
  lastTallyImportBatch?: TallyLastImportBatch | null;
  onUndoLastTallyImport?: () => void;
  onRemoveAllTallyData?: () => void;
  preImportSnapshot?: PreImportSnapshot | null;
  onRestorePreImportSnapshot?: () => void;
  onMergeDuplicateLedgers?: (selectedClusterIds?: string[], balanceStrategy?: 'KEEP_PRIMARY_OR_NONZERO' | 'SUM') => void;
  activeUserRole?: UserRole;
  onRecordAuditLog?: (action: string, details: string) => void;
}

type PreviewTab = 'SUMMARY' | 'PARTIES_ACCOUNTS' | 'ITEMS' | 'INVOICES' | 'VOUCHERS';

export const TallyXmlImporter: React.FC<TallyXmlImporterProps> = ({
  data,
  isHindi,
  onImportTallyData,
  lastTallyImportBatch,
  onUndoLastTallyImport,
  onRemoveAllTallyData,
  preImportSnapshot,
  onRestorePreImportSnapshot,
  onMergeDuplicateLedgers,
  activeUserRole = 'ADMIN',
  onRecordAuditLog,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAdminUser = normalizeUserRole(activeUserRole) === 'ADMIN';

  const [rawXmlText, setRawXmlText] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('SUMMARY');
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [overrideConfirmed, setOverrideConfirmed] = useState<boolean>(false);
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [confirmCompanyNameOverwrite, setConfirmCompanyNameOverwrite] = useState<boolean>(false);
  const [confirmUndoLast, setConfirmUndoLast] = useState<boolean>(false);
  const [confirmRemoveAll, setConfirmRemoveAll] = useState<boolean>(false);
  const [confirmRestoreSnapshot, setConfirmRestoreSnapshot] = useState<boolean>(false);
  const [binaryTallyNotice, setBinaryTallyNotice] = useState<{
    fileName: string;
    detectedExt: string;
  } | null>(null);

  const [showMergeReviewModal, setShowMergeReviewModal] = useState<boolean>(false);
  const [dismissedMergeIds, setDismissedMergeIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`hv_dismissed_merge_clusters_${data.company.id || 'default'}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [options, setOptions] = useState<TallyImportOptions>({
    skipDuplicates: true,
    updateCompanyInfo: true,
    includeAccounts: true,
    includeParties: true,
    includeItems: true,
    includeSales: true,
    includePurchases: true,
    includeVouchers: true,
    includeNotes: true,
    skipEmptyDefaultLedgers: true,
  });
  const [cutoffDateOverride, setCutoffDateOverride] = useState<string>('');

  const tallyImportedCounts = useMemo(() => countTallyImportedRecords(data), [data]);
  const dupAudit = useMemo(() => findDuplicateLedgersAndParties(data), [data]);
  const dismissedMergeSet = useMemo(() => new Set(dismissedMergeIds), [dismissedMergeIds]);
  const visibleAccountClusters = useMemo(
    () => dupAudit.accountClusters.filter(c => !dismissedMergeSet.has(c.clusterId)),
    [dupAudit.accountClusters, dismissedMergeSet]
  );
  const visiblePartyClusters = useMemo(
    () => dupAudit.partyClusters.filter(c => !dismissedMergeSet.has(c.clusterId)),
    [dupAudit.partyClusters, dismissedMergeSet]
  );
  const pendingMergeClustersCount = visibleAccountClusters.length + visiblePartyClusters.length;

  const markMergeKeepSeparate = (clusterId: string) => {
    setDismissedMergeIds(prev => {
      const next = prev.includes(clusterId) ? prev : [...prev, clusterId];
      try {
        localStorage.setItem(`hv_dismissed_merge_clusters_${data.company.id || 'default'}`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const parsedResult: TallyParsedResult | null = useMemo(() => {
    if (!rawXmlText.trim()) return null;
    return parseTallyXmlString(rawXmlText, data, options);
  }, [rawXmlText, data, options]);

  const totalToImport = useMemo(() => {
    if (!parsedResult || !parsedResult.success) return 0;
    return (
      parsedResult.accounts.length +
      parsedResult.parties.length +
      parsedResult.items.length +
      parsedResult.invoices.length +
      parsedResult.purchaseInvoices.length +
      parsedResult.vouchers.length +
      parsedResult.debitCreditNotes.length
    );
  }, [parsedResult]);

  const effectiveCutoffDate = useMemo(
    () =>
      resolveTallyImportCutoffDate(data.company, {
        cutoffDate: cutoffDateOverride || undefined,
        companyInfo: options.updateCompanyInfo ? parsedResult?.companyInfo : undefined,
        confirmCompanyNameOverwrite,
      }),
    [data.company, cutoffDateOverride, options.updateCompanyInfo, parsedResult?.companyInfo, confirmCompanyNameOverwrite]
  );

  const detectedFyHint = useMemo(() => {
    if (!parsedResult?.stats.minDate) return null;
    const minFy = getFinancialYearRange(getFinancialYearStartForDate(parsedResult.stats.minDate));
    const maxFy = parsedResult.stats.maxDate
      ? getFinancialYearRange(getFinancialYearStartForDate(parsedResult.stats.maxDate))
      : minFy;
    return minFy.label === maxFy.label ? minFy.label : `${minFy.label} – ${maxFy.label}`;
  }, [parsedResult]);

  const companyVerification = useMemo(() => {
    if (!parsedResult || !parsedResult.success) return null;
    return verifyExternalCompanyMatch({
      sourceCompanyName: parsedResult.companyInfo?.name,
      sourceCompanyGstin: parsedResult.companyInfo?.gstin,
      activeCompany: data.company,
      sourceLabel: 'Tally XML',
    });
  }, [parsedResult, data.company]);

  const hasActiveConfiguredCompany = useMemo(
    () => hasConfiguredCompanyProfile(data.company),
    [data.company]
  );

  const isCompanyMismatchBlocked = Boolean(
    companyVerification?.status === 'MISMATCH' && !(isAdminUser && overrideConfirmed)
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    setFileName(file.name);
    setImportSuccessMsg(null);
    setBinaryTallyNotice(null);
    setOverrideConfirmed(false);
    setOverrideReason('');
    setConfirmCompanyNameOverwrite(false);
    setPreviewTab('SUMMARY');

    const tallyBinaryExtMatch = lowerName.match(/\.(1800|900|tbk|tsf|rar|7z)$/);
    const isTallyBinaryFileName =
      Boolean(tallyBinaryExtMatch) ||
      /^(company|tranmgr|manager|linkmgr|stat|tstate|texcl|taccess|tbk)\./i.test(lowerName) ||
      /\.\d{3,4}$/.test(lowerName);

    if (isTallyBinaryFileName) {
      setRawXmlText('');
      setBinaryTallyNotice({
        fileName: file.name,
        detectedExt: tallyBinaryExtMatch ? `.${tallyBinaryExtMatch[1].toUpperCase()}` : 'Binary Tally File',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const result = evt.target?.result;
      if (lowerName.endsWith('.zip') && result instanceof ArrayBuffer) {
        try {
          const zip = await JSZip.loadAsync(result);
          const entries = Object.values(zip.files).filter(
            (f) => !f.dir && !f.name.startsWith('__MACOSX/')
          );
          const binEntry = entries.find((f) => /\.(1800|900|tbk|tsf)$/i.test(f.name));
          if (binEntry) {
            const extMatch = binEntry.name.match(/\.(1800|900|tbk|tsf)$/i);
            setRawXmlText('');
            setBinaryTallyNotice({
              fileName: `${file.name} (${binEntry.name})`,
              detectedExt: extMatch ? `.${extMatch[1].toUpperCase()}` : '.900 / .1800',
            });
            return;
          }
          const xmlEntry = entries.find((f) => /\.xml$/i.test(f.name));
          if (xmlEntry) {
            const xmlBuf = await xmlEntry.async('arraybuffer');
            setFileName(`${file.name} → ${xmlEntry.name}`);
            setRawXmlText(decodeTallyXmlBuffer(xmlBuf));
            return;
          }
          setRawXmlText('');
          setBinaryTallyNotice({
            fileName: file.name,
            detectedExt: '.ZIP (no .xml found)',
          });
        } catch {
          setRawXmlText('');
          setBinaryTallyNotice({
            fileName: file.name,
            detectedExt: '.ZIP Archive',
          });
        }
        return;
      }

      if (result instanceof ArrayBuffer) {
        setRawXmlText(decodeTallyXmlBuffer(result));
      } else if (typeof result === 'string') {
        setRawXmlText(result);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDownloadSampleXml = () => {
    const xml = generateSampleTallyXml();
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ERP_Sample_Masters_DayBook.xml';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleLoadSampleInPreview = () => {
    setFileName('ERP_Sample_Masters_DayBook.xml (Sample Preview)');
    setImportSuccessMsg(null);
    setBinaryTallyNotice(null);
    setOverrideConfirmed(false);
    setOverrideReason('');
    setConfirmCompanyNameOverwrite(false);
    setPreviewTab('SUMMARY');
    setRawXmlText(generateSampleTallyXml());
  };

  const handleClear = () => {
    setRawXmlText('');
    setFileName('');
    setBinaryTallyNotice(null);
    setImportSuccessMsg(null);
    setOverrideConfirmed(false);
    setOverrideReason('');
    setConfirmCompanyNameOverwrite(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const hasCompanyUpdate = Boolean(
    options.updateCompanyInfo &&
      parsedResult?.companyInfo &&
      Object.keys(parsedResult.companyInfo).length > 0
  );

  const totalUpdatesCount =
    (parsedResult?.accountOpeningUpdates?.length || 0) +
    (parsedResult?.itemStockUpdates?.length || 0) +
    (parsedResult?.partyUpdates?.length || 0);

  const previewInventoryValue = useMemo(() => {
    if (!parsedResult) return 0;
    const previewLookup = buildInwardPurchaseStatsMap({
      items: parsedResult.items,
      purchaseInvoices: parsedResult.purchaseInvoices
    } as any);
    return parsedResult.items.reduce(
      (sum, it) => sum + getItemClosingStockValue(it, previewLookup),
      0
    );
  }, [parsedResult]);

  const previewOpeningStockValue = useMemo(() => {
    if (!parsedResult) return 0;
    const accInvUpd = (parsedResult.accountOpeningUpdates || []).find((u) => u.id === 'acc_inventory');
    if (accInvUpd && accInvUpd.openingBalance > 0) return accInvUpd.openingBalance;
    return parsedResult.items.reduce(
      (sum, it) =>
        sum +
        (it.openingStockValue !== undefined
          ? Number(it.openingStockValue)
          : (Number(it.openingStock) || 0) * (Number(it.purchasePrice) || 0)),
      0
    );
  }, [parsedResult]);

  const previewSalesDiscount = useMemo(() => {
    if (!parsedResult) return 0;
    return parsedResult.invoices.reduce(
      (sum, inv) => sum + (Number(inv.totalDiscount) || 0),
      0
    );
  }, [parsedResult]);

  const handleConfirmImport = () => {
    if (
      !parsedResult ||
      !parsedResult.success ||
      isCompanyMismatchBlocked ||
      (totalToImport === 0 && !hasCompanyUpdate && totalUpdatesCount === 0)
    )
      return;

    if (companyVerification?.status === 'MISMATCH' && isAdminUser && overrideConfirmed) {
      onRecordAuditLog?.(
        'Tally XML Company Mismatch Override',
        `Admin overrode Tally XML company mismatch for "${fileName || 'Accounting_XML_Import.xml'}". Active ERP Company: "${companyVerification.activeCompanyName}" (${
          companyVerification.activeCompanyIsUnregistered ? 'Unregistered' : companyVerification.activeCompanyGstin
        }) vs Tally XML Company: "${companyVerification.sourceCompanyName || 'Unknown'}" (${
          companyVerification.sourceCompanyGstin || 'None'
        }). Reason: ${overrideReason.trim() || 'Not specified'}`
      );
    }

    const sanitizedCompanyInfo =
      options.updateCompanyInfo && parsedResult.companyInfo
        ? (() => {
            const copy = { ...parsedResult.companyInfo };
            const cleanDetectedName = sanitizeCompanyNameCandidate(copy.name);
            if (!cleanDetectedName) {
              delete copy.name;
            } else if (hasActiveConfiguredCompany && !confirmCompanyNameOverwrite) {
              delete copy.name;
            } else {
              copy.name = cleanDetectedName;
            }
            return Object.keys(copy).length > 0 ? copy : undefined;
          })()
        : undefined;

    onImportTallyData({
      fileName: fileName || 'Accounting_XML_Import.xml',
      ...(sanitizedCompanyInfo ? { companyInfo: sanitizedCompanyInfo } : {}),
      confirmCompanyNameOverwrite: Boolean(confirmCompanyNameOverwrite),
      ...(effectiveCutoffDate ? { cutoffDate: effectiveCutoffDate } : {}),
      ...(parsedResult.accountGroups?.length ? { accountGroups: parsedResult.accountGroups } : {}),
      accounts: parsedResult.accounts,
      parties: parsedResult.parties,
      items: parsedResult.items,
      invoices: parsedResult.invoices,
      purchaseInvoices: parsedResult.purchaseInvoices,
      vouchers: parsedResult.vouchers,
      debitCreditNotes: parsedResult.debitCreditNotes,
      ...(parsedResult.accountOpeningUpdates?.length
        ? { accountOpeningUpdates: parsedResult.accountOpeningUpdates }
        : {}),
      ...(parsedResult.accountMetaUpdates?.length
        ? { accountMetaUpdates: parsedResult.accountMetaUpdates }
        : {}),
      ...(parsedResult.itemStockUpdates?.length
        ? { itemStockUpdates: parsedResult.itemStockUpdates }
        : {}),
      ...(parsedResult.partyUpdates?.length
        ? { partyUpdates: parsedResult.partyUpdates }
        : {}),
      ...(options.skipEmptyDefaultLedgers && parsedResult.pruneEmptyAccountIds?.length
        ? { pruneEmptyAccountIds: parsedResult.pruneEmptyAccountIds }
        : {}),
      minDate: parsedResult.stats.minDate,
      maxDate: parsedResult.stats.maxDate,
    });

    setImportSuccessMsg(
      isHindi
        ? `🎉 Accounting XML डेटा सफलतापूर्वक इम्पोर्ट हो गया! (${parsedResult.parties.length} पार्टी, ${parsedResult.accounts.length} लेज़र, ${parsedResult.items.length} स्टॉक आइटम, ${parsedResult.invoices.length} सेल्स बिल, ${parsedResult.purchaseInvoices.length} परचेज बिल, ${parsedResult.vouchers.length} वाउचर)`
        : `🎉 Accounting XML imported successfully! (${parsedResult.parties.length} Parties, ${parsedResult.accounts.length} Ledgers, ${parsedResult.items.length} Items, ${parsedResult.invoices.length} Sales, ${parsedResult.purchaseInvoices.length} Purchases, ${parsedResult.vouchers.length} Vouchers)`
    );
    setRawXmlText('');
    setFileName('');
    setOverrideConfirmed(false);
    setOverrideReason('');
    setConfirmCompanyNameOverwrite(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const lastBatchTotal = lastTallyImportBatch
    ? lastTallyImportBatch.accountIds.length +
      lastTallyImportBatch.partyIds.length +
      lastTallyImportBatch.itemIds.length +
      lastTallyImportBatch.invoiceIds.length +
      lastTallyImportBatch.purchaseIds.length +
      lastTallyImportBatch.voucherIds.length +
      lastTallyImportBatch.noteIds.length
    : 0;

  return (
    <div className="hv-surface border rounded-2xl p-5 space-y-5">
      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border-primary)] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl hv-pill-amber border flex items-center justify-center shrink-0">
            <FileCode2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-[var(--text-primary)] flex flex-wrap items-center gap-2">
              <span>
                {isHindi
                  ? 'Accounting ERP XML डेटा इम्पोर्टर'
                  : 'Accounting ERP XML Data Importer'}
              </span>
              <span className="hv-pill-amber border text-[10px] font-bold px-2 py-0.5 rounded">
                ERP XML Migration Ready
              </span>
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              {isHindi
                ? 'अकाउंटिंग सॉफ़्टवेयर से एक्सपोर्ट की गई XML फ़ाइल (Masters + Day Book) से लेज़र, पार्टी GSTIN, स्टॉक आइटम, सेल्स/परचेज बिल और वाउचर 1-क्लिक में इम्पोर्ट करें।'
                : 'One-click migration of Ledgers, Parties (with GSTIN & Opening Balance), Stock Items, Sales/Purchase Bills & Vouchers directly from Accounting XML exports.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="flex items-center gap-1.5 hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-xs font-semibold px-3 py-2 rounded-xl transition cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-sky-400" />
            <span>{isHindi ? 'XML कैसे एक्सपोर्ट करें?' : 'How to Export XML'}</span>
            {showGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleDownloadSampleXml}
            className="flex items-center gap-1.5 hv-pill-emerald border hover:opacity-90 text-xs font-semibold px-3 py-2 rounded-xl transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isHindi ? 'सैंपल XML डाउनलोड' : 'Sample XML'}</span>
          </button>

          <button
            type="button"
            onClick={handleLoadSampleInPreview}
            className="flex items-center gap-1.5 hv-pill-amber border hover:opacity-90 text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isHindi ? 'सैंपल प्रीव्यू टेस्ट करें' : 'Test Sample Import'}</span>
          </button>
        </div>
      </div>

      {/* Smart Merge Suggestions Banner (Requires Explicit Approval) */}
      {onMergeDuplicateLedgers && pendingMergeClustersCount > 0 && (
        <div className="hv-pill-amber border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-extrabold flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>
                {isHindi
                  ? `AI स्मार्ट मर्ज सुझाव: ${pendingMergeClustersCount} संभावित डुप्लीकेट समूह मिले (आपकी स्वीकृति आवश्यक)`
                  : `AI Smart Merge Suggestions: ${pendingMergeClustersCount} suspected duplicate group(s) ready for your review`}
              </span>
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {isHindi
                ? 'कोई भी लेज़र अपने आप मर्ज नहीं किया जाता — दोनों पक्षों का बैलेंस देखकर स्वयं Approve Merge या Keep Separate चुनें।'
                : 'No ledgers are ever auto-merged silently — review side-by-side balances and explicitly choose Approve Merge or Keep Separate.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowMergeReviewModal(true)}
            className="shrink-0 flex items-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold px-4 py-2 rounded-xl shadow transition cursor-pointer"
          >
            <GitMerge className="w-4 h-4" />
            <span>{isHindi ? 'सुझाव समीक्षा करें (Review)' : 'Review Merge Suggestions'}</span>
          </button>
        </div>
      )}

      {/* Explicit Approval Modal for AI Smart Merge Suggestions */}
      {showMergeReviewModal && onMergeDuplicateLedgers && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-[var(--border-primary)] hv-elevated flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>{isHindi ? 'AI स्मार्ट मर्ज सुझाव समीक्षा' : 'AI Smart Merge Suggestions Review'}</span>
                </h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {isHindi
                    ? 'प्रत्येक समूह के लिए Approve Merge या Keep Separate चुनें। GST सांविधिक खाते सुरक्षित हैं।'
                    : 'Choose Approve Merge or Keep Separate for each group. Statutory GST ledgers are never suggested together.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMergeReviewModal(false)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 flex-1 text-xs">
              {pendingMergeClustersCount === 0 ? (
                <div className="p-6 text-center hv-pill-emerald border rounded-xl font-bold">
                  {isHindi ? 'सभी मर्ज सुझाव निपटाए जा चुके हैं।' : 'No pending merge suggestions left to review.'}
                </div>
              ) : (
                <>
                  {visibleAccountClusters.map(c => {
                    const p = c.primaryAccount;
                    const dups = c.duplicateAccounts || [];
                    if (!p || dups.length === 0) return null;
                    return (
                      <div key={c.clusterId} className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-[var(--text-primary)]">
                            {p.name} ↔ {dups.map(d => d.name).join(', ')} ({c.confidence}%)
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => markMergeKeepSeparate(c.clusterId)}
                              className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold text-[11px] cursor-pointer"
                            >
                              {isHindi ? 'Keep Separate' : 'Keep Separate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onMergeDuplicateLedgers([c.clusterId], 'KEEP_PRIMARY_OR_NONZERO')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-[11px] cursor-pointer"
                            >
                              {isHindi ? 'Approve Merge' : 'Approve Merge'}
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                          <div className="hv-surface border border-emerald-500/40 rounded-lg p-2">
                            PRIMARY: {p.name} • Op: ₹{(p.openingBalance || 0).toLocaleString('en-IN')} {p.balanceType} • Txns: {c.txCounts[p.id] || 0}
                          </div>
                          <div className="hv-surface border border-rose-500/40 rounded-lg p-2">
                            MERGE: {dups.map(d => `${d.name} (Op: ₹${(d.openingBalance || 0).toLocaleString('en-IN')} ${d.balanceType}, Txns: ${c.txCounts[d.id] || 0})`).join(' | ')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {visiblePartyClusters.map(c => {
                    const p = c.primaryParty;
                    const dups = c.duplicateParties || [];
                    if (!p || dups.length === 0) return null;
                    return (
                      <div key={c.clusterId} className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-[var(--text-primary)]">
                            {p.name} ↔ {dups.map(d => d.name).join(', ')} ({c.confidence}%)
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => markMergeKeepSeparate(c.clusterId)}
                              className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold text-[11px] cursor-pointer"
                            >
                              {isHindi ? 'Keep Separate' : 'Keep Separate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onMergeDuplicateLedgers([c.clusterId], 'KEEP_PRIMARY_OR_NONZERO')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-[11px] cursor-pointer"
                            >
                              {isHindi ? 'Approve Merge' : 'Approve Merge'}
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                          <div className="hv-surface border border-emerald-500/40 rounded-lg p-2">
                            PRIMARY: {p.name} • Op: ₹{(p.openingBalance || 0).toLocaleString('en-IN')} {p.balanceType} • Txns: {c.txCounts[p.id] || 0}
                          </div>
                          <div className="hv-surface border border-rose-500/40 rounded-lg p-2">
                            MERGE: {dups.map(d => `${d.name} (Op: ₹${(d.openingBalance || 0).toLocaleString('en-IN')} ${d.balanceType}, Txns: ${c.txCounts[d.id] || 0})`).join(' | ')}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
            <div className="p-3 border-t border-[var(--border-primary)] hv-elevated flex justify-end">
              <button
                type="button"
                onClick={() => setShowMergeReviewModal(false)}
                className="px-4 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-secondary)] cursor-pointer"
              >
                {isHindi ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Existing Imported XML Data Removal / Pre-Import Snapshot Undo Panel */}
      {(lastBatchTotal > 0 || tallyImportedCounts.total > 0 || Boolean(preImportSnapshot && onRestorePreImportSnapshot)) && (
        <div className="hv-pill-rose border rounded-2xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-extrabold flex items-center gap-2">
                <RotateCcw className="w-4 h-4" />
                <span>
                  {isHindi
                    ? 'गलत XML इम्पोर्ट हटाएं / स्नैपशॉट रीस्टोर करें (Undo or Restore Snapshot)'
                    : 'Rollback XML Import or Restore Pre-Import Snapshot'}
                </span>
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {tallyImportedCounts.total > 0
                  ? (isHindi
                      ? `वर्तमान कंपनी में Accounting XML से आए कुल ${tallyImportedCounts.total} रिकॉर्ड मौजूद हैं (${tallyImportedCounts.parties} पार्टी, ${tallyImportedCounts.accounts} लेज़र, ${tallyImportedCounts.items} आइटम, ${tallyImportedCounts.invoices} सेल्स, ${tallyImportedCounts.purchases} परचेज, ${tallyImportedCounts.vouchers} वाउचर)।`
                      : `Found ${tallyImportedCounts.total} XML-imported record(s) in this company (${tallyImportedCounts.parties} Parties, ${tallyImportedCounts.accounts} Ledgers, ${tallyImportedCounts.items} Items, ${tallyImportedCounts.invoices} Sales, ${tallyImportedCounts.purchases} Purchases, ${tallyImportedCounts.vouchers} Vouchers).`)
                  : (isHindi
                      ? `इम्पोर्ट से पहले का पूरा बैकअप स्नैपशॉट उपलब्ध है: ${preImportSnapshot?.label || 'Pre-Import Snapshot'}`
                      : `Full pre-import restore point ready: ${preImportSnapshot?.label || 'Pre-Import Snapshot'}`)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onRestorePreImportSnapshot && preImportSnapshot && !confirmRestoreSnapshot && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmUndoLast(false);
                    setConfirmRemoveAll(false);
                    setConfirmRestoreSnapshot(true);
                  }}
                  className="flex items-center gap-1.5 hv-pill-indigo border hover:opacity-90 text-xs font-bold px-3.5 py-2 rounded-xl transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {isHindi ? 'इम्पोर्ट-पूर्व स्नैपशॉट रीस्टोर (1-क्लिक)' : 'Restore Pre-Import Snapshot'}
                  </span>
                </button>
              )}

              {onUndoLastTallyImport && lastBatchTotal > 0 && !confirmUndoLast && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmRemoveAll(false);
                    setConfirmRestoreSnapshot(false);
                    setConfirmUndoLast(true);
                  }}
                  className="flex items-center gap-1.5 hv-pill-amber border hover:opacity-90 text-xs font-bold px-3.5 py-2 rounded-xl transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {isHindi
                      ? `पिछला इम्पोर्ट हटाएं (${lastBatchTotal})`
                      : `Undo Last Import (${lastBatchTotal})`}
                  </span>
                </button>
              )}

              {onRemoveAllTallyData && tallyImportedCounts.total > 0 && !confirmRemoveAll && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmUndoLast(false);
                    setConfirmRestoreSnapshot(false);
                    setConfirmRemoveAll(true);
                  }}
                  className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white text-xs font-extrabold px-3.5 py-2 rounded-xl shadow transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {isHindi
                      ? `सभी XML डेटा हटाएं (${tallyImportedCounts.total})`
                      : `Remove All Imported XML (${tallyImportedCounts.total})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {confirmRestoreSnapshot && onRestorePreImportSnapshot && preImportSnapshot && (
            <div className="hv-pill-indigo border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span>
                {isHindi
                  ? `इम्पोर्ट से पहले की स्थिति (${preImportSnapshot.label} • ${new Date(preImportSnapshot.createdAt).toLocaleString()}) पर वापस लौटें?`
                  : `Restore exact workspace state from before import (${preImportSnapshot.label} • ${new Date(preImportSnapshot.createdAt).toLocaleString()})?`}
              </span>
              <div className="flex items-center gap-2 shrink-0 justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmRestoreSnapshot(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hv-surface text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] font-semibold cursor-pointer"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmRestoreSnapshot(false);
                    onRestorePreImportSnapshot();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-extrabold cursor-pointer"
                >
                  {isHindi ? 'हाँ, स्नैपशॉट रीस्टोर करें' : 'Yes, Restore Snapshot'}
                </button>
              </div>
            </div>
          )}

          {confirmUndoLast && onUndoLastTallyImport && lastTallyImportBatch && (
            <div className="hv-pill-amber border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span>
                {isHindi
                  ? `फ़ाइल "${lastTallyImportBatch.fileName}" से इम्पोर्ट हुए ${lastBatchTotal} रिकॉर्ड तुरंत हटाए जाएँ?`
                  : `Remove all ${lastBatchTotal} records imported from "${lastTallyImportBatch.fileName}"?`}
              </span>
              <div className="flex items-center gap-2 shrink-0 justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmUndoLast(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hv-surface text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] font-semibold cursor-pointer"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmUndoLast(false);
                    onUndoLastTallyImport();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                >
                  {isHindi ? 'हाँ, पिछला इम्पोर्ट हटाएं' : 'Yes, Undo Import'}
                </button>
              </div>
            </div>
          )}

          {confirmRemoveAll && onRemoveAllTallyData && (
            <div className="hv-pill-rose border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span>
                {isHindi
                  ? `सावधान: Accounting XML से इम्पोर्ट किए गए सभी ${tallyImportedCounts.total} रिकॉर्ड इस कंपनी से हट जाएँगे (आपके हाथ से बनाए गए बिल सुरक्षित रहेंगे)। जारी रखें?`
                  : `Remove all ${tallyImportedCounts.total} XML-imported records from this company (your manual entries stay untouched)?`}
              </span>
              <div className="flex items-center gap-2 shrink-0 justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmRemoveAll(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hv-surface text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] font-semibold cursor-pointer"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmRemoveAll(false);
                    onRemoveAllTallyData();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-extrabold cursor-pointer"
                >
                  {isHindi ? 'हाँ, सभी XML डेटा हटाएं' : 'Yes, Delete All Imported XML'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step-by-step ERP XML Export Guide */}
      {showGuide && (
        <div className="hv-pill-sky border rounded-xl p-4 text-xs space-y-2">
          <p className="font-bold">
            {isHindi
              ? 'अपने पिछले अकाउंटिंग सॉफ़्टवेयर से XML फ़ाइल एक्सपोर्ट करने के आसान चरण:'
              : 'Quick Steps to Export XML from Your Legacy Accounting ERP:'}
          </p>
          <ol className="list-decimal pl-5 space-y-1.5 text-[var(--text-secondary)]">
            <li>
              <strong>{isHindi ? 'मास्टर्स (लेज़र व स्टॉक) के लिए:' : 'For Masters (Ledgers, Parties & Stock Items):'}</strong>{' '}
              {isHindi
                ? 'Gateway Menu → Display More Reports → List of Accounts → Alt+E (Export) दबाएँ → Configure में File Format = XML (Data Interchange) चुनें और Send करें।'
                : 'Gateway Menu → Display More Reports → List of Accounts → Press Alt+E (Export) → Configure File Format: XML (Data Interchange) → Send.'}
            </li>
            <li>
              <strong>{isHindi ? 'सभी वाउचर और बिल (Day Book) के लिए:' : 'For All Transactions (Day Book):'}</strong>{' '}
              {isHindi
                ? 'Gateway Menu → Display More Reports → Day Book → Alt+F2 से पूरी तारीख (जैसे 01-04-2025 से 31-03-2026) चुनें → Alt+E (Export) → XML फॉर्मेट में सेव करें।'
                : 'Gateway Menu → Display More Reports → Day Book → Press Alt+F2 to set full FY period → Press Alt+E (Export) → Choose XML format & save.'}
            </li>
            <li>
              <strong>{isHindi ? 'यहाँ अपलोड करें:' : 'Upload Here:'}</strong>{' '}
              {isHindi
                ? 'पहले List of Accounts.xml और फिर DayBook.xml अपलोड करें। डुप्लीकेट प्रविष्टियाँ स्वतः स्किप हो जाएँगी।'
                : 'Upload Masters XML first, then DayBook XML. Duplicate ledgers/vouchers are automatically skipped safely.'}
            </li>
          </ol>
        </div>
      )}

      {/* Success Banner */}
      {importSuccessMsg && (
        <div className="hv-pill-emerald border rounded-xl p-4 flex items-start justify-between gap-3 text-xs font-semibold">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{importSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportSuccessMsg(null)}
            className="p-1 hover:opacity-80 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* File Dropzone + Options */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7">
          <div className="border-2 border-dashed border-[var(--border-subtle)] hover:border-amber-500/70 hv-elevated rounded-2xl p-6 text-center transition h-full flex flex-col items-center justify-center relative">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xml,text/xml,application/xml,.zip,.rar,.7z,.1800,.900,.tbk"
              onChange={handleFileChange}
              id="tally-xml-upload-input"
              className="hidden"
            />
            <label
              htmlFor="tally-xml-upload-input"
              className="cursor-pointer flex flex-col items-center justify-center space-y-2.5 w-full"
            >
              <div className="w-12 h-12 rounded-2xl hv-pill-amber border flex items-center justify-center">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  {fileName ? (
                    <span className="text-amber-400 inline-flex items-center gap-1.5">
                      <FileText className="w-4 h-4" />
                      {fileName}
                    </span>
                  ) : (
                    <span>
                      {isHindi
                        ? 'Accounting ERP XML फ़ाइल (.xml) चुनने के लिए यहाँ क्लिक करें'
                        : 'Click to upload Accounting ERP XML file (.xml)'}
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isHindi
                    ? 'UTF-8 और UTF-16LE दोनों XML फॉर्मेट स्वतः समर्थित हैं (Masters & DayBook)'
                    : 'Supports both UTF-8 & UTF-16LE Accounting XML exports (Masters & DayBook)'}
                </p>
              </div>
            </label>
            {fileName && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <label
                  htmlFor="tally-xml-upload-input"
                  className="px-3 py-1.5 rounded-lg hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[11px] font-bold cursor-pointer transition"
                >
                  {isHindi ? 'दूसरी XML फ़ाइल चुनें' : 'Change XML File'}
                </label>
                <button
                  type="button"
                  onClick={handleClear}
                  className="px-3 py-1.5 rounded-lg hv-pill-rose border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition hover:opacity-90"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'गलत फ़ाइल हटाएँ' : 'Remove XML File'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Smart Detection Card for Tally Binary Data Folders (.1800 / .900 / .TBK / .rar) */}
        {binaryTallyNotice && (
          <div className="lg:col-span-12 hv-pill-amber border-2 border-amber-500/50 rounded-2xl p-5 space-y-3 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
                  <FolderArchive className="w-5 h-5 text-amber-600 dark:text-amber-300" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-sm font-extrabold text-[var(--text-primary)]">
                    {isHindi
                      ? `Tally बाइनरी फ़ोल्डर पहचाना गया (${binaryTallyNotice.detectedExt})`
                      : `Tally Raw Binary Folder Detected (${binaryTallyNotice.detectedExt})`}
                  </h4>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {isHindi
                      ? 'Tally का रॉ .1800 / .900 फ़ोल्डर एक एन्क्रिप्टेड बाइनरी स्टोर है। कृपया Tally Prime खोलें -> Alt+E (Export) दबाएँ -> XML Format में Masters और Day Book चुनें, और 100% सटीक माइग्रेशन के लिए वह .xml फ़ाइल यहाँ अपलोड करें।'
                      : "Tally's raw .1800 / .900 folder is an encrypted binary store. Please open Tally Prime -> press Alt+E (Export) -> select Masters & Day Book in XML Format, and upload the .xml file here for 100% lossless migration."}
                  </p>
                  <p className="text-[11px] font-mono text-[var(--text-muted)]">
                    {isHindi ? 'अपलोड की गई फ़ाइल:' : 'Detected file:'} {binaryTallyNotice.fileName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClear}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer shrink-0 self-start"
              >
                {isHindi ? 'XML फ़ाइल चुनें' : 'Clear & Upload .xml'}
              </button>
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-xs text-[var(--text-secondary)] border-t border-amber-500/25 pt-3">
              <li>
                <strong>{isHindi ? 'चरण 1 (Masters):' : 'Step 1 (Masters):'}</strong>{' '}
                {isHindi
                  ? 'Tally Prime में Gateway Menu → Alt+E → Masters → File Format: XML (Data Interchange) चुनकर सेव करें।'
                  : 'Open Tally Prime → Gateway Menu → Alt+E (Export) → Masters → Set File Format to XML (Data Interchange) and save.'}
              </li>
              <li>
                <strong>{isHindi ? 'चरण 2 (Day Book):' : 'Step 2 (Day Book):'}</strong>{' '}
                {isHindi
                  ? 'Display More Reports → Day Book → Alt+F2 से पूरी वित्तीय वर्ष की तारीख चुनें → Alt+E → XML फॉर्मेट में सेव करें।'
                  : 'Go to Day Book → Press Alt+F2 for full financial year range → Press Alt+E (Export) → Choose XML format.'}
              </li>
              <li>
                <strong>{isHindi ? 'चरण 3 (यहाँ अपलोड करें):' : 'Step 3 (Upload Here):'}</strong>{' '}
                {isHindi
                  ? 'पहले Masters .xml और फिर Day Book .xml फ़ाइल यहाँ अपलोड करें।'
                  : 'Upload the exported Masters .xml and Day Book .xml files right here for automatic, duplicate-free migration.'}
              </li>
            </ol>
          </div>
        )}

        {/* Import Options & Toggles */}
        <div className="lg:col-span-5 hv-elevated border border-[var(--border-primary)] rounded-2xl p-4 space-y-3 text-xs">
          <p className="font-bold text-[var(--text-primary)] border-b border-[var(--border-primary)] pb-2">
            {isHindi ? 'इम्पोर्ट सेटिंग्स व श्रेणियाँ (Import Filters)' : 'Import Filters & Deduplication'}
          </p>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            {[
              { key: 'includeParties', labelHi: 'पार्टी (Customer/Vendor)', labelEn: 'Parties & GSTIN' },
              { key: 'includeAccounts', labelHi: 'अकाउंट लेज़र', labelEn: 'Ledger Accounts' },
              { key: 'includeItems', labelHi: 'स्टॉक आइटम्स', labelEn: 'Stock Items' },
              { key: 'includeSales', labelHi: 'सेल्स इनवॉइस', labelEn: 'Sales Invoices' },
              { key: 'includePurchases', labelHi: 'परचेज बिल', labelEn: 'Purchase Bills' },
              { key: 'includeVouchers', labelHi: 'पेमेंट/रसीद/कॉन्ट्रा/जर्नल', labelEn: 'Vouchers' },
              { key: 'includeNotes', labelHi: 'डेबिट/क्रेडिट नोट', labelEn: 'Debit/Credit Notes' },
              { key: 'updateCompanyInfo', labelHi: 'कंपनी प्रोफ़ाइल अपडेट', labelEn: 'Company Profile' },
            ].map((item) => {
              const k = item.key as keyof TallyImportOptions;
              return (
                <label
                  key={item.key}
                  className="flex items-center gap-2 hv-surface border border-[var(--border-primary)] rounded-lg px-2.5 py-1.5 cursor-pointer hover:border-[var(--border-subtle)]"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(options[k])}
                    onChange={(e) => setOptions((prev) => ({ ...prev, [k]: e.target.checked }))}
                    className="accent-amber-500 rounded cursor-pointer"
                  />
                  <span className="text-[var(--text-secondary)] truncate">{isHindi ? item.labelHi : item.labelEn}</span>
                </label>
              );
            })}
          </div>

          <label className="flex items-center gap-2 hv-pill-indigo border rounded-xl px-3 py-2 cursor-pointer text-[11px] font-semibold">
            <input
              type="checkbox"
              checked={options.skipDuplicates}
              onChange={(e) => setOptions((prev) => ({ ...prev, skipDuplicates: e.target.checked }))}
              className="accent-indigo-500 rounded cursor-pointer"
            />
            <span>
              {isHindi
                ? 'मौजूदा नाम / बिल नंबर के डुप्लीकेट स्वतः स्किप करें (सुरक्षित)'
                : 'Auto-skip duplicates matching existing Name / Invoice / Voucher No.'}
            </span>
          </label>

          <label className="flex items-center gap-2 hv-pill-emerald border rounded-xl px-3 py-2 cursor-pointer text-[11px] font-semibold">
            <input
              type="checkbox"
              checked={options.skipEmptyDefaultLedgers !== false}
              onChange={(e) => setOptions((prev) => ({ ...prev, skipEmptyDefaultLedgers: e.target.checked }))}
              className="accent-emerald-500 rounded cursor-pointer"
            />
            <span>
              {isHindi
                ? 'क्लीन Tally इम्पोर्ट: ₹0.00 वाले खाली डिफ़ॉल्ट सिस्टम लेज़र हटाएँ'
                : 'Clean Tally Import (Skip Empty ₹0.00 Default Ledgers)'}
              {parsedResult?.pruneEmptyAccountIds?.length ? (
                <span className="ml-1.5 font-mono font-extrabold">
                  ({parsedResult.pruneEmptyAccountIds.length})
                </span>
              ) : null}
            </span>
          </label>

          <div className="hv-surface border border-[var(--border-primary)] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
            <div className="min-w-0">
              <p className="font-semibold text-[var(--text-primary)] truncate">
                {isHindi ? 'कट-ऑफ तिथि (Cut-Off Date)' : 'Cut-Off Date (Books Beginning From)'}
              </p>
              <p className="text-[10px] text-[var(--text-muted)] truncate">
                {isHindi
                  ? 'इस तिथि से पहले के वाउचर स्किप होंगे (डबल काउंटिंग बचाव)'
                  : 'Transactions before this date are skipped'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                type="date"
                value={effectiveCutoffDate || ''}
                onChange={(e) => setCutoffDateOverride(e.target.value)}
                className="px-2 py-1 rounded-lg hv-elevated border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-primary)]"
              />
              {cutoffDateOverride && (
                <button
                  type="button"
                  onClick={() => setCutoffDateOverride('')}
                  title={isHindi ? 'डिफ़ॉल्ट रीसेट करें' : 'Reset to company default'}
                  className="px-1.5 py-1 rounded-lg border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  ↺
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Parsing Error */}
      {parsedResult && !parsedResult.success && (
        <div className="hv-pill-rose border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">{isHindi ? 'XML फ़ाइल पढ़ने में त्रुटि' : 'XML Parse Error'}</p>
              <p className="mt-0.5">{parsedResult.error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClear}
            className="shrink-0 flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold px-3.5 py-2 rounded-xl cursor-pointer transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{isHindi ? 'गलत फ़ाइल हटाएँ' : 'Remove Wrong File'}</span>
          </button>
        </div>
      )}

      {/* Parsed Results Preview */}
      {parsedResult && parsedResult.success && (
        <div className="space-y-4 pt-2 border-t border-[var(--border-primary)]">
          {/* Summary KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: isHindi ? 'पार्टी मास्टर्स' : 'Parties',
                count: parsedResult.parties.length,
                dup: parsedResult.stats.duplicateParties,
                icon: Users,
                color: 'text-emerald-400',
              },
              {
                label: isHindi ? 'लेज़र खाते' : 'Accounts',
                count: parsedResult.accounts.length,
                dup: parsedResult.stats.duplicateAccounts,
                icon: Layers,
                color: 'text-indigo-400',
              },
              {
                label: isHindi ? 'स्टॉक आइटम्स' : 'Stock Items',
                count: parsedResult.items.length,
                dup: parsedResult.stats.duplicateItems,
                icon: Package,
                color: 'text-purple-400',
              },
              {
                label: isHindi ? 'सेल्स बिल' : 'Sales Bills',
                count: parsedResult.invoices.length,
                dup: parsedResult.stats.duplicateInvoices,
                icon: Receipt,
                color: 'text-sky-400',
              },
              {
                label: isHindi ? 'परचेज बिल' : 'Purchase Bills',
                count: parsedResult.purchaseInvoices.length,
                dup: parsedResult.stats.duplicatePurchases,
                icon: ShoppingBag,
                color: 'text-amber-400',
              },
              {
                label: isHindi ? 'वाउचर व नोट्स' : 'Vouchers / Notes',
                count: parsedResult.vouchers.length + parsedResult.debitCreditNotes.length,
                dup: parsedResult.stats.duplicateVouchers + parsedResult.stats.duplicateNotes,
                icon: BookOpen,
                color: 'text-teal-400',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3 space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>{card.label}</span>
                    <Icon className={`w-3.5 h-3.5 ${card.color}`} />
                  </div>
                  <p className="text-xl font-extrabold text-[var(--text-primary)] tabular-nums">{card.count}</p>
                  {card.dup > 0 && (
                    <p className="text-[10px] text-[var(--text-muted)] tabular-nums">
                      {card.dup} {isHindi ? 'डुप्लीकेट स्किप' : 'duplicates skipped'}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* FY Notice + Multi-Year Auto Carry-Forward Assurance */}
          {detectedFyHint && (
            <div className="hv-pill-amber border rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 shrink-0" />
                <span>
                  {isHindi
                    ? `इस XML में ${parsedResult.stats.minDate} से ${parsedResult.stats.maxDate} (${detectedFyHint}) तक के ट्रांज़ैक्शन हैं।`
                    : `XML contains transactions from ${parsedResult.stats.minDate} to ${parsedResult.stats.maxDate} (${detectedFyHint}).`}
                </span>
              </div>
              <span className="text-[11px] text-emerald-400 font-semibold">
                {isHindi
                  ? '✓ यदि इस XML में Opening Balance नहीं भी है, तो पिछले वर्षों (2022–26) का क्लोज़िंग बैलेंस स्वतः कैरी फॉरवर्ड हो जाएगा।'
                  : '✓ Multi-Year Carry-Forward Ready: Prior FY closing balances automatically carry forward if this XML has no Opening Balances.'}
              </span>
            </div>
          )}

          {parsedResult.warnings.length > 0 && (
            <div className="hv-pill-amber border rounded-xl p-3 text-[11px] space-y-1 max-h-28 overflow-y-auto">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>
                  {isHindi ? 'पार्सिंग नोट्स / चेतावनियाँ:' : 'Import Warnings / Mapping Notes:'} ({parsedResult.warnings.length})
                </span>
              </p>
              <ul className="list-disc pl-5 space-y-0.5 text-[var(--text-secondary)]">
                {parsedResult.warnings.slice(0, 12).map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Company Name & GSTIN Verification Guard */}
          {companyVerification && companyVerification.status === 'VERIFIED_MATCH' && (
            <div className="hv-pill-emerald border rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {isHindi
                    ? `कंपनी एवं GSTIN सत्यापित: "${companyVerification.sourceCompanyName || companyVerification.activeCompanyName}" (${companyVerification.sourceCompanyGstin || (companyVerification.activeCompanyIsUnregistered ? 'Unregistered Dealer' : companyVerification.activeCompanyGstin)})`
                    : `Company & GSTIN Verified Match: "${companyVerification.sourceCompanyName || companyVerification.activeCompanyName}" (${companyVerification.sourceCompanyGstin || (companyVerification.activeCompanyIsUnregistered ? 'Unregistered Dealer' : companyVerification.activeCompanyGstin)})`}
                </span>
              </div>
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full hv-surface border border-[var(--border-subtle)] shrink-0">
                {isHindi ? 'सुरक्षित इम्पोर्ट' : 'SAFE TO IMPORT'}
              </span>
            </div>
          )}

          {companyVerification && companyVerification.status === 'MISMATCH' && (
            <div className="hv-elevated border-2 border-rose-500/60 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xl">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-xl hv-pill-rose border shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-rose-500">
                      {isHindi
                        ? 'कंपनी नाम / GSTIN असंगति — Tally XML इम्पोर्ट रोका गया'
                        : 'Company Name & GSTIN Mismatch — Tally XML Import Blocked'}
                    </h4>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {isHindi
                        ? 'यह Tally XML फ़ाइल किसी अन्य कंपनी/फर्म की प्रतीत होती है। गलत कंपनी का डेटा मिलाने से खाते व GST रिटर्न खराब हो सकते हैं।'
                        : 'This Tally XML file appears to belong to a different business entity. Importing it here risks corrupting ledgers, vouchers, and GST compliance.'}
                    </p>
                  </div>
                </div>
                <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full border ${
                  isCompanyMismatchBlocked ? 'hv-pill-rose' : 'hv-pill-amber'
                }`}>
                  {isCompanyMismatchBlocked
                    ? isHindi ? 'इम्पोर्ट अवरुद्ध' : 'IMPORT BLOCKED'
                    : isHindi ? 'एडमिन ओवरराइड अनलॉक्ड' : 'ADMIN OVERRIDE UNLOCKED'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-3 space-y-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-500">
                    {isHindi ? 'सक्रिय ERP कंपनी (Active ERP Company)' : 'Active ERP Company'}
                  </div>
                  <div className="font-bold text-[var(--text-primary)]">{companyVerification.activeCompanyName}</div>
                  <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                    GSTIN:{' '}
                    <span className="font-bold text-[var(--text-primary)]">
                      {companyVerification.activeCompanyIsUnregistered
                        ? 'Unregistered Dealer'
                        : companyVerification.activeCompanyGstin}
                    </span>
                  </div>
                </div>
                <div className="hv-surface border border-rose-500/50 rounded-xl p-3 space-y-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-500">
                    {isHindi ? 'Tally XML फ़ाइल में कंपनी (Imported File)' : 'Company Inside Tally XML'}
                  </div>
                  <div className="font-bold text-[var(--text-primary)]">
                    {companyVerification.sourceCompanyName || (isHindi ? 'XML में नाम नहीं' : 'Not Specified in XML')}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                    GSTIN:{' '}
                    <span className="font-bold text-rose-500">
                      {companyVerification.sourceCompanyGstin || (isHindi ? 'अनुपलब्ध / Unregistered' : 'Not Specified / Unregistered')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="hv-pill-rose border rounded-xl p-3 text-xs space-y-1">
                {(isHindi ? companyVerification.reasonsHindi : companyVerification.reasons).map((r, i) => (
                  <div key={i} className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{r}</span>
                  </div>
                ))}
              </div>

              <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-3 space-y-2.5">
                {isAdminUser ? (
                  <>
                    <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-500" />
                      <span>
                        {isHindi
                          ? 'एडमिन ओवरराइड पुष्टि (ऑडिट लॉग में स्थायी रूप से दर्ज होगा)'
                          : 'Admin Override Confirmation (Permanently Recorded in Audit Trail)'}
                      </span>
                    </div>
                    <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={overrideConfirmed}
                        onChange={(e) => setOverrideConfirmed(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-amber-500 rounded cursor-pointer"
                      />
                      <span>
                        {isHindi
                          ? 'मैं पुष्टि करता हूँ कि मैंने कंपनी नाम व GSTIN असंगति की जाँच कर ली है और इस Tally XML को सक्रिय कंपनी में इम्पोर्ट करने की जिम्मेदारी स्वीकार करता हूँ।'
                          : 'I explicitly confirm importing this Tally XML despite Company Name / GSTIN mismatch and accept full accounting & GST audit responsibility.'}
                      </span>
                    </label>
                    <input
                      type="text"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder={
                        isHindi
                          ? 'ओवरराइड कारण लिखें (वैकल्पिक — ऑडिट ट्रेल हेतु)...'
                          : 'Optional override reason for Audit Trail (e.g. merged branch / trade name)...'
                      }
                      className="w-full hv-input border rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500"
                    />
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-rose-500 font-semibold">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      {isHindi
                        ? 'केवल Administrator (ADMIN) भूमिका ही कंपनी असंगति को ओवरराइड कर सकती है। कृपया सही कंपनी चुनें या इस फ़ाइल को हटाएँ।'
                        : 'Only an Administrator (ADMIN) role can override a Company Name / GSTIN mismatch. Please remove this file or switch to the matching company.'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Preview Navigation Tabs & Confirm / Discard Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'SUMMARY', label: isHindi ? 'सारांश' : 'Summary' },
                {
                  id: 'PARTIES_ACCOUNTS',
                  label: `${isHindi ? 'पार्टी व लेज़र' : 'Parties & Ledgers'} (${parsedResult.parties.length + parsedResult.accounts.length})`,
                },
                { id: 'ITEMS', label: `${isHindi ? 'स्टॉक आइटम्स' : 'Items'} (${parsedResult.items.length})` },
                {
                  id: 'INVOICES',
                  label: `${isHindi ? 'सेल्स व परचेज' : 'Sales & Purchase'} (${parsedResult.invoices.length + parsedResult.purchaseInvoices.length})`,
                },
                {
                  id: 'VOUCHERS',
                  label: `${isHindi ? 'वाउचर व नोट्स' : 'Vouchers & Notes'} (${parsedResult.vouchers.length + parsedResult.debitCreditNotes.length})`,
                },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPreviewTab(t.id as PreviewTab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    previewTab === t.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'hv-elevated border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleClear}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl hv-pill-rose border text-xs font-bold cursor-pointer transition hover:opacity-90"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isHindi ? 'फ़ाइल हटाएं (Cancel)' : 'Remove / Cancel'}</span>
              </button>

              <button
                type="button"
                disabled={isCompanyMismatchBlocked || (totalToImport === 0 && !hasCompanyUpdate && totalUpdatesCount === 0)}
                onClick={handleConfirmImport}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold transition shadow-lg ${
                  !isCompanyMismatchBlocked && (totalToImport > 0 || hasCompanyUpdate || totalUpdatesCount > 0)
                    ? companyVerification?.status === 'MISMATCH'
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer active:scale-95'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white cursor-pointer active:scale-95'
                    : 'hv-elevated text-[var(--text-muted)] border border-[var(--border-primary)] cursor-not-allowed opacity-60'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isCompanyMismatchBlocked
                    ? isHindi
                      ? 'कंपनी असंगति — इम्पोर्ट लॉक्ड'
                      : 'Company Mismatch — Import Blocked'
                    : companyVerification?.status === 'MISMATCH'
                    ? isHindi
                      ? `एडमिन ओवरराइड से इम्पोर्ट करें (${totalToImport})`
                      : `Admin Override & Import (${totalToImport})`
                    : isHindi
                    ? `HisabVeda में इम्पोर्ट करें (${totalToImport} रिकॉर्ड)`
                    : `Confirm & Import (${totalToImport} Records)`}
                </span>
              </button>
            </div>
          </div>

          {/* Detailed Preview Tables */}
          {previewTab === 'SUMMARY' && (
            <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-4 text-xs text-[var(--text-secondary)] grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="font-bold text-[var(--text-primary)] mb-1.5">
                  {isHindi ? 'XML फ़ाइल संरचना विवरण' : 'XML Structure Breakdown'}
                </p>
                <ul className="space-y-1 text-[11px] font-mono">
                  <li>Groups Found: <strong className="text-[var(--text-primary)]">{parsedResult.stats.rawGroups}</strong></li>
                  <li>Ledgers Found: <strong className="text-[var(--text-primary)]">{parsedResult.stats.rawLedgers}</strong></li>
                  <li>Stock Items Found: <strong className="text-[var(--text-primary)]">{parsedResult.stats.rawStockItems}</strong></li>
                  <li>Vouchers Found: <strong className="text-[var(--text-primary)]">{parsedResult.stats.rawVouchers}</strong></li>
                  <li>Cancelled / Optional Skipped: <strong className="text-amber-400">{parsedResult.stats.skippedCancelledOrOptional}</strong></li>
                  {previewOpeningStockValue > 0 && (
                    <li>
                      Opening Stock Value:{' '}
                      <strong className="text-sky-400 tabular-nums">
                        ₹{previewOpeningStockValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </strong>
                    </li>
                  )}
                  {previewInventoryValue > 0 && (
                    <li>
                      Closing Stock Value:{' '}
                      <strong className="text-emerald-400 tabular-nums">
                        ₹{previewInventoryValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </strong>
                    </li>
                  )}
                  {previewSalesDiscount > 0 && (
                    <li>
                      Customer Discounts:{' '}
                      <strong className="text-emerald-400 tabular-nums">
                        ₹{Math.round(previewSalesDiscount).toLocaleString('en-IN')}
                      </strong>
                    </li>
                  )}
                  {totalUpdatesCount > 0 && (
                    <li>
                      Existing Stock/Ledger Updates:{' '}
                      <strong className="text-sky-400 tabular-nums">{totalUpdatesCount}</strong>
                    </li>
                  )}
                </ul>
              </div>
              <div>
                <p className="font-bold text-[var(--text-primary)] mb-1.5 flex items-center justify-between gap-2">
                  <span>{isHindi ? 'कंपनी पहचान (XML Header)' : 'Detected Company Profile'}</span>
                  {parsedResult.companyInfo && Object.keys(parsedResult.companyInfo).length > 0 && (
                    <span className={`text-[10px] px-2 py-0.5 rounded border font-bold ${
                      options.updateCompanyInfo
                        ? 'hv-pill-emerald'
                        : 'hv-pill-slate'
                    }`}>
                      {options.updateCompanyInfo
                        ? (isHindi ? 'प्रोफ़ाइल ऑटो-अपडेट चालू' : 'Will Auto-Update Company')
                        : (isHindi ? 'अपडेट बंद' : 'Update Off')}
                    </span>
                  )}
                </p>
                {parsedResult.companyInfo && Object.keys(parsedResult.companyInfo).length > 0 ? (
                  <div className="space-y-2">
                    <ul className="space-y-1 text-[11px]">
                      <li>
                        Name:{' '}
                        <strong className="text-emerald-400">
                          {parsedResult.companyInfo.name || getSafeCompanyDisplayName(data.company)}
                        </strong>
                        {!parsedResult.companyInfo.name && (
                          <span className="ml-1.5 text-[10px] text-amber-400 font-semibold">
                            ({isHindi ? 'सक्रिय कंपनी नाम सुरक्षित रखा जाएगा' : 'Active company name preserved'})
                          </span>
                        )}
                      </li>
                      <li>GSTIN: <strong className="font-mono text-indigo-400">{parsedResult.companyInfo.gstin || 'Not in XML'}</strong></li>
                      <li>PAN: <strong className="font-mono text-amber-400">{parsedResult.companyInfo.pan || 'Not in XML'}</strong></li>
                      <li>State: <strong>{parsedResult.companyInfo.state || 'N/A'}{parsedResult.companyInfo.stateCode ? ` (${parsedResult.companyInfo.stateCode})` : ''}</strong></li>
                      {parsedResult.companyInfo.phone && (
                        <li>Phone: <strong className="font-mono">{parsedResult.companyInfo.phone}</strong></li>
                      )}
                      {parsedResult.companyInfo.email && (
                        <li>Email: <strong className="font-mono">{parsedResult.companyInfo.email}</strong></li>
                      )}
                      {parsedResult.companyInfo.address && (
                        <li>Address: <strong className="text-[var(--text-primary)]">{parsedResult.companyInfo.address}</strong></li>
                      )}
                    </ul>
                    {options.updateCompanyInfo &&
                      hasActiveConfiguredCompany &&
                      parsedResult.companyInfo.name &&
                      parsedResult.companyInfo.name.trim().toLowerCase() !== (data.company.name || '').trim().toLowerCase() && (
                        <label className="flex items-start gap-2 hv-pill-amber border rounded-lg p-2 text-[11px] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={confirmCompanyNameOverwrite}
                            onChange={(e) => setConfirmCompanyNameOverwrite(e.target.checked)}
                            className="mt-0.5 accent-amber-500 rounded cursor-pointer"
                          />
                          <span>
                            {isHindi
                              ? `मौजूदा कंपनी नाम ("${getSafeCompanyDisplayName(data.company)}") को XML नाम "${parsedResult.companyInfo.name}" से बदलें (अन्यथा पुराना नाम सुरक्षित रहेगा)`
                              : `Confirm overwriting active company name ("${getSafeCompanyDisplayName(data.company)}") with "${parsedResult.companyInfo.name}" (unchecked = keep existing name)`}
                          </span>
                        </label>
                      )}
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi
                      ? 'इस XML फ़ाइल में <COMPANY> या <SVCURRENTCOMPANY> विवरण नहीं मिला (केवल Master/DayBook बिना कंपनी टैग) — सभी डेटा सक्रिय कंपनी में सुरक्षित इम्पोर्ट होगा।'
                      : 'No <COMPANY> / <SVCURRENTCOMPANY> metadata found in this XML — all records will import cleanly into your active company.'}
                  </p>
                )}
              </div>
            </div>
          )}

          {previewTab === 'PARTIES_ACCOUNTS' && (
            <div className="hv-elevated border border-[var(--border-primary)] rounded-xl overflow-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] shadow-sm">
                  <tr className="hv-surface border-b border-[var(--border-primary)] text-[var(--text-muted)] font-bold text-[11px] uppercase">
                    <th className="p-2.5">Kind</th>
                    <th className="p-2.5">Name</th>
                    <th className="p-2.5">Group / Type</th>
                    <th className="p-2.5">GSTIN</th>
                    <th className="p-2.5 text-right">Opening Bal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)] text-[11px]">
                  {parsedResult.parties.map((p) => (
                    <tr key={p.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5">
                        <span className="px-1.5 py-0.5 rounded border hv-pill-emerald font-bold">
                          PARTY
                        </span>
                      </td>
                      <td className="p-2.5 font-semibold text-[var(--text-primary)]">{p.name}</td>
                      <td className="p-2.5 text-[var(--text-secondary)]">{p.type}</td>
                      <td className="p-2.5 font-mono text-indigo-400">{p.gstin || '-'}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-[var(--text-primary)]">
                        ₹{p.openingBalance.toLocaleString('en-IN')} {p.balanceType}
                      </td>
                    </tr>
                  ))}
                  {parsedResult.accounts.map((a) => (
                    <tr key={a.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5">
                        <span className="px-1.5 py-0.5 rounded border hv-pill-indigo font-bold">
                          LEDGER
                        </span>
                      </td>
                      <td className="p-2.5 font-semibold text-[var(--text-primary)]">{a.name}</td>
                      <td className="p-2.5 text-[var(--text-secondary)]">
                        {a.category} / {a.mainGroup || a.subCategory}
                      </td>
                      <td className="p-2.5 font-mono text-[var(--text-muted)]">{a.code}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-[var(--text-primary)]">
                        ₹{a.openingBalance.toLocaleString('en-IN')} {a.balanceType}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {previewTab === 'ITEMS' && (
            <div className="hv-elevated border border-[var(--border-primary)] rounded-xl overflow-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] shadow-sm">
                  <tr className="hv-surface border-b border-[var(--border-primary)] text-[var(--text-muted)] font-bold text-[11px] uppercase">
                    <th className="p-2.5">Item Name</th>
                    <th className="p-2.5">Category</th>
                    <th className="p-2.5">HSN</th>
                    <th className="p-2.5">Unit</th>
                    <th className="p-2.5 text-right">GST %</th>
                    <th className="p-2.5 text-right">Stock Qty</th>
                    <th className="p-2.5 text-right">Cost Rate</th>
                    <th className="p-2.5 text-right">Stock Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)] text-[11px]">
                  {parsedResult.items.map((it) => {
                    const stockVal = Math.round(getItemClosingStockValue(it) * 100) / 100;
                    return (
                      <tr key={it.id} className="hover:bg-[var(--hover-surface)]">
                        <td className="p-2.5 font-semibold text-[var(--text-primary)]">{it.name}</td>
                        <td className="p-2.5 text-[var(--text-muted)]">{it.category}</td>
                        <td className="p-2.5 font-mono text-indigo-400">{it.hsnSacCode}</td>
                        <td className="p-2.5 text-[var(--text-secondary)]">{it.unit}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">{it.taxRate}%</td>
                        <td className="p-2.5 text-right font-mono tabular-nums text-emerald-400">{it.currentStock}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">₹{it.purchasePrice.toLocaleString('en-IN')}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-semibold text-amber-400">
                          ₹{stockVal.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {previewTab === 'INVOICES' && (
            <div className="hv-elevated border border-[var(--border-primary)] rounded-xl overflow-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] shadow-sm">
                  <tr className="hv-surface border-b border-[var(--border-primary)] text-[var(--text-muted)] font-bold text-[11px] uppercase">
                    <th className="p-2.5">Type</th>
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Invoice / Bill No</th>
                    <th className="p-2.5">Party</th>
                    <th className="p-2.5 text-right">Taxable</th>
                    <th className="p-2.5 text-right">Discount</th>
                    <th className="p-2.5 text-right">GST Tax</th>
                    <th className="p-2.5 text-right">Grand Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)] text-[11px]">
                  {parsedResult.invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5">
                        <span className="px-1.5 py-0.5 rounded border hv-pill-sky font-bold">SALES</span>
                      </td>
                      <td className="p-2.5 font-mono tabular-nums text-[var(--text-secondary)]">{inv.date}</td>
                      <td className="p-2.5 font-mono text-[var(--text-primary)] font-bold">{inv.invoiceNumber}</td>
                      <td className="p-2.5 text-[var(--text-secondary)]">{inv.partyName}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">₹{inv.subtotal.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-emerald-400">
                        {inv.totalDiscount > 0 ? `-₹${inv.totalDiscount.toLocaleString('en-IN')}` : '-'}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-amber-400">₹{inv.totalTax.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold text-emerald-400">₹{inv.grandTotal.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                  {parsedResult.purchaseInvoices.map((pur) => (
                    <tr key={pur.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5">
                        <span className="px-1.5 py-0.5 rounded border hv-pill-amber font-bold">PURCHASE</span>
                      </td>
                      <td className="p-2.5 font-mono tabular-nums text-[var(--text-secondary)]">{pur.date}</td>
                      <td className="p-2.5 font-mono text-[var(--text-primary)] font-bold">{pur.supplierInvoiceNo}</td>
                      <td className="p-2.5 text-[var(--text-secondary)]">{pur.partyName}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">₹{pur.subtotal.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-emerald-400">
                        {pur.totalDiscount && pur.totalDiscount > 0 ? `-₹${pur.totalDiscount.toLocaleString('en-IN')}` : '-'}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-amber-400">₹{pur.totalTax.toLocaleString('en-IN')}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold text-emerald-400">₹{pur.grandTotal.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {previewTab === 'VOUCHERS' && (
            <div className="hv-elevated border border-[var(--border-primary)] rounded-xl overflow-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] shadow-sm">
                  <tr className="hv-surface border-b border-[var(--border-primary)] text-[var(--text-muted)] font-bold text-[11px] uppercase">
                    <th className="p-2.5">Type</th>
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Voucher No</th>
                    <th className="p-2.5">Ledgers / Particulars</th>
                    <th className="p-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)] text-[11px]">
                  {parsedResult.vouchers.map((v) => (
                    <tr key={v.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5">
                        <span className="px-1.5 py-0.5 rounded border hv-pill-cyan font-bold">{v.type}</span>
                      </td>
                      <td className="p-2.5 font-mono tabular-nums text-[var(--text-secondary)]">{v.date}</td>
                      <td className="p-2.5 font-mono text-[var(--text-primary)] font-bold">{v.voucherNumber}</td>
                      <td className="p-2.5 text-[var(--text-secondary)] truncate max-w-xs">
                        {v.entries.map((e) => `${e.accountName} (${e.debit > 0 ? 'Dr' : 'Cr'})`).join(' ↔ ')}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">
                        ₹{v.totalAmount.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                  {parsedResult.debitCreditNotes.map((n) => (
                    <tr key={n.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5">
                        <span className="px-1.5 py-0.5 rounded border hv-pill-purple font-bold">{n.type}</span>
                      </td>
                      <td className="p-2.5 font-mono tabular-nums text-[var(--text-secondary)]">{n.date}</td>
                      <td className="p-2.5 font-mono text-[var(--text-primary)] font-bold">{n.noteNumber}</td>
                      <td className="p-2.5 text-[var(--text-secondary)]">{n.partyName}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">
                        ₹{n.grandTotal.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
