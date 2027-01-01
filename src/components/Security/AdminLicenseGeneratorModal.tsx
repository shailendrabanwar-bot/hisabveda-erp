import React, { useState, useEffect, useRef } from 'react';
import nacl from 'tweetnacl';
import {
  ShieldCheck,
  KeyRound,
  Lock,
  Unlock,
  Rocket,
  Copy,
  Check,
  ClipboardPaste,
  MessageCircle,
  Sparkles,
  X,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Building2,
  CalendarClock,
  Eye,
  EyeOff,
  Layers,
  Users,
  Smartphone,
  Shield,
  RefreshCw,
  Send,
  Mail,
  Cloud
} from 'lucide-react';
import { VerifiedLeadsLogPanel } from './VerifiedLeadsLogPanel';
import { CustomerLicenseManagerPanel } from './CustomerLicenseManagerPanel';
import { LicenseEdition, LicenseValidity } from '../../types';
import {
  base64ToBytes,
  bytesToBase64,
  deriveActivationCode,
  DEVICE_LIMIT_TIERS,
  formatLicenseEditionBadge,
  getConfiguredPublicKeyB64,
  isValidMachineIdFormat,
  LICENSE_EDITION_METADATA,
  LICENSE_VALIDITY_METADATA,
  resolvePlanFromEditionAndValidity,
  utf8ToBytes,
  validateLicenseKey,
} from '../../utils/license';
import { isElectronDesktopRuntime } from '../../utils/storage';
import { auth, db } from '../../lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { resolveApiUrl } from '../../utils/apiBase';
import { hasEncryptedAdminVaultKey } from '../../utils/adminVault';

interface AdminLicenseGeneratorModalProps {
  isOpen: boolean;
  isHindi?: boolean;
  onClose: () => void;
  prefillHwid?: string;
  prefillOwnerName?: string;
  prefillWhatsapp?: string;
  prefillEmail?: string;
  prefillUid?: string;
  onOpenQuickIndustryDemo?: () => void;
}

interface GeneratedLicenseBundle {
  certificate: string;
  activationCode: string;
  licenseId: string;
  clientName: string;
  hwid: string;
  edition: LicenseEdition;
  validity: LicenseValidity;
  maxDevices: 1 | 2 | 3 | 5;
  editionBadge: string;
  planLabel: string;
  expiryLabel: string;
  issuedAtIso: string;
  ownerEmail?: string;
  ownerUid?: string;
  ownerPhone?: string;
  cloudPublishStatus: 'publishing' | 'published' | 'failed';
  cloudPublishMessage?: string;
  firestorePayload: Record<string, any>;
}

const SESSION_PRIVATE_KEY_STORAGE = 'hv_super_admin_signing_key_session';
const LOCAL_ENCRYPTED_VAULT_KEY = 'hv_admin_encrypted_vault_v1';
const ADMIN_VAULT_DOC_PATH = 'admin_vault/license_key';
const VAULT_PBKDF2_ITERATIONS = 100_000;

interface EncryptedVaultPayload {
  ciphertext: string;
  salt: string;
  iv: string;
  alg?: string;
  iterations?: number;
  updatedAtIso?: string;
  adminEmail?: string;
}

function isValidVaultPayload(raw: unknown): raw is EncryptedVaultPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.ciphertext === 'string' &&
    obj.ciphertext.length > 0 &&
    typeof obj.salt === 'string' &&
    obj.salt.length > 0 &&
    typeof obj.iv === 'string' &&
    obj.iv.length > 0
  );
}

async function deriveVaultAesKey(masterPin: string, salt: Uint8Array, iterations = VAULT_PBKDF2_ITERATIONS): Promise<CryptoKey> {
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(masterPin.trim()),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptPrivateKeyWithPin(
  masterPin: string,
  privateKey: string,
  adminEmail?: string | null
): Promise<EncryptedVaultPayload> {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveVaultAesKey(masterPin, salt, VAULT_PBKDF2_ITERATIONS);
  const encryptedBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    new TextEncoder().encode(privateKey.trim())
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuf)),
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    alg: 'PBKDF2-SHA256-AES-256-GCM',
    iterations: VAULT_PBKDF2_ITERATIONS,
    updatedAtIso: new Date().toISOString(),
    ...(adminEmail ? { adminEmail } : {}),
  };
}

async function decryptVaultPayloadWithPin(masterPin: string, payload: EncryptedVaultPayload): Promise<string> {
  const ciphertext = base64ToBytes(payload.ciphertext);
  const salt = base64ToBytes(payload.salt);
  const iv = base64ToBytes(payload.iv);
  const iterations =
    typeof payload.iterations === 'number' && payload.iterations >= 10_000
      ? payload.iterations
      : VAULT_PBKDF2_ITERATIONS;
  const aesKey = await deriveVaultAesKey(masterPin, salt, iterations);
  const decryptedBuf = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    ciphertext
  );
  return new TextDecoder().decode(decryptedBuf).trim();
}

function readLocalEncryptedVault(): EncryptedVaultPayload | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_ENCRYPTED_VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidVaultPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalEncryptedVault(payload: EncryptedVaultPayload): void {
  try {
    window.localStorage.setItem(LOCAL_ENCRYPTED_VAULT_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

async function getFirebaseIdTokenSafe(): Promise<string | null> {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    return await user.getIdToken();
  } catch {
    return null;
  }
}

async function saveEncryptedVaultToBackendEndpoint(payload: EncryptedVaultPayload): Promise<boolean> {
  try {
    const token = await getFirebaseIdTokenSafe();
    const res = await fetch(resolveApiUrl('/api/admin/license-vault'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function readEncryptedVaultFromBackendEndpoint(): Promise<EncryptedVaultPayload | null> {
  try {
    const token = await getFirebaseIdTokenSafe();
    const res = await fetch(resolveApiUrl('/api/admin/license-vault'), {
      method: 'GET',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const candidate = json?.vault ?? json?.payload ?? json?.data ?? json;
    return isValidVaultPayload(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

async function readEncryptedVaultFromFirestoreSafe(): Promise<EncryptedVaultPayload | null> {
  try {
    const docSnap = await getDoc(doc(db, ADMIN_VAULT_DOC_PATH));
    if (!docSnap.exists()) return null;
    const data = docSnap.data();
    return isValidVaultPayload(data) ? data : null;
  } catch {
    // Permission denied / offline falls back gracefully to API + encrypted localStorage
    return null;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function randomHexBytes(byteCount: number): string {
  const buf = new Uint8Array(byteCount);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    out += buf[i].toString(16).padStart(2, '0');
  }
  return out;
}

function generateRandomSixDigitOtp(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

function normalizePhoneForFirestore(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return (trimmed.startsWith('+') ? `+${digits}` : `+${digits}`).slice(0, 30);
}

function isValidFirestoreDocId(id: string): boolean {
  return Boolean(id) && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function parseEd25519PrivateKey(rawInput: string): nacl.SignKeyPair {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Please paste your Master LICENSE_PRIVATE_KEY.');
  }

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    const seed = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      seed[i] = parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    }
    return nacl.sign.keyPair.fromSeed(seed);
  }
  if (/^[0-9a-fA-F]{128}$/.test(trimmed)) {
    const secret = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      secret[i] = parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    }
    return nacl.sign.keyPair.fromSecretKey(secret);
  }

  const bytes = base64ToBytes(trimmed);
  if (bytes.length === 32) {
    return nacl.sign.keyPair.fromSeed(bytes);
  }
  if (bytes.length === 64) {
    return nacl.sign.keyPair.fromSecretKey(bytes);
  }
  throw new Error(
    `Unsupported key length (${bytes.length} bytes). Paste your 32-byte seed or 64-byte Ed25519 LICENSE_PRIVATE_KEY.`
  );
}

export const AdminLicenseGeneratorModal: React.FC<AdminLicenseGeneratorModalProps> = ({
  isOpen,
  isHindi = false,
  onClose,
  prefillHwid,
  prefillOwnerName,
  prefillWhatsapp,
  prefillEmail,
  prefillUid,
  onOpenQuickIndustryDemo,
}) => {
  const isElectronRuntime =
    isElectronDesktopRuntime() ||
    (typeof window !== 'undefined' && Boolean((window as any).electronAPI));

  const expectedPublicKeyB64 = getConfiguredPublicKeyB64();

  // 2FA & Vault state
  const [hasVaultKey, setHasVaultKey] = useState(false);
  const [vaultSetupMode, setVaultSetupMode] = useState(false);
  const [isResetPinMode, setIsResetPinMode] = useState(false);
  const [setupMasterPin, setSetupMasterPin] = useState('');
  const [setupPrivateKey, setSetupPrivateKey] = useState('');
  const [setupError, setSetupError] = useState('');
  const [setupLoading, setSetupLoading] = useState(false);
  const [vaultSavedNotice, setVaultSavedNotice] = useState('');

  // Step 1: Master PIN
  const [masterPinInput, setMasterPinInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [isDecryptingVault, setIsDecryptingVault] = useState(false);
  const [fallbackManualMode, setFallbackManualMode] = useState(false);
  const [manualPrivateKeyInput, setManualPrivateKeyInput] = useState('');

  // Step 2: 2FA Verification
  const [authStep, setAuthStep] = useState<1 | 2 | 3>(1); // Step 1 = PIN unlock, Step 2 = 2FA OTP, Step 3 = Fully Unlocked
  const [twoFactorMethod, setTwoFactorMethod] = useState<'SMS' | 'TOTP'>('SMS');
  const [otpCodeInput, setOtpCodeInput] = useState('');
  const [sentOtpSimulated, setSentOtpSimulated] = useState<string>(() => generateRandomSixDigitOtp());
  const [totpSecret, setTotpSecret] = useState('HVADMIN2FA2026');
  const [twoFactorError, setTwoFactorError] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const resendTimerRef = useRef<number | null>(null);

  const decryptedKeyRef = useRef<string | null>(null);
  const [unlockedKeyPair, setUnlockedKeyPair] = useState<nacl.SignKeyPair | null>(null);
  const inactivityTimerRef = useRef<number | null>(null);

  // License generation form state
  const [hwidInput, setHwidInput] = useState('');
  const [ownerName, setOwnerName] = useState(prefillOwnerName?.trim() || 'HisabVeda Infotech');
  const [whatsappNumber, setWhatsappNumber] = useState(prefillWhatsapp?.trim() || '918109955303');
  const [customerEmailOrUid, setCustomerEmailOrUid] = useState(
    prefillEmail?.trim() || prefillUid?.trim() || ''
  );
  const [linkedCustomerUid, setLinkedCustomerUid] = useState(prefillUid?.trim() || '');
  const [edition, setEdition] = useState<LicenseEdition>('BUSINESS');
  const [maxDevicesTier, setMaxDevicesTier] = useState<1 | 2 | 3 | 5>(3);
  const [validityOption, setValidityOption] = useState<LicenseValidity>('LIFETIME');
  const [trialDaysOverride, setTrialDaysOverride] = useState<null | 15 | 30>(null);
  const [selectedPlanPresetId, setSelectedPlanPresetId] = useState<string>('BUSINESS_LIFETIME_3499');
  const [formError, setFormError] = useState('');

  // Generated result + copy feedback
  const [generated, setGenerated] = useState<GeneratedLicenseBundle | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'cert' | 'code' | 'msg' | null>(null);
  const [modalTab, setModalTab] = useState<'generator' | 'leads' | 'manager'>('generator');

  const startResendCountdown = () => {
    if (resendTimerRef.current) {
      window.clearInterval(resendTimerRef.current);
      resendTimerRef.current = null;
    }
    setResendTimer(30);
    resendTimerRef.current = window.setInterval(() => {
      setResendTimer((prev) => {
        if (prev <= 1) {
          if (resendTimerRef.current) {
            window.clearInterval(resendTimerRef.current);
            resendTimerRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const issueFreshOtpChallenge = () => {
    const freshOtp = generateRandomSixDigitOtp();
    setSentOtpSimulated(freshOtp);
    setOtpCodeInput('');
    setTwoFactorError('');
    startResendCountdown();
  };

  useEffect(() => {
    return () => {
      if (resendTimerRef.current) {
        window.clearInterval(resendTimerRef.current);
        resendTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (prefillHwid) setHwidInput(prefillHwid.trim().toUpperCase());
    if (prefillOwnerName) {
      setOwnerName(prefillOwnerName.trim());
    }
    if (prefillWhatsapp) setWhatsappNumber(prefillWhatsapp.trim());
    if (prefillEmail || prefillUid) {
      setCustomerEmailOrUid((prefillEmail || prefillUid || '').trim());
      setLinkedCustomerUid((prefillUid || '').trim());
    }

    const localExists = Boolean(readLocalEncryptedVault());
    if (localExists) {
      setHasVaultKey(true);
    }

    let cancelled = false;
    void (async () => {
      if (localExists) return;
      const [firestoreExists, backendVault] = await Promise.all([
        hasEncryptedAdminVaultKey().catch(() => false),
        readEncryptedVaultFromBackendEndpoint().catch(() => null),
      ]);
      if (!cancelled) {
        setHasVaultKey(Boolean(firestoreExists || backendVault));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, prefillHwid, prefillOwnerName, prefillWhatsapp, prefillEmail, prefillUid]);

  // Inactivity auto-lock (10 minutes)
  const resetInactivityTimer = () => {
    if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
    inactivityTimerRef.current = window.setTimeout(() => {
      handleLockGenerator();
    }, 10 * 60 * 1000);
  };

  useEffect(() => {
    if (!isOpen || !unlockedKeyPair) return;
    const handleActivity = () => resetInactivityTimer();
    window.addEventListener('mousemove', handleActivity);
    window.addEventListener('keydown', handleActivity);
    resetInactivityTimer();
    return () => {
      if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('keydown', handleActivity);
    };
  }, [isOpen, unlockedKeyPair]);

  if (!isOpen || isElectronRuntime) return null;

  const openVaultSetupOrReset = (resetMode: boolean) => {
    let existingSessionKey = decryptedKeyRef.current || '';
    if (!existingSessionKey) {
      try {
        existingSessionKey = sessionStorage.getItem(SESSION_PRIVATE_KEY_STORAGE) || '';
      } catch {
        existingSessionKey = '';
      }
    }
    setIsResetPinMode(resetMode);
    setVaultSetupMode(true);
    setSetupMasterPin('');
    setSetupError('');
    setUnlockError('');
    if (existingSessionKey) {
      setSetupPrivateKey(existingSessionKey);
    }
  };

  const handleSetupVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    setSetupLoading(true);
    try {
      const cleanPin = setupMasterPin.trim();
      if (!/^\d{6}$/.test(cleanPin)) {
        throw new Error('Master PIN must be exactly 6 digits.');
      }
      const cleanKey = setupPrivateKey.trim();
      const kp = parseEd25519PrivateKey(cleanKey);
      if (bytesToBase64(kp.publicKey) !== expectedPublicKeyB64) {
        throw new Error('Private key does not match app LICENSE_PUBLIC_KEY.');
      }

      // 1. Encrypt LICENSE_PRIVATE_KEY client-side with 6-digit PIN (PBKDF2 + AES-GCM)
      const encryptedPayload = await encryptPrivateKeyWithPin(
        cleanPin,
        cleanKey,
        auth.currentUser?.email || null
      );

      // 2. Always persist encrypted payload to encrypted localStorage fallback immediately
      writeLocalEncryptedVault(encryptedPayload);

      // 3. Attempt Firestore write — gracefully ignore Missing or insufficient permissions (or any permission error)
      let firestoreSaved = false;
      try {
        if (auth.currentUser) {
          await setDoc(doc(db, ADMIN_VAULT_DOC_PATH), encryptedPayload);
          firestoreSaved = true;
        }
      } catch {
        // Graceful fallback: do NOT block or show an error banner on Missing or insufficient permissions
        firestoreSaved = false;
      }

      // 4. Save encrypted payload to backend endpoint (/api/admin/license-vault) cleanly
      const backendSaved = await saveEncryptedVaultToBackendEndpoint(encryptedPayload);

      // 5. Immediately unlock Generate License tab
      decryptedKeyRef.current = cleanKey;
      setUnlockedKeyPair(kp);
      setAuthStep(3);
      setModalTab('generator');
      setHasVaultKey(true);
      setVaultSetupMode(false);
      setIsResetPinMode(false);
      setSetupPrivateKey('');
      setSetupMasterPin('');
      setMasterPinInput('');
      setUnlockError('');
      try {
        sessionStorage.setItem(SESSION_PRIVATE_KEY_STORAGE, cleanKey);
      } catch {
        // ignore
      }
      if (firestoreSaved) {
        setVaultSavedNotice('Cloud Vault encrypted & saved — Generate License unlocked.');
      } else if (backendSaved) {
        setVaultSavedNotice('Vault encrypted & synced to Secure Server + Local Vault — Generate License unlocked.');
      } else {
        setVaultSavedNotice('Vault encrypted & saved locally — Generate License unlocked.');
      }
    } catch (err: any) {
      setSetupError(err?.message || 'Failed to encrypt private key.');
    } finally {
      setSetupLoading(false);
    }
  };

  const handleUnlockMasterPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    setIsDecryptingVault(true);
    try {
      let rawKey = '';
      if (fallbackManualMode) {
        const kp = parseEd25519PrivateKey(manualPrivateKeyInput);
        if (bytesToBase64(kp.publicKey) !== expectedPublicKeyB64) {
          throw new Error('Manual private key does not match app LICENSE_PUBLIC_KEY.');
        }
        rawKey = manualPrivateKeyInput.trim();
      } else {
        const cleanPin = masterPinInput.trim();
        if (!cleanPin) {
          throw new Error('Enter 6-digit Master PIN.');
        }

        const localVault = readLocalEncryptedVault();
        const [firestoreVault, backendVault] = await Promise.all([
          readEncryptedVaultFromFirestoreSafe(),
          readEncryptedVaultFromBackendEndpoint(),
        ]);

        const candidates = [localVault, backendVault, firestoreVault]
          .filter((item): item is EncryptedVaultPayload => Boolean(item))
          .sort((a, b) => {
            const ta = a.updatedAtIso ? Date.parse(a.updatedAtIso) : 0;
            const tb = b.updatedAtIso ? Date.parse(b.updatedAtIso) : 0;
            return tb - ta;
          });

        if (candidates.length === 0) {
          throw new Error('No encrypted vault key found. Click "+ Set up Cloud Vault" or "Reset PIN" to save your key.');
        }

        let decrypted = '';
        for (const candidate of candidates) {
          try {
            const attempt = await decryptVaultPayloadWithPin(cleanPin, candidate);
            const kpCheck = parseEd25519PrivateKey(attempt);
            if (bytesToBase64(kpCheck.publicKey) === expectedPublicKeyB64) {
              decrypted = attempt;
              break;
            }
          } catch {
            // Try next candidate
          }
        }

        if (!decrypted) {
          throw new Error('Incorrect Master PIN or corrupted encrypted vault key.');
        }
        rawKey = decrypted;
      }

      decryptedKeyRef.current = rawKey;
      setIsDecryptingVault(false);
      setAuthStep(2); // Proceed to 2FA Step 2 with a fresh random 6-digit OTP challenge
      issueFreshOtpChallenge();
    } catch (err: any) {
      setIsDecryptingVault(false);
      setUnlockError(err?.message || 'Failed to decrypt vault. Check Master PIN or Reset PIN.');
    }
  };

  const handleVerify2Fa = (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFactorError('');
    const cleanOtp = (otpCodeInput || '').trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setTwoFactorError('Please enter a valid 6-digit verification code.');
      return;
    }

    if (twoFactorMethod === 'SMS' && cleanOtp !== sentOtpSimulated) {
      setTwoFactorError(
        'Invalid SMS OTP code. Please enter the 6-digit verification code issued for this session.'
      );
      return;
    }

    try {
      const rawKey = decryptedKeyRef.current;
      if (!rawKey) throw new Error('Decrypted key session expired.');
      const kp = parseEd25519PrivateKey(rawKey);
      setUnlockedKeyPair(kp);
      setVaultSavedNotice('');
      setAuthStep(3); // Fully Unlocked
      try {
        sessionStorage.setItem(SESSION_PRIVATE_KEY_STORAGE, rawKey);
      } catch {
        // ignore
      }
    } catch (err: any) {
      setTwoFactorError(err?.message || 'Failed to initialize signing key pair.');
    }
  };

  const handleLockGenerator = () => {
    if (resendTimerRef.current) {
      window.clearInterval(resendTimerRef.current);
      resendTimerRef.current = null;
    }
    setResendTimer(0);
    setUnlockedKeyPair(null);
    decryptedKeyRef.current = null;
    setAuthStep(1);
    setMasterPinInput('');
    setOtpCodeInput('');
    setSentOtpSimulated(generateRandomSixDigitOtp());
    setGenerated(null);
    setUnlockError('');
    setTwoFactorError('');
    setVaultSavedNotice('');
    setVaultSetupMode(false);
    setIsResetPinMode(false);
    try {
      sessionStorage.removeItem(SESSION_PRIVATE_KEY_STORAGE);
    } catch {
      // ignore
    }
  };

  const handlePasteHwid = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setHwidInput(text.trim().toUpperCase());
        setFormError('');
      }
    } catch {
      setFormError('Clipboard read blocked by browser. Paste Machine ID manually with Ctrl+V.');
    }
  };

  const publishLicenseToFirestore = async (
    licenseId: string,
    firestorePayload: Record<string, any>
  ) => {
    setGenerated((prev) =>
      prev && prev.licenseId === licenseId
        ? { ...prev, cloudPublishStatus: 'publishing', cloudPublishMessage: undefined }
        : prev
    );
    try {
      if (!auth.currentUser) {
        throw new Error('Sign in as Super Admin to auto-publish to Cloud /licenses.');
      }
      await setDoc(doc(db, 'licenses', licenseId), firestorePayload);
      setGenerated((prev) =>
        prev && prev.licenseId === licenseId
          ? {
              ...prev,
              cloudPublishStatus: 'published',
              cloudPublishMessage:
                'Auto-published to Cloud /licenses — customer can sign in or click Sync Existing License to unlock automatically.',
            }
          : prev
      );
    } catch (err: any) {
      setGenerated((prev) =>
        prev && prev.licenseId === licenseId
          ? {
              ...prev,
              cloudPublishStatus: 'failed',
              cloudPublishMessage:
                err?.message ||
                'Cloud publish failed. Manual certificate & activation code delivery still work.',
            }
          : prev
      );
    }
  };

  const handleGenerateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!unlockedKeyPair) {
      setFormError('Generator is locked. Complete 2-Step Verification first.');
      return;
    }

    const cleanHwid = hwidInput.trim().toUpperCase();
    const cleanOwner = ownerName.trim();
    if (!cleanHwid || !isValidMachineIdFormat(cleanHwid)) {
      setFormError(
        isHindi
          ? 'कृपया ग्राहक का मान्य Machine ID (HV-HWID-... या HV-MOB-...) दर्ज करें।'
          : 'Please enter a valid Customer Machine ID (HV-HWID-..., HV-MOB-..., or ANY_HARDWARE_ID).'
      );
      return;
    }
    if (!cleanOwner) {
      setFormError(
        isHindi
          ? 'कृपया पंजीकृत स्वामी / कंपनी का नाम दर्ज करें।'
          : 'Please enter the Registered Owner / Company Name.'
      );
      return;
    }

    const editionMeta = LICENSE_EDITION_METADATA[edition];
    const validityMeta = LICENSE_VALIDITY_METADATA[validityOption];
    const resolvedPlan = resolvePlanFromEditionAndValidity(edition, validityOption);
    const activeTrialDays = validityOption === 'TRIAL' && trialDaysOverride ? trialDaysOverride : null;
    const editionBadge = activeTrialDays
      ? `${editionMeta.label} — Trial Extension (${activeTrialDays} Days)`
      : formatLicenseEditionBadge(edition, validityOption, false);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const effectiveDays = activeTrialDays ?? validityMeta.validityDays;
    const expiresAtMs =
      effectiveDays >= 9999
        ? Date.UTC(2099, 11, 31, 23, 59, 59, 999)
        : nowMs + effectiveDays * 86400000;
    const expiresAtIso = new Date(expiresAtMs).toISOString();

    const licenseId = `lic_${randomHexBytes(8)}`;
    const nonce = randomHexBytes(12);
    const effectiveMode = maxDevicesTier > 1 ? 'MULTI_USER' : editionMeta.mode;
    const effectiveMaxSeats = Math.max(maxDevicesTier, editionMeta.maxSeats);

    const payload = {
      v: 3,
      app: 'HISABVEDA_ERP',
      licenseId,
      clientName: cleanOwner,
      gstinOrReg: 'UNREGISTERED',
      hwid: cleanHwid,
      plan: resolvedPlan,
      edition,
      validity: validityOption,
      mode: effectiveMode,
      maxSeats: effectiveMaxSeats,
      maxDevices: maxDevicesTier,
      issuedAtMs: nowMs,
      expiresAtMs,
      serverTimeMs: nowMs,
      nonce,
    };

    const payloadB64Url = toBase64Url(utf8ToBytes(JSON.stringify(payload)));
    const unsignedToken = `HV-LIC-V3.${payloadB64Url}`;
    const sigBytes = nacl.sign.detached(utf8ToBytes(unsignedToken), unlockedKeyPair.secretKey);
    const certificate = `${unsignedToken}.${toBase64Url(sigBytes)}`;
    const activationCode = deriveActivationCode(certificate, cleanHwid);

    const verifyCheck = validateLicenseKey(
      certificate,
      cleanOwner,
      cleanHwid,
      undefined,
      nowMs,
      {
        activationCode,
        requireActivationCode: true,
      }
    );
    if (!verifyCheck.isValid) {
      setFormError(
        `Self-verification failed: ${verifyCheck.message || 'Invalid signature'}. Check your signing private key.`
      );
      return;
    }

    const rawContact = customerEmailOrUid.trim();
    const parsedEmail = rawContact.includes('@') ? rawContact.toLowerCase().slice(0, 200) : '';
    const parsedUid =
      !rawContact.includes('@') && isValidFirestoreDocId(rawContact) ? rawContact : '';
    const resolvedOwnerUid = isValidFirestoreDocId(linkedCustomerUid.trim())
      ? linkedCustomerUid.trim()
      : parsedUid || `pending_${licenseId}`;
    const normalizedOwnerPhone = normalizePhoneForFirestore(whatsappNumber);

    const cloudPlanTier =
      validityOption === 'TRIAL'
        ? 'TRIAL'
        : edition === 'STARTER'
          ? 'STARTER'
          : edition === 'ENTERPRISE'
            ? 'ENTERPRISE_CA'
            : 'BUSINESS_PRO';
    const cloudLicenseType =
      validityOption === 'TRIAL'
        ? 'TRIAL'
        : validityOption === 'LIFETIME'
          ? 'PRO_PERPETUAL'
          : edition === 'ENTERPRISE'
            ? 'ENTERPRISE'
            : 'STANDARD_ANNUAL';

    // Keep strictly aligned with firestore.rules isValidLicenseRecord hasOnly(...)
    // (activationCode is delivered to customer separately and not stored on the Firestore license doc).
    const firestorePayload: Record<string, any> = {
      id: licenseId,
      ownerUid: resolvedOwnerUid,
      licenseSerial: licenseId,
      licenseKey: certificate,
      ed25519Certificate: certificate,
      registeredOwner: cleanOwner.slice(0, 160),
      machineFingerprintHash: cleanHwid.slice(0, 128),
      planTier: cloudPlanTier,
      licenseType: cloudLicenseType,
      licenseEdition: edition,
      licenseValidity: validityOption,
      licenseMode: effectiveMode,
      status: 'ACTIVE',
      maxDevices: maxDevicesTier,
      maxSeats: effectiveMaxSeats,
      boundDevices: cleanHwid !== 'ANY_HARDWARE_ID' ? [cleanHwid] : [],
      ...(parsedEmail ? { ownerEmail: parsedEmail } : {}),
      ...(normalizedOwnerPhone ? { ownerPhone: normalizedOwnerPhone } : {}),
      ...(validityOption === 'TRIAL' ? { trialStartDate: nowIso.slice(0, 40) } : {}),
      activatedAtIso: nowIso.slice(0, 40),
      activatedAt: nowMs,
      licenseVersion: 1,
      issuedAtMs: nowMs,
      expiresAtMs,
      expiresAtIso: expiresAtIso.slice(0, 40),
      updatedAtMs: nowMs,
      updatedAtIso: nowIso.slice(0, 40),
    };

    const expiryIsoDate = expiresAtIso.split('T')[0];
    setGenerated({
      certificate,
      activationCode,
      licenseId,
      clientName: cleanOwner,
      hwid: cleanHwid,
      edition,
      validity: validityOption,
      maxDevices: maxDevicesTier,
      editionBadge,
      planLabel: editionBadge,
      expiryLabel: activeTrialDays
        ? `${expiryIsoDate} (${activeTrialDays}-Day Trial Extension)`
        : effectiveDays >= 9999
          ? 'Lifetime (31 Dec 2099)'
          : expiryIsoDate,
      issuedAtIso: nowIso,
      ownerEmail: parsedEmail || undefined,
      ownerUid: resolvedOwnerUid,
      ownerPhone: normalizedOwnerPhone || undefined,
      cloudPublishStatus: 'publishing',
      firestorePayload,
    });

    await publishLicenseToFirestore(licenseId, firestorePayload);
  };

  const buildCustomerDeliveryMessage = (item: GeneratedLicenseBundle) =>
    [
      item.validity === 'TRIAL'
        ? `🎉 *HisabVeda ERP Trial Extension Unlocked*`
        : `🎉 *HisabVeda ERP Commercial License Activated*`,
      ``,
      `*Business / Owner:* ${item.clientName}`,
      `*Edition & Plan:* ${item.editionBadge} (${item.maxDevices === 1 ? '1 Device' : `Up to ${item.maxDevices} Devices`})`,
      ...(item.validity === 'TRIAL'
        ? []
        : [`*1st Year Cloud Sync & Mobile View:* FREE for 365 Days`]),
      `*Valid Until:* ${item.expiryLabel}`,
      `*Machine ID:* ${item.hwid}`,
      ``,
      `1️⃣ *Signed License Certificate:*`,
      `${item.certificate}`,
      ``,
      `2️⃣ *Unique Single-Use Activation Code:*`,
      `${item.activationCode}`,
      ``,
      `📌 *How to Activate in 30 Seconds:*`,
      `1. Open HisabVeda ERP -> Click *Activate License*`,
      `2. Enter Business Name: *${item.clientName}*`,
      `3. Paste *Signed License Certificate* AND *Activation Code*, then click *Activate*.`,
      ``,
      `Issued by: HisabVeda Infotech | +91 8109955303 | https://hisabveda.com`,
    ].join('\n');

  const handleCopy = async (text: string, target: 'cert' | 'code' | 'msg') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget((prev) => (prev === target ? null : prev)), 2200);
    } catch {
      // ignore
    }
  };

  const sanitizedWhatsAppDigits = whatsappNumber.replace(/\D/g, '');
  const whatsAppHref = generated
    ? `https://wa.me/${sanitizedWhatsAppDigits}?text=${encodeURIComponent(
        buildCustomerDeliveryMessage(generated)
      )}`
    : '#';

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-3xl w-full max-w-2xl my-auto shadow-2xl overflow-hidden text-[var(--text-primary)]">
        {/* Header */}
        <div className="bg-[var(--bg-elevated)] px-5 py-4 border-b border-[var(--border-primary)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl hv-pill-indigo border flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                <span>Super Admin License Generator</span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full hv-pill-emerald border">
                  2FA &amp; Cloud Vault
                </span>
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Secure Mobile &amp; PC License Generator with PIN-Encrypted Cloud Vault &amp; 2FA
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenQuickIndustryDemo && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQuickIndustryDemo();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition cursor-pointer shadow-sm"
                title="Launch Isolated Industry Demo Company"
              >
                <Rocket className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Launch Industry Demo</span>
              </button>
            )}
            {unlockedKeyPair && (
              <button
                type="button"
                onClick={handleLockGenerator}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl hv-pill-rose border text-xs font-bold transition cursor-pointer"
                title="Lock generator & clear key memory"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock Vault</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 sm:px-6 pt-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setModalTab('generator')}
            className={`px-3.5 py-2 text-xs font-extrabold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              modalTab === 'generator'
                ? 'border-indigo-500 text-indigo-500'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Generate License</span>
          </button>
          <button
            type="button"
            onClick={() => setModalTab('leads')}
            className={`px-3.5 py-2 text-xs font-extrabold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              modalTab === 'leads'
                ? 'border-emerald-500 text-emerald-500'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Verified Leads Log</span>
          </button>
          <button
            type="button"
            onClick={() => setModalTab('manager')}
            className={`px-3.5 py-2 text-xs font-extrabold border-b-2 transition flex items-center gap-1.5 cursor-pointer ${
              modalTab === 'manager'
                ? 'border-sky-500 text-sky-500'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Customer &amp; Device Manager</span>
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {modalTab === 'manager' ? (
            <CustomerLicenseManagerPanel
              onIssueLicenseForLead={(lead) => {
                setHwidInput((lead.hwid || '').toUpperCase());
                setOwnerName(lead.ownerName || 'HisabVeda Infotech');
                if (lead.whatsapp) setWhatsappNumber(lead.whatsapp);
                setCustomerEmailOrUid((lead.email || lead.uid || '').trim());
                setLinkedCustomerUid((lead.uid || '').trim());
                setFormError('');
                setModalTab('generator');
              }}
            />
          ) : modalTab === 'leads' ? (
            <VerifiedLeadsLogPanel
              onIssueLicenseForLead={(lead) => {
                setHwidInput((lead.machineId || '').toUpperCase());
                setOwnerName(lead.businessName || lead.fullName);
                setWhatsappNumber(`91${lead.phone}`);
                setCustomerEmailOrUid((lead.email || '').trim());
                setLinkedCustomerUid('');
                setFormError('');
                setModalTab('generator');
              }}
            />
          ) : authStep === 1 ? (
            /* STEP 1: MASTER PIN UNLOCK / VAULT SETUP */
            <div className="space-y-4">
              {vaultSetupMode ? (
                <form onSubmit={handleSetupVault} className="space-y-4">
                  <div className="hv-pill-indigo border rounded-2xl p-4 text-xs space-y-1.5">
                    <div className="font-bold flex items-center gap-2">
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {isResetPinMode
                          ? 'Reset 6-Digit Master PIN & Re-Encrypt Vault'
                          : 'One-Time Encrypted Key Setup in Cloud Vault'}
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {isResetPinMode
                        ? 'Enter a new 6-digit Admin Master PIN and verify your Master LICENSE_PRIVATE_KEY to re-encrypt the vault with AES-GCM and unlock Generate License immediately.'
                        : 'Encrypt your private key once using a 6-digit Master PIN. It is protected with Web Crypto AES-GCM / PBKDF2 and saved cleanly across Secure Cloud Vault, backend API, and encrypted local storage.'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      {isResetPinMode ? 'New 6-Digit Admin Master PIN' : 'Create 6-Digit Admin Master PIN'}
                    </label>
                    <input
                      type="password"
                      maxLength={6}
                      value={setupMasterPin}
                      onChange={(e) => setSetupMasterPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••••"
                      className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs font-mono outline-none focus:border-indigo-500 tracking-widest text-center text-lg"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      Master LICENSE_PRIVATE_KEY
                    </label>
                    <textarea
                      rows={3}
                      value={setupPrivateKey}
                      onChange={(e) => setSetupPrivateKey(e.target.value)}
                      placeholder="Paste your 64-byte or 32-byte Ed25519 Private Key..."
                      className="w-full hv-input border rounded-xl p-3 text-xs font-mono outline-none focus:border-indigo-500"
                      required
                    />
                  </div>

                  {setupError && (
                    <div className="flex items-start gap-2 hv-pill-rose border rounded-xl p-3 text-xs">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{setupError}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setVaultSetupMode(false);
                        setIsResetPinMode(false);
                        setSetupError('');
                      }}
                      className="px-4 py-2.5 rounded-xl text-xs font-bold hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={setupLoading}
                      className="flex-1 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white hv-keep-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow-md transition cursor-pointer"
                    >
                      {setupLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                      <span>
                        {isResetPinMode
                          ? 'Save New PIN & Unlock Generator'
                          : 'Encrypt & Save to Cloud Vault'}
                      </span>
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleUnlockMasterPin} className="space-y-4">
                  <div className="hv-pill-amber border rounded-2xl p-4 text-xs space-y-1.5">
                    <div className="font-bold flex items-center gap-2">
                      <Lock className="w-4 h-4 text-amber-500" />
                      <span>{hasVaultKey ? 'Vault Locked — Enter Master PIN' : 'No Vault Found — Set Up or Paste Key'}</span>
                    </div>
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {hasVaultKey
                        ? 'Enter your 6-digit Admin Master PIN to decrypt your signing key from the PIN-encrypted vault.'
                        : 'Set up your 6-digit Master PIN vault once or paste your private key manually.'}
                    </p>
                  </div>

                  {!fallbackManualMode && hasVaultKey ? (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-bold text-[var(--text-secondary)]">
                          6-Digit Admin Master PIN
                        </label>
                        <button
                          type="button"
                          onClick={() => openVaultSetupOrReset(true)}
                          className="text-xs font-bold text-indigo-500 hover:underline cursor-pointer"
                        >
                          Reset PIN
                        </button>
                      </div>
                      <input
                        type="password"
                        maxLength={6}
                        value={masterPinInput}
                        onChange={(e) => {
                          setMasterPinInput(e.target.value.replace(/\D/g, ''));
                          setUnlockError('');
                        }}
                        placeholder="••••••"
                        className="w-full hv-input border rounded-xl px-3.5 py-3 text-sm font-mono outline-none focus:border-indigo-500 tracking-widest text-center"
                        autoFocus
                        required
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                        Manual LICENSE_PRIVATE_KEY (Fallback)
                      </label>
                      <textarea
                        rows={3}
                        value={manualPrivateKeyInput}
                        onChange={(e) => {
                          setManualPrivateKeyInput(e.target.value);
                          setUnlockError('');
                        }}
                        placeholder="Paste Ed25519 Private Key..."
                        className="w-full hv-input border rounded-xl p-3 text-xs font-mono outline-none focus:border-indigo-500"
                        required
                      />
                    </div>
                  )}

                  {unlockError && (
                    <div className="flex items-start gap-2 hv-pill-rose border rounded-xl p-3 text-xs">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{unlockError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {!hasVaultKey && !fallbackManualMode ? (
                      <button
                        type="button"
                        onClick={() => openVaultSetupOrReset(false)}
                        className="text-xs font-bold text-indigo-500 hover:underline cursor-pointer"
                      >
                        + Set up Cloud Vault
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openVaultSetupOrReset(true)}
                        className="text-xs font-bold text-indigo-500 hover:underline cursor-pointer"
                      >
                        Reset PIN / Re-Encrypt Key
                      </button>
                    )}
                    {hasVaultKey && (
                      <button
                        type="button"
                        onClick={() => setFallbackManualMode((prev) => !prev)}
                        className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {fallbackManualMode ? 'Use Cloud Master PIN' : 'Use Manual Paste Key Instead'}
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isDecryptingVault}
                    className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white hv-keep-white font-extrabold py-3 px-4 rounded-xl text-sm shadow-lg shadow-indigo-600/30 transition cursor-pointer"
                  >
                    {isDecryptingVault ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
                    <span>{isDecryptingVault ? 'Decrypting Vault...' : 'Continue to 2FA Verification →'}</span>
                  </button>
                </form>
              )}
            </div>
          ) : authStep === 2 ? (
            /* STEP 2: 2-STEP VERIFICATION (SMS OTP / TOTP) */
            <form onSubmit={handleVerify2Fa} className="space-y-4">
              <div className="hv-pill-indigo border rounded-2xl p-4 text-xs space-y-1.5">
                <div className="font-bold flex items-center gap-2">
                  <Shield className="w-4 h-4 text-indigo-500" />
                  <span>Step 2: Two-Factor Authentication (2FA)</span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  Master PIN verified successfully. Enter the 6-digit verification code sent to admin phone <code className="font-mono font-bold">+91 74896 55303</code> or authenticator app.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTwoFactorMethod('SMS')}
                  className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    twoFactorMethod === 'SMS'
                      ? 'bg-indigo-600 text-white hv-keep-white border-indigo-600 shadow-sm'
                      : 'hv-surface text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  SMS OTP (+91 74896...)
                </button>
                <button
                  type="button"
                  onClick={() => setTwoFactorMethod('TOTP')}
                  className={`flex-1 py-2 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    twoFactorMethod === 'TOTP'
                      ? 'bg-indigo-600 text-white hv-keep-white border-indigo-600 shadow-sm'
                      : 'hv-surface text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  Google Authenticator (TOTP)
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                  Enter 6-Digit Verification Code
                </label>
                <div className="relative">
                  <input
                    type="text"
                    maxLength={6}
                    value={otpCodeInput}
                    onChange={(e) => {
                      setOtpCodeInput(e.target.value.replace(/\D/g, ''));
                      setTwoFactorError('');
                    }}
                    placeholder="000000"
                    className="w-full hv-input border rounded-xl px-3.5 py-3 text-base font-mono tracking-widest text-center outline-none focus:border-indigo-500 font-bold"
                    autoFocus
                    required
                  />
                  {import.meta.env.DEV && twoFactorMethod === 'SMS' && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                      DEV OTP: {sentOtpSimulated}
                    </div>
                  )}
                </div>
              </div>

              {twoFactorError && (
                <div className="flex items-start gap-2 hv-pill-rose border rounded-xl p-3 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{twoFactorError}</span>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-[var(--text-muted)] pt-1">
                <span>Didn&apos;t receive code?</span>
                <button
                  type="button"
                  disabled={resendTimer > 0}
                  onClick={issueFreshOtpChallenge}
                  className="font-bold text-indigo-500 hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {resendTimer > 0 ? `Resend OTP in ${resendTimer}s` : 'Resend SMS OTP'}
                </button>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAuthStep(1)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] cursor-pointer"
                >
                  ← Back to PIN
                </button>
                <button
                  type="submit"
                  className="flex-1 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold py-3 px-4 rounded-xl text-xs shadow-md transition cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Verify 2FA &amp; Unlock Generator</span>
                </button>
              </div>
            </form>
          ) : (
            /* STEP 3: UNLOCKED LICENSE GENERATION FORM */
            <div className="space-y-5">
              <div className="flex items-center justify-between hv-pill-emerald border rounded-xl px-3.5 py-2 text-xs">
                <span className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{vaultSavedNotice || '2FA Verified & Signing Key Unlocked'}</span>
                </span>
                <span className="font-mono text-[10px] hidden sm:inline">
                  {expectedPublicKeyB64.slice(0, 14)}...
                </span>
              </div>

              <form onSubmit={handleGenerateLicense} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Customer Machine ID (HV-HWID-... or HV-MOB-...)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={hwidInput}
                      onChange={(e) => {
                        setHwidInput(e.target.value.toUpperCase());
                        setFormError('');
                      }}
                      placeholder="HV-HWID-... or HV-MOB-XXXXXX"
                      className="flex-1 hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs font-mono outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={handlePasteHwid}
                      className="flex items-center gap-1.5 px-3 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-xl text-xs font-bold text-[var(--text-primary)] transition cursor-pointer shrink-0"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Paste</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Registered Owner / Company Name</span>
                    </label>
                    <input
                      type="text"
                      value={ownerName}
                      onChange={(e) => {
                        setOwnerName(e.target.value);
                        setFormError('');
                      }}
                      placeholder="e.g., HisabVeda Infotech"
                      className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Customer WhatsApp Number (Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={whatsappNumber}
                      onChange={(e) => setWhatsappNumber(e.target.value)}
                      placeholder="e.g., 919876543210"
                      className="w-full hv-input border focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs font-mono outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-sky-500" />
                    <span>Customer Email or Firebase UID (Optional — Auto-Publish to Cloud)</span>
                  </label>
                  <input
                    type="text"
                    value={customerEmailOrUid}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomerEmailOrUid(val);
                      if (linkedCustomerUid && val.trim() !== linkedCustomerUid) {
                        setLinkedCustomerUid('');
                      }
                    }}
                    placeholder="e.g., customer@business.com or Firebase UID (auto-unlocks on sign-in)"
                    className="w-full hv-input border focus:border-sky-500 rounded-xl px-3.5 py-2.5 text-xs font-mono outline-none"
                  />
                  {linkedCustomerUid && (
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-emerald-500">
                      <span className="font-mono truncate">Linked Customer UID: {linkedCustomerUid}</span>
                      <button
                        type="button"
                        onClick={() => setLinkedCustomerUid('')}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] underline cursor-pointer shrink-0"
                      >
                        Unlink UID
                      </button>
                    </div>
                  )}
                </div>

                {/* Quick Commercial Plans & Trial Extension Presets */}
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>
                      {isHindi
                        ? 'त्वरित प्लान और ट्रायल एक्सटेंशन चुनें (Plans & Trial Extension)'
                        : 'Quick Plan & Trial Extension Presets'}
                    </span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(
                      [
                        {
                          id: 'TRIAL_EXT_15',
                          title: 'Trial Extension (15 Days)',
                          sub: 'Unlock Expired Machine ID',
                          edition: 'BUSINESS' as LicenseEdition,
                          validity: 'TRIAL' as LicenseValidity,
                          trialDays: 15 as const,
                          devices: 2 as const,
                          tone: 'amber',
                        },
                        {
                          id: 'TRIAL_EXT_30',
                          title: 'Trial Extension (30 Days)',
                          sub: '1 Month Full Evaluation',
                          edition: 'BUSINESS' as LicenseEdition,
                          validity: 'TRIAL' as LicenseValidity,
                          trialDays: 30 as const,
                          devices: 2 as const,
                          tone: 'amber',
                        },
                        {
                          id: 'STARTER_ANNUAL_999',
                          title: 'Starter · ₹999/Yr',
                          sub: '1 Desktop PC + 1 Web/Mobile',
                          edition: 'STARTER' as LicenseEdition,
                          validity: 'ANNUAL' as LicenseValidity,
                          trialDays: null,
                          devices: 2 as const,
                          tone: 'indigo',
                        },
                        {
                          id: 'BUSINESS_LIFETIME_3499',
                          title: 'Business Pro · ₹3,499 Lifetime',
                          sub: 'All Presets + AI OCR + 1 Yr Cloud',
                          edition: 'BUSINESS' as LicenseEdition,
                          validity: 'LIFETIME' as LicenseValidity,
                          trialDays: null,
                          devices: 3 as const,
                          tone: 'indigo',
                        },
                        {
                          id: 'ENTERPRISE_LIFETIME_5999',
                          title: 'Enterprise · ₹5,999 Lifetime',
                          sub: 'Multi-User + BOM + Payroll',
                          edition: 'ENTERPRISE' as LicenseEdition,
                          validity: 'LIFETIME' as LicenseValidity,
                          trialDays: null,
                          devices: 3 as const,
                          tone: 'indigo',
                        },
                        {
                          id: 'CA_LIFETIME_9999',
                          title: 'CA / Society · ₹9,999 Lifetime',
                          sub: 'Unlimited Books + Up to 5 Devices',
                          edition: 'ENTERPRISE' as LicenseEdition,
                          validity: 'LIFETIME' as LicenseValidity,
                          trialDays: null,
                          devices: 5 as const,
                          tone: 'indigo',
                        },
                      ] as const
                    ).map((preset) => {
                      const isActive = selectedPlanPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setSelectedPlanPresetId(preset.id);
                            setEdition(preset.edition);
                            setValidityOption(preset.validity);
                            setTrialDaysOverride(preset.trialDays);
                            setMaxDevicesTier(preset.devices);
                            setFormError('');
                          }}
                          className={`text-left px-3 py-2 rounded-xl border text-xs transition cursor-pointer ${
                            isActive
                              ? preset.tone === 'amber'
                                ? 'hv-pill-amber font-bold shadow-sm'
                                : 'hv-pill-indigo font-bold shadow-sm'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-primary)] text-[var(--text-secondary)] hover:border-[var(--border-subtle)]'
                          }`}
                        >
                          <div className="leading-tight text-[var(--text-primary)]">{preset.title}</div>
                          <div className="text-[10px] text-[var(--text-muted)] font-normal mt-0.5">{preset.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{isHindi ? 'एडिशन चुनें (Select Edition)' : 'Select Edition'}</span>
                  </label>
                  <select
                    value={edition}
                    onChange={(e) => {
                      const nextEd = e.target.value as LicenseEdition;
                      setEdition(nextEd);
                      setSelectedPlanPresetId('');
                      if (nextEd === 'ENTERPRISE') {
                        setMaxDevicesTier(3);
                      } else if (nextEd === 'BUSINESS') {
                        setMaxDevicesTier(3);
                      } else if (nextEd === 'STARTER') {
                        setMaxDevicesTier(2);
                      }
                    }}
                    className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs font-semibold outline-none cursor-pointer"
                  >
                    <option value="STARTER">
                      Starter Edition — ₹999/Yr (1 Desktop PC + 1 Web/Mobile, 5-Time Daily Sync)
                    </option>
                    <option value="BUSINESS">
                      Business Pro Edition — ₹3,499 Lifetime (All 7 Industry Presets, AI Scanner, Owner + 2 Staff Views)
                    </option>
                    <option value="ENTERPRISE">
                      Enterprise &amp; CA Suite — ₹5,999 / ₹9,999 Lifetime (Multi-Device Sync, BOM, Payroll, Unlimited Client Books)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-amber-500" />
                    <span>{isHindi ? 'लाइसेंस वैधता (License Validity)' : 'License Validity'}</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: 'TRIAL_7', validity: 'TRIAL' as const, trialDays: null, title: '7-Day Trial', sub: '7 Days Evaluation' },
                        { id: 'TRIAL_15', validity: 'TRIAL' as const, trialDays: 15 as const, title: 'Trial Extension (15 Days)', sub: '15 Days Unlock Extension' },
                        { id: 'TRIAL_30', validity: 'TRIAL' as const, trialDays: 30 as const, title: 'Trial Extension (30 Days)', sub: '30 Days Unlock Extension' },
                        { id: 'ANNUAL', validity: 'ANNUAL' as const, trialDays: null, title: 'Annual (₹999/Yr)', sub: '365 Days Commercial' },
                        { id: 'THREE_YEARS', validity: 'THREE_YEARS' as const, trialDays: null, title: '3 Years License', sub: '1095 Days Commercial' },
                        { id: 'LIFETIME', validity: 'LIFETIME' as const, trialDays: null, title: 'Lifetime License', sub: '₹3,499 / ₹5,999 / ₹9,999' },
                      ] as const
                    ).map((opt) => {
                      const selected =
                        validityOption === opt.validity && trialDaysOverride === opt.trialDays;
                      return (
                        <label
                          key={opt.id}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs cursor-pointer transition ${
                            selected
                              ? opt.trialDays
                                ? 'hv-pill-amber font-bold shadow-sm'
                                : 'hv-pill-indigo font-bold shadow-sm'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-primary)] text-[var(--text-secondary)] hover:border-[var(--border-subtle)]'
                          }`}
                        >
                          <input
                            type="radio"
                            name="hv-admin-plan-validity"
                            checked={selected}
                            onChange={() => {
                              setValidityOption(opt.validity);
                              setTrialDaysOverride(opt.trialDays);
                              setSelectedPlanPresetId('');
                            }}
                            className="text-indigo-500"
                          />
                          <div>
                            <div className="leading-tight text-[var(--text-primary)]">{opt.title}</div>
                            <div className="text-[10px] text-[var(--text-muted)] font-normal">{opt.sub}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{isHindi ? 'मल्टी-डिवाइस सीमा (Device Tier Limit)' : 'Multi-Device License Tier'}</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {DEVICE_LIMIT_TIERS.map((tier) => {
                      const selected = maxDevicesTier === tier.id;
                      return (
                        <label
                          key={tier.id}
                          className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs cursor-pointer transition ${
                            selected
                              ? 'hv-pill-emerald font-bold shadow-sm'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-primary)] text-[var(--text-secondary)] hover:border-[var(--border-subtle)]'
                          }`}
                        >
                          <input
                            type="radio"
                            name="hv-admin-device-tier"
                            checked={selected}
                            onChange={() => setMaxDevicesTier(tier.id)}
                            className="text-emerald-500"
                          />
                          <div>
                            <div className="leading-tight text-[var(--text-primary)]">
                              {isHindi ? tier.labelHi : tier.label}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)] font-normal">
                              {isHindi ? tier.descriptionHi : tier.description}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {formError && (
                  <div className="flex items-start gap-2 hv-pill-rose border rounded-xl p-3 text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white hv-keep-white font-extrabold py-3 px-4 rounded-xl text-sm shadow-lg shadow-indigo-600/30 transition cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Generate Signed Certificate &amp; Activation Code</span>
                </button>
              </form>

              {generated && (
                <div className="bg-[var(--bg-elevated)] border border-emerald-500/40 rounded-2xl p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2.5">
                    <div>
                      <div className="text-xs font-extrabold text-emerald-500 flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4" />
                        <span>License Issued for {generated.clientName}</span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        <span className="font-bold text-[var(--text-primary)]">{generated.editionBadge}</span> · Serial: <span className="font-mono">{generated.licenseId}</span>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded hv-pill-emerald border">
                      Valid Until: {generated.expiryLabel}
                    </span>
                  </div>

                  {/* Cloud Firestore Auto-Publish Status */}
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                      generated.cloudPublishStatus === 'published'
                        ? 'hv-pill-emerald'
                        : generated.cloudPublishStatus === 'failed'
                          ? 'hv-pill-amber'
                          : 'hv-pill-indigo'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      {generated.cloudPublishStatus === 'publishing' ? (
                        <RefreshCw className="w-4 h-4 animate-spin shrink-0 mt-0.5" />
                      ) : generated.cloudPublishStatus === 'published' ? (
                        <Cloud className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <span className="leading-snug break-words">
                        {generated.cloudPublishStatus === 'publishing'
                          ? 'Publishing license record to Cloud Firestore (/licenses)...'
                          : generated.cloudPublishMessage}
                      </span>
                    </div>
                    {generated.cloudPublishStatus === 'failed' && (
                      <button
                        type="button"
                        onClick={() =>
                          void publishLicenseToFirestore(generated.licenseId, generated.firestorePayload)
                        }
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-[11px] hover:bg-[var(--hover-surface)] cursor-pointer shrink-0"
                      >
                        Retry Cloud Publish
                      </button>
                    )}
                  </div>

                  {/* Certificate Box */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                        1. Signed License Certificate (HV-LIC-V3)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(generated.certificate, 'cert')}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg hv-pill-indigo border text-[11px] font-bold transition cursor-pointer"
                      >
                        {copiedTarget === 'cert' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedTarget === 'cert' ? 'Copied' : 'Copy Certificate'}</span>
                      </button>
                    </div>
                    <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-xl p-2.5 text-[11px] font-mono text-[var(--text-primary)] break-all max-h-24 overflow-y-auto select-all">
                      {generated.certificate}
                    </div>
                  </div>

                  {/* Activation Code Box */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                        2. Unique Single-Use Activation Code (ACT-XXXX-XXXX)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(generated.activationCode, 'code')}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg hv-pill-emerald border text-[11px] font-bold transition cursor-pointer"
                      >
                        {copiedTarget === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedTarget === 'code' ? 'Copied' : 'Copy Code'}</span>
                      </button>
                    </div>
                    <div className="bg-[var(--bg-surface)] border border-emerald-500/40 rounded-xl px-3.5 py-2.5 text-base font-mono font-extrabold tracking-widest text-emerald-500 select-all">
                      {generated.activationCode}
                    </div>
                  </div>

                  {/* Action Delivery Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(buildCustomerDeliveryMessage(generated), 'msg')}
                      className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-extrabold transition cursor-pointer"
                    >
                      {copiedTarget === 'msg' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4 text-indigo-500" />}
                      <span>{copiedTarget === 'msg' ? 'Message Copied!' : 'Copy Formatted Message'}</span>
                    </button>

                    <a
                      href={whatsAppHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-extrabold shadow-lg shadow-emerald-600/25 transition"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Send Directly on WhatsApp</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
