import React, { useState, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  Filter, 
  FileText, 
  Trash2, 
  CheckCircle2, 
  Clock, 
  DollarSign, 
  Receipt,
  Download,
  Repeat,
  Edit3,
  Truck,
  ScanBarcode,
  RotateCcw,
  Printer,
  ArrowRightLeft,
  ArrowUpRight,
  Check,
  X,
  Package,
  MapPin,
  ExternalLink,
  Info,
  AlertCircle,
  History,
  ClipboardList,
  UserCheck,
  Sparkles
} from 'lucide-react';
import { 
  AppData, 
  SalesInvoice,
  SalesOrder,
  SalesOrderStatus,
  DebitCreditNote, 
  InvoiceStatus, 
  UserRole,
  DeliveryChallanStatus,
  DeliveryChallanReason,
  PartyMaster,
  ItemMaster,
  InvoiceItem
} from '../../types';
import { formatCurrency, saveAppData, getStorageKey } from '../../utils/storage';
import { getCashLedgers, getBankLedgers, generateNextNumber } from '../../utils/accounting';
import { ensureGodowns, resolveDefaultGodownId } from '../../utils/inventoryBatches';
import { getRolePermissions, normalizeUserRole, RolePermissions } from '../../utils/rbac';
import { resolveCompanyTaxProfile } from '../../utils/companyProfile';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';
import { RowActionsMenu, RowActionItem } from '../Common/RowActionsMenu';
import { InvoiceFormModal } from './InvoiceFormModal';
import { PurchaseBillPDFImporter, ImportedBillPayload } from '../Purchases/PurchaseBillPDFImporter';

interface InvoiceListProps {
  data: AppData;
  isHindi: boolean;
  onOpenCreateModal: () => void;
  onOpenCreateChallan?: () => void;
  onOpenBarcodePos?: () => void;
  onPrintInvoice: (inv: SalesInvoice) => void;
  onDeleteInvoice: (invId: string) => void;
  onRecordPayment: (invId: string, amount: number, paymentMode: string, paymentAccountId?: string) => void;
  onEditInvoice?: (inv: SalesInvoice) => void;
  onOpenEWayBillModal?: (selectedInvoiceIds?: string[]) => void;
  onOpenCreditNoteModal?: (prefillInvoice?: SalesInvoice) => void;
  onEditCreditNote?: (note: DebitCreditNote) => void;
  onPrintDebitCreditNote?: (note: DebitCreditNote) => void;
  onDeleteDebitCreditNote?: (noteId: string) => void;
  onSaveInvoice?: (inv: SalesInvoice, options?: { autoPrint?: boolean }) => void;
  onConvertChallanToInvoice?: (challan: SalesInvoice, newTaxInvoice: SalesInvoice, updatedChallan: SalesInvoice) => void;
  initialSearchQuery?: string;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  onViewAuditHistory?: (entityType: 'SALES_INVOICE', entityId: string, entityNumber: string) => void;
  onOpenPartyLedger?: (partyIdOrName: string) => void;
  onAddParty?: (party: PartyMaster) => void;
  onAddItem?: (item: ItemMaster) => void;
  allowAiScanner?: boolean;
  aiScannerLockReason?: 'NONE' | 'PLAN_UPGRADE' | 'AMC_EXPIRED' | 'TRIAL_EXPIRED';
  onUpgradePlan?: () => void;
  onScanVaultUpdated?: () => void;
  onRecordAuditLog?: (action: string, details: string) => void;
}

export const InvoiceList: React.FC<InvoiceListProps> = ({
  data,
  isHindi,
  onOpenCreateModal,
  onOpenCreateChallan,
  onOpenBarcodePos,
  onPrintInvoice,
  onDeleteInvoice,
  onRecordPayment,
  onEditInvoice,
  onOpenEWayBillModal,
  onOpenCreditNoteModal,
  onEditCreditNote,
  onPrintDebitCreditNote,
  onDeleteDebitCreditNote,
  onSaveInvoice,
  onConvertChallanToInvoice,
  initialSearchQuery = '',
  activeUserRole,
  permissions,
  onViewAuditHistory,
  onOpenPartyLedger,
  onAddParty,
  onAddItem,
  allowAiScanner = true,
  aiScannerLockReason = 'NONE',
  onUpgradePlan,
  onScanVaultUpdated,
  onRecordAuditLog,
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const currency = data.company.currency;
  const taxProfile = resolveCompanyTaxProfile(data.company);
  const ewayBillActive =
    taxProfile.country.toLowerCase() === 'india' || Boolean(taxProfile.ewayBillEnabled);
  const [activeSubTab, setActiveSubTab] = useState<'INVOICES' | 'SALES_ORDERS' | 'DELIVERY_CHALLANS' | 'CREDIT_NOTES'>('INVOICES');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [soStatusFilter, setSoStatusFilter] = useState<string>('ALL');
  const [challanStatusFilter, setChallanStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState<string>(initialSearchQuery);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [deletingSoId, setDeletingSoId] = useState<string | null>(null);

  // AI Bill Importer (Sales Single PDF/OCR + Multi-File Batch + Rapid Grid) state & safe sequential refs
  const [showSalesPdfImporter, setShowSalesPdfImporter] = useState(false);
  const [salesBatchNotice, setSalesBatchNotice] = useState<string | null>(null);
  const latestDataRef = React.useRef<AppData>(data);
  const latestOnSaveInvoiceRef = React.useRef(onSaveInvoice);
  const pendingSaveResolversRef = React.useRef<Array<() => void>>([]);
  const pendingExtraPartiesRef = React.useRef<PartyMaster[]>([]);
  const pendingExtraItemsRef = React.useRef<ItemMaster[]>([]);

  React.useEffect(() => {
    latestDataRef.current = data;
    latestOnSaveInvoiceRef.current = onSaveInvoice;
    if (pendingSaveResolversRef.current.length > 0) {
      const resolvers = pendingSaveResolversRef.current.splice(0, pendingSaveResolversRef.current.length);
      resolvers.forEach((fn) => fn());
    }
  }, [data, onSaveInvoice]);

  React.useEffect(() => {
    const handleMergePartiesAndItemsOnSave = (evt: Event) => {
      if (pendingExtraPartiesRef.current.length === 0 && pendingExtraItemsRef.current.length === 0) return;
      const detail = (evt as CustomEvent<AppData | undefined>).detail;
      if (!detail) return;
      const existingPartyIds = new Set((detail.parties || []).map((p) => p.id));
      const existingItemIds = new Set((detail.items || []).map((it) => it.id));
      const missingParties = pendingExtraPartiesRef.current.filter((p) => !existingPartyIds.has(p.id));
      const missingItems = pendingExtraItemsRef.current.filter((it) => !existingItemIds.has(it.id));
      if (missingParties.length === 0 && missingItems.length === 0) return;
      try {
        const mergedSnapshot: AppData = {
          ...detail,
          parties: [...(detail.parties || []), ...missingParties],
          items: [...(detail.items || []), ...missingItems],
        };
        saveAppData(mergedSnapshot, undefined, { immediate: true, suppressCloudEvent: true });
      } catch {
        // Ignore storage merge errors
      }
    };
    window.addEventListener('sna_data_saved', handleMergePartiesAndItemsOnSave);
    return () => window.removeEventListener('sna_data_saved', handleMergePartiesAndItemsOnSave);
  }, []);

  const recordImportedParty = React.useCallback((party: PartyMaster) => {
    if (!pendingExtraPartiesRef.current.some((p) => p.id === party.id)) {
      pendingExtraPartiesRef.current = [...pendingExtraPartiesRef.current, party];
    }
    if (onAddParty) {
      onAddParty(party);
    } else {
      try {
        const storageKey = getStorageKey();
        const raw = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : null;
        const base: AppData = raw ? { ...latestDataRef.current, ...JSON.parse(raw) } : latestDataRef.current;
        if (!(base.parties || []).some((p) => p.id === party.id)) {
          saveAppData({ ...base, parties: [...(base.parties || []), party] }, undefined, { immediate: true });
        }
      } catch {
        // Ignore localStorage fallback errors
      }
    }
  }, [onAddParty]);

  const recordImportedItem = React.useCallback((item: ItemMaster) => {
    if (!pendingExtraItemsRef.current.some((it) => it.id === item.id)) {
      pendingExtraItemsRef.current = [...pendingExtraItemsRef.current, item];
    }
    if (onAddItem) {
      onAddItem(item);
    } else {
      try {
        const storageKey = getStorageKey();
        const raw = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : null;
        const base: AppData = raw ? { ...latestDataRef.current, ...JSON.parse(raw) } : latestDataRef.current;
        if (!(base.items || []).some((it) => it.id === item.id)) {
          saveAppData({ ...base, items: [...(base.items || []), item] }, undefined, { immediate: true });
        }
      } catch {
        // Ignore localStorage fallback errors
      }
    }
  }, [onAddItem]);

  const importerMergedData = React.useMemo<AppData>(() => {
    const existingPIds = new Set((data.parties || []).map((p) => p.id));
    const existingIIds = new Set((data.items || []).map((it) => it.id));
    const extraP = pendingExtraPartiesRef.current.filter((p) => !existingPIds.has(p.id));
    const extraI = pendingExtraItemsRef.current.filter((it) => !existingIIds.has(it.id));
    if (extraP.length === 0 && extraI.length === 0) return data;
    return {
      ...data,
      parties: [...(data.parties || []), ...extraP],
      items: [...(data.items || []), ...extraI],
    };
  }, [data]);

  const waitForNextInvoiceCommit = React.useCallback(() => {
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      pendingSaveResolversRef.current.push(done);
      setTimeout(done, 140);
    });
  }, []);

  const handlePostImportedSalesBills = React.useCallback(async (importedBills: ImportedBillPayload[]) => {
    if (!importedBills || importedBills.length === 0) return;
    const baseData = latestDataRef.current;
    const activeTaxProfile = resolveCompanyTaxProfile(baseData.company);
    const isSellerComposition = activeTaxProfile.isComposition;
    const forceZeroTax = !activeTaxProfile.shouldChargeGstOnSales;
    const godownsList = ensureGodowns(baseData.godowns);
    const defGodownId = resolveDefaultGodownId(godownsList);
    const defGodown = godownsList.find((g) => g.id === defGodownId) || godownsList[0];

    const syntheticInvoices: SalesInvoice[] = [...(baseData.invoices || [])];
    const usedNumbersLower = new Set<string>(
      syntheticInvoices.map((inv) => (inv.invoiceNumber || '').trim().toLowerCase()).filter(Boolean)
    );

    let savedCount = 0;
    for (let i = 0; i < importedBills.length; i++) {
      const imp = importedBills[i];
      if (imp.newParty) {
        recordImportedParty(imp.newParty);
      }
      if (imp.newItems && imp.newItems.length > 0) {
        imp.newItems.forEach((ni) => recordImportedItem(ni));
      }

      const rawNo = (imp.supplierInvoiceNo || '').trim();
      let finalInvNo = rawNo || generateNextNumber('INV', syntheticInvoices);
      if (usedNumbersLower.has(finalInvNo.toLowerCase())) {
        finalInvNo = generateNextNumber('INV', syntheticInvoices);
        if (usedNumbersLower.has(finalInvNo.toLowerCase())) {
          finalInvNo = `${finalInvNo}-${i + 1}`;
        }
      }
      usedNumbersLower.add(finalInvNo.toLowerCase());

      const allParties = [...(latestDataRef.current.parties || []), ...pendingExtraPartiesRef.current];
      const matchedParty = allParties.find((p) => p.id === imp.partyId) || imp.newParty;

      const sanitizedItems: InvoiceItem[] = (imp.items || []).map((it) => {
        const sub = (Number(it.quantity) || 0) * (Number(it.rate) || 0) * (1 - (Number(it.discountPercent) || 0) / 100);
        const tRate = (isSellerComposition || forceZeroTax) ? 0 : (Number(it.taxRate) || 0);
        const tAmt = (isSellerComposition || forceZeroTax) ? 0 : Math.round(((sub * tRate) / 100) * 100) / 100;
        return {
          ...it,
          godownId: it.godownId || defGodownId,
          stockDeductionQty: Number(it.quantity) || 0,
          taxRate: tRate,
          taxAmount: tAmt,
          totalAmount: Math.round((sub + tAmt) * 100) / 100,
        };
      });

      const grossSubtotal = Math.round(sanitizedItems.reduce((acc, c) => acc + (Number(c.quantity) || 0) * (Number(c.rate) || 0), 0) * 100) / 100;
      const totalDiscount = Math.round(sanitizedItems.reduce((acc, c) => acc + (Number(c.quantity) || 0) * (Number(c.rate) || 0) * ((Number(c.discountPercent) || 0) / 100), 0) * 100) / 100;
      const totalTaxVal = (isSellerComposition || forceZeroTax)
        ? 0
        : Math.round(sanitizedItems.reduce((acc, c) => acc + (Number(c.taxAmount) || 0), 0) * 100) / 100;
      const isInter = (isSellerComposition || forceZeroTax) ? false : Boolean(imp.isInterState);
      const cgstAmt = isInter ? 0 : Math.round((totalTaxVal / 2) * 100) / 100;
      const sgstAmt = isInter ? 0 : Math.round((totalTaxVal - cgstAmt) * 100) / 100;
      const igstAmt = isInter ? totalTaxVal : 0;
      const rOff = Number(imp.roundOff) || 0;
      const grandTot = Math.max(0, Math.round((grossSubtotal - totalDiscount + cgstAmt + sgstAmt + igstAmt + rOff) * 100) / 100);
      const invType = (isSellerComposition || forceZeroTax || totalTaxVal <= 0) ? 'EXEMPT' : 'TAX_INVOICE';
      const resolvedGstin = (imp.partyGstin || matchedParty?.gstin || '').trim().toUpperCase();

      const newInvoice: SalesInvoice = {
        id: `inv_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        invoiceNumber: finalInvNo,
        date: imp.date,
        dueDate: imp.dueDate && imp.dueDate >= imp.date ? imp.dueDate : imp.date,
        invoiceType: invType,
        godownId: defGodownId,
        godownName: defGodown?.name || 'Main Godown',
        partyId: imp.partyId,
        partyName: matchedParty?.name || imp.partyName || imp.createdVendorName || 'Customer',
        partyGstin: resolvedGstin && resolvedGstin !== 'URP' ? resolvedGstin : 'URP',
        partyGstCategory: resolvedGstin && resolvedGstin !== 'URP' && resolvedGstin.length === 15 ? 'REGULAR' : 'UNREGISTERED',
        partyAddress: matchedParty?.address || '',
        partyState: matchedParty?.state || baseData.company.state,
        placeOfSupply: matchedParty?.state || baseData.company.state,
        isInterState: isInter,
        items: sanitizedItems,
        subtotal: grossSubtotal,
        totalDiscount,
        cgstAmount: cgstAmt,
        sgstAmount: sgstAmt,
        igstAmount: igstAmt,
        cessAmount: 0,
        totalTax: totalTaxVal,
        roundOff: rOff,
        registrationTypeAtSupply:
          invType === 'TAX_INVOICE' && activeTaxProfile.gstRegistrationType === 'UNREGISTERED'
            ? 'REGULAR'
            : activeTaxProfile.gstRegistrationType,
        grandTotal: grandTot,
        amountPaid: 0,
        paymentMode: 'CREDIT',
        paymentAccountId: undefined,
        showAdvanceOnInvoice: false,
        status: 'UNPAID',
        notes: imp.notes || 'Imported via AI Bill Importer',
        isRecurring: false,
        frequency: 'NONE',
        shippingName: matchedParty?.name || imp.partyName || 'Customer',
        shippingGstin: resolvedGstin && resolvedGstin !== 'URP' ? resolvedGstin : 'URP',
        shippingAddress: matchedParty?.address || '',
        shippingState: matchedParty?.state || baseData.company.state,
      };

      syntheticInvoices.unshift(newInvoice);
      const saveFn = latestOnSaveInvoiceRef.current;
      if (saveFn) {
        saveFn(newInvoice, { autoPrint: false });
        await waitForNextInvoiceCommit();
      } else {
        const snapshot = latestDataRef.current;
        const nextSnap: AppData = { ...snapshot, invoices: [newInvoice, ...(snapshot.invoices || [])] };
        saveAppData(nextSnap, undefined, { immediate: true });
        window.dispatchEvent(new Event('sna_data_saved'));
      }
      savedCount++;
    }

    setShowSalesPdfImporter(false);
    setActiveSubTab('INVOICES');
    setSalesBatchNotice(
      isHindi
        ? `✅ सफलतापूर्वक ${savedCount} सेल्स इनवॉइस पोस्ट किए गए (ग्राहक लेजर ऑटो-अपडेटेड)!`
        : `✅ Created ${savedCount} Sales Invoice${savedCount > 1 ? 's' : ''} cleanly (Customer & Sales Ledgers auto-updated).`
    );
    setTimeout(() => setSalesBatchNotice(null), 9000);
  }, [isHindi, recordImportedItem, recordImportedParty, waitForNextInvoiceCommit]);

  // Sales Orders state (stored on AppData.salesOrders inside existing storage key — zero ledger/GST/stock impact until converted)
  const readSalesOrdersFromStorage = React.useCallback((fallbackOrders?: SalesOrder[]): SalesOrder[] => {
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem(getStorageKey()) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.salesOrders)) {
          return parsed.salesOrders as SalesOrder[];
        }
      }
    } catch {
      // Ignore storage read errors and fall back to prop data
    }
    return Array.isArray(fallbackOrders) ? fallbackOrders : [];
  }, []);

  const [allSalesOrders, setAllSalesOrders] = useState<SalesOrder[]>(() =>
    readSalesOrdersFromStorage(data.salesOrders)
  );
  const latestAllSalesOrdersRef = React.useRef<SalesOrder[]>(allSalesOrders);
  const hasLocalSoMutationRef = React.useRef<boolean>(false);

  React.useEffect(() => {
    latestAllSalesOrdersRef.current = allSalesOrders;
  }, [allSalesOrders]);

  React.useEffect(() => {
    if (Array.isArray(data.salesOrders) && data.salesOrders.length > 0 && !hasLocalSoMutationRef.current) {
      setAllSalesOrders(data.salesOrders);
      latestAllSalesOrdersRef.current = data.salesOrders;
    }
  }, [data.salesOrders]);

  // Preserve locally saved salesOrders when App.tsx flushes a debounced save with stale state
  React.useEffect(() => {
    const handleExternalSave = (evt: Event) => {
      const detail = (evt as CustomEvent<AppData | undefined>).detail;
      if (!hasLocalSoMutationRef.current) {
        if (detail && Array.isArray(detail.salesOrders)) {
          setAllSalesOrders(detail.salesOrders);
          latestAllSalesOrdersRef.current = detail.salesOrders;
        }
        return;
      }
      const savedOrders = detail?.salesOrders;
      const desiredOrders = latestAllSalesOrdersRef.current;
      if (!Array.isArray(savedOrders) || JSON.stringify(savedOrders) !== JSON.stringify(desiredOrders)) {
        try {
          const storageKey = getStorageKey();
          const raw = localStorage.getItem(storageKey);
          const latestSnapshot: AppData = raw ? { ...data, ...JSON.parse(raw), salesOrders: desiredOrders } : { ...data, salesOrders: desiredOrders };
          saveAppData(latestSnapshot, undefined, { immediate: true, suppressCloudEvent: true });
        } catch {
          // Ignore storage merge errors
        }
      }
    };
    window.addEventListener('sna_data_saved', handleExternalSave);
    return () => window.removeEventListener('sna_data_saved', handleExternalSave);
  }, [data]);

  const [showSoModal, setShowSoModal] = useState(false);
  const [editingSo, setEditingSo] = useState<SalesOrder | null>(null);
  const [soConvertSuccessBanner, setSoConvertSuccessBanner] = useState<{
    soNumber: string;
    invNo: string;
    invId: string;
  } | null>(null);

  const persistSalesOrders = React.useCallback((nextOrders: SalesOrder[]) => {
    hasLocalSoMutationRef.current = true;
    latestAllSalesOrdersRef.current = nextOrders;
    setAllSalesOrders(nextOrders);
    try {
      const storageKey = getStorageKey();
      const raw = typeof window !== 'undefined' ? localStorage.getItem(storageKey) : null;
      const baseSnapshot: AppData = raw ? { ...data, ...JSON.parse(raw) } : data;
      saveAppData({ ...baseSnapshot, salesOrders: nextOrders }, undefined, { immediate: true });
    } catch {
      saveAppData({ ...data, salesOrders: nextOrders }, undefined, { immediate: true });
    }
  }, [data]);

  // Delivery Challan tracking & quick-edit modal states
  const [convertSuccessBanner, setConvertSuccessBanner] = useState<{
    challanNo: string;
    invNo: string;
    invId: string;
  } | null>(null);
  const [quickEditChallan, setQuickEditChallan] = useState<SalesInvoice | null>(null);
  const [quickVehicleNo, setQuickVehicleNo] = useState('');
  const [quickTransporterName, setQuickTransporterName] = useState('');
  const [quickDriverName, setQuickDriverName] = useState('');
  const [quickChallanReason, setQuickChallanReason] = useState<string>('Supply on Approval');
  const [quickDeliveryStatus, setQuickDeliveryStatus] = useState<DeliveryChallanStatus>('Pending Dispatch');

  React.useEffect(() => {
    if (initialSearchQuery) {
      setSearch(initialSearchQuery);
    }
  }, [initialSearchQuery]);
  const cashLedgers = useMemo(() => getCashLedgers(data), [data]);
  const bankLedgers = useMemo(() => getBankLedgers(data), [data]);
  const [recordPayModal, setRecordPayModal] = useState<SalesInvoice | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState<string>('CASH');
  const [payAccountId, setPayAccountId] = useState<string>(() => cashLedgers[0]?.id || 'acc_cash');

  const versionCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of (data.auditVersions || [])) {
      if (v.entityType === 'SALES_INVOICE') {
        map.set(v.entityId, Math.max(map.get(v.entityId) || 1, v.versionNumber));
      }
    }
    return map;
  }, [data.auditVersions]);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Separate regular invoices and delivery challans cleanly
  const regularInvoices = useMemo(
    () => data.invoices.filter((inv) => inv.invoiceType !== 'DELIVERY_CHALLAN'),
    [data.invoices]
  );

  const allDeliveryChallans = useMemo(
    () => data.invoices.filter((inv) => inv.invoiceType === 'DELIVERY_CHALLAN'),
    [data.invoices]
  );

  const openChallansCount = useMemo(
    () => allDeliveryChallans.filter((c) => (c.deliveryStatus || 'Pending Dispatch') !== 'Converted to Invoice').length,
    [allDeliveryChallans]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return regularInvoices.filter((inv) => {
      if (filterStatus !== 'ALL' && inv.status !== filterStatus) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.partyName.toLowerCase().includes(q) ||
        (inv.partyGstin && inv.partyGstin.toLowerCase().includes(q)) ||
        (inv.sourceChallanNumber && inv.sourceChallanNumber.toLowerCase().includes(q))
      );
    });
  }, [regularInvoices, filterStatus, search]);

  const filteredChallans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDeliveryChallans.filter((c) => {
      const currentStatus = c.deliveryStatus || 'Pending Dispatch';
      if (challanStatusFilter !== 'ALL' && currentStatus !== challanStatusFilter) return false;
      if (!q) return true;
      return (
        c.invoiceNumber.toLowerCase().includes(q) ||
        c.partyName.toLowerCase().includes(q) ||
        (c.partyGstin && c.partyGstin.toLowerCase().includes(q)) ||
        (c.vehicleNo && c.vehicleNo.toLowerCase().includes(q)) ||
        (c.transporterName && c.transporterName.toLowerCase().includes(q)) ||
        (c.driverName && c.driverName.toLowerCase().includes(q)) ||
        (c.challanReason && c.challanReason.toLowerCase().includes(q)) ||
        (c.convertedToInvoiceNumber && c.convertedToInvoiceNumber.toLowerCase().includes(q))
      );
    });
  }, [allDeliveryChallans, challanStatusFilter, search]);

  const creditNotes = useMemo(
    () => (data.debitCreditNotes || []).filter((n) => n.type === 'CREDIT_NOTE'),
    [data.debitCreditNotes]
  );
  const filteredCreditNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return creditNotes;
    return creditNotes.filter((n) => (
      n.noteNumber.toLowerCase().includes(q) ||
      n.partyName.toLowerCase().includes(q) ||
      (n.originalInvoiceNo || '').toLowerCase().includes(q) ||
      (n.partyGstin || '').toLowerCase().includes(q)
    ));
  }, [creditNotes, search]);

  const invoiceSummary = useMemo(() => {
    let totalInvoiced = 0;
    let totalCollected = 0;
    for (const inv of regularInvoices) {
      totalInvoiced += Number(inv.grandTotal) || 0;
      totalCollected += Number(inv.amountPaid) || 0;
    }
    return {
      totalInvoiced,
      totalCollected,
      totalDue: Math.max(0, totalInvoiced - totalCollected),
    };
  }, [regularInvoices]);

  const filteredInvoiceTotals = useMemo(() => {
    let totalDiscount = 0;
    let grandTotal = 0;
    let totalPaid = 0;
    let totalDue = 0;
    for (const inv of filtered) {
      const lineDiscSum = (inv.items || []).reduce(
        (s, it) => s + (Number(it.quantity) || 0) * (Number(it.rate) || 0) * ((Number(it.discountPercent) || 0) / 100),
        0
      );
      const invDiscount = Number(inv.totalDiscount) > 0 ? Number(inv.totalDiscount) : Math.round(lineDiscSum * 100) / 100;
      const gTotal = Number(inv.grandTotal) || 0;
      const paid = Number(inv.amountPaid) || 0;
      totalDiscount += invDiscount;
      grandTotal += gTotal;
      totalPaid += paid;
      totalDue += gTotal - paid;
    }
    return { totalDiscount, grandTotal, totalPaid, totalDue };
  }, [filtered]);

  const filteredChallanTotals = useMemo(() => {
    let grandTotal = 0;
    for (const c of filteredChallans) grandTotal += Number(c.grandTotal) || 0;
    return { grandTotal };
  }, [filteredChallans]);

  const companySalesOrders = useMemo(
    () => allSalesOrders.filter((so) => !so.companyId || so.companyId === data.company.id),
    [allSalesOrders, data.company.id]
  );

  const openSalesOrdersCount = useMemo(
    () => companySalesOrders.filter((so) => so.status !== 'CONVERTED' && so.status !== 'CANCELLED').length,
    [companySalesOrders]
  );

  const filteredSalesOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companySalesOrders.filter((so) => {
      if (soStatusFilter !== 'ALL' && so.status !== soStatusFilter) return false;
      if (!q) return true;
      return (
        so.soNumber.toLowerCase().includes(q) ||
        so.partyName.toLowerCase().includes(q) ||
        (so.salesperson && so.salesperson.toLowerCase().includes(q)) ||
        (so.convertedToInvoiceNumber && so.convertedToInvoiceNumber.toLowerCase().includes(q)) ||
        (so.partyGstin && so.partyGstin.toLowerCase().includes(q))
      );
    });
  }, [companySalesOrders, soStatusFilter, search]);

  const filteredSalesOrderTotals = useMemo(() => {
    let grandTotal = 0;
    for (const so of filteredSalesOrders) grandTotal += Number(so.grandTotal) || 0;
    return { grandTotal };
  }, [filteredSalesOrders]);

  const filteredCreditNoteTotals = useMemo(() => {
    let totalTax = 0;
    let grandTotal = 0;
    for (const n of filteredCreditNotes) {
      totalTax += Number(n.totalTax) || 0;
      grandTotal += Number(n.grandTotal) || 0;
    }
    return { totalTax, grandTotal };
  }, [filteredCreditNotes]);

  const invoiceTabs: ModuleHeaderTab[] = [
    { id: 'INVOICES', label: isHindi ? 'सेल इनवॉइस' : 'Sales Invoices', icon: Receipt, badge: regularInvoices.length },
    {
      id: 'SALES_ORDERS',
      label: isHindi ? 'सेल्स ऑर्डर' : 'Sales Orders',
      icon: ClipboardList,
      badge: companySalesOrders.length,
    },
    {
      id: 'DELIVERY_CHALLANS',
      label: isHindi ? 'डिलीवरी चालान' : 'Delivery Challans',
      icon: Truck,
      badge: openChallansCount > 0 ? `${openChallansCount} open` : allDeliveryChallans.length,
    },
    { id: 'CREDIT_NOTES', label: isHindi ? 'क्रेडिट नोट' : 'Credit Notes', icon: RotateCcw, badge: creditNotes.length },
  ];

  const activeInvoiceFilterCount =
    (search.trim() ? 1 : 0) +
    (activeSubTab === 'INVOICES' && filterStatus !== 'ALL' ? 1 : 0) +
    (activeSubTab === 'SALES_ORDERS' && soStatusFilter !== 'ALL' ? 1 : 0) +
    (activeSubTab === 'DELIVERY_CHALLANS' && challanStatusFilter !== 'ALL' ? 1 : 0);

  // Sales Order handlers (strictly non-accounting until converted)
  const handleSaveSalesOrder = (so: SalesOrder) => {
    const exists = allSalesOrders.some((x) => x.id === so.id);
    const nextOrders = exists
      ? allSalesOrders.map((x) => (x.id === so.id ? so : x))
      : [so, ...allSalesOrders];
    persistSalesOrders(nextOrders);
    setShowSoModal(false);
    setEditingSo(null);
    setActiveSubTab('SALES_ORDERS');
  };

  const handleDeleteSalesOrder = (soId: string) => {
    if (!perms.canCreateEditTransactions) return;
    const nextOrders = allSalesOrders.filter((x) => x.id !== soId);
    persistSalesOrders(nextOrders);
    setDeletingSoId(null);
  };

  const handlePrintSalesOrder = (so: SalesOrder) => {
    const previewInvoice: SalesInvoice = {
      id: so.id,
      docType: 'SALES_ORDER',
      invoiceNumber: so.soNumber,
      date: so.date,
      dueDate: so.expectedDeliveryDate || so.date,
      invoiceType: 'PROFORMA',
      godownId: so.godownId,
      godownName: so.godownName,
      partyId: so.partyId,
      partyName: so.partyName,
      partyGstin: so.partyGstin || 'URP',
      partyGstCategory: so.partyGstCategory,
      partyAddress: so.partyAddress,
      partyState: so.partyState,
      placeOfSupply: so.placeOfSupply || so.partyState,
      isInterState: so.isInterState,
      items: so.items || [],
      subtotal: so.subtotal,
      totalDiscount: so.totalDiscount || 0,
      cgstAmount: so.cgstAmount,
      sgstAmount: so.sgstAmount,
      igstAmount: so.igstAmount,
      cessAmount: so.cessAmount || 0,
      totalTax: so.totalTax,
      roundOff: so.roundOff || 0,
      grandTotal: so.grandTotal,
      amountPaid: 0,
      paymentMode: 'CREDIT',
      status: 'UNPAID',
      salesperson: so.salesperson,
      orderReferenceNo: so.soNumber,
      orderDate: so.date,
      termsOfDelivery: so.termsOfDelivery,
      termsOfPayment: so.termsOfPayment,
      notes: `SALES ORDER (${so.status}) • SO No: ${so.soNumber} • Expected Delivery: ${so.expectedDeliveryDate}${so.salesperson ? ` • Salesperson: ${so.salesperson}` : ''}${so.notes ? `\n${so.notes}` : ''}`,
    };
    onPrintInvoice(previewInvoice);
  };

  const handleConvertSalesOrderToInvoice = (so: SalesOrder) => {
    if (!perms.canCreateEditTransactions) return;
    if (so.status === 'CONVERTED' && so.convertedToInvoiceId) return;

    const nextInvNumber = generateNextNumber('INV', data.invoices);
    const todayIso = new Date().toISOString().split('T')[0];
    const matchedParty = (data.parties || []).find((p) => p.id === so.partyId);
    const creditDays = matchedParty?.creditDays && matchedParty.creditDays > 0 ? matchedParty.creditDays : 15;
    const dueObj = new Date(todayIso);
    dueObj.setDate(dueObj.getDate() + creditDays);
    const nextDueDate = dueObj.toISOString().split('T')[0];

    const newTaxInvoice: SalesInvoice = {
      id: `inv_from_so_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      docType: 'INVOICE',
      invoiceNumber: nextInvNumber,
      invoiceType: 'TAX_INVOICE',
      date: todayIso,
      dueDate: nextDueDate,
      godownId: so.godownId,
      godownName: so.godownName,
      partyId: so.partyId,
      partyName: so.partyName,
      partyGstin: so.partyGstin || matchedParty?.gstin || 'URP',
      partyGstCategory: so.partyGstCategory || matchedParty?.gstCategory,
      partyAddress: so.partyAddress || matchedParty?.address,
      partyState: so.partyState || matchedParty?.state,
      placeOfSupply: so.placeOfSupply || so.partyState || matchedParty?.state,
      isInterState: so.isInterState,
      items: (so.items || []).map((line) => ({ ...line })),
      subtotal: so.subtotal,
      totalDiscount: so.totalDiscount || 0,
      cgstAmount: so.cgstAmount,
      sgstAmount: so.sgstAmount,
      igstAmount: so.igstAmount,
      cessAmount: so.cessAmount || 0,
      totalTax: so.totalTax,
      roundOff: so.roundOff || 0,
      grandTotal: so.grandTotal,
      amountPaid: 0,
      paymentMode: 'CREDIT',
      status: 'UNPAID',
      salesperson: so.salesperson,
      orderReferenceNo: so.soNumber,
      orderDate: so.date,
      sourceSalesOrderId: so.id,
      sourceSalesOrderNumber: so.soNumber,
      termsOfDelivery: so.termsOfDelivery,
      termsOfPayment: so.termsOfPayment,
      notes: (so.notes ? `${so.notes}\n` : '') + `Tax Invoice converted from Sales Order #${so.soNumber} (Order Date: ${so.date}).`,
    };

    const updatedOrder: SalesOrder = {
      ...so,
      status: 'CONVERTED',
      convertedToInvoiceId: newTaxInvoice.id,
      convertedToInvoiceNumber: nextInvNumber,
    };

    const nextOrders = allSalesOrders.map((x) => (x.id === so.id ? updatedOrder : x));
    persistSalesOrders(nextOrders);

    if (onSaveInvoice) {
      onSaveInvoice(newTaxInvoice, { autoPrint: false });
    } else {
      const updatedInvoices = [newTaxInvoice, ...data.invoices];
      saveAppData({ ...data, invoices: updatedInvoices, salesOrders: nextOrders }, undefined, { immediate: true });
      window.dispatchEvent(new Event('sna_data_saved'));
    }

    setSoConvertSuccessBanner({
      soNumber: so.soNumber,
      invNo: nextInvNumber,
      invId: newTaxInvoice.id,
    });
  };

  // 1-Click Convert Delivery Challan to Tax Invoice handler
  const handleConvertChallanToInvoice = (challan: SalesInvoice) => {
    if (!perms.canCreateEditTransactions) return;
    if ((challan.deliveryStatus || '') === 'Converted to Invoice' || challan.convertedToInvoiceId) {
      return;
    }

    const nextInvNumber = generateNextNumber('INV', data.invoices);
    const todayIso = new Date().toISOString().split('T')[0];

    const newTaxInvoice: SalesInvoice = {
      ...challan,
      id: `inv_converted_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      invoiceNumber: nextInvNumber,
      invoiceType: 'TAX_INVOICE',
      date: todayIso,
      dueDate: challan.dueDate || todayIso,
      status: 'UNPAID',
      amountPaid: 0,
      paymentMode: 'CREDIT',
      paymentAccountId: undefined,
      paymentBreakdown: undefined,
      showAdvanceOnInvoice: false,
      advanceNote: undefined,
      deliveryStatus: undefined,
      convertedToInvoiceId: undefined,
      convertedToInvoiceNumber: undefined,
      sourceChallanId: challan.id,
      sourceChallanNumber: challan.invoiceNumber,
      deliveryNoteNo: challan.invoiceNumber,
      deliveryNoteDate: challan.date,
      skipStockDeduction: true,
      // Zero out stock deduction quantity to prevent duplicate inventory deduction
      items: (challan.items || []).map((line) => ({
        ...line,
        stockDeductionQty: 0,
      })),
      notes: (challan.notes ? challan.notes + '\n' : '') + `Tax Invoice converted from Delivery Challan #${challan.invoiceNumber}. Goods were dispatched on ${challan.date} (Vehicle: ${challan.vehicleNo || 'N/A'}).`
    };

    const updatedChallan: SalesInvoice = {
      ...challan,
      deliveryStatus: 'Converted to Invoice',
      convertedToInvoiceId: newTaxInvoice.id,
      convertedToInvoiceNumber: nextInvNumber
    };

    if (onConvertChallanToInvoice) {
      onConvertChallanToInvoice(challan, newTaxInvoice, updatedChallan);
    } else if (onSaveInvoice) {
      onSaveInvoice(updatedChallan, { autoPrint: false });
      onSaveInvoice(newTaxInvoice, { autoPrint: false });
    } else {
      const updatedInvoices = [
        newTaxInvoice,
        ...data.invoices.map((i) => (i.id === challan.id ? updatedChallan : i))
      ];
      saveAppData({ ...data, invoices: updatedInvoices });
      window.dispatchEvent(new Event('sna_data_saved'));
    }

    setConvertSuccessBanner({
      challanNo: challan.invoiceNumber,
      invNo: nextInvNumber,
      invId: newTaxInvoice.id
    });
  };

  // Quick delivery status update handler
  const handleUpdateDeliveryStatus = (challan: SalesInvoice, newStatus: DeliveryChallanStatus) => {
    if (!perms.canCreateEditTransactions) return;
    if (newStatus === 'Converted to Invoice') {
      handleConvertChallanToInvoice(challan);
      return;
    }
    const updatedChallan: SalesInvoice = {
      ...challan,
      deliveryStatus: newStatus
    };
    if (onSaveInvoice) {
      onSaveInvoice(updatedChallan, { autoPrint: false });
    } else {
      const updatedInvoices = data.invoices.map((i) => (i.id === challan.id ? updatedChallan : i));
      saveAppData({ ...data, invoices: updatedInvoices });
      window.dispatchEvent(new Event('sna_data_saved'));
    }
  };

  // Quick Transport Modal handlers
  const openQuickEditTransport = (challan: SalesInvoice) => {
    setQuickEditChallan(challan);
    setQuickVehicleNo(challan.vehicleNo || '');
    setQuickTransporterName(challan.transporterName || challan.shippedVia || '');
    setQuickDriverName(challan.driverName || '');
    setQuickChallanReason(challan.challanReason || 'Supply on Approval');
    setQuickDeliveryStatus((challan.deliveryStatus as DeliveryChallanStatus) || 'Pending Dispatch');
  };

  const handleSaveQuickTransport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEditChallan) return;
    if (quickDeliveryStatus === 'Converted to Invoice' && (quickEditChallan.deliveryStatus || '') !== 'Converted to Invoice') {
      const updatedBeforeConvert: SalesInvoice = {
        ...quickEditChallan,
        vehicleNo: quickVehicleNo.trim().toUpperCase(),
        transporterName: quickTransporterName.trim(),
        driverName: quickDriverName.trim(),
        challanReason: quickChallanReason,
      };
      setQuickEditChallan(null);
      handleConvertChallanToInvoice(updatedBeforeConvert);
      return;
    }
    const updated: SalesInvoice = {
      ...quickEditChallan,
      vehicleNo: quickVehicleNo.trim().toUpperCase(),
      transporterName: quickTransporterName.trim(),
      driverName: quickDriverName.trim(),
      challanReason: quickChallanReason,
      deliveryStatus: quickDeliveryStatus
    };
    if (onSaveInvoice) {
      onSaveInvoice(updated, { autoPrint: false });
    } else {
      const updatedInvoices = data.invoices.map((i) => (i.id === quickEditChallan.id ? updated : i));
      saveAppData({ ...data, invoices: updatedInvoices });
      window.dispatchEvent(new Event('sna_data_saved'));
    }
    setQuickEditChallan(null);
  };

  const getStatusBadgeClass = (status?: string) => {
    switch (status) {
      case 'In Transit':
        return 'bg-sky-500/15 text-sky-500 border-sky-500/30';
      case 'Delivered':
        return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
      case 'Converted to Invoice':
        return 'bg-purple-500/15 text-purple-400 border-purple-500/30';
      case 'Pending Dispatch':
      default:
        return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
    }
  };

  const handlePaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordPayModal) return;
    onRecordPayment(recordPayModal.id, payAmount, payMode, payAccountId);
    setRecordPayModal(null);
  };

  const toggleSelectInvoice = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (selectedIds.length === filtered.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map(i => i.id));
    }
  };

  const handleToggleSelectAllChallans = () => {
    if (selectedIds.length === filteredChallans.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredChallans.map(i => i.id));
    }
  };

  return (
    <div className="w-full space-y-3 pb-8">
      {/* Slim Unified Top Header Bar */}
      <ModuleHeaderBar
        title={isHindi ? 'बिक्री एवं इनवॉइस' : 'Sales & Invoices'}
        badge={`${regularInvoices.length} ${isHindi ? 'इनवॉइस' : 'Invoices'}`}
        tabs={invoiceTabs}
        activeTab={activeSubTab}
        onTabChange={(id) => {
          setActiveSubTab(id as 'INVOICES' | 'SALES_ORDERS' | 'DELIVERY_CHALLANS' | 'CREDIT_NOTES');
          setSelectedIds([]);
        }}
        isHindi={isHindi}
        activeFilterCount={activeInvoiceFilterCount}
        primaryActions={
          <div className="flex items-center gap-1.5 flex-wrap">
            {onOpenBarcodePos && perms.canCreateEditTransactions && (
              <button
                type="button"
                onClick={onOpenBarcodePos}
                className="flex items-center gap-1 hv-pill-cyan border font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                title={isHindi ? 'तेज़ बारकोड काउंटर POS खोलें' : 'Launch High-Speed Barcode POS Counter'}
              >
                <ScanBarcode className="w-3.5 h-3.5" />
                <span>{isHindi ? 'POS' : 'POS'}</span>
              </button>
            )}
            {onOpenEWayBillModal && perms.canCreateEditTransactions && (
              <button
                type="button"
                onClick={() => onOpenEWayBillModal(selectedIds.length > 0 ? selectedIds : undefined)}
                className="flex items-center gap-1 hv-pill-amber border font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                title={isHindi ? 'e-Way Bill JSON जनरेट करें' : 'Generate e-Way Bill JSON'}
              >
                <Truck className="w-3.5 h-3.5" />
                <span>{isHindi ? 'e-Way JSON' : 'e-Way JSON'}</span>
              </button>
            )}
            {activeSubTab === 'SALES_ORDERS' && perms.canCreateEditTransactions ? (
              <button
                type="button"
                onClick={() => {
                  setEditingSo(null);
                  setShowSoModal(true);
                }}
                className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHindi ? 'नया सेल्स ऑर्डर' : 'New Sales Order'}</span>
              </button>
            ) : activeSubTab === 'DELIVERY_CHALLANS' && perms.canCreateEditTransactions ? (
              <button
                type="button"
                onClick={onOpenCreateChallan ? onOpenCreateChallan : onOpenCreateModal}
                className="flex items-center gap-1 bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHindi ? 'नया चालान' : 'New Challan'}</span>
              </button>
            ) : activeSubTab === 'CREDIT_NOTES' && onOpenCreditNoteModal && (perms.canCreateEditTransactions || perms.canCreateEditVouchers) ? (
              <button
                type="button"
                onClick={() => onOpenCreditNoteModal()}
                className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHindi ? 'क्रेडिट नोट' : 'Credit Note'}</span>
              </button>
            ) : perms.canCreateEditTransactions ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (!allowAiScanner) {
                      onUpgradePlan?.();
                      return;
                    }
                    setShowSalesPdfImporter(true);
                  }}
                  className="flex items-center gap-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                  title={!allowAiScanner ? (aiScannerLockReason === 'AMC_EXPIRED' ? 'Optional Annual AMC Renewal Required' : 'Business Pro Edition Required') : (isHindi ? 'PDF / फोटो बैच (25 बिल) एवं तेज़ मंथ-एंड ग्रिड से सेल्स इनवॉइस बनाएँ' : 'AI PDF / Photo Batch Scanner (Up to 25) & Rapid Month-End Grid')}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-100" />
                  <span>{isHindi ? 'AI PDF बिल' : 'AI PDF Bill'}</span>
                  {!allowAiScanner && (
                    <span className="text-[9px] bg-black/30 px-1 py-0.2 rounded font-black">
                      {aiScannerLockReason === 'AMC_EXPIRED' ? 'AMC' : 'PRO'}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onOpenCreateModal}
                  className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-3 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'नया इनवॉइस' : 'New Invoice'}</span>
                </button>
              </>
            ) : null}
          </div>
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs w-full max-w-full overflow-x-hidden">
            {/* Search Box */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                {isHindi ? 'खोजें (Search)' : 'Search Records'}
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    activeSubTab === 'INVOICES'
                      ? (isHindi ? 'इनवॉइस नं., ग्राहक या चालान...' : 'Invoice #, Customer, Challan...')
                      : activeSubTab === 'SALES_ORDERS'
                      ? (isHindi ? 'SO नं., ग्राहक या सेल्समैन...' : 'SO #, Customer, Salesperson...')
                      : activeSubTab === 'DELIVERY_CHALLANS'
                      ? (isHindi ? 'चालान #, वाहन नं., ट्रांसपोर्टर...' : 'Challan #, Vehicle, Party...')
                      : (isHindi ? 'क्रेडिट नोट #, इनवॉइस #, ग्राहक...' : 'Credit Note #, Invoice #, Party...')
                  }
                  className="w-full hv-input text-xs rounded-lg pl-8 pr-3 py-2 border border-[var(--border-subtle)] focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Status Filter Pills */}
            {activeSubTab === 'INVOICES' && (
              <div className="space-y-1.5 border-t border-[var(--border-primary)] pt-2.5">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <Filter className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'भुगतान स्थिति' : 'Payment Status'}</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {['ALL', 'PAID', 'UNPAID', 'PARTIAL'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setFilterStatus(st)}
                      className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        filterStatus === st
                          ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                          : 'hv-elevated text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] border border-[var(--border-primary)]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeSubTab === 'SALES_ORDERS' && (
              <div className="space-y-1.5 border-t border-[var(--border-primary)] pt-2.5">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <Filter className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'सेल्स ऑर्डर स्थिति' : 'Order Status'}</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(['ALL', 'OPEN', 'CONVERTED'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSoStatusFilter(st)}
                      className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        soStatusFilter === st
                          ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                          : 'hv-elevated text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] border border-[var(--border-primary)]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeSubTab === 'DELIVERY_CHALLANS' && (
              <div className="space-y-1.5 border-t border-[var(--border-primary)] pt-2.5">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <Filter className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'डिलीवरी स्थिति' : 'Challan Status'}</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {['ALL', 'Pending Dispatch', 'In Transit', 'Delivered', 'Converted to Invoice'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setChallanStatusFilter(st)}
                      className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        challanStatusFilter === st
                          ? 'bg-amber-600 text-white hv-keep-white shadow-sm'
                          : 'hv-elevated text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] border border-[var(--border-primary)]'
                      }`}
                    >
                      {st === 'Pending Dispatch' ? (isHindi ? 'लंबित' : 'Pending') :
                       st === 'In Transit' ? (isHindi ? 'रास्ते में' : 'In Transit') :
                       st === 'Delivered' ? (isHindi ? 'पहुंचा' : 'Delivered') :
                       st === 'Converted to Invoice' ? (isHindi ? 'कन्वर्टेड' : 'Converted') :
                       st}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Document & Compliance Actions */}
            <div className="space-y-1.5 border-t border-[var(--border-primary)] pt-2.5 w-full max-w-full overflow-x-hidden">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {isHindi ? 'दस्तावेज़ व टूल्स' : 'Documents & Tools'}
              </span>
              <div className="grid grid-cols-2 gap-1.5 w-full max-w-full">
                {perms.canCreateEditTransactions && (
                  <button
                    type="button"
                    onClick={onOpenCreateModal}
                    className="flex items-center gap-1.5 px-2.5 py-2 min-w-0 w-full text-left hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-lg font-semibold text-[var(--text-primary)] cursor-pointer overflow-hidden"
                  >
                    <Plus className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="truncate">{isHindi ? '+ सेल इनवॉइस' : '+ Sales Invoice'}</span>
                  </button>
                )}
                {perms.canCreateEditTransactions && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSo(null);
                      setShowSoModal(true);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-2 min-w-0 w-full text-left hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-lg font-semibold text-[var(--text-primary)] cursor-pointer overflow-hidden"
                  >
                    <ClipboardList className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span className="truncate">{isHindi ? '+ सेल्स ऑर्डर' : '+ Sales Order'}</span>
                  </button>
                )}
                {perms.canCreateEditTransactions && (
                  <button
                    type="button"
                    onClick={onOpenCreateChallan ? onOpenCreateChallan : onOpenCreateModal}
                    className="flex items-center gap-1.5 px-2.5 py-2 min-w-0 w-full text-left hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-lg font-semibold text-[var(--text-primary)] cursor-pointer overflow-hidden"
                  >
                    <Truck className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="truncate">{isHindi ? '+ चालान' : '+ Challan'}</span>
                  </button>
                )}
                {onOpenCreditNoteModal && (perms.canCreateEditTransactions || perms.canCreateEditVouchers) && (
                  <button
                    type="button"
                    onClick={() => onOpenCreditNoteModal()}
                    className="flex items-center gap-1.5 px-2.5 py-2 min-w-0 w-full text-left hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-lg font-semibold text-[var(--text-primary)] cursor-pointer overflow-hidden"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="truncate">{isHindi ? '+ क्रेडिट नोट' : '+ Credit Note'}</span>
                  </button>
                )}
                {onOpenEWayBillModal && perms.canCreateEditTransactions && (
                  <button
                    type="button"
                    onClick={() => onOpenEWayBillModal(selectedIds.length > 0 ? selectedIds : undefined)}
                    className="flex items-center gap-1.5 px-2.5 py-2 min-w-0 w-full text-left hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-lg font-semibold text-amber-500 cursor-pointer overflow-hidden"
                  >
                    <Truck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isHindi ? 'e-Way JSON' : 'e-Way JSON'}</span>
                  </button>
                )}
              </div>
            </div>

            {activeInvoiceFilterCount > 0 && (
              <div className="flex justify-end pt-1 border-t border-[var(--border-primary)]">
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFilterStatus('ALL');
                    setSoStatusFilter('ALL');
                    setChallanStatusFilter('ALL');
                  }}
                  className="px-3 py-1 hv-elevated text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded-lg font-bold cursor-pointer"
                >
                  {isHindi ? 'फ़िल्टर हटाएँ' : 'Reset Filters'}
                </button>
              </div>
            )}
          </div>
        }
      />

      {salesBatchNotice && (
        <div className="hv-pill-emerald border rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-bold shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{salesBatchNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSalesBatchNotice(null)}
            className="opacity-80 hover:opacity-100 px-1.5 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Ultra-Slim 1-Row KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setActiveSubTab('INVOICES');
            setFilterStatus('ALL');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'कुल बिक्री' : 'Total Invoiced'}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
              {formatCurrency(invoiceSummary.totalInvoiced, currency)}
            </div>
          </div>
          <Receipt className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('INVOICES');
            setFilterStatus('PAID');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'प्राप्त भुगतान' : 'Collected'}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 truncate">
              {formatCurrency(invoiceSummary.totalCollected, currency)}
            </div>
          </div>
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('INVOICES');
            setFilterStatus('UNPAID');
          }}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'बकाया प्राप्य' : 'Receivable Due'}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 truncate">
              {formatCurrency(invoiceSummary.totalDue, currency)}
            </div>
          </div>
          <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab(openChallansCount > 0 ? 'DELIVERY_CHALLANS' : 'CREDIT_NOTES')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'खुले चालान / नोट्स' : 'Challans / Cr.Notes'}</div>
            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
              {openChallansCount} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/ {creditNotes.length}</span>
            </div>
          </div>
          <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
        </button>
      </div>

      {/* Active Filter Summary Strip */}
      {activeInvoiceFilterCount > 0 && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-xl py-1.5 px-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
            {search.trim() && (
              <span className="hv-pill-indigo border px-2 py-0.5 rounded font-semibold">
                {isHindi ? 'खोज:' : 'Search:'} "{search}"
              </span>
            )}
            {activeSubTab === 'INVOICES' && filterStatus !== 'ALL' && (
              <span className="hv-pill-slate border px-2 py-0.5 rounded font-semibold">
                Status: {filterStatus}
              </span>
            )}
            {activeSubTab === 'SALES_ORDERS' && soStatusFilter !== 'ALL' && (
              <span className="hv-pill-indigo border px-2 py-0.5 rounded font-semibold">
                Status: {soStatusFilter}
              </span>
            )}
            {activeSubTab === 'DELIVERY_CHALLANS' && challanStatusFilter !== 'ALL' && (
              <span className="hv-pill-amber border px-2 py-0.5 rounded font-semibold">
                Status: {challanStatusFilter}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFilterStatus('ALL');
              setSoStatusFilter('ALL');
              setChallanStatusFilter('ALL');
            }}
            className="text-rose-500 font-bold hover:underline cursor-pointer"
          >
            {isHindi ? 'फ़िल्टर हटाएँ' : 'Clear'}
          </button>
        </div>
      )}

      {/* Sales Order 1-Click Conversion Success Banner */}
      {soConvertSuccessBanner && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-2.5 px-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <div>
              <span className="font-bold text-[var(--text-primary)]">
                {isHindi
                  ? `सेल्स ऑर्डर ${soConvertSuccessBanner.soNumber} सफलतापूर्वक टैक्स इनवॉइस ${soConvertSuccessBanner.invNo} में बदल दिया गया!`
                  : `Sales Order ${soConvertSuccessBanner.soNumber} converted to Tax Invoice ${soConvertSuccessBanner.invNo}!`}
              </span>
              <span className="block text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                {isHindi
                  ? 'ग्राहक, आइटम, GST और सेल्समैन जानकारी सुरक्षित रूप से इनवॉइस में कॉपी हो गई है।'
                  : 'Customer, items, GST rates, and salesperson have been carried forward to the Tax Invoice.'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const convertedInv = data.invoices.find((i) => i.id === soConvertSuccessBanner.invId);
                if (convertedInv) onPrintInvoice(convertedInv);
              }}
              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white rounded-lg text-xs font-bold flex items-center gap-1 transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isHindi ? 'प्रिंट करें' : 'Print Invoice'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('INVOICES');
                setSearch(soConvertSuccessBanner.invNo);
                setSoConvertSuccessBanner(null);
              }}
              className="px-2.5 py-1 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isHindi ? 'देखें' : 'View'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSoConvertSuccessBanner(null)}
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded cursor-pointer"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 1-Click Conversion Success Banner */}
      {convertSuccessBanner && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-2.5 px-3 flex flex-wrap items-center justify-between gap-2 shadow-sm animate-fadeIn">
          <div className="flex items-center gap-2 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <div>
              <span className="font-bold text-[var(--text-primary)]">
                {isHindi
                  ? `डिलीवरी चालान ${convertSuccessBanner.challanNo} सफलतापूर्वक टैक्स इनवॉइस ${convertSuccessBanner.invNo} में बदल दिया गया!`
                  : `Delivery Challan ${convertSuccessBanner.challanNo} converted to Tax Invoice ${convertSuccessBanner.invNo}!`}
              </span>
              <span className="block text-[11px] text-emerald-500 font-semibold">
                {isHindi
                  ? 'स्टॉक दोबारा नहीं घटाया गया (Duplicate stock deduction prevented).'
                  : 'Stock deduction skipped on invoice to prevent duplicate inventory deduction.'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const convertedInv = data.invoices.find((i) => i.id === convertSuccessBanner.invId);
                if (convertedInv) onPrintInvoice(convertedInv);
              }}
              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white rounded-lg text-xs font-bold flex items-center gap-1 transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isHindi ? 'प्रिंट करें' : 'Print Invoice'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('INVOICES');
                setSearch(convertSuccessBanner.invNo);
                setConvertSuccessBanner(null);
              }}
              className="px-2.5 py-1 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isHindi ? 'देखें' : 'View'}</span>
            </button>
            <button
              type="button"
              onClick={() => setConvertSuccessBanner(null)}
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Batch Action Bar when items selected */}
      {(activeSubTab === 'INVOICES' || activeSubTab === 'DELIVERY_CHALLANS') && selectedIds.length > 0 && (
        <div className="hv-pill-amber py-2 px-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 shadow-sm animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span className="font-bold text-[var(--text-primary)] text-xs">
              {isHindi
                ? `${selectedIds.length} ${activeSubTab === 'DELIVERY_CHALLANS' ? 'चालान' : 'इनवॉइस'} चयनित हैं`
                : `${selectedIds.length} ${activeSubTab === 'DELIVERY_CHALLANS' ? 'challan(s)' : 'invoice(s)'} selected`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {onOpenEWayBillModal && perms.canCreateEditTransactions && (
              <button
                type="button"
                onClick={() => onOpenEWayBillModal(selectedIds)}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs px-3 py-1 rounded-lg shadow transition flex items-center gap-1.5 cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>{isHindi ? 'e-Way Bill JSON' : 'e-Way Bill JSON (Batch)'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] text-xs px-2.5 py-1 rounded-lg transition cursor-pointer"
            >
              {isHindi ? 'चयन हटाएं' : 'Clear Selection'}
            </button>
          </div>
        </div>
      )}

      {/* Invoices Data Table */}
      {activeSubTab === 'INVOICES' && (
      <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
        <div className="overflow-x-auto">
          <table className="hidden md:table w-full text-left text-sm text-[var(--text-primary)]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs uppercase font-bold tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={selectedIds.length > 0 && selectedIds.length === filtered.length}
                    onChange={handleToggleSelectAll}
                    className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                    title={isHindi ? 'सभी चुनें' : 'Select All'}
                  />
                </th>
                <th className="p-3">Invoice #</th>
                <th className="p-3">Customer Party</th>
                <th className="p-3">GSTIN</th>
                <th className="p-3">Date</th>
                <th className="p-3 text-right">{isHindi ? 'छूट (Discount)' : 'Discount'}</th>
                <th className="p-3 text-right">Grand Total</th>
                <th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Balance Due</th>
                <th className="p-3 text-center">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-[var(--text-muted)]">
                    {isHindi ? 'कोई इनवॉइस नहीं मिला।' : 'No invoices found matching criteria.'}
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => {
                  const due = inv.grandTotal - inv.amountPaid;
                  const isSelected = selectedIds.includes(inv.id);
                  const isMandatoryEwb = inv.grandTotal >= 50000;
                  const lineDiscSum = (inv.items || []).reduce(
                    (s, it) =>
                      s +
                      (Number(it.quantity) || 0) *
                        (Number(it.rate) || 0) *
                        ((Number(it.discountPercent) || 0) / 100),
                    0
                  );
                  const invDiscount =
                    Number(inv.totalDiscount) > 0
                      ? Number(inv.totalDiscount)
                      : Math.round(lineDiscSum * 100) / 100;
                  return (
                    <tr 
                      key={inv.id} 
                      className={`hover:bg-[var(--hover-surface)] transition ${isSelected ? 'hv-pill-indigo' : ''}`}
                    >
                      <td className="p-3 w-10 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectInvoice(inv.id)}
                          className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                        />
                      </td>
                      <td className="p-3 font-bold text-indigo-500">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onPrintInvoice(inv);
                              }}
                              className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-300 text-left font-bold"
                              title={isHindi ? 'इनवॉइस विवरण खोलें' : 'Click to view Invoice details'}
                            >
                              {inv.invoiceNumber}
                            </button>
                            {versionCountMap.get(inv.id) && versionCountMap.get(inv.id)! > 1 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onViewAuditHistory?.('SALES_INVOICE', inv.id, inv.invoiceNumber);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold hv-pill-amber border hover:border-amber-500 transition cursor-pointer"
                                title="View version revision diff & timeline (MCA 2023 Audit Trail)"
                              >
                                <History className="w-3 h-3 text-amber-500" />
                                <span>v{versionCountMap.get(inv.id)}</span>
                              </button>
                            )}
                            {inv.isRecurring && (
                              <span 
                                className="inline-flex items-center gap-1 hv-pill-amber border px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                title={`Recurring (${inv.frequency}) - Next auto-run: ${inv.nextRecurringDate}`}
                              >
                                <Repeat className="w-3 h-3" />
                                <span>{inv.frequency}</span>
                              </span>
                            )}
                            {inv.recurringParentId && (
                              <span 
                                className="inline-flex items-center gap-1 hv-pill-indigo border px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                title="Auto-generated from scheduled recurring template"
                              >
                                Auto
                              </span>
                            )}
                            {inv.sourceChallanNumber && (
                              <span 
                                className="inline-flex items-center gap-1 bg-amber-500/15 text-amber-500 border border-amber-500/30 px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                title={`Converted from Delivery Challan ${inv.sourceChallanNumber}`}
                              >
                                <Truck className="w-2.5 h-2.5" />
                                <span>DC: {inv.sourceChallanNumber}</span>
                              </span>
                            )}
                          </div>
                          {/* e-Way Bill Statutory Rule 138 Badge */}
                          {ewayBillActive && (inv.ewayBillNumber ? (
                            <div className="flex items-center gap-1 text-[10px] font-mono hv-pill-emerald border px-1.5 py-0.5 rounded w-fit">
                              <Truck className="w-2.5 h-2.5" />
                              <span>EWB: {inv.ewayBillNumber}</span>
                            </div>
                          ) : isMandatoryEwb ? (
                            <div 
                              className={`flex items-center gap-1 text-[10px] font-semibold hv-pill-amber border px-1.5 py-0.5 rounded w-fit ${perms.canCreateEditTransactions ? 'cursor-pointer transition' : ''}`}
                              title={isHindi ? 'नियम 138: ₹50,000 से अधिक - ई-वे बिल अनिवार्य है' : 'Rule 138: Consignment > ₹50,000 - e-Way Bill Mandatory'}
                              onClick={() => { if (perms.canCreateEditTransactions) onOpenEWayBillModal?.([inv.id]); }}
                            >
                              <Truck className="w-2.5 h-2.5" />
                              <span>{isHindi ? 'ई-वे बिल आवश्यक (>₹50k)' : 'EWB Mandatory (>₹50k)'}</span>
                            </div>
                          ) : null)}
                        </div>
                      </td>
                      <td className="p-3 font-semibold text-[var(--text-primary)]">
                        {onOpenPartyLedger ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const matchedParty = (data.parties || []).find(
                                p => p.id === inv.partyId || p.name.toLowerCase() === inv.partyName.toLowerCase()
                              );
                              onOpenPartyLedger(matchedParty?.id || inv.partyId || inv.partyName);
                            }}
                            className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 text-left font-semibold"
                            title={isHindi ? 'पार्टी का पूरा लेजर देखें' : 'Click to open Party Ledger'}
                          >
                            {inv.partyName}
                          </button>
                        ) : (
                          inv.partyName
                        )}
                      </td>
                      <td className="p-3 font-mono text-[var(--text-secondary)] text-xs">{inv.partyGstin || (taxProfile.gstEnabled ? 'URP' : '-')}</td>
                      <td className="p-3 text-[var(--text-secondary)] whitespace-nowrap">{inv.date}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-emerald-500">
                        {invDiscount > 0 ? `-${formatCurrency(invDiscount, currency)}` : '-'}
                      </td>
                      <td className="p-3 text-right font-bold text-[var(--text-primary)] font-mono tabular-nums">
                        {formatCurrency(inv.grandTotal, currency)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums text-emerald-500">
                        {formatCurrency(inv.amountPaid, currency)}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums text-amber-500 font-semibold">
                        {formatCurrency(due, currency)}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                          inv.status === 'PAID' ? 'hv-pill-emerald' :
                          inv.status === 'UNPAID' ? 'hv-pill-rose' :
                          'hv-pill-amber'
                        }`}>
                          {inv.status}
                        </span>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {perms.canDeleteRecords && deletingId === inv.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteInvoice(inv.id);
                                setDeletingId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow cursor-pointer"
                              title={isHindi ? 'पुष्टि करें - इनवॉइस हटाएँ' : 'Confirm Delete'}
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
                          <RowActionsMenu
                            label={isHindi ? 'एक्शन' : 'Actions'}
                            items={[
                              {
                                id: 'pay',
                                label: isHindi ? 'भुगतान दर्ज करें (+ Pay)' : 'Record Payment (+ Pay)',
                                icon: <DollarSign className="w-3.5 h-3.5" />,
                                variant: 'success',
                                hidden: !(due > 0 && perms.canCreateEditTransactions),
                                onClick: () => {
                                  setRecordPayModal(inv);
                                  setPayAmount(due);
                                  setPayMode('CASH');
                                  setPayAccountId(cashLedgers[0]?.id || 'acc_cash');
                                },
                              },
                              {
                                id: 'print',
                                label: isHindi ? 'देखें / प्रिंट PDF' : 'View / Print PDF',
                                icon: <FileText className="w-3.5 h-3.5" />,
                                variant: 'primary',
                                hidden: !perms.canExportData,
                                onClick: () => onPrintInvoice(inv),
                              },
                              {
                                id: 'edit',
                                label: isHindi ? 'संपादित करें (Edit)' : 'Edit Invoice',
                                icon: <Edit3 className="w-3.5 h-3.5" />,
                                hidden: !(onEditInvoice && perms.canCreateEditTransactions),
                                onClick: () => onEditInvoice?.(inv),
                              },
                              {
                                id: 'eway',
                                label: inv.ewayBillNumber
                                  ? (isHindi ? `ई-वे बिल: ${inv.ewayBillNumber}` : `e-Way Bill (${inv.ewayBillNumber})`)
                                  : (isHindi ? 'ई-वे बिल JSON बनाएं' : 'Generate e-Way Bill'),
                                icon: <Truck className="w-3.5 h-3.5" />,
                                variant: inv.ewayBillNumber ? 'success' : isMandatoryEwb ? 'warning' : 'default',
                                hidden: !(onOpenEWayBillModal && perms.canCreateEditTransactions),
                                onClick: () => onOpenEWayBillModal?.([inv.id]),
                              },
                              {
                                id: 'credit-note',
                                label: isHindi ? 'क्रेडिट नोट जारी करें' : 'Issue Credit Note',
                                icon: <RotateCcw className="w-3.5 h-3.5" />,
                                hidden: !(onOpenCreditNoteModal && (perms.canCreateEditTransactions || perms.canCreateEditVouchers)),
                                onClick: () => onOpenCreditNoteModal?.(inv),
                              },
                              {
                                id: 'ledger',
                                label: isHindi ? 'पार्टी लेजर देखें' : 'View Party Ledger',
                                icon: <History className="w-3.5 h-3.5" />,
                                hidden: !onOpenPartyLedger,
                                onClick: () => {
                                  const matchedParty = (data.parties || []).find(
                                    (p) => p.id === inv.partyId || p.name.toLowerCase() === (inv.partyName || '').toLowerCase()
                                  );
                                  onOpenPartyLedger?.(matchedParty?.id || inv.partyId || inv.partyName);
                                },
                              },
                              {
                                id: 'delete',
                                label: isHindi ? 'हटाएँ (Delete)' : 'Delete Invoice',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger',
                                dividerBefore: true,
                                hidden: !perms.canDeleteRecords,
                                onClick: () => setDeletingId(inv.id),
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
            {filtered.length > 0 && (
              <tfoot className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-primary)] font-bold text-xs">
                <tr>
                  <td colSpan={5} className="p-3 text-right text-[var(--text-secondary)] uppercase tracking-wider">
                    {isHindi ? `कुल योग (${filtered.length} इनवॉइस)` : `Grand Total (${filtered.length} Invoices)`}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-emerald-500">
                    {filteredInvoiceTotals.totalDiscount > 0 ? `-${formatCurrency(filteredInvoiceTotals.totalDiscount, currency)}` : '-'}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-[var(--text-primary)] text-sm">
                    {formatCurrency(filteredInvoiceTotals.grandTotal, currency)}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-emerald-500">
                    {formatCurrency(filteredInvoiceTotals.totalPaid, currency)}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-amber-500">
                    {formatCurrency(filteredInvoiceTotals.totalDue, currency)}
                  </td>
                  <td colSpan={2} className="p-3" />
                </tr>
              </tfoot>
            )}
          </table>

          {/* Mobile-First Card View (< 768px) with 44px+ tap targets */}
          <div className="md:hidden divide-y divide-[var(--border-primary)] p-2">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-[var(--text-muted)] text-xs">
                {isHindi ? 'कोई इनवॉइस नहीं मिला।' : 'No invoices found matching criteria.'}
              </div>
            ) : (
              filtered.map((inv) => {
                const due = inv.grandTotal - inv.amountPaid;
                const isSelected = selectedIds.includes(inv.id);
                const isMandatoryEwb = inv.grandTotal >= 50000;
                return (
                  <div
                    key={`mob-${inv.id}`}
                    className={`p-3.5 space-y-3 rounded-2xl mb-2.5 border transition ${
                      isSelected ? 'hv-pill-indigo border-indigo-500' : 'bg-[var(--bg-elevated)] border-[var(--border-primary)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectInvoice(inv.id)}
                          className="w-5 h-5 accent-indigo-600 rounded cursor-pointer"
                        />
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onPrintInvoice(inv)}
                            className="font-bold text-sm text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer text-left"
                            title={isHindi ? 'इनवॉइस विवरण खोलें' : 'Click to view Invoice details'}
                          >
                            {inv.invoiceNumber}
                          </button>
                          {versionCountMap.get(inv.id) && versionCountMap.get(inv.id)! > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onViewAuditHistory?.('SALES_INVOICE', inv.id, inv.invoiceNumber);
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold hv-pill-amber border"
                            >
                              <History className="w-3 h-3 text-amber-500" />
                              <span>v{versionCountMap.get(inv.id)}</span>
                            </button>
                          )}
                          <span className="text-[11px] text-[var(--text-muted)] ml-1">{inv.date}</span>
                        </div>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        inv.status === 'PAID' ? 'hv-pill-emerald' :
                        inv.status === 'UNPAID' ? 'hv-pill-rose' :
                        'hv-pill-amber'
                      }`}>
                        {inv.status}
                      </span>
                    </div>

                    <div className="space-y-1">
                      {onOpenPartyLedger ? (
                        <button
                          type="button"
                          onClick={() => {
                            const matchedParty = (data.parties || []).find(
                              p => p.id === inv.partyId || p.name.toLowerCase() === inv.partyName.toLowerCase()
                            );
                            onOpenPartyLedger(matchedParty?.id || inv.partyId || inv.partyName);
                          }}
                          className="font-extrabold text-sm text-[var(--text-primary)] leading-snug hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                          title={isHindi ? 'पार्टी का पूरा लेजर देखें' : 'Click to open Party Ledger'}
                        >
                          {inv.partyName}
                        </button>
                      ) : (
                        <div className="font-extrabold text-sm text-[var(--text-primary)] leading-snug">
                          {inv.partyName}
                        </div>
                      )}
                      <div className="text-[11px] text-[var(--text-muted)] font-mono">
                        GSTIN: {inv.partyGstin || (taxProfile.gstEnabled ? 'URP' : '-')}
                      </div>
                    </div>

                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono">
                      <div>
                        <span className="text-[10px] text-[var(--text-muted)] uppercase block">Grand Total</span>
                        <span className="text-sm font-black text-emerald-500">{formatCurrency(inv.grandTotal, currency)}</span>
                      </div>
                      {due > 0 && (
                        <div className="text-right">
                          <span className="text-[10px] text-amber-500 uppercase block font-bold">Balance Due</span>
                          <span className="text-sm font-black text-rose-500">{formatCurrency(due, currency)}</span>
                        </div>
                      )}
                    </div>

                    {/* Tap-Friendly Action Bar (min-height: 44px) */}
                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      {perms.canExportData && (
                        <button
                          type="button"
                          onClick={() => onPrintInvoice(inv)}
                          className="flex-1 min-h-[44px] px-3 py-2 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-xl font-bold text-xs text-indigo-500 flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 shadow-sm"
                        >
                          <FileText className="w-4 h-4" />
                          <span>{isHindi ? 'प्रिंट / शेयर' : 'Print / PDF'}</span>
                        </button>
                      )}
                      {due > 0 && perms.canCreateEditTransactions && (
                        <button
                          type="button"
                          onClick={() => {
                            setRecordPayModal(inv);
                            setPayAmount(due);
                            setPayMode('CASH');
                            setPayAccountId(cashLedgers[0]?.id || 'acc_cash');
                          }}
                          className="flex-1 min-h-[44px] px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 shadow-md shadow-emerald-600/20"
                        >
                          <Plus className="w-4 h-4" />
                          <span>{isHindi ? '+ भुगतान लें' : '+ Pay'}</span>
                        </button>
                      )}
                      {onEditInvoice && perms.canCreateEditTransactions && (
                        <button
                          type="button"
                          onClick={() => onEditInvoice(inv)}
                          className="min-h-[44px] min-w-[44px] px-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl text-amber-500 flex items-center justify-center transition cursor-pointer active:scale-95 shadow-sm"
                          title="Edit"
                        >
                          <Edit3 className="w-4 h-4" />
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

      {/* Sales Orders Tab Table & Mobile View */}
      {activeSubTab === 'SALES_ORDERS' && (
      <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
        <div className="py-2.5 px-4 hv-elevated border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2 rounded-t-xl">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-indigo-500" />
            <h3 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider">
              {isHindi ? 'सेल्स ऑर्डर बुक (Non-Accounting Pre-Invoice)' : 'Sales Orders Register (Pre-Invoice Tracking)'}
            </h3>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold text-indigo-600 dark:text-indigo-400">
              {openSalesOrdersCount} {isHindi ? 'खुले (Open)' : 'Open'}
            </span>
            <span className="text-[var(--text-muted)]">•</span>
            <span className="font-semibold text-[var(--text-muted)]">
              {filteredSalesOrders.length} {isHindi ? 'कुल दिख रहे हैं' : 'Showing'}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="hidden md:table w-full text-left text-sm text-[var(--text-primary)]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs uppercase font-bold tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3">{isHindi ? 'SO नंबर' : 'SO Number'}</th>
                <th className="p-3">{isHindi ? 'ऑर्डर तिथि' : 'Order Date'}</th>
                <th className="p-3">{isHindi ? 'अपेक्षित डिलीवरी' : 'Expected Delivery'}</th>
                <th className="p-3">{isHindi ? 'ग्राहक पार्टी' : 'Customer Party'}</th>
                <th className="p-3">{isHindi ? 'सेल्समैन' : 'Salesperson'}</th>
                <th className="p-3 text-right">{isHindi ? 'कुल ऑर्डर राशि' : 'Total Order Value'}</th>
                <th className="p-3 text-center">{isHindi ? 'स्थिति' : 'Status'}</th>
                <th className="p-3 text-right">{isHindi ? 'कार्रवाई' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]">
              {filteredSalesOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-[var(--text-muted)]">
                    <ClipboardList className="w-9 h-9 mx-auto mb-2 opacity-60 text-indigo-500" />
                    <p className="font-bold text-[var(--text-secondary)]">
                      {isHindi ? 'कोई सेल्स ऑर्डर नहीं मिला।' : 'No Sales Orders Found'}
                    </p>
                    <p className="text-xs mt-1 max-w-md mx-auto">
                      {isHindi
                        ? 'ग्राहक ऑर्डर दर्ज करने के लिए "+ नया सेल्स ऑर्डर" पर क्लिक करें — इनवॉइस में कन्वर्ट करने तक यह लेजर या GST को प्रभावित नहीं करेगा।'
                        : 'Click "+ New Sales Order" above to capture customer orders with salesperson tagging without affecting ledgers, stock, or GST until converted to a Tax Invoice.'}
                    </p>
                    {perms.canCreateEditTransactions && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSo(null);
                          setShowSoModal(true);
                        }}
                        className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white rounded-lg text-xs font-bold transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'पहला सेल्स ऑर्डर बनाएँ' : 'Create First Sales Order'}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredSalesOrders.map((so) => {
                  const isConverted = so.status === 'CONVERTED';
                  const isConfirmingDelete = deletingSoId === so.id;
                  const rowActions: RowActionItem[] = [];
                  if (!isConverted && perms.canCreateEditTransactions) {
                    rowActions.push({
                      id: 'convert',
                      label: isHindi ? 'सेल इनवॉइस में बदलें' : 'Convert to Sales Invoice',
                      icon: <ArrowRightLeft className="w-3.5 h-3.5" />,
                      variant: 'success',
                      onClick: () => handleConvertSalesOrderToInvoice(so),
                    });
                    rowActions.push({
                      id: 'edit',
                      label: isHindi ? 'ऑर्डर एडिट करें' : 'Edit Order',
                      icon: <Edit3 className="w-3.5 h-3.5" />,
                      variant: 'warning',
                      onClick: () => {
                        setEditingSo(so);
                        setShowSoModal(true);
                      },
                    });
                  }
                  if (perms.canExportData) {
                    rowActions.push({
                      id: 'print',
                      label: isHindi ? 'प्रिंट / PDF' : 'Print / PDF',
                      icon: <Printer className="w-3.5 h-3.5" />,
                      variant: 'primary',
                      onClick: () => handlePrintSalesOrder(so),
                    });
                  }
                  if (perms.canCreateEditTransactions) {
                    rowActions.push({
                      id: 'delete',
                      label: isHindi ? 'हटाएँ (Delete)' : 'Delete',
                      icon: <Trash2 className="w-3.5 h-3.5" />,
                      variant: 'danger',
                      dividerBefore: true,
                      onClick: () => setDeletingSoId(so.id),
                    });
                  }

                  return (
                    <tr key={so.id} className="hover:bg-[var(--hover-surface)] transition">
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => handlePrintSalesOrder(so)}
                          className="font-bold font-mono text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer text-left"
                        >
                          {so.soNumber}
                        </button>
                        {so.convertedToInvoiceNumber && (
                          <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                            → {so.convertedToInvoiceNumber}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-mono text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {so.date}
                      </td>
                      <td className="p-3 font-mono text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {so.expectedDeliveryDate || '—'}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-[var(--text-primary)]">{so.partyName}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {(so.items || []).length} {(so.items || []).length === 1 ? 'item' : 'items'}
                          {so.partyGstin && so.partyGstin !== 'URP' ? ` • ${so.partyGstin}` : ''}
                        </div>
                      </td>
                      <td className="p-3">
                        {so.salesperson ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
                            <UserCheck className="w-3 h-3 shrink-0" />
                            <span>{so.salesperson}</span>
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">{isHindi ? 'डायरेक्ट' : 'Direct / Unassigned'}</span>
                        )}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">
                        {formatCurrency(so.grandTotal, currency)}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            isConverted
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {so.status}
                        </span>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {isConfirmingDelete ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteSalesOrder(so.id)}
                              className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white hv-keep-white text-[11px] font-bold cursor-pointer"
                            >
                              {isHindi ? 'हटाएँ' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingSoId(null)}
                              className="px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[11px] font-semibold cursor-pointer"
                            >
                              {isHindi ? 'नहीं' : 'Cancel'}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {!isConverted && perms.canCreateEditTransactions && (
                              <button
                                type="button"
                                onClick={() => handleConvertSalesOrderToInvoice(so)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-[11px] font-bold transition cursor-pointer shadow-sm"
                                title={isHindi ? 'टैक्स इनवॉइस में बदलें' : 'Convert to Sales Invoice'}
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                <span>{isHindi ? 'इनवॉइस बनाएँ' : 'Convert'}</span>
                              </button>
                            )}
                            <RowActionsMenu
                              items={rowActions}
                              label={isHindi ? 'एक्शन' : 'Actions'}
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredSalesOrders.length > 0 && (
              <tfoot className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-primary)] font-bold text-xs">
                <tr>
                  <td colSpan={5} className="p-3 text-right text-[var(--text-secondary)] uppercase tracking-wider">
                    {isHindi ? `कुल योग (${filteredSalesOrders.length} ऑर्डर)` : `Total Order Value (${filteredSalesOrders.length} Orders)`}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-[var(--text-primary)] text-sm">
                    {formatCurrency(filteredSalesOrderTotals.grandTotal, currency)}
                  </td>
                  <td colSpan={2} className="p-3" />
                </tr>
              </tfoot>
            )}
          </table>

          {/* Mobile Card View for Sales Orders */}
          <div className="md:hidden divide-y divide-[var(--border-primary)] p-2">
            {filteredSalesOrders.length === 0 ? (
              <div className="p-8 text-center text-[var(--text-muted)] text-xs space-y-3">
                <p>{isHindi ? 'कोई सेल्स ऑर्डर नहीं मिला।' : 'No sales orders found.'}</p>
                {perms.canCreateEditTransactions && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSo(null);
                      setShowSoModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'नया सेल्स ऑर्डर' : 'New Sales Order'}</span>
                  </button>
                )}
              </div>
            ) : (
              filteredSalesOrders.map((so) => {
                const isConverted = so.status === 'CONVERTED';
                return (
                  <div
                    key={`mob-so-${so.id}`}
                    className="p-3.5 space-y-3 rounded-2xl mb-2.5 bg-[var(--bg-elevated)] border border-[var(--border-primary)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => handlePrintSalesOrder(so)}
                          className="font-bold text-sm font-mono text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer text-left"
                        >
                          {so.soNumber}
                        </button>
                        <div className="text-[11px] text-[var(--text-muted)] font-mono">
                          {so.date} → {so.expectedDeliveryDate || '—'}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          isConverted
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {so.status}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="font-extrabold text-sm text-[var(--text-primary)]">{so.partyName}</div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        {so.salesperson ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 font-semibold">
                            <UserCheck className="w-3 h-3" />
                            {so.salesperson}
                          </span>
                        ) : (
                          <span>Direct / Unassigned</span>
                        )}
                        {so.convertedToInvoiceNumber && (
                          <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                            → {so.convertedToInvoiceNumber}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono">
                      <span className="text-[10px] text-[var(--text-muted)] uppercase">Total Order Value</span>
                      <span className="text-sm font-black text-[var(--text-primary)]">{formatCurrency(so.grandTotal, currency)}</span>
                    </div>

                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      {!isConverted && perms.canCreateEditTransactions && (
                        <button
                          type="button"
                          onClick={() => handleConvertSalesOrderToInvoice(so)}
                          className="flex-1 min-h-[42px] px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-4 h-4" />
                          <span>Convert to Invoice</span>
                        </button>
                      )}
                      {perms.canExportData && (
                        <button
                          type="button"
                          onClick={() => handlePrintSalesOrder(so)}
                          className="min-h-[42px] px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl font-bold text-xs text-indigo-500 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Printer className="w-4 h-4" />
                          <span>Print</span>
                        </button>
                      )}
                      {!isConverted && perms.canCreateEditTransactions && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSo(so);
                            setShowSoModal(true);
                          }}
                          className="min-h-[42px] min-w-[42px] px-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl text-amber-500 flex items-center justify-center cursor-pointer"
                          title="Edit Order"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}
                      {perms.canCreateEditTransactions && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSalesOrder(so.id)}
                          className="min-h-[42px] min-w-[42px] px-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl text-rose-500 flex items-center justify-center cursor-pointer"
                          title="Delete Order"
                        >
                          <Trash2 className="w-4 h-4" />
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

      {/* Delivery Challans Table & Tracking View */}
      {activeSubTab === 'DELIVERY_CHALLANS' && (
      <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
        <div className="py-2.5 px-4 hv-elevated border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2 rounded-t-xl">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-amber-500" />
            <h3 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider">
              {isHindi ? 'डिलीवरी चालान ट्रैकिंग एवं इनवॉइस रूपांतरण (Rule 55)' : 'Delivery Challans Tracking & 1-Click Invoice Conversion'}
            </h3>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold text-amber-500">
              {openChallansCount} {isHindi ? 'लंबित / कन्वर्ट होना बाकी' : 'Open / Unconverted'}
            </span>
            <span className="text-[var(--text-muted)]">•</span>
            <span className="font-semibold text-[var(--text-muted)]">
              {filteredChallans.length} {isHindi ? 'कुल दिख रहे हैं' : 'Showing'}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="hidden md:table w-full text-left text-sm text-[var(--text-primary)]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs uppercase font-bold tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={filteredChallans.length > 0 && selectedIds.length === filteredChallans.length}
                    onChange={handleToggleSelectAllChallans}
                    className="w-4 h-4 accent-amber-600 rounded cursor-pointer"
                    title={isHindi ? 'सभी चुनें' : 'Select All'}
                  />
                </th>
                <th className="p-3">Challan # & Date</th>
                <th className="p-3">Customer Party</th>
                <th className="p-3">{isHindi ? 'चालान कारण' : 'Challan Reason'}</th>
                <th className="p-3">{isHindi ? 'वाहन एवं ड्राइवर/ट्रांसपोर्टर' : 'Vehicle & Transporter'}</th>
                <th className="p-3 text-right">{isHindi ? 'आइटम / राशि' : 'Items / Value'}</th>
                <th className="p-3 text-center">{isHindi ? 'डिलीवरी स्थिति' : 'Delivery Status'}</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]">
              {filteredChallans.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-10 text-center text-[var(--text-muted)]">
                    <Truck className="w-9 h-9 mx-auto mb-2 opacity-60 text-amber-500" />
                    <p className="font-bold text-[var(--text-secondary)]">
                      {isHindi ? 'कोई डिलीवरी चालान नहीं मिला।' : 'No Delivery Challans Found'}
                    </p>
                    <p className="text-xs mt-1 max-w-md mx-auto">
                      {isHindi
                        ? 'स्टॉक ट्रांसफर, जॉब वर्क या अप्रूवल सप्लाई के लिए "+ डिलीवरी चालान" पर क्लिक करें।'
                        : 'Click "+ Delivery Challan" above to dispatch goods with vehicle & transporter tracking, then convert to Tax Invoice in 1 click.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredChallans.map((challan) => {
                  const isSelected = selectedIds.includes(challan.id);
                  const currentStatus = (challan.deliveryStatus as DeliveryChallanStatus) || 'Pending Dispatch';
                  const isConverted = currentStatus === 'Converted to Invoice';
                  const totalQty = (challan.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0);
                  const transportDisplay = challan.driverName || challan.transporterName || challan.shippedVia || '';

                  return (
                    <tr
                      key={challan.id}
                      className={`hover:bg-[var(--hover-surface)] transition ${isSelected ? 'bg-amber-500/10' : ''}`}
                    >
                      <td className="p-3 w-10 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectInvoice(challan.id)}
                          className="w-4 h-4 accent-amber-600 rounded cursor-pointer"
                        />
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPrintInvoice(challan);
                          }}
                          className="font-bold text-amber-600 dark:text-amber-400 hover:underline hover:text-indigo-600 dark:hover:text-indigo-300 font-mono cursor-pointer text-left"
                          title={isHindi ? 'चालान विवरण खोलें' : 'Click to view Delivery Challan'}
                        >
                          {challan.invoiceNumber}
                        </button>
                        <div className="text-xs text-[var(--text-muted)]">{challan.date}</div>
                        {isConverted && challan.convertedToInvoiceNumber && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSubTab('INVOICES');
                              setSearch(challan.convertedToInvoiceNumber || '');
                            }}
                            className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono font-bold text-purple-400 bg-purple-500/15 border border-purple-500/30 px-1.5 py-0.5 rounded hover:bg-purple-500/25 transition cursor-pointer"
                            title="View Converted Tax Invoice"
                          >
                            <ArrowUpRight className="w-2.5 h-2.5" />
                            <span>Inv: {challan.convertedToInvoiceNumber}</span>
                          </button>
                        )}
                      </td>
                      <td className="p-3">
                        {onOpenPartyLedger ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const matchedParty = (data.parties || []).find(
                                p => p.id === challan.partyId || p.name.toLowerCase() === challan.partyName.toLowerCase()
                              );
                              onOpenPartyLedger(matchedParty?.id || challan.partyId || challan.partyName);
                            }}
                            className="font-semibold text-[var(--text-primary)] hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                            title={isHindi ? 'पार्टी का पूरा लेजर देखें' : 'Click to open Party Ledger'}
                          >
                            {challan.partyName}
                          </button>
                        ) : (
                          <div className="font-semibold text-[var(--text-primary)]">{challan.partyName}</div>
                        )}
                        <div className="text-xs font-mono text-[var(--text-muted)]">
                          {challan.partyGstin || (taxProfile.gstEnabled ? 'URP' : '-')}
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[var(--bg-elevated)] border border-[var(--border-primary)] text-[var(--text-secondary)]">
                          {challan.challanReason || 'Supply on Approval'}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs space-y-0.5">
                            <div className="font-mono font-bold text-[var(--text-primary)]">
                              {challan.vehicleNo ? (
                                <span className="inline-flex items-center gap-1">
                                  <Truck className="w-3 h-3 text-amber-500" />
                                  {challan.vehicleNo}
                                </span>
                              ) : (
                                <span className="text-[var(--text-muted)] italic">No Vehicle #</span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)]">
                              {transportDisplay || <span className="text-[var(--text-muted)] italic">No Driver / Transporter</span>}
                            </div>
                          </div>
                          {perms.canCreateEditTransactions && !isConverted && (
                            <button
                              type="button"
                              onClick={() => openQuickEditTransport(challan)}
                              className="p-1 text-[var(--text-muted)] hover:text-amber-500 rounded transition cursor-pointer"
                              title={isHindi ? 'वाहन/ट्रांसपोर्टर अपडेट करें' : 'Quick Edit Vehicle & Transporter'}
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-right">
                        <div className="font-bold font-mono tabular-nums text-[var(--text-primary)]">
                          {formatCurrency(challan.grandTotal, currency)}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {(challan.items || []).length} items ({totalQty} qty)
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClass(currentStatus)}`}>
                            {currentStatus}
                          </span>
                          {perms.canCreateEditTransactions && !isConverted && (
                            <select
                              value={currentStatus}
                              onChange={(e) => handleUpdateDeliveryStatus(challan, e.target.value as DeliveryChallanStatus)}
                              className="text-[11px] hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-0.5 font-semibold cursor-pointer focus:outline-none focus:border-amber-500"
                              title={isHindi ? 'स्थिति बदलें' : 'Quick Change Delivery Status'}
                            >
                              <option value="Pending Dispatch">Pending Dispatch</option>
                              <option value="In Transit">In Transit</option>
                              <option value="Delivered">Delivered</option>
                              <option value="Converted to Invoice">Convert to Invoice</option>
                            </select>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        {perms.canDeleteRecords && deletingId === challan.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteInvoice(challan.id);
                                setDeletingId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-[10px] rounded transition shadow cursor-pointer"
                            >
                              {isHindi ? 'हटाएँ?' : 'Confirm?'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingId(null)}
                              className="px-1.5 py-1 bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-primary)] text-[10px] rounded cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <RowActionsMenu
                            label={isHindi ? 'एक्शन' : 'Actions'}
                            items={[
                              {
                                id: 'convert',
                                label: isHindi ? 'टैक्स इनवॉइस में बदलें' : 'Convert to Tax Invoice',
                                icon: <ArrowRightLeft className="w-3.5 h-3.5" />,
                                variant: 'success',
                                hidden: !(perms.canCreateEditTransactions && !isConverted),
                                onClick: () => handleConvertChallanToInvoice(challan),
                              },
                              {
                                id: 'linked-invoice',
                                label: isHindi
                                  ? `लिंक्ड इनवॉइस: ${challan.convertedToInvoiceNumber || 'Billed'}`
                                  : `Open Linked Invoice (${challan.convertedToInvoiceNumber || 'Billed'})`,
                                icon: <Check className="w-3.5 h-3.5" />,
                                variant: 'primary',
                                hidden: !(isConverted && challan.convertedToInvoiceId),
                                onClick: () => {
                                  const targetInv = data.invoices.find((i) => i.id === challan.convertedToInvoiceId);
                                  if (targetInv) onPrintInvoice(targetInv);
                                },
                              },
                              {
                                id: 'print',
                                label: isHindi ? 'देखें / प्रिंट चालान' : 'Print Delivery Challan',
                                icon: <Printer className="w-3.5 h-3.5" />,
                                variant: 'primary',
                                hidden: !perms.canExportData,
                                onClick: () => onPrintInvoice(challan),
                              },
                              {
                                id: 'transport',
                                label: isHindi ? 'वाहन / ट्रांसपोर्टर बदलें' : 'Edit Vehicle / Transport',
                                icon: <Truck className="w-3.5 h-3.5" />,
                                hidden: !(perms.canCreateEditTransactions && !isConverted),
                                onClick: () => openQuickEditTransport(challan),
                              },
                              {
                                id: 'edit',
                                label: isHindi ? 'चालान संपादित करें' : 'Edit Challan',
                                icon: <Edit3 className="w-3.5 h-3.5" />,
                                hidden: !(onEditInvoice && perms.canCreateEditTransactions && !isConverted),
                                onClick: () => onEditInvoice?.(challan),
                              },
                              {
                                id: 'delete',
                                label: isHindi ? 'हटाएँ (Delete)' : 'Delete Challan',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger',
                                dividerBefore: true,
                                hidden: !perms.canDeleteRecords,
                                onClick: () => setDeletingId(challan.id),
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
            {filteredChallans.length > 0 && (
              <tfoot className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-primary)] font-bold text-xs">
                <tr>
                  <td colSpan={5} className="p-3 text-right text-[var(--text-secondary)] uppercase tracking-wider">
                    {isHindi ? `कुल योग (${filteredChallans.length} चालान)` : `Grand Total (${filteredChallans.length} Challans)`}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-[var(--text-primary)] text-sm">
                    {formatCurrency(filteredChallanTotals.grandTotal, currency)}
                  </td>
                  <td colSpan={2} className="p-3" />
                </tr>
              </tfoot>
            )}
          </table>

          {/* Mobile Card View for Delivery Challans */}
          <div className="md:hidden divide-y divide-[var(--border-primary)] p-2">
            {filteredChallans.length === 0 ? (
              <div className="p-8 text-center text-[var(--text-muted)] text-xs">
                {isHindi ? 'कोई डिलीवरी चालान नहीं मिला।' : 'No delivery challans found.'}
              </div>
            ) : (
              filteredChallans.map((challan) => {
                const currentStatus = (challan.deliveryStatus as DeliveryChallanStatus) || 'Pending Dispatch';
                const isConverted = currentStatus === 'Converted to Invoice';
                const transportDisplay = challan.driverName || challan.transporterName || challan.shippedVia || '';

                return (
                  <div
                    key={`mob-dc-${challan.id}`}
                    className="p-3.5 space-y-3 rounded-2xl mb-2.5 bg-[var(--bg-elevated)] border border-[var(--border-primary)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => onPrintInvoice(challan)}
                          className="font-bold text-sm font-mono text-amber-600 dark:text-amber-400 hover:underline hover:text-indigo-600 dark:hover:text-indigo-300 cursor-pointer text-left"
                          title={isHindi ? 'चालान विवरण खोलें' : 'Click to view Delivery Challan'}
                        >
                          {challan.invoiceNumber}
                        </button>
                        <span className="text-[11px] text-[var(--text-muted)] ml-2">{challan.date}</span>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClass(currentStatus)}`}>
                        {currentStatus}
                      </span>
                    </div>

                    <div className="space-y-1">
                      {onOpenPartyLedger ? (
                        <button
                          type="button"
                          onClick={() => {
                            const matchedParty = (data.parties || []).find(
                              p => p.id === challan.partyId || p.name.toLowerCase() === challan.partyName.toLowerCase()
                            );
                            onOpenPartyLedger(matchedParty?.id || challan.partyId || challan.partyName);
                          }}
                          className="font-extrabold text-sm text-[var(--text-primary)] hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                          title={isHindi ? 'पार्टी का पूरा लेजर देखें' : 'Click to open Party Ledger'}
                        >
                          {challan.partyName}
                        </button>
                      ) : (
                        <div className="font-extrabold text-sm text-[var(--text-primary)]">{challan.partyName}</div>
                      )}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-semibold">
                          {challan.challanReason || 'Supply on Approval'}
                        </span>
                        {challan.vehicleNo && (
                          <span className="font-mono font-bold text-amber-500">🚚 {challan.vehicleNo}</span>
                        )}
                        {transportDisplay && <span>• {transportDisplay}</span>}
                      </div>
                    </div>

                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono">
                      <div>
                        <span className="text-[10px] text-[var(--text-muted)] uppercase block">Challan Value</span>
                        <span className="text-sm font-black text-[var(--text-primary)]">{formatCurrency(challan.grandTotal, currency)}</span>
                      </div>
                      {!isConverted && perms.canCreateEditTransactions && (
                        <select
                          value={currentStatus}
                          onChange={(e) => handleUpdateDeliveryStatus(challan, e.target.value as DeliveryChallanStatus)}
                          className="text-xs hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 font-semibold"
                        >
                          <option value="Pending Dispatch">Pending Dispatch</option>
                          <option value="In Transit">In Transit</option>
                          <option value="Delivered">Delivered</option>
                        </select>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      {!isConverted && perms.canCreateEditTransactions && (
                        <button
                          type="button"
                          onClick={() => handleConvertChallanToInvoice(challan)}
                          className="flex-1 min-h-[44px] px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-95 shadow-md shadow-emerald-600/20"
                        >
                          <ArrowRightLeft className="w-4 h-4" />
                          <span>Convert to Invoice</span>
                        </button>
                      )}
                      {perms.canExportData && (
                        <button
                          type="button"
                          onClick={() => onPrintInvoice(challan)}
                          className="min-h-[44px] px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl font-bold text-xs text-indigo-500 flex items-center justify-center gap-1.5"
                        >
                          <Printer className="w-4 h-4" />
                          <span>Print</span>
                        </button>
                      )}
                      {onEditInvoice && perms.canCreateEditTransactions && !isConverted && (
                        <button
                          type="button"
                          onClick={() => onEditInvoice(challan)}
                          className="min-h-[44px] min-w-[44px] px-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl text-amber-500 flex items-center justify-center"
                        >
                          <Edit3 className="w-4 h-4" />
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

      {/* Credit Notes (Sales Return) Table */}
      {activeSubTab === 'CREDIT_NOTES' && (
      <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
        <div className="py-2.5 px-4 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between gap-2 rounded-t-xl">
          <h3 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-emerald-500" />
            <span>{isHindi ? 'जारी क्रेडिट नोट्स (सेल्स रिटर्न / Cr. Note)' : 'Issued Credit Notes (Sales Return / Cr. Note)'}</span>
          </h3>
          <span className="text-xs font-semibold text-[var(--text-muted)]">{filteredCreditNotes.length} Notes</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-[var(--text-primary)]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs uppercase font-bold tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3">Credit Note #</th>
                <th className="p-3">Customer Party</th>
                <th className="p-3">Orig. Invoice #</th>
                <th className="p-3">Date</th>
                <th className="p-3">Reason</th>
                <th className="p-3 text-right">Tax</th>
                <th className="p-3 text-right">Total Credit</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]">
              {filteredCreditNotes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-[var(--text-muted)]">
                    <RotateCcw className="w-8 h-8 mx-auto mb-2 opacity-60" />
                    <p className="font-bold text-[var(--text-secondary)]">
                      {isHindi ? 'कोई क्रेडिट नोट दर्ज नहीं है।' : 'No Credit Notes Found'}
                    </p>
                    <p className="text-xs mt-1">
                      {isHindi ? 'सेल्स रिटर्न दर्ज करने के लिए "+ क्रेडिट नोट" पर क्लिक करें।' : 'Click "+ Credit Note" above or Cr. Note on an invoice to issue one.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredCreditNotes.map((note) => (
                  <tr key={note.id} className="hover:bg-[var(--hover-surface)] transition">
                    <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {onPrintDebitCreditNote ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPrintDebitCreditNote(note);
                          }}
                          className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-300 font-mono font-bold text-left"
                          title={isHindi ? 'क्रेडिट नोट विवरण खोलें' : 'Click to view Credit Note'}
                        >
                          {note.noteNumber}
                        </button>
                      ) : (
                        note.noteNumber
                      )}
                    </td>
                    <td className="p-3">
                      {onOpenPartyLedger ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const matchedParty = (data.parties || []).find(
                              p => p.id === note.partyId || p.name.toLowerCase() === note.partyName.toLowerCase()
                            );
                            onOpenPartyLedger(matchedParty?.id || note.partyId || note.partyName);
                          }}
                          className="font-bold text-[var(--text-primary)] hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                          title={isHindi ? 'पार्टी का पूरा लेजर देखें' : 'Click to open Party Ledger'}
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
                        const matchedInv = (data.invoices || []).find(
                          (inv) => inv.invoiceNumber === note.originalInvoiceNo
                        );
                        return matchedInv ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPrintInvoice(matchedInv);
                            }}
                            className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 font-mono font-semibold text-indigo-600 dark:text-indigo-400"
                            title={isHindi ? 'मूल इनवॉइस खोलें' : 'Click to view original Invoice'}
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
                    <td className="p-3 text-right font-mono tabular-nums font-bold text-emerald-500">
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
                            className="px-1.5 py-1 bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-primary)] text-[10px] rounded cursor-pointer"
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
                              label: isHindi ? 'क्रेडिट नोट संपादित करें' : 'Edit Credit Note',
                              icon: <Edit3 className="w-3.5 h-3.5" />,
                              hidden: !(onEditCreditNote && (perms.canCreateEditTransactions || perms.canCreateEditVouchers)),
                              onClick: () => onEditCreditNote?.(note),
                            },
                            {
                              id: 'ledger',
                              label: isHindi ? 'पार्टी लेजर देखें' : 'View Party Ledger',
                              icon: <History className="w-3.5 h-3.5" />,
                              hidden: !onOpenPartyLedger,
                              onClick: () => {
                                const matchedParty = (data.parties || []).find(
                                  (p) => p.id === note.partyId || p.name.toLowerCase() === (note.partyName || '').toLowerCase()
                                );
                                onOpenPartyLedger?.(matchedParty?.id || note.partyId || note.partyName);
                              },
                            },
                            {
                              id: 'delete',
                              label: isHindi ? 'हटाएँ (Delete)' : 'Delete Credit Note',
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
            {filteredCreditNotes.length > 0 && (
              <tfoot className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-primary)] font-bold text-xs">
                <tr>
                  <td colSpan={5} className="p-3 text-right text-[var(--text-secondary)] uppercase tracking-wider">
                    {isHindi ? `कुल योग (${filteredCreditNotes.length} नोट्स)` : `Grand Total (${filteredCreditNotes.length} Notes)`}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                    {formatCurrency(filteredCreditNoteTotals.totalTax, currency)}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums text-emerald-500 text-sm">
                    {formatCurrency(filteredCreditNoteTotals.grandTotal, currency)}
                  </td>
                  <td className="p-3" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
      )}

      {/* Payment Recording Modal */}
      {recordPayModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-md p-5 text-[var(--text-primary)] space-y-4">
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-500" />
              <span>{isHindi ? 'ग्राहक से रसीद दर्ज करें' : 'Record Receipt Payment'}</span>
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Invoice: <strong>{recordPayModal.invoiceNumber}</strong> ({recordPayModal.partyName})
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
                    <option value="UPI">UPI</option>
                    <option value="CARD">{isHindi ? 'कार्ड (Card)' : 'Card'}</option>
                    <option value="BANK_TRANSFER">{isHindi ? 'बैंक ट्रांसफर' : 'Bank Transfer'}</option>
                    <option value="CHEQUE">{isHindi ? 'चेक (Cheque)' : 'Cheque'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'खाते में जमा' : 'Deposit Account'}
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
                  {isHindi ? 'प्राप्त राशि (Amount Received)' : 'Amount Received'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  max={recordPayModal.grandTotal - recordPayModal.amountPaid}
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
                  {isHindi ? 'रसीद सेव करें' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Transport & Challan Status Edit Modal */}
      {quickEditChallan && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-md p-5 text-[var(--text-primary)] space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Truck className="w-5 h-5 text-amber-500" />
                <span>{isHindi ? 'वाहन एवं डिलीवरी विवरण अपडेट करें' : 'Update Dispatch & Transport Details'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setQuickEditChallan(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Challan: <strong className="text-amber-500 font-mono">{quickEditChallan.invoiceNumber}</strong> • {quickEditChallan.partyName}
            </p>

            <form onSubmit={handleSaveQuickTransport} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'डिलीवरी स्थिति (Delivery Status)' : 'Delivery Status'}
                </label>
                <select
                  value={quickDeliveryStatus}
                  onChange={(e) => setQuickDeliveryStatus(e.target.value as DeliveryChallanStatus)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-bold text-amber-500"
                >
                  <option value="Pending Dispatch">Pending Dispatch</option>
                  <option value="In Transit">In Transit</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Converted to Invoice">Converted to Invoice</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'चालान का कारण (Challan Reason)' : 'Challan Reason'}
                </label>
                <select
                  value={quickChallanReason}
                  onChange={(e) => setQuickChallanReason(e.target.value)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold"
                >
                  <option value="Supply on Approval">Supply on Approval</option>
                  <option value="Job Work">Job Work</option>
                  <option value="Stock Transfer">Stock Transfer</option>
                  <option value="Liquid Gas/Goods">Liquid Gas/Goods</option>
                  <option value="Exhibition / Demo">Exhibition / Demo</option>
                  <option value="Others">Others</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'वाहन संख्या (Vehicle No.)' : 'Vehicle No.'}
                </label>
                <input
                  type="text"
                  value={quickVehicleNo}
                  onChange={(e) => setQuickVehicleNo(e.target.value.toUpperCase())}
                  placeholder="e.g. MP09AB1234"
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono uppercase"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'ट्रांसपोर्टर का नाम' : 'Transporter Name'}
                  </label>
                  <input
                    type="text"
                    value={quickTransporterName}
                    onChange={(e) => setQuickTransporterName(e.target.value)}
                    placeholder="e.g. VRL Logistics"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'ड्राइवर का नाम' : 'Driver Name'}
                  </label>
                  <input
                    type="text"
                    value={quickDriverName}
                    onChange={(e) => setQuickDriverName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickEditChallan(null)}
                  className="px-4 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold rounded-xl"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold rounded-xl shadow-lg shadow-amber-600/25"
                >
                  {isHindi ? 'विवरण सेव करें' : 'Save Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sales Order Create / Edit Modal (reuses InvoiceFormModal with Salesperson tagging) */}
      {showSoModal && (
        <InvoiceFormModal
          data={data}
          isHindi={isHindi}
          documentMode="SALES_ORDER"
          editingSalesOrder={editingSo}
          existingSalesOrders={companySalesOrders}
          onSaveSalesOrder={handleSaveSalesOrder}
          onSaveInvoice={() => {}}
          onClose={() => {
            setShowSoModal(false);
            setEditingSo(null);
          }}
        />
      )}

      {/* AI PDF / Photo Batch & Rapid Grid Importer (Sales Mode) */}
      {showSalesPdfImporter && (
        <PurchaseBillPDFImporter
          data={importerMergedData}
          isHindi={isHindi}
          mode="SALES"
          allowBatchAndRapidGrid={true}
          activeUserRole={activeUserRole}
          allowAiScanner={allowAiScanner}
          aiScannerLockReason={aiScannerLockReason}
          onUpgradePlan={onUpgradePlan}
          onScanVaultUpdated={onScanVaultUpdated}
          onRecordAuditLog={onRecordAuditLog}
          onAddParty={recordImportedParty}
          onAddItem={recordImportedItem}
          onClose={() => setShowSalesPdfImporter(false)}
          onImportComplete={(imported) => {
            void handlePostImportedSalesBills([imported]);
          }}
          onBatchImportComplete={handlePostImportedSalesBills}
        />
      )}
    </div>
  );
};
