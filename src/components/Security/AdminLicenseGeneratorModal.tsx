import React, { useState, useEffect } from 'react';
import nacl from 'tweetnacl';
import {
  ShieldCheck,
  KeyRound,
  Lock,
  Unlock,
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

interface AdminLicenseGeneratorModalProps {
  isOpen: boolean;
  isHindi?: boolean;
  onClose: () => void;
  prefillHwid?: string;
  prefillOwnerName?: string;
  prefillWhatsapp?: string;
}

interface GeneratedLicenseBundle {
  certificate: string;
  activationCode: string;
  licenseId: string;
  clientName: string;
  hwid: string;
  edition: LicenseEdition;
  validity: LicenseValidity;
  maxDevices: 1 | 3 | 5;
  editionBadge: string;
  planLabel: string;
  expiryLabel: string;
  issuedAtIso: string;
}

const SESSION_PRIVATE_KEY_STORAGE = 'hv_super_admin_signing_key_session';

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

function parseEd25519PrivateKey(rawInput: string): nacl.SignKeyPair {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Please paste your Master LICENSE_PRIVATE_KEY.');
  }

  // Hex 64 (32-byte seed) or Hex 128 (64-byte secretKey)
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

  // Base64 / Base64Url 32-byte seed or 64-byte secretKey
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
}) => {
  // Never run inside Desktop Electron runtime
  const isElectronRuntime =
    isElectronDesktopRuntime() ||
    (typeof window !== 'undefined' && Boolean((window as any).electronAPI));

  const expectedPublicKeyB64 = getConfiguredPublicKeyB64();

  const [privateKeyInput, setPrivateKeyInput] = useState('');
  const [showPrivateKey, setShowPrivateKey] = useState(false);
  const [rememberInSession, setRememberInSession] = useState(true);
  const [unlockedKeyPair, setUnlockedKeyPair] = useState<nacl.SignKeyPair | null>(null);
  const [unlockError, setUnlockError] = useState('');

  // License generation form state
  const [hwidInput, setHwidInput] = useState('');
  const [ownerName, setOwnerName] = useState(prefillOwnerName?.trim() || 'HisabVeda Infotech');
  const [whatsappNumber, setWhatsappNumber] = useState(prefillWhatsapp?.trim() || '918109955303');
  const [edition, setEdition] = useState<LicenseEdition>('BUSINESS');
  const [maxDevicesTier, setMaxDevicesTier] = useState<1 | 3 | 5>(3);
  const [validityOption, setValidityOption] = useState<LicenseValidity>('LIFETIME');
  const [formError, setFormError] = useState('');

  // Generated result + copy feedback
  const [generated, setGenerated] = useState<GeneratedLicenseBundle | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'cert' | 'code' | 'msg' | null>(null);
  const [modalTab, setModalTab] = useState<'generator' | 'leads' | 'manager'>('generator');

  useEffect(() => {
    if (!isOpen) return;
    if (prefillHwid) setHwidInput(prefillHwid.trim().toUpperCase());
    if (prefillOwnerName) {
      setOwnerName(prefillOwnerName.trim());
    } else if (!ownerName.trim() || ownerName.trim() === 'HisabVeda Technologies & Trading Pvt Ltd') {
      setOwnerName('HisabVeda Infotech');
    }
    if (prefillWhatsapp) setWhatsappNumber(prefillWhatsapp.trim());
  }, [isOpen, prefillHwid, prefillOwnerName, prefillWhatsapp]);

  // Restore session-scoped key ONLY from sessionStorage if valid against hardcoded public key
  useEffect(() => {
    if (!isOpen || isElectronRuntime) return;
    try {
      const savedSessionKey = sessionStorage.getItem(SESSION_PRIVATE_KEY_STORAGE);
      if (savedSessionKey) {
        const kp = parseEd25519PrivateKey(savedSessionKey);
        if (bytesToBase64(kp.publicKey) === expectedPublicKeyB64) {
          setUnlockedKeyPair(kp);
          setPrivateKeyInput(savedSessionKey);
          setUnlockError('');
        } else {
          sessionStorage.removeItem(SESSION_PRIVATE_KEY_STORAGE);
        }
      }
    } catch {
      try {
        sessionStorage.removeItem(SESSION_PRIVATE_KEY_STORAGE);
      } catch {
        // ignore storage errors
      }
    }
  }, [isOpen, isElectronRuntime, expectedPublicKeyB64]);

  if (!isOpen || isElectronRuntime) return null;

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    try {
      const kp = parseEd25519PrivateKey(privateKeyInput);
      const derivedPublicB64 = bytesToBase64(kp.publicKey);
      if (derivedPublicB64 !== expectedPublicKeyB64) {
        setUnlockError(
          isHindi
            ? 'प्राइवेट कुंजी इस ऐप की LICENSE_PUBLIC_KEY से मेल नहीं खाती। कृपया सही Master LICENSE_PRIVATE_KEY दर्ज करें।'
            : 'This private key does not match the configured LICENSE_PUBLIC_KEY in this build.'
        );
        return;
      }

      if (rememberInSession) {
        try {
          sessionStorage.setItem(SESSION_PRIVATE_KEY_STORAGE, privateKeyInput.trim());
        } catch {
          // ignore sessionStorage quota errors
        }
      } else {
        try {
          sessionStorage.removeItem(SESSION_PRIVATE_KEY_STORAGE);
        } catch {
          // ignore
        }
      }
      setUnlockedKeyPair(kp);
    } catch (err: any) {
      setUnlockError(err?.message || 'Invalid LICENSE_PRIVATE_KEY format.');
    }
  };

  const handleLockGenerator = () => {
    setUnlockedKeyPair(null);
    setPrivateKeyInput('');
    setGenerated(null);
    setUnlockError('');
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

  const handleGenerateLicense = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!unlockedKeyPair) {
      setFormError('Generator is locked. Unlock with Master LICENSE_PRIVATE_KEY first.');
      return;
    }

    const cleanHwid = hwidInput.trim().toUpperCase();
    const cleanOwner = ownerName.trim();
    if (!cleanHwid || !isValidMachineIdFormat(cleanHwid)) {
      setFormError(
        isHindi
          ? 'कृपया ग्राहक का मान्य Machine ID (HV-HWID-... या HV-MOB-... या ANY_HARDWARE_ID) दर्ज करें।'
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
    const editionBadge = formatLicenseEditionBadge(edition, validityOption, false);

    const nowMs = Date.now();
    const expiresAtMs =
      validityMeta.validityDays >= 9999
        ? Date.UTC(2099, 11, 31, 23, 59, 59, 999)
        : nowMs + validityMeta.validityDays * 86400000;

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

    // Self-verify strictly against client validator before presenting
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
        `Self-verification failed: ${verifyCheck.message || 'Invalid signature'}. Check that your LICENSE_PRIVATE_KEY matches this build.`
      );
      return;
    }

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
      expiryLabel:
        validityMeta.validityDays >= 9999
          ? 'Lifetime (31 Dec 2099)'
          : new Date(expiresAtMs).toISOString().split('T')[0],
      issuedAtIso: new Date(nowMs).toISOString(),
    });
  };

  const buildCustomerDeliveryMessage = (item: GeneratedLicenseBundle) =>
    [
      `🎉 *HisabVeda ERP Commercial License Activated*`,
      ``,
      `*Business / Owner:* ${item.clientName}`,
      `*Edition & Plan:* ${item.editionBadge} (${item.maxDevices === 1 ? '1 Device' : `Up to ${item.maxDevices} Devices`})`,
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
      // ignore clipboard errors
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
                  Web Admin Only
                </span>
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Ed25519 Offline-Verified Dual-Layer Licensing (HV-LIC-V3 + ACT-XXXX-XXXX)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {unlockedKeyPair && (
              <button
                type="button"
                onClick={handleLockGenerator}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl hv-pill-rose border text-xs font-bold transition cursor-pointer"
                title="Clear private key from memory & sessionStorage"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock Key</span>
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

        {/* Modal Mode Tabs (Web Super Admin Only) */}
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
                setFormError('');
                setModalTab('generator');
              }}
            />
          ) : !unlockedKeyPair ? (
            /* STEP 1: STRICT PRIVATE KEY UNLOCK GATE */
            <form onSubmit={handleUnlock} className="space-y-4">
              <div className="hv-pill-amber border rounded-2xl p-4 text-xs space-y-1.5">
                <div className="font-bold flex items-center gap-2">
                  <Lock className="w-4 h-4" />
                  <span>Master Signing Key Required (Zero Keys Stored in Code)</span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  Paste your existing Ed25519 <code className="font-mono font-bold">LICENSE_PRIVATE_KEY</code> that matches this app&apos;s verified Public Key (<code className="font-mono text-[11px] break-all">{expectedPublicKeyB64}</code>).
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                  Master LICENSE_PRIVATE_KEY (Base64 / Hex)
                </label>
                <div className="relative">
                  <input
                    type={showPrivateKey ? 'text' : 'password'}
                    value={privateKeyInput}
                    onChange={(e) => {
                      setPrivateKeyInput(e.target.value);
                      setUnlockError('');
                    }}
                    placeholder="Paste your 64-byte or 32-byte Ed25519 Private Key..."
                    className="w-full hv-input border rounded-xl px-3.5 py-2.5 pr-10 text-xs font-mono outline-none focus:border-indigo-500"
                    autoComplete="off"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPrivateKey((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
                    title={showPrivateKey ? 'Hide key' : 'Show key'}
                  >
                    {showPrivateKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberInSession}
                  onChange={(e) => setRememberInSession(e.target.checked)}
                  className="rounded border-[var(--border-subtle)] text-indigo-500"
                />
                <span>Remember in <code className="font-mono text-indigo-500 font-bold">sessionStorage</code> only until this browser tab closes</span>
              </label>

              {unlockError && (
                <div className="flex items-start gap-2 hv-pill-rose border rounded-xl p-3 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{unlockError}</span>
                </div>
              )}

              <button
                type="submit"
                className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-extrabold py-2.5 px-4 rounded-xl text-sm shadow-lg shadow-indigo-600/30 transition cursor-pointer"
              >
                <Unlock className="w-4 h-4" />
                <span>Verify Key &amp; Unlock License Generator</span>
              </button>
            </form>
          ) : (
            /* STEP 2: UNLOCKED LICENSE GENERATION FORM */
            <div className="space-y-5">
              <div className="flex items-center justify-between hv-pill-emerald border rounded-xl px-3.5 py-2 text-xs">
                <span className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Signing Key Verified Against Public Key</span>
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
                    <Layers className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{isHindi ? 'एडिशन चुनें (Select Edition)' : 'Select Edition'}</span>
                  </label>
                  <select
                    value={edition}
                    onChange={(e) => {
                      const nextEd = e.target.value as LicenseEdition;
                      setEdition(nextEd);
                      if (nextEd === 'ENTERPRISE') {
                        setMaxDevicesTier(5);
                      } else if (nextEd === 'BUSINESS' && maxDevicesTier === 1) {
                        setMaxDevicesTier(3);
                      } else if (nextEd === 'STARTER') {
                        setMaxDevicesTier(1);
                      }
                    }}
                    className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs font-semibold outline-none cursor-pointer"
                  >
                    <option value="STARTER">
                      Starter Edition (1 User / 1 Company Profile)
                    </option>
                    <option value="BUSINESS">
                      Business Pro Edition (Unlimited Companies &amp; Multi-Counter Sync, AI Scanner, Payroll, E-Way Bill)
                    </option>
                    <option value="ENTERPRISE">
                      CA &amp; Enterprise Suite (All Pro features + Multi-Device Live Sync, Unlimited Client Books, TDS/2B Matching)
                    </option>
                  </select>
                  <div className="mt-1.5 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong className="text-[var(--text-primary)]">{LICENSE_EDITION_METADATA[edition].label}:</strong>{' '}
                      {isHindi ? LICENSE_EDITION_METADATA[edition].summaryHi : LICENSE_EDITION_METADATA[edition].summary}
                    </span>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded hv-pill-indigo border">
                      {LICENSE_EDITION_METADATA[edition].mode === 'SINGLE_USER'
                        ? '1 User · 1 Company'
                        : edition === 'ENTERPRISE'
                          ? 'Unlimited Seats & Books'
                          : `Up to ${LICENSE_EDITION_METADATA[edition].maxSeats} Counters`}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-amber-500" />
                    <span>{isHindi ? 'लाइसेंस वैधता (License Validity)' : 'License Validity'}</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        { id: 'TRIAL', title: '7-Day Trial', sub: '7 Days Evaluation' },
                        { id: 'ANNUAL', title: 'Annual License (1 Year)', sub: '365 Days Commercial' },
                        { id: 'LIFETIME', title: 'Lifetime License (One-Time)', sub: 'Perpetual Validity' },
                      ] as const
                    ).map((opt) => {
                      const selected = validityOption === opt.id;
                      return (
                        <label
                          key={opt.id}
                          className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs cursor-pointer transition ${
                            selected
                              ? 'hv-pill-indigo font-bold shadow-sm'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-primary)] text-[var(--text-secondary)] hover:border-[var(--border-subtle)]'
                          }`}
                        >
                          <input
                            type="radio"
                            name="hv-admin-plan-validity"
                            checked={selected}
                            onChange={() => setValidityOption(opt.id)}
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
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
