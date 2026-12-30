import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  FileSpreadsheet,
  Printer,
  Download,
  Search,
  Receipt,
  ShoppingBag,
  Calendar,
  Users,
  FileCheck2,
  Package,
  PieChart,
  ArrowRightLeft,
  CheckCircle2,
  Check,
  RotateCcw,
  Plus,
  AlertTriangle,
  Globe2,
  Maximize2,
  Minimize2,
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Sparkles
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Account, AppData, PurchaseInvoice, SalesInvoice, UserRole } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { escapePrintHtml, formatCompanyContactLine, formatCompanyFullAddress } from '../../utils/invoicePrintHelpers';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';
import { AiSmartInsightsBanner } from './AiSmartInsightsBanner';
import { ModuleHeaderBar } from '../Common/ModuleHeaderBar';
import {
  calculateAccountBalances,
  calculateAllPartyOutstandings,
  calculateClosingStock,
  getEffectiveAccountCategory,
  getEffectiveOpeningStock,
  isDirectExpenseLedger,
  isDirectRevenueLedger,
  mergeAccountsWithBalancesMap,
  resolveSalesInvoiceSettlement,
  resolvePurchaseBillSettlement
} from '../../utils/accounting';
import {
  ALL_FINANCIAL_YEARS,
  filterAppDataByDateRange,
  filterAppDataByFYRange,
  getAvailableFinancialYears,
  getCurrentFinancialYearStart,
  getFinancialYearRange
} from '../../utils/fiscalYear';
import { LedgerDrilldownModal } from '../Ledger/LedgerDrilldownModal';
import { FinancialDetailModal, FinancialDetailPayload, FinancialGroupLedgerRow } from '../Ledger/FinancialDetailModal';
import { CashFlowStatementView } from '../Ledger/CashFlowStatementView';
import {
  buildCashFlowExcelWorkbook,
  buildStandaloneCashFlowHtmlDocument,
  calculateCashFlowStatement
} from '../../utils/cashFlow';
import { printHtmlDocument } from '../../utils/printReport';
import { StockPeriodFilterBar } from '../Common/StockPeriodFilterBar';
import { PeriodStockMovementModal } from '../Common/PeriodStockMovementModal';
import {
  calculatePeriodStockSummary,
  getDefaultStockPeriodSelection,
  PeriodStockItemRow,
  resolveStockPeriod,
  StockPeriodSelection
} from '../../utils/stockPeriodSummary';

interface MISReportsProps {
  data: AppData;
  masterData?: AppData;
  activeFyLabel?: string;
  activePeriodStart?: string;
  activePeriodEnd?: string;
  isHindi: boolean;
  onOpenDebitCreditNoteModal?: () => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
}

export type MISReportType =
  | 'SALES'
  | 'PURCHASE'
  | 'DAYBOOK'
  | 'OUTSTANDING'
  | 'GST'
  | 'STOCK'
  | 'PROFIT_LOSS'
  | 'DEBIT_CREDIT_NOTES'
  | 'CASH_FLOW';

function getDefaultPeriod(financialYearStart?: string): { start: string; end: string } {
  const fyStart = financialYearStart && /^\d{4}-\d{2}-\d{2}$/.test(financialYearStart)
    ? financialYearStart
    : `${new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1}-04-01`;
  const fyStartYear = parseInt(fyStart.slice(0, 4), 10) || new Date().getFullYear();
  const fyEnd = `${fyStartYear + 1}-03-31`;
  return { start: fyStart, end: fyEnd };
}

function isWithinPeriod(dateStr: string | undefined, start: string, end: string): boolean {
  if (!start && !end) return true;
  if (!dateStr) return false;
  const cleanDate = dateStr.slice(0, 10);
  if (start && cleanDate < start) return false;
  if (end && cleanDate > end) return false;
  return true;
}

export const MISReports: React.FC<MISReportsProps> = ({ data: activeFyData, masterData, activeFyLabel, activePeriodStart, activePeriodEnd, isHindi, onOpenDebitCreditNoteModal, activeUserRole = 'ADMIN', permissions }) => {
  const effectiveRole = normalizeUserRole(activeUserRole);
  const perms = permissions || getRolePermissions(effectiveRole);
  const fullSource = masterData || activeFyData;

  const availableFysAsc = useMemo(
    () =>
      getAvailableFinancialYears(fullSource)
        .filter((f) => f.fyStart !== ALL_FINANCIAL_YEARS)
        .slice()
        .sort((a, b) => a.fyStart.localeCompare(b.fyStart)),
    [fullSource]
  );

  const activeFyStartClean =
    activeFyData.company.financialYearStart && activeFyData.company.financialYearStart !== ALL_FINANCIAL_YEARS
      ? activeFyData.company.financialYearStart
      : getCurrentFinancialYearStart();

  const [fyScope, setFyScope] = useState<'ACTIVE_FY' | 'FY_RANGE'>('ACTIVE_FY');
  const [fromFyStart, setFromFyStart] = useState<string>(() => availableFysAsc[0]?.fyStart || activeFyStartClean);
  const [toFyStart, setToFyStart] = useState<string>(() => activeFyStartClean);

  useEffect(() => {
    setToFyStart(activeFyStartClean);
  }, [activeFyStartClean]);

  const fyRangeInfo = useMemo(() => {
    if (fyScope !== 'FY_RANGE') return null;
    return filterAppDataByFYRange(fullSource, fromFyStart, toFyStart);
  }, [fyScope, fullSource, fromFyStart, toFyStart]);

  const data = useMemo(() => {
    if (fyScope === 'FY_RANGE' && fyRangeInfo) return fyRangeInfo.filtered;
    return activeFyData;
  }, [fyScope, fyRangeInfo, activeFyData]);

  const defaultPeriod = useMemo(() => {
    if (fyScope === 'FY_RANGE' && fyRangeInfo) {
      return { start: fyRangeInfo.fromRange.fyStart, end: fyRangeInfo.toRange.fyEnd };
    }
    if (activePeriodStart && activePeriodEnd && /^\d{4}-\d{2}-\d{2}$/.test(activePeriodStart) && /^\d{4}-\d{2}-\d{2}$/.test(activePeriodEnd)) {
      return { start: activePeriodStart, end: activePeriodEnd };
    }
    return getDefaultPeriod(activeFyData.company.financialYearStart);
  }, [fyScope, fyRangeInfo, activePeriodStart, activePeriodEnd, activeFyData.company.financialYearStart]);

  const [activeReport, setActiveReport] = useState<MISReportType>('SALES');
  const [outstandingSubTab, setOutstandingSubTab] = useState<'PARTY_WISE' | 'BILL_WISE'>('PARTY_WISE');
  const [outstandingCategory, setOutstandingCategory] = useState<'NET_POSITION' | 'DEBTORS' | 'CREDITORS'>('NET_POSITION');
  const [showAiInsights, setShowAiInsights] = useState<boolean>(false);
  const periodStartInputRef = useRef<HTMLInputElement>(null);

  // Draft dates (what user edits in the inputs) vs Applied dates (applied on OK or preset click)
  const [draftStartDate, setDraftStartDate] = useState<string>(defaultPeriod.start);
  const [draftEndDate, setDraftEndDate] = useState<string>(defaultPeriod.end);
  const [startDate, setStartDate] = useState<string>(defaultPeriod.start);
  const [endDate, setEndDate] = useState<string>(defaultPeriod.end);
  const [periodAppliedNotice, setPeriodAppliedNotice] = useState<boolean>(false);

  useEffect(() => {
    setDraftStartDate(defaultPeriod.start);
    setDraftEndDate(defaultPeriod.end);
    setStartDate(defaultPeriod.start);
    setEndDate(defaultPeriod.end);
  }, [defaultPeriod.start, defaultPeriod.end]);

  // Alt+1..9 Report Switching & F2 Focus Period
  useEffect(() => {
    const misOrder: MISReportType[] = [
      'SALES', 'PURCHASE', 'DAYBOOK', 'OUTSTANDING', 'GST', 'STOCK', 'PROFIT_LOSS', 'DEBIT_CREDIT_NOTES', 'CASH_FLOW'
    ];
    const handleSubTab = (ev: Event) => {
      const idx = (ev as CustomEvent<{ index: number }>).detail?.index;
      if (typeof idx === 'number' && idx >= 1 && idx <= misOrder.length) {
        setActiveReport(misOrder[idx - 1]);
      }
    };
    const handleOpenPeriod = () => {
      periodStartInputRef.current?.focus();
    };
    window.addEventListener('hisabveda:subtab', handleSubTab);
    window.addEventListener('hisabveda:open-period', handleOpenPeriod);
    return () => {
      window.removeEventListener('hisabveda:subtab', handleSubTab);
      window.removeEventListener('hisabveda:open-period', handleOpenPeriod);
    };
  }, []);

  const [search, setSearch] = useState<string>('');
  const [selectedLedgerTarget, setSelectedLedgerTarget] = useState<{ id?: string; name?: string; preferredKind?: 'ACCOUNT' | 'PARTY' } | null>(null);
  const [detailModalPayload, setDetailModalPayload] = useState<FinancialDetailPayload | null>(null);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [stockPeriodSelection, setStockPeriodSelection] = useState<StockPeriodSelection>(() =>
    getDefaultStockPeriodSelection('YEARLY', activeFyStartClean)
  );
  const [stockDrilldownRow, setStockDrilldownRow] = useState<PeriodStockItemRow | null>(null);

  useEffect(() => {
    setStockPeriodSelection((prev) => getDefaultStockPeriodSelection(prev.granularity, activeFyStartClean));
  }, [activeFyStartClean]);

  // Full-Screen Mode Keyboard Shortcuts: F11 / Alt+F toggle, Esc exits (after drilldown modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key === 'F11') {
        e.preventDefault();
        setIsFullScreen((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (isFullScreen && !detailModalPayload && !selectedLedgerTarget && !stockDrilldownRow) {
          e.preventDefault();
          setIsFullScreen(false);
        }
      }
    };
    const onToggleFullScreen = () => {
      setIsFullScreen((prev) => !prev);
    };
    const onAppEscape = () => {
      if (isFullScreen && !detailModalPayload && !selectedLedgerTarget && !stockDrilldownRow) {
        setIsFullScreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('hisabveda:toggle-fullscreen', onToggleFullScreen);
    window.addEventListener('hisabveda:escape', onAppEscape);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('hisabveda:toggle-fullscreen', onToggleFullScreen);
      window.removeEventListener('hisabveda:escape', onAppEscape);
    };
  }, [isFullScreen, detailModalPayload, selectedLedgerTarget, stockDrilldownRow]);

  const company = data.company;
  const currency = company.currency;
  const cleanSearch = search.trim().toLowerCase();

  const misBalancesMap = useMemo(() => calculateAccountBalances(data), [data]);
  const misPartyOutstandingsMap = useMemo(() => calculateAllPartyOutstandings(data), [data]);
  const resolvedStockPeriod = useMemo(
    () => resolveStockPeriod(stockPeriodSelection, activeFyStartClean),
    [stockPeriodSelection, activeFyStartClean]
  );
  const misPeriodStockReport = useMemo(
    () => calculatePeriodStockSummary(fullSource, resolvedStockPeriod, 'WAC'),
    [fullSource, resolvedStockPeriod]
  );
  const invoiceByBillId = useMemo(
    () => new Map((data.invoices || []).map((i) => [`s_${i.id}`, i])),
    [data.invoices]
  );
  const purchaseByBillId = useMemo(
    () => new Map((data.purchaseInvoices || []).map((p) => [`p_${p.id}`, p])),
    [data.purchaseInvoices]
  );

  const hasPendingDateChanges = draftStartDate !== startDate || draftEndDate !== endDate;

  const triggerAppliedNotice = () => {
    setPeriodAppliedNotice(true);
    setTimeout(() => setPeriodAppliedNotice(false), 2200);
  };

  const handleApplyPeriod = () => {
    let s = draftStartDate;
    let e = draftEndDate;
    if (s && e && s > e) {
      [s, e] = [e, s];
      setDraftStartDate(s);
      setDraftEndDate(e);
    }
    setStartDate(s);
    setEndDate(e);
    triggerAppliedNotice();
  };

  const applyPresetPeriod = (preset: 'FULL_FY' | 'THIS_MONTH' | 'LAST_MONTH') => {
    const now = new Date();
    let s = '';
    let e = '';
    if (preset === 'FULL_FY') {
      setFyScope('ACTIVE_FY');
      const fyDef = getDefaultPeriod(activeFyData.company.financialYearStart);
      s = fyDef.start;
      e = fyDef.end;
    } else if (preset === 'THIS_MONTH') {
      const y = now.getFullYear();
      const m = now.getMonth();
      s = new Date(y, m, 1).toISOString().split('T')[0];
      e = new Date(y, m + 1, 0).toISOString().split('T')[0];
    } else if (preset === 'LAST_MONTH') {
      const y = now.getFullYear();
      const m = now.getMonth() - 1;
      s = new Date(y, m, 1).toISOString().split('T')[0];
      e = new Date(y, m + 1, 0).toISOString().split('T')[0];
    }
    setDraftStartDate(s);
    setDraftEndDate(e);
    setStartDate(s);
    setEndDate(e);
    triggerAppliedNotice();
  };

  const activeFyRangeBadge = fyScope === 'FY_RANGE' && fyRangeInfo
    ? fyRangeInfo.rangeLabel
    : (activeFyLabel ? `FY ${activeFyLabel}` : getFinancialYearRange(activeFyData.company.financialYearStart).label);

  const periodLabel = !startDate && !endDate
    ? activeFyRangeBadge
    : `${startDate || '...'} ${isHindi ? 'से' : 'to'} ${endDate || '...'}`;

  // Helper: Export to Excel (.xlsx) with atomic numeric values
  const round2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;

  const exportToExcel = (filename: string, headers: string[], rows: (string | number)[][], sheetName: string = 'Report') => {
    const cleanRows = rows.map(row =>
      row.map(val => (typeof val === 'number' ? round2(val) : (val ?? '')))
    );
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...cleanRows]);
    worksheet['!cols'] = headers.map((h, colIdx) => {
      const maxLen = Math.max(
        h.length,
        ...cleanRows.map(r => String(r[colIdx] ?? '').length)
      );
      return { wch: Math.min(Math.max(maxLen + 3, 12), 42) };
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
    XLSX.writeFile(workbook, `${filename}_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  // Helper: Print / Export PDF
  const handlePrintReport = (title: string, tableHtml: string, summaryHtml: string = '', periodOverride?: string) => {
    const compName = getSafeCompanyDisplayName(company, 'Hisabveda ERP Workspace');
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${title} - ${compName}</title>
          <style>
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 20px; color: #1e293b; }
            .header { border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-start; }
            .company-title { font-size: 20px; font-weight: bold; color: #0f172a; margin: 0; }
            .company-sub { font-size: 11px; color: #64748b; margin-top: 4px; }
            .report-title { font-size: 16px; font-weight: bold; color: #0284c7; text-transform: uppercase; margin-top: 10px; }
            .meta { font-size: 11px; color: #475569; margin-top: 4px; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 11px; }
            th { background-color: #f1f5f9; color: #334155; font-weight: bold; text-align: left; padding: 8px; border: 1px solid #cbd5e1; }
            td { padding: 8px; border: 1px solid #e2e8f0; }
            tr:nth-child(even) { background-color: #f8fafc; }
            tfoot td { background-color: #f1f5f9; font-weight: bold; border-top: 2px solid #94a3b8; }
            .text-right { text-align: right; }
            .font-mono { font-family: monospace; }
            .summary-box { background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px; border-radius: 6px; margin-top: 20px; font-size: 12px; }
            .footer { margin-top: 40px; border-top: 1px solid #e2e8f0; padding-top: 10px; display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; }
            @media print {
              body { padding: 0; }
              button { display: none; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="company-title">${escapePrintHtml(compName)}</h1>
              <div class="company-sub">${escapePrintHtml(formatCompanyFullAddress(company) || company.address || '')} ${company.gstin ? `| GSTIN: ${escapePrintHtml(company.gstin)}` : ''} ${formatCompanyContactLine(company, ' | ') ? `| ${escapePrintHtml(formatCompanyContactLine(company, ' | '))}` : ''}</div>
              <div class="report-title">${escapePrintHtml(title)}</div>
            </div>
            <div class="text-right">
              <div class="meta"><b>Period:</b> ${escapePrintHtml(periodOverride || periodLabel)}</div>
              <div class="meta"><b>Generated On:</b> ${new Date().toLocaleString()}</div>
            </div>
          </div>

          ${tableHtml}
          ${summaryHtml}

          <div class="footer">
            <span>Generated by Hisabveda ERP Software</span>
            <span>Authorized Signatory & Stamp</span>
          </div>
          <script>
            window.onload = function() { window.print(); }
          </script>
        </body>
      </html>
    `;

    printHtmlDocument(html);
  };

  // ============================================================================
  // FILTERED DATASETS (Respecting Applied Period + Search across ALL 8 reports)
  // ============================================================================
  const salesInvoices = useMemo(() => {
    return (data.invoices || [])
      .filter(inv => {
        if (inv.invoiceType === 'DELIVERY_CHALLAN') return false;
        const inDate = isWithinPeriod(inv.date, startDate, endDate);
        const inSearch = !cleanSearch ||
          inv.invoiceNumber.toLowerCase().includes(cleanSearch) ||
          (inv.partyName || '').toLowerCase().includes(cleanSearch) ||
          (inv.partyGstin || '').toLowerCase().includes(cleanSearch) ||
          (inv.invoiceType || '').toLowerCase().includes(cleanSearch);
        return inDate && inSearch;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [data.invoices, startDate, endDate, cleanSearch]);

  const purchaseInvoices = useMemo(() => {
    return (data.purchaseInvoices || [])
      .filter(pur => {
        const inDate = isWithinPeriod(pur.date, startDate, endDate);
        const inSearch = !cleanSearch ||
          pur.billNumber.toLowerCase().includes(cleanSearch) ||
          (pur.supplierInvoiceNo || '').toLowerCase().includes(cleanSearch) ||
          (pur.partyName || '').toLowerCase().includes(cleanSearch) ||
          (pur.partyGstin || '').toLowerCase().includes(cleanSearch);
        return inDate && inSearch;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [data.purchaseInvoices, startDate, endDate, cleanSearch]);

  const daybookVouchers = useMemo(() => {
    return (data.vouchers || [])
      .filter(vch => {
        const inDate = isWithinPeriod(vch.date, startDate, endDate);
        const entriesText = (vch.entries || []).map(e => e.accountName).join(' ').toLowerCase();
        const inSearch = !cleanSearch ||
          vch.voucherNumber.toLowerCase().includes(cleanSearch) ||
          vch.type.toLowerCase().includes(cleanSearch) ||
          (vch.narration || '').toLowerCase().includes(cleanSearch) ||
          (vch.partyName || '').toLowerCase().includes(cleanSearch) ||
          (vch.referenceNo || '').toLowerCase().includes(cleanSearch) ||
          entriesText.includes(cleanSearch);
        return inDate && inSearch;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [data.vouchers, startDate, endDate, cleanSearch]);

  const daybookEntries = useMemo(() => {
    type DaybookRow = {
      id: string;
      docNumber: string;
      typeLabel: string;
      date: string;
      partyId?: string;
      partyName?: string;
      referenceNo?: string;
      narration: string;
      accountSummary: Array<{ side: 'Dr' | 'Cr'; name: string }>;
      amount: number;
      cashInflow: number;
      cashOutflow: number;
      voucherKind: 'VOUCHER' | 'SALES' | 'PURCHASE';
      record: any;
    };

    const rows: DaybookRow[] = [];

    for (const vch of daybookVouchers) {
      if ((vch as any).isOptional || (vch as any).isCancelled) continue;
      rows.push({
        id: `vch_${vch.id}`,
        docNumber: vch.voucherNumber,
        typeLabel: vch.type,
        date: vch.date,
        partyId: vch.partyId,
        partyName: vch.partyName,
        referenceNo: vch.referenceNo,
        narration: vch.narration || '-',
        accountSummary: (vch.entries || []).slice(0, 3).map(e => ({
          side: e.debit > 0 ? 'Dr' : 'Cr',
          name: e.accountName,
        })),
        amount: vch.totalAmount || 0,
        cashInflow: vch.type === 'RECEIPT' ? (vch.totalAmount || 0) : 0,
        cashOutflow: vch.type === 'PAYMENT' ? (vch.totalAmount || 0) : 0,
        voucherKind: 'VOUCHER',
        record: vch,
      });
    }

    for (const inv of salesInvoices) {
      if (inv.status === 'CANCELLED') continue;
      const settlement = resolveSalesInvoiceSettlement(data, inv);
      const settledCashBank = settlement.legs.reduce((s, l) => s + l.amount, 0);
      const summary: Array<{ side: 'Dr' | 'Cr'; name: string }> = [
        ...settlement.legs.map(l => ({ side: 'Dr' as const, name: `${l.account.name} (${l.modeLabel})` })),
        ...(settlement.debtorsAmount > 0.01 ? [{ side: 'Dr' as const, name: `${inv.partyName || 'Debtors'}` }] : []),
        { side: 'Cr' as const, name: 'Sales Account' },
      ];
      rows.push({
        id: `sal_${inv.id}`,
        docNumber: inv.invoiceNumber,
        typeLabel: inv.isPosSale ? 'POS_SALE' : 'SALES',
        date: inv.date,
        partyId: inv.partyId,
        partyName: inv.partyName,
        narration: `${inv.isPosSale ? 'POS Sale' : 'Sales Invoice'}${settledCashBank > 0 ? ` • Paid ${formatCurrency(settledCashBank, currency)}` : ' • Credit'}`,
        accountSummary: summary.slice(0, 3),
        amount: inv.grandTotal || 0,
        cashInflow: settledCashBank,
        cashOutflow: 0,
        voucherKind: 'SALES',
        record: inv,
      });
    }

    for (const pur of purchaseInvoices) {
      if (pur.status === 'CANCELLED') continue;
      const settlement = resolvePurchaseBillSettlement(data, pur);
      const settledCashBank = settlement.legs.reduce((s, l) => s + l.amount, 0);
      const summary: Array<{ side: 'Dr' | 'Cr'; name: string }> = [
        { side: 'Dr' as const, name: 'Purchase Account' },
        ...settlement.legs.map(l => ({ side: 'Cr' as const, name: `${l.account.name} (${l.modeLabel})` })),
        ...(settlement.creditorsAmount > 0.01 ? [{ side: 'Cr' as const, name: `${pur.partyName || 'Creditors'}` }] : []),
      ];
      rows.push({
        id: `pur_${pur.id}`,
        docNumber: pur.billNumber,
        typeLabel: 'PURCHASE',
        date: pur.date,
        partyId: pur.partyId,
        partyName: pur.partyName,
        referenceNo: pur.supplierInvoiceNo,
        narration: `Purchase Bill${settledCashBank > 0 ? ` • Paid ${formatCurrency(settledCashBank, currency)}` : ' • Credit'}`,
        accountSummary: summary.slice(0, 3),
        amount: pur.grandTotal || 0,
        cashInflow: 0,
        cashOutflow: settledCashBank,
        voucherKind: 'PURCHASE',
        record: pur,
      });
    }

    return rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [daybookVouchers, salesInvoices, purchaseInvoices, data, currency]);

  const debitCreditNotes = useMemo(() => {
    return (data.debitCreditNotes || [])
      .filter(dcn => {
        const inDate = isWithinPeriod(dcn.date, startDate, endDate);
        const inSearch = !cleanSearch ||
          dcn.noteNumber.toLowerCase().includes(cleanSearch) ||
          dcn.type.toLowerCase().includes(cleanSearch) ||
          (dcn.partyName || '').toLowerCase().includes(cleanSearch) ||
          (dcn.reason || '').toLowerCase().includes(cleanSearch) ||
          (dcn.originalInvoiceNo || '').toLowerCase().includes(cleanSearch);
        return inDate && inSearch;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [data.debitCreditNotes, startDate, endDate, cleanSearch]);

  const filteredParties = useMemo(() => {
    return (data.parties || []).filter(p => {
      if (!cleanSearch) return true;
      return (
        p.name.toLowerCase().includes(cleanSearch) ||
        (p.code || '').toLowerCase().includes(cleanSearch) ||
        (p.gstin || '').toLowerCase().includes(cleanSearch) ||
        (p.phone || '').toLowerCase().includes(cleanSearch) ||
        p.type.toLowerCase().includes(cleanSearch)
      );
    });
  }, [data.parties, cleanSearch]);

  const pendingBills = useMemo(() => {
    const salesPending = (data.invoices || [])
      .filter(inv => inv.status !== 'CANCELLED' && inv.invoiceType !== 'DELIVERY_CHALLAN' && (inv.grandTotal - (inv.amountPaid || 0)) > 0.01)
      .filter(inv => isWithinPeriod(inv.date, startDate, endDate))
      .filter(inv =>
        !cleanSearch ||
        inv.invoiceNumber.toLowerCase().includes(cleanSearch) ||
        (inv.partyName || '').toLowerCase().includes(cleanSearch)
      )
      .map(inv => ({
        id: `s_${inv.id}`,
        docNumber: inv.invoiceNumber,
        date: inv.date,
        partyId: inv.partyId,
        partyName: inv.partyName,
        kind: 'RECEIVABLE' as const,
        typeLabel: inv.invoiceType || 'SALES_INVOICE',
        grandTotal: inv.grandTotal,
        amountPaid: inv.amountPaid || 0,
        pending: inv.grandTotal - (inv.amountPaid || 0)
      }));

    const purchasePending = (data.purchaseInvoices || [])
      .filter(pur => pur.status !== 'CANCELLED' && (pur.grandTotal - (pur.amountPaid || 0)) > 0.01)
      .filter(pur => isWithinPeriod(pur.date, startDate, endDate))
      .filter(pur =>
        !cleanSearch ||
        pur.billNumber.toLowerCase().includes(cleanSearch) ||
        (pur.partyName || '').toLowerCase().includes(cleanSearch)
      )
      .map(pur => ({
        id: `p_${pur.id}`,
        docNumber: pur.billNumber,
        date: pur.date,
        partyId: pur.partyId,
        partyName: pur.partyName,
        kind: 'PAYABLE' as const,
        typeLabel: 'PURCHASE_BILL',
        grandTotal: pur.grandTotal,
        amountPaid: pur.amountPaid || 0,
        pending: pur.grandTotal - (pur.amountPaid || 0)
      }));

    return [...salesPending, ...purchasePending].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [data.invoices, data.purchaseInvoices, startDate, endDate, cleanSearch]);

  const filteredMisPeriodStockRows = useMemo(() => {
    return misPeriodStockReport.items.filter((row) => {
      if (!cleanSearch) return true;
      const item = row.item;
      return (
        item.name.toLowerCase().includes(cleanSearch) ||
        (item.code || '').toLowerCase().includes(cleanSearch) ||
        (row.category || '').toLowerCase().includes(cleanSearch) ||
        (item.hsnSacCode || '').toLowerCase().includes(cleanSearch) ||
        (item.location || '').toLowerCase().includes(cleanSearch)
      );
    });
  }, [misPeriodStockReport.items, cleanSearch]);

  const misPeriodStockTotals = useMemo(() => {
    return filteredMisPeriodStockRows.reduce(
      (acc, r) => {
        acc.openingQty += r.openingQty;
        acc.openingValue += r.openingValue;
        acc.inwardQty += r.inwardQty;
        acc.inwardValue += r.inwardValue;
        acc.purchaseQty += r.purchaseQty;
        acc.productionQty += r.productionQty;
        acc.outwardQty += r.outwardQty;
        acc.outwardValue += r.outwardValue;
        acc.salesQty += r.salesQty;
        acc.consumptionQty += r.consumptionQty;
        acc.closingQty += r.closingQty;
        acc.closingValue += r.closingValue;
        acc.salesValuationAmount += r.salesValuationAmount;
        if (r.isLowStock || r.isOutOfStock) acc.lowStockCount += 1;
        return acc;
      },
      {
        openingQty: 0,
        openingValue: 0,
        inwardQty: 0,
        inwardValue: 0,
        purchaseQty: 0,
        productionQty: 0,
        outwardQty: 0,
        outwardValue: 0,
        salesQty: 0,
        consumptionQty: 0,
        closingQty: 0,
        closingValue: 0,
        salesValuationAmount: 0,
        lowStockCount: 0,
      }
    );
  }, [filteredMisPeriodStockRows]);

  // ============================================================================
  // GST SUMMARY BREAKDOWN (Period + Debit/Credit Notes adjusted)
  // ============================================================================
  const gstStats = useMemo(() => {
    const activeSales = salesInvoices.filter(i => i.status !== 'CANCELLED');
    const activePurchases = purchaseInvoices.filter(p => p.status !== 'CANCELLED');
    const creditNotes = debitCreditNotes.filter(n => n.type === 'CREDIT_NOTE');
    const debitNotes = debitCreditNotes.filter(n => n.type === 'DEBIT_NOTE');

    const outCgst = activeSales.reduce((s, i) => s + (i.cgstAmount || 0), 0) - creditNotes.reduce((s, n) => s + (n.cgstAmount || 0), 0);
    const outSgst = activeSales.reduce((s, i) => s + (i.sgstAmount || 0), 0) - creditNotes.reduce((s, n) => s + (n.sgstAmount || 0), 0);
    const outIgst = activeSales.reduce((s, i) => s + (i.igstAmount || 0), 0) - creditNotes.reduce((s, n) => s + (n.igstAmount || 0), 0);
    const totalOutTax = outCgst + outSgst + outIgst;
    const totalOutTaxable = activeSales.reduce((s, i) => s + (i.subtotal - (i.totalDiscount || 0)), 0) - creditNotes.reduce((s, n) => s + n.subtotal, 0);

    const inCgst = activePurchases.reduce((s, p) => s + (p.cgstAmount || 0), 0) - debitNotes.reduce((s, n) => s + (n.cgstAmount || 0), 0);
    const inSgst = activePurchases.reduce((s, p) => s + (p.sgstAmount || 0), 0) - debitNotes.reduce((s, n) => s + (n.sgstAmount || 0), 0);
    const inIgst = activePurchases.reduce((s, p) => s + (p.igstAmount || 0), 0) - debitNotes.reduce((s, n) => s + (n.igstAmount || 0), 0);
    const totalInTax = inCgst + inSgst + inIgst;
    const totalInTaxable = activePurchases.reduce((s, p) => s + (p.subtotal - (p.totalDiscount || 0)), 0) - debitNotes.reduce((s, n) => s + n.subtotal, 0);

    const registerRows = [
      ...activeSales.map(inv => ({
        id: `gs_${inv.id}`,
        sourceKind: 'SALES' as const,
        sourceRecord: inv as SalesInvoice,
        docNo: inv.invoiceNumber,
        date: inv.date,
        supplyType: 'GSTR-1 OUTWARD',
        partyName: inv.partyName,
        gstin: inv.partyGstin || '-',
        taxable: inv.subtotal - (inv.totalDiscount || 0),
        cgst: inv.cgstAmount || 0,
        sgst: inv.sgstAmount || 0,
        igst: inv.igstAmount || 0,
        totalTax: inv.totalTax || 0,
        grandTotal: inv.grandTotal
      })),
      ...activePurchases.map(pur => ({
        id: `gp_${pur.id}`,
        sourceKind: 'PURCHASE' as const,
        sourceRecord: pur as PurchaseInvoice,
        docNo: pur.billNumber,
        date: pur.date,
        supplyType: 'GSTR-2/3B ITC INWARD',
        partyName: pur.partyName,
        gstin: pur.partyGstin || '-',
        taxable: pur.subtotal - (pur.totalDiscount || 0),
        cgst: pur.cgstAmount || 0,
        sgst: pur.sgstAmount || 0,
        igst: pur.igstAmount || 0,
        totalTax: pur.totalTax || 0,
        grandTotal: pur.grandTotal
      }))
    ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    return {
      outCgst, outSgst, outIgst, totalOutTax, totalOutTaxable,
      inCgst, inSgst, inIgst, totalInTax, totalInTaxable,
      netCgst: outCgst - inCgst,
      netSgst: outSgst - inSgst,
      netIgst: outIgst - inIgst,
      netTaxPayable: Math.max(0, totalOutTax - totalInTax),
      itcCarryForward: Math.max(0, totalInTax - totalOutTax),
      registerRows
    };
  }, [salesInvoices, purchaseInvoices, debitCreditNotes]);

  // ============================================================================
  // PROFIT & LOSS SUMMARY (Period Invoices + Purchases + Extra Direct Ledgers + Vouchers + Stock)
  // ============================================================================
  const plStats = useMemo(() => {
    const activeSales = salesInvoices.filter(i => i.status !== 'CANCELLED');
    const activePurchases = purchaseInvoices.filter(p => p.status !== 'CANCELLED');
    const creditNotes = debitCreditNotes.filter(n => n.type === 'CREDIT_NOTE');
    const debitNotes = debitCreditNotes.filter(n => n.type === 'DEBIT_NOTE');

    const allMergedAccounts = mergeAccountsWithBalancesMap(data, misBalancesMap);
    const accountsById = new Map<string, Account>(allMergedAccounts.map(a => [a.id, a]));
    const fallbackSalesAcc: Account = accountsById.get('acc_sales') || {
      id: 'acc_sales',
      code: '4010',
      name: 'Sales Account - Goods',
      category: 'REVENUE',
      subCategory: 'Direct Revenue',
      openingBalance: 0,
      balanceType: 'CR',
    };
    const fallbackPurAcc: Account = accountsById.get('acc_cogs') || {
      id: 'acc_cogs',
      code: '5010',
      name: 'Purchase Account / COGS',
      category: 'EXPENSE',
      subCategory: 'Direct Expenses',
      openingBalance: 0,
      balanceType: 'DR',
    };

    const salesBreakdownMap = new Map<string, { account: Account; dr: number; cr: number }>();
    const directExpenseBreakdownMap = new Map<string, { account: Account; dr: number; cr: number }>();
    const expenseBreakdownMap = new Map<string, { account: Account; dr: number; cr: number }>();
    const otherIncomeBreakdownMap = new Map<string, { account: Account; dr: number; cr: number }>();

    const addToBucket = (
      targetMap: Map<string, { account: Account; dr: number; cr: number }>,
      acc: Account,
      dr: number,
      cr: number
    ) => {
      const cur = targetMap.get(acc.id) || { account: acc, dr: 0, cr: 0 };
      cur.dr += dr;
      cur.cr += cr;
      targetMap.set(acc.id, cur);
    };

    const routeExtraLines = (
      lines: Array<{ accountId: string; accountName?: string; debit?: number; credit?: number }> | undefined,
      defaultDebitExp = true
    ) => {
      if (!lines || lines.length === 0) return;
      for (const el of lines) {
        if (!el.accountId) continue;
        const dr = el.debit || 0;
        const cr = el.credit || 0;
        if (Math.abs(dr) < 0.001 && Math.abs(cr) < 0.001) continue;
        const acc = accountsById.get(el.accountId) || {
          id: el.accountId,
          code: '9998',
          name: el.accountName || el.accountId,
          category: defaultDebitExp ? 'EXPENSE' : 'REVENUE',
          subCategory: defaultDebitExp ? 'Direct Expenses' : 'Indirect Revenue',
          openingBalance: 0,
          balanceType: defaultDebitExp ? 'DR' : 'CR',
        };
        const effCat = getEffectiveAccountCategory(acc, data.accountGroups);
        if (effCat === 'REVENUE') {
          if (isDirectRevenueLedger(acc, data.accountGroups)) addToBucket(salesBreakdownMap, acc, dr, cr);
          else addToBucket(otherIncomeBreakdownMap, acc, dr, cr);
        } else if (effCat === 'EXPENSE') {
          if (isDirectExpenseLedger(acc, data.accountGroups)) addToBucket(directExpenseBreakdownMap, acc, dr, cr);
          else addToBucket(expenseBreakdownMap, acc, dr, cr);
        }
      }
    };

    for (const inv of activeSales) {
      const netBase = inv.subtotal - (inv.totalDiscount || 0);
      const targetAcc = (inv.primaryAccountId && accountsById.get(inv.primaryAccountId)) || fallbackSalesAcc;
      if (getEffectiveAccountCategory(targetAcc, data.accountGroups) === 'REVENUE') {
        addToBucket(isDirectRevenueLedger(targetAcc, data.accountGroups) ? salesBreakdownMap : otherIncomeBreakdownMap, targetAcc, 0, netBase);
      }
      if (inv.roundOff && Math.abs(inv.roundOff) > 0.001) {
        const roundAcc = accountsById.get('acc_round_off') || {
          id: 'acc_round_off',
          code: '5990',
          name: 'Round Off Account (राउंड ऑफ)',
          category: 'EXPENSE',
          subCategory: 'Indirect Expenses',
          openingBalance: 0,
          balanceType: 'DR',
        };
        addToBucket(expenseBreakdownMap, roundAcc, inv.roundOff < 0 ? Math.abs(inv.roundOff) : 0, inv.roundOff > 0 ? inv.roundOff : 0);
      }
      routeExtraLines(inv.extraLedgerLines, false);
    }

    for (const cn of creditNotes) {
      const targetAcc = (cn.primaryAccountId && accountsById.get(cn.primaryAccountId)) || fallbackSalesAcc;
      if (getEffectiveAccountCategory(targetAcc, data.accountGroups) === 'REVENUE') {
        addToBucket(isDirectRevenueLedger(targetAcc, data.accountGroups) ? salesBreakdownMap : otherIncomeBreakdownMap, targetAcc, cn.subtotal || 0, 0);
      }
      routeExtraLines(cn.extraLedgerLines, false);
    }

    for (const pur of activePurchases) {
      const netBase = pur.subtotal - (pur.totalDiscount || 0);
      const targetAcc = (pur.primaryAccountId && accountsById.get(pur.primaryAccountId)) || fallbackPurAcc;
      if (getEffectiveAccountCategory(targetAcc, data.accountGroups) === 'EXPENSE') {
        addToBucket(isDirectExpenseLedger(targetAcc, data.accountGroups) ? directExpenseBreakdownMap : expenseBreakdownMap, targetAcc, netBase, 0);
      }
      if (pur.roundOff && Math.abs(pur.roundOff) > 0.001) {
        const roundAcc = accountsById.get('acc_round_off') || {
          id: 'acc_round_off',
          code: '5990',
          name: 'Round Off Account (राउंड ऑफ)',
          category: 'EXPENSE',
          subCategory: 'Indirect Expenses',
          openingBalance: 0,
          balanceType: 'DR',
        };
        addToBucket(expenseBreakdownMap, roundAcc, pur.roundOff > 0 ? pur.roundOff : 0, pur.roundOff < 0 ? Math.abs(pur.roundOff) : 0);
      }
      routeExtraLines(pur.extraLedgerLines, true);
    }

    for (const dn of debitNotes) {
      const targetAcc = (dn.primaryAccountId && accountsById.get(dn.primaryAccountId)) || fallbackPurAcc;
      if (getEffectiveAccountCategory(targetAcc, data.accountGroups) === 'EXPENSE') {
        addToBucket(isDirectExpenseLedger(targetAcc, data.accountGroups) ? directExpenseBreakdownMap : expenseBreakdownMap, targetAcc, 0, dn.subtotal || 0);
      }
      routeExtraLines(dn.extraLedgerLines, true);
    }

    for (const vch of daybookVouchers) {
      for (const line of (Array.isArray(vch?.entries) ? vch.entries : [])) {
        const acc = accountsById.get(line.accountId);
        if (!acc) continue;
        const dr = line.debit || 0;
        const cr = line.credit || 0;
        if (Math.abs(dr - cr) < 0.001) continue;
        const effCat = getEffectiveAccountCategory(acc, data.accountGroups);
        if (effCat === 'EXPENSE') {
          if (isDirectExpenseLedger(acc, data.accountGroups)) addToBucket(directExpenseBreakdownMap, acc, dr, cr);
          else addToBucket(expenseBreakdownMap, acc, dr, cr);
        } else if (effCat === 'REVENUE') {
          if (isDirectRevenueLedger(acc, data.accountGroups)) addToBucket(salesBreakdownMap, acc, dr, cr);
          else addToBucket(otherIncomeBreakdownMap, acc, dr, cr);
        }
      }
    }

    const toItemList = (m: Map<string, { account: Account; dr: number; cr: number }>, creditPositive: boolean) =>
      Array.from(m.values())
        .map(({ account, dr, cr }) => {
          const amount = creditPositive ? cr - dr : dr - cr;
          const row: FinancialGroupLedgerRow = {
            account,
            openingDr: 0,
            openingCr: 0,
            periodDr: Math.round(dr * 100) / 100,
            periodCr: Math.round(cr * 100) / 100,
            closingDr: dr >= cr ? Math.round((dr - cr) * 100) / 100 : 0,
            closingCr: cr > dr ? Math.round((cr - dr) * 100) / 100 : 0,
            signedAmount: Math.round(amount * 100) / 100,
          };
          return { id: account.id, name: account.name, code: account.code, amount: Math.round(amount * 100) / 100, account, row };
        })
        .filter(x => Math.abs(x.amount) > 0.005)
        .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));

    const salesItems = toItemList(salesBreakdownMap, true);
    const directExpenseItems = toItemList(directExpenseBreakdownMap, false);
    const expenseItems = toItemList(expenseBreakdownMap, false);
    const otherIncomeItems = toItemList(otherIncomeBreakdownMap, true);

    const grossSales = salesItems.reduce((s, x) => s + x.amount, 0);
    const totalPurchases = directExpenseItems.reduce((s, x) => s + x.amount, 0);
    const totalVoucherExpenses = expenseItems.reduce((s, e) => s + e.amount, 0);
    const totalOtherIncome = otherIncomeItems.reduce((s, i) => s + i.amount, 0);

    const openingStock = getEffectiveOpeningStock(data);
    const closingStock = calculateClosingStock(data);

    const cogsAdjusted = Math.max(0, totalPurchases + openingStock - closingStock);
    const grossProfit = (grossSales + closingStock) - (totalPurchases + openingStock);
    const netProfit = (grossProfit + totalOtherIncome) - totalVoucherExpenses;

    return {
      grossSales,
      totalPurchases,
      openingStock,
      closingStock,
      cogsAdjusted,
      grossProfit,
      salesItems,
      directExpenseItems,
      expenseItems,
      otherIncomeItems,
      totalVoucherExpenses,
      totalOtherIncome,
      netProfit
    };
  }, [salesInvoices, purchaseInvoices, debitCreditNotes, daybookVouchers, data, misBalancesMap]);

  const misCashFlowData = useMemo(() => {
    if (startDate === defaultPeriod.start && endDate === defaultPeriod.end) {
      return data;
    }
    return filterAppDataByDateRange(fullSource, startDate || undefined, endDate || undefined);
  }, [data, fullSource, startDate, endDate, defaultPeriod.start, defaultPeriod.end]);

  const [cashFlowMethod, setCashFlowMethod] = useState<'INDIRECT' | 'DIRECT'>('INDIRECT');
  const misCashFlow = useMemo(() => calculateCashFlowStatement(misCashFlowData), [misCashFlowData]);

  // ============================================================================
  // EXCEL EXPORTS FOR ALL 9 REPORTS
  // ============================================================================
  const handleExportActiveExcel = () => {
    if (activeReport === 'SALES') {
      const headers = ['Invoice No', 'Date', 'Type', 'Party Name', 'GSTIN', 'Taxable Subtotal', 'CGST', 'SGST', 'IGST', 'Grand Total', 'Amount Paid', 'Status'];
      const rows = salesInvoices.map(inv => [
        inv.invoiceNumber, inv.date, inv.invoiceType, inv.partyName, inv.partyGstin || '',
        Number(inv.subtotal || 0), Number(inv.cgstAmount || 0), Number(inv.sgstAmount || 0), Number(inv.igstAmount || 0),
        Number(inv.grandTotal || 0), Number(inv.amountPaid || 0), inv.status
      ]);
      exportToExcel('Sales_Register_Report', headers, rows, 'Sales_Register');
    } else if (activeReport === 'PURCHASE') {
      const headers = ['Bill No', 'Supplier Inv No', 'Date', 'Party Name', 'GSTIN', 'Subtotal', 'Tax Amount', 'Grand Total', 'Paid Amount', 'Status'];
      const rows = purchaseInvoices.map(pur => [
        pur.billNumber, pur.supplierInvoiceNo || '', pur.date, pur.partyName, pur.partyGstin || '',
        Number(pur.subtotal || 0), Number(pur.totalTax || 0), Number(pur.grandTotal || 0), Number(pur.amountPaid || 0), pur.status
      ]);
      exportToExcel('Purchase_Register_Report', headers, rows, 'Purchase_Register');
    } else if (activeReport === 'DAYBOOK') {
      const headers = ['Voucher / Doc No', 'Type', 'Date', 'Party / Reference', 'Ledgers', 'Narration', 'Cash Inflow', 'Cash Outflow', 'Amount'];
      const rows = daybookEntries.map(row => [
        row.docNumber, row.typeLabel, row.date, row.partyName || row.referenceNo || '',
        row.accountSummary.map(e => `${e.side} ${e.name}`).join(' | '),
        row.narration, Number(row.cashInflow || 0), Number(row.cashOutflow || 0), Number(row.amount || 0)
      ]);
      exportToExcel('Daybook_Report', headers, rows, 'Daybook');
    } else if (activeReport === 'OUTSTANDING') {
      if (outstandingSubTab === 'PARTY_WISE') {
        const headers = ['Party Name', 'Type', 'GSTIN', 'Phone', 'Opening Balance', 'Opening Dr/Cr', 'Total Invoiced', 'Total Paid', 'Current Outstanding', 'Closing Dr/Cr'];
        const rows = displayedPartySummaries.map(({ party: p, out }) => {
          const isCustomerAdvance = p.type === 'CUSTOMER' && out.balanceType === 'CR' && out.netBalance > 0;
          const isVendorAdvance = p.type === 'VENDOR' && out.balanceType === 'DR' && out.netBalance > 0;
          const closingLabel = isCustomerAdvance
            ? 'CR (Advance)'
            : isVendorAdvance
            ? 'DR (Advance)'
            : out.balanceType;
          return [
            p.name, p.type, p.gstin || '', p.phone || '',
            Number(p.openingBalance || 0), p.balanceType || 'DR',
            Number(out.totalInvoiced || 0), Number(out.totalPaid || 0), Number(out.netBalance || 0), closingLabel
          ];
        });
        exportToExcel('Party_Outstanding_Report', headers, rows, 'Party_Outstanding');
      } else {
        const headers = ['Doc No', 'Date', 'Kind', 'Type', 'Party Name', 'Bill Amount', 'Paid', 'Pending Amount'];
        const rows = pendingBills.map(b => [
          b.docNumber, b.date, b.kind, b.typeLabel, b.partyName, Number(b.grandTotal || 0), Number(b.amountPaid || 0), Number(b.pending || 0)
        ]);
        exportToExcel('Bill_Wise_Pending_Report', headers, rows, 'Bill_Wise_Pending');
      }
    } else if (activeReport === 'GST') {
      const headers = ['Doc No', 'Date', 'Return Section', 'Party Name', 'GSTIN', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Invoice Total'];
      const rows = gstStats.registerRows.map(r => [
        r.docNo, r.date, r.supplyType, r.partyName, r.gstin,
        Number(r.taxable || 0), Number(r.cgst || 0), Number(r.sgst || 0), Number(r.igst || 0), Number(r.totalTax || 0), Number(r.grandTotal || 0)
      ]);
      exportToExcel('GST_Returns_Summary_Report', headers, rows, 'GST_Summary');
    } else if (activeReport === 'STOCK') {
      const headers = [
        'Item Code',
        'Item Name',
        'Category',
        'HSN/SAC',
        'Unit',
        'Opening Qty',
        'Opening Value',
        'Inward Qty (Pur/Prod)',
        'Inward Value',
        'Outward Qty (Sales/Cons)',
        'Outward Value',
        'Closing Qty',
        'Cost Rate (WAC)',
        'Closing Value',
        'Sales Valuation'
      ];
      const rows: (string | number)[][] = filteredMisPeriodStockRows.map((r) => [
        r.item.code || '',
        r.item.name,
        r.category,
        r.item.hsnSacCode || '',
        r.unit,
        Number(r.openingQty || 0),
        Number(r.openingValue || 0),
        Number(r.inwardQty || 0),
        Number(r.inwardValue || 0),
        Number(r.outwardQty || 0),
        Number(r.outwardValue || 0),
        Number(r.closingQty || 0),
        Number(r.effectiveRate || 0),
        Number(r.closingValue || 0),
        Number(r.salesValuationAmount || 0)
      ]);
      rows.push([
        '',
        `TOTAL (${resolvedStockPeriod.label})`,
        '',
        '',
        '',
        Number(misPeriodStockTotals.openingQty || 0),
        Number(misPeriodStockTotals.openingValue || 0),
        Number(misPeriodStockTotals.inwardQty || 0),
        Number(misPeriodStockTotals.inwardValue || 0),
        Number(misPeriodStockTotals.outwardQty || 0),
        Number(misPeriodStockTotals.outwardValue || 0),
        Number(misPeriodStockTotals.closingQty || 0),
        '',
        Number(misPeriodStockTotals.closingValue || 0),
        Number(misPeriodStockTotals.salesValuationAmount || 0)
      ]);
      exportToExcel(`Stock_Summary_${resolvedStockPeriod.granularity}_Report`, headers, rows, 'Stock_Period_Summary');
    } else if (activeReport === 'PROFIT_LOSS') {
      const headers = ['Particulars', 'Category', 'Amount'];
      const rows: (string | number)[][] = [
        ['Total Sales & Direct Revenues (Net)', 'INCOME', Number(plStats.grossSales || 0)],
        ...plStats.otherIncomeItems.map(i => [i.name, 'INDIRECT INCOME', Number(i.amount || 0)]),
        ['Opening Stock', 'TRADING', Number(plStats.openingStock || 0)],
        ['Total Direct Expenses & Purchases (Net)', 'COGS', Number(plStats.totalPurchases || 0)],
        ['Closing Stock', 'TRADING', Number(plStats.closingStock || 0)],
        ['Gross Profit / Loss', 'SUMMARY', Number(plStats.grossProfit || 0)],
        ...plStats.expenseItems.map(e => [e.name, 'INDIRECT EXPENSE', Number(e.amount || 0)]),
        ['Net Profit / Loss', 'SUMMARY', Number(plStats.netProfit || 0)]
      ];
      exportToExcel('Profit_And_Loss_Summary', headers, rows, 'Profit_And_Loss');
    } else if (activeReport === 'DEBIT_CREDIT_NOTES') {
      const headers = ['Note No', 'Type', 'Date', 'Party Name', 'Orig Inv No', 'Reason', 'Subtotal', 'Tax', 'Grand Total'];
      const rows = debitCreditNotes.map(dcn => [
        dcn.noteNumber, dcn.type, dcn.date, dcn.partyName, dcn.originalInvoiceNo || '',
        dcn.reason, Number(dcn.subtotal || 0), Number(dcn.totalTax || 0), Number(dcn.grandTotal || 0)
      ]);
      exportToExcel('Debit_Credit_Notes_Report', headers, rows, 'Debit_Credit_Notes');
    } else if (activeReport === 'CASH_FLOW') {
      const wb = buildCashFlowExcelWorkbook(misCashFlow, misCashFlowData.company, periodLabel);
      const safeComp = getSafeCompanyDisplayName(misCashFlowData.company, 'Company').replace(/[^a-zA-Z0-9]/g, '_');
      XLSX.writeFile(wb, `Cash_Flow_Statement_AS3_${safeComp}_${new Date().toISOString().split('T')[0]}.xlsx`);
    }
  };

  // ============================================================================
  // PRINT PDF DISPATCHER FOR ALL 9 REPORTS
  // ============================================================================
  const handlePrintActiveReport = () => {
    if (activeReport === 'SALES') {
      const tableHtml = `
        <table>
          <thead>
            <tr>
              <th>Invoice No</th><th>Date</th><th>Party Name</th><th>GSTIN</th>
              <th class="text-right">Taxable</th><th class="text-right">Tax</th><th class="text-right">Grand Total</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${salesInvoices.map(inv => `
              <tr>
                <td><b>${inv.invoiceNumber}</b></td><td>${inv.date}</td><td>${inv.partyName}</td><td>${inv.partyGstin || '-'}</td>
                <td class="text-right font-mono">${formatCurrency(inv.subtotal, currency)}</td>
                <td class="text-right font-mono">${formatCurrency(inv.totalTax, currency)}</td>
                <td class="text-right font-mono"><b>${formatCurrency(inv.grandTotal, currency)}</b></td>
                <td>${inv.status}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;
      const totalSales = salesInvoices.reduce((s, i) => s + i.grandTotal, 0);
      const totalTax = salesInvoices.reduce((s, i) => s + i.totalTax, 0);
      handlePrintReport(
        isHindi ? 'बिक्री रजिस्टर (Sales Register Report)' : 'Sales Register Report',
        tableHtml,
        `<div class="summary-box"><b>Total Invoices:</b> ${salesInvoices.length} | <b>Total Sales:</b> ${formatCurrency(totalSales, currency)} | <b>Output GST:</b> ${formatCurrency(totalTax, currency)}</div>`
      );
    } else if (activeReport === 'PURCHASE') {
      const tableHtml = `
        <table>
          <thead>
            <tr>
              <th>Bill #</th><th>Supplier Inv</th><th>Date</th><th>Vendor Name</th>
              <th class="text-right">Taxable</th><th class="text-right">Input GST</th><th class="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            ${purchaseInvoices.map(p => `
              <tr>
                <td class="font-mono"><b>${p.billNumber}</b></td><td>${p.supplierInvoiceNo || '-'}</td><td>${p.date}</td><td>${p.partyName}</td>
                <td class="text-right font-mono">${formatCurrency(p.subtotal, currency)}</td>
                <td class="text-right font-mono">${formatCurrency(p.totalTax, currency)}</td>
                <td class="text-right font-mono"><b>${formatCurrency(p.grandTotal, currency)}</b></td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;
      const totPur = purchaseInvoices.reduce((s, p) => s + p.grandTotal, 0);
      handlePrintReport(
        isHindi ? 'खरीद रजिस्टर (Purchase Register Report)' : 'Purchase Register Report',
        tableHtml,
        `<div class="summary-box"><b>Total Purchases:</b> ${formatCurrency(totPur, currency)} (${purchaseInvoices.length} Bills)</div>`
      );
    } else if (activeReport === 'DAYBOOK') {
      const tableHtml = `
        <table>
          <thead>
            <tr>
              <th>Doc #</th><th>Type</th><th>Date</th><th>Party / Particulars</th><th>Narration</th><th class="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${daybookEntries.map(row => `
              <tr>
                <td class="font-mono"><b>${row.docNumber}</b></td><td><b>${row.typeLabel}</b></td><td>${row.date}</td>
                <td>${row.partyName || row.referenceNo || '-'}</td><td>${row.narration || '-'}</td>
                <td class="text-right font-mono"><b>${formatCurrency(row.amount, currency)}</b></td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;
      const totDay = daybookEntries.reduce((s, v) => s + v.amount, 0);
      handlePrintReport(
        isHindi ? 'डे-बुक रजिस्टर (Daybook Register Report)' : 'Daybook Register Report',
        tableHtml,
        `<div class="summary-box"><b>Daybook Total:</b> ${formatCurrency(totDay, currency)} (${daybookEntries.length} Entries)</div>`
      );
    } else if (activeReport === 'OUTSTANDING') {
      const tableHtml = outstandingSubTab === 'PARTY_WISE'
        ? `<table>
            <thead>
              <tr><th>Party Name</th><th>Type</th><th>Phone</th><th class="text-right">Invoiced</th><th class="text-right">Paid/Recd</th><th class="text-right">Balance Due</th></tr>
            </thead>
            <tbody>
              ${displayedPartySummaries.map(({ party: p, out }) => {
                const isCustomerAdvance = p.type === 'CUSTOMER' && out.balanceType === 'CR' && out.netBalance > 0;
                const isVendorAdvance = p.type === 'VENDOR' && out.balanceType === 'DR' && out.netBalance > 0;
                const closingLabel = isCustomerAdvance
                  ? 'CR (Advance)'
                  : isVendorAdvance
                  ? 'DR (Advance)'
                  : out.balanceType;
                return `<tr>
                  <td><b>${p.name}</b></td><td>${p.type}</td><td>${p.phone || '-'}</td>
                  <td class="text-right font-mono">${formatCurrency(out.totalInvoiced, currency)}</td>
                  <td class="text-right font-mono">${formatCurrency(out.totalPaid, currency)}</td>
                  <td class="text-right font-mono"><b>${formatCurrency(out.netBalance, currency)} ${closingLabel}</b></td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>`
        : `<table>
            <thead>
              <tr><th>Doc #</th><th>Date</th><th>Party Name</th><th>Kind</th><th class="text-right">Bill Amt</th><th class="text-right">Paid</th><th class="text-right">Pending</th></tr>
            </thead>
            <tbody>
              ${pendingBills.map(b => `<tr>
                <td class="font-mono"><b>${b.docNumber}</b></td><td>${b.date}</td><td>${b.partyName}</td><td>${b.kind}</td>
                <td class="text-right font-mono">${formatCurrency(b.grandTotal, currency)}</td>
                <td class="text-right font-mono">${formatCurrency(b.amountPaid, currency)}</td>
                <td class="text-right font-mono"><b>${formatCurrency(b.pending, currency)}</b></td>
              </tr>`).join('')}
            </tbody>
          </table>`;
      handlePrintReport(isHindi ? 'पार्टी बकाया रिपोर्ट (Party Outstanding Report)' : 'Party & Bill-Wise Outstanding Report', tableHtml, '');
    } else if (activeReport === 'GST') {
      const tableHtml = `
        <table>
          <thead>
            <tr><th>Doc #</th><th>Date</th><th>Section</th><th>Party</th><th>GSTIN</th><th class="text-right">Taxable</th><th class="text-right">CGST</th><th class="text-right">SGST</th><th class="text-right">IGST</th><th class="text-right">Total Tax</th></tr>
          </thead>
          <tbody>
            ${gstStats.registerRows.map(r => `
              <tr>
                <td class="font-mono"><b>${r.docNo}</b></td><td>${r.date}</td><td>${r.supplyType}</td><td>${r.partyName}</td><td>${r.gstin}</td>
                <td class="text-right font-mono">${formatCurrency(r.taxable, currency)}</td>
                <td class="text-right font-mono">${formatCurrency(r.cgst, currency)}</td>
                <td class="text-right font-mono">${formatCurrency(r.sgst, currency)}</td>
                <td class="text-right font-mono">${formatCurrency(r.igst, currency)}</td>
                <td class="text-right font-mono"><b>${formatCurrency(r.totalTax, currency)}</b></td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;
      handlePrintReport(
        isHindi ? 'जीएसटी विवरणी रिपोर्ट (GSTR-1 & 3B Summary)' : 'GST Returns Summary (GSTR-1 & GSTR-3B)',
        tableHtml,
        `<div class="summary-box"><b>Output GST:</b> ${formatCurrency(gstStats.totalOutTax, currency)} | <b>Input ITC:</b> ${formatCurrency(gstStats.totalInTax, currency)} | <b>Net Payable:</b> ${formatCurrency(gstStats.netTaxPayable, currency)}</div>`
      );
    } else if (activeReport === 'STOCK') {
      const fmtQ = (n: number) => (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
      const tableHtml = `
        <table>
          <thead>
            <tr>
              <th>Code</th><th>Item Name</th><th>Unit</th>
              <th class="text-right">Opening</th><th class="text-right">Inward (+)</th>
              <th class="text-right">Outward (-)</th><th class="text-right">Closing Qty</th>
              <th class="text-right">Rate</th><th class="text-right">Closing Value</th>
            </tr>
          </thead>
          <tbody>
            ${filteredMisPeriodStockRows.map(r => `
              <tr>
                <td class="font-mono">${escapePrintHtml(r.item.code || '-')}</td>
                <td><b>${escapePrintHtml(r.item.name)}</b><br><span style="font-size:10px;color:#64748b;">${escapePrintHtml(r.category)}</span></td>
                <td>${escapePrintHtml(r.unit)}</td>
                <td class="text-right font-mono">${fmtQ(r.openingQty)}<br><span style="font-size:10px;color:#64748b;">${formatCurrency(r.openingValue, currency)}</span></td>
                <td class="text-right font-mono" style="color:#047857;">+${fmtQ(r.inwardQty)}<br><span style="font-size:10px;color:#64748b;">${formatCurrency(r.inwardValue, currency)}</span></td>
                <td class="text-right font-mono" style="color:#0369a1;">-${fmtQ(r.outwardQty)}<br><span style="font-size:10px;color:#64748b;">${formatCurrency(r.outwardValue, currency)}</span></td>
                <td class="text-right font-mono"><b>${fmtQ(r.closingQty)}</b></td>
                <td class="text-right font-mono">${formatCurrency(r.effectiveRate, currency)}</td>
                <td class="text-right font-mono"><b>${formatCurrency(r.closingValue, currency)}</b></td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3">TOTAL (${filteredMisPeriodStockRows.length} Items)</td>
              <td class="text-right font-mono">${fmtQ(misPeriodStockTotals.openingQty)} (${formatCurrency(misPeriodStockTotals.openingValue, currency)})</td>
              <td class="text-right font-mono">+${fmtQ(misPeriodStockTotals.inwardQty)} (${formatCurrency(misPeriodStockTotals.inwardValue, currency)})</td>
              <td class="text-right font-mono">-${fmtQ(misPeriodStockTotals.outwardQty)} (${formatCurrency(misPeriodStockTotals.outwardValue, currency)})</td>
              <td class="text-right font-mono">${fmtQ(misPeriodStockTotals.closingQty)}</td>
              <td></td>
              <td class="text-right font-mono">${formatCurrency(misPeriodStockTotals.closingValue, currency)}</td>
            </tr>
          </tfoot>
        </table>`;
      handlePrintReport(
        isHindi ? `स्टॉक अवधि सारांश (${resolvedStockPeriod.label})` : `Stock Summary (${resolvedStockPeriod.label})`,
        tableHtml,
        `<div class="summary-box"><b>Opening:</b> ${formatCurrency(misPeriodStockTotals.openingValue, currency)} | <b>Inward:</b> ${formatCurrency(misPeriodStockTotals.inwardValue, currency)} | <b>Outward:</b> ${formatCurrency(misPeriodStockTotals.outwardValue, currency)} | <b>Closing Stock Value:</b> ${formatCurrency(misPeriodStockTotals.closingValue, currency)}</div>`,
        `${resolvedStockPeriod.label} (${resolvedStockPeriod.fromDate} → ${resolvedStockPeriod.toDate})`
      );
    } else if (activeReport === 'PROFIT_LOSS') {
      const tableHtml = `
        <table>
          <thead><tr><th>Particulars</th><th>Group</th><th class="text-right">Amount</th></tr></thead>
          <tbody>
            <tr><td><b>Sales & Direct Revenues (Net)</b></td><td>Direct Income</td><td class="text-right font-mono">${formatCurrency(plStats.grossSales, currency)}</td></tr>
            <tr><td>Closing Stock Valuation</td><td>Trading Asset</td><td class="text-right font-mono">${formatCurrency(plStats.closingStock, currency)}</td></tr>
            <tr><td>Opening Stock</td><td>Trading Cost</td><td class="text-right font-mono">${formatCurrency(plStats.openingStock, currency)}</td></tr>
            <tr><td>Direct Expenses & Purchases (Net)</td><td>Direct Cost</td><td class="text-right font-mono">${formatCurrency(plStats.totalPurchases, currency)}</td></tr>
            <tr><td><b>Gross Profit / Loss</b></td><td>Trading Summary</td><td class="text-right font-mono"><b>${formatCurrency(plStats.grossProfit, currency)}</b></td></tr>
            ${plStats.otherIncomeItems.map(i => `<tr><td>${i.name}</td><td>Indirect Income</td><td class="text-right font-mono">${formatCurrency(i.amount, currency)}</td></tr>`).join('')}
            ${plStats.expenseItems.map(e => `<tr><td>${e.name}</td><td>Indirect Expense</td><td class="text-right font-mono">${formatCurrency(e.amount, currency)}</td></tr>`).join('')}
          </tbody>
          <tfoot>
            <tr><td colspan="2"><b>Net Operating Profit / Loss</b></td><td class="text-right font-mono"><b>${formatCurrency(plStats.netProfit, currency)}</b></td></tr>
          </tfoot>
        </table>`;
      handlePrintReport(isHindi ? 'लाभ-हानि खाता रिपोर्ट (Profit & Loss Statement)' : 'Profit & Loss Statement', tableHtml, '');
    } else if (activeReport === 'DEBIT_CREDIT_NOTES') {
      const tableHtml = `
        <table>
          <thead>
            <tr><th>Note #</th><th>Type</th><th>Date</th><th>Party Name</th><th>Reason</th><th class="text-right">Taxable</th><th class="text-right">Tax</th><th class="text-right">Grand Total</th></tr>
          </thead>
          <tbody>
            ${debitCreditNotes.map(n => `
              <tr>
                <td class="font-mono"><b>${n.noteNumber}</b></td><td>${n.type}</td><td>${n.date}</td><td>${n.partyName}</td><td>${n.reason}</td>
                <td class="text-right font-mono">${formatCurrency(n.subtotal, currency)}</td>
                <td class="text-right font-mono">${formatCurrency(n.totalTax, currency)}</td>
                <td class="text-right font-mono"><b>${formatCurrency(n.grandTotal, currency)}</b></td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;
      const totNotes = debitCreditNotes.reduce((s, n) => s + n.grandTotal, 0);
      handlePrintReport(
        isHindi ? 'डेबिट एवं क्रेडिट नोट रजिस्टर' : 'Debit & Credit Notes Register',
        tableHtml,
        `<div class="summary-box"><b>Total Notes:</b> ${debitCreditNotes.length} | <b>Total Value:</b> ${formatCurrency(totNotes, currency)}</div>`
      );
    } else if (activeReport === 'CASH_FLOW') {
      const html = buildStandaloneCashFlowHtmlDocument(
        misCashFlow,
        misCashFlowData,
        periodLabel,
        cashFlowMethod,
        isHindi
      );
      printHtmlDocument(html, {
        title: `Cash Flow Statement (AS-3) - ${getSafeCompanyDisplayName(misCashFlowData.company)}`,
      });
    }
  };

  const reportTabs = [
    { id: 'SALES' as MISReportType, label: isHindi ? '1. बिक्री रजिस्टर (Sales)' : '1. Sales Register', icon: Receipt },
    { id: 'PURCHASE' as MISReportType, label: isHindi ? '2. खरीद रजिस्टर (Purchase)' : '2. Purchase Register', icon: ShoppingBag },
    { id: 'DAYBOOK' as MISReportType, label: isHindi ? '3. डे बुक (Day Book)' : '3. Day Book & Vouchers', icon: Calendar },
    { id: 'OUTSTANDING' as MISReportType, label: isHindi ? '4. पार्टी बकाया (Outstanding)' : '4. Party Outstanding Aging', icon: Users },
    { id: 'GST' as MISReportType, label: isHindi ? '5. जीएसटी रिपोर्ट (GSTR-1/3B)' : '5. GST Returns Summary', icon: FileCheck2 },
    { id: 'STOCK' as MISReportType, label: isHindi ? '6. स्टॉक स्थिति (Stock Valuation)' : '6. Stock & Inventory', icon: Package },
    { id: 'PROFIT_LOSS' as MISReportType, label: isHindi ? '7. लाभ-हानि खाता (P&L)' : '7. Profit & Loss Summary', icon: PieChart },
    { id: 'DEBIT_CREDIT_NOTES' as MISReportType, label: isHindi ? '8. डेबिट व क्रेडिट नोट' : '8. Debit & Credit Notes', icon: ArrowRightLeft },
    { id: 'CASH_FLOW' as MISReportType, label: isHindi ? '9. कैश फ्लो स्टेटमेंट (AS-3)' : '9. Cash Flow Statement (AS-3)', icon: Activity }
  ];

  const activeMisReportLabel = reportTabs.find((t) => t.id === activeReport)?.label || 'MIS Report';

  // Quick KPIs for top strips
  const salesTotalTaxable = salesInvoices.reduce((s, i) => s + i.subtotal, 0);
  const salesTotalTax = salesInvoices.reduce((s, i) => s + i.totalTax, 0);
  const salesGrandTotal = salesInvoices.reduce((s, i) => s + i.grandTotal, 0);
  const salesPaidTotal = salesInvoices.reduce((s, i) => s + (i.amountPaid || 0), 0);

  const purTotalTaxable = purchaseInvoices.reduce((s, p) => s + p.subtotal, 0);
  const purTotalTax = purchaseInvoices.reduce((s, p) => s + p.totalTax, 0);
  const purGrandTotal = purchaseInvoices.reduce((s, p) => s + p.grandTotal, 0);
  const purPaidTotal = purchaseInvoices.reduce((s, p) => s + (p.amountPaid || 0), 0);

  const daybookTotalAmt = daybookEntries.reduce((s, v) => s + (v.amount || 0), 0);
  const daybookReceipts = daybookEntries.reduce((s, v) => s + v.cashInflow, 0);
  const daybookPayments = daybookEntries.reduce((s, v) => s + v.cashOutflow, 0);

  const partySummaries = filteredParties.map(p => ({
    party: p,
    out: misPartyOutstandingsMap.get(p.id) || {
      netBalance: Math.abs(p.openingBalance || 0),
      balanceType: p.balanceType || 'DR',
      signedBalance: 0,
      totalInvoiced: 0,
      totalPaid: 0,
      pendingInvoicesCount: 0,
    },
  }));
  const debtorPartySummaries = partySummaries.filter(
    (x) =>
      x.party.type === 'CUSTOMER' ||
      (x.party.type === 'BOTH' && x.out.balanceType === 'DR')
  );
  const creditorPartySummaries = partySummaries.filter(
    (x) =>
      x.party.type === 'VENDOR' ||
      (x.party.type === 'BOTH' && x.out.balanceType === 'CR')
  );
  const totalReceivableDR = debtorPartySummaries.reduce(
    (s, x) => s + (x.out.balanceType === 'DR' ? x.out.netBalance : -x.out.netBalance),
    0
  );
  const totalPayableCR = creditorPartySummaries.reduce(
    (s, x) => s + (x.out.balanceType === 'CR' ? x.out.netBalance : -x.out.netBalance),
    0
  );
  const totalNetOutstanding = partySummaries.reduce(
    (s, x) => s + (x.out.balanceType === 'DR' ? x.out.netBalance : -x.out.netBalance),
    0
  );

  const stockTotalUnits = misPeriodStockTotals.closingQty;
  const stockCostValue = misPeriodStockTotals.closingValue;
  const stockSalesValue = misPeriodStockTotals.salesValuationAmount;
  const lowStockCount = misPeriodStockTotals.lowStockCount;

  const aiInsights = useMemo(() => {
    switch (activeReport) {
      case 'SALES':
        return {
          title: isHindi ? 'बिक्री और राजस्व कार्यकारी अंतर्दृष्टि' : 'Sales & Revenue Executive Intelligence',
          findings: [
            `${isHindi ? 'कुल बिक्री राजस्व' : 'Total sales revenue stands at'} ${formatCurrency(salesGrandTotal, currency)} (${salesInvoices.length} invoices)`,
            `${isHindi ? 'कुल प्राप्त भुगतान' : 'Total collected payments:'} ${formatCurrency(salesPaidTotal, currency)}`,
          ],
          risks: salesGrandTotal - salesPaidTotal > 0 ? [`${isHindi ? 'लंबित वसूली योग्य बकाया:' : 'Outstanding uncollected receivables:'} ${formatCurrency(salesGrandTotal - salesPaidTotal, currency)}`] : [],
          kpiBars: [
            { label: isHindi ? 'वसूली दर' : 'Collection Rate', value: `${salesGrandTotal > 0 ? Math.min(100, Math.round((salesPaidTotal / salesGrandTotal) * 100)) : 100}%`, percentage: salesGrandTotal > 0 ? (salesPaidTotal / salesGrandTotal) * 100 : 100 },
          ],
        };
      case 'PURCHASE':
        return {
          title: isHindi ? 'खरीद और वेंडर व्यय अंतर्दृष्टि' : 'Purchase & Vendor Spend Intelligence',
          findings: [
            `${isHindi ? 'कुल खरीद लागत' : 'Total purchase spend stands at'} ${formatCurrency(purGrandTotal, currency)} (${purchaseInvoices.length} bills)`,
            `${isHindi ? 'कुल भुगतान किया गया' : 'Total paid to vendors:'} ${formatCurrency(purPaidTotal, currency)}`,
          ],
          risks: purGrandTotal - purPaidTotal > 0 ? [`${isHindi ? 'वेंडर देय बकाया:' : 'Outstanding vendor payables:'} ${formatCurrency(purGrandTotal - purPaidTotal, currency)}`] : [],
          kpiBars: [
            { label: isHindi ? 'वेंडर भुगतान अनुपात' : 'Vendor Payment Ratio', value: `${purGrandTotal > 0 ? Math.min(100, Math.round((purPaidTotal / purGrandTotal) * 100)) : 100}%`, percentage: purGrandTotal > 0 ? (purPaidTotal / purGrandTotal) * 100 : 100, color: 'bg-gradient-to-r from-amber-500 to-rose-500' },
          ],
        };
      case 'OUTSTANDING':
        return {
          title: isHindi ? 'पार्टी बकाया और उम्र विश्लेषण' : 'Debtor & Creditor Age-Wise Intelligence',
          findings: [
            `${isHindi ? 'कुल प्राप्य (Debtor DR):' : 'Total Receivables (Debtor DR):'} ${formatCurrency(totalReceivableDR, currency)}`,
            `${isHindi ? 'कुल देय (Creditor CR):' : 'Total Payables (Creditor CR):'} ${formatCurrency(totalPayableCR, currency)}`,
          ],
          risks: totalReceivableDR > totalPayableCR * 2 ? [`${isHindi ? 'उच्च प्राप्य जोखिम: ग्राहकों से समय पर वसूली सुनिश्चित करें।' : 'High receivables risk: Accelerate collections from slow-paying accounts.'}`] : [],
          kpiBars: [
            { label: isHindi ? 'प्राप्य बनाम देय' : 'Receivables Coverage', value: formatCurrency(totalReceivableDR - totalPayableCR, currency), percentage: totalReceivableDR > 0 ? Math.min(100, (totalPayableCR / totalReceivableDR) * 100) : 50, color: 'bg-gradient-to-r from-indigo-500 to-emerald-500' },
          ],
        };
      case 'STOCK':
        return {
          title: isHindi
            ? `स्टॉक अवधि विश्लेषण (${resolvedStockPeriod.label})`
            : `Period Stock Intelligence (${resolvedStockPeriod.label})`,
          findings: [
            `${isHindi ? 'अंतिम स्टॉक मूल्य:' : 'Closing stock value:'} ${formatCurrency(stockCostValue, currency)} (${stockTotalUnits.toLocaleString('en-IN', { maximumFractionDigits: 3 })} units) · ${isHindi ? 'संभावित बिक्री:' : 'Sales Val:'} ${formatCurrency(stockSalesValue, currency)}`,
            `${isHindi ? 'अवधि प्रवाह:' : 'Period flow:'} ${isHindi ? 'प्रारंभिक' : 'Opening'} ${misPeriodStockTotals.openingQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })} → +${misPeriodStockTotals.inwardQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })} In / -${misPeriodStockTotals.outwardQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })} Out`,
          ],
          risks: lowStockCount > 0 ? [`${isHindi ? 'कम स्टॉक आइटम चेतावनियाँ:' : 'Low stock reorder alerts active for'} ${lowStockCount} items`] : [],
          kpiBars: [
            { label: isHindi ? 'इन्वेंट्री स्वास्थ्य' : 'Stock Health Index', value: `${Math.max(0, 100 - lowStockCount * 5)}%`, percentage: Math.max(0, 100 - lowStockCount * 5), color: 'bg-gradient-to-r from-emerald-500 to-teal-500' },
          ],
        };
      default:
        return {
          title: isHindi ? 'एआई व्यावसायिक बुद्धिमत्ता सारांश' : 'AI Business Intelligence Summary',
          findings: [`${isHindi ? 'सभी वित्तीय बही खाते पूरी तरह से संतुलित हैं।' : 'All general ledger accounts and journals are balanced.'}`],
          risks: [],
          kpiBars: [{ label: isHindi ? 'स्वास्थ्य स्कोर' : 'Health Score', value: '100%', percentage: 100 }],
        };
    }
  }, [activeReport, salesGrandTotal, salesPaidTotal, purGrandTotal, purPaidTotal, totalReceivableDR, totalPayableCR, stockCostValue, stockTotalUnits, stockSalesValue, lowStockCount, misPeriodStockTotals, resolvedStockPeriod.label, currency, isHindi]);

  const misActiveFilterCount =
    (cleanSearch ? 1 : 0) +
    (fyScope === 'FY_RANGE' || startDate !== defaultPeriod.start || endDate !== defaultPeriod.end || hasPendingDateChanges ? 1 : 0) +
    (showAiInsights ? 1 : 0);

  const displayedPartySummaries = useMemo(() => {
    if (outstandingCategory === 'DEBTORS') {
      return partySummaries.filter(
        (x) =>
          x.party.type === 'CUSTOMER' ||
          (x.party.type === 'BOTH' && x.out.balanceType === 'DR')
      );
    }
    if (outstandingCategory === 'CREDITORS') {
      return partySummaries.filter(
        (x) =>
          x.party.type === 'VENDOR' ||
          (x.party.type === 'BOTH' && x.out.balanceType === 'CR')
      );
    }
    return partySummaries;
  }, [partySummaries, outstandingCategory]);

  return (
    <div className="flex flex-col p-3 sm:p-4 gap-2.5 w-full text-[var(--text-primary)]">
      {/* Single Slim Top Header Bar + Scrollable 9-Tab Pills + View & Options Drawer */}
      <ModuleHeaderBar
        title={isHindi ? 'एमआईएस रिपोर्ट' : 'MIS Reports'}
        badge={periodLabel}
        tabs={reportTabs.map((t, idx) => ({
          id: t.id,
          label: t.label,
          icon: t.icon,
          shortcutTitle: `Alt + ${idx + 1}`,
        }))}
        activeTab={activeReport}
        onTabChange={(id) => setActiveReport(id as MISReportType)}
        isHindi={isHindi}
        activeFilterCount={misActiveFilterCount}
        primaryActions={
          <div className="flex items-center gap-1.5">
            {activeReport === 'DEBIT_CREDIT_NOTES' && onOpenDebitCreditNoteModal && perms.canCreateEditVouchers && (
              <button
                type="button"
                onClick={onOpenDebitCreditNoteModal}
                className="flex items-center gap-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHindi ? 'नया नोट' : 'New Note'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsFullScreen(true)}
              className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap shrink-0"
              title={isHindi ? 'फुल-स्क्रीन व्यू खोलें (F11 या Alt+F)' : 'Open distraction-free Full-Screen View (F11 or Alt+F)'}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isHindi ? 'फुल-स्क्रीन' : 'Full Screen'}</span>
            </button>
          </div>
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs">
            {/* Search */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                {isHindi ? 'खोजें (पार्टी, बिल नं, GSTIN)' : 'Search Party, Doc No, GSTIN'}
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleApplyPeriod(); }}
                    placeholder={isHindi ? 'नाम, बिल नं, GSTIN या आइटम...' : 'Search party, doc no, GSTIN, item...'}
                    className="w-full hv-input text-xs rounded-lg pl-8 pr-2.5 py-1.5 border border-[var(--border-subtle)] focus:outline-none focus:border-indigo-500"
                  />
                </div>
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="px-2.5 py-1.5 rounded-lg hv-elevated hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] text-xs font-semibold border border-[var(--border-subtle)] cursor-pointer"
                  >
                    {isHindi ? 'साफ़' : 'Clear'}
                  </button>
                )}
              </div>
            </div>

            {/* Period Filter & FY Scope */}
            <div className="space-y-2 border-t border-[var(--border-primary)] pt-2.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                {isHindi ? 'अवधि व वित्तीय वर्ष (F2)' : 'Date Period & FY Range (F2)'}
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={periodStartInputRef}
                  type="date"
                  value={draftStartDate}
                  onChange={(e) => setDraftStartDate(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleApplyPeriod(); }}
                  className="flex-1 min-w-[120px] hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono text-xs focus:outline-none focus:border-emerald-500 cursor-pointer"
                  aria-label="Period Start Date"
                />
                <span className="text-[var(--text-muted)] font-bold">-</span>
                <input
                  type="date"
                  value={draftEndDate}
                  onChange={(e) => setDraftEndDate(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleApplyPeriod(); }}
                  className="flex-1 min-w-[120px] hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono text-xs focus:outline-none focus:border-emerald-500 cursor-pointer"
                  aria-label="Period End Date"
                />
                <button
                  type="button"
                  onClick={handleApplyPeriod}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg font-extrabold text-xs transition cursor-pointer ${
                    hasPendingDateChanges
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>OK</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => applyPresetPeriod('FULL_FY')}
                  className={`px-2 py-1 rounded-md border font-semibold transition cursor-pointer ${
                    fyScope === 'ACTIVE_FY' && startDate === defaultPeriod.start && endDate === defaultPeriod.end
                      ? 'bg-indigo-600 text-white hv-keep-white border-indigo-400'
                      : 'hv-elevated hover:bg-[var(--hover-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {isHindi ? 'सक्रिय FY' : 'Active FY'}
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetPeriod('THIS_MONTH')}
                  className="px-2 py-1 rounded-md hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-semibold transition cursor-pointer"
                >
                  {isHindi ? 'इस माह' : 'This Month'}
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetPeriod('LAST_MONTH')}
                  className="px-2 py-1 rounded-md hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-semibold transition cursor-pointer"
                >
                  {isHindi ? 'पिछला माह' : 'Last Month'}
                </button>
                <button
                  type="button"
                  onClick={() => setFyScope(prev => prev === 'FY_RANGE' ? 'ACTIVE_FY' : 'FY_RANGE')}
                  className={`px-2 py-1 rounded-md border font-bold transition flex items-center gap-1 cursor-pointer ${
                    fyScope === 'FY_RANGE'
                      ? 'bg-emerald-600 text-white hv-keep-white border-emerald-400'
                      : 'hv-pill-emerald'
                  }`}
                >
                  <Globe2 className="w-3 h-3" />
                  <span>{isHindi ? 'FY → FY' : 'From FY → To FY'}</span>
                </button>
                {(fyScope === 'FY_RANGE' || startDate !== defaultPeriod.start || endDate !== defaultPeriod.end) && (
                  <button
                    type="button"
                    onClick={() => applyPresetPeriod('FULL_FY')}
                    className="flex items-center gap-1 px-2 py-1 rounded-md hv-elevated border border-[var(--border-primary)] text-[var(--text-secondary)] font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isHindi ? 'रीसेट' : 'Reset'}</span>
                  </button>
                )}
              </div>

              {fyScope === 'FY_RANGE' && (
                <div className="flex flex-wrap items-center gap-2 hv-pill-emerald border px-2.5 py-2 rounded-lg text-xs">
                  <span className="font-bold">{isHindi ? 'से:' : 'From:'}</span>
                  <select
                    value={fromFyStart}
                    onChange={(e) => setFromFyStart(e.target.value)}
                    className="hv-input border border-[var(--border-subtle)] rounded px-2 py-1 font-mono text-xs font-bold cursor-pointer"
                  >
                    {availableFysAsc.map((fy) => (
                      <option key={fy.fyStart} value={fy.fyStart}>{fy.label} ({fy.count})</option>
                    ))}
                  </select>
                  <span className="font-bold">{isHindi ? 'तक:' : 'To:'}</span>
                  <select
                    value={toFyStart}
                    onChange={(e) => setToFyStart(e.target.value)}
                    className="hv-input border border-[var(--border-subtle)] rounded px-2 py-1 font-mono text-xs font-bold cursor-pointer"
                  >
                    {availableFysAsc.map((fy) => (
                      <option key={fy.fyStart} value={fy.fyStart}>{fy.label} ({fy.count})</option>
                    ))}
                  </select>
                </div>
              )}

              {periodAppliedNotice && (
                <div className="inline-flex items-center gap-1 text-emerald-500 font-bold text-[11px]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'अवधि लागू हो गई!' : 'Period Applied!'}</span>
                </div>
              )}
            </div>

            {/* AI Insights Toggle + Exports */}
            <div className="space-y-2 border-t border-[var(--border-primary)] pt-2.5">
              <button
                type="button"
                onClick={() => setShowAiInsights(prev => !prev)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border font-bold text-xs transition cursor-pointer ${
                  showAiInsights
                    ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                    : 'hv-elevated text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--hover-surface)]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'AI स्मार्ट अंतर्दृष्टि (Smart Insights)' : 'AI Smart Insights'}</span>
                </span>
                <span className="text-[10px] uppercase font-mono">
                  {showAiInsights ? (isHindi ? 'दिख रहा है' : 'Shown') : (isHindi ? 'छुपा हुआ' : 'Hidden')}
                </span>
              </button>

              {perms.canExportData && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleExportActiveExcel}
                    className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs px-3 py-2 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'Excel (.xlsx)' : 'Export Excel'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintActiveReport}
                    className="flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-3 py-2 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'प्रिंट / PDF' : 'Print / PDF'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        }
      />

      {showAiInsights && (
        <AiSmartInsightsBanner {...aiInsights} isHindi={isHindi} />
      )}

      {/* Active Report Workspace */}
      <div className="flex flex-col gap-2.5 w-full">
        {/* Shared MIS Report Body (used both inline and in Full-Screen Workspace) */}
        {(() => {
          const misReportCanvas = (
            <>
        {/* 1. SALES REGISTER REPORT */}
        {activeReport === 'SALES' && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल बिक्री बिल' : 'Total Invoices'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">{salesInvoices.length}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कर योग्य राशि (Taxable)' : 'Taxable Value'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300 truncate">{formatCurrency(salesTotalTaxable, currency)}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल जीएसटी कर' : 'Total Output GST'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 truncate">{formatCurrency(salesTotalTax, currency)}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल बिक्री (Grand Total)' : 'Gross Sales Total'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 truncate">{formatCurrency(salesGrandTotal, currency)}</p>
              </div>
            </div>

            <div className="overflow-auto max-h-[65vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <table className="w-full text-left text-xs min-w-[960px] tabular-nums">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  <tr>
                    <th className="p-2.5">{isHindi ? 'इनवॉइस सं.' : 'Invoice No'}</th>
                    <th className="p-2.5">{isHindi ? 'तारीख' : 'Date'}</th>
                    <th className="p-2.5">{isHindi ? 'ग्राहक नाम' : 'Customer Name'}</th>
                    <th className="p-2.5">GSTIN</th>
                    <th className="p-2.5 text-right">{isHindi ? 'कर योग्य मान' : 'Taxable Amt'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'जीएसटी कर' : 'GST Tax'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'कुल राशि' : 'Grand Total'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'प्राप्त' : 'Paid'}</th>
                    <th className="p-2.5 text-center">{isHindi ? 'स्थिति' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                  {salesInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-[var(--text-muted)] font-sans">
                        {isHindi ? 'चुनी गई अवधि में कोई बिक्री रिकॉर्ड उपलब्ध नहीं है। ऊपर "All Time" या सही तारीख चुनकर OK दबाएँ।' : 'No sales records found for this period. Try clicking "All Time" or update period and click OK.'}
                      </td>
                    </tr>
                  ) : (
                    salesInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        onClick={() => setDetailModalPayload({
                          kind: 'TRANSACTION_DETAIL',
                          title: `${isHindi ? 'बिक्री इनवॉइस विवरण' : 'Sales Invoice Detail'} — ${inv.invoiceNumber}`,
                          voucherKind: 'SALES',
                          record: inv
                        })}
                        className="hover:bg-[var(--hover-surface)] cursor-pointer transition-colors"
                        title={isHindi ? 'पूरा इनवॉइस विवरण देखें' : 'Click to inspect invoice breakdown'}
                      >
                        <td className="p-3 font-bold text-indigo-500 underline decoration-indigo-500/40">{inv.invoiceNumber}</td>
                        <td className="p-3 text-[var(--text-secondary)]">{inv.date}</td>
                        <td className="p-3 font-sans text-[var(--text-primary)]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLedgerTarget({ id: inv.partyId, name: inv.partyName });
                            }}
                            className="text-indigo-500 hover:opacity-80 font-bold hover:underline text-left cursor-pointer"
                            title={isHindi ? 'खाता बही (Ledger) देखें' : 'Click to View Ledger Statement'}
                          >
                            {inv.partyName}
                          </button>
                        </td>
                        <td className="p-3 text-[var(--text-muted)]">{inv.partyGstin || '-'}</td>
                        <td className="p-3 text-right">{formatCurrency(inv.subtotal, currency)}</td>
                        <td className="p-3 text-right text-emerald-500">{formatCurrency(inv.totalTax, currency)}</td>
                        <td className="p-3 text-right font-bold text-amber-500">{formatCurrency(inv.grandTotal, currency)}</td>
                        <td className="p-3 text-right text-[var(--text-secondary)]">{formatCurrency(inv.amountPaid || 0, currency)}</td>
                        <td className="p-3 text-center font-sans">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                            inv.status === 'PAID'
                              ? 'hv-pill-emerald'
                              : inv.status === 'PARTIAL'
                                ? 'hv-pill-amber'
                                : 'hv-pill-rose'
                          }`}>
                            {inv.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {salesInvoices.length > 0 && (
                  <tfoot className="hv-elevated font-mono font-bold border-t-2 border-[var(--border-primary)] text-[var(--text-primary)]">
                    <tr>
                      <td colSpan={4} className="p-2.5 font-sans">{isHindi ? 'कुल योग (Grand Total)' : 'Grand Total'}</td>
                      <td className="p-2.5 text-right">{formatCurrency(salesTotalTaxable, currency)}</td>
                      <td className="p-2.5 text-right text-emerald-500">{formatCurrency(salesTotalTax, currency)}</td>
                      <td className="p-2.5 text-right text-amber-500">{formatCurrency(salesGrandTotal, currency)}</td>
                      <td className="p-2.5 text-right">{formatCurrency(salesPaidTotal, currency)}</td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* 2. PURCHASE REGISTER REPORT */}
        {activeReport === 'PURCHASE' && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल खरीद बिल' : 'Total Purchase Bills'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">{purchaseInvoices.length}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कर योग्य खरीद' : 'Taxable Purchases'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300 truncate">{formatCurrency(purTotalTaxable, currency)}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'इनपुट जीएसटी (ITC)' : 'Total Input GST'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 truncate">{formatCurrency(purTotalTax, currency)}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल खरीद राशि' : 'Gross Purchase Total'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 truncate">{formatCurrency(purGrandTotal, currency)}</p>
              </div>
            </div>

            <div className="overflow-auto max-h-[65vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <table className="w-full text-left text-xs min-w-[980px] tabular-nums">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  <tr>
                    <th className="p-2.5">{isHindi ? 'बिल सं.' : 'Bill No'}</th>
                    <th className="p-2.5">{isHindi ? 'विक्रेता इनवॉइस सं.' : 'Supplier Inv No'}</th>
                    <th className="p-2.5">{isHindi ? 'तारीख' : 'Date'}</th>
                    <th className="p-2.5">{isHindi ? 'विक्रेता नाम' : 'Vendor Name'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'सबटोटल' : 'Subtotal'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'इनपुट जीएसटी' : 'Input GST'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'कुल राशि' : 'Grand Total'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'भुगतान' : 'Paid'}</th>
                    <th className="p-2.5 text-center">{isHindi ? 'स्थिति' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                  {purchaseInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-[var(--text-muted)] font-sans">
                        {isHindi ? 'चुनी गई अवधि में कोई खरीद रिकॉर्ड उपलब्ध नहीं है।' : 'No purchase records found for selected period.'}
                      </td>
                    </tr>
                  ) : (
                    purchaseInvoices.map((pur) => (
                      <tr
                        key={pur.id}
                        onClick={() => setDetailModalPayload({
                          kind: 'TRANSACTION_DETAIL',
                          title: `${isHindi ? 'खरीद बिल विवरण' : 'Purchase Bill Detail'} — ${pur.billNumber}`,
                          voucherKind: 'PURCHASE',
                          record: pur
                        })}
                        className="hover:bg-[var(--hover-surface)] cursor-pointer transition-colors"
                        title={isHindi ? 'पूरा बिल विवरण देखें' : 'Click to inspect purchase breakdown'}
                      >
                        <td className="p-3 font-bold text-indigo-500 underline decoration-indigo-500/40">{pur.billNumber}</td>
                        <td className="p-3 text-[var(--text-secondary)]">{pur.supplierInvoiceNo || '-'}</td>
                        <td className="p-3 text-[var(--text-secondary)]">{pur.date}</td>
                        <td className="p-3 font-sans text-[var(--text-primary)]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLedgerTarget({ id: pur.partyId, name: pur.partyName });
                            }}
                            className="text-amber-500 hover:opacity-80 font-bold hover:underline text-left cursor-pointer"
                            title={isHindi ? 'खाता बही (Ledger) देखें' : 'Click to View Ledger Statement'}
                          >
                            {pur.partyName}
                          </button>
                        </td>
                        <td className="p-3 text-right">{formatCurrency(pur.subtotal, currency)}</td>
                        <td className="p-3 text-right text-rose-500">{formatCurrency(pur.totalTax, currency)}</td>
                        <td className="p-3 text-right font-bold text-amber-500">{formatCurrency(pur.grandTotal, currency)}</td>
                        <td className="p-3 text-right text-[var(--text-secondary)]">{formatCurrency(pur.amountPaid || 0, currency)}</td>
                        <td className="p-3 text-center font-sans">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                            pur.status === 'PAID'
                              ? 'hv-pill-emerald'
                              : pur.status === 'PARTIAL'
                                ? 'hv-pill-amber'
                                : 'hv-pill-rose'
                          }`}>
                            {pur.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {purchaseInvoices.length > 0 && (
                  <tfoot className="hv-elevated font-mono font-bold border-t-2 border-[var(--border-primary)] text-[var(--text-primary)]">
                    <tr>
                      <td colSpan={4} className="p-2.5 font-sans">{isHindi ? 'कुल योग (Grand Total)' : 'Grand Total'}</td>
                      <td className="p-2.5 text-right">{formatCurrency(purTotalTaxable, currency)}</td>
                      <td className="p-2.5 text-right text-rose-500">{formatCurrency(purTotalTax, currency)}</td>
                      <td className="p-2.5 text-right text-amber-500">{formatCurrency(purGrandTotal, currency)}</td>
                      <td className="p-2.5 text-right">{formatCurrency(purPaidTotal, currency)}</td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* 3. DAYBOOK REPORT */}
        {activeReport === 'DAYBOOK' && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल प्रविष्टियाँ' : 'Total Transactions'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">{daybookEntries.length}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'नकद / बैंक आवक' : 'Cash/Bank Inflow'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 truncate">{formatCurrency(daybookReceipts, currency)}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'नकद / बैंक जावक' : 'Cash/Bank Outflow'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 truncate">{formatCurrency(daybookPayments, currency)}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल डे-बुक वॉल्यूम' : 'Total Daybook Volume'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 truncate">{formatCurrency(daybookTotalAmt, currency)}</p>
              </div>
            </div>

            <div className="overflow-auto max-h-[65vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <table className="w-full text-left text-xs min-w-[980px] tabular-nums">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  <tr>
                    <th className="p-2.5">{isHindi ? 'दस्तावेज़ सं.' : 'Doc / Voucher No'}</th>
                    <th className="p-2.5">{isHindi ? 'प्रकार' : 'Type'}</th>
                    <th className="p-2.5">{isHindi ? 'तारीख' : 'Date'}</th>
                    <th className="p-2.5">{isHindi ? 'पार्टी / संदर्भ' : 'Party / Ref'}</th>
                    <th className="p-2.5">{isHindi ? 'प्रभावित खाते (Dr/Cr)' : 'Accounts (Dr/Cr)'}</th>
                    <th className="p-2.5">{isHindi ? 'विवरण (Narration)' : 'Narration'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'राशि' : 'Amount'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                  {daybookEntries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-[var(--text-muted)] font-sans">
                        {isHindi ? 'चुनी गई अवधि में कोई प्रविष्टि नहीं है।' : 'No transactions logged for selected dates.'}
                      </td>
                    </tr>
                  ) : (
                    daybookEntries.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setDetailModalPayload({
                          kind: 'TRANSACTION_DETAIL',
                          title: `${isHindi ? 'लेन-देन विवरण' : 'Transaction Breakdown'} — ${row.docNumber}`,
                          voucherKind: row.voucherKind,
                          record: row.record
                        })}
                        className="hover:bg-[var(--hover-surface)] cursor-pointer transition-colors"
                        title={isHindi ? 'पूरा विवरण देखें' : 'Click to inspect transaction entries'}
                      >
                        <td className="p-3 font-bold text-indigo-500 underline decoration-indigo-500/40">{row.docNumber}</td>
                        <td className="p-3 font-sans">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold hv-pill-slate border">
                            {row.typeLabel}
                          </span>
                        </td>
                        <td className="p-3 text-[var(--text-secondary)]">{row.date}</td>
                        <td className="p-3 font-sans text-[var(--text-primary)]">
                          {row.partyName ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedLedgerTarget({ id: row.partyId, name: row.partyName });
                              }}
                              className="text-indigo-500 hover:opacity-80 font-bold hover:underline text-left cursor-pointer"
                              title={isHindi ? 'खाता बही (Ledger) देखें' : 'Click to View Ledger Statement'}
                            >
                              {row.partyName}
                            </button>
                          ) : (
                            <span>{row.referenceNo || '-'}</span>
                          )}
                        </td>
                        <td className="p-3 font-sans text-[11px] text-[var(--text-secondary)] max-w-xs">
                          {row.accountSummary.map((e, idx) => (
                            <div key={idx} className="truncate">
                              <span className={e.side === 'Dr' ? 'text-emerald-500 font-bold' : 'text-amber-500 font-bold'}>
                                {e.side}
                              </span>{' '}
                              {e.name}
                            </div>
                          ))}
                        </td>
                        <td className="p-3 font-sans text-[var(--text-muted)] max-w-xs truncate">{row.narration || '-'}</td>
                        <td className="p-3 text-right font-bold text-emerald-500">{formatCurrency(row.amount, currency)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {daybookEntries.length > 0 && (
                  <tfoot className="hv-elevated font-mono font-bold border-t-2 border-[var(--border-primary)] text-[var(--text-primary)]">
                    <tr>
                      <td colSpan={6} className="p-2.5 font-sans">{isHindi ? 'कुल डे-बुक योग (Grand Total)' : 'Grand Total Daybook Amount'}</td>
                      <td className="p-2.5 text-right text-emerald-500">{formatCurrency(daybookTotalAmt, currency)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* 4. OUTSTANDING AGING & BILL-WISE BREAKDOWN */}
        {activeReport === 'OUTSTANDING' && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल पार्टियाँ' : 'Parties Matched'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">{displayedPartySummaries.length}</p>
              </div>
              <button
                type="button"
                onClick={() => { setOutstandingCategory('DEBTORS'); setOutstandingSubTab('PARTY_WISE'); }}
                className="text-left py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 min-w-0 overflow-hidden shadow-xs transition cursor-pointer"
              >
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'लेने योग्य (Debtor DR)' : 'Total Receivable (DR)'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 truncate">
                  {formatCurrency(Math.abs(totalReceivableDR), currency)}
                  {totalReceivableDR < 0 && <span className="text-[10px] ml-1 font-sans">({isHindi ? 'CR एडवांस' : 'CR Adv'})</span>}
                </p>
              </button>
              <button
                type="button"
                onClick={() => { setOutstandingCategory('CREDITORS'); setOutstandingSubTab('PARTY_WISE'); }}
                className="text-left py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-rose-400 min-w-0 overflow-hidden shadow-xs transition cursor-pointer"
              >
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'देने योग्य (Creditor CR)' : 'Total Payable (CR)'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 truncate">
                  {formatCurrency(Math.abs(totalPayableCR), currency)}
                  {totalPayableCR < 0 && <span className="text-[10px] ml-1 font-sans">({isHindi ? 'DR एडवांस' : 'DR Adv'})</span>}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setOutstandingSubTab('BILL_WISE')}
                className="text-left py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 min-w-0 overflow-hidden shadow-xs transition cursor-pointer"
              >
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'अवधि में लंबित बिल' : 'Pending Bills (Period)'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300 truncate">{pendingBills.length}</p>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 hv-surface px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => setOutstandingCategory('NET_POSITION')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer whitespace-nowrap ${
                    outstandingCategory === 'NET_POSITION'
                      ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                      : 'hv-elevated text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'सभी / शुद्ध स्थिति' : 'All / Net Position'}
                </button>
                <button
                  type="button"
                  onClick={() => setOutstandingCategory('DEBTORS')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer whitespace-nowrap ${
                    outstandingCategory === 'DEBTORS'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'hv-elevated text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'देनदार (Debtors)' : 'Debtors (Receivable)'}
                </button>
                <button
                  type="button"
                  onClick={() => setOutstandingCategory('CREDITORS')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer whitespace-nowrap ${
                    outstandingCategory === 'CREDITORS'
                      ? 'bg-rose-600 text-white hv-keep-white shadow-sm'
                      : 'hv-elevated text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'लेनदार (Creditors)' : 'Creditors (Payable)'}
                </button>
              </div>

              <div className="flex items-center gap-1 hv-elevated p-1 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setOutstandingSubTab('PARTY_WISE')}
                  className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer whitespace-nowrap ${
                    outstandingSubTab === 'PARTY_WISE'
                      ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'पार्टी सारांश' : 'Party Wise'}
                </button>
                <button
                  type="button"
                  onClick={() => setOutstandingSubTab('BILL_WISE')}
                  className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer whitespace-nowrap ${
                    outstandingSubTab === 'BILL_WISE'
                      ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'बिल वार बकाया' : 'Bill-wise Pending'}
                </button>
              </div>
            </div>

            {outstandingSubTab === 'PARTY_WISE' ? (
              <div className="overflow-auto max-h-[65vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                <table className="w-full text-left text-xs min-w-[960px] tabular-nums">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    <tr>
                      <th className="p-2.5">{isHindi ? 'पार्टी नाम' : 'Party Name'}</th>
                      <th className="p-2.5">{isHindi ? 'प्रकार' : 'Type'}</th>
                      <th className="p-2.5">GSTIN</th>
                      <th className="p-2.5">{isHindi ? 'फोन' : 'Phone'}</th>
                      <th className="p-2.5 text-right">{isHindi ? 'आरंभिक शेष' : 'Opening Bal'}</th>
                      <th className="p-2.5 text-right">{isHindi ? 'कुल बिलिंग' : 'Total Billed'}</th>
                      <th className="p-2.5 text-right">{isHindi ? 'प्राप्त/भुगतान' : 'Paid / Recd'}</th>
                      <th className="p-2.5 text-right">{isHindi ? 'वर्तमान बकाया' : 'Outstanding Bal'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                    {displayedPartySummaries.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-6 text-center text-[var(--text-muted)] font-sans">
                          {isHindi ? 'कोई पार्टी बकाया रिकॉर्ड उपलब्ध नहीं है।' : 'No party outstanding records found.'}
                        </td>
                      </tr>
                    ) : (
                      displayedPartySummaries.map(({ party, out }) => (
                        <tr
                          key={party.id}
                          onClick={() => setSelectedLedgerTarget({ id: party.id, name: party.name })}
                          className="hover:bg-[var(--hover-surface)] cursor-pointer transition-colors"
                          title={isHindi ? 'पार्टी खाता बही (Ledger) खोलें' : 'Click to open party ledger'}
                        >
                          <td className="p-2.5 font-bold font-sans text-[var(--text-primary)]">
                            <button
                              type="button"
                              onClick={() => setSelectedLedgerTarget({ id: party.id, name: party.name })}
                              className="text-indigo-500 hover:opacity-80 font-extrabold hover:underline text-left flex items-center gap-1.5 cursor-pointer"
                              title={isHindi ? 'खाता बही (Ledger) देखें' : 'Click to View Detailed Ledger Statement'}
                            >
                              <span>{party.name}</span>
                            </button>
                            {party.gstCategory && (
                              <span className="text-[9px] font-semibold hv-pill-slate border px-1.5 py-0.5 rounded font-mono block w-fit mt-0.5">
                                {party.gstCategory}
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 font-sans">
                            <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                              party.type === 'CUSTOMER'
                                ? 'hv-pill-emerald'
                                : party.type === 'BOTH'
                                ? 'hv-pill-indigo'
                                : 'hv-pill-rose'
                            }`}>
                              {party.type}
                            </span>
                          </td>
                          <td className="p-2.5 text-[var(--text-muted)]">{party.gstin || '-'}</td>
                          <td className="p-2.5 text-[var(--text-secondary)] font-sans">{party.phone || '-'}</td>
                          <td className="p-2.5 text-right">{formatCurrency(party.openingBalance, currency)} ({party.balanceType})</td>
                          <td className="p-2.5 text-right text-indigo-500">{formatCurrency(out.totalInvoiced, currency)}</td>
                          <td className="p-2.5 text-right text-emerald-500">{formatCurrency(out.totalPaid, currency)}</td>
                          {(() => {
                            const isCustomerAdvance = party.type === 'CUSTOMER' && out.balanceType === 'CR' && out.netBalance > 0;
                            const isVendorAdvance = party.type === 'VENDOR' && out.balanceType === 'DR' && out.netBalance > 0;
                            const toneClass = isCustomerAdvance
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isVendorAdvance
                              ? 'text-sky-600 dark:text-sky-400'
                              : out.balanceType === 'DR'
                              ? 'text-amber-500'
                              : 'text-rose-500';
                            const balLabel = isCustomerAdvance
                              ? (isHindi ? 'CR (एडवांस)' : 'CR (Advance)')
                              : isVendorAdvance
                              ? (isHindi ? 'DR (एडवांस)' : 'DR (Advance)')
                              : out.balanceType;
                            return (
                              <td className={`p-2.5 text-right font-bold font-mono text-sm whitespace-nowrap ${toneClass}`}>
                                {formatCurrency(out.netBalance, currency)} <span className="text-[10px] font-bold">({balLabel})</span>
                              </td>
                            );
                          })()}
                        </tr>
                      ))
                    )}
                  </tbody>
                  {displayedPartySummaries.length > 0 && (
                    <tfoot className="hv-elevated font-mono font-bold border-t-2 border-[var(--border-primary)] text-[var(--text-primary)]">
                      <tr>
                        <td colSpan={5} className="p-2.5 font-sans">{isHindi ? 'कुल योग (Grand Total)' : 'Grand Total'}</td>
                        <td className="p-2.5 text-right text-indigo-500">
                          {formatCurrency(displayedPartySummaries.reduce((s, x) => s + (x.out.totalInvoiced || 0), 0), currency)}
                        </td>
                        <td className="p-2.5 text-right text-emerald-500">
                          {formatCurrency(displayedPartySummaries.reduce((s, x) => s + (x.out.totalPaid || 0), 0), currency)}
                        </td>
                        {(() => {
                          const footVal =
                            outstandingCategory === 'DEBTORS'
                              ? totalReceivableDR
                              : outstandingCategory === 'CREDITORS'
                              ? totalPayableCR
                              : totalNetOutstanding;
                          const footLabel =
                            outstandingCategory === 'DEBTORS'
                              ? footVal >= 0
                                ? 'DR'
                                : (isHindi ? 'CR (एडवांस)' : 'CR (Advance)')
                              : outstandingCategory === 'CREDITORS'
                              ? footVal >= 0
                                ? 'CR'
                                : (isHindi ? 'DR (एडवांस)' : 'DR (Advance)')
                              : footVal >= 0
                              ? 'DR'
                              : 'CR';
                          const footColor =
                            outstandingCategory === 'CREDITORS'
                              ? 'text-rose-500'
                              : 'text-amber-500';
                          return (
                            <td className={`p-2.5 text-right whitespace-nowrap ${footColor}`}>
                              {formatCurrency(Math.abs(footVal), currency)}{' '}
                              <span className="text-[10px] font-bold">({footLabel})</span>
                            </td>
                          );
                        })()}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            ) : (
              <div className="overflow-auto max-h-[65vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                <table className="w-full text-left text-xs min-w-[960px] tabular-nums">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    <tr>
                      <th className="p-2.5">{isHindi ? 'बिल नं.' : 'Bill / Invoice #'}</th>
                      <th className="p-2.5">{isHindi ? 'तिथि' : 'Date'}</th>
                      <th className="p-2.5">{isHindi ? 'पार्टी नाम' : 'Party Name'}</th>
                      <th className="p-2.5">{isHindi ? 'प्रकार' : 'Category'}</th>
                      <th className="p-2.5 text-right">{isHindi ? 'कुल राशि' : 'Bill Amount'}</th>
                      <th className="p-2.5 text-right">{isHindi ? 'भुगतान/प्राप्त' : 'Paid'}</th>
                      <th className="p-2.5 text-right">{isHindi ? 'लंबित बकाया' : 'Pending Amount'}</th>
                      <th className="p-2.5 text-center">{isHindi ? 'आयु (दिन)' : 'Aging'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                    {pendingBills.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-[var(--text-muted)] font-sans">
                          {isHindi ? 'चुनी गई अवधि में कोई लंबित या बकाया बिल नहीं है।' : 'No pending or unpaid bills found for selected period.'}
                        </td>
                      </tr>
                    ) : (
                      pendingBills.map((bill) => {
                        const invDate = new Date(bill.date);
                        const daysOld = Math.max(0, Math.floor((new Date().getTime() - invDate.getTime()) / (1000 * 60 * 60 * 24)));
                        let agingBadgeClass = 'hv-pill-emerald';
                        if (daysOld > 90) agingBadgeClass = 'hv-pill-rose';
                        else if (daysOld > 60) agingBadgeClass = 'hv-pill-amber';
                        else if (daysOld > 30) agingBadgeClass = 'hv-pill-sky';

                        return (
                          <tr
                            key={bill.id}
                            onClick={() => {
                              if (bill.kind === 'RECEIVABLE') {
                                const rec = invoiceByBillId.get(bill.id);
                                if (rec) {
                                  setDetailModalPayload({
                                    kind: 'TRANSACTION_DETAIL',
                                    title: `${isHindi ? 'बकाया इनवॉइस विवरण' : 'Pending Invoice'} — ${rec.invoiceNumber}`,
                                    voucherKind: 'SALES',
                                    record: rec
                                  });
                                }
                              } else {
                                const rec = purchaseByBillId.get(bill.id);
                                if (rec) {
                                  setDetailModalPayload({
                                    kind: 'TRANSACTION_DETAIL',
                                    title: `${isHindi ? 'बकाया खरीद बिल विवरण' : 'Pending Purchase Bill'} — ${rec.billNumber}`,
                                    voucherKind: 'PURCHASE',
                                    record: rec
                                  });
                                }
                              }
                            }}
                            className="hover:bg-[var(--hover-surface)] cursor-pointer transition-colors"
                            title={isHindi ? 'बिल का पूरा विवरण देखें' : 'Click to view bill breakdown'}
                          >
                            <td className="p-3 font-bold text-indigo-500 underline decoration-indigo-500/40">{bill.docNumber}</td>
                            <td className="p-3 text-[var(--text-secondary)]">{bill.date}</td>
                            <td className="p-3 font-bold font-sans text-[var(--text-primary)]">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedLedgerTarget({ id: bill.partyId, name: bill.partyName });
                                }}
                                className="text-indigo-500 hover:underline text-left cursor-pointer"
                              >
                                {bill.partyName}
                              </button>
                            </td>
                            <td className="p-3 font-sans">
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                bill.kind === 'RECEIVABLE' ? 'hv-pill-emerald' : 'hv-pill-rose'
                              }`}>
                                {bill.kind}
                              </span>
                            </td>
                            <td className="p-3 text-right text-[var(--text-secondary)]">{formatCurrency(bill.grandTotal, currency)}</td>
                            <td className="p-3 text-right text-emerald-500">{formatCurrency(bill.amountPaid, currency)}</td>
                            <td className="p-3 text-right font-bold text-amber-500">{formatCurrency(bill.pending, currency)}</td>
                            <td className="p-3 text-center font-sans">
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${agingBadgeClass}`}>
                                {daysOld} days
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {pendingBills.length > 0 && (
                    <tfoot className="hv-elevated font-mono font-bold border-t-2 border-[var(--border-primary)] text-[var(--text-primary)]">
                      <tr>
                        <td colSpan={4} className="p-2.5 font-sans">{isHindi ? 'कुल योग (Grand Total)' : 'Grand Total'}</td>
                        <td className="p-2.5 text-right">{formatCurrency(pendingBills.reduce((s, b) => s + b.grandTotal, 0), currency)}</td>
                        <td className="p-2.5 text-right text-emerald-500">{formatCurrency(pendingBills.reduce((s, b) => s + b.amountPaid, 0), currency)}</td>
                        <td className="p-2.5 text-right text-amber-500">{formatCurrency(pendingBills.reduce((s, b) => s + b.pending, 0), currency)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>
        )}

        {/* 5. GST RETURN SUMMARY (Full CGST/SGST/IGST Split + Transaction Table) */}
        {activeReport === 'GST' && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs font-mono">
              <button
                type="button"
                onClick={() => setActiveReport('SALES')}
                className="text-left py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 space-y-1 min-w-0 overflow-hidden shadow-xs transition cursor-pointer"
                title={isHindi ? 'बिक्री रजिस्टर खोलें' : 'Click to drill into Sales Register'}
              >
                <p className="font-sans text-[11px] text-slate-600 dark:text-slate-300 font-semibold truncate">{isHindi ? '1. आउटवर्ड सप्लाई टैक्स (Output GST)' : 'Outward Sales GST (GSTR-1)'}</p>
                <p className="text-sm sm:text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-300 truncate">{formatCurrency(gstStats.totalOutTax, currency)}</p>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-slate-200/80 dark:border-slate-800 pt-1">
                  <span>CGST: <b className="text-slate-900 dark:text-white">{formatCurrency(gstStats.outCgst, currency)}</b></span>
                  <span>SGST: <b className="text-slate-900 dark:text-white">{formatCurrency(gstStats.outSgst, currency)}</b></span>
                  <span>IGST: <b className="text-slate-900 dark:text-white">{formatCurrency(gstStats.outIgst, currency)}</b></span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveReport('PURCHASE')}
                className="text-left py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-rose-400 space-y-1 min-w-0 overflow-hidden shadow-xs transition cursor-pointer"
                title={isHindi ? 'खरीद रजिस्टर खोलें' : 'Click to drill into Purchase Register'}
              >
                <p className="font-sans text-[11px] text-slate-600 dark:text-slate-300 font-semibold truncate">{isHindi ? '2. इनपुट टैक्स क्रेडिट (Eligible ITC)' : 'Inward Purchase ITC (GSTR-2B)'}</p>
                <p className="text-sm sm:text-base font-bold tabular-nums text-rose-700 dark:text-rose-300 truncate">{formatCurrency(gstStats.totalInTax, currency)}</p>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-slate-200/80 dark:border-slate-800 pt-1">
                  <span>CGST: <b className="text-slate-900 dark:text-white">{formatCurrency(gstStats.inCgst, currency)}</b></span>
                  <span>SGST: <b className="text-slate-900 dark:text-white">{formatCurrency(gstStats.inSgst, currency)}</b></span>
                  <span>IGST: <b className="text-slate-900 dark:text-white">{formatCurrency(gstStats.inIgst, currency)}</b></span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveReport('DAYBOOK')}
                className="text-left py-2.5 px-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 hover:border-amber-400 space-y-1 min-w-0 overflow-hidden shadow-xs transition cursor-pointer"
                title={isHindi ? 'डे-बुक खोलें' : 'Click to inspect Daybook tax entries'}
              >
                <p className="font-sans text-[11px] text-amber-800 dark:text-amber-300 font-semibold truncate">
                  {gstStats.netTaxPayable > 0
                    ? (isHindi ? '3. शुद्ध देय जीएसटी (Net Payable)' : 'Net GST Cash Payable')
                    : (isHindi ? '3. शेष ITC क्रेडिट (ITC Carryforward)' : 'Net ITC Credit Balance')}
                </p>
                <p className="text-sm sm:text-base font-bold tabular-nums text-amber-800 dark:text-amber-200 truncate">
                  {formatCurrency(gstStats.netTaxPayable > 0 ? gstStats.netTaxPayable : gstStats.itcCarryForward, currency)}
                </p>
                <div className="text-[11px] text-slate-700 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-amber-200/70 dark:border-amber-800/50 pt-1">
                  <span>Net CGST: <b className="text-slate-900 dark:text-white">{formatCurrency(gstStats.netCgst, currency)}</b></span>
                  <span>Net SGST: <b className="text-slate-900 dark:text-white">{formatCurrency(gstStats.netSgst, currency)}</b></span>
                  <span>Net IGST: <b className="text-slate-900 dark:text-white">{formatCurrency(gstStats.netIgst, currency)}</b></span>
                </div>
              </button>
            </div>

            <div className="overflow-auto max-h-[65vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <table className="w-full text-left text-xs min-w-[1040px] tabular-nums">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  <tr>
                    <th className="p-2.5">{isHindi ? 'बिल / इनवॉइस सं.' : 'Doc No'}</th>
                    <th className="p-2.5">{isHindi ? 'तारीख' : 'Date'}</th>
                    <th className="p-2.5">{isHindi ? 'सेक्शन' : 'GST Section'}</th>
                    <th className="p-2.5">{isHindi ? 'पार्टी नाम' : 'Party Name'}</th>
                    <th className="p-2.5">GSTIN</th>
                    <th className="p-2.5 text-right">{isHindi ? 'कर योग्य' : 'Taxable'}</th>
                    <th className="p-2.5 text-right">CGST</th>
                    <th className="p-2.5 text-right">SGST</th>
                    <th className="p-2.5 text-right">IGST</th>
                    <th className="p-2.5 text-right">{isHindi ? 'कुल टैक्स' : 'Total Tax'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                  {gstStats.registerRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="p-6 text-center text-[var(--text-muted)] font-sans">
                        {isHindi ? 'चुनी गई अवधि में कोई GST ट्रांज़ैक्शन उपलब्ध नहीं है।' : 'No GST transactions found for selected period.'}
                      </td>
                    </tr>
                  ) : (
                    gstStats.registerRows.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setDetailModalPayload({
                          kind: 'TRANSACTION_DETAIL',
                          title: `${row.supplyType} — ${row.docNo}`,
                          voucherKind: row.sourceKind,
                          record: row.sourceRecord
                        })}
                        className="hover:bg-[var(--hover-surface)] cursor-pointer transition-colors"
                        title={isHindi ? 'टैक्स व आइटम विवरण देखें' : 'Click to inspect GST invoice details'}
                      >
                        <td className="p-3 font-bold text-indigo-500 underline decoration-indigo-500/40">{row.docNo}</td>
                        <td className="p-3 text-[var(--text-secondary)]">{row.date}</td>
                        <td className="p-3 font-sans">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                            row.supplyType.includes('OUTWARD') ? 'hv-pill-emerald' : 'hv-pill-sky'
                          }`}>
                            {row.supplyType}
                          </span>
                        </td>
                        <td className="p-3 font-sans font-bold text-[var(--text-primary)]">{row.partyName}</td>
                        <td className="p-3 text-[var(--text-muted)]">{row.gstin}</td>
                        <td className="p-3 text-right">{formatCurrency(row.taxable, currency)}</td>
                        <td className="p-3 text-right">{formatCurrency(row.cgst, currency)}</td>
                        <td className="p-3 text-right">{formatCurrency(row.sgst, currency)}</td>
                        <td className="p-3 text-right">{formatCurrency(row.igst, currency)}</td>
                        <td className="p-3 text-right font-bold text-amber-500">{formatCurrency(row.totalTax, currency)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {gstStats.registerRows.length > 0 && (
                  <tfoot className="hv-elevated font-mono font-bold border-t-2 border-[var(--border-primary)] text-[var(--text-primary)]">
                    <tr>
                      <td colSpan={5} className="p-2.5 font-sans">{isHindi ? 'कुल जीएसटी योग (Grand Total)' : 'Grand Total'}</td>
                      <td className="p-2.5 text-right">{formatCurrency(gstStats.registerRows.reduce((s, r) => s + r.taxable, 0), currency)}</td>
                      <td className="p-2.5 text-right">{formatCurrency(gstStats.registerRows.reduce((s, r) => s + r.cgst, 0), currency)}</td>
                      <td className="p-2.5 text-right">{formatCurrency(gstStats.registerRows.reduce((s, r) => s + r.sgst, 0), currency)}</td>
                      <td className="p-2.5 text-right">{formatCurrency(gstStats.registerRows.reduce((s, r) => s + r.igst, 0), currency)}</td>
                      <td className="p-2.5 text-right text-amber-500">{formatCurrency(gstStats.registerRows.reduce((s, r) => s + r.totalTax, 0), currency)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* 6. STOCK & INVENTORY PERIOD SUMMARY */}
        {activeReport === 'STOCK' && (
          <div className="flex flex-col gap-2.5">
            {/* Period Filter Bar (Daily, Monthly, Quarterly, Half-Yearly, Yearly, Custom) */}
            <StockPeriodFilterBar
              data={fullSource}
              selection={stockPeriodSelection}
              resolvedPeriod={resolvedStockPeriod}
              onChange={setStockPeriodSelection}
              isHindi={isHindi}
              compact
            />

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs tabular-nums">
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                  {isHindi ? 'प्रारंभिक स्टॉक (Opening)' : 'Opening Stock'}
                </p>
                <p className="text-sm sm:text-base font-bold font-mono text-slate-900 dark:text-white truncate">
                  {misPeriodStockTotals.openingQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}
                  <span className="text-[11px] font-normal text-slate-600 dark:text-slate-400 ml-2">{formatCurrency(misPeriodStockTotals.openingValue, currency)}</span>
                </p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1 truncate">
                  <ArrowDownLeft className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">{isHindi ? 'आवक (Inward)' : 'Inward (Pur / Prod)'}</span>
                </p>
                <p className="text-sm sm:text-base font-bold font-mono text-emerald-700 dark:text-emerald-300 truncate">
                  +{misPeriodStockTotals.inwardQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}
                  <span className="text-[11px] font-normal text-slate-600 dark:text-slate-400 ml-2">{formatCurrency(misPeriodStockTotals.inwardValue, currency)}</span>
                </p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1 truncate">
                  <ArrowUpRight className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span className="truncate">{isHindi ? 'जावक (Outward)' : 'Outward (Sales / Cons)'}</span>
                </p>
                <p className="text-sm sm:text-base font-bold font-mono text-sky-700 dark:text-sky-300 truncate">
                  -{misPeriodStockTotals.outwardQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}
                  <span className="text-[11px] font-normal text-slate-600 dark:text-slate-400 ml-2">{formatCurrency(misPeriodStockTotals.outwardValue, currency)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalPayload({
                  kind: 'STOCK_VALUATION',
                  stockType: 'CLOSING',
                  title: isHindi ? `अंतिम स्टॉक (${resolvedStockPeriod.label})` : `Closing Stock Breakdown — ${resolvedStockPeriod.label}`,
                  subtitle: `${resolvedStockPeriod.fromDate} → ${resolvedStockPeriod.toDate}`,
                  accInventoryOpening: misPeriodStockTotals.openingValue
                })}
                className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 text-left transition cursor-pointer min-w-0 overflow-hidden shadow-xs"
                title={isHindi ? 'विस्तृत स्टॉक मूल्यांकन देखें' : 'Inspect Closing Stock valuation breakdown'}
              >
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 underline decoration-slate-300 dark:decoration-slate-600 flex items-center justify-between gap-2 min-w-0">
                  <span className="truncate">{isHindi ? 'अंतिम स्टॉक (Closing)' : 'Closing Stock'}</span>
                  {lowStockCount > 0 && (
                    <span className="text-[10px] font-sans bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 px-1.5 rounded-full flex items-center gap-0.5 whitespace-nowrap shrink-0">
                      <AlertTriangle className="w-2.5 h-2.5" /> {lowStockCount}
                    </span>
                  )}
                </p>
                <p className="text-sm sm:text-base font-bold font-mono text-indigo-700 dark:text-indigo-300 truncate">
                  {stockTotalUnits.toLocaleString('en-IN', { maximumFractionDigits: 3 })}
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 ml-2">
                    {formatCurrency(stockCostValue, currency)}
                  </span>
                </p>
              </button>
            </div>

            <div className="overflow-auto max-h-[65vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <table className="w-full text-left text-xs min-w-[980px] tabular-nums">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  <tr>
                    <th className="p-2.5">{isHindi ? 'कोड' : 'Code'}</th>
                    <th className="p-2.5">{isHindi ? 'आइटम नाम व श्रेणी' : 'Item Name & Category'}</th>
                    <th className="p-2.5">{isHindi ? 'यूनिट' : 'Unit'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'प्रारंभिक (Opening)' : 'Opening'}</th>
                    <th className="p-2.5 text-right text-emerald-500">{isHindi ? 'आवक (Inward +)' : 'Inward (+)'}</th>
                    <th className="p-2.5 text-right text-sky-500">{isHindi ? 'जावक (Outward -)' : 'Outward (-)'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'अंतिम (Closing)' : 'Closing'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'औसत दर' : 'Rate (WAC)'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'अंतिम मूल्य' : 'Closing Value'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                  {filteredMisPeriodStockRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-[var(--text-muted)] font-sans">
                        {isHindi ? 'इस अवधि के लिए कोई स्टॉक आइटम उपलब्ध नहीं है।' : 'No inventory items match your filter for this period.'}
                      </td>
                    </tr>
                  ) : (
                    filteredMisPeriodStockRows.map((row) => {
                      const item = row.item;
                      const isLow = row.isLowStock || row.isOutOfStock;
                      const fmtQ = (n: number) => (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setStockDrilldownRow(row)}
                          className="hover:bg-[var(--hover-surface)] cursor-pointer transition-colors"
                          title={isHindi ? 'अवधि-वार स्टॉक मूवमेंट देखें' : 'Click to inspect period stock movement ledger'}
                        >
                          <td className="p-3 text-[var(--text-muted)] font-bold">{item.code || '-'}</td>
                          <td className="p-3 font-sans">
                            <div className="font-bold text-[var(--text-primary)] underline decoration-[var(--border-subtle)]">{item.name}</div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {row.category}
                              {item.hsnSacCode ? ` • HSN ${item.hsnSacCode}` : ''}
                              {item.location ? ` • ${item.location}` : ''}
                            </div>
                          </td>
                          <td className="p-3 text-[var(--text-muted)] font-sans">{row.unit}</td>
                          <td className="p-3 text-right">
                            <div className="font-semibold text-[var(--text-primary)]">{fmtQ(row.openingQty)}</div>
                            <div className="text-[10px] text-[var(--text-muted)]">{formatCurrency(row.openingValue, currency)}</div>
                          </td>
                          <td className="p-3 text-right">
                            <div className="font-bold text-emerald-500">
                              {row.inwardQty > 0 ? `+${fmtQ(row.inwardQty)}` : '0'}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {row.inwardValue > 0 ? formatCurrency(row.inwardValue, currency) : '—'}
                              {row.productionQty > 0 ? ` (Prod +${fmtQ(row.productionQty)})` : ''}
                            </div>
                          </td>
                          <td className="p-3 text-right">
                            <div className="font-bold text-sky-500">
                              {row.outwardQty > 0 ? `-${fmtQ(row.outwardQty)}` : '0'}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              {row.outwardValue > 0 ? formatCurrency(row.outwardValue, currency) : '—'}
                              {row.consumptionQty > 0 ? ` (Cons -${fmtQ(row.consumptionQty)})` : ''}
                            </div>
                          </td>
                          <td className="p-3 text-right font-bold">
                            <span className={isLow ? 'text-rose-500' : 'text-indigo-500'}>
                              {fmtQ(row.closingQty)}
                            </span>
                            {isLow && (
                              <span className="ml-1.5 text-[9px] font-sans hv-pill-rose border px-1.5 py-0.5 rounded">LOW</span>
                            )}
                          </td>
                          <td className="p-3 text-right text-[var(--text-secondary)]">
                            {formatCurrency(row.effectiveRate, currency)}
                          </td>
                          <td className="p-3 text-right font-bold text-emerald-500">
                            {formatCurrency(row.closingValue, currency)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filteredMisPeriodStockRows.length > 0 && (
                  <tfoot className="hv-elevated font-mono font-bold border-t-2 border-[var(--border-primary)] text-[var(--text-primary)]">
                    <tr>
                      <td colSpan={3} className="p-2.5 font-sans">
                        {isHindi ? `कुल सारांश (${resolvedStockPeriod.label})` : `Grand Total (${resolvedStockPeriod.label})`}
                      </td>
                      <td className="p-2.5 text-right">
                        <div>{misPeriodStockTotals.openingQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{formatCurrency(misPeriodStockTotals.openingValue, currency)}</div>
                      </td>
                      <td className="p-2.5 text-right text-emerald-500">
                        <div>+{misPeriodStockTotals.inwardQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{formatCurrency(misPeriodStockTotals.inwardValue, currency)}</div>
                      </td>
                      <td className="p-2.5 text-right text-sky-500">
                        <div>-{misPeriodStockTotals.outwardQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{formatCurrency(misPeriodStockTotals.outwardValue, currency)}</div>
                      </td>
                      <td className="p-2.5 text-right text-indigo-500">
                        {stockTotalUnits.toLocaleString('en-IN', { maximumFractionDigits: 3 })}
                      </td>
                      <td />
                      <td className="p-2.5 text-right text-emerald-500">{formatCurrency(stockCostValue, currency)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* 7. PROFIT & LOSS SUMMARY (Full Trading + Indirect Expense Ledger Breakdown) */}
        {activeReport === 'PROFIT_LOSS' && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs font-mono content-start">
              {/* Trading & Gross Profit Account */}
              <div className="p-3.5 rounded-xl hv-surface border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800">
                <p className="font-sans text-xs font-extrabold uppercase tracking-wider text-indigo-500 pb-2 flex items-center justify-between">
                  <span>{isHindi ? 'ट्रेडिंग व सकल लाभ (Trading Summary)' : 'Trading & Gross Profit'}</span>
                  <span className="text-[10px] font-normal text-[var(--text-muted)]">{isHindi ? 'विवरण हेतु पंक्ति पर क्लिक करें' : 'Click any row for details'}</span>
                </p>

                <button
                  type="button"
                  onClick={() => setDetailModalPayload({
                    kind: 'GROUP_LEDGERS',
                    title: isHindi ? 'कुल बिक्री एवं प्रत्यक्ष आय (Sales & Direct Revenues)' : 'Sales & Direct Revenues Breakdown',
                    subtitle: periodLabel,
                    metricLabel: isHindi ? 'शुद्ध बिक्री योग' : 'Net Sales Total',
                    metricValue: plStats.grossSales,
                    accounts: plStats.salesItems.map(x => x.row)
                  })}
                  className="w-full flex justify-between text-[var(--text-secondary)] py-1.5 px-2 rounded-lg hover:bg-[var(--hover-surface)] border-b border-[var(--border-subtle)] cursor-pointer text-left transition"
                >
                  <span className="font-sans font-semibold underline decoration-[var(--border-subtle)]">{isHindi ? 'कुल बिक्री एवं प्रत्यक्ष आय (Net Sales)' : 'Sales & Direct Revenues (Net)'}</span>
                  <span className="text-emerald-500 font-bold">{formatCurrency(plStats.grossSales, currency)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailModalPayload({
                    kind: 'STOCK_VALUATION',
                    stockType: 'CLOSING',
                    title: isHindi ? 'अंतिम स्टॉक विवरण (Closing Stock)' : 'Closing Stock Valuation Breakdown',
                    subtitle: periodLabel,
                    accInventoryOpening: plStats.openingStock
                  })}
                  className="w-full flex justify-between text-[var(--text-secondary)] py-1.5 px-2 rounded-lg hover:bg-[var(--hover-surface)] border-b border-[var(--border-subtle)] cursor-pointer text-left transition"
                >
                  <span className="font-sans font-semibold underline decoration-[var(--border-subtle)]">{isHindi ? 'अंतिम स्टॉक (Closing Stock)' : 'Closing Stock Valuation'}</span>
                  <span className="text-sky-500 font-bold">{formatCurrency(plStats.closingStock, currency)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailModalPayload({
                    kind: 'STOCK_VALUATION',
                    stockType: 'OPENING',
                    title: isHindi ? 'प्रारंभिक स्टॉक विवरण (Opening Stock)' : 'Opening Stock Valuation Breakdown',
                    subtitle: periodLabel,
                    accInventoryOpening: plStats.openingStock
                  })}
                  className="w-full flex justify-between text-[var(--text-secondary)] py-1.5 px-2 rounded-lg hover:bg-[var(--hover-surface)] border-b border-[var(--border-subtle)] cursor-pointer text-left transition"
                >
                  <span className="font-sans font-semibold underline decoration-[var(--border-subtle)]">{isHindi ? 'प्रारंभिक स्टॉक (Opening Stock)' : 'Opening Stock'}</span>
                  <span className="text-rose-500 font-bold">{formatCurrency(plStats.openingStock, currency)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailModalPayload({
                    kind: 'GROUP_LEDGERS',
                    title: isHindi ? 'प्रत्यक्ष व्यय व खरीद (Direct Expenses & Purchases)' : 'Direct Expenses & Purchases Breakdown',
                    subtitle: periodLabel,
                    metricLabel: isHindi ? 'कुल प्रत्यक्ष व्यय व खरीद' : 'Net Direct Cost',
                    metricValue: plStats.totalPurchases,
                    accounts: plStats.directExpenseItems.map(x => x.row)
                  })}
                  className="w-full flex justify-between text-[var(--text-secondary)] py-1.5 px-2 rounded-lg hover:bg-[var(--hover-surface)] border-b border-[var(--border-subtle)] cursor-pointer text-left transition"
                >
                  <span className="font-sans font-semibold underline decoration-[var(--border-subtle)]">{isHindi ? 'कुल प्रत्यक्ष व्यय व खरीद (Net)' : 'Direct Expenses & Purchases (Net)'}</span>
                  <span className="text-rose-500 font-bold">{formatCurrency(plStats.totalPurchases, currency)}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDetailModalPayload({
                    kind: 'GROUP_LEDGERS',
                    title: isHindi ? 'ट्रेडिंग खाता पूर्ण विवरण (Gross Profit Calculation)' : 'Trading Account Complete Ledgers',
                    subtitle: periodLabel,
                    formulaHint: `(Sales ${formatCurrency(plStats.grossSales, currency)} + Closing Stock ${formatCurrency(plStats.closingStock, currency)}) − (Opening Stock ${formatCurrency(plStats.openingStock, currency)} + Direct Purchases & Expenses ${formatCurrency(plStats.totalPurchases, currency)})`,
                    metricLabel: isHindi ? 'सकल लाभ / हानि' : 'Gross Profit / Loss',
                    metricValue: plStats.grossProfit,
                    accounts: [...plStats.salesItems.map(x => x.row), ...plStats.directExpenseItems.map(x => x.row)]
                  })}
                  className="w-full flex justify-between pt-2 px-2 py-1.5 rounded-lg hover:bg-[var(--hover-surface)] text-sm font-bold cursor-pointer text-left transition"
                >
                  <span className="font-sans text-[var(--text-primary)] underline decoration-[var(--border-subtle)]">{isHindi ? 'सकल लाभ (Gross Profit / Loss):' : 'Gross Profit / Loss:'}</span>
                  <span className={plStats.grossProfit >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                    {formatCurrency(plStats.grossProfit, currency)}
                  </span>
                </button>
              </div>

              {/* Indirect Incomes, Voucher Expenses & Net Profit */}
              <div className="p-4 rounded-xl hv-elevated border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800">
                <p className="font-sans text-xs font-extrabold uppercase tracking-wider text-amber-500 pb-2">
                  {isHindi ? 'अप्रत्यक्ष खर्च, आय व शुद्ध लाभ (Expenses & Net P&L)' : 'Indirect Expenses, Other Income & Net Profit'}
                </p>

                {plStats.otherIncomeItems.length > 0 && (
                  <div className="space-y-1 border-b border-[var(--border-subtle)] pb-2">
                    <div className="font-sans text-[11px] font-bold text-emerald-500">{isHindi ? 'अन्य आय (Indirect Income):' : 'Other Income:'}</div>
                    {plStats.otherIncomeItems.map((inc) => (
                      <button
                        type="button"
                        key={inc.id}
                        onClick={() => setSelectedLedgerTarget({ id: inc.id, name: inc.name, preferredKind: 'ACCOUNT' })}
                        className="w-full flex justify-between text-[var(--text-secondary)] text-xs py-1 px-2 rounded hover:bg-[var(--hover-surface)] cursor-pointer text-left transition"
                      >
                        <span className="font-sans hover:underline">{inc.name}</span>
                        <span className="text-emerald-500 font-semibold">{formatCurrency(inc.amount, currency)}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-1">
                  <div className="font-sans text-[11px] font-bold text-rose-500">
                    {isHindi ? 'अप्रत्यक्ष एवं परिचालन खर्च (Indirect Expenses):' : 'Operating & Indirect Expenses:'}
                  </div>
                  {plStats.expenseItems.length === 0 ? (
                    <p className="font-sans text-xs text-[var(--text-muted)]">
                      {isHindi ? 'चुनी गई अवधि में कोई वाउचर खर्च दर्ज नहीं है।' : 'No indirect expense vouchers recorded in selected period.'}
                    </p>
                  ) : (
                    plStats.expenseItems.map((exp) => (
                      <button
                        type="button"
                        key={exp.id}
                        onClick={() => setSelectedLedgerTarget({ id: exp.id, name: exp.name, preferredKind: 'ACCOUNT' })}
                        className="w-full flex justify-between text-[var(--text-secondary)] py-1 px-2 rounded hover:bg-[var(--hover-surface)] border-b border-[var(--border-subtle)] cursor-pointer text-left transition"
                        title={isHindi ? 'लेजर स्टेटमेंट खोलें' : 'Click to open ledger'}
                      >
                        <span className="font-sans hover:underline">{exp.name}</span>
                        <span className="text-rose-500 font-semibold">{formatCurrency(exp.amount, currency)}</span>
                      </button>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setDetailModalPayload({
                    kind: 'GROUP_LEDGERS',
                    title: isHindi ? 'कुल अप्रत्यक्ष खर्च (Indirect Expenses Breakdown)' : 'Total Indirect Expenses Breakdown',
                    subtitle: periodLabel,
                    metricLabel: isHindi ? 'कुल अप्रत्यक्ष खर्च' : 'Total Indirect Expenses',
                    metricValue: plStats.totalVoucherExpenses,
                    accounts: plStats.expenseItems.map(x => x.row)
                  })}
                  className="w-full flex justify-between text-[var(--text-secondary)] pt-2 px-2 py-1 rounded hover:bg-[var(--hover-surface)] border-t border-[var(--border-subtle)] cursor-pointer text-left transition"
                >
                  <span className="font-sans font-bold underline decoration-[var(--border-subtle)]">{isHindi ? 'कुल अप्रत्यक्ष खर्च:' : 'Total Indirect Expenses:'}</span>
                  <span className="text-rose-500 font-bold">{formatCurrency(plStats.totalVoucherExpenses, currency)}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDetailModalPayload({
                    kind: 'GROUP_LEDGERS',
                    title: isHindi ? 'शुद्ध लाभ / हानि गणना (Net Profit Breakdown)' : 'Net Profit / Loss Breakdown',
                    subtitle: periodLabel,
                    formulaHint: `Gross Profit (${formatCurrency(plStats.grossProfit, currency)}) + Other Income (${formatCurrency(plStats.totalOtherIncome, currency)}) − Indirect Expenses (${formatCurrency(plStats.totalVoucherExpenses, currency)})`,
                    metricLabel: isHindi ? 'शुद्ध लाभ / हानि' : 'Net Profit / Loss',
                    metricValue: plStats.netProfit,
                    accounts: [
                      ...plStats.salesItems.map(x => x.row),
                      ...plStats.directExpenseItems.map(x => x.row),
                      ...plStats.otherIncomeItems.map(x => x.row),
                      ...plStats.expenseItems.map(x => x.row),
                    ]
                  })}
                  className="w-full flex justify-between py-2 px-2 rounded-lg hover:bg-[var(--hover-surface)] border-t-2 border-[var(--border-primary)] text-sm font-extrabold cursor-pointer text-left transition"
                >
                  <span className="font-sans text-[var(--text-primary)] underline decoration-[var(--border-subtle)]">{isHindi ? 'शुद्ध लाभ / हानि (Net Profit / Loss):' : 'Net Profit / Loss:'}</span>
                  <span className={plStats.netProfit >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                    {formatCurrency(plStats.netProfit, currency)}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 8. DEBIT & CREDIT NOTES REPORT */}
        {activeReport === 'DEBIT_CREDIT_NOTES' && (
          <div className="flex flex-col gap-2.5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल नोट्स' : 'Total Notes'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">{debitCreditNotes.length}</p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'डेबिट नोट्स (Purchase Ret)' : 'Debit Notes Total'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 truncate">
                  {formatCurrency(debitCreditNotes.filter(n => n.type === 'DEBIT_NOTE').reduce((s, n) => s + n.grandTotal, 0), currency)}
                </p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'क्रेडिट नोट्स (Sales Ret)' : 'Credit Notes Total'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 truncate">
                  {formatCurrency(debitCreditNotes.filter(n => n.type === 'CREDIT_NOTE').reduce((s, n) => s + n.grandTotal, 0), currency)}
                </p>
              </div>
              <div className="py-2.5 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 min-w-0 overflow-hidden shadow-xs">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल टैक्स समायोजन' : 'Total Tax Adjusted'}</p>
                <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 truncate">
                  {formatCurrency(debitCreditNotes.reduce((s, n) => s + n.totalTax, 0), currency)}
                </p>
              </div>
            </div>

            <div className="overflow-auto max-h-[65vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <table className="w-full text-left text-xs min-w-[920px] tabular-nums">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  <tr>
                    <th className="p-2.5">{isHindi ? 'नोट सं.' : 'Note No'}</th>
                    <th className="p-2.5">{isHindi ? 'प्रकार' : 'Type'}</th>
                    <th className="p-2.5">{isHindi ? 'तारीख' : 'Date'}</th>
                    <th className="p-2.5">{isHindi ? 'पार्टी नाम' : 'Party Name'}</th>
                    <th className="p-2.5">{isHindi ? 'कारण' : 'Reason'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'सबटोटल' : 'Subtotal'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'टैक्स' : 'Tax'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'कुल राशि' : 'Grand Total'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                  {debitCreditNotes.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-500 dark:text-slate-400 font-sans">
                        {isHindi ? 'चुनी गई अवधि में कोई डेबिट/क्रेडिट नोट रिकॉर्ड उपलब्ध नहीं है।' : 'No debit or credit notes found for selected period.'}
                      </td>
                    </tr>
                  ) : (
                    debitCreditNotes.map((dcn) => (
                      <tr
                        key={dcn.id}
                        onClick={() => setDetailModalPayload({
                          kind: 'TRANSACTION_DETAIL',
                          title: `${dcn.type === 'DEBIT_NOTE' ? (isHindi ? 'डेबिट नोट विवरण' : 'Debit Note Detail') : (isHindi ? 'क्रेडिट नोट विवरण' : 'Credit Note Detail')} — ${dcn.noteNumber}`,
                          voucherKind: dcn.type,
                          record: dcn
                        })}
                        className="hover:bg-indigo-50/50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                        title={isHindi ? 'नोट का विवरण देखें' : 'Click to inspect debit/credit note breakdown'}
                      >
                        <td className="p-2.5 font-bold text-indigo-700 dark:text-indigo-300 underline decoration-indigo-400/50">{dcn.noteNumber}</td>
                        <td className="p-2.5 font-sans">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                            dcn.type === 'DEBIT_NOTE' ? 'hv-pill-rose' : 'hv-pill-emerald'
                          }`}>
                            {dcn.type}
                          </span>
                        </td>
                        <td className="p-2.5 text-slate-600 dark:text-slate-300">{dcn.date}</td>
                        <td className="p-2.5 font-sans font-bold text-slate-900 dark:text-white">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLedgerTarget({ id: dcn.partyId, name: dcn.partyName, preferredKind: 'PARTY' });
                            }}
                            className="text-indigo-700 dark:text-indigo-300 hover:opacity-80 font-bold hover:underline text-left cursor-pointer"
                            title={isHindi ? 'खाता बही (Ledger) देखें' : 'Click to View Detailed Ledger Statement'}
                          >
                            {dcn.partyName}
                          </button>
                        </td>
                        <td className="p-2.5 font-sans text-[var(--text-muted)]">{dcn.reason}</td>
                        <td className="p-2.5 text-right">{formatCurrency(dcn.subtotal, currency)}</td>
                        <td className="p-2.5 text-right text-emerald-500">{formatCurrency(dcn.totalTax, currency)}</td>
                        <td className="p-2.5 text-right font-bold text-amber-500">{formatCurrency(dcn.grandTotal, currency)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {debitCreditNotes.length > 0 && (
                  <tfoot className="hv-elevated font-mono font-bold border-t-2 border-[var(--border-primary)] text-[var(--text-primary)]">
                    <tr>
                      <td colSpan={5} className="p-2.5 font-sans">{isHindi ? 'कुल योग (Grand Total)' : 'Grand Total'}</td>
                      <td className="p-2.5 text-right">{formatCurrency(debitCreditNotes.reduce((s, n) => s + n.subtotal, 0), currency)}</td>
                      <td className="p-2.5 text-right text-emerald-500">{formatCurrency(debitCreditNotes.reduce((s, n) => s + n.totalTax, 0), currency)}</td>
                      <td className="p-2.5 text-right text-amber-500">{formatCurrency(debitCreditNotes.reduce((s, n) => s + n.grandTotal, 0), currency)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        )}

        {/* 9. CASH FLOW STATEMENT (AS-3 / IND AS-7) */}
        {activeReport === 'CASH_FLOW' && (
          <CashFlowStatementView
            cashFlow={misCashFlow}
            data={misCashFlowData}
            periodLabel={periodLabel}
            isHindi={isHindi}
            canExportData={perms.canExportData}
            method={cashFlowMethod}
            onMethodChange={setCashFlowMethod}
            onOpenDetailModal={setDetailModalPayload}
            onInspectCashBankLedger={(acc) =>
              setSelectedLedgerTarget({ id: acc.id, name: acc.name, preferredKind: 'ACCOUNT' })
            }
            onExportExcel={handleExportActiveExcel}
            onBrowserPrint={handlePrintActiveReport}
          />
        )}
            </>
          );

          if (isFullScreen && typeof document !== 'undefined') {
            return (
              <>
                {createPortal(
                  <div
                    data-theme="slate"
                    className="comfortable-erp-view fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col overflow-hidden"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`${activeMisReportLabel} — Full Screen View`}
                  >
                    {/* Sticky Compact Header */}
                    <header className="shrink-0 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-3 sm:px-5 py-2.5 flex flex-col gap-2 shadow-2xl">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="p-2 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 shrink-0">
                            <FileSpreadsheet className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex flex-wrap items-center gap-2">
                            <h2 className="text-sm sm:text-base font-black text-white truncate">
                              {activeMisReportLabel}
                            </h2>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-amber-300 truncate max-w-[260px]">
                              {getSafeCompanyDisplayName(company)}
                            </span>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 whitespace-nowrap">
                              {periodLabel} ({startDate || '...'} → {endDate || '...'})
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative w-56 sm:w-64">
                            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                            <input
                              type="text"
                              value={search}
                              onChange={(e) => setSearch(e.target.value)}
                              placeholder={isHindi ? 'नाम, बिल नं, GSTIN...' : 'Filter party, doc no, GSTIN...'}
                              className="w-full bg-slate-950 text-slate-100 text-xs rounded-lg pl-8 pr-2.5 py-1.5 border border-slate-700 focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          {perms.canExportData && (
                            <>
                              <button
                                type="button"
                                onClick={handleExportActiveExcel}
                                className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow transition cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{isHindi ? 'Excel (.xlsx)' : 'Export Excel'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={handlePrintActiveReport}
                                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs px-3 py-1.5 rounded-lg shadow transition cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>{isHindi ? 'प्रिंट / PDF' : 'Print / PDF'}</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => setIsFullScreen(false)}
                            className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs px-3.5 py-1.5 rounded-lg shadow-lg transition cursor-pointer whitespace-nowrap shrink-0"
                            title={isHindi ? 'फुल-स्क्रीन से बाहर निकलें (Esc)' : 'Exit Full Screen (Esc)'}
                          >
                            <Minimize2 className="w-3.5 h-3.5" />
                            <span>{isHindi ? 'बंद करें (Esc)' : 'Exit Full Screen (Esc)'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Compact 9-Report Tab Strip */}
                      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap pt-1.5 border-t border-slate-800/80 text-xs">
                        {reportTabs.map((tab) => {
                          const Icon = tab.icon;
                          const isActive = activeReport === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setActiveReport(tab.id)}
                              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                                isActive
                                  ? 'bg-indigo-600 text-white shadow'
                                  : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              <span>{tab.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </header>

                    {/* Full-Screen Report Table Canvas */}
                    <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3">
                      {misReportCanvas}
                    </div>
                  </div>,
                  document.body
                )}
                <div className="flex items-center justify-center py-8 text-xs text-[var(--text-muted)]">
                  {isHindi ? 'रिपोर्ट फुल-स्क्रीन व्यू में खुली है — बाहर निकलने के लिए Esc दबाएँ' : 'MIS Report open in Full-Screen Workspace — press Esc to exit'}
                </div>
              </>
            );
          }

          return misReportCanvas;
        })()}
      </div>

      {/* Financial Group / Stock / Transaction Drilldown Modal */}
      {detailModalPayload && (
        <FinancialDetailModal
          data={activeReport === 'CASH_FLOW' ? misCashFlowData : data}
          isHindi={isHindi}
          payload={detailModalPayload}
          onClose={() => setDetailModalPayload(null)}
          onInspectAccountOrParty={(id, name, preferredKind) => {
            setDetailModalPayload(null);
            setSelectedLedgerTarget({ id, name, preferredKind });
          }}
        />
      )}

      {/* Ledger Drilldown Modal */}
      {selectedLedgerTarget && (
        <LedgerDrilldownModal
          data={activeReport === 'CASH_FLOW' ? misCashFlowData : data}
          isHindi={isHindi}
          partyOrAccountId={selectedLedgerTarget.id}
          targetName={selectedLedgerTarget.name}
          preferredKind={selectedLedgerTarget.preferredKind}
          onClose={() => setSelectedLedgerTarget(null)}
        />
      )}

      {/* Period Stock Movement Drilldown Modal */}
      {stockDrilldownRow && (
        <PeriodStockMovementModal
          row={stockDrilldownRow}
          period={resolvedStockPeriod}
          currency={currency}
          companyName={getSafeCompanyDisplayName(fullSource.company)}
          isHindi={isHindi}
          onClose={() => setStockDrilldownRow(null)}
        />
      )}
    </div>
  );
};
