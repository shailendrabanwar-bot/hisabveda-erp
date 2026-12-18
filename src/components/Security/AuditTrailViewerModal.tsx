import React, { useState, useMemo } from 'react';
import {
  History,
  GitCompare,
  ShieldCheck,
  RotateCcw,
  Trash2,
  Archive,
  Laptop,
  Smartphone,
  Calendar,
  User,
  Search,
  Filter,
  Eye,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  X,
  FileText,
  ShoppingBag,
  Receipt,
  Undo2,
  Clock,
  Layers,
  Sparkles,
  ExternalLink,
  ChevronRight
} from 'lucide-react';
import { 
  AppData, 
  AuditEntityType, 
  AuditVersionRecord, 
  DeletedEntryVaultRecord, 
  UserRole 
} from '../../types';
import { formatCurrency } from '../../utils/storage';
import { computeAuditFieldDiffs } from '../../utils/auditTrailEngine';
import { ConfirmActionModal } from '../Common/ConfirmActionModal';

interface AuditTrailViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: AppData;
  isHindi: boolean;
  initialEntityId?: string;
  initialEntityType?: AuditEntityType;
  onRestoreDeletedEntry?: (vaultId: string) => void;
  activeUserRole?: UserRole;
}

export const AuditTrailViewerModal: React.FC<AuditTrailViewerModalProps> = ({
  isOpen,
  onClose,
  data,
  isHindi,
  initialEntityId,
  initialEntityType,
  onRestoreDeletedEntry,
  activeUserRole = 'ADMIN'
}) => {
  const currency = data.company.currency;
  const [activeTab, setActiveTab] = useState<'DIFF_INSPECTOR' | 'RECYCLE_VAULT' | 'CHRONO_LOGS'>('DIFF_INSPECTOR');
  
  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState<'ALL' | AuditEntityType>('ALL');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(initialEntityId || null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [showUnchangedFields, setShowUnchangedFields] = useState(false);
  const [showJsonDump, setShowJsonDump] = useState(false);

  // Restore Confirmation Modal
  const [confirmRestoreVaultId, setConfirmRestoreVaultId] = useState<string | null>(null);

  const allVersions: AuditVersionRecord[] = useMemo(() => {
    return Array.isArray(data.auditVersions) ? data.auditVersions : [];
  }, [data.auditVersions]);

  const allVaultEntries: DeletedEntryVaultRecord[] = useMemo(() => {
    return Array.isArray(data.deletedVault) ? data.deletedVault : [];
  }, [data.deletedVault]);

  // Unique list of versioned entities
  const versionedEntities = useMemo(() => {
    const map = new Map<string, {
      entityId: string;
      entityNumber: string;
      entityType: AuditEntityType;
      partyName?: string;
      amount?: number;
      latestAction: string;
      latestTimestamp: string;
      versionCount: number;
      isDeleted: boolean;
    }>();

    for (const v of allVersions) {
      const existing = map.get(v.entityId);
      const isDel = v.action === 'DELETED';
      const snap = v.snapshotData || {};
      const party = snap.partyName || snap.customerName || snap.supplierName || (snap.type ? `${snap.type} Voucher` : undefined);
      const amt = Number(snap.grandTotal ?? snap.totalAmount ?? snap.subtotal ?? 0);

      if (!existing) {
        map.set(v.entityId, {
          entityId: v.entityId,
          entityNumber: v.entityNumber,
          entityType: v.entityType,
          partyName: party,
          amount: amt,
          latestAction: v.action,
          latestTimestamp: v.timestamp,
          versionCount: 1,
          isDeleted: isDel
        });
      } else {
        existing.versionCount += 1;
        // If this record has a higher version or is later
        if (v.versionNumber > 1) {
          existing.latestAction = v.action;
          existing.latestTimestamp = v.timestamp;
          if (isDel) existing.isDeleted = true;
          if (party) existing.partyName = party;
          if (amt > 0) existing.amount = amt;
        }
      }
    }

    return Array.from(map.values());
  }, [allVersions]);

  // Filtered entities list
  const filteredEntities = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return versionedEntities.filter(e => {
      if (entityTypeFilter !== 'ALL' && e.entityType !== entityTypeFilter) return false;
      if (!q) return true;
      return (
        e.entityNumber.toLowerCase().includes(q) ||
        (e.partyName && e.partyName.toLowerCase().includes(q)) ||
        e.entityType.toLowerCase().includes(q)
      );
    });
  }, [versionedEntities, searchQuery, entityTypeFilter]);

  // Auto-select first entity if none selected and filtered list is non-empty
  const activeEntityId = useMemo(() => {
    if (selectedEntityId && versionedEntities.some(e => e.entityId === selectedEntityId)) {
      return selectedEntityId;
    }
    if (initialEntityId) return initialEntityId;
    return filteredEntities[0]?.entityId || null;
  }, [selectedEntityId, versionedEntities, initialEntityId, filteredEntities]);

  // All versions of currently selected entity, ordered from earliest v1 to latest vN
  const entityVersions = useMemo(() => {
    if (!activeEntityId) return [];
    return allVersions
      .filter(v => v.entityId === activeEntityId)
      .sort((a, b) => a.versionNumber - b.versionNumber);
  }, [allVersions, activeEntityId]);

  // Currently inspected version (default to latest altered/deleted version, or selected)
  const currentInspectedVersion = useMemo(() => {
    if (entityVersions.length === 0) return null;
    if (selectedVersionId) {
      const found = entityVersions.find(v => v.id === selectedVersionId);
      if (found) return found;
    }
    // Default to the highest version
    return entityVersions[entityVersions.length - 1];
  }, [entityVersions, selectedVersionId]);

  // Previous version for diffing
  const previousVersion = useMemo(() => {
    if (!currentInspectedVersion || entityVersions.length <= 1) return null;
    const currentIdx = entityVersions.findIndex(v => v.id === currentInspectedVersion.id);
    if (currentIdx > 0) {
      return entityVersions[currentIdx - 1];
    }
    return null;
  }, [currentInspectedVersion, entityVersions]);

  // Dynamic Diffs between previous and current
  const fieldDiffs = useMemo(() => {
    if (!currentInspectedVersion) return [];
    if (currentInspectedVersion.changedFields && currentInspectedVersion.changedFields.length > 0) {
      return currentInspectedVersion.changedFields;
    }
    if (previousVersion && currentInspectedVersion) {
      return computeAuditFieldDiffs(
        previousVersion.snapshotData,
        currentInspectedVersion.snapshotData,
        currentInspectedVersion.entityType
      );
    }
    return [];
  }, [currentInspectedVersion, previousVersion]);

  // Check if current entity is soft-deleted and has a matching vault entry
  const matchingVaultEntry = useMemo(() => {
    if (!activeEntityId) return null;
    return allVaultEntries.find(v => v.entityId === activeEntityId) || null;
  }, [allVaultEntries, activeEntityId]);

  if (!isOpen) return null;

  const getEntityIcon = (type: AuditEntityType) => {
    switch (type) {
      case 'SALES_INVOICE':
        return <FileText className="w-4 h-4 text-indigo-500" />;
      case 'PURCHASE_BILL':
        return <ShoppingBag className="w-4 h-4 text-amber-500" />;
      case 'VOUCHER':
        return <Receipt className="w-4 h-4 text-emerald-500" />;
    }
  };

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'CREATED':
        return <span className="hv-pill-emerald border px-2 py-0.5 rounded-full text-[10px] font-bold">CREATED</span>;
      case 'ALTERED':
        return <span className="hv-pill-amber border px-2 py-0.5 rounded-full text-[10px] font-bold">ALTERED</span>;
      case 'DELETED':
        return <span className="hv-pill-rose border px-2 py-0.5 rounded-full text-[10px] font-bold">DELETED</span>;
      case 'RESTORED':
        return <span className="hv-pill-indigo border px-2 py-0.5 rounded-full text-[10px] font-bold">RESTORED</span>;
      default:
        return <span className="hv-pill-slate border px-2 py-0.5 rounded-full text-[10px] font-bold">{action}</span>;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="hv-surface border border-[var(--border-primary)] rounded-3xl w-full max-w-6xl max-h-[92vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Top Header Bar */}
        <div className="p-4 sm:p-5 border-b border-[var(--border-primary)] hv-elevated flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center shadow-inner shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-[var(--text-primary)] tracking-tight">
                  {isHindi ? 'ऑडिट ट्रेल व वर्ज़न डिफ इंस्पेक्टर' : 'Audit Trail & Version Diff Inspector'}
                </h2>
                <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded-full font-mono">
                  MCA 2023 Compliant
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isHindi 
                  ? 'अपरिवर्तनीय वर्ज़न इतिहास, साइड-बाय-साइड अंतर तुलना एवं रीसायकल वॉल्ट' 
                  : 'Immutable version history, side-by-side difference comparison & soft-delete recycle vault'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            {/* Tab Switcher Pills */}
            <div className="flex items-center bg-[var(--bg-surface)] p-1 rounded-xl border border-[var(--border-subtle)] text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveTab('DIFF_INSPECTOR')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'DIFF_INSPECTOR'
                    ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span>{isHindi ? 'वर्ज़न डिफ' : 'Version Diffs'}</span>
                {allVersions.length > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeTab === 'DIFF_INSPECTOR' ? 'bg-indigo-700 text-white' : 'hv-pill-slate'}`}>
                    {versionedEntities.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('RECYCLE_VAULT')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'RECYCLE_VAULT'
                    ? 'bg-rose-600 text-white hv-keep-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{isHindi ? 'रीसायकल वॉल्ट' : 'Recycle Vault'}</span>
                {allVaultEntries.length > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${activeTab === 'RECYCLE_VAULT' ? 'bg-rose-700 text-white' : 'hv-pill-rose'}`}>
                    {allVaultEntries.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('CHRONO_LOGS')}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'CHRONO_LOGS'
                    ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>{isHindi ? 'ऑडिट लॉग्स' : 'Audit Logs'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] rounded-xl transition cursor-pointer"
              title={isHindi ? 'बंद करें' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Main Content Area */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {/* TAB 1: SIDE-BY-SIDE VERSION DIFF INSPECTOR */}
          {activeTab === 'DIFF_INSPECTOR' && (
            <div className="flex flex-col lg:flex-row h-full divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-primary)]">
              {/* Left Column: Revision Timeline & Entity Picker */}
              <div className="w-full lg:w-5/12 p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto max-h-[75vh]">
                {/* Search & Entity Filter */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-2.5 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={isHindi ? 'इनवॉइस, बिल, या वाउचर नंबर खोजें...' : 'Search invoice, bill, or voucher...'}
                      className="w-full hv-input text-xs pl-9 pr-3 py-2 rounded-xl border border-[var(--border-subtle)] focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  {/* Entity Type Badges */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                    {(['ALL', 'SALES_INVOICE', 'PURCHASE_BILL', 'VOUCHER'] as const).map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setEntityTypeFilter(t)}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg transition whitespace-nowrap cursor-pointer ${
                          entityTypeFilter === t
                            ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                            : 'hv-pill-slate border'
                        }`}
                      >
                        {t === 'ALL' ? (isHindi ? 'सभी' : 'All') : t.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* List of Versioned Transactions */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                    {isHindi ? 'संशोधित / दर्ज प्रविष्टियाँ' : 'Transactions with Audit History'} ({filteredEntities.length})
                  </span>
                  
                  {filteredEntities.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[var(--text-muted)] hv-elevated rounded-xl border border-dashed border-[var(--border-subtle)]">
                      {isHindi ? 'कोई ऑडिट वर्ज़न रिकॉर्ड नहीं मिला।' : 'No transaction revision records found.'}
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {filteredEntities.map(e => {
                        const isSelected = e.entityId === activeEntityId;
                        return (
                          <div
                            key={e.entityId}
                            onClick={() => {
                              setSelectedEntityId(e.entityId);
                              setSelectedVersionId(null);
                            }}
                            className={`p-2.5 rounded-xl border text-xs transition cursor-pointer flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-indigo-600/10 border-indigo-500/60 shadow-sm'
                                : 'hv-surface border-[var(--border-subtle)] hover:bg-[var(--hover-surface)]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="p-1.5 rounded-lg hv-elevated border border-[var(--border-subtle)] shrink-0">
                                {getEntityIcon(e.entityType)}
                              </div>
                              <div className="truncate">
                                <div className="font-extrabold text-[var(--text-primary)] font-mono flex items-center gap-1.5">
                                  <span>{e.entityNumber}</span>
                                  {e.versionCount > 1 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded hv-pill-amber border">
                                      v{e.versionCount}
                                    </span>
                                  )}
                                  {e.isDeleted && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded hv-pill-rose border">
                                      DELETED
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[var(--text-secondary)] truncate">
                                  {e.partyName || '—'}
                                </div>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <div className="font-mono font-bold text-[var(--text-primary)]">
                                {formatCurrency(e.amount || 0, currency)}
                              </div>
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {e.versionCount} {e.versionCount === 1 ? 'version' : 'versions'}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Vertical Revision Timeline */}
                <div className="space-y-2 pt-2 border-t border-[var(--border-primary)] flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-indigo-500" />
                      <span>{isHindi ? 'रिवीज़न टाइमलाइन' : 'Revision Timeline'}</span>
                    </span>
                    {entityVersions.length > 0 && (
                      <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                        {entityVersions.length} {isHindi ? 'वर्ज़न दर्ज' : 'logged revisions'}
                      </span>
                    )}
                  </div>

                  {entityVersions.length === 0 ? (
                    <div className="p-4 text-center text-xs text-[var(--text-muted)]">
                      {isHindi ? 'टाइमलाइन देखने के लिए ऊपर किसी प्रविष्टि को चुनें' : 'Select a transaction above to view revision timeline'}
                    </div>
                  ) : (
                    <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-[var(--border-subtle)]">
                      {entityVersions.map((v) => {
                        const isCurrent = currentInspectedVersion?.id === v.id;
                        return (
                          <div
                            key={v.id}
                            onClick={() => setSelectedVersionId(v.id)}
                            className={`relative p-3 rounded-2xl border transition cursor-pointer group ${
                              isCurrent
                                ? 'bg-indigo-600/15 border-indigo-500/80 shadow-md ring-1 ring-indigo-500/30'
                                : 'hv-surface border-[var(--border-subtle)] hover:border-indigo-400'
                            }`}
                          >
                            {/* Timeline Node Bullet */}
                            <div className={`absolute -left-[27px] top-4 w-4 h-4 rounded-full border-2 flex items-center justify-center transition ${
                              isCurrent
                                ? 'bg-indigo-600 border-white ring-2 ring-indigo-500/50'
                                : v.action === 'DELETED'
                                ? 'bg-rose-500 border-white'
                                : v.action === 'ALTERED'
                                ? 'bg-amber-500 border-white'
                                : 'bg-emerald-500 border-white'
                            }`}>
                              <span className="w-1.5 h-1.5 rounded-full bg-white" />
                            </div>

                            <div className="flex items-center justify-between gap-1.5 mb-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-black text-xs text-[var(--text-primary)]">
                                  Version {v.versionNumber}
                                </span>
                                {getActionBadge(v.action)}
                              </div>
                              <span className="text-[10px] text-[var(--text-muted)] font-mono">
                                {v.timestamp}
                              </span>
                            </div>

                            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mt-1">
                              <div className="flex items-center gap-1 truncate">
                                <User className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                                <span className="font-semibold text-[var(--text-primary)] truncate">{v.userName}</span>
                                {v.userRole && (
                                  <span className="text-[9px] hv-pill-slate px-1 rounded font-mono">
                                    {v.userRole}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)] shrink-0">
                                {v.device === 'Mobile' ? (
                                  <Smartphone className="w-3 h-3" />
                                ) : (
                                  <Laptop className="w-3 h-3" />
                                )}
                                <span>{v.device || 'Desktop'}</span>
                              </div>
                            </div>

                            {v.remarks && (
                              <div className="text-[11px] text-[var(--text-muted)] italic mt-1.5 border-t border-[var(--border-subtle)] pt-1">
                                &ldquo;{v.remarks}&rdquo;
                              </div>
                            )}

                            {v.changedFields && v.changedFields.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {v.changedFields.map(f => (
                                  <span key={f.field} className="text-[9px] hv-pill-amber border px-1.5 py-0.2 rounded font-medium">
                                    {f.label} modified
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Modern Before vs. After Diff Cards */}
              <div className="w-full lg:w-7/12 p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto max-h-[75vh]">
                {!currentInspectedVersion ? (
                  <div className="p-12 text-center text-xs text-[var(--text-muted)] flex flex-col items-center justify-center gap-2">
                    <GitCompare className="w-10 h-10 text-[var(--text-muted)] opacity-40" />
                    <p className="font-bold text-sm text-[var(--text-secondary)]">
                      {isHindi ? 'कोई वर्ज़न चयनित नहीं है' : 'No Version Selected'}
                    </p>
                    <p className="max-w-xs">
                      {isHindi ? 'अंतर तुलना देखने के लिए बाएँ पैनल से कोई वर्ज़न चुनें।' : 'Select a version from the timeline on the left to inspect side-by-side modifications.'}
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Diff Header Banner */}
                    <div className="hv-elevated p-3.5 rounded-2xl border border-[var(--border-primary)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black text-sm text-indigo-500">
                            {currentInspectedVersion.entityNumber}
                          </span>
                          <span className="text-xs text-[var(--text-muted)]">•</span>
                          <span className="text-xs font-bold text-[var(--text-primary)]">
                            Version {currentInspectedVersion.versionNumber} ({currentInspectedVersion.action})
                          </span>
                          {previousVersion && (
                            <span className="text-xs text-[var(--text-muted)]">
                              (Compared against v{previousVersion.versionNumber})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          Logged at {currentInspectedVersion.timestamp} by {currentInspectedVersion.userName} ({currentInspectedVersion.device || 'Desktop'})
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowJsonDump(!showJsonDump)}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold hv-pill-indigo border cursor-pointer"
                        >
                          {showJsonDump ? 'Hide Raw JSON' : 'Inspect Raw JSON'}
                        </button>
                      </div>
                    </div>

                    {/* Soft-Delete Warning Banner & Restore Button if DELETED */}
                    {currentInspectedVersion.action === 'DELETED' && (
                      <div className="bg-rose-500/10 border border-rose-500/30 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-fadeIn">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-500 shrink-0">
                            <AlertTriangle className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="font-extrabold text-sm text-[var(--text-primary)]">
                              {isHindi ? 'यह प्रविष्टि सॉफ्ट-डिलीट की गई है' : 'Entry Soft-Deleted from Active Books'}
                            </div>
                            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                              {isHindi
                                ? 'यह रिकॉर्ड रीसायकल वॉल्ट में सुरक्षित है। आप इसे किसी भी समय सक्रिय बहियों में वापस पुनर्स्थापित (Restore) कर सकते हैं।'
                                : 'Snapshot preserved in Recycle Vault. Admins can restore this entry back into active books with full double-entry balance alignment.'}
                            </p>
                          </div>
                        </div>

                        {matchingVaultEntry && onRestoreDeletedEntry && (
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreVaultId(matchingVaultEntry.id)}
                            className="w-full sm:w-auto px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white hv-keep-white font-extrabold text-xs rounded-xl shadow-md transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                          >
                            <Undo2 className="w-4 h-4 stroke-[2.5]" />
                            <span>{isHindi ? 'वापस लाएँ (Restore Entry)' : 'Restore Deleted Entry'}</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Side-by-Side Diff Cards */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-2">
                          <Layers className="w-4 h-4 text-indigo-500" />
                          <span>{isHindi ? 'परिवर्तित फ़ील्ड तुलना' : 'Modified Fields Diff Analysis'}</span>
                        </span>
                        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                          <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded bg-rose-500/30 border border-rose-500/60 inline-block" />
                            <span>Previous (v{previousVersion?.versionNumber || 1})</span>
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="w-2.5 h-2.5 rounded bg-emerald-500/30 border border-emerald-500/60 inline-block" />
                            <span>Updated (v{currentInspectedVersion.versionNumber})</span>
                          </span>
                        </div>
                      </div>

                      {fieldDiffs.length === 0 ? (
                        <div className="p-8 text-center text-xs text-[var(--text-muted)] hv-elevated rounded-2xl border border-[var(--border-subtle)] space-y-1">
                          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto opacity-75 mb-1" />
                          <p className="font-extrabold text-sm text-[var(--text-primary)]">
                            {currentInspectedVersion.versionNumber === 1 
                              ? (isHindi ? 'आरंभिक निर्माण वर्ज़न (v1)' : 'Initial Creation Version (v1)')
                              : (isHindi ? 'कोई फ़ील्ड अंतर नहीं' : 'No Field Discrepancies')}
                          </p>
                          <p>
                            {currentInspectedVersion.versionNumber === 1
                              ? (isHindi ? 'यह इस प्रविष्टि का पहला रिकॉर्ड है। इसके बाद होने वाले सभी संपादन यहाँ स्वतः तुलना में दिखेंगे।' : 'This is the initial baseline record. Any future edits will highlight side-by-side field diffs.')
                              : (isHindi ? 'इस वर्ज़न में मुख्य फ़ील्ड्स में कोई बदलाव दर्ज नहीं हुआ।' : 'No structural field modifications detected between these versions.')}
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-2.5">
                          {fieldDiffs.map(diff => (
                            <div 
                              key={diff.field}
                              className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3 shadow-sm space-y-2 hover:border-indigo-400/50 transition"
                            >
                              <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                                  <span>{diff.label}</span>
                                </span>
                                <span className="font-mono text-[10px] text-[var(--text-muted)]">
                                  {diff.field}
                                </span>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                {/* Previous Value (Rose) */}
                                <div className="bg-rose-500/10 border border-rose-500/25 rounded-xl p-2.5 space-y-1">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500 block">
                                    Previous Value (v{previousVersion?.versionNumber || 1})
                                  </span>
                                  <div className="font-medium text-[var(--text-primary)] break-words line-through opacity-85">
                                    {String(diff.oldValue || '—')}
                                  </div>
                                </div>

                                {/* Updated Value (Emerald) */}
                                <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-2.5 space-y-1">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500 block">
                                    Updated Value (v{currentInspectedVersion.versionNumber})
                                  </span>
                                  <div className="font-bold text-[var(--text-primary)] break-words">
                                    {String(diff.newValue || '—')}
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Collapsible Raw JSON Dump */}
                    {showJsonDump && (
                      <div className="hv-elevated border border-[var(--border-primary)] rounded-2xl p-3.5 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                          <span>Raw Snapshot Payload (v{currentInspectedVersion.versionNumber})</span>
                          <span className="font-mono text-[10px] text-[var(--text-muted)]">{currentInspectedVersion.id}</span>
                        </div>
                        <pre className="text-[11px] font-mono bg-slate-950 p-3 rounded-xl text-emerald-400 overflow-x-auto max-h-56">
                          {JSON.stringify(currentInspectedVersion.snapshotData, null, 2)}
                        </pre>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: RECYCLE VAULT (DELETED ENTRIES) */}
          {activeTab === 'RECYCLE_VAULT' && (
            <div className="p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                    <Archive className="w-5 h-5 text-rose-500" />
                    <span>{isHindi ? 'सॉफ्ट-डिलीट रीसायकल वॉल्ट' : 'Protected Soft-Delete Recycle Vault'}</span>
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {isHindi
                      ? 'डिलीट किए गए सभी इनवॉइस, बिल एवं वाउचर्स का स्थायी ऑडिट स्नैपशॉट — क्लाउड सिंक सुरक्षित।'
                      : 'Immutable snapshots of deleted invoices, bills, and accounting vouchers. Protected from permanent loss and fully restorable by Admins.'}
                  </p>
                </div>

                <div className="hv-pill-rose border px-3 py-1.5 rounded-xl text-xs font-mono font-bold">
                  {allVaultEntries.length} {isHindi ? 'डिलीटेड रिकॉर्ड्स सुरक्षित' : 'Protected Deleted Records'}
                </div>
              </div>

              {allVaultEntries.length === 0 ? (
                <div className="hv-elevated border border-[var(--border-primary)] rounded-3xl p-12 text-center space-y-2">
                  <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto opacity-70" />
                  <h4 className="font-extrabold text-base text-[var(--text-primary)]">
                    {isHindi ? 'रीसायकल वॉल्ट बिल्कुल साफ़ है' : 'Recycle Vault is Clean'}
                  </h4>
                  <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
                    {isHindi 
                      ? 'वर्तमान में कोई भी वाउचर या बिल डिलीट नहीं है। भविष्य में डिलीट की जाने वाली सभी प्रविष्टियाँ यहाँ सुरक्षित रहेंगी।'
                      : 'No deleted records currently in the vault. Any future deleted transactions will be soft-deleted and safely preserved here.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto hv-surface border border-[var(--border-primary)] rounded-2xl shadow-sm">
                  <table className="w-full text-left text-xs text-[var(--text-primary)]">
                    <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] text-[var(--text-muted)] uppercase tracking-wider font-extrabold text-[11px]">
                      <tr>
                        <th className="p-3">Type</th>
                        <th className="p-3">Number</th>
                        <th className="p-3">Party / Narration</th>
                        <th className="p-3">Tx Date</th>
                        <th className="p-3 text-right">Amount</th>
                        <th className="p-3">Deleted On</th>
                        <th className="p-3">Deleted By</th>
                        <th className="p-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-primary)]">
                      {allVaultEntries.map(vault => (
                        <tr key={vault.id} className="hover:bg-[var(--hover-surface)] transition">
                          <td className="p-3">
                            <span className="flex items-center gap-1.5 font-bold">
                              {getEntityIcon(vault.entityType)}
                              <span>{vault.entityType.replace('_', ' ')}</span>
                            </span>
                          </td>
                          <td className="p-3 font-mono font-bold text-rose-500">
                            {vault.entityNumber}
                          </td>
                          <td className="p-3 font-semibold text-[var(--text-primary)] max-w-xs truncate">
                            {vault.partyName || '—'}
                          </td>
                          <td className="p-3 text-[var(--text-muted)] font-mono">
                            {vault.date}
                          </td>
                          <td className="p-3 text-right font-mono font-bold text-[var(--text-primary)] tabular-nums">
                            {formatCurrency(vault.amount, currency)}
                          </td>
                          <td className="p-3 text-[var(--text-muted)] font-mono">
                            {vault.deletedAt}
                          </td>
                          <td className="p-3 text-[var(--text-secondary)]">
                            <span className="font-semibold">{vault.deletedBy}</span>
                            <span className="text-[10px] text-[var(--text-muted)] ml-1">({vault.device || 'Desktop'})</span>
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            {onRestoreDeletedEntry && (
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreVaultId(vault.id)}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold rounded-lg shadow-sm transition cursor-pointer inline-flex items-center gap-1"
                              >
                                <Undo2 className="w-3.5 h-3.5" />
                                <span>{isHindi ? 'पुनर्स्थापित करें' : 'Restore'}</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CHRONOLOGICAL AUDIT LOGS */}
          {activeTab === 'CHRONO_LOGS' && (
            <div className="p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                    <History className="w-5 h-5 text-indigo-500" />
                    <span>{isHindi ? 'ऑडिट ट्रेल लॉग स्ट्रीम' : 'Chronological Audit Trail Stream'}</span>
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {isHindi ? 'सिस्टम में हुई सभी कार्रवाइयों का कालानुक्रमिक रिकॉर्ड।' : 'System-wide chronological audit events complying with statutory MCA guidelines.'}
                  </p>
                </div>

                <div className="text-xs font-mono font-bold text-[var(--text-muted)]">
                  {(data.auditLogs || []).length} Events Logged
                </div>
              </div>

              <div className="space-y-2">
                {(data.auditLogs || []).slice(0, 100).map(log => (
                  <div 
                    key={log.id}
                    className="p-3 rounded-xl border border-[var(--border-subtle)] hv-surface hover:bg-[var(--hover-surface)] transition text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[var(--text-primary)]">{log.action}</span>
                        <span className="text-[10px] text-[var(--text-muted)] font-mono">{log.timestamp}</span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {log.details}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] shrink-0">
                      <User className="w-3.5 h-3.5 text-indigo-400" />
                      <span className="font-semibold text-[var(--text-primary)]">{log.user}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Bar */}
        <div className="p-3 sm:p-4 border-t border-[var(--border-primary)] hv-elevated flex items-center justify-between text-xs">
          <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>{isHindi ? 'सभी वर्ज़न स्नैपशॉट सुरक्षित एवं अपरिवर्तनीय हैं।' : 'All version snapshots are cryptographically signed & tamper-proof.'}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] font-bold rounded-xl transition cursor-pointer"
          >
            {isHindi ? 'बंद करें' : 'Close'}
          </button>
        </div>
      </div>

      {/* Confirmation Modal for Restoring Deleted Entries */}
      <ConfirmActionModal
        isOpen={Boolean(confirmRestoreVaultId)}
        title={isHindi ? 'ऑडिट ट्रेल पुष्टि: प्रविष्टि पुनर्स्थापित करें' : 'Audit Trail Confirmation: Restore Deleted Entry'}
        message={isHindi 
          ? 'क्या आप वाकई इस सॉफ्ट-डिलीट प्रविष्टि को रीसायकल वॉल्ट से सक्रिय बहियों में वापस लाना चाहते हैं? यह कार्रवाई नए वर्ज़न के साथ ऑडिट ट्रेल में दर्ज होगी।'
          : 'Are you sure you want to restore this soft-deleted transaction back into active books? A new RESTORED revision will be logged in the audit trail.'}
        variant="primary"
        confirmLabel={isHindi ? 'हाँ, पुनर्स्थापित करें' : 'Yes, Restore Entry'}
        isHindi={isHindi}
        onConfirm={() => {
          if (confirmRestoreVaultId && onRestoreDeletedEntry) {
            onRestoreDeletedEntry(confirmRestoreVaultId);
            setConfirmRestoreVaultId(null);
          }
        }}
        onCancel={() => setConfirmRestoreVaultId(null)}
      />
    </div>
  );
};
