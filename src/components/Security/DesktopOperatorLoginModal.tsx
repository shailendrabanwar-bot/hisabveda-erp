import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Lock,
  LogIn,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { AppData, UserProfile, UserRole } from '../../types';
import { SnaLogo } from '../SnaLogo';
import { normalizeUserRole, ROLE_METADATA, sanitizePlainUserProfile } from '../../utils/rbac';

interface DesktopOperatorLoginModalProps {
  data: AppData;
  sessionUser: UserProfile | null;
  activeUser?: UserProfile | null;
  isHindi: boolean;
  onAuthenticateOperator: (user: UserProfile, authMethod: string) => void;
  onCloudSignOut: () => void;
}

const LEGACY_SEED_EMAILS = new Set([
  'shailendrabanwar@gmail.com',
  'accountant@taxerp.in',
  'billing@taxerp.in',
  'auditor@ca.in',
]);

function getShortDesignationLabel(role: UserRole, isHindi: boolean): string {
  switch (role) {
    case 'ADMIN':
      return isHindi ? 'ओनर / एडमिन' : 'Owner / Admin';
    case 'MANAGER':
      return isHindi ? 'ब्रांच मैनेजर' : 'Branch Manager';
    case 'ACCOUNTANT':
      return isHindi ? 'अकाउंटेंट' : 'Accountant';
    case 'BILLING':
      return isHindi ? 'बिलिंग ऑपरेटर' : 'Billing Operator';
    case 'AUDITOR':
      return isHindi ? 'ऑडिटर / CA' : 'Auditor / CA';
    case 'VIEWER':
      return isHindi ? 'व्यूअर (रीड-ओनली)' : 'Viewer (Read-Only)';
    default:
      return role;
  }
}

export const DesktopOperatorLoginModal: React.FC<DesktopOperatorLoginModalProps> = ({
  data,
  sessionUser,
  activeUser,
  isHindi,
  onAuthenticateOperator,
  onCloudSignOut,
}) => {
  const operatorOptions = useMemo<UserProfile[]>(() => {
    const rawProfiles = Array.isArray(data.userProfiles) ? data.userProfiles : [];
    const sessionEmailLower = (sessionUser?.email || '').trim().toLowerCase();

    const filteredProfiles = rawProfiles.filter((u) => {
      if (!u || !u.name) return false;
      const emailLower = (u.email || '').trim().toLowerCase();
      if (LEGACY_SEED_EMAILS.has(emailLower) && emailLower !== sessionEmailLower) {
        return false;
      }
      return true;
    });

    const merged: UserProfile[] = [];
    const seenKeys = new Set<string>();

    const pushUnique = (profile: UserProfile) => {
      const idKey = (profile.id || '').trim();
      const emailKey = (profile.email || '').trim().toLowerCase();
      const dedupeKey = idKey || `${emailKey}::${profile.role}`;
      if (!dedupeKey || seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      merged.push({
        ...profile,
        role: normalizeUserRole(profile.role),
        pin: String(profile.pin || ''),
      });
    };

    const existingAdmin = filteredProfiles.find(
      (u) => normalizeUserRole(u.role) === 'ADMIN' || (sessionUser && u.id === sessionUser.id)
    );

    if (sessionUser) {
      pushUnique({
        ...sessionUser,
        name: existingAdmin?.name || sessionUser.name || data.company?.name || 'Owner / Admin',
        role: normalizeUserRole(existingAdmin?.role || sessionUser.role || 'ADMIN'),
        pin: existingAdmin?.pin || sessionUser.pin || data.securityPin || '',
        password: existingAdmin?.password || sessionUser.password,
      });
    } else if (!existingAdmin) {
      pushUnique({
        id: 'usr_admin',
        name: data.company?.name ? `${data.company.name} (Admin)` : 'Owner / Admin',
        role: 'ADMIN',
        email: data.company?.email || 'admin@hisabveda.local',
        pin: data.securityPin || '',
        permissions: ['all'],
      });
    }

    for (const profile of filteredProfiles) {
      pushUnique(profile);
    }

    return merged;
  }, [data.userProfiles, data.company?.name, data.company?.email, data.securityPin, sessionUser]);

  const [selectedUserId, setSelectedUserId] = useState<string>(() => {
    if (activeUser?.id && operatorOptions.some((u) => u.id === activeUser.id)) {
      return activeUser.id;
    }
    return operatorOptions[0]?.id || 'usr_admin';
  });

  const selectedUser = useMemo<UserProfile>(() => {
    return (
      operatorOptions.find((u) => u.id === selectedUserId) ||
      operatorOptions[0] || {
        id: 'usr_admin',
        name: 'Owner / Admin',
        role: 'ADMIN',
        email: sessionUser?.email || '',
        pin: data.securityPin || '',
      }
    );
  }, [operatorOptions, selectedUserId, sessionUser?.email, data.securityPin]);

  const [secretInput, setSecretInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedRole = normalizeUserRole(selectedUser.role);
  const roleMeta = ROLE_METADATA[selectedRole];
  const designationLabel = getShortDesignationLabel(selectedRole, isHindi);

  const configuredPin = (selectedUser.pin || '').trim();
  const configuredPassword = (selectedUser.password || '').trim();
  const masterAdminPin = selectedRole === 'ADMIN' ? (data.securityPin || '').trim() : '';
  const requiresCredential = Boolean(configuredPin || configuredPassword || masterAdminPin);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const entered = secretInput.trim();
    const safeOperator = sanitizePlainUserProfile(selectedUser, {
      id: selectedUser.id || 'usr_admin',
      name: selectedUser.name || 'Owner / Admin',
      role: selectedRole,
      email: selectedUser.email || sessionUser?.email || '',
      pin: selectedUser.pin || '',
    });
    if (!safeOperator) {
      setErrorMsg(
        isHindi
          ? 'चयनित ऑपरेटर प्रोफ़ाइल अमान्य है। कृपया पुनः चुनें।'
          : 'Selected operator profile could not be verified. Please select a valid operator.'
      );
      return;
    }

    if (!requiresCredential) {
      onAuthenticateOperator(safeOperator, 'Operator Profile Access');
      return;
    }

    if (!entered) {
      setErrorMsg(
        isHindi
          ? `कृपया ${safeOperator.name} के लिए पासवर्ड या सुरक्षा PIN दर्ज करें।`
          : `Please enter the Password or Security PIN for ${safeOperator.name}.`
      );
      inputRef.current?.focus();
      return;
    }

    const pinMatched = Boolean(configuredPin && entered === configuredPin);
    const passwordMatched = Boolean(configuredPassword && entered === configuredPassword);
    const masterMatched = Boolean(masterAdminPin && entered === masterAdminPin);

    if (!pinMatched && !passwordMatched && !masterMatched) {
      setErrorMsg(
        isHindi
          ? `गलत पासवर्ड या PIN! "${safeOperator.name}" के लिए सही क्रेडेंशियल दर्ज करें।`
          : `Incorrect Password or PIN for "${safeOperator.name}". Please try again.`
      );
      setSecretInput('');
      inputRef.current?.focus();
      return;
    }

    const methodLabel = masterMatched
      ? 'Master Security PIN'
      : passwordMatched
      ? 'Operator Password'
      : 'Operator PIN';

    onAuthenticateOperator(safeOperator, methodLabel);
  };

  return (
    <div className="hv-app-shell hv-canvas fixed inset-0 z-[90] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-3xl p-6 sm:p-8 w-full max-w-md shadow-2xl space-y-5 text-[var(--text-primary)] relative my-auto">
        {/* Top Brand + Desktop Terminal Header */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <SnaLogo size="lg" variant="full" showText={false} />
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full hv-pill-indigo border text-[11px] font-bold">
            <Laptop className="w-3.5 h-3.5 shrink-0" />
            <span>{isHindi ? 'डेस्कटॉप ऑपरेटर लॉगिन' : 'Desktop Operator Login'}</span>
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tight text-[var(--text-primary)]">
              {isHindi ? 'ऑपरेटर व पद चुनकर प्रवेश करें' : 'Select Operator & Sign In'}
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-1 flex items-center justify-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span className="font-semibold text-[var(--text-secondary)] truncate max-w-[260px]">
                {data.company?.name || 'HisabVeda Workspace'}
              </span>
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* User & Designation Dropdown */}
          <div className="space-y-1.5">
            <label
              htmlFor="desktop-operator-select"
              className="block text-xs font-bold text-[var(--text-secondary)] flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-indigo-500" />
                <span>{isHindi ? 'यूज़र और पद चुनें *' : 'Select User & Designation *'}</span>
              </span>
              <span className="text-[10px] text-[var(--text-muted)] font-mono">
                {operatorOptions.length} {operatorOptions.length === 1 ? 'profile' : 'profiles'}
              </span>
            </label>

            <div className="relative">
              <select
                id="desktop-operator-select"
                value={selectedUser.id}
                onChange={(e) => {
                  setSelectedUserId(e.target.value);
                  setSecretInput('');
                  setErrorMsg(null);
                  setTimeout(() => inputRef.current?.focus(), 0);
                }}
                className="w-full appearance-none bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl pl-3.5 pr-10 py-3 text-xs sm:text-sm font-bold text-[var(--text-primary)] focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                {operatorOptions.map((u) => {
                  const uRole = normalizeUserRole(u.role);
                  const shortRole = getShortDesignationLabel(uRole, isHindi);
                  return (
                    <option key={u.id} value={u.id}>
                      {u.name} — {shortRole} ({uRole})
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          {/* Selected Operator Card */}
          <div className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white hv-keep-white font-extrabold flex items-center justify-center text-sm shrink-0">
                  {(selectedUser.name || 'A').trim().charAt(0).toUpperCase() || 'A'}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                    {selectedUser.name}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {designationLabel}
                    {selectedUser.email ? ` • ${selectedUser.email}` : ''}
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-full border shrink-0 ${roleMeta.badgeColor}`}
              >
                {selectedRole}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              {isHindi ? roleMeta.summaryHi : roleMeta.summaryEn}
            </p>
          </div>

          {/* Password / PIN Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="desktop-operator-secret"
              className="block text-xs font-bold text-[var(--text-secondary)] flex items-center justify-between"
            >
              <span className="flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  {isHindi
                    ? 'पासवर्ड / सुरक्षा PIN दर्ज करें'
                    : 'Password / Security PIN'}
                  {requiresCredential ? ' *' : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setShowSecret((prev) => !prev)}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
              >
                {showSecret ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                <span>{showSecret ? (isHindi ? 'छुपाएं' : 'Hide') : (isHindi ? 'दिखाएं' : 'Show')}</span>
              </button>
            </label>

            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                id="desktop-operator-secret"
                type={showSecret ? 'text' : 'password'}
                value={secretInput}
                onChange={(e) => {
                  setSecretInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={
                  requiresCredential
                    ? (isHindi ? 'अपना PIN या पासवर्ड दर्ज करें' : 'Enter Password or PIN')
                    : (isHindi ? 'कोई PIN सेट नहीं — Enter दबाएँ' : 'No PIN set — press Enter to login')
                }
                autoFocus
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-3 text-sm font-mono font-bold tracking-wider text-[var(--text-primary)] focus:outline-none focus:border-indigo-500"
              />
            </div>

            {!requiresCredential && (
              <p className="text-[11px] text-emerald-500 flex items-center gap-1.5 font-medium">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isHindi
                    ? 'इस प्रोफ़ाइल पर अभी कोई PIN सेट नहीं है — Enter दबाकर सीधे लॉगिन करें।'
                    : 'No PIN/Password set yet for this profile — press Enter or click Login to continue.'}
                </span>
              </p>
            )}
          </div>

          {errorMsg && (
            <div className="hv-pill-rose border rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-extrabold py-3 rounded-2xl shadow-lg shadow-indigo-600/30 transition active:scale-[0.99] text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4 shrink-0" />
            <span>{isHindi ? 'प्रवेश करें / लॉगिन (Enter / Login)' : 'Enter / Login'}</span>
          </button>
        </form>

        {/* Secondary Cloud Account / Admin Sign Out Action */}
        <div className="pt-3 border-t border-[var(--border-primary)] flex flex-col items-center gap-2">
          <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>
              {isHindi
                ? `क्लाउड खाता: ${sessionUser?.email || 'सक्रिय'}`
                : `Cloud Workspace: ${sessionUser?.email || 'Connected'}`}
            </span>
          </div>
          <button
            type="button"
            onClick={onCloudSignOut}
            className="text-xs font-semibold text-[var(--text-muted)] hover:text-rose-500 transition flex items-center justify-center gap-1.5 py-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isHindi
                ? 'क्लाउड अकाउंट बदलें / एडमिन साइन आउट'
                : 'Switch Cloud Account / Admin Sign Out'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
