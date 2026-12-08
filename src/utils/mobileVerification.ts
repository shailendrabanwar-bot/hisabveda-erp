import { RecaptchaVerifier, signInWithPhoneNumber, ConfirmationResult } from 'firebase/auth';
import { collection, doc, getDocs, limit, orderBy, query, setDoc } from 'firebase/firestore';
import { auth, db, isFirestoreQuotaPaused } from '../lib/firebase';
import { resolveApiUrl } from './apiBase';
import { sendEmailJsLeadAlert } from './emailjsAlerts';
import { getHardwareBindingInfo, getOrGenerateMachineId, isDesktopAppRuntime } from './license';

export type OtpProviderMode = 'MSG91' | 'FAST2SMS' | 'DEMO_OTP' | 'FIREBASE_PHONE_AUTH';

export interface VerifiedLeadRecord {
  id: string;
  fullName: string;
  businessName: string;
  phone: string;
  countryCode: string;
  deviceType: 'Mobile' | 'Desktop';
  machineId: string;
  provider: OtpProviderMode;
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
      (r) => r.id !== lead.id && !(r.phone === lead.phone && r.machineId === lead.machineId)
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

export async function startFirebasePhoneOtp(params: {
  phone: string;
  recaptchaContainerId: string;
}): Promise<{ confirmationResult: ConfirmationResult; verifier: RecaptchaVerifier }> {
  const phone = normalizeIndianMobile(params.phone);
  if (!isValidIndianMobile(phone)) {
    throw new Error('Enter a valid 10-digit Indian mobile number (+91).');
  }
  const containerEl = typeof document !== 'undefined' ? document.getElementById(params.recaptchaContainerId) : null;
  if (!containerEl) {
    throw new Error('reCAPTCHA container is not ready. Please try again.');
  }
  const verifier = new RecaptchaVerifier(auth, containerEl, { size: 'invisible' });
  const confirmationResult = await signInWithPhoneNumber(auth, `+91${phone}`, verifier);
  return { confirmationResult, verifier };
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
    verifiedAtMs: nowMs,
    verifiedAtIso: new Date(nowMs).toISOString(),
    ...(auth.currentUser?.uid ? { ownerUid: auth.currentUser.uid } : {}),
  };

  saveVerifiedMobileState(lead);
  void mirrorVerifiedLeadToFirestore(lead);

  const emailRes = await Promise.race([
    sendEmailJsLeadAlert({
      user_name: lead.fullName,
      business_name: lead.businessName,
      mobile: lead.phone,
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

  // 1. Fetch server-side persistent leads archive (.hisabveda-leads.json)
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

  // 2. Fetch Firestore `/verifiedLeads`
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

  // 3. Merge local archive as fallback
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
    'Country Code',
    'Verified Mobile',
    'Device Type',
    'Machine ID',
    'Verification Mode',
    'Verified Timestamp (ISO)',
  ];
  const rows = leads.map((l) =>
    [
      l.id,
      l.fullName,
      l.businessName,
      l.countryCode || '+91',
      l.phone,
      l.deviceType,
      l.machineId,
      l.provider,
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
