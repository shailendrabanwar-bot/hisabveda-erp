import React, { useMemo, useState } from 'react';
import {
  FileCode2,
  FolderArchive,
  Download,
  Calendar,
  CheckCircle2,
  FileSpreadsheet,
  Eye,
  EyeOff,
  Lock,
  BookOpenCheck,
  ArrowRight,
  AlertTriangle,
  ShieldCheck,
  History,
  X
} from 'lucide-react';
import { AppData, UserRole } from '../../types';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import {
  ALL_FINANCIAL_YEARS,
  FinancialYearRange,
  getAvailableFinancialYears,
  getCurrentFinancialYearStart,
} from '../../utils/fiscalYear';
import { auditBooksZeroDifference } from '../../utils/accounting';
import { calculateCashFlowStatement } from '../../utils/cashFlow';
import { formatCurrency } from '../../utils/storage';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';
import {
  AuditWorkbookEntry,
  buildCaAuditPackZip,
  buildTallyXmlExport,
  CaAuditDateMode,
  resolveCaAuditPeriodData,
  triggerBinaryDownload,
} from '../../utils/caAuditExport';

interface CaAuditCenterProps {
  data: AppData;
  masterData?: AppData;
  activeFyRange?: FinancialYearRange;
  isHindi: boolean;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  onOpenAuditTrailViewer?: () => void;
}

export const CaAuditCenter: React.FC<CaAuditCenterProps> = ({
  data: activeFyData,
  masterData,
  activeFyRange,
  isHindi,
  activeUserRole = 'ADMIN',
  permissions,
  onOpenAuditTrailViewer,
}) => {
  const fullSource = masterData || activeFyData;
  const effectiveRole = normalizeUserRole(activeUserRole);
  const perms = permissions || getRolePermissions(effectiveRole);

  const currentFyStart = getCurrentFinancialYearStart();
  const availableFys = useMemo(
    () =>
      getAvailableFinancialYears(fullSource).filter(
        (f) => f.fyStart !== ALL_FINANCIAL_YEARS
      ),
    [fullSource]
  );

  const initialMode: CaAuditDateMode =
    activeFyRange?.fyStart === ALL_FINANCIAL_YEARS
      ? 'ALL_YEARS'
      : activeFyRange?.fyStart && activeFyRange.fyStart !== currentFyStart
      ? 'SPECIFIC_FY'
      : 'CURRENT_FY';

  const [dateMode, setDateMode] = useState<CaAuditDateMode>(initialMode);
  const [selectedFyStart, setSelectedFyStart] = useState<string>(
    activeFyRange?.fyStart && activeFyRange.fyStart !== ALL_FINANCIAL_YEARS
      ? activeFyRange.fyStart
      : currentFyStart
  );
  const [fromDate, setFromDate] = useState<string>(currentFyStart);
  const [toDate, setToDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );

  // Tally export options
  const [includeMasters, setIncludeMasters] = useState<boolean>(true);
  const [includeVouchers, setIncludeVouchers] = useState<boolean>(true);
  const [showXmlPreview, setShowXmlPreview] = useState<boolean>(false);

  // Status feedback
  const [busyAction, setBusyAction] = useState<'XML' | 'ZIP' | string | null>(null);
  const [lastExportMessage, setLastExportMessage] = useState<string | null>(null);
  const [drillSection, setDrillSection] = useState<
    'MASTERS' | 'VOUCHERS' | 'SALES' | 'PURCHASES' | 'RECEIPT' | 'PAYMENT' | 'CONTRA' | 'JOURNAL' | 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'DIFF' | null
  >(null);

  const resolved = useMemo(
    () =>
      resolveCaAuditPeriodData(fullSource, {
        mode: dateMode,
        fyStart: selectedFyStart,
        fromDate,
        toDate,
      }),
    [fullSource, dateMode, selectedFyStart, fromDate, toDate]
  );

  const periodData = resolved.filteredData;
  const currency = periodData.company.currency || '₹';

  const zeroDiffAudit = useMemo(
    () => auditBooksZeroDifference(periodData),
    [periodData]
  );

  const tallyPreview = useMemo(
    () =>
      buildTallyXmlExport(periodData, {
        fyLabel: resolved.fyFileToken,
        includeMasters,
        includeVouchers,
      }),
    [periodData, resolved.fyFileToken, includeMasters, includeVouchers]
  );

  const packSummary = useMemo(() => {
    const activeInv = (periodData.invoices || []).filter((i) => i.status !== 'CANCELLED' && i.invoiceType !== 'DELIVERY_CHALLAN');
    const activePur = (periodData.purchaseInvoices || []).filter((p) => p.status !== 'CANCELLED');
    const activeVch = (periodData.vouchers || []).filter(
      (v) => !(v as any).isOptional && !(v as any).isCancelled
    );
    const notesCount = (periodData.debitCreditNotes || []).length;
    const ledgersCount = (periodData.accounts || []).filter((a) => !a.isGroup).length;
    const totalSalesVal = activeInv.reduce((s, i) => s + (i.grandTotal || 0), 0);
    const totalPurVal = activePur.reduce((s, p) => s + (p.grandTotal || 0), 0);

    return {
      activeInvCount: activeInv.length,
      activePurCount: activePur.length,
      activeVchCount: activeVch.length,
      notesCount,
      ledgersCount,
      partiesCount: (periodData.parties || []).length,
      totalSalesVal,
      totalPurVal,
      dayBookCount: activeInv.length + activePur.length + activeVch.length + notesCount,
      cashBankTxCount: activeVch.filter((v) => v.type === 'RECEIPT' || v.type === 'PAYMENT' || v.type === 'CONTRA').length,
    };
  }, [periodData]);

  const cashFlowPreview = useMemo(() => calculateCashFlowStatement(periodData), [periodData]);

  const auditWorkbookCatalog = useMemo(
    () => [
      {
        filename: '01_Trial_Balance.xlsx',
        label: isHindi ? 'ट्रायल बैलेंस (Opening, Dr/Cr, Closing)' : 'Trial Balance (Opening, Period Dr/Cr, Closing)',
        count: `${tallyPreview.stats.ledgerMastersCount} ledgers`,
      },
      {
        filename: '02_Profit_and_Loss.xlsx',
        label: isHindi ? 'ट्रेडिंग एवं लाभ-हानि खाता (P&L Statement)' : 'Trading & Profit and Loss Statement',
        count: '2 sections',
      },
      {
        filename: '03_Balance_Sheet.xlsx',
        label: isHindi ? 'बैलेंस शीट (Liabilities & Assets)' : 'Balance Sheet (Liabilities & Assets Summary)',
        count: zeroDiffAudit.isZeroDifference ? 'Balanced' : 'Diff check',
      },
      {
        filename: '04_GSTR1_Sales_Register.xlsx',
        label: isHindi ? 'GSTR-1 बिक्री रजिस्टर (B2B, B2C, HSN)' : 'GSTR-1 Sales Register (B2B, B2C, HSN & Notes)',
        count: `${packSummary.activeInvCount} invoices`,
      },
      {
        filename: '05_GSTR2_Purchase_Register.xlsx',
        label: isHindi ? 'GSTR-2 खरीद एवं ITC रजिस्टर' : 'GSTR-2 Purchase & Input Tax Credit (ITC) Register',
        count: `${packSummary.activePurCount} bills`,
      },
      {
        filename: '06_DayBook_All_Vouchers.xlsx',
        label: isHindi ? 'डे-बुक (सभी वाउचर व इनवॉइस लॉग)' : 'Day Book (Complete Chronological Entry Log)',
        count: `${packSummary.dayBookCount} entries`,
      },
      {
        filename: '07_Cash_and_Bank_Book.xlsx',
        label: isHindi ? 'कैश एवं बैंक बुक (BRS मिलान हेतु)' : 'Cash & Bank Book (For Statement Reconciliation)',
        count: `${packSummary.cashBankTxCount} cash/bank vch`,
      },
      {
        filename: '08_Cash_Flow_Statement_AS3.xlsx',
        label: isHindi ? 'कैश फ्लो स्टेटमेंट (AS-3 / Ind AS-7 प्रारूप)' : 'Cash Flow Statement (AS-3 Indirect, Direct & Cash Proof)',
        count: cashFlowPreview.reconciliation.isReconciledWithBalanceSheet ? 'Reconciled' : 'Check proof',
      },
    ],
    [isHindi, tallyPreview.stats.ledgerMastersCount, zeroDiffAudit.isZeroDifference, packSummary, cashFlowPreview.reconciliation.isReconciledWithBalanceSheet]
  );

  const handleDownloadTallyXml = () => {
    if (!perms.canExportData) return;
    setBusyAction('XML');
    try {
      triggerBinaryDownload(
        tallyPreview.xml,
        tallyPreview.filename,
        'application/xml;charset=utf-8'
      );
      setLastExportMessage(
        isHindi
          ? `Tally XML सफलतापूर्वक डाउनलोड हुआ: ${tallyPreview.filename}`
          : `Downloaded Tally XML: ${tallyPreview.filename} (${tallyPreview.stats.ledgerMastersCount} masters, ${tallyPreview.stats.vouchersCount} vouchers)`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadAuditPackZip = async () => {
    if (!perms.canExportData) return;
    setBusyAction('ZIP');
    try {
      const pack = await buildCaAuditPackZip(periodData, {
        periodLabel: resolved.periodLabel,
        fyShortLabel: resolved.fyShortLabel,
        fyFileToken: resolved.fyFileToken,
      });
      triggerBinaryDownload(pack.blob, pack.filename, 'application/zip');
      setLastExportMessage(
        isHindi
          ? `CA Audit Pack (.zip) सफलतापूर्वक डाउनलोड हुआ: ${pack.filename} (8 Excel फाइलें)`
          : `Downloaded CA Audit Pack: ${pack.filename} with all 8 structured Excel workbooks`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadSingleWorkbook = async (targetFilename: string) => {
    if (!perms.canExportData) return;
    setBusyAction(targetFilename);
    try {
      const pack = await buildCaAuditPackZip(periodData, {
        periodLabel: resolved.periodLabel,
        fyShortLabel: resolved.fyShortLabel,
        fyFileToken: resolved.fyFileToken,
      });
      const entry: AuditWorkbookEntry | undefined = pack.workbooks.find(
        (w) => w.filename === targetFilename
      );
      if (entry) {
        triggerBinaryDownload(
          entry.bytes,
          entry.filename,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        setLastExportMessage(`Downloaded ${entry.filename}`);
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="md:flex-1 md:min-h-0 flex flex-col p-4 md:p-5 gap-4 max-w-7xl mx-auto w-full md:overflow-hidden">
      {/* Pinned Top Header & Date-Range Controls */}
      <div className="shrink-0 sticky top-11 md:static z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col gap-3 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5 truncate">
              <BookOpenCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="truncate">
                {isHindi
                  ? 'CA एवं ऑडिट एक्सपोर्ट केंद्र (CA & Audit Center)'
                  : 'CA & Audit Export Center'}
              </span>
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 truncate">
              {getSafeCompanyDisplayName(periodData.company)} · GSTIN: {periodData.company.gstin || 'Unregistered'} ·{' '}
              <span className="font-mono">{resolved.periodLabel}</span>
            </p>
          </div>

          {/* Date-Range Selection Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] mr-1">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" />
              <span className="font-medium">{isHindi ? 'अवधि चुनें:' : 'Period:'}</span>
            </div>

            <select
              aria-label="Audit Export Date Range Mode"
              value={dateMode}
              onChange={(e) => setDateMode(e.target.value as CaAuditDateMode)}
              className="hv-input px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-primary)] focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="CURRENT_FY">
                {isHindi ? 'वर्तमान वित्तीय वर्ष (Current FY)' : 'Current Financial Year'}
              </option>
              <option value="SPECIFIC_FY">
                {isHindi ? 'चयनित वित्तीय वर्ष (Select FY)' : 'Select Financial Year'}
              </option>
              <option value="CUSTOM_RANGE">
                {isHindi ? 'कस्टम दिनांक सीमा (Custom Dates)' : 'Custom Date Range'}
              </option>
              <option value="ALL_YEARS">
                {isHindi ? 'सभी वर्ष (All Years)' : 'All Years Cumulative'}
              </option>
            </select>

            {dateMode === 'SPECIFIC_FY' && (
              <select
                aria-label="Select Financial Year"
                value={selectedFyStart}
                onChange={(e) => setSelectedFyStart(e.target.value)}
                className="hv-input px-2.5 py-1.5 rounded-lg text-xs font-mono border border-[var(--border-primary)] focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {availableFys.map((fy) => (
                  <option key={fy.fyStart} value={fy.fyStart}>
                    {fy.label} ({fy.count} tx)
                  </option>
                ))}
              </select>
            )}

            {dateMode === 'CUSTOM_RANGE' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Export From Date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="hv-input px-2 py-1.5 rounded-lg text-xs font-mono border border-[var(--border-primary)] focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <span className="text-xs text-[var(--text-secondary)]">to</span>
                <input
                  type="date"
                  aria-label="Export To Date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="hv-input px-2 py-1.5 rounded-lg text-xs font-mono border border-[var(--border-primary)] focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            )}

            {onOpenAuditTrailViewer && (
              <button
                type="button"
                onClick={onOpenAuditTrailViewer}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white hv-keep-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer whitespace-nowrap ml-auto lg:ml-2"
                title="Open MCA 2023 Audit Trail & Version Diff Inspector"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-200" />
                <span>{isHindi ? 'MCA ऑडिट ट्रेल व डिफ' : 'Audit Trail & Diffs'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setDrillSection('MASTERS')}
            className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-lg px-3 py-2.5 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
            title={isHindi ? 'लेजर एवं पार्टी मास्टर्स देखें' : 'Click to inspect masters & parties'}
          >
            <div className="text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 font-semibold truncate">
              {isHindi ? 'लेजर एवं पार्टी मास्टर्स' : 'Masters Ready'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 truncate">
              {tallyPreview.stats.ledgerMastersCount}
              <span className="text-xs font-normal text-slate-600 dark:text-slate-400 ml-1.5">
                ({packSummary.partiesCount} parties)
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDrillSection('VOUCHERS')}
            className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-lg px-3 py-2.5 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
            title={isHindi ? 'वाउचर व बिल देखें' : 'Click to inspect vouchers & bills'}
          >
            <div className="text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 font-semibold truncate">
              {isHindi ? 'कुल वाउचर एवं बिल' : 'Vouchers & Bills'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 truncate">
              {tallyPreview.stats.vouchersCount}
              <span className="text-xs font-normal text-slate-600 dark:text-slate-400 ml-1.5">
                in period
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDrillSection('SALES')}
            className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-lg px-3 py-2.5 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
            title={isHindi ? 'बिक्री एवं खरीद देखें' : 'Click to inspect sales invoices'}
          >
            <div className="text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-300 font-semibold truncate">
              {isHindi ? 'बिक्री / खरीद टर्नओवर' : 'Sales / Purchase Total'}
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 truncate">
              {formatCurrency(packSummary.totalSalesVal, currency)}{' '}
              <span className="text-slate-500 dark:text-slate-400 font-normal">/</span>{' '}
              {formatCurrency(packSummary.totalPurVal, currency)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDrillSection('DIFF')}
            className={`text-left rounded-lg px-3 py-2.5 min-w-0 overflow-hidden transition cursor-pointer shadow-xs border ${
              zeroDiffAudit.isZeroDifference
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 hover:border-emerald-400'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 hover:border-amber-400'
            }`}
            title={isHindi ? 'ट्रायल बैलेंस मिलान देखें' : 'Click to inspect books reconciliation summary'}
          >
            <div className="text-[11px] uppercase tracking-wider text-slate-700 dark:text-slate-300 font-semibold truncate">
              {isHindi ? 'ट्रायल बैलेंस मिलान' : 'Books Reconciliation'}
            </div>
            <div className="text-sm font-bold mt-1 flex items-center gap-1.5 min-w-0">
              {zeroDiffAudit.isZeroDifference ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                  <span className="text-emerald-700 dark:text-emerald-300 font-mono tabular-nums truncate">
                    Dr = Cr ({currency}0.00 Diff)
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
                  <span className="text-amber-800 dark:text-amber-300 font-mono tabular-nums truncate">
                    Diff {formatCurrency(zeroDiffAudit.trialBalanceDiff, currency)}
                  </span>
                </>
              )}
            </div>
          </button>
        </div>

        {!perms.canExportData && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs">
            <Lock className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <span>
              {isHindi
                ? `वर्तमान भूमिका (${effectiveRole}) को डेटा एक्सपोर्ट करने का अधिकार नहीं है। Admin या Auditor लॉगिन का उपयोग करें।`
                : `Export actions are disabled for role "${effectiveRole}". Switch to Admin, Accountant, or Auditor role to download CA exports.`}
            </span>
          </div>
        )}

        {lastExportMessage && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
              <span className="truncate">{lastExportMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setLastExportMessage(null)}
              className="text-[11px] font-semibold underline hover:opacity-80 shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Export Cards Body */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-4">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {/* ============================================================== */}
          {/* FEATURE 1: EXPORT TO TALLY (.XML)                              */}
          {/* ============================================================== */}
          <section className="hv-surface border border-[var(--border-primary)] rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-center shrink-0">
                  <FileCode2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    {isHindi
                      ? '1. टैली XML एक्सपोर्ट (TallyPrime / Tally.ERP 9)'
                      : '1. Export to Tally (.xml)'}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    TallyPrime &amp; Tally.ERP 9 Compatible ·{' '}
                    <span className="font-mono text-[var(--text-primary)]">
                      {tallyPreview.filename}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            {/* Masters & Vouchers Breakdown */}
            <div className="hv-elevated border border-[var(--border-primary)] rounded-lg p-3.5 space-y-3">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={includeMasters}
                    onChange={(e) => setIncludeMasters(e.target.checked)}
                    className="rounded border-[var(--border-primary)] accent-indigo-500"
                  />
                  <span>
                    Include All Masters ({tallyPreview.stats.ledgerMastersCount} ledgers)
                  </span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={includeVouchers}
                    onChange={(e) => setIncludeVouchers(e.target.checked)}
                    className="rounded border-[var(--border-primary)] accent-indigo-500"
                  />
                  <span>
                    Include Vouchers ({tallyPreview.stats.vouchersCount} entries)
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums">
                {([
                  { key: 'SALES' as const, label: 'Sales', count: tallyPreview.stats.salesCount },
                  { key: 'PURCHASES' as const, label: 'Purchase', count: tallyPreview.stats.purchaseCount },
                  { key: 'RECEIPT' as const, label: 'Receipt', count: tallyPreview.stats.receiptCount },
                  { key: 'PAYMENT' as const, label: 'Payment', count: tallyPreview.stats.paymentCount },
                  { key: 'CONTRA' as const, label: 'Contra', count: tallyPreview.stats.contraCount },
                  { key: 'JOURNAL' as const, label: 'Journal', count: tallyPreview.stats.journalCount },
                  { key: 'CREDIT_NOTE' as const, label: 'Credit Note', count: tallyPreview.stats.creditNoteCount },
                  { key: 'DEBIT_NOTE' as const, label: 'Debit Note', count: tallyPreview.stats.debitNoteCount },
                ]).map((entry) => (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => setDrillSection(entry.key)}
                    className="text-left p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 transition cursor-pointer min-w-0 overflow-hidden"
                    title={`Inspect ${entry.label} records`}
                  >
                    <span className="text-slate-600 dark:text-slate-400 block text-[11px] font-sans truncate">{entry.label}</span>
                    <span className="font-bold text-indigo-700 dark:text-indigo-300">{entry.count}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 3-Step On-Screen CA Guide */}
            <div className="hv-elevated border border-[var(--border-primary)] rounded-lg p-3.5 space-y-2">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {isHindi
                  ? 'टैली में इम्पोर्ट करने की 3-चरणीय मार्गदर्शिका (CA Guide):'
                  : 'How to import in Tally (3-Step CA Guide):'}
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                How to import in Tally: <span className="text-[var(--text-primary)] font-medium">Gateway of Tally</span>{' '}
                <ArrowRight className="w-3 h-3 inline mx-0.5 text-indigo-400" />{' '}
                <span className="text-[var(--text-primary)] font-medium">Import</span>{' '}
                <ArrowRight className="w-3 h-3 inline mx-0.5 text-indigo-400" />{' '}
                <span className="text-[var(--text-primary)] font-medium">Vouchers / Masters</span>{' '}
                <ArrowRight className="w-3 h-3 inline mx-0.5 text-indigo-400" />{' '}
                Select <span className="font-mono text-[var(--text-primary)]">{tallyPreview.filename}</span>.
              </p>
              <ol className="text-xs text-[var(--text-secondary)] space-y-1 pl-4 list-decimal">
                <li>
                  Import <strong className="text-[var(--text-primary)]">Masters</strong> first (all Party GSTINs, Opening Balances &amp; Duties &amp; Taxes groups are included in <code className="font-mono">All Masters</code>).
                </li>
                <li>
                  Import <strong className="text-[var(--text-primary)]">Vouchers</strong> with balanced Dr/Cr lines (<code className="font-mono">YYYYMMDD</code> dates, CGST/SGST/IGST &amp; narration).
                </li>
                <li>
                  Verify Trial Balance &amp; GST Returns directly inside TallyPrime / Tally.ERP 9.
                </li>
              </ol>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={!perms.canExportData || (!includeMasters && !includeVouchers) || busyAction !== null}
                onClick={handleDownloadTallyXml}
                className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>
                  {busyAction === 'XML'
                    ? 'Generating XML...'
                    : isHindi
                    ? 'Tally XML (.xml) डाउनलोड करें'
                    : 'Export Tally XML (.xml)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowXmlPreview((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[var(--border-primary)] hv-elevated hover:opacity-90 text-xs font-medium text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
              >
                {showXmlPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showXmlPreview ? 'Hide XML Preview' : 'Preview XML'}</span>
              </button>
            </div>

            {showXmlPreview && (
              <div className="border border-[var(--border-primary)] rounded-lg overflow-hidden">
                <div className="px-3 py-1.5 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]">
                  <span>{tallyPreview.filename} (first 120 lines)</span>
                  <span>{(tallyPreview.xml.length / 1024).toFixed(1)} KB</span>
                </div>
                <pre className="p-3 text-[11px] font-mono text-[var(--text-secondary)] overflow-x-auto max-h-64 overflow-y-auto leading-relaxed">
                  {tallyPreview.xml.split('\n').slice(0, 120).join('\n')}
                </pre>
              </div>
            )}
          </section>

          {/* ============================================================== */}
          {/* FEATURE 2: COMPLETE CA AUDIT PACK (.ZIP)                       */}
          {/* ============================================================== */}
          <section className="hv-surface border border-[var(--border-primary)] rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
                  <FolderArchive className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    {isHindi
                      ? '2. संपूर्ण CA ऑडिट पैक (.zip)'
                      : '2. Complete CA Audit Pack (.zip)'}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    8 Audit-Ready Excel Workbooks ·{' '}
                    <span className="font-mono text-[var(--text-primary)]">
                      HisabVeda_CA_Audit_Pack_{resolved.fyFileToken}.zip
                    </span>
                  </p>
                </div>
              </div>
            </div>

            {/* 8 Workbooks Manifest Table */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-auto max-h-[380px] w-full">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Workbook File</th>
                    <th className="py-2 px-2 font-semibold">Coverage</th>
                    <th className="py-2 px-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {auditWorkbookCatalog.map((item) => {
                    const targetDrill =
                      item.filename.startsWith('01_') ? 'MASTERS' :
                      item.filename.startsWith('02_') || item.filename.startsWith('03_') ? 'DIFF' :
                      item.filename.startsWith('04_') ? 'SALES' :
                      item.filename.startsWith('05_') ? 'PURCHASES' :
                      item.filename.startsWith('06_') ? 'VOUCHERS' :
                      'RECEIPT';
                    return (
                    <tr
                      key={item.filename}
                      onClick={() => setDrillSection(targetDrill)}
                      className="hover:bg-indigo-50/50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                    >
                      <td className="py-2 px-3">
                        <div className="font-mono font-medium text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="underline decoration-indigo-300 dark:decoration-indigo-700">{item.filename}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {item.label}
                        </div>
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {item.count}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          disabled={!perms.canExportData || busyAction !== null}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDownloadSingleWorkbook(item.filename);
                          }}
                          title={`Download ${item.filename}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-[11px] font-medium text-slate-800 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>.xlsx</span>
                        </button>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>

            <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              Every Excel workbook includes <strong className="text-[var(--text-primary)]">Business Name, GSTIN, Financial Year &amp; Timestamp</strong> in header rows and pure numeric Debit/Credit/Balance columns without currency symbols for instant CA Pivot/SUM formulas.
            </div>

            <button
              type="button"
              disabled={!perms.canExportData || busyAction !== null}
              onClick={handleDownloadAuditPackZip}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              <FolderArchive className="w-4 h-4 shrink-0" />
              <span>
                {busyAction === 'ZIP'
                  ? 'Building 8 Workbooks & Compressing .zip...'
                  : isHindi
                  ? 'संपूर्ण CA ऑडिट पैक (.zip) डाउनलोड करें'
                  : 'Download Complete CA Audit Pack (.zip)'}
              </span>
            </button>
          </section>
        </div>
      </div>

      {/* CA Audit Center Record Preview Drilldown Modal */}
      {drillSection && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDrillSection(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[85vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  {drillSection === 'MASTERS' && 'Ledger & Party Masters Preview'}
                  {drillSection === 'VOUCHERS' && 'All Accounting Vouchers Preview'}
                  {drillSection === 'SALES' && 'Active Sales Invoices Preview'}
                  {drillSection === 'PURCHASES' && 'Active Purchase Bills Preview'}
                  {drillSection === 'RECEIPT' && 'Receipt Vouchers Preview'}
                  {drillSection === 'PAYMENT' && 'Payment Vouchers Preview'}
                  {drillSection === 'CONTRA' && 'Contra Vouchers Preview'}
                  {drillSection === 'JOURNAL' && 'Journal Vouchers Preview'}
                  {drillSection === 'CREDIT_NOTE' && 'Credit Notes Preview'}
                  {drillSection === 'DEBIT_NOTE' && 'Debit Notes Preview'}
                  {drillSection === 'DIFF' && 'Books Zero-Difference Reconciliation Summary'}
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">{resolved.periodLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrillSection(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-auto flex-1 p-4 text-xs">
              {drillSection === 'MASTERS' && (
                <table className="w-full text-left border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-2.5">Account / Ledger</th>
                      <th className="p-2.5">Group / Type</th>
                      <th className="p-2.5 text-right">Opening Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    {(periodData.accounts || []).filter((a) => !a.isGroup).map((acc) => (
                      <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="p-2.5 font-semibold text-slate-900 dark:text-white">{acc.name}</td>
                        <td className="p-2.5 text-slate-600 dark:text-slate-300">{acc.type}</td>
                        <td className="p-2.5 text-right font-mono text-slate-800 dark:text-slate-200">{formatCurrency(acc.openingBalance || 0, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {drillSection === 'SALES' && (
                <table className="w-full text-left border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-2.5">Invoice No</th>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Customer</th>
                      <th className="p-2.5 text-right">Grand Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                    {(periodData.invoices || []).filter((i) => i.status !== 'CANCELLED' && i.invoiceType !== 'DELIVERY_CHALLAN').map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="p-2.5 font-bold text-indigo-700 dark:text-indigo-300">{inv.invoiceNumber}</td>
                        <td className="p-2.5 text-slate-600 dark:text-slate-300">{inv.date}</td>
                        <td className="p-2.5 font-sans font-medium text-slate-900 dark:text-white">{inv.partyName}</td>
                        <td className="p-2.5 text-right font-bold text-emerald-700 dark:text-emerald-300">{formatCurrency(inv.grandTotal || 0, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {drillSection === 'PURCHASES' && (
                <table className="w-full text-left border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-2.5">Bill No</th>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Vendor</th>
                      <th className="p-2.5 text-right">Grand Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                    {(periodData.purchaseInvoices || []).filter((p) => p.status !== 'CANCELLED').map((pur) => (
                      <tr key={pur.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="p-2.5 font-bold text-indigo-700 dark:text-indigo-300">{pur.billNumber}</td>
                        <td className="p-2.5 text-slate-600 dark:text-slate-300">{pur.date}</td>
                        <td className="p-2.5 font-sans font-medium text-slate-900 dark:text-white">{pur.partyName}</td>
                        <td className="p-2.5 text-right font-bold text-amber-700 dark:text-amber-300">{formatCurrency(pur.grandTotal || 0, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {(drillSection === 'CREDIT_NOTE' || drillSection === 'DEBIT_NOTE') && (
                <table className="w-full text-left border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-2.5">Note No</th>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Party</th>
                      <th className="p-2.5 text-right">Grand Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                    {(periodData.debitCreditNotes || []).filter((n) => n.type === drillSection).map((n) => (
                      <tr key={n.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="p-2.5 font-bold text-indigo-700 dark:text-indigo-300">{n.noteNumber}</td>
                        <td className="p-2.5 text-slate-600 dark:text-slate-300">{n.date}</td>
                        <td className="p-2.5 font-sans font-medium text-slate-900 dark:text-white">{n.partyName}</td>
                        <td className="p-2.5 text-right font-bold text-slate-900 dark:text-white">{formatCurrency(n.grandTotal || 0, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {(drillSection === 'VOUCHERS' || drillSection === 'RECEIPT' || drillSection === 'PAYMENT' || drillSection === 'CONTRA' || drillSection === 'JOURNAL') && (
                <table className="w-full text-left border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-2.5">Voucher No</th>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Type</th>
                      <th className="p-2.5">Party / Narration</th>
                      <th className="p-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                    {(periodData.vouchers || [])
                      .filter((v) => !(v as any).isOptional && !(v as any).isCancelled)
                      .filter((v) => drillSection === 'VOUCHERS' || v.type === drillSection)
                      .map((v) => (
                        <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                          <td className="p-2.5 font-bold text-indigo-700 dark:text-indigo-300">{v.voucherNumber}</td>
                          <td className="p-2.5 text-slate-600 dark:text-slate-300">{v.date}</td>
                          <td className="p-2.5 font-sans text-slate-700 dark:text-slate-200">{v.type}</td>
                          <td className="p-2.5 font-sans text-slate-700 dark:text-slate-300 max-w-xs truncate">{v.partyName || v.narration || '-'}</td>
                          <td className="p-2.5 text-right font-bold text-slate-900 dark:text-white">{formatCurrency(v.totalAmount || 0, currency)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}

              {drillSection === 'DIFF' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase block">Total Debits</span>
                      <span className="text-base font-bold font-mono text-slate-900 dark:text-white">{formatCurrency(zeroDiffAudit.trialBalanceDr, currency)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase block">Total Credits</span>
                      <span className="text-base font-bold font-mono text-slate-900 dark:text-white">{formatCurrency(zeroDiffAudit.trialBalanceCr, currency)}</span>
                    </div>
                    <div className={`p-3 rounded-xl border ${zeroDiffAudit.isZeroDifference ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60' : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60'}`}>
                      <span className="text-[11px] font-semibold uppercase block text-slate-700 dark:text-slate-300">Difference</span>
                      <span className={`text-base font-bold font-mono ${zeroDiffAudit.isZeroDifference ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}`}>
                        {formatCurrency(zeroDiffAudit.trialBalanceDiff, currency)}
                      </span>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                    {zeroDiffAudit.isZeroDifference
                      ? 'Double-entry Trial Balance is perfectly reconciled (Dr = Cr). Books are ready for CA sign-off and Tally XML export.'
                      : 'There is a Trial Balance difference. Review opening balances and recent journal vouchers or open the Audit Trail Viewer.'}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-end gap-2">
              {onOpenAuditTrailViewer && drillSection === 'DIFF' && (
                <button
                  type="button"
                  onClick={() => {
                    setDrillSection(null);
                    onOpenAuditTrailViewer();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                >
                  Open Audit Trail & Diffs
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrillSection(null)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
