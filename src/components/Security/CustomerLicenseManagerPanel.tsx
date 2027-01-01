import React, { useState, useEffect, useCallback } from 'react';
import nacl from 'tweetnacl';
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Cpu,
  Smartphone,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Trash2,
  Lock,
  Unlock,
  User,
  Clock,
  ShieldAlert,
  BellRing,
  CalendarClock,
  X,
} from 'lucide-react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import { resolveApiUrl } from '../../utils/apiBase';
import {
  base64ToBytes,
  bytesToBase64,
  getConfiguredPublicKeyB64,
  utf8ToBytes,
} from '../../utils/license';
import {
  AdminCloudLicenseItem,
  listAllLicensesForAdmin,
  approveLicenseDeviceResetAsAdmin,
} from '../../utils/cloudSync';
import {
  CustomerDeviceUserRecord,
  listAdminDeviceAlerts,
  listCustomerDeviceUsersForAdmin,
  resetCustomerDeviceLockAsAdmin,
} from '../../utils/deviceLock';
import { AdminDeviceAlertNotification } from '../../types';

const SESSION_PRIVATE_KEY_STORAGE = 'hv_super_admin_signing_key_session';
const LOCAL_TRIAL_EXTENSIONS_STORAGE_KEY = 'hv_admin_customer_trial_extensions_v1';

interface StoredTrialExtensionEntry {
  uid: string;
  ownerEmail?: string;
  ownerName: string;
  trialEndsAt: string;
  trialEndsAtMs: number;
  expiresAt: string;
  expiresAtMs: number;
  extendedAtIso: string;
  cloudLicenseSynced?: boolean;
}

function readLocalTrialExtensions(): Record<string, StoredTrialExtensionEntry> {
  try {
    const raw = window.localStorage.getItem(LOCAL_TRIAL_EXTENSIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalTrialExtension(entry: StoredTrialExtensionEntry): void {
  try {
    const map = readLocalTrialExtensions();
    map[entry.uid] = entry;
    window.localStorage.setItem(LOCAL_TRIAL_EXTENSIONS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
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

function parseSessionEd25519Key(rawInput: string): nacl.SignKeyPair | null {
  try {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;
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
    if (bytes.length === 32) return nacl.sign.keyPair.fromSeed(bytes);
    if (bytes.length === 64) return nacl.sign.keyPair.fromSecretKey(bytes);
    return null;
  } catch {
    return null;
  }
}

interface CustomerLicenseManagerPanelProps {
  isHindi?: boolean;
  onIssueLicenseForLead?: (prefill: {
    hwid?: string;
    ownerName?: string;
    whatsapp?: string;
    email?: string;
    uid?: string;
  }) => void;
  onAlertsCountChange?: (unreadCount: number) => void;
}

export const CustomerLicenseManagerPanel: React.FC<CustomerLicenseManagerPanelProps> = ({
  isHindi = false,
  onIssueLicenseForLead,
  onAlertsCountChange,
}) => {
  const [licenses, setLicenses] = useState<AdminCloudLicenseItem[]>([]);
  const [customerUsers, setCustomerUsers] = useState<CustomerDeviceUserRecord[]>([]);
  const [deviceAlerts, setDeviceAlerts] = useState<AdminDeviceAlertNotification[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [resetReason, setResetReason] = useState<string>(
    'Official Device & Mobile Reset by Super Admin (Support Request)'
  );
  const [clearMobile, setClearMobile] = useState<boolean>(true);
  const [actionStatus, setActionStatus] = useState<{
    id: string;
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [userResetStatus, setUserResetStatus] = useState<{
    uid: string;
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [resettingUid, setResettingUid] = useState<string | null>(null);
  const [extendingTrialUid, setExtendingTrialUid] = useState<string | null>(null);
  const [trialExtensions, setTrialExtensions] = useState<Record<string, StoredTrialExtensionEntry>>(() =>
    typeof window !== 'undefined' ? readLocalTrialExtensions() : {}
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmResetUid, setConfirmResetUid] = useState<string | null>(null);
  const [confirmResetLicId, setConfirmResetLicId] = useState<string | null>(null);

  const loadAllRegistryData = useCallback(async () => {
    setLoading(true);
    try {
      const [licList, usersList, alertsList] = await Promise.all([
        listAllLicensesForAdmin().catch(() => []),
        listCustomerDeviceUsersForAdmin().catch(() => []),
        listAdminDeviceAlerts().catch(() => []),
      ]);
      setLicenses(licList);
      setCustomerUsers(usersList);
      setDeviceAlerts(alertsList);
      const unreadCount = alertsList.filter((a) => a.status === 'UNREAD').length;
      const activeUserAlerts = usersList.filter((u) => u.deviceMismatchAlert).length;
      onAlertsCountChange?.(Math.max(unreadCount, activeUserAlerts));
    } finally {
      setLoading(false);
    }
  }, [onAlertsCountChange]);

  useEffect(() => {
    void loadAllRegistryData();
  }, [loadAllRegistryData]);

  const unreadAlerts = deviceAlerts.filter((a) => a.status === 'UNREAD');
  const activeMismatchUsers = customerUsers.filter((u) => u.deviceMismatchAlert);
  const totalMismatchAlertCount = Math.max(unreadAlerts.length, activeMismatchUsers.length);

  const q = searchQuery.trim().toLowerCase();

  const filteredCustomers = customerUsers.filter((u) => {
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.businessName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.phone.toLowerCase().includes(q) ||
      u.hardwareId.toLowerCase().includes(q) ||
      u.deviceModel.toLowerCase().includes(q) ||
      u.deviceMismatchAttemptId.toLowerCase().includes(q)
    );
  });

  const filteredLicenses = licenses.filter((lic) => {
    if (!q) return true;
    return (
      lic.registeredOwner.toLowerCase().includes(q) ||
      lic.licenseSerial.toLowerCase().includes(q) ||
      (lic.ownerEmail || '').toLowerCase().includes(q) ||
      (lic.ownerPhone || '').includes(q) ||
      (lic.boundMobile || '').includes(q) ||
      lic.boundDevices.some((m) => m.toLowerCase().includes(q))
    );
  });

  const handleResetCustomerDeviceLock = async (uid: string, displayLabel: string) => {
    setResettingUid(uid);
    setConfirmResetUid(null);
    setUserResetStatus(null);
    try {
      await resetCustomerDeviceLockAsAdmin(uid);
      setUserResetStatus({
        uid,
        type: 'success',
        text: isHindi
          ? `✅ "${displayLabel}" का डिवाइस लॉक रीसेट कर दिया गया! ग्राहक अब अपने नए डिवाइस से लॉगिन कर सकता है।`
          : `✅ Device lock reset for "${displayLabel}"! The customer can now sign in and bind their new device.`,
      });
      await loadAllRegistryData();
    } catch (err: any) {
      setUserResetStatus({
        uid,
        type: 'error',
        text: err?.message || 'Failed to reset customer device lock.',
      });
    } finally {
      setResettingUid(null);
    }
  };

  const handleExecuteReset = async (lic: AdminCloudLicenseItem) => {
    setProcessingId(lic.id);
    setConfirmResetLicId(null);
    setActionStatus(null);
    try {
      await approveLicenseDeviceResetAsAdmin({
        licenseId: lic.id,
        resetReason,
        clearBoundMobile: clearMobile,
        adminIdentity: 'shailendrabanwar@gmail.com',
      });
      setActionStatus({
        id: lic.id,
        type: 'success',
        text: isHindi
          ? '✅ डिवाइस रिसेट सफल! पुराने बाइंडिंग व revoked IDs साफ़ हो गए और license_version अपडेट हो गया — ग्राहक अब पुनः सक्रिय कर सकता है।'
          : '✅ Device reset successful! Bound devices and revoked HWIDs cleared, version incremented — customer can now reactivate.',
      });
      await loadAllRegistryData();
    } catch (err: any) {
      setActionStatus({
        id: lic.id,
        type: 'error',
        text: err?.message || 'Failed to execute device reset.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleExtendTrial15Days = async (customer: CustomerDeviceUserRecord) => {
    const displayLabel = (customer.businessName || customer.name || 'Customer').trim();
    setExtendingTrialUid(customer.id);
    setUserResetStatus(null);
    try {
      const nowMs = Date.now();
      const extendedUntilMs = nowMs + 15 * 86400000;
      const extendedUntilIso = new Date(extendedUntilMs).toISOString();
      const nowIso = new Date(nowMs).toISOString();

      let idToken: string | null = null;
      try {
        idToken = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      } catch {
        idToken = null;
      }

      // 1. Update any existing cloud license records matching this customer in Firestore
      const normEmail = (customer.email || '').trim().toLowerCase();
      const normPhone10 = (customer.phone || '').replace(/\D/g, '').slice(-10);
      const normHwid = (customer.hardwareId || '').trim().toUpperCase();
      const matchingLicenses = licenses.filter(
        (lic) =>
          lic.ownerUid === customer.id ||
          (normEmail && (lic.ownerEmail || '').trim().toLowerCase() === normEmail) ||
          (normPhone10 && (lic.ownerPhone || '').replace(/\D/g, '').slice(-10) === normPhone10) ||
          (normHwid && lic.boundDevices.some((d) => d.trim().toUpperCase() === normHwid))
      );

      let cloudLicenseSynced = false;

      if (matchingLicenses.length > 0) {
        const sortedMatches = [...matchingLicenses].sort((a, b) => {
          const ta = a.updatedAtIso ? Date.parse(a.updatedAtIso) : a.activatedAt || 0;
          const tb = b.updatedAtIso ? Date.parse(b.updatedAtIso) : b.activatedAt || 0;
          return tb - ta;
        });
        const latestLicense = sortedMatches[0];
        try {
          await updateDoc(doc(db, 'licenses', latestLicense.id), {
            status: 'ACTIVE',
            expiresAtMs: extendedUntilMs,
            expiresAtIso: extendedUntilIso,
            revokedMachineIds: [],
            boundDevices: normHwid ? [normHwid] : [],
            updatedAtMs: nowMs,
            updatedAtIso: nowIso,
          });
          cloudLicenseSynced = true;
        } catch {
          // Non-fatal if rules restrict or offline
        }
      } else {
        // 2. Only create a fresh 15-day Trial Extension HV-LIC-V3 record in Firestore /licenses
        //    when the customer has no existing license document yet.
        let signedTrialCert = '';
        const targetHwid = normHwid || 'ANY_HARDWARE_ID';
        const licenseId = `lic_trial15_${customer.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20)}_${nowMs}`;

        try {
          const sessionKey = window.sessionStorage.getItem(SESSION_PRIVATE_KEY_STORAGE) || '';
          const kp = sessionKey ? parseSessionEd25519Key(sessionKey) : null;
          if (kp && bytesToBase64(kp.publicKey) === getConfiguredPublicKeyB64()) {
            const payload = {
              v: 3,
              app: 'HISABVEDA_ERP',
              licenseId,
              clientName: displayLabel,
              gstinOrReg: 'UNREGISTERED',
              hwid: targetHwid,
              plan: 'TRIAL',
              edition: 'BUSINESS',
              validity: 'TRIAL',
              mode: 'MULTI_USER',
              maxSeats: 5,
              maxDevices: 3,
              issuedAtMs: nowMs,
              expiresAtMs: extendedUntilMs,
              serverTimeMs: nowMs,
              nonce: randomHexBytes(12),
            };
            const payloadB64Url = toBase64Url(utf8ToBytes(JSON.stringify(payload)));
            const unsignedToken = `HV-LIC-V3.${payloadB64Url}`;
            const sigBytes = nacl.sign.detached(utf8ToBytes(unsignedToken), kp.secretKey);
            signedTrialCert = `${unsignedToken}.${toBase64Url(sigBytes)}`;
          }
        } catch {
          signedTrialCert = '';
        }

        if (!signedTrialCert) {
          try {
            const issueRes = await fetch(resolveApiUrl('/api/license/issue'), {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
              },
              body: JSON.stringify({
                clientName: displayLabel,
                hwid: targetHwid,
                plan: 'TRIAL',
                edition: 'BUSINESS',
                validity: 'TRIAL',
                mode: 'MULTI_USER',
                maxSeats: 5,
                maxDevices: 3,
                validityDays: 15,
              }),
            });
            if (issueRes.ok) {
              const issueJson = await issueRes.json();
              if (typeof issueJson?.certificate === 'string' && issueJson.certificate.startsWith('HV-LIC-V3.')) {
                signedTrialCert = issueJson.certificate;
              }
            }
          } catch {
            // Graceful fallback when server signing key is not configured
          }
        }

        if (signedTrialCert) {
          try {
            const trialDocPayload: Record<string, any> = {
              id: licenseId,
              ownerUid: customer.id,
              licenseSerial: licenseId,
              licenseKey: signedTrialCert,
              ed25519Certificate: signedTrialCert,
              registeredOwner: displayLabel.slice(0, 160),
              machineFingerprintHash: targetHwid.slice(0, 128),
              planTier: 'BUSINESS_PRO',
              licenseType: 'TRIAL',
              licenseEdition: 'BUSINESS',
              licenseValidity: 'TRIAL',
              licenseMode: 'MULTI_USER',
              status: 'ACTIVE',
              maxDevices: 3,
              maxSeats: 5,
              boundDevices: normHwid ? [normHwid] : [],
              revokedMachineIds: [],
              ...(customer.email ? { ownerEmail: customer.email.trim().toLowerCase().slice(0, 200) } : {}),
              ...(customer.phone ? { ownerPhone: customer.phone.trim().slice(0, 30) } : {}),
              ...(customer.companyId ? { companyId: customer.companyId.slice(0, 140) } : {}),
              trialStartDate: nowIso.slice(0, 40),
              activatedAtIso: nowIso.slice(0, 40),
              activatedAt: nowMs,
              issuedAtMs: nowMs,
              expiresAtMs: extendedUntilMs,
              expiresAtIso: extendedUntilIso.slice(0, 40),
              updatedAtMs: nowMs,
              updatedAtIso: nowIso.slice(0, 40),
            };
            await setDoc(doc(db, 'licenses', licenseId), trialDocPayload);
            cloudLicenseSynced = true;
          } catch {
            // Fallback cleanly if permission denied
          }
        }
      }

      // 3. Best-effort Firestore update on /users/{uid} (gracefully ignore permission rules restriction)
      try {
        await updateDoc(doc(db, 'users', customer.id), {
          trialEndsAt: extendedUntilIso,
          trialEndsAtMs: extendedUntilMs,
          expiresAt: extendedUntilIso,
          expiresAtMs: extendedUntilMs,
          updatedAtMs: nowMs,
          updatedAtIso: nowIso,
        });
      } catch {
        // Gracefully fall back to backend/local state on Missing or insufficient permissions
      }

      // 4. Sync trial extension to backend endpoint (non-blocking)
      try {
        await fetch(resolveApiUrl('/api/admin/customer-trial'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            uid: customer.id,
            ownerName: displayLabel,
            email: customer.email,
            phone: customer.phone,
            hwid: normHwid,
            extendDays: 15,
            trialEndsAt: extendedUntilIso,
            trialEndsAtMs: extendedUntilMs,
            expiresAt: extendedUntilIso,
            expiresAtMs: extendedUntilMs,
          }),
        });
      } catch {
        // Backend fallback optional
      }

      // 5. Persist locally and update live React state
      const entry: StoredTrialExtensionEntry = {
        uid: customer.id,
        ...(normEmail ? { ownerEmail: normEmail } : {}),
        ownerName: displayLabel,
        trialEndsAt: extendedUntilIso,
        trialEndsAtMs: extendedUntilMs,
        expiresAt: extendedUntilIso,
        expiresAtMs: extendedUntilMs,
        extendedAtIso: nowIso,
        cloudLicenseSynced,
      };
      writeLocalTrialExtension(entry);
      setTrialExtensions((prev) => ({ ...prev, [customer.id]: entry }));

      const confirmationText = `Trial extended by 15 days for ${displayLabel}`;
      setToastMessage(confirmationText);
      window.setTimeout(() => {
        setToastMessage((curr) => (curr === confirmationText ? null : curr));
      }, 5000);

      setUserResetStatus({
        uid: customer.id,
        type: 'success',
        text: `${confirmationText} (Valid until ${extendedUntilIso.split('T')[0]}${cloudLicenseSynced ? ' · Cloud Auto-Unlock Active' : ''})`,
      });
      await loadAllRegistryData();
    } catch (err: any) {
      setUserResetStatus({
        uid: customer.id,
        type: 'error',
        text: err?.message || 'Failed to extend trial.',
      });
    } finally {
      setExtendingTrialUid(null);
    }
  };

  const lockedCustomersCount = customerUsers.filter((u) => Boolean(u.hardwareId)).length;

  return (
    <div className="space-y-5 text-xs">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-[110] flex items-center gap-2.5 bg-emerald-600 text-white px-4 py-3 rounded-2xl shadow-xl border border-emerald-400/50 text-xs font-extrabold"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-1 p-0.5 rounded-lg hover:bg-emerald-500 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--bg-elevated)] p-4 rounded-2xl border border-[var(--border-primary)]">
        <div>
          <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-500 shrink-0" />
            <span>Customer Hardware Locks, Activity &amp; License Manager</span>
            {totalMismatchAlertCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold animate-pulse">
                {totalMismatchAlertCount} New Device Alert{totalMismatchAlertCount > 1 ? 's' : ''}
              </span>
            )}
          </h3>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {isHindi
              ? 'ग्राहकों के बाउंड हार्डवेयर ID, अंतिम लॉगिन समय, नए डिवाइस अलर्ट और 1-क्लिक डिवाइस लॉक रीसेट प्रबंधित करें।'
              : 'Monitor bound Hardware IDs, last login timestamps, unauthorized device alerts, and 1-click Admin Device Lock Resets.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAllRegistryData()}
          className="px-3.5 py-2 rounded-xl hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Live Status</span>
        </button>
      </div>

      {/* Live KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3">
          <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
            Registered Customers
          </div>
          <div className="text-lg font-extrabold text-[var(--text-primary)] mt-0.5 tabular-nums">
            {customerUsers.length}
          </div>
        </div>
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3">
          <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
            Active Hardware Locks
          </div>
          <div className="text-lg font-extrabold text-emerald-500 mt-0.5 tabular-nums">
            {lockedCustomersCount}
          </div>
        </div>
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3">
          <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
            New Device Alerts
          </div>
          <div
            className={`text-lg font-extrabold mt-0.5 tabular-nums ${
              totalMismatchAlertCount > 0 ? 'text-rose-500' : 'text-[var(--text-primary)]'
            }`}
          >
            {totalMismatchAlertCount}
          </div>
        </div>
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3">
          <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
            Cloud HV-LIC-V3 Keys
          </div>
          <div className="text-lg font-extrabold text-indigo-500 mt-0.5 tabular-nums">
            {licenses.length}
          </div>
        </div>
      </div>

      {/* Unread New Device Mismatch Alerts Banner */}
      {(unreadAlerts.length > 0 || activeMismatchUsers.length > 0) && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-300 font-extrabold text-xs sm:text-sm">
              <BellRing className="w-4 h-4 shrink-0" />
              <span>
                Active Unrecognized Device Login Alerts ({totalMismatchAlertCount})
              </span>
            </div>
            <span className="text-[10px] font-mono uppercase text-rose-600 dark:text-rose-300 font-bold">
              Admin Action Required
            </span>
          </div>

          <div className="space-y-2">
            {activeMismatchUsers.map((u) => (
              <div
                key={`alert_user_${u.id}`}
                className="bg-[var(--bg-surface)] border border-rose-500/30 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-extrabold uppercase flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3" />
                      <span>New Device Alert</span>
                    </span>
                    <span className="font-extrabold text-[var(--text-primary)] text-xs truncate">
                      {u.businessName || u.name}
                    </span>
                    {u.phone && (
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {u.phone}
                      </span>
                    )}
                    {u.email && (
                      <span className="font-mono text-[11px] text-[var(--text-muted)] truncate">
                        {u.email}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] font-mono flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      Registered ID: <strong className="text-amber-500">{u.hardwareId || 'None'}</strong>
                    </span>
                    <span>
                      Attempted ID:{' '}
                      <strong className="text-rose-500">
                        {u.deviceMismatchAttemptId || 'Unknown'}
                      </strong>{' '}
                      {u.deviceMismatchAttemptModel ? `(${u.deviceMismatchAttemptModel})` : ''}
                    </span>
                    {u.deviceMismatchAt && <span>Detected: {u.deviceMismatchAt}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {confirmResetUid === u.id ? (
                    <>
                      <button
                        type="button"
                        disabled={resettingUid === u.id}
                        onClick={() =>
                          void handleResetCustomerDeviceLock(u.id, u.businessName || u.name)
                        }
                        className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-[11px] cursor-pointer"
                      >
                        {resettingUid === u.id ? 'Resetting...' : 'Confirm Reset Lock'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetUid(null)}
                        className="px-2.5 py-1.5 rounded-xl hv-surface border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold text-[11px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmResetUid(u.id)}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Reset Device Lock</span>
                    </button>
                  )}
                </div>
              </div>
            ))}

            {activeMismatchUsers.length === 0 &&
              unreadAlerts.slice(0, 5).map((al) => (
                <div
                  key={al.id}
                  className="bg-[var(--bg-surface)] border border-rose-500/30 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-0.5 text-[11px]">
                    <div className="font-bold text-[var(--text-primary)]">
                      {al.businessName || al.customerName} ({al.phone || al.ownerEmail})
                    </div>
                    <div className="text-[var(--text-secondary)]">{al.message}</div>
                  </div>
                  <button
                    type="button"
                    disabled={resettingUid === al.ownerUid}
                    onClick={() =>
                      void handleResetCustomerDeviceLock(
                        al.ownerUid,
                        al.businessName || al.customerName
                      )
                    }
                    className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Reset Device Lock</span>
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Search & Reason Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by customer name, email, mobile, Hardware ID, or license..."
            className="w-full hv-input border rounded-xl pl-9 pr-3.5 py-2.5 text-xs outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={resetReason}
            onChange={(e) => setResetReason(e.target.value)}
            placeholder="Admin reset reason..."
            className="flex-1 hv-input border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-indigo-500"
          />
          <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] shrink-0 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={clearMobile}
              onChange={(e) => setClearMobile(e.target.checked)}
              className="rounded border-[var(--border-subtle)] text-indigo-600"
            />
            <span>Clear Mobile Lock</span>
          </label>
        </div>
      </div>

      {/* SECTION 1: Registered Customers — Live Hardware Locks & Activity */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-2">
            <User className="w-3.5 h-3.5 text-indigo-500" />
            <span>Registered Customers — Hardware Locks &amp; Last Login Activity ({filteredCustomers.length})</span>
          </h4>
        </div>

        {loading ? (
          <div className="py-10 text-center text-[var(--text-muted)] flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-500" />
            <span>Loading live customer devices &amp; activity...</span>
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="py-8 text-center text-[var(--text-muted)] bg-[var(--bg-elevated)] rounded-2xl border border-[var(--border-primary)]">
            {searchQuery
              ? `No registered customers matching "${searchQuery}".`
              : 'No customer device profiles recorded yet.'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredCustomers.map((customer) => {
              const statusBanner =
                userResetStatus?.uid === customer.id ? userResetStatus : null;
              const isConfirming = confirmResetUid === customer.id;
              const activeExtension = trialExtensions[customer.id];
              const isExtendedActive = Boolean(
                activeExtension && activeExtension.expiresAtMs > Date.now()
              );
              return (
                <div
                  key={customer.id}
                  className={`hv-surface border rounded-2xl p-4 space-y-3 shadow-xs ${
                    customer.deviceMismatchAlert
                      ? 'border-rose-500/60 bg-rose-500/5'
                      : 'border-[var(--border-primary)]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-[var(--text-primary)] text-sm">
                          {customer.businessName || customer.name}
                        </span>
                        {customer.businessName &&
                          customer.name &&
                          customer.businessName !== customer.name && (
                            <span className="text-[11px] text-[var(--text-muted)]">
                              ({customer.name})
                            </span>
                          )}
                        {customer.deviceMismatchAlert ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold uppercase flex items-center gap-1">
                            <ShieldAlert className="w-3 h-3" />
                            <span>New Device Alert</span>
                          </span>
                        ) : customer.hardwareId ? (
                          <span className="px-2 py-0.5 rounded-full hv-pill-emerald border text-[10px] font-extrabold uppercase flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            <span>Device Locked</span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-500/15 border border-slate-500/30 text-[var(--text-muted)] text-[10px] font-bold uppercase flex items-center gap-1">
                            <Unlock className="w-3 h-3" />
                            <span>Ready to Bind</span>
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-3 gap-y-1 font-mono">
                        {customer.phone && <span>Mobile: {customer.phone}</span>}
                        {customer.email && <span>Email: {customer.email}</span>}
                        {isExtendedActive && activeExtension && (
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                            · Trial Extended Until {activeExtension.trialEndsAt.split('T')[0]}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onIssueLicenseForLead && (
                        <button
                          type="button"
                          onClick={() =>
                            onIssueLicenseForLead({
                              hwid: customer.hardwareId || customer.deviceMismatchAttemptId || '',
                              ownerName: customer.businessName || customer.name,
                              whatsapp: customer.phone
                                ? `91${customer.phone.replace(/\D/g, '').slice(-10)}`
                                : undefined,
                              email: customer.email || undefined,
                              uid: customer.id || undefined,
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Issue Key</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={extendingTrialUid === customer.id}
                        onClick={() => void handleExtendTrial15Days(customer)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
                        title="Immediately extend customer trial by 15 days"
                      >
                        <CalendarClock className="w-3.5 h-3.5" />
                        <span>
                          {extendingTrialUid === customer.id ? 'Extending...' : '+15 Days Trial'}
                        </span>
                      </button>

                      {isConfirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={resettingUid === customer.id}
                            onClick={() =>
                              void handleResetCustomerDeviceLock(
                                customer.id,
                                customer.businessName || customer.name
                              )
                            }
                            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-extrabold text-xs cursor-pointer"
                          >
                            {resettingUid === customer.id ? 'Resetting...' : 'Confirm Reset'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmResetUid(null)}
                            className="px-2.5 py-1.5 rounded-xl hv-elevated border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={resettingUid === customer.id || (!customer.hardwareId && !customer.deviceMismatchAlert)}
                          onClick={() => setConfirmResetUid(customer.id)}
                          className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Reset Device Lock</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {statusBanner && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                        statusBanner.type === 'success' ? 'hv-pill-emerald' : 'hv-pill-rose'
                      }`}
                    >
                      {statusBanner.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{statusBanner.text}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                    <div className="hv-elevated p-2.5 rounded-xl border border-[var(--border-primary)] space-y-0.5">
                      <div className="font-bold text-[var(--text-muted)] flex items-center gap-1">
                        <Smartphone className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span>Bound Hardware ID &amp; Device</span>
                      </div>
                      <div className="font-mono font-bold text-[var(--text-primary)] break-all">
                        {customer.hardwareId || 'Unbound (Next login binds)'}
                      </div>
                      {customer.deviceModel && (
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {customer.deviceModel}
                        </div>
                      )}
                    </div>

                    <div className="hv-elevated p-2.5 rounded-xl border border-[var(--border-primary)] space-y-0.5">
                      <div className="font-bold text-[var(--text-muted)] flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>Last Login Date &amp; Time</span>
                      </div>
                      <div className="font-bold text-[var(--text-primary)]">
                        {customer.lastLoginAt || 'Not recorded yet'}
                      </div>
                    </div>

                    <div className="hv-elevated p-2.5 rounded-xl border border-[var(--border-primary)] space-y-0.5">
                      <div className="font-bold text-[var(--text-muted)] flex items-center gap-1">
                        <ShieldAlert
                          className={`w-3.5 h-3.5 shrink-0 ${
                            customer.deviceMismatchAlert ? 'text-rose-500' : 'text-slate-400'
                          }`}
                        />
                        <span>New Device Mismatch Log</span>
                      </div>
                      {customer.deviceMismatchAlert ? (
                        <div className="font-mono font-bold text-rose-500 break-all">
                          {customer.deviceMismatchAttemptId || 'Mismatch Detected'}
                          {customer.deviceMismatchAt ? ` · ${customer.deviceMismatchAt}` : ''}
                        </div>
                      ) : (
                        <div className="text-[var(--text-muted)]">No unauthorized attempts</div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Anti-Piracy Security Notice */}
      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-[11px] flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>Anti-Piracy Security Notice:</strong> Customers cannot unlink or reset bound
          devices themselves. Clicking <em>Reset Device Lock</em> clears the customer&apos;s
          primary hardware binding and revokes old cloud license devices so they can sign in on
          their new phone/PC immediately.
        </span>
      </div>

      {/* SECTION 2: Cloud License Registry (HV-LIC-V3 Keys) */}
      <div className="space-y-3 pt-2 border-t border-[var(--border-primary)]">
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-2">
          <KeyRound className="w-3.5 h-3.5 text-amber-500" />
          <span>Cloud HV-LIC-V3 License Registry ({filteredLicenses.length})</span>
        </h4>

        {loading ? (
          <div className="py-8 text-center text-[var(--text-muted)] flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-500" />
            <span>Loading cloud license registry...</span>
          </div>
        ) : filteredLicenses.length === 0 ? (
          <div className="py-8 text-center text-[var(--text-muted)] bg-[var(--bg-elevated)] rounded-2xl border border-[var(--border-primary)]">
            No cloud licenses found matching &quot;{searchQuery}&quot;.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredLicenses.map((lic) => {
              const statusMsg = actionStatus?.id === lic.id ? actionStatus : null;
              const isConfirmingLic = confirmResetLicId === lic.id;
              return (
                <div
                  key={lic.id}
                  className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-primary)] pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-[var(--text-primary)] text-sm">
                          {lic.registeredOwner}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold hv-pill-indigo border uppercase">
                          {String(lic.validity || '').toUpperCase() === 'TRIAL'
                            ? 'FREE TRIAL EXTENSION'
                            : `${lic.edition} · ${lic.validity}`}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold hv-pill-emerald border">
                          v{lic.licenseVersion}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1 flex flex-wrap items-center gap-3 font-mono">
                        <span>
                          Serial: <strong>{lic.licenseSerial}</strong>
                        </span>
                        {lic.ownerEmail && <span>Email: {lic.ownerEmail}</span>}
                        {lic.ownerPhone && <span>Phone: {lic.ownerPhone}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {onIssueLicenseForLead && (
                        <button
                          type="button"
                          onClick={() =>
                            onIssueLicenseForLead({
                              hwid: lic.boundDevices[0] || '',
                              ownerName: lic.registeredOwner,
                              whatsapp: lic.ownerPhone
                                ? `91${lic.ownerPhone.replace(/\D/g, '').slice(-10)}`
                                : undefined,
                              email: lic.ownerEmail || undefined,
                              uid: lic.ownerUid && !lic.ownerUid.startsWith('pending_') ? lic.ownerUid : undefined,
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Re-Issue / New Key</span>
                        </button>
                      )}
                      {isConfirmingLic ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={processingId === lic.id}
                            onClick={() => void handleExecuteReset(lic)}
                            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-extrabold text-xs cursor-pointer"
                          >
                            {processingId === lic.id ? 'Resetting...' : 'Confirm Kill Switch Reset'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmResetLicId(null)}
                            className="px-2.5 py-1.5 rounded-xl hv-elevated border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={processingId === lic.id}
                          onClick={() => setConfirmResetLicId(lic.id)}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-extrabold text-xs flex items-center gap-1 cursor-pointer shadow"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Approve Device / Mobile Reset</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {statusMsg && (
                    <div
                      className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                        statusMsg.type === 'success' ? 'hv-pill-emerald' : 'hv-pill-rose'
                      }`}
                    >
                      {statusMsg.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{statusMsg.text}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                    <div className="hv-elevated p-3 rounded-xl border border-[var(--border-primary)] space-y-1">
                      <div className="font-bold text-[var(--text-secondary)] flex items-center gap-1">
                        <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Primary Bound Mobile</span>
                      </div>
                      <div className="font-mono font-bold text-[var(--text-primary)]">
                        {lic.boundMobile ? `+91 ${lic.boundMobile}` : 'None (1-Mobile Lock Unset)'}
                      </div>
                    </div>

                    <div className="hv-elevated p-3 rounded-xl border border-[var(--border-primary)] space-y-1">
                      <div className="font-bold text-[var(--text-secondary)] flex items-center gap-1">
                        <Cpu className="w-3.5 h-3.5 text-indigo-500" />
                        <span>
                          Active Bound Devices ({lic.boundDevices.length} / {lic.maxDevices})
                        </span>
                      </div>
                      <div className="font-mono text-[var(--text-primary)] truncate">
                        {lic.boundDevices.length > 0
                          ? lic.boundDevices.join(', ')
                          : 'No active devices bound'}
                      </div>
                    </div>

                    <div className="hv-elevated p-3 rounded-xl border border-[var(--border-primary)] space-y-1">
                      <div className="font-bold text-[var(--text-secondary)] flex items-center gap-1">
                        <Lock className="w-3.5 h-3.5 text-rose-500" />
                        <span>Permanently Revoked HWIDs ({lic.revokedMachineIds.length})</span>
                      </div>
                      <div className="font-mono text-[var(--text-muted)] truncate">
                        {lic.revokedMachineIds.length > 0
                          ? lic.revokedMachineIds.join(', ')
                          : 'None'}
                      </div>
                    </div>
                  </div>

                  {lic.lastResetReason && (
                    <div className="text-[10px] text-[var(--text-muted)] italic pt-1">
                      Last reset: {lic.lastResetReason} (
                      {lic.lastResetAtIso ? new Date(lic.lastResetAtIso).toLocaleString() : ''})
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
