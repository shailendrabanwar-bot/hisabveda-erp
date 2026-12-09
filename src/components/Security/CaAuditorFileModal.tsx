import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  FileArchive,
  FolderOpen,
  Lock,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  BackupPasswordRequiredError,
  CaLoadedWorkspace,
  CaParsedClientFile,
  normalizeClientAppDataForReadOnly,
  parseClientBackupOrDatabaseFileAsync,
} from '../../utils/caAuditorLoader';
import { initialSampleData } from '../../data/sampleData';

interface CaAuditorFileModalProps {
  isOpen: boolean;
  isHindi?: boolean;
  hasLoadedClientFile?: boolean;
  onLoadClientWorkspaces: (payload: {
    fileName: string;
    formatLabel: string;
    workspaces: CaLoadedWorkspace[];
    selectedWorkspaceId: string;
  }) => void;
  onClose?: () => void;
}

export const CaAuditorFileModal: React.FC<CaAuditorFileModalProps> = ({
  isOpen,
  isHindi = false,
  hasLoadedClientFile = false,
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

  if (!isOpen) return null;

  const decryptAndParse = async (rawText: string, fileName: string, password?: string) => {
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
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleConfirmOpen = () => {
    if (!parsedFile || parsedFile.workspaces.length === 0) return;
    onLoadClientWorkspaces({
      fileName: parsedFile.fileName,
      formatLabel: parsedFile.formatLabel,
      workspaces: parsedFile.workspaces,
      selectedWorkspaceId: selectedWsId || parsedFile.workspaces[0].id,
    });
  };

  const handleLoadSampleDemo = () => {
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

          {/* Sample Demo Audit Card */}
          <div className="hv-elevated border border-indigo-500/40 rounded-2xl p-4 bg-gradient-to-r from-indigo-500/5 via-white to-indigo-500/5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl hv-pill-indigo border shrink-0">
                  <Sparkles className="w-4 h-4 text-indigo-500" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)]">
                    {isHindi ? 'इंटरैक्टिव सैंपल डेमो ऑडिट डेटासेट' : 'Interactive Sample Demo Audit Dataset'}
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">
                    Bharat Industrial Traders Pvt Ltd — Demo Audit File (GSTIN: 23AABCB9876C1Z9)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLoadSampleDemo}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-extrabold shadow transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-normal text-center leading-snug break-words"
              >
                <Eye className="w-4 h-4 shrink-0" />
                <span>{isHindi ? 'सैंपल ऑडिट डेटा लोड करें (रीड-ओनली)' : 'Load Sample Audit Data (Read-Only)'}</span>
              </button>
            </div>
          </div>

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-6 text-center transition cursor-pointer ${
              isDragging
                ? 'border-indigo-500 bg-indigo-500/10'
                : 'border-[var(--border-subtle)] hover:border-indigo-500 hv-elevated'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".hvbackup,.json"
              onChange={handleFileInput}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-2xl hv-pill-indigo border flex items-center justify-center mx-auto mb-3">
              <Upload className="w-6 h-6" />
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
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="mt-3.5 w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-extrabold shadow transition cursor-pointer whitespace-normal text-center leading-snug break-words"
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>{isHindi ? 'फ़ाइल ब्राउज़ करें (.hvbackup / .json)' : 'Browse Client File (.hvbackup / .json)'}</span>
            </button>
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
