import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  BedDouble,
  Building2,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  DoorOpen,
  FileText,
  History,
  KeyRound,
  LogIn,
  LogOut,
  Minus,
  PackagePlus,
  Phone,
  Plus,
  Printer,
  Receipt,
  Search,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  AppData,
  FoodDietaryType,
  HotelFolioMetadata,
  HotelGuestStay,
  HotelIdProofType,
  HotelRoomCharge,
  HotelRoomState,
  HotelRoomStatus,
  HotelRoomType,
  InvoiceItem,
  ItemMaster,
  MenuPortionOption,
  PartyMaster,
  RestaurantOrderMode,
  RestaurantTableStatus,
  SalesInvoice,
  UserRole,
} from '../../types';
import { AppConfiguration, loadAppConfig } from '../../utils/appConfig';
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
import { InvoicePrintTemplate } from '../Invoices/InvoicePrintTemplate';

type TaxPresetMode = 'RESTAURANT_5' | 'ITEM_WISE' | 'NON_GST';
type PosPayMethod = 'CASH' | 'UPI' | 'CARD' | 'CREDIT';

interface RestaurantOrderLine {
  lineId: string;
  itemId: string;
  itemName: string;
  portionLabel?: MenuPortionOption;
  foodType?: FoodDietaryType;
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
  orderMode: RestaurantOrderMode;
  roomNumber?: string;
  captainName?: string;
  items: Array<{
    itemName: string;
    portionLabel?: string;
    qty: number;
    kitchenNote?: string;
  }>;
}

interface RestaurantTableState {
  id: string;
  label: string;
  zone: 'DINE_IN' | 'PARCEL';
  orderMode: RestaurantOrderMode;
  tableStatus: RestaurantTableStatus;
  roomId?: string;
  roomNumber?: string;
  deliveryPhone?: string;
  deliveryAddress?: string;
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
  appConfig?: AppConfiguration;
  onCompleteSale: (invoice: SalesInvoice, autoPrint: boolean) => void;
  onAddParty?: (party: PartyMaster) => void;
  onAddItem?: (item: ItemMaster) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
}

const PORTION_OPTIONS: MenuPortionOption[] = ['Half', 'Full', 'Regular', 'Large'];
const ROOM_TYPES: HotelRoomType[] = ['Standard', 'Deluxe', 'Suite'];
const ID_PROOF_TYPES: HotelIdProofType[] = ['Aadhaar', 'Passport', 'Driving License', 'Voter ID', 'PAN'];

const DEFAULT_TABLES: Array<{ id: string; label: string; zone: 'DINE_IN' | 'PARCEL'; mode: RestaurantOrderMode }> = [
  { id: 'tbl_1', label: 'T-01', zone: 'DINE_IN', mode: 'DINE_IN' },
  { id: 'tbl_2', label: 'T-02', zone: 'DINE_IN', mode: 'DINE_IN' },
  { id: 'tbl_3', label: 'T-03', zone: 'DINE_IN', mode: 'DINE_IN' },
  { id: 'tbl_4', label: 'T-04', zone: 'DINE_IN', mode: 'DINE_IN' },
  { id: 'tbl_5', label: 'T-05', zone: 'DINE_IN', mode: 'DINE_IN' },
  { id: 'tbl_6', label: 'T-06', zone: 'DINE_IN', mode: 'DINE_IN' },
  { id: 'tbl_7', label: 'T-07', zone: 'DINE_IN', mode: 'DINE_IN' },
  { id: 'tbl_8', label: 'T-08', zone: 'DINE_IN', mode: 'DINE_IN' },
  { id: 'tbl_parcel_1', label: 'Parcel-1', zone: 'PARCEL', mode: 'TAKEAWAY' },
  { id: 'tbl_delivery_1', label: 'Delivery-1', zone: 'PARCEL', mode: 'HOME_DELIVERY' },
  { id: 'tbl_room_1', label: 'Room-Svc-1', zone: 'PARCEL', mode: 'ROOM_SERVICE' },
];

const DEFAULT_HOTEL_ROOMS: HotelRoomState[] = [
  { id: 'rm_101', roomNumber: '101', roomType: 'Standard', tariffPerNight: 1800, floor: '1st Floor', status: 'AVAILABLE', currentStay: null },
  { id: 'rm_102', roomNumber: '102', roomType: 'Standard', tariffPerNight: 1800, floor: '1st Floor', status: 'AVAILABLE', currentStay: null },
  { id: 'rm_103', roomNumber: '103', roomType: 'Standard', tariffPerNight: 2000, floor: '1st Floor', status: 'AVAILABLE', currentStay: null },
  { id: 'rm_201', roomNumber: '201', roomType: 'Deluxe', tariffPerNight: 2800, floor: '2nd Floor', status: 'AVAILABLE', currentStay: null },
  { id: 'rm_202', roomNumber: '202', roomType: 'Deluxe', tariffPerNight: 2800, floor: '2nd Floor', status: 'AVAILABLE', currentStay: null },
  { id: 'rm_203', roomNumber: '203', roomType: 'Deluxe', tariffPerNight: 3200, floor: '2nd Floor', status: 'AVAILABLE', currentStay: null },
  { id: 'rm_301', roomNumber: '301', roomType: 'Suite', tariffPerNight: 4500, floor: '3rd Floor', status: 'AVAILABLE', currentStay: null },
  { id: 'rm_302', roomNumber: '302', roomType: 'Suite', tariffPerNight: 4800, floor: '3rd Floor', status: 'AVAILABLE', currentStay: null },
];

function getLocalDateTimeInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function calculateStayNights(checkInAt: string, checkOutAt: string): number {
  const start = new Date(checkInAt).getTime();
  const end = new Date(checkOutAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 1;
  return Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
}

function getOrderModeLabel(mode: RestaurantOrderMode, isHindi = false): string {
  switch (mode) {
    case 'DINE_IN':
      return isHindi ? 'डाइन-इन' : 'Dine-In';
    case 'TAKEAWAY':
      return isHindi ? 'टेकअवे / पार्सल' : 'Takeaway / Parcel';
    case 'HOME_DELIVERY':
      return isHindi ? 'होम डिलीवरी' : 'Home Delivery';
    case 'ROOM_SERVICE':
      return isHindi ? 'रूम सर्विस' : 'Room Service';
  }
}

function getPortionRate(item: ItemMaster, portion?: MenuPortionOption): number {
  const baseRate = Number(item.salesPrice ?? item.sellingPrice ?? item.mrp ?? 0) || 0;
  if (!portion || !item.portionPrices) return baseRate;
  const key = portion.toLowerCase() as keyof NonNullable<ItemMaster['portionPrices']>;
  const custom = Number(item.portionPrices[key]);
  return Number.isFinite(custom) && custom > 0 ? custom : baseRate;
}

function buildInitialTableState(
  id: string,
  label: string,
  zone: 'DINE_IN' | 'PARCEL',
  orderMode: RestaurantOrderMode = zone === 'PARCEL' ? 'TAKEAWAY' : 'DINE_IN'
): RestaurantTableState {
  return {
    id,
    label,
    zone,
    orderMode,
    tableStatus: 'AVAILABLE',
    roomId: '',
    roomNumber: '',
    deliveryPhone: '',
    deliveryAddress: '',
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

function normalizeTableState(raw: Partial<RestaurantTableState>, idx: number): RestaurantTableState {
  const zone: 'DINE_IN' | 'PARCEL' = raw.zone === 'PARCEL' ? 'PARCEL' : 'DINE_IN';
  const lines = Array.isArray(raw.lines) ? raw.lines : [];
  const hasLines = lines.some((l) => l.qty > 0);
  const inferredMode: RestaurantOrderMode =
    raw.orderMode ||
    (raw.label?.toLowerCase().includes('delivery')
      ? 'HOME_DELIVERY'
      : raw.label?.toLowerCase().includes('room')
      ? 'ROOM_SERVICE'
      : zone === 'PARCEL'
      ? 'TAKEAWAY'
      : 'DINE_IN');
  const inferredStatus: RestaurantTableStatus =
    raw.tableStatus || (hasLines ? 'OCCUPIED' : 'AVAILABLE');

  return {
    ...buildInitialTableState(
      raw.id || `tbl_legacy_${idx}`,
      raw.label || `T-${String(idx + 1).padStart(2, '0')}`,
      zone,
      inferredMode
    ),
    ...raw,
    zone,
    orderMode: inferredMode,
    tableStatus: hasLines ? (inferredStatus === 'AVAILABLE' ? 'OCCUPIED' : inferredStatus) : 'AVAILABLE',
    lines,
    kotLogs: Array.isArray(raw.kotLogs) ? raw.kotLogs : [],
  };
}

const DietaryBadge: React.FC<{ foodType?: FoodDietaryType; size?: 'sm' | 'md' }> = ({ foodType, size = 'sm' }) => {
  if (!foodType) return null;
  const borderCls =
    foodType === 'NON_VEG'
      ? 'border-rose-500'
      : foodType === 'EGG'
      ? 'border-amber-500'
      : 'border-emerald-500';
  const fillCls =
    foodType === 'NON_VEG'
      ? 'bg-rose-500'
      : foodType === 'EGG'
      ? 'bg-amber-500'
      : 'bg-emerald-500';
  const box = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const dot = size === 'md' ? 'w-2 h-2' : 'w-1.5 h-1.5';
  return (
    <span
      className={`inline-flex items-center justify-center ${box} rounded-sm border ${borderCls} shrink-0`}
      title={foodType === 'NON_VEG' ? 'Non-Veg' : foodType === 'EGG' ? 'Egg' : 'Veg'}
    >
      <span className={`${dot} rounded-full ${fillCls}`} />
    </span>
  );
};

export const RestaurantPOSModule: React.FC<RestaurantPOSModuleProps> = ({
  data,
  isHindi,
  appConfig: appConfigProp,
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

  // Keep config live-synced with Feature Toggles
  const [liveConfig, setLiveConfig] = useState<AppConfiguration>(() => appConfigProp || loadAppConfig());
  useEffect(() => {
    if (appConfigProp) {
      setLiveConfig(appConfigProp);
    }
  }, [appConfigProp]);
  useEffect(() => {
    const syncConfig = () => setLiveConfig(appConfigProp || loadAppConfig());
    window.addEventListener('sna_config_updated', syncConfig);
    window.addEventListener('storage', syncConfig);
    return () => {
      window.removeEventListener('sna_config_updated', syncConfig);
      window.removeEventListener('storage', syncConfig);
    };
  }, [appConfigProp]);

  const showRestaurantTab = Boolean(liveConfig.enableRestaurantKotPos);
  const showHotelTab = Boolean(liveConfig.enableHotelRoomBooking);

  const [activeModuleTab, setActiveModuleTab] = useState<'TABLES' | 'HOTEL_ROOMS'>(() =>
    showRestaurantTab ? 'TABLES' : 'HOTEL_ROOMS'
  );

  useEffect(() => {
    if (activeModuleTab === 'TABLES' && !showRestaurantTab && showHotelTab) {
      setActiveModuleTab('HOTEL_ROOMS');
    } else if (activeModuleTab === 'HOTEL_ROOMS' && !showHotelTab && showRestaurantTab) {
      setActiveModuleTab('TABLES');
    }
  }, [activeModuleTab, showRestaurantTab, showHotelTab]);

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
  const hotelRoomsKey = `hv_hotel_rooms_${data.company.id || 'default'}`;

  const [tables, setTables] = useState<RestaurantTableState[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((row, idx) => normalizeTableState(row, idx));
        }
      }
    } catch {
      // ignore localStorage read errors
    }
    return DEFAULT_TABLES.map((t) => buildInitialTableState(t.id, t.label, t.zone, t.mode));
  });

  const [hotelRooms, setHotelRooms] = useState<HotelRoomState[]>(() => {
    try {
      const raw = localStorage.getItem(hotelRoomsKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore localStorage read errors
    }
    return DEFAULT_HOTEL_ROOMS;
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
      localStorage.setItem(hotelRoomsKey, JSON.stringify(hotelRooms));
    } catch {
      // ignore quota error
    }
  }, [hotelRoomsKey, hotelRooms]);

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

  // Filters & UI states for Restaurant POS
  const [tableStatusFilter, setTableStatusFilter] = useState<'ALL' | RestaurantTableStatus>('ALL');
  const [menuSearch, setMenuSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [dietFilter, setDietFilter] = useState<'ALL' | FoodDietaryType>('ALL');
  const [thermalWidth, setThermalWidth] = useState<'80mm' | '58mm'>(() =>
    liveConfig.thermalPaperWidth === '58mm' ? '58mm' : '80mm'
  );
  const [banner, setBanner] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Restaurant Modals
  const [showQuickItem, setShowQuickItem] = useState(false);
  const [showQuickParty, setShowQuickParty] = useState(false);
  const [activeKotModal, setActiveKotModal] = useState<KotSlipLog | null>(null);
  const [showKotHistoryModal, setShowKotHistoryModal] = useState(false);
  const [showBillPreviewModal, setShowBillPreviewModal] = useState(false);
  const [showPostToRoomModal, setShowPostToRoomModal] = useState(false);
  const [postRoomTargetId, setPostRoomTargetId] = useState<string>('');

  // Hotel Rooms Filter & Modals
  const [roomStatusFilter, setRoomStatusFilter] = useState<'ALL' | HotelRoomStatus>('ALL');
  const [roomSearch, setRoomSearch] = useState('');
  const [showAddRoomModal, setShowAddRoomModal] = useState(false);
  const [newRoomNumber, setNewRoomNumber] = useState('');
  const [newRoomType, setNewRoomType] = useState<HotelRoomType>('Deluxe');
  const [newRoomTariff, setNewRoomTariff] = useState<number>(2500);
  const [newRoomFloor, setNewRoomFloor] = useState('');

  // Guest Check-In Modal States
  const [checkInTargetRoom, setCheckInTargetRoom] = useState<HotelRoomState | null>(null);
  const [ciGuestName, setCiGuestName] = useState('');
  const [ciGuestPhone, setCiGuestPhone] = useState('');
  const [ciIdType, setCiIdType] = useState<HotelIdProofType>('Aadhaar');
  const [ciIdNumber, setCiIdNumber] = useState('');
  const [ciCheckInAt, setCiCheckInAt] = useState<string>(() => getLocalDateTimeInputValue());
  const [ciExpectedNights, setCiExpectedNights] = useState<number>(1);
  const [ciTariffPerNight, setCiTariffPerNight] = useState<number>(1800);
  const [ciAdvancePaid, setCiAdvancePaid] = useState<number>(0);
  const [ciAdvanceMode, setCiAdvanceMode] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [ciPartyId, setCiPartyId] = useState<string>('');
  const [ciGuestGstin, setCiGuestGstin] = useState<string>('');
  const [ciGuestAddress, setCiGuestAddress] = useState<string>('');
  const [ciNotes, setCiNotes] = useState<string>('');
  const [ciError, setCiError] = useState<string | null>(null);

  // Room Folio & Check-Out Modal States
  const [folioRoomId, setFolioRoomId] = useState<string | null>(null);
  const [coCheckOutAt, setCoCheckOutAt] = useState<string>(() => getLocalDateTimeInputValue());
  const [coNights, setCoNights] = useState<number>(1);
  const [coTariffPerNight, setCoTariffPerNight] = useState<number>(0);
  const [coRoomGstRate, setCoRoomGstRate] = useState<number>(12);
  const [coDiscountAmount, setCoDiscountAmount] = useState<number>(0);
  const [coSettlementMode, setCoSettlementMode] = useState<PosPayMethod>('CASH');
  const [manualChargeDesc, setManualChargeDesc] = useState('');
  const [manualChargeAmt, setManualChargeAmt] = useState<string>('');
  const [manualChargeGst, setManualChargeGst] = useState<number>(5);

  // Consolidated A4 Hotel Folio Invoice Preview
  const [settledFolioInvoice, setSettledFolioInvoice] = useState<SalesInvoice | null>(null);

  const showNotice = useCallback((type: 'ok' | 'warn' | 'err', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4200);
  }, []);

  const updateActiveTable = useCallback(
    (updater: (prev: RestaurantTableState) => RestaurantTableState) => {
      setTables((prev) => prev.map((t) => (t.id === activeTable.id ? updater(t) : t)));
    },
    [activeTable.id]
  );

  const occupiedRooms = useMemo(
    () => hotelRooms.filter((r) => r.status === 'OCCUPIED' && r.currentStay),
    [hotelRooms]
  );

  const folioRoom = useMemo(
    () => (folioRoomId ? hotelRooms.find((r) => r.id === folioRoomId) || null : null),
    [folioRoomId, hotelRooms]
  );

  const handleAddTable = () => {
    const dineInCount = tables.filter((t) => t.zone === 'DINE_IN').length;
    const nextNum = dineInCount + 1;
    const nextLabel = `T-${String(nextNum).padStart(2, '0')}`;
    const newTbl = buildInitialTableState(`tbl_custom_${Date.now()}`, nextLabel, 'DINE_IN', 'DINE_IN');
    setTables((prev) => [...prev, newTbl]);
    setActiveTableId(newTbl.id);
  };

  const handleSwitchOrCreateOrderModeSlot = (mode: RestaurantOrderMode) => {
    if (activeTable.lines.length === 0) {
      updateActiveTable((t) => ({
        ...t,
        orderMode: mode,
        zone: mode === 'DINE_IN' ? 'DINE_IN' : 'PARCEL',
      }));
      return;
    }
    const freeSlot = tables.find((t) => t.lines.length === 0 && t.orderMode === mode);
    if (freeSlot) {
      setActiveTableId(freeSlot.id);
      return;
    }
    const prefix =
      mode === 'TAKEAWAY'
        ? 'Parcel'
        : mode === 'HOME_DELIVERY'
        ? 'Delivery'
        : mode === 'ROOM_SERVICE'
        ? 'Room-Svc'
        : 'T';
    const existingCount = tables.filter((t) => t.orderMode === mode).length;
    const newSlot = buildInitialTableState(
      `tbl_${mode.toLowerCase()}_${Date.now()}`,
      `${prefix}-${existingCount + 1}`,
      mode === 'DINE_IN' ? 'DINE_IN' : 'PARCEL',
      mode
    );
    setTables((prev) => [...prev, newSlot]);
    setActiveTableId(newSlot.id);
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
      if (dietFilter !== 'ALL' && it.foodType !== dietFilter) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        (it.code || '').toLowerCase().includes(q) ||
        (it.category || '').toLowerCase().includes(q)
      );
    });
  }, [data.items, menuSearch, selectedCategory, dietFilter]);

  // Add item (with optional portion) to active table
  const addItemToTable = (item: ItemMaster, explicitPortion?: MenuPortionOption) => {
    const chosenPortion = explicitPortion || item.defaultPortion;
    const rate = getPortionRate(item, chosenPortion);
    const baseTax = Number(item.taxRate ?? item.gstRate ?? 5);
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

    updateActiveTable((tbl) => {
      const existing = tbl.lines.find(
        (l) => l.itemId === item.id && (l.portionLabel || '') === (chosenPortion || '')
      );
      const nextLines = existing
        ? tbl.lines.map((l) =>
            l.lineId === existing.lineId ? { ...l, qty: l.qty + 1 } : l
          )
        : [
            ...tbl.lines,
            {
              lineId: `rline_${item.id}_${chosenPortion || 'std'}_${Date.now()}`,
              itemId: item.id,
              itemName: item.name,
              portionLabel: chosenPortion,
              foodType: item.foodType,
              hsnSacCode: item.hsnSacCode || '996331',
              unit: item.unit || 'PLATE',
              rate,
              taxRate: Number.isFinite(baseTax) ? baseTax : 5,
              qty: 1,
              kotSentQty: 0,
              kitchenNote: '',
            },
          ];
      return {
        ...tbl,
        tableStatus: tbl.tableStatus === 'BILL_PRINTED' ? 'BILL_PRINTED' : 'OCCUPIED',
        startedAt: tbl.startedAt || nowTime,
        lines: nextLines,
      };
    });
  };

  const changeLinePortion = (lineId: string, portion: MenuPortionOption) => {
    updateActiveTable((tbl) => ({
      ...tbl,
      lines: tbl.lines.map((l) => {
        if (l.lineId !== lineId) return l;
        const item = (data.items || []).find((it) => it.id === l.itemId);
        const nextRate = item ? getPortionRate(item, portion) : l.rate;
        return {
          ...l,
          portionLabel: portion,
          rate: nextRate,
        };
      }),
    }));
  };

  const adjustLineQty = (lineId: string, delta: number) => {
    updateActiveTable((tbl) => {
      const nextLines = tbl.lines
        .map((l) => (l.lineId === lineId ? { ...l, qty: Math.max(0, l.qty + delta) } : l))
        .filter((l) => l.qty > 0 || l.kotSentQty > 0);
      const hasQty = nextLines.some((l) => l.qty > 0);
      return {
        ...tbl,
        tableStatus: hasQty ? (tbl.tableStatus === 'BILL_PRINTED' ? 'BILL_PRINTED' : 'OCCUPIED') : 'AVAILABLE',
        startedAt: hasQty ? tbl.startedAt : null,
        lines: nextLines,
      };
    });
  };

  const removeLine = (lineId: string) => {
    updateActiveTable((tbl) => {
      const nextLines = tbl.lines.filter((l) => l.lineId !== lineId);
      const hasQty = nextLines.some((l) => l.qty > 0);
      return {
        ...tbl,
        tableStatus: hasQty ? (tbl.tableStatus === 'BILL_PRINTED' ? 'BILL_PRINTED' : 'OCCUPIED') : 'AVAILABLE',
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
  }, [
    activeTable.discountPercent,
    activeTable.lines,
    activeTable.taxPreset,
    data.company.gstin,
    data.company.state,
    data.company.stateCode,
    forceZeroTax,
    selectedParty,
  ]);

  const pendingKotItems = useMemo(
    () =>
      activeTable.lines
        .map((l) => ({ line: l, delta: l.qty - l.kotSentQty }))
        .filter((x) => x.delta !== 0),
    [activeTable.lines]
  );

  // One-Click Print or Preview KOT (no prices)
  const handleGenerateKot = (autoPrintNow = true) => {
    const activeLines = activeTable.lines.filter((l) => l.qty > 0 || l.kotSentQty > 0);
    if (activeLines.length === 0) {
      showNotice('warn', isHindi ? 'टेबल में पहले आइटम जोड़ें।' : 'Add dishes before printing KOT.');
      return null;
    }

    const itemsToPrint =
      pendingKotItems.length > 0
        ? pendingKotItems.map(({ line, delta }) => ({
            itemName: line.itemName,
            portionLabel: line.portionLabel,
            qty: delta,
            kitchenNote: line.kitchenNote || undefined,
          }))
        : activeTable.lines
            .filter((l) => l.qty > 0)
            .map((line) => ({
              itemName: line.itemName,
              portionLabel: line.portionLabel,
              qty: line.qty,
              kitchenNote: line.kitchenNote || undefined,
            }));

    const kotNumber = `KOT-${String(kotSeq).padStart(4, '0')}`;
    const slip: KotSlipLog = {
      kotNumber,
      createdAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      tableLabel: activeTable.label,
      orderMode: activeTable.orderMode,
      roomNumber: activeTable.roomNumber || undefined,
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
        ? `${kotNumber} (${activeTable.label}) किचन के लिए प्रिंट तैयार!`
        : `${kotNumber} issued for ${activeTable.label}!`
    );

    if (autoPrintNow) {
      window.setTimeout(() => {
        printDomElement('hv-kot-80mm-ticket', {
          paperSize: thermalWidth === '58mm' ? 'Thermal-58mm' : 'Thermal-3inch',
          title: `${kotNumber} - ${activeTable.label}`,
        });
      }, 150);
    }

    return kotNumber;
  };

  const nextInvoiceNumber = useMemo(
    () => generateNextNumber('POS', data.invoices || []),
    [data.invoices]
  );

  // Open Bill Preview & mark table as BILL_PRINTED
  const handleOpenThermalBill = () => {
    if (billSummary.totalQty === 0) return;
    updateActiveTable((tbl) => ({
      ...tbl,
      tableStatus: 'BILL_PRINTED',
    }));
    setShowBillPreviewModal(true);
  };

  // Post active restaurant/room-service order directly onto an Occupied Hotel Room Folio
  const handlePostOrderToHotelRoom = (targetRoomId: string) => {
    const targetRoom = hotelRooms.find((r) => r.id === targetRoomId && r.status === 'OCCUPIED' && r.currentStay);
    if (!targetRoom || !targetRoom.currentStay) {
      showNotice('err', isHindi ? 'कृपया कोई ऑक्यूपाइड होटल रूम चुनें।' : 'Please select an occupied hotel room.');
      return;
    }

    const activeLines = activeTable.lines.filter((l) => l.qty > 0);
    if (activeLines.length === 0) {
      showNotice('warn', isHindi ? 'ऑर्डर में पहले आइटम जोड़ें।' : 'Add dishes before charging to room.');
      return;
    }

    let kotNumber = activeTable.kotLogs[0]?.kotNumber;
    if (pendingKotItems.length > 0 || !kotNumber) {
      kotNumber = `KOT-${String(kotSeq).padStart(4, '0')}`;
      setKotSeq((n) => n + 1);
    }

    const discPct = Math.max(0, Math.min(100, Number(activeTable.discountPercent) || 0));
    const effectivePreset = billSummary.effectivePreset;

    const chargeItems: HotelRoomCharge['items'] = activeLines.map((line) => {
      const gross = line.qty * line.rate;
      const disc = (gross * discPct) / 100;
      const taxable = gross - disc;
      const effTaxRate =
        effectivePreset === 'NON_GST'
          ? 0
          : effectivePreset === 'RESTAURANT_5'
          ? 5
          : line.taxRate;
      const taxAmt = Math.round(((taxable * effTaxRate) / 100) * 100) / 100;
      return {
        itemId: line.itemId,
        itemName: line.itemName,
        portionLabel: line.portionLabel,
        foodType: line.foodType,
        hsnSacCode: line.hsnSacCode || '996331',
        unit: line.unit || 'PLATE',
        qty: line.qty,
        rate: Math.round((line.rate * (1 - discPct / 100)) * 100) / 100,
        taxRate: effTaxRate,
        taxAmount: taxAmt,
        totalAmount: Math.round((taxable + taxAmt) * 100) / 100,
      };
    });

    const newCharge: HotelRoomCharge = {
      id: `rmchg_${Date.now()}`,
      kotNumber,
      createdAt: getLocalDateTimeInputValue(),
      description: `${getOrderModeLabel(activeTable.orderMode, false)} (${activeTable.label})`,
      items: chargeItems,
      subtotal: Math.round((billSummary.subtotal - billSummary.totalDiscount) * 100) / 100,
      totalTax: billSummary.totalTax,
      grandTotal: billSummary.grandTotal,
    };

    setHotelRooms((prev) =>
      prev.map((r) => {
        if (r.id !== targetRoom.id || !r.currentStay) return r;
        return {
          ...r,
          currentStay: {
            ...r.currentStay,
            foodCharges: [...r.currentStay.foodCharges, newCharge],
          },
        };
      })
    );

    // Reset active slot cleanly
    setTables((prev) =>
      prev.map((t) =>
        t.id === activeTable.id
          ? buildInitialTableState(t.id, t.label, t.zone, t.orderMode)
          : t
      )
    );
    setShowPostToRoomModal(false);

    showNotice(
      'ok',
      isHindi
        ? `${kotNumber} • ${formatCurrency(billSummary.grandTotal, currency)} रूम ${targetRoom.roomNumber} के फोलियो में जोड़ा गया!`
        : `Posted ${kotNumber} (${formatCurrency(billSummary.grandTotal, currency)}) to Room ${targetRoom.roomNumber} Folio!`
    );
  };

  // Settle Table Bill & Save Accounting Invoice
  const handleCompleteTableBill = (printThermalAfterSave: boolean) => {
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
        portionLabel: line.portionLabel,
        foodType: line.foodType,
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
    const modeLabel = getOrderModeLabel(activeTable.orderMode, false);
    const fallbackGuestName =
      activeTable.orderMode === 'ROOM_SERVICE' && activeTable.roomNumber
        ? `Room ${activeTable.roomNumber} Guest`
        : `${modeLabel} (${activeTable.label}) Guest`;
    const partyName =
      selectedParty?.name ||
      activeTable.guestName.trim() ||
      fallbackGuestName;
    const partyState = selectedParty?.state || data.company.state || '';
    const resolvedPaymentAccountId =
      payMethod === 'CASH'
        ? cashLedgers[0]?.id || 'acc_cash'
        : payMethod === 'UPI' || payMethod === 'CARD'
        ? bankLedgers[0]?.id || 'acc_bank'
        : undefined;

    const counterLabel =
      activeTable.orderMode === 'ROOM_SERVICE' && activeTable.roomNumber
        ? `Room ${activeTable.roomNumber} · Room Service`
        : activeTable.orderMode === 'DINE_IN'
        ? `Table ${activeTable.label}`
        : `${modeLabel} · ${activeTable.label}`;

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
      partyAddress:
        activeTable.orderMode === 'HOME_DELIVERY' && activeTable.deliveryAddress
          ? `${activeTable.deliveryAddress}${activeTable.deliveryPhone ? ` (Ph: ${activeTable.deliveryPhone})` : ''}`
          : selectedParty?.address || counterLabel,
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
      notes: `Restaurant POS • ${counterLabel}${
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
      posCounterName: counterLabel,
      tenderedAmount: paid,
      changeAmount: 0,
      paymentBreakdown: {
        cash: payMethod === 'CASH' ? paid : 0,
        upi: payMethod === 'UPI' ? paid : 0,
        card: payMethod === 'CARD' ? paid : 0,
        credit: payMethod === 'CREDIT' ? billSummary.grandTotal : 0,
      },
    };

    if (printThermalAfterSave) {
      printDomElement('hv-restaurant-bill-80mm', {
        paperSize: thermalWidth === '58mm' ? 'Thermal-58mm' : 'Thermal-3inch',
        title: `Receipt ${nextInvoiceNumber} - ${activeTable.label}`,
      });
    }

    onCompleteSale(newInvoice, false);

    setTables((prev) =>
      prev.map((t) =>
        t.id === activeTable.id
          ? buildInitialTableState(t.id, t.label, t.zone, t.orderMode)
          : t
      )
    );
    setShowBillPreviewModal(false);

    showNotice(
      'ok',
      isHindi
        ? `बिल #${nextInvoiceNumber} (${formatCurrency(billSummary.grandTotal, currency)}) सेव हो गया!`
        : `Settled ${activeTable.label} • Bill #${nextInvoiceNumber} (${formatCurrency(billSummary.grandTotal, currency)}) saved!`
    );
  };

  // Running & Filtered Tables
  const runningTableCount = useMemo(
    () => tables.filter((t) => t.lines.some((l) => l.qty > 0)).length,
    [tables]
  );

  const filteredTables = useMemo(() => {
    if (tableStatusFilter === 'ALL') return tables;
    return tables.filter((t) => t.tableStatus === tableStatusFilter);
  }, [tables, tableStatusFilter]);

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

  // =========================================================================
  // HOTEL ROOM MANAGEMENT HANDLERS
  // =========================================================================
  const hotelRoomStats = useMemo(() => {
    let available = 0;
    let occupied = 0;
    let cleaning = 0;
    for (const r of hotelRooms) {
      if (r.status === 'OCCUPIED') occupied++;
      else if (r.status === 'CLEANING') cleaning++;
      else available++;
    }
    return { total: hotelRooms.length, available, occupied, cleaning };
  }, [hotelRooms]);

  const filteredHotelRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return hotelRooms.filter((r) => {
      if (roomStatusFilter !== 'ALL' && r.status !== roomStatusFilter) return false;
      if (!q) return true;
      return (
        r.roomNumber.toLowerCase().includes(q) ||
        r.roomType.toLowerCase().includes(q) ||
        (r.currentStay?.guestName || '').toLowerCase().includes(q) ||
        (r.currentStay?.guestPhone || '').toLowerCase().includes(q)
      );
    });
  }, [hotelRooms, roomSearch, roomStatusFilter]);

  const handleAddHotelRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const num = newRoomNumber.trim();
    if (!num) return;
    if (hotelRooms.some((r) => r.roomNumber.toLowerCase() === num.toLowerCase())) {
      showNotice('warn', isHindi ? `रूम ${num} पहले से मौजूद है।` : `Room ${num} already exists.`);
      return;
    }
    const created: HotelRoomState = {
      id: `rm_${Date.now()}`,
      roomNumber: num,
      roomType: newRoomType,
      tariffPerNight: Math.max(0, Number(newRoomTariff) || 0),
      floor: newRoomFloor.trim() || undefined,
      status: 'AVAILABLE',
      currentStay: null,
    };
    setHotelRooms((prev) => [...prev, created]);
    setNewRoomNumber('');
    setNewRoomFloor('');
    setShowAddRoomModal(false);
    showNotice('ok', isHindi ? `रूम ${num} जोड़ा गया!` : `Room ${num} added!`);
  };

  const openGuestCheckInModal = (room: HotelRoomState) => {
    setCheckInTargetRoom(room);
    setCiGuestName('');
    setCiGuestPhone('');
    setCiIdType('Aadhaar');
    setCiIdNumber('');
    setCiCheckInAt(getLocalDateTimeInputValue());
    setCiExpectedNights(1);
    setCiTariffPerNight(room.tariffPerNight);
    setCiAdvancePaid(0);
    setCiAdvanceMode('CASH');
    setCiPartyId('');
    setCiGuestGstin('');
    setCiGuestAddress('');
    setCiNotes('');
    setCiError(null);
  };

  const handleConfirmCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkInTargetRoom) return;
    if (!ciGuestName.trim() || !ciGuestPhone.trim() || !ciIdNumber.trim()) {
      setCiError(
        isHindi
          ? 'कृपया अतिथि का नाम, मोबाइल नंबर और आईडी प्रूफ नंबर दर्ज करें।'
          : 'Please enter Guest Name, Phone Number, and ID Proof Number.'
      );
      return;
    }
    const party = customerParties.find((p) => p.id === ciPartyId);
    const stay: HotelGuestStay = {
      stayId: `stay_${Date.now()}`,
      guestName: ciGuestName.trim(),
      guestPhone: ciGuestPhone.trim(),
      partyId: party?.id,
      guestGstin: ciGuestGstin.trim().toUpperCase() || party?.gstin || '',
      guestAddress: ciGuestAddress.trim() || party?.address || '',
      idProofType: ciIdType,
      idProofNumber: ciIdNumber.trim().toUpperCase(),
      checkInAt: ciCheckInAt || getLocalDateTimeInputValue(),
      expectedNights: Math.max(1, Math.floor(Number(ciExpectedNights) || 1)),
      advancePaid: Math.max(0, Number(ciAdvancePaid) || 0),
      advancePaymentMode: ciAdvanceMode,
      notes: ciNotes.trim() || undefined,
      foodCharges: [],
    };
    setHotelRooms((prev) =>
      prev.map((r) =>
        r.id === checkInTargetRoom.id
          ? {
              ...r,
              tariffPerNight: Math.max(0, Number(ciTariffPerNight) || r.tariffPerNight),
              status: 'OCCUPIED',
              currentStay: stay,
            }
          : r
      )
    );
    showNotice(
      'ok',
      isHindi
        ? `रूम ${checkInTargetRoom.roomNumber} में ${stay.guestName} का चेक-इन पूरा हुआ!`
        : `Checked in ${stay.guestName} into Room ${checkInTargetRoom.roomNumber}!`
    );
    setCheckInTargetRoom(null);
  };

  const openRoomFolioModal = (room: HotelRoomState) => {
    if (!room.currentStay) return;
    const nowDt = getLocalDateTimeInputValue();
    const nights = Math.max(
      room.currentStay.expectedNights || 1,
      calculateStayNights(room.currentStay.checkInAt, nowDt)
    );
    setFolioRoomId(room.id);
    setCoCheckOutAt(nowDt);
    setCoNights(nights);
    setCoTariffPerNight(room.tariffPerNight);
    setCoRoomGstRate(forceZeroTax ? 0 : room.tariffPerNight > 7500 ? 18 : 12);
    setCoDiscountAmount(0);
    setCoSettlementMode('CASH');
    setManualChargeDesc('');
    setManualChargeAmt('');
    setManualChargeGst(forceZeroTax ? 0 : 5);
  };

  const handleAddManualRoomCharge = () => {
    if (!folioRoom || !folioRoom.currentStay) return;
    const desc = manualChargeDesc.trim();
    const amt = Number(manualChargeAmt);
    if (!desc || !Number.isFinite(amt) || amt <= 0) return;

    const taxRate = forceZeroTax ? 0 : manualChargeGst;
    const taxAmt = Math.round(((amt * taxRate) / 100) * 100) / 100;
    const charge: HotelRoomCharge = {
      id: `rmchg_man_${Date.now()}`,
      createdAt: getLocalDateTimeInputValue(),
      description: desc,
      items: [
        {
          itemId: `svc_room_misc_${Date.now()}`,
          itemName: desc,
          hsnSacCode: '996331',
          unit: 'NOS',
          qty: 1,
          rate: amt,
          taxRate,
          taxAmount: taxAmt,
          totalAmount: Math.round((amt + taxAmt) * 100) / 100,
        },
      ],
      subtotal: amt,
      totalTax: taxAmt,
      grandTotal: Math.round((amt + taxAmt) * 100) / 100,
    };

    setHotelRooms((prev) =>
      prev.map((r) =>
        r.id === folioRoom.id && r.currentStay
          ? {
              ...r,
              currentStay: {
                ...r.currentStay,
                foodCharges: [...r.currentStay.foodCharges, charge],
              },
            }
          : r
      )
    );
    setManualChargeDesc('');
    setManualChargeAmt('');
  };

  const handleRemoveRoomCharge = (chargeId: string) => {
    if (!folioRoom) return;
    setHotelRooms((prev) =>
      prev.map((r) =>
        r.id === folioRoom.id && r.currentStay
          ? {
              ...r,
              currentStay: {
                ...r.currentStay,
                foodCharges: r.currentStay.foodCharges.filter((c) => c.id !== chargeId),
              },
            }
          : r
      )
    );
  };

  const folioCalculation = useMemo(() => {
    if (!folioRoom || !folioRoom.currentStay) return null;
    const stay = folioRoom.currentStay;
    const party = stay.partyId ? customerParties.find((p) => p.id === stay.partyId) : undefined;
    const isInterState =
      stay.guestGstin || party?.gstin || party?.state
        ? resolveIsInterStateSupply({
            companyGstin: data.company.gstin,
            companyState: data.company.state,
            companyStateCode: data.company.stateCode,
            partyGstin: stay.guestGstin || party?.gstin,
            partyState: party?.state,
            partyStateCode: party?.stateCode,
          })
        : false;

    const effRoomGst = forceZeroTax ? 0 : coRoomGstRate;
    const roomBase = Math.round(Math.max(1, coNights) * Math.max(0, coTariffPerNight) * 100) / 100;
    const roomTax = Math.round(((roomBase * effRoomGst) / 100) * 100) / 100;
    const roomTotal = Math.round((roomBase + roomTax) * 100) / 100;

    const foodSubtotal = Math.round(stay.foodCharges.reduce((s, c) => s + c.subtotal, 0) * 100) / 100;
    const foodTax = Math.round(stay.foodCharges.reduce((s, c) => s + c.totalTax, 0) * 100) / 100;
    const foodTotal = Math.round((foodSubtotal + foodTax) * 100) / 100;

    const subtotal = Math.round((roomBase + foodSubtotal) * 100) / 100;
    const discount = Math.max(0, Math.min(subtotal, Number(coDiscountAmount) || 0));
    const totalTax = Math.round((roomTax + foodTax) * 100) / 100;
    const cgstAmount = forceZeroTax || isInterState ? 0 : Math.round((totalTax / 2) * 100) / 100;
    const sgstAmount = forceZeroTax || isInterState ? 0 : Math.round((totalTax / 2) * 100) / 100;
    const igstAmount = forceZeroTax || !isInterState ? 0 : totalTax;
    const exactTotal = subtotal - discount + cgstAmount + sgstAmount + igstAmount;
    const grandTotal = Math.round(exactTotal);
    const roundOff = Math.round((grandTotal - exactTotal) * 100) / 100;
    const netPayable = Math.round((grandTotal - stay.advancePaid) * 100) / 100;

    return {
      isInterState,
      effRoomGst,
      roomBase,
      roomTax,
      roomTotal,
      foodSubtotal,
      foodTax,
      foodTotal,
      subtotal,
      discount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalTax,
      roundOff,
      grandTotal,
      advancePaid: stay.advancePaid,
      netPayable,
    };
  }, [
    coDiscountAmount,
    coNights,
    coRoomGstRate,
    coTariffPerNight,
    customerParties,
    data.company.gstin,
    data.company.state,
    data.company.stateCode,
    folioRoom,
    forceZeroTax,
  ]);

  const handleCompleteCheckOut = () => {
    if (!perms.canCreateEditTransactions) {
      showNotice('err', isHindi ? 'बिल बनाने की अनुमति नहीं है।' : 'No billing permission.');
      return;
    }
    if (!folioRoom || !folioRoom.currentStay || !folioCalculation) return;
    const stay = folioRoom.currentStay;
    const party = stay.partyId ? customerParties.find((p) => p.id === stay.partyId) : undefined;
    const invoiceNumber = generateNextNumber('INV', data.invoices || []);

    const roomLineItem: InvoiceItem = {
      id: `folio_rm_${Date.now()}`,
      itemId: 'svc_hotel_room_stay',
      itemName: `Room Accommodation — Room ${folioRoom.roomNumber} (${folioRoom.roomType})`,
      description: `Check-In: ${stay.checkInAt.replace('T', ' ')} • Check-Out: ${coCheckOutAt.replace('T', ' ')}`,
      hsnSacCode: '996311',
      quantity: Math.max(1, coNights),
      unit: 'NIGHT',
      rate: Math.round(coTariffPerNight * 100) / 100,
      discountPercent: 0,
      taxRate: folioCalculation.effRoomGst,
      taxAmount: folioCalculation.roomTax,
      totalAmount: folioCalculation.roomTotal,
    };

    const foodInvoiceItems: InvoiceItem[] = stay.foodCharges.flatMap((chg) =>
      chg.items.map((it, idx) => ({
        id: `${chg.id}_${idx}`,
        itemId: it.itemId,
        itemName: it.itemName,
        portionLabel: it.portionLabel,
        foodType: it.foodType,
        description: chg.kotNumber ? `${chg.kotNumber} • Room Service` : chg.description,
        hsnSacCode: it.hsnSacCode || '996331',
        quantity: it.qty,
        unit: it.unit || 'PLATE',
        rate: it.rate,
        discountPercent: 0,
        taxRate: forceZeroTax ? 0 : it.taxRate,
        taxAmount: forceZeroTax ? 0 : it.taxAmount,
        totalAmount: forceZeroTax ? Math.round(it.qty * it.rate * 100) / 100 : it.totalAmount,
        godownId: defaultGodown?.id,
        godownName: defaultGodown?.name,
      }))
    );

    const folioMeta: HotelFolioMetadata = {
      roomNumber: folioRoom.roomNumber,
      roomType: folioRoom.roomType,
      guestName: stay.guestName,
      guestPhone: stay.guestPhone,
      idProofType: stay.idProofType,
      idProofNumber: stay.idProofNumber,
      checkInAt: stay.checkInAt,
      checkOutAt: coCheckOutAt,
      nights: Math.max(1, coNights),
      tariffPerNight: coTariffPerNight,
      advancePaid: stay.advancePaid,
      foodChargesTotal: folioCalculation.foodTotal,
      orderCount: stay.foodCharges.length,
    };

    const paidTotal =
      coSettlementMode === 'CREDIT'
        ? Math.min(folioCalculation.grandTotal, stay.advancePaid)
        : folioCalculation.grandTotal;
    const status =
      paidTotal >= folioCalculation.grandTotal
        ? 'PAID'
        : paidTotal > 0
        ? 'PARTIAL'
        : 'UNPAID';
    const resolvedPaymentAccountId =
      coSettlementMode === 'CASH'
        ? cashLedgers[0]?.id || 'acc_cash'
        : coSettlementMode === 'UPI' || coSettlementMode === 'CARD'
        ? bankLedgers[0]?.id || 'acc_bank'
        : undefined;

    const folioInvoice: SalesInvoice = {
      id: `inv_htl_${Date.now()}`,
      invoiceNumber,
      date: coCheckOutAt.split('T')[0] || todayIso,
      dueDate: coCheckOutAt.split('T')[0] || todayIso,
      invoiceType: forceZeroTax ? 'RETAIL_BILL' : 'TAX_INVOICE',
      partyId: party?.id || 'pty_walkin_cash',
      partyName: party?.name || stay.guestName,
      partyGstin: stay.guestGstin || party?.gstin || '',
      partyGstCategory:
        party?.gstCategory || (stay.guestGstin ? 'REGULAR' : 'UNREGISTERED'),
      partyAddress: stay.guestAddress || party?.address || `Guest Ph: ${stay.guestPhone}`,
      partyState: party?.state || data.company.state || '',
      placeOfSupply: party?.state || data.company.state || '',
      isInterState: forceZeroTax ? false : folioCalculation.isInterState,
      items: [roomLineItem, ...foodInvoiceItems],
      subtotal: folioCalculation.subtotal,
      totalDiscount: folioCalculation.discount,
      cgstAmount: folioCalculation.cgstAmount,
      sgstAmount: folioCalculation.sgstAmount,
      igstAmount: folioCalculation.igstAmount,
      cessAmount: 0,
      registrationTypeAtSupply: taxProfile.gstRegistrationType,
      totalTax: folioCalculation.totalTax,
      roundOff: folioCalculation.roundOff,
      grandTotal: folioCalculation.grandTotal,
      amountPaid: paidTotal,
      showAdvanceOnInvoice: stay.advancePaid > 0,
      advanceNote:
        stay.advancePaid > 0
          ? `Check-In Advance (${stay.advancePaymentMode || 'CASH'})`
          : undefined,
      status,
      paymentMode: coSettlementMode,
      paymentAccountId: resolvedPaymentAccountId,
      notes: `Hotel Room Folio • Room ${folioRoom.roomNumber} (${folioRoom.roomType}) • Guest: ${stay.guestName} • ${coNights} Night(s)`,
      posCounterName: `Room ${folioRoom.roomNumber}`,
      hotelFolio: folioMeta,
    };

    onCompleteSale(folioInvoice, false);

    // Move room to Cleaning / Housekeeping
    setHotelRooms((prev) =>
      prev.map((r) =>
        r.id === folioRoom.id
          ? {
              ...r,
              status: 'CLEANING',
              currentStay: null,
            }
          : r
      )
    );

    setFolioRoomId(null);
    setSettledFolioInvoice(folioInvoice);
    showNotice(
      'ok',
      isHindi
        ? `रूम ${folioRoom.roomNumber} चेक-आउट पूरा! फोलियो बिल #${invoiceNumber} तैयार है।`
        : `Room ${folioRoom.roomNumber} checked out! Consolidated Folio #${invoiceNumber} ready.`
    );
  };

  const handleMarkRoomReady = (roomId: string) => {
    setHotelRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, status: 'AVAILABLE', currentStay: null } : r))
    );
  };

  const handleOpenRoomServiceKot = (room: HotelRoomState) => {
    if (!showRestaurantTab) return;
    // Find existing or create room service order slot bound to this room
    const existingSlot = tables.find(
      (t) => t.orderMode === 'ROOM_SERVICE' && (t.roomId === room.id || t.lines.length === 0)
    );
    const slot =
      existingSlot ||
      buildInitialTableState(
        `tbl_room_${room.roomNumber}_${Date.now()}`,
        `Room-${room.roomNumber}`,
        'PARCEL',
        'ROOM_SERVICE'
      );
    setTables((prev) => {
      const exists = prev.some((t) => t.id === slot.id);
      const updated = {
        ...slot,
        orderMode: 'ROOM_SERVICE' as RestaurantOrderMode,
        roomId: room.id,
        roomNumber: room.roomNumber,
        guestName: room.currentStay?.guestName || '',
        selectedPartyId: room.currentStay?.partyId || '',
      };
      return exists ? prev.map((t) => (t.id === slot.id ? updated : t)) : [...prev, updated];
    });
    setActiveTableId(slot.id);
    setActiveModuleTab('TABLES');
  };

  if (!showRestaurantTab && !showHotelTab) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full hv-surface border border-[var(--border-primary)] rounded-2xl p-6 text-center space-y-3">
          <UtensilsCrossed className="w-10 h-10 mx-auto text-[var(--text-muted)]" />
          <h2 className="text-base font-black text-[var(--text-primary)]">
            {isHindi ? 'रेस्टोरेंट व होटल मॉड्यूल बंद हैं' : 'Restaurant & Hotel Modules Disabled'}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            {isHindi
              ? 'सेटिंग्स -> Features & Modules में जाकर "Restaurant & Cafe KOT POS" या "Hotel Room Booking & Check-In" चालू करें।'
              : 'Enable "Restaurant & Cafe KOT POS" or "Hotel Room Booking & Check-In" under Settings -> Features & Modules.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="md:flex-1 md:min-h-0 flex flex-col p-3 sm:p-4 gap-3 w-full max-w-[1600px] mx-auto md:overflow-hidden text-[var(--text-primary)]">
      {/* Top Bar with Controlled Tabs */}
      <div className="shrink-0 hv-surface border border-[var(--border-primary)] rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-600 text-white hv-keep-white shadow-sm">
            {activeModuleTab === 'HOTEL_ROOMS' ? (
              <BedDouble className="w-5 h-5" />
            ) : (
              <UtensilsCrossed className="w-5 h-5" />
            )}
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-black text-[var(--text-primary)] leading-tight">
              {isHindi ? 'रेस्टोरेंट POS एवं होटल प्रबंधन' : 'Restaurant POS & Hotel Front Desk'}
            </h1>
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)] tabular-nums">
              {showRestaurantTab && (
                <span>
                  {runningTableCount} / {tables.length} {isHindi ? 'टेबल सक्रिय' : 'Active Orders'}
                </span>
              )}
              {showHotelTab && (
                <span>
                  {hotelRoomStats.occupied} / {hotelRoomStats.total} {isHindi ? 'रूम ऑक्यूपाइड' : 'Rooms Occupied'}
                </span>
              )}
              {data.company.fssaiNo && (
                <span className="font-mono">FSSAI: {data.company.fssaiNo}</span>
              )}
            </div>
          </div>

          {/* Gated Internal Module Tabs */}
          {(showRestaurantTab || showHotelTab) && (
            <div className="flex items-center gap-1 hv-elevated border border-[var(--border-primary)] p-1 rounded-xl">
              {showRestaurantTab && (
                <button
                  type="button"
                  onClick={() => setActiveModuleTab('TABLES')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                    activeModuleTab === 'TABLES'
                      ? 'bg-emerald-600 text-white hv-keep-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <UtensilsCrossed className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'टेबल व KOT' : 'Tables & KOT'}</span>
                  <span className="font-mono text-[10px] opacity-85 tabular-nums">
                    ({runningTableCount})
                  </span>
                </button>
              )}
              {showHotelTab && (
                <button
                  type="button"
                  onClick={() => setActiveModuleTab('HOTEL_ROOMS')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition ${
                    activeModuleTab === 'HOTEL_ROOMS'
                      ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <BedDouble className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'होटल रूम' : 'Hotel Rooms'}</span>
                  <span className="font-mono text-[10px] opacity-85 tabular-nums">
                    ({hotelRoomStats.occupied}/{hotelRoomStats.total})
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Context-Aware Right Header Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {activeModuleTab === 'TABLES' && showRestaurantTab ? (
            <>
              <button
                type="button"
                onClick={handleAddTable}
                className="px-3 py-1.5 rounded-xl border border-[var(--border-primary)] hv-elevated hover:bg-[var(--hover-surface)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-indigo-500" />
                <span>{isHindi ? 'नया टेबल' : 'Add Table'}</span>
              </button>

              {onAddItem && (
                <button
                  type="button"
                  onClick={() => setShowQuickItem(true)}
                  className="px-3 py-1.5 rounded-xl hv-pill-indigo border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-90"
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'नई डिश / आइटम' : 'Add Dish / Item'}</span>
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowAddRoomModal(true)}
              className="px-3 py-1.5 rounded-xl hv-pill-indigo border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isHindi ? 'नया रूम जोड़ें' : 'Add Room'}</span>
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

      {/* =================================================================== */}
      {/* TAB 1: RESTAURANT & CAFE TABLES + KOT POS                           */}
      {/* =================================================================== */}
      {activeModuleTab === 'TABLES' && showRestaurantTab && (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-y-auto lg:overflow-hidden">
          {/* LEFT COLUMN (3 cols): Table Floor Cards + Status Filters */}
          <div className="lg:col-span-3 hv-surface border border-[var(--border-primary)] rounded-2xl p-3 flex flex-col min-h-[260px] lg:min-h-0 lg:overflow-hidden">
            <div className="flex items-center justify-between mb-2 shrink-0">
              <span className="text-xs font-black uppercase tracking-wider text-[var(--text-secondary)]">
                {isHindi ? 'टेबल व ऑर्डर स्लॉट' : 'Tables & Orders'}
              </span>
              <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
                {filteredTables.length} / {tables.length}
              </span>
            </div>

            {/* Table Status Filter Bar */}
            <div className="grid grid-cols-4 gap-1 mb-2.5 shrink-0">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'AVAILABLE', label: 'Free' },
                  { id: 'OCCUPIED', label: 'Active' },
                  { id: 'BILL_PRINTED', label: 'Billed' },
                ] as const
              ).map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => setTableStatusFilter(flt.id)}
                  className={`py-1 rounded-lg text-[10px] font-bold border whitespace-nowrap cursor-pointer transition ${
                    tableStatusFilter === flt.id
                      ? 'bg-indigo-600 text-white border-indigo-500 hv-keep-white'
                      : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)]'
                  }`}
                >
                  {flt.label}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2 content-start">
              {filteredTables.map((tbl) => {
                const isSelected = tbl.id === activeTable.id;
                const activeQty = tbl.lines.reduce((s, l) => s + l.qty, 0);
                const hasPendingKot = tbl.lines.some((l) => l.qty !== l.kotSentQty);
                const runningAmt = activeQty > 0 ? computeTableTotal(tbl) : 0;
                const status = tbl.tableStatus;

                return (
                  <button
                    key={tbl.id}
                    type="button"
                    onClick={() => setActiveTableId(tbl.id)}
                    className={`text-left p-2.5 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between min-h-[82px] ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/12 shadow-sm'
                        : status === 'BILL_PRINTED'
                        ? 'border-cyan-500/60 bg-cyan-500/10 hover:border-cyan-500'
                        : status === 'OCCUPIED'
                        ? 'border-amber-500/60 bg-amber-500/10 hover:border-amber-500'
                        : 'border-[var(--border-primary)] bg-[var(--bg-elevated)] hover:border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black text-[var(--text-primary)] truncate">
                        {tbl.label}
                      </span>
                      <span className="text-[9px] font-bold text-[var(--text-muted)] shrink-0">
                        {tbl.orderMode === 'TAKEAWAY'
                          ? 'Parcel'
                          : tbl.orderMode === 'HOME_DELIVERY'
                          ? 'Deliv'
                          : tbl.orderMode === 'ROOM_SERVICE'
                          ? 'Room'
                          : 'Dine'}
                      </span>
                    </div>

                    {status !== 'AVAILABLE' && activeQty > 0 ? (
                      <div className="mt-1.5 space-y-0.5">
                        <div className="text-xs font-black font-mono tabular-nums text-emerald-500">
                          {formatCurrency(runningAmt, currency)}
                        </div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-[var(--text-muted)] flex items-center gap-1">
                            {status === 'BILL_PRINTED' ? (
                              <>
                                <Receipt className="w-2.5 h-2.5 text-cyan-500" />
                                <span className="text-cyan-500 font-bold">Bill Printed</span>
                              </>
                            ) : hasPendingKot ? (
                              <>
                                <ChefHat className="w-2.5 h-2.5 text-amber-500" />
                                <span className="text-amber-500 font-bold">Pending KOT</span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-2.5 h-2.5 text-emerald-500" />
                                <span>{tbl.startedAt || 'Occupied'}</span>
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[10px] text-[var(--text-muted)] mt-2 flex items-center gap-1">
                        <CheckCircle2 className="w-2.5 h-2.5 text-emerald-500" />
                        <span>Available</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* CENTER COLUMN (4 cols): Menu Picker with Veg/Non-Veg & Portions */}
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

              {/* Dietary Filter + Categories */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 shrink-0">
                  {(
                    [
                      { id: 'ALL', label: 'All' },
                      { id: 'VEG', label: 'Veg' },
                      { id: 'NON_VEG', label: 'Non-Veg' },
                      { id: 'EGG', label: 'Egg' },
                    ] as const
                  ).map((df) => (
                    <button
                      key={df.id}
                      type="button"
                      onClick={() => setDietFilter(df.id)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border whitespace-nowrap cursor-pointer transition ${
                        dietFilter === df.id
                          ? 'bg-emerald-600 text-white border-emerald-500 hv-keep-white'
                          : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {df.label}
                    </button>
                  ))}
                </div>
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
                const defaultRate = getPortionRate(item, item.defaultPortion);
                const configuredPortions = PORTION_OPTIONS.filter((p) => {
                  const key = p.toLowerCase() as keyof NonNullable<ItemMaster['portionPrices']>;
                  return Number(item.portionPrices?.[key]) > 0;
                });

                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-elevated)] hover:border-indigo-500 transition flex flex-col justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => addItemToTable(item)}
                      className="text-left cursor-pointer w-full"
                    >
                      <div className="flex items-start gap-1.5">
                        <DietaryBadge foodType={item.foodType} />
                        <span className="text-xs font-extrabold text-[var(--text-primary)] line-clamp-2 leading-tight">
                          {item.name}
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                        {item.category || 'Kitchen'}
                        {item.defaultPortion ? ` · ${item.defaultPortion}` : ''}
                      </div>
                    </button>

                    {configuredPortions.length > 0 ? (
                      <div className="flex flex-wrap gap-1 pt-1 border-t border-[var(--border-subtle)]">
                        {configuredPortions.map((p) => {
                          const pr = getPortionRate(item, p);
                          return (
                            <button
                              key={p}
                              type="button"
                              onClick={() => addItemToTable(item, p)}
                              className="px-1.5 py-0.5 rounded bg-indigo-500/12 hover:bg-indigo-600 hover:text-white border border-indigo-500/30 text-[10px] font-bold font-mono tabular-nums cursor-pointer transition"
                            >
                              {p} {currencySymbol}
                              {pr.toFixed(0)}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addItemToTable(item)}
                        className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)] w-full cursor-pointer"
                      >
                        <span className="text-xs font-black font-mono tabular-nums text-emerald-500">
                          {currencySymbol}
                          {defaultRate.toFixed(0)}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400">
                          + Add
                        </span>
                      </button>
                    )}
                  </div>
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

          {/* RIGHT COLUMN (5 cols): Active Order, Order Mode, One-Click KOT & Receipt */}
          <div className="lg:col-span-5 hv-surface border border-[var(--border-primary)] rounded-2xl p-3.5 flex flex-col min-h-[440px] lg:min-h-0 lg:overflow-hidden">
            {/* Active Order Header + Order Mode Tabs */}
            <div className="shrink-0 space-y-2 pb-2.5 border-b border-[var(--border-primary)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white hv-keep-white text-xs font-black">
                    {activeTable.label}
                  </span>
                  <span className="text-[11px] font-bold text-[var(--text-secondary)]">
                    {activeTable.tableStatus === 'BILL_PRINTED'
                      ? 'Bill Printed'
                      : activeTable.tableStatus === 'OCCUPIED'
                      ? 'Occupied'
                      : 'Available'}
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
                    onClick={handleOpenThermalBill}
                    disabled={billSummary.totalQty === 0}
                    className="px-2.5 py-1 rounded-lg border border-[var(--border-primary)] hv-elevated text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-[var(--hover-surface)] disabled:opacity-40"
                  >
                    <Printer className="w-3 h-3 text-cyan-500" />
                    <span>Print Bill</span>
                  </button>
                </div>
              </div>

              {/* 4 Order Mode Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 hv-elevated border border-[var(--border-primary)] p-1 rounded-xl">
                {(
                  [
                    { id: 'DINE_IN', label: 'Dine-In', icon: UtensilsCrossed },
                    { id: 'TAKEAWAY', label: 'Takeaway', icon: ShoppingBag },
                    { id: 'HOME_DELIVERY', label: 'Delivery', icon: Truck },
                    { id: 'ROOM_SERVICE', label: 'Room Svc', icon: BedDouble },
                  ] as const
                ).map((modeOpt) => {
                  const Icon = modeOpt.icon;
                  const active = activeTable.orderMode === modeOpt.id;
                  return (
                    <button
                      key={modeOpt.id}
                      type="button"
                      onClick={() => handleSwitchOrCreateOrderModeSlot(modeOpt.id)}
                      className={`py-1.5 px-1.5 rounded-lg text-[10.5px] font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition ${
                        active
                          ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{modeOpt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Room Service Selector / Home Delivery Address / Guest Info */}
              {activeTable.orderMode === 'ROOM_SERVICE' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 rounded-xl hv-pill-indigo border">
                  {showHotelTab && occupiedRooms.length > 0 ? (
                    <select
                      value={activeTable.roomId || ''}
                      onChange={(e) => {
                        const rm = occupiedRooms.find((r) => r.id === e.target.value);
                        updateActiveTable((t) => ({
                          ...t,
                          roomId: rm?.id || '',
                          roomNumber: rm?.roomNumber || '',
                          guestName: rm?.currentStay?.guestName || t.guestName,
                          selectedPartyId: rm?.currentStay?.partyId || t.selectedPartyId,
                        }));
                      }}
                      className="hv-input border rounded-lg px-2 py-1.5 text-xs font-bold outline-none"
                    >
                      <option value="">
                        {isHindi ? '-- ऑक्यूपाइड रूम चुनें --' : '-- Select Occupied Room --'}
                      </option>
                      {occupiedRooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          Room {r.roomNumber} ({r.currentStay?.guestName})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={activeTable.roomNumber || ''}
                      onChange={(e) =>
                        updateActiveTable((t) => ({ ...t, roomNumber: e.target.value }))
                      }
                      placeholder={isHindi ? 'रूम नंबर (जैसे 204)' : 'Room No. (e.g. 204)'}
                      className="hv-input border rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold outline-none"
                    />
                  )}
                  <input
                    type="text"
                    value={activeTable.guestName}
                    onChange={(e) =>
                      updateActiveTable((t) => ({ ...t, guestName: e.target.value }))
                    }
                    placeholder={isHindi ? 'अतिथि नाम' : 'Guest Name'}
                    className="hv-input border rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none"
                  />
                </div>
              )}

              {activeTable.orderMode === 'HOME_DELIVERY' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2 rounded-xl hv-pill-amber border">
                  <input
                    type="tel"
                    value={activeTable.deliveryPhone || ''}
                    onChange={(e) =>
                      updateActiveTable((t) => ({ ...t, deliveryPhone: e.target.value }))
                    }
                    placeholder={isHindi ? 'डिलीवरी फोन नंबर *' : 'Delivery Phone *'}
                    className="hv-input border rounded-lg px-2.5 py-1.5 text-xs font-mono font-semibold outline-none"
                  />
                  <input
                    type="text"
                    value={activeTable.deliveryAddress || ''}
                    onChange={(e) =>
                      updateActiveTable((t) => ({ ...t, deliveryAddress: e.target.value }))
                    }
                    placeholder={isHindi ? 'डिलीवरी पता...' : 'Delivery Address...'}
                    className="hv-input border rounded-lg px-2.5 py-1.5 text-xs font-semibold outline-none"
                  />
                </div>
              )}

              {activeTable.orderMode !== 'ROOM_SERVICE' && (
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
              )}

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

            {/* Order Items List with Quick Portion Switcher */}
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
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <DietaryBadge foodType={line.foodType} />
                          <span className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                            {line.itemName}
                          </span>
                          {line.portionLabel && (
                            <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded hv-pill-emerald border shrink-0">
                              {line.portionLabel}
                            </span>
                          )}
                          {pendingDelta > 0 && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400 border border-amber-500/35 shrink-0">
                              +{pendingDelta} KOT
                            </span>
                          )}
                          {pendingDelta === 0 && line.kotSentQty > 0 && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 shrink-0">
                              KOT Sent
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] font-mono tabular-nums mt-0.5">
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
                        <span className="w-6 text-center text-xs font-black font-mono tabular-nums">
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

                    {/* Quick Portion Selector + Kitchen Note */}
                    <div className="flex flex-wrap items-center gap-1">
                      {PORTION_OPTIONS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => changeLinePortion(line.lineId, p)}
                          className={`text-[9.5px] px-1.5 py-0.5 rounded border font-bold cursor-pointer transition ${
                            line.portionLabel === p
                              ? 'bg-emerald-600 text-white border-emerald-500 hv-keep-white'
                              : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                      <input
                        type="text"
                        value={line.kitchenNote}
                        onChange={(e) => updateLineNote(line.lineId, e.target.value)}
                        placeholder={isHindi ? 'किचन नोट...' : 'Kitchen note...'}
                        className="flex-1 min-w-[100px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg px-2 py-0.5 text-[10px] outline-none"
                      />
                    </div>
                  </div>
                );
              })}

              {activeTable.lines.length === 0 && (
                <div className="text-center py-10 text-xs text-[var(--text-muted)]">
                  <UtensilsCrossed className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p>
                    {isHindi
                      ? `ऑर्डर ${activeTable.label} खाली है — बाईं ओर से डिश चुनें।`
                      : `${activeTable.label} is open — tap dishes from the menu to start order.`}
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Tax Preset, Totals & KOT / Room Posting / Receipt Settlement */}
            <div className="shrink-0 pt-2.5 border-t border-[var(--border-primary)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'RESTAURANT_5', label: '5% Rest. GST' },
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

              <div className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] space-y-1 text-xs">
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>Subtotal ({billSummary.totalQty} items)</span>
                  <span className="font-mono tabular-nums">{formatCurrency(billSummary.subtotal, currency)}</span>
                </div>
                {billSummary.totalDiscount > 0 && (
                  <div className="flex justify-between text-amber-500">
                    <span>Discount ({activeTable.discountPercent}%)</span>
                    <span className="font-mono tabular-nums">-{formatCurrency(billSummary.totalDiscount, currency)}</span>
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
                    <span className="font-mono tabular-nums">{formatCurrency(billSummary.totalTax, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-1 border-t border-[var(--border-subtle)] text-sm font-black">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums text-emerald-500 text-base">
                    {formatCurrency(billSummary.grandTotal, currency)}
                  </span>
                </div>
              </div>

              {/* Payment Mode */}
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'CASH', label: 'Cash', icon: Banknote },
                    { id: 'UPI', label: 'UPI', icon: Smartphone },
                    { id: 'CARD', label: 'Card', icon: CreditCard },
                    { id: 'CREDIT', label: 'Credit', icon: Receipt },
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

              {/* Primary Action Row */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <button
                  type="button"
                  disabled={activeTable.lines.length === 0}
                  onClick={() => handleGenerateKot(true)}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow transition"
                >
                  <ChefHat className="w-4 h-4 shrink-0" />
                  <span>
                    {pendingKotItems.length > 0
                      ? `Print KOT (${pendingKotItems.length})`
                      : 'Print KOT'}
                  </span>
                </button>

                {showHotelTab && occupiedRooms.length > 0 && (
                  <button
                    type="button"
                    disabled={billSummary.totalQty === 0}
                    onClick={() => {
                      if (activeTable.roomId && occupiedRooms.some((r) => r.id === activeTable.roomId)) {
                        handlePostOrderToHotelRoom(activeTable.roomId);
                      } else {
                        setPostRoomTargetId(occupiedRooms[0]?.id || '');
                        setShowPostToRoomModal(true);
                      }
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white hv-keep-white font-black text-xs flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow transition"
                  >
                    <BedDouble className="w-4 h-4 shrink-0" />
                    <span>
                      {activeTable.roomNumber
                        ? `Charge Room ${activeTable.roomNumber}`
                        : 'Charge to Room'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={billSummary.totalQty === 0}
                  onClick={handleOpenThermalBill}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white hv-keep-white font-black text-xs flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shadow transition"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>Settle & Bill</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: HOTEL ROOM MANAGEMENT, CHECK-IN & CHECK-OUT FOLIO            */}
      {/* =================================================================== */}
      {activeModuleTab === 'HOTEL_ROOMS' && showHotelTab && (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
          {/* Room Stats & Filter Strip */}
          <div className="shrink-0 hv-surface border border-[var(--border-primary)] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: `All Rooms (${hotelRoomStats.total})` },
                  { id: 'AVAILABLE', label: `Available (${hotelRoomStats.available})` },
                  { id: 'OCCUPIED', label: `Occupied (${hotelRoomStats.occupied})` },
                  { id: 'CLEANING', label: `Cleaning (${hotelRoomStats.cleaning})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoomStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap cursor-pointer transition tabular-nums ${
                    roomStatusFilter === tab.id
                      ? 'bg-indigo-600 text-white border-indigo-500 hv-keep-white'
                      : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder={isHindi ? 'रूम नंबर या अतिथि खोजें...' : 'Search room no., type, guest...'}
                className="w-full hv-input border rounded-xl pl-9 pr-3 py-1.5 text-xs font-semibold outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Room Cards Grid */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 content-start">
            {filteredHotelRooms.map((room) => {
              const stay = room.currentStay;
              const foodTotal = stay ? stay.foodCharges.reduce((s, c) => s + c.grandTotal, 0) : 0;
              const nightsSoFar = stay ? Math.max(stay.expectedNights, calculateStayNights(stay.checkInAt, getLocalDateTimeInputValue())) : 0;
              const estRoomTotal = stay ? nightsSoFar * room.tariffPerNight + foodTotal : 0;

              return (
                <div
                  key={room.id}
                  className={`hv-surface rounded-2xl border-2 p-4 flex flex-col justify-between gap-3 transition ${
                    room.status === 'OCCUPIED'
                      ? 'border-indigo-500/70'
                      : room.status === 'CLEANING'
                      ? 'border-amber-500/70'
                      : 'border-[var(--border-primary)]'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-black font-mono tabular-nums text-[var(--text-primary)]">
                            Room {room.roomNumber}
                          </span>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                            {room.roomType}
                          </span>
                        </div>
                        <div className="text-xs font-mono font-bold text-emerald-500 tabular-nums mt-0.5">
                          {formatCurrency(room.tariffPerNight, currency)} / night
                          {room.floor ? ` · ${room.floor}` : ''}
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-bold shrink-0 ${
                          room.status === 'OCCUPIED'
                            ? 'hv-pill-indigo'
                            : room.status === 'CLEANING'
                            ? 'hv-pill-amber'
                            : 'hv-pill-emerald'
                        }`}
                      >
                        {room.status === 'OCCUPIED' ? (
                          <>
                            <BedDouble className="w-3 h-3" />
                            <span>Occupied</span>
                          </>
                        ) : room.status === 'CLEANING' ? (
                          <>
                            <Sparkles className="w-3 h-3" />
                            <span>Cleaning</span>
                          </>
                        ) : (
                          <>
                            <KeyRound className="w-3 h-3" />
                            <span>Available</span>
                          </>
                        )}
                      </span>
                    </div>

                    {room.status === 'OCCUPIED' && stay ? (
                      <div className="p-2.5 rounded-xl hv-elevated border border-[var(--border-primary)] space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-[var(--text-primary)] truncate">
                            {stay.guestName}
                          </span>
                          <span className="font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
                            {nightsSoFar}N
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 font-mono">
                          <Phone className="w-3 h-3 shrink-0" />
                          <span>{stay.guestPhone}</span>
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)] font-mono">
                          In: {stay.checkInAt.replace('T', ' ')}
                        </div>
                        <div className="pt-1.5 mt-1 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px]">
                          <span className="text-[var(--text-muted)]">
                            Food/KOT: <strong className="font-mono text-[var(--text-primary)]">{formatCurrency(foodTotal, currency)}</strong>
                          </span>
                          <span className="font-mono font-black text-emerald-500 tabular-nums">
                            Est: {formatCurrency(estRoomTotal, currency)}
                          </span>
                        </div>
                      </div>
                    ) : room.status === 'CLEANING' ? (
                      <div className="p-2.5 rounded-xl hv-elevated border border-[var(--border-primary)] text-[11px] text-[var(--text-muted)]">
                        {isHindi
                          ? 'हाउसकीपिंग / सफाई जारी है। तैयार होने पर Available करें।'
                          : 'Housekeeping in progress. Mark ready once cleaned.'}
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-xl hv-elevated border border-[var(--border-primary)] text-[11px] text-[var(--text-muted)]">
                        {isHindi
                          ? 'चेक-इन के लिए तैयार (Clean & Vacant)'
                          : 'Clean & ready for immediate guest check-in.'}
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="flex items-center gap-2 pt-1">
                    {room.status === 'AVAILABLE' && (
                      <button
                        type="button"
                        onClick={() => openGuestCheckInModal(room)}
                        className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shadow-sm"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'गेस्ट चेक-इन' : 'Guest Check-In'}</span>
                      </button>
                    )}

                    {room.status === 'OCCUPIED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openRoomFolioModal(room)}
                          className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shadow-sm"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'फोलियो व चेक-आउट' : 'Folio / Check-Out'}</span>
                        </button>
                        {showRestaurantTab && (
                          <button
                            type="button"
                            onClick={() => handleOpenRoomServiceKot(room)}
                            className="p-2 rounded-xl hv-pill-amber border hover:opacity-90 cursor-pointer shrink-0"
                            title={isHindi ? 'रूम सर्विस KOT ऑर्डर जोड़ें' : 'Order Room Service / Food KOT'}
                          >
                            <UtensilsCrossed className="w-4 h-4" />
                          </button>
                        )}
                      </>
                    )}

                    {room.status === 'CLEANING' && (
                      <button
                        type="button"
                        onClick={() => handleMarkRoomReady(room.id)}
                        className="flex-1 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shadow-sm"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'रूम तैयार करें' : 'Mark Ready'}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: ADD HOTEL ROOM                                               */}
      {/* =================================================================== */}
      {showAddRoomModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddHotelRoom}
            className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between">
              <span className="text-xs font-black flex items-center gap-1.5">
                <DoorOpen className="w-4 h-4 text-indigo-500" />
                <span>{isHindi ? 'नया होटल रूम जोड़ें' : 'Add Hotel Room'}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowAddRoomModal(false)}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'रूम नंबर *' : 'Room Number *'}
                </label>
                <input
                  type="text"
                  value={newRoomNumber}
                  onChange={(e) => setNewRoomNumber(e.target.value)}
                  placeholder="e.g. 401"
                  className="w-full hv-input border rounded-xl px-3 py-2 font-mono font-bold outline-none"
                  required
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'रूम प्रकार' : 'Room Type'}
                  </label>
                  <select
                    value={newRoomType}
                    onChange={(e) => setNewRoomType(e.target.value as HotelRoomType)}
                    className="w-full hv-input border rounded-xl px-2.5 py-2 font-semibold outline-none"
                  >
                    {ROOM_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {rt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? `प्रति रात किराया (${currencySymbol})` : `Tariff / Night (${currencySymbol})`}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newRoomTariff}
                    onChange={(e) => setNewRoomTariff(Number(e.target.value) || 0)}
                    className="w-full hv-input border rounded-xl px-2.5 py-2 font-mono font-bold outline-none"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'फ्लोर / विंग (वैकल्पिक)' : 'Floor / Wing (Optional)'}
                </label>
                <input
                  type="text"
                  value={newRoomFloor}
                  onChange={(e) => setNewRoomFloor(e.target.value)}
                  placeholder="e.g. 4th Floor"
                  className="w-full hv-input border rounded-xl px-3 py-2 outline-none"
                />
              </div>
            </div>
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddRoomModal(false)}
                className="px-3.5 py-2 rounded-xl border border-[var(--border-primary)] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold cursor-pointer"
              >
                Save Room
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: GUEST CHECK-IN                                               */}
      {/* =================================================================== */}
      {checkInTargetRoom && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleConfirmCheckIn}
            className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
          >
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <LogIn className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-black">
                  Guest Check-In • Room {checkInTargetRoom.roomNumber} ({checkInTargetRoom.roomType})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCheckInTargetRoom(null)}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-xs flex-1">
              {ciError && (
                <div className="hv-pill-rose border rounded-xl px-3 py-2 font-bold">{ciError}</div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'अतिथि का पूरा नाम *' : 'Guest Full Name *'}
                  </label>
                  <input
                    type="text"
                    value={ciGuestName}
                    onChange={(e) => setCiGuestName(e.target.value)}
                    placeholder="e.g. Rajesh Kumar Sharma"
                    className="w-full hv-input border rounded-xl px-3 py-2 font-semibold outline-none"
                    required
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'मोबाइल नंबर *' : 'Phone Number *'}
                  </label>
                  <input
                    type="tel"
                    value={ciGuestPhone}
                    onChange={(e) => setCiGuestPhone(e.target.value)}
                    placeholder="+91 9876543210"
                    className="w-full hv-input border rounded-xl px-3 py-2 font-mono font-semibold outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'आईडी प्रूफ प्रकार *' : 'ID Proof Type *'}
                  </label>
                  <select
                    value={ciIdType}
                    onChange={(e) => setCiIdType(e.target.value as HotelIdProofType)}
                    className="w-full hv-input border rounded-xl px-3 py-2 font-semibold outline-none"
                  >
                    {ID_PROOF_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'आईडी प्रूफ नंबर *' : 'ID Proof Number *'}
                  </label>
                  <input
                    type="text"
                    value={ciIdNumber}
                    onChange={(e) => setCiIdNumber(e.target.value.toUpperCase())}
                    placeholder="e.g. 5421 8890 1234"
                    className="w-full hv-input border rounded-xl px-3 py-2 font-mono uppercase outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'चेक-इन समय' : 'Check-In Date & Time'}
                  </label>
                  <input
                    type="datetime-local"
                    value={ciCheckInAt}
                    onChange={(e) => setCiCheckInAt(e.target.value)}
                    className="w-full hv-input border rounded-xl px-2.5 py-2 font-mono text-[11px] outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'अपेक्षित रातें' : 'Expected Nights'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={ciExpectedNights}
                    onChange={(e) => setCiExpectedNights(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full hv-input border rounded-xl px-3 py-2 font-mono font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? `किराया/रात (${currencySymbol})` : `Tariff / Night (${currencySymbol})`}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={ciTariffPerNight}
                    onChange={(e) => setCiTariffPerNight(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full hv-input border rounded-xl px-3 py-2 font-mono font-bold outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? `अग्रिम भुगतान (${currencySymbol})` : `Advance Paid (${currencySymbol})`}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={ciAdvancePaid}
                    onChange={(e) => setCiAdvancePaid(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full hv-input border rounded-xl px-3 py-2 font-mono font-bold text-emerald-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'अग्रिम माध्यम' : 'Advance Mode'}
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {(['CASH', 'UPI', 'CARD'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCiAdvanceMode(m)}
                        className={`py-2 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                          ciAdvanceMode === m
                            ? 'bg-indigo-600 text-white border-indigo-500 hv-keep-white'
                            : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {customerParties.length > 0 && (
                <div>
                  <label className="block font-bold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'कॉर्पोरेट / B2B पार्टी (वैकल्पिक)' : 'Corporate / B2B Customer Party (Optional)'}
                  </label>
                  <SearchablePartySelect
                    parties={customerParties}
                    selectedPartyId={ciPartyId}
                    onSelectParty={(pid) => {
                      setCiPartyId(pid);
                      const p = customerParties.find((x) => x.id === pid);
                      if (p?.gstin) setCiGuestGstin(p.gstin);
                      if (p?.address) setCiGuestAddress(p.address);
                    }}
                    placeholder={isHindi ? 'व्यक्तिगत / वॉक-इन अतिथि' : 'Individual / Walk-in Guest'}
                    isHindi={isHindi}
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={ciGuestGstin}
                  onChange={(e) => setCiGuestGstin(e.target.value.toUpperCase())}
                  placeholder="Guest / Company GSTIN (Optional)"
                  className="hv-input border rounded-xl px-3 py-2 font-mono uppercase outline-none"
                />
                <input
                  type="text"
                  value={ciGuestAddress}
                  onChange={(e) => setCiGuestAddress(e.target.value)}
                  placeholder="City / Address (Optional)"
                  className="hv-input border rounded-xl px-3 py-2 outline-none"
                />
              </div>
            </div>

            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCheckInTargetRoom(null)}
                className="px-4 py-2 rounded-xl border border-[var(--border-primary)] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isHindi ? 'चेक-इन कन्फर्म करें' : 'Confirm Check-In'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: ROOM FOLIO & CONSOLIDATED CHECK-OUT INVOICE                  */}
      {/* =================================================================== */}
      {folioRoom && folioRoom.currentStay && folioCalculation && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-500" />
                <span className="text-xs font-black">
                  Hotel Folio &amp; Check-Out • Room {folioRoom.roomNumber} ({folioRoom.roomType})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFolioRoomId(null)}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs flex-1">
              {/* Guest & ID Strip */}
              <div className="p-3 rounded-xl hv-elevated border border-[var(--border-primary)] grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[var(--text-muted)] block">
                    Guest Name
                  </span>
                  <span className="font-extrabold text-[var(--text-primary)]">
                    {folioRoom.currentStay.guestName}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[var(--text-muted)] block">
                    Phone
                  </span>
                  <span className="font-mono font-semibold">{folioRoom.currentStay.guestPhone}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[var(--text-muted)] block">
                    ID Proof
                  </span>
                  <span className="font-mono font-semibold">
                    {folioRoom.currentStay.idProofType}: {folioRoom.currentStay.idProofNumber}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[var(--text-muted)] block">
                    Check-In
                  </span>
                  <span className="font-mono text-[11px]">
                    {folioRoom.currentStay.checkInAt.replace('T', ' ')}
                  </span>
                </div>
              </div>

              {/* Room Stay Tariff Controls */}
              <div className="p-3 rounded-xl border border-[var(--border-primary)] space-y-2.5">
                <div className="font-bold text-[var(--text-primary)] flex items-center justify-between">
                  <span>Room Accommodation Charges</span>
                  <span className="font-mono font-black text-emerald-500 tabular-nums">
                    {formatCurrency(folioCalculation.roomTotal, currency)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] mb-1">
                      Check-Out Date/Time
                    </label>
                    <input
                      type="datetime-local"
                      value={coCheckOutAt}
                      onChange={(e) => {
                        setCoCheckOutAt(e.target.value);
                        if (folioRoom.currentStay) {
                          setCoNights(calculateStayNights(folioRoom.currentStay.checkInAt, e.target.value));
                        }
                      }}
                      className="w-full hv-input border rounded-lg px-2 py-1.5 font-mono text-[10.5px] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] mb-1">
                      Billable Nights
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={coNights}
                      onChange={(e) => setCoNights(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full hv-input border rounded-lg px-2.5 py-1.5 font-mono font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] mb-1">
                      Tariff / Night ({currencySymbol})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={coTariffPerNight}
                      onChange={(e) => setCoTariffPerNight(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full hv-input border rounded-lg px-2.5 py-1.5 font-mono font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] mb-1">
                      Room GST %
                    </label>
                    <select
                      value={coRoomGstRate}
                      disabled={forceZeroTax}
                      onChange={(e) => setCoRoomGstRate(Number(e.target.value))}
                      className="w-full hv-input border rounded-lg px-2 py-1.5 font-bold outline-none"
                    >
                      <option value={0}>0% Exempt</option>
                      <option value={5}>5% GST</option>
                      <option value={12}>12% GST</option>
                      <option value={18}>18% GST</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Consolidated Room Food / KOT Charges */}
              <div className="p-3 rounded-xl border border-[var(--border-primary)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--text-primary)]">
                    Room Service, Food &amp; Mini-Bar Charges ({folioRoom.currentStay.foodCharges.length})
                  </span>
                  <span className="font-mono font-black text-indigo-500 tabular-nums">
                    {formatCurrency(folioCalculation.foodTotal, currency)}
                  </span>
                </div>

                {folioRoom.currentStay.foodCharges.length > 0 ? (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {folioRoom.currentStay.foodCharges.map((chg) => (
                      <div
                        key={chg.id}
                        className="p-2 rounded-lg hv-elevated border border-[var(--border-subtle)] flex items-start justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-[var(--text-primary)]">
                            {chg.kotNumber ? `${chg.kotNumber} · ` : ''}
                            {chg.description}
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)]">
                            {chg.items
                              .map(
                                (it) =>
                                  `${it.itemName}${it.portionLabel ? ` (${it.portionLabel})` : ''} × ${it.qty}`
                              )
                              .join(', ')}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold tabular-nums">
                            {formatCurrency(chg.grandTotal, currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveRoomCharge(chg.id)}
                            className="text-rose-500 hover:bg-rose-500/10 p-1 rounded cursor-pointer"
                            title="Remove charge"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    No food/KOT charges posted to this room yet.
                  </p>
                )}

                {/* Add Misc / Mini-bar Charge directly */}
                <div className="grid grid-cols-12 gap-2 pt-1.5 border-t border-[var(--border-subtle)]">
                  <input
                    type="text"
                    value={manualChargeDesc}
                    onChange={(e) => setManualChargeDesc(e.target.value)}
                    placeholder="Add Room Charge (e.g. Laundry, Tea, Water Bottle)"
                    className="col-span-6 hv-input border rounded-lg px-2.5 py-1.5 text-[11px] outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    value={manualChargeAmt}
                    onChange={(e) => setManualChargeAmt(e.target.value)}
                    placeholder={`Amt (${currencySymbol})`}
                    className="col-span-2 hv-input border rounded-lg px-2 py-1.5 font-mono text-[11px] outline-none"
                  />
                  <select
                    value={manualChargeGst}
                    disabled={forceZeroTax}
                    onChange={(e) => setManualChargeGst(Number(e.target.value))}
                    className="col-span-2 hv-input border rounded-lg px-1.5 py-1.5 text-[11px] font-bold outline-none"
                  >
                    <option value={0}>0%</option>
                    <option value={5}>5%</option>
                    <option value={12}>12%</option>
                    <option value={18}>18%</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleAddManualRoomCharge}
                    className="col-span-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[11px] cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
              </div>

              {/* Financial Folio Summary & Settlement Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl hv-elevated border border-[var(--border-primary)] space-y-2">
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] mb-1">
                      Discount ({currencySymbol})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={coDiscountAmount}
                      onChange={(e) => setCoDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full hv-input border rounded-lg px-2.5 py-1.5 font-mono font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] mb-1">
                      Final Balance Payment Mode
                    </label>
                    <div className="grid grid-cols-4 gap-1">
                      {(['CASH', 'UPI', 'CARD', 'CREDIT'] as const).map((pm) => (
                        <button
                          key={pm}
                          type="button"
                          onClick={() => setCoSettlementMode(pm)}
                          className={`py-1.5 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                            coSettlementMode === pm
                              ? 'bg-emerald-600 text-white border-emerald-500 hv-keep-white'
                              : 'hv-surface border-[var(--border-primary)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {pm}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xl hv-elevated border border-[var(--border-primary)] space-y-1">
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>Room Rent ({coNights}N) + Food Subtotal</span>
                    <span className="font-mono tabular-nums">{formatCurrency(folioCalculation.subtotal, currency)}</span>
                  </div>
                  {folioCalculation.discount > 0 && (
                    <div className="flex justify-between text-amber-500">
                      <span>Less: Discount</span>
                      <span className="font-mono tabular-nums">-{formatCurrency(folioCalculation.discount, currency)}</span>
                    </div>
                  )}
                  {folioCalculation.totalTax > 0 && (
                    <div className="flex justify-between text-[var(--text-muted)]">
                      <span>{folioCalculation.isInterState ? 'IGST' : 'CGST + SGST'}</span>
                      <span className="font-mono tabular-nums">{formatCurrency(folioCalculation.totalTax, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-extrabold text-[var(--text-primary)] pt-1 border-t border-[var(--border-subtle)]">
                    <span>Grand Total</span>
                    <span className="font-mono tabular-nums">{formatCurrency(folioCalculation.grandTotal, currency)}</span>
                  </div>
                  {folioCalculation.advancePaid > 0 && (
                    <div className="flex justify-between text-emerald-500 font-bold">
                      <span>Less: Advance Paid</span>
                      <span className="font-mono tabular-nums">-{formatCurrency(folioCalculation.advancePaid, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center pt-1 border-t border-[var(--border-subtle)] text-sm font-black">
                    <span>{folioCalculation.netPayable < 0 ? 'Refundable' : 'Net Balance Due'}</span>
                    <span className="font-mono tabular-nums text-emerald-500">
                      {formatCurrency(Math.abs(folioCalculation.netPayable), currency)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex flex-wrap justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setFolioRoomId(null)}
                className="px-4 py-2 rounded-xl border border-[var(--border-primary)] text-xs font-bold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleCompleteCheckOut}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow"
              >
                <Printer className="w-4 h-4" />
                <span>Complete Check-Out &amp; Generate Hotel Folio Invoice</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: CONSOLIDATED A4 HOTEL FOLIO INVOICE PRINT                    */}
      {/* =================================================================== */}
      {settledFolioInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl my-auto">
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-black">
                  Hotel Tax Folio Invoice • {settledFolioInvoice.invoiceNumber}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    printDomElement('printable-invoice', {
                      paperSize: 'A4',
                      title: `Hotel Folio ${settledFolioInvoice.invoiceNumber}`,
                    })
                  }
                  className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print A4 Hotel Folio</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSettledFolioInvoice(null)}
                  className="p-1.5 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-y-auto bg-slate-200 dark:bg-slate-900/70">
              <InvoicePrintTemplate
                invoice={settledFolioInvoice}
                company={data.company}
                printConfig={{
                  ...liveConfig,
                  defaultPaperSize: 'A4',
                  showHsnTaxBreakdown: true,
                }}
                showAdvanceDetails={Boolean(settledFolioInvoice.showAdvanceOnInvoice)}
                qrMode="UPI"
                isHindi={isHindi}
              />
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: SELECT ROOM TO POST FOOD / KOT CHARGE                        */}
      {/* =================================================================== */}
      {showPostToRoomModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between">
              <span className="text-xs font-black flex items-center gap-1.5">
                <BedDouble className="w-4 h-4 text-indigo-500" />
                <span>Charge Food/KOT to Hotel Room</span>
              </span>
              <button
                type="button"
                onClick={() => setShowPostToRoomModal(false)}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-[var(--text-muted)]">
                Select an occupied hotel room to consolidate{' '}
                <strong className="font-mono text-[var(--text-primary)]">
                  {formatCurrency(billSummary.grandTotal, currency)}
                </strong>{' '}
                with room rent upon Check-Out:
              </p>
              <select
                value={postRoomTargetId}
                onChange={(e) => setPostRoomTargetId(e.target.value)}
                className="w-full hv-input border rounded-xl px-3 py-2 font-bold outline-none"
              >
                {occupiedRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Room {r.roomNumber} ({r.roomType}) — {r.currentStay?.guestName}
                  </option>
                ))}
              </select>
            </div>
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPostToRoomModal(false)}
                className="px-3.5 py-2 rounded-xl border border-[var(--border-primary)] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!postRoomTargetId}
                onClick={() => handlePostOrderToHotelRoom(postRoomTargetId)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-black cursor-pointer"
              >
                Confirm Charge to Room
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: 80MM / 58MM KOT TICKET (STRICTLY NO PRICES)                  */}
      {/* =================================================================== */}
      {activeKotModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ChefHat className="w-4 h-4 text-amber-500" />
                <span className="text-xs font-black">Kitchen Order Ticket (KOT)</span>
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
                className={`${
                  thermalWidth === '58mm' ? 'w-[58mm] p-2.5 text-[10px]' : 'w-[80mm] p-3 text-[11px]'
                } bg-white text-slate-950 font-mono leading-snug border border-slate-300 shadow`}
              >
                <div className="text-center border-b border-dashed border-slate-500 pb-2 mb-2">
                  <div className="font-black text-xs uppercase">{data.company.name}</div>
                  <div className="font-black text-sm tracking-wider mt-0.5">*** KITCHEN ORDER (KOT) ***</div>
                </div>
                <div className="flex justify-between font-bold">
                  <span>KOT: {activeKotModal.kotNumber}</span>
                  <span>Time: {activeKotModal.createdAt}</span>
                </div>
                <div className="flex justify-between font-black mt-0.5">
                  <span>MODE: {getOrderModeLabel(activeKotModal.orderMode, false)}</span>
                  <span>
                    {activeKotModal.roomNumber
                      ? `ROOM: ${activeKotModal.roomNumber}`
                      : `REF: ${activeKotModal.tableLabel}`}
                  </span>
                </div>
                {activeKotModal.captainName && (
                  <div className="text-[10px] pb-1 border-b border-dashed border-slate-500">
                    Captain: {activeKotModal.captainName}
                  </div>
                )}
                <table className="w-full mt-2">
                  <thead>
                    <tr className="border-b border-slate-400 text-left">
                      <th className="py-1">DISH / PORTION</th>
                      <th className="py-1 text-right">QTY</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeKotModal.items.map((it, idx) => (
                      <tr key={idx} className="border-b border-dotted border-slate-300">
                        <td className="py-1 pr-2">
                          <div className="font-bold">
                            {it.itemName}
                            {it.portionLabel ? ` (${it.portionLabel})` : ''}
                          </div>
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

            <div className="p-3 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(['80mm', '58mm'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setThermalWidth(w)}
                    className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                      thermalWidth === w
                        ? 'bg-indigo-600 text-white border-indigo-500 hv-keep-white'
                        : 'hv-surface border-[var(--border-primary)]'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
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
                      paperSize: thermalWidth === '58mm' ? 'Thermal-58mm' : 'Thermal-3inch',
                      title: `${activeKotModal.kotNumber} - ${activeKotModal.tableLabel}`,
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print {thermalWidth} KOT</span>
                </button>
              </div>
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
                    <span>
                      {log.kotNumber} · {getOrderModeLabel(log.orderMode, false)}
                    </span>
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
                      <span>
                        {it.itemName}
                        {it.portionLabel ? ` (${it.portionLabel})` : ''}
                      </span>
                      <span className="font-mono font-bold">× {it.qty}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: 80MM / 58MM THERMAL RECEIPT & FINAL SETTLEMENT               */}
      {/* =================================================================== */}
      {showBillPreviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-md shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-4 py-3 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-black">
                  {thermalWidth} Thermal Tax Bill • {activeTable.label}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {(['80mm', '58mm'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setThermalWidth(w)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                      thermalWidth === w
                        ? 'bg-indigo-600 text-white border-indigo-500 hv-keep-white'
                        : 'hv-surface border-[var(--border-primary)]'
                    }`}
                  >
                    {w}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowBillPreviewModal(false)}
                  className="p-1 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex justify-center bg-slate-200 dark:bg-slate-900/70">
              <div
                id="hv-restaurant-bill-80mm"
                className={`${
                  thermalWidth === '58mm' ? 'w-[58mm] p-2.5 text-[10px]' : 'w-[80mm] p-3.5 text-[11px]'
                } bg-white text-slate-950 font-mono leading-snug border border-slate-300 shadow tabular-nums`}
              >
                <div className="text-center border-b border-dashed border-slate-500 pb-2 mb-2">
                  <div className="font-black text-sm uppercase">{data.company.name}</div>
                  {formatCompanyFullAddress(data.company) && (
                    <div className="text-[10px] mt-0.5">{formatCompanyFullAddress(data.company)}</div>
                  )}
                  {formatCompanyContactLine(data.company, ' · ', { compact: true }) && (
                    <div className="text-[10px]">
                      {formatCompanyContactLine(data.company, ' · ', { compact: true })}
                    </div>
                  )}
                  {data.company.gstin && (
                    <div className="text-[10px] font-bold">GSTIN: {data.company.gstin}</div>
                  )}
                  {data.company.fssaiNo && (
                    <div className="text-[10px] font-bold">FSSAI Lic: {data.company.fssaiNo}</div>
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
                    <span>
                      {activeTable.orderMode === 'ROOM_SERVICE' && activeTable.roomNumber
                        ? `Room: ${activeTable.roomNumber}`
                        : `Ref: ${activeTable.label}`}
                    </span>
                    <span>{getOrderModeLabel(activeTable.orderMode, false)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Pay Mode: {activeTable.paymentMethod}</span>
                    {activeTable.captainName && <span>Cap: {activeTable.captainName}</span>}
                  </div>
                  {(selectedParty?.name || activeTable.guestName) && (
                    <div>Guest: {selectedParty?.name || activeTable.guestName}</div>
                  )}
                  {activeTable.orderMode === 'HOME_DELIVERY' &&
                    (activeTable.deliveryPhone || activeTable.deliveryAddress) && (
                      <div>
                        Delivery: {[activeTable.deliveryPhone, activeTable.deliveryAddress].filter(Boolean).join(' · ')}
                      </div>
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
                          <td className="py-1 pr-1 font-semibold">
                            {l.itemName}
                            {l.portionLabel ? ` (${l.portionLabel})` : ''}
                          </td>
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
                  <div className="font-bold">Thank You! Visit Again</div>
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
                <span>Print {thermalWidth} &amp; Settle</span>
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
