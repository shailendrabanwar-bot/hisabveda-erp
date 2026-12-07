import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Database,
  Eye,
  FileArchive,
  FolderOpen,
  HardDrive,
  Lock,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  CaLoadedWorkspace,
  CaParsedClientFile,
  discoverLocalWorkspacesReadOnly,
  parseClientBackupOrDatabaseFile,
} from '../../utils/caAuditorLoader';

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

  const localWorkspaces = useMemo(() => {
    if (!isOpen) return [];
    return discoverLocalWorkspacesReadOnly().filter(
      (ws) => ws.invoiceCount > 0 || ws.voucherCount > 0 || ws.purchaseCount > 0 || ws.partyCount > 0 || ws.itemCount > 0
    );
  }, [isOpen]);

  if (!isOpen) return null;

  const processFile = (file: File) => {
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = String(ev.target?.result || '');
        const parsed = parseClientBackupOrDatabaseFile(text, file.name);
        setParsedFile(parsed);
        setSelectedWsId(parsed.workspaces[0]?.id || '');
      } catch (err: any) {
        setParsedFile(null);
        setSelectedWsId('');
        setErrorMsg(
          err?.message ||
            (isHindi
              ? 'अमान्य फ़ाइल स्वरूप! कृपया वैध .hvbackup या .json डेटाबेस फ़ाइल चुनें।'
              : 'Invalid client file format. Please choose a valid .hvbackup or .json database file.')
        );
      }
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

  const handleOpenLocalWorkspace = (ws: CaLoadedWorkspace) => {
    onLoadClientWorkspaces({
      fileName: 'Local PC Database (Read-Only Snapshot)',
      formatLabel: 'Local Disk Snapshot',
      workspaces: localWorkspaces.length > 0 ? localWorkspaces : [ws],
      selectedWorkspaceId: ws.id,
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

          {/* Optional Local Workspaces (If Present on This PC) */}
          {localWorkspaces.length > 0 && !parsedFile && (
            <div className="hv-elevated border border-[var(--border-primary)] rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4 text-cyan-500 shrink-0" />
                  <span>
                    {isHindi
                      ? 'इस कंप्यूटर पर उपलब्ध स्थानीय डेटाबेस (रीड-ओनली खोलें):'
                      : 'Existing Local PC Database Snapshot (Open Read-Only):'}
                  </span>
                </span>
                <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                  {localWorkspaces.length} found
                </span>
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {localWorkspaces.map((ws) => (
                  <div
                    key={ws.id}
                    className="hv-surface border border-[var(--border-primary)] rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--text-primary)] truncate">{ws.companyName}</div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                        {ws.gstin || 'No GSTIN'} · {ws.invoiceCount} Invoices · {ws.voucherCount} Vouchers · {ws.partyCount} Parties
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenLocalWorkspace(ws)}
                      className="px-3 py-1.5 rounded-lg hv-pill-cyan border text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Database className="w-3.5 h-3.5 shrink-0" />
                      <span>{isHindi ? 'रीड-ओनली खोलें' : 'Open Read-Only'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
