import { AppData, ItemMaster, Currency } from '../types';

export type ValuationMethod = 'COST' | 'SALES' | 'WAC' | 'FIFO';

export interface ItemValuationDetail {
  item: ItemMaster;
  currentStock: number;
  unit: string;
  reorderPoint: number;
  reorderQuantity: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
  deficit: number;
  costRate: number;
  salesRate: number;
  effectiveRate: number;
  valuationAmount: number;
  salesValuationAmount: number;
  potentialProfit: number;
  profitMarginPercent: number;
  category: string;
  openingQty: number;
  openingValue: number;
  inwardQty: number;
  inwardValue: number;
  outwardQty: number;
  outwardValue: number;
}

export interface CategoryValuationSummary {
  category: string;
  itemsCount: number;
  totalQuantity: number;
  totalCostValuation: number;
  totalSalesValuation: number;
  sharePercent: number;
}

export interface InventoryValuationReportData {
  items: ItemValuationDetail[];
  categories: CategoryValuationSummary[];
  totalItems: number;
  totalStockUnits: number;
  totalCostValuation: number;
  totalSalesValuation: number;
  totalPotentialProfit: number;
  overallProfitMarginPercent: number;
  lowStockCount: number;
  outOfStockCount: number;
  healthyStockCount: number;
  totalRestockCostRequired: number;
  method: ValuationMethod;
}

export interface StockMovementEntry {
  id: string;
  date: string;
  type: 'OPENING' | 'PURCHASE' | 'SALE' | 'ADJUSTMENT' | 'SALES_RETURN' | 'PURCHASE_RETURN';
  refNumber: string;
  partyName?: string;
  inflow: number;
  outflow: number;
  rate: number;
  amount: number;
  runningBalance: number;
  notes?: string;
}

interface IndexedPurchaseLine {
  uid: number;
  itemId?: string;
  date: string;
  qty: number;
  rate: number;
  netLineCost: number;
}

const normInvItemName = (s?: string): string => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');

const SERVICE_ITEM_NAME_REGEX =
  /(?:^|[^a-z])(?:refill|reffll|refilling|installation|fixing|testing|repair|repairing|consultancy|consultation|audit|charges|labour|photography|rent)(?:$|[^a-z])/i;

/**
 * Returns true when an ItemMaster or invoice/bill line represents a non-stock Service item
 * (explicit itemType === 'SERVICE', SAC code starting with '99', Service unit, or service keywords).
 */
export function isServiceInventoryItem(
  item?: {
    itemType?: 'GOODS' | 'SERVICE' | string;
    hsnSacCode?: string;
    name?: string;
    itemName?: string;
    unit?: string;
  } | null
): boolean {
  if (!item) return false;
  if (item.itemType === 'SERVICE') return true;
  if (item.itemType === 'GOODS') return false;
  const sac = String(item.hsnSacCode || '').trim();
  if (sac.startsWith('99')) return true;
  const label = String(item.name || item.itemName || '').trim();
  if (label && SERVICE_ITEM_NAME_REGEX.test(label)) return true;
  const unitLower = String(item.unit || '').trim().toLowerCase();
  if (unitLower === 'service' || unitLower === 'services') return true;
  return false;
}

function computeItemInwardFromEntries(
  item: ItemMaster,
  entries: IndexedPurchaseLine[]
): { wacRate: number; inwardUnits: number; inwardCost: number } {
  const openingUnits = Number(item.openingStock || 0);
  const hasExplicitOpeningVal =
    item.openingStockValue !== undefined &&
    Number.isFinite(Number(item.openingStockValue)) &&
    (Math.abs(Number(item.openingStockValue)) > 0.001 || Math.abs(openingUnits) <= 0.0001);
  const openingCost = hasExplicitOpeningVal
    ? Number(item.openingStockValue)
    : openingUnits * Number(item.purchasePrice || item.importedPurchasePrice || 0);

  let inwardCost = 0;
  let inwardUnits = 0;
  let lastPurchaseRate = 0;

  for (const e of entries) {
    inwardCost += e.netLineCost;
    inwardUnits += e.qty;
    if (e.qty > 0 && e.netLineCost > 0) lastPurchaseRate = e.netLineCost / e.qty;
    else if (e.rate > 0) lastPurchaseRate = e.rate;
  }

  let wacRate = 0;
  if (openingUnits > 0.0001 && openingCost > 0.0001 && inwardUnits > 0.0001 && inwardCost > 0.0001) {
    wacRate = (openingCost + inwardCost) / (openingUnits + inwardUnits);
  } else if (inwardUnits > 0.0001 && inwardCost > 0.0001) {
    wacRate = inwardCost / inwardUnits;
  } else if (openingUnits !== 0 && openingCost !== 0) {
    wacRate = Math.abs(openingCost / openingUnits);
  } else {
    wacRate = Math.abs(lastPurchaseRate || Number(item.purchasePrice || item.importedPurchasePrice || 0));
  }
  wacRate = Math.max(0, wacRate);

  return { wacRate, inwardUnits, inwardCost };
}

function computeItemFIFOFromEntries(
  item: ItemMaster,
  entries: IndexedPurchaseLine[]
): { rate: number; valuation: number } {
  const currentStock = Number(item.currentStock || 0);
  if (currentStock === 0) return { rate: Math.max(0, Number(item.purchasePrice || 0)), valuation: 0 };

  if (currentStock < 0) {
    const sortedDesc = [...entries].sort((a, b) => {
      const timeDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
      return timeDiff !== 0 ? timeDiff : b.uid - a.uid;
    });
    let lastPurchaseRate = 0;
    for (const e of sortedDesc) {
      const candidate = e.qty > 0 && e.netLineCost > 0 ? e.netLineCost / e.qty : e.rate;
      if (candidate > 0) {
        lastPurchaseRate = candidate;
        break;
      }
    }
    const openingFallback =
      Number(item.openingStock || 0) !== 0 && Number(item.openingStockValue || 0) !== 0
        ? Math.abs(Number(item.openingStockValue) / Number(item.openingStock))
        : 0;
    const positiveRate = Math.max(
      0,
      Math.abs(lastPurchaseRate || Number(item.purchasePrice || item.importedPurchasePrice || openingFallback || 0))
    );
    return { rate: positiveRate, valuation: currentStock * positiveRate };
  }

  const batches: Array<{ uid: number; date: string; qty: number; rate: number }> = entries.map(e => ({
    uid: e.uid,
    date: e.date,
    qty: e.qty,
    rate: e.rate,
  }));

  const openQty = Number(item.openingStock || 0);
  if (openQty !== 0) {
    const hasExplicitOpenVal =
      item.openingStockValue !== undefined &&
      Number.isFinite(Number(item.openingStockValue)) &&
      Math.abs(Number(item.openingStockValue)) > 0.001;
    const openRate = hasExplicitOpenVal
      ? Math.abs(Number(item.openingStockValue) / openQty)
      : Number(item.purchasePrice || item.importedPurchasePrice || 0);
    batches.unshift({
      uid: -1,
      date: '1970-01-01',
      qty: openQty,
      rate: openRate,
    });
  }

  batches.sort((a, b) => {
    const timeDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
    return timeDiff !== 0 ? timeDiff : b.uid - a.uid;
  });

  let remainingNeeded = currentStock;
  let totalValuation = 0;

  for (const batch of batches) {
    if (remainingNeeded <= 0) break;
    const qtyTaken = Math.min(batch.qty, remainingNeeded);
    totalValuation += qtyTaken * batch.rate;
    remainingNeeded -= qtyTaken;
  }

  if (remainingNeeded !== 0) {
    totalValuation += remainingNeeded * (Number(item.purchasePrice) || 0);
  }

  const effectiveRate = currentStock !== 0 ? Math.max(0, totalValuation / currentStock) : Math.max(0, Number(item.purchasePrice || 0));
  return { rate: effectiveRate, valuation: totalValuation };
}

/**
 * Compute Weighted Average Cost (WAC) Rate for an item based on purchase history
 */
export function calculateWACRate(item: ItemMaster, data: AppData): number {
  const itemNameLow = normInvItemName(item.name);
  const matched: IndexedPurchaseLine[] = [];
  let uid = 0;
  for (const bill of data.purchaseInvoices || []) {
    if (bill.status === 'CANCELLED') continue;
    for (const line of bill.items || []) {
      if (
        (line.itemId && line.itemId === item.id) ||
        (line.itemName && normInvItemName(line.itemName) === itemNameLow)
      ) {
        const qty = Number(line.quantity || 0);
        const rate = Number(line.rate || 0);
        const disc = Number(line.discountPercent || 0);
        const netLineCost =
          Number(line.totalAmount || 0) > 0
            ? Math.max(0, Number(line.totalAmount) - (Number(line.taxAmount) || 0) - (Number(line.cessAmount) || 0))
            : Math.max(0, qty * rate * (1 - disc / 100));
        matched.push({ uid: uid++, itemId: line.itemId, date: bill.date, qty, rate, netLineCost });
      }
    }
  }
  return computeItemInwardFromEntries(item, matched).wacRate;
}

/**
 * Compute FIFO (First-In, First-Out) Valuation for an item
 */
export function calculateFIFOValuation(item: ItemMaster, data: AppData): { rate: number; valuation: number } {
  const itemNameLow = normInvItemName(item.name);
  const matched: IndexedPurchaseLine[] = [];
  let uid = 0;
  for (const bill of data.purchaseInvoices || []) {
    if (bill.status === 'CANCELLED') continue;
    for (const line of bill.items || []) {
      if (
        (line.itemId && line.itemId === item.id) ||
        (line.itemName && normInvItemName(line.itemName) === itemNameLow)
      ) {
        const qty = Number(line.quantity || 0);
        const rate = Number(line.rate || 0);
        matched.push({ uid: uid++, itemId: line.itemId, date: bill.date, qty, rate, netLineCost: qty * rate });
      }
    }
  }
  return computeItemFIFOFromEntries(item, matched);
}

/**
 * Calculate full inventory valuation report for all items in a single O(Bills + Items) pass.
 */
export function calculateInventoryValuationReport(
  data: AppData,
  method: ValuationMethod = 'COST'
): InventoryValuationReportData {
  const items = (data.items || []).filter(item => !isServiceInventoryItem(item));
  let totalCostValuation = 0;
  let totalSalesValuation = 0;
  let totalStockUnits = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let totalRestockCostRequired = 0;

  // Single-pass index of all non-cancelled purchase invoice lines by itemId and itemName
  const linesById = new Map<string, IndexedPurchaseLine[]>();
  const linesByName = new Map<string, IndexedPurchaseLine[]>();
  let uidCounter = 0;

  for (const bill of data.purchaseInvoices || []) {
    if (!bill || bill.status === 'CANCELLED') continue;
    for (const line of bill.items || []) {
      if (!line) continue;
      const qty = Number(line.quantity || 0);
      const rate = Number(line.rate || 0);
      const disc = Number(line.discountPercent || 0);
      const netLineCost =
        Number(line.totalAmount || 0) > 0
          ? Math.max(0, Number(line.totalAmount) - (Number(line.taxAmount) || 0) - (Number(line.cessAmount) || 0))
          : Math.max(0, qty * rate * (1 - disc / 100));
      const entry: IndexedPurchaseLine = {
        uid: uidCounter++,
        itemId: line.itemId,
        date: bill.date,
        qty,
        rate,
        netLineCost,
      };
      if (line.itemId) {
        let arr = linesById.get(line.itemId);
        if (!arr) { arr = []; linesById.set(line.itemId, arr); }
        arr.push(entry);
      }
      const nk = normInvItemName(line.itemName);
      if (nk) {
        let arr = linesByName.get(nk);
        if (!arr) { arr = []; linesByName.set(nk, arr); }
        arr.push(entry);
      }
    }
  }

  const categoryMap: { [cat: string]: { count: number; qty: number; costVal: number; salesVal: number } } = {};

  const details: ItemValuationDetail[] = items.map(item => {
    const stock = Number(item.currentStock || 0);
    const reorderPoint = Number(item.minStockLevel || item.minStockAlert || 5);
    const reorderQty = Number(item.reorderQuantity || Math.max(reorderPoint * 2, 10));
    const costRate = Number(item.purchasePrice || item.importedPurchasePrice || 0);
    const salesRate = Number(item.salesPrice || item.sellingPrice || (costRate * 1.2));
    const isOutOfStock = stock <= 0;
    const isLowStock = stock <= reorderPoint;
    const deficit = Math.max(0, reorderPoint - stock);

    if (isOutOfStock) outOfStockCount++;
    else if (isLowStock) lowStockCount++;

    if (isLowStock) {
      totalRestockCostRequired += (deficit + reorderQty) * costRate;
    }

    const byIdEntries = linesById.get(item.id) || [];
    const byNameEntries = linesByName.get(normInvItemName(item.name)) || [];
    let mergedEntries: IndexedPurchaseLine[];
    if (byIdEntries.length === 0) {
      mergedEntries = byNameEntries;
    } else if (byNameEntries.length === 0) {
      mergedEntries = byIdEntries;
    } else {
      const seenUids = new Set(byIdEntries.map(e => e.uid));
      mergedEntries = [...byIdEntries];
      for (const e of byNameEntries) {
        if (!seenUids.has(e.uid)) mergedEntries.push(e);
      }
    }

    const inwardInfo = computeItemInwardFromEntries(item, mergedEntries);

    const openingQtyRaw = Number(item.openingStock || 0);
    const hasExplicitOpeningVal =
      item.openingStockValue !== undefined &&
      Number.isFinite(Number(item.openingStockValue)) &&
      (Math.abs(Number(item.openingStockValue)) > 0.001 || Math.abs(openingQtyRaw) <= 0.0001);
    const openingValueRaw = hasExplicitOpeningVal
      ? Number(item.openingStockValue)
      : openingQtyRaw * costRate;

    let effectiveRate = costRate;
    let valuationAmount = 0;

    if (method === 'SALES') {
      effectiveRate = Math.max(0, salesRate);
      valuationAmount = stock * effectiveRate;
    } else if (method === 'WAC') {
      const rateEditedByUser =
        item.importedPurchasePrice !== undefined &&
        Math.abs((Number(item.purchasePrice) || 0) - item.importedPurchasePrice) >= 0.001;

      if (
        item.closingStockValue !== undefined &&
        item.importedClosingQty !== undefined &&
        Math.abs(stock - item.importedClosingQty) < 0.001 &&
        (Math.abs(Number(item.closingStockValue)) > 0.001 || Math.abs(stock) <= 0.0001) &&
        !rateEditedByUser
      ) {
        valuationAmount = Number(item.closingStockValue);
        effectiveRate = Math.abs(stock) > 0.0001 ? Math.max(0, Math.abs(valuationAmount / stock)) : inwardInfo.wacRate;
      } else if (rateEditedByUser) {
        effectiveRate = Math.max(0, Math.abs(Number(item.purchasePrice) || Number(item.salesPrice) || 0));
        valuationAmount = stock * effectiveRate;
      } else {
        const outwardQtyRaw = openingQtyRaw + inwardInfo.inwardUnits - stock;
        if (Math.abs(stock) > 0.0001 && Math.abs(inwardInfo.inwardUnits) <= 0.0001 && Math.abs(outwardQtyRaw) <= 0.0001 && hasExplicitOpeningVal) {
          valuationAmount = openingValueRaw;
          effectiveRate = Math.max(0, Math.abs(valuationAmount / stock));
        } else {
          effectiveRate = inwardInfo.wacRate;
          valuationAmount = stock * effectiveRate;
        }
      }
    } else if (method === 'FIFO') {
      const fifo = computeItemFIFOFromEntries(item, mergedEntries);
      effectiveRate = Math.max(0, fifo.rate);
      valuationAmount = fifo.valuation;
    } else {
      effectiveRate = Math.max(0, costRate);
      valuationAmount = stock * effectiveRate;
    }

    const cleanStock = Math.round((Number(stock) || 0) * 1000) / 1000;
    const itemSalesValuation = cleanStock * salesRate;
    const itemCostValuation = cleanStock * costRate;
    const effectiveCostOrMethodVal =
      method === 'SALES' ? itemCostValuation : Math.round(valuationAmount * 100) / 100;
    const potentialProfit = itemSalesValuation - effectiveCostOrMethodVal;
    const profitMarginPercent = itemSalesValuation > 0 ? (potentialProfit / itemSalesValuation) * 100 : 0;

    totalCostValuation += effectiveCostOrMethodVal;
    totalSalesValuation += itemSalesValuation;
    totalStockUnits = Math.round((totalStockUnits + cleanStock) * 1000) / 1000;

    // Grouping by category
    const cat = item.category || 'General';
    if (!categoryMap[cat]) {
      categoryMap[cat] = { count: 0, qty: 0, costVal: 0, salesVal: 0 };
    }
    categoryMap[cat].count += 1;
    categoryMap[cat].qty = Math.round((categoryMap[cat].qty + cleanStock) * 1000) / 1000;
    categoryMap[cat].costVal += effectiveCostOrMethodVal;
    categoryMap[cat].salesVal += itemSalesValuation;

    const cleanOpeningQty = Math.round(openingQtyRaw * 1000) / 1000;
    const cleanOpeningValue = Math.round(openingValueRaw * 100) / 100;
    const cleanInwardQty = Math.round(inwardInfo.inwardUnits * 1000) / 1000;
    const cleanInwardValue = Math.round(inwardInfo.inwardCost * 100) / 100;
    const cleanOutwardQty = Math.round((cleanOpeningQty + cleanInwardQty - cleanStock) * 1000) / 1000;
    const cleanOutwardValue = Math.round(cleanOutwardQty * effectiveRate * 100) / 100;

    const cleanValuationAmount =
      method === 'SALES' ? Math.round(valuationAmount * 100) / 100 : effectiveCostOrMethodVal;

    return {
      item,
      currentStock: cleanStock,
      unit: item.unit || 'PCS',
      reorderPoint,
      reorderQuantity: reorderQty,
      isLowStock,
      isOutOfStock,
      deficit,
      costRate,
      salesRate,
      effectiveRate,
      valuationAmount: cleanValuationAmount,
      salesValuationAmount: itemSalesValuation,
      potentialProfit,
      profitMarginPercent,
      category: cat,
      openingQty: cleanOpeningQty,
      openingValue: cleanOpeningValue,
      inwardQty: cleanInwardQty,
      inwardValue: cleanInwardValue,
      outwardQty: cleanOutwardQty,
      outwardValue: cleanOutwardValue,
    };
  });

  const roundedTotalCostValuation = Math.round(totalCostValuation * 100) / 100;
  const roundedTotalSalesValuation = Math.round(totalSalesValuation * 100) / 100;
  const totalPotentialProfit = Math.max(0, Math.round((roundedTotalSalesValuation - roundedTotalCostValuation) * 100) / 100);
  const overallProfitMarginPercent =
    roundedTotalSalesValuation > 0 ? (totalPotentialProfit / roundedTotalSalesValuation) * 100 : 0;

  const categories: CategoryValuationSummary[] = Object.entries(categoryMap).map(([category, info]) => {
    const cleanCostVal = Math.round(info.costVal * 100) / 100;
    const cleanSalesVal = Math.round(info.salesVal * 100) / 100;
    return {
      category,
      itemsCount: info.count,
      totalQuantity: info.qty,
      totalCostValuation: cleanCostVal,
      totalSalesValuation: cleanSalesVal,
      sharePercent: roundedTotalCostValuation > 0 ? (cleanCostVal / roundedTotalCostValuation) * 100 : 0
    };
  }).sort((a, b) => b.totalCostValuation - a.totalCostValuation);

  return {
    items: details,
    categories,
    totalItems: items.length,
    totalStockUnits,
    totalCostValuation: roundedTotalCostValuation,
    totalSalesValuation: roundedTotalSalesValuation,
    totalPotentialProfit,
    overallProfitMarginPercent,
    lowStockCount: lowStockCount + outOfStockCount,
    outOfStockCount,
    healthyStockCount: Math.max(0, items.length - (lowStockCount + outOfStockCount)),
    totalRestockCostRequired: Math.round(totalRestockCostRequired * 100) / 100,
    method
  };
}

/**
 * Get complete chronological stock movement history for a specific item
 */
export function getItemStockMovements(item: ItemMaster, data: AppData): StockMovementEntry[] {
  const movements: StockMovementEntry[] = [];
  const itemId = item.id;
  const itemNameLower = item.name.trim().toLowerCase();

  // 1. Opening Stock
  const openingQty = Number(item.openingStock || 0);
  if (openingQty > 0) {
    movements.push({
      id: 'mov_open_' + itemId,
      date: data.company.financialYearStart || '2026-04-01',
      type: 'OPENING',
      refNumber: 'OPEN-STOCK',
      partyName: 'Opening Balance (आरंभिक स्टॉक)',
      inflow: openingQty,
      outflow: 0,
      rate: Number(item.purchasePrice || 0),
      amount: openingQty * Number(item.purchasePrice || 0),
      runningBalance: openingQty,
      notes: 'Initial stock balance carried forward'
    });
  }

  // 2. Purchases (Inward Inflow)
  const purchaseBills = data.purchaseInvoices || [];
  for (const bill of purchaseBills) {
    if (bill.status === 'CANCELLED') continue;
    for (const line of bill.items || []) {
      if (
        (line.itemId && line.itemId === itemId) ||
        (line.itemName && line.itemName.trim().toLowerCase() === itemNameLower)
      ) {
        movements.push({
          id: 'mov_pur_' + bill.id + '_' + line.id,
          date: bill.date,
          type: 'PURCHASE',
          refNumber: bill.billNumber || bill.supplierInvoiceNo || 'BILL',
          partyName: bill.partyName || 'Vendor',
          inflow: Number(line.quantity || 0),
          outflow: 0,
          rate: Number(line.rate || 0),
          amount: Number(line.totalAmount || (line.quantity * line.rate) || 0),
          runningBalance: 0, // Computed below
          notes: `Purchase Bill from ${bill.partyName}`
        });
      }
    }
  }

  // 3. Sales Invoices (Outward Outflow)
  const salesInvoices = data.invoices || [];
  for (const inv of salesInvoices) {
    if (inv.status === 'CANCELLED') continue;
    for (const line of inv.items || []) {
      if (
        (line.itemId && line.itemId === itemId) ||
        (line.itemName && line.itemName.trim().toLowerCase() === itemNameLower)
      ) {
        movements.push({
          id: 'mov_sale_' + inv.id + '_' + line.id,
          date: inv.date,
          type: 'SALE',
          refNumber: inv.invoiceNumber || 'INV',
          partyName: inv.partyName || 'Customer',
          inflow: 0,
          outflow: Number(line.quantity || 0),
          rate: Number(line.rate || 0),
          amount: Number(line.totalAmount || (line.quantity * line.rate) || 0),
          runningBalance: 0, // Computed below
          notes: `Sales Invoice to ${inv.partyName}`
        });
      }
    }
  }

  // 4. Manual Stock Adjustments (if any recorded in AppData)
  const adjustments = data.stockAdjustments || [];
  for (const adj of adjustments) {
    if (adj.itemId === itemId) {
      const diff = Number(adj.difference || 0);
      movements.push({
        id: 'mov_adj_' + adj.id,
        date: adj.date,
        type: 'ADJUSTMENT',
        refNumber: 'ADJ-' + adj.id.slice(-6).toUpperCase(),
        partyName: `Adjustment (${adj.reason})`,
        inflow: diff > 0 ? diff : 0,
        outflow: diff < 0 ? Math.abs(diff) : 0,
        rate: Number(item.purchasePrice || 0),
        amount: Math.abs(diff) * Number(item.purchasePrice || 0),
        runningBalance: 0,
        notes: adj.notes || adj.reason
      });
    }
  }

  // 5. Debit / Credit Notes (Returns)
  const notes = data.debitCreditNotes || [];
  for (const note of notes) {
    if (note.originalInvoiceNo) {
      if (note.type === 'CREDIT_NOTE') {
        // Sales Return: stock comes back
        movements.push({
          id: 'mov_cr_' + note.id,
          date: note.date,
          type: 'SALES_RETURN',
          refNumber: note.noteNumber,
          partyName: `Return from ${note.partyName}`,
          inflow: 1, // Nominal 1 unit if item-level not specified
          outflow: 0,
          rate: note.grandTotal,
          amount: note.grandTotal,
          runningBalance: 0,
          notes: `Sales Return Credit Note #${note.noteNumber}`
        });
      } else if (note.type === 'DEBIT_NOTE') {
        // Purchase Return: stock goes out
        movements.push({
          id: 'mov_dr_' + note.id,
          date: note.date,
          type: 'PURCHASE_RETURN',
          refNumber: note.noteNumber,
          partyName: `Return to ${note.partyName}`,
          inflow: 0,
          outflow: 1,
          rate: note.grandTotal,
          amount: note.grandTotal,
          runningBalance: 0,
          notes: `Purchase Return Debit Note #${note.noteNumber}`
        });
      }
    }
  }

  // Sort chronological
  movements.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  // Compute running balance
  let running = 0;
  for (const m of movements) {
    running += (m.inflow - m.outflow);
    m.runningBalance = running;
  }

  return movements;
}
