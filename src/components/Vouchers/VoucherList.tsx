import React, { useState, useMemo, useEffect } from 'react';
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
  History,
  ChevronDown,
  User,
  Building2,
  AlertCircle,
  Save
} from 'lucide-react';
import { AppData, Voucher, VoucherType, UserRole, JournalEntryLine, Account } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { isCashOrBankLedger } from '../../utils/accounting';
import { getRolePermissions, normalizeUserRole, RolePermissions } from '../../utils/rbac';
import { VoucherPrintModal } from './VoucherPrintModal';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';
import { RowActionsMenu, RowActionItem } from '../Common/RowActionsMenu';

interface SearchablePartyLedgerOption {
  kind: 'PARTY' | 'LEDGER';
  id: string;
  label: string;
  sublabel: string;
  badge: string;
  code?: string;
}

interface SearchableLedgerSelectProps {
  accounts: Account[];
  value: string;
  onChange: (acc: Account) => void;
  placeholder?: string;
  isHindi?: boolean;
}

const SearchableLedgerSelect: React.FC<SearchableLedgerSelectProps> = ({
  accounts,
  value,
  onChange,
  placeholder = 'Select Ledger...',
  isHindi = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = React.useRef<HTMLDivElement>(null);

  const selectedAcc = useMemo(() => accounts.find((a) => a.id === value), [accounts, value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const filteredAccounts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return accounts.slice(0, 80);
    return accounts
      .filter(
        (a) =>
          (a.name || '').toLowerCase().includes(q) ||
          (a.code || '').toLowerCase().includes(q) ||
          (a.category || '').toLowerCase().includes(q) ||
          (a.subCategory || '').toLowerCase().includes(q) ||
          (a.mainGroup || '').toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [accounts, query]);

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setQuery('');
        }}
        className="w-full flex items-center justify-between gap-2 hv-input border border-[var(--border-subtle)] hover:border-indigo-500/60 rounded-lg px-2.5 py-1.5 text-xs text-left cursor-pointer transition"
      >
        <span className="truncate font-medium text-[var(--text-primary)]">
          {selectedAcc ? (
            <>
              {selectedAcc.code ? <span className="font-mono text-indigo-500 mr-1">{selectedAcc.code}</span> : null}
              {selectedAcc.name}
            </>
          ) : (
            <span className="text-[var(--text-muted)]">{placeholder}</span>
          )}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1 z-[80] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden">
          <div className="p-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setOpen(false);
                  }
                }}
                placeholder={isHindi ? 'लेजर खोजें...' : 'Search ledger name or code...'}
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg pl-7 pr-2 py-1 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
            {filteredAccounts.length === 0 ? (
              <div className="px-3 py-3 text-[11px] text-slate-500 text-center">
                {isHindi ? 'कोई लेजर नहीं मिला' : 'No matching ledgers'}
              </div>
            ) : (
              filteredAccounts.map((acc) => (
                <button
                  type="button"
                  key={acc.id}
                  onClick={() => {
                    onChange(acc);
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`w-full px-2.5 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 transition cursor-pointer ${
                    acc.id === value ? 'bg-indigo-50 dark:bg-indigo-950/40 font-bold' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-slate-900 dark:text-slate-100 font-medium">
                      {acc.code ? <span className="font-mono text-indigo-500 mr-1.5">{acc.code}</span> : null}
                      {acc.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {acc.mainGroup || acc.subCategory || acc.category}
                    </div>
                  </div>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                    {acc.category}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export interface VoucherEditModalProps {
  voucher: Voucher;
  data: AppData;
  isHindi: boolean;
  onSave: (updatedVoucher: Voucher) => void;
  onClose: () => void;
}

export const VoucherEditModal: React.FC<VoucherEditModalProps> = ({
  voucher,
  data,
  isHindi,
  onSave,
  onClose,
}) => {
  const currency = data.company.currency;
  const nonGroupAccounts = useMemo(
    () => (data.accounts || []).filter((a) => !a.isGroup),
    [data.accounts]
  );

  const [voucherNumber, setVoucherNumber] = useState(voucher.voucherNumber || '');
  const [date, setDate] = useState(voucher.date || new Date().toISOString().split('T')[0]);
  const [voucherType, setVoucherType] = useState<VoucherType>(voucher.type || 'PAYMENT');
  const [referenceNo, setReferenceNo] = useState(voucher.referenceNo || voucher.bankReferenceNo || '');
  const [paymentMode, setPaymentMode] = useState<'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'UPI' | 'CARD'>(
    voucher.paymentMode || 'BANK_TRANSFER'
  );
  const [narration, setNarration] = useState(voucher.narration || '');
  const [partyId, setPartyId] = useState<string>(voucher.partyId || '');
  const [partyName, setPartyName] = useState<string>(voucher.partyName || '');
  const [preserveReconciliation, setPreserveReconciliation] = useState<boolean>(
    Boolean(voucher.isReconciled || voucher.reconciledDate || voucher.bankersDate)
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Editable Double-Entry lines (guaranteed at least 2 lines)
  const [lines, setLines] = useState<JournalEntryLine[]>(() => {
    const existing = (voucher.entries || []).map((l, idx) => ({
      ...l,
      id: l.id || `line_${idx + 1}`,
      debit: Number(l.debit) || 0,
      credit: Number(l.credit) || 0,
    }));
    if (existing.length >= 2) return existing;
    while (existing.length < 2) {
      existing.push({
        id: `line_${Date.now()}_${existing.length + 1}`,
        accountId: '',
        accountName: '',
        accountCode: '',
        debit: 0,
        credit: 0,
      });
    }
    return existing;
  });

  // Searchable Party / Ledger Combobox State
  const [partySearchOpen, setPartySearchOpen] = useState(false);
  const [partySearchQuery, setPartySearchQuery] = useState('');
  const [syncCounterLine, setSyncCounterLine] = useState(true);
  const partyBoxRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!partySearchOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (partyBoxRef.current && !partyBoxRef.current.contains(e.target as Node)) {
        setPartySearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [partySearchOpen]);

  const allPartyLedgerOptions = useMemo<SearchablePartyLedgerOption[]>(() => {
    const partyOpts: SearchablePartyLedgerOption[] = (data.parties || []).map((p) => ({
      kind: 'PARTY',
      id: p.id,
      label: p.name,
      sublabel: [p.type, p.phone, p.gstin].filter(Boolean).join(' · ') || 'Party Master',
      badge: p.type || 'PARTY',
    }));
    const ledgerOpts: SearchablePartyLedgerOption[] = nonGroupAccounts.map((a) => ({
      kind: 'LEDGER',
      id: a.id,
      label: a.name,
      sublabel: [a.mainGroup || a.subCategory || a.category, a.code ? `Code ${a.code}` : ''].filter(Boolean).join(' · '),
      badge: a.category,
      code: a.code,
    }));
    return [...partyOpts, ...ledgerOpts];
  }, [data.parties, nonGroupAccounts]);

  const filteredOptions = useMemo(() => {
    const q = partySearchQuery.trim().toLowerCase();
    const matches = !q
      ? allPartyLedgerOptions
      : allPartyLedgerOptions.filter(
          (o) =>
            o.label.toLowerCase().includes(q) ||
            o.sublabel.toLowerCase().includes(q) ||
            (o.code && o.code.toLowerCase().includes(q)) ||
            o.badge.toLowerCase().includes(q)
        );
    return {
      parties: matches.filter((m) => m.kind === 'PARTY').slice(0, 40),
      ledgers: matches.filter((m) => m.kind === 'LEDGER').slice(0, 50),
    };
  }, [allPartyLedgerOptions, partySearchQuery]);

  const hasExactMatch = useMemo(() => {
    const q = partySearchQuery.trim().toLowerCase();
    if (!q) return true;
    return allPartyLedgerOptions.some((o) => o.label.toLowerCase() === q);
  }, [allPartyLedgerOptions, partySearchQuery]);

  const handleSelectOption = (opt: SearchablePartyLedgerOption) => {
    if (opt.kind === 'PARTY') {
      const party = (data.parties || []).find((p) => p.id === opt.id);
      setPartyId(opt.id);
      setPartyName(opt.label);
      // Optionally align the non-bank counter ledger line for 2-line Payment/Receipt vouchers
      if (syncCounterLine && party && (voucherType === 'PAYMENT' || voucherType === 'RECEIPT')) {
        const preferredGlId = party.type === 'CUSTOMER' ? 'acc_debtors' : 'acc_creditors';
        const gl =
          nonGroupAccounts.find((a) => a.id === preferredGlId) ||
          nonGroupAccounts.find((a) =>
            (a.name || '').toLowerCase().includes(party.type === 'CUSTOMER' ? 'debtor' : 'creditor')
          );
        if (gl) {
          setLines((prev) => {
            if (prev.length !== 2) return prev;
            const bankIdx = prev.findIndex((l) =>
              isCashOrBankLedger(nonGroupAccounts.find((a) => a.id === l.accountId))
            );
            const targetIdx = bankIdx === 0 ? 1 : bankIdx === 1 ? 0 : -1;
            if (targetIdx < 0) return prev;
            return prev.map((l, i) =>
              i === targetIdx
                ? { ...l, accountId: gl.id, accountName: gl.name, accountCode: gl.code }
                : l
            );
          });
        }
      }
    } else {
      const acc = nonGroupAccounts.find((a) => a.id === opt.id);
      setPartyId('');
      setPartyName(opt.label);
      if (syncCounterLine && acc && !isCashOrBankLedger(acc)) {
        setLines((prev) => {
          if (prev.length !== 2) return prev;
          const bankIdx = prev.findIndex((l) =>
            isCashOrBankLedger(nonGroupAccounts.find((a) => a.id === l.accountId))
          );
          const targetIdx = bankIdx === 0 ? 1 : bankIdx === 1 ? 0 : -1;
          if (targetIdx < 0) return prev;
          return prev.map((l, i) =>
            i === targetIdx
              ? { ...l, accountId: acc.id, accountName: acc.name, accountCode: acc.code }
              : l
          );
        });
      }
    }
    setPartySearchOpen(false);
    setPartySearchQuery('');
  };

  const handleUseCustomParty = (rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    setPartyId('');
    setPartyName(clean);
    setPartySearchOpen(false);
    setPartySearchQuery('');
  };

  const totalDebit = useMemo(
    () => Math.round(lines.reduce((s, l) => s + (Number(l.debit) || 0), 0) * 100) / 100,
    [lines]
  );
  const totalCredit = useMemo(
    () => Math.round(lines.reduce((s, l) => s + (Number(l.credit) || 0), 0) * 100) / 100,
    [lines]
  );
  const diff = Math.round(Math.abs(totalDebit - totalCredit) * 100) / 100;
  const isAutoRoundOff = totalDebit > 0 && totalCredit > 0 && diff >= 0.005 && diff < 1.0;
  const isBalanced = totalDebit > 0 && (diff < 0.005 || isAutoRoundOff);

  const handleLineAccountChange = (lineId: string, acc: Account) => {
    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId
          ? { ...l, accountId: acc.id, accountName: acc.name, accountCode: acc.code }
          : l
      )
    );
    setErrorMsg(null);
  };

  const handleLineAmountChange = (lineId: string, field: 'debit' | 'credit', raw: string) => {
    const num = parseFloat(raw);
    const safeVal = Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== lineId) return l;
        if (field === 'debit') return { ...l, debit: safeVal, credit: safeVal > 0 ? 0 : l.credit };
        return { ...l, credit: safeVal, debit: safeVal > 0 ? 0 : l.debit };
      })
    );
    setErrorMsg(null);
  };

  const handleQuickBalanceLine = (lineId: string) => {
    setLines((prev) => {
      const otherDr = prev.filter((l) => l.id !== lineId).reduce((s, l) => s + (Number(l.debit) || 0), 0);
      const otherCr = prev.filter((l) => l.id !== lineId).reduce((s, l) => s + (Number(l.credit) || 0), 0);
      const net = Math.round((otherDr - otherCr) * 100) / 100;
      return prev.map((l) => {
        if (l.id !== lineId) return l;
        if (net > 0) return { ...l, debit: 0, credit: net };
        if (net < 0) return { ...l, debit: Math.abs(net), credit: 0 };
        return l;
      });
    });
  };

  const handleAddLine = () => {
    setLines((prev) => [
      ...prev,
      {
        id: `line_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        accountId: '',
        accountName: '',
        accountCode: '',
        debit: 0,
        credit: 0,
      },
    ]);
  };

  const handleRemoveLine = (lineId: string) => {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((l) => l.id !== lineId));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!voucherNumber.trim()) {
      setErrorMsg(isHindi ? 'वाउचर संख्या आवश्यक है।' : 'Voucher number is required.');
      return;
    }
    if (!date) {
      setErrorMsg(isHindi ? 'तिथि आवश्यक है।' : 'Voucher date is required.');
      return;
    }
    const activeLines = lines.filter((l) => l.accountId || l.debit > 0 || l.credit > 0);
    if (activeLines.length < 2) {
      setErrorMsg(
        isHindi
          ? 'कम से कम 2 डेबिट/क्रेडिट लेज़र पंक्तियाँ आवश्यक हैं।'
          : 'At least 2 Debit/Credit ledger lines are required.'
      );
      return;
    }
    if (activeLines.some((l) => !l.accountId)) {
      setErrorMsg(
        isHindi ? 'कृपया प्रत्येक पंक्ति के लिए लेज़र खाता चुनें।' : 'Please select a ledger account for every line.'
      );
      return;
    }
    if (activeLines.some((l) => (Number(l.debit) || 0) === 0 && (Number(l.credit) || 0) === 0)) {
      setErrorMsg(
        isHindi
          ? 'प्रत्येक पंक्ति में डेबिट या क्रेडिट राशि दर्ज करें।'
          : 'Each ledger line must have a positive Debit or Credit amount.'
      );
      return;
    }
    if (!isBalanced) {
      setErrorMsg(
        isHindi
          ? `डेबिट (${formatCurrency(totalDebit, currency)}) और क्रेडिट (${formatCurrency(totalCredit, currency)}) बराबर होने चाहिए।`
          : `Debit (${formatCurrency(totalDebit, currency)}) and Credit (${formatCurrency(totalCredit, currency)}) must balance.`
      );
      return;
    }

    const bankLine = activeLines.find((l) =>
      isCashOrBankLedger(nonGroupAccounts.find((a) => a.id === l.accountId))
    );

    const updatedVoucher: Voucher = {
      ...voucher,
      id: voucher.id,
      voucherNumber: voucherNumber.trim(),
      type: voucherType,
      date,
      referenceNo: referenceNo.trim(),
      partyId: partyId || undefined,
      partyName: partyName.trim() || undefined,
      paymentMode: voucherType === 'JOURNAL' ? voucher.paymentMode : paymentMode,
      bankAccountId:
        voucherType === 'JOURNAL'
          ? voucher.bankAccountId
          : bankLine?.accountId || voucher.bankAccountId,
      entries: activeLines.map((l) => ({
        ...l,
        debit: Math.round((Number(l.debit) || 0) * 100) / 100,
        credit: Math.round((Number(l.credit) || 0) * 100) / 100,
      })),
      totalAmount: Math.round(Math.max(totalDebit, totalCredit) * 100) / 100,
      narration: narration.trim() || voucher.narration || `${voucherType} voucher`,
      isReconciled: preserveReconciliation ? (voucher.isReconciled ?? true) : false,
      reconciledDate: preserveReconciliation ? voucher.reconciledDate : undefined,
      bankersDate: preserveReconciliation ? voucher.bankersDate : undefined,
    };

    onSave(updatedVoucher);
  };

  const wasReconciled = Boolean(voucher.isReconciled || voucher.reconciledDate || voucher.bankersDate);

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Edit2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>{isHindi ? 'वाउचर संपादित करें' : 'Edit Voucher'}</span>
                <span className="font-mono text-indigo-600 dark:text-indigo-400">{voucher.voucherNumber}</span>
                {wasReconciled && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                    Reconciled
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isHindi
                  ? 'पार्टी / लेज़र खोजें, डेबिट/क्रेडिट पंक्तियाँ अपडेट करें और तुरंत सेव करें'
                  : 'Search any Party or Ledger, update Debit/Credit lines, and save directly'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Core Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isHindi ? 'वाउचर सं. *' : 'Voucher # *'}
              </label>
              <input
                type="text"
                value={voucherNumber}
                onChange={(e) => setVoucherNumber(e.target.value)}
                required
                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 font-mono font-bold text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isHindi ? 'प्रकार (Type)' : 'Voucher Type'}
              </label>
              <select
                value={voucherType}
                onChange={(e) => setVoucherType(e.target.value as VoucherType)}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 font-bold text-xs focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="PAYMENT">PAYMENT</option>
                <option value="RECEIPT">RECEIPT</option>
                <option value="JOURNAL">JOURNAL</option>
                <option value="CONTRA">CONTRA</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isHindi ? 'तिथि *' : 'Date *'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 font-mono text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isHindi ? 'रेफ़ / UTR / चेक' : 'Ref / UTR / Cheque'}
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="UTR / Cheque #"
                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 font-mono text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Searchable Party / Ledger Selector Combobox */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
            <div className="sm:col-span-2" ref={partyBoxRef}>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  {isHindi ? 'पार्टी / लेज़र चुनें या टाइप करें' : 'Select Party / Ledger (Searchable)'}
                </label>
                <label className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={syncCounterLine}
                    onChange={(e) => setSyncCounterLine(e.target.checked)}
                    className="rounded w-3 h-3 text-indigo-500"
                  />
                  <span>{isHindi ? 'लेज़र पंक्ति सिंक करें' : 'Sync counter ledger line'}</span>
                </label>
              </div>

              <div className="relative">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 text-indigo-500 pointer-events-none" />
                  <input
                    type="text"
                    value={partySearchOpen ? partySearchQuery : partyName}
                    onFocus={() => {
                      setPartySearchOpen(true);
                      setPartySearchQuery(partyName || '');
                    }}
                    onChange={(e) => {
                      setPartySearchQuery(e.target.value);
                      if (!partySearchOpen) setPartySearchOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setPartySearchOpen(false);
                      } else if (e.key === 'Enter' && partySearchOpen) {
                        e.preventDefault();
                        const first = filteredOptions.parties[0] || filteredOptions.ledgers[0];
                        if (first && partySearchQuery.trim() && first.label.toLowerCase() === partySearchQuery.trim().toLowerCase()) {
                          handleSelectOption(first);
                        } else if (partySearchQuery.trim()) {
                          handleUseCustomParty(partySearchQuery);
                        }
                      }
                    }}
                    placeholder={isHindi ? 'Select Party / Ledger... (जैसे FSSS)' : 'Select Party / Ledger... (e.g. FSSS, Debtor, Expense)'}
                    className="w-full hv-input border border-indigo-500/40 focus:border-indigo-500 rounded-lg pl-8 pr-16 py-2 font-semibold text-xs focus:outline-none"
                  />
                  <div className="absolute right-2 flex items-center gap-1">
                    {(partyName || partySearchQuery) && (
                      <button
                        type="button"
                        onClick={() => {
                          setPartyId('');
                          setPartyName('');
                          setPartySearchQuery('');
                          setPartySearchOpen(false);
                        }}
                        className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title={isHindi ? 'हटाएँ' : 'Clear party'}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (!partySearchOpen) setPartySearchQuery('');
                        setPartySearchOpen((prev) => !prev);
                      }}
                      className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Current selection indicator */}
                {!partySearchOpen && partyName && (
                  <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                    <span
                      className={`px-1.5 py-0.5 rounded font-bold border ${
                        partyId
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                          : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60'
                      }`}
                    >
                      {partyId ? 'PARTY MASTER LINKED' : 'LEDGER / CUSTOM NAME'}
                    </span>
                    <span className="text-slate-500 truncate">{partyName}</span>
                  </div>
                )}

                {/* Searchable Dropdown Menu */}
                {partySearchOpen && (
                  <div className="absolute left-0 right-0 mt-1 z-[90] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xl overflow-hidden">
                    <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {/* Custom party name option on the fly */}
                      {partySearchQuery.trim() && !hasExactMatch && (
                        <button
                          type="button"
                          onClick={() => handleUseCustomParty(partySearchQuery)}
                          className="w-full px-3 py-2 text-left bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-bold flex items-center gap-2 cursor-pointer transition"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {isHindi
                              ? `कस्टम पार्टी उपयोग करें: "${partySearchQuery.trim()}"`
                              : `Use custom party name: "${partySearchQuery.trim()}"`}
                          </span>
                        </button>
                      )}

                      {/* Parties Section */}
                      {filteredOptions.parties.length > 0 && (
                        <div>
                          <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 text-[10px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 sticky top-0">
                            <User className="w-3 h-3" />
                            <span>
                              {isHindi ? 'पार्टी मास्टर (Customers / Vendors)' : 'Parties (Customers & Vendors)'} ({filteredOptions.parties.length})
                            </span>
                          </div>
                          {filteredOptions.parties.map((opt) => (
                            <button
                              type="button"
                              key={`party_${opt.id}`}
                              onClick={() => handleSelectOption(opt)}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer transition ${
                                partyId === opt.id ? 'bg-emerald-50 dark:bg-emerald-950/30 font-bold' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{opt.label}</div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{opt.sublabel}</div>
                              </div>
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shrink-0">
                                {opt.badge}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Chart of Accounts Ledgers Section */}
                      {filteredOptions.ledgers.length > 0 && (
                        <div>
                          <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 sticky top-0">
                            <Building2 className="w-3 h-3" />
                            <span>
                              {isHindi ? 'चार्ट ऑफ अकाउंट्स (Ledgers)' : 'Chart of Accounts (Ledgers)'} ({filteredOptions.ledgers.length})
                            </span>
                          </div>
                          {filteredOptions.ledgers.map((opt) => (
                            <button
                              type="button"
                              key={`ledger_${opt.id}`}
                              onClick={() => handleSelectOption(opt)}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer transition ${
                                !partyId && partyName === opt.label ? 'bg-indigo-50 dark:bg-indigo-950/30 font-bold' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {opt.code ? <span className="font-mono text-indigo-500 mr-1">{opt.code}</span> : null}
                                  {opt.label}
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{opt.sublabel}</div>
                              </div>
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                                {opt.badge}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {filteredOptions.parties.length === 0 &&
                        filteredOptions.ledgers.length === 0 &&
                        !partySearchQuery.trim() && (
                          <div className="px-3 py-4 text-center text-slate-500 text-xs">
                            {isHindi ? 'कोई पार्टी या लेज़र उपलब्ध नहीं' : 'No parties or ledgers found'}
                          </div>
                        )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Payment Mode */}
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isHindi ? 'भुगतान माध्यम (Mode)' : 'Payment Mode'}
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as any)}
                disabled={voucherType === 'JOURNAL'}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 font-semibold text-xs focus:outline-none focus:border-indigo-500 disabled:opacity-50"
              >
                <option value="BANK_TRANSFER">BANK TRANSFER (NEFT/RTGS/IMPS)</option>
                <option value="UPI">UPI</option>
                <option value="CHEQUE">CHEQUE</option>
                <option value="CARD">CARD</option>
                <option value="CASH">CASH</option>
              </select>
            </div>
          </div>

          {/* Double-Entry Ledger Lines (Debit / Credit) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-xs text-slate-800 dark:text-slate-200">
                {isHindi ? 'लेज़र प्रविष्टियाँ (Debit / Credit Lines)' : 'Ledger Lines (Debit / Credit Entries)'}
              </div>
              <button
                type="button"
                onClick={handleAddLine}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 font-bold text-[11px] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>{isHindi ? 'पंक्ति जोड़ें' : 'Add Line'}</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <div className="col-span-6">{isHindi ? 'लेज़र खाता (Account)' : 'Ledger Account'}</div>
                <div className="col-span-2 text-right">{isHindi ? 'नामे (Dr)' : 'Debit'}</div>
                <div className="col-span-2 text-right">{isHindi ? 'जमा (Cr)' : 'Credit'}</div>
                <div className="col-span-2 text-right">{isHindi ? 'एक्शन' : 'Action'}</div>
              </div>

              {lines.map((line) => (
                <div
                  key={line.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white dark:bg-slate-900 p-2 rounded-lg border border-slate-200 dark:border-slate-800"
                >
                  <div className="sm:col-span-6 min-w-0">
                    <SearchableLedgerSelect
                      accounts={nonGroupAccounts}
                      value={line.accountId}
                      onChange={(acc) => handleLineAccountChange(line.id, acc)}
                      placeholder={isHindi ? 'लेज़र खाता चुनें...' : 'Select Ledger Account...'}
                      isHindi={isHindi}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.debit || ''}
                      onChange={(e) => handleLineAmountChange(line.id, 'debit', e.target.value)}
                      placeholder="0.00"
                      className="w-full hv-input border border-emerald-500/40 rounded-lg px-2 py-1.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.credit || ''}
                      onChange={(e) => handleLineAmountChange(line.id, 'credit', e.target.value)}
                      placeholder="0.00"
                      className="w-full hv-input border border-rose-500/40 rounded-lg px-2 py-1.5 text-right font-mono font-bold text-rose-600 dark:text-rose-400 text-xs focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-end gap-1">
                    {diff >= 0.005 && (
                      <button
                        type="button"
                        onClick={() => handleQuickBalanceLine(line.id)}
                        className="px-1.5 py-1 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 text-[10px] font-bold cursor-pointer"
                        title={isHindi ? 'इस पंक्ति से बैलेंस करें' : 'Auto-balance using this line'}
                      >
                        Bal
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={lines.length <= 2}
                      onClick={() => handleRemoveLine(line.id)}
                      className="p-1.5 rounded hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-500 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      title={isHindi ? 'पंक्ति हटाएँ' : 'Remove line'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Balance Summary Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div className="flex items-center gap-4 font-mono">
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                  Dr: {formatCurrency(totalDebit, currency)}
                </span>
                <span className="text-rose-600 dark:text-rose-400 font-bold">
                  Cr: {formatCurrency(totalCredit, currency)}
                </span>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold text-[11px] border ${
                  isBalanced
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                    : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
                }`}
              >
                {isBalanced ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isAutoRoundOff ? `Auto Round-Off (${formatCurrency(diff, currency)})` : 'Balanced'}</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Diff: {formatCurrency(diff, currency)}</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* Narration */}
          <div>
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              {isHindi ? 'विवरण / नारेशन (Narration)' : 'Narration / Particulars'}
            </label>
            <textarea
              rows={2}
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              placeholder={isHindi ? 'वाउचर विवरण दर्ज करें...' : 'Enter voucher narration or remarks...'}
              className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Reconciliation Status Preservation Toggle */}
          {wasReconciled && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 cursor-pointer">
              <input
                type="checkbox"
                checked={preserveReconciliation}
                onChange={(e) => setPreserveReconciliation(e.target.checked)}
                className="mt-0.5 rounded w-4 h-4 text-emerald-600 cursor-pointer"
              />
              <div className="min-w-0">
                <div className="font-bold text-emerald-800 dark:text-emerald-200 text-xs">
                  {isHindi
                    ? 'बैंक समाधान (Reconciled) स्थिति सुरक्षित रखें'
                    : 'Preserve Bank Reconciliation Status'}
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300/90 mt-0.5">
                  {voucher.reconciledDate || voucher.bankersDate
                    ? `Cleared on ${voucher.bankersDate || voucher.reconciledDate}. Uncheck to move back to Pending.`
                    : 'Keep this voucher marked as Reconciled after saving.'}
                </div>
              </div>
            </label>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              {isHindi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white rounded-xl text-xs font-extrabold shadow-lg shadow-indigo-600/25 flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isHindi ? 'बदलाव सहेजें' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface VoucherListProps {
  data: AppData;
  isHindi: boolean;
  onOpenQuickModal: (type: 'journal' | 'payment' | 'receipt' | 'contra', editingVoucher?: Voucher) => void;
  onSaveVoucher?: (voucher: Voucher) => void;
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
  onSaveVoucher,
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
  const [editingVoucher, setEditingVoucher] = useState<Voucher | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleEditVoucher = (vch: Voucher) => {
    if (onSaveVoucher) {
      setEditingVoucher(vch);
    } else {
      onOpenQuickModal(vch.type.toLowerCase() as any, vch);
    }
  };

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
          <div className="space-y-3 text-xs w-full max-w-full overflow-x-hidden">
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
                      <td className="p-3 text-right whitespace-nowrap">
                        {perms.canDeleteRecords && deletingId === vch.id ? (
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteVoucher(vch.id);
                                setDeletingId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow cursor-pointer"
                              title={isHindi ? 'पुष्टि करें - वाउचर हटाएँ' : 'Confirm Delete'}
                            >
                              {isHindi ? 'हटाएँ?' : 'Confirm?'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingId(null)}
                              className="px-1.5 py-1 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-primary)] text-[10px] rounded cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {perms.canCreateEditVouchers && (
                              <button
                                type="button"
                                onClick={() => handleEditVoucher(vch)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-xs font-bold transition cursor-pointer"
                                title={isHindi ? 'वाउचर संपादित करें' : 'Edit Voucher'}
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>{isHindi ? 'संपादित' : 'Edit'}</span>
                              </button>
                            )}
                            <RowActionsMenu
                              label={isHindi ? 'एक्शन' : 'Actions'}
                              items={[
                                {
                                  id: 'print',
                                  label: isHindi ? 'देखें / प्रिंट वाउचर' : 'View / Print Voucher',
                                  icon: <Printer className="w-3.5 h-3.5" />,
                                  variant: 'primary',
                                  hidden: !perms.canExportData,
                                  onClick: () => setPrintingVoucher(vch),
                                },
                                {
                                  id: 'edit',
                                  label: isHindi ? 'वाउचर संपादित करें' : 'Edit Voucher',
                                  icon: <Edit2 className="w-3.5 h-3.5" />,
                                  hidden: !perms.canCreateEditVouchers,
                                  onClick: () => handleEditVoucher(vch),
                                },
                                {
                                  id: 'delete',
                                  label: isHindi ? 'हटाएँ (Delete)' : 'Delete Voucher',
                                  icon: <Trash2 className="w-3.5 h-3.5" />,
                                  variant: 'danger',
                                  dividerBefore: true,
                                  hidden: !perms.canDeleteRecords,
                                  onClick: () => setDeletingId(vch.id),
                                },
                              ] as RowActionItem[]}
                            />
                          </div>
                        )}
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
                          onClick={() => handleEditVoucher(vch)}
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

      {/* Full Edit Voucher Modal with Searchable Party & Ledger Selector */}
      {editingVoucher && onSaveVoucher && (
        <VoucherEditModal
          voucher={editingVoucher}
          data={data}
          isHindi={isHindi}
          onSave={(updated) => {
            onSaveVoucher(updated);
            setEditingVoucher(null);
          }}
          onClose={() => setEditingVoucher(null)}
        />
      )}
    </div>
  );
};
