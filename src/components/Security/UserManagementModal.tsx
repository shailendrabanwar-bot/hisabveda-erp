import React, { useState } from 'react';
import { Users, Shield, UserPlus, LogIn, CheckCircle2, Key, Lock, UserCheck, X, KeyRound } from 'lucide-react';
import { AppData, UserRole, UserProfile } from '../../types';
import {
  ALL_USER_ROLES,
  ROLE_METADATA,
  RolePermissions,
  canManageTargetRole,
  getRolePermissions,
  normalizeUserRole,
  sanitizePlainUserProfile
} from '../../utils/rbac';

interface UserManagementModalProps {
  data?: AppData;
  isHindi: boolean;
  activeUser?: UserProfile | null;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  onSwitchUser: (user: UserProfile) => void;
  registeredUsers?: UserProfile[];
  onAddUser?: (user: UserProfile) => void;
  onRegisterUser?: (user: UserProfile) => void;
  onUpdateUserRole?: (userId: string, newRole: UserRole) => void;
  onLogout?: () => void;
  onOpenMasterPinModal?: () => void;
  isCustomerView?: boolean;
  maxSeats?: number;
  editionLabel?: string;
  onUpgradePlan?: () => void;
  onClose: () => void;
}

export const defaultUserProfiles: UserProfile[] = [
  {
    id: 'usr_admin',
    name: 'HisabVeda Infotech (Admin)',
    role: 'ADMIN',
    email: 'shailendrabanwar@gmail.com',
    pin: '',
    permissions: ['all']
  },
  {
    id: 'usr_accountant',
    name: 'Priya Verma (Sr. Accountant)',
    role: 'ACCOUNTANT',
    email: 'accountant@taxerp.in',
    pin: '2026',
    permissions: ['vouchers', 'invoices', 'reports']
  },
  {
    id: 'usr_billing',
    name: 'Amit Patel (Billing Executive)',
    role: 'BILLING',
    email: 'billing@taxerp.in',
    pin: '0000',
    permissions: ['invoices', 'parties']
  },
  {
    id: 'usr_auditor',
    name: 'CA Suresh Gupta (Tax Auditor)',
    role: 'AUDITOR',
    email: 'auditor@ca.in',
    pin: '9999',
    permissions: ['reports', 'audit']
  }
];

export const UserManagementModal: React.FC<UserManagementModalProps> = ({
  data,
  isHindi,
  activeUser,
  activeUserRole,
  permissions,
  onSwitchUser,
  registeredUsers,
  onAddUser,
  onRegisterUser,
  onUpdateUserRole,
  onLogout,
  onOpenMasterPinModal,
  isCustomerView = false,
  maxSeats = Infinity,
  editionLabel = 'Starter Edition',
  onUpgradePlan,
  onClose
}) => {
  const fallbackAdmin: UserProfile = {
    id: activeUser?.id || 'usr_admin',
    name: activeUser?.name || data?.company?.name || 'Administrator',
    role: 'ADMIN',
    email: activeUser?.email || data?.company?.email || 'admin@company.com',
    pin: data?.securityPin || '',
    permissions: ['all']
  };

  const currentActiveUser = activeUser || fallbackAdmin;
  const actorRole = normalizeUserRole(activeUserRole || currentActiveUser.role);
  const rbac = permissions || getRolePermissions(actorRole);
  const currentRoleMeta = ROLE_METADATA[actorRole];

  const [usersList, setUsersList] = useState<UserProfile[]>(() => {
    const source =
      (registeredUsers && registeredUsers.length > 0) ? registeredUsers
      : (data?.usersList && data.usersList.length > 0) ? data.usersList
      : (data?.userProfiles && data.userProfiles.length > 0) ? data.userProfiles
      : [fallbackAdmin];

    const cleaned = source.filter(
      u => !['shailendrabanwar@gmail.com', 'accountant@taxerp.in', 'billing@taxerp.in', 'auditor@ca.in'].includes((u.email || '').toLowerCase())
    );

    if (currentActiveUser && !cleaned.some(u => u.id === currentActiveUser.id || u.email === currentActiveUser.email)) {
      return [currentActiveUser, ...cleaned];
    }
    return cleaned.length > 0 ? cleaned : [currentActiveUser];
  });

  const [selectedUserToSwitch, setSelectedUserToSwitch] = useState<UserProfile | null>(null);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Add User Form
  const [showAddUserForm, setShowAddUserForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('ACCOUNTANT');
  const [newPin, setNewPin] = useState('');

  const handleSwitchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserToSwitch) return;

    if (selectedUserToSwitch.pin && selectedUserToSwitch.pin !== enteredPin) {
      setPinError(isHindi ? 'गलत पिन कोड! पुनः प्रयास करें।' : 'Incorrect User PIN. Please try again.');
      return;
    }

    const plainTarget = sanitizePlainUserProfile(selectedUserToSwitch);
    if (!plainTarget) return;

    onSwitchUser(plainTarget);
    onClose();
  };

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rbac.canManageUsersAndPin) return;
    if (Number.isFinite(maxSeats) && usersList.length >= maxSeats) {
      setFeedbackMsg(
        isHindi
          ? `🔒 आपका वर्तमान प्लान (${editionLabel}) अधिकतम ${maxSeats} उपयोगकर्ता की अनुमति देता है। अधिक उपयोगकर्ता जोड़ने के लिए प्लान अपग्रेड करें।`
          : `🔒 Your current plan (${editionLabel}) allows up to ${maxSeats} user${maxSeats === 1 ? '' : 's'}. Upgrade your license to add more counters/users.`
      );
      return;
    }
    if (!newName) return;

    const newUser: UserProfile = {
      id: 'usr_' + Date.now(),
      name: newName,
      role: newRole,
      email: newEmail || `${newName.toLowerCase().replace(/\s+/g, '')}@company.com`,
      pin: newPin.trim(),
      permissions: newRole === 'ADMIN' ? ['all'] : [newRole.toLowerCase()]
    };

    if (onAddUser) onAddUser(newUser);
    if (onRegisterUser) onRegisterUser(newUser);

    setUsersList(prev => [...prev, newUser]);
    setShowAddUserForm(false);
    setNewName('');
    setNewEmail('');
    setNewPin('');
    setFeedbackMsg(isHindi ? `नया उपयोगकर्ता "${newName}" (${newRole}) सफलतापूर्वक बनाया गया!` : `User "${newName}" (${newRole}) registered successfully!`);
  };

  const handleRoleSelectChange = (targetUser: UserProfile, nextRole: UserRole) => {
    if (!rbac.canManageUsersAndPin || !canManageTargetRole(actorRole, targetUser.role)) return;
    setUsersList(prev => prev.map(u => u.id === targetUser.id ? { ...u, role: nextRole } : u));
    if (onUpdateUserRole) onUpdateUserRole(targetUser.id, nextRole);
    setFeedbackMsg(
      isHindi
        ? `${targetUser.name} की भूमिका बदलकर "${nextRole}" कर दी गई।`
        : `Updated role for ${targetUser.name} to ${nextRole}.`
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-2xl p-6 text-[var(--text-primary)] space-y-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 hv-pill-indigo border rounded-xl">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {isHindi ? 'मल्टी-यूज़र लॉगिन एवं उपयोगकर्ता स्विच केंद्र' : 'Multi-User Authentication & User Switching'}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi 
                  ? 'सुरक्षित उपयोगकर्ता प्रोफाइल बदलें या अन्य स्टाफ/ऑपरेटर लॉगिन जोड़ें' 
                  : 'Switch logged-in operator account or add new staff logins'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inline Feedback Banner */}
        {feedbackMsg && (
          <div className="hv-pill-emerald border px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{feedbackMsg}</span>
            </span>
            <button type="button" onClick={() => setFeedbackMsg(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Current Active User Banner */}
        <div className="hv-pill-indigo border p-4 rounded-xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-indigo-600 text-white hv-keep-white font-extrabold flex items-center justify-center text-sm shadow">
                {currentActiveUser?.name ? currentActiveUser.name.charAt(0) : 'U'}
              </div>
              <div>
                <div className="text-xs font-semibold">{isHindi ? 'वर्तमान में लॉग-इन उपयोगकर्ता:' : 'Currently Logged In As:'}</div>
                <div className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <span>{currentActiveUser?.name || 'User'}</span>
                  <span className={`border text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${currentRoleMeta.badgeColor}`}>
                    {actorRole}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-right">
              <span className="text-[11px] text-[var(--text-muted)] block">{currentActiveUser?.email || ''}</span>
              <span className="text-[10px] text-emerald-500 font-semibold flex items-center justify-end gap-1">
                <UserCheck className="w-3.5 h-3.5" /> Session Active
              </span>
            </div>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-lg px-3 py-1.5">
            {isHindi ? currentRoleMeta.summaryHi : currentRoleMeta.summaryEn}
          </p>
        </div>

        {/* User Switching Section */}
        {!selectedUserToSwitch ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider">
                {isHindi ? 'अन्य उपयोगकर्ता के रूप में लॉगिन करें (Select Account to Switch):' : 'Select User Account to Switch Login:'}
              </h4>

              {rbac.canManageUsersAndPin && (
                <div className="flex items-center gap-2">
                  {onOpenMasterPinModal && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenMasterPinModal();
                      }}
                      className="flex items-center gap-1.5 text-xs font-bold hv-pill-amber border px-3 py-1.5 rounded-xl transition cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{isHindi ? '🔑 मास्टर पिन बदलें' : '🔑 Change Master PIN'}</span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      if (!showAddUserForm && Number.isFinite(maxSeats) && usersList.length >= maxSeats) {
                        setFeedbackMsg(
                          isHindi
                            ? `🔒 ${editionLabel} में अधिकतम ${maxSeats} यूज़र सीमा पूर्ण हो गई है। मल्टी-यूज़र सिंक के लिए Business Pro या CA & Enterprise Suite चुनें।`
                            : `🔒 Seat limit reached (${usersList.length}/${maxSeats}) on ${editionLabel}. Upgrade to Business Pro or CA & Enterprise Suite for multi-user access.`
                        );
                        return;
                      }
                      setShowAddUserForm(!showAddUserForm);
                    }}
                    className="flex items-center gap-1.5 text-xs font-bold hv-pill-indigo border px-3 py-1.5 rounded-xl transition cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{showAddUserForm ? 'Cancel' : (isHindi ? '+ नया यूज़र बनाएं' : '+ Add New User')}</span>
                  </button>
                </div>
              )}
            </div>

            {Number.isFinite(maxSeats) && usersList.length >= maxSeats && onUpgradePlan && (
              <div className="hv-pill-amber border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  {isHindi
                    ? `सक्रिय यूज़र सीट सीमा (${usersList.length}/${maxSeats}) — ${editionLabel}`
                    : `User Seat Limit (${usersList.length}/${maxSeats}) — ${editionLabel}`}
                </span>
                <button
                  type="button"
                  onClick={onUpgradePlan}
                  className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[11px] cursor-pointer"
                >
                  {isHindi ? 'अपग्रेड करें' : 'Upgrade Plan'}
                </button>
              </div>
            )}

            {/* Add User Form */}
            {showAddUserForm && rbac.canManageUsersAndPin && (
              <form onSubmit={handleCreateUser} className="bg-[var(--bg-elevated)] p-4 rounded-xl border border-amber-500/40 space-y-3 text-xs animate-fadeIn">
                <h5 className="font-bold text-amber-500 flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4" /> Register New Operator / Staff Account
                </h5>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">Full Name *</label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. Ramesh Kumar"
                      className="w-full hv-input border rounded-xl p-2"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">Role & Privilege *</label>
                    <select
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as UserRole)}
                      className="w-full hv-input border rounded-xl p-2"
                    >
                      {ALL_USER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {isHindi ? ROLE_METADATA[r].labelHi : ROLE_METADATA[r].labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <p className="text-[11px] text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-lg px-2.5 py-1.5">
                  {isHindi ? ROLE_METADATA[newRole].summaryHi : ROLE_METADATA[newRole].summaryEn}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">Email Address</label>
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="ramesh@company.com"
                      className="w-full hv-input border rounded-xl p-2"
                    />
                  </div>

                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">4-Digit Access PIN Code *</label>
                    <input
                      type="password"
                      maxLength={4}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      placeholder="e.g. 1234"
                      className="w-full hv-input border rounded-xl p-2 font-mono"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="submit"
                    className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs px-4 py-2 rounded-xl transition shadow cursor-pointer"
                  >
                    Save & Register User
                  </button>
                </div>
              </form>
            )}

            {/* List of Switchable Users */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {usersList.map((user) => {
                const isCurrent = currentActiveUser && user.id === currentActiveUser.id;
                const userRole = normalizeUserRole(user.role);
                const meta = ROLE_METADATA[userRole];
                const canChangeThisRole =
                  rbac.canManageUsersAndPin &&
                  !isCurrent &&
                  canManageTargetRole(actorRole, userRole);

                return (
                  <div
                    key={user.id}
                    onClick={() => {
                      if (!isCurrent) {
                        setSelectedUserToSwitch(user);
                        setEnteredPin('');
                        setPinError('');
                      }
                    }}
                    className={`p-3.5 rounded-xl border transition cursor-pointer space-y-2 ${
                      isCurrent 
                        ? 'hv-pill-indigo shadow-sm' 
                        : 'bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border-[var(--border-primary)] hover:border-indigo-500/50 shadow'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[var(--bg-surface)] text-indigo-500 font-bold flex items-center justify-center text-xs border border-[var(--border-subtle)] shrink-0">
                          {user.name ? user.name.charAt(0) : 'U'}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5 truncate">
                            <span className="truncate">{user.name}</span>
                            {isCurrent && <span className="text-[9px] bg-indigo-600 text-white hv-keep-white px-1.5 py-0.2 rounded shrink-0">(Active)</span>}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate">{user.email}</div>
                        </div>
                      </div>

                      {canChangeThisRole ? (
                        <select
                          value={userRole}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => handleRoleSelectChange(user, e.target.value as UserRole)}
                          className={`text-[10px] font-mono border px-2 py-1 rounded-lg cursor-pointer ${meta.badgeColor}`}
                        >
                          {ALL_USER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className={`text-[10px] font-mono border px-2 py-1 rounded-lg shrink-0 ${meta.badgeColor}`}>
                          {userRole}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* PIN Verification prompt when switching user */
          <form onSubmit={handleSwitchSubmit} className="bg-[var(--bg-elevated)] p-5 rounded-2xl border border-indigo-500/40 space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Lock className="w-4 h-4 text-indigo-500" />
                <span>Switching User to: <strong className="text-indigo-500">{selectedUserToSwitch.name}</strong></span>
              </h4>

              <button
                type="button"
                onClick={() => setSelectedUserToSwitch(null)}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                ← Back to User List
              </button>
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold text-xs mb-1">
                Enter 4-Digit Security PIN for {selectedUserToSwitch.name}:
              </label>
              <input
                type="password"
                maxLength={6}
                autoFocus
                value={enteredPin}
                onChange={(e) => {
                  setEnteredPin(e.target.value);
                  setPinError('');
                }}
                placeholder="Enter Security PIN"
                className="w-full hv-input border rounded-xl p-3 text-center text-lg font-mono tracking-widest focus:border-indigo-500 focus:outline-none"
              />
              {pinError && <p className="text-xs text-rose-500 mt-1 font-semibold">{pinError}</p>}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedUserToSwitch(null)}
                className="px-4 py-2 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-semibold rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold rounded-xl shadow-lg shadow-indigo-600/30 flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Switch Active Login</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
