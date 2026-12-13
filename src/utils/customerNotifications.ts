import {
  CustomerNotificationItem,
  DailySyncSlot,
  PlanTier,
  TempScanVaultRecord,
} from '../types';
import { formatSlotLabel, formatSyncTimestamp } from './mobileSummarySync';

const CUSTOMER_NOTIFICATIONS_STORAGE_KEY = 'hv_customer_notifications_v1';
const MAX_STORED_NOTIFICATIONS = 60;

function safeReadStore(): CustomerNotificationItem[] {
  try {
    const ls =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : (globalThis as any)?.localStorage;
    if (!ls || typeof ls.getItem !== 'function') return [];
    const raw = ls.getItem(CUSTOMER_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomerNotificationItem[]) : [];
  } catch {
    return [];
  }
}

function safeWriteStore(items: CustomerNotificationItem[]): void {
  try {
    const ls =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : (globalThis as any)?.localStorage;
    if (!ls || typeof ls.setItem !== 'function') return;
    ls.setItem(
      CUSTOMER_NOTIFICATIONS_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_STORED_NOTIFICATIONS))
    );
  } catch {
    // ignore storage errors
  }
}

export function listCustomerNotifications(): CustomerNotificationItem[] {
  return safeReadStore().sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function getUnreadCustomerNotificationCount(): number {
  return safeReadStore().filter((n) => !n.read).length;
}

export function addCustomerNotification(
  input: Omit<CustomerNotificationItem, 'id' | 'read'>
): CustomerNotificationItem {
  const existing = safeReadStore();
  const duplicate = existing.find((item) => item.dedupeKey === input.dedupeKey);
  if (duplicate) return duplicate;

  const created: CustomerNotificationItem = {
    ...input,
    id: `cn_${input.createdAtMs}_${Math.random().toString(36).slice(2, 7)}`,
    read: false,
  };
  safeWriteStore([created, ...existing]);
  return created;
}

export function markCustomerNotificationRead(id: string): CustomerNotificationItem[] {
  const next = safeReadStore().map((item) =>
    item.id === id ? { ...item, read: true } : item
  );
  safeWriteStore(next);
  return next;
}

export function markAllCustomerNotificationsRead(): CustomerNotificationItem[] {
  const next = safeReadStore().map((item) => ({ ...item, read: true }));
  safeWriteStore(next);
  return next;
}

export function dismissCustomerNotification(id: string): CustomerNotificationItem[] {
  const next = safeReadStore().filter((item) => item.id !== id);
  safeWriteStore(next);
  return next;
}

export function clearAllCustomerNotifications(): void {
  safeWriteStore([]);
}

export function recordDailySyncNotification(params: {
  status: 'SYNCED' | 'SKIPPED_OFFLINE';
  slot: DailySyncSlot | 'MANUAL';
  atMs?: number;
  dateKey?: string;
}): CustomerNotificationItem {
  const atMs = params.atMs ?? Date.now();
  const d = new Date(atMs);
  const dateKey =
    params.dateKey ||
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const slotText = formatSlotLabel(params.slot, false);
  const slotTextHi = formatSlotLabel(params.slot, true);
  const formattedTime = formatSyncTimestamp(atMs);

  if (params.status === 'SYNCED') {
    const dedupeKey =
      params.slot === 'MANUAL'
        ? `sync_manual_${Math.floor(atMs / 60000)}`
        : `sync_done_${dateKey}_${params.slot}`;
    return addCustomerNotification({
      dedupeKey,
      category: 'SYNC_DONE',
      title: `Mobile Sync Completed (${slotText})`,
      titleHi: `मोबाइल सिंक पूर्ण (${slotTextHi})`,
      message: `Daily summary synced to your mobile view at ${formattedTime}.`,
      messageHi: `दैनिक सारांश ${formattedTime} पर मोबाइल व्यू में सिंक हो गया।`,
      createdAtMs: atMs,
      actionType: 'SYNC_NOW',
    });
  }

  return addCustomerNotification({
    dedupeKey: `sync_offline_${dateKey}_${params.slot}`,
    category: 'SYNC_SKIPPED_OFFLINE',
    title: `Scheduled Sync Skipped — Offline (${slotText})`,
    titleHi: `सिंक स्किप — इंटरनेट ऑफ़लाइन (${slotTextHi})`,
    message: `The ${slotText} mobile summary sync was skipped because internet/cloud sync was offline. Desktop billing stays unaffected.`,
    messageHi: `इंटरनेट/क्लाउड ऑफ़लाइन होने से ${slotTextHi} मोबाइल सिंक स्किप हो गया। डेस्कटॉप बिलिंग सामान्य रूप से चालू है।`,
    createdAtMs: atMs,
    actionType: 'SYNC_NOW',
  });
}

/**
 * Emits a 2-hour advance warning notification before temporary scanned PDFs auto-delete.
 */
export function syncScanExpiringNotifications(
  expiringScans: TempScanVaultRecord[],
  nowMs: number = Date.now()
): CustomerNotificationItem[] {
  const emitted: CustomerNotificationItem[] = [];
  for (const scan of expiringScans) {
    if (!scan.expiresAtMs || scan.expiresAtMs <= nowMs) continue;
    const minsLeft = Math.max(1, Math.ceil((scan.expiresAtMs - nowMs) / 60000));
    const timeDesc =
      minsLeft >= 60
        ? `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m`
        : `${minsLeft}m`;
    const item = addCustomerNotification({
      dedupeKey: `scan_exp_2h_${scan.id}`,
      category: 'SCAN_EXPIRING_2H',
      title: 'Temp Scan Auto-Deletes Soon (< 2 hrs)',
      titleHi: 'स्कैन फाइल 2 घंटे में स्वतः डिलीट होगी',
      message: `"${scan.fileName}" will auto-delete in ${timeDesc}. Your ledger entries remain safe — save a local copy if needed.`,
      messageHi: `"${scan.fileName}" ${timeDesc} में स्वतः हट जाएगी। आपकी लेजर एंट्री सुरक्षित हैं — जरूरत हो तो कॉपी सेव करें।`,
      createdAtMs: nowMs,
      actionType: scan.source === 'BANK_STATEMENT' ? 'OPEN_BANK_SCAN' : 'OPEN_PURCHASE_SCAN',
      meta: { scanId: scan.id },
    });
    emitted.push(item);
  }
  return emitted;
}

/**
 * Emits 1-Year Free Mobile View & AMC renewal reminders (30d, 7d, 1d, and expired) without spamming.
 */
export function syncAmcExpiryNotifications(params: {
  amcExpiresAt?: number;
  planTier: PlanTier;
  isCommercialActive: boolean;
  nowMs?: number;
}): CustomerNotificationItem[] {
  if (!params.isCommercialActive || !params.amcExpiresAt) return [];
  const nowMs = params.nowMs ?? Date.now();
  const diffMs = params.amcExpiresAt - nowMs;
  const daysLeft = Math.ceil(diffMs / 86400000);
  const amcTag = String(params.amcExpiresAt);
  const planName =
    params.planTier === 'ENTERPRISE_CA'
      ? 'Enterprise & CA'
      : params.planTier === 'BUSINESS_PRO'
        ? 'Business Pro'
        : 'Starter Edition';

  if (diffMs <= 0) {
    return [
      addCustomerNotification({
        dedupeKey: `amc_expired_${amcTag}`,
        category: 'AMC_EXPIRED',
        title: 'Optional Annual AMC Expired — Desktop Billing Active',
        titleHi: 'वार्षिक AMC समाप्त — डेस्कटॉप बिलिंग 100% चालू है',
        message: `Your 1-Year Free Mobile View & AMC for ${planName} expired. Desktop offline billing remains active forever; renew AMC to resume Mobile Sync & AI Scanner.`,
        messageHi: `${planName} की 1-वर्षीय फ्री मोबाइल व्यू/AMC समाप्त हो गई है। डेस्कटॉप बिलिंग हमेशा चालू रहेगी; मोबाइल सिंक व AI स्कैनर हेतु AMC नवीनीकरण करें।`,
        createdAtMs: nowMs,
        actionType: 'OPEN_RENEW_AMC',
      }),
    ];
  }

  let bucket: string | null = null;
  if (daysLeft <= 1) bucket = '1d';
  else if (daysLeft <= 7) bucket = '7d';
  else if (daysLeft <= 30) bucket = '30d';

  if (!bucket) return [];

  return [
    addCustomerNotification({
      dedupeKey: `amc_warn_${bucket}_${amcTag}`,
      category: 'AMC_EXPIRY_REMINDER',
      title: `Free Mobile View & AMC Expires in ${daysLeft} Day${daysLeft === 1 ? '' : 's'}`,
      titleHi: `फ्री मोबाइल व्यू व AMC ${daysLeft} दिन में समाप्त होगी`,
      message: `Your 1st-Year Free Cloud Sync & Mobile View (${planName}) expires in ${daysLeft} day(s). Optional AMC renewal keeps Mobile Sync & AI Scanner active.`,
      messageHi: `आपका 1-वर्षीय फ्री क्लाउड सिंक व मोबाइल व्यू (${planName}) ${daysLeft} दिन में समाप्त होगा। डेस्कटॉप बिलिंग हमेशा नि:शुल्क चालू रहेगी।`,
      createdAtMs: nowMs,
      actionType: 'OPEN_RENEW_AMC',
    }),
  ];
}
