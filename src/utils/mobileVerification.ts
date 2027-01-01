import {
  ConfirmationResult,
  linkWithPhoneNumber,
  PhoneAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  updatePhoneNumber,
} from 'firebase/auth';
import { collection, doc, getDocs, limit, orderBy, query, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  firebaseConfigStatus,
  getFirebaseConfigErrorMessage,
  isFirestoreQuotaPaused,
} from '../lib/firebase';
import { resolveApiUrl } from './apiBase';
import { sendEmailJsLeadAlert } from './emailjsAlerts';
import { getHardwareBindingInfo, getOrGenerateMachineId, isDesktopAppRuntime } from './license';
import { sanitizeUserErrorMessage } from './errorSanitizer';

export type OtpProviderMode = 'MSG91' | 'FAST2SMS' | 'DEMO_OTP' | 'FIREBASE_PHONE_AUTH';

export interface VerifiedLeadRecord {
  id: string;
  fullName: string;
  businessName: string;
  name?: string;
  phone: string;
  mobile?: string;
  email?: string;
  businessType?: string;
  city?: string;
  countryCode: string;
  deviceType: 'Mobile' | 'Desktop';
  machineId: string;
  provider: OtpProviderMode;
  source?: string;
  userAgent?: string;
  createdAt?: string;
  verifiedAtMs: number;
  verifiedAtIso: string;
  ownerUid?: string;
  channelsNotified?: string[];
}

export interface VerifiedMobileLocalState extends VerifiedLeadRecord {
  rememberedOnDevice: true;
}

export interface SendOtpResponse {
  success: boolean;
  provider: OtpProviderMode;
  demoMode?: boolean;
  demoOtp?: string;
  maskedPhone?: string;
  expiresInSeconds?: number;
  error?: string;
}

export interface VerifyOtpResponse {
  success: boolean;
  lead?: VerifiedLeadRecord;
  channelsNotified?: string[];
  whatsappFallbackUrl?: string;
  error?: string;
}

const VERIFIED_MOBILE_STORAGE_KEY = 'hv_mobile_verified_v1';
const VERIFIED_LEADS_ARCHIVE_KEY = 'hv_verified_leads_local_v1';
const OFFLINE_OTP_CHALLENGE_KEY = 'hv_offline_otp_challenge_v1';
export const HISABVEDA_LEAD_CAPTURED_KEY = 'hisabveda_lead_captured';
export const WEBSITE_LEAD_PROFILE_KEY = 'hv_website_lead_profile_v1';

export const WEBSITE_LEAD_BUSINESS_TYPES = [
  'Kirana/Supermarket',
  'Medical/Pharmacy',
  'Garments/Footwear',
  'Electronics/Mobile',
  'Wholesale/Traders',
  'Restaurant/Cafe',
  'School/College/Coaching',
  'Other',
] as const;

export type WebsiteLeadBusinessType = (typeof WEBSITE_LEAD_BUSINESS_TYPES)[number];

export interface WebsiteDownloadLeadInput {
  fullOrBusinessName: string;
  mobile: string;
  email: string;
  businessType: string;
  city?: string;
}

export interface WebsiteLeadValidationResult {
  valid: boolean;
  error?: string;
  normalized?: {
    fullName: string;
    businessName: string;
    name: string;
    mobile: string;
    email: string;
    businessType: string;
    city: string;
  };
}

export function normalizeIndianMobile(raw: string): string {
  let digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

export function isValidIndianMobile(raw: string): boolean {
  const normalized = normalizeIndianMobile(raw);
  return /^[6-9]\d{9}$/.test(normalized);
}

export function isValidLeadEmail(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  return trimmed.length >= 5 && trimmed.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function validateWebsiteDownloadLead(
  input: WebsiteDownloadLeadInput,
  isHindi = false
): WebsiteLeadValidationResult {
  const fullOrBusinessName = String(input.fullOrBusinessName || '').trim().slice(0, 160);
  const mobile = normalizeIndianMobile(input.mobile);
  const email = String(input.email || '').trim().slice(0, 200);
  const businessType = String(input.businessType || '').trim().slice(0, 80);
  const city = String(input.city || '').trim().slice(0, 100);

  if (fullOrBusinessName.length < 2) {
    return {
      valid: false,
      error: isHindi
        ? 'कृपया अपना पूरा नाम या व्यवसाय का नाम दर्ज करें।'
        : 'Please enter your Full Name or Business Name.',
    };
  }
  if (!isValidIndianMobile(mobile)) {
    return {
      valid: false,
      error: isHindi
        ? 'कृपया 6-9 से शुरू होने वाला सही 10 अंकों का भारतीय मोबाइल/WhatsApp नंबर दर्ज करें।'
        : 'Please enter a valid 10-digit Indian mobile/WhatsApp number starting with 6-9.',
    };
  }
  if (!isValidLeadEmail(email)) {
    return {
      valid: false,
      error: isHindi
        ? 'कृपया सही ईमेल आईडी दर्ज करें।'
        : 'Please enter a valid Email ID.',
    };
  }
  if (!businessType) {
    return {
      valid: false,
      error: isHindi
        ? 'कृपया अपने व्यवसाय का प्रकार चुनें।'
        : 'Please select your Business Type.',
    };
  }

  return {
    valid: true,
    normalized: {
      fullName: fullOrBusinessName.slice(0, 120),
      businessName: fullOrBusinessName.slice(0, 160),
      name: fullOrBusinessName.slice(0, 120),
      mobile,
      email,
      businessType,
      city,
    },
  };
}

export function hasCapturedWebsiteLead(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(HISABVEDA_LEAD_CAPTURED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function getSavedWebsiteLeadProfile(): WebsiteDownloadLeadInput | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(WEBSITE_LEAD_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      fullOrBusinessName: String(parsed.fullOrBusinessName || ''),
      mobile: String(parsed.mobile || ''),
      email: String(parsed.email || ''),
      businessType: String(parsed.businessType || 'Other'),
      city: String(parsed.city || ''),
    };
  } catch {
    return null;
  }
}

export function detectVerificationDeviceType(): 'Mobile' | 'Desktop' {
  if (isDesktopAppRuntime()) return 'Desktop';
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
      return 'Mobile';
    }
  }
  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 768) {
    return 'Mobile';
  }
  return 'Desktop';
}

export function getActiveVerificationMachineId(): string {
  try {
    const info = getHardwareBindingInfo();
    return info.machineId || getOrGenerateMachineId();
  } catch {
    return getOrGenerateMachineId();
  }
}

export function getVerifiedMobileState(): VerifiedMobileLocalState | null {
  try {
    const raw = localStorage.getItem(VERIFIED_MOBILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !isValidIndianMobile(parsed.phone || '')) return null;
    return parsed as VerifiedMobileLocalState;
  } catch {
    return null;
  }
}

export function saveVerifiedMobileState(lead: VerifiedLeadRecord): VerifiedMobileLocalState {
  const payload: VerifiedMobileLocalState = {
    ...lead,
    phone: normalizeIndianMobile(lead.phone),
    countryCode: lead.countryCode || '+91',
    rememberedOnDevice: true,
  };
  try {
    localStorage.setItem(VERIFIED_MOBILE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
  appendLocalVerifiedLead(payload);
  return payload;
}

export function clearVerifiedMobileState(): void {
  try {
    localStorage.removeItem(VERIFIED_MOBILE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getLocalVerifiedLeads(): VerifiedLeadRecord[] {
  try {
    const raw = localStorage.getItem(VERIFIED_LEADS_ARCHIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VerifiedLeadRecord[]) : [];
  } catch {
    return [];
  }
}

export function appendLocalVerifiedLead(lead: VerifiedLeadRecord): void {
  try {
    const existing = getLocalVerifiedLeads().filter(
      (r) =>
        r.id !== lead.id &&
        !(
          r.phone === lead.phone &&
          r.machineId === lead.machineId &&
          (r.source || '') === (lead.source || '')
        )
    );
    const next = [lead, ...existing].slice(0, 500);
    localStorage.setItem(VERIFIED_LEADS_ARCHIVE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function generateSixDigitOtp(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return String(100000 + (buf[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

function saveOfflineChallenge(params: {
  phone: string;
  otp: string;
  fullName: string;
  businessName: string;
  deviceType: 'Mobile' | 'Desktop';
  machineId: string;
}) {
  try {
    sessionStorage.setItem(
      OFFLINE_OTP_CHALLENGE_KEY,
      JSON.stringify({
        ...params,
        expiresAtMs: Date.now() + 5 * 60_000,
      })
    );
  } catch {
    // ignore
  }
}

function loadOfflineChallenge(phone: string): {
  phone: string;
  otp: string;
  fullName: string;
  businessName: string;
  deviceType: 'Mobile' | 'Desktop';
  machineId: string;
  expiresAtMs: number;
} | null {
  try {
    const raw = sessionStorage.getItem(OFFLINE_OTP_CHALLENGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.phone !== phone || Date.now() > Number(parsed.expiresAtMs || 0)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function requestMobileOtp(params: {
  fullName: string;
  businessName: string;
  phone: string;
  deviceType?: 'Mobile' | 'Desktop';
  machineId?: string;
}): Promise<SendOtpResponse> {
  const fullName = params.fullName.trim();
  const businessName = params.businessName.trim();
  const phone = normalizeIndianMobile(params.phone);
  const deviceType = params.deviceType || detectVerificationDeviceType();
  const machineId = params.machineId || getActiveVerificationMachineId();

  if (fullName.length < 2) {
    return { success: false, provider: 'DEMO_OTP', error: 'Please enter your Full Name.' };
  }
  if (businessName.length < 2) {
    return { success: false, provider: 'DEMO_OTP', error: 'Please enter your Business Name.' };
  }
  if (!isValidIndianMobile(phone)) {
    return { success: false, provider: 'DEMO_OTP', error: 'Enter a valid 10-digit Indian mobile number (+91).' };
  }

  try {
    const res = await fetch(resolveApiUrl('/api/otp/send'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, businessName, phone, deviceType, machineId }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = (await res.json()) as SendOtpResponse;
      if (json && typeof json.success === 'boolean') {
        return json;
      }
    }
  } catch {
    // Fall through to offline / static demo OTP challenge when API server is unreachable (e.g., offline Desktop EXE)
  }

  const offlineOtp = generateSixDigitOtp();
  saveOfflineChallenge({
    phone,
    otp: offlineOtp,
    fullName,
    businessName,
    deviceType,
    machineId,
  });

  return {
    success: true,
    provider: 'DEMO_OTP',
    demoMode: true,
    demoOtp: offlineOtp,
    maskedPhone: `+91 ******${phone.slice(-4)}`,
    expiresInSeconds: 300,
  };
}

let activeRecaptchaVerifier: RecaptchaVerifier | null = null;

export function clearFirebaseRecaptchaVerifier(containerId = 'hv-otp-recaptcha-container'): void {
  if (typeof window !== 'undefined') {
    const win = window as unknown as { recaptchaVerifier?: RecaptchaVerifier | null };
    if (win.recaptchaVerifier && win.recaptchaVerifier !== activeRecaptchaVerifier) {
      try {
        win.recaptchaVerifier.clear();
      } catch {
        // ignore window verifier cleanup errors
      }
    }
    win.recaptchaVerifier = null;
  }
  if (activeRecaptchaVerifier) {
    try {
      activeRecaptchaVerifier.clear();
    } catch {
      // ignore verifier cleanup errors
    }
    activeRecaptchaVerifier = null;
  }
  if (typeof document !== 'undefined') {
    const el = document.getElementById(containerId);
    if (el) {
      el.innerHTML = '';
    }
  }
}

export async function signOutPhoneAuthSession(): Promise<void> {
  // Intentionally no-op: OTP now uses the shared `auth` instance from `src/lib/firebase.ts`,
  // so signing out here would unexpectedly terminate the active user's `/app` session.
}

export function shouldFallbackToDemoOtpForEnvironment(error: unknown, isDesktop: boolean): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!isDesktop) {
    return false;
  }
  if (typeof window !== 'undefined' && window.location?.protocol === 'file:') {
    return true;
  }
  const code = String((error as any)?.code || '').toLowerCase();
  const msg = String((error as any)?.message || error || '').toLowerCase();
  return (
    code === 'auth/network-request-failed' ||
    code === 'auth/unauthorized-domain' ||
    code === 'auth/captcha-check-failed' ||
    code === 'auth/invalid-app-credential' ||
    code === 'auth/missing-app-credential' ||
    code === 'auth/internal-error' ||
    code === 'auth/app-not-authorized' ||
    msg.includes('network') ||
    msg.includes('recaptcha') ||
    msg.includes('unauthorized-domain')
  );
}

export function formatFirebasePhoneAuthError(error: unknown, isHindi = false): string {
  const code = String((error as any)?.code || '').toLowerCase();
  const host = typeof window !== 'undefined' ? window.location?.hostname : '';

  if (code === 'auth/invalid-phone-number') {
    return isHindi
      ? 'अमान्य मोबाइल नंबर। कृपया सही 10 अंकों का भारतीय नंबर (+91) दर्ज करें।'
      : 'Invalid mobile number. Please enter a valid 10-digit Indian mobile number (+91).';
  }
  if (code === 'auth/too-many-requests' || code === 'auth/quota-exceeded') {
    return isHindi
      ? 'इस नंबर पर बहुत अधिक OTP प्रयास हो चुके हैं। कृपया कुछ मिनट बाद पुनः प्रयास करें।'
      : 'Too many OTP requests or SMS quota exceeded. Please wait a few minutes and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return isHindi
      ? `यह डोमेन (${host || 'current domain'}) HisabVeda Secure Cloud सत्यापन के लिए अधिकृत नहीं है।`
      : `Domain "${host || 'current host'}" is not yet authorized for HisabVeda Cloud Mobile Verification.`;
  }
  if (code === 'auth/operation-not-allowed') {
    return isHindi
      ? 'HisabVeda Secure Cloud पर मोबाइल OTP सेवा अभी सक्रिय नहीं है।'
      : 'Mobile OTP verification is currently unavailable on HisabVeda Secure Cloud. Please try Email or Google Sign-In.';
  }
  if (code === 'auth/invalid-verification-code') {
    return isHindi
      ? 'गलत 6-अंकों का OTP दर्ज किया गया है। कृपया SMS की जांच करके पुनः प्रयास करें।'
      : 'Incorrect 6-digit SMS OTP entered. Please check your message and try again.';
  }
  if (code === 'auth/code-expired' || code === 'auth/session-expired') {
    return isHindi
      ? 'OTP की समय-सीमा समाप्त हो गई है। कृपया Resend OTP पर क्लिक करें।'
      : 'Verification OTP has expired. Please click Resend OTP to receive a new SMS.';
  }
  if (code === 'auth/captcha-check-failed' || code === 'auth/invalid-app-credential') {
    return isHindi
      ? 'सुरक्षा सत्यापन विफल रहा। कृपया पेज रीलोड करें या पुनः प्रयास करें।'
      : 'Security verification failed. Please retry in a moment.';
  }
  if (code === 'auth/credential-already-in-use') {
    return isHindi
      ? 'यह मोबाइल नंबर पहले से किसी दूसरे खाते से जुड़ा हुआ है। कृपया उस मोबाइल नंबर से सीधे OTP लॉगिन करें या दूसरा नंबर उपयोग करें।'
      : 'This mobile number is already linked to another account. Please sign in directly with Mobile OTP or use another number.';
  }
  if (code === 'auth/provider-already-linked') {
    return isHindi
      ? 'इस खाते से पहले से एक मोबाइल नंबर जुड़ा हुआ है।'
      : 'A mobile number is already linked to this account.';
  }
  if (code === 'auth/requires-recent-login') {
    return isHindi
      ? 'सुरक्षा के लिए कृपया एक बार पुनः लॉगिन करें और फिर मोबाइल OTP सत्यापित करें।'
      : 'For security, please sign out and sign back in before verifying your mobile number.';
  }
  if (code === 'auth/api-key-not-valid') {
    return getFirebaseConfigErrorMessage(isHindi) || (
      isHindi
        ? 'HisabVeda Secure Cloud सेवा अस्थायी रूप से अनुपलब्ध है। कृपया थोड़ी देर बाद पुनः प्रयास करें।'
        : 'HisabVeda Secure Cloud authentication is temporarily unavailable. Please try again shortly.'
    );
  }
  if (code === 'auth/network-request-failed') {
    return isHindi
      ? 'इंटरनेट कनेक्शन उपलब्ध नहीं है। कृपया नेटवर्क जांचें।'
      : 'Network error while contacting HisabVeda Secure Cloud. Please check your internet connection.';
  }
  return sanitizeUserErrorMessage(
    error,
    isHindi ? 'OTP भेजने/सत्यापित करने में त्रुटि हुई।' : 'Mobile verification failed. Please try again.'
  );
}

export async function startFirebasePhoneOtp(params: {
  phone: string;
  recaptchaContainerId: string;
}): Promise<{ confirmationResult: ConfirmationResult; verifier: RecaptchaVerifier }> {
  if (!firebaseConfigStatus.isValid) {
    const err = new Error(getFirebaseConfigErrorMessage(false));
    (err as any).code = 'auth/api-key-not-valid';
    throw err;
  }
  const phone = normalizeIndianMobile(params.phone);
  if (!isValidIndianMobile(phone)) {
    throw new Error('Enter a valid 10-digit Indian mobile number (+91).');
  }
  const containerEl = typeof document !== 'undefined' ? document.getElementById(params.recaptchaContainerId) : null;
  if (!containerEl) {
    throw new Error('reCAPTCHA container is not ready. Please try again.');
  }

  const formattedPhone = `+91${phone}`;
  clearFirebaseRecaptchaVerifier(params.recaptchaContainerId);

  const mountChildNode = (): HTMLElement => {
    containerEl.innerHTML = '';
    const freshEl = document.createElement('div');
    freshEl.id = `${params.recaptchaContainerId}_node_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    containerEl.appendChild(freshEl);
    return freshEl;
  };

  const primaryMountEl = mountChildNode();
  const verifier = new RecaptchaVerifier(auth, primaryMountEl, { size: 'invisible' });
  activeRecaptchaVerifier = verifier;
  if (typeof window !== 'undefined') {
    (window as unknown as { recaptchaVerifier?: RecaptchaVerifier | null }).recaptchaVerifier = verifier;
  }

  try {
    const currentUser = auth.currentUser;
    if (currentUser) {
      try {
        const confirmationResult = await linkWithPhoneNumber(currentUser, formattedPhone, verifier);
        return { confirmationResult, verifier };
      } catch (linkErr: any) {
        const errCode = String(linkErr?.code || '').toLowerCase();
        if (errCode !== 'auth/provider-already-linked') {
          throw linkErr;
        }
        // User already has a phone provider linked: verify via PhoneAuthProvider + updatePhoneNumber
        // on the same shared `auth` instance without altering or signing out their primary session.
        clearFirebaseRecaptchaVerifier(params.recaptchaContainerId);
        const retryMountEl = mountChildNode();
        const freshVerifier = new RecaptchaVerifier(auth, retryMountEl, { size: 'invisible' });
        activeRecaptchaVerifier = freshVerifier;
        if (typeof window !== 'undefined') {
          (window as unknown as { recaptchaVerifier?: RecaptchaVerifier | null }).recaptchaVerifier = freshVerifier;
        }
        const provider = new PhoneAuthProvider(auth);
        const verificationId = await provider.verifyPhoneNumber(formattedPhone, freshVerifier);
        const confirmationResult: ConfirmationResult = {
          verificationId,
          confirm: async (verificationCode: string) => {
            const activeUser = auth.currentUser || currentUser;
            const credential = PhoneAuthProvider.credential(verificationId, verificationCode);
            await updatePhoneNumber(activeUser, credential);
            return {
              user: activeUser,
              providerId: 'phone',
              operationType: 'link',
            } as any;
          },
        };
        return { confirmationResult, verifier: freshVerifier };
      }
    }

    const confirmationResult = await signInWithPhoneNumber(auth, formattedPhone, verifier);
    return { confirmationResult, verifier };
  } catch (err) {
    clearFirebaseRecaptchaVerifier(params.recaptchaContainerId);
    throw err;
  }
}

export async function completeTrialWithoutOtp(params: {
  fullName: string;
  businessName: string;
  phone: string;
  source?: string;
  deviceType?: 'Mobile' | 'Desktop';
  machineId?: string;
}): Promise<VerifiedMobileLocalState> {
  const fullName = params.fullName.trim().slice(0, 120);
  const businessName = params.businessName.trim().slice(0, 160);
  const phone = normalizeIndianMobile(params.phone);
  const deviceType = params.deviceType || detectVerificationDeviceType();
  const machineId = params.machineId || getActiveVerificationMachineId();
  const sourceLabel = (params.source || '15-Day Free Trial (Direct Onboarding)').slice(0, 64);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const lead: VerifiedLeadRecord = {
    id: `lead_trial_${nowMs}_${Math.random().toString(36).slice(2, 8)}`,
    fullName,
    businessName,
    name: fullName,
    phone,
    mobile: phone,
    countryCode: '+91',
    deviceType,
    machineId,
    provider: 'DEMO_OTP',
    source: sourceLabel,
    createdAt: nowIso,
    verifiedAtMs: nowMs,
    verifiedAtIso: nowIso,
    ...(auth.currentUser?.uid ? { ownerUid: auth.currentUser.uid } : {}),
  };

  const saved = saveVerifiedMobileState(lead);

  // Non-blocking background sync to user's Firestore profile & lead tracking
  try {
    const fbUser = auth.currentUser;
    if (fbUser && !isFirestoreQuotaPaused()) {
      void setDoc(
        doc(db, 'users', fbUser.uid),
        {
          name: fullName,
          businessName,
          phone: `+91 ${phone}`,
          mobile: phone,
          mobileOtpVerified: true,
          verifiedMobile: phone,
          verifiedMobileAtIso: nowIso,
        },
        { merge: true }
      ).catch(() => null);
    }
  } catch {
    // non-fatal
  }

  void mirrorVerifiedLeadToFirestore(lead);
  void saveWebsiteLeadToFirestore(lead, sourceLabel);
  void fetch(resolveApiUrl('/api/leads/website'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: lead.id,
      name: fullName,
      fullName,
      businessName,
      mobile: phone,
      phone,
      email: fbSafeUserEmail(),
      source: sourceLabel,
      deviceType,
      machineId,
      createdAt: nowIso,
    }),
  }).catch(() => null);

  return saved;
}

function fbSafeUserEmail(): string {
  try {
    return String(auth.currentUser?.email || '').trim().slice(0, 200);
  } catch {
    return '';
  }
}

async function mirrorVerifiedLeadToFirestore(lead: VerifiedLeadRecord): Promise<void> {
  try {
    const user = auth.currentUser;
    if (!user || isFirestoreQuotaPaused()) return;
    const signInProvider = (user.providerData || [])[0]?.providerId;
    const isPhoneUser = signInProvider === 'phone' || Boolean(user.phoneNumber);
    if (!user.emailVerified && !isPhoneUser) return;

    const safeDocId = lead.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const firestorePayload = {
      id: safeDocId,
      ownerUid: user.uid,
      fullName: lead.fullName.slice(0, 120),
      businessName: lead.businessName.slice(0, 160),
      phone: normalizeIndianMobile(lead.phone),
      countryCode: '+91',
      deviceType: lead.deviceType,
      machineId: (lead.machineId || 'UNKNOWN').slice(0, 100),
      provider: lead.provider,
      verifiedAtMs: lead.verifiedAtMs,
      verifiedAtIso: lead.verifiedAtIso.slice(0, 40),
    };
    await setDoc(doc(db, 'verifiedLeads', safeDocId), firestorePayload);
  } catch {
    // Non-fatal Firestore lead sync failure
  }
}

export async function saveWebsiteLeadToFirestore(lead: VerifiedLeadRecord, sourceLabel = 'App OTP Verification'): Promise<void> {
  try {
    if (isFirestoreQuotaPaused()) return;
    const safeDocId = lead.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const firestorePayload = {
      id: safeDocId,
      ownerUid: lead.ownerUid || auth.currentUser?.uid || '',
      fullName: lead.fullName.slice(0, 120),
      businessName: lead.businessName.slice(0, 160),
      ...(lead.name ? { name: lead.name.slice(0, 120) } : {}),
      phone: normalizeIndianMobile(lead.phone),
      ...(lead.mobile ? { mobile: normalizeIndianMobile(lead.mobile) } : {}),
      email: String(lead.email || '').trim().slice(0, 200),
      ...(lead.businessType ? { businessType: lead.businessType.slice(0, 80) } : {}),
      ...(lead.city ? { city: lead.city.slice(0, 100) } : {}),
      countryCode: '+91',
      deviceType: lead.deviceType,
      machineId: (lead.machineId || 'UNKNOWN').slice(0, 100),
      provider: lead.provider,
      source: (lead.source || sourceLabel).slice(0, 64),
      userAgent: typeof navigator !== 'undefined' ? (navigator.userAgent || '').slice(0, 300) : '',
      ...(lead.createdAt ? { createdAt: lead.createdAt.slice(0, 40) } : {}),
      verifiedAtMs: lead.verifiedAtMs,
      verifiedAtIso: lead.verifiedAtIso.slice(0, 40),
    };
    await setDoc(doc(db, 'website_leads', safeDocId), firestorePayload);
  } catch {
    // Non-fatal Firestore website_leads sync failure
  }
}

export async function submitWebsiteDownloadLead(
  input: WebsiteDownloadLeadInput & { isRepeat?: boolean }
): Promise<{ success: boolean; lead?: VerifiedLeadRecord; error?: string }> {
  const isRepeat = Boolean(input.isRepeat);
  const validation = validateWebsiteDownloadLead(input);
  if (!validation.valid || !validation.normalized) {
    return { success: false, error: validation.error || 'Invalid lead details.' };
  }

  const { fullName, businessName, name, mobile, email, businessType, city } = validation.normalized;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const source = isRepeat ? 'Website Download (Repeat)' : 'Website Download';
  const deviceType = detectVerificationDeviceType();
  const machineId = getActiveVerificationMachineId();

  const leadRecord: VerifiedLeadRecord = {
    id: `lead_dl_${nowMs}_${Math.random().toString(36).slice(2, 8)}`,
    fullName,
    businessName,
    name,
    phone: mobile,
    mobile,
    email,
    businessType,
    ...(city ? { city } : {}),
    countryCode: '+91',
    deviceType,
    machineId,
    provider: 'DEMO_OTP',
    source,
    createdAt: nowIso,
    verifiedAtMs: nowMs,
    verifiedAtIso: nowIso,
    ...(auth.currentUser?.uid ? { ownerUid: auth.currentUser.uid } : {}),
  };

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HISABVEDA_LEAD_CAPTURED_KEY, 'true');
      localStorage.setItem(
        WEBSITE_LEAD_PROFILE_KEY,
        JSON.stringify({
          fullOrBusinessName: businessName,
          mobile,
          email,
          businessType,
          city,
        })
      );
    }
  } catch {
    // ignore storage quota errors
  }

  saveVerifiedMobileState(leadRecord);

  const tasks: Promise<unknown>[] = [
    saveWebsiteLeadToFirestore(leadRecord, source),
    fetch(resolveApiUrl('/api/leads/website'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: leadRecord.id,
        name,
        fullName,
        businessName,
        mobile,
        phone: mobile,
        email,
        businessType,
        city,
        source,
        deviceType,
        machineId,
        createdAt: nowIso,
        isRepeat,
      }),
    }).catch(() => null),
  ];

  if (!isRepeat) {
    tasks.push(
      sendEmailJsLeadAlert({
        user_name: fullName,
        business_name: `${businessName} (${businessType}${city ? `, ${city}` : ''})`,
        mobile,
        email,
        business_type: businessType,
        city,
        source,
        device_type: deviceType,
        machine_id: machineId,
        timestampMs: nowMs,
      }).catch(() => null)
    );
  }

  await Promise.race([
    Promise.allSettled(tasks),
    new Promise((resolve) => setTimeout(resolve, 1200)),
  ]);

  return { success: true, lead: leadRecord };
}

export async function logRepeatWebsiteDownloadIfOnline(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const saved = getSavedWebsiteLeadProfile();
  const fallbackState = getVerifiedMobileState();
  const fullOrBusinessName = saved?.fullOrBusinessName || fallbackState?.businessName || fallbackState?.fullName || '';
  const mobile = saved?.mobile || fallbackState?.phone || '';
  const email = saved?.email || fallbackState?.email || '';
  const businessType = saved?.businessType || fallbackState?.businessType || 'Other';
  const city = saved?.city || fallbackState?.city || '';

  if (!fullOrBusinessName || !isValidIndianMobile(mobile) || !isValidLeadEmail(email)) {
    return;
  }

  await submitWebsiteDownloadLead({
    fullOrBusinessName,
    mobile,
    email,
    businessType,
    city,
    isRepeat: true,
  });
}

export async function verifyMobileOtpAndTrackLead(params: {
  fullName: string;
  businessName: string;
  phone: string;
  otp?: string;
  firebasePhoneIdToken?: string;
  deviceType?: 'Mobile' | 'Desktop';
  machineId?: string;
}): Promise<VerifyOtpResponse> {
  const fullName = params.fullName.trim();
  const businessName = params.businessName.trim();
  const phone = normalizeIndianMobile(params.phone);
  const deviceType = params.deviceType || detectVerificationDeviceType();
  const machineId = params.machineId || getActiveVerificationMachineId();
  const otp = String(params.otp || '').replace(/\D+/g, '');

  if (!isValidIndianMobile(phone)) {
    return { success: false, error: 'Valid 10-digit Indian mobile number is required.' };
  }

  let serverResponse: VerifyOtpResponse | null = null;
  try {
    const res = await fetch(resolveApiUrl('/api/otp/verify'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName,
        businessName,
        phone,
        otp,
        firebasePhoneIdToken: params.firebasePhoneIdToken,
        deviceType,
        machineId,
      }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      serverResponse = (await res.json()) as VerifyOtpResponse;
      if (!res.ok) {
        return {
          success: false,
          error: serverResponse?.error || 'OTP verification failed.',
        };
      }
    }
  } catch {
    serverResponse = null;
  }

  if (serverResponse?.success && serverResponse.lead) {
    const verifiedLead = serverResponse.lead;
    saveVerifiedMobileState(verifiedLead);
    void mirrorVerifiedLeadToFirestore(verifiedLead);
    const emailRes = await Promise.race([
      sendEmailJsLeadAlert({
        user_name: verifiedLead.fullName,
        business_name: verifiedLead.businessName,
        mobile: verifiedLead.phone,
        device_type: verifiedLead.deviceType,
        machine_id: verifiedLead.machineId,
        timestampMs: verifiedLead.verifiedAtMs,
      }),
      new Promise<{ success: boolean }>((resolve) => setTimeout(() => resolve({ success: false }), 2500)),
    ]);
    return {
      ...serverResponse,
      channelsNotified: emailRes.success
        ? Array.from(new Set([...(serverResponse.channelsNotified || []), 'emailjs_browser']))
        : serverResponse.channelsNotified,
    };
  }

  // Offline / Desktop EXE fallback verification
  if (!params.firebasePhoneIdToken) {
    const offlineChallenge = loadOfflineChallenge(phone);
    if (!offlineChallenge || offlineChallenge.otp !== otp) {
      return {
        success: false,
        error: offlineChallenge
          ? 'Incorrect OTP entered. Please check the 6-digit code and try again.'
          : 'OTP challenge expired or unavailable. Please click Send OTP again.',
      };
    }
    try {
      sessionStorage.removeItem(OFFLINE_OTP_CHALLENGE_KEY);
    } catch {
      // ignore
    }
  }

  const nowMs = Date.now();
  const lead: VerifiedLeadRecord = {
    id: `lead_${nowMs}_${Math.random().toString(36).slice(2, 8)}`,
    fullName,
    businessName,
    phone,
    countryCode: '+91',
    deviceType,
    machineId,
    provider: params.firebasePhoneIdToken ? 'FIREBASE_PHONE_AUTH' : 'DEMO_OTP',
    source: 'App OTP Verification',
    verifiedAtMs: nowMs,
    verifiedAtIso: new Date(nowMs).toISOString(),
    ...(auth.currentUser?.uid ? { ownerUid: auth.currentUser.uid } : {}),
  };

  saveVerifiedMobileState(lead);
  void mirrorVerifiedLeadToFirestore(lead);
  void saveWebsiteLeadToFirestore(lead, 'App OTP Verification');

  const emailRes = await Promise.race([
    sendEmailJsLeadAlert({
      user_name: lead.fullName,
      business_name: lead.businessName,
      mobile: lead.phone,
      email: lead.email,
      device_type: lead.deviceType,
      machine_id: lead.machineId,
      timestampMs: lead.verifiedAtMs,
    }),
    new Promise<{ success: boolean }>((resolve) => setTimeout(() => resolve({ success: false }), 2500)),
  ]);

  const alertText = [
    `New HisabVeda Mobile-Verified Lead`,
    `Name: ${lead.fullName}`,
    `Business Name: ${lead.businessName}`,
    `Verified Mobile: +91 ${lead.phone}`,
    `Device Type: ${lead.deviceType}`,
    `Machine ID: ${lead.machineId}`,
    `Timestamp: ${lead.verifiedAtIso}`,
  ].join('\n');

  return {
    success: true,
    lead,
    channelsNotified: emailRes.success ? ['local_device_verified', 'emailjs_browser'] : ['local_device_verified'],
    whatsappFallbackUrl: `https://wa.me/918109955303?text=${encodeURIComponent(alertText)}`,
  };
}

export async function fetchSuperAdminVerifiedLeads(): Promise<VerifiedLeadRecord[]> {
  const mergedMap = new Map<string, VerifiedLeadRecord>();
  const addRecord = (rec: VerifiedLeadRecord) => {
    if (!rec || !rec.phone) return;
    const dedupKey = rec.id || `${rec.phone}_${rec.verifiedAtMs}`;
    if (!mergedMap.has(dedupKey)) {
      mergedMap.set(dedupKey, rec);
    }
  };

  // 1. Fetch Firestore `/website_leads`
  try {
    if (!isFirestoreQuotaPaused()) {
      const q = query(collection(db, 'website_leads'), orderBy('verifiedAtMs', 'desc'), limit(250));
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        addRecord(docSnap.data() as VerifiedLeadRecord);
      });
    }
  } catch {
    // Non-fatal Firestore read error
  }

  // 2. Fetch server-side persistent leads archive (.hisabveda-leads.json)
  try {
    const user = auth.currentUser;
    if (user && user.emailVerified) {
      const idToken = await user.getIdToken();
      const res = await fetch(resolveApiUrl('/api/admin/leads'), {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.leads)) {
          for (const item of json.leads) addRecord(item as VerifiedLeadRecord);
        }
      }
    }
  } catch {
    // Non-fatal API fetch error
  }

  // 3. Fetch Firestore `/verifiedLeads`
  try {
    if (auth.currentUser && !isFirestoreQuotaPaused()) {
      const q = query(collection(db, 'verifiedLeads'), orderBy('verifiedAtMs', 'desc'), limit(250));
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        addRecord(docSnap.data() as VerifiedLeadRecord);
      });
    }
  } catch {
    // Non-fatal Firestore read error
  }

  // 4. Merge local archive as fallback
  for (const localItem of getLocalVerifiedLeads()) {
    addRecord(localItem);
  }

  return Array.from(mergedMap.values()).sort(
    (a, b) => Number(b.verifiedAtMs || 0) - Number(a.verifiedAtMs || 0)
  );
}

export function exportVerifiedLeadsCsv(leads: VerifiedLeadRecord[]): void {
  const escapeCell = (v: unknown) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return `"${s}"`;
  };

  const headers = [
    'Lead ID',
    'Full Name',
    'Business Name',
    'Business Type',
    'City',
    'Email ID',
    'Country Code',
    'Verified Mobile',
    'Device Type',
    'Machine ID',
    'Verification Source / Mode',
    'Verified Timestamp (ISO)',
  ];
  const rows = leads.map((l) =>
    [
      l.id,
      l.fullName,
      l.businessName,
      l.businessType || '',
      l.city || '',
      l.email || '',
      l.countryCode || '+91',
      l.phone,
      l.deviceType,
      l.machineId,
      l.source || l.provider,
      l.verifiedAtIso,
    ]
      .map(escapeCell)
      .join(',')
  );

  const csv = [headers.map(escapeCell).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `HisabVeda_Verified_Leads_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
