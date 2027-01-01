import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { jsPDF } from 'jspdf';
import {
  auth,
  db,
  handleFirestoreError,
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  OperationType,
  pauseFirestoreForQuota,
} from '../lib/firebase';
import {
  DeviceTransferRequest,
  LicenseEdition,
  LicenseInfo,
  LicenseValidity,
  PortalLicenseItem,
  PortalOrder,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  UserProfile,
  UserRole,
} from '../types';
import {
  deriveActivationCode,
  formatLicenseEditionBadge,
  getOrGenerateMachineId,
  LICENSE_EDITION_METADATA,
  parseAndVerifySignedLicense,
  resolveEditionFromPayload,
  resolveValidityFromPayload,
  TrialStatus,
} from './license';
import {
  APP_VERSION,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_REPO,
  WINDOWS_SETUP_ZIP_DOWNLOAD_URL,
  WINDOWS_SETUP_ZIP_NAME,
} from './version';
import { sanitizeReleaseNoteLines, sanitizeReleaseNotesText } from './errorSanitizer';

export const OFFICIAL_RECEIPT_ISSUER = {
  documentTitle: 'Official Payment & License Receipt',
  issuerName: 'HisabVeda Infotech',
  address:
    'A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh',
  phone: '+91 8109955303',
  website: 'https://hisabveda.com',
  contactLine: '+91 8109955303 | Website: https://hisabveda.com',
  upiId: '',
  upiPayeeName: 'HisabVeda Infotech',
  whatsappNumber: '918109955303',
} as const;

export const LEGACY_PLACEHOLDER_COMPANY_NAME = 'HisabVeda Technologies & Trading Pvt Ltd';

export function normalizePortalEntityName(raw?: string | null): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (clean.toLowerCase() === LEGACY_PLACEHOLDER_COMPANY_NAME.toLowerCase()) {
    return OFFICIAL_RECEIPT_ISSUER.issuerName;
  }
  return clean;
}

export const MAX_SELF_SERVICE_HWID_RESETS_PER_YEAR = 2;

const RECEIPT_ISSUER_GSTIN_KEY = 'hv_portal_issuer_gstin_v1';

export interface PortalPlanCatalogEntry {
  edition: LicenseEdition;
  title: string;
  tagline: string;
  annualPriceInr: number;
  lifetimePriceInr: number;
  maxSeatsLabel: string;
  highlights: string[];
}

export const PORTAL_PLAN_CATALOG: Record<LicenseEdition, PortalPlanCatalogEntry> = {
  STARTER: {
    edition: 'STARTER',
    title: 'Starter Edition',
    tagline: '1 Desktop PC + 1 Owner Mobile View (1 Company, AMC ₹999/yr from Year 2)',
    annualPriceInr: 999,
    lifetimePriceInr: 3499,
    maxSeatsLabel: '1 PC + 1 Mobile (1 Company)',
    highlights: [
      '1 Desktop PC + 1 Owner Mobile View (2 devices)',
      '1 Company Profile, GST Billing & Inventory',
      'Unlimited GST Billing, Purchases & UPI QR',
      'Optional AMC ₹999/yr from Year 2',
    ],
  },
  BUSINESS: {
    edition: 'BUSINESS',
    title: 'Business Pro Edition',
    tagline: '1 Desktop PC + 3 Staff/Mobile Views (1+3, up to 5 Companies, AI Bill Scanner)',
    annualPriceInr: 1499,
    lifetimePriceInr: 5999,
    maxSeatsLabel: '1 PC + 3 Staff Views (1+3, 5 Companies)',
    highlights: [
      '1 Desktop PC + 3 Staff/Mobile Views (4 devices)',
      'Up to 5 Companies, AI Purchase Bill Auto-Scanner',
      'AI Bank Statement Parser & Auto BRS',
      'Optional AMC ₹1,499/yr from Year 2',
    ],
  },
  ENTERPRISE: {
    edition: 'ENTERPRISE',
    title: 'CA & Enterprise Suite',
    tagline: '1 Desktop PC + 5 Staff/Mobile Views (1+5, Unlimited Companies, Tally XML, CA Audit)',
    annualPriceInr: 2499,
    lifetimePriceInr: 9999,
    maxSeatsLabel: '1 PC + 5 Staff Views (1+5, Unlimited Companies)',
    highlights: [
      '1 Desktop PC + 5 Staff/Mobile Views (6 devices)',
      'Unlimited Companies, Multi-User Roles & Tally XML',
      'CA 3-Way Audit Center & GSTR-2B Matching',
      'Optional AMC ₹2,499/yr from Year 2',
    ],
  },
};

export function getPlanPriceInr(edition: LicenseEdition, validity: LicenseValidity): number {
  if (validity === 'TRIAL') return 0;
  const entry = PORTAL_PLAN_CATALOG[edition] || PORTAL_PLAN_CATALOG.BUSINESS;
  return validity === 'LIFETIME' ? entry.lifetimePriceInr : entry.annualPriceInr;
}

export function loadIssuerGstinSetting(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (localStorage.getItem(RECEIPT_ISSUER_GSTIN_KEY) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function saveIssuerGstinSetting(gstin: string): string {
  const clean = gstin.trim().toUpperCase().slice(0, 20);
  if (typeof window !== 'undefined') {
    try {
      if (clean) {
        localStorage.setItem(RECEIPT_ISSUER_GSTIN_KEY, clean);
      } else {
        localStorage.removeItem(RECEIPT_ISSUER_GSTIN_KEY);
      }
    } catch {
      // ignore storage failure
    }
  }
  return clean;
}

export interface CheckoutPaymentConfig {
  id: 'checkoutPayment';
  upiId: string;
  upiPayeeName: string;
  upiQrImageDataUrl: string;
  razorpayKeyId: string;
  updatedAtMs: number;
  updatedAtIso: string;
}

const CHECKOUT_PAYMENT_STORAGE_KEY = 'hv_checkout_payment_config_v1';

export function getDefaultCheckoutPaymentConfig(): CheckoutPaymentConfig {
  return {
    id: 'checkoutPayment',
    upiId: '',
    upiPayeeName: OFFICIAL_RECEIPT_ISSUER.issuerName,
    upiQrImageDataUrl: '',
    razorpayKeyId: '',
    updatedAtMs: 0,
    updatedAtIso: '',
  };
}

function sanitizeUpiIdValue(raw: unknown): string {
  const val = typeof raw === 'string' ? raw.trim().slice(0, 120) : '';
  if (!val || val.toLowerCase() === '8109955303@upi') return '';
  return val;
}

export function loadCachedPaymentConfig(): CheckoutPaymentConfig {
  const fallback = getDefaultCheckoutPaymentConfig();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(CHECKOUT_PAYMENT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CheckoutPaymentConfig>;
    return {
      id: 'checkoutPayment',
      upiId: sanitizeUpiIdValue(parsed.upiId),
      upiPayeeName:
        typeof parsed.upiPayeeName === 'string' && parsed.upiPayeeName.trim()
          ? parsed.upiPayeeName.trim().slice(0, 120)
          : OFFICIAL_RECEIPT_ISSUER.issuerName,
      upiQrImageDataUrl:
        typeof parsed.upiQrImageDataUrl === 'string' &&
        parsed.upiQrImageDataUrl.startsWith('data:image/')
          ? parsed.upiQrImageDataUrl.slice(0, 262144)
          : '',
      razorpayKeyId:
        typeof parsed.razorpayKeyId === 'string' ? parsed.razorpayKeyId.trim().slice(0, 100) : '',
      updatedAtMs: Number(parsed.updatedAtMs) || 0,
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : '',
    };
  } catch {
    return fallback;
  }
}

export function cachePaymentConfigLocally(cfg: CheckoutPaymentConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CHECKOUT_PAYMENT_STORAGE_KEY, JSON.stringify(cfg));
    window.dispatchEvent(new CustomEvent('hv_payment_config_updated', { detail: cfg }));
  } catch {
    // ignore storage errors
  }
}

export async function fetchPublicPaymentConfig(): Promise<CheckoutPaymentConfig> {
  const cached = loadCachedPaymentConfig();
  if (isFirestoreQuotaPaused()) return cached;
  try {
    const snap = await getDoc(doc(db, 'siteSettings', 'checkoutPayment'));
    if (!snap.exists()) return cached;
    const data = snap.data() || {};
    const cfg: CheckoutPaymentConfig = {
      id: 'checkoutPayment',
      upiId: sanitizeUpiIdValue(data.upiId),
      upiPayeeName:
        typeof data.upiPayeeName === 'string' && data.upiPayeeName.trim()
          ? data.upiPayeeName.trim().slice(0, 120)
          : OFFICIAL_RECEIPT_ISSUER.issuerName,
      upiQrImageDataUrl:
        typeof data.upiQrImageDataUrl === 'string' &&
        data.upiQrImageDataUrl.startsWith('data:image/')
          ? data.upiQrImageDataUrl.slice(0, 262144)
          : '',
      razorpayKeyId:
        typeof data.razorpayKeyId === 'string' ? data.razorpayKeyId.trim().slice(0, 100) : '',
      updatedAtMs: Number(data.updatedAtMs) || Date.now(),
      updatedAtIso: typeof data.updatedAtIso === 'string' ? data.updatedAtIso : '',
    };
    cachePaymentConfigLocally(cfg);
    return cfg;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
    }
    return cached;
  }
}

export async function savePublicPaymentConfigAsAdmin(params: {
  upiId: string;
  upiPayeeName: string;
  upiQrImageDataUrl?: string;
  razorpayKeyId?: string;
}): Promise<CheckoutPaymentConfig> {
  if (isFirestoreQuotaPaused()) {
    throw new Error('Cloud database daily quota paused. Please try again later.');
  }
  const now = Date.now();
  const payload: CheckoutPaymentConfig = {
    id: 'checkoutPayment',
    upiId: sanitizeUpiIdValue(params.upiId),
    upiPayeeName:
      params.upiPayeeName.trim().slice(0, 120) || OFFICIAL_RECEIPT_ISSUER.issuerName,
    upiQrImageDataUrl:
      params.upiQrImageDataUrl && params.upiQrImageDataUrl.startsWith('data:image/')
        ? params.upiQrImageDataUrl.slice(0, 262144)
        : '',
    razorpayKeyId: (params.razorpayKeyId || '').trim().slice(0, 100),
    updatedAtMs: now,
    updatedAtIso: new Date(now).toISOString(),
  };

  const path = 'siteSettings/checkoutPayment';
  try {
    await setDoc(doc(db, 'siteSettings', 'checkoutPayment'), payload);
    cachePaymentConfigLocally(payload);
    return payload;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
    }
    throw handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function compressQrImageToDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read QR image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid QR image file.'));
    el.src = dataUrl;
  });

  const maxSide = 440;
  const scale = Math.min(1, maxSide / Math.max(img.width || maxSide, img.height || maxSide));
  const targetW = Math.max(120, Math.round((img.width || maxSide) * scale));
  const targetH = Math.max(120, Math.round((img.height || maxSide) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable for QR resize.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let out = canvas.toDataURL('image/png');
  if (out.length > 220000) {
    out = canvas.toDataURL('image/jpeg', 0.85);
  }
  if (out.length > 255000) {
    out = canvas.toDataURL('image/jpeg', 0.7);
  }
  if (out.length > 260000) {
    throw new Error('QR image is too large even after compression. Please upload a smaller QR image.');
  }
  return out;
}

export function sanitizeFirestoreId(raw: string, prefix = 'rec'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  if (cleaned) return cleaned;
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function generatePortalRecordId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return sanitizeFirestoreId(`${prefix}_${Date.now()}_${rand}`, prefix);
}

export interface SelfServiceQuotaSummary {
  yearKey: string;
  used: number;
  limit: number;
  remaining: number;
  requiresAdminApproval: boolean;
}

export function computeSelfServiceTransferQuota(
  transfers: Pick<DeviceTransferRequest, 'yearKey' | 'requestType' | 'status'>[],
  now: Date = new Date()
): SelfServiceQuotaSummary {
  const yearKey = String(now.getUTCFullYear());
  const used = transfers.filter(
    (t) =>
      t.yearKey === yearKey &&
      t.requestType === 'SELF_SERVICE' &&
      t.status !== 'REJECTED'
  ).length;
  const remaining = Math.max(0, MAX_SELF_SERVICE_HWID_RESETS_PER_YEAR - used);
  return {
    yearKey,
    used,
    limit: MAX_SELF_SERVICE_HWID_RESETS_PER_YEAR,
    remaining,
    requiresAdminApproval: remaining <= 0,
  };
}

export function formatInrAmount(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatReceiptDate(isoOrMs: string | number): string {
  const dt = new Date(isoOrMs);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export async function fetchUserPortalProfile(uid: string): Promise<Partial<UserProfile> | null> {
  if (!uid || isFirestoreQuotaPaused()) return null;
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as Partial<UserProfile>;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return null;
    }
    throw handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserPortalProfile(
  uid: string,
  params: {
    name: string;
    email: string;
    role: UserRole;
    companyId?: string;
    pin?: string;
    businessName?: string;
    phone?: string;
    address?: string;
    gstin?: string;
  }
): Promise<UserProfile> {
  if (isFirestoreQuotaPaused()) {
    throw new Error('Cloud database daily quota paused. Please try again later.');
  }
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const payload: Record<string, any> = {
    id: uid,
    name: params.name.trim().slice(0, 120) || 'Customer',
    email: params.email.trim().slice(0, 200),
    role: params.role || 'ADMIN',
    companyId: (params.companyId || `cmp_${uid}`).slice(0, 140),
    pin: String(params.pin || '').slice(0, 10),
    businessName: (params.businessName || '').trim().slice(0, 160),
    phone: (params.phone || '').trim().slice(0, 30),
    address: (params.address || '').trim().slice(0, 400),
    gstin: (params.gstin || '').trim().toUpperCase().slice(0, 20),
    updatedAtMs: now,
    updatedAtIso: nowIso,
  };

  const path = `users/${uid}`;
  try {
    const existing = await getDoc(doc(db, 'users', uid));
    if (existing.exists()) {
      const existingData = existing.data() || {};
      const safeRole = (existingData.role as UserRole) || payload.role;
      const updatePayload = {
        ...payload,
        role: safeRole,
        companyId: existingData.companyId || payload.companyId,
      };
      await updateDoc(doc(db, 'users', uid), updatePayload);
      return updatePayload as UserProfile;
    } else {
      await setDoc(doc(db, 'users', uid), payload);
      return payload as UserProfile;
    }
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
    }
    throw handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export const PORTAL_SUPER_ADMIN_EMAIL = 'shailendrabanwar@gmail.com';
const LOCAL_TRIAL_EXTENSIONS_STORAGE_KEY = 'hv_admin_customer_trial_extensions_v1';

export interface OwnedPortalLicenseItem extends PortalLicenseItem {
  ownerUid?: string;
  ownerEmail?: string;
  isDemoOrPlaceholder?: boolean;
  isPaidCommercial?: boolean;
  trialDaysTotal?: number;
}

export function isSuperAdminPortalEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === PORTAL_SUPER_ADMIN_EMAIL;
}

export function isDemoCatalogOrPlaceholderLicense(item: {
  id?: string | null;
  licenseSerial?: string | null;
  registeredOwner?: string | null;
  clientName?: string | null;
  plan?: string | null;
  planTier?: string | null;
  isDemo?: boolean;
  isCatalog?: boolean;
  isPlaceholder?: boolean;
  isSample?: boolean;
  isDemoCompany?: boolean;
}): boolean {
  if (
    item.isDemo ||
    item.isCatalog ||
    item.isPlaceholder ||
    item.isSample ||
    item.isDemoCompany
  ) {
    return true;
  }
  const idText = `${item.id || ''} ${item.licenseSerial || ''}`.trim();
  if (/\b(demo|catalog|placeholder|sample|sandbox|template)\b/i.test(idText)) {
    return true;
  }
  if (/^(demo|catalog|placeholder|sample|sandbox)_/i.test(String(item.id || '').trim())) {
    return true;
  }
  if (/^(demo|catalog|placeholder|sample|sandbox)_/i.test(String(item.licenseSerial || '').trim())) {
    return true;
  }
  const ownerRaw = `${item.registeredOwner || ''} ${item.clientName || ''}`.trim();
  if (!ownerRaw) return false;
  if (ownerRaw.toLowerCase() === LEGACY_PLACEHOLDER_COMPANY_NAME.toLowerCase()) {
    return true;
  }
  if (
    ownerRaw.toLowerCase().includes('[demo]') ||
    /\b(demo|catalog|placeholder|sample|sandbox)\b/i.test(ownerRaw)
  ) {
    return true;
  }
  return false;
}

export function isTrialLicenseRecord(item: {
  id?: string | null;
  licenseSerial?: string | null;
  validity?: string | null;
  licenseValidity?: string | null;
  licenseType?: string | null;
  plan?: string | null;
  status?: string | null;
}): boolean {
  const validity = String(item.validity || item.licenseValidity || '').trim().toUpperCase();
  const plan = String(item.licenseType || item.plan || '').trim().toUpperCase();
  const status = String(item.status || '').trim().toUpperCase();
  const id = String(item.id || '').trim();
  const serial = String(item.licenseSerial || '').trim();
  return (
    validity === 'TRIAL' ||
    plan === 'TRIAL' ||
    status === 'TRIAL' ||
    id === 'trial_active' ||
    serial === 'TRIAL-EVALUATION' ||
    id.startsWith('lic_trial') ||
    serial.startsWith('lic_trial')
  );
}

export function filterOwnedPortalLicenses<T extends OwnedPortalLicenseItem>(
  items: T[],
  currentUser: { uid?: string | null; email?: string | null }
): T[] {
  const uid = String(currentUser.uid || '').trim();
  const email = String(currentUser.email || '').trim().toLowerCase();
  const isAdmin = isSuperAdminPortalEmail(email);

  return items.filter((item) => {
    const itemUid = String(item.ownerUid || '').trim();
    const itemEmail = String(item.ownerEmail || '').trim().toLowerCase();
    const ownerMatches = Boolean(
      (uid && itemUid && itemUid === uid) ||
        (email && itemEmail && itemEmail === email)
    );
    if (!ownerMatches) return false;

    if (!isAdmin && (item.isDemoOrPlaceholder || isDemoCatalogOrPlaceholderLicense(item))) {
      return false;
    }

    return true;
  });
}

function readMatchingLocalTrialExtension(
  uid: string,
  email: string
): {
  uid: string;
  ownerEmail?: string;
  ownerName?: string;
  trialEndsAtMs?: number;
  expiresAtMs?: number;
  extendedAtIso?: string;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_TRIAL_EXTENSIONS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const entries = Object.values(parsed) as Array<Record<string, any>>;
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const entryUid = String(entry.uid || '').trim();
      const entryEmail = String(entry.ownerEmail || '').trim().toLowerCase();
      if ((uid && entryUid === uid) || (email && entryEmail && entryEmail === email)) {
        return {
          uid: entryUid,
          ownerEmail: entryEmail || undefined,
          ownerName: typeof entry.ownerName === 'string' ? entry.ownerName : undefined,
          trialEndsAtMs: Number(entry.trialEndsAtMs) || undefined,
          expiresAtMs: Number(entry.expiresAtMs) || undefined,
          extendedAtIso: typeof entry.extendedAtIso === 'string' ? entry.extendedAtIso : undefined,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function resolveTrialDaysCount(startMs: number, expiresAtMs: number, fallbackDays = 7): number {
  if (Number.isFinite(startMs) && Number.isFinite(expiresAtMs) && expiresAtMs > startMs) {
    const diffDays = Math.round((expiresAtMs - startMs) / 86400000);
    if (diffDays >= 25) return 30;
    if (diffDays >= 10) return 15;
    if (diffDays >= 1) return Math.max(diffDays, fallbackDays);
  }
  if (fallbackDays >= 25) return 30;
  if (fallbackDays >= 10) return 15;
  return fallbackDays > 0 ? fallbackDays : 7;
}

export async function fetchUserPortalLicenses(
  uid: string,
  activeLocalLicense?: LicenseInfo | null,
  trialStatus?: TrialStatus,
  options?: {
    ownerEmail?: string | null;
    isSuperAdmin?: boolean;
    customerName?: string | null;
    businessName?: string | null;
    userProfile?: (Partial<UserProfile> & Record<string, any>) | null;
  }
): Promise<OwnedPortalLicenseItem[]> {
  const results: OwnedPortalLicenseItem[] = [];
  const seenKeys = new Set<string>();
  const liveHwid = getOrGenerateMachineId().trim().toUpperCase();
  const currentUid = (uid || auth.currentUser?.uid || '').trim();
  const currentEmail = (options?.ownerEmail || auth.currentUser?.email || '').trim().toLowerCase();
  const isAdminUser = isSuperAdminPortalEmail(currentEmail);

  const fallbackOwnerLabel =
    normalizePortalEntityName(options?.businessName) ||
    normalizePortalEntityName(options?.customerName) ||
    currentEmail ||
    (isAdminUser ? OFFICIAL_RECEIPT_ISSUER.issuerName : 'Customer');

  let cloudTrialCandidate: {
    issuedAtMs: number;
    expiresAtMs: number;
    hwid: string;
    registeredOwner: string;
    trialStartDate: string;
  } | null = null;

  const captureTrialCandidate = (candidate: {
    issuedAtMs: number;
    expiresAtMs: number;
    hwid: string;
    registeredOwner: string;
    trialStartDate: string;
  }) => {
    if (!Number.isFinite(candidate.expiresAtMs) || candidate.expiresAtMs <= 0) return;
    if (!cloudTrialCandidate || candidate.expiresAtMs > cloudTrialCandidate.expiresAtMs) {
      cloudTrialCandidate = candidate;
    }
  };

  const canQueryCloudLicenses = Boolean(
    auth.currentUser &&
      (auth.currentUser.emailVerified ||
        Boolean(auth.currentUser.phoneNumber) ||
        auth.currentUser.providerData?.some((p) => p.providerId === 'phone'))
  );

  if (currentUid && !isFirestoreQuotaPaused() && canQueryCloudLicenses) {
    try {
      const mergedDocs = new Map<string, Record<string, any>>();
      const uidSnap = await getDocs(
        query(collection(db, 'licenses'), where('ownerUid', '==', currentUid))
      );
      uidSnap.docs.forEach((docSnap) => mergedDocs.set(docSnap.id, docSnap.data() || {}));

      if (currentEmail && (auth.currentUser?.emailVerified || isAdminUser)) {
        try {
          const emailSnap = await getDocs(
            query(collection(db, 'licenses'), where('ownerEmail', '==', currentEmail))
          );
          emailSnap.docs.forEach((docSnap) => {
            if (!mergedDocs.has(docSnap.id)) {
              mergedDocs.set(docSnap.id, docSnap.data() || {});
            }
          });
        } catch {
          // secondary ownerEmail query optional
        }
      }

      for (const [docId, rec] of mergedDocs.entries()) {
        const docOwnerUid = String(rec.ownerUid || '').trim();
        const docOwnerEmail = String(rec.ownerEmail || '').trim().toLowerCase();
        const matchesOwner = Boolean(
          (currentUid && docOwnerUid && docOwnerUid === currentUid) ||
            (currentEmail && docOwnerEmail && docOwnerEmail === currentEmail)
        );
        if (!matchesOwner) continue;

        const cert = String(
          rec.licenseKey ||
            rec.certificate ||
            rec.key ||
            rec.signedCertificate ||
            rec.ed25519Certificate ||
            rec.license?.licenseKey ||
            ''
        ).trim();
        if (!cert.startsWith('HV-LIC-V3.')) continue;

        const parsed = parseAndVerifySignedLicense(cert, liveHwid, Date.now(), {
          skipMachineCheck: true,
          skipExpiryCheck: true,
        });
        if (!parsed.isValid || !parsed.payload) continue;

        const p = parsed.payload;
        const serial = p.licenseId || docId;
        const isDemoItem = isDemoCatalogOrPlaceholderLicense({
          id: docId,
          licenseSerial: serial,
          registeredOwner: String(rec.registeredOwner || ''),
          clientName: p.clientName,
          plan: p.plan,
          planTier: String(rec.planTier || ''),
          isDemo: Boolean(rec.isDemo),
          isCatalog: Boolean(rec.isCatalog),
          isPlaceholder: Boolean(rec.isPlaceholder),
          isSample: Boolean(rec.isSample),
        });
        if (!isAdminUser && isDemoItem) continue;

        const edition = resolveEditionFromPayload(p);
        const validity = resolveValidityFromPayload(p);
        const hwid = (p.hwid && p.hwid !== 'ANY_HARDWARE_ID' ? p.hwid : liveHwid)
          .trim()
          .toUpperCase();
        const isRevoked = String(rec.status || '').toUpperCase() === 'REVOKED';
        const isExpired = p.expiresAtMs <= Date.now();

        if (
          isTrialLicenseRecord({
            id: docId,
            licenseSerial: serial,
            validity,
            licenseValidity: String(rec.licenseValidity || ''),
            licenseType: String(rec.licenseType || ''),
            plan: p.plan,
          })
        ) {
          if (!isRevoked) {
            captureTrialCandidate({
              issuedAtMs: p.issuedAtMs || Number(rec.issuedAtMs || Date.now()),
              expiresAtMs: p.expiresAtMs || Number(rec.expiresAtMs || 0),
              hwid,
              registeredOwner:
                normalizePortalEntityName(
                  p.clientName || String(rec.registeredOwner || rec.clientName || '')
                ) || fallbackOwnerLabel,
              trialStartDate:
                String(rec.trialStartDate || '') ||
                new Date(p.issuedAtMs || Date.now()).toISOString(),
            });
          }
          continue;
        }

        seenKeys.add(cert);
        seenKeys.add(serial);

        const daysRemaining =
          validity === 'LIFETIME'
            ? 9999
            : Math.max(0, Math.ceil((p.expiresAtMs - Date.now()) / 86400000));

        results.push({
          id: docId,
          licenseSerial: serial,
          certificate: !isRevoked ? cert : '',
          activationCode: !isRevoked ? deriveActivationCode(cert, hwid) : undefined,
          registeredOwner:
            normalizePortalEntityName(
              p.clientName || String(rec.registeredOwner || rec.clientName || '')
            ) || fallbackOwnerLabel,
          edition,
          validity,
          editionBadge: formatLicenseEditionBadge(edition, validity, false),
          hwid,
          activatedDate: new Date(p.issuedAtMs || Date.now()).toISOString().split('T')[0],
          expiryDate:
            validity === 'LIFETIME'
              ? 'Never Expires'
              : new Date(p.expiresAtMs).toISOString().split('T')[0],
          status: isRevoked ? 'REVOKED' : isExpired ? 'EXPIRED' : 'ACTIVE',
          isLicensed: !isRevoked && !isExpired,
          isPaidCommercial: !isRevoked,
          isDemoOrPlaceholder: isDemoItem,
          ownerUid: docOwnerUid || currentUid,
          ownerEmail: docOwnerEmail || currentEmail,
          daysRemaining,
          maxSeats: p.maxSeats || LICENSE_EDITION_METADATA[edition].maxSeats,
          source: 'CLOUD',
        });
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        void pauseFirestoreForQuota();
      } else {
        console.warn('Customer Portal cloud license fetch error:', err);
      }
    }
  }

  // Merge active local commercial license ONLY if owned by currentUser and NOT a trial or demo/placeholder
  if (activeLocalLicense?.isLicensed && activeLocalLicense.licenseKey) {
    const cert = activeLocalLicense.licenseKey.trim();
    const parsed = parseAndVerifySignedLicense(cert, liveHwid, Date.now(), {
      skipMachineCheck: true,
      skipExpiryCheck: true,
    });
    const serial = parsed.payload?.licenseId || activeLocalLicense.licenseSerial || 'local_active';
    const localOwnerUid = String((activeLocalLicense as any).ownerUid || '').trim();
    const localOwnerEmail = String((activeLocalLicense as any).ownerEmail || '').trim().toLowerCase();
    const isDemoLocal = isDemoCatalogOrPlaceholderLicense({
      id: serial,
      licenseSerial: serial,
      registeredOwner: activeLocalLicense.registeredOwner,
      clientName: parsed.payload?.clientName,
      plan: parsed.payload?.plan,
      planTier: activeLocalLicense.planTier,
    });
    const isLocalTrial = isTrialLicenseRecord({
      id: serial,
      licenseSerial: serial,
      validity: parsed.payload ? resolveValidityFromPayload(parsed.payload) : activeLocalLicense.licenseValidity,
      licenseValidity: activeLocalLicense.licenseValidity,
      licenseType: activeLocalLicense.licenseType,
      plan: parsed.payload?.plan,
    });

    const localOwnerMatches = isAdminUser
      ? (!localOwnerUid || localOwnerUid === currentUid) &&
        (!localOwnerEmail || localOwnerEmail === currentEmail)
      : Boolean(
          (currentUid && localOwnerUid && localOwnerUid === currentUid) ||
            (currentEmail && localOwnerEmail && localOwnerEmail === currentEmail)
        );

    if (isLocalTrial && parsed.payload) {
      const p = parsed.payload;
      const hwid = (p.hwid && p.hwid !== 'ANY_HARDWARE_ID' ? p.hwid : activeLocalLicense.machineId || liveHwid)
        .trim()
        .toUpperCase();
      captureTrialCandidate({
        issuedAtMs: p.issuedAtMs || Date.now(),
        expiresAtMs: p.expiresAtMs || Date.parse(activeLocalLicense.expiresAtIso || '') || 0,
        hwid,
        registeredOwner:
          normalizePortalEntityName(p.clientName || activeLocalLicense.registeredOwner) ||
          fallbackOwnerLabel,
        trialStartDate:
          activeLocalLicense.trialStartDate || new Date(p.issuedAtMs || Date.now()).toISOString(),
      });
    } else if (
      !seenKeys.has(cert) &&
      !seenKeys.has(serial) &&
      parsed.isValid &&
      parsed.payload &&
      localOwnerMatches &&
      (isAdminUser || !isDemoLocal)
    ) {
      const edition: LicenseEdition = resolveEditionFromPayload(parsed.payload);
      const validity: LicenseValidity = resolveValidityFromPayload(parsed.payload);
      const hwid = (
        parsed.payload.hwid && parsed.payload.hwid !== 'ANY_HARDWARE_ID'
          ? parsed.payload.hwid
          : activeLocalLicense.machineId || liveHwid
      )
        .trim()
        .toUpperCase();
      const expiresAtMs =
        parsed.payload.expiresAtMs ||
        Date.parse(activeLocalLicense.expiresAtIso || '') ||
        Date.UTC(2099, 11, 31);
      const isExpired = expiresAtMs <= Date.now();
      const daysRemaining =
        validity === 'LIFETIME'
          ? 9999
          : Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 86400000));

      results.unshift({
        id: serial,
        licenseSerial: serial,
        certificate: cert,
        activationCode: deriveActivationCode(cert, hwid),
        registeredOwner:
          normalizePortalEntityName(parsed.payload.clientName || activeLocalLicense.registeredOwner) ||
          fallbackOwnerLabel,
        edition,
        validity,
        editionBadge: formatLicenseEditionBadge(edition, validity, false),
        hwid,
        activatedDate:
          activeLocalLicense.activatedDate ||
          new Date(parsed.payload.issuedAtMs || Date.now()).toISOString().split('T')[0],
        expiryDate:
          validity === 'LIFETIME'
            ? 'Never Expires'
            : new Date(expiresAtMs).toISOString().split('T')[0],
        status: isExpired ? 'EXPIRED' : 'ACTIVE',
        isLicensed: !isExpired,
        isPaidCommercial: true,
        isDemoOrPlaceholder: isDemoLocal,
        ownerUid: localOwnerUid || currentUid,
        ownerEmail: localOwnerEmail || currentEmail,
        daysRemaining,
        maxSeats:
          parsed.payload.maxSeats ||
          activeLocalLicense.maxSeats ||
          LICENSE_EDITION_METADATA[edition].maxSeats,
        source: 'LOCAL',
      });
    }
  }

  const ownedPaidResults = filterOwnedPortalLicenses(results, {
    uid: currentUid,
    email: currentEmail,
  });

  // If zero issued paid licenses, surface a single clean Active Trial Card using authoritative trial expiry
  if (ownedPaidResults.length === 0) {
    const profileObj = options?.userProfile;
    const profileExpiresMs =
      Number(profileObj?.trialEndsAtMs || profileObj?.expiresAtMs || 0) ||
      Date.parse(String(profileObj?.trialEndsAt || profileObj?.expiresAt || '')) ||
      0;
    const localExt = readMatchingLocalTrialExtension(currentUid, currentEmail);
    const localExtExpiresMs = Number(localExt?.trialEndsAtMs || localExt?.expiresAtMs || 0) || 0;
    const statusExpiresMs =
      trialStatus?.expiresAt instanceof Date ? trialStatus.expiresAt.getTime() : 0;

    const startIso =
      cloudTrialCandidate?.trialStartDate ||
      activeLocalLicense?.trialStartDate ||
      (trialStatus?.trialStartDate instanceof Date
        ? trialStatus.trialStartDate.toISOString()
        : new Date().toISOString());
    const startMs = Date.parse(startIso) || Date.now();

    const candidateExpiries = [
      cloudTrialCandidate?.expiresAtMs || 0,
      profileExpiresMs,
      localExtExpiresMs,
      statusExpiresMs,
    ].filter((ms) => Number.isFinite(ms) && ms > 0);

    const bestExpiresAtMs =
      candidateExpiries.length > 0
        ? Math.max(...candidateExpiries)
        : startMs + (trialStatus?.maxTrialDays || 7) * 86400000;

    const isExtendedFromExtension =
      (cloudTrialCandidate?.expiresAtMs || 0) === bestExpiresAtMs ||
      profileExpiresMs === bestExpiresAtMs ||
      localExtExpiresMs === bestExpiresAtMs;
    const extensionAnchorMs = cloudTrialCandidate?.issuedAtMs
      ? cloudTrialCandidate.issuedAtMs
      : localExt?.extendedAtIso && localExtExpiresMs === bestExpiresAtMs
        ? Date.parse(localExt.extendedAtIso) || startMs
        : startMs;

    const trialDaysTotal = resolveTrialDaysCount(
      isExtendedFromExtension ? extensionAnchorMs : startMs,
      bestExpiresAtMs,
      Math.max(
        trialStatus?.maxTrialDays || 7,
        trialStatus?.daysRemaining || 0
      )
    );
    const daysRemaining = Math.max(0, Math.ceil((bestExpiresAtMs - Date.now()) / 86400000));
    const isExpired = bestExpiresAtMs <= Date.now();
    const cleanExpiryDate = formatReceiptDate(bestExpiresAtMs);

    ownedPaidResults.push({
      id: 'trial_active',
      licenseSerial: 'TRIAL-EVALUATION',
      certificate: '',
      activationCode: undefined,
      registeredOwner:
        cloudTrialCandidate?.registeredOwner ||
        normalizePortalEntityName(localExt?.ownerName) ||
        fallbackOwnerLabel,
      edition: 'BUSINESS',
      validity: 'TRIAL',
      trialDaysTotal,
      editionBadge: `${trialDaysTotal}-Day Free Trial — ${isExpired ? 'Expired' : 'Active'}`,
      hwid: cloudTrialCandidate?.hwid || trialStatus?.boundMachineId || liveHwid,
      activatedDate: startIso.split('T')[0],
      expiryDate:
        cleanExpiryDate && cleanExpiryDate !== '—'
          ? cleanExpiryDate
          : isExpired
            ? 'Expired'
            : `${daysRemaining} day(s) left`,
      status: isExpired ? 'EXPIRED' : 'TRIAL',
      isLicensed: false,
      isPaidCommercial: false,
      isDemoOrPlaceholder: false,
      ownerUid: currentUid,
      ownerEmail: currentEmail,
      daysRemaining,
      maxSeats: 1,
      source: 'TRIAL',
    });
  }

  return ownedPaidResults;
}

export async function fetchUserDeviceTransferRequests(uid: string): Promise<DeviceTransferRequest[]> {
  if (!uid || isFirestoreQuotaPaused()) return [];
  const path = 'deviceTransferRequests';
  try {
    const q = query(collection(db, path), where('ownerUid', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DeviceTransferRequest)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return [];
    }
    throw handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitDeviceTransferRequest(params: {
  ownerUid: string;
  ownerEmail: string;
  ownerName?: string;
  licenseId: string;
  edition?: LicenseEdition;
  validity?: LicenseValidity;
  oldHwid: string;
  newHwid: string;
  reason: string;
  existingTransfers: DeviceTransferRequest[];
}): Promise<DeviceTransferRequest> {
  if (isFirestoreQuotaPaused()) {
    throw new Error('Cloud database daily quota paused. Please try again later.');
  }
  const cleanReason = params.reason.trim();
  if (cleanReason.length < 3) {
    throw new Error('Please enter a brief reason (at least 3 characters) for resetting or transferring HWID.');
  }

  const nowDate = new Date();
  const quota = computeSelfServiceTransferQuota(params.existingTransfers, nowDate);
  const requestType: DeviceTransferRequest['requestType'] = quota.requiresAdminApproval
    ? 'ADMIN_APPROVAL'
    : 'SELF_SERVICE';
  const status: DeviceTransferRequest['status'] =
    requestType === 'SELF_SERVICE' ? 'COMPLETED_SELF_SERVICE' : 'PENDING_ADMIN';

  const now = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const id = generatePortalRecordId('hwid');

  const record: DeviceTransferRequest = {
    id,
    ownerUid: params.ownerUid,
    ownerEmail: params.ownerEmail.trim().slice(0, 200),
    ownerName: (params.ownerName || '').trim().slice(0, 120) || 'Customer',
    licenseId: (params.licenseId || 'TRIAL-EVALUATION').trim().slice(0, 128),
    edition: params.edition || 'BUSINESS',
    validity: params.validity || 'LIFETIME',
    oldHwid: (params.oldHwid || 'UNKNOWN').trim().toUpperCase().slice(0, 128),
    newHwid: (params.newHwid.trim() || 'PENDING_NEW_PC').toUpperCase().slice(0, 128),
    reason: cleanReason.slice(0, 500),
    requestType,
    status,
    yearKey: quota.yearKey,
    createdAtMs: now,
    createdAtIso: nowIso,
    updatedAtMs: now,
    updatedAtIso: nowIso,
  };

  const path = `deviceTransferRequests/${id}`;
  try {
    await setDoc(doc(db, 'deviceTransferRequests', id), record);
    return record;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
    }
    throw handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchUserOrders(uid: string): Promise<PortalOrder[]> {
  if (!uid || isFirestoreQuotaPaused()) return [];
  const path = 'orders';
  try {
    const q = query(collection(db, path), where('ownerUid', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PortalOrder)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return [];
    }
    throw handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function buildMergedOrdersList(
  cloudOrders: PortalOrder[],
  licenses: OwnedPortalLicenseItem[],
  profile: {
    ownerUid: string;
    ownerEmail: string;
    customerName?: string;
    businessName?: string;
    phone?: string;
    address?: string;
    customerGstin?: string;
  }
): PortalOrder[] {
  const merged = [...cloudOrders];
  const coveredLicenseIds = new Set(
    cloudOrders.map((o) => o.licenseId).filter((v): v is string => Boolean(v))
  );

  for (const lic of licenses) {
    if (!lic.isLicensed || lic.validity === 'TRIAL' || lic.isPaidCommercial === false) continue;
    if (coveredLicenseIds.has(lic.licenseSerial) || coveredLicenseIds.has(lic.id)) continue;

    const createdMs = Date.parse(lic.activatedDate) || Date.now();
    const createdIso = new Date(createdMs).toISOString();
    const amountInr = getPlanPriceInr(lic.edition, lic.validity);
    const shortSerial = lic.licenseSerial.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || '001';

    merged.push({
      id: `lic_rec_${sanitizeFirestoreId(lic.licenseSerial, 'ord')}`,
      ownerUid: profile.ownerUid,
      ownerEmail: profile.ownerEmail,
      customerName:
        normalizePortalEntityName(profile.customerName || lic.registeredOwner) ||
        OFFICIAL_RECEIPT_ISSUER.issuerName,
      businessName:
        normalizePortalEntityName(profile.businessName || lic.registeredOwner) ||
        OFFICIAL_RECEIPT_ISSUER.issuerName,
      phone: profile.phone || OFFICIAL_RECEIPT_ISSUER.phone,
      address: profile.address || OFFICIAL_RECEIPT_ISSUER.address,
      customerGstin: profile.customerGstin || '',
      edition: lic.edition,
      validity: lic.validity,
      amountInr,
      paymentMethod: 'DIRECT_INVOICE',
      paymentReference: `LIC-${shortSerial}`,
      receiptNumber: `HV-RCPT-${new Date(createdMs).getUTCFullYear()}-${shortSerial}`,
      status: 'PAID',
      licenseId: lic.licenseSerial,
      isSynthesizedFromLicense: true,
      createdAtMs: createdMs,
      createdAtIso: createdIso,
      updatedAtMs: createdMs,
      updatedAtIso: createdIso,
    });
  }

  return merged.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export async function createUpgradeOrderRequest(params: {
  ownerUid: string;
  ownerEmail: string;
  customerName?: string;
  businessName?: string;
  phone?: string;
  address?: string;
  customerGstin?: string;
  edition: LicenseEdition;
  validity: LicenseValidity;
  paymentMethod: PortalOrder['paymentMethod'];
  paymentReference?: string;
}): Promise<PortalOrder> {
  if (isFirestoreQuotaPaused()) {
    throw new Error('Cloud database daily quota paused. Please try again later.');
  }
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const id = generatePortalRecordId('ord');
  const receiptSuffix = String(now).slice(-6);
  const amountInr = getPlanPriceInr(params.edition, params.validity);

  const order: PortalOrder = {
    id,
    ownerUid: params.ownerUid,
    ownerEmail: params.ownerEmail.trim().slice(0, 200),
    customerName: (params.customerName || '').trim().slice(0, 120) || 'Customer',
    businessName: (params.businessName || '').trim().slice(0, 160),
    phone: (params.phone || '').trim().slice(0, 30),
    address: (params.address || '').trim().slice(0, 400),
    customerGstin: (params.customerGstin || '').trim().toUpperCase().slice(0, 20),
    edition: params.edition,
    validity: params.validity,
    amountInr,
    paymentMethod: params.paymentMethod,
    paymentReference: (params.paymentReference || '').trim().slice(0, 120),
    receiptNumber: `HV-RCPT-${new Date(now).getUTCFullYear()}-${receiptSuffix}`,
    status: 'PENDING_VERIFICATION',
    createdAtMs: now,
    createdAtIso: nowIso,
    updatedAtMs: now,
    updatedAtIso: nowIso,
  };

  const path = `orders/${id}`;
  try {
    await setDoc(doc(db, 'orders', id), order);
    return order;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
    }
    throw handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchUserSupportTickets(uid: string): Promise<SupportTicket[]> {
  if (!uid || isFirestoreQuotaPaused()) return [];
  const path = 'supportTickets';
  try {
    const q = query(collection(db, path), where('ownerUid', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SupportTicket)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return [];
    }
    throw handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSupportTicket(params: {
  ownerUid: string;
  ownerEmail: string;
  ownerName?: string;
  phone?: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  subject: string;
  description: string;
}): Promise<SupportTicket> {
  if (isFirestoreQuotaPaused()) {
    throw new Error('Cloud database daily quota paused. Please try again later.');
  }
  const cleanSubject = params.subject.trim();
  const cleanDesc = params.description.trim();
  if (cleanSubject.length < 3) {
    throw new Error('Subject must be at least 3 characters long.');
  }
  if (cleanDesc.length < 5) {
    throw new Error('Description must be at least 5 characters long.');
  }

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const id = generatePortalRecordId('tkt');

  const ticket: SupportTicket = {
    id,
    ownerUid: params.ownerUid,
    ownerEmail: params.ownerEmail.trim().slice(0, 200),
    ownerName: (params.ownerName || '').trim().slice(0, 120) || 'Customer',
    phone: (params.phone || '').trim().slice(0, 30),
    category: params.category,
    priority: params.priority,
    subject: cleanSubject.slice(0, 180),
    description: cleanDesc.slice(0, 2000),
    status: 'OPEN',
    createdAtMs: now,
    createdAtIso: nowIso,
    updatedAtMs: now,
    updatedAtIso: nowIso,
  };

  const path = `supportTickets/${id}`;
  try {
    await setDoc(doc(db, 'supportTickets', id), ticket);
    return ticket;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
    }
    throw handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function resolveOwnSupportTicket(ticketId: string): Promise<void> {
  if (isFirestoreQuotaPaused()) return;
  const now = Date.now();
  const path = `supportTickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'supportTickets', ticketId), {
      status: 'RESOLVED',
      updatedAtMs: now,
      updatedAtIso: new Date(now).toISOString(),
    });
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return;
    }
    throw handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Super Admin Portal Management Helpers (only guarded by Super Admin UI & Rules)
// ---------------------------------------------------------------------------

export async function listAllDeviceTransferRequestsForAdmin(): Promise<DeviceTransferRequest[]> {
  if (isFirestoreQuotaPaused()) return [];
  const path = 'deviceTransferRequests';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs
      .map((d) => d.data() as DeviceTransferRequest)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return [];
    }
    throw handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function reviewDeviceTransferRequestAsAdmin(
  requestId: string,
  status: 'APPROVED' | 'REJECTED',
  adminNote: string,
  replacementCertificate?: string,
  replacementActivationCode?: string
): Promise<void> {
  if (isFirestoreQuotaPaused()) return;
  const now = Date.now();
  const path = `deviceTransferRequests/${requestId}`;
  const updateBody: Record<string, any> = {
    status,
    adminNote: adminNote.trim().slice(0, 400),
    updatedAtMs: now,
    updatedAtIso: new Date(now).toISOString(),
  };
  if (replacementCertificate && replacementCertificate.trim()) {
    updateBody.replacementCertificate = replacementCertificate.trim().slice(0, 4096);
  }
  if (replacementActivationCode && replacementActivationCode.trim()) {
    updateBody.replacementActivationCode = replacementActivationCode.trim().slice(0, 40);
  }
  try {
    await updateDoc(doc(db, 'deviceTransferRequests', requestId), updateBody);
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return;
    }
    throw handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listAllOrdersForAdmin(): Promise<PortalOrder[]> {
  if (isFirestoreQuotaPaused()) return [];
  const path = 'orders';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs
      .map((d) => d.data() as PortalOrder)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return [];
    }
    throw handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateOrderStatusAsAdmin(
  orderId: string,
  status: PortalOrder['status'],
  paymentReference?: string,
  licenseId?: string
): Promise<void> {
  if (isFirestoreQuotaPaused()) return;
  const now = Date.now();
  const path = `orders/${orderId}`;
  const payload: Record<string, any> = {
    status,
    updatedAtMs: now,
    updatedAtIso: new Date(now).toISOString(),
  };
  if (paymentReference !== undefined) {
    payload.paymentReference = paymentReference.trim().slice(0, 120);
  }
  if (licenseId !== undefined) {
    payload.licenseId = licenseId.trim().slice(0, 128);
  }
  try {
    await updateDoc(doc(db, 'orders', orderId), payload);
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return;
    }
    throw handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listAllSupportTicketsForAdmin(): Promise<SupportTicket[]> {
  if (isFirestoreQuotaPaused()) return [];
  const path = 'supportTickets';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs
      .map((d) => d.data() as SupportTicket)
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return [];
    }
    throw handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function replySupportTicketAsAdmin(
  ticketId: string,
  status: SupportTicket['status'],
  adminReply: string
): Promise<void> {
  if (isFirestoreQuotaPaused()) return;
  const now = Date.now();
  const path = `supportTickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'supportTickets', ticketId), {
      status,
      adminReply: adminReply.trim().slice(0, 1500),
      updatedAtMs: now,
      updatedAtIso: new Date(now).toISOString(),
    });
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
      return;
    }
    throw handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Official Payment & License Receipt PDF Generator (jsPDF)
// ---------------------------------------------------------------------------

export function computeReceiptTaxSummary(
  amountInr: number,
  issuerGstin?: string
): {
  hasIssuerGstin: boolean;
  issuerGstin: string;
  baseAmountInr: number;
  gstAmountInr: number;
  totalAmountInr: number;
} {
  const cleanGstin = (issuerGstin || '').trim().toUpperCase();
  if (!cleanGstin) {
    return {
      hasIssuerGstin: false,
      issuerGstin: '',
      baseAmountInr: amountInr,
      gstAmountInr: 0,
      totalAmountInr: amountInr,
    };
  }
  const base = Math.round((amountInr / 1.18) * 100) / 100;
  const gst = Math.round((amountInr - base) * 100) / 100;
  return {
    hasIssuerGstin: true,
    issuerGstin: cleanGstin,
    baseAmountInr: base,
    gstAmountInr: gst,
    totalAmountInr: amountInr,
  };
}

export function generateOrderReceiptPdf(order: PortalOrder, issuerGstin?: string): void {
  const docPdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = docPdf.internal.pageSize.getWidth();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  const editionLabel = PORTAL_PLAN_CATALOG[order.edition]?.title || order.edition;
  const validityLabel =
    order.validity === 'LIFETIME'
      ? 'Lifetime License (Perpetual)'
      : order.validity === 'ANNUAL'
        ? 'Annual License (1 Year)'
        : '7-Day Trial';
  const taxSummary = computeReceiptTaxSummary(order.amountInr, issuerGstin);

  // Header band
  docPdf.setFillColor(15, 23, 42);
  docPdf.rect(0, 0, pageWidth, 118, 'F');

  docPdf.setTextColor(255, 255, 255);
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(18);
  docPdf.text(OFFICIAL_RECEIPT_ISSUER.issuerName, margin, 42);

  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(9.5);
  docPdf.setTextColor(203, 213, 225);
  const addressLines = docPdf.splitTextToSize(OFFICIAL_RECEIPT_ISSUER.address, 330);
  docPdf.text(addressLines, margin, 58);
  docPdf.text(OFFICIAL_RECEIPT_ISSUER.contactLine, margin, 90);
  if (taxSummary.hasIssuerGstin) {
    docPdf.text(`Issuer GSTIN: ${taxSummary.issuerGstin}`, margin, 104);
  }

  // Document label right side
  docPdf.setTextColor(129, 140, 248);
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(11);
  docPdf.text(OFFICIAL_RECEIPT_ISSUER.documentTitle.toUpperCase(), pageWidth - margin, 42, {
    align: 'right',
  });
  docPdf.setTextColor(255, 255, 255);
  docPdf.setFontSize(10);
  docPdf.text(`Receipt No: ${order.receiptNumber}`, pageWidth - margin, 62, { align: 'right' });
  docPdf.setFont('helvetica', 'normal');
  docPdf.text(`Date: ${formatReceiptDate(order.createdAtMs)}`, pageWidth - margin, 78, {
    align: 'right',
  });
  docPdf.text(`Status: ${order.status}`, pageWidth - margin, 94, { align: 'right' });

  // Customer section
  let y = 148;
  docPdf.setTextColor(100, 116, 139);
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(9);
  docPdf.text('ISSUED TO / LICENSEE', margin, y);

  y += 16;
  docPdf.setTextColor(15, 23, 42);
  docPdf.setFontSize(12);
  docPdf.text(order.businessName || order.customerName || order.ownerEmail, margin, y);

  y += 15;
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(10);
  docPdf.setTextColor(51, 65, 85);
  if (order.customerName) {
    docPdf.text(`Contact Person: ${order.customerName}`, margin, y);
    y += 14;
  }
  docPdf.text(`Email: ${order.ownerEmail}`, margin, y);
  y += 14;
  if (order.phone) {
    docPdf.text(`Mobile: ${order.phone}`, margin, y);
    y += 14;
  }
  if (order.address) {
    const custAddr = docPdf.splitTextToSize(`Address: ${order.address}`, contentWidth);
    docPdf.text(custAddr, margin, y);
    y += custAddr.length * 13;
  }
  if (order.customerGstin) {
    docPdf.text(`Customer GSTIN: ${order.customerGstin}`, margin, y);
    y += 14;
  }

  // Table header
  y += 18;
  docPdf.setFillColor(241, 245, 249);
  docPdf.rect(margin, y, contentWidth, 26, 'F');
  docPdf.setDrawColor(203, 213, 225);
  docPdf.rect(margin, y, contentWidth, 26, 'S');
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(9.5);
  docPdf.setTextColor(30, 41, 59);
  docPdf.text('Description / Software Edition', margin + 10, y + 17);
  docPdf.text('Validity', margin + 285, y + 17);
  docPdf.text('Amount (INR)', pageWidth - margin - 10, y + 17, { align: 'right' });

  // Table row
  y += 26;
  docPdf.rect(margin, y, contentWidth, 44, 'S');
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(10.5);
  docPdf.setTextColor(15, 23, 42);
  docPdf.text(`HisabVeda ERP — ${editionLabel}`, margin + 10, y + 18);
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(9);
  docPdf.setTextColor(100, 116, 139);
  docPdf.text(
    `Payment Mode: ${order.paymentMethod}${order.paymentReference ? ` | Ref: ${order.paymentReference}` : ''}`,
    margin + 10,
    y + 33
  );
  docPdf.setTextColor(15, 23, 42);
  docPdf.setFontSize(9.5);
  docPdf.text(validityLabel, margin + 285, y + 24);
  docPdf.setFont('helvetica', 'bold');
  docPdf.text(`INR ${taxSummary.totalAmountInr.toLocaleString('en-IN')}.00`, pageWidth - margin - 10, y + 24, {
    align: 'right',
  });

  // Totals
  y += 64;
  if (taxSummary.hasIssuerGstin) {
    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(10);
    docPdf.setTextColor(51, 65, 85);
    docPdf.text('Taxable Value:', pageWidth - margin - 170, y);
    docPdf.text(`INR ${taxSummary.baseAmountInr.toFixed(2)}`, pageWidth - margin, y, { align: 'right' });
    y += 16;
    docPdf.text('IGST / CGST+SGST (18%):', pageWidth - margin - 170, y);
    docPdf.text(`INR ${taxSummary.gstAmountInr.toFixed(2)}`, pageWidth - margin, y, { align: 'right' });
    y += 20;
  }

  docPdf.setFillColor(238, 242, 255);
  docPdf.rect(pageWidth - margin - 230, y - 14, 230, 28, 'F');
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(11);
  docPdf.setTextColor(49, 46, 129);
  docPdf.text('Total Amount Paid:', pageWidth - margin - 220, y + 4);
  docPdf.text(`INR ${taxSummary.totalAmountInr.toLocaleString('en-IN')}.00`, pageWidth - margin - 8, y + 4, {
    align: 'right',
  });

  // Footer note
  y += 56;
  docPdf.setDrawColor(226, 232, 240);
  docPdf.line(margin, y, pageWidth - margin, y);
  y += 18;
  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(9);
  docPdf.setTextColor(100, 116, 139);
  docPdf.text(
    taxSummary.hasIssuerGstin
      ? 'This is a computer-generated Official Payment & License Receipt.'
      : 'This is a computer-generated Official Payment & License Receipt. No separate GST is charged on this non-GST receipt.',
    margin,
    y
  );
  y += 14;
  docPdf.text(
    `${OFFICIAL_RECEIPT_ISSUER.issuerName} · ${OFFICIAL_RECEIPT_ISSUER.contactLine}`,
    margin,
    y
  );

  docPdf.save(`${order.receiptNumber}.pdf`);
}

// ---------------------------------------------------------------------------
// Desktop Release Metadata & Fallback Notes
// ---------------------------------------------------------------------------

export interface DesktopReleaseNoteItem {
  version: string;
  tagName: string;
  publishedAt: string;
  title: string;
  exeUrl: string;
  exeName: string;
  exeSizeMb?: number;
  notes: string[];
}

const FALLBACK_RELEASES: DesktopReleaseNoteItem[] = [
  {
    version: APP_VERSION,
    tagName: `v${APP_VERSION}`,
    publishedAt: '2026-12-13',
    title: `HisabVeda v${APP_VERSION} — Industry Presets & Live Tax Engine`,
    exeUrl: WINDOWS_SETUP_ZIP_DOWNLOAD_URL,
    exeName: WINDOWS_SETUP_ZIP_NAME,
    notes: [
      'One-Click Business Type Presets (Medical, Mobile IMEI, Garments, Hotel & Restaurant, Jewellery, Wholesale, Housing Society & Coaching).',
      'Live Govt GST & TDS Circular Alerts with Cloud Tax Rules auto-update engine.',
      'Windows Setup ZIP package with hardware-locked commercial licensing and SHA-512 verification.',
    ],
  },
  {
    version: '2.4.20',
    tagName: 'v2.4.20',
    publishedAt: '2026-11-24',
    title: 'HisabVeda v2.4.20 — GST Filing & Multi-Godown Stability',
    exeUrl: WINDOWS_SETUP_ZIP_DOWNLOAD_URL,
    exeName: 'HisabVeda-ERP-Setup-2.4.20.exe',
    notes: [
      'Enhanced GSTR-1, GSTR-2B reconciliation & E-Way Bill JSON generator.',
      'Improved HisabVeda Intelligent OCR Engine freight & round-off ledger allocation.',
    ],
  },
];

export async function fetchDesktopReleasesList(): Promise<DesktopReleaseNoteItem[]> {
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_RELEASES_REPO}/releases?per_page=5`, {
      headers: { Accept: 'application/vnd.github.v3+json' },
    });
    if (!res.ok) {
      const latestRes = await fetch(GITHUB_RELEASES_API_URL, {
        headers: { Accept: 'application/vnd.github.v3+json' },
      });
      if (!latestRes.ok) return FALLBACK_RELEASES;
      const latest = await latestRes.json();
      return [mapReleasePayloadToItem(latest)];
    }
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) return FALLBACK_RELEASES;
    return list.map(mapReleasePayloadToItem);
  } catch {
    return FALLBACK_RELEASES;
  }
}

function mapReleasePayloadToItem(raw: any): DesktopReleaseNoteItem {
  const tag = String(raw?.tag_name || `v${APP_VERSION}`).trim();
  const version = tag.replace(/^v/i, '') || APP_VERSION;
  const assets = Array.isArray(raw?.assets) ? raw.assets : [];
  const exeAsset =
    assets.find(
      (a: any) =>
        typeof a?.name === 'string' &&
        a.name.toLowerCase().endsWith('.zip') &&
        a.name.toLowerCase().includes('windows-setup')
    ) ||
    assets.find(
      (a: any) =>
        typeof a?.name === 'string' &&
        !a.name.toLowerCase().includes('portable') &&
        a.name.toLowerCase().includes('setup') &&
        a.name.toLowerCase().endsWith('.exe')
    ) ||
    assets.find(
      (a: any) =>
        typeof a?.name === 'string' &&
        !a.name.toLowerCase().includes('portable') &&
        a.name.toLowerCase().endsWith('.exe')
    ) ||
    assets.find((a: any) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.exe'));

  const bodyLines = sanitizeReleaseNoteLines(String(raw?.body || '').split('\n')).slice(0, 5);
  const cleanTitle = sanitizeReleaseNotesText(String(raw?.name || `HisabVeda v${version}`)) || `HisabVeda v${version}`;

  return {
    version,
    tagName: tag.startsWith('v') ? tag : `v${tag}`,
    publishedAt: raw?.published_at ? String(raw.published_at).split('T')[0] : 'Latest',
    title: cleanTitle,
    exeUrl: exeAsset?.browser_download_url || WINDOWS_SETUP_ZIP_DOWNLOAD_URL,
    exeName: exeAsset?.name || WINDOWS_SETUP_ZIP_NAME,
    exeSizeMb: typeof exeAsset?.size === 'number' ? Math.round((exeAsset.size / (1024 * 1024)) * 10) / 10 : undefined,
    notes:
      bodyLines.length > 0
        ? bodyLines
        : ['Signed Windows installer with GST Billing, Inventory & HisabVeda Secure Cloud Sync support.'],
  };
}
