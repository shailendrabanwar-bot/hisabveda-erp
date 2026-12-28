import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  Calendar,
  Clock,
  Download,
  MessageCircle,
  Package,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Trophy,
  Users,
} from 'lucide-react';
import { AppData, ItemMaster, PartyMaster, UserRole } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { isNonAccountingInvoice } from '../../utils/accounting';
import { normalizeDateISO } from '../../utils/fiscalYear';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import { printHtmlDocument } from '../../utils/printReport';
import { escapePrintHtml, formatCompanyContactLine, formatCompanyFullAddress } from '../../utils/invoicePrintHelpers';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';

export type AnalyticsReportTab = 'SALESPERSON' | 'ITEM_MARGIN' | 'UOM_SUMMARY' | 'AGING';
export type AgingKind = 'RECEIVABLE' | 'PAYABLE';
export type AgingBasis = 'INVOICE_DATE' | 'DUE_DATE';
export type ItemSortField = 'VALUE' | 'QTY' | 'MARGIN' | 'NAME';

interface BusinessAnalyticsReportsProps {
  data: AppData;
  masterData?: AppData;
  activePeriodStart?: string;
  activePeriodEnd?: string;
  isHindi: boolean;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
}

interface SalespersonRow {
  salesperson: string;
  invoiceCount: number;
  taxableSales: number;
  totalGst: number;
  totalSales: number;
  collectedAmount: number;
  pendingReceivable: number;
}

interface ItemMarginRow {
  key: string;
  itemName: string;
  hsnCode: string;
  unit: string;
  totalQty: number;
  avgRate: number;
  taxableValue: number;
  gstAmount: number;
  totalSales: number;
  estCost: number;
  estProfit: number;
  marginPercent: number;
  hasCostBasis: boolean;
}

interface UomSummaryRow {
  unit: string;
  distinctItemsCount: number;
  totalQty: number;
  invoiceCount: number;
  taxableSales: number;
  grossSales: number;
}

interface AgingRow {
  partyId: string;
  partyName: string;
  phone: string;
  pendingDocsCount: number;
  b0_30: number;
  b31_60: number;
  b61_90: number;
  b91_120: number;
  b120Plus: number;
  totalOutstanding: number;
}

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

function isDateWithin(rawDate: string | undefined, fromDate: string, toDate: string): boolean {
  const iso = normalizeDateISO(rawDate);
  if (!iso) return !fromDate && !toDate;
  if (fromDate && iso < fromDate) return false;
  if (toDate && iso > toDate) return false;
  return true;
}

function diffDaysBetweenIso(laterIso: string, earlierIso: string): number {
  const a = normalizeDateISO(laterIso);
  const b = normalizeDateISO(earlierIso);
  if (!a || !b) return 0;
  const msA = Date.parse(`${a}T00:00:00Z`);
  const msB = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(msA) || !Number.isFinite(msB)) return 0;
  return Math.max(0, Math.floor((msA - msB) / 86400000));
}

function formatCsvCell(val: string | number): string {
  const s = String(val ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const lines = [headers.map(formatCsvCell).join(','), ...rows.map((r) => r.map(formatCsvCell).join(','))];
  const csvContent = '\uFEFF' + lines.join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function buildWhatsAppReminderHref(
  partyName: string,
  phone: string,
  companyName: string,
  row: AgingRow,
  kind: AgingKind,
  currency: AppData['company']['currency'],
  isHindi: boolean
): string {
  const totalStr = formatCurrency(row.totalOutstanding, currency);
  const over30 = round2(row.b31_60 + row.b61_90 + row.b91_120 + row.b120Plus);
  const msg =
    kind === 'RECEIVABLE'
      ? isHindi
        ? `नमस्ते ${partyName},\n${companyName} की ओर से बकाया भुगतान अनुस्मारक:\n• कुल बकाया: ${totalStr}\n• 0–30 दिन: ${formatCurrency(row.b0_30, currency)}\n• 30+ दिन से बकाया: ${formatCurrency(over30, currency)}\nकृपया शीघ्र भुगतान करने का कष्ट करें। धन्यवाद!`
        : `Namaste ${partyName},\nFriendly payment reminder from ${companyName}:\n• Total Outstanding: ${totalStr}\n• 0–30 Days: ${formatCurrency(row.b0_30, currency)}\n• Over 30 Days: ${formatCurrency(over30, currency)}\nKindly arrange payment at your earliest convenience. Thank you!`
      : isHindi
      ? `नमस्ते ${partyName},\n${companyName} के देय बिल विवरण:\n• कुल देय राशि: ${totalStr}\n• 0–30 दिन: ${formatCurrency(row.b0_30, currency)}\nकृपया खाता मिलान हेतु पुष्टि करें। धन्यवाद!`
      : `Namaste ${partyName},\nPayable balance summary from ${companyName}:\n• Total Payable: ${totalStr}\n• 0–30 Days: ${formatCurrency(row.b0_30, currency)}\nPlease confirm ledger reconciliation. Thank you!`;

  const digits = (phone || '').replace(/\D/g, '');
  const intlPhone = digits.length === 10 ? `91${digits}` : digits.length > 10 ? digits : '';
  return intlPhone
    ? `https://wa.me/${intlPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export const BusinessAnalyticsReports: React.FC<BusinessAnalyticsReportsProps> = ({
  data: activeFyData,
  masterData,
  activePeriodStart,
  activePeriodEnd,
  isHindi,
  activeUserRole = 'ADMIN',
  permissions,
}) => {
  const effectiveRole = normalizeUserRole(activeUserRole);
  const perms = permissions || getRolePermissions(effectiveRole);
  const fullData = masterData || activeFyData;
  const currency = fullData.company.currency || 'INR';
  const companyName = getSafeCompanyDisplayName(fullData.company, 'HisabVeda');

  const todayIso = useMemo(() => new Date().toISOString().split('T')[0], []);
  const defaultFrom = activePeriodStart && /^\d{4}-\d{2}-\d{2}$/.test(activePeriodStart) ? activePeriodStart : '';
  const defaultTo = activePeriodEnd && /^\d{4}-\d{2}-\d{2}$/.test(activePeriodEnd) ? activePeriodEnd : todayIso;

  const [activeTab, setActiveTab] = useState<AnalyticsReportTab>('SALESPERSON');
  const [fromDate, setFromDate] = useState<string>(defaultFrom);
  const [toDate, setToDate] = useState<string>(defaultTo);
  const [asOnDate, setAsOnDate] = useState<string>(todayIso);
  const [search, setSearch] = useState<string>('');
  const [itemSortField, setItemSortField] = useState<ItemSortField>('VALUE');
  const [itemSortDesc, setItemSortDesc] = useState<boolean>(true);
  const [agingKind, setAgingKind] = useState<AgingKind>('RECEIVABLE');
  const [agingBasis, setAgingBasis] = useState<AgingBasis>('INVOICE_DATE');
  const [hideZeroAging, setHideZeroAging] = useState<boolean>(true);

  useEffect(() => {
    const tabOrder: AnalyticsReportTab[] = ['SALESPERSON', 'ITEM_MARGIN', 'UOM_SUMMARY', 'AGING'];
    const onSubTab = (ev: Event) => {
      const idx = (ev as CustomEvent<{ index: number }>).detail?.index;
      if (typeof idx === 'number' && idx >= 1 && idx <= tabOrder.length) {
        setActiveTab(tabOrder[idx - 1]);
      }
    };
    window.addEventListener('hisabveda:subtab', onSubTab);
    return () => window.removeEventListener('hisabveda:subtab', onSubTab);
  }, []);

  const cleanSearch = search.trim().toLowerCase();

  // Linked Receipt lookup for accurate invoice collection metrics
  const linkedReceiptTotalByInvoiceId = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of fullData.vouchers || []) {
      if (!v || (v as any).isOptional || (v as any).isCancelled) continue;
      if (v.type === 'RECEIPT' && v.linkedInvoiceId) {
        map.set(v.linkedInvoiceId, round2((map.get(v.linkedInvoiceId) || 0) + (Number(v.totalAmount) || 0)));
      }
    }
    return map;
  }, [fullData.vouchers]);

  const linkedPaymentTotalByPurchaseId = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of fullData.vouchers || []) {
      if (!v || (v as any).isOptional || (v as any).isCancelled) continue;
      if (v.type === 'PAYMENT' && v.linkedPurchaseId) {
        map.set(v.linkedPurchaseId, round2((map.get(v.linkedPurchaseId) || 0) + (Number(v.totalAmount) || 0)));
      }
    }
    return map;
  }, [fullData.vouchers]);

  // Period-filtered non-cancelled sales invoices across master data so custom / all-time ranges work seamlessly
  const periodInvoices = useMemo(() => {
    return (fullData.invoices || []).filter((inv) => {
      if (isNonAccountingInvoice(inv)) return false;
      return isDateWithin(inv.date, fromDate, toDate);
    });
  }, [fullData.invoices, fromDate, toDate]);

  // Item master lookup maps
  const itemLookup = useMemo(() => {
    const byId = new Map<string, ItemMaster>();
    const byName = new Map<string, ItemMaster>();
    for (const it of fullData.items || []) {
      if (!it) continue;
      if (it.id) byId.set(it.id, it);
      const nameKey = (it.name || '').trim().toLowerCase();
      if (nameKey && !byName.has(nameKey)) byName.set(nameKey, it);
    }
    return { byId, byName };
  }, [fullData.items]);

  // =========================================================================
  // 1. SALESPERSON-WISE SALES REPORT
  // =========================================================================
  const salespersonRows = useMemo<SalespersonRow[]>(() => {
    const map = new Map<string, SalespersonRow>();
    for (const inv of periodInvoices) {
      const spName =
        inv.salesperson?.trim() ||
        ((inv as unknown as { createdBy?: string }).createdBy || '').trim() ||
        'Direct / Unassigned';
      const taxable = Math.max(0, round2((Number(inv.subtotal) || 0) - (Number(inv.totalDiscount) || 0)));
      const gst = round2((Number(inv.totalTax) || 0) + (Number(inv.cessAmount) || 0));
      const grand = Math.max(0, round2(Number(inv.grandTotal) || 0));
      const linkedRec = linkedReceiptTotalByInvoiceId.get(inv.id) || 0;
      const rawPaid = Math.max(Number(inv.amountPaid) || 0, linkedRec);
      const collected = Math.min(grand, rawPaid > 0.005 ? round2(rawPaid) : inv.status === 'PAID' ? grand : 0);
      const pending = Math.max(0, round2(grand - collected));

      const existing = map.get(spName);
      if (existing) {
        existing.invoiceCount += 1;
        existing.taxableSales = round2(existing.taxableSales + taxable);
        existing.totalGst = round2(existing.totalGst + gst);
        existing.totalSales = round2(existing.totalSales + grand);
        existing.collectedAmount = round2(existing.collectedAmount + collected);
        existing.pendingReceivable = round2(existing.pendingReceivable + pending);
      } else {
        map.set(spName, {
          salesperson: spName,
          invoiceCount: 1,
          taxableSales: taxable,
          totalGst: gst,
          totalSales: grand,
          collectedAmount: collected,
          pendingReceivable: pending,
        });
      }
    }
    return Array.from(map.values())
      .filter((r) => !cleanSearch || r.salesperson.toLowerCase().includes(cleanSearch))
      .sort((a, b) => b.totalSales - a.totalSales);
  }, [periodInvoices, linkedReceiptTotalByInvoiceId, cleanSearch]);

  const salespersonTotals = useMemo(() => {
    return salespersonRows.reduce(
      (acc, r) => {
        acc.invoiceCount += r.invoiceCount;
        acc.taxableSales = round2(acc.taxableSales + r.taxableSales);
        acc.totalGst = round2(acc.totalGst + r.totalGst);
        acc.totalSales = round2(acc.totalSales + r.totalSales);
        acc.collectedAmount = round2(acc.collectedAmount + r.collectedAmount);
        acc.pendingReceivable = round2(acc.pendingReceivable + r.pendingReceivable);
        return acc;
      },
      { invoiceCount: 0, taxableSales: 0, totalGst: 0, totalSales: 0, collectedAmount: 0, pendingReceivable: 0 }
    );
  }, [salespersonRows]);

  const topSalesperson = useMemo(() => {
    const named = salespersonRows.filter((r) => r.salesperson !== 'Direct / Unassigned');
    return named[0] || salespersonRows[0] || null;
  }, [salespersonRows]);

  // =========================================================================
  // 2. ITEM-WISE SALES & MARGIN REPORT
  // =========================================================================
  const itemMarginRows = useMemo<ItemMarginRow[]>(() => {
    const map = new Map<
      string,
      {
        key: string;
        itemName: string;
        hsnCode: string;
        unit: string;
        totalQty: number;
        taxableValue: number;
        gstAmount: number;
        totalSales: number;
        estCost: number;
        hasCostBasis: boolean;
      }
    >();

    for (const inv of periodInvoices) {
      for (const line of inv.items || []) {
        const master =
          (line.itemId && itemLookup.byId.get(line.itemId)) ||
          (line.itemName && itemLookup.byName.get(line.itemName.trim().toLowerCase())) ||
          undefined;
        const itemName = (master?.name || line.itemName || 'Unnamed Item').trim();
        const unit = (line.unit || master?.unit || 'PCS').trim().toUpperCase() || 'PCS';
        const hsnCode = (line.hsnSacCode || master?.hsnSacCode || '—').trim() || '—';
        const key = master?.id || `${itemName.toLowerCase()}__${unit}`;

        const qty = Number(line.quantity) || 0;
        const gst = round2((Number(line.taxAmount) || 0) + (Number(line.cessAmount) || 0));
        const rawLineTotal = Number(line.totalAmount) || 0;
        const taxable =
          rawLineTotal > 0
            ? Math.max(0, round2(rawLineTotal - gst))
            : Math.max(0, round2(qty * (Number(line.rate) || 0) * (1 - (Number(line.discountPercent) || 0) / 100)));
        const lineTotal = rawLineTotal > 0 ? round2(rawLineTotal) : round2(taxable + gst);

        const baseUnitCost = Number(master?.purchasePrice ?? master?.importedPurchasePrice ?? 0) || 0;
        const packDiv =
          line.billingMode === 'LOOSE' && (line.packUnitsCount || master?.packUnitsCount || 1) > 1
            ? Number(line.packUnitsCount || master?.packUnitsCount || 1)
            : 1;
        const lineCost = baseUnitCost > 0 ? round2((baseUnitCost / packDiv) * qty) : 0;

        const existing = map.get(key);
        if (existing) {
          existing.totalQty = round2(existing.totalQty + qty);
          existing.taxableValue = round2(existing.taxableValue + taxable);
          existing.gstAmount = round2(existing.gstAmount + gst);
          existing.totalSales = round2(existing.totalSales + lineTotal);
          existing.estCost = round2(existing.estCost + lineCost);
          if (baseUnitCost > 0) existing.hasCostBasis = true;
        } else {
          map.set(key, {
            key,
            itemName,
            hsnCode,
            unit,
            totalQty: qty,
            taxableValue: taxable,
            gstAmount: gst,
            totalSales: lineTotal,
            estCost: lineCost,
            hasCostBasis: baseUnitCost > 0,
          });
        }
      }
    }

    const rows: ItemMarginRow[] = Array.from(map.values())
      .filter(
        (r) =>
          !cleanSearch ||
          r.itemName.toLowerCase().includes(cleanSearch) ||
          r.hsnCode.toLowerCase().includes(cleanSearch) ||
          r.unit.toLowerCase().includes(cleanSearch)
      )
      .map((r) => {
        const avgRate = r.totalQty > 0 ? round2(r.taxableValue / r.totalQty) : 0;
        const estProfit = round2(r.taxableValue - r.estCost);
        const marginPercent = r.taxableValue > 0 ? round2((estProfit / r.taxableValue) * 100) : 0;
        return {
          ...r,
          avgRate,
          estProfit,
          marginPercent,
        };
      });

    rows.sort((a, b) => {
      const dir = itemSortDesc ? -1 : 1;
      if (itemSortField === 'NAME') return a.itemName.localeCompare(b.itemName) * (itemSortDesc ? -1 : 1);
      if (itemSortField === 'QTY') return (a.totalQty - b.totalQty) * dir;
      if (itemSortField === 'MARGIN') return (a.estProfit - b.estProfit) * dir;
      return (a.totalSales - b.totalSales) * dir;
    });

    return rows;
  }, [periodInvoices, itemLookup, cleanSearch, itemSortField, itemSortDesc]);

  const itemTotals = useMemo(() => {
    const t = itemMarginRows.reduce(
      (acc, r) => {
        acc.totalQty = round2(acc.totalQty + r.totalQty);
        acc.taxableValue = round2(acc.taxableValue + r.taxableValue);
        acc.gstAmount = round2(acc.gstAmount + r.gstAmount);
        acc.totalSales = round2(acc.totalSales + r.totalSales);
        acc.estCost = round2(acc.estCost + r.estCost);
        acc.estProfit = round2(acc.estProfit + r.estProfit);
        return acc;
      },
      { totalQty: 0, taxableValue: 0, gstAmount: 0, totalSales: 0, estCost: 0, estProfit: 0 }
    );
    const overallMargin = t.taxableValue > 0 ? round2((t.estProfit / t.taxableValue) * 100) : 0;
    return { ...t, overallMargin };
  }, [itemMarginRows]);

  // =========================================================================
  // 3. UNIT-WISE (UOM) SALES SUMMARY REPORT
  // =========================================================================
  const uomRows = useMemo<UomSummaryRow[]>(() => {
    const map = new Map<
      string,
      {
        unit: string;
        itemKeys: Set<string>;
        invoiceIds: Set<string>;
        totalQty: number;
        taxableSales: number;
        grossSales: number;
      }
    >();

    for (const inv of periodInvoices) {
      for (const line of inv.items || []) {
        const master =
          (line.itemId && itemLookup.byId.get(line.itemId)) ||
          (line.itemName && itemLookup.byName.get(line.itemName.trim().toLowerCase())) ||
          undefined;
        const unit = (line.unit || master?.unit || 'PCS').trim().toUpperCase() || 'PCS';
        const itemKey = master?.id || (line.itemName || 'Unnamed').trim().toLowerCase();

        const qty = Number(line.quantity) || 0;
        const gst = round2((Number(line.taxAmount) || 0) + (Number(line.cessAmount) || 0));
        const rawLineTotal = Number(line.totalAmount) || 0;
        const taxable =
          rawLineTotal > 0
            ? Math.max(0, round2(rawLineTotal - gst))
            : Math.max(0, round2(qty * (Number(line.rate) || 0) * (1 - (Number(line.discountPercent) || 0) / 100)));
        const gross = rawLineTotal > 0 ? round2(rawLineTotal) : round2(taxable + gst);

        const existing = map.get(unit);
        if (existing) {
          existing.itemKeys.add(itemKey);
          existing.invoiceIds.add(inv.id);
          existing.totalQty = round2(existing.totalQty + qty);
          existing.taxableSales = round2(existing.taxableSales + taxable);
          existing.grossSales = round2(existing.grossSales + gross);
        } else {
          map.set(unit, {
            unit,
            itemKeys: new Set([itemKey]),
            invoiceIds: new Set([inv.id]),
            totalQty: qty,
            taxableSales: taxable,
            grossSales: gross,
          });
        }
      }
    }

    return Array.from(map.values())
      .map((entry) => ({
        unit: entry.unit,
        distinctItemsCount: entry.itemKeys.size,
        totalQty: entry.totalQty,
        invoiceCount: entry.invoiceIds.size,
        taxableSales: entry.taxableSales,
        grossSales: entry.grossSales,
      }))
      .filter((r) => !cleanSearch || r.unit.toLowerCase().includes(cleanSearch))
      .sort((a, b) => b.grossSales - a.grossSales);
  }, [periodInvoices, itemLookup, cleanSearch]);

  const uomTotals = useMemo(() => {
    return uomRows.reduce(
      (acc, r) => {
        acc.distinctItemsCount += r.distinctItemsCount;
        acc.totalQty = round2(acc.totalQty + r.totalQty);
        acc.taxableSales = round2(acc.taxableSales + r.taxableSales);
        acc.grossSales = round2(acc.grossSales + r.grossSales);
        return acc;
      },
      { distinctItemsCount: 0, totalQty: 0, taxableSales: 0, grossSales: 0 }
    );
  }, [uomRows]);

  // =========================================================================
  // 4. AGE-WISE OUTSTANDING REPORT (0-30, 31-60, 61-90, 91-120, >120 DAYS)
  // =========================================================================
  const agingRows = useMemo<AgingRow[]>(() => {
    const cutoffIso = normalizeDateISO(asOnDate) || todayIso;
    const booksStartIso =
      normalizeDateISO(fullData.company.booksBeginningFrom) ||
      normalizeDateISO(fullData.company.financialYearStart) ||
      cutoffIso;

    const parties = fullData.parties || [];
    const partyById = new Map<string, PartyMaster>();
    const partyByName = new Map<string, PartyMaster>();
    for (const p of parties) {
      if (!p) continue;
      partyById.set(p.id, p);
      const nk = (p.name || '').trim().toLowerCase();
      if (nk && !partyByName.has(nk)) partyByName.set(nk, p);
    }

    interface OpenDoc {
      refDate: string;
      amount: number;
    }

    interface PartyBucketAcc {
      partyId: string;
      partyName: string;
      phone: string;
      docs: OpenDoc[];
      unlinkedCredits: number;
      pendingDocsCount: number;
    }

    const accByPartyKey = new Map<string, PartyBucketAcc>();

    const ensurePartyAcc = (pId?: string, pName?: string): PartyBucketAcc => {
      const matched =
        (pId && partyById.get(pId)) ||
        (pName && partyByName.get(pName.trim().toLowerCase())) ||
        undefined;
      const key = matched?.id || (pId || pName || 'UNKNOWN').trim();
      let acc = accByPartyKey.get(key);
      if (!acc) {
        acc = {
          partyId: matched?.id || key,
          partyName: matched?.name || pName || 'Unknown Party',
          phone: matched?.phone || '',
          docs: [],
          unlinkedCredits: 0,
          pendingDocsCount: 0,
        };
        accByPartyKey.set(key, acc);
      }
      return acc;
    };

    // 1. Opening Due Balances
    for (const p of parties) {
      const openAmt = Math.max(0, Number(p.openingBalance) || 0);
      if (openAmt <= 0.01) continue;
      if (agingKind === 'RECEIVABLE' && p.balanceType === 'DR') {
        const acc = ensurePartyAcc(p.id, p.name);
        acc.docs.push({ refDate: booksStartIso, amount: openAmt });
      } else if (agingKind === 'PAYABLE' && p.balanceType === 'CR') {
        const acc = ensurePartyAcc(p.id, p.name);
        acc.docs.push({ refDate: booksStartIso, amount: openAmt });
      }
    }

    // 2. Unpaid / Partially Paid Bills dated <= asOnDate
    if (agingKind === 'RECEIVABLE') {
      for (const inv of fullData.invoices || []) {
        if (isNonAccountingInvoice(inv)) continue;
        const docIso = normalizeDateISO(inv.date);
        if (docIso && docIso > cutoffIso) continue;
        const grand = Math.max(0, Number(inv.grandTotal) || 0);
        const linkedRec = linkedReceiptTotalByInvoiceId.get(inv.id) || 0;
        const paid = Math.max(Number(inv.amountPaid) || 0, linkedRec);
        const effectivePaid = paid > 0.005 ? paid : inv.status === 'PAID' ? grand : 0;
        const pending = round2(Math.max(0, grand - effectivePaid));
        if (pending <= 0.01) continue;

        const acc = ensurePartyAcc(inv.partyId, inv.partyName);
        const refDate =
          agingBasis === 'DUE_DATE'
            ? normalizeDateISO(inv.dueDate) || docIso || cutoffIso
            : docIso || cutoffIso;
        acc.docs.push({ refDate, amount: pending });
        acc.pendingDocsCount += 1;
      }

      // Unlinked Receipt Vouchers & Credit Notes dated <= asOnDate reduce oldest dues FIFO
      for (const v of fullData.vouchers || []) {
        if (!v || (v as any).isOptional || (v as any).isCancelled) continue;
        if (v.type !== 'RECEIPT' || v.linkedInvoiceId) continue;
        const vIso = normalizeDateISO(v.date);
        if (vIso && vIso > cutoffIso) continue;
        const amt = Math.max(0, Number(v.totalAmount) || 0);
        if (amt <= 0.01) continue;
        const acc = ensurePartyAcc(v.partyId, v.partyName);
        acc.unlinkedCredits = round2(acc.unlinkedCredits + amt);
      }
      for (const n of fullData.debitCreditNotes || []) {
        if (n.type !== 'CREDIT_NOTE') continue;
        const nIso = normalizeDateISO(n.date);
        if (nIso && nIso > cutoffIso) continue;
        const amt = Math.max(0, Number(n.grandTotal) || 0);
        if (amt <= 0.01) continue;
        const acc = ensurePartyAcc(n.partyId, n.partyName);
        acc.unlinkedCredits = round2(acc.unlinkedCredits + amt);
      }
    } else {
      for (const pur of fullData.purchaseInvoices || []) {
        if (pur.status === 'CANCELLED') continue;
        const docIso = normalizeDateISO(pur.date);
        if (docIso && docIso > cutoffIso) continue;
        const grand = Math.max(0, Number(pur.grandTotal) || 0);
        const linkedPay = linkedPaymentTotalByPurchaseId.get(pur.id) || 0;
        const paid = Math.max(Number(pur.amountPaid) || 0, linkedPay);
        const effectivePaid = paid > 0.005 ? paid : pur.status === 'PAID' ? grand : 0;
        const pending = round2(Math.max(0, grand - effectivePaid));
        if (pending <= 0.01) continue;

        const acc = ensurePartyAcc(pur.partyId, pur.partyName);
        const refDate =
          agingBasis === 'DUE_DATE'
            ? normalizeDateISO(pur.dueDate) || docIso || cutoffIso
            : docIso || cutoffIso;
        acc.docs.push({ refDate, amount: pending });
        acc.pendingDocsCount += 1;
      }

      // Unlinked Payment Vouchers & Debit Notes dated <= asOnDate reduce oldest dues FIFO
      for (const v of fullData.vouchers || []) {
        if (!v || (v as any).isOptional || (v as any).isCancelled) continue;
        if (v.type !== 'PAYMENT' || v.linkedPurchaseId) continue;
        const vIso = normalizeDateISO(v.date);
        if (vIso && vIso > cutoffIso) continue;
        const amt = Math.max(0, Number(v.totalAmount) || 0);
        if (amt <= 0.01) continue;
        const acc = ensurePartyAcc(v.partyId, v.partyName);
        acc.unlinkedCredits = round2(acc.unlinkedCredits + amt);
      }
      for (const n of fullData.debitCreditNotes || []) {
        if (n.type !== 'DEBIT_NOTE') continue;
        const nIso = normalizeDateISO(n.date);
        if (nIso && nIso > cutoffIso) continue;
        const amt = Math.max(0, Number(n.grandTotal) || 0);
        if (amt <= 0.01) continue;
        const acc = ensurePartyAcc(n.partyId, n.partyName);
        acc.unlinkedCredits = round2(acc.unlinkedCredits + amt);
      }
    }

    const rows: AgingRow[] = [];
    for (const acc of accByPartyKey.values()) {
      // Sort oldest-first so unlinked credits clear oldest dues cleanly FIFO
      const sortedDocs = acc.docs.slice().sort((a, b) => a.refDate.localeCompare(b.refDate));
      let remainingCredit = acc.unlinkedCredits;
      let b0_30 = 0;
      let b31_60 = 0;
      let b61_90 = 0;
      let b91_120 = 0;
      let b120Plus = 0;

      for (const doc of sortedDocs) {
        let amt = doc.amount;
        if (remainingCredit > 0.005) {
          const offset = Math.min(amt, remainingCredit);
          amt = round2(amt - offset);
          remainingCredit = round2(remainingCredit - offset);
        }
        if (amt <= 0.01) continue;

        const days = diffDaysBetweenIso(cutoffIso, doc.refDate);
        if (days <= 30) b0_30 = round2(b0_30 + amt);
        else if (days <= 60) b31_60 = round2(b31_60 + amt);
        else if (days <= 90) b61_90 = round2(b61_90 + amt);
        else if (days <= 120) b91_120 = round2(b91_120 + amt);
        else b120Plus = round2(b120Plus + amt);
      }

      const totalOutstanding = round2(b0_30 + b31_60 + b61_90 + b91_120 + b120Plus);
      if (hideZeroAging && totalOutstanding <= 0.01) continue;
      if (
        cleanSearch &&
        !acc.partyName.toLowerCase().includes(cleanSearch) &&
        !(acc.phone || '').toLowerCase().includes(cleanSearch)
      ) {
        continue;
      }

      rows.push({
        partyId: acc.partyId,
        partyName: acc.partyName,
        phone: acc.phone,
        pendingDocsCount: acc.pendingDocsCount,
        b0_30,
        b31_60,
        b61_90,
        b91_120,
        b120Plus,
        totalOutstanding,
      });
    }

    return rows.sort((a, b) => b.totalOutstanding - a.totalOutstanding);
  }, [
    fullData,
    asOnDate,
    todayIso,
    agingKind,
    agingBasis,
    hideZeroAging,
    cleanSearch,
    linkedReceiptTotalByInvoiceId,
    linkedPaymentTotalByPurchaseId,
  ]);

  const agingTotals = useMemo(() => {
    return agingRows.reduce(
      (acc, r) => {
        acc.b0_30 = round2(acc.b0_30 + r.b0_30);
        acc.b31_60 = round2(acc.b31_60 + r.b31_60);
        acc.b61_90 = round2(acc.b61_90 + r.b61_90);
        acc.b91_120 = round2(acc.b91_120 + r.b91_120);
        acc.b120Plus = round2(acc.b120Plus + r.b120Plus);
        acc.totalOutstanding = round2(acc.totalOutstanding + r.totalOutstanding);
        return acc;
      },
      { b0_30: 0, b31_60: 0, b61_90: 0, b91_120: 0, b120Plus: 0, totalOutstanding: 0 }
    );
  }, [agingRows]);

  // =========================================================================
  // PRESET PERIOD HELPERS
  // =========================================================================
  const applyDatePreset = (preset: 'ACTIVE_FY' | 'THIS_MONTH' | 'LAST_30' | 'ALL_TIME') => {
    if (preset === 'ACTIVE_FY') {
      setFromDate(defaultFrom);
      setToDate(defaultTo);
      return;
    }
    if (preset === 'THIS_MONTH') {
      const now = new Date();
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
      setFromDate(firstDay);
      setToDate(todayIso);
      return;
    }
    if (preset === 'LAST_30') {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      setFromDate(d.toISOString().split('T')[0]);
      setToDate(todayIso);
      return;
    }
    setFromDate('');
    setToDate('');
  };

  // =========================================================================
  // CSV EXPORT
  // =========================================================================
  const handleExportCsv = () => {
    const safeComp = companyName.replace(/[^a-zA-Z0-9]+/g, '_');
    const dateStamp = activeTab === 'AGING' ? (asOnDate || todayIso) : `${fromDate || 'Start'}_to_${toDate || 'Present'}`;

    if (activeTab === 'SALESPERSON') {
      downloadCsvFile(
        `${safeComp}_Salesperson_Sales_${dateStamp}.csv`,
        ['Salesperson Name', 'Invoice Count', 'Taxable Sales', 'Total GST', 'Total Sales Value', 'Collected Amount', 'Pending Receivable'],
        [
          ...salespersonRows.map((r) => [
            r.salesperson,
            r.invoiceCount,
            r.taxableSales.toFixed(2),
            r.totalGst.toFixed(2),
            r.totalSales.toFixed(2),
            r.collectedAmount.toFixed(2),
            r.pendingReceivable.toFixed(2),
          ]),
          [
            'TOTAL',
            salespersonTotals.invoiceCount,
            salespersonTotals.taxableSales.toFixed(2),
            salespersonTotals.totalGst.toFixed(2),
            salespersonTotals.totalSales.toFixed(2),
            salespersonTotals.collectedAmount.toFixed(2),
            salespersonTotals.pendingReceivable.toFixed(2),
          ],
        ]
      );
      return;
    }

    if (activeTab === 'ITEM_MARGIN') {
      downloadCsvFile(
        `${safeComp}_Item_Sales_Margin_${dateStamp}.csv`,
        ['Item Name', 'HSN Code', 'Unit', 'Total Sold Qty', 'Avg Selling Rate', 'Taxable Value', 'GST Amount', 'Total Sales', 'Est. Gross Profit', 'Margin %'],
        [
          ...itemMarginRows.map((r) => [
            r.itemName,
            r.hsnCode,
            r.unit,
            r.totalQty,
            r.avgRate.toFixed(2),
            r.taxableValue.toFixed(2),
            r.gstAmount.toFixed(2),
            r.totalSales.toFixed(2),
            r.hasCostBasis ? r.estProfit.toFixed(2) : '0.00',
            r.hasCostBasis ? `${r.marginPercent.toFixed(2)}%` : 'N/A',
          ]),
          [
            'TOTAL',
            '',
            '',
            itemTotals.totalQty,
            '',
            itemTotals.taxableValue.toFixed(2),
            itemTotals.gstAmount.toFixed(2),
            itemTotals.totalSales.toFixed(2),
            itemTotals.estProfit.toFixed(2),
            `${itemTotals.overallMargin.toFixed(2)}%`,
          ],
        ]
      );
      return;
    }

    if (activeTab === 'UOM_SUMMARY') {
      downloadCsvFile(
        `${safeComp}_Unit_UOM_Sales_${dateStamp}.csv`,
        ['Unit (UOM)', 'Distinct Items Count', 'Total Quantity Sold', 'Invoice Count', 'Taxable Sales', 'Gross Sales Value'],
        [
          ...uomRows.map((r) => [
            r.unit,
            r.distinctItemsCount,
            r.totalQty,
            r.invoiceCount,
            r.taxableSales.toFixed(2),
            r.grossSales.toFixed(2),
          ]),
          [
            'TOTAL',
            uomTotals.distinctItemsCount,
            uomTotals.totalQty,
            '',
            uomTotals.taxableSales.toFixed(2),
            uomTotals.grossSales.toFixed(2),
          ],
        ]
      );
      return;
    }

    downloadCsvFile(
      `${safeComp}_AgeWise_${agingKind}_${dateStamp}.csv`,
      ['Party Name', 'Phone', 'Pending Docs', '0-30 Days', '31-60 Days', '61-90 Days', '91-120 Days', '> 120 Days', 'Total Outstanding'],
      [
        ...agingRows.map((r) => [
          r.partyName,
          r.phone || '',
          r.pendingDocsCount,
          r.b0_30.toFixed(2),
          r.b31_60.toFixed(2),
          r.b61_90.toFixed(2),
          r.b91_120.toFixed(2),
          r.b120Plus.toFixed(2),
          r.totalOutstanding.toFixed(2),
        ]),
        [
          'TOTAL',
          '',
          '',
          agingTotals.b0_30.toFixed(2),
          agingTotals.b31_60.toFixed(2),
          agingTotals.b61_90.toFixed(2),
          agingTotals.b91_120.toFixed(2),
          agingTotals.b120Plus.toFixed(2),
          agingTotals.totalOutstanding.toFixed(2),
        ],
      ]
    );
  };

  // =========================================================================
  // PRINT / PDF EXPORT
  // =========================================================================
  const handlePrintReport = () => {
    const periodLine =
      activeTab === 'AGING'
        ? `As On: ${asOnDate || todayIso} · Type: ${agingKind === 'RECEIVABLE' ? 'Receivables (Debtors)' : 'Payables (Creditors)'} · Basis: ${agingBasis === 'DUE_DATE' ? 'Due Date' : 'Bill Date'}`
        : `Period: ${fromDate || 'Beginning'} to ${toDate || 'Present'}`;

    let reportHeading = '';
    let tableHead = '';
    let tableBody = '';
    let tableFoot = '';

    if (activeTab === 'SALESPERSON') {
      reportHeading = isHindi ? 'सेल्समैन-वाइज बिक्री रिपोर्ट (Salesperson-Wise Sales Report)' : 'Salesperson-Wise Sales Report';
      tableHead = `<tr>
        <th>Salesperson Name</th>
        <th style="text-align:right">Invoices</th>
        <th style="text-align:right">Taxable Sales</th>
        <th style="text-align:right">Total GST</th>
        <th style="text-align:right">Total Sales</th>
        <th style="text-align:right">Collected</th>
        <th style="text-align:right">Pending Receivable</th>
      </tr>`;
      tableBody = salespersonRows
        .map(
          (r) => `<tr>
            <td><b>${escapePrintHtml(r.salesperson)}</b></td>
            <td style="text-align:right;font-family:monospace">${r.invoiceCount}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.taxableSales, currency)}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.totalGst, currency)}</td>
            <td style="text-align:right;font-family:monospace;font-weight:bold">${formatCurrency(r.totalSales, currency)}</td>
            <td style="text-align:right;font-family:monospace;color:#15803d">${formatCurrency(r.collectedAmount, currency)}</td>
            <td style="text-align:right;font-family:monospace;color:#b91c1c">${formatCurrency(r.pendingReceivable, currency)}</td>
          </tr>`
        )
        .join('');
      tableFoot = `<tr style="font-weight:bold;background:#eef2ff">
        <td>TOTAL</td>
        <td style="text-align:right;font-family:monospace">${salespersonTotals.invoiceCount}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(salespersonTotals.taxableSales, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(salespersonTotals.totalGst, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(salespersonTotals.totalSales, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(salespersonTotals.collectedAmount, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(salespersonTotals.pendingReceivable, currency)}</td>
      </tr>`;
    } else if (activeTab === 'ITEM_MARGIN') {
      reportHeading = isHindi ? 'आइटम-वाइज बिक्री व मार्जिन रिपोर्ट (Item-Wise Sales & Margin)' : 'Item-Wise Sales & Margin Report';
      tableHead = `<tr>
        <th>Item Name</th>
        <th>HSN</th>
        <th>Unit</th>
        <th style="text-align:right">Sold Qty</th>
        <th style="text-align:right">Avg Rate</th>
        <th style="text-align:right">Taxable Value</th>
        <th style="text-align:right">GST</th>
        <th style="text-align:right">Total Sales</th>
        <th style="text-align:right">Est. Profit / Margin</th>
      </tr>`;
      tableBody = itemMarginRows
        .map(
          (r) => `<tr>
            <td><b>${escapePrintHtml(r.itemName)}</b></td>
            <td style="font-family:monospace">${escapePrintHtml(r.hsnCode)}</td>
            <td>${escapePrintHtml(r.unit)}</td>
            <td style="text-align:right;font-family:monospace">${r.totalQty}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.avgRate, currency)}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.taxableValue, currency)}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.gstAmount, currency)}</td>
            <td style="text-align:right;font-family:monospace;font-weight:bold">${formatCurrency(r.totalSales, currency)}</td>
            <td style="text-align:right;font-family:monospace">${r.hasCostBasis ? `${formatCurrency(r.estProfit, currency)} (${r.marginPercent.toFixed(1)}%)` : 'Cost N/A'}</td>
          </tr>`
        )
        .join('');
      tableFoot = `<tr style="font-weight:bold;background:#eef2ff">
        <td colspan="3">TOTAL (${itemMarginRows.length} items)</td>
        <td style="text-align:right;font-family:monospace">${itemTotals.totalQty}</td>
        <td></td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(itemTotals.taxableValue, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(itemTotals.gstAmount, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(itemTotals.totalSales, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(itemTotals.estProfit, currency)} (${itemTotals.overallMargin.toFixed(1)}%)</td>
      </tr>`;
    } else if (activeTab === 'UOM_SUMMARY') {
      reportHeading = isHindi ? 'यूनिट-वाइज (UOM) बिक्री सारांश (Unit-Wise Sales Summary)' : 'Unit-Wise (UOM) Sales Summary Report';
      tableHead = `<tr>
        <th>Unit (UOM)</th>
        <th style="text-align:right">Distinct Items</th>
        <th style="text-align:right">Total Qty Sold</th>
        <th style="text-align:right">Invoice Count</th>
        <th style="text-align:right">Taxable Sales</th>
        <th style="text-align:right">Gross Sales Value</th>
      </tr>`;
      tableBody = uomRows
        .map(
          (r) => `<tr>
            <td><b>${escapePrintHtml(r.unit)}</b></td>
            <td style="text-align:right;font-family:monospace">${r.distinctItemsCount}</td>
            <td style="text-align:right;font-family:monospace">${r.totalQty}</td>
            <td style="text-align:right;font-family:monospace">${r.invoiceCount}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.taxableSales, currency)}</td>
            <td style="text-align:right;font-family:monospace;font-weight:bold">${formatCurrency(r.grossSales, currency)}</td>
          </tr>`
        )
        .join('');
      tableFoot = `<tr style="font-weight:bold;background:#eef2ff">
        <td>TOTAL</td>
        <td style="text-align:right;font-family:monospace">${uomTotals.distinctItemsCount}</td>
        <td style="text-align:right;font-family:monospace">${uomTotals.totalQty}</td>
        <td style="text-align:right;font-family:monospace">—</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(uomTotals.taxableSales, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(uomTotals.grossSales, currency)}</td>
      </tr>`;
    } else {
      reportHeading = isHindi
        ? `एज-वाइज बकाया रिपोर्ट (${agingKind === 'RECEIVABLE' ? 'लेनदार / Debtors' : 'देनदार / Creditors'})`
        : `Age-Wise ${agingKind === 'RECEIVABLE' ? 'Receivables (Debtors)' : 'Payables (Creditors)'} Report`;
      tableHead = `<tr>
        <th>Party Name</th>
        <th style="text-align:right">0–30 Days</th>
        <th style="text-align:right">31–60 Days</th>
        <th style="text-align:right">61–90 Days</th>
        <th style="text-align:right">91–120 Days</th>
        <th style="text-align:right">&gt; 120 Days</th>
        <th style="text-align:right">Total Outstanding</th>
      </tr>`;
      tableBody = agingRows
        .map(
          (r) => `<tr>
            <td><b>${escapePrintHtml(r.partyName)}</b>${r.phone ? `<div style="font-size:10px;color:#64748b">${escapePrintHtml(r.phone)}</div>` : ''}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.b0_30, currency)}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.b31_60, currency)}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.b61_90, currency)}</td>
            <td style="text-align:right;font-family:monospace">${formatCurrency(r.b91_120, currency)}</td>
            <td style="text-align:right;font-family:monospace;color:#b91c1c">${formatCurrency(r.b120Plus, currency)}</td>
            <td style="text-align:right;font-family:monospace;font-weight:bold">${formatCurrency(r.totalOutstanding, currency)}</td>
          </tr>`
        )
        .join('');
      tableFoot = `<tr style="font-weight:bold;background:#eef2ff">
        <td>TOTAL (${agingRows.length} parties)</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(agingTotals.b0_30, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(agingTotals.b31_60, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(agingTotals.b61_90, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(agingTotals.b91_120, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(agingTotals.b120Plus, currency)}</td>
        <td style="text-align:right;font-family:monospace">${formatCurrency(agingTotals.totalOutstanding, currency)}</td>
      </tr>`;
    }

    const html = `<!DOCTYPE html>
<html>
<head>
  <title>${escapePrintHtml(reportHeading)}</title>
  <style>
    body { font-family: 'Segoe UI', Tahoma, sans-serif; padding: 20px; color: #0f172a; line-height: 1.4; }
    .header { border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-start; }
    .company-title { font-size: 20px; font-weight: bold; color: #1e3a8a; margin: 0; }
    .company-sub { font-size: 11px; color: #475569; margin-top: 2px; }
    .report-title { font-size: 14px; font-weight: bold; color: #0f172a; text-transform: uppercase; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 11px; }
    th { background: #1e3a8a; color: #ffffff; text-align: left; padding: 7px 8px; border: 1px solid #cbd5e1; }
    td { padding: 6px 8px; border: 1px solid #cbd5e1; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer { margin-top: 24px; border-top: 1px solid #cbd5e1; padding-top: 10px; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="company-title">${escapePrintHtml(companyName)}</h1>
      <div class="company-sub">${escapePrintHtml(formatCompanyFullAddress(fullData.company) || fullData.company.address || '')}${formatCompanyContactLine(fullData.company, ' | ') ? ` | ${escapePrintHtml(formatCompanyContactLine(fullData.company, ' | '))}` : ''}</div>
      <div class="company-sub"><b>GSTIN:</b> ${escapePrintHtml(fullData.company.gstin || 'N/A')}</div>
    </div>
    <div style="text-align:right">
      <div class="report-title">${escapePrintHtml(reportHeading)}</div>
      <div class="company-sub">${escapePrintHtml(periodLine)}</div>
      <div class="company-sub">Generated: ${new Date().toLocaleDateString('en-IN')}</div>
    </div>
  </div>
  <table>
    <thead>${tableHead}</thead>
    <tbody>${tableBody || '<tr><td colspan="9" style="text-align:center;padding:18px;color:#64748b">No records found for selected criteria.</td></tr>'}</tbody>
    ${tableFoot ? `<tfoot>${tableFoot}</tfoot>` : ''}
  </table>
  <div class="footer">
    <span>HisabVeda ERP Analytics</span>
    <span><b>For ${escapePrintHtml(companyName)}</b></span>
  </div>
</body>
</html>`;

    printHtmlDocument(html, {
      title: reportHeading,
      filename: `${companyName.replace(/[^a-zA-Z0-9]+/g, '_')}_${activeTab}`,
    });
  };

  const tabs: ModuleHeaderTab[] = [
    { id: 'SALESPERSON', label: isHindi ? 'सेल्समैन बिक्री' : 'Salesperson Sales', icon: Users, shortcutTitle: 'Alt+1' },
    { id: 'ITEM_MARGIN', label: isHindi ? 'आइटम व मार्जिन' : 'Item & Margin', icon: Package, shortcutTitle: 'Alt+2' },
    { id: 'UOM_SUMMARY', label: isHindi ? 'यूनिट (UOM) सारांश' : 'Unit (UOM) Summary', icon: Scale, shortcutTitle: 'Alt+3' },
    { id: 'AGING', label: isHindi ? 'एज-वाइज बकाया' : 'Age-Wise Outstanding', icon: Clock, shortcutTitle: 'Alt+4' },
  ];

  const periodBadge =
    activeTab === 'AGING'
      ? `${isHindi ? 'तिथि तक' : 'As On'}: ${asOnDate || todayIso}`
      : `${fromDate || 'All'} → ${toDate || 'Present'}`;

  return (
    <div className="flex flex-col p-3 sm:p-4 gap-3 w-full text-[var(--text-primary)]">
      <ModuleHeaderBar
        title={isHindi ? 'सेल्स एवं बकाया एनालिटिक्स हब' : 'Sales & Outstanding Analytics Hub'}
        badge={periodBadge}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as AnalyticsReportTab)}
        isHindi={isHindi}
        primaryActions={
          perms.canExportData ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleExportCsv}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isHindi ? 'CSV निर्यात' : 'Export CSV'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintReport}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isHindi ? 'प्रिंट / PDF' : 'Print / PDF'}</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Unified Single-Row Filter & Control Bar */}
      <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
        {/* Search */}
        <div className="relative flex-1 min-w-[210px] max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === 'SALESPERSON'
                ? isHindi ? 'सेल्समैन नाम खोजें...' : 'Search salesperson name...'
                : activeTab === 'ITEM_MARGIN'
                ? isHindi ? 'आइटम, HSN या यूनिट खोजें...' : 'Search item, HSN, or unit...'
                : activeTab === 'UOM_SUMMARY'
                ? isHindi ? 'यूनिट (PCS, KG, BOX) खोजें...' : 'Search unit (PCS, KG, BOX)...'
                : isHindi ? 'पार्टी नाम या मोबाइल खोजें...' : 'Search party name or phone...'
            }
            className="w-full hv-input border border-[var(--border-subtle)] rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Date Filter or Aging Controls */}
        {activeTab !== 'AGING' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From Date"
                className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs font-mono"
              />
              <span className="text-[var(--text-muted)] font-semibold">→</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To Date"
                className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs font-mono"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => applyDatePreset('ACTIVE_FY')}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition cursor-pointer whitespace-nowrap"
              >
                {isHindi ? 'सक्रिय FY' : 'Active FY'}
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('THIS_MONTH')}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition cursor-pointer whitespace-nowrap"
              >
                {isHindi ? 'इस माह' : 'This Month'}
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('LAST_30')}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition cursor-pointer whitespace-nowrap"
              >
                {isHindi ? 'पिछले 30 दिन' : 'Last 30d'}
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('ALL_TIME')}
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition cursor-pointer whitespace-nowrap"
              >
                {isHindi ? 'सभी' : 'All Time'}
              </button>
            </div>

            {activeTab === 'ITEM_MARGIN' && (
              <div className="flex items-center gap-1.5">
                <select
                  value={itemSortField}
                  onChange={(e) => setItemSortField(e.target.value as ItemSortField)}
                  aria-label="Sort items by"
                  className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <option value="VALUE">{isHindi ? 'क्रम: कुल बिक्री मूल्य' : 'Sort: Sales Value'}</option>
                  <option value="QTY">{isHindi ? 'क्रम: मात्रा (Qty)' : 'Sort: Sold Qty'}</option>
                  <option value="MARGIN">{isHindi ? 'क्रम: सकल लाभ' : 'Sort: Gross Profit'}</option>
                  <option value="NAME">{isHindi ? 'क्रम: नाम (A-Z)' : 'Sort: Item Name'}</option>
                </select>
                <button
                  type="button"
                  onClick={() => setItemSortDesc((p) => !p)}
                  title={itemSortDesc ? 'Descending' : 'Ascending'}
                  className="p-1.5 rounded-lg hv-elevated border border-[var(--border-subtle)] hover:bg-[var(--hover-surface)] cursor-pointer"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Receivables vs Payables Segmented Toggle */}
            <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAgingKind('RECEIVABLE')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  agingKind === 'RECEIVABLE'
                    ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isHindi ? 'लेनदार / प्राप्य (Receivables)' : 'Receivables (Debtors)'}
              </button>
              <button
                type="button"
                onClick={() => setAgingKind('PAYABLE')}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  agingKind === 'PAYABLE'
                    ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isHindi ? 'देनदार / देय (Payables)' : 'Payables (Creditors)'}
              </button>
            </div>

            {/* Age Basis */}
            <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setAgingBasis('INVOICE_DATE')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  agingBasis === 'INVOICE_DATE'
                    ? 'bg-white dark:bg-slate-800 text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isHindi ? 'बिल तिथि से' : 'By Bill Date'}
              </button>
              <button
                type="button"
                onClick={() => setAgingBasis('DUE_DATE')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  agingBasis === 'DUE_DATE'
                    ? 'bg-white dark:bg-slate-800 text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isHindi ? 'नियत तिथि से' : 'By Due Date'}
              </button>
            </div>

            {/* As-On Date */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[var(--text-muted)] whitespace-nowrap">
                {isHindi ? 'तिथि तक:' : 'As On:'}
              </span>
              <input
                type="date"
                value={asOnDate}
                onChange={(e) => setAsOnDate(e.target.value)}
                aria-label="As On Date"
                className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs font-mono"
              />
            </div>

            <button
              type="button"
              onClick={() => setHideZeroAging((p) => !p)}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] hv-elevated text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
            >
              {hideZeroAging
                ? isHindi ? 'केवल बकाया दिख रहा' : 'Showing Due Only'
                : isHindi ? 'शून्य सहित सभी' : 'Including Zero'}
            </button>
          </div>
        )}
      </div>

      {/* Unified Summary Strip (Single Elevation, Hairline Dividers, Tabular Figures) */}
      {activeTab === 'SALESPERSON' && (
        <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-3.5 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
              <Trophy className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'शीर्ष प्रदर्शन (Top Performer)' : 'Top Performer'}</span>
            </div>
            <div className="text-sm font-bold text-[var(--text-primary)] truncate">
              {topSalesperson ? topSalesperson.salesperson : '—'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              {topSalesperson
                ? `${formatCurrency(topSalesperson.totalSales, currency)} · ${topSalesperson.invoiceCount} ${isHindi ? 'बिल' : 'invoices'}`
                : isHindi ? 'कोई डेटा नहीं' : 'No invoices in period'}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'कुल बिक्री मूल्य (Total Sales)' : 'Total Sales Value'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-[var(--text-primary)]">
              {formatCurrency(salespersonTotals.totalSales, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              {salespersonTotals.invoiceCount} {isHindi ? 'इनवॉइस' : 'invoices'} · GST {formatCurrency(salespersonTotals.totalGst, currency)}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'प्राप्त भुगतान (Collected)' : 'Collected Amount'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(salespersonTotals.collectedAmount, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              {salespersonTotals.totalSales > 0
                ? `${Math.round((salespersonTotals.collectedAmount / salespersonTotals.totalSales) * 100)}% ${isHindi ? 'वसूली' : 'collected'}`
                : '0%'}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'बकाया प्राप्य (Pending)' : 'Pending Receivable'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {formatCurrency(salespersonTotals.pendingReceivable, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {salespersonRows.length} {isHindi ? 'सेल्समैन समूह' : 'salesperson groups'}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'ITEM_MARGIN' && (
        <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'बिके आइटम व मात्रा' : 'Items & Quantity Sold'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-[var(--text-primary)]">
              {itemTotals.totalQty}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {itemMarginRows.length} {isHindi ? 'विशिष्ट आइटम' : 'distinct items'}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'कर-योग्य बिक्री (Taxable)' : 'Taxable Sales Value'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-[var(--text-primary)]">
              {formatCurrency(itemTotals.taxableValue, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              GST: {formatCurrency(itemTotals.gstAmount, currency)}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'कुल सकल बिक्री' : 'Total Sales (Incl. GST)'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
              {formatCurrency(itemTotals.totalSales, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              {isHindi ? 'लागत आधार' : 'Est. Cost'}: {formatCurrency(itemTotals.estCost, currency)}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'अनुमानित सकल लाभ व मार्जिन' : 'Est. Gross Profit & Margin'}
            </div>
            <div className={`text-lg font-bold font-mono tabular-nums ${itemTotals.estProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {formatCurrency(itemTotals.estProfit, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              {itemTotals.overallMargin.toFixed(1)}% {isHindi ? 'औसत मार्जिन' : 'avg gross margin'}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'UOM_SUMMARY' && (
        <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'सक्रिय इकाइयाँ (UOM)' : 'Active Units (UOM)'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-[var(--text-primary)]">
              {uomRows.length}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {uomRows.slice(0, 3).map((r) => r.unit).join(' · ') || '—'}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'कुल बेची गई मात्रा' : 'Total Quantity Sold'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-[var(--text-primary)]">
              {uomTotals.totalQty}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {isHindi ? 'सभी माप इकाइयों में' : 'across all units'}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'कर-योग्य बिक्री' : 'Taxable Sales'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-[var(--text-primary)]">
              {formatCurrency(uomTotals.taxableSales, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {isHindi ? 'कर से पूर्व मूल्य' : 'pre-tax value'}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'कुल सकल बिक्री मूल्य' : 'Gross Sales Value'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
              {formatCurrency(uomTotals.grossSales, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {isHindi ? 'GST सहित' : 'inclusive of GST'}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'AGING' && (
        <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {agingKind === 'RECEIVABLE'
                ? isHindi ? 'कुल प्राप्य बकाया' : 'Total Receivable'
                : isHindi ? 'कुल देय बकाया' : 'Total Payable'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-[var(--text-primary)]">
              {formatCurrency(agingTotals.totalOutstanding, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {agingRows.length} {isHindi ? 'पार्टियां' : 'parties'}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'ताज़ा (0–30 दिन)' : 'Current (0–30 Days)'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(agingTotals.b0_30, currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              {agingTotals.totalOutstanding > 0
                ? `${Math.round((agingTotals.b0_30 / agingTotals.totalOutstanding) * 100)}%`
                : '0%'}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'मध्यम (31–90 दिन)' : '31–90 Days Window'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {formatCurrency(round2(agingTotals.b31_60 + agingTotals.b61_90), currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              31–60: {formatCurrency(agingTotals.b31_60, currency)} · 61–90: {formatCurrency(agingTotals.b61_90, currency)}
            </div>
          </div>
          <div className="p-3.5 space-y-1">
            <div className="text-xs font-semibold text-[var(--text-muted)]">
              {isHindi ? 'दीर्घ बकाया (> 90 दिन)' : 'Over 90 Days Due'}
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {formatCurrency(round2(agingTotals.b91_120 + agingTotals.b120Plus), currency)}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
              91–120: {formatCurrency(agingTotals.b91_120, currency)} · &gt;120: {formatCurrency(agingTotals.b120Plus, currency)}
            </div>
          </div>
        </div>
      )}

      {/* High-Density Data Table */}
      <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[60vh]">
          {activeTab === 'SALESPERSON' && (
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">{isHindi ? 'सेल्समैन का नाम' : 'Salesperson Name'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'इनवॉइस संख्या' : 'Invoice Count'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'कर-योग्य बिक्री' : 'Taxable Sales'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'कुल GST' : 'Total GST'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'कुल बिक्री मूल्य' : 'Total Sales Value'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'प्राप्त राशि' : 'Collected Amount'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'बकाया प्राप्य' : 'Pending Receivable'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {salespersonRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 px-4 text-center text-[var(--text-muted)]">
                      <div className="flex flex-col items-center gap-2">
                        <BarChart3 className="w-7 h-7 opacity-40" />
                        <p className="font-semibold text-sm text-[var(--text-secondary)]">
                          {isHindi ? 'चुनी गई अवधि में कोई बिक्री इनवॉइस नहीं मिली।' : 'No sales invoices matched the selected date range or search.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => { setSearch(''); applyDatePreset('ALL_TIME'); }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'सभी अवधि दिखाएँ' : 'Show All Time'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  salespersonRows.map((row, idx) => {
                    const isTop = topSalesperson && row.salesperson === topSalesperson.salesperson && row.totalSales > 0;
                    return (
                      <tr key={row.salesperson} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/50 transition-colors">
                        <td className="py-2.5 px-3 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                          <span>{row.salesperson}</span>
                          {isTop && idx === 0 && (
                            <span className="ml-2 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                              · {isHindi ? 'शीर्ष' : 'Top Performer'}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.invoiceCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(row.taxableSales, currency)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(row.totalGst, currency)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">{formatCurrency(row.totalSales, currency)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{formatCurrency(row.collectedAmount, currency)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">{formatCurrency(row.pendingReceivable, currency)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {salespersonRows.length > 0 && (
                <tfoot className="bg-slate-100/90 dark:bg-slate-900/90 border-t-2 border-slate-300 dark:border-slate-700 font-bold">
                  <tr>
                    <td className="py-2.5 px-3">{isHindi ? 'कुल योग' : 'TOTAL'}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{salespersonTotals.invoiceCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(salespersonTotals.taxableSales, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(salespersonTotals.totalGst, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(salespersonTotals.totalSales, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{formatCurrency(salespersonTotals.collectedAmount, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">{formatCurrency(salespersonTotals.pendingReceivable, currency)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {activeTab === 'ITEM_MARGIN' && (
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">{isHindi ? 'आइटम का नाम' : 'Item Name'}</th>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">HSN Code</th>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">{isHindi ? 'यूनिट' : 'Unit'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'बिक्री मात्रा' : 'Total Sold Qty'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'औसत दर' : 'Avg Selling Rate'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'कर-योग्य मूल्य' : 'Taxable Value'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'GST राशि' : 'GST Amount'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'कुल बिक्री' : 'Total Sales'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'अनुमानित लाभ / मार्जिन %' : 'Est. Gross Profit / Margin %'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {itemMarginRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 px-4 text-center text-[var(--text-muted)]">
                      <div className="flex flex-col items-center gap-2">
                        <Package className="w-7 h-7 opacity-40" />
                        <p className="font-semibold text-sm text-[var(--text-secondary)]">
                          {isHindi ? 'चुनी गई अवधि में कोई आइटम बिक्री नहीं मिली।' : 'No sold line items matched the selected date range or search.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => { setSearch(''); applyDatePreset('ALL_TIME'); }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'सभी अवधि दिखाएँ' : 'Show All Time'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  itemMarginRows.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/50 transition-colors">
                      <td className="py-2.5 px-3 font-semibold text-[var(--text-primary)]">{row.itemName}</td>
                      <td className="py-2.5 px-3 font-mono text-[var(--text-muted)] whitespace-nowrap">{row.hsnCode}</td>
                      <td className="py-2.5 px-3 font-mono text-[var(--text-secondary)] whitespace-nowrap">{row.unit}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.totalQty}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(row.avgRate, currency)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(row.taxableValue, currency)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(row.gstAmount, currency)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">{formatCurrency(row.totalSales, currency)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.hasCostBasis ? (
                          <span className={row.estProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                            {formatCurrency(row.estProfit, currency)} · {row.marginPercent.toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)]">{isHindi ? 'लागत दर्ज नहीं' : 'Cost N/A'}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {itemMarginRows.length > 0 && (
                <tfoot className="bg-slate-100/90 dark:bg-slate-900/90 border-t-2 border-slate-300 dark:border-slate-700 font-bold">
                  <tr>
                    <td colSpan={3} className="py-2.5 px-3">{isHindi ? 'कुल योग' : 'TOTAL'} ({itemMarginRows.length})</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{itemTotals.totalQty}</td>
                    <td className="py-2.5 px-3"></td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(itemTotals.taxableValue, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(itemTotals.gstAmount, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(itemTotals.totalSales, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(itemTotals.estProfit, currency)} · {itemTotals.overallMargin.toFixed(1)}%
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {activeTab === 'UOM_SUMMARY' && (
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">{isHindi ? 'इकाई (Unit / UOM)' : 'Unit (UOM)'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'विशिष्ट आइटम संख्या' : 'Distinct Items Count'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'कुल बेची मात्रा' : 'Total Quantity Sold'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'इनवॉइस संख्या' : 'Invoice Count'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'कर-योग्य बिक्री' : 'Taxable Sales'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'सकल बिक्री मूल्य' : 'Gross Sales Value'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {uomRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 px-4 text-center text-[var(--text-muted)]">
                      <div className="flex flex-col items-center gap-2">
                        <Scale className="w-7 h-7 opacity-40" />
                        <p className="font-semibold text-sm text-[var(--text-secondary)]">
                          {isHindi ? 'चुनी गई अवधि में कोई UOM बिक्री डेटा नहीं मिला।' : 'No unit-wise sales records matched the selected date range or search.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => { setSearch(''); applyDatePreset('ALL_TIME'); }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'सभी अवधि दिखाएँ' : 'Show All Time'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  uomRows.map((row) => (
                    <tr key={row.unit} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/50 transition-colors">
                      <td className="py-2.5 px-3 font-bold font-mono text-[var(--text-primary)]">{row.unit}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.distinctItemsCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{row.totalQty}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.invoiceCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(row.taxableSales, currency)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">{formatCurrency(row.grossSales, currency)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              {uomRows.length > 0 && (
                <tfoot className="bg-slate-100/90 dark:bg-slate-900/90 border-t-2 border-slate-300 dark:border-slate-700 font-bold">
                  <tr>
                    <td className="py-2.5 px-3">{isHindi ? 'कुल योग' : 'TOTAL'} ({uomRows.length} UOM)</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{uomTotals.distinctItemsCount}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{uomTotals.totalQty}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">—</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(uomTotals.taxableSales, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(uomTotals.grossSales, currency)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {activeTab === 'AGING' && (
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[var(--text-secondary)]">
                <tr>
                  <th className="py-2.5 px-3 text-left font-bold whitespace-nowrap">
                    {agingKind === 'RECEIVABLE' ? (isHindi ? 'ग्राहक / पार्टी' : 'Customer / Party') : (isHindi ? 'विक्रेता / सप्लायर' : 'Supplier / Party')}
                  </th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">0–30 {isHindi ? 'दिन' : 'Days'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">31–60 {isHindi ? 'दिन' : 'Days'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">61–90 {isHindi ? 'दिन' : 'Days'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">91–120 {isHindi ? 'दिन' : 'Days'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">&gt; 120 {isHindi ? 'दिन' : 'Days'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'कुल बकाया' : 'Total Outstanding'}</th>
                  <th className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{isHindi ? 'रिमाइंडर' : 'Reminder'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {agingRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center text-[var(--text-muted)]">
                      <div className="flex flex-col items-center gap-2">
                        <Clock className="w-7 h-7 opacity-40" />
                        <p className="font-semibold text-sm text-[var(--text-secondary)]">
                          {agingKind === 'RECEIVABLE'
                            ? isHindi ? 'कोई बकाया प्राप्य राशि नहीं है।' : 'No pending customer receivables found as on selected date.'
                            : isHindi ? 'कोई बकाया देय राशि नहीं है।' : 'No pending supplier payables found as on selected date.'}
                        </p>
                        {search && (
                          <button
                            type="button"
                            onClick={() => setSearch('')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{isHindi ? 'खोज साफ़ करें' : 'Clear Search'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  agingRows.map((row) => {
                    const waHref = buildWhatsAppReminderHref(
                      row.partyName,
                      row.phone,
                      companyName,
                      row,
                      agingKind,
                      currency,
                      isHindi
                    );
                    return (
                      <tr key={row.partyId} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/50 transition-colors">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-[var(--text-primary)]">{row.partyName}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {row.phone || (isHindi ? 'फोन उपलब्ध नहीं' : 'No phone')} · {row.pendingDocsCount}{' '}
                            {isHindi ? 'बकाया बिल' : 'open bill(s)'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.b0_30 > 0 ? formatCurrency(row.b0_30, currency) : '—'}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.b31_60 > 0 ? formatCurrency(row.b31_60, currency) : '—'}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">{row.b61_90 > 0 ? formatCurrency(row.b61_90, currency) : '—'}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">{row.b91_120 > 0 ? formatCurrency(row.b91_120, currency) : '—'}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400 font-semibold">{row.b120Plus > 0 ? formatCurrency(row.b120Plus, currency) : '—'}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">{formatCurrency(row.totalOutstanding, currency)}</td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              const desktopBridge = (window as unknown as { hisabvedaDesktop?: { openExternalUrl?: (u: string) => Promise<void> } }).hisabvedaDesktop;
                              if (desktopBridge?.openExternalUrl) {
                                e.preventDefault();
                                void desktopBridge.openExternalUrl(waHref);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-[11px] transition whitespace-nowrap"
                            title={isHindi ? 'WhatsApp पर बकाया रिमाइंडर भेजें' : 'Send WhatsApp payment reminder'}
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WhatsApp</span>
                          </a>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {agingRows.length > 0 && (
                <tfoot className="bg-slate-100/90 dark:bg-slate-900/90 border-t-2 border-slate-300 dark:border-slate-700 font-bold">
                  <tr>
                    <td className="py-2.5 px-3">{isHindi ? 'कुल योग' : 'TOTAL'} ({agingRows.length})</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(agingTotals.b0_30, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(agingTotals.b31_60, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">{formatCurrency(agingTotals.b61_90, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">{formatCurrency(agingTotals.b91_120, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">{formatCurrency(agingTotals.b120Plus, currency)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatCurrency(agingTotals.totalOutstanding, currency)}</td>
                    <td className="py-2.5 px-3"></td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
