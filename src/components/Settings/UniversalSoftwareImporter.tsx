import React, { useState, useRef, useMemo } from 'react';
import {
  Globe2,
  UploadCloud,
  Download,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  RotateCcw,
  FileSpreadsheet,
  Users,
  Package,
  Layers,
  Receipt,
  ShoppingBag,
  BookOpen,
  SlidersHorizontal,
  X,
  Calendar,
  ShieldAlert,
  ShieldCheck,
  Lock,
  Database,
  Loader2,
  Building2,
} from 'lucide-react';
import { AppData, UserRole } from '../../types';
import { normalizeUserRole } from '../../utils/rbac';
import { verifyExternalCompanyMatch } from '../../utils/purchaseBuyerVerification';
import {
  autoSuggestColumnMapping,
  buildExternalImportPreview,
  countExternalImportedRecords,
  ENTITY_FIELD_DEFS,
  ExternalImportCommitPayload,
  ExternalImportEntityType,
  ExternalLastImportBatch,
  ExternalParsedResult,
  ExternalSoftwarePreset,
  ExternalWorkbookData,
  parseExternalSpreadsheetBuffer,
  SOFTWARE_PRESETS,
} from '../../utils/multiSoftwareImporter';
import { PreImportSnapshot } from '../../utils/storage';
import { sanitizeUserErrorMessage } from '../../utils/errorSanitizer';
import {
  detectVyaparBinaryFormat,
  parseVyaparBackupFile,
  VyaparParsedBackup,
  VyaparProgressInfo,
} from '../../utils/vyaparBackupImporter';

const MAX_IMPORT_FILE_BYTES = 200 * 1024 * 1024; // 200 MB
const READ_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB chunks for mobile-safe ArrayBuffer reads

async function readFileAsArrayBufferChunked(
  file: File,
  onProgress?: (percent: number) => void
): Promise<ArrayBuffer> {
  const total = file.size;
  if (total === 0) return new ArrayBuffer(0);

  if (typeof file.slice === 'function') {
    try {
      // Single small file fast path (<= 2 MB)
      if (total <= READ_CHUNK_BYTES) {
        const buf = await file.slice(0, total).arrayBuffer();
        onProgress?.(100);
        return buf;
      }

      const combined = new Uint8Array(total);
      let offset = 0;
      while (offset < total) {
        const end = Math.min(total, offset + READ_CHUNK_BYTES);
        const chunkBuf = await file.slice(offset, end).arrayBuffer();
        combined.set(new Uint8Array(chunkBuf), offset);
        offset = end;
        onProgress?.(Math.min(100, Math.round((offset / total) * 100)));
        // Yield to UI thread on mobile devices so progress bar repaints smoothly
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      return combined.buffer;
    } catch {
      // Fallback below if mobile WebView lacks Blob.arrayBuffer()
    }
  }

  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress?.(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
      }
    };
    reader.onload = (evt) => {
      const res = evt.target?.result;
      if (res instanceof ArrayBuffer) {
        onProgress?.(100);
        resolve(res);
      } else {
        reject(new Error('Unable to read file buffer.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('File read failed.'));
    reader.readAsArrayBuffer(file);
  });
}

interface UniversalSoftwareImporterProps {
  data: AppData;
  isHindi: boolean;
  onImportExternalData: (payload: ExternalImportCommitPayload) => void;
  lastExternalImportBatch?: ExternalLastImportBatch | null;
  onUndoLastExternalImport?: () => void;
  onRemoveAllExternalData?: () => void;
  preImportSnapshot?: PreImportSnapshot | null;
  onRestorePreImportSnapshot?: () => void;
  activeUserRole?: UserRole;
  onRecordAuditLog?: (action: string, details: string) => void;
}

const ENTITY_OPTIONS: Array<{
  id: ExternalImportEntityType;
  labelEn: string;
  labelHi: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'PARTIES', labelEn: 'Parties (Customers/Vendors)', labelHi: 'पार्टी (ग्राहक / विक्रेता)', icon: Users },
  { id: 'ITEMS', labelEn: 'Stock Items & Inventory', labelHi: 'स्टॉक आइटम्स व रेट', icon: Package },
  { id: 'ACCOUNTS', labelEn: 'Ledgers / Accounts', labelHi: 'अकाउंट लेज़र खाते', icon: Layers },
  { id: 'SALES', labelEn: 'Sales Invoices / Bills', labelHi: 'सेल्स इनवॉइस / बिल', icon: Receipt },
  { id: 'PURCHASES', labelEn: 'Purchase Bills / Inward', labelHi: 'परचेज बिल / खरीद', icon: ShoppingBag },
  { id: 'VOUCHERS', labelEn: 'Vouchers & Expenses', labelHi: 'वाउचर व खर्च एंट्री', icon: BookOpen },
];

export const UniversalSoftwareImporter: React.FC<UniversalSoftwareImporterProps> = ({
  data,
  isHindi,
  onImportExternalData,
  lastExternalImportBatch,
  onUndoLastExternalImport,
  onRemoveAllExternalData,
  preImportSnapshot,
  onRestorePreImportSnapshot,
  activeUserRole = 'ADMIN',
  onRecordAuditLog,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAdminUser = normalizeUserRole(activeUserRole) === 'ADMIN';

  const [software, setSoftware] = useState<ExternalSoftwarePreset>('AUTO');
  const [entityType, setEntityType] = useState<ExternalImportEntityType>('PARTIES');
  const [workbook, setWorkbook] = useState<ExternalWorkbookData | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);
  const [parseError, setParseError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [overrideConfirmed, setOverrideConfirmed] = useState<boolean>(false);
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [showColumnMapper, setShowColumnMapper] = useState<boolean>(true);
  const [confirmUndoLast, setConfirmUndoLast] = useState<boolean>(false);
  const [confirmRemoveAll, setConfirmRemoveAll] = useState<boolean>(false);
  const [confirmRestoreSnapshot, setConfirmRestoreSnapshot] = useState<boolean>(false);
  const [vyaparBackup, setVyaparBackup] = useState<VyaparParsedBackup | null>(null);
  const [vyaparLoading, setVyaparLoading] = useState<boolean>(false);
  const [vyaparProgress, setVyaparProgress] = useState<{ percent: number; label: string } | null>(null);
  const [vyaparPreviewTab, setVyaparPreviewTab] = useState<'PARTIES' | 'ITEMS' | 'SALES' | 'PURCHASES' | 'PAYMENTS'>('PARTIES');

  const existingExtCounts = useMemo(() => countExternalImportedRecords(data), [data]);

  const activeSheetData = useMemo(() => {
    if (!workbook || !selectedSheet) return null;
    return workbook.sheets[selectedSheet] || null;
  }, [workbook, selectedSheet]);

  const fileCompanyInfo = vyaparBackup?.success
    ? {
        name: vyaparBackup.companyProfile.name,
        gstin: vyaparBackup.companyProfile.gstin,
      }
    : activeSheetData?.companyInfo || workbook?.companyInfo;
  const companyVerification = useMemo(() => {
    if (vyaparBackup?.success) {
      if (!vyaparBackup.companyProfile.name && !vyaparBackup.companyProfile.gstin) return null;
      return verifyExternalCompanyMatch({
        sourceCompanyName: vyaparBackup.companyProfile.name,
        sourceCompanyGstin: vyaparBackup.companyProfile.gstin,
        activeCompany: data.company,
        sourceLabel: 'Vyapar .vyp Backup',
      });
    }
    if (!workbook || !fileCompanyInfo) return null;
    return verifyExternalCompanyMatch({
      sourceCompanyName: fileCompanyInfo.name,
      sourceCompanyGstin: fileCompanyInfo.gstin,
      activeCompany: data.company,
      sourceLabel: SOFTWARE_PRESETS.find((s) => s.id === software)?.name || 'External File',
    });
  }, [vyaparBackup, workbook, fileCompanyInfo, data.company, software]);

  const isCompanyMismatchBlocked = Boolean(
    companyVerification?.status === 'MISMATCH' && !(isAdminUser && overrideConfirmed)
  );

  const handleEntityTypeChange = (nextType: ExternalImportEntityType) => {
    setEntityType(nextType);
    setSuccessMsg(null);
    if (activeSheetData) {
      setMapping(autoSuggestColumnMapping(activeSheetData.headers, nextType));
    }
  };

  const handleSheetChange = (sheetName: string) => {
    setSelectedSheet(sheetName);
    setOverrideConfirmed(false);
    setOverrideReason('');
    if (workbook && workbook.sheets[sheetName]) {
      setMapping(autoSuggestColumnMapping(workbook.sheets[sheetName].headers, entityType));
    }
  };

  const formatVyaparProgress = (info: VyaparProgressInfo) => {
    if (info.stage === 'OPENING_ZIP') {
      return {
        percent: Math.max(30, Math.min(95, Math.round(30 + info.percent * 0.65))),
        label: isHindi ? 'ZIP बैकअप खोला जा रहा है...' : 'Opening ZIP backup archive...',
      };
    }
    if (info.stage === 'UNZIPPING') {
      return {
        percent: Math.max(35, Math.min(90, Math.round(30 + info.percent * 0.6))),
        label: isHindi
          ? `Vyapar डेटा अनज़िप हो रहा है (${info.percent}%)...`
          : `Unzipping Vyapar backup (${info.percent}%)...`,
      };
    }
    return {
      percent: Math.max(90, info.percent),
      label: isHindi
        ? 'SQLite डेटाबेस स्कैन हो रहा है...'
        : 'Scanning Vyapar SQLite tables...',
    };
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setSuccessMsg(null);
    setOverrideConfirmed(false);
    setOverrideReason('');
    setVyaparBackup(null);
    setVyaparProgress(null);

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setParseError(
        isHindi
          ? 'फ़ाइल का आकार 200 MB की सीमा से अधिक है।'
          : 'Selected file exceeds the 200 MB browser safety limit.'
      );
      return;
    }

    const lowerName = (file.name || '').toLowerCase();
    const isExplicitSpreadsheet =
      lowerName.endsWith('.xlsx') ||
      lowerName.endsWith('.xlsm') ||
      lowerName.endsWith('.xls') ||
      lowerName.endsWith('.csv') ||
      lowerName.endsWith('.json');
    const isExplicitVyaparExt =
      lowerName.endsWith('.vyp') ||
      lowerName.endsWith('.zip') ||
      lowerName.endsWith('.sqlite') ||
      lowerName.endsWith('.db');

    // Inspect magic bytes (PK\x03\x04 or SQLite format 3) instead of relying on mobile MIME types
    let headerFormat: ReturnType<typeof detectVyaparBinaryFormat> = 'UNKNOWN';
    try {
      const headSlice = await file.slice(0, 16).arrayBuffer();
      headerFormat = detectVyaparBinaryFormat(new Uint8Array(headSlice));
    } catch {
      headerFormat = 'UNKNOWN';
    }

    const shouldTryVyaparFirst =
      headerFormat === 'SQLITE' ||
      isExplicitVyaparExt ||
      (headerFormat === 'ZIP' && !isExplicitSpreadsheet);

    if (shouldTryVyaparFirst) {
      setWorkbook(null);
      setSelectedSheet('');
      setSoftware('VYAPAR');
      setVyaparLoading(true);
      setVyaparProgress({
        percent: 5,
        label: isHindi ? 'फ़ाइल पढ़ी जा रही है...' : 'Reading backup file...',
      });
      try {
        const buffer = await readFileAsArrayBufferChunked(file, (readPct) => {
          setVyaparProgress({
            percent: Math.max(5, Math.round(readPct * 0.3)),
            label: isHindi
              ? `फ़ाइल लोड हो रही है (${readPct}%)...`
              : `Loading file chunks (${readPct}%)...`,
          });
        });

        const parsed = await parseVyaparBackupFile(buffer, file.name || 'vyapar-backup.vyp', data, (info) => {
          setVyaparProgress(formatVyaparProgress(info));
        });

        if (!parsed.success) {
          // If an extensionless ZIP turned out to be an .xlsx Excel workbook, auto-route to spreadsheet parser
          if (parsed.isExcelSpreadsheetZip) {
            setVyaparBackup(null);
            setSoftware('AUTO');
            const parsedWb = parseExternalSpreadsheetBuffer(buffer, file.name);
            const firstSheet = parsedWb.sheetNames[0];
            setWorkbook(parsedWb);
            setSelectedSheet(firstSheet);
            setMapping(autoSuggestColumnMapping(parsedWb.sheets[firstSheet].headers, entityType));
            return;
          }
          setVyaparBackup(null);
          setParseError(parsed.error || (isHindi ? 'अमान्य Vyapar .vyp बैकअप फ़ाइल।' : 'Invalid Vyapar .vyp backup file.'));
          return;
        }
        setVyaparBackup(parsed);
        if (parsed.counts.partiesNew > 0 || parsed.counts.partiesTotal > 0) setVyaparPreviewTab('PARTIES');
        else if (parsed.counts.itemsTotal > 0) setVyaparPreviewTab('ITEMS');
        else if (parsed.counts.salesTotal > 0) setVyaparPreviewTab('SALES');
        else if (parsed.counts.purchasesTotal > 0) setVyaparPreviewTab('PURCHASES');
        else setVyaparPreviewTab('PAYMENTS');
      } catch (err: any) {
        setVyaparBackup(null);
        setParseError(
          sanitizeUserErrorMessage(
            err,
            isHindi ? 'Vyapar .vyp SQLite बैकअप पढ़ने में त्रुटि।' : 'Failed to parse Vyapar .vyp SQLite backup.'
          )
        );
      } finally {
        setVyaparLoading(false);
        setVyaparProgress(null);
      }
      return;
    }

    try {
      const buffer = await readFileAsArrayBufferChunked(file);
      const parsedWb = parseExternalSpreadsheetBuffer(buffer, file.name);
      const firstSheet = parsedWb.sheetNames[0];
      setWorkbook(parsedWb);
      setSelectedSheet(firstSheet);
      setMapping(autoSuggestColumnMapping(parsedWb.sheets[firstSheet].headers, entityType));
    } catch (err: any) {
      setWorkbook(null);
      setSelectedSheet('');
      setParseError(
        sanitizeUserErrorMessage(err, isHindi ? 'अमान्य Excel/CSV फ़ाइल।' : 'Invalid Excel/CSV/JSON file.')
      );
    }
  };

  const handleClearFile = () => {
    setWorkbook(null);
    setSelectedSheet('');
    setMapping({});
    setVyaparBackup(null);
    setVyaparLoading(false);
    setVyaparProgress(null);
    setParseError(null);
    setSuccessMsg(null);
    setOverrideConfirmed(false);
    setOverrideReason('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const vyaparTotalNew = vyaparBackup
    ? vyaparBackup.parties.length +
      vyaparBackup.items.length +
      vyaparBackup.invoices.length +
      vyaparBackup.purchaseInvoices.length +
      vyaparBackup.vouchers.length
    : 0;

  const handleConfirmVyaparMigrate = () => {
    if (!vyaparBackup || !vyaparBackup.success || isCompanyMismatchBlocked || vyaparTotalNew === 0) {
      return;
    }

    if (companyVerification?.status === 'MISMATCH' && isAdminUser && overrideConfirmed) {
      onRecordAuditLog?.(
        'Vyapar Backup Company Mismatch Override',
        `Admin overrode Vyapar .vyp backup company mismatch for "${vyaparBackup.sourceFileName}". Active ERP Company: "${companyVerification.activeCompanyName}" (${
          companyVerification.activeCompanyIsUnregistered ? 'Unregistered' : companyVerification.activeCompanyGstin
        }) vs Vyapar Firm: "${companyVerification.sourceCompanyName || 'Unknown'}" (${
          companyVerification.sourceCompanyGstin || 'None'
        }). Reason: ${overrideReason.trim() || 'Not specified'}`
      );
    }

    onImportExternalData({
      software: 'VYAPAR',
      entityType: 'SALES',
      fileName: vyaparBackup.extractedVypName
        ? `${vyaparBackup.sourceFileName} (${vyaparBackup.extractedVypName})`
        : vyaparBackup.sourceFileName,
      parties: vyaparBackup.parties,
      items: vyaparBackup.items,
      accounts: [],
      invoices: vyaparBackup.invoices,
      purchaseInvoices: vyaparBackup.purchaseInvoices,
      vouchers: vyaparBackup.vouchers,
      minDate: vyaparBackup.minDate,
      maxDate: vyaparBackup.maxDate,
    });

    setSuccessMsg(
      isHindi
        ? `🎉 Vyapar बैकअप (.vyp) सफलतापूर्वक HisabVeda में माइग्रेट हो गया! (${vyaparBackup.parties.length} नई पार्टी, ${vyaparBackup.items.length} नए आइटम, ${vyaparBackup.invoices.length} सेल्स बिल, ${vyaparBackup.purchaseInvoices.length} परचेज बिल, ${vyaparBackup.vouchers.length} पेमेंट वाउचर)`
        : `🎉 Vyapar (.vyp) backup migrated to HisabVeda safely! (${vyaparBackup.parties.length} Parties, ${vyaparBackup.items.length} Stock Items, ${vyaparBackup.invoices.length} Sales Invoices, ${vyaparBackup.purchaseInvoices.length} Purchase Bills, ${vyaparBackup.vouchers.length} Payment Vouchers)`
    );
    setVyaparBackup(null);
    setOverrideConfirmed(false);
    setOverrideReason('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const previewResult: ExternalParsedResult | null = useMemo(() => {
    if (!activeSheetData) return null;
    return buildExternalImportPreview(
      activeSheetData.rows,
      mapping,
      entityType,
      data,
      skipDuplicates,
      software
    );
  }, [activeSheetData, mapping, entityType, data, skipDuplicates, software]);

  const totalPrepared = useMemo(() => {
    if (!previewResult) return 0;
    return (
      previewResult.parties.length +
      previewResult.items.length +
      previewResult.accounts.length +
      previewResult.invoices.length +
      previewResult.purchaseInvoices.length +
      previewResult.vouchers.length
    );
  }, [previewResult]);

  const itemUpdatesCount = previewResult?.itemStockUpdates?.length || 0;

  const handleConfirmImport = () => {
    if (!previewResult || !workbook || isCompanyMismatchBlocked || (totalPrepared === 0 && itemUpdatesCount === 0)) {
      return;
    }

    if (companyVerification?.status === 'MISMATCH' && isAdminUser && overrideConfirmed) {
      onRecordAuditLog?.(
        'External Import Company Mismatch Override',
        `Admin overrode External/Excel import company mismatch for "${workbook.fileName}" (${selectedSheet || 'Sheet'}). Active ERP Company: "${companyVerification.activeCompanyName}" (${
          companyVerification.activeCompanyIsUnregistered ? 'Unregistered' : companyVerification.activeCompanyGstin
        }) vs File Company: "${companyVerification.sourceCompanyName || 'Unknown'}" (${
          companyVerification.sourceCompanyGstin || 'None'
        }). Reason: ${overrideReason.trim() || 'Not specified'}`
      );
    }

    onImportExternalData({
      software,
      entityType,
      fileName: workbook.fileName,
      parties: previewResult.parties,
      items: previewResult.items,
      accounts: previewResult.accounts,
      invoices: previewResult.invoices,
      purchaseInvoices: previewResult.purchaseInvoices,
      vouchers: previewResult.vouchers,
      ...(previewResult.itemStockUpdates?.length
        ? { itemStockUpdates: previewResult.itemStockUpdates }
        : {}),
      minDate: previewResult.minDate,
      maxDate: previewResult.maxDate,
    });

    setSuccessMsg(
      isHindi
        ? `🎉 ${SOFTWARE_PRESETS.find((s) => s.id === software)?.name || 'External'} डेटा (${totalPrepared} रिकॉर्ड) सफलतापूर्वक इम्पोर्ट हो गया!`
        : `🎉 Imported ${totalPrepared} record(s) from ${SOFTWARE_PRESETS.find((s) => s.id === software)?.name || 'External file'} successfully!`
    );
    handleClearFile();
  };

  const lastBatchTotal = lastExternalImportBatch
    ? lastExternalImportBatch.accountIds.length +
      lastExternalImportBatch.partyIds.length +
      lastExternalImportBatch.itemIds.length +
      lastExternalImportBatch.invoiceIds.length +
      lastExternalImportBatch.purchaseIds.length +
      lastExternalImportBatch.voucherIds.length
    : 0;

  const activeFields = ENTITY_FIELD_DEFS[entityType];

  return (
    <div className="hv-surface border rounded-2xl p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border-primary)] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl hv-pill-indigo border flex items-center justify-center shrink-0">
            <Globe2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-[var(--text-primary)] flex flex-wrap items-center gap-2">
              <span>
                {isHindi
                  ? 'अन्य अकाउंटिंग सॉफ़्टवेयर व Excel/CSV डेटा इम्पोर्टर'
                  : 'Universal Multi-Software & Excel/CSV Importer'}
              </span>
              <span className="hv-pill-indigo border text-[10px] font-bold px-2 py-0.5 rounded">
                Vyapar • Busy • Marg • Zoho • QuickBooks
              </span>
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              {isHindi
                ? 'Vyapar, Busy, Marg ERP, Zoho Books, QuickBooks या किसी भी Excel (.xlsx) / CSV / JSON से पार्टी, आइटम, लेज़र, सेल्स बिल, परचेज बिल और वाउचर 1-क्लिक में इम्पोर्ट करें।'
                : 'Migrate Parties, Items, Accounts, Sales Invoices, Purchase Bills & Vouchers exported from Vyapar, Busy, Marg ERP, Zoho Books, QuickBooks, or any custom Excel/CSV/JSON.'}
            </p>
          </div>
        </div>

        <a
          href="/templates/HisabVeda-Stock-And-Parties-Import-Master.xlsx"
          download="HisabVeda-Stock-And-Parties-Import-Master.xlsx"
          className="flex items-center gap-1.5 hv-pill-emerald border hover:opacity-90 text-xs font-bold px-3.5 py-2.5 rounded-xl transition cursor-pointer shrink-0 self-start lg:self-center"
        >
          <Download className="w-4 h-4" />
          <span>
            {isHindi
              ? 'सैंपल मास्टर Excel (.xlsx) डाउनलोड करें'
              : 'Download Sample Master Excel (.xlsx)'}
          </span>
        </a>
      </div>

      {/* Undo / Remove External Imported Records */}
      {(lastBatchTotal > 0 || existingExtCounts.total > 0 || Boolean(preImportSnapshot && onRestorePreImportSnapshot)) && (
        <div className="hv-pill-rose border rounded-2xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-extrabold flex items-center gap-2">
                <RotateCcw className="w-4 h-4" />
                <span>
                  {isHindi
                    ? 'गलत Excel / अन्य सॉफ़्टवेयर इम्पोर्ट हटाएँ या स्नैपशॉट रीस्टोर करें'
                    : 'Undo External Import or Restore Pre-Import Snapshot'}
                </span>
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {existingExtCounts.total > 0
                  ? (isHindi
                      ? `अन्य सॉफ़्टवेयर/Excel से आए कुल ${existingExtCounts.total} रिकॉर्ड इस कंपनी में मौजूद हैं।`
                      : `Found ${existingExtCounts.total} external-imported record(s) in this company (${existingExtCounts.parties} Parties, ${existingExtCounts.items} Items, ${existingExtCounts.accounts} Ledgers, ${existingExtCounts.invoices} Sales, ${existingExtCounts.purchases} Purchases, ${existingExtCounts.vouchers} Vouchers).`)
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
                    setConfirmRemoveAll(false);
                    setConfirmUndoLast(false);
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

              {onUndoLastExternalImport && lastBatchTotal > 0 && !confirmUndoLast && (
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
                    {isHindi ? `पिछला बैच हटाएँ (${lastBatchTotal})` : `Undo Last Import (${lastBatchTotal})`}
                  </span>
                </button>
              )}

              {onRemoveAllExternalData && existingExtCounts.total > 0 && !confirmRemoveAll && (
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
                    {isHindi ? `सभी इम्पोर्ट डेटा हटाएँ (${existingExtCounts.total})` : `Remove All Imported (${existingExtCounts.total})`}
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
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hv-surface text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] cursor-pointer"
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

          {confirmUndoLast && onUndoLastExternalImport && lastExternalImportBatch && (
            <div className="hv-pill-amber border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span>
                {isHindi
                  ? `फ़ाइल "${lastExternalImportBatch.fileName}" से आए ${lastBatchTotal} रिकॉर्ड हटाएँ?`
                  : `Remove all ${lastBatchTotal} records imported from "${lastExternalImportBatch.fileName}"?`}
              </span>
              <div className="flex items-center gap-2 shrink-0 justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmUndoLast(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hv-surface text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] cursor-pointer"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmUndoLast(false);
                    onUndoLastExternalImport();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                >
                  {isHindi ? 'हाँ, हटाएँ' : 'Yes, Undo'}
                </button>
              </div>
            </div>
          )}

          {confirmRemoveAll && onRemoveAllExternalData && (
            <div className="hv-pill-rose border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <span>
                {isHindi
                  ? `क्या आप Excel/अन्य सॉफ़्टवेयर से इम्पोर्ट किए गए सभी ${existingExtCounts.total} रिकॉर्ड हटाना चाहते हैं?`
                  : `Delete all ${existingExtCounts.total} records imported from external software/Excel?`}
              </span>
              <div className="flex items-center gap-2 shrink-0 justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmRemoveAll(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hv-surface text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] cursor-pointer"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmRemoveAll(false);
                    onRemoveAllExternalData();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-extrabold cursor-pointer"
                >
                  {isHindi ? 'हाँ, सभी हटाएँ' : 'Yes, Remove All'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Success Banner */}
      {successMsg && (
        <div className="hv-pill-emerald border rounded-xl p-4 flex items-start justify-between gap-3 text-xs font-semibold">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="p-1 hover:opacity-80 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Step 1 & Step 2: Source Software + Data Entity Selection */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 hv-elevated border border-[var(--border-primary)] rounded-2xl p-4 space-y-3">
          <label className="block text-xs font-extrabold text-indigo-400 uppercase tracking-wide">
            {isHindi ? '1. स्रोत सॉफ़्टवेयर चुनें (Source Software)' : '1. Select Source Software'}
          </label>
          <div className="grid grid-cols-2 gap-2">
            {SOFTWARE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSoftware(preset.id)}
                className={`text-left p-2.5 rounded-xl border text-xs transition cursor-pointer ${
                  software === preset.id
                    ? 'hv-pill-indigo border font-bold shadow'
                    : 'hv-surface border-[var(--border-primary)] text-[var(--text-secondary)] hover:border-[var(--border-subtle)]'
                }`}
              >
                <div className="truncate">{preset.name}</div>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            {isHindi
              ? SOFTWARE_PRESETS.find((s) => s.id === software)?.taglineHi
              : SOFTWARE_PRESETS.find((s) => s.id === software)?.taglineEn}
          </p>
        </div>

        <div className="lg:col-span-7 hv-elevated border border-[var(--border-primary)] rounded-2xl p-4 space-y-3">
          <label className="block text-xs font-extrabold text-emerald-400 uppercase tracking-wide">
            {isHindi ? '2. क्या इम्पोर्ट करना है? (Select Data Type)' : '2. Select What Data You Are Importing'}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ENTITY_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = entityType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleEntityTypeChange(opt.id)}
                  className={`flex items-center gap-2 p-2.5 rounded-xl border text-left text-xs transition cursor-pointer ${
                    active
                      ? 'hv-pill-emerald border font-bold'
                      : 'hv-surface border-[var(--border-primary)] text-[var(--text-secondary)] hover:border-[var(--border-subtle)]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? '' : 'text-[var(--text-muted)]'}`} />
                  <span className="leading-tight">{isHindi ? opt.labelHi : opt.labelEn}</span>
                </button>
              );
            })}
          </div>

          <label className="flex items-center gap-2 hv-surface border border-[var(--border-primary)] rounded-xl px-3 py-2 cursor-pointer text-[11px] text-[var(--text-secondary)] font-semibold">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="accent-emerald-500 rounded cursor-pointer"
            />
            <span>
              {isHindi
                ? 'पहले से मौजूद नाम / बिल नंबर वाले डुप्लीकेट रिकॉर्ड स्वतः छोड़ें (Skip Duplicates)'
                : 'Auto-skip duplicate Names / Invoice Numbers already present in company'}
            </span>
          </label>
        </div>
      </div>

      {/* Step 3: File Dropzone */}
      <div className="border-2 border-dashed border-[var(--border-subtle)] hover:border-indigo-500/70 hv-elevated rounded-2xl p-6 text-center transition">
        <input
          ref={fileInputRef}
          type="file"
          accept="*/*"
          onChange={handleFileUpload}
          id="universal-software-upload-input"
          className="hidden"
        />
        <label
          htmlFor="universal-software-upload-input"
          className="cursor-pointer flex flex-col items-center justify-center space-y-2"
        >
          <div className="w-12 h-12 rounded-2xl hv-pill-indigo border flex items-center justify-center">
            {vyaparLoading ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : software === 'VYAPAR' || vyaparBackup ? (
              <Database className="w-6 h-6" />
            ) : (
              <UploadCloud className="w-6 h-6" />
            )}
          </div>
          <p className="text-xs font-bold text-[var(--text-primary)]">
            {vyaparLoading ? (
              <span className="text-indigo-500">
                {vyaparProgress?.label ||
                  (isHindi
                    ? 'Vyapar .vyp SQLite बैकअप पढ़ा जा रहा है...'
                    : 'Extracting & scanning Vyapar .vyp SQLite backup in browser...')}
              </span>
            ) : vyaparBackup ? (
              <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
                <Database className="w-4 h-4" />
                {vyaparBackup.sourceFileName}
                {vyaparBackup.extractedVypName && vyaparBackup.extractedVypName !== vyaparBackup.sourceFileName
                  ? ` → ${vyaparBackup.extractedVypName}`
                  : ''}
              </span>
            ) : workbook ? (
              <span className="text-indigo-400 inline-flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4" />
                {workbook.fileName}
              </span>
            ) : software === 'VYAPAR' ? (
              isHindi ? (
                'Vyapar बैकअप (.vyp या .zip) या Excel/CSV अपलोड करने के लिए क्लिक करें'
              ) : (
                'Click to upload Vyapar backup (.vyp or .zip containing .vyp) or Excel/CSV'
              )
            ) : isHindi ? (
              'Excel (.xlsx, .xls), CSV (.csv), JSON या Vyapar (.vyp, .zip) फ़ाइल अपलोड करें'
            ) : (
              'Click to upload Vyapar (.vyp / .zip), Excel (.xlsx, .xls), CSV, or JSON file'
            )}
          </p>
          {vyaparLoading && vyaparProgress && (
            <div className="w-full max-w-xs mx-auto pt-1 space-y-1">
              <div className="w-full h-2 rounded-full bg-[var(--bg-surface)] border border-[var(--border-primary)] overflow-hidden">
                <div
                  className="h-full bg-indigo-500 transition-all duration-150"
                  style={{ width: `${Math.max(4, Math.min(100, vyaparProgress.percent))}%` }}
                />
              </div>
              <p className="text-[10px] font-bold text-indigo-400 tabular-nums">
                {vyaparProgress.percent}%
              </p>
            </div>
          )}
          <p className="text-[11px] text-[var(--text-muted)]">
            {software === 'VYAPAR'
              ? isHindi
                ? 'सीधा इन-ब्राउज़र SQLite माइग्रेशन: कंपनी प्रोफ़ाइल, पार्टी, स्टॉक आइटम, सेल्स बिल, परचेज बिल व पेमेंट वाउचर'
                : 'Direct in-browser SQLite migration (zero server upload): Company Profile, Parties, Items, Sales, Purchases & Payments'
              : isHindi
                ? 'Vyapar (.vyp/.zip) या Busy / Marg / Zoho Books से एक्सपोर्ट की गई रिपोर्ट सीधे अपलोड करें'
                : 'Supports direct Vyapar .vyp/.zip SQLite backups plus multi-sheet Excel & CSV exports'}
          </p>
        </label>

        {(workbook || vyaparBackup) && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {workbook && workbook.sheetNames.length > 1 && (
              <div className="flex items-center gap-1.5 hv-surface border border-[var(--border-subtle)] rounded-lg px-2.5 py-1 text-[11px]">
                <span className="text-[var(--text-muted)]">{isHindi ? 'शीट चुनें:' : 'Sheet:'}</span>
                <select
                  value={selectedSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="bg-transparent text-amber-400 font-bold outline-none"
                >
                  {workbook.sheetNames.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label
              htmlFor="universal-software-upload-input"
              className="px-3 py-1.5 rounded-lg hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[11px] font-bold cursor-pointer transition"
            >
              {isHindi ? 'दूसरी फ़ाइल चुनें' : 'Change File'}
            </label>

            <button
              type="button"
              onClick={handleClearFile}
              className="px-3 py-1.5 rounded-lg hv-pill-rose border text-[11px] font-bold flex items-center gap-1 cursor-pointer transition hover:opacity-90"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isHindi ? 'गलत फ़ाइल हटाएँ' : 'Remove Wrong File'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Parse Error */}
      {parseError && (
        <div className="hv-pill-rose border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">{isHindi ? 'फ़ाइल पढ़ने में त्रुटि' : 'File Read Error'}</p>
              <p className="mt-0.5">{parseError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClearFile}
            className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold cursor-pointer shrink-0"
          >
            {isHindi ? 'हटाएँ' : 'Remove File'}
          </button>
        </div>
      )}

      {/* Direct Vyapar Backup (.vyp / .zip) Pre-Import Summary Preview */}
      {vyaparBackup && vyaparBackup.success && (
        <div className="space-y-4 pt-3 border-t border-[var(--border-primary)]">
          {/* Extracted Company Profile Strip */}
          <div className="hv-elevated border border-[var(--border-primary)] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl hv-pill-indigo border flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="space-y-0.5 text-xs">
                <div className="font-extrabold text-[var(--text-primary)] flex flex-wrap items-center gap-2">
                  <span>{vyaparBackup.companyProfile.name || (isHindi ? 'Vyapar कंपनी बैकअप' : 'Vyapar Company Backup')}</span>
                  <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded">
                    SQLite .vyp Verified
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] font-mono flex flex-wrap gap-x-3 gap-y-0.5">
                  {vyaparBackup.companyProfile.gstin && <span>GSTIN: {vyaparBackup.companyProfile.gstin}</span>}
                  {vyaparBackup.companyProfile.phone && <span>Phone: {vyaparBackup.companyProfile.phone}</span>}
                  {vyaparBackup.companyProfile.state && <span>State: {vyaparBackup.companyProfile.state}</span>}
                </div>
                {vyaparBackup.companyProfile.address && (
                  <p className="text-[11px] text-[var(--text-muted)]">{vyaparBackup.companyProfile.address}</p>
                )}
              </div>
            </div>
            {vyaparBackup.minDate && (
              <div className="hv-pill-amber border rounded-xl px-3 py-1.5 text-[11px] font-semibold flex items-center gap-1.5 shrink-0">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>{vyaparBackup.minDate} → {vyaparBackup.maxDate}</span>
              </div>
            )}
          </div>

          {/* 4-Card Exact Pre-Import Summary Counts (+ Payments chip) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                label: isHindi ? 'पार्टी (ग्राहक / विक्रेता)' : 'Parties Found',
                total: vyaparBackup.counts.partiesTotal,
                added: vyaparBackup.counts.partiesNew,
                skipped: vyaparBackup.counts.partiesSkipped,
                pill: 'hv-pill-emerald',
              },
              {
                label: isHindi ? 'स्टॉक आइटम्स' : 'Stock Items Found',
                total: vyaparBackup.counts.itemsTotal,
                added: vyaparBackup.counts.itemsNew,
                skipped: vyaparBackup.counts.itemsSkipped,
                pill: 'hv-pill-indigo',
              },
              {
                label: isHindi ? 'सेल्स इनवॉइस' : 'Sales Invoices Found',
                total: vyaparBackup.counts.salesTotal,
                added: vyaparBackup.counts.salesNew,
                skipped: vyaparBackup.counts.salesSkipped,
                pill: 'hv-pill-sky',
              },
              {
                label: isHindi ? 'परचेज बिल' : 'Purchase Bills Found',
                total: vyaparBackup.counts.purchasesTotal,
                added: vyaparBackup.counts.purchasesNew,
                skipped: vyaparBackup.counts.purchasesSkipped,
                pill: 'hv-pill-amber',
              },
            ].map((card) => (
              <div
                key={card.label}
                className="hv-elevated border border-[var(--border-primary)] rounded-2xl p-3.5 space-y-1"
              >
                <div className="text-[11px] font-bold text-[var(--text-muted)]">{card.label}</div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-[var(--text-primary)]">
                  {card.total.toLocaleString('en-IN')}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                  <span className={`${card.pill} border px-1.5 py-0.5 rounded tabular-nums`}>
                    +{card.added} {isHindi ? 'नए' : 'new'}
                  </span>
                  {card.skipped > 0 && (
                    <span className="text-[var(--text-muted)] tabular-nums">
                      {card.skipped} {isHindi ? 'डुप्लीकेट स्किप' : 'skipped'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {vyaparBackup.counts.paymentsTotal > 0 && (
            <div className="hv-surface border border-[var(--border-primary)] rounded-xl px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-secondary)]">
                {isHindi ? 'पेमेंट-इन / पेमेंट-आउट वाउचर:' : 'Payment-In / Payment-Out Vouchers detected:'}{' '}
                <strong className="font-mono tabular-nums text-[var(--text-primary)]">{vyaparBackup.counts.paymentsTotal}</strong>
              </span>
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                +{vyaparBackup.counts.paymentsNew} {isHindi ? 'नए वाउचर' : 'new vouchers'}
                {vyaparBackup.counts.paymentsSkipped > 0 ? ` (${vyaparBackup.counts.paymentsSkipped} skipped)` : ''}
              </span>
            </div>
          )}

          {/* Warnings */}
          {vyaparBackup.warnings.length > 0 && (
            <div className="hv-pill-amber border rounded-xl p-3 text-[11px] space-y-1">
              {vyaparBackup.warnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          {/* Company Mismatch Guard for Vyapar */}
          {companyVerification && companyVerification.status === 'MISMATCH' && (
            <div className="hv-elevated border-2 border-rose-500/60 rounded-2xl p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <div className="p-2 rounded-xl hv-pill-rose border shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="text-xs">
                  <div className="font-extrabold text-rose-500">
                    {isHindi
                      ? 'कंपनी नाम / GSTIN असंगति — Vyapar बैकअप इम्पोर्ट रोका गया'
                      : 'Company Name / GSTIN Mismatch — Vyapar Backup Import Blocked'}
                  </div>
                  <div className="text-[var(--text-secondary)] mt-0.5">
                    Active: <strong>{companyVerification.activeCompanyName}</strong> vs Vyapar Firm: <strong>{companyVerification.sourceCompanyName || 'Unknown'}</strong>
                  </div>
                </div>
              </div>
              {isAdminUser ? (
                <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={overrideConfirmed}
                    onChange={(e) => setOverrideConfirmed(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-amber-500 rounded cursor-pointer"
                  />
                  <span>
                    {isHindi
                      ? 'मैं पुष्टि करता हूँ कि मैंने कंपनी असंगति जाँच ली है और इस Vyapar बैकअप को सक्रिय कंपनी में माइग्रेट करना चाहता हूँ।'
                      : 'I confirm importing this Vyapar backup into the active company despite the Company Name / GSTIN mismatch.'}
                  </span>
                </label>
              ) : (
                <div className="text-xs font-semibold text-rose-500 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'केवल ADMIN ही ओवरराइड कर सकता है।' : 'Only an Administrator (ADMIN) can override this mismatch.'}</span>
                </div>
              )}
            </div>
          )}

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5">
            <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {vyaparTotalNew > 0
                ? isHindi
                  ? `कुल ${vyaparTotalNew.toLocaleString('en-IN')} नए रिकॉर्ड माइग्रेट होने के लिए तैयार (डुप्लीकेट स्वतः छोड़े गए)`
                  : `${vyaparTotalNew.toLocaleString('en-IN')} new record(s) ready to migrate safely (duplicates auto-skipped)`
                : isHindi
                  ? 'इस बैकअप के सभी रिकॉर्ड पहले से ही HisabVeda में मौजूद हैं।'
                  : 'All records from this Vyapar backup already exist in this company.'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleClearFile}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl hv-pill-rose border text-xs font-bold cursor-pointer hover:opacity-90"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isHindi ? 'रद्द करें' : 'Cancel / Remove'}</span>
              </button>
              <button
                type="button"
                disabled={isCompanyMismatchBlocked || vyaparTotalNew === 0}
                onClick={handleConfirmVyaparMigrate}
                className={`flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-extrabold transition shadow-lg ${
                  !isCompanyMismatchBlocked && vyaparTotalNew > 0
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white cursor-pointer active:scale-95'
                    : 'hv-elevated text-[var(--text-muted)] border border-[var(--border-primary)] cursor-not-allowed opacity-60'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isHindi
                    ? `Confirm & Migrate to HisabVeda (${vyaparTotalNew})`
                    : `Confirm & Migrate to HisabVeda (${vyaparTotalNew})`}
                </span>
              </button>
            </div>
          </div>

          {/* Preview Tabs */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'PARTIES', label: `Parties (${vyaparBackup.parties.length})` },
                  { id: 'ITEMS', label: `Items (${vyaparBackup.items.length})` },
                  { id: 'SALES', label: `Sales (${vyaparBackup.invoices.length})` },
                  { id: 'PURCHASES', label: `Purchases (${vyaparBackup.purchaseInvoices.length})` },
                  { id: 'PAYMENTS', label: `Payments (${vyaparBackup.vouchers.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVyaparPreviewTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                    vyaparPreviewTab === tab.id
                      ? 'hv-pill-indigo border'
                      : 'hv-surface border-[var(--border-primary)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="hv-elevated border border-[var(--border-primary)] rounded-xl overflow-auto max-h-60">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] shadow-sm">
                  <tr className="hv-surface border-b border-[var(--border-primary)] text-[var(--text-muted)] font-bold text-[11px] uppercase">
                    <th className="p-2.5">#</th>
                    <th className="p-2.5">Name / Number</th>
                    <th className="p-2.5">Details</th>
                    <th className="p-2.5 text-right">Amount / Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)] text-[11px]">
                  {vyaparPreviewTab === 'PARTIES' &&
                    vyaparBackup.parties.slice(0, 50).map((p, i) => (
                      <tr key={p.id}>
                        <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                        <td className="p-2.5 font-semibold text-[var(--text-primary)]">{p.name}</td>
                        <td className="p-2.5 font-mono text-[var(--text-secondary)]">{p.type} • {p.gstin || p.phone || '-'}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums">₹{p.openingBalance.toLocaleString('en-IN')} {p.balanceType}</td>
                      </tr>
                    ))}
                  {vyaparPreviewTab === 'ITEMS' &&
                    vyaparBackup.items.slice(0, 50).map((it, i) => (
                      <tr key={it.id}>
                        <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                        <td className="p-2.5 font-semibold text-[var(--text-primary)]">{it.name}</td>
                        <td className="p-2.5 font-mono text-[var(--text-secondary)]">HSN {it.hsnSacCode || '-'} • {it.taxRate}% • Stock: {it.currentStock} {it.unit}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums">₹{it.salesPrice.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  {vyaparPreviewTab === 'SALES' &&
                    vyaparBackup.invoices.slice(0, 50).map((inv, i) => (
                      <tr key={inv.id}>
                        <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                        <td className="p-2.5 font-semibold text-[var(--text-primary)]">{inv.invoiceNumber} — {inv.partyName}</td>
                        <td className="p-2.5 font-mono text-[var(--text-secondary)]">{inv.date} • {inv.items.length} line(s) • {inv.status}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-bold">₹{inv.grandTotal.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  {vyaparPreviewTab === 'PURCHASES' &&
                    vyaparBackup.purchaseInvoices.slice(0, 50).map((pb, i) => (
                      <tr key={pb.id}>
                        <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                        <td className="p-2.5 font-semibold text-[var(--text-primary)]">{pb.supplierInvoiceNo} — {pb.partyName}</td>
                        <td className="p-2.5 font-mono text-[var(--text-secondary)]">{pb.date} • {pb.items.length} line(s) • {pb.status}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-bold">₹{pb.grandTotal.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  {vyaparPreviewTab === 'PAYMENTS' &&
                    vyaparBackup.vouchers.slice(0, 50).map((v, i) => (
                      <tr key={v.id}>
                        <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                        <td className="p-2.5 font-semibold text-[var(--text-primary)]">{v.voucherNumber} — {v.partyName}</td>
                        <td className="p-2.5 font-mono text-[var(--text-secondary)]">{v.date} • {v.type} • {v.paymentMode}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-bold">₹{v.totalAmount.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Column Mapping + Preview + Import */}
      {activeSheetData && previewResult && (
        <div className="space-y-4 pt-2 border-t border-[var(--border-primary)]">
          {/* Interactive Column Mapping */}
          <div className="hv-elevated border border-[var(--border-primary)] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-amber-400 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4" />
                <span>
                  {isHindi
                    ? `कॉलम मैपिंग जाँचें (${activeSheetData.rows.length} पंक्तियाँ मिलीं)`
                    : `Column Mapping (${activeSheetData.rows.length} rows detected)`}
                </span>
              </h4>
              <button
                type="button"
                onClick={() => setShowColumnMapper((v) => !v)}
                className="text-[11px] text-indigo-400 hover:underline font-bold cursor-pointer"
              >
                {showColumnMapper
                  ? isHindi ? 'कॉलम मैपिंग छुपाएँ' : 'Hide Mapper'
                  : isHindi ? 'कॉलम बदलें' : 'Edit Columns'}
              </button>
            </div>

            {showColumnMapper && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                {activeFields.map((field) => (
                  <div key={field.key} className="hv-surface border border-[var(--border-primary)] rounded-xl p-2 text-[11px] space-y-1">
                    <label className="block font-semibold text-[var(--text-secondary)] truncate">
                      {isHindi ? field.labelHi : field.labelEn}
                      {field.required && <span className="text-rose-400 ml-1">*</span>}
                    </label>
                    <select
                      value={mapping[field.key] || ''}
                      onChange={(e) => setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      className="w-full hv-input border rounded-lg px-2 py-1 font-mono text-[11px]"
                    >
                      <option value="">{isHindi ? '-- अनदेखा करें / ऑटो --' : '-- Ignore / Auto --'}</option>
                      {activeSheetData.headers.map((hdr) => (
                        <option key={hdr} value={hdr}>
                          {hdr}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* FY / Date Notice */}
          {previewResult.minDate && (
            <div className="hv-pill-amber border rounded-xl px-4 py-2 text-xs flex items-center gap-2">
              <Calendar className="w-4 h-4 shrink-0" />
              <span>
                {isHindi
                  ? `इस फ़ाइल में ${previewResult.minDate} से ${previewResult.maxDate} तक के ट्रांज़ैक्शन हैं।`
                  : `File spans transactions from ${previewResult.minDate} to ${previewResult.maxDate}.`}
              </span>
            </div>
          )}

          {/* Warnings */}
          {previewResult.warnings.length > 0 && (
            <div className="hv-pill-amber border rounded-xl p-3 text-[11px] space-y-1 max-h-24 overflow-y-auto">
              {previewResult.warnings.slice(0, 10).map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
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
                        ? 'कंपनी नाम / GSTIN असंगति — Excel / बाहरी डेटा इम्पोर्ट रोका गया'
                        : 'Company Name & GSTIN Mismatch — External File Import Blocked'}
                    </h4>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {isHindi
                        ? 'इस Excel/CSV/JSON फ़ाइल का हेडर किसी दूसरी कंपनी से मेल खाता है। गलत कंपनी का डेटा इम्पोर्ट करने से बहीखाते व GST रिपोर्ट खराब हो सकती हैं।'
                        : 'The company banner/metadata inside this spreadsheet belongs to a different entity. Importing mismatched data risks mixing client books and GST records.'}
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
                    {isHindi ? 'अपलोड फ़ाइल में पाई गई कंपनी (File Header)' : 'Company Detected in Uploaded File'}
                  </div>
                  <div className="font-bold text-[var(--text-primary)]">
                    {companyVerification.sourceCompanyName || (isHindi ? 'फ़ाइल में नाम नहीं' : 'Not Specified in File')}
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
                          ? 'मैं पुष्टि करता हूँ कि मैंने कंपनी नाम व GSTIN असंगति की जाँच कर ली है और इस फ़ाइल को सक्रिय कंपनी में इम्पोर्ट करने की जिम्मेदारी स्वीकार करता हूँ।'
                          : 'I explicitly confirm importing this spreadsheet despite Company Name / GSTIN mismatch and accept full accounting & GST compliance responsibility.'}
                      </span>
                    </label>
                    <input
                      type="text"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder={
                        isHindi
                          ? 'ओवरराइड कारण लिखें (वैकल्पिक — ऑडिट ट्रेल हेतु)...'
                          : 'Optional override reason for Audit Trail (e.g. trade name vs legal name)...'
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

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-emerald-400 font-extrabold tabular-nums">
                {totalPrepared} {isHindi ? 'इम्पोर्ट के लिए तैयार' : 'ready to import'}
              </span>
              {previewResult.skippedDuplicates > 0 && (
                <span className="text-[var(--text-muted)] text-[11px] tabular-nums">
                  ({previewResult.skippedDuplicates} {isHindi ? 'डुप्लीकेट स्किप' : 'duplicates skipped'})
                </span>
              )}
              {(entityType === 'SALES' || entityType === 'PURCHASES' || entityType === 'VOUCHERS') &&
                (previewResult.parties.length > 0 || previewResult.items.length > 0 || previewResult.accounts.length > 0) && (
                  <span className="text-[11px] text-indigo-400">
                    +{previewResult.parties.length} Party, +{previewResult.items.length} Item, +{previewResult.accounts.length} Ledger
                  </span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleClearFile}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl hv-pill-rose border text-xs font-bold cursor-pointer hover:opacity-90"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isHindi ? 'फ़ाइल हटाएँ' : 'Cancel / Remove'}</span>
              </button>
              <button
                type="button"
                disabled={isCompanyMismatchBlocked || (totalPrepared === 0 && itemUpdatesCount === 0)}
                onClick={handleConfirmImport}
                className={`flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-extrabold transition shadow-lg ${
                  !isCompanyMismatchBlocked && (totalPrepared > 0 || itemUpdatesCount > 0)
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
                      ? `एडमिन ओवरराइड से इम्पोर्ट करें (${totalPrepared})`
                      : `Admin Override & Import (${totalPrepared})`
                    : isHindi
                    ? `HisabVeda में इम्पोर्ट करें (${totalPrepared})`
                    : `Confirm & Import (${totalPrepared})`}
                </span>
              </button>
            </div>
          </div>

          {/* Preview Table */}
          <div className="hv-elevated border border-[var(--border-primary)] rounded-xl overflow-auto max-h-64">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] shadow-sm">
                <tr className="hv-surface border-b border-[var(--border-primary)] text-[var(--text-muted)] font-bold text-[11px] uppercase">
                  <th className="p-2.5">#</th>
                  <th className="p-2.5">Type</th>
                  <th className="p-2.5">Primary Name / No.</th>
                  <th className="p-2.5">Secondary / GSTIN / Date</th>
                  <th className="p-2.5 text-right">Amount / Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)] text-[11px]">
                {entityType === 'PARTIES' &&
                  previewResult.parties.slice(0, 50).map((p, i) => (
                    <tr key={p.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                      <td className="p-2.5"><span className="px-1.5 py-0.5 rounded border hv-pill-emerald font-bold">{p.type}</span></td>
                      <td className="p-2.5 font-semibold text-[var(--text-primary)]">{p.name}</td>
                      <td className="p-2.5 font-mono text-indigo-400">{p.gstin || p.phone || '-'}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-[var(--text-primary)]">₹{p.openingBalance.toLocaleString('en-IN')} {p.balanceType}</td>
                    </tr>
                  ))}
                {entityType === 'ITEMS' &&
                  previewResult.items.slice(0, 50).map((it, i) => {
                    const stockVal = Math.round((Number(it.currentStock) || 0) * (Number(it.purchasePrice) || 0) * 100) / 100;
                    return (
                      <tr key={it.id} className="hover:bg-[var(--hover-surface)]">
                        <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                        <td className="p-2.5"><span className="px-1.5 py-0.5 rounded border hv-pill-purple font-bold">ITEM</span></td>
                        <td className="p-2.5 font-semibold text-[var(--text-primary)]">{it.name}</td>
                        <td className="p-2.5 font-mono text-[var(--text-secondary)]">
                          HSN {it.hsnSacCode} • {it.taxRate}% GST • Qty: {it.currentStock} • Value: ₹{stockVal.toLocaleString('en-IN')}
                        </td>
                        <td className="p-2.5 text-right font-mono tabular-nums text-[var(--text-primary)]">₹{it.salesPrice.toLocaleString('en-IN')}</td>
                      </tr>
                    );
                  })}
                {entityType === 'ACCOUNTS' &&
                  previewResult.accounts.slice(0, 50).map((a, i) => (
                    <tr key={a.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                      <td className="p-2.5"><span className="px-1.5 py-0.5 rounded border hv-pill-indigo font-bold">{a.category}</span></td>
                      <td className="p-2.5 font-semibold text-[var(--text-primary)]">{a.name}</td>
                      <td className="p-2.5 text-[var(--text-muted)]">{a.mainGroup || a.subCategory}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-[var(--text-primary)]">₹{a.openingBalance.toLocaleString('en-IN')} {a.balanceType}</td>
                    </tr>
                  ))}
                {entityType === 'SALES' &&
                  previewResult.invoices.slice(0, 50).map((inv, i) => (
                    <tr key={inv.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                      <td className="p-2.5"><span className="px-1.5 py-0.5 rounded border hv-pill-sky font-bold">SALES</span></td>
                      <td className="p-2.5 font-semibold text-[var(--text-primary)]">{inv.invoiceNumber} — {inv.partyName}</td>
                      <td className="p-2.5 font-mono tabular-nums text-[var(--text-secondary)]">
                        {inv.date} • Tax ₹{inv.totalTax.toLocaleString('en-IN')}
                        {inv.totalDiscount > 0 ? ` • Disc -₹${inv.totalDiscount.toLocaleString('en-IN')}` : ''}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">₹{inv.grandTotal.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                {entityType === 'PURCHASES' &&
                  previewResult.purchaseInvoices.slice(0, 50).map((p, i) => (
                    <tr key={p.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                      <td className="p-2.5"><span className="px-1.5 py-0.5 rounded border hv-pill-amber font-bold">PURCHASE</span></td>
                      <td className="p-2.5 font-semibold text-[var(--text-primary)]">{p.supplierInvoiceNo} — {p.partyName}</td>
                      <td className="p-2.5 font-mono tabular-nums text-[var(--text-secondary)]">
                        {p.date} • Tax ₹{p.totalTax.toLocaleString('en-IN')}
                        {p.totalDiscount && p.totalDiscount > 0 ? ` • Disc -₹${p.totalDiscount.toLocaleString('en-IN')}` : ''}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">₹{p.grandTotal.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                {entityType === 'VOUCHERS' &&
                  previewResult.vouchers.slice(0, 50).map((v, i) => (
                    <tr key={v.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-2.5 text-[var(--text-muted)] tabular-nums">{i + 1}</td>
                      <td className="p-2.5"><span className="px-1.5 py-0.5 rounded border hv-pill-cyan font-bold">{v.type}</span></td>
                      <td className="p-2.5 font-semibold text-[var(--text-primary)]">{v.voucherNumber}</td>
                      <td className="p-2.5 text-[var(--text-secondary)] truncate max-w-xs">{v.date} • {v.entries.map((e) => e.accountName).join(' ↔ ')}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">₹{v.totalAmount.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
