import React, { useState } from 'react';
import { 
  ShieldCheck, 
  Key, 
  Cpu, 
  Clock, 
  Sparkles, 
  CheckCircle2, 
  AlertTriangle, 
  Lock, 
  Copy, 
  Check, 
  Building2, 
  X,
  Mail,
  Phone,
  Send,
  User,
  MessageCircle,
  PlayCircle,
  KeyRound,
  Layers,
  Eye,
  RefreshCw,
  LogIn,
  Cloud
} from 'lucide-react';
import { AppData, LicenseEdition, LicenseInfo } from '../../types';
import { 
  getTrialStatus, 
  getOrGenerateMachineId,
  getHardwareBindingInfo,
  startFreeTrialOnMachine,
  activateLicenseOnMachine,
  normalizeActivationCode,
  syncServerClockFromApi,
  computeDataIntegrityHash,
  isDesktopAppRuntime,
  persistLicenseToAllLocalLayers,
  saveLicenseToDesktopPersistence,
  formatLicenseEditionBadge,
  getEditionEntitlements,
  isMobileMachineId,
  DEVICE_LIMIT_TIERS,
  parseAndVerifySignedLicense,
  resolveEditionFromPayload,
  resolveValidityFromPayload,
  LICENSE_EDITION_METADATA
} from '../../utils/license';
import { resolveApiUrl } from '../../utils/apiBase';

interface LicenseActivationModalProps {
  data: AppData;
  onSaveLicense: (license: LicenseInfo) => void;
  onClose?: () => void;
  isHindi?: boolean;
  isForcedLock?: boolean; // true if trial expired and app is locked
  isDemoShareMode?: boolean;
  isCustomerView?: boolean;
  isSoftwareOwner?: boolean;
  initialKey?: string;
  initialOwnerName?: string;
  isSignedIn?: boolean;
  userIdentityLabel?: string;
  onSyncCloudLicense?: () => Promise<{ success: boolean; message: string }>;
  onLoginToRestore?: () => void;
  onOpenCaAuditorMode?: () => void;
}

export const LicenseActivationModal: React.FC<LicenseActivationModalProps> = ({
  data,
  onSaveLicense,
  onClose,
  isHindi = false,
  isForcedLock = false,
  isDemoShareMode = false,
  isCustomerView = false,
  isSoftwareOwner = false,
  initialKey = '',
  initialOwnerName = '',
  isSignedIn = false,
  userIdentityLabel = '',
  onSyncCloudLicense,
  onLoginToRestore,
  onOpenCaAuditorMode
}) => {
  const trialStatus = getTrialStatus(data.license, data);
  const hwInfo = getHardwareBindingInfo();
  const machineId = hwInfo.machineId || getOrGenerateMachineId();
  const isMobileId = isMobileMachineId(machineId);
  const isDesktop = isDesktopAppRuntime();

  const issuedList = data.license?.issuedLicenses || [];
  const integrityHash = computeDataIntegrityHash(data);
  const DISPLAY_TRIAL_DAYS = 15;
  const displayTrialTotalDays = Math.max(DISPLAY_TRIAL_DAYS, trialStatus.maxTrialDays || 0);
  const canStartFreeTrial =
    !trialStatus.isLicensed &&
    !trialStatus.trialActivated &&
    !trialStatus.isTrialExpired &&
    !trialStatus.clockTampered &&
    !trialStatus.machineMismatch &&
    !trialStatus.deviceLimitExceeded &&
    !trialStatus.vaultTampered &&
    !isForcedLock;

  const [activeTab, setActiveTab] = useState<'trial' | 'activate' | 'request'>(() =>
    canStartFreeTrial && !initialKey ? 'trial' : 'activate'
  );
  const [trialBusinessName, setTrialBusinessName] = useState(
    initialOwnerName || (data.company?.name && data.company.name !== 'My Business' ? data.company.name : '')
  );
  const [trialMobile, setTrialMobile] = useState(
    data.license?.trialMobile || data.company?.phone || ''
  );
  const [trialError, setTrialError] = useState<string | null>(null);
  const [isStartingTrial, setIsStartingTrial] = useState(false);

  const [inputKey, setInputKey] = useState(initialKey || data.license?.licenseKey || '');
  const [activationCode, setActivationCode] = useState('');
  const [ownerName, setOwnerName] = useState(initialOwnerName || data.license?.registeredOwner || data.company.name || '');
  const [ownerPin, setOwnerPin] = useState(data.license?.ownerPin || '');
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isActivating, setIsActivating] = useState(false);
  const [copiedHwid, setCopiedHwid] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const activeEntitlements = getEditionEntitlements(data.license, data, Date.now(), { isHindi });
  const activeEditionBadge = trialStatus.isLicensed
    ? (trialStatus.editionBadge || activeEntitlements.badgeText)
    : null;

  const pastedCertPreview = (() => {
    const trimmed = inputKey.trim();
    if (!trimmed.startsWith('HV-LIC-V3.')) return null;
    const check = parseAndVerifySignedLicense(trimmed, machineId, Date.now(), { skipMachineCheck: true, skipExpiryCheck: true });
    if (!check.isValid || !check.payload) return null;
    const ed = resolveEditionFromPayload(check.payload);
    const val = resolveValidityFromPayload(check.payload);
    return {
      edition: ed,
      validity: val,
      badge: formatLicenseEditionBadge(ed, val, isHindi),
      summary: isHindi ? LICENSE_EDITION_METADATA[ed].summaryHi : LICENSE_EDITION_METADATA[ed].summary,
    };
  })();

  // Customer "Request License Certificate on Email" form state
  const [reqFullName, setReqFullName] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqMobile, setReqMobile] = useState('');
  const [reqEdition, setReqEdition] = useState<LicenseEdition>('BUSINESS');
  const [reqPlan, setReqPlan] = useState<'TRIAL' | 'STANDARD_ANNUAL' | 'PRO_PERPETUAL'>('STANDARD_ANNUAL');
  const [requestStatus, setRequestStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const whatsappMachineIdText = encodeURIComponent(
    `Hello HisabVeda Team, please issue my Signed License Certificate (HV-LIC-V3) & Unique Activation Code.\n\n${ownerName.trim() ? `Business / Company Name: ${ownerName.trim()}\n` : ''}Hardware Machine ID: ${machineId}`
  );
  const whatsappMachineIdHref = `https://wa.me/918109955303?text=${whatsappMachineIdText}`;

  const handleSendWhatsApp = () => {
    window.open(whatsappMachineIdHref, '_blank', 'noopener,noreferrer');
  };

  const handleCopyHwid = () => {
    navigator.clipboard.writeText(machineId);
    setCopiedHwid(true);
    setTimeout(() => setCopiedHwid(false), 2500);
  };

  const handleStartFreeTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrialError(null);
    setIsStartingTrial(true);
    try {
      const serverClockMs = await syncServerClockFromApi().catch(() => null);
      const effectiveNowMs = serverClockMs || Date.now();
      const result = startFreeTrialOnMachine({
        businessName: trialBusinessName.trim(),
        mobileNumber: trialMobile.trim(),
        currentMachineId: machineId,
        existingLicense: data.license,
        nowMs: effectiveNowMs,
      });

      if (!result.success || !result.license) {
        setTrialError(
          (result.message || 'Unable to start the 15-Day Free Trial. Please check your details.').replace(
            /7-Day/gi,
            '15-Day'
          )
        );
        return;
      }

      persistLicenseToAllLocalLayers(result.license, machineId);
      await saveLicenseToDesktopPersistence(result.license).catch(() => false);

      onSaveLicense(result.license);
      if (onClose) {
        onClose();
      }
    } catch (err: any) {
      setTrialError(
        err?.message ||
          (isHindi
            ? '15-दिन का फ्री ट्रायल शुरू करने में समस्या आई। कृपया पुनः प्रयास करें।'
            : 'Could not start the 15-Day Free Trial. Please try again.')
      );
    } finally {
      setIsStartingTrial(false);
    }
  };

  const handleRequestEmailLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequestStatus(null);

    const cleanName = reqFullName.trim();
    const cleanEmail = reqEmail.trim().toLowerCase();
    const cleanMobile = reqMobile.trim();
    if (!cleanName || !cleanEmail || !cleanMobile) {
      setRequestStatus({
        type: 'error',
        text: isHindi
          ? 'कृपया नाम/व्यापार का नाम, ईमेल और मोबाइल नंबर दर्ज करें।'
          : 'Please enter Full Name / Business Name, Email Address, and Mobile Number.',
      });
      return;
    }

    const planLabel =
      reqPlan === 'TRIAL'
        ? '15-Day Trial'
        : reqPlan === 'PRO_PERPETUAL'
          ? 'Lifetime License (One-Time)'
          : 'Annual License (1 Year)';
    const editionMeta = LICENSE_EDITION_METADATA[reqEdition];

    const subject = `HisabVeda ERP License Certificate Request - ${cleanName}`;
    const body = [
      'Hello HisabVeda Support Team,',
      '',
      'Please issue a Signed License Certificate (HV-LIC-V3) & Unique Activation Code for my system:',
      '',
      `Full Name / Business Name: ${cleanName}`,
      `Customer Email Address: ${cleanEmail}`,
      `Mobile Number: ${cleanMobile}`,
      `Selected Edition: ${editionMeta.label} (${editionMeta.summary})`,
      `License Validity: ${planLabel}`,
      `Hardware Machine ID: ${machineId}`,
      '',
      'Thank you.',
    ].join('\n');

    const mailtoHref = `mailto:support@hisabveda.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    let openedInDesktop = false;
    if (typeof window !== 'undefined' && window.hisabvedaDesktop?.openExternalUrl) {
      openedInDesktop = await window.hisabvedaDesktop.openExternalUrl(mailtoHref).catch(() => false);
    }

    if (!openedInDesktop && typeof document !== 'undefined') {
      const mailLink = document.createElement('a');
      mailLink.href = mailtoHref;
      mailLink.style.display = 'none';
      document.body.appendChild(mailLink);
      mailLink.click();
      document.body.removeChild(mailLink);
    }

    setRequestStatus({
      type: 'success',
      text: isHindi
        ? `✅ आपका ईमेल ऐप support@hisabveda.com के साथ खुल गया है। कृपया ईमेल भेजें — सर्टिफिकेट प्राप्त होने पर Activate टैब में पेस्ट करें।`
        : `✅ Email draft prepared for support@hisabveda.com with your Machine ID (${machineId}). Send the email from your mail app to receive your license keys.`,
    });
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    const trimmedCert = inputKey.trim();
    const cleanedCode = normalizeActivationCode(activationCode);
    if (!trimmedCert || !cleanedCode) {
      setStatusMessage({
        type: 'error',
        text: isHindi
          ? 'कृपया HV-LIC-V3 लाइसेंस सर्टिफिकेट और 8-अक्षरीय Unique Activation Code (ACT-XXXX-XXXX) दोनों दर्ज करें।'
          : 'Please enter BOTH the Signed License Certificate (HV-LIC-V3) and the Unique Activation Code (ACT-XXXX-XXXX).',
      });
      return;
    }

    setIsActivating(true);
    try {
      const serverClockMs = await syncServerClockFromApi().catch(() => null);
      const effectiveNowMs = serverClockMs || Date.now();

      // Online cross-verification when API server is reachable
      if (typeof fetch === 'function') {
        try {
          const verifyRes = await fetch(resolveApiUrl('/api/license/verify'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ certificate: trimmedCert, activationCode: cleanedCode, machineId }),
          });
          if (verifyRes.status >= 400 && verifyRes.status < 500) {
            const errJson = await verifyRes.json().catch(() => ({}));
            if (errJson?.error) {
              setStatusMessage({ type: 'error', text: errJson.error });
              return;
            }
          }
        } catch {
          // Offline desktop activation continues using local Ed25519 verification
        }
      }

      const activation = activateLicenseOnMachine({
        inputKey: trimmedCert,
        activationCode: cleanedCode,
        registeredOwner: ownerName || data.company.name,
        currentMachineId: machineId,
        ownerPin,
        existingLicense: data.license,
        issuedLicenses: issuedList,
        nowMs: effectiveNowMs,
      });

      if (activation.success && activation.license) {
        const updatedLicense = activation.license;

        persistLicenseToAllLocalLayers(updatedLicense, machineId);
        await saveLicenseToDesktopPersistence(updatedLicense).catch(() => false);

        onSaveLicense(updatedLicense);
        const activatedBadge = formatLicenseEditionBadge(
          updatedLicense.licenseEdition || 'BUSINESS',
          updatedLicense.licenseValidity || ((updatedLicense.validityDays || 0) >= 9999 ? 'LIFETIME' : 'ANNUAL'),
          isHindi
        );
        const validitySummary =
          (updatedLicense.validityDays || 0) >= 9999
            ? (isHindi ? 'आजीवन (Lifetime)' : 'Lifetime Perpetual')
            : `${updatedLicense.validityDays} ${isHindi ? 'दिन (समाप्ति:' : 'Days (Expires:'} ${updatedLicense.expiryDate})`;
        setStatusMessage({
          type: 'success',
          text: isHindi
            ? `${activatedBadge} सक्रिय हो गया है (PC: ${machineId}) · अवधि: ${validitySummary}`
            : `${activatedBadge} activated & locked to PC (${machineId}) · Validity: ${validitySummary}`
        });

        if (onClose && !isForcedLock) {
          setTimeout(() => onClose(), 1800);
        }
      } else {
        setStatusMessage({
          type: 'error',
          text: activation.message
        });
      }
    } finally {
      setIsActivating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl sm:rounded-3xl w-[95vw] sm:w-full max-w-3xl max-h-[90vh] mx-auto box-border text-[var(--text-primary)] shadow-2xl relative flex flex-col overflow-hidden animate-fadeIn my-auto">
        
        {/* Top Header */}
        <div className="flex items-start sm:items-center justify-between border-b border-[var(--border-primary)] p-4 sm:px-6 sm:py-4 hv-elevated shrink-0 flex-wrap gap-2">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={`p-2 sm:p-2.5 rounded-2xl border shrink-0 ${
              trialStatus.isLicensed 
                ? 'hv-pill-emerald' 
                : trialStatus.isTrialExpired 
                  ? 'hv-pill-rose' 
                  : 'hv-pill-amber'
            }`}>
              <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>

            <div className="min-w-0 flex-1">
              <h2 className="text-sm md:text-base font-bold text-[var(--text-primary)] flex items-center gap-2 flex-wrap leading-snug break-words">
                <span>{isHindi ? 'सॉफ्टवेयर लाइसेंस एवं सुरक्षा केंद्र' : 'Software Licensing & Commercial Security Center'}</span>
                {trialStatus.isLicensed && activeEditionBadge && (
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full hv-pill-emerald border font-bold">
                    {activeEditionBadge}
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] leading-snug break-words mt-0.5">
                {isHindi 
                  ? '15-दिवसीय नि:शुल्क ट्रायल प्रबंधन, हार्डवेयर मशीन बाइंडिंग और लाइसेंस सुरक्षा' 
                  : '15-Day Free Trial, Strict Hardware Machine Binding & AES-256 Vault Security'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isForcedLock && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-bold px-3 py-1.5 hv-surface border border-[var(--border-subtle)] hover:bg-[var(--hover-surface)] rounded-xl transition shadow shrink-0 flex items-center gap-1 cursor-pointer"
                title={isHindi ? 'बंद करें' : 'Close'}
              >
                <X className="w-4 h-4" />
                <span>{isHindi ? 'बंद करें' : 'Close'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Modal Content */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5 box-border">
        {/* Cloud Multi-Device License Sync / Login to Restore (CA & Enterprise Suite + Paid Multi-Device Plans) */}
        {(onSyncCloudLicense || onLoginToRestore) && (
          <div className="hv-elevated border border-indigo-500/45 rounded-2xl p-4 sm:p-5 space-y-3 w-full max-w-full box-border">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-extrabold text-[var(--text-primary)] flex items-start sm:items-center gap-1.5 leading-snug break-words">
                  <Cloud className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    {isHindi
                      ? 'पहले से खरीदा हुआ CA / मल्टी-डिवाइस लाइसेंस सिंक करें'
                      : 'Already Purchased CA & Enterprise Suite or Multi-Device Plan?'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug break-words">
                  {isHindi
                    ? 'यदि आपका लाइसेंस लैपटॉप/पीसी पर सक्रिय है, तो मोबाइल या ब्राउज़र पर ऑटो-अनलॉक करने के लिए क्लाउड से सिंक करें या उसी अकाउंट से लॉगिन करें।'
                    : isSignedIn && userIdentityLabel
                      ? `Signed in as ${userIdentityLabel}. Sync your active cloud license directly to authorize this device.`
                      : 'Sign in with your licensed email or mobile number to restore your Laptop + Mobile license automatically.'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                {onSyncCloudLicense && isSignedIn && (
                  <button
                    type="button"
                    disabled={isSyncingCloud}
                    onClick={async () => {
                      setCloudSyncStatus(null);
                      setIsSyncingCloud(true);
                      try {
                        const res = await onSyncCloudLicense();
                        setCloudSyncStatus({
                          type: res.success ? 'success' : 'error',
                          text: res.message,
                        });
                      } finally {
                        setIsSyncingCloud(false);
                      }
                    }}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white hv-keep-white font-extrabold text-xs flex items-center justify-center gap-2 shadow cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                    <span>
                      {isSyncingCloud
                        ? (isHindi ? 'सिंक हो रहा है...' : 'Syncing...')
                        : (isHindi ? 'मौजूदा लाइसेंस सिंक करें' : 'Sync Existing License')}
                    </span>
                  </button>
                )}
                {onLoginToRestore && (
                  <button
                    type="button"
                    onClick={onLoginToRestore}
                    className="px-4 py-2.5 rounded-xl hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-extrabold text-xs flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>
                      {isSignedIn
                        ? (isHindi ? 'दूसरा अकाउंट लॉगिन करें' : 'Login to Restore')
                        : (isHindi ? 'लॉगिन करके रिस्टोर करें' : 'Login to Restore')}
                    </span>
                  </button>
                )}
              </div>
            </div>
            {cloudSyncStatus && (
              <div
                className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                  cloudSyncStatus.type === 'success' ? 'hv-pill-emerald' : 'hv-pill-amber'
                }`}
              >
                {cloudSyncStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span className="leading-snug break-words">{cloudSyncStatus.text}</span>
              </div>
            )}
          </div>
        )}

        {/* Free CA / Auditor Read-Only Viewer Entry (Always Accessible Without License Key) */}
        {onOpenCaAuditorMode && (
          <div className="hv-elevated border border-emerald-500/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full max-w-full box-border">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-extrabold text-[var(--text-primary)] flex items-start sm:items-center gap-1.5 leading-snug break-words">
                <Eye className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5 sm:mt-0" />
                <span>{isHindi ? 'चार्टर्ड अकाउंटेंट (CA) / ऑडिटर के लिए नि:शुल्क व्यूअर' : 'Inspecting Client Books as a Chartered Accountant / Auditor?'}</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug break-words">
                {isHindi
                  ? 'बिना किसी लाइसेंस कुंजी के .hvbackup या डेटाबेस फ़ाइल रीड-ओनली खोलें और Tally XML / Excel एक्सपोर्ट करें।'
                  : 'Open any .hvbackup or database file in strict Read-Only mode with Tally XML & Excel export — zero license key needed.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCaAuditorMode}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs flex items-center justify-center gap-2 shadow cursor-pointer whitespace-normal text-center leading-snug break-words"
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span>Open as CA / Auditor (Free Read-Only Viewer)</span>
            </button>
          </div>
        )}

        {/* Top Navigation Tabs: 1-Step Free Trial (when eligible) vs Activate Key vs Email Request */}
        <div className={`grid gap-2 hv-elevated p-1.5 rounded-2xl border border-[var(--border-primary)] ${
          canStartFreeTrial ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
        }`}>
          {canStartFreeTrial && (
            <button
              type="button"
              onClick={() => setActiveTab('trial')}
              className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer whitespace-normal text-center leading-snug break-words ${
                activeTab === 'trial'
                  ? 'bg-emerald-600 text-white hv-keep-white shadow-lg shadow-emerald-600/25'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
              }`}
            >
              <PlayCircle className="w-4 h-4 shrink-0" />
              <span>{isHindi ? '15-दिन का फ्री ट्रायल शुरू करें' : 'Start 15-Day Free Trial (No Key Required)'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('activate')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer whitespace-normal text-center leading-snug break-words ${
              activeTab === 'activate'
                ? 'bg-indigo-600 text-white hv-keep-white shadow-lg shadow-indigo-600/25'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Key className="w-4 h-4 shrink-0" />
            <span>{isHindi ? 'लाइसेंस कुंजी एक्टिवेट करें' : 'Activate License Key'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('request')}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer whitespace-normal text-center leading-snug break-words ${
              activeTab === 'request'
                ? 'bg-emerald-600 text-white hv-keep-white shadow-lg shadow-emerald-600/25'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Mail className="w-4 h-4 shrink-0" />
            <span>{isHindi ? 'ईमेल पर लाइसेंस मंगवाएं' : 'Request License Certificate on Email'}</span>
          </button>
        </div>

        {/* Simple 1-Step Free Trial Activation Section (Right at top for new customers) */}
        {canStartFreeTrial && activeTab === 'trial' && (
          <form
            onSubmit={handleStartFreeTrial}
            className="p-4 sm:p-5 rounded-2xl border border-emerald-500/40 hv-elevated shadow-lg space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
                  <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)]">
                    {isHindi ? '15-दिवसीय नि:शुल्क ट्रायल (बिना किसी कुंजी के तुरंत शुरू करें)' : 'Start 15-Day Free Trial (No Key Required)'}
                  </h3>
                </div>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  {isHindi
                    ? `पूर्ण GST बिलिंग, लेजर और बैकअप सुविधा 15 दिन (अधिकतम ${trialStatus.maxTrialVouchers} वाउचर) के लिए तुरंत शुरू करें। कोई लाइसेंस कुंजी या एक्टिवेशन कोड नहीं चाहिए।`
                    : `Get instant full access for 15 days (up to ${trialStatus.maxTrialVouchers} vouchers) with zero license key or activation code required today.`}
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg hv-pill-emerald border tabular-nums shrink-0">
                15 Days · 50 Vouchers Free
              </span>
            </div>

            {trialError && (
              <div className="p-3 rounded-xl border hv-pill-rose text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{trialError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isHindi ? 'नाम / व्यापार का नाम *' : 'Name / Business Name *'}</span>
                </label>
                <input
                  type="text"
                  required
                  value={trialBusinessName}
                  onChange={(e) => setTrialBusinessName(e.target.value)}
                  placeholder={isHindi ? 'अपना नाम या कंपनी का नाम दर्ज करें' : 'Enter your name or business name'}
                  className="w-full hv-input border focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isHindi ? 'मोबाइल नंबर *' : 'Mobile Number *'}</span>
                </label>
                <input
                  type="tel"
                  required
                  value={trialMobile}
                  onChange={(e) => setTrialMobile(e.target.value)}
                  placeholder={isHindi ? '10 अंकों का मोबाइल नंबर दर्ज करें' : 'Enter your 10-digit mobile number'}
                  className="w-full hv-input border focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm outline-none font-mono"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-[var(--text-muted)] break-words">
                {isHindi
                  ? '* ट्रायल प्रारंभ तिथि व मशीन ID सुरक्षित रूप से डिस्क पर लॉक की जाती है।'
                  : `* Trial start date & machine ID (${machineId.slice(0, 18)}...) are stored securely on disk.`}
              </span>

              <button
                type="submit"
                disabled={isStartingTrial}
                className="w-full sm:w-auto sm:ml-auto bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-extrabold text-xs sm:text-sm px-6 py-3 rounded-xl shadow-lg shadow-emerald-600/25 transition transform active:scale-95 flex items-center justify-center gap-2 cursor-pointer whitespace-normal text-center leading-snug break-words"
              >
                <PlayCircle className="w-4 h-4 shrink-0" />
                <span>
                  {isStartingTrial
                    ? (isHindi ? 'शुरू हो रहा है...' : 'Starting 15-Day Free Trial...')
                    : (isHindi ? 'अभी 15-दिन का फ्री ट्रायल शुरू करें' : 'Start 15-Day Free Trial')}
                </span>
              </button>
            </div>
          </form>
        )}

            {/* Trial / License Status Card */}
            <div className={`p-4 rounded-2xl border ${
              trialStatus.isLicensed 
                ? 'hv-pill-emerald' 
                : trialStatus.isTrialExpired 
                  ? 'hv-pill-rose' 
                  : 'hv-pill-amber'
            } space-y-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    {trialStatus.vaultTampered
                      ? (isHindi ? 'सिक्योरिटी वॉल्ट टैंपर पकड़ा गया — नया वैध लाइसेंस आवश्यक' : 'Security Vault Tampered — Re-Activation Required')
                      : trialStatus.clockTampered
                        ? (isHindi ? 'सिस्टम क्लॉक रिवर्सल पकड़ा गया (Clock Rollback Detected)' : 'System Clock Rollback Detected — Anti-Tamper Lock')
                        : trialStatus.deviceLimitExceeded
                          ? (isHindi ? `डिवाइस सीमा पूर्ण (${trialStatus.activeDeviceCount || 1}/${trialStatus.maxDevices || 1} डिवाइस)` : `Device Limit Exceeded (${trialStatus.activeDeviceCount || 1}/${trialStatus.maxDevices || 1} Devices Active)`)
                          : trialStatus.machineMismatch
                            ? (isHindi ? 'अन्य PC का कॉपी डेटाबेस / लाइसेंस अस्वीकृत (Machine ID Mismatch)' : 'Machine ID Mismatch — Copied Database Blocked')
                            : trialStatus.lockReason === 'LICENSE_REVOKED'
                              ? (isHindi ? 'यह लाइसेंस सर्टिफिकेट एडमिन द्वारा रद्द किया गया है' : 'License Certificate Revoked by Administrator')
                              : trialStatus.lockReason === 'LICENSE_EXPIRED'
                                ? (isHindi ? 'सॉफ्टवेयर लाइसेंस की अवधि समाप्त हो गई है' : 'Software License Validity Expired')
                                : trialStatus.isLicensed 
                                  ? (isHindi ? 'सक्रिय लाइसेंस: मशीन पर लॉक व चालू (Active)' : 'Active License: Verified & Locked')
                                  : trialStatus.lockReason === 'TRIAL_VOUCHERS_EXCEEDED'
                                    ? (isHindi ? `50 नि:शुल्क ट्रायल वाउचर सीमा पूर्ण (${trialStatus.vouchersUsed}/50)` : `50-Voucher Free Trial Limit Reached (${trialStatus.vouchersUsed}/50)`)
                                    : trialStatus.isTrialExpired 
                                      ? (isHindi ? '15-दिवसीय नि:शुल्क ट्रायल समाप्त हो गया है' : '15-Day Free Trial Expired')
                                      : (isHindi ? `ट्रायल चालू: ${trialStatus.daysRemaining} दिन और ${trialStatus.vouchersRemaining} वाउचर शेष` : `Trial Active: ${trialStatus.daysRemaining} Days & ${trialStatus.vouchersRemaining} Vouchers Left`)
                    }
                  </span>
                </div>

                <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg hv-surface border border-[var(--border-primary)] text-[var(--text-primary)] tabular-nums">
                  {trialStatus.isLicensed
                    ? (activeEditionBadge || `${data.license?.licenseType || 'PRO'} · ${trialStatus.daysRemaining >= 9000 ? 'Lifetime' : `${trialStatus.daysRemaining} Days Left`}`)
                    : `Day ${Math.min(displayTrialTotalDays, trialStatus.daysElapsed + 1)}/${displayTrialTotalDays} · ${trialStatus.vouchersUsed}/${trialStatus.maxTrialVouchers} Vouchers`}
                </span>
              </div>

              {trialStatus.isLicensed ? (
                <div className="space-y-2.5 pt-1">
                  <div className="hv-surface border border-emerald-500/40 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div>
                        <div className="text-xs font-extrabold text-[var(--text-primary)]">
                          {activeEditionBadge}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {activeEntitlements.editionSummary}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded hv-pill-indigo border uppercase">
                        {trialStatus.activeDeviceCount || 1} / {trialStatus.maxDevices || 1} {(trialStatus.maxDevices || 1) === 1 ? 'Device' : 'Devices'}
                      </span>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded hv-pill-emerald border uppercase">
                        {activeEntitlements.edition === 'STARTER'
                          ? '1 User · 1 Company'
                          : activeEntitlements.edition === 'ENTERPRISE'
                            ? 'Unlimited Books & Live Sync'
                            : 'Unlimited Companies · Multi-Counter'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="hv-surface border border-emerald-500/30 rounded-xl p-2.5">
                      <div className="text-[11px] text-[var(--text-muted)]">{isHindi ? 'सक्रिय तिथि' : 'Activated On'}</div>
                      <div className="font-mono font-bold text-[var(--text-primary)] mt-0.5 tabular-nums">
                        {data.license?.activatedDate || (data.license?.activatedAtIso ? data.license.activatedAtIso.split('T')[0] : 'Today')}
                      </div>
                    </div>
                    <div className="hv-surface border border-emerald-500/30 rounded-xl p-2.5">
                      <div className="text-[11px] text-[var(--text-muted)]">{isHindi ? 'समाप्ति तिथि' : 'Valid Until'}</div>
                      <div className="font-mono font-bold text-emerald-500 mt-0.5 tabular-nums">
                        {trialStatus.daysRemaining >= 9000 ? 'Lifetime (No Expiry)' : (data.license?.expiryDate || 'Active')}
                      </div>
                    </div>
                    <div className="hv-surface border border-emerald-500/30 rounded-xl p-2.5">
                      <div className="text-[11px] text-[var(--text-muted)]">{isHindi ? 'डिवाइस स्लॉट' : 'Device Slots'}</div>
                      <div className="font-mono font-bold text-amber-500 mt-0.5 tabular-nums">
                        {trialStatus.activeDeviceCount || 1} / {trialStatus.maxDevices || 1} Active
                      </div>
                    </div>
                    <div className="hv-surface border border-emerald-500/30 rounded-xl p-2.5 w-full max-w-full overflow-hidden">
                      <div className="text-[11px] text-[var(--text-muted)]">{isHindi ? 'बाउंड मशीन ID' : 'Locked Machine'}</div>
                      <div className="font-mono font-bold text-indigo-500 mt-0.5 break-all whitespace-normal max-w-full overflow-hidden" title={trialStatus.boundMachineId || machineId}>
                        {trialStatus.boundMachineId || machineId}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-2.5">
                      <div className="flex justify-between text-[11px] font-semibold mb-1">
                        <span className="text-[var(--text-muted)]">{isHindi ? 'ट्रायल अवधि' : 'Trial Period'}</span>
                        <span className="font-mono tabular-nums text-[var(--text-primary)]">{Math.min(trialStatus.daysElapsed, displayTrialTotalDays)} / {displayTrialTotalDays} Days</span>
                      </div>
                      <div className="h-1.5 hv-progress-track rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${trialStatus.daysElapsed >= displayTrialTotalDays ? 'bg-rose-500' : 'bg-amber-400'}`}
                          style={{ width: `${Math.min(100, (trialStatus.daysElapsed / displayTrialTotalDays) * 100)}%` }}
                        />
                      </div>
                    </div>

                    <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-2.5">
                      <div className="flex justify-between text-[11px] font-semibold mb-1">
                        <span className="text-[var(--text-muted)]">{isHindi ? 'वाउचर / बिल सीमा' : 'Trial Voucher Limit'}</span>
                        <span className="font-mono tabular-nums text-[var(--text-primary)]">{trialStatus.vouchersUsed} / {trialStatus.maxTrialVouchers}</span>
                      </div>
                      <div className="h-1.5 hv-progress-track rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${trialStatus.vouchersUsed >= trialStatus.maxTrialVouchers ? 'bg-rose-500' : 'bg-emerald-400'}`}
                          style={{ width: `${Math.min(100, (trialStatus.vouchersUsed / trialStatus.maxTrialVouchers) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed break-words max-w-full">
                    {trialStatus.vaultTampered
                      ? (isHindi
                          ? 'डिस्क पर मौजूद एन्क्रिप्टेड लाइसेंस वॉल्ट में अनधिकृत बदलाव पाया गया है। इस PC के Hardware Machine ID से बनी वैध लाइसेंस कुंजी पुनः दर्ज करें।'
                          : 'The encrypted disk license vault on this computer failed AES-256 authentication. Enter a valid License Key for your Machine ID to restore access.')
                      : trialStatus.clockTampered
                        ? (isHindi
                            ? 'विंडोज़ सिस्टम की तारीख पीछे बदली गई है। ट्रायल/लाइसेंस जारी रखने के लिए कृपया अपने कंप्यूटर की सही तारीख और समय सेट करें।'
                            : 'A backwards change in your Windows system date/time was detected. Restore your computer clock to current time to continue.')
                        : trialStatus.machineMismatch
                          ? (isHindi
                              ? `यह डेटाबेस दूसरे PC (${trialStatus.boundMachineId || 'OLD-PC'}) के लाइसेंस से जुड़ा है। वर्तमान PC (${trialStatus.currentMachineId || machineId}) पर चलाने के लिए इस मशीन की कुंजी दर्ज करें।`
                              : `Copied database mismatch: license is bound to ${trialStatus.boundMachineId || 'another PC'}, while this PC is ${trialStatus.currentMachineId || machineId}. Activate a key for this PC below.`)
                          : trialStatus.lockReason === 'LICENSE_EXPIRED'
                            ? (isHindi
                                ? 'आपके सक्रिय प्लान की समय सीमा समाप्त हो गई है। नवीनीकरण कुंजी दर्ज करके तुरंत अवधि बढ़ाएँ।'
                                : 'Your license validity period has ended. Enter a renewal License Key for this Hardware Machine ID to continue.')
                            : trialStatus.isTrialExpired
                              ? (isHindi
                                  ? 'आपका नि:शुल्क ट्रायल (15 दिन या 50 वाउचर) पूरा हो चुका है। सॉफ्टवेयर अनलॉक करने के लिए नीचे लाइसेंस कुंजी दर्ज करें।'
                                  : 'Your Free Trial limit (15 days or 50 vouchers) has been reached. Enter a machine-bound License Key below to unlock.')
                              : (isHindi
                                  ? 'ट्रायल में 15 दिन और 50 बिल/वाउचर तक की पूर्ण सुविधा शामिल है। कुंजी डालते ही वैधता तुरंत शुरू होकर इसी PC से लॉक हो जाएगी।'
                                  : 'Trial mode includes full access for up to 15 days and 50 vouchers. Activating a key locks it immediately to this Machine ID and starts the validity countdown.')
                    }
                  </p>
                </>
              )}
            </div>

        {/* Device Limit Exceeded Upgrade Prompt */}
        {trialStatus.deviceLimitExceeded && (
          <div className="hv-elevated border-2 border-amber-500/60 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)]">
                    {isHindi
                      ? `मल्टी-डिवाइस सीमा पूर्ण (${trialStatus.activeDeviceCount || 1} / ${trialStatus.maxDevices || 1} डिवाइस सक्रिय)`
                      : `Multi-Device Limit Reached (${trialStatus.activeDeviceCount || 1} / ${trialStatus.maxDevices || 1} Devices Active)`}
                  </h4>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                    {isHindi
                      ? 'आपका वर्तमान लाइसेंस अधिकतम डिवाइस सीमा तक पहुँच गया है। अतिरिक्त PC या मोबाइल पर उपयोग के लिए 3-डिवाइस या 5-डिवाइस प्लान में अपग्रेड करें।'
                      : 'Your current license has reached its active device limit. Upgrade to a 3-Device or 5-Device tier to unlock this PC or mobile browser.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition cursor-pointer shrink-0"
              >
                {isHindi ? 'मल्टी-डिवाइस प्लान अपग्रेड करें' : 'Upgrade to 3 or 5 Devices'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {DEVICE_LIMIT_TIERS.map((tier) => {
                const isCurrent = (trialStatus.maxDevices || 1) === tier.id;
                return (
                  <div
                    key={tier.id}
                    className={`rounded-xl border p-2.5 text-xs ${
                      isCurrent
                        ? 'hv-pill-amber font-bold'
                        : 'hv-surface border-[var(--border-primary)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="font-extrabold text-[var(--text-primary)]">
                      {isHindi ? tier.labelHi : tier.label} {isCurrent ? '· Current' : ''}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                      {isHindi ? tier.descriptionHi : tier.description}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Hardware / Mobile Machine Binding (Anti-Copy Code Security) */}
        <div className="w-full max-w-full overflow-hidden hv-elevated p-4 rounded-2xl border border-[var(--border-primary)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5 min-w-0">
              <Cpu className="w-4 h-4 text-indigo-500 shrink-0" />
              <span className="break-words">
                {isMobileId
                  ? (isHindi ? 'मोबाइल / ब्राउज़र मशीन आईडी (Mobile Machine ID):' : 'Mobile / Browser Machine ID (Persistent Device ID):')
                  : (isHindi ? 'पीसी हार्डवेयर मशीन आईडी (Machine Fingerprint ID):' : 'Hardware Machine ID (Strict PC Lock):')}
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <button
                type="button"
                onClick={handleCopyHwid}
                className="text-[11px] hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition cursor-pointer font-semibold whitespace-normal text-center"
              >
                {copiedHwid ? <Check className="w-3 h-3 text-emerald-500 shrink-0" /> : <Copy className="w-3 h-3 shrink-0" />}
                <span>{copiedHwid ? (isHindi ? 'कॉपी हो गया' : 'Copied ID') : (isHindi ? 'ID कॉपी करें' : 'Copy ID')}</span>
              </button>

              <button
                type="button"
                onClick={handleSendWhatsApp}
                className="text-[11px] bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer font-bold shadow-sm whitespace-normal text-center"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{isHindi ? 'WhatsApp पर Machine ID भेजें' : 'Send ID on WhatsApp'}</span>
              </button>
            </div>
          </div>
          <div className="w-full max-w-full overflow-hidden hv-surface p-3 rounded-xl border border-[var(--border-primary)] font-mono text-indigo-500 text-xs sm:text-sm font-extrabold tracking-wider flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 select-all">
            <span className="break-all whitespace-normal max-w-full overflow-hidden">{machineId}</span>
            <span className="text-[11px] text-emerald-500 font-semibold flex items-center gap-1 font-sans tracking-normal max-w-full whitespace-normal break-words">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {hwInfo.isDesktopHardwareVerified
                  ? `Desktop Hardware Verified · ${hwInfo.hostname || 'PC'}${hwInfo.cpuCores ? ` · ${hwInfo.cpuCores} Cores` : ''}${hwInfo.hasSystemUuid ? ' · BIOS UUID Locked' : ''}`
                  : isMobileId
                    ? 'Mobile / Browser Machine ID Active (Persisted Locally)'
                    : 'Browser Hardware Fingerprint Active'}
              </span>
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            {isMobileId
              ? (isHindi
                  ? '* मोबाइल/वेब ब्राउज़र के लिए यह स्थायी डिवाइस ID (HV-MOB-XXXXXX) आपके ब्राउज़र में सुरक्षित है। इसे कॉपी करके 1, 3 या 5 डिवाइस लाइसेंस के लिए एडमिन को भेजें।'
                  : '* Persistent Mobile/Web Machine ID stored locally for this browser. Click "Copy ID" and share it to activate a 1, 3, or 5 device license.')
              : (isHindi
                  ? '* लाइसेंस कुंजी सीधे आपके CPU / मदरबोर्ड UUID और मशीन ID से लॉक होती है। डेटाबेस फ़ोल्डर किसी दूसरे PC पर कॉपी करने पर सॉफ्टवेयर स्वतः लॉक हो जाएगा।'
                  : '* License validity is encrypted on disk and tied permanently to your CPU, motherboard/BIOS UUID, and hostname. Copying the folder to another PC triggers immediate mismatch lock.')}
          </p>
        </div>

        {activeTab === 'activate' && (
          <>
            {/* Verified Signed Edition Preview (auto-detected from active license or pasted HV-LIC-V3 certificate — read-only) */}
            {(pastedCertPreview || activeEditionBadge) && (
              <div className="space-y-2.5">
                <div className="hv-pill-indigo p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl hv-surface border border-[var(--border-subtle)] shrink-0">
                      <Layers className="w-4 h-4 text-indigo-500" />
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider font-bold text-[var(--text-muted)]">
                        {pastedCertPreview
                          ? (isHindi ? 'सर्टिफिकेट से पहचाना गया एडिशन (Verified Tier)' : 'Signed Certificate Edition (Verified & Locked)')
                          : (isHindi ? 'सक्रिय लाइसेंस एडिशन' : 'Active Licensed Edition')}
                      </div>
                      <div className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)]">
                        {pastedCertPreview ? pastedCertPreview.badge : activeEditionBadge}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {pastedCertPreview ? pastedCertPreview.summary : activeEntitlements.editionSummary}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full hv-surface border border-[var(--border-subtle)] text-indigo-500">
                      {activeEntitlements.planTier}
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-full hv-surface border border-[var(--border-subtle)] text-emerald-500 flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      <span>Ed25519 Signed Tier</span>
                    </span>
                  </div>
                </div>

                {trialStatus.isLicensed && activeEntitlements.isCommercialActive && activeEntitlements.amcExpiresAt && (
                  <div
                    className={`p-3 rounded-2xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                      activeEntitlements.isAmcExpired ? 'hv-pill-amber' : 'hv-pill-emerald'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <div className="font-extrabold flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {activeEntitlements.isAmcExpired
                            ? (isHindi
                                ? 'वार्षिक AMC नवीनीकरण वैकल्पिक (Optional Annual AMC Renewal)'
                                : 'Optional Annual AMC Renewal')
                            : (isHindi
                                ? `प्रथम वर्ष क्लाउड सिंक व मोबाइल व्यू मुफ़्त (${activeEntitlements.amcDaysRemaining ?? 365} दिन शेष)`
                                : `1st Year Cloud Sync & Mobile View FREE (${activeEntitlements.amcDaysRemaining ?? 365} days left)`)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
                        {activeEntitlements.isAmcExpired
                          ? (isHindi
                              ? 'आपकी डेस्कटॉप ऑफ़लाइन बिलिंग 100% हमेशा के लिए सक्रिय है। मोबाइल सिंक और AI स्कैनर चालू रखने के लिए वैकल्पिक वार्षिक AMC नवीनीकरण करें।'
                              : 'Desktop Offline Billing remains 100% active forever. Renew optional AMC to resume Mobile Sync & AI Scanner.')
                          : (isHindi
                              ? `AMC समाप्ति तिथि: ${new Date(activeEntitlements.amcExpiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} • इसके बाद भी डेस्कटॉप बिलिंग हमेशा मुफ़्त रहेगी।`
                              : `Free AMC valid until ${new Date(activeEntitlements.amcExpiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} • Desktop offline billing never locks.`)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Status Message Notification */}
            {statusMessage && (
              <div className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                statusMessage.type === 'success' 
                  ? 'hv-pill-emerald' 
                  : 'hv-pill-rose'
              }`}>
                {statusMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span>{statusMessage.text}</span>
              </div>
            )}

            {/* Link-activated Welcome Banner */}
            {initialKey && !statusMessage && (
              <div className="p-3.5 rounded-xl border hv-pill-indigo text-xs font-semibold flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-amber-500 shrink-0 animate-pulse" />
                <div>
                  <span className="font-bold text-[var(--text-primary)] block">
                    {isHindi ? 'लाइसेंस कुंजी लिंक से लोड हो गई है!' : 'License Key Loaded From Invitation Link!'}
                  </span>
                  <span className="text-[11px]">
                    {isHindi 
                      ? `कुंजी: ${initialKey} — नीचे 'व्यावसायिक लाइसेंस एक्टिवेट करें' बटन पर क्लिक करके सॉफ्टवेयर अनलॉक करें।` 
                      : `Key: ${initialKey} — Click 'Activate Commercial License' below to start using full features.`}
                  </span>
                </div>
              </div>
            )}

            {/* Activation Form */}
            <form onSubmit={handleActivate} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{isHindi ? 'पंजीकृत कंपनी / स्वामी का नाम' : 'Registered Owner / Company Name'}</span>
                  </label>
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    required
                    className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs focus:border-indigo-500 outline-none"
                    placeholder="Enter Your Business / Company Name"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-amber-500" />
                    <span>{isHindi ? 'मास्टर ओनर सुरक्षा पिन (वैकल्पिक)' : 'Master Owner Security PIN (Optional)'}</span>
                  </label>
                  <input
                    type="password"
                    maxLength={8}
                    value={ownerPin}
                    onChange={(e) => setOwnerPin(e.target.value)}
                    className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs focus:border-indigo-500 outline-none font-mono"
                    placeholder={isHindi ? 'कस्टम पिन दर्ज करें' : 'Enter custom PIN'}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1">
                    <Key className="w-3.5 h-3.5 text-amber-500" />
                    <span>{isHindi ? '1) Ed25519 हस्ताक्षरित लाइसेंस सर्टिफिकेट (HV-LIC-V3)' : '1) Signed License Certificate (HV-LIC-V3)'}</span>
                  </label>
                </div>

                <textarea
                  rows={2}
                  value={inputKey}
                  onChange={(e) => setInputKey(e.target.value.trim())}
                  required
                  className="w-full hv-input border border-indigo-500/40 rounded-xl px-4 py-3 text-xs text-amber-500 font-mono font-bold tracking-wide focus:border-amber-500 outline-none resize-none"
                  placeholder="HV-LIC-V3.<signed-payload>.<ed25519-signature>"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{isHindi ? '2) एक-बारगी यूनिक एक्टिवेशन कोड (Unique Activation Code)' : '2) Unique Single-Use Activation Code (ACT-XXXX-XXXX)'}</span>
                  </label>
                  <span className="text-[10px] text-emerald-500 font-semibold">
                    {isHindi ? 'मशीन ID व सर्टिफिकेट से क्रिप्टोग्राफ़िक बाइंड' : 'Single-Use · Machine-Bound'}
                  </span>
                </div>

                <input
                  type="text"
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                  required
                  maxLength={16}
                  className="w-full hv-input border border-emerald-500/40 rounded-xl px-4 py-2.5 text-sm text-emerald-500 font-mono font-extrabold tracking-widest uppercase focus:border-emerald-500 outline-none"
                  placeholder="ACT-XXXX-XXXX"
                />
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  {isHindi
                    ? '* प्रत्येक सर्टिफिकेट के साथ जारी 8-अक्षरीय कोड (ACT-XXXX-XXXX) केवल एक बार ही उपयोग किया जा सकता है।'
                    : '* Both the HV-LIC-V3 Certificate and matching ACT-XXXX-XXXX Code are required. Each code is consumed once and cannot be reused.'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <span className="text-[11px] text-[var(--text-muted)] flex items-start sm:items-center gap-1.5 break-words">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5 sm:mt-0" />
                  <span>{isHindi ? 'लाइसेंस कुंजी के लिए सॉफ़्टवेयर प्रदाता से संपर्क करें या ईमेल से मंगवाएं' : 'Paste your HV-LIC-V3 certificate or request one via the Email tab'}</span>
                </span>

                <button
                  type="submit"
                  disabled={isActivating}
                  className="w-full sm:w-auto sm:ml-auto bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-extrabold text-xs px-6 py-3 rounded-xl shadow-lg shadow-emerald-600/25 transition transform active:scale-95 flex items-center justify-center gap-2 cursor-pointer whitespace-normal text-center leading-snug break-words"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {isActivating
                      ? (isHindi ? 'सत्यापित हो रहा है...' : 'Verifying Ed25519 Certificate...')
                      : (isHindi ? 'व्यावसायिक लाइसेंस एक्टिवेट करें' : 'Activate Commercial License')}
                  </span>
                </button>
              </div>
            </form>
          </>
        )}
        {activeTab === 'request' && (
          /* Customer "Request License Certificate on Email" Form */
          <form onSubmit={handleRequestEmailLicense} className="hv-elevated p-4 sm:p-5 rounded-2xl border border-emerald-500/30 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Mail className="w-4 h-4 text-emerald-500" />
                <span>{isHindi ? 'अपने ईमेल पर लाइसेंस सर्टिफिकेट प्राप्त करें' : 'Request Signed License Certificate via Email'}</span>
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {isHindi
                  ? 'अपना विवरण भरें — इस PC की Machine ID के लिए वैध HV-LIC-V3 सर्टिफिकेट सीधे आपके ईमेल पर भेजा जाएगा।'
                  : 'Fill in your business details below to request a signed HV-LIC-V3 certificate bound to this PC Machine ID.'}
              </p>
            </div>

            {requestStatus && (
              <div className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                requestStatus.type === 'success'
                  ? 'hv-pill-emerald'
                  : 'hv-pill-rose'
              }`}>
                {requestStatus.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span>{requestStatus.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{isHindi ? 'पूरा नाम / व्यापार का नाम' : 'Full Name / Business Name'}</span>
                </label>
                <input
                  type="text"
                  required
                  value={reqFullName}
                  onChange={(e) => setReqFullName(e.target.value)}
                  placeholder={isHindi ? 'अपना नाम या कंपनी का नाम दर्ज करें' : 'Enter your name or company name'}
                  className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs focus:border-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isHindi ? 'ग्राहक ईमेल पता (Email)' : 'Customer Email Address'}</span>
                </label>
                <input
                  type="email"
                  required
                  value={reqEmail}
                  onChange={(e) => setReqEmail(e.target.value)}
                  placeholder={isHindi ? 'अपना ईमेल पता दर्ज करें' : 'Enter your email address'}
                  className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs focus:border-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isHindi ? 'मोबाइल नंबर (Mobile)' : 'Mobile Number'}</span>
                </label>
                <input
                  type="tel"
                  required
                  value={reqMobile}
                  onChange={(e) => setReqMobile(e.target.value)}
                  placeholder={isHindi ? 'अपना मोबाइल नंबर दर्ज करें' : 'Enter your mobile number'}
                  className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs focus:border-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{isHindi ? 'एडिशन चुनें (Edition)' : 'Select Edition'}</span>
                </label>
                <select
                  value={reqEdition}
                  onChange={(e) => setReqEdition(e.target.value as LicenseEdition)}
                  className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:border-emerald-500 outline-none cursor-pointer"
                >
                  <option value="STARTER">Starter Edition (1 User / 1 Company Profile)</option>
                  <option value="BUSINESS">Business Pro Edition (Unlimited Companies, AI, Payroll, E-Way)</option>
                  <option value="ENTERPRISE">CA &amp; Enterprise Suite (All Pro + Multi-Device Sync &amp; TDS/2B)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
                  <span>{isHindi ? 'वैधता चुनें (Validity)' : 'License Validity'}</span>
                </label>
                <select
                  value={reqPlan}
                  onChange={(e) => setReqPlan(e.target.value as 'TRIAL' | 'STANDARD_ANNUAL' | 'PRO_PERPETUAL')}
                  className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:border-emerald-500 outline-none cursor-pointer"
                >
                  <option value="TRIAL">{isHindi ? '15-दिवसीय ट्रायल (15-Day Trial)' : '15-Day Trial'}</option>
                  <option value="STANDARD_ANNUAL">{isHindi ? 'वार्षिक लाइसेंस (Annual - 1 Year)' : 'Annual License (1 Year)'}</option>
                  <option value="PRO_PERPETUAL">{isHindi ? 'आजीवन लाइसेंस (Lifetime One-Time)' : 'Lifetime License (One-Time)'}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5 text-indigo-500" />
                <span>{isHindi ? 'हार्डवेयर मशीन आईडी (स्वतः लॉक)' : 'Hardware Machine ID (Auto-Filled Read-Only)'}</span>
              </label>
              <input
                type="text"
                readOnly
                value={machineId}
                className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs text-indigo-500 font-mono font-bold outline-none cursor-default select-all"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-[var(--text-muted)] break-words">
                {isHindi ? 'ईमेल मिलने के बाद "Activate License Key" टैब में पेस्ट करें।' : 'Once emailed, paste the certificate in the "Activate License Key" tab.'}
              </span>

              <button
                type="submit"
                className="w-full sm:w-auto sm:ml-auto bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs px-5 py-2.5 rounded-xl shadow-lg shadow-emerald-600/25 transition flex items-center justify-center gap-2 cursor-pointer whitespace-normal text-center leading-snug break-words"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isHindi ? 'ईमेल पर लाइसेंस सर्टिफिकेट भेजें' : 'Send License Request via Email'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* Anti-Tamper Security Footer */}
        <div className="border-t border-[var(--border-primary)] pt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Data Integrity Token: <strong className="font-mono text-[var(--text-secondary)]">{integrityHash}</strong></span>
          </div>

          <div className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-amber-500" />
            <span>
              {isDesktop
                ? 'Desktop Disk Vault + Daily Auto-Backup + Clock Anti-Tamper Active'
                : 'Hardware-Locked Licensing & Clock Anti-Tamper Active'}
            </span>
          </div>
        </div>

        </div>

      </div>
    </div>
  );
};
