import { APP_VERSION_TAG } from './version';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  buildFirestoreErrorInfo,
  OperationType,
  firestoreQuotaPaused,
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  pauseFirestoreForQuota,
} from '../lib/firebase';
import {
  AppData,
  CompanyDetails,
  LicenseInfo,
  PlanTier,
  RegisteredDeviceEntry,
  SocietyComplaint,
  SocietyMaintenanceBill,
  SocietyMaintenanceHead,
  SocietyNotice,
  SocietyReceipt,
  SocietySettings,
  SocietyUnit,
  SocietyWing,
  UserProfile,
} from '../types';
import {
  extractCompanyStoreSnapshot,
  getActiveCompanyId,
  getStorageKey,
  getStorageMode,
  hasCompanyStoreData,
  loadCompanyStoreFromLocalStorage,
  saveAppData,
  saveCompanyStoreToLocalStorage,
} from './storage';
import { DEFAULT_SOCIETY_SETTINGS } from './societyManagement';
import {
  getBrowserDeviceType,
  getOrGenerateMachineId,
  isMobileMachineId,
  mergeRegisteredDevices,
  ONE_YEAR_AMC_MS,
  parseAndVerifySignedLicense,
  resolveEditionFromPayload,
  resolveLicenseMaxDevices,
  resolveValidityFromPayload,
  toPlanTier,
} from './license';
import { isSuperAdminIdentity } from './rbac';

export type CloudSyncStatus = 'connected' | 'syncing' | 'offline' | 'local' | 'error';

export { OperationType as FirestoreOperationType };
export type { FirestoreErrorInfo } from '../lib/firebase';

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  if (isFirestoreQuotaError(error)) {
    void pauseFirestoreForQuota();
    return buildFirestoreErrorInfo(error, operationType, path);
  }
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  if (!firestoreQuotaPaused && !isFirestoreQuotaPaused()) {
    console.error('Firestore Error:', JSON.stringify(errInfo));
  }
  return errInfo;
}

// Unique device/browser session ID to avoid infinite self-echo loops
const DEVICE_SESSION_ID = (() => {
  if (typeof window === 'undefined') return 'dev_server';
  const fallbackId = 'dev_' + Math.random().toString(36).substring(2, 9);
  try {
    const existing = window.sessionStorage?.getItem('sna_device_session_id');
    if (existing) return existing;
    window.sessionStorage?.setItem('sna_device_session_id', fallbackId);
    return fallbackId;
  } catch {
    return fallbackId;
  }
})();

export const SHARDED_COLLECTION_KEYS = [
  'invoices',
  'vouchers',
  'parties',
  'items',
  'accounts',
  'purchaseInvoices',
  'purchaseOrders',
  'debitCreditNotes',
  'bankStatements',
  'employees',
  'payrolls',
  'budgets',
  'stockAdjustments',
  'godowns',
  'itemBatches',
  'serialNumbers',
  'stockTransfers',
  'societyWings',
  'societyUnits',
  'societyMaintenanceHeads',
  'societyHeads',
  'societyBills',
  'societyReceipts',
  'societyNotices',
  'societyComplaints',
  'bomRecipes',
  'productionBatches',
  'auditLogs',
  'auditVersions',
  'deletedVault',
  'companiesList',
  'companiesStores',
] as const;

export type ShardedCollectionKey = (typeof SHARDED_COLLECTION_KEYS)[number];

const SECONDARY_SHARDED_COLLECTION_KEYS: readonly ShardedCollectionKey[] =
  SHARDED_COLLECTION_KEYS.filter(
    (k) => k !== 'companiesList' && k !== 'companiesStores'
  );

const SOCIETY_SYNC_ARRAY_KEYS = [
  'societyWings',
  'societyUnits',
  'societyMaintenanceHeads',
  'societyHeads',
  'societyBills',
  'societyReceipts',
  'societyNotices',
  'societyComplaints',
] as const;

type SocietySyncArrayKey = (typeof SOCIETY_SYNC_ARRAY_KEYS)[number];

const MAX_ITEMS_PER_SHARD = 150;
const MAX_SHARD_BYTES = 480_000; // Strict margin far below Firestore 1 MB (1,048,576 B) limit
const MAX_BATCH_OPS = 380; // Safely below Firestore 500 write-batch op limit

let lastPushedTimestamp = 0;
let isApplyingRemoteChange = false;

// Incremental diff caches keyed by companyId
const lastPushedShardHashes = new Map<string, Map<string, string>>();
const lastPushedShardManifest = new Map<string, Record<string, number>>();
const lastPushedHeaderHashes = new Map<string, string>();
const lastPushedPayloadHashes = new Map<string, string>();
let lastSyncedMemberSignature = '';

const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(str: string): number {
  if (textEncoder) return textEncoder.encode(str).length;
  return new Blob([str]).size;
}

function hashString(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${input.length}_${(h >>> 0).toString(36)}`;
}

/**
 * Computes a deterministic JSON content hash for an AppData workspace snapshot,
 * stripping volatile timestamps/sync metadata so identical data is never written twice.
 */
export function computeAppDataContentHash(data: AppData, companyId?: string): string {
  try {
    const resolvedId = String(companyId || data.company?.id || '').trim();
    const stablePayload = {
      companyId: resolvedId,
      company: data.company
        ? {
            ...data.company,
            id: resolvedId,
          }
        : null,
      invoices: data.invoices || [],
      purchaseOrders: data.purchaseOrders || [],
      purchaseInvoices: data.purchaseInvoices || [],
      vouchers: data.vouchers || [],
      debitCreditNotes: data.debitCreditNotes || [],
      parties: data.parties || [],
      items: data.items || [],
      accounts: data.accounts || [],
      accountGroups: data.accountGroups || [],
      bankStatements: data.bankStatements || [],
      employees: data.employees || [],
      payrolls: data.payrolls || [],
      budgets: data.budgets || [],
      stockAdjustments: data.stockAdjustments || [],
      godowns: data.godowns || [],
      itemBatches: data.itemBatches || [],
      serialNumbers: data.serialNumbers || [],
      stockTransfers: data.stockTransfers || [],
      societySettings: data.societySettings || null,
      societyWings: data.societyWings || [],
      societyUnits: data.societyUnits || [],
      societyMaintenanceHeads: data.societyMaintenanceHeads || [],
      societyHeads: data.societyHeads || [],
      societyBills: data.societyBills || [],
      societyReceipts: data.societyReceipts || [],
      societyNotices: data.societyNotices || [],
      societyComplaints: data.societyComplaints || [],
      userProfiles: sanitizeUserProfiles(data.userProfiles),
      gstPortalData: data.gstPortalData || {},
      pinRequired: Boolean(data.pinRequired),
      securityPin: String(data.securityPin || '').slice(0, 20),
      standardLedgersSeeded: Boolean(data.standardLedgersSeeded),
    };
    return hashString(JSON.stringify(stablePayload));
  } catch {
    return '';
  }
}

function sanitizeForFirestore<T>(val: T): T {
  if (val === undefined) return undefined as T;
  return JSON.parse(JSON.stringify(val));
}

function sanitizeUserProfiles(profiles?: UserProfile[]): UserProfile[] {
  if (!Array.isArray(profiles)) return [];
  return profiles.slice(0, 200).map((u) => {
    const clean: UserProfile = {
      id: String(u.id || '').slice(0, 128),
      name: String(u.name || '').slice(0, 120),
      role: u.role,
      email: String(u.email || '').slice(0, 200),
      pin: String(u.pin || '').slice(0, 10),
      ...(u.permissions ? { permissions: u.permissions } : {}),
      ...(u.companyId ? { companyId: String(u.companyId).slice(0, 140) } : {}),
    };
    return clean;
  });
}

function sanitizeCompanyHeader(
  company: AppData['company'],
  fallbackCompanyId: string,
  societySettings?: SocietySettings | null
): AppData['company'] {
  const baseCompany: AppData['company'] = company || ({ name: 'Hisab Veda Enterprise' } as AppData['company']);
  const preservedId =
    baseCompany.id && String(baseCompany.id).trim()
      ? String(baseCompany.id).trim()
      : fallbackCompanyId;
  const cloned: AppData['company'] = sanitizeForFirestore({ ...baseCompany, id: preservedId });
  // Keep company logo bounded so root metadata doc stays compact (< 250 KB)
  if (typeof cloned.logoUrl === 'string' && cloned.logoUrl.length > 180_000) {
    cloned.logoUrl = '';
  }
  const resolvedIndustry = cloned.industryType || cloned.industryPreset;
  if (resolvedIndustry) {
    cloned.industryPreset = resolvedIndustry as any;
    cloned.industryType = String(resolvedIndustry);
  }
  if (typeof cloned.societyGstApplicable !== 'boolean' && typeof societySettings?.gstApplicable === 'boolean') {
    cloned.societyGstApplicable = societySettings.gstApplicable;
  }
  return cloned;
}

interface CompanyStoreShardEntry {
  storeKey: string;
  field: string; // '__FULL__' or specific sub-array key when a company store is very large
  chunkIndex: number;
  data: any;
}

function flattenCompaniesStores(
  stores?: { [companyId: string]: Partial<AppData> }
): CompanyStoreShardEntry[] {
  if (!stores || typeof stores !== 'object') return [];
  const result: CompanyStoreShardEntry[] = [];

  for (const [storeKey, storeVal] of Object.entries(stores)) {
    if (!storeVal || typeof storeVal !== 'object') continue;
    const cleanStore = sanitizeForFirestore(storeVal);
    const serialized = JSON.stringify(cleanStore);
    if (utf8ByteLength(serialized) <= 320_000) {
      result.push({ storeKey, field: '__FULL__', chunkIndex: 0, data: cleanStore });
    } else {
      // Split large company stores by array field & byte-bounded slices so every shard fits well under MAX_SHARD_BYTES
      const scalarFields: Record<string, any> = {};
      for (const [k, v] of Object.entries(cleanStore)) {
        if (Array.isArray(v)) {
          let chunk: any[] = [];
          let chunkBytes = 2;
          let chunkIndex = 0;
          const flushArrChunk = () => {
            if (chunk.length === 0) return;
            result.push({
              storeKey,
              field: k,
              chunkIndex: chunkIndex++,
              data: chunk,
            });
            chunk = [];
            chunkBytes = 2;
          };
          for (const item of v) {
            const itemBytes = utf8ByteLength(JSON.stringify(item)) + 1;
            if (chunk.length > 0 && (chunk.length >= 50 || chunkBytes + itemBytes > 160_000)) {
              flushArrChunk();
            }
            chunk.push(item);
            chunkBytes += itemBytes;
          }
          flushArrChunk();
        } else {
          scalarFields[k] = v;
        }
      }
      if (Object.keys(scalarFields).length > 0) {
        result.push({ storeKey, field: '__SCALARS__', chunkIndex: 0, data: scalarFields });
      }
    }
  }
  return result;
}

function rebuildCompaniesStores(
  entries: CompanyStoreShardEntry[]
): { [companyId: string]: Partial<AppData> } {
  const rebuilt: { [companyId: string]: Partial<AppData> } = {};
  for (const entry of entries) {
    if (!entry || !entry.storeKey) continue;
    if (entry.field === '__FULL__') {
      rebuilt[entry.storeKey] = entry.data || {};
    } else if (entry.field === '__SCALARS__') {
      rebuilt[entry.storeKey] = {
        ...(rebuilt[entry.storeKey] || {}),
        ...(entry.data || {}),
      };
    } else {
      const target = (rebuilt[entry.storeKey] = rebuilt[entry.storeKey] || {});
      const prevArr = Array.isArray((target as any)[entry.field]) ? (target as any)[entry.field] : [];
      const addArr = Array.isArray(entry.data) ? entry.data : [];
      (target as any)[entry.field] = [...prevArr, ...addArr];
    }
  }
  return rebuilt;
}

export function buildShardsForCollection(
  collectionKey: ShardedCollectionKey,
  rawItems: any[]
): { shardId: string; shardIndex: number; items: any[]; jsonString: string }[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];

  const shards: { shardId: string; shardIndex: number; items: any[]; jsonString: string }[] = [];
  let currentChunk: any[] = [];
  let currentBytes = 2; // '[]'

  const flushChunk = () => {
    if (currentChunk.length === 0) return;
    const shardIndex = shards.length;
    const shardId = `${collectionKey}_${String(shardIndex).padStart(4, '0')}`;
    const jsonString = JSON.stringify(currentChunk);
    shards.push({ shardId, shardIndex, items: currentChunk, jsonString });
    currentChunk = [];
    currentBytes = 2;
  };

  for (const rawItem of rawItems) {
    const cleanItem = sanitizeForFirestore(rawItem);
    const itemJson = JSON.stringify(cleanItem);
    const itemBytes = utf8ByteLength(itemJson) + 1;

    // Guard against hitting either item count limit or 480 KB byte limit
    if (
      currentChunk.length > 0 &&
      (currentChunk.length >= MAX_ITEMS_PER_SHARD || currentBytes + itemBytes > MAX_SHARD_BYTES)
    ) {
      flushChunk();
    }

    currentChunk.push(cleanItem);
    currentBytes += itemBytes;
  }

  flushChunk();
  return shards;
}

function normSyncKey(value?: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function parseSyncTimestampMs(record: Record<string, any> | undefined | null): number {
  if (!record) return 0;
  const candidates = [record.updatedAtMs, record.updatedAt, record.resolvedAt, record.createdAt];
  for (const c of candidates) {
    if (typeof c === 'number' && Number.isFinite(c) && c > 0) return c;
    if (typeof c === 'string' && c.trim()) {
      const parsed = Date.parse(c);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return 0;
}

function mergeDefinedFields<T extends Record<string, any>>(winner: T, fallback: T): T {
  const merged: Record<string, any> = { ...fallback, ...winner };
  for (const [k, v] of Object.entries(fallback)) {
    const wVal = (winner as any)[k];
    if (
      (wVal === undefined || wVal === null || wVal === '') &&
      v !== undefined &&
      v !== null &&
      v !== ''
    ) {
      merged[k] = v;
    }
  }
  if (winner.isDemoData && !fallback.isDemoData) {
    delete merged.isDemoData;
  }
  return merged as T;
}

function dedupeAndMergeRecords<T extends Record<string, any>>(params: {
  remoteList: T[];
  localList: T[];
  getKeys: (item: T) => string[];
  chooseWinner: (current: T, incoming: T) => T;
  baselineIds?: Set<string>;
  dropLocalDemoWhenRemoteHasReal?: boolean;
  onAliasId?: (droppedId: string, keptId: string) => void;
}): T[] {
  const remote = Array.isArray(params.remoteList) ? params.remoteList.filter(Boolean) : [];
  const local = Array.isArray(params.localList) ? params.localList.filter(Boolean) : [];
  const remoteHasReal = remote.some((item) => !item.isDemoData);

  const remoteById = new Set(remote.map((r) => String(r.id || '')).filter(Boolean));
  const remoteSecondaryKeys = new Set<string>();
  for (const r of remote) {
    for (const k of params.getKeys(r)) {
      if (k) remoteSecondaryKeys.add(k);
    }
  }

  const eligibleLocal = local.filter((item) => {
    if (params.dropLocalDemoWhenRemoteHasReal && remoteHasReal && item.isDemoData) {
      return false;
    }
    const id = String(item.id || '');
    if (params.baselineIds && id && params.baselineIds.has(id)) {
      const keys = params.getKeys(item);
      const stillInRemote =
        remoteById.has(id) || keys.some((k) => k && remoteSecondaryKeys.has(k));
      if (!stillInRemote) {
        return false; // Intentionally deleted on another device
      }
    }
    return true;
  });

  const result: T[] = [];
  const byId = new Map<string, number>();
  const byKey = new Map<string, number>();

  const upsert = (rawItem: T) => {
    const item = rawItem;
    const itemId = String(item.id || '');
    const keys = params.getKeys(item).filter(Boolean);

    let existingIdx = itemId && byId.has(itemId) ? byId.get(itemId)! : undefined;
    if (existingIdx === undefined) {
      for (const k of keys) {
        if (byKey.has(k)) {
          existingIdx = byKey.get(k)!;
          break;
        }
      }
    }

    if (existingIdx === undefined) {
      const idx = result.length;
      result.push(item);
      if (itemId) byId.set(itemId, idx);
      for (const k of keys) byKey.set(k, idx);
      return;
    }

    const current = result[existingIdx];
    const winner = params.chooseWinner(current, item);
    result[existingIdx] = winner;

    const currentId = String(current.id || '');
    const winnerId = String(winner.id || '');
    if (itemId && winnerId && itemId !== winnerId && params.onAliasId) {
      params.onAliasId(itemId, winnerId);
    }
    if (currentId && winnerId && currentId !== winnerId && params.onAliasId) {
      params.onAliasId(currentId, winnerId);
    }

    if (winnerId) byId.set(winnerId, existingIdx);
    if (itemId) byId.set(itemId, existingIdx);
    if (currentId) byId.set(currentId, existingIdx);
    for (const k of [...params.getKeys(winner), ...keys]) {
      if (k) byKey.set(k, existingIdx);
    }
  };

  for (const r of remote) upsert(r);
  for (const l of eligibleLocal) upsert(l);

  return result;
}

function normalizeSocietyHeadsList(
  primary?: SocietyMaintenanceHead[] | null,
  alias?: SocietyMaintenanceHead[] | null
): SocietyMaintenanceHead[] {
  const combined = [...(Array.isArray(primary) ? primary : []), ...(Array.isArray(alias) ? alias : [])];
  if (combined.length === 0) return [];
  return dedupeAndMergeRecords<SocietyMaintenanceHead>({
    remoteList: Array.isArray(primary) ? primary : [],
    localList: Array.isArray(alias) ? alias : [],
    getKeys: (h) => {
      const keys: string[] = [];
      if (normSyncKey(h.code)) keys.push(`code:${normSyncKey(h.code)}`);
      if (normSyncKey(h.name)) keys.push(`name:${normSyncKey(h.name)}`);
      return keys;
    },
    chooseWinner: (a, b) => {
      const tsA = parseSyncTimestampMs(a);
      const tsB = parseSyncTimestampMs(b);
      if (tsB > tsA) return mergeDefinedFields(b, a);
      return mergeDefinedFields(a, b);
    },
  });
}

function getCollectionSourceArray(data: AppData, key: ShardedCollectionKey): any[] {
  if (key === 'companiesStores') {
    return flattenCompaniesStores(data.companiesStores);
  }
  if (key === 'societyMaintenanceHeads' || key === 'societyHeads') {
    return normalizeSocietyHeadsList(data.societyMaintenanceHeads, data.societyHeads);
  }
  const val = (data as any)[key];
  return Array.isArray(val) ? val : [];
}

export interface CloudSyncDiagnostics {
  rootHeaderKB: number;
  totalDatasetKB: number;
  shardCount: number;
  largestShardKB: number;
  isShardedArchitecture: boolean;
}

export function getCloudSyncDiagnostics(data: AppData): CloudSyncDiagnostics {
  try {
    const headerSample = {
      company: data.company,
      accountGroups: data.accountGroups || [],
      license: data.license || null,
      userProfiles: sanitizeUserProfiles(data.userProfiles),
      gstPortalData: data.gstPortalData || {},
      softwareVersion: data.softwareVersion || APP_VERSION_TAG,
    };
    const rootHeaderBytes = utf8ByteLength(JSON.stringify(headerSample));

    let shardCount = 0;
    let totalBytes = rootHeaderBytes;
    let largestShardBytes = 0;

    for (const key of SHARDED_COLLECTION_KEYS) {
      const source = getCollectionSourceArray(data, key);
      const shards = buildShardsForCollection(key, source);
      shardCount += shards.length;
      for (const s of shards) {
        const b = utf8ByteLength(s.jsonString);
        totalBytes += b;
        if (b > largestShardBytes) largestShardBytes = b;
      }
    }

    return {
      rootHeaderKB: Math.ceil(rootHeaderBytes / 1024),
      totalDatasetKB: Math.ceil(totalBytes / 1024),
      shardCount,
      largestShardKB: Math.ceil(largestShardBytes / 1024),
      isShardedArchitecture: true,
    };
  } catch {
    return {
      rootHeaderKB: 0,
      totalDatasetKB: 0,
      shardCount: 0,
      largestShardKB: 0,
      isShardedArchitecture: true,
    };
  }
}

export function estimateCloudPayloadSizeKB(data: AppData): number {
  return getCloudSyncDiagnostics(data).totalDatasetKB;
}

function hydrateCompanyAndSocietySettings(
  fallbackCompanyId: string,
  headerData: Record<string, any>
): { company: AppData['company']; societySettings?: SocietySettings } {
  const incomingCompany = headerData.company || { name: 'Hisab Veda Enterprise' };
  const preservedId =
    incomingCompany.id && String(incomingCompany.id).trim()
      ? String(incomingCompany.id).trim()
      : fallbackCompanyId;
  const rawCompany: AppData['company'] = {
    ...incomingCompany,
    id: preservedId,
  };
  const resolvedIndustry = rawCompany.industryType || rawCompany.industryPreset;
  if (resolvedIndustry) {
    rawCompany.industryPreset = resolvedIndustry as any;
    rawCompany.industryType = String(resolvedIndustry);
  }

  const rawSettings: SocietySettings | undefined = headerData.societySettings
    ? {
        ...DEFAULT_SOCIETY_SETTINGS,
        ...headerData.societySettings,
        ...(typeof rawCompany.societyGstApplicable === 'boolean' &&
        typeof headerData.societySettings.gstApplicable !== 'boolean'
          ? { gstApplicable: rawCompany.societyGstApplicable }
          : {}),
      }
    : typeof rawCompany.societyGstApplicable === 'boolean'
      ? { ...DEFAULT_SOCIETY_SETTINGS, gstApplicable: rawCompany.societyGstApplicable }
      : undefined;

  if (typeof rawCompany.societyGstApplicable !== 'boolean' && typeof rawSettings?.gstApplicable === 'boolean') {
    rawCompany.societyGstApplicable = rawSettings.gstApplicable;
  }

  return { company: rawCompany, societySettings: rawSettings };
}

export function assembleAppDataFromShardsAndHeader(
  targetCompanyId: string,
  headerData: Record<string, any>,
  shardDocs: Array<Record<string, any>>
): AppData {
  const isV2Sharded = Number(headerData.syncSchemaVersion || 0) >= 2 || shardDocs.length > 0;
  const { company: hydratedCompany, societySettings: hydratedSocietySettings } =
    hydrateCompanyAndSocietySettings(targetCompanyId, headerData);

  if (!isV2Sharded) {
    // Legacy v1 single-document fallback (100% backward compatible)
    const unifiedHeads = normalizeSocietyHeadsList(
      headerData.societyMaintenanceHeads,
      headerData.societyHeads
    );
    return {
      company: hydratedCompany,
      invoices: headerData.invoices || [],
      vouchers: headerData.vouchers || [],
      parties: headerData.parties || [],
      items: headerData.items || [],
      accounts: headerData.accounts || [],
      accountGroups: headerData.accountGroups || [],
      purchaseInvoices: headerData.purchaseInvoices || [],
      purchaseOrders: headerData.purchaseOrders || [],
      debitCreditNotes: headerData.debitCreditNotes || [],
      stockAdjustments: headerData.stockAdjustments || [],
      bankStatements: headerData.bankStatements || [],
      employees: headerData.employees || [],
      payrolls: headerData.payrolls || [],
      budgets: headerData.budgets || [],
      godowns: headerData.godowns || undefined,
      itemBatches: headerData.itemBatches || [],
      serialNumbers: headerData.serialNumbers || [],
      stockTransfers: headerData.stockTransfers || [],
      bomRecipes: headerData.bomRecipes || [],
      productionBatches: headerData.productionBatches || [],
      societySettings: hydratedSocietySettings,
      societyWings: headerData.societyWings || [],
      societyUnits: headerData.societyUnits || [],
      societyMaintenanceHeads: unifiedHeads,
      societyHeads: unifiedHeads,
      societyBills: headerData.societyBills || [],
      societyReceipts: headerData.societyReceipts || [],
      societyNotices: headerData.societyNotices || [],
      societyComplaints: headerData.societyComplaints || [],
      gstPortalData: headerData.gstPortalData || {},
      auditLogs: headerData.auditLogs || [],
      auditTrail: headerData.auditLogs || [],
      auditVersions: headerData.auditVersions || [],
      deletedVault: headerData.deletedVault || [],
      companiesList: headerData.companiesList || undefined,
      companiesStores: headerData.companiesStores || undefined,
      license: headerData.license || undefined,
      userProfiles: headerData.userProfiles || undefined,
      pinRequired: Boolean(headerData.pinRequired),
      securityPin: headerData.securityPin ?? '',
      softwareVersion: headerData.softwareVersion || APP_VERSION_TAG,
      standardLedgersSeeded: headerData.standardLedgersSeeded,
      syncSchemaVersion: 1,
    };
  }

  // Group and sort shards strictly by collectionKey & shardIndex
  const grouped = new Map<string, Array<{ shardIndex: number; items: any[] }>>();
  for (const shard of shardDocs) {
    const key = String(shard.collectionKey || '');
    if (!key) continue;
    const list = grouped.get(key) || [];
    list.push({
      shardIndex: Number(shard.shardIndex || 0),
      items: Array.isArray(shard.items) ? shard.items : [],
    });
    grouped.set(key, list);
  }

  const readShardedArray = (key: ShardedCollectionKey): any[] => {
    const bucket = grouped.get(key);
    if (!bucket || bucket.length === 0) {
      // Fallback to inline legacy field if that specific key wasn't sharded yet
      return Array.isArray(headerData[key]) ? headerData[key] : [];
    }
    bucket.sort((a, b) => a.shardIndex - b.shardIndex);
    const merged: any[] = [];
    for (const part of bucket) {
      merged.push(...part.items);
    }
    return merged;
  };

  const storeEntries = readShardedArray('companiesStores') as CompanyStoreShardEntry[];
  const rebuiltStores =
    storeEntries.length > 0
      ? rebuildCompaniesStores(storeEntries)
      : headerData.companiesStores || undefined;

  const companiesList = readShardedArray('companiesList');
  const unifiedHeads = normalizeSocietyHeadsList(
    readShardedArray('societyMaintenanceHeads'),
    readShardedArray('societyHeads')
  );

  return {
    company: hydratedCompany,
    invoices: readShardedArray('invoices'),
    vouchers: readShardedArray('vouchers'),
    parties: readShardedArray('parties'),
    items: readShardedArray('items'),
    accounts: readShardedArray('accounts'),
    accountGroups: headerData.accountGroups || [],
    purchaseInvoices: readShardedArray('purchaseInvoices'),
    purchaseOrders: readShardedArray('purchaseOrders'),
    debitCreditNotes: readShardedArray('debitCreditNotes'),
    stockAdjustments: readShardedArray('stockAdjustments'),
    bankStatements: readShardedArray('bankStatements'),
    employees: readShardedArray('employees'),
    payrolls: readShardedArray('payrolls'),
    budgets: readShardedArray('budgets'),
    godowns: readShardedArray('godowns'),
    itemBatches: readShardedArray('itemBatches'),
    serialNumbers: readShardedArray('serialNumbers'),
    stockTransfers: readShardedArray('stockTransfers'),
    bomRecipes: readShardedArray('bomRecipes'),
    productionBatches: readShardedArray('productionBatches'),
    societySettings: hydratedSocietySettings,
    societyWings: readShardedArray('societyWings'),
    societyUnits: readShardedArray('societyUnits'),
    societyMaintenanceHeads: unifiedHeads,
    societyHeads: unifiedHeads,
    societyBills: readShardedArray('societyBills'),
    societyReceipts: readShardedArray('societyReceipts'),
    societyNotices: readShardedArray('societyNotices'),
    societyComplaints: readShardedArray('societyComplaints'),
    auditLogs: readShardedArray('auditLogs'),
    auditTrail: readShardedArray('auditLogs'),
    auditVersions: readShardedArray('auditVersions'),
    deletedVault: readShardedArray('deletedVault'),
    companiesList: companiesList.length > 0 ? companiesList : undefined,
    companiesStores: rebuiltStores,
    gstPortalData: headerData.gstPortalData || {},
    license: headerData.license || undefined,
    userProfiles: headerData.userProfiles || undefined,
    pinRequired: Boolean(headerData.pinRequired),
    securityPin: headerData.securityPin ?? '',
    softwareVersion: headerData.softwareVersion || APP_VERSION_TAG,
    standardLedgersSeeded: headerData.standardLedgersSeeded,
    syncSchemaVersion: 2,
  };
}

export interface MergeCloudAppDataOptions {
  baselineIds?: Partial<Record<SocietySyncArrayKey, Set<string>>>;
}

const lastSyncedSocietyBaseline = new Map<string, Partial<Record<SocietySyncArrayKey, Set<string>>>>();

function recordSyncedSocietyBaseline(companyId: string, appData: AppData) {
  const next: Partial<Record<SocietySyncArrayKey, Set<string>>> = {};
  for (const key of SOCIETY_SYNC_ARRAY_KEYS) {
    const arr = key === 'societyHeads' || key === 'societyMaintenanceHeads'
      ? normalizeSocietyHeadsList(appData.societyMaintenanceHeads, appData.societyHeads)
      : ((appData as any)[key] || []);
    next[key] = new Set(
      Array.isArray(arr)
        ? arr.map((item: any) => String(item?.id || '')).filter(Boolean)
        : []
    );
  }
  lastSyncedSocietyBaseline.set(companyId, next);
}

function readRawLocalAppDataForUser(userId?: string | null): AppData | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined' || !userId) {
    return null;
  }
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as AppData) : null;
  } catch {
    return null;
  }
}

function mergeLinkedRecordsById<T extends { id?: string }>(remoteArr?: T[], localArr?: T[], preserveIds?: Set<string>): T[] {
  const remote = Array.isArray(remoteArr) ? remoteArr : [];
  const local = Array.isArray(localArr) ? localArr : [];
  const seen = new Set(remote.map((item) => String(item?.id || '')).filter(Boolean));
  const extras: T[] = [];
  for (const item of local) {
    const id = String(item?.id || '');
    if (!id || seen.has(id)) continue;
    if (!preserveIds || preserveIds.has(id)) {
      seen.add(id);
      extras.push(item);
    }
  }
  return [...remote, ...extras];
}

/**
 * Multi-device Housing Society merge and deduplication engine.
 * Merges remote cloud data with any concurrent/offline local edits without losing
 * Society wings, units, maintenance heads, bills, receipts, notices, complaints,
 * or company Housing Society configuration flags (`societyGstApplicable`, `industryType`).
 */
function mergeCompaniesList(
  localList?: CompanyDetails[],
  remoteList?: CompanyDetails[],
  localActiveCompany?: CompanyDetails,
  remoteActiveCompany?: CompanyDetails
): CompanyDetails[] {
  const byId = new Map<string, CompanyDetails>();
  const upsert = (cmp?: CompanyDetails) => {
    if (!cmp) return;
    const id = cmp.id && String(cmp.id).trim() ? String(cmp.id).trim() : '';
    const key = id || `name:${normSyncKey(cmp.name)}`;
    if (!key || key === 'name:') return;
    const existing = byId.get(key);
    byId.set(key, existing ? { ...existing, ...cmp, id: id || existing.id } : cmp);
  };
  (Array.isArray(remoteList) ? remoteList : []).forEach(upsert);
  upsert(remoteActiveCompany);
  (Array.isArray(localList) ? localList : []).forEach(upsert);
  upsert(localActiveCompany);
  return Array.from(byId.values());
}

function mergeCompaniesStoresIsolated(
  localStores?: { [companyId: string]: Partial<AppData> },
  remoteStores?: { [companyId: string]: Partial<AppData> }
): { [companyId: string]: Partial<AppData> } {
  const merged: { [companyId: string]: Partial<AppData> } = {};
  if (remoteStores && typeof remoteStores === 'object') {
    for (const [cid, store] of Object.entries(remoteStores)) {
      if (cid && store && typeof store === 'object') {
        merged[cid] = store;
      }
    }
  }
  if (localStores && typeof localStores === 'object') {
    for (const [cid, store] of Object.entries(localStores)) {
      if (!cid || !store || typeof store !== 'object') continue;
      if (!merged[cid] || (!hasCompanyStoreData(merged[cid]) && hasCompanyStoreData(store))) {
        merged[cid] = store;
      }
    }
  }
  return merged;
}

export function mergeCloudAndLocalAppData(
  localData: AppData | null | undefined,
  remoteData: AppData,
  options?: MergeCloudAppDataOptions
): AppData {
  if (!localData) {
    const unifiedHeads = normalizeSocietyHeadsList(
      remoteData.societyMaintenanceHeads,
      remoteData.societyHeads
    );
    const { company, societySettings } = hydrateCompanyAndSocietySettings(
      remoteData.company?.id || '',
      { company: remoteData.company, societySettings: remoteData.societySettings }
    );
    const syncedLogs = remoteData.auditLogs || remoteData.auditTrail || [];
    const safeCompaniesList = mergeCompaniesList(undefined, remoteData.companiesList, undefined, company);
    const safeStores = mergeCompaniesStoresIsolated(undefined, remoteData.companiesStores);
    return {
      ...remoteData,
      company,
      companiesList: safeCompaniesList,
      companiesStores: safeStores,
      auditLogs: syncedLogs,
      auditTrail: syncedLogs,
      societySettings,
      societyWings: remoteData.societyWings || [],
      societyUnits: remoteData.societyUnits || [],
      societyMaintenanceHeads: unifiedHeads,
      societyHeads: unifiedHeads,
      societyBills: remoteData.societyBills || [],
      societyReceipts: remoteData.societyReceipts || [],
      societyNotices: remoteData.societyNotices || [],
      societyComplaints: remoteData.societyComplaints || [],
    };
  }

  // STRICT MULTI-COMPANY ISOLATION GUARD:
  // Never cross-merge invoices, parties, items, vouchers, society records, or audit logs
  // between two different company IDs (e.g., HisabVeda Infotech vs DK SOLUTIONS & SERVICES).
  const localCompanyId = localData.company?.id ? String(localData.company.id).trim() : '';
  const remoteCompanyId = remoteData.company?.id ? String(remoteData.company.id).trim() : '';
  const mergedCompaniesList = mergeCompaniesList(
    localData.companiesList,
    remoteData.companiesList,
    localData.company,
    remoteData.company
  );
  const mergedCompaniesStores = mergeCompaniesStoresIsolated(
    localData.companiesStores,
    remoteData.companiesStores
  );
  if (remoteCompanyId && hasCompanyStoreData(extractCompanyStoreSnapshot(remoteData))) {
    mergedCompaniesStores[remoteCompanyId] = extractCompanyStoreSnapshot(remoteData);
  }
  if (localCompanyId && hasCompanyStoreData(extractCompanyStoreSnapshot(localData))) {
    mergedCompaniesStores[localCompanyId] = extractCompanyStoreSnapshot(localData);
  }

  if (localCompanyId && remoteCompanyId && localCompanyId !== remoteCompanyId) {
    return {
      ...localData,
      companiesList: mergedCompaniesList,
      companiesStores: mergedCompaniesStores,
      license: remoteData.license || localData.license,
      userProfiles: remoteData.userProfiles?.length ? remoteData.userProfiles : localData.userProfiles,
    };
  }

  const baselineIds = options?.baselineIds;
  const wingIdRemap = new Map<string, string>();
  const unitIdRemap = new Map<string, string>();
  const billIdRemap = new Map<string, string>();
  const partyIdRemap = new Map<string, string>();

  const remoteConfigured = Boolean(remoteData.company?.isConfigured);

  // 1. Merge & dedupe Wings
  const mergedWings = dedupeAndMergeRecords<SocietyWing>({
    remoteList: remoteData.societyWings || [],
    localList: localData.societyWings || [],
    baselineIds: baselineIds?.societyWings,
    dropLocalDemoWhenRemoteHasReal: remoteConfigured,
    getKeys: (w) => {
      const keys: string[] = [];
      if (normSyncKey(w.name)) keys.push(`name:${normSyncKey(w.name)}`);
      if (normSyncKey(w.code)) keys.push(`code:${normSyncKey(w.code)}`);
      return keys;
    },
    chooseWinner: (a, b) => {
      if (a.isDemoData && !b.isDemoData) return mergeDefinedFields(b, a);
      if (b.isDemoData && !a.isDemoData) return mergeDefinedFields(a, b);
      const tsA = parseSyncTimestampMs(a);
      const tsB = parseSyncTimestampMs(b);
      return tsB > tsA ? mergeDefinedFields(b, a) : mergeDefinedFields(a, b);
    },
    onAliasId: (droppedId, keptId) => {
      if (droppedId && keptId && droppedId !== keptId) {
        wingIdRemap.set(droppedId, keptId);
      }
    },
  });

  // 2. Merge & dedupe Units (remapping merged wingIds)
  const normalizeUnitWing = (u: SocietyUnit): SocietyUnit => {
    const remappedWingId = u.wingId && wingIdRemap.has(u.wingId) ? wingIdRemap.get(u.wingId)! : u.wingId;
    return remappedWingId !== u.wingId ? { ...u, wingId: remappedWingId } : u;
  };
  const mergedUnits = dedupeAndMergeRecords<SocietyUnit>({
    remoteList: (remoteData.societyUnits || []).map(normalizeUnitWing),
    localList: (localData.societyUnits || []).map(normalizeUnitWing),
    baselineIds: baselineIds?.societyUnits,
    dropLocalDemoWhenRemoteHasReal: remoteConfigured,
    getKeys: (u) => {
      const keys: string[] = [];
      const uNum = normSyncKey(u.unitNumber);
      if (uNum) {
        if (normSyncKey(u.wingName)) keys.push(`wn:${normSyncKey(u.wingName)}::${uNum}`);
        if (normSyncKey(u.wingId)) keys.push(`wid:${normSyncKey(u.wingId)}::${uNum}`);
      }
      return keys;
    },
    chooseWinner: (a, b) => {
      if (a.isDemoData && !b.isDemoData) return mergeDefinedFields(b, a);
      if (b.isDemoData && !a.isDemoData) return mergeDefinedFields(a, b);
      const tsA = parseSyncTimestampMs(a);
      const tsB = parseSyncTimestampMs(b);
      if (tsB > tsA) {
        const res = mergeDefinedFields(b, a);
        if (a.linkedPartyId && b.linkedPartyId && a.linkedPartyId !== b.linkedPartyId) {
          partyIdRemap.set(a.linkedPartyId, res.linkedPartyId);
        }
        return res;
      }
      const res = mergeDefinedFields(a, b);
      if (b.linkedPartyId && a.linkedPartyId && b.linkedPartyId !== a.linkedPartyId) {
        partyIdRemap.set(b.linkedPartyId, res.linkedPartyId);
      }
      return res;
    },
    onAliasId: (droppedId, keptId) => {
      if (droppedId && keptId && droppedId !== keptId) {
        unitIdRemap.set(droppedId, keptId);
      }
    },
  });

  // 3. Merge & dedupe Maintenance Heads (`societyMaintenanceHeads` + `societyHeads`)
  const remoteHeadsAll = normalizeSocietyHeadsList(remoteData.societyMaintenanceHeads, remoteData.societyHeads);
  const localHeadsAll = normalizeSocietyHeadsList(localData.societyMaintenanceHeads, localData.societyHeads);
  const combinedHeadBaseline =
    baselineIds?.societyMaintenanceHeads || baselineIds?.societyHeads
      ? new Set([
          ...(baselineIds?.societyMaintenanceHeads || []),
          ...(baselineIds?.societyHeads || []),
        ])
      : undefined;

  const mergedHeads = dedupeAndMergeRecords<SocietyMaintenanceHead>({
    remoteList: remoteHeadsAll,
    localList: localHeadsAll,
    baselineIds: combinedHeadBaseline,
    dropLocalDemoWhenRemoteHasReal: remoteConfigured,
    getKeys: (h) => {
      const keys: string[] = [];
      if (normSyncKey(h.code)) keys.push(`code:${normSyncKey(h.code)}`);
      if (normSyncKey(h.name)) keys.push(`name:${normSyncKey(h.name)}`);
      return keys;
    },
    chooseWinner: (a, b) => {
      if (a.isDemoData && !b.isDemoData) return mergeDefinedFields(b, a);
      if (b.isDemoData && !a.isDemoData) return mergeDefinedFields(a, b);
      const tsA = parseSyncTimestampMs(a);
      const tsB = parseSyncTimestampMs(b);
      return tsB > tsA ? mergeDefinedFields(b, a) : mergeDefinedFields(a, b);
    },
  });

  // 4. Merge & dedupe Maintenance Bills
  const normalizeBillRefs = (b: SocietyMaintenanceBill): SocietyMaintenanceBill => ({
    ...b,
    wingId: b.wingId && wingIdRemap.has(b.wingId) ? wingIdRemap.get(b.wingId)! : b.wingId,
    unitId: b.unitId && unitIdRemap.has(b.unitId) ? unitIdRemap.get(b.unitId)! : b.unitId,
    partyId: b.partyId && partyIdRemap.has(b.partyId) ? partyIdRemap.get(b.partyId)! : b.partyId,
  });

  const billPaymentRank = (b: SocietyMaintenanceBill): number => {
    if (b.status === 'PAID') return 3;
    if (b.status === 'PARTIAL') return 2;
    if (b.status === 'UNPAID') return 1;
    return 0;
  };

  const mergedBills = dedupeAndMergeRecords<SocietyMaintenanceBill>({
    remoteList: (remoteData.societyBills || []).map(normalizeBillRefs),
    localList: (localData.societyBills || []).map(normalizeBillRefs),
    baselineIds: baselineIds?.societyBills,
    dropLocalDemoWhenRemoteHasReal: remoteConfigured,
    getKeys: (b) => {
      const keys: string[] = [];
      if (normSyncKey(b.billNumber)) keys.push(`no:${normSyncKey(b.billNumber)}`);
      if (b.status !== 'CANCELLED' && normSyncKey(b.billingMonth)) {
        const unitKey = normSyncKey(b.unitId || `${b.wingName}_${b.unitNumber}`);
        if (unitKey) keys.push(`mu:${normSyncKey(b.billingMonth)}::${unitKey}`);
      }
      return keys;
    },
    chooseWinner: (a, b) => {
      if (a.isDemoData && !b.isDemoData) return mergeDefinedFields(b, a);
      if (b.isDemoData && !a.isDemoData) return mergeDefinedFields(a, b);
      const tsA = parseSyncTimestampMs(a);
      const tsB = parseSyncTimestampMs(b);
      if (tsA > 0 && tsB > 0 && tsA !== tsB) {
        return tsB > tsA ? mergeDefinedFields(b, a) : mergeDefinedFields(a, b);
      }
      // Prefer whichever bill reflects higher payment collection progress
      const paidA = Number(a.amountPaid || 0) + Number(a.lateFeePaid || 0);
      const paidB = Number(b.amountPaid || 0) + Number(b.lateFeePaid || 0);
      if (paidB !== paidA) {
        return paidB > paidA ? mergeDefinedFields(b, a) : mergeDefinedFields(a, b);
      }
      if (billPaymentRank(b) !== billPaymentRank(a)) {
        return billPaymentRank(b) > billPaymentRank(a) ? mergeDefinedFields(b, a) : mergeDefinedFields(a, b);
      }
      return mergeDefinedFields(a, b);
    },
    onAliasId: (droppedId, keptId) => {
      if (droppedId && keptId && droppedId !== keptId) {
        billIdRemap.set(droppedId, keptId);
      }
    },
  });

  // 5. Merge & dedupe Receipts
  const normalizeReceiptRefs = (r: SocietyReceipt): SocietyReceipt => ({
    ...r,
    unitId: r.unitId && unitIdRemap.has(r.unitId) ? unitIdRemap.get(r.unitId)! : r.unitId,
    billId: r.billId && billIdRemap.has(r.billId) ? billIdRemap.get(r.billId)! : r.billId,
    partyId: r.partyId && partyIdRemap.has(r.partyId) ? partyIdRemap.get(r.partyId)! : r.partyId,
  });

  const mergedReceipts = dedupeAndMergeRecords<SocietyReceipt>({
    remoteList: (remoteData.societyReceipts || []).map(normalizeReceiptRefs),
    localList: (localData.societyReceipts || []).map(normalizeReceiptRefs),
    baselineIds: baselineIds?.societyReceipts,
    dropLocalDemoWhenRemoteHasReal: remoteConfigured,
    getKeys: (r) => {
      const keys: string[] = [];
      if (normSyncKey(r.receiptNumber)) keys.push(`rcpt:${normSyncKey(r.receiptNumber)}`);
      return keys;
    },
    chooseWinner: (a, b) => {
      if (a.isDemoData && !b.isDemoData) return mergeDefinedFields(b, a);
      if (b.isDemoData && !a.isDemoData) return mergeDefinedFields(a, b);
      const tsA = parseSyncTimestampMs(a);
      const tsB = parseSyncTimestampMs(b);
      return tsB > tsA ? mergeDefinedFields(b, a) : mergeDefinedFields(a, b);
    },
  });

  // 6. Merge & dedupe Notices
  const mergedNotices = dedupeAndMergeRecords<SocietyNotice>({
    remoteList: remoteData.societyNotices || [],
    localList: localData.societyNotices || [],
    baselineIds: baselineIds?.societyNotices,
    dropLocalDemoWhenRemoteHasReal: remoteConfigured,
    getKeys: (n) => {
      const keys: string[] = [];
      const title = normSyncKey(n.title);
      const dt = normSyncKey(n.date);
      if (title && dt) keys.push(`notice:${dt}::${title}`);
      return keys;
    },
    chooseWinner: (a, b) => {
      if (a.isDemoData && !b.isDemoData) return mergeDefinedFields(b, a);
      if (b.isDemoData && !a.isDemoData) return mergeDefinedFields(a, b);
      const tsA = parseSyncTimestampMs(a);
      const tsB = parseSyncTimestampMs(b);
      return tsB > tsA ? mergeDefinedFields(b, a) : mergeDefinedFields(a, b);
    },
  });

  // 7. Merge & dedupe Complaints
  const complaintRank = (c: SocietyComplaint): number => {
    const s = String(c.status || '').toUpperCase();
    if (s === 'CLOSED') return 4;
    if (s === 'RESOLVED') return 3;
    if (s === 'IN_PROGRESS') return 2;
    return 1;
  };

  const mergedComplaints = dedupeAndMergeRecords<SocietyComplaint>({
    remoteList: (remoteData.societyComplaints || []).map((c) => ({
      ...c,
      wingId: c.wingId && wingIdRemap.has(c.wingId) ? wingIdRemap.get(c.wingId)! : c.wingId,
      unitId: c.unitId && unitIdRemap.has(c.unitId) ? unitIdRemap.get(c.unitId)! : c.unitId,
    })),
    localList: (localData.societyComplaints || []).map((c) => ({
      ...c,
      wingId: c.wingId && wingIdRemap.has(c.wingId) ? wingIdRemap.get(c.wingId)! : c.wingId,
      unitId: c.unitId && unitIdRemap.has(c.unitId) ? unitIdRemap.get(c.unitId)! : c.unitId,
    })),
    baselineIds: baselineIds?.societyComplaints,
    dropLocalDemoWhenRemoteHasReal: remoteConfigured,
    getKeys: (c) => {
      const keys: string[] = [];
      if (normSyncKey(c.ticketNumber)) keys.push(`tkt:${normSyncKey(c.ticketNumber)}`);
      const title = normSyncKey(c.title || c.subject);
      const unitKey = normSyncKey(c.unitId || c.unitNumber);
      if (title && unitKey) keys.push(`cmp:${unitKey}::${normSyncKey(c.date)}::${title}`);
      return keys;
    },
    chooseWinner: (a, b) => {
      if (a.isDemoData && !b.isDemoData) return mergeDefinedFields(b, a);
      if (b.isDemoData && !a.isDemoData) return mergeDefinedFields(a, b);
      const tsA = parseSyncTimestampMs(a);
      const tsB = parseSyncTimestampMs(b);
      if (tsA !== tsB && tsA > 0 && tsB > 0) {
        return tsB > tsA ? mergeDefinedFields(b, a) : mergeDefinedFields(a, b);
      }
      if (complaintRank(b) !== complaintRank(a)) {
        return complaintRank(b) > complaintRank(a) ? mergeDefinedFields(b, a) : mergeDefinedFields(a, b);
      }
      return mergeDefinedFields(a, b);
    },
  });

  // 8. Preserve linked accounting records referenced by retained Society records
  const neededPartyIds = new Set<string>([
    ...mergedUnits.map((u) => u.linkedPartyId).filter(Boolean),
    ...mergedBills.map((b) => b.partyId).filter(Boolean),
    ...mergedReceipts.map((r) => r.partyId).filter(Boolean),
  ]);
  const neededInvoiceIds = new Set<string>(
    mergedBills.map((b) => String(b.linkedInvoiceId || '')).filter(Boolean)
  );
  const neededVoucherIds = new Set<string>([
    ...mergedReceipts.map((r) => String(r.linkedVoucherId || '')).filter(Boolean),
    ...mergedReceipts.map((r) => String(r.linkedLateFeeVoucherId || '')).filter(Boolean),
  ]);

  const mergedParties = mergeLinkedRecordsById(remoteData.parties, localData.parties, neededPartyIds);
  const mergedInvoices = mergeLinkedRecordsById(remoteData.invoices, localData.invoices, neededInvoiceIds);
  const mergedVouchers = mergeLinkedRecordsById(remoteData.vouchers, localData.vouchers, neededVoucherIds);

  // 9. Merge SocietySettings & Company flags (`industryType`, `industryPreset`, `societyGstApplicable`)
  const mergedCompany: AppData['company'] = {
    ...localData.company,
    ...remoteData.company,
    id: remoteData.company?.id || localData.company?.id,
    name: remoteData.company?.name || localData.company?.name || 'Hisab Veda Enterprise',
  };
  const effectiveIndustry =
    remoteData.company?.industryType ||
    remoteData.company?.industryPreset ||
    localData.company?.industryType ||
    localData.company?.industryPreset ||
    (mergedUnits.length > 0 || mergedBills.length > 0 || mergedWings.length > 0 ? 'HOUSING_SOCIETY' : undefined);
  if (effectiveIndustry) {
    mergedCompany.industryPreset = effectiveIndustry as any;
    mergedCompany.industryType = String(effectiveIndustry);
  }

  const localHasCustomSettings = Boolean(
    localData.societySettings?.societyName?.trim() ||
      localData.societySettings?.registrationNumber?.trim() ||
      localData.societySettings?.upiId?.trim() ||
      localData.societySettings?.gstApplicable
  );
  const remoteHasCustomSettings = Boolean(
    remoteData.societySettings?.societyName?.trim() ||
      remoteData.societySettings?.registrationNumber?.trim() ||
      remoteData.societySettings?.upiId?.trim() ||
      remoteData.societySettings?.gstApplicable !== undefined
  );

  const mergedSocietySettings: SocietySettings | undefined =
    remoteData.societySettings || localData.societySettings || typeof mergedCompany.societyGstApplicable === 'boolean'
      ? {
          ...DEFAULT_SOCIETY_SETTINGS,
          ...(localData.societySettings || {}),
          ...(remoteData.societySettings || {}),
          ...(localHasCustomSettings && !remoteHasCustomSettings ? localData.societySettings : {}),
        }
      : undefined;

  if (typeof remoteData.company?.societyGstApplicable === 'boolean') {
    mergedCompany.societyGstApplicable = remoteData.company.societyGstApplicable;
  } else if (typeof mergedSocietySettings?.gstApplicable === 'boolean') {
    mergedCompany.societyGstApplicable = mergedSocietySettings.gstApplicable;
  } else if (typeof localData.company?.societyGstApplicable === 'boolean') {
    mergedCompany.societyGstApplicable = localData.company.societyGstApplicable;
  }
  if (mergedSocietySettings && typeof mergedCompany.societyGstApplicable === 'boolean' && remoteData.societySettings?.gstApplicable === undefined) {
    mergedSocietySettings.gstApplicable = mergedCompany.societyGstApplicable;
  }

  const mergeAuditLogArrays = () => {
    const remoteLogs = Array.isArray(remoteData.auditLogs)
      ? remoteData.auditLogs
      : Array.isArray(remoteData.auditTrail)
        ? remoteData.auditTrail
        : [];
    const localLogs = Array.isArray(localData.auditLogs)
      ? localData.auditLogs
      : Array.isArray(localData.auditTrail)
        ? localData.auditTrail
        : [];
    const byId = new Map<string, any>();
    const orderedIds: string[] = [];
    const upsertLog = (entry: any) => {
      if (!entry || !entry.id) return;
      const existing = byId.get(entry.id);
      if (!existing) {
        byId.set(entry.id, entry);
        orderedIds.push(entry.id);
      } else {
        byId.set(entry.id, {
          ...existing,
          ...entry,
          previousData: entry.previousData ?? existing.previousData,
          updatedData: entry.updatedData ?? existing.updatedData,
          deletedSnapshot: entry.deletedSnapshot ?? existing.deletedSnapshot,
          restored: Boolean(entry.restored || existing.restored),
          restoredAt: entry.restoredAt || existing.restoredAt,
          restoredBy: entry.restoredBy || existing.restoredBy,
        });
      }
    };
    remoteLogs.forEach(upsertLog);
    localLogs.forEach(upsertLog);
    return orderedIds.map((id) => byId.get(id)).slice(0, 200);
  };
  const mergedAuditLogs = mergeAuditLogArrays();

  return {
    ...remoteData,
    company: mergedCompany,
    companiesList: mergedCompaniesList,
    companiesStores: mergedCompaniesStores,
    parties: mergedParties,
    invoices: mergedInvoices,
    vouchers: mergedVouchers,
    auditLogs: mergedAuditLogs,
    auditTrail: mergedAuditLogs,
    societySettings: mergedSocietySettings,
    societyWings: mergedWings,
    societyUnits: mergedUnits,
    societyMaintenanceHeads: mergedHeads,
    societyHeads: mergedHeads,
    societyBills: mergedBills,
    societyReceipts: mergedReceipts,
    societyNotices: mergedNotices,
    societyComplaints: mergedComplaints,
  };
}

function buildStableHeaderSignature(data: AppData, companyId: string, manifest: Record<string, number>): string {
  const sanitizedCompany = sanitizeCompanyHeader(data.company, companyId, data.societySettings);
  return hashString(
    JSON.stringify({
      companyId,
      shardManifest: manifest,
      company: sanitizedCompany,
      accountGroups: sanitizeForFirestore(data.accountGroups || []).slice(0, 1000),
      userProfiles: sanitizeUserProfiles(data.userProfiles),
      gstPortalData: sanitizeForFirestore(data.gstPortalData || {}),
      societySettings: data.societySettings ? sanitizeForFirestore(data.societySettings) : null,
      pinRequired: Boolean(data.pinRequired),
      securityPin: String(data.securityPin || '').slice(0, 20),
      softwareVersion: String(data.softwareVersion || APP_VERSION_TAG).slice(0, 30),
      standardLedgersSeeded: Boolean(data.standardLedgersSeeded),
    })
  );
}

function primeSyncCachesFromAppData(companyId: string, assembled: AppData, remoteHeaderData?: Record<string, any>) {
  const seededHashes = new Map<string, string>();
  const seededManifest: Record<string, number> = {};
  for (const collectionKey of SHARDED_COLLECTION_KEYS) {
    const sourceArr = getCollectionSourceArray(assembled, collectionKey);
    const shards = buildShardsForCollection(collectionKey, sourceArr);
    seededManifest[collectionKey] = shards.length;
    for (const shard of shards) {
      seededHashes.set(shard.shardId, hashString(shard.jsonString));
    }
  }
  lastPushedShardHashes.set(companyId, seededHashes);
  lastPushedShardManifest.set(
    companyId,
    remoteHeaderData?.shardManifest && typeof remoteHeaderData.shardManifest === 'object'
      ? remoteHeaderData.shardManifest
      : seededManifest
  );
  lastPushedHeaderHashes.set(companyId, buildStableHeaderSignature(assembled, companyId, seededManifest));
  const payloadHash = computeAppDataContentHash(assembled, assembled.company?.id || companyId);
  if (payloadHash) {
    lastPushedPayloadHashes.set(`${companyId}::${assembled.company?.id || companyId}`, payloadHash);
  }
  recordSyncedSocietyBaseline(companyId, assembled);
}

function buildSubCompanyHeaderSignature(
  data: AppData,
  tenantCompanyId: string,
  subCompanyId: string,
  manifest: Record<string, number>
): string {
  const sanitizedCompany = sanitizeCompanyHeader(data.company, subCompanyId, data.societySettings);
  return hashString(
    JSON.stringify({
      tenantCompanyId,
      subCompanyId,
      shardManifest: manifest,
      company: sanitizedCompany,
      accountGroups: sanitizeForFirestore(data.accountGroups || []).slice(0, 1000),
      gstPortalData: sanitizeForFirestore(data.gstPortalData || {}),
      societySettings: data.societySettings ? sanitizeForFirestore(data.societySettings) : null,
      pinRequired: Boolean(data.pinRequired),
      securityPin: String(data.securityPin || '').slice(0, 20),
      softwareVersion: String(data.softwareVersion || APP_VERSION_TAG).slice(0, 30),
      standardLedgersSeeded: Boolean(data.standardLedgersSeeded),
    })
  );
}

function buildSyncedSocietySettings(data: AppData) {
  return data.societySettings
    ? sanitizeForFirestore({
        ...DEFAULT_SOCIETY_SETTINGS,
        ...data.societySettings,
        ...(typeof data.company?.societyGstApplicable === 'boolean' &&
        typeof data.societySettings.gstApplicable !== 'boolean'
          ? { gstApplicable: data.company.societyGstApplicable }
          : {}),
      })
    : typeof data.company?.societyGstApplicable === 'boolean'
      ? sanitizeForFirestore({
          ...DEFAULT_SOCIETY_SETTINGS,
          societyName: data.company?.name || '',
          gstApplicable: data.company.societyGstApplicable,
        })
      : undefined;
}

/**
 * Pushes a secondary company's complete header & datasets strictly to its own isolated
 * Firestore path: `/companies/{tenantCompanyId}/companyStores/{subCompanyId}` + `.../dataShards/*`.
 * Never touches the primary company's root document or shards.
 */
async function pushSubCompanyStoreToCloud(
  tenantCompanyId: string,
  subCompanyId: string,
  data: AppData,
  now: number,
  nowIso: string,
  currentUserUid: string
): Promise<boolean> {
  const cacheKey = `${tenantCompanyId}::${subCompanyId}`;
  const prevHashMap = lastPushedShardHashes.get(cacheKey) || new Map<string, string>();
  const prevManifest = lastPushedShardManifest.get(cacheKey) || {};
  const nextHashMap = new Map<string, string>();
  const nextManifest: Record<string, number> = {};

  type PendingWriteOp =
    | { type: 'set'; shardId: string; payload: Record<string, any> }
    | { type: 'delete'; shardId: string };
  const pendingOps: PendingWriteOp[] = [];

  for (const collectionKey of SECONDARY_SHARDED_COLLECTION_KEYS) {
    const sourceArr = getCollectionSourceArray(data, collectionKey);
    const shards = buildShardsForCollection(collectionKey, sourceArr);
    nextManifest[collectionKey] = shards.length;

    for (const shard of shards) {
      const shardHash = hashString(shard.jsonString);
      nextHashMap.set(shard.shardId, shardHash);
      if (prevHashMap.get(shard.shardId) !== shardHash) {
        pendingOps.push({
          type: 'set',
          shardId: shard.shardId,
          payload: {
            id: shard.shardId,
            tenantCompanyId,
            companyId: subCompanyId,
            ownerUid: currentUserUid,
            collectionKey,
            shardIndex: shard.shardIndex,
            items: shard.items,
            itemCount: shard.items.length,
            updatedAtMs: now,
            updatedAtIso: nowIso,
          },
        });
      }
    }

    const prevCount = prevManifest[collectionKey] || 0;
    if (prevCount > shards.length) {
      for (let idx = shards.length; idx < prevCount; idx++) {
        pendingOps.push({
          type: 'delete',
          shardId: `${collectionKey}_${String(idx).padStart(4, '0')}`,
        });
      }
    }
  }

  const headerHash = buildSubCompanyHeaderSignature(data, tenantCompanyId, subCompanyId, nextManifest);
  const headerChanged = lastPushedHeaderHashes.get(cacheKey) !== headerHash;

  if (pendingOps.length === 0 && !headerChanged) {
    return false;
  }

  for (let i = 0; i < pendingOps.length; i += MAX_BATCH_OPS) {
    const slice = pendingOps.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of slice) {
      const shardRef = doc(db, 'companies', tenantCompanyId, 'companyStores', subCompanyId, 'dataShards', op.shardId);
      if (op.type === 'set') {
        batch.set(shardRef, op.payload);
      } else {
        batch.delete(shardRef);
      }
    }
    await batch.commit();
  }

  lastPushedShardHashes.set(cacheKey, nextHashMap);
  lastPushedShardManifest.set(cacheKey, nextManifest);

  const syncedSocietySettings = buildSyncedSocietySettings(data);
  const subDocRef = doc(db, 'companies', tenantCompanyId, 'companyStores', subCompanyId);
  const subHeaderPayload = {
    companyId: tenantCompanyId,
    subCompanyId,
    ownerUid: currentUserUid,
    syncSchemaVersion: 2,
    shardManifest: nextManifest,
    company: sanitizeCompanyHeader(data.company, subCompanyId, syncedSocietySettings),
    accountGroups: sanitizeForFirestore(data.accountGroups || []).slice(0, 1000),
    gstPortalData: sanitizeForFirestore(data.gstPortalData || {}),
    ...(syncedSocietySettings ? { societySettings: syncedSocietySettings } : {}),
    pinRequired: Boolean(data.pinRequired),
    securityPin: String(data.securityPin || '').slice(0, 20),
    softwareVersion: String(data.softwareVersion || APP_VERSION_TAG).slice(0, 30),
    standardLedgersSeeded: Boolean(data.standardLedgersSeeded),
    updatedAtMs: now,
    updatedAtIso: nowIso,
    updatedByDevice: DEVICE_SESSION_ID.slice(0, 64),
    serverTime: serverTimestamp(),
  };
  await setDoc(subDocRef, subHeaderPayload, { merge: true });
  lastPushedHeaderHashes.set(cacheKey, headerHash);
  return true;
}

/**
 * Deletes an isolated secondary company store and all of its sharded datasets from Firestore.
 */
export async function deleteCompanyStoreFromCloud(targetCompanyId: string): Promise<boolean> {
  if (!targetCompanyId || isFirestoreQuotaPaused()) return false;
  const currentUser = auth.currentUser;
  if (!currentUser || !isCloudAuthVerifiedUser(currentUser)) return false;
  const tenantCompanyId = `cmp_${currentUser.uid}`;
  const cleanTargetId = String(targetCompanyId).trim();
  if (!cleanTargetId || cleanTargetId === tenantCompanyId) return false;

  const storePath = `companies/${tenantCompanyId}/companyStores/${cleanTargetId}`;
  try {
    const shardsSnap = await getDocs(
      query(
        collection(db, 'companies', tenantCompanyId, 'companyStores', cleanTargetId, 'dataShards'),
        where('ownerUid', '==', currentUser.uid)
      )
    );
    const docs = shardsSnap.docs;
    for (let i = 0; i < docs.length; i += MAX_BATCH_OPS) {
      const batch = writeBatch(db);
      docs.slice(i, i + MAX_BATCH_OPS).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'companies', tenantCompanyId, 'companyStores', cleanTargetId));
    const cacheKey = `${tenantCompanyId}::${cleanTargetId}`;
    lastPushedShardHashes.delete(cacheKey);
    lastPushedShardManifest.delete(cacheKey);
    lastPushedHeaderHashes.delete(cacheKey);
    return true;
  } catch (error) {
    logFirestoreError(error, OperationType.DELETE, storePath);
    return false;
  }
}

/**
 * Pushes the authenticated user's company dataset to Firestore using strictly isolated paths:
 * - Primary company (`cmp_<uid>`) -> `/companies/cmp_<uid>` + `.../dataShards/*`
 * - Secondary company (`cmp_...`) -> `/companies/cmp_<uid>/companyStores/{companyId}` + `.../dataShards/*`
 *   (NEVER overwrites primary company's root header, settings, or top-level shards!)
 */
export async function pushAppDataToCloud(data: AppData): Promise<boolean> {
  if (isApplyingRemoteChange) return false;
  if (firestoreQuotaPaused || isFirestoreQuotaPaused()) return false;

  const currentUser = auth.currentUser;
  if (!currentUser) return false;

  // Firestore security rules allow verified email or Firebase Phone Auth users
  if (!isCloudAuthVerifiedUser(currentUser)) {
    return false;
  }

  if (getStorageMode(currentUser.uid) === 'local') {
    return false;
  }

  const tenantCompanyId = `cmp_${currentUser.uid}`;
  const activeCompanyId =
    data.company?.id && String(data.company.id).trim()
      ? String(data.company.id).trim()
      : tenantCompanyId;
  const payloadCacheKey = `${tenantCompanyId}::${activeCompanyId}`;
  const payloadHash = computeAppDataContentHash(data, activeCompanyId);
  if (payloadHash && lastPushedPayloadHashes.get(payloadCacheKey) === payloadHash) {
    // Identical content already synced — skip all Firestore writes (including members doc)
    return true;
  }

  const isPrimaryCompanyActive = activeCompanyId === tenantCompanyId;
  let currentWritePath = `companies/${tenantCompanyId}`;
  const docRef = doc(db, 'companies', tenantCompanyId);

  try {
    const now = Date.now();
    const nowIso = new Date().toISOString();
    lastPushedTimestamp = now;

    // 1. Ensure company membership/role doc exists for owner/member verification in Firestore rules
    const activeOperator = data.activeUser;
    const ownerMemberRole = 'ADMIN';
    const memberEmail = String(currentUser.email || activeOperator?.email || '').slice(0, 200);
    const memberName = String(currentUser.displayName || activeOperator?.name || 'Administrator').slice(0, 120);
    const memberSig = `${currentUser.uid}:${ownerMemberRole}:${memberEmail}`;
    if (memberSig !== lastSyncedMemberSignature) {
      currentWritePath = `companies/${tenantCompanyId}/members/${currentUser.uid}`;
      const memberRef = doc(db, 'companies', tenantCompanyId, 'members', currentUser.uid);
      await setDoc(memberRef, {
        uid: currentUser.uid,
        companyId: tenantCompanyId,
        email: memberEmail,
        name: memberName,
        role: ownerMemberRole,
        updatedAtMs: now,
        updatedAtIso: nowIso,
      });
      lastSyncedMemberSignature = memberSig;
    }

    // Build strictly isolated per-company stores map
    const allowedCompanyIds = new Set<string>(
      (Array.isArray(data.companiesList) ? data.companiesList : [])
        .map((c) => (c?.id ? String(c.id).trim() : ''))
        .filter(Boolean)
    );
    allowedCompanyIds.add(activeCompanyId);

    const isolatedStoresToPush: { [companyId: string]: Partial<AppData> } = {};
    if (data.companiesStores && typeof data.companiesStores === 'object') {
      for (const [cid, cStore] of Object.entries(data.companiesStores)) {
        if (cid && cStore && typeof cStore === 'object' && allowedCompanyIds.has(cid)) {
          isolatedStoresToPush[cid] = cStore;
        }
      }
    }
    for (const cid of allowedCompanyIds) {
      if (cid !== activeCompanyId && !isolatedStoresToPush[cid]) {
        const localSibling = loadCompanyStoreFromLocalStorage(cid, currentUser.uid);
        if (localSibling) isolatedStoresToPush[cid] = localSibling;
      }
    }
    isolatedStoresToPush[activeCompanyId] = extractCompanyStoreSnapshot(data);

    const normalizedCompaniesList = mergeCompaniesList(
      undefined,
      data.companiesList,
      undefined,
      { ...data.company, id: activeCompanyId }
    );

    const pushPayloadData: AppData = {
      ...data,
      company: { ...data.company, id: activeCompanyId },
      companiesList: normalizedCompaniesList,
      companiesStores: isolatedStoresToPush,
    };

    // 2A. If a secondary company is active, write ALL of its datasets & header strictly under its own isolated sub-collection!
    let subCompanyChanged = false;
    if (!isPrimaryCompanyActive) {
      currentWritePath = `companies/${tenantCompanyId}/companyStores/${activeCompanyId}`;
      subCompanyChanged = await pushSubCompanyStoreToCloud(
        tenantCompanyId,
        activeCompanyId,
        pushPayloadData,
        now,
        nowIso,
        currentUser.uid
      );
    }

    // 2B. Build shards for root tenant doc:
    //     - Primary active: push ALL shards + primary header
    //     - Secondary active: push ONLY `companiesList` & legacy `companiesStores` mirror shards (NEVER touch primary company header/data!)
    const prevHashMap = lastPushedShardHashes.get(tenantCompanyId) || new Map<string, string>();
    const prevManifest = lastPushedShardManifest.get(tenantCompanyId) || {};
    const nextHashMap = new Map<string, string>();
    const nextManifest: Record<string, number> = { ...prevManifest };

    type PendingWriteOp =
      | { type: 'set'; shardId: string; payload: Record<string, any> }
      | { type: 'delete'; shardId: string };

    const pendingOps: PendingWriteOp[] = [];
    const keysToPush: readonly ShardedCollectionKey[] = isPrimaryCompanyActive
      ? SHARDED_COLLECTION_KEYS.filter((k) => k !== 'companiesStores')
      : (['companiesList', 'companiesStores'] as const);

    for (const collectionKey of keysToPush) {
      const sourceArr = getCollectionSourceArray(pushPayloadData, collectionKey);
      const shards = buildShardsForCollection(collectionKey, sourceArr);
      nextManifest[collectionKey] = shards.length;

      for (const shard of shards) {
        const shardHash = hashString(shard.jsonString);
        nextHashMap.set(shard.shardId, shardHash);
        if (prevHashMap.get(shard.shardId) !== shardHash) {
          pendingOps.push({
            type: 'set',
            shardId: shard.shardId,
            payload: {
              id: shard.shardId,
              companyId: tenantCompanyId,
              ownerUid: currentUser.uid,
              collectionKey,
              shardIndex: shard.shardIndex,
              items: shard.items,
              itemCount: shard.items.length,
              updatedAtMs: now,
              updatedAtIso: nowIso,
            },
          });
        }
      }

      const prevCount = prevManifest[collectionKey] || 0;
      if (prevCount > shards.length) {
        for (let idx = shards.length; idx < prevCount; idx++) {
          const staleShardId = `${collectionKey}_${String(idx).padStart(4, '0')}`;
          pendingOps.push({ type: 'delete', shardId: staleShardId });
        }
      }
    }

    if (!isPrimaryCompanyActive) {
      for (const [shardId, hash] of prevHashMap.entries()) {
        if (!shardId.startsWith('companiesList_') && !shardId.startsWith('companiesStores_')) {
          nextHashMap.set(shardId, hash);
        }
      }
    }

    const headerHash = isPrimaryCompanyActive
      ? buildStableHeaderSignature(pushPayloadData, tenantCompanyId, nextManifest)
      : lastPushedHeaderHashes.get(tenantCompanyId) || '';
    const headerChanged = isPrimaryCompanyActive
      ? lastPushedHeaderHashes.get(tenantCompanyId) !== headerHash
      : false;

    if (pendingOps.length === 0 && !headerChanged && !subCompanyChanged) {
      return true;
    }

    // 3. Commit dirty/deleted shards on root tenant path
    if (pendingOps.length > 0) {
      currentWritePath = `companies/${tenantCompanyId}/dataShards`;
      for (let i = 0; i < pendingOps.length; i += MAX_BATCH_OPS) {
        const slice = pendingOps.slice(i, i + MAX_BATCH_OPS);
        const batch = writeBatch(db);
        for (const op of slice) {
          const shardRef = doc(db, 'companies', tenantCompanyId, 'dataShards', op.shardId);
          if (op.type === 'set') {
            batch.set(shardRef, op.payload);
          } else {
            batch.delete(shardRef);
          }
        }
        await batch.commit();
      }
      lastPushedShardHashes.set(tenantCompanyId, nextHashMap);
      lastPushedShardManifest.set(tenantCompanyId, nextManifest);
    }

    // 4. Write root company header ONLY when the PRIMARY company is active.
    //    When a secondary company is active, ONLY bump sync metadata & shardManifest on root (never overwrite primary company's header/settings!).
    if (isPrimaryCompanyActive && (headerChanged || pendingOps.length > 0)) {
      currentWritePath = `companies/${tenantCompanyId}`;
      const syncedSocietySettings = buildSyncedSocietySettings(data);
      const headerPayload = {
        companyId: tenantCompanyId,
        ownerUid: currentUser.uid,
        syncSchemaVersion: 2,
        shardManifest: nextManifest,
        company: sanitizeCompanyHeader(pushPayloadData.company, tenantCompanyId, syncedSocietySettings),
        accountGroups: sanitizeForFirestore(data.accountGroups || []).slice(0, 1000),
        userProfiles: sanitizeUserProfiles(data.userProfiles),
        gstPortalData: sanitizeForFirestore(data.gstPortalData || {}),
        ...(syncedSocietySettings ? { societySettings: syncedSocietySettings } : {}),
        pinRequired: Boolean(data.pinRequired),
        securityPin: String(data.securityPin || '').slice(0, 20),
        softwareVersion: String(data.softwareVersion || APP_VERSION_TAG).slice(0, 30),
        standardLedgersSeeded: Boolean(data.standardLedgersSeeded),
        updatedAtMs: now,
        updatedAtIso: nowIso,
        updatedByDevice: DEVICE_SESSION_ID.slice(0, 64),
        serverTime: serverTimestamp(),
      };

      await setDoc(docRef, headerPayload, { merge: true });
      lastPushedHeaderHashes.set(tenantCompanyId, headerHash);
      recordSyncedSocietyBaseline(tenantCompanyId, pushPayloadData);
    } else if (!isPrimaryCompanyActive && (pendingOps.length > 0 || subCompanyChanged)) {
      // Only update metadata & manifest if the primary root doc already exists (avoid creating a headerless shell)
      currentWritePath = `companies/${tenantCompanyId}`;
      const rootSnap = await getDoc(docRef);
      if (rootSnap.exists()) {
        await setDoc(
          docRef,
          {
            shardManifest: nextManifest,
            updatedAtMs: now,
            updatedAtIso: nowIso,
            updatedByDevice: DEVICE_SESSION_ID.slice(0, 64),
            serverTime: serverTimestamp(),
          },
          { merge: true }
        );
      }
    }

    if (payloadHash) {
      lastPushedPayloadHashes.set(payloadCacheKey, payloadHash);
    }
    return true;
  } catch (error) {
    logFirestoreError(error, OperationType.WRITE, currentWritePath);
    return false;
  }
}

async function fetchShardsForCompany(companyId: string): Promise<Array<Record<string, any>>> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) return [];
  const shardsPath = `companies/${companyId}/dataShards`;
  try {
    const q = query(
      collection(db, 'companies', companyId, 'dataShards'),
      where('ownerUid', '==', currentUid)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  } catch (error) {
    logFirestoreError(error, OperationType.LIST, shardsPath);
    return [];
  }
}

async function fetchSubCompanyShards(
  tenantCompanyId: string,
  subCompanyId: string
): Promise<Array<Record<string, any>>> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || !subCompanyId || subCompanyId === tenantCompanyId) return [];
  const shardsPath = `companies/${tenantCompanyId}/companyStores/${subCompanyId}/dataShards`;
  try {
    const q = query(
      collection(db, 'companies', tenantCompanyId, 'companyStores', subCompanyId, 'dataShards'),
      where('ownerUid', '==', currentUid)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  } catch (error) {
    logFirestoreError(error, OperationType.LIST, shardsPath);
    return [];
  }
}

function assembleSubCompanyStoreFromDoc(
  subCompanyId: string,
  subHeader: Record<string, any>,
  shardDocs: Array<Record<string, any>>
): { store: Partial<AppData>; company?: CompanyDetails } {
  const buckets = new Map<string, Array<{ shardIndex: number; items: any[] }>>();
  for (const sDoc of shardDocs) {
    const key = String(sDoc.collectionKey || '');
    if (!key) continue;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push({
      shardIndex: Number(sDoc.shardIndex || 0),
      items: Array.isArray(sDoc.items) ? sDoc.items : [],
    });
  }
  const readArr = (key: string): any[] => {
    const bucket = buckets.get(key);
    if (!bucket || bucket.length === 0) return [];
    bucket.sort((a, b) => a.shardIndex - b.shardIndex);
    const out: any[] = [];
    for (const part of bucket) out.push(...part.items);
    return out;
  };
  const unifiedHeads = normalizeSocietyHeadsList(
    readArr('societyMaintenanceHeads'),
    readArr('societyHeads')
  );
  const logs = readArr('auditLogs');
  const hydrated = hydrateCompanyAndSocietySettings(subCompanyId, subHeader);
  const store: Partial<AppData> = {
    accounts: readArr('accounts'),
    accountGroups: Array.isArray(subHeader.accountGroups) ? subHeader.accountGroups : [],
    items: readArr('items'),
    parties: readArr('parties'),
    invoices: readArr('invoices'),
    purchaseOrders: readArr('purchaseOrders'),
    purchaseInvoices: readArr('purchaseInvoices'),
    vouchers: readArr('vouchers'),
    debitCreditNotes: readArr('debitCreditNotes'),
    stockAdjustments: readArr('stockAdjustments'),
    godowns: readArr('godowns'),
    itemBatches: readArr('itemBatches'),
    serialNumbers: readArr('serialNumbers'),
    stockTransfers: readArr('stockTransfers'),
    bankStatements: readArr('bankStatements'),
    budgets: readArr('budgets'),
    employees: readArr('employees'),
    payrolls: readArr('payrolls'),
    bomRecipes: readArr('bomRecipes'),
    productionBatches: readArr('productionBatches'),
    societySettings: hydrated.societySettings,
    societyWings: readArr('societyWings'),
    societyUnits: readArr('societyUnits'),
    societyMaintenanceHeads: unifiedHeads,
    societyHeads: unifiedHeads,
    societyBills: readArr('societyBills'),
    societyReceipts: readArr('societyReceipts'),
    societyNotices: readArr('societyNotices'),
    societyComplaints: readArr('societyComplaints'),
    gstPortalData: subHeader.gstPortalData || {
      gstr2aEntries: [],
      gstr2bEntries: [],
      filedReturns: [],
      gstr9Adjustments: {},
    },
    auditLogs: logs,
    auditTrail: logs,
    auditVersions: readArr('auditVersions'),
    deletedVault: readArr('deletedVault'),
    standardLedgersSeeded: Boolean(subHeader.standardLedgersSeeded),
    pinRequired: Boolean(subHeader.pinRequired),
    securityPin: subHeader.securityPin ?? null,
    softwareVersion: subHeader.softwareVersion || APP_VERSION_TAG,
  };
  return { store, company: hydrated.company };
}

/**
 * Subscribes to real-time changes from Firestore scoped strictly to the signed-in user's company.
 */
export function subscribeToCloudSync(
  companyId: string,
  onRemoteUpdate: (newData: AppData) => void,
  onStatusChange: (status: CloudSyncStatus, lastSyncTime?: string) => void
): () => void {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    onStatusChange('offline');
    return () => {};
  }

  if (getStorageMode(currentUser.uid) === 'local' || !isCloudAuthVerifiedUser(currentUser)) {
    onStatusChange('local');
    return () => {};
  }

  if (isFirestoreQuotaPaused()) {
    onStatusChange('error');
    return () => {};
  }

  const targetCompanyId = `cmp_${currentUser.uid}`;
  const docPath = `companies/${targetCompanyId}`;
  const docRef = doc(db, 'companies', targetCompanyId);

  onStatusChange('syncing');

  const unsubscribe = onSnapshot(
    docRef,
    async (snapshot) => {
      if (!snapshot.exists()) {
        onStatusChange('connected', new Date().toLocaleTimeString());
        return;
      }

      const remoteData = snapshot.data();
      if (!remoteData) return;

      if (remoteData.updatedByDevice === DEVICE_SESSION_ID) {
        onStatusChange('connected', new Date().toLocaleTimeString());
        return;
      }

      const remoteTimestamp = remoteData.updatedAtMs || 0;
      if (remoteTimestamp > lastPushedTimestamp) {
        isApplyingRemoteChange = true;
        try {
          const shardDocs =
            Number(remoteData.syncSchemaVersion || 0) >= 2
              ? await fetchShardsForCompany(targetCompanyId)
              : [];

          const assembledRemote = assembleAppDataFromShardsAndHeader(
            targetCompanyId,
            remoteData,
            shardDocs
          );
          // Mirror every remote per-company store into its strictly isolated localStorage key
          if (assembledRemote.companiesStores && typeof assembledRemote.companiesStores === 'object') {
            for (const [cid, cStore] of Object.entries(assembledRemote.companiesStores)) {
              if (cid && cStore && hasCompanyStoreData(cStore)) {
                saveCompanyStoreToLocalStorage(cid, cStore, currentUser.uid);
              }
            }
          }
          if (assembledRemote.company?.id) {
            const remoteActiveId = assembledRemote.company.id;
            const remoteActiveStore =
              remoteActiveId !== targetCompanyId && assembledRemote.companiesStores?.[remoteActiveId]
                ? assembledRemote.companiesStores[remoteActiveId]
                : null;
            if (remoteActiveStore) {
              Object.assign(assembledRemote, remoteActiveStore, {
                company: assembledRemote.company,
                companiesList: assembledRemote.companiesList,
                companiesStores: assembledRemote.companiesStores,
              });
            }
          }

          // Always mirror the root primary company's assembled snapshot strictly under its own key
          const rootAssembledId = assembledRemote.company?.id || targetCompanyId;
          const rootSnap = extractCompanyStoreSnapshot(assembledRemote);
          if (rootAssembledId && hasCompanyStoreData(rootSnap)) {
            saveCompanyStoreToLocalStorage(rootAssembledId, rootSnap, currentUser.uid);
          }

          const localBaseline = readRawLocalAppDataForUser(currentUser.uid);
          const mergedData = mergeCloudAndLocalAppData(localBaseline, assembledRemote, {
            baselineIds: lastSyncedSocietyBaseline.get(targetCompanyId),
          });

          // Only prime primary company's shard & header diff caches when mergedData IS the primary company
          if (mergedData.company?.id === targetCompanyId) {
            primeSyncCachesFromAppData(targetCompanyId, mergedData, remoteData);
          } else {
            primeSyncCachesFromAppData(targetCompanyId, assembledRemote, remoteData);
          }

          saveAppData(mergedData, currentUser.uid, { suppressCloudEvent: true });
          onRemoteUpdate(mergedData);
          onStatusChange('connected', new Date().toLocaleTimeString());
        } finally {
          setTimeout(() => {
            isApplyingRemoteChange = false;
          }, 300);
        }
      } else {
        onStatusChange('connected', new Date().toLocaleTimeString());
      }
    },
    (error) => {
      logFirestoreError(error, OperationType.GET, docPath);
      onStatusChange('error');
    }
  );

  return unsubscribe;
}

/**
 * Manually fetches the latest cloud data (header + sub-collection shards) on-demand for the signed-in user's company,
 * and safely merges & deduplicates any concurrent local records WITHOUT cross-company leakage.
 */
export async function pullLatestFromCloud(
  companyId?: string,
  localDataOverride?: AppData | null
): Promise<AppData | null> {
  if (isFirestoreQuotaPaused()) return null;
  const currentUser = auth.currentUser;
  if (!currentUser || !isCloudAuthVerifiedUser(currentUser)) return null;

  const tenantCompanyId = `cmp_${currentUser.uid}`;
  const docPath = `companies/${tenantCompanyId}`;

  try {
    const docRef = doc(db, 'companies', tenantCompanyId);
    const [snap, shardDocs] = await Promise.all([
      getDoc(docRef),
      fetchShardsForCompany(tenantCompanyId),
    ]);

    if (snap.exists()) {
      const remoteData = snap.data();
      const assembled = assembleAppDataFromShardsAndHeader(tenantCompanyId, remoteData, shardDocs);

      // Persist every remote company's isolated store cleanly under its own companyId key
      const remoteStores = assembled.companiesStores || {};
      for (const [cid, cStore] of Object.entries(remoteStores)) {
        if (cid && cStore && hasCompanyStoreData(cStore)) {
          saveCompanyStoreToLocalStorage(cid, cStore, currentUser.uid);
        }
      }

      // If caller asked for a specific companyId (e.g., active switched company), ensure we hydrate strictly that company's store
      const desiredActiveId =
        (companyId && companyId.trim()) ||
        getActiveCompanyId(currentUser.uid) ||
        assembled.company?.id ||
        tenantCompanyId;
      const assembledId = assembled.company?.id || tenantCompanyId;

      if (assembledId !== tenantCompanyId && remoteStores[assembledId]) {
        Object.assign(assembled, remoteStores[assembledId], {
          company: assembled.company,
          companiesList: assembled.companiesList,
          companiesStores: remoteStores,
        });
      }

      const localBaseline =
        localDataOverride !== undefined
          ? localDataOverride
          : readRawLocalAppDataForUser(currentUser.uid);
      const merged = mergeCloudAndLocalAppData(localBaseline, assembled, {
        baselineIds: lastSyncedSocietyBaseline.get(tenantCompanyId),
      });

      // Ensure active company matches desiredActiveId strictly — NEVER leak Company A's books into Company B
      if (desiredActiveId && desiredActiveId !== tenantCompanyId) {
        const subDocRef = doc(db, 'companies', tenantCompanyId, 'companyStores', desiredActiveId);
        const [subSnap, subShards] = await Promise.all([
          getDoc(subDocRef).catch(() => null),
          fetchSubCompanyShards(tenantCompanyId, desiredActiveId),
        ]);
        const matchedMeta = (merged.companiesList || []).find((c) => c.id === desiredActiveId);
        let desiredStore: Partial<AppData> | null = null;
        let subCompanyHeader: CompanyDetails | undefined;
        if (subSnap && subSnap.exists()) {
          const assembledSub = assembleSubCompanyStoreFromDoc(
            desiredActiveId,
            subSnap.data() || {},
            subShards
          );
          desiredStore = assembledSub.store;
          subCompanyHeader = assembledSub.company;
          if (hasCompanyStoreData(desiredStore)) {
            saveCompanyStoreToLocalStorage(desiredActiveId, desiredStore, currentUser.uid);
          }
        }
        if (!desiredStore || !hasCompanyStoreData(desiredStore)) {
          desiredStore =
            merged.companiesStores?.[desiredActiveId] ||
            loadCompanyStoreFromLocalStorage(desiredActiveId, currentUser.uid) ||
            null;
        }
        if (matchedMeta || subCompanyHeader || desiredStore) {
          primeSyncCachesFromAppData(tenantCompanyId, merged, remoteData);
          const resolvedMeta: CompanyDetails = {
            ...(matchedMeta || merged.company),
            ...(subCompanyHeader || {}),
            id: desiredActiveId,
          };
          const cleanLogs = Array.isArray(desiredStore?.auditLogs)
            ? desiredStore!.auditLogs!
            : Array.isArray(desiredStore?.auditTrail)
              ? desiredStore!.auditTrail!
              : [];
          const cleanHeads =
            Array.isArray(desiredStore?.societyMaintenanceHeads) && desiredStore!.societyMaintenanceHeads!.length > 0
              ? desiredStore!.societyMaintenanceHeads!
              : Array.isArray(desiredStore?.societyHeads)
                ? desiredStore!.societyHeads!
                : [];
          return {
            license: merged.license,
            usersList: merged.usersList,
            userProfiles: merged.userProfiles,
            activeUser: merged.activeUser,
            companiesList: merged.companiesList,
            companiesStores: {
              ...(merged.companiesStores || {}),
              ...(desiredStore ? { [desiredActiveId]: desiredStore } : {}),
            },
            company: resolvedMeta,
            accounts: Array.isArray(desiredStore?.accounts) ? desiredStore!.accounts! : [],
            accountGroups: Array.isArray(desiredStore?.accountGroups) ? desiredStore!.accountGroups! : [],
            items: Array.isArray(desiredStore?.items) ? desiredStore!.items! : [],
            parties: Array.isArray(desiredStore?.parties) ? desiredStore!.parties! : [],
            invoices: Array.isArray(desiredStore?.invoices) ? desiredStore!.invoices! : [],
            purchaseOrders: Array.isArray(desiredStore?.purchaseOrders) ? desiredStore!.purchaseOrders! : [],
            purchaseInvoices: Array.isArray(desiredStore?.purchaseInvoices) ? desiredStore!.purchaseInvoices! : [],
            vouchers: Array.isArray(desiredStore?.vouchers) ? desiredStore!.vouchers! : [],
            debitCreditNotes: Array.isArray(desiredStore?.debitCreditNotes) ? desiredStore!.debitCreditNotes! : [],
            stockAdjustments: Array.isArray(desiredStore?.stockAdjustments) ? desiredStore!.stockAdjustments! : [],
            godowns: Array.isArray(desiredStore?.godowns) ? desiredStore!.godowns! : [],
            itemBatches: Array.isArray(desiredStore?.itemBatches) ? desiredStore!.itemBatches! : [],
            serialNumbers: Array.isArray(desiredStore?.serialNumbers) ? desiredStore!.serialNumbers! : [],
            stockTransfers: Array.isArray(desiredStore?.stockTransfers) ? desiredStore!.stockTransfers! : [],
            bankStatements: Array.isArray(desiredStore?.bankStatements) ? desiredStore!.bankStatements! : [],
            budgets: Array.isArray(desiredStore?.budgets) ? desiredStore!.budgets! : [],
            employees: Array.isArray(desiredStore?.employees) ? desiredStore!.employees! : [],
            payrolls: Array.isArray(desiredStore?.payrolls) ? desiredStore!.payrolls! : [],
            bomRecipes: Array.isArray(desiredStore?.bomRecipes) ? desiredStore!.bomRecipes! : [],
            productionBatches: Array.isArray(desiredStore?.productionBatches) ? desiredStore!.productionBatches! : [],
            societySettings: desiredStore?.societySettings,
            societyWings: Array.isArray(desiredStore?.societyWings) ? desiredStore!.societyWings! : [],
            societyUnits: Array.isArray(desiredStore?.societyUnits) ? desiredStore!.societyUnits! : [],
            societyMaintenanceHeads: cleanHeads,
            societyHeads: cleanHeads,
            societyBills: Array.isArray(desiredStore?.societyBills) ? desiredStore!.societyBills! : [],
            societyReceipts: Array.isArray(desiredStore?.societyReceipts) ? desiredStore!.societyReceipts! : [],
            societyNotices: Array.isArray(desiredStore?.societyNotices) ? desiredStore!.societyNotices! : [],
            societyComplaints: Array.isArray(desiredStore?.societyComplaints) ? desiredStore!.societyComplaints! : [],
            gstPortalData: desiredStore?.gstPortalData || {
              gstr2aEntries: [],
              gstr2bEntries: [],
              filedReturns: [],
              gstr9Adjustments: {},
            },
            auditLogs: cleanLogs,
            auditTrail: cleanLogs,
            auditVersions: Array.isArray(desiredStore?.auditVersions) ? desiredStore!.auditVersions! : [],
            deletedVault: Array.isArray(desiredStore?.deletedVault) ? desiredStore!.deletedVault! : [],
            mediaAttachments: Array.isArray(desiredStore?.mediaAttachments) ? desiredStore!.mediaAttachments! : [],
            standardLedgersSeeded: Boolean(desiredStore?.standardLedgersSeeded),
            pinRequired: Boolean(desiredStore?.pinRequired ?? merged.pinRequired),
            securityPin: desiredStore?.securityPin !== undefined ? desiredStore.securityPin : (merged.securityPin ?? null),
            softwareVersion: desiredStore?.softwareVersion || merged.softwareVersion,
            syncSchemaVersion: 2,
          };
        }
      }

      primeSyncCachesFromAppData(tenantCompanyId, merged, remoteData);
      return merged;
    }
    return null;
  } catch (e) {
    logFirestoreError(e, OperationType.GET, docPath);
    return null;
  }
}

export interface PullCompanyStoreResult {
  store: Partial<AppData> | null;
  companyHeader?: CompanyDetails;
  companiesList?: CompanyDetails[];
  companiesStores?: { [companyId: string]: Partial<AppData> };
  hasCloudData: boolean;
}

/**
 * Triggers an immediate Firestore Cloud Pull strictly isolated for targetCompanyId.
 * Reads dedicated `/companies/{tenantId}/companyStores/{targetCompanyId}` + shards first for secondary companies
 * (falling back to legacy `companiesStores[targetCompanyId]` shards), and never leaks another company's data.
 */
export async function pullCompanyStoreFromCloud(
  targetCompanyId: string,
  userId?: string | null
): Promise<PullCompanyStoreResult> {
  const cleanTargetId = String(targetCompanyId || '').trim();
  if (!cleanTargetId || isFirestoreQuotaPaused()) {
    return { store: null, hasCloudData: false };
  }
  const currentUser = auth.currentUser;
  if (!currentUser || !isCloudAuthVerifiedUser(currentUser)) {
    return { store: null, hasCloudData: false };
  }

  const tenantCompanyId = `cmp_${currentUser.uid}`;
  const isTargetPrimary = cleanTargetId === tenantCompanyId;
  const effectiveUid = userId || currentUser.uid;
  const docPath = isTargetPrimary
    ? `companies/${tenantCompanyId}`
    : `companies/${tenantCompanyId}/companyStores/${cleanTargetId}`;

  try {
    const rootRef = doc(db, 'companies', tenantCompanyId);

    // For secondary companies, read dedicated isolated sub-collection doc + shards first
    if (!isTargetPrimary) {
      const subRef = doc(db, 'companies', tenantCompanyId, 'companyStores', cleanTargetId);
      const [subSnap, subShards, rootSnap] = await Promise.all([
        getDoc(subRef).catch(() => null),
        fetchSubCompanyShards(tenantCompanyId, cleanTargetId),
        getDoc(rootRef).catch(() => null),
      ]);

      let subStore: Partial<AppData> | null = null;
      let subHeaderCompany: CompanyDetails | undefined;
      if (subSnap && subSnap.exists()) {
        const assembledSub = assembleSubCompanyStoreFromDoc(
          cleanTargetId,
          subSnap.data() || {},
          subShards
        );
        subStore = assembledSub.store;
        subHeaderCompany = assembledSub.company;
      }

      if (subStore && hasCompanyStoreData(subStore)) {
        saveCompanyStoreToLocalStorage(cleanTargetId, subStore, effectiveUid);
        return {
          store: subStore,
          companyHeader: subHeaderCompany,
          companiesStores: { [cleanTargetId]: subStore },
          hasCloudData: true,
        };
      }

      // Backward-compatibility fallback: inspect legacy `companiesStores` shards on root tenant doc
      if (rootSnap && rootSnap.exists()) {
        const shardDocs = await fetchShardsForCompany(tenantCompanyId);
        const assembled = assembleAppDataFromShardsAndHeader(tenantCompanyId, rootSnap.data(), shardDocs);
        const remoteStores: { [companyId: string]: Partial<AppData> } = {
          ...(assembled.companiesStores || {}),
        };
        const legacyStore = remoteStores[cleanTargetId] || null;
        for (const [cid, cStore] of Object.entries(remoteStores)) {
          if (cid && cStore && hasCompanyStoreData(cStore)) {
            saveCompanyStoreToLocalStorage(cid, cStore, effectiveUid);
          }
        }
        return {
          store: legacyStore && hasCompanyStoreData(legacyStore) ? legacyStore : null,
          companyHeader: subHeaderCompany,
          companiesList: assembled.companiesList,
          companiesStores: remoteStores,
          hasCloudData: Boolean(legacyStore && hasCompanyStoreData(legacyStore)),
        };
      }

      return {
        store: subStore,
        companyHeader: subHeaderCompany,
        hasCloudData: Boolean(subStore && hasCompanyStoreData(subStore)),
      };
    }

    // Primary company pull (`cmp_<uid>`)
    const [snap, shardDocs] = await Promise.all([
      getDoc(rootRef),
      fetchShardsForCompany(tenantCompanyId),
    ]);

    if (!snap.exists()) {
      return { store: null, hasCloudData: false };
    }

    const remoteData = snap.data();
    const assembled = assembleAppDataFromShardsAndHeader(tenantCompanyId, remoteData, shardDocs);
    const remoteStores: { [companyId: string]: Partial<AppData> } = {
      ...(assembled.companiesStores || {}),
    };

    const rootAssembledCompanyId = assembled.company?.id || tenantCompanyId;
    let targetStore: Partial<AppData> | null = remoteStores[tenantCompanyId] || null;
    if (!targetStore || !hasCompanyStoreData(targetStore)) {
      const rootSnapshot = extractCompanyStoreSnapshot(assembled);
      if (
        (rootAssembledCompanyId === tenantCompanyId || !remoteStores[rootAssembledCompanyId]) &&
        hasCompanyStoreData(rootSnapshot)
      ) {
        targetStore = rootSnapshot;
        remoteStores[tenantCompanyId] = rootSnapshot;
      }
    }

    for (const [cid, cStore] of Object.entries(remoteStores)) {
      if (cid && cStore && hasCompanyStoreData(cStore)) {
        saveCompanyStoreToLocalStorage(cid, cStore, effectiveUid);
      }
    }

    return {
      store: targetStore && hasCompanyStoreData(targetStore) ? targetStore : null,
      companiesList: assembled.companiesList,
      companiesStores: remoteStores,
      hasCloudData: Boolean(targetStore && hasCompanyStoreData(targetStore)),
    };
  } catch (e) {
    logFirestoreError(e, OperationType.GET, docPath);
    return { store: null, hasCloudData: false };
  }
}

function normalizeCloudLicensePhone(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+') && /^\+[1-9]\d{7,14}$/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D+/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return digits.length >= 10 ? `+${digits}` : '';
}

export function isCloudAuthVerifiedUser(user: typeof auth.currentUser): boolean {
  if (!user) return false;
  return Boolean(
    user.emailVerified ||
    Boolean(user.phoneNumber) ||
    user.providerData?.some((p) => p.providerId === 'phone')
  );
}

/**
 * Persists an activated Ed25519 HV-LIC-V3 license and its bound devices (Laptop + Mobile)
 * into Firestore `/licenses/{licenseId}` so other devices signed into the same account
 * automatically recover and authorize without false tamper lockouts.
 */
export async function syncActivatedLicenseToCloud(
  license: LicenseInfo,
  userCtx?: { email?: string; phone?: string; companyId?: string }
): Promise<boolean> {
  if (isFirestoreQuotaPaused()) return false;
  const currentUser = auth.currentUser;
  if (!currentUser || !isCloudAuthVerifiedUser(currentUser)) return false;
  if (!license?.isLicensed || !license?.licenseKey) return false;

  const certKey = license.licenseKey.trim();
  const check = parseAndVerifySignedLicense(certKey, license.machineId, Date.now(), {
    skipMachineCheck: true,
    skipExpiryCheck: true,
  });
  if (!check.isValid || !check.payload) return false;

  const p = check.payload;
  const rawSerial = (license.licenseSerial || p.licenseId || '').trim();
  const docId = (rawSerial || `lic_${p.issuedAtMs || Date.now()}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  const licensePath = `licenses/${docId}`;

  const resolvedEdition = resolveEditionFromPayload(p);
  const resolvedValidity = resolveValidityFromPayload(p);
  const resolvedMaxDevices = resolveLicenseMaxDevices(license, p);
  const currentMachine = getOrGenerateMachineId().trim().toUpperCase();
  const localDevices = mergeRegisteredDevices(license, p);
  const initialDevices: RegisteredDeviceEntry[] =
    localDevices.length > 0
      ? localDevices.slice(0, resolvedMaxDevices)
      : [
          {
            machineId: currentMachine,
            deviceType: isMobileMachineId(currentMachine) ? 'Mobile' : getBrowserDeviceType(),
            deviceLabel: isMobileMachineId(currentMachine) ? 'Mobile / Web Browser' : 'Desktop PC',
            registeredAtIso: new Date().toISOString(),
            lastSeenAtIso: new Date().toISOString(),
          },
        ];

  const ownerEmail = (
    (currentUser.emailVerified ? currentUser.email : '') ||
    userCtx?.email ||
    currentUser.email ||
    ''
  )
    .trim()
    .toLowerCase()
    .slice(0, 200);
  const ownerPhone = normalizeCloudLicensePhone(
    currentUser.phoneNumber || userCtx?.phone || license.trialMobile || ''
  );
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  try {
    const docRef = doc(db, 'licenses', docId);
    const existingSnap = await getDoc(docRef);

    if (existingSnap.exists()) {
      const existingData = existingSnap.data() || {};
      const cap = Math.max(1, Math.min(50, Number(existingData.maxDevices || resolvedMaxDevices || 1)));

      const byMachine = new Map<string, RegisteredDeviceEntry>();
      const existingReg = Array.isArray(existingData.registeredDevices) ? existingData.registeredDevices : [];
      for (const entry of existingReg) {
        const mid = String(entry?.machineId || '').trim().toUpperCase();
        if (mid && mid !== 'ANY_HARDWARE_ID' && !byMachine.has(mid)) {
          byMachine.set(mid, {
            machineId: mid,
            deviceType: entry?.deviceType === 'Mobile' ? 'Mobile' : 'Desktop',
            deviceLabel: String(entry?.deviceLabel || (isMobileMachineId(mid) ? 'Mobile / Browser' : 'Desktop PC')).slice(0, 120),
            registeredAtIso: String(entry?.registeredAtIso || nowIso).slice(0, 40),
            lastSeenAtIso: String(entry?.lastSeenAtIso || nowIso).slice(0, 40),
          });
        }
      }
      const existingBound = Array.isArray(existingData.boundDevices) ? existingData.boundDevices : [];
      for (const midRaw of existingBound) {
        const mid = String(midRaw || '').trim().toUpperCase();
        if (mid && mid !== 'ANY_HARDWARE_ID' && !byMachine.has(mid)) {
          byMachine.set(mid, {
            machineId: mid,
            deviceType: isMobileMachineId(mid) ? 'Mobile' : 'Desktop',
            deviceLabel: isMobileMachineId(mid) ? 'Mobile / Browser' : 'Desktop PC',
            registeredAtIso: nowIso,
            lastSeenAtIso: nowIso,
          });
        }
      }
      for (const d of initialDevices) {
        const mid = d.machineId.trim().toUpperCase();
        if (!mid || mid === 'ANY_HARDWARE_ID') continue;
        if (byMachine.has(mid)) {
          const prev = byMachine.get(mid)!;
          byMachine.set(mid, {
            ...prev,
            lastSeenAtIso: nowIso,
          });
        } else if (byMachine.size < cap) {
          byMachine.set(mid, {
            machineId: mid,
            deviceType: d.deviceType === 'Mobile' ? 'Mobile' : 'Desktop',
            deviceLabel: String(d.deviceLabel || (isMobileMachineId(mid) ? 'Mobile / Browser' : 'Desktop PC')).slice(0, 120),
            registeredAtIso: String(d.registeredAtIso || nowIso).slice(0, 40),
            lastSeenAtIso: nowIso,
          });
        }
      }

      const nextRegistered = Array.from(byMachine.values()).slice(0, cap);
      const nextBound = nextRegistered.map((d) => d.machineId);

      await setDoc(
        docRef,
        {
          boundDevices: nextBound,
          registeredDevices: nextRegistered,
          ...(ownerEmail ? { ownerEmail } : {}),
          ...(ownerPhone ? { ownerPhone } : {}),
          ...(userCtx?.companyId ? { companyId: userCtx.companyId } : {}),
          updatedAtMs: nowMs,
          updatedAtIso: nowIso,
        },
        { merge: true }
      );
      return true;
    }

    const boundDevices = initialDevices.map((d) => d.machineId).slice(0, resolvedMaxDevices);
    const expiresAtMs = Number(p.expiresAtMs || Date.now());
    const expiresAtIso = new Date(expiresAtMs).toISOString();
    const issuedAtMs = Number(p.issuedAtMs || nowMs);
    const activatedAtMs =
      typeof license.activatedAt === 'number' && Number.isFinite(license.activatedAt) && license.activatedAt > 0
        ? license.activatedAt
        : issuedAtMs;
    const amcExpiresAtMs =
      typeof license.amcExpiresAt === 'number' && Number.isFinite(license.amcExpiresAt) && license.amcExpiresAt > 0
        ? license.amcExpiresAt
        : activatedAtMs + ONE_YEAR_AMC_MS;
    const canonicalPlanTier = toPlanTier(resolvedEdition, license.planTier);

    await setDoc(docRef, {
      id: docId,
      ownerUid: currentUser.uid,
      licenseSerial: rawSerial || docId,
      licenseKey: certKey,
      ed25519Certificate: certKey,
      registeredOwner: (p.clientName || license.registeredOwner || 'CLIENT').slice(0, 160),
      machineFingerprintHash: (p.hwid || currentMachine).trim().toUpperCase().slice(0, 128),
      planTier: canonicalPlanTier,
      licenseType: p.plan,
      licenseEdition: resolvedEdition,
      licenseValidity: resolvedValidity,
      licenseMode: p.mode || (resolvedMaxDevices > 1 ? 'MULTI_USER' : 'SINGLE_USER'),
      status: expiresAtMs < nowMs ? 'EXPIRED' : 'ACTIVE',
      maxDevices: resolvedMaxDevices,
      maxSeats: Math.max(1, Number(p.maxSeats || license.maxSeats || 1)),
      boundDevices,
      registeredDevices: initialDevices,
      ...(ownerEmail ? { ownerEmail } : {}),
      ...(ownerPhone ? { ownerPhone } : {}),
      ...(userCtx?.companyId ? { companyId: userCtx.companyId } : {}),
      trialStartDate: (license.trialStartDate || nowIso).slice(0, 40),
      activatedAtIso: (license.activatedAtIso || new Date(issuedAtMs).toISOString()).slice(0, 40),
      activatedAt: activatedAtMs,
      amcExpiresAt: amcExpiresAtMs,
      issuedAtMs,
      expiresAtMs,
      expiresAtIso,
      updatedAtMs: nowMs,
      updatedAtIso: nowIso,
    });
    return true;
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, licensePath);
    return false;
  }
}

/**
 * Queries Firestore `/licenses` for the verified signed-in user's machine-compatible HV-LIC-V3 certificate.
 * Supports Email, Google, and Phone Auth accounts as well as multi-device Laptop + Mobile bindings.
 */
export async function fetchActiveCloudLicenseForUser(liveMachineId?: string): Promise<LicenseInfo | null> {
  if (isFirestoreQuotaPaused()) return null;
  const currentUser = auth.currentUser;
  if (!currentUser || !isCloudAuthVerifiedUser(currentUser)) return null;

  const targetHwid = (liveMachineId || getOrGenerateMachineId()).trim().toUpperCase();
  const licensesPath = 'licenses';
  try {
    const docMap = new Map<string, Record<string, any>>();

    const uidSnap = await getDocs(
      query(collection(db, 'licenses'), where('ownerUid', '==', currentUser.uid))
    );
    uidSnap.docs.forEach((d) => docMap.set(d.id, d.data() || {}));

    if (docMap.size === 0 && currentUser.emailVerified && currentUser.email) {
      try {
        const emailSnap = await getDocs(
          query(collection(db, 'licenses'), where('ownerEmail', '==', currentUser.email.trim().toLowerCase()))
        );
        emailSnap.docs.forEach((d) => docMap.set(d.id, d.data() || {}));
      } catch {
        // secondary lookup failure should not block primary flow
      }
    }

    if (docMap.size === 0 && currentUser.phoneNumber) {
      try {
        const phoneSnap = await getDocs(
          query(collection(db, 'licenses'), where('ownerPhone', '==', currentUser.phoneNumber.trim()))
        );
        phoneSnap.docs.forEach((d) => docMap.set(d.id, d.data() || {}));
      } catch {
        // secondary lookup failure should not block primary flow
      }
    }

    if (docMap.size === 0) return null;

    let bestCandidate: { license: LicenseInfo; expiresAtMs: number; maxDevices: number } | null = null;
    for (const [docId, rec] of docMap.entries()) {
      if (String(rec.status || '').toUpperCase() === 'REVOKED') continue;
      const certKey = String(
        rec.licenseKey ||
          rec.certificate ||
          rec.key ||
          rec.signedCertificate ||
          rec.ed25519Certificate ||
          rec.license?.licenseKey ||
          ''
      ).trim();
      if (!certKey.startsWith('HV-LIC-V3.')) continue;

      const check = parseAndVerifySignedLicense(certKey, targetHwid, Date.now(), {
        skipMachineCheck: true,
      });
      if (!check.isValid || !check.payload) continue;

      const p = check.payload;
      const resolvedEdition = resolveEditionFromPayload(p);
      const resolvedValidity = resolveValidityFromPayload(p);
      const resolvedMaxDevices = resolveLicenseMaxDevices(
        {
          maxDevices: Number(rec.maxDevices || 0) || undefined,
          licenseEdition: resolvedEdition,
          licenseType: p.plan,
        } as LicenseInfo,
        p
      );

      // Only accept if machine matches directly, ANY_HARDWARE_ID, or multi-device license
      const signedHwid = p.hwid.trim().toUpperCase();
      if (signedHwid !== 'ANY_HARDWARE_ID' && signedHwid !== targetHwid && resolvedMaxDevices <= 1) {
        continue;
      }

      const rawDevices: RegisteredDeviceEntry[] = Array.isArray(rec.registeredDevices)
        ? rec.registeredDevices.filter((d: any) => d && typeof d.machineId === 'string')
        : [];
      const boundList: string[] = Array.isArray(rec.boundDevices)
        ? rec.boundDevices.map((m: any) => String(m || '').trim().toUpperCase()).filter(Boolean)
        : [];
      const devMap = new Map<string, RegisteredDeviceEntry>();
      rawDevices.forEach((d) => {
        const mid = d.machineId.trim().toUpperCase();
        if (mid && mid !== 'ANY_HARDWARE_ID' && !devMap.has(mid)) {
          devMap.set(mid, { ...d, machineId: mid });
        }
      });
      boundList.forEach((mid) => {
        if (mid !== 'ANY_HARDWARE_ID' && !devMap.has(mid)) {
          devMap.set(mid, {
            machineId: mid,
            deviceType: isMobileMachineId(mid) ? 'Mobile' : 'Desktop',
            deviceLabel: isMobileMachineId(mid) ? 'Mobile / Browser Device' : 'Desktop PC',
            registeredAtIso: new Date(p.issuedAtMs || Date.now()).toISOString(),
            lastSeenAtIso: String(rec.updatedAtIso || new Date().toISOString()),
          });
        }
      });

      const parsedActivatedIso = rec.activatedAtIso ? Date.parse(String(rec.activatedAtIso)) : NaN;
      const activatedAtMs =
        typeof rec.activatedAt === 'number' && Number.isFinite(rec.activatedAt) && rec.activatedAt > 0
          ? rec.activatedAt
          : Number.isFinite(parsedActivatedIso) && parsedActivatedIso > 0
            ? parsedActivatedIso
            : p.issuedAtMs || Date.now();
      const amcExpiresAtMs =
        typeof rec.amcExpiresAt === 'number' && Number.isFinite(rec.amcExpiresAt) && rec.amcExpiresAt > 0
          ? rec.amcExpiresAt
          : activatedAtMs + ONE_YEAR_AMC_MS;

      const candidate: LicenseInfo = {
        trialStartDate: String(rec.trialStartDate || new Date(p.issuedAtMs || Date.now()).toISOString()),
        trialActivated: true,
        isLicensed: true,
        licenseKey: certKey,
        licenseSerial: p.licenseId || docId,
        registeredOwner: p.clientName || String(rec.registeredOwner || rec.clientName || ''),
        machineId: signedHwid === 'ANY_HARDWARE_ID' ? targetHwid : signedHwid,
        activatedDate: new Date(p.issuedAtMs || Date.now()).toISOString().split('T')[0],
        activatedAtIso: String(rec.activatedAtIso || new Date(activatedAtMs).toISOString()),
        activatedAt: activatedAtMs,
        amcExpiresAt: amcExpiresAtMs,
        expiryDate: new Date(p.expiresAtMs).toISOString().split('T')[0],
        expiresAtIso: new Date(p.expiresAtMs).toISOString(),
        validityDays:
          resolvedValidity === 'LIFETIME' || p.plan === 'PRO_PERPETUAL'
            ? 9999
            : Math.max(1, Math.round((p.expiresAtMs - (p.issuedAtMs || Date.now())) / 86400000)),
        licenseType: p.plan,
        licenseEdition: resolvedEdition,
        planTier: toPlanTier(resolvedEdition, rec.planTier ? String(rec.planTier) : undefined),
        licenseValidity: resolvedValidity,
        licenseMode: p.mode,
        maxSeats: p.maxSeats,
        maxDevices: resolvedMaxDevices,
        registeredDevices: Array.from(devMap.values()),
        lastKnownTimestamp: new Date().toISOString(),
        clockTamperDetected: false,
        vaultTampered: false,
      };
      if (
        !bestCandidate ||
        resolvedMaxDevices > bestCandidate.maxDevices ||
        (resolvedMaxDevices === bestCandidate.maxDevices && p.expiresAtMs > bestCandidate.expiresAtMs)
      ) {
        bestCandidate = {
          license: candidate,
          expiresAtMs: p.expiresAtMs,
          maxDevices: resolvedMaxDevices,
        };
      }
    }

    return bestCandidate ? bestCandidate.license : null;
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, licensesPath);
    return null;
  }
}

export interface AdminCloudLicenseItem {
  id: string;
  licenseSerial: string;
  certificate: string;
  registeredOwner: string;
  ownerEmail?: string;
  ownerPhone?: string;
  ownerUid?: string;
  edition: string;
  planTier?: PlanTier;
  validity: string;
  status: string;
  maxDevices: number;
  activatedAt?: number;
  amcExpiresAt?: number;
  boundMobile?: string;
  boundDevices: string[];
  registeredDevices: RegisteredDeviceEntry[];
  licenseVersion: number;
  revokedMachineIds: string[];
  lastResetAtIso?: string;
  lastResetReason?: string;
  updatedAtIso: string;
}

export async function listAllLicensesForAdmin(): Promise<AdminCloudLicenseItem[]> {
  if (isFirestoreQuotaPaused()) return [];
  const currentUser = auth.currentUser;
  if (
    !currentUser ||
    !isCloudAuthVerifiedUser(currentUser) ||
    !isSuperAdminIdentity({ email: currentUser.email, phone: currentUser.phoneNumber })
  ) {
    return [];
  }
  const path = 'licenses';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs
      .map((d) => {
        const data = d.data() || {};
        const boundList = Array.isArray(data.boundDevices)
          ? data.boundDevices.map((m: any) => String(m || '').trim().toUpperCase()).filter(Boolean)
          : [];
        const regList = Array.isArray(data.registeredDevices) ? data.registeredDevices : [];
        const revokedList = Array.isArray(data.revokedMachineIds)
          ? data.revokedMachineIds.map((m: any) => String(m || '').trim().toUpperCase()).filter(Boolean)
          : [];
        const rawActivated = typeof data.activatedAt === 'number' ? data.activatedAt : undefined;
        const rawAmcExp = typeof data.amcExpiresAt === 'number' ? data.amcExpiresAt : undefined;
        return {
          id: d.id,
          licenseSerial: String(data.licenseSerial || d.id),
          certificate: String(data.licenseKey || data.certificate || data.ed25519Certificate || ''),
          registeredOwner: String(data.registeredOwner || data.clientName || 'CLIENT'),
          ownerEmail: String(data.ownerEmail || ''),
          ownerPhone: String(data.ownerPhone || ''),
          ownerUid: String(data.ownerUid || ''),
          edition: String(data.licenseEdition || data.planTier || 'BUSINESS'),
          planTier: toPlanTier(undefined, String(data.planTier || data.licenseEdition || 'BUSINESS')),
          validity: String(data.licenseValidity || 'LIFETIME'),
          status: String(data.status || 'ACTIVE'),
          maxDevices: Number(data.maxDevices || 1),
          activatedAt: rawActivated,
          amcExpiresAt: rawAmcExp,
          boundMobile: String(data.boundMobile || ''),
          boundDevices: boundList,
          registeredDevices: regList,
          licenseVersion: Number(data.licenseVersion || 1),
          revokedMachineIds: revokedList,
          lastResetAtIso: data.lastResetAtIso ? String(data.lastResetAtIso) : undefined,
          lastResetReason: data.lastResetReason ? String(data.lastResetReason) : undefined,
          updatedAtIso: String(data.updatedAtIso || new Date().toISOString()),
        };
      })
      .sort((a, b) => Date.parse(b.updatedAtIso) - Date.parse(a.updatedAtIso));
  } catch (err) {
    logFirestoreError(err, OperationType.LIST, path);
    return [];
  }
}

export async function approveLicenseDeviceResetAsAdmin(params: {
  licenseId: string;
  resetReason: string;
  clearBoundMobile?: boolean;
  adminIdentity?: string;
}): Promise<boolean> {
  if (isFirestoreQuotaPaused()) {
    throw new Error('Cloud database daily quota paused. Please try again later.');
  }
  const cleanId = (params.licenseId || '').trim();
  if (!cleanId) throw new Error('Invalid license ID.');
  const cleanReason = (params.resetReason || 'Official Device & Mobile Reset by Super Admin').trim().slice(0, 300);

  const docRef = doc(db, 'licenses', cleanId);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      throw new Error(`License record "${cleanId}" not found in Firestore.`);
    }
    const data = snap.data() || {};
    const existingBound = Array.isArray(data.boundDevices)
      ? data.boundDevices.map((m: any) => String(m || '').trim().toUpperCase()).filter(Boolean)
      : [];
    const existingReg = Array.isArray(data.registeredDevices)
      ? data.registeredDevices.map((d: any) => String(d?.machineId || '').trim().toUpperCase()).filter(Boolean)
      : [];
    const existingRevoked = Array.isArray(data.revokedMachineIds)
      ? data.revokedMachineIds.map((m: any) => String(m || '').trim().toUpperCase()).filter(Boolean)
      : [];

    const nextRevoked = Array.from(
      new Set([...existingRevoked, ...existingBound, ...existingReg].filter((m) => m && m !== 'ANY_HARDWARE_ID'))
    );
    const nextVersion = Number(data.licenseVersion || 1) + 1;

    const updatePayload: Record<string, any> = {
      boundDevices: [],
      registeredDevices: [],
      licenseVersion: nextVersion,
      revokedMachineIds: nextRevoked,
      lastResetAtIso: nowIso,
      lastResetReason: cleanReason,
      resetByAdmin: (params.adminIdentity || 'shailendrabanwar@gmail.com').trim(),
      updatedAtMs: nowMs,
      updatedAtIso: nowIso,
    };
    if (params.clearBoundMobile) {
      updatePayload.boundMobile = '';
    }

    await setDoc(docRef, updatePayload, { merge: true });
    return true;
  } catch (err: any) {
    logFirestoreError(err, OperationType.UPDATE, `licenses/${cleanId}`);
    throw new Error(err?.message || 'Failed to execute Super Admin license device reset.');
  }
}

export function subscribeToLicenseKillSwitch(
  licenseSerial: string,
  currentMachineId: string,
  onKilled: (reason: string, minVersion: number) => void
): () => void {
  const serial = (licenseSerial || '').trim();
  const normId = (currentMachineId || '').trim().toUpperCase();
  if (!serial || !normId || isFirestoreQuotaPaused()) {
    return () => {};
  }

  const docRef = doc(db, 'licenses', serial);
  const unsubscribe = onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() || {};
      const revokedList = Array.isArray(data.revokedMachineIds)
        ? data.revokedMachineIds.map((m: any) => String(m || '').trim().toUpperCase())
        : [];
      const cloudVer = Number(data.licenseVersion || 1);
      const isKilled = revokedList.includes(normId) || String(data.status || '').toUpperCase() === 'REVOKED';
      if (isKilled) {
        const reason = String(data.lastResetReason || 'Your license was revoked or reset by Super Admin.');
        onKilled(reason, cloudVer);
      }
    },
    (err) => {
      logFirestoreError(err, OperationType.GET, `licenses/${serial}`);
    }
  );

  return unsubscribe;
}
