import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  APP_VERSION_TAG,
  LAST_ATTEMPTED_UPDATE_STORAGE_KEY,
  getDisplayAppVersion,
  compareSemver,
  normalizeVersionTag,
} from './utils/version';
import { AppData, AuditEntityType, AuditLog, SalesInvoice, InvoiceType, Voucher, VoucherType, BankStatementLine, Account, AccountCategory, AccountGroup, ItemMaster, PartyMaster, CompanyDetails, Currency, CategoryBudget, PurchaseInvoice, PurchaseOrder, Employee, PayrollRecord, StockAdjustmentRecord, UserRole, Godown, ItemBatch, StockTransfer, CustomerNotificationItem, DailySyncSlot, ProductionBatchExecutionPayload, SocietyMaintenanceBill, SocietyReceipt } from './types';
import { inferAuditEntityType } from './utils/auditTrailEngine';
import {
  applySalesInvoiceStockAndBatchChanges,
  applyPurchaseBillStockAndBatchChanges,
  executeInterGodownTransfer,
  applyBatchWriteOffOrAdjustment,
  ensureGodowns,
  reconcileGodownStocksMap,
  resolveDefaultGodownId,
  computeBatchStatus,
} from './utils/inventoryBatches';
import { applyProductionBatchToAppData } from './utils/manufacturing';
import { isServiceInventoryItem } from './utils/inventoryValuation';
import { resolveNegativeStockPolicy } from './utils/erpSmartHelpers';
import {
  applyPurchaseBillSerialChanges,
  applySalesInvoiceSerialChanges,
} from './utils/serialImei';
import {
  loadAppData,
  saveAppData,
  flushPendingAppDataSave,
  logAuditAction,
  setActiveStorageUserId,
  setActiveCompanyId,
  extractCompanyStoreSnapshot,
  saveCompanyStoreToLocalStorage,
  loadCompanyStoreFromLocalStorage,
  removeCompanyStoreFromLocalStorage,
  buildIsolatedCompanyAppData,
  hasCompanyStoreData,
  createFreshAppData,
  createSampleDemoData,
  createDefaultChartOfAccounts,
  mergeStandardChartOfAccounts,
  getStorageMode,
  clearUserLocalData,
  PreImportSnapshot,
  savePreImportSnapshot,
  loadPreImportSnapshot,
  clearPreImportSnapshot,
  OWNER_ADMIN_EMAIL,
  OFFICIAL_OWNER_COMPANY_NAME,
  OFFICIAL_OWNER_ADDRESS,
  OFFICIAL_OWNER_PHONE,
  sanitizeLegacyBrandName,
  isOwnerEmail,
  setActiveNumberFormat,
  resolveAuthoritativeLicense,
  isElectronDesktopRuntime,
  setStorageReadOnlyMode
} from './utils/storage';
import {
  hasOfflineDesktopSessionData,
  isOfflineSessionActive,
  markExplicitLogout,
  markOfflineSessionActive,
  saveOfflineAuthProfile,
  wasExplicitlyLoggedOut
} from './utils/offlineAuth';
import { isSuperAdminIdentity } from './utils/rbac';
import {
  buildDemoIndustrySeedPatch,
  clearAllDemoSandboxStores,
  getDemoSandboxStorageKey,
  isDemoCompany,
  loadDemoSandboxStore,
  removeDemoSandboxStore,
  saveDemoSandboxStore,
  SellerDemoIndustry,
} from './utils/demoSandbox';
import {
  clearDemoData,
  switchIndustryDemoData,
} from './utils/demoDataEngine';
import type { InPlaceIndustryModeKey } from './components/Settings/SwitchDemoIndustryModal';
import { subscribeToLicenseKillSwitch } from './utils/cloudSync';
import { clearLocalLicenseCachesForKillSwitch, getOrGenerateMachineId } from './utils/license';
import {
  performFinancialYearShift,
  isBankAccount,
  isCashLedger,
  isBankLedger,
  isCashOrBankLedger,
  isDateLockedByBooksLock,
  getAutoRoundOffAdjustment,
  normalizeVoucherWithRoundOff,
  validateVoucherAccountingRules
} from './utils/accounting';
import { AppConfiguration, applyIndustryPreset, buildAppConfigForCompany, DEFAULT_APP_CONFIG, getIndustryProfileOption, IndustryPreset, isNavTabEnabled, loadAppConfig, saveAppConfig } from './utils/appConfig';
import { ensureSocietyAccounts, normalizeSocietySettings } from './utils/societyManagement';
import { resolveCompanyTaxProfile, getSafeCompanyDisplayName } from './utils/companyProfile';
import { initialSampleData } from './data/sampleData';
import {
  ALL_FINANCIAL_YEARS,
  buildFYRangeToken,
  getCurrentFinancialYearStart,
  getFinancialYearRange,
  getAvailableFinancialYears,
  getFinancialYearStartForDate,
  filterAppDataByFinancialYear,
  isCustomPeriodToken,
  normalizeFYStartDate,
  isDateInFinancialYear,
  isStrictBankLedger
} from './utils/fiscalYear';
import {
  findDuplicateLedgersAndParties,
  mergeDuplicateLedgersAndParties,
  pruneEmptySystemLedgers
} from './utils/ledgerDeduplicator';
import {
  filterTallyPayloadByCutoffDate,
  mergeTallyCompanyInfoSafely,
  resolveTallyImportCutoffDate,
  TallyImportCommitPayload,
  TallyLastImportBatch,
} from './utils/tallyXmlImporter';
import { ExternalImportCommitPayload, ExternalLastImportBatch } from './utils/multiSoftwareImporter';
import { CaLoadedWorkspace } from './utils/caAuditorLoader';
import {
  getVerifiedMobileState,
  isValidIndianMobile,
  saveVerifiedMobileState,
  VerifiedMobileLocalState,
} from './utils/mobileVerification';
import { syncPartyDetailsAcrossAppData } from './utils/partySync';
import {
  EXIT_BACK_DOUBLE_PRESS_WINDOW_MS,
  pushTabHistory,
  resolveMobileBackAction,
} from './utils/mobileBackNav';
import { Repeat, X, CheckCircle2, ArrowLeft, ArrowRight, RotateCcw, Sparkles, LayoutDashboard, Receipt, ShoppingBag, Package, Menu, AlertTriangle, Calendar, Download, Lock, Eye, FolderOpen, Users, Plus, BarChart3, BadgeCheck, Monitor, ExternalLink, MoreVertical, PlusCircle } from 'lucide-react';

import type { AppTheme } from './components/Header';
import type { NavTab } from './components/Sidebar';
import type { PayrollBatchSaveOptions } from './components/Payroll/PayrollManagement';
import type { ConfigureSection } from './components/Settings/ConfigureSettingsModal';
import type { DesktopUpdateState } from './components/Settings/SoftwareUpdateModal';
import { useAppUpdater } from './hooks/useAppUpdater';
import { usePWAInstall, type BeforeInstallPromptEvent } from './hooks/usePWAInstall';
import { AppUpdateBanner } from './components/Common/AppUpdateBanner';
import { PWAInstallButton } from './components/Common/PWAInstallButton';
import { OfflineIndicator } from './components/Common/OfflineIndicator';
import { FeedbackModal } from './components/Common/FeedbackModal';

// Queue & retry dynamic imports to prevent Cloud Run / dev-proxy burst throttling
// and automatically recover from transient "Failed to fetch dynamically imported module" errors.
const MAX_CONCURRENT_LAZY_LOADS = 3;
let activeLazyLoads = 0;
const lazyLoadQueue: Array<() => void> = [];
let lastServerReadyAt = 0;
let inFlightServerProbe: Promise<void> | null = null;
let activeTabForReloadRecovery = 'dashboard';

const isDynamicImportError = (err: unknown): boolean => {
  const msg = String((err as any)?.message || err || '');
  return /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|chunkloaderror|loading chunk|chunk module resolved empty|unable to preload css/i.test(
    msg
  );
};

const ensureDevServerAwake = async (forceProbe = false, isAuthenticated = false): Promise<void> => {
  if (typeof window === 'undefined') return;
  if (window.location.protocol === 'file:' || Boolean((window as any).hisabvedaDesktop)) return;
  if (!import.meta.env?.DEV) return; // Static hosting (hisabveda.com) has no local Vite/Express /api/health loop
  if (!isAuthenticated) return; // Do not poll /api/health on public landing page
  if (!forceProbe && Date.now() - lastServerReadyAt < 60_000) return;

  if (inFlightServerProbe) {
    return inFlightServerProbe;
  }

  inFlightServerProbe = (async () => {
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          lastServerReadyAt = Date.now();
          return;
        }
        if (ct.includes('text/html')) {
          // SPA fallback rewrite; stop probing immediately
          return;
        }
      } catch {
        // Server still booting or temporarily unreachable; retry shortly
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
  })().finally(() => {
    inFlightServerProbe = null;
  });

  return inFlightServerProbe;
};

const runQueuedLazyLoad = <T,>(fn: () => Promise<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    const start = () => {
      activeLazyLoads += 1;
      fn()
        .then(resolve, reject)
        .finally(() => {
          activeLazyLoads = Math.max(0, activeLazyLoads - 1);
          const next = lazyLoadQueue.shift();
          if (next) next();
        });
    };
    if (activeLazyLoads < MAX_CONCURRENT_LAZY_LOADS) {
      start();
    } else {
      lazyLoadQueue.push(start);
    }
  });

const loadWithRetry = async (
  loader: () => Promise<Record<string, any>>,
  retries = 3
): Promise<Record<string, any>> => {
  const backoffMs = [400, 900, 1800];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const mod = await runQueuedLazyLoad(loader);
      if (!mod || typeof mod !== 'object') {
        throw new Error('Chunk module resolved empty (stale cache or interrupted download)');
      }
      return mod;
    } catch (err) {
      lastErr = err;
      if (isDynamicImportError(err)) {
        // In dev mode, wait until backend/Vite responds with JSON (not nginx "Starting Server..." HTML),
        // then perform a loop-guarded reload so Chromium clears its cached failed module-map entry.
        await ensureDevServerAwake(true, true);
        try {
          const lastReload = Number(sessionStorage.getItem('hv_chunk_reload_at') || '0');
          if (Date.now() - lastReload > 15_000) {
            sessionStorage.setItem('hv_chunk_reload_at', String(Date.now()));
            if (activeTabForReloadRecovery && activeTabForReloadRecovery !== 'dashboard') {
              sessionStorage.setItem('hv_restore_tab_once', activeTabForReloadRecovery);
            }
            window.location.reload();
            return new Promise<Record<string, any>>(() => {});
          }
        } catch {
          // ignore sessionStorage failures
        }
      }
      if (attempt < retries) {
        const delay = backoffMs[Math.min(attempt, backoffMs.length - 1)];
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  throw lastErr;
};

const lazyNamed = <T extends React.ComponentType<any>>(
  loader: () => Promise<Record<string, any>>,
  exportName: string
) =>
  React.lazy(() =>
    loadWithRetry(async () => {
      const mod = await loader();
      if (!mod || typeof mod !== 'object') {
        throw new Error(`Chunk module resolved empty for ${exportName}`);
      }
      const comp = mod[exportName] ?? mod.default;
      if (!comp) {
        throw new Error(`Chunk module resolved empty export "${exportName}"`);
      }
      return { default: comp as T };
    }) as Promise<{ default: T }>
  );

// Lazy-loaded UI Components (prevents 120+ burst module requests on initial boot)
const Header = lazyNamed(() => import('./components/Header'), 'Header');
const Sidebar = lazyNamed(() => import('./components/Sidebar'), 'Sidebar');
const Dashboard = lazyNamed(() => import('./components/Dashboard'), 'Dashboard');
const InvoiceList = lazyNamed(() => import('./components/Invoices/InvoiceList'), 'InvoiceList');
const InvoiceFormModal = lazyNamed(() => import('./components/Invoices/InvoiceFormModal'), 'InvoiceFormModal');
const InvoicePrintModal = lazyNamed(() => import('./components/Invoices/InvoicePrintModal'), 'InvoicePrintModal');
const PurchaseModule = lazyNamed(() => import('./components/Purchases/PurchaseModule'), 'PurchaseModule');
const PurchaseBillModal = lazyNamed(() => import('./components/Purchases/PurchaseBillModal'), 'PurchaseBillModal');
const VoucherList = lazyNamed(() => import('./components/Vouchers/VoucherList'), 'VoucherList');
const JournalVoucherModal = lazyNamed(() => import('./components/Vouchers/JournalVoucherModal'), 'JournalVoucherModal');
const PaymentVoucherModal = lazyNamed(() => import('./components/Vouchers/PaymentVoucherModal'), 'PaymentVoucherModal');
const ReceiptVoucherModal = lazyNamed(() => import('./components/Vouchers/ReceiptVoucherModal'), 'ReceiptVoucherModal');
const ContraVoucherModal = lazyNamed(() => import('./components/Vouchers/ContraVoucherModal'), 'ContraVoucherModal');
const BankReconciliation = lazyNamed(() => import('./components/BankReconciliation/BankReconciliation'), 'BankReconciliation');
const PayrollManagement = lazyNamed(() => import('./components/Payroll/PayrollManagement'), 'PayrollManagement');
const SocietyManagement = lazyNamed(() => import('./components/Society/SocietyManagement'), 'SocietyManagement');
const TaxCompliance = lazyNamed(() => import('./components/Tax/TaxCompliance'), 'TaxCompliance');
const ChartOfAccounts = lazyNamed(() => import('./components/Ledger/ChartOfAccounts'), 'ChartOfAccounts');
const GeneralLedgerView = lazyNamed(() => import('./components/Ledger/GeneralLedgerView'), 'GeneralLedgerView');
const FinancialStatements = lazyNamed(() => import('./components/Ledger/FinancialStatements'), 'FinancialStatements');
const Budgeting = lazyNamed(() => import('./components/Budgeting/Budgeting'), 'Budgeting');
const ItemMasterList = lazyNamed(() => import('./components/Masters/ItemMasterList'), 'ItemMasterList');
const BarcodePOSModule = lazyNamed(() => import('./components/POS/BarcodePOSModule'), 'BarcodePOSModule');
const RestaurantPOSModule = lazyNamed(() => import('./components/POS/RestaurantPOSModule'), 'RestaurantPOSModule');
const PartyMasterList = lazyNamed(() => import('./components/Masters/PartyMasterList'), 'PartyMasterList');
const CompanySettings = lazyNamed(() => import('./components/Settings/CompanySettings'), 'CompanySettings');
const CompanyManagerModal = lazyNamed(() => import('./components/Settings/CompanyManagerModal'), 'CompanyManagerModal');
const FirstTimeCompanyWizard = lazyNamed(() => import('./components/Settings/FirstTimeCompanyWizard'), 'FirstTimeCompanyWizard');
const SecurityBackupModal = lazyNamed(() => import('./components/Security/SecurityBackupModal'), 'SecurityBackupModal');
const MasterPinPasswordModal = lazyNamed(() => import('./components/Security/MasterPinPasswordModal'), 'MasterPinPasswordModal');
const PinLockOverlay = lazyNamed(() => import('./components/Security/PinLockOverlay'), 'PinLockOverlay');
const DesktopOperatorLoginModal = lazyNamed(() => import('./components/Security/DesktopOperatorLoginModal'), 'DesktopOperatorLoginModal');
const AuditLogView = lazyNamed(() => import('./components/Security/AuditLogView'), 'AuditLogView');
const LicenseActivationModal = lazyNamed(() => import('./components/Security/LicenseActivationModal'), 'LicenseActivationModal');
const MobileOtpGateModal = lazyNamed(() => import('./components/Security/MobileOtpGateModal'), 'MobileOtpGateModal');
const UserManagementModal = lazyNamed(() => import('./components/Security/UserManagementModal'), 'UserManagementModal');
const CaAuditorFileModal = lazyNamed(() => import('./components/Security/CaAuditorFileModal'), 'CaAuditorFileModal');
import { SalesPage } from './components/Marketing/SalesPage';
const AuthScreen = lazyNamed(() => import('./components/Security/AuthScreen'), 'AuthScreen');
const DebitCreditNoteModal = lazyNamed(() => import('./components/Vouchers/DebitCreditNoteModal'), 'DebitCreditNoteModal');
const DebitCreditNotePrintModal = lazyNamed(() => import('./components/Vouchers/DebitCreditNotePrintModal'), 'DebitCreditNotePrintModal');
const MISReports = lazyNamed(() => import('./components/Reports/MISReports'), 'MISReports');
const BusinessAnalyticsReports = lazyNamed(() => import('./components/Reports/BusinessAnalyticsReports'), 'BusinessAnalyticsReports');
const CaAuditCenter = lazyNamed(() => import('./components/Reports/CaAuditCenter'), 'CaAuditCenter');
const UtilitiesModule = lazyNamed(() => import('./components/Utilities/UtilitiesModule'), 'UtilitiesModule');
const SoftwareUpdateModal = lazyNamed(() => import('./components/Settings/SoftwareUpdateModal'), 'SoftwareUpdateModal');
const AiComplianceCopilot = lazyNamed(() => import('./components/Common/AiComplianceCopilot'), 'AiComplianceCopilot');
const MobileAppModal = lazyNamed(() => import('./components/Mobile/MobileAppModal'), 'MobileAppModal');
const LanLiveView = lazyNamed(() => import('./components/Mobile/LanLiveView'), 'LanLiveView');
const EWayBillGeneratorModal = lazyNamed(() => import('./components/Tax/EWayBillGeneratorModal'), 'EWayBillGeneratorModal');
const ConfigureSettingsModal = lazyNamed(() => import('./components/Settings/ConfigureSettingsModal'), 'ConfigureSettingsModal');
const CloudSyncModal = lazyNamed(() => import('./components/Settings/CloudSyncModal'), 'CloudSyncModal');
const KeyboardShortcutsModal = lazyNamed(() => import('./components/Common/KeyboardShortcutsModal'), 'KeyboardShortcutsModal');
const UserManualModal = lazyNamed(() => import('./components/Help/UserManualModal'), 'UserManualModal');
const CustomerDashboard = lazyNamed(() => import('./components/Portal/CustomerDashboard'), 'CustomerDashboard');
const SwitchDemoIndustryModal = lazyNamed(() => import('./components/Settings/SwitchDemoIndustryModal'), 'SwitchDemoIndustryModal');
const QuickIndustryDemoModal = lazyNamed(() => import('./components/Settings/QuickIndustryDemoModal'), 'QuickIndustryDemoModal');
const SchoolManagementModule = lazyNamed(() => import('./components/Education/SchoolManagementModule'), 'SchoolManagementModule');

declare const __HISABVEDA_DESKTOP_BUILD__: boolean | undefined;
const IS_DESKTOP_COMPILED_BUILD =
  typeof __HISABVEDA_DESKTOP_BUILD__ !== 'undefined' && Boolean(__HISABVEDA_DESKTOP_BUILD__);
const AdminLicenseGeneratorModal = IS_DESKTOP_COMPILED_BUILD
  ? null
  : lazyNamed(
      () => import('./components/Security/AdminLicenseGeneratorModal'),
      'AdminLicenseGeneratorModal'
    );
import { buildPayrollAccountingVouchers, buildLanLiveSnapshot } from './utils/enterpriseErpHelpers';
import {
  APP_SHORTCUT_DEFINITIONS,
  AppShortcutDef,
  isEditableEventTarget
} from './utils/keyboardShortcuts';
import { pushAppDataToCloud, pullLatestFromCloud, pullCompanyStoreFromCloud, deleteCompanyStoreFromCloud, subscribeToCloudSync, fetchActiveCloudLicenseForUser, syncActivatedLicenseToCloud, isCloudAuthVerifiedUser, computeAppDataContentHash, CloudSyncStatus } from './utils/cloudSync';
import { getTrialStatus, getEditionEntitlements, syncServerClockFromApi, persistLicenseToAllLocalLayers, saveLicenseToDesktopPersistence, syncLicenseAcrossAllLayers, hydrateAndSyncDeterministicHardwareId } from './utils/license';
import {
  buildDailySummaryPayload,
  canManualSyncNow,
  formatSyncTimestamp,
  getCachedMobileDailySummary,
  getDueDailySyncSlot,
  markDailySyncSlotHandled,
  pushMobileDailySummaryToCloud,
  recordManualSyncAttempt,
} from './utils/mobileSummarySync';
import {
  getTempScansExpiringWithinWindow,
  purgeExpiredTempScans,
} from './utils/tempScanVault';
import {
  listCustomerNotifications,
  markCustomerNotificationRead,
  markAllCustomerNotificationsRead,
  dismissCustomerNotification,
  recordDailySyncNotification,
  syncAmcExpiryNotifications,
  syncScanExpiringNotifications,
} from './utils/customerNotifications';
import { verifyAndTrackUserDeviceLock, DeviceLockMismatchInfo } from './utils/deviceLock';
import { DeviceMismatchWarningModal } from './components/Security/DeviceMismatchWarningModal';
import { LicenseInfo, UserProfile, DebitCreditNote, NoteType } from './types';
import { signOut, onAuthStateChanged, sendEmailVerification, User } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  buildFirestoreErrorInfo,
  OperationType,
  testFirestoreConnection,
  firestoreQuotaPaused,
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  pauseFirestoreForQuota,
  disableFirestoreNetwork,
  enableFirestoreNetwork,
} from './lib/firebase';
import {
  canAccessTab,
  getRolePermissions,
  getRbacDenialMessage,
  normalizeUserRole,
  canManageTargetRole,
  sanitizePlainUserProfile
} from './utils/rbac';
import { sanitizeUserErrorMessage } from './utils/errorSanitizer';
import { VerifiedCaAuditorProfile, clearSavedVerifiedCaAuditor } from './utils/caAuditorLeads';

const safeGetLocalStorage = (key: string): string | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
};

const safeSetLocalStorage = (key: string, value: string): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage quota/security errors
  }
};

const safeRemoveLocalStorage = (key: string): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage access errors
  }
};

const isPhoneAuthUser = (user: User | null): boolean =>
  Boolean(user && (user.phoneNumber || user.providerData?.some((p) => p.providerId === 'phone')));

const isPrimaryFirebaseVerifiedUser = (user: User | null): boolean =>
  Boolean(user && auth.currentUser?.uid === user.uid && (user.emailVerified || isPhoneAuthUser(user)));

const MASTER_COMPANY_DEFAULTS = {
  name: 'HisabVeda Infotech',
  tagline: 'Complete GST, Billing, Inventory & Smart Accounting ERP',
  address: 'A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh',
  city: 'Bhopal',
  pincode: '462047',
  state: 'Madhya Pradesh',
  stateCode: '23',
  phone: '+91 81099 55303',
  whatsappNumber: '+91 81099 55303',
  email: 'support@hisabveda.com',
  website: 'https://hisabveda.com',
  country: 'India',
  currency: 'INR' as Currency,
  numberFormat: 'INDIAN' as const,
  businessType: 'GENERAL' as const,
  industryPreset: 'GENERAL_RETAIL' as IndustryPreset,
  industryType: 'GENERAL_RETAIL' as IndustryPreset,
  gstEnabled: false,
  gstRegistrationType: 'UNREGISTERED' as const,
  gstin: '',
  ewayBillEnabled: true,
  isConfigured: true,
};

function createCleanMasterAppData(
  companyId?: string,
  userEmail?: string | null,
  preservedBase?: AppData
): AppData {
  const cleanId = String(companyId || 'cmp_1').trim() || 'cmp_1';
  const fresh = createFreshAppData(cleanId, MASTER_COMPANY_DEFAULTS.name, userEmail ?? null, {
    forceBlank: true,
  });
  const masterCompany: CompanyDetails = {
    ...fresh.company,
    ...MASTER_COMPANY_DEFAULTS,
    id: cleanId,
    isDemoCompany: undefined,
    demoIndustryPreset: undefined,
    demoSandboxKey: undefined,
  };
  return {
    ...fresh,
    company: masterCompany,
    companiesList: [masterCompany],
    companiesStores: {},
    ...(preservedBase
      ? {
          license: preservedBase.license || fresh.license,
          userProfiles: preservedBase.userProfiles || fresh.userProfiles,
          activeUser: preservedBase.activeUser || fresh.activeUser,
          securityPin: preservedBase.securityPin ?? null,
          pinRequired: Boolean(preservedBase.pinRequired),
        }
      : {}),
  };
}

interface InPlaceModeSpec {
  preset: IndustryPreset;
  seedIndustry: SellerDemoIndustry;
  usePackageSeed?: boolean;
  titleEn: string;
  titleHi: string;
  defaultTab: NavTab;
  configOverrides?: Partial<AppConfiguration>;
}

const IN_PLACE_INDUSTRY_SPECS: Record<string, InPlaceModeSpec> = {
  GENERAL_RETAIL: {
    preset: 'GENERAL_RETAIL',
    seedIndustry: 'GENERAL_RETAIL',
    titleEn: 'General Retail & Wholesale',
    titleHi: 'जनरल रिटेल और थोक व्यापार',
    defaultTab: 'pos',
    configOverrides: { enableMrpAndWholesale: true, enableMultiGodown: true },
  },
  WHOLESALE_DISTRIBUTOR: {
    preset: 'WHOLESALE_DISTRIBUTOR',
    seedIndustry: 'WHOLESALE_DISTRIBUTOR',
    titleEn: 'General Retail & Wholesale',
    titleHi: 'जनरल रिटेल और थोक व्यापार',
    defaultTab: 'items',
    configOverrides: { enableMrpAndWholesale: true, enableMultiGodown: true },
  },
  MEDICAL_PHARMACY: {
    preset: 'MEDICAL_PHARMACY',
    seedIndustry: 'MEDICAL_PHARMACY',
    titleEn: 'Medical & Pharmacy',
    titleHi: 'मेडिकल एवं फार्मेसी',
    defaultTab: 'items',
    configOverrides: { enableBatchExpiry: true, maintainBatches: true, enableDoctorPatientFields: true },
  },
  HOSPITAL_CLINIC: {
    preset: 'MEDICAL_PHARMACY',
    seedIndustry: 'HOSPITAL_CLINIC',
    titleEn: 'Medical & Pharmacy',
    titleHi: 'मेडिकल एवं फार्मेसी',
    defaultTab: 'items',
    configOverrides: { enableBatchExpiry: true, maintainBatches: true, enableDoctorPatientFields: true },
  },
  ELECTRONICS_MOBILE: {
    preset: 'ELECTRONICS_MOBILE',
    seedIndustry: 'ELECTRONICS_MOBILE',
    titleEn: 'Mobile & Electronics',
    titleHi: 'मोबाइल एवं इलेक्ट्रॉनिक्स',
    defaultTab: 'items',
    configOverrides: { enableSerialImei: true, enableMrpAndWholesale: true },
  },
  GARMENTS_FOOTWEAR: {
    preset: 'GARMENTS_FOOTWEAR',
    seedIndustry: 'GARMENTS_FOOTWEAR',
    titleEn: 'Garments & Footwear',
    titleHi: 'गारमेंट्स एवं फुटवियर',
    defaultTab: 'pos',
    configOverrides: { enableSizeColorVariants: true, enableBarcodePrinting: true },
  },
  RESTAURANT_CAFE: {
    preset: 'RESTAURANT_CAFE',
    seedIndustry: 'RESTAURANT_CAFE',
    titleEn: 'Hotel & Restaurant KOT',
    titleHi: 'होटल एवं रेस्तरां KOT',
    defaultTab: 'restaurant-pos',
    configOverrides: { enableRestaurantKotPos: true, enableHotelRoomBooking: true },
  },
  HOTEL_RESORT: {
    preset: 'HOTEL_RESORT',
    seedIndustry: 'RESTAURANT_CAFE',
    titleEn: 'Hotel & Restaurant KOT',
    titleHi: 'होटल एवं रेस्तरां KOT',
    defaultTab: 'restaurant-pos',
    configOverrides: { enableRestaurantKotPos: true, enableHotelRoomBooking: true },
  },
  JEWELLERY_SHOWROOM: {
    preset: 'JEWELLERY_SHOWROOM',
    seedIndustry: 'GENERAL_RETAIL',
    usePackageSeed: true,
    titleEn: 'Jewellery & Gold/Silver',
    titleHi: 'ज्वेलरी एवं गोल्ड/सिल्वर',
    defaultTab: 'items',
    configOverrides: { enableJewelleryFields: true },
  },
  SCHOOL_COACHING: {
    preset: 'SCHOOL_COACHING',
    seedIndustry: 'SCHOOL_COACHING',
    titleEn: 'School & Coaching',
    titleHi: 'स्कूल एवं कोचिंग',
    defaultTab: 'school',
    configOverrides: { enableSchoolErp: true, schoolModuleManualOverride: true, enablePayroll: true },
  },
  MANUFACTURING_PRODUCTION: {
    preset: 'MANUFACTURING_PRODUCTION',
    seedIndustry: 'MANUFACTURING_PRODUCTION',
    usePackageSeed: true,
    titleEn: 'Manufacturing & Production',
    titleHi: 'मैन्युफैक्चरिंग एवं प्रोडक्शन',
    defaultTab: 'manufacturing',
    configOverrides: { enableManufacturing: true, enableMultiGodown: true },
  },
  HOUSING_SOCIETY: {
    preset: 'HOUSING_SOCIETY',
    seedIndustry: 'HOUSING_SOCIETY',
    titleEn: 'Housing Society RWA',
    titleHi: 'हाउसिंग सोसाइटी RWA',
    defaultTab: 'society',
    configOverrides: { enableHousingSociety: true, societyModuleManualOverride: true },
  },
  CA_AUDIT_PRACTICE: {
    preset: 'SERVICE_AGENCY',
    seedIndustry: 'SERVICE_AGENCY',
    titleEn: 'Chartered Accountants & Audit',
    titleHi: 'चार्टर्ड अकाउंटेंट एवं ऑडिट',
    defaultTab: 'dashboard',
    configOverrides: {
      mcaAuditTrailMandatory: true,
      enableTds: true,
      enableTdsTcsAutomation: true,
      defaultTdsSection: '194J',
      enableBudgetingCostCenters: true,
      enableRecurringInvoices: true,
    },
  },
  CONSTRUCTION_CONTRACTOR: {
    preset: 'SERVICE_AGENCY',
    seedIndustry: 'CONTRACTOR_SERVICES',
    titleEn: 'Construction & Contractors',
    titleHi: 'कंस्ट्रक्शन एवं कॉन्ट्रैक्टर',
    defaultTab: 'invoices',
    configOverrides: {
      enableTds: true,
      enableTdsTcsAutomation: true,
      defaultTdsSection: '194C',
      enableBudgetingCostCenters: true,
      enableTransporterVehicleDetails: true,
      enableMultiGodown: true,
    },
  },
  CONTRACTOR_SERVICES: {
    preset: 'SERVICE_AGENCY',
    seedIndustry: 'CONTRACTOR_SERVICES',
    titleEn: 'Construction & Contractors',
    titleHi: 'कंस्ट्रक्शन एवं कॉन्ट्रैक्टर',
    defaultTab: 'invoices',
    configOverrides: {
      enableTds: true,
      enableTdsTcsAutomation: true,
      defaultTdsSection: '194C',
      enableBudgetingCostCenters: true,
      enableTransporterVehicleDetails: true,
      enableMultiGodown: true,
    },
  },
  SERVICES_AGENCIES: {
    preset: 'SERVICE_AGENCY',
    seedIndustry: 'SERVICE_AGENCY',
    usePackageSeed: true,
    titleEn: 'Services & Agencies',
    titleHi: 'सर्विस एवं एजेंसियाँ',
    defaultTab: 'dashboard',
    configOverrides: {
      enableRecurringInvoices: true,
      enableTds: true,
      enableTdsTcsAutomation: true,
      defaultTdsSection: '194J',
    },
  },
  SERVICE_AGENCY: {
    preset: 'SERVICE_AGENCY',
    seedIndustry: 'SERVICE_AGENCY',
    titleEn: 'Chartered Accountants & Audit',
    titleHi: 'चार्टर्ड अकाउंटेंट एवं ऑडिट',
    defaultTab: 'dashboard',
    configOverrides: {
      mcaAuditTrailMandatory: true,
      enableTds: true,
      enableTdsTcsAutomation: true,
      defaultTdsSection: '194J',
      enableBudgetingCostCenters: true,
      enableRecurringInvoices: true,
    },
  },
};

function stripAllDemoRecords(currentData: AppData): AppData {
  const base = clearDemoData(currentData);
  const isDemoRow = (row: any) =>
    Boolean(row && (row.isDemoData === true || (typeof row.id === 'string' && row.id.startsWith('demo_'))));
  return {
    ...base,
    employees: (base.employees || []).filter((r: any) => !isDemoRow(r)),
    stockTransfers: (base.stockTransfers || []).filter((r: any) => !isDemoRow(r)),
    schoolClasses: (base.schoolClasses || []).filter((r: any) => !isDemoRow(r)),
    schoolStudents: (base.schoolStudents || []).filter((r: any) => !isDemoRow(r)),
    schoolFeeDemands: (base.schoolFeeDemands || []).filter((r: any) => !isDemoRow(r)),
    schoolFeeReceipts: (base.schoolFeeReceipts || []).filter((r: any) => !isDemoRow(r)),
    schoolCertificates: (base.schoolCertificates || []).filter((r: any) => !isDemoRow(r)),
    societyHeads: (base.societyHeads || []).filter((r: any) => !isDemoRow(r)),
  };
}

function tagDemoSeedPatch(patch: Partial<AppData>): Partial<AppData> {
  const tagArr = <T extends Record<string, any>>(arr?: T[]): T[] | undefined =>
    Array.isArray(arr) ? arr.map((item) => ({ ...item, isDemoData: true })) : undefined;
  return {
    ...patch,
    ...(patch.items ? { items: tagArr(patch.items) } : {}),
    ...(patch.itemBatches ? { itemBatches: tagArr(patch.itemBatches) } : {}),
    ...(patch.serialNumbers ? { serialNumbers: tagArr(patch.serialNumbers) } : {}),
    ...(patch.godowns ? { godowns: tagArr(patch.godowns) } : {}),
    ...(patch.stockTransfers ? { stockTransfers: tagArr(patch.stockTransfers) } : {}),
    ...(patch.parties ? { parties: tagArr(patch.parties) } : {}),
    ...(patch.invoices ? { invoices: tagArr(patch.invoices) } : {}),
    ...(patch.purchaseInvoices ? { purchaseInvoices: tagArr(patch.purchaseInvoices) } : {}),
    ...(patch.employees ? { employees: tagArr(patch.employees) } : {}),
    ...(patch.vouchers ? { vouchers: tagArr(patch.vouchers) } : {}),
    ...(patch.schoolClasses ? { schoolClasses: tagArr(patch.schoolClasses) } : {}),
    ...(patch.schoolStudents ? { schoolStudents: tagArr(patch.schoolStudents) } : {}),
    ...(patch.schoolFeeDemands ? { schoolFeeDemands: tagArr(patch.schoolFeeDemands) } : {}),
    ...(patch.schoolFeeReceipts ? { schoolFeeReceipts: tagArr(patch.schoolFeeReceipts) } : {}),
    ...(patch.schoolCertificates ? { schoolCertificates: tagArr(patch.schoolCertificates) } : {}),
    ...(patch.societyWings ? { societyWings: tagArr(patch.societyWings) } : {}),
    ...(patch.societyUnits ? { societyUnits: tagArr(patch.societyUnits) } : {}),
    ...(patch.societyMaintenanceHeads ? { societyMaintenanceHeads: tagArr(patch.societyMaintenanceHeads) } : {}),
    ...(patch.societyHeads ? { societyHeads: tagArr(patch.societyHeads) } : {}),
    ...(patch.societyBills ? { societyBills: tagArr(patch.societyBills) } : {}),
    ...(patch.societyReceipts ? { societyReceipts: tagArr(patch.societyReceipts) } : {}),
  };
}

export default function App() {
  // Authentication Session (Verified against Firebase Auth)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(() =>
    isPrimaryFirebaseVerifiedUser(auth.currentUser)
  );
  const [dismissedEmailVerifyBanner, setDismissedEmailVerifyBanner] = useState<boolean>(false);
  const [isCheckingVerification, setIsCheckingVerification] = useState<boolean>(false);
  const [isCloudLicenseSyncing, setIsCloudLicenseSyncing] = useState<boolean>(false);
  const [deviceLockMismatch, setDeviceLockMismatch] = useState<DeviceLockMismatchInfo | null>(null);
  const [isCheckingDeviceLock, setIsCheckingDeviceLock] = useState<boolean>(false);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [sessionUser, setSessionUser] = useState<UserProfile | null>(() => {
    const saved = safeGetLocalStorage('sna_auth_session');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed?.id && parsed?.email) {
          setActiveStorageUserId(parsed.id);
          if (isOwnerEmail(parsed.email)) {
            const cleanName = sanitizeLegacyBrandName(parsed.name);
            const cleanBiz = sanitizeLegacyBrandName(parsed.businessName);
            return {
              ...parsed,
              name:
                !cleanName || cleanName.toLowerCase() === 'shailendrabanwar'
                  ? OFFICIAL_OWNER_COMPANY_NAME
                  : cleanName,
              businessName: cleanBiz || OFFICIAL_OWNER_COMPANY_NAME,
              phone: parsed.phone || OFFICIAL_OWNER_PHONE,
              address: parsed.address || OFFICIAL_OWNER_ADDRESS,
            };
          }
          return {
            ...parsed,
            ...(parsed.businessName
              ? { businessName: sanitizeLegacyBrandName(parsed.businessName) }
              : {}),
          };
        }
      } catch {
        return null;
      }
    }
    return null;
  });

  const sessionUserRef = useRef<UserProfile | null>(sessionUser);
  useEffect(() => {
    sessionUserRef.current = sessionUser;
  }, [sessionUser]);

  const [isCaAuditorMode, setIsCaAuditorMode] = useState<boolean>(false);
  const isCaAuditorModeRef = useRef<boolean>(false);
  isCaAuditorModeRef.current = isCaAuditorMode;
  const [showCaAuditorFileModal, setShowCaAuditorFileModal] = useState<boolean>(false);
  const [caLoadedFileName, setCaLoadedFileName] = useState<string>('');
  const [caWorkspaces, setCaWorkspaces] = useState<CaLoadedWorkspace[]>([]);
  const [caSelectedWorkspaceId, setCaSelectedWorkspaceId] = useState<string>('');
  const [verifiedCaAuditor, setVerifiedCaAuditor] = useState<VerifiedCaAuditorProfile | null>(null);

  const [data, setData] = useState<AppData>(() => {
    if (sessionUser?.id) {
      setActiveStorageUserId(sessionUser.id);
      return loadAppData(sessionUser.id, sessionUser.email);
    }
    return createCleanMasterAppData(undefined, null);
  });
  const activeCompanyIdRef = useRef<string>(data.company?.id || 'cmp_1');
  useEffect(() => {
    if (data.company?.id) {
      activeCompanyIdRef.current = data.company.id;
    }
  }, [data.company?.id]);
  const [activeUser, setActiveUser] = useState<UserProfile>(() => {
    return (
      sessionUser ||
      data.activeUser || {
        id: 'usr_admin',
        name: data.company?.name || 'Administrator',
        role: 'ADMIN',
        email: data.company?.email || '',
        pin: data.securityPin || '',
        permissions: ['all'],
      }
    );
  });
  const effectiveRole: UserRole = isCaAuditorMode
    ? 'AUDITOR'
    : normalizeUserRole(activeUser?.role || 'ADMIN');
  const rbac = useMemo(() => getRolePermissions(effectiveRole), [effectiveRole]);
  const rbacRef = useRef(rbac);
  useEffect(() => {
    rbacRef.current = rbac;
  }, [rbac]);
  const effectiveRoleRef = useRef(effectiveRole);
  useEffect(() => {
    effectiveRoleRef.current = effectiveRole;
  }, [effectiveRole]);
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    try {
      const restored = sessionStorage.getItem('hv_restore_tab_once');
      if (restored) {
        sessionStorage.removeItem('hv_restore_tab_once');
        return restored as NavTab;
      }
    } catch {
      // ignore sessionStorage errors
    }
    return 'dashboard';
  });
  useEffect(() => {
    activeTabForReloadRecovery = activeTab;
  }, [activeTab]);
  const [isHindi, setIsHindi] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(() => !data.pinRequired || !data.securityPin);
  const [selectedLedgerAccountId, setSelectedLedgerAccountId] = useState<string | null>(null);
  const [appConfig, setAppConfig] = useState<AppConfiguration>(() => loadAppConfig());
  const [posUserDisabled, setPosUserDisabled] = useState<boolean>(false);
  const [posOverrideVersion, setPosOverrideVersion] = useState<number>(0);

  const NON_POS_SPECIALIZED_PRESETS = useMemo(
    () => new Set(['SERVICE_AGENCY', 'HOUSING_SOCIETY', 'SCHOOL_COACHING']),
    []
  );

  const readPosManualOverride = (companyId?: string | null): 'on' | 'off' | null => {
    try {
      const raw = localStorage.getItem('hisabveda_pos_override_v1');
      if (!raw) return null;
      const map = JSON.parse(raw) as Record<string, 'on' | 'off'>;
      const key = companyId || 'default';
      return map[key] === 'on' || map[key] === 'off' ? map[key] : null;
    } catch {
      return null;
    }
  };

  const writePosManualOverride = (companyId: string | null | undefined, val: 'on' | 'off' | null) => {
    try {
      const raw = localStorage.getItem('hisabveda_pos_override_v1');
      const map: Record<string, 'on' | 'off'> = raw ? JSON.parse(raw) : {};
      const key = companyId || 'default';
      if (val) map[key] = val;
      else delete map[key];
      localStorage.setItem('hisabveda_pos_override_v1', JSON.stringify(map));
    } catch {
      // ignore storage errors
    }
  };

  const isBarcodePosAllowedForCompany = (
    company?: { businessType?: string; industryPreset?: string; industryType?: string } | null
  ): boolean => {
    if (!company) return false;
    const preset = String(company.industryPreset || company.industryType || '').toUpperCase();
    if (company.businessType === 'RESTAURANT') return true;
    if (!preset || preset === 'CUSTOM') return true;
    if (NON_POS_SPECIALIZED_PRESETS.has(preset)) return false;
    return true;
  };

  const effectiveAppConfig = useMemo<AppConfiguration>(() => {
    void posOverrideVersion;
    if (appConfig.accountingWithoutInventory) {
      return appConfig;
    }
    const manualOverride = readPosManualOverride(data.company?.id);
    const desiredPos =
      manualOverride === 'on'
        ? true
        : manualOverride === 'off'
          ? false
          : !posUserDisabled && isBarcodePosAllowedForCompany(data.company);
    if (
      appConfig.enableBarcodePos === desiredPos &&
      appConfig.enableRetailBarcodePos === desiredPos &&
      appConfig.enableEwayBillEinvoice
    ) {
      return appConfig;
    }
    return {
      ...appConfig,
      enableBarcodePos: desiredPos,
      enableRetailBarcodePos: desiredPos,
      enableEwayBillEinvoice: true,
    };
  }, [appConfig, posUserDisabled, posOverrideVersion, data.company, NON_POS_SPECIALIZED_PRESETS]);

  const handleToggleBarcodePos = (nextEnabled?: boolean) => {
    const currentPos = Boolean(
      !effectiveAppConfig.accountingWithoutInventory &&
        (effectiveAppConfig.enableBarcodePos || effectiveAppConfig.enableRetailBarcodePos)
    );
    const targetPos = typeof nextEnabled === 'boolean' ? nextEnabled : !currentPos;
    writePosManualOverride(data.company?.id, targetPos ? 'on' : 'off');
    setPosOverrideVersion((v) => v + 1);
    setPosUserDisabled(!targetPos);
    const nextCfg: AppConfiguration = {
      ...appConfig,
      enableBarcodePos: targetPos,
      enableRetailBarcodePos: targetPos,
      ...(targetPos ? { accountingWithoutInventory: false } : {}),
    };
    saveAppConfig(nextCfg);
    setAppConfig(nextCfg);
    if (!targetPos && activeTab === 'pos') {
      setActiveTab('dashboard');
    }
    setToastMessage(
      isHindi
        ? targetPos
          ? 'बारकोड POS बिलिंग चालू (ON) कर दी गई है।'
          : 'बारकोड POS बिलिंग बंद (OFF) कर दी गई है।'
        : targetPos
          ? 'Barcode POS Billing turned ON.'
          : 'Barcode POS Billing turned OFF.'
    );
    setTimeout(() => setToastMessage(null), 2600);
  };
  const [manufacturingJournalTrigger, setManufacturingJournalTrigger] = useState<number>(0);
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  useEffect(() => {
    const handleNetworkStatus = () => {
      setIsBrowserOnline(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
    };
    window.addEventListener('online', handleNetworkStatus);
    window.addEventListener('offline', handleNetworkStatus);
    return () => {
      window.removeEventListener('online', handleNetworkStatus);
      window.removeEventListener('offline', handleNetworkStatus);
    };
  }, []);
  const canUseOfflineSession =
    isElectronDesktopRuntime() || isOfflineSessionActive() || !isBrowserOnline;
  const isAuthenticated = Boolean(
    !isCaAuditorMode && sessionUser && (firebaseUser || canUseOfflineSession)
  );
  const pwaUpdater = useAppUpdater(isAuthenticated);

  useEffect(() => {
    setStorageReadOnlyMode(isCaAuditorMode);
    return () => {
      if (isCaAuditorMode) setStorageReadOnlyMode(false);
    };
  }, [isCaAuditorMode]);

  useEffect(() => {
    if (!isAuthenticated || !firebaseUser || !isBrowserOnline) {
      void disableFirestoreNetwork();
    } else {
      void enableFirestoreNetwork();
    }
  }, [isAuthenticated, firebaseUser, isBrowserOnline]);

  useEffect(() => {
    const syncAppConfig = () => {
      const loaded = loadAppConfig();
      setAppConfig((prev) => (JSON.stringify(prev) === JSON.stringify(loaded) ? prev : loaded));
    };
    window.addEventListener('sna_config_updated', syncAppConfig);
    return () => window.removeEventListener('sna_config_updated', syncAppConfig);
  }, []);

  useEffect(() => {
    const isSociety = data.company?.industryType === 'HOUSING_SOCIETY' || data.company?.industryPreset === 'HOUSING_SOCIETY';
    const isSchool = data.company?.industryType === 'SCHOOL_COACHING' || data.company?.industryPreset === 'SCHOOL_COACHING';
    if (isSociety && (!appConfig.enableHousingSociety || appConfig.industryPreset !== 'HOUSING_SOCIETY') && !appConfig.societyModuleManualOverride) {
      const nextConfig: AppConfiguration = {
        ...appConfig,
        industryPreset: 'HOUSING_SOCIETY',
        enableHousingSociety: true,
      };
      saveAppConfig(nextConfig);
      const synced = loadAppConfig();
      setAppConfig((prev) => (JSON.stringify(prev) === JSON.stringify(synced) ? prev : synced));
      return;
    }
    if (!isSociety && appConfig.enableHousingSociety && !appConfig.societyModuleManualOverride) {
      const fallbackPreset =
        data.company?.industryPreset && data.company.industryPreset !== 'HOUSING_SOCIETY'
          ? data.company.industryPreset
          : data.company?.industryType && data.company.industryType !== 'HOUSING_SOCIETY'
            ? data.company.industryType
            : appConfig.industryPreset === 'HOUSING_SOCIETY'
              ? 'CUSTOM'
              : appConfig.industryPreset;
      const nextConfig: AppConfiguration = {
        ...appConfig,
        ...(fallbackPreset ? { industryPreset: fallbackPreset as AppConfiguration['industryPreset'] } : {}),
        enableHousingSociety: false,
      };
      saveAppConfig(nextConfig);
      const synced = loadAppConfig();
      setAppConfig((prev) => (JSON.stringify(prev) === JSON.stringify(synced) ? prev : synced));
      return;
    }
    if (isSchool && (!appConfig.enableSchoolErp || appConfig.industryPreset !== 'SCHOOL_COACHING') && !appConfig.schoolModuleManualOverride) {
      const nextConfig: AppConfiguration = {
        ...appConfig,
        industryPreset: 'SCHOOL_COACHING',
        enableSchoolErp: true,
      };
      saveAppConfig(nextConfig);
      const synced = loadAppConfig();
      setAppConfig((prev) => (JSON.stringify(prev) === JSON.stringify(synced) ? prev : synced));
      return;
    }
    if (!isSchool && appConfig.enableSchoolErp && !appConfig.schoolModuleManualOverride) {
      const nextConfig: AppConfiguration = {
        ...appConfig,
        enableSchoolErp: false,
      };
      saveAppConfig(nextConfig);
      const synced = loadAppConfig();
      setAppConfig((prev) => (JSON.stringify(prev) === JSON.stringify(synced) ? prev : synced));
      return;
    }
    if (activeTab === 'manufacturing' && !isNavTabEnabled('manufacturing', effectiveAppConfig)) {
      setActiveTab(isNavTabEnabled('items', effectiveAppConfig) ? 'items' : 'dashboard');
    } else if (activeTab === 'society' && !isSociety && !isNavTabEnabled('society', effectiveAppConfig)) {
      setActiveTab('dashboard');
    } else if (activeTab === 'school' && !isSchool && !isNavTabEnabled('school', effectiveAppConfig)) {
      setActiveTab('dashboard');
    } else if ((activeTab === 'pos' || activeTab === 'items' || activeTab === 'restaurant-pos') && !isNavTabEnabled(activeTab, effectiveAppConfig)) {
      setActiveTab('dashboard');
    }
  }, [activeTab, data.company?.industryType, data.company?.industryPreset, appConfig, effectiveAppConfig]);

  // Keep isolated [DEMO] company sandbox synchronized solely inside hv_demo_sandbox_<industry>_<id>
  useEffect(() => {
    if (data.company?.id && isDemoCompany(data.company)) {
      saveDemoSandboxStore(data.company.id, extractCompanyStoreSnapshot(data), data.company);
    }
  }, [data]);

  // Active Financial Year Filter State (defaults to current running Indian FY, e.g. FY 2026-27)
  const currentFYStart = getCurrentFinancialYearStart();
  const [selectedFYStart, setSelectedFYStart] = useState<string>(() => getCurrentFinancialYearStart());
  const availableFinancialYears = useMemo(() => getAvailableFinancialYears(data), [data]);
  const fyData = useMemo(() => filterAppDataByFinancialYear(data, selectedFYStart), [data, selectedFYStart]);
  const activeFyRange = useMemo(() => getFinancialYearRange(selectedFYStart), [selectedFYStart]);

  // Inner Workspace Scale / Text Zoom State (75% to 160%; presets 100% / 115% / 130%)
  const [zoomLevel, setZoomLevel] = useState<number>(() => {
    const saved = safeGetLocalStorage('sna_zoom_level');
    const parsed = saved ? Number(saved) : 100;
    return Number.isFinite(parsed) && parsed >= 75 && parsed <= 160 ? parsed : 100;
  });

  const handleUpdateZoom = (zoom: number) => {
    const clamped = Math.min(160, Math.max(75, Math.round(zoom)));
    setZoomLevel(clamped);
    safeSetLocalStorage('sna_zoom_level', clamped.toString());
  };

  // Theme Color Customization State (defaults new sessions to crisp Light Mode)
  const [theme, setTheme] = useState<AppTheme>(() => {
    const saved = safeGetLocalStorage('sna_theme_mode');
    return (saved as AppTheme) || 'light';
  });

  const handleUpdateTheme = (newTheme: AppTheme) => {
    setTheme(newTheme);
    safeSetLocalStorage('sna_theme_mode', newTheme);
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const themeColorMap: Record<AppTheme, string> = {
      slate: '#0f172a',
      navy: '#0b1120',
      emerald: '#062c22',
      purple: '#1e1035',
      light: '#f8fafc',
    };
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', themeColorMap[theme] || '#f8fafc');
    }
  }, [theme]);

  // Keep root document unscaled so Top Header Bar & Left Sidebar stay locked at 100%
  useEffect(() => {
    if (typeof document !== 'undefined' && document.documentElement) {
      (document.documentElement.style as any).zoom = '';
    }
  }, []);

  // Registered Users list (never leaks hardcoded owner/demo profiles to customers)
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>(() => {
    return data.userProfiles && data.userProfiles.length > 0 ? data.userProfiles : [];
  });

  // Check URL query parameters for share mode (e.g. ?mode=demo or ?mode=activate&key=...)
  const [urlParams] = useState<URLSearchParams>(() => {
    try {
      return new URLSearchParams(window.location.search);
    } catch (e) {
      return new URLSearchParams();
    }
  });

  const isDemoShareMode = urlParams.get('mode') === 'demo';
  const urlActivationKey = urlParams.get('key') || '';
  const urlClientName = urlParams.get('client') || '';
  const isAutoActivateMode = urlParams.get('mode') === 'activate' || !!urlActivationKey;
  const isLanClientView = urlParams.get('lan') === '1';
  const isCloudClientView = urlParams.get('view') === 'client' && urlParams.get('cloud') === '1';
  const urlLanPairCode = urlParams.get('code') || '';
  const urlCloudCompanyId = urlParams.get('cid') || '';
  const lanPairCodeRef = useRef<string>('');
  
  // Dedicated Customer View logic
  const isCustomerLink = 
    urlParams.get('view') === 'client' || 
    isDemoShareMode || 
    isAutoActivateMode || 
    !!urlClientName || 
    urlParams.get('role') === 'client';

  // Customer/End-User Desktop Mode: never expose reseller/seller website or keygen tools inside Electron ERP
  const isSoftwareOwner = false;
  const isCustomerView = true;
  const isDesktopRuntime = isElectronDesktopRuntime();
  const [isDesktopOperatorUnlocked, setIsDesktopOperatorUnlocked] = useState<boolean>(() => !isDesktopRuntime);
  const [mobileVerifiedRecord, setMobileVerifiedRecord] = useState<VerifiedMobileLocalState | null>(() =>
    getVerifiedMobileState()
  );

  const isPortalRouteRequested = (): boolean => {
    if (isDesktopRuntime || typeof window === 'undefined') return false;
    try {
      const hashRoute = window.location.hash.startsWith('#/')
        ? window.location.hash.slice(1).split('?')[0].replace(/\/+$/, '').toLowerCase() || '/'
        : '';
      const normalizedPath =
        hashRoute ||
        (window.location.protocol === 'file:' ? '/' : window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/');
      if (normalizedPath === '/portal' || normalizedPath === '/account') return true;
      const params = new URLSearchParams(window.location.search);
      if (params.get('portal') === '1') return true;
    } catch {
      // ignore URL read errors
    }
    return false;
  };

  const [showCustomerPortal, setShowCustomerPortal] = useState<boolean>(() => isPortalRouteRequested());
  const [portalAuthMode, setPortalAuthMode] = useState<boolean>(() => isPortalRouteRequested());
  const [forceWebsiteView, setForceWebsiteView] = useState<boolean>(false);

  const isStandalonePwaLaunch = (): boolean => {
    if (typeof window === 'undefined') return false;
    try {
      return (
        window.matchMedia?.('(display-mode: standalone)').matches === true ||
        (window.navigator as any)?.standalone === true
      );
    } catch {
      return false;
    }
  };

  const hasStoredAuthSession = (): boolean => {
    try {
      const raw = safeGetLocalStorage('sna_auth_session');
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(parsed && typeof parsed === 'object' && (parsed.id || parsed.email || parsed.phone));
    } catch {
      return false;
    }
  };

  const [showWebAuthScreen, setShowWebAuthScreen] = useState<boolean>(() => {
    if (isDesktopRuntime) return true;
    if (isPortalRouteRequested()) return true;
    try {
      const hashRoute = window.location.hash.startsWith('#/')
        ? window.location.hash.slice(1).split('?')[0].replace(/\/+$/, '').toLowerCase() || '/'
        : '';
      const normalizedPath =
        hashRoute ||
        (window.location.protocol === 'file:' ? '/' : window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/');
      const params = new URLSearchParams(window.location.search);
      const explicitAppMode =
        params.get('mode') === 'app' ||
        params.get('app') === '1' ||
        params.get('login') === '1' ||
        params.get('mode') === 'activate' ||
        params.get('mode') === 'demo' ||
        params.get('lan') === '1' ||
        Boolean(params.get('key'));

      if (explicitAppMode || normalizedPath === '/app' || normalizedPath.startsWith('/app/')) {
        return true;
      }

      if (
        [
          '/terms',
          '/terms-and-conditions',
          '/privacy',
          '/privacy-policy',
          '/refund',
          '/refund-policy',
          '/cancellation-refund',
          '/disclaimer',
          '/contact',
          '/contact-us',
          '/about',
          '/about-us',
          '/pricing',
        ].includes(normalizedPath)
      ) {
        return false;
      }

      if (isStandalonePwaLaunch()) return true;
      if (hasStoredAuthSession()) return true;
    } catch {
      // ignore URL/storage read failures
    }
    return false;
  });

  const [exitBackToastVisible, setExitBackToastVisible] = useState(false);
  const isInErpWorkspaceRef = useRef(false);
  const allowBrowserExitRef = useRef(false);

  useEffect(() => {
    if (isDesktopRuntime || typeof window === 'undefined') return;
    const syncRouteFromLocation = (evt?: Event) => {
      if (isInErpWorkspaceRef.current && !allowBrowserExitRef.current) {
        // Inside the authenticated ERP workspace, browser Back/popstate is handled
        // step-by-step by the mobile back navigation stack (modal -> drawer -> tab -> exit).
        if (!(evt instanceof PopStateEvent) || evt.state?.hvErpNav !== undefined || window.location.pathname.toLowerCase() !== '/portal') {
          return;
        }
      }
      const portalWanted = isPortalRouteRequested();
      if (portalWanted) {
        setShowCustomerPortal(true);
        setPortalAuthMode(true);
        setShowWebAuthScreen(true);
      } else {
        const hashRoute = window.location.hash.startsWith('#/')
          ? window.location.hash.slice(1).split('?')[0].replace(/\/+$/, '').toLowerCase() || '/'
          : '';
        const normalizedPath =
          hashRoute ||
          (window.location.protocol === 'file:' ? '/' : window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/');
        if (normalizedPath === '/' || normalizedPath === '') {
          const urlParams = new URLSearchParams(window.location.search);
          const directAppEntry =
            isStandalonePwaLaunch() ||
            urlParams.get('mode') === 'app' ||
            urlParams.get('app') === '1' ||
            urlParams.get('login') === '1' ||
            hasStoredAuthSession();
          if (directAppEntry) {
            setShowWebAuthScreen(true);
          } else {
            setShowWebAuthScreen(false);
            setShowCustomerPortal(false);
          }
        } else if (normalizedPath === '/app' || normalizedPath.startsWith('/app/')) {
          setShowWebAuthScreen(true);
        }
      }
    };
    window.addEventListener('popstate', syncRouteFromLocation);
    window.addEventListener('hashchange', syncRouteFromLocation);
    return () => {
      window.removeEventListener('popstate', syncRouteFromLocation);
      window.removeEventListener('hashchange', syncRouteFromLocation);
    };
  }, [isDesktopRuntime]);

  const navigatePortalPath = (targetPath: '/' | '/portal') => {
    if (isDesktopRuntime || typeof window === 'undefined') return;
    if (window.location.protocol === 'file:' || window.location.protocol === 'app:') return;
    try {
      if (window.history?.pushState && window.location.pathname !== targetPath) {
        window.history.pushState({ route: targetPath }, '', targetPath);
      }
    } catch {
      // ignore pushState errors
    }
  };

  const openCustomerPortalView = () => {
    if (isDesktopRuntime) return;
    setPortalAuthMode(true);
    setShowCustomerPortal(true);
    setShowWebAuthScreen(true);
    navigatePortalPath('/portal');
  };

  const enterWebErpFromPortal = (targetTab: NavTab = 'dashboard') => {
    setForceWebsiteView(false);
    setShowCustomerPortal(false);
    setPortalAuthMode(false);
    setShowWebAuthScreen(true);
    setActiveTab(targetTab);
    navigatePortalPath('/');
  };

  const backToWebsiteFromPortal = () => {
    setShowCustomerPortal(false);
    setPortalAuthMode(false);
    setShowWebAuthScreen(false);
    if (sessionUser && firebaseUser) {
      setForceWebsiteView(true);
    }
    navigatePortalPath('/');
  };

  // Storage Mode ('cloud' vs 'local')
  const [storageMode, setStorageModeState] = useState<'cloud' | 'local'>(() => getStorageMode(sessionUser?.id));

  useEffect(() => {
    setStorageModeState(getStorageMode(sessionUser?.id));
    const onModeChange = (e: any) => {
      setStorageModeState(e?.detail?.mode === 'local' ? 'local' : 'cloud');
    };
    window.addEventListener('sna_storage_mode_changed', onModeChange);
    return () => window.removeEventListener('sna_storage_mode_changed', onModeChange);
  }, [sessionUser?.id]);

  // Run server clock sync & Firestore connection check ONLY inside authenticated ERP workspace (never on public landing page)
  useEffect(() => {
    if (!isAuthenticated) return;
    syncServerClockFromApi()
      .then((serverTimeMs) => {
        if (serverTimeMs) {
          setData(prev => ({ ...prev }));
        }
      })
      .catch(() => {});
    testFirestoreConnection().catch(() => {});
  }, [isAuthenticated]);

  // Verify session against live Firebase Auth state & hydrate verified RBAC role from Firestore
  useEffect(() => {
    let authResolved = false;

    const authSafetyTimer = window.setTimeout(() => {
      if (!authResolved) {
        setAuthChecked(true);
      }
    }, 3000);

    const resolveSession = async (fbUser: User | null) => {
      authResolved = true;
      window.clearTimeout(authSafetyTimer);
      setFirebaseUser(fbUser);
      setIsEmailVerified(isPrimaryFirebaseVerifiedUser(fbUser));
      setAuthChecked(true);

      if (isCaAuditorModeRef.current) {
        return;
      }

      if (!fbUser) {
        setDeviceLockMismatch(null);
        setIsCheckingDeviceLock(false);

        const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
        const allowOfflineKeep =
          (isDesktopRuntime || isOfflineNow || isOfflineSessionActive()) && !wasExplicitlyLoggedOut();

        if (allowOfflineKeep) {
          const existingUser = sessionUserRef.current;
          if (existingUser?.id) {
            setActiveStorageUserId(existingUser.id);
            markOfflineSessionActive(true);
            return;
          }
          const candidate = hasOfflineDesktopSessionData();
          if (candidate.available && candidate.user?.id) {
            const restoredUser = candidate.user;
            setActiveStorageUserId(restoredUser.id);
            markOfflineSessionActive(true);
            safeSetLocalStorage('sna_auth_session', JSON.stringify(restoredUser));
            setSessionUser(restoredUser);
            setActiveUser(restoredUser);
            setIsDesktopOperatorUnlocked(true);
            const userLoaded = loadAppData(restoredUser.id, restoredUser.email);
            setData(userLoaded);
            setIsUnlocked(!userLoaded.pinRequired || !userLoaded.securityPin);
            return;
          }
        }

        setActiveStorageUserId(null);
        if (sessionUserRef.current || safeGetLocalStorage('sna_auth_session')) {
          safeRemoveLocalStorage('sna_auth_session');
          setSessionUser(null);
          setData(createCleanMasterAppData(undefined, null));
        }
        return;
      }

      markExplicitLogout(false);
      markOfflineSessionActive(false);
      setActiveStorageUserId(fbUser.uid);
      setMobileVerifiedRecord(getVerifiedMobileState());
      const currentSession = sessionUserRef.current;

      // Hydrate authoritative role & profile from Firestore `/users/{uid}`
      let remoteProfile: Partial<UserProfile> | null = null;
      const userDocPath = `users/${fbUser.uid}`;
      try {
        const userSnap = await getDoc(doc(db, 'users', fbUser.uid));
        if (userSnap.exists()) {
          remoteProfile = userSnap.data() as Partial<UserProfile>;
        }
      } catch (err) {
        console.warn('Role hydration notice:', JSON.stringify(buildFirestoreErrorInfo(err, OperationType.GET, userDocPath)));
      }

      const resolvedRole = normalizeUserRole(
        (remoteProfile?.role as string | undefined) ||
          (currentSession?.id === fbUser.uid ? currentSession?.role : undefined) ||
          'ADMIN'
      );

      const isOwnerAccount = isOwnerEmail(fbUser.email || remoteProfile?.email);
      const phoneFallbackDigits = (fbUser.phoneNumber || '').replace(/\D+/g, '').slice(-10);
      const rawProfileName = sanitizeLegacyBrandName(
        remoteProfile?.name ||
          (currentSession?.id === fbUser.uid ? currentSession?.name : undefined) ||
          fbUser.displayName ||
          (isOwnerAccount
            ? OFFICIAL_OWNER_COMPANY_NAME
            : fbUser.email?.split('@')[0] || (phoneFallbackDigits ? `Mobile User (${phoneFallbackDigits.slice(-4)})` : '')) ||
          'Admin User'
      );
      const resolvedName =
        isOwnerAccount &&
        (!rawProfileName ||
          rawProfileName.toLowerCase() === 'shailendrabanwar' ||
          rawProfileName.toLowerCase() === 'admin user' ||
          rawProfileName.toLowerCase() === 'administrator')
          ? OFFICIAL_OWNER_COMPANY_NAME
          : rawProfileName;
      const resolvedBusinessName =
        sanitizeLegacyBrandName(
          remoteProfile?.businessName || (currentSession?.id === fbUser.uid ? currentSession?.businessName : undefined)
        ) || (isOwnerAccount ? OFFICIAL_OWNER_COMPANY_NAME : undefined);
      const resolvedEmail =
        fbUser.email ||
        remoteProfile?.email ||
        (currentSession?.id === fbUser.uid ? currentSession?.email : '') ||
        (phoneFallbackDigits ? `${phoneFallbackDigits}@mobile.hisabveda.local` : `${fbUser.uid}@mobile.hisabveda.local`);

      if (
        !currentSession ||
        currentSession.id !== fbUser.uid ||
        (fbUser.email && currentSession.email !== fbUser.email) ||
        (remoteProfile?.role && currentSession.role !== resolvedRole) ||
        (isOwnerAccount &&
          (!currentSession.businessName ||
            currentSession.businessName === 'HisabVeda Technologies & Trading Pvt Ltd' ||
            currentSession.name === 'shailendrabanwar'))
      ) {
        const verifiedProfile: UserProfile = {
          id: fbUser.uid,
          name: resolvedName,
          role: resolvedRole,
          email: resolvedEmail,
          companyId: remoteProfile?.companyId || `cmp_${fbUser.uid}`,
          pin: remoteProfile?.pin || '',
          ...(resolvedBusinessName ? { businessName: resolvedBusinessName } : {}),
          ...(remoteProfile?.phone || fbUser.phoneNumber || isOwnerAccount
            ? { phone: remoteProfile?.phone || fbUser.phoneNumber || OFFICIAL_OWNER_PHONE }
            : {}),
          ...(remoteProfile?.address || isOwnerAccount
            ? { address: remoteProfile?.address || OFFICIAL_OWNER_ADDRESS }
            : {}),
          ...(remoteProfile?.gstin ? { gstin: remoteProfile.gstin } : {}),
        };
        safeSetLocalStorage('sna_auth_session', JSON.stringify(verifiedProfile));
        void saveOfflineAuthProfile(verifiedProfile);
        setSessionUser(verifiedProfile);
        setActiveUser(prev =>
          prev && prev.id !== fbUser.uid && prev.companyId === verifiedProfile.companyId
            ? prev
            : verifiedProfile
        );
        const userLoaded = loadAppData(fbUser.uid, resolvedEmail);
        setData(userLoaded);
        setIsUnlocked(!userLoaded.pinRequired || !userLoaded.securityPin);
      } else if (currentSession) {
        void saveOfflineAuthProfile(currentSession);
      }
    };

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      void resolveSession(fbUser);
    });

    return () => {
      window.clearTimeout(authSafetyTimer);
      unsubAuth();
    };
  }, []);

  // Deterministic Hardware Device Lock Verification & Last-Login Activity Tracking
  const runDeviceLockVerification = async (
    targetUser: User | null = firebaseUser,
    verifiedFlag: boolean = isEmailVerified
  ): Promise<void> => {
    if (isCaAuditorModeRef.current || !targetUser || !verifiedFlag) {
      return;
    }
    setIsCheckingDeviceLock(true);
    try {
      await hydrateAndSyncDeterministicHardwareId();
      const res = await verifyAndTrackUserDeviceLock({
        uid: targetUser.uid,
        email: targetUser.email || sessionUserRef.current?.email,
        phone: targetUser.phoneNumber || sessionUserRef.current?.phone,
        name: sessionUserRef.current?.name || targetUser.displayName,
        businessName: sessionUserRef.current?.businessName || data.company?.name,
        companyId: sessionUserRef.current?.companyId,
      });
      if (res.status === 'MISMATCH_BLOCKED' && res.mismatch) {
        setDeviceLockMismatch(res.mismatch);
      } else {
        setDeviceLockMismatch(null);
      }
    } finally {
      setIsCheckingDeviceLock(false);
    }
  };

  useEffect(() => {
    void hydrateAndSyncDeterministicHardwareId();
  }, []);

  useEffect(() => {
    if (isCaAuditorMode || !firebaseUser || !isEmailVerified) {
      if (!firebaseUser) {
        setDeviceLockMismatch(null);
      }
      return;
    }
    let cancelled = false;
    setIsCheckingDeviceLock(true);
    void hydrateAndSyncDeterministicHardwareId()
      .then(() =>
        verifyAndTrackUserDeviceLock({
          uid: firebaseUser.uid,
          email: firebaseUser.email || sessionUserRef.current?.email,
          phone: firebaseUser.phoneNumber || sessionUserRef.current?.phone,
          name: sessionUserRef.current?.name || firebaseUser.displayName,
          businessName: sessionUserRef.current?.businessName || data.company?.name,
          companyId: sessionUserRef.current?.companyId,
        })
      )
      .then((res) => {
        if (cancelled) return;
        if (res.status === 'MISMATCH_BLOCKED' && res.mismatch) {
          setDeviceLockMismatch(res.mismatch);
        } else {
          setDeviceLockMismatch(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsCheckingDeviceLock(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser?.uid, isEmailVerified, isCaAuditorMode]);

  // Multi-layer license sync: restores activated HV-LIC-V3 license from Electron userData, localStorage backup/vault, or Firebase cloud
  useEffect(() => {
    if (isCaAuditorMode || (!isDesktopRuntime && !isAuthenticated && !showWebAuthScreen)) return;
    let cancelled = false;
    const canCloudSync = Boolean(firebaseUser && isEmailVerified);
    if (canCloudSync) {
      setIsCloudLicenseSyncing(true);
    }
    const userCloudCtx = {
      email: firebaseUser?.email || sessionUser?.email || '',
      phone: firebaseUser?.phoneNumber || sessionUser?.phone || data.company?.phone || '',
      companyId: sessionUser?.companyId || (firebaseUser?.uid ? `cmp_${firebaseUser.uid}` : undefined),
    };
    syncLicenseAcrossAllLayers(data.license, {
      forceCloudCheck: canCloudSync,
      fetchCloudLicense: canCloudSync
        ? () => fetchActiveCloudLicenseForUser()
        : undefined,
      onSyncDeviceToCloud: canCloudSync
        ? (syncedLic) => syncActivatedLicenseToCloud(syncedLic, userCloudCtx).then(() => {})
        : undefined,
    })
      .then((res) => {
        if (cancelled || !res.license) return;
        const recovered = res.license;
        setData((prev) => {
          const prevDeviceCount = Array.isArray(prev.license?.registeredDevices)
            ? prev.license!.registeredDevices!.length
            : 0;
          const nextDeviceCount = Array.isArray(recovered.registeredDevices)
            ? recovered.registeredDevices.length
            : 0;
          const alreadySameValid =
            prev.license?.isLicensed &&
            recovered.isLicensed &&
            prev.license.licenseKey === recovered.licenseKey &&
            !prev.license.vaultTampered &&
            prevDeviceCount === nextDeviceCount;
          if (alreadySameValid) return prev;
          if (prev.license?.isLicensed && !recovered.isLicensed) return prev;
          const nextData: AppData = {
            ...prev,
            license: recovered,
          };
          const uid = sessionUserRef.current?.id || null;
          if (uid) {
            saveAppData(nextData, uid, { immediate: true, suppressCloudEvent: true });
          }
          return nextData;
        });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setIsCloudLicenseSyncing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isCaAuditorMode, firebaseUser?.uid, isEmailVerified, sessionUser?.id, isDesktopRuntime, isAuthenticated, showWebAuthScreen]);

  // Enforce strict RBAC, customer-view & feature-flag tab restrictions
  useEffect(() => {
    if (
      !canAccessTab(effectiveRole, activeTab, isCustomerView) ||
      !isNavTabEnabled(activeTab, appConfig)
    ) {
      setActiveTab('dashboard');
      setSelectedLedgerAccountId(null);
    }
  }, [isCustomerView, activeTab, effectiveRole, appConfig]);

  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [invoiceModalDefaultType, setInvoiceModalDefaultType] = useState<InvoiceType | undefined>(undefined);
  const [editingInvoice, setEditingInvoice] = useState<SalesInvoice | null>(null);
  const [editingPurchaseBill, setEditingPurchaseBill] = useState<PurchaseInvoice | null>(null);
  const [printInvoice, setPrintInvoice] = useState<SalesInvoice | null>(null);
  const [showJournalModal, setShowJournalModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showContraModal, setShowContraModal] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<Voucher | null>(null);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [showMasterPinModal, setShowMasterPinModal] = useState(false);
  const [showLicenseModal, setShowLicenseModal] = useState<boolean>(() => isAutoActivateMode);
  const [showUserModal, setShowUserModal] = useState(false);
  const [showCompanyModal, setShowCompanyModal] = useState(false);
  const [showDebitCreditNoteModal, setShowDebitCreditNoteModal] = useState(false);
  const [debitCreditNoteDefaultType, setDebitCreditNoteDefaultType] = useState<NoteType>('DEBIT_NOTE');
  const [editingDebitCreditNote, setEditingDebitCreditNote] = useState<DebitCreditNote | null>(null);
  const [prefillNoteInvoice, setPrefillNoteInvoice] = useState<SalesInvoice | null>(null);
  const [prefillNotePurchaseBill, setPrefillNotePurchaseBill] = useState<PurchaseInvoice | null>(null);
  const [printingDebitCreditNote, setPrintingDebitCreditNote] = useState<DebitCreditNote | null>(null);
  const [showSwitchDemoModal, setShowSwitchDemoModal] = useState(false);
  const [showQuickIndustryDemoModal, setShowQuickIndustryDemoModal] = useState(false);
  const [showSoftwareUpdateModal, setShowSoftwareUpdateModal] = useState(false);
  const [dismissedUpdateBanner, setDismissedUpdateBanner] = useState(false);
  const [desktopUpdateState, setDesktopUpdateState] = useState<DesktopUpdateState>({
    available: false,
    version: null,
    downloadUrl: null,
    assetName: null,
    progress: null,
    downloaded: false,
    updateFailed: false,
    error: null,
  });
  const [showConfigureModal, setShowConfigureModal] = useState(false);
  const [configureSection, setConfigureSection] = useState<ConfigureSection>('features');
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showUserManualModal, setShowUserManualModal] = useState(false);
  const [showCloudSyncModal, setShowCloudSyncModal] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('connected');
  const [lastSyncTime, setLastSyncTime] = useState<string>('Just now');
  const [showMobileModal, setShowMobileModal] = useState(false);

  // Native Browser PWA Install Capture (prevents SmartScreen .exe warning from ERP top bar)
  const erpPwaInstall = usePWAInstall();
  const erpDeferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [erpDeferredPrompt, setErpDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isErpAppInstalled, setIsErpAppInstalled] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return false;
      return (
        Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true
      );
    } catch {
      return false;
    }
  });
  const [showErpInstallGuideModal, setShowErpInstallGuideModal] = useState(false);
  const [erpInstallBarDismissed, setErpInstallBarDismissed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage?.getItem('hv_erp_top_install_dismissed_v1') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || isDesktopRuntime) return;
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEv = e as BeforeInstallPromptEvent;
      erpDeferredPromptRef.current = promptEv;
      setErpDeferredPrompt(promptEv);
    };
    const onAppInstalled = () => {
      erpDeferredPromptRef.current = null;
      setErpDeferredPrompt(null);
      setIsErpAppInstalled(true);
      setShowErpInstallGuideModal(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [isDesktopRuntime]);

  const isErpStandaloneInstalled = isErpAppInstalled || erpPwaInstall.isInstalled;

  const handleErpInstallAppClick = async () => {
    const directPrompt = erpDeferredPromptRef.current || erpDeferredPrompt;
    if (directPrompt) {
      try {
        await directPrompt.prompt();
        const choice = await directPrompt.userChoice;
        erpDeferredPromptRef.current = null;
        setErpDeferredPrompt(null);
        if (choice?.outcome === 'accepted') {
          setIsErpAppInstalled(true);
          return;
        }
        setShowErpInstallGuideModal(true);
        return;
      } catch {
        erpDeferredPromptRef.current = null;
        setErpDeferredPrompt(null);
      }
    }
    if (erpPwaInstall.isInstallable) {
      const accepted = await erpPwaInstall.install();
      if (accepted) {
        setIsErpAppInstalled(true);
        return;
      }
    }
    setShowErpInstallGuideModal(true);
  };

  const handleDismissErpInstallBar = () => {
    setErpInstallBarDismissed(true);
    try {
      window.sessionStorage?.setItem('hv_erp_top_install_dismissed_v1', '1');
    } catch {
      // ignore sessionStorage errors
    }
  };
  const [customerNotifications, setCustomerNotifications] = useState<CustomerNotificationItem[]>(() =>
    listCustomerNotifications()
  );
  const [lastMobileSyncedAtMs, setLastMobileSyncedAtMs] = useState<number | null>(() =>
    getCachedMobileDailySummary()?.syncedAtMs || null
  );
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [showEWayBillModal, setShowEWayBillModal] = useState(false);
  const [showAdminLicenseGenModal, setShowAdminLicenseGenModal] = useState<boolean>(() => {
    if (IS_DESKTOP_COMPILED_BUILD || isDesktopRuntime) return false;
    try {
      const hashRoute = window.location.hash.startsWith('#/')
        ? window.location.hash.slice(1).split('?')[0].replace(/\/+$/, '').toLowerCase()
        : '';
      const normalizedPath = hashRoute || window.location.pathname.replace(/\/+$/, '').toLowerCase();
      return urlParams.get('admin') === 'license' || normalizedPath === '/admin/license';
    } catch {
      return false;
    }
  });
  const [adminLicenseGenPrefill, setAdminLicenseGenPrefill] = useState<{
    hwid?: string;
    ownerName?: string;
    whatsapp?: string;
  } | null>(null);
  const [eWayBillInvoiceIds, setEWayBillInvoiceIds] = useState<string[]>([]);
  const [autoInvoiceNotice, setAutoInvoiceNotice] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorToastMessage, setErrorToastMessage] = useState<string | null>(null);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  const tallyBatchStorageKey = `sna_tally_last_import_${sessionUser?.id || 'default'}`;
  const [lastTallyImportBatch, setLastTallyImportBatch] = useState<TallyLastImportBatch | null>(() => {
    try {
      const raw = localStorage.getItem(`sna_tally_last_import_${sessionUser?.id || 'default'}`);
      return raw ? (JSON.parse(raw) as TallyLastImportBatch) : null;
    } catch {
      return null;
    }
  });

  const externalBatchStorageKey = `sna_ext_last_import_${sessionUser?.id || 'default'}`;
  const [lastExternalImportBatch, setLastExternalImportBatch] = useState<ExternalLastImportBatch | null>(() => {
    try {
      const raw = localStorage.getItem(`sna_ext_last_import_${sessionUser?.id || 'default'}`);
      return raw ? (JSON.parse(raw) as ExternalLastImportBatch) : null;
    } catch {
      return null;
    }
  });
  const [preImportSnapshot, setPreImportSnapshot] = useState<PreImportSnapshot | null>(() =>
    loadPreImportSnapshot(sessionUser?.id)
  );

  useEffect(() => {
    const desktop = window.hisabvedaDesktop;
    if (!desktop?.isDesktopApp) return;

    const currentVer = getDisplayAppVersion();
    try {
      const storedAttempted = localStorage.getItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY);
      if (storedAttempted && compareSemver(currentVer, storedAttempted) >= 0) {
        localStorage.removeItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY);
      }
    } catch {
      // ignore localStorage error
    }

    const cleanups: Array<() => void> = [];

    const offAvailable = desktop.onUpdateAvailable?.((info: any) => {
      const ver = info?.version ? `v${String(info.version).replace(/^v/i, '')}` : 'Latest';
      let storedAttempted: string | null = null;
      try {
        storedAttempted = localStorage.getItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY);
      } catch {
        storedAttempted = null;
      }
      const failedPreviously =
        Boolean(info?.updateFailed) ||
        Boolean(storedAttempted && compareSemver(ver, storedAttempted) <= 0 && compareSemver(ver, currentVer) > 0);
      const failureMsg = failedPreviously
        ? sanitizeUserErrorMessage(
            info?.message,
            `Previous update to ${ver} did not advance installed version (still ${currentVer}). Click "Update Failed / Retry" to install manually.`
          )
        : null;
      setDismissedUpdateBanner(false);
      setDesktopUpdateState((prev) => ({
        ...prev,
        available: true,
        version: ver,
        updateFailed: failedPreviously,
        ...(info?.downloadUrl ? { downloadUrl: String(info.downloadUrl) } : {}),
        ...(info?.assetName ? { assetName: String(info.assetName) } : {}),
        error: failureMsg,
      }));
    });
    if (typeof offAvailable === 'function') cleanups.push(offAvailable);

    const offProgress = desktop.onUpdateProgress?.((prog: any) => {
      setDesktopUpdateState((prev) => ({
        ...prev,
        available: true,
        updateFailed: false,
        error: null,
        progress: {
          percent: prog?.percent || 0,
          transferred: prog?.transferred || 0,
          total: prog?.total || 0,
          bytesPerSecond: prog?.bytesPerSecond || 0,
        },
      }));
    });
    if (typeof offProgress === 'function') cleanups.push(offProgress);

    const offDownloaded = desktop.onUpdateDownloaded?.((info: any) => {
      const ver = info?.version ? `v${String(info.version).replace(/^v/i, '')}` : null;
      if (ver) {
        try {
          localStorage.setItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY, normalizeVersionTag(ver));
        } catch {
          // ignore localStorage error
        }
      }
      setDismissedUpdateBanner(false);
      setDesktopUpdateState((prev) => ({
        ...prev,
        available: true,
        downloaded: true,
        updateFailed: false,
        version: ver || prev.version,
        progress: { ...(prev.progress || {}), percent: 100 },
      }));
    });
    if (typeof offDownloaded === 'function') cleanups.push(offDownloaded);

    const offError = desktop.onUpdateError?.((err: any) => {
      setDesktopUpdateState((prev) => ({
        ...prev,
        updateFailed: true,
        error: sanitizeUserErrorMessage(err, 'Auto-update error'),
      }));
    });
    if (typeof offError === 'function') cleanups.push(offError);

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, []);

  const showErrorToast = (msg: string) => {
    setErrorToastMessage(msg);
    setTimeout(() => setErrorToastMessage(null), 5500);
  };

  const requirePermission = (allowed: boolean, actionHi: string, actionEn: string): boolean => {
    if (allowed) return true;
    showErrorToast(getRbacDenialMessage(actionHi, actionEn, effectiveRole, isHindi));
    return false;
  };

  const openConfigureModal = (section: ConfigureSection = 'features') => {
    if (!requirePermission(rbac.canEditCompanySettings, 'सिस्टम कॉन्फ़िगरेशन खोलना', 'open configuration & features settings')) return;
    setConfigureSection(section);
    setShowConfigureModal(true);
  };

  const navigateToTab = (tab: NavTab, accountId?: string) => {
    if (!canAccessTab(effectiveRole, tab, isCustomerView)) {
      showErrorToast(getRbacDenialMessage(`टैब (${tab}) खोलना`, `open module "${tab}"`, effectiveRole, isHindi));
      return;
    }
    const isSocietyCompany =
      data.company?.industryType === 'HOUSING_SOCIETY' ||
      data.company?.industryPreset === 'HOUSING_SOCIETY';
    const isSchoolCompany =
      data.company?.industryType === 'SCHOOL_COACHING' ||
      data.company?.industryPreset === 'SCHOOL_COACHING';
    const isTabAllowed =
      tab === 'society'
        ? isSocietyCompany || isNavTabEnabled('society', appConfig)
        : tab === 'school'
          ? isSchoolCompany || isNavTabEnabled('school', appConfig)
          : isNavTabEnabled(tab, appConfig);
    if (!isTabAllowed) {
      showErrorToast(
        isHindi
          ? `मॉड्यूल "${tab}" अभी Features & Modules सेटिंग्स से Disabled है। इसे चालू करने के लिए Configure Features पर क्लिक करें।`
          : `Module "${tab}" is currently disabled in Features & Modules. Enable it anytime from Configure Features.`
      );
      return;
    }
    setActiveTab(tab);
    if (accountId !== undefined) {
      setSelectedLedgerAccountId(accountId);
    } else {
      setSelectedLedgerAccountId(null);
    }
  };

  const handleChangeFinancialYear = (fyStart: string) => {
    const norm = fyStart === ALL_FINANCIAL_YEARS ? ALL_FINANCIAL_YEARS : normalizeFYStartDate(fyStart);
    setSelectedFYStart(norm);
    const range = getFinancialYearRange(norm);
    setToastMessage(
      norm === ALL_FINANCIAL_YEARS
        ? (isHindi
            ? '🌐 संपूर्ण अवधि (सभी वर्ष – आज तक) सक्रिय — सभी वित्तीय वर्षों का संयुक्त डेटा व लेज़र दिख रहे हैं।'
            : '🌐 Switched to All Years Combined (To Current Date) — Viewing cumulative multi-year books.')
        : isCustomPeriodToken(norm)
          ? (isHindi
              ? `🗓️ चयनित कस्टम पीरियड: ${range.label} (${range.displayRange}) सक्रिय — पिछले वर्षों का क्लोज़िंग बैलेंस स्वतः कैरी फॉरवर्ड है।`
              : `🗓️ Custom Period Active: ${range.label} (${range.displayRange}) — Prior closing balances carried forward automatically.`)
          : (isHindi
              ? `📅 वित्तीय वर्ष ${range.label} (${range.displayRange}) सक्रिय — पिछले वर्षों का क्लोज़िंग बैलेंस स्वतः कैरी फॉरवर्ड है।`
              : `📅 Switched to ${range.label} (${range.displayRange}) — Prior year closing balances carried forward automatically.`)
    );
    setTimeout(() => setToastMessage(null), 4500);
  };

  const handleRefreshEmailVerification = async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    setIsCheckingVerification(true);
    try {
      await current.reload();
      await current.getIdToken(true);
      const verifiedNow = Boolean(auth.currentUser?.emailVerified);
      setFirebaseUser(auth.currentUser);
      setIsEmailVerified(verifiedNow);
      if (verifiedNow && sessionUser && !isFirestoreQuotaPaused()) {
        try {
          const userDocRef = doc(db, 'users', current.uid);
          const userSnap = await getDoc(userDocRef);
          if (!userSnap.exists()) {
            await setDoc(userDocRef, {
              id: current.uid,
              name: (sessionUser.name || current.displayName || 'Admin User').slice(0, 120),
              role: sessionUser.role || 'ADMIN',
              email: (current.email || sessionUser.email || '').slice(0, 200),
              companyId: `cmp_${current.uid}`,
              pin: String(sessionUser.pin || '').slice(0, 10),
            });
          }
        } catch (profileErr) {
          if (isFirestoreQuotaError(profileErr)) {
            void pauseFirestoreForQuota();
          }
          // Ignore optional user doc sync error; main company sync effect will run now
        }
        setToastMessage(
          isHindi
            ? '✅ ईमेल सत्यापित हो गया! क्लाउड लाइव सिंक अब सक्रिय है।'
            : '✅ Email verified! Cloud Live Sync is now enabled.'
        );
        setTimeout(() => setToastMessage(null), 4500);
      } else {
        showErrorToast(
          isHindi
            ? 'ईमेल अभी तक सत्यापित नहीं हुआ है। कृपया इनबॉक्स/स्पैम में दिए सत्यापन लिंक पर क्लिक करें।'
            : 'Email is not verified yet. Please click the verification link sent to your inbox or spam folder.'
        );
      }
      return verifiedNow;
    } finally {
      setIsCheckingVerification(false);
    }
  };

  const handleResendVerificationEmail = async () => {
    const current = auth.currentUser;
    if (!current) return;
    try {
      await sendEmailVerification(current);
      setToastMessage(
        isHindi
          ? `📩 सत्यापन ईमेल "${current.email}" पर भेज दिया गया है।`
          : `📩 Verification email sent to "${current.email}".`
      );
      setTimeout(() => setToastMessage(null), 4500);
    } catch (err: any) {
      showErrorToast(
        sanitizeUserErrorMessage(
          err,
          isHindi ? 'सत्यापन ईमेल भेजने में समस्या आई।' : 'Failed to send verification email.'
        )
      );
    }
  };

  // Multi-System Real-Time Cloud Synchronization (Secure Multi-Tenant Sync)
  useEffect(() => {
    if (isCaAuditorMode || !sessionUser || !firebaseUser || sessionUser.id !== firebaseUser.uid) {
      return;
    }

    if (storageMode === 'local' || !isEmailVerified || auth.currentUser?.uid !== firebaseUser.uid) {
      setCloudSyncStatus('local');
      return;
    }

    const tenantCompanyId = `cmp_${firebaseUser.uid}`;
    let cancelled = false;
    let unsub: (() => void) | null = null;
    const companyDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const companyLastContentHashes = new Map<string, string>();

    const clearAllDebounceTimers = () => {
      companyDebounceTimers.forEach((t) => clearTimeout(t));
      companyDebounceTimers.clear();
    };

    if (firestoreQuotaPaused || isFirestoreQuotaPaused()) {
      setCloudSyncStatus('error');
    } else {
      setCloudSyncStatus('syncing');
    }

    const handleQuotaExceeded = () => {
      clearAllDebounceTimers();
      setCloudSyncStatus('error');
      showErrorToast(
        isHindi
          ? '⚠️ क्लाउड डेटाबेस (HisabVeda Secure Cloud) की दैनिक मुफ्त सीमा पूरी हो गई है। आपका डेटा सुरक्षित रूप से लोकल डिवाइस पर सेव हो रहा है — कोटा कल रीसेट होगा।'
          : '⚠️ Daily HisabVeda Secure Cloud sync quota reached. Your accounting data continues saving safely on this device and quota resets tomorrow.'
      );
    };

    const handleLocalDataSaved = (e: any) => {
      if (getStorageMode(firebaseUser.uid) === 'local' || firestoreQuotaPaused || isFirestoreQuotaPaused()) return;
      const savedDetail: AppData | undefined = e?.detail;
      if (!savedDetail) return;
      // Scope debounce timer & content hash by company.id so switching companies never drops the outgoing company's push
      const targetKey = String(savedDetail.company?.id || tenantCompanyId).trim() || tenantCompanyId;
      const contentHash = computeAppDataContentHash(savedDetail, targetKey);
      if (contentHash && companyLastContentHashes.get(targetKey) === contentHash) {
        return;
      }
      const existingTimer = companyDebounceTimers.get(targetKey);
      if (existingTimer) clearTimeout(existingTimer);
      const timer = setTimeout(async () => {
        companyDebounceTimers.delete(targetKey);
        if (firestoreQuotaPaused || isFirestoreQuotaPaused()) return;
        const latestHash = computeAppDataContentHash(savedDetail, targetKey);
        if (latestHash && companyLastContentHashes.get(targetKey) === latestHash) {
          return;
        }
        const ok = await pushAppDataToCloud(savedDetail);
        if (ok) {
          if (latestHash) {
            companyLastContentHashes.set(targetKey, latestHash);
          }
          setLastSyncTime(new Date().toLocaleTimeString());
          setCloudSyncStatus('connected');
        } else if (firestoreQuotaPaused || isFirestoreQuotaPaused()) {
          setCloudSyncStatus('error');
        }
      }, 3000);
      companyDebounceTimers.set(targetKey, timer);
    };

    window.addEventListener('sna_cloud_quota_exceeded', handleQuotaExceeded);

    (async () => {
      // Pull cloud snapshot first so fresh device logins never overwrite cloud data with defaults,
      // while preserving the user's currently active isolated company ID.
      const preferredActiveId = activeCompanyIdRef.current || tenantCompanyId;
      const remoteData = await pullLatestFromCloud(preferredActiveId);
      if (cancelled) return;

      if (remoteData) {
        const mergedRemote = mergeStandardChartOfAccounts(remoteData);
        const enrichedRemote: AppData = {
          ...mergedRemote,
          license: resolveAuthoritativeLicense(mergedRemote.license),
        };
        if (enrichedRemote.company?.id) {
          activeCompanyIdRef.current = enrichedRemote.company.id;
          setActiveCompanyId(enrichedRemote.company.id, firebaseUser.uid);
          const remoteHash = computeAppDataContentHash(enrichedRemote, enrichedRemote.company.id);
          if (remoteHash) {
            companyLastContentHashes.set(enrichedRemote.company.id, remoteHash);
          }
        }
        saveAppData(enrichedRemote, firebaseUser.uid, { suppressCloudEvent: true });
        setData(enrichedRemote);
      } else {
        // Hydrate local workspace on mount WITHOUT automatically pushing full state to Firestore
        const localWorkspace = loadAppData(firebaseUser.uid, firebaseUser.email);
        const hydratedLocalData: AppData = {
          ...localWorkspace,
          company: {
            ...localWorkspace.company,
            id: localWorkspace.company?.id || tenantCompanyId,
          },
          license: resolveAuthoritativeLicense(localWorkspace.license),
        };
        if (hydratedLocalData.company?.id) {
          activeCompanyIdRef.current = hydratedLocalData.company.id;
          setActiveCompanyId(hydratedLocalData.company.id, firebaseUser.uid);
          const localHash = computeAppDataContentHash(hydratedLocalData, hydratedLocalData.company.id);
          if (localHash) {
            companyLastContentHashes.set(hydratedLocalData.company.id, localHash);
          }
        }
        saveAppData(hydratedLocalData, firebaseUser.uid, { suppressCloudEvent: true });
        setData(hydratedLocalData);
      }

      if (cancelled) return;

      unsub = subscribeToCloudSync(
        tenantCompanyId,
        (incomingRemote) => {
          const currentActiveId = activeCompanyIdRef.current;
          const incomingId = incomingRemote.company?.id || '';
          // Guard against remote updates from a different company replacing the active company's workspace
          if (currentActiveId && incomingId && incomingId !== currentActiveId) {
            setData((prev) => ({
              ...prev,
              companiesList: incomingRemote.companiesList || prev.companiesList,
              companiesStores: {
                ...(prev.companiesStores || {}),
                ...(incomingRemote.companiesStores || {}),
              },
              license: resolveAuthoritativeLicense(incomingRemote.license || prev.license),
            }));
            setLastSyncTime(new Date().toLocaleTimeString());
            return;
          }
          const mergedIncoming = mergeStandardChartOfAccounts(incomingRemote);
          const nextIncoming: AppData = {
            ...mergedIncoming,
            license: resolveAuthoritativeLicense(mergedIncoming.license),
          };
          const incomingKey = String(nextIncoming.company?.id || tenantCompanyId).trim() || tenantCompanyId;
          const incomingHash = computeAppDataContentHash(nextIncoming, incomingKey);
          if (incomingHash) {
            companyLastContentHashes.set(incomingKey, incomingHash);
          }
          setData(nextIncoming);
          setLastSyncTime(new Date().toLocaleTimeString());
        },
        (status, time) => {
          setCloudSyncStatus(status);
          if (time) setLastSyncTime(time);
        }
      );

      window.addEventListener('sna_data_saved', handleLocalDataSaved);
    })();

    return () => {
      cancelled = true;
      if (unsub) unsub();
      clearAllDebounceTimers();
      window.removeEventListener('sna_data_saved', handleLocalDataSaved);
      window.removeEventListener('sna_cloud_quota_exceeded', handleQuotaExceeded);
    };
  }, [isCaAuditorMode, sessionUser?.id, firebaseUser?.uid, storageMode, isEmailVerified]);

  // Broadcast read-only Live Snapshot to local Express server for Wi-Fi / LAN Multi-PC & Mobile viewing
  useEffect(() => {
    if (isCaAuditorMode || !sessionUser || !firebaseUser || isLanClientView || typeof fetch !== 'function') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        if (!lanPairCodeRef.current) {
          const infoRes = await fetch('/api/lan/info', { cache: 'no-store' });
          if (!infoRes.ok || cancelled) return;
          const infoJson = await infoRes.json();
          if (infoJson?.pairCode) {
            lanPairCodeRef.current = String(infoJson.pairCode).trim().toUpperCase();
          }
        }
        if (!lanPairCodeRef.current || cancelled) return;
        const snapshot = buildLanLiveSnapshot(fyData, activeFyRange.label);
        await fetch('/api/lan/snapshot', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-lan-code': lanPairCodeRef.current,
          },
          body: JSON.stringify({ code: lanPairCodeRef.current, snapshot }),
        });
      } catch {
        // Ignore network errors when running purely static / offline
      }
    }, 900);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isCaAuditorMode, fyData, activeFyRange.label, sessionUser?.id, firebaseUser?.uid, isLanClientView]);


  const executeAppShortcut = (def: AppShortcutDef) => {
    if (def.actionType === 'NAV' && def.tabTarget) {
      navigateToTab(def.tabTarget);
      return;
    }
    if (def.actionType === 'MODAL') {
      if (def.modalTarget === 'shortcuts') {
        setShowShortcutsModal((prev) => !prev);
      } else if (def.modalTarget === 'configure') {
        if (!requirePermission(rbac.canEditCompanySettings, 'सिस्टम कॉन्फ़िगरेशन बदलना', 'open F12 configuration settings')) return;
        setConfigureSection('general');
        setShowConfigureModal((prev) => !prev);
      } else if (def.modalTarget === 'invoice') {
        if (!requirePermission(rbac.canCreateEditTransactions, 'नया इनवॉइस बनाना', 'create sales invoices')) return;
        setEditingInvoice(null);
        setShowInvoiceModal(true);
      } else if (def.modalTarget === 'payment') {
        if (!requirePermission(rbac.canCreateEditVouchers, 'नया पेमेंट वाउचर बनाना', 'create Payment voucher')) return;
        setEditingVoucher(null);
        setShowPaymentModal(true);
      } else if (def.modalTarget === 'receipt') {
        if (!requirePermission(rbac.canCreateEditVouchers, 'नया रसीद वाउचर बनाना', 'create Receipt voucher')) return;
        setEditingVoucher(null);
        setShowReceiptModal(true);
      } else if (def.modalTarget === 'journal') {
        if (!requirePermission(rbac.canCreateEditVouchers, 'नया जर्नल वाउचर बनाना', 'create Journal voucher')) return;
        setEditingVoucher(null);
        setShowJournalModal(true);
      } else if (def.modalTarget === 'contra') {
        if (!requirePermission(rbac.canCreateEditVouchers, 'नया कॉन्ट्रा वाउचर बनाना', 'create Contra voucher')) return;
        setEditingVoucher(null);
        setShowContraModal(true);
      } else if (def.modalTarget === 'note') {
        if (!requirePermission(rbac.canCreateEditVouchers, 'नया डेबिट/क्रेडिट नोट बनाना', 'create Debit/Credit Note')) return;
        setEditingDebitCreditNote(null);
        setPrefillNoteInvoice(null);
        setPrefillNotePurchaseBill(null);
        setDebitCreditNoteDefaultType('DEBIT_NOTE');
        setShowDebitCreditNoteModal(true);
      }
      return;
    }
    if (def.actionType === 'EVENT' && def.eventName) {
      window.dispatchEvent(new CustomEvent(def.eventName));
    }
  };

  const executeAppShortcutRef = useRef(executeAppShortcut);
  executeAppShortcutRef.current = executeAppShortcut;

  const isSessionReadyForShortcutsRef = useRef(false);
  isSessionReadyForShortcutsRef.current = Boolean(
    (sessionUser || isCaAuditorMode) && isUnlocked && (!isDesktopRuntime || isDesktopOperatorUnlocked)
  );

  const closeTopModalRef = useRef<() => boolean>(() => false);
  closeTopModalRef.current = () => {
    if (showResetModal) { setShowResetModal(false); return true; }
    if (showAdminLicenseGenModal) { setShowAdminLicenseGenModal(false); return true; }
    if (showCaAuditorFileModal) { setShowCaAuditorFileModal(false); return true; }
    if (showShortcutsModal) { setShowShortcutsModal(false); return true; }
    if (showUserManualModal) { setShowUserManualModal(false); return true; }
    if (showQuickIndustryDemoModal) { setShowQuickIndustryDemoModal(false); return true; }
    if (showSwitchDemoModal) { setShowSwitchDemoModal(false); return true; }
    if (showConfigureModal) { setShowConfigureModal(false); return true; }
    if (printInvoice) { setPrintInvoice(null); return true; }
    if (printingDebitCreditNote) { setPrintingDebitCreditNote(null); return true; }
    if (editingPurchaseBill) { setEditingPurchaseBill(null); return true; }
    if (showInvoiceModal) { setShowInvoiceModal(false); setEditingInvoice(null); return true; }
    if (showJournalModal) { setShowJournalModal(false); setEditingVoucher(null); return true; }
    if (showPaymentModal) { setShowPaymentModal(false); setEditingVoucher(null); return true; }
    if (showReceiptModal) { setShowReceiptModal(false); setEditingVoucher(null); return true; }
    if (showContraModal) { setShowContraModal(false); setEditingVoucher(null); return true; }
    if (showDebitCreditNoteModal) {
      setShowDebitCreditNoteModal(false);
      setEditingDebitCreditNote(null);
      setPrefillNoteInvoice(null);
      setPrefillNotePurchaseBill(null);
      return true;
    }
    if (showEWayBillModal) { setShowEWayBillModal(false); setEWayBillInvoiceIds([]); return true; }
    if (showMasterPinModal) { setShowMasterPinModal(false); return true; }
    if (showUserModal) { setShowUserModal(false); return true; }
    if (showCompanyModal) { setShowCompanyModal(false); return true; }
    if (showSecurityModal) { setShowSecurityModal(false); return true; }
    if (showLicenseModal && !isLicenseHardLocked && !needsFirstTimeTrialOnboarding) { setShowLicenseModal(false); return true; }
    if (showCloudSyncModal) { setShowCloudSyncModal(false); return true; }
    if (showMobileModal) { setShowMobileModal(false); return true; }
    if (showFeedbackModal) { setShowFeedbackModal(false); return true; }
    if (showSoftwareUpdateModal) { setShowSoftwareUpdateModal(false); return true; }
    return false;
  };

  // Global Universal ERP Keyboard Shortcuts (Navigation, Vouchers, Reports, Config & Escape)
  useEffect(() => {
    const altNavKeyMap: Record<string, string> = {
      d: 'nav_dashboard',
      r: 'nav_pos',
      s: 'nav_invoices',
      p: 'nav_purchases',
      v: 'nav_vouchers',
      i: 'nav_items',
      c: 'nav_parties',
      l: 'nav_ledger',
      b: 'nav_banking',
      g: 'nav_tax',
      f: 'nav_statements',
      m: 'nav_mis',
      a: 'nav_ca_audit',
      y: 'nav_payroll',
      u: 'nav_budget',
      h: 'nav_audit',
      x: 'nav_utilities',
      o: 'nav_settings',
      n: 'vch_note',
      k: 'sys_shortcuts'
    };

    const functionKeyMap: Record<string, string> = {
      F2: 'rep_period',
      F4: 'vch_contra',
      F5: 'vch_payment',
      F6: 'vch_receipt',
      F7: 'vch_journal',
      F8: 'vch_sales',
      F9: 'vch_purchase',
      F12: 'sys_configure'
    };

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (!isSessionReadyForShortcutsRef.current) return;

      if (e.key === 'Escape') {
        if (closeTopModalRef.current()) {
          e.preventDefault();
        } else {
          window.dispatchEvent(new CustomEvent('hisabveda:escape'));
        }
        return;
      }

      if (!e.altKey && !e.ctrlKey && !e.metaKey && functionKeyMap[e.key]) {
        e.preventDefault();
        const def = APP_SHORTCUT_DEFINITIONS.find((d) => d.id === functionKeyMap[e.key]);
        if (def) executeAppShortcutRef.current(def);
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === 'F1') {
          return;
        }
        if (/^[1-8]$/.test(e.key)) {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('hisabveda:subtab', { detail: { index: Number(e.key) } }));
          return;
        }
        const keyLower = e.key.toLowerCase();
        if (keyLower === 'f' && (activeTabForReloadRecovery === 'statements' || activeTabForReloadRecovery === 'mis-reports')) {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('hisabveda:toggle-fullscreen'));
          return;
        }
        const extraAltTabMap: Record<string, 'restaurant-pos' | 'manufacturing' | 'society'> = {
          j: 'restaurant-pos',
          e: 'manufacturing',
          w: 'society'
        };
        if (extraAltTabMap[keyLower]) {
          e.preventDefault();
          const targetTab = extraAltTabMap[keyLower];
          executeAppShortcutRef.current({
            id: `nav_extra_${keyLower}`,
            keys: `Alt+${keyLower.toUpperCase()}`,
            category: 'NAVIGATION',
            labelEn: targetTab,
            labelHi: targetTab,
            descEn: '',
            descHi: '',
            actionType: 'NAV',
            tabTarget: targetTab
          });
          return;
        }
        const shortcutId = altNavKeyMap[keyLower];
        if (shortcutId) {
          e.preventDefault();
          const def = APP_SHORTCUT_DEFINITIONS.find((d) => d.id === shortcutId);
          if (def) executeAppShortcutRef.current(def);
          return;
        }
      }

      if (e.key === '?' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        if (isEditableEventTarget(e.target)) return;
        e.preventDefault();
        const def = APP_SHORTCUT_DEFINITIONS.find((d) => d.id === 'sys_shortcuts');
        if (def) executeAppShortcutRef.current(def);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Super Admin & RBAC Verification (Strict Whitelist + Verified Email/Phone Auth)
  const isSuperAdmin = isSuperAdminIdentity({
    email: firebaseUser?.email || sessionUser?.email,
    phone: firebaseUser?.phoneNumber || sessionUser?.phone,
  });
  const isOwner = isSuperAdmin;

  // Silently redirect unauthorized admin route requests
  useEffect(() => {
    if (typeof window === 'undefined' || isDesktopRuntime) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const hashRoute = window.location.hash.startsWith('#/')
        ? window.location.hash.slice(1).split('?')[0].replace(/\/+$/, '').toLowerCase()
        : '';
      const normalizedPath = hashRoute || window.location.pathname.replace(/\/+$/, '').toLowerCase();
      const isAdminRequested = params.get('admin') === 'license' || normalizedPath.startsWith('/admin');
      if (isAdminRequested && !isSuperAdmin) {
        if (window.history?.replaceState) {
          window.history.replaceState({ route: '/app' }, '', '/app');
        }
        setShowAdminLicenseGenModal(false);
      }
    } catch {
      // ignore
    }
  }, [isSuperAdmin, isDesktopRuntime]);

  // Real-time Kill Switch listener
  useEffect(() => {
    if (isSuperAdmin || !isAuthenticated || !data.license?.isLicensed || !data.license?.licenseSerial) {
      return;
    }
    const currentHwid = getOrGenerateMachineId().trim().toUpperCase();
    const unsubKill = subscribeToLicenseKillSwitch(
      data.license.licenseSerial,
      currentHwid,
      (reason, minVer) => {
        clearLocalLicenseCachesForKillSwitch(data.license, {
          machineId: currentHwid,
          minVersion: minVer,
          reason,
        });
        setData((prev) => ({
          ...prev,
          license: {
            ...(prev.license || createFreshAppData().license),
            isLicensed: false,
            licenseType: 'REVOKED',
            licenseVersion: minVer,
            lastResetReason: reason,
          },
        }));
        showErrorToast(`🚨 ${reason}`);
        setShowLicenseModal(true);
      }
    );
    return () => {
      unsubKill();
    };
  }, [isSuperAdmin, isAuthenticated, data.license?.licenseSerial]);

  const isWebBrowserAdminGeneratorEnabled =
    isSuperAdmin &&
    !IS_DESKTOP_COMPILED_BUILD &&
    !isDesktopRuntime &&
    !(typeof window !== 'undefined' && Boolean((window as any).electronAPI));

  useEffect(() => {
    if (!isWebBrowserAdminGeneratorEnabled || !AdminLicenseGeneratorModal) return;
    const handleAdminShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setShowAdminLicenseGenModal((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleAdminShortcut);
    return () => window.removeEventListener('keydown', handleAdminShortcut);
  }, [isWebBrowserAdminGeneratorEnabled]);

  // e-Way Bill Modal Handlers
  const handleOpenEWayBillModal = (ids?: string[]) => {
    if (!requirePermission(rbac.canCreateEditTransactions, 'ई-वे बिल जनरेट करना', 'generate e-Way Bills')) return;
    if (!editionEntitlements.allowEWayBill) {
      showErrorToast(
        isHindi
          ? 'ई-वे बिल जनरेशन के लिए Business Pro Edition या CA & Enterprise Suite आवश्यक है।'
          : 'E-Way Bill generation requires Business Pro Edition or CA & Enterprise Suite.'
      );
      setShowLicenseModal(true);
      return;
    }
    setEWayBillInvoiceIds(ids || []);
    setShowEWayBillModal(true);
  };

  const handleUpdateInvoiceEwbNumber = (invId: string, ewbNo: string, ewbDate: string) => {
    if (!requirePermission(rbac.canCreateEditTransactions, 'ई-वे बिल अपडेट करना', 'update e-Way Bill number')) return;
    setData(prev => {
      const oldInv = prev.invoices.find(inv => inv.id === invId);
      const updatedInvoices = prev.invoices.map(inv => {
        if (inv.id === invId) {
          return {
            ...inv,
            ewayBillNumber: ewbNo,
            ewayBillDate: ewbDate
          };
        }
        return inv;
      });
      const nextInv = updatedInvoices.find(inv => inv.id === invId);
      const updatedData = logAuditAction(
        { ...prev, invoices: updatedInvoices },
        'e-Way Bill Generated',
        `Assigned e-Way Bill No. ${ewbNo} dated ${ewbDate} to Sales Invoice ${oldInv?.invoiceNumber || invId}`,
        activeUser?.name || effectiveRole || 'Admin',
        oldInv && nextInv
          ? {
              entityType: 'SALES_INVOICE',
              entityId: nextInv.id,
              entityNumber: nextInv.invoiceNumber,
              previousData: oldInv,
              updatedData: nextInv,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });

    const msg = isHindi
      ? `✅ ई-वे बिल #${ewbNo} इनवॉइस में सफलतापूर्वक दर्ज कर दिया गया!`
      : `✅ e-Way Bill #${ewbNo} successfully linked to invoice!`;
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Master PIN & Security Password Update Handler
  const handleUpdateSecurityPinAndPass = (newPin: string, pinRequired: boolean, newAdminPass?: string) => {
    if (!requirePermission(rbac.canManageUsersAndPin, 'मास्टर पिन / पासवर्ड बदलना', 'update Master PIN or security password')) return;
    const cleanPin = (newPin || '').trim();
    const updatedUsers = (data.userProfiles && data.userProfiles.length > 0 ? data.userProfiles : registeredUsers).map(u => {
      if (u.role === 'ADMIN' || u.id === 'usr_admin') {
        return {
          ...u,
          pin: cleanPin,
          ...(newAdminPass ? { password: newAdminPass } : {})
        };
      }
      return u;
    });

    const updatedData: AppData = logAuditAction(
      {
        ...data,
        securityPin: cleanPin || null,
        pinRequired: Boolean(cleanPin) && pinRequired,
        userProfiles: updatedUsers
      },
      'Master PIN & Security Updated',
      `Master PIN configuration updated (${cleanPin && pinRequired ? 'Protection Enabled' : 'Protection Disabled'})`
    );

    setData(updatedData);
    setRegisteredUsers(updatedUsers);
    saveAppData(updatedData);

    const msg = isHindi 
      ? '✅ मास्टर पिन और सुरक्षा सेटिंग्स सफलतापूर्वक सहेजी गईं!' 
      : '✅ Master Security PIN and settings updated successfully!';
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const trialStatus = useMemo(
    () => getTrialStatus(data.license, data, Date.now(), { isSuperAdmin }),
    [data.license, data, isSuperAdmin]
  );
  const editionEntitlements = useMemo(() => {
    const base = getEditionEntitlements(data.license, data, Date.now(), { isHindi, isSuperAdmin });
    if (isCaAuditorMode) {
      return {
        ...base,
        allowPayroll: true,
        allowEWayBill: true,
        allowTdsAndGstr2b: true,
        allowMultiCompany: false,
        allowMultiCounterSync: false,
        allowMultiDeviceLiveSync: false,
        allowAiScanner: false,
        badgeText: isHindi ? 'CA ऑडिटर (रीड-ओनली)' : 'CA Auditor (Read-Only)',
      };
    }
    return base;
  }, [isCaAuditorMode, isSuperAdmin, data.license, data.vouchers?.length, data.invoices?.length, data.purchaseInvoices?.length, isHindi]);
  const isLicenseHardLocked = isCaAuditorMode
    ? false
    : Boolean(
        trialStatus.deviceLimitExceeded ||
        (!trialStatus.isLicensed && (
          trialStatus.isTrialExpired ||
          trialStatus.clockTampered ||
          trialStatus.machineMismatch ||
          trialStatus.vaultTampered ||
          trialStatus.lockReason === 'LICENSE_REVOKED' ||
          trialStatus.lockReason === 'LICENSE_EXPIRED'
        ))
      );
  const isCompanyMobileVerified = Boolean(
    data.company?.mobileOtpVerified && isValidIndianMobile(data.company?.verifiedMobile || '')
  );
  const needsMobileOtpVerification =
    !mobileVerifiedRecord &&
    !isCompanyMobileVerified &&
    !isCaAuditorMode &&
    !isDemoShareMode &&
    !isOwner &&
    !isSoftwareOwner;

  // First-launch 7-day trial automatically begins unlocked so mobile/web/desktop users never hit a blocking license screen on startup.
  const needsFirstTimeTrialOnboarding = false;

  const refreshCustomerAlertState = () => {
    void purgeExpiredTempScans().then(() => {
      syncScanExpiringNotifications(getTempScansExpiringWithinWindow());
      syncAmcExpiryNotifications({
        amcExpiresAt: editionEntitlements.amcExpiresAt,
        planTier: editionEntitlements.planTier,
        isCommercialActive: editionEntitlements.isCommercialActive,
      });
      setCustomerNotifications(listCustomerNotifications());
    });
  };

  const handleManualMobileDailySync = async (): Promise<{ ok: boolean; message: string }> => {
    if (!editionEntitlements.allowMobileSync) {
      return {
        ok: false,
        message: isHindi
          ? 'वैकल्पिक वार्षिक AMC नवीनीकरण आवश्यक है (डेस्कटॉप बिलिंग 100% चालू है)।'
          : 'Optional Annual AMC Renewal is required for Mobile Sync (Desktop Offline Billing stays active).',
      };
    }

    const quota = canManualSyncNow();
    if (!quota.allowed) {
      return {
        ok: false,
        message: isHindi
          ? `प्रति घंटे अधिकतम 4 मैन्युअल सिंक की सीमा पूरी हुई। कृपया ${quota.retryAfterMinutes} मिनट बाद प्रयास करें।`
          : `Hourly limit reached (max 4 manual syncs/hour). Try again in ${quota.retryAfterMinutes} minute(s).`,
      };
    }

    const nowMs = Date.now();
    const companyId = firebaseUser?.uid ? `cmp_${firebaseUser.uid}` : (data.company?.id || 'default');
    const summary = buildDailySummaryPayload(fyData, {
      companyId,
      fyLabel: activeFyRange.label,
      deviceId: getOrGenerateMachineId(),
      slot: 'MANUAL',
      nowMs,
    });

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (!isOnline || storageMode === 'local' || !firebaseUser || !isCloudAuthVerifiedUser(firebaseUser) || isFirestoreQuotaPaused()) {
      recordManualSyncAttempt(nowMs);
      setLastMobileSyncedAtMs(nowMs);
      return {
        ok: false,
        message: isHindi
          ? 'सारांश लोकल कैश में सेव हुआ। क्लाउड पर भेजने के लिए इंटरनेट व सत्यापित क्लाउड लॉगिन सक्रिय करें।'
          : 'Summary cached locally. Connect online with Cloud Sync enabled to push to mobile view.',
      };
    }

    recordManualSyncAttempt(nowMs);
    const ok = await pushMobileDailySummaryToCloud(companyId, summary);
    if (ok) {
      setLastMobileSyncedAtMs(nowMs);
      recordDailySyncNotification({ status: 'SYNCED', slot: 'MANUAL', atMs: nowMs });
      setCustomerNotifications(listCustomerNotifications());
      return {
        ok: true,
        message: isHindi
          ? `✅ मोबाइल सारांश सफलतापूर्वक सिंक हो गया (${formatSyncTimestamp(nowMs)})`
          : `✅ Daily summary synced to mobile view (${formatSyncTimestamp(nowMs)})`,
      };
    }

    return {
      ok: false,
      message: isHindi ? '⚠️ क्लाउड सिंक अस्थायी रूप से अनुपलब्ध है।' : '⚠️ Cloud summary sync temporarily unavailable.',
    };
  };

  // 60-second lightweight background check: 5-Time Daily Mobile Sync, 24h Temp Scan purge/2h alert, & AMC reminders
  const latestSyncInputsRef = useRef({
    isAuthenticated,
    isCaAuditorMode,
    isLanClientView,
    isCloudClientView,
    fyData,
    companyId: data.company?.id || '',
    companyConfigured: Boolean(data.company?.isConfigured),
    fyLabel: activeFyRange.label,
    allowMobileSync: editionEntitlements.allowMobileSync,
    amcExpiresAt: editionEntitlements.amcExpiresAt,
    planTier: editionEntitlements.planTier,
    isCommercialActive: editionEntitlements.isCommercialActive,
    storageMode,
    firebaseUser,
  });
  latestSyncInputsRef.current = {
    isAuthenticated,
    isCaAuditorMode,
    isLanClientView,
    isCloudClientView,
    fyData,
    companyId: data.company?.id || '',
    companyConfigured: Boolean(data.company?.isConfigured),
    fyLabel: activeFyRange.label,
    allowMobileSync: editionEntitlements.allowMobileSync,
    amcExpiresAt: editionEntitlements.amcExpiresAt,
    planTier: editionEntitlements.planTier,
    isCommercialActive: editionEntitlements.isCommercialActive,
    storageMode,
    firebaseUser,
  };

  useEffect(() => {
    if (!isAuthenticated || isCaAuditorMode || isLanClientView || isCloudClientView) return;

    const runScheduledTick = async () => {
      const cur = latestSyncInputsRef.current;
      const nowDate = new Date();
      const nowMs = nowDate.getTime();

      // 1. Purge expired 24h temp PDFs + emit 2h warnings + emit AMC alerts
      await purgeExpiredTempScans(nowMs);
      syncScanExpiringNotifications(getTempScansExpiringWithinWindow(undefined, nowMs), nowMs);
      syncAmcExpiryNotifications({
        amcExpiresAt: cur.amcExpiresAt,
        planTier: cur.planTier,
        isCommercialActive: cur.isCommercialActive,
        nowMs,
      });

      // Automatic background Firestore writes are disabled to prevent quota loops;
      // local cache/expiry checks run safely while cloud sync triggers on explicit saves/manual sync only.
      setCustomerNotifications(listCustomerNotifications());
    };

    void runScheduledTick();
    const intervalId = window.setInterval(() => {
      void runScheduledTick();
    }, 60_000);

    return () => window.clearInterval(intervalId);
  }, [isAuthenticated, isCaAuditorMode, isLanClientView, isCloudClientView]);

  const requireActiveLicenseForEntry = (isExistingRecord = false): boolean => {
    if (trialStatus.vaultTampered) {
      showErrorToast(
        isHindi
          ? '🚨 सिक्योरिटी वॉल्ट या लाइसेंस सर्टिफिकेट सत्यापन विफल! कृपया वैध Ed25519 लाइसेंस सक्रिय करें।'
          : '🚨 Security vault or Ed25519 license certificate verification failed! Activate a valid license.'
      );
      setShowLicenseModal(true);
      return false;
    }
    if (trialStatus.clockTampered) {
      showErrorToast(
        isHindi
          ? '🚨 सिस्टम क्लॉक रिवर्सल पकड़ा गया! कृपया कंप्यूटर की सही तारीख/समय सेट करें।'
          : '🚨 System clock rollback detected! Restore your PC date & time to continue.'
      );
      setShowLicenseModal(true);
      return false;
    }
    if (trialStatus.lockReason === 'LICENSE_REVOKED') {
      showErrorToast(
        isHindi
          ? '🚨 आपका लाइसेंस एडमिन द्वारा रद्द कर दिया गया है। नया वैध लाइसेंस दर्ज करें।'
          : '🚨 Your license certificate was revoked by the administrator.'
      );
      setShowLicenseModal(true);
      return false;
    }
    if (trialStatus.machineMismatch) {
      showErrorToast(
        isHindi
          ? '🚨 लाइसेंस किसी अन्य PC (Machine ID) का है। इस कंप्यूटर की वैध कुंजी दर्ज करें।'
          : '🚨 Machine ID mismatch! Activate a license key bound to this PC.'
      );
      setShowLicenseModal(true);
      return false;
    }
    if (trialStatus.deviceLimitExceeded) {
      showErrorToast(
        isHindi
          ? `🚨 डिवाइस सीमा पार (${trialStatus.activeDeviceCount}/${trialStatus.maxDevices}): कृपया 3 या 5 डिवाइस लाइसेंस प्लान में अपग्रेड करें।`
          : `🚨 Device Limit Exceeded (${trialStatus.activeDeviceCount}/${trialStatus.maxDevices} devices). Upgrade to a 3 or 5 Device plan.`
      );
      setShowLicenseModal(true);
      return false;
    }
    if (!isExistingRecord && trialStatus.isTrialExpired && isCustomerView) {
      showErrorToast(
        trialStatus.lockReason === 'TRIAL_VOUCHERS_EXCEEDED'
          ? (isHindi
              ? `🔴 ट्रायल के 50 वाउचर पूरे हो चुके हैं (${trialStatus.vouchersUsed}/50)। नया बिल बनाने के लिए लाइसेंस एक्टिवेट करें।`
              : `🔴 50-Voucher Trial Limit Reached (${trialStatus.vouchersUsed}/50). Activate License to add more entries.`)
          : (isHindi
              ? '🔴 7-दिवसीय ट्रायल समाप्त हो चुका है। नया बिल/वाउचर बनाने के लिए लाइसेंस एक्टिवेट करें।'
              : '🔴 7-Day Free Trial Expired. Activate your License Key to create new entries.')
      );
      setShowLicenseModal(true);
      return false;
    }
    return true;
  };

  const applyCaWorkspaceSelection = (
    workspaces: CaLoadedWorkspace[],
    targetId: string,
    auditorOverride?: VerifiedCaAuditorProfile | null
  ) => {
    const chosen = workspaces.find((ws) => ws.id === targetId) || workspaces[0];
    if (!chosen) return;
    const activeAuditor = auditorOverride !== undefined ? auditorOverride : verifiedCaAuditor;
    const auditorDisplayName = activeAuditor
      ? `Auditor: ${activeAuditor.auditorName} (${activeAuditor.firmName})`
      : 'CA / Auditor (Read-Only)';
    const auditorLogEntry = activeAuditor
      ? {
          id: `aud_sess_${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'CA_AUDITOR_SESSION_START',
          details: `Verified Auditor: ${activeAuditor.auditorName} • ${activeAuditor.firmName}${activeAuditor.icaiNo ? ` • ICAI: ${activeAuditor.icaiNo}` : ''} • +91 ${activeAuditor.mobile} • ${activeAuditor.email} • Client: ${activeAuditor.clientName} • Source: CA_AUDITOR_VIEWER`,
          user: auditorDisplayName,
        }
      : null;
    const dataWithAuditorLog = auditorLogEntry
      ? {
          ...chosen.data,
          auditLogs: [auditorLogEntry, ...(chosen.data.auditLogs || [])],
        }
      : chosen.data;

    setStorageReadOnlyMode(true);
    setCaSelectedWorkspaceId(chosen.id);
    setData(dataWithAuditorLog);
    setActiveUser({
      id: activeAuditor?.id || 'usr_ca_auditor',
      name: auditorDisplayName,
      role: 'AUDITOR',
      email: activeAuditor?.email || chosen.data.company?.email || '',
      pin: '',
      permissions: ['read'],
    });
    setIsUnlocked(true);
    setSelectedLedgerAccountId(null);
    const availableFYs = getAvailableFinancialYears(dataWithAuditorLog);
    const preferredFY =
      availableFYs.find((fy) => !fy.isAllYears && fy.count > 0) ||
      availableFYs.find((fy) => fy.isCurrent) ||
      availableFYs[0];
    if (preferredFY?.fyStart) {
      setSelectedFYStart(preferredFY.fyStart);
    }
  };

  const handleLoadCaClientWorkspaces = (payload: {
    fileName: string;
    formatLabel: string;
    workspaces: CaLoadedWorkspace[];
    selectedWorkspaceId: string;
    auditor: VerifiedCaAuditorProfile;
  }) => {
    setStorageReadOnlyMode(true);
    setVerifiedCaAuditor(payload.auditor);
    setCaLoadedFileName(payload.fileName);
    setCaWorkspaces(payload.workspaces);
    setIsCaAuditorMode(true);
    setShowCaAuditorFileModal(false);
    setShowLicenseModal(false);
    setShowInvoiceModal(false);
    setEditingInvoice(null);
    setEditingPurchaseBill(null);
    setShowJournalModal(false);
    setShowPaymentModal(false);
    setShowReceiptModal(false);
    setShowContraModal(false);
    setEditingVoucher(null);
    setShowDebitCreditNoteModal(false);
    setShowSecurityModal(false);
    setShowMasterPinModal(false);
    setShowUserModal(false);
    setShowCompanyModal(false);
    setShowConfigureModal(false);
    setActiveTab('dashboard');
    applyCaWorkspaceSelection(payload.workspaces, payload.selectedWorkspaceId, payload.auditor);

    const chosen =
      payload.workspaces.find((ws) => ws.id === payload.selectedWorkspaceId) || payload.workspaces[0];
    setToastMessage(
      isHindi
        ? `👁️ सत्यापित CA ऑडिटर मोड सक्रिय (${payload.auditor.auditorName}): "${chosen?.companyName || payload.fileName}" सुरक्षित रूप से लोड हो गया है।`
        : `👁️ Verified CA Auditor (${payload.auditor.auditorName} • ${payload.auditor.firmName}) loaded "${chosen?.companyName || payload.fileName}" read-only.`
    );
    setTimeout(() => setToastMessage(null), 5000);
  };

  const handleExitCaAuditorMode = () => {
    setIsCaAuditorMode(false);
    setStorageReadOnlyMode(false);
    setShowCaAuditorFileModal(false);
    setCaLoadedFileName('');
    setCaWorkspaces([]);
    setCaSelectedWorkspaceId('');
    setVerifiedCaAuditor(null);
    clearSavedVerifiedCaAuditor();
    setSelectedLedgerAccountId(null);
    setActiveTab('dashboard');
    setShowInvoiceModal(false);
    setEditingInvoice(null);
    setEditingPurchaseBill(null);
    setShowJournalModal(false);
    setShowPaymentModal(false);
    setShowReceiptModal(false);
    setShowContraModal(false);
    setEditingVoucher(null);
    setShowDebitCreditNoteModal(false);

    if (sessionUser?.id && firebaseUser) {
      setActiveStorageUserId(sessionUser.id);
      const userData = loadAppData(sessionUser.id, sessionUser.email || firebaseUser.email);
      setData(userData);
      setActiveUser(sessionUser);
      setIsUnlocked(!userData.pinRequired || !userData.securityPin);
    } else {
      setActiveStorageUserId(null);
      setData(createCleanMasterAppData(undefined, null));
      setIsUnlocked(true);
    }
  };

  // Handler: Refresh & Sync Data
  const handleRefreshData = () => {
    if (isCaAuditorMode) {
      if (caWorkspaces.length > 0) {
        applyCaWorkspaceSelection(caWorkspaces, caSelectedWorkspaceId || caWorkspaces[0].id);
      }
      setToastMessage(
        isHindi
          ? '👁️ रीड-ओनली क्लाइंट व्यू ताज़ा कर दिया गया (डिस्क पर कोई परिवर्तन नहीं)।'
          : '👁️ Refreshed client Read-Only view safely in memory.'
      );
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }
    const latestData = loadAppData(sessionUser?.id, sessionUser?.email || firebaseUser?.email);
    setData({ ...latestData });
    const msg = isHindi
      ? '🔄 सॉफ़्टवेयर एवं डेटा सफलतापूर्वक रिफ्रेश और सिंक हो गया है!'
      : '🔄 Software and data refreshed & synced successfully!';
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Sync Session User to user-scoped localStorage
  const handleLoginSuccess = (user: UserProfile) => {
    setIsCaAuditorMode(false);
    setStorageReadOnlyMode(false);
    setActiveStorageUserId(user.id);
    const verifiedMobile = getVerifiedMobileState();
    setMobileVerifiedRecord(verifiedMobile);
    const activeFbUser = auth.currentUser || null;
    if (activeFbUser) {
      setFirebaseUser(activeFbUser);
      setIsEmailVerified(isPrimaryFirebaseVerifiedUser(activeFbUser));
    }
    const loaded = loadAppData(user.id, user.email);
    const shouldStampOtpFromLogin =
      !loaded.company?.mobileOtpVerified &&
      Boolean(verifiedMobile && isValidIndianMobile(verifiedMobile.phone));
    const nextLoaded: AppData = {
      ...loaded,
      company: {
        ...loaded.company,
        name:
          loaded.company?.name && loaded.company.name !== 'My Business'
            ? loaded.company.name
            : user.businessName || verifiedMobile?.businessName || loaded.company.name,
        phone:
          loaded.company?.phone?.trim()
            ? loaded.company.phone
            : user.phone || (verifiedMobile?.phone ? `+91 ${verifiedMobile.phone}` : loaded.company.phone),
        ...(shouldStampOtpFromLogin && verifiedMobile
          ? {
              mobileOtpVerified: true,
              verifiedMobile: verifiedMobile.phone,
              verifiedMobileAtIso: verifiedMobile.verifiedAtIso,
              verifiedOwnerName: verifiedMobile.fullName,
            }
          : {}),
      },
    };
    if (shouldStampOtpFromLogin) {
      saveAppData(nextLoaded, user.id, { immediate: true });
    }
    const plainUser = sanitizePlainUserProfile(user, {
      id: user?.id || 'usr_admin',
      name: user?.name || nextLoaded.company?.name || 'Admin',
      role: user?.role || 'ADMIN',
      email: user?.email || nextLoaded.company?.email || '',
      pin: user?.pin || '',
    }) || user;
    setData(nextLoaded);
    setSessionUser(plainUser);
    setActiveUser(plainUser);
    setIsDesktopOperatorUnlocked(true);
    setIsUnlocked(!nextLoaded.pinRequired || !nextLoaded.securityPin);
    safeSetLocalStorage('sna_auth_session', JSON.stringify(plainUser));
    markExplicitLogout(false);
    markOfflineSessionActive(!activeFbUser);
    void saveOfflineAuthProfile(plainUser);
  };

  const handleLogout = () => {
    setForceWebsiteView(false);
    setDeviceLockMismatch(null);
    setIsCheckingDeviceLock(false);
    if (isCaAuditorMode) {
      handleExitCaAuditorMode();
      return;
    }
    markOfflineSessionActive(false);
    markExplicitLogout(true);
    setActiveStorageUserId(null);
    activeCompanyIdRef.current = 'cmp_1';
    safeRemoveLocalStorage('sna_auth_session');
    setSessionUser(null);
    setFirebaseUser(null);
    setIsDesktopOperatorUnlocked(!isDesktopRuntime);
    setIsUnlocked(false);
    setData(createCleanMasterAppData(undefined, null));
    signOut(auth).catch(() => {});
  };

  const handleRegisterUser = (newUser: UserProfile) => {
    // Allow unauthenticated signup from AuthScreen; require RBAC inside authenticated session
    if (sessionUser && !requirePermission(rbac.canManageUsersAndPin, 'नया उपयोगकर्ता जोड़ना', 'register new users')) return;
    const baseProfiles = data.userProfiles && data.userProfiles.length > 0 ? data.userProfiles : registeredUsers;
    if (sessionUser && Number.isFinite(editionEntitlements.maxSeats) && baseProfiles.length >= editionEntitlements.maxSeats) {
      showErrorToast(
        isHindi
          ? `आपका सक्रिय ${editionEntitlements.editionLabelHi} केवल ${editionEntitlements.maxSeats} यूज़र सीट की अनुमति देता है। अधिक यूज़र जोड़ने के लिए प्लान अपग्रेड करें।`
          : `Your active ${editionEntitlements.editionLabel} allows up to ${editionEntitlements.maxSeats} user seat(s). Upgrade your license to add more users.`
      );
      setShowUserModal(false);
      setShowLicenseModal(true);
      return;
    }
    const updatedUsers = [...baseProfiles.filter(u => u.id !== newUser.id), newUser];
    setRegisteredUsers(updatedUsers);
    const updatedData = { ...data, userProfiles: updatedUsers };
    setData(updatedData);
    saveAppData(updatedData, sessionUser?.id);
  };

  const handleUpdateUserRole = async (userId: string, newRole: UserRole) => {
    if (!requirePermission(rbac.canManageUsersAndPin, 'उपयोगकर्ता भूमिका बदलना', 'change user roles')) return;
    if (!canManageTargetRole(effectiveRole, newRole)) {
      showErrorToast(getRbacDenialMessage(`भूमिका "${newRole}" सौंपना`, `assign role "${newRole}"`, effectiveRole, isHindi));
      return;
    }

    const baseProfiles = data.userProfiles && data.userProfiles.length > 0 ? data.userProfiles : registeredUsers;
    const targetUser = baseProfiles.find(u => u.id === userId);
    if (targetUser && !canManageTargetRole(effectiveRole, targetUser.role)) {
      showErrorToast(getRbacDenialMessage(`"${targetUser.role}" उपयोगकर्ता की भूमिका बदलना`, `modify "${targetUser.role}" user`, effectiveRole, isHindi));
      return;
    }

    const updatedProfiles = baseProfiles.map(u =>
      u.id === userId ? { ...u, role: newRole, permissions: newRole === 'ADMIN' ? ['all'] : [newRole.toLowerCase()] } : u
    );
    setRegisteredUsers(updatedProfiles);

    const updatedActiveUser = activeUser.id === userId ? { ...activeUser, role: newRole } : activeUser;
    if (activeUser.id === userId) {
      setActiveUser(updatedActiveUser);
    }

    const updatedData = logAuditAction(
      { ...data, userProfiles: updatedProfiles, activeUser: updatedActiveUser },
      'User Role Changed',
      `Role updated to ${newRole} for ${targetUser?.name || userId} by ${activeUser.name} (${effectiveRole})`
    );
    setData(updatedData);
    saveAppData(updatedData, sessionUser?.id);

    if (storageMode !== 'local' && firebaseUser && firebaseUser.emailVerified && !isFirestoreQuotaPaused()) {
      try {
        const companyId = `cmp_${firebaseUser.uid}`;
        const now = Date.now();
        await setDoc(
          doc(db, 'companies', companyId, 'members', userId),
          {
            uid: userId,
            companyId,
            email: targetUser?.email || '',
            name: targetUser?.name || '',
            role: newRole,
            updatedAtMs: now,
            updatedAtIso: new Date(now).toISOString(),
          },
          { merge: true }
        );
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          void pauseFirestoreForQuota();
        }
        console.warn('Firestore member role sync notice:', JSON.stringify(buildFirestoreErrorInfo(err, OperationType.WRITE, `companies/cmp_${firebaseUser.uid}/members/${userId}`)));
      }
    }
  };

  const handleResetUserPassword = (targetEmail: string, newPass: string) => {
    if (sessionUser && !requirePermission(rbac.canManageUsersAndPin, 'पासवर्ड रीसेट करना', 'reset user passwords')) return;
    const cleanEmail = targetEmail.trim().toLowerCase();
    const currentUsers = data.userProfiles && data.userProfiles.length > 0 ? data.userProfiles : registeredUsers;
    let matched = false;
    const updatedUsers = currentUsers.map(u => {
      if (u.email.toLowerCase() === cleanEmail) {
        matched = true;
        return { ...u, password: newPass };
      }
      return u;
    });

    if (!matched) {
      updatedUsers.push({
        id: 'usr_' + Date.now(),
        name: cleanEmail.split('@')[0] || 'Administrator',
        role: 'ADMIN',
        email: targetEmail,
        password: newPass,
        pin: data.securityPin || ''
      });
    }

    setRegisteredUsers(updatedUsers);
    const updatedData = logAuditAction(
      { ...data, userProfiles: updatedUsers },
      'User Password Reset',
      `Password reset successfully for ${targetEmail}`
    );
    setData(updatedData);
    saveAppData(updatedData, sessionUser?.id);
  };

  // Handler: Save License
  const handleRestoreData = (restored: AppData) => {
    if (!requirePermission(rbac.canResetWorkspace && rbac.canUseAdminBackup, 'बैकअप रीस्टोर करना', 'restore JSON backup')) return;
    const preserveId =
      restored.company?.id ||
      data.company?.id ||
      (sessionUser?.id ? `cmp_${sessionUser.id}` : 'cmp_1');
    const scopedRestored: AppData = {
      ...restored,
      company: { ...restored.company, id: preserveId },
    };
    activeCompanyIdRef.current = preserveId;
    setActiveCompanyId(preserveId, sessionUser?.id);
    const updated = logAuditAction(scopedRestored, 'Backup Restored', `Restored system data backup for ${scopedRestored.company.name}`);
    setData(updated);
    saveAppData(updated, sessionUser?.id, { immediate: true });
  };

  const handleSaveLicense = (license: LicenseInfo) => {
    if (!requirePermission(rbac.canManageUsersAndPin, 'लाइसेंस सक्रिय करना', 'manage software license')) return;
    persistLicenseToAllLocalLayers(license, license.machineId);
    saveLicenseToDesktopPersistence(license).catch(() => {});
    const shouldPrefillCompanyFromTrial =
      !license.isLicensed &&
      license.trialActivated &&
      license.registeredOwner &&
      (!data.company.name.trim() || data.company.name === initialSampleData.company.name);
    const nextCompany = shouldPrefillCompanyFromTrial
      ? {
          ...data.company,
          name: license.registeredOwner || data.company.name,
          phone: license.trialMobile || data.company.phone,
        }
      : data.company;
    const updated: AppData = { ...data, company: nextCompany, license };
    setData(updated);
    saveAppData(updated, sessionUser?.id, { immediate: true });
    if (!license.isLicensed && license.trialActivated) {
      setShowLicenseModal(false);
      setToastMessage(
        isHindi
          ? '✅ 7-दिवसीय नि:शुल्क ट्रायल शुरू हो गया है! 7 दिन (50 वाउचर) तक पूर्ण उपयोग करें।'
          : '✅ 7-Day Free Trial activated! Enjoy full access for 7 days (up to 50 vouchers).'
      );
      setTimeout(() => setToastMessage(null), 5000);
    }
    if (storageMode !== 'local' && firebaseUser && isEmailVerified) {
      if (license.isLicensed) {
        syncActivatedLicenseToCloud(license, {
          email: firebaseUser.email || sessionUser?.email,
          phone: firebaseUser.phoneNumber || sessionUser?.phone || nextCompany.phone,
          companyId: `cmp_${firebaseUser.uid}`,
        }).catch(() => {});
      }
      pushAppDataToCloud(updated).catch(() => {});
    }
  };

  // Sync data to user-scoped localStorage only when authenticated (never trigger cloud writes from effect)
  useEffect(() => {
    if (sessionUser?.id && !isCaAuditorMode) {
      saveAppData(data, sessionUser.id, { suppressCloudEvent: true });
    }
  }, [data, sessionUser?.id, isCaAuditorMode]);

  // Synchronize One-Time Mobile OTP verification status bidirectionally between local cache & cloud-synced AppData.company
  useEffect(() => {
    if (isCaAuditorMode || !sessionUser?.id) return;
    const companyHasVerifiedOtp = Boolean(
      data.company?.mobileOtpVerified && isValidIndianMobile(data.company?.verifiedMobile || '')
    );

    if (companyHasVerifiedOtp && !mobileVerifiedRecord && data.company?.verifiedMobile) {
      const hydrated = saveVerifiedMobileState({
        id: `lead_cmp_${data.company.verifiedMobile}`,
        fullName: data.company.verifiedOwnerName || sessionUser.name || data.company.name || 'Verified Owner',
        businessName: data.company.name || sessionUser.businessName || 'Verified Business',
        phone: data.company.verifiedMobile,
        countryCode: '+91',
        deviceType: isDesktopRuntime ? 'Desktop' : 'Mobile',
        machineId: data.license?.machineId || '',
        provider: 'FIREBASE_PHONE_AUTH',
        verifiedAtMs: data.company.verifiedMobileAtIso ? Date.parse(data.company.verifiedMobileAtIso) || Date.now() : Date.now(),
        verifiedAtIso: data.company.verifiedMobileAtIso || new Date().toISOString(),
        ownerUid: sessionUser.id,
      });
      setMobileVerifiedRecord(hydrated);
      return;
    }

    if (mobileVerifiedRecord && data.company && !companyHasVerifiedOtp) {
      setData((prev) => {
        if (prev.company?.mobileOtpVerified && isValidIndianMobile(prev.company?.verifiedMobile || '')) {
          return prev;
        }
        return {
          ...prev,
          company: {
            ...prev.company,
            mobileOtpVerified: true,
            verifiedMobile: mobileVerifiedRecord.phone,
            verifiedMobileAtIso: mobileVerifiedRecord.verifiedAtIso,
            verifiedOwnerName: mobileVerifiedRecord.fullName,
          },
        };
      });
    }
  }, [
    isCaAuditorMode,
    sessionUser?.id,
    data.company?.mobileOtpVerified,
    data.company?.verifiedMobile,
    mobileVerifiedRecord,
    isDesktopRuntime,
  ]);

  // Sync global currency formatting (Indian Lakhs/Crores vs International Millions) with active company
  useEffect(() => {
    const profile = resolveCompanyTaxProfile(data.company);
    setActiveNumberFormat(profile.numberFormat);
  }, [data.company]);

  // Handler: Update Currency
  const handleUpdateCurrency = (curr: Currency) => {
    if (!requirePermission(rbac.canEditCompanySettings, 'मुद्रा बदलना', 'change company currency')) return;
    const defaultNumberFormat = curr === 'INR' ? 'INDIAN' : 'INTERNATIONAL';
    const updatedCompany: CompanyDetails = {
      ...data.company,
      currency: curr,
      numberFormat: data.company.numberFormat || defaultNumberFormat,
    };
    setActiveNumberFormat(updatedCompany.numberFormat);
    const updated = logAuditAction({ ...data, company: updatedCompany }, 'Currency Changed', `Updated app currency to ${curr}`);
    setData(updated);
  };

  // Handler: Edit Invoice
  const handleEditInvoice = (inv: SalesInvoice) => {
    if (!requirePermission(rbac.canCreateEditTransactions, 'इनवॉइस संपादित करना', 'edit sales invoices')) return;
    setEditingInvoice(inv);
    setShowInvoiceModal(true);
  };

  // Handler: Save Sales Invoice
  const handleSaveInvoice = (inv: SalesInvoice, options?: { autoPrint?: boolean; fromPos?: boolean }) => {
    if (!requirePermission(rbac.canCreateEditTransactions, 'सेल इनवॉइस बनाना/संपादित करना', 'create or edit sales invoices')) return;
    const isExisting = data.invoices.some(i => i.id === inv.id);
    if (!requireActiveLicenseForEntry(isExisting)) return;
    if (!inv.invoiceNumber || !inv.invoiceNumber.trim()) {
      showErrorToast(isHindi ? 'इनवॉइस नंबर आवश्यक है।' : 'Invoice Number is required.');
      return;
    }
    const duplicateInv = data.invoices.some(
      i => i.id !== inv.id && i.invoiceNumber.trim().toLowerCase() === inv.invoiceNumber.trim().toLowerCase()
    );
    if (duplicateInv) {
      showErrorToast(isHindi ? `इनवॉइस नंबर "${inv.invoiceNumber}" पहले से मौजूद है।` : `Duplicate Invoice Number "${inv.invoiceNumber}" already exists.`);
      return;
    }
    if (!isDateInFinancialYear(inv.date, selectedFYStart)) {
      showErrorToast(
        isHindi
          ? `अमान्य तिथि (${inv.date}): सेल इनवॉइस सक्रिय वित्तीय वर्ष ${activeFyRange.label} (${activeFyRange.displayRange}) के भीतर होना चाहिए।`
          : `Invalid date (${inv.date}): Sales Invoice must fall within active ${activeFyRange.label} (${activeFyRange.displayRange}).`
      );
      return;
    }
    const currentConfig = loadAppConfig();
    if (isDateLockedByBooksLock(inv.date, currentConfig.booksLockDate)) {
      showErrorToast(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं: ${currentConfig.booksLockDate} या उससे पहले की तिथि में इनवॉइस सेव नहीं किया जा सकता।`
          : `Books Locked: Invoices dated on or before ${currentConfig.booksLockDate} are frozen in Settings.`
      );
      return;
    }
    if (inv.invoiceType !== 'DELIVERY_CHALLAN' && (inv.grandTotal || 0) <= 0) {
      showErrorToast(isHindi ? 'इनवॉइस की कुल राशि 0 से अधिक होनी चाहिए।' : 'Invoice Grand Total must be greater than zero.');
      return;
    }
    if (inv.invoiceType === 'DELIVERY_CHALLAN' && (!inv.items || inv.items.length === 0)) {
      showErrorToast(isHindi ? 'चालान में कम से कम 1 आइटम होना आवश्यक है।' : 'Delivery Challan must contain at least one item.');
      return;
    }

    const oldInv = isExisting ? data.invoices.find(i => i.id === inv.id) : null;
    const sanitizedInv: SalesInvoice = inv.invoiceType === 'DELIVERY_CHALLAN'
      ? {
          ...inv,
          amountPaid: 0,
          paymentMode: 'CREDIT',
          paymentAccountId: undefined,
          paymentBreakdown: undefined,
          showAdvanceOnInvoice: false,
          advanceNote: undefined,
          status: 'UNPAID',
          extraLedgerLines: undefined,
        }
      : {
          ...inv,
          skipStockDeduction: Boolean(inv.skipStockDeduction || oldInv?.skipStockDeduction),
        };

    const updatedInvoices = isExisting
      ? data.invoices.map(i => i.id === sanitizedInv.id ? sanitizedInv : i)
      : [sanitizedInv, ...data.invoices];

    const skipStockAndSerial = Boolean(currentConfig.accountingWithoutInventory || sanitizedInv.skipStockDeduction);

    const stockBatchResult = skipStockAndSerial
      ? { items: data.items, itemBatches: data.itemBatches || [] }
      : applySalesInvoiceStockAndBatchChanges({
          items: data.items,
          batches: data.itemBatches || [],
          godowns: data.godowns,
          previousInvoice: oldInv,
          nextInvoice: sanitizedInv,
        });

    const updatedSerialNumbers = skipStockAndSerial
      ? (data.serialNumbers || [])
      : applySalesInvoiceSerialChanges({
          serialNumbers: data.serialNumbers || [],
          items: stockBatchResult.items,
          previousInvoice: oldInv,
          nextInvoice: sanitizedInv,
        });

    const updatedData = logAuditAction(
      {
        ...data,
        godowns: ensureGodowns(data.godowns),
        invoices: updatedInvoices,
        items: stockBatchResult.items,
        itemBatches: stockBatchResult.itemBatches,
        serialNumbers: updatedSerialNumbers,
      },
      isExisting ? 'Sales Invoice Updated' : (options?.fromPos ? 'POS Bill Completed' : 'Sales Invoice Created'),
      `Invoice ${sanitizedInv.invoiceNumber} ${isExisting ? 'updated' : 'created'} for ${sanitizedInv.partyName} (Total: ${sanitizedInv.grandTotal}) by ${activeUser.name} [${skipStockAndSerial ? (sanitizedInv.skipStockDeduction ? 'Challan-Converted / No Duplicate Stock Deduction' : 'Accounts-Only Mode') : 'Stock & Batch Adjusted'}]`,
      activeUser?.name || effectiveRole || 'Admin',
      isExisting && oldInv
        ? {
            entityType: 'SALES_INVOICE',
            entityId: sanitizedInv.id,
            entityNumber: sanitizedInv.invoiceNumber,
            previousData: oldInv,
            updatedData: sanitizedInv,
          }
        : undefined
    );

    setData(updatedData);
    saveAppData(updatedData, sessionUser?.id);
    if (!options?.fromPos) {
      setShowInvoiceModal(false);
      setInvoiceModalDefaultType(undefined);
      setEditingInvoice(null);
    }
    if (options?.autoPrint !== false) {
      setPrintInvoice(sanitizedInv);
    }
  };

  const handleConvertChallanToInvoice = (
    challan: SalesInvoice,
    newTaxInvoice: SalesInvoice,
    updatedChallan: SalesInvoice
  ) => {
    if (!requirePermission(rbac.canCreateEditTransactions, 'चालान को इनवॉइस में बदलना', 'convert delivery challan to invoice')) return;
    if (!requireActiveLicenseForEntry(false)) return;
    const latestChallan = data.invoices.find((i) => i.id === challan.id);
    if (latestChallan && (latestChallan.deliveryStatus === 'Converted to Invoice' || latestChallan.convertedToInvoiceId)) {
      showErrorToast(
        isHindi
          ? `चालान ${challan.invoiceNumber} पहले ही इनवॉइस ${latestChallan.convertedToInvoiceNumber || ''} में बदला जा चुका है।`
          : `Delivery Challan ${challan.invoiceNumber} is already converted to Invoice ${latestChallan.convertedToInvoiceNumber || ''}.`
      );
      return;
    }
    const currentConfig = loadAppConfig();
    if (isDateLockedByBooksLock(newTaxInvoice.date, currentConfig.booksLockDate)) {
      showErrorToast(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं: ${currentConfig.booksLockDate} या उससे पहले की तिथि में इनवॉइस सेव नहीं किया जा सकता।`
          : `Books Locked: Invoices dated on or before ${currentConfig.booksLockDate} are frozen in Settings.`
      );
      return;
    }

    const safeTaxInvoice: SalesInvoice = {
      ...newTaxInvoice,
      invoiceType: newTaxInvoice.invoiceType === 'DELIVERY_CHALLAN' ? 'TAX_INVOICE' : newTaxInvoice.invoiceType,
      skipStockDeduction: true,
      sourceChallanId: challan.id,
      sourceChallanNumber: challan.invoiceNumber,
      items: (newTaxInvoice.items || []).map((line) => ({
        ...line,
        stockDeductionQty: 0,
      })),
    };

    const updatedInvoices = [
      safeTaxInvoice,
      ...data.invoices.map((i) => (i.id === challan.id ? updatedChallan : i)),
    ];

    const updatedData = logAuditAction(
      {
        ...data,
        invoices: updatedInvoices,
      },
      'Delivery Challan Converted to Invoice',
      `Delivery Challan ${challan.invoiceNumber} converted to Tax Invoice ${safeTaxInvoice.invoiceNumber} for ${safeTaxInvoice.partyName} by ${activeUser.name} [Duplicate stock deduction skipped]`,
      activeUser?.name || effectiveRole || 'Admin',
      {
        entityType: 'SALES_INVOICE',
        entityId: challan.id,
        entityNumber: challan.invoiceNumber,
        previousData: challan,
        updatedData: updatedChallan,
      }
    );

    setData(updatedData);
    saveAppData(updatedData);
    setToastMessage(
      isHindi
        ? `✅ चालान ${challan.invoiceNumber} को टैक्स इनवॉइस ${safeTaxInvoice.invoiceNumber} में बदला गया।`
        : `✅ Challan ${challan.invoiceNumber} converted to Tax Invoice ${safeTaxInvoice.invoiceNumber}.`
    );
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Handler: Save Purchase Bill (Increases Stock Inflow & Creates Item/Party Ledgers for ALL line items)
  const handleSavePurchaseBill = (bill: PurchaseInvoice) => {
    if (!requirePermission(rbac.canCreateEditVouchers, 'परचेज बिल सेव करना', 'create or edit purchase bills')) return;
    const isExistingBill = data.purchaseInvoices.some(b => b.id === bill.id);
    if (!requireActiveLicenseForEntry(isExistingBill)) return;
    if (!bill.supplierInvoiceNo || !bill.supplierInvoiceNo.trim()) {
      showErrorToast(isHindi ? 'सप्लायर बिल नंबर आवश्यक है।' : 'Supplier Invoice Number is required.');
      return;
    }
    if (!isDateInFinancialYear(bill.date, selectedFYStart)) {
      showErrorToast(
        isHindi
          ? `बिल दिनांक अमान्य (${bill.date}): परचेज बिल सक्रिय वित्तीय वर्ष ${activeFyRange.label} (${activeFyRange.displayRange}) के भीतर होना चाहिए। पुराना बिल अपलोड करने के लिए पहले हेडर से वह वित्तीय वर्ष चुनें।`
          : `Out-of-FY Bill Date (${bill.date}): Purchase Bill date must fall within active ${activeFyRange.label} (${activeFyRange.displayRange}). Switch the Financial Year in the top header to record prior-year bills.`
      );
      return;
    }
    const currentConfig = loadAppConfig();
    if (isDateLockedByBooksLock(bill.date, currentConfig.booksLockDate)) {
      showErrorToast(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं: ${currentConfig.booksLockDate} या उससे पहले की तिथि में परचेज बिल सेव नहीं किया जा सकता।`
          : `Books Locked: Purchase bills dated on or before ${currentConfig.booksLockDate} are frozen in Settings.`
      );
      return;
    }
    if ((bill.grandTotal || 0) <= 0 || !bill.items || bill.items.length === 0) {
      showErrorToast(isHindi ? 'परचेज बिल की राशि 0 से अधिक होनी चाहिए।' : 'Purchase Bill total must be greater than zero.');
      return;
    }
    const duplicateVendorBill = (data.purchaseInvoices || []).some(
      b =>
        b.id !== bill.id &&
        b.partyId === bill.partyId &&
        b.supplierInvoiceNo.trim().toLowerCase() === bill.supplierInvoiceNo.trim().toLowerCase()
    );
    if (duplicateVendorBill) {
      showErrorToast(
        isHindi
          ? `डुप्लीकेट बिल नंबर: सप्लायर बिल "${bill.supplierInvoiceNo}" इस विक्रेता के लिए पहले से दर्ज है।`
          : `Duplicate Bill: Supplier Invoice "${bill.supplierInvoiceNo}" already exists for this vendor.`
      );
      return;
    }

    setData(prev => {
      const existingBills = prev.purchaseInvoices || [];
      const oldBill = existingBills.find(b => b.id === bill.id);
      const isExisting = !!oldBill;
      let updatedBills: PurchaseInvoice[];

      const godownsList = ensureGodowns(prev.godowns);
      const destGodownId = bill.godownId || resolveDefaultGodownId(godownsList);
      let catalogItems = [...prev.items];
      let normalizedBill: PurchaseInvoice = bill;
      let updatedItems = prev.items;
      let updatedBatches = prev.itemBatches || [];
      let updatedSerials = prev.serialNumbers || [];

      if (!currentConfig.accountingWithoutInventory) {
        // 1. Ensure/Auto-Create ItemMaster records first with normalized itemIds (0 initial stock for newly created items so applyPurchaseBillStockAndBatchChanges adds qty once)
        const normalizedBillItems = bill.items.map((line, idx) => {
          const lineName = String(line.itemName || '').trim();
          if (!lineName) return line;

          const itemIdx = catalogItems.findIndex(
            item => (line.itemId && item.id === line.itemId && item.name.toLowerCase().trim() === lineName.toLowerCase()) ||
                    item.name.toLowerCase().trim() === lineName.toLowerCase()
          );

          if (itemIdx !== -1) {
            const existing = catalogItems[itemIdx];
            const nextPurchasePrice = Number(line.rate) > 0 ? Number(line.rate) : existing.purchasePrice;
            const rateChanged = Math.abs((Number(existing.purchasePrice) || 0) - (Number(nextPurchasePrice) || 0)) > 0.0005;
            catalogItems[itemIdx] = {
              ...existing,
              purchasePrice: nextPurchasePrice,
              mrp: line.mrp !== undefined && line.mrp > 0 ? line.mrp : existing.mrp,
              hsnSacCode: line.hsnSacCode || existing.hsnSacCode,
              unit: line.unit || existing.unit,
              taxRate: line.taxRate !== undefined ? line.taxRate : existing.taxRate,
              gstRate: line.taxRate !== undefined ? line.taxRate : existing.gstRate,
              trackBatchExpiry: existing.trackBatchExpiry || Boolean(line.batchNumber || line.expiryDate),
              brand: line.brand || existing.brand,
              modelVariant: line.modelVariant || existing.modelVariant,
              warrantyMonths: line.warrantyMonths !== undefined ? line.warrantyMonths : existing.warrantyMonths,
              trackSerialImei: existing.trackSerialImei || Boolean(line.serialEntries && line.serialEntries.length > 0),
              ...(rateChanged
                ? {
                    closingStockValue: undefined,
                    importedClosingQty: undefined,
                    importedPurchasePrice: undefined,
                  }
                : {}),
            };
            return { ...line, itemId: existing.id, godownId: line.godownId || destGodownId };
          } else {
            const newItemId = (line.itemId && !catalogItems.some(i => i.id === line.itemId))
              ? line.itemId
              : ('itm_bill_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).substring(2, 7));
            const isServiceLine = isServiceInventoryItem(line);

            const newItem: ItemMaster = {
              id: newItemId,
              code: 'ITEM-' + String(Math.floor(Math.random() * 9000) + 1000),
              name: lineName,
              itemType: isServiceLine ? 'SERVICE' : 'GOODS',
              description: lineName,
              hsnSacCode: line.hsnSacCode || '8471',
              unit: line.unit || 'PCS',
              purchasePrice: Number(line.rate) || 0,
              salesPrice: Math.round((Number(line.rate) || 0) * 1.2),
              sellingPrice: Math.round((Number(line.rate) || 0) * 1.2),
              mrp: line.mrp,
              taxRate: line.taxRate !== undefined ? line.taxRate : 18,
              gstRate: line.taxRate !== undefined ? line.taxRate : 18,
              currentStock: 0,
              minStockLevel: isServiceLine ? 0 : 5,
              category: isServiceLine ? 'Services' : 'Purchases',
              defaultGodownId: destGodownId,
              godownStocks: { [destGodownId]: 0 },
              trackBatchExpiry: isServiceLine ? false : Boolean(line.batchNumber || line.expiryDate),
              brand: line.brand,
              modelVariant: line.modelVariant,
              warrantyMonths: line.warrantyMonths,
              trackSerialImei: isServiceLine ? false : Boolean(line.serialEntries && line.serialEntries.length > 0),
            };
            catalogItems.push(newItem);
            return { ...line, itemId: newItemId, godownId: line.godownId || destGodownId };
          }
        });

        normalizedBill = {
          ...bill,
          godownId: destGodownId,
          items: normalizedBillItems,
        };

        const stockBatchRes = applyPurchaseBillStockAndBatchChanges({
          items: catalogItems,
          batches: prev.itemBatches || [],
          godowns: godownsList,
          previousBill: oldBill,
          nextBill: normalizedBill,
        });
        updatedItems = stockBatchRes.items;
        updatedBatches = stockBatchRes.itemBatches;
        updatedSerials = applyPurchaseBillSerialChanges({
          serialNumbers: prev.serialNumbers || [],
          items: updatedItems,
          godowns: godownsList,
          previousBill: oldBill,
          nextBill: normalizedBill,
        });
      }

      updatedBills = isExisting
        ? existingBills.map(b => b.id === bill.id ? normalizedBill : b)
        : [normalizedBill, ...existingBills];

      // 2. Update / Auto-Create Party in Vendor Directory
      let updatedParties = [...prev.parties];
      const partyIdx = updatedParties.findIndex(
        p => p.id === bill.partyId || 
             (bill.partyGstin && p.gstin && p.gstin.trim() !== '' && p.gstin.trim().toUpperCase() === bill.partyGstin.trim().toUpperCase()) ||
             p.name.toLowerCase().trim() === bill.partyName.toLowerCase().trim()
      );
      if (partyIdx === -1 && bill.partyName) {
        const newPartyId = bill.partyId || ('party_ven_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7));
        updatedParties.push({
          id: newPartyId,
          code: 'VEN-' + String(Math.floor(Math.random() * 9000) + 1000),
          name: bill.partyName,
          type: 'VENDOR',
          gstin: bill.partyGstin || 'URP',
          pan: bill.partyGstin && bill.partyGstin.length >= 12 ? bill.partyGstin.substring(2, 12) : '',
          email: '',
          phone: '',
          address: '',
          state: bill.partyState || prev.company.state || 'Delhi',
          stateCode: '07',
          creditLimit: 100000,
          openingBalance: 0,
          balanceType: 'CR',
          gstCategory: bill.partyGstin && bill.partyGstin !== 'URP' ? 'REGULAR' : 'UNREGISTERED'
        });
      }

      const updatedData = logAuditAction(
        {
          ...prev,
          godowns: godownsList,
          purchaseInvoices: updatedBills,
          items: updatedItems,
          itemBatches: updatedBatches,
          serialNumbers: updatedSerials,
          parties: updatedParties
        },
        isExisting ? 'Purchase Bill Updated' : 'Purchase Bill Recorded',
        `Purchase Bill ${bill.billNumber} (Supplier Inv: ${bill.supplierInvoiceNo}) recorded for ${bill.partyName} with ${bill.items.length} item(s) (Total: ₹${bill.grandTotal})${currentConfig.accountingWithoutInventory ? ' [Accounts-Only Mode]' : ''}`,
        activeUser?.name || effectiveRole || 'Admin',
        isExisting && oldBill
          ? {
              entityType: 'PURCHASE_BILL',
              entityId: normalizedBill.id,
              entityNumber: normalizedBill.billNumber,
              previousData: oldBill,
              updatedData: normalizedBill,
            }
          : undefined
      );

      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });

    const toast = currentConfig.accountingWithoutInventory
      ? (isHindi
          ? `✅ परचेज बिल #${bill.billNumber} सेव हुआ! (Accounts-Only मोड: कोई स्टॉक प्रविष्टि नहीं)`
          : `✅ Purchase Bill #${bill.billNumber} saved! (Accounts-Only Mode: no inventory stock affected)`)
      : (isHindi 
          ? `✅ परचेज बिल #${bill.billNumber} सेव हुआ! (${bill.items.length} आइटम लेजर व इन्वेंटरी स्टॉक अपडेट हो गए)`
          : `✅ Purchase Bill #${bill.billNumber} saved! (${bill.items.length} item ledgers and stock updated)`);
    setToastMessage(toast);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Handler: Save Purchase Order
  const handleSavePurchaseOrder = (po: PurchaseOrder) => {
    if (!requirePermission(rbac.canCreateEditVouchers, 'परचेज ऑर्डर बनाना', 'create or edit purchase orders')) return;
    const existingPOs = data.purchaseOrders || [];
    const isExisting = existingPOs.some(p => p.id === po.id);
    let updatedPOs: PurchaseOrder[];

    if (isExisting) {
      updatedPOs = existingPOs.map(p => p.id === po.id ? po : p);
    } else {
      updatedPOs = [po, ...existingPOs];
    }

    const updatedData = logAuditAction(
      { ...data, purchaseOrders: updatedPOs },
      isExisting ? 'Purchase Order Updated' : 'Purchase Order Issued',
      `Purchase Order ${po.poNumber} issued to ${po.partyName} (Total: ${po.grandTotal})`
    );

    setData(updatedData);
  };

  const handleDeletePurchaseOrder = (id: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'परचेज ऑर्डर डिलीट करना', 'delete purchase orders')) return;
    const updatedPOs = (data.purchaseOrders || []).filter(p => p.id !== id);
    const updatedData = logAuditAction(
      { ...data, purchaseOrders: updatedPOs },
      'Purchase Order Deleted',
      `Deleted purchase order ref #${id}`
    );
    setData(updatedData);
  };

  // Clear all transient open modals & selected record pointers when changing the active company
  const clearTransientCompanyViewState = () => {
    setSelectedLedgerAccountId(null);
    setEditingInvoice(null);
    setEditingPurchaseBill(null);
    setPrintInvoice(null);
    setEditingVoucher(null);
    setEditingDebitCreditNote(null);
    setPrefillNoteInvoice(null);
    setPrefillNotePurchaseBill(null);
    setPrintingDebitCreditNote(null);
    setShowInvoiceModal(false);
    setShowJournalModal(false);
    setShowPaymentModal(false);
    setShowReceiptModal(false);
    setShowContraModal(false);
    setShowDebitCreditNoteModal(false);
  };

  // Handlers for Multi-Company (With strictly isolated per-company localStorage + Firestore stores)
  const handleSwitchCompany = (cmp: CompanyDetails) => {
    if (!requirePermission(rbac.canManageCompanies, 'कंपनी स्विच करना', 'switch active companies')) return;
    const uid = sessionUser?.id || firebaseUser?.uid || null;
    const canCloudSync = Boolean(
      storageMode !== 'local' &&
        firebaseUser &&
        isEmailVerified &&
        !isFirestoreQuotaPaused()
    );

    // 1. Flush any pending debounced save & persist the outgoing active company strictly to its own key
    flushPendingAppDataSave();
    const outgoingCompanyId = String(data.company.id || (uid ? `cmp_${uid}` : 'cmp_1')).trim();
    const targetCompanyId =
      cmp.id && String(cmp.id).trim() ? String(cmp.id).trim() : outgoingCompanyId;

    if (targetCompanyId === outgoingCompanyId && cmp.name === data.company.name) {
      return;
    }

    const outgoingIsDemo = isDemoCompany(data.company);
    const targetIsDemo = isDemoCompany(cmp);
    const outgoingSnapshot = extractCompanyStoreSnapshot(data);
    if (outgoingIsDemo) {
      saveDemoSandboxStore(outgoingCompanyId, outgoingSnapshot, data.company);
    } else {
      saveCompanyStoreToLocalStorage(outgoingCompanyId, outgoingSnapshot, uid);
    }

    const updatedStores: { [companyId: string]: Partial<AppData> } = outgoingIsDemo
      ? { ...(data.companiesStores || {}) }
      : {
          ...(data.companiesStores || {}),
          [outgoingCompanyId]: outgoingSnapshot,
        };

    const outgoingFlushedData: AppData = {
      ...data,
      company: { ...data.company, id: outgoingCompanyId },
      companiesStores: updatedStores,
    };

    // Persist outgoing company's flushed snapshot immediately to local storage
    saveAppData(outgoingFlushedData, uid, {
      immediate: true,
      suppressCloudEvent: true,
      skipCompanyStoreSync: outgoingIsDemo,
    });

    // Ensure outgoing real company's latest edits are flushed to Firestore (never push [DEMO] sandbox!)
    if (canCloudSync && !outgoingIsDemo) {
      pushAppDataToCloud(outgoingFlushedData).catch(() => {});
    }

    // 2. Clear transient module selections & switch activeCompanyId strictly to targetCompanyId
    clearTransientCompanyViewState();
    const targetCompanyNormalized: CompanyDetails = {
      ...cmp,
      id: targetCompanyId,
    };
    const existingCompanies =
      data.companiesList && data.companiesList.length > 0
        ? data.companiesList
        : [{ ...data.company, id: outgoingCompanyId }];
    const updatedCompanies = existingCompanies.some((c) => c.id === targetCompanyId)
      ? existingCompanies.map((c) =>
          c.id === targetCompanyId ? targetCompanyNormalized : c
        )
      : [...existingCompanies, targetCompanyNormalized];

    setActiveCompanyId(targetCompanyId, uid);
    activeCompanyIdRef.current = targetCompanyId;

    // 3. Immediately hydrate targetCompanyId from isolated demo sandbox (hv_demo_sandbox_) or production per-company store
    const localTargetStore = targetIsDemo
      ? loadDemoSandboxStore(targetCompanyId, cmp)
      : loadCompanyStoreFromLocalStorage(targetCompanyId, uid);
    const fallbackTargetStore = targetIsDemo ? null : (updatedStores[targetCompanyId] || null);
    const chosenTargetStore = hasCompanyStoreData(localTargetStore)
      ? localTargetStore
      : hasCompanyStoreData(fallbackTargetStore)
        ? fallbackTargetStore
        : null;

    const isTargetSociety =
      (targetCompanyNormalized.industryPreset || targetCompanyNormalized.industryType) ===
      'HOUSING_SOCIETY';
    const freshBlankAccounts = isTargetSociety
      ? ensureSocietyAccounts(createDefaultChartOfAccounts())
      : createDefaultChartOfAccounts();
    const defaultSocietySettings = isTargetSociety
      ? normalizeSocietySettings({
          societyName: targetCompanyNormalized.name,
          gstApplicable: Boolean(
            targetCompanyNormalized.societyGstApplicable ??
              targetCompanyNormalized.gstEnabled
          ),
        })
      : undefined;

    const nextData = buildIsolatedCompanyAppData(
      data,
      targetCompanyNormalized,
      chosenTargetStore,
      {
        companiesList: updatedCompanies,
        companiesStores: updatedStores,
        freshAccounts: freshBlankAccounts,
        defaultSocietySettings,
      }
    );

    const nextProfile = resolveCompanyTaxProfile(targetCompanyNormalized);
    setActiveNumberFormat(nextProfile.numberFormat);
    const nextMode = targetCompanyNormalized.negativeStockMode;
    const baseSwitchedCfg: AppConfiguration = buildAppConfigForCompany(
      loadAppConfig(),
      targetCompanyNormalized
    );
    const switchedManualOverride = readPosManualOverride(targetCompanyNormalized.id);
    const switchedAllowPos = baseSwitchedCfg.accountingWithoutInventory
      ? false
      : switchedManualOverride === 'on'
        ? true
        : switchedManualOverride === 'off'
          ? false
          : isBarcodePosAllowedForCompany(targetCompanyNormalized);
    setPosUserDisabled(!switchedAllowPos);
    let nextCfg: AppConfiguration = {
      ...baseSwitchedCfg,
      enableBarcodePos: switchedAllowPos,
      enableRetailBarcodePos: switchedAllowPos,
      enableEwayBillEinvoice: true,
    };
    if (nextMode) {
      nextCfg = {
        ...nextCfg,
        negativeStockMode: nextMode,
        negativeStockWarning: nextMode !== 'ALLOW',
      };
    }
    saveAppConfig(nextCfg);
    setAppConfig(nextCfg);
    if (targetCompanyNormalized.financialYearStart) {
      setSelectedFYStart(normalizeFYStartDate(targetCompanyNormalized.financialYearStart));
    }

    const updated = logAuditAction(
      nextData,
      'Active Company Switched',
      `Switched working dataset company to ${targetCompanyNormalized.name} (FY Start: ${targetCompanyNormalized.financialYearStart || '01-04-2026'}, Books Start: ${targetCompanyNormalized.booksBeginningFrom || '01-04-2026'})`
    );
    setData(updated);
    saveAppData(updated, uid, { immediate: true, suppressCloudEvent: true });

    // 4. Immediately trigger Firestore Cloud Pull strictly for real production companies (never for [DEMO] sandbox)
    if (canCloudSync && firebaseUser && !targetIsDemo) {
      setCloudSyncStatus('syncing');
      pullCompanyStoreFromCloud(targetCompanyId, firebaseUser.uid)
        .then((res) => {
          // Guard against rapid switches: only apply if targetCompanyId is still active
          if (activeCompanyIdRef.current !== targetCompanyId) return;
          if (res.hasCloudData && res.store) {
            const hydratedMeta: CompanyDetails = {
              ...targetCompanyNormalized,
              ...(res.companyHeader || {}),
              id: targetCompanyId,
            };
            const mergedStores = {
              ...updatedStores,
              ...(res.companiesStores || {}),
              [targetCompanyId]: res.store,
            };
            const mergedList =
              res.companiesList && res.companiesList.length > 0
                ? res.companiesList.map((c) =>
                    c.id === targetCompanyId ? { ...c, ...hydratedMeta } : c
                  )
                : updatedCompanies.map((c) =>
                    c.id === targetCompanyId ? hydratedMeta : c
                  );
            const cloudHydrated = mergeStandardChartOfAccounts(
              buildIsolatedCompanyAppData(updated, hydratedMeta, res.store, {
                companiesList: mergedList,
                companiesStores: mergedStores,
                freshAccounts: freshBlankAccounts,
                defaultSocietySettings,
              })
            );
            setData(cloudHydrated);
            saveAppData(cloudHydrated, firebaseUser.uid, {
              immediate: true,
              suppressCloudEvent: true,
            });
          } else {
            // No cloud store yet for this company — push its isolated store strictly to its own cloud path
            pushAppDataToCloud(updated).catch(() => {});
          }
          setLastSyncTime(new Date().toLocaleTimeString());
          setCloudSyncStatus('connected');
        })
        .catch(() => {
          if (activeCompanyIdRef.current === targetCompanyId) {
            setCloudSyncStatus('error');
          }
        });
    }
  };

  const handleCreateNewCompany = (newCompany: CompanyDetails) => {
    if (!requirePermission(rbac.canManageCompanies, 'नई कंपनी बनाना', 'create new companies')) return;
    const existingCompaniesCount = (data.companiesList && data.companiesList.length) || 1;
    if (!editionEntitlements.allowMultiCompany && existingCompaniesCount >= editionEntitlements.maxCompanies) {
      showErrorToast(
        isHindi
          ? 'आपके सक्रिय Starter Edition में केवल 1 कंपनी प्रोफाइल की अनुमति है। असीमित कंपनियों के लिए Business Pro Edition में अपग्रेड करें।'
          : 'Starter Edition allows only 1 Company Profile. Upgrade to Business Pro Edition for unlimited companies.'
      );
      setShowCompanyModal(false);
      setShowLicenseModal(true);
      return;
    }
    const uid = sessionUser?.id || firebaseUser?.uid || null;
    const canCloudSync = Boolean(
      storageMode !== 'local' &&
        firebaseUser &&
        isEmailVerified &&
        !isFirestoreQuotaPaused()
    );
    flushPendingAppDataSave();
    const outgoingIsDemo = isDemoCompany(data.company);
    const currentCmpId = String(data.company.id || (uid ? `cmp_${uid}` : 'cmp_1')).trim();
    const outgoingSnapshot = extractCompanyStoreSnapshot(data);
    if (outgoingIsDemo) {
      saveDemoSandboxStore(currentCmpId, outgoingSnapshot, data.company);
    } else {
      saveCompanyStoreToLocalStorage(currentCmpId, outgoingSnapshot, uid);
    }

    const updatedStores: { [companyId: string]: Partial<AppData> } = outgoingIsDemo
      ? { ...(data.companiesStores || {}) }
      : {
          ...(data.companiesStores || {}),
          [currentCmpId]: outgoingSnapshot,
        };

    const outgoingFlushedData: AppData = {
      ...data,
      company: { ...data.company, id: currentCmpId },
      companiesStores: updatedStores,
    };
    saveAppData(outgoingFlushedData, uid, {
      immediate: true,
      suppressCloudEvent: true,
      skipCompanyStoreSync: true,
    });
    if (canCloudSync && !outgoingIsDemo) {
      pushAppDataToCloud(outgoingFlushedData).catch(() => {});
    }

    clearTransientCompanyViewState();
    const newCmpId = newCompany.id && String(newCompany.id).trim() ? String(newCompany.id).trim() : 'cmp_' + Date.now();
    // Strict Super-Admin enforcement: non-super-admins can NEVER create [DEMO] sandbox companies
    const creatingDemoSandbox = Boolean(isSuperAdmin && newCompany.isDemoCompany);
    const companyWithId: CompanyDetails = {
      ...newCompany,
      id: newCmpId,
      isConfigured: true,
      isDemoCompany: creatingDemoSandbox ? true : undefined,
      demoIndustryPreset: creatingDemoSandbox ? (newCompany.demoIndustryPreset || 'GENERAL_RETAIL') : undefined,
      demoSandboxKey: creatingDemoSandbox
        ? getDemoSandboxStorageKey(
            newCmpId,
            newCompany.demoIndustryPreset || newCompany.industryPreset || 'GENERAL_RETAIL',
            newCompany.demoSandboxKey
          )
        : undefined,
      ...(data.company?.mobileOtpVerified && isValidIndianMobile(data.company?.verifiedMobile || '')
        ? {
            mobileOtpVerified: true,
            verifiedMobile: data.company.verifiedMobile,
            verifiedMobileAtIso: data.company.verifiedMobileAtIso,
            verifiedOwnerName: data.company.verifiedOwnerName,
          }
        : mobileVerifiedRecord && isValidIndianMobile(mobileVerifiedRecord.phone)
          ? {
              mobileOtpVerified: true,
              verifiedMobile: mobileVerifiedRecord.phone,
              verifiedMobileAtIso: mobileVerifiedRecord.verifiedAtIso,
              verifiedOwnerName: mobileVerifiedRecord.fullName,
            }
          : {}),
    };
    try {
      localStorage.setItem(`hv_company_initialized_${uid || 'default'}`, '1');
    } catch {
      // ignore storage errors
    }

    const list = data.companiesList || [{ ...data.company, id: currentCmpId }];
    const updatedList = [...list.filter(c => c.id !== newCmpId), companyWithId];

    // Create 100% BLANK dataset with fresh system chart of accounts (0 opening balance) for real companies,
    // or seed industry-specific sample data strictly inside hv_demo_sandbox_<companyId> for Super-Admin [DEMO] companies
    const isSocietyIndustry = (companyWithId.industryPreset || companyWithId.industryType) === 'HOUSING_SOCIETY';
    const baseAccounts = createDefaultChartOfAccounts();
    const freshAccounts = isSocietyIndustry ? ensureSocietyAccounts(baseAccounts) : baseAccounts;
    const cleanSocietySettings = isSocietyIndustry
      ? normalizeSocietySettings({
          societyName: companyWithId.name,
          gstApplicable: Boolean(companyWithId.societyGstApplicable ?? companyWithId.gstEnabled),
        })
      : undefined;
    const normalizedCompanyWithId: CompanyDetails = {
      ...companyWithId,
      ...(companyWithId.industryPreset ? { industryType: companyWithId.industryPreset } : {}),
      ...(cleanSocietySettings ? { societyGstApplicable: cleanSocietySettings.gstApplicable } : {}),
    };

    const demoSeedPatch: Partial<AppData> | null = creatingDemoSandbox
      ? buildDemoIndustrySeedPatch(
          (companyWithId.demoIndustryPreset || 'GENERAL_RETAIL') as SellerDemoIndustry,
          normalizedCompanyWithId,
          freshAccounts
        )
      : null;

    const blankCompanyData = buildIsolatedCompanyAppData(
      data,
      normalizedCompanyWithId,
      demoSeedPatch,
      {
        companiesList: updatedList.map(c => c.id === normalizedCompanyWithId.id ? normalizedCompanyWithId : c),
        companiesStores: updatedStores,
        freshAccounts,
        defaultSocietySettings: cleanSocietySettings,
      }
    );
    const blankSnapshot = extractCompanyStoreSnapshot(blankCompanyData);
    blankCompanyData.companiesStores = creatingDemoSandbox
      ? { ...updatedStores }
      : {
          ...updatedStores,
          [newCmpId]: blankSnapshot,
        };

    setActiveCompanyId(newCmpId, uid);
    activeCompanyIdRef.current = newCmpId;
    if (creatingDemoSandbox) {
      saveDemoSandboxStore(newCmpId, blankSnapshot, normalizedCompanyWithId);
    } else {
      saveCompanyStoreToLocalStorage(newCmpId, blankSnapshot, uid);
    }

    const nextProfile = resolveCompanyTaxProfile(companyWithId);
    setActiveNumberFormat(nextProfile.numberFormat);
    const rawSyncedCompanyCfg = buildAppConfigForCompany(loadAppConfig(), companyWithId);
    const createdAllowPos = rawSyncedCompanyCfg.accountingWithoutInventory
      ? false
      : isBarcodePosAllowedForCompany(companyWithId);
    setPosUserDisabled(!createdAllowPos);
    const syncedCompanyCfg: AppConfiguration = {
      ...rawSyncedCompanyCfg,
      enableBarcodePos: createdAllowPos,
      enableRetailBarcodePos: createdAllowPos,
      enableEwayBillEinvoice: true,
    };
    saveAppConfig(syncedCompanyCfg);
    setAppConfig(syncedCompanyCfg);
    if (companyWithId.financialYearStart) {
      setSelectedFYStart(normalizeFYStartDate(companyWithId.financialYearStart));
    }

    const indOpt = getIndustryProfileOption(companyWithId.industryPreset);
    const sandboxDisplayKey = creatingDemoSandbox
      ? getDemoSandboxStorageKey(
          newCmpId,
          normalizedCompanyWithId.demoIndustryPreset || normalizedCompanyWithId.industryPreset,
          normalizedCompanyWithId.demoSandboxKey
        )
      : '';
    const updated = logAuditAction(
      blankCompanyData,
      creatingDemoSandbox ? 'Isolated [DEMO] Company Created' : 'New Company Created',
      creatingDemoSandbox
        ? `Created isolated [DEMO] sandbox (${sandboxDisplayKey}) for ${companyWithId.name}${indOpt ? ` (${indOpt.labelEn})` : ''}`
        : `Created fresh blank dataset for ${companyWithId.name}${indOpt ? ` (${indOpt.labelEn})` : ''} (FY Start: ${companyWithId.financialYearStart || '01-04-2026'}, Books Start: ${companyWithId.booksBeginningFrom || '01-04-2026'})`
    );
    setData(updated);
    saveAppData(updated, uid, { immediate: true, suppressCloudEvent: true, skipCompanyStoreSync: creatingDemoSandbox });
    if (canCloudSync && !creatingDemoSandbox) {
      pushAppDataToCloud(updated).catch(() => {});
    }
    setToastMessage(
      isHindi
        ? `✅ "${companyWithId.name}" तैयार हो गई है${indOpt ? ` — ${indOpt.labelHi} मॉड्यूल ऑटो-सेट हो गए हैं!` : '!'}`
        : `✅ Created "${companyWithId.name}"${indOpt ? ` — ${indOpt.labelEn} modules & defaults auto-configured!` : '!'}`
    );
    setTimeout(() => setToastMessage(null), 4500);
  };

  const handleApplyInPlaceIndustryMode = (
    modeKey: InPlaceIndustryModeKey | string,
    options?: { includeSampleData?: boolean; includeMpGstin?: boolean; navigateToDefaultTab?: boolean }
  ) => {
    const uid = sessionUser?.id || firebaseUser?.uid || null;
    const spec = IN_PLACE_INDUSTRY_SPECS[modeKey] || IN_PLACE_INDUSTRY_SPECS.GENERAL_RETAIL;
    const includeSampleData = options?.includeSampleData !== false;
    const includeMpGstin = options?.includeMpGstin;

    // Clean any old demo sandboxes from localStorage and normalize active company in-place (zero extra company spawned)
    clearAllDemoSandboxStores();
    const cleanBase = stripAllDemoRecords(data);
    const activeId = String(cleanBase.company?.id || (uid ? `cmp_${uid}` : 'cmp_1')).trim() || 'cmp_1';
    const shouldNormalizeToMaster =
      isDemoCompany(cleanBase.company) ||
      !cleanBase.company?.name ||
      /hisabveda/i.test(cleanBase.company.name);

    const baseCompany: CompanyDetails = {
      ...cleanBase.company,
      ...(shouldNormalizeToMaster ? MASTER_COMPANY_DEFAULTS : {}),
      id: activeId,
    };

    const nextCompany: CompanyDetails = {
      ...baseCompany,
      industryPreset: spec.preset,
      industryType: spec.preset,
      businessType:
        spec.preset === 'RESTAURANT_CAFE' || spec.preset === 'HOTEL_RESORT'
          ? 'RESTAURANT'
          : 'GENERAL',
      batchGodownEnabled:
        spec.preset === 'MEDICAL_PHARMACY' ||
        spec.preset === 'MANUFACTURING_PRODUCTION' ||
        spec.preset === 'GENERAL_RETAIL' ||
        modeKey === 'CONSTRUCTION_CONTRACTOR',
      tdsTcsEnabled: true,
      ewayBillEnabled: true,
      ...(includeMpGstin !== undefined
        ? {
            gstEnabled: includeMpGstin,
            gstRegistrationType: includeMpGstin ? 'REGULAR' : 'UNREGISTERED',
            gstin: includeMpGstin ? '23AABCH1234F1Z5' : '',
            pan: includeMpGstin ? 'AABCH1234F' : baseCompany.pan,
          }
        : {}),
      ...(spec.preset === 'HOUSING_SOCIETY'
        ? { societyGstApplicable: Boolean(includeMpGstin ?? baseCompany.gstEnabled) }
        : {}),
      isConfigured: true,
      isDemoCompany: undefined,
      demoIndustryPreset: undefined,
      demoSandboxKey: undefined,
    };

    const isSociety = spec.preset === 'HOUSING_SOCIETY';
    const baseAccounts =
      cleanBase.accounts && cleanBase.accounts.length > 0
        ? cleanBase.accounts
        : createDefaultChartOfAccounts();
    const freshAccounts = isSociety ? ensureSocietyAccounts(baseAccounts) : baseAccounts;

    // Build updated F12 config while keeping Tax Invoice, Barcode POS & e-Way JSON tools active
    const presetConfig = applyIndustryPreset(loadAppConfig(), spec.preset);
    const nextConfig: AppConfiguration = {
      ...presetConfig,
      ...(spec.configOverrides || {}),
      enableBarcodePos: true,
      enableRetailBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
      accountingWithoutInventory: false,
    };
    saveAppConfig(nextConfig);
    setAppConfig(nextConfig);

    // Keep only unique non-demo companies (or single master company) and update active company in-place
    const filteredList = (cleanBase.companiesList || [nextCompany]).filter(
      (c) => !isDemoCompany(c) || c.id === activeId
    );
    const updatedCompaniesList =
      filteredList.length > 0
        ? filteredList.map((c) => (c.id === activeId || c.name === nextCompany.name ? nextCompany : c))
        : [nextCompany];

    let nextAppData: AppData = {
      ...cleanBase,
      company: nextCompany,
      companiesList: updatedCompaniesList,
      accounts: freshAccounts,
      ...(isSociety
        ? {
            societySettings: normalizeSocietySettings({
              ...(cleanBase.societySettings || {}),
              societyName: nextCompany.name,
              gstApplicable: Boolean(nextCompany.societyGstApplicable ?? nextCompany.gstEnabled),
            }),
          }
        : {}),
    };

    if (includeSampleData) {
      if (spec.usePackageSeed) {
        const pkgRes = switchIndustryDemoData(nextAppData, spec.preset);
        nextAppData = {
          ...pkgRes.nextData,
          company: nextCompany,
          companiesList: updatedCompaniesList,
        };
      } else {
        const seedCompanyArg: CompanyDetails = {
          ...nextCompany,
          gstEnabled: true,
          gstRegistrationType: 'REGULAR',
        };
        const rawPatch = buildDemoIndustrySeedPatch(spec.seedIndustry, seedCompanyArg, freshAccounts);
        const taggedPatch = tagDemoSeedPatch(rawPatch);
        const mergedGodowns = ensureGodowns(
          Array.from(
            new Map(
              [...(nextAppData.godowns || []), ...(taggedPatch.godowns || [])]
                .filter((g) => g && g.id)
                .map((g) => [g.id, g])
            ).values()
          )
        );
        nextAppData = {
          ...nextAppData,
          godowns: mergedGodowns,
          items: [...(taggedPatch.items || []), ...(nextAppData.items || [])],
          itemBatches: [...(taggedPatch.itemBatches || []), ...(nextAppData.itemBatches || [])],
          serialNumbers: [...(taggedPatch.serialNumbers || []), ...(nextAppData.serialNumbers || [])],
          stockTransfers: [...(taggedPatch.stockTransfers || []), ...(nextAppData.stockTransfers || [])],
          parties: [...(taggedPatch.parties || []), ...(nextAppData.parties || [])],
          invoices: [...(taggedPatch.invoices || []), ...(nextAppData.invoices || [])],
          purchaseInvoices: [...(taggedPatch.purchaseInvoices || []), ...(nextAppData.purchaseInvoices || [])],
          employees: [...(taggedPatch.employees || []), ...(nextAppData.employees || [])],
          vouchers: [...(taggedPatch.vouchers || []), ...(nextAppData.vouchers || [])],
          ...(taggedPatch.schoolSettings ? { schoolSettings: taggedPatch.schoolSettings } : {}),
          schoolClasses: [...(taggedPatch.schoolClasses || []), ...(nextAppData.schoolClasses || [])],
          schoolStudents: [...(taggedPatch.schoolStudents || []), ...(nextAppData.schoolStudents || [])],
          schoolFeeDemands: [...(taggedPatch.schoolFeeDemands || []), ...(nextAppData.schoolFeeDemands || [])],
          schoolFeeReceipts: [...(taggedPatch.schoolFeeReceipts || []), ...(nextAppData.schoolFeeReceipts || [])],
          schoolCertificates: [...(taggedPatch.schoolCertificates || []), ...(nextAppData.schoolCertificates || [])],
          ...(taggedPatch.societySettings
            ? {
                societySettings: normalizeSocietySettings({
                  ...taggedPatch.societySettings,
                  societyName: nextCompany.name,
                  gstApplicable: Boolean(nextCompany.societyGstApplicable ?? nextCompany.gstEnabled),
                }),
              }
            : {}),
          societyWings: [...(taggedPatch.societyWings || []), ...(nextAppData.societyWings || [])],
          societyUnits: [...(taggedPatch.societyUnits || []), ...(nextAppData.societyUnits || [])],
          societyMaintenanceHeads: [
            ...(taggedPatch.societyMaintenanceHeads || []),
            ...(nextAppData.societyMaintenanceHeads || []),
          ],
          societyHeads: [...(taggedPatch.societyHeads || []), ...(nextAppData.societyHeads || [])],
          societyBills: [...(taggedPatch.societyBills || []), ...(nextAppData.societyBills || [])],
          societyReceipts: [...(taggedPatch.societyReceipts || []), ...(nextAppData.societyReceipts || [])],
        };
      }
    }

    const audited = logAuditAction(
      nextAppData,
      'In-Place Industry Mode Switched',
      `Switched ${nextCompany.name} in-place to ${spec.titleEn}${includeSampleData ? ' (with sample preview)' : ' (badges & fields only)'}`
    );
    setData(audited);
    saveAppData(audited, uid, { immediate: true });
    if (options?.navigateToDefaultTab !== false) {
      setActiveTab(spec.defaultTab);
    }
    setToastMessage(
      isHindi
        ? `✅ "${nextCompany.name}" अब "${spec.titleHi}" मोड में सक्रिय है!`
        : `✅ "${nextCompany.name}" switched in-place to ${spec.titleEn}!`
    );
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleLaunchQuickIndustryDemo = (
    industry: string,
    includeMpGstin: boolean,
    includeSampleData = true
  ) => {
    if (!isSuperAdmin) return;
    handleApplyInPlaceIndustryMode(industry, {
      includeSampleData,
      includeMpGstin,
      navigateToDefaultTab: true,
    });
  };

  const handleResetDemoCompany = (targetCmp: CompanyDetails) => {
    if (!isSuperAdmin) return;
    if (isDemoCompany(targetCmp) && targetCmp.id) {
      removeDemoSandboxStore(targetCmp.id, targetCmp);
    }
    const modeKey = (targetCmp.demoIndustryPreset || targetCmp.industryPreset || 'GENERAL_RETAIL') as string;
    handleApplyInPlaceIndustryMode(modeKey, {
      includeSampleData: true,
      includeMpGstin: false,
      navigateToDefaultTab: false,
    });
  };

  const handleDeleteCompany = (companyId: string) => {
    if (!requirePermission(rbac.canManageCompanies, 'कंपनी डिलीट करना', 'delete companies')) return;
    const uid = sessionUser?.id || firebaseUser?.uid || null;
    const canCloudSync = Boolean(
      storageMode !== 'local' &&
        firebaseUser &&
        isEmailVerified &&
        !isFirestoreQuotaPaused()
    );
    flushPendingAppDataSave();
    const list = data.companiesList && data.companiesList.length > 0 ? data.companiesList : [data.company];
    if (list.length <= 1) {
      showErrorToast(
        isHindi
          ? 'कम से कम एक सक्रिय कंपनी रहना आवश्यक है।'
          : 'At least one company profile must remain active.'
      );
      return;
    }

    const deletedTarget = list.find(c => c.id === companyId || c.name === companyId);
    const deletedIsDemo = isDemoCompany(deletedTarget);
    const updatedList = list.filter(c => c.id !== companyId && c.name !== companyId);
    const stores = { ...(data.companiesStores || {}) };
    delete stores[companyId];
    if (deletedIsDemo) {
      removeDemoSandboxStore(companyId, deletedTarget);
    } else {
      removeCompanyStoreFromLocalStorage(companyId, uid);
      if (canCloudSync) {
        deleteCompanyStoreFromCloud(companyId).catch(() => {});
      }
    }

    const deletingActive = data.company.id === companyId || data.company.name === companyId;
    let updatedData: AppData;

    if (deletingActive && updatedList.length > 0) {
      clearTransientCompanyViewState();
      const nextCmp = updatedList[0];
      const nextKey = nextCmp.id || 'cmp_1';
      const nextStore = isDemoCompany(nextCmp)
        ? loadDemoSandboxStore(nextKey, nextCmp)
        : (loadCompanyStoreFromLocalStorage(nextKey, uid) || stores[nextKey] || null);
      const isNextSociety = (nextCmp.industryPreset || nextCmp.industryType) === 'HOUSING_SOCIETY';
      const freshAccounts = isNextSociety
        ? ensureSocietyAccounts(createDefaultChartOfAccounts())
        : createDefaultChartOfAccounts();

      setActiveCompanyId(nextKey, uid);
      activeCompanyIdRef.current = nextKey;

      const isolatedNext = buildIsolatedCompanyAppData(
        data,
        { ...nextCmp, id: nextKey },
        nextStore,
        {
          companiesList: updatedList,
          companiesStores: stores,
          freshAccounts,
        }
      );

      updatedData = logAuditAction(
        isolatedNext,
        'Active Company Deleted & Switched',
        `Deleted company ${companyId} and switched active workspace to ${nextCmp.name}`
      );
    } else {
      updatedData = logAuditAction(
        {
          ...data,
          companiesList: updatedList,
          companiesStores: stores
        },
        'Company Deleted',
        `Deleted company profile ${companyId}`
      );
    }

    setData(updatedData);
    saveAppData(updatedData, uid, { immediate: true });
    setToastMessage(
      isHindi
        ? '🗑️ कंपनी सफलतापूर्वक डिलीट कर दी गई है!'
        : '🗑️ Company deleted cleanly!'
    );
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleShiftFinancialYear = (newFYStart: string) => {
    if (!requirePermission(rbac.canManageCompanies, 'वित्तीय वर्ष बदलना (Year Shift)', 'shift company financial year')) return;
    const uid = sessionUser?.id || firebaseUser?.uid || null;
    const canCloudSync = Boolean(
      storageMode !== 'local' &&
        firebaseUser &&
        isEmailVerified &&
        !isFirestoreQuotaPaused()
    );
    flushPendingAppDataSave();
    const { newCompany, newAccounts, newParties } = performFinancialYearShift(data, newFYStart);

    const stores = data.companiesStores || {};
    const currentCmpId = String(data.company.id || (uid ? `cmp_${uid}` : 'cmp_1')).trim();
    const outgoingSnapshot = extractCompanyStoreSnapshot(data);
    saveCompanyStoreToLocalStorage(currentCmpId, outgoingSnapshot, uid);

    const updatedStores: { [companyId: string]: Partial<AppData> } = {
      ...stores,
      [currentCmpId]: outgoingSnapshot,
    };

    const outgoingFlushedData: AppData = {
      ...data,
      company: { ...data.company, id: currentCmpId },
      companiesStores: updatedStores,
    };
    saveAppData(outgoingFlushedData, uid, {
      immediate: true,
      suppressCloudEvent: true,
      skipCompanyStoreSync: true,
    });
    if (canCloudSync) {
      pushAppDataToCloud(outgoingFlushedData).catch(() => {});
    }

    clearTransientCompanyViewState();
    const newCmpId = newCompany.id;
    const list = data.companiesList || [{ ...data.company, id: currentCmpId }];
    const updatedList = [...list, newCompany];

    // Create New FY AppData with carried forward Accounts, Parties, Stock Items
    const newFyAppData: AppData = buildIsolatedCompanyAppData(
      data,
      newCompany,
      {
        accounts: newAccounts,
        accountGroups: data.accountGroups,
        items: data.items,
        parties: newParties,
        godowns: data.godowns || [],
        itemBatches: data.itemBatches || [],
        serialNumbers: data.serialNumbers || [],
        stockTransfers: data.stockTransfers || [],
        employees: data.employees || [],
        societySettings: data.societySettings,
        societyWings: data.societyWings || [],
        societyUnits: data.societyUnits || [],
        societyMaintenanceHeads: data.societyMaintenanceHeads || [],
        societyHeads: data.societyHeads || data.societyMaintenanceHeads || [],
      },
      {
        companiesList: updatedList,
        companiesStores: updatedStores,
        freshAccounts: newAccounts,
      }
    );
    const newFySnapshot = extractCompanyStoreSnapshot(newFyAppData);
    newFyAppData.companiesStores = {
      ...updatedStores,
      [newCmpId]: newFySnapshot,
    };

    setActiveCompanyId(newCmpId, uid);
    activeCompanyIdRef.current = newCmpId;
    saveCompanyStoreToLocalStorage(newCmpId, newFySnapshot, uid);

    const updated = logAuditAction(
      newFyAppData,
      'Financial Year Shifted',
      `Shifted to new Financial Year starting ${newFYStart} for ${newCompany.name}. Carried forward ${newParties.length} parties and ${newAccounts.length} ledgers.`
    );
    setData(updated);
    saveAppData(updated, uid, { immediate: true, suppressCloudEvent: true });
    if (canCloudSync) {
      pushAppDataToCloud(updated).catch(() => {});
    }
    setSelectedFYStart(normalizeFYStartDate(newFYStart));
  };

  // Handler: Switch active operator profile without overwriting verified Firebase Auth sessionUser
  const handleSwitchUser = (user: UserProfile, customAction?: string, customDetails?: string) => {
    const cleanUser = sanitizePlainUserProfile(user, {
      id: sessionUser?.id || activeUser?.id || 'usr_admin',
      name: data.company?.name || 'Owner / Admin',
      role: 'ADMIN',
      email: sessionUser?.email || data.company?.email || '',
      pin: '',
    });
    if (!cleanUser) return;

    setActiveUser(cleanUser);
    try {
      const updatedData = logAuditAction(
        { ...data, activeUser: cleanUser },
        customAction || 'Active User Switched',
        customDetails || `Switched active operator to ${cleanUser.name} (${cleanUser.role})`,
        cleanUser.name
      );
      setData(updatedData);
      if (sessionUser?.id) {
        saveAppData(updatedData, sessionUser.id);
      }
    } catch (err) {
      console.warn('Operator switch persistence notice:', err);
      setData((prev) => ({ ...prev, activeUser: cleanUser }));
    }
  };

  // Handler: Save Debit / Credit Note
  const handleSaveDebitCreditNote = (note: DebitCreditNote) => {
    if (!requirePermission(rbac.canCreateEditVouchers, 'डेबिट/क्रेडिट नोट सेव करना', 'create or edit Debit/Credit Notes')) return;
    if (!note.noteNumber || !note.noteNumber.trim()) {
      showErrorToast(isHindi ? 'नोट नंबर आवश्यक है।' : 'Debit/Credit Note number is required.');
      return;
    }
    if (!isDateInFinancialYear(note.date, selectedFYStart)) {
      showErrorToast(
        isHindi
          ? `तिथि अमान्य (${note.date}): डेबिट/क्रेडिट नोट सक्रिय वित्तीय वर्ष ${activeFyRange.label} के भीतर होना चाहिए।`
          : `Invalid date (${note.date}): Note date must fall within active ${activeFyRange.label} (${activeFyRange.displayRange}).`
      );
      return;
    }
    const appConfig = loadAppConfig();
    if (isDateLockedByBooksLock(note.date, appConfig.booksLockDate)) {
      showErrorToast(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं: ${appConfig.booksLockDate} या उससे पहले की तिथि में नोट सेव नहीं किया जा सकता।`
          : `Books Locked: Notes dated on or before ${appConfig.booksLockDate} are frozen in Settings.`
      );
      return;
    }
    if ((note.grandTotal || 0) <= 0) {
      showErrorToast(isHindi ? 'डेबिट/क्रेडिट नोट राशि 0 से अधिक होनी चाहिए।' : 'Note Grand Total must be greater than zero.');
      return;
    }

    const subtotalVal = Math.round((Number(note.subtotal) || 0) * 100) / 100;
    const discountVal = Math.round(Math.max(0, Number(note.totalDiscount) || 0) * 100) / 100;
    const netTaxableVal = Math.max(0, Math.round((subtotalVal - discountVal) * 100) / 100);
    const gstVal = Math.round(((Number(note.cgstAmount) || 0) + (Number(note.sgstAmount) || 0) + (Number(note.igstAmount) || 0)) * 100) / 100;
    let roundOffVal = Math.round((Number(note.roundOff) || 0) * 100) / 100;
    const grandTotalVal = Math.round((Number(note.grandTotal) || 0) * 100) / 100;

    // Auto-route sub-rupee remainder to Round Off ledger if residual is < ₹1
    const baseDr = note.type === 'CREDIT_NOTE' ? subtotalVal + gstVal : grandTotalVal + discountVal;
    const baseCr = note.type === 'CREDIT_NOTE' ? grandTotalVal + discountVal : subtotalVal + gstVal;
    const currentDr = baseDr + (note.type === 'CREDIT_NOTE' ? (roundOffVal < 0 ? Math.abs(roundOffVal) : 0) : (roundOffVal > 0 ? roundOffVal : 0));
    const currentCr = baseCr + (note.type === 'CREDIT_NOTE' ? (roundOffVal > 0 ? roundOffVal : 0) : (roundOffVal < 0 ? Math.abs(roundOffVal) : 0));
    const autoAdj = getAutoRoundOffAdjustment(currentDr, currentCr);
    if (autoAdj) {
      const signedDelta = note.type === 'CREDIT_NOTE'
        ? (autoAdj.credit > 0 ? autoAdj.credit : -autoAdj.debit)
        : (autoAdj.debit > 0 ? autoAdj.debit : -autoAdj.credit);
      roundOffVal = Math.round((roundOffVal + signedDelta) * 100) / 100;
    }

    const finalDr = Math.round((baseDr + (note.type === 'CREDIT_NOTE' ? (roundOffVal < 0 ? Math.abs(roundOffVal) : 0) : (roundOffVal > 0 ? roundOffVal : 0))) * 100) / 100;
    const finalCr = Math.round((baseCr + (note.type === 'CREDIT_NOTE' ? (roundOffVal > 0 ? roundOffVal : 0) : (roundOffVal < 0 ? Math.abs(roundOffVal) : 0))) * 100) / 100;
    if (Math.abs(finalDr - finalCr) >= 0.001 || Math.abs(netTaxableVal + gstVal + roundOffVal - grandTotalVal) >= 0.001) {
      showErrorToast(
        isHindi
          ? `डबल-एंट्री असंतुलित है (Dr: ${finalDr.toFixed(2)}, Cr: ${finalCr.toFixed(2)})। कृपया नोट का कुल जोड़ जाँचें।`
          : `Double-Entry Unbalanced on Note (Dr: ${finalDr.toFixed(2)}, Cr: ${finalCr.toFixed(2)}). Please verify subtotal, discount & tax.`
      );
      return;
    }

    const normalizedNote: DebitCreditNote = {
      ...note,
      subtotal: subtotalVal,
      totalDiscount: discountVal,
      roundOff: roundOffVal,
      grandTotal: grandTotalVal,
    };

    const existing = data.debitCreditNotes || [];
    if (existing.some(n => n.id !== normalizedNote.id && n.noteNumber.trim().toLowerCase() === normalizedNote.noteNumber.trim().toLowerCase())) {
      showErrorToast(isHindi ? `नोट नंबर "${normalizedNote.noteNumber}" पहले से मौजूद है।` : `Duplicate Note Number "${normalizedNote.noteNumber}" already exists.`);
      return;
    }
    const isExistingNote = existing.some(n => n.id === normalizedNote.id);
    const updatedNotes = isExistingNote
      ? existing.map(n => (n.id === normalizedNote.id ? normalizedNote : n))
      : [normalizedNote, ...existing];
    const updatedData = logAuditAction(
      { ...data, debitCreditNotes: updatedNotes },
      normalizedNote.type === 'CREDIT_NOTE' ? (isExistingNote ? 'Credit Note Updated' : 'Credit Note Created') : (isExistingNote ? 'Debit Note Updated' : 'Debit Note Created'),
      `${isExistingNote ? 'Updated' : 'Created'} ${normalizedNote.type} #${normalizedNote.noteNumber} for ${normalizedNote.partyName} (₹${(normalizedNote.grandTotal || 0).toLocaleString('en-IN')})`
    );
    saveAppData(updatedData, sessionUser?.id);
    setData(updatedData);
  };

  // Handler: Delete Invoice (Restores Stock Quantities)
  const handleDeleteInvoice = (invId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'सेल इनवॉइस डिलीट करना', 'delete sales invoices')) return;
    const targetInv = data.invoices.find(i => i.id === invId);
    const appConfig = loadAppConfig();
    if (targetInv && isDateLockedByBooksLock(targetInv.date, appConfig.booksLockDate)) {
      showErrorToast(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं (${appConfig.booksLockDate}): लॉक अवधि का इनवॉइस डिलीट नहीं किया जा सकता।`
          : `Books Locked (${appConfig.booksLockDate}): Cannot delete locked-period invoice.`
      );
      return;
    }
    setData(prev => {
      const inv = prev.invoices.find(i => i.id === invId);
      let updatedInvoices = prev.invoices.filter(i => i.id !== invId);

      // If deleting a Tax Invoice that was converted from a Delivery Challan, reopen the Challan
      if (inv?.sourceChallanId) {
        updatedInvoices = updatedInvoices.map((i) =>
          i.id === inv.sourceChallanId
            ? {
                ...i,
                deliveryStatus: 'Delivered',
                convertedToInvoiceId: undefined,
                convertedToInvoiceNumber: undefined,
              }
            : i
        );
      }

      const skipRestore = Boolean(inv?.skipStockDeduction);

      const res = skipRestore
        ? { items: prev.items, itemBatches: prev.itemBatches || [] }
        : applySalesInvoiceStockAndBatchChanges({
            items: prev.items,
            batches: prev.itemBatches || [],
            godowns: prev.godowns,
            previousInvoice: inv || null,
            nextInvoice: null,
          });

      const updatedSerials = skipRestore
        ? (prev.serialNumbers || [])
        : applySalesInvoiceSerialChanges({
            serialNumbers: prev.serialNumbers || [],
            items: res.items,
            previousInvoice: inv || null,
            nextInvoice: null,
          });

      const updatedData = logAuditAction(
        {
          ...prev,
          invoices: updatedInvoices,
          items: res.items,
          itemBatches: res.itemBatches,
          serialNumbers: updatedSerials,
        },
        'Sales Invoice Deleted',
        `Deleted invoice ${inv?.invoiceNumber || invId} for ${inv?.partyName || 'Unknown Party'} [${skipRestore ? 'Converted Invoice / Stock Untouched' : 'Stock & Batch Restored'}]`,
        activeUser?.name || effectiveRole || 'Admin',
        inv
          ? {
              entityType: 'SALES_INVOICE',
              entityId: inv.id,
              entityNumber: inv.invoiceNumber,
              deletedSnapshot: inv,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handleDeleteBatchInvoices = (invIds: string[]) => {
    if (!requirePermission(rbac.canDeleteRecords, 'बल्क इनवॉइस डिलीट करना', 'bulk delete sales invoices')) return;
    if (!invIds || invIds.length === 0) return;
    const appConfig = loadAppConfig();
    const idSet = new Set(invIds);
    const hasLocked = data.invoices.some(i => idSet.has(i.id) && isDateLockedByBooksLock(i.date, appConfig.booksLockDate));
    if (hasLocked) {
      showErrorToast(
        isHindi
          ? `चयनित इनवॉइस में लॉक अवधि (${appConfig.booksLockDate} तक) के बिल शामिल हैं, जिन्हें डिलीट नहीं किया जा सकता।`
          : `Selection contains locked-period invoices (on/before ${appConfig.booksLockDate}) which cannot be deleted.`
      );
      return;
    }
    setData(prev => {
      const deletedInvoices = prev.invoices.filter(i => idSet.has(i.id));
      const reopenedChallanIds = new Set(
        deletedInvoices
          .map(i => i.sourceChallanId)
          .filter((id): id is string => Boolean(id))
      );
      const updatedInvoices = prev.invoices
        .filter(i => !idSet.has(i.id))
        .map(i =>
          reopenedChallanIds.has(i.id)
            ? {
                ...i,
                deliveryStatus: 'Delivered' as const,
                convertedToInvoiceId: undefined,
                convertedToInvoiceNumber: undefined,
              }
            : i
        );

      let curItems = prev.items;
      let curBatches = prev.itemBatches || [];
      let curSerials = prev.serialNumbers || [];
      deletedInvoices.forEach(inv => {
        if (inv.skipStockDeduction) return;
        const res = applySalesInvoiceStockAndBatchChanges({
          items: curItems,
          batches: curBatches,
          godowns: prev.godowns,
          previousInvoice: inv,
          nextInvoice: null,
        });
        curItems = res.items;
        curBatches = res.itemBatches;
        curSerials = applySalesInvoiceSerialChanges({
          serialNumbers: curSerials,
          items: curItems,
          previousInvoice: inv,
          nextInvoice: null,
        });
      });

      let updatedData: AppData = {
        ...prev,
        invoices: updatedInvoices,
        items: curItems,
        itemBatches: curBatches,
        serialNumbers: curSerials,
      };
      const actorName = activeUser?.name || effectiveRole || 'Admin';
      if (deletedInvoices.length === 0) {
        updatedData = logAuditAction(
          updatedData,
          'Sales Invoices Deleted',
          `Deleted ${invIds.length} sales invoices in bulk [Converted invoices skipped stock restore]`,
          actorName
        );
      } else {
        for (const delInv of deletedInvoices) {
          updatedData = logAuditAction(
            updatedData,
            'Sales Invoice Deleted',
            `Deleted invoice ${delInv.invoiceNumber} for ${delInv.partyName || 'Unknown Party'} (Bulk delete) [${delInv.skipStockDeduction ? 'Converted Invoice / Stock Untouched' : 'Stock & Batch Restored'}]`,
            actorName,
            {
              entityType: 'SALES_INVOICE',
              entityId: delInv.id,
              entityNumber: delInv.invoiceNumber,
              deletedSnapshot: delInv,
            }
          );
        }
      }
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  // Handler: Record Invoice Payment
  const handleRecordInvoicePayment = (
    invId: string,
    amount: number,
    paymentMode: string = 'CASH',
    paymentAccountId?: string
  ) => {
    if (!requirePermission(rbac.canCreateEditTransactions, 'इनवॉइस भुगतान दर्ज करना', 'record invoice payments')) return;
    if (!(amount > 0)) return;
    const targetInv = data.invoices.find(i => i.id === invId);
    if (targetInv?.invoiceType === 'DELIVERY_CHALLAN') {
      showErrorToast(
        isHindi
          ? 'डिलीवरी चालान पर सीधा भुगतान दर्ज नहीं किया जा सकता — पहले इसे टैक्स इनवॉइस में बदलें।'
          : 'Cannot record payment on a Delivery Challan. Convert it to a Tax Invoice first.'
      );
      return;
    }
    setData(prev => {
      const updatedInvoices = prev.invoices.map(inv => {
        if (inv.id !== invId) return inv;
        const prevPaid = Math.max(0, Number(inv.amountPaid) || 0);
        const newPaid = Math.min(inv.grandTotal, Math.round((prevPaid + amount) * 100) / 100);
        const newStatus = newPaid >= inv.grandTotal - 0.01 ? 'PAID' : newPaid > 0 ? 'PARTIAL' : 'UNPAID';
        const isCashMode = (paymentMode || 'CASH').trim().toUpperCase() === 'CASH';

        let nextBreakdown = inv.paymentBreakdown ? { ...inv.paymentBreakdown } : undefined;
        let nextPaymentAccountId = paymentAccountId || inv.paymentAccountId;
        let nextPaymentMode = paymentMode || inv.paymentMode || 'CASH';

        if (prevPaid > 0.001) {
          if (!nextBreakdown) {
            const prevCashMode = (inv.paymentMode || 'CASH').trim().toUpperCase() === 'CASH';
            nextBreakdown = {
              cash: prevCashMode ? prevPaid : 0,
              upi: prevCashMode ? 0 : prevPaid,
              card: 0,
              credit: Math.max(0, Math.round((inv.grandTotal - prevPaid) * 100) / 100),
            };
          }
          if (isCashMode) {
            nextBreakdown.cash = Math.round(((nextBreakdown.cash || 0) + amount) * 100) / 100;
          } else {
            nextBreakdown.upi = Math.round(((nextBreakdown.upi || 0) + amount) * 100) / 100;
            if (paymentAccountId) nextPaymentAccountId = paymentAccountId;
          }
          nextBreakdown.credit = Math.max(0, Math.round((inv.grandTotal - newPaid) * 100) / 100);
          if (nextBreakdown.cash > 0 && (nextBreakdown.upi > 0 || nextBreakdown.card > 0)) {
            nextPaymentMode = 'SPLIT';
          }
        }

        return {
          ...inv,
          amountPaid: newPaid,
          status: newStatus as any,
          paymentMode: nextPaymentMode,
          paymentAccountId: nextPaymentAccountId,
          paymentBreakdown: nextBreakdown,
        };
      });

      const inv = prev.invoices.find(i => i.id === invId);
      const nextInv = updatedInvoices.find(i => i.id === invId);
      const updatedData = logAuditAction(
        { ...prev, invoices: updatedInvoices },
        'Payment Received',
        `Recorded payment of ${amount} via ${paymentMode} (${paymentAccountId || 'auto ledger'}) for Invoice ${inv?.invoiceNumber}`,
        activeUser?.name || effectiveRole || 'Admin',
        inv && nextInv
          ? {
              entityType: 'SALES_INVOICE',
              entityId: nextInv.id,
              entityNumber: nextInv.invoiceNumber,
              previousData: inv,
              updatedData: nextInv,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  // Handler: Record Vendor Purchase Bill Payment
  const handleRecordPurchasePayment = (
    billId: string,
    amount: number,
    paymentMode: string = 'CASH',
    paymentAccountId?: string
  ) => {
    if (!requirePermission(rbac.canCreateEditVouchers || rbac.canCreateEditTransactions, 'खरीद बिल भुगतान दर्ज करना', 'record vendor purchase payments')) return;
    if (!(amount > 0)) return;
    setData(prev => {
      const updatedPurchases = (prev.purchaseInvoices || []).map(bill => {
        if (bill.id !== billId) return bill;
        const prevPaid = Math.max(0, Number(bill.amountPaid) || 0);
        const newPaid = Math.min(bill.grandTotal, Math.round((prevPaid + amount) * 100) / 100);
        const newStatus = newPaid >= bill.grandTotal - 0.01 ? 'PAID' : newPaid > 0 ? 'PARTIAL' : 'UNPAID';
        return {
          ...bill,
          amountPaid: newPaid,
          status: newStatus as any,
          paymentMode: paymentMode || bill.paymentMode || 'CASH',
          paymentAccountId: paymentAccountId || bill.paymentAccountId,
        };
      });

      const bill = (prev.purchaseInvoices || []).find(b => b.id === billId);
      const nextBill = updatedPurchases.find(b => b.id === billId);
      const updatedData = logAuditAction(
        { ...prev, purchaseInvoices: updatedPurchases },
        'Vendor Payment Recorded',
        `Recorded vendor payment of ${amount} via ${paymentMode} (${paymentAccountId || 'auto ledger'}) for Purchase Bill ${bill?.billNumber}`,
        activeUser?.name || effectiveRole || 'Admin',
        bill && nextBill
          ? {
              entityType: 'PURCHASE_BILL',
              entityId: nextBill.id,
              entityNumber: nextBill.billNumber,
              previousData: bill,
              updatedData: nextBill,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  // Handler: Save Voucher (Enforces all Double-Entry & Voucher-Type Golden Rules)
  const handleSaveVoucher = (v: Voucher) => {
    if (!requirePermission(rbac.canCreateEditVouchers, 'वाउचर पोस्ट/संपादित करना', 'create or edit accounting vouchers')) return;
    const appConfig = loadAppConfig();
    const normalizedVoucher = normalizeVoucherWithRoundOff(v, data.accounts);
    const isExisting = data.vouchers.some(x => x.id === normalizedVoucher.id);
    if (!requireActiveLicenseForEntry(isExisting)) return;
    const validation = validateVoucherAccountingRules(
      normalizedVoucher,
      data,
      selectedFYStart,
      appConfig,
      isExisting ? normalizedVoucher.id : undefined
    );
    if (!validation.valid) {
      const firstErr = validation.errors[0];
      showErrorToast(isHindi ? firstErr.hi : firstErr.en);
      return;
    }

    setData(prev => {
      const existingIdx = prev.vouchers.findIndex(x => x.id === normalizedVoucher.id);
      const oldVoucher = existingIdx >= 0 ? prev.vouchers[existingIdx] : null;
      let updatedVouchers = [...prev.vouchers];
      if (existingIdx >= 0) {
        updatedVouchers[existingIdx] = normalizedVoucher;
      } else {
        updatedVouchers = [normalizedVoucher, ...prev.vouchers];
      }
      const updated = logAuditAction(
        { ...prev, vouchers: updatedVouchers },
        existingIdx >= 0 ? 'Voucher Updated' : 'Voucher Posted',
        `${existingIdx >= 0 ? 'Updated' : 'Posted'} ${normalizedVoucher.type} voucher ${normalizedVoucher.voucherNumber} (Amount: ${normalizedVoucher.totalAmount}) by ${activeUser.name}`,
        activeUser?.name || effectiveRole || 'Admin',
        oldVoucher
          ? {
              entityType: 'VOUCHER',
              entityId: normalizedVoucher.id,
              entityNumber: normalizedVoucher.voucherNumber,
              previousData: oldVoucher,
              updatedData: normalizedVoucher,
            }
          : undefined
      );
      saveAppData(updated, sessionUser?.id);
      return updated;
    });
    setShowJournalModal(false);
    setShowPaymentModal(false);
    setShowReceiptModal(false);
    setShowContraModal(false);
    setEditingVoucher(null);
  };

  const handleEditVoucher = (vch: Voucher) => {
    if (!requirePermission(rbac.canCreateEditVouchers, 'वाउचर संपादित करना', 'edit accounting vouchers')) return;
    setEditingVoucher(vch);
    if (vch.type === 'PAYMENT') setShowPaymentModal(true);
    else if (vch.type === 'RECEIPT') setShowReceiptModal(true);
    else if (vch.type === 'CONTRA') setShowContraModal(true);
    else setShowJournalModal(true);
  };

  const handleBulkReclassifyVouchers = (voucherIds: string[], newCounterAccountId: string) => {
    if (!requirePermission(rbac.canBulkReclassify, 'बल्क लेज़र रीक्लासिफिकेशन', 'bulk reclassify voucher ledgers')) return;
    if (!voucherIds || voucherIds.length === 0) return;
    const appConfig = loadAppConfig();
    const targetAcc = data.accounts.find(a => a.id === newCounterAccountId);
    if (!targetAcc || targetAcc.isGroup) {
      showErrorToast(isHindi ? 'कृपया एक मान्य लेजर खाता चुनें (ग्रुप शीर्षक नहीं)।' : 'Please select a valid leaf ledger account.');
      return;
    }
    if (isCashOrBankLedger(targetAcc)) {
      showErrorToast(
        isHindi
          ? 'लेखांकन नियम: काउंटर-लेजर रीक्लासिफिकेशन में कैश या बैंक खाता नहीं चुना जा सकता।'
          : 'Accounting Rule: Cash or Bank ledgers cannot be assigned as general counter-ledgers.'
      );
      return;
    }

    const idSet = new Set(voucherIds);
    const hasLocked = data.vouchers.some(v => idSet.has(v.id) && isDateLockedByBooksLock(v.date, appConfig.booksLockDate));
    if (hasLocked) {
      showErrorToast(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं (${appConfig.booksLockDate} तक): लॉक अवधि के वाउचर नहीं बदले जा सकते।`
          : `Books Locked (on/before ${appConfig.booksLockDate}): Cannot modify locked-period vouchers.`
      );
      return;
    }

    setData(prev => {
      const updatedVouchers = prev.vouchers.map(v => {
        if (!idSet.has(v.id)) return v;
        // Contra vouchers only involve Cash/Bank accounts, skip changing them to non-Cash/Bank
        if (v.type === 'CONTRA') return v;

        const updatedEntries = (Array.isArray(v?.entries) ? v.entries : []).map(entry => {
          const entryAcc = prev.accounts.find(a => a.id === entry.accountId);
          const isMoneyAcc = entryAcc ? isCashOrBankLedger(entryAcc) : false;
          if (!isMoneyAcc || entry.accountId === 'acc_suspense' || entry.accountName?.toLowerCase().includes('suspense')) {
            return {
              ...entry,
              accountId: targetAcc.id,
              accountCode: targetAcc.code,
              accountName: targetAcc.name
            };
          }
          return entry;
        });

        return {
          ...v,
          entries: updatedEntries
        };
      });

      return logAuditAction(
        { ...prev, vouchers: updatedVouchers },
        'Vouchers Bulk Reclassified',
        `Reclassified selected vouchers counter-ledger to ${targetAcc.code} - ${targetAcc.name}`
      );
    });
  };

  // Handler: Delete Voucher
  const handleDeleteVoucher = (vId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'वाउचर डिलीट करना', 'delete accounting vouchers')) return;
    const appConfig = loadAppConfig();
    const target = data.vouchers.find(x => x.id === vId);
    if (target && isDateLockedByBooksLock(target.date, appConfig.booksLockDate)) {
      showErrorToast(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं (${appConfig.booksLockDate}): लॉक अवधि का वाउचर डिलीट नहीं किया जा सकता।`
          : `Books Locked (${appConfig.booksLockDate}): Cannot delete locked-period voucher.`
      );
      return;
    }
    setData(prev => {
      const v = prev.vouchers.find(x => x.id === vId);
      const updatedVouchers = prev.vouchers.filter(x => x.id !== vId);
      const updatedData = logAuditAction(
        { ...prev, vouchers: updatedVouchers },
        'Voucher Deleted',
        `Deleted ${v?.type} voucher ${v?.voucherNumber || vId}`,
        activeUser?.name || effectiveRole || 'Admin',
        v
          ? {
              entityType: 'VOUCHER',
              entityId: v.id,
              entityNumber: v.voucherNumber,
              deletedSnapshot: v,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handleDeleteBatchVouchers = (vIds: string[]) => {
    if (!requirePermission(rbac.canDeleteRecords, 'बल्क वाउचर डिलीट करना', 'bulk delete vouchers')) return;
    if (!vIds || vIds.length === 0) return;
    const appConfig = loadAppConfig();
    const idSet = new Set(vIds);
    if (data.vouchers.some(x => idSet.has(x.id) && isDateLockedByBooksLock(x.date, appConfig.booksLockDate))) {
      showErrorToast(
        isHindi
          ? `चयनित वाउचर्स में लॉक अवधि (${appConfig.booksLockDate} तक) की प्रविष्टियाँ शामिल हैं।`
          : `Selection includes locked-period vouchers (on/before ${appConfig.booksLockDate}).`
      );
      return;
    }
    setData(prev => {
      const deletedVouchers = prev.vouchers.filter(x => idSet.has(x.id));
      const updatedVouchers = prev.vouchers.filter(x => !idSet.has(x.id));
      let updatedData: AppData = { ...prev, vouchers: updatedVouchers };
      const actorName = activeUser?.name || effectiveRole || 'Admin';
      if (deletedVouchers.length === 0) {
        updatedData = logAuditAction(
          updatedData,
          'Vouchers Deleted',
          `Deleted ${vIds.length} vouchers in bulk`,
          actorName
        );
      } else {
        for (const delV of deletedVouchers) {
          updatedData = logAuditAction(
            updatedData,
            'Voucher Deleted',
            `Deleted ${delV.type} voucher ${delV.voucherNumber} (Bulk delete)`,
            actorName,
            {
              entityType: 'VOUCHER',
              entityId: delV.id,
              entityNumber: delV.voucherNumber,
              deletedSnapshot: delV,
            }
          );
        }
      }
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  // Handler: Delete Purchase Bill (Deducts added stock)
  const handleDeletePurchaseBill = (billId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'परचेज बिल डिलीट करना', 'delete purchase bills')) return;
    const appConfig = loadAppConfig();
    const targetBill = (data.purchaseInvoices || []).find(p => p.id === billId);
    if (targetBill && isDateLockedByBooksLock(targetBill.date, appConfig.booksLockDate)) {
      showErrorToast(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं (${appConfig.booksLockDate}): लॉक अवधि का परचेज बिल डिलीट नहीं किया जा सकता।`
          : `Books Locked (${appConfig.booksLockDate}): Cannot delete locked-period purchase bill.`
      );
      return;
    }
    setData(prev => {
      const bill = (prev.purchaseInvoices || []).find(p => p.id === billId);
      const updatedBills = (prev.purchaseInvoices || []).filter(p => p.id !== billId);

      const res = applyPurchaseBillStockAndBatchChanges({
        items: prev.items,
        batches: prev.itemBatches || [],
        godowns: prev.godowns,
        previousBill: bill || null,
        nextBill: null,
      });

      const nextSerials = applyPurchaseBillSerialChanges({
        serialNumbers: prev.serialNumbers || [],
        items: res.items,
        godowns: prev.godowns,
        previousBill: bill || null,
        nextBill: null,
      });

      const updatedData = logAuditAction(
        { ...prev, purchaseInvoices: updatedBills, items: res.items, itemBatches: res.itemBatches, serialNumbers: nextSerials },
        'Purchase Bill Deleted',
        `Deleted purchase bill ${bill?.billNumber || billId} [Stock & Batch Deducted: ${bill?.items?.length || 0} items]`,
        activeUser?.name || effectiveRole || 'Admin',
        bill
          ? {
              entityType: 'PURCHASE_BILL',
              entityId: bill.id,
              entityNumber: bill.billNumber,
              deletedSnapshot: bill,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handleDeleteBatchPurchaseBills = (billIds: string[]) => {
    if (!requirePermission(rbac.canDeleteRecords, 'बल्क परचेज बिल डिलीट करना', 'bulk delete purchase bills')) return;
    if (!billIds || billIds.length === 0) return;
    const appConfig = loadAppConfig();
    const idSet = new Set(billIds);
    if ((data.purchaseInvoices || []).some(p => idSet.has(p.id) && isDateLockedByBooksLock(p.date, appConfig.booksLockDate))) {
      showErrorToast(
        isHindi
          ? `चयनित परचेज बिल में लॉक अवधि (${appConfig.booksLockDate} तक) के बिल शामिल हैं।`
          : `Selection includes locked-period purchase bills (on/before ${appConfig.booksLockDate}).`
      );
      return;
    }
    setData(prev => {
      const deletedBills = (prev.purchaseInvoices || []).filter(p => idSet.has(p.id));
      const updatedBills = (prev.purchaseInvoices || []).filter(p => !idSet.has(p.id));

      let curItems = prev.items;
      let curBatches = prev.itemBatches || [];
      let curSerials = prev.serialNumbers || [];
      deletedBills.forEach(bill => {
        const res = applyPurchaseBillStockAndBatchChanges({
          items: curItems,
          batches: curBatches,
          godowns: prev.godowns,
          previousBill: bill,
          nextBill: null,
        });
        curItems = res.items;
        curBatches = res.itemBatches;
        curSerials = applyPurchaseBillSerialChanges({
          serialNumbers: curSerials,
          items: curItems,
          godowns: prev.godowns,
          previousBill: bill,
          nextBill: null,
        });
      });

      let updatedData: AppData = {
        ...prev,
        purchaseInvoices: updatedBills,
        items: curItems,
        itemBatches: curBatches,
        serialNumbers: curSerials,
      };
      const actorName = activeUser?.name || effectiveRole || 'Admin';
      if (deletedBills.length === 0) {
        updatedData = logAuditAction(
          updatedData,
          'Purchase Bills Deleted',
          `Deleted ${billIds.length} purchase bills in bulk [Stock Deducted]`,
          actorName
        );
      } else {
        for (const delBill of deletedBills) {
          updatedData = logAuditAction(
            updatedData,
            'Purchase Bill Deleted',
            `Deleted purchase bill ${delBill.billNumber} (Bulk delete) [Stock & Batch Deducted: ${delBill.items?.length || 0} items]`,
            actorName,
            {
              entityType: 'PURCHASE_BILL',
              entityId: delBill.id,
              entityNumber: delBill.billNumber,
              deletedSnapshot: delBill,
            }
          );
        }
      }
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  // Handler: Soft-Delete Restore from Audit Trail Record Details Modal
  const handleRestoreDeletedAuditEntry = (logEntry: AuditLog) => {
    if (!requirePermission(!rbac.isReadOnly && (rbac.canDeleteRecords || rbac.canCreateEditTransactions || rbac.canCreateEditVouchers || rbac.canCreateEditMasters || rbac.canReconcileBank), 'डिलीट की गई प्रविष्टि पुनर्स्थापित करना', 'restore deleted entries')) return;
    if (!requireActiveLicenseForEntry(true)) return;
    if (!logEntry || !logEntry.deletedSnapshot) {
      showErrorToast(isHindi ? 'पुनर्स्थापना के लिए कोई डिलीट स्नैपशॉट उपलब्ध नहीं है।' : 'No deleted snapshot found for this audit entry.');
      return;
    }

    const rawSnapshot = JSON.parse(JSON.stringify(logEntry.deletedSnapshot));
    const resolvedType: AuditEntityType =
      logEntry.entityType || inferAuditEntityType(rawSnapshot);

    const currentConfig = loadAppConfig();
    const actorName = activeUser?.name || effectiveRole || 'Admin';
    const restoredTimestamp = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'medium' });
    let restoredDocNumber =
      logEntry.entityNumber ||
      rawSnapshot.invoiceNumber ||
      rawSnapshot.billNumber ||
      rawSnapshot.receiptNumber ||
      rawSnapshot.voucherNumber ||
      rawSnapshot.referenceNo ||
      rawSnapshot.code ||
      rawSnapshot.name ||
      rawSnapshot.id ||
      '';
    let alreadyPresent = false;

    setData(prev => {
      let nextState: AppData = { ...prev };

      if (resolvedType === 'SALES_INVOICE') {
        const invSnap = rawSnapshot as SalesInvoice;
        restoredDocNumber = invSnap.invoiceNumber || restoredDocNumber;
        alreadyPresent = (prev.invoices || []).some(i => i.id === invSnap.id);

        if (!alreadyPresent) {
          let nextInvoices = [invSnap, ...(prev.invoices || [])];
          if (invSnap.sourceChallanId) {
            nextInvoices = nextInvoices.map(i =>
              i.id === invSnap.sourceChallanId
                ? {
                    ...i,
                    deliveryStatus: 'Converted to Invoice' as const,
                    convertedToInvoiceId: invSnap.id,
                    convertedToInvoiceNumber: invSnap.invoiceNumber,
                  }
                : i
            );
          }

          const skipStockAndSerial = Boolean(currentConfig.accountingWithoutInventory || invSnap.skipStockDeduction);
          const stockRes = skipStockAndSerial
            ? { items: prev.items, itemBatches: prev.itemBatches || [] }
            : applySalesInvoiceStockAndBatchChanges({
                items: prev.items,
                batches: prev.itemBatches || [],
                godowns: prev.godowns,
                previousInvoice: null,
                nextInvoice: invSnap,
              });
          const nextSerials = skipStockAndSerial
            ? (prev.serialNumbers || [])
            : applySalesInvoiceSerialChanges({
                serialNumbers: prev.serialNumbers || [],
                items: stockRes.items,
                previousInvoice: null,
                nextInvoice: invSnap,
              });

          nextState = {
            ...nextState,
            godowns: ensureGodowns(prev.godowns),
            invoices: nextInvoices,
            items: stockRes.items,
            itemBatches: stockRes.itemBatches,
            serialNumbers: nextSerials,
          };
        }
      } else if (resolvedType === 'PURCHASE_BILL') {
        const billSnap = rawSnapshot as PurchaseInvoice;
        restoredDocNumber = billSnap.billNumber || restoredDocNumber;
        alreadyPresent = (prev.purchaseInvoices || []).some(b => b.id === billSnap.id);

        if (!alreadyPresent) {
          const nextBills = [billSnap, ...(prev.purchaseInvoices || [])];
          const skipStockAndSerial = Boolean(currentConfig.accountingWithoutInventory);
          const stockRes = skipStockAndSerial
            ? { items: prev.items, itemBatches: prev.itemBatches || [] }
            : applyPurchaseBillStockAndBatchChanges({
                items: prev.items,
                batches: prev.itemBatches || [],
                godowns: prev.godowns,
                previousBill: null,
                nextBill: billSnap,
              });
          const nextSerials = skipStockAndSerial
            ? (prev.serialNumbers || [])
            : applyPurchaseBillSerialChanges({
                serialNumbers: prev.serialNumbers || [],
                items: stockRes.items,
                godowns: prev.godowns,
                previousBill: null,
                nextBill: billSnap,
              });

          nextState = {
            ...nextState,
            godowns: ensureGodowns(prev.godowns),
            purchaseInvoices: nextBills,
            items: stockRes.items,
            itemBatches: stockRes.itemBatches,
            serialNumbers: nextSerials,
          };
        }
      } else if (resolvedType === 'VOUCHER') {
        const vchSnap = rawSnapshot as Voucher;
        restoredDocNumber = vchSnap.voucherNumber || restoredDocNumber;
        alreadyPresent = (prev.vouchers || []).some(v => v.id === vchSnap.id);

        if (!alreadyPresent) {
          nextState = {
            ...nextState,
            vouchers: [vchSnap, ...(prev.vouchers || [])],
          };
        }
      } else if (resolvedType === 'BANK_TRANSACTION') {
        if (rawSnapshot.isBatch && Array.isArray(rawSnapshot.lines)) {
          const existingIds = new Set((prev.bankStatements || []).map(b => b.id));
          const toRestore = (rawSnapshot.lines as BankStatementLine[]).filter(l => l?.id && !existingIds.has(l.id));
          alreadyPresent = toRestore.length === 0;
          restoredDocNumber = `${rawSnapshot.lines.length} Bank Entries`;
          if (!alreadyPresent) {
            nextState = {
              ...nextState,
              bankStatements: [...toRestore, ...(prev.bankStatements || [])],
            };
          }
        } else {
          const lineSnap = rawSnapshot as BankStatementLine;
          restoredDocNumber = lineSnap.referenceNo || lineSnap.description || lineSnap.date || restoredDocNumber;
          alreadyPresent = (prev.bankStatements || []).some(b => b.id === lineSnap.id);
          if (!alreadyPresent) {
            nextState = {
              ...nextState,
              bankStatements: [lineSnap, ...(prev.bankStatements || [])],
            };
          }
        }
      } else if (resolvedType === 'PARTY') {
        const partySnap = rawSnapshot as PartyMaster;
        restoredDocNumber = partySnap.name || partySnap.code || restoredDocNumber;
        alreadyPresent = (prev.parties || []).some(p => p.id === partySnap.id);
        if (!alreadyPresent) {
          nextState = syncPartyDetailsAcrossAppData(
            {
              ...nextState,
              parties: [...(prev.parties || []), partySnap],
            },
            partySnap
          );
        }
      } else if (resolvedType === 'ITEM') {
        const itemSnap = rawSnapshot as ItemMaster;
        restoredDocNumber = itemSnap.name || itemSnap.code || restoredDocNumber;
        alreadyPresent = (prev.items || []).some(i => i.id === itemSnap.id);
        if (!alreadyPresent) {
          nextState = {
            ...nextState,
            items: [...(prev.items || []), itemSnap],
          };
        }
      } else if (resolvedType === 'SOCIETY_BILL') {
        const { _linkedInvoice, _linkedReceipts, _linkedVouchers, ...cleanBill } = rawSnapshot as SocietyMaintenanceBill & {
          _linkedInvoice?: SalesInvoice;
          _linkedReceipts?: SocietyReceipt[];
          _linkedVouchers?: Voucher[];
        };
        restoredDocNumber = cleanBill.billNumber || restoredDocNumber;
        alreadyPresent = (prev.societyBills || []).some(b => b.id === cleanBill.id);
        if (!alreadyPresent) {
          let nextInvoices = [...(prev.invoices || [])];
          if (_linkedInvoice && !nextInvoices.some(i => i.id === _linkedInvoice.id)) {
            nextInvoices = [_linkedInvoice, ...nextInvoices];
          }
          let nextReceipts = [...(prev.societyReceipts || [])];
          if (Array.isArray(_linkedReceipts)) {
            _linkedReceipts.forEach(rc => {
              if (rc?.id && !nextReceipts.some(r => r.id === rc.id)) {
                nextReceipts = [rc, ...nextReceipts];
              }
            });
          }
          let nextVouchers = [...(prev.vouchers || [])];
          if (Array.isArray(_linkedVouchers)) {
            _linkedVouchers.forEach(v => {
              if (v?.id && !nextVouchers.some(x => x.id === v.id)) {
                nextVouchers = [v, ...nextVouchers];
              }
            });
          }
          nextState = {
            ...nextState,
            societyBills: [cleanBill, ...(prev.societyBills || [])],
            societyReceipts: nextReceipts,
            invoices: nextInvoices,
            vouchers: nextVouchers,
          };
        }
      } else if (resolvedType === 'SOCIETY_RECEIPT') {
        const { _linkedVouchers, ...cleanReceipt } = rawSnapshot as SocietyReceipt & {
          _linkedVouchers?: Voucher[];
        };
        restoredDocNumber = cleanReceipt.receiptNumber || restoredDocNumber;
        alreadyPresent = (prev.societyReceipts || []).some(r => r.id === cleanReceipt.id);
        if (!alreadyPresent) {
          let nextVouchers = [...(prev.vouchers || [])];
          if (Array.isArray(_linkedVouchers)) {
            _linkedVouchers.forEach(v => {
              if (v?.id && !nextVouchers.some(x => x.id === v.id)) {
                nextVouchers = [v, ...nextVouchers];
              }
            });
          }
          const nextBills = (prev.societyBills || []).map(b => {
            if (b.id !== cleanReceipt.billId) return b;
            const nextPaid = Math.min(b.grandTotal, Math.round(((b.amountPaid || 0) + (cleanReceipt.amount || 0)) * 100) / 100);
            const nextLfPaid = Math.round(((b.lateFeePaid || 0) + (cleanReceipt.lateFeeCollected || 0)) * 100) / 100;
            const nextStatus: SocietyMaintenanceBill['status'] =
              nextPaid >= b.grandTotal - 0.01 ? 'PAID' : nextPaid > 0 ? 'PARTIAL' : 'UNPAID';
            return { ...b, amountPaid: nextPaid, lateFeePaid: nextLfPaid, status: nextStatus };
          });
          const targetBill = nextBills.find(b => b.id === cleanReceipt.billId);
          const nextInvoices = (prev.invoices || []).map(inv => {
            if (!targetBill || inv.id !== targetBill.linkedInvoiceId) return inv;
            return {
              ...inv,
              amountPaid: targetBill.amountPaid,
              status: targetBill.status,
            };
          });
          nextState = {
            ...nextState,
            societyReceipts: [cleanReceipt, ...(prev.societyReceipts || [])],
            societyBills: nextBills,
            invoices: nextInvoices,
            vouchers: nextVouchers,
          };
        }
      }

      const markRestored = (logs?: AuditLog[]) =>
        Array.isArray(logs)
          ? logs.map(l =>
              l.id === logEntry.id
                ? {
                    ...l,
                    restored: true,
                    restoredAt: l.restoredAt || restoredTimestamp,
                    restoredBy: l.restoredBy || actorName,
                  }
                : l
            )
          : logs;

      nextState = {
        ...nextState,
        auditLogs: markRestored(nextState.auditLogs) || [],
        auditTrail: markRestored(nextState.auditTrail || nextState.auditLogs),
      };

      if (alreadyPresent) {
        saveAppData(nextState, sessionUser?.id);
        return nextState;
      }

      const entityLabelMap: Record<AuditEntityType, string> = {
        SALES_INVOICE: 'Sales Invoice',
        PURCHASE_BILL: 'Purchase Bill',
        VOUCHER: 'Accounting Voucher',
        BANK_TRANSACTION: 'Bank Statement Entry',
        PARTY: 'Party Master',
        ITEM: 'Inventory Item',
        SOCIETY_BILL: 'Society Maintenance Bill',
        SOCIETY_RECEIPT: 'Society Receipt',
      };
      const entityLabel = entityLabelMap[resolvedType] || 'Record';

      const partyOrNarration =
        rawSnapshot.partyName ||
        rawSnapshot.memberName ||
        rawSnapshot.name ||
        rawSnapshot.description ||
        rawSnapshot.narration ||
        (rawSnapshot.type ? `${rawSnapshot.type}` : '');
      const amountVal = Number(
        rawSnapshot.grandTotal ??
          rawSnapshot.totalReceived ??
          rawSnapshot.totalAmount ??
          rawSnapshot.amount ??
          rawSnapshot.subtotal ??
          0
      );

      const finalState = logAuditAction(
        nextState,
        'Restored by Admin',
        `Restored ${entityLabel} ${restoredDocNumber}${partyOrNarration && partyOrNarration !== restoredDocNumber ? ` (${partyOrNarration})` : ''}${amountVal > 0 ? ` [Amount: ${amountVal}]` : ''} back into active state by ${actorName}.`,
        actorName,
        {
          entityType: resolvedType,
          entityId: rawSnapshot.id,
          entityNumber: String(restoredDocNumber),
          updatedData: rawSnapshot,
        }
      );

      saveAppData(finalState, sessionUser?.id);
      return finalState;
    });

    setToastMessage(
      alreadyPresent
        ? (isHindi ? `ℹ️ प्रविष्टि ${restoredDocNumber} पहले से सक्रिय बहियों में मौजूद है।` : `ℹ️ Entry ${restoredDocNumber} is already active in books.`)
        : (isHindi ? `✅ ${restoredDocNumber} को सफलतापूर्वक सक्रिय बहियों में पुनर्स्थापित किया गया!` : `✅ Restored ${restoredDocNumber} back into active books!`)
    );
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Handler: Delete Debit/Credit Note
  const handleDeleteDebitCreditNote = (noteId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'डेबिट/क्रेडिट नोट डिलीट करना', 'delete Debit/Credit Notes')) return;
    const appConfig = loadAppConfig();
    const targetNote = (data.debitCreditNotes || []).find(n => n.id === noteId);
    if (targetNote && isDateLockedByBooksLock(targetNote.date, appConfig.booksLockDate)) {
      showErrorToast(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं (${appConfig.booksLockDate}): लॉक अवधि का नोट डिलीट नहीं किया जा सकता।`
          : `Books Locked (${appConfig.booksLockDate}): Cannot delete locked-period note.`
      );
      return;
    }
    setData(prev => {
      const note = (prev.debitCreditNotes || []).find(n => n.id === noteId);
      const updatedNotes = (prev.debitCreditNotes || []).filter(n => n.id !== noteId);
      const updatedData = logAuditAction(
        { ...prev, debitCreditNotes: updatedNotes },
        'Debit/Credit Note Deleted',
        `Deleted note ${note?.noteNumber || noteId}`
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handleDeleteBatchDebitCreditNotes = (noteIds: string[]) => {
    if (!requirePermission(rbac.canDeleteRecords, 'बल्क डेबिट/क्रेडिट नोट डिलीट करना', 'bulk delete Debit/Credit Notes')) return;
    if (!noteIds || noteIds.length === 0) return;
    const appConfig = loadAppConfig();
    const idSet = new Set(noteIds);
    if ((data.debitCreditNotes || []).some(n => idSet.has(n.id) && isDateLockedByBooksLock(n.date, appConfig.booksLockDate))) {
      showErrorToast(
        isHindi
          ? `चयनित नोट्स में लॉक अवधि (${appConfig.booksLockDate} तक) के नोट शामिल हैं।`
          : `Selection includes locked-period notes (on/before ${appConfig.booksLockDate}).`
      );
      return;
    }
    setData(prev => {
      const updatedNotes = (prev.debitCreditNotes || []).filter(n => !idSet.has(n.id));
      const updatedData = logAuditAction(
        { ...prev, debitCreditNotes: updatedNotes },
        'Debit/Credit Notes Deleted',
        `Deleted ${noteIds.length} debit/credit notes in bulk`
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  // Handler: Reconcile Bank Match
  const handleReconcileMatch = (lineId: string, matchedType: 'INVOICE' | 'VOUCHER', matchedId: string) => {
    if (!requirePermission(rbac.canReconcileBank, 'बैंक मिलान (BRS)', 'match bank reconciliation lines')) return;
    setData(prev => {
      const oldLine = prev.bankStatements.find(l => l.id === lineId);
      const updatedLines = prev.bankStatements.map(line => {
        if (line.id === lineId) {
          return { ...line, isReconciled: true, reconciled: true, matchedTxId: matchedId, matchedTxType: matchedType };
        }
        return line;
      });
      const nextLine = updatedLines.find(l => l.id === lineId);
      const updatedData = logAuditAction(
        { ...prev, bankStatements: updatedLines },
        'Bank Reconciliation Matched',
        `Reconciled statement line ${oldLine?.description || lineId} with ${matchedType} #${matchedId}`,
        activeUser?.name || effectiveRole || 'Admin',
        oldLine && nextLine
          ? {
              entityType: 'BANK_TRANSACTION',
              entityId: nextLine.id,
              entityNumber: nextLine.referenceNo || nextLine.date || nextLine.id,
              previousData: oldLine,
              updatedData: nextLine,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  // Handler: Add Statement Line
  const handleAddStatementLine = (line: BankStatementLine) => {
    if (!requirePermission(rbac.canReconcileBank, 'बैंक स्टेटमेंट लाइन जोड़ना', 'add bank statement entries')) return;
    const strictBanks = data.accounts.filter(isStrictBankLedger);
    if (strictBanks.length === 0) {
      showErrorToast(
        isHindi
          ? 'कंपनी का कोई वैध बैंक लेजर नहीं मिला। कृपया पहले Chart of Accounts में कंपनी का बैंक खाता लेजर बनाएं।'
          : 'No valid company Bank Ledger found. Please create a Bank Account ledger first.'
      );
      return;
    }
    if (!isDateInFinancialYear(line.date, selectedFYStart)) {
      showErrorToast(
        isHindi
          ? `बैंक प्रविष्टि तिथि (${line.date}) सक्रिय वित्तीय वर्ष ${activeFyRange.label} से बाहर है।`
          : `Bank entry date (${line.date}) is outside active ${activeFyRange.label} (${activeFyRange.displayRange}).`
      );
      return;
    }
    if ((line.amount || 0) <= 0) {
      showErrorToast(isHindi ? 'बैंक स्टेटमेंट राशि 0 से अधिक होनी चाहिए।' : 'Statement line amount must be greater than zero.');
      return;
    }
    const updatedData = logAuditAction(
      { ...data, bankStatements: [line, ...data.bankStatements] },
      'Bank Statement Line Added',
      `Added statement line: ${line.description} (${line.type}: ${line.amount})`
    );
    setData(updatedData);
  };

  const handleBatchAddStatementLines = (lines: BankStatementLine[]) => {
    if (!requirePermission(rbac.canReconcileBank, 'बैंक स्टेटमेंट अपलोड करना', 'upload bank statement batches')) return;
    const strictBanks = data.accounts.filter(isStrictBankLedger);
    if (strictBanks.length === 0) {
      showErrorToast(
        isHindi
          ? 'कंपनी का कोई वैध बैंक लेजर नहीं मिला। बैंक स्टेटमेंट अपलोड अवरुद्ध किया गया।'
          : 'No valid company Bank Ledger found. Bank statement upload blocked.'
      );
      return;
    }
    const validLines = lines.filter(l => (l.amount || 0) > 0 && isDateInFinancialYear(l.date, selectedFYStart));
    if (validLines.length === 0) {
      showErrorToast(
        isHindi
          ? `कोई भी प्रविष्टि सक्रिय वित्तीय वर्ष ${activeFyRange.label} के भीतर नहीं मिली।`
          : `No statement lines fell within active ${activeFyRange.label} (${activeFyRange.displayRange}).`
      );
      return;
    }
    const updatedData = logAuditAction(
      { ...data, bankStatements: [...validLines, ...data.bankStatements] },
      'Bank Statement Batch Uploaded',
      `Uploaded ${validLines.length} bank statement entries`
    );
    setData(updatedData);
  };

  const handleDeleteStatementLine = (lineId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'बैंक स्टेटमेंट लाइन हटाना', 'delete bank statement entries')) return;
    setData(prev => {
      const targetLine = prev.bankStatements.find(s => s.id === lineId);
      const updatedData = logAuditAction(
        { ...prev, bankStatements: prev.bankStatements.filter(s => s.id !== lineId) },
        'Bank Statement Entry Deleted',
        `Deleted bank statement entry ${targetLine?.description || `#${lineId}`}${targetLine ? ` (${targetLine.type}: ${targetLine.amount})` : ''}`,
        activeUser?.name || effectiveRole || 'Admin',
        targetLine
          ? {
              entityType: 'BANK_TRANSACTION',
              entityId: targetLine.id,
              entityNumber: targetLine.referenceNo || targetLine.date || targetLine.id,
              deletedSnapshot: targetLine,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handleClearAllBankStatements = () => {
    if (!requirePermission(rbac.canDeleteRecords, 'सभी बैंक स्टेटमेंट हटाना', 'clear all bank statement entries')) return;
    setData(prev => {
      const prevLines = prev.bankStatements || [];
      const batchId = `bank_batch_${Date.now()}`;
      const snapshotPayload =
        prevLines.length === 1
          ? prevLines[0]
          : prevLines.length > 1
            ? {
                id: batchId,
                isBatch: true,
                lines: prevLines,
                description: `${prevLines.length} Bank Statement Entries`,
                referenceNo: `${prevLines.length} Entries`,
                date: prevLines[0]?.date || new Date().toISOString().split('T')[0],
                amount: prevLines.reduce((sum, l) => sum + Number(l.amount || 0), 0),
              }
            : undefined;
      const updatedData = logAuditAction(
        { ...prev, bankStatements: [] },
        'All Bank Statement Entries Cleared',
        `Cleared all imported bank statement entries (${prevLines.length} entries)`,
        activeUser?.name || effectiveRole || 'Admin',
        snapshotPayload
          ? {
              entityType: 'BANK_TRANSACTION',
              entityId: snapshotPayload.id,
              entityNumber: prevLines.length === 1 ? (prevLines[0].referenceNo || prevLines[0].date || prevLines[0].id) : `${prevLines.length} Entries`,
              deletedSnapshot: snapshotPayload,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handlePostBankVouchersBatch = (lines: BankStatementLine[], bankAccountId: string) => {
    if (!requirePermission(rbac.canReconcileBank && rbac.canCreateEditVouchers, 'बैंक से वाउचर पोस्ट करना', 'post vouchers from bank statement')) return;
    const targetBankAcc = data.accounts.find(a => a.id === bankAccountId && isStrictBankLedger(a));
    if (!targetBankAcc) {
      showErrorToast(
        isHindi
          ? 'मान्य कंपनी बैंक लेजर नहीं मिला! वाउचर पोस्टिंग रद्द की गई — कृपया पहले अपनी कंपनी का बैंक खाता लेजर बनाएं।'
          : 'No valid Company Bank Ledger selected! Please create/select a valid company Bank Account ledger first.'
      );
      return;
    }
    const appConfig = loadAppConfig();
    const validLines = lines.filter(
      l =>
        (l.amount || 0) > 0 &&
        isDateInFinancialYear(l.date, selectedFYStart) &&
        !isDateLockedByBooksLock(l.date, appConfig.booksLockDate)
    );
    if (validLines.length === 0) {
      showErrorToast(
        isHindi
          ? `चयनित प्रविष्टियों में से कोई भी सक्रिय वित्तीय वर्ष ${activeFyRange.label} व अनलॉक अवधि के भीतर नहीं है।`
          : `Selected entries do not fall inside active ${activeFyRange.label} or are locked by Books Lock Date.`
      );
      return;
    }

    const suspenseAcc = data.accounts.find(a => !a.isGroup && !isCashOrBankLedger(a) && (a.id === 'acc_suspense' || a.name.toLowerCase().includes('suspense'))) || {
      id: 'acc_suspense',
      code: '9999',
      name: 'Suspense Account',
      category: 'LIABILITY' as AccountCategory,
      subCategory: 'Suspense',
      mainGroup: 'Current Liabilities',
      openingBalance: 0,
      balanceType: 'CR' as const,
      isSystem: true
    };

    const newVouchers: Voucher[] = [];
    const newBankStatements: BankStatementLine[] = [];
    const timestamp = Date.now();

    validLines.forEach((line, idx) => {
      const counterAccountId = line.allocatedAccountId || suspenseAcc.id;
      const foundCounter = data.accounts.find(a => a.id === counterAccountId && !a.isGroup && a.id !== targetBankAcc.id);
      const counterAcc = foundCounter || suspenseAcc;
      const voucherId = `vch_bank_imp_${timestamp}_${idx}`;
      const isContra = isCashOrBankLedger(counterAcc);
      const vchType: VoucherType = isContra ? 'CONTRA' : (line.type === 'DEBIT' ? 'PAYMENT' : 'RECEIPT');
      const vchPrefix = isContra ? 'CON-' : (line.type === 'DEBIT' ? 'PAY-' : 'REC-');
      const vchNo = vchPrefix + Math.floor(100000 + Math.random() * 900000);

      const debitAccount = line.type === 'DEBIT' ? counterAcc : targetBankAcc;
      const creditAccount = line.type === 'DEBIT' ? targetBankAcc : counterAcc;

      const voucher: Voucher = {
        id: voucherId,
        voucherNumber: vchNo,
        date: line.date || new Date().toISOString().split('T')[0],
        type: vchType,
        paymentMode: isContra && isCashLedger(counterAcc) ? 'CASH' : 'BANK_TRANSFER',
        bankAccountId: targetBankAcc.id,
        bankReferenceNo: line.referenceNo || '',
        isReconciled: true,
        reconciledDate: line.date || new Date().toISOString().split('T')[0],
        entries: [
          {
            id: `entry_dr_${timestamp}_${idx}`,
            accountId: debitAccount.id,
            accountCode: debitAccount.code,
            accountName: debitAccount.name,
            debit: line.amount,
            credit: 0
          },
          {
            id: `entry_cr_${timestamp}_${idx}`,
            accountId: creditAccount.id,
            accountCode: creditAccount.code,
            accountName: creditAccount.name,
            debit: 0,
            credit: line.amount
          }
        ],
        totalAmount: line.amount,
        narration: `Bank Statement Reconciliation: ${line.description} (Ref: ${line.referenceNo || 'N/A'})`,
        createdBy: activeUser.name || 'System'
      };

      newVouchers.push(voucher);

      newBankStatements.push({
        ...line,
        reconciled: true,
        isReconciled: true,
        matchedVoucherId: voucherId,
        matchedTxId: voucherId,
        matchedTxType: 'VOUCHER'
      });
    });

    const existingLineIds = new Set(validLines.map(l => l.id));
    const updatedExistingStatements = data.bankStatements.map(s => {
      if (existingLineIds.has(s.id)) {
        const postedLine = newBankStatements.find(n => n.id === s.id);
        return postedLine || s;
      }
      return s;
    });
    const newlyAddedStatements = newBankStatements.filter(n => !data.bankStatements.some(s => s.id === n.id));
    const mergedBankStatements = [...newlyAddedStatements, ...updatedExistingStatements];

    const updatedData = logAuditAction(
      { 
        ...data, 
        vouchers: [...newVouchers, ...data.vouchers],
        bankStatements: mergedBankStatements
      },
      'Bank Statement & Vouchers Auto-Imported',
      `Imported & created ${newVouchers.length} payment/receipt vouchers from bank statement lines with balanced Dr/Cr postings`
    );
    setData(updatedData);
  };

  const handleCreateBankLedgerQuick = (bankName: string, accountNumber?: string) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'बैंक लेजर जोड़ना', 'create a bank ledger')) return;
    const nameWithAcc = accountNumber ? `${bankName} A/c - ${accountNumber.slice(-4)}` : bankName;
    const newAcc: Account = {
      id: `acc_bank_${Date.now()}`,
      code: `10${data.accounts.length + 20}`,
      name: nameWithAcc,
      category: 'ASSET',
      subCategory: 'Cash & Bank',
      mainGroup: 'Cash & Bank Accounts',
      accountNumber: accountNumber || '',
      openingBalance: 0,
      balanceType: 'DR',
      isSystem: false
    };
    handleAddAccount(newAcc);
  };

  const handleQuickCreateBankChargeVoucher = (voucher: Voucher) => {
    handleSaveVoucher(voucher);
  };

  // Handler: Save Employee
  const handleSaveEmployee = (emp: Employee) => {
    if (!requirePermission(rbac.canManagePayroll, 'कर्मचारी रिकॉर्ड सेव करना', 'create or edit employee records')) return;
    const existing = (data.employees || []).findIndex(e => e.id === emp.id);
    let updatedEmployees = [...(data.employees || [])];
    if (existing >= 0) {
      updatedEmployees[existing] = emp;
    } else {
      updatedEmployees.push(emp);
    }
    const updatedData = logAuditAction(
      { ...data, employees: updatedEmployees },
      'Employee Master Saved',
      `Saved employee master record ${emp.name} (${emp.employeeCode})`
    );
    setData(updatedData);
  };

  // Handler: Delete Employee
  const handleDeleteEmployee = (empId: string) => {
    if (!requirePermission(rbac.canDeleteRecords && rbac.canManagePayroll, 'कर्मचारी रिकॉर्ड डिलीट करना', 'delete employee records')) return;
    const emp = (data.employees || []).find(e => e.id === empId);
    const updatedEmployees = (data.employees || []).filter(e => e.id !== empId);
    const updatedData = logAuditAction(
      { ...data, employees: updatedEmployees },
      'Employee Master Deleted',
      `Deleted employee master record ${emp?.name || empId}`
    );
    setData(updatedData);
  };

  // Handler: Save Payroll Batch with Statutory Deductions & Balanced Double-Entry GL Posting
  const handleSavePayrollBatch = (
    payrolls: PayrollRecord[],
    postOrOptions: boolean | PayrollBatchSaveOptions
  ) => {
    if (!requirePermission(rbac.canManagePayroll, 'पेरोल प्रोसेस करना', 'process payroll batches')) return;
    if (!payrolls || payrolls.length === 0) return;

    const opts: PayrollBatchSaveOptions =
      typeof postOrOptions === 'boolean'
        ? {
            postVoucher: postOrOptions,
            settlementMode: 'BANK',
            settlementAccountId:
              data.accounts.find(isBankLedger)?.id ||
              data.accounts.find(isCashLedger)?.id,
          }
        : postOrOptions;

    const appConfig = loadAppConfig();
    const todayIso = new Date().toISOString().split('T')[0];
    const defaultVoucherDate = isDateInFinancialYear(todayIso, selectedFYStart)
      ? todayIso
      : activeFyRange.fyEnd;
    const voucherDate = payrolls[0]?.paymentDate || defaultVoucherDate;

    let settlementAccount = opts.settlementAccountId
      ? data.accounts.find((a) => a.id === opts.settlementAccountId)
      : undefined;
    if (!settlementAccount && opts.settlementMode === 'BANK') {
      settlementAccount = data.accounts.find(isBankLedger) || data.accounts.find(a => !a.isGroup && isBankAccount(a));
    } else if (!settlementAccount && opts.settlementMode === 'CASH') {
      settlementAccount = data.accounts.find(isCashLedger);
    }

    if (opts.postVoucher) {
      if (
        !isDateInFinancialYear(voucherDate, selectedFYStart) ||
        isDateLockedByBooksLock(voucherDate, appConfig.booksLockDate)
      ) {
        showErrorToast(
          isHindi
            ? `वेतन वाउचर तिथि (${voucherDate}) सक्रिय वित्तीय वर्ष (${activeFyRange.label}) के भीतर एवं लॉक तिथि से बाद की होनी चाहिए।`
            : `Payroll voucher date (${voucherDate}) must fall within active ${activeFyRange.label} and after the Books Lock Date.`
        );
        return;
      }
      if (opts.settlementMode !== 'PAYABLE' && !settlementAccount) {
        showErrorToast(
          isHindi
            ? 'वेतन भुगतान पोस्ट करने के लिए कृपया एक मान्य बैंक या कैश खाता चुनें।'
            : 'Please select a valid Bank or Cash ledger for payroll settlement.'
        );
        return;
      }
    }

    let finalAccounts = [...data.accounts];
    let finalVouchers = [...data.vouchers];
    let processedPayrolls = payrolls;

    if (opts.postVoucher) {
      const existingVoucherIds = new Set((data.vouchers || []).map((v) => v.id));
      const payrollsToPost = payrolls.filter(
        (p) => !(p.postedVoucherId && existingVoucherIds.has(p.postedVoucherId))
      );
      if (payrollsToPost.length === 0) {
        showErrorToast(
          isHindi
            ? 'इस माह का पेरोल पहले से ही खातों में पोस्ट किया जा चुका है (डुप्लीकेट प्रविष्टि रोकी गई)।'
            : 'Payroll for this month is already posted to Accounts (duplicate posting prevented).'
        );
        return;
      }

      const postResult = buildPayrollAccountingVouchers(payrollsToPost, data.accounts, {
        settlementMode: opts.settlementMode,
        settlementAccountId: settlementAccount?.id,
        voucherDate,
        createdBy: activeUser.name || 'System',
        includeEmployerEsicInExpense: true,
      });

      const mergedAccounts =
        postResult.newAccounts.length > 0
          ? [...data.accounts, ...postResult.newAccounts]
          : data.accounts;
      const previewData: AppData = { ...data, accounts: mergedAccounts };

      for (const vch of postResult.vouchers) {
        const validation = validateVoucherAccountingRules(
          vch,
          previewData,
          selectedFYStart,
          appConfig
        );
        if (!validation.valid) {
          const firstErr = validation.errors[0];
          showErrorToast(isHindi ? firstErr.hi : firstErr.en);
          return;
        }
      }

      finalAccounts = mergedAccounts;
      finalVouchers = [...postResult.vouchers, ...data.vouchers];
      const postedById = new Map(postResult.updatedPayrolls.map((p) => [p.id, p]));
      processedPayrolls = payrolls.map((p) => postedById.get(p.id) || p);

      const postedRefs = postResult.vouchers.map((v) => v.voucherNumber).join(' & ');
      setToastMessage(
        isHindi
          ? `✅ पेरोल खातों में पोस्ट हो गया! वाउचर: ${postedRefs}`
          : `✅ Payroll posted to P&L & Balance Sheet! Vouchers: ${postedRefs}`
      );
      setTimeout(() => setToastMessage(null), 5000);
    } else {
      setToastMessage(
        isHindi ? '✅ पेरोल ड्राफ्ट सुरक्षित सेव हो गया।' : '✅ Payroll draft saved.'
      );
      setTimeout(() => setToastMessage(null), 3500);
    }

    const newPayrolls = [...(data.payrolls || [])];
    processedPayrolls.forEach((p) => {
      const existingIdx = newPayrolls.findIndex((x) => x.id === p.id);
      if (existingIdx >= 0) {
        newPayrolls[existingIdx] = p;
      } else {
        newPayrolls.push(p);
      }
    });

    const postedVoucherCount = finalVouchers.length - data.vouchers.length;
    const updatedData = logAuditAction(
      {
        ...data,
        accounts: finalAccounts,
        payrolls: newPayrolls,
        vouchers: finalVouchers,
      },
      opts.postVoucher ? 'Payroll Posted to Accounts' : 'Payroll Draft Saved',
      `${opts.postVoucher ? 'Posted' : 'Saved'} monthly payroll for ${processedPayrolls.length} employees (${postedVoucherCount} double-entry vouchers created; Settlement: ${opts.settlementMode})`
    );
    setData(updatedData);
    saveAppData(updatedData, sessionUser?.id);
  };

  // Handler: Add Account
  const handleAddAccount = (acc: Account) => {
    if (!requirePermission(rbac.canCreateEditMasters && rbac.canCreateEditVouchers, 'नया लेजर खाता बनाना', 'create ledger accounts')) return;
    setData(prev => {
      if (prev.accounts.some(a => a.id === acc.id || a.name.toLowerCase().trim() === acc.name.toLowerCase().trim())) {
        return prev;
      }
      return logAuditAction(
        { ...prev, accounts: [...prev.accounts, acc] },
        'Ledger Account Created',
        `Created account ${acc.code} - ${acc.name} (${acc.category})`
      );
    });
  };

  // Handler: Update Account
  const handleUpdateAccount = (updatedAcc: Account) => {
    if (!requirePermission(rbac.canCreateEditMasters && rbac.canCreateEditVouchers, 'लेजर खाता अपडेट करना', 'update ledger accounts')) return;
    const updatedAccounts = data.accounts.map(a => a.id === updatedAcc.id ? updatedAcc : a);
    const updatedData = logAuditAction(
      { ...data, accounts: updatedAccounts },
      'Ledger Account Updated',
      `Updated account ${updatedAcc.code} - ${updatedAcc.name}`
    );
    setData(updatedData);
  };

  // Handler: Add Account Group / Sub-Group
  const handleAddAccountGroup = (group: AccountGroup) => {
    if (!requirePermission(rbac.canCreateEditMasters && rbac.canCreateEditVouchers, 'अकाउंट ग्रुप बनाना', 'create account groups')) return;
    const existingGroups = data.accountGroups || [];
    const updatedData = logAuditAction(
      { ...data, accountGroups: [...existingGroups, group] },
      'Account Group Created',
      `Created Account Group/Sub-Group "${group.name}" under ${group.parentGroupName || group.category}`
    );
    setData(updatedData);
  };

  // Handler: Delete Account
  const handleDeleteAccount = (accId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'लेजर खाता डिलीट करना', 'delete ledger accounts')) return;
    const acc = data.accounts.find(a => a.id === accId);
    if (!acc) return;
    if (acc.isSystem) {
      showErrorToast(isHindi ? 'सिस्टम लेजर खातों को डिलीट नहीं किया जा सकता।' : 'System ledgers cannot be deleted.');
      return;
    }
    const hasVoucherRef = (data.vouchers || []).some(
      (v) => v.bankAccountId === accId || (v.entries || []).some((e) => e.accountId === accId)
    );
    const hasInvoiceRef = (data.invoices || []).some(
      (inv) =>
        inv.paymentAccountId === accId ||
        (inv.extraLedgerLines || []).some((el) => el.accountId === accId)
    );
    const hasPurchaseRef = (data.purchaseInvoices || []).some(
      (pur) =>
        pur.paymentAccountId === accId ||
        (pur.extraLedgerLines || []).some((el) => el.accountId === accId)
    );
    const hasNoteRef = (data.debitCreditNotes || []).some(
      (n) =>
        n.primaryAccountId === accId ||
        (n.extraLedgerLines || []).some((el) => el.accountId === accId)
    );
    if (Math.abs(acc.openingBalance || 0) > 0.001 || hasVoucherRef || hasInvoiceRef || hasPurchaseRef || hasNoteRef) {
      showErrorToast(
        isHindi
          ? `"${acc.name}" में प्रविष्टियाँ या ओपनिंग बैलेंस मौजूद है — इसे डिलीट नहीं किया जा सकता।`
          : `Cannot delete "${acc.name}" because it has an opening balance or linked vouchers/bills.`
      );
      return;
    }
    const updatedAccounts = data.accounts.filter(a => a.id !== accId);
    const updatedData = logAuditAction(
      { ...data, accounts: updatedAccounts },
      'Ledger Account Deleted',
      `Deleted account ${acc.code} - ${acc.name}`
    );
    setData(updatedData);
  };

  // Handler: Delete Account Group
  const handleDeleteAccountGroup = (groupId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'अकाउंट ग्रुप डिलीट करना', 'delete account groups')) return;
    const existing = data.accountGroups || [];
    const groupToDelete = existing.find(g => g.id === groupId);
    if (!groupToDelete) return;
    const updatedGroups = existing.filter(g => g.id !== groupId);
    const updatedData = logAuditAction(
      { ...data, accountGroups: updatedGroups },
      'Account Group Deleted',
      `Deleted account group ${groupToDelete.name}`
    );
    setData(updatedData);
  };

  // Handler: Save Budget
  const handleSaveBudget = (budget: CategoryBudget) => {
    if (!requirePermission(rbac.canCreateEditVouchers, 'बजट सीमा सहेजना', 'create or update budgets')) return;
    const existingIndex = data.budgets.findIndex(b => b.category === budget.category);
    let updatedBudgets = [...data.budgets];
    if (existingIndex >= 0) {
      updatedBudgets[existingIndex] = budget;
    } else {
      updatedBudgets.push(budget);
    }
    const updatedData = logAuditAction(
      { ...data, budgets: updatedBudgets },
      'Budget Limit Set',
      `Set monthly limit for ${budget.category} to ${budget.monthlyLimit}`
    );
    setData(updatedData);
  };

  // Handler: Delete Budget
  const handleDeleteBudget = (category: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'बजट हटाना', 'delete budgets')) return;
    const updatedBudgets = data.budgets.filter(b => b.category !== category);
    const updatedData = logAuditAction(
      { ...data, budgets: updatedBudgets },
      'Budget Removed',
      `Removed budget limit for ${category}`
    );
    setData(updatedData);
  };

  // Handler: Master Items
  const handleAddItem = (item: ItemMaster) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'नया स्टॉक आइटम जोड़ना', 'create stock items')) return;
    setData(prev => {
      const exists = prev.items.some(i => i.id === item.id || i.name.trim().toLowerCase() === item.name.trim().toLowerCase());
      if (exists) return prev;
      const updatedData = logAuditAction(
        { ...prev, items: [...prev.items, item] },
        'Item Created',
        `Added item master ${item.name} (HSN: ${item.hsnSacCode})`
      );
      saveAppData(updatedData);
      return updatedData;
    });
  };

  const handleUpdateItem = (updatedItem: ItemMaster) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'स्टॉक आइटम संपादित करना', 'update stock items')) return;
    setData(prev => {
      const oldItem = prev.items.find(i => i.id === updatedItem.id);
      const updatedItems = prev.items.map(i => {
        if (i.id !== updatedItem.id) return i;
        const stockChanged = Math.abs((Number(i.currentStock) || 0) - (Number(updatedItem.currentStock) || 0)) > 0.0005;
        const rateChanged = Math.abs((Number(i.purchasePrice) || 0) - (Number(updatedItem.purchasePrice) || 0)) > 0.0005;
        if (stockChanged || rateChanged) {
          return {
            ...updatedItem,
            closingStockValue: undefined,
            importedClosingQty: undefined,
            importedPurchasePrice: undefined,
          };
        }
        return updatedItem;
      });
      const nextItem = updatedItems.find(i => i.id === updatedItem.id) || updatedItem;
      const updatedData = logAuditAction(
        { ...prev, items: updatedItems },
        'Item Updated',
        `Updated item master details for ${updatedItem.name} (${updatedItem.code})`,
        activeUser?.name || effectiveRole || 'Admin',
        oldItem
          ? {
              entityType: 'ITEM',
              entityId: nextItem.id,
              entityNumber: nextItem.code || nextItem.name,
              previousData: oldItem,
              updatedData: nextItem,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handleDeleteItem = (itemId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'स्टॉक आइटम डिलीट करना', 'delete stock items')) return;
    const item = data.items.find(i => i.id === itemId);
    if (!item) return;
    const hasLineRef = (list?: Array<{ items?: Array<{ itemId?: string }> }>) =>
      (list || []).some((doc) => (doc.items || []).some((line) => line.itemId === itemId));
    if (
      hasLineRef(data.invoices) ||
      hasLineRef(data.purchaseInvoices) ||
      hasLineRef(data.debitCreditNotes) ||
      hasLineRef(data.quotations) ||
      hasLineRef(data.purchaseOrders) ||
      hasLineRef(data.deliveryChallans)
    ) {
      showErrorToast(
        isHindi
          ? `"${item.name}" पहले से बिल/वाउचर में उपयोग हो चुका है — इसे डिलीट नहीं किया जा सकता।`
          : `Cannot delete "${item.name}" because it is referenced in existing invoices, purchases, or orders.`
      );
      return;
    }
    setData(prev => {
      const targetItem = prev.items.find(i => i.id === itemId) || item;
      const updatedItems = prev.items.filter(i => i.id !== itemId);
      const updatedData = logAuditAction(
        { ...prev, items: updatedItems },
        'Item Deleted',
        `Deleted item master ${targetItem.name || itemId}`,
        activeUser?.name || effectiveRole || 'Admin',
        targetItem
          ? {
              entityType: 'ITEM',
              entityId: targetItem.id,
              entityNumber: targetItem.code || targetItem.name,
              deletedSnapshot: targetItem,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handleStockAdjustment = (itemId: string, newQuantity: number, reason: string, notes?: string, godownId?: string) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'स्टॉक समायोजन करना', 'adjust inventory stock')) return;
    setData(prev => {
      const item = prev.items.find(i => i.id === itemId);
      if (!item) return prev;
      const godownsList = ensureGodowns(prev.godowns);
      const targetGid = godownId || item.defaultGodownId || resolveDefaultGodownId(godownsList);
      const targetGodown = godownsList.find(g => g.id === targetGid);
      const negativeStockMode = resolveNegativeStockPolicy(prev.company, loadAppConfig());
      const oldQty = Number(item.currentStock || 0);
      const rawNewQty = Math.round((Number(newQuantity) || 0) * 1000) / 1000;
      const cleanNewQty = negativeStockMode === 'BLOCK' ? Math.max(0, rawNewQty) : rawNewQty;
      const diff = Math.round((cleanNewQty - oldQty) * 1000) / 1000;

      const updatedItems = prev.items.map(i => {
        if (i.id !== itemId) return i;
        const nextMap = reconcileGodownStocksMap(i, godownsList);
        const curGodownQty = Number(nextMap[targetGid]) || 0;
        const rawGodownNext = Math.round((curGodownQty + diff) * 1000) / 1000;
        nextMap[targetGid] = negativeStockMode === 'BLOCK' ? Math.max(0, rawGodownNext) : rawGodownNext;
        if (cleanNewQty === 0) {
          Object.keys(nextMap).forEach((gid) => {
            nextMap[gid] = 0;
          });
        }
        return {
          ...i,
          currentStock: cleanNewQty,
          godownStocks: nextMap,
          closingStockValue: undefined,
          importedClosingQty: undefined
        };
      });

      const commentText = (notes || '').trim() || reason;
      const newAdjRecord: StockAdjustmentRecord = {
        id: 'adj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        itemId,
        itemName: item.name,
        itemCode: item.code,
        date: new Date().toISOString().split('T')[0],
        previousStock: oldQty,
        newStock: cleanNewQty,
        difference: diff,
        reason,
        notes: commentText,
        adjustedBy: activeUser.name,
        godownId: targetGid,
        godownName: targetGodown?.name,
      };

      const existingAdjustments = prev.stockAdjustments || [];
      const updatedAdjustments = [newAdjRecord, ...existingAdjustments];
      const nextItem = updatedItems.find(i => i.id === itemId);

      const updatedData = logAuditAction(
        { ...prev, godowns: godownsList, items: updatedItems, stockAdjustments: updatedAdjustments },
        'Stock Adjustment',
        `Adjusted stock for ${item.name} (${targetGodown?.name || 'Godown'}): ${oldQty} -> ${cleanNewQty} (${diff >= 0 ? '+' + diff : diff} ${item.unit || 'PCS'}) - Reason: ${reason} | Comment: ${commentText}`,
        activeUser?.name || effectiveRole || 'Admin',
        nextItem
          ? {
              entityType: 'ITEM',
              entityId: item.id,
              entityNumber: item.code || item.name,
              previousData: item,
              updatedData: nextItem,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handleBatchStockAdjustment = (
    adjustments: Array<{ itemId: string; newQuantity: number; reason: string; notes?: string; godownId?: string }>
  ) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'बल्क स्टॉक समायोजन करना', 'perform batch stock adjustments')) return;
    if (!adjustments || adjustments.length === 0) return;

    setData(prev => {
      const godownsList = ensureGodowns(prev.godowns);
      const defaultGid = resolveDefaultGodownId(godownsList);
      const negativeStockMode = resolveNegativeStockPolicy(prev.company, loadAppConfig());
      const today = new Date().toISOString().split('T')[0];
      const adjByItem = new Map(adjustments.map(a => [a.itemId, a]));
      const newRecords: StockAdjustmentRecord[] = [];
      let seq = 0;

      const updatedItems = prev.items.map(item => {
        const req = adjByItem.get(item.id);
        if (!req) return item;

        const targetGid = req.godownId || item.defaultGodownId || defaultGid;
        const targetGodown = godownsList.find(g => g.id === targetGid);
        const oldQty = Number(item.currentStock || 0);
        const rawNewQty = Math.round((Number(req.newQuantity) || 0) * 1000) / 1000;
        const cleanNewQty = negativeStockMode === 'BLOCK' ? Math.max(0, rawNewQty) : rawNewQty;
        const diff = Math.round((cleanNewQty - oldQty) * 1000) / 1000;
        const nextMap = reconcileGodownStocksMap(item, godownsList);
        const rawGodownNext = Math.round(((Number(nextMap[targetGid]) || 0) + diff) * 1000) / 1000;
        nextMap[targetGid] = negativeStockMode === 'BLOCK' ? Math.max(0, rawGodownNext) : rawGodownNext;
        if (cleanNewQty === 0) {
          Object.keys(nextMap).forEach((gid) => {
            nextMap[gid] = 0;
          });
        }

        const commentText = (req.notes || '').trim() || req.reason;
        seq += 1;
        newRecords.push({
          id: `adj_${Date.now()}_${seq}_${Math.random().toString(36).slice(2, 5)}`,
          itemId: item.id,
          itemName: item.name,
          itemCode: item.code,
          date: today,
          previousStock: oldQty,
          newStock: cleanNewQty,
          difference: diff,
          reason: req.reason,
          notes: commentText,
          adjustedBy: activeUser.name,
          godownId: targetGid,
          godownName: targetGodown?.name,
        });

        return {
          ...item,
          currentStock: cleanNewQty,
          godownStocks: nextMap,
          closingStockValue: undefined,
          importedClosingQty: undefined
        };
      });

      if (newRecords.length === 0) return prev;

      const updatedAdjustments = [...newRecords, ...(prev.stockAdjustments || [])];
      const sampleSummary = newRecords
        .slice(0, 3)
        .map(r => `${r.itemName} (${r.previousStock} -> ${r.newStock})`)
        .join(', ');

      const updatedData = logAuditAction(
        { ...prev, godowns: godownsList, items: updatedItems, stockAdjustments: updatedAdjustments },
        'Batch Stock Adjustment',
        `Adjusted ${newRecords.length} stock item(s): ${sampleSummary}${newRecords.length > 3 ? ` +${newRecords.length - 3} more` : ''}`
      );
      saveAppData(updatedData);
      return updatedData;
    });
  };

  const handleExecuteProductionBatch = (payload: ProductionBatchExecutionPayload) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'मैन्युफैक्चरिंग उत्पादन बैच दर्ज करना', 'execute manufacturing production batch')) return;
    setData((prev) => {
      const next = applyProductionBatchToAppData(prev, payload, activeUser.name);
      const updatedData = logAuditAction(
        next,
        'Manufacturing Production Batch Executed',
        `Batch ${payload.batchRecord.batchNumber}: Produced ${payload.producedQuantity} ${payload.batchRecord.unit} of ${payload.batchRecord.finishedItemName} (Effective Unit Cost: ${payload.effectiveUnitCost})`
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  // Handler: Multi-Godown CRUD
  const handleSaveGodowns = (nextGodowns: Godown[]) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'गोदाम मास्टर अपडेट करना', 'save godown masters')) return;
    const normalized = ensureGodowns(nextGodowns);
    setData(prev => {
      const updatedData = logAuditAction(
        { ...prev, godowns: normalized },
        'Godowns Updated',
        `Updated warehouse/counter locations (${normalized.length} godowns)`
      );
      saveAppData(updatedData);
      return updatedData;
    });
  };

  // Handler: Save / Update Item Batch
  const handleSaveBatch = (batch: ItemBatch) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'बैच रिकॉर्ड सहेजना', 'create or edit item batch')) return;
    setData(prev => {
      const existing = (prev.itemBatches || []).find(b => b.id === batch.id);
      const normalizedBatch: ItemBatch = { ...batch, status: computeBatchStatus(batch) };
      const updatedBatches = existing
        ? (prev.itemBatches || []).map(b => b.id === batch.id ? normalizedBatch : b)
        : [normalizedBatch, ...(prev.itemBatches || [])];

      const updatedData = logAuditAction(
        { ...prev, itemBatches: updatedBatches },
        existing ? 'Item Batch Updated' : 'Item Batch Registered',
        `Saved batch ${batch.batchNumber} for ${batch.itemName} (Qty: ${batch.availableQty})`
      );
      saveAppData(updatedData);
      return updatedData;
    });
  };

  const handleDeleteBatch = (batchId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'बैच हटाना', 'delete item batch')) return;
    setData(prev => {
      const target = (prev.itemBatches || []).find(b => b.id === batchId);
      const updatedBatches = (prev.itemBatches || []).filter(b => b.id !== batchId);
      const updatedData = logAuditAction(
        { ...prev, itemBatches: updatedBatches },
        'Item Batch Deleted',
        `Deleted batch ${target?.batchNumber || batchId}`
      );
      saveAppData(updatedData);
      return updatedData;
    });
  };

  const handleWriteOffBatch = (batchId: string) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'एक्सपायर्ड बैच राइट-ऑफ करना', 'write off expired batch')) return;
    setData(prev => {
      const res = applyBatchWriteOffOrAdjustment({
        items: prev.items,
        batches: prev.itemBatches || [],
        godowns: prev.godowns,
        batchId,
        reason: 'Expired / Wastage',
        adjustedBy: activeUser.name,
      });
      if (!res.ok) return prev;
      const updatedAdjustments = res.adjustmentRecord
        ? [res.adjustmentRecord, ...(prev.stockAdjustments || [])]
        : prev.stockAdjustments;
      const updatedData = logAuditAction(
        {
          ...prev,
          items: res.items,
          itemBatches: res.itemBatches,
          stockAdjustments: updatedAdjustments,
        },
        'Expired Batch Written Off',
        `Wrote off expired batch (${res.adjustmentRecord?.notes || batchId})`
      );
      saveAppData(updatedData);
      return updatedData;
    });
  };

  const handleExecuteStockTransfer = (transfer: StockTransfer): { ok: boolean; error?: string } => {
    if (!requirePermission(rbac.canCreateEditMasters, 'स्टॉक ट्रांसफर करना', 'execute inter-godown transfer')) {
      return { ok: false, error: 'Permission denied' };
    }
    const res = executeInterGodownTransfer({
      items: data.items,
      batches: data.itemBatches || [],
      godowns: data.godowns,
      transfer,
    });
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setData(prev => {
      const updatedTransfers = [res.transfer, ...(prev.stockTransfers || [])];
      const updatedData = logAuditAction(
        {
          ...prev,
          items: res.items,
          itemBatches: res.itemBatches,
          stockTransfers: updatedTransfers,
        },
        'Inter-Godown Stock Transfer',
        `Transferred ${res.transfer.totalQuantity} units from ${res.transfer.fromGodownName} to ${res.transfer.toGodownName} (#${res.transfer.transferNumber})`
      );
      saveAppData(updatedData);
      return updatedData;
    });
    return { ok: true };
  };

  // Handler: Master Parties
  const handleAddParty = (party: PartyMaster) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'नई पार्टी जोड़ना', 'create parties')) return;
    setData(prev => {
      const exists = prev.parties.some(p => p.id === party.id || p.name.trim().toLowerCase() === party.name.trim().toLowerCase());
      if (exists) return prev;
      const synced = syncPartyDetailsAcrossAppData(
        { ...prev, parties: [...prev.parties, party] },
        party
      );
      const updatedData = logAuditAction(
        synced,
        'Party Master Created',
        `Created party ${party.name} (${party.type} - GSTIN: ${party.gstin})`
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  const handleUpdateParty = (party: PartyMaster) => {
    if (!requirePermission(rbac.canCreateEditMasters, 'पार्टी विवरण संपादित करना', 'update party details')) return;
    setData(prev => {
      const oldParty = prev.parties.find(p => p.id === party.id);
      const updatedParties = prev.parties.map(p => p.id === party.id ? party : p);
      const synced = syncPartyDetailsAcrossAppData(
        { ...prev, parties: updatedParties },
        party
      );
      const updatedData = logAuditAction(
        synced,
        'Party Master Updated',
        `Updated party details for ${party.name}${party.gstin ? ` (GSTIN: ${party.gstin})` : ''} and synced invoices`,
        activeUser?.name || effectiveRole || 'Admin',
        oldParty
          ? {
              entityType: 'PARTY',
              entityId: party.id,
              entityNumber: party.code || party.name,
              previousData: oldParty,
              updatedData: party,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
    setToastMessage(
      isHindi
        ? `✅ ${party.name} अपडेट हो गई — सभी संबंधित बिल और GSTR-1 / 2B / 3B रिपोर्ट तुरंत सिंक हो गईं!`
        : `✅ Updated ${party.name} — synced GSTIN & state across all invoices and GSTR-1 / 2B / 3B!`
    );
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleDeleteParty = (partyId: string) => {
    if (!requirePermission(rbac.canDeleteRecords, 'पार्टी डिलीट करना', 'delete party records')) return;
    const party = data.parties.find(p => p.id === partyId);
    if (!party) return;
    const normName = (party.name || '').trim().toLowerCase();
    const matchesRef = (rec: { partyId?: string; partyName?: string }) =>
      rec.partyId === partyId || (Boolean(normName) && (rec.partyName || '').trim().toLowerCase() === normName);
    const hasLinkedDocs =
      Math.abs(party.openingBalance || 0) > 0.001 ||
      (data.invoices || []).some(matchesRef) ||
      (data.purchaseInvoices || []).some(matchesRef) ||
      (data.vouchers || []).some(matchesRef) ||
      (data.debitCreditNotes || []).some(matchesRef);
    if (hasLinkedDocs) {
      showErrorToast(
        isHindi
          ? `"${party.name}" के नाम पर बिल, वाउचर या ओपनिंग बैलेंस दर्ज है — इसे डिलीट नहीं किया जा सकता।`
          : `Cannot delete "${party.name}" because it has an opening balance or linked invoices/vouchers.`
      );
      return;
    }
    setData(prev => {
      const targetParty = prev.parties.find(p => p.id === partyId) || party;
      const updatedParties = prev.parties.filter(p => p.id !== partyId);
      const updatedData = logAuditAction(
        { ...prev, parties: updatedParties },
        'Party Master Deleted',
        `Deleted party ${targetParty.name || partyId}`,
        activeUser?.name || effectiveRole || 'Admin',
        targetParty
          ? {
              entityType: 'PARTY',
              entityId: targetParty.id,
              entityNumber: targetParty.code || targetParty.name,
              deletedSnapshot: targetParty,
            }
          : undefined
      );
      saveAppData(updatedData, sessionUser?.id);
      return updatedData;
    });
  };

  // Handler: Update Company
  const handleUpdateCompany = (comp: CompanyDetails) => {
    if (!requirePermission(rbac.canEditCompanySettings, 'कंपनी प्रोफ़ाइल बदलना', 'edit company settings')) return;
    const nextProfile = resolveCompanyTaxProfile(comp);
    setActiveNumberFormat(nextProfile.numberFormat);
    const latestCfg = loadAppConfig();
    const nextNegMode = comp.negativeStockMode || latestCfg.negativeStockMode;
    const targetIndustry = comp.industryPreset || comp.industryType;
    const prevIndustry = data.company?.industryPreset || data.company?.industryType;
    const industryChanged =
      Boolean(targetIndustry && targetIndustry !== 'CUSTOM' && targetIndustry !== prevIndustry) ||
      Boolean(targetIndustry && targetIndustry !== 'CUSTOM' && targetIndustry !== latestCfg.industryPreset) ||
      Boolean(comp.businessType && comp.businessType !== data.company?.businessType);
    const baseNextCfg = industryChanged ? buildAppConfigForCompany(latestCfg, comp) : latestCfg;
    if (industryChanged) {
      writePosManualOverride(comp.id || data.company?.id, null);
      setPosOverrideVersion((v) => v + 1);
    }
    const savedManualOverride = industryChanged ? null : readPosManualOverride(comp.id || data.company?.id);
    const savedAllowPos = baseNextCfg.accountingWithoutInventory
      ? false
      : savedManualOverride === 'on'
        ? true
        : savedManualOverride === 'off'
          ? false
          : isBarcodePosAllowedForCompany(comp);
    setPosUserDisabled(!savedAllowPos);
    const nextCfg: AppConfiguration = {
      ...baseNextCfg,
      enableBarcodePos: savedAllowPos,
      enableRetailBarcodePos: savedAllowPos,
      enableEwayBillEinvoice: true,
      enableTds: typeof comp.tdsTcsEnabled === 'boolean' ? comp.tdsTcsEnabled : baseNextCfg.enableTds,
      enableTdsTcsAutomation:
        typeof comp.tdsTcsEnabled === 'boolean' ? comp.tdsTcsEnabled : baseNextCfg.enableTdsTcsAutomation,
      enableGstCompliance: comp.gstEnabled !== false,
      maintainBatches: typeof comp.batchGodownEnabled === 'boolean' ? comp.batchGodownEnabled : baseNextCfg.maintainBatches,
      negativeStockMode: nextNegMode,
      negativeStockWarning: nextNegMode !== 'ALLOW',
    };
    saveAppConfig(nextCfg);
    setAppConfig(nextCfg);
    const baseComp: CompanyDetails =
      comp.name && comp.name.trim() && comp.name.trim() !== 'My Business'
        ? { ...comp, isConfigured: true }
        : comp;
    const configuredComp: CompanyDetails =
      baseComp.mobileOtpVerified && isValidIndianMobile(baseComp.verifiedMobile || '')
        ? baseComp
        : data.company?.mobileOtpVerified && isValidIndianMobile(data.company?.verifiedMobile || '')
          ? {
              ...baseComp,
              mobileOtpVerified: true,
              verifiedMobile: data.company.verifiedMobile,
              verifiedMobileAtIso: data.company.verifiedMobileAtIso,
              verifiedOwnerName: data.company.verifiedOwnerName,
            }
          : mobileVerifiedRecord && isValidIndianMobile(mobileVerifiedRecord.phone)
            ? {
                ...baseComp,
                mobileOtpVerified: true,
                verifiedMobile: mobileVerifiedRecord.phone,
                verifiedMobileAtIso: mobileVerifiedRecord.verifiedAtIso,
                verifiedOwnerName: mobileVerifiedRecord.fullName,
              }
            : baseComp;
    if (configuredComp.isConfigured) {
      try {
        localStorage.setItem(`hv_company_initialized_${sessionUser?.id || 'default'}`, '1');
      } catch {
        // ignore storage errors
      }
    }
    const existingCompanies = data.companiesList || [{ ...data.company }];
    const updatedCompanies = existingCompanies.map(c => (c.id === configuredComp.id || c.name === configuredComp.name) ? configuredComp : c);
    const isSocietyIndustry = (configuredComp.industryPreset || configuredComp.industryType) === 'HOUSING_SOCIETY';
    const nextAccounts = isSocietyIndustry ? ensureSocietyAccounts(data.accounts || []) : data.accounts;
    const nextSocietySettings = isSocietyIndustry
      ? normalizeSocietySettings({
          ...(data.societySettings || {}),
          societyName: configuredComp.name,
          gstApplicable: Boolean(configuredComp.societyGstApplicable ?? configuredComp.gstEnabled),
        })
      : data.societySettings;
    const syncedCompany: CompanyDetails = {
      ...configuredComp,
      ...(configuredComp.industryPreset ? { industryType: configuredComp.industryPreset } : {}),
      ...(nextSocietySettings ? { societyGstApplicable: nextSocietySettings.gstApplicable } : {}),
    };
    const syncedCompaniesList = updatedCompanies.map(c =>
      (c.id === syncedCompany.id || c.name === syncedCompany.name) ? syncedCompany : c
    );
    const updatedData = logAuditAction(
      {
        ...data,
        company: syncedCompany,
        accounts: nextAccounts,
        societySettings: nextSocietySettings,
        companiesList: syncedCompaniesList,
      },
      'Company Profile Updated',
      `Updated settings for ${configuredComp.name}`
    );
    setData(updatedData);
    saveAppData(updatedData);
  };

  // Handler: Bulk Import Items & Parties
  const handleBulkImportItems = (importedItems: ItemMaster[]) => {
    if (!requirePermission(rbac.canImportData && rbac.canCreateEditMasters, 'आइटम बल्क इम्पोर्ट करना', 'bulk import items')) return;
    const updatedData = logAuditAction(
      { ...data, items: [...data.items, ...importedItems] },
      'Items Bulk Imported',
      `Imported ${importedItems.length} items into inventory master`
    );
    setData(updatedData);
  };

  const handleBulkImportParties = (importedParties: PartyMaster[]) => {
    if (!requirePermission(rbac.canImportData && rbac.canCreateEditMasters, 'पार्टियाँ बल्क इम्पोर्ट करना', 'bulk import parties')) return;
    const updatedData = logAuditAction(
      { ...data, parties: [...data.parties, ...importedParties] },
      'Parties Bulk Imported',
      `Imported ${importedParties.length} parties into customer/vendor directory`
    );
    setData(updatedData);
  };

  // Handler: Import Accounting ERP XML Data Payload
  const handleImportTallyData = (payload: TallyImportCommitPayload) => {
    if (!requirePermission(rbac.canImportData, 'ERP XML इम्पोर्ट करना', 'import ERP XML data')) return;
    const rawCleanPayload: TallyImportCommitPayload = JSON.parse(JSON.stringify(payload));
    const cutoffDateIso = resolveTallyImportCutoffDate(data.company, rawCleanPayload);
    const { filteredPayload: cleanPayload, skippedPriorCount } = filterTallyPayloadByCutoffDate(
      rawCleanPayload,
      cutoffDateIso
    );
    const savedSnap = savePreImportSnapshot(
      data,
      cleanPayload.fileName || 'ERP_Import.xml',
      'ERP XML',
      sessionUser?.id
    );
    if (savedSnap) setPreImportSnapshot(savedSnap);
    const hasCmpUpdates = Boolean(
      cleanPayload.companyInfo && Object.keys(cleanPayload.companyInfo).length > 0
    );
    const batchRecord: TallyLastImportBatch = {
      fileName: cleanPayload.fileName || 'ERP_Import.xml',
      importedAt: new Date().toISOString(),
      groupIds: (cleanPayload.accountGroups || []).map(g => g.id),
      accountIds: (cleanPayload.accounts || []).map(a => a.id),
      partyIds: (cleanPayload.parties || []).map(p => p.id),
      itemIds: (cleanPayload.items || []).map(i => i.id),
      invoiceIds: (cleanPayload.invoices || []).map(i => i.id),
      purchaseIds: (cleanPayload.purchaseInvoices || []).map(p => p.id),
      voucherIds: (cleanPayload.vouchers || []).map(v => v.id),
      noteIds: (cleanPayload.debitCreditNotes || []).map(n => n.id),
      ...(hasCmpUpdates ? { previousCompany: JSON.parse(JSON.stringify(data.company)) } : {}),
    };

    try {
      localStorage.setItem(tallyBatchStorageKey, JSON.stringify(batchRecord));
    } catch {
      // ignore storage quota errors
    }
    setLastTallyImportBatch(batchRecord);

    setData(prev => {
      const mergedCompany: CompanyDetails = hasCmpUpdates
        ? mergeTallyCompanyInfoSafely(
            prev.company,
            cleanPayload.companyInfo,
            Boolean(cleanPayload.confirmCompanyNameOverwrite)
          )
        : mergeTallyCompanyInfoSafely(prev.company);
      try {
        localStorage.setItem(`hv_company_initialized_${sessionUser?.id || 'default'}`, '1');
      } catch {
        // ignore storage errors
      }

      const existingCompanies =
        prev.companiesList && prev.companiesList.length > 0
          ? prev.companiesList
          : [{ ...prev.company, id: prev.company.id || 'cmp_1' }];
      const activeId = prev.company.id || 'cmp_1';
      const updatedCompaniesList = hasCmpUpdates
        ? existingCompanies.map(c =>
            c.id === activeId || (!c.id && c.name === prev.company.name) ? mergedCompany : c
          )
        : existingCompanies;

      const accOpeningMap = new Map(
        (cleanPayload.accountOpeningUpdates || []).map(u => [u.id, u])
      );
      const accMetaMap = new Map(
        (cleanPayload.accountMetaUpdates || []).map(u => [u.id, u])
      );
      const nextExistingAccounts = (prev.accounts || []).map(a => {
        const updOpen = accOpeningMap.get(a.id);
        const updMeta = accMetaMap.get(a.id);
        if (!updOpen && !updMeta) return a;
        return {
          ...a,
          ...(updOpen ? { openingBalance: updOpen.openingBalance, balanceType: updOpen.balanceType } : {}),
          ...(updMeta
            ? {
                category: updMeta.category,
                subCategory: updMeta.subCategory,
                mainGroup: updMeta.mainGroup,
                parentGroupId: updMeta.parentGroupId,
              }
            : {}),
        };
      });

      const itemStockMap = new Map(
        (cleanPayload.itemStockUpdates || []).map(u => [u.itemId, u])
      );
      const nextExistingItems = (prev.items || []).map(i => {
        const upd = itemStockMap.get(i.id);
        if (!upd) return i;
        const delta = Number(upd.qtyDelta) || 0;
        const nextStock =
          upd.importedClosingQty !== undefined && delta === 0
            ? upd.importedClosingQty
            : Math.round(((Number(i.currentStock) || 0) + delta) * 1000) / 1000;
        const hasNewPurchaseRate = upd.purchasePrice !== undefined && upd.purchasePrice > 0;
        const nextPurchase = hasNewPurchaseRate ? upd.purchasePrice! : i.purchasePrice;
        const nextSales =
          upd.salesPrice !== undefined &&
          upd.salesPrice > 0 &&
          (!i.salesPrice || i.salesPrice <= 0)
            ? upd.salesPrice
            : i.salesPrice;
        const updatedItem: ItemMaster = {
          ...i,
          currentStock: nextStock,
          purchasePrice: nextPurchase,
          salesPrice: nextSales,
          ...(hasNewPurchaseRate ? { importedPurchasePrice: nextPurchase } : {}),
          ...(upd.openingStock !== undefined ? { openingStock: upd.openingStock } : {}),
          ...(upd.openingStockValue !== undefined ? { openingStockValue: upd.openingStockValue } : {}),
          ...(upd.closingStockValue !== undefined ? { closingStockValue: upd.closingStockValue } : {}),
          ...(upd.importedClosingQty !== undefined ? { importedClosingQty: upd.importedClosingQty } : {}),
        };
        if (upd.clearClosingStockValue && upd.closingStockValue === undefined) {
          delete updatedItem.closingStockValue;
          delete updatedItem.importedClosingQty;
        }
        return updatedItem;
      });

      const partyUpdateMap = new Map(
        (cleanPayload.partyUpdates || []).map(u => [u.partyId, u])
      );
      const upgradedExistingParties: PartyMaster[] = [];
      const nextExistingParties = (prev.parties || []).map(p => {
        const upd = partyUpdateMap.get(p.id);
        if (!upd) return p;
        const upgraded: PartyMaster = {
          ...p,
          gstin: upd.gstin || p.gstin,
          ...(upd.pan ? { pan: upd.pan } : {}),
          ...(upd.gstCategory ? { gstCategory: upd.gstCategory } : {}),
          ...(upd.state ? { state: upd.state } : {}),
          ...(upd.stateCode ? { stateCode: upd.stateCode } : {}),
          ...(upd.openingBalance !== undefined ? { openingBalance: upd.openingBalance } : {}),
          ...(upd.balanceType !== undefined ? { balanceType: upd.balanceType } : {}),
        };
        upgradedExistingParties.push(upgraded);
        return upgraded;
      });

      const existingGroupIds = new Set((prev.accountGroups || []).map(g => g.id));
      const existingGroupNames = new Set((prev.accountGroups || []).map(g => g.name.trim().toLowerCase()));
      const newImportedGroups = (cleanPayload.accountGroups || []).filter(
        g => !existingGroupIds.has(g.id) && !existingGroupNames.has(g.name.trim().toLowerCase())
      );

      let updated: AppData = {
        ...prev,
        company: mergedCompany,
        companiesList: updatedCompaniesList,
        accountGroups: [...(prev.accountGroups || []), ...newImportedGroups],
        accounts: [...nextExistingAccounts, ...(cleanPayload.accounts || [])],
        parties: [...nextExistingParties, ...(cleanPayload.parties || [])],
        items: [...nextExistingItems, ...(cleanPayload.items || [])],
        invoices: [...(cleanPayload.invoices || []), ...(prev.invoices || [])],
        purchaseInvoices: [...(cleanPayload.purchaseInvoices || []), ...(prev.purchaseInvoices || [])],
        vouchers: [...(cleanPayload.vouchers || []), ...(prev.vouchers || [])],
        debitCreditNotes: [...(cleanPayload.debitCreditNotes || []), ...(prev.debitCreditNotes || [])],
      };

      // Propagate imported/upgraded party GSTIN & State across all existing + imported invoices/purchases
      [...upgradedExistingParties, ...(cleanPayload.parties || [])].forEach(pty => {
        if (pty.gstin && pty.gstin !== 'URP') {
          updated = syncPartyDetailsAcrossAppData(updated, pty);
        }
      });

      // Clean Tally Import: safely remove only verified unused ₹0.00 default template ledgers
      let prunedEmptyCount = 0;
      if (cleanPayload.pruneEmptyAccountIds && cleanPayload.pruneEmptyAccountIds.length > 0) {
        const pruneRes = pruneEmptySystemLedgers(updated, cleanPayload.pruneEmptyAccountIds);
        updated = pruneRes.updatedData;
        prunedEmptyCount = pruneRes.removedCount;
      }

      const audited = logAuditAction(
        updated,
        'ERP XML Data Imported',
        `Imported ERP XML (${batchRecord.fileName}): ${cleanPayload.parties.length} Parties, ${cleanPayload.accounts.length} Ledgers, ${cleanPayload.items.length} Items, ${cleanPayload.invoices.length} Sales Bills, ${cleanPayload.purchaseInvoices.length} Purchase Bills, ${cleanPayload.vouchers.length} Vouchers, ${cleanPayload.debitCreditNotes.length} Debit/Credit Notes.${skippedPriorCount > 0 ? ` Excluded ${skippedPriorCount} prior-period entries before cut-off (${cutoffDateIso}).` : ''}${prunedEmptyCount > 0 ? ` Cleaned ${prunedEmptyCount} empty ₹0 default template ledgers.` : ''}`
      );
      saveAppData(audited, sessionUser?.id);
      return audited;
    });

    if (cleanPayload.minDate && cleanPayload.maxDate) {
      const minFy = getFinancialYearStartForDate(cleanPayload.minDate);
      const maxFy = getFinancialYearStartForDate(cleanPayload.maxDate);
      if (minFy && maxFy && minFy !== maxFy) {
        setSelectedFYStart(buildFYRangeToken(minFy, maxFy));
      } else if (selectedFYStart !== ALL_FINANCIAL_YEARS && !isDateInFinancialYear(cleanPayload.maxDate, selectedFYStart)) {
        setSelectedFYStart(normalizeFYStartDate(maxFy || cleanPayload.maxDate));
      }
    } else if (
      cleanPayload.maxDate &&
      selectedFYStart !== ALL_FINANCIAL_YEARS &&
      !isDateInFinancialYear(cleanPayload.maxDate, selectedFYStart)
    ) {
      const targetFy = normalizeFYStartDate(getFinancialYearStartForDate(cleanPayload.maxDate));
      setSelectedFYStart(targetFy);
    }

    const totalImported =
      cleanPayload.accounts.length +
      cleanPayload.parties.length +
      cleanPayload.items.length +
      cleanPayload.invoices.length +
      cleanPayload.purchaseInvoices.length +
      cleanPayload.vouchers.length +
      cleanPayload.debitCreditNotes.length;
    const totalUpdated =
      (cleanPayload.accountOpeningUpdates?.length || 0) +
      (cleanPayload.accountMetaUpdates?.length || 0) +
      (cleanPayload.itemStockUpdates?.length || 0) +
      (cleanPayload.partyUpdates?.length || 0);

    setToastMessage(
      isHindi
        ? `⚡ ERP XML इम्पोर्ट पूर्ण! कुल ${totalImported} नए रिकॉर्ड${totalUpdated > 0 ? ` व ${totalUpdated} स्टॉक/लेज़र अपडेट` : ''}${skippedPriorCount > 0 ? ` (कट-ऑफ ${cutoffDateIso} से पहले के ${skippedPriorCount} पुराने वाउचर स्किप)` : ''}${hasCmpUpdates ? ` (कंपनी: ${cleanPayload.companyInfo?.name || 'अपडेटेड'})` : ''} सहेजे गए। (प्री-इम्पोर्ट स्नैपशॉट सुरक्षित)`
        : `⚡ ERP XML Import Complete! Saved ${totalImported} records${totalUpdated > 0 ? ` & updated ${totalUpdated} stock/ledger balances` : ''}${skippedPriorCount > 0 ? ` (excluded ${skippedPriorCount} prior entries before ${cutoffDateIso})` : ''}${hasCmpUpdates ? ` (Company Profile updated)` : ''} cleanly. Pre-import snapshot saved.`
    );
    setTimeout(() => setToastMessage(null), 5500);
  };

  // Handler: 1-Click Restore Pre-Import Snapshot (Rollback including modified balances & stock)
  const handleRestorePreImportSnapshot = () => {
    if (!requirePermission(rbac.canImportData && rbac.canDeleteRecords, 'प्री-इम्पोर्ट स्नैपशॉट रिस्टोर करना', 'restore pre-import snapshot')) return;
    const snap = preImportSnapshot || loadPreImportSnapshot(sessionUser?.id);
    if (!snap || !snap.data) return;

    const audited = logAuditAction(
      snap.data,
      'Pre-Import Snapshot Restored',
      `Rolled back workspace to pre-import snapshot before "${snap.label}" (${snap.software}).`
    );
    setData(audited);
    saveAppData(audited, sessionUser?.id);
    clearPreImportSnapshot(sessionUser?.id);
    setPreImportSnapshot(null);

    try {
      localStorage.removeItem(tallyBatchStorageKey);
      localStorage.removeItem(externalBatchStorageKey);
    } catch {
      // ignore
    }
    setLastTallyImportBatch(null);
    setLastExternalImportBatch(null);

    setToastMessage(
      isHindi
        ? `↩️ इम्पोर्ट से पहले का पूरा स्नैपशॉट ("${snap.label}") 100% सफलतापूर्वक रिस्टोर कर दिया गया!`
        : `↩️ Restored exact pre-import workspace snapshot ("${snap.label}") successfully!`
    );
    setTimeout(() => setToastMessage(null), 5000);
  };

  // Handler: Undo / Remove Last XML Import Batch
  const handleUndoLastTallyImport = () => {
    if (!requirePermission(rbac.canImportData && rbac.canDeleteRecords, 'पिछला XML इम्पोर्ट पूर्ववत करना', 'undo last XML import')) return;
    if (!lastTallyImportBatch) return;
    const groupSet = new Set(lastTallyImportBatch.groupIds || []);
    const accSet = new Set(lastTallyImportBatch.accountIds);
    const partySet = new Set(lastTallyImportBatch.partyIds);
    const itemSet = new Set(lastTallyImportBatch.itemIds);
    const invSet = new Set(lastTallyImportBatch.invoiceIds);
    const purSet = new Set(lastTallyImportBatch.purchaseIds);
    const vchSet = new Set(lastTallyImportBatch.voucherIds);
    const noteSet = new Set(lastTallyImportBatch.noteIds);
    const prevCmp = lastTallyImportBatch.previousCompany;

    setData(prev => {
      const restoredCmp = prevCmp ? { ...prevCmp, id: prev.company.id || prevCmp.id || 'cmp_1' } : prev.company;
      const updatedCompaniesList =
        prevCmp && prev.companiesList && prev.companiesList.length > 0
          ? prev.companiesList.map(c =>
              c.id === restoredCmp.id || (!c.id && c.name === prev.company.name) ? restoredCmp : c
            )
          : prev.companiesList;

      const updated: AppData = {
        ...prev,
        company: restoredCmp,
        ...(updatedCompaniesList ? { companiesList: updatedCompaniesList } : {}),
        accountGroups: (prev.accountGroups || []).filter(g => !groupSet.has(g.id)),
        accounts: (prev.accounts || []).filter(a => !accSet.has(a.id)),
        parties: (prev.parties || []).filter(p => !partySet.has(p.id)),
        items: (prev.items || []).filter(i => !itemSet.has(i.id)),
        invoices: (prev.invoices || []).filter(i => !invSet.has(i.id)),
        purchaseInvoices: (prev.purchaseInvoices || []).filter(p => !purSet.has(p.id)),
        vouchers: (prev.vouchers || []).filter(v => !vchSet.has(v.id)),
        debitCreditNotes: (prev.debitCreditNotes || []).filter(n => !noteSet.has(n.id)),
      };
      const audited = logAuditAction(
        updated,
        'ERP XML Import Reverted',
        `Removed records imported from XML batch "${lastTallyImportBatch.fileName}".`
      );
      saveAppData(audited, sessionUser?.id);
      return audited;
    });

    try {
      localStorage.removeItem(tallyBatchStorageKey);
    } catch {
      // ignore
    }
    setLastTallyImportBatch(null);
    setToastMessage(
      isHindi
        ? '↩️ पिछला XML इम्पोर्ट सफलतापूर्वक हटा दिया गया!'
        : '↩️ Last XML import removed cleanly!'
    );
    setTimeout(() => setToastMessage(null), 4500);
  };

  // Handler: Remove ALL XML-imported records (_tal_ IDs) from current company
  const handleRemoveAllTallyData = () => {
    if (!requirePermission(rbac.canDeleteRecords && rbac.canImportData, 'सभी XML इम्पोर्ट डेटा हटाना', 'remove all XML imported records')) return;
    const isNotTal = (id?: string) => !(id && id.includes('_tal_'));
    setData(prev => {
      const updated: AppData = {
        ...prev,
        accountGroups: (prev.accountGroups || []).filter(g => isNotTal(g.id)),
        accounts: (prev.accounts || []).filter(a => isNotTal(a.id)),
        parties: (prev.parties || []).filter(p => isNotTal(p.id)),
        items: (prev.items || []).filter(i => isNotTal(i.id)),
        invoices: (prev.invoices || []).filter(i => isNotTal(i.id)),
        purchaseInvoices: (prev.purchaseInvoices || []).filter(p => isNotTal(p.id)),
        vouchers: (prev.vouchers || []).filter(v => isNotTal(v.id)),
        debitCreditNotes: (prev.debitCreditNotes || []).filter(n => isNotTal(n.id)),
      };
      const audited = logAuditAction(
        updated,
        'All XML Imported Records Removed',
        'Removed all XML imported ledgers, parties, items, invoices, and vouchers from current company.'
      );
      saveAppData(audited, sessionUser?.id);
      return audited;
    });

    try {
      localStorage.removeItem(tallyBatchStorageKey);
    } catch {
      // ignore
    }
    setLastTallyImportBatch(null);
    setToastMessage(
      isHindi
        ? '🧹 सभी XML इम्पोर्टेड डेटा सफलतापूर्वक हटा दिए गए!'
        : '🧹 All XML imported records removed cleanly!'
    );
    setTimeout(() => setToastMessage(null), 4500);
  };

  // Handler: Smart Duplicate Ledger & Party Merge (Audit + Consolidate Same-Name Accounts/Parties)
  const handleMergeDuplicateLedgers = (
    selectedClusterIds?: string[],
    balanceStrategy: 'KEEP_PRIMARY_OR_NONZERO' | 'SUM' = 'KEEP_PRIMARY_OR_NONZERO'
  ) => {
    if (!requirePermission(rbac.canBulkReclassify, 'डुप्लीकेट लेज़र मर्ज करना', 'merge duplicate ledgers and parties')) {
      return { mergedAccountsCount: 0, mergedPartiesCount: 0, relinkedEntriesCount: 0 };
    }
    const audit = findDuplicateLedgersAndParties(data);
    if (audit.totalDuplicateRecords === 0) {
      setToastMessage(
        isHindi
          ? '✅ कोई डुप्लीकेट लेज़र या पार्टी नहीं मिली — आपके खाते 100% साफ़ हैं!'
          : '✅ No duplicate ledgers or parties detected — your books are completely clean!'
      );
      setTimeout(() => setToastMessage(null), 4000);
      return { mergedAccountsCount: 0, mergedPartiesCount: 0, relinkedEntriesCount: 0 };
    }

    const res = mergeDuplicateLedgersAndParties(data, selectedClusterIds, balanceStrategy);
    const audited = logAuditAction(
      res.updatedData,
      'Duplicate Ledgers & Parties Consolidated',
      `Merged ${res.mergedAccountsCount} duplicate accounts & ${res.mergedPartiesCount} duplicate parties; relinked ${res.relinkedEntriesCount} ledger/voucher references.`
    );
    setData(audited);
    saveAppData(audited, sessionUser?.id);

    setToastMessage(
      isHindi
        ? `🧹 डुप्लीकेट सफाई पूर्ण! ${res.mergedAccountsCount} लेज़र और ${res.mergedPartiesCount} पार्टियाँ मर्ज हुईं (${res.relinkedEntriesCount} एंट्री लिंक अपडेटेड)।`
        : `🧹 Merged ${res.mergedAccountsCount} duplicate accounts & ${res.mergedPartiesCount} duplicate parties (${res.relinkedEntriesCount} references relinked).`
    );
    setTimeout(() => setToastMessage(null), 5500);
    return {
      mergedAccountsCount: res.mergedAccountsCount,
      mergedPartiesCount: res.mergedPartiesCount,
      relinkedEntriesCount: res.relinkedEntriesCount
    };
  };

  // Handler: Clean up verified unused ₹0.00 default system ledgers (explicitly approved by user)
  const handlePruneEmptySystemLedgers = (accountIds?: string[]) => {
    if (!requirePermission(rbac.canBulkReclassify || rbac.canDeleteRecords, 'खाली डिफ़ॉल्ट लेज़र हटाना', 'remove unused empty default ledgers')) {
      return { removedCount: 0 };
    }
    const res = pruneEmptySystemLedgers(data, accountIds);
    if (res.removedCount === 0) {
      return { removedCount: 0 };
    }
    const audited = logAuditAction(
      res.updatedData,
      'Unused Default Ledgers Cleaned',
      `Removed ${res.removedCount} zero-balance unused default template ledger(s): ${res.removedNames.slice(0, 8).join(', ')}${res.removedNames.length > 8 ? '...' : ''}.`
    );
    setData(audited);
    saveAppData(audited, sessionUser?.id);
    setToastMessage(
      isHindi
        ? `🧹 ${res.removedCount} खाली डिफ़ॉल्ट सिस्टम लेज़र सुरक्षित रूप से हटाए गए!`
        : `🧹 Removed ${res.removedCount} unused ₹0.00 default system ledger(s) cleanly!`
    );
    setTimeout(() => setToastMessage(null), 4500);
    return { removedCount: res.removedCount };
  };

  // Handler: Import Data from External Software (Vyapar, Busy, Marg, Zoho Books, QuickBooks, Excel/CSV)
  const handleImportExternalData = (payload: ExternalImportCommitPayload) => {
    if (!requirePermission(rbac.canImportData, 'अन्य सॉफ़्टवेयर डेटा इम्पोर्ट करना', 'import external software data')) return;
    const cleanPayload: ExternalImportCommitPayload = JSON.parse(JSON.stringify(payload));
    const savedSnap = savePreImportSnapshot(
      data,
      cleanPayload.fileName || 'External_Import.xlsx',
      cleanPayload.software,
      sessionUser?.id
    );
    if (savedSnap) setPreImportSnapshot(savedSnap);
    const batchRecord: ExternalLastImportBatch = {
      fileName: cleanPayload.fileName || 'External_Import.xlsx',
      software: cleanPayload.software,
      importedAt: new Date().toISOString(),
      accountIds: (cleanPayload.accounts || []).map(a => a.id),
      partyIds: (cleanPayload.parties || []).map(p => p.id),
      itemIds: (cleanPayload.items || []).map(i => i.id),
      invoiceIds: (cleanPayload.invoices || []).map(i => i.id),
      purchaseIds: (cleanPayload.purchaseInvoices || []).map(p => p.id),
      voucherIds: (cleanPayload.vouchers || []).map(v => v.id),
    };

    try {
      localStorage.setItem(externalBatchStorageKey, JSON.stringify(batchRecord));
    } catch {
      // ignore
    }
    setLastExternalImportBatch(batchRecord);

    setData(prev => {
      const itemStockMap = new Map(
        (cleanPayload.itemStockUpdates || []).map(u => [u.itemId, u])
      );
      const nextExistingItems = (prev.items || []).map(i => {
        const upd = itemStockMap.get(i.id);
        if (!upd) return i;
        const nextStock = Math.max(
          0,
          Math.round(((Number(i.currentStock) || 0) + (Number(upd.qtyDelta) || 0)) * 1000) / 1000
        );
        const nextPurchase =
          upd.purchasePrice !== undefined && upd.purchasePrice > 0
            ? upd.purchasePrice
            : i.purchasePrice;
        const nextSales =
          upd.salesPrice !== undefined &&
          upd.salesPrice > 0 &&
          (!i.salesPrice || i.salesPrice <= 0)
            ? upd.salesPrice
            : i.salesPrice;
        const stockChanged = Math.abs((Number(i.currentStock) || 0) - nextStock) > 0.0005;
        const rateChanged = Math.abs((Number(i.purchasePrice) || 0) - (Number(nextPurchase) || 0)) > 0.0005;
        return {
          ...i,
          currentStock: nextStock,
          purchasePrice: nextPurchase,
          salesPrice: nextSales,
          ...(stockChanged || rateChanged
            ? {
                closingStockValue: undefined,
                importedClosingQty: undefined,
                importedPurchasePrice: undefined,
              }
            : {}),
        };
      });

      let updated: AppData = {
        ...prev,
        accounts: [...(prev.accounts || []), ...(cleanPayload.accounts || [])],
        parties: [...(prev.parties || []), ...(cleanPayload.parties || [])],
        items: [...nextExistingItems, ...(cleanPayload.items || [])],
        invoices: [...(cleanPayload.invoices || []), ...(prev.invoices || [])],
        purchaseInvoices: [...(cleanPayload.purchaseInvoices || []), ...(prev.purchaseInvoices || [])],
        vouchers: [...(cleanPayload.vouchers || []), ...(prev.vouchers || [])],
      };

      (cleanPayload.parties || []).forEach(pty => {
        if (pty.gstin && pty.gstin !== 'URP') {
          updated = syncPartyDetailsAcrossAppData(updated, pty);
        }
      });

      const audited = logAuditAction(
        updated,
        'External Software Data Imported',
        `Imported ${cleanPayload.software} (${cleanPayload.entityType}) from "${batchRecord.fileName}": ${cleanPayload.parties.length} Parties, ${cleanPayload.items.length} Items, ${cleanPayload.accounts.length} Accounts, ${cleanPayload.invoices.length} Sales, ${cleanPayload.purchaseInvoices.length} Purchases, ${cleanPayload.vouchers.length} Vouchers.`
      );
      saveAppData(audited, sessionUser?.id);
      return audited;
    });

    if (cleanPayload.maxDate && !isDateInFinancialYear(cleanPayload.maxDate, selectedFYStart)) {
      const targetFy = normalizeFYStartDate(getFinancialYearStartForDate(cleanPayload.maxDate));
      setSelectedFYStart(targetFy);
    }

    const total =
      cleanPayload.parties.length +
      cleanPayload.items.length +
      cleanPayload.accounts.length +
      cleanPayload.invoices.length +
      cleanPayload.purchaseInvoices.length +
      cleanPayload.vouchers.length;

    setToastMessage(
      isHindi
        ? `🌐 ${cleanPayload.software} इम्पोर्ट पूर्ण! कुल ${total} रिकॉर्ड सहेजे गए।`
        : `🌐 ${cleanPayload.software} Import Complete! Saved ${total} records cleanly.`
    );
    setTimeout(() => setToastMessage(null), 5000);
  };

  const handleUndoLastExternalImport = () => {
    if (!requirePermission(rbac.canImportData && rbac.canDeleteRecords, 'बाहरी इम्पोर्ट पूर्ववत करना', 'undo last external import')) return;
    if (!lastExternalImportBatch) return;
    const accSet = new Set(lastExternalImportBatch.accountIds);
    const partySet = new Set(lastExternalImportBatch.partyIds);
    const itemSet = new Set(lastExternalImportBatch.itemIds);
    const invSet = new Set(lastExternalImportBatch.invoiceIds);
    const purSet = new Set(lastExternalImportBatch.purchaseIds);
    const vchSet = new Set(lastExternalImportBatch.voucherIds);

    setData(prev => {
      const updated: AppData = {
        ...prev,
        accounts: (prev.accounts || []).filter(a => !accSet.has(a.id)),
        parties: (prev.parties || []).filter(p => !partySet.has(p.id)),
        items: (prev.items || []).filter(i => !itemSet.has(i.id)),
        invoices: (prev.invoices || []).filter(i => !invSet.has(i.id)),
        purchaseInvoices: (prev.purchaseInvoices || []).filter(p => !purSet.has(p.id)),
        vouchers: (prev.vouchers || []).filter(v => !vchSet.has(v.id)),
      };
      const audited = logAuditAction(
        updated,
        'External Import Reverted',
        `Removed records imported from "${lastExternalImportBatch.fileName}".`
      );
      saveAppData(audited, sessionUser?.id);
      return audited;
    });

    try {
      localStorage.removeItem(externalBatchStorageKey);
    } catch {
      // ignore
    }
    setLastExternalImportBatch(null);
    setToastMessage(
      isHindi
        ? '↩️ पिछला बाहरी सॉफ़्टवेयर इम्पोर्ट सफलतापूर्वक हटा दिया गया!'
        : '↩️ Last external software import removed cleanly!'
    );
    setTimeout(() => setToastMessage(null), 4500);
  };

  const handleRemoveAllExternalData = () => {
    if (!requirePermission(rbac.canDeleteRecords && rbac.canImportData, 'सभी बाहरी इम्पोर्ट डेटा हटाना', 'remove all external imported data')) return;
    const isNotExt = (id?: string) => !(id && id.includes('_ext_'));
    setData(prev => {
      const updated: AppData = {
        ...prev,
        accounts: (prev.accounts || []).filter(a => isNotExt(a.id)),
        parties: (prev.parties || []).filter(p => isNotExt(p.id)),
        items: (prev.items || []).filter(i => isNotExt(i.id)),
        invoices: (prev.invoices || []).filter(i => isNotExt(i.id)),
        purchaseInvoices: (prev.purchaseInvoices || []).filter(p => isNotExt(p.id)),
        vouchers: (prev.vouchers || []).filter(v => isNotExt(v.id)),
      };
      const audited = logAuditAction(
        updated,
        'All External Imported Records Removed',
        'Removed all Excel/CSV/other-software imported records from current company.'
      );
      saveAppData(audited, sessionUser?.id);
      return audited;
    });

    try {
      localStorage.removeItem(externalBatchStorageKey);
    } catch {
      // ignore
    }
    setLastExternalImportBatch(null);
    setToastMessage(
      isHindi
        ? '🧹 सभी Excel / अन्य सॉफ़्टवेयर इम्पोर्टेड डेटा हटा दिए गए!'
        : '🧹 All external software imported records removed cleanly!'
    );
    setTimeout(() => setToastMessage(null), 4500);
  };

  const handleAddAuditLog = (action: string, description: string) => {
    if (!requirePermission(!rbac.isReadOnly, 'मैन्युअल ऑडिट टिप्पणी जोड़ना', 'add manual audit entries')) return;
    setData((prev) => logAuditAction(prev, action, description, activeUser?.name || effectiveRole));
  };

  // Handle App Data Reset
  const handleResetSampleData = () => {
    if (!requirePermission(rbac.canResetWorkspace, 'वर्कस्पेस रीसेट करना', 'reset workspace data')) return;
    setShowResetModal(true);
  };

  const handleResetToCleanMasterProfile = () => {
    const uid = sessionUser?.id || firebaseUser?.uid || null;
    const removedDemoCount = clearAllDemoSandboxStores();
    flushPendingAppDataSave();
    (data.companiesList || []).forEach((cmp) => {
      if (cmp?.id) removeCompanyStoreFromLocalStorage(cmp.id, uid);
    });
    clearUserLocalData(uid);
    try {
      localStorage.removeItem(tallyBatchStorageKey);
      localStorage.removeItem(externalBatchStorageKey);
      localStorage.setItem(`hv_company_initialized_${uid || 'default'}`, '1');
    } catch {
      // ignore
    }
    clearPreImportSnapshot(uid);
    setPreImportSnapshot(null);
    setLastTallyImportBatch(null);
    setLastExternalImportBatch(null);

    const userEmail = sessionUser?.email || firebaseUser?.email || null;
    const cleanCompanyId = uid ? `cmp_${uid}` : 'cmp_1';
    const preservedCleanData = createCleanMasterAppData(cleanCompanyId, userEmail, data);

    const baseCfg = buildAppConfigForCompany(DEFAULT_APP_CONFIG, preservedCleanData.company);
    const cleanAppConfig: AppConfiguration = {
      ...baseCfg,
      enableBarcodePos: true,
      enableRetailBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
      accountingWithoutInventory: false,
    };
    saveAppConfig(cleanAppConfig);
    setAppConfig(cleanAppConfig);

    setActiveCompanyId(cleanCompanyId, uid);
    activeCompanyIdRef.current = cleanCompanyId;
    clearTransientCompanyViewState();
    setActiveTab('dashboard');
    setData(preservedCleanData);
    saveAppData(preservedCleanData, uid, { immediate: true, suppressCloudEvent: true });
    setIsUnlocked(true);
    setShowResetModal(false);

    setToastMessage(
      isHindi
        ? `✅ ${removedDemoCount > 0 ? `${removedDemoCount} अतिरिक्त/डेमो प्रोफाइल हटाई गईं और ` : ''}एक साफ़ "${MASTER_COMPANY_DEFAULTS.name}" (भोपाल, मध्य प्रदेश - 23, Unregistered) मास्टर प्रोफाइल रीसेट हो गई!`
        : `✅ Consolidated to a single clean ${MASTER_COMPANY_DEFAULTS.name} profile (Bhopal, MP - 23, Unregistered)${removedDemoCount > 0 ? ` and cleared ${removedDemoCount} demo sandbox(es)` : ''}!`
    );
    setTimeout(() => setToastMessage(null), 5500);
  };

  const confirmResetDataNow = () => {
    if (!requirePermission(rbac.canResetWorkspace, 'वर्कस्पेस रीसेट करना', 'reset workspace data')) return;
    handleResetToCleanMasterProfile();
  };

  // Super Admin 1-click: wipe all [DEMO] sandboxes & re-initialize clean HisabVeda Infotech (Bhopal, MP - 23, Unregistered)
  const handleResetAllDemoAndReinitClean = () => {
    if (!isSuperAdmin) return;
    if (!requirePermission(rbac.canResetWorkspace, 'सभी डेमो रीसेट करना', 'reset all demo data')) return;
    handleResetToCleanMasterProfile();
  };

  // Load Sample Demo Data on demand (strictly Super Admin / Software Seller only)
  const handleLoadSampleDemoData = () => {
    if (!isSuperAdmin) return;
    if (!requirePermission(rbac.canResetWorkspace, 'सैंपल डेमो डेटा लोड करना', 'load sample demo data')) return;
    const companyId = sessionUser?.id ? `cmp_${sessionUser.id}` : data.company.id;
    const demoData = createSampleDemoData(companyId, data.license);
    demoData.company = { ...demoData.company, isConfigured: true };
    try {
      localStorage.setItem(`hv_company_initialized_${sessionUser?.id || 'default'}`, '1');
    } catch {
      // ignore
    }
    const updated = logAuditAction(
      demoData,
      'Sample Demo Data Loaded',
      'User loaded sample demo invoices, vouchers, parties, and stock items from Settings for practice.'
    );
    setData(updated);
    if (sessionUser?.id) {
      saveAppData(updated, sessionUser.id);
    } else {
      saveAppData(updated);
    }
    setToastMessage(
      isHindi
        ? '✅ प्रैक्टिस के लिए सैंपल डेमो डेटा लोड हो गया है! आप कभी भी Settings से साफ़ डेटा रीसेट कर सकते हैं।'
        : '✅ Sample demo data loaded for practice! You can reset to a clean workspace anytime.'
    );
    setTimeout(() => setToastMessage(null), 4500);
  };

  const unreconciledCount = useMemo(
    () => (fyData.bankStatements || []).filter(s => !s.isReconciled).length,
    [fyData.bankStatements]
  );
  const pendingInvoicesCount = useMemo(
    () =>
      (fyData.invoices || []).filter(
        i => i.status !== 'PAID' && i.status !== 'CANCELLED' && i.invoiceType !== 'DELIVERY_CHALLAN'
      ).length,
    [fyData.invoices]
  );
  const lowStockCount = useMemo(
    () => (fyData.items || []).filter(i => Number(i.currentStock || 0) <= Number(i.minStockLevel || i.minStockAlert || 5)).length,
    [fyData.items]
  );
  const workspaceScaleStyle = useMemo(
    () => ({ '--hv-scale': zoomLevel / 100 } as React.CSSProperties),
    [zoomLevel]
  );

  // Mobile & Android Hardware/Gesture Back Button Navigation State & History Stack Sync
  const openModalCount = [
    showResetModal,
    showAdminLicenseGenModal,
    showCaAuditorFileModal,
    showShortcutsModal,
    showUserManualModal,
    showSwitchDemoModal,
    showQuickIndustryDemoModal,
    showConfigureModal,
    Boolean(printInvoice),
    Boolean(printingDebitCreditNote),
    Boolean(editingPurchaseBill),
    showInvoiceModal,
    showJournalModal,
    showPaymentModal,
    showReceiptModal,
    showContraModal,
    showDebitCreditNoteModal,
    showEWayBillModal,
    showMasterPinModal,
    showUserModal,
    showCompanyModal,
    showSecurityModal,
    showLicenseModal && !isLicenseHardLocked && !needsFirstTimeTrialOnboarding,
    showCloudSyncModal,
    showMobileModal,
    showFeedbackModal,
    showSoftwareUpdateModal,
  ].filter(Boolean).length;

  const isErpWorkspaceActive = Boolean(
    ((sessionUser && firebaseUser && authChecked) || isCaAuditorMode) &&
    !isLanClientView &&
    !isCloudClientView &&
    !forceWebsiteView &&
    !showCustomerPortal &&
    (isSuperAdmin || isCaAuditorMode || (!deviceLockMismatch && !isCheckingDeviceLock)) &&
    !needsMobileOtpVerification &&
    (isDesktopRuntime
      ? (isDesktopOperatorUnlocked || isCaAuditorMode || isDemoShareMode)
      : (isUnlocked || isCaAuditorMode || !data.pinRequired || !data.securityPin))
  );
  isInErpWorkspaceRef.current = isErpWorkspaceActive;

  const activeTabRef = useRef<NavTab>(activeTab);
  activeTabRef.current = activeTab;
  const isMobileDrawerOpenRef = useRef<boolean>(isMobileDrawerOpen);
  isMobileDrawerOpenRef.current = isMobileDrawerOpen;
  const selectedLedgerAccountIdRef = useRef<string | null>(selectedLedgerAccountId);
  selectedLedgerAccountIdRef.current = selectedLedgerAccountId;
  const openModalCountRef = useRef<number>(openModalCount);
  openModalCountRef.current = openModalCount;

  const tabHistoryRef = useRef<NavTab[]>([]);
  const prevTabForHistoryRef = useRef<NavTab>(activeTab);
  const prevDrawerOpenForHistoryRef = useRef<boolean>(isMobileDrawerOpen);
  const prevModalCountForHistoryRef = useRef<number>(openModalCount);
  const pushedHistoryDepthRef = useRef<number>(0);
  const historySeqRef = useRef<number>(0);
  const navChangeFromBackRef = useRef<boolean>(false);
  const lastDashboardBackPressRef = useRef<number | null>(null);
  const exitBackToastTimerRef = useRef<number | null>(null);
  const lastNativeBackHandledAtRef = useRef<number>(0);

  const pushErpHistoryState = (kind: 'base' | 'drawer' | 'modal' | 'tab' | 'exit-guard', tab?: NavTab) => {
    if (typeof window === 'undefined' || !window.history?.pushState) return;
    if (window.location.protocol === 'file:' || window.location.protocol === 'app:') return;
    try {
      historySeqRef.current += 1;
      window.history.pushState(
        {
          hvErpNav: true,
          kind,
          tab: tab || activeTabRef.current,
          seq: historySeqRef.current,
        },
        '',
        window.location.href
      );
      pushedHistoryDepthRef.current += 1;
    } catch {
      // ignore pushState errors in restricted frames
    }
  };

  // Push baseline history guard upon entering the ERP workspace
  useEffect(() => {
    if (!isErpWorkspaceActive || isDesktopRuntime) return;
    if (typeof window !== 'undefined' && !window.history.state?.hvErpNav) {
      pushErpHistoryState('base', activeTabRef.current);
    }
  }, [isErpWorkspaceActive, isDesktopRuntime]);

  // Push history entry whenever the mobile sidebar drawer opens
  useEffect(() => {
    const wasOpen = prevDrawerOpenForHistoryRef.current;
    prevDrawerOpenForHistoryRef.current = isMobileDrawerOpen;
    if (!isErpWorkspaceActive) return;
    if (!wasOpen && isMobileDrawerOpen) {
      lastDashboardBackPressRef.current = null;
      setExitBackToastVisible((prev) => (prev ? false : prev));
      if (!isDesktopRuntime) {
        pushErpHistoryState('drawer');
      }
    }
  }, [isMobileDrawerOpen, isErpWorkspaceActive, isDesktopRuntime]);

  // Push history entry whenever any modal/dialog opens
  useEffect(() => {
    const prevCount = prevModalCountForHistoryRef.current;
    prevModalCountForHistoryRef.current = openModalCount;
    if (!isErpWorkspaceActive) return;
    if (openModalCount > prevCount) {
      lastDashboardBackPressRef.current = null;
      setExitBackToastVisible((prev) => (prev ? false : prev));
      if (!isDesktopRuntime) {
        pushErpHistoryState('modal');
      }
    }
  }, [openModalCount, isErpWorkspaceActive, isDesktopRuntime]);

  // Track visited tabs and push history entry when navigating away from Dashboard (or between modules)
  useEffect(() => {
    const prevTab = prevTabForHistoryRef.current;
    prevTabForHistoryRef.current = activeTab;
    if (!isErpWorkspaceActive) return;
    if (prevTab !== activeTab) {
      lastDashboardBackPressRef.current = null;
      setExitBackToastVisible((prev) => (prev ? false : prev));
      if (navChangeFromBackRef.current) {
        navChangeFromBackRef.current = false;
      } else {
        tabHistoryRef.current = pushTabHistory(tabHistoryRef.current, prevTab, activeTab, 'dashboard');
        if (!isDesktopRuntime && activeTab !== 'dashboard') {
          pushErpHistoryState('tab', activeTab);
        }
      }
    }
  }, [activeTab, isErpWorkspaceActive, isDesktopRuntime]);

  // Intercept browser popstate, Capacitor App backButton, and Cordova backbutton events
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const hasVisibleModuleModal = (): boolean => {
      if (typeof document === 'undefined') return false;
      const candidates = document.querySelectorAll(
        '[role="dialog"]:not([data-hv-sidebar-drawer]), .fixed.inset-0:not([data-hv-sidebar-backdrop]):not([data-hv-no-back-close])'
      );
      for (let i = 0; i < candidates.length; i += 1) {
        const el = candidates[i] as HTMLElement;
        if (el.getAttribute('aria-hidden') === 'true') continue;
        const style = window.getComputedStyle(el);
        if (style.display !== 'none' && style.visibility !== 'hidden' && style.pointerEvents !== 'none') {
          return true;
        }
      }
      return false;
    };

    const executeMobileBackStep = (source: 'popstate' | 'capacitor') => {
      if (!isInErpWorkspaceRef.current) return;

      const hasChildModal = openModalCountRef.current === 0 && hasVisibleModuleModal();
      const action = resolveMobileBackAction<NavTab>({
        hasOpenModal: openModalCountRef.current > 0 || hasChildModal,
        isMobileDrawerOpen: isMobileDrawerOpenRef.current,
        hasLedgerDrilldown:
          activeTabRef.current === 'ledger' && Boolean(selectedLedgerAccountIdRef.current),
        activeTab: activeTabRef.current,
        tabHistory: tabHistoryRef.current,
        nowMs: Date.now(),
        lastDashboardBackPressMs: lastDashboardBackPressRef.current,
        doubleBackWindowMs: EXIT_BACK_DOUBLE_PRESS_WINDOW_MS,
        dashboardTab: 'dashboard',
      });

      if (action.step === 'CLOSE_MODAL') {
        const closedAppModal = closeTopModalRef.current();
        if (!closedAppModal && hasChildModal) {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          window.dispatchEvent(new CustomEvent('hisabveda:escape'));
        }
        if (source === 'popstate' && pushedHistoryDepthRef.current === 0) {
          pushErpHistoryState('base');
        }
        return;
      }

      if (action.step === 'CLOSE_DRAWER') {
        setIsMobileDrawerOpen(false);
        if (source === 'popstate' && pushedHistoryDepthRef.current === 0) {
          pushErpHistoryState('base');
        }
        return;
      }

      if (action.step === 'CLEAR_LEDGER_DRILLDOWN') {
        setSelectedLedgerAccountId(null);
        if (source === 'popstate' && pushedHistoryDepthRef.current === 0) {
          pushErpHistoryState('base');
        }
        return;
      }

      if (action.step === 'NAVIGATE_BACK_TAB') {
        tabHistoryRef.current = action.nextHistory;
        navChangeFromBackRef.current = true;
        setActiveTab(action.targetTab);
        setSelectedLedgerAccountId(null);
        if (source === 'popstate' && pushedHistoryDepthRef.current === 0) {
          pushErpHistoryState('base', action.targetTab);
        }
        return;
      }

      if (action.step === 'SHOW_EXIT_TOAST') {
        lastDashboardBackPressRef.current = action.nextLastBackPressMs;
        setExitBackToastVisible(true);
        if (exitBackToastTimerRef.current !== null) {
          window.clearTimeout(exitBackToastTimerRef.current);
        }
        exitBackToastTimerRef.current = window.setTimeout(() => {
          setExitBackToastVisible(false);
          lastDashboardBackPressRef.current = null;
          exitBackToastTimerRef.current = null;
        }, EXIT_BACK_DOUBLE_PRESS_WINDOW_MS);

        if (source === 'popstate') {
          pushErpHistoryState('exit-guard', 'dashboard');
        }
        return;
      }

      if (action.step === 'EXIT_APP') {
        lastDashboardBackPressRef.current = null;
        setExitBackToastVisible(false);
        if (exitBackToastTimerRef.current !== null) {
          window.clearTimeout(exitBackToastTimerRef.current);
          exitBackToastTimerRef.current = null;
        }
        const capApp = (window as unknown as {
          Capacitor?: { Plugins?: { App?: { exitApp?: () => Promise<void> | void; minimizeApp?: () => Promise<void> | void } } };
        })?.Capacitor?.Plugins?.App;

        if (capApp?.minimizeApp) {
          void capApp.minimizeApp();
          return;
        }
        if (capApp?.exitApp) {
          void capApp.exitApp();
          return;
        }

        if (source === 'popstate') {
          allowBrowserExitRef.current = true;
          const remaining = pushedHistoryDepthRef.current;
          pushedHistoryDepthRef.current = 0;
          if (remaining > 0) {
            window.history.go(-remaining);
          } else {
            window.history.back();
          }
        }
      }
    };

    const handlePopState = () => {
      if (isDesktopRuntime || !isInErpWorkspaceRef.current) return;
      if (allowBrowserExitRef.current) {
        allowBrowserExitRef.current = false;
        return;
      }
      pushedHistoryDepthRef.current = Math.max(0, pushedHistoryDepthRef.current - 1);
      executeMobileBackStep('popstate');
    };

    const handleDocumentBackButton = (e: Event) => {
      if (!isInErpWorkspaceRef.current) return;
      const now = Date.now();
      if (now - lastNativeBackHandledAtRef.current < 80) return;
      lastNativeBackHandledAtRef.current = now;
      e.preventDefault?.();
      executeMobileBackStep('capacitor');
    };

    window.addEventListener('popstate', handlePopState);
    document.addEventListener('backbutton', handleDocumentBackButton);

    let capListenerRemoved = false;
    let capBackHandle: { remove?: () => Promise<void> | void } | null = null;
    const capApp = (window as unknown as {
      Capacitor?: {
        Plugins?: {
          App?: {
            addListener?: (
              eventName: 'backButton',
              cb: (info: { canGoBack?: boolean }) => void
            ) => Promise<{ remove: () => Promise<void> }> | { remove: () => void };
          };
        };
      };
    })?.Capacitor?.Plugins?.App;

    if (capApp?.addListener) {
      try {
        const res = capApp.addListener('backButton', () => {
          if (!isInErpWorkspaceRef.current) return;
          lastNativeBackHandledAtRef.current = Date.now();
          executeMobileBackStep('capacitor');
        });
        if (res && typeof (res as Promise<{ remove: () => Promise<void> }>).then === 'function') {
          void (res as Promise<{ remove: () => Promise<void> }>).then((handle) => {
            if (capListenerRemoved) {
              void handle?.remove?.();
            } else {
              capBackHandle = handle;
            }
          });
        } else {
          capBackHandle = res as { remove?: () => void };
        }
      } catch {
        // ignore Capacitor listener setup error on non-native runtimes
      }
    }

    return () => {
      capListenerRemoved = true;
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('backbutton', handleDocumentBackButton);
      if (capBackHandle?.remove) {
        void capBackHandle.remove();
      }
      if (exitBackToastTimerRef.current !== null) {
        window.clearTimeout(exitBackToastTimerRef.current);
        exitBackToastTimerRef.current = null;
      }
    };
  }, [isDesktopRuntime]);

  const routeSuspenseFallback = (
    <div className="hv-app-shell min-h-screen bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-4 text-[var(--text-secondary)] gap-3 font-sans">
      <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      <p className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
        {isHindi ? 'इंटरफ़ेस लोड हो रहा है...' : 'Loading HisabVeda ERP...'}
      </p>
    </div>
  );

  // Local Wi-Fi / LAN Multi-PC & Mobile Live View (bypasses Firebase auth; gated by server pairing code)
  if (isLanClientView) {
    return (
      <React.Suspense fallback={routeSuspenseFallback}>
        <LanLiveView isHindi={isHindi} initialCode={urlLanPairCode} />
      </React.Suspense>
    );
  }

  const renderAdminLicenseGeneratorModal = () =>
    isWebBrowserAdminGeneratorEnabled && AdminLicenseGeneratorModal && showAdminLicenseGenModal ? (
      <React.Suspense fallback={null}>
        <AdminLicenseGeneratorModal
          isOpen={true}
          isHindi={isHindi}
          prefillHwid={adminLicenseGenPrefill?.hwid}
          prefillOwnerName={adminLicenseGenPrefill?.ownerName}
          prefillWhatsapp={adminLicenseGenPrefill?.whatsapp}
          onOpenQuickIndustryDemo={
            isSuperAdmin
              ? () => setShowQuickIndustryDemoModal(true)
              : undefined
          }
          onClose={() => {
            setShowAdminLicenseGenModal(false);
            setAdminLicenseGenPrefill(null);
          }}
        />
      </React.Suspense>
    ) : null;

  const renderPwaUpdateBanner = () => (
    <>
      <OfflineIndicator isHindi={isHindi} />
    </>
  );

  const renderCaAuditorFileModal = () =>
    showCaAuditorFileModal ? (
      <React.Suspense fallback={null}>
        <CaAuditorFileModal
          isOpen={true}
          isHindi={isHindi}
          hasLoadedClientFile={isCaAuditorMode}
          verifiedAuditor={verifiedCaAuditor}
          onAuditorVerified={(profile) => setVerifiedCaAuditor(profile)}
          onLoadClientWorkspaces={handleLoadCaClientWorkspaces}
          onClose={() => setShowCaAuditorFileModal(false)}
        />
      </React.Suspense>
    ) : null;

  // Public Website Page (Web Browser Only — renders immediately on first frame without waiting for Firebase Auth)
  if (!isAuthenticated && !isCaAuditorMode && !isDesktopRuntime && !showWebAuthScreen) {
    return (
      <>
        <SalesPage
          isHindi={isHindi}
          onLaunchDemo={() => {
            setPortalAuthMode(false);
            setShowCustomerPortal(false);
            setShowWebAuthScreen(true);
            try {
              if (window.history?.pushState) {
                window.history.pushState({ route: '/app' }, '', '/app');
              }
            } catch {
              // ignore
            }
          }}
          onOpenCustomerPortal={openCustomerPortalView}
          isSignedInPortal={isAuthenticated}
          onToggleLanguage={() => setIsHindi((prev) => !prev)}
          onOpenCaAuditorMode={() => setShowCaAuditorFileModal(true)}
        />
        {renderCaAuditorFileModal()}
        {renderAdminLicenseGeneratorModal()}
        {renderPwaUpdateBanner()}
      </>
    );
  }

  // Wait for Firebase Auth verification before deciding session validity when entering Auth/ERP workspace
  if (!authChecked && !isCaAuditorMode) {
    return (
      <div className="hv-app-shell min-h-screen bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-4 text-[var(--text-secondary)] gap-3 font-sans">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
          {isHindi ? 'सुरक्षित लॉगिन सत्र जाँचा जा रहा है...' : 'Verifying secure session...'}
        </p>
      </div>
    );
  }

  // Unauthenticated Guard Screen
  if (!isAuthenticated && !isCaAuditorMode) {
    return (
      <>
        <React.Suspense fallback={routeSuspenseFallback}>
          <AuthScreen
            isHindi={isHindi}
            portalMode={portalAuthMode || showCustomerPortal}
            onLoginSuccess={handleLoginSuccess}
            registeredUsers={registeredUsers}
            onRegisterUser={handleRegisterUser}
            masterPin={data.securityPin}
            onResetPassword={handleResetUserPassword}
            onBackToWebsite={!isDesktopRuntime ? backToWebsiteFromPortal : undefined}
            onOpenCaAuditorMode={() => setShowCaAuditorFileModal(true)}
          />
        </React.Suspense>
        {renderCaAuditorFileModal()}
        {renderAdminLicenseGeneratorModal()}
        {renderPwaUpdateBanner()}
      </>
    );
  }

  // Logged-in User Viewing Official Product Website (without losing ERP session)
  if (forceWebsiteView && isAuthenticated && !isCaAuditorMode) {
    return (
      <>
        <SalesPage
          isHindi={isHindi}
          showBackToErp={true}
          onBackToErp={() => setForceWebsiteView(false)}
          onLaunchDemo={() => setForceWebsiteView(false)}
          onOpenCustomerPortal={
            !isDesktopRuntime
              ? () => {
                  setForceWebsiteView(false);
                  openCustomerPortalView();
                }
              : undefined
          }
          isSignedInPortal={true}
          onToggleLanguage={() => setIsHindi((prev) => !prev)}
          onOpenCaAuditorMode={() => {
            setForceWebsiteView(false);
            setShowCaAuditorFileModal(true);
          }}
        />
        {renderCaAuditorFileModal()}
        {renderAdminLicenseGeneratorModal()}
        {renderPwaUpdateBanner()}
      </>
    );
  }

  // Strict Hardware Device Binding Guard (blocks both Customer Portal and ERP Dashboard for mismatched customer devices; Super Admin always bypasses)
  if (!isSuperAdmin && !isCaAuditorMode && deviceLockMismatch) {
    return (
      <>
        <DeviceMismatchWarningModal
          mismatch={deviceLockMismatch}
          isHindi={isHindi}
          isRefreshing={isCheckingDeviceLock}
          onRefreshCheck={() => {
            void runDeviceLockVerification();
          }}
          onLogout={handleLogout}
        />
        {renderPwaUpdateBanner()}
      </>
    );
  }

  if (!isSuperAdmin && !isCaAuditorMode && isCheckingDeviceLock) {
    return (
      <div className="hv-app-shell min-h-screen bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-4 text-[var(--text-secondary)] gap-3 font-sans">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">
          {isHindi ? 'डिवाइस सुरक्षा लॉक जाँचा जा रहा है...' : 'Verifying authorized hardware device...'}
        </p>
      </div>
    );
  }

  if (isCloudClientView) {
    return (
      <React.Suspense fallback={routeSuspenseFallback}>
        <LanLiveView
          isHindi={isHindi}
          initialMode="CLOUD"
          cloudCompanyId={urlCloudCompanyId || data.company.id}
        />
      </React.Suspense>
    );
  }

  // Customer Account & Licensing Portal (/portal or /account — Web Browser Only)
  if (!isDesktopRuntime && showCustomerPortal && !isCaAuditorMode) {
    return (
      <>
        <React.Suspense fallback={routeSuspenseFallback}>
          <CustomerDashboard
            firebaseUser={firebaseUser}
            sessionUser={sessionUser}
            companyDetails={data.company}
            activeLicense={data.license}
            trialStatus={trialStatus}
            isSuperAdmin={isSuperAdmin}
            canOpenAdminLicenseGenerator={isWebBrowserAdminGeneratorEnabled}
            onOpenWebErp={() => enterWebErpFromPortal('dashboard')}
            onOpenErpAdminPanel={
              isSuperAdmin ? () => enterWebErpFromPortal('settings') : undefined
            }
            onOpenQuickIndustryDemo={
              isSuperAdmin
                ? () => {
                    enterWebErpFromPortal('dashboard');
                    setShowQuickIndustryDemoModal(true);
                  }
                : undefined
            }
            onOpenAdminLicenseGenerator={
              isWebBrowserAdminGeneratorEnabled
                ? (prefill) => {
                    setAdminLicenseGenPrefill(prefill || null);
                    setShowAdminLicenseGenModal(true);
                  }
                : undefined
            }
            onOpenMarketingHome={backToWebsiteFromPortal}
            onProfileSynced={(updatedProfile) => {
              setSessionUser((prev) => (prev ? { ...prev, ...updatedProfile } : updatedProfile));
              setActiveUser((prev) =>
                prev && prev.id === updatedProfile.id ? { ...prev, ...updatedProfile } : prev
              );
              setData((prev) => {
                const nextData: AppData = {
                  ...prev,
                  company: {
                    ...prev.company,
                    name: updatedProfile.businessName || prev.company.name,
                    phone: updatedProfile.phone || prev.company.phone,
                    address: updatedProfile.address || prev.company.address,
                    gstin: updatedProfile.gstin !== undefined ? updatedProfile.gstin : prev.company.gstin,
                  },
                };
                saveAppData(nextData, sessionUserRef.current?.id);
                return nextData;
              });
            }}
            onLogout={() => {
              setShowCustomerPortal(false);
              setPortalAuthMode(false);
              navigatePortalPath('/');
              handleLogout();
            }}
          />
        </React.Suspense>
        {renderAdminLicenseGeneratorModal()}
        {renderPwaUpdateBanner()}
      </>
    );
  }

  // Mandatory One-Time Mobile Number & OTP Verification Gate (Desktop EXE first-launch & Mobile/Web ERP)
  if (needsMobileOtpVerification) {
    return (
      <>
        <React.Suspense fallback={routeSuspenseFallback}>
          <MobileOtpGateModal
            isHindi={isHindi}
            defaultFullName={sessionUser?.name || firebaseUser?.displayName || ''}
            defaultBusinessName={data.company?.name && data.company.name !== 'My Business' ? data.company.name : ''}
            defaultPhone={data.company?.phone || data.license?.trialMobile || ''}
            onOpenCaAuditorMode={() => setShowCaAuditorFileModal(true)}
            onLogout={handleLogout}
            onVerified={(verifiedLead) => {
              setMobileVerifiedRecord(verifiedLead);
              setData((prev) => {
                const updatedCompany: CompanyDetails = {
                  ...prev.company,
                  phone: prev.company?.phone?.trim() ? prev.company.phone : `+91 ${verifiedLead.phone}`,
                  mobileOtpVerified: true,
                  verifiedMobile: verifiedLead.phone,
                  verifiedMobileAtIso: verifiedLead.verifiedAtIso,
                  verifiedOwnerName: verifiedLead.fullName,
                };
                const updatedLicense = prev.license
                  ? {
                      ...prev.license,
                      trialMobile: prev.license.trialMobile || `+91 ${verifiedLead.phone}`,
                      registeredOwner: prev.license.registeredOwner || verifiedLead.businessName,
                    }
                  : prev.license;
                const updated: AppData = {
                  ...prev,
                  company: updatedCompany,
                  ...(updatedLicense ? { license: updatedLicense } : {}),
                };
                saveAppData(updated, sessionUser?.id, { immediate: true });
                return updated;
              });
              setToastMessage(
                isHindi
                  ? '✅ मोबाइल नंबर सफलतापूर्वक सत्यापित हो गया!'
                  : '✅ Mobile number verified! Continuing to setup.'
              );
              setTimeout(() => setToastMessage(null), 4000);
            }}
          />
        </React.Suspense>
        {renderCaAuditorFileModal()}
        {renderPwaUpdateBanner()}
      </>
    );
  }

  // First-Time Company Creation Wizard (shown on launch if no company exists/configured yet)
  const companyInitializedFlag = (() => {
    try {
      return localStorage.getItem(`hv_company_initialized_${sessionUser?.id || 'default'}`) === '1';
    } catch {
      return false;
    }
  })();
  const hasExistingTransactions =
    (data.invoices?.length || 0) > 0 ||
    (data.purchaseInvoices?.length || 0) > 0 ||
    (data.vouchers?.length || 0) > 0 ||
    (data.items?.length || 0) > 0 ||
    (data.parties?.length || 0) > 0;
  const isCompanyUnconfigured =
    !data.company?.isConfigured &&
    !companyInitializedFlag &&
    (!data.company?.name || data.company.name.trim() === '' || data.company.name.trim() === 'My Business') &&
    !data.company?.gstin &&
    !hasExistingTransactions;

  if (
    !isCaAuditorMode &&
    !isDemoShareMode &&
    cloudSyncStatus !== 'syncing' &&
    !isLicenseHardLocked &&
    isCompanyUnconfigured
  ) {
    return (
      <>
        <React.Suspense fallback={routeSuspenseFallback}>
          <FirstTimeCompanyWizard
            data={data}
            isHindi={isHindi}
            allowAllIndustryPresets={editionEntitlements.allowAllIndustryPresets}
            onUpgradePlan={() => setShowLicenseModal(true)}
            prefillBusinessName={mobileVerifiedRecord?.businessName || ''}
            prefillPhone={mobileVerifiedRecord?.phone ? `+91 ${mobileVerifiedRecord.phone}` : ''}
            onCompleteCreateCompany={(configuredCmp) => {
              const nextCmp: CompanyDetails = {
                ...configuredCmp,
                isConfigured: true,
                ...(mobileVerifiedRecord && isValidIndianMobile(mobileVerifiedRecord.phone)
                  ? {
                      mobileOtpVerified: true,
                      verifiedMobile: mobileVerifiedRecord.phone,
                      verifiedMobileAtIso: mobileVerifiedRecord.verifiedAtIso,
                      verifiedOwnerName: mobileVerifiedRecord.fullName,
                    }
                  : {}),
              };
              try {
                localStorage.setItem(`hv_company_initialized_${sessionUser?.id || 'default'}`, '1');
              } catch {
                // ignore
              }
              handleUpdateCompany(nextCmp);
              const syncedCfg = loadAppConfig();
              setAppConfig(syncedCfg);
              setIsDesktopOperatorUnlocked(true);
              setIsUnlocked(true);
              if (nextCmp.businessType === 'RESTAURANT' && (syncedCfg.enableRestaurantKotPos || syncedCfg.enableHotelRoomBooking)) {
                setActiveTab('restaurant-pos');
              }
              setToastMessage(
                isHindi
                  ? `🎉 कंपनी "${nextCmp.name}" सफलतापूर्वक तैयार हो गई है!`
                  : `🎉 Company "${nextCmp.name}" created & ready!`
              );
              setTimeout(() => setToastMessage(null), 4500);
            }}
            onImportTallyData={(payload) => {
              try {
                localStorage.setItem(`hv_company_initialized_${sessionUser?.id || 'default'}`, '1');
              } catch {
                // ignore
              }
              setIsDesktopOperatorUnlocked(true);
              setIsUnlocked(true);
              handleImportTallyData(payload);
            }}
          />
        </React.Suspense>
        {renderPwaUpdateBanner()}
      </>
    );
  }

  // Desktop (.exe) Operator Login Gate (User + Designation Dropdown + Password/PIN)
  const isPrimaryCompanyReady =
    !isCompanyUnconfigured &&
    (cloudSyncStatus !== 'syncing' ||
      Boolean(data.company?.isConfigured || companyInitializedFlag || hasExistingTransactions));

  if (
    isDesktopRuntime &&
    !isDesktopOperatorUnlocked &&
    !isCaAuditorMode &&
    !isDemoShareMode &&
    isPrimaryCompanyReady
  ) {
    return (
      <>
        <React.Suspense fallback={routeSuspenseFallback}>
          <DesktopOperatorLoginModal
            data={data}
            sessionUser={sessionUser}
            activeUser={activeUser}
            isHindi={isHindi}
            onAuthenticateOperator={(selectedOperator, authMethod) => {
              try {
                const cleanOperator = sanitizePlainUserProfile(selectedOperator, {
                  id: sessionUser?.id || activeUser?.id || 'usr_admin',
                  name: data.company?.name || 'Owner / Admin',
                  role: 'ADMIN',
                  email: sessionUser?.email || data.company?.email || '',
                  pin: '',
                });
                if (cleanOperator) {
                  handleSwitchUser(
                    cleanOperator,
                    'Desktop Operator Login',
                    `Desktop operator login: ${cleanOperator.name} (${cleanOperator.role}) via ${authMethod}`
                  );
                }
                setIsDesktopOperatorUnlocked(true);
                setIsUnlocked(true);
                const displayOperatorName = cleanOperator?.name || 'Admin';
                const displayOperatorRole = cleanOperator?.role || 'ADMIN';
                setToastMessage(
                  isHindi
                    ? `✅ स्वागत है, ${displayOperatorName} (${displayOperatorRole})`
                    : `✅ Signed in as ${displayOperatorName} (${displayOperatorRole})`
                );
                setTimeout(() => setToastMessage(null), 3500);
              } catch (err) {
                console.warn('Desktop operator unlock notice:', err);
                setIsDesktopOperatorUnlocked(true);
                setIsUnlocked(true);
              }
            }}
            onCloudSignOut={handleLogout}
          />
        </React.Suspense>
        {renderPwaUpdateBanner()}
      </>
    );
  }

  // Security PIN Overlay Lock (Web / Mobile sessions when Master PIN Lock is enabled)
  if (!isDesktopRuntime && !isUnlocked && !isCaAuditorMode && data.pinRequired && data.securityPin) {
    return (
      <>
        <React.Suspense fallback={routeSuspenseFallback}>
          <PinLockOverlay
            storedPin={data.securityPin}
            userEmail={firebaseUser?.email || sessionUser?.email}
            onUnlock={() => setIsUnlocked(true)}
            onVerifiedResetPin={(newPin: string) => {
              handleUpdateSecurityPinAndPass(newPin, true);
              setIsUnlocked(true);
            }}
            onLogout={handleLogout}
            onRecordAuditLog={(action, desc) => handleAddAuditLog(action, desc)}
            isHindi={isHindi}
          />
        </React.Suspense>
        {renderPwaUpdateBanner()}
      </>
    );
  }

  const isTableLockedView = activeTab === 'restaurant-pos';

  return (
    <React.Suspense fallback={routeSuspenseFallback}>
    <div 
      className={`hv-app-shell hv-canvas hv-mobile-density-${appConfig.mobileDensity || 'compact'} hv-desktop-density-${appConfig.desktopDensity || 'comfortable'} h-screen h-[100dvh] max-h-[100dvh] overflow-hidden flex flex-col font-sans selection:bg-indigo-500 selection:text-white transition-colors duration-300 w-full max-w-full`}
    >
      {/* CA / Auditor Read-Only Mode Top Banner */}
      {isCaAuditorMode && (
        <div className="bg-amber-950 text-amber-50 border-b border-amber-700/60 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0 z-40">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Eye className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="font-extrabold tracking-wide text-amber-100">
              CA AUDITOR MODE (READ-ONLY) — Viewing Client Data Safely
            </span>
            {verifiedCaAuditor && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-100 font-bold text-[11px] max-w-full"
                title={verifiedCaAuditor.icaiNo ? `ICAI: ${verifiedCaAuditor.icaiNo} · +91 ${verifiedCaAuditor.mobile} · ${verifiedCaAuditor.email}` : `+91 ${verifiedCaAuditor.mobile} · ${verifiedCaAuditor.email}`}
              >
                <BadgeCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="truncate max-w-[260px] sm:max-w-sm">
                  Auditor: {verifiedCaAuditor.auditorName} • {verifiedCaAuditor.firmName}
                </span>
              </span>
            )}
            <span className="text-amber-300/80" aria-hidden="true">·</span>
            <span className="text-amber-200 font-semibold truncate max-w-[260px] sm:max-w-xs">
              {data.company?.name}
            </span>
            {caLoadedFileName && (
              <>
                <span className="text-amber-300/70 hidden sm:inline" aria-hidden="true">·</span>
                <span className="text-amber-200/85 font-mono text-[11px] truncate max-w-[200px] hidden sm:inline">
                  {caLoadedFileName}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
            {caWorkspaces.length > 1 && (
              <select
                value={caSelectedWorkspaceId}
                onChange={(e) => applyCaWorkspaceSelection(caWorkspaces, e.target.value)}
                aria-label="Select client workspace"
                className="bg-amber-900/90 border border-amber-600/70 text-amber-50 rounded-lg px-2.5 py-1 text-[11px] font-bold outline-none max-w-full sm:max-w-[220px]"
              >
                {caWorkspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setShowCaAuditorFileModal(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[11px] flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-normal text-center leading-snug"
            >
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'दूसरी क्लाइंट फ़ाइल खोलें' : 'Load Client File (.hvbackup / .json)'}</span>
            </button>
            <button
              type="button"
              onClick={handleExitCaAuditorMode}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-extrabold text-[11px] flex items-center justify-center gap-1 transition cursor-pointer whitespace-normal text-center leading-snug"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'ऑडिटर मोड बंद करें' : 'Exit Auditor Mode'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Top Header */}
      <Header
        data={fyData}
        onUpdateCurrency={handleUpdateCurrency}
        onOpenQuickModal={(type) => {
          if (type === 'manufacturing_journal') {
            if (!requirePermission(rbac.canCreateEditMasters, 'मैन्युफैक्चरिंग जर्नल खोलना', 'open Manufacturing Journal')) return;
            if (!isNavTabEnabled('manufacturing', appConfig)) {
              showErrorToast(
                isHindi
                  ? 'मैन्युफैक्चरिंग व BOM मॉड्यूल अभी F12 सेटिंग्स से बंद है।'
                  : 'Manufacturing & BOM module is disabled in F12 Configuration.'
              );
              return;
            }
            setActiveTab('manufacturing');
            setManufacturingJournalTrigger((prev) => prev + 1);
          } else if (type === 'invoice') {
            if (!requirePermission(rbac.canCreateEditTransactions, 'नया इनवॉइस बनाना', 'create sales invoices')) return;
            setEditingInvoice(null);
            setShowInvoiceModal(true);
          } else if (type === 'credit_note' || type === 'debit_note') {
            const hasAccess = type === 'credit_note'
              ? (rbac.canCreateEditTransactions || rbac.canCreateEditVouchers)
              : rbac.canCreateEditVouchers;
            if (!requirePermission(hasAccess, 'नया डेबिट/क्रेडिट नोट बनाना', 'create Debit/Credit Notes')) return;
            setEditingDebitCreditNote(null);
            setPrefillNoteInvoice(null);
            setPrefillNotePurchaseBill(null);
            setDebitCreditNoteDefaultType(type === 'credit_note' ? 'CREDIT_NOTE' : 'DEBIT_NOTE');
            setShowDebitCreditNoteModal(true);
          } else {
            if (!requirePermission(rbac.canCreateEditVouchers, 'नया वाउचर बनाना', 'create vouchers')) return;
            setEditingVoucher(null);
            if (type === 'journal') setShowJournalModal(true);
            else if (type === 'payment') setShowPaymentModal(true);
            else if (type === 'receipt') setShowReceiptModal(true);
            else if (type === 'contra') setShowContraModal(true);
            else setShowJournalModal(true);
          }
        }}
        onOpenBackupModal={() => {
          if (!requirePermission(rbac.canUseAdminBackup, 'सुरक्षा और बैकअप केंद्र खोलना', 'open Security & Backup center')) return;
          setShowSecurityModal(true);
        }}
        onOpenSecurityModal={() => {
          if (!requirePermission(rbac.canUseAdminBackup, 'सुरक्षा और बैकअप केंद्र खोलना', 'open Security & Backup center')) return;
          setShowSecurityModal(true);
        }}
        onOpenMasterPinModal={() => {
          if (!requirePermission(rbac.canManageUsersAndPin, 'मास्टर पिन सेटिंग्स बदलना', 'open Master PIN & Password settings')) return;
          setShowMasterPinModal(true);
        }}
        onOpenLicenseModal={() => {
          if (!requirePermission(rbac.canManageUsersAndPin, 'लाइसेंस प्रबंधन खोलना', 'open License Activation')) return;
          setShowLicenseModal(true);
        }}
        trialStatus={trialStatus}
        onOpenUpdateModal={() => {
          if (!requirePermission(rbac.canManageUsersAndPin, 'सॉफ़्टवेयर अपडेट खोलना', 'open Software Update')) return;
          setShowSoftwareUpdateModal(true);
        }}
        onOpenConfigureModal={() => openConfigureModal('general')}
        onRefreshData={handleRefreshData}
        cloudSyncStatus={cloudSyncStatus}
        lastSyncTime={lastSyncTime}
        onOpenCloudSyncModal={() => setShowCloudSyncModal(true)}
        onOpenUserModal={() => {
          if (isCaAuditorMode || !requirePermission(rbac.canManageUsersAndPin, 'यूज़र प्रबंधन खोलना', 'open User Management')) return;
          setShowUserModal(true);
        }}
        onOpenCompanyManager={() => {
          if (!requirePermission(rbac.canManageCompanies, 'कंपनी प्रबंधक खोलना', 'open Company Manager')) return;
          setShowCompanyModal(true);
        }}
        onLogout={handleLogout}
        isCaAuditorMode={isCaAuditorMode}
        onOpenCaClientLoader={() => setShowCaAuditorFileModal(true)}
        onExitCaAuditorMode={handleExitCaAuditorMode}
        activeUser={activeUser}
        activeUserRole={effectiveRole}
        permissions={rbac}
        onLockSession={() => {
          if (isDesktopRuntime) {
            setIsDesktopOperatorUnlocked(false);
          }
          setIsUnlocked(false);
        }}
        onSearchChange={setSearchQuery}
        searchQuery={searchQuery}
        isHindi={isHindi}
        onToggleHindi={() => setIsHindi(!isHindi)}
        onResetSampleData={handleResetSampleData}
        zoomLevel={zoomLevel}
        onUpdateZoom={handleUpdateZoom}
        theme={theme}
        onUpdateTheme={handleUpdateTheme}
        onNavigateTab={(tab) => navigateToTab(tab)}
        onSelectInvoice={(inv) => setPrintInvoice(inv)}
        onSelectParty={() => navigateToTab('parties')}
        onSelectAccount={(accId) => navigateToTab('ledger', accId)}
        onOpenMobileModal={() => {
          setShowMobileModal(true);
        }}
        onOpenUserManual={() => setShowUserManualModal(true)}
        softwareVersion={getDisplayAppVersion()}
        availableFinancialYears={availableFinancialYears}
        activeFinancialYearStart={selectedFYStart}
        onChangeFinancialYear={handleChangeFinancialYear}
        onOpenShortcutsModal={() => setShowShortcutsModal(true)}
        appConfig={effectiveAppConfig}
        onOpenFeaturesModal={() => openConfigureModal('features')}
        onOpenAdminLicenseGenerator={
          isWebBrowserAdminGeneratorEnabled ? () => setShowAdminLicenseGenModal(true) : undefined
        }
        onOpenCustomerPortal={
          !isDesktopRuntime ? openCustomerPortalView : undefined
        }
        onOpenMobileMenu={() => setIsMobileDrawerOpen(true)}
        onOpenWebsite={!isCaAuditorMode ? () => setForceWebsiteView(true) : undefined}
        onOpenFeedback={() => setShowFeedbackModal(true)}
        customerNotifications={customerNotifications}
        editionEntitlements={editionEntitlements}
        lastMobileSyncedAtMs={lastMobileSyncedAtMs}
        isSuperAdmin={isSuperAdmin}
        onOpenSwitchDemoModal={isSuperAdmin ? () => setShowSwitchDemoModal(true) : undefined}
        onOpenQuickIndustryDemo={isSuperAdmin ? () => setShowQuickIndustryDemoModal(true) : undefined}
        onResetDemoCompany={isSuperAdmin ? handleResetDemoCompany : undefined}
        onMarkNotificationRead={(id) => setCustomerNotifications(markCustomerNotificationRead(id))}
        onMarkAllNotificationsRead={() => setCustomerNotifications(markAllCustomerNotificationsRead())}
        onDismissNotification={(id) => setCustomerNotifications(dismissCustomerNotification(id))}
        onNotificationAction={(item) => {
          if (item.actionType === 'SYNC_NOW') {
            setShowCloudSyncModal(true);
          } else if (item.actionType === 'OPEN_BANK_SCAN') {
            navigateToTab('reconciliation');
          } else if (item.actionType === 'OPEN_PURCHASE_SCAN') {
            navigateToTab('purchases');
          } else if (item.actionType === 'OPEN_RENEW_AMC') {
            setShowLicenseModal(true);
          }
        }}
      />

      {!isDesktopRuntime && !isCaAuditorMode && (
        <PWAInstallButton
          variant="banner"
          isHindi={isHindi}
          onOpenFullSetup={handleErpInstallAppClick}
        />
      )}

      {/* Compact Desktop ERP Top-Bar 1-Click Browser Install Strip (zero SmartScreen .exe prompt) */}
      {!isDesktopRuntime && !isCaAuditorMode && !isErpStandaloneInstalled && !erpInstallBarDismissed && (
        <div className="hidden md:flex items-center justify-between gap-3 px-4 py-1.5 bg-gradient-to-r from-emerald-600/12 via-teal-600/10 to-indigo-600/10 border-b border-emerald-500/30 text-xs shrink-0 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="HisabVeda ERP"
              className="w-5 h-5 rounded-md bg-white p-0.5 border border-emerald-400/40 shrink-0"
            />
            <span className="font-bold text-[var(--text-primary)] truncate">
              {isHindi
                ? 'HisabVeda ERP को 1-क्लिक में डेस्कटॉप ऐप के रूप में इंस्टॉल करें (कोई SmartScreen चेतावनी नहीं)'
                : 'Install HisabVeda ERP as a Desktop App in 1 click (zero Windows SmartScreen warnings)'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleErpInstallAppClick}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-[11px] shadow-sm transition cursor-pointer whitespace-nowrap"
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'डेस्कटॉप ऐप इंस्टॉल करें' : 'Install Desktop App'}</span>
            </button>
            <button
              type="button"
              onClick={handleDismissErpInstallBar}
              className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] cursor-pointer"
              aria-label="Dismiss install bar"
              title={isHindi ? 'बंद करें' : 'Dismiss'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* GitHub Releases Auto-Update Notification Banner */}
      {desktopUpdateState.available && !dismissedUpdateBanner && (
        <div className="hv-pill-indigo px-4 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-3 z-40 border-b shrink-0 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            {desktopUpdateState.downloaded ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : desktopUpdateState.updateFailed ? (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Download className="w-4 h-4 animate-bounce shrink-0" />
            )}
            <span className="font-bold truncate">
              {desktopUpdateState.downloaded
                ? (isHindi
                    ? `नया सॉफ्टवेयर अपडेट (${desktopUpdateState.version || 'Latest'}) इंस्टॉल करने के लिए तैयार है!`
                    : `Software Update Available (${desktopUpdateState.version || 'Latest'}) — Ready to Install!`)
                : desktopUpdateState.updateFailed
                  ? (isHindi
                      ? `सॉफ्टवेयर अपडेट विफल (${desktopUpdateState.version || 'Latest'}) — मैन्युअल पुनः प्रयास करें`
                      : `Software Update Failed (${desktopUpdateState.version || 'Latest'}) — Manual Retry Required`)
                  : (isHindi
                      ? `नया सॉफ्टवेयर अपडेट (${desktopUpdateState.version || 'Latest'}) डाउनलोड हो रहा है...`
                      : `Software Update Available (${desktopUpdateState.version || 'Latest'}) — Downloading...`)}
            </span>
            {!desktopUpdateState.downloaded && !desktopUpdateState.updateFailed && desktopUpdateState.progress && (
              <div className="flex items-center gap-2">
                <div className="w-28 hv-progress-track rounded-full h-2 overflow-hidden border border-[var(--border-subtle)]">
                  <div
                    className="bg-emerald-500 h-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(0, Math.round(desktopUpdateState.progress.percent || 0)))}%`,
                    }}
                  />
                </div>
                <span className="font-mono text-[11px] font-bold">
                  {Math.min(100, Math.max(0, Math.round(desktopUpdateState.progress.percent || 0)))}%
                  {desktopUpdateState.progress.bytesPerSecond
                    ? ` • ${
                        desktopUpdateState.progress.bytesPerSecond >= 1024 * 1024
                          ? `${(desktopUpdateState.progress.bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`
                          : `${Math.round(desktopUpdateState.progress.bytesPerSecond / 1024)} KB/s`
                      }`
                    : ''}
                </span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
            {desktopUpdateState.downloaded ? (
              <button
                type="button"
                onClick={() => window.hisabvedaDesktop?.installUpdate?.()}
                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-[11px] transition cursor-pointer shadow"
              >
                {isHindi ? 'अपडेट और रीस्टार्ट करें' : 'Update & Restart Now'}
              </button>
            ) : (
              <>
                {desktopUpdateState.updateFailed && (
                  <button
                    type="button"
                    onClick={() => {
                      setDesktopUpdateState((prev) => ({ ...prev, updateFailed: false, error: null }));
                      void window.hisabvedaDesktop?.downloadUpdate?.(desktopUpdateState.downloadUrl || undefined);
                    }}
                    className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold text-[11px] transition cursor-pointer shadow"
                  >
                    {isHindi ? 'अपडेट विफल / पुनः प्रयास करें' : 'Update Failed / Retry'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (window.hisabvedaDesktop?.instantWebReload) {
                      void window.hisabvedaDesktop.instantWebReload();
                    } else {
                      window.location.reload();
                    }
                  }}
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-[11px] transition cursor-pointer shadow"
                >
                  {isHindi ? 'इंस्टेंट अपडेट (रीलोड)' : 'Instant Update (Reload App)'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSoftwareUpdateModal(true)}
                  className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[11px] transition cursor-pointer"
                >
                  {desktopUpdateState.updateFailed
                    ? (isHindi ? 'विकल्प देखें' : 'Update Options')
                    : (isHindi ? 'प्रगति देखें' : 'View Progress')}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setDismissedUpdateBanner(true)}
              className="p-1 rounded-lg hover:bg-indigo-500/20 transition cursor-pointer"
              title={isHindi ? 'बंद करें' : 'Dismiss'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Email Verification Pending Banner for Email/Password Accounts */}
      {firebaseUser && !isEmailVerified && !isPhoneAuthUser(firebaseUser) && storageMode !== 'local' && !dismissedEmailVerifyBanner && (
        <div className="hv-pill-amber px-4 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 z-40 border-b shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isHindi
                ? `ईमेल सत्यापन लंबित (${firebaseUser.email}) — आपका डेटा अभी लोकल डिवाइस मोड में सुरक्षित है। क्लाउड सिंक चालू करने के लिए ईमेल सत्यापित करें।`
                : `Email verification pending (${firebaseUser.email}) — books are safely saved in Local Device Mode. Verify your email to enable HisabVeda Secure Cloud Sync.`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResendVerificationEmail}
              className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] transition cursor-pointer"
            >
              {isHindi ? 'सत्यापन ईमेल भेजें' : 'Resend Link'}
            </button>
            <button
              type="button"
              onClick={handleRefreshEmailVerification}
              disabled={isCheckingVerification}
              className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] font-bold text-[11px] border border-[var(--border-subtle)] transition cursor-pointer disabled:opacity-50"
            >
              {isCheckingVerification
                ? (isHindi ? 'जाँच हो रही है...' : 'Checking...')
                : (isHindi ? 'सत्यापित कर लिया — सिंक चालू करें' : "I've Verified — Sync")}
            </button>
            <button
              type="button"
              onClick={() => setDismissedEmailVerifyBanner(true)}
              className="p-1 rounded-lg hover:bg-amber-500/20 transition cursor-pointer"
              title={isHindi ? 'बंद करें' : 'Dismiss'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Historical / Custom Period Financial Year Notice Banner */}
      {selectedFYStart !== currentFYStart && (
        <div
          className={`px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 shadow-xl z-40 border-b shrink-0 ${
            activeFyRange.isCustomPeriod || selectedFYStart === ALL_FINANCIAL_YEARS
              ? 'bg-emerald-600 text-white hv-keep-white border-emerald-400'
              : 'bg-amber-400 text-slate-950 border-amber-500'
          }`}
        >
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 shrink-0" />
            <span>
              {activeFyRange.isCustomPeriod
                ? (isHindi
                    ? `🗓️ कस्टम पीरियड सक्रिय: ${activeFyRange.label} (${activeFyRange.displayRange}) — पूर्ववर्ती वर्षों का क्लोज़िंग बैलेंस स्वतः Opening Balance के रूप में जुड़ा हुआ है।`
                    : `🗓️ Custom Period Active: ${activeFyRange.label} (${activeFyRange.displayRange}) — Prior closing balances automatically carried forward as Opening Balance.`)
                : selectedFYStart === ALL_FINANCIAL_YEARS
                  ? (isHindi
                      ? '🌐 सभी वर्ष संयुक्त व्यू (आज तक) सक्रिय — सभी वित्तीय वर्षों के संयुक्त लेज़र और रिपोर्ट दिख रहे हैं।'
                      : '🌐 Viewing All Years Combined (To Current Date) — Ledgers, Parties & Financial Statements span complete multi-year data.')
                  : (isHindi
                      ? `🕰️ आप वित्तीय वर्ष ${activeFyRange.label} (${activeFyRange.displayRange}) देख रहे हैं — पिछले वर्ष का क्लोज़िंग बैलेंस इस वर्ष में स्वतः Opening Balance के रूप में जुड़ा हुआ है।`
                      : `🕰️ Viewing ${activeFyRange.label} (${activeFyRange.displayRange}) — Prior year closing balances automatically carried forward as Opening Balance.`)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleChangeFinancialYear(currentFYStart)}
            className="bg-indigo-700 hover:bg-indigo-600 text-white hv-keep-white px-3 py-1 rounded-xl text-[11px] font-extrabold transition shadow cursor-pointer"
          >
            {isHindi
              ? `वापस वर्तमान वर्ष (${getFinancialYearRange(currentFYStart).label})`
              : `Back to Current ${getFinancialYearRange(currentFYStart).label}`}
          </button>
        </div>
      )}

      {/* Validation / Rejection Error Banner */}
      {errorToastMessage && (
        <div className="bg-rose-600 text-white hv-keep-white px-4 py-2.5 text-xs font-bold flex items-center justify-between shadow-2xl animate-fadeIn border-b border-rose-400 z-40 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorToastMessage}</span>
          </div>
          <button onClick={() => setErrorToastMessage(null)} className="p-1 hover:bg-rose-700 rounded-lg transition">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="bg-indigo-600 text-white hv-keep-white px-4 py-2.5 text-xs font-bold flex items-center justify-between shadow-2xl animate-fadeIn border-b border-indigo-400 z-40 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 animate-pulse shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="p-1 hover:bg-indigo-700 rounded-lg transition">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Forced-Lock Alert Banner */}
      {isLicenseHardLocked && (
        <div
          className="bg-rose-700 text-white hv-keep-white px-3 sm:px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 shadow shrink-0"
        >
          <span className="min-w-0 flex-1 leading-snug break-words">
            {trialStatus.vaultTampered
              ? (isHindi
                  ? '🚨 सिक्योरिटी अलर्ट: स्थानीय लाइसेंस वॉल्ट या Ed25519 हस्ताक्षर सत्यापन विफल! वैध सर्टिफिकेट दर्ज करें।'
                  : '🚨 Security Alert: Local license vault or Ed25519 signature verification failed! Activate a valid certificate.')
              : trialStatus.clockTampered
                ? (isHindi
                    ? '🚨 एंटी-टैम्पर अलर्ट: सिस्टम की तारीख पीछे बदली गई है! सही तारीख/समय सेट करें या लाइसेंस सत्यापित करें।'
                    : '🚨 Anti-Tamper Alert: System clock rollback detected! Restore Windows date/time to continue.')
                : trialStatus.lockReason === 'LICENSE_REVOKED'
                  ? (isHindi
                      ? '🚨 लाइसेंस रद्द: एडमिन द्वारा इस लाइसेंस को रद्द कर दिया गया है।'
                      : '🚨 License Revoked: This certificate has been revoked by the administrator.')
                  : trialStatus.machineMismatch
                    ? (isHindi
                        ? '🚨 मशीन ID बेमेल: यह लाइसेंस किसी अन्य PC का है। इस कंप्यूटर की लाइसेंस कुंजी दर्ज करें।'
                        : '🚨 Machine Mismatch: License belongs to a different PC. Activate a key for this Machine ID.')
                    : trialStatus.deviceLimitExceeded
                      ? (isHindi
                          ? `🚨 डिवाइस सीमा पूर्ण (${trialStatus.activeDeviceCount}/${trialStatus.maxDevices}): कृपया 3 या 5 डिवाइस प्लान में अपग्रेड करें।`
                          : `🚨 Device Limit Reached (${trialStatus.activeDeviceCount}/${trialStatus.maxDevices} active devices). Upgrade to a 3 or 5 Device license plan.`)
                      : (isHindi
                          ? '🔴 7-दिवसीय नि:शुल्क ट्रायल समाप्त हो गया है। जारी रखने के लिए कमर्शियल लाइसेंस कुंजी + एक्टिवेशन कोड दर्ज करें।'
                          : '🔴 Free Trial Expired. Enter your Signed License Key + Activation Code to continue.')}
          </span>
          <button
            onClick={() => setShowLicenseModal(true)}
            className="bg-white text-slate-900 px-3 py-1 rounded-lg text-[11px] font-extrabold hover:bg-slate-100 shadow transition shrink-0 whitespace-normal text-center"
          >
            {isHindi ? 'लाइसेंस एक्टिवेट करें' : 'Activate License'}
          </button>
        </div>
      )}

      {/* Auto Invoice Notice Toast */}
      {autoInvoiceNotice && (
        <div className="bg-emerald-600 text-white hv-keep-white px-4 py-2 text-xs font-bold flex items-center justify-between shadow-lg animate-fadeIn shrink-0">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{autoInvoiceNotice}</span>
          </div>
          <button onClick={() => setAutoInvoiceNotice(null)} className="p-1 hover:bg-emerald-700 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Workspace Layout */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* Left Sidebar */}
        <Sidebar
          activeTab={activeTab}
          onSelectTab={(tab) => navigateToTab(tab)}
          isHindi={isHindi}
          unreconciledCount={unreconciledCount}
          pendingInvoicesCount={pendingInvoicesCount}
          lowStockCount={lowStockCount}
          isCustomerView={isCustomerView}
          activeUserRole={effectiveRole}
          mobileMenuOpen={isMobileDrawerOpen}
          onToggleMobileMenu={setIsMobileDrawerOpen}
          appConfig={effectiveAppConfig}
          barcodePosEnabled={Boolean(
            !effectiveAppConfig.accountingWithoutInventory &&
              (effectiveAppConfig.enableBarcodePos || effectiveAppConfig.enableRetailBarcodePos)
          )}
          onToggleBarcodePos={handleToggleBarcodePos}
          onOpenFeaturesModal={() => openConfigureModal('features')}
          softwareVersion={getDisplayAppVersion()}
          isOwner={isOwner}
          allowPayroll={editionEntitlements.allowPayroll}
          businessType={data.company?.businessType}
          industryPreset={data.company?.industryPreset}
          industryType={data.company?.industryType}
          onOpenAdminLicenseGenerator={
            isWebBrowserAdminGeneratorEnabled ? () => setShowAdminLicenseGenModal(true) : undefined
          }
          onOpenWebsite={!isCaAuditorMode ? () => setForceWebsiteView(true) : undefined}
          onOpenFeedback={() => setShowFeedbackModal(true)}
        />

        {/* Main Content Area */}
        <main 
          className={`flex-1 min-h-0 min-w-0 w-full max-w-full overflow-x-hidden flex flex-col overscroll-contain bg-[var(--bg-canvas)] touch-pan-y ${
            isTableLockedView
              ? 'overflow-y-auto md:overflow-hidden pb-16 md:pb-0'
              : 'overflow-y-auto pb-20 md:pb-8'
          }`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {activeTab !== 'dashboard' && (
            <div className="bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 h-11 flex items-center justify-between gap-2 sticky top-0 z-30 shadow-sm shrink-0">
              <button
                onClick={() => {
                  if (selectedLedgerAccountId) {
                    setSelectedLedgerAccountId(null);
                  } else {
                    setActiveTab('dashboard');
                  }
                }}
                className="hv-pill-indigo border flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl font-bold text-xs transition shadow-sm shrink-0 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>{isHindi ? 'डैशबोर्ड पर वापस' : 'Back to Dashboard'}</span>
              </button>

              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] font-mono min-w-0">
                <span className="hv-pill-amber px-2.5 py-1 rounded-lg border font-bold uppercase shrink-0">
                  {activeTab}
                </span>
                {selectedLedgerAccountId && (
                  <span className="text-[var(--text-secondary)] font-sans truncate">
                    / <strong className="text-[var(--text-primary)]">{data.accounts.find(a => a.id === selectedLedgerAccountId)?.name}</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          <React.Fragment key={data.company?.id || 'cmp_1'}>
          {activeTab === 'dashboard' && (
            <div className="hv-workspace-content w-full" style={workspaceScaleStyle}>
              <Dashboard
                data={fyData}
                isHindi={isHindi}
                activeUserRole={effectiveRole}
                permissions={rbac}
                appConfig={appConfig}
                onNavigateTab={(tab) => navigateToTab(tab)}
                onOpenQuickModal={(type) => {
                  if (type === 'invoice') {
                    if (!requirePermission(rbac.canCreateEditTransactions, 'नया इनवॉइस बनाना', 'create sales invoices')) return;
                    setEditingInvoice(null);
                    setShowInvoiceModal(true);
                  } else {
                    if (!requirePermission(rbac.canCreateEditVouchers, 'नया वाउचर बनाना', 'create vouchers')) return;
                    if (type === 'journal') setShowJournalModal(true);
                    else if (type === 'payment') setShowPaymentModal(true);
                    else if (type === 'receipt') setShowReceiptModal(true);
                  }
                }}
                onPrintInvoice={(inv) => setPrintInvoice(inv)}
              />
            </div>
          )}

          {activeTab !== 'dashboard' && (
            <div
              className={`hv-workspace-content comfortable-erp-view w-full ${
                isTableLockedView ? 'md:flex-1 md:min-h-0 md:flex md:flex-col md:overflow-hidden' : ''
              }`}
              style={workspaceScaleStyle}
            >

          {activeTab === 'invoices' && (
            <InvoiceList
              data={fyData}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onOpenCreateModal={() => {
                if (!requirePermission(rbac.canCreateEditTransactions, 'नया इनवॉइस बनाना', 'create sales invoices')) return;
                setEditingInvoice(null);
                setInvoiceModalDefaultType(undefined);
                setShowInvoiceModal(true);
              }}
              onOpenCreateChallan={() => {
                if (!requirePermission(rbac.canCreateEditTransactions, 'नया डिलीवरी चालान बनाना', 'create delivery challans')) return;
                setEditingInvoice(null);
                setInvoiceModalDefaultType('DELIVERY_CHALLAN');
                setShowInvoiceModal(true);
              }}
              onOpenBarcodePos={
                isNavTabEnabled('pos', effectiveAppConfig)
                  ? () => navigateToTab('pos')
                  : undefined
              }
              onPrintInvoice={(inv) => setPrintInvoice(inv)}
              onDeleteInvoice={handleDeleteInvoice}
              onRecordPayment={handleRecordInvoicePayment}
              onEditInvoice={handleEditInvoice}
              onSaveInvoice={handleSaveInvoice}
              onConvertChallanToInvoice={handleConvertChallanToInvoice}
              onOpenEWayBillModal={handleOpenEWayBillModal}
              onOpenCreditNoteModal={(prefillInv) => {
                if (!requirePermission(rbac.canCreateEditVouchers, 'क्रेडिट नोट बनाना', 'create Credit Notes')) return;
                setEditingDebitCreditNote(null);
                setPrefillNotePurchaseBill(null);
                setPrefillNoteInvoice(prefillInv || null);
                setDebitCreditNoteDefaultType('CREDIT_NOTE');
                setShowDebitCreditNoteModal(true);
              }}
              onEditCreditNote={(note) => {
                if (!requirePermission(rbac.canCreateEditVouchers, 'क्रेडिट नोट संपादित करना', 'edit Credit Notes')) return;
                setPrefillNoteInvoice(null);
                setPrefillNotePurchaseBill(null);
                setEditingDebitCreditNote(note);
                setDebitCreditNoteDefaultType('CREDIT_NOTE');
                setShowDebitCreditNoteModal(true);
              }}
              onPrintDebitCreditNote={(note) => setPrintingDebitCreditNote(note)}
              onDeleteDebitCreditNote={handleDeleteDebitCreditNote}
              onOpenPartyLedger={(partyIdOrName) => {
                const matched = (data.parties || []).find(
                  p => p.id === partyIdOrName || p.name.toLowerCase() === partyIdOrName.toLowerCase()
                );
                if (matched) navigateToTab('ledger', matched.id);
                else navigateToTab('parties');
              }}
              initialSearchQuery={searchQuery}
            />
          )}

          {activeTab === 'pos' && (
            <BarcodePOSModule
              data={fyData}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onCompleteSale={(inv, autoPrint) => handleSaveInvoice(inv, { autoPrint, fromPos: true })}
              onAddParty={handleAddParty}
              onAddItem={handleAddItem}
            />
          )}

          {activeTab === 'restaurant-pos' && (
            <RestaurantPOSModule
              data={fyData}
              isHindi={isHindi}
              appConfig={appConfig}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onCompleteSale={(inv, autoPrint) => handleSaveInvoice(inv, { autoPrint, fromPos: true })}
              onAddParty={handleAddParty}
              onAddItem={handleAddItem}
            />
          )}

          {activeTab === 'purchases' && (
            <PurchaseModule
              data={fyData}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onNavigateTab={(tab, accountId) => navigateToTab(tab, accountId)}
              allowAiScanner={editionEntitlements.allowAiScanner}
              aiScannerLockReason={editionEntitlements.aiScannerLockReason}
              onUpgradePlan={() => setShowLicenseModal(true)}
              onScanVaultUpdated={refreshCustomerAlertState}
              onRecordAuditLog={handleAddAuditLog}
              onSaveBill={handleSavePurchaseBill}
              onDeleteBill={handleDeletePurchaseBill}
              onRecordPayment={handleRecordPurchasePayment}
              onSavePO={handleSavePurchaseOrder}
              onDeletePO={handleDeletePurchaseOrder}
              onAddParty={handleAddParty}
              onAddItem={handleAddItem}
              onOpenDebitNoteModal={(prefillBill) => {
                if (!requirePermission(rbac.canCreateEditVouchers, 'डेबिट नोट बनाना', 'create Debit Notes')) return;
                setEditingDebitCreditNote(null);
                setPrefillNoteInvoice(null);
                setPrefillNotePurchaseBill(prefillBill || null);
                setDebitCreditNoteDefaultType('DEBIT_NOTE');
                setShowDebitCreditNoteModal(true);
              }}
              onEditDebitNote={(note) => {
                if (!requirePermission(rbac.canCreateEditVouchers, 'डेबिट नोट संपादित करना', 'edit Debit Notes')) return;
                setPrefillNoteInvoice(null);
                setPrefillNotePurchaseBill(null);
                setEditingDebitCreditNote(note);
                setDebitCreditNoteDefaultType('DEBIT_NOTE');
                setShowDebitCreditNoteModal(true);
              }}
              onPrintDebitCreditNote={(note) => setPrintingDebitCreditNote(note)}
              onDeleteDebitCreditNote={handleDeleteDebitCreditNote}
            />
          )}

          {activeTab === 'vouchers' && (
            <VoucherList
              data={fyData}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onOpenQuickModal={(type, editVch) => {
                if (!requirePermission(rbac.canCreateEditVouchers, 'वाउचर खोलना', 'create or edit vouchers')) return;
                setEditingVoucher(editVch || null);
                if (type === 'journal') setShowJournalModal(true);
                else if (type === 'payment') setShowPaymentModal(true);
                else if (type === 'receipt') setShowReceiptModal(true);
                else if (type === 'contra') setShowContraModal(true);
              }}
              onSaveVoucher={handleSaveVoucher}
              onDeleteVoucher={handleDeleteVoucher}
              onDeleteBatchVouchers={handleDeleteBatchVouchers}
              onBulkReclassifyVouchers={handleBulkReclassifyVouchers}
              onOpenPartyLedger={(partyIdOrName) => {
                const matched = (data.parties || []).find(
                  p => p.id === partyIdOrName || p.name.toLowerCase() === partyIdOrName.toLowerCase()
                );
                if (matched) navigateToTab('ledger', matched.id);
                else navigateToTab('parties');
              }}
            />
          )}

          {activeTab === 'reconciliation' && (
            <BankReconciliation
              data={fyData}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              allowAiScanner={editionEntitlements.allowAiScanner}
              aiScannerLockReason={editionEntitlements.aiScannerLockReason}
              onUpgradePlan={() => setShowLicenseModal(true)}
              onScanVaultUpdated={refreshCustomerAlertState}
              onReconcileMatch={handleReconcileMatch}
              onAddStatementLine={handleAddStatementLine}
              onBatchAddStatementLines={handleBatchAddStatementLines}
              onPostBankVouchersBatch={handlePostBankVouchersBatch}
              onCreateBankLedgerQuick={handleCreateBankLedgerQuick}
              onUpdateAccount={handleUpdateAccount}
              onQuickCreateBankChargeVoucher={handleQuickCreateBankChargeVoucher}
              onDeleteStatementLine={handleDeleteStatementLine}
              onClearAllBankStatements={handleClearAllBankStatements}
              onNavigateTab={(tab) => navigateToTab(tab as NavTab)}
            />
          )}

          {activeTab === 'payroll' && (
            editionEntitlements.allowPayroll ? (
              <PayrollManagement
                data={fyData}
                isHindi={isHindi}
                currency={fyData.company.currency || 'INR'}
                activeUserRole={effectiveRole}
                permissions={rbac}
                onSaveEmployee={handleSaveEmployee}
                onDeleteEmployee={handleDeleteEmployee}
                onSavePayrollBatch={handleSavePayrollBatch}
              />
            ) : (
              <div className="p-6 max-w-2xl mx-auto">
                <div className="hv-surface border border-amber-500/40 rounded-2xl p-8 text-center space-y-4 shadow-xl">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto border border-amber-500/30">
                    <Lock className="w-7 h-7" />
                  </div>
                  <h2 className="text-lg font-black text-[var(--text-primary)]">
                    {isHindi
                      ? 'पेरोल एवं सैलरी प्रबंधन — Business Pro Edition आवश्यक'
                      : 'Payroll & Salary Management Requires Business Pro Edition'}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    {isHindi
                      ? `आपका सक्रिय लाइसेंस (${editionEntitlements.badgeText}) 1 यूज़र और मुख्य GST बिलिंग के लिए है। कर्मचारी वेतन, PF/ESI पेरोल और जर्नल ऑटोमेशन के लिए Business Pro Edition या CA & Enterprise Suite सक्रिय करें।`
                      : `Your active plan (${editionEntitlements.badgeText}) covers core GST billing for 1 user. Upgrade to Business Pro Edition or CA & Enterprise Suite to unlock Payroll, PF/ESI, and salary voucher automation.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowLicenseModal(true)}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition cursor-pointer shadow"
                  >
                    {isHindi ? 'लाइसेंस अपग्रेड / एक्टिवेट करें' : 'Upgrade / Activate Business Pro'}
                  </button>
                </div>
              </div>
            )
          )}

          {activeTab === 'school' && (
            <React.Suspense fallback={routeSuspenseFallback}>
              <SchoolManagementModule
                data={data}
                isHindi={isHindi}
                permissions={rbac}
                onUpdateData={(nextData, auditSummary) => {
                  const actorName = activeUser?.name || effectiveRole || 'Admin';
                  const audited = logAuditAction(
                    nextData,
                    'School ERP Updated',
                    auditSummary || 'Updated School / College / Coaching module data',
                    actorName
                  );
                  setData(audited);
                  if (isDemoCompany(audited.company) && audited.company.id) {
                    saveDemoSandboxStore(audited.company.id, extractCompanyStoreSnapshot(audited), audited.company);
                  }
                  saveAppData(audited, sessionUser?.id || firebaseUser?.uid || null, {
                    skipCompanyStoreSync: isDemoCompany(audited.company),
                  });
                }}
              />
            </React.Suspense>
          )}

          {activeTab === 'society' && (
            <SocietyManagement
              data={data}
              isHindi={isHindi}
              permissions={rbac}
              onUpdateData={(nextData, auditSummary) => {
                setData(prev => {
                  const prevBills = prev.societyBills || [];
                  const nextBills = nextData.societyBills || [];
                  const prevReceipts = prev.societyReceipts || [];
                  const nextReceipts = nextData.societyReceipts || [];
                  const actorName = activeUser?.name || effectiveRole || 'Admin';

                  const nextBillIds = new Set(nextBills.map(b => b.id));
                  const nextReceiptIds = new Set(nextReceipts.map(r => r.id));
                  const deletedBills = prevBills.filter(b => !nextBillIds.has(b.id));
                  const deletedReceipts = prevReceipts.filter(r => !nextReceiptIds.has(r.id));

                  let audited = nextData;

                  if (deletedBills.length === 1) {
                    const delBill = deletedBills[0];
                    const linkedInvoice = delBill.linkedInvoiceId
                      ? (prev.invoices || []).find(i => i.id === delBill.linkedInvoiceId && !(nextData.invoices || []).some(ni => ni.id === i.id))
                      : undefined;
                    const linkedReceipts = deletedReceipts.filter(rc => rc.billId === delBill.id);
                    const linkedVouchers = (prev.vouchers || []).filter(v => !(nextData.vouchers || []).some(nv => nv.id === v.id));
                    audited = logAuditAction(
                      nextData,
                      'Society Bill Deleted',
                      auditSummary || `Deleted Society Bill ${delBill.billNumber} (${delBill.unitNumber})`,
                      actorName,
                      {
                        entityType: 'SOCIETY_BILL',
                        entityId: delBill.id,
                        entityNumber: delBill.billNumber,
                        deletedSnapshot: {
                          ...delBill,
                          ...(linkedInvoice ? { _linkedInvoice: linkedInvoice } : {}),
                          ...(linkedReceipts.length > 0 ? { _linkedReceipts: linkedReceipts } : {}),
                          ...(linkedVouchers.length > 0 ? { _linkedVouchers: linkedVouchers } : {}),
                        },
                      }
                    );
                  } else if (deletedReceipts.length === 1) {
                    const delRc = deletedReceipts[0];
                    const linkedVouchers = (prev.vouchers || []).filter(
                      v =>
                        (v.id === delRc.linkedVoucherId || v.id === delRc.linkedLateFeeVoucherId) &&
                        !(nextData.vouchers || []).some(nv => nv.id === v.id)
                    );
                    audited = logAuditAction(
                      nextData,
                      'Society Receipt Deleted',
                      auditSummary || `Reversed Society Receipt ${delRc.receiptNumber}`,
                      actorName,
                      {
                        entityType: 'SOCIETY_RECEIPT',
                        entityId: delRc.id,
                        entityNumber: delRc.receiptNumber,
                        deletedSnapshot: {
                          ...delRc,
                          ...(linkedVouchers.length > 0 ? { _linkedVouchers: linkedVouchers } : {}),
                        },
                      }
                    );
                  } else if (auditSummary) {
                    const modifiedBill = nextBills.find(nb => {
                      const pb = prevBills.find(b => b.id === nb.id);
                      return pb && JSON.stringify(pb) !== JSON.stringify(nb);
                    });
                    const prevModifiedBill = modifiedBill ? prevBills.find(b => b.id === modifiedBill.id) : undefined;
                    const modifiedReceipt = nextReceipts.find(nr => {
                      const pr = prevReceipts.find(r => r.id === nr.id);
                      return pr && JSON.stringify(pr) !== JSON.stringify(nr);
                    });
                    const prevModifiedReceipt = modifiedReceipt ? prevReceipts.find(r => r.id === modifiedReceipt.id) : undefined;

                    audited = logAuditAction(
                      nextData,
                      'Housing Society Updated',
                      auditSummary,
                      actorName,
                      modifiedBill && prevModifiedBill
                        ? {
                            entityType: 'SOCIETY_BILL',
                            entityId: modifiedBill.id,
                            entityNumber: modifiedBill.billNumber,
                            previousData: prevModifiedBill,
                            updatedData: modifiedBill,
                          }
                        : modifiedReceipt && prevModifiedReceipt
                          ? {
                              entityType: 'SOCIETY_RECEIPT',
                              entityId: modifiedReceipt.id,
                              entityNumber: modifiedReceipt.receiptNumber,
                              previousData: prevModifiedReceipt,
                              updatedData: modifiedReceipt,
                            }
                          : undefined
                    );
                  }

                  saveAppData(audited, sessionUser?.id);
                  return audited;
                });
              }}
            />
          )}

          {activeTab === 'tax' && (
            <TaxCompliance
              data={fyData}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              allowEWayBill={editionEntitlements.allowEWayBill}
              allowTdsAndGstr2b={editionEntitlements.allowTdsAndGstr2b}
              onUpgradePlan={() => setShowLicenseModal(true)}
              activeFyLabel={activeFyRange.shortLabel}
              onPrintInvoice={(inv) => setPrintInvoice(inv)}
              onEditInvoice={!rbac.isReadOnly ? handleEditInvoice : undefined}
              onOpenEWayBillModal={handleOpenEWayBillModal}
              onUpdateGstPortalData={(updater) => {
                if (!requirePermission(rbac.canCreateEditVouchers && !rbac.isReadOnly, 'GST पोर्टल डेटा अपडेट करना', 'update GST portal snapshot')) return;
                setData((prev) => {
                  const nextPortalData = updater(prev.gstPortalData || {});
                  const updated = logAuditAction(
                    { ...prev, gstPortalData: nextPortalData },
                    'GST Portal Data Updated',
                    'Updated GST Portal 2A/2B, filed returns, or GSTR-9 reconciliation snapshot.'
                  );
                  return updated;
                });
              }}
              onNavigateTab={(tab) => navigateToTab(tab as NavTab)}
            />
          )}

          {activeTab === 'ledger' && (
            <>
              {selectedLedgerAccountId ? (
                <GeneralLedgerView
                  data={fyData}
                  masterData={data}
                  accountId={selectedLedgerAccountId}
                  isHindi={isHindi}
                  activeUserRole={effectiveRole}
                  permissions={rbac}
                  onBack={() => setSelectedLedgerAccountId(null)}
                  onDeleteVoucher={handleDeleteVoucher}
                  onDeleteInvoice={handleDeleteInvoice}
                  onDeletePurchaseInvoice={handleDeletePurchaseBill}
                  onDeleteDebitCreditNote={handleDeleteDebitCreditNote}
                  onDeleteBatchVouchers={handleDeleteBatchVouchers}
                  onDeleteBatchInvoices={handleDeleteBatchInvoices}
                  onDeleteBatchPurchaseInvoices={handleDeleteBatchPurchaseBills}
                  onDeleteBatchDebitCreditNotes={handleDeleteBatchDebitCreditNotes}
                  onEditInvoice={!rbac.isReadOnly ? handleEditInvoice : undefined}
                  onEditPurchaseBill={!rbac.isReadOnly ? (bill) => setEditingPurchaseBill(bill) : undefined}
                  onEditVoucher={!rbac.isReadOnly ? handleEditVoucher : undefined}
                  onBulkReclassifyVouchers={handleBulkReclassifyVouchers}
                  onPrintInvoice={(inv) => setPrintInvoice(inv)}
                />
              ) : (
                <ChartOfAccounts
                  data={fyData}
                  isHindi={isHindi}
                  activeUserRole={effectiveRole}
                  permissions={rbac}
                  onSelectAccountLedger={(id) => setSelectedLedgerAccountId(id)}
                  onAddAccount={handleAddAccount}
                  onUpdateAccount={handleUpdateAccount}
                  onDeleteAccount={handleDeleteAccount}
                  onAddGroup={handleAddAccountGroup}
                  onDeleteGroup={handleDeleteAccountGroup}
                  onMergeDuplicateLedgers={!rbac.isReadOnly ? handleMergeDuplicateLedgers : undefined}
                  onPruneEmptySystemLedgers={!rbac.isReadOnly ? handlePruneEmptySystemLedgers : undefined}
                />
              )}
            </>
          )}

          {activeTab === 'statements' && (
            <FinancialStatements
              data={fyData}
              masterData={data}
              activePeriodLabel={`${activeFyRange.label} (${activeFyRange.displayRange})`}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              isEditModalOpen={Boolean(
                showInvoiceModal ||
                editingPurchaseBill ||
                showJournalModal ||
                showPaymentModal ||
                showReceiptModal ||
                showContraModal ||
                printInvoice ||
                showDebitCreditNoteModal
              )}
              onEditInvoice={!rbac.isReadOnly ? handleEditInvoice : undefined}
              onEditPurchaseBill={!rbac.isReadOnly ? (bill) => setEditingPurchaseBill(bill) : undefined}
              onEditVoucher={!rbac.isReadOnly ? handleEditVoucher : undefined}
              onUpdateCompany={!rbac.isReadOnly ? handleUpdateCompany : undefined}
            />
          )}

          {activeTab === 'budgeting' && (
            <Budgeting
              data={fyData}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onSaveBudget={handleSaveBudget}
              onDeleteBudget={handleDeleteBudget}
              onOpenQuickModal={(type) => {
                if (!requirePermission(rbac.canCreateEditVouchers, 'वाउचर खोलना', 'open voucher modal')) return;
                if (type === 'payment') setShowPaymentModal(true);
                else if (type === 'journal') setShowJournalModal(true);
              }}
              onNavigateTab={(tab, accountId) => navigateToTab(tab, accountId)}
            />
          )}

          {activeTab === 'audit' && (
            <AuditLogView
              data={data}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onAddLog={handleAddAuditLog}
              onRestoreDeletedEntry={handleRestoreDeletedAuditEntry}
            />
          )}

          {(activeTab === 'items' || activeTab === 'manufacturing') && (
            <ItemMasterList
              data={data}
              isHindi={isHindi}
              appConfig={appConfig}
              initialSubTab={activeTab === 'manufacturing' ? 'production_bom' : undefined}
              openManufacturingJournalSignal={manufacturingJournalTrigger}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onAddItem={handleAddItem}
              onUpdateItem={handleUpdateItem}
              onDeleteItem={handleDeleteItem}
              onStockAdjustment={handleStockAdjustment}
              onBatchStockAdjustment={handleBatchStockAdjustment}
              onExecuteProductionBatch={handleExecuteProductionBatch}
              onSaveGodowns={handleSaveGodowns}
              onSaveBatch={handleSaveBatch}
              onDeleteBatch={handleDeleteBatch}
              onWriteOffBatch={handleWriteOffBatch}
              onExecuteStockTransfer={handleExecuteStockTransfer}
              onOpenBarcodePos={
                isNavTabEnabled('pos', effectiveAppConfig)
                  ? () => navigateToTab('pos')
                  : undefined
              }
              onNavigateToPurchases={isNavTabEnabled('purchases', appConfig) ? () => navigateToTab('purchases') : undefined}
              onNavigateToSales={() => navigateToTab('invoices')}
              onOpenInvoice={(inv) => setPrintInvoice(inv)}
              onOpenDebitCreditNote={(note) => setPrintingDebitCreditNote(note)}
              onOpenPartyLedger={(partyIdOrName) => {
                const matched = (data.parties || []).find(
                  p => p.id === partyIdOrName || p.name.toLowerCase() === partyIdOrName.toLowerCase()
                );
                if (matched) navigateToTab('ledger', matched.id);
                else navigateToTab('parties');
              }}
              initialSearchQuery={searchQuery}
              onUpdateAppData={(next) => {
                setData(next);
                saveAppData(next, sessionUser?.id);
              }}
            />
          )}

          {activeTab === 'parties' && (
            <PartyMasterList
              data={fyData}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onAddParty={handleAddParty}
              onUpdateParty={handleUpdateParty}
              onDeleteParty={handleDeleteParty}
              onViewPartyLedger={(partyId) => navigateToTab('ledger', partyId)}
              initialSearchQuery={searchQuery}
            />
          )}

          {activeTab === 'utilities' && (
            <UtilitiesModule
              data={data}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onRecordAuditLog={handleAddAuditLog}
              onRestoreData={handleRestoreData}
              onResetSampleData={handleResetSampleData}
              onBulkImportItems={handleBulkImportItems}
              onBulkImportParties={handleBulkImportParties}
              onImportTallyData={handleImportTallyData}
              lastTallyImportBatch={lastTallyImportBatch}
              onUndoLastTallyImport={handleUndoLastTallyImport}
              onRemoveAllTallyData={handleRemoveAllTallyData}
              onMergeDuplicateLedgers={handleMergeDuplicateLedgers}
              onImportExternalData={handleImportExternalData}
              lastExternalImportBatch={lastExternalImportBatch}
              onUndoLastExternalImport={handleUndoLastExternalImport}
              onRemoveAllExternalData={handleRemoveAllExternalData}
              preImportSnapshot={preImportSnapshot}
              onRestorePreImportSnapshot={handleRestorePreImportSnapshot}
              onUpdateData={(updater) => {
                if (!requirePermission(rbac.canEditCompanySettings, 'मीडिया / उपयोगिता डेटा सहेजना', 'update workspace utilities data')) return;
                const updated = updater(data);
                setData(updated);
                saveAppData(updated);
              }}
              isCustomerView={isCustomerView}
            />
          )}

          {activeTab === 'settings' && (
            <CompanySettings
              data={data}
              isHindi={isHindi}
              activeUserRole={effectiveRole}
              permissions={rbac}
              onRecordAuditLog={handleAddAuditLog}
              onUpdateCompany={handleUpdateCompany}
              onBulkImportItems={handleBulkImportItems}
              onBulkImportParties={handleBulkImportParties}
              onImportTallyData={handleImportTallyData}
              lastTallyImportBatch={lastTallyImportBatch}
              onUndoLastTallyImport={handleUndoLastTallyImport}
              onRemoveAllTallyData={handleRemoveAllTallyData}
              onMergeDuplicateLedgers={handleMergeDuplicateLedgers}
              onImportExternalData={handleImportExternalData}
              lastExternalImportBatch={lastExternalImportBatch}
              onUndoLastExternalImport={handleUndoLastExternalImport}
              onRemoveAllExternalData={handleRemoveAllExternalData}
              preImportSnapshot={preImportSnapshot}
              onRestorePreImportSnapshot={handleRestorePreImportSnapshot}
              onSwitchCompany={handleSwitchCompany}
              onCreateNewCompany={handleCreateNewCompany}
              onDeleteCompany={handleDeleteCompany}
              onResetSoleCompany={confirmResetDataNow}
              onOpenCompanyManagerModal={() => {
                if (!requirePermission(rbac.canManageCompanies, 'कंपनी प्रबंधक खोलना', 'open Company Manager')) return;
                setShowCompanyModal(true);
              }}
              onOpenFeaturesModal={() => openConfigureModal('features')}
              onOpenLicenseModal={() => {
                if (!requirePermission(rbac.canManageUsersAndPin, 'लाइसेंस प्रबंधन खोलना', 'open License Activation')) return;
                setShowLicenseModal(true);
              }}
              onOpenAdminLicenseGenerator={
                isWebBrowserAdminGeneratorEnabled ? () => setShowAdminLicenseGenModal(true) : undefined
              }
              onOpenQuickIndustryDemo={
                isSuperAdmin ? () => setShowQuickIndustryDemoModal(true) : undefined
              }
              onResetDemoCompany={
                isSuperAdmin ? handleResetDemoCompany : undefined
              }
              onResetAllDemoAndReinitClean={
                isSuperAdmin ? handleResetAllDemoAndReinitClean : undefined
              }
              onOpenSoftwareUpdateModal={() => setShowSoftwareUpdateModal(true)}
              onOpenMobileModal={() => setShowMobileModal(true)}
              onOpenMasterPinModal={() => setShowMasterPinModal(true)}
              onUpdateSecurityPinAndPass={handleUpdateSecurityPinAndPass}
              onOpenSecurityModal={() => {
                if (!requirePermission(rbac.canUseAdminBackup, 'सुरक्षा और बैकअप केंद्र खोलना', 'open Security & Backup center')) return;
                setShowSecurityModal(true);
              }}
              isSuperAdmin={isSuperAdmin}
              onLoadSampleDemoData={isSuperAdmin ? handleLoadSampleDemoData : undefined}
              onResetToCleanWorkspace={handleResetSampleData}
              appConfig={effectiveAppConfig}
              onUpdateAppConfig={(nextCfg) => {
                const prevPos = Boolean(effectiveAppConfig.enableBarcodePos || effectiveAppConfig.enableRetailBarcodePos);
                const nextPos = Boolean(nextCfg.enableBarcodePos || nextCfg.enableRetailBarcodePos);
                if (prevPos !== nextPos) {
                  writePosManualOverride(data.company?.id, nextPos ? 'on' : 'off');
                  setPosOverrideVersion((v) => v + 1);
                }
                setPosUserDisabled(!nextPos);
                saveAppConfig(nextCfg);
                setAppConfig(nextCfg);
              }}
              theme={theme}
              onUpdateTheme={handleUpdateTheme}
              zoomLevel={zoomLevel}
              onUpdateZoom={handleUpdateZoom}
            />
          )}

              {activeTab === 'mis-reports' && (
                <MISReports
                  data={fyData}
                  masterData={data}
                  activeFyLabel={activeFyRange.shortLabel}
                  activePeriodStart={activeFyRange.fyStart}
                  activePeriodEnd={activeFyRange.fyEnd}
                  isHindi={isHindi}
                  activeUserRole={effectiveRole}
                  permissions={rbac}
                  onOpenDebitCreditNoteModal={() => {
                    if (!requirePermission(rbac.canCreateEditVouchers, 'नया डेबिट/क्रेडिट नोट बनाना', 'create Debit/Credit Notes')) return;
                    setEditingDebitCreditNote(null);
                    setPrefillNoteInvoice(null);
                    setPrefillNotePurchaseBill(null);
                    setDebitCreditNoteDefaultType('DEBIT_NOTE');
                    setShowDebitCreditNoteModal(true);
                  }}
                />
              )}

              {activeTab === 'analytics' && (
                <BusinessAnalyticsReports
                  data={fyData}
                  masterData={data}
                  activePeriodStart={activeFyRange.fyStart}
                  activePeriodEnd={activeFyRange.fyEnd}
                  isHindi={isHindi}
                  activeUserRole={effectiveRole}
                  permissions={rbac}
                />
              )}

              {activeTab === 'ca-audit' && (
                editionEntitlements.allowCaAudit || isCaAuditorMode ? (
                  <CaAuditCenter
                    data={fyData}
                    masterData={data}
                    activeFyRange={activeFyRange}
                    isHindi={isHindi}
                    activeUserRole={effectiveRole}
                    permissions={rbac}
                  />
                ) : (
                  <div className="p-6 max-w-2xl mx-auto">
                    <div className="hv-surface border border-indigo-500/40 rounded-2xl p-8 text-center space-y-4 shadow-xl">
                      <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center mx-auto border border-indigo-500/30">
                        <Lock className="w-7 h-7" />
                      </div>
                      <h2 className="text-lg font-black text-[var(--text-primary)]">
                        {isHindi
                          ? 'CA ऑडिट एवं वैधानिक अनुपालन केंद्र — Enterprise & CA आवश्यक'
                          : 'CA Audit Center Requires Enterprise & CA Edition'}
                      </h2>
                      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                        {isHindi
                          ? `आपका सक्रिय प्लान (${editionEntitlements.badgeText}) है। CA ऑडिट रिपोर्ट, संदिग्ध प्रविष्टि जाँच, GSTR-2B मिलान और 3-PC मल्टी-ब्रांच सिंक के लिए Enterprise & CA सक्रिय करें।`
                          : `Your active plan (${editionEntitlements.badgeText}) does not include CA Audit Center. Upgrade to Enterprise & CA to unlock full statutory CA Audit, TDS & 3-PC access.`}
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowLicenseModal(true)}
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-black text-xs transition cursor-pointer shadow"
                      >
                        {isHindi ? 'Enterprise & CA सक्रिय करें' : 'Upgrade to Enterprise & CA'}
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
          </React.Fragment>
        </main>
      </div>

      {/* Modals rendered dynamically */}
      {showDebitCreditNoteModal && (
        <DebitCreditNoteModal
          data={fyData}
          isOpen={true}
          isHindi={isHindi}
          defaultType={debitCreditNoteDefaultType}
          editingNote={editingDebitCreditNote}
          prefillInvoice={prefillNoteInvoice}
          prefillPurchaseBill={prefillNotePurchaseBill}
          onSave={handleSaveDebitCreditNote}
          onSaveNote={handleSaveDebitCreditNote}
          onSaveAndPrint={(savedNote) => setPrintingDebitCreditNote(savedNote)}
          onClose={() => {
            setShowDebitCreditNoteModal(false);
            setEditingDebitCreditNote(null);
            setPrefillNoteInvoice(null);
            setPrefillNotePurchaseBill(null);
          }}
        />
      )}
      {printingDebitCreditNote && (
        <DebitCreditNotePrintModal
          note={printingDebitCreditNote}
          data={fyData}
          isHindi={isHindi}
          onClose={() => setPrintingDebitCreditNote(null)}
        />
      )}
      {showInvoiceModal && (
        <InvoiceFormModal
          data={fyData}
          isHindi={isHindi}
          editingInvoice={editingInvoice}
          initialInvoiceType={invoiceModalDefaultType}
          onSaveInvoice={handleSaveInvoice}
          onAddParty={handleAddParty}
          onAddItem={handleAddItem}
          onClose={() => {
            setShowInvoiceModal(false);
            setInvoiceModalDefaultType(undefined);
            setEditingInvoice(null);
          }}
        />
      )}

      {editingPurchaseBill && (
        <PurchaseBillModal
          data={data}
          isHindi={isHindi}
          editingBill={editingPurchaseBill}
          onAddParty={handleAddParty}
          onAddItem={handleAddItem}
          allowAiScanner={editionEntitlements.allowAiScanner}
          aiScannerLockReason={editionEntitlements.aiScannerLockReason}
          onScanVaultUpdated={refreshCustomerAlertState}
          activeUserRole={effectiveRole}
          onRecordAuditLog={handleAddAuditLog}
          onUpgradePlan={() => {
            setEditingPurchaseBill(null);
            setShowLicenseModal(true);
          }}
          onSaveBill={(bill) => {
            handleSavePurchaseBill(bill);
            setEditingPurchaseBill(null);
          }}
          onClose={() => setEditingPurchaseBill(null)}
        />
      )}

      {printInvoice && (
        <InvoicePrintModal
          data={fyData}
          company={fyData.company}
          invoice={printInvoice}
          isHindi={isHindi}
          onClose={() => setPrintInvoice(null)}
        />
      )}

      {showJournalModal && (
        <JournalVoucherModal
          data={fyData}
          isHindi={isHindi}
          editingVoucher={editingVoucher || undefined}
          onSaveVoucher={handleSaveVoucher}
          onAddAccount={handleAddAccount}
          onClose={() => {
            setShowJournalModal(false);
            setEditingVoucher(null);
          }}
        />
      )}

      {showPaymentModal && (
        <PaymentVoucherModal
          data={fyData}
          isHindi={isHindi}
          editingVoucher={editingVoucher || undefined}
          onSaveVoucher={handleSaveVoucher}
          onAddAccount={handleAddAccount}
          onClose={() => {
            setShowPaymentModal(false);
            setEditingVoucher(null);
          }}
        />
      )}

      {showReceiptModal && (
        <ReceiptVoucherModal
          data={fyData}
          isHindi={isHindi}
          editingVoucher={editingVoucher || undefined}
          onSaveVoucher={handleSaveVoucher}
          onAddAccount={handleAddAccount}
          onClose={() => {
            setShowReceiptModal(false);
            setEditingVoucher(null);
          }}
        />
      )}

      {showContraModal && (
        <ContraVoucherModal
          data={fyData}
          isHindi={isHindi}
          editingVoucher={editingVoucher || undefined}
          onSaveVoucher={handleSaveVoucher}
          onAddAccount={handleAddAccount}
          onClose={() => {
            setShowContraModal(false);
            setEditingVoucher(null);
          }}
        />
      )}

      {showSecurityModal && (
        <SecurityBackupModal
          data={data}
          isHindi={isHindi}
          activeUserRole={effectiveRole}
          permissions={rbac}
          onUpdateSecurityPinAndPass={handleUpdateSecurityPinAndPass}
          onUpdateSecurityPin={(pin, req) => handleUpdateSecurityPinAndPass(pin || '', req)}
          onUpdateData={(newData) => {
            if (!requirePermission(rbac.canUseAdminBackup, 'सुरक्षा डेटा सहेजना', 'update security data')) return;
            setData(newData);
            saveAppData(newData);
          }}
          onRestoreData={handleRestoreData}
          onClose={() => setShowSecurityModal(false)}
        />
      )}

      {showMasterPinModal && (
        <MasterPinPasswordModal
          data={data}
          isHindi={isHindi}
          activeUser={activeUser}
          activeUserRole={effectiveRole}
          permissions={rbac}
          onUpdateSecurityPinAndPass={handleUpdateSecurityPinAndPass}
          onClose={() => setShowMasterPinModal(false)}
        />
      )}

      {(showLicenseModal || (isLicenseHardLocked && !isCloudLicenseSyncing) || needsFirstTimeTrialOnboarding) && !isCaAuditorMode && (
        <LicenseActivationModal
          data={data}
          isHindi={isHindi}
          onSaveLicense={handleSaveLicense}
          onClose={(isLicenseHardLocked || needsFirstTimeTrialOnboarding) ? undefined : () => setShowLicenseModal(false)}
          isForcedLock={isLicenseHardLocked}
          isDemoShareMode={isDemoShareMode}
          isCustomerView={isCustomerView}
          isSoftwareOwner={isSoftwareOwner}
          initialKey={urlActivationKey}
          initialOwnerName={urlClientName || mobileVerifiedRecord?.businessName || ''}
          isSignedIn={Boolean(firebaseUser && isEmailVerified)}
          userIdentityLabel={firebaseUser?.email || firebaseUser?.phoneNumber || sessionUser?.email || ''}
          onSyncCloudLicense={async () => {
            if (!firebaseUser || !isEmailVerified) {
              return {
                success: false,
                message: isHindi
                  ? 'क्लाउड लाइसेंस सिंक करने के लिए कृपया अपने रजिस्टर्ड ईमेल या मोबाइल नंबर से लॉगिन करें।'
                  : 'Please sign in with your verified email or phone number to sync your cloud license.',
              };
            }
            const userCloudCtx = {
              email: firebaseUser.email || sessionUser?.email || '',
              phone: firebaseUser.phoneNumber || sessionUser?.phone || data.company?.phone || '',
              companyId: sessionUser?.companyId || `cmp_${firebaseUser.uid}`,
            };
            const res = await syncLicenseAcrossAllLayers(data.license, {
              forceCloudCheck: true,
              fetchCloudLicense: () => fetchActiveCloudLicenseForUser(),
              onSyncDeviceToCloud: (syncedLic) =>
                syncActivatedLicenseToCloud(syncedLic, userCloudCtx).then(() => {}),
            });
            if (res.license?.isLicensed) {
              const recovered = res.license;
              const updatedData: AppData = {
                ...data,
                license: recovered,
              };
              setData(updatedData);
              if (sessionUser?.id) {
                saveAppData(updatedData, sessionUser.id, { immediate: true, suppressCloudEvent: true });
              }
              setShowLicenseModal(false);
              return {
                success: true,
                message: isHindi
                  ? `✅ क्लाउड लाइसेंस (${recovered.registeredOwner || 'Active'}) सफलतापूर्वक सिंक हो गया!`
                  : `✅ Cloud license (${recovered.registeredOwner || 'Active'}) synced & authorized for this device!`,
              };
            }
            return {
              success: false,
              message: isHindi
                ? 'इस अकाउंट से जुड़ा कोई सक्रिय मल्टी-डिवाइस लाइसेंस क्लाउड पर नहीं मिला। कृपया उसी ईमेल/फोन से लॉगिन करें जिससे लैपटॉप पर लाइसेंस सक्रिय किया गया था।'
                : 'No active multi-device cloud license was found for this account. Ensure you are logged in with the same email/phone used on your primary device.',
            };
          }}
          onLoginToRestore={() => {
            setShowLicenseModal(false);
            handleLogout();
            setShowWebAuthScreen(true);
          }}
          onOpenCaAuditorMode={() => {
            setShowLicenseModal(false);
            setShowCaAuditorFileModal(true);
          }}
        />
      )}

      {renderCaAuditorFileModal()}

      {showUserModal && (
        <UserManagementModal
          data={data}
          isHindi={isHindi}
          activeUser={activeUser}
          activeUserRole={effectiveRole}
          permissions={rbac}
          onSwitchUser={handleSwitchUser}
          registeredUsers={registeredUsers}
          onAddUser={handleRegisterUser}
          onRegisterUser={handleRegisterUser}
          onUpdateUserRole={handleUpdateUserRole}
          onLogout={handleLogout}
          onOpenMasterPinModal={() => setShowMasterPinModal(true)}
          isCustomerView={isCustomerView}
          maxSeats={editionEntitlements.maxSeats}
          editionLabel={editionEntitlements.editionLabel}
          onUpgradePlan={() => {
            setShowUserModal(false);
            setShowLicenseModal(true);
          }}
          onClose={() => setShowUserModal(false)}
        />
      )}

      {showCompanyModal && (
        <CompanyManagerModal
          data={data}
          isHindi={isHindi}
          activeUserRole={effectiveRole}
          permissions={rbac}
          onSwitchCompany={handleSwitchCompany}
          onCreateNewCompany={handleCreateNewCompany}
          onDeleteCompany={handleDeleteCompany}
          onResetSoleCompany={handleResetToCleanMasterProfile}
          onResetToCleanMasterProfile={handleResetToCleanMasterProfile}
          onResetDemoCompany={isSuperAdmin ? handleResetDemoCompany : undefined}
          onOpenQuickIndustryDemo={isSuperAdmin ? () => setShowQuickIndustryDemoModal(true) : undefined}
          onShiftFinancialYear={handleShiftFinancialYear}
          allowMultiCompany={editionEntitlements.allowMultiCompany}
          maxCompanies={editionEntitlements.maxCompanies}
          isSuperAdmin={isSuperAdmin}
          onUpgradePlan={() => {
            setShowCompanyModal(false);
            setShowLicenseModal(true);
          }}
          onClose={() => setShowCompanyModal(false)}
        />
      )}

      {/* Mobile App Setup & Local Wi-Fi / LAN Multi-PC Modal */}
      {showMobileModal && (
        <MobileAppModal
          isOpen={true}
          onClose={() => setShowMobileModal(false)}
          isHindi={isHindi}
          data={fyData}
          fyLabel={activeFyRange.label}
          editionEntitlements={editionEntitlements}
          lastMobileSyncedAtMs={lastMobileSyncedAtMs}
          onManualMobileDailySync={handleManualMobileDailySync}
          onUpgradePlan={() => {
            setShowMobileModal(false);
            setShowLicenseModal(true);
          }}
        />
      )}

      {/* Visual Browser Install Fallback Guide Modal (ERP Header / Top Bar) */}
      {showErpInstallGuideModal && (() => {
        let inIframe = false;
        let standaloneUrl = '/?mode=app';
        try {
          inIframe = typeof window !== 'undefined' && window.self !== window.top;
        } catch {
          inIframe = true;
        }
        try {
          if (typeof window !== 'undefined') {
            const u = new URL(window.location.href);
            u.searchParams.set('mode', 'app');
            standaloneUrl = u.toString();
          }
        } catch {
          standaloneUrl = '/?mode=app';
        }
        return (
          <div
            className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
            onClick={() => setShowErpInstallGuideModal(false)}
          >
            <div
              className="bg-white border border-slate-200 rounded-2xl w-[95vw] sm:w-full max-w-md mx-auto max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl relative text-slate-800 box-border"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setShowErpInstallGuideModal(false)}
                aria-label="Close install guide"
                className="absolute top-4 right-4 text-slate-500 hover:text-slate-900 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 pr-8">
                <img
                  src="/pwa-192x192.png"
                  alt="HisabVeda ERP"
                  className="w-11 h-11 rounded-xl bg-white border border-slate-200 p-0.5 shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="font-extrabold text-base text-slate-900 leading-tight">
                    {isErpStandaloneInstalled
                      ? isHindi
                        ? 'HisabVeda ERP पहले से इंस्टॉल है!'
                        : 'HisabVeda ERP Is Ready!'
                      : isHindi
                        ? '1-क्लिक में HisabVeda ERP इंस्टॉल करें'
                        : 'Install HisabVeda ERP in 1 Click'}
                  </h3>
                  <p className="text-xs text-emerald-700 font-semibold mt-0.5">
                    {isHindi
                      ? 'सुरक्षित ब्राउज़र इंस्टॉल • कोई SmartScreen चेतावनी नहीं'
                      : 'Safe browser install • Zero Windows SmartScreen warnings'}
                  </p>
                </div>
              </div>

              {isErpStandaloneInstalled && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {isHindi
                      ? 'ऐप पहले ही इंस्टॉल/एक्टिव है। नीचे दिए बटन से जारी रखें।'
                      : 'HisabVeda ERP is already installed on this device.'}
                  </span>
                </div>
              )}

              {/* Screenshot-Style Browser Address Bar Visual Guide */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  {isHindi ? 'तरीका 1: एड्रेस बार में Install (⊕) आइकन दबाएँ' : 'Option 1: Click Install (⊕) in Address Bar'}
                </div>
                <div className="rounded-lg border border-slate-300 bg-white shadow-sm overflow-hidden">
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 border-b border-slate-200">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    <span className="ml-2 text-[10px] font-semibold text-slate-500 truncate">Chrome / Edge</span>
                  </div>
                  <div className="p-2 flex items-center gap-2">
                    <div className="flex-1 flex items-center justify-between gap-2 rounded-full bg-slate-100 border border-slate-200 px-3 py-1.5 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Lock className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span className="text-[11px] font-mono text-slate-700 truncate">hisabveda.in</span>
                      </div>
                      <span
                        className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-600 text-white shadow ring-4 ring-emerald-200 animate-pulse shrink-0"
                        aria-hidden="true"
                      >
                        <PlusCircle className="w-4 h-4" />
                      </span>
                    </div>
                    <span className="p-1 text-slate-500 shrink-0" aria-hidden="true">
                      <MoreVertical className="w-4 h-4" />
                    </span>
                  </div>
                </div>
                <div className="flex items-start justify-end pr-6 -mt-1.5">
                  <div className="flex flex-col items-center">
                    <svg viewBox="0 0 28 24" className="w-6 h-5 text-emerald-600 drop-shadow-sm" fill="none" aria-hidden="true">
                      <path d="M14 22V4M14 4L6 12M14 4L22 12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span className="mt-0.5 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10.5px] font-extrabold shadow-sm whitespace-nowrap">
                      {isHindi ? 'यहाँ Install (⊕) दबाएँ!' : 'Click Install (⊕) here!'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs text-slate-700">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                  {isHindi ? 'तरीका 2: ब्राउज़र मेनू (⋮) से इंस्टॉल करें' : 'Option 2: Install via Browser Menu (⋮)'}
                </div>
                <div className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
                  <p className="leading-snug">
                    {isHindi
                      ? <>ऊपर दाईं ओर <strong>3 डॉट्स (⋮)</strong> खोलें → <strong>Save &amp; Share / Apps</strong> → <strong>&quot;Install HisabVeda ERP&quot;</strong> चुनें।</>
                      : <>Click the <strong>3-dots menu (⋮)</strong> → <strong>Save &amp; Share / Apps</strong> → <strong>&quot;Install HisabVeda ERP&quot;</strong>.</>}
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
                  <p className="leading-snug">
                    {isHindi
                      ? <><strong>Safari (iPhone / Mac):</strong> <strong>Share</strong> दबाएँ → <strong>Add to Home Screen / Dock</strong> चुनें।</>
                      : <><strong>Safari (iPhone / Mac):</strong> Tap <strong>Share</strong> → <strong>Add to Home Screen / Dock</strong>.</>}
                  </p>
                </div>
              </div>

              {inIframe && (
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHindi ? '1-क्लिक इंस्टॉल के लिए नई टैब में खोलें' : 'Open in New Tab for 1-Click Install'}</span>
                </a>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowErpInstallGuideModal(false)}
                  className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Monitor className="w-4 h-4 shrink-0" />
                  <span>{isHindi ? 'अभी वेब ऐप खोलें' : 'Open Web App Now'}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowErpInstallGuideModal(false);
                    setShowMobileModal(true);
                  }}
                  className="py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer whitespace-nowrap"
                >
                  {isHindi ? 'मोबाइल QR' : 'Mobile QR'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Early-Access Feedback & Review Modal */}
      {showFeedbackModal && (
        <FeedbackModal
          isOpen={true}
          onClose={() => setShowFeedbackModal(false)}
          isHindi={isHindi}
          userName={activeUser?.name || sessionUser?.name}
          userEmail={firebaseUser?.email || sessionUser?.email}
          companyName={getSafeCompanyDisplayName(data.company, '')}
          appVersion={getDisplayAppVersion()}
        />
      )}

      {/* Official India GST e-Way Bill Generator Modal */}
      {showEWayBillModal && (
        <EWayBillGeneratorModal
          data={fyData}
          isHindi={isHindi}
          initialInvoiceIds={eWayBillInvoiceIds}
          onClose={() => {
            setShowEWayBillModal(false);
            setEWayBillInvoiceIds([]);
          }}
          onUpdateInvoiceEwbNumber={handleUpdateInvoiceEwbNumber}
        />
      )}

      {/* Software Update Modal */}
      {showSoftwareUpdateModal && (
        <SoftwareUpdateModal
          data={data}
          isHindi={isHindi}
          desktopUpdateState={desktopUpdateState}
          onSyncUpdateState={(next) =>
            setDesktopUpdateState((prev) => ({ ...prev, ...next }))
          }
          onClose={() => setShowSoftwareUpdateModal(false)}
          onApplyUpdate={() => {
            const currentVerTag = getDisplayAppVersion();
            const updated = {
              ...data,
              softwareVersion: currentVerTag
            };
            setData(updated);
            saveAppData(updated, sessionUser?.id, { immediate: true });
            const msg = isHindi
              ? `🎉 सॉफ़्टवेयर सफलतापूर्वक ${currentVerTag} में अपडेट हो चुका है! सभी नए फीचर्स सक्रिय हैं।`
              : `🎉 Software updated to ${currentVerTag} successfully! All latest features are active.`;
            setToastMessage(msg);
            setTimeout(() => setToastMessage(null), 4000);
          }}
        />
      )}

      {/* F12 Master ERP Configuration & Features Modal */}
      {showConfigureModal && (
        <ConfigureSettingsModal
          isOpen={true}
          onClose={() => setShowConfigureModal(false)}
          isHindi={isHindi}
          initialSection={configureSection}
          allowAllIndustryPresets={editionEntitlements.allowAllIndustryPresets}
          companyIndustryPreset={data.company?.industryPreset}
          companyIndustryType={data.company?.industryType}
          barcodePosEnabled={Boolean(
            !effectiveAppConfig.accountingWithoutInventory &&
              (effectiveAppConfig.enableBarcodePos || effectiveAppConfig.enableRetailBarcodePos)
          )}
          onToggleBarcodePos={handleToggleBarcodePos}
          onUpgradePlan={() => {
            setShowConfigureModal(false);
            setShowLicenseModal(true);
          }}
          onConfigSaved={(cfg) => {
            const prevPreset = data.company?.industryPreset || data.company?.industryType;
            const presetChanged = Boolean(cfg.industryPreset && cfg.industryPreset !== 'CUSTOM' && cfg.industryPreset !== prevPreset);
            const nextPosEnabled = Boolean(cfg.enableBarcodePos || cfg.enableRetailBarcodePos);
            if (presetChanged) {
              writePosManualOverride(data.company?.id, null);
            } else {
              writePosManualOverride(data.company?.id, nextPosEnabled ? 'on' : 'off');
            }
            setPosOverrideVersion((v) => v + 1);
            setPosUserDisabled(!nextPosEnabled);
            setAppConfig(cfg);
            if (cfg.industryPreset && cfg.industryPreset !== 'CUSTOM') {
              const currentPreset = data.company?.industryPreset || data.company?.industryType;
              if (cfg.industryPreset !== currentPreset || data.company?.industryType !== cfg.industryPreset) {
                const isSocietyPreset = cfg.industryPreset === 'HOUSING_SOCIETY';
                const targetBusinessType =
                  cfg.industryPreset === 'RESTAURANT_CAFE' || cfg.industryPreset === 'HOTEL_RESORT'
                    ? 'RESTAURANT'
                    : 'GENERAL';
                const nextCompany: CompanyDetails = {
                  ...data.company,
                  industryPreset: cfg.industryPreset,
                  industryType: cfg.industryPreset,
                  businessType: targetBusinessType,
                };
                const nextAccounts = isSocietyPreset ? ensureSocietyAccounts(data.accounts || []) : data.accounts;
                const nextSocietySettings = isSocietyPreset
                  ? normalizeSocietySettings({
                      ...(data.societySettings || {}),
                      societyName: nextCompany.name,
                      gstApplicable: Boolean(nextCompany.societyGstApplicable ?? nextCompany.gstEnabled),
                    })
                  : data.societySettings;
                const nextCompaniesList = (data.companiesList || [data.company]).map((c) =>
                  c.id === nextCompany.id || c.name === nextCompany.name ? nextCompany : c
                );
                const nextData = {
                  ...data,
                  company: nextCompany,
                  accounts: nextAccounts,
                  societySettings: nextSocietySettings,
                  companiesList: nextCompaniesList,
                };
                setData(nextData);
                saveAppData(nextData, sessionUser?.id);
              }
            }
          }}
          isSuperAdmin={isSuperAdmin}
          onOpenSwitchDemoModal={isSuperAdmin ? () => setShowSwitchDemoModal(true) : undefined}
          onLaunchPayrollShortcut={(action) => {
            setShowConfigureModal(false);
            navigateToTab('payroll');
            const labelMap: Record<string, string> = {
              PAY_SLIP: isHindi ? 'वेतन पर्ची (Pay Slip)' : 'Pay Slip',
              PAY_SHEET: isHindi ? 'पे शीट (Pay Sheet)' : 'Pay Sheet',
              ATTENDANCE_REGISTER: isHindi ? 'उपस्थिति रजिस्टर (Attendance Register)' : 'Attendance Register',
              BANK_PAYMENT_ADVICE: isHindi ? 'बैंक भुगतान एडवाइस (Bank Payment Advice)' : 'Bank Payment Advice',
            };
            const targetLabel = labelMap[action] || 'Payroll';
            setToastMessage(
              isHindi
                ? `पेरोल मॉड्यूल खोला गया — ${targetLabel} तैयार है।`
                : `Opened Payroll workspace — ${targetLabel} ready.`
            );
            setTimeout(() => setToastMessage(null), 3500);
          }}
        />
      )}

      {/* Switch Demo Industry & Profile Modal (Super Admin / Seller Exclusive) */}
      {isSuperAdmin && showSwitchDemoModal && (
        <SwitchDemoIndustryModal
          isOpen={true}
          onClose={() => setShowSwitchDemoModal(false)}
          isHindi={isHindi}
          data={data}
          onUpdateAppData={(nextData) => {
            setData(nextData);
            if (sessionUser?.id) {
              saveAppData(nextData, sessionUser.id, { immediate: true });
            }
          }}
          onConfigSaved={() => {
            setAppConfig(loadAppConfig());
          }}
          onApplyIndustryMode={(modeKey, opts) =>
            handleApplyInPlaceIndustryMode(modeKey, {
              includeSampleData: opts?.includeSampleData,
              navigateToDefaultTab: true,
            })
          }
          onResetToCleanMasterProfile={handleResetToCleanMasterProfile}
        />
      )}

      {/* 1-Click Quick Industry Demo Launcher Modal (Super Admin / Seller Exclusive) */}
      {isSuperAdmin && showQuickIndustryDemoModal && (
        <React.Suspense fallback={null}>
          <QuickIndustryDemoModal
            isOpen={true}
            isHindi={isHindi}
            existingCompanies={data.companiesList && data.companiesList.length > 0 ? data.companiesList : [data.company]}
            activeCompanyId={data.company.id}
            onLaunchDemo={handleLaunchQuickIndustryDemo}
            onResetDemoCompany={handleResetDemoCompany}
            onDeleteDemoCompany={handleDeleteCompany}
            onSwitchToCompany={handleSwitchCompany}
            onResetToCleanMasterProfile={handleResetToCleanMasterProfile}
            onClose={() => setShowQuickIndustryDemoModal(false)}
          />
        </React.Suspense>
      )}

      {/* Keyboard Shortcuts Command Center Modal */}
      {showShortcutsModal && (
        <KeyboardShortcutsModal
          isOpen={true}
          isHindi={isHindi}
          onClose={() => setShowShortcutsModal(false)}
          onExecuteShortcut={executeAppShortcut}
        />
      )}

      {/* Embedded Searchable User Manual & How-To Guide Modal */}
      {showUserManualModal && (
        <UserManualModal
          isOpen={true}
          isHindi={isHindi}
          onClose={() => setShowUserManualModal(false)}
          onNavigateTab={(tab) => navigateToTab(tab as NavTab)}
          onOpenLicenseModal={() => {
            if (!requirePermission(rbac.canManageUsersAndPin, 'लाइसेंस प्रबंधन खोलना', 'open License Activation')) return;
            setShowLicenseModal(true);
          }}
          onOpenShortcutsModal={() => setShowShortcutsModal(true)}
        />
      )}

      {/* Multi-System Real-Time Cloud Live Sync Modal */}
      {showCloudSyncModal && (
        <CloudSyncModal
          isOpen={true}
          onClose={() => setShowCloudSyncModal(false)}
          isHindi={isHindi}
          data={data}
          onDataUpdated={(newData) => setData(newData)}
          syncStatus={cloudSyncStatus}
          lastSyncTime={lastSyncTime}
          onVerificationRefreshed={handleRefreshEmailVerification}
          allowMultiDeviceLiveSync={editionEntitlements.allowMultiDeviceLiveSync}
          editionEntitlements={editionEntitlements}
          lastMobileSyncedAtMs={lastMobileSyncedAtMs}
          onManualMobileDailySync={handleManualMobileDailySync}
          onUpgradePlan={() => {
            setShowCloudSyncModal(false);
            setShowLicenseModal(true);
          }}
        />
      )}

      {/* Web-Only Super Admin License Generator Modal (never bundled or mounted in Desktop .exe) */}
      {renderAdminLicenseGeneratorModal()}

      {/* Reset Confirmation Modal */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-[95vw] sm:w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto p-4 sm:p-6 text-[var(--text-primary)] space-y-4 shadow-2xl box-border">
            <div className="flex items-center gap-3 text-rose-500">
              <div className="p-2.5 hv-pill-rose border rounded-xl">
                <RotateCcw className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {isHindi ? 'क्या आप सभी डेटा रीसेट करना चाहते हैं?' : 'Confirm Full System Data Reset?'}
              </h3>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {isHindi
                ? 'ध्यान दें: यह क्रिया सभी पुराने इनवॉइस, परचेज बिल, वाउचर, पार्टी, स्टॉक आइटम, डेमो डेटा और अतिरिक्त कंपनियाँ साफ़ करके कार्यक्षेत्र को 100% खाली (0 बैलेंस) स्थिति में ला देगी ताकि आप नई कंपनी या XML डेटा इम्पोर्ट कर सकें।'
                : 'Warning: This action will clear all invoices, purchase bills, vouchers, parties, items, demo records, and extra companies, resetting your workspace to a 100% clean empty state ready for fresh setup or ERP XML import.'}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[var(--border-primary)]">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] text-xs font-semibold cursor-pointer"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmResetDataNow();
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white hv-keep-white text-xs font-extrabold shadow-lg shadow-rose-600/30 transition cursor-pointer"
              >
                {isHindi ? 'हाँ, रीसेट करें' : 'Yes, Reset Data Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sleek Mobile Bottom Navigation Bar (Dashboard, Billing, Parties, Inventory/Reports, More) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-header)]/95 backdrop-blur-xl border-t border-[var(--border-primary)] px-1 py-0.5 flex items-center justify-around shadow-xl safe-area-pb">
        {/* 1. Dashboard */}
        <button
          type="button"
          onClick={() => navigateToTab('dashboard')}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition cursor-pointer ${
            activeTab === 'dashboard' ? 'text-indigo-500 font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
          aria-label={isHindi ? 'डैशबोर्ड' : 'Dashboard'}
        >
          <LayoutDashboard className="w-[18px] h-[18px] mb-0.5" />
          <span className="text-[10px] leading-none font-semibold">{isHindi ? 'डैशबोर्ड' : 'Home'}</span>
        </button>

        {/* 2. Billing / Invoices */}
        {canAccessTab(effectiveRole, 'invoices', isCustomerView) && (
          <button
            type="button"
            onClick={() => navigateToTab('invoices')}
            className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition cursor-pointer relative ${
              activeTab === 'invoices' || activeTab === 'pos' ? 'text-emerald-500 font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            aria-label={isHindi ? 'बिलिंग' : 'Billing'}
          >
            <Receipt className="w-[18px] h-[18px] mb-0.5" />
            <span className="text-[10px] leading-none font-semibold">{isHindi ? 'बिलिंग' : 'Billing'}</span>
            {pendingInvoicesCount > 0 && (
              <span className="absolute top-1 right-3.5 min-w-[14px] h-[14px] px-1 rounded-full bg-amber-500 text-slate-950 text-[8px] font-black flex items-center justify-center">
                {pendingInvoicesCount > 9 ? '9+' : pendingInvoicesCount}
              </span>
            )}
          </button>
        )}

        {/* 3. Parties */}
        {canAccessTab(effectiveRole, 'parties', isCustomerView) && (
          <button
            type="button"
            onClick={() => navigateToTab('parties')}
            className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition cursor-pointer ${
              activeTab === 'parties' ? 'text-indigo-500 font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            aria-label={isHindi ? 'पार्टी' : 'Parties'}
          >
            <Users className="w-[18px] h-[18px] mb-0.5" />
            <span className="text-[10px] leading-none font-semibold">{isHindi ? 'पार्टी' : 'Parties'}</span>
          </button>
        )}

        {/* 4. Inventory (or Reports in Accounts-Only mode) */}
        {canAccessTab(effectiveRole, 'items', isCustomerView) && isNavTabEnabled('items', appConfig) ? (
          <button
            type="button"
            onClick={() => navigateToTab('items')}
            className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition cursor-pointer relative ${
              activeTab === 'items' ? 'text-cyan-500 font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            aria-label={isHindi ? 'स्टॉक' : 'Inventory'}
          >
            <Package className="w-[18px] h-[18px] mb-0.5" />
            <span className="text-[10px] leading-none font-semibold">{isHindi ? 'स्टॉक' : 'Inventory'}</span>
            {lowStockCount > 0 && (
              <span className="absolute top-1 right-3.5 w-2 h-2 rounded-full bg-amber-500" />
            )}
          </button>
        ) : (
          canAccessTab(effectiveRole, 'statements', isCustomerView) && (
            <button
              type="button"
              onClick={() => navigateToTab('statements')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition cursor-pointer ${
                activeTab === 'statements' ? 'text-indigo-500 font-bold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              aria-label={isHindi ? 'रिपोर्ट्स' : 'Reports'}
            >
              <BarChart3 className="w-[18px] h-[18px] mb-0.5" />
              <span className="text-[10px] leading-none font-semibold">{isHindi ? 'रिपोर्ट्स' : 'Reports'}</span>
            </button>
          )
        )}

        {/* 5. More (Slide-Out Drawer Trigger) */}
        <button
          type="button"
          onClick={() => setIsMobileDrawerOpen(true)}
          className="flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)] relative"
          aria-label={isHindi ? 'और मेनू' : 'More'}
        >
          <Menu className="w-[18px] h-[18px] mb-0.5 text-indigo-500" />
          <span className="text-[10px] leading-none font-semibold text-[var(--text-primary)]">{isHindi ? 'अधिक' : 'More'}</span>
          {unreconciledCount > 0 && (
            <span className="absolute top-1 right-3.5 w-2 h-2 rounded-full bg-rose-500" />
          )}
        </button>
      </nav>
      {exitBackToastVisible && (
        <div
          role="status"
          aria-live="polite"
          data-hv-no-back-close="true"
          className="fixed bottom-16 md:bottom-6 left-1/2 -translate-x-1/2 z-[120] bg-slate-900/95 text-white hv-keep-white border border-slate-700/80 px-4 py-2 rounded-full shadow-2xl text-xs font-semibold whitespace-nowrap pointer-events-none animate-fadeIn"
        >
          {isHindi ? 'HisabVeda से बाहर निकलने के लिए फिर से Back दबाएं' : 'Press Back again to exit HisabVeda'}
        </div>
      )}
      {renderPwaUpdateBanner()}
    </div>
    </React.Suspense>
  );
}
