import { APP_VERSION_TAG } from './version';
import {
  collection,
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
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  pauseFirestoreForQuota,
} from '../lib/firebase';
import {
  AppData,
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
import { getStorageKey, getStorageMode, saveAppData } from './storage';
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
  }
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error:', JSON.stringify(errInfo));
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
  companyId: string,
  societySettings?: SocietySettings | null
): AppData['company'] {
  const baseCompany: AppData['company'] = company || ({ name: 'Hisab Veda Enterprise' } as AppData['company']);
  const cloned: AppData['company'] = sanitizeForFirestore({ ...baseCompany, id: companyId });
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
      // Split large archived company stores by array field & slices so every shard fits well under MAX_SHARD_BYTES
      const scalarFields: Record<string, any> = {};
      for (const [k, v] of Object.entries(cleanStore)) {
        if (Array.isArray(v)) {
          for (let i = 0; i < v.length; i += 100) {
            result.push({
              storeKey,
              field: k,
              chunkIndex: Math.floor(i / 100),
              data: v.slice(i, i + 100),
            });
          }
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
  targetCompanyId: string,
  headerData: Record<string, any>
): { company: AppData['company']; societySettings?: SocietySettings } {
  const rawCompany: AppData['company'] = {
    ...(headerData.company || { name: 'Hisab Veda Enterprise' }),
    id: targetCompanyId,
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
    return {
      ...remoteData,
      company,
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
  recordSyncedSocietyBaseline(companyId, assembled);
}

/**
 * Pushes the authenticated user's company dataset to Firestore using bounded Sub-Collection Shards
 * (`/companies/{companyId}/dataShards/{shardId}`), eliminating the 1 MB single-document limit.
 */
export async function pushAppDataToCloud(data: AppData): Promise<boolean> {
  if (isApplyingRemoteChange) return false;
  if (isFirestoreQuotaPaused()) return false;

  const currentUser = auth.currentUser;
  if (!currentUser) return false;

  // Firestore security rules strictly require verified email for all cloud writes
  if (!currentUser.emailVerified) {
    return false;
  }

  if (getStorageMode(currentUser.uid) === 'local') {
    return false;
  }

  const companyId = `cmp_${currentUser.uid}`;
  let currentWritePath = `companies/${companyId}`;
  const docRef = doc(db, 'companies', companyId);

  try {
    const now = Date.now();
    const nowIso = new Date().toISOString();
    lastPushedTimestamp = now;

    // 1. Ensure company membership/role doc exists for owner/member verification in Firestore rules
    // Tenant owner (cmp_<uid>) must retain ADMIN privileges on their own Firestore workspace
    const activeOperator = data.activeUser;
    const ownerMemberRole = 'ADMIN';
    const memberEmail = String(currentUser.email || activeOperator?.email || '').slice(0, 200);
    const memberName = String(currentUser.displayName || activeOperator?.name || 'Administrator').slice(0, 120);
    const memberSig = `${currentUser.uid}:${ownerMemberRole}:${memberEmail}`;
    if (memberSig !== lastSyncedMemberSignature) {
      currentWritePath = `companies/${companyId}/members/${currentUser.uid}`;
      const memberRef = doc(db, 'companies', companyId, 'members', currentUser.uid);
      await setDoc(memberRef, {
        uid: currentUser.uid,
        companyId,
        email: memberEmail,
        name: memberName,
        role: ownerMemberRole,
        updatedAtMs: now,
        updatedAtIso: nowIso,
      });
      lastSyncedMemberSignature = memberSig;
    }

    // 2. Build all shards cleanly and diff against cached hashes
    const prevHashMap = lastPushedShardHashes.get(companyId) || new Map<string, string>();
    const prevManifest = lastPushedShardManifest.get(companyId) || {};
    const nextHashMap = new Map<string, string>();
    const nextManifest: Record<string, number> = {};

    type PendingWriteOp =
      | { type: 'set'; shardId: string; payload: Record<string, any> }
      | { type: 'delete'; shardId: string };

    const pendingOps: PendingWriteOp[] = [];

    for (const collectionKey of SHARDED_COLLECTION_KEYS) {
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
              companyId,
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

      // Clean up orphaned trailing shards when collection shrinks
      const prevCount = prevManifest[collectionKey] || 0;
      if (prevCount > shards.length) {
        for (let idx = shards.length; idx < prevCount; idx++) {
          const staleShardId = `${collectionKey}_${String(idx).padStart(4, '0')}`;
          pendingOps.push({ type: 'delete', shardId: staleShardId });
        }
      }
    }

    const headerHash = buildStableHeaderSignature(data, companyId, nextManifest);
    const headerChanged = lastPushedHeaderHashes.get(companyId) !== headerHash;

    // Skip redundant cloud roundtrip completely when neither shards nor header changed
    if (pendingOps.length === 0 && !headerChanged) {
      return true;
    }

    // 3. Commit dirty/deleted shards first in bounded writeBatch chunks (max 380 ops/batch)
    currentWritePath = `companies/${companyId}/dataShards`;
    for (let i = 0; i < pendingOps.length; i += MAX_BATCH_OPS) {
      const slice = pendingOps.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      for (const op of slice) {
        const shardRef = doc(db, 'companies', companyId, 'dataShards', op.shardId);
        if (op.type === 'set') {
          batch.set(shardRef, op.payload);
        } else {
          batch.delete(shardRef);
        }
      }
      await batch.commit();
    }

    // Update incremental diff cache only after shards succeed
    lastPushedShardHashes.set(companyId, nextHashMap);
    lastPushedShardManifest.set(companyId, nextManifest);

    // 4. Write lightweight root company header (license field is excluded per hardened firestore.rules)
    if (headerChanged || pendingOps.length > 0) {
      currentWritePath = `companies/${companyId}`;
      const syncedSocietySettings = data.societySettings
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
      const headerPayload = {
        companyId,
        ownerUid: currentUser.uid,
        syncSchemaVersion: 2,
        shardManifest: nextManifest,
        company: sanitizeCompanyHeader(data.company, companyId, syncedSocietySettings),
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
      lastPushedHeaderHashes.set(companyId, headerHash);
    }
    recordSyncedSocietyBaseline(companyId, data);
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

  if (getStorageMode(currentUser.uid) === 'local' || !currentUser.emailVerified) {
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
          const localBaseline = readRawLocalAppDataForUser(currentUser.uid);
          const mergedData = mergeCloudAndLocalAppData(localBaseline, assembledRemote, {
            baselineIds: lastSyncedSocietyBaseline.get(targetCompanyId),
          });

          // Prime shard & header diff caches so next local edit only writes the modified shard
          primeSyncCachesFromAppData(targetCompanyId, mergedData, remoteData);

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
 * and safely merges & deduplicates any concurrent local Housing Society records.
 */
export async function pullLatestFromCloud(
  companyId?: string,
  localDataOverride?: AppData | null
): Promise<AppData | null> {
  if (isFirestoreQuotaPaused()) return null;
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return null;

  const targetCompanyId =
    companyId && companyId === `cmp_${currentUser.uid}`
      ? companyId
      : `cmp_${currentUser.uid}`;
  const docPath = `companies/${targetCompanyId}`;

  try {
    const docRef = doc(db, 'companies', targetCompanyId);
    const [snap, shardDocs] = await Promise.all([
      getDoc(docRef),
      fetchShardsForCompany(targetCompanyId),
    ]);

    if (snap.exists()) {
      const remoteData = snap.data();
      const assembled = assembleAppDataFromShardsAndHeader(targetCompanyId, remoteData, shardDocs);
      const localBaseline =
        localDataOverride !== undefined
          ? localDataOverride
          : readRawLocalAppDataForUser(currentUser.uid);
      const merged = mergeCloudAndLocalAppData(localBaseline, assembled, {
        baselineIds: lastSyncedSocietyBaseline.get(targetCompanyId),
      });
      primeSyncCachesFromAppData(targetCompanyId, merged, remoteData);
      return merged;
    }
    return null;
  } catch (e) {
    logFirestoreError(e, OperationType.GET, docPath);
    return null;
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
