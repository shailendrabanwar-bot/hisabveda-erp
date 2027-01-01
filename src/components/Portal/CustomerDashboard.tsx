import React, { useEffect, useMemo, useState } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  updatePassword,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  HelpCircle,
  KeyRound,
  Laptop,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  Lock,
  LogOut,
  MailCheck,
  Menu,
  MessageSquare,
  Monitor,
  PlayCircle,
  Receipt,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserCog,
  X,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import {
  CompanyDetails,
  DeviceTransferRequest,
  LicenseEdition,
  LicenseInfo,
  LicenseValidity,
  PortalLicenseItem,
  PortalOrder,
  PortalTabId,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  UserProfile,
} from '../../types';
import {
  buildMergedOrdersList,
  CheckoutPaymentConfig,
  compressQrImageToDataUrl,
  computeSelfServiceTransferQuota,
  createSupportTicket,
  createUpgradeOrderRequest,
  DesktopReleaseNoteItem,
  fetchDesktopReleasesList,
  fetchPublicPaymentConfig,
  fetchUserDeviceTransferRequests,
  fetchUserOrders,
  fetchUserPortalLicenses,
  fetchUserPortalProfile,
  fetchUserSupportTickets,
  filterOwnedPortalLicenses,
  formatInrAmount,
  formatReceiptDate,
  isSuperAdminPortalEmail,
  listAllDeviceTransferRequestsForAdmin,
  listAllOrdersForAdmin,
  listAllSupportTicketsForAdmin,
  loadCachedPaymentConfig,
  normalizePortalEntityName,
  OFFICIAL_RECEIPT_ISSUER,
  OwnedPortalLicenseItem,
  PORTAL_PLAN_CATALOG,
  replySupportTicketAsAdmin,
  resolveOwnSupportTicket,
  reviewDeviceTransferRequestAsAdmin,
  savePublicPaymentConfigAsAdmin,
  saveUserPortalProfile,
  submitDeviceTransferRequest,
  updateOrderStatusAsAdmin,
} from '../../utils/customerPortal';
import { getOrGenerateMachineId, TrialStatus } from '../../utils/license';
import { listAdminDeviceAlerts } from '../../utils/deviceLock';
import {
  APP_VERSION,
  GITHUB_RELEASES_LATEST_PAGE_URL,
  WINDOWS_SETUP_ZIP_DOWNLOAD_URL,
  WINDOWS_SETUP_ZIP_NAME,
  WINDOWS_ZIP_INSTALL_STEPS,
} from '../../utils/version';
import { SnaLogo } from '../SnaLogo';
import { OrderReceiptModal } from './OrderReceiptModal';
import { UpgradePlanModal } from './UpgradePlanModal';
import { VerifiedLeadsLogPanel } from '../Security/VerifiedLeadsLogPanel';
import { CustomerLicenseManagerPanel } from '../Security/CustomerLicenseManagerPanel';

interface CustomerDashboardProps {
  firebaseUser: FirebaseUser;
  sessionUser: UserProfile;
  companyDetails: CompanyDetails;
  activeLicense?: LicenseInfo;
  trialStatus: TrialStatus;
  isSuperAdmin: boolean;
  canOpenAdminLicenseGenerator: boolean;
  onOpenWebErp: () => void;
  onOpenErpAdminPanel?: () => void;
  onOpenQuickIndustryDemo?: () => void;
  onOpenAdminLicenseGenerator?: (prefill?: {
    hwid?: string;
    ownerName?: string;
    whatsapp?: string;
  }) => void;
  onOpenMarketingHome?: () => void;
  onProfileSynced?: (updated: UserProfile) => void;
  onLogout: () => void;
}

const PORTAL_FAQ_ITEMS = [
  {
    q: 'How do I transfer my license if I format Windows or switch to a new PC?',
    a: 'Go to My Licenses & Devices, enter your new PC Hardware ID (HV-HWID-...) and select a reason. Every commercial license includes 2 self-service device resets per calendar year. Beyond 2 resets/year, you can raise an Admin Approval request from the same screen.',
  },
  {
    q: 'Does Lifetime License require any annual renewal fee?',
    a: 'No. Lifetime licenses are a one-time payment and never expire. You continue receiving Windows desktop updates and portal access without mandatory AMC charges.',
  },
  {
    q: 'Why does my Official Payment & License Receipt not show 18% GST separately?',
    a: 'Receipts are issued cleanly by HisabVeda Infotech as an Official Payment & License Receipt without charging separate GST until an Issuer GSTIN is configured in billing settings.',
  },
  {
    q: 'Can I switch between Starter, Business Pro, or CA & Enterprise Suite later?',
    a: 'Yes. Open Billing & Official Order Receipts and click "Upgrade Plan / Switch to Lifetime" to move to a higher edition or convert an Annual license to Lifetime.',
  },
  {
    q: 'Can I run HisabVeda ERP both on Windows Desktop (.exe) and Web Browser?',
    a: 'Yes. Sign in with the exact same Google/Email account on both the Windows app and hisabveda.com Web ERP to sync your company ledgers, or switch to Private Local Mode inside Desktop settings.',
  },
];

const TUTORIAL_CARDS = [
  {
    id: 'gst-billing',
    title: 'GST Tax Invoice & Dynamic UPI QR Setup',
    duration: '4 min guide',
    category: 'GST Billing',
    steps: [
      'Open Company Settings -> GST & Firm Details and save your Firm Name, State Code, and optional GSTIN.',
      'Add Bank Account & UPI ID so every A4/Thermal invoice embeds an amount-locked payment QR automatically.',
      'Press F8 (Sales Invoice), select Party & Items with HSN rates — CGST/SGST or IGST calculates automatically.',
    ],
  },
  {
    id: 'backup-sync',
    title: 'Cloud Sync & 1-Click JSON Backup Safety',
    duration: '3 min guide',
    category: 'Backup & Security',
    steps: [
      'Ensure your account email is verified to keep multi-counter Cloud Sync active across devices.',
      'Open Security & Backup Center to download a complete encrypted/JSON company snapshot anytime.',
      'Enable Master Security PIN to lock sensitive company deletions and financial year rollovers.',
    ],
  },
  {
    id: 'hwid-transfer',
    title: 'Windows App Install & HV-LIC-V3 Activation',
    duration: '3 min guide',
    category: 'Desktop Licensing',
    steps: [
      `Download ${WINDOWS_SETUP_ZIP_NAME} from the Downloads & Guides tab (${WINDOWS_ZIP_INSTALL_STEPS}).`,
      'Open Licensing Center inside the Desktop app and copy your Machine Hardware ID (HV-HWID-...).',
      'Paste your HV-LIC-V3 certificate and ACT-XXXX-XXXX code from My Licenses & Devices.',
    ],
  },
  {
    id: 'ai-scanner',
    title: 'AI Purchase Bill & Bank Statement Automation',
    duration: '5 min guide',
    category: 'AI Automation',
    steps: [
      'In Purchases, upload any supplier PDF or bill photo — AI reads party GSTIN, HSN, qty, and freight.',
      'In Bank Reconciliation, import bank CSV/PDF passbooks to match vouchers and flag uncleared entries.',
      'Verify extracted totals once and save directly to Double-Entry Books.',
    ],
  },
];

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({
  firebaseUser,
  sessionUser,
  companyDetails,
  activeLicense,
  trialStatus,
  isSuperAdmin,
  canOpenAdminLicenseGenerator,
  onOpenWebErp,
  onOpenErpAdminPanel,
  onOpenQuickIndustryDemo,
  onOpenAdminLicenseGenerator,
  onOpenMarketingHome,
  onProfileSynced,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<PortalTabId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Remote & merged state
  const [isLoadingPortal, setIsLoadingPortal] = useState(true);
  const [portalError, setPortalError] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [emailVerified, setEmailVerified] = useState<boolean>(firebaseUser.emailVerified);
  const [resendingVerify, setResendingVerify] = useState(false);

  const [licenses, setLicenses] = useState<OwnedPortalLicenseItem[]>([]);
  const [transfers, setTransfers] = useState<DeviceTransferRequest[]>([]);
  const [cloudOrders, setCloudOrders] = useState<PortalOrder[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [releases, setReleases] = useState<DesktopReleaseNoteItem[]>([]);

  // Admin queues
  const [adminTransfers, setAdminTransfers] = useState<DeviceTransferRequest[]>([]);
  const [adminOrders, setAdminOrders] = useState<PortalOrder[]>([]);
  const [adminTickets, setAdminTickets] = useState<SupportTicket[]>([]);
  const [loadingAdminQueue, setLoadingAdminQueue] = useState(false);
  const [unreadDeviceAlertsCount, setUnreadDeviceAlertsCount] = useState<number>(0);

  // Profile form state (with clean HisabVeda Infotech fallback for admin & legacy placeholders)
  const sanitizeAdminDisplayName = (rawName?: string | null): string => {
    const normalized = normalizePortalEntityName(rawName);
    if (
      isSuperAdmin &&
      (!normalized ||
        normalized.toLowerCase() === 'shailendrabanwar' ||
        normalized.toLowerCase() === 'admin user' ||
        normalized.toLowerCase() === 'administrator')
    ) {
      return OFFICIAL_RECEIPT_ISSUER.issuerName;
    }
    return normalized;
  };

  const [fullName, setFullName] = useState(
    sanitizeAdminDisplayName(sessionUser.name) || (isSuperAdmin ? OFFICIAL_RECEIPT_ISSUER.issuerName : '')
  );
  const [businessName, setBusinessName] = useState(
    normalizePortalEntityName(sessionUser.businessName) ||
      normalizePortalEntityName(companyDetails.name) ||
      (isSuperAdmin ? OFFICIAL_RECEIPT_ISSUER.issuerName : '')
  );
  const [phone, setPhone] = useState(
    sessionUser.phone ||
      (companyDetails.phone && companyDetails.phone !== '+91 98765 43210' ? companyDetails.phone : '') ||
      (isSuperAdmin ? OFFICIAL_RECEIPT_ISSUER.phone : '')
  );
  const [address, setAddress] = useState(
    sessionUser.address ||
      (companyDetails.address && !companyDetails.address.includes('Cyber Hub, New Delhi')
        ? companyDetails.address
        : '') ||
      (isSuperAdmin ? OFFICIAL_RECEIPT_ISSUER.address : '')
  );
  const [gstin, setGstin] = useState(sessionUser.gstin || companyDetails.gstin || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Password security form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Device Transfer / Reset HWID form
  const [transferLicenseId, setTransferLicenseId] = useState('');
  const [newHwidInput, setNewHwidInput] = useState('');
  const [pendingRebindCheck, setPendingRebindCheck] = useState(false);
  const [transferReasonPreset, setTransferReasonPreset] = useState('Windows Format / OS Reinstall');
  const [transferReasonCustom, setTransferReasonCustom] = useState('');
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  // Support ticket & FAQ states
  const [ticketCategory, setTicketCategory] = useState<SupportTicketCategory>('LICENSE_HWID');
  const [ticketPriority, setTicketPriority] = useState<SupportTicketPriority>('NORMAL');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [activeTutorialId, setActiveTutorialId] = useState<string | null>(null);

  // Modals & copy feedback
  const [selectedReceiptOrder, setSelectedReceiptOrder] = useState<PortalOrder | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Admin inline review editors
  const [adminTransferEdits, setAdminTransferEdits] = useState<
    Record<string, { note: string; cert: string; code: string }>
  >({});
  const [adminTicketReplies, setAdminTicketReplies] = useState<Record<string, string>>({});

  // Super Admin Checkout Payment & UPI QR Configuration
  const [adminPaymentCfg, setAdminPaymentCfg] = useState<CheckoutPaymentConfig>(() =>
    loadCachedPaymentConfig()
  );
  const [savingPaymentCfg, setSavingPaymentCfg] = useState(false);

  const showSuccessToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? '' : prev)), 3200);
  };

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const currentUserEmail = (firebaseUser.email || sessionUser.email || '').trim().toLowerCase();
  const isStrictSuperAdmin = isSuperAdminPortalEmail(currentUserEmail);

  const loadAllPortalData = async () => {
    setIsLoadingPortal(true);
    setPortalError('');
    try {
      const remoteProfile = await fetchUserPortalProfile(firebaseUser.uid).catch(() => null);
      const resolvedFullName =
        sanitizeAdminDisplayName(remoteProfile?.name) ||
        fullName ||
        sessionUser.name;
      const resolvedBusinessName =
        normalizePortalEntityName(remoteProfile?.businessName) ||
        businessName ||
        normalizePortalEntityName(companyDetails.name);

      const [
        licList,
        transferList,
        orderList,
        ticketList,
        releaseList,
        adminAlertsList,
      ] = await Promise.all([
        fetchUserPortalLicenses(firebaseUser.uid, activeLicense, trialStatus, {
          ownerEmail: currentUserEmail,
          isSuperAdmin: isStrictSuperAdmin,
          customerName: resolvedFullName,
          businessName: resolvedBusinessName,
          userProfile: remoteProfile as (Partial<UserProfile> & Record<string, any>) | null,
        }),
        fetchUserDeviceTransferRequests(firebaseUser.uid).catch(() => []),
        fetchUserOrders(firebaseUser.uid).catch(() => []),
        fetchUserSupportTickets(firebaseUser.uid).catch(() => []),
        fetchDesktopReleasesList(),
        isSuperAdmin && (firebaseUser.emailVerified || Boolean(firebaseUser.phoneNumber))
          ? listAdminDeviceAlerts().catch(() => [])
          : Promise.resolve([]),
      ]);

      if (remoteProfile) {
        setFullName((prev) => sanitizeAdminDisplayName(remoteProfile.name) || prev);
        setBusinessName((prev) => normalizePortalEntityName(remoteProfile.businessName) || prev);
        setPhone((prev) => remoteProfile.phone || prev);
        setAddress((prev) => remoteProfile.address || prev);
        setGstin((prev) => remoteProfile.gstin || prev);
      }
      const strictlyOwnedLicenses = filterOwnedPortalLicenses(licList, {
        uid: firebaseUser.uid,
        email: currentUserEmail,
      });
      setLicenses(strictlyOwnedLicenses);
      const firstPaid = strictlyOwnedLicenses.find(
        (l) => l.isLicensed && l.validity !== 'TRIAL' && l.isPaidCommercial !== false
      );
      if (firstPaid && !transferLicenseId) {
        setTransferLicenseId(firstPaid.licenseSerial || firstPaid.id);
      }
      setTransfers(transferList);
      setCloudOrders(orderList);
      setTickets(ticketList);
      setReleases(releaseList);
      if (isSuperAdmin) {
        setUnreadDeviceAlertsCount(adminAlertsList.filter((a) => a.status === 'UNREAD').length);
      }
    } catch (err: any) {
      setPortalError(err?.message || 'Unable to load some portal records.');
    } finally {
      setIsLoadingPortal(false);
    }
  };

  useEffect(() => {
    setEmailVerified(firebaseUser.emailVerified);
    void loadAllPortalData();
  }, [firebaseUser.uid, firebaseUser.emailVerified]);

  const loadAdminQueues = async () => {
    if (!isSuperAdmin || (!firebaseUser.emailVerified && !firebaseUser.phoneNumber)) return;
    setLoadingAdminQueue(true);
    try {
      const [allTransfers, allOrders, allTickets, payCfg, adminAlertsList] = await Promise.all([
        listAllDeviceTransferRequestsForAdmin().catch(() => []),
        listAllOrdersForAdmin().catch(() => []),
        listAllSupportTicketsForAdmin().catch(() => []),
        fetchPublicPaymentConfig().catch(() => loadCachedPaymentConfig()),
        listAdminDeviceAlerts().catch(() => []),
      ]);
      setAdminTransfers(allTransfers);
      setAdminOrders(allOrders);
      setAdminTickets(allTickets);
      setAdminPaymentCfg(payCfg);
      setUnreadDeviceAlertsCount(adminAlertsList.filter((a) => a.status === 'UNREAD').length);
    } finally {
      setLoadingAdminQueue(false);
    }
  };

  useEffect(() => {
    if (isSuperAdmin && activeTab === 'admin') {
      void loadAdminQueues();
    }
    if (!isSuperAdmin && activeTab === 'admin') {
      setActiveTab('overview');
    }
  }, [isSuperAdmin, activeTab]);

  const ownedLicenses = useMemo(
    () =>
      filterOwnedPortalLicenses(licenses, {
        uid: firebaseUser.uid,
        email: currentUserEmail,
      }),
    [licenses, firebaseUser.uid, currentUserEmail]
  );

  const paidLicenses = useMemo(
    () =>
      ownedLicenses.filter(
        (l) =>
          l.isLicensed &&
          l.validity !== 'TRIAL' &&
          l.isPaidCommercial !== false &&
          (isStrictSuperAdmin || !l.isDemoOrPlaceholder)
      ),
    [ownedLicenses, isStrictSuperAdmin]
  );

  const activeTrialLicense = useMemo(
    () => ownedLicenses.find((l) => l.validity === 'TRIAL' || l.source === 'TRIAL') || null,
    [ownedLicenses]
  );

  const hasOnlyTrial = paidLicenses.length === 0;

  const primaryLicense = useMemo(
    () => paidLicenses[0] || activeTrialLicense || ownedLicenses[0] || null,
    [paidLicenses, activeTrialLicense, ownedLicenses]
  );

  const trialDaysLabel =
    activeTrialLicense?.trialDaysTotal ||
    (trialStatus?.daysRemaining && trialStatus.daysRemaining > 7
      ? trialStatus.daysRemaining >= 25
        ? 30
        : 15
      : trialStatus?.maxTrialDays || 7);

  const mergedOrders = useMemo(
    () =>
      buildMergedOrdersList(cloudOrders, paidLicenses, {
        ownerUid: firebaseUser.uid,
        ownerEmail: firebaseUser.email || sessionUser.email || '',
        customerName: fullName,
        businessName,
        phone,
        address,
        customerGstin: gstin,
      }),
    [cloudOrders, paidLicenses, firebaseUser.uid, firebaseUser.email, sessionUser.email, fullName, businessName, phone, address, gstin]
  );

  const transferQuota = useMemo(
    () => computeSelfServiceTransferQuota(transfers),
    [transfers]
  );

  const latestRelease = releases[0] || {
    version: APP_VERSION,
    tagName: `v${APP_VERSION}`,
    publishedAt: 'Latest',
    title: `HisabVeda ERP v${APP_VERSION}`,
    exeUrl: WINDOWS_SETUP_ZIP_DOWNLOAD_URL || GITHUB_RELEASES_LATEST_PAGE_URL,
    exeName: WINDOWS_SETUP_ZIP_NAME,
    notes: [],
  };

  const hasPasswordProvider = firebaseUser.providerData.some(
    (p) => p.providerId === 'password'
  );

  const handleRefreshEmailVerification = async () => {
    setResendingVerify(true);
    try {
      await firebaseUser.reload();
      const verified = Boolean(auth.currentUser?.emailVerified);
      setEmailVerified(verified);
      if (verified) {
        showSuccessToast('Email verified! Full portal saves and cloud sync unlocked.');
        void loadAllPortalData();
      } else {
        setPortalError('Email still shows unverified. Open the verification link sent to your inbox first.');
      }
    } catch {
      setPortalError('Could not refresh verification status.');
    } finally {
      setResendingVerify(false);
    }
  };

  const handleResendVerificationEmail = async () => {
    setResendingVerify(true);
    setPortalError('');
    try {
      await sendEmailVerification(firebaseUser);
      showSuccessToast(`Verification link sent to ${firebaseUser.email}`);
    } catch (err: any) {
      setPortalError(err?.message || 'Unable to send verification email right now.');
    } finally {
      setResendingVerify(false);
    }
  };

  const handleDownloadLicenseFile = (lic: OwnedPortalLicenseItem) => {
    if (
      !lic.certificate ||
      !lic.isLicensed ||
      lic.validity === 'TRIAL' ||
      lic.isPaidCommercial === false
    ) {
      return;
    }
    const content = [
      'HISABVEDA ERP — SIGNED COMMERCIAL LICENSE CERTIFICATE',
      '======================================================',
      `Issued By: ${OFFICIAL_RECEIPT_ISSUER.issuerName} (${OFFICIAL_RECEIPT_ISSUER.website})`,
      `Owner / Company: ${lic.registeredOwner}`,
      `Edition: ${lic.editionBadge}`,
      `License Serial: ${lic.licenseSerial}`,
      `Bound Hardware ID (HWID): ${lic.hwid}`,
      `Activated Date: ${lic.activatedDate}`,
      `Valid Until: ${lic.expiryDate}`,
      '',
      '1. Signed Certificate (HV-LIC-V3):',
      lic.certificate || 'N/A',
      '',
      '2. Single-Use Activation Code:',
      lic.activationCode || 'N/A',
      '',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HisabVeda-License-${lic.licenseSerial || 'Key'}.hvlic.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSubmitDeviceTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalError('');
    if (!emailVerified) {
      setPortalError('Please verify your email address first before submitting a HWID reset.');
      return;
    }
    const targetLic =
      paidLicenses.find((l) => (l.licenseSerial || l.id) === transferLicenseId) || paidLicenses[0];
    if (!targetLic) {
      setPortalError('No commercial license record found to transfer.');
      return;
    }
    const finalNewHwid = pendingRebindCheck
      ? 'PENDING_NEW_PC_FORMAT'
      : newHwidInput.trim().toUpperCase();
    if (
      !pendingRebindCheck &&
      (!finalNewHwid || (!finalNewHwid.startsWith('HV-HWID-') && !finalNewHwid.startsWith('HV-MOB-')))
    ) {
      setPortalError(
        'Enter the new Machine ID starting with HV-HWID-... or HV-MOB-..., or check "Pending Rebind After OS Format".'
      );
      return;
    }
    const finalReason =
      transferReasonPreset === 'Custom Reason'
        ? transferReasonCustom.trim()
        : transferReasonCustom.trim()
          ? `${transferReasonPreset}: ${transferReasonCustom.trim()}`
          : transferReasonPreset;

    setSubmittingTransfer(true);
    try {
      const created = await submitDeviceTransferRequest({
        ownerUid: firebaseUser.uid,
        ownerEmail: firebaseUser.email || sessionUser.email || '',
        ownerName: fullName || sessionUser.name,
        licenseId: targetLic.licenseSerial || targetLic.id,
        edition: targetLic.edition,
        validity: targetLic.validity,
        oldHwid: targetLic.hwid || getOrGenerateMachineId(),
        newHwid: finalNewHwid,
        reason: finalReason,
        existingTransfers: transfers,
      });
      setTransfers((prev) => [created, ...prev]);
      setNewHwidInput('');
      setTransferReasonCustom('');
      setPendingRebindCheck(false);
      showSuccessToast(
        created.requestType === 'SELF_SERVICE'
          ? `Self-service device reset recorded (${transferQuota.remaining - 1} left for ${transferQuota.yearKey}).`
          : 'Annual self-service limit reached. Admin approval request submitted!'
      );
    } catch (err: any) {
      setPortalError(err?.message || 'Failed to submit HWID reset request.');
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalError('');
    if (!emailVerified) {
      setPortalError('Please verify your email address first before saving profile changes.');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await saveUserPortalProfile(firebaseUser.uid, {
        name: fullName,
        email: firebaseUser.email || sessionUser.email || '',
        role: sessionUser.role || 'ADMIN',
        companyId: sessionUser.companyId,
        pin: sessionUser.pin,
        businessName,
        phone,
        address,
        gstin,
      });
      if (auth.currentUser && fullName.trim()) {
        await updateProfile(auth.currentUser, { displayName: fullName.trim() }).catch(() => {});
      }
      onProfileSynced?.(updated);
      showSuccessToast('Profile & business details saved.');
    } catch (err: any) {
      setPortalError(err?.message || 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);
    if (newPassword.length < 6) {
      setPasswordStatus({ type: 'err', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    if (!firebaseUser.email) {
      setPasswordStatus({ type: 'err', text: 'No email found on account.' });
      return;
    }
    if (!currentPassword) {
      setPasswordStatus({ type: 'err', text: 'Enter your current password to verify identity.' });
      return;
    }
    setSavingPassword(true);
    try {
      const cred = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
      await reauthenticateWithCredential(firebaseUser, cred);
      await updatePassword(firebaseUser, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordStatus({ type: 'ok', text: 'Password updated successfully.' });
    } catch (err: any) {
      setPasswordStatus({
        type: 'err',
        text:
          err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential'
            ? 'Current password is incorrect.'
            : err?.message || 'Could not update password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSendPasswordResetForGoogleUser = async () => {
    if (!firebaseUser.email) return;
    setSavingPassword(true);
    setPasswordStatus(null);
    try {
      await sendPasswordResetEmail(auth, firebaseUser.email);
      setPasswordStatus({
        type: 'ok',
        text: `Password setup/reset link sent to ${firebaseUser.email}. Check Inbox or Spam.`,
      });
    } catch (err: any) {
      setPasswordStatus({ type: 'err', text: err?.message || 'Failed to send password email.' });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCreateSupportTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setPortalError('');
    if (!emailVerified) {
      setPortalError('Please verify your email before raising a support ticket.');
      return;
    }
    setSubmittingTicket(true);
    try {
      const created = await createSupportTicket({
        ownerUid: firebaseUser.uid,
        ownerEmail: firebaseUser.email || sessionUser.email || '',
        ownerName: fullName || sessionUser.name,
        phone,
        category: ticketCategory,
        priority: ticketPriority,
        subject: ticketSubject,
        description: ticketDesc,
      });
      setTickets((prev) => [created, ...prev]);
      setTicketSubject('');
      setTicketDesc('');
      showSuccessToast('Support ticket raised. Our team will respond shortly.');
    } catch (err: any) {
      setPortalError(err?.message || 'Unable to submit support ticket.');
    } finally {
      setSubmittingTicket(false);
    }
  };

  const navItems: Array<{
    id: PortalTabId;
    label: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'licenses', label: 'My Licenses & Devices', icon: KeyRound },
    { id: 'downloads', label: 'Downloads & Guides', icon: Download },
    { id: 'billing', label: 'Billing & Receipts', icon: Receipt },
    { id: 'profile', label: 'Profile & Security', icon: UserCog },
    { id: 'support', label: 'Support & Tutorials', icon: LifeBuoy },
    ...(isSuperAdmin
      ? [{ id: 'admin' as PortalTabId, label: 'Super Admin Queue', icon: ShieldCheck }]
      : []),
  ];

  const activeNavTitle =
    navItems.find((item) => item.id === activeTab)?.label || 'Overview';

  const activeDevicesLabel = hasOnlyTrial
    ? '1/1 Trial Device'
    : primaryLicense
      ? `1/${primaryLicense.maxSeats === 999 ? 'Unlimited' : primaryLicense.maxSeats} Active`
      : '0/1 Active';

  const activeValidityLabel = hasOnlyTrial
    ? activeTrialLicense?.status === 'EXPIRED'
      ? `${trialDaysLabel}-Day Free Trial — Expired`
      : `${trialDaysLabel}-Day Free Trial — ${activeTrialLicense?.daysRemaining ?? trialStatus.daysRemaining} Days Remaining`
    : primaryLicense
      ? primaryLicense.validity === 'LIFETIME'
        ? 'Lifetime — Never Expires'
        : `${primaryLicense.daysRemaining} Days Remaining`
      : `${trialDaysLabel}-Day Free Trial`;

  const whatsappDirectHref = `https://wa.me/${OFFICIAL_RECEIPT_ISSUER.whatsappNumber}?text=${encodeURIComponent(
    `Hello HisabVeda Support,\nAccount Email: ${firebaseUser.email || sessionUser.email}\nBusiness: ${businessName || fullName}\nHWID: ${primaryLicense?.hwid || getOrGenerateMachineId()}\nI need assistance with:`
  )}`;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 text-slate-800">
      {/* Brand */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <SnaLogo size="sm" showText={false} />
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-slate-900 truncate">
              {OFFICIAL_RECEIPT_ISSUER.issuerName}
            </div>
            <div className="text-[11px] font-medium text-slate-500 truncate">
              Customer &amp; License Portal
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
              <span className="truncate flex-1 text-left">{item.label}</span>
              {item.id === 'admin' && unreadDeviceAlertsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold leading-none shrink-0">
                  {unreadDeviceAlertsCount}
                </span>
              )}
            </button>
          );
        })}

        {/* Super Admin Direct Switcher Controls */}
        {isSuperAdmin && (
          <div className="pt-4 mt-4 border-t border-slate-200 space-y-2">
            <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-amber-700">
              Super Admin Switcher
            </div>
            {canOpenAdminLicenseGenerator && onOpenAdminLicenseGenerator && (
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onOpenAdminLicenseGenerator();
                }}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold transition cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <KeyRound className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="truncate">HV-LIC-V3 Generator</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
            {onOpenErpAdminPanel && (
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onOpenErpAdminPanel();
                }}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="truncate">ERP Admin Panel</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
            {onOpenQuickIndustryDemo && (
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onOpenQuickIndustryDemo();
                }}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition cursor-pointer shadow-sm"
              >
                <span className="flex items-center gap-2 truncate">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span className="truncate">Launch Industry Demo</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>
        )}
      </nav>

      {/* Bottom Workspace Switch & Sign Out */}
      <div className="p-3 border-t border-slate-200 space-y-2 bg-slate-50/80">
        <button
          type="button"
          onClick={onOpenWebErp}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-indigo-50 border border-slate-300 text-slate-800 text-xs font-bold transition cursor-pointer"
        >
          <Laptop className="w-4 h-4 text-indigo-600" />
          <span>Open Web ERP</span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-semibold transition cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="hv-marketing-font min-h-[100dvh] w-full bg-slate-50 text-slate-800 flex">
      {/* Desktop Fixed Sidebar (260px) */}
      <aside className="hidden lg:block w-[260px] shrink-0 sticky top-0 h-[100dvh]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-[272px] max-w-[82vw] h-full z-10 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                <span>hisabveda.com</span>
                <span>/</span>
                <span className="text-slate-900 font-bold truncate">{activeNavTitle}</span>
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {normalizePortalEntityName(businessName) ||
                  sanitizeAdminDisplayName(fullName) ||
                  OFFICIAL_RECEIPT_ISSUER.issuerName}{' '}
                ({firebaseUser.email || sessionUser.email})
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isSuperAdmin && canOpenAdminLicenseGenerator && onOpenAdminLicenseGenerator && (
              <button
                type="button"
                onClick={() => onOpenAdminLicenseGenerator()}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                <span>Admin Keygen</span>
              </button>
            )}

            {onOpenMarketingHome && (
              <button
                type="button"
                onClick={onOpenMarketingHome}
                className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <span>Website</span>
                <ExternalLink className="w-3 h-3 text-slate-400" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenWebErp}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Laptop className="w-3.5 h-3.5" />
              <span>Open Web ERP</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {/* Email Verification Alert Banner if unverified */}
          {!emailVerified && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-amber-900">
                    Email Verification Required to Save Changes &amp; Submit Requests
                  </div>
                  <p className="text-amber-800">
                    We sent a verification link to <span className="font-semibold">{firebaseUser.email}</span>. Click it, then refresh status.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResendVerificationEmail}
                  disabled={resendingVerify}
                  className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-900 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                >
                  Resend Link
                </button>
                <button
                  type="button"
                  onClick={handleRefreshEmailVerification}
                  disabled={resendingVerify}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                >
                  {resendingVerify ? 'Checking...' : 'I Verified'}
                </button>
              </div>
            </div>
          )}

          {/* Feedback Banners */}
          {toastMsg && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{toastMsg}</span>
              </span>
              <button
                type="button"
                onClick={() => setToastMsg('')}
                className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {portalError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-900 rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{portalError}</span>
              </span>
              <button
                type="button"
                onClick={() => setPortalError('')}
                className="text-rose-700 hover:text-rose-950 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {isLoadingPortal ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              <p className="text-xs font-semibold text-slate-500">
                Loading your Customer Portal &amp; License records...
              </p>
            </div>
          ) : (
            <>
              {/* ==================== TAB 1: OVERVIEW ==================== */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                        Welcome back,{' '}
                        {isSuperAdmin &&
                        (!fullName || fullName === OFFICIAL_RECEIPT_ISSUER.issuerName)
                          ? OFFICIAL_RECEIPT_ISSUER.issuerName
                          : fullName.split(' ')[0] || OFFICIAL_RECEIPT_ISSUER.issuerName}
                      </h1>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Manage your HisabVeda ERP licenses, hardware IDs, Windows downloads, and official receipts.
                      </p>
                    </div>
                    {isSuperAdmin && (
                      <div className="flex flex-wrap items-center gap-2">
                        {canOpenAdminLicenseGenerator && onOpenAdminLicenseGenerator && (
                          <button
                            type="button"
                            onClick={() => onOpenAdminLicenseGenerator()}
                            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Issue HV-LIC-V3 License</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveTab('admin')}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Admin Approvals Queue</span>
                          {unreadDeviceAlertsCount > 0 && (
                            <span className="ml-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold leading-none">
                              {unreadDeviceAlertsCount}
                            </span>
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Top 4 Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    {/* Card 1: Active Plan & Validity */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 shadow-xs">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Active Plan &amp; Validity</span>
                        <ShieldCheck className="w-4 h-4 text-indigo-600" />
                      </div>
                      <div className="text-base font-extrabold text-slate-900">
                        {hasOnlyTrial
                          ? `${trialDaysLabel}-Day Free Trial — ${
                              activeTrialLicense?.status === 'EXPIRED' ? 'Expired' : 'Active'
                            }`
                          : primaryLicense
                            ? PORTAL_PLAN_CATALOG[primaryLicense.edition]?.title
                            : `${trialDaysLabel}-Day Free Trial`}
                      </div>
                      <div
                        className={`text-xs font-bold tabular-nums ${
                          !hasOnlyTrial && primaryLicense?.validity === 'LIFETIME'
                            ? 'text-emerald-700'
                            : primaryLicense?.status === 'EXPIRED'
                              ? 'text-rose-600'
                              : 'text-indigo-700'
                        }`}
                      >
                        {activeValidityLabel}
                      </div>
                    </div>

                    {/* Card 2: Registered Devices */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 shadow-xs">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Registered Devices</span>
                        <Monitor className="w-4 h-4 text-sky-600" />
                      </div>
                      <div className="text-base font-extrabold text-slate-900 font-mono tabular-nums">
                        {activeDevicesLabel}
                      </div>
                      <div className="text-xs text-slate-500 font-mono truncate">
                        {primaryLicense?.hwid || getOrGenerateMachineId()}
                      </div>
                    </div>

                    {/* Card 3: Latest Desktop App Version */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 shadow-xs">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Latest Desktop Version</span>
                        <Download className="w-4 h-4 text-emerald-600" />
                      </div>
                      <div className="text-base font-extrabold text-slate-900 font-mono tabular-nums">
                        {latestRelease.tagName}
                      </div>
                      <a
                        href={latestRelease.exeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Windows .exe</span>
                      </a>
                    </div>

                    {/* Card 4: Account Status */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2 shadow-xs">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>Account Status</span>
                        <UserCheck className="w-4 h-4 text-emerald-600" />
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-md text-xs font-bold border ${
                            emailVerified
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {emailVerified ? 'Verified Active' : 'Verification Pending'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {transferQuota.remaining}/{transferQuota.limit} self-service resets left ({transferQuota.yearKey})
                      </div>
                    </div>
                  </div>

                  {/* Quick Action Shortcuts */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Quick Action Shortcuts
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            !hasOnlyTrial &&
                            primaryLicense?.isLicensed &&
                            primaryLicense.validity !== 'TRIAL' &&
                            primaryLicense.certificate
                          ) {
                            void copyText(primaryLicense.certificate, 'quick-cert');
                            showSuccessToast('HV-LIC-V3 Certificate copied to clipboard.');
                          } else {
                            setActiveTab('licenses');
                          }
                        }}
                        className="p-4 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 text-left transition flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            {copiedId === 'quick-cert'
                              ? 'Certificate Copied!'
                              : !hasOnlyTrial &&
                                  primaryLicense?.isLicensed &&
                                  primaryLicense.validity !== 'TRIAL' &&
                                  primaryLicense.certificate
                                ? 'Copy License Key'
                                : 'View Trial & License Status'}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {!hasOnlyTrial &&
                            primaryLicense?.isLicensed &&
                            primaryLicense.validity !== 'TRIAL' &&
                            primaryLicense.certificate
                              ? '1-click copy HV-LIC-V3 certificate'
                              : 'Open My Licenses & Devices'}
                          </div>
                        </div>
                        {copiedId === 'quick-cert' ? (
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : !hasOnlyTrial &&
                          primaryLicense?.isLicensed &&
                          primaryLicense.validity !== 'TRIAL' &&
                          primaryLicense.certificate ? (
                          <Copy className="w-4 h-4 text-indigo-600 shrink-0" />
                        ) : (
                          <KeyRound className="w-4 h-4 text-indigo-600 shrink-0" />
                        )}
                      </button>

                      <a
                        href={latestRelease.exeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-4 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 text-left transition flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            Download Latest Installer
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                            {latestRelease.exeName}
                          </div>
                        </div>
                        <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                      </a>

                      <button
                        type="button"
                        onClick={() => setActiveTab('support')}
                        className="p-4 rounded-xl border border-slate-200 hover:border-sky-300 hover:bg-sky-50/40 text-left transition flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900">
                            Contact Support
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Tickets, guides &amp; WhatsApp help
                          </div>
                        </div>
                        <LifeBuoy className="w-4 h-4 text-sky-600 shrink-0" />
                      </button>
                    </div>
                  </div>

                  {/* Recent Orders & Active License Snapshot */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {hasOnlyTrial ? 'Active Trial Summary' : 'Active License Summary'}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('licenses')}
                          className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                        >
                          {hasOnlyTrial ? 'View Trial Details →' : 'Manage Devices →'}
                        </button>
                      </div>
                      {primaryLicense ? (
                        <div className="space-y-2 text-xs">
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">Registered Owner</span>
                            <span className="font-bold text-slate-900">
                              {normalizePortalEntityName(primaryLicense.registeredOwner) ||
                                normalizePortalEntityName(businessName) ||
                                fullName ||
                                currentUserEmail}
                            </span>
                          </div>
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">
                              {hasOnlyTrial ? 'Trial Status' : 'Edition'}
                            </span>
                            <span className="font-bold text-slate-900">
                              {hasOnlyTrial
                                ? `${trialDaysLabel}-Day Free Trial — ${
                                    primaryLicense.status === 'EXPIRED' ? 'Expired' : 'Active'
                                  }`
                                : primaryLicense.editionBadge}
                            </span>
                          </div>
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">Bound HWID</span>
                            <span className="font-mono text-slate-800 truncate max-w-[210px]">
                              {primaryLicense.hwid}
                            </span>
                          </div>
                          <div className="flex justify-between py-1.5">
                            <span className="text-slate-500">
                              {hasOnlyTrial ? 'Trial Expiry Date' : 'Activated On'}
                            </span>
                            <span className="font-mono tabular-nums text-slate-800">
                              {hasOnlyTrial ? primaryLicense.expiryDate : primaryLicense.activatedDate}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2 text-xs">
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">Registered Owner</span>
                            <span className="font-bold text-slate-900">
                              {normalizePortalEntityName(businessName) || fullName || currentUserEmail}
                            </span>
                          </div>
                          <div className="flex justify-between py-1.5 border-b border-slate-100">
                            <span className="text-slate-500">Issued By</span>
                            <span className="font-bold text-slate-900">{OFFICIAL_RECEIPT_ISSUER.issuerName}</span>
                          </div>
                          <div className="flex justify-between py-1.5">
                            <span className="text-slate-500">Support</span>
                            <span className="font-mono text-slate-700">{OFFICIAL_RECEIPT_ISSUER.phone}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Recent Official Receipts
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('billing')}
                          className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                        >
                          View All →
                        </button>
                      </div>
                      {mergedOrders.length > 0 ? (
                        <div className="space-y-2.5">
                          {mergedOrders.slice(0, 3).map((ord) => (
                            <div
                              key={ord.id}
                              className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate">
                                  {PORTAL_PLAN_CATALOG[ord.edition]?.title}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                  {ord.receiptNumber} · {formatReceiptDate(ord.createdAtMs)}
                                </div>
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="font-extrabold font-mono tabular-nums text-slate-900">
                                  {formatInrAmount(ord.amountInr)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSelectedReceiptOrder(ord)}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 font-bold text-indigo-700 cursor-pointer"
                                >
                                  Receipt
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="py-4 text-xs text-slate-500 space-y-2">
                          <p>No paid orders recorded on this account yet.</p>
                          <button
                            type="button"
                            onClick={() => setShowUpgradeModal(true)}
                            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                          >
                            Upgrade to Commercial License
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== TAB 2: MY LICENSES & DEVICES ==================== */}
              {activeTab === 'licenses' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h1 className="text-xl font-extrabold text-slate-900">
                        My Licenses &amp; Devices
                      </h1>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {hasOnlyTrial
                          ? 'View your active free trial status, expiry date, and bound Hardware ID.'
                          : 'Copy your signed HV-LIC-V3 certificates, download license backup files, or transfer your HWID to a new PC.'}
                      </p>
                    </div>
                    {!hasOnlyTrial && (
                      <button
                        type="button"
                        onClick={() => setShowUpgradeModal(true)}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 self-start cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Upgrade Edition / Switch to Lifetime</span>
                      </button>
                    )}
                  </div>

                  {hasOnlyTrial ? (
                    /* Single Clean Active Trial Card — hides all unpurchased packages, certificates & download keys */
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                              {trialDaysLabel}-Day Free Trial —{' '}
                              {activeTrialLicense?.status === 'EXPIRED' ? 'Expired' : 'Active'}
                            </h2>
                            <span
                              className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                                activeTrialLicense?.status === 'EXPIRED'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {activeTrialLicense?.status === 'EXPIRED' ? 'Expired' : 'Active'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Owner:{' '}
                            <span className="font-semibold text-slate-800">
                              {normalizePortalEntityName(activeTrialLicense?.registeredOwner) ||
                                normalizePortalEntityName(businessName) ||
                                fullName ||
                                currentUserEmail}
                            </span>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowUpgradeModal(true)}
                          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Upgrade Edition / Switch to Lifetime</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Trial Expiry Date
                          </div>
                          <div className="font-bold text-slate-900 font-mono tabular-nums text-sm">
                            {activeTrialLicense?.expiryDate ||
                              `${trialStatus.daysRemaining} day(s) remaining`}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {activeTrialLicense?.status === 'EXPIRED'
                              ? 'Your evaluation period has ended. Upgrade to continue.'
                              : `${
                                  activeTrialLicense?.daysRemaining ?? trialStatus.daysRemaining
                                } day(s) remaining in your ${trialDaysLabel}-day free trial`}
                          </div>
                        </div>

                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            Bound Hardware ID (HWID)
                          </div>
                          <div className="font-mono font-bold text-slate-900 break-all select-all text-sm">
                            {activeTrialLicense?.hwid || getOrGenerateMachineId()}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Share this Hardware ID if purchasing a commercial license
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Linked Paid Commercial License Cards (strictly owned by current user) */}
                      <div className="space-y-4">
                        {paidLicenses.map((lic) => {
                          const canAccessLicenseArtifacts = Boolean(
                            lic.certificate &&
                              lic.isLicensed &&
                              lic.validity !== 'TRIAL' &&
                              lic.status === 'ACTIVE' &&
                              lic.isPaidCommercial !== false &&
                              (isStrictSuperAdmin || !lic.isDemoOrPlaceholder) &&
                              ((lic.ownerEmail && lic.ownerEmail.toLowerCase() === currentUserEmail) ||
                                (lic.ownerUid && lic.ownerUid === firebaseUser.uid))
                          );

                          return (
                            <div
                              key={lic.id}
                              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="text-base font-extrabold text-slate-900">
                                      {PORTAL_PLAN_CATALOG[lic.edition]?.title || lic.edition}
                                    </h2>
                                    <span
                                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                                        lic.status === 'ACTIVE'
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          : 'bg-rose-50 text-rose-800 border-rose-200'
                                      }`}
                                    >
                                      {lic.status === 'ACTIVE' ? 'Active' : lic.status}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-500 mt-1">
                                    Owner:{' '}
                                    <span className="font-semibold text-slate-800">
                                      {normalizePortalEntityName(lic.registeredOwner) ||
                                        normalizePortalEntityName(businessName) ||
                                        fullName ||
                                        currentUserEmail}
                                    </span>{' '}
                                    · {lic.editionBadge}
                                  </p>
                                </div>

                                <div className="text-xs sm:text-right font-mono tabular-nums space-y-0.5">
                                  <div className="text-slate-500">
                                    Activated:{' '}
                                    <span className="text-slate-800 font-semibold">
                                      {lic.activatedDate}
                                    </span>
                                  </div>
                                  <div className="text-slate-500">
                                    Valid Until:{' '}
                                    <span className="text-emerald-700 font-bold">
                                      {lic.expiryDate}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
                                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                    Bound Hardware ID (HWID)
                                  </div>
                                  <div className="font-mono text-slate-900 break-all select-all">
                                    {lic.hwid}
                                  </div>
                                </div>

                                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
                                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                    License Serial &amp; Seats
                                  </div>
                                  <div className="font-mono text-slate-900">
                                    {lic.licenseSerial} ·{' '}
                                    {lic.maxSeats === 999
                                      ? 'Unlimited Devices'
                                      : `${lic.maxSeats} Device Seat(s)`}
                                  </div>
                                </div>
                              </div>

                              {canAccessLicenseArtifacts && (
                                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void copyText(lic.certificate, `cert_${lic.id}`);
                                      showSuccessToast('HV-LIC-V3 Certificate copied!');
                                    }}
                                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                  >
                                    {copiedId === `cert_${lic.id}` ? (
                                      <Check className="w-3.5 h-3.5" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {copiedId === `cert_${lic.id}`
                                        ? 'Certificate Copied'
                                        : 'Copy HV-LIC-V3 Certificate'}
                                    </span>
                                  </button>

                                  {lic.activationCode && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void copyText(lic.activationCode!, `code_${lic.id}`);
                                        showSuccessToast('Activation code copied!');
                                      }}
                                      className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold font-mono flex items-center gap-1.5 cursor-pointer"
                                    >
                                      {copiedId === `code_${lic.id}` ? (
                                        <Check className="w-3.5 h-3.5" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                      <span>{lic.activationCode}</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => handleDownloadLicenseFile(lic)}
                                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <FileDown className="w-3.5 h-3.5 text-slate-500" />
                                    <span>Download License File</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Transfer / Reset Device (HWID) Form */}
                      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                          <div>
                            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                              <ArrowLeftRight className="w-4 h-4 text-indigo-600" />
                              <span>Transfer / Reset Device (HWID)</span>
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Move your license when formatting Windows or changing PCs. Up to 2 self-service resets/year included; extra transfers route for Admin approval.
                            </p>
                          </div>
                          <div
                            className={`px-3 py-1.5 rounded-xl border text-xs font-bold tabular-nums ${
                              transferQuota.requiresAdminApproval
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {transferQuota.remaining} / {transferQuota.limit} Self-Service Resets Left ({transferQuota.yearKey})
                          </div>
                        </div>

                        <form onSubmit={handleSubmitDeviceTransfer} className="space-y-4 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block font-bold text-slate-700 mb-1">
                                Select License
                              </label>
                              <select
                                value={transferLicenseId}
                                onChange={(e) => setTransferLicenseId(e.target.value)}
                                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 font-semibold focus:outline-none focus:border-indigo-500"
                              >
                                {paidLicenses.map((l) => (
                                  <option key={l.id} value={l.licenseSerial || l.id}>
                                    {PORTAL_PLAN_CATALOG[l.edition]?.title} ({l.licenseSerial})
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block font-bold text-slate-700 mb-1">
                                Reason for Device Reset / Transfer
                              </label>
                              <select
                                value={transferReasonPreset}
                                onChange={(e) => setTransferReasonPreset(e.target.value)}
                                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 font-semibold focus:outline-none focus:border-indigo-500"
                              >
                                <option value="Windows Format / OS Reinstall">Windows Format / OS Reinstall</option>
                                <option value="Switched to New PC / Laptop">Switched to New PC / Laptop</option>
                                <option value="Motherboard or SSD Replacement">Motherboard or SSD Replacement</option>
                                <option value="Custom Reason">Custom Reason</option>
                              </select>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <label className="block font-bold text-slate-700">
                              New PC Hardware ID (from Desktop App -&gt; Licensing Center)
                            </label>
                            <input
                              type="text"
                              value={newHwidInput}
                              onChange={(e) => setNewHwidInput(e.target.value.toUpperCase())}
                              disabled={pendingRebindCheck}
                              placeholder="HV-HWID-... or HV-MOB-..."
                              className="w-full bg-white disabled:bg-slate-100 border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono text-slate-900 focus:outline-none focus:border-indigo-500"
                            />
                            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pendingRebindCheck}
                                onChange={(e) => setPendingRebindCheck(e.target.checked)}
                                className="rounded border-slate-300 text-indigo-600"
                              />
                              <span>
                                I haven&apos;t reinstalled Windows yet — mark as <span className="font-semibold">Pending Rebind After Format</span>
                              </span>
                            </label>
                          </div>

                          <div>
                            <label className="block font-bold text-slate-700 mb-1">
                              Additional Details {transferReasonPreset === 'Custom Reason' ? '*' : '(Optional)'}
                            </label>
                            <input
                              type="text"
                              value={transferReasonCustom}
                              onChange={(e) => setTransferReasonCustom(e.target.value)}
                              placeholder="e.g., Upgraded office billing counter SSD on Dec 2"
                              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={submittingTransfer}
                            className={`px-5 py-2.5 rounded-xl text-white font-bold flex items-center gap-2 cursor-pointer ${
                              transferQuota.requiresAdminApproval
                                ? 'bg-amber-600 hover:bg-amber-700'
                                : 'bg-indigo-600 hover:bg-indigo-700'
                            }`}
                          >
                            {submittingTransfer ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <ArrowLeftRight className="w-4 h-4" />
                            )}
                            <span>
                              {transferQuota.requiresAdminApproval
                                ? 'Submit Admin Approval Request (2/2 Used)'
                                : 'Execute Self-Service Device Reset'}
                            </span>
                          </button>
                        </form>

                        {/* Transfer History Table */}
                        {transfers.length > 0 && (
                          <div className="pt-4 border-t border-slate-200 space-y-2.5">
                            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                              Device Transfer History
                            </h3>
                            <div className="overflow-x-auto border border-slate-200 rounded-xl">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                                  <tr>
                                    <th className="py-2.5 px-3.5">Date</th>
                                    <th className="py-2.5 px-3.5">Reason</th>
                                    <th className="py-2.5 px-3.5">New HWID</th>
                                    <th className="py-2.5 px-3.5">Status</th>
                                    <th className="py-2.5 px-3.5 text-right">Replacement Key</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {transfers.map((tr) => (
                                    <tr key={tr.id}>
                                      <td className="py-2.5 px-3.5 font-mono tabular-nums text-slate-600">
                                        {formatReceiptDate(tr.createdAtMs)}
                                      </td>
                                      <td className="py-2.5 px-3.5 text-slate-800">{tr.reason}</td>
                                      <td className="py-2.5 px-3.5 font-mono text-slate-700 truncate max-w-[170px]">
                                        {tr.newHwid}
                                      </td>
                                      <td className="py-2.5 px-3.5">
                                        <span
                                          className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                                            tr.status === 'COMPLETED_SELF_SERVICE' || tr.status === 'APPROVED'
                                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                              : tr.status === 'PENDING_ADMIN'
                                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                : 'bg-rose-50 text-rose-800 border-rose-200'
                                          }`}
                                        >
                                          {tr.status === 'COMPLETED_SELF_SERVICE'
                                            ? 'Completed (Self-Service)'
                                            : tr.status === 'PENDING_ADMIN'
                                              ? 'Pending Admin'
                                              : tr.status}
                                        </span>
                                      </td>
                                      <td className="py-2.5 px-3.5 text-right">
                                        {tr.replacementCertificate ? (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              void copyText(
                                                `${tr.replacementCertificate}\n${tr.replacementActivationCode || ''}`,
                                                `rep_${tr.id}`
                                              );
                                              showSuccessToast('Replacement license & code copied!');
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                                          >
                                            Copy Key
                                          </button>
                                        ) : (
                                          <span className="text-slate-400">—</span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ==================== TAB 3: DOWNLOADS & GUIDES ==================== */}
              {activeTab === 'downloads' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-xl font-extrabold text-slate-900">
                      Downloads &amp; Quick-Start Guides
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Download the official Windows Desktop installer (.exe) and inspect recent version release notes.
                    </p>
                  </div>

                  {/* Direct Download Card */}
                  <div className="bg-slate-900 text-white rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-md">
                    <div className="space-y-2 max-w-xl">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                        Latest Windows Desktop Build · {latestRelease.tagName}
                      </div>
                      <h2 className="text-xl font-extrabold">
                        HisabVeda ERP Windows Installer (.exe)
                      </h2>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Offline-capable Windows 10/11 desktop app with automatic background updater, hardware-bound HV-LIC-V3 licensing, thermal printing, and optional Cloud Sync.
                      </p>
                      <div className="text-xs text-slate-400 font-mono tabular-nums">
                        File: {latestRelease.exeName}
                        {latestRelease.exeSizeMb ? ` · ${latestRelease.exeSizeMb} MB` : ''} · Published {latestRelease.publishedAt}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
                      <a
                        href={latestRelease.exeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download Windows Setup (.zip)</span>
                      </a>
                      <button
                        type="button"
                        onClick={onOpenWebErp}
                        className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Laptop className="w-4 h-4" />
                        <span>Launch Web App</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick-Start 4-Step Setup Guide */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      4-Step Quick-Start Setup Guide
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                      {[
                        {
                          step: '01',
                          title: 'Install Windows App',
                          desc: `${WINDOWS_ZIP_INSTALL_STEPS}. SmartScreen may ask once to click Run Anyway.`,
                        },
                        {
                          step: '02',
                          title: 'Sign In & Link Cloud',
                          desc: 'Use your Google or verified Email account so your company profile & backups stay synced.',
                        },
                        {
                          step: '03',
                          title: 'Activate HV-LIC-V3 Key',
                          desc: 'Open Licensing Center inside Desktop, paste your Certificate & ACT code from this portal.',
                        },
                        {
                          step: '04',
                          title: 'Configure GST & Backup',
                          desc: 'Set Company State Code, GSTIN, Bank UPI QR, and download a weekly JSON backup.',
                        },
                      ].map((g) => (
                        <div key={g.step} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                          <div className="text-xs font-extrabold font-mono text-indigo-600">
                            STEP {g.step}
                          </div>
                          <div className="text-xs font-extrabold text-slate-900">{g.title}</div>
                          <p className="text-[11px] text-slate-600 leading-relaxed">{g.desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Release Notes */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Recent Version Release Notes
                      </h3>
                      <button
                        type="button"
                        onClick={() => window.open(WINDOWS_SETUP_ZIP_DOWNLOAD_URL || GITHUB_RELEASES_LATEST_PAGE_URL, '_blank', 'noopener,noreferrer')}
                        className="text-xs font-bold text-indigo-600 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <span>Download Latest Installer</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="space-y-3">
                      {releases.map((rel) => (
                        <div
                          key={rel.tagName}
                          className="border border-slate-200 rounded-xl p-4 space-y-2 bg-slate-50/60"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-extrabold text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                                HisabVeda {rel.tagName}
                              </span>
                              <span className="text-xs font-bold text-slate-900">{rel.title}</span>
                            </div>
                            <div className="flex items-center gap-3 text-[11px] text-slate-500 font-mono tabular-nums">
                              <span>{rel.publishedAt}</span>
                              <button
                                type="button"
                                onClick={() => window.open(rel.exeUrl, '_blank', 'noopener,noreferrer')}
                                className="text-emerald-700 font-bold hover:underline cursor-pointer"
                              >
                                Download Setup
                              </button>
                            </div>
                          </div>
                          <ul className="list-disc list-inside space-y-1 text-xs text-slate-600">
                            {rel.notes.map((line, i) => (
                              <li key={i}>{line}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== TAB 4: BILLING & OFFICIAL ORDER RECEIPTS ==================== */}
              {activeTab === 'billing' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h1 className="text-xl font-extrabold text-slate-900">
                        Billing &amp; Official Order Receipts
                      </h1>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Issued by {OFFICIAL_RECEIPT_ISSUER.issuerName} · View, print, or download PDF receipts.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowUpgradeModal(true)}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 self-start cursor-pointer shadow-sm"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Upgrade Plan / Switch to Lifetime</span>
                    </button>
                  </div>

                  {/* Official Issuer Info Notice */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-900">
                        {OFFICIAL_RECEIPT_ISSUER.documentTitle} Issuer: {OFFICIAL_RECEIPT_ISSUER.issuerName}
                      </div>
                      <div className="text-slate-500">{OFFICIAL_RECEIPT_ISSUER.address}</div>
                      <div className="text-slate-600 font-medium">{OFFICIAL_RECEIPT_ISSUER.contactLine}</div>
                    </div>
                    <span className="px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-semibold shrink-0 self-start sm:self-center">
                      No separate GST charged without GSTIN
                    </span>
                  </div>

                  {/* Orders Table */}
                  <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
                    {mergedOrders.length === 0 ? (
                      <div className="p-10 text-center space-y-3">
                        <CreditCard className="w-8 h-8 text-slate-400 mx-auto" />
                        <div className="text-sm font-bold text-slate-900">No Purchase History Yet</div>
                        <p className="text-xs text-slate-500 max-w-md mx-auto">
                          Upgrade from your {trialDaysLabel}-Day Free Trial to unlock permanent commercial receipts and HV-LIC-V3 certificates.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowUpgradeModal(true)}
                          className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Choose a Commercial Plan
                        </button>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                            <tr>
                              <th className="py-3.5 px-4">Receipt No.</th>
                              <th className="py-3.5 px-4">Plan Edition</th>
                              <th className="py-3.5 px-4">Amount Paid (INR)</th>
                              <th className="py-3.5 px-4">Date</th>
                              <th className="py-3.5 px-4">Status</th>
                              <th className="py-3.5 px-4 text-right">Official Receipt</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {mergedOrders.map((order) => (
                              <tr key={order.id} className="hover:bg-slate-50/80">
                                <td className="py-3.5 px-4 font-mono font-bold text-slate-900 tabular-nums">
                                  {order.receiptNumber}
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="font-bold text-slate-900">
                                    {PORTAL_PLAN_CATALOG[order.edition]?.title || order.edition}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {order.validity === 'LIFETIME' ? 'Lifetime License' : 'Annual (1 Year)'}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 font-extrabold font-mono tabular-nums text-slate-900">
                                  {formatInrAmount(order.amountInr)}
                                </td>
                                <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600">
                                  {formatReceiptDate(order.createdAtMs)}
                                </td>
                                <td className="py-3.5 px-4">
                                  <span
                                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                                      order.status === 'PAID'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : order.status === 'PENDING_VERIFICATION'
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-rose-50 text-rose-800 border-rose-200'
                                    }`}
                                  >
                                    {order.status === 'PAID'
                                      ? 'Paid'
                                      : order.status === 'PENDING_VERIFICATION'
                                        ? 'Pending Verification'
                                        : 'Cancelled'}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedReceiptOrder(order)}
                                    className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <FileText className="w-3.5 h-3.5" />
                                    <span>View / Print Order Receipt</span>
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ==================== TAB 5: PROFILE & SECURITY ==================== */}
              {activeTab === 'profile' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-xl font-extrabold text-slate-900">
                      Profile &amp; Account Security
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Update your official billing contact details and secure your login password.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Profile Details Form */}
                    <form
                      onSubmit={handleSaveProfile}
                      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 text-xs"
                    >
                      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                        <Building2 className="w-4 h-4 text-indigo-600" />
                        <h2 className="text-sm font-extrabold text-slate-900">
                          Customer &amp; Business Profile
                        </h2>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Full Name *</label>
                        <input
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          required
                          maxLength={120}
                          className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Business / Firm Name</label>
                        <input
                          type="text"
                          value={businessName}
                          onChange={(e) => setBusinessName(e.target.value)}
                          maxLength={160}
                          placeholder="e.g., HisabVeda Infotech"
                          className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Mobile Number</label>
                          <input
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            maxLength={30}
                            placeholder="+91 98XXXXXXXX"
                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono text-slate-900 focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">
                            Customer GSTIN (Optional)
                          </label>
                          <input
                            type="text"
                            value={gstin}
                            onChange={(e) => setGstin(e.target.value.toUpperCase())}
                            maxLength={20}
                            placeholder="Optional 15-char GSTIN"
                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono text-slate-900 focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Full Address</label>
                        <textarea
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          rows={3}
                          maxLength={400}
                          placeholder="Shop/Office No., Street, City, State - PIN"
                          className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold flex items-center gap-2 cursor-pointer"
                      >
                        {savingProfile ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        <span>Save Profile Details</span>
                      </button>
                    </form>

                    {/* Password & Security Card */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
                      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                        <Lock className="w-4 h-4 text-emerald-600" />
                        <h2 className="text-sm font-extrabold text-slate-900">
                          Update Password &amp; Login Security
                        </h2>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
                        <div className="font-bold text-slate-800 flex items-center gap-1.5">
                          <MailCheck className="w-4 h-4 text-indigo-600" />
                          <span>Signed-In Account: {firebaseUser.email}</span>
                        </div>
                        <div className="text-slate-500">
                          Sign-in methods:{' '}
                          {firebaseUser.providerData.map((p) => p.providerId).join(', ') || 'Email'}
                        </div>
                      </div>

                      {hasPasswordProvider ? (
                        <form onSubmit={handleChangePassword} className="space-y-3.5">
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">
                              Current Password
                            </label>
                            <input
                              type="password"
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              placeholder="••••••••"
                              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono text-slate-900 focus:outline-none focus:border-indigo-500"
                              required
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">
                              New Password (min 6 characters)
                            </label>
                            <input
                              type="password"
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="••••••••"
                              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono text-slate-900 focus:outline-none focus:border-indigo-500"
                              required
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-slate-700 mb-1">
                              Confirm New Password
                            </label>
                            <input
                              type="password"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="••••••••"
                              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-mono text-slate-900 focus:outline-none focus:border-indigo-500"
                              required
                            />
                          </div>

                          {passwordStatus && (
                            <div
                              className={`p-3 rounded-xl border font-semibold ${
                                passwordStatus.type === 'ok'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {passwordStatus.text}
                            </div>
                          )}

                          <button
                            type="submit"
                            disabled={savingPassword}
                            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold flex items-center gap-2 cursor-pointer"
                          >
                            {savingPassword ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Lock className="w-4 h-4" />
                            )}
                            <span>Update Password</span>
                          </button>
                        </form>
                      ) : (
                        <div className="space-y-3">
                          <p className="text-slate-600 leading-relaxed">
                            Your account currently uses Google Sign-In. You can request a HisabVeda Secure Cloud password setup/reset link if you also want to sign in with Email &amp; Password.
                          </p>
                          {passwordStatus && (
                            <div
                              className={`p-3 rounded-xl border font-semibold ${
                                passwordStatus.type === 'ok'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : 'bg-rose-50 border-rose-200 text-rose-800'
                              }`}
                            >
                              {passwordStatus.text}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={handleSendPasswordResetForGoogleUser}
                            disabled={savingPassword}
                            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-2 cursor-pointer"
                          >
                            {savingPassword ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Send className="w-4 h-4" />
                            )}
                            <span>Send Password Setup Link to Email</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== TAB 6: SUPPORT & TUTORIALS ==================== */}
              {activeTab === 'support' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h1 className="text-xl font-extrabold text-slate-900">
                        Support &amp; Training Tutorials
                      </h1>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Step-by-step setup guides, FAQs, priority ticket desk, and direct WhatsApp assistance.
                      </p>
                    </div>
                    <a
                      href={whatsappDirectHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 self-start shadow-sm"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>WhatsApp Support ({OFFICIAL_RECEIPT_ISSUER.phone})</span>
                    </a>
                  </div>

                  {/* Video / Walkthrough Tutorial Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {TUTORIAL_CARDS.map((card) => {
                      const isExpanded = activeTutorialId === card.id;
                      return (
                        <div
                          key={card.id}
                          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-xs"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                                {card.category} · {card.duration}
                              </span>
                              <h3 className="text-sm font-extrabold text-slate-900 mt-0.5">
                                {card.title}
                              </h3>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setActiveTutorialId(isExpanded ? null : card.id)
                              }
                              className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                            >
                              <PlayCircle className="w-4 h-4" />
                              <span>{isExpanded ? 'Hide Steps' : 'Open Guide'}</span>
                            </button>
                          </div>
                          {isExpanded && (
                            <ol className="list-decimal list-inside space-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                              {card.steps.map((s, idx) => (
                                <li key={idx} className="leading-relaxed">{s}</li>
                              ))}
                            </ol>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Ticket Form + FAQ Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Raise Support Ticket */}
                    <form
                      onSubmit={handleCreateSupportTicket}
                      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 text-xs"
                    >
                      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                        <LifeBuoy className="w-4 h-4 text-indigo-600" />
                        <h2 className="text-sm font-extrabold text-slate-900">
                          Raise Support Ticket
                        </h2>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Category</label>
                          <select
                            value={ticketCategory}
                            onChange={(e) =>
                              setTicketCategory(e.target.value as SupportTicketCategory)
                            }
                            className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 font-semibold"
                          >
                            <option value="LICENSE_HWID">License / HWID Reset</option>
                            <option value="BILLING_GST">Billing &amp; GST Setup</option>
                            <option value="CLOUD_SYNC">Cloud Sync / Backup</option>
                            <option value="DESKTOP_APP">Windows Desktop App</option>
                            <option value="ACCOUNTING_HELP">Accounting / Reports Help</option>
                            <option value="OTHER">Other Inquiry</option>
                          </select>
                        </div>

                        <div>
                          <label className="block font-bold text-slate-700 mb-1">Priority</label>
                          <select
                            value={ticketPriority}
                            onChange={(e) =>
                              setTicketPriority(e.target.value as SupportTicketPriority)
                            }
                            className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 font-semibold"
                          >
                            <option value="NORMAL">Normal</option>
                            <option value="HIGH">High</option>
                            <option value="URGENT">Urgent (Billing Blocked)</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Subject *</label>
                        <input
                          type="text"
                          value={ticketSubject}
                          onChange={(e) => setTicketSubject(e.target.value)}
                          placeholder="Brief summary of your issue..."
                          required
                          maxLength={180}
                          className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Description *</label>
                        <textarea
                          value={ticketDesc}
                          onChange={(e) => setTicketDesc(e.target.value)}
                          rows={4}
                          placeholder="Share any error code, invoice step, or HWID details..."
                          required
                          maxLength={2000}
                          className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-slate-900 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submittingTicket}
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold flex items-center gap-2 cursor-pointer"
                      >
                        {submittingTicket ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        <span>Submit Support Ticket</span>
                      </button>
                    </form>

                    {/* FAQ Accordion */}
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
                      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                        <HelpCircle className="w-4 h-4 text-sky-600" />
                        <h2 className="text-sm font-extrabold text-slate-900">
                          Frequently Asked Questions
                        </h2>
                      </div>

                      <div className="divide-y divide-slate-200">
                        {PORTAL_FAQ_ITEMS.map((faq, idx) => {
                          const open = openFaqIndex === idx;
                          return (
                            <div key={idx} className="py-3">
                              <button
                                type="button"
                                onClick={() => setOpenFaqIndex(open ? null : idx)}
                                className="w-full flex items-center justify-between gap-3 text-left text-xs font-bold text-slate-900 cursor-pointer"
                              >
                                <span>{faq.q}</span>
                                {open ? (
                                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                              </button>
                              {open && (
                                <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                                  {faq.a}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Submitted Tickets List */}
                  {tickets.length > 0 && (
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                      <h3 className="text-sm font-extrabold text-slate-900">
                        Your Support Tickets ({tickets.length})
                      </h3>
                      <div className="space-y-3">
                        {tickets.map((tkt) => (
                          <div
                            key={tkt.id}
                            className="border border-slate-200 rounded-xl p-4 space-y-2 text-xs bg-slate-50/70"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-bold text-slate-900">{tkt.subject}</div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded font-bold border ${
                                    tkt.status === 'RESOLVED'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : tkt.status === 'IN_PROGRESS'
                                        ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {tkt.status}
                                </span>
                                {tkt.status !== 'RESOLVED' && emailVerified && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await resolveOwnSupportTicket(tkt.id);
                                      setTickets((prev) =>
                                        prev.map((x) =>
                                          x.id === tkt.id ? { ...x, status: 'RESOLVED' } : x
                                        )
                                      );
                                    }}
                                    className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                                  >
                                    Mark Resolved
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-slate-600">{tkt.description}</p>
                            {tkt.adminReply && (
                              <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-2.5 text-indigo-950">
                                <span className="font-bold">Support Reply: </span>
                                {tkt.adminReply}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ==================== TAB 7: SUPER ADMIN QUEUE ==================== */}
              {activeTab === 'admin' && isSuperAdmin && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="text-xl font-extrabold text-slate-900">
                        Super Admin Portal Queue
                      </h1>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Manage customer licenses, approve device resets, review HWID transfer requests, and verify payment orders.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadAdminQueues()}
                        className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingAdminQueue ? 'animate-spin' : ''}`} />
                        <span>Refresh Queue</span>
                      </button>
                      {canOpenAdminLicenseGenerator && onOpenAdminLicenseGenerator && (
                        <button
                          type="button"
                          onClick={() => onOpenAdminLicenseGenerator()}
                          className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Open HV-LIC-V3 Generator</span>
                        </button>
                      )}
                      {onOpenErpAdminPanel && (
                        <button
                          type="button"
                          onClick={onOpenErpAdminPanel}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>ERP Admin Panel</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Customer License & Device Manager Panel */}
                  <CustomerLicenseManagerPanel
                    onAlertsCountChange={setUnreadDeviceAlertsCount}
                    onIssueLicenseForLead={
                      canOpenAdminLicenseGenerator && onOpenAdminLicenseGenerator
                        ? (prefill) => onOpenAdminLicenseGenerator(prefill)
                        : undefined
                    }
                  />

                  {/* Admin Checkout Payment & UPI QR Settings */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-extrabold text-slate-900">
                          Checkout UPI ID, Bank QR &amp; Razorpay Settings (hisabveda.com &amp; Portal)
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Leave UPI ID &amp; QR blank until your bank-linked UPI is ready—checkout will safely ask visitors to WhatsApp +91 8109955303 for an instant payment link.
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          adminPaymentCfg.upiId || adminPaymentCfg.upiQrImageDataUrl
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {adminPaymentCfg.upiId || adminPaymentCfg.upiQrImageDataUrl
                          ? 'Active Bank UPI Configured'
                          : 'WhatsApp Payment Link Mode'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Active Bank-Linked UPI ID
                        </label>
                        <input
                          type="text"
                          value={adminPaymentCfg.upiId}
                          onChange={(e) =>
                            setAdminPaymentCfg((prev) => ({ ...prev, upiId: e.target.value }))
                          }
                          placeholder="e.g. hisabveda@okhdfcbank (leave empty if unlinked)"
                          className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 font-mono text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          UPI Payee Display Name
                        </label>
                        <input
                          type="text"
                          value={adminPaymentCfg.upiPayeeName}
                          onChange={(e) =>
                            setAdminPaymentCfg((prev) => ({ ...prev, upiPayeeName: e.target.value }))
                          }
                          placeholder="HisabVeda Infotech"
                          className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          Razorpay Key ID (Optional)
                        </label>
                        <input
                          type="text"
                          value={adminPaymentCfg.razorpayKeyId}
                          onChange={(e) =>
                            setAdminPaymentCfg((prev) => ({ ...prev, razorpayKeyId: e.target.value }))
                          }
                          placeholder="rzp_live_..."
                          className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 font-mono text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs">
                      <div className="flex items-center gap-3">
                        {adminPaymentCfg.upiQrImageDataUrl ? (
                          <img
                            src={adminPaymentCfg.upiQrImageDataUrl}
                            alt="Uploaded Bank UPI QR"
                            className="w-16 h-16 object-contain rounded-lg border border-slate-300 bg-white p-1"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-[10px] text-slate-400 text-center px-1">
                            No QR Uploaded
                          </div>
                        )}
                        <div className="space-y-1">
                          <div className="font-bold text-slate-800">Upload Bank UPI QR Image (Optional)</div>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer">
                              <span>Choose QR Image</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  try {
                                    const compressed = await compressQrImageToDataUrl(file);
                                    setAdminPaymentCfg((prev) => ({
                                      ...prev,
                                      upiQrImageDataUrl: compressed,
                                    }));
                                  } catch (err: any) {
                                    setPortalError(err?.message || 'Unable to process QR image.');
                                  } finally {
                                    e.target.value = '';
                                  }
                                }}
                              />
                            </label>
                            {adminPaymentCfg.upiQrImageDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdminPaymentCfg((prev) => ({ ...prev, upiQrImageDataUrl: '' }))
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                              >
                                Remove QR
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={savingPaymentCfg}
                        onClick={async () => {
                          setSavingPaymentCfg(true);
                          setPortalError('');
                          try {
                            const saved = await savePublicPaymentConfigAsAdmin({
                              upiId: adminPaymentCfg.upiId,
                              upiPayeeName: adminPaymentCfg.upiPayeeName,
                              upiQrImageDataUrl: adminPaymentCfg.upiQrImageDataUrl,
                              razorpayKeyId: adminPaymentCfg.razorpayKeyId,
                            });
                            setAdminPaymentCfg(saved);
                            showSuccessToast('Checkout UPI & QR settings saved globally for hisabveda.com & Portal.');
                          } catch (err: any) {
                            setPortalError(err?.message || 'Failed to save checkout payment settings.');
                          } finally {
                            setSavingPaymentCfg(false);
                          }
                        }}
                        className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                      >
                        {savingPaymentCfg && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Save Payment Settings</span>
                      </button>
                    </div>
                  </div>

                  {/* Super Admin Only: Verified Mobile OTP Leads Log */}
                  <VerifiedLeadsLogPanel
                    compact
                    onIssueLicenseForLead={
                      canOpenAdminLicenseGenerator && onOpenAdminLicenseGenerator
                        ? (lead) =>
                            onOpenAdminLicenseGenerator({
                              hwid: lead.machineId,
                              ownerName: lead.businessName || lead.fullName,
                              whatsapp: `91${lead.phone}`,
                            })
                        : undefined
                    }
                  />

                  {/* HWID Transfer Requests */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Customer HWID Transfer &amp; Reset Requests ({adminTransfers.length})
                    </h2>
                    {adminTransfers.length === 0 ? (
                      <p className="text-xs text-slate-500">No HWID transfer requests submitted yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {adminTransfers.map((req) => {
                          const draft = adminTransferEdits[req.id] || {
                            note: req.adminNote || '',
                            cert: req.replacementCertificate || '',
                            code: req.replacementActivationCode || '',
                          };
                          return (
                            <div
                              key={req.id}
                              className="border border-slate-200 rounded-xl p-4 space-y-3 text-xs bg-slate-50/70"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="font-bold text-slate-900">
                                    {req.ownerName || req.ownerEmail}
                                  </span>{' '}
                                  <span className="text-slate-500">({req.ownerEmail})</span>
                                  <div className="font-mono text-[11px] text-slate-600 mt-0.5">
                                    License: {req.licenseId} · New HWID: {req.newHwid}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded font-bold border bg-white text-slate-800 border-slate-300">
                                    {req.status}
                                  </span>
                                  {canOpenAdminLicenseGenerator && onOpenAdminLicenseGenerator && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenAdminLicenseGenerator({
                                          hwid: req.newHwid,
                                          ownerName: req.ownerName || '',
                                        })
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
                                    >
                                      Generate Key for New HWID
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="text-slate-600">Reason: {req.reason}</div>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                <input
                                  type="text"
                                  value={draft.note}
                                  onChange={(e) =>
                                    setAdminTransferEdits((prev) => ({
                                      ...prev,
                                      [req.id]: { ...draft, note: e.target.value },
                                    }))
                                  }
                                  placeholder="Admin note..."
                                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
                                />
                                <input
                                  type="text"
                                  value={draft.cert}
                                  onChange={(e) =>
                                    setAdminTransferEdits((prev) => ({
                                      ...prev,
                                      [req.id]: { ...draft, cert: e.target.value },
                                    }))
                                  }
                                  placeholder="Paste HV-LIC-V3 replacement certificate (optional)"
                                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
                                />
                                <input
                                  type="text"
                                  value={draft.code}
                                  onChange={(e) =>
                                    setAdminTransferEdits((prev) => ({
                                      ...prev,
                                      [req.id]: { ...draft, code: e.target.value.toUpperCase() },
                                    }))
                                  }
                                  placeholder="ACT-XXXX-XXXX"
                                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await reviewDeviceTransferRequestAsAdmin(
                                      req.id,
                                      'APPROVED',
                                      draft.note || 'Approved by Admin',
                                      draft.cert,
                                      draft.code
                                    );
                                    showSuccessToast('Transfer approved & updated.');
                                    void loadAdminQueues();
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                                >
                                  Approve &amp; Save Key
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await reviewDeviceTransferRequestAsAdmin(
                                      req.id,
                                      'REJECTED',
                                      draft.note || 'Rejected by Admin'
                                    );
                                    showSuccessToast('Request marked Rejected.');
                                    void loadAdminQueues();
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Customer Upgrade Orders */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Customer Upgrade Orders ({adminOrders.length})
                    </h2>
                    {adminOrders.length === 0 ? (
                      <p className="text-xs text-slate-500">No portal upgrade orders yet.</p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600">
                            <tr>
                              <th className="py-2.5 px-3">Receipt</th>
                              <th className="py-2.5 px-3">Customer</th>
                              <th className="py-2.5 px-3">Plan</th>
                              <th className="py-2.5 px-3">Amount</th>
                              <th className="py-2.5 px-3">Ref</th>
                              <th className="py-2.5 px-3">Status</th>
                              <th className="py-2.5 px-3 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {adminOrders.map((ord) => (
                              <tr key={ord.id}>
                                <td className="py-2.5 px-3 font-mono font-bold">{ord.receiptNumber}</td>
                                <td className="py-2.5 px-3">
                                  <div className="font-bold">{ord.businessName || ord.customerName}</div>
                                  <div className="text-slate-500">{ord.ownerEmail}</div>
                                </td>
                                <td className="py-2.5 px-3">
                                  {ord.edition} · {ord.validity}
                                </td>
                                <td className="py-2.5 px-3 font-mono font-bold tabular-nums">
                                  {formatInrAmount(ord.amountInr)}
                                </td>
                                <td className="py-2.5 px-3 font-mono">{ord.paymentReference || '—'}</td>
                                <td className="py-2.5 px-3 font-bold">{ord.status}</td>
                                <td className="py-2.5 px-3 text-right space-x-1.5">
                                  {ord.status !== 'PAID' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await updateOrderStatusAsAdmin(ord.id, 'PAID');
                                        showSuccessToast(`Order ${ord.receiptNumber} marked PAID.`);
                                        void loadAdminQueues();
                                      }}
                                      className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                                    >
                                      Mark Paid
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setSelectedReceiptOrder(ord)}
                                    className="px-2.5 py-1 rounded bg-slate-100 border border-slate-300 font-bold cursor-pointer"
                                  >
                                    Receipt
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Customer Support Tickets */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Customer Support Tickets ({adminTickets.length})
                    </h2>
                    {adminTickets.length === 0 ? (
                      <p className="text-xs text-slate-500">No support tickets logged yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {adminTickets.map((tkt) => {
                          const replyDraft =
                            adminTicketReplies[tkt.id] ?? tkt.adminReply ?? '';
                          return (
                            <div
                              key={tkt.id}
                              className="border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs bg-slate-50/70"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="font-bold text-slate-900">{tkt.subject}</span>
                                  <span className="text-slate-500 ml-2">
                                    ({tkt.ownerEmail} · {tkt.category} · {tkt.priority})
                                  </span>
                                </div>
                                <span className="font-bold text-indigo-700">{tkt.status}</span>
                              </div>
                              <p className="text-slate-600">{tkt.description}</p>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={replyDraft}
                                  onChange={(e) =>
                                    setAdminTicketReplies((prev) => ({
                                      ...prev,
                                      [tkt.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Write admin reply..."
                                  className="flex-1 bg-white border border-slate-300 rounded-lg px-3 py-1.5"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await replySupportTicketAsAdmin(
                                      tkt.id,
                                      'IN_PROGRESS',
                                      replyDraft
                                    );
                                    showSuccessToast('Reply saved & marked In Progress.');
                                    void loadAdminQueues();
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
                                >
                                  Send Reply
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await replySupportTicketAsAdmin(
                                      tkt.id,
                                      'RESOLVED',
                                      replyDraft || 'Resolved by HisabVeda Support.'
                                    );
                                    showSuccessToast('Ticket resolved.');
                                    void loadAdminQueues();
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                                >
                                  Resolve
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>

        {/* Official Issuer Portal Footer */}
        <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-4 text-[11px] text-slate-500">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="font-bold text-slate-800">{OFFICIAL_RECEIPT_ISSUER.issuerName}</span>
              {' · '}
              <span>{OFFICIAL_RECEIPT_ISSUER.address}</span>
            </div>
            <div className="font-mono tabular-nums shrink-0 text-slate-600">
              {OFFICIAL_RECEIPT_ISSUER.phone} |{' '}
              <a
                href={OFFICIAL_RECEIPT_ISSUER.website}
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-600 hover:underline font-sans font-semibold"
              >
                {OFFICIAL_RECEIPT_ISSUER.website}
              </a>
            </div>
          </div>
        </footer>
      </div>

      {/* Printable / PDF Official Payment & License Receipt Modal */}
      <OrderReceiptModal
        order={selectedReceiptOrder}
        canEditIssuerSettings={isSuperAdmin}
        onClose={() => setSelectedReceiptOrder(null)}
      />

      {/* Upgrade Plan / Switch to Lifetime Modal */}
      <UpgradePlanModal
        isOpen={showUpgradeModal}
        currentEdition={primaryLicense?.edition || 'STARTER'}
        currentValidity={primaryLicense?.validity || 'TRIAL'}
        defaultCustomerName={fullName}
        defaultBusinessName={businessName}
        defaultPhone={phone}
        defaultEmail={firebaseUser.email || sessionUser.email || ''}
        defaultGstin={gstin}
        onClose={() => setShowUpgradeModal(false)}
        onSubmitUpgradeOrder={async (params) => {
          if (!emailVerified) {
            throw new Error('Please verify your email address before submitting an upgrade order.');
          }
          const created = await createUpgradeOrderRequest({
            ownerUid: firebaseUser.uid,
            ownerEmail: firebaseUser.email || sessionUser.email || '',
            customerName: fullName,
            businessName,
            phone,
            address,
            customerGstin: gstin,
            ...params,
          });
          setCloudOrders((prev) => [created, ...prev]);
          showSuccessToast(`Upgrade order ${created.receiptNumber} recorded!`);
          return created;
        }}
      />
    </div>
  );
};
