import React, { useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Landmark,
  Layers,
  Printer,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  AlertTriangle,
} from 'lucide-react';
import { Account, AppData } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';
import {
  CashFlowLineItem,
  CashFlowStatementResult,
  formatCashFlowAmount,
} from '../../utils/cashFlow';
import { FinancialDetailPayload } from './FinancialDetailModal';

export interface CashFlowStatementViewProps {
  cashFlow: CashFlowStatementResult;
  data: AppData;
  periodLabel: string;
  isHindi: boolean;
  canExportData: boolean;
  method?: 'INDIRECT' | 'DIRECT';
  onMethodChange?: (next: 'INDIRECT' | 'DIRECT') => void;
  onOpenDetailModal: (payload: FinancialDetailPayload) => void;
  onInspectCashBankLedger: (acc: Account) => void;
  onExportExcel: () => void;
  onOpenPrintModal?: () => void;
  onBrowserPrint: () => void;
}

export const CashFlowStatementView: React.FC<CashFlowStatementViewProps> = ({
  cashFlow,
  data,
  periodLabel,
  isHindi,
  canExportData,
  method: controlledMethod,
  onMethodChange,
  onOpenDetailModal,
  onInspectCashBankLedger,
  onExportExcel,
  onOpenPrintModal,
  onBrowserPrint,
}) => {
  const [internalMethod, setInternalMethod] = useState<'INDIRECT' | 'DIRECT'>('INDIRECT');
  const activeMethod = controlledMethod ?? internalMethod;
  const setMethod = (next: 'INDIRECT' | 'DIRECT') => {
    setInternalMethod(next);
    onMethodChange?.(next);
  };

  const currency = data.company?.currency || 'INR';

  const openLineDrilldown = (item: CashFlowLineItem) => {
    if (item.drilldownKind === 'STOCK_VALUATION') {
      onOpenDetailModal({
        kind: 'STOCK_VALUATION',
        stockType: 'CLOSING',
        title: isHindi ? item.labelHi : item.label,
        subtitle: `${periodLabel} • ${item.formulaHint}`,
      });
      return;
    }

    onOpenDetailModal({
      kind: 'GROUP_LEDGERS',
      title: isHindi ? item.labelHi : item.label,
      subtitle: `${item.section} • ${item.subGroup} • ${periodLabel}`,
      formulaHint: item.formulaHint,
      metricLabel: isHindi ? 'नकद प्रवाह प्रभाव (Net Cash Effect)' : 'Net Cash Flow Impact',
      metricValue: item.amount,
      accounts: item.drilldownRows,
    });
  };

  const handleExportCsv = () => {
    const rows: string[][] = [
      ['Section', 'Sub-Classification', 'Particulars (AS-3 / Ind AS-7)', 'Amount'],
    ];

    if (activeMethod === 'INDIRECT') {
      rows.push([
        'A. OPERATING (INDIRECT)',
        'Profit Base',
        'Net Profit Before Tax',
        cashFlow.indirect.netProfitBeforeTax.toFixed(2),
      ]);
      for (const item of cashFlow.indirect.nonCashAdjustments) {
        rows.push(['A. OPERATING (INDIRECT)', item.subGroup, item.label, item.amount.toFixed(2)]);
      }
      rows.push([
        'A. OPERATING (INDIRECT)',
        'Subtotal',
        'Operating Profit before Working Capital Changes',
        cashFlow.indirect.operatingProfitBeforeWC.toFixed(2),
      ]);
      for (const item of cashFlow.indirect.workingCapitalChanges) {
        rows.push(['A. OPERATING (INDIRECT)', item.subGroup, item.label, item.amount.toFixed(2)]);
      }
      rows.push([
        'A. OPERATING (INDIRECT)',
        'Subtotal',
        'Cash Generated from Operations',
        cashFlow.indirect.cashGeneratedFromOperations.toFixed(2),
      ]);
      rows.push([
        'A. OPERATING (INDIRECT)',
        'Taxes Paid',
        'Less: Direct Taxes Paid (Net)',
        cashFlow.indirect.directTaxesPaid.toFixed(2),
      ]);
      rows.push([
        'A. OPERATING (INDIRECT)',
        'Total A',
        'Net Cash Flow from Operating Activities (A)',
        cashFlow.indirect.netCashFromOperating.toFixed(2),
      ]);
    } else {
      for (const item of cashFlow.direct.items) {
        rows.push(['A. OPERATING (DIRECT)', item.subGroup, item.label, item.amount.toFixed(2)]);
      }
      rows.push([
        'A. OPERATING (DIRECT)',
        'Total A',
        'Net Cash Flow from Operating Activities (A)',
        cashFlow.direct.netCashFromOperating.toFixed(2),
      ]);
    }

    for (const item of cashFlow.investing.items) {
      rows.push(['B. INVESTING', item.subGroup, item.label, item.amount.toFixed(2)]);
    }
    rows.push([
      'B. INVESTING',
      'Total B',
      'Net Cash Flow from Investing Activities (B)',
      cashFlow.investing.netCashFromInvesting.toFixed(2),
    ]);

    for (const item of cashFlow.financing.items) {
      rows.push(['C. FINANCING', item.subGroup, item.label, item.amount.toFixed(2)]);
    }
    rows.push([
      'C. FINANCING',
      'Total C',
      'Net Cash Flow from Financing Activities (C)',
      cashFlow.financing.netCashFromFinancing.toFixed(2),
    ]);

    rows.push([
      'RECONCILIATION',
      'Net Change',
      'Net Increase / (Decrease) in Cash & Cash Equivalents (A + B + C)',
      cashFlow.reconciliation.netChangeInCash.toFixed(2),
    ]);
    rows.push([
      'RECONCILIATION',
      'Opening',
      'Add: Opening Cash & Bank Balances',
      cashFlow.reconciliation.openingCashAndBank.toFixed(2),
    ]);
    rows.push([
      'RECONCILIATION',
      'Closing',
      'Equals: Closing Cash & Bank Balances',
      cashFlow.reconciliation.closingCashAndBank.toFixed(2),
    ]);
    rows.push([
      'RECONCILIATION',
      'BS Verification',
      'Balance Sheet Closing Cash & Bank',
      cashFlow.reconciliation.balanceSheetCashAndBank.toFixed(2),
    ]);

    const csv =
      '\uFEFF' +
      rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeComp = getSafeCompanyDisplayName(data.company, 'Company').replace(/[^a-zA-Z0-9]/g, '_');
    link.href = url;
    link.download = `${safeComp}_Cash_Flow_AS3_${activeMethod}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderLineRow = (item: CashFlowLineItem) => {
    const isOutflow = item.amount < -0.005;
    const isInflow = item.amount > 0.005;
    return (
      <tr
        key={item.id}
        onClick={() => openLineDrilldown(item)}
        className="group border-b border-[var(--border-subtle)] hover:bg-indigo-500/8 transition-colors cursor-pointer"
        title={item.formulaHint}
      >
        <td className="py-2.5 px-4 pl-7 text-sm text-[var(--text-primary)]">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="font-medium group-hover:text-indigo-400 transition-colors">
                {isHindi ? item.labelHi : item.label}
              </span>
              <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                {item.formulaHint}
              </div>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 shrink-0 transition-opacity" />
          </div>
        </td>
        <td className="py-2.5 px-3 text-xs text-[var(--text-muted)] hidden md:table-cell whitespace-nowrap">
          {item.subGroup}
        </td>
        <td
          className={`py-2.5 px-4 text-right font-mono tabular-nums text-sm font-semibold whitespace-nowrap ${
            isOutflow
              ? 'text-rose-400'
              : isInflow
              ? 'text-emerald-400'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          {formatCashFlowAmount(item.amount, currency)}
        </td>
      </tr>
    );
  };

  const { insights, reconciliation } = cashFlow;
  const healthBadgeClass =
    insights.operatingCashHealth.status === 'STRONG'
      ? 'hv-pill-emerald'
      : insights.operatingCashHealth.status === 'MODERATE'
      ? 'hv-pill-indigo'
      : insights.operatingCashHealth.status === 'STRAINED'
      ? 'hv-pill-amber'
      : 'hv-pill-rose';

  return (
    <div className="space-y-4">
      {/* Toolbar Header */}
      <div className="hv-surface rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl hv-pill-indigo border shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[var(--text-primary)] tracking-tight">
                {isHindi
                  ? 'नकद प्रवाह विवरण (Cash Flow Statement — AS-3 / Ind AS-7)'
                  : 'Cash Flow Statement (AS-3 / Ind AS-7 Compliant)'}
              </h2>
              {reconciliation.isReconciledWithBalanceSheet ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold hv-pill-emerald border whitespace-nowrap shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isHindi ? 'बैलेंस शीट से 100% मिलान' : 'Reconciled with Balance Sheet'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold hv-pill-amber border whitespace-nowrap shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {isHindi ? 'समाधान अंतर' : 'Variance Detected'}:{' '}
                  {formatCurrency(Math.abs(reconciliation.variance), currency)}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {periodLabel} •{' '}
              {isHindi
                ? 'किसी भी पंक्ति पर क्लिक करके लेजर और वाउचर विवरण देखें'
                : 'Click any line item to drill down into underlying ledgers and vouchers'}
            </p>
          </div>
        </div>

        {/* Method Toggle + Export & Print Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center hv-canvas p-1 rounded-xl border">
            <button
              type="button"
              onClick={() => setMethod('INDIRECT')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeMethod === 'INDIRECT'
                  ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? 'अप्रत्यक्ष विधि (Indirect AS-3)' : 'Indirect Method (AS-3)'}
            </button>
            <button
              type="button"
              onClick={() => setMethod('DIRECT')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeMethod === 'DIRECT'
                  ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? 'प्रत्यक्ष सारांश (Direct View)' : 'Direct Summary View'}
            </button>
          </div>

          {canExportData && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-2 rounded-xl border hv-elevated text-xs font-bold text-[var(--text-primary)] hover:border-indigo-500/40 transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                title="Export CSV"
              >
                <Download className="w-3.5 h-3.5 text-sky-400" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={onExportExcel}
                className="px-3 py-2 rounded-xl border hv-elevated text-xs font-bold text-[var(--text-primary)] hover:border-emerald-500/40 transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                title="Export 3-Sheet AS-3 Excel Workbook"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>Excel</span>
              </button>
            </>
          )}

          {onOpenPrintModal ? (
            <button
              type="button"
              onClick={onOpenPrintModal}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isHindi ? 'A4 प्रिंट / PDF' : 'A4 Print / PDF'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onBrowserPrint}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isHindi ? 'A4 प्रिंट / PDF' : 'A4 Print / PDF'}</span>
            </button>
          )}
        </div>
      </div>

      {/* AI Smart Cash Flow Insight Card */}
      <div className="hv-surface rounded-2xl border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg hv-pill-indigo border">
              <Sparkles className="w-4 h-4" />
            </span>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {isHindi
                ? 'AI स्मार्ट कैश फ्लो विश्लेषण (Smart Cash Flow Insights)'
                : 'AI Smart Cash Flow Intelligence'}
            </h3>
          </div>
          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${healthBadgeClass}`}>
            {isHindi ? insights.operatingCashHealth.labelHi : insights.operatingCashHealth.label}
            {insights.operatingCashHealth.cashConversionRatio !== null
              ? ` • ${insights.operatingCashHealth.cashConversionRatio.toFixed(0)}% ${
                  isHindi ? 'रूपांतरण' : 'PBT-to-Cash'
                }`
              : ''}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Card 1: Operating Cash Health */}
          <div className="hv-canvas rounded-xl border p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {isHindi ? 'परिचालन नकद स्वास्थ्य' : 'Operating Cash Health'}
            </div>
            <div
              className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                cashFlow.summary.operatingCash >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatCashFlowAmount(cashFlow.summary.operatingCash, currency)}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
              {isHindi
                ? insights.operatingCashHealth.summaryHi
                : insights.operatingCashHealth.summary}
            </p>
          </div>

          {/* Card 2: Working Capital Blockage */}
          <div className="hv-canvas rounded-xl border p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {isHindi ? 'कार्यशील पूंजी प्रभाव (WC Blockage)' : 'Working Capital Impact'}
            </div>
            <div
              className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                insights.workingCapitalBlockage.netWorkingCapitalChange >= 0
                  ? 'text-emerald-400'
                  : 'text-amber-400'
              }`}
            >
              {formatCashFlowAmount(
                insights.workingCapitalBlockage.netWorkingCapitalChange,
                currency
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
              {isHindi
                ? insights.workingCapitalBlockage.summaryHi
                : insights.workingCapitalBlockage.summary}
            </p>
          </div>

          {/* Card 3: Free Cash Flow */}
          <div className="hv-canvas rounded-xl border p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {isHindi ? 'फ्री कैश फ्लो (OCF − CapEx)' : 'Free Cash Flow (OCF − CapEx)'}
            </div>
            <div
              className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                insights.freeCashFlow.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatCashFlowAmount(insights.freeCashFlow.amount, currency)}
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
              {isHindi ? insights.freeCashFlow.summaryHi : insights.freeCashFlow.summary}
            </p>
          </div>
        </div>
      </div>

      {/* 4 Activity Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="hv-surface rounded-xl border p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-semibold">
            <span>{isHindi ? 'A. परिचालन (Operating)' : 'A. Operating Activities'}</span>
            {cashFlow.summary.operatingCash >= 0 ? (
              <TrendingUp className="w-4 h-4 text-emerald-400" />
            ) : (
              <TrendingDown className="w-4 h-4 text-rose-400" />
            )}
          </div>
          <div
            className={`mt-1.5 text-lg font-bold font-mono tabular-nums ${
              cashFlow.summary.operatingCash >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCashFlowAmount(cashFlow.summary.operatingCash, currency)}
          </div>
        </div>

        <div className="hv-surface rounded-xl border p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-semibold">
            <span>{isHindi ? 'B. निवेश (Investing)' : 'B. Investing Activities'}</span>
            <Building2 className="w-4 h-4 text-sky-400" />
          </div>
          <div
            className={`mt-1.5 text-lg font-bold font-mono tabular-nums ${
              cashFlow.summary.investingCash >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCashFlowAmount(cashFlow.summary.investingCash, currency)}
          </div>
        </div>

        <div className="hv-surface rounded-xl border p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-semibold">
            <span>{isHindi ? 'C. वित्तपोषण (Financing)' : 'C. Financing Activities'}</span>
            <Landmark className="w-4 h-4 text-indigo-400" />
          </div>
          <div
            className={`mt-1.5 text-lg font-bold font-mono tabular-nums ${
              cashFlow.summary.financingCash >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCashFlowAmount(cashFlow.summary.financingCash, currency)}
          </div>
        </div>

        <div className="hv-surface rounded-xl border p-3.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-semibold">
            <span>{isHindi ? 'अंतिम नकद व बैंक शेष' : 'Closing Cash & Bank'}</span>
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-[var(--text-primary)]">
            {formatCashFlowAmount(reconciliation.closingCashAndBank, currency)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums mt-0.5">
            {isHindi ? 'शुद्ध बदलाव' : 'Net Flow (A+B+C)'}:{' '}
            {formatCashFlowAmount(reconciliation.netChangeInCash, currency)}
          </div>
        </div>
      </div>

      {/* Main AS-3 / Ind AS-7 Cash Flow Table */}
      <div className="hv-surface rounded-2xl border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="hv-canvas border-b border-[var(--border-primary)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <th className="py-3 px-4">
                  {isHindi
                    ? `विवरण (Particulars — ${activeMethod === 'INDIRECT' ? 'अप्रत्यक्ष विधि' : 'प्रत्यक्ष सारांश'})`
                    : `Particulars (${activeMethod === 'INDIRECT' ? 'AS-3 Indirect Method' : 'Direct Summary View'})`}
                </th>
                <th className="py-3 px-3 hidden md:table-cell">
                  {isHindi ? 'उप-वर्ग' : 'Classification'}
                </th>
                <th className="py-3 px-4 text-right">
                  {isHindi ? `राशि (${currency})` : `Amount (${currency})`}
                </th>
              </tr>
            </thead>
            <tbody>
              {/* SECTION A: OPERATING ACTIVITIES */}
              <tr className="bg-indigo-500/12 border-b border-[var(--border-primary)]">
                <td colSpan={3} className="py-2.5 px-4 text-xs font-extrabold uppercase tracking-wider text-indigo-400">
                  A.{' '}
                  {isHindi
                    ? 'परिचालन गतिविधियों से नकद प्रवाह (Cash Flow from Operating Activities)'
                    : 'CASH FLOW FROM OPERATING ACTIVITIES'}
                </td>
              </tr>

              {activeMethod === 'INDIRECT' ? (
                <>
                  {/* Net Profit Before Tax */}
                  <tr
                    onClick={() =>
                      onOpenDetailModal({
                        kind: 'GROUP_LEDGERS',
                        title: isHindi
                          ? 'कर-पूर्व शुद्ध लाभ — P&L लेजर विवरण'
                          : 'Net Profit Before Tax — Underlying P&L Ledgers',
                        subtitle: `${periodLabel} • AS-3 Indirect Starting Base`,
                        formulaHint:
                          'Net Profit After Tax (from Trading & P&L) + Income Tax / Direct Tax Expense.',
                        metricLabel: isHindi ? 'कर-पूर्व शुद्ध लाभ (PBT)' : 'Net Profit Before Tax',
                        metricValue: cashFlow.indirect.netProfitBeforeTax,
                        accounts: cashFlow.indirect.pnlRows,
                      })
                    }
                    className="group border-b border-[var(--border-subtle)] hv-canvas/50 hover:bg-indigo-500/8 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 px-4 text-sm font-bold text-[var(--text-primary)]">
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          {isHindi
                            ? 'कर-पूर्व शुद्ध लाभ (Net Profit Before Tax)'
                            : 'Net Profit Before Tax'}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100" />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--text-muted)] hidden md:table-cell">
                      Profit Base
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums text-sm font-bold whitespace-nowrap ${
                        cashFlow.indirect.netProfitBeforeTax >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {formatCashFlowAmount(cashFlow.indirect.netProfitBeforeTax, currency)}
                    </td>
                  </tr>

                  {/* Non-Cash Adjustments Sub-Header */}
                  <tr className="hv-canvas border-b border-[var(--border-subtle)]">
                    <td
                      colSpan={3}
                      className="py-1.5 px-4 text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]"
                    >
                      {isHindi
                        ? 'गैर-नकद एवं गैर-परिचालन मदों का समायोजन (Adjustments for Non-Cash & Non-Operating Items):'
                        : 'Adjustments for Non-Cash & Non-Operating Items:'}
                    </td>
                  </tr>
                  {cashFlow.indirect.nonCashAdjustments.map(renderLineRow)}

                  {/* Operating Profit before Working Capital Changes */}
                  <tr className="hv-elevated border-b border-[var(--border-primary)] font-semibold">
                    <td className="py-2.5 px-4 text-sm text-[var(--text-primary)]">
                      {isHindi
                        ? 'कार्यशील पूंजी परिवर्तन से पूर्व परिचालन लाभ'
                        : 'Operating Profit before Working Capital Changes'}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--text-muted)] hidden md:table-cell">
                      Subtotal
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-sm font-bold text-[var(--text-primary)] whitespace-nowrap">
                      {formatCashFlowAmount(cashFlow.indirect.operatingProfitBeforeWC, currency)}
                    </td>
                  </tr>

                  {/* Working Capital Changes Sub-Header */}
                  <tr className="hv-canvas border-b border-[var(--border-subtle)]">
                    <td
                      colSpan={3}
                      className="py-1.5 px-4 text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]"
                    >
                      {isHindi
                        ? 'कार्यशील पूंजी में परिवर्तन (Changes in Working Capital):'
                        : 'Changes in Working Capital:'}
                    </td>
                  </tr>
                  {cashFlow.indirect.workingCapitalChanges.map(renderLineRow)}

                  {/* Cash Generated from Operations */}
                  <tr className="hv-elevated border-b border-[var(--border-subtle)] font-semibold">
                    <td className="py-2.5 px-4 text-sm text-[var(--text-primary)]">
                      {isHindi
                        ? 'परिचालन से उत्पन्न नकदी (Cash Generated from Operations)'
                        : 'Cash Generated from Operations'}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--text-muted)] hidden md:table-cell">
                      Subtotal
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-sm font-bold text-[var(--text-primary)] whitespace-nowrap">
                      {formatCashFlowAmount(cashFlow.indirect.cashGeneratedFromOperations, currency)}
                    </td>
                  </tr>

                  {/* Direct Taxes Paid */}
                  <tr
                    onClick={() =>
                      onOpenDetailModal({
                        kind: 'GROUP_LEDGERS',
                        title: isHindi
                          ? 'प्रत्यक्ष कर भुगतान (Direct Taxes Paid)'
                          : 'Direct Taxes Paid (Income Tax / Advance Tax)',
                        subtitle: `${periodLabel} • AS-3 Para 34 Operating Tax Cash Flow`,
                        formulaHint:
                          'Income Tax Expense adjusted for changes in Advance Tax, TDS Receivable & Provision for Income Tax.',
                        metricLabel: isHindi ? 'प्रत्यक्ष कर नकद प्रवाह' : 'Direct Taxes Paid',
                        metricValue: cashFlow.indirect.directTaxesPaid,
                        accounts: cashFlow.indirect.directTaxesRows,
                      })
                    }
                    className="group border-b border-[var(--border-subtle)] hover:bg-indigo-500/8 transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 px-4 pl-7 text-sm text-[var(--text-primary)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium group-hover:text-indigo-400">
                          {isHindi
                            ? 'घटाएँ: प्रत्यक्ष कर भुगतान (Less: Direct Taxes Paid)'
                            : 'Less: Direct Taxes Paid (Net)'}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100" />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--text-muted)] hidden md:table-cell">
                      Direct Tax
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums text-sm font-semibold whitespace-nowrap ${
                        cashFlow.indirect.directTaxesPaid < -0.005
                          ? 'text-rose-400'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {formatCashFlowAmount(cashFlow.indirect.directTaxesPaid, currency)}
                    </td>
                  </tr>
                </>
              ) : (
                cashFlow.direct.items.map(renderLineRow)
              )}

              {/* Operating Total */}
              <tr className="hv-elevated border-y border-[var(--border-primary)]">
                <td colSpan={2} className="py-3 px-4 text-sm font-extrabold text-[var(--text-primary)]">
                  {isHindi
                    ? 'परिचालन गतिविधियों से शुद्ध नकद प्रवाह (A)'
                    : 'Net Cash Flow from Operating Activities (A)'}
                </td>
                <td
                  className={`py-3 px-4 text-right font-mono tabular-nums text-base font-extrabold whitespace-nowrap ${
                    cashFlow.summary.operatingCash >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatCashFlowAmount(cashFlow.summary.operatingCash, currency)}
                </td>
              </tr>

              {/* SECTION B: INVESTING ACTIVITIES */}
              <tr className="bg-sky-500/12 border-b border-[var(--border-primary)]">
                <td colSpan={3} className="py-2.5 px-4 text-xs font-extrabold uppercase tracking-wider text-sky-400">
                  B.{' '}
                  {isHindi
                    ? 'निवेश गतिविधियों से नकद प्रवाह (Cash Flow from Investing Activities)'
                    : 'CASH FLOW FROM INVESTING ACTIVITIES'}
                </td>
              </tr>
              {cashFlow.investing.items.map(renderLineRow)}
              <tr className="hv-elevated border-y border-[var(--border-primary)]">
                <td colSpan={2} className="py-3 px-4 text-sm font-extrabold text-[var(--text-primary)]">
                  {isHindi
                    ? 'निवेश गतिविधियों से शुद्ध नकद प्रवाह (B)'
                    : 'Net Cash Flow from Investing Activities (B)'}
                </td>
                <td
                  className={`py-3 px-4 text-right font-mono tabular-nums text-base font-extrabold whitespace-nowrap ${
                    cashFlow.summary.investingCash >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatCashFlowAmount(cashFlow.summary.investingCash, currency)}
                </td>
              </tr>

              {/* SECTION C: FINANCING ACTIVITIES */}
              <tr className="bg-purple-500/12 border-b border-[var(--border-primary)]">
                <td colSpan={3} className="py-2.5 px-4 text-xs font-extrabold uppercase tracking-wider text-purple-400">
                  C.{' '}
                  {isHindi
                    ? 'वित्तपोषण गतिविधियों से नकद प्रवाह (Cash Flow from Financing Activities)'
                    : 'CASH FLOW FROM FINANCING ACTIVITIES'}
                </td>
              </tr>
              {cashFlow.financing.items.map(renderLineRow)}
              <tr className="hv-elevated border-y border-[var(--border-primary)]">
                <td colSpan={2} className="py-3 px-4 text-sm font-extrabold text-[var(--text-primary)]">
                  {isHindi
                    ? 'वित्तपोषण गतिविधियों से शुद्ध नकद प्रवाह (C)'
                    : 'Net Cash Flow from Financing Activities (C)'}
                </td>
                <td
                  className={`py-3 px-4 text-right font-mono tabular-nums text-base font-extrabold whitespace-nowrap ${
                    cashFlow.summary.financingCash >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatCashFlowAmount(cashFlow.summary.financingCash, currency)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Opening & Closing Cash Reconciliation Proof */}
      <div className="hv-surface rounded-2xl border overflow-hidden">
        <div className="p-4 border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2 hv-canvas">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {isHindi
                ? 'प्रारंभिक और अंतिम नकद शेष समाधान प्रमाण (Cash & Bank Reconciliation Proof)'
                : 'Opening & Closing Cash & Bank Reconciliation Proof'}
            </h3>
          </div>
          {reconciliation.isReconciledWithBalanceSheet ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold hv-pill-emerald border">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {isHindi ? 'बैलेंस शीट से सत्यापित (Reconciled)' : 'Reconciled with Balance Sheet'}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold hv-pill-amber border">
              <AlertTriangle className="w-3.5 h-3.5" />
              {formatCurrency(reconciliation.variance, currency)}
            </span>
          )}
        </div>

        <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Exact Mathematical Equation Proof */}
          <div className="hv-canvas rounded-xl border divide-y divide-[var(--border-subtle)]">
            <div className="p-3 flex items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-[var(--text-secondary)]">
                {isHindi
                  ? 'नकद व बैंक में शुद्ध वृद्धि / (कमी) (A + B + C)'
                  : 'Net Increase / (Decrease) in Cash & Equivalents (A + B + C)'}
              </span>
              <span
                className={`font-mono tabular-nums font-bold ${
                  reconciliation.netChangeInCash >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatCashFlowAmount(reconciliation.netChangeInCash, currency)}
              </span>
            </div>

            <div className="p-3 flex items-center justify-between gap-2 text-sm">
              <div>
                <div className="font-semibold text-[var(--text-secondary)]">
                  {isHindi
                    ? 'जोड़ें: प्रारंभिक नकद एवं बैंक शेष'
                    : 'Add: Opening Cash & Bank Balances'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                  Cash: {formatCashFlowAmount(reconciliation.openingCashInHand, currency)} + Bank:{' '}
                  {formatCashFlowAmount(reconciliation.openingBankBalances, currency)}
                </div>
              </div>
              <span className="font-mono tabular-nums font-bold text-[var(--text-primary)]">
                {formatCashFlowAmount(reconciliation.openingCashAndBank, currency)}
              </span>
            </div>

            <div className="p-3.5 flex items-center justify-between gap-2 hv-elevated">
              <div>
                <div className="font-extrabold text-sm text-[var(--text-primary)]">
                  {isHindi
                    ? 'बराबर: अंतिम नकद एवं बैंक शेष (Closing Cash & Bank)'
                    : 'Equals: Closing Cash & Bank Balances'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                  Cash: {formatCashFlowAmount(reconciliation.closingCashInHand, currency)} + Bank:{' '}
                  {formatCashFlowAmount(reconciliation.closingBankBalances, currency)}
                </div>
              </div>
              <span className="font-mono tabular-nums text-base font-extrabold text-emerald-400">
                {formatCashFlowAmount(reconciliation.closingCashAndBank, currency)}
              </span>
            </div>

            <div className="p-3 flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)]">
                {isHindi
                  ? 'बैलेंस शीट अंतिम नकद व बैंक योग (Verification)'
                  : 'Balance Sheet Closing Cash & Bank Total'}
              </span>
              <div className="flex items-center gap-2 font-mono tabular-nums">
                <span className="font-bold text-[var(--text-primary)]">
                  {formatCashFlowAmount(reconciliation.balanceSheetCashAndBank, currency)}
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-bold ${
                    reconciliation.isReconciledWithBalanceSheet
                      ? 'hv-pill-emerald border'
                      : 'hv-pill-rose border'
                  }`}
                >
                  Diff: {formatCurrency(Math.abs(reconciliation.bsVariance), currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Clickable Cash & Bank Ledger Schedule */}
          <div className="hv-canvas rounded-xl border overflow-hidden flex flex-col">
            <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between text-xs font-bold text-[var(--text-secondary)]">
              <span>
                {isHindi
                  ? 'नकद व बैंक खाता-वार समाधान (क्लिक करके वाउचर देखें)'
                  : 'Cash & Bank Ledgers (Click row to inspect vouchers)'}
              </span>
              {reconciliation.contraVolume > 0 && (
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  Contra Transfers: {formatCurrency(reconciliation.contraVolume, currency)}
                </span>
              )}
            </div>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 px-3">Ledger</th>
                    <th className="py-2 px-2.5 text-right">Opening</th>
                    <th className="py-2 px-2.5 text-right">Receipts</th>
                    <th className="py-2 px-2.5 text-right">Payments</th>
                    <th className="py-2 px-3 text-right">Closing</th>
                  </tr>
                </thead>
                <tbody>
                  {reconciliation.cashAndBankLedgers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[var(--text-muted)]">
                        {isHindi
                          ? 'इस अवधि में कोई सक्रिय नकद या बैंक खाता शेष नहीं मिला।'
                          : 'No active Cash or Bank ledger balances in this period.'}
                      </td>
                    </tr>
                  ) : (
                    reconciliation.cashAndBankLedgers.map((row) => (
                      <tr
                        key={row.account.id}
                        onClick={() => onInspectCashBankLedger(row.account)}
                        className="group border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-indigo-500/8 transition-colors cursor-pointer"
                      >
                        <td className="py-2 px-3 font-medium text-[var(--text-primary)] group-hover:text-indigo-400">
                          <div className="flex items-center gap-1.5">
                            {row.kind === 'CASH' ? (
                              <ArrowUpRight className="w-3 h-3 text-amber-400 shrink-0" />
                            ) : (
                              <ArrowDownRight className="w-3 h-3 text-sky-400 shrink-0" />
                            )}
                            <span className="truncate">{row.account.name}</span>
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                          {formatCashFlowAmount(row.openingSigned, currency)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-emerald-400">
                          {formatCurrency(row.periodReceipts, currency)}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums text-rose-400">
                          {formatCurrency(row.periodPayments, currency)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">
                          {formatCashFlowAmount(row.closingSigned, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
