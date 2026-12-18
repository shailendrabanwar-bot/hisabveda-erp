import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  FileArchive,
  FolderOpen,
  IdCard,
  Loader2,
  Lock,
  Mail,
  PencilLine,
  Phone,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  BackupPasswordRequiredError,
  CaLoadedWorkspace,
  CaParsedClientFile,
  normalizeClientAppDataForReadOnly,
  parseClientBackupOrDatabaseFileAsync,
} from '../../utils/caAuditorLoader';
import {
  CaAuditorLeadRecord,
  CaAuditorValidationErrors,
  getSavedVerifiedCaAuditor,
  submitCaAuditorVerification,
  VerifiedCaAuditorProfile,
} from '../../utils/caAuditorLeads';
import { initialSampleData } from '../../data/sampleData';

interface CaAuditorFileModalProps {
  isOpen: boolean;
  isHindi?: boolean;
  hasLoadedClientFile?: boolean;
  verifiedAuditor?: VerifiedCaAuditorProfile | null;
  onAuditorVerified?: (profile: CaAuditorLeadRecord) => void;
  onLoadClientWorkspaces: (payload: {
    fileName: string;
    formatLabel: string;
    workspaces: CaLoadedWorkspace[];
    selectedWorkspaceId: string;
    auditor: VerifiedCaAuditorProfile;
  }) => void;
  onClose?: () => void;
}

export const CaAuditorFileModal: React.FC<CaAuditorFileModalProps> = ({
  isOpen,
  isHindi = false,
  hasLoadedClientFile = false,
  verifiedAuditor: externalVerifiedAuditor = null,
  onAuditorVerified,
  onLoadClientWorkspaces,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [parsedFile, setParsedFile] = useState<CaParsedClientFile | null>(null);
  const [selectedWsId, setSelectedWsId] = useState<string>('');
  const [pendingEncryptedFile, setPendingEncryptedFile] = useState<{
    rawText: string;
    fileName: string;
  } | null>(null);
  const [backupPassword, setBackupPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);

  // Mandatory CA / Auditor Identity & Security Verification state
  const [localVerifiedAuditor, setLocalVerifiedAuditor] = useState<VerifiedCaAuditorProfile | null>(
    () => externalVerifiedAuditor || (hasLoadedClientFile ? getSavedVerifiedCaAuditor() : null)
  );
  const [isEditingVerification, setIsEditingVerification] = useState<boolean>(false);
  const [auditorName, setAuditorName] = useState<string>('');
  const [firmName, setFirmName] = useState<string>('');
  const [icaiNo, setIcaiNo] = useState<string>('');
  const [mobile, setMobile] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [clientName, setClientName] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<CaAuditorValidationErrors>({});
  const [isSubmittingVerification, setIsSubmittingVerification] = useState<boolean>(false);
  const [verificationStatusMsg, setVerificationStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (externalVerifiedAuditor) {
      setLocalVerifiedAuditor(externalVerifiedAuditor);
    }
  }, [externalVerifiedAuditor]);

  const activeVerifiedAuditor = externalVerifiedAuditor || localVerifiedAuditor;
  const isAuditorVerified = Boolean(activeVerifiedAuditor && !isEditingVerification);

  if (!isOpen) return null;

  const handleOpenEditVerification = () => {
    if (activeVerifiedAuditor) {
      setAuditorName(activeVerifiedAuditor.auditorName);
      setFirmName(activeVerifiedAuditor.firmName);
      setIcaiNo(activeVerifiedAuditor.icaiNo || '');
      setMobile(activeVerifiedAuditor.mobile);
      setEmail(activeVerifiedAuditor.email);
      setClientName(activeVerifiedAuditor.clientName);
    }
    setFieldErrors({});
    setVerificationStatusMsg(null);
    setIsEditingVerification(true);
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setVerificationStatusMsg(null);
    setIsSubmittingVerification(true);

    try {
      const result = await submitCaAuditorVerification(
        {
          auditorName,
          firmName,
          icaiNo,
          mobile,
          email,
          clientName,
        },
        isHindi
      );

      if (!result.success || !result.record) {
        setFieldErrors(result.errors || {});
        return;
      }

      const profile: VerifiedCaAuditorProfile = {
        id: result.record.id,
        auditorName: result.record.auditorName,
        firmName: result.record.firmName,
        ...(result.record.icaiNo ? { icaiNo: result.record.icaiNo } : {}),
        mobile: result.record.mobile,
        email: result.record.email,
        clientName: result.record.clientName,
        timestamp: result.record.timestamp,
        source: 'CA_AUDITOR_VIEWER',
      };

      setLocalVerifiedAuditor(profile);
      setIsEditingVerification(false);
      setVerificationStatusMsg(
        isHindi
          ? 'ऑडिटर पहचान सत्यापित हो गई। अब आप सैंपल ऑडिट डेटा या क्लाइंट फ़ाइल खोल सकते हैं।'
          : 'Auditor identity verified and logged. Sample audit data & client file loader are now unlocked.'
      );
      onAuditorVerified?.(result.record);
    } finally {
      setIsSubmittingVerification(false);
    }
  };

  const ensureVerified = (): VerifiedCaAuditorProfile | null => {
    if (!isAuditorVerified || !activeVerifiedAuditor) {
      setErrorMsg(
        isHindi
          ? 'कृपया पहले ऊपर दिया गया "CA / ऑडिटर पहचान एवं सुरक्षा सत्यापन" फ़ॉर्म पूरा करें।'
          : 'Please complete the mandatory CA / Auditor Identity & Security Verification form above first.'
      );
      return null;
    }
    return activeVerifiedAuditor;
  };

  const decryptAndParse = async (rawText: string, fileName: string, password?: string) => {
    if (!ensureVerified()) return;
    setErrorMsg(null);
    setIsDecrypting(true);
    try {
      const parsed = await parseClientBackupOrDatabaseFileAsync(rawText, fileName, password);
      setParsedFile(parsed);
      setSelectedWsId(parsed.workspaces[0]?.id || '');
      setPendingEncryptedFile(null);
      setBackupPassword('');
    } catch (err: any) {
      setParsedFile(null);
      setSelectedWsId('');
      if (err instanceof BackupPasswordRequiredError || err?.code === 'BACKUP_PASSWORD_REQUIRED') {
        setPendingEncryptedFile({ rawText, fileName });
        setBackupPassword('');
        setErrorMsg(null);
      } else {
        setErrorMsg(
          err?.message ||
            (isHindi
              ? 'अमान्य फ़ाइल स्वरूप या गलत पासवर्ड! कृपया वैध .hvbackup या .json डेटाबेस फ़ाइल चुनें।'
              : 'Invalid client file format or incorrect password. Please choose a valid .hvbackup or .json database file.')
        );
      }
    } finally {
      setIsDecrypting(false);
    }
  };

  const processFile = (file: File) => {
    if (!ensureVerified()) return;
    setErrorMsg(null);
    setParsedFile(null);
    setPendingEncryptedFile(null);
    setBackupPassword('');
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      void decryptAndParse(text, file.name);
    };
    reader.onerror = () => {
      setErrorMsg(isHindi ? 'फ़ाइल पढ़ने में त्रुटि हुई।' : 'Could not read the selected file from disk.');
    };
    reader.readAsText(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (!ensureVerified()) return;
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleConfirmOpen = () => {
    const verified = ensureVerified();
    if (!verified || !parsedFile || parsedFile.workspaces.length === 0) return;
    onLoadClientWorkspaces({
      fileName: parsedFile.fileName,
      formatLabel: parsedFile.formatLabel,
      workspaces: parsedFile.workspaces,
      selectedWorkspaceId: selectedWsId || parsedFile.workspaces[0].id,
      auditor: verified,
    });
  };

  const handleLoadSampleDemo = () => {
    const verified = ensureVerified();
    if (!verified) return;
    const demoData = normalizeClientAppDataForReadOnly({
      ...initialSampleData,
      company: {
        ...initialSampleData.company,
        name: 'Bharat Industrial Traders Pvt Ltd',
        gstin: '23AABCB9876C1Z9',
        email: 'audit@bharatindustrial.in',
        phone: '+91 755 2551022',
        address: 'Plot No. 45, Industrial Estate, Govindpura, Bhopal - 462023, Madhya Pradesh',
        state: 'Madhya Pradesh',
        stateCode: '23',
      },
    });

    const demoWorkspace: CaLoadedWorkspace = {
      id: 'ws_demo_audit',
      label: 'Bharat Industrial Traders Pvt Ltd (23AABCB9876C1Z9)',
      companyName: 'Bharat Industrial Traders Pvt Ltd',
      gstin: '23AABCB9876C1Z9',
      financialYearStart: demoData.company.financialYearStart,
      invoiceCount: demoData.invoices.length,
      voucherCount: demoData.vouchers.length,
      purchaseCount: demoData.purchaseInvoices.length,
      accountCount: demoData.accounts.length,
      partyCount: demoData.parties.length,
      itemCount: demoData.items.length,
      data: demoData,
    };

    onLoadClientWorkspaces({
      fileName: 'Bharat_Industrial_Traders_Demo_Audit.hvbackup',
      formatLabel: 'Interactive Sample Demo Audit Dataset',
      workspaces: [demoWorkspace],
      selectedWorkspaceId: demoWorkspace.id,
      auditor: verified,
    });
  };

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-5 overflow-y-auto">
      <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl sm:rounded-3xl w-[95vw] sm:w-full max-w-2xl max-h-[90vh] mx-auto box-border text-[var(--text-primary)] shadow-2xl flex flex-col overflow-hidden animate-fadeIn my-auto">
        {/* Header */}
        <div className="p-4 sm:px-6 sm:py-4 hv-elevated border-b border-[var(--border-primary)] flex items-start sm:items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="p-2 sm:p-2.5 rounded-2xl hv-pill-indigo border shrink-0">
              <Eye className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] leading-snug break-words">
                  {isHindi ? 'CA / ऑडिटर क्लाइंट डेटाबेस लोडर' : 'CA / Auditor Read-Only Viewer'}
                </h2>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded hv-pill-emerald border uppercase whitespace-normal text-center">
                  {isHindi ? 'कोई लाइसेंस कुंजी आवश्यक नहीं' : 'No License Key Required'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug break-words">
                {isHindi
                  ? 'क्लाइंट की .hvbackup या डेटाबेस फ़ाइल सुरक्षित रीड-ओनली मोड में खोलें'
                  : 'Open any client .hvbackup archive or database .json safely with all edits locked'}
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl hv-surface border border-[var(--border-subtle)] hover:bg-[var(--hover-surface)] text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
              <span>{hasLoadedClientFile ? (isHindi ? 'बंद करें' : 'Close') : (isHindi ? 'वापस जाएं' : 'Back')}</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 box-border">
          {/* Security Guarantee Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3 flex items-start gap-2">
              <Lock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[var(--text-primary)]">{isHindi ? '100% रीड-ओनली' : 'Strict Read-Only'}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {isHindi ? 'कोई बदलाव, डिलीट या सेटिंग परिवर्तन नहीं' : 'Create, Edit, Delete & Settings disabled'}
                </div>
              </div>
            </div>
            <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[var(--text-primary)]">{isHindi ? 'लोकल PC सुरक्षित' : 'Zero Disk Writes'}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {isHindi ? 'सिर्फ मेमोरी में निरीक्षण, कोई ओवरराइट नहीं' : 'Client file inspected safely in memory'}
                </div>
              </div>
            </div>
            <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3 flex items-start gap-2">
              <FileArchive className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[var(--text-primary)]">{isHindi ? 'Tally XML & Excel' : 'Full Audit Exports'}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {isHindi ? 'Tally XML, Audit ZIP व Excel डाउनलोड' : 'Tally XML, Excel & CA Audit Pack ready'}
                </div>
              </div>
            </div>
          </div>

          {/* STEP 1: Mandatory CA / Auditor Identity & Security Verification Gate */}
          {!isAuditorVerified ? (
            <form
              onSubmit={(e) => void handleVerifySubmit(e)}
              noValidate
              className="hv-elevated border-2 border-indigo-500/50 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-primary)] pb-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl hv-pill-indigo border shrink-0">
                    <UserCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)]">
                        {isHindi
                          ? 'CA / ऑडिटर पहचान एवं सुरक्षा सत्यापन'
                          : 'CA / Auditor Identity & Security Verification'}
                      </h3>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded hv-pill-amber border uppercase">
                        {isHindi ? 'अनिवार्य चरण' : 'Required Step 1'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                      {isHindi
                        ? 'सैंपल ऑडिट डेटा या क्लाइंट फ़ाइल अनलॉक करने से पहले अपनी पहचान दर्ज करें। यह लॉग सुरक्षा एवं ऑडिट अनुपालन हेतु सहेजा जाता है।'
                        : 'Verify your identity to unlock Read-Only Auditor Mode. Access logs are recorded for audit trail compliance.'}
                    </p>
                  </div>
                </div>
                {activeVerifiedAuditor && isEditingVerification && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingVerification(false);
                      setFieldErrors({});
                    }}
                    className="text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  >
                    {isHindi ? 'रद्द करें' : 'Cancel'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                {/* Auditor Full Name */}
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>{isHindi ? 'ऑडिटर का पूरा नाम' : 'Auditor Full Name'}</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={auditorName}
                    onChange={(e) => {
                      setAuditorName(e.target.value);
                      if (fieldErrors.auditorName) setFieldErrors((p) => ({ ...p, auditorName: undefined }));
                    }}
                    placeholder={isHindi ? 'जैसे: CA राजेश शर्मा' : 'e.g. CA Rajesh Sharma'}
                    maxLength={120}
                    required
                    className={`w-full hv-input border rounded-xl px-3 py-2 text-xs outline-none focus:border-indigo-500 ${
                      fieldErrors.auditorName ? 'border-rose-500' : 'border-[var(--border-subtle)]'
                    }`}
                  />
                  {fieldErrors.auditorName && (
                    <p className="text-[11px] font-semibold text-rose-500">{fieldErrors.auditorName}</p>
                  )}
                </div>

                {/* CA Firm / Practice Name */}
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>{isHindi ? 'CA फ़र्म / प्रैक्टिस का नाम' : 'CA Firm / Practice Name'}</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={firmName}
                    onChange={(e) => {
                      setFirmName(e.target.value);
                      if (fieldErrors.firmName) setFieldErrors((p) => ({ ...p, firmName: undefined }));
                    }}
                    placeholder={isHindi ? 'जैसे: Sharma & Associates' : 'e.g. Sharma & Associates'}
                    maxLength={160}
                    required
                    className={`w-full hv-input border rounded-xl px-3 py-2 text-xs outline-none focus:border-indigo-500 ${
                      fieldErrors.firmName ? 'border-rose-500' : 'border-[var(--border-subtle)]'
                    }`}
                  />
                  {fieldErrors.firmName && (
                    <p className="text-[11px] font-semibold text-rose-500">{fieldErrors.firmName}</p>
                  )}
                </div>

                {/* ICAI Membership No. (Optional) */}
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <IdCard className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{isHindi ? 'ICAI मेंबरशिप नं. / प्रैक्टिशनर ID' : 'ICAI Membership No. / ID'}</span>
                    <span className="text-[10px] font-normal text-[var(--text-muted)]">
                      ({isHindi ? 'वैकल्पिक' : 'Recommended'})
                    </span>
                  </label>
                  <input
                    type="text"
                    value={icaiNo}
                    onChange={(e) => {
                      setIcaiNo(e.target.value);
                      if (fieldErrors.icaiNo) setFieldErrors((p) => ({ ...p, icaiNo: undefined }));
                    }}
                    placeholder={isHindi ? 'जैसे: 123456 / FRN' : 'e.g. 123456 / FRN'}
                    maxLength={64}
                    className={`w-full hv-input border rounded-xl px-3 py-2 text-xs font-mono outline-none focus:border-indigo-500 ${
                      fieldErrors.icaiNo ? 'border-rose-500' : 'border-[var(--border-subtle)]'
                    }`}
                  />
                  {fieldErrors.icaiNo && (
                    <p className="text-[11px] font-semibold text-rose-500">{fieldErrors.icaiNo}</p>
                  )}
                </div>

                {/* Mobile Number */}
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>{isHindi ? 'मोबाइल नंबर (10 अंक)' : 'Mobile Number'}</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 text-xs font-mono font-bold text-[var(--text-muted)]">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={mobile}
                      onChange={(e) => {
                        const digitsOnly = e.target.value.replace(/\D+/g, '').slice(0, 10);
                        setMobile(digitsOnly);
                        if (fieldErrors.mobile) setFieldErrors((p) => ({ ...p, mobile: undefined }));
                      }}
                      placeholder="98XXXXXXXX"
                      maxLength={10}
                      required
                      className={`w-full hv-input border rounded-xl pl-11 pr-3 py-2 text-xs font-mono outline-none focus:border-indigo-500 ${
                        fieldErrors.mobile ? 'border-rose-500' : 'border-[var(--border-subtle)]'
                      }`}
                    />
                  </div>
                  {fieldErrors.mobile && (
                    <p className="text-[11px] font-semibold text-rose-500">{fieldErrors.mobile}</p>
                  )}
                </div>

                {/* Official Email ID */}
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>{isHindi ? 'आधिकारिक ईमेल आईडी' : 'Official Email ID'}</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                    }}
                    placeholder="ca.name@firm.in"
                    maxLength={200}
                    required
                    className={`w-full hv-input border rounded-xl px-3 py-2 text-xs outline-none focus:border-indigo-500 ${
                      fieldErrors.email ? 'border-rose-500' : 'border-[var(--border-subtle)]'
                    }`}
                  />
                  {fieldErrors.email && (
                    <p className="text-[11px] font-semibold text-rose-500">{fieldErrors.email}</p>
                  )}
                </div>

                {/* Client / Entity Name Being Audited */}
                <div className="space-y-1">
                  <label className="font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>{isHindi ? 'क्लाइंट / संस्था का नाम (ऑडिट हेतु)' : 'Client / Entity Name Being Audited'}</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => {
                      setClientName(e.target.value);
                      if (fieldErrors.clientName) setFieldErrors((p) => ({ ...p, clientName: undefined }));
                    }}
                    placeholder={isHindi ? 'जैसे: ABC Traders Pvt Ltd' : 'e.g. ABC Traders Pvt Ltd'}
                    maxLength={160}
                    required
                    className={`w-full hv-input border rounded-xl px-3 py-2 text-xs outline-none focus:border-indigo-500 ${
                      fieldErrors.clientName ? 'border-rose-500' : 'border-[var(--border-subtle)]'
                    }`}
                  />
                  {fieldErrors.clientName && (
                    <p className="text-[11px] font-semibold text-rose-500">{fieldErrors.clientName}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>
                    {isHindi
                      ? 'सत्यापित पहचान सभी ऑडिट एक्सपोर्ट एवं सेशन लॉग में दर्ज होगी।'
                      : 'Verified identity will appear in the auditor banner & session logs.'}
                  </span>
                </span>
                <button
                  type="submit"
                  disabled={isSubmittingVerification}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white text-xs font-extrabold shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  {isSubmittingVerification ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <BadgeCheck className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {isSubmittingVerification
                      ? isHindi ? 'सत्यापित किया जा रहा है...' : 'Verifying...'
                      : isHindi ? 'सत्यापित करें और ऑडिटर मोड अनलॉक करें' : 'Verify & Unlock Auditor Mode'}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <div className="hv-elevated border border-emerald-500/40 rounded-2xl p-3.5 sm:px-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl hv-pill-emerald border shrink-0">
                  <BadgeCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-[var(--text-primary)]">
                      Auditor: {activeVerifiedAuditor?.auditorName} • {activeVerifiedAuditor?.firmName}
                    </span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded hv-pill-emerald border uppercase">
                      {isHindi ? 'सत्यापित' : 'Verified'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] font-mono flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
                    {activeVerifiedAuditor?.icaiNo && <span>ICAI: {activeVerifiedAuditor.icaiNo}</span>}
                    <span>+91 {activeVerifiedAuditor?.mobile}</span>
                    <span>{activeVerifiedAuditor?.email}</span>
                    <span className="text-[var(--text-secondary)]">Client: {activeVerifiedAuditor?.clientName}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleOpenEditVerification}
                className="px-2.5 py-1.5 rounded-lg hv-surface border border-[var(--border-subtle)] hover:bg-[var(--hover-surface)] text-[11px] font-bold text-[var(--text-secondary)] flex items-center gap-1 cursor-pointer shrink-0"
              >
                <PencilLine className="w-3.5 h-3.5" />
                <span>{isHindi ? 'विवरण बदलें' : 'Update Details'}</span>
              </button>
            </div>
          )}

          {verificationStatusMsg && isAuditorVerified && (
            <div className="p-3 rounded-xl border hv-pill-emerald text-xs font-semibold flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{verificationStatusMsg}</span>
            </div>
          )}

          {/* Sample Demo Audit Card (Locked until verification submitted) */}
          <div
            className={`hv-elevated border rounded-2xl p-4 space-y-3 transition ${
              isAuditorVerified
                ? 'border-indigo-500/40'
                : 'border-[var(--border-primary)] opacity-60'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`p-2 rounded-xl border shrink-0 ${isAuditorVerified ? 'hv-pill-indigo' : 'hv-surface border-[var(--border-subtle)]'}`}>
                  {isAuditorVerified ? (
                    <Sparkles className="w-4 h-4 text-indigo-500" />
                  ) : (
                    <Lock className="w-4 h-4 text-[var(--text-muted)]" />
                  )}
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)]">
                    {isHindi ? 'इंटरैक्टिव सैंपल डेमो ऑडिट डेटासेट' : 'Interactive Sample Demo Audit Dataset'}
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono truncate">
                    Bharat Industrial Traders Pvt Ltd — Demo Audit File (GSTIN: 23AABCB9876C1Z9)
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={!isAuditorVerified}
                onClick={handleLoadSampleDemo}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-600 disabled:opacity-70 disabled:cursor-not-allowed text-white hv-keep-white text-xs font-extrabold shadow transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-normal text-center leading-snug break-words"
              >
                {isAuditorVerified ? <Eye className="w-4 h-4 shrink-0" /> : <Lock className="w-4 h-4 shrink-0" />}
                <span>{isHindi ? 'सैंपल ऑडिट डेटा लोड करें (रीड-ओनली)' : 'Load Sample Audit Data (Read-Only)'}</span>
              </button>
            </div>
            {!isAuditorVerified && (
              <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                <Lock className="w-3 h-3 shrink-0" />
                <span>
                  {isHindi
                    ? 'अनलॉक करने के लिए ऊपर CA / ऑडिटर सत्यापन पूरा करें।'
                    : 'Locked — complete CA / Auditor verification above to unlock.'}
                </span>
              </p>
            )}
          </div>

          {/* Dropzone (Locked until verification submitted) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (isAuditorVerified) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => {
              if (!ensureVerified()) return;
              fileInputRef.current?.click();
            }}
            className={`border-2 border-dashed rounded-2xl p-6 text-center transition ${
              !isAuditorVerified
                ? 'border-[var(--border-primary)] hv-elevated opacity-60 cursor-not-allowed'
                : isDragging
                  ? 'border-indigo-500 bg-indigo-500/10 cursor-pointer'
                  : 'border-[var(--border-subtle)] hover:border-indigo-500 hv-elevated cursor-pointer'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".hvbackup,.json"
              disabled={!isAuditorVerified}
              onChange={handleFileInput}
              className="hidden"
            />
            <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center mx-auto mb-3 ${isAuditorVerified ? 'hv-pill-indigo' : 'hv-surface border-[var(--border-subtle)] text-[var(--text-muted)]'}`}>
              {isAuditorVerified ? <Upload className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
            </div>
            <p className="text-sm font-extrabold text-[var(--text-primary)]">
              {isHindi
                ? 'क्लाइंट की .hvbackup या डेटाबेस फ़ाइल यहाँ चुनें / ड्रॉप करें'
                : 'Select or Drop Client .hvbackup / Database File'}
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              {isHindi
                ? 'समर्थित फ़ाइलें: Client.hvbackup · Accounting_Software_Backup_*.json · hisabveda-db.json'
                : 'Supports: Client.hvbackup · Accounting_Software_Backup_*.json · hisabveda-db.json'}
            </p>
            <button
              type="button"
              disabled={!isAuditorVerified}
              onClick={(e) => {
                e.stopPropagation();
                if (!ensureVerified()) return;
                fileInputRef.current?.click();
              }}
              className="mt-3.5 w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-600 disabled:opacity-70 disabled:cursor-not-allowed text-white hv-keep-white text-xs font-extrabold shadow transition cursor-pointer whitespace-normal text-center leading-snug break-words"
            >
              {isAuditorVerified ? <FolderOpen className="w-4 h-4 shrink-0" /> : <Lock className="w-4 h-4 shrink-0" />}
              <span>{isHindi ? 'फ़ाइल ब्राउज़ करें (.hvbackup / .json)' : 'Browse Client File (.hvbackup / .json)'}</span>
            </button>
            {!isAuditorVerified && (
              <p className="mt-2.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                {isHindi
                  ? 'अनलॉक करने के लिए पहले अपनी CA / ऑडिटर पहचान सत्यापित करें।'
                  : 'Complete Step 1 verification above to unlock client file browsing.'}
              </p>
            )}
          </div>

          {pendingEncryptedFile && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void decryptAndParse(
                  pendingEncryptedFile.rawText,
                  pendingEncryptedFile.fileName,
                  backupPassword
                );
              }}
              className="hv-elevated border border-indigo-500/40 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Lock className="w-4 h-4 text-indigo-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                      {isHindi ? 'पासवर्ड-सुरक्षित AES-256 बैकअप' : 'Password-Protected AES-256 Archive'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate font-mono">
                      {pendingEncryptedFile.fileName}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingEncryptedFile(null);
                    setBackupPassword('');
                    setErrorMsg(null);
                  }}
                  className="text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 flex items-center">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={backupPassword}
                    onChange={(e) => setBackupPassword(e.target.value)}
                    placeholder={isHindi ? 'क्लाइंट .hvbackup पासवर्ड दर्ज करें...' : 'Enter client .hvbackup password...'}
                    autoFocus
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl pl-3 pr-9 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={isDecrypting || !backupPassword.trim()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white hv-keep-white text-xs font-extrabold shadow cursor-pointer shrink-0"
                >
                  {isDecrypting
                    ? (isHindi ? 'डिक्रिप्ट हो रहा है...' : 'Decrypting...')
                    : (isHindi ? 'डिक्रिप्ट करें और खोलें' : 'Decrypt & Open')}
                </button>
              </div>
            </form>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl border hv-pill-rose text-xs font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Parsed File Preview */}
          {parsedFile && (
            <div className="hv-elevated border border-emerald-500/40 rounded-2xl p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                      {parsedFile.fileName}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {parsedFile.formatLabel}
                      {parsedFile.exportedAt ? ` · ${parsedFile.exportedAt.split('T')[0]}` : ''}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded hv-pill-emerald border tabular-nums">
                  {parsedFile.workspaces.length} {parsedFile.workspaces.length === 1 ? 'Workspace' : 'Workspaces'}
                </span>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {parsedFile.workspaces.map((ws) => {
                  const isSelected = ws.id === selectedWsId;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => setSelectedWsId(ws.id)}
                      className={`w-full text-left p-3 rounded-xl border transition cursor-pointer flex flex-wrap items-center justify-between gap-2 ${
                        isSelected
                          ? 'hv-pill-indigo border-indigo-500 shadow-sm'
                          : 'hv-surface border-[var(--border-primary)] hover:bg-[var(--hover-surface)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Building2 className="w-4 h-4 text-indigo-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {ws.companyName}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] font-mono">
                            {ws.gstin ? `GSTIN: ${ws.gstin}` : 'Unregistered / Non-GST'} · {ws.accountCount} Ledgers
                          </div>
                        </div>
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
                        {ws.invoiceCount} Inv · {ws.purchaseCount} Pur · {ws.voucherCount} Vch
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleConfirmOpen}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-extrabold shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 cursor-pointer whitespace-normal text-center leading-snug break-words"
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span>{isHindi ? 'रीड-ओनली ऑडिटर मोड में खोलें' : 'Open Client Books in Read-Only Auditor Mode'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
