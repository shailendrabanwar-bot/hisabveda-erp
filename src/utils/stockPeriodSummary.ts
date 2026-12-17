import { AppData, ItemMaster } from '../types';
import {
  ALL_FINANCIAL_YEARS,
  filterAppDataByDateRange,
  getCurrentFinancialYearStart,
  normalizeDateISO,
} from './fiscalYear';
import {
  calculateInventoryValuationReport,
  CategoryValuationSummary,
  isServiceInventoryItem,
  ValuationMethod,
} from './inventoryValuation';

export type StockPeriodGranularity =
  | 'DAILY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'HALF_YEARLY'
  | 'YEARLY'
  | 'CUSTOM';

export interface StockPeriodSelection {
  granularity: StockPeriodGranularity;
  periodKey: string;
  customFrom?: string;
  customTo?: string;
}

export interface ResolvedStockPeriod {
  granularity: StockPeriodGranularity;
  periodKey: string;
  fromDate: string;
  toDate: string;
  label: string;
}

export interface StockPeriodOption {
  key: string;
  label: string;
  fromDate: string;
  toDate: string;
  txCount: number;
}

export type PeriodMovementType =
  | 'OPENING'
  | 'PURCHASE'
  | 'PRODUCTION'
  | 'SALES_RETURN'
  | 'SALE'
  | 'CHALLAN'
  | 'CONSUMPTION'
  | 'PURCHASE_RETURN'
  | 'ADJUSTMENT';

export interface PeriodStockMovementEntry {
  id: string;
  date: string;
  type: PeriodMovementType;
  refNumber: string;
  partyName: string;
  inflow: number;
  outflow: number;
  rate: number;
  value: number;
  docAmount: number;
  runningBalance: number;
  notes?: string;
}

export interface PeriodStockItemRow {
  item: ItemMaster;
  category: string;
  unit: string;
  reorderPoint: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
  openingQty: number;
  openingValue: number;
  inwardQty: number;
  inwardValue: number;
  purchaseQty: number;
  purchaseValue: number;
  productionQty: number;
  salesReturnQty: number;
  otherInwardQty: number;
  outwardQty: number;
  outwardValue: number;
  salesQty: number;
  consumptionQty: number;
  purchaseReturnQty: number;
  otherOutwardQty: number;
  closingQty: number;
  closingValue: number;
  effectiveRate: number;
  costRate: number;
  salesRate: number;
  salesValuationAmount: number;
  profitMarginPercent: number;
  movements: PeriodStockMovementEntry[];
}

export interface PeriodStockSummaryReport {
  period: ResolvedStockPeriod;
  method: ValuationMethod;
  items: PeriodStockItemRow[];
  categories: CategoryValuationSummary[];
  totals: {
    itemCount: number;
    openingQty: number;
    openingValue: number;
    inwardQty: number;
    inwardValue: number;
    purchaseQty: number;
    productionQty: number;
    outwardQty: number;
    outwardValue: number;
    salesQty: number;
    consumptionQty: number;
    closingQty: number;
    closingValue: number;
    salesValuationAmount: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
}

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n: number): number => Math.round((Number(n) || 0) * 1000) / 1000;
const normName = (s?: string): string => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function lastDayOfMonthIso(year: number, month1to12: number): string {
  const lastDay = new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
  return `${year}-${String(month1to12).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

function getFyStartYearForDate(dateIso: string): number {
  const yr = parseInt(dateIso.slice(0, 4), 10) || new Date().getFullYear();
  const mo = parseInt(dateIso.slice(5, 7), 10) || 4;
  return mo >= 4 ? yr : yr - 1;
}

function getFallbackRefDateIso(fyStart?: string, refDate?: Date): string {
  const now = refDate || new Date();
  const todayIso = now.toISOString().slice(0, 10);
  if (!fyStart || fyStart === ALL_FINANCIAL_YEARS || !/^\d{4}-\d{2}-\d{2}$/.test(fyStart)) {
    return todayIso;
  }
  const fyYr = parseInt(fyStart.slice(0, 4), 10);
  const fyEnd = `${fyYr + 1}-03-31`;
  if (todayIso >= fyStart && todayIso <= fyEnd) return todayIso;
  return fyStart;
}

export function getPeriodKeyForDate(
  dateIso: string,
  granularity: StockPeriodGranularity
): string {
  const norm = normalizeDateISO(dateIso) || new Date().toISOString().slice(0, 10);
  if (granularity === 'DAILY') return norm;
  if (granularity === 'MONTHLY') return norm.slice(0, 7);
  const fyYr = getFyStartYearForDate(norm);
  const mo = parseInt(norm.slice(5, 7), 10);
  if (granularity === 'QUARTERLY') {
    const q = mo >= 4 && mo <= 6 ? 1 : mo >= 7 && mo <= 9 ? 2 : mo >= 10 && mo <= 12 ? 3 : 4;
    return `${fyYr}-Q${q}`;
  }
  if (granularity === 'HALF_YEARLY') {
    const h = mo >= 4 && mo <= 9 ? 1 : 2;
    return `${fyYr}-H${h}`;
  }
  return `FY${fyYr}-${String(fyYr + 1).slice(-2)}`;
}

export function getDefaultStockPeriodSelection(
  granularity: StockPeriodGranularity = 'MONTHLY',
  fyStart?: string,
  refDate?: Date
): StockPeriodSelection {
  const anchorIso = getFallbackRefDateIso(fyStart, refDate);
  if (granularity === 'CUSTOM') {
    const fyYr = getFyStartYearForDate(anchorIso);
    return {
      granularity: 'CUSTOM',
      periodKey: '',
      customFrom: `${fyYr}-04-01`,
      customTo: `${fyYr + 1}-03-31`,
    };
  }
  return {
    granularity,
    periodKey: getPeriodKeyForDate(anchorIso, granularity),
  };
}

export function resolveStockPeriod(
  selection: StockPeriodSelection,
  fyStart?: string,
  refDate?: Date
): ResolvedStockPeriod {
  const { granularity, periodKey } = selection;
  const fallbackAnchor = getFallbackRefDateIso(fyStart, refDate);

  if (granularity === 'CUSTOM') {
    let fromDate = normalizeDateISO(selection.customFrom) || `${getFyStartYearForDate(fallbackAnchor)}-04-01`;
    let toDate = normalizeDateISO(selection.customTo) || fallbackAnchor;
    if (fromDate > toDate) {
      [fromDate, toDate] = [toDate, fromDate];
    }
    return {
      granularity: 'CUSTOM',
      periodKey: `${fromDate}:${toDate}`,
      fromDate,
      toDate,
      label: `${fromDate} → ${toDate}`,
    };
  }

  if (granularity === 'DAILY') {
    const day = normalizeDateISO(periodKey) || fallbackAnchor;
    const yr = day.slice(0, 4);
    const moIdx = (parseInt(day.slice(5, 7), 10) || 1) - 1;
    const dd = day.slice(8, 10);
    return {
      granularity: 'DAILY',
      periodKey: day,
      fromDate: day,
      toDate: day,
      label: `${dd} ${SHORT_MONTHS[moIdx] || day.slice(5, 7)} ${yr}`,
    };
  }

  if (granularity === 'MONTHLY') {
    const ymMatch = String(periodKey || '').match(/^(\d{4})-(\d{2})$/);
    const ym = ymMatch ? periodKey : fallbackAnchor.slice(0, 7);
    const yr = parseInt(ym.slice(0, 4), 10);
    const mo = parseInt(ym.slice(5, 7), 10);
    return {
      granularity: 'MONTHLY',
      periodKey: ym,
      fromDate: `${ym}-01`,
      toDate: lastDayOfMonthIso(yr, mo),
      label: `${SHORT_MONTHS[mo - 1] || String(mo)} ${yr}`,
    };
  }

  if (granularity === 'QUARTERLY') {
    const qMatch = String(periodKey || '').match(/^(\d{4})-Q([1-4])$/i);
    const fyYr = qMatch ? parseInt(qMatch[1], 10) : getFyStartYearForDate(fallbackAnchor);
    const q = qMatch
      ? (parseInt(qMatch[2], 10) as 1 | 2 | 3 | 4)
      : (() => {
          const mo = parseInt(fallbackAnchor.slice(5, 7), 10);
          return mo >= 4 && mo <= 6 ? 1 : mo >= 7 && mo <= 9 ? 2 : mo >= 10 && mo <= 12 ? 3 : 4;
        })();

    if (q === 1) {
      return {
        granularity: 'QUARTERLY',
        periodKey: `${fyYr}-Q1`,
        fromDate: `${fyYr}-04-01`,
        toDate: `${fyYr}-06-30`,
        label: `Q1 (Apr–Jun ${fyYr})`,
      };
    }
    if (q === 2) {
      return {
        granularity: 'QUARTERLY',
        periodKey: `${fyYr}-Q2`,
        fromDate: `${fyYr}-07-01`,
        toDate: `${fyYr}-09-30`,
        label: `Q2 (Jul–Sep ${fyYr})`,
      };
    }
    if (q === 3) {
      return {
        granularity: 'QUARTERLY',
        periodKey: `${fyYr}-Q3`,
        fromDate: `${fyYr}-10-01`,
        toDate: `${fyYr}-12-31`,
        label: `Q3 (Oct–Dec ${fyYr})`,
      };
    }
    const calYr = fyYr + 1;
    return {
      granularity: 'QUARTERLY',
      periodKey: `${fyYr}-Q4`,
      fromDate: `${calYr}-01-01`,
      toDate: `${calYr}-03-31`,
      label: `Q4 (Jan–Mar ${calYr})`,
    };
  }

  if (granularity === 'HALF_YEARLY') {
    const hMatch = String(periodKey || '').match(/^(\d{4})-H([12])$/i);
    const fyYr = hMatch ? parseInt(hMatch[1], 10) : getFyStartYearForDate(fallbackAnchor);
    const h = hMatch
      ? (parseInt(hMatch[2], 10) as 1 | 2)
      : parseInt(fallbackAnchor.slice(5, 7), 10) >= 4 && parseInt(fallbackAnchor.slice(5, 7), 10) <= 9
        ? 1
        : 2;

    if (h === 1) {
      return {
        granularity: 'HALF_YEARLY',
        periodKey: `${fyYr}-H1`,
        fromDate: `${fyYr}-04-01`,
        toDate: `${fyYr}-09-30`,
        label: `H1 (Apr–Sep ${fyYr})`,
      };
    }
    return {
      granularity: 'HALF_YEARLY',
      periodKey: `${fyYr}-H2`,
      fromDate: `${fyYr}-10-01`,
      toDate: `${fyYr + 1}-03-31`,
      label: `H2 (Oct ${fyYr}–Mar ${fyYr + 1})`,
    };
  }

  // YEARLY
  const fyMatch = String(periodKey || '').match(/^FY\s*(\d{4})/i);
  const fyYr = fyMatch ? parseInt(fyMatch[1], 10) : getFyStartYearForDate(fallbackAnchor);
  const shortNext = String(fyYr + 1).slice(-2);
  return {
    granularity: 'YEARLY',
    periodKey: `FY${fyYr}-${shortNext}`,
    fromDate: `${fyYr}-04-01`,
    toDate: `${fyYr + 1}-03-31`,
    label: `FY ${fyYr}-${shortNext}`,
  };
}

export function switchStockPeriodGranularity(
  current: StockPeriodSelection,
  nextGranularity: StockPeriodGranularity,
  fyStart?: string,
  refDate?: Date
): StockPeriodSelection {
  const resolved = resolveStockPeriod(current, fyStart, refDate);
  const anchor = resolved.toDate || resolved.fromDate || getFallbackRefDateIso(fyStart, refDate);
  if (nextGranularity === 'CUSTOM') {
    return {
      granularity: 'CUSTOM',
      periodKey: `${resolved.fromDate}:${resolved.toDate}`,
      customFrom: resolved.fromDate,
      customTo: resolved.toDate,
    };
  }
  return {
    granularity: nextGranularity,
    periodKey: getPeriodKeyForDate(anchor, nextGranularity),
  };
}

export function getAvailableStockPeriodOptions(
  data: AppData,
  granularity: StockPeriodGranularity,
  refDate: Date = new Date()
): StockPeriodOption[] {
  if (granularity === 'CUSTOM') return [];

  const counts = new Map<string, number>();
  const fySet = new Set<number>();

  const curFyStart = getCurrentFinancialYearStart(refDate);
  const curFyYr = parseInt(curFyStart.slice(0, 4), 10);
  fySet.add(curFyYr);
  fySet.add(curFyYr - 1);

  if (data.company?.financialYearStart && data.company.financialYearStart !== ALL_FINANCIAL_YEARS) {
    const y = parseInt(data.company.financialYearStart.slice(0, 4), 10);
    if (Number.isFinite(y)) fySet.add(y);
  }

  const bumpDate = (rawDate?: string) => {
    const iso = normalizeDateISO(rawDate);
    if (!iso) return;
    fySet.add(getFyStartYearForDate(iso));
    const key = getPeriodKeyForDate(iso, granularity);
    counts.set(key, (counts.get(key) || 0) + 1);
  };

  (data.purchaseInvoices || []).forEach((p) => {
    if (p.status !== 'CANCELLED') bumpDate(p.date);
  });
  (data.invoices || []).forEach((i) => {
    if (i.status !== 'CANCELLED' && !i.skipStockDeduction) bumpDate(i.date);
  });
  (data.debitCreditNotes || []).forEach((n) => bumpDate(n.date));
  (data.stockAdjustments || []).forEach((a) => bumpDate(a.date));
  (data.productionBatches || []).forEach((b) => bumpDate(b.date));

  if (granularity === 'DAILY') {
    const todayIso = refDate.toISOString().slice(0, 10);
    if (!counts.has(todayIso)) counts.set(todayIso, 0);
    return Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, txCount]) => {
        const res = resolveStockPeriod({ granularity: 'DAILY', periodKey: key });
        return {
          key: res.periodKey,
          label: txCount > 0 ? `${res.label} (${txCount} tx)` : `${res.label}`,
          fromDate: res.fromDate,
          toDate: res.toDate,
          txCount,
        };
      });
  }

  const sortedFyYears = Array.from(fySet).sort((a, b) => b - a);
  const options: StockPeriodOption[] = [];

  if (granularity === 'YEARLY') {
    for (const fy of sortedFyYears) {
      const key = `FY${fy}-${String(fy + 1).slice(-2)}`;
      const res = resolveStockPeriod({ granularity: 'YEARLY', periodKey: key });
      const txCount = counts.get(res.periodKey) || 0;
      options.push({
        key: res.periodKey,
        label: txCount > 0 ? `${res.label} (${txCount})` : res.label,
        fromDate: res.fromDate,
        toDate: res.toDate,
        txCount,
      });
    }
    return options;
  }

  if (granularity === 'HALF_YEARLY') {
    for (const fy of sortedFyYears) {
      for (const h of [2, 1] as const) {
        const key = `${fy}-H${h}`;
        const res = resolveStockPeriod({ granularity: 'HALF_YEARLY', periodKey: key });
        const txCount = counts.get(res.periodKey) || 0;
        options.push({
          key: res.periodKey,
          label: txCount > 0 ? `${res.label} (${txCount})` : res.label,
          fromDate: res.fromDate,
          toDate: res.toDate,
          txCount,
        });
      }
    }
    return options;
  }

  if (granularity === 'QUARTERLY') {
    for (const fy of sortedFyYears) {
      for (const q of [4, 3, 2, 1] as const) {
        const key = `${fy}-Q${q}`;
        const res = resolveStockPeriod({ granularity: 'QUARTERLY', periodKey: key });
        const txCount = counts.get(res.periodKey) || 0;
        options.push({
          key: res.periodKey,
          label: txCount > 0 ? `${res.label} (${txCount})` : res.label,
          fromDate: res.fromDate,
          toDate: res.toDate,
          txCount,
        });
      }
    }
    return options;
  }

  // MONTHLY: latest FYs, newest month first within each FY
  for (const fy of sortedFyYears) {
    const monthsOrder: string[] = [
      `${fy + 1}-03`,
      `${fy + 1}-02`,
      `${fy + 1}-01`,
      `${fy}-12`,
      `${fy}-11`,
      `${fy}-10`,
      `${fy}-09`,
      `${fy}-08`,
      `${fy}-07`,
      `${fy}-06`,
      `${fy}-05`,
      `${fy}-04`,
    ];
    for (const ym of monthsOrder) {
      const res = resolveStockPeriod({ granularity: 'MONTHLY', periodKey: ym });
      const txCount = counts.get(res.periodKey) || 0;
      options.push({
        key: res.periodKey,
        label: txCount > 0 ? `${res.label} (${txCount})` : res.label,
        fromDate: res.fromDate,
        toDate: res.toDate,
        txCount,
      });
    }
  }
  return options;
}

interface RawPeriodTx {
  date: string;
  orderRank: number;
  type: PeriodMovementType;
  refNumber: string;
  partyName: string;
  inflow: number;
  outflow: number;
  unitRate: number;
  netCost: number;
  docAmount: number;
  notes?: string;
}

/**
 * Computes strictly period-scoped Opening, Inward (Purchase / Production / Returns),
 * Outward (Sales / Consumption / Returns), and Closing Stock (Qty & Value) plus chronological movements.
 */
export function calculatePeriodStockSummary(
  masterData: AppData,
  period: ResolvedStockPeriod,
  method: ValuationMethod = 'WAC'
): PeriodStockSummaryReport {
  const periodData =
    period.fromDate || period.toDate
      ? filterAppDataByDateRange(masterData, period.fromDate, period.toDate)
      : masterData;

  const valReport = calculateInventoryValuationReport(periodData, method);
  const stockItems = valReport.items.filter((v) => !isServiceInventoryItem(v.item));

  const idSet = new Set<string>();
  const idByName = new Map<string, string>();
  for (const row of stockItems) {
    idSet.add(row.item.id);
    const nk = normName(row.item.name);
    if (nk && !idByName.has(nk)) idByName.set(nk, row.item.id);
  }

  const resolveItemId = (itemId?: string, itemName?: string): string | null => {
    if (itemId && idSet.has(itemId)) return itemId;
    const nk = normName(itemName);
    return nk ? idByName.get(nk) || null : null;
  };

  const txMap = new Map<string, RawPeriodTx[]>();
  const pushTx = (itemId: string | null, tx: RawPeriodTx) => {
    if (!itemId) return;
    let arr = txMap.get(itemId);
    if (!arr) {
      arr = [];
      txMap.set(itemId, arr);
    }
    arr.push(tx);
  };

  // 1. Purchase Bills (Inward)
  for (const bill of periodData.purchaseInvoices || []) {
    if (!bill || bill.status === 'CANCELLED') continue;
    const date = normalizeDateISO(bill.date) || bill.date;
    for (const line of bill.items || []) {
      if (!line) continue;
      const qty = Number(line.quantity || 0);
      if (Math.abs(qty) < 0.0001) continue;
      const targetId = resolveItemId(line.itemId, line.itemName);
      if (!targetId) continue;
      const rate = Number(line.rate || 0);
      const disc = Number(line.discountPercent || 0);
      const netCost =
        Number(line.totalAmount || 0) > 0
          ? Math.max(0, Number(line.totalAmount) - (Number(line.taxAmount) || 0) - (Number(line.cessAmount) || 0))
          : Math.max(0, qty * rate * (1 - disc / 100));
      const docAmt = Number(line.totalAmount || netCost || qty * rate);
      pushTx(targetId, {
        date,
        orderRank: 1,
        type: 'PURCHASE',
        refNumber: bill.billNumber || bill.supplierInvoiceNo || 'PUR',
        partyName: bill.partyName || 'Supplier',
        inflow: qty,
        outflow: 0,
        unitRate: qty > 0 ? netCost / qty : rate,
        netCost,
        docAmount: docAmt,
        notes: `Purchase from ${bill.partyName || 'Supplier'}`,
      });
    }
  }

  // 2. Sales Invoices & Delivery Challans (Outward)
  for (const inv of periodData.invoices || []) {
    if (!inv || inv.status === 'CANCELLED' || inv.skipStockDeduction) continue;
    const date = normalizeDateISO(inv.date) || inv.date;
    const isChallan = inv.invoiceType === 'DELIVERY_CHALLAN';
    for (const line of inv.items || []) {
      if (!line) continue;
      const qty = Number(line.stockDeductionQty ?? line.quantity) || 0;
      if (Math.abs(qty) < 0.0001) continue;
      const targetId = resolveItemId(line.itemId, line.itemName);
      if (!targetId) continue;
      const rate = Number(line.rate || 0);
      const docAmt = Number(line.totalAmount || qty * rate);
      pushTx(targetId, {
        date,
        orderRank: 4,
        type: isChallan ? 'CHALLAN' : 'SALE',
        refNumber: inv.invoiceNumber || 'INV',
        partyName: inv.partyName || 'Customer',
        inflow: 0,
        outflow: qty,
        unitRate: rate,
        netCost: 0,
        docAmount: docAmt,
        notes: `${isChallan ? 'Delivery Challan' : 'Sales Invoice'} to ${inv.partyName || 'Customer'}`,
      });
    }
  }

  // 3. Debit / Credit Notes (Returns)
  for (const note of periodData.debitCreditNotes || []) {
    if (!note || !Array.isArray(note.items)) continue;
    const date = normalizeDateISO(note.date) || note.date;
    for (const line of note.items) {
      if (!line) continue;
      const qty = Number(line.quantity || 0);
      if (Math.abs(qty) < 0.0001) continue;
      const targetId = resolveItemId(line.itemId, line.itemName);
      if (!targetId) continue;
      const rate = Number(line.rate || 0);
      const docAmt = Number(line.totalAmount || qty * rate);
      if (note.type === 'CREDIT_NOTE') {
        pushTx(targetId, {
          date,
          orderRank: 3,
          type: 'SALES_RETURN',
          refNumber: note.noteNumber || 'CRN',
          partyName: `Return: ${note.partyName || 'Customer'}`,
          inflow: qty,
          outflow: 0,
          unitRate: rate,
          netCost: 0,
          docAmount: docAmt,
          notes: `Sales Return (${note.reason || note.noteNumber})`,
        });
      } else if (note.type === 'DEBIT_NOTE') {
        pushTx(targetId, {
          date,
          orderRank: 5,
          type: 'PURCHASE_RETURN',
          refNumber: note.noteNumber || 'DBN',
          partyName: `Return: ${note.partyName || 'Supplier'}`,
          inflow: 0,
          outflow: qty,
          unitRate: rate,
          netCost: 0,
          docAmount: docAmt,
          notes: `Purchase Return (${note.reason || note.noteNumber})`,
        });
      }
    }
  }

  // 4. Stock Adjustments & Manufacturing Production Output / Consumption
  for (const adj of periodData.stockAdjustments || []) {
    if (!adj) continue;
    const diff = Number(adj.difference || 0);
    if (Math.abs(diff) < 0.0001) continue;
    const targetId = resolveItemId(adj.itemId, adj.itemName);
    if (!targetId) continue;
    const date = normalizeDateISO(adj.date) || adj.date;
    const reasonLower = (adj.reason || '').toLowerCase();
    const isProductionOut = diff > 0 && reasonLower.includes('production');
    const isProductionConsump =
      diff < 0 && (reasonLower.includes('production') || reasonLower.includes('consumption'));

    if (diff > 0) {
      pushTx(targetId, {
        date,
        orderRank: isProductionOut ? 2 : 6,
        type: isProductionOut ? 'PRODUCTION' : 'ADJUSTMENT',
        refNumber: `ADJ-${adj.id.slice(-6).toUpperCase()}`,
        partyName: isProductionOut ? 'Production Output' : adj.reason || 'Stock Adjustment (+)',
        inflow: diff,
        outflow: 0,
        unitRate: 0,
        netCost: 0,
        docAmount: 0,
        notes: adj.notes || adj.reason,
      });
    } else {
      pushTx(targetId, {
        date,
        orderRank: isProductionConsump ? 5 : 6,
        type: isProductionConsump ? 'CONSUMPTION' : 'ADJUSTMENT',
        refNumber: `ADJ-${adj.id.slice(-6).toUpperCase()}`,
        partyName: isProductionConsump ? 'Production Consumption' : adj.reason || 'Stock Adjustment (-)',
        inflow: 0,
        outflow: Math.abs(diff),
        unitRate: 0,
        netCost: 0,
        docAmount: 0,
        notes: adj.notes || adj.reason,
      });
    }
  }

  let totOpeningQty = 0;
  let totOpeningVal = 0;
  let totInwardQty = 0;
  let totInwardVal = 0;
  let totPurchaseQty = 0;
  let totProductionQty = 0;
  let totOutwardQty = 0;
  let totOutwardVal = 0;
  let totSalesQty = 0;
  let totConsumptionQty = 0;
  let totClosingQty = 0;
  let totClosingVal = 0;
  let totSalesVal = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  const rows: PeriodStockItemRow[] = stockItems.map((valRow) => {
    const item = valRow.item;
    const rawTxs = (txMap.get(item.id) || []).slice().sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.orderRank - b.orderRank;
    });

    const basisRate = method === 'SALES' ? valRow.salesRate : valRow.effectiveRate;
    const openingQty = r3(valRow.openingQty);
    const openingValue =
      method === 'SALES' ? r2(openingQty * valRow.salesRate) : r2(valRow.openingValue);

    let purchaseQty = 0;
    let purchaseValue = 0;
    let productionQty = 0;
    let salesReturnQty = 0;
    let otherInwardQty = 0;
    let inwardValue = 0;

    let salesQty = 0;
    let consumptionQty = 0;
    let purchaseReturnQty = 0;
    let otherOutwardQty = 0;
    let outwardValue = 0;

    const movements: PeriodStockMovementEntry[] = [];
    movements.push({
      id: `open_${item.id}`,
      date: period.fromDate || periodData.company.financialYearStart || '',
      type: 'OPENING',
      refNumber: 'OPENING',
      partyName: 'Opening Balance Carried Forward',
      inflow: 0,
      outflow: 0,
      rate: basisRate,
      value: openingValue,
      docAmount: openingValue,
      runningBalance: openingQty,
      notes: `Stock balance at start of ${period.label}`,
    });

    let running = openingQty;

    for (let idx = 0; idx < rawTxs.length; idx++) {
      const tx = rawTxs[idx];
      running = r3(running + tx.inflow - tx.outflow);

      let entryRate = basisRate;
      let entryValue = 0;

      if (tx.type === 'PURCHASE') {
        purchaseQty = r3(purchaseQty + tx.inflow);
        const val = method === 'SALES' ? r2(tx.inflow * valRow.salesRate) : r2(tx.netCost);
        purchaseValue = r2(purchaseValue + val);
        inwardValue = r2(inwardValue + val);
        entryRate = method === 'SALES' ? valRow.salesRate : r2(tx.unitRate || basisRate);
        entryValue = val;
      } else if (tx.type === 'PRODUCTION') {
        productionQty = r3(productionQty + tx.inflow);
        const val = r2(tx.inflow * basisRate);
        inwardValue = r2(inwardValue + val);
        entryValue = val;
      } else if (tx.type === 'SALES_RETURN') {
        salesReturnQty = r3(salesReturnQty + tx.inflow);
        const val = r2(tx.inflow * basisRate);
        inwardValue = r2(inwardValue + val);
        entryValue = val;
      } else if (tx.type === 'ADJUSTMENT' && tx.inflow > 0) {
        otherInwardQty = r3(otherInwardQty + tx.inflow);
        const val = r2(tx.inflow * basisRate);
        inwardValue = r2(inwardValue + val);
        entryValue = val;
      } else if (tx.type === 'SALE' || tx.type === 'CHALLAN') {
        salesQty = r3(salesQty + tx.outflow);
        const val = r2(tx.outflow * basisRate);
        outwardValue = r2(outwardValue + val);
        entryRate = basisRate;
        entryValue = val;
      } else if (tx.type === 'CONSUMPTION') {
        consumptionQty = r3(consumptionQty + tx.outflow);
        const val = r2(tx.outflow * basisRate);
        outwardValue = r2(outwardValue + val);
        entryValue = val;
      } else if (tx.type === 'PURCHASE_RETURN') {
        purchaseReturnQty = r3(purchaseReturnQty + tx.outflow);
        const val = r2(tx.outflow * basisRate);
        outwardValue = r2(outwardValue + val);
        entryValue = val;
      } else if (tx.type === 'ADJUSTMENT' && tx.outflow > 0) {
        otherOutwardQty = r3(otherOutwardQty + tx.outflow);
        const val = r2(tx.outflow * basisRate);
        outwardValue = r2(outwardValue + val);
        entryValue = val;
      }

      movements.push({
        id: `mov_${item.id}_${idx}`,
        date: tx.date,
        type: tx.type,
        refNumber: tx.refNumber,
        partyName: tx.partyName,
        inflow: r3(tx.inflow),
        outflow: r3(tx.outflow),
        rate: r2(entryRate),
        value: r2(entryValue),
        docAmount: r2(tx.docAmount || entryValue),
        runningBalance: running,
        notes: tx.notes,
      });
    }

    const inwardQty = r3(purchaseQty + productionQty + salesReturnQty + otherInwardQty);
    const outwardQty = r3(salesQty + consumptionQty + purchaseReturnQty + otherOutwardQty);
    const closingQty = r3(valRow.currentStock);
    const closingValue = r2(valRow.valuationAmount);
    const salesValAmt = r2(valRow.salesValuationAmount);

    totOpeningQty = r3(totOpeningQty + openingQty);
    totOpeningVal = r2(totOpeningVal + openingValue);
    totInwardQty = r3(totInwardQty + inwardQty);
    totInwardVal = r2(totInwardVal + inwardValue);
    totPurchaseQty = r3(totPurchaseQty + purchaseQty);
    totProductionQty = r3(totProductionQty + productionQty);
    totOutwardQty = r3(totOutwardQty + outwardQty);
    totOutwardVal = r2(totOutwardVal + outwardValue);
    totSalesQty = r3(totSalesQty + salesQty);
    totConsumptionQty = r3(totConsumptionQty + consumptionQty);
    totClosingQty = r3(totClosingQty + closingQty);
    totClosingVal = r2(totClosingVal + closingValue);
    totSalesVal = r2(totSalesVal + salesValAmt);
    if (valRow.isOutOfStock) outOfStockCount += 1;
    else if (valRow.isLowStock) lowStockCount += 1;

    return {
      item,
      category: valRow.category,
      unit: valRow.unit,
      reorderPoint: valRow.reorderPoint,
      isLowStock: valRow.isLowStock,
      isOutOfStock: valRow.isOutOfStock,
      openingQty,
      openingValue,
      inwardQty,
      inwardValue: r2(inwardValue),
      purchaseQty,
      purchaseValue: r2(purchaseValue),
      productionQty,
      salesReturnQty,
      otherInwardQty,
      outwardQty,
      outwardValue: r2(outwardValue),
      salesQty,
      consumptionQty,
      purchaseReturnQty,
      otherOutwardQty,
      closingQty,
      closingValue,
      effectiveRate: r2(valRow.effectiveRate),
      costRate: r2(valRow.costRate),
      salesRate: r2(valRow.salesRate),
      salesValuationAmount: salesValAmt,
      profitMarginPercent: valRow.profitMarginPercent,
      movements,
    };
  });

  return {
    period,
    method,
    items: rows,
    categories: valReport.categories,
    totals: {
      itemCount: rows.length,
      openingQty: totOpeningQty,
      openingValue: totOpeningVal,
      inwardQty: totInwardQty,
      inwardValue: totInwardVal,
      purchaseQty: totPurchaseQty,
      productionQty: totProductionQty,
      outwardQty: totOutwardQty,
      outwardValue: totOutwardVal,
      salesQty: totSalesQty,
      consumptionQty: totConsumptionQty,
      closingQty: totClosingQty,
      closingValue: totClosingVal,
      salesValuationAmount: totSalesVal,
      lowStockCount: lowStockCount + outOfStockCount,
      outOfStockCount,
    },
  };
}
