import { AppData, ItemMaster, SalesInvoice, PurchaseInvoice, DebitCreditNote, PurchaseOrder, StockAdjustmentRecord, StockTransfer, ItemBatch } from '../types';
import { savePreImportSnapshot } from './storage';
import { isServiceInventoryItem } from './inventoryValuation';

export interface StockMergeCluster {
  id: string;
  primaryItem: ItemMaster;
  duplicateItems: ItemMaster[];
  reason: string;
  hasNegativeStock: boolean;
  gstRateMismatch: boolean;
}

const INCH_EQUIVALENCES: Array<{ regex: RegExp; canonical: string }> = [
  { regex: /\b1\s*["']|\b1\s*inch\b/gi, canonical: '25mm' },
  { regex: /\b(1\s+1\/4|1\.25)\s*["']|\b1\.25\s*inch\b/gi, canonical: '32mm' },
  { regex: /\b(1\s+1\/2|1\.5)\s*["']|\b1\.5\s*inch\b/gi, canonical: '40mm' },
  { regex: /\b2\s*["']|\b2\s*inch\b/gi, canonical: '50mm' },
  { regex: /\b(2\s+1\/2|2\.5)\s*["']|\b2\.5\s*inch\b/gi, canonical: '65mm' },
  { regex: /\b3\s*["']|\b3\s*inch\b/gi, canonical: '80mm' },
  { regex: /\b4\s*["']|\b4\s*inch\b/gi, canonical: '100mm' },
  { regex: /\b6\s*["']|\b6\s*inch\b/gi, canonical: '150mm' },
  { regex: /\b8\s*["']|\b8\s*inch\b/gi, canonical: '200mm' },
  { regex: /\b25\s*(?:mm|nb)\b/gi, canonical: '25mm' },
  { regex: /\b32\s*(?:mm|nb)\b/gi, canonical: '32mm' },
  { regex: /\b40\s*(?:mm|nb)\b/gi, canonical: '40mm' },
  { regex: /\b50\s*(?:mm|nb)\b/gi, canonical: '50mm' },
  { regex: /\b65\s*(?:mm|nb)\b/gi, canonical: '65mm' },
  { regex: /\b80\s*(?:mm|nb)\b/gi, canonical: '80mm' },
  { regex: /\b100\s*(?:mm|nb)\b/gi, canonical: '100mm' },
  { regex: /\b150\s*(?:mm|nb)\b/gi, canonical: '150mm' },
  { regex: /\b200\s*(?:mm|nb)\b/gi, canonical: '200mm' },
];

export function normalizeStockItemName(name: string): string {
  let s = (name || '').toLowerCase().trim();
  if (!s) return '';

  for (const eq of INCH_EQUIVALENCES) {
    s = s.replace(eq.regex, eq.canonical);
  }

  s = s
    .replace(/[&,+\/\-_]/g, ' ')
    .replace(/\b(dia|mm|nb|pc|pcs|nos|no|unit|units|grade|class)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = s.split(' ').filter(t => t.length > 0).sort();
  return tokens.join(' ');
}

export function computeStockItemSimilarity(nameA: string, nameB: string): number {
  const normA = normalizeStockItemName(nameA);
  const normB = normalizeStockItemName(nameB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1.0;

  const setA = new Set(normA.split(' '));
  const setB = new Set(normB.split(' '));
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union > 0 ? intersection / union : 0;
}

export function findStockSmartMergeClusters(data: AppData): StockMergeCluster[] {
  const items = (data.items || []).filter(item => !isServiceInventoryItem(item));
  if (items.length < 2) return [];

  const clusters: StockMergeCluster[] = [];
  const assignedIds = new Set<string>();

  const sortedItems = [...items].sort((a, b) => {
    const stockA = Number(a.currentStock || 0);
    const stockB = Number(b.currentStock || 0);
    const tierA = stockA > 0 ? 0 : stockA === 0 ? 1 : 2;
    const tierB = stockB > 0 ? 0 : stockB === 0 ? 1 : 2;
    if (tierA !== tierB) return tierA - tierB;
    if (stockA !== stockB) return stockB - stockA;
    return a.name.localeCompare(b.name);
  });

  for (let i = 0; i < sortedItems.length; i++) {
    const primary = sortedItems[i];
    if (assignedIds.has(primary.id)) continue;

    const duplicates: ItemMaster[] = [];
    let hasNeg = Number(primary.currentStock || 0) < 0;
    let gstMismatch = false;

    for (let j = i + 1; j < sortedItems.length; j++) {
      const other = sortedItems[j];
      if (assignedIds.has(other.id)) continue;

      const sim = computeStockItemSimilarity(primary.name, other.name);
      const codeA = (primary.code || '').trim().toLowerCase();
      const codeB = (other.code || '').trim().toLowerCase();
      const isExactCode = Boolean(codeA && codeB && codeA === codeB);
      const isEquivalentDimension = normalizeStockItemName(primary.name) === normalizeStockItemName(other.name);

      if (isExactCode || isEquivalentDimension || sim >= 0.72) {
        duplicates.push(other);
        assignedIds.add(other.id);
        if (Number(other.currentStock || 0) < 0) hasNeg = true;
        if (Number(primary.taxRate || 0) !== Number(other.taxRate || 0)) {
          gstMismatch = true;
        }
      }
    }

    if (duplicates.length > 0) {
      assignedIds.add(primary.id);
      clusters.push({
        id: `cluster_${primary.id}`,
        primaryItem: primary,
        duplicateItems: duplicates,
        reason: duplicates.some(d => normalizeStockItemName(primary.name) === normalizeStockItemName(d.name))
          ? 'Unit / Dimension / Spelling Equivalence'
          : 'High Name Similarity & Fuzzy Match',
        hasNegativeStock: hasNeg,
        gstRateMismatch: gstMismatch,
      });
    }
  }

  return clusters;
}

export interface ExecuteStockMergePayload {
  primaryItemId: string;
  duplicateItemIds: string[];
}

export function executeStockSmartMerge(data: AppData, payload: ExecuteStockMergePayload): AppData {
  const { primaryItemId, duplicateItemIds } = payload;
  if (!primaryItemId || !duplicateItemIds || duplicateItemIds.length === 0) return data;

  try {
    savePreImportSnapshot(data, 'AI_STOCK_SMART_MERGE');
  } catch {
    // ignore
  }

  const dupSet = new Set(duplicateItemIds);
  const primaryItem = (data.items || []).find(i => i.id === primaryItemId);
  if (!primaryItem) return data;

  const duplicateItems = (data.items || []).filter(i => dupSet.has(i.id));

  let totalOpenQty = Number(primaryItem.openingStock || 0);
  let totalOpenVal = Number(primaryItem.openingStockValue || 0) || (totalOpenQty * (Number(primaryItem.purchasePrice) || 0));

  for (const dup of duplicateItems) {
    const dupQty = Number(dup.openingStock || 0);
    const dupVal = Number(dup.openingStockValue || 0) || (dupQty * (Number(dup.purchasePrice) || 0));
    totalOpenQty += dupQty;
    totalOpenVal += dupVal;
  }

  const updatedPrimaryItem: ItemMaster = {
    ...primaryItem,
    openingStock: totalOpenQty,
    openingStockValue: Math.round(totalOpenVal * 100) / 100,
    currentStock: Math.round((Number(primaryItem.currentStock || 0) + duplicateItems.reduce((s, d) => s + Number(d.currentStock || 0), 0)) * 1000) / 1000,
  };
  delete updatedPrimaryItem.closingStockValue;
  delete updatedPrimaryItem.importedClosingQty;
  delete updatedPrimaryItem.importedPurchasePrice;

  const mapId = (itemId?: string): string => (itemId && dupSet.has(itemId) ? primaryItemId : itemId || '');

  const updatedSalesInvoices: SalesInvoice[] = (data.invoices || []).map(inv => ({
    ...inv,
    items: (inv.items || []).map(line => ({
      ...line,
      itemId: mapId(line.itemId),
    })),
  }));

  const updatedPurchaseInvoices: PurchaseInvoice[] = (data.purchaseInvoices || []).map(pinv => ({
    ...pinv,
    items: (pinv.items || []).map(line => ({
      ...line,
      itemId: mapId(line.itemId),
    })),
  }));

  const updatedNotes: DebitCreditNote[] = (data.debitCreditNotes || []).map(note => ({
    ...note,
    items: (note.items || []).map(line => ({
      ...line,
      itemId: mapId(line.itemId),
    })),
  }));

  const updatedPOs: PurchaseOrder[] = (data.purchaseOrders || []).map(po => ({
    ...po,
    items: (po.items || []).map(line => ({
      ...line,
      itemId: mapId(line.itemId),
    })),
  }));

  const updatedAdjustments: StockAdjustmentRecord[] = (data.stockAdjustments || []).map(adj => ({
    ...adj,
    itemId: mapId(adj.itemId),
  }));

  const updatedTransfers: StockTransfer[] = (data.stockTransfers || []).map(tr => ({
    ...tr,
    items: (tr.items || []).map(line => ({
      ...line,
      itemId: mapId(line.itemId),
    })),
  }));

  const updatedBatches: ItemBatch[] = (data.itemBatches || []).map(b => ({
    ...b,
    itemId: mapId(b.itemId),
  }));

  const updatedItems = (data.items || [])
    .filter(i => !dupSet.has(i.id))
    .map(i => (i.id === primaryItemId ? updatedPrimaryItem : i));

  return {
    ...data,
    items: updatedItems,
    invoices: updatedSalesInvoices,
    purchaseInvoices: updatedPurchaseInvoices,
    debitCreditNotes: updatedNotes,
    purchaseOrders: updatedPOs,
    stockAdjustments: updatedAdjustments,
    stockTransfers: updatedTransfers,
    itemBatches: updatedBatches,
  };
}
