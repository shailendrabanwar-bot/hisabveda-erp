import {
  Godown,
  ItemMaster,
  PurchaseInvoice,
  SalesInvoice,
  SerialImeiEntry,
  SerialNumberRecord,
} from '../types';
import { ensureGodowns, resolveDefaultGodownId } from './inventoryBatches';

/**
 * Normalize an IMEI / Serial token for case-insensitive duplicate & scan matching.
 */
export function normalizeSerialToken(value?: string | null): string {
  return String(value || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

/**
 * Extract all non-empty normalized tokens (IMEI-1, IMEI-2, S/N) from a serial entry or record.
 */
export function extractSerialTokens(entry: {
  imei1?: string;
  imei2?: string;
  serialNumber?: string;
}): string[] {
  const out: string[] = [];
  const t1 = normalizeSerialToken(entry.imei1);
  const t2 = normalizeSerialToken(entry.imei2);
  const t3 = normalizeSerialToken(entry.serialNumber);
  if (t1) out.push(t1);
  if (t2 && !out.includes(t2)) out.push(t2);
  if (t3 && !out.includes(t3)) out.push(t3);
  return out;
}

/**
 * Compute warranty expiry date (YYYY-MM-DD) given saleDate (YYYY-MM-DD) and warrantyMonths.
 */
export function computeWarrantyExpiryDate(
  saleDate?: string,
  warrantyMonths?: number
): string | undefined {
  const months = Math.max(0, Math.floor(Number(warrantyMonths) || 0));
  if (!saleDate || months <= 0) return undefined;
  const parts = saleDate.slice(0, 10).split('-').map((p) => parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return undefined;
  const [y, m, d] = parts;
  const target = new Date(Date.UTC(y, m - 1 + months, d));
  if (Number.isNaN(target.getTime())) return undefined;
  return target.toISOString().slice(0, 10);
}

/**
 * Compute warranty validity status relative to a reference date (defaults to today).
 */
export function getWarrantyStatus(
  warrantyExpiryDate?: string,
  warrantyMonths?: number,
  referenceDate?: string
): {
  status: 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'NO_WARRANTY';
  daysRemaining: number | null;
  label: string;
} {
  if (!warrantyExpiryDate) {
    if (warrantyMonths && warrantyMonths > 0) {
      return {
        status: 'NO_WARRANTY',
        daysRemaining: null,
        label: `${warrantyMonths} Mo (Starts on Sale)`,
      };
    }
    return { status: 'NO_WARRANTY', daysRemaining: null, label: 'No Warranty' };
  }
  const refIso = (referenceDate || new Date().toISOString()).slice(0, 10);
  const expMs = Date.parse(`${warrantyExpiryDate.slice(0, 10)}T00:00:00Z`);
  const refMs = Date.parse(`${refIso}T00:00:00Z`);
  if (Number.isNaN(expMs) || Number.isNaN(refMs)) {
    return { status: 'NO_WARRANTY', daysRemaining: null, label: warrantyExpiryDate };
  }
  const days = Math.round((expMs - refMs) / 86400000);
  if (days < 0) {
    return {
      status: 'EXPIRED',
      daysRemaining: days,
      label: `Expired ${Math.abs(days)}d ago (${warrantyExpiryDate})`,
    };
  }
  if (days <= 30) {
    return {
      status: 'EXPIRING_SOON',
      daysRemaining: days,
      label: days === 0 ? `Expires Today (${warrantyExpiryDate})` : `Expiring in ${days}d (${warrantyExpiryDate})`,
    };
  }
  return {
    status: 'ACTIVE',
    daysRemaining: days,
    label: `Valid till ${warrantyExpiryDate} (${days}d left)`,
  };
}

/**
 * Filter available (IN_STOCK) serial records for an item (optionally within a godown).
 */
export function getAvailableSerialsForItem(
  serials: SerialNumberRecord[] | undefined,
  itemId: string,
  godownId?: string,
  options?: { includeIds?: Set<string> }
): SerialNumberRecord[] {
  if (!serials || serials.length === 0 || !itemId) return [];
  return serials.filter((s) => {
    if (s.itemId !== itemId) return false;
    const isIncludedExisting = options?.includeIds?.has(s.id);
    if (s.status !== 'IN_STOCK' && !isIncludedExisting) return false;
    if (godownId && s.godownId && s.godownId !== godownId && !isIncludedExisting) return false;
    return true;
  });
}

/**
 * Find any SerialNumberRecord matching an exact scanned IMEI-1, IMEI-2, or Serial Number.
 */
export function findSerialRecordByCode(
  query: string,
  serials: SerialNumberRecord[] | undefined
): SerialNumberRecord | null {
  const token = normalizeSerialToken(query);
  if (!token || !serials || serials.length === 0) return null;
  // Prefer IN_STOCK match if multiple historical entries exist, else return most recent match
  const exactInStock = serials.find(
    (s) => s.status === 'IN_STOCK' && extractSerialTokens(s).includes(token)
  );
  if (exactInStock) return exactInStock;
  return serials.find((s) => extractSerialTokens(s).includes(token)) || null;
}

/**
 * Search serial records by partial IMEI-1, IMEI-2, Serial, Item Name, Brand, Model, Supplier or Customer.
 */
export function searchSerialRecords(
  query: string,
  serials: SerialNumberRecord[] | undefined
): SerialNumberRecord[] {
  if (!serials || serials.length === 0) return [];
  const q = query.trim().toLowerCase();
  if (!q) return serials;
  const qNorm = normalizeSerialToken(query);
  return serials.filter((s) => {
    const tokens = extractSerialTokens(s);
    if (qNorm && tokens.some((t) => t.includes(qNorm))) return true;
    return (
      s.itemName.toLowerCase().includes(q) ||
      (s.brand || '').toLowerCase().includes(q) ||
      (s.modelVariant || '').toLowerCase().includes(q) ||
      (s.supplierName || '').toLowerCase().includes(q) ||
      (s.purchaseBillNumber || '').toLowerCase().includes(q) ||
      (s.supplierInvoiceNo || '').toLowerCase().includes(q) ||
      (s.customerName || '').toLowerCase().includes(q) ||
      (s.saleInvoiceNumber || '').toLowerCase().includes(q)
    );
  });
}

/**
 * Validate a candidate list of serial entries for duplicates within the list AND against existing inventory serials.
 * Allows overwriting records excluded by `ignorePurchaseBillId` or `ignoreRecordIds`.
 */
export function validateSerialEntriesNoDuplicates(
  candidateEntries: Array<{ id?: string; imei1: string; imei2?: string; serialNumber?: string }>,
  existingSerials: SerialNumberRecord[] | undefined,
  options?: { ignorePurchaseBillId?: string; ignoreItemOpeningId?: string; ignoreRecordIds?: Set<string> }
): { ok: boolean; duplicateToken?: string; reason?: 'WITHIN_BATCH' | 'ALREADY_EXISTS'; existingRecord?: SerialNumberRecord } {
  const seenInBatch = new Set<string>();
  for (const entry of candidateEntries) {
    const tokens = extractSerialTokens(entry);
    for (const tok of tokens) {
      if (seenInBatch.has(tok)) {
        return { ok: false, duplicateToken: tok, reason: 'WITHIN_BATCH' };
      }
      seenInBatch.add(tok);
    }
  }

  for (const rec of existingSerials || []) {
    if (options?.ignoreRecordIds?.has(rec.id)) continue;
    if (options?.ignorePurchaseBillId && rec.purchaseBillId === options.ignorePurchaseBillId) continue;
    if (
      options?.ignoreItemOpeningId &&
      rec.sourceType === 'OPENING_STOCK' &&
      rec.itemId === options.ignoreItemOpeningId
    ) {
      continue;
    }
    const recTokens = extractSerialTokens(rec);
    for (const tok of recTokens) {
      if (seenInBatch.has(tok)) {
        return { ok: false, duplicateToken: tok, reason: 'ALREADY_EXISTS', existingRecord: rec };
      }
    }
  }

  return { ok: true };
}

/**
 * Reconcile SerialNumberRecord[] when creating, updating, or deleting a Purchase Bill.
 */
export function applyPurchaseBillSerialChanges(params: {
  serialNumbers: SerialNumberRecord[];
  items: ItemMaster[];
  godowns?: Godown[];
  previousBill?: PurchaseInvoice | null;
  nextBill?: PurchaseInvoice | null;
}): SerialNumberRecord[] {
  const godownsList = ensureGodowns(params.godowns);
  const defaultGdwId = resolveDefaultGodownId(godownsList);
  const itemById = new Map<string, ItemMaster>(params.items.map((it) => [it.id, it]));
  let nextSerials = [...(params.serialNumbers || [])];

  const prevSoldByToken = new Map<string, SerialNumberRecord>();

  if (params.previousBill) {
    const prevId = params.previousBill.id;
    const kept: SerialNumberRecord[] = [];
    for (const rec of nextSerials) {
      if (rec.purchaseBillId === prevId) {
        if (rec.status === 'SOLD') {
          // Preserve sold record if still referenced or re-matched, never lose customer warranty history
          kept.push(rec);
          for (const tok of extractSerialTokens(rec)) {
            prevSoldByToken.set(tok, rec);
          }
        }
        // If IN_STOCK, drop it so nextBill (or deletion) replaces cleanly
      } else {
        kept.push(rec);
      }
    }
    nextSerials = kept;
  }

  if (params.nextBill) {
    const bill = params.nextBill;
    const billGodownId = bill.godownId || defaultGdwId;
    const billGodownName =
      godownsList.find((g) => g.id === billGodownId)?.name || bill.godownName || 'Main Godown';
    const seenTokens = new Set<string>(
      nextSerials.flatMap((r) => extractSerialTokens(r))
    );

    for (const line of bill.items || []) {
      const entries = line.serialEntries || [];
      if (entries.length === 0) continue;
      const master = itemById.get(line.itemId);
      const lineGodownId = line.godownId || billGodownId;
      const lineGodownName =
        godownsList.find((g) => g.id === lineGodownId)?.name || line.godownName || billGodownName;
      const warrantyMonths = line.warrantyMonths ?? master?.warrantyMonths;

      for (const entry of entries) {
        const imei1Clean = normalizeSerialToken(entry.imei1);
        const imei2Clean = normalizeSerialToken(entry.imei2) || undefined;
        const serialClean = normalizeSerialToken(entry.serialNumber) || undefined;
        if (!imei1Clean && !serialClean) continue;
        const primary = imei1Clean || serialClean || '';
        const entryTokens = extractSerialTokens({ imei1: primary, imei2: imei2Clean, serialNumber: serialClean });

        // If this serial was already preserved as SOLD from previousBill edit, update its purchase metadata only
        const existingSold = entryTokens.map((t) => prevSoldByToken.get(t)).find(Boolean);
        if (existingSold) {
          nextSerials = nextSerials.map((r) =>
            r.id === existingSold.id
              ? {
                  ...r,
                  purchaseBillNumber: bill.billNumber,
                  supplierInvoiceNo: bill.supplierInvoiceNo,
                  supplierId: bill.partyId,
                  supplierName: bill.partyName,
                  purchaseDate: bill.date,
                  purchaseRate: Number(line.rate) || 0,
                }
              : r
          );
          continue;
        }

        if (entryTokens.some((t) => seenTokens.has(t))) {
          continue;
        }
        entryTokens.forEach((t) => seenTokens.add(t));

        nextSerials.push({
          id: entry.id || `ser_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          itemId: line.itemId,
          itemName: line.itemName,
          itemCode: master?.code,
          brand: line.brand ?? master?.brand,
          modelVariant: line.modelVariant ?? master?.modelVariant,
          imei1: primary,
          imei2: imei2Clean,
          serialNumber: serialClean && serialClean !== primary ? serialClean : undefined,
          godownId: lineGodownId,
          godownName: lineGodownName,
          status: 'IN_STOCK',
          sourceType: 'PURCHASE_BILL',
          purchaseBillId: bill.id,
          purchaseBillNumber: bill.billNumber,
          supplierInvoiceNo: bill.supplierInvoiceNo,
          supplierId: bill.partyId,
          supplierName: bill.partyName,
          purchaseDate: bill.date,
          purchaseRate: Number(line.rate) || 0,
          warrantyMonths: warrantyMonths && warrantyMonths > 0 ? warrantyMonths : undefined,
          createdAt: new Date().toISOString(),
        });
      }
    }
  }

  return nextSerials;
}

/**
 * Reconcile SerialNumberRecord[] when creating, updating, cancelling, or deleting a Sales Invoice / POS Bill.
 */
export function applySalesInvoiceSerialChanges(params: {
  serialNumbers: SerialNumberRecord[];
  items: ItemMaster[];
  previousInvoice?: SalesInvoice | null;
  nextInvoice?: SalesInvoice | null;
}): SerialNumberRecord[] {
  const itemById = new Map<string, ItemMaster>(params.items.map((it) => [it.id, it]));
  let nextSerials = [...(params.serialNumbers || [])];

  // 1. Revert any serials tied to previousInvoice back to IN_STOCK (if it deducted stock)
  if (params.previousInvoice && params.previousInvoice.status !== 'CANCELLED' && !params.previousInvoice.skipStockDeduction) {
    const prevInvId = params.previousInvoice.id;
    const prevAttachedIds = new Set<string>();
    const prevAttachedTokens = new Set<string>();
    for (const line of params.previousInvoice.items || []) {
      for (const se of line.serialEntries || []) {
        if (se.id) prevAttachedIds.add(se.id);
        extractSerialTokens(se).forEach((t) => prevAttachedTokens.add(t));
      }
    }

    nextSerials = nextSerials.map((rec) => {
      const match =
        rec.saleInvoiceId === prevInvId ||
        prevAttachedIds.has(rec.id) ||
        extractSerialTokens(rec).some((t) => prevAttachedTokens.has(t));
      if (!match) return rec;
      return {
        ...rec,
        status: 'IN_STOCK',
        saleInvoiceId: undefined,
        saleInvoiceNumber: undefined,
        customerId: undefined,
        customerName: undefined,
        saleDate: undefined,
        saleRate: undefined,
        warrantyExpiryDate: undefined,
      };
    });
  }

  // 2. Mark serials on nextInvoice as SOLD (if not cancelled and should deduct stock)
  if (params.nextInvoice && params.nextInvoice.status !== 'CANCELLED' && !params.nextInvoice.skipStockDeduction) {
    const inv = params.nextInvoice;
    for (const line of inv.items || []) {
      const entries: SerialImeiEntry[] = line.serialEntries || [];
      if (entries.length === 0) continue;
      const master = itemById.get(line.itemId);
      const effWarrantyMonths =
        line.warrantyMonths ?? master?.warrantyMonths ?? 0;

      for (const entry of entries) {
        const entryTokens = extractSerialTokens(entry);
        const effExpiry =
          entry.warrantyExpiryDate ||
          line.warrantyExpiryDate ||
          computeWarrantyExpiryDate(inv.date, entry.warrantyMonths ?? effWarrantyMonths);

        let matchedExisting = false;
        nextSerials = nextSerials.map((rec) => {
          const isMatch =
            (entry.id && rec.id === entry.id) ||
            (rec.itemId === line.itemId &&
              extractSerialTokens(rec).some((t) => entryTokens.includes(t)));
          if (!isMatch) return rec;
          matchedExisting = true;
          const recWarranty = entry.warrantyMonths ?? line.warrantyMonths ?? rec.warrantyMonths ?? master?.warrantyMonths;
          const recExpiry = effExpiry || computeWarrantyExpiryDate(inv.date, recWarranty);
          return {
            ...rec,
            status: 'SOLD',
            saleInvoiceId: inv.id,
            saleInvoiceNumber: inv.invoiceNumber,
            customerId: inv.partyId,
            customerName: inv.partyName,
            saleDate: inv.date,
            saleRate: Number(line.rate) || 0,
            warrantyMonths: recWarranty && recWarranty > 0 ? recWarranty : undefined,
            warrantyExpiryDate: recExpiry,
          };
        });

        // Edge case: if an IMEI was typed manually on sale invoice without prior stock record
        if (!matchedExisting && entryTokens.length > 0) {
          nextSerials.push({
            id: entry.id || `ser_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            itemId: line.itemId,
            itemName: line.itemName,
            itemCode: master?.code,
            brand: line.brand ?? master?.brand,
            modelVariant: line.modelVariant ?? master?.modelVariant,
            imei1: normalizeSerialToken(entry.imei1) || entryTokens[0],
            imei2: normalizeSerialToken(entry.imei2) || undefined,
            serialNumber: normalizeSerialToken(entry.serialNumber) || undefined,
            godownId: line.godownId || inv.godownId || 'gdw_main',
            godownName: line.godownName || inv.godownName || 'Main Godown',
            status: 'SOLD',
            sourceType: 'MANUAL',
            saleInvoiceId: inv.id,
            saleInvoiceNumber: inv.invoiceNumber,
            customerId: inv.partyId,
            customerName: inv.partyName,
            saleDate: inv.date,
            saleRate: Number(line.rate) || 0,
            warrantyMonths: effWarrantyMonths > 0 ? effWarrantyMonths : undefined,
            warrantyExpiryDate: effExpiry,
            createdAt: new Date().toISOString(),
          });
        }
      }
    }
  }

  return nextSerials;
}

/**
 * Reconcile Opening Stock Serials for a single ItemMaster (preserves any SOLD / PURCHASE_BILL records).
 */
export function reconcileOpeningSerialsForItem(params: {
  serialNumbers: SerialNumberRecord[];
  item: ItemMaster;
  godownId: string;
  godownName: string;
  openingEntries: SerialImeiEntry[];
}): SerialNumberRecord[] {
  const { serialNumbers, item, godownId, godownName, openingEntries } = params;
  const kept = (serialNumbers || []).filter(
    (r) => !(r.itemId === item.id && r.sourceType === 'OPENING_STOCK' && r.status === 'IN_STOCK')
  );
  const existingSoldTokens = new Set<string>(
    kept
      .filter((r) => r.itemId === item.id && r.status === 'SOLD')
      .flatMap((r) => extractSerialTokens(r))
  );

  const added: SerialNumberRecord[] = [];
  for (const entry of openingEntries) {
    const primary = normalizeSerialToken(entry.imei1) || normalizeSerialToken(entry.serialNumber);
    if (!primary) continue;
    const imei2 = normalizeSerialToken(entry.imei2) || undefined;
    const sn = normalizeSerialToken(entry.serialNumber) || undefined;
    const tokens = extractSerialTokens({ imei1: primary, imei2, serialNumber: sn });
    if (tokens.some((t) => existingSoldTokens.has(t))) continue;
    added.push({
      id: entry.id || `ser_open_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      itemId: item.id,
      itemName: item.name,
      itemCode: item.code,
      brand: item.brand,
      modelVariant: item.modelVariant,
      imei1: primary,
      imei2,
      serialNumber: sn && sn !== primary ? sn : undefined,
      godownId,
      godownName,
      status: 'IN_STOCK',
      sourceType: 'OPENING_STOCK',
      purchaseDate: new Date().toISOString().split('T')[0],
      purchaseRate: Number(item.purchasePrice) || 0,
      warrantyMonths: item.warrantyMonths && item.warrantyMonths > 0 ? item.warrantyMonths : undefined,
      createdAt: new Date().toISOString(),
    });
  }

  return [...kept, ...added];
}
