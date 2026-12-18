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
  History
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
        count: zeroDiffAudit.isBalanced ? 'Balanced' : 'Diff check',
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
    [isHindi, tallyPreview.stats.ledgerMastersCount, zeroDiffAudit.isBalanced, packSummary, cashFlowPreview.reconciliation.isReconciledWithBalanceSheet]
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
      <div className="shrink-0 hv-surface border border-[var(--border-primary)] rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[var(--text-primary)] tracking-tight flex items-center gap-2.5">
              <BookOpenCheck className="w-5 h-5 text-indigo-400 shrink-0" />
              <span>
                {isHindi
                  ? 'CA एवं ऑडिट एक्सपोर्ट केंद्र (CA & Audit Center)'
                  : 'CA & Audit Export Center'}
              </span>
            </h1>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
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
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[var(--border-primary)]">
          <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-medium">
              {isHindi ? 'लेजर एवं पार्टी मास्टर्स' : 'Masters Ready'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-[var(--text-primary)] mt-0.5">
              {tallyPreview.stats.ledgerMastersCount}
              <span className="text-xs font-normal text-[var(--text-secondary)] ml-1.5">
                ({packSummary.partiesCount} parties)
              </span>
            </div>
          </div>

          <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-medium">
              {isHindi ? 'कुल वाउचर एवं बिल' : 'Vouchers & Bills'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-[var(--text-primary)] mt-0.5">
              {tallyPreview.stats.vouchersCount}
              <span className="text-xs font-normal text-[var(--text-secondary)] ml-1.5">
                in period
              </span>
            </div>
          </div>

          <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-medium">
              {isHindi ? 'बिक्री / खरीद टर्नओवर' : 'Sales / Purchase Total'}
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-[var(--text-primary)] mt-1">
              {formatCurrency(packSummary.totalSalesVal, currency)}{' '}
              <span className="text-[var(--text-secondary)] font-normal">/</span>{' '}
              {formatCurrency(packSummary.totalPurVal, currency)}
            </div>
          </div>

          <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-medium">
              {isHindi ? 'ट्रायल बैलेंस मिलान' : 'Books Reconciliation'}
            </div>
            <div className="text-sm font-bold mt-1 flex items-center gap-1.5">
              {zeroDiffAudit.isBalanced ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-emerald-400 font-mono tabular-nums">
                    Dr = Cr ({currency}0.00 Diff)
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-amber-400 font-mono tabular-nums">
                    Diff {formatCurrency(zeroDiffAudit.difference, currency)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {!perms.canExportData && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              {isHindi
                ? `वर्तमान भूमिका (${effectiveRole}) को डेटा एक्सपोर्ट करने का अधिकार नहीं है। Admin या Auditor लॉगिन का उपयोग करें।`
                : `Export actions are disabled for role "${effectiveRole}". Switch to Admin, Accountant, or Auditor role to download CA exports.`}
            </span>
          </div>
        )}

        {lastExportMessage && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{lastExportMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setLastExportMessage(null)}
              className="text-[11px] underline hover:opacity-80 shrink-0"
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
                <div className="w-10 h-10 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
                  <FileCode2 className="w-5 h-5 text-indigo-400" />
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

              <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[var(--border-primary)] text-xs font-mono tabular-nums">
                <div>
                  <span className="text-[var(--text-secondary)] block text-[11px] font-sans">Sales</span>
                  <span className="font-semibold text-[var(--text-primary)]">{tallyPreview.stats.salesCount}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block text-[11px] font-sans">Purchase</span>
                  <span className="font-semibold text-[var(--text-primary)]">{tallyPreview.stats.purchaseCount}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block text-[11px] font-sans">Receipt</span>
                  <span className="font-semibold text-[var(--text-primary)]">{tallyPreview.stats.receiptCount}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block text-[11px] font-sans">Payment</span>
                  <span className="font-semibold text-[var(--text-primary)]">{tallyPreview.stats.paymentCount}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block text-[11px] font-sans">Contra</span>
                  <span className="font-semibold text-[var(--text-primary)]">{tallyPreview.stats.contraCount}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block text-[11px] font-sans">Journal</span>
                  <span className="font-semibold text-[var(--text-primary)]">{tallyPreview.stats.journalCount}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block text-[11px] font-sans">Credit Note</span>
                  <span className="font-semibold text-[var(--text-primary)]">{tallyPreview.stats.creditNoteCount}</span>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)] block text-[11px] font-sans">Debit Note</span>
                  <span className="font-semibold text-[var(--text-primary)]">{tallyPreview.stats.debitNoteCount}</span>
                </div>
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
                <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <FolderArchive className="w-5 h-5 text-emerald-400" />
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
            <div className="border border-[var(--border-primary)] rounded-lg overflow-x-auto w-full">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] text-[var(--text-secondary)]">
                    <th className="py-2 px-3 font-semibold">Workbook File</th>
                    <th className="py-2 px-2 font-semibold">Coverage</th>
                    <th className="py-2 px-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {auditWorkbookCatalog.map((item) => (
                    <tr key={item.filename} className="hover:bg-[var(--bg-elevated)]/60">
                      <td className="py-2 px-3">
                        <div className="font-mono font-medium text-[var(--text-primary)] flex items-center gap-1.5">
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>{item.filename}</span>
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                          {item.label}
                        </div>
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                        {item.count}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          disabled={!perms.canExportData || busyAction !== null}
                          onClick={() => handleDownloadSingleWorkbook(item.filename)}
                          title={`Download ${item.filename}`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-primary)] hover:border-emerald-500/50 text-[11px] font-medium text-[var(--text-primary)] disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>.xlsx</span>
                        </button>
                      </td>
                    </tr>
                  ))}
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
    </div>
  );
};
