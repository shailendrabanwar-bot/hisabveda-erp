import { Account, AccountGroup, AppData, AuditEntityType, CompanyDetails, Currency, LicenseInfo } from '../types';
import { initialSampleData } from '../data/sampleData';
import { createDefaultMainGodown, ensureGodowns, ensureUniqueItemBarcodes } from './inventoryBatches';
import { encryptHvBackupPayload } from './backupCrypto';
import { DEFAULT_SOCIETY_SETTINGS } from './societyManagement';
import {
  CLOCK_WATERMARK_STORAGE_KEY,
  getBrowserDeviceType,
  getLastVerifiedServerTimeMs,
  getOrGenerateMachineId,
  isLicenseKilledForMachine,
  isMobileMachineId,
  mergeRegisteredDevices,
  parseAndVerifySignedLicense,
  readConsumedActivationsRegistry,
  readPersistedLicenseMultiLayer,
  readSealedLicenseCacheEnvelope,
  readVerifiedLicenseBackupFromLocalStorage,
  resolveLicenseMaxDevices,
  saveLicenseToDesktopPersistence,
  saveVerifiedLicenseBackupToLocalStorage,
  sealLicenseCacheEnvelope,
  writeConsumedActivationsRegistry,
} from './license';
import { isSuperAdminIdentity } from './rbac';
import { filterBusinessAuditLogs, isLicensingAuditLog } from './auditFilter';

export const OWNER_ADMIN_EMAIL = 'shailendrabanwar@gmail.com';
export const LEGACY_BRAND_PLACEHOLDER = 'HisabVeda Technologies & Trading Pvt Ltd';
export const OFFICIAL_OWNER_COMPANY_NAME = 'HisabVeda Infotech';
export const OFFICIAL_OWNER_ADDRESS =
  'A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh';
export const OFFICIAL_OWNER_PHONE = '+91 8109955303';

export function sanitizeLegacyBrandName(name?: string | null): string {
  const clean = (name || '').trim();
  if (!clean) return '';
  if (clean.toLowerCase() === LEGACY_BRAND_PLACEHOLDER.toLowerCase()) {
    return OFFICIAL_OWNER_COMPANY_NAME;
  }
  return clean;
}

const BASE_STORAGE_KEY = 'apex_accounting_data_v2';
const BASE_ACTIVE_COMPANY_KEY = 'apex_accounting_active_company_v1';
const BASE_STORAGE_MODE_KEY = 'sna_storage_mode';
const CONFIG_STORAGE_KEY = 'sna_app_configuration_v1';
const MACHINE_ID_STORAGE_KEY = 'sna_machine_fingerprint_v1';

export type StorageMode = 'cloud' | 'local';

let activeStorageUserId: string | null = null;
let desktopHydrated = false;
let desktopBeforeUnloadAttached = false;
let lastFlushedStorageKey: string | null = null;
let lastFlushedData: AppData | null = null;
let pendingSaveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSaveTask: {
  storageKey: string;
  data: AppData;
  options?: { suppressCloudEvent?: boolean; immediate?: boolean; skipCompanyStoreSync?: boolean; userId?: string | null };
} | null = null;
let webUnloadFlushAttached = false;
let storageReadOnlyMode = false;

export function setStorageReadOnlyMode(enabled: boolean): void {
  storageReadOnlyMode = Boolean(enabled);
  if (storageReadOnlyMode) {
    if (pendingSaveTimer !== null) {
      clearTimeout(pendingSaveTimer);
      pendingSaveTimer = null;
    }
    pendingSaveTask = null;
    lastFlushedData = null;
    lastFlushedStorageKey = null;
  }
}

export function isStorageReadOnlyMode(): boolean {
  return storageReadOnlyMode;
}

export function isElectronDesktopRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (Boolean(window.hisabvedaDesktop?.isDesktopApp)) return true;
    if (Boolean(window.snaNativeAPI?.isDesktopApp)) return true;
    if (Boolean((window as any).electronAPI)) return true;
    if (Boolean((window as any).process?.versions?.electron)) return true;
    if (window.location?.protocol === 'app:') return true;
    if (typeof navigator !== 'undefined' && /\belectron\b/i.test(navigator.userAgent || '')) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function executeSaveToStorageNow(
  storageKey: string,
  data: AppData,
  options?: { suppressCloudEvent?: boolean; immediate?: boolean; skipCompanyStoreSync?: boolean; userId?: string | null }
): void {
  if (storageReadOnlyMode) return;
  const nowIso = new Date().toISOString();
  const safeLicense = data.license?.isLicensed
    ? data.license
    : resolveAuthoritativeLicense(data.license);
  const stampedData: AppData = safeLicense
    ? {
        ...data,
        license: {
          ...safeLicense,
          lastKnownTimestamp: nowIso,
        },
      }
    : data;

  try {
    localStorage.setItem(storageKey, JSON.stringify(stampedData));
  } catch (err) {
    console.warn('localStorage write skipped/failed:', err);
  }
  if (stampedData.license && !stampedData.license.vaultTampered) {
    try {
      const liveHwid = getOrGenerateMachineId();
      if (stampedData.license.isLicensed) {
        saveVerifiedLicenseBackupToLocalStorage(stampedData.license, liveHwid);
      }
      const existingEnv = readSealedLicenseCacheEnvelope(liveHwid);
      if (!existingEnv.tampered) {
        const nowMs = Date.now();
        sealLicenseCacheEnvelope(
          {
            maxObservedTimeMs: Math.max(nowMs, existingEnv.envelope?.maxObservedTimeMs || 0),
            lastVerifiedServerTimeMs: Math.max(
              getLastVerifiedServerTimeMs(),
              existingEnv.envelope?.lastVerifiedServerTimeMs || 0
            ),
            trialStartDate:
              existingEnv.envelope?.trialStartDate || stampedData.license.trialStartDate || nowIso,
            license: stampedData.license,
          },
          liveHwid
        );
      }
    } catch (err) {
      console.warn('License cache seal notice:', err);
    }
  }
  lastFlushedStorageKey = storageKey;
  lastFlushedData = stampedData;

  // Keep the active company's isolated per-company localStorage store strictly in sync
  if (!options?.skipCompanyStoreSync && stampedData.company?.id && !stampedData.company?.isDemoCompany) {
    const cleanCompanyId = String(stampedData.company.id).trim();
    if (cleanCompanyId) {
      const inferredUid =
        options?.userId !== undefined
          ? options.userId
          : storageKey.startsWith(`${BASE_STORAGE_KEY}_`)
            ? storageKey.slice(BASE_STORAGE_KEY.length + 1)
            : activeStorageUserId;
      const snapshot = extractCompanyStoreSnapshot(stampedData);
      saveCompanyStoreToLocalStorage(cleanCompanyId, snapshot, inferredUid);
      setActiveCompanyId(cleanCompanyId, inferredUid);
    }
  }

  if (typeof window !== 'undefined') {
    if (window.hisabvedaDesktop?.saveWorkspace) {
      window.hisabvedaDesktop.saveWorkspace(storageKey, stampedData).catch((err) => {
        console.warn('Desktop workspace disk mirror failed:', err);
      });
    }
    if (!options?.suppressCloudEvent && typeof CustomEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('sna_data_saved', {
          detail: stampedData
        }));
      } catch (err) {
        console.warn('CustomEvent dispatch skipped:', err);
      }
    }
  }
}

export function flushPendingAppDataSave(): void {
  if (storageReadOnlyMode) {
    if (pendingSaveTimer !== null) {
      clearTimeout(pendingSaveTimer);
      pendingSaveTimer = null;
    }
    pendingSaveTask = null;
    return;
  }
  if (pendingSaveTimer !== null) {
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = null;
  }
  if (pendingSaveTask) {
    const task = pendingSaveTask;
    pendingSaveTask = null;
    try {
      executeSaveToStorageNow(task.storageKey, task.data, task.options);
    } catch (err) {
      console.error('Failed to flush pending accounting data:', err);
    }
  }
}

function ensureWebUnloadFlushAttached(): void {
  if (typeof window === 'undefined' || webUnloadFlushAttached) return;
  webUnloadFlushAttached = true;
  window.addEventListener('beforeunload', flushPendingAppDataSave);
  window.addEventListener('pagehide', flushPendingAppDataSave);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPendingAppDataSave();
      }
    });
  }
}

/**
 * Synchronously hydrates Chromium localStorage from the permanent Electron userData JSON database
 * on boot so cache clears, app updates, or new installs preserve all company data, settings,
 * trial start dates, and activated licenses.
 */
export function hydrateLocalStorageFromDesktop(): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  ensureWebUnloadFlushAttached();
  const bridge = window.hisabvedaDesktop;
  if (!bridge?.getBootstrapState) return;

  if (!desktopBeforeUnloadAttached) {
    desktopBeforeUnloadAttached = true;
    window.addEventListener('beforeunload', () => {
      flushPendingAppDataSave();
      try {
        if (lastFlushedStorageKey && lastFlushedData && bridge.flushSync) {
          let settings: any = null;
          try {
            const rawCfg = localStorage.getItem(CONFIG_STORAGE_KEY);
            if (rawCfg) settings = JSON.parse(rawCfg);
          } catch {
            // ignore config read failure
          }
          bridge.flushSync({
            storageKey: lastFlushedStorageKey,
            data: lastFlushedData,
            settings,
          });
        }
      } catch {
        // ignore flush error on shutdown
      }
    });
  }

  if (desktopHydrated) return;
  desktopHydrated = true;

  try {
    const boot = bridge.getBootstrapState();
    if (!boot) return;

    if (boot.machineId) {
      localStorage.setItem(MACHINE_ID_STORAGE_KEY, boot.machineId);
    }

    const diskClockMs = Number(boot.clockState?.maxObservedTimeMs || boot.vault?.maxObservedTimeMs || 0);
    if (diskClockMs > 0) {
      const localClockMs = Number(localStorage.getItem(CLOCK_WATERMARK_STORAGE_KEY) || 0);
      if (diskClockMs > localClockMs) {
        localStorage.setItem(CLOCK_WATERMARK_STORAGE_KEY, String(diskClockMs));
      }
    }

    const diskLicenseSync =
      typeof bridge.loadLicenseSync === 'function' ? (bridge.loadLicenseSync() as LicenseInfo | null) : null;
    const rawDesktopLicense =
      (diskLicenseSync?.isLicensed ? diskLicenseSync : null) ||
      (boot.vault?.license?.isLicensed ? boot.vault.license : null) ||
      (boot.db?.license?.isLicensed ? boot.db.license : null);

    const liveHwidForBoot = (boot.machineId || getOrGenerateMachineId()).trim().toUpperCase();
    const authoritativeVaultLicense =
      rawDesktopLicense?.isLicensed &&
      rawDesktopLicense?.licenseKey &&
      parseAndVerifySignedLicense(rawDesktopLicense.licenseKey, liveHwidForBoot, Date.now(), {
        skipMachineCheck: true,
        skipExpiryCheck: true,
      }).isValid
        ? (rawDesktopLicense as LicenseInfo)
        : null;

    if (authoritativeVaultLicense) {
      saveVerifiedLicenseBackupToLocalStorage(authoritativeVaultLicense, liveHwidForBoot);
    } else {
      // If browser localStorage has a verified license not yet saved to Electron userData, push it up now
      const localRecovered = readPersistedLicenseMultiLayer(null).license;
      if (localRecovered?.isLicensed) {
        saveLicenseToDesktopPersistence(localRecovered).catch(() => false);
      }
    }

    if (boot.db?.workspaces && typeof boot.db.workspaces === 'object') {
      const entries = Object.entries(boot.db.workspaces as Record<string, { data?: AppData; savedAtMs?: number }>);
      for (const [key, entry] of entries) {
        if (!entry || !entry.data) continue;
        const existingRaw = localStorage.getItem(key);
        if (!existingRaw) {
          const hydratedEntry = authoritativeVaultLicense && !entry.data.license?.isLicensed
            ? { ...entry.data, license: authoritativeVaultLicense }
            : entry.data;
          localStorage.setItem(key, JSON.stringify(hydratedEntry));
        } else if (authoritativeVaultLicense) {
          try {
            const parsedExisting = JSON.parse(existingRaw);
            if (parsedExisting && !parsedExisting.license?.isLicensed) {
              localStorage.setItem(key, JSON.stringify({
                ...parsedExisting,
                license: authoritativeVaultLicense,
              }));
            }
          } catch {
            // ignore malformed existing localStorage JSON
          }
        }
      }
    }

    if (
      authoritativeVaultLicense ||
      boot.vault?.trialActivated ||
      diskLicenseSync?.trialActivated ||
      (Array.isArray(boot.vault?.consumedSerials) && boot.vault.consumedSerials.length > 0)
    ) {
      const liveHwid = boot.machineId || getOrGenerateMachineId();
      const sealedCheck = readSealedLicenseCacheEnvelope(liveHwid);
      const vaultConsumed = Array.isArray(boot.vault?.consumedSerials) ? boot.vault.consumedSerials : [];
      if (vaultConsumed.length > 0) {
        const currentConsumed = readConsumedActivationsRegistry(liveHwid);
        const mergedConsumedMap = new Map<string, {
          licenseId: string;
          nonceHash: string;
          activationCodeHash: string;
          hwid: string;
          consumedAtIso: string;
        }>();
        for (const entry of [...currentConsumed.entries, ...vaultConsumed]) {
          if (entry && entry.licenseId) {
            mergedConsumedMap.set(entry.licenseId, {
              licenseId: String(entry.licenseId),
              nonceHash: String(entry.nonceHash || ''),
              activationCodeHash: String(entry.activationCodeHash || ''),
              hwid: String(entry.hwid || liveHwid),
              consumedAtIso: String(entry.consumedAtIso || new Date().toISOString()),
            });
          }
        }
        const normalizedConsumed = Array.from(mergedConsumedMap.values());
        writeConsumedActivationsRegistry(normalizedConsumed, liveHwid);
        if (!sealedCheck.tampered && (!sealedCheck.envelope?.license?.isLicensed || normalizedConsumed.length > 0)) {
          sealLicenseCacheEnvelope(
            {
              maxObservedTimeMs: Math.max(Date.now(), diskClockMs, sealedCheck.envelope?.maxObservedTimeMs || 0),
              lastVerifiedServerTimeMs: Math.max(
                getLastVerifiedServerTimeMs(),
                sealedCheck.envelope?.lastVerifiedServerTimeMs || 0
              ),
              trialStartDate:
                boot.vault?.trialStartDate ||
                authoritativeVaultLicense?.trialStartDate ||
                sealedCheck.envelope?.trialStartDate ||
                new Date().toISOString(),
              trialActivated: Boolean(boot.vault?.trialActivated || authoritativeVaultLicense?.isLicensed),
              trialBusinessName: boot.vault?.trialBusinessName || authoritativeVaultLicense?.registeredOwner,
              trialMobile: boot.vault?.trialMobile || authoritativeVaultLicense?.trialMobile,
              license: authoritativeVaultLicense || sealedCheck.envelope?.license || null,
              consumedSerials: normalizedConsumed,
            },
            liveHwid
          );
        }
      } else if (
        !sealedCheck.tampered &&
        ((!sealedCheck.envelope?.license?.isLicensed && authoritativeVaultLicense) ||
          (boot.vault?.trialActivated && !sealedCheck.envelope?.trialActivated))
      ) {
        sealLicenseCacheEnvelope(
          {
            maxObservedTimeMs: Math.max(Date.now(), diskClockMs, sealedCheck.envelope?.maxObservedTimeMs || 0),
            lastVerifiedServerTimeMs: Math.max(
              getLastVerifiedServerTimeMs(),
              sealedCheck.envelope?.lastVerifiedServerTimeMs || 0
            ),
            trialStartDate:
              boot.vault?.trialStartDate ||
              authoritativeVaultLicense?.trialStartDate ||
              sealedCheck.envelope?.trialStartDate ||
              new Date().toISOString(),
            trialActivated: Boolean(boot.vault?.trialActivated || authoritativeVaultLicense?.isLicensed),
            trialBusinessName: boot.vault?.trialBusinessName || authoritativeVaultLicense?.registeredOwner,
            trialMobile: boot.vault?.trialMobile || authoritativeVaultLicense?.trialMobile,
            license: authoritativeVaultLicense || sealedCheck.envelope?.license || null,
            consumedSerials: sealedCheck.envelope?.consumedSerials || [],
          },
          liveHwid
        );
      }
    }

    if (boot.db?.settings?.data && !localStorage.getItem(CONFIG_STORAGE_KEY)) {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(boot.db.settings.data));
    }

    if (boot.db?.snapshots && typeof boot.db.snapshots === 'object') {
      for (const [snapKey, snapVal] of Object.entries(boot.db.snapshots)) {
        if (snapVal && !localStorage.getItem(snapKey)) {
          localStorage.setItem(snapKey, JSON.stringify(snapVal));
        }
      }
    }
  } catch (err) {
    console.warn('Desktop disk hydration failed:', err);
  }
}

hydrateLocalStorageFromDesktop();

/**
 * Resolves the authoritative commercial/trial LicenseInfo by cross-checking Electron's
 * AES-256 encrypted vault, hisabveda-db.json, the hardware-bound localStorage sealed envelope,
 * and an optional candidate license (e.g. from localStorage or cloud sync).
 * Prevents an active Ed25519 HV-LIC-V3 certificate from ever being overwritten by an unlicensed snapshot.
 */
export function resolveAuthoritativeLicense(candidateLicense?: LicenseInfo | null): LicenseInfo {
  const nowIso = new Date().toISOString();
  const liveMachineId = getOrGenerateMachineId();
  const bridge = typeof window !== 'undefined' ? window.hisabvedaDesktop : undefined;
  const boot = bridge?.getBootstrapState?.() || null;
  const diskLicenseSync =
    typeof bridge?.loadLicenseSync === 'function' ? (bridge.loadLicenseSync() as LicenseInfo | null) : null;
  const sealedCheck = readSealedLicenseCacheEnvelope(liveMachineId);
  const localBackup = readVerifiedLicenseBackupFromLocalStorage(liveMachineId);

  const candidates: Array<{ source: 'disk' | 'vault' | 'db' | 'sealed' | 'backup' | 'candidate'; lic?: LicenseInfo | null }> = [
    { source: 'disk', lic: diskLicenseSync },
    { source: 'vault', lic: boot?.vault?.license },
    { source: 'db', lic: boot?.db?.license },
    { source: 'sealed', lic: !sealedCheck.tampered ? sealedCheck.envelope?.license : null },
    { source: 'backup', lic: localBackup },
    { source: 'candidate', lic: candidateLicense },
  ];

  let bestVerified: LicenseInfo | null = null;
  let fallbackLicensedMismatchOrExpired: LicenseInfo | null = null;
  let candidateTampered = false;

  for (const item of candidates) {
    const lic = item.lic;
    if (!lic || !lic.isLicensed || !lic.licenseKey) continue;
    if (isLicenseKilledForMachine(lic, liveMachineId)) {
      continue;
    }
    const sigCheck = parseAndVerifySignedLicense(lic.licenseKey, liveMachineId, Date.now(), {
      skipMachineCheck: true,
      skipExpiryCheck: true,
    });
    if (!sigCheck.isValid || !sigCheck.payload) {
      if (item.source === 'candidate') {
        candidateTampered = true;
      }
      continue;
    }

    const signedHwid = sigCheck.payload.hwid.trim().toUpperCase();
    const resolvedMaxDevices = resolveLicenseMaxDevices(lic, sigCheck.payload);
    const mergedDevices = mergeRegisteredDevices(lic, sigCheck.payload);
    const deviceIndex = mergedDevices.findIndex((d) => d.machineId === liveMachineId.trim().toUpperCase());
    const machineMatches =
      signedHwid === 'ANY_HARDWARE_ID' ||
      signedHwid === liveMachineId.trim().toUpperCase() ||
      (deviceIndex >= 0 && deviceIndex < resolvedMaxDevices) ||
      (resolvedMaxDevices > 1 && mergedDevices.length < resolvedMaxDevices);
    const notExpired = sigCheck.payload.expiresAtMs > Date.now();
    if (machineMatches && notExpired) {
      bestVerified = lic;
      break;
    }
    if (!fallbackLicensedMismatchOrExpired) {
      fallbackLicensedMismatchOrExpired = lic;
    }
  }

  const chosenLicensed = bestVerified || fallbackLicensedMismatchOrExpired;
  const isMobileContext = isMobileMachineId(liveMachineId) || getBrowserDeviceType() === 'Mobile';

  const resolvedTrialActivated = Boolean(
    chosenLicensed ||
    diskLicenseSync?.trialActivated ||
    boot?.vault?.trialActivated ||
    (!sealedCheck.tampered && sealedCheck.envelope?.trialActivated) ||
    candidateLicense?.trialActivated ||
    !sealedCheck.exists ||
    isMobileContext
  );

  const candidateStarts = [
    chosenLicensed?.trialStartDate,
    diskLicenseSync?.trialActivated ? diskLicenseSync.trialStartDate : undefined,
    candidateLicense?.trialActivated ? candidateLicense.trialStartDate : undefined,
    !sealedCheck.tampered && (sealedCheck.envelope?.trialActivated || !sealedCheck.exists) ? (sealedCheck.envelope?.trialStartDate || nowIso) : undefined,
    boot?.vault?.trialActivated ? boot.vault.trialStartDate : undefined,
  ]
    .filter(Boolean)
    .map((s) => Date.parse(String(s)))
    .filter((ms) => Number.isFinite(ms) && ms > 0);
  const earliestTrialStart = candidateStarts.length > 0
    ? new Date(Math.min(...candidateStarts)).toISOString()
    : (candidateLicense?.trialStartDate || nowIso);

  const resolvedBusinessName = sanitizeLegacyBrandName(
    chosenLicensed?.registeredOwner ||
      candidateLicense?.registeredOwner ||
      diskLicenseSync?.registeredOwner ||
      (!sealedCheck.tampered ? sealedCheck.envelope?.trialBusinessName : undefined) ||
      boot?.vault?.trialBusinessName ||
      ''
  );

  const resolvedTrialMobile =
    candidateLicense?.trialMobile ||
    diskLicenseSync?.trialMobile ||
    (!sealedCheck.tampered ? sealedCheck.envelope?.trialMobile : undefined) ||
    boot?.vault?.trialMobile ||
    '';

  const vaultTampered = Boolean(
    !bestVerified &&
    (isMobileContext ? candidateTampered : (boot?.vault?.vaultTampered || sealedCheck.tampered || candidateTampered))
  );

  if (
    (!sealedCheck.exists || (chosenLicensed?.isLicensed && !sealedCheck.envelope?.license?.isLicensed) || (isMobileContext && sealedCheck.tampered && !candidateTampered)) &&
    (!sealedCheck.tampered || isMobileContext) &&
    typeof window !== 'undefined' &&
    typeof localStorage !== 'undefined'
  ) {
    sealLicenseCacheEnvelope(
      {
        maxObservedTimeMs: Date.now(),
        lastVerifiedServerTimeMs: getLastVerifiedServerTimeMs(),
        trialStartDate: earliestTrialStart,
        trialActivated: true,
        ...(resolvedBusinessName ? { trialBusinessName: resolvedBusinessName } : {}),
        ...(resolvedTrialMobile ? { trialMobile: resolvedTrialMobile } : {}),
        license: chosenLicensed || null,
      },
      liveMachineId
    );
  }

  if (chosenLicensed) {
    if (bestVerified) {
      saveVerifiedLicenseBackupToLocalStorage(chosenLicensed, liveMachineId);
      if (bridge && !diskLicenseSync?.isLicensed && !boot?.vault?.license?.isLicensed) {
        saveLicenseToDesktopPersistence(chosenLicensed).catch(() => false);
      }
    }
    return {
      ...chosenLicensed,
      registeredOwner: sanitizeLegacyBrandName(chosenLicensed.registeredOwner) || chosenLicensed.registeredOwner,
      trialActivated: true,
      trialStartDate: earliestTrialStart,
      machineId: chosenLicensed.machineId || boot?.machineId || liveMachineId,
      vaultTampered,
    };
  }

  return {
    trialStartDate: earliestTrialStart,
    trialActivated: resolvedTrialActivated,
    ...(resolvedTrialMobile ? { trialMobile: resolvedTrialMobile } : {}),
    isLicensed: false,
    licenseKey: candidateLicense?.licenseKey || '',
    registeredOwner: resolvedBusinessName,
    machineId: boot?.machineId || liveMachineId,
    licenseType: candidateLicense?.licenseType || 'TRIAL',
    lastKnownTimestamp: candidateLicense?.lastKnownTimestamp || nowIso,
    clockTamperDetected: Boolean(candidateLicense?.clockTamperDetected),
    ...(candidateLicense?.issuedLicenses ? { issuedLicenses: candidateLicense.issuedLicenses } : {}),
    ...(vaultTampered ? { vaultTampered: true } : {}),
  };
}

export function isOwnerEmail(email?: string | null, phone?: string | null): boolean {
  return isSuperAdminIdentity({ email, phone });
}

export const isSuperAdminAccount = isOwnerEmail;

export function setActiveStorageUserId(userId: string | null): void {
  activeStorageUserId = userId ? userId.trim() : null;
}

export function getActiveStorageUserId(): string | null {
  return activeStorageUserId;
}

export function getStorageKey(userId?: string | null): string {
  const uid = (userId ?? activeStorageUserId)?.trim();
  return uid ? `${BASE_STORAGE_KEY}_${uid}` : BASE_STORAGE_KEY;
}

function sanitizeCompanyKeySegment(companyId: string): string {
  return String(companyId || 'cmp_1')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128) || 'cmp_1';
}

export function getActiveCompanyStorageKey(userId?: string | null): string {
  const uid = (userId ?? activeStorageUserId)?.trim() || 'default';
  return `${BASE_ACTIVE_COMPANY_KEY}_${uid}`;
}

export function getCompanyStorageKey(userId?: string | null, companyId?: string | null): string {
  const baseKey = getStorageKey(userId);
  return `${baseKey}__cmp__${sanitizeCompanyKeySegment(companyId || 'cmp_1')}`;
}

export function getCompanyDatasetStorageKey(
  userId: string | null | undefined,
  companyId: string | null | undefined,
  dataset: string
): string {
  const cleanDataset = String(dataset || 'data').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${getCompanyStorageKey(userId, companyId)}__ds__${cleanDataset}`;
}

export function getActiveCompanyId(userId?: string | null): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const val = localStorage.getItem(getActiveCompanyStorageKey(userId));
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setActiveCompanyId(companyId: string | null | undefined, userId?: string | null): void {
  if (storageReadOnlyMode) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const key = getActiveCompanyStorageKey(userId);
    if (companyId && companyId.trim()) {
      localStorage.setItem(key, companyId.trim());
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage write failures
  }
}

function safeDeepClone<T>(value: T): T {
  if (value === undefined || value === null) return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

/**
 * Extracts a strictly isolated, deep-cloned snapshot of every company-scoped
 * ledger, transaction, inventory, society, GST, and audit trail dataset.
 */
export function extractCompanyStoreSnapshot(data: AppData): Partial<AppData> {
  const logs = Array.isArray(data.auditLogs)
    ? data.auditLogs
    : Array.isArray(data.auditTrail)
      ? data.auditTrail
      : [];
  const heads =
    Array.isArray(data.societyMaintenanceHeads) && data.societyMaintenanceHeads.length > 0
      ? data.societyMaintenanceHeads
      : Array.isArray(data.societyHeads)
        ? data.societyHeads
        : [];

  return safeDeepClone({
    accounts: Array.isArray(data.accounts) ? data.accounts : [],
    accountGroups: Array.isArray(data.accountGroups) ? data.accountGroups : createDefaultAccountGroups(),
    items: Array.isArray(data.items) ? data.items : [],
    parties: Array.isArray(data.parties) ? data.parties : [],
    invoices: Array.isArray(data.invoices) ? data.invoices : [],
    purchaseOrders: Array.isArray(data.purchaseOrders) ? data.purchaseOrders : [],
    purchaseInvoices: Array.isArray(data.purchaseInvoices) ? data.purchaseInvoices : [],
    vouchers: Array.isArray(data.vouchers) ? data.vouchers : [],
    debitCreditNotes: Array.isArray(data.debitCreditNotes) ? data.debitCreditNotes : [],
    stockAdjustments: Array.isArray(data.stockAdjustments) ? data.stockAdjustments : [],
    godowns: Array.isArray(data.godowns) ? data.godowns : [],
    itemBatches: Array.isArray(data.itemBatches) ? data.itemBatches : [],
    serialNumbers: Array.isArray(data.serialNumbers) ? data.serialNumbers : [],
    stockTransfers: Array.isArray(data.stockTransfers) ? data.stockTransfers : [],
    bankStatements: Array.isArray(data.bankStatements) ? data.bankStatements : [],
    budgets: Array.isArray(data.budgets) ? data.budgets : [],
    employees: Array.isArray(data.employees) ? data.employees : [],
    payrolls: Array.isArray(data.payrolls) ? data.payrolls : [],
    bomRecipes: Array.isArray(data.bomRecipes) ? data.bomRecipes : [],
    productionBatches: Array.isArray(data.productionBatches) ? data.productionBatches : [],
    societySettings: data.societySettings,
    societyWings: Array.isArray(data.societyWings) ? data.societyWings : [],
    societyUnits: Array.isArray(data.societyUnits) ? data.societyUnits : [],
    societyMaintenanceHeads: heads,
    societyHeads: heads,
    societyBills: Array.isArray(data.societyBills) ? data.societyBills : [],
    societyReceipts: Array.isArray(data.societyReceipts) ? data.societyReceipts : [],
    societyNotices: Array.isArray(data.societyNotices) ? data.societyNotices : [],
    societyComplaints: Array.isArray(data.societyComplaints) ? data.societyComplaints : [],
    schoolSettings: data.schoolSettings,
    schoolClasses: Array.isArray(data.schoolClasses) ? data.schoolClasses : [],
    schoolStudents: Array.isArray(data.schoolStudents) ? data.schoolStudents : [],
    schoolFeeDemands: Array.isArray(data.schoolFeeDemands) ? data.schoolFeeDemands : [],
    schoolFeeReceipts: Array.isArray(data.schoolFeeReceipts) ? data.schoolFeeReceipts : [],
    schoolCertificates: Array.isArray(data.schoolCertificates) ? data.schoolCertificates : [],
    gstPortalData: data.gstPortalData || {
      gstr2aEntries: [],
      gstr2bEntries: [],
      filedReturns: [],
      gstr9Adjustments: {},
    },
    auditLogs: logs,
    auditTrail: logs,
    auditVersions: Array.isArray(data.auditVersions) ? data.auditVersions : [],
    deletedVault: Array.isArray(data.deletedVault) ? data.deletedVault : [],
    mediaAttachments: Array.isArray(data.mediaAttachments) ? data.mediaAttachments : [],
    standardLedgersSeeded: Boolean(data.standardLedgersSeeded),
    pinRequired: Boolean(data.pinRequired),
    securityPin: data.securityPin ?? null,
    softwareVersion: data.softwareVersion,
  });
}

export function hasCompanyStoreData(store?: Partial<AppData> | null): boolean {
  if (!store || typeof store !== 'object') return false;
  return Boolean(
    (Array.isArray(store.accounts) && store.accounts.length > 0) ||
      (Array.isArray(store.invoices) && store.invoices.length > 0) ||
      (Array.isArray(store.purchaseInvoices) && store.purchaseInvoices.length > 0) ||
      (Array.isArray(store.purchaseOrders) && store.purchaseOrders.length > 0) ||
      (Array.isArray(store.vouchers) && store.vouchers.length > 0) ||
      (Array.isArray(store.debitCreditNotes) && store.debitCreditNotes.length > 0) ||
      (Array.isArray(store.items) && store.items.length > 0) ||
      (Array.isArray(store.parties) && store.parties.length > 0) ||
      (Array.isArray(store.bankStatements) && store.bankStatements.length > 0) ||
      (Array.isArray(store.budgets) && store.budgets.length > 0) ||
      (Array.isArray(store.employees) && store.employees.length > 0) ||
      (Array.isArray(store.payrolls) && store.payrolls.length > 0) ||
      (Array.isArray(store.stockAdjustments) && store.stockAdjustments.length > 0) ||
      (Array.isArray(store.itemBatches) && store.itemBatches.length > 0) ||
      (Array.isArray(store.serialNumbers) && store.serialNumbers.length > 0) ||
      (Array.isArray(store.stockTransfers) && store.stockTransfers.length > 0) ||
      (Array.isArray(store.bomRecipes) && store.bomRecipes.length > 0) ||
      (Array.isArray(store.productionBatches) && store.productionBatches.length > 0) ||
      (Array.isArray(store.societyWings) && store.societyWings.length > 0) ||
      (Array.isArray(store.societyUnits) && store.societyUnits.length > 0) ||
      (Array.isArray(store.societyBills) && store.societyBills.length > 0) ||
      (Array.isArray(store.societyReceipts) && store.societyReceipts.length > 0) ||
      (Array.isArray(store.societyNotices) && store.societyNotices.length > 0) ||
      (Array.isArray(store.societyComplaints) && store.societyComplaints.length > 0) ||
      (Array.isArray(store.schoolClasses) && store.schoolClasses.length > 0) ||
      (Array.isArray(store.schoolStudents) && store.schoolStudents.length > 0) ||
      (Array.isArray(store.schoolFeeDemands) && store.schoolFeeDemands.length > 0) ||
      (Array.isArray(store.schoolFeeReceipts) && store.schoolFeeReceipts.length > 0) ||
      (Array.isArray(store.schoolCertificates) && store.schoolCertificates.length > 0) ||
      (Array.isArray(store.auditLogs) && store.auditLogs.length > 0) ||
      (Array.isArray(store.auditTrail) && store.auditTrail.length > 0)
  );
}

export interface StoredCompanySnapshotEnvelope {
  companyId: string;
  savedAtMs: number;
  store: Partial<AppData>;
}

export function saveCompanyStoreToLocalStorage(
  companyId: string,
  snapshot: Partial<AppData>,
  userId?: string | null,
  savedAtMsOverride?: number
): void {
  if (storageReadOnlyMode || !companyId || !snapshot) return;
  const cleanCompanyId = String(companyId).trim();
  if (!cleanCompanyId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const key = getCompanyStorageKey(userId, cleanCompanyId);
    const payload: StoredCompanySnapshotEnvelope = {
      companyId: cleanCompanyId,
      savedAtMs: typeof savedAtMsOverride === 'number' && savedAtMsOverride > 0 ? savedAtMsOverride : Date.now(),
      store: snapshot,
    };
    localStorage.setItem(key, JSON.stringify(payload));
    if (typeof window !== 'undefined' && window.hisabvedaDesktop?.saveSnapshot) {
      window.hisabvedaDesktop.saveSnapshot(key, payload).catch(() => {});
    }
  } catch (err) {
    console.warn(`Per-company localStorage save skipped for ${cleanCompanyId}:`, err);
  }
}

export function loadCompanyStoreMetaFromLocalStorage(
  companyId: string,
  userId?: string | null
): StoredCompanySnapshotEnvelope | null {
  const cleanCompanyId = String(companyId || '').trim();
  if (!cleanCompanyId) return null;
  try {
    if (typeof localStorage === 'undefined') return null;
    const key = getCompanyStorageKey(userId, cleanCompanyId);
    let raw = localStorage.getItem(key);
    if (!raw && typeof window !== 'undefined') {
      const boot = window.hisabvedaDesktop?.getBootstrapState?.();
      if (boot?.db?.snapshots?.[key]) {
        raw = JSON.stringify(boot.db.snapshots[key]);
        localStorage.setItem(key, raw);
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      // Strict companyId integrity guard: never return data tagged for a different company
      if (parsed.companyId && String(parsed.companyId).trim() !== cleanCompanyId) {
        console.warn(
          `Rejected mismatched company store under key ${key}: found ${parsed.companyId}, expected ${cleanCompanyId}`
        );
        return null;
      }
      if (parsed.store && typeof parsed.store === 'object') {
        return {
          companyId: cleanCompanyId,
          savedAtMs: typeof parsed.savedAtMs === 'number' ? parsed.savedAtMs : 0,
          store: parsed.store as Partial<AppData>,
        };
      }
      // Backward compatibility if raw snapshot stored directly
      return {
        companyId: cleanCompanyId,
        savedAtMs: 0,
        store: parsed as Partial<AppData>,
      };
    }
    return null;
  } catch (err) {
    console.warn(`Per-company localStorage read skipped for ${cleanCompanyId}:`, err);
    return null;
  }
}

export function loadCompanyStoreFromLocalStorage(
  companyId: string,
  userId?: string | null
): Partial<AppData> | null {
  const env = loadCompanyStoreMetaFromLocalStorage(companyId, userId);
  return env ? env.store : null;
}

export function removeCompanyStoreFromLocalStorage(
  companyId: string,
  userId?: string | null
): void {
  if (storageReadOnlyMode || !companyId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const key = getCompanyStorageKey(userId, companyId);
    localStorage.removeItem(key);
    if (typeof window !== 'undefined' && window.hisabvedaDesktop?.saveSnapshot) {
      window.hisabvedaDesktop.saveSnapshot(key, null).catch(() => {});
    }
  } catch {
    // ignore
  }
}

export function clearAllCompanyStoresForUser(userId?: string | null): void {
  if (storageReadOnlyMode) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const prefix = `${getStorageKey(userId)}__cmp__`;
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) keysToDelete.push(k);
    }
    keysToDelete.forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem(getActiveCompanyStorageKey(userId));
  } catch {
    // ignore
  }
}

/**
 * Builds a strictly isolated AppData for targetCompany using ONLY targetStore (or blank defaults).
 * Never carries over invoices, parties, items, vouchers, bank statements, audit logs,
 * deleted vault entries, GST portal data, or society data from the outgoing company.
 */
export function buildIsolatedCompanyAppData(
  baseData: AppData,
  targetCompany: CompanyDetails,
  targetStore: Partial<AppData> | null | undefined,
  options?: {
    companiesList?: CompanyDetails[];
    companiesStores?: { [companyId: string]: Partial<AppData> };
    freshAccounts?: Account[];
    defaultSocietySettings?: AppData['societySettings'];
  }
): AppData {
  const hasData = hasCompanyStoreData(targetStore);
  const store = hasData && targetStore ? safeDeepClone(targetStore) : null;
  const freshAccounts = options?.freshAccounts || createDefaultChartOfAccounts();
  const resolvedLogs = store
    ? filterBusinessAuditLogs(Array.isArray(store.auditLogs) ? store.auditLogs : Array.isArray(store.auditTrail) ? store.auditTrail : [])
    : [];
  const resolvedHeads = store
    ? (Array.isArray(store.societyMaintenanceHeads) && store.societyMaintenanceHeads.length > 0
        ? store.societyMaintenanceHeads
        : Array.isArray(store.societyHeads)
          ? store.societyHeads
          : [])
    : [];

  const resolvedCompaniesList =
    options?.companiesList || baseData.companiesList || [targetCompany];
  const resolvedStores =
    options?.companiesStores || baseData.companiesStores || {};

  return {
    // Preserve account-level metadata only
    license: baseData.license,
    usersList: baseData.usersList,
    userProfiles: baseData.userProfiles,
    activeUser: baseData.activeUser,
    companiesList: resolvedCompaniesList,
    companiesStores: resolvedStores,
    // Strictly isolated target company identity & records
    company: targetCompany,
    accounts: store && Array.isArray(store.accounts) && store.accounts.length > 0 ? store.accounts : freshAccounts,
    accountGroups: store && Array.isArray(store.accountGroups) && store.accountGroups.length > 0 ? store.accountGroups : createDefaultAccountGroups(),
    items: store && Array.isArray(store.items) ? store.items : [],
    parties: store && Array.isArray(store.parties) ? store.parties : [],
    invoices: store && Array.isArray(store.invoices) ? store.invoices : [],
    purchaseOrders: store && Array.isArray(store.purchaseOrders) ? store.purchaseOrders : [],
    purchaseInvoices: store && Array.isArray(store.purchaseInvoices) ? store.purchaseInvoices : [],
    vouchers: store && Array.isArray(store.vouchers) ? store.vouchers : [],
    debitCreditNotes: store && Array.isArray(store.debitCreditNotes) ? store.debitCreditNotes : [],
    stockAdjustments: store && Array.isArray(store.stockAdjustments) ? store.stockAdjustments : [],
    godowns: store && Array.isArray(store.godowns) && store.godowns.length > 0 ? ensureGodowns(store.godowns) : [createDefaultMainGodown()],
    itemBatches: store && Array.isArray(store.itemBatches) ? store.itemBatches : [],
    serialNumbers: store && Array.isArray(store.serialNumbers) ? store.serialNumbers : [],
    stockTransfers: store && Array.isArray(store.stockTransfers) ? store.stockTransfers : [],
    bankStatements: store && Array.isArray(store.bankStatements) ? store.bankStatements : [],
    budgets: store && Array.isArray(store.budgets) ? store.budgets : [],
    employees: store && Array.isArray(store.employees) ? store.employees : [],
    payrolls: store && Array.isArray(store.payrolls) ? store.payrolls : [],
    bomRecipes: store && Array.isArray(store.bomRecipes) ? store.bomRecipes : [],
    productionBatches: store && Array.isArray(store.productionBatches) ? store.productionBatches : [],
    societySettings: store ? store.societySettings : options?.defaultSocietySettings,
    societyWings: store && Array.isArray(store.societyWings) ? store.societyWings : [],
    societyUnits: store && Array.isArray(store.societyUnits) ? store.societyUnits : [],
    societyMaintenanceHeads: resolvedHeads,
    societyHeads: resolvedHeads,
    societyBills: store && Array.isArray(store.societyBills) ? store.societyBills : [],
    societyReceipts: store && Array.isArray(store.societyReceipts) ? store.societyReceipts : [],
    societyNotices: store && Array.isArray(store.societyNotices) ? store.societyNotices : [],
    societyComplaints: store && Array.isArray(store.societyComplaints) ? store.societyComplaints : [],
    gstPortalData: store?.gstPortalData || {
      gstr2aEntries: [],
      gstr2bEntries: [],
      filedReturns: [],
      gstr9Adjustments: {},
    },
    auditLogs: resolvedLogs,
    auditTrail: resolvedLogs,
    auditVersions: store && Array.isArray(store.auditVersions) ? store.auditVersions : [],
    deletedVault: store && Array.isArray(store.deletedVault) ? store.deletedVault : [],
    mediaAttachments: store && Array.isArray(store.mediaAttachments) ? store.mediaAttachments : [],
    standardLedgersSeeded: store ? Boolean(store.standardLedgersSeeded) : true,
    pinRequired: store && typeof store.pinRequired === 'boolean' ? store.pinRequired : Boolean(baseData.pinRequired),
    securityPin: store && store.securityPin !== undefined ? store.securityPin : (baseData.securityPin ?? null),
    softwareVersion: store?.softwareVersion || baseData.softwareVersion,
  };
}

export function getStorageMode(userId?: string | null): StorageMode {
  try {
    const uid = (userId ?? activeStorageUserId)?.trim() || 'default';
    const val = localStorage.getItem(`${BASE_STORAGE_MODE_KEY}_${uid}`);
    return val === 'local' ? 'local' : 'cloud';
  } catch {
    return 'cloud';
  }
}

export function setStorageMode(mode: StorageMode, userId?: string | null): void {
  try {
    const uid = (userId ?? activeStorageUserId)?.trim() || 'default';
    localStorage.setItem(`${BASE_STORAGE_MODE_KEY}_${uid}`, mode);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sna_storage_mode_changed', { detail: { mode, userId: uid } }));
    }
  } catch (err) {
    console.error('Failed to persist storage mode:', err);
  }
}

export function createDefaultAccountGroups(): AccountGroup[] {
  return (initialSampleData.accountGroups || []).map(grp => ({ ...grp }));
}

export function createDefaultChartOfAccounts(): Account[] {
  return [
    // ASSETS (Cash, Bank, Receivables, Stock, Input GST, Fixed & Current Assets)
    { id: 'acc_cash', code: '1010', name: 'Cash in Hand', category: 'ASSET', subCategory: 'Cash & Bank', mainGroup: 'Cash & Bank Accounts', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_bank', code: '1020', name: 'Bank Account', category: 'ASSET', subCategory: 'Cash & Bank', mainGroup: 'Cash & Bank Accounts', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_debtors', code: '1100', name: 'Sundry Debtors (Receivables)', category: 'ASSET', subCategory: 'Current Assets', mainGroup: 'Sundry Debtors', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_inventory', code: '1200', name: 'Stock in Hand / Inventory', category: 'ASSET', subCategory: 'Current Assets', mainGroup: 'Current Assets', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_itc_cgst', code: '1310', name: 'Input Tax Credit - CGST', category: 'ASSET', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_itc_sgst', code: '1320', name: 'Input Tax Credit - SGST', category: 'ASSET', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_itc_igst', code: '1330', name: 'Input Tax Credit - IGST', category: 'ASSET', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_security_deposit', code: '1410', name: 'Security Deposit (Rent / Utility)', category: 'ASSET', subCategory: 'Current Assets', mainGroup: 'Current Assets', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_advance_staff', code: '1420', name: 'Staff Advance & Loans Given', category: 'ASSET', subCategory: 'Current Assets', mainGroup: 'Current Assets', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_prepaid_exp', code: '1430', name: 'Prepaid Expenses', category: 'ASSET', subCategory: 'Current Assets', mainGroup: 'Current Assets', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_furniture', code: '1510', name: 'Furniture & Fixtures', category: 'ASSET', subCategory: 'Fixed Assets', mainGroup: 'Fixed Assets', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_computer_it', code: '1520', name: 'Computers, Printers & IT Equipment', category: 'ASSET', subCategory: 'Fixed Assets', mainGroup: 'Fixed Assets', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_machinery', code: '1530', name: 'Plant, Machinery & Tools', category: 'ASSET', subCategory: 'Fixed Assets', mainGroup: 'Fixed Assets', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_vehicle', code: '1540', name: 'Motor Vehicles', category: 'ASSET', subCategory: 'Fixed Assets', mainGroup: 'Fixed Assets', openingBalance: 0, balanceType: 'DR', isSystem: false },

    // LIABILITIES (Payables, Output GST, Statutory, Loans & Accruals)
    { id: 'acc_creditors', code: '2010', name: 'Sundry Creditors (Payables)', category: 'LIABILITY', subCategory: 'Current Liabilities', mainGroup: 'Sundry Creditors', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_gst_cgst', code: '2110', name: 'Output GST Payable - CGST', category: 'LIABILITY', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_gst_sgst', code: '2120', name: 'Output GST Payable - SGST', category: 'LIABILITY', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_gst_igst', code: '2130', name: 'Output GST Payable - IGST', category: 'LIABILITY', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_tds_payable', code: '2200', name: 'TDS Payable', category: 'LIABILITY', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_epf_payable', code: '2210', name: 'EPF / PF Statutory Payable', category: 'LIABILITY', subCategory: 'Statutory Liabilities', mainGroup: 'Statutory & Payroll Liabilities', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_esi_payable', code: '2220', name: 'ESIC Statutory Payable', category: 'LIABILITY', subCategory: 'Statutory Liabilities', mainGroup: 'Statutory & Payroll Liabilities', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_tds_salary_payable', code: '2230', name: 'TDS Payable on Salary', category: 'LIABILITY', subCategory: 'Statutory Liabilities', mainGroup: 'Statutory & Payroll Liabilities', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_pt_payable', code: '2240', name: 'Professional Tax / PT Payable', category: 'LIABILITY', subCategory: 'Statutory Liabilities', mainGroup: 'Statutory & Payroll Liabilities', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_net_salary_payable', code: '2250', name: 'Net Salary Payable A/c', category: 'LIABILITY', subCategory: 'Current Liabilities', mainGroup: 'Statutory & Payroll Liabilities', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_outstanding_exp', code: '2310', name: 'Outstanding Expenses Payable', category: 'LIABILITY', subCategory: 'Current Liabilities', mainGroup: 'Current Liabilities', openingBalance: 0, balanceType: 'CR', isSystem: false },
    { id: 'acc_advance_cust', code: '2320', name: 'Advance from Customers', category: 'LIABILITY', subCategory: 'Current Liabilities', mainGroup: 'Current Liabilities', openingBalance: 0, balanceType: 'CR', isSystem: false },
    { id: 'acc_unsecured_loan', code: '2410', name: 'Loans & Borrowings', category: 'LIABILITY', subCategory: 'Loans & Liabilities', mainGroup: 'Loans & Liabilities', openingBalance: 0, balanceType: 'CR', isSystem: false },

    // EQUITY
    { id: 'acc_capital', code: '3010', name: 'Owner Capital Account', category: 'EQUITY', subCategory: 'Capital', mainGroup: 'Capital Account', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_retained', code: '3020', name: 'Retained Earnings', category: 'EQUITY', subCategory: 'Reserve & Surplus', mainGroup: 'Reserves & Surplus', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_drawings', code: '3030', name: 'Owner Drawings / Personal Withdrawal', category: 'EQUITY', subCategory: 'Capital', mainGroup: 'Capital Account', openingBalance: 0, balanceType: 'DR', isSystem: false },

    // REVENUE (Direct & Indirect Incomes)
    { id: 'acc_sales', code: '4010', name: 'Sales Account', category: 'REVENUE', subCategory: 'Direct Revenue', mainGroup: 'Direct Incomes', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_services', code: '4020', name: 'Service Income', category: 'REVENUE', subCategory: 'Direct Revenue', mainGroup: 'Direct Incomes', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_other_inc', code: '4100', name: 'Discount & Interest Received', category: 'REVENUE', subCategory: 'Indirect Revenue', mainGroup: 'Indirect Incomes', openingBalance: 0, balanceType: 'CR', isSystem: true },
    { id: 'acc_commission_rec', code: '4110', name: 'Commission & Brokerage Received', category: 'REVENUE', subCategory: 'Indirect Revenue', mainGroup: 'Indirect Incomes', openingBalance: 0, balanceType: 'CR', isSystem: false },
    { id: 'acc_freight_rec', code: '4120', name: 'Freight & Packing Charges Recovered', category: 'REVENUE', subCategory: 'Indirect Revenue', mainGroup: 'Indirect Incomes', openingBalance: 0, balanceType: 'CR', isSystem: false },
    { id: 'acc_misc_income', code: '4130', name: 'Miscellaneous & Scrap Income', category: 'REVENUE', subCategory: 'Indirect Revenue', mainGroup: 'Indirect Incomes', openingBalance: 0, balanceType: 'CR', isSystem: false },

    // DIRECT EXPENSES (Trading A/c / Cost of Goods & Production Costs)
    { id: 'acc_cogs', code: '5010', name: 'Purchase Account (COGS)', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_freight_inward', code: '5020', name: 'Freight & Cartage Inward (आवक भाड़ा)', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_carriage_inward', code: '5021', name: 'Carriage Inward', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_loading_unloading', code: '5022', name: 'Loading, Unloading & Hamali (हम्माली)', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_packing_material', code: '5023', name: 'Packing Material & Consumables', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_direct_wages', code: '5024', name: 'Direct Wages & Labour Charges (मजदूरी)', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_factory_power', code: '5025', name: 'Factory Power, Fuel & Gas', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_factory_rent', code: '5026', name: 'Factory / Godown Rent (Direct)', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_custom_clearing', code: '5027', name: 'Custom Duty, Octroi & Clearing Charges', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_job_work', code: '5028', name: 'Job Work & Sub-Contract Charges', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_machinery_maint', code: '5029', name: 'Machinery & Plant Repairs (Direct)', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_raw_material', code: '5030', name: 'Raw Material & Stores Consumed', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_transport_inward', code: '5031', name: 'Transport & Coolie Charges (Inward)', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },

    // INDIRECT EXPENSES — Employee & Payroll
    { id: 'acc_salary', code: '5110', name: 'Salaries & Wages', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Employee Benefits & Salary Expense', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_salary_basic', code: '5111', name: 'Basic Salary Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Employee Benefits & Salary Expense', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_hra', code: '5112', name: 'House Rent Allowance (HRA)', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Employee Benefits & Salary Expense', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_conveyance', code: '5113', name: 'Conveyance & Transport Allowance', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Employee Benefits & Salary Expense', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_special_allowance', code: '5114', name: 'Special & Other Allowances', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Employee Benefits & Salary Expense', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_overtime', code: '5115', name: 'Overtime Pay Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Employee Benefits & Salary Expense', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_staff_welfare', code: '5116', name: 'Staff Welfare, Tea & Refreshment Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Employee Benefits & Salary Expense', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_bonus_incentive', code: '5117', name: 'Staff Bonus & Incentive Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Employee Benefits & Salary Expense', openingBalance: 0, balanceType: 'DR', isSystem: false },

    // INDIRECT EXPENSES — Office, Admin, Selling, Finance & Compliance
    { id: 'acc_rent', code: '5120', name: 'Office / Shop Rent Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_electric', code: '5130', name: 'Electricity & Water Utility Bills', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_bank_chg', code: '5140', name: 'Bank Charges & Payment Gateway Fees', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: true },
    { id: 'acc_software', code: '5150', name: 'Software, Cloud & IT Subscriptions', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_telephone_net', code: '5155', name: 'Telephone, Mobile & Internet Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_printing_stationery', code: '5160', name: 'Printing & Stationery Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_postage_courier', code: '5165', name: 'Postage & Courier Charges', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_office_exp', code: '5170', name: 'Office & General Misc. Expenses', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_repairs_maint', code: '5175', name: 'Repairs & Maintenance (Office/Shop)', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_housekeeping', code: '5180', name: 'Housekeeping, Cleaning & Security Charges', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_travelling_exp', code: '5185', name: 'Travelling & Conveyance Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_fuel_petrol', code: '5190', name: 'Petrol, Diesel & Generator Fuel Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_vehicle_maint', code: '5195', name: 'Vehicle Repair & Maintenance', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_freight_outward', code: '5200', name: 'Freight & Delivery Outward (बिक्री भाड़ा)', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_advertisement', code: '5210', name: 'Advertisement, Marketing & Promotion', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_sales_commission', code: '5215', name: 'Sales Commission & Brokerage Paid', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_discount_allowed', code: '5220', name: 'Discount Allowed to Customers', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_bad_debts', code: '5225', name: 'Bad Debts Written Off', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_audit_legal', code: '5230', name: 'Audit, Legal & Professional / CA Fees', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_insurance', code: '5235', name: 'Business, Stock & Vehicle Insurance', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_interest_paid', code: '5240', name: 'Interest Paid on Loan & Overdraft', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_depreciation', code: '5245', name: 'Depreciation Expense (मूल्यह्रास)', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_rates_taxes', code: '5250', name: 'Rates, Municipal Taxes & Licence Fees', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_late_fee_penalty', code: '5255', name: 'GST Late Fee, Interest & Penalty', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_donation_charity', code: '5260', name: 'Donation, Puja & Charity Expense', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: false },
    { id: 'acc_round_off', code: '5990', name: 'Round Off Account', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: true },

    // SUSPENSE
    { id: 'acc_suspense', code: '9999', name: 'Suspense Account', category: 'LIABILITY', subCategory: 'Suspense', mainGroup: 'Current Liabilities', openingBalance: 0, balanceType: 'CR', isSystem: true }
  ];
}

/**
 * Safely merges standard Direct/Indirect Expense & core accounting ledgers into existing workspaces once
 * without altering existing opening balances, custom names, or custom ledgers.
 */
export function mergeStandardChartOfAccounts(appData: AppData): AppData {
  const existingGroups = Array.isArray(appData.accountGroups) ? [...appData.accountGroups] : [];
  const defaultGroups = createDefaultAccountGroups();
  for (const grp of defaultGroups) {
    if (!existingGroups.some(g => g.id === grp.id || g.name.toLowerCase().trim() === grp.name.toLowerCase().trim())) {
      existingGroups.push(grp);
    }
  }

  const existingAccounts = Array.isArray(appData.accounts) ? [...appData.accounts] : [];
  if (appData.standardLedgersSeeded) {
    return {
      ...appData,
      accountGroups: existingGroups,
    };
  }

  const standardLedgers = createDefaultChartOfAccounts();
  const usedCodes = new Set(existingAccounts.map(a => (a.code || '').trim()));

  for (const std of standardLedgers) {
    const alreadyExists = existingAccounts.some(
      a => a.id === std.id || a.name.toLowerCase().trim() === std.name.toLowerCase().trim()
    );
    if (!alreadyExists) {
      let code = std.code;
      while (usedCodes.has(code)) {
        code = String((parseInt(code, 10) || 5500) + 1);
      }
      usedCodes.add(code);
      existingAccounts.push({ ...std, code });
    }
  }

  return {
    ...appData,
    accountGroups: existingGroups,
    accounts: existingAccounts,
    standardLedgersSeeded: true,
  };
}

export function createBlankCompanyDetails(companyId?: string, companyName?: string, email?: string): CompanyDetails {
  const nowYear = new Date().getFullYear();
  const fyStartYear = new Date().getMonth() >= 3 ? nowYear : nowYear - 1;
  const fyStart = `${fyStartYear}-04-01`;
  return {
    ...(companyId ? { id: companyId } : {}),
    name: companyName || OFFICIAL_OWNER_COMPANY_NAME,
    tagline: '',
    country: 'India',
    numberFormat: 'INDIAN',
    businessType: 'GENERAL',
    gstEnabled: false,
    gstRegistrationType: 'UNREGISTERED',
    ewayBillEnabled: false,
    gstin: '',
    pan: '',
    email: email || '',
    phone: '',
    alternatePhone: '',
    whatsappNumber: '',
    website: '',
    address: 'Bhopal, Madhya Pradesh, India',
    city: 'Bhopal',
    pincode: '462047',
    state: 'Madhya Pradesh',
    stateCode: '23',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    branch: '',
    upiId: '',
    terms: '',
    currency: 'INR',
    financialYearStart: fyStart,
    booksBeginningFrom: fyStart
  };
}

export function createSampleDemoData(companyId?: string, existingLicense?: LicenseInfo): AppData {
  const cloned: AppData = JSON.parse(JSON.stringify(initialSampleData));
  return mergeStandardChartOfAccounts({
    ...cloned,
    items: ensureUniqueItemBarcodes(cloned.items || []),
    company: {
      ...cloned.company,
      name: OFFICIAL_OWNER_COMPANY_NAME,
      address: 'Bhopal, Madhya Pradesh, India',
      city: 'Bhopal',
      pincode: '462047',
      state: 'Madhya Pradesh',
      stateCode: '23',
      gstEnabled: true,
      gstRegistrationType: 'REGULAR',
      gstin: '23AABCH1234F1Z5',
      pan: 'AABCH1234F',
      ...(companyId ? { id: companyId } : {}),
    },
    license: resolveAuthoritativeLicense(
      existingLicense
        ? { ...existingLicense }
        : {
            ...cloned.license,
            trialStartDate: new Date().toISOString(),
            machineId: getOrGenerateMachineId(),
            isLicensed: false,
            licenseType: 'TRIAL'
          }
    ),
    auditLogs: cloned.auditLogs || [],
    auditTrail: cloned.auditLogs || [],
    auditVersions: cloned.auditVersions || [],
    deletedVault: cloned.deletedVault || [],
    godowns: ensureGodowns(cloned.godowns),
    itemBatches: cloned.itemBatches || [],
    serialNumbers: cloned.serialNumbers || [],
    stockTransfers: cloned.stockTransfers || [],
  });
}

export function createFreshAppData(
  companyId?: string,
  companyName?: string,
  userEmail?: string | null,
  options?: { forceBlank?: boolean }
): AppData {
  // Always initialize a 100% clean HisabVeda Infotech (Bhopal, Madhya Pradesh - 23, Unregistered)
  // workspace with standard statutory groups & ledgers (0 balances, 0 items, 0 parties, 0 invoices).
  // Sample demo data is ONLY created when the Super Admin explicitly clicks "Launch Industry Demo".
  const nowIso = new Date().toISOString();
  const initLog = {
    id: 'log_init_' + Date.now(),
    timestamp: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'medium' }),
    action: options?.forceBlank ? 'Workspace Reset to Clean Empty State' : 'Workspace Initialized',
    details: 'Initialized 100% clean HisabVeda Infotech (Bhopal, Madhya Pradesh - 23, Unregistered) baseline with standard statutory groups & ledgers (0 balances, 0 invoices, 0 parties, 0 items).',
    user: 'System'
  };

  const blankCompany = createBlankCompanyDetails(
    companyId || 'cmp_1',
    companyName || OFFICIAL_OWNER_COMPANY_NAME,
    userEmail || ''
  );

  return {
    company: blankCompany,
    companiesList: [blankCompany],
    companiesStores: {},
    accountGroups: createDefaultAccountGroups(),
    accounts: createDefaultChartOfAccounts(),
    items: [],
    parties: [],
    invoices: [],
    purchaseOrders: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
    stockAdjustments: [],
    godowns: [createDefaultMainGodown()],
    itemBatches: [],
    serialNumbers: [],
    stockTransfers: [],
    bankStatements: [],
    budgets: [],
    employees: [],
    payrolls: [],
    auditLogs: [initLog],
    auditTrail: [initLog],
    securityPin: null,
    pinRequired: false,
    license: resolveAuthoritativeLicense({
      trialStartDate: nowIso,
      isLicensed: false,
      licenseKey: '',
      registeredOwner: companyName || '',
      machineId: getOrGenerateMachineId(),
      licenseType: 'TRIAL',
      lastKnownTimestamp: nowIso,
      clockTamperDetected: false,
    }),
    standardLedgersSeeded: true,
    gstPortalData: {
      gstr2aEntries: [],
      gstr2bEntries: [],
      filedReturns: [],
      gstr9Adjustments: {}
    },
    societySettings: { ...DEFAULT_SOCIETY_SETTINGS },
    societyWings: [],
    societyUnits: [],
    societyMaintenanceHeads: [],
    societyHeads: [],
    societyBills: [],
    societyReceipts: [],
    societyNotices: [],
    societyComplaints: [],
  };
}

export function clearUserLocalData(userId?: string | null): void {
  if (storageReadOnlyMode) return;
  try {
    const key = getStorageKey(userId);
    if (pendingSaveTask?.storageKey === key) {
      if (pendingSaveTimer !== null) {
        clearTimeout(pendingSaveTimer);
        pendingSaveTimer = null;
      }
      pendingSaveTask = null;
    }
    localStorage.removeItem(key);
    clearAllCompanyStoresForUser(userId);
  } catch (err) {
    console.error('Failed to clear user local data:', err);
  }
}

export function loadAppData(userId?: string | null, userEmail?: string | null): AppData {
  try {
    flushPendingAppDataSave();
    hydrateLocalStorageFromDesktop();
    const baseline = createFreshAppData(userId ? `cmp_${userId}` : undefined, undefined, userEmail);
    const storageKey = getStorageKey(userId);
    let raw = localStorage.getItem(storageKey);

    // Fallback check against Electron disk DB if localStorage entry was absent
    const boot = typeof window !== 'undefined' ? window.hisabvedaDesktop?.getBootstrapState?.() : null;
    if (!raw && boot?.db?.workspaces?.[storageKey]?.data) {
      raw = JSON.stringify(boot.db.workspaces[storageKey].data);
      localStorage.setItem(storageKey, raw);
    }

    if (!raw) {
      baseline.license = resolveAuthoritativeLicense(baseline.license);
      if (userId) {
        saveAppData(baseline, userId);
      }
      return baseline;
    }

    const parsed = JSON.parse(raw);
    const rawLogs = Array.isArray(parsed.auditTrail)
      ? parsed.auditTrail
      : Array.isArray(parsed.auditLogs)
        ? parsed.auditLogs
        : baseline.auditLogs;
    const logs = filterBusinessAuditLogs(rawLogs);

    const rawVouchers = Array.isArray(parsed.vouchers) ? parsed.vouchers : baseline.vouchers;
    const sanitizedVouchers = rawVouchers.map((vch: any) => {
      if (!vch || typeof vch !== 'object') return vch;
      let nextVch = { ...vch };

      // Ensure entries is always a valid Array and auto-repair malformed vouchers
      if (!Array.isArray(nextVch.entries)) {
        const amt = Number(nextVch.totalAmount ?? nextVch.amount ?? 0);
        const vType = String(nextVch.type || nextVch.voucherType || '').toUpperCase();
        if (amt > 0 && vType === 'RECEIPT') {
          nextVch.type = 'RECEIPT';
          nextVch.totalAmount = amt;
          nextVch.entries = [
            { id: `ve_${nextVch.id || 'r'}_1`, accountId: nextVch.bankAccountId || 'acc_bank', accountName: 'Bank Account', accountCode: '1020', debit: amt, credit: 0 },
            { id: `ve_${nextVch.id || 'r'}_2`, accountId: 'acc_debtors', accountName: 'Sundry Debtors (Receivables)', accountCode: '1100', debit: 0, credit: amt },
          ];
        } else if (amt > 0 && vType === 'PAYMENT') {
          nextVch.type = 'PAYMENT';
          nextVch.totalAmount = amt;
          nextVch.entries = [
            { id: `ve_${nextVch.id || 'p'}_1`, accountId: 'acc_creditors', accountName: 'Sundry Creditors (Payables)', accountCode: '2010', debit: amt, credit: 0 },
            { id: `ve_${nextVch.id || 'p'}_2`, accountId: nextVch.bankAccountId || 'acc_bank', accountName: 'Bank Account', accountCode: '1020', debit: 0, credit: amt },
          ];
        } else {
          nextVch.entries = [];
        }
      }

      if (nextVch.entries.length < 2) return nextVch;

      // Migrate legacy sample vouchers vch_03 / vch_07 (bank payments mistakenly tagged as JOURNAL)
      if ((nextVch.id === 'vch_03' || nextVch.id === 'vch_07') && nextVch.type === 'JOURNAL') {
        nextVch = {
          ...nextVch,
          type: 'PAYMENT',
          paymentMode: nextVch.paymentMode || 'BANK_TRANSFER',
          bankAccountId: nextVch.bankAccountId || 'acc_hdfc',
          voucherNumber: nextVch.id === 'vch_03' && nextVch.voucherNumber === 'JRN/2026/001'
            ? 'PAY/2026/005'
            : (nextVch.id === 'vch_07' && nextVch.voucherNumber === 'JRN/2026/002' ? 'PAY/2026/006' : nextVch.voucherNumber)
        };
      }

      // Repair legacy PAYMENT/RECEIPT entries where partyId (pty_*) was written as accountId instead of Sundry Creditors/Debtors
      if (nextVch.type === 'RECEIPT' || nextVch.type === 'PAYMENT') {
        const hasPartyIdEntry = Array.isArray(nextVch.entries) && nextVch.entries.some((e: any) => typeof e.accountId === 'string' && e.accountId.startsWith('pty_'));
        if (hasPartyIdEntry) {
          nextVch = {
            ...nextVch,
            entries: nextVch.entries.map((e: any) => {
              if (typeof e.accountId === 'string' && e.accountId.startsWith('pty_')) {
                const isReceipt = nextVch.type === 'RECEIPT';
                return {
                  ...e,
                  accountId: isReceipt ? 'acc_debtors' : 'acc_creditors',
                  accountName: isReceipt ? 'Sundry Debtors (Receivables)' : 'Sundry Creditors (Payables)',
                  accountCode: isReceipt ? '1100' : '2010'
                };
              }
              return e;
            })
          };
        }
      }

      if (nextVch.type === 'RECEIPT') {
        const drEntry = nextVch.entries.find((e: any) => (e.debit || 0) > 0);
        const crEntry = nextVch.entries.find((e: any) => (e.credit || 0) > 0);
        if (
          drEntry && crEntry &&
          (drEntry.accountId === crEntry.accountId || (drEntry.accountName && crEntry.accountName && drEntry.accountName.toLowerCase() === crEntry.accountName.toLowerCase()))
        ) {
          return {
            ...nextVch,
            entries: nextVch.entries.map((e: any) => {
              if (e === crEntry) {
                return {
                  ...e,
                  accountId: 'acc_debtors',
                  accountName: 'Sundry Debtors (Receivables)',
                  accountCode: '1100'
                };
              }
              return e;
            })
          };
        }
      } else if (nextVch.type === 'PAYMENT') {
        const drEntry = nextVch.entries.find((e: any) => (e.debit || 0) > 0);
        const crEntry = nextVch.entries.find((e: any) => (e.credit || 0) > 0);
        if (
          drEntry && crEntry &&
          (drEntry.accountId === crEntry.accountId || (drEntry.accountName && crEntry.accountName && drEntry.accountName.toLowerCase() === crEntry.accountName.toLowerCase()))
        ) {
          return {
            ...nextVch,
            entries: nextVch.entries.map((e: any) => {
              if (e === drEntry) {
                return {
                  ...e,
                  accountId: 'acc_creditors',
                  accountName: 'Sundry Creditors (Payables)',
                  accountCode: '2010'
                };
              }
              return e;
            })
          };
        }
      }
      return nextVch;
    });

    const rawInvoices = Array.isArray(parsed.invoices) ? parsed.invoices : baseline.invoices;
    const sanitizedInvoices = rawInvoices.map((inv: any) => {
      if (!inv || typeof inv !== 'object') return inv;
      const items = Array.isArray(inv.items) ? inv.items : [];
      const subtotal = Number(inv.subtotal ?? inv.subTotal ?? 0);
      const totalTax = Number(inv.totalTax ?? inv.taxAmount ?? 0);
      const grandTotal = Number(inv.grandTotal ?? inv.totalAmount ?? subtotal + totalTax);
      return {
        ...inv,
        items,
        subtotal,
        totalTax,
        grandTotal,
        isRecurring: false,
        frequency: 'NONE'
      };
    });

    const rawPurchases = Array.isArray(parsed.purchaseInvoices) ? parsed.purchaseInvoices : baseline.purchaseInvoices;
    const sanitizedPurchases = rawPurchases.map((pur: any) => {
      if (!pur || typeof pur !== 'object') return pur;
      const items = Array.isArray(pur.items) ? pur.items : [];
      const subtotal = Number(pur.subtotal ?? pur.subTotal ?? 0);
      const totalTax = Number(pur.totalTax ?? pur.taxAmount ?? 0);
      const grandTotal = Number(pur.grandTotal ?? pur.totalAmount ?? subtotal + totalTax);
      return {
        ...pur,
        items,
        subtotal,
        totalTax,
        grandTotal,
        partyName: pur.partyName || pur.supplierName || '',
        partyId: pur.partyId || pur.supplierId || '',
      };
    });

    const hydratedCompanyIndustry =
      parsed.company?.industryType || parsed.company?.industryPreset || baseline.company.industryPreset;
    const hydratedSocietySettings = parsed.societySettings
      ? { ...DEFAULT_SOCIETY_SETTINGS, ...parsed.societySettings }
      : typeof parsed.company?.societyGstApplicable === 'boolean'
        ? { ...DEFAULT_SOCIETY_SETTINGS, gstApplicable: parsed.company.societyGstApplicable }
        : baseline.societySettings;
    const hydratedSocietyGst =
      typeof parsed.company?.societyGstApplicable === 'boolean'
        ? parsed.company.societyGstApplicable
        : hydratedSocietySettings?.gstApplicable;
    const hydratedHeads = Array.isArray(parsed.societyMaintenanceHeads) && parsed.societyMaintenanceHeads.length > 0
      ? parsed.societyMaintenanceHeads
      : Array.isArray(parsed.societyHeads) && parsed.societyHeads.length > 0
        ? parsed.societyHeads
        : (baseline.societyMaintenanceHeads || []);

    const defaultPrimaryCompanyId = userId ? `cmp_${userId}` : 'cmp_1';
    const rawCompaniesList: CompanyDetails[] =
      Array.isArray(parsed.companiesList) && parsed.companiesList.length > 0
        ? parsed.companiesList.map((c: CompanyDetails, idx: number) => ({
            ...c,
            id: c.id && String(c.id).trim() ? String(c.id).trim() : (idx === 0 ? defaultPrimaryCompanyId : `cmp_${idx + 1}`),
            name: sanitizeLegacyBrandName(c.name) || c.name,
          }))
        : [];
    const parsedCompanyId =
      parsed.company?.id && String(parsed.company.id).trim()
        ? String(parsed.company.id).trim()
        : defaultPrimaryCompanyId;
    const savedActiveCmpId = getActiveCompanyId(userId);
    const matchingSavedActive =
      savedActiveCmpId &&
      (rawCompaniesList.some((c) => c.id === savedActiveCmpId) || savedActiveCmpId === parsedCompanyId)
        ? savedActiveCmpId
        : null;
    const resolvedActiveCompanyId = matchingSavedActive || parsedCompanyId;

    // One-way mirror any embedded companiesStores entries into per-company isolated localStorage keys
    const embeddedStores: Record<string, Partial<AppData>> =
      parsed.companiesStores && typeof parsed.companiesStores === 'object' ? { ...parsed.companiesStores } : {};
    for (const [cid, cStore] of Object.entries(embeddedStores)) {
      if (cid && cStore && !loadCompanyStoreFromLocalStorage(cid, userId)) {
        saveCompanyStoreToLocalStorage(cid, cStore, userId);
      }
    }

    const activeCompanyFromList = rawCompaniesList.find((c) => c.id === resolvedActiveCompanyId);
    const resolvedCompanyMeta: CompanyDetails = {
      ...baseline.company,
      ...(parsed.company || {}),
      ...(activeCompanyFromList || {}),
      ...(hydratedCompanyIndustry ? { industryPreset: hydratedCompanyIndustry, industryType: hydratedCompanyIndustry } : {}),
      ...(typeof hydratedSocietyGst === 'boolean' ? { societyGstApplicable: hydratedSocietyGst } : {}),
      name:
        sanitizeLegacyBrandName(activeCompanyFromList?.name || parsed.company?.name) ||
        baseline.company.name,
      ...(parsed.company?.address ===
      'Plot 42, Commercial Complex, Sector 18, Cyber Hub, New Delhi - 110001'
        ? { address: OFFICIAL_OWNER_ADDRESS, phone: OFFICIAL_OWNER_PHONE }
        : {}),
      id: resolvedActiveCompanyId,
    };

    const resolvedCompaniesList: CompanyDetails[] =
      rawCompaniesList.length > 0
        ? rawCompaniesList.map((c) => (c.id === resolvedActiveCompanyId ? resolvedCompanyMeta : c))
        : [resolvedCompanyMeta];

    // If the resolved active company differs from parsed.company.id OR has an isolated localStorage store,
    // strictly hydrate its records from its own per-company store so data never mixes across companies!
    const isolatedStore = loadCompanyStoreFromLocalStorage(resolvedActiveCompanyId, userId);
    const fallbackStore =
      resolvedActiveCompanyId !== parsedCompanyId
        ? embeddedStores[resolvedActiveCompanyId] || null
        : null;
    const sourceIsDifferentCompany = resolvedActiveCompanyId !== parsedCompanyId;

    const merged = mergeStandardChartOfAccounts({
      ...baseline,
      ...parsed,
      company: resolvedCompanyMeta,
      companiesList: resolvedCompaniesList,
      companiesStores: embeddedStores,
      accountGroups: Array.isArray(parsed.accountGroups) ? parsed.accountGroups : baseline.accountGroups,
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : baseline.accounts,
      items: ensureUniqueItemBarcodes(Array.isArray(parsed.items) ? parsed.items : baseline.items),
      parties: Array.isArray(parsed.parties) ? parsed.parties : baseline.parties,
      invoices: sanitizedInvoices,
      purchaseOrders: Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : baseline.purchaseOrders,
      purchaseInvoices: sanitizedPurchases,
      vouchers: sanitizedVouchers,
      debitCreditNotes: Array.isArray(parsed.debitCreditNotes) ? parsed.debitCreditNotes : baseline.debitCreditNotes,
      stockAdjustments: Array.isArray(parsed.stockAdjustments) ? parsed.stockAdjustments : baseline.stockAdjustments,
      godowns: ensureGodowns(Array.isArray(parsed.godowns) ? parsed.godowns : baseline.godowns),
      itemBatches: Array.isArray(parsed.itemBatches) ? parsed.itemBatches : (baseline.itemBatches || []),
      serialNumbers: Array.isArray(parsed.serialNumbers) ? parsed.serialNumbers : (baseline.serialNumbers || []),
      stockTransfers: Array.isArray(parsed.stockTransfers) ? parsed.stockTransfers : (baseline.stockTransfers || []),
      bankStatements: Array.isArray(parsed.bankStatements) ? parsed.bankStatements : baseline.bankStatements,
      budgets: Array.isArray(parsed.budgets) ? parsed.budgets : baseline.budgets,
      employees: Array.isArray(parsed.employees) ? parsed.employees : baseline.employees,
      payrolls: Array.isArray(parsed.payrolls) ? parsed.payrolls : baseline.payrolls,
      license: resolveAuthoritativeLicense(parsed.license),
      auditLogs: logs,
      auditTrail: logs,
      auditVersions: Array.isArray(parsed.auditVersions) ? parsed.auditVersions : (baseline.auditVersions || []),
      deletedVault: Array.isArray(parsed.deletedVault) ? parsed.deletedVault : (baseline.deletedVault || []),
      standardLedgersSeeded: Boolean(parsed.standardLedgersSeeded),
      gstPortalData: parsed.gstPortalData || baseline.gstPortalData,
      societySettings: hydratedSocietySettings,
      societyWings: Array.isArray(parsed.societyWings) ? parsed.societyWings : (baseline.societyWings || []),
      societyUnits: Array.isArray(parsed.societyUnits) ? parsed.societyUnits : (baseline.societyUnits || []),
      societyMaintenanceHeads: hydratedHeads,
      societyHeads: Array.isArray(parsed.societyHeads) && parsed.societyHeads.length > 0
        ? parsed.societyHeads
        : hydratedHeads,
      societyBills: Array.isArray(parsed.societyBills) ? parsed.societyBills : (baseline.societyBills || []),
      societyReceipts: Array.isArray(parsed.societyReceipts) ? parsed.societyReceipts : (baseline.societyReceipts || []),
      societyNotices: Array.isArray(parsed.societyNotices) ? parsed.societyNotices : (baseline.societyNotices || []),
      societyComplaints: Array.isArray(parsed.societyComplaints) ? parsed.societyComplaints : (baseline.societyComplaints || []),
      schoolSettings: parsed.schoolSettings || baseline.schoolSettings,
      schoolClasses: Array.isArray(parsed.schoolClasses) ? parsed.schoolClasses : (baseline.schoolClasses || []),
      schoolStudents: Array.isArray(parsed.schoolStudents) ? parsed.schoolStudents : (baseline.schoolStudents || []),
      schoolFeeDemands: Array.isArray(parsed.schoolFeeDemands) ? parsed.schoolFeeDemands : (baseline.schoolFeeDemands || []),
      schoolFeeReceipts: Array.isArray(parsed.schoolFeeReceipts) ? parsed.schoolFeeReceipts : (baseline.schoolFeeReceipts || []),
      schoolCertificates: Array.isArray(parsed.schoolCertificates) ? parsed.schoolCertificates : (baseline.schoolCertificates || []),
    });

    if (sourceIsDifferentCompany) {
      const chosenIsolated = isolatedStore || fallbackStore;
      return mergeStandardChartOfAccounts(
        buildIsolatedCompanyAppData(
          merged,
          resolvedCompanyMeta,
          chosenIsolated,
          {
            companiesList: resolvedCompaniesList,
            companiesStores: embeddedStores,
          }
        )
      );
    }

    // Even when companyId matches, seed isolated store if missing so every company has a dedicated key
    if (!isolatedStore) {
      saveCompanyStoreToLocalStorage(resolvedActiveCompanyId, extractCompanyStoreSnapshot(merged), userId);
    }
    setActiveCompanyId(resolvedActiveCompanyId, userId);

    return merged;
  } catch (err) {
    console.error('Failed to load accounting data from localStorage:', err);
    return createFreshAppData(userId ? `cmp_${userId}` : undefined, undefined, userEmail);
  }
}

export function saveAppData(
  data: AppData,
  userId?: string | null,
  options?: { suppressCloudEvent?: boolean; immediate?: boolean; skipCompanyStoreSync?: boolean }
): void {
  if (storageReadOnlyMode) return;
  try {
    ensureWebUnloadFlushAttached();
    const storageKey = getStorageKey(userId);

    // Flush immediately in non-browser/test environments or when explicitly requested
    if (options?.immediate || typeof window === 'undefined') {
      if (pendingSaveTimer !== null) {
        clearTimeout(pendingSaveTimer);
        pendingSaveTimer = null;
      }
      pendingSaveTask = null;
      executeSaveToStorageNow(storageKey, data, options);
      return;
    }

    // If a different user's save is pending, flush it immediately before queuing this key
    if (pendingSaveTask && pendingSaveTask.storageKey !== storageKey) {
      flushPendingAppDataSave();
    }

    pendingSaveTask = { storageKey, data, options: { ...options, userId: userId ?? activeStorageUserId } };
    if (pendingSaveTimer !== null) {
      clearTimeout(pendingSaveTimer);
    }
    pendingSaveTimer = setTimeout(() => {
      pendingSaveTimer = null;
      const task = pendingSaveTask;
      pendingSaveTask = null;
      if (task) {
        try {
          executeSaveToStorageNow(task.storageKey, task.data, task.options);
        } catch (err) {
          console.error('Failed to persist debounced accounting data:', err);
        }
      }
    }, 500);
  } catch (err) {
    console.error('Failed to schedule accounting data save to localStorage:', err);
  }
}

export interface AuditLogSnapshotExtras {
  entityType?: AuditEntityType;
  entityId?: string;
  entityNumber?: string;
  previousData?: any;
  updatedData?: any;
  deletedSnapshot?: any;
}

function cloneAuditSnapshotValue<T>(val: T): T | undefined {
  if (val === undefined || val === null) return undefined;
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return undefined;
  }
}

export function logAuditAction(
  data: AppData,
  action: string,
  details: string,
  user = 'Admin',
  extras?: AuditLogSnapshotExtras
): AppData {
  if (storageReadOnlyMode) {
    return data;
  }
  if (isLicensingAuditLog({ action, details })) {
    return data;
  }
  const clonedPrev = extras?.previousData !== undefined ? cloneAuditSnapshotValue(extras.previousData) : undefined;
  const clonedNext = extras?.updatedData !== undefined ? cloneAuditSnapshotValue(extras.updatedData) : undefined;
  const clonedDeleted = extras?.deletedSnapshot !== undefined ? cloneAuditSnapshotValue(extras.deletedSnapshot) : undefined;

  const newLog = {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'medium' }),
    action,
    details,
    user,
    ...(extras?.entityType ? { entityType: extras.entityType } : {}),
    ...(extras?.entityId ? { entityId: extras.entityId } : {}),
    ...(extras?.entityNumber ? { entityNumber: extras.entityNumber } : {}),
    ...(clonedPrev !== undefined ? { previousData: clonedPrev } : {}),
    ...(clonedNext !== undefined ? { updatedData: clonedNext } : {}),
    ...(clonedDeleted !== undefined ? { deletedSnapshot: clonedDeleted } : {}),
  };
  const existingLogs = filterBusinessAuditLogs(data.auditTrail || data.auditLogs || []);
  const updatedLogs = [newLog, ...existingLogs].slice(0, 200);
  const updated = { ...data, auditLogs: updatedLogs, auditTrail: updatedLogs };
  saveAppData(updated, activeStorageUserId);
  return updated;
}

let activeNumberFormat: 'INDIAN' | 'INTERNATIONAL' | null = null;

export function setActiveNumberFormat(format?: 'INDIAN' | 'INTERNATIONAL' | null) {
  activeNumberFormat = format || null;
}

export function getActiveNumberFormat(): 'INDIAN' | 'INTERNATIONAL' | null {
  return activeNumberFormat;
}

export function formatCurrency(
  amount: number,
  currency: Currency = 'INR',
  numberFormat?: 'INDIAN' | 'INTERNATIONAL'
): string {
  const val = Number(amount) || 0;
  const resolvedFormat: 'INDIAN' | 'INTERNATIONAL' =
    numberFormat || activeNumberFormat || (currency === 'INR' ? 'INDIAN' : 'INTERNATIONAL');
  const locale = resolvedFormat === 'INDIAN' ? 'en-IN' : 'en-US';

  if (currency === 'AED') {
    const formattedNum = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 2,
      minimumFractionDigits: 2,
    }).format(Math.abs(val));
    return `${val < 0 ? '-' : ''}د.إ ${formattedNum}`;
  }

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currency || 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  }).format(val);
}

export function exportBackupJSON(data: AppData) {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2));
  const downloadAnchor = document.createElement('a');
  const dateStr = new Date().toISOString().split('T')[0];
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `Accounting_Software_Backup_${dateStr}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

export async function exportClientHvBackup(
  data: AppData,
  optionalPassword?: string
): Promise<{ fileName: string; encrypted: boolean; passwordProtected: boolean }> {
  const safeName = (data.company?.name || 'HisabVeda_Client')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'HisabVeda_Client';
  const dateStr = new Date().toISOString().split('T')[0];
  const fileName = `${safeName}_${dateStr}.hvbackup`;
  const innerEnvelope = {
    format: 'HISABVEDA_HVBACKUP',
    hvbackupVersion: 1,
    exportedAt: new Date().toISOString(),
    companyName: data.company?.name || '',
    gstin: data.company?.gstin || '',
    data,
  };
  const encryptedJson = await encryptHvBackupPayload(innerEnvelope, optionalPassword);
  const blob = new Blob([encryptedJson], { type: 'application/octet-stream;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return {
    fileName,
    encrypted: true,
    passwordProtected: Boolean(optionalPassword && optionalPassword.trim().length > 0),
  };
}

export interface PreImportSnapshot {
  id: string;
  label: string;
  software: string;
  createdAt: string;
  data: AppData;
}

function getPreImportSnapshotKey(userId?: string | null): string {
  const uid = userId !== undefined ? userId : activeStorageUserId;
  return `${getStorageKey(uid)}_pre_import_snapshot`;
}

export function savePreImportSnapshot(
  data: AppData,
  label: string,
  software = 'ERP XML',
  userId?: string | null
): PreImportSnapshot | null {
  if (storageReadOnlyMode) return null;
  try {
    const snapshot: PreImportSnapshot = {
      id: `snap_${Date.now()}`,
      label,
      software,
      createdAt: new Date().toISOString(),
      data: JSON.parse(JSON.stringify(data)) as AppData,
    };
    const snapKey = getPreImportSnapshotKey(userId);
    localStorage.setItem(snapKey, JSON.stringify(snapshot));
    if (typeof window !== 'undefined' && window.hisabvedaDesktop?.saveSnapshot) {
      window.hisabvedaDesktop.saveSnapshot(snapKey, snapshot).catch(() => {});
    }
    return snapshot;
  } catch (err) {
    console.warn('Could not save pre-import snapshot (storage limit):', err);
    return null;
  }
}

export function loadPreImportSnapshot(userId?: string | null): PreImportSnapshot | null {
  try {
    const raw = localStorage.getItem(getPreImportSnapshotKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PreImportSnapshot;
    if (!parsed || !parsed.data) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPreImportSnapshot(userId?: string | null): void {
  if (storageReadOnlyMode) return;
  try {
    const snapKey = getPreImportSnapshotKey(userId);
    localStorage.removeItem(snapKey);
    if (typeof window !== 'undefined' && window.hisabvedaDesktop?.saveSnapshot) {
      window.hisabvedaDesktop.saveSnapshot(snapKey, null).catch(() => {});
    }
  } catch {
    // ignore
  }
}
