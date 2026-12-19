import React, { useState, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  Filter, 
  ArrowRightLeft, 
  ArrowDownLeft, 
  ArrowUpRight, 
  Trash2, 
  FileText, 
  CheckCircle2,
  Printer,
  Edit2,
  RefreshCw,
  Calendar,
  X,
  AlertTriangle,
  History
} from 'lucide-react';
import { AppData, Voucher, VoucherType, UserRole } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { isCashOrBankLedger } from '../../utils/accounting';
import { getRolePermissions, normalizeUserRole, RolePermissions } from '../../utils/rbac';
import { VoucherPrintModal } from './VoucherPrintModal';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';

interface VoucherListProps {
  data: AppData;
  isHindi: boolean;
  onOpenQuickModal: (type: 'journal' | 'payment' | 'receipt' | 'contra', editingVoucher?: Voucher) => void;
  onDeleteVoucher: (id: string) => void;
  onDeleteBatchVouchers?: (ids: string[]) => void;
  onBulkReclassifyVouchers?: (voucherIds: string[], newCounterAccountId: string) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  onViewAuditHistory?: (entityType: 'VOUCHER', entityId: string, entityNumber: string) => void;
  onOpenPartyLedger?: (partyIdOrName: string) => void;
}

export const VoucherList: React.FC<VoucherListProps> = ({
  data,
  isHindi,
  onOpenQuickModal,
  onDeleteVoucher,
  onDeleteBatchVouchers,
  onBulkReclassifyVouchers,
  activeUserRole,
  permissions,
  onViewAuditHistory,
  onOpenPartyLedger
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const currency = data.company.currency;
  const [filterType, setFilterType] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');
  const [printingVoucher, setPrintingVoucher] = useState<Voucher | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Date Range & Period Selection State
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [datePreset, setDatePreset] = useState<string>('ALL');

  // Multi-select and bulk delete state
  const [selectedVoucherIds, setSelectedVoucherIds] = useState<string[]>([]);

  const voucherVersionCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of (data.auditVersions || [])) {
      if (v.entityType === 'VOUCHER') {
        map.set(v.entityId, Math.max(map.get(v.entityId) || 1, v.versionNumber));
      }
    }
    return map;
  }, [data.auditVersions]);
  const [showBulkConfirm, setShowBulkConfirm] = useState<boolean>(false);
  const [showReclassifyModal, setShowReclassifyModal] = useState<boolean>(false);
  const [targetReclassifyAccountId, setTargetReclassifyAccountId] = useState<string>('acc_suspense');

  const handlePresetChange = (preset: string) => {
    setDatePreset(preset);
    const today = new Date();
    const currYear = today.getFullYear();
    const currMonth = today.getMonth();

    if (preset === 'ALL') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'THIS_MONTH') {
      const firstDay = new Date(currYear, currMonth, 1).toISOString().split('T')[0];
      const lastDay = new Date(currYear, currMonth + 1, 0).toISOString().split('T')[0];
      setFromDate(firstDay);
      setToDate(lastDay);
    } else if (preset === 'LAST_MONTH') {
      const firstDay = new Date(currYear, currMonth - 1, 1).toISOString().split('T')[0];
      const lastDay = new Date(currYear, currMonth, 0).toISOString().split('T')[0];
      setFromDate(firstDay);
      setToDate(lastDay);
    } else if (preset === 'THIS_FY') {
      const fyStartYear = currMonth >= 3 ? currYear : currYear - 1;
      const firstDay = `${fyStartYear}-04-01`;
      const lastDay = `${fyStartYear + 1}-03-31`;
      setFromDate(firstDay);
      setToDate(lastDay);
    }
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return data.vouchers.filter((vch) => {
      if (filterType !== 'ALL' && vch.type !== filterType) return false;
      if (fromDate && vch.date < fromDate) return false;
      if (toDate && vch.date > toDate) return false;
      if (!q) return true;
      return (
        vch.voucherNumber.toLowerCase().includes(q) ||
        vch.narration.toLowerCase().includes(q) ||
        (vch.referenceNo && vch.referenceNo.toLowerCase().includes(q)) ||
        (vch.partyName && vch.partyName.toLowerCase().includes(q))
      );
    });
  }, [data.vouchers, filterType, fromDate, toDate, search]);

  const voucherTabCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: data.vouchers.length,
      JOURNAL: 0,
      PAYMENT: 0,
      RECEIPT: 0,
      CONTRA: 0,
    };
    for (const v of data.vouchers) {
      if (counts[v.type] !== undefined) counts[v.type] += 1;
    }
    return counts;
  }, [data.vouchers]);

  const voucherTotals = useMemo(() => {
    let totalAmount = 0;
    let reconciledCount = 0;
    for (const v of filtered) {
      totalAmount += Number(v.totalAmount) || 0;
      if (v.isReconciled) reconciledCount += 1;
    }
    return { totalAmount, reconciledCount, pendingCount: Math.max(0, filtered.length - reconciledCount) };
  }, [filtered]);

  const voucherTabs: ModuleHeaderTab[] = [
    { id: 'ALL', label: isHindi ? 'सभी' : 'All Vouchers', badge: voucherTabCounts.ALL },
    { id: 'JOURNAL', label: 'Journal', badge: voucherTabCounts.JOURNAL },
    { id: 'PAYMENT', label: 'Payment', badge: voucherTabCounts.PAYMENT },
    { id: 'RECEIPT', label: 'Receipt', badge: voucherTabCounts.RECEIPT },
    { id: 'CONTRA', label: 'Contra', badge: voucherTabCounts.CONTRA },
  ];

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (filterType !== 'ALL' ? 1 : 0) +
    (datePreset !== 'ALL' || fromDate || toDate ? 1 : 0);

  const allSelected = filtered.length > 0 && selectedVoucherIds.length === filtered.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedVoucherIds([]);
    } else {
      setSelectedVoucherIds(filtered.map(v => v.id));
    }
  };

  const toggleSelectVoucher = (id: string) => {
    setSelectedVoucherIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleExecuteBulkDelete = () => {
    if (selectedVoucherIds.length === 0) return;

    if (onDeleteBatchVouchers) {
      onDeleteBatchVouchers(selectedVoucherIds);
    } else {
      selectedVoucherIds.forEach(id => {
        onDeleteVoucher(id);
      });
    }

    setSelectedVoucherIds([]);
    setShowBulkConfirm(false);
  };

  const handleExecuteBulkReclassify = () => {
    if (!selectedVoucherIds.length || !targetReclassifyAccountId || !onBulkReclassifyVouchers) return;
    onBulkReclassifyVouchers(selectedVoucherIds, targetReclassifyAccountId);
    setShowReclassifyModal(false);
    setSelectedVoucherIds([]);
  };

  // Keyboard shortcut listener for Delete & Enter keys
  React.useEffect(() => {
    if (!perms.canDeleteRecords) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (selectedVoucherIds.length > 0) {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          setShowBulkConfirm(true);
        } else if (e.key === 'Enter' && !showBulkConfirm) {
          e.preventDefault();
          setShowBulkConfirm(true);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedVoucherIds, showBulkConfirm, perms.canDeleteRecords]);

  return (
    <div className="w-full space-y-3 pb-8">
      {/* Unified Slim Top Header Bar */}
      <ModuleHeaderBar
        title={isHindi ? 'वाउचर प्रबंधन' : 'Vouchers'}
        badge={
          fromDate || toDate
            ? `${fromDate || '…'} → ${toDate || '…'}`
            : `${filtered.length} ${isHindi ? 'प्रविष्टियाँ' : 'Entries'}`
        }
        tabs={voucherTabs}
        activeTab={filterType}
        onTabChange={(id) => {
          setFilterType(id);
          setSelectedVoucherIds([]);
        }}
        isHindi={isHindi}
        activeFilterCount={activeFilterCount}
        primaryActions={
          perms.canCreateEditVouchers ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onOpenQuickModal('journal')}
                className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHindi ? 'जर्नल' : 'Journal'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenQuickModal('payment')}
                className="flex items-center gap-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>{isHindi ? 'पेमेंट' : 'Pay'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenQuickModal('receipt')}
                className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>{isHindi ? 'रसीद' : 'Rcpt'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenQuickModal('contra')}
                className="flex items-center gap-1 bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isHindi ? 'कॉण्ट्रा' : 'Contra'}</span>
              </button>
            </div>
          ) : undefined
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs">
            {/* Search Box */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                {isHindi ? 'खोजें (Search)' : 'Search Vouchers'}
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isHindi ? 'वाउचर सं., नारेशन या पार्टी...' : 'Voucher #, Narration, Party, Ref...'}
                  className="w-full hv-input text-xs rounded-lg pl-8 pr-3 py-2 border border-[var(--border-subtle)] focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Period Preset & Date Range */}
            <div className="space-y-2 border-t border-[var(--border-primary)] pt-2.5">
              <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                <span>{isHindi ? 'अवधि एवं तिथि सीमा' : 'Period & Date Range'}</span>
              </label>
              <select
                value={datePreset}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="w-full hv-input font-semibold px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] outline-none focus:border-indigo-500 cursor-pointer text-xs"
              >
                <option value="ALL">{isHindi ? 'सभी समय (All Period)' : 'All Time'}</option>
                <option value="THIS_MONTH">{isHindi ? 'इस महीने (This Month)' : 'This Month'}</option>
                <option value="LAST_MONTH">{isHindi ? 'पिछले महीने (Last Month)' : 'Last Month'}</option>
                <option value="THIS_FY">{isHindi ? 'चालू वित्तीय वर्ष (Current FY)' : 'Current Financial Year'}</option>
                <option value="CUSTOM">{isHindi ? 'कस्टम सीमा (Custom Range)' : 'Custom Range'}</option>
              </select>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="block text-[10px] font-bold text-[var(--text-muted)] mb-0.5">{isHindi ? 'से (From)' : 'From'}</span>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setDatePreset('CUSTOM');
                    }}
                    className="w-full hv-input px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] font-mono text-xs outline-none cursor-pointer"
                  />
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-[var(--text-muted)] mb-0.5">{isHindi ? 'तक (To)' : 'To'}</span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setDatePreset('CUSTOM');
                    }}
                    className="w-full hv-input px-2 py-1.5 rounded-lg border border-[var(--border-subtle)] font-mono text-xs outline-none cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {activeFilterCount > 0 && (
              <div className="flex justify-end pt-1 border-t border-[var(--border-primary)]">
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFilterType('ALL');
                    setFromDate('');
                    setToDate('');
                    setDatePreset('ALL');
                  }}
                  className="px-3 py-1.5 hv-elevated hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] rounded-lg border border-[var(--border-subtle)] font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'सभी फ़िल्टर हटाएँ' : 'Reset Filters'}</span>
                </button>
              </div>
            )}
          </div>
        }
      />

      {/* Ultra-Slim 1-Row KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल वाउचर' : 'Vouchers Shown'}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">{filtered.length}</div>
          </div>
          <span className="text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 px-1.5 py-0.5 rounded shrink-0">{filterType}</span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल वाउचर राशि' : 'Total Volume'}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-300 truncate">
              {formatCurrency(voucherTotals.totalAmount, currency)}
            </div>
          </div>
          <ArrowRightLeft className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'मिलान पूर्ण' : 'Reconciled'}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 truncate">{voucherTotals.reconciledCount}</div>
          </div>
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'मिलान शेष' : 'Pending Recon'}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 truncate">{voucherTotals.pendingCount}</div>
          </div>
          <Filter className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
        </div>
      </div>

      {/* Active Filter Summary Strip (only when searching or date-filtered) */}
      {(search.trim() || fromDate || toDate) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-1.5 px-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
            {search.trim() && (
              <span className="hv-pill-indigo border px-2 py-0.5 rounded font-semibold">
                {isHindi ? 'खोज:' : 'Search:'} "{search}"
              </span>
            )}
            {(fromDate || toDate) && (
              <span className="hv-pill-slate border px-2 py-0.5 rounded font-mono">
                {fromDate || 'Start'} → {toDate || 'Today'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFromDate('');
              setToDate('');
              setDatePreset('ALL');
            }}
            className="text-rose-500 hover:underline font-bold cursor-pointer"
          >
            {isHindi ? 'फ़िल्टर हटाएँ' : 'Clear'}
          </button>
        </div>
      )}

      {/* Multi-Delete Action Bar */}
      {selectedVoucherIds.length > 0 && (perms.canDeleteRecords || perms.canBulkReclassify) && (
        <div className="flex flex-wrap items-center justify-between gap-2 hv-pill-rose border py-2 px-3 rounded-xl text-xs shadow-sm">
          <div className="flex items-center gap-2 font-bold">
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>
              {isHindi 
                ? `${selectedVoucherIds.length} वाउचर चुने गए` 
                : `${selectedVoucherIds.length} vouchers selected`}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="px-2.5 py-1 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] rounded-lg font-semibold border border-[var(--border-subtle)] transition cursor-pointer"
            >
              {allSelected ? (isHindi ? 'सब अन-सेलेक्ट करें' : 'Deselect All') : (isHindi ? 'सभी चुनें' : 'Select All')}
            </button>
            {onBulkReclassifyVouchers && perms.canBulkReclassify && (
              <button
                type="button"
                onClick={() => setShowReclassifyModal(true)}
                className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold rounded-lg flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>{isHindi ? `लेज़र ट्रांसफर (${selectedVoucherIds.length})` : `Reclassify (${selectedVoucherIds.length})`}</span>
              </button>
            )}
            {perms.canDeleteRecords && (
              <button
                type="button"
                onClick={() => setShowBulkConfirm(true)}
                className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold rounded-lg flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isHindi ? `हटाएँ (${selectedVoucherIds.length})` : `Delete Selected (${selectedVoucherIds.length})`}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Vouchers Table */}
      <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
        <div className="overflow-x-auto">
          <table className="hidden md:table w-full text-left text-sm text-[var(--text-primary)]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs uppercase font-bold tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    className="rounded border-[var(--border-subtle)] text-indigo-500 focus:ring-0 w-4 h-4 cursor-pointer"
                    title={isHindi ? 'सभी चुनें / अन-सेलेक्ट करें' : 'Select All / Deselect All'}
                  />
                </th>
                <th className="p-3">Voucher #</th>
                <th className="p-3">Type</th>
                <th className="p-3">Date</th>
                <th className="p-3">Ref / UTR</th>
                <th className="p-3">Party Name</th>
                <th className="p-3 text-right">Total Amount</th>
                <th className="p-3">Narration / Particulars</th>
                <th className="p-3 text-center">Reconciled</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-[var(--text-muted)]">
                    {isHindi ? 'कोई वाउचर प्रविष्टि नहीं मिली।' : 'No voucher entries found matching filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((vch) => {
                  const isSelected = selectedVoucherIds.includes(vch.id);
                  const hasJournalCashBankViolation =
                    vch.type === 'JOURNAL' &&
                    (vch.entries || []).some(e =>
                      isCashOrBankLedger(data.accounts.find(a => a.id === e.accountId))
                    );
                  return (
                    <tr key={vch.id} className={`transition ${isSelected ? 'hv-pill-indigo' : 'hover:bg-[var(--hover-surface)]'}`}>
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectVoucher(vch.id)}
                          className="rounded border-[var(--border-subtle)] text-indigo-500 focus:ring-0 w-4 h-4 cursor-pointer"
                        />
                      </td>
                      <td className="p-3 font-bold text-indigo-500">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPrintingVoucher(vch);
                            }}
                            className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-300 text-left font-bold"
                            title={isHindi ? 'वाउचर विवरण खोलें' : 'Click to view Voucher details'}
                          >
                            {vch.voucherNumber}
                          </button>
                          {voucherVersionCountMap.get(vch.id) && voucherVersionCountMap.get(vch.id)! > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onViewAuditHistory?.('VOUCHER', vch.id, vch.voucherNumber);
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold hv-pill-amber border hover:border-amber-500 transition cursor-pointer"
                              title="View version revision diff & timeline (MCA 2023 Audit Trail)"
                            >
                              <History className="w-3 h-3 text-amber-500" />
                              <span>v{voucherVersionCountMap.get(vch.id)}</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-col items-start gap-1">
                          <span className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
                            vch.type === 'JOURNAL' ? 'hv-pill-indigo' :
                            vch.type === 'PAYMENT' ? 'hv-pill-rose' :
                            vch.type === 'CONTRA' ? 'hv-pill-amber' :
                            'hv-pill-emerald'
                          }`}>
                            {vch.type}
                          </span>
                          {hasJournalCashBankViolation && (
                            <span
                              title={isHindi ? 'जर्नल वाउचर में कैश/बैंक खाता नियम विरुद्ध है — कृपया संपादित करें' : 'Accounting Rule Warning: Cash/Bank in Journal Voucher'}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hv-pill-amber border text-xs font-bold"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              <span>{isHindi ? 'नियम सुधारें' : 'Rule Fix Needed'}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-[var(--text-secondary)] whitespace-nowrap">{vch.date}</td>
                      <td className="p-3 font-mono text-[var(--text-secondary)] text-xs">{vch.referenceNo || '-'}</td>
                      <td className="p-3 font-semibold text-[var(--text-primary)]">
                        {vch.partyName && onOpenPartyLedger ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const matchedParty = (data.parties || []).find(
                                p => p.name.toLowerCase() === (vch.partyName || '').toLowerCase()
                              );
                              onOpenPartyLedger(matchedParty?.id || vch.partyName!);
                            }}
                            className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 text-left font-semibold"
                            title={isHindi ? 'पार्टी का पूरा लेजर देखें' : 'Click to open Party Ledger'}
                          >
                            {vch.partyName}
                          </button>
                        ) : (
                          vch.partyName || '-'
                        )}
                      </td>
                      <td className="p-3 text-right font-bold text-[var(--text-primary)] font-mono tabular-nums">
                        {formatCurrency(vch.totalAmount, currency)}
                      </td>
                      <td className="p-3 max-w-[220px] truncate text-[var(--text-secondary)] italic">
                        {vch.narration}
                      </td>
                      <td className="p-3 text-center">
                        {vch.isReconciled ? (
                          <span className="text-emerald-500 font-semibold text-xs flex items-center justify-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Reconciled
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)] text-xs">Pending</span>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {perms.canExportData && (
                            <button
                              onClick={() => setPrintingVoucher(vch)}
                              className="p-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] hover:text-indigo-500 border border-[var(--border-primary)] rounded-lg transition"
                              title={isHindi ? 'वाउचर प्रिंट करें' : 'Print Voucher'}
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {perms.canCreateEditVouchers && (
                            <button
                              onClick={() => onOpenQuickModal(vch.type.toLowerCase() as any, vch)}
                              className="p-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] hover:text-amber-500 border border-[var(--border-primary)] rounded-lg transition"
                              title={isHindi ? 'वाउचर संपादित करें' : 'Edit Voucher'}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {perms.canDeleteRecords && (deletingId === vch.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => {
                                  onDeleteVoucher(vch.id);
                                  setDeletingId(null);
                                }}
                                className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow"
                                title={isHindi ? 'पुष्टि करें - वाउचर हटाएँ' : 'Confirm Delete'}
                              >
                                {isHindi ? 'हटाएँ?' : 'Confirm?'}
                              </button>
                              <button
                                onClick={() => setDeletingId(null)}
                                className="px-1.5 py-1 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-primary)] text-[10px] rounded"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setDeletingId(vch.id)}
                              className="p-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-muted)] hover:text-rose-500 border border-[var(--border-primary)] rounded-lg transition"
                              title={isHindi ? 'हटाएँ' : 'Delete Voucher'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filtered.length > 0 && (
              <tfoot className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-primary)] font-bold text-xs">
                <tr>
                  <td colSpan={6} className="p-3 text-right text-[var(--text-secondary)] uppercase tracking-wider">
                    {isHindi ? `कुल योग (${filtered.length} वाउचर)` : `Grand Total (${filtered.length} Vouchers)`}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-indigo-500 text-sm">
                    {formatCurrency(voucherTotals.totalAmount, currency)}
                  </td>
                  <td colSpan={3} className="p-3" />
                </tr>
              </tfoot>
            )}
          </table>

          {/* Mobile Card View (< 768px) for Vouchers */}
          <div className="md:hidden divide-y divide-[var(--border-primary)] p-2 space-y-2">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-[var(--text-muted)] text-xs">
                {isHindi ? 'कोई वाउचर प्रविष्टि नहीं मिली।' : 'No voucher entries found matching filter.'}
              </div>
            ) : (
              filtered.map((vch) => {
                const isSelected = selectedVoucherIds.includes(vch.id);
                return (
                  <div key={`mob-vch-${vch.id}`} className={`p-3 rounded-xl border space-y-2 ${isSelected ? 'hv-pill-indigo' : 'bg-[var(--bg-elevated)] border-[var(--border-primary)]'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectVoucher(vch.id)}
                          className="mt-0.5 rounded border-[var(--border-subtle)] text-indigo-500 w-4 h-4 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setPrintingVoucher(vch)}
                              className="cursor-pointer hover:underline text-left font-bold"
                              title={isHindi ? 'वाउचर विवरण खोलें' : 'Click to view Voucher details'}
                            >
                              {vch.voucherNumber}
                            </button>
                            {voucherVersionCountMap.get(vch.id) && voucherVersionCountMap.get(vch.id)! > 1 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onViewAuditHistory?.('VOUCHER', vch.id, vch.voucherNumber);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold hv-pill-amber border"
                              >
                                <History className="w-3 h-3 text-amber-500" />
                                <span>v{voucherVersionCountMap.get(vch.id)}</span>
                              </button>
                            )}
                          </div>
                          {vch.partyName && onOpenPartyLedger ? (
                            <button
                              type="button"
                              onClick={() => {
                                const matchedParty = (data.parties || []).find(
                                  p => p.name.toLowerCase() === (vch.partyName || '').toLowerCase()
                                );
                                onOpenPartyLedger(matchedParty?.id || vch.partyName!);
                              }}
                              className="text-xs font-semibold text-[var(--text-primary)] truncate block max-w-full hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                              title={isHindi ? 'पार्टी का पूरा लेजर देखें' : 'Click to open Party Ledger'}
                            >
                              {vch.partyName}
                            </button>
                          ) : (
                            <div className="text-xs font-semibold text-[var(--text-primary)] truncate">{vch.partyName || vch.narration || '-'}</div>
                          )}
                          <div className="text-[10px] text-[var(--text-muted)] font-mono">{vch.date} {vch.referenceNo ? `· ${vch.referenceNo}` : ''}</div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border inline-block ${
                          vch.type === 'JOURNAL' ? 'hv-pill-indigo' :
                          vch.type === 'PAYMENT' ? 'hv-pill-rose' :
                          vch.type === 'CONTRA' ? 'hv-pill-amber' : 'hv-pill-emerald'
                        }`}>
                          {vch.type}
                        </span>
                        <div className="font-mono font-black text-xs text-[var(--text-primary)] tabular-nums mt-1">
                          {formatCurrency(vch.totalAmount, currency)}
                        </div>
                      </div>
                    </div>
                    {vch.narration && (
                      <div className="text-[11px] text-[var(--text-muted)] italic truncate">{vch.narration}</div>
                    )}
                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      {perms.canExportData && (
                        <button
                          type="button"
                          onClick={() => setPrintingVoucher(vch)}
                          className="min-h-[36px] px-2.5 py-1 bg-[var(--bg-surface)] border border-[var(--border-primary)] text-indigo-500 rounded-lg text-xs font-bold flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print</span>
                        </button>
                      )}
                      {perms.canCreateEditVouchers && (
                        <button
                          type="button"
                          onClick={() => onOpenQuickModal(vch.type.toLowerCase() as any, vch)}
                          className="min-h-[36px] px-2.5 py-1 bg-[var(--bg-surface)] border border-[var(--border-primary)] text-amber-500 rounded-lg text-xs font-bold flex items-center gap-1"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      )}
                      {perms.canDeleteRecords && (
                        <button
                          type="button"
                          onClick={() => setDeletingId(deletingId === vch.id ? null : vch.id)}
                          className="min-h-[36px] px-2.5 py-1 hv-pill-rose border rounded-lg text-xs font-bold"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {deletingId === vch.id && perms.canDeleteRecords && (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteVoucher(vch.id);
                            setDeletingId(null);
                          }}
                          className="px-3 py-1 bg-rose-600 text-white hv-keep-white rounded-lg text-xs font-bold"
                        >
                          {isHindi ? 'पुष्टि करें - हटाएँ' : 'Confirm Delete'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bulk Delete Modal for Vouchers */}
      {showBulkConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-500">
              <div className="w-10 h-10 rounded-xl hv-pill-rose border flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-base text-[var(--text-primary)]">
                  {isHindi ? 'मल्टीपल वाउचर हटाएँ' : 'Confirm Bulk Voucher Deletion'}
                </h3>
                <p className="text-xs text-[var(--text-muted)] font-mono">
                  {selectedVoucherIds.length} {isHindi ? 'वाउचर चुने गए' : 'vouchers selected'}
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {isHindi
                ? `क्या आप वाकई इन ${selectedVoucherIds.length} चुने गए वाउचर्स को डिलीट करना चाहते हैं? खाता प्रविष्टियों एवं लेजर बैलेंस से ये वाउचर स्थायी रूप से हट जाएंगे।`
                : `Are you sure you want to permanently delete all ${selectedVoucherIds.length} selected vouchers? This action cannot be undone.`}
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowBulkConfirm(false)}
                className="px-4 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded-xl text-xs font-semibold transition"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleExecuteBulkDelete}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white rounded-xl text-xs font-extrabold transition shadow-lg shadow-rose-600/30 flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isHindi ? `सभी ${selectedVoucherIds.length} डिलीट करें (Enter)` : `Delete All ${selectedVoucherIds.length} (Enter)`}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Reclassify Counter Ledger Modal */}
      {showReclassifyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl p-6 w-full max-w-lg shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-indigo-500">
              <div className="w-10 h-10 rounded-xl hv-pill-indigo border flex items-center justify-center shrink-0">
                <Edit2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-[var(--text-primary)]">
                  {isHindi ? 'वाउचर काउंटर लेज़र ट्रांसफर' : 'Bulk Reclassify Voucher Counter Ledger'}
                </h3>
                <p className="text-xs text-[var(--text-muted)] font-mono">
                  {isHindi ? `चुने गए ${selectedVoucherIds.length} वाउचर्स का लेज़र बदलें` : `Reclassify counter-ledger for ${selectedVoucherIds.length} selected vouchers`}
                </p>
              </div>
            </div>

            <div className="space-y-3 hv-elevated p-4 rounded-xl border border-[var(--border-primary)]">
              <label className="block text-xs font-bold text-[var(--text-secondary)]">
                {isHindi ? 'नया काउंटर लेज़र चुनें (Target Ledger Account):' : 'Select Target Counter Ledger Account:'}
              </label>
              <select
                value={targetReclassifyAccountId}
                onChange={(e) => setTargetReclassifyAccountId(e.target.value)}
                className="w-full hv-input font-bold text-xs p-3 rounded-xl border border-[var(--border-subtle)] outline-none focus:border-indigo-500"
              >
                {data.accounts.filter(acc => !acc.isGroup && !isCashOrBankLedger(acc)).map(acc => (
                  <option key={acc.id} value={acc.id}>
                    {acc.code} - {acc.name} ({acc.category})
                  </option>
                ))}
              </select>

              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed pt-1">
                {isHindi 
                  ? `💡 चुने गए ${selectedVoucherIds.length} वाउचर्स का विरोधी लेज़र (Counter Ledger) बदलकर इस नए चुने गए खाते में ट्रांसफर कर दिया जाएगा।`
                  : `💡 Reallocates the counter leg of all ${selectedVoucherIds.length} selected vouchers to the target ledger selected above.`}
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowReclassifyModal(false)}
                className="px-4 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded-xl text-xs font-semibold transition"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleExecuteBulkReclassify}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white rounded-xl text-xs font-extrabold transition shadow-lg shadow-indigo-600/30 flex items-center gap-1.5"
              >
                <Edit2 className="w-4 h-4" />
                <span>{isHindi ? `सभी ${selectedVoucherIds.length} वाउचर्स ट्रांसफर करें` : `Apply Reclassification (${selectedVoucherIds.length})`}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print Modal */}
      {printingVoucher && (
        <VoucherPrintModal
          voucher={printingVoucher}
          data={data}
          isHindi={isHindi}
          onClose={() => setPrintingVoucher(null)}
        />
      )}
    </div>
  );
};
