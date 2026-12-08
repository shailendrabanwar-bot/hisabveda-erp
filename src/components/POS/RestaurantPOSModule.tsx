import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  Receipt,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  UtensilsCrossed,
  X,
  Banknote,
  FileText,
  History,
} from 'lucide-react';
import {
  AppData,
  InvoiceItem,
  ItemMaster,
  PartyMaster,
  SalesInvoice,
  UserRole,
} from '../../types';
import { formatCurrency } from '../../utils/storage';
import { generateNextNumber, getBankLedgers, getCashLedgers } from '../../utils/accounting';
import { getRolePermissions, normalizeUserRole, RolePermissions } from '../../utils/rbac';
import { resolveCompanyTaxProfile, getCurrencySymbol } from '../../utils/companyProfile';
import { resolveIsInterStateSupply } from '../../utils/gstAuditEngine';
import { ensureGodowns, resolvePosGodownId } from '../../utils/inventoryBatches';
import { printDomElement } from '../../utils/printReport';
import { formatCompanyContactLine, formatCompanyFullAddress } from '../../utils/invoicePrintHelpers';
import { QuickAddStockItemModal } from '../Common/QuickAddStockItemModal';
import { QuickAddPartyModal } from '../Common/QuickAddPartyModal';
import { SearchablePartySelect } from '../Common/SearchablePartySelect';

type TaxPresetMode = 'RESTAURANT_5' | 'ITEM_WISE' | 'NON_GST';
type PosPayMethod = 'CASH' | 'UPI' | 'CARD' | 'CREDIT';

interface RestaurantOrderLine {
  lineId: string;
  itemId: string;
  itemName: string;
  hsnSacCode: string;
  unit: string;
  rate: number;
  taxRate: number;
  qty: number;
  kotSentQty: number;
  kitchenNote: string;
}

interface KotSlipLog {
  kotNumber: string;
  createdAt: string;
  tableLabel: string;
  captainName?: string;
  items: Array<{
    itemName: string;
    qty: number;
    kitchenNote?: string;
  }>;
}

interface RestaurantTableState {
  id: string;
  label: string;
  zone: 'DINE_IN' | 'PARCEL';
  guestCount: number;
  captainName: string;
  selectedPartyId: string;
  guestName: string;
  discountPercent: number;
  taxPreset: TaxPresetMode;
  paymentMethod: PosPayMethod;
  startedAt: string | null;
  lines: RestaurantOrderLine[];
  kotLogs: KotSlipLog[];
}

interface RestaurantPOSModuleProps {
  data: AppData;
  isHindi: boolean;
  onCompleteSale: (invoice: SalesInvoice, autoPrint: boolean) => void;
  onAddParty?: (party: PartyMaster) => void;
  onAddItem?: (item: ItemMaster) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
}

const DEFAULT_TABLES: Array<{ id: string; label: string; zone: 'DINE_IN' | 'PARCEL' }> = [
  { id: 'tbl_1', label: 'T-01', zone: 'DINE_IN' },
  { id: 'tbl_2', label: 'T-02', zone: 'DINE_IN' },
  { id: 'tbl_3', label: 'T-03', zone: 'DINE_IN' },
  { id: 'tbl_4', label: 'T-04', zone: 'DINE_IN' },
  { id: 'tbl_5', label: 'T-05', zone: 'DINE_IN' },
  { id: 'tbl_6', label: 'T-06', zone: 'DINE_IN' },
  { id: 'tbl_7', label: 'T-07', zone: 'DINE_IN' },
  { id: 'tbl_8', label: 'T-08', zone: 'DINE_IN' },
  { id: 'tbl_9', label: 'T-09', zone: 'DINE_IN' },
  { id: 'tbl_10', label: 'T-10', zone: 'DINE_IN' },
  { id: 'tbl_11', label: 'T-11', zone: 'DINE_IN' },
  { id: 'tbl_12', label: 'T-12', zone: 'DINE_IN' },
  { id: 'tbl_parcel_1', label: 'Parcel-1', zone: 'PARCEL' },
  { id: 'tbl_parcel_2', label: 'Parcel-2', zone: 'PARCEL' },
];

const QUICK_KITCHEN_NOTES = ['Less Spicy', 'Extra Spicy', 'No Onion/Garlic', 'Jain Prep', 'Parcel / Pack'];

function buildInitialTableState(id: string, label: string, zone: 'DINE_IN' | 'PARCEL'): RestaurantTableState {
  return {
    id,
    label,
    zone,
    guestCount: zone === 'PARCEL' ? 1 : 2,
    captainName: '',
    selectedPartyId: '',
    guestName: '',
    discountPercent: 0,
    taxPreset: 'RESTAURANT_5',
    paymentMethod: 'CASH',
    startedAt: null,
    lines: [],
    kotLogs: [],
  };
}

export const RestaurantPOSModule: React.FC<RestaurantPOSModuleProps> = ({
  data,
  isHindi,
  onCompleteSale,
  onAddParty,
  onAddItem,
  activeUserRole,
  permissions,
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const currency = data.company.currency || 'INR';
  const currencySymbol = getCurrencySymbol(currency);
  const taxProfile = resolveCompanyTaxProfile(data.company);
  const forceZeroTax = !taxProfile.shouldChargeGstOnSales;
  const todayIso = new Date().toISOString().split('T')[0];

  const godowns = useMemo(() => ensureGodowns(data.godowns).filter((g) => g.isActive), [data.godowns]);
  const defaultGodown = useMemo(() => {
    const id = resolvePosGodownId(data.godowns);
    return godowns.find((g) => g.id === id) || godowns[0];
  }, [data.godowns, godowns]);

  const cashLedgers = useMemo(() => getCashLedgers(data), [data]);
  const bankLedgers = useMemo(() => getBankLedgers(data), [data]);
  const customerParties = useMemo(() => (data.parties || []).filter((p) => p.type !== 'VENDOR'), [data.parties]);

  const storageKey = `hv_restaurant_tables_${data.company.id || 'default'}`;
  const kotCounterKey = `hv_restaurant_kot_seq_${data.company.id || 'default'}`;

  const [tables, setTables] = useState<RestaurantTableState[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore localStorage read errors
    }
    return DEFAULT_TABLES.map((t) => buildInitialTableState(t.id, t.label, t.zone));
  });

  const [kotSeq, setKotSeq] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(kotCounterKey);
      const n = Number(raw);
      return Number.isFinite(n) && n >= 1 ? n : 1;
    } catch {
      return 1;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(tables));
    } catch {
      // ignore quota error
    }
  }, [storageKey, tables]);

  useEffect(() => {
    try {
      localStorage.setItem(kotCounterKey, String(kotSeq));
    } catch {
      // ignore quota error
    }
  }, [kotCounterKey, kotSeq]);

  const [activeTableId, setActiveTableId] = useState<string>(() => tables[0]?.id || 'tbl_1');
  const activeTable = useMemo(
    () => tables.find((t) => t.id === activeTableId) || tables[0],
    [activeTableId, tables]
  );

  // Menu search & category filter
  const [menuSearch, setMenuSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [banner, setBanner] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Modals
  const [showQuickItem, setShowQuickItem] = useState(false);
  const [showQuickParty, setShowQuickParty] = useState(false);
  const [activeKotModal, setActiveKotModal] = useState<KotSlipLog | null>(null);
  const [showKotHistoryModal, setShowKotHistoryModal] = useState(false);
  const [showBillPreviewModal, setShowBillPreviewModal] = useState(false);

  const showNotice = useCallback((type: 'ok' | 'warn' | 'err', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  }, []);

  const updateActiveTable = useCallback(
    (updater: (prev: RestaurantTableState) => RestaurantTableState) => {
      setTables((prev) =>
        prev.map((t) => (t.id === activeTable.id ? updater(t) : t))
      );
    },
    [activeTable.id]
  );

  const handleAddTable = () => {
    const dineInCount = tables.filter((t) => t.zone === 'DINE_IN').length;
    const nextNum = dineInCount + 1;
    const nextLabel = `T-${String(nextNum).padStart(2, '0')}`;
    const newTbl = buildInitialTableState(`tbl_custom_${Date.now()}`, nextLabel, 'DINE_IN');
    setTables((prev) => [...prev, newTbl]);
    setActiveTableId(newTbl.id);
  };

  // Menu Categories & Filtered Dishes
  const categories = useMemo(() => {
    const cats = new Set<string>();
    (data.items || []).forEach((it) => {
      if (it.category) cats.add(it.category);
    });
    return ['ALL', ...Array.from(cats)];
  }, [data.items]);

  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return (data.items || []).filter((it) => {
      if (selectedCategory !== 'ALL' && (it.category || '') !== selectedCategory) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        (it.code || '').toLowerCase().includes(q) ||
        (it.category || '').toLowerCase().includes(q)
      );
    });
  }, [data.items, menuSearch, selectedCategory]);

  // Add item to active table
  const addItemToTable = (item: ItemMaster) => {
    const baseRate = Number(item.salesPrice ?? item.sellingPrice ?? item.mrp ?? 0) || 0;
    const baseTax = Number(item.taxRate ?? item.gstRate ?? 5);
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

    updateActiveTable((tbl) => {
      const existing = tbl.lines.find((l) => l.itemId === item.id);
      const nextLines = existing
        ? tbl.lines.map((l) => (l.itemId === item.id ? { ...l, qty: l.qty + 1 } : l))
        : [
            ...tbl.lines,
            {
              lineId: `rline_${item.id}_${Date.now()}`,
              itemId: item.id,
              itemName: item.name,
              hsnSacCode: item.hsnSacCode || '996331',
              unit: item.unit || 'PLATE',
              rate: baseRate,
              taxRate: Number.isFinite(baseTax) ? baseTax : 5,
              qty: 1,
              kotSentQty: 0,
              kitchenNote: '',
            },
          ];
      return {
        ...tbl,
        startedAt: tbl.startedAt || nowTime,
        lines: nextLines,
      };
    });
  };

  const adjustLineQty = (lineId: string, delta: number) => {
    updateActiveTable((tbl) => {
      const nextLines = tbl.lines
        .map((l) => (l.lineId === lineId ? { ...l, qty: Math.max(0, l.qty + delta) } : l))
        .filter((l) => l.qty > 0 || l.kotSentQty > 0);
      return {
        ...tbl,
        lines: nextLines,
      };
    });
  };

  const removeLine = (lineId: string) => {
    updateActiveTable((tbl) => {
      const nextLines = tbl.lines.filter((l) => l.lineId !== lineId);
      return {
        ...tbl,
        lines: nextLines,
        startedAt: nextLines.length === 0 ? null : tbl.startedAt,
      };
    });
  };

  const updateLineNote = (lineId: string, note: string) => {
    updateActiveTable((tbl) => ({
      ...tbl,
      lines: tbl.lines.map((l) => (l.lineId === lineId ? { ...l, kitchenNote: note } : l)),
    }));
  };

  const selectedParty = useMemo(
    () => customerParties.find((p) => p.id === activeTable.selectedPartyId) || null,
    [activeTable.selectedPartyId, customerParties]
  );

  // Totals Calculation with 5% Restaurant GST Preset
  const billSummary = useMemo(() => {
    const effectivePreset: TaxPresetMode = forceZeroTax ? 'NON_GST' : activeTable.taxPreset;
    const isInterState = selectedParty
      ? resolveIsInterStateSupply({
          companyGstin: data.company.gstin,
          companyState: data.company.state,
          companyStateCode: data.company.stateCode,
          partyGstin: selectedParty.gstin,
          partyState: selectedParty.state,
          partyStateCode: selectedParty.stateCode,
        })
      : false;

    const discPct = Math.max(0, Math.min(100, Number(activeTable.discountPercent) || 0));
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    let totalQty = 0;

    for (const line of activeTable.lines) {
      if (line.qty <= 0) continue;
      const gross = line.qty * line.rate;
      const disc = (gross * discPct) / 100;
      const taxable = gross - disc;
      const appliedRate =
        effectivePreset === 'NON_GST'
          ? 0
          : effectivePreset === 'RESTAURANT_5'
          ? 5
          : line.taxRate;
      const taxAmt = (taxable * appliedRate) / 100;
      subtotal += gross;
      totalDiscount += disc;
      totalTax += taxAmt;
      totalQty += line.qty;
    }

    const cgstAmount =
      effectivePreset === 'NON_GST' || isInterState ? 0 : Math.round((totalTax / 2) * 100) / 100;
    const sgstAmount =
      effectivePreset === 'NON_GST' || isInterState ? 0 : Math.round((totalTax / 2) * 100) / 100;
    const igstAmount =
      effectivePreset === 'NON_GST' || !isInterState ? 0 : Math.round(totalTax * 100) / 100;

    const exactTotal = subtotal - totalDiscount + cgstAmount + sgstAmount + igstAmount;
    const grandTotal = Math.round(exactTotal);
    const roundOff = Math.round((grandTotal - exactTotal) * 100) / 100;

    return {
      effectivePreset,
      isInterState,
      subtotal: Math.round(subtotal * 100) / 100,
      totalDiscount: Math.round(totalDiscount * 100) / 100,
      taxableAmount: Math.round((subtotal - totalDiscount) * 100) / 100,
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalTax: Math.round((cgstAmount + sgstAmount + igstAmount) * 100) / 100,
      roundOff,
      grandTotal,
      totalQty,
    };
  }, [activeTable.discountPercent, activeTable.lines, activeTable.taxPreset, data.company.gstin, data.company.state, data.company.stateCode, forceZeroTax, selectedParty]);

  const pendingKotItems = useMemo(
    () =>
      activeTable.lines
        .map((l) => ({ line: l, delta: l.qty - l.kotSentQty }))
        .filter((x) => x.delta !== 0),
    [activeTable.lines]
  );

  // Generate & Preview/Print KOT
  const handleGenerateKot = (autoPrintNow = false) => {
    if (activeTable.lines.length === 0) {
      showNotice('warn', isHindi ? 'टेबल में पहले आइटम जोड़ें।' : 'Add dishes to the table before sending KOT.');
      return;
    }
    const itemsToPrint =
      pendingKotItems.length > 0
        ? pendingKotItems.map(({ line, delta }) => ({
            itemName: line.itemName,
            qty: delta,
            kitchenNote: line.kitchenNote || undefined,
          }))
        : activeTable.lines.map((line) => ({
            itemName: line.itemName,
            qty: line.qty,
            kitchenNote: line.kitchenNote || undefined,
          }));

    const kotNumber = `KOT-${String(kotSeq).padStart(4, '0')}`;
    const slip: KotSlipLog = {
      kotNumber,
      createdAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      tableLabel: activeTable.label,
      captainName: activeTable.captainName || undefined,
      items: itemsToPrint,
    };

    setKotSeq((n) => n + 1);
    updateActiveTable((tbl) => ({
      ...tbl,
      lines: tbl.lines
        .filter((l) => l.qty > 0)
        .map((l) => ({ ...l, kotSentQty: l.qty })),
      kotLogs: [slip, ...tbl.kotLogs],
    }));

    setActiveKotModal(slip);
    showNotice(
      'ok',
      isHindi
        ? `👨‍🍳 ${kotNumber} (${activeTable.label}) किचन के लिए तैयार!`
        : `👨‍🍳 ${kotNumber} generated for ${activeTable.label}!`
    );

    if (autoPrintNow) {
      window.setTimeout(() => {
        printDomElement('hv-kot-80mm-ticket', {
          paperSize: 'Thermal-3inch',
          title: `${kotNumber} - ${activeTable.label}`,
        });
      }, 150);
    }
  };

  // Preview Bill number for 80mm receipt
  const nextInvoiceNumber = useMemo(
    () => generateNextNumber('POS', data.invoices || []),
    [data.invoices]
  );

  // Settle Table Bill & Save Accounting Invoice
  const handleCompleteTableBill = (print80mmAfterSave: boolean) => {
    if (!perms.canCreateEditTransactions) {
      showNotice('err', isHindi ? 'बिल बनाने की अनुमति नहीं है।' : 'No billing permission.');
      return;
    }
    const activeLines = activeTable.lines.filter((l) => l.qty > 0);
    if (activeLines.length === 0) {
      showNotice('warn', isHindi ? 'बिल खाली है — पहले आइटम जोड़ें।' : 'Order is empty — add items first.');
      return;
    }

    const discPct = Math.max(0, Math.min(100, Number(activeTable.discountPercent) || 0));
    const effectivePreset = billSummary.effectivePreset;

    const invoiceItems: InvoiceItem[] = activeLines.map((line) => {
      const gross = line.qty * line.rate;
      const disc = (gross * discPct) / 100;
      const taxable = gross - disc;
      const effTaxRate =
        effectivePreset === 'NON_GST'
          ? 0
          : effectivePreset === 'RESTAURANT_5'
          ? 5
          : line.taxRate;
      const taxAmt = (taxable * effTaxRate) / 100;
      return {
        id: line.lineId,
        itemId: line.itemId,
        itemName: line.itemName,
        hsnSacCode: line.hsnSacCode || '996331',
        quantity: line.qty,
        unit: line.unit || 'PLATE',
        rate: Math.round(line.rate * 100) / 100,
        discountPercent: discPct,
        taxRate: effTaxRate,
        taxAmount: Math.round(taxAmt * 100) / 100,
        totalAmount: Math.round((taxable + taxAmt) * 100) / 100,
        godownId: defaultGodown?.id,
        godownName: defaultGodown?.name,
      };
    });

    const payMethod = activeTable.paymentMethod;
    const paid = payMethod === 'CREDIT' ? 0 : billSummary.grandTotal;
    const status = payMethod === 'CREDIT' ? 'UNPAID' : 'PAID';
    const partyName =
      selectedParty?.name ||
      activeTable.guestName.trim() ||
      `Table ${activeTable.label} Guest`;
    const partyState = selectedParty?.state || data.company.state || '';
    const resolvedPaymentAccountId =
      payMethod === 'CASH'
        ? cashLedgers[0]?.id || 'acc_cash'
        : payMethod === 'UPI' || payMethod === 'CARD'
        ? bankLedgers[0]?.id || 'acc_bank'
        : undefined;

    const newInvoice: SalesInvoice = {
      id: `inv_rest_${Date.now()}`,
      invoiceNumber: nextInvoiceNumber,
      date: todayIso,
      dueDate: todayIso,
      invoiceType: effectivePreset === 'NON_GST' ? 'RETAIL_BILL' : 'TAX_INVOICE',
      partyId: selectedParty?.id || 'pty_walkin_cash',
      partyName,
      partyGstin: selectedParty?.gstin || '',
      partyGstCategory: selectedParty?.gstCategory || 'UNREGISTERED',
      partyAddress: selectedParty?.address || `Table ${activeTable.label}`,
      partyState,
      placeOfSupply: partyState,
      isInterState: effectivePreset === 'NON_GST' ? false : billSummary.isInterState,
      items: invoiceItems,
      subtotal: billSummary.subtotal,
      totalDiscount: billSummary.totalDiscount,
      cgstAmount: billSummary.cgstAmount,
      sgstAmount: billSummary.sgstAmount,
      igstAmount: billSummary.igstAmount,
      cessAmount: 0,
      registrationTypeAtSupply: taxProfile.gstRegistrationType,
      totalTax: billSummary.totalTax,
      roundOff: billSummary.roundOff,
      grandTotal: billSummary.grandTotal,
      amountPaid: paid,
      showAdvanceOnInvoice: false,
      status,
      paymentMode: payMethod,
      paymentAccountId: resolvedPaymentAccountId,
      notes: `Restaurant POS • ${activeTable.label}${
        activeTable.captainName ? ` • Captain: ${activeTable.captainName}` : ''
      } • ${
        effectivePreset === 'RESTAURANT_5'
          ? '5% Restaurant GST'
          : effectivePreset === 'ITEM_WISE'
          ? 'Item GST'
          : 'Non-GST'
      }`,
      godownId: defaultGodown?.id,
      godownName: defaultGodown?.name,
      isPosSale: true,
      posCounterName: `Table ${activeTable.label}`,
      tenderedAmount: paid,
      changeAmount: 0,
      paymentBreakdown: {
        cash: payMethod === 'CASH' ? paid : 0,
        upi: payMethod === 'UPI' ? paid : 0,
        card: payMethod === 'CARD' ? paid : 0,
        credit: payMethod === 'CREDIT' ? billSummary.grandTotal : 0,
      },
    };

    if (print80mmAfterSave) {
      printDomElement('hv-restaurant-bill-80mm', {
        paperSize: 'Thermal-3inch',
        title: `Receipt ${nextInvoiceNumber} - ${activeTable.label}`,
      });
    }

    onCompleteSale(newInvoice, false);

    // Clear settled table
    setTables((prev) =>
      prev.map((t) =>
        t.id === activeTable.id
          ? buildInitialTableState(t.id, t.label, t.zone)
          : t
      )
    );
    setShowBillPreviewModal(false);

    showNotice(
      'ok',
      isHindi
        ? `✅ टेबल ${activeTable.label} का बिल #${nextInvoiceNumber} (${formatCurrency(billSummary.grandTotal, currency)}) सेव हो गया!`
        : `✅ Settled ${activeTable.label} • Bill #${nextInvoiceNumber} (${formatCurrency(billSummary.grandTotal, currency)}) saved!`
    );
  };

  // Running summary across all tables
  const runningTableCount = useMemo(
    () => tables.filter((t) => t.lines.some((l) => l.qty > 0)).length,
    [tables]
  );

  const computeTableTotal = (tbl: RestaurantTableState) => {
    const subtotal = tbl.lines.reduce((s, l) => s + l.qty * l.rate, 0);
    const disc = (subtotal * (tbl.discountPercent || 0)) / 100;
    const taxable = subtotal - disc;
    const tax =
      forceZeroTax || tbl.taxPreset === 'NON_GST'
        ? 0
        : tbl.taxPreset === 'RESTAURANT_5'
        ? taxable * 0.05
        : tbl.lines.reduce((s, l) => {
            const g = l.qty * l.rate;
            const d = (g * (tbl.discountPercent || 0)) / 100;
            return s + ((g - d) * l.taxRate) / 100;
          }, 0);
    return Math.round(taxable + tax);
  };

  return (
    <div className="md:flex-1 md:min-h-0 flex flex-col p-3 sm:p-4 gap-3 w-full max-w-[1600px] mx-auto md:overflow-hidden text-[var(--text-primary)]">
      {/* Top Bar */}
      <div className="shrink-0 hv-surface border border-[var(--border-primary)] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-600 text-white hv-keep-white shadow-md shadow-emerald-600/25">
            <UtensilsCrossed className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm sm:text-base font-black text-[var(--text-primary)]">
                {isHindi ? 'होटल एवं रेस्टोरेंट POS / KOT' : 'Hotel & Restaurant POS & KOT'}
              </h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full hv-pill-emerald border">
                5% GST Preset Ready
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full hv-pill-amber border">
                {runningTableCount} / {tables.length} {isHindi ? 'टेबल सक्रिय' : 'Tables Running'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              {isHindi
                ? 'टेबल-वाइज़ लाइव ऑर्डर, किचन ऑर्डर टिकट (KOT) और 80mm थर्मल बिल प्रिंट'
                : 'Table-wise order tracking, instant Kitchen Order Tickets (KOT), and 80mm thermal billing'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAddTable}
            className="px-3 py-1.5 rounded-xl border border-[var(--border-primary)] hv-elevated hover:bg-[var(--hover-surface)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-indigo-500" />
            <span>{isHindi ? 'नया टेबल जोड़ें' : 'Add Table'}</span>
          </button>

          {onAddItem && (
            <button
              type="button"
              onClick={() => setShowQuickItem(true)}
              className="px-3 py-1.5 rounded-xl hv-pill-indigo border text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:opacity-90"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>{isHindi ? 'नई डिश / आइटम' : 'Add Dish / Item'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Status Banner */}
      {banner && (
        <div
          className={`shrink-0 px-4 py-2 rounded-xl border text-xs font-bold flex items-center justify-between ${
            banner.type === 'ok'
              ? 'hv-pill-emerald'
              : banner.type === 'warn'
              ? 'hv-pill-amber'
              : 'hv-pill-rose'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="p-0.5 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Column Restaurant Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-y-auto lg:overflow-hidden">
        {/* LEFT COLUMN (3 cols): Table Floor Grid */}
        <div className="lg:col-span-3 hv-surface border border-[var(--border-primary)] rounded-2xl p-3 flex flex-col min-h-[260px] lg:min-h-0 lg:overflow-hidden">
          <div className="flex items-center justify-between mb-2.5 shrink-0">
            <span className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
              {isHindi ? 'टेबल एवं पार्सल फ्लोर' : 'Tables & Parcel Floor'}
            </span>
            <span className="text-[10px] font-mono text-[var(--text-muted)]">
              {tables.length} Slots
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-2 gap-2 content-start">
            {tables.map((tbl) => {
              const isSelected = tbl.id === activeTable.id;
              const activeQty = tbl.lines.reduce((s, l) => s + l.qty, 0);
              const hasPendingKot = tbl.lines.some((l) => l.qty !== l.kotSentQty);
              const runningAmt = activeQty > 0 ? computeTableTotal(tbl) : 0;
              const isOccupied = activeQty > 0;

              return (
                <button
                  key={tbl.id}
                  type="button"
                  onClick={() => setActiveTableId(tbl.id)}
                  className={`text-left p-2.5 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between min-h-[78px] ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-500/12 shadow-md'
                      : hasPendingKot
                      ? 'border-amber-500/60 bg-amber-500/10 hover:border-amber-500'
                      : isOccupied
                      ? 'border-emerald-500/60 bg-emerald-500/10 hover:border-emerald-500'
                      : 'border-[var(--border-primary)] bg-[var(--bg-elevated)] hover:border-[var(--border-subtle)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-black text-[var(--text-primary)] truncate">
                      {tbl.label}
                    </span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${
                        hasPendingKot
                          ? 'hv-pill-amber'
                          : isOccupied
                          ? 'hv-pill-emerald'
                          : 'bg-slate-500/10 border-slate-500/25 text-[var(--text-muted)]'
                      }`}
                    >
                      {hasPendingKot
                        ? 'KOT'
                        : isOccupied
                        ? `${activeQty}`
                        : tbl.zone === 'PARCEL'
                        ? 'P'
                        : 'Free'}
                    </span>
                  </div>

                  {isOccupied ? (
                    <div className="mt-1.5">
                      <div className="text-xs font-black font-mono text-emerald-500">
                        {formatCurrency(runningAmt, currency)}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
                        <Clock className="w-2.5 h-2.5" />
                        <span>{tbl.startedAt || 'Running'}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[10px] text-[var(--text-muted)] mt-2">
                      {tbl.zone === 'PARCEL' ? 'Takeaway' : `${tbl.guestCount} Guests`}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* CENTER COLUMN (4 cols): Menu / Dish Quick Picker */}
        <div className="lg:col-span-4 hv-surface border border-[var(--border-primary)] rounded-2xl p-3 flex flex-col min-h-[320px] lg:min-h-0 lg:overflow-hidden">
          <div className="space-y-2 shrink-0 mb-2.5">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder={isHindi ? 'डिश / मेनू खोजें...' : 'Search menu dishes or items...'}
                className="w-full hv-input border focus:border-indigo-500 rounded-xl pl-9 pr-8 py-2 text-xs font-semibold outline-none"
              />
              {menuSearch && (
                <button
                  type="button"
                  onClick={() => setMenuSearch('')}
                  className="absolute right-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer border ${
                    selectedCategory === cat
                      ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                      : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
                  }`}
                >
                  {cat === 'ALL' ? (isHindi ? 'सभी मेनू' : 'All Dishes') : cat}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-2 gap-2 content-start pr-0.5">
            {filteredMenu.map((item) => {
              const rate = Number(item.salesPrice ?? item.sellingPrice ?? item.mrp ?? 0) || 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => addItemToTable(item)}
                  className="text-left p-2.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-elevated)] hover:border-indigo-500 hover:bg-indigo-500/5 transition cursor-pointer flex flex-col justify-between gap-1.5"
                >
                  <div>
                    <div className="text-xs font-extrabold text-[var(--text-primary)] line-clamp-2 leading-tight">
                      {item.name}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                      {item.category || 'Kitchen'} • {item.unit || 'PLATE'}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)]">
                    <span className="text-xs font-black font-mono text-emerald-500">
                      {currencySymbol}
                      {rate.toFixed(0)}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400">
                      + Add
                    </span>
                  </div>
                </button>
              );
            })}

            {filteredMenu.length === 0 && (
              <div className="col-span-2 text-center py-10 space-y-2 text-xs text-[var(--text-muted)]">
                <p>
                  {isHindi
                    ? 'कोई मेनू आइटम नहीं मिला। नया डिश जोड़ें।'
                    : 'No dishes found in Inventory. Add a menu dish to start ordering.'}
                </p>
                {onAddItem && (
                  <button
                    type="button"
                    onClick={() => setShowQuickItem(true)}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white hv-keep-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'पहला डिश जोड़ें' : 'Add Menu Dish'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): Active Table Order, KOT & 80mm Settlement */}
        <div className="lg:col-span-5 hv-surface border border-[var(--border-primary)] rounded-2xl p-3.5 flex flex-col min-h-[420px] lg:min-h-0 lg:overflow-hidden">
          {/* Active Table Meta Header */}
          <div className="shrink-0 space-y-2 pb-2.5 border-b border-[var(--border-primary)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white hv-keep-white text-xs font-black">
                  {activeTable.label}
                </span>
                <span className="text-xs font-bold text-[var(--text-secondary)]">
                  {activeTable.zone === 'PARCEL' ? 'Parcel / Takeaway' : 'Dine-In Table'}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {activeTable.kotLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowKotHistoryModal(true)}
                    className="px-2.5 py-1 rounded-lg border border-[var(--border-primary)] hv-elevated text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[var(--hover-surface)]"
                  >
                    <History className="w-3 h-3 text-amber-500" />
                    <span>KOTs ({activeTable.kotLogs.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowBillPreviewModal(true)}
                  disabled={billSummary.totalQty === 0}
                  className="px-2.5 py-1 rounded-lg border border-[var(--border-primary)] hv-elevated text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[var(--hover-surface)] disabled:opacity-40"
                >
                  <FileText className="w-3 h-3 text-emerald-500" />
                  <span>80mm Bill</span>
                </button>
              </div>
            </div>

            {/* Guest Count, Captain, Customer Party */}
            <div className="grid grid-cols-3 gap-2">
              <div className="flex items-center gap-1.5 hv-input border rounded-xl px-2 py-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={activeTable.guestCount}
                  onChange={(e) =>
                    updateActiveTable((t) => ({
                      ...t,
                      guestCount: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-full bg-transparent text-xs font-bold outline-none"
                  title="Guests / Covers"
                />
              </div>

              <input
                type="text"
                value={activeTable.captainName}
                onChange={(e) =>
                  updateActiveTable((t) => ({ ...t, captainName: e.target.value }))
                }
                placeholder={isHindi ? 'वेटर/कैप्टन' : 'Waiter / Captain'}
                className="hv-input border rounded-xl px-2.5 py-1.5 text-xs font-semibold outline-none"
              />

              <input
                type="text"
                value={activeTable.guestName}
                onChange={(e) =>
                  updateActiveTable((t) => ({ ...t, guestName: e.target.value }))
                }
                placeholder={isHindi ? 'ग्राहक नाम' : 'Guest Name'}
                className="hv-input border rounded-xl px-2.5 py-1.5 text-xs font-semibold outline-none"
              />
            </div>

            {customerParties.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <SearchablePartySelect
                    parties={customerParties}
                    selectedPartyId={activeTable.selectedPartyId}
                    onSelectParty={(partyId) =>
                      updateActiveTable((t) => ({ ...t, selectedPartyId: partyId }))
                    }
                    placeholder={isHindi ? 'वॉक-इन गेस्ट (या B2B पार्टी चुनें)' : 'Walk-in Guest (or select B2B Party)'}
                    isHindi={isHindi}
                  />
                </div>
                {onAddParty && (
                  <button
                    type="button"
                    onClick={() => setShowQuickParty(true)}
                    className="p-2 rounded-xl border border-[var(--border-primary)] hv-elevated hover:bg-[var(--hover-surface)] cursor-pointer shrink-0"
                    title={isHindi ? 'नई पार्टी जोड़ें' : 'Quick Add Party'}
                  >
                    <UserPlus className="w-3.5 h-3.5 text-indigo-500" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Order Items List */}
          <div className="flex-1 min-h-0 overflow-y-auto py-2 space-y-2 pr-0.5">
            {activeTable.lines.map((line) => {
              const pendingDelta = line.qty - line.kotSentQty;
              return (
                <div
                  key={line.lineId}
                  className="p-2.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-elevated)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                          {line.itemName}
                        </span>
                        {pendingDelta > 0 && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400 border border-amber-500/35 shrink-0">
                            +{pendingDelta} KOT
                          </span>
                        )}
                        {pendingDelta === 0 && line.kotSentQty > 0 && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 shrink-0">
                            Sent
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] font-mono">
                        {currencySymbol}
                        {line.rate.toFixed(2)} × {line.qty} ={' '}
                        <strong className="text-[var(--text-primary)]">
                          {currencySymbol}
                          {(line.rate * line.qty).toFixed(2)}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => adjustLineQty(line.lineId, -1)}
                        className="w-7 h-7 rounded-lg border border-[var(--border-primary)] hv-surface flex items-center justify-center cursor-pointer hover:bg-[var(--hover-surface)]"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center text-xs font-black font-mono">
                        {line.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustLineQty(line.lineId, 1)}
                        className="w-7 h-7 rounded-lg border border-[var(--border-primary)] hv-surface flex items-center justify-center cursor-pointer hover:bg-[var(--hover-surface)]"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeLine(line.lineId)}
                        className="w-7 h-7 rounded-lg text-rose-500 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer ml-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Kitchen Note */}
                  <div className="flex flex-wrap items-center gap-1">
                    <input
                      type="text"
                      value={line.kitchenNote}
                      onChange={(e) => updateLineNote(line.lineId, e.target.value)}
                      placeholder={isHindi ? 'किचन नोट (कम तीखा / जैन)...' : 'Kitchen note (e.g. Less Spicy)...'}
                      className="flex-1 min-w-[120px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[10px] outline-none"
                    />
                    {QUICK_KITCHEN_NOTES.slice(0, 3).map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => updateLineNote(line.lineId, chip)}
                        className="text-[9px] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            {activeTable.lines.length === 0 && (
              <div className="text-center py-10 text-xs text-[var(--text-muted)]">
                <UtensilsCrossed className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p>
                  {isHindi
                    ? `टेबल ${activeTable.label} खाली है — बाईं ओर से डिश चुनें।`
                    : `${activeTable.label} is open — tap dishes from the menu to start order.`}
                </p>
              </div>
            )}
          </div>

          {/* Bottom Tax Preset, Totals & KOT / Settlement Actions */}
          <div className="shrink-0 pt-2.5 border-t border-[var(--border-primary)] space-y-2.5">
            {/* 5% Restaurant GST Preset Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'RESTAURANT_5', label: '5% Restaurant GST' },
                    { id: 'ITEM_WISE', label: 'Item GST %' },
                    { id: 'NON_GST', label: '0% Non-GST' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={forceZeroTax && preset.id !== 'NON_GST'}
                    onClick={() => updateActiveTable((t) => ({ ...t, taxPreset: preset.id }))}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                      billSummary.effectivePreset === preset.id
                        ? 'bg-emerald-600 text-white hv-keep-white border-emerald-500'
                        : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 text-[10px] font-bold text-[var(--text-muted)]">
                <span>Disc %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={activeTable.discountPercent}
                  onChange={(e) =>
                    updateActiveTable((t) => ({
                      ...t,
                      discountPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-12 hv-input border rounded-lg px-1.5 py-0.5 text-center font-mono text-xs outline-none"
                />
              </div>
            </div>

            {/* Totals Summary Box */}
            <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] space-y-1 text-xs">
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>Subtotal ({billSummary.totalQty} items)</span>
                <span className="font-mono">{formatCurrency(billSummary.subtotal, currency)}</span>
              </div>
              {billSummary.totalDiscount > 0 && (
                <div className="flex justify-between text-amber-500">
                  <span>Discount ({activeTable.discountPercent}%)</span>
                  <span className="font-mono">-{formatCurrency(billSummary.totalDiscount, currency)}</span>
                </div>
              )}
              {billSummary.effectivePreset !== 'NON_GST' && (
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>
                    {billSummary.isInterState
                      ? 'IGST'
                      : billSummary.effectivePreset === 'RESTAURANT_5'
                      ? 'GST 5% (CGST 2.5% + SGST 2.5%)'
                      : 'CGST + SGST'}
                  </span>
                  <span className="font-mono">{formatCurrency(billSummary.totalTax, currency)}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-1 border-t border-[var(--border-subtle)] text-sm font-black">
                <span>Grand Total</span>
                <span className="font-mono text-emerald-500 text-base">
                  {formatCurrency(billSummary.grandTotal, currency)}
                </span>
              </div>
            </div>

            {/* Payment Mode Pills */}
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'CASH', label: 'Cash', icon: Banknote },
                  { id: 'UPI', label: 'UPI', icon: Smartphone },
                  { id: 'CARD', label: 'Card', icon: CreditCard },
                  { id: 'CREDIT', label: 'Room/Cr', icon: Receipt },
                ] as const
              ).map((pm) => {
                const Icon = pm.icon;
                const active = activeTable.paymentMethod === pm.id;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => updateActiveTable((t) => ({ ...t, paymentMethod: pm.id }))}
                    className={`py-1.5 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition ${
                      active
                        ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                        : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{pm.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Action Buttons: KOT & 80mm Receipt Settlement */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={activeTable.lines.length === 0}
                onClick={() => handleGenerateKot(false)}
                className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow transition"
              >
                <ChefHat className="w-4 h-4" />
                <span>
                  {pendingKotItems.length > 0
                    ? `Send KOT (${pendingKotItems.length})`
                    : 'Reprint KOT'}
                </span>
              </button>

              <button
                type="button"
                disabled={billSummary.totalQty === 0}
                onClick={() => setShowBillPreviewModal(true)}
                className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white hv-keep-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow transition"
              >
                <Printer className="w-4 h-4" />
                <span>Settle & 80mm Bill</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* HIDDEN / MODAL 80MM KOT PRINT PREVIEW */}
      {activeKotModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ChefHat className="w-4 h-4 text-amber-500" />
                <span className="text-xs font-black">80mm Kitchen Order Ticket (KOT)</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveKotModal(null)}
                className="p-1 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 flex justify-center bg-slate-200 dark:bg-slate-900/70">
              <div
                id="hv-kot-80mm-ticket"
                className="w-[80mm] bg-white text-slate-950 p-3 font-mono text-[11px] leading-snug border border-slate-300 shadow"
              >
                <div className="text-center border-b border-dashed border-slate-500 pb-2 mb-2">
                  <div className="font-black text-xs uppercase">{data.company.name}</div>
                  <div className="font-black text-sm tracking-wider mt-0.5">*** KITCHEN ORDER (KOT) ***</div>
                </div>
                <div className="flex justify-between text-[11px] font-bold">
                  <span>KOT: {activeKotModal.kotNumber}</span>
                  <span>Time: {activeKotModal.createdAt}</span>
                </div>
                <div className="flex justify-between text-xs font-black mt-0.5 pb-1.5 border-b border-dashed border-slate-500">
                  <span>TABLE: {activeKotModal.tableLabel}</span>
                  {activeKotModal.captainName && <span>Cap: {activeKotModal.captainName}</span>}
                </div>
                <table className="w-full mt-2 text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-400 text-left">
                      <th className="py-1">DISH / ITEM</th>
                      <th className="py-1 text-right">QTY</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeKotModal.items.map((it, idx) => (
                      <tr key={idx} className="border-b border-dotted border-slate-300">
                        <td className="py-1 pr-2">
                          <div className="font-bold">{it.itemName}</div>
                          {it.kitchenNote && (
                            <div className="text-[10px] italic">Note: {it.kitchenNote}</div>
                          )}
                        </td>
                        <td className="py-1 text-right font-black text-xs align-top">
                          {it.qty > 0 ? `+${it.qty}` : it.qty}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="text-center text-[10px] mt-3 pt-1.5 border-t border-dashed border-slate-500">
                  -- Prepare Immediately --
                </div>
              </div>
            </div>

            <div className="p-3 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveKotModal(null)}
                className="px-3 py-2 rounded-xl border border-[var(--border-primary)] text-xs font-bold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() =>
                  printDomElement('hv-kot-80mm-ticket', {
                    paperSize: 'Thermal-3inch',
                    title: `${activeKotModal.kotNumber} - ${activeKotModal.tableLabel}`,
                  })
                }
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print 80mm KOT</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KOT HISTORY MODAL */}
      {showKotHistoryModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between">
              <span className="text-xs font-black">
                {activeTable.label} — KOT History ({activeTable.kotLogs.length})
              </span>
              <button
                type="button"
                onClick={() => setShowKotHistoryModal(false)}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2.5">
              {activeTable.kotLogs.map((log) => (
                <div
                  key={log.kotNumber}
                  className="p-3 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-elevated)] space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between font-bold">
                    <span>{log.kotNumber}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowKotHistoryModal(false);
                        setActiveKotModal(log);
                      }}
                      className="text-indigo-500 hover:underline text-[11px] cursor-pointer"
                    >
                      Reprint KOT
                    </button>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">{log.createdAt}</div>
                  {log.items.map((it, i) => (
                    <div key={i} className="flex justify-between text-[11px]">
                      <span>{it.itemName}</span>
                      <span className="font-mono font-bold">× {it.qty}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 80MM THERMAL RECEIPT & FINAL SETTLEMENT MODAL */}
      {showBillPreviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-black">80mm Thermal Tax Bill • {activeTable.label}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowBillPreviewModal(false)}
                className="p-1 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex justify-center bg-slate-200 dark:bg-slate-900/70">
              <div
                id="hv-restaurant-bill-80mm"
                className="w-[80mm] bg-white text-slate-950 p-3.5 font-mono text-[11px] leading-snug border border-slate-300 shadow"
              >
                <div className="text-center border-b border-dashed border-slate-500 pb-2 mb-2">
                  <div className="font-black text-sm uppercase">{data.company.name}</div>
                  {formatCompanyFullAddress(data.company) && (
                    <div className="text-[10px] mt-0.5">{formatCompanyFullAddress(data.company)}</div>
                  )}
                  {formatCompanyContactLine(data.company, ' · ', { compact: true }) && (
                    <div className="text-[10px]">{formatCompanyContactLine(data.company, ' · ', { compact: true })}</div>
                  )}
                  {data.company.gstin && (
                    <div className="text-[10px] font-bold">GSTIN: {data.company.gstin}</div>
                  )}
                  <div className="text-[11px] font-black mt-1 tracking-wide">
                    {billSummary.effectivePreset === 'NON_GST' ? 'BILL OF SUPPLY' : 'TAX INVOICE'}
                  </div>
                </div>

                <div className="text-[10px] space-y-0.5 pb-1.5 border-b border-dashed border-slate-500">
                  <div className="flex justify-between">
                    <span>Bill: {nextInvoiceNumber}</span>
                    <span>{todayIso}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>Table: {activeTable.label}</span>
                    <span>Mode: {activeTable.paymentMethod}</span>
                  </div>
                  {(selectedParty?.name || activeTable.guestName) && (
                    <div>Guest: {selectedParty?.name || activeTable.guestName}</div>
                  )}
                </div>

                <table className="w-full mt-2 text-[10px]">
                  <thead>
                    <tr className="border-b border-slate-500 text-left">
                      <th className="py-1">ITEM</th>
                      <th className="py-1 text-right">QTY</th>
                      <th className="py-1 text-right">RATE</th>
                      <th className="py-1 text-right">AMT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeTable.lines
                      .filter((l) => l.qty > 0)
                      .map((l) => (
                        <tr key={l.lineId} className="border-b border-dotted border-slate-300">
                          <td className="py-1 pr-1 font-semibold">{l.itemName}</td>
                          <td className="py-1 text-right">{l.qty}</td>
                          <td className="py-1 text-right">{l.rate.toFixed(2)}</td>
                          <td className="py-1 text-right font-bold">
                            {(l.qty * l.rate).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>

                <div className="mt-2 pt-1.5 border-t border-dashed border-slate-500 space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span>Sub Total</span>
                    <span>{billSummary.subtotal.toFixed(2)}</span>
                  </div>
                  {billSummary.totalDiscount > 0 && (
                    <div className="flex justify-between">
                      <span>Discount ({activeTable.discountPercent}%)</span>
                      <span>-{billSummary.totalDiscount.toFixed(2)}</span>
                    </div>
                  )}
                  {billSummary.cgstAmount > 0 && (
                    <div className="flex justify-between">
                      <span>
                        CGST ({billSummary.effectivePreset === 'RESTAURANT_5' ? '2.5%' : 'Half'})
                      </span>
                      <span>{billSummary.cgstAmount.toFixed(2)}</span>
                    </div>
                  )}
                  {billSummary.sgstAmount > 0 && (
                    <div className="flex justify-between">
                      <span>
                        SGST ({billSummary.effectivePreset === 'RESTAURANT_5' ? '2.5%' : 'Half'})
                      </span>
                      <span>{billSummary.sgstAmount.toFixed(2)}</span>
                    </div>
                  )}
                  {billSummary.igstAmount > 0 && (
                    <div className="flex justify-between">
                      <span>IGST</span>
                      <span>{billSummary.igstAmount.toFixed(2)}</span>
                    </div>
                  )}
                  {billSummary.roundOff !== 0 && (
                    <div className="flex justify-between">
                      <span>Round Off</span>
                      <span>{billSummary.roundOff.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-black text-xs pt-1 border-t border-slate-600">
                    <span>GRAND TOTAL</span>
                    <span>
                      {currencySymbol}
                      {billSummary.grandTotal.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="text-center text-[10px] mt-3 pt-2 border-t border-dashed border-slate-500 space-y-0.5">
                  <div className="font-bold">Thank You! Visit Again 🙏</div>
                  <div>Powered by HisabVeda ERP</div>
                </div>
              </div>
            </div>

            <div className="p-3 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleCompleteTableBill(false)}
                className="px-3.5 py-2 rounded-xl border border-[var(--border-primary)] hv-surface text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-[var(--hover-surface)]"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Save Only</span>
              </button>
              <button
                type="button"
                onClick={() => handleCompleteTableBill(true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-black text-xs flex items-center gap-1.5 cursor-pointer shadow"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print 80mm & Settle</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Dish / Item Modal */}
      {showQuickItem && onAddItem && (
        <QuickAddStockItemModal
          isHindi={isHindi}
          currency={currency}
          gstEnabled={!forceZeroTax}
          defaultGodownId={defaultGodown?.id}
          defaultGodownName={defaultGodown?.name}
          submitLabel={isHindi ? 'मेनू में डिश जोड़ें' : 'Add Dish to Menu'}
          onSave={(newItem) => {
            onAddItem(newItem);
            addItemToTable(newItem);
            setShowQuickItem(false);
          }}
          onClose={() => setShowQuickItem(false)}
        />
      )}

      {/* Quick Add Guest / Party Modal */}
      {showQuickParty && onAddParty && (
        <QuickAddPartyModal
          isHindi={isHindi}
          defaultType="CUSTOMER"
          onSave={(party) => {
            onAddParty(party);
            updateActiveTable((t) => ({ ...t, selectedPartyId: party.id }));
            setShowQuickParty(false);
          }}
          onClose={() => setShowQuickParty(false)}
        />
      )}
    </div>
  );
};
