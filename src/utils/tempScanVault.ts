import { TempScanVaultRecord } from '../types';

export const TEMP_SCAN_AUTO_DELETE_WARNING =
  'Raw PDF/Scan files auto-delete after 24 hours for speed and privacy. Your accounting entries remain permanently safe. Save a local copy if needed.';

export const TEMP_SCAN_AUTO_DELETE_WARNING_HI =
  'गोपनीयता और तेज़ गति के लिए स्कैन की गई Raw PDF/फ़ोटो फाइलें 24 घंटे बाद स्वतः हट जाती हैं। आपकी अकाउंटिंग एंट्री स्थायी रूप से सुरक्षित रहती हैं। आवश्यकता हो तो लोकल कॉपी सेव कर लें।';

export const TEMP_SCAN_TTL_MS = 24 * 3600 * 1000;
export const TEMP_SCAN_EXPIRY_WARNING_WINDOW_MS = 2 * 3600 * 1000;

const TEMP_SCAN_META_STORAGE_KEY = 'hv_temp_scan_vault_meta_v1';
const IDB_DB_NAME = 'hv_temp_scans_v1';
const IDB_STORE_NAME = 'scans';

const memoryBlobVault = new Map<string, Blob>();

function safeReadMetaStore(): TempScanVaultRecord[] {
  try {
    const ls =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : (globalThis as any)?.localStorage;
    if (!ls || typeof ls.getItem !== 'function') return [];
    const raw = ls.getItem(TEMP_SCAN_META_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TempScanVaultRecord[]) : [];
  } catch {
    return [];
  }
}

function safeWriteMetaStore(records: TempScanVaultRecord[]): void {
  try {
    const ls =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : (globalThis as any)?.localStorage;
    if (!ls || typeof ls.setItem !== 'function') return;
    ls.setItem(TEMP_SCAN_META_STORAGE_KEY, JSON.stringify(records.slice(0, 50)));
  } catch {
    // ignore storage errors
  }
}

function openScanIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putBlobInVault(id: string, blob?: Blob): Promise<void> {
  if (!blob) return;
  memoryBlobVault.set(id, blob);
  const idb = await openScanIdb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).put({ id, blob });
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      try {
        idb.close();
      } catch {
        // ignore
      }
      resolve();
    }
  });
}

async function getBlobFromVault(id: string): Promise<Blob | null> {
  const mem = memoryBlobVault.get(id);
  if (mem) return mem;
  const idb = await openScanIdb();
  if (!idb) return null;
  return new Promise<Blob | null>((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE_NAME, 'readonly');
      const req = tx.objectStore(IDB_STORE_NAME).get(id);
      req.onsuccess = () => {
        const res = req.result as { id: string; blob?: Blob } | undefined;
        idb.close();
        resolve(res?.blob || null);
      };
      req.onerror = () => {
        idb.close();
        resolve(null);
      };
    } catch {
      try {
        idb.close();
      } catch {
        // ignore
      }
      resolve(null);
    }
  });
}

async function deleteBlobFromVault(id: string): Promise<void> {
  memoryBlobVault.delete(id);
  const idb = await openScanIdb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE_NAME, 'readwrite');
      tx.objectStore(IDB_STORE_NAME).delete(id);
      tx.oncomplete = () => {
        idb.close();
        resolve();
      };
      tx.onerror = () => {
        idb.close();
        resolve();
      };
    } catch {
      try {
        idb.close();
      } catch {
        // ignore
      }
      resolve();
    }
  });
}

export interface StoreTempScanInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  source: 'PURCHASE_SCAN' | 'BANK_STATEMENT';
  blob?: Blob;
  nowMs?: number;
}

/**
 * Stores raw uploaded PDF/scan strictly locally (IndexedDB + memory).
 * Zero Firebase Storage uploads, zero Spark plan cost.
 */
export async function storeTempScanFile(input: StoreTempScanInput): Promise<TempScanVaultRecord> {
  const nowMs = input.nowMs ?? Date.now();
  const id = `scan_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
  const record: TempScanVaultRecord = {
    id,
    fileName: (input.fileName || 'scanned-document.pdf').slice(0, 180),
    mimeType: input.mimeType || 'application/pdf',
    sizeBytes: Math.max(0, Number(input.sizeBytes || 0)),
    source: input.source,
    createdAtMs: nowMs,
  };

  await putBlobInVault(id, input.blob);
  const existing = safeReadMetaStore();
  safeWriteMetaStore([record, ...existing]);
  return record;
}

/**
 * Starts the 24-hour auto-delete countdown once AI saves the extracted entries to the ledger.
 */
export function markTempScanSavedToLedger(
  scanId: string,
  nowMs: number = Date.now()
): TempScanVaultRecord | null {
  if (!scanId) return null;
  const existing = safeReadMetaStore();
  let updatedRecord: TempScanVaultRecord | null = null;
  const next = existing.map((rec) => {
    if (rec.id !== scanId) return rec;
    updatedRecord = {
      ...rec,
      savedToLedgerAtMs: nowMs,
      expiresAtMs: nowMs + TEMP_SCAN_TTL_MS,
    };
    return updatedRecord;
  });
  if (updatedRecord) {
    safeWriteMetaStore(next);
  }
  return updatedRecord;
}

export function listActiveTempScans(
  source?: 'PURCHASE_SCAN' | 'BANK_STATEMENT',
  nowMs: number = Date.now()
): TempScanVaultRecord[] {
  return safeReadMetaStore()
    .filter((rec) => {
      if (source && rec.source !== source) return false;
      if (typeof rec.expiresAtMs === 'number' && rec.expiresAtMs <= nowMs) return false;
      return true;
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function getTempScansExpiringWithinWindow(
  windowMs: number = TEMP_SCAN_EXPIRY_WARNING_WINDOW_MS,
  nowMs: number = Date.now()
): TempScanVaultRecord[] {
  return safeReadMetaStore().filter((rec) => {
    if (typeof rec.expiresAtMs !== 'number') return false;
    const remaining = rec.expiresAtMs - nowMs;
    return remaining > 0 && remaining <= windowMs;
  });
}

export async function purgeExpiredTempScans(
  nowMs: number = Date.now()
): Promise<TempScanVaultRecord[]> {
  const existing = safeReadMetaStore();
  const expired: TempScanVaultRecord[] = [];
  const active: TempScanVaultRecord[] = [];

  for (const rec of existing) {
    if (typeof rec.expiresAtMs === 'number' && rec.expiresAtMs <= nowMs) {
      expired.push(rec);
    } else {
      active.push(rec);
    }
  }

  if (expired.length > 0) {
    safeWriteMetaStore(active);
    await Promise.all(expired.map((rec) => deleteBlobFromVault(rec.id)));
  }

  return expired;
}

export async function deleteTempScanById(scanId: string): Promise<boolean> {
  const existing = safeReadMetaStore();
  const next = existing.filter((r) => r.id !== scanId);
  if (next.length === existing.length) return false;
  safeWriteMetaStore(next);
  await deleteBlobFromVault(scanId);
  return true;
}

export async function purgeTempScansBySource(
  source: 'PURCHASE_SCAN' | 'BANK_STATEMENT',
  keepScanId?: string
): Promise<number> {
  const existing = safeReadMetaStore();
  const toDelete: TempScanVaultRecord[] = [];
  const remaining: TempScanVaultRecord[] = [];

  for (const rec of existing) {
    if (rec.source === source && (!keepScanId || rec.id !== keepScanId)) {
      toDelete.push(rec);
    } else {
      remaining.push(rec);
    }
  }

  if (toDelete.length === 0) return 0;
  safeWriteMetaStore(remaining);
  await Promise.all(toDelete.map((rec) => deleteBlobFromVault(rec.id)));
  return toDelete.length;
}

export async function clearAllTempScans(
  source?: 'PURCHASE_SCAN' | 'BANK_STATEMENT'
): Promise<number> {
  if (source) {
    return purgeTempScansBySource(source);
  }
  const existing = safeReadMetaStore();
  safeWriteMetaStore([]);
  memoryBlobVault.clear();
  await Promise.all(existing.map((rec) => deleteBlobFromVault(rec.id)));

  const idb = await openScanIdb();
  if (idb) {
    await new Promise<void>((resolve) => {
      try {
        const tx = idb.transaction(IDB_STORE_NAME, 'readwrite');
        tx.objectStore(IDB_STORE_NAME).clear();
        tx.oncomplete = () => {
          idb.close();
          resolve();
        };
        tx.onerror = () => {
          idb.close();
          resolve();
        };
      } catch {
        try {
          idb.close();
        } catch {
          // ignore
        }
        resolve();
      }
    });
  }
  return existing.length;
}

export async function downloadTempScanCopy(scanId: string): Promise<boolean> {
  const existing = safeReadMetaStore();
  const rec = existing.find((r) => r.id === scanId);
  if (!rec) return false;
  const blob = await getBlobFromVault(scanId);
  if (!blob || typeof document === 'undefined' || typeof URL === 'undefined') {
    return false;
  }

  try {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = rec.fileName || 'scanned-copy.pdf';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }, 1500);
    return true;
  } catch {
    return false;
  }
}

export function formatRemainingTimeShort(
  expiresAtMs?: number,
  nowMs: number = Date.now(),
  isHindi = false
): string {
  if (!expiresAtMs) {
    return isHindi ? 'लेजर सेव की प्रतीक्षा में' : 'Pending Ledger Save';
  }
  const diff = Math.max(0, expiresAtMs - nowMs);
  if (diff === 0) return isHindi ? 'समाप्त हो रहा है...' : 'Expiring now';
  const totalMinutes = Math.ceil(diff / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours >= 1) {
    return isHindi ? `${hours} घंटे ${mins} मि. शेष` : `${hours}h ${mins}m left`;
  }
  return isHindi ? `${mins} मिनट शेष` : `${mins}m left`;
}
