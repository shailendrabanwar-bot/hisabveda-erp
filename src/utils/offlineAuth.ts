import { UserProfile } from '../types';
import { isElectronDesktopRuntime } from './storage';

const OFFLINE_AUTH_CACHE_KEY = 'hv_offline_auth_cache_v1';
const OFFLINE_SESSION_ACTIVE_KEY = 'hv_offline_session_active_v1';
const OFFLINE_EXPLICIT_LOGOUT_KEY = 'hv_offline_explicit_logout_v1';
const SESSION_STORAGE_KEY = 'sna_auth_session';
const BASE_DATA_STORAGE_KEY = 'apex_accounting_data_v2';
const LICENSE_ENVELOPE_KEY = 'hv_secure_license_envelope_v1';
const LICENSE_BACKUP_KEY = 'hv_activated_license_backup_v1';

export interface CachedOfflineAuthRecord {
  user: UserProfile;
  email: string;
  salt?: string;
  passwordHash?: string;
  savedAt: string;
  isLicensed?: boolean;
}

interface OfflineAuthStore {
  lastEmail: string;
  accounts: Record<string, CachedOfflineAuthRecord>;
}

export interface OfflineDesktopSessionCandidate {
  available: boolean;
  user: UserProfile | null;
  hasLicense: boolean;
  hasCompanyData: boolean;
  companyLabel: string;
  source: 'cached_auth' | 'saved_session' | 'local_data' | 'none';
}

const safeGet = (key: string): string | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
};

const safeSet = (key: string, value: string): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage quota/access errors
  }
};

const safeRemove = (key: string): void => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage access errors
  }
};

const bytesToHex = (bytes: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
};

// Pure-JS SHA-256 fallback for environments where crypto.subtle is unavailable (e.g. non-secure file:// context)
const sha256FallbackHex = (input: string): string => {
  const utf8: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    let c = input.charCodeAt(i);
    if (c < 0x80) utf8.push(c);
    else if (c < 0x800) utf8.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c < 0xd800 || c >= 0xe000) {
      utf8.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    } else {
      i += 1;
      c = 0x10000 + (((c & 0x3ff) << 10) | (input.charCodeAt(i) & 0x3ff));
      utf8.push(
        0xf0 | (c >> 18),
        0x80 | ((c >> 12) & 0x3f),
        0x80 | ((c >> 6) & 0x3f),
        0x80 | (c & 0x3f)
      );
    }
  }

  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  const bitLen = utf8.length * 8;
  utf8.push(0x80);
  while (utf8.length % 64 !== 56) utf8.push(0);
  const high = Math.floor(bitLen / 0x100000000);
  const low = bitLen >>> 0;
  utf8.push(
    (high >>> 24) & 0xff, (high >>> 16) & 0xff, (high >>> 8) & 0xff, high & 0xff,
    (low >>> 24) & 0xff, (low >>> 16) & 0xff, (low >>> 8) & 0xff, low & 0xff
  );

  const w = new Array<number>(64).fill(0);
  for (let offset = 0; offset < utf8.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] =
        (utf8[offset + i * 4] << 24) |
        (utf8[offset + i * 4 + 1] << 16) |
        (utf8[offset + i * 4 + 2] << 8) |
        utf8[offset + i * 4 + 3];
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    H[0] = (H[0] + a) | 0;
    H[1] = (H[1] + b) | 0;
    H[2] = (H[2] + c) | 0;
    H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0;
    H[5] = (H[5] + f) | 0;
    H[6] = (H[6] + g) | 0;
    H[7] = (H[7] + h) | 0;
  }

  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
};

const sha256Hex = async (input: string): Promise<string> => {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return bytesToHex(new Uint8Array(buf));
    }
  } catch {
    // Fall back to pure-JS SHA-256 below
  }
  return sha256FallbackHex(input);
};

const generateSalt = (): string => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return bytesToHex(bytes);
    }
  } catch {
    // Fallback below
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}_${Math.random().toString(16).slice(2)}`;
};

const constantTimeEqual = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
};

export const hashPasswordWithSalt = async (password: string, salt: string): Promise<string> => {
  return sha256Hex(`hv_offline_v1:${salt}:${password}`);
};

const readStore = (): OfflineAuthStore => {
  const raw = safeGet(OFFLINE_AUTH_CACHE_KEY);
  if (!raw) return { lastEmail: '', accounts: {} };
  try {
    const parsed = JSON.parse(raw) as Partial<OfflineAuthStore>;
    if (parsed && typeof parsed === 'object' && parsed.accounts && typeof parsed.accounts === 'object') {
      return {
        lastEmail: typeof parsed.lastEmail === 'string' ? parsed.lastEmail : '',
        accounts: parsed.accounts as Record<string, CachedOfflineAuthRecord>,
      };
    }
  } catch {
    // corrupted cache
  }
  return { lastEmail: '', accounts: {} };
};

const writeStore = (store: OfflineAuthStore): void => {
  safeSet(OFFLINE_AUTH_CACHE_KEY, JSON.stringify(store));
};

const hasLocalLicenseMarker = (): boolean => {
  const envelope = safeGet(LICENSE_ENVELOPE_KEY);
  if (envelope && envelope.trim().length > 10) return true;
  const backup = safeGet(LICENSE_BACKUP_KEY);
  if (backup && backup.trim().length > 10) return true;
  return false;
};

const inspectLocalCompanyData = (): { exists: boolean; uid: string | null; companyName: string; email: string } => {
  try {
    if (typeof localStorage === 'undefined') {
      return { exists: false, uid: null, companyName: '', email: '' };
    }
    const checkKey = (key: string): { exists: boolean; uid: string | null; companyName: string; email: string } | null => {
      const raw = localStorage.getItem(key);
      if (!raw || raw.trim().length < 20) return null;
      try {
        const parsed = JSON.parse(raw);
        const companyName = typeof parsed?.company?.name === 'string' ? parsed.company.name.trim() : '';
        const email = typeof parsed?.company?.email === 'string' ? parsed.company.email.trim() : '';
        const uid = key.startsWith(`${BASE_DATA_STORAGE_KEY}_`)
          ? key.slice(BASE_DATA_STORAGE_KEY.length + 1)
          : null;
        return { exists: true, uid, companyName, email };
      } catch {
        return { exists: true, uid: null, companyName: '', email: '' };
      }
    };

    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(`${BASE_DATA_STORAGE_KEY}_`)) {
        const found = checkKey(k);
        if (found) return found;
      }
    }
    const baseFound = checkKey(BASE_DATA_STORAGE_KEY);
    if (baseFound) return baseFound;
  } catch {
    // ignore storage access errors
  }
  return { exists: false, uid: null, companyName: '', email: '' };
};

export const saveOfflineAuthProfile = async (
  user: UserProfile,
  password?: string,
  options?: { isLicensed?: boolean }
): Promise<void> => {
  if (!user || !user.id) return;
  const normalizedEmail = (user.email || `${user.id}@local.hisabveda.offline`).trim().toLowerCase();
  if (!normalizedEmail) return;

  const store = readStore();
  const existing = store.accounts[normalizedEmail];

  const safeUser: UserProfile = {
    id: user.id,
    name: user.name || user.businessName || 'Admin User',
    role: user.role || 'ADMIN',
    email: user.email || normalizedEmail,
    companyId: user.companyId || `cmp_${user.id}`,
    pin: user.pin || '',
    ...(user.businessName ? { businessName: user.businessName } : {}),
    ...(user.phone ? { phone: user.phone } : {}),
    ...(user.address ? { address: user.address } : {}),
    ...(user.gstin ? { gstin: user.gstin } : {}),
  };

  let salt = existing?.salt;
  let passwordHash = existing?.passwordHash;
  if (typeof password === 'string' && password.length > 0) {
    salt = generateSalt();
    passwordHash = await hashPasswordWithSalt(password, salt);
  }

  store.lastEmail = normalizedEmail;
  store.accounts[normalizedEmail] = {
    user: safeUser,
    email: normalizedEmail,
    ...(salt && passwordHash ? { salt, passwordHash } : {}),
    savedAt: new Date().toISOString(),
    isLicensed: options?.isLicensed ?? existing?.isLicensed ?? hasLocalLicenseMarker(),
  };

  writeStore(store);
};

export const getOfflineAuthProfile = (email?: string): CachedOfflineAuthRecord | null => {
  const store = readStore();
  const key = (email || store.lastEmail || '').trim().toLowerCase();
  if (key && store.accounts[key]) {
    return store.accounts[key];
  }
  const all = Object.values(store.accounts);
  if (all.length === 0) return null;
  all.sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
  return all[0];
};

export const verifyOfflineCredentials = async (
  email: string,
  password: string
): Promise<{
  ok: boolean;
  user?: UserProfile;
  reason?: 'NOT_FOUND' | 'NO_PASSWORD_HASH' | 'WRONG_PASSWORD';
  error?: string;
}> => {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) {
    return { ok: false, reason: 'WRONG_PASSWORD', error: 'Email and password are required.' };
  }

  const record = getOfflineAuthProfile(normalizedEmail);
  if (!record || record.email !== normalizedEmail) {
    return {
      ok: false,
      reason: 'NOT_FOUND',
      error: 'No cached offline profile found for this email on this device.',
    };
  }

  if (!record.salt || !record.passwordHash) {
    return {
      ok: false,
      reason: 'NO_PASSWORD_HASH',
      user: record.user,
      error: 'Offline password is not cached yet for this account.',
    };
  }

  const candidateHash = await hashPasswordWithSalt(password, record.salt);
  if (!constantTimeEqual(candidateHash, record.passwordHash)) {
    return {
      ok: false,
      reason: 'WRONG_PASSWORD',
      error: 'Incorrect password for the offline cached account.',
    };
  }

  return { ok: true, user: record.user };
};

export const hasOfflineDesktopSessionData = (): OfflineDesktopSessionCandidate => {
  const hasLicense = hasLocalLicenseMarker();
  const companyInfo = inspectLocalCompanyData();
  const cachedRecord = getOfflineAuthProfile();

  if (cachedRecord?.user?.id) {
    return {
      available: true,
      user: cachedRecord.user,
      hasLicense: Boolean(hasLicense || cachedRecord.isLicensed),
      hasCompanyData: companyInfo.exists,
      companyLabel:
        cachedRecord.user.businessName ||
        companyInfo.companyName ||
        cachedRecord.user.name ||
        cachedRecord.email,
      source: 'cached_auth',
    };
  }

  const rawSession = safeGet(SESSION_STORAGE_KEY);
  if (rawSession) {
    try {
      const parsed = JSON.parse(rawSession) as UserProfile;
      if (parsed?.id && parsed?.email) {
        return {
          available: true,
          user: parsed,
          hasLicense,
          hasCompanyData: companyInfo.exists,
          companyLabel: parsed.businessName || companyInfo.companyName || parsed.name || parsed.email,
          source: 'saved_session',
        };
      }
    } catch {
      // ignore corrupted session
    }
  }

  if ((hasLicense || companyInfo.exists) && (isElectronDesktopRuntime() || (typeof navigator !== 'undefined' && !navigator.onLine))) {
    const fallbackUid = companyInfo.uid || 'local_desktop_user';
    const fallbackEmail = companyInfo.email || `${fallbackUid}@desktop.hisabveda.local`;
    const fallbackName = companyInfo.companyName || 'Desktop Business Account';
    const fallbackUser: UserProfile = {
      id: fallbackUid,
      name: fallbackName,
      role: 'ADMIN',
      email: fallbackEmail,
      companyId: `cmp_${fallbackUid}`,
      businessName: companyInfo.companyName || undefined,
      pin: '',
    };
    return {
      available: true,
      user: fallbackUser,
      hasLicense,
      hasCompanyData: companyInfo.exists,
      companyLabel: fallbackName,
      source: 'local_data',
    };
  }

  return {
    available: false,
    user: null,
    hasLicense,
    hasCompanyData: companyInfo.exists,
    companyLabel: '',
    source: 'none',
  };
};

export const isNetworkAuthError = (err: unknown): boolean => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const errObj = err as { code?: string; message?: string } | null | undefined;
  const code = String(errObj?.code || '').toLowerCase();
  const message = String(errObj?.message || '').toLowerCase();
  if (code === 'auth/network-request-failed' || code === 'unavailable' || code === 'failed-precondition') {
    return true;
  }
  return /network-request-failed|failed to fetch|networkerror|network error|err_internet_disconnected|internet disconnected|offline|timed? out|econnrefused|enotfound/i.test(
    message
  );
};

export const markOfflineSessionActive = (active: boolean): void => {
  if (active) {
    safeSet(OFFLINE_SESSION_ACTIVE_KEY, '1');
  } else {
    safeRemove(OFFLINE_SESSION_ACTIVE_KEY);
  }
};

export const isOfflineSessionActive = (): boolean => {
  return safeGet(OFFLINE_SESSION_ACTIVE_KEY) === '1';
};

export const markExplicitLogout = (loggedOut: boolean): void => {
  if (loggedOut) {
    safeSet(OFFLINE_EXPLICIT_LOGOUT_KEY, '1');
  } else {
    safeRemove(OFFLINE_EXPLICIT_LOGOUT_KEY);
  }
};

export const wasExplicitlyLoggedOut = (): boolean => {
  return safeGet(OFFLINE_EXPLICIT_LOGOUT_KEY) === '1';
};
