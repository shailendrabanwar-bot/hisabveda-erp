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
  RotateCcw
} from 'lucide-react';
import { AppData, PurchaseInvoice, PurchaseOrder, DebitCreditNote, PartyMaster, ItemMaster, InvoiceItem, UserRole } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { getCashLedgers, getBankLedgers } from '../../utils/accounting';
import { getRolePermissions, normalizeUserRole, RolePermissions } from '../../utils/rbac';
import { PurchaseBillModal } from './PurchaseBillModal';
import { PurchaseOrderModal } from './PurchaseOrderModal';
import { PurchasePrintModal } from './PurchasePrintModal';
import { PurchaseBillPDFImporter } from './PurchaseBillPDFImporter';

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
  onRecordAuditLog
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const currency = data.company.currency;
  const cashLedgers = useMemo(() => getCashLedgers(data), [data]);
  const bankLedgers = useMemo(() => getBankLedgers(data), [data]);
  const [activeTab, setActiveTab] = useState<'BILLS' | 'ORDERS' | 'DEBIT_NOTES'>('BILLS');
  const [search, setSearch] = useState('');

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
  const [prefilledBillData, setPrefilledBillData] = useState<{
    partyId: string;
    supplierInvoiceNo: string;
    date: string;
    dueDate: string;
    items: InvoiceItem[];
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

  const handleConvertPOToBill = (po: PurchaseOrder) => {
    setSelectedPOForConversion(po);
    setEditingBill(null);
    setShowBillModal(true);
  };

  return (
    <div className="md:h-full md:min-h-0 flex flex-col p-4 md:p-5 gap-4 w-full md:overflow-hidden animate-fadeIn">
      {/* Top Banner */}
      <div className="shrink-0 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hv-surface p-4 md:p-5 rounded-2xl border border-[var(--border-primary)] shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-amber-500" />
            <span>{isHindi ? 'खरीद एवं परचेज ऑर्डर (Purchase Bills & PO)' : 'Purchase Bills & Purchase Orders'}</span>
          </h2>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            {isHindi 
              ? 'सप्लायर एवं विक्रेताओं के परचेज बिल, परचेज ऑर्डर तथा स्टॉक वृद्धि का प्रबंधन'
              : 'Manage vendor bills, purchase orders (PO), input tax credit (ITC) and stock inflow'}
          </p>
        </div>

        {perms.canCreateEditVouchers && (
          <div className="flex flex-wrap items-center gap-2">
            {onAddParty && onAddItem && (
              <button
                onClick={() => {
                  if (!allowAiScanner) {
                    onUpgradePlan?.();
                    return;
                  }
                  setShowPdfImporter(true);
                }}
                className="flex items-center gap-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white hv-keep-white font-bold text-xs px-3.5 py-2.5 rounded-xl shadow-lg shadow-amber-600/30 transition"
                title={!allowAiScanner ? (aiScannerLockReason === 'AMC_EXPIRED' ? 'Optional Annual AMC Renewal Required' : 'Business Pro Edition Required') : undefined}
              >
                <Sparkles className="w-4 h-4 text-amber-100" />
                <span>{isHindi ? '📄 AI परचेज बिल PDF इंपोर्ट' : '📄 AI Import PDF Bill'}</span>
                {!allowAiScanner && (
                  <span className="text-[9px] bg-black/30 px-1.5 py-0.5 rounded font-black">
                    {aiScannerLockReason === 'AMC_EXPIRED' ? 'AMC' : 'PRO'}
                  </span>
                )}
              </button>
            )}

            <button
              onClick={() => {
                setEditingPO(null);
                setPrefilledBillData(null);
                setShowPOModal(true);
              }}
              className="flex items-center gap-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] font-bold text-xs px-3.5 py-2.5 rounded-xl transition shadow"
            >
              <FileText className="w-4 h-4 text-indigo-500" />
              <span>{isHindi ? '+ नया परचेज ऑर्डर (PO)' : '+ New Purchase Order'}</span>
            </button>

            {onOpenDebitNoteModal && (
              <button
                onClick={() => onOpenDebitNoteModal()}
                className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-xs px-3.5 py-2.5 rounded-xl transition shadow-lg shadow-rose-600/25 whitespace-nowrap cursor-pointer"
                title={isHindi ? 'परचेज रिटर्न / डेबिट नोट जारी करें' : 'Issue Debit Note (Purchase Return)'}
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isHindi ? '+ डेबिट नोट' : '+ Debit Note'}</span>
              </button>
            )}

            <button
              onClick={() => {
                setEditingBill(null);
                setSelectedPOForConversion(null);
                setPrefilledBillData(null);
                setShowBillModal(true);
              }}
              className="flex items-center gap-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] font-bold text-xs px-3.5 py-2.5 rounded-xl transition shadow whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-amber-500" />
              <span>{isHindi ? '+ नया परचेज बिल दर्ज करें' : '+ Record Purchase Bill'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Metrics Bar */}
      <div className="shrink-0 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="hv-surface p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-xs font-semibold text-[var(--text-muted)]">{isHindi ? 'कुल खरीद मान (Total Purchases)' : 'Total Purchase Value'}</div>
            <div className="text-base sm:text-lg font-bold text-amber-500 font-mono tabular-nums mt-0.5">{formatCurrency(totalPurchaseValue, currency)}</div>
            <div className="text-[11px] text-[var(--text-muted)]">{bills.length} Purchase Bills Recorded</div>
          </div>
          <div className="p-2.5 hv-pill-amber rounded-xl border">
            <ShoppingBag className="w-4 h-4" />
          </div>
        </div>

        <div className="hv-surface p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-xs font-semibold text-[var(--text-muted)]">{isHindi ? 'सप्लायर भुगतान (Total Paid)' : 'Total Amount Paid'}</div>
            <div className="text-base sm:text-lg font-bold text-emerald-500 font-mono tabular-nums mt-0.5">{formatCurrency(totalPaid, currency)}</div>
            <div className="text-[11px] text-emerald-500 font-medium">Cleared Vendor Dues</div>
          </div>
          <div className="p-2.5 hv-pill-emerald rounded-xl border">
            <DollarSign className="w-4 h-4" />
          </div>
        </div>

        <div className="hv-surface p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-xs font-semibold text-[var(--text-muted)]">{isHindi ? 'शेष भुगतान (Outstanding Dues)' : 'Outstanding Payable Dues'}</div>
            <div className="text-base sm:text-lg font-bold text-rose-500 font-mono tabular-nums mt-0.5">{formatCurrency(totalPayable, currency)}</div>
            <div className="text-[11px] text-rose-500 font-medium">Payable to Suppliers</div>
          </div>
          <div className="p-2.5 hv-pill-rose rounded-xl border">
            <Clock className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="shrink-0 sticky top-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 border-b">
        <div className="flex items-center gap-2 overflow-x-auto flex-nowrap">
          <button
            onClick={() => setActiveTab('BILLS')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'BILLS'
                ? 'bg-amber-600 text-white hv-keep-white shadow-lg shadow-amber-600/30'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{isHindi ? 'परचेज बिल सूची' : 'Purchase Bills'} ({bills.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('ORDERS')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'ORDERS'
                ? 'bg-indigo-600 text-white hv-keep-white shadow-lg shadow-indigo-600/30'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>{isHindi ? 'परचेज ऑर्डर (PO)' : 'Purchase Orders'} ({orders.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('DEBIT_NOTES')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'DEBIT_NOTES'
                ? 'bg-rose-600 text-white hv-keep-white shadow-lg shadow-rose-600/30'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isHindi ? 'डेबिट नोट (परचेज रिटर्न)' : 'Debit Notes (Purchase Return)'} ({debitNotes.length})</span>
          </button>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search supplier, bill no, PO, note..."
            className="w-full hv-input border border-[var(--border-subtle)] rounded-xl pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Tab 1: Purchase Bills */}
      {activeTab === 'BILLS' && (
        <div className="flex-1 min-h-0 flex flex-col hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-xl overflow-hidden">
          <div className="shrink-0 p-3 px-4 hv-elevated flex items-center justify-between">
            <h3 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-amber-500" />
              <span>{isHindi ? 'दर्ज परचेज बिल सूची' : 'Vendor Purchase Bills & GST Invoices'}</span>
            </h3>
            <span className="text-xs font-semibold text-[var(--text-muted)]">{filteredBills.length} Bills Found</span>
          </div>

          <div className="flex-1 min-h-0 max-h-[calc(100vh-260px)] overflow-auto">
            <table className="hidden md:table w-full text-left border-collapse text-sm text-[var(--text-primary)]">
              <thead className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-900 text-[var(--text-secondary)] font-bold uppercase text-xs border-b border-slate-200 dark:border-slate-800">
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
                      <td className="p-3 font-mono font-bold text-amber-500">{b.billNumber}</td>
                      <td className="p-3 font-mono text-[var(--text-primary)]">{b.supplierInvoiceNo}</td>
                      <td className="p-3 text-[var(--text-secondary)] whitespace-nowrap">{b.date}</td>
                      <td className="p-3">
                        <div className="font-bold text-[var(--text-primary)]">{b.partyName}</div>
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
                      <td className="p-3 text-right space-x-1 whitespace-nowrap">
                        {onRecordPayment && b.status !== 'CANCELLED' && due > 0.005 && (perms.canCreateEditVouchers || perms.canCreateEditTransactions) && (
                          <button
                            onClick={() => {
                              setRecordPayModal(b);
                              setPayAmount(due);
                              setPayMode('CASH');
                              setPayAccountId(cashLedgers[0]?.id || 'acc_cash');
                            }}
                            className="px-2 py-1 hv-pill-emerald border rounded-lg text-[11px] font-semibold transition"
                            title={isHindi ? 'सप्लायर भुगतान दर्ज करें' : 'Record Vendor Payment'}
                          >
                            + Pay
                          </button>
                        )}
                        {onOpenDebitNoteModal && perms.canCreateEditVouchers && (
                          <button
                            onClick={() => onOpenDebitNoteModal(b)}
                            className="p-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-rose-500 border border-[var(--border-primary)] rounded-lg transition"
                            title={isHindi ? 'इस बिल पर डेबिट नोट (परचेज रिटर्न) जारी करें' : 'Issue Debit Note (Purchase Return)'}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {perms.canExportData && (
                          <button
                            onClick={() => setPrintingBill(b)}
                            className="p-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-indigo-500 border border-[var(--border-primary)] rounded-lg transition"
                            title={isHindi ? 'परचेज वाउचर प्रिंट करें' : 'Print Purchase Voucher'}
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {perms.canCreateEditVouchers && (
                          <button
                            onClick={() => {
                              setEditingBill(b);
                              setSelectedPOForConversion(null);
                              setShowBillModal(true);
                            }}
                            className="p-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-amber-500 border border-[var(--border-primary)] rounded-lg transition"
                            title="Edit Bill"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {perms.canDeleteRecords && (deletingBillId === b.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => {
                                onDeleteBill(b.id);
                                setDeletingBillId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow"
                              title={isHindi ? 'पुष्टि करें - बिल हटाएँ' : 'Confirm Delete'}
                            >
                              {isHindi ? 'हटाएँ?' : 'Confirm?'}
                            </button>
                            <button
                              onClick={() => setDeletingBillId(null)}
                              className="px-1.5 py-1 bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-primary)] text-[10px] rounded"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setDeletingBillId(b.id)}
                            className="p-1.5 bg-[var(--bg-elevated)] hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 border border-[var(--border-primary)] rounded-lg transition"
                            title="Delete Bill"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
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
                          <div className="font-mono font-bold text-xs text-amber-500">{b.billNumber} {b.supplierInvoiceNo ? `· ${b.supplierInvoiceNo}` : ''}</div>
                          <div className="font-bold text-xs text-[var(--text-primary)] truncate">{b.partyName}</div>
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
      )}

      {/* Tab 2: Purchase Orders */}
      {activeTab === 'ORDERS' && (
        <div className="flex-1 min-h-0 flex flex-col hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-xl overflow-hidden">
          <div className="shrink-0 p-3 px-4 hv-elevated flex items-center justify-between">
            <h3 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-500" />
              <span>{isHindi ? 'जारी किए गए परचेज ऑर्डर (PO)' : 'Issued Purchase Orders'}</span>
            </h3>
            <span className="text-xs font-semibold text-[var(--text-muted)]">{filteredOrders.length} POs Found</span>
          </div>

          <div className="flex-1 min-h-0 max-h-[calc(100vh-260px)] overflow-auto">
            <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
              <thead className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-900 text-[var(--text-secondary)] font-bold uppercase text-xs border-b border-slate-200 dark:border-slate-800">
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
                      <td className="p-3 font-mono font-bold text-indigo-500">{o.poNumber}</td>
                      <td className="p-3 text-[var(--text-secondary)] whitespace-nowrap">{o.date}</td>
                      <td className="p-3 text-[var(--text-secondary)] whitespace-nowrap">{o.expectedDeliveryDate}</td>
                      <td className="p-3 font-bold text-[var(--text-primary)]">{o.partyName}</td>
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
                      <td className="p-3 text-right space-x-1">
                        {o.status !== 'FULFILLED' && perms.canCreateEditVouchers && (
                          <button
                            onClick={() => handleConvertPOToBill(o)}
                            className="p-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white hv-keep-white rounded-lg transition font-bold text-[10px] inline-flex items-center gap-1 shadow"
                            title="Convert PO to Purchase Bill"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>{isHindi ? 'बिल में बदलें' : 'To Bill'}</span>
                          </button>
                        )}
                        {perms.canCreateEditVouchers && (
                          <button
                            onClick={() => {
                              setEditingPO(o);
                              setShowPOModal(true);
                            }}
                            className="p-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-indigo-500 border border-[var(--border-primary)] rounded-lg transition"
                            title="Edit PO"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {perms.canDeleteRecords && (deletingPOId === o.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => {
                                onDeletePO(o.id);
                                setDeletingPOId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow"
                              title={isHindi ? 'पुष्टि करें - परचेज ऑर्डर हटाएँ' : 'Confirm Delete'}
                            >
                              {isHindi ? 'हटाएँ?' : 'Confirm?'}
                            </button>
                            <button
                              onClick={() => setDeletingPOId(null)}
                              className="px-1.5 py-1 bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-primary)] text-[10px] rounded"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setDeletingPOId(o.id)}
                            className="p-1.5 bg-[var(--bg-elevated)] hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 border border-[var(--border-primary)] rounded-lg transition"
                            title="Delete PO"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Debit Notes (Purchase Return) */}
      {activeTab === 'DEBIT_NOTES' && (
        <div className="flex-1 min-h-0 flex flex-col hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-xl overflow-hidden">
          <div className="shrink-0 p-3 px-4 hv-elevated flex items-center justify-between">
            <h3 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-rose-500" />
              <span>{isHindi ? 'जारी डेबिट नोट्स (परचेज रिटर्न / Dr. Note)' : 'Issued Debit Notes (Purchase Return / Dr. Note)'}</span>
            </h3>
            <span className="text-xs font-semibold text-[var(--text-muted)]">{filteredDebitNotes.length} Notes</span>
          </div>

          <div className="flex-1 min-h-0 max-h-[calc(100vh-260px)] overflow-auto">
            <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
              <thead className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-900 text-[var(--text-secondary)] font-bold uppercase text-xs border-b border-slate-200 dark:border-slate-800">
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
                      <td className="p-3 font-mono font-bold text-rose-500 whitespace-nowrap">{note.noteNumber}</td>
                      <td className="p-3">
                        <div className="font-bold text-[var(--text-primary)]">{note.partyName}</div>
                        {note.partyGstin && <div className="text-xs font-mono text-[var(--text-muted)]">{note.partyGstin}</div>}
                      </td>
                      <td className="p-3 font-mono text-xs text-[var(--text-secondary)]">
                        {note.originalInvoiceNo || '-'}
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
                      <td className="p-3 text-right space-x-1 whitespace-nowrap">
                        {onPrintDebitCreditNote && perms.canExportData && (
                          <button
                            onClick={() => onPrintDebitCreditNote(note)}
                            className="p-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-indigo-500 border border-[var(--border-primary)] rounded-lg transition"
                            title={isHindi ? 'प्रिंट / PDF डाउनलोड' : 'Print / Download PDF'}
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onEditDebitNote && perms.canCreateEditVouchers && (
                          <button
                            onClick={() => onEditDebitNote(note)}
                            className="p-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-amber-500 border border-[var(--border-primary)] rounded-lg transition"
                            title={isHindi ? 'डेबिट नोट संपादित करें' : 'Edit Debit Note'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDeleteDebitCreditNote && perms.canDeleteRecords && (deletingNoteId === note.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => {
                                onDeleteDebitCreditNote(note.id);
                                setDeletingNoteId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow"
                            >
                              {isHindi ? 'हटाएँ?' : 'Confirm?'}
                            </button>
                            <button
                              onClick={() => setDeletingNoteId(null)}
                              className="px-1.5 py-1 bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-primary)] text-[10px] rounded"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setDeletingNoteId(note.id)}
                            className="p-1.5 bg-[var(--bg-elevated)] hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 border border-[var(--border-primary)] rounded-lg transition"
                            title={isHindi ? 'हटाएँ' : 'Delete Debit Note'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PDF Importer Modal */}
      {showPdfImporter && onAddParty && onAddItem && (
        <PurchaseBillPDFImporter
          data={data}
          isHindi={isHindi}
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
