import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  ScanBarcode,
  Search,
  Warehouse,
  UserPlus,
  PackagePlus,
  Plus,
  Minus,
  Trash2,
  PauseCircle,
  PlayCircle,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Camera,
  X,
  Banknote,
  Smartphone,
  CreditCard,
  Split,
  Clock,
  RotateCcw,
  ShoppingCart,
  Keyboard,
  ShieldAlert,
  RefreshCw,
  SwitchCamera,
  ExternalLink,
  ImagePlus,
  Check,
  ShieldCheck,
  Receipt,
  Repeat,
  Tag,
} from 'lucide-react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { QRCodeSVG } from 'qrcode.react';
import {
  AppData,
  InvoiceItem,
  ItemBatch,
  ItemMaster,
  PartyMaster,
  SalesInvoice,
  UserRole,
  SerialImeiEntry,
  SerialNumberRecord,
} from '../../types';
import { formatCurrency } from '../../utils/storage';
import { generateNextNumber, getCashLedgers, getBankLedgers } from '../../utils/accounting';
import { getRolePermissions, normalizeUserRole, RolePermissions } from '../../utils/rbac';
import { safeCreateBarcodeDetector } from '../../utils/safeBrowserApis';
import {
  ensureGodowns,
  findItemOrBatchByScan,
  getExpiryStatus,
  getItemStockInGodown,
  getSortedItemBatchesFefo,
  resolvePosGodownId,
  resolveUniqueItemBarcode,
} from '../../utils/inventoryBatches';
import {
  getAvailableSerialsForItem,
  findSerialRecordByCode,
  extractSerialTokens,
  computeWarrantyExpiryDate,
  normalizeSerialToken,
} from '../../utils/serialImei';
import { sortVariantSizes } from '../../utils/garmentVariants';
import { QuickAddPartyModal } from '../Common/QuickAddPartyModal';
import { QuickAddStockItemModal } from '../Common/QuickAddStockItemModal';
import { SearchablePartySelect } from '../Common/SearchablePartySelect';
import { loadAppConfig, saveAppConfig, AppConfiguration } from '../../utils/appConfig';
import { resolveCompanyTaxProfile, getCurrencySymbol } from '../../utils/companyProfile';
import { resolveIsInterStateSupply } from '../../utils/gstAuditEngine';
import {
  PriceTier,
  buildUpiPaymentUri,
  evaluateCartNegativeStock,
  evaluatePartyCreditAndOverdue,
  getItemPriceForTier,
  resolveNegativeStockPolicy,
} from '../../utils/erpSmartHelpers';

interface PosCartLine {
  id: string;
  itemId: string;
  itemName: string;
  itemCode?: string;
  hsnSacCode: string;
  unit: string;
  quantity: number;
  rate: number; // Tax-exclusive base rate per unit
  discountPercent: number;
  taxRate: number;
  taxInclusive?: boolean;
  cessPercent?: number;
  mrp?: number;
  barcode?: string;
  batchId?: string;
  batchNumber?: string;
  expiryDate?: string;
  mfgDate?: string;
  godownId: string;
  godownName: string;
  brand?: string;
  modelVariant?: string;
  warrantyMonths?: number;
  warrantyExpiryDate?: string;
  serialEntries?: SerialImeiEntry[];
  articleStyleNo?: string;
  variantSize?: string;
  variantColor?: string;
  fabricMaterial?: string;
}

interface ParkedPosBill {
  id: string;
  parkedAt: string;
  label: string;
  godownId: string;
  partyId: string;
  lines: PosCartLine[];
  notes: string;
}

type PosPaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'SPLIT' | 'CREDIT';

interface BarcodePOSModuleProps {
  data: AppData;
  isHindi: boolean;
  onCompleteSale: (invoice: SalesInvoice, autoPrint: boolean) => void;
  onAddParty?: (party: PartyMaster) => void;
  onAddItem?: (item: ItemMaster) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
}

export const BarcodePOSModule: React.FC<BarcodePOSModuleProps> = ({
  data,
  isHindi,
  onCompleteSale,
  onAddParty,
  onAddItem,
  activeUserRole,
  permissions,
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const currency = data.company.currency;
  const currencySymbol = getCurrencySymbol(currency);
  const taxProfile = resolveCompanyTaxProfile(data.company);
  const isCompositionCompany = taxProfile.gstRegistrationType === 'COMPOSITION';
  const [manualNonGst, setManualNonGst] = useState<boolean>(false);
  const forceZeroTax = isCompositionCompany || manualNonGst;
  const showCess = !forceZeroTax && taxProfile.cessEnabled;
  const [posAppConfig, setPosAppConfig] = useState<AppConfiguration>(() => loadAppConfig());
  const batchGodownActive = taxProfile.batchGodownEnabled || posAppConfig.maintainBatches;
  const serialImeiActive = posAppConfig.industryPreset === 'ELECTRONICS_MOBILE' || Boolean(posAppConfig.enableSerialImei);
  const variantsActive =
    posAppConfig.industryPreset === 'GARMENTS_FOOTWEAR' ||
    Boolean(posAppConfig.enableSizeColorVariants) ||
    (data.items || []).some((it) => Boolean(it.variantSize || it.variantColor || it.articleStyleNo));
  const negativeStockPolicy = resolveNegativeStockPolicy(data.company, posAppConfig);
  const accountsOnly = Boolean(posAppConfig.accountingWithoutInventory);
  const todayIso = new Date().toISOString().split('T')[0];

  // POS IMEI Picker Modal States
  const [posSerialLineId, setPosSerialLineId] = useState<string | null>(null);
  const [posSerialSearch, setPosSerialSearch] = useState('');
  const [posSerialError, setPosSerialError] = useState<string | null>(null);
  const [posSerialSelection, setPosSerialSelection] = useState<SerialImeiEntry[]>([]);

  const godowns = useMemo(() => ensureGodowns(data.godowns).filter((g) => g.isActive), [data.godowns]);
  const [selectedGodownId, setSelectedGodownId] = useState<string>(() => resolvePosGodownId(data.godowns));

  useEffect(() => {
    if (!godowns.some((g) => g.id === selectedGodownId) && godowns[0]) {
      setSelectedGodownId(godowns[0].id);
    }
  }, [godowns, selectedGodownId]);

  const activeGodown = useMemo(
    () => godowns.find((g) => g.id === selectedGodownId) || godowns[0],
    [godowns, selectedGodownId]
  );

  // Customer selection (empty string = Walk-in Cash Customer)
  const [selectedPartyId, setSelectedPartyId] = useState<string>('');
  const customerParties = useMemo(() => (data.parties || []).filter((p) => p.type !== 'VENDOR'), [data.parties]);
  const selectedParty = useMemo(
    () => customerParties.find((p) => p.id === selectedPartyId) || null,
    [customerParties, selectedPartyId]
  );

  // Barcode scan & catalog filter
  const scanInputRef = useRef<HTMLInputElement>(null);
  const [scanInput, setScanInput] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedPosSize, setSelectedPosSize] = useState<string>('ALL');
  const [selectedPosColor, setSelectedPosColor] = useState<string>('ALL');
  const [taxModeOverride, setTaxModeOverride] = useState<'AUTO' | 'INCLUSIVE' | 'EXCLUSIVE'>('AUTO');
  const [priceTier, setPriceTier] = useState<PriceTier>('RETAIL');

  // Cart & notes
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [lastScannedLineId, setLastScannedLineId] = useState<string | null>(null);
  const qtyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const rateInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [notes, setNotes] = useState('');
  const [confirmNegativeStockPos, setConfirmNegativeStockPos] = useState<boolean>(false);
  const [scanBanner, setScanBanner] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [lastCompletedInv, setLastCompletedInv] = useState<{ invoiceNumber: string; grandTotal: number } | null>(null);

  // Payment settlement state
  const cashLedgers = useMemo(() => getCashLedgers(data), [data]);
  const bankLedgers = useMemo(() => getBankLedgers(data), [data]);
  const [selectedCashAccountId, setSelectedCashAccountId] = useState<string>(
    () => cashLedgers[0]?.id || 'acc_cash'
  );
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>(
    () => bankLedgers.find(b => b.id === 'acc_hdfc' || b.id === 'acc_bank')?.id || bankLedgers[0]?.id || 'acc_bank'
  );

  useEffect(() => {
    if (cashLedgers.length > 0 && !cashLedgers.some(a => a.id === selectedCashAccountId)) {
      setSelectedCashAccountId(cashLedgers[0].id);
    }
    if (bankLedgers.length > 0 && !bankLedgers.some(a => a.id === selectedBankAccountId)) {
      setSelectedBankAccountId(bankLedgers.find(b => b.id === 'acc_hdfc' || b.id === 'acc_bank')?.id || bankLedgers[0].id);
    }
  }, [cashLedgers, bankLedgers, selectedCashAccountId, selectedBankAccountId]);

  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>('CASH');
  const [tenderedCash, setTenderedCash] = useState<number>(0);
  const [splitCash, setSplitCash] = useState<number>(0);
  const [splitUpi, setSplitUpi] = useState<number>(0);
  const [splitCard, setSplitCard] = useState<number>(0);

  // Modals / Popovers
  const [showQuickParty, setShowQuickParty] = useState(false);
  const [showQuickItem, setShowQuickItem] = useState(false);
  const [pendingScanBarcode, setPendingScanBarcode] = useState('');
  const [unmatchedCode, setUnmatchedCode] = useState('');
  const [autoPromptNewBarcode, setAutoPromptNewBarcode] = useState<boolean>(() => loadAppConfig().posAutoPromptNewBarcode);
  const [showParkedDrawer, setShowParkedDrawer] = useState(false);
  const [showRecentBills, setShowRecentBills] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const checkoutCashInputRef = useRef<HTMLInputElement>(null);
  const [selectedReceiptInv, setSelectedReceiptInv] = useState<SalesInvoice | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraErrorKind, setCameraErrorKind] = useState<'PERMISSION_DENIED' | 'NO_HARDWARE' | 'UNSUPPORTED' | 'OTHER' | null>(null);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [cameraActive, setCameraActive] = useState(false);
  const [photoScanBusy, setPhotoScanBusy] = useState(false);
  const photoScanInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const syncConfig = () => {
      const nextCfg = loadAppConfig();
      setPosAppConfig(nextCfg);
      setAutoPromptNewBarcode(nextCfg.posAutoPromptNewBarcode);
    };
    window.addEventListener('sna_config_updated', syncConfig);
    return () => window.removeEventListener('sna_config_updated', syncConfig);
  }, []);

  const parkedStorageKey = `hv_pos_parked_${data.company.id || 'default'}`;
  const [parkedBills, setParkedBills] = useState<ParkedPosBill[]>(() => {
    try {
      const raw = localStorage.getItem(`hv_pos_parked_${data.company.id || 'default'}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(parkedStorageKey, JSON.stringify(parkedBills));
    } catch {
      // ignore storage quota errors
    }
  }, [parkedBills, parkedStorageKey]);

  const showBanner = useCallback((type: 'ok' | 'warn' | 'err', text: string) => {
    setScanBanner({ type, text });
    setTimeout(() => {
      setScanBanner((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  }, []);

  const focusScanInput = useCallback(() => {
    setTimeout(() => {
      scanInputRef.current?.focus();
    }, 20);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      focusScanInput();
    }
  }, [focusScanInput]);

  // Distinct item categories
  const categories = useMemo(() => {
    const s = new Set<string>();
    (data.items || []).forEach((it) => {
      if (it.category) s.add(it.category);
    });
    return ['ALL', ...Array.from(s).sort()];
  }, [data.items]);

  // Precompute FEFO earliest non-expired batch per item in active godown
  const fefoByItemId = useMemo(() => {
    const map = new Map<string, ItemBatch[]>();
    for (const it of data.items || []) {
      const list = getSortedItemBatchesFefo(data.itemBatches || [], it.id, activeGodown?.id, {
        includeExpired: false,
        includeDepleted: false,
        referenceDate: todayIso,
      });
      if (list.length > 0) map.set(it.id, list);
    }
    return map;
  }, [data.items, data.itemBatches, activeGodown?.id, todayIso]);

  const distinctSizes = useMemo(() => {
    const s = new Set<string>();
    (data.items || []).forEach((it) => {
      if (it.variantSize?.trim()) s.add(it.variantSize.trim());
    });
    return sortVariantSizes(Array.from(s));
  }, [data.items]);

  const distinctColors = useMemo(() => {
    const s = new Set<string>();
    (data.items || []).forEach((it) => {
      if (it.variantColor?.trim()) s.add(it.variantColor.trim());
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [data.items]);

  // Filtered quick catalog items
  const catalogItems = useMemo(() => {
    const q = (catalogSearch || scanInput).trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    return (data.items || []).filter((it) => {
      const catOk = selectedCategory === 'ALL' || it.category === selectedCategory;
      if (!catOk) return false;
      if (selectedPosSize !== 'ALL' && (it.variantSize || '').trim() !== selectedPosSize) return false;
      if (selectedPosColor !== 'ALL' && (it.variantColor || '').trim() !== selectedPosColor) return false;
      if (tokens.length === 0) return true;
      const haystack = [
        it.name,
        it.code || '',
        it.barcode || '',
        it.hsnSacCode || '',
        it.brand || '',
        it.articleStyleNo || '',
        it.variantSize || '',
        it.variantColor || '',
        it.fabricMaterial || '',
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [data.items, selectedCategory, selectedPosSize, selectedPosColor, catalogSearch, scanInput]);

  const resolveItemTaxInclusive = useCallback(
    (item: ItemMaster, modeOverride: 'AUTO' | 'INCLUSIVE' | 'EXCLUSIVE' = taxModeOverride): boolean => {
      if (modeOverride === 'INCLUSIVE') return true;
      if (modeOverride === 'EXCLUSIVE') return false;
      return Boolean((item as ItemMaster & { taxInclusive?: boolean }).taxInclusive);
    },
    [taxModeOverride]
  );

  const computeCartRate = useCallback(
    (
      item: ItemMaster,
      tier: PriceTier,
      batch?: ItemBatch,
      modeOverride: 'AUTO' | 'INCLUSIVE' | 'EXCLUSIVE' = taxModeOverride,
      zeroTax: boolean = forceZeroTax
    ): number => {
      const itemTaxRate = Number(item.taxRate ?? item.gstRate ?? 18);
      const rawRate = getItemPriceForTier(item, tier, batch);
      const isIncl = resolveItemTaxInclusive(item, modeOverride);
      return !zeroTax && isIncl && itemTaxRate > 0
        ? Math.round((rawRate / (1 + itemTaxRate / 100)) * 100) / 100
        : rawRate;
    },
    [forceZeroTax, resolveItemTaxInclusive, taxModeOverride]
  );

  const syncCartRatesForTaxSettings = useCallback(
    (nextTier: PriceTier, nextMode: 'AUTO' | 'INCLUSIVE' | 'EXCLUSIVE', nextZeroTax: boolean) => {
      setCart((prev) =>
        prev.map((line) => {
          const master = (data.items || []).find((i) => i.id === line.itemId);
          if (!master) return line;
          const batch = line.batchId
            ? (data.itemBatches || []).find((b) => b.id === line.batchId)
            : (fefoByItemId.get(master.id) || [])[0];
          return {
            ...line,
            rate: computeCartRate(master, nextTier, batch, nextMode, nextZeroTax),
            taxInclusive: resolveItemTaxInclusive(master, nextMode),
          };
        })
      );
    },
    [computeCartRate, data.itemBatches, data.items, fefoByItemId, resolveItemTaxInclusive]
  );

  const handlePriceTierChange = useCallback(
    (nextTier: PriceTier) => {
      setPriceTier(nextTier);
      syncCartRatesForTaxSettings(nextTier, taxModeOverride, forceZeroTax);
    },
    [forceZeroTax, syncCartRatesForTaxSettings, taxModeOverride]
  );

  // Add item (with optional specific batch or scanned serial/IMEI) to POS cart
  const addItemToCart = useCallback(
    (item: ItemMaster, explicitBatch?: ItemBatch, explicitSerial?: SerialNumberRecord) => {
      if (!perms.canCreateEditTransactions) {
        showBanner('err', isHindi ? 'बिलिंग की अनुमति नहीं है।' : 'Role lacks billing permission.');
        return;
      }

      if (explicitSerial) {
        const expTokens = extractSerialTokens(explicitSerial);
        const alreadyInCart = cart.some((l) =>
          (l.serialEntries || []).some(
            (se) => (se.id && se.id === explicitSerial.id) || extractSerialTokens(se).some((t) => expTokens.includes(t))
          )
        );
        if (alreadyInCart) {
          showBanner(
            'warn',
            isHindi
              ? `IMEI ${explicitSerial.imei1} पहले ही कार्ट में जोड़ा जा चुका है।`
              : `IMEI ${explicitSerial.imei1} is already in the cart.`
          );
          return;
        }
      }

      const godownId = activeGodown?.id || 'gdw_main';
      const godownName = activeGodown?.name || 'Main Godown';
      const itemBatchesInGodown = fefoByItemId.get(item.id) || [];
      const chosenBatch = explicitBatch || itemBatchesInGodown[0];

      // Block scanning a strictly expired batch
      if (chosenBatch) {
        const exp = getExpiryStatus(chosenBatch.expiryDate, todayIso);
        if (exp.bucket === 'EXPIRED') {
          showBanner(
            'err',
            isHindi
              ? `बैच ${chosenBatch.batchNumber} (${item.name}) EXPIRED हो चुका है (${chosenBatch.expiryDate})! इसे बेचा नहीं जा सकता।`
              : `Blocked: Batch ${chosenBatch.batchNumber} (${item.name}) EXPIRED on ${chosenBatch.expiryDate}!`
          );
          return;
        }
      }

      const unitLower = (item.unit || '').toLowerCase();
      const isServiceItem = unitLower.includes('service') || unitLower.includes('hr') || unitLower.includes('month');
      const availableInGodown = getItemStockInGodown(item, godownId, godowns);
      const currentInCartQty = cart
        .filter((l) => l.itemId === item.id)
        .reduce((s, l) => s + (Number(l.quantity) || 0), 0);

      if (!accountsOnly && !isServiceItem && negativeStockPolicy === 'BLOCK' && currentInCartQty + 1 > availableInGodown + 0.0005) {
        showBanner(
          'err',
          isHindi
            ? `स्टॉक अवरुद्ध (Blocked): "${item.name}" का ${godownName} में केवल ${availableInGodown} ${item.unit || 'PCS'} उपलब्ध है।`
            : `Stock Blocked: "${item.name}" only has ${availableInGodown} ${item.unit || 'PCS'} available in ${godownName}.`
        );
        return;
      }

      const taxRate = Number(item.taxRate ?? item.gstRate ?? 18);
      const cessPercent = showCess ? Number(item.cessRate || 0) : 0;
      const lineTaxInclusive = resolveItemTaxInclusive(item, taxModeOverride);
      const baseRate = computeCartRate(item, priceTier, chosenBatch);
      const effWarrantyMonths = explicitSerial?.warrantyMonths ?? item.warrantyMonths;
      const effWarrantyExpiry = computeWarrantyExpiryDate(todayIso, effWarrantyMonths);
      const serialEntryToAttach: SerialImeiEntry | undefined = explicitSerial
        ? {
            id: explicitSerial.id,
            imei1: explicitSerial.imei1,
            imei2: explicitSerial.imei2,
            serialNumber: explicitSerial.serialNumber,
            warrantyMonths: effWarrantyMonths,
            warrantyExpiryDate: effWarrantyExpiry,
          }
        : undefined;

      const existingMatchingLine = cart.find(
        (l) => l.itemId === item.id && (l.batchId || '') === (chosenBatch?.id || '')
      );
      const targetLineId = existingMatchingLine
        ? existingMatchingLine.id
        : `pos_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      setConfirmNegativeStockPos(false);
      setCart((prev) => {
        const matchIdx = prev.findIndex(
          (l) => l.itemId === item.id && (l.batchId || '') === (chosenBatch?.id || '')
        );
        if (matchIdx >= 0) {
          const existing = prev[matchIdx];
          const nextSerials = serialEntryToAttach
            ? [...(existing.serialEntries || []), serialEntryToAttach]
            : existing.serialEntries;
          const nextQty = serialEntryToAttach
            ? Math.max(existing.quantity + 1, nextSerials?.length || 1)
            : existing.quantity + 1;
          if (chosenBatch && nextQty > chosenBatch.availableQty) {
            showBanner(
              'warn',
              isHindi
                ? `बैच ${chosenBatch.batchNumber} में केवल ${chosenBatch.availableQty} ${item.unit} उपलब्ध है।`
                : `Batch ${chosenBatch.batchNumber} max available: ${chosenBatch.availableQty} ${item.unit}`
            );
          }
          const copy = [...prev];
          copy[matchIdx] = {
            ...existing,
            itemCode: existing.itemCode || item.code,
            quantity: nextQty,
            serialEntries: nextSerials,
            warrantyMonths: existing.warrantyMonths ?? effWarrantyMonths,
            warrantyExpiryDate: existing.warrantyExpiryDate ?? effWarrantyExpiry,
          };
          return copy;
        }

        const newLine: PosCartLine = {
          id: targetLineId,
          itemId: item.id,
          itemName: item.name,
          itemCode: item.code,
          hsnSacCode: item.hsnSacCode || '8471',
          unit: item.unit || 'PCS',
          quantity: 1,
          rate: baseRate,
          discountPercent: 0,
          taxRate,
          taxInclusive: lineTaxInclusive,
          cessPercent,
          mrp: chosenBatch?.mrp ?? item.mrp,
          barcode: chosenBatch?.barcode || resolveUniqueItemBarcode(item),
          batchId: chosenBatch?.id,
          batchNumber: chosenBatch?.batchNumber,
          expiryDate: chosenBatch?.expiryDate,
          mfgDate: chosenBatch?.mfgDate,
          godownId,
          godownName,
          brand: item.brand,
          modelVariant: item.modelVariant,
          warrantyMonths: effWarrantyMonths,
          warrantyExpiryDate: effWarrantyExpiry,
          serialEntries: serialEntryToAttach ? [serialEntryToAttach] : undefined,
          articleStyleNo: item.articleStyleNo,
          variantSize: item.variantSize,
          variantColor: item.variantColor,
          fabricMaterial: item.fabricMaterial,
        };
        return [...prev, newLine];
      });
      setLastScannedLineId(targetLineId);

      const expInfo = chosenBatch ? getExpiryStatus(chosenBatch.expiryDate, todayIso) : null;
      if (expInfo && expInfo.bucket === 'EXPIRING_SOON') {
        showBanner(
          'warn',
          `${item.name} • Batch ${chosenBatch?.batchNumber} (${expInfo.labelEn})`
        );
      } else if (!accountsOnly && !isServiceItem && negativeStockPolicy === 'WARN' && currentInCartQty + 1 > availableInGodown + 0.0005) {
        showBanner(
          'warn',
          isHindi
            ? `कम स्टॉक चेतावनी: "${item.name}" केवल ${availableInGodown} ${item.unit || 'PCS'} उपलब्ध (मांग: ${currentInCartQty + 1})`
            : `Low Stock Warning: "${item.name}" has ${availableInGodown} ${item.unit || 'PCS'} in stock (cart: ${currentInCartQty + 1})`
        );
      } else {
        showBanner(
          'ok',
          `${isHindi ? 'जोड़ा गया:' : 'Added:'} ${item.name}${explicitSerial ? ` [IMEI: ${explicitSerial.imei1}]` : chosenBatch ? ` [${chosenBatch.batchNumber}]` : ''}`
        );
      }
    },
    [accountsOnly, activeGodown, cart, computeCartRate, fefoByItemId, godowns, isHindi, negativeStockPolicy, perms.canCreateEditTransactions, priceTier, resolveItemTaxInclusive, showBanner, showCess, taxModeOverride, todayIso]
  );

  const openQuickAddForBarcode = useCallback(
    (code: string, forceOpen = false) => {
      const trimmed = code.trim();
      if (!trimmed) return;
      setUnmatchedCode(trimmed);
      if (perms.canCreateEditMasters && onAddItem && (forceOpen || autoPromptNewBarcode)) {
        setPendingScanBarcode(trimmed);
        setShowQuickItem(true);
        showBanner(
          'warn',
          isHindi
            ? `नया बारकोड "${trimmed}" स्कैन हुआ! नाम, HSN कोड, विवरण व स्टॉक भरें ताकि तुरंत बिल में जुड़ सके।`
            : `New barcode "${trimmed}" scanned! Enter Item Name, HSN Code, Description & Stock Qty to bill.`
        );
      } else {
        showBanner(
          'warn',
          isHindi
            ? `"${trimmed}" से कोई बारकोड नहीं मिला — सूची से चुनें या "+ Add Item & Stock" दबाएं।`
            : `No exact barcode match for "${trimmed}" — pick from catalog or click "+ Add Item & Stock".`
        );
      }
    },
    [autoPromptNewBarcode, isHindi, onAddItem, perms.canCreateEditMasters, showBanner]
  );

  // Handle Barcode / SKU / IMEI Scan Submit (Enter key)
  const handleScanSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = scanInput.trim();
    if (!query) return;

    // 1. Check exact IMEI / Serial Number match first
    const matchedSerial = findSerialRecordByCode(query, data.serialNumbers);
    if (matchedSerial) {
      if (matchedSerial.status === 'SOLD') {
        showBanner(
          'err',
          isHindi
            ? `बिक्री अवरुद्ध: IMEI ${matchedSerial.imei1} पहले ही बिल #${matchedSerial.saleInvoiceNumber} (${matchedSerial.customerName}) को बेचा जा चुका है!`
            : `Blocked: IMEI ${matchedSerial.imei1} was ALREADY SOLD on Invoice #${matchedSerial.saleInvoiceNumber} (${matchedSerial.customerName})!`
        );
        setScanInput('');
        focusScanInput();
        return;
      }
      const serialItem = (data.items || []).find((it) => it.id === matchedSerial.itemId);
      if (serialItem) {
        setUnmatchedCode('');
        addItemToCart(serialItem, undefined, matchedSerial);
        setScanInput('');
        setCatalogSearch('');
        focusScanInput();
        return;
      }
    }

    const match = findItemOrBatchByScan(
      query,
      data.items || [],
      data.itemBatches || [],
      activeGodown?.id,
      todayIso
    );

    if (match) {
      setUnmatchedCode('');
      addItemToCart(match.item, match.batch);
      setScanInput('');
      setCatalogSearch('');
      focusScanInput();
      return;
    }

    // Fallback: if filtered catalog has exact 1 item, add it cleanly
    const qTokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    const partialMatches = (data.items || []).filter((it) => {
      const hay = [
        it.name,
        it.code || '',
        it.barcode || '',
        it.brand || '',
        it.articleStyleNo || '',
        it.variantSize || '',
        it.variantColor || '',
      ]
        .join(' ')
        .toLowerCase();
      return qTokens.every((t) => hay.includes(t));
    });
    if (partialMatches.length === 1) {
      setUnmatchedCode('');
      addItemToCart(partialMatches[0]);
      setScanInput('');
      setCatalogSearch('');
      focusScanInput();
      return;
    }

    openQuickAddForBarcode(query);
  };

  // Cart Calculations
  const totals = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;
    let totalCess = 0;
    let totalQty = 0;
    let totalMrpSavings = 0;

    for (const line of cart) {
      const qty = Number(line.quantity) || 0;
      const gross = qty * (Number(line.rate) || 0);
      const disc = (gross * (Number(line.discountPercent) || 0)) / 100;
      const taxable = gross - disc;
      const effTaxRate = forceZeroTax ? 0 : (Number(line.taxRate) || 0);
      const effCessRate = showCess ? (Number(line.cessPercent) || 0) : 0;
      const tax = (taxable * effTaxRate) / 100;
      const cess = (taxable * effCessRate) / 100;
      const lineNet = taxable + tax + cess;

      const mrp = Number(line.mrp) || 0;
      if (mrp > 0) {
        const mrpTotal = mrp * qty;
        if (mrpTotal > lineNet) {
          totalMrpSavings += mrpTotal - lineNet;
        }
      } else if (disc > 0) {
        totalMrpSavings += disc * (1 + (effTaxRate + effCessRate) / 100);
      }

      subtotal += gross;
      totalDiscount += disc;
      totalTax += tax;
      totalCess += cess;
      totalQty += qty;
    }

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

    const cgstAmount = forceZeroTax || isInterState ? 0 : Math.round((totalTax / 2) * 100) / 100;
    const sgstAmount = forceZeroTax || isInterState ? 0 : Math.round((totalTax / 2) * 100) / 100;
    const igstAmount = forceZeroTax || !isInterState ? 0 : Math.round(totalTax * 100) / 100;
    const cessAmount = showCess ? Math.round(totalCess * 100) / 100 : 0;

    const exactTotal = subtotal - totalDiscount + (forceZeroTax ? 0 : totalTax) + cessAmount;
    const grandTotal = Math.round(exactTotal);
    const roundOff = Math.round((grandTotal - exactTotal) * 100) / 100;

    return {
      subtotal: Math.round(subtotal * 100) / 100,
      totalDiscount: Math.round(totalDiscount * 100) / 100,
      cgstAmount,
      sgstAmount,
      igstAmount,
      cessAmount,
      totalTax: forceZeroTax ? 0 : Math.round(totalTax * 100) / 100,
      roundOff,
      grandTotal,
      totalQty,
      totalMrpSavings: Math.round(totalMrpSavings * 100) / 100,
      isInterState,
    };
  }, [cart, data.company.gstin, data.company.state, data.company.stateCode, forceZeroTax, selectedParty, showCess]);

  // Most recently scanned/added cart line & Last Invoice reference
  const lastScannedLine = useMemo(() => {
    if (cart.length === 0) return null;
    if (lastScannedLineId) {
      const found = cart.find((l) => l.id === lastScannedLineId);
      if (found) return found;
    }
    return cart[cart.length - 1];
  }, [cart, lastScannedLineId]);

  const latestSavedPosInvoice = useMemo(() => {
    const list = (data.salesInvoices && data.salesInvoices.length > 0 ? data.salesInvoices : data.invoices) || [];
    if (list.length === 0) return null;
    const posOnly = list.filter((inv) => inv.isPosSale || (inv.invoiceNumber || '').startsWith('POS'));
    const source = posOnly.length > 0 ? posOnly : list;
    return [...source].sort(
      (a, b) =>
        (b.date || '').localeCompare(a.date || '') ||
        (b.invoiceNumber || '').localeCompare(a.invoiceNumber || '')
    )[0];
  }, [data.invoices, data.salesInvoices]);

  const lastInvoiceSummary = lastCompletedInv
    ? lastCompletedInv
    : latestSavedPosInvoice
    ? { invoiceNumber: latestSavedPosInvoice.invoiceNumber, grandTotal: latestSavedPosInvoice.grandTotal || 0 }
    : null;

  // Keep tendered cash / split defaults responsive when cart changes
  const changeDue = useMemo(() => {
    if (paymentMethod !== 'CASH') return 0;
    return Math.max(0, Math.round((tenderedCash - totals.grandTotal) * 100) / 100);
  }, [paymentMethod, tenderedCash, totals.grandTotal]);

  const effectiveAmountPaid = useMemo(() => {
    if (paymentMethod === 'CREDIT') return 0;
    if (paymentMethod === 'UPI' || paymentMethod === 'CARD') return totals.grandTotal;
    if (paymentMethod === 'SPLIT') {
      return Math.min(totals.grandTotal, Math.round((splitCash + splitUpi + splitCard) * 100) / 100);
    }
    // CASH
    if (tenderedCash <= 0) return totals.grandTotal;
    return Math.min(totals.grandTotal, tenderedCash);
  }, [paymentMethod, splitCard, splitCash, splitUpi, tenderedCash, totals.grandTotal]);

  const negativeStockViolations = useMemo(() => {
    if (accountsOnly) return [];
    return evaluateCartNegativeStock(cart, data.items || [], godowns, activeGodown?.id || 'gdw_main');
  }, [accountsOnly, activeGodown?.id, cart, data.items, godowns]);

  const posPartyCreditEval = useMemo(() => {
    if (!selectedParty) return null;
    return evaluatePartyCreditAndOverdue(
      selectedParty,
      data,
      todayIso,
      Math.max(0, totals.grandTotal - effectiveAmountPaid),
      undefined,
      posAppConfig.showCreditLimitWarning ? posAppConfig.creditLimitAmount : 0
    );
  }, [data, effectiveAmountPaid, posAppConfig.creditLimitAmount, posAppConfig.showCreditLimitWarning, selectedParty, todayIso, totals.grandTotal]);

  // Hold / Park Current Bill
  const handleParkBill = useCallback(() => {
    if (cart.length === 0) return;
    const label = selectedParty?.name || `Counter Walk-In (${cart.length} items)`;
    const parked: ParkedPosBill = {
      id: `park_${Date.now()}`,
      parkedAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      label,
      godownId: activeGodown?.id || 'gdw_main',
      partyId: selectedPartyId,
      lines: cart,
      notes,
    };
    setParkedBills((prev) => [parked, ...prev].slice(0, 20));
    setCart([]);
    setLastScannedLineId(null);
    setTenderedCash(0);
    setNotes('');
    showBanner('ok', isHindi ? 'बिल होल्ड (Park) कर दिया गया।' : `Bill parked (${label}).`);
    focusScanInput();
  }, [activeGodown?.id, cart, focusScanInput, isHindi, notes, selectedParty?.name, selectedPartyId, showBanner]);

  const handleRecallBill = (bill: ParkedPosBill) => {
    if (cart.length > 0) {
      handleParkBill();
    }
    setSelectedGodownId(bill.godownId);
    setSelectedPartyId(bill.partyId);
    setCart(bill.lines);
    setLastScannedLineId(bill.lines[bill.lines.length - 1]?.id || null);
    setNotes(bill.notes);
    setParkedBills((prev) => prev.filter((p) => p.id !== bill.id));
    setShowParkedDrawer(false);
    focusScanInput();
  };

  // Complete Checkout
  const handleCheckout = useCallback(
    (autoPrint: boolean) => {
      if (!perms.canCreateEditTransactions) {
        showBanner('err', isHindi ? 'इनवॉइस बनाने की अनुमति नहीं है।' : 'No billing permission.');
        return;
      }
      if (cart.length === 0) {
        showBanner('warn', isHindi ? 'कार्ट खाली है — पहले आइटम स्कैन करें।' : 'Cart is empty — scan an item first.');
        focusScanInput();
        return;
      }

      // Guard against expired batches in cart
      for (const line of cart) {
        if (line.expiryDate && getExpiryStatus(line.expiryDate, todayIso).bucket === 'EXPIRED') {
          showBanner(
            'err',
            isHindi
              ? `एक्सपायर बैच (${line.batchNumber}) हटाएं: ${line.itemName}`
              : `Remove expired batch (${line.batchNumber}) for ${line.itemName} before billing.`
          );
          return;
        }
      }

      if (negativeStockPolicy === 'BLOCK' && negativeStockViolations.length > 0) {
        const v = negativeStockViolations[0];
        showBanner(
          'err',
          isHindi
            ? `स्टॉक अवरुद्ध (Blocked): "${v.name}" का केवल ${v.available} ${v.unit} उपलब्ध है (मांग: ${v.reqQty})।`
            : `Stock Blocked: "${v.name}" only has ${v.available} ${v.unit} available (requested ${v.reqQty}).`
        );
        return;
      }

      if (negativeStockPolicy === 'WARN' && negativeStockViolations.length > 0 && !confirmNegativeStockPos) {
        const v = negativeStockViolations[0];
        showBanner(
          'warn',
          isHindi
            ? `कम स्टॉक चेतावनी: "${v.name}" (${v.available}/${v.reqQty}) — चेकआउट के नीचे पुष्टि बॉक्स चुनें।`
            : `Low Stock Warning: "${v.name}" (${v.available}/${v.reqQty}) — check confirmation box above checkout.`
        );
        return;
      }

      // Guard against duplicate IMEI across cart lines
      const usedCartTokens = new Set<string>();
      for (const line of cart) {
        for (const se of line.serialEntries || []) {
          for (const tok of extractSerialTokens(se)) {
            if (usedCartTokens.has(tok)) {
              showBanner(
                'err',
                isHindi
                  ? `डुप्लीकेट IMEI/सीरियल: ${tok} कार्ट में एक से अधिक बार चुना गया है।`
                  : `Duplicate IMEI / Serial "${tok}" in cart.`
              );
              return;
            }
            usedCartTokens.add(tok);
          }
        }
      }

      const invoiceItems: InvoiceItem[] = cart.map((line) => {
        const gross = line.quantity * line.rate;
        const discAmt = (gross * line.discountPercent) / 100;
        const taxable = gross - discAmt;
        const effTaxRate = forceZeroTax ? 0 : line.taxRate;
        const effCessRate = showCess ? (Number(line.cessPercent) || 0) : 0;
        const taxAmt = (taxable * effTaxRate) / 100;
        const cessAmt = (taxable * effCessRate) / 100;
        const master = (data.items || []).find((m) => m.id === line.itemId);
        const wMonths = line.warrantyMonths ?? master?.warrantyMonths;
        const wExp = computeWarrantyExpiryDate(todayIso, wMonths);
        return {
          id: line.id,
          itemId: line.itemId,
          itemName: line.itemName,
          hsnSacCode: line.hsnSacCode,
          quantity: line.quantity,
          unit: line.unit,
          rate: Math.round(line.rate * 100) / 100,
          discountPercent: line.discountPercent,
          taxRate: effTaxRate,
          taxAmount: Math.round(taxAmt * 100) / 100,
          cessPercent: effCessRate > 0 ? effCessRate : undefined,
          cessAmount: cessAmt > 0 ? Math.round(cessAmt * 100) / 100 : undefined,
          totalAmount: Math.round((taxable + taxAmt + cessAmt) * 100) / 100,
          barcode: line.barcode,
          batchId: line.batchId,
          batchNumber: line.batchNumber,
          expiryDate: line.expiryDate,
          mfgDate: line.mfgDate,
          mrp: line.mrp,
          godownId: activeGodown?.id,
          godownName: activeGodown?.name,
          brand: line.brand ?? master?.brand,
          modelVariant: line.modelVariant ?? master?.modelVariant,
          warrantyMonths: wMonths,
          warrantyExpiryDate: wExp,
          articleStyleNo: line.articleStyleNo ?? master?.articleStyleNo,
          variantSize: line.variantSize ?? master?.variantSize,
          variantColor: line.variantColor ?? master?.variantColor,
          fabricMaterial: line.fabricMaterial ?? master?.fabricMaterial,
          serialEntries: (line.serialEntries || []).map((se) => ({
            ...se,
            warrantyMonths: se.warrantyMonths ?? wMonths,
            warrantyExpiryDate: computeWarrantyExpiryDate(todayIso, se.warrantyMonths ?? wMonths),
          })),
        };
      });

      const paid = effectiveAmountPaid;
      const status =
        paid >= totals.grandTotal - 0.01
          ? 'PAID'
          : paid > 0
          ? 'PARTIAL'
          : 'UNPAID';

      const breakdown =
        paymentMethod === 'CASH'
          ? { cash: paid, upi: 0, card: 0, credit: Math.max(0, totals.grandTotal - paid) }
          : paymentMethod === 'UPI'
          ? { cash: 0, upi: paid, card: 0, credit: 0 }
          : paymentMethod === 'CARD'
          ? { cash: 0, upi: 0, card: paid, credit: 0 }
          : paymentMethod === 'SPLIT'
          ? {
              cash: splitCash,
              upi: splitUpi,
              card: splitCard,
              credit: Math.max(0, totals.grandTotal - paid),
            }
          : { cash: 0, upi: 0, card: 0, credit: totals.grandTotal };

      const posInvoiceNo = generateNextNumber('POS', data.invoices || []);
      const partyName = selectedParty?.name || 'Walk-in Counter Customer';
      const partyState = selectedParty?.state || data.company.state || '';

      const resolvedPaymentAccountId =
        paymentMethod === 'CASH'
          ? (selectedCashAccountId || cashLedgers[0]?.id || 'acc_cash')
          : paymentMethod === 'UPI' || paymentMethod === 'CARD' || paymentMethod === 'SPLIT'
          ? (selectedBankAccountId || bankLedgers[0]?.id || 'acc_bank')
          : undefined;

      const newInvoice: SalesInvoice = {
        id: `inv_pos_${Date.now()}`,
        invoiceNumber: posInvoiceNo,
        date: todayIso,
        dueDate: todayIso,
        invoiceType: forceZeroTax
          ? 'RETAIL_BILL'
          : totals.totalTax > 0 || Boolean(selectedParty?.gstin)
          ? 'TAX_INVOICE'
          : 'RETAIL_BILL',
        partyId: selectedParty?.id || 'pty_walkin_cash',
        partyName,
        partyGstin: selectedParty?.gstin || '',
        partyGstCategory: selectedParty?.gstCategory || 'UNREGISTERED',
        partyAddress: selectedParty?.address || activeGodown?.address || 'Counter Sale',
        partyState,
        placeOfSupply: partyState,
        isInterState: forceZeroTax ? false : totals.isInterState,
        items: invoiceItems,
        subtotal: totals.subtotal,
        totalDiscount: totals.totalDiscount,
        cgstAmount: totals.cgstAmount,
        sgstAmount: totals.sgstAmount,
        igstAmount: totals.igstAmount,
        cessAmount: totals.cessAmount,
        registrationTypeAtSupply: isCompositionCompany
          ? 'COMPOSITION'
          : forceZeroTax
          ? 'UNREGISTERED'
          : taxProfile.gstRegistrationType === 'UNREGISTERED'
          ? 'REGULAR'
          : taxProfile.gstRegistrationType,
        totalTax: totals.totalTax,
        roundOff: totals.roundOff,
        grandTotal: totals.grandTotal,
        amountPaid: paid,
        showAdvanceOnInvoice: status === 'PARTIAL',
        status,
        paymentMode: paymentMethod,
        paymentAccountId: resolvedPaymentAccountId,
        notes: notes.trim() || `Counter POS Sale • ${activeGodown?.name || 'Main Counter'}`,
        godownId: activeGodown?.id,
        godownName: activeGodown?.name,
        isPosSale: true,
        posCounterName: activeGodown?.name,
        tenderedAmount: paymentMethod === 'CASH' ? (tenderedCash > 0 ? tenderedCash : totals.grandTotal) : paid,
        changeAmount: paymentMethod === 'CASH' ? changeDue : 0,
        paymentBreakdown: breakdown,
      };

      onCompleteSale(newInvoice, autoPrint);

      // Reset cart cleanly for the next customer & track latest bill
      setLastCompletedInv({ invoiceNumber: posInvoiceNo, grandTotal: totals.grandTotal });
      setShowCheckoutModal(false);
      setCart([]);
      setLastScannedLineId(null);
      setConfirmNegativeStockPos(false);
      setTenderedCash(0);
      setSplitCash(0);
      setSplitUpi(0);
      setSplitCard(0);
      setNotes('');
      showBanner(
        'ok',
        isHindi
          ? `✅ बिल ${posInvoiceNo} (${formatCurrency(totals.grandTotal, currency)}) सफलतापूर्वक सहेजा गया!`
          : `✅ POS Bill ${posInvoiceNo} (${formatCurrency(totals.grandTotal, currency)}) completed!`
      );
      focusScanInput();
    },
    [
      activeGodown?.address,
      activeGodown?.id,
      activeGodown?.name,
      bankLedgers,
      cart,
      cashLedgers,
      changeDue,
      confirmNegativeStockPos,
      currency,
      data.company.state,
      data.invoices,
      effectiveAmountPaid,
      focusScanInput,
      forceZeroTax,
      isCompositionCompany,
      isHindi,
      negativeStockPolicy,
      negativeStockViolations,
      notes,
      onCompleteSale,
      paymentMethod,
      perms.canCreateEditTransactions,
      selectedBankAccountId,
      selectedCashAccountId,
      selectedParty,
      showBanner,
      showCess,
      splitCard,
      splitCash,
      splitUpi,
      taxProfile.gstRegistrationType,
      tenderedCash,
      todayIso,
      totals,
    ]
  );

  // Supermarket Mouse-Free Function Actions (F3 Repeat Last, F9 Focus Qty/Rate, F10 Open Payment)
  const handleRepeatLastItem = useCallback(() => {
    if (!perms.canCreateEditTransactions) {
      showBanner('err', isHindi ? 'बिलिंग की अनुमति नहीं है।' : 'Role lacks billing permission.');
      return;
    }
    if (!lastScannedLine) {
      showBanner('warn', isHindi ? 'दोहराने के लिए कार्ट में कोई आइटम नहीं है।' : 'No scanned item in cart to repeat [F3].');
      focusScanInput();
      return;
    }
    if ((lastScannedLine.serialEntries || []).length > 0) {
      showBanner(
        'warn',
        isHindi
          ? `"${lastScannedLine.itemName}" IMEI/सीरियल आइटम है — अगला IMEI स्कैन करें।`
          : `"${lastScannedLine.itemName}" requires unique IMEI/Serial — scan the next unit.`
      );
      focusScanInput();
      return;
    }
    const master = (data.items || []).find((i) => i.id === lastScannedLine.itemId);
    if (master) {
      const batch = lastScannedLine.batchId
        ? (data.itemBatches || []).find((b) => b.id === lastScannedLine.batchId)
        : undefined;
      addItemToCart(master, batch);
    } else {
      setCart((prev) =>
        prev.map((l) => (l.id === lastScannedLine.id ? { ...l, quantity: l.quantity + 1 } : l))
      );
      setLastScannedLineId(lastScannedLine.id);
    }
  }, [addItemToCart, data.itemBatches, data.items, focusScanInput, isHindi, lastScannedLine, perms.canCreateEditTransactions, showBanner]);

  const handleFocusLastQtyOrRate = useCallback(() => {
    if (!lastScannedLine) {
      showBanner('warn', isHindi ? 'मात्रा/दर बदलने के लिए कार्ट में आइटम जोड़ें।' : 'Add an item to cart before focusing Qty/Rate [F9].');
      focusScanInput();
      return;
    }
    const qtyEl = qtyInputRefs.current[lastScannedLine.id];
    const rateEl = rateInputRefs.current[lastScannedLine.id];
    if (qtyEl && document.activeElement === qtyEl && rateEl) {
      rateEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      rateEl.focus();
      rateEl.select();
    } else if (qtyEl) {
      qtyEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      qtyEl.focus();
      qtyEl.select();
    } else if (rateEl) {
      rateEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      rateEl.focus();
      rateEl.select();
    }
  }, [focusScanInput, isHindi, lastScannedLine, showBanner]);

  const handleOpenPaymentCheckout = useCallback(() => {
    if (cart.length === 0) {
      showBanner('warn', isHindi ? 'पेमेंट खोलने से पहले आइटम स्कैन करें।' : 'Cart is empty — scan an item before opening payment [F10].');
      focusScanInput();
      return;
    }
    setShowCheckoutModal(true);
  }, [cart.length, focusScanInput, isHindi, showBanner]);

  useEffect(() => {
    if (!showCheckoutModal) return;
    const t = setTimeout(() => {
      if (paymentMethod === 'CASH') {
        checkoutCashInputRef.current?.focus();
        checkoutCashInputRef.current?.select();
      }
    }, 30);
    return () => clearTimeout(t);
  }, [paymentMethod, showCheckoutModal]);

  // Global POS Keyboard Shortcuts (F2 Scan, F3 Repeat Last, F4 Hold, F8 Exact Cash, F9 Focus Qty/Rate, F10 Open Payment)
  useEffect(() => {
    const anyBlockingModalOpen =
      showQuickParty ||
      showQuickItem ||
      showCameraModal ||
      Boolean(posSerialLineId) ||
      showRecentBills ||
      Boolean(selectedReceiptInv);

    const onKeyDown = (e: KeyboardEvent) => {
      if (anyBlockingModalOpen) return;

      if (showCheckoutModal) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setShowCheckoutModal(false);
          focusScanInput();
          return;
        }
        if (e.key === 'F8') {
          e.preventDefault();
          setPaymentMethod('CASH');
          setTenderedCash(totals.grandTotal);
          return;
        }
        const activeTag = (document.activeElement?.tagName || '').toLowerCase();
        if (activeTag !== 'input' && activeTag !== 'textarea' && activeTag !== 'select') {
          if (e.key === '1') {
            e.preventDefault();
            setPaymentMethod('CASH');
            return;
          } else if (e.key === '2') {
            e.preventDefault();
            setPaymentMethod('UPI');
            return;
          } else if (e.key === '3') {
            e.preventDefault();
            setPaymentMethod('CARD');
            return;
          } else if (e.key === '4') {
            e.preventDefault();
            setPaymentMethod('SPLIT');
            return;
          } else if (e.key === '5') {
            e.preventDefault();
            setPaymentMethod('CREDIT');
            return;
          }
        }
        if (e.key === 'Enter' && activeTag !== 'select' && activeTag !== 'textarea' && activeTag !== 'button') {
          e.preventDefault();
          handleCheckout(!e.shiftKey);
          return;
        }
      }

      if (e.key === 'F2') {
        e.preventDefault();
        setShowCheckoutModal(false);
        scanInputRef.current?.focus();
        scanInputRef.current?.select();
      } else if (e.key === 'F3') {
        e.preventDefault();
        handleRepeatLastItem();
      } else if (e.key === 'F4') {
        e.preventDefault();
        setShowCheckoutModal(false);
        handleParkBill();
      } else if (e.key === 'F8') {
        e.preventDefault();
        setPaymentMethod('CASH');
        setTenderedCash(totals.grandTotal);
      } else if (e.key === 'F9') {
        e.preventDefault();
        setShowCheckoutModal(false);
        handleFocusLastQtyOrRate();
      } else if (e.key === 'F10') {
        e.preventDefault();
        handleOpenPaymentCheckout();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    focusScanInput,
    handleCheckout,
    handleFocusLastQtyOrRate,
    handleOpenPaymentCheckout,
    handleParkBill,
    handleRepeatLastItem,
    posSerialLineId,
    selectedReceiptInv,
    showCameraModal,
    showCheckoutModal,
    showQuickItem,
    showQuickParty,
    showRecentBills,
    totals.grandTotal,
  ]);

  const handleDecodedBarcode = useCallback(
    (rawCode: string) => {
      const rawVal = String(rawCode || '').trim();
      if (!rawVal) return;

      // Check IMEI / Serial match first
      const matchedSerial = findSerialRecordByCode(rawVal, data.serialNumbers);
      if (matchedSerial) {
        if (matchedSerial.status === 'SOLD') {
          showBanner(
            'err',
            isHindi
              ? `बिक्री अवरुद्ध: IMEI ${matchedSerial.imei1} पहले ही बिल #${matchedSerial.saleInvoiceNumber} (${matchedSerial.customerName}) को बेचा जा चुका है!`
              : `Blocked: IMEI ${matchedSerial.imei1} was ALREADY SOLD on Invoice #${matchedSerial.saleInvoiceNumber} (${matchedSerial.customerName})!`
          );
          setShowCameraModal(false);
          focusScanInput();
          return;
        }
        const serialItem = (data.items || []).find((it) => it.id === matchedSerial.itemId);
        if (serialItem) {
          setUnmatchedCode('');
          addItemToCart(serialItem, undefined, matchedSerial);
          setShowCameraModal(false);
          focusScanInput();
          return;
        }
      }

      const match = findItemOrBatchByScan(
        rawVal,
        data.items || [],
        data.itemBatches || [],
        activeGodown?.id,
        todayIso
      );
      if (match) {
        setUnmatchedCode('');
        addItemToCart(match.item, match.batch);
        setShowCameraModal(false);
        focusScanInput();
      } else {
        setScanInput(rawVal);
        setShowCameraModal(false);
        openQuickAddForBarcode(rawVal);
      }
    },
    [activeGodown?.id, addItemToCart, data.itemBatches, data.items, data.serialNumbers, focusScanInput, isHindi, openQuickAddForBarcode, showBanner, todayIso]
  );

  const handleDecodedBarcodeRef = useRef(handleDecodedBarcode);
  useEffect(() => {
    handleDecodedBarcodeRef.current = handleDecodedBarcode;
  }, [handleDecodedBarcode]);

  // Photo / File Barcode Scanner (works even if live iframe/browser camera permission is denied)
  const handleBarcodeImageUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      setPhotoScanBusy(true);
      setCameraError(null);
      setCameraErrorKind(null);
      const objectUrl = URL.createObjectURL(file);
      try {
        let decodedText = '';
        const detector = safeCreateBarcodeDetector({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code', 'itf'],
        });
        if (detector && typeof createImageBitmap === 'function') {
          try {
            const bitmap = await createImageBitmap(file);
            try {
              const detected = await detector.detect(bitmap);
              if (detected && detected.length > 0 && detected[0].rawValue) {
                decodedText = String(detected[0].rawValue).trim();
              }
            } finally {
              bitmap.close?.();
            }
          } catch {
            // Fall through to ZXing
          }
        }

        if (!decodedText) {
          const reader = new BrowserMultiFormatReader();
          const result = await reader.decodeFromImageUrl(objectUrl);
          decodedText = result?.getText()?.trim() || '';
        }

        if (decodedText) {
          handleDecodedBarcodeRef.current(decodedText);
        } else {
          setCameraError(
            isHindi
              ? 'फोटो में बारकोड स्पष्ट नहीं दिखा। कृपया साफ़ रोशनी में बारकोड के करीब से फोटो लें।'
              : 'No barcode detected in this photo. Please capture a clearer, well-lit close-up of the barcode.'
          );
        }
      } catch {
        setCameraError(
          isHindi
            ? 'फोटो से बारकोड पढ़ा नहीं जा सका। कृपया साफ़ बारकोड फोटो चुनें या नीचे कोड टाइप करें।'
            : 'Could not read barcode from photo. Try a sharper close-up or type the barcode manually below.'
        );
      } finally {
        URL.revokeObjectURL(objectUrl);
        setPhotoScanBusy(false);
      }
    },
    [isHindi]
  );

  // Camera Barcode Scanner Logic (Native BarcodeDetector + @zxing/browser universal fallback)
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!showCameraModal) {
      setCameraActive(false);
      return;
    }
    let stream: MediaStream | null = null;
    let zxingControls: IScannerControls | null = null;
    let rafId = 0;
    let cancelled = false;
    let handledDetection = false;

    const startCamera = async () => {
      setCameraError(null);
      setCameraErrorKind(null);
      setCameraActive(false);

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraErrorKind('UNSUPPORTED');
          setCameraError(
            isHindi
              ? 'इस ब्राउज़र या HTTP/Iframe मोड में लाइव कैमरा उपलब्ध नहीं है। नीचे "फोटो से स्कैन करें" या "नए टैब में खोलें" का उपयोग करें।'
              : 'Live camera API is unavailable in this browser or context. Use "Scan from Camera Photo" or "Open in New Tab" below.'
          );
          return;
        }

        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: cameraFacing } },
            audio: false,
          });
        } catch (primaryErr: any) {
          const name = primaryErr?.name || '';
          if (
            name === 'OverconstrainedError' ||
            name === 'ConstraintNotSatisfiedError' ||
            name === 'NotFoundError'
          ) {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } else {
            throw primaryErr;
          }
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);

        const onFound = (rawVal: string) => {
          if (cancelled || handledDetection) return;
          const clean = String(rawVal || '').trim();
          if (!clean) return;
          handledDetection = true;
          handleDecodedBarcodeRef.current(clean);
        };

        const detector = safeCreateBarcodeDetector({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code', 'itf'],
        });
        if (detector) {

          const scanLoop = async () => {
            if (cancelled || handledDetection || !videoRef.current) return;
            try {
              if (videoRef.current.readyState >= 2) {
                const barcodes = await detector.detect(videoRef.current);
                if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                  onFound(barcodes[0].rawValue);
                  return;
                }
              }
            } catch {
              // ignore single-frame decode error
            }
            rafId = requestAnimationFrame(scanLoop);
          };
          rafId = requestAnimationFrame(scanLoop);
        } else if (videoRef.current) {
          // Universal pure-JS @zxing/browser live video decoder (Safari, Firefox, iOS, older Chromium)
          const reader = new BrowserMultiFormatReader();
          zxingControls = await reader.decodeFromStream(stream, videoRef.current, (result) => {
            if (result && result.getText()) {
              onFound(result.getText());
            }
          });
        }
      } catch (err: any) {
        if (cancelled) return;
        const errName = String(err?.name || '');
        const errMsg = String(err?.message || '');
        const isPermDenied =
          errName === 'NotAllowedError' ||
          errName === 'PermissionDeniedError' ||
          errName === 'SecurityError' ||
          /permission denied|not allowed|denied by system|permissions policy/i.test(errMsg);
        const isNoDevice =
          errName === 'NotFoundError' ||
          errName === 'DevicesNotFoundError' ||
          /requested device not found|no camera/i.test(errMsg);

        if (isPermDenied) {
          setCameraErrorKind('PERMISSION_DENIED');
          setCameraError(
            isHindi
              ? 'ब्राउज़र ने कैमरा अनुमति (Permission Denied) रोक दी है।'
              : 'Camera permission was blocked by the browser or preview frame.'
          );
        } else if (isNoDevice) {
          setCameraErrorKind('NO_HARDWARE');
          setCameraError(
            isHindi
              ? 'इस डिवाइस पर कोई कैमरा जुड़ा नहीं मिला। फोटो अपलोड या USB बारकोड स्कैनर उपयोग करें।'
              : 'No camera hardware detected on this device. Use photo upload or a USB barcode scanner.'
          );
        } else {
          setCameraErrorKind('OTHER');
          setCameraError(
            errMsg ||
              (isHindi
                ? 'कैमरा चालू करने में समस्या आई। कृपया Retry करें या फोटो से स्कैन करें।'
                : 'Unable to start camera. Please retry or use photo barcode scan.')
          );
        }
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      setCameraActive(false);
      cancelAnimationFrame(rafId);
      try {
        zxingControls?.stop();
      } catch {
        // ignore stop errors
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [cameraFacing, cameraRetryKey, isHindi, showCameraModal]);

  const upiId = (data.company.upiId || '').trim();
  const upiUri = upiId
    ? buildUpiPaymentUri({
        upiId,
        payeeName: data.company.name || 'Store',
        amount: totals.grandTotal,
      })
    : '';

  return (
    <div className="min-h-[calc(100vh-88px)] md:h-[calc(100vh-88px)] flex flex-col overflow-y-auto pb-24 md:pb-2 md:overflow-hidden p-2 max-w-[1600px] mx-auto gap-1.5 font-sans">
      {/* Compact Top Counter Terminal Header */}
      <div className="shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-700/60 flex items-center justify-center shrink-0">
            <ScanBarcode className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex items-center gap-2">
            <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
              {isHindi ? 'हाई-स्पीड बारकोड POS टर्मिनल' : 'High-Speed Barcode POS Terminal'}
            </h2>
            <span className="hidden xl:inline-flex items-center gap-1 font-mono text-[10px] text-cyan-700 dark:text-cyan-300">
              <Keyboard className="w-3 h-3" /> F2 Scan • F3 +1 • F4 Hold • F8 Cash • F9 Qty • F10 Pay
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Active Godown / Counter */}
          {(batchGodownActive || godowns.length > 1) && (
            <div className="flex items-center gap-1.5 hv-elevated border border-[var(--border-primary)] rounded-lg px-2 py-1 text-[11px]">
              <Warehouse className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <select
                value={activeGodown?.id || ''}
                onChange={(e) => setSelectedGodownId(e.target.value)}
                className="bg-transparent text-[11px] font-bold text-[var(--text-primary)] focus:outline-none cursor-pointer"
                title={isHindi ? 'सक्रिय गोदाम / काउंटर' : 'Active Counter / Godown'}
              >
                {godowns.map((g) => (
                  <option key={g.id} value={g.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    {g.name} ({g.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Multi-Price Tier Switcher */}
          <div className="inline-flex items-center hv-elevated border border-[var(--border-primary)] rounded-lg p-0.5 text-[11px] font-bold">
            {(
              [
                { id: 'RETAIL', label: isHindi ? 'रिटेल' : 'Retail' },
                { id: 'WHOLESALE', label: isHindi ? 'होलसेल' : 'Wholesale' },
                { id: 'MRP', label: 'MRP' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => handlePriceTierChange(t.id)}
                className={`px-2 py-1 rounded-md transition cursor-pointer ${
                  priceTier === t.id
                    ? 'bg-indigo-600 text-white hv-keep-white shadow'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Manual Tax-Free / Non-GST Switch (or Composition Lock Badge) */}
          {isCompositionCompany ? (
            <span
              className="px-2.5 py-1 rounded-lg border hv-pill-amber text-[11px] font-bold"
              title={
                isHindi
                  ? 'कंपोज़िशन डीलर पंजीकरण: बिल पर 0% GST'
                  : 'Composition registration: POS bills charged at 0% GST'
              }
            >
              {isHindi ? 'कंपोज़िशन (0% GST)' : 'Comp Dealer (0%)'}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => {
                const nextZero = !manualNonGst;
                setManualNonGst(nextZero);
                syncCartRatesForTaxSettings(priceTier, taxModeOverride, nextZero);
              }}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                manualNonGst
                  ? 'hv-pill-amber'
                  : 'hv-pill-emerald'
              }`}
              title={
                isHindi
                  ? 'आइटम GST बिलिंग और टैक्स-फ्री (Non-GST) बिल के बीच बदलें'
                  : 'Toggle between Item GST billing and manual Tax-Free (Non-GST) bill'
              }
            >
              {manualNonGst
                ? isHindi
                  ? 'Non-GST (टैक्स-फ्री)'
                  : 'Tax-Free (Non-GST)'
                : isHindi
                ? 'GST: चालू'
                : 'GST: Active'}
            </button>
          )}

          {/* Per-Item / Counter Pricing Tax Mode Toggle */}
          {!forceZeroTax && (
            <button
              type="button"
              onClick={() => {
                const nextMode: 'AUTO' | 'INCLUSIVE' | 'EXCLUSIVE' =
                  taxModeOverride === 'AUTO'
                    ? 'INCLUSIVE'
                    : taxModeOverride === 'INCLUSIVE'
                    ? 'EXCLUSIVE'
                    : 'AUTO';
                setTaxModeOverride(nextMode);
                syncCartRatesForTaxSettings(priceTier, nextMode, forceZeroTax);
              }}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                taxModeOverride === 'INCLUSIVE'
                  ? 'hv-pill-emerald'
                  : taxModeOverride === 'EXCLUSIVE'
                  ? 'hv-pill-cyan'
                  : 'hv-elevated border-[var(--border-primary)] text-[var(--text-primary)] hover:border-cyan-500/50'
              }`}
              title={
                isHindi
                  ? 'Auto मोड प्रत्येक आइटम की अपनी Exclusive (+Tax) या Inclusive (MRP) सेटिंग लागू करता है'
                  : 'Auto uses each item’s own Exclusive (+Tax) or Inclusive (MRP) setting; click to override'
              }
            >
              {taxModeOverride === 'INCLUSIVE'
                ? isHindi
                  ? 'सभी: MRP सहित'
                  : 'Mode: All Incl.'
                : taxModeOverride === 'EXCLUSIVE'
                ? isHindi
                  ? 'सभी: +GST'
                  : 'Mode: All +GST'
                : isHindi
                ? 'मोड: आइटम टैक्स'
                : 'Mode: Item Tax'}
            </button>
          )}

          {/* Unknown Barcode Auto-Popup Toggle */}
          {perms.canCreateEditMasters && onAddItem && (
            <button
              type="button"
              onClick={() => {
                const next = !autoPromptNewBarcode;
                setAutoPromptNewBarcode(next);
                saveAppConfig({ ...loadAppConfig(), posAutoPromptNewBarcode: next });
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] font-bold transition flex items-center gap-1 ${
                autoPromptNewBarcode
                  ? 'hv-pill-cyan'
                  : 'hv-elevated border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title={
                isHindi
                  ? 'अज्ञात बारकोड स्कैन होते ही नया आइटम व स्टॉक जोड़ने वाला फॉर्म स्वतः खोलें'
                  : 'Auto-open Quick Add Item & Stock modal when scanning an unknown barcode'
              }
            >
              <PackagePlus className="w-3 h-3 shrink-0" />
              <span>
                {isHindi
                  ? `ऑटो-पॉपअप: ${autoPromptNewBarcode ? 'ON' : 'OFF'}`
                  : `Auto-Add: ${autoPromptNewBarcode ? 'ON' : 'OFF'}`}
              </span>
            </button>
          )}

          {/* Recent Bills Button */}
          <button
            type="button"
            onClick={() => setShowRecentBills((v) => !v)}
            className="flex items-center gap-1 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/60 font-bold px-2.5 py-1 rounded-lg text-[11px] transition hover:opacity-90 cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>{isHindi ? 'हालिया बिल' : 'Recent'}</span>
            {(data.salesInvoices || []).length > 0 && (
              <span className="bg-indigo-600 text-white font-mono font-bold px-1 rounded text-[10px]">
                {(data.salesInvoices || []).length}
              </span>
            )}
          </button>

          {/* Parked / Held Bills Button */}
          <button
            type="button"
            onClick={() => setShowParkedDrawer((v) => !v)}
            className="flex items-center gap-1 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60 font-bold px-2.5 py-1 rounded-lg text-[11px] transition hover:opacity-90 cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{isHindi ? 'होल्ड' : 'Held'}</span>
            {parkedBills.length > 0 && (
              <span className="bg-amber-500 text-slate-950 font-mono font-black px-1 rounded text-[10px]">
                {parkedBills.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Feedback Toast Banner */}
      {scanBanner && (
        <div
          className={`shrink-0 px-3 py-1 rounded-lg border text-xs font-bold flex flex-wrap items-center justify-between gap-2 animate-fadeIn ${
            scanBanner.type === 'ok'
              ? 'hv-pill-emerald'
              : scanBanner.type === 'warn'
              ? 'hv-pill-amber'
              : 'hv-pill-rose'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {scanBanner.type === 'ok' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : scanBanner.type === 'warn' ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{scanBanner.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {scanBanner.type === 'warn' && unmatchedCode && perms.canCreateEditMasters && onAddItem && (
              <button
                type="button"
                onClick={() => openQuickAddForBarcode(unmatchedCode, true)}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold px-2 py-0.5 rounded text-[11px] flex items-center gap-1 shrink-0 transition"
              >
                <PackagePlus className="w-3 h-3" />
                <span>
                  {isHindi
                    ? `"${unmatchedCode}" जोड़ें`
                    : `Add "${unmatchedCode}"`}
                </span>
              </button>
            )}
            <button type="button" onClick={() => setScanBanner(null)} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Parked Bills Recall Drawer */}
      {showParkedDrawer && (
        <div className="shrink-0 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 rounded-xl p-2.5 shadow-sm space-y-2 max-h-36 overflow-y-auto animate-fadeIn">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <PauseCircle className="w-3.5 h-3.5" />
              <span>{isHindi ? 'होल्ड किए गए काउंटर बिल (Recall Bill)' : 'Parked Counter Bills Queue'}</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowParkedDrawer(false)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {parkedBills.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-1">
              {isHindi ? 'अभी कोई बिल होल्ड पर नहीं है।' : 'No parked bills in queue.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {parkedBills.map((pb) => (
                <div
                  key={pb.id}
                  className="hv-elevated border border-[var(--border-primary)] rounded-lg p-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--text-primary)] truncate">{pb.label}</div>
                    <div className="text-[10px] text-[var(--text-muted)] font-mono">
                      {pb.parkedAt} • {pb.lines.length} lines
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRecallBill(pb)}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-2 py-1 rounded flex items-center gap-1 text-[11px]"
                    >
                      <PlayCircle className="w-3 h-3" />
                      <span>{isHindi ? 'खोलें' : 'Recall'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setParkedBills((prev) => prev.filter((x) => x.id !== pb.id))}
                      className="p-1 text-rose-500 hover:bg-rose-500/15 rounded"
                      title="Discard"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Single-Screen Split Workspace: Left Scanner + Catalog | Right Spotlight + Dense Cart + Express Pay */}
      <div className="md:flex-1 md:min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2 md:overflow-hidden">
        {/* LEFT PANEL */}
        <div className="lg:col-span-5 xl:col-span-6 flex flex-col md:min-h-0 md:h-full max-h-[55vh] md:max-h-none gap-1.5 md:overflow-hidden">
          {/* Compact Barcode Scan Input Bar */}
          <form
            onSubmit={handleScanSubmit}
            className="shrink-0 hv-surface border-2 border-cyan-500/40 focus-within:border-cyan-500 rounded-xl p-2 shadow-sm flex items-center gap-1.5"
          >
            <div className="relative flex-1 flex items-center">
              <ScanBarcode className="w-4 h-4 text-cyan-500 absolute left-2.5 pointer-events-none" />
              <input
                ref={scanInputRef}
                type="text"
                value={scanInput}
                onChange={(e) => {
                  setScanInput(e.target.value);
                  setCatalogSearch(e.target.value);
                }}
                placeholder={
                  isHindi
                    ? 'बारकोड स्कैन करें या SKU / बैच / नाम लिखकर Enter दबाएं [F2]...'
                    : 'Scan Barcode or type SKU / Batch / Item Name & Enter [F2]...'
                }
                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg pl-8 pr-7 py-1.5 text-xs font-mono font-bold focus:outline-none min-h-[34px]"
              />
              {scanInput && (
                <button
                  type="button"
                  onClick={() => {
                    setScanInput('');
                    setCatalogSearch('');
                    focusScanInput();
                  }}
                  className="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="submit"
                className="bg-cyan-600 hover:bg-cyan-500 text-white hv-keep-white font-extrabold px-3 py-1.5 rounded-lg text-xs transition min-h-[34px]"
              >
                {isHindi ? 'जोड़ें' : 'Add [↵]'}
              </button>

              <button
                type="button"
                onClick={() => setShowCameraModal(true)}
                className="bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1 transition min-h-[34px]"
                title={isHindi ? 'कैमरा से बारकोड स्कैन करें' : 'Scan Barcode with Camera'}
              >
                <Camera className="w-3.5 h-3.5 text-cyan-500" />
                <span className="hidden sm:inline">{isHindi ? 'कैमरा' : 'Cam'}</span>
              </button>

              {perms.canCreateEditMasters && onAddItem && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingScanBarcode('');
                    setUnmatchedCode('');
                    setShowQuickItem(true);
                  }}
                  className="hv-pill-indigo border font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1 transition min-h-[34px] hover:opacity-90"
                  title={isHindi ? 'नया स्टॉक आइटम जोड़ें' : 'Quick Add New Item'}
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isHindi ? 'नया' : 'New'}</span>
                </button>
              )}
            </div>
          </form>

          {/* Scrollable Touch Catalog Card */}
          <div className="flex-1 min-h-0 flex flex-col hv-surface border border-[var(--border-primary)] rounded-xl p-2 gap-1.5 shadow-sm overflow-hidden">
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1 overflow-x-auto max-w-full">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap transition border ${
                      selectedCategory === cat
                        ? 'bg-indigo-600 border-indigo-500 text-white hv-keep-white'
                        : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {cat === 'ALL' ? (isHindi ? 'सभी' : 'All') : cat}
                  </button>
                ))}
              </div>

              <div className="relative flex items-center w-full sm:w-44">
                <Search className="w-3 h-3 text-[var(--text-muted)] absolute left-2 pointer-events-none" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder={variantsActive ? (isHindi ? 'नाम, साइज, कलर...' : 'Name, size, color...') : (isHindi ? 'आइटम खोजें...' : 'Filter catalog...')}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-lg pl-7 pr-2 py-1 text-[11px] focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {variantsActive && (distinctSizes.length > 0 || distinctColors.length > 0) && (
              <div className="shrink-0 flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--border-primary)] text-[11px]">
                {distinctSizes.length > 0 && (
                  <div className="flex items-center gap-1">
                    <span className="font-bold text-[var(--text-muted)]">{isHindi ? 'साइज:' : 'Size:'}</span>
                    <select
                      value={selectedPosSize}
                      onChange={(e) => setSelectedPosSize(e.target.value)}
                      className="hv-input border border-[var(--border-subtle)] rounded px-1.5 py-0.5 font-mono font-bold text-amber-500 text-[11px]"
                    >
                      <option value="ALL">{isHindi ? 'सभी' : 'All'}</option>
                      {distinctSizes.map((sz) => (
                        <option key={sz} value={sz}>{sz}</option>
                      ))}
                    </select>
                  </div>
                )}
                {distinctColors.length > 0 && (
                  <div className="flex items-center gap-1">
                    <span className="font-bold text-[var(--text-muted)]">{isHindi ? 'रंग:' : 'Color:'}</span>
                    <select
                      value={selectedPosColor}
                      onChange={(e) => setSelectedPosColor(e.target.value)}
                      className="hv-input border border-[var(--border-subtle)] rounded px-1.5 py-0.5 font-semibold text-cyan-500 text-[11px]"
                    >
                      <option value="ALL">{isHindi ? 'सभी' : 'All'}</option>
                      {distinctColors.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                )}
                {(selectedPosSize !== 'ALL' || selectedPosColor !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPosSize('ALL');
                      setSelectedPosColor('ALL');
                    }}
                    className="text-[10px] text-rose-500 hover:underline font-bold cursor-pointer"
                  >
                    {isHindi ? 'रीसेट' : 'Reset'}
                  </button>
                )}
              </div>
            )}

            {/* Catalog Item Touch Grid (Internal Scroll) */}
            {catalogItems.length === 0 ? (
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center py-6 text-center text-[var(--text-muted)] text-xs space-y-2">
                <p>{isHindi ? 'कोई मिलान आइटम नहीं मिला।' : 'No matching inventory items found.'}</p>
                {perms.canCreateEditMasters && onAddItem && (
                  <button
                    type="button"
                    onClick={() => {
                      const typed = scanInput.trim();
                      setPendingScanBarcode(typed);
                      setUnmatchedCode(typed);
                      setShowQuickItem(true);
                    }}
                    className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {scanInput.trim()
                        ? isHindi
                          ? `"${scanInput.trim()}" जोड़ें`
                          : `Add "${scanInput.trim()}"`
                        : isHindi
                        ? 'नया आइटम जोड़ें'
                        : 'Add First Product'}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto pr-1 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 content-start">
                {catalogItems.map((item) => {
                  const godownQty = getItemStockInGodown(item, activeGodown?.id, godowns);
                  const fefoBatches = fefoByItemId.get(item.id) || [];
                  const firstBatch = fefoBatches[0];
                  const expInfo = firstBatch ? getExpiryStatus(firstBatch.expiryDate, todayIso) : null;
                  const outOfStock = godownQty <= 0;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addItemToCart(item)}
                      className={`text-left p-2 rounded-lg border transition flex flex-col justify-between min-h-[76px] active:scale-[0.98] ${
                        outOfStock
                          ? 'hv-elevated border-[var(--border-primary)] opacity-75 hover:border-amber-500/40'
                          : 'hv-elevated border-[var(--border-primary)] hover:border-cyan-500/60 hover:bg-[var(--hover-surface)]'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="text-[11px] font-bold text-[var(--text-primary)] line-clamp-2 leading-tight">
                          {item.name}
                        </div>
                        {(item.variantSize || item.variantColor) && (
                          <div className="flex flex-wrap items-center gap-0.5">
                            {item.variantSize && (
                              <span className="hv-pill-amber border text-[8px] font-mono font-black px-1 rounded">
                                {item.variantSize}
                              </span>
                            )}
                            {item.variantColor && (
                              <span className="hv-pill-cyan border text-[8px] font-bold px-1 rounded">
                                {item.variantColor}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-[9px] font-mono text-[var(--text-muted)] truncate">
                          {resolveUniqueItemBarcode(item)}
                        </div>
                      </div>

                      <div className="mt-1 pt-1 border-t border-[var(--border-primary)] flex items-end justify-between gap-1">
                        <div>
                          <div className="text-[11px] font-black font-mono text-emerald-500 tabular-nums">
                            {formatCurrency(getItemPriceForTier(item, priceTier, firstBatch), currency)}
                          </div>
                          {priceTier !== 'MRP' && item.mrp && item.mrp > getItemPriceForTier(item, priceTier, firstBatch) && (
                            <div className="text-[8px] font-mono text-[var(--text-muted)] line-through">
                              {currencySymbol}{item.mrp}
                            </div>
                          )}
                        </div>

                        <div className="text-right">
                          <span
                            className={`text-[9px] font-mono font-bold block ${
                              outOfStock
                                ? 'text-rose-500'
                                : godownQty <= (item.minStockLevel || 5)
                                ? 'text-amber-500'
                                : 'text-cyan-500'
                            }`}
                          >
                            {godownQty} {item.unit || 'PCS'}
                          </span>
                          {firstBatch && expInfo && expInfo.bucket !== 'NO_EXPIRY' && (
                            <span
                              className={`text-[8px] font-mono block ${
                                expInfo.bucket === 'EXPIRING_SOON'
                                  ? 'text-amber-500 font-bold'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {firstBatch.expiryDate?.slice(0, 7)}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Compact Customer + Last Scanned Spotlight + Dense 12-15 Row Cart + Express Settlement */}
        <div className="lg:col-span-7 xl:col-span-6 flex flex-col md:min-h-0 md:h-full gap-1.5 md:overflow-hidden">
          {/* Ultra-Compact Customer Strip */}
          <div className="shrink-0 hv-surface border border-[var(--border-primary)] rounded-xl p-2 shadow-sm space-y-1 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] shrink-0">
                  {isHindi ? 'ग्राहक:' : 'Party:'}
                </span>
                {selectedPartyId ? (
                  <div className="flex-1 min-w-0">
                    <SearchablePartySelect
                      parties={customerParties}
                      selectedPartyId={selectedPartyId}
                      onSelectParty={(val) => setSelectedPartyId(val)}
                      isHindi={isHindi}
                      onAddNewParty={perms.canCreateEditMasters && onAddParty ? () => setShowQuickParty(true) : undefined}
                    />
                  </div>
                ) : (
                  <div className="flex-1 min-w-0 flex items-center justify-between gap-2 hv-elevated border border-[var(--border-primary)] rounded-lg px-2 py-1 text-xs font-bold text-emerald-500">
                    <span className="truncate">{isHindi ? 'वॉक-इन कैश ग्राहक (Counter)' : 'Walk-In Cash Customer'}</span>
                    <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">{taxProfile.gstEnabled ? 'URP' : 'Retail'}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!selectedPartyId && customerParties.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedPartyId(customerParties[0].id)}
                    className="bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] font-bold px-2 py-1 rounded-lg text-[11px] border border-[var(--border-subtle)] cursor-pointer"
                  >
                    {isHindi ? 'चुनें' : 'Pick Party'}
                  </button>
                )}
                {selectedPartyId && (
                  <button
                    type="button"
                    onClick={() => setSelectedPartyId('')}
                    className="text-[11px] font-bold text-amber-500 hover:underline px-1.5 cursor-pointer"
                  >
                    {isHindi ? 'वॉक-इन' : 'Walk-In'}
                  </button>
                )}
                {perms.canCreateEditMasters && onAddParty && (
                  <button
                    type="button"
                    onClick={() => setShowQuickParty(true)}
                    className="text-[11px] font-bold text-indigo-500 hover:underline flex items-center gap-0.5 cursor-pointer"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>{isHindi ? '+ नया' : '+ New'}</span>
                  </button>
                )}
              </div>
            </div>

            {selectedParty && posPartyCreditEval && (posPartyCreditEval.creditLimitExceeded || posPartyCreditEval.overdueInvoices.length > 0) && (
              <div className="hv-pill-amber border rounded-lg px-2 py-1 text-[10px] flex flex-wrap items-center justify-between gap-2">
                {posPartyCreditEval.creditLimitExceeded && (
                  <span className="font-bold text-rose-500">
                    {isHindi
                      ? `क्रेडिट सीमा पार: ${formatCurrency(posPartyCreditEval.projectedBalance, currency)} / ${formatCurrency(posPartyCreditEval.creditLimit, currency)}`
                      : `Credit Alert: ${formatCurrency(posPartyCreditEval.projectedBalance, currency)} > ${formatCurrency(posPartyCreditEval.creditLimit, currency)}`}
                  </span>
                )}
                {posPartyCreditEval.overdueInvoices.length > 0 && (
                  <span>
                    {isHindi
                      ? `ओवरड्यू: ${posPartyCreditEval.overdueInvoices.length} (${formatCurrency(posPartyCreditEval.totalOverdueAmount, currency)})`
                      : `Overdue: ${posPartyCreditEval.overdueInvoices.length} (${formatCurrency(posPartyCreditEval.totalOverdueAmount, currency)})`}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Ultra-Compact High-Contrast "Last Scanned Item" Spotlight Strip */}
          <div className={`${cart.length > 0 ? 'hidden md:block ' : ''}shrink-0 w-full rounded-xl bg-slate-950 text-white border border-cyan-500/75 px-2.5 py-1.5 shadow-md space-y-1`}>
            {lastScannedLine ? (() => {
              const spotEffTax = forceZeroTax ? 0 : (Number(lastScannedLine.taxRate) || 0);
              const spotEffCess = showCess ? (lastScannedLine.cessPercent || 0) : 0;
              const spotNetUnitRate =
                lastScannedLine.rate * (1 - lastScannedLine.discountPercent / 100);
              const spotTaxable = lastScannedLine.quantity * spotNetUnitRate;
              const spotTaxAmount = (spotTaxable * spotEffTax) / 100;
              const spotLineTotal =
                spotTaxable * (1 + (spotEffTax + spotEffCess) / 100);

              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 text-[9px] font-black uppercase tracking-wider shrink-0">
                        <ScanBarcode className="w-3 h-3" />
                        {isHindi ? 'अंतिम स्कैन' : 'Last Scan'}
                      </span>
                      <span className="text-sm font-black text-white truncate">
                        {lastScannedLine.itemName}
                      </span>
                      <span className="hidden sm:inline font-mono text-[10px] font-bold text-cyan-200 truncate shrink-0">
                        {lastScannedLine.itemCode || lastScannedLine.barcode || lastScannedLine.hsnSacCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleRepeatLastItem}
                        className="hidden md:inline-flex px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-[10px] font-mono font-bold cursor-pointer"
                        title={isHindi ? 'मात्रा +1 दोहराएं [F3]' : 'Repeat Last Item +1 [F3]'}
                      >
                        F3 +1
                      </button>
                      <button
                        type="button"
                        onClick={handleFocusLastQtyOrRate}
                        className="hidden md:inline-flex px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-[10px] font-mono font-bold cursor-pointer"
                        title={isHindi ? 'मात्रा / दर संपादित करें [F9]' : 'Edit Qty / Rate [F9]'}
                      >
                        F9 Qty
                      </button>
                      <span className="text-base font-black font-mono tabular-nums text-emerald-400 pl-1">
                        {formatCurrency(spotLineTotal, currency)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums pt-0.5 border-t border-slate-800/80 text-slate-300">
                    <span>
                      <strong className="text-slate-400 font-sans text-[10px] uppercase mr-1">{isHindi ? 'मात्रा:' : 'Qty:'}</strong>
                      <strong className="text-white">{lastScannedLine.quantity} {lastScannedLine.unit}</strong>
                    </span>
                    <span>
                      <strong className="text-slate-400 font-sans text-[10px] uppercase mr-1">MRP:</strong>
                      <strong className="text-slate-200">{lastScannedLine.mrp && lastScannedLine.mrp > 0 ? formatCurrency(lastScannedLine.mrp, currency) : '—'}</strong>
                    </span>
                    <span>
                      <strong className="text-slate-400 font-sans text-[10px] uppercase mr-1">{isHindi ? 'दर:' : 'Rate:'}</strong>
                      <strong className="text-cyan-300">{formatCurrency(spotNetUnitRate, currency)}</strong>
                      {!forceZeroTax && spotEffTax > 0 && (
                        <span className="ml-1 text-[9px] font-sans font-bold px-1 py-0.2 rounded bg-slate-800 text-slate-300">
                          {lastScannedLine.taxInclusive ? 'Incl.' : '+Tax'}
                        </span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-400/40">
                      <strong className="text-amber-200 font-sans text-[10px] uppercase">GST:</strong>
                      <strong className="text-amber-300 font-black">
                        {forceZeroTax ? '0%' : `${spotEffTax}%`}
                      </strong>
                      {!forceZeroTax && spotEffTax > 0 && (
                        <span className="text-[10px] text-amber-200/90">
                          ({formatCurrency(spotTaxAmount, currency)})
                        </span>
                      )}
                    </span>
                  </div>
                </>
              );
            })() : (
              <div className="flex items-center justify-between gap-2 py-0.5 text-slate-300 text-xs">
                <div className="font-bold text-slate-200 flex items-center gap-1.5">
                  <ScanBarcode className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{isHindi ? 'अगले स्कैन के लिए तैयार...' : 'Ready for Next Barcode Scan...'}</span>
                </div>
                <div className="hidden md:block text-[11px] font-mono text-slate-400">
                  {isHindi ? 'F2 स्कैन • F3 +1' : 'F2 Scan • F3 Repeat'}
                </div>
              </div>
            )}
          </div>

          {/* Active POS Cart (Internal Scrollable High-Density Table showing 12-15 items cleanly) */}
          <div className="md:flex-1 md:min-h-0 hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm md:overflow-hidden flex flex-col">
            <div className="shrink-0 px-2.5 py-1.5 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <ShoppingCart className="w-3.5 h-3.5 text-cyan-500" />
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                  {isHindi ? 'बिल कार्ट' : 'Active Counter Cart'}
                </span>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  ({cart.length} {isHindi ? 'लाइन' : 'items'} • {totals.totalQty} {isHindi ? 'नग' : 'qty'})
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {cart.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleParkBill}
                      className="text-[10px] font-bold hv-pill-amber border hover:opacity-90 flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer"
                      title="Hold Bill [F4]"
                    >
                      <PauseCircle className="w-3 h-3" />
                      <span>
                        {isHindi ? 'होल्ड' : 'Hold'}
                        <span className="hidden md:inline"> [F4]</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCart([]);
                        setLastScannedLineId(null);
                      }}
                      className="text-[10px] font-bold text-rose-500 hover:bg-rose-500/10 flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer"
                      title="Clear Cart"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{isHindi ? 'साफ' : 'Clear'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {cart.length === 0 ? (
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-4 text-center text-[var(--text-muted)] text-xs space-y-1">
                <ScanBarcode className="w-7 h-7 text-[var(--text-muted)] opacity-50 mx-auto" />
                <p className="font-semibold text-[var(--text-secondary)]">
                  {isHindi ? 'बिलिंग शुरू करने के लिए बारकोड स्कैन करें या आइटम चुनें' : 'Scan a barcode or click any item to start billing'}
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Scrollable Cart Items List (< 768px) — shows 4–5 items clearly at once */}
                <div className="md:hidden max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700/70">
                  {cart.map((line) => {
                    const master = (data.items || []).find((m) => m.id === line.itemId);
                    const gross = line.quantity * line.rate;
                    const taxable = gross * (1 - line.discountPercent / 100);
                    const effTax = forceZeroTax ? 0 : (Number(line.taxRate) || 0);
                    const effCess = showCess ? (line.cessPercent || 0) : 0;
                    const net = taxable + (taxable * effTax) / 100 + (taxable * effCess) / 100;
                    const unitRate = line.rate * (1 - line.discountPercent / 100);

                    return (
                      <div
                        key={`mobile-${line.id}`}
                        className="py-2.5 px-2 flex items-center justify-between gap-2 bg-[var(--bg-surface)]"
                      >
                        <div className="min-w-0 flex-1 pr-1">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">
                            {line.itemName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {formatCurrency(unitRate, currency)} × {line.quantity} {line.unit}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="inline-flex items-center hv-input border border-[var(--border-subtle)] rounded-lg overflow-hidden">
                            <button
                              type="button"
                              aria-label={isHindi ? 'मात्रा घटाएं' : 'Decrease quantity'}
                              onClick={() => {
                                const nextQty = line.quantity - 1;
                                setCart((prev) =>
                                  prev
                                    .map((x) => (x.id === line.id ? { ...x, quantity: nextQty } : x))
                                    .filter((x) => x.quantity > 0)
                                );
                                if (nextQty <= 0 && lastScannedLineId === line.id) {
                                  setLastScannedLineId(null);
                                }
                              }}
                              className="w-8 h-8 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] active:scale-95 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="min-w-[26px] text-center text-xs font-mono font-bold text-[var(--text-primary)] tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={isHindi ? 'मात्रा बढ़ाएं' : 'Increase quantity'}
                              onClick={() => {
                                setLastScannedLineId(line.id);
                                if (master && !accountsOnly && negativeStockPolicy === 'BLOCK') {
                                  const avail = getItemStockInGodown(master, activeGodown?.id, godowns);
                                  const totalAfter =
                                    cart
                                      .filter((l) => l.itemId === line.itemId)
                                      .reduce((s, l) => s + (Number(l.quantity) || 0), 0) + 1;
                                  if (totalAfter > avail + 0.0005) {
                                    showBanner(
                                      'err',
                                      isHindi
                                        ? `स्टॉक अवरुद्ध: "${master.name}" केवल ${avail} ${master.unit || 'PCS'} उपलब्ध है।`
                                        : `Stock Blocked: "${master.name}" only has ${avail} ${master.unit || 'PCS'} in stock.`
                                    );
                                    return;
                                  }
                                }
                                setCart((prev) =>
                                  prev.map((x) =>
                                    x.id === line.id ? { ...x, quantity: x.quantity + 1 } : x
                                  )
                                );
                              }}
                              className="w-8 h-8 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] active:scale-95 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="min-w-[60px] text-right font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {formatCurrency(net, currency)}
                          </div>

                          <button
                            type="button"
                            aria-label={isHindi ? 'आइटम हटाएं' : 'Remove item'}
                            onClick={() => {
                              setCart((prev) => prev.filter((x) => x.id !== line.id));
                              if (lastScannedLineId === line.id) {
                                setLastScannedLineId(null);
                              }
                            }}
                            className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 active:scale-95 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop High-Density Table (>= 768px) */}
                <div className="hidden md:block flex-1 min-h-0 overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="sticky top-0 z-10 hv-elevated border-b border-[var(--border-primary)] text-[10px] uppercase font-bold text-[var(--text-muted)]">
                    <tr>
                      <th className="py-1 px-1.5 w-6 text-center">#</th>
                      <th className="py-1 px-1.5 min-w-[120px]">{isHindi ? 'आइटम' : 'Item'}</th>
                      <th className="py-1 px-1 text-center w-20">{isHindi ? 'मात्रा' : 'Qty'}</th>
                      <th className="py-1 px-1 text-right w-16">{isHindi ? 'दर' : 'Rate'}</th>
                      <th className="py-1 px-1 text-right w-11">Disc%</th>
                      <th className="py-1 px-1.5 text-right w-20">GST</th>
                      <th className="py-1 px-1.5 text-right w-20">{isHindi ? 'कुल' : 'Total'}</th>
                      <th className="py-1 px-1 w-6"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-primary)]">
                    {cart.map((line, idx) => {
                      const lineBatches = getSortedItemBatchesFefo(
                        data.itemBatches || [],
                        line.itemId,
                        activeGodown?.id,
                        { includeExpired: true, includeDepleted: false, referenceDate: todayIso }
                      );
                      const master = (data.items || []).find((m) => m.id === line.itemId);
                      const availSerials = getAvailableSerialsForItem(data.serialNumbers, line.itemId);
                      const selSerials = line.serialEntries || [];
                      const showSerialRow = Boolean(
                        serialImeiActive || master?.trackSerialImei || availSerials.length > 0 || selSerials.length > 0
                      );
                      const gross = line.quantity * line.rate;
                      const taxable = gross * (1 - line.discountPercent / 100);
                      const effTax = forceZeroTax ? 0 : (Number(line.taxRate) || 0);
                      const effCess = showCess ? (line.cessPercent || 0) : 0;
                      const lineTaxAmt = (taxable * effTax) / 100;
                      const lineCessAmt = (taxable * effCess) / 100;
                      const net = taxable + lineTaxAmt + lineCessAmt;
                      const isSpotlightLine = lastScannedLine?.id === line.id;

                      return (
                        <tr
                          key={line.id}
                          onClick={() => setLastScannedLineId(line.id)}
                          className={`hover:bg-[var(--hover-surface)] transition ${
                            isSpotlightLine ? 'bg-cyan-500/10' : ''
                          }`}
                        >
                          <td className="py-1 px-1.5 text-center font-mono text-[10px] text-[var(--text-muted)] align-middle">
                            {idx + 1}
                          </td>
                          <td className="py-1 px-1.5 align-middle">
                            <div className="font-bold text-[var(--text-primary)] leading-tight flex items-center gap-1 flex-wrap">
                              <span className="truncate max-w-[170px]">{line.itemName}</span>
                              {line.variantSize && (
                                <span className="hv-pill-amber border text-[9px] font-mono font-black px-1 rounded">
                                  {line.variantSize}
                                </span>
                              )}
                              {line.variantColor && (
                                <span className="hv-pill-cyan border text-[9px] font-bold px-1 rounded">
                                  {line.variantColor}
                                </span>
                              )}
                            </div>
                            {(lineBatches.length > 0 || showSerialRow) && (
                              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                {lineBatches.length > 0 && (
                                  <select
                                    value={line.batchId || ''}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => {
                                      const b = lineBatches.find((x) => x.id === e.target.value);
                                      setCart((prev) =>
                                        prev.map((x) =>
                                          x.id === line.id
                                            ? {
                                                ...x,
                                                batchId: b?.id,
                                                batchNumber: b?.batchNumber,
                                                expiryDate: b?.expiryDate,
                                                mfgDate: b?.mfgDate,
                                                mrp: b?.mrp ?? x.mrp,
                                                barcode: b?.barcode ?? x.barcode,
                                              }
                                            : x
                                        )
                                      );
                                    }}
                                    className="hv-input border border-[var(--border-subtle)] rounded px-1 py-0.5 text-[9px] font-mono max-w-[150px]"
                                  >
                                    <option value="">Batch: Auto</option>
                                    {lineBatches.map((b) => {
                                      const exp = getExpiryStatus(b.expiryDate, todayIso);
                                      return (
                                        <option key={b.id} value={b.id} disabled={exp.bucket === 'EXPIRED'}>
                                          {b.batchNumber} ({b.availableQty}){b.expiryDate ? ` ${b.expiryDate.slice(0, 7)}` : ''}
                                        </option>
                                      );
                                    })}
                                  </select>
                                )}
                                {showSerialRow && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPosSerialLineId(line.id);
                                      setPosSerialSearch('');
                                      setPosSerialError(null);
                                      setPosSerialSelection(line.serialEntries || []);
                                    }}
                                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[9px] font-bold cursor-pointer ${
                                      selSerials.length > 0
                                        ? 'hv-pill-emerald'
                                        : 'bg-violet-600/15 border-violet-500/40 text-violet-500'
                                    }`}
                                  >
                                    <Smartphone className="w-2.5 h-2.5" />
                                    <span>IMEI ({selSerials.length}/{availSerials.length})</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-1 px-1 text-center align-middle">
                            <div className="inline-flex items-center hv-input border border-[var(--border-subtle)] rounded overflow-hidden">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLastScannedLineId(line.id);
                                  setCart((prev) =>
                                    prev
                                      .map((x) =>
                                        x.id === line.id ? { ...x, quantity: x.quantity - 1 } : x
                                      )
                                      .filter((x) => x.quantity > 0)
                                  );
                                }}
                                className="px-1 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] cursor-pointer"
                              >
                                <Minus className="w-2.5 h-2.5" />
                              </button>
                              <input
                                ref={(el) => {
                                  qtyInputRefs.current[line.id] = el;
                                }}
                                type="number"
                                min={0.01}
                                step="any"
                                value={line.quantity}
                                onFocus={() => setLastScannedLineId(line.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === 'Escape') {
                                    e.preventDefault();
                                    focusScanInput();
                                  }
                                }}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  if (master && !accountsOnly && negativeStockPolicy === 'BLOCK') {
                                    const avail = getItemStockInGodown(master, activeGodown?.id, godowns);
                                    const otherQty = cart
                                      .filter((l) => l.itemId === line.itemId && l.id !== line.id)
                                      .reduce((s, l) => s + (Number(l.quantity) || 0), 0);
                                    if (otherQty + val > avail + 0.0005) {
                                      showBanner(
                                        'err',
                                        isHindi
                                          ? `स्टॉक अवरुद्ध: "${master.name}" केवल ${avail} ${master.unit || 'PCS'} उपलब्ध है।`
                                          : `Stock Blocked: "${master.name}" max ${avail} ${master.unit || 'PCS'} available.`
                                      );
                                      return;
                                    }
                                  }
                                  setCart((prev) =>
                                    prev.map((x) => (x.id === line.id ? { ...x, quantity: val } : x))
                                  );
                                }}
                                className="w-9 bg-transparent text-center font-mono font-bold text-[var(--text-primary)] text-[11px] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLastScannedLineId(line.id);
                                  if (master && !accountsOnly && negativeStockPolicy === 'BLOCK') {
                                    const avail = getItemStockInGodown(master, activeGodown?.id, godowns);
                                    const totalAfter = cart
                                      .filter((l) => l.itemId === line.itemId)
                                      .reduce((s, l) => s + (Number(l.quantity) || 0), 0) + 1;
                                    if (totalAfter > avail + 0.0005) {
                                      showBanner(
                                        'err',
                                        isHindi
                                          ? `स्टॉक अवरुद्ध: "${master.name}" केवल ${avail} ${master.unit || 'PCS'} उपलब्ध है।`
                                          : `Stock Blocked: "${master.name}" only has ${avail} ${master.unit || 'PCS'} in stock.`
                                      );
                                      return;
                                    }
                                  }
                                  setCart((prev) =>
                                    prev.map((x) =>
                                      x.id === line.id ? { ...x, quantity: x.quantity + 1 } : x
                                    )
                                  );
                                }}
                                className="px-1 py-0.5 text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] cursor-pointer"
                              >
                                <Plus className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          </td>
                          <td className="py-1 px-1 text-right align-middle">
                            <input
                              ref={(el) => {
                                rateInputRefs.current[line.id] = el;
                              }}
                              type="number"
                              step="0.01"
                              value={line.rate}
                              onFocus={() => setLastScannedLineId(line.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'Escape') {
                                  e.preventDefault();
                                  focusScanInput();
                                }
                              }}
                              onChange={(e) => {
                                const r = parseFloat(e.target.value) || 0;
                                setCart((prev) =>
                                  prev.map((x) => (x.id === line.id ? { ...x, rate: r } : x))
                                );
                              }}
                              className="w-14 hv-input border border-[var(--border-subtle)] rounded px-1 py-0.5 text-right font-mono text-[11px]"
                            />
                          </td>
                          <td className="py-1 px-1 text-right align-middle">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              value={line.discountPercent}
                              onChange={(e) => {
                                const d = Math.min(100, Math.max(0, parseFloat(e.target.value) || 0));
                                setCart((prev) =>
                                  prev.map((x) => (x.id === line.id ? { ...x, discountPercent: d } : x))
                                );
                              }}
                              className="w-10 hv-input border border-[var(--border-subtle)] rounded px-1 py-0.5 text-right font-mono text-amber-500 font-bold text-[11px]"
                            />
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono align-middle tabular-nums">
                            <div className="text-[10px] font-bold text-amber-600 dark:text-amber-300 leading-tight">
                              {effTax}%
                            </div>
                            <div className="text-[9px] text-[var(--text-muted)] leading-tight">
                              {formatCurrency(lineTaxAmt, currency)}
                            </div>
                          </td>
                          <td className="py-1 px-1.5 text-right font-mono font-black text-emerald-500 tabular-nums align-middle">
                            {formatCurrency(net, currency)}
                          </td>
                          <td className="py-1 px-1 text-center align-middle">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCart((prev) => prev.filter((x) => x.id !== line.id));
                                if (lastScannedLineId === line.id) {
                                  setLastScannedLineId(null);
                                }
                              }}
                              className="text-[var(--text-muted)] hover:text-rose-500 p-0.5 rounded transition cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}

            {/* Compact Totals Strip */}
            <div className="shrink-0 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-slate-600 dark:text-slate-300">
                {forceZeroTax && (
                  <span className="font-bold text-amber-700 dark:text-amber-300">
                    {isCompositionCompany ? 'Comp 0%' : 'Tax-Free (Non-GST)'}
                  </span>
                )}
                <span>
                  {isHindi ? 'सब टोटल:' : 'Sub Total:'}{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{formatCurrency(totals.subtotal, currency)}</strong>
                </span>
                {totals.totalDiscount > 0 && (
                  <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                    {isHindi ? 'छूट:' : 'Disc:'}{' '}
                    <strong className="font-mono tabular-nums">-{formatCurrency(totals.totalDiscount, currency)}</strong>
                  </span>
                )}
                {!forceZeroTax && (
                  <span>
                    {totals.isInterState ? 'IGST:' : 'GST (CGST+SGST):'}{' '}
                    <strong className="font-mono tabular-nums text-amber-700 dark:text-amber-300">
                      {formatCurrency(totals.totalTax, currency)}
                    </strong>
                    {!totals.isInterState && totals.totalTax > 0 && (
                      <span className="hidden sm:inline ml-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        ({formatCurrency(totals.cgstAmount, currency)} + {formatCurrency(totals.sgstAmount, currency)})
                      </span>
                    )}
                  </span>
                )}
                {showCess && totals.cessAmount > 0 && (
                  <span className="text-amber-700 dark:text-amber-300 font-semibold">
                    Cess: <strong className="font-mono tabular-nums">{formatCurrency(totals.cessAmount, currency)}</strong>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-slate-900 dark:text-white">
                  {isHindi ? 'नेट टोटल:' : 'Net Total:'}
                </span>
                <span className="text-base font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                  {formatCurrency(totals.grandTotal, currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Ultra-Compact Express Payment & Checkout Card (Always visible on screen) */}
          <div className="shrink-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 shadow-sm space-y-1.5">
            <div className="grid grid-cols-5 gap-1 text-[11px] font-bold">
              {(
                [
                  { id: 'CASH', label: isHindi ? 'नकद' : 'Cash', icon: Banknote },
                  { id: 'UPI', label: 'UPI', icon: Smartphone },
                  { id: 'CARD', label: isHindi ? 'कार्ड' : 'Card', icon: CreditCard },
                  { id: 'SPLIT', label: isHindi ? 'स्प्लिट' : 'Split', icon: Split },
                  { id: 'CREDIT', label: isHindi ? 'उधार' : 'Credit', icon: Clock },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`py-1.5 sm:py-1 px-1 sm:px-1.5 rounded-lg border flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 text-[10px] sm:text-[11px] transition cursor-pointer ${
                      active
                        ? 'bg-indigo-600 border-indigo-500 text-white hv-keep-white shadow'
                        : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="leading-tight">{m.label}</span>
                  </button>
                );
              })}
            </div>

            {paymentMethod === 'CASH' && (
              <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-2 py-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedCashAccountId}
                    onChange={(e) => setSelectedCashAccountId(e.target.value)}
                    className="w-28 hv-input border border-[var(--border-subtle)] rounded px-1.5 py-0.5 text-[10px] font-semibold text-emerald-500"
                  >
                    {(cashLedgers.length > 0 ? cashLedgers : [{ id: 'acc_cash', name: 'Cash in Hand', code: '1010' } as any]).map(acc => (
                      <option key={acc.id} value={acc.id}>{acc.name}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={tenderedCash || ''}
                    onChange={(e) => setTenderedCash(parseFloat(e.target.value) || 0)}
                    placeholder={`₹${totals.grandTotal}`}
                    className="w-20 hv-input border border-[var(--border-subtle)] rounded px-1.5 py-0.5 text-right font-mono font-bold text-[11px]"
                    title={isHindi ? 'प्राप्त नकद' : 'Cash Received'}
                  />
                  <button
                    type="button"
                    onClick={() => setTenderedCash(totals.grandTotal)}
                    className="px-1.5 py-0.5 rounded hv-pill-emerald border font-mono font-bold text-[10px] cursor-pointer"
                  >
                    Exact
                  </button>
                  {(currency === 'INR' ? [50, 100, 500] : [10, 20, 50]).map((den) => (
                    <button
                      key={den}
                      type="button"
                      onClick={() => setTenderedCash((prev) => (prev || 0) + den)}
                      className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-mono text-[10px] cursor-pointer"
                    >
                      +{currencySymbol}{den}
                    </button>
                  ))}
                </div>
                {tenderedCash > 0 && (
                  <div className="font-mono font-black text-amber-500 tabular-nums">
                    {isHindi ? 'वापस:' : 'Chg:'} {formatCurrency(changeDue, currency)}
                  </div>
                )}
              </div>
            )}

            {paymentMethod === 'UPI' && (
              <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-2 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                <select
                  value={selectedBankAccountId}
                  onChange={(e) => setSelectedBankAccountId(e.target.value)}
                  className="w-40 hv-input border border-[var(--border-subtle)] rounded px-1.5 py-0.5 text-[11px] font-semibold text-cyan-500"
                >
                  {(bankLedgers.length > 0 ? bankLedgers : [{ id: 'acc_bank', name: 'Bank Account', code: '1020' } as any]).map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                  ))}
                </select>
                {totals.grandTotal > 0 && currency === 'INR' && Boolean(data.company.upiId?.trim()) ? (
                  <div className="flex items-center gap-2">
                    <div className="bg-white p-0.5 rounded border border-slate-300 shrink-0">
                      <QRCodeSVG value={upiUri} size={36} level="M" />
                    </div>
                    <span className="font-mono text-[10px] text-cyan-500 font-semibold truncate max-w-[140px]">{upiId}</span>
                  </div>
                ) : (
                  <span className="text-[10px] text-[var(--text-muted)]">
                    {isHindi ? 'UPI पेमेंट बैंक में जमा होगा' : 'UPI settlement to selected bank'}
                  </span>
                )}
              </div>
            )}

            {paymentMethod === 'CARD' && (
              <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-2 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                <select
                  value={selectedBankAccountId}
                  onChange={(e) => setSelectedBankAccountId(e.target.value)}
                  className="w-40 hv-input border border-[var(--border-subtle)] rounded px-1.5 py-0.5 text-[11px] font-semibold text-cyan-500"
                >
                  {(bankLedgers.length > 0 ? bankLedgers : [{ id: 'acc_bank', name: 'Bank Account', code: '1020' } as any]).map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                  ))}
                </select>
                <span className="font-mono font-bold text-emerald-500">{formatCurrency(totals.grandTotal, currency)}</span>
              </div>
            )}

            {paymentMethod === 'SPLIT' && (
              <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-2 py-1.5 grid grid-cols-4 gap-1.5 text-[10px]">
                <input
                  type="number"
                  min={0}
                  value={splitCash || ''}
                  onChange={(e) => setSplitCash(parseFloat(e.target.value) || 0)}
                  placeholder="Cash"
                  className="hv-input border border-[var(--border-subtle)] rounded px-1.5 py-0.5 font-mono text-right"
                />
                <input
                  type="number"
                  min={0}
                  value={splitUpi || ''}
                  onChange={(e) => setSplitUpi(parseFloat(e.target.value) || 0)}
                  placeholder="UPI"
                  className="hv-input border border-[var(--border-subtle)] rounded px-1.5 py-0.5 font-mono text-right"
                />
                <input
                  type="number"
                  min={0}
                  value={splitCard || ''}
                  onChange={(e) => setSplitCard(parseFloat(e.target.value) || 0)}
                  placeholder="Card"
                  className="hv-input border border-[var(--border-subtle)] rounded px-1.5 py-0.5 font-mono text-right"
                />
                <select
                  value={selectedBankAccountId}
                  onChange={(e) => setSelectedBankAccountId(e.target.value)}
                  className="hv-input border border-[var(--border-subtle)] rounded px-1 py-0.5 font-semibold text-cyan-500"
                >
                  {(bankLedgers.length > 0 ? bankLedgers : [{ id: 'acc_bank', name: 'Bank', code: '1020' } as any]).map(acc => (
                    <option key={acc.id} value={acc.id}>{acc.name}</option>
                  ))}
                </select>
              </div>
            )}

            {negativeStockPolicy !== 'ALLOW' && negativeStockViolations.length > 0 && (
              <div
                className={`rounded-lg px-2 py-1 border text-[10px] ${
                  negativeStockPolicy === 'BLOCK'
                    ? 'hv-pill-rose font-semibold'
                    : 'hv-pill-amber'
                }`}
              >
                {negativeStockPolicy === 'BLOCK' ? (
                  <div className="truncate">
                    <strong>{isHindi ? 'स्टॉक अवरुद्ध: ' : 'Blocked: '}</strong>
                    {negativeStockViolations.map((v) => `${v.name} (${v.available}/${v.reqQty})`).join(', ')}
                  </div>
                ) : (
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmNegativeStockPos}
                      onChange={(e) => setConfirmNegativeStockPos(e.target.checked)}
                      className="w-3.5 h-3.5 rounded accent-amber-500 shrink-0"
                    />
                    <span className="truncate">
                      <strong>{isHindi ? 'कम स्टॉक: ' : 'Low Stock: '}</strong>
                      {negativeStockViolations.map((v) => `${v.name} (${v.available}/${v.reqQty})`).join(', ')}
                    </span>
                  </label>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={cart.length === 0 || (negativeStockPolicy === 'BLOCK' && negativeStockViolations.length > 0)}
                onClick={() => handleCheckout(false)}
                className="w-full bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] disabled:opacity-40 text-[var(--text-primary)] font-bold py-1.5 px-3 rounded-lg text-xs flex items-center justify-center gap-1.5 border border-[var(--border-subtle)] transition cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>{isHindi ? 'केवल सेव' : 'Save Only'}</span>
              </button>

              <button
                type="button"
                disabled={cart.length === 0 || (negativeStockPolicy === 'BLOCK' && negativeStockViolations.length > 0)}
                onClick={() => handleCheckout(true)}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white hv-keep-white font-extrabold py-1.5 px-3 rounded-lg text-xs flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isHindi ? 'बिल & प्रिंट' : 'Checkout & Print'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Pinned Supersized Checkout Total & Summary Footer */}
      <div className="shrink-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 shadow-sm flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 w-full lg:flex-1 min-w-0">
          <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-2.5 py-1 min-w-0 flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] truncate">
              {isHindi ? 'कुल नग (Pcs)' : 'Total Qty'}
            </span>
            <span className="text-base font-black font-mono tabular-nums text-[var(--text-primary)]">
              {Number.isInteger(totals.totalQty) ? totals.totalQty : totals.totalQty.toFixed(2)}
            </span>
          </div>

          <div className="hv-elevated border border-[var(--border-primary)] rounded-lg px-2.5 py-1 min-w-0 flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1 truncate">
              <Tag className="w-3 h-3 text-emerald-500 shrink-0" />
              <span>{isHindi ? 'बचत (MRP)' : 'Savings'}</span>
            </span>
            <span className="text-base font-black font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(totals.totalMrpSavings, currency)}
            </span>
          </div>

          <div
            onClick={() => {
              if (latestSavedPosInvoice) setSelectedReceiptInv(latestSavedPosInvoice);
            }}
            className={`hv-elevated border border-[var(--border-primary)] rounded-lg px-2.5 py-1 min-w-0 flex items-center justify-between gap-2 ${
              latestSavedPosInvoice ? 'cursor-pointer hover:border-indigo-500/60 transition' : ''
            }`}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1 truncate">
              <Receipt className="w-3 h-3 text-indigo-500 shrink-0" />
              <span>{isHindi ? 'अंतिम बिल' : 'Last Bill'}</span>
            </span>
            {lastInvoiceSummary ? (
              <span className="text-xs font-black font-mono tabular-nums text-indigo-600 dark:text-indigo-300 truncate">
                {lastInvoiceSummary.invoiceNumber} • {formatCurrency(lastInvoiceSummary.grandTotal, currency)}
              </span>
            ) : (
              <span className="text-[11px] font-bold text-[var(--text-muted)]">
                {isHindi ? 'कोई नहीं' : 'None'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 w-full lg:w-auto shrink-0">
          {/* High-Contrast Supersized Grand Total Display Box */}
          <div className="bg-slate-950 text-white border-2 border-emerald-500/80 rounded-xl px-3 sm:px-4 py-1 flex items-center gap-3 shadow">
            <div className="text-left hidden sm:block">
              <div className="text-[9px] font-black uppercase tracking-wider text-slate-400 leading-none">
                {isHindi ? 'कुल देय' : 'Net Total'}
              </div>
              <div className="text-[10px] font-mono text-slate-300 mt-0.5 leading-none">
                {!forceZeroTax && totals.totalTax > 0
                  ? `Sub ${formatCurrency(totals.subtotal - totals.totalDiscount, currency)} + GST ${formatCurrency(totals.totalTax, currency)}`
                  : `${cart.length} ${isHindi ? 'आइटम' : 'items'} • ${paymentMethod}`}
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-emerald-400 leading-none">
              {formatCurrency(totals.grandTotal, currency)}
            </div>
          </div>

          <button
            type="button"
            disabled={cart.length === 0 || (negativeStockPolicy === 'BLOCK' && negativeStockViolations.length > 0)}
            onClick={handleOpenPaymentCheckout}
            className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white hv-keep-white font-black px-4 py-2 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 transition cursor-pointer"
          >
            <Banknote className="w-4 h-4" />
            <span>
              {isHindi ? 'चेकआउट' : 'Checkout & Print'}
              <span className="hidden md:inline"> [F10]</span>
            </span>
          </button>
        </div>
      </div>

      {/* Ultra-Compact Pinned Shortcut Legend Bar */}
      <div className="hidden md:flex shrink-0 hv-surface border border-[var(--border-primary)] rounded-xl px-2.5 py-1 flex-wrap items-center justify-between gap-1.5 text-[11px]">
        <div className="flex items-center gap-1 font-bold text-[var(--text-muted)] uppercase tracking-wider text-[10px]">
          <Keyboard className="w-3 h-3 text-cyan-500" />
          <span>{isHindi ? 'शॉर्टकट:' : 'Shortcuts:'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              scanInputRef.current?.focus();
              scanInputRef.current?.select();
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded hv-elevated border border-[var(--border-primary)] hover:border-cyan-500/60 cursor-pointer transition"
          >
            <kbd className="px-1 rounded bg-slate-900 text-cyan-300 font-mono font-black text-[9px]">F2</kbd>
            <span className="font-semibold text-[var(--text-primary)]">{isHindi ? 'स्कैन' : 'Scan'}</span>
          </button>
          <button
            type="button"
            onClick={handleRepeatLastItem}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded hv-elevated border border-[var(--border-primary)] hover:border-cyan-500/60 cursor-pointer transition"
          >
            <kbd className="px-1 rounded bg-slate-900 text-cyan-300 font-mono font-black text-[9px]">F3</kbd>
            <span className="font-semibold text-[var(--text-primary)]">{isHindi ? 'दोहराएं +1' : 'Repeat (+1)'}</span>
          </button>
          <button
            type="button"
            onClick={handleParkBill}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded hv-elevated border border-[var(--border-primary)] hover:border-amber-500/60 cursor-pointer transition"
          >
            <kbd className="px-1 rounded bg-slate-900 text-amber-300 font-mono font-black text-[9px]">F4</kbd>
            <span className="font-semibold text-[var(--text-primary)]">{isHindi ? 'होल्ड' : 'Hold'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPaymentMethod('CASH');
              setTenderedCash(totals.grandTotal);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded hv-elevated border border-[var(--border-primary)] hover:border-emerald-500/60 cursor-pointer transition"
          >
            <kbd className="px-1 rounded bg-slate-900 text-emerald-300 font-mono font-black text-[9px]">F8</kbd>
            <span className="font-semibold text-[var(--text-primary)]">{isHindi ? 'सटीक कैश' : 'Exact Cash'}</span>
          </button>
          <button
            type="button"
            onClick={handleFocusLastQtyOrRate}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded hv-elevated border border-[var(--border-primary)] hover:border-amber-500/60 cursor-pointer transition"
          >
            <kbd className="px-1 rounded bg-slate-900 text-amber-300 font-mono font-black text-[9px]">F9</kbd>
            <span className="font-semibold text-[var(--text-primary)]">{isHindi ? 'मात्रा/दर' : 'Qty/Rate'}</span>
          </button>
          <button
            type="button"
            onClick={handleOpenPaymentCheckout}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600/15 border border-emerald-500/50 hover:bg-emerald-600/25 cursor-pointer transition"
          >
            <kbd className="px-1 rounded bg-emerald-700 text-white font-mono font-black text-[9px]">F10</kbd>
            <span className="font-extrabold text-emerald-700 dark:text-emerald-300">{isHindi ? 'पेमेंट / चेकआउट' : 'Pay & Print'}</span>
          </button>
        </div>
      </div>

      {/* F10 Express Payment & Checkout Modal */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden my-auto">
            <div className="bg-slate-950 text-white px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-cyan-400">
                  {isHindi ? 'फास्ट काउंटर सेटलमेंट [F10]' : 'Express Counter Payment [F10]'}
                </div>
                <div className="text-sm font-bold text-slate-200 truncate">
                  {selectedParty?.name || (isHindi ? 'वॉक-इन कैश ग्राहक' : 'Walk-In Counter Customer')} • {totals.totalQty} {isHindi ? 'नग' : 'pcs'}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    {isHindi ? 'कुल देय' : 'Payable'}
                  </div>
                  <div className="text-3xl font-black font-mono tabular-nums text-emerald-400">
                    {formatCurrency(totals.grandTotal, currency)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowCheckoutModal(false);
                    focusScanInput();
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-4">
              {totals.totalMrpSavings > 0 && (
                <div className="hv-pill-emerald border rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-between">
                  <span>{isHindi ? 'ग्राहक की कुल बचत (MRP - दर):' : 'Customer Savings (MRP - Rate):'}</span>
                  <span className="font-mono font-black tabular-nums">{formatCurrency(totals.totalMrpSavings, currency)}</span>
                </div>
              )}

              {/* Payment Mode Switcher (Cash / UPI / Card / Split / Credit) */}
              <div className="grid grid-cols-5 gap-1.5 text-[11px] font-bold">
                {(
                  [
                    { id: 'CASH', keyHint: '1', label: isHindi ? 'नकद' : 'Cash', icon: Banknote },
                    { id: 'UPI', keyHint: '2', label: 'UPI', icon: Smartphone },
                    { id: 'CARD', keyHint: '3', label: isHindi ? 'कार्ड' : 'Card', icon: CreditCard },
                    { id: 'SPLIT', keyHint: '4', label: isHindi ? 'स्प्लिट' : 'Split', icon: Split },
                    { id: 'CREDIT', keyHint: '5', label: isHindi ? 'उधार' : 'Credit', icon: Clock },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  const active = paymentMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`py-2.5 px-1.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                        active
                          ? 'bg-indigo-600 border-indigo-500 text-white hv-keep-white shadow'
                          : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{m.label}</span>
                      <span className={`text-[9px] font-mono px-1 rounded ${active ? 'bg-white/20 text-white' : 'text-[var(--text-muted)]'}`}>
                        [{m.keyHint}]
                      </span>
                    </button>
                  );
                })}
              </div>

              {paymentMethod === 'CASH' && (
                <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-semibold text-[var(--text-secondary)]">
                      {isHindi ? 'प्राप्त नकद (Tendered Cash):' : 'Cash Received:'}
                    </label>
                    <input
                      ref={checkoutCashInputRef}
                      type="number"
                      min={0}
                      step="1"
                      value={tenderedCash || ''}
                      onChange={(e) => setTenderedCash(parseFloat(e.target.value) || 0)}
                      placeholder={String(totals.grandTotal)}
                      className="w-36 hv-input border border-emerald-500/50 rounded-lg px-3 py-2 text-right font-mono font-black text-base"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTenderedCash(totals.grandTotal)}
                      className="px-2.5 py-1 rounded-lg hv-pill-emerald border font-mono font-bold text-[11px] cursor-pointer"
                    >
                      Exact [F8] ({currencySymbol}{totals.grandTotal})
                    </button>
                    {(currency === 'INR' ? [50, 100, 500, 2000] : [10, 20, 50, 100]).map((den) => (
                      <button
                        key={den}
                        type="button"
                        onClick={() => setTenderedCash((prev) => (prev || 0) + den)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-mono text-[11px] cursor-pointer"
                      >
                        +{currencySymbol}{den}
                      </button>
                    ))}
                  </div>
                  {tenderedCash > 0 && (
                    <div className="flex items-center justify-between pt-2 border-t border-[var(--border-primary)]">
                      <span className="font-bold text-[var(--text-secondary)]">
                        {isHindi ? 'वापस छुट्टे (Change Due):' : 'Change to Return:'}
                      </span>
                      <span className="font-mono font-black text-lg text-amber-500 tabular-nums">
                        {formatCurrency(changeDue, currency)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {paymentMethod === 'UPI' && (
                <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[var(--text-secondary)] font-semibold">
                      {isHindi ? 'जमा बैंक खाता:' : 'Deposit Bank Account:'}
                    </label>
                    <select
                      value={selectedBankAccountId}
                      onChange={(e) => setSelectedBankAccountId(e.target.value)}
                      className="w-48 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs font-semibold text-cyan-500"
                    >
                      {(bankLedgers.length > 0 ? bankLedgers : [{ id: 'acc_bank', name: 'Bank Account', code: '1020' } as any]).map(acc => (
                        <option key={acc.id} value={acc.id}>{acc.name}</option>
                      ))}
                    </select>
                  </div>
                  {totals.grandTotal > 0 && currency === 'INR' && Boolean(data.company.upiId?.trim()) && (
                    <div className="flex items-center gap-3">
                      <div className="bg-white p-1.5 rounded-lg shrink-0 border border-slate-300">
                        <QRCodeSVG value={upiUri} size={80} level="M" />
                      </div>
                      <div className="space-y-1">
                        <div className="font-bold text-[var(--text-primary)]">
                          {isHindi ? 'UPI QR स्कैन करें' : 'Scan & Pay via UPI'}
                        </div>
                        <div className="font-mono text-[11px] text-cyan-500 font-semibold">{upiId}</div>
                        <div className="font-mono font-black text-emerald-500 text-base">
                          {formatCurrency(totals.grandTotal, currency)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {paymentMethod === 'CARD' && (
                <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[var(--text-secondary)] font-semibold">
                      {isHindi ? 'कार्ड सेटलमेंट बैंक:' : 'Card Settlement Bank:'}
                    </label>
                    <select
                      value={selectedBankAccountId}
                      onChange={(e) => setSelectedBankAccountId(e.target.value)}
                      className="w-48 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs font-semibold text-cyan-500"
                    >
                      {(bankLedgers.length > 0 ? bankLedgers : [{ id: 'acc_bank', name: 'Bank Account', code: '1020' } as any]).map(acc => (
                        <option key={acc.id} value={acc.id}>{acc.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>{isHindi ? 'पूर्ण राशि बैंक खाते में जमा होगी' : 'Full amount settles to selected Bank ledger'}</span>
                    <span className="font-mono font-bold text-emerald-500">{formatCurrency(totals.grandTotal, currency)}</span>
                  </div>
                </div>
              )}

              {paymentMethod === 'SPLIT' && (
                <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5 space-y-2.5 text-xs">
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] text-[var(--text-muted)] font-semibold mb-1">Cash</label>
                      <input
                        type="number"
                        min={0}
                        value={splitCash || ''}
                        onChange={(e) => setSplitCash(parseFloat(e.target.value) || 0)}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono text-right"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--text-muted)] font-semibold mb-1">UPI</label>
                      <input
                        type="number"
                        min={0}
                        value={splitUpi || ''}
                        onChange={(e) => setSplitUpi(parseFloat(e.target.value) || 0)}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono text-right"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--text-muted)] font-semibold mb-1">Card</label>
                      <input
                        type="number"
                        min={0}
                        value={splitCard || ''}
                        onChange={(e) => setSplitCard(parseFloat(e.target.value) || 0)}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 font-mono text-right"
                      />
                    </div>
                  </div>
                </div>
              )}

              {negativeStockPolicy !== 'ALLOW' && negativeStockViolations.length > 0 && (
                <div className={`rounded-xl p-2.5 border text-xs ${negativeStockPolicy === 'BLOCK' ? 'hv-pill-rose font-semibold' : 'hv-pill-amber'}`}>
                  {negativeStockPolicy === 'BLOCK' ? (
                    <div>
                      <strong>{isHindi ? 'स्टॉक अवरुद्ध: ' : 'Stock Blocked: '}</strong>
                      {negativeStockViolations.map((v) => `${v.name} (Avail: ${v.available}, Cart: ${v.reqQty})`).join(', ')}
                    </div>
                  ) : (
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmNegativeStockPos}
                        onChange={(e) => setConfirmNegativeStockPos(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded accent-amber-500 shrink-0"
                      />
                      <span>
                        <strong>{isHindi ? 'कम स्टॉक चेतावनी: ' : 'Low Stock Warning: '}</strong>
                        {negativeStockViolations.map((v) => `${v.name} (${v.available}/${v.reqQty})`).join(', ')}
                      </span>
                    </label>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={cart.length === 0 || (negativeStockPolicy === 'BLOCK' && negativeStockViolations.length > 0)}
                  onClick={() => handleCheckout(false)}
                  className="w-full bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] disabled:opacity-40 text-[var(--text-primary)] font-bold py-3 px-4 rounded-xl text-xs flex items-center justify-center gap-2 border border-[var(--border-subtle)] cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>{isHindi ? 'केवल सेव करें [Shift+↵]' : 'Save Bill Only [Shift+↵]'}</span>
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0 || (negativeStockPolicy === 'BLOCK' && negativeStockViolations.length > 0)}
                  onClick={() => handleCheckout(true)}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white hv-keep-white font-black py-3 px-4 rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isHindi ? 'कन्फर्म & प्रिंट [Enter]' : 'Complete & Print [Enter]'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Camera Scanner Modal */}
      {showCameraModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-[var(--text-primary)] text-sm">
                <Camera className="w-4 h-4 text-cyan-500" />
                <span>{isHindi ? 'कैमरा बारकोड स्कैनर' : 'Camera Barcode Scanner'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCameraFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))}
                  className="text-xs px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] flex items-center gap-1 cursor-pointer"
                  title={isHindi ? 'फ्रंट / बैक कैमरा बदलें' : 'Switch Front / Back Camera'}
                >
                  <SwitchCamera className="w-3.5 h-3.5 text-cyan-500" />
                  <span className="hidden sm:inline">
                    {cameraFacing === 'environment' ? (isHindi ? 'बैक' : 'Rear') : (isHindi ? 'फ्रंट' : 'Front')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCameraModal(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3">
              <div className="bg-black rounded-2xl overflow-hidden aspect-video relative flex items-center justify-center border border-[var(--border-primary)]">
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
                {cameraActive && (
                  <div className="absolute inset-8 border-2 border-cyan-400/70 rounded-xl pointer-events-none" />
                )}
                {!cameraActive && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 text-xs gap-2 bg-slate-950/70">
                    <Camera className="w-7 h-7 text-cyan-400 animate-pulse" />
                    <span>{isHindi ? 'कैमरा चालू हो रहा है...' : 'Starting camera...'}</span>
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="p-3 rounded-xl hv-pill-amber border text-xs space-y-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{cameraError}</span>
                  </div>

                  {cameraErrorKind === 'PERMISSION_DENIED' && (
                    <ol className="list-decimal pl-4 space-y-1 text-[11px] leading-relaxed">
                      <li>
                        {isHindi
                          ? 'ब्राउज़र के एड्रेस बार (ऊपर बाईं ओर 🔒 या कैमरा आइकन) पर क्लिक करें → Camera को "Allow" चुनें।'
                          : 'Click the Lock / Camera icon in your browser address bar → set Camera to "Allow".'}
                      </li>
                      <li>
                        {isHindi
                          ? 'अगर आप प्रीव्यू विंडो के अंदर हैं तो नीचे "नए टैब में खोलें" पर क्लिक करें (वहाँ कैमरा 100% सीधे चलेगा)।'
                          : 'If running inside an embedded preview frame, click "Open in New Tab" below for unrestricted camera access.'}
                      </li>
                      <li>
                        {isHindi
                          ? 'या बिना किसी लाइव परमिशन के नीचे "फोटो से स्कैन करें" बटन से फोन के कैमरे से फोटो खींचकर तुरंत बिल में जोड़ें।'
                          : 'Or tap "Capture Barcode Photo" below to scan straight from your phone camera without live stream permissions.'}
                      </li>
                    </ol>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setCameraRetryKey((k) => k + 1)}
                      className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white hv-keep-white font-extrabold text-[11px] flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'कैमरा पुनः प्रयास करें' : 'Retry Camera'}</span>
                    </button>

                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] font-bold text-[11px] flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-cyan-500" />
                      <span>{isHindi ? 'नए टैब में खोलें' : 'Open in New Tab'}</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Direct Native Camera Photo / Image Upload Scanner (works even when live getUserMedia is blocked) */}
              <input
                ref={photoScanInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleBarcodeImageUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={photoScanBusy}
                onClick={() => photoScanInputRef.current?.click()}
                className="w-full py-2.5 px-3 rounded-xl hv-pill-indigo border hover:opacity-90 font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>
                  {photoScanBusy
                    ? isHindi
                      ? 'फोटो से बारकोड पढ़ा जा रहा है...'
                      : 'Reading barcode from photo...'
                    : isHindi
                    ? '📷 कैमरा फोटो / इमेज से बारकोड स्कैन करें (बिना Permission)'
                    : '📷 Capture / Upload Barcode Photo (Fallback)'}
                </span>
              </button>

              <p className="text-[11px] text-[var(--text-muted)] text-center">
                {isHindi
                  ? 'बारकोड को फ्रेम के बीच रखें। स्कैन होते ही आइटम अपने आप बिल में जुड़ जाएगा (नया बारकोड होने पर जोड़ने की विंडो खुलेगी)।'
                  : 'Center the barcode inside the cyan frame. Items add automatically (unregistered barcodes open Quick Add).'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* POS In-Stock IMEI / Serial Picker Modal */}
      {posSerialLineId && (() => {
        const activeLine = cart.find((l) => l.id === posSerialLineId);
        if (!activeLine) return null;
        const master = (data.items || []).find((m) => m.id === activeLine.itemId);
        const otherLineTokens = new Set<string>();
        cart.forEach((l) => {
          if (l.id === activeLine.id) return;
          (l.serialEntries || []).forEach((se) => extractSerialTokens(se).forEach((t) => otherLineTokens.add(t)));
        });
        const availSerials = getAvailableSerialsForItem(data.serialNumbers, activeLine.itemId).filter(
          (s) => !extractSerialTokens(s).some((t) => otherLineTokens.has(t))
        );
        const q = posSerialSearch.trim().toLowerCase();
        const qNorm = normalizeSerialToken(posSerialSearch);
        const visibleSerials = q
          ? availSerials.filter(
              (s) =>
                extractSerialTokens(s).some((t) => t.includes(qNorm)) ||
                (s.godownName || '').toLowerCase().includes(q)
            )
          : availSerials;
        const selTokens = new Set(posSerialSelection.flatMap((se) => extractSerialTokens(se)));
        const toggleRec = (rec: SerialNumberRecord) => {
          const isPresent = posSerialSelection.some(
            (se) => (se.id && se.id === rec.id) || extractSerialTokens(se).some((t) => extractSerialTokens(rec).includes(t))
          );
          if (isPresent) {
            setPosSerialSelection((prev) =>
              prev.filter(
                (se) => !(se.id && se.id === rec.id) && !extractSerialTokens(se).some((t) => extractSerialTokens(rec).includes(t))
              )
            );
          } else {
            const wMonths = rec.warrantyMonths ?? activeLine.warrantyMonths ?? master?.warrantyMonths;
            setPosSerialSelection((prev) => [
              ...prev,
              {
                id: rec.id,
                imei1: rec.imei1,
                imei2: rec.imei2,
                serialNumber: rec.serialNumber,
                warrantyMonths: wMonths,
                warrantyExpiryDate: computeWarrantyExpiryDate(todayIso, wMonths),
              },
            ]);
          }
        };

        const handlePosScanEnter = () => {
          const clean = normalizeSerialToken(posSerialSearch);
          if (!clean) return;
          if (otherLineTokens.has(clean)) {
            setPosSerialError(`IMEI ${clean} is already used in another cart row.`);
            return;
          }
          const globalMatch = findSerialRecordByCode(clean, data.serialNumbers);
          if (globalMatch && globalMatch.status === 'SOLD') {
            setPosSerialError(`Blocked: IMEI ${clean} was ALREADY SOLD on Invoice #${globalMatch.saleInvoiceNumber}!`);
            return;
          }
          const matchAvail = availSerials.find((s) => extractSerialTokens(s).includes(clean));
          if (!matchAvail) {
            setPosSerialError(`IMEI ${clean} is not in available IN-STOCK units for "${activeLine.itemName}".`);
            return;
          }
          setPosSerialError(null);
          if (!extractSerialTokens(matchAvail).some((t) => selTokens.has(t))) {
            toggleRec(matchAvail);
          }
          setPosSerialSearch('');
        };

        return (
          <div className="fixed inset-0 z-[105] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
            <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
              <div className="hv-elevated px-4 py-3.5 border-b border-[var(--border-primary)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-violet-500" />
                  <div>
                    <div className="font-bold text-sm text-[var(--text-primary)]">
                      {isHindi ? 'इन-स्टॉक IMEI / सीरियल चुनें' : 'Select In-Stock IMEI / Serial'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">{activeLine.itemName}</div>
                  </div>
                </div>
                <button type="button" onClick={() => setPosSerialLineId(null)} className="p-1 cursor-pointer text-[var(--text-muted)]">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-4 space-y-3 overflow-y-auto text-xs flex-1 min-h-0">
                {posSerialError && (
                  <div className="hv-pill-rose border px-3 py-2 rounded-xl font-bold flex items-center justify-between gap-2">
                    <span>{posSerialError}</span>
                    <button type="button" onClick={() => setPosSerialError(null)} className="cursor-pointer">✕</button>
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={posSerialSearch}
                    onChange={(e) => {
                      setPosSerialSearch(e.target.value);
                      setPosSerialError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handlePosScanEnter();
                      }
                    }}
                    placeholder={isHindi ? 'IMEI-1 / IMEI-2 स्कैन करें...' : 'Scan IMEI-1 / IMEI-2 & press Enter...'}
                    className="flex-1 hv-input border border-violet-500/40 rounded-xl px-3 py-2 font-mono font-bold"
                  />
                  <button
                    type="button"
                    onClick={handlePosScanEnter}
                    className="bg-violet-600 text-white hv-keep-white font-bold px-3.5 py-2 rounded-xl cursor-pointer"
                  >
                    Select
                  </button>
                </div>
                <div className="border border-[var(--border-primary)] rounded-xl max-h-60 overflow-y-auto divide-y divide-[var(--border-primary)]">
                  {visibleSerials.length === 0 ? (
                    <div className="py-8 text-center text-[var(--text-muted)]">No IN-STOCK IMEIs available.</div>
                  ) : (
                    visibleSerials.map((rec) => {
                      const isChecked = posSerialSelection.some(
                        (se) => (se.id && se.id === rec.id) || extractSerialTokens(se).some((t) => extractSerialTokens(rec).includes(t))
                      );
                      return (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() => toggleRec(rec)}
                          className={`w-full text-left px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer ${
                            isChecked ? 'bg-violet-500/15' : 'hover:bg-[var(--hover-surface)]'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <div className={`w-4 h-4 rounded border flex items-center justify-center ${
                              isChecked ? 'bg-violet-600 border-violet-600 text-white' : 'border-[var(--border-subtle)]'
                            }`}>
                              {isChecked && <Check className="w-3 h-3" />}
                            </div>
                            <span className="font-mono font-bold text-[var(--text-primary)]">
                              {rec.imei1}{rec.imei2 ? ` / ${rec.imei2}` : ''}
                            </span>
                          </div>
                          <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded-full">IN STOCK</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
              <div className="px-4 py-3 hv-elevated border-t border-[var(--border-primary)] flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--text-secondary)]">Selected: {posSerialSelection.length}</span>
                <button
                  type="button"
                  onClick={() => {
                    setCart((prev) =>
                      prev.map((l) => {
                        if (l.id !== activeLine.id) return l;
                        const wMonths = l.warrantyMonths ?? master?.warrantyMonths;
                        return {
                          ...l,
                          quantity: posSerialSelection.length > 0 ? posSerialSelection.length : l.quantity,
                          warrantyMonths: wMonths,
                          warrantyExpiryDate: computeWarrantyExpiryDate(todayIso, wMonths),
                          serialEntries: posSerialSelection,
                        };
                      })
                    );
                    setPosSerialLineId(null);
                  }}
                  className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white hv-keep-white font-bold text-xs rounded-xl cursor-pointer"
                >
                  Apply ({posSerialSelection.length})
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Quick Add Party & Stock Item Modals */}
      {showQuickParty && onAddParty && (
        <QuickAddPartyModal
          isHindi={isHindi}
          initialType="CUSTOMER"
          onSave={(party) => {
            onAddParty(party);
            setSelectedPartyId(party.id);
            setShowQuickParty(false);
          }}
          onClose={() => setShowQuickParty(false)}
        />
      )}

      {showQuickItem && onAddItem && (
        <QuickAddStockItemModal
          isHindi={isHindi}
          currency={currency}
          gstEnabled={!forceZeroTax}
          cessEnabled={showCess}
          initialBarcode={pendingScanBarcode || undefined}
          initialOpeningStock={pendingScanBarcode ? 1 : undefined}
          defaultGodownId={activeGodown?.id}
          defaultGodownName={activeGodown?.name}
          submitLabel={
            pendingScanBarcode
              ? isHindi
                ? 'आइटम + स्टॉक सेव कर बिल में जोड़ें'
                : 'Save Item + Stock & Add to Bill'
              : undefined
          }
          onSave={(item) => {
            onAddItem(item);
            addItemToCart(item);
            setPendingScanBarcode('');
            setUnmatchedCode('');
            setScanInput('');
            setCatalogSearch('');
            setShowQuickItem(false);
            showBanner(
              'ok',
              isHindi
                ? `✅ "${item.name}" (${item.currentStock} ${item.unit}) स्टॉक में जुड़ा और बिल में शामिल किया गया!`
                : `✅ Added "${item.name}" (+${item.currentStock} ${item.unit} stock) & inserted into POS cart!`
            );
            focusScanInput();
          }}
          onClose={() => {
            setPendingScanBarcode('');
            setShowQuickItem(false);
            focusScanInput();
          }}
        />
      )}

      {/* Recent POS Bills & Receipts Drawer Modal */}
      {showRecentBills && (() => {
        const recentInvoices = [...(data.salesInvoices || [])]
          .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.invoiceNumber || '').localeCompare(a.invoiceNumber || ''))
          .slice(0, 50);
        const totalRecentAmt = recentInvoices.reduce((s, inv) => s + (inv.grandTotal || 0), 0);
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden my-auto">
              <div className="bg-slate-50 dark:bg-slate-900 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="truncate">{isHindi ? 'हालिया POS बिल व रसीदें' : 'Recent POS Bills & Receipts'}</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Showing {recentInvoices.length} bills · Total {formatCurrency(totalRecentAmt, currency)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRecentBills(false)}
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 overflow-auto flex-1">
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-auto max-h-[60vh]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                      <tr className="text-slate-700 dark:text-slate-300 font-semibold">
                        <th className="py-2.5 px-3">Bill / Receipt No.</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Customer</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                      {recentInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                            No POS bills or sales receipts recorded yet.
                          </td>
                        </tr>
                      ) : (
                        recentInvoices.map((inv) => (
                          <tr
                            key={inv.id}
                            onClick={() => setSelectedReceiptInv(inv)}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition"
                          >
                            <td className="py-2.5 px-3 font-mono font-bold text-indigo-700 dark:text-indigo-300 hover:underline">
                              {inv.invoiceNumber}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{inv.date}</td>
                            <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white truncate max-w-[180px]">
                              {inv.partyName || 'Walk-in Cash Customer'}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                inv.status === 'PAID'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60'
                              }`}>
                                {inv.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-300">
                              {formatCurrency(inv.grandTotal || 0, currency)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Receipt / Bill Line-Item Detail Drilldown Modal */}
      {selectedReceiptInv && (
        <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            <div className="bg-slate-50 dark:bg-slate-900 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-slate-900 dark:text-white font-mono truncate">
                  Receipt #{selectedReceiptInv.invoiceNumber}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {selectedReceiptInv.partyName || 'Walk-in Cash Customer'} · {selectedReceiptInv.date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceiptInv(null)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 overflow-y-auto text-xs flex-1">
              <div className="grid grid-cols-3 gap-2 tabular-nums">
                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">Taxable</span>
                  <strong className="font-mono text-slate-900 dark:text-white truncate block">{formatCurrency(selectedReceiptInv.subtotal || 0, currency)}</strong>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">Tax (GST)</span>
                  <strong className="font-mono text-slate-900 dark:text-white truncate block">{formatCurrency(selectedReceiptInv.totalTax || 0, currency)}</strong>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">Grand Total</span>
                  <strong className="font-mono text-emerald-700 dark:text-emerald-300 truncate block">{formatCurrency(selectedReceiptInv.grandTotal || 0, currency)}</strong>
                </div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-auto max-h-60">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                    <tr className="text-slate-700 dark:text-slate-300 font-semibold">
                      <th className="py-2 px-3">Item</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Rate</th>
                      <th className="py-2 px-3 text-right">GST</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                    {(selectedReceiptInv.items || []).map((ln, idx) => (
                      <tr key={ln.id || idx}>
                        <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">{ln.itemName}</td>
                        <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-300">{ln.quantity} {ln.unit}</td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600 dark:text-slate-300">{formatCurrency(ln.rate || 0, currency)}</td>
                        <td className="py-2 px-3 text-right font-mono text-amber-600 dark:text-amber-400">
                          {ln.taxRate || 0}% ({formatCurrency(ln.taxAmount || 0, currency)})
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900 dark:text-white">
                          {formatCurrency(ln.totalAmount ?? (ln as InvoiceItem & { amount?: number }).amount ?? 0, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {selectedReceiptInv.notes && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5">
                  {selectedReceiptInv.notes}
                </p>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceiptInv(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
