import React, { useState } from 'react';
import { 
  ShieldCheck, 
  Search, 
  Download, 
  Trash2, 
  Filter, 
  Clock, 
  User, 
  FileText, 
  Receipt, 
  ArrowRightLeft, 
  Landmark, 
  Package, 
  Users, 
  Settings, 
  PlusCircle, 
  CheckCircle2, 
  History,
  FileSpreadsheet,
  GitCompare,
  Undo2,
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  TrendingDown,
  Minus,
  Layers
} from 'lucide-react';
import { AppData, AuditEntityType, AuditLog, UserRole } from '../../types';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import { filterBusinessAuditLogs } from '../../utils/auditFilter';
import {
  computeFullAuditFieldInspection,
  inferAuditEntityType,
} from '../../utils/auditTrailEngine';
import { formatCurrency } from '../../utils/storage';
import { ConfirmActionModal } from '../Common/ConfirmActionModal';

interface AuditLogViewProps {
  data: AppData;
  isHindi: boolean;
  onAddLog: (action: string, details: string) => void;
  onClearLogs?: () => void;
  onRestoreDeletedEntry?: (log: AuditLog) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
}

export const AuditLogView: React.FC<AuditLogViewProps> = ({
  data,
  isHindi,
  onAddLog,
  onClearLogs,
  onRestoreDeletedEntry,
  activeUserRole,
  permissions
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [showAddNoteModal, setShowAddNoteModal] = useState(false);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [confirmRestoreLog, setConfirmRestoreLog] = useState<AuditLog | null>(null);
  const [noteAction, setNoteAction] = useState('Manual Audit Entry');
  const [noteDetails, setNoteDetails] = useState('');
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);
  const [showUnchangedFields, setShowUnchangedFields] = useState(false);

  // Primary business accounting audit trail retrieval (excluding internal licensing/sub-license records)
  const auditList: AuditLog[] = filterBusinessAuditLogs(data.auditTrail || data.auditLogs || []);
  const selectedLog: AuditLog | null = selectedLogId
    ? auditList.find(l => l.id === selectedLogId) || null
    : null;

  const isDeletedEntryAlreadyRestored = (log: AuditLog): boolean => {
    if (!log.deletedSnapshot) return false;
    if (log.restored || log.restoredAt) return true;
    const snapId = log.deletedSnapshot?.id || log.entityId;
    if (!snapId) return false;
    const resolvedType: AuditEntityType = log.entityType || inferAuditEntityType(log.deletedSnapshot);
    if (resolvedType === 'SALES_INVOICE') {
      return (data.invoices || []).some(i => i.id === snapId);
    }
    if (resolvedType === 'PURCHASE_BILL') {
      return (data.purchaseInvoices || []).some(b => b.id === snapId);
    }
    if (resolvedType === 'VOUCHER') {
      return (data.vouchers || []).some(v => v.id === snapId);
    }
    if (resolvedType === 'BANK_TRANSACTION') {
      if (log.deletedSnapshot?.isBatch && Array.isArray(log.deletedSnapshot.lines)) {
        const ids = new Set((data.bankStatements || []).map(b => b.id));
        return log.deletedSnapshot.lines.length > 0 && log.deletedSnapshot.lines.every((l: any) => ids.has(l.id));
      }
      return (data.bankStatements || []).some(b => b.id === snapId);
    }
    if (resolvedType === 'PARTY') {
      return (data.parties || []).some(p => p.id === snapId);
    }
    if (resolvedType === 'ITEM') {
      return (data.items || []).some(i => i.id === snapId);
    }
    if (resolvedType === 'SOCIETY_BILL') {
      return (data.societyBills || []).some(b => b.id === snapId);
    }
    if (resolvedType === 'SOCIETY_RECEIPT') {
      return (data.societyReceipts || []).some(r => r.id === snapId);
    }
    return false;
  };

  const getDeletedSnapshotSummary = (log: AuditLog) => {
    const snap = log.deletedSnapshot || {};
    const resolvedType: AuditEntityType = log.entityType || inferAuditEntityType(snap);
    const docNumber =
      snap.invoiceNumber ||
      snap.billNumber ||
      snap.receiptNumber ||
      snap.voucherNumber ||
      snap.referenceNo ||
      snap.code ||
      log.entityNumber ||
      snap.name ||
      snap.id ||
      '—';
    const partyOrNarration =
      snap.partyName ||
      snap.memberName ||
      (snap.unitNumber ? `${snap.wingName ? `${snap.wingName} ` : ''}${snap.unitNumber}` : '') ||
      snap.name ||
      snap.description ||
      snap.narration ||
      (snap.type ? `${snap.type}` : '—');
    const amount = Number(
      snap.grandTotal ??
        snap.totalReceived ??
        snap.totalAmount ??
        snap.amount ??
        snap.salesPrice ??
        snap.openingBalance ??
        snap.subtotal ??
        0
    );
    const dateVal = snap.date || snap.billDate || snap.createdAt?.slice(0, 10) || '—';
    return { resolvedType, docNumber, partyOrNarration, amount, dateVal };
  };

  // Filter logs based on category and search query
  const filteredLogs = auditList.filter(log => {
    const matchesSearch = 
      log.action.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.details.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.user.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.timestamp.toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;

    const actLow = log.action.toLowerCase();
    if (selectedCategory === 'ALL') return true;
    if (selectedCategory === 'INVOICES') {
      return (
        log.entityType === 'SALES_INVOICE' ||
        log.entityType === 'PURCHASE_BILL' ||
        log.entityType === 'SOCIETY_BILL' ||
        log.entityType === 'SOCIETY_RECEIPT' ||
        actLow.includes('invoice') ||
        actLow.includes('purchase bill') ||
        actLow.includes('society bill') ||
        actLow.includes('society receipt') ||
        actLow.includes('payment') ||
        actLow.includes('receipt')
      );
    }
    if (selectedCategory === 'VOUCHERS') {
      return (
        log.entityType === 'VOUCHER' ||
        log.entityType === 'BANK_TRANSACTION' ||
        actLow.includes('voucher') ||
        actLow.includes('bank')
      );
    }
    if (selectedCategory === 'MASTERS') {
      return (
        log.entityType === 'PARTY' ||
        log.entityType === 'ITEM' ||
        actLow.includes('master') ||
        actLow.includes('party') ||
        actLow.includes('item') ||
        actLow.includes('account') ||
        actLow.includes('stock') ||
        actLow.includes('godown')
      );
    }
    if (selectedCategory === 'SECURITY') return actLow.includes('pin') || actLow.includes('system') || actLow.includes('currency') || actLow.includes('audit') || actLow.includes('user') || actLow.includes('login') || actLow.includes('role') || actLow.includes('password') || actLow.includes('restored');

    return true;
  });

  // Export Audit Trail to CSV
  const handleExportCSV = () => {
    if (auditList.length === 0) {
      setExportNotice(isHindi ? 'निर्यात करने के लिए कोई ऑडिट लॉग नहीं है।' : 'No audit logs available to export.');
      return;
    }
    setExportNotice(null);

    const headers = ['Log ID', 'Timestamp', 'User', 'Action', 'Details'];
    const rows = auditList.map(l => [
      `"${l.id}"`,
      `"${l.timestamp}"`,
      `"${l.user}"`,
      `"${l.action.replace(/"/g, '""')}"`,
      `"${l.details.replace(/"/g, '""')}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `HisabVeda_Audit_Trail_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  // Helper for Icon based on Action Name
  const getActionIcon = (actionName: string) => {
    const act = actionName.toLowerCase();
    if (act.includes('restored')) {
      return <Undo2 className="w-4 h-4 text-emerald-400" />;
    }
    if (act.includes('invoice') || act.includes('sales') || act.includes('society bill') || act.includes('society receipt')) {
      return <Receipt className="w-4 h-4 text-emerald-400" />;
    }
    if (act.includes('voucher') || act.includes('payment') || act.includes('receipt')) {
      return <ArrowRightLeft className="w-4 h-4 text-indigo-400" />;
    }
    if (act.includes('bank') || act.includes('reconcil')) {
      return <Landmark className="w-4 h-4 text-sky-400" />;
    }
    if (act.includes('item') || act.includes('master') || act.includes('stock')) {
      return <Package className="w-4 h-4 text-amber-400" />;
    }
    if (act.includes('party')) {
      return <Users className="w-4 h-4 text-purple-400" />;
    }
    if (act.includes('pin') || act.includes('security') || act.includes('system') || act.includes('currency')) {
      return <ShieldCheck className="w-4 h-4 text-rose-400" />;
    }
    return <FileText className="w-4 h-4 text-slate-400" />;
  };

  const handleCreateNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteDetails.trim()) return;
    onAddLog(noteAction, noteDetails.trim());
    setNoteDetails('');
    setShowAddNoteModal(false);
  };

  return (
    <div className="md:flex-1 md:min-h-0 flex flex-col p-4 md:p-5 gap-3.5 max-w-7xl mx-auto w-full md:overflow-hidden">
      {/* Top Banner Header */}
      <div className="shrink-0 hv-surface border rounded-2xl p-4 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl hv-pill-indigo border flex items-center justify-center shadow-sm">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-black text-[var(--text-primary)] tracking-wide">
                  {isHindi ? 'एमसीए नियम 11(g) ऑडिट ट्रेल (MCA Rule 11(g) Audit Trail)' : 'MCA Rule 11(g) Immutable Audit Trail'}
                </h2>
                <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  {isHindi ? 'सख्त रूप से केवल-जोड़ने योग्य (Append-Only)' : 'Strictly Append-Only (No Delete/Clear)'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                {isHindi 
                  ? 'कंपनी अधिनियम नियम 11(g) अनुपालन: Old Value -> New Value diffs, IST टाइमस्टैम्प एवं Machine ID के साथ अपरिवर्तनीय लॉग।' 
                  : 'Companies Act Rule 11(g) Compliance: Capturing Old -> New value diffs, IST timestamps, and Machine ID hash without edit or delete capability.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!perms.isReadOnly && (
              <button
                onClick={() => setShowAddNoteModal(true)}
                className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-semibold text-xs px-3.5 py-2 rounded-xl transition shadow-md shadow-indigo-600/30 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{isHindi ? 'मैनुअल ऑडिट नोट जोड़ें' : 'Add Audit Note'}</span>
              </button>
            )}

            {perms.canExportData && (
              <button
                onClick={handleExportCSV}
                className="flex items-center gap-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-semibold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
                <span>{isHindi ? 'CSV रिपोर्ट' : 'Export Audit CSV'}</span>
              </button>
            )}
          </div>
        </div>

        {exportNotice && (
          <div className="mt-3 hv-pill-amber border text-xs font-semibold px-3 py-2 rounded-xl flex items-center justify-between">
            <span>{exportNotice}</span>
            <button type="button" onClick={() => setExportNotice(null)} className="font-bold px-1 cursor-pointer">
              ✕
            </button>
          </div>
        )}

        {/* Quick Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-[var(--border-primary)]">
          <div className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] p-3 rounded-xl min-w-0 overflow-hidden">
            <p className="text-[10px] uppercase font-bold text-[var(--text-muted)] tracking-wider truncate">
              {isHindi ? 'कुल रिकॉर्डेड घटनाएं' : 'Total Trail Entries'}
            </p>
            <p className="text-lg font-black text-[var(--text-primary)] mt-0.5 tabular-nums truncate">{auditList.length}</p>
          </div>

          <div className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] p-3 rounded-xl min-w-0 overflow-hidden">
            <p className="text-[10px] uppercase font-bold text-[var(--text-muted)] tracking-wider truncate">
              {isHindi ? 'इनवॉइस एक्टिविटी' : 'Invoice Events'}
            </p>
            <p className="text-lg font-black text-emerald-500 mt-0.5 tabular-nums">
              {auditList.filter(l => l.action.toLowerCase().includes('invoice') || l.action.toLowerCase().includes('payment')).length}
            </p>
          </div>

          <div className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] p-3 rounded-xl">
            <p className="text-[10px] uppercase font-bold text-[var(--text-muted)] tracking-wider">
              {isHindi ? 'वाउचर एवं लेजर पोस्टिंग' : 'Voucher Postings'}
            </p>
            <p className="text-lg font-black text-indigo-500 mt-0.5 tabular-nums">
              {auditList.filter(l => l.action.toLowerCase().includes('voucher')).length}
            </p>
          </div>

          <div className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] p-3 rounded-xl">
            <p className="text-[10px] uppercase font-bold text-[var(--text-muted)] tracking-wider">
              {isHindi ? 'ऑपरेटिंग यूज़र' : 'Active Audit User'}
            </p>
            <p className="text-sm font-bold text-amber-500 mt-1 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" />
              <span>Admin / Officer</span>
            </p>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="shrink-0 hv-surface border rounded-2xl p-3.5 shadow-lg flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isHindi ? 'एक्शन, यूज़र या विवरण खोजें...' : 'Search actions, details, user...'}
            className="w-full hv-input border rounded-xl pl-9 pr-4 py-2 text-xs focus:outline-none focus:border-indigo-500 transition"
          />
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
          {[
            { id: 'ALL', label: isHindi ? 'सभी' : 'All Events' },
            { id: 'INVOICES', label: isHindi ? 'इनवॉइस' : 'Invoices' },
            { id: 'VOUCHERS', label: isHindi ? 'वाउचर्स' : 'Vouchers' },
            { id: 'MASTERS', label: isHindi ? 'मास्टर्स' : 'Masters' },
            { id: 'SECURITY', label: isHindi ? 'सुरक्षा/सेटिंग्स' : 'Security' },
          ].map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-primary)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Chronological Audit Trail List / Table */}
      <div className="flex-1 min-h-0 flex flex-col hv-surface border rounded-2xl shadow-xl overflow-hidden">
        <div className="shrink-0 p-3.5 md:p-4 border-b border-[var(--border-primary)] flex items-center justify-between bg-[var(--bg-elevated)]">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-indigo-500" />
            <h3 className="font-bold text-sm text-[var(--text-primary)]">
              {isHindi ? 'कालानुक्रमिक ऑडिट इतिहास' : 'Chronological Audit Ledger'}
            </h3>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">({filteredLogs.length} entries)</span>
          </div>

          <span className="text-[11px] text-[var(--text-muted)] font-mono">
            {isHindi ? 'नवीनतम पहले' : 'Sorted: Newest First'}
          </span>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-12 text-center text-[var(--text-muted)] space-y-2">
            <ShieldCheck className="w-10 h-10 mx-auto text-[var(--text-muted)]" />
            <p className="text-sm font-medium text-[var(--text-primary)]">{isHindi ? 'कोई ऑडिट लॉग प्रविष्टि नहीं मिली' : 'No matching audit trail logs found'}</p>
            <p className="text-xs text-[var(--text-muted)]">{isHindi ? 'अपनी खोज फ़िल्टर बदलें' : 'Try adjusting your search filter or add a manual entry'}</p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--border-primary)]">
            {filteredLogs.map((log) => (
              <div 
                key={log.id} 
                onClick={() => {
                  setShowUnchangedFields(false);
                  setSelectedLogId(log.id);
                }}
                className="p-4 hover:bg-[var(--hover-surface)] cursor-pointer transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] group-hover:border-indigo-500/50 flex items-center justify-center shrink-0 mt-0.5 transition">
                    {getActionIcon(log.action)}
                  </div>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-[var(--text-primary)] group-hover:text-indigo-500 transition">
                        {log.action}
                      </span>
                      <span className="text-[10px] font-semibold hv-pill-indigo border px-2 py-0.5 rounded-md flex items-center gap-1">
                        <User className="w-3 h-3" />
                        {log.user}
                      </span>
                      {log.previousData && log.updatedData && (
                        <span className="text-[10px] font-bold hv-pill-amber border px-2 py-0.5 rounded-md flex items-center gap-1">
                          <GitCompare className="w-3 h-3" />
                          {isHindi ? 'संस्करण अंतर' : 'Before / After Diff'}
                        </span>
                      )}
                      {log.deletedSnapshot && (
                        isDeletedEntryAlreadyRestored(log) ? (
                          <span className="text-[10px] font-bold hv-pill-emerald border px-2 py-0.5 rounded-md flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            {isHindi ? 'पुनर्स्थापित' : 'Restored'}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold hv-pill-rose border px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Undo2 className="w-3 h-3" />
                            {isHindi ? 'पुनर्स्थापनीय' : 'Restorable'}
                          </span>
                        )
                      )}
                    </div>

                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {log.details}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 sm:self-center pl-12 sm:pl-0">
                  <div className="text-right text-xs text-[var(--text-muted)] font-mono flex items-center gap-1.5 bg-[var(--bg-elevated)] px-2.5 py-1.5 rounded-lg border border-[var(--border-primary)]">
                    <Clock className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{log.timestamp}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal: Add Manual Audit Note */}
      {showAddNoteModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
              <h3 className="font-bold text-base text-[var(--text-primary)] flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-indigo-500" />
                <span>{isHindi ? 'मैनुअल ऑडिट प्रविष्टि जोड़ें' : 'Add Manual Audit Entry'}</span>
              </h3>
              <button 
                onClick={() => setShowAddNoteModal(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateNote} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'एक्शन शीर्षक / प्रकार' : 'Action Title / Category'}
                </label>
                <input
                  type="text"
                  value={noteAction}
                  onChange={(e) => setNoteAction(e.target.value)}
                  placeholder="e.g. Annual Audit Verification, Tax File Uploaded"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'विस्तृत विवरण' : 'Detailed Notes / Reason'}
                </label>
                <textarea
                  rows={3}
                  value={noteDetails}
                  onChange={(e) => setNoteDetails(e.target.value)}
                  placeholder={isHindi ? 'ऑडिट प्रविष्टि के संबंध में विस्तृत विवरण लिखें...' : 'Enter details regarding the compliance check or audit note...'}
                  className="w-full hv-input border rounded-xl p-3 text-xs focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddNoteModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] transition cursor-pointer"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white hv-keep-white bg-indigo-600 hover:bg-indigo-500 transition shadow-md shadow-indigo-600/30 cursor-pointer"
                >
                  {isHindi ? 'ऑडिट लॉग में सहेजें' : 'Save Audit Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Audit Log Details Inspector */}
      {selectedLog && (() => {
        const hasEditSnapshots = Boolean(selectedLog.previousData && selectedLog.updatedData);
        const hasDeletedSnapshot = Boolean(selectedLog.deletedSnapshot);
        const resolvedEditType = hasEditSnapshots
          ? (selectedLog.entityType || inferAuditEntityType(selectedLog.updatedData))
          : undefined;
        const editInspection = hasEditSnapshots
          ? computeFullAuditFieldInspection(
              selectedLog.previousData,
              selectedLog.updatedData,
              resolvedEditType
            )
          : null;

        // Compute Version Revision (e.g. v1 -> v2) chronologically for this entity
        const matchingEditLogs = hasEditSnapshots
          ? auditList
              .filter(l => {
                if (!l.previousData || !l.updatedData) return false;
                if (selectedLog.entityId && l.entityId) return l.entityId === selectedLog.entityId;
                if (selectedLog.entityNumber && l.entityNumber) return l.entityNumber === selectedLog.entityNumber;
                return l.id === selectedLog.id;
              })
              .slice()
              .reverse() // oldest first
          : [];
        const editRevIndex = Math.max(0, matchingEditLogs.findIndex(l => l.id === selectedLog.id));
        const prevVersionNum = editRevIndex + 1;
        const nextVersionNum = editRevIndex + 2;

        const changedLineItems = editInspection
          ? editInspection.lineItemDiffs.filter(r => r.status !== 'UNCHANGED')
          : [];
        const totalChangedCount = editInspection
          ? editInspection.changedFields.length + changedLineItems.length
          : 0;
        const netImpact = editInspection?.netFinancialImpact || 0;
        const hasPositiveImpact = netImpact > 0.005;
        const hasNegativeImpact = netImpact < -0.005;

        const deletedSummary = hasDeletedSnapshot ? getDeletedSnapshotSummary(selectedLog) : null;
        const deletedEntityType = deletedSummary?.resolvedType || null;
        const alreadyRestored = hasDeletedSnapshot ? isDeletedEntryAlreadyRestored(selectedLog) : false;
        const deletedDocNumber = deletedSummary?.docNumber || '—';
        const deletedPartyOrNarration = deletedSummary?.partyOrNarration || '—';
        const deletedAmount = deletedSummary?.amount || 0;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
            <div className={`bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full ${hasEditSnapshots || hasDeletedSnapshot ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] flex flex-col p-6 shadow-2xl space-y-4 overflow-hidden`}>
              <div className="shrink-0 flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 hv-pill-indigo rounded-xl border">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-[var(--text-primary)]">
                      {isHindi ? 'ऑडिट प्रविष्टि विस्तृत विवरण' : 'Audit Trail Record Details'}
                    </h3>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">Log ID: {selectedLog.id}</span>
                  </div>
                </div>

                <button 
                  onClick={() => {
                    setShowUnchangedFields(false);
                    setSelectedLogId(null);
                  }}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-lg font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 bg-[var(--bg-elevated)] p-3 rounded-xl border border-[var(--border-primary)]">
                  <div>
                    <span className="block text-[10px] uppercase font-bold text-[var(--text-muted)]">Action / Event</span>
                    <span className="font-bold text-indigo-500 text-sm">{selectedLog.action}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase font-bold text-[var(--text-muted)]">User / Operator</span>
                    <span className="font-bold text-[var(--text-primary)]">{selectedLog.user}</span>
                  </div>
                </div>

                <div className="bg-[var(--bg-elevated)] p-3 rounded-xl border border-[var(--border-primary)] space-y-2">
                  <div className="flex justify-between items-center text-[var(--text-muted)] font-mono text-[11px]">
                    <span>{isHindi ? 'घटना तिथि एवं समय (Timestamp):' : 'Logged Date & Time:'}</span>
                    <span className="text-amber-500 font-bold">{selectedLog.timestamp}</span>
                  </div>
                  <div className="flex justify-between items-center text-[var(--text-muted)] font-mono text-[11px]">
                    <span>{isHindi ? 'ट्रैकिंग स्थिति:' : 'Verification Status:'}</span>
                    <span className="hv-pill-emerald font-bold px-2 py-0.5 rounded border">
                      ✓ Verified Immutable Record
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[var(--text-secondary)] font-bold">{isHindi ? 'पूर्ण ऑडिट विवरण (Complete Audit Narrative):' : 'Full Narrative & Change Record:'}</label>
                  <div className="bg-[var(--bg-elevated)] p-3.5 rounded-xl border border-[var(--border-primary)] text-[var(--text-primary)] font-mono leading-relaxed text-xs max-h-28 overflow-y-auto">
                    {selectedLog.details}
                  </div>
                </div>

                {/* Dynamic & Interactive Before vs. After Visual Diff Inspector */}
                {hasEditSnapshots && editInspection && (
                  <div className="space-y-3 pt-3 border-t border-[var(--border-primary)]">
                    {/* Header Summary Strip */}
                    <div className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold text-xs uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-1.5">
                          <GitCompare className="w-4 h-4 text-indigo-500" />
                          <span>{isHindi ? 'पहले बनाम बाद विज़ुअल डिफ़ इंस्पेक्टर' : 'Before vs. After Visual Diff Inspector'}</span>
                        </span>
                        {resolvedEditType && (
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md hv-pill-slate border">
                            {resolvedEditType.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Version Revision Badge */}
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold hv-pill-indigo border font-mono">
                          <History className="w-3.5 h-3.5" />
                          <span>v{prevVersionNum} → v{nextVersionNum}</span>
                        </span>

                        {/* Modified Fields Count Badge */}
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] tabular-nums">
                          <Layers className="w-3.5 h-3.5 text-indigo-400" />
                          <span>
                            {totalChangedCount}{' '}
                            {isHindi
                              ? (totalChangedCount === 1 ? 'फ़ील्ड बदला गया' : 'फ़ील्ड्स बदले गए')
                              : (totalChangedCount === 1 ? 'Field Changed' : 'Fields Changed')}
                          </span>
                        </span>

                        {/* Net Financial Impact Pill */}
                        {hasPositiveImpact ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-amber-500/15 border border-amber-500/45 text-amber-600 dark:text-amber-300 tabular-nums">
                            <TrendingUp className="w-3.5 h-3.5" />
                            <span>
                              +{formatCurrency(netImpact, data.company.currency)}{' '}
                              {isHindi ? 'वृद्धि' : 'Increase'}
                            </span>
                          </span>
                        ) : hasNegativeImpact ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-rose-500/15 border border-rose-500/45 text-rose-600 dark:text-rose-300 tabular-nums">
                            <TrendingDown className="w-3.5 h-3.5" />
                            <span>
                              -{formatCurrency(Math.abs(netImpact), data.company.currency)}{' '}
                              {isHindi ? 'कमी' : 'Decrease'}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)] tabular-nums">
                            <Minus className="w-3.5 h-3.5" />
                            <span>
                              {formatCurrency(0, data.company.currency)}{' '}
                              {isHindi ? 'गैर-वित्तीय संपादन' : 'Non-Financial Edit'}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Side-by-Side Field Diff Cards */}
                    {editInspection.changedFields.length === 0 && changedLineItems.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] text-center text-[var(--text-muted)]">
                        {isHindi ? 'मुख्य फ़ील्ड्स में कोई अंतर नहीं मिला (केवल मेटाडेटा सहेजा गया)।' : 'No field-level changes detected between previous and updated snapshots.'}
                      </div>
                    ) : (
                      <>
                        {editInspection.changedFields.length > 0 && (
                          <div className="space-y-2.5">
                            {editInspection.changedFields.map((diff) => (
                              <div
                                key={diff.field}
                                className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-xl p-3 space-y-2"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-xs text-[var(--text-primary)] flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                                    <span>{diff.label}</span>
                                  </span>
                                  <span className="font-mono text-[10px] text-[var(--text-muted)] bg-[var(--bg-surface)] px-1.5 py-0.5 rounded border border-[var(--border-primary)]">
                                    {diff.field}
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2 items-stretch">
                                  <div className="bg-rose-500/10 border border-rose-500/35 rounded-xl p-2.5 space-y-1">
                                    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-rose-500">
                                      {isHindi ? 'पहले / पुराना मान (Before)' : 'Before / Previous'}
                                    </span>
                                    <div className="text-xs font-medium text-rose-600 dark:text-rose-300 line-through break-words leading-relaxed">
                                      {String(diff.oldValue ?? '—')}
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-center">
                                    <div className="w-6 h-6 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-emerald-500 shadow-sm">
                                      <ArrowRight className="w-3.5 h-3.5 rotate-90 sm:rotate-0" />
                                    </div>
                                  </div>

                                  <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-2.5 space-y-1">
                                    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-emerald-500">
                                      {isHindi ? 'बाद / नया मान (After)' : 'After / Updated'}
                                    </span>
                                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 break-words leading-relaxed">
                                      {String(diff.newValue ?? '—')}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Line-Item Diff Table (for Bills/Invoices & Society Bills) */}
                        {editInspection.lineItemDiffs.length > 0 && changedLineItems.length > 0 && (
                          <div className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-xl overflow-hidden">
                            <div className="px-3 py-2 border-b border-[var(--border-primary)] flex items-center justify-between bg-[var(--bg-surface)]/60">
                              <span className="font-extrabold text-[11px] uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-1.5">
                                <Package className="w-3.5 h-3.5 text-indigo-500" />
                                <span>{isHindi ? 'लाइन-आइटम परिवर्तन तालिका' : 'Line-Item Comparison'}</span>
                              </span>
                              <span className="text-[10px] font-mono text-[var(--text-muted)]">
                                {changedLineItems.length} / {editInspection.lineItemDiffs.length} {isHindi ? 'परिवर्तित' : 'changed'}
                              </span>
                            </div>

                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse text-[11px]">
                                <thead>
                                  <tr className="border-b border-[var(--border-primary)] text-[10px] uppercase text-[var(--text-muted)] bg-[var(--bg-surface)]/40">
                                    <th className="py-2 px-2.5 font-bold">Status</th>
                                    <th className="py-2 px-2.5 font-bold">Item</th>
                                    <th className="py-2 px-2.5 font-bold text-right">Qty</th>
                                    <th className="py-2 px-2.5 font-bold text-right">Rate</th>
                                    <th className="py-2 px-2.5 font-bold text-right">Tax %</th>
                                    <th className="py-2 px-2.5 font-bold text-right">Total</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border-primary)]">
                                  {editInspection.lineItemDiffs.map((row) => {
                                    const rowBg =
                                      row.status === 'ADDED'
                                        ? 'bg-emerald-500/10'
                                        : row.status === 'REMOVED'
                                          ? 'bg-rose-500/10'
                                          : row.status === 'MODIFIED'
                                            ? 'bg-amber-500/10'
                                            : 'opacity-70';
                                    const modLabel =
                                      row.qtyChanged && row.rateChanged
                                        ? 'QTY/RATE CHANGED'
                                        : row.qtyChanged
                                          ? 'QTY CHANGED'
                                          : row.rateChanged
                                            ? 'RATE CHANGED'
                                            : 'MODIFIED';
                                    return (
                                      <tr key={row.key} className={rowBg}>
                                        <td className="py-2 px-2.5 whitespace-nowrap">
                                          {row.status === 'ADDED' && (
                                            <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40">
                                              ADDED
                                            </span>
                                          )}
                                          {row.status === 'REMOVED' && (
                                            <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/40">
                                              REMOVED
                                            </span>
                                          )}
                                          {row.status === 'MODIFIED' && (
                                            <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/40">
                                              {modLabel}
                                            </span>
                                          )}
                                          {row.status === 'UNCHANGED' && (
                                            <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-primary)]">
                                              UNCHANGED
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2 px-2.5 font-semibold text-[var(--text-primary)]">
                                          <span className={row.status === 'REMOVED' ? 'line-through text-rose-500' : ''}>
                                            {row.itemName}
                                          </span>
                                          {row.hsnSacCode && (
                                            <span className="block text-[9px] font-mono text-[var(--text-muted)]">
                                              HSN: {row.hsnSacCode}
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                          {row.status === 'ADDED' && (
                                            <span className="font-bold text-emerald-500">+{row.newQty} {row.unit || ''}</span>
                                          )}
                                          {row.status === 'REMOVED' && (
                                            <span className="line-through text-rose-500">{row.oldQty} {row.unit || ''}</span>
                                          )}
                                          {row.status === 'MODIFIED' && (
                                            row.qtyChanged ? (
                                              <span>
                                                <span className="line-through text-rose-500 mr-1">{row.oldQty}</span>
                                                <span className="text-emerald-500 font-bold">→ {row.newQty}</span>
                                              </span>
                                            ) : (
                                              <span>{row.newQty} {row.unit || ''}</span>
                                            )
                                          )}
                                          {row.status === 'UNCHANGED' && (
                                            <span>{row.newQty} {row.unit || ''}</span>
                                          )}
                                        </td>
                                        <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                          {row.status === 'ADDED' && (
                                            <span className="font-bold text-emerald-500">{formatCurrency(row.newRate || 0, data.company.currency)}</span>
                                          )}
                                          {row.status === 'REMOVED' && (
                                            <span className="line-through text-rose-500">{formatCurrency(row.oldRate || 0, data.company.currency)}</span>
                                          )}
                                          {row.status === 'MODIFIED' && (
                                            row.rateChanged ? (
                                              <span>
                                                <span className="line-through text-rose-500 mr-1">{formatCurrency(row.oldRate || 0, data.company.currency)}</span>
                                                <span className="text-emerald-500 font-bold">→ {formatCurrency(row.newRate || 0, data.company.currency)}</span>
                                              </span>
                                            ) : (
                                              <span>{formatCurrency(row.newRate || 0, data.company.currency)}</span>
                                            )
                                          )}
                                          {row.status === 'UNCHANGED' && (
                                            <span>{formatCurrency(row.newRate || 0, data.company.currency)}</span>
                                          )}
                                        </td>
                                        <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                          {row.status === 'REMOVED' ? `${row.oldTaxRate ?? 0}%` : `${row.newTaxRate ?? 0}%`}
                                        </td>
                                        <td className="py-2 px-2.5 text-right font-mono tabular-nums whitespace-nowrap font-bold">
                                          {row.status === 'ADDED' && (
                                            <span className="text-emerald-500">{formatCurrency(row.newTotal || 0, data.company.currency)}</span>
                                          )}
                                          {row.status === 'REMOVED' && (
                                            <span className="line-through text-rose-500">{formatCurrency(row.oldTotal || 0, data.company.currency)}</span>
                                          )}
                                          {row.status === 'MODIFIED' && (
                                            Math.abs((row.oldTotal || 0) - (row.newTotal || 0)) > 0.005 ? (
                                              <span>
                                                <span className="line-through text-rose-500 font-normal mr-1">{formatCurrency(row.oldTotal || 0, data.company.currency)}</span>
                                                <span className="text-emerald-500">→ {formatCurrency(row.newTotal || 0, data.company.currency)}</span>
                                              </span>
                                            ) : (
                                              <span>{formatCurrency(row.newTotal || 0, data.company.currency)}</span>
                                            )
                                          )}
                                          {row.status === 'UNCHANGED' && (
                                            <span>{formatCurrency(row.newTotal || 0, data.company.currency)}</span>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    {/* Collapsible Toggle: Show All Unchanged Fields (collapsed by default) */}
                    {editInspection.unchangedFields.length > 0 && (
                      <div className="border border-[var(--border-primary)] rounded-xl overflow-hidden bg-[var(--bg-elevated)]/60">
                        <button
                          type="button"
                          onClick={() => setShowUnchangedFields(v => !v)}
                          className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] transition cursor-pointer"
                        >
                          <span>
                            {showUnchangedFields
                              ? (isHindi ? `अपरिवर्तित फ़ील्ड्स छिपाएं (${editInspection.unchangedFields.length})` : `Hide Unchanged Fields (${editInspection.unchangedFields.length})`)
                              : (isHindi ? `सभी अपरिवर्तित फ़ील्ड्स देखें (${editInspection.unchangedFields.length})` : `Show All Unchanged Fields (${editInspection.unchangedFields.length})`)}
                          </span>
                          {showUnchangedFields ? (
                            <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                          )}
                        </button>

                        {showUnchangedFields && (
                          <div className="p-3 pt-2 border-t border-[var(--border-primary)] grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {editInspection.unchangedFields.map((uf) => (
                              <div
                                key={uf.field}
                                className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-lg px-2.5 py-2 flex items-center justify-between gap-2"
                              >
                                <span className="text-[11px] font-semibold text-[var(--text-muted)] truncate">
                                  {uf.label}
                                </span>
                                <span className="text-[11px] font-mono font-bold text-[var(--text-primary)] truncate max-w-[55%] text-right">
                                  {String(uf.value ?? '—')}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Soft-Delete Snapshot Summary & Restore Option (for Deleted Events) */}
                {hasDeletedSnapshot && (
                  <div className="space-y-2.5 pt-2 border-t border-[var(--border-primary)]">
                    <div className={`rounded-xl border p-3.5 space-y-2.5 ${alreadyRestored ? 'bg-emerald-500/10 border-emerald-500/35' : 'bg-rose-500/10 border-rose-500/35'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {alreadyRestored ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                          )}
                          <span className="font-extrabold text-xs text-[var(--text-primary)]">
                            {alreadyRestored
                              ? (isHindi ? 'यह डिलीट की गई प्रविष्टि सक्रिय बहियों में पुनर्स्थापित हो चुकी है' : 'Deleted Entry Restored to Active Books')
                              : (isHindi ? 'सॉफ्ट-डिलीट स्नैपशॉट सुरक्षित (पुनर्स्थापना के लिए उपलब्ध)' : 'Deleted Entry Snapshot Preserved (Soft-Delete Recovery)')}
                          </span>
                        </div>
                        {deletedEntityType && (
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded hv-pill-slate border">
                            {deletedEntityType.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-[var(--bg-surface)]/80 p-2.5 rounded-lg border border-[var(--border-primary)]">
                        <div>
                          <span className="block text-[9px] uppercase font-bold text-[var(--text-muted)]">Document / Ref #</span>
                          <span className="font-mono font-bold text-[var(--text-primary)] break-all">{deletedDocNumber}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] uppercase font-bold text-[var(--text-muted)]">Date</span>
                          <span className="font-mono font-semibold text-[var(--text-primary)]">{deletedSummary?.dateVal || '—'}</span>
                        </div>
                        <div className="truncate">
                          <span className="block text-[9px] uppercase font-bold text-[var(--text-muted)]">Party / Particulars</span>
                          <span className="font-semibold text-[var(--text-primary)]">{deletedPartyOrNarration}</span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[9px] uppercase font-bold text-[var(--text-muted)]">Amount / Value</span>
                          <span className="font-mono font-extrabold text-[var(--text-primary)] tabular-nums">
                            {formatCurrency(deletedAmount, data.company.currency)}
                          </span>
                        </div>
                      </div>

                      {alreadyRestored && selectedLog.restoredAt && (
                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {isHindi
                              ? `पुनर्स्थापित: ${selectedLog.restoredAt}${selectedLog.restoredBy ? ` (${selectedLog.restoredBy} द्वारा)` : ''}`
                              : `Restored on ${selectedLog.restoredAt}${selectedLog.restoredBy ? ` by ${selectedLog.restoredBy}` : ''}`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-primary)]">
                <div>
                  {hasDeletedSnapshot && !alreadyRestored && onRestoreDeletedEntry && !perms.isReadOnly && (
                    <button
                      type="button"
                      onClick={() => setConfirmRestoreLog(selectedLog)}
                      className="px-4 py-2 rounded-xl text-xs font-extrabold text-white hv-keep-white bg-emerald-600 hover:bg-emerald-500 transition shadow-md shadow-emerald-600/30 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Undo2 className="w-4 h-4" />
                      <span>{isHindi ? 'डिलीट प्रविष्टि पुनर्स्थापित करें (Restore Deleted Entry)' : 'Restore Deleted Entry'}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`[AUDIT LOG] ${selectedLog.action} by ${selectedLog.user} at ${selectedLog.timestamp}: ${selectedLog.details}`);
                      setCopiedLogId(selectedLog.id);
                      setTimeout(() => setCopiedLogId(null), 2500);
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] transition flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedLogId === selectedLog.id ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        <span className="text-emerald-500">{isHindi ? 'कॉपी हो गया ✓' : 'Copied ✓'}</span>
                      </>
                    ) : (
                      <span>{isHindi ? 'विवरण कॉपी करें' : 'Copy Details'}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowUnchangedFields(false);
                      setSelectedLogId(null);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white hv-keep-white bg-indigo-600 hover:bg-indigo-500 transition cursor-pointer"
                  >
                    {isHindi ? 'बंद करें' : 'Close'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <ConfirmActionModal
        isOpen={Boolean(confirmRestoreLog)}
        variant="success"
        isHindi={isHindi}
        title={isHindi ? 'डिलीट की गई प्रविष्टि पुनर्स्थापित करें?' : 'Restore Deleted Entry?'}
        message={
          confirmRestoreLog
            ? (() => {
                const s = getDeletedSnapshotSummary(confirmRestoreLog);
                return isHindi
                  ? `क्या आप वाकई "${s.docNumber}" (${s.partyOrNarration}) और इसके संबंधित डेटा/स्टॉक प्रभाव को सक्रिय बहियों में वापस पुनर्स्थापित करना चाहते हैं?`
                  : `Are you sure you want to restore "${s.docNumber}" (${s.partyOrNarration}) and its associated stock/ledger impact back into active books?`;
              })()
            : ''
        }
        confirmLabel={isHindi ? 'हाँ, पुनर्स्थापित करें' : 'Yes, Restore Entry'}
        cancelLabel={isHindi ? 'रद्द करें' : 'Cancel'}
        onCancel={() => setConfirmRestoreLog(null)}
        onConfirm={() => {
          if (confirmRestoreLog && onRestoreDeletedEntry) {
            onRestoreDeletedEntry(confirmRestoreLog);
          }
          setConfirmRestoreLog(null);
        }}
      />
    </div>
  );
};
