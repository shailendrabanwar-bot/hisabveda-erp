import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  OperationType,
  pauseFirestoreForQuota,
} from '../lib/firebase';
import {
  AppData,
  DailySyncSlot,
  MobileDailySummary,
  MobileSummaryLowStockItem,
  MobileSummaryPartyBalance,
} from '../types';
import { getCashLedgers, getBankLedgers } from './accounting';
import { isCloudAuthVerifiedUser, logFirestoreError } from './cloudSync';

export const DAILY_SYNC_SLOTS: readonly DailySyncSlot[] = ['10:30', '13:30', '16:30', '19:30', '22:00'];
export const MAX_MANUAL_SYNCS_PER_HOUR = 4;

const MOBILE_SUMMARY_CACHE_KEY = 'hv_mobile_daily_summary_cache_v1';
const DAILY_SLOT_LOG_STORAGE_KEY = 'hv_mobile_sync_slots_log_v1';
const MANUAL_SYNC_HITS_STORAGE_KEY = 'hv_mobile_manual_sync_hits_v1';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function safeReadLs(key: string): string | null {
  try {
    const ls =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : (globalThis as any)?.localStorage;
    if (!ls || typeof ls.getItem !== 'function') return null;
    return ls.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteLs(key: string, val: string): void {
  try {
    const ls =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : (globalThis as any)?.localStorage;
    if (!ls || typeof ls.setItem !== 'function') return;
    ls.setItem(key, val);
  } catch {
    // ignore storage errors
  }
}

/**
 * Formats epoch ms as "DD MMM, hh:mm A" (e.g. "12 Dec, 01:30 PM").
 */
export function formatSyncTimestamp(ms?: number | null): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return 'Not synced yet';
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, '0');
  const mmm = SHORT_MONTHS[d.getMonth()] || 'Jan';
  const rawHour = d.getHours();
  const ampm = rawHour >= 12 ? 'PM' : 'AM';
  const hh12 = rawHour % 12 === 0 ? 12 : rawHour % 12;
  const hh = String(hh12).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd} ${mmm}, ${hh}:${mm} ${ampm}`;
}

export function formatSlotLabel(slot: DailySyncSlot | 'MANUAL', isHindi = false): string {
  if (slot === 'MANUAL') return isHindi ? 'मैन्युअल सिंक' : 'Manual Sync';
  const [hStr, mStr] = slot.split(':');
  const hNum = Number(hStr);
  const ampm = hNum >= 12 ? 'PM' : 'AM';
  const hh = String(hNum % 12 === 0 ? 12 : hNum % 12).padStart(2, '0');
  return `${hh}:${mStr} ${ampm}`;
}

export function getLocalDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function readHandledSlotsForToday(nowDate: Date = new Date()): Record<string, string> {
  const todayKey = getLocalDateKey(nowDate);
  try {
    const raw = safeReadLs(DAILY_SLOT_LOG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.dateKey !== todayKey || typeof parsed.slots !== 'object') {
      return {};
    }
    return parsed.slots as Record<string, string>;
  } catch {
    return {};
  }
}

export function markDailySyncSlotHandled(
  slot: DailySyncSlot,
  status: 'SYNCED' | 'SKIPPED_OFFLINE',
  nowDate: Date = new Date()
): void {
  const todayKey = getLocalDateKey(nowDate);
  const existing = readHandledSlotsForToday(nowDate);
  const next = {
    dateKey: todayKey,
    slots: {
      ...existing,
      [slot]: `${status}@${nowDate.getTime()}`,
    },
  };
  safeWriteLs(DAILY_SLOT_LOG_STORAGE_KEY, JSON.stringify(next));
}

/**
 * Returns the latest scheduled sync slot (10:30, 13:30, 16:30, 19:30, 22:00)
 * whose time has arrived today and has not yet been handled today.
 */
export function getDueDailySyncSlot(
  nowDate: Date = new Date(),
  handledSlotsOverride?: Record<string, string>
): DailySyncSlot | null {
  const handled = handledSlotsOverride ?? readHandledSlotsForToday(nowDate);
  const currentMins = nowDate.getHours() * 60 + nowDate.getMinutes();

  let latestHandledIdx = -1;
  DAILY_SYNC_SLOTS.forEach((slot, idx) => {
    if (handled[slot]) latestHandledIdx = idx;
  });

  let dueSlot: DailySyncSlot | null = null;
  DAILY_SYNC_SLOTS.forEach((slot, idx) => {
    if (idx <= latestHandledIdx) return;
    const [hh, mm] = slot.split(':').map(Number);
    const slotMins = hh * 60 + mm;
    if (currentMins >= slotMins && !handled[slot]) {
      dueSlot = slot;
    }
  });
  return dueSlot;
}

export function getNextScheduledSyncSlotLabel(nowDate: Date = new Date()): string {
  const currentMins = nowDate.getHours() * 60 + nowDate.getMinutes();
  for (const slot of DAILY_SYNC_SLOTS) {
    const [hh, mm] = slot.split(':').map(Number);
    if (hh * 60 + mm > currentMins) {
      return formatSlotLabel(slot);
    }
  }
  return `Tomorrow ${formatSlotLabel(DAILY_SYNC_SLOTS[0])}`;
}

function readManualSyncHits(nowMs: number): number[] {
  try {
    const raw = safeReadLs(MANUAL_SYNC_HITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const oneHourAgo = nowMs - 3600 * 1000;
    return parsed
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n > oneHourAgo && n <= nowMs + 60000);
  } catch {
    return [];
  }
}

export function canManualSyncNow(nowMs: number = Date.now()): {
  allowed: boolean;
  remainingThisHour: number;
  usedThisHour: number;
  retryAfterMinutes: number;
} {
  const recent = readManualSyncHits(nowMs).sort((a, b) => a - b);
  const usedThisHour = recent.length;
  const remainingThisHour = Math.max(0, MAX_MANUAL_SYNCS_PER_HOUR - usedThisHour);
  if (usedThisHour < MAX_MANUAL_SYNCS_PER_HOUR) {
    return {
      allowed: true,
      remainingThisHour,
      usedThisHour,
      retryAfterMinutes: 0,
    };
  }
  const oldest = recent[0];
  const retryMs = Math.max(60000, oldest + 3600 * 1000 - nowMs);
  return {
    allowed: false,
    remainingThisHour: 0,
    usedThisHour,
    retryAfterMinutes: Math.ceil(retryMs / 60000),
  };
}

export function recordManualSyncAttempt(nowMs: number = Date.now()): void {
  const recent = readManualSyncHits(nowMs);
  recent.push(nowMs);
  safeWriteLs(MANUAL_SYNC_HITS_STORAGE_KEY, JSON.stringify(recent.slice(-20)));
}

/**
 * Builds an ultra-lightweight (<50 KB) Daily Summary JSON containing only aggregate
 * metrics, low-stock alerts, and 90-day party balances so Firebase Spark Plan stays at ~0 cost.
 */
export function buildDailySummaryPayload(
  data: AppData,
  options: {
    companyId: string;
    fyLabel: string;
    deviceId: string;
    slot: DailySyncSlot | 'MANUAL';
    nowMs?: number;
  }
): MobileDailySummary {
  const nowMs = options.nowMs ?? Date.now();
  const todayIso = getLocalDateKey(new Date(nowMs));
  const cutoff90dMs = nowMs - 90 * 86400000;
  const cutoff90dIso = getLocalDateKey(new Date(cutoff90dMs));

  const invoices = (data.invoices || []).filter((inv) => inv.status !== 'CANCELLED' && inv.invoiceType !== 'DELIVERY_CHALLAN');
  const purchases = data.purchaseInvoices || [];

  const salesTotalToday = Math.round(
    invoices
      .filter((inv) => (inv.date || '').slice(0, 10) === todayIso)
      .reduce((sum, inv) => sum + Number(inv.grandTotal || 0), 0) * 100
  ) / 100;

  const salesTotalFy = Math.round(
    invoices.reduce((sum, inv) => sum + Number(inv.grandTotal || 0), 0) * 100
  ) / 100;

  const purchasesTotalToday = Math.round(
    purchases
      .filter((pb) => (pb.date || '').slice(0, 10) === todayIso)
      .reduce((sum, pb) => sum + Number(pb.grandTotal || 0), 0) * 100
  ) / 100;

  const purchasesTotalFy = Math.round(
    purchases.reduce((sum, pb) => sum + Number(pb.grandTotal || 0), 0) * 100
  ) / 100;

  // Cash & Bank ledger net balances from accounts + vouchers
  const cashLedgers = getCashLedgers(data);
  const bankLedgers = getBankLedgers(data);
  const ledgerNetMap = new Map<string, number>();

  for (const acc of data.accounts || []) {
    const sign = acc.balanceType === 'CR' ? -1 : 1;
    ledgerNetMap.set(acc.id, Number(acc.openingBalance || 0) * sign);
  }
  for (const vch of data.vouchers || []) {
    if (Array.isArray(vch.entries)) {
      for (const line of vch.entries) {
        const prev = ledgerNetMap.get(line.accountId) || 0;
        const delta = Number(line.debit || 0) - Number(line.credit || 0);
        ledgerNetMap.set(line.accountId, prev + delta);
      }
    }
  }
  for (const inv of invoices) {
    if ((inv.amountPaid || 0) > 0 && inv.paymentAccountId) {
      const prev = ledgerNetMap.get(inv.paymentAccountId) || 0;
      ledgerNetMap.set(inv.paymentAccountId, prev + Number(inv.amountPaid || 0));
    }
  }
  for (const pb of purchases) {
    if ((pb.amountPaid || 0) > 0 && pb.paymentAccountId) {
      const prev = ledgerNetMap.get(pb.paymentAccountId) || 0;
      ledgerNetMap.set(pb.paymentAccountId, prev - Number(pb.amountPaid || 0));
    }
  }

  const cashBalance = Math.round(
    cashLedgers.reduce((sum, acc) => sum + (ledgerNetMap.get(acc.id) ?? Number(acc.openingBalance || 0)), 0) * 100
  ) / 100;
  const bankBalance = Math.round(
    bankLedgers.reduce((sum, acc) => sum + (ledgerNetMap.get(acc.id) ?? Number(acc.openingBalance || 0)), 0) * 100
  ) / 100;

  // Party receivables / payables and 90-day party balances
  const partyRunning = new Map<
    string,
    { netReceivable: number; lastTxDate: string }
  >();

  for (const party of data.parties || []) {
    const ob = Number(party.openingBalance || 0);
    const signedOb = party.openingBalanceType === 'CR' ? -ob : ob;
    partyRunning.set(party.id, { netReceivable: signedOb, lastTxDate: '' });
  }

  for (const inv of invoices) {
    if (!inv.partyId) continue;
    const prev = partyRunning.get(inv.partyId) || { netReceivable: 0, lastTxDate: '' };
    const dueDelta = Number(inv.grandTotal || 0) - Number(inv.amountPaid || 0);
    const invDate = (inv.date || '').slice(0, 10);
    partyRunning.set(inv.partyId, {
      netReceivable: prev.netReceivable + dueDelta,
      lastTxDate: invDate > prev.lastTxDate ? invDate : prev.lastTxDate,
    });
  }

  for (const pb of purchases) {
    if (!pb.partyId) continue;
    const prev = partyRunning.get(pb.partyId) || { netReceivable: 0, lastTxDate: '' };
    const payableDelta = Number(pb.grandTotal || 0) - Number(pb.amountPaid || 0);
    const pbDate = (pb.date || '').slice(0, 10);
    partyRunning.set(pb.partyId, {
      netReceivable: prev.netReceivable - payableDelta,
      lastTxDate: pbDate > prev.lastTxDate ? pbDate : prev.lastTxDate,
    });
  }

  for (const note of data.debitCreditNotes || []) {
    if (!note.partyId) continue;
    const prev = partyRunning.get(note.partyId) || { netReceivable: 0, lastTxDate: '' };
    const amt = Number(note.grandTotal || 0);
    const delta = note.type === 'CREDIT_NOTE' ? -amt : amt;
    const noteDate = (note.date || '').slice(0, 10);
    partyRunning.set(note.partyId, {
      netReceivable: prev.netReceivable + delta,
      lastTxDate: noteDate > prev.lastTxDate ? noteDate : prev.lastTxDate,
    });
  }

  let receivablesTotal = 0;
  let payablesTotal = 0;
  const partyBalances90d: MobileSummaryPartyBalance[] = [];

  for (const party of data.parties || []) {
    const stat = partyRunning.get(party.id) || { netReceivable: 0, lastTxDate: '' };
    const rounded = Math.round(stat.netReceivable * 100) / 100;
    if (rounded > 0.01) receivablesTotal += rounded;
    else if (rounded < -0.01) payablesTotal += Math.abs(rounded);

    const activeIn90d = Boolean(stat.lastTxDate && stat.lastTxDate >= cutoff90dIso);
    const hasBalance = Math.abs(rounded) >= 1;
    if (activeIn90d || hasBalance) {
      partyBalances90d.push({
        id: String(party.id).slice(0, 80),
        name: String(party.name || 'Party').slice(0, 120),
        type: party.type || 'CUSTOMER',
        ...(party.phone ? { phone: String(party.phone).slice(0, 24) } : {}),
        balance: Math.abs(rounded),
        balanceType: rounded > 0.01 ? 'RECEIVABLE' : rounded < -0.01 ? 'PAYABLE' : 'SETTLED',
        ...(stat.lastTxDate ? { lastTxDate: stat.lastTxDate } : {}),
      });
    }
  }

  partyBalances90d.sort((a, b) => b.balance - a.balance);

  const allLowStock = (data.items || []).filter(
    (item) => Number(item.currentStock || 0) <= Number(item.minStockLevel ?? item.minStockAlert ?? 5)
  );

  const lowStockItems: MobileSummaryLowStockItem[] = allLowStock
    .slice(0, 50)
    .map((item) => ({
      id: String(item.id).slice(0, 80),
      name: String(item.name || 'Item').slice(0, 120),
      currentStock: Number(item.currentStock || 0),
      minStockLevel: Number(item.minStockLevel ?? item.minStockAlert ?? 5),
      unit: String(item.unit || 'PCS').slice(0, 24),
    }));

  return {
    companyId: options.companyId.slice(0, 128),
    companyName: String(data.company?.name || 'My Business').slice(0, 140),
    currency: String(data.company?.currency || 'INR').slice(0, 12),
    fyLabel: String(options.fyLabel || 'FY 2026-27').slice(0, 40),
    syncSlot: options.slot,
    syncedAtMs: nowMs,
    syncedAtIso: new Date(nowMs).toISOString(),
    lastSyncedFormatted: formatSyncTimestamp(nowMs),
    updatedAtMs: nowMs,
    updatedByDevice: String(options.deviceId || 'DESKTOP').slice(0, 80),
    salesTotalToday,
    salesTotalFy,
    purchasesTotalToday,
    purchasesTotalFy,
    cashBalance,
    bankBalance,
    receivablesTotal: Math.round(receivablesTotal * 100) / 100,
    payablesTotal: Math.round(payablesTotal * 100) / 100,
    lowStockCount: allLowStock.length,
    lowStockItems,
    partyBalances90d: partyBalances90d.slice(0, 200),
  };
}

export function getCachedMobileDailySummary(): MobileDailySummary | null {
  try {
    const raw = safeReadLs(MOBILE_SUMMARY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as MobileDailySummary) : null;
  } catch {
    return null;
  }
}

export function saveCachedMobileDailySummary(summary: MobileDailySummary): void {
  safeWriteLs(MOBILE_SUMMARY_CACHE_KEY, JSON.stringify(summary));
}

export async function pushMobileDailySummaryToCloud(
  companyId: string,
  summary: MobileDailySummary
): Promise<boolean> {
  saveCachedMobileDailySummary(summary);
  if (isFirestoreQuotaPaused()) return false;
  const currentUser = auth.currentUser;
  if (!currentUser || !isCloudAuthVerifiedUser(currentUser)) return false;

  const targetCompanyId =
    !companyId || companyId === 'cmp_1' || companyId === 'default' || !/^cmp_[a-zA-Z0-9_-]{8,}$/.test(companyId)
      ? `cmp_${currentUser.uid}`
      : companyId;
  const normalizedSummary: MobileDailySummary =
    summary.companyId === targetCompanyId ? summary : { ...summary, companyId: targetCompanyId };
  saveCachedMobileDailySummary(normalizedSummary);

  const path = `companies/${targetCompanyId}/mobileSync/dailySummary`;
  try {
    await setDoc(doc(db, 'companies', targetCompanyId, 'mobileSync', 'dailySummary'), normalizedSummary);
    return true;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
    }
    logFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function fetchMobileDailySummaryFromCloud(
  companyId: string
): Promise<MobileDailySummary | null> {
  if (isFirestoreQuotaPaused()) {
    return getCachedMobileDailySummary();
  }
  const currentUser = auth.currentUser;
  if (!currentUser || !isCloudAuthVerifiedUser(currentUser)) {
    return getCachedMobileDailySummary();
  }

  const targetCompanyId =
    !companyId || companyId === 'cmp_1' || companyId === 'default' || !/^cmp_[a-zA-Z0-9_-]{8,}$/.test(companyId)
      ? `cmp_${currentUser.uid}`
      : companyId;
  const path = `companies/${targetCompanyId}/mobileSync/dailySummary`;
  try {
    const snap = await getDoc(doc(db, 'companies', targetCompanyId, 'mobileSync', 'dailySummary'));
    if (!snap.exists()) return getCachedMobileDailySummary();
    const summary = snap.data() as MobileDailySummary;
    saveCachedMobileDailySummary(summary);
    return summary;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
    }
    logFirestoreError(err, OperationType.GET, path);
    return getCachedMobileDailySummary();
  }
}
