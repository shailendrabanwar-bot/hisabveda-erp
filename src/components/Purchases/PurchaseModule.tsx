import React, { useState, useMemo } from 'react';
import { 
  ShoppingBag, 
  FileText, 
  Plus, 
  Search, 
  Trash2, 
  CheckCircle2, 
  ArrowRight, 
  DollarSign, 
  Clock, 
  Calendar,
  Building2,
  PackageCheck,
  Edit3,
  Sparkles,
  Printer,
  RotateCcw,
  History
} from 'lucide-react';
import { AppData, PurchaseInvoice, PurchaseOrder, DebitCreditNote, PartyMaster, ItemMaster, InvoiceItem, UserRole } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { getCashLedgers, getBankLedgers, generateNextNumber } from '../../utils/accounting';
import { ensureGodowns, resolveDefaultGodownId } from '../../utils/inventoryBatches';
import { resolveCompanyTaxProfile } from '../../utils/companyProfile';
import { getRolePermissions, normalizeUserRole, RolePermissions } from '../../utils/rbac';
import { PurchaseBillModal } from './PurchaseBillModal';
import { PurchaseOrderModal } from './PurchaseOrderModal';
import { PurchasePrintModal } from './PurchasePrintModal';
import { PurchaseBillPDFImporter, ImportedBillPayload } from './PurchaseBillPDFImporter';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';
import { RowActionsMenu, RowActionItem } from '../Common/RowActionsMenu';

interface PurchaseModuleProps {
  data: AppData;
  isHindi: boolean;
  onSaveBill: (bill: PurchaseInvoice) => void;
  onDeleteBill: (id: string) => void;
  onRecordPayment?: (billId: string, amount: number, paymentMode: string, paymentAccountId?: string) => void;
  onSavePO: (po: PurchaseOrder) => void;
  onDeletePO: (id: string) => void;
  onAddParty?: (party: PartyMaster) => void;
  onAddItem?: (item: ItemMaster) => void;
  onOpenDebitNoteModal?: (prefillBill?: PurchaseInvoice) => void;
  onEditDebitNote?: (note: DebitCreditNote) => void;
  onPrintDebitCreditNote?: (note: DebitCreditNote) => void;
  onDeleteDebitCreditNote?: (noteId: string) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  allowAiScanner?: boolean;
  aiScannerLockReason?: 'NONE' | 'PLAN_UPGRADE' | 'AMC_EXPIRED' | 'TRIAL_EXPIRED';
  onUpgradePlan?: () => void;
  onScanVaultUpdated?: () => void;
  onRecordAuditLog?: (action: string, details: string) => void;
  onNavigateTab?: (tab: any, accountId?: string) => void;
  onViewAuditHistory?: (entityType: 'PURCHASE_BILL', entityId: string, entityNumber: string) => void;
}

export const PurchaseModule: React.FC<PurchaseModuleProps> = ({
  data,
  isHindi,
  onSaveBill,
  onDeleteBill,
  onRecordPayment,
  onSavePO,
  onDeletePO,
  onAddParty,
  onAddItem,
  onOpenDebitNoteModal,
  onEditDebitNote,
  onPrintDebitCreditNote,
  onDeleteDebitCreditNote,
  activeUserRole,
  permissions,
  allowAiScanner = true,
  aiScannerLockReason = 'NONE',
  onUpgradePlan,
  onScanVaultUpdated,
  onRecordAuditLog,
  onNavigateTab,
  onViewAuditHistory
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const currency = data.company.currency;
  const cashLedgers = useMemo(() => getCashLedgers(data), [data]);
  const bankLedgers = useMemo(() => getBankLedgers(data), [data]);
  const [activeTab, setActiveTab] = useState<'BILLS' | 'ORDERS' | 'DEBIT_NOTES'>('BILLS');
  const [search, setSearch] = useState('');

  const purchaseVersionCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of (data.auditVersions || [])) {
      if (v.entityType === 'PURCHASE_BILL') {
        map.set(v.entityId, Math.max(map.get(v.entityId) || 1, v.versionNumber));
      }
    }
    return map;
  }, [data.auditVersions]);

  const vendorOpeningPayables = useMemo(() => {
    let sum = 0;
    for (const party of (data.parties || [])) {
      if (party.type === 'VENDOR' || party.type === 'BOTH') {
        const op = party.openingBalance || 0;
        const opType = party.openingBalanceType || party.balanceType || 'CR';
        if (op > 0) {
          if (opType === 'CR') sum += op;
          else sum -= op;
        }
      }
    }
    if (sum === 0) {
      const creditorsAcc = data.accounts.find(a => a.id === 'acc_creditors');
      if (creditorsAcc && (creditorsAcc.openingBalance || 0) > 0) {
        sum = creditorsAcc.openingBalance;
      }
    }
    return Math.max(0, sum);
  }, [data.parties, data.accounts]);

  const [showBillModal, setShowBillModal] = useState(false);
  const [editingBill, setEditingBill] = useState<PurchaseInvoice | null>(null);
  const [printingBill, setPrintingBill] = useState<PurchaseInvoice | null>(null);

  const [recordPayModal, setRecordPayModal] = useState<PurchaseInvoice | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState<string>('CASH');
  const [payAccountId, setPayAccountId] = useState<string>(() => cashLedgers[0]?.id || 'acc_cash');

  const [showPOModal, setShowPOModal] = useState(false);
  const [editingPO, setEditingPO] = useState<PurchaseOrder | null>(null);

  const [showPdfImporter, setShowPdfImporter] = useState(false);
  const [batchImportNotice, setBatchImportNotice] = useState<string | null>(null);
  const [prefilledBillData, setPrefilledBillData] = useState<{
    partyId: string;
    supplierInvoiceNo: string;
    date: string;
    dueDate: string;
    items: InvoiceItem[];
    roundOff?: number;
    notes: string;
    createdVendorName?: string;
    createdItemsCount?: number;
  } | null>(null);

  const [selectedPOForConversion, setSelectedPOForConversion] = useState<PurchaseOrder | null>(null);

  const [deletingBillId, setDeletingBillId] = useState<string | null>(null);
  const [deletingPOId, setDeletingPOId] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  const bills = data.purchaseInvoices || [];
  const orders = data.purchaseOrders || [];
  const debitNotes = useMemo(
    () => (data.debitCreditNotes || []).filter(n => n.type === 'DEBIT_NOTE'),
    [data.debitCreditNotes]
  );

  const handlePaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordPayModal || !onRecordPayment) return;
    const dueAmt = Math.max(0, Math.round((recordPayModal.grandTotal - (recordPayModal.amountPaid || 0)) * 100) / 100);
    const clampedAmount = Math.min(dueAmt, Math.max(0, Number(payAmount) || 0));
    if (!(clampedAmount > 0)) return;
    onRecordPayment(recordPayModal.id, clampedAmount, payMode, payAccountId);
    setRecordPayModal(null);
  };

  const filteredBills = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return bills;
    return bills.filter(b =>
      b.billNumber.toLowerCase().includes(q) ||
      b.supplierInvoiceNo.toLowerCase().includes(q) ||
      b.partyName.toLowerCase().includes(q)
    );
  }, [bills, search]);

  const filteredOrders = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return orders;
    return orders.filter(o =>
      o.poNumber.toLowerCase().includes(q) ||
      o.partyName.toLowerCase().includes(q)
    );
  }, [orders, search]);

  const filteredDebitNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return debitNotes;
    return debitNotes.filter(n => (
      n.noteNumber.toLowerCase().includes(q) ||
      n.partyName.toLowerCase().includes(q) ||
      (n.originalInvoiceNo || '').toLowerCase().includes(q) ||
      (n.partyGstin || '').toLowerCase().includes(q)
    ));
  }, [debitNotes, search]);

  // Totals
  const { totalPurchaseValue, totalPaid, totalPayable } = useMemo(() => {
    let totalVal = 0;
    let paid = 0;
    for (const b of bills) {
      totalVal += b.grandTotal;
      paid += b.amountPaid;
    }
    return {
      totalPurchaseValue: totalVal,
      totalPaid: paid,
      totalPayable: totalVal - paid,
    };
  }, [bills]);

  const filteredBillsTotals = useMemo(() => {
    let totalTax = 0;
    let grandTotal = 0;
    let totalDue = 0;
    for (const b of filteredBills) {
      totalTax += Number(b.totalTax) || 0;
      grandTotal += Number(b.grandTotal) || 0;
      totalDue += Math.max(0, (Number(b.grandTotal) || 0) - (Number(b.amountPaid) || 0));
    }
    return { totalTax, grandTotal, totalDue };
  }, [filteredBills]);

  const filteredOrdersTotals = useMemo(() => {
    let grandTotal = 0;
    for (const o of filteredOrders) {
      grandTotal += Number(o.grandTotal) || 0;
    }
    return { grandTotal };
  }, [filteredOrders]);

  const filteredDebitNotesTotals = useMemo(() => {
    let totalTax = 0;
    let grandTotal = 0;
    for (const n of filteredDebitNotes) {
      totalTax += Number(n.totalTax) || 0;
      grandTotal += Number(n.grandTotal) || 0;
    }
    return { totalTax, grandTotal };
  }, [filteredDebitNotes]);

  const purchaseTabs: ModuleHeaderTab[] = [
    { id: 'BILLS', label: isHindi ? 'परचेज बिल' : 'Purchase Bills', icon: ShoppingBag, badge: bills.length },
    { id: 'ORDERS', label: isHindi ? 'परचेज ऑर्डर (PO)' : 'Purchase Orders', icon: FileText, badge: orders.length },
    { id: 'DEBIT_NOTES', label: isHindi ? 'डेबिट नोट' : 'Debit Notes', icon: RotateCcw, badge: debitNotes.length },
  ];

  const handleConvertPOToBill = (po: PurchaseOrder) => {
    setSelectedPOForConversion(po);
    setEditingBill(null);
    setShowBillModal(true);
  };

  return (
    <div className="w-full space-y-3 pb-8 animate-fadeIn">
      {/* Slim Top Header Bar */}
      <ModuleHeaderBar
        title={isHindi ? 'खरीद एवं PO' : 'Purchases'}
        badge={`${bills.length} ${isHindi ? 'बिल' : 'Bills'}`}
        tabs={purchaseTabs}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as 'BILLS' | 'ORDERS' | 'DEBIT_NOTES')}
        isHindi={isHindi}
        activeFilterCount={search.trim() ? 1 : 0}
        primaryActions={
          perms.canCreateEditVouchers ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              {onAddParty && onAddItem && (
                <button
                  type="button"
                  onClick={() => {
                    if (!allowAiScanner) {
                      onUpgradePlan?.();
                      return;
                    }
                    setShowPdfImporter(true);
                  }}
                  className="flex items-center gap-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                  title={!allowAiScanner ? (aiScannerLockReason === 'AMC_EXPIRED' ? 'Optional Annual AMC Renewal Required' : 'Business Pro Edition Required') : (isHindi ? 'PDF / फोटो बैच (25 बिल) एवं तेज़ मंथ-एंड ग्रिड इम्पोर्ट' : 'AI PDF / Photo Batch Scanner (Up to 25) & Rapid Month-End Entry Grid')}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-100" />
                  <span>{isHindi ? 'AI PDF बिल' : 'AI PDF Bill'}</span>
                  {!allowAiScanner && (
                    <span className="text-[9px] bg-black/30 px-1 py-0.2 rounded font-black">
                      {aiScannerLockReason === 'AMC_EXPIRED' ? 'AMC' : 'PRO'}
                    </span>
                  )}
                </button>
              )}

              {activeTab === 'ORDERS' ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingPO(null);
                    setPrefilledBillData(null);
                    setShowPOModal(true);
                  }}
                  className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'नया PO' : 'New PO'}</span>
                </button>
              ) : activeTab === 'DEBIT_NOTES' && onOpenDebitNoteModal ? (
                <button
                  type="button"
                  onClick={() => onOpenDebitNoteModal()}
                  className="flex items-center gap-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'डेबिट नोट' : 'Debit Note'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBill(null);
                    setSelectedPOForConversion(null);
                    setPrefilledBillData(null);
                    setShowBillModal(true);
                  }}
                  className="flex items-center gap-1 bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'परचेज बिल' : 'Purchase Bill'}</span>
                </button>
              )}
            </div>
          ) : undefined
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs w-full max-w-full overflow-x-hidden">
            {/* Search Box */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                {isHindi ? 'खोजें (Search)' : 'Search Purchases'}
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isHindi ? 'सप्लायर, बिल नं, PO, नोट खोजें...' : 'Search supplier, bill no, PO, note...'}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-lg pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Quick Document Actions */}
            {perms.canCreateEditVouchers && (
              <div className="space-y-1.5 border-t border-[var(--border-primary)] pt-2.5 w-full max-w-full overflow-x-hidden">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {isHindi ? 'त्वरित प्रविष्टि (Quick Create)' : 'Create Document'}
                </span>
                <div className="grid grid-cols-2 gap-1.5 w-full max-w-full">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBill(null);
                      setSelectedPOForConversion(null);
                      setPrefilledBillData(null);
                      setShowBillModal(true);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-2 min-w-0 w-full text-left hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-lg font-semibold text-[var(--text-primary)] cursor-pointer overflow-hidden"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="truncate">{isHindi ? '+ परचेज बिल' : '+ Purchase Bill'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPO(null);
                      setPrefilledBillData(null);
                      setShowPOModal(true);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-2 min-w-0 w-full text-left hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-lg font-semibold text-[var(--text-primary)] cursor-pointer overflow-hidden"
                  >
                    <FileText className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="truncate">{isHindi ? '+ परचेज ऑर्डर' : '+ New PO'}</span>
                  </button>
                  {onOpenDebitNoteModal && (
                    <button
                      type="button"
                      onClick={() => onOpenDebitNoteModal()}
                      className="flex items-center gap-1.5 px-2.5 py-2 min-w-0 w-full text-left hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-lg font-semibold text-[var(--text-primary)] cursor-pointer overflow-hidden"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="truncate">{isHindi ? '+ डेबिट नोट' : '+ Debit Note'}</span>
                    </button>
                  )}
                  {onAddParty && onAddItem && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!allowAiScanner) {
                          onUpgradePlan?.();
                          return;
                        }
                        setShowPdfImporter(true);
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-2 min-w-0 w-full text-left hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-lg font-semibold text-[var(--text-primary)] cursor-pointer overflow-hidden"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="truncate">{isHindi ? 'AI PDF स्कैन' : 'AI PDF Import'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {search.trim() && (
              <div className="flex justify-end pt-1 border-t border-[var(--border-primary)]">
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="px-3 py-1 hv-elevated text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded-lg font-bold cursor-pointer"
                >
                  {isHindi ? 'खोज हटाएँ' : 'Clear Search'}
                </button>
              </div>
            )}
          </div>
        }
      />

      {batchImportNotice && (
        <div className="hv-pill-emerald border rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-bold shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{batchImportNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setBatchImportNotice(null)}
            className="opacity-80 hover:opacity-100 px-1.5 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Ultra-Slim 1-Row KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('BILLS')}
          className="text-left bg-white dark:bg-slate-900 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल खरीद मान' : 'Total Purchases'}</div>
            <div className="text-sm sm:text-base font-bold text-amber-700 dark:text-amber-300 font-mono tabular-nums truncate">{formatCurrency(totalPurchaseValue, currency)}</div>
          </div>
          <div className="p-2 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 rounded-lg border border-amber-200 dark:border-amber-800/60 shrink-0">
            <ShoppingBag className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('BILLS')}
          className="text-left bg-white dark:bg-slate-900 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'सप्लायर भुगतान' : 'Total Paid'}</div>
            <div className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums truncate">{formatCurrency(totalPaid, currency)}</div>
          </div>
          <div className="p-2 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 rounded-lg border border-emerald-200 dark:border-emerald-800/60 shrink-0">
            <DollarSign className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            if (bills.length === 0 && vendorOpeningPayables > 0 && onNavigateTab) {
              onNavigateTab('parties');
            } else {
              setActiveTab('BILLS');
            }
          }}
          className="text-left bg-white dark:bg-slate-900 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-rose-400 dark:hover:border-rose-500 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'शेष देय (Payable)' : 'Outstanding Dues'}</div>
            <div className="text-sm sm:text-base font-bold text-rose-700 dark:text-rose-300 font-mono tabular-nums truncate">{formatCurrency(totalPayable, currency)}</div>
          </div>
          <div className="p-2 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 rounded-lg border border-rose-200 dark:border-rose-800/60 shrink-0">
            <Clock className="w-4 h-4" />
          </div>
        </button>
      </div>

      {/* Active Search Filter Pill */}
      {search.trim() && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-1.5 px-3 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-600 dark:text-slate-300">
            {isHindi ? 'खोज परिणाम:' : 'Filtering by:'} <strong className="text-slate-900 dark:text-white">"{search}"</strong>
          </span>
          <button type="button" onClick={() => setSearch('')} className="text-rose-600 dark:text-rose-400 font-bold hover:underline cursor-pointer">
            {isHindi ? 'हटाएँ' : 'Clear'}
          </button>
        </div>
      )}

      {/* Tab 1: Purchase Bills */}
      {activeTab === 'BILLS' && (
        <div className="space-y-3">
          {bills.length === 0 && vendorOpeningPayables > 0 && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <ShoppingBag className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-slate-900 dark:text-amber-100 font-semibold">
                  {isHindi ? 'वेंडर ओपनिंग पेयेबल:' : 'Vendor Opening Payables:'}{' '}
                  <strong className="text-amber-700 dark:text-amber-300 font-mono">{formatCurrency(vendorOpeningPayables, currency)}</strong>
                  <span className="text-slate-600 dark:text-amber-200/80 ml-1">
                    ({isHindi ? 'कोई परचेज बिल नहीं है; देयता ओपनिंग बैलेंस से है।' : '0 purchase bills for FY; payable balance comes from vendor opening balances.'})
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab?.('parties')}
                className="text-amber-700 dark:text-amber-300 font-extrabold hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{isHindi ? 'वेंडर लेज़र देखें →' : 'View Vendor Ledgers →'}</span>
              </button>
            </div>
          )}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-sm">
          <div className="py-2.5 px-4 hv-elevated flex items-center justify-between rounded-t-xl">
            <h3 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-amber-500" />
              <span>{isHindi ? 'दर्ज परचेज बिल सूची' : 'Vendor Purchase Bills & GST Invoices'}</span>
            </h3>
            <span className="text-xs font-semibold text-[var(--text-muted)]">{filteredBills.length} Bills Found</span>
          </div>

          <div className="overflow-x-auto">
            <table className="hidden md:table w-full text-left border-collapse text-sm text-[var(--text-primary)]">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-bold uppercase text-xs border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3">Bill Ref #</th>
                  <th className="p-3">Supplier Invoice #</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Supplier / Vendor</th>
                  <th className="p-3">Items</th>
                  <th className="p-3 text-right">Tax Amt</th>
                  <th className="p-3 text-right">Total Amount</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {filteredBills.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-[var(--text-muted)]">
                      <ShoppingBag className="w-8 h-8 mx-auto mb-2 text-[var(--text-muted)] opacity-60" />
                      <p className="font-bold text-[var(--text-secondary)]">{isHindi ? 'कोई परचेज बिल नहीं मिला' : 'No Purchase Bills Found'}</p>
                      <p className="text-[11px] text-[var(--text-muted)] mt-1">
                        {isHindi ? 'नया परचेज बिल दर्ज करने के लिए "+ Record Purchase Bill" पर क्लिक करें' : 'Click "+ Record Purchase Bill" to add vendor purchase invoice'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredBills.map((b) => {
                    const paid = Number(b.amountPaid) || 0;
                    const due = Math.max(0, Math.round((b.grandTotal - paid) * 100) / 100);
                    return (
                    <tr key={b.id} className="hover:bg-[var(--hover-surface)] transition">
                      <td className="p-3 font-mono font-bold text-amber-500">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPrintingBill(b);
                            }}
                            className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-300 text-left font-mono font-bold"
                            title={isHindi ? 'परचेज बिल विवरण खोलें' : 'Click to view Purchase Bill details'}
                          >
                            {b.billNumber}
                          </button>
                          {purchaseVersionCountMap.get(b.id) && purchaseVersionCountMap.get(b.id)! > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onViewAuditHistory?.('PURCHASE_BILL', b.id, b.billNumber);
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold hv-pill-amber border hover:border-amber-500 transition cursor-pointer"
                              title="View version revision diff & timeline (MCA 2023 Audit Trail)"
                            >
                              <History className="w-3 h-3 text-amber-500" />
                              <span>v{purchaseVersionCountMap.get(b.id)}</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-3 font-mono text-[var(--text-primary)]">{b.supplierInvoiceNo}</td>
                      <td className="p-3 text-[var(--text-secondary)] whitespace-nowrap">{b.date}</td>
                      <td className="p-3">
                        {onNavigateTab ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const matchedParty = (data.parties || []).find(
                                p => p.id === b.partyId || p.name.toLowerCase() === b.partyName.toLowerCase()
                              );
                              if (matchedParty?.id) onNavigateTab('ledger', matchedParty.id);
                              else onNavigateTab('parties');
                            }}
                            className="font-bold text-[var(--text-primary)] cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 text-left"
                            title={isHindi ? 'विक्रेता लेजर खोलें' : 'Click to open Vendor Ledger'}
                          >
                            {b.partyName}
                          </button>
                        ) : (
                          <div className="font-bold text-[var(--text-primary)]">{b.partyName}</div>
                        )}
                        <div className="text-xs font-mono text-[var(--text-muted)]">{b.partyGstin || 'Unregistered'}</div>
                      </td>
                      <td className="p-3 text-[var(--text-secondary)]">
                        {b.items.length} items ({b.items[0]?.itemName || ''}...)
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {formatCurrency(b.totalTax, currency)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">
                        <div className="font-bold text-amber-500">{formatCurrency(b.grandTotal, currency)}</div>
                        {due > 0.005 && b.status !== 'PAID' && b.status !== 'CANCELLED' && (
                          <div className="text-[11px] text-rose-500">
                            {isHindi ? 'शेष:' : 'Due:'} {formatCurrency(due, currency)}
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          b.status === 'PAID' 
                            ? 'hv-pill-emerald'
                            : b.status === 'PARTIAL'
                            ? 'hv-pill-amber'
                            : 'hv-pill-rose'
                        }`}>
                          {b.status}
                        </span>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {perms.canDeleteRecords && deletingBillId === b.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteBill(b.id);
                                setDeletingBillId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow cursor-pointer"
                              title={isHindi ? 'पुष्टि करें - बिल हटाएँ' : 'Confirm Delete'}
                            >
                              {isHindi ? 'हटाएँ?' : 'Confirm?'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingBillId(null)}
                              className="px-1.5 py-1 bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-primary)] text-[10px] rounded cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <RowActionsMenu
                            label={isHindi ? 'एक्शन' : 'Actions'}
                            items={[
                              {
                                id: 'pay',
                                label: isHindi ? 'भुगतान दर्ज करें (+ Pay)' : 'Record Payment (+ Pay)',
                                icon: <DollarSign className="w-3.5 h-3.5" />,
                                variant: 'success',
                                hidden: !(onRecordPayment && b.status !== 'CANCELLED' && due > 0.005 && (perms.canCreateEditVouchers || perms.canCreateEditTransactions)),
                                onClick: () => {
                                  setRecordPayModal(b);
                                  setPayAmount(due);
                                  setPayMode('CASH');
                                  setPayAccountId(cashLedgers[0]?.id || 'acc_cash');
                                },
                              },
                              {
                                id: 'print',
                                label: isHindi ? 'देखें / प्रिंट PDF' : 'View / Print PDF',
                                icon: <Printer className="w-3.5 h-3.5" />,
                                variant: 'primary',
                                hidden: !perms.canExportData,
                                onClick: () => setPrintingBill(b),
                              },
                              {
                                id: 'edit',
                                label: isHindi ? 'बिल संपादित करें' : 'Edit Bill',
                                icon: <Edit3 className="w-3.5 h-3.5" />,
                                hidden: !perms.canCreateEditVouchers,
                                onClick: () => {
                                  setEditingBill(b);
                                  setSelectedPOForConversion(null);
                                  setShowBillModal(true);
                                },
                              },
                              {
                                id: 'debit-note',
                                label: isHindi ? 'डेबिट नोट जारी करें' : 'Issue Debit Note',
                                icon: <RotateCcw className="w-3.5 h-3.5" />,
                                hidden: !(onOpenDebitNoteModal && perms.canCreateEditVouchers),
                                onClick: () => onOpenDebitNoteModal?.(b),
                              },
                              {
                                id: 'ledger',
                                label: isHindi ? 'विक्रेता लेजर देखें' : 'View Vendor Ledger',
                                icon: <History className="w-3.5 h-3.5" />,
                                hidden: !onNavigateTab,
                                onClick: () => {
                                  const matchedParty = (data.parties || []).find(
                                    (p) => p.id === b.partyId || p.name.toLowerCase() === (b.partyName || '').toLowerCase()
                                  );
                                  if (matchedParty?.id) onNavigateTab?.('ledger', matchedParty.id);
                                  else onNavigateTab?.('parties');
                                },
                              },
                              {
                                id: 'delete',
                                label: isHindi ? 'हटाएँ (Delete)' : 'Delete Bill',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger',
                                dividerBefore: true,
                                hidden: !perms.canDeleteRecords,
                                onClick: () => setDeletingBillId(b.id),
                              },
                            ] as RowActionItem[]}
                          />
                        )}
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
              {filteredBills.length > 0 && (
                <tfoot className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-primary)] font-bold text-xs">
                  <tr>
                    <td colSpan={5} className="p-3 text-right text-[var(--text-secondary)] uppercase tracking-wider">
                      {isHindi ? `कुल योग (${filteredBills.length} बिल)` : `Grand Total (${filteredBills.length} Bills)`}
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                      {formatCurrency(filteredBillsTotals.totalTax, currency)}
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums">
                      <div className="text-amber-500 text-sm">{formatCurrency(filteredBillsTotals.grandTotal, currency)}</div>
                      {filteredBillsTotals.totalDue > 0.005 && (
                        <div className="text-[11px] text-rose-500">
                          {isHindi ? 'कुल शेष:' : 'Due:'} {formatCurrency(filteredBillsTotals.totalDue, currency)}
                        </div>
                      )}
                    </td>
                    <td colSpan={2} className="p-3" />
                  </tr>
                </tfoot>
              )}
            </table>

            {/* Mobile Card View (< 768px) for Purchase Bills */}
            <div className="md:hidden divide-y divide-[var(--border-primary)] p-2 space-y-2">
              {filteredBills.length === 0 ? (
                <div className="p-8 text-center text-[var(--text-muted)] text-xs">
                  {isHindi ? 'कोई परचेज बिल नहीं मिला' : 'No Purchase Bills Found'}
                </div>
              ) : (
                filteredBills.map((b) => {
                  const paid = Number(b.amountPaid) || 0;
                  const due = Math.max(0, Math.round((b.grandTotal - paid) * 100) / 100);
                  return (
                    <div key={`mob-bill-${b.id}`} className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setPrintingBill(b)}
                              className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-300 text-left font-mono font-bold"
                              title={isHindi ? 'परचेज बिल विवरण खोलें' : 'Click to view Purchase Bill details'}
                            >
                              {b.billNumber} {b.supplierInvoiceNo ? `· ${b.supplierInvoiceNo}` : ''}
                            </button>
                            {purchaseVersionCountMap.get(b.id) && purchaseVersionCountMap.get(b.id)! > 1 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onViewAuditHistory?.('PURCHASE_BILL', b.id, b.billNumber);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold hv-pill-amber border"
                              >
                                <History className="w-3 h-3 text-amber-500" />
                                <span>v{purchaseVersionCountMap.get(b.id)}</span>
                              </button>
                            )}
                          </div>
                          {onNavigateTab ? (
                            <button
                              type="button"
                              onClick={() => {
                                const matchedParty = (data.parties || []).find(
                                  p => p.id === b.partyId || p.name.toLowerCase() === b.partyName.toLowerCase()
                                );
                                if (matchedParty?.id) onNavigateTab('ledger', matchedParty.id);
                                else onNavigateTab('parties');
                              }}
                              className="font-bold text-xs text-[var(--text-primary)] truncate block max-w-full hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                              title={isHindi ? 'विक्रेता लेजर खोलें' : 'Click to open Vendor Ledger'}
                            >
                              {b.partyName}
                            </button>
                          ) : (
                            <div className="font-bold text-xs text-[var(--text-primary)] truncate">{b.partyName}</div>
                          )}
                          <div className="text-[10px] text-[var(--text-muted)]">{b.date} · {b.items.length} items</div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                          b.status === 'PAID' ? 'hv-pill-emerald' : b.status === 'PARTIAL' ? 'hv-pill-amber' : 'hv-pill-rose'
                        }`}>
                          {b.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums bg-[var(--bg-surface)] p-2 rounded-lg border border-[var(--border-subtle)]">
                        <div>
                          <span className="text-[10px] text-[var(--text-muted)] block">Total Bill</span>
                          <span className="font-bold text-amber-500">{formatCurrency(b.grandTotal, currency)}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-[var(--text-muted)] block">Due</span>
                          <span className={`font-bold ${due > 0.005 ? 'text-rose-500' : 'text-emerald-500'}`}>
                            {formatCurrency(due, currency)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {onRecordPayment && b.status !== 'CANCELLED' && due > 0.005 && (perms.canCreateEditVouchers || perms.canCreateEditTransactions) && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecordPayModal(b);
                              setPayAmount(due);
                              setPayMode('CASH');
                              setPayAccountId(cashLedgers[0]?.id || 'acc_cash');
                            }}
                            className="flex-1 min-h-[38px] px-2.5 py-1.5 hv-pill-emerald border rounded-lg text-xs font-bold"
                          >
                            + Pay
                          </button>
                        )}
                        {perms.canExportData && (
                          <button
                            type="button"
                            onClick={() => setPrintingBill(b)}
                            className="min-h-[38px] px-3 py-1.5 bg-[var(--bg-surface)] border border-[var(--border-primary)] text-indigo-500 rounded-lg text-xs font-bold flex items-center gap-1"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print</span>
                          </button>
                        )}
                        {perms.canCreateEditVouchers && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBill(b);
                              setSelectedPOForConversion(null);
                              setShowBillModal(true);
                            }}
                            className="min-h-[38px] px-3 py-1.5 bg-[var(--bg-surface)] border border-[var(--border-primary)] text-amber-500 rounded-lg text-xs font-bold flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    )}

      {/* Tab 2: Purchase Orders */}
      {activeTab === 'ORDERS' && (
        <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-sm">
          <div className="py-2.5 px-4 hv-elevated flex items-center justify-between rounded-t-xl">
            <h3 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-500" />
              <span>{isHindi ? 'जारी किए गए परचेज ऑर्डर (PO)' : 'Issued Purchase Orders'}</span>
            </h3>
            <span className="text-xs font-semibold text-[var(--text-muted)]">{filteredOrders.length} POs Found</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-bold uppercase text-xs border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3">PO Number</th>
                  <th className="p-3">Issue Date</th>
                  <th className="p-3">Exp. Delivery</th>
                  <th className="p-3">Supplier / Vendor</th>
                  <th className="p-3">Items Count</th>
                  <th className="p-3 text-right">Total PO Value</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[var(--text-muted)]">
                      <FileText className="w-8 h-8 mx-auto mb-2 text-[var(--text-muted)] opacity-60" />
                      <p className="font-bold text-[var(--text-secondary)]">{isHindi ? 'कोई परचेज ऑर्डर नहीं मिला' : 'No Purchase Orders Issued'}</p>
                      <p className="text-xs text-[var(--text-muted)] mt-1">
                        {isHindi ? 'नया परचेज ऑर्डर बनाने के लिए "+ New Purchase Order" पर क्लिक करें' : 'Click "+ New Purchase Order" to create PO'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-[var(--hover-surface)] transition">
                      <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        {perms.canCreateEditVouchers ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingPO(o);
                              setShowPOModal(true);
                            }}
                            className="cursor-pointer hover:underline font-mono font-bold text-left"
                            title={isHindi ? 'PO विवरण खोलें' : 'Click to view / edit Purchase Order'}
                          >
                            {o.poNumber}
                          </button>
                        ) : (
                          o.poNumber
                        )}
                      </td>
                      <td className="p-3 text-[var(--text-secondary)] whitespace-nowrap">{o.date}</td>
                      <td className="p-3 text-[var(--text-secondary)] whitespace-nowrap">{o.expectedDeliveryDate}</td>
                      <td className="p-3 font-bold text-[var(--text-primary)]">
                        {onNavigateTab ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const matchedParty = (data.parties || []).find(
                                p => p.id === o.partyId || p.name.toLowerCase() === o.partyName.toLowerCase()
                              );
                              if (matchedParty?.id) onNavigateTab('ledger', matchedParty.id);
                              else onNavigateTab('parties');
                            }}
                            className="font-bold text-[var(--text-primary)] hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                            title={isHindi ? 'विक्रेता लेजर खोलें' : 'Click to open Vendor Ledger'}
                          >
                            {o.partyName}
                          </button>
                        ) : (
                          o.partyName
                        )}
                      </td>
                      <td className="p-3 text-[var(--text-secondary)]">{o.items.length} Items</td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold text-indigo-500">
                        {formatCurrency(o.grandTotal, currency)}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          o.status === 'APPROVED' 
                            ? 'hv-pill-emerald'
                            : o.status === 'FULFILLED'
                            ? 'hv-pill-indigo'
                            : o.status === 'CANCELLED'
                            ? 'hv-pill-rose'
                            : 'hv-pill-amber'
                        }`}>
                          {o.status}
                        </span>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {perms.canDeleteRecords && deletingPOId === o.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeletePO(o.id);
                                setDeletingPOId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow cursor-pointer"
                              title={isHindi ? 'पुष्टि करें - परचेज ऑर्डर हटाएँ' : 'Confirm Delete'}
                            >
                              {isHindi ? 'हटाएँ?' : 'Confirm?'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingPOId(null)}
                              className="px-1.5 py-1 bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-primary)] text-[10px] rounded cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <RowActionsMenu
                            label={isHindi ? 'एक्शन' : 'Actions'}
                            items={[
                              {
                                id: 'to-bill',
                                label: isHindi ? 'परचेज बिल में बदलें' : 'Convert to Purchase Bill',
                                icon: <PackageCheck className="w-3.5 h-3.5" />,
                                variant: 'success',
                                hidden: !(o.status !== 'FULFILLED' && perms.canCreateEditVouchers),
                                onClick: () => handleConvertPOToBill(o),
                              },
                              {
                                id: 'edit',
                                label: isHindi ? 'PO संपादित करें' : 'Edit PO',
                                icon: <Edit3 className="w-3.5 h-3.5" />,
                                hidden: !perms.canCreateEditVouchers,
                                onClick: () => {
                                  setEditingPO(o);
                                  setShowPOModal(true);
                                },
                              },
                              {
                                id: 'ledger',
                                label: isHindi ? 'विक्रेता लेजर देखें' : 'View Vendor Ledger',
                                icon: <History className="w-3.5 h-3.5" />,
                                hidden: !onNavigateTab,
                                onClick: () => {
                                  const matchedParty = (data.parties || []).find(
                                    (p) => p.id === o.partyId || p.name.toLowerCase() === (o.partyName || '').toLowerCase()
                                  );
                                  if (matchedParty?.id) onNavigateTab?.('ledger', matchedParty.id);
                                  else onNavigateTab?.('parties');
                                },
                              },
                              {
                                id: 'delete',
                                label: isHindi ? 'हटाएँ (Delete)' : 'Delete PO',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger',
                                dividerBefore: true,
                                hidden: !perms.canDeleteRecords,
                                onClick: () => setDeletingPOId(o.id),
                              },
                            ] as RowActionItem[]}
                          />
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredOrders.length > 0 && (
                <tfoot className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-primary)] font-bold text-xs">
                  <tr>
                    <td colSpan={5} className="p-3 text-right text-[var(--text-secondary)] uppercase tracking-wider">
                      {isHindi ? `कुल योग (${filteredOrders.length} PO)` : `Grand Total (${filteredOrders.length} POs)`}
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-indigo-500 text-sm">
                      {formatCurrency(filteredOrdersTotals.grandTotal, currency)}
                    </td>
                    <td colSpan={2} className="p-3" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Debit Notes (Purchase Return) */}
      {activeTab === 'DEBIT_NOTES' && (
        <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-sm">
          <div className="py-2.5 px-4 hv-elevated flex items-center justify-between rounded-t-xl">
            <h3 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-rose-500" />
              <span>{isHindi ? 'जारी डेबिट नोट्स (परचेज रिटर्न / Dr. Note)' : 'Issued Debit Notes (Purchase Return / Dr. Note)'}</span>
            </h3>
            <span className="text-xs font-semibold text-[var(--text-muted)]">{filteredDebitNotes.length} Notes</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-bold uppercase text-xs border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3">Debit Note #</th>
                  <th className="p-3">Vendor / Supplier</th>
                  <th className="p-3">Orig. Bill / Inv #</th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Reason</th>
                  <th className="p-3 text-right">Tax</th>
                  <th className="p-3 text-right">Total Debit</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {filteredDebitNotes.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[var(--text-muted)]">
                      <RotateCcw className="w-8 h-8 mx-auto mb-2 opacity-60" />
                      <p className="font-bold text-[var(--text-secondary)]">{isHindi ? 'कोई डेबिट नोट नहीं मिला' : 'No Debit Notes Found'}</p>
                      <p className="text-xs text-[var(--text-muted)] mt-1">
                        {isHindi ? 'परचेज रिटर्न दर्ज करने के लिए "+ डेबिट नोट" पर क्लिक करें' : 'Click "+ Debit Note" above or Dr. Note on a purchase bill to issue one'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredDebitNotes.map((note) => (
                    <tr key={note.id} className="hover:bg-[var(--hover-surface)] transition">
                      <td className="p-3 font-mono font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {onPrintDebitCreditNote ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPrintDebitCreditNote(note);
                            }}
                            className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-300 font-mono font-bold text-left"
                            title={isHindi ? 'डेबिट नोट विवरण खोलें' : 'Click to view Debit Note'}
                          >
                            {note.noteNumber}
                          </button>
                        ) : (
                          note.noteNumber
                        )}
                      </td>
                      <td className="p-3">
                        {onNavigateTab ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const matchedParty = (data.parties || []).find(
                                p => p.id === note.partyId || p.name.toLowerCase() === note.partyName.toLowerCase()
                              );
                              if (matchedParty?.id) onNavigateTab('ledger', matchedParty.id);
                              else onNavigateTab('parties');
                            }}
                            className="font-bold text-[var(--text-primary)] hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                            title={isHindi ? 'विक्रेता लेजर खोलें' : 'Click to open Vendor Ledger'}
                          >
                            {note.partyName}
                          </button>
                        ) : (
                          <div className="font-bold text-[var(--text-primary)]">{note.partyName}</div>
                        )}
                        {note.partyGstin && <div className="text-xs font-mono text-[var(--text-muted)]">{note.partyGstin}</div>}
                      </td>
                      <td className="p-3 font-mono text-xs text-[var(--text-secondary)]">
                        {note.originalInvoiceNo ? (() => {
                          const matchedBill = bills.find(
                            (b) => b.billNumber === note.originalInvoiceNo || b.supplierInvoiceNo === note.originalInvoiceNo
                          );
                          return matchedBill ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPrintingBill(matchedBill);
                              }}
                              className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 font-mono font-semibold text-indigo-600 dark:text-indigo-400"
                              title={isHindi ? 'मूल परचेज बिल खोलें' : 'Click to view original Purchase Bill'}
                            >
                              {note.originalInvoiceNo}
                            </button>
                          ) : (
                            note.originalInvoiceNo
                          );
                        })() : '-'}
                        {note.originalInvoiceDate && <span className="block text-[10px] text-[var(--text-muted)]">{note.originalInvoiceDate}</span>}
                      </td>
                      <td className="p-3 text-[var(--text-secondary)] whitespace-nowrap">{note.date}</td>
                      <td className="p-3 text-xs text-[var(--text-secondary)]">{note.reason || '-'}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {formatCurrency(note.totalTax || 0, currency)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold text-rose-500">
                        {formatCurrency(note.grandTotal, currency)}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {onDeleteDebitCreditNote && perms.canDeleteRecords && deletingNoteId === note.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteDebitCreditNote(note.id);
                                setDeletingNoteId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow cursor-pointer"
                            >
                              {isHindi ? 'हटाएँ?' : 'Confirm?'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingNoteId(null)}
                              className="px-1.5 py-1 bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-primary)] text-[10px] rounded cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <RowActionsMenu
                            label={isHindi ? 'एक्शन' : 'Actions'}
                            items={[
                              {
                                id: 'print',
                                label: isHindi ? 'देखें / प्रिंट PDF' : 'Print / Download PDF',
                                icon: <Printer className="w-3.5 h-3.5" />,
                                variant: 'primary',
                                hidden: !(onPrintDebitCreditNote && perms.canExportData),
                                onClick: () => onPrintDebitCreditNote?.(note),
                              },
                              {
                                id: 'edit',
                                label: isHindi ? 'डेबिट नोट संपादित करें' : 'Edit Debit Note',
                                icon: <Edit3 className="w-3.5 h-3.5" />,
                                hidden: !(onEditDebitNote && perms.canCreateEditVouchers),
                                onClick: () => onEditDebitNote?.(note),
                              },
                              {
                                id: 'ledger',
                                label: isHindi ? 'विक्रेता लेजर देखें' : 'View Vendor Ledger',
                                icon: <History className="w-3.5 h-3.5" />,
                                hidden: !onNavigateTab,
                                onClick: () => {
                                  const matchedParty = (data.parties || []).find(
                                    (p) => p.id === note.partyId || p.name.toLowerCase() === (note.partyName || '').toLowerCase()
                                  );
                                  if (matchedParty?.id) onNavigateTab?.('ledger', matchedParty.id);
                                  else onNavigateTab?.('parties');
                                },
                              },
                              {
                                id: 'delete',
                                label: isHindi ? 'हटाएँ (Delete)' : 'Delete Debit Note',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger',
                                dividerBefore: true,
                                hidden: !(onDeleteDebitCreditNote && perms.canDeleteRecords),
                                onClick: () => setDeletingNoteId(note.id),
                              },
                            ] as RowActionItem[]}
                          />
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {filteredDebitNotes.length > 0 && (
                <tfoot className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-primary)] font-bold text-xs">
                  <tr>
                    <td colSpan={5} className="p-3 text-right text-[var(--text-secondary)] uppercase tracking-wider">
                      {isHindi ? `कुल योग (${filteredDebitNotes.length} नोट्स)` : `Grand Total (${filteredDebitNotes.length} Notes)`}
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                      {formatCurrency(filteredDebitNotesTotals.totalTax, currency)}
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-rose-500 text-sm">
                      {formatCurrency(filteredDebitNotesTotals.grandTotal, currency)}
                    </td>
                    <td className="p-3" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* PDF Importer Modal */}
      {showPdfImporter && onAddParty && onAddItem && (
        <PurchaseBillPDFImporter
          data={data}
          isHindi={isHindi}
          mode="PURCHASE"
          allowBatchAndRapidGrid={true}
          activeUserRole={activeUserRole}
          allowAiScanner={allowAiScanner}
          aiScannerLockReason={aiScannerLockReason}
          onUpgradePlan={onUpgradePlan}
          onScanVaultUpdated={onScanVaultUpdated}
          onRecordAuditLog={onRecordAuditLog}
          onAddParty={onAddParty}
          onAddItem={onAddItem}
          onClose={() => setShowPdfImporter(false)}
          onImportComplete={(imported) => {
            setShowPdfImporter(false);
            setPrefilledBillData(imported);
            setEditingBill(null);
            setSelectedPOForConversion(null);
            setShowBillModal(true);
          }}
          onBatchImportComplete={async (importedBills: ImportedBillPayload[]) => {
            const taxProfile = resolveCompanyTaxProfile(data.company);
            const gstActive = taxProfile.gstEnabled;
            const godownsList = ensureGodowns(data.godowns);
            const defGodownId = resolveDefaultGodownId(godownsList);
            const defGodown = godownsList.find((g) => g.id === defGodownId) || godownsList[0];
            const syntheticBills: PurchaseInvoice[] = [...(data.purchaseInvoices || [])];

            for (let i = 0; i < importedBills.length; i++) {
              const imp = importedBills[i];
              const nextBillNo = generateNextNumber('PB', syntheticBills);
              const sanitizedItems: InvoiceItem[] = (imp.items || []).map((it) => {
                const sub = (Number(it.quantity) || 0) * (Number(it.rate) || 0) * (1 - (Number(it.discountPercent) || 0) / 100);
                const tRate = gstActive ? (Number(it.taxRate) || 0) : 0;
                const tAmt = gstActive ? Math.round(((sub * tRate) / 100) * 100) / 100 : 0;
                return {
                  ...it,
                  godownId: it.godownId || defGodownId,
                  taxRate: tRate,
                  taxAmount: tAmt,
                  totalAmount: Math.round((sub + tAmt) * 100) / 100,
                };
              });

              const grossSubtotal = Math.round(sanitizedItems.reduce((acc, c) => acc + (Number(c.quantity) || 0) * (Number(c.rate) || 0), 0) * 100) / 100;
              const totalDiscount = Math.round(sanitizedItems.reduce((acc, c) => acc + (Number(c.quantity) || 0) * (Number(c.rate) || 0) * ((Number(c.discountPercent) || 0) / 100), 0) * 100) / 100;
              const totalTax = gstActive ? Math.round(sanitizedItems.reduce((acc, c) => acc + (Number(c.taxAmount) || 0), 0) * 100) / 100 : 0;
              const isInter = gstActive ? Boolean(imp.isInterState) : false;
              const cgstAmt = isInter ? 0 : Math.round((totalTax / 2) * 100) / 100;
              const sgstAmt = isInter ? 0 : Math.round((totalTax - cgstAmt) * 100) / 100;
              const igstAmt = isInter ? totalTax : 0;
              const rOff = Number(imp.roundOff) || 0;
              const grandTot = Math.max(0, Math.round((grossSubtotal - totalDiscount + cgstAmt + sgstAmt + igstAmt + rOff) * 100) / 100);

              const newBill: PurchaseInvoice = {
                id: `pb_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
                billNumber: nextBillNo,
                supplierInvoiceNo: imp.supplierInvoiceNo || `SUP-${nextBillNo}`,
                date: imp.date,
                dueDate: imp.dueDate || imp.date,
                godownId: defGodownId,
                godownName: defGodown?.name || 'Main Godown',
                partyId: imp.partyId,
                partyName: imp.partyName || imp.createdVendorName || 'Vendor',
                partyGstin: imp.partyGstin || imp.newParty?.gstin || '',
                partyState: imp.newParty?.state || data.company.state,
                isInterState: isInter,
                items: sanitizedItems,
                subtotal: grossSubtotal,
                totalDiscount,
                cgstAmount: cgstAmt,
                sgstAmount: sgstAmt,
                igstAmount: igstAmt,
                cessAmount: 0,
                totalTax,
                roundOff: rOff,
                grandTotal: grandTot,
                amountPaid: 0,
                paymentMode: 'CREDIT',
                paymentAccountId: undefined,
                status: 'UNPAID',
                notes: imp.notes || 'Imported via AI Bulk Bill Importer',
              };

              syntheticBills.unshift(newBill);
              onSaveBill(newBill);
              if (i < importedBills.length - 1) {
                await new Promise((r) => setTimeout(r, 45));
              }
            }

            setShowPdfImporter(false);
            setBatchImportNotice(
              isHindi
                ? `✅ सफलतापूर्वक ${importedBills.length} परचेज बिल पोस्ट किए गए (पार्टी एवं स्टॉक लेजर ऑटो-अपडेटेड)!`
                : `✅ Posted ${importedBills.length} Purchase Bill${importedBills.length > 1 ? 's' : ''} cleanly (Vendor & Stock Ledgers auto-updated).`
            );
            setTimeout(() => setBatchImportNotice(null), 9000);
          }}
        />
      )}

      {/* Bill Modal */}
      {showBillModal && (
        <PurchaseBillModal
          data={data}
          isHindi={isHindi}
          editingBill={editingBill}
          selectedPOForConversion={selectedPOForConversion}
          prefilledImportData={prefilledBillData}
          onAddParty={onAddParty}
          onAddItem={onAddItem}
          allowAiScanner={allowAiScanner}
          aiScannerLockReason={aiScannerLockReason}
          activeUserRole={activeUserRole}
          onRecordAuditLog={onRecordAuditLog}
          onUpgradePlan={onUpgradePlan}
          onScanVaultUpdated={onScanVaultUpdated}
          onSaveBill={(bill) => {
            onSaveBill(bill);
            setShowBillModal(false);
            setEditingBill(null);
            setSelectedPOForConversion(null);
            setPrefilledBillData(null);
          }}
          onClose={() => {
            setShowBillModal(false);
            setEditingBill(null);
            setSelectedPOForConversion(null);
            setPrefilledBillData(null);
          }}
        />
      )}

      {/* PO Modal */}
      {showPOModal && (
        <PurchaseOrderModal
          data={data}
          isHindi={isHindi}
          editingPO={editingPO}
          prefilledImportData={prefilledBillData}
          onAddParty={onAddParty}
          onAddItem={onAddItem}
          allowAiScanner={allowAiScanner}
          aiScannerLockReason={aiScannerLockReason}
          activeUserRole={activeUserRole}
          onRecordAuditLog={onRecordAuditLog}
          onUpgradePlan={onUpgradePlan}
          onScanVaultUpdated={onScanVaultUpdated}
          onSavePO={(po) => {
            onSavePO(po);
            setShowPOModal(false);
            setEditingPO(null);
            setPrefilledBillData(null);
          }}
          onClose={() => {
            setShowPOModal(false);
            setEditingPO(null);
            setPrefilledBillData(null);
          }}
        />
      )}

      {/* Print Purchase Voucher Modal */}
      {printingBill && (
        <PurchasePrintModal
          purchase={printingBill}
          data={data}
          isHindi={isHindi}
          onClose={() => setPrintingBill(null)}
        />
      )}

      {/* Vendor Payment Recording Modal */}
      {recordPayModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-md p-5 text-[var(--text-primary)] space-y-4">
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-500" />
              <span>{isHindi ? 'सप्लायर भुगतान दर्ज करें' : 'Record Vendor Payment'}</span>
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Bill: <strong>{recordPayModal.billNumber}</strong>
              {recordPayModal.supplierInvoiceNo ? ` (Supp Inv: ${recordPayModal.supplierInvoiceNo})` : ''} — {recordPayModal.partyName}
            </p>

            <form onSubmit={handlePaySubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'भुगतान माध्यम' : 'Payment Mode'}
                  </label>
                  <select
                    value={payMode}
                    onChange={(e) => {
                      const nextMode = e.target.value;
                      setPayMode(nextMode);
                      if (nextMode === 'CASH') {
                        setPayAccountId(cashLedgers[0]?.id || 'acc_cash');
                      } else {
                        setPayAccountId(bankLedgers[0]?.id || 'acc_bank');
                      }
                    }}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold"
                  >
                    <option value="CASH">{isHindi ? 'नकद (Cash)' : 'Cash'}</option>
                    <option value="BANK_TRANSFER">{isHindi ? 'बैंक ट्रांसफर (NEFT/RTGS)' : 'Bank Transfer'}</option>
                    <option value="UPI">UPI</option>
                    <option value="CHEQUE">{isHindi ? 'चेक (Cheque)' : 'Cheque'}</option>
                    <option value="CARD">{isHindi ? 'कार्ड (Card)' : 'Card'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'किस खाते से भुगतान' : 'Paid From Account'}
                  </label>
                  <select
                    value={payAccountId}
                    onChange={(e) => setPayAccountId(e.target.value)}
                    className="w-full hv-input text-emerald-500 border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold"
                  >
                    {(payMode === 'CASH'
                      ? (cashLedgers.length > 0 ? cashLedgers : [{ id: 'acc_cash', name: 'Cash in Hand', code: '1010' } as any])
                      : (bankLedgers.length > 0 ? bankLedgers : [{ id: 'acc_bank', name: 'Bank Account', code: '1020' } as any])
                    ).map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'भुगतान राशि (Amount Paid)' : 'Amount Paid'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={Math.max(0.01, Math.round((recordPayModal.grandTotal - (recordPayModal.amountPaid || 0)) * 100) / 100)}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono font-bold text-emerald-500"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRecordPayModal(null)}
                  className="px-4 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold rounded-xl"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold rounded-xl"
                >
                  {isHindi ? 'भुगतान सेव करें' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
