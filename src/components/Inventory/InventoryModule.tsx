import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  Package, 
  Plus, 
  Search, 
  Trash2, 
  Edit3, 
  Tag, 
  Printer, 
  PlusCircle, 
  AlertTriangle, 
  TrendingUp, 
  TrendingDown, 
  Boxes, 
  Layers, 
  History, 
  FileSpreadsheet, 
  Filter, 
  ArrowUpDown, 
  CheckCircle2, 
  X, 
  SlidersHorizontal, 
  ShoppingBag, 
  Receipt, 
  Sparkles, 
  Warehouse, 
  RotateCcw, 
  Download, 
  ShieldAlert, 
  HelpCircle,
  Eye,
  Percent,
  Barcode,
  ArrowRightLeft,
  Calendar,
  Clock,
  ScanBarcode,
  MapPin,
  Smartphone,
  ShieldCheck,
  Check,
  Copy,
  Shirt,
  Palette,
  LayoutGrid,
  Gem,
  Factory,
  Play,
  FileText,
  ChevronDown
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';
import { AppData, ItemMaster, Currency, StockAdjustmentRecord, UserRole, Godown, GodownType, ItemBatch, StockTransfer, StockTransferLine, SerialImeiEntry, SerialNumberRecord, FoodDietaryType, MenuPortionOption, JewelleryMetalType, MakingChargeType, BomRecipe, BomMaterialLine, ProductionBatchRecord, ProductionBatchExecutionPayload, SalesInvoice, PurchaseInvoice, DebitCreditNote } from '../../types';
import { PurchasePrintModal } from '../Purchases/PurchasePrintModal';
import { formatCurrency } from '../../utils/storage';
import { getRolePermissions, normalizeUserRole, RolePermissions } from '../../utils/rbac';
import { resolveCompanyTaxProfile, getCurrencySymbol } from '../../utils/companyProfile';
import { printStockLedger, printInventoryValuationReport, printDomElement } from '../../utils/printReport';
import { exportItemsCSV, exportInventoryValuationCSV } from '../../utils/exportHelpers';
import { STANDARD_UNITS, getCustomUnits, saveCustomUnit, searchHsnDirectory, HsnItem } from '../../data/hsnDirectory';
import { 
  calculateInventoryValuationReport, 
  getItemStockMovements, 
  ValuationMethod, 
  ItemValuationDetail, 
  StockMovementEntry 
} from '../../utils/inventoryValuation';
import {
  calculatePeriodStockSummary,
  getDefaultStockPeriodSelection,
  PeriodStockItemRow,
  resolveStockPeriod,
  StockPeriodSelection,
} from '../../utils/stockPeriodSummary';
import { StockPeriodFilterBar } from '../Common/StockPeriodFilterBar';
import { PeriodStockMovementModal } from '../Common/PeriodStockMovementModal';
import {
  ensureGodowns,
  resolveDefaultGodownId,
  generateEan13Barcode,
  resolveUniqueItemBarcode,
  getExpiryStatus,
  getBatchSummaryStats,
  getItemStockInGodown,
  getSortedItemBatchesFefo,
  computeBatchStatus,
} from '../../utils/inventoryBatches';
import {
  normalizeSerialToken,
  getWarrantyStatus,
  findSerialRecordByCode,
  searchSerialRecords,
  validateSerialEntriesNoDuplicates,
  reconcileOpeningSerialsForItem,
} from '../../utils/serialImei';
import {
  APPAREL_SIZE_CHIPS,
  FOOTWEAR_SIZE_CHIPS,
  ALL_QUICK_SIZE_CHIPS,
  COMMON_COLOR_CHIPS,
  buildVariantSkuCode,
  generateVariantBarcode,
  buildVariantMatrixGroups,
} from '../../utils/garmentVariants';
import { BarcodeSvg, BarcodePrintModal, BarcodeLabelTarget } from '../Common/BarcodeSvg';
import { findStockSmartMergeClusters, executeStockSmartMerge } from '../../utils/stockDeduplicator';
import { StockSmartMergeModal } from './StockSmartMergeModal';
import { AppConfiguration, generateNextItemCode, loadAppConfig } from '../../utils/appConfig';
import {
  JEWELLERY_METAL_TYPES,
  JEWELLERY_PURITY_PRESETS,
  computeNetWeightGrams,
  sanitizeHuidNumber,
} from '../../utils/jewelleryHelpers';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';

const DEFAULT_SAMPLE_BOMS: BomRecipe[] = [
  {
    id: 'bom_sample_01',
    name: 'Cotton Round-Neck T-Shirt (Batch of 50)',
    finishedItemId: '',
    finishedItemName: 'Cotton T-Shirt Bio-Wash (Finished Good)',
    finishedItemCode: 'FG-TSHIRT-50',
    outputQuantity: 50,
    unit: 'PCS',
    laborCostPerUnit: 25,
    overheadCostPerUnit: 10,
    notes: 'Standard 180 GSM Single Jersey Combed Cotton. Dyeing & stitching included.',
    createdAt: new Date().toISOString(),
    materials: [
      {
        itemId: 'raw_01',
        itemName: '180 GSM Cotton Single Jersey Fabric (Grey)',
        quantityPerUnit: 0.25,
        unit: 'KG',
        wastePercentage: 3,
        unitCost: 320
      },
      {
        itemId: 'raw_02',
        itemName: '1x1 Cotton Rib Neck Collar Fabric',
        quantityPerUnit: 0.03,
        unit: 'KG',
        wastePercentage: 2,
        unitCost: 380
      },
      {
        itemId: 'raw_03',
        itemName: 'Polyester Sewing Thread Spool (40/2)',
        quantityPerUnit: 0.02,
        unit: 'PCS',
        wastePercentage: 0,
        unitCost: 65
      },
      {
        itemId: 'raw_04',
        itemName: 'Brand Woven Neck Label & Wash Care Label',
        quantityPerUnit: 1,
        unit: 'PCS',
        wastePercentage: 1,
        unitCost: 2.5
      },
      {
        itemId: 'raw_05',
        itemName: 'Bio-Degradable Polybag Outer Packaging',
        quantityPerUnit: 1,
        unit: 'PCS',
        wastePercentage: 0,
        unitCost: 3.5
      }
    ]
  }
];

const DEFAULT_SAMPLE_BATCHES: ProductionBatchRecord[] = [
  {
    id: 'batch_sample_01',
    batchNumber: 'MFG-2026-001',
    recipeId: 'bom_sample_01',
    finishedItemId: '',
    finishedItemName: 'Cotton T-Shirt Bio-Wash (Finished Good)',
    producedQuantity: 50,
    unit: 'PCS',
    godownId: 'main',
    godownName: 'Main Godown',
    date: new Date().toISOString().split('T')[0],
    rawMaterialCost: 4970,
    additionalCost: 1750,
    totalProductionCost: 6720,
    unitCost: 134.40,
    status: 'COMPLETED',
    notes: 'First test production batch completed successfully.',
    consumedMaterials: [
      { itemId: 'raw_01', itemName: '180 GSM Cotton Single Jersey Fabric (Grey)', consumedQty: 12.88, unit: 'KG', rate: 320, amount: 4121.6 },
      { itemId: 'raw_02', itemName: '1x1 Cotton Rib Neck Collar Fabric', consumedQty: 1.53, unit: 'KG', rate: 380, amount: 581.4 },
      { itemId: 'raw_03', itemName: 'Polyester Sewing Thread Spool (40/2)', consumedQty: 1, unit: 'PCS', rate: 65, amount: 65 },
      { itemId: 'raw_04', itemName: 'Brand Woven Neck Label & Wash Care Label', consumedQty: 50.5, unit: 'PCS', rate: 2.5, amount: 126.25 },
      { itemId: 'raw_05', itemName: 'Bio-Degradable Polybag Outer Packaging', consumedQty: 50, unit: 'PCS', rate: 3.5, amount: 175 }
    ]
  }
];

interface InventoryModuleProps {
  data: AppData;
  isHindi: boolean;
  appConfig?: AppConfiguration;
  initialSubTab?: 'items' | 'godowns' | 'batches' | 'serials' | 'expiry_alerts' | 'adjustments' | 'valuation' | 'transfers' | 'variant_matrix' | 'production_bom';
  openManufacturingJournalSignal?: number;
  onAddItem: (item: ItemMaster) => void;
  onUpdateItem?: (item: ItemMaster) => void;
  onDeleteItem: (id: string) => void;
  onStockAdjustment?: (itemId: string, newQuantity: number, reason: string, notes?: string, godownId?: string) => void;
  onBatchStockAdjustment?: (adjustments: Array<{ itemId: string; newQuantity: number; reason: string; notes?: string; godownId?: string }>) => void;
  onExecuteProductionBatch?: (payload: ProductionBatchExecutionPayload) => void;
  onSaveGodowns?: (godowns: Godown[]) => void;
  onSaveBatch?: (batch: ItemBatch) => void;
  onDeleteBatch?: (batchId: string) => void;
  onWriteOffBatch?: (batchId: string) => void;
  onExecuteStockTransfer?: (transfer: StockTransfer) => { ok: boolean; error?: string } | void;
  onOpenBarcodePos?: () => void;
  onNavigateToPurchases?: () => void;
  onNavigateToSales?: () => void;
  onOpenInvoice?: (invoice: SalesInvoice) => void;
  onOpenPurchaseBill?: (bill: PurchaseInvoice) => void;
  onOpenDebitCreditNote?: (note: DebitCreditNote) => void;
  onOpenPartyLedger?: (partyNameOrId: string) => void;
  initialSearchQuery?: string;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  onUpdateAppData?: (nextData: AppData) => void;
}

export const InventoryModule: React.FC<InventoryModuleProps> = ({
  data,
  isHindi,
  appConfig: appConfigProp,
  initialSubTab,
  openManufacturingJournalSignal = 0,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onStockAdjustment,
  onBatchStockAdjustment,
  onExecuteProductionBatch,
  onSaveGodowns,
  onSaveBatch,
  onDeleteBatch,
  onWriteOffBatch,
  onExecuteStockTransfer,
  onOpenBarcodePos,
  onNavigateToPurchases,
  onNavigateToSales,
  onOpenInvoice,
  onOpenPurchaseBill,
  onOpenDebitCreditNote,
  onOpenPartyLedger,
  initialSearchQuery = '',
  activeUserRole,
  permissions,
  onUpdateAppData
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const currency = data.company.currency;
  const currencySymbol = getCurrencySymbol(currency);
  const taxProfile = resolveCompanyTaxProfile(data.company);
  const showCessCol = taxProfile.isRegularGst && taxProfile.cessEnabled;
  const [localAppConfig, setLocalAppConfig] = useState<AppConfiguration>(() => loadAppConfig());
  useEffect(() => {
    const handleCfgSync = () => setLocalAppConfig(loadAppConfig());
    window.addEventListener('sna_config_updated', handleCfgSync);
    return () => window.removeEventListener('sna_config_updated', handleCfgSync);
  }, []);
  const appConfig = appConfigProp || localAppConfig;

  const showMedicalFields = Boolean(appConfig.enableBatchExpiry);
  const isMedicalMode =
    showMedicalFields &&
    (appConfig.industryPreset === 'MEDICAL_PHARMACY' || Boolean(appConfig.enableDoctorPatientFields));
  const showSerialImeiFields = Boolean(appConfig.enableSerialImei);
  const showVariantFields = Boolean(appConfig.enableSizeColorVariants);
  const showHospitalityFields =
    appConfig.industryPreset === 'RESTAURANT_CAFE' ||
    Boolean(appConfig.enableRestaurantKotPos) ||
    Boolean(appConfig.enableHotelRoomBooking) ||
    data.company.businessType === 'RESTAURANT';
  const showJewelleryFields = Boolean(appConfig.enableJewelleryFields);
  const showManufacturingFields = Boolean(appConfig.enableManufacturing);
  const variantFeaturesActive = showVariantFields;

  const godowns = useMemo(() => {
    const raw = ensureGodowns(data.godowns);
    return Array.from(new Map(raw.map((g) => [g.id, g])).values());
  }, [data.godowns]);
  const batches = useMemo(() => data.itemBatches || [], [data.itemBatches]);
  const serialRecords = useMemo(() => data.serialNumbers || [], [data.serialNumbers]);
  const transfers = useMemo(() => data.stockTransfers || [], [data.stockTransfers]);
  const batchStats = useMemo(() => getBatchSummaryStats(batches), [batches]);

  const inStockSerialCountByItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of serialRecords) {
      if (s.status === 'IN_STOCK') {
        map.set(s.itemId, (map.get(s.itemId) || 0) + 1);
      }
    }
    return map;
  }, [serialRecords]);

  const serialStats = useMemo(() => {
    let inStock = 0;
    let sold = 0;
    let activeWarranty = 0;
    for (const s of serialRecords) {
      if (s.status === 'SOLD') {
        sold++;
        const ws = getWarrantyStatus(s.warrantyExpiryDate, s.warrantyMonths);
        if (ws.status === 'ACTIVE' || ws.status === 'EXPIRING_SOON') activeWarranty++;
      } else {
        inStock++;
      }
    }
    return { total: serialRecords.length, inStock, sold, activeWarranty };
  }, [serialRecords]);

  const expiryAlertCounts = useMemo(() => {
    let expired = 0;
    let d30 = 0;
    let d60 = 0;
    let d90 = 0;
    let returnValue = 0;
    for (const b of batches) {
      const qty = Number(b.availableQty) || 0;
      if (qty <= 0 || b.status === 'WRITTEN_OFF') continue;
      const exp = getExpiryStatus(b.expiryDate);
      if (exp.daysRemaining === null) continue;
      if (exp.daysRemaining < 0) {
        expired++;
        returnValue += qty * (Number(b.purchaseRate) || 0);
      } else {
        if (exp.daysRemaining <= 30) d30++;
        if (exp.daysRemaining <= 60) d60++;
        if (exp.daysRemaining <= 90) {
          d90++;
          returnValue += qty * (Number(b.purchaseRate) || 0);
        }
      }
    }
    return { expired, d30, d60, d90, totalAlerts: expired + d90, returnValue: Math.round(returnValue * 100) / 100 };
  }, [batches]);

  const negativeStockItems = useMemo(
    () => (data.items || []).filter((it) => Number(it.currentStock || 0) < 0),
    [data.items]
  );

  // Active Sub-tab in Inventory Module
  type InventorySubTab = 'items' | 'batches' | 'expiry_alerts' | 'serials' | 'variant_matrix' | 'production_bom' | 'godowns' | 'reorder' | 'valuation' | 'movements' | 'adjustments';
  const normalizeInitialSubTab = (): InventorySubTab => {
    if (initialSubTab === 'production_bom' && showManufacturingFields) return 'production_bom';
    if (initialSubTab === 'batches' && showMedicalFields) return 'batches';
    if (initialSubTab === 'expiry_alerts' && showMedicalFields) return 'expiry_alerts';
    if (initialSubTab === 'serials' && showSerialImeiFields) return 'serials';
    if (initialSubTab === 'variant_matrix' && variantFeaturesActive) return 'variant_matrix';
    if (initialSubTab && initialSubTab !== 'transfers' && initialSubTab !== 'production_bom' && initialSubTab !== 'batches' && initialSubTab !== 'expiry_alerts' && initialSubTab !== 'serials' && initialSubTab !== 'variant_matrix') {
      return initialSubTab;
    }
    return 'items';
  };
  const [activeSubTab, setActiveSubTab] = useState<InventorySubTab>(normalizeInitialSubTab);
  const [expiryAlertWindow, setExpiryAlertWindow] = useState<'ALL_ALERTS' | 'EXPIRED' | '30' | '60' | '90'>('ALL_ALERTS');

  useEffect(() => {
    if (initialSubTab === 'production_bom' && showManufacturingFields) {
      setActiveSubTab('production_bom');
    } else if (!initialSubTab && activeSubTab === 'production_bom') {
      setActiveSubTab('items');
    }
  }, [initialSubTab, showManufacturingFields]);

  useEffect(() => {
    if (
      (activeSubTab === 'batches' && !showMedicalFields) ||
      (activeSubTab === 'expiry_alerts' && !showMedicalFields) ||
      (activeSubTab === 'serials' && !showSerialImeiFields) ||
      (activeSubTab === 'variant_matrix' && !variantFeaturesActive) ||
      (activeSubTab === 'production_bom' && !showManufacturingFields)
    ) {
      setActiveSubTab('items');
    }
  }, [activeSubTab, showMedicalFields, showSerialImeiFields, variantFeaturesActive, showManufacturingFields]);

  // Search & Filter States
  const [search, setSearch] = useState(initialSearchQuery);
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [stockStatusFilter, setStockStatusFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NEGATIVE_STOCK'>('ALL');
  const [valuationMethod, setValuationMethod] = useState<ValuationMethod>('WAC');
  const [valCategoryFilter, setValCategoryFilter] = useState<string>('ALL');
  const [stockPeriodSelection, setStockPeriodSelection] = useState<StockPeriodSelection>(() =>
    getDefaultStockPeriodSelection('MONTHLY', data.company?.financialYearStart)
  );
  const [periodDrilldownRow, setPeriodDrilldownRow] = useState<PeriodStockItemRow | null>(null);
  const [matrixSearch, setMatrixSearch] = useState('');
  const [matrixBrandFilter, setMatrixBrandFilter] = useState('ALL');

  // Selected item for Ledger / Movements view
  const [selectedLedgerItemId, setSelectedLedgerItemId] = useState<string>(() => data.items[0]?.id || '');
  const [showItemLedgerModal, setShowItemLedgerModal] = useState<ItemMaster | null>(null);
  const [openActionMenu, setOpenActionMenu] = useState<{
    item: ItemMaster;
    top: number;
    bottom: number;
    right: number;
    openUpward: boolean;
    barcodeVal: string;
    godownName: string;
  } | null>(null);
  const [viewingPurchaseBill, setViewingPurchaseBill] = useState<PurchaseInvoice | null>(null);

  useEffect(() => {
    if (!openActionMenu) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-inv-actions-menu="true"]')) {
        setOpenActionMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenActionMenu(null);
    };
    const handleScroll = () => setOpenActionMenu(null);
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [openActionMenu]);

  // Modals
  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [showStockSmartMergeModal, setShowStockSmartMergeModal] = useState(false);
  const stockMergeClusters = useMemo(() => findStockSmartMergeClusters(data), [data]);
  const [editingItem, setEditingItem] = useState<ItemMaster | null>(null);
  const [deleteConfirmItem, setDeleteConfirmItem] = useState<ItemMaster | null>(null);
  const [quickAdjustItem, setQuickAdjustItem] = useState<ItemMaster | null>(null);
  const [itemFormError, setItemFormError] = useState<string | null>(null);
  const [barcodePrintTarget, setBarcodePrintTarget] = useState<BarcodeLabelTarget | null>(null);
  const [batchBarcodeTargets, setBatchBarcodeTargets] = useState<BarcodeLabelTarget[] | null>(null);

  // Bulk Size x Color Matrix Generator States
  const [showMatrixGeneratorModal, setShowMatrixGeneratorModal] = useState(false);
  const [mxBaseName, setMxBaseName] = useState('');
  const [mxBrand, setMxBrand] = useState('');
  const [mxArticleNo, setMxArticleNo] = useState('');
  const [mxFabric, setMxFabric] = useState('');
  const [mxCategory, setMxCategory] = useState('Textiles & Garments');
  const [mxUnit, setMxUnit] = useState('PCS');
  const [mxHsn, setMxHsn] = useState('6205');
  const [mxTaxRate, setMxTaxRate] = useState<number>(5);
  const [mxPurchasePrice, setMxPurchasePrice] = useState<number>(0);
  const [mxSalesPrice, setMxSalesPrice] = useState<number>(0);
  const [mxMrp, setMxMrp] = useState<number>(0);
  const [mxDefaultQty, setMxDefaultQty] = useState<number>(5);
  const [mxSelectedSizes, setMxSelectedSizes] = useState<string[]>(['S', 'M', 'L', 'XL']);
  const [mxSelectedColors, setMxSelectedColors] = useState<string[]>(['Black', 'Blue']);
  const [mxCustomSize, setMxCustomSize] = useState('');
  const [mxCustomColor, setMxCustomColor] = useState('');
  const [mxCellStocks, setMxCellStocks] = useState<Record<string, number>>({});
  const [mxError, setMxError] = useState<string | null>(null);

  // One-Click IMEI / Serial Lookup States
  const [showSerialLookupModal, setShowSerialLookupModal] = useState(false);
  const [serialLookupQuery, setSerialLookupQuery] = useState('');
  const [serialLookupStatusFilter, setSerialLookupStatusFilter] = useState<'ALL' | 'IN_STOCK' | 'SOLD'>('ALL');
  const [selectedSerialRecord, setSelectedSerialRecord] = useState<SerialNumberRecord | null>(null);
  const [copiedSerialToken, setCopiedSerialToken] = useState<string | null>(null);

  // Quick Adjust Form State
  const [adjustNewQty, setAdjustNewQty] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState<string>('Physical Count Discrepancy');
  const [adjustNotes, setAdjustNotes] = useState<string>('');
  const [adjustGodownId, setAdjustGodownId] = useState<string>(() => resolveDefaultGodownId(data.godowns));

  // Dedicated Stock Adjustment Center State (Negative Stock Clearance + Single Item + Comments Log)
  const [negSelectedIds, setNegSelectedIds] = useState<Record<string, boolean>>({});
  const [negTargetQtys, setNegTargetQtys] = useState<Record<string, number>>({});
  const [negBatchReason, setNegBatchReason] = useState<string>('Negative Stock Clearance');
  const [negBatchComment, setNegBatchComment] = useState<string>('');
  const [negBatchNotice, setNegBatchNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [singleAdjSearch, setSingleAdjSearch] = useState<string>('');
  const [singleAdjItemId, setSingleAdjItemId] = useState<string>(() => negativeStockItems[0]?.id || data.items[0]?.id || '');
  const [singleAdjGodownId, setSingleAdjGodownId] = useState<string>(() => resolveDefaultGodownId(data.godowns));
  const [singleAdjMode, setSingleAdjMode] = useState<'SET_FINAL' | 'DELTA'>('SET_FINAL');
  const [singleAdjQtyInput, setSingleAdjQtyInput] = useState<number>(0);
  const [singleAdjReason, setSingleAdjReason] = useState<string>('Physical Count Discrepancy');
  const [singleAdjComment, setSingleAdjComment] = useState<string>('');
  const [singleAdjNotice, setSingleAdjNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [adjHistorySearch, setAdjHistorySearch] = useState<string>('');

  // Keep negative stock selection initialized for newly surfaced negative stock items
  useEffect(() => {
    setNegSelectedIds((prev) => {
      const next = { ...prev };
      negativeStockItems.forEach((it) => {
        if (next[it.id] === undefined) next[it.id] = true;
      });
      return next;
    });
    setNegTargetQtys((prev) => {
      const next = { ...prev };
      negativeStockItems.forEach((it) => {
        if (next[it.id] === undefined) next[it.id] = 0;
      });
      return next;
    });
  }, [negativeStockItems]);

  // Ensure selected single item stays valid
  useEffect(() => {
    if (!singleAdjItemId || !data.items.some((i) => i.id === singleAdjItemId)) {
      const fallback = negativeStockItems[0] || data.items[0];
      if (fallback) {
        setSingleAdjItemId(fallback.id);
        setSingleAdjGodownId(fallback.defaultGodownId || resolveDefaultGodownId(godowns));
        setSingleAdjQtyInput(Number(fallback.currentStock || 0) < 0 ? 0 : Number(fallback.currentStock || 0));
      }
    }
  }, [data.items, negativeStockItems, singleAdjItemId, godowns]);

  // Production & BOM States
  const [bomRecipes, setBomRecipes] = useState<BomRecipe[]>(() => {
    if (data.bomRecipes && data.bomRecipes.length > 0) return data.bomRecipes;
    try {
      const saved = localStorage.getItem('hisabveda_bom_recipes_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_SAMPLE_BOMS;
  });

  const [productionBatches, setProductionBatches] = useState<ProductionBatchRecord[]>(() => {
    if (data.productionBatches && data.productionBatches.length > 0) return data.productionBatches;
    try {
      const saved = localStorage.getItem('hisabveda_production_batches_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_SAMPLE_BATCHES;
  });

  const [bomSubView, setBomSubView] = useState<'recipes' | 'history'>('recipes');
  const [bomSearch, setBomSearch] = useState('');
  const [showCreateBomModal, setShowCreateBomModal] = useState(false);
  const [editingBomRecipe, setEditingBomRecipe] = useState<BomRecipe | null>(null);
  const [showRunBatchModal, setShowRunBatchModal] = useState<BomRecipe | null>(null);
  const [viewingBatchRecord, setViewingBatchRecord] = useState<ProductionBatchRecord | null>(null);
  const [deleteConfirmRecipe, setDeleteConfirmRecipe] = useState<BomRecipe | null>(null);

  useEffect(() => {
    if (Array.isArray(data.bomRecipes)) {
      setBomRecipes(data.bomRecipes);
    }
  }, [data.bomRecipes]);

  useEffect(() => {
    if (Array.isArray(data.productionBatches)) {
      setProductionBatches(data.productionBatches);
    }
  }, [data.productionBatches]);

  // Form states for Create/Edit BOM
  const [bomFormName, setBomFormName] = useState('');
  const [bomFormFinishedItemId, setBomFormFinishedItemId] = useState('');
  const [bomFormOutputQty, setBomFormOutputQty] = useState<number>(50);
  const [bomFormUnit, setBomFormUnit] = useState('PCS');
  const [bomFormLines, setBomFormLines] = useState<BomMaterialLine[]>([]);
  const [bomFormLaborCost, setBomFormLaborCost] = useState<number>(0);
  const [bomFormElectricityCost, setBomFormElectricityCost] = useState<number>(0);
  const [bomFormPackagingCost, setBomFormPackagingCost] = useState<number>(0);
  const [bomFormOverheadCost, setBomFormOverheadCost] = useState<number>(0);
  const [bomFormNotes, setBomFormNotes] = useState('');
  const [bomFormError, setBomFormError] = useState<string | null>(null);

  // Form states for Running Production Batch (Manufacturing Journal)
  const [runBatchNo, setRunBatchNo] = useState('');
  const [runBatchDate, setRunBatchDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [runBatchOutputQty, setRunBatchOutputQty] = useState<number>(50);
  const [runBatchSourceGodownId, setRunBatchSourceGodownId] = useState('');
  const [runBatchTargetGodownId, setRunBatchTargetGodownId] = useState('');
  const [runBatchLabourCostTotal, setRunBatchLabourCostTotal] = useState<number>(0);
  const [runBatchElectricityCostTotal, setRunBatchElectricityCostTotal] = useState<number>(0);
  const [runBatchPackagingCostTotal, setRunBatchPackagingCostTotal] = useState<number>(0);
  const [runBatchOtherOverheadTotal, setRunBatchOtherOverheadTotal] = useState<number>(0);
  const [runBatchNotes, setRunBatchNotes] = useState('');
  const lastMfgSignalRef = React.useRef<number>(openManufacturingJournalSignal);

  // Keyboard shortcuts: Alt+1..7 sub-tabs, F2 opens Stock Adjustment, Escape closes active inventory modal
  useEffect(() => {
    const subTabsOrder: Array<'items' | 'reorder' | 'valuation' | 'movements' | 'batches' | 'godowns' | 'adjustments'> = [
      'items', 'reorder', 'valuation', 'movements', 'batches', 'godowns', 'adjustments'
    ];
    const handleSubTab = (ev: Event) => {
      const idx = (ev as CustomEvent<{ index: number }>).detail?.index;
      if (typeof idx === 'number' && idx >= 1 && idx <= subTabsOrder.length) {
        setActiveSubTab(subTabsOrder[idx - 1]);
      }
    };
    const handleOpenPeriodOrAdjust = () => {
      setActiveSubTab('adjustments');
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (quickAdjustItem) setQuickAdjustItem(null);
        else if (showSerialLookupModal) setShowSerialLookupModal(false);
        else if (showAddEditModal) setShowAddEditModal(false);
        else if (deleteConfirmItem) setDeleteConfirmItem(null);
        else if (showItemLedgerModal) setShowItemLedgerModal(null);
        else if (barcodePrintTarget) setBarcodePrintTarget(null);
        else if (showCreateBomModal) { setShowCreateBomModal(false); setEditingBomRecipe(null); }
        else if (showRunBatchModal) setShowRunBatchModal(null);
        else if (viewingBatchRecord) setViewingBatchRecord(null);
        else if (deleteConfirmRecipe) setDeleteConfirmRecipe(null);
      }
    };
    window.addEventListener('hisabveda:subtab', handleSubTab);
    window.addEventListener('hisabveda:open-period', handleOpenPeriodOrAdjust);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('hisabveda:subtab', handleSubTab);
      window.removeEventListener('hisabveda:open-period', handleOpenPeriodOrAdjust);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [quickAdjustItem, showSerialLookupModal, showAddEditModal, deleteConfirmItem, showItemLedgerModal, barcodePrintTarget, showCreateBomModal, showRunBatchModal, viewingBatchRecord, deleteConfirmRecipe]);

  const saveBomRecipes = (newRecipes: BomRecipe[]) => {
    setBomRecipes(newRecipes);
    try {
      localStorage.setItem('hisabveda_bom_recipes_v1', JSON.stringify(newRecipes));
    } catch {}
    if (onUpdateAppData) {
      onUpdateAppData({ ...data, bomRecipes: newRecipes });
    } else {
      data.bomRecipes = newRecipes;
    }
  };

  const saveProductionBatches = (newBatches: ProductionBatchRecord[]) => {
    setProductionBatches(newBatches);
    try {
      localStorage.setItem('hisabveda_production_batches_v1', JSON.stringify(newBatches));
    } catch {}
    if (onUpdateAppData) {
      onUpdateAppData({ ...data, productionBatches: newBatches });
    } else {
      data.productionBatches = newBatches;
    }
  };

  const handleOpenCreateBomModal = (recipe?: BomRecipe, prefillFinishedItem?: ItemMaster) => {
    if (recipe) {
      setEditingBomRecipe(recipe);
      setBomFormName(recipe.name);
      setBomFormFinishedItemId(recipe.finishedItemId);
      setBomFormOutputQty(recipe.outputQuantity || 1);
      setBomFormUnit(recipe.unit || 'PCS');
      setBomFormLines(recipe.materials ? [...recipe.materials] : []);
      setBomFormLaborCost(recipe.laborCostPerUnit || 0);
      setBomFormElectricityCost(recipe.electricityCostPerUnit || 0);
      setBomFormPackagingCost(recipe.packagingCostPerUnit || 0);
      setBomFormOverheadCost(recipe.overheadCostPerUnit || 0);
      setBomFormNotes(recipe.notes || '');
    } else {
      setEditingBomRecipe(null);
      const targetFinished =
        prefillFinishedItem ||
        data.items.find((i) => i.category === 'Finished Goods') ||
        data.items[0];
      setBomFormName(targetFinished ? `${targetFinished.name} BOM` : '');
      setBomFormFinishedItemId(targetFinished ? targetFinished.id : '');
      setBomFormOutputQty(1);
      setBomFormUnit(targetFinished?.unit || 'PCS');
      const rawCandidates = data.items.filter((i) => i.id !== targetFinished?.id);
      const rawPreferred = rawCandidates.find((i) => i.category === 'Raw Materials') || rawCandidates[0] || targetFinished;
      setBomFormLines(
        rawPreferred
          ? [
              {
                itemId: rawPreferred.id,
                itemName: rawPreferred.name,
                quantityPerUnit: 1,
                unit: rawPreferred.unit || 'PCS',
                wastePercentage: 0,
                unitCost: Number(rawPreferred.purchasePrice || rawPreferred.mrp || 0),
              },
            ]
          : []
      );
      setBomFormLaborCost(0);
      setBomFormElectricityCost(0);
      setBomFormPackagingCost(0);
      setBomFormOverheadCost(0);
      setBomFormNotes('');
    }
    setBomFormError(null);
    setShowCreateBomModal(true);
  };

  const handleSaveBomRecipe = () => {
    if (!bomFormName.trim()) {
      setBomFormError(isHindi ? 'कृपया रेसिपी का नाम दर्ज करें।' : 'Please enter recipe name.');
      return;
    }
    if (!bomFormFinishedItemId) {
      setBomFormError(isHindi ? 'कृपया निर्मित उत्पाद (Finished Good) चुनें।' : 'Please select finished good item.');
      return;
    }
    if (bomFormLines.length === 0) {
      setBomFormError(isHindi ? 'कृपया कम से कम 1 कच्चा माल (Raw Material) जोड़ें।' : 'Please add at least 1 raw material.');
      return;
    }
    const finishedItem = data.items.find((i) => i.id === bomFormFinishedItemId);
    const recipeToSave: BomRecipe = {
      id: editingBomRecipe ? editingBomRecipe.id : `bom_${Date.now()}`,
      name: bomFormName.trim(),
      finishedItemId: bomFormFinishedItemId,
      finishedItemName: finishedItem?.name || bomFormName.trim(),
      finishedItemCode: finishedItem?.code || finishedItem?.barcode,
      outputQuantity: Number(bomFormOutputQty) || 1,
      unit: bomFormUnit || finishedItem?.unit || 'PCS',
      materials: bomFormLines.map((l) => ({
        itemId: l.itemId,
        itemName: l.itemName,
        quantityPerUnit: Number(l.quantityPerUnit) || 0,
        unit: l.unit || 'PCS',
        wastePercentage: Number(l.wastePercentage) || 0,
        unitCost: Number(l.unitCost) || 0,
      })),
      laborCostPerUnit: Number(bomFormLaborCost) || 0,
      electricityCostPerUnit: Number(bomFormElectricityCost) || 0,
      packagingCostPerUnit: Number(bomFormPackagingCost) || 0,
      overheadCostPerUnit: Number(bomFormOverheadCost) || 0,
      notes: bomFormNotes.trim(),
      createdAt: editingBomRecipe ? editingBomRecipe.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    let updated: BomRecipe[];
    if (editingBomRecipe) {
      updated = bomRecipes.map((r) => (r.id === editingBomRecipe.id ? recipeToSave : r));
    } else {
      updated = [recipeToSave, ...bomRecipes];
    }
    saveBomRecipes(updated);
    setShowCreateBomModal(false);
    setEditingBomRecipe(null);
  };

  const handleDeleteBomRecipe = (recipeId: string) => {
    const updated = bomRecipes.filter((r) => r.id !== recipeId);
    saveBomRecipes(updated);
    setDeleteConfirmRecipe(null);
  };

  const handleOpenRunBatchModal = (recipe: BomRecipe) => {
    setShowRunBatchModal(recipe);
    const d = new Date();
    const batchSeq = String(productionBatches.length + 1).padStart(3, '0');
    const stdQty = Math.max(1, Number(recipe.outputQuantity) || 1);
    setRunBatchNo(`MFG-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}-${batchSeq}`);
    setRunBatchDate(d.toISOString().split('T')[0]);
    setRunBatchOutputQty(stdQty);
    const defGodownId = resolveDefaultGodownId(godowns);
    setRunBatchSourceGodownId(defGodownId);
    setRunBatchTargetGodownId(defGodownId);
    setRunBatchLabourCostTotal(Math.round((Number(recipe.laborCostPerUnit) || 0) * stdQty * 100) / 100);
    setRunBatchElectricityCostTotal(Math.round((Number(recipe.electricityCostPerUnit) || 0) * stdQty * 100) / 100);
    setRunBatchPackagingCostTotal(Math.round((Number(recipe.packagingCostPerUnit) || 0) * stdQty * 100) / 100);
    setRunBatchOtherOverheadTotal(Math.round((Number(recipe.overheadCostPerUnit) || 0) * stdQty * 100) / 100);
    setRunBatchNotes('');
  };

  useEffect(() => {
    if (openManufacturingJournalSignal > 0 && openManufacturingJournalSignal !== lastMfgSignalRef.current) {
      lastMfgSignalRef.current = openManufacturingJournalSignal;
      if (showManufacturingFields) {
        setActiveSubTab('production_bom');
        if (bomRecipes.length > 0) {
          handleOpenRunBatchModal(bomRecipes[0]);
        } else {
          handleOpenCreateBomModal();
        }
      }
    }
  }, [openManufacturingJournalSignal, showManufacturingFields, bomRecipes]);

  const handleExecuteProductionBatch = () => {
    if (!showRunBatchModal) return;
    const recipe = showRunBatchModal;
    const batchNo = runBatchNo.trim() || `MFG-${Date.now()}`;
    const outputQty = Math.max(0.001, Number(runBatchOutputQty) || 1);
    const scale = outputQty / (recipe.outputQuantity || 1);

    const rawAdjustments: Array<{ itemId: string; consumedQty: number; godownId?: string }> = [];
    const fallbackAdjustments: Array<{ itemId: string; newQuantity: number; reason: string; notes?: string; godownId?: string }> = [];
    const consumedList: Array<{ itemId: string; itemName: string; consumedQty: number; unit: string; rate: number; amount: number }> = [];
    let totalRawCost = 0;

    for (const mat of recipe.materials) {
      const item = data.items.find((i) => i.id === mat.itemId);
      const wastage = Number(mat.wastePercentage) || 0;
      const consumedQty = Number(((Number(mat.quantityPerUnit) || 0) * scale * (1 + wastage / 100)).toFixed(4));
      const rate = Number(mat.unitCost) || Number(item?.purchasePrice) || 0;
      const amount = Number((consumedQty * rate).toFixed(2));
      totalRawCost += amount;

      consumedList.push({
        itemId: mat.itemId,
        itemName: mat.itemName || item?.name || 'Raw Material',
        consumedQty,
        unit: mat.unit || item?.unit || 'PCS',
        rate,
        amount,
      });

      if (item && consumedQty > 0) {
        rawAdjustments.push({
          itemId: item.id,
          consumedQty,
          godownId: runBatchSourceGodownId,
        });
        const currentStock = Number(item.currentStock || 0);
        fallbackAdjustments.push({
          itemId: item.id,
          newQuantity: Math.max(0, currentStock - consumedQty),
          reason: 'Production Consumption',
          notes: `Deducted for Batch ${batchNo} (${recipe.name})`,
          godownId: runBatchSourceGodownId,
        });
      }
    }

    const finishedItem = data.items.find((i) => i.id === recipe.finishedItemId);
    if (finishedItem) {
      const curStock = Number(finishedItem.currentStock || 0);
      fallbackAdjustments.push({
        itemId: finishedItem.id,
        newQuantity: curStock + outputQty,
        reason: 'Production Output',
        notes: `Produced in Batch ${batchNo} (${recipe.name})`,
        godownId: runBatchTargetGodownId,
      });
    }

    const labourCost = Math.max(0, Number(runBatchLabourCostTotal) || 0);
    const electricityCost = Math.max(0, Number(runBatchElectricityCostTotal) || 0);
    const packagingCost = Math.max(0, Number(runBatchPackagingCostTotal) || 0);
    const otherOverheadCost = Math.max(0, Number(runBatchOtherOverheadTotal) || 0);
    const additionalCost = Number((labourCost + electricityCost + packagingCost + otherOverheadCost).toFixed(2));
    const totalProdCost = Number((totalRawCost + additionalCost).toFixed(2));
    const unitCost = Number((totalProdCost / outputQty).toFixed(2));

    const newBatchRecord: ProductionBatchRecord = {
      id: `batch_${Date.now()}`,
      batchNumber: batchNo,
      recipeId: recipe.id,
      finishedItemId: recipe.finishedItemId,
      finishedItemName: recipe.finishedItemName,
      producedQuantity: outputQty,
      unit: recipe.unit,
      godownId: runBatchTargetGodownId,
      godownName: godowns.find((g) => g.id === runBatchTargetGodownId)?.name || 'Main Godown',
      date: runBatchDate,
      rawMaterialCost: Number(totalRawCost.toFixed(2)),
      additionalCost,
      labourCost,
      electricityCost,
      packagingCost,
      otherOverheadCost,
      totalProductionCost: totalProdCost,
      unitCost,
      status: 'COMPLETED',
      notes: runBatchNotes.trim(),
      consumedMaterials: consumedList,
    };

    const nextBatches = [newBatchRecord, ...productionBatches];
    setProductionBatches(nextBatches);
    try {
      localStorage.setItem('hisabveda_production_batches_v1', JSON.stringify(nextBatches));
    } catch {}

    if (onExecuteProductionBatch) {
      onExecuteProductionBatch({
        batchRecord: newBatchRecord,
        rawAdjustments,
        finishedGoodId: recipe.finishedItemId,
        producedQuantity: outputQty,
        targetGodownId: runBatchTargetGodownId,
        totalProductionCost: totalProdCost,
        effectiveUnitCost: unitCost,
      });
    } else {
      if (onBatchStockAdjustment && fallbackAdjustments.length > 0) {
        onBatchStockAdjustment(fallbackAdjustments);
      } else if (onStockAdjustment && fallbackAdjustments.length > 0) {
        fallbackAdjustments.forEach((adj) => onStockAdjustment(adj.itemId, adj.newQuantity, adj.reason, adj.notes, adj.godownId));
      }
      saveProductionBatches(nextBatches);
    }

    setShowRunBatchModal(null);
    setViewingBatchRecord(newBatchRecord);
  };

  // Add/Edit Item Form State
  const [code, setCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [hsnSacCode, setHsnSacCode] = useState('');
  const [unit, setUnit] = useState('');
  const [category, setCategory] = useState('');
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [purchasePrice, setPurchasePrice] = useState<number>(0);
  const [salesPrice, setSalesPrice] = useState<number>(0);
  const [wholesalePrice, setWholesalePrice] = useState<number>(0);
  const [mrp, setMrp] = useState<number>(0);
  const [taxRate, setTaxRate] = useState<number>(18);
  const [taxInclusive, setTaxInclusive] = useState<boolean>(false);
  const [cessRate, setCessRate] = useState<number>(0);
  const [currentStock, setCurrentStock] = useState<number>(0);
  const [openingStock, setOpeningStock] = useState<number>(0);
  const [minStockLevel, setMinStockLevel] = useState<number>(0);
  const [reorderQuantity, setReorderQuantity] = useState<number>(0);
  const [maxStockLevel, setMaxStockLevel] = useState<number>(0);
  const [location, setLocation] = useState('');
  const [defaultGodownId, setDefaultGodownId] = useState<string>('');
  const [trackBatchExpiry, setTrackBatchExpiry] = useState<boolean>(false);
  const [saltComposition, setSaltComposition] = useState<string>('');
  const [packSize, setPackSize] = useState<string>('');
  const [packUnitsCount, setPackUnitsCount] = useState<number>(1);
  const [drugScheduleTag, setDrugScheduleTag] = useState<'NORMAL' | 'SCHEDULE_H' | 'SCHEDULE_H1' | 'NARCOTIC'>('NORMAL');
  const [brand, setBrand] = useState<string>('');
  const [modelVariant, setModelVariant] = useState<string>('');
  const [warrantyMonths, setWarrantyMonths] = useState<number>(0);
  const [trackSerialImei, setTrackSerialImei] = useState<boolean>(false);
  const [articleStyleNo, setArticleStyleNo] = useState<string>('');
  const [variantSize, setVariantSize] = useState<string>('');
  const [variantColor, setVariantColor] = useState<string>('');
  const [fabricMaterial, setFabricMaterial] = useState<string>('');
  const [foodType, setFoodType] = useState<FoodDietaryType | ''>('');
  const [defaultPortion, setDefaultPortion] = useState<MenuPortionOption | ''>('');
  const [portionHalf, setPortionHalf] = useState<string>('');
  const [portionFull, setPortionFull] = useState<string>('');
  const [portionRegular, setPortionRegular] = useState<string>('');
  const [portionLarge, setPortionLarge] = useState<string>('');
  const [metalType, setMetalType] = useState<JewelleryMetalType | ''>('');
  const [purity, setPurity] = useState<string>('');
  const [grossWeightGrams, setGrossWeightGrams] = useState<number>(0);
  const [stoneWeightGrams, setStoneWeightGrams] = useState<number>(0);
  const [huidNumber, setHuidNumber] = useState<string>('');
  const [defaultMakingCharge, setDefaultMakingCharge] = useState<number>(0);
  const [defaultMakingChargeType, setDefaultMakingChargeType] = useState<MakingChargeType>('PER_GRAM');
  const [openingSerialEntries, setOpeningSerialEntries] = useState<SerialImeiEntry[]>([]);
  const [opImei1, setOpImei1] = useState('');
  const [opImei2, setOpImei2] = useState('');
  const [opBulkText, setOpBulkText] = useState('');
  const [showOpBulkBox, setShowOpBulkBox] = useState(false);
  const [opSerialError, setOpSerialError] = useState<string | null>(null);
  const opImei1InputRef = React.useRef<HTMLInputElement>(null);

  const [barcodeNotice, setBarcodeNotice] = useState<string | null>(null);
  const [activeHsnLookupField, setActiveHsnLookupField] = useState<'name' | 'hsn' | null>(null);
  const [hsnAutoAppliedNotice, setHsnAutoAppliedNotice] = useState<string | null>(null);

  const hsnAutocompleteSuggestions = useMemo<HsnItem[]>(() => {
    if (activeHsnLookupField === 'name') {
      const q = name.trim();
      if (q.length < 2) return [];
      return searchHsnDirectory(q).slice(0, 7);
    }
    if (activeHsnLookupField === 'hsn') {
      const q = hsnSacCode.trim();
      if (q.length < 1) return [];
      return searchHsnDirectory(q).slice(0, 7);
    }
    return [];
  }, [activeHsnLookupField, name, hsnSacCode]);

  const handleApplyHsnSuggestion = (entry: HsnItem) => {
    setHsnSacCode(entry.code);
    setTaxRate(entry.gstRate);
    setActiveHsnLookupField(null);
    setHsnAutoAppliedNotice(`HSN ${entry.code} • ${entry.gstRate}% GST`);
  };

  // Batch Tracker States
  const [batchSearch, setBatchSearch] = useState('');
  const [batchBucketFilter, setBatchBucketFilter] = useState<'ALL' | 'EXPIRED' | 'EXPIRING_30' | 'EXPIRING_60' | 'EXPIRING_90' | 'EXPIRING_SOON' | 'WATCH' | 'SAFE' | 'NO_EXPIRY'>('ALL');
  const [batchGodownFilter, setBatchGodownFilter] = useState<string>('ALL');
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [editingBatch, setEditingBatch] = useState<ItemBatch | null>(null);
  const [confirmWriteOffBatchId, setConfirmWriteOffBatchId] = useState<string | null>(null);
  const [batchFormError, setBatchFormError] = useState<string | null>(null);
  const [bItemId, setBItemId] = useState<string>('');
  const [bGodownId, setBGodownId] = useState<string>('');
  const [bBatchNumber, setBBatchNumber] = useState<string>('');
  const [bMfgDate, setBMfgDate] = useState<string>('');
  const [bExpiryDate, setBExpiryDate] = useState<string>('');
  const [bMrp, setBMrp] = useState<number>(0);
  const [bPurchaseRate, setBPurchaseRate] = useState<number>(0);
  const [bSalesRate, setBSalesRate] = useState<number>(0);
  const [bQty, setBQty] = useState<number>(0);
  const [bBarcode, setBBarcode] = useState<string>('');
  const [bNotes, setBNotes] = useState<string>('');

  // Multi-Godown & Stock Transfer States
  const [showGodownModal, setShowGodownModal] = useState(false);
  const [editingGodown, setEditingGodown] = useState<Godown | null>(null);
  const [godownFormError, setGodownFormError] = useState<string | null>(null);
  const [gName, setGName] = useState('');
  const [gCode, setGCode] = useState('');
  const [gAddress, setGAddress] = useState('');
  const [gType, setGType] = useState<GodownType>('BRANCH_STORE');
  const [gIsPosCounter, setGIsPosCounter] = useState(true);
  const [gIsDefault, setGIsDefault] = useState(false);
  const [gIsActive, setGIsActive] = useState(true);

  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [trFromGodownId, setTrFromGodownId] = useState<string>('');
  const [trToGodownId, setTrToGodownId] = useState<string>('');
  const [trDate, setTrDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [trRefNo, setTrRefNo] = useState<string>('');
  const [trNotes, setTrNotes] = useState<string>('');
  const [trLines, setTrLines] = useState<{ id: string; itemId: string; batchId: string; quantity: number }[]>([]);
  const [printTransferSlip, setPrintTransferSlip] = useState<StockTransfer | null>(null);

  // Custom Unit States
  const [customUnits, setCustomUnits] = useState<string[]>(() => getCustomUnits());
  const [showAddUnitInput, setShowAddUnitInput] = useState(false);
  const [newUnitName, setNewUnitName] = useState('');

  const allAvailableUnits = Array.from(new Set([...STANDARD_UNITS, ...customUnits]));

  // Distinct Categories across items
  const distinctCategories = useMemo(() => {
    const set = new Set<string>();
    data.items.forEach(i => {
      if (i.category) set.add(i.category.trim());
    });
    return Array.from(set).sort();
  }, [data.items]);

  // Inventory Valuation Report Data (overall KPI & Reorder basis)
  const valuationReport = useMemo(() => {
    return calculateInventoryValuationReport(data, valuationMethod);
  }, [data, valuationMethod]);

  const valuationById = useMemo(() => {
    const map = new Map<string, (typeof valuationReport.items)[number]>();
    for (const row of valuationReport.items) {
      map.set(row.item.id, row);
    }
    return map;
  }, [valuationReport]);

  // Period-Scoped Stock Summary Breakdown (Daily / Monthly / Quarterly / Half-Yearly / Yearly / Custom)
  const resolvedStockPeriod = useMemo(
    () => resolveStockPeriod(stockPeriodSelection, data.company?.financialYearStart),
    [stockPeriodSelection, data.company?.financialYearStart]
  );

  const periodStockReport = useMemo(
    () => calculatePeriodStockSummary(data, resolvedStockPeriod, valuationMethod),
    [data, resolvedStockPeriod, valuationMethod]
  );

  const filteredPeriodRows = useMemo(() => {
    if (valCategoryFilter === 'ALL') return periodStockReport.items;
    return periodStockReport.items.filter((r) => r.category === valCategoryFilter);
  }, [periodStockReport.items, valCategoryFilter]);

  const periodFilteredTotals = useMemo(() => {
    return filteredPeriodRows.reduce(
      (acc, r) => {
        acc.openQty += r.openingQty;
        acc.openVal += r.openingValue;
        acc.inQty += r.inwardQty;
        acc.inVal += r.inwardValue;
        acc.outQty += r.outwardQty;
        acc.outVal += r.outwardValue;
        acc.closeQty += r.closingQty;
        acc.closeVal += r.closingValue;
        acc.salesVal += r.salesValuationAmount;
        return acc;
      },
      { openQty: 0, openVal: 0, inQty: 0, inVal: 0, outQty: 0, outVal: 0, closeQty: 0, closeVal: 0, salesVal: 0 }
    );
  }, [filteredPeriodRows]);

  const handleExportValuationExcel = () => {
    const wb = XLSX.utils.book_new();
    const wsData: any[][] = [
      [`Stock Summary & Valuation (${valuationMethod}) - ${getSafeCompanyDisplayName(data.company)}`],
      [
        `Period: ${resolvedStockPeriod.label} (${resolvedStockPeriod.fromDate} to ${resolvedStockPeriod.toDate}) | Category: ${valCategoryFilter} | Currency: ${currency} | Items: ${filteredPeriodRows.length}`,
      ],
      [],
      [
        '#',
        'Code',
        'Item Name',
        'Category / Group',
        'HSN/SAC',
        'Unit',
        'Opening Qty',
        'Opening Value',
        'Inward Qty',
        'Inward Value',
        'Outward Qty',
        'Outward Value',
        'Closing Qty',
        'Val. Rate',
        'Closing Value',
        'Sales Rate',
        'Realizable Sales Value',
        'Margin %',
      ],
      ...filteredPeriodRows.map((r, idx) => [
        idx + 1,
        r.item.code || '',
        r.item.name,
        r.category,
        r.item.hsnSacCode || '',
        r.unit,
        Math.round(r.openingQty * 1000) / 1000,
        Math.round(r.openingValue * 100) / 100,
        Math.round(r.inwardQty * 1000) / 1000,
        Math.round(r.inwardValue * 100) / 100,
        Math.round(r.outwardQty * 1000) / 1000,
        Math.round(r.outwardValue * 100) / 100,
        Math.round(r.closingQty * 1000) / 1000,
        Math.round(r.effectiveRate * 100) / 100,
        Math.round(r.closingValue * 100) / 100,
        Math.round(r.salesRate * 100) / 100,
        Math.round(r.salesValuationAmount * 100) / 100,
        Math.round(r.profitMarginPercent * 10) / 10,
      ]),
      [
        '',
        '',
        `GRAND TOTAL (${filteredPeriodRows.length} Items)`,
        '',
        '',
        '',
        Math.round(periodFilteredTotals.openQty * 1000) / 1000,
        Math.round(periodFilteredTotals.openVal * 100) / 100,
        Math.round(periodFilteredTotals.inQty * 1000) / 1000,
        Math.round(periodFilteredTotals.inVal * 100) / 100,
        Math.round(periodFilteredTotals.outQty * 1000) / 1000,
        Math.round(periodFilteredTotals.outVal * 100) / 100,
        Math.round(periodFilteredTotals.closeQty * 1000) / 1000,
        '',
        Math.round(periodFilteredTotals.closeVal * 100) / 100,
        '',
        Math.round(periodFilteredTotals.salesVal * 100) / 100,
        '',
      ],
    ];
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    XLSX.utils.book_append_sheet(wb, ws, 'Stock Summary');
    XLSX.writeFile(
      wb,
      `Stock_Summary_${resolvedStockPeriod.granularity}_${valuationMethod}_${valCategoryFilter}.xlsx`
    );
  };

  // Filtered Items for Main Table
  const filteredItems = useMemo(() => {
    return data.items.filter(item => {
      // Search
      const q = search.toLowerCase().trim();
      const matchSearch = !q || 
        item.name.toLowerCase().includes(q) || 
        (item.brand && item.brand.toLowerCase().includes(q)) ||
        (item.modelVariant && item.modelVariant.toLowerCase().includes(q)) ||
        (item.articleStyleNo && item.articleStyleNo.toLowerCase().includes(q)) ||
        (item.variantSize && item.variantSize.toLowerCase().includes(q)) ||
        (item.variantColor && item.variantColor.toLowerCase().includes(q)) ||
        (item.fabricMaterial && item.fabricMaterial.toLowerCase().includes(q)) ||
        (item.saltComposition && item.saltComposition.toLowerCase().includes(q)) ||
        (item.packSize && item.packSize.toLowerCase().includes(q)) ||
        (item.metalType && item.metalType.toLowerCase().includes(q)) ||
        (item.purity && item.purity.toLowerCase().includes(q)) ||
        (item.huidNumber && item.huidNumber.toLowerCase().includes(q)) ||
        (item.code && item.code.toLowerCase().includes(q)) ||
        (item.barcode && item.barcode.toLowerCase().includes(q)) ||
        (item.hsnSacCode && item.hsnSacCode.includes(q)) ||
        (item.category && item.category.toLowerCase().includes(q)) ||
        (item.location && item.location.toLowerCase().includes(q));

      // Category
      const matchCategory = categoryFilter === 'ALL' || item.category === categoryFilter;

      // Stock Status
      const stock = Number(item.currentStock || 0);
      const reorderLevel = Number(item.minStockLevel || item.minStockAlert || 5);
      let matchStatus = true;
      if (stockStatusFilter === 'NEGATIVE_STOCK') {
        matchStatus = stock < 0;
      } else if (stockStatusFilter === 'OUT_OF_STOCK') {
        matchStatus = stock <= 0;
      } else if (stockStatusFilter === 'LOW_STOCK') {
        matchStatus = stock > 0 && stock <= reorderLevel;
      } else if (stockStatusFilter === 'IN_STOCK') {
        matchStatus = stock > reorderLevel;
      }

      return matchSearch && matchCategory && matchStatus;
    });
  }, [data.items, search, categoryFilter, stockStatusFilter]);

  // Items currently below reorder level
  const lowStockItems = useMemo(() => {
    return valuationReport.items.filter(i => i.isLowStock || i.isOutOfStock);
  }, [valuationReport.items]);

  // Handle Custom Unit Add
  const handleAddNewCustomUnit = () => {
    if (!newUnitName.trim()) return;
    const cleanUnit = newUnitName.trim().toUpperCase();
    const updated = saveCustomUnit(cleanUnit);
    setCustomUnits(updated);
    setUnit(cleanUnit);
    setNewUnitName('');
    setShowAddUnitInput(false);
  };

  // Filtered Batches for Batch & Expiry Tracker
  const filteredBatches = useMemo(() => {
    const q = batchSearch.toLowerCase().trim();
    const itemById = new Map<string, ItemMaster>(data.items.map((it) => [it.id, it]));
    return batches
      .filter((b) => {
        const exp = getExpiryStatus(b.expiryDate);
        if (batchBucketFilter === 'EXPIRING_30') {
          if (exp.daysRemaining === null || exp.daysRemaining < 0 || exp.daysRemaining > 30) return false;
        } else if (batchBucketFilter === 'EXPIRING_60') {
          if (exp.daysRemaining === null || exp.daysRemaining < 0 || exp.daysRemaining > 60) return false;
        } else if (batchBucketFilter === 'EXPIRING_90') {
          if (exp.daysRemaining === null || exp.daysRemaining < 0 || exp.daysRemaining > 90) return false;
        } else if (batchBucketFilter !== 'ALL' && exp.bucket !== batchBucketFilter) {
          return false;
        }
        if (batchGodownFilter !== 'ALL' && b.godownId !== batchGodownFilter) return false;
        if (!q) return true;
        const masterItem = itemById.get(b.itemId);
        return (
          b.itemName.toLowerCase().includes(q) ||
          b.batchNumber.toLowerCase().includes(q) ||
          (masterItem?.saltComposition || '').toLowerCase().includes(q) ||
          (b.barcode || '').toLowerCase().includes(q) ||
          (b.itemCode || '').toLowerCase().includes(q) ||
          (b.godownName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aExp = a.expiryDate || '9999-12-31';
        const bExp = b.expiryDate || '9999-12-31';
        return aExp.localeCompare(bExp);
      });
  }, [batches, batchSearch, batchBucketFilter, batchGodownFilter, data.items]);

  // Filtered Serial / IMEI Records for Register & Lookup Modal
  const filteredSerialRecords = useMemo(() => {
    const base = searchSerialRecords(serialLookupQuery, serialRecords);
    const filtered = serialLookupStatusFilter === 'ALL'
      ? base
      : base.filter((s) => s.status === serialLookupStatusFilter);
    return [...filtered].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [serialRecords, serialLookupQuery, serialLookupStatusFilter]);

  const exactLookupSerial = useMemo(() => {
    if (!serialLookupQuery.trim()) return null;
    return findSerialRecordByCode(serialLookupQuery, serialRecords);
  }, [serialLookupQuery, serialRecords]);

  // Open Create Item Modal
  const openAddModal = () => {
    setItemFormError(null);
    setBarcodeNotice(null);
    setOpSerialError(null);
    setActiveHsnLookupField(null);
    setHsnAutoAppliedNotice(null);
    setEditingItem(null);
    const defaultAutoCode =
      (appConfig.itemCodeMode || 'AUTO') === 'AUTO'
        ? generateNextItemCode(data.items || [], appConfig.itemCodePrefix, appConfig.itemCodeNextNumber)
        : '';
    setCode(defaultAutoCode);
    setBarcode('');
    setName('');
    setDescription('');
    setHsnSacCode(showJewelleryFields ? '7113' : '');
    setUnit(showJewelleryFields ? 'GMS' : (appConfig.defaultUnit || ''));
    setCategory(showJewelleryFields ? 'Jewellery & Ornaments' : (showManufacturingFields ? 'Raw Materials' : ''));
    setCustomCategoryInput('');
    setPurchasePrice(0);
    setSalesPrice(0);
    setWholesalePrice(0);
    setMrp(0);
    setTaxRate(showJewelleryFields ? 3 : 18);
    setTaxInclusive(false);
    setCessRate(0);
    setCurrentStock(0);
    setOpeningStock(0);
    setMinStockLevel(0);
    setReorderQuantity(0);
    setMaxStockLevel(0);
    setDefaultGodownId('');
    setLocation('');
    setTrackBatchExpiry(showMedicalFields && isMedicalMode);
    setSaltComposition('');
    setPackSize('');
    setPackUnitsCount(1);
    setDrugScheduleTag('NORMAL');
    setBrand('');
    setModelVariant('');
    setWarrantyMonths(showSerialImeiFields ? 12 : 0);
    setTrackSerialImei(showSerialImeiFields);
    setArticleStyleNo('');
    setVariantSize('');
    setVariantColor('');
    setFabricMaterial('');
    setFoodType(showHospitalityFields ? 'VEG' : '');
    setDefaultPortion(showHospitalityFields ? 'Full' : '');
    setPortionHalf('');
    setPortionFull('');
    setPortionRegular('');
    setPortionLarge('');
    setMetalType(showJewelleryFields ? 'Gold' : '');
    setPurity(showJewelleryFields ? '22K (916)' : '');
    setGrossWeightGrams(0);
    setStoneWeightGrams(0);
    setHuidNumber('');
    setDefaultMakingCharge(0);
    setDefaultMakingChargeType('PER_GRAM');
    setOpeningSerialEntries([]);
    setOpImei1('');
    setOpImei2('');
    setOpBulkText('');
    setShowOpBulkBox(false);
    setShowAddEditModal(true);
  };

  // Open Edit Item Modal
  const openEditModal = (item: ItemMaster) => {
    setItemFormError(null);
    setBarcodeNotice(null);
    setOpSerialError(null);
    setActiveHsnLookupField(null);
    setHsnAutoAppliedNotice(null);
    setEditingItem(item);
    setCode(item.code || '');
    setBarcode(item.barcode || '');
    setName(item.name);
    setDescription(item.description || '');
    setHsnSacCode(item.hsnSacCode || '');
    setUnit(item.unit || 'PCS');
    setCategory(item.category || 'General Goods');
    setCustomCategoryInput('');
    setPurchasePrice(item.purchasePrice || 0);
    setSalesPrice(item.salesPrice || item.sellingPrice || 0);
    setWholesalePrice(item.wholesalePrice || 0);
    setMrp(item.mrp || 0);
    const resolvedItemTaxRate = item.taxRate ?? item.gstRate;
    setTaxRate(
      typeof resolvedItemTaxRate === 'number' && Number.isFinite(resolvedItemTaxRate)
        ? resolvedItemTaxRate
        : 18
    );
    setTaxInclusive(Boolean((item as ItemMaster & { taxInclusive?: boolean }).taxInclusive));
    setCessRate(item.cessRate || 0);
    setCurrentStock(item.currentStock || 0);
    setOpeningStock(item.openingStock ?? item.currentStock ?? 0);
    setMinStockLevel(item.minStockLevel ?? item.minStockAlert ?? 5);
    setReorderQuantity(item.reorderQuantity || 20);
    setMaxStockLevel(item.maxStockLevel || 100);
    setDefaultGodownId(item.defaultGodownId || resolveDefaultGodownId(godowns));
    setLocation(item.location || 'Main Godown');
    setTrackBatchExpiry(Boolean(item.trackBatchExpiry));
    setSaltComposition(item.saltComposition || '');
    setPackSize(item.packSize || '');
    setPackUnitsCount(item.packUnitsCount && item.packUnitsCount > 1 ? item.packUnitsCount : 1);
    setDrugScheduleTag(item.drugScheduleTag || 'NORMAL');
    setBrand(item.brand || '');
    setModelVariant(item.modelVariant || '');
    setWarrantyMonths(item.warrantyMonths || 0);
    setTrackSerialImei(Boolean(item.trackSerialImei));
    setArticleStyleNo(item.articleStyleNo || '');
    setVariantSize(item.variantSize || '');
    setVariantColor(item.variantColor || '');
    setFabricMaterial(item.fabricMaterial || '');
    setFoodType(item.foodType || '');
    setDefaultPortion(item.defaultPortion || '');
    setPortionHalf(item.portionPrices?.half ? String(item.portionPrices.half) : '');
    setPortionFull(item.portionPrices?.full ? String(item.portionPrices.full) : '');
    setPortionRegular(item.portionPrices?.regular ? String(item.portionPrices.regular) : '');
    setPortionLarge(item.portionPrices?.large ? String(item.portionPrices.large) : '');
    setMetalType(item.metalType || '');
    setPurity(item.purity || '');
    setGrossWeightGrams(Number(item.grossWeightGrams) || 0);
    setStoneWeightGrams(Number(item.stoneWeightGrams) || 0);
    setHuidNumber(item.huidNumber || '');
    setDefaultMakingCharge(Number(item.defaultMakingCharge) || 0);
    setDefaultMakingChargeType(item.defaultMakingChargeType || 'PER_GRAM');
    const existingOpenSerials: SerialImeiEntry[] = (data.serialNumbers || [])
      .filter((s) => s.itemId === item.id && s.sourceType === 'OPENING_STOCK' && s.status === 'IN_STOCK')
      .map((s) => ({
        id: s.id,
        imei1: s.imei1,
        imei2: s.imei2,
        serialNumber: s.serialNumber,
        warrantyMonths: s.warrantyMonths,
      }));
    setOpeningSerialEntries(existingOpenSerials);
    setOpImei1('');
    setOpImei2('');
    setOpBulkText('');
    setShowOpBulkBox(false);
    setShowAddEditModal(true);
  };

  const handleAddOpeningSerial = () => {
    const clean1 = normalizeSerialToken(opImei1);
    const clean2 = normalizeSerialToken(opImei2);
    if (!clean1) {
      setOpSerialError(isHindi ? 'कृपया IMEI-1 या सीरियल नंबर स्कैन/दर्ज करें।' : 'Please enter or scan IMEI-1 / Serial Number.');
      return;
    }
    const candidate: SerialImeiEntry = {
      id: `ser_open_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      imei1: clean1,
      imei2: clean2 || undefined,
      warrantyMonths: Number(warrantyMonths) > 0 ? Number(warrantyMonths) : undefined,
    };
    const nextList = [...openingSerialEntries, candidate];
    const check = validateSerialEntriesNoDuplicates(nextList, data.serialNumbers, {
      ignoreItemOpeningId: editingItem?.id,
    });
    if (!check.ok) {
      setOpSerialError(
        check.reason === 'WITHIN_BATCH'
          ? (isHindi ? `डुप्लीकेट IMEI/सीरियल: ${check.duplicateToken} पहले ही सूची में जोड़ा गया है।` : `Duplicate IMEI/Serial: ${check.duplicateToken} is already added in this list.`)
          : (isHindi
              ? `डुप्लीकेट IMEI/सीरियल: ${check.duplicateToken} पहले से "${check.existingRecord?.itemName || 'इन्वेंटरी'}" में मौजूद है।`
              : `Duplicate IMEI/Serial: ${check.duplicateToken} already exists on "${check.existingRecord?.itemName || 'inventory'}".`)
      );
      return;
    }
    setOpSerialError(null);
    setOpeningSerialEntries(nextList);
    if (Number(currentStock) < nextList.length) {
      setCurrentStock(nextList.length);
      if (!editingItem && Number(openingStock) < nextList.length) {
        setOpeningStock(nextList.length);
      }
    }
    setOpImei1('');
    setOpImei2('');
    setTimeout(() => opImei1InputRef.current?.focus(), 20);
  };

  const handleParseOpeningBulk = () => {
    const lines = opBulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setOpSerialError(isHindi ? 'पेस्ट करने के लिए कम से कम एक IMEI/सीरियल दर्ज करें।' : 'Paste at least one IMEI/Serial line.');
      return;
    }
    const parsed: SerialImeiEntry[] = [];
    for (const line of lines) {
      const parts = line.split(/[,\t;|/]+/).map((p) => normalizeSerialToken(p)).filter(Boolean);
      if (parts.length === 0) continue;
      parsed.push({
        id: `ser_open_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        imei1: parts[0],
        imei2: parts[1] || undefined,
        serialNumber: parts[2] || undefined,
        warrantyMonths: Number(warrantyMonths) > 0 ? Number(warrantyMonths) : undefined,
      });
    }
    const nextList = [...openingSerialEntries, ...parsed];
    const check = validateSerialEntriesNoDuplicates(nextList, data.serialNumbers, {
      ignoreItemOpeningId: editingItem?.id,
    });
    if (!check.ok) {
      setOpSerialError(
        check.reason === 'WITHIN_BATCH'
          ? (isHindi ? `डुप्लीकेट IMEI/सीरियल मिला: ${check.duplicateToken}` : `Duplicate IMEI/Serial detected: ${check.duplicateToken}`)
          : (isHindi
              ? `IMEI/सीरियल ${check.duplicateToken} पहले से "${check.existingRecord?.itemName || 'इन्वेंटरी'}" में मौजूद है।`
              : `IMEI/Serial ${check.duplicateToken} already exists on "${check.existingRecord?.itemName || 'inventory'}".`)
      );
      return;
    }
    setOpSerialError(null);
    setOpeningSerialEntries(nextList);
    if (Number(currentStock) < nextList.length) {
      setCurrentStock(nextList.length);
      if (!editingItem && Number(openingStock) < nextList.length) {
        setOpeningStock(nextList.length);
      }
    }
    setOpBulkText('');
    setShowOpBulkBox(false);
  };

  // Save Item (Create or Update)
  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setItemFormError(isHindi ? 'कृपया आइटम का नाम दर्ज करें।' : 'Please enter item name.');
      return;
    }

    if (trackSerialImei && openingSerialEntries.length > 0) {
      const dupCheck = validateSerialEntriesNoDuplicates(openingSerialEntries, data.serialNumbers, {
        ignoreItemOpeningId: editingItem?.id,
      });
      if (!dupCheck.ok) {
        const msg =
          dupCheck.reason === 'WITHIN_BATCH'
            ? `Duplicate IMEI/Serial found: ${dupCheck.duplicateToken}`
            : `IMEI/Serial ${dupCheck.duplicateToken} already exists in inventory (${dupCheck.existingRecord?.itemName || ''}).`;
        setOpSerialError(msg);
        setItemFormError(msg);
        return;
      }
    }
    setItemFormError(null);
    setOpSerialError(null);

    const trimmedCode = code.trim();
    if (trimmedCode) {
      const duplicateItem = (data.items || []).find(
        (it) =>
          (!editingItem || it.id !== editingItem.id) &&
          (it.code || '').trim().toLowerCase() === trimmedCode.toLowerCase()
      );
      if (duplicateItem) {
        setItemFormError(
          isHindi
            ? `आइटम कोड "${trimmedCode}" पहले से "${duplicateItem.name}" पर उपयोग में है। कृपया नया कोड चुनें या "Auto" पर क्लिक करें।`
            : `Item Code "${trimmedCode}" already exists on "${duplicateItem.name}". Please enter a unique code or click Auto.`
        );
        return;
      }
    }

    const finalCode =
      trimmedCode ||
      editingItem?.code ||
      generateNextItemCode(data.items || [], appConfig.itemCodePrefix, appConfig.itemCodeNextNumber);
    const existingBarcodeSet = new Set(
      (data.items || [])
        .filter((it) => !editingItem || it.id !== editingItem.id)
        .map((it) => (it.barcode || '').trim())
        .filter(Boolean)
    );
    let finalBarcode = barcode.trim() || generateEan13Barcode(`${editingItem?.id || 'itm'}::${finalCode}::${name.trim()}`);
    let salt = 1;
    while (existingBarcodeSet.has(finalBarcode)) {
      finalBarcode = generateEan13Barcode(`${editingItem?.id || 'itm'}::${finalCode}::${name.trim()}::${salt}`);
      salt += 1;
    }
    const finalCategory = customCategoryInput.trim() || category || 'General Goods';
    const targetGodownId = defaultGodownId || resolveDefaultGodownId(godowns);
    const resolvedLocationName = location.trim() || godowns.find(g => g.id === targetGodownId)?.name || 'Main Godown';
    const nextQty = Number(currentStock) || 0;
    const nextPurchasePrice = Number(purchasePrice) || 0;
    const nextWarrantyMonths = Number(warrantyMonths) > 0 ? Math.floor(Number(warrantyMonths)) : undefined;

    const nextPortionPrices = {
      ...(Number(portionHalf) > 0 ? { half: Number(portionHalf) } : {}),
      ...(Number(portionFull) > 0 ? { full: Number(portionFull) } : {}),
      ...(Number(portionRegular) > 0 ? { regular: Number(portionRegular) } : {}),
      ...(Number(portionLarge) > 0 ? { large: Number(portionLarge) } : {}),
    };
    const hasPortionPrices = Object.keys(nextPortionPrices).length > 0;

    const resolvedItemTaxRate = Number.isFinite(Number(taxRate)) ? Number(taxRate) : 18;
    let savedItem: ItemMaster;
    if (editingItem) {
      const updatedMap = { ...(editingItem.godownStocks || {}) };
      const oldQty = Number(editingItem.currentStock || 0);
      const oldPurchasePrice = Number(editingItem.purchasePrice || 0);
      const stockOrRateChanged =
        Math.abs(nextQty - oldQty) > 0.0005 ||
        Math.abs(nextPurchasePrice - oldPurchasePrice) > 0.0005;
      if (Object.keys(updatedMap).length === 0) {
        updatedMap[targetGodownId] = nextQty;
      } else if (Math.abs(nextQty - oldQty) > 0.0005) {
        updatedMap[targetGodownId] = Math.max(0, Math.round(((Number(updatedMap[targetGodownId]) || 0) + (nextQty - oldQty)) * 1000) / 1000);
      }
      const nextEditedItem: ItemMaster & { taxInclusive?: boolean } = {
        ...editingItem,
        code: finalCode,
        barcode: finalBarcode,
        name: name.trim(),
        description: description.trim(),
        hsnSacCode: hsnSacCode.trim(),
        unit,
        category: finalCategory,
        purchasePrice: nextPurchasePrice,
        salesPrice: Number(salesPrice) || 0,
        sellingPrice: Number(salesPrice) || 0,
        wholesalePrice: Number(wholesalePrice) > 0 ? Number(wholesalePrice) : undefined,
        mrp: Number(mrp) || undefined,
        taxRate: resolvedItemTaxRate,
        gstRate: resolvedItemTaxRate,
        taxInclusive,
        cessRate: showCessCol ? (Number(cessRate) || 0) : (editingItem.cessRate || 0),
        currentStock: nextQty,
        openingStock: Number(openingStock) || 0,
        minStockLevel: Number(minStockLevel) || 5,
        minStockAlert: Number(minStockLevel) || 5,
        reorderQuantity: Number(reorderQuantity) || 20,
        maxStockLevel: Number(maxStockLevel) || 100,
        location: resolvedLocationName,
        defaultGodownId: targetGodownId,
        godownStocks: updatedMap,
        trackBatchExpiry,
        saltComposition: saltComposition.trim() || undefined,
        packSize: packSize.trim() || undefined,
        packUnitsCount: Number(packUnitsCount) > 1 ? Number(packUnitsCount) : undefined,
        drugScheduleTag: drugScheduleTag !== 'NORMAL' ? drugScheduleTag : undefined,
        brand: brand.trim() || undefined,
        modelVariant: modelVariant.trim() || undefined,
        warrantyMonths: nextWarrantyMonths,
        trackSerialImei: trackSerialImei || undefined,
        articleStyleNo: articleStyleNo.trim() || undefined,
        variantSize: variantSize.trim() || undefined,
        variantColor: variantColor.trim() || undefined,
        fabricMaterial: fabricMaterial.trim() || undefined,
        foodType: foodType || undefined,
        defaultPortion: defaultPortion || undefined,
        portionPrices: hasPortionPrices ? nextPortionPrices : undefined,
        metalType: metalType || undefined,
        purity: purity.trim() || undefined,
        grossWeightGrams: Number(grossWeightGrams) > 0 ? Number(grossWeightGrams) : undefined,
        stoneWeightGrams: Number(stoneWeightGrams) > 0 ? Number(stoneWeightGrams) : undefined,
        netWeightGrams:
          Number(grossWeightGrams) > 0 || Number(stoneWeightGrams) > 0
            ? computeNetWeightGrams(grossWeightGrams, stoneWeightGrams)
            : undefined,
        huidNumber: huidNumber.trim() ? sanitizeHuidNumber(huidNumber) : undefined,
        defaultMakingCharge: Number(defaultMakingCharge) > 0 ? Number(defaultMakingCharge) : undefined,
        defaultMakingChargeType:
          Number(defaultMakingCharge) > 0 || metalType ? defaultMakingChargeType : undefined,
        ...(stockOrRateChanged
          ? { closingStockValue: undefined, importedClosingQty: undefined, importedPurchasePrice: undefined }
          : {}),
      };
      savedItem = nextEditedItem;
    } else {
      const nextNewItem: ItemMaster & { taxInclusive?: boolean } = {
        id: 'itm_' + Date.now(),
        code: finalCode,
        barcode: finalBarcode,
        name: name.trim(),
        description: description.trim() || name.trim(),
        hsnSacCode: hsnSacCode.trim(),
        unit: unit || 'PCS',
        category: finalCategory,
        purchasePrice: nextPurchasePrice,
        salesPrice: Number(salesPrice) || 0,
        sellingPrice: Number(salesPrice) || 0,
        wholesalePrice: Number(wholesalePrice) > 0 ? Number(wholesalePrice) : undefined,
        mrp: Number(mrp) || undefined,
        taxRate: resolvedItemTaxRate,
        gstRate: resolvedItemTaxRate,
        taxInclusive,
        cessRate: showCessCol ? (Number(cessRate) || 0) : 0,
        currentStock: nextQty,
        openingStock: Number(openingStock) || 0,
        minStockLevel: Number(minStockLevel) || 0,
        minStockAlert: Number(minStockLevel) || 0,
        reorderQuantity: Number(reorderQuantity) || 0,
        maxStockLevel: Number(maxStockLevel) || 0,
        location: resolvedLocationName,
        defaultGodownId: targetGodownId,
        godownStocks: { [targetGodownId]: nextQty },
        trackBatchExpiry,
        saltComposition: saltComposition.trim() || undefined,
        packSize: packSize.trim() || undefined,
        packUnitsCount: Number(packUnitsCount) > 1 ? Number(packUnitsCount) : undefined,
        drugScheduleTag: drugScheduleTag !== 'NORMAL' ? drugScheduleTag : undefined,
        brand: brand.trim() || undefined,
        modelVariant: modelVariant.trim() || undefined,
        warrantyMonths: nextWarrantyMonths,
        trackSerialImei: trackSerialImei || undefined,
        articleStyleNo: articleStyleNo.trim() || undefined,
        variantSize: variantSize.trim() || undefined,
        variantColor: variantColor.trim() || undefined,
        fabricMaterial: fabricMaterial.trim() || undefined,
        foodType: foodType || undefined,
        defaultPortion: defaultPortion || undefined,
        portionPrices: hasPortionPrices ? nextPortionPrices : undefined,
        metalType: metalType || undefined,
        purity: purity.trim() || undefined,
        grossWeightGrams: Number(grossWeightGrams) > 0 ? Number(grossWeightGrams) : undefined,
        stoneWeightGrams: Number(stoneWeightGrams) > 0 ? Number(stoneWeightGrams) : undefined,
        netWeightGrams:
          Number(grossWeightGrams) > 0 || Number(stoneWeightGrams) > 0
            ? computeNetWeightGrams(grossWeightGrams, stoneWeightGrams)
            : undefined,
        huidNumber: huidNumber.trim() ? sanitizeHuidNumber(huidNumber) : undefined,
        defaultMakingCharge: Number(defaultMakingCharge) > 0 ? Number(defaultMakingCharge) : undefined,
        defaultMakingChargeType:
          Number(defaultMakingCharge) > 0 || metalType ? defaultMakingChargeType : undefined,
      };
      savedItem = nextNewItem;
    }

    const hadOpeningSerialsBefore = editingItem
      ? (data.serialNumbers || []).some((s) => s.itemId === editingItem.id && s.sourceType === 'OPENING_STOCK' && s.status === 'IN_STOCK')
      : false;

    if (onUpdateAppData && (trackSerialImei || openingSerialEntries.length > 0 || hadOpeningSerialsBefore)) {
      const nextItems = editingItem
        ? data.items.map((it) => (it.id === savedItem.id ? savedItem : it))
        : [savedItem, ...data.items];
      const nextSerials = reconcileOpeningSerialsForItem({
        serialNumbers: data.serialNumbers || [],
        item: savedItem,
        godownId: targetGodownId,
        godownName: resolvedLocationName,
        openingEntries: trackSerialImei ? openingSerialEntries : [],
      });
      onUpdateAppData({
        ...data,
        items: nextItems,
        serialNumbers: nextSerials,
      });
    } else if (editingItem && onUpdateItem) {
      onUpdateItem(savedItem);
    } else {
      onAddItem(savedItem);
    }

    setShowAddEditModal(false);
    setEditingItem(null);
  };

  // Batch Modal Handlers
  const openAddBatchModal = (presetItem?: ItemMaster) => {
    setBatchFormError(null);
    setEditingBatch(null);
    setBItemId(presetItem?.id || '');
    setBGodownId(presetItem?.defaultGodownId || '');
    setBBatchNumber('');
    setBMfgDate('');
    setBExpiryDate('');
    setBMrp(presetItem ? (presetItem.mrp || presetItem.salesPrice || 0) : 0);
    setBPurchaseRate(presetItem ? (presetItem.purchasePrice || 0) : 0);
    setBSalesRate(presetItem ? (presetItem.salesPrice || 0) : 0);
    setBQty(0);
    setBBarcode('');
    setBNotes('');
    setShowBatchModal(true);
  };

  const openEditBatchModal = (bat: ItemBatch) => {
    setBatchFormError(null);
    setEditingBatch(bat);
    setBItemId(bat.itemId);
    setBGodownId(bat.godownId);
    setBBatchNumber(bat.batchNumber);
    setBMfgDate(bat.mfgDate || '');
    setBExpiryDate(bat.expiryDate || '');
    setBMrp(bat.mrp || 0);
    setBPurchaseRate(bat.purchaseRate || 0);
    setBSalesRate(bat.salesRate || 0);
    setBQty(bat.availableQty || 0);
    setBBarcode(bat.barcode || '');
    setBNotes(bat.notes || '');
    setShowBatchModal(true);
  };

  const handleSubmitBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bItemId) {
      setBatchFormError(isHindi ? 'कृपया आइटम चुनें।' : 'Please select an item.');
      return;
    }
    if (!bGodownId) {
      setBatchFormError(isHindi ? 'कृपया गोदाम चुनें।' : 'Please select a godown.');
      return;
    }
    if (!bBatchNumber.trim()) {
      setBatchFormError(isHindi ? 'बैच नंबर आवश्यक है।' : 'Batch Number is required.');
      return;
    }
    if (bQty < 0) {
      setBatchFormError(isHindi ? 'मात्रा 0 से कम नहीं हो सकती।' : 'Quantity cannot be negative.');
      return;
    }
    const masterItem = data.items.find((i) => i.id === bItemId);
    const targetGodown = godowns.find((g) => g.id === bGodownId) || godowns[0];
    const nextBatch: ItemBatch = {
      id: editingBatch ? editingBatch.id : `bat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      itemId: bItemId,
      itemName: masterItem?.name || editingBatch?.itemName || 'Item',
      itemCode: masterItem?.code,
      godownId: targetGodown.id,
      godownName: targetGodown.name,
      batchNumber: bBatchNumber.trim(),
      mfgDate: bMfgDate || undefined,
      expiryDate: bExpiryDate || undefined,
      mrp: Number(bMrp) || undefined,
      purchaseRate: Number(bPurchaseRate) || 0,
      salesRate: Number(bSalesRate) || masterItem?.salesPrice || 0,
      initialQty: editingBatch ? Math.max(editingBatch.initialQty, Number(bQty) || 0) : (Number(bQty) || 0),
      availableQty: Number(bQty) || 0,
      barcode: bBarcode.trim() || generateEan13Barcode(`${bItemId}_${bBatchNumber}`),
      supplierInvoiceNo: editingBatch?.supplierInvoiceNo,
      purchaseBillId: editingBatch?.purchaseBillId,
      notes: bNotes.trim() || undefined,
      status: 'ACTIVE',
      createdAt: editingBatch?.createdAt || new Date().toISOString(),
    };
    nextBatch.status = computeBatchStatus(nextBatch);
    if (onSaveBatch) onSaveBatch(nextBatch);
    setShowBatchModal(false);
    setEditingBatch(null);
  };

  // Godown Modal Handlers
  const openAddGodownModal = () => {
    setGodownFormError(null);
    setEditingGodown(null);
    setGName('');
    setGCode('');
    setGAddress('');
    setGType('BRANCH_STORE');
    setGIsPosCounter(true);
    setGIsDefault(false);
    setGIsActive(true);
    setShowGodownModal(true);
  };

  const openEditGodownModal = (gdw: Godown) => {
    setGodownFormError(null);
    setEditingGodown(gdw);
    setGName(gdw.name);
    setGCode(gdw.code);
    setGAddress(gdw.address || '');
    setGType(gdw.godownType);
    setGIsPosCounter(gdw.isPosCounter);
    setGIsDefault(gdw.isDefault);
    setGIsActive(gdw.isActive);
    setShowGodownModal(true);
  };

  const handleSubmitGodown = (e: React.FormEvent) => {
    e.preventDefault();
    if (!gName.trim()) {
      setGodownFormError(isHindi ? 'गोदाम का नाम आवश्यक है।' : 'Godown name is required.');
      return;
    }
    const newGdw: Godown = {
      id: editingGodown ? editingGodown.id : `gdw_${Date.now()}`,
      name: gName.trim(),
      code: gCode.trim() || `GDW-${String(godowns.length + 1).padStart(2, '0')}`,
      address: gAddress.trim(),
      godownType: gType,
      isDefault: gIsDefault,
      isPosCounter: gIsPosCounter,
      isActive: gIsActive,
    };
    let nextList = editingGodown
      ? godowns.map((g) => (g.id === editingGodown.id ? newGdw : g))
      : [...godowns, newGdw];
    if (newGdw.isDefault) {
      nextList = nextList.map((g) => ({ ...g, isDefault: g.id === newGdw.id }));
    }
    if (onSaveGodowns) onSaveGodowns(nextList);
    setShowGodownModal(false);
    setEditingGodown(null);
  };

  const handleOpenTransferModal = () => {
    setTransferError(null);
    setTrFromGodownId('');
    setTrToGodownId('');
    setTrDate(new Date().toISOString().split('T')[0]);
    setTrRefNo('');
    setTrNotes('');
    setTrLines([{ id: `trl_${Date.now()}`, itemId: '', batchId: '', quantity: 0 }]);
    setShowTransferModal(true);
  };

  const handleSubmitStockTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError(null);
    if (!trFromGodownId || !trToGodownId) {
      setTransferError(isHindi ? 'स्रोत और गंतव्य दोनों गोदाम चुनें।' : 'Please select both source and destination godowns.');
      return;
    }
    if (trFromGodownId === trToGodownId) {
      setTransferError(isHindi ? 'स्रोत और गंतव्य गोदाम एक नहीं हो सकते।' : 'Source and Destination godowns must be different.');
      return;
    }
    if (trLines.length === 0 || trLines.some(l => !l.itemId || (Number(l.quantity) || 0) <= 0)) {
      setTransferError(isHindi ? 'कम से कम 1 वैध आइटम और मात्रा दर्ज करें।' : 'Please select an item and enter a valid transfer quantity.');
      return;
    }

    const fromObj = godowns.find((g) => g.id === trFromGodownId);
    const toObj = godowns.find((g) => g.id === trToGodownId);
    const lines: StockTransferLine[] = trLines.map((l) => {
      const itm = data.items.find((i) => i.id === l.itemId);
      const bat = batches.find((b) => b.id === l.batchId);
      return {
        id: l.id,
        itemId: l.itemId,
        itemName: itm?.name || 'Item',
        itemCode: itm?.code,
        unit: itm?.unit || 'PCS',
        batchId: l.batchId || undefined,
        batchNumber: bat?.batchNumber,
        expiryDate: bat?.expiryDate,
        mrp: bat?.mrp,
        quantity: Number(l.quantity) || 0,
      };
    });

    const newTransfer: StockTransfer = {
      id: `trf_${Date.now()}`,
      transferNumber: trRefNo.trim() || `ST-${Date.now().toString().slice(-4)}`,
      date: trDate,
      fromGodownId: trFromGodownId,
      fromGodownName: fromObj?.name || 'Source Godown',
      toGodownId: trToGodownId,
      toGodownName: toObj?.name || 'Destination Godown',
      items: lines,
      totalQuantity: lines.reduce((acc, x) => acc + x.quantity, 0),
      notes: trNotes.trim() || undefined,
      status: 'COMPLETED',
    };

    if (onExecuteStockTransfer) {
      const res = onExecuteStockTransfer(newTransfer);
      if (res && !res.ok) {
        setTransferError(res.error || 'Transfer validation failed.');
        return;
      }
    }
    setShowTransferModal(false);
  };

  // Check if item is used in invoices or purchase bills before deleting
  const checkItemUsage = (item: ItemMaster): { inSales: number; inPurchases: number } => {
    let inSales = 0;
    let inPurchases = 0;

    (data.invoices || []).forEach(inv => {
      if (inv.items.some(l => l.itemId === item.id || l.itemName.toLowerCase().trim() === item.name.toLowerCase().trim())) {
        inSales++;
      }
    });

    (data.purchaseInvoices || []).forEach(bill => {
      if (bill.items.some(l => l.itemId === item.id || l.itemName.toLowerCase().trim() === item.name.toLowerCase().trim())) {
        inPurchases++;
      }
    });

    return { inSales, inPurchases };
  };

  // Perform Quick Stock Adjustment
  const handlePerformStockAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAdjustItem) return;

    const newQty = Number(adjustNewQty);
    const commentText = adjustNotes.trim() || `${adjustReason} (${quickAdjustItem.name}: ${quickAdjustItem.currentStock || 0} -> ${newQty})`;
    if (onStockAdjustment) {
      onStockAdjustment(quickAdjustItem.id, newQty, adjustReason, commentText, adjustGodownId);
    } else if (onUpdateItem) {
      onUpdateItem({
        ...quickAdjustItem,
        currentStock: newQty,
        closingStockValue: undefined,
        importedClosingQty: undefined
      });
    }

    setQuickAdjustItem(null);
  };

  // Batch Negative Stock Clearance Handler
  const handleApplyBatchNegativeClearance = (e: React.FormEvent) => {
    e.preventDefault();
    setNegBatchNotice(null);

    const selectedNegItems = negativeStockItems.filter((it) => negSelectedIds[it.id]);
    if (selectedNegItems.length === 0) {
      setNegBatchNotice({
        type: 'err',
        text: isHindi ? 'कृपया कम से कम एक नेगेटिव स्टॉक आइटम चुनें।' : 'Please select at least one negative stock item to clear.'
      });
      return;
    }

    if (!negBatchComment.trim()) {
      setNegBatchNotice({
        type: 'err',
        text: isHindi
          ? 'कृपया कमेंट/कारण लिखें कि किस स्टॉक में और क्यों एडजस्टमेंट किया जा रहा है।'
          : 'Please enter a comment explaining which stock is being adjusted and why.'
      });
      return;
    }

    const batchPayload = selectedNegItems.map((it) => {
      const targetQty = Math.round((Number(negTargetQtys[it.id] ?? 0) || 0) * 1000) / 1000;
      return {
        itemId: it.id,
        newQuantity: targetQty,
        reason: negBatchReason,
        notes: `${negBatchComment.trim()} [${it.name}: ${it.currentStock || 0} → ${targetQty} ${it.unit || 'PCS'}]`,
        godownId: it.defaultGodownId || resolveDefaultGodownId(godowns)
      };
    });

    if (onBatchStockAdjustment) {
      onBatchStockAdjustment(batchPayload);
    } else if (onStockAdjustment) {
      batchPayload.forEach((adj) =>
        onStockAdjustment(adj.itemId, adj.newQuantity, adj.reason, adj.notes, adj.godownId)
      );
    }

    setNegBatchNotice({
      type: 'ok',
      text: isHindi
        ? `✅ ${batchPayload.length} नेगेटिव स्टॉक आइटम सफलतापूर्वक एडजस्ट और क्लियर किए गए!`
        : `✅ Successfully adjusted & cleared ${batchPayload.length} negative stock item(s)!`
    });
    setNegBatchComment('');
  };

  // Single Particular Stock Adjustment Handler
  const selectedSingleAdjItem = useMemo(
    () => data.items.find((i) => i.id === singleAdjItemId) || null,
    [data.items, singleAdjItemId]
  );

  const singleAdjSelectableItems = useMemo(() => {
    const q = singleAdjSearch.trim().toLowerCase();
    const list = !q
      ? data.items
      : data.items.filter(
          (it) =>
            it.name.toLowerCase().includes(q) ||
            (it.code || '').toLowerCase().includes(q) ||
            (it.category || '').toLowerCase().includes(q)
        );
    // Keep currently selected item reachable even if filter changes
    return list;
  }, [data.items, singleAdjSearch]);

  const handleApplySingleStockAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    setSingleAdjNotice(null);

    if (!selectedSingleAdjItem) {
      setSingleAdjNotice({
        type: 'err',
        text: isHindi ? 'कृपया कोई एक स्टॉक आइटम चुनें।' : 'Please select an item to adjust.'
      });
      return;
    }

    if (!singleAdjComment.trim()) {
      setSingleAdjNotice({
        type: 'err',
        text: isHindi
          ? 'कृपया विस्तृत कमेंट लिखें कि यह स्टॉक एडजस्टमेंट किस आइटम और किस कारण से किया जा रहा है।'
          : 'Please enter a comment explaining this stock adjustment and why it is needed.'
      });
      return;
    }

    const oldQty = Number(selectedSingleAdjItem.currentStock || 0);
    const inputVal = Number(singleAdjQtyInput) || 0;
    const computedNewQty =
      singleAdjMode === 'SET_FINAL'
        ? Math.round(inputVal * 1000) / 1000
        : Math.round((oldQty + inputVal) * 1000) / 1000;

    if (onStockAdjustment) {
      onStockAdjustment(
        selectedSingleAdjItem.id,
        computedNewQty,
        singleAdjReason,
        singleAdjComment.trim(),
        singleAdjGodownId
      );
    }

    setSingleAdjNotice({
      type: 'ok',
      text: isHindi
        ? `✅ "${selectedSingleAdjItem.name}" का स्टॉक ${oldQty} से ${computedNewQty} ${selectedSingleAdjItem.unit || 'PCS'} अपडेट हो गया।`
        : `✅ Adjusted "${selectedSingleAdjItem.name}": ${oldQty} → ${computedNewQty} ${selectedSingleAdjItem.unit || 'PCS'}.`
    });
    setSingleAdjComment('');
    setSingleAdjQtyInput(computedNewQty);
  };

  const filteredAdjustmentHistory = useMemo(() => {
    const q = adjHistorySearch.trim().toLowerCase();
    const list = (data.stockAdjustments || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    if (!q) return list;
    return list.filter(
      (adj) =>
        (adj.itemName || '').toLowerCase().includes(q) ||
        (adj.itemCode || '').toLowerCase().includes(q) ||
        (adj.reason || '').toLowerCase().includes(q) ||
        (adj.notes || '').toLowerCase().includes(q) ||
        (adj.godownName || '').toLowerCase().includes(q) ||
        (adj.adjustedBy || '').toLowerCase().includes(q)
    );
  }, [data.stockAdjustments, adjHistorySearch]);

  const exportAdjustmentRegisterCsv = () => {
    const headers = ['Date', 'Item Name', 'Item Code', 'Godown', 'Previous Stock', 'New Stock', 'Difference', 'Reason', 'Comments', 'Adjusted By'];
    const rows = filteredAdjustmentHistory.map((adj) => [
      adj.date,
      adj.itemName,
      adj.itemCode || '-',
      adj.godownName || 'Main Godown',
      adj.previousStock,
      adj.newStock,
      adj.difference,
      adj.reason,
      adj.notes || '',
      adj.adjustedBy || 'Admin'
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Stock_Adjustments_Register_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Selected Item for Movements View
  const selectedLedgerItem = useMemo(() => {
    return data.items.find(i => i.id === selectedLedgerItemId) || data.items[0];
  }, [data.items, selectedLedgerItemId]);

  const selectedItemMovements = useMemo(() => {
    if (!selectedLedgerItem) return [];
    return getItemStockMovements(selectedLedgerItem, data);
  }, [selectedLedgerItem, data]);

  const inventoryTabs: ModuleHeaderTab[] = [
    {
      id: 'items',
      label: isHindi ? 'स्टॉक मास्टर' : 'Items Master',
      icon: Package,
      badge: data.items.length,
    },
    {
      id: 'reorder',
      label: isHindi ? 'रीऑर्डर अलर्ट' : 'Reorder',
      icon: AlertTriangle,
      badge: valuationReport.lowStockCount > 0 ? valuationReport.lowStockCount : undefined,
    },
    {
      id: 'valuation',
      label: isHindi ? 'स्टॉक मूल्यांकन' : 'Valuation',
      icon: TrendingUp,
    },
    {
      id: 'movements',
      label: isHindi ? 'स्टॉक लेजर' : 'Stock Ledger',
      icon: History,
    },
    ...(showMedicalFields
      ? [
          {
            id: 'batches',
            label: isHindi ? 'बैच व एक्सपायरी' : 'Batches (FEFO)',
            icon: Calendar,
            badge: (batchStats.expiredBatchesCount + batchStats.expiringSoonCount) > 0
              ? batchStats.expiredBatchesCount + batchStats.expiringSoonCount
              : undefined,
          },
          {
            id: 'expiry_alerts',
            label: isHindi ? 'निकट-एक्सपायरी' : 'Expiry Alerts',
            icon: ShieldAlert,
            badge: expiryAlertCounts.totalAlerts > 0 ? expiryAlertCounts.totalAlerts : undefined,
          },
        ]
      : []),
    ...(showSerialImeiFields
      ? [{
          id: 'serials',
          label: isHindi ? 'IMEI / सीरियल' : 'IMEI / Serials',
          icon: Smartphone,
          badge: `${serialStats.inStock}/${serialStats.total}`,
        }]
      : []),
    ...(variantFeaturesActive
      ? [{
          id: 'variant_matrix',
          label: isHindi ? 'साइज × कलर' : 'Size × Color',
          icon: LayoutGrid,
          badge: buildVariantMatrixGroups(data.items || []).length,
        }]
      : []),
    ...(showManufacturingFields
      ? [{
          id: 'production_bom',
          label: isHindi ? 'उत्पादन / BOM' : 'Production & BOM',
          icon: Factory,
          badge: bomRecipes.length,
        }]
      : []),
    {
      id: 'godowns',
      label: isHindi ? 'मल्टी-गोदाम' : 'Godowns',
      icon: Warehouse,
      badge: godowns.length,
    },
    {
      id: 'adjustments',
      label: isHindi ? 'एडजस्टमेंट' : 'Adjustments',
      icon: SlidersHorizontal,
      badge: negativeStockItems.length > 0 ? negativeStockItems.length : (data.stockAdjustments || []).length,
    },
  ];

  const activeInventoryFilterCount =
    (search.trim() ? 1 : 0) +
    (categoryFilter !== 'ALL' ? 1 : 0) +
    (stockStatusFilter !== 'ALL' ? 1 : 0);

  const filteredItemsTotals = filteredItems.reduce(
    (acc, item) => {
      const qty = Number(item.currentStock || 0);
      const valRow = valuationById.get(item.id);
      const costVal = valRow ? valRow.valuationAmount : qty * (Number(item.purchasePrice) || 0);
      acc.qty += qty;
      acc.costVal += costVal;
      return acc;
    },
    { qty: 0, costVal: 0 }
  );

  return (
    <div className="w-full space-y-3 pb-8 font-sans">
      {/* Single Slim Top Header Bar with View & Options Drawer */}
      <ModuleHeaderBar
        title={isHindi ? 'इन्वेंटरी एवं स्टॉक' : 'Inventory & Stock'}
        badge={`${valuationReport.totalItems} SKUs`}
        tabs={inventoryTabs}
        activeTab={activeSubTab}
        onTabChange={(id) => setActiveSubTab(id as any)}
        isHindi={isHindi}
        activeFilterCount={activeInventoryFilterCount}
        primaryActions={
          perms.canCreateEditMasters ? (
            <button
              type="button"
              onClick={openAddModal}
              className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-1.5 text-xs transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isHindi ? 'नया आइटम' : 'Add Item'}</span>
            </button>
          ) : undefined
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs">
            {/* Search & Filters */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                {isHindi ? 'खोजें व फ़िल्टर' : 'Search & Filter Items'}
              </span>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isHindi ? 'नाम, कोड, HSN या लोकेशन खोजें...' : 'Search by name, code, HSN, salt, brand...'}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-lg pl-8 pr-7 py-1.5 text-xs focus:outline-none focus:border-indigo-500"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none cursor-pointer"
                >
                  <option value="ALL">{isHindi ? 'सभी श्रेणियां' : 'All Categories'}</option>
                  {distinctCategories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>

                <select
                  value={stockStatusFilter}
                  onChange={(e) => setStockStatusFilter(e.target.value as any)}
                  className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none cursor-pointer"
                >
                  <option value="ALL">{isHindi ? 'सभी स्टॉक स्थिति' : 'All Stock Status'}</option>
                  <option value="NEGATIVE_STOCK">{isHindi ? `नेगेटिव (${negativeStockItems.length})` : `Negative (${negativeStockItems.length})`}</option>
                  <option value="IN_STOCK">{isHindi ? 'पर्याप्त स्टॉक' : 'In Stock'}</option>
                  <option value="LOW_STOCK">{isHindi ? 'कम स्टॉक' : 'Low Stock'}</option>
                  <option value="OUT_OF_STOCK">{isHindi ? 'आउट ऑफ स्टॉक' : 'Out of Stock'}</option>
                </select>
              </div>

              {activeInventoryFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategoryFilter('ALL');
                    setStockStatusFilter('ALL');
                  }}
                  className="text-[11px] font-bold text-indigo-500 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{isHindi ? 'फ़िल्टर रीसेट करें' : 'Reset Active Filters'}</span>
                </button>
              )}
            </div>

            {/* Specialized Tools */}
            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                {isHindi ? 'इन्वेंटरी टूल्स व एक्शन' : 'Inventory Tools & Quick Actions'}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {showSerialImeiFields && (
                  <button
                    type="button"
                    onClick={() => {
                      setSerialLookupQuery('');
                      setSelectedSerialRecord(null);
                      setShowSerialLookupModal(true);
                    }}
                    className="flex items-center justify-center gap-1.5 bg-violet-600 hover:bg-violet-500 text-white hv-keep-white font-bold text-[11px] px-2.5 py-2 rounded-lg cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'IMEI खोज' : 'IMEI Lookup'}</span>
                  </button>
                )}
                {onOpenBarcodePos && (
                  <button
                    type="button"
                    onClick={onOpenBarcodePos}
                    className="flex items-center justify-center gap-1.5 bg-cyan-600 hover:bg-cyan-500 text-white hv-keep-white font-bold text-[11px] px-2.5 py-2 rounded-lg cursor-pointer"
                  >
                    <ScanBarcode className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'बारकोड POS' : 'Barcode POS'}</span>
                  </button>
                )}
                {perms.canCreateEditMasters && variantFeaturesActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setMxBaseName('');
                      setMxBrand('');
                      setMxArticleNo('');
                      setMxFabric('');
                      setMxCategory('Textiles & Garments');
                      setMxUnit('PCS');
                      setMxHsn('6205');
                      setMxTaxRate(5);
                      setMxPurchasePrice(0);
                      setMxSalesPrice(0);
                      setMxMrp(0);
                      setMxDefaultQty(5);
                      setMxSelectedSizes(['S', 'M', 'L', 'XL']);
                      setMxSelectedColors(['Black', 'Blue']);
                      setMxCellStocks({});
                      setMxError(null);
                      setShowMatrixGeneratorModal(true);
                    }}
                    className="flex items-center justify-center gap-1.5 bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold text-[11px] px-2.5 py-2 rounded-lg cursor-pointer"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'साइज × कलर' : 'Size × Color'}</span>
                  </button>
                )}
                {perms.canCreateEditMasters && (
                  <button
                    type="button"
                    onClick={() => setShowStockSmartMergeModal(true)}
                    className="flex items-center justify-center gap-1.5 hv-pill-indigo border font-bold text-[11px] px-2.5 py-2 rounded-lg cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'AI स्टॉक मर्ज' : 'AI Smart Merge'}</span>
                  </button>
                )}
                {perms.canCreateEditMasters && (
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('adjustments')}
                    className="flex items-center justify-center gap-1.5 hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-amber-500 font-bold text-[11px] px-2.5 py-2 rounded-lg cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'एडजस्टमेंट' : 'Adjust Stock'}</span>
                  </button>
                )}
              </div>
            </div>

            {perms.canExportData && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                  {isHindi ? 'प्रिंट व एक्सपोर्ट' : 'Print & Export'}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => printInventoryValuationReport(data, valuationMethod, isHindi)}
                    className="flex items-center justify-center gap-1.5 hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-[11px] px-2.5 py-2 rounded-lg cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{isHindi ? 'प्रिंट रिपोर्ट' : 'Print Statement'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportInventoryValuationCSV(data, valuationMethod)}
                    className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-[11px] px-2.5 py-2 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'CSV एक्सपोर्ट' : 'Export CSV'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        }
      />

      {/* Ultra-Slim 1-Row KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div
          onClick={() => {
            setActiveSubTab('valuation');
            setValuationMethod('WAC');
            setValCategoryFilter('ALL');
          }}
          className="hv-surface border border-[var(--border-primary)] rounded-xl py-2.5 px-3 cursor-pointer hover:border-indigo-500/50 transition min-w-0 overflow-hidden flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
              {isHindi ? 'कुल लागत मूल्य' : 'Inventory Cost'}
            </span>
            <span className="text-[10px] font-mono text-indigo-700 dark:text-indigo-300 font-bold shrink-0 whitespace-nowrap">{valuationReport.totalStockUnits} Qty</span>
          </div>
          <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-1 truncate">
            {formatCurrency(valuationReport.totalCostValuation, currency)}
          </div>
        </div>

        <div
          onClick={() => {
            setActiveSubTab('valuation');
            setValuationMethod('SALES');
            setValCategoryFilter('ALL');
          }}
          className="hv-surface border border-[var(--border-primary)] rounded-xl py-2.5 px-3 cursor-pointer hover:border-emerald-500/50 transition min-w-0 overflow-hidden flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
              {isHindi ? 'बिक्री मूल्य' : 'Realizable Value'}
            </span>
            <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 font-bold shrink-0 whitespace-nowrap">
              {valuationReport.overallProfitMarginPercent.toFixed(1)}%
            </span>
          </div>
          <div className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums mt-1 truncate">
            {formatCurrency(valuationReport.totalSalesValuation, currency)}
          </div>
        </div>

        <div
          onClick={() => setActiveSubTab('reorder')}
          className={`border rounded-xl py-2.5 px-3 cursor-pointer transition min-w-0 overflow-hidden flex flex-col justify-between ${
            valuationReport.lowStockCount > 0
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700/60 hover:border-amber-500'
              : 'hv-surface border-[var(--border-primary)] hover:border-amber-400/50'
          }`}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className={`text-[11px] font-bold uppercase tracking-wider truncate ${
              valuationReport.lowStockCount > 0
                ? 'text-amber-900 dark:text-amber-200'
                : 'text-slate-600 dark:text-slate-300'
            }`}>
              {isHindi ? 'रीऑर्डर अलर्ट' : 'Reorder Alerts'}
            </span>
            <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${valuationReport.lowStockCount > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500 dark:text-slate-400'}`} />
          </div>
          <div className={`text-sm sm:text-base font-bold font-mono tabular-nums mt-1 truncate ${
            valuationReport.lowStockCount > 0
              ? 'text-slate-900 dark:text-amber-100'
              : 'text-slate-900 dark:text-white'
          }`}>
            {valuationReport.lowStockCount}{' '}
            <span className={`text-[11px] font-sans font-semibold ${
              valuationReport.lowStockCount > 0
                ? 'text-amber-800 dark:text-amber-200'
                : 'text-slate-600 dark:text-slate-300'
            }`}>
              {isHindi ? 'आइटम' : 'Items'}
            </span>
          </div>
        </div>

        <div
          onClick={() => setActiveSubTab('items')}
          className="hv-surface border border-[var(--border-primary)] rounded-xl py-2.5 px-3 cursor-pointer hover:border-indigo-500/50 transition min-w-0 overflow-hidden flex flex-col justify-between"
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
              {isHindi ? 'मास्टर आइटम' : 'Master SKUs'}
            </span>
            <span className="text-[10px] font-mono text-indigo-700 dark:text-indigo-300 font-bold shrink-0 whitespace-nowrap">{distinctCategories.length} Cat</span>
          </div>
          <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-1 truncate">
            {valuationReport.totalItems}{' '}
            <span className="text-[11px] font-sans font-medium text-slate-600 dark:text-slate-300">{isHindi ? 'आइटम' : 'SKUs'}</span>
          </div>
        </div>
      </div>

      {/* Active Filter Pill Strip (only shown when filters are active) */}
      {activeInventoryFilterCount > 0 && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-xl py-1.5 px-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-[var(--text-muted)]">{isHindi ? 'सक्रिय फ़िल्टर:' : 'Active filters:'}</span>
            {search.trim() && (
              <span className="hv-pill-indigo border px-2 py-0.5 rounded-md font-mono text-[11px]">"{search.trim()}"</span>
            )}
            {categoryFilter !== 'ALL' && (
              <span className="hv-pill-slate border px-2 py-0.5 rounded-md text-[11px]">{categoryFilter}</span>
            )}
            {stockStatusFilter !== 'ALL' && (
              <span className="hv-pill-amber border px-2 py-0.5 rounded-md text-[11px]">{stockStatusFilter}</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategoryFilter('ALL');
              setStockStatusFilter('ALL');
            }}
            className="text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
          >
            {isHindi ? 'सभी साफ़ करें' : 'Clear all'}
          </button>
        </div>
      )}

      {/* VIEW 1: All Stock Items Master */}
      {activeSubTab === 'items' && (
        <div className="space-y-3">
          {/* Items Table */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
            <div className="overflow-x-auto">
              <table className="hidden md:table w-full text-left border-collapse text-xs text-[var(--text-secondary)]">
                <thead className="hv-elevated">
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-2.5 w-10 text-center">#</th>
                    <th className="py-2.5 px-3 min-w-[200px]">{isHindi ? 'आइटम नाम' : 'Item Name'}</th>
                    <th className="py-2.5 px-2.5 whitespace-nowrap">{isHindi ? 'SKU / बारकोड' : 'SKU / Barcode'}</th>
                    <th className="py-2.5 px-2 text-center whitespace-nowrap">HSN</th>
                    <th className="py-2.5 px-2.5 whitespace-nowrap">{isHindi ? 'श्रेणी' : 'Category'}</th>
                    <th className="py-2.5 px-2.5 whitespace-nowrap">{isHindi ? 'गोदाम' : 'Godown'}</th>
                    <th className="py-2.5 px-2 text-center whitespace-nowrap">{isHindi ? 'इकाई' : 'Unit'}</th>
                    <th className="py-2.5 px-2.5 text-right whitespace-nowrap">{isHindi ? 'लागत दर' : 'Cost Price'}</th>
                    <th className="py-2.5 px-2.5 text-right whitespace-nowrap">{isHindi ? 'बिक्री दर' : 'Selling Price'}</th>
                    <th className="py-2.5 px-2.5 text-right whitespace-nowrap">{isHindi ? 'स्टॉक मात्रा' : 'Stock Qty'}</th>
                    <th className="py-2.5 px-2 text-right whitespace-nowrap">{isHindi ? 'रीऑर्डर' : 'Reorder Pt.'}</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">{isHindi ? 'मूल्यांकन' : 'Valuation'}</th>
                    <th className="py-2.5 px-2.5 text-center whitespace-nowrap">{isHindi ? 'कार्रवाई' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-12 text-center text-[var(--text-muted)]">
                        <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
                        <p>{isHindi ? 'कोई आइटम नहीं मिला।' : 'No inventory items match your search or filter.'}</p>
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item, idx) => {
                      const stock = Number(item.currentStock || 0);
                      const reorderPoint = Number(item.minStockLevel || item.minStockAlert || 5);
                      const isLow = stock > 0 && stock <= reorderPoint;
                      const isOut = stock <= 0;
                      const valRow = valuationById.get(item.id);
                      const costValuation = valRow ? valRow.valuationAmount : stock * (Number(item.purchasePrice) || 0);
                      const godownName = godowns.find(g => g.id === item.defaultGodownId)?.name || item.location || 'Main Godown';
                      const barcodeVal = resolveUniqueItemBarcode(item);

                      return (
                        <tr key={item.id} className="hover:bg-[var(--hover-surface)] transition">
                          <td className="py-2.5 px-2.5 text-center text-[var(--text-muted)] font-mono text-[11px] tabular-nums">
                            {idx + 1}
                          </td>

                          {/* Item Name (clickable to open Stock Ledger) */}
                          <td className="py-2.5 px-3 max-w-[260px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {item.foodType && (
                                <span
                                  className={`inline-flex items-center justify-center w-3 h-3 rounded-sm border shrink-0 ${
                                    item.foodType === 'NON_VEG'
                                      ? 'border-rose-500'
                                      : item.foodType === 'EGG'
                                      ? 'border-amber-500'
                                      : 'border-emerald-500'
                                  }`}
                                  title={item.foodType}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      item.foodType === 'NON_VEG'
                                        ? 'bg-rose-500'
                                        : item.foodType === 'EGG'
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-500'
                                    }`}
                                  />
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedLedgerItemId(item.id);
                                  setShowItemLedgerModal(item);
                                }}
                                className="font-bold text-slate-900 dark:text-white cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 text-left truncate"
                                title={isHindi ? `${item.name} — स्टॉक लेजर खोलें` : `${item.name} — Click to view Stock Ledger`}
                              >
                                {item.name}
                              </button>
                            </div>
                            {(item.brand || item.variantSize || item.variantColor || isOut || isLow || (item.drugScheduleTag && item.drugScheduleTag !== 'NORMAL')) && (
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                {item.brand && (
                                  <span className="bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[9.5px] font-semibold px-1.5 py-0.2 rounded">
                                    {item.brand}
                                  </span>
                                )}
                                {item.variantSize && (
                                  <span className="bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[9.5px] font-mono font-bold px-1.5 py-0.2 rounded">
                                    {item.variantSize}
                                  </span>
                                )}
                                {item.variantColor && (
                                  <span className="bg-cyan-50 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800 text-[9.5px] font-semibold px-1.5 py-0.2 rounded">
                                    {item.variantColor}
                                  </span>
                                )}
                                {item.drugScheduleTag && item.drugScheduleTag !== 'NORMAL' && (
                                  <span className="bg-rose-600 text-white hv-keep-white text-[9.5px] font-bold px-1.5 py-0.2 rounded uppercase">
                                    {item.drugScheduleTag === 'SCHEDULE_H1' ? 'H1' : item.drugScheduleTag === 'NARCOTIC' ? 'NRX' : 'Sch H'}
                                  </span>
                                )}
                                {isOut ? (
                                  <span className="bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[9.5px] font-bold px-1.5 py-0.2 rounded">
                                    {isHindi ? 'शून्य' : 'OUT'}
                                  </span>
                                ) : isLow ? (
                                  <span className="bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[9.5px] font-bold px-1.5 py-0.2 rounded">
                                    {isHindi ? 'कम' : 'LOW'}
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </td>

                          {/* SKU / Barcode */}
                          <td className="py-2.5 px-2.5 font-mono text-[11px] whitespace-nowrap">
                            {item.code && (
                              <div className="font-semibold text-indigo-700 dark:text-indigo-300 truncate max-w-[120px]">{item.code}</div>
                            )}
                            <div className="text-[10.5px] text-slate-600 dark:text-slate-400 flex items-center gap-1 truncate max-w-[130px]">
                              <Barcode className="w-3 h-3 shrink-0 opacity-70" />
                              <span className="truncate">{barcodeVal}</span>
                            </div>
                          </td>

                          {/* HSN */}
                          <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {item.hsnSacCode || '—'}
                          </td>

                          {/* Category */}
                          <td className="py-2.5 px-2.5 max-w-[130px]">
                            <span className="inline-block truncate max-w-[120px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md text-[10.5px] font-medium">
                              {item.category || 'General'}
                            </span>
                          </td>

                          {/* Godown */}
                          <td className="py-2.5 px-2.5 max-w-[130px]">
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-[120px]" title={godownName}>
                              <Warehouse className="w-3 h-3 shrink-0 text-slate-500" />
                              <span className="truncate">{godownName}</span>
                            </span>
                          </td>

                          {/* Unit */}
                          <td className="py-2.5 px-2 text-center font-bold text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {item.unit || 'PCS'}
                          </td>

                          {/* Cost Price */}
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {formatCurrency(item.purchasePrice || 0, currency)}
                          </td>

                          {/* Selling Price */}
                          <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="font-bold text-emerald-700 dark:text-emerald-300">
                              {formatCurrency(item.salesPrice || item.sellingPrice || 0, currency)}
                            </div>
                            {item.mrp && item.mrp > 0 && (
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                MRP: {formatCurrency(item.mrp, currency)}
                              </div>
                            )}
                          </td>

                          {/* Stock Qty */}
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedLedgerItemId(item.id);
                                setShowItemLedgerModal(item);
                              }}
                              className={`font-mono tabular-nums font-bold cursor-pointer hover:underline ${
                                isOut
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : isLow
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                              title={isHindi ? 'स्टॉक लेजर खोलें' : 'View Stock Movement Ledger'}
                            >
                              {stock}
                            </button>
                            <div className="w-16 ml-auto hv-progress-track h-1 rounded-full overflow-hidden mt-1">
                              <div
                                className={`h-full rounded-full ${
                                  isOut ? 'bg-rose-500' : isLow ? 'bg-amber-500' : 'bg-emerald-500'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(5, (stock / (reorderPoint * 3 || 15)) * 100))}%` }}
                              />
                            </div>
                          </td>

                          {/* Reorder Pt. */}
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {reorderPoint}
                          </td>

                          {/* Valuation */}
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            {formatCurrency(costValuation, currency)}
                          </td>

                          {/* Labeled Actions ▾ Dropdown Button */}
                          <td className="py-2 px-2.5 text-center whitespace-nowrap" data-inv-actions-menu="true">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (openActionMenu?.item.id === item.id) {
                                  setOpenActionMenu(null);
                                  return;
                                }
                                const rect = e.currentTarget.getBoundingClientRect();
                                const spaceBelow = window.innerHeight - rect.bottom;
                                const isBottomRow = filteredItems.length >= 3 && idx >= filteredItems.length - 2;
                                const openUpward =
                                  (spaceBelow < 240 || (isBottomRow && spaceBelow < 270)) && rect.top > 210;
                                setOpenActionMenu({
                                  item,
                                  top: rect.bottom + 4,
                                  bottom: window.innerHeight - rect.top + 4,
                                  right: Math.max(12, window.innerWidth - rect.right),
                                  openUpward,
                                  barcodeVal,
                                  godownName,
                                });
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                                openActionMenu?.item.id === item.id
                                  ? 'bg-indigo-600 border-indigo-500 text-white hv-keep-white shadow-sm'
                                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                              }`}
                              aria-expanded={openActionMenu?.item.id === item.id}
                              aria-haspopup="menu"
                            >
                              <span>{isHindi ? 'एक्शन' : 'Actions'}</span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform ${
                                  openActionMenu?.item.id === item.id ? 'rotate-180' : ''
                                }`}
                              />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {filteredItems.length > 0 && (
                  <tfoot>
                    <tr className="hv-elevated border-t-2 border-slate-200 dark:border-slate-700 font-bold text-xs text-slate-900 dark:text-white">
                      <td colSpan={9} className="py-2.5 px-3 text-right uppercase tracking-wider">
                        {isHindi ? `कुल योग (${filteredItems.length} आइटम):` : `Grand Total (${filteredItems.length} SKUs):`}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                        {filteredItemsTotals.qty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}
                      </td>
                      <td></td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-700 dark:text-indigo-300 text-sm whitespace-nowrap">
                        {formatCurrency(filteredItemsTotals.costVal, currency)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                )}
              </table>

              {/* Unclipped High-Contrast Portal Dropdown Menu (Auto-flips upward on bottom rows) */}
              {openActionMenu &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div
                    role="menu"
                    data-inv-actions-menu="true"
                    style={
                      openActionMenu.openUpward
                        ? { position: 'fixed', bottom: openActionMenu.bottom, right: openActionMenu.right }
                        : { position: 'fixed', top: openActionMenu.top, right: openActionMenu.right }
                    }
                    className="z-50 w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl py-1.5 text-left"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        const targetItem = openActionMenu.item;
                        setOpenActionMenu(null);
                        setSelectedLedgerItemId(targetItem.id);
                        setShowItemLedgerModal(targetItem);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer transition"
                    >
                      <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>{isHindi ? 'स्टॉक लेजर देखें' : 'View Stock Ledger'}</span>
                    </button>

                    {perms.canCreateEditMasters && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          const targetItem = openActionMenu.item;
                          setOpenActionMenu(null);
                          openEditModal(targetItem);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
                      >
                        <Edit3 className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                        <span>{isHindi ? 'आइटम संपादित करें' : 'Edit Item'}</span>
                      </button>
                    )}

                    {perms.canCreateEditMasters && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          const targetItem = openActionMenu.item;
                          setOpenActionMenu(null);
                          setQuickAdjustItem(targetItem);
                          setAdjustNewQty(targetItem.currentStock || 0);
                          setAdjustGodownId(targetItem.defaultGodownId || resolveDefaultGodownId(godowns));
                          setAdjustReason('Physical Count Discrepancy');
                          setAdjustNotes('');
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-amber-50 dark:hover:bg-amber-950/50 hover:text-amber-800 dark:hover:text-amber-300 cursor-pointer transition"
                      >
                        <SlidersHorizontal className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>{isHindi ? 'स्टॉक समायोजित करें' : 'Adjust Stock'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        const { item: targetItem, barcodeVal: bVal, godownName: gName } = openActionMenu;
                        setOpenActionMenu(null);
                        setBatchBarcodeTargets(null);
                        setBarcodePrintTarget({
                          itemId: targetItem.id,
                          itemName: targetItem.name,
                          itemCode: targetItem.code,
                          barcode: bVal,
                          price: targetItem.salesPrice || targetItem.sellingPrice,
                          wholesalePrice: targetItem.wholesalePrice,
                          mrp: targetItem.mrp,
                          unit: targetItem.unit,
                          godownName: gName,
                          brand: targetItem.brand,
                          articleStyleNo: targetItem.articleStyleNo,
                          variantSize: targetItem.variantSize,
                          variantColor: targetItem.variantColor,
                          fabricMaterial: targetItem.fabricMaterial,
                          metalType: targetItem.metalType,
                          purity: targetItem.purity,
                          grossWeightGrams: targetItem.grossWeightGrams,
                          netWeightGrams: targetItem.netWeightGrams,
                          huidNumber: targetItem.huidNumber,
                        });
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-cyan-50 dark:hover:bg-cyan-950/50 hover:text-cyan-800 dark:hover:text-cyan-300 cursor-pointer transition"
                    >
                      <Barcode className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                      <span>{isHindi ? 'बारकोड प्रिंट करें' : 'Print Barcode'}</span>
                    </button>

                    {perms.canDeleteRecords && (
                      <>
                        <div className="my-1 border-t border-slate-200 dark:border-slate-700" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            const targetItem = openActionMenu.item;
                            setOpenActionMenu(null);
                            setDeleteConfirmItem(targetItem);
                          }}
                          className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer transition"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span>{isHindi ? 'आइटम हटाएं' : 'Delete Item'}</span>
                        </button>
                      </>
                    )}
                  </div>,
                  document.body
                )}

              {/* Mobile-First Card View (< 768px) with 44px+ tap targets */}
              <div className="md:hidden divide-y divide-[var(--border-primary)] p-2">
                {filteredItems.length === 0 ? (
                  <div className="py-12 text-center text-[var(--text-muted)] text-xs">
                    <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p>{isHindi ? 'कोई आइटम नहीं मिला।' : 'No inventory items match your search or filter.'}</p>
                  </div>
                ) : (
                  filteredItems.map((item) => {
                    const stock = Number(item.currentStock || 0);
                    const reorderPoint = Number(item.minStockLevel || item.minStockAlert || 5);
                    const isLow = stock > 0 && stock <= reorderPoint;
                    const isOut = stock <= 0;
                    return (
                      <div
                        key={`mob-item-${item.id}`}
                        className="p-3.5 space-y-3 rounded-2xl mb-2.5 bg-[var(--bg-elevated)] border border-[var(--border-primary)] shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-extrabold text-sm sm:text-base text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                              {item.foodType && (
                                <span
                                  className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-sm border shrink-0 ${
                                    item.foodType === 'NON_VEG'
                                      ? 'border-rose-500'
                                      : item.foodType === 'EGG'
                                      ? 'border-amber-500'
                                      : 'border-emerald-500'
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      item.foodType === 'NON_VEG'
                                        ? 'bg-rose-500'
                                        : item.foodType === 'EGG'
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-500'
                                    }`}
                                  />
                                </span>
                              )}
                              <span>{item.name}</span>
                              {item.defaultPortion && (
                                <span className="hv-pill-emerald border text-[9px] font-bold px-1.5 py-0.5 rounded">
                                  {item.defaultPortion}
                                </span>
                              )}
                              {item.brand && (
                                <span className="hv-pill-indigo border text-[9px] font-bold px-1.5 py-0.5 rounded">
                                  {item.brand}
                                </span>
                              )}
                              {item.variantSize && (
                                <span className="hv-pill-amber border text-[9px] font-mono font-black px-1.5 py-0.5 rounded">
                                  {item.variantSize}
                                </span>
                              )}
                              {item.variantColor && (
                                <span className="hv-pill-cyan border text-[9px] font-bold px-1.5 py-0.5 rounded">
                                  {item.variantColor}
                                </span>
                              )}
                              {item.modelVariant && (
                                <span className="hv-pill-slate border text-[9px] font-semibold px-1.5 py-0.5 rounded">
                                  {item.modelVariant}
                                </span>
                              )}
                              {(item.metalType || item.purity) && (
                                <span className="hv-pill-amber border text-[9px] font-bold px-1.5 py-0.5 rounded">
                                  {[item.metalType, item.purity].filter(Boolean).join(' • ')}
                                </span>
                              )}
                              {item.netWeightGrams !== undefined && item.netWeightGrams > 0 && (
                                <span className="hv-pill-cyan border text-[9px] font-mono font-bold px-1.5 py-0.5 rounded">
                                  {Number(item.netWeightGrams).toFixed(3)}g
                                </span>
                              )}
                              {item.huidNumber && (
                                <span className="hv-pill-indigo border text-[9px] font-mono font-bold px-1.5 py-0.5 rounded">
                                  {item.huidNumber}
                                </span>
                              )}
                              {item.drugScheduleTag && item.drugScheduleTag !== 'NORMAL' && (
                                <span className="bg-rose-600 text-white hv-keep-white text-[9px] font-black px-1.5 py-0.5 rounded uppercase">
                                  {item.drugScheduleTag === 'SCHEDULE_H1' ? 'H1' : item.drugScheduleTag === 'NARCOTIC' ? 'NARC' : 'H'}
                                </span>
                              )}
                            </div>
                            {item.saltComposition && (
                              <div className="text-[11px] text-cyan-600 dark:text-cyan-400 font-semibold mt-0.5">
                                {item.saltComposition}
                              </div>
                            )}
                            <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5 flex-wrap">
                              {item.code && <span className="font-mono text-indigo-500 font-bold">{item.code}</span>}
                              {item.warrantyMonths && item.warrantyMonths > 0 && (
                                <span className="hv-pill-emerald border px-1.5 py-0.2 rounded text-[10px] font-bold">
                                  {item.warrantyMonths}M Warranty
                                </span>
                              )}
                              {(item.trackSerialImei || (inStockSerialCountByItem.get(item.id) || 0) > 0) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSerialLookupQuery(item.name);
                                    setSerialLookupStatusFilter('IN_STOCK');
                                    setSelectedSerialRecord(null);
                                    setShowSerialLookupModal(true);
                                  }}
                                  className="bg-violet-600/15 border border-violet-500/40 text-violet-500 px-1.5 py-0.2 rounded text-[10px] font-black"
                                >
                                  {inStockSerialCountByItem.get(item.id) || 0} IMEI
                                </button>
                              )}
                              {item.packSize && (
                                <span className="hv-pill-cyan border px-1.5 py-0.2 rounded text-[10px] font-semibold">
                                  {item.packSize}
                                </span>
                              )}
                              <span className="hv-pill-slate border px-1.5 py-0.2 rounded text-[10px]">
                                {item.category || 'General'}
                              </span>
                            </div>
                          </div>
                          {isOut ? (
                            <span className="hv-pill-rose border text-[10px] font-bold px-2 py-0.5 rounded shrink-0">
                              OUT OF STOCK
                            </span>
                          ) : isLow ? (
                            <span className="hv-pill-amber border text-[10px] font-bold px-2 py-0.5 rounded shrink-0">
                              LOW STOCK
                            </span>
                          ) : (
                            <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded shrink-0">
                              IN STOCK
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs font-mono bg-[var(--bg-surface)] p-2.5 rounded-xl border border-[var(--border-subtle)]">
                          <div>
                            <span className="text-[10px] text-[var(--text-muted)] uppercase block">Selling Price</span>
                            <span className="font-black text-emerald-500 text-sm">
                              {formatCurrency(item.salesPrice || item.sellingPrice || 0, currency)}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-[var(--text-muted)] uppercase block">Available Qty</span>
                            <span className={`font-black text-sm ${isOut ? 'text-rose-500' : (isLow ? 'text-amber-500' : 'text-indigo-500')}`}>
                              {stock} {item.unit || 'PCS'}
                            </span>
                          </div>
                        </div>

                        {/* Tap-Friendly Actions (min-height: 44px) */}
                        <div className="flex items-center gap-2 pt-1">
                          {perms.canCreateEditMasters && (
                            <button
                              type="button"
                              onClick={() => {
                                setQuickAdjustItem(item);
                                setAdjustNewQty(item.currentStock || 0);
                                setAdjustGodownId(item.defaultGodownId || resolveDefaultGodownId(godowns));
                                setAdjustReason('Physical Count Discrepancy');
                                setAdjustNotes('');
                              }}
                              className="flex-1 min-h-[44px] px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 shadow-md shadow-amber-600/20"
                            >
                              <SlidersHorizontal className="w-4 h-4" />
                              <span>{isHindi ? 'स्टॉक बदलें' : 'Adjust Stock'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedLedgerItemId(item.id);
                              setShowItemLedgerModal(item);
                            }}
                            className="min-h-[44px] min-w-[44px] px-3 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-xl text-indigo-500 flex items-center justify-center transition cursor-pointer active:scale-95 shadow-sm"
                            title="Stock History"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          {perms.canCreateEditMasters && (
                            <button
                              type="button"
                              onClick={() => openEditModal(item)}
                              className="min-h-[44px] min-w-[44px] px-3 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] flex items-center justify-center transition cursor-pointer active:scale-95 shadow-sm"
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
        </div>
      )}

      {/* VIEW 2: Reorder Point & Low Stock Alerts */}
      {activeSubTab === 'reorder' && (
        <div className="space-y-3">
          <div className="hv-pill-amber border py-2.5 px-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <div>
                <h3 className="font-bold text-[var(--text-primary)] text-xs sm:text-sm">
                  {isHindi ? 'रीऑर्डर एवं न्यूनतम स्टॉक अलर्ट' : 'Automated Reorder Point Alerts'} ({lowStockItems.length})
                </h3>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {isHindi
                    ? `${lowStockItems.length} आइटम न्यूनतम स्तर से नीचे हैं।`
                    : `${lowStockItems.length} items have reached or fallen below their reorder points.`}
                </p>
              </div>
            </div>

            {onNavigateToPurchases && (
              <button
                onClick={onNavigateToPurchases}
                className="bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-1.5 text-xs transition shrink-0 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>{isHindi ? 'खरीद बिल / PO बनाएं' : 'Create Purchase / PO'}</span>
              </button>
            )}
          </div>

          {lowStockItems.length === 0 ? (
            <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-10 text-center text-[var(--text-muted)] space-y-2 flex flex-col items-center justify-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <div className="text-sm font-bold text-[var(--text-primary)]">
                {isHindi ? 'शानदार! कोई भी आइटम रीऑर्डर स्तर से नीचे नहीं है।' : 'Great! All inventory levels are above reorder points.'}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi 
                  ? 'सभी स्टॉक पर्याप्त मात्रा में उपलब्ध हैं। जब भी कोई आइटम अपने न्यूनतम स्तर पर पहुँचेगा, वह यहाँ तुरंत अलर्ट होगा।' 
                  : 'All stock levels are optimal. As soon as an item touches its reorder threshold, it will appear here.'}
              </p>
            </div>
          ) : (
            <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
              <div className="overflow-x-auto">
                <table className="hidden md:table w-full text-left border-collapse text-sm text-[var(--text-primary)]">
                  <thead className="bg-[var(--bg-elevated)]">
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                      <th className="py-3 px-4 w-12 text-center">#</th>
                      <th className="py-3 px-4">{isHindi ? 'आइटम नाम एवं कोड' : 'Item Name & Code'}</th>
                      <th className="py-3 px-3 text-center">{isHindi ? 'वर्तमान स्टॉक' : 'Current Stock'}</th>
                      <th className="py-3 px-3 text-center">{isHindi ? 'रीऑर्डर स्तर' : 'Reorder Level'}</th>
                      <th className="py-3 px-3 text-center">{isHindi ? 'कमी (Deficit)' : 'Shortage'}</th>
                      <th className="py-3 px-3 text-center">{isHindi ? 'सुझाई गई खरीद मात्रा' : 'Suggested Reorder Qty'}</th>
                      <th className="py-3 px-3 text-right">{isHindi ? 'लागत दर' : 'Unit Cost'}</th>
                      <th className="py-3 px-4 text-right">{isHindi ? 'अनुमानित रीस्टॉक लागत' : 'Est. Restock Cost'}</th>
                      <th className="py-3 px-4 text-center">{isHindi ? 'त्वरित कार्रवाई' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-primary)]">
                    {lowStockItems.map((row, idx) => {
                      const item = row.item;
                      const shortage = Math.max(0, row.reorderPoint - row.currentStock);
                      const suggestedBatch = row.reorderQuantity || Math.max(row.reorderPoint * 2, 10);
                      const restockCost = (shortage + suggestedBatch) * row.costRate;

                      return (
                        <tr key={item.id} className="hover:bg-[var(--hover-surface)] transition">
                          <td className="py-3 px-4 text-center font-mono text-[var(--text-muted)] tabular-nums">{idx + 1}</td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-[var(--text-primary)] flex items-center gap-2">
                              <span>{item.name}</span>
                              {row.isOutOfStock ? (
                                <span className="hv-pill-rose border text-[10px] font-bold px-1.5 py-0.5 rounded">
                                  {isHindi ? 'शून्य स्टॉक' : 'NIL STOCK'}
                                </span>
                              ) : (
                                <span className="hv-pill-amber border text-[10px] font-bold px-1.5 py-0.5 rounded">
                                  {isHindi ? 'न्यूनतम स्तर पर' : 'BELOW MIN'}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[var(--text-muted)] font-mono mt-0.5">
                              {item.code} • {item.category} • Location: {item.location || 'Godown'}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-rose-500">
                            {row.currentStock} {row.unit}
                          </td>
                          <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-[var(--text-primary)]">
                            {row.reorderPoint} {row.unit}
                          </td>
                          <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-amber-500">
                            -{shortage} {row.unit}
                          </td>
                          <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-indigo-500">
                            +{suggestedBatch} {row.unit}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[var(--text-primary)]">
                            {formatCurrency(row.costRate, currency)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-amber-500">
                            {formatCurrency(restockCost, currency)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            {perms.canCreateEditMasters ? (
                              <button
                                onClick={() => {
                                  setQuickAdjustItem(item);
                                  setAdjustNewQty((item.currentStock || 0) + suggestedBatch);
                                  setAdjustReason('Restock Inflow');
                                  setAdjustNotes('Quick Restock');
                                }}
                                className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-lg text-xs transition"
                              >
                                {isHindi ? 'त्वरित स्टॉक जोड़ें' : 'Restock Now'}
                              </button>
                            ) : (
                              <span className="text-[10px] text-[var(--text-muted)]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Mobile Card View (< 768px) for Low Stock / Reorder Alerts */}
                <div className="md:hidden divide-y divide-[var(--border-primary)] p-2 space-y-2">
                  {lowStockItems.map((row) => {
                    const item = row.item;
                    const shortage = Math.max(0, row.reorderPoint - row.currentStock);
                    const suggestedBatch = row.reorderQuantity || Math.max(row.reorderPoint * 2, 10);
                    const restockCost = (shortage + suggestedBatch) * row.costRate;
                    return (
                      <div key={`mob-reord-${item.id}`} className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-[var(--text-primary)] truncate">{item.name}</div>
                            <div className="text-[10px] font-mono text-[var(--text-muted)]">{item.code} • {item.category}</div>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${row.isOutOfStock ? 'hv-pill-rose' : 'hv-pill-amber'}`}>
                            {row.isOutOfStock ? 'NIL STOCK' : 'BELOW MIN'}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums bg-[var(--bg-surface)] p-2 rounded-lg border border-[var(--border-subtle)]">
                          <div>
                            <span className="text-[9px] text-[var(--text-muted)] block">Stock</span>
                            <span className="font-bold text-rose-500">{row.currentStock} {row.unit}</span>
                          </div>
                          <div>
                            <span className="text-[9px] text-[var(--text-muted)] block">Min</span>
                            <span className="font-bold">{row.reorderPoint} {row.unit}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-[9px] text-[var(--text-muted)] block">Est. Cost</span>
                            <span className="font-bold text-amber-500">{formatCurrency(restockCost, currency)}</span>
                          </div>
                        </div>
                        {perms.canCreateEditMasters && (
                          <button
                            type="button"
                            onClick={() => {
                              setQuickAdjustItem(item);
                              setAdjustNewQty((item.currentStock || 0) + suggestedBatch);
                              setAdjustReason('Restock Inflow');
                              setAdjustNotes('Quick Restock');
                            }}
                            className="w-full min-h-[40px] bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3 py-2 rounded-xl text-xs"
                          >
                            {isHindi ? 'त्वरित स्टॉक जोड़ें' : `Restock +${suggestedBatch} ${row.unit}`}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: Stock Summary & Period Valuation Breakdown */}
      {activeSubTab === 'valuation' && (
        <div className="space-y-3">
          {/* Period Filter Bar (Daily / Monthly / Quarterly / Half-Yearly / Yearly / Custom) */}
          <StockPeriodFilterBar
            data={data}
            selection={stockPeriodSelection}
            resolvedPeriod={resolvedStockPeriod}
            onChange={setStockPeriodSelection}
            isHindi={isHindi}
            compact
          />

          {/* Valuation Method Switcher & Control Bar */}
          <div className="hv-surface py-2.5 px-3 sm:px-4 rounded-xl border border-[var(--border-primary)] shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5">
            <div className="space-y-1">
              <div className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Tag className="w-4 h-4 text-indigo-500" />
                <span>{isHindi ? 'मूल्यांकन पद्धति चुनें (Inventory Valuation Method):' : 'Select Inventory Valuation Method:'}</span>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi 
                  ? `अवधि (${resolvedStockPeriod.label}) के लिए प्रारंभिक, आवक, जावक व अंतिम स्टॉक गणना`
                  : `Period Opening, Inward, Outward & Closing Qty/Value calculated strictly for ${resolvedStockPeriod.label}`}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 hv-elevated p-1 rounded-2xl border border-[var(--border-primary)] text-xs font-bold gap-1 w-full md:w-auto">
              <button
                onClick={() => setValuationMethod('COST')}
                className={`py-2 px-3 rounded-xl transition text-center whitespace-nowrap ${
                  valuationMethod === 'COST'
                    ? 'bg-indigo-600 text-white hv-keep-white shadow'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
                }`}
              >
                {isHindi ? 'लागत दर (Cost Price)' : 'Cost Price'}
              </button>

              <button
                onClick={() => setValuationMethod('SALES')}
                className={`py-2 px-3 rounded-xl transition text-center whitespace-nowrap ${
                  valuationMethod === 'SALES'
                    ? 'bg-emerald-600 text-white hv-keep-white shadow'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
                }`}
              >
                {isHindi ? 'बिक्री दर (Sales Value)' : 'Sales Value'}
              </button>

              <button
                onClick={() => setValuationMethod('WAC')}
                className={`py-2 px-3 rounded-xl transition text-center whitespace-nowrap ${
                  valuationMethod === 'WAC'
                    ? 'bg-amber-600 text-white hv-keep-white shadow'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
                }`}
              >
                {isHindi ? 'भारित औसत (WAC)' : 'Weighted Avg (WAC)'}
              </button>

              <button
                onClick={() => setValuationMethod('FIFO')}
                className={`py-2 px-3 rounded-xl transition text-center whitespace-nowrap ${
                  valuationMethod === 'FIFO'
                    ? 'bg-purple-600 text-white hv-keep-white shadow'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
                }`}
              >
                {isHindi ? 'फीफो (FIFO)' : 'FIFO Method'}
              </button>
            </div>
          </div>

          {/* Category-Wise Valuation Breakdown */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-3 shadow-sm space-y-2.5">
            <h3 className="font-bold text-[var(--text-primary)] text-xs sm:text-sm flex items-center justify-between">
              <span>{isHindi ? 'श्रेणी-वार स्टॉक मूल्यांकन सारांश' : 'Category-wise Stock Valuation Breakdown'}</span>
              <span className="text-xs font-mono tabular-nums text-indigo-500 font-bold">
                {isHindi ? 'अंतिम कुल योग: ' : 'Closing Total: '} {formatCurrency(periodStockReport.totals.closingValue, currency)}
              </span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {periodStockReport.categories.map(cat => (
                <div key={cat.category} className="hv-elevated py-2 px-3 rounded-xl border border-[var(--border-primary)] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--text-primary)] text-xs">{cat.category}</span>
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">{cat.itemsCount} {isHindi ? 'आइटम' : 'Items'}</span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-bold font-mono tabular-nums text-indigo-500">
                      {formatCurrency(cat.totalCostValuation, currency)}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums font-bold text-emerald-500">
                      {cat.sharePercent.toFixed(1)}% Share
                    </span>
                  </div>
                  <div className="w-full hv-progress-track h-1 rounded-full overflow-hidden">
                    <div 
                      className="bg-indigo-500 h-full rounded-full" 
                      style={{ width: `${Math.min(100, Math.max(3, cat.sharePercent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Detailed Period Stock Summary & Valuation Table */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
            <div className="py-2.5 px-4 border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h4 className="font-bold text-[var(--text-primary)] text-sm">
                  {isHindi
                    ? `स्टॉक सारांश (${resolvedStockPeriod.label}) — मूवमेंट देखने के लिए आइटम पर क्लिक करें`
                    : `Stock Summary (${resolvedStockPeriod.label}) — Click any item to inspect period movements`}
                </h4>
                <p className="text-xs text-[var(--text-muted)]">
                  {isHindi 
                    ? `पद्धति: ${valuationMethod} · ${resolvedStockPeriod.fromDate} से ${resolvedStockPeriod.toDate} तक (${filteredPeriodRows.length} आइटम)` 
                    : `${valuationMethod} method · ${resolvedStockPeriod.fromDate} to ${resolvedStockPeriod.toDate} · ${filteredPeriodRows.length} items`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {periodStockReport.categories.length > 0 && (
                  <select
                    value={valCategoryFilter}
                    onChange={(e) => setValCategoryFilter(e.target.value)}
                    aria-label={isHindi ? 'श्रेणी फ़िल्टर' : 'Filter Category'}
                    className="hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-1.5 text-xs font-semibold outline-none focus:border-indigo-500"
                  >
                    <option value="ALL">
                      {isHindi ? `सभी श्रेणियां (${periodStockReport.categories.length})` : `All Categories (${periodStockReport.categories.length})`}
                    </option>
                    {periodStockReport.categories.map((cat) => (
                      <option key={cat.category} value={cat.category}>
                        {cat.category} ({cat.itemsCount})
                      </option>
                    ))}
                  </select>
                )}

                {perms.canExportData && (
                  <>
                    <button
                      onClick={handleExportValuationExcel}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition shadow whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'Excel (.xlsx)' : 'Export Excel'}</span>
                    </button>
                    <button
                      onClick={() => printInventoryValuationReport(data, valuationMethod, isHindi, resolvedStockPeriod)}
                      className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition shadow whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'विवरण प्रिंट करें' : 'Print Statement'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
                <thead className="bg-[var(--bg-elevated)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                    <th className="py-3 px-3 w-10 text-center">#</th>
                    <th className="py-3 px-3 min-w-[180px]">{isHindi ? 'आइटम नाम & कोड' : 'Item Name & Code'}</th>
                    <th className="py-3 px-3 text-left">{isHindi ? 'श्रेणी' : 'Group'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'प्रारंभिक (Opening)' : 'Opening'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'आवक (Pur/Prod)' : 'Inward'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'जावक (Sale/Cons)' : 'Outward'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'अंतिम मात्रा' : 'Closing Qty'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'मूल्यांकन दर' : 'Val. Rate'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'अंतिम मूल्य' : 'Closing Value'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'बिक्री मूल्य' : 'Sales Value'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'मार्जिन %' : 'Margin %'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {filteredPeriodRows.map((row, idx) => (
                    <tr
                      key={row.item.id}
                      onClick={() => setPeriodDrilldownRow(row)}
                      className="hover:bg-[var(--hover-surface)] transition cursor-pointer"
                      title={isHindi ? 'इस अवधि का विस्तृत स्टॉक मूवमेंट देखें' : `Click to inspect ${row.item.name} movements in ${resolvedStockPeriod.label}`}
                    >
                      <td className="py-2.5 px-3 text-center font-mono text-[var(--text-muted)] tabular-nums text-xs">{idx + 1}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[var(--text-primary)] text-xs underline decoration-dotted decoration-[var(--border-subtle)]">{row.item.name}</div>
                        <div className="text-[11px] text-[var(--text-muted)] font-mono">{row.item.code || '-'} • HSN: {row.item.hsnSacCode || '-'}</div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[var(--text-secondary)]">{row.category}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        <div>{row.openingQty !== 0 ? row.openingQty.toLocaleString('en-IN', { maximumFractionDigits: 3 }) : '-'}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{row.openingValue !== 0 ? formatCurrency(row.openingValue, currency) : '-'}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        <div className="text-emerald-600">{row.inwardQty !== 0 ? `+${row.inwardQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}` : '-'}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {row.inwardValue !== 0 ? formatCurrency(row.inwardValue, currency) : '-'}
                          {row.productionQty > 0 ? ` · Prod +${row.productionQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs">
                        <div className="text-sky-600">{row.outwardQty !== 0 ? `-${row.outwardQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}` : '-'}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {row.outwardValue !== 0 ? formatCurrency(row.outwardValue, currency) : '-'}
                          {row.consumptionQty > 0 ? ` · Cons -${row.consumptionQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}` : ''}
                        </div>
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold text-xs ${row.closingQty < -0.0001 ? 'text-rose-500' : 'text-[var(--text-primary)]'}`}>
                        {row.closingQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })} {row.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-[var(--text-primary)]">
                        {formatCurrency(row.effectiveRate, currency)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold text-xs ${row.closingValue < -0.005 ? 'text-rose-500' : 'text-indigo-500'}`}>
                        {formatCurrency(row.closingValue, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-xs text-emerald-500">
                        {formatCurrency(row.salesValuationAmount, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-emerald-500 font-bold">
                        {row.profitMarginPercent.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[var(--bg-elevated)] font-bold text-[var(--text-primary)] border-t-2 border-[var(--border-subtle)] text-xs">
                    <td colSpan={3} className="py-3 px-3 text-right uppercase tracking-wider">
                      {isHindi ? `कुल योग (${filteredPeriodRows.length}):` : `Grand Total (${filteredPeriodRows.length}):`}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div>{periodFilteredTotals.openQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{formatCurrency(periodFilteredTotals.openVal, currency)}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-600">
                      <div>+{periodFilteredTotals.inQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{formatCurrency(periodFilteredTotals.inVal, currency)}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-sky-600">
                      <div>-{periodFilteredTotals.outQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{formatCurrency(periodFilteredTotals.outVal, currency)}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-indigo-500">
                      {periodFilteredTotals.closeQty.toLocaleString('en-IN', { maximumFractionDigits: 3 })}
                    </td>
                    <td></td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-indigo-500 text-sm">
                      {formatCurrency(periodFilteredTotals.closeVal, currency)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-500 text-sm">
                      {formatCurrency(periodFilteredTotals.salesVal, currency)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-500">
                      {periodFilteredTotals.salesVal > 0
                        ? `${Math.max(0, ((periodFilteredTotals.salesVal - periodFilteredTotals.closeVal) / periodFilteredTotals.salesVal) * 100).toFixed(1)}%`
                        : '0.0%'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 4: Stock Movement History / Stock Ledger */}
      {activeSubTab === 'movements' && (
        <div className="space-y-3">
          {/* Item Selector Header */}
          <div className="hv-surface py-2.5 px-4 rounded-xl border border-[var(--border-primary)] shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 w-full md:w-auto">
              <History className="w-4 h-4 text-indigo-500 shrink-0" />
              <div className="flex-1 flex flex-wrap items-center gap-2">
                <label className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  {isHindi ? 'आइटम चुनें:' : 'Item:'}
                </label>
                <select
                  value={selectedLedgerItemId}
                  onChange={(e) => setSelectedLedgerItemId(e.target.value)}
                  className="hv-input border border-[var(--border-subtle)] rounded-lg px-3 py-1.5 text-xs font-bold focus:outline-none min-w-[240px]"
                >
                  {data.items.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.code || 'NO-CODE'}) - In-Stock: {item.currentStock || 0} {item.unit || 'PCS'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedLedgerItem && perms.canExportData && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => printStockLedger(selectedLedgerItem, data, isHindi)}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition shadow-sm cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'स्टॉक लेजर प्रिंट' : 'Print Stock Ledger'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Movement Ledger Table */}
          {selectedLedgerItem && (
            <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
              <div className="py-2.5 px-4 hv-elevated border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-[var(--text-primary)] text-sm">{selectedLedgerItem.name}</h3>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">
                    Code: {selectedLedgerItem.code || '-'} • HSN: {selectedLedgerItem.hsnSacCode || '-'} • Category: {selectedLedgerItem.category}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs sm:text-sm font-mono tabular-nums">
                  <div>
                    <span className="text-[var(--text-muted)]">{isHindi ? 'वर्तमान स्टॉक: ' : 'Closing Stock: '}</span>
                    <span className="text-[var(--text-primary)] font-bold">{selectedLedgerItem.currentStock || 0} {selectedLedgerItem.unit || 'PCS'}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">{isHindi ? 'मूल्यांकन: ' : 'Valuation: '}</span>
                    <span className="text-indigo-500 font-bold">
                      {formatCurrency((selectedLedgerItem.currentStock || 0) * (selectedLedgerItem.purchasePrice || 0), currency)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
                  <thead className="bg-[var(--bg-elevated)]">
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                      <th className="py-3 px-4">{isHindi ? 'दिनांक' : 'Date'}</th>
                      <th className="py-3 px-3">{isHindi ? 'प्रकार (Type)' : 'Voucher Type'}</th>
                      <th className="py-3 px-3">{isHindi ? 'संदर्भ क्रमांक' : 'Ref / Invoice #'}</th>
                      <th className="py-3 px-4">{isHindi ? 'पार्टी विवरण / विवरण' : 'Party / Particulars'}</th>
                      <th className="py-3 px-3 text-right">{isHindi ? 'आवक (+ Inflow)' : 'Inflow (+)'}</th>
                      <th className="py-3 px-3 text-right">{isHindi ? 'जावक (- Outflow)' : 'Outflow (-)'}</th>
                      <th className="py-3 px-3 text-right">{isHindi ? 'दर (Rate)' : 'Rate'}</th>
                      <th className="py-3 px-4 text-right">{isHindi ? 'कुल राशि' : 'Amount'}</th>
                      <th className="py-3 px-4 text-right">{isHindi ? 'अंतिम शेष' : 'Running Balance'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-primary)]">
                    {selectedItemMovements.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-[var(--text-muted)]">
                          {isHindi ? 'इस आइटम के लिए अभी कोई लेनदेन दर्ज नहीं हुआ है।' : 'No transactions recorded for this item yet.'}
                        </td>
                      </tr>
                    ) : (
                      selectedItemMovements.map(m => (
                        <tr key={m.id} className="hover:bg-[var(--hover-surface)] transition">
                          <td className="py-2.5 px-4 font-mono text-[var(--text-secondary)] whitespace-nowrap">{m.date}</td>
                          <td className="py-2.5 px-3">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                              m.type === 'PURCHASE' ? 'hv-pill-emerald' :
                              m.type === 'SALE' ? 'hv-pill-indigo' :
                              m.type === 'OPENING' ? 'hv-pill-purple' :
                              m.type === 'SALES_RETURN' ? 'hv-pill-amber' :
                              'hv-pill-slate'
                            }`}>
                              {m.type}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[var(--text-primary)] font-bold">{m.refNumber}</td>
                          <td className="py-2.5 px-4 text-[var(--text-primary)]">{m.partyName || '-'}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-500">
                            {m.inflow > 0 ? `+${m.inflow}` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-rose-500">
                            {m.outflow > 0 ? `-${m.outflow}` : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--text-primary)]">
                            {m.rate > 0 ? formatCurrency(m.rate, currency) : '-'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[var(--text-primary)]">
                            {m.amount > 0 ? formatCurrency(m.amount, currency) : '-'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-black text-indigo-500">
                            {m.runningBalance} {selectedLedgerItem.unit || 'PCS'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 4B: Near-Expiry & Expired Stock Alert (30/60/90d Distributor Return) */}
      {activeSubTab === 'expiry_alerts' && (() => {
        const itemById = new Map<string, ItemMaster>(data.items.map((it) => [it.id, it]));
        const alertRows = batches
          .filter((b) => {
            const qty = Number(b.availableQty) || 0;
            if (qty <= 0 || b.status === 'WRITTEN_OFF') return false;
            const exp = getExpiryStatus(b.expiryDate);
            if (exp.daysRemaining === null) return false;
            if (expiryAlertWindow === 'EXPIRED') return exp.daysRemaining < 0;
            if (expiryAlertWindow === '30') return exp.daysRemaining >= 0 && exp.daysRemaining <= 30;
            if (expiryAlertWindow === '60') return exp.daysRemaining >= 0 && exp.daysRemaining <= 60;
            if (expiryAlertWindow === '90') return exp.daysRemaining >= 0 && exp.daysRemaining <= 90;
            return exp.daysRemaining <= 90;
          })
          .sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));

        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
              <button
                type="button"
                onClick={() => setExpiryAlertWindow('EXPIRED')}
                className={`text-left rounded-xl py-2 px-3 border transition cursor-pointer ${
                  expiryAlertWindow === 'EXPIRED' ? 'hv-pill-rose ring-2 ring-rose-500/40' : 'hv-surface border-[var(--border-primary)]'
                }`}
              >
                <div className="text-[11px] font-bold uppercase text-rose-500">
                  {isHindi ? 'एक्सपायर हो चुके' : 'Expired'}
                </div>
                <div className="text-base font-bold text-rose-500 font-mono">{expiryAlertCounts.expired}</div>
              </button>

              <button
                type="button"
                onClick={() => setExpiryAlertWindow('30')}
                className={`text-left rounded-xl py-2 px-3 border transition cursor-pointer ${
                  expiryAlertWindow === '30' ? 'hv-pill-amber ring-2 ring-amber-500/40' : 'hv-surface border-[var(--border-primary)]'
                }`}
              >
                <div className="text-[11px] font-bold uppercase text-amber-500">
                  {isHindi ? '≤ 30 दिन' : '≤ 30 Days'}
                </div>
                <div className="text-base font-bold text-amber-500 font-mono">{expiryAlertCounts.d30}</div>
              </button>

              <button
                type="button"
                onClick={() => setExpiryAlertWindow('60')}
                className={`text-left rounded-xl py-2 px-3 border transition cursor-pointer ${
                  expiryAlertWindow === '60' ? 'hv-pill-cyan ring-2 ring-cyan-500/40' : 'hv-surface border-[var(--border-primary)]'
                }`}
              >
                <div className="text-[11px] font-bold uppercase text-cyan-500">
                  {isHindi ? '≤ 60 दिन' : '≤ 60 Days'}
                </div>
                <div className="text-base font-bold text-cyan-500 font-mono">{expiryAlertCounts.d60}</div>
              </button>

              <button
                type="button"
                onClick={() => setExpiryAlertWindow('90')}
                className={`text-left rounded-xl py-2 px-3 border transition cursor-pointer ${
                  expiryAlertWindow === '90' ? 'hv-pill-indigo ring-2 ring-indigo-500/40' : 'hv-surface border-[var(--border-primary)]'
                }`}
              >
                <div className="text-[11px] font-bold uppercase text-indigo-500">
                  {isHindi ? '≤ 90 दिन' : '≤ 90 Days'}
                </div>
                <div className="text-base font-bold text-indigo-500 font-mono">{expiryAlertCounts.d90}</div>
              </button>

              <button
                type="button"
                onClick={() => setExpiryAlertWindow('ALL_ALERTS')}
                className={`col-span-2 md:col-span-1 text-left rounded-xl py-2 px-3 border transition cursor-pointer ${
                  expiryAlertWindow === 'ALL_ALERTS' ? 'hv-pill-emerald ring-2 ring-emerald-500/40' : 'hv-surface border-[var(--border-primary)]'
                }`}
              >
                <div className="text-[11px] font-bold uppercase text-[var(--text-muted)]">
                  {isHindi ? 'रिटर्न मूल्य' : 'Return Value'}
                </div>
                <div className="text-sm sm:text-base font-bold text-emerald-500 font-mono truncate">
                  {formatCurrency(expiryAlertCounts.returnValue, currency)}
                </div>
              </button>
            </div>

            <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
              <div className="px-4 py-2.5 border-b border-[var(--border-primary)] bg-[var(--bg-elevated)] flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-500" />
                  <span>
                    {isHindi
                      ? `डिस्ट्रीब्यूटर रिटर्न एवं निकट-एक्सपायरी सूची (${alertRows.length} बैच)`
                      : `Near-Expiry & Expired Stock for Distributor Return (${alertRows.length} batches)`}
                  </span>
                </div>
                {perms.canExportData && alertRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      printDomElement('expiry-return-print-area', {
                        paperSize: 'A4',
                        orientation: 'landscape',
                        marginMode: 'compact',
                        title: 'Near-Expiry-Distributor-Return-List',
                      })
                    }
                    className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'रिटर्न सूची प्रिंट करें' : 'Print Return List'}</span>
                  </button>
                )}
              </div>

              <div id="expiry-return-print-area" className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs text-[var(--text-primary)]">
                  <thead className="bg-[var(--bg-elevated)]">
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-3 px-4">{isHindi ? 'दवा / आइटम व सॉल्ट' : 'Item & Salt/Composition'}</th>
                      <th className="py-3 px-3">{isHindi ? 'बैच नंबर' : 'Batch No.'}</th>
                      <th className="py-3 px-3 text-center">{isHindi ? 'Mfg. डेट' : 'Mfg. Date'}</th>
                      <th className="py-3 px-3 text-center">{isHindi ? 'Exp. डेट' : 'Exp. Date'}</th>
                      <th className="py-3 px-3 text-center">{isHindi ? 'स्थिति' : 'Alert Window'}</th>
                      <th className="py-3 px-3 text-right">{isHindi ? 'उपलब्ध स्टॉक' : 'Avail Qty'}</th>
                      <th className="py-3 px-3 text-right">{isHindi ? 'क्रय मूल्य (Return Val)' : 'Return Value (Cost)'}</th>
                      <th className="py-3 px-4 text-center">{isHindi ? 'कार्रवाई' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-primary)]">
                    {alertRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-[var(--text-muted)]">
                          <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-500 opacity-60" />
                          <p>{isHindi ? 'चयनित अवधि में कोई एक्सपायरी या निकट-एक्सपायरी स्टॉक नहीं है।' : 'No expired or near-expiry batches found in this window.'}</p>
                        </td>
                      </tr>
                    ) : (
                      alertRows.map((b) => {
                        const masterItem = itemById.get(b.itemId);
                        const exp = getExpiryStatus(b.expiryDate);
                        const qty = Number(b.availableQty) || 0;
                        const costRate = Number(b.purchaseRate) || Number(masterItem?.purchasePrice) || 0;
                        const retVal = qty * costRate;

                        return (
                          <tr key={b.id} className="hover:bg-[var(--hover-surface)] transition">
                            <td className="py-2.5 px-4">
                              <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                                <span>{b.itemName}</span>
                                {masterItem?.packSize && (
                                  <span className="text-[10px] hv-pill-cyan border px-1.5 rounded">{masterItem.packSize}</span>
                                )}
                              </div>
                              {masterItem?.saltComposition && (
                                <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-medium">{masterItem.saltComposition}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-indigo-500">{b.batchNumber}</td>
                            <td className="py-2.5 px-3 text-center font-mono text-[var(--text-muted)]">{b.mfgDate || '—'}</td>
                            <td className="py-2.5 px-3 text-center font-mono font-bold text-rose-500">{b.expiryDate || '—'}</td>
                            <td className="py-2.5 px-3 text-center">
                              <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                exp.bucket === 'EXPIRED' ? 'hv-pill-rose' :
                                (exp.daysRemaining !== null && exp.daysRemaining <= 30) ? 'hv-pill-amber' :
                                (exp.daysRemaining !== null && exp.daysRemaining <= 60) ? 'hv-pill-cyan' : 'hv-pill-indigo'
                              }`}>
                                {isHindi ? exp.labelHi : exp.labelEn}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">
                              {qty} {masterItem?.unit || 'PCS'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-500">
                              {formatCurrency(retVal, currency)}
                            </td>
                            <td className="py-2.5 px-4 text-center">
                              {onWriteOffBatch && perms.canCreateEditMasters && (
                                <button
                                  type="button"
                                  onClick={() => onWriteOffBatch(b.id)}
                                  className="px-2.5 py-1 rounded-lg hv-pill-amber border hover:opacity-85 font-bold text-[10px] cursor-pointer"
                                >
                                  {isHindi ? 'रिटर्न / राइट-ऑफ' : 'Write-Off / Return'}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* VIEW 5: Batch & Expiry Tracker (FEFO) */}
      {activeSubTab === 'batches' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="hv-pill-rose border rounded-xl py-2 px-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-500">
                {isHindi ? 'एक्सपायर बैच' : 'Expired Stock'}
              </div>
              <div className="text-sm sm:text-base font-bold text-rose-500 font-mono tabular-nums mt-0.5">
                {batchStats.expiredBatchesCount} <span className="text-[11px] font-normal">({batchStats.expiredQty} Qty)</span>
              </div>
            </div>

            <div className="hv-pill-amber border rounded-xl py-2 px-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-500">
                {isHindi ? '≤ 30 दिन' : 'Expiring ≤ 30d'}
              </div>
              <div className="text-sm sm:text-base font-bold text-amber-500 font-mono tabular-nums mt-0.5">
                {batchStats.expiringSoonCount} <span className="text-[11px] font-normal">({batchStats.expiringSoonQty} Qty)</span>
              </div>
            </div>

            <div className="hv-surface border border-[var(--border-primary)] rounded-xl py-2 px-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {isHindi ? '31–90 दिन निगरानी' : '31–90 Day Watch'}
              </div>
              <div className="text-sm sm:text-base font-bold text-cyan-500 font-mono tabular-nums mt-0.5">
                {batchStats.watchCount}
              </div>
            </div>

            <div className="hv-surface border border-[var(--border-primary)] rounded-xl py-2 px-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {isHindi ? 'स्वस्थ बैच' : 'Healthy Batches'}
              </div>
              <div className="text-sm sm:text-base font-bold text-emerald-500 font-mono tabular-nums mt-0.5">
                {batchStats.healthyCount} <span className="text-[11px] text-[var(--text-muted)]">/ {batches.length}</span>
              </div>
            </div>
          </div>

          <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-2.5 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                placeholder={isHindi ? 'आइटम, बैच नंबर, बारकोड या गोदाम खोजें...' : 'Search item, batch no., barcode, or godown...'}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg pl-9 pr-4 py-1.5 text-xs focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={batchBucketFilter}
                onChange={(e) => setBatchBucketFilter(e.target.value as any)}
                className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">{isHindi ? 'सभी एक्सपायरी स्थिति' : 'All Expiry Buckets'}</option>
                <option value="EXPIRED">{isHindi ? 'केवल एक्सपायर्ड' : 'Expired Only'}</option>
                <option value="EXPIRING_30">{isHindi ? '≤ 30 दिन में समाप्त' : 'Expiring ≤ 30 Days'}</option>
                <option value="EXPIRING_60">{isHindi ? '≤ 60 दिन में समाप्त' : 'Expiring ≤ 60 Days'}</option>
                <option value="EXPIRING_90">{isHindi ? '≤ 90 दिन में समाप्त' : 'Expiring ≤ 90 Days'}</option>
                <option value="WATCH">{isHindi ? '31–90 दिन' : '31–90 Days'}</option>
                <option value="SAFE">{isHindi ? '90+ दिन सुरक्षित' : 'Safe (90+ d)'}</option>
                <option value="NO_EXPIRY">{isHindi ? 'बिना एक्सपायरी' : 'No Expiry Date'}</option>
              </select>

              <select
                value={batchGodownFilter}
                onChange={(e) => setBatchGodownFilter(e.target.value)}
                className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">{isHindi ? 'सभी गोदाम' : 'All Godowns'}</option>
                {godowns.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>

              {perms.canCreateEditMasters && (
                <button
                  type="button"
                  onClick={() => openAddBatchModal()}
                  className="bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition shadow-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'नया बैच जोड़ें' : 'Add Batch'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
                <thead className="bg-[var(--bg-elevated)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                    <th className="py-3 px-4">{isHindi ? 'आइटम / बारकोड' : 'Item & Barcode'}</th>
                    <th className="py-3 px-3">{isHindi ? 'बैच नंबर' : 'Batch No.'}</th>
                    <th className="py-3 px-3">{isHindi ? 'गोदाम' : 'Godown'}</th>
                    <th className="py-3 px-3 text-center">{isHindi ? 'Mfg. दिनांक' : 'Mfg. Date'}</th>
                    <th className="py-3 px-3 text-center">{isHindi ? 'एक्सपायरी दिनांक' : 'Expiry & Status'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'MRP / विक्रय दर' : 'MRP / Sale'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'उपलब्ध मात्रा' : 'Avail Qty'}</th>
                    <th className="py-3 px-4 text-center">{isHindi ? 'कार्रवाई' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {filteredBatches.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-[var(--text-muted)]">
                        <Calendar className="w-8 h-8 mx-auto mb-2 opacity-40" />
                        <p>{isHindi ? 'कोई बैच रिकॉर्ड नहीं मिला। परचेज बिल या "Add Batch" से बैच दर्ज करें।' : 'No batches recorded yet. Record via Purchase Bill or "Add Batch".'}</p>
                      </td>
                    </tr>
                  ) : (
                    filteredBatches.map((b) => {
                      const exp = getExpiryStatus(b.expiryDate);
                      const isWrittenOff = b.status === 'WRITTEN_OFF';
                      return (
                        <tr key={b.id} className="hover:bg-[var(--hover-surface)] transition">
                          <td className="py-3 px-4">
                            <div className="font-bold text-[var(--text-primary)]">{b.itemName}</div>
                            <div className="text-xs text-cyan-500 font-mono">{b.barcode || b.itemCode || '-'}</div>
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-indigo-500">{b.batchNumber}</td>
                          <td className="py-3 px-3 text-[var(--text-secondary)]">{b.godownName || godowns.find(g => g.id === b.godownId)?.name || 'Main Godown'}</td>
                          <td className="py-3 px-3 text-center font-mono text-[var(--text-muted)]">{b.mfgDate || '—'}</td>
                          <td className="py-3 px-3 text-center">
                            <div className="font-mono text-[var(--text-primary)]">{b.expiryDate || '—'}</div>
                            <span className={`inline-block mt-0.5 text-xs font-bold px-2 py-0.5 rounded-full border ${
                              isWrittenOff ? 'hv-pill-slate' :
                              exp.bucket === 'EXPIRED' ? 'hv-pill-rose' :
                              exp.bucket === 'EXPIRING_SOON' ? 'hv-pill-amber' :
                              exp.bucket === 'WATCH' ? 'hv-pill-cyan' :
                              'hv-pill-emerald'
                            }`}>
                              {isWrittenOff ? 'WRITTEN OFF' : (isHindi ? exp.labelHi : exp.labelEn)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <div className="text-[var(--text-primary)] font-bold">{b.mrp ? formatCurrency(b.mrp, currency) : '—'}</div>
                            <div className="text-xs text-emerald-500">{formatCurrency(b.salesRate || 0, currency)}</div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-black text-[var(--text-primary)] tabular-nums">
                            {b.availableQty} <span className="text-xs text-[var(--text-muted)] font-normal">/ {b.initialQty}</span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setBarcodePrintTarget({
                                    itemId: b.itemId,
                                    itemName: b.itemName,
                                    itemCode: b.itemCode,
                                    barcode: b.barcode || generateEan13Barcode(`${b.itemId || b.itemCode}_${b.batchNumber}`),
                                    price: b.salesRate,
                                    mrp: b.mrp,
                                    batchNumber: b.batchNumber,
                                    expiryDate: b.expiryDate,
                                    godownName: b.godownName,
                                  })
                                }
                                className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-cyan-500 border border-[var(--border-primary)]"
                                title={isHindi ? 'बैच बारकोड प्रिंट' : 'Print Batch Barcode'}
                              >
                                <Barcode className="w-3.5 h-3.5" />
                              </button>
                              {perms.canCreateEditMasters && (
                                <button
                                  type="button"
                                  onClick={() => openEditBatchModal(b)}
                                  className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-primary)]"
                                  title={isHindi ? 'बैच संपादित करें' : 'Edit Batch'}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {!isWrittenOff && Number(b.availableQty) > 0 && onWriteOffBatch && perms.canCreateEditMasters && (
                                confirmWriteOffBatchId === b.id ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onWriteOffBatch(b.id);
                                      setConfirmWriteOffBatchId(null);
                                    }}
                                    className="px-2 py-1 rounded-lg bg-rose-600 text-white hv-keep-white font-bold text-[10px]"
                                  >
                                    {isHindi ? 'पुष्टि करें' : 'Confirm'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmWriteOffBatchId(b.id)}
                                    className="px-2 py-1 rounded-lg hv-pill-amber border hover:opacity-85 font-bold text-[10px]"
                                    title={isHindi ? 'एक्सपायर्ड स्टॉक राइट-ऑफ करें' : 'Write Off Expired Batch'}
                                  >
                                    {isHindi ? 'राइट-ऑफ' : 'Write-Off'}
                                  </button>
                                )
                              )}
                              {onDeleteBatch && perms.canDeleteRecords && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteBatch(b.id)}
                                  className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 border border-[var(--border-primary)]"
                                  title={isHindi ? 'बैच हटाएं' : 'Delete Batch'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 6: Multi-Godown & Inter-Godown Transfers */}
      {activeSubTab === 'godowns' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 hv-surface py-2.5 px-4 rounded-xl border border-[var(--border-primary)]">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Warehouse className="w-4 h-4 text-cyan-500" />
                <span>{isHindi ? 'सक्रिय गोदाम, शोरूम व POS काउंटर' : 'Warehouses, Godowns & POS Counters'}</span>
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                {isHindi ? 'प्रत्येक लोकेशन का अलग स्टॉक बैलेंस एवं इंटर-गोदाम स्टॉक ट्रांसफर' : 'Location-wise inventory tracking & audited inter-godown transfers'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {perms.canCreateEditMasters && (
                <>
                  <button
                    type="button"
                    onClick={handleOpenTransferModal}
                    disabled={godowns.length < 2}
                    className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white hv-keep-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 transition"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'नया स्टॉक ट्रांसफर' : 'New Stock Transfer'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={openAddGodownModal}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'नया गोदाम जोड़ें' : 'Add Godown'}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Godown Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {godowns.map((g) => {
              const totalUnitsInGodown = data.items.reduce(
                (acc, it) => acc + getItemStockInGodown(it, g.id, godowns),
                0
              );
              const totalCostInGodown = data.items.reduce(
                (acc, it) => acc + getItemStockInGodown(it, g.id, godowns) * (Number(it.purchasePrice) || 0),
                0
              );
              return (
                <div key={g.id} className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 space-y-3 shadow-lg">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[var(--text-primary)] text-sm">{g.name}</span>
                        {g.isDefault && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full hv-pill-indigo border">
                            DEFAULT
                          </span>
                        )}
                        {g.isPosCounter && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full hv-pill-cyan border">
                            POS COUNTER
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">
                        {g.code} • {g.godownType.replace('_', ' ')}
                      </div>
                    </div>
                    {perms.canCreateEditMasters && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditGodownModal(g)}
                          className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-primary)]"
                          title={isHindi ? 'संपादित करें' : 'Edit'}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {!g.isDefault && godowns.length > 1 && onSaveGodowns && (
                          <button
                            type="button"
                            onClick={() => onSaveGodowns(godowns.filter((x) => x.id !== g.id))}
                            className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-500 border border-[var(--border-primary)]"
                            title={isHindi ? 'गोदाम हटाएं' : 'Delete Godown'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {g.address && (
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                      <span className="truncate">{g.address}</span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-[var(--border-primary)] flex items-center justify-between text-xs font-mono">
                    <div>
                      <span className="text-[var(--text-muted)]">{isHindi ? 'इकाइयाँ: ' : 'Stock Qty: '}</span>
                      <span className="text-[var(--text-primary)] font-bold tabular-nums">{totalUnitsInGodown}</span>
                    </div>
                    <div className="text-emerald-500 font-bold tabular-nums">
                      {formatCurrency(totalCostInGodown, currency)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Item x Godown Matrix */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
            <div className="px-4 py-2.5 border-b border-[var(--border-primary)] hv-elevated flex items-center justify-between">
              <h4 className="font-bold text-[var(--text-primary)] text-xs">
                {isHindi ? 'आइटम × गोदाम स्टॉक वितरण मैट्रिक्स' : 'Item × Godown Stock Distribution Matrix'}
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
                <thead className="bg-[var(--bg-elevated)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase text-xs">
                    <th className="py-3 px-4">{isHindi ? 'आइटम' : 'Item'}</th>
                    {godowns.map((g) => (
                      <th key={g.id} className="py-3 px-3 text-right">{g.name}</th>
                    ))}
                    <th className="py-3 px-4 text-right">{isHindi ? 'कुल स्टॉक' : 'Company Total'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {data.items.slice(0, 50).map((it) => (
                    <tr key={it.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="py-2.5 px-4 font-bold text-[var(--text-primary)]">{it.name}</td>
                      {godowns.map((g) => {
                        const qty = getItemStockInGodown(it, g.id, godowns);
                        return (
                          <td key={g.id} className={`py-2.5 px-3 text-right font-mono tabular-nums ${qty > 0 ? 'text-[var(--text-primary)] font-bold' : 'text-[var(--text-muted)]'}`}>
                            {qty}
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-4 text-right font-mono font-black text-cyan-500 tabular-nums">
                        {it.currentStock || 0} {it.unit || 'PCS'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Transfer Register */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
            <div className="px-4 py-2.5 border-b border-[var(--border-primary)] hv-elevated flex items-center justify-between">
              <h4 className="font-bold text-[var(--text-primary)] text-sm">
                {isHindi ? 'स्टॉक ट्रांसफर रजिस्टर (Stock Transfer Slips)' : 'Inter-Godown Transfer History'}
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
                <thead className="bg-[var(--bg-elevated)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase text-xs">
                    <th className="py-3 px-4">{isHindi ? 'ट्रांसफर #' : 'Transfer #'}</th>
                    <th className="py-3 px-3">{isHindi ? 'दिनांक' : 'Date'}</th>
                    <th className="py-3 px-3">{isHindi ? 'कहाँ से' : 'From Godown'}</th>
                    <th className="py-3 px-3">{isHindi ? 'कहाँ को' : 'To Godown'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'कुल मात्रा' : 'Total Qty'}</th>
                    <th className="py-3 px-4 text-center">{isHindi ? 'स्लिप प्रिंट' : 'Slip'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {transfers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                        {isHindi ? 'अभी तक कोई गोदाम ट्रांसफर नहीं हुआ है।' : 'No inter-godown transfers recorded yet.'}
                      </td>
                    </tr>
                  ) : (
                    transfers.map((tr) => (
                      <tr key={tr.id} className="hover:bg-[var(--hover-surface)]">
                        <td className="py-2.5 px-4 font-mono font-bold text-cyan-500">{tr.transferNumber}</td>
                        <td className="py-2.5 px-3 font-mono text-[var(--text-secondary)]">{tr.date}</td>
                        <td className="py-2.5 px-3 text-rose-500 font-semibold">{tr.fromGodownName}</td>
                        <td className="py-2.5 px-3 text-emerald-500 font-semibold">{tr.toGodownName}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">{tr.totalQuantity}</td>
                        <td className="py-2.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => setPrintTransferSlip(tr)}
                            className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-indigo-500 border border-[var(--border-primary)]"
                            title={isHindi ? 'ट्रांसफर स्लिप प्रिंट' : 'Print Transfer Slip'}
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 7: Stock Adjustment Center (Negative Stock Clearance + Single Particular Item + Comments Log) */}
      {activeSubTab === 'adjustments' && (
        <div className="space-y-4 animate-fadeIn">
          {/* SECTION A: Negative Stock Reconciliation & Bulk Clearance */}
          <div className="hv-surface border border-rose-500/30 rounded-3xl p-5 shadow-xl space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[var(--border-primary)] pb-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl hv-pill-rose border flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-2 flex-wrap">
                    <span>{isHindi ? 'नेगेटिव स्टॉक एडजस्टमेंट व क्लियरेंस (Negative Stock Reconciliation)' : 'Negative Stock Clearance & Reconciliation'}</span>
                    <span className={`text-[11px] font-mono px-2.5 py-0.5 rounded-full border ${
                      negativeStockItems.length > 0
                        ? 'hv-pill-rose'
                        : 'hv-pill-emerald'
                    }`}>
                      {negativeStockItems.length} {isHindi ? 'नेगेटिव आइटम' : 'Negative Items'}
                    </span>
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {isHindi
                      ? 'जिन आइटम्स का स्टॉक माइनस (-) में चला गया है, उन्हें कारण व कमेंट के साथ एक साथ 0 या वास्तविक भौतिक मात्रा पर समायोजित करें।'
                      : 'Reconcile items with negative stock balances to zero or verified physical counts, complete with audit reason and comments.'}
                  </p>
                </div>
              </div>

              {negativeStockItems.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const allSelected = negativeStockItems.every((it) => negSelectedIds[it.id]);
                      const next: Record<string, boolean> = {};
                      negativeStockItems.forEach((it) => { next[it.id] = !allSelected; });
                      setNegSelectedIds(next);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-bold cursor-pointer transition"
                  >
                    {negativeStockItems.every((it) => negSelectedIds[it.id])
                      ? (isHindi ? 'सभी अचयनित करें' : 'Unselect All')
                      : (isHindi ? 'सभी चुनें' : 'Select All')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next: Record<string, number> = {};
                      negativeStockItems.forEach((it) => { next[it.id] = 0; });
                      setNegTargetQtys(next);
                    }}
                    className="px-3 py-1.5 rounded-xl hv-pill-amber border hover:opacity-90 text-xs font-bold cursor-pointer transition"
                  >
                    {isHindi ? 'सभी को 0 (Nil) सेट करें' : 'Set All Target Qty = 0'}
                  </button>
                </div>
              )}
            </div>

            {negBatchNotice && (
              <div className={`px-4 py-2.5 rounded-2xl border text-xs font-bold ${
                negBatchNotice.type === 'ok'
                  ? 'hv-pill-emerald'
                  : 'hv-pill-rose'
              }`}>
                {negBatchNotice.text}
              </div>
            )}

            {negativeStockItems.length === 0 ? (
              <div className="hv-elevated border border-[var(--border-primary)] rounded-2xl p-6 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  {isHindi ? 'बहुत बढ़िया! अभी कोई भी आइटम नेगेटिव स्टॉक में नहीं है।' : 'Clean Inventory! Zero items currently have negative stock.'}
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  {isHindi
                    ? 'आप नीचे दिए गए फॉर्म से किसी भी सिंगल पर्टिकुलर स्टॉक आइटम का एडजस्टमेंट कर सकते हैं।'
                    : 'You can still adjust any single particular stock item below with reason & comments.'}
                </p>
              </div>
            ) : (
              <form onSubmit={handleApplyBatchNegativeClearance} className="space-y-4">
                <div className="overflow-x-auto hv-elevated rounded-xl border border-[var(--border-primary)]">
                  <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
                    <thead className="bg-[var(--bg-elevated)]">
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                        <th className="py-3 px-3 w-10 text-center">{isHindi ? 'चुनें' : 'Pick'}</th>
                        <th className="py-3 px-3">{isHindi ? 'स्टॉक आइटम व कोड' : 'Stock Item & Code'}</th>
                        <th className="py-3 px-3 text-center">{isHindi ? 'गोदाम' : 'Godown'}</th>
                        <th className="py-3 px-3 text-right">{isHindi ? 'वर्तमान नेगेटिव स्टॉक' : 'Current (-ve) Qty'}</th>
                        <th className="py-3 px-3 text-center">{isHindi ? 'नया लक्ष्य स्टॉक' : 'New Target Qty'}</th>
                        <th className="py-3 px-3 text-right">{isHindi ? 'समायोजन अंतर (+)' : 'Adjustment Diff'}</th>
                        <th className="py-3 px-3 text-center">{isHindi ? 'सिंगल एडजस्ट' : 'Single'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-primary)]">
                      {negativeStockItems.map((item) => {
                        const checked = Boolean(negSelectedIds[item.id]);
                        const oldQty = Number(item.currentStock || 0);
                        const targetQty = Number(negTargetQtys[item.id] ?? 0);
                        const diff = Math.round((targetQty - oldQty) * 1000) / 1000;
                        const gObj = godowns.find((g) => g.id === item.defaultGodownId) || godowns[0];
                        return (
                          <tr key={item.id} className={`hover:bg-[var(--hover-surface)] transition ${checked ? 'bg-rose-500/5' : ''}`}>
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => setNegSelectedIds((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                                className="w-4 h-4 accent-rose-500 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-[var(--text-primary)]">{item.name}</div>
                              <div className="text-[10px] font-mono text-[var(--text-muted)]">
                                {item.code || '-'} • {item.category} • Unit: {item.unit || 'PCS'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-center text-[var(--text-secondary)] text-[11px]">
                              {gObj?.name || item.location || 'Main Godown'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-black text-rose-500">
                              {oldQty} {item.unit || 'PCS'}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="number"
                                step="any"
                                value={targetQty}
                                onChange={(e) =>
                                  setNegTargetQtys((prev) => ({
                                    ...prev,
                                    [item.id]: parseFloat(e.target.value) || 0
                                  }))
                                }
                                className="w-24 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-center font-mono font-bold focus:border-emerald-500 focus:outline-none"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-500">
                              {diff >= 0 ? `+${diff}` : diff} {item.unit || 'PCS'}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  setSingleAdjItemId(item.id);
                                  setSingleAdjGodownId(item.defaultGodownId || resolveDefaultGodownId(godowns));
                                  setSingleAdjMode('SET_FINAL');
                                  setSingleAdjQtyInput(0);
                                  setSingleAdjReason('Negative Stock Clearance');
                                  setSingleAdjComment(
                                    isHindi
                                      ? `नेगेटिव स्टॉक (${oldQty} ${item.unit || 'PCS'}) को क्लियर किया गया`
                                      : `Cleared negative stock balance (${oldQty} ${item.unit || 'PCS'})`
                                  );
                                }}
                                className="px-2.5 py-1 rounded-lg hv-pill-indigo border hover:bg-indigo-600 hover:text-white text-[11px] font-bold transition cursor-pointer"
                              >
                                {isHindi ? 'सिर्फ इसे चुनें' : 'Focus Single'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {perms.canCreateEditMasters && (
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 hv-elevated p-4 rounded-2xl border border-[var(--border-primary)] items-end text-xs">
                    <div className="md:col-span-4">
                      <label className="block text-[var(--text-secondary)] font-bold mb-1">
                        {isHindi ? 'नेगेटिव स्टॉक समायोजन का कारण *' : 'Adjustment Reason *'}
                      </label>
                      <select
                        value={negBatchReason}
                        onChange={(e) => setNegBatchReason(e.target.value)}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 focus:border-rose-500 focus:outline-none cursor-pointer"
                      >
                        <option value="Negative Stock Clearance">Negative Stock Clearance (नेगेटिव स्टॉक समायोजन)</option>
                        <option value="Opening Stock Reconciliation">Opening Stock Reconciliation (आरंभिक स्टॉक मिलान)</option>
                        <option value="Unrecorded Purchase / Return">Unrecorded Purchase / Return (अप्रकाशित आवक/खरीद सुधार)</option>
                        <option value="Physical Verification Difference">Physical Verification Difference (भौतिक गणना अंतर)</option>
                      </select>
                    </div>

                    <div className="md:col-span-5">
                      <label className="block text-amber-500 font-bold mb-1">
                        {isHindi ? 'विस्तृत कमेंट (किस स्टॉक व क्यों एडजस्टमेंट हो रहा है) *' : 'Detailed Comments (Which stock & why) *'}
                      </label>
                      <input
                        type="text"
                        value={negBatchComment}
                        onChange={(e) => setNegBatchComment(e.target.value)}
                        placeholder={isHindi ? 'जैसे: मार्च माह भौतिक मिलान के बाद नेगेटिव स्टॉक को शून्य किया गया...' : 'e.g. Month-end physical verification reconciliation to clear negative balances...'}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 placeholder-[var(--text-placeholder)] focus:border-amber-500 focus:outline-none"
                        required
                      />
                    </div>

                    <div className="md:col-span-3">
                      <button
                        type="submit"
                        className="w-full bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white hv-keep-white font-extrabold py-2.5 px-4 rounded-xl shadow-lg transition cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{isHindi ? 'चुने गए नेगेटिव स्टॉक क्लियर करें' : 'Clear Selected Negative Stock'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>

          {/* SECTION B: Single Particular Stock Adjustment Form */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-3xl p-5 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl hv-pill-amber border flex items-center justify-center">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                    {isHindi ? 'सिंगल पर्टिकुलर स्टॉक एडजस्टमेंट (Particular Stock Item)' : 'Single Particular Stock Item Adjustment'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi
                      ? 'किसी भी एक विशेष आइटम को चुनकर उसकी मात्रा बढ़ाएं, घटाएं या भौतिक स्टॉक सेट करें — पूर्ण कमेंट व कारण सहित'
                      : 'Select any specific item to set its exact physical quantity or add/subtract units with full audit comments'}
                  </p>
                </div>
              </div>
            </div>

            {singleAdjNotice && (
              <div className={`px-4 py-2.5 rounded-2xl border text-xs font-bold ${
                singleAdjNotice.type === 'ok'
                  ? 'hv-pill-emerald'
                  : 'hv-pill-rose'
              }`}>
                {singleAdjNotice.text}
              </div>
            )}

            <form onSubmit={handleApplySingleStockAdjustment} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-bold mb-1">
                    {isHindi ? 'आइटम खोजें (Filter Item)' : 'Quick Filter Item'}
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={singleAdjSearch}
                      onChange={(e) => setSingleAdjSearch(e.target.value)}
                      placeholder={isHindi ? 'नाम या कोड लिखें...' : 'Filter by name or code...'}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl pl-8 pr-3 py-2.5 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-bold mb-1">
                    {isHindi ? 'पर्टिकुलर स्टॉक आइटम चुनें *' : 'Select Particular Item *'}
                  </label>
                  <select
                    value={singleAdjItemId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSingleAdjItemId(nextId);
                      const found = data.items.find((i) => i.id === nextId);
                      if (found) {
                        setSingleAdjGodownId(found.defaultGodownId || resolveDefaultGodownId(godowns));
                        setSingleAdjQtyInput(singleAdjMode === 'SET_FINAL' ? (Number(found.currentStock || 0) < 0 ? 0 : Number(found.currentStock || 0)) : 0);
                      }
                    }}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 font-bold focus:border-amber-500 focus:outline-none cursor-pointer"
                  >
                    {singleAdjSelectableItems.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({it.code || 'NO-CODE'}) — Stock: {it.currentStock || 0} {it.unit || 'PCS'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-bold mb-1">
                    {isHindi ? 'गोदाम (Target Godown)' : 'Target Godown'}
                  </label>
                  <select
                    value={singleAdjGodownId}
                    onChange={(e) => setSingleAdjGodownId(e.target.value)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 focus:border-amber-500 focus:outline-none cursor-pointer"
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedSingleAdjItem && (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 hv-elevated p-3.5 rounded-2xl border border-[var(--border-primary)]">
                  <div>
                    <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">
                      {isHindi ? 'वर्तमान सिस्टम स्टॉक' : 'Current System Stock'}
                    </div>
                    <div className={`text-lg font-black font-mono mt-0.5 ${
                      (selectedSingleAdjItem.currentStock || 0) < 0 ? 'text-rose-500' : 'text-[var(--text-primary)]'
                    }`}>
                      {selectedSingleAdjItem.currentStock || 0} {selectedSingleAdjItem.unit || 'PCS'}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[var(--text-secondary)] font-bold mb-1">
                      {isHindi ? 'एडजस्टमेंट मोड' : 'Adjustment Mode'}
                    </label>
                    <div className="grid grid-cols-2 gap-1 hv-surface p-1 rounded-xl border border-[var(--border-primary)]">
                      <button
                        type="button"
                        onClick={() => {
                          setSingleAdjMode('SET_FINAL');
                          setSingleAdjQtyInput(Number(selectedSingleAdjItem.currentStock || 0) < 0 ? 0 : Number(selectedSingleAdjItem.currentStock || 0));
                        }}
                        className={`py-1.5 rounded-lg font-bold text-[11px] cursor-pointer transition ${
                          singleAdjMode === 'SET_FINAL' ? 'bg-amber-500 text-slate-950 font-extrabold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {isHindi ? 'अंतिम स्टॉक सेट' : 'Final Qty'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSingleAdjMode('DELTA');
                          setSingleAdjQtyInput(0);
                        }}
                        className={`py-1.5 rounded-lg font-bold text-[11px] cursor-pointer transition ${
                          singleAdjMode === 'DELTA' ? 'bg-indigo-600 text-white hv-keep-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {isHindi ? '+ / - अंतर जोड़ें' : '+ / - Delta'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[var(--text-secondary)] font-bold mb-1">
                      {singleAdjMode === 'SET_FINAL'
                        ? (isHindi ? 'नया भौतिक स्टॉक *' : 'New Physical Qty *')
                        : (isHindi ? 'जोड़ें (+) या घटाएं (-) *' : 'Add (+) or Deduct (-) *')}
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={singleAdjQtyInput}
                      onChange={(e) => setSingleAdjQtyInput(parseFloat(e.target.value) || 0)}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-center font-mono font-bold text-base focus:border-amber-500 focus:outline-none"
                      required
                    />
                  </div>

                  <div className="flex flex-col justify-center">
                    {(() => {
                      const oldQ = Number(selectedSingleAdjItem.currentStock || 0);
                      const newQ = singleAdjMode === 'SET_FINAL' ? singleAdjQtyInput : oldQ + singleAdjQtyInput;
                      const diffQ = Math.round((newQ - oldQ) * 1000) / 1000;
                      const valImpact = diffQ * Number(selectedSingleAdjItem.purchasePrice || 0);
                      return (
                        <div className="space-y-0.5 text-right md:text-left">
                          <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">
                            {isHindi ? 'परिणाम (Result Preview)' : 'Resulting Stock & Impact'}
                          </div>
                          <div className="font-mono font-black text-sm text-indigo-500">
                            {oldQ} → {Math.round(newQ * 1000) / 1000} {selectedSingleAdjItem.unit || 'PCS'}{' '}
                            <span className={diffQ >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
                              ({diffQ >= 0 ? `+${diffQ}` : diffQ})
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-[var(--text-muted)]">
                            Value: {valImpact >= 0 ? '+' : ''}{formatCurrency(valImpact, currency)}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4">
                  <label className="block text-[var(--text-secondary)] font-bold mb-1">
                    {isHindi ? 'समायोजन का कारण (Reason) *' : 'Adjustment Reason *'}
                  </label>
                  <select
                    value={singleAdjReason}
                    onChange={(e) => setSingleAdjReason(e.target.value)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 focus:border-amber-500 focus:outline-none cursor-pointer"
                  >
                    <option value="Negative Stock Clearance">Negative Stock Clearance (नेगेटिव स्टॉक क्लियरेंस)</option>
                    <option value="Physical Count Discrepancy">Physical Count Discrepancy (भौतिक सत्यापन अंतर)</option>
                    <option value="Opening Stock Correction">Opening Stock Correction (आरंभिक स्टॉक सुधार)</option>
                    <option value="Damage / Breakage">Damage / Breakage (टूटा-फूटा / क्षतिग्रस्त)</option>
                    <option value="Expired / Wastage">Expired / Wastage (एक्सपायर्ड / वेस्टेज)</option>
                    <option value="Theft or Shrinkage">Theft or Shrinkage (चोरी / कमी)</option>
                    <option value="Sample Given / Promo">Sample Given / Promotion (सैंपल वितरण)</option>
                    <option value="Restock Inflow">Manual Inward Correction (मैनुअल आवक सुधार)</option>
                  </select>
                </div>

                <div className="md:col-span-5">
                  <label className="block text-amber-500 font-bold mb-1">
                    {isHindi ? 'कमेंट / विवरण (किस स्टॉक के साथ और क्यों) *' : 'Comments (Which stock & why) *'}
                  </label>
                  <input
                    type="text"
                    value={singleAdjComment}
                    onChange={(e) => setSingleAdjComment(e.target.value)}
                    placeholder={isHindi ? 'लिखें: किस गोदाम/आइटम का स्टॉक किस कारण से एडजस्ट किया जा रहा है...' : 'Describe which item/godown is adjusted and the exact reason...'}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 placeholder-[var(--text-placeholder)] focus:border-amber-500 focus:outline-none"
                    required
                  />
                </div>

                <div className="md:col-span-3">
                  {perms.canCreateEditMasters ? (
                    <button
                      type="submit"
                      className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-2.5 px-4 rounded-xl shadow-lg transition cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isHindi ? 'स्टॉक एडजस्टमेंट लागू करें' : 'Apply Stock Adjustment'}</span>
                    </button>
                  ) : (
                    <div className="text-[11px] text-[var(--text-muted)] text-center py-2">
                      {isHindi ? 'केवल एडमिन/मैनेजर अनुमति' : 'Admin/Manager only'}
                    </div>
                  )}
                </div>
              </div>
            </form>
          </div>

          {/* SECTION C: Stock Adjustment Register & Comments Audit History */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-3xl overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-[var(--border-primary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-[var(--text-primary)] text-sm flex items-center gap-2">
                  <History className="w-4 h-4 text-indigo-500" />
                  <span>{isHindi ? 'स्टॉक एडजस्टमेंट रजिस्टर व कमैंट्स लॉग' : 'Stock Adjustment Register & Comments Log'}</span>
                  <span className="text-[11px] font-mono hv-pill-indigo border px-2 py-0.5 rounded-full">
                    {filteredAdjustmentHistory.length}
                  </span>
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isHindi
                    ? 'प्रत्येक स्टॉक एडजस्टमेंट का पूरा इतिहास — कौन सा आइटम, पुराना/नया स्टॉक, कारण और टिप्पणियाँ'
                    : 'Complete audit register showing every adjusted item, before/after quantities, reason, and detailed comments'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={adjHistorySearch}
                    onChange={(e) => setAdjHistorySearch(e.target.value)}
                    placeholder={isHindi ? 'इतिहास / कमेंट खोजें...' : 'Search item, reason, comment...'}
                    className="hv-input border border-[var(--border-subtle)] rounded-xl pl-8 pr-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                {perms.canExportData && filteredAdjustmentHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={exportAdjustmentRegisterCsv}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'रजिस्टर CSV' : 'Export CSV'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm text-[var(--text-primary)]">
                <thead className="bg-[var(--bg-elevated)]">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                    <th className="py-3 px-4">{isHindi ? 'दिनांक' : 'Date'}</th>
                    <th className="py-3 px-3">{isHindi ? 'आइटम नाम व कोड' : 'Item Name & Code'}</th>
                    <th className="py-3 px-3">{isHindi ? 'गोदाम' : 'Godown'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'पुराना स्टॉक' : 'Old Qty'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'नया स्टॉक' : 'New Qty'}</th>
                    <th className="py-3 px-3 text-right">{isHindi ? 'अंतर (+/-)' : 'Variance'}</th>
                    <th className="py-3 px-3">{isHindi ? 'कारण' : 'Reason'}</th>
                    <th className="py-3 px-4">{isHindi ? 'कमेंट्स / विवरण (Why)' : 'Comments / Audit Note'}</th>
                    <th className="py-3 px-3">{isHindi ? 'उपयोगकर्ता' : 'By'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {filteredAdjustmentHistory.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-[var(--text-muted)]">
                        {isHindi
                          ? 'अभी तक कोई स्टॉक एडजस्टमेंट दर्ज नहीं हुआ है।'
                          : 'No stock adjustments recorded yet.'}
                      </td>
                    </tr>
                  ) : (
                    filteredAdjustmentHistory.map((adj) => (
                      <tr key={adj.id} className="hover:bg-[var(--hover-surface)] transition">
                        <td className="py-2.5 px-4 font-mono text-[var(--text-secondary)] whitespace-nowrap">{adj.date}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-[var(--text-primary)]">{adj.itemName}</div>
                          <div className="text-xs font-mono text-[var(--text-muted)]">{adj.itemCode || '-'}</div>
                        </td>
                        <td className="py-2.5 px-3 text-[var(--text-secondary)] text-xs">{adj.godownName || 'Main Godown'}</td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${adj.previousStock < 0 ? 'text-rose-500' : 'text-[var(--text-secondary)]'}`}>
                          {adj.previousStock}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">{adj.newStock}</td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-black ${adj.difference >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                          {adj.difference >= 0 ? `+${adj.difference}` : adj.difference}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="hv-pill-amber border text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap">
                            {adj.reason}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-[var(--text-secondary)] max-w-xs">{adj.notes || adj.reason}</td>
                        <td className="py-2.5 px-3 text-[var(--text-muted)] text-xs whitespace-nowrap">{adj.adjustedBy || 'Admin'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 8: IMEI / Serial & Warranty Lifecycle Register */}
      {activeSubTab === 'serials' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="hv-surface border border-[var(--border-primary)] rounded-xl py-2 px-3">
              <div className="text-[11px] uppercase font-bold text-[var(--text-muted)]">{isHindi ? 'कुल पंजीकृत IMEI' : 'Total Tracked Units'}</div>
              <div className="text-sm sm:text-base font-bold font-mono text-[var(--text-primary)] mt-0.5">{serialStats.total}</div>
            </div>
            <div className="hv-surface border border-[var(--border-primary)] rounded-xl py-2 px-3">
              <div className="text-[11px] uppercase font-bold text-emerald-500">{isHindi ? 'इन-स्टॉक' : 'In Stock (Available)'}</div>
              <div className="text-sm sm:text-base font-bold font-mono text-emerald-500 mt-0.5">{serialStats.inStock}</div>
            </div>
            <div className="hv-surface border border-[var(--border-primary)] rounded-xl py-2 px-3">
              <div className="text-[11px] uppercase font-bold text-indigo-500">{isHindi ? 'बिक चुके यूनिट्स' : 'Sold Units'}</div>
              <div className="text-sm sm:text-base font-bold font-mono text-indigo-500 mt-0.5">{serialStats.sold}</div>
            </div>
            <div className="hv-surface border border-[var(--border-primary)] rounded-xl py-2 px-3">
              <div className="text-[11px] uppercase font-bold text-cyan-500">{isHindi ? 'सक्रिय वारंटी' : 'Active Warranty'}</div>
              <div className="text-sm sm:text-base font-bold font-mono text-cyan-500 mt-0.5">{serialStats.activeWarranty}</div>
            </div>
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 hv-surface p-2.5 rounded-xl border border-[var(--border-primary)]">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-violet-500" />
              <input
                type="text"
                value={serialLookupQuery}
                onChange={(e) => setSerialLookupQuery(e.target.value)}
                placeholder={isHindi ? 'IMEI-1, IMEI-2, सीरियल, ब्रांड, मॉडल, सप्लायर या ग्राहक का नाम स्कैन/खोजें...' : 'Scan or search IMEI-1, IMEI-2, Serial, Brand, Model, Supplier or Customer...'}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg pl-9 pr-4 py-1.5 text-xs font-mono focus:outline-none focus:border-violet-500"
              />
            </div>
            <div className="flex items-center gap-2">
              {(['ALL', 'IN_STOCK', 'SOLD'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSerialLookupStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    serialLookupStatusFilter === st
                      ? 'bg-violet-600 text-white hv-keep-white border-violet-500'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--hover-surface)]'
                  }`}
                >
                  {st === 'ALL' ? (isHindi ? 'सभी' : 'All') : st === 'IN_STOCK' ? 'In Stock' : 'Sold'}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setSelectedSerialRecord(exactLookupSerial || filteredSerialRecords[0] || null);
                  setShowSerialLookupModal(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isHindi ? 'लाइफसाइकिल व्यू' : 'Lookup Card'}</span>
              </button>
            </div>
          </div>

          <div className="hv-surface border border-[var(--border-primary)] rounded-xl shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs text-[var(--text-secondary)]">
                <thead className="hv-elevated">
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">{isHindi ? 'IMEI-1 / IMEI-2 / सीरियल' : 'IMEI / Serial Numbers'}</th>
                    <th className="py-3 px-3">{isHindi ? 'प्रोडक्ट व मॉडल' : 'Item & Brand / Model'}</th>
                    <th className="py-3 px-3 text-center">{isHindi ? 'स्थिति' : 'Status'}</th>
                    <th className="py-3 px-3">{isHindi ? 'खरीद स्रोत (Purchase)' : 'Purchase / Opening'}</th>
                    <th className="py-3 px-3">{isHindi ? 'बिक्री व ग्राहक (Sale)' : 'Sale & Customer'}</th>
                    <th className="py-3 px-4">{isHindi ? 'वारंटी स्थिति' : 'Warranty Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {filteredSerialRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[var(--text-muted)]">
                        <Smartphone className="w-8 h-8 mx-auto mb-2 opacity-40" />
                        <p>{isHindi ? 'कोई IMEI / सीरियल रिकॉर्ड नहीं मिला।' : 'No IMEI / Serial records found matching your query.'}</p>
                      </td>
                    </tr>
                  ) : (
                    filteredSerialRecords.map((rec) => {
                      const ws = getWarrantyStatus(rec.warrantyExpiryDate, rec.warrantyMonths);
                      return (
                        <tr
                          key={rec.id}
                          onClick={() => {
                            setSelectedSerialRecord(rec);
                            setShowSerialLookupModal(true);
                          }}
                          className="hover:bg-[var(--hover-surface)] cursor-pointer transition"
                        >
                          <td className="py-3 px-4 font-mono">
                            <div className="font-black text-[var(--text-primary)]">{rec.imei1}</div>
                            {rec.imei2 && <div className="text-[10px] text-cyan-500">IMEI-2: {rec.imei2}</div>}
                            {rec.serialNumber && <div className="text-[10px] text-[var(--text-muted)]">S/N: {rec.serialNumber}</div>}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-[var(--text-primary)]">{rec.itemName}</div>
                            {(rec.brand || rec.modelVariant) && (
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {[rec.brand, rec.modelVariant].filter(Boolean).join(' • ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                              rec.status === 'IN_STOCK' ? 'hv-pill-emerald' : 'hv-pill-indigo'
                            }`}>
                              {rec.status === 'IN_STOCK' ? 'IN STOCK' : 'SOLD'}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            {rec.purchaseBillNumber ? (
                              <>
                                <div className="font-bold text-[var(--text-primary)]">{rec.purchaseBillNumber}</div>
                                <div className="text-[10px] text-[var(--text-muted)]">{rec.supplierName || 'Supplier'} • {rec.purchaseDate || ''}</div>
                              </>
                            ) : (
                              <span className="text-[11px] text-[var(--text-muted)]">
                                {rec.sourceType === 'OPENING_STOCK' ? 'Opening Stock' : 'Manual Entry'} ({rec.purchaseDate || '—'})
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            {rec.saleInvoiceNumber ? (
                              <>
                                <div className="font-bold text-indigo-500">{rec.saleInvoiceNumber}</div>
                                <div className="text-[10px] text-[var(--text-muted)]">{rec.customerName || 'Walk-in'} • {rec.saleDate || ''}</div>
                              </>
                            ) : (
                              <span className="text-[11px] text-emerald-500 font-semibold">Available for Sale</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              ws.status === 'ACTIVE'
                                ? 'hv-pill-emerald'
                                : ws.status === 'EXPIRING_SOON'
                                ? 'hv-pill-amber'
                                : ws.status === 'EXPIRED'
                                ? 'hv-pill-rose'
                                : 'hv-pill-slate'
                            }`}>
                              {ws.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 9: Size & Color Stock Matrix */}
      {activeSubTab === 'variant_matrix' && (() => {
        const allGroups = buildVariantMatrixGroups(data.items || []);
        const distinctBrands = Array.from(
          new Set(allGroups.map((g) => g.brand).filter(Boolean) as string[])
        ).sort();
        const mq = matrixSearch.trim().toLowerCase();
        const visibleGroups = allGroups.filter((g) => {
          if (matrixBrandFilter !== 'ALL' && g.brand !== matrixBrandFilter) return false;
          if (!mq) return true;
          return (
            g.title.toLowerCase().includes(mq) ||
            (g.brand || '').toLowerCase().includes(mq) ||
            (g.articleStyleNo || '').toLowerCase().includes(mq) ||
            (g.fabricMaterial || '').toLowerCase().includes(mq) ||
            g.colors.some((c) => c.toLowerCase().includes(mq)) ||
            g.sizes.some((s) => s.toLowerCase().includes(mq))
          );
        });

        return (
          <div className="space-y-3">
            {/* Toolbar */}
            <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-2.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  placeholder={isHindi ? 'स्टाइल, ब्रांड, साइज, कलर या फैब्रिक से खोजें...' : 'Search by style, article no., brand, size, color, fabric...'}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl pl-9 pr-4 py-2 text-sm focus:outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {distinctBrands.length > 0 && (
                  <select
                    value={matrixBrandFilter}
                    onChange={(e) => setMatrixBrandFilter(e.target.value)}
                    className="hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs font-semibold"
                  >
                    <option value="ALL">{isHindi ? 'सभी ब्रांड (All Brands)' : 'All Brands'}</option>
                    {distinctBrands.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                )}
                {perms.canCreateEditMasters && (
                  <button
                    type="button"
                    onClick={() => {
                      setMxBaseName('');
                      setMxBrand('');
                      setMxArticleNo('');
                      setMxFabric('');
                      setMxCategory('Textiles & Garments');
                      setMxUnit('PCS');
                      setMxHsn('6205');
                      setMxTaxRate(5);
                      setMxPurchasePrice(0);
                      setMxSalesPrice(0);
                      setMxMrp(0);
                      setMxDefaultQty(5);
                      setMxSelectedSizes(['S', 'M', 'L', 'XL']);
                      setMxSelectedColors(['Black', 'Blue']);
                      setMxCellStocks({});
                      setMxError(null);
                      setShowMatrixGeneratorModal(true);
                    }}
                    className="bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isHindi ? '+ नया साइज × कलर मैट्रिक्स बनाएं' : '+ Create Size × Color Matrix'}</span>
                  </button>
                )}
              </div>
            </div>

            {visibleGroups.length === 0 ? (
              <div className="hv-surface border border-[var(--border-primary)] rounded-3xl p-10 text-center space-y-3">
                <Shirt className="w-10 h-10 mx-auto text-amber-500 opacity-70" />
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  {isHindi ? 'कोई साइज व कलर वेरिएंट नहीं मिला' : 'No Size & Color Variant Stock Found Yet'}
                </div>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  {isHindi
                    ? 'प्रत्येक साइज (S, M, L, XL या 6–11) और कलर के लिए अलग स्टॉक व हैंग-टैग बारकोड तुरंत बनाने के लिए नीचे क्लिक करें।'
                    : 'Generate Size × Color variants (Apparel S–XXL / Footwear 6–11) with unique variant barcodes, MRP, and printable hang-tag labels in one step.'}
                </p>
                {perms.canCreateEditMasters && (
                  <button
                    type="button"
                    onClick={() => setShowMatrixGeneratorModal(true)}
                    className="inline-flex items-center gap-2 bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold px-4 py-2.5 rounded-xl text-xs cursor-pointer transition"
                  >
                    <LayoutGrid className="w-4 h-4" />
                    <span>{isHindi ? 'पहला वेरिएंट मैट्रिक्स बनाएं' : 'Create First Size × Color Matrix'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4 pb-4">
                {visibleGroups.map((group) => {
                  const hangTagsForGroup: BarcodeLabelTarget[] = group.items.map((it) => ({
                    itemId: it.id,
                    itemName: it.name,
                    itemCode: it.code,
                    barcode: resolveUniqueItemBarcode(it),
                    price: it.salesPrice || it.sellingPrice,
                    wholesalePrice: it.wholesalePrice,
                    mrp: it.mrp,
                    unit: it.unit,
                    brand: it.brand,
                    articleStyleNo: it.articleStyleNo,
                    variantSize: it.variantSize,
                    variantColor: it.variantColor,
                    fabricMaterial: it.fabricMaterial,
                  }));

                  return (
                    <div
                      key={group.groupKey}
                      className="hv-surface border border-[var(--border-primary)] rounded-2xl overflow-hidden shadow-lg"
                    >
                      <div className="hv-elevated px-4 py-3 border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-bold text-sm text-[var(--text-primary)]">{group.title}</h4>
                            {group.brand && (
                              <span className="hv-pill-indigo border text-[10px] font-bold px-2 py-0.5 rounded">
                                {group.brand}
                              </span>
                            )}
                            {group.articleStyleNo && (
                              <span className="hv-pill-slate border text-[10px] font-mono px-2 py-0.5 rounded">
                                Style: {group.articleStyleNo}
                              </span>
                            )}
                            {group.fabricMaterial && (
                              <span className="text-[11px] text-[var(--text-muted)] font-medium">
                                · {group.fabricMaterial}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono tabular-nums">
                            {group.colors.length} Colors × {group.sizes.length} Sizes · Total Stock: <strong className="text-emerald-500">{group.totalStock}</strong>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (hangTagsForGroup.length > 0) {
                              setBatchBarcodeTargets(hangTagsForGroup.length > 1 ? hangTagsForGroup : null);
                              setBarcodePrintTarget(hangTagsForGroup[0]);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold cursor-pointer transition"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'सभी हैंग-टैग प्रिंट करें' : 'Print All Hang-Tags'}</span>
                        </button>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[var(--border-primary)] hv-canvas text-[var(--text-muted)] uppercase font-bold">
                              <th className="py-2.5 px-4 min-w-[130px]">{isHindi ? 'कलर \\ साइज' : 'Color \\ Size'}</th>
                              {group.sizes.map((sz) => (
                                <th key={sz} className="py-2.5 px-3 text-center font-mono min-w-[92px]">
                                  {sz}
                                </th>
                              ))}
                              <th className="py-2.5 px-3 text-right font-mono">{isHindi ? 'कुल' : 'Total'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-primary)]">
                            {group.colors.map((col) => {
                              let rowTotal = 0;
                              return (
                                <tr key={col} className="hover:bg-[var(--hover-surface)]">
                                  <td className="py-2.5 px-4 font-bold text-[var(--text-primary)]">{col}</td>
                                  {group.sizes.map((sz) => {
                                    const cellItems = group.cellMap.get(`${col}:::${sz}`) || [];
                                    const cellQty = cellItems.reduce((s, it) => s + Number(it.currentStock || 0), 0);
                                    rowTotal += cellQty;
                                    const firstItem = cellItems[0];
                                    const isOut = cellQty <= 0;
                                    const isLow = firstItem && cellQty > 0 && cellQty <= (firstItem.minStockLevel || 5);
                                    return (
                                      <td key={sz} className="py-2 px-2 text-center">
                                        {firstItem ? (
                                          <div className="inline-flex flex-col items-center gap-0.5">
                                            <span
                                              className={`font-mono tabular-nums font-black px-2 py-0.5 rounded border text-xs ${
                                                isOut
                                                  ? 'hv-pill-rose'
                                                  : isLow
                                                  ? 'hv-pill-amber'
                                                  : 'hv-pill-emerald'
                                              }`}
                                            >
                                              {cellQty}
                                            </span>
                                            <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setBatchBarcodeTargets(null);
                                                  setBarcodePrintTarget({
                                                    itemId: firstItem.id,
                                                    itemName: firstItem.name,
                                                    itemCode: firstItem.code,
                                                    barcode: resolveUniqueItemBarcode(firstItem),
                                                    price: firstItem.salesPrice || firstItem.sellingPrice,
                                                    wholesalePrice: firstItem.wholesalePrice,
                                                    mrp: firstItem.mrp,
                                                    unit: firstItem.unit,
                                                    brand: firstItem.brand,
                                                    articleStyleNo: firstItem.articleStyleNo,
                                                    variantSize: firstItem.variantSize,
                                                    variantColor: firstItem.variantColor,
                                                    fabricMaterial: firstItem.fabricMaterial,
                                                  });
                                                }}
                                                className="text-cyan-500 hover:underline cursor-pointer"
                                                title="Print Hang-Tag"
                                              >
                                                Tag
                                              </button>
                                              {perms.canCreateEditMasters && (
                                                <>
                                                  <span>·</span>
                                                  <button
                                                    type="button"
                                                    onClick={() => openEditModal(firstItem)}
                                                    className="text-indigo-500 hover:underline cursor-pointer"
                                                    title="Edit Variant"
                                                  >
                                                    Edit
                                                  </button>
                                                </>
                                              )}
                                            </div>
                                          </div>
                                        ) : (
                                          <span className="text-[var(--text-muted)] opacity-40 font-mono">—</span>
                                        )}
                                      </td>
                                    );
                                  })}
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-black text-[var(--text-primary)]">
                                    {rowTotal}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* VIEW 10: Production & Bill of Materials (BOM) */}
      {activeSubTab === 'production_bom' && (() => {
        const query = bomSearch.trim().toLowerCase();
        const filteredRecipes = bomRecipes.filter(
          (r) =>
            r.name.toLowerCase().includes(query) ||
            r.finishedItemName.toLowerCase().includes(query) ||
            (r.finishedItemCode && r.finishedItemCode.toLowerCase().includes(query)) ||
            (r.notes && r.notes.toLowerCase().includes(query))
        );

        const filteredBatches = productionBatches.filter(
          (b) =>
            b.batchNumber.toLowerCase().includes(query) ||
            b.finishedItemName.toLowerCase().includes(query) ||
            (b.recipeId && b.recipeId.toLowerCase().includes(query)) ||
            (b.godownName && b.godownName.toLowerCase().includes(query))
        );

        const totalBatchesCount = productionBatches.length;
        const totalUnitsProduced = productionBatches.reduce((acc, b) => acc + (b.producedQuantity || 0), 0);
        const totalProductionValue = productionBatches.reduce((acc, b) => acc + (b.totalProductionCost || 0), 0);

        return (
          <div className="space-y-3">
            {/* Header & Quick Action Bar */}
            <div className="hv-surface py-2.5 px-4 rounded-xl border border-[var(--border-primary)] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-2.5 shadow-sm">
              <div className="flex items-center gap-2.5">
                <Factory className="w-4 h-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      {isHindi ? 'उत्पादन एवं बीओएम (BOM)' : 'Production & Bill of Materials (BOM)'}
                    </h2>
                    <span className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
                      Manufacturing
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                {bomRecipes.length === 0 && (
                  <button
                    type="button"
                    onClick={() => saveBomRecipes(DEFAULT_SAMPLE_BOMS)}
                    className="px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-emerald-500/20 transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'सैंपल बीओएम लोड करें' : 'Load Sample BOM'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleOpenCreateBomModal()}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-bold flex items-center gap-1.5 text-[var(--text-primary)] cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isHindi ? 'नया बीओएम' : 'New BOM Recipe'}</span>
                </button>

                <button
                  type="button"
                  disabled={bomRecipes.length === 0}
                  onClick={() => {
                    if (bomRecipes.length > 0) handleOpenRunBatchModal(bomRecipes[0]);
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-sm ${
                    bomRecipes.length === 0
                      ? 'bg-slate-300 dark:bg-slate-800 text-slate-500 cursor-not-allowed opacity-60'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white'
                  }`}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{isHindi ? 'बैच चलाएं' : 'Run Batch'}</span>
                </button>
              </div>
            </div>

            {/* Slim Metrics KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="hv-surface py-2 px-3 rounded-xl border border-[var(--border-primary)]">
                <div className="text-[11px] text-[var(--text-muted)] font-bold uppercase tracking-wider">
                  {isHindi ? 'सक्रिय बीओएम' : 'Active BOMs'}
                </div>
                <div className="text-sm sm:text-base font-bold text-[var(--text-primary)] font-mono mt-0.5">{bomRecipes.length}</div>
              </div>

              <div className="hv-surface py-2 px-3 rounded-xl border border-[var(--border-primary)]">
                <div className="text-[11px] text-[var(--text-muted)] font-bold uppercase tracking-wider">
                  {isHindi ? 'उत्पादित बैच' : 'Batches Executed'}
                </div>
                <div className="text-sm sm:text-base font-bold text-[var(--text-primary)] font-mono mt-0.5">{totalBatchesCount}</div>
              </div>

              <div className="hv-surface py-2 px-3 rounded-xl border border-[var(--border-primary)]">
                <div className="text-[11px] text-[var(--text-muted)] font-bold uppercase tracking-wider">
                  {isHindi ? 'कुल निर्मित इकाइयाँ' : 'Units Produced'}
                </div>
                <div className="text-sm sm:text-base font-bold text-[var(--text-primary)] font-mono mt-0.5">
                  {totalUnitsProduced.toLocaleString()}
                </div>
              </div>

              <div className="hv-surface py-2 px-3 rounded-xl border border-[var(--border-primary)]">
                <div className="text-[11px] text-[var(--text-muted)] font-bold uppercase tracking-wider">
                  {isHindi ? 'कुल उत्पादन मूल्य' : 'Total Production'}
                </div>
                <div className="text-sm sm:text-base font-bold text-amber-500 font-mono mt-0.5">
                  {formatCurrency(totalProductionValue, data.company.currency)}
                </div>
              </div>
            </div>

            {/* Navigation & Search Filter */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 hv-surface p-3 rounded-2xl border border-[var(--border-primary)]">
              <div className="flex items-center gap-1.5 p-1 bg-[var(--bg-elevated)] rounded-xl border border-[var(--border-subtle)] shrink-0">
                <button
                  type="button"
                  onClick={() => setBomSubView('recipes')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    bomSubView === 'recipes'
                      ? 'bg-emerald-600 text-white hv-keep-white shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'बीओएम रेसिपी निर्देशिका' : 'BOM Recipes Directory'}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${bomSubView === 'recipes' ? 'bg-emerald-700 text-white' : 'hv-pill-slate'}`}>
                    {bomRecipes.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setBomSubView('history')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    bomSubView === 'history'
                      ? 'bg-emerald-600 text-white hv-keep-white shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'बैच उत्पादन इतिहास' : 'Production Batch History'}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${bomSubView === 'history' ? 'bg-emerald-700 text-white' : 'hv-pill-slate'}`}>
                    {productionBatches.length}
                  </span>
                </button>
              </div>

              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={bomSearch}
                  onChange={(e) => setBomSearch(e.target.value)}
                  placeholder={
                    bomSubView === 'recipes'
                      ? (isHindi ? 'रेसिपी नाम, उत्पाद या सामग्री से खोजें...' : 'Search recipes by name, product or ingredients...')
                      : (isHindi ? 'बैच नंबर या उत्पाद से खोजें...' : 'Search batches by number or finished item...')
                  }
                  className="w-full hv-input pl-9 pr-3 py-1.5 text-xs rounded-xl border border-[var(--border-subtle)] focus:border-emerald-500"
                />
              </div>
            </div>

            {/* TAB CONTENT 1: BOM Recipes Directory */}
            {bomSubView === 'recipes' && (
              <div className="flex flex-col gap-3">
                {filteredRecipes.length === 0 ? (
                  <div className="hv-surface p-12 text-center rounded-3xl border border-[var(--border-primary)] flex flex-col items-center justify-center">
                    <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mb-4">
                      <Factory className="w-8 h-8" />
                    </div>
                    <h3 className="text-base font-bold text-[var(--text-primary)] mb-1">
                      {isHindi ? 'कोई बीओएम रेसिपी नहीं मिली' : 'No Bill of Materials (BOM) Recipes Found'}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] max-w-md mb-6">
                      {isHindi
                        ? 'तैयार उत्पाद बनाने के लिए कच्चा माल, मात्रा, वेस्टेज एवं मजदूरी जोड़कर पहला बीओएम फॉर्मूला बनाएं।'
                        : 'Define standard recipes with raw materials, scrap wastage %, direct labor, and electricity overheads.'}
                    </p>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleOpenCreateBomModal()}
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-md"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{isHindi ? '+ नया बीओएम नुस्खा बनाएं' : '+ Create First BOM Recipe'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => saveBomRecipes(DEFAULT_SAMPLE_BOMS)}
                        className="px-4 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-bold text-[var(--text-primary)] cursor-pointer"
                      >
                        {isHindi ? 'सैंपल परिधान बीओएम लोड करें' : 'Load Sample Textile BOM'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {filteredRecipes.map((recipe) => {
                      const rawCost = recipe.materials.reduce((sum, mat) => {
                        const waste = Number(mat.wastePercentage) || 0;
                        const qty = (Number(mat.quantityPerUnit) || 0) * (1 + waste / 100);
                        const rate = Number(mat.unitCost) || 0;
                        return sum + qty * rate;
                      }, 0);
                      const directLabor = (Number(recipe.laborCostPerUnit) || 0) * (recipe.outputQuantity || 1);
                      const directElectricity = (Number(recipe.electricityCostPerUnit) || 0) * (recipe.outputQuantity || 1);
                      const directPackaging = (Number(recipe.packagingCostPerUnit) || 0) * (recipe.outputQuantity || 1);
                      const directOverhead =
                        directElectricity +
                        directPackaging +
                        (Number(recipe.overheadCostPerUnit) || 0) * (recipe.outputQuantity || 1);
                      const totalBatchCost = rawCost + directLabor + directOverhead;
                      const unitCost = totalBatchCost / (recipe.outputQuantity || 1);

                      return (
                        <div
                          key={recipe.id}
                          className="hv-surface rounded-3xl border border-[var(--border-primary)] shadow-sm overflow-hidden flex flex-col justify-between hover:border-emerald-500/40 transition duration-150"
                        >
                          <div className="p-4 sm:p-5 flex flex-col gap-3.5">
                            {/* Card Header */}
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="font-black text-sm text-[var(--text-primary)] truncate">
                                    {recipe.name}
                                  </h3>
                                  <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded-md">
                                    Output: {recipe.outputQuantity} {recipe.unit}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mt-1">
                                  <Package className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                  <span className="font-semibold text-[var(--text-secondary)] truncate">
                                    {recipe.finishedItemName || 'Finished Item'}
                                  </span>
                                  {recipe.finishedItemCode && (
                                    <span className="font-mono text-[11px] text-indigo-500">
                                      ({recipe.finishedItemCode})
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenRunBatchModal(recipe)}
                                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-sm transition"
                                  title="Run Production Batch"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  <span>{isHindi ? 'बैच चलाएं' : 'Run Batch'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenCreateBomModal(recipe)}
                                  className="p-1.5 rounded-xl border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-indigo-500 cursor-pointer transition"
                                  title="Edit BOM Recipe"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmRecipe(recipe)}
                                  className="p-1.5 rounded-xl border border-[var(--border-subtle)] hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-500 cursor-pointer transition"
                                  title="Delete BOM Recipe"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Materials List Table */}
                            <div className="border border-[var(--border-primary)] rounded-2xl overflow-hidden bg-[var(--bg-elevated)]/50">
                              <div className="px-3 py-1.5 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between text-[11px] font-bold text-[var(--text-muted)]">
                                <span>{isHindi ? 'कच्चा माल घटक (Raw Materials)' : 'Raw Material Line Items'} ({recipe.materials.length})</span>
                                <span>{isHindi ? 'अनुमानित लागत' : 'Est. Amount'}</span>
                              </div>
                              <div className="max-h-36 overflow-y-auto divide-y divide-[var(--border-primary)] text-xs">
                                {recipe.materials.map((mat, idx) => {
                                  const waste = Number(mat.wastePercentage) || 0;
                                  const lineQty = (Number(mat.quantityPerUnit) || 0) * (1 + waste / 100);
                                  const lineCost = lineQty * (Number(mat.unitCost) || 0);
                                  return (
                                    <div key={idx} className="px-3 py-1.5 flex items-center justify-between gap-2">
                                      <div className="flex-1 min-w-0">
                                        <div className="font-semibold text-[var(--text-primary)] truncate">
                                          {mat.itemName}
                                        </div>
                                        <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-2">
                                          <span>
                                            Qty: {mat.quantityPerUnit} {mat.unit}
                                          </span>
                                          {waste > 0 && (
                                            <span className="text-amber-500 font-semibold">
                                              (+{waste}% waste = {lineQty.toFixed(3)} {mat.unit})
                                            </span>
                                          )}
                                          <span>@ {formatCurrency(mat.unitCost || 0, data.company.currency)}</span>
                                        </div>
                                      </div>
                                      <div className="font-mono font-bold text-[var(--text-secondary)] text-right shrink-0">
                                        {formatCurrency(lineCost, data.company.currency)}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            {recipe.notes && (
                              <p className="text-[11px] text-[var(--text-muted)] italic line-clamp-1">
                                {recipe.notes}
                              </p>
                            )}
                          </div>

                          {/* Cost Breakdown Footer */}
                          <div className="px-4 py-3 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-3 text-xs">
                            <div className="flex items-center gap-3 flex-wrap text-[11px]">
                              <div>
                                <span className="text-[var(--text-muted)]">Materials: </span>
                                <span className="font-bold text-[var(--text-primary)]">
                                  {formatCurrency(rawCost, data.company.currency)}
                                </span>
                              </div>
                              {(directLabor > 0 || directOverhead > 0) && (
                                <div>
                                  <span className="text-[var(--text-muted)]">Labor & OH: </span>
                                  <span className="font-bold text-[var(--text-primary)]">
                                    {formatCurrency(directLabor + directOverhead, data.company.currency)}
                                  </span>
                                </div>
                              )}
                              <div>
                                <span className="text-[var(--text-muted)]">Total Batch: </span>
                                <span className="font-black text-emerald-600 dark:text-emerald-400">
                                  {formatCurrency(totalBatchCost, data.company.currency)}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-bold text-[var(--text-muted)]">
                                {isHindi ? 'इकाई लागत:' : 'Cost / Unit:'}
                              </span>
                              <span className="hv-pill-emerald border px-2.5 py-1 rounded-xl font-mono font-black text-xs">
                                {formatCurrency(unitCost, data.company.currency)} / {recipe.unit}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 2: Production Batch History */}
            {bomSubView === 'history' && (
              <div className="hv-surface rounded-3xl border border-[var(--border-primary)] shadow-sm overflow-hidden flex flex-col">
                <div className="p-4 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-emerald-500" />
                    <span className="font-black text-sm text-[var(--text-primary)]">
                      {isHindi ? 'पूर्ण किए गए उत्पादन बैच' : 'Executed Production Runs'} ({filteredBatches.length})
                    </span>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    {isHindi ? 'सभी बैच विवरण एवं स्टॉक लेजर रिकॉर्ड' : 'Auto-deducted raw stock & incremented finished stock'}
                  </span>
                </div>

                {filteredBatches.length === 0 ? (
                  <div className="p-12 text-center text-xs text-[var(--text-muted)]">
                    {isHindi
                      ? 'कोई उत्पादन बैच इतिहास उपलब्ध नहीं है। ऊपर "उत्पादन बैच चलाएं" पर क्लिक करें।'
                      : 'No production batches executed yet. Click "Run Production Batch" above to start your first run.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--bg-elevated)]/60 border-b border-[var(--border-primary)] text-[11px] text-[var(--text-muted)] font-bold uppercase tracking-wider">
                        <tr>
                          <th className="py-3 px-4">Batch Number</th>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Finished Item</th>
                          <th className="py-3 px-4 text-right">Produced Qty</th>
                          <th className="py-3 px-4 text-right">Raw Material Cost</th>
                          <th className="py-3 px-4 text-right">Labor & OH</th>
                          <th className="py-3 px-4 text-right">Total Cost</th>
                          <th className="py-3 px-4 text-right">Unit Cost</th>
                          <th className="py-3 px-4 text-center">Status</th>
                          <th className="py-3 px-4 text-center">Slip</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-primary)] font-medium">
                        {filteredBatches.map((batch) => (
                          <tr key={batch.id} className="hover:bg-[var(--bg-hover)] transition">
                            <td className="py-3 px-4 font-mono font-bold text-indigo-500 whitespace-nowrap">
                              {batch.batchNumber}
                            </td>
                            <td className="py-3 px-4 text-[var(--text-secondary)] whitespace-nowrap">
                              {batch.date}
                            </td>
                            <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                              <div>{batch.finishedItemName}</div>
                              {batch.godownName && (
                                <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
                                  <Warehouse className="w-3 h-3 text-cyan-500" />
                                  <span>{batch.godownName}</span>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-bold text-[var(--text-primary)]">
                              {batch.producedQuantity} {batch.unit}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-[var(--text-secondary)]">
                              {formatCurrency(batch.rawMaterialCost, data.company.currency)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-[var(--text-secondary)]">
                              {formatCurrency(batch.additionalCost, data.company.currency)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-black text-emerald-600 dark:text-emerald-400">
                              {formatCurrency(batch.totalProductionCost, data.company.currency)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-[var(--text-primary)]">
                              {formatCurrency(batch.unitCost, data.company.currency)} / {batch.unit}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                                {batch.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                type="button"
                                onClick={() => setViewingBatchRecord(batch)}
                                className="p-1.5 rounded-xl border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] text-emerald-600 dark:text-emerald-400 font-bold text-xs flex items-center gap-1 mx-auto cursor-pointer"
                                title="View & Print Production Slip"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Slip</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* ===================== MODALS ===================== */}

      {/* MODAL 1: Add or Edit Item Modal */}
      {showAddEditModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fadeIn">
            <div className="hv-elevated px-6 py-4 border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl hv-pill-indigo border flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {editingItem 
                      ? (isHindi ? 'आइटम विवरण संपादित करें' : 'Edit Inventory Item') 
                      : (isHindi ? 'नया इन्वेंटरी स्टॉक आइटम जोड़ें' : 'Add New Inventory Item')}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi ? 'स्टॉक स्तर, रीऑर्डर पॉइंट्स और टैक्स दरें निर्धारित करें' : 'Define stock levels, reorder threshold, and taxation rates'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAddEditModal(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 rounded-lg hover:bg-[var(--hover-surface)] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="p-6 space-y-4 overflow-y-auto text-xs">
              {itemFormError && (
                <div className="hv-pill-rose border px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2">
                  <span>{itemFormError}</span>
                  <button type="button" onClick={() => setItemFormError(null)} className="opacity-80 hover:opacity-100 cursor-pointer">✕</button>
                </div>
              )}
              {/* Row 1: Item Name, Code & Barcode */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2 relative">
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'आइटम का नाम *' : 'Item Name *'}
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setActiveHsnLookupField('name');
                      if (e.target.value.trim().length >= 2) setBarcodeNotice(null);
                    }}
                    onFocus={() => setActiveHsnLookupField('name')}
                    onBlur={() => setTimeout(() => setActiveHsnLookupField((prev) => (prev === 'name' ? null : prev)), 150)}
                    placeholder={isMedicalMode ? 'e.g. Dolo 650mg Tablet' : 'e.g. Dell Core i7 Business Laptop'}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-medium focus:border-indigo-500 focus:outline-none"
                    required
                  />
                  {activeHsnLookupField === 'name' && hsnAutocompleteSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-40 hv-surface border border-indigo-500/40 rounded-2xl shadow-2xl overflow-hidden max-h-60 overflow-y-auto">
                      <div className="px-3 py-1.5 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] text-[10px] font-bold uppercase tracking-wider text-indigo-500 flex items-center justify-between">
                        <span>{isHindi ? 'स्मार्ट HSN / GST सुझाव' : 'Smart HSN & GST Rate Suggestions'}</span>
                        <span>{isHindi ? 'चुनने के लिए क्लिक करें' : 'Click to auto-fill'}</span>
                      </div>
                      {hsnAutocompleteSuggestions.map((entry) => (
                        <button
                          key={`${entry.code}_${entry.name}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleApplyHsnSuggestion(entry);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-indigo-500/10 border-b border-[var(--border-primary)] last:border-b-0 flex items-center justify-between gap-2 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-xs text-[var(--text-primary)] truncate">
                              {entry.name}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)] truncate">
                              {entry.category}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono">
                            <span className="hv-pill-indigo border px-1.5 py-0.5 rounded text-[10px] font-bold">
                              {entry.code}
                            </span>
                            <span className="hv-pill-emerald border px-1.5 py-0.5 rounded text-[10px] font-bold">
                              {entry.gstRate}%
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center justify-between gap-1">
                    <span>{isHindi ? 'आइटम कोड' : 'Item Code'}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCode(
                          generateNextItemCode(
                            data.items || [],
                            appConfig.itemCodePrefix,
                            appConfig.itemCodeNextNumber
                          )
                        )
                      }
                      className="text-[10px] text-indigo-500 hover:underline font-bold cursor-pointer"
                      title={
                        (appConfig.itemCodeMode || 'AUTO') === 'MANUAL'
                          ? 'Manual mode active — click to auto-generate next SKU'
                          : 'Click to reset to next auto-generated SKU'
                      }
                    >
                      {isHindi
                        ? 'स्वतः'
                        : (appConfig.itemCodeMode || 'AUTO') === 'MANUAL'
                          ? 'Manual · Auto'
                          : 'Auto'}
                    </button>
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder={`${appConfig.itemCodePrefix || 'ITM-'}${appConfig.itemCodeNextNumber || 101}`}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center justify-between gap-1">
                    <span>{isHindi ? 'बारकोड (EAN-13)' : 'Barcode (EAN-13)'}</span>
                    <button
                      type="button"
                      aria-disabled={name.trim().length < 2}
                      onClick={() => {
                        if (name.trim().length < 2) {
                          setBarcodeNotice(
                            isHindi
                              ? 'बारकोड बनाने से पहले कृपया आइटम का नाम दर्ज करें'
                              : 'Please enter Item Name before generating a barcode'
                          );
                          return;
                        }
                        setBarcodeNotice(null);
                        setBarcode(generateEan13Barcode(`${editingItem?.id || 'new'}::${code || ''}::${name.trim()}::${Date.now()}`));
                      }}
                      className={`text-[10px] hv-pill-cyan border font-bold px-2 py-0.5 rounded transition ${
                        name.trim().length < 2
                          ? 'opacity-50 cursor-not-allowed'
                          : 'cursor-pointer hover:opacity-90'
                      }`}
                    >
                      {isHindi ? 'ऑटो बारकोड बनाएं' : 'Auto-Generate Barcode'}
                    </button>
                  </label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="890..."
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-cyan-500 font-mono focus:border-cyan-500 focus:outline-none"
                  />
                  {barcodeNotice && (
                    <p className="text-[10px] text-rose-500 font-semibold mt-1">{barcodeNotice}</p>
                  )}
                </div>
              </div>
              {barcode && (
                <div className="bg-white rounded-xl p-2.5 flex items-center justify-between gap-3 border border-slate-300">
                  <BarcodeSvg value={barcode} height={28} />
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono text-slate-700 font-bold">POS READY</span>
                    <button
                      type="button"
                      onClick={() => {
                        setBatchBarcodeTargets(null);
                        setBarcodePrintTarget({
                          itemName: name.trim() || 'Item',
                          itemCode: code.trim() || 'SKU',
                          barcode: barcode.trim(),
                          price: Number(salesPrice) || 0,
                          wholesalePrice: Number(wholesalePrice) || undefined,
                          mrp: Number(mrp) || undefined,
                          unit: unit || 'PCS',
                          brand: brand.trim() || undefined,
                          articleStyleNo: articleStyleNo.trim() || undefined,
                          variantSize: variantSize.trim() || undefined,
                          variantColor: variantColor.trim() || undefined,
                          fabricMaterial: fabricMaterial.trim() || undefined,
                          metalType: metalType || undefined,
                          purity: purity.trim() || undefined,
                          grossWeightGrams: Number(grossWeightGrams) > 0 ? Number(grossWeightGrams) : undefined,
                          netWeightGrams:
                            Number(grossWeightGrams) > 0 || Number(stoneWeightGrams) > 0
                              ? computeNetWeightGrams(grossWeightGrams, stoneWeightGrams)
                              : undefined,
                          huidNumber: huidNumber.trim() ? sanitizeHuidNumber(huidNumber) : undefined,
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white hv-keep-white text-[11px] font-bold cursor-pointer transition shadow-sm"
                    >
                      <Printer className="w-3 h-3 text-cyan-400" />
                      <span>{isHindi ? 'स्टिकर प्रिंट' : 'Print Stickers'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Row 2: Category, Unit, HSN */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'श्रेणी (Category) *' : 'Category *'}
                  </label>
                  <div className="space-y-1.5">
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">{isHindi ? '-- श्रेणी चुनें --' : '-- Select Category --'}</option>
                      {showManufacturingFields ? (
                        <>
                          <option value="Raw Materials">Raw Materials</option>
                          <option value="Finished Goods">Finished Goods</option>
                          <option value="Semi-Finished / WIP">Semi-Finished / WIP</option>
                          <option value="Packaging Material">Packaging Material</option>
                          <option value="General Goods">General Goods</option>
                          <option value="Electronics & IT">Electronics & IT</option>
                          <option value="Hardware & Tools">Hardware & Tools</option>
                          <option value="Office Supplies">Office Supplies</option>
                          <option value="Textiles & Garments">Textiles & Garments</option>
                          <option value="Jewellery & Ornaments">Jewellery & Ornaments</option>
                        </>
                      ) : (
                        <>
                          <option value="General Goods">General Goods</option>
                          <option value="Electronics & IT">Electronics & IT</option>
                          <option value="Hardware & Tools">Hardware & Tools</option>
                          <option value="Raw Materials">Raw Materials</option>
                          <option value="Finished Goods">Finished Goods</option>
                          <option value="Packaging Material">Packaging Material</option>
                          <option value="Office Supplies">Office Supplies</option>
                          <option value="Textiles & Garments">Textiles & Garments</option>
                          <option value="Jewellery & Ornaments">Jewellery & Ornaments</option>
                        </>
                      )}
                      <option value="CUSTOM">+ Add New Custom Category</option>
                    </select>
                    {category === 'CUSTOM' && (
                      <input
                        type="text"
                        value={customCategoryInput}
                        onChange={(e) => setCustomCategoryInput(e.target.value)}
                        placeholder="Type new category..."
                        className="w-full hv-input border border-indigo-500/50 rounded-xl p-2 text-xs"
                      />
                    )}
                    {showManufacturingFields && category === 'Finished Goods' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (editingItem) {
                            const existingBom = bomRecipes.find((r) => r.finishedItemId === editingItem.id);
                            setShowAddEditModal(false);
                            setActiveSubTab('production_bom');
                            handleOpenCreateBomModal(existingBom, editingItem);
                            return;
                          }
                          if (!name.trim()) {
                            setItemFormError(
                              isHindi
                                ? 'BOM सेट करने से पहले कृपया तैयार उत्पाद (Item Name) दर्ज करें।'
                                : 'Please enter Item Name before configuring its BOM.'
                            );
                            return;
                          }
                          const trimmedCode = code.trim();
                          if (trimmedCode) {
                            const duplicateItem = (data.items || []).find(
                              (it) => (it.code || '').trim().toLowerCase() === trimmedCode.toLowerCase()
                            );
                            if (duplicateItem) {
                              setItemFormError(
                                `Item Code "${trimmedCode}" already exists on "${duplicateItem.name}".`
                              );
                              return;
                            }
                          }
                          const finalCode =
                            trimmedCode ||
                            generateNextItemCode(data.items || [], appConfig.itemCodePrefix, appConfig.itemCodeNextNumber);
                          const bomTaxRate = Number.isFinite(Number(taxRate)) ? Number(taxRate) : 18;
                          const newItem: ItemMaster & { taxInclusive?: boolean } = {
                            id: 'itm_' + Date.now(),
                            code: finalCode,
                            barcode: barcode.trim() || generateEan13Barcode(`itm::${finalCode}::${name.trim()}`),
                            name: name.trim(),
                            description: description.trim() || name.trim(),
                            hsnSacCode: hsnSacCode.trim(),
                            unit: unit || 'PCS',
                            category: 'Finished Goods',
                            purchasePrice: Number(purchasePrice) || 0,
                            salesPrice: Number(salesPrice) || 0,
                            sellingPrice: Number(salesPrice) || 0,
                            wholesalePrice: Number(wholesalePrice) > 0 ? Number(wholesalePrice) : undefined,
                            mrp: Number(mrp) || undefined,
                            taxRate: bomTaxRate,
                            gstRate: bomTaxRate,
                            taxInclusive,
                            cessRate: showCessCol ? (Number(cessRate) || 0) : 0,
                            currentStock: Number(currentStock) || 0,
                            openingStock: Number(openingStock) || 0,
                            minStockLevel: Number(minStockLevel) || 0,
                            minStockAlert: Number(minStockLevel) || 0,
                            reorderQuantity: Number(reorderQuantity) || 0,
                            maxStockLevel: Number(maxStockLevel) || 0,
                            location: location.trim() || 'Main Godown',
                            defaultGodownId: defaultGodownId || resolveDefaultGodownId(godowns),
                            godownStocks: { [defaultGodownId || resolveDefaultGodownId(godowns)]: Number(currentStock) || 0 },
                            trackBatchExpiry: false,
                          };
                          onAddItem(newItem);
                          setShowAddEditModal(false);
                          setEditingItem(null);
                          setActiveSubTab('production_bom');
                          handleOpenCreateBomModal(undefined, newItem);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        <Factory className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'बीओएम (BOM) कॉन्फ़िगर करें' : 'Configure BOM Recipe'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center justify-between">
                    <span>{isHindi ? 'माप की इकाई (Unit) *' : 'Unit of Measure *'}</span>
                    <button
                      type="button"
                      onClick={() => setShowAddUnitInput(!showAddUnitInput)}
                      className="text-[10px] text-indigo-500 hover:underline font-bold cursor-pointer"
                    >
                      + {isHindi ? 'नई इकाई' : 'New Unit'}
                    </button>
                  </label>
                  {showAddUnitInput ? (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newUnitName}
                        onChange={(e) => setNewUnitName(e.target.value)}
                        placeholder="LTR, MTR, PKT"
                        className="w-full hv-input border border-indigo-500 rounded-xl p-2 font-mono text-xs uppercase"
                      />
                      <button
                        type="button"
                        onClick={handleAddNewCustomUnit}
                        className="bg-indigo-600 text-white hv-keep-white font-bold px-2 rounded-xl text-xs shrink-0 cursor-pointer"
                      >
                        ✓
                      </button>
                    </div>
                  ) : (
                    <select
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">{isHindi ? '-- इकाई चुनें --' : '-- Select Unit --'}</option>
                      {allAvailableUnits.map(u => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="relative">
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center justify-between gap-1">
                    <span>
                      {taxProfile.gstEnabled
                        ? (isHindi ? 'HSN / SAC कोड' : 'HSN / SAC Code')
                        : (isHindi ? 'SKU / श्रेणी कोड (वैकल्पिक)' : 'HSN / SKU Code (Optional)')}
                    </span>
                    {hsnAutoAppliedNotice && (
                      <span className="text-[10px] font-bold text-emerald-500 truncate">
                        {hsnAutoAppliedNotice}
                      </span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={hsnSacCode}
                    onChange={(e) => {
                      setHsnSacCode(e.target.value);
                      setHsnAutoAppliedNotice(null);
                      setActiveHsnLookupField('hsn');
                    }}
                    onFocus={() => setActiveHsnLookupField('hsn')}
                    onBlur={() => setTimeout(() => setActiveHsnLookupField((prev) => (prev === 'hsn' ? null : prev)), 150)}
                    placeholder="e.g. 8471 or search"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono focus:border-indigo-500 focus:outline-none"
                  />
                  {activeHsnLookupField === 'hsn' && hsnAutocompleteSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-40 hv-surface border border-indigo-500/40 rounded-2xl shadow-2xl overflow-hidden max-h-60 overflow-y-auto min-w-[260px]">
                      <div className="px-3 py-1.5 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] text-[10px] font-bold uppercase tracking-wider text-indigo-500">
                        {isHindi ? 'HSN / SAC और जीएसटी दर' : 'HSN / SAC Directory'}
                      </div>
                      {hsnAutocompleteSuggestions.map((entry) => (
                        <button
                          key={`${entry.code}_${entry.name}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleApplyHsnSuggestion(entry);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-indigo-500/10 border-b border-[var(--border-primary)] last:border-b-0 flex items-center justify-between gap-2 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-xs text-[var(--text-primary)] truncate">
                              {entry.name}
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)] truncate">
                              {entry.category}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono">
                            <span className="hv-pill-indigo border px-1.5 py-0.5 rounded text-[10px] font-bold">
                              {entry.code}
                            </span>
                            <span className="hv-pill-emerald border px-1.5 py-0.5 rounded text-[10px] font-bold">
                              {entry.gstRate}%
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Row 3: Multi-Tier Pricing, MRP & Tax */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3.5 hv-elevated rounded-2xl border border-[var(--border-primary)]">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? `खरीद दर (Purchase ${currencySymbol})` : `Purchase Price (${currencySymbol})`}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={purchasePrice || ''}
                    onChange={(e) => setPurchasePrice(parseFloat(e.target.value) || 0)}
                    placeholder="0.00"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? `रिटेल बिक्री मूल्य (Retail ${currencySymbol})` : `Retail Sale Price (${currencySymbol})`}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={salesPrice || ''}
                    onChange={(e) => setSalesPrice(parseFloat(e.target.value) || 0)}
                    placeholder="0.00"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-emerald-500 font-mono font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? `थोक मूल्य (Wholesale ${currencySymbol})` : `Wholesale Price (${currencySymbol})`}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={wholesalePrice || ''}
                    onChange={(e) => setWholesalePrice(parseFloat(e.target.value) || 0)}
                    placeholder="0.00"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-amber-500 font-mono font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? `MRP (${currencySymbol} Optional)` : `MRP (${currencySymbol} Optional)`}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={mrp || ''}
                    onChange={(e) => setMrp(parseFloat(e.target.value) || 0)}
                    placeholder="0.00"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-cyan-500 font-mono font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className={showCessCol ? 'col-span-2 md:col-span-1' : 'col-span-2 md:col-span-2'}>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'जीएसटी दर (GST Rate %)' : 'GST Rate (%)'}
                  </label>
                  <select
                    value={String(taxRate)}
                    onChange={(e) => {
                      const parsed = parseFloat(e.target.value);
                      setTaxRate(Number.isFinite(parsed) ? parsed : 18);
                    }}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-semibold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="0">0% (Exempt / Nil-Rated)</option>
                    {(showJewelleryFields || taxRate === 0.25) && (
                      <option value="0.25">0.25% GST (Rough Diamonds)</option>
                    )}
                    {(showJewelleryFields || taxRate === 3) && (
                      <option value="3">3% GST (Jewellery)</option>
                    )}
                    <option value="5">5% GST</option>
                    <option value="12">12% GST</option>
                    <option value="18">18% GST</option>
                    <option value="28">28% GST</option>
                    {![0, 0.25, 3, 5, 12, 18, 28].includes(Number(taxRate)) && (
                      <option value={String(taxRate)}>{taxRate}% GST</option>
                    )}
                  </select>
                </div>

                <div className="col-span-2 md:col-span-2">
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'टैक्स गणना मोड (Tax Mode)' : 'Tax Mode'}
                  </label>
                  <select
                    value={taxInclusive ? 'INCLUSIVE' : 'EXCLUSIVE'}
                    onChange={(e) => setTaxInclusive(e.target.value === 'INCLUSIVE')}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-semibold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="EXCLUSIVE">
                      {isHindi ? 'Exclusive of GST (+Tax)' : 'Exclusive of GST (+Tax)'}
                    </option>
                    <option value="INCLUSIVE">
                      {isHindi ? 'Inclusive of GST (MRP)' : 'Inclusive of GST (MRP)'}
                    </option>
                  </select>
                </div>

                {showCessCol && (
                  <div className="col-span-2 md:col-span-1">
                    <label className="block text-amber-500 font-semibold mb-1">
                      {isHindi ? 'सेस दर (%)' : 'Cess Rate (%)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={cessRate || ''}
                      onChange={(e) => setCessRate(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-amber-500 font-mono font-bold focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                )}

                {salesPrice > 0 && taxRate > 0 && (
                  <div className="col-span-2 md:col-span-4 text-[11px] font-mono text-[var(--text-muted)] pt-1 border-t border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {taxInclusive
                        ? isHindi
                          ? `MRP / बिक्री मूल्य GST (${taxRate}%) सहित है`
                          : `Sale Price is inclusive of ${taxRate}% GST`
                        : isHindi
                          ? `बिक्री मूल्य पर +${taxRate}% GST अलग से जुड़ेगा`
                          : `Bill will add +${taxRate}% GST on top of Sale Price`}
                    </span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {taxInclusive
                        ? `Base: ${formatCurrency(Math.round((salesPrice / (1 + taxRate / 100)) * 100) / 100, currency)} + GST = ${formatCurrency(salesPrice, currency)}`
                        : `Final w/ GST: ${formatCurrency(Math.round(salesPrice * (1 + taxRate / 100) * 100) / 100, currency)}`}
                    </span>
                  </div>
                )}
              </div>

              {/* Row 4: Stock Tracking & Reorder Point Setup */}
              <div className="p-3.5 hv-pill-amber border rounded-2xl space-y-3">
                <div className="font-bold flex items-center gap-1.5 text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{isHindi ? 'स्टॉक मात्रा एवं रीऑर्डर पॉइंट (Stock & Reorder Thresholds):' : 'Stock Quantities & Reorder Points:'}</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'वर्तमान स्टॉक मात्रा' : 'Current Stock Qty'}
                    </label>
                    <input
                      type="number"
                      value={currentStock || ''}
                      onChange={(e) => setCurrentStock(parseFloat(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-bold focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-amber-500 font-semibold mb-1">
                      {isHindi ? 'रीऑर्डर पॉइंट (न्यूनतम)' : 'Reorder Point (Min Level)'}
                    </label>
                    <input
                      type="number"
                      value={minStockLevel || ''}
                      onChange={(e) => setMinStockLevel(parseFloat(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full hv-input border border-amber-500/60 rounded-xl p-2.5 text-amber-500 font-mono font-bold focus:border-amber-500 focus:outline-none"
                      title="When stock reaches this level or below, reorder alerts will trigger"
                    />
                  </div>

                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'सुझाई गई रीऑर्डर मात्रा' : 'Reorder Batch Size'}
                    </label>
                    <input
                      type="number"
                      value={reorderQuantity || ''}
                      onChange={(e) => setReorderQuantity(parseFloat(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'डिफ़ॉल्ट गोदाम (Default Godown)' : 'Default Godown / Rack'}
                    </label>
                    <select
                      value={defaultGodownId}
                      onChange={(e) => {
                        setDefaultGodownId(e.target.value);
                        const gObj = godowns.find(g => g.id === e.target.value);
                        setLocation(gObj?.name || '');
                      }}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 focus:border-amber-500 focus:outline-none"
                    >
                      <option value="">{isHindi ? '-- गोदाम चुनें --' : '-- Select Godown --'}</option>
                      {godowns.map(g => (
                        <option key={g.id} value={g.id}>{g.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {showMedicalFields && (
                  <label className="flex items-center gap-2 pt-1 text-[var(--text-primary)] cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={trackBatchExpiry}
                      onChange={(e) => setTrackBatchExpiry(e.target.checked)}
                      className="w-4 h-4 accent-rose-500 rounded"
                    />
                    <span>
                      {isHindi ? 'बैच नंबर और एक्सपायरी डेट ट्रैक करें (FEFO)' : 'Enable Batch No. & Expiry Tracking (FEFO)'}
                    </span>
                  </label>
                )}
              </div>

              {(showMedicalFields || Boolean(editingItem && (editingItem.saltComposition || editingItem.packSize))) && (
                <div className="p-3.5 hv-pill-cyan border rounded-2xl space-y-3">
                  <div className="font-bold flex items-center gap-1.5 text-xs">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>
                      {isHindi
                        ? 'फार्मेसी / मेडिकल विवरण (Salt, Pack Size, Strip-to-Loose & Schedule):'
                        : 'Pharmacy & Medicine Details (Salt, Pack Size, Strip-to-Loose & Schedule):'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'सॉल्ट / जेनेरिक कंपोजिशन (Salt / Composition)' : 'Salt / Generic Composition'}
                      </label>
                      <input
                        type="text"
                        value={saltComposition}
                        onChange={(e) => setSaltComposition(e.target.value)}
                        placeholder="e.g. Paracetamol 650mg"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'ड्रग शेड्यूल टैग (Drug Schedule)' : 'Drug Schedule Tag'}
                      </label>
                      <select
                        value={drugScheduleTag}
                        onChange={(e) => setDrugScheduleTag(e.target.value as any)}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-semibold"
                      >
                        <option value="NORMAL">{isHindi ? 'सामान्य (Normal / OTC)' : 'Normal (OTC)'}</option>
                        <option value="SCHEDULE_H">{isHindi ? 'शेड्यूल H (Schedule H - Rx)' : 'Schedule H (Rx Only)'}</option>
                        <option value="SCHEDULE_H1">{isHindi ? 'शेड्यूल H1 (Schedule H1 - Strict Rx)' : 'Schedule H1 (Strict Rx)'}</option>
                        <option value="NARCOTIC">{isHindi ? 'नारकोटिक (Narcotic / X)' : 'Narcotic / Schedule X'}</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'पैक साइज (Pack Size)' : 'Pack Size'}
                      </label>
                      <input
                        type="text"
                        value={packSize}
                        onChange={(e) => setPackSize(e.target.value)}
                        placeholder="e.g. 1x10 Tabs, 100ml Bottle"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? '1 पैक/स्ट्रिप में कुल टैबलेट/यूनिट (Loose Conversion)' : 'Loose Units per Pack (1 Strip = N Tabs)'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        step="1"
                        value={packUnitsCount || 1}
                        onChange={(e) => setPackUnitsCount(Math.max(1, parseInt(e.target.value || '1', 10)))}
                        placeholder="e.g. 10"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-bold"
                      />
                    </div>
                  </div>
                </div>
              )}

              {(showSerialImeiFields || Boolean(editingItem && (editingItem.trackSerialImei || editingItem.modelVariant || (editingItem.warrantyMonths || 0) > 0))) && (
                <div className="p-3.5 hv-pill-indigo border rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold flex items-center gap-1.5 text-xs">
                      <Smartphone className="w-4 h-4 shrink-0" />
                      <span>
                        {isHindi
                          ? 'मोबाइल / इलेक्ट्रॉनिक्स: ब्रांड, मॉडल, वारंटी व IMEI / सीरियल नंबर'
                          : 'Electronics & Mobile: Brand, Model/Variant, Warranty & IMEI/Serial Tracking'}
                      </span>
                    </div>
                    <label className="flex items-center gap-2 text-[var(--text-primary)] cursor-pointer font-bold">
                      <input
                        type="checkbox"
                        checked={trackSerialImei}
                        onChange={(e) => setTrackSerialImei(e.target.checked)}
                        className="w-4 h-4 accent-violet-600 rounded"
                      />
                      <span>{isHindi ? 'IMEI / सीरियल ट्रैक करें' : 'Enable Serial / IMEI Tracking'}</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'ब्रांड (Brand)' : 'Brand'}
                      </label>
                      <input
                        type="text"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        placeholder="e.g. Samsung, Apple, Dell"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'मॉडल / वैरिएंट (Model / Variant)' : 'Model / Variant'}
                      </label>
                      <input
                        type="text"
                        value={modelVariant}
                        onChange={(e) => setModelVariant(e.target.value)}
                        placeholder="e.g. 8GB/128GB Black"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'वारंटी अवधि (महीनों में)' : 'Warranty Period (Months)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={warrantyMonths || ''}
                        onChange={(e) => setWarrantyMonths(Math.max(0, parseInt(e.target.value || '0', 10)))}
                        placeholder="e.g. 12"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-bold"
                      />
                    </div>
                  </div>

                  {trackSerialImei && (
                    <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[var(--text-primary)]">
                          {isHindi ? 'ओपनिंग स्टॉक IMEI / सीरियल स्कैन या दर्ज करें' : 'Opening Stock IMEI / Serial Entry'}{' '}
                          <span className="font-mono text-violet-500">
                            ({openingSerialEntries.length} / {Number(currentStock) || 0} units)
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowOpBulkBox((v) => !v)}
                          className="text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
                        >
                          {showOpBulkBox
                            ? (isHindi ? 'सिंगल स्कैन मोड' : 'Close Bulk Paste')
                            : (isHindi ? '+ बल्क पेस्ट (कई IMEI)' : '+ Bulk Paste Multiple IMEIs')}
                        </button>
                      </div>

                      {opSerialError && (
                        <div className="hv-pill-rose border px-2.5 py-1.5 rounded-lg text-[11px] font-bold">
                          {opSerialError}
                        </div>
                      )}

                      {showOpBulkBox ? (
                        <div className="space-y-2">
                          <textarea
                            rows={3}
                            value={opBulkText}
                            onChange={(e) => setOpBulkText(e.target.value)}
                            placeholder={'Paste one unit per line: IMEI1 or IMEI1, IMEI2\n356789012345671, 356789012345672\n356789012345681'}
                            className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono text-[11px]"
                          />
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={handleParseOpeningBulk}
                              className="bg-violet-600 hover:bg-violet-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-lg text-[11px] cursor-pointer"
                            >
                              {isHindi ? 'लिस्ट में जोड़ें' : 'Add Parsed IMEIs'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            ref={opImei1InputRef}
                            type="text"
                            value={opImei1}
                            onChange={(e) => setOpImei1(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddOpeningSerial();
                              }
                            }}
                            placeholder={isHindi ? 'IMEI-1 / Serial स्कैन करें...' : 'Scan or type IMEI-1 / Serial *'}
                            className="sm:col-span-5 hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 font-mono text-xs"
                          />
                          <input
                            type="text"
                            value={opImei2}
                            onChange={(e) => setOpImei2(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddOpeningSerial();
                              }
                            }}
                            placeholder={isHindi ? 'IMEI-2 (वैकल्पिक)' : 'IMEI-2 (Optional)'}
                            className="sm:col-span-5 hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 font-mono text-xs"
                          />
                          <button
                            type="button"
                            onClick={handleAddOpeningSerial}
                            className="sm:col-span-2 bg-violet-600 hover:bg-violet-500 text-white hv-keep-white font-bold rounded-lg px-2.5 py-2 text-xs cursor-pointer"
                          >
                            + Add
                          </button>
                        </div>
                      )}

                      {openingSerialEntries.length > 0 && (
                        <div className="max-h-32 overflow-y-auto flex flex-wrap gap-1.5 pt-1">
                          {openingSerialEntries.map((entry, idx) => (
                            <span
                              key={entry.id || idx}
                              className="inline-flex items-center gap-1.5 hv-pill-slate border px-2 py-1 rounded-lg font-mono text-[11px]"
                            >
                              <span className="font-bold text-[var(--text-primary)]">{entry.imei1}</span>
                              {entry.imei2 && <span className="text-cyan-500">/ {entry.imei2}</span>}
                              <button
                                type="button"
                                onClick={() =>
                                  setOpeningSerialEntries((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="text-rose-500 hover:text-rose-400 font-bold cursor-pointer ml-0.5"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(showVariantFields || Boolean(editingItem && (editingItem.articleStyleNo || editingItem.variantSize || editingItem.variantColor || editingItem.fabricMaterial))) && (
                <div className="p-3.5 hv-pill-amber border rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold flex items-center gap-1.5 text-xs text-[var(--text-primary)]">
                      <Shirt className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>
                        {isHindi
                          ? 'गारमेंट्स, बुटीक एवं फुटवियर वेरिएंट (Article, Size, Color & Fabric)'
                          : 'Garments, Boutique & Footwear Variant Details'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const cleanName = (name || '').trim();
                        if (cleanName.length < 2) {
                          setBarcodeNotice(
                            isHindi
                              ? 'वेरिएंट बारकोड बनाने से पहले कृपया आइटम नाम दर्ज करें'
                              : 'Please enter Item Name before generating a variant barcode'
                          );
                          return;
                        }
                        setBarcodeNotice(null);
                        const existingSet = new Set<string>(
                          (data.items || [])
                            .filter((it) => !editingItem || it.id !== editingItem.id)
                            .map((it) => (it.barcode || '').trim())
                            .filter(Boolean)
                        );
                        setCode(
                          buildVariantSkuCode({
                            name: cleanName,
                            articleStyleNo,
                            color: variantColor,
                            size: variantSize,
                          })
                        );
                        setBarcode(
                          generateVariantBarcode({
                            name: cleanName,
                            articleStyleNo,
                            color: variantColor,
                            size: variantSize,
                            existingBarcodes: existingSet,
                          })
                        );
                      }}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white hv-keep-white flex items-center gap-1 cursor-pointer transition"
                    >
                      <Barcode className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'वेरिएंट SKU व बारकोड बनाएं' : 'Generate Variant Barcode'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    {!(showSerialImeiFields || Boolean(editingItem && (editingItem.trackSerialImei || editingItem.modelVariant || (editingItem.warrantyMonths || 0) > 0))) && (
                      <div>
                        <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                          {isHindi ? 'ब्रांड (Brand)' : 'Brand'}
                        </label>
                        <input
                          type="text"
                          value={brand}
                          onChange={(e) => setBrand(e.target.value)}
                          placeholder="e.g. Raymond, Nike"
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'आर्टिकल / स्टाइल नं.' : 'Article / Style No.'}
                      </label>
                      <input
                        type="text"
                        value={articleStyleNo}
                        onChange={(e) => setArticleStyleNo(e.target.value)}
                        placeholder="e.g. ART-502"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'रंग (Color)' : 'Color'}
                      </label>
                      <input
                        type="text"
                        value={variantColor}
                        onChange={(e) => setVariantColor(e.target.value)}
                        placeholder="e.g. Red, Navy Blue"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'फैब्रिक / मटेरियल' : 'Fabric / Material'}
                      </label>
                      <input
                        type="text"
                        value={fabricMaterial}
                        onChange={(e) => setFabricMaterial(e.target.value)}
                        placeholder="e.g. 100% Cotton, Leather"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-[var(--text-secondary)] font-semibold shrink-0">
                        {isHindi ? 'साइज (Size):' : 'Size:'}
                      </label>
                      <input
                        type="text"
                        value={variantSize}
                        onChange={(e) => setVariantSize(e.target.value)}
                        placeholder="e.g. L, XL, 8, Free Size"
                        className="w-40 hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 font-mono font-bold"
                      />
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {isHindi ? 'अथवा नीचे से तुरंत चुनें:' : 'Quick-select apparel or shoe size:'}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {APPAREL_SIZE_CHIPS.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setVariantSize(sz)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                            variantSize.trim().toUpperCase() === sz.toUpperCase()
                              ? 'bg-indigo-600 border-indigo-500 text-white hv-keep-white'
                              : 'hv-surface border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-indigo-400'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                      <span className="mx-1 text-[var(--text-muted)] self-center">|</span>
                      {FOOTWEAR_SIZE_CHIPS.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setVariantSize(sz)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border cursor-pointer transition ${
                            variantSize.trim() === sz
                              ? 'bg-amber-600 border-amber-500 text-white hv-keep-white'
                              : 'hv-surface border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-amber-400'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {(showHospitalityFields || Boolean(foodType || defaultPortion || portionHalf || portionFull || portionRegular || portionLarge)) && (
                <div className="p-3.5 hv-pill-emerald border rounded-2xl space-y-3">
                  <div className="font-bold text-xs text-[var(--text-primary)]">
                    {isHindi
                      ? 'रेस्टोरेंट व होटल मेनू: Veg / Non-Veg व पोर्शन दरें'
                      : 'Restaurant & Hotel Menu: Dietary Type & Portion Rates'}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'फूड टाइप (Veg / Non-Veg)' : 'Food Type (Dietary Indicator)'}
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { id: 'VEG', label: isHindi ? 'शाकाहारी (Veg)' : 'Veg', activeCls: 'bg-emerald-600 border-emerald-500 text-white' },
                            { id: 'NON_VEG', label: isHindi ? 'मांसाहारी (Non-Veg)' : 'Non-Veg', activeCls: 'bg-rose-600 border-rose-500 text-white' },
                            { id: 'EGG', label: isHindi ? 'एग (Egg)' : 'Egg', activeCls: 'bg-amber-600 border-amber-500 text-white' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setFoodType(foodType === opt.id ? '' : opt.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition flex items-center gap-1.5 ${
                              foodType === opt.id
                                ? `${opt.activeCls} hv-keep-white`
                                : 'hv-surface border-[var(--border-subtle)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${
                                opt.id === 'NON_VEG' ? 'bg-rose-400' : opt.id === 'EGG' ? 'bg-amber-400' : 'bg-emerald-400'
                              }`}
                            />
                            <span>{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'डिफ़ॉल्ट पोर्शन (Default Portion)' : 'Default Portion Size'}
                      </label>
                      <select
                        value={defaultPortion}
                        onChange={(e) => setDefaultPortion((e.target.value as MenuPortionOption) || '')}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-semibold"
                      >
                        <option value="">{isHindi ? '-- कोई नहीं (Standard) --' : '-- Standard --'}</option>
                        <option value="Half">Half</option>
                        <option value="Full">Full</option>
                        <option value="Regular">Regular</option>
                        <option value="Large">Large</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        Half Rate ({currencySymbol})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={portionHalf}
                        onChange={(e) => setPortionHalf(e.target.value)}
                        placeholder="Optional"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        Full Rate ({currencySymbol})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={portionFull}
                        onChange={(e) => setPortionFull(e.target.value)}
                        placeholder="Optional"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        Regular Rate ({currencySymbol})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={portionRegular}
                        onChange={(e) => setPortionRegular(e.target.value)}
                        placeholder="Optional"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        Large Rate ({currencySymbol})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={portionLarge}
                        onChange={(e) => setPortionLarge(e.target.value)}
                        placeholder="Optional"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              {(showJewelleryFields || Boolean(editingItem && (editingItem.metalType || editingItem.purity || editingItem.huidNumber || (editingItem.grossWeightGrams || 0) > 0 || (editingItem.stoneWeightGrams || 0) > 0 || (editingItem.defaultMakingCharge || 0) > 0))) && (
                <div className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-amber-500 font-bold text-xs">
                      <Gem className="w-4 h-4" />
                      <span>
                        {isHindi
                          ? 'ज्वेलरी वजन, शुद्धता, HUID एवं मेकिंग विवरण'
                          : 'Jewellery Weight, Purity, HUID & Making Specifications'}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                      Net Wt: {computeNetWeightGrams(grossWeightGrams, stoneWeightGrams).toFixed(3)} g
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'धातु प्रकार (Metal Type)' : 'Metal Type'}
                      </label>
                      <select
                        value={metalType}
                        onChange={(e) => {
                          const nextMetal = e.target.value as JewelleryMetalType | '';
                          setMetalType(nextMetal);
                          if (!purity) {
                            if (nextMetal === 'Silver') setPurity('999 Silver');
                            else if (nextMetal === 'Platinum') setPurity('950 Platinum');
                            else if (nextMetal === 'Gold') setPurity('22K (916)');
                          }
                        }}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 focus:border-amber-500 focus:outline-none"
                      >
                        <option value="">{isHindi ? '-- चुनें --' : '-- Select --'}</option>
                        {JEWELLERY_METAL_TYPES.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'शुद्धता (Purity)' : 'Purity / Karat'}
                      </label>
                      <input
                        type="text"
                        list="inv-jewellery-purity-list"
                        value={purity}
                        onChange={(e) => setPurity(e.target.value)}
                        placeholder="22K (916)"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-semibold focus:border-amber-500 focus:outline-none"
                      />
                      <datalist id="inv-jewellery-purity-list">
                        {JEWELLERY_PURITY_PRESETS.map((p) => (
                          <option key={p} value={p} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'HUID / हॉलमार्क नंबर (6-अक्षर)' : 'HUID / Hallmark No. (6-Char)'}
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        value={huidNumber}
                        onChange={(e) => setHuidNumber(sanitizeHuidNumber(e.target.value))}
                        placeholder="e.g. A1B2C3"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono uppercase tracking-wider focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'कुल वजन (Gross Wt g)' : 'Gross Weight (g)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.001"
                        value={grossWeightGrams || ''}
                        onChange={(e) => setGrossWeightGrams(Math.max(0, parseFloat(e.target.value) || 0))}
                        placeholder="0.000"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono tabular-nums focus:border-amber-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'स्टोन / लेस वजन (g)' : 'Stone / Less Wt (g)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.001"
                        value={stoneWeightGrams || ''}
                        onChange={(e) => setStoneWeightGrams(Math.max(0, parseFloat(e.target.value) || 0))}
                        placeholder="0.000"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono tabular-nums focus:border-amber-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'नेट वजन (ऑटो g)' : 'Net Weight (Auto g)'}
                      </label>
                      <div className="w-full hv-elevated border border-amber-500/30 rounded-xl p-2 font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400">
                        {computeNetWeightGrams(grossWeightGrams, stoneWeightGrams).toFixed(3)} g
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'डिफॉल्ट मेकिंग चार्ज' : 'Default Making Charge'}
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={defaultMakingCharge || ''}
                          onChange={(e) => setDefaultMakingCharge(Math.max(0, parseFloat(e.target.value) || 0))}
                          placeholder="0"
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono tabular-nums focus:border-amber-500 focus:outline-none"
                        />
                        <select
                          value={defaultMakingChargeType}
                          onChange={(e) => setDefaultMakingChargeType(e.target.value as MakingChargeType)}
                          className="hv-input border border-[var(--border-subtle)] rounded-xl px-2 text-xs font-bold focus:border-amber-500 focus:outline-none"
                        >
                          <option value="PER_GRAM">{currencySymbol}/g</option>
                          <option value="PERCENT">%</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Row 5: Description */}
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'विवरण या तकनीकी विवरण (Optional)' : 'Description / Notes'}
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional item details or notes"
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="pt-3 border-t border-[var(--border-primary)] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddEditModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold text-xs transition cursor-pointer"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-6 py-2.5 rounded-xl text-xs transition shadow-lg shadow-indigo-600/30 cursor-pointer"
                >
                  {editingItem ? (isHindi ? 'आइटम अपडेट करें' : 'Update Item') : (isHindi ? 'आइटम सहेजें' : 'Save Item')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Quick Stock Adjustment Modal */}
      {quickAdjustItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4 text-xs my-auto animate-fadeIn">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-500" />
                <h3 className="font-bold text-[var(--text-primary)] text-sm">
                  {isHindi ? 'त्वरित स्टॉक एडजस्टमेंट / ऑडिट' : 'Physical Stock Audit & Adjustment'}
                </h3>
              </div>
              <button 
                type="button"
                onClick={() => setQuickAdjustItem(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3 hv-elevated rounded-2xl border border-[var(--border-primary)] space-y-1">
              <div className="font-bold text-[var(--text-primary)] text-sm">{quickAdjustItem.name}</div>
              <div className="text-[11px] text-[var(--text-muted)] font-mono">
                Code: {quickAdjustItem.code || '-'} • Unit: {quickAdjustItem.unit || 'PCS'}
              </div>
              <div className="text-xs pt-1 flex items-center justify-between">
                <span className="text-[var(--text-muted)]">{isHindi ? 'वर्तमान सिस्टम स्टॉक:' : 'Current System Stock:'}</span>
                <span className={`font-mono font-bold text-sm ${(quickAdjustItem.currentStock || 0) < 0 ? 'text-rose-500' : 'text-[var(--text-primary)]'}`}>
                  {quickAdjustItem.currentStock || 0} {quickAdjustItem.unit || 'PCS'}
                </span>
              </div>
              {(quickAdjustItem.currentStock || 0) < 0 && (
                <div className="pt-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-rose-500 font-semibold">
                    {isHindi ? 'नेगेटिव स्टॉक अलर्ट!' : 'Negative stock detected!'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustNewQty(0);
                      setAdjustReason('Negative Stock Clearance');
                      if (!adjustNotes.trim()) {
                        setAdjustNotes(isHindi ? 'नेगेटिव स्टॉक को शून्य (0) पर समायोजित किया' : 'Cleared negative stock to 0');
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg hv-pill-rose border hover:opacity-90 text-[11px] font-bold cursor-pointer"
                  >
                    {isHindi ? '0 (Nil) सेट करें' : 'Set 0 to Clear'}
                  </button>
                </div>
              )}
            </div>

            <form onSubmit={handlePerformStockAdjustment} className="space-y-3">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'लक्ष्य गोदाम (Godown)' : 'Target Godown'}
                </label>
                <select
                  value={adjustGodownId}
                  onChange={(e) => setAdjustGodownId(e.target.value)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 focus:border-amber-500 focus:outline-none cursor-pointer"
                >
                  {godowns.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'भौतिक गणना अनुसार नया स्टॉक (Physical Counted Stock) *' : 'New Actual Physical Stock Count *'}
                </label>
                <input
                  type="number"
                  step="any"
                  value={adjustNewQty}
                  onChange={(e) => setAdjustNewQty(parseFloat(e.target.value) || 0)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-3 text-center font-mono text-lg font-bold focus:border-amber-500 focus:outline-none"
                  required
                />
                <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between mt-1 px-1">
                  <span>{isHindi ? 'अंतर (Variance):' : 'Variance:'}</span>
                  <span className={`font-mono font-bold ${
                    adjustNewQty - (quickAdjustItem.currentStock || 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}>
                    {adjustNewQty - (quickAdjustItem.currentStock || 0) >= 0 ? '+' : ''}
                    {Math.round((adjustNewQty - (quickAdjustItem.currentStock || 0)) * 1000) / 1000} {quickAdjustItem.unit || 'PCS'}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'समायोजन का कारण (Reason) *' : 'Adjustment Reason *'}
                </label>
                <select
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 focus:border-amber-500 focus:outline-none cursor-pointer"
                >
                  <option value="Negative Stock Clearance">Negative Stock Clearance (नेगेटिव स्टॉक समायोजन)</option>
                  <option value="Physical Count Discrepancy">Physical Count Discrepancy (भौतिक ऑडिट अंतर)</option>
                  <option value="Damage / Breakage">Damage / Breakage (टूटा-फूटा / नुकसान)</option>
                  <option value="Expired / Wastage">Expired / Wastage (खराब / समाप्ति)</option>
                  <option value="Theft or Lost">Theft or Lost (गायब / चोरी)</option>
                  <option value="Sample Given / Promo">Sample Given / Promotion (सैंपल वितरण)</option>
                  <option value="Opening Stock Correction">Opening Stock Correction (आरंभिक स्टॉक सुधार)</option>
                  <option value="Restock Inflow">Restock Inflow (नया स्टॉक प्राप्त हुआ)</option>
                </select>
              </div>

              <div>
                <label className="block text-amber-500 font-semibold mb-1">
                  {isHindi ? 'कमेंट / टिप्पणी (किस स्टॉक व क्यों एडजस्ट हो रहा है) *' : 'Comments / Audit Note (Which stock & why) *'}
                </label>
                <input
                  type="text"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder={isHindi ? 'जैसे: भौतिक सत्यापन के आधार पर स्टॉक सुधारा गया' : 'e.g. Month-end physical verification adjustment'}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 focus:border-amber-500 focus:outline-none"
                  required
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setQuickAdjustItem(null)}
                  className="px-4 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold cursor-pointer transition"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold px-5 py-2 rounded-xl transition shadow cursor-pointer"
                >
                  {isHindi ? 'स्टॉक अपडेट करें' : 'Apply Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Delete Confirmation Modal */}
      {deleteConfirmItem && (() => {
        const usage = checkItemUsage(deleteConfirmItem);
        const hasTransactions = usage.inSales > 0 || usage.inPurchases > 0;

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4 text-xs my-auto animate-fadeIn">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl hv-pill-rose border flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-[var(--text-primary)] text-sm">
                    {isHindi ? 'आइटम हटाने की पुष्टि करें' : 'Confirm Item Deletion'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">
                    {deleteConfirmItem.name} ({deleteConfirmItem.code || 'NO-CODE'})
                  </p>
                </div>
              </div>

              {hasTransactions ? (
                <div className="p-3 hv-pill-amber border rounded-2xl space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{isHindi ? 'चेतावनी: यह आइटम लेनदेनों में उपयोग हुआ है!' : 'Notice: Item has linked transactions!'}</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {isHindi 
                      ? `यह आइटम ${usage.inSales} बिक्री इनवॉइस और ${usage.inPurchases} खरीद बिल में दर्ज है। इसे हटाने से पिछले इनवॉइस के नाम तो सुरक्षित रहेंगे, पर मास्टर लिस्ट से यह स्थायी रूप से हट जाएगा।`
                      : `This item is referenced in ${usage.inSales} sales invoices and ${usage.inPurchases} purchase bills. Deleting it will permanently remove it from master catalog.`}
                  </p>
                </div>
              ) : (
                <p className="text-[var(--text-secondary)]">
                  {isHindi 
                    ? `क्या आप वाकई "${deleteConfirmItem.name}" को हटाना चाहते हैं? यह क्रिया पूर्ववत नहीं की जा सकती।`
                    : `Are you sure you want to permanently delete "${deleteConfirmItem.name}"? This action cannot be undone.`}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmItem(null)}
                  className="px-4 py-2.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold cursor-pointer transition"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteItem(deleteConfirmItem.id);
                    setDeleteConfirmItem(null);
                  }}
                  className="bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold px-5 py-2.5 rounded-xl transition shadow cursor-pointer"
                >
                  {isHindi ? 'हाँ, हटाएं' : 'Yes, Delete'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL 4: Quick Item Stock Ledger Modal */}
      {showItemLedgerModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fadeIn">
            <div className="hv-elevated px-6 py-4 border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl hv-pill-indigo border flex items-center justify-center">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">{showItemLedgerModal.name}</h3>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">
                    Stock Ledger Register • In-Stock: {showItemLedgerModal.currentStock || 0} {showItemLedgerModal.unit || 'PCS'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {perms.canExportData && (
                  <button
                    onClick={() => printStockLedger(showItemLedgerModal, data, isHindi)}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 cursor-pointer transition"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'प्रिंट' : 'Print'}</span>
                  </button>
                )}
                <button
                  onClick={() => setShowItemLedgerModal(null)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 rounded-lg cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto text-xs">
              <div className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-2">Type</th>
                      <th className="py-2.5 px-3">Ref #</th>
                      <th className="py-2.5 px-3">Party / Reason</th>
                      <th className="py-2.5 px-2 text-right">Inflow (+)</th>
                      <th className="py-2.5 px-2 text-right">Outflow (-)</th>
                      <th className="py-2.5 px-3 text-right">Rate</th>
                      <th className="py-2.5 px-3 text-right">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-primary)] font-mono text-[11px]">
                    {getItemStockMovements(showItemLedgerModal, data).map(m => {
                      const matchedInvoice = m.type === 'SALE'
                        ? (data.invoices || []).find(inv => inv.invoiceNumber === m.refNumber)
                        : undefined;
                      const matchedBill = m.type === 'PURCHASE'
                        ? (data.purchases || []).find(b => b.billNumber === m.refNumber || b.supplierInvoiceNo === m.refNumber)
                        : undefined;
                      const matchedNote = (m.type === 'SALES_RETURN' || m.type === 'PURCHASE_RETURN')
                        ? (data.debitCreditNotes || []).find(n => n.noteNumber === m.refNumber)
                        : undefined;
                      const canOpenRef = Boolean(
                        (matchedInvoice && onOpenInvoice) ||
                        matchedBill ||
                        (matchedNote && onOpenDebitCreditNote)
                      );
                      const cleanPartyName = (m.partyName || '')
                        .replace(/^Return (from|to)\s+/i, '')
                        .trim();
                      const matchedParty = cleanPartyName && onOpenPartyLedger && m.type !== 'OPENING' && m.type !== 'ADJUSTMENT'
                        ? (data.parties || []).find(p => p.name.toLowerCase() === cleanPartyName.toLowerCase())
                        : undefined;

                      return (
                        <tr key={m.id} className="hover:bg-[var(--hover-surface)] transition">
                          <td className="py-2 px-3 text-[var(--text-muted)]">{m.date}</td>
                          <td className="py-2 px-2">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                              m.type === 'PURCHASE' ? 'hv-pill-emerald' :
                              m.type === 'SALE' ? 'hv-pill-indigo' :
                              'hv-pill-slate'
                            }`}>
                              {m.type}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-bold">
                            {canOpenRef ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (matchedInvoice && onOpenInvoice) {
                                    onOpenInvoice(matchedInvoice);
                                  } else if (matchedBill) {
                                    if (onOpenPurchaseBill) onOpenPurchaseBill(matchedBill);
                                    else setViewingPurchaseBill(matchedBill);
                                  } else if (matchedNote && onOpenDebitCreditNote) {
                                    onOpenDebitCreditNote(matchedNote);
                                  }
                                }}
                                className="text-indigo-700 dark:text-indigo-300 cursor-pointer hover:underline hover:text-indigo-600 text-left"
                                title={isHindi ? 'दस्तावेज़ विवरण खोलें' : 'Click to open document details'}
                              >
                                {m.refNumber}
                              </button>
                            ) : (
                              <span className="text-[var(--text-primary)]">{m.refNumber}</span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-sans">
                            {matchedParty && onOpenPartyLedger ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowItemLedgerModal(null);
                                  onOpenPartyLedger(matchedParty.id);
                                }}
                                className="text-slate-800 dark:text-slate-200 cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 text-left font-medium"
                                title={isHindi ? 'पार्टी लेजर खोलें' : 'Click to open Party Ledger'}
                              >
                                {m.partyName}
                              </button>
                            ) : (
                              <span className="text-[var(--text-secondary)]">{m.partyName}</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right text-emerald-700 dark:text-emerald-400 font-bold">{m.inflow > 0 ? `+${m.inflow}` : '-'}</td>
                          <td className="py-2 px-2 text-right text-rose-700 dark:text-rose-400 font-bold">{m.outflow > 0 ? `-${m.outflow}` : '-'}</td>
                          <td className="py-2 px-3 text-right text-[var(--text-muted)]">{m.rate > 0 ? formatCurrency(m.rate, currency) : '-'}</td>
                          <td className="py-2 px-3 text-right text-indigo-700 dark:text-indigo-300 font-bold">{m.runningBalance}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Deep Drilldown: Purchase Bill Modal opened directly from Stock Ledger */}
      {viewingPurchaseBill && (
        <PurchasePrintModal
          purchase={viewingPurchaseBill}
          data={data}
          isHindi={isHindi}
          onClose={() => setViewingPurchaseBill(null)}
        />
      )}

      {/* MODAL 5: Barcode Label Printer Modal */}
      {barcodePrintTarget && (
        <BarcodePrintModal
          target={barcodePrintTarget}
          batchTargets={batchBarcodeTargets || undefined}
          companyName={getSafeCompanyDisplayName(data.company)}
          currencySymbol={currencySymbol}
          isHindi={isHindi}
          onClose={() => {
            setBarcodePrintTarget(null);
            setBatchBarcodeTargets(null);
          }}
        />
      )}

      {/* MODAL 6: Add / Edit Batch Modal */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4 text-xs my-auto animate-fadeIn">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-rose-500" />
                <h3 className="font-bold text-[var(--text-primary)] text-sm">
                  {editingBatch ? (isHindi ? 'बैच संपादित करें' : 'Edit Item Batch') : (isHindi ? 'नया बैच जोड़ें' : 'Register New Item Batch')}
                </h3>
              </div>
              <button type="button" onClick={() => setShowBatchModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer">
                ✕
              </button>
            </div>
            {batchFormError && (
              <div className="hv-pill-rose border px-3 py-2 rounded-xl font-semibold">
                {batchFormError}
              </div>
            )}
            <form onSubmit={handleSubmitBatch} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'आइटम *' : 'Item *'}</label>
                  <select
                    value={bItemId}
                    onChange={(e) => {
                      const itm = data.items.find(i => i.id === e.target.value);
                      setBItemId(e.target.value);
                      if (itm) {
                        setBMrp(itm.mrp || itm.salesPrice || 0);
                        setBPurchaseRate(itm.purchasePrice || 0);
                        setBSalesRate(itm.salesPrice || 0);
                      }
                    }}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                  >
                    <option value="">{isHindi ? '-- आइटम चुनें --' : '-- Select Item --'}</option>
                    {data.items.map(i => (
                      <option key={i.id} value={i.id}>{i.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'गोदाम *' : 'Godown *'}</label>
                  <select
                    value={bGodownId}
                    onChange={(e) => setBGodownId(e.target.value)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                  >
                    <option value="">{isHindi ? '-- गोदाम चुनें --' : '-- Select Godown --'}</option>
                    {godowns.map(g => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'बैच नंबर *' : 'Batch No. *'}</label>
                  <input
                    type="text"
                    value={bBatchNumber}
                    onChange={(e) => setBBatchNumber(e.target.value)}
                    placeholder="e.g. B-2601-01"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'उपलब्ध मात्रा *' : 'Available Qty *'}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={bQty || ''}
                    onChange={(e) => setBQty(parseFloat(e.target.value) || 0)}
                    placeholder="0"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'निर्माण तिथि (Mfg)' : 'Mfg Date'}</label>
                  <input
                    type="date"
                    value={bMfgDate}
                    onChange={(e) => setBMfgDate(e.target.value)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'एक्सपायरी दिनांक (Exp)' : 'Expiry Date'}</label>
                  <input
                    type="date"
                    value={bExpiryDate}
                    onChange={(e) => setBExpiryDate(e.target.value)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-rose-500 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">MRP ({currencySymbol})</label>
                  <input
                    type="number"
                    step="0.01"
                    value={bMrp || ''}
                    onChange={(e) => setBMrp(parseFloat(e.target.value) || 0)}
                    placeholder="0.00"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-cyan-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'बिक्री दर' : 'Sale Rate'}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={bSalesRate || ''}
                    onChange={(e) => setBSalesRate(parseFloat(e.target.value) || 0)}
                    placeholder="0.00"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-emerald-500 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'बैच बारकोड' : 'Batch Barcode'}</label>
                <input
                  type="text"
                  value={bBarcode}
                  onChange={(e) => setBBarcode(e.target.value)}
                  placeholder="Optional (auto-generated if empty)"
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-cyan-500 font-mono"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowBatchModal(false)} className="px-4 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold cursor-pointer transition">
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button type="submit" className="bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold px-5 py-2 rounded-xl cursor-pointer transition">
                  {isHindi ? 'बैच सेव करें' : 'Save Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 7: Add / Edit Godown Modal */}
      {showGodownModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4 text-xs my-auto animate-fadeIn">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
              <div className="flex items-center gap-2">
                <Warehouse className="w-4 h-4 text-cyan-500" />
                <h3 className="font-bold text-[var(--text-primary)] text-sm">
                  {editingGodown ? (isHindi ? 'गोदाम अपडेट करें' : 'Edit Godown') : (isHindi ? 'नया गोदाम / काउंटर जोड़ें' : 'Add Godown / Counter')}
                </h3>
              </div>
              <button type="button" onClick={() => setShowGodownModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer">✕</button>
            </div>
            {godownFormError && (
              <div className="hv-pill-rose border px-3 py-2 rounded-xl font-semibold">
                {godownFormError}
              </div>
            )}
            <form onSubmit={handleSubmitGodown} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'गोदाम का नाम *' : 'Godown Name *'}</label>
                  <input
                    type="text"
                    value={gName}
                    onChange={(e) => setGName(e.target.value)}
                    placeholder="e.g. City Showroom Counter 1"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'कोड' : 'Code'}</label>
                  <input
                    type="text"
                    value={gCode}
                    onChange={(e) => setGCode(e.target.value)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'प्रकार' : 'Location Type'}</label>
                <select
                  value={gType}
                  onChange={(e) => setGType(e.target.value as GodownType)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                >
                  <option value="MAIN_WAREHOUSE">Main Warehouse (मुख्य गोदाम)</option>
                  <option value="BRANCH_STORE">Branch / Showroom (शाखा / शोरूम)</option>
                  <option value="POS_COUNTER">Retail POS Counter (रिटेल काउंटर)</option>
                  <option value="COLD_STORAGE">Cold Storage (कोल्ड स्टोरेज)</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'पता' : 'Address / Location Note'}</label>
                <input
                  type="text"
                  value={gAddress}
                  onChange={(e) => setGAddress(e.target.value)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                />
              </div>
              <div className="flex flex-col gap-2 pt-1">
                <label className="flex items-center gap-2 text-[var(--text-primary)] cursor-pointer">
                  <input type="checkbox" checked={gIsPosCounter} onChange={(e) => setGIsPosCounter(e.target.checked)} className="accent-cyan-500" />
                  <span>{isHindi ? 'POS काउंटर के लिए उपलब्ध रखें' : 'Enable for Barcode POS Counter billing'}</span>
                </label>
                <label className="flex items-center gap-2 text-[var(--text-primary)] cursor-pointer">
                  <input type="checkbox" checked={gIsDefault} onChange={(e) => setGIsDefault(e.target.checked)} className="accent-indigo-500" />
                  <span>{isHindi ? 'डिफ़ॉल्ट गोदाम सेट करें' : 'Set as Company Default Godown'}</span>
                </label>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowGodownModal(false)} className="px-4 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold cursor-pointer transition">
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button type="submit" className="bg-cyan-600 hover:bg-cyan-500 text-white hv-keep-white font-bold px-5 py-2 rounded-xl cursor-pointer transition">
                  {isHindi ? 'सेव करें' : 'Save Godown'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 8: Inter-Godown Stock Transfer Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fadeIn text-xs">
            <div className="px-5 py-4 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-cyan-500" />
                <h3 className="font-bold text-[var(--text-primary)] text-sm">
                  {isHindi ? 'इंटर-गोदाम स्टॉक ट्रांसफर वाउचर' : 'Inter-Godown Stock Transfer Voucher'}
                </h3>
              </div>
              <button type="button" onClick={() => setShowTransferModal(false)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleSubmitStockTransfer} className="p-5 overflow-y-auto space-y-4">
              {transferError && (
                <div className="hv-pill-rose border px-3 py-2 rounded-xl font-semibold">
                  {transferError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'ट्रांसफर #' : 'Transfer #'}</label>
                  <input type="text" value={trRefNo} onChange={(e) => setTrRefNo(e.target.value)} placeholder="Auto (e.g. ST-101)" className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 text-cyan-500 font-mono font-bold" />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'दिनांक' : 'Date'}</label>
                  <input type="date" value={trDate} onChange={(e) => setTrDate(e.target.value)} className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2" />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'कहाँ से (Source)' : 'From Godown'}</label>
                  <select value={trFromGodownId} onChange={(e) => setTrFromGodownId(e.target.value)} className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 text-rose-500 font-semibold">
                    <option value="">{isHindi ? '-- स्रोत गोदाम चुनें --' : '-- Select Source Godown --'}</option>
                    {godowns.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">{isHindi ? 'कहाँ को (Dest)' : 'To Godown'}</label>
                  <select value={trToGodownId} onChange={(e) => setTrToGodownId(e.target.value)} className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 text-emerald-500 font-semibold">
                    <option value="">{isHindi ? '-- गंतव्य गोदाम चुनें --' : '-- Select Dest Godown --'}</option>
                    {godowns.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--text-secondary)]">{isHindi ? 'स्थानांतरित आइटम:' : 'Items to Transfer:'}</span>
                  <button
                    type="button"
                    onClick={() => setTrLines(prev => [...prev, { id: `trl_${Date.now()}`, itemId: '', batchId: '', quantity: 0 }])}
                    className="text-cyan-500 font-bold hover:underline cursor-pointer"
                  >
                    + {isHindi ? 'पंक्ति जोड़ें' : 'Add Line'}
                  </button>
                </div>
                {trLines.map((line, i) => {
                  const itm = data.items.find(x => x.id === line.itemId);
                  const srcAvail = itm ? getItemStockInGodown(itm, trFromGodownId, godowns) : 0;
                  const srcBatches = line.itemId ? getSortedItemBatchesFefo(batches, line.itemId, trFromGodownId, { includeExpired: true }) : [];
                  return (
                    <div key={line.id} className="grid grid-cols-12 gap-2 items-center hv-elevated p-2 rounded-xl border border-[var(--border-primary)]">
                      <select
                        value={line.itemId}
                        onChange={(e) => setTrLines(prev => prev.map((x, idx) => idx === i ? { ...x, itemId: e.target.value, batchId: '' } : x))}
                        className="col-span-5 hv-input border border-[var(--border-subtle)] rounded-lg p-1.5"
                      >
                        <option value="">{isHindi ? '-- आइटम चुनें --' : '-- Select Item --'}</option>
                        {data.items.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                      </select>
                      <select
                        value={line.batchId}
                        onChange={(e) => setTrLines(prev => prev.map((x, idx) => idx === i ? { ...x, batchId: e.target.value } : x))}
                        className="col-span-4 hv-input border border-[var(--border-subtle)] rounded-lg p-1.5 text-indigo-500 font-semibold"
                      >
                        <option value="">{isHindi ? `कोई बैच नहीं (उपलब्ध: ${srcAvail})` : `No Batch (Avail: ${srcAvail})`}</option>
                        {srcBatches.map(b => (
                          <option key={b.id} value={b.id}>{b.batchNumber} (Qty: {b.availableQty})</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={line.quantity || ''}
                        onChange={(e) => setTrLines(prev => prev.map((x, idx) => idx === i ? { ...x, quantity: parseFloat(e.target.value) || 0 } : x))}
                        placeholder="0"
                        className="col-span-2 hv-input border border-[var(--border-subtle)] rounded-lg p-1.5 text-center font-mono font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => trLines.length > 1 && setTrLines(prev => prev.filter((_, idx) => idx !== i))}
                        className="col-span-1 text-[var(--text-muted)] hover:text-rose-500 flex justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-[var(--border-primary)]">
                <button type="button" onClick={() => setShowTransferModal(false)} className="px-4 py-2 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold cursor-pointer transition">
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button type="submit" className="bg-cyan-600 hover:bg-cyan-500 text-white hv-keep-white font-bold px-5 py-2 rounded-xl cursor-pointer transition">
                  {isHindi ? 'स्टॉक ट्रांसफर करें' : 'Execute Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 9: Transfer Slip Print Preview */}
      {printTransferSlip && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl sm:rounded-3xl w-[95vw] sm:w-full max-w-2xl mx-auto max-h-[90vh] flex flex-col overflow-hidden shadow-2xl box-border">
            <div className="px-4 sm:px-5 py-3 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <span className="font-bold text-[var(--text-primary)] text-sm">Transfer Slip #{printTransferSlip.transferNumber}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => printDomElement('hv-transfer-slip-print', { paperSize: 'A4', title: `Transfer-${printTransferSlip.transferNumber}` })}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 cursor-pointer transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'प्रिंट' : 'Print'}</span>
                </button>
                <button type="button" onClick={() => setPrintTransferSlip(null)} className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer">✕</button>
              </div>
            </div>
            <div className="p-4 sm:p-5 bg-white text-slate-900 text-xs overflow-y-auto" id="hv-transfer-slip-print">
              <div className="border-b-2 border-slate-800 pb-3 mb-3 flex flex-wrap justify-between gap-2">
                <div>
                  <div className="text-base font-black">{getSafeCompanyDisplayName(data.company)}</div>
                  <div className="text-[11px] text-slate-600">INTER-GODOWN STOCK TRANSFER SLIP</div>
                </div>
                <div className="text-right font-mono">
                  <div className="font-bold">#{printTransferSlip.transferNumber}</div>
                  <div>Date: {printTransferSlip.date}</div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3 bg-slate-100 p-2.5 rounded-lg">
                <div><span className="font-bold">From Godown:</span> {printTransferSlip.fromGodownName}</div>
                <div><span className="font-bold">To Godown:</span> {printTransferSlip.toGodownName}</div>
              </div>
              <div className="overflow-x-auto w-full">
              <table className="w-full border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-200 text-left">
                    <th className="p-2 border border-slate-300">#</th>
                    <th className="p-2 border border-slate-300">Item</th>
                    <th className="p-2 border border-slate-300">Batch</th>
                    <th className="p-2 border border-slate-300 text-right">Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {printTransferSlip.items.map((l, idx) => (
                    <tr key={l.id}>
                      <td className="p-2 border border-slate-300">{idx + 1}</td>
                      <td className="p-2 border border-slate-300 font-bold">{l.itemName}</td>
                      <td className="p-2 border border-slate-300 font-mono">{l.batchNumber || '—'}</td>
                      <td className="p-2 border border-slate-300 text-right font-mono font-bold">{l.quantity} {l.unit || 'PCS'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 10: AI Stock Smart Merge Modal */}
      <StockSmartMergeModal
        isOpen={showStockSmartMergeModal}
        data={data}
        isHindi={isHindi}
        onClose={() => setShowStockSmartMergeModal(false)}
        onExecuteMerge={(payload) => {
          const next = executeStockSmartMerge(data, payload);
          onUpdateAppData?.(next);
        }}
      />

      {/* MODAL 11: One-Click IMEI / Serial Lifecycle Lookup Modal */}
      {showSerialLookupModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fadeIn">
            <div className="hv-elevated px-5 py-4 border-b border-[var(--border-primary)] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-violet-600/20 border border-violet-500/40 text-violet-500 flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {isHindi ? 'IMEI / सीरियल नंबर लाइफसाइकिल एवं वारंटी खोज' : 'One-Click IMEI / Serial Lifecycle & Warranty Lookup'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi ? 'किसी भी IMEI-1, IMEI-2 या सीरियल को स्कैन करें — तुरंत खरीद बिल, बिक्री चालान व वारंटी स्थिति देखें' : 'Scan or type any IMEI-1, IMEI-2, or Serial No. to trace Purchase Bill, Sale Invoice, Customer & Warranty'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSerialLookupModal(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 flex-1 min-h-0 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <ScanBarcode className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-violet-500" />
                  <input
                    type="text"
                    autoFocus
                    value={serialLookupQuery}
                    onChange={(e) => {
                      setSerialLookupQuery(e.target.value);
                      const exact = findSerialRecordByCode(e.target.value, serialRecords);
                      if (exact) setSelectedSerialRecord(exact);
                    }}
                    placeholder={isHindi ? 'IMEI-1, IMEI-2 या सीरियल नंबर स्कैन या टाइप करें...' : 'Scan barcode or enter IMEI-1 / IMEI-2 / Serial Number...'}
                    className="w-full hv-input border-2 border-violet-500/40 focus:border-violet-500 rounded-xl pl-9 pr-9 py-2.5 text-sm font-mono font-bold focus:outline-none"
                  />
                  {serialLookupQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSerialLookupQuery('');
                        setSelectedSerialRecord(null);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <select
                  value={serialLookupStatusFilter}
                  onChange={(e) => setSerialLookupStatusFilter(e.target.value as any)}
                  className="hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-bold"
                >
                  <option value="ALL">All Status ({serialStats.total})</option>
                  <option value="IN_STOCK">In Stock ({serialStats.inStock})</option>
                  <option value="SOLD">Sold ({serialStats.sold})</option>
                </select>
              </div>

              {(() => {
                const activeRec = selectedSerialRecord || exactLookupSerial || (filteredSerialRecords.length === 1 ? filteredSerialRecords[0] : null);
                if (!activeRec) return null;
                const ws = getWarrantyStatus(activeRec.warrantyExpiryDate, activeRec.warrantyMonths);
                return (
                  <div className="p-4 rounded-2xl border-2 border-violet-500/40 bg-violet-500/5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-primary)] pb-3">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-violet-500">
                          {isHindi ? 'चयनित डिवाइस / यूनिट विवरण' : 'Matched Device / Serial Lifecycle'}
                        </div>
                        <div className="text-base font-black text-[var(--text-primary)] mt-0.5 flex flex-wrap items-center gap-2">
                          <span>{activeRec.itemName}</span>
                          {activeRec.brand && <span className="hv-pill-indigo border text-[10px] px-2 py-0.5 rounded-full">{activeRec.brand}</span>}
                          {activeRec.modelVariant && <span className="hv-pill-slate border text-[10px] px-2 py-0.5 rounded-full">{activeRec.modelVariant}</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 mt-1.5 font-mono text-xs">
                          <span className="font-black text-[var(--text-primary)] flex items-center gap-1">
                            IMEI-1: {activeRec.imei1}
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(activeRec.imei1);
                                setCopiedSerialToken(activeRec.imei1);
                                setTimeout(() => setCopiedSerialToken(null), 1500);
                              }}
                              className="text-[var(--text-muted)] hover:text-indigo-500 cursor-pointer"
                              title="Copy IMEI-1"
                            >
                              {copiedSerialToken === activeRec.imei1 ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </span>
                          {activeRec.imei2 && <span className="text-cyan-500 font-bold">IMEI-2: {activeRec.imei2}</span>}
                          {activeRec.serialNumber && <span className="text-[var(--text-secondary)]">S/N: {activeRec.serialNumber}</span>}
                        </div>
                      </div>
                      <span className={`px-3 py-1 rounded-full text-xs font-black border ${
                        activeRec.status === 'IN_STOCK' ? 'hv-pill-emerald' : 'hv-pill-indigo'
                      }`}>
                        {activeRec.status === 'IN_STOCK' ? 'IN STOCK' : 'SOLD'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-primary)] space-y-1">
                        <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
                          {isHindi ? '1. खरीद व स्रोत (Purchase)' : '1. Purchase / Source'}
                        </div>
                        {activeRec.purchaseBillNumber ? (
                          <>
                            <div className="font-black text-[var(--text-primary)]">{activeRec.purchaseBillNumber}</div>
                            {activeRec.supplierInvoiceNo && (
                              <div className="text-[11px] font-mono text-[var(--text-secondary)]">Supplier Inv: {activeRec.supplierInvoiceNo}</div>
                            )}
                            <div className="text-[11px] text-[var(--text-secondary)]">Supplier: {activeRec.supplierName || '—'}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              Date: {activeRec.purchaseDate || '—'}
                              {activeRec.purchaseRate ? ` • Rate: ${formatCurrency(activeRec.purchaseRate, currency)}` : ''}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="font-bold text-[var(--text-primary)]">
                              {activeRec.sourceType === 'OPENING_STOCK' ? 'Opening Stock' : 'Manual Entry'}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              Godown: {activeRec.godownName || 'Main Godown'} • Added: {activeRec.purchaseDate || '—'}
                            </div>
                          </>
                        )}
                      </div>

                      <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-primary)] space-y-1">
                        <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
                          {isHindi ? '2. बिक्री व ग्राहक (Sale)' : '2. Sale Invoice & Customer'}
                        </div>
                        {activeRec.status === 'SOLD' && activeRec.saleInvoiceNumber ? (
                          <>
                            <div className="font-black text-indigo-500">{activeRec.saleInvoiceNumber}</div>
                            <div className="text-[11px] font-bold text-[var(--text-primary)]">Customer: {activeRec.customerName || 'Walk-in'}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              Sale Date: {activeRec.saleDate || '—'}
                              {activeRec.saleRate ? ` • Rate: ${formatCurrency(activeRec.saleRate, currency)}` : ''}
                            </div>
                          </>
                        ) : (
                          <div className="text-[11px] font-bold text-emerald-500 pt-1">
                            {isHindi ? `स्टॉक में उपलब्ध (${activeRec.godownName || 'Main Godown'})` : `Currently in stock (${activeRec.godownName || 'Main Godown'}) — Ready for sale`}
                          </div>
                        )}
                      </div>

                      <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-primary)] space-y-1">
                        <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
                          {isHindi ? '3. वारंटी स्थिति (Warranty)' : '3. Warranty Coverage'}
                        </div>
                        <div className="font-black text-[var(--text-primary)]">
                          {activeRec.warrantyMonths && activeRec.warrantyMonths > 0
                            ? `${activeRec.warrantyMonths} Months`
                            : 'No Warranty Configured'}
                        </div>
                        <div className="pt-0.5">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-black border ${
                            ws.status === 'ACTIVE'
                              ? 'hv-pill-emerald'
                              : ws.status === 'EXPIRING_SOON'
                              ? 'hv-pill-amber'
                              : ws.status === 'EXPIRED'
                              ? 'hv-pill-rose'
                              : 'hv-pill-slate'
                          }`}>
                            {ws.label}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="border border-[var(--border-primary)] rounded-2xl overflow-hidden">
                <div className="hv-elevated px-3.5 py-2 text-[11px] font-bold text-[var(--text-secondary)] flex items-center justify-between">
                  <span>{isHindi ? `मिलने वाले यूनिट्स (${filteredSerialRecords.length})` : `Matching Serials (${filteredSerialRecords.length})`}</span>
                  <span className="text-[var(--text-muted)]">{isHindi ? 'पूरी जानकारी देखने के लिए किसी पंक्ति पर क्लिक करें' : 'Click any row to inspect lifecycle details'}</span>
                </div>
                <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border-primary)]">
                  {filteredSerialRecords.length === 0 ? (
                    <div className="py-8 text-center text-[var(--text-muted)]">
                      {isHindi ? 'कोई IMEI/सीरियल रिकॉर्ड नहीं मिला।' : 'No matching IMEI / Serial records found.'}
                    </div>
                  ) : (
                    filteredSerialRecords.slice(0, 60).map((rec) => {
                      const ws = getWarrantyStatus(rec.warrantyExpiryDate, rec.warrantyMonths);
                      const isSelected = selectedSerialRecord?.id === rec.id;
                      return (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() => setSelectedSerialRecord(rec)}
                          className={`w-full text-left px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 transition cursor-pointer ${
                            isSelected ? 'bg-violet-500/10' : 'hover:bg-[var(--hover-surface)]'
                          }`}
                        >
                          <div>
                            <div className="font-mono font-bold text-[var(--text-primary)]">
                              {rec.imei1}
                              {rec.imei2 && <span className="text-cyan-500 font-normal ml-2">({rec.imei2})</span>}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {rec.itemName} {rec.brand ? `• ${rec.brand}` : ''} {rec.modelVariant ? `• ${rec.modelVariant}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-[var(--text-muted)]">
                              {rec.status === 'SOLD' ? `${rec.saleInvoiceNumber || 'Sold'} (${rec.customerName || ''})` : (rec.purchaseBillNumber || 'Opening Stock')}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                              rec.status === 'IN_STOCK' ? 'hv-pill-emerald' : 'hv-pill-indigo'
                            }`}>
                              {rec.status === 'IN_STOCK' ? 'IN STOCK' : 'SOLD'}
                            </span>
                            {rec.warrantyExpiryDate && (
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                ws.status === 'EXPIRED' ? 'hv-pill-rose' : ws.status === 'EXPIRING_SOON' ? 'hv-pill-amber' : 'hv-pill-emerald'
                              }`}>
                                {ws.status === 'EXPIRED' ? 'Expired' : `${rec.warrantyExpiryDate}`}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 12: Bulk Size x Color Variant Matrix Generator */}
      {showMatrixGeneratorModal && (() => {
        const targetGodownId = resolveDefaultGodownId(godowns);
        const resolvedGodownName = godowns.find((g) => g.id === targetGodownId)?.name || 'Main Godown';
        const combinations: Array<{ key: string; color: string; size: string; sku: string; qty: number }> = [];
        for (const col of mxSelectedColors) {
          for (const sz of mxSelectedSizes) {
            const key = `${col}:::${sz}`;
            const sku = buildVariantSkuCode({
              name: mxBaseName || 'Item',
              articleStyleNo: mxArticleNo,
              color: col,
              size: sz,
            });
            const qty = mxCellStocks[key] !== undefined ? mxCellStocks[key] : mxDefaultQty;
            combinations.push({ key, color: col, size: sz, sku, qty });
          }
        }

        const handleCreateMatrixVariants = (e: React.FormEvent) => {
          e.preventDefault();
          if (mxBaseName.trim().length < 2) {
            setMxError(isHindi ? 'कृपया आइटम का नाम दर्ज करें।' : 'Please enter Base Item Name (at least 2 characters).');
            return;
          }
          if (mxSelectedSizes.length === 0 || mxSelectedColors.length === 0) {
            setMxError(isHindi ? 'कम से कम 1 साइज और 1 कलर चुनें।' : 'Select at least 1 Size and 1 Color.');
            return;
          }
          setMxError(null);

          const existingBarcodes = new Set<string>(
            (data.items || []).map((it) => (it.barcode || '').trim()).filter(Boolean)
          );
          const existingCodes = new Set<string>(
            (data.items || []).map((it) => (it.code || '').trim().toUpperCase()).filter(Boolean)
          );

          const createdItems: ItemMaster[] = combinations.map((comb, idx) => {
            let uniqueSku = comb.sku;
            let suffix = 1;
            while (existingCodes.has(uniqueSku.toUpperCase())) {
              uniqueSku = `${comb.sku}-${suffix}`;
              suffix += 1;
            }
            existingCodes.add(uniqueSku.toUpperCase());

            const uniqueBarcode = generateVariantBarcode({
              name: mxBaseName.trim(),
              articleStyleNo: mxArticleNo.trim(),
              color: comb.color,
              size: comb.size,
              existingBarcodes,
            });
            existingBarcodes.add(uniqueBarcode);

            const qty = Math.max(0, Number(comb.qty) || 0);
            return {
              id: `itm_var_${Date.now()}_${idx}`,
              code: uniqueSku,
              barcode: uniqueBarcode,
              name: `${mxBaseName.trim()} - ${comb.color} - ${comb.size}`,
              description: [mxBrand, mxArticleNo, mxFabric, comb.color, comb.size].filter(Boolean).join(' • '),
              hsnSacCode: mxHsn.trim(),
              unit: mxUnit || 'PCS',
              category: mxCategory || 'Textiles & Garments',
              purchasePrice: Number(mxPurchasePrice) || 0,
              salesPrice: Number(mxSalesPrice) || 0,
              sellingPrice: Number(mxSalesPrice) || 0,
              mrp: Number(mxMrp) || Number(mxSalesPrice) || undefined,
              taxRate: taxProfile.gstEnabled ? Number(mxTaxRate) || 0 : 0,
              gstRate: taxProfile.gstEnabled ? Number(mxTaxRate) || 0 : 0,
              currentStock: qty,
              openingStock: qty,
              minStockLevel: 2,
              minStockAlert: 2,
              reorderQuantity: 5,
              maxStockLevel: 100,
              location: resolvedGodownName,
              defaultGodownId: targetGodownId,
              godownStocks: { [targetGodownId]: qty },
              brand: mxBrand.trim() || undefined,
              articleStyleNo: mxArticleNo.trim() || undefined,
              variantSize: comb.size,
              variantColor: comb.color,
              fabricMaterial: mxFabric.trim() || undefined,
            };
          });

          if (onUpdateAppData) {
            onUpdateAppData({
              ...data,
              items: [...createdItems, ...data.items],
            });
          } else {
            createdItems.forEach((it) => onAddItem(it));
          }

          setShowMatrixGeneratorModal(false);
          setActiveSubTab('variant_matrix');
        };

        return (
          <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fadeIn">
              <div className="hv-elevated px-5 py-4 border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl hv-pill-amber border flex items-center justify-center">
                    <LayoutGrid className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      {isHindi ? 'साइज × कलर वेरिएंट मैट्रिक्स जनरेटर' : 'Bulk Size × Color Variant & Barcode Generator'}
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'हर साइज और कलर के लिए अलग स्टॉक, MRP और हैंग-टैग बारकोड बनाएं' : 'Create individual SKUs & EAN-13 hang-tag barcodes for every size/color combination'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMatrixGeneratorModal(false)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateMatrixVariants} className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
                {mxError && (
                  <div className="hv-pill-rose border px-3 py-2 rounded-xl font-bold">{mxError}</div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'प्रोडक्ट / स्टाइल का नाम *' : 'Base Product Name *'}
                    </label>
                    <input
                      type="text"
                      value={mxBaseName}
                      onChange={(e) => setMxBaseName(e.target.value)}
                      placeholder="e.g. Oxford Cotton Shirt / Running Shoe"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-semibold"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'ब्रांड (Brand)' : 'Brand'}
                    </label>
                    <input
                      type="text"
                      value={mxBrand}
                      onChange={(e) => setMxBrand(e.target.value)}
                      placeholder="e.g. Raymond, Puma"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'आर्टिकल / स्टाइल नं.' : 'Article / Style No.'}
                    </label>
                    <input
                      type="text"
                      value={mxArticleNo}
                      onChange={(e) => setMxArticleNo(e.target.value)}
                      placeholder="e.g. ART-104"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                  <div className="col-span-2">
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">Fabric / Material</label>
                    <input
                      type="text"
                      value={mxFabric}
                      onChange={(e) => setMxFabric(e.target.value)}
                      placeholder="e.g. 100% Cotton / Mesh"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">Cost ({currencySymbol})</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={mxPurchasePrice || ''}
                      onChange={(e) => setMxPurchasePrice(parseFloat(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">Sale ({currencySymbol})</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={mxSalesPrice || ''}
                      onChange={(e) => setMxSalesPrice(parseFloat(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono font-bold text-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">MRP ({currencySymbol})</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={mxMrp || ''}
                      onChange={(e) => setMxMrp(parseFloat(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono text-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">Default Qty</label>
                    <input
                      type="number"
                      min={0}
                      value={mxDefaultQty}
                      onChange={(e) => setMxDefaultQty(Math.max(0, parseInt(e.target.value || '0', 10)))}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono font-bold text-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">Category</label>
                    <input
                      type="text"
                      value={mxCategory}
                      onChange={(e) => setMxCategory(e.target.value)}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[var(--text-secondary)] mb-1">Unit / HSN</label>
                    <div className="flex gap-2">
                      <select
                        value={mxUnit}
                        onChange={(e) => setMxUnit(e.target.value)}
                        className="w-24 hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                      >
                        <option value="PCS">PCS</option>
                        <option value="PAIR">PAIR</option>
                        <option value="SET">SET</option>
                      </select>
                      <input
                        type="text"
                        value={mxHsn}
                        onChange={(e) => setMxHsn(e.target.value)}
                        placeholder="HSN"
                        className="flex-1 hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                      />
                    </div>
                  </div>
                  {taxProfile.gstEnabled && (
                    <div>
                      <label className="block font-semibold text-[var(--text-secondary)] mb-1">GST %</label>
                      <select
                        value={mxTaxRate}
                        onChange={(e) => setMxTaxRate(Number(e.target.value))}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 font-mono"
                      >
                        <option value={0}>0% GST</option>
                        <option value={5}>5% GST</option>
                        <option value={12}>12% GST</option>
                        <option value={18}>18% GST</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Multi-select Size Chips */}
                <div className="p-3 rounded-2xl hv-elevated border border-[var(--border-primary)] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[var(--text-primary)]">
                      {isHindi ? '1. साइज चुनें (Sizes):' : '1. Select Sizes:'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={mxCustomSize}
                        onChange={(e) => setMxCustomSize(e.target.value)}
                        placeholder="Custom size (e.g. 32)"
                        className="w-32 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const s = mxCustomSize.trim();
                          if (s && !mxSelectedSizes.includes(s)) {
                            setMxSelectedSizes((prev) => [...prev, s]);
                            setMxCustomSize('');
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-indigo-600 text-white hv-keep-white font-bold text-[11px] cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_QUICK_SIZE_CHIPS.map((sz) => {
                      const active = mxSelectedSizes.includes(sz);
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() =>
                            setMxSelectedSizes((prev) =>
                              active ? prev.filter((x) => x !== sz) : [...prev, sz]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg font-bold border text-[11px] cursor-pointer transition ${
                            active
                              ? 'bg-indigo-600 border-indigo-500 text-white hv-keep-white'
                              : 'hv-surface border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                    {mxSelectedSizes
                      .filter((s) => !(ALL_QUICK_SIZE_CHIPS as readonly string[]).includes(s))
                      .map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setMxSelectedSizes((prev) => prev.filter((x) => x !== sz))}
                          className="px-2.5 py-1 rounded-lg font-bold border text-[11px] bg-indigo-600 border-indigo-500 text-white hv-keep-white cursor-pointer"
                        >
                          {sz} ×
                        </button>
                      ))}
                  </div>
                </div>

                {/* Multi-select Color Chips */}
                <div className="p-3 rounded-2xl hv-elevated border border-[var(--border-primary)] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Palette className="w-3.5 h-3.5 text-cyan-500" />
                      <span>{isHindi ? '2. रंग चुनें (Colors):' : '2. Select Colors:'}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={mxCustomColor}
                        onChange={(e) => setMxCustomColor(e.target.value)}
                        placeholder="Custom color (e.g. Olive)"
                        className="w-36 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const c = mxCustomColor.trim();
                          if (c && !mxSelectedColors.includes(c)) {
                            setMxSelectedColors((prev) => [...prev, c]);
                            setMxCustomColor('');
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-cyan-600 text-white hv-keep-white font-bold text-[11px] cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_COLOR_CHIPS.map((col) => {
                      const active = mxSelectedColors.includes(col);
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() =>
                            setMxSelectedColors((prev) =>
                              active ? prev.filter((x) => x !== col) : [...prev, col]
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg font-bold border text-[11px] cursor-pointer transition ${
                            active
                              ? 'bg-cyan-600 border-cyan-500 text-white hv-keep-white'
                              : 'hv-surface border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {col}
                        </button>
                      );
                    })}
                    {mxSelectedColors
                      .filter((c) => !(COMMON_COLOR_CHIPS as readonly string[]).includes(c))
                      .map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setMxSelectedColors((prev) => prev.filter((x) => x !== col))}
                          className="px-2.5 py-1 rounded-lg font-bold border text-[11px] bg-cyan-600 border-cyan-500 text-white hv-keep-white cursor-pointer"
                        >
                          {col} ×
                        </button>
                      ))}
                  </div>
                </div>

                {/* Combinations Preview Grid */}
                {combinations.length > 0 && (
                  <div className="border border-[var(--border-primary)] rounded-2xl overflow-hidden">
                    <div className="px-3 py-2 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between">
                      <span className="font-bold text-[var(--text-primary)]">
                        {combinations.length} {isHindi ? 'वेरिएंट SKUs व बारकोड बनेंगे' : 'Variant SKUs & Barcodes Preview'}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)]">
                        {isHindi ? 'प्रत्येक साइज/कलर का ओपनिंग स्टॉक संपादित करें' : 'Adjust opening qty per size & color'}
                      </span>
                    </div>
                    <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border-primary)]">
                      {combinations.map((comb) => (
                        <div key={comb.key} className="px-3 py-1.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="hv-pill-cyan border px-1.5 py-0.5 rounded font-bold text-[10px]">
                              {comb.color}
                            </span>
                            <span className="hv-pill-amber border px-1.5 py-0.5 rounded font-mono font-black text-[10px]">
                              {comb.size}
                            </span>
                            <span className="font-mono text-[11px] text-indigo-500 truncate">{comb.sku}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] text-[var(--text-muted)]">Qty:</span>
                            <input
                              type="number"
                              min={0}
                              value={comb.qty}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value || '0', 10));
                                setMxCellStocks((prev) => ({ ...prev, [comb.key]: val }));
                              }}
                              className="w-16 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-center font-mono font-bold"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-[var(--border-primary)] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMatrixGeneratorModal(false)}
                    className="px-4 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-bold cursor-pointer"
                  >
                    {isHindi ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold shadow-lg cursor-pointer"
                  >
                    {isHindi ? `${combinations.length} वेरिएंट एवं बारकोड सेव करें` : `Create ${combinations.length} Variant SKUs`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL: Create / Edit BOM Recipe */}
      {showCreateBomModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fadeIn">
            <div className="hv-elevated px-6 py-4 border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
                  <Factory className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {editingBomRecipe
                      ? (isHindi ? 'बीओएम रेसिपी संपादित करें' : 'Edit Bill of Materials (BOM) Recipe')
                      : (isHindi ? 'नया बीओएम नुस्खा बनाएं' : 'Create Bill of Materials (BOM) Recipe')}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {isHindi
                      ? 'तैयार उत्पाद, कच्चा माल घटक, वेस्टेज % एवं मजदूरी लागत निर्धारित करें'
                      : 'Define output product, raw material quantities, scrap loss %, and direct expenses'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCreateBomModal(false);
                  setEditingBomRecipe(null);
                }}
                className="p-1.5 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-5 text-xs">
              {bomFormError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{bomFormError}</span>
                </div>
              )}

              {/* SECTION 1: Recipe Identity & Output Good */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-3">
                  <label className="block font-bold text-[var(--text-primary)] mb-1">
                    {isHindi ? 'रेसिपी का नाम *' : 'Recipe Name *'}
                  </label>
                  <input
                    type="text"
                    value={bomFormName}
                    onChange={(e) => setBomFormName(e.target.value)}
                    placeholder={isHindi ? 'उदा. कॉटन टी-शर्ट बैच 100' : 'e.g. Cotton Polo T-Shirt - Batch of 100'}
                    className="w-full hv-input px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] focus:border-emerald-500 font-semibold"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block font-bold text-[var(--text-primary)] mb-1">
                    {isHindi ? 'तैयार उत्पाद (Finished Good Output Item) *' : 'Finished Good Output Item *'}
                  </label>
                  <select
                    value={bomFormFinishedItemId}
                    onChange={(e) => {
                      const selId = e.target.value;
                      setBomFormFinishedItemId(selId);
                      const it = data.items.find((i) => i.id === selId);
                      if (it?.unit) setBomFormUnit(it.unit);
                    }}
                    className="w-full hv-input px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] focus:border-emerald-500 font-semibold"
                  >
                    <option value="">{isHindi ? '-- उत्पाद चुनें --' : '-- Select Finished Item --'}</option>
                    {data.items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} {it.code ? `(${it.code})` : ''} - Current Stock: {it.currentStock} {it.unit}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[var(--text-primary)] mb-1">
                    {isHindi ? 'बैच उत्पादन मात्रा *' : 'Standard Batch Output Qty *'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      value={bomFormOutputQty}
                      onChange={(e) => setBomFormOutputQty(Math.max(1, parseFloat(e.target.value) || 1))}
                      className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] font-bold text-center"
                    />
                    <span className="hv-pill-slate border px-2.5 py-2 rounded-xl font-bold uppercase text-[11px] shrink-0">
                      {bomFormUnit}
                    </span>
                  </div>
                </div>
              </div>

              {/* SECTION 2: Raw Material Components */}
              <div className="flex flex-col gap-2.5 border-t border-[var(--border-primary)] pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-[var(--text-primary)]">
                      {isHindi ? 'कच्चा माल एवं सामग्री घटक (Raw Materials)' : 'Raw Material Line Items'}
                    </h4>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi
                        ? 'इस बैच को बनाने के लिए आवश्यक कच्चा माल, मात्रा एवं संभावित वेस्टेज % जोड़ें'
                        : 'Specify ingredients, quantities per batch, scrap waste %, and estimated unit purchase cost.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const firstAvail = data.items.find((i) => i.id !== bomFormFinishedItemId) || data.items[0];
                      if (firstAvail) {
                        setBomFormLines((prev) => [
                          ...prev,
                          {
                            itemId: firstAvail.id,
                            itemName: firstAvail.name,
                            quantityPerUnit: 1,
                            unit: firstAvail.unit || 'PCS',
                            wastePercentage: 0,
                            unitCost: Number(firstAvail.purchasePrice || firstAvail.mrp || 0),
                          },
                        ]);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5 cursor-pointer hover:bg-emerald-500/20 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHindi ? '+ कच्चा माल जोड़ें' : '+ Add Material'}</span>
                  </button>
                </div>

                <div className="border border-[var(--border-primary)] rounded-2xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] text-[11px] text-[var(--text-muted)] font-bold uppercase">
                      <tr>
                        <th className="py-2.5 px-3">{isHindi ? 'कच्चा माल (Item)' : 'Material Item'}</th>
                        <th className="py-2.5 px-3 w-28 text-center">{isHindi ? 'बैच मात्रा' : 'Batch Qty'}</th>
                        <th className="py-2.5 px-3 w-24 text-center">{isHindi ? 'वेस्ट %' : 'Waste %'}</th>
                        <th className="py-2.5 px-3 w-28 text-right">{isHindi ? 'दर (Rate)' : 'Unit Cost'}</th>
                        <th className="py-2.5 px-3 w-28 text-right">{isHindi ? 'कुल' : 'Total'}</th>
                        <th className="py-2.5 px-3 w-10 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-primary)]">
                      {bomFormLines.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-[var(--text-muted)]">
                            {isHindi ? 'कोई कच्चा माल नहीं जोड़ा गया। ऊपर "+ कच्चा माल जोड़ें" पर क्लिक करें।' : 'No materials added yet. Click "+ Add Material" above.'}
                          </td>
                        </tr>
                      ) : (
                        bomFormLines.map((line, idx) => {
                          const waste = Number(line.wastePercentage) || 0;
                          const effectiveQty = (Number(line.quantityPerUnit) || 0) * (1 + waste / 100);
                          const totalLineCost = effectiveQty * (Number(line.unitCost) || 0);

                          return (
                            <tr key={idx} className="hover:bg-[var(--bg-hover)]">
                              <td className="py-2 px-3">
                                <select
                                  value={line.itemId}
                                  onChange={(e) => {
                                    const nextId = e.target.value;
                                    const it = data.items.find((i) => i.id === nextId);
                                    setBomFormLines((prev) =>
                                      prev.map((l, i) =>
                                        i === idx
                                          ? {
                                              ...l,
                                              itemId: nextId,
                                              itemName: it?.name || l.itemName,
                                              unit: it?.unit || l.unit,
                                              unitCost: Number(it?.purchasePrice || it?.mrp || l.unitCost || 0),
                                            }
                                          : l
                                      )
                                    );
                                  }}
                                  className="w-full hv-input px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] text-xs font-semibold"
                                >
                                  {data.items.map((it) => (
                                    <option key={it.id} value={it.id}>
                                      {it.name} (Stock: {it.currentStock} {it.unit})
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={0.001}
                                    step="any"
                                    value={line.quantityPerUnit}
                                    onChange={(e) => {
                                      const val = Math.max(0, parseFloat(e.target.value) || 0);
                                      setBomFormLines((prev) =>
                                        prev.map((l, i) => (i === idx ? { ...l, quantityPerUnit: val } : l))
                                      );
                                    }}
                                    className="w-full hv-input px-2 py-1 rounded-lg border border-[var(--border-subtle)] text-center font-mono font-bold"
                                  />
                                  <span className="text-[10px] text-[var(--text-muted)] shrink-0 w-8">
                                    {line.unit}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    value={line.wastePercentage || 0}
                                    onChange={(e) => {
                                      const val = Math.max(0, Math.min(100, parseFloat(e.target.value) || 0));
                                      setBomFormLines((prev) =>
                                        prev.map((l, i) => (i === idx ? { ...l, wastePercentage: val } : l))
                                      );
                                    }}
                                    className="w-full hv-input px-2 py-1 rounded-lg border border-[var(--border-subtle)] text-center font-mono"
                                  />
                                  <span className="text-[10px] text-[var(--text-muted)] shrink-0">%</span>
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right">
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={line.unitCost || 0}
                                  onChange={(e) => {
                                    const val = Math.max(0, parseFloat(e.target.value) || 0);
                                    setBomFormLines((prev) =>
                                      prev.map((l, i) => (i === idx ? { ...l, unitCost: val } : l))
                                    );
                                  }}
                                  className="w-24 hv-input px-2 py-1 rounded-lg border border-[var(--border-subtle)] text-right font-mono"
                                />
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-[var(--text-primary)]">
                                {formatCurrency(totalLineCost, data.company.currency)}
                              </td>
                              <td className="py-2 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => setBomFormLines((prev) => prev.filter((_, i) => i !== idx))}
                                  className="p-1 hover:bg-rose-500/10 text-[var(--text-muted)] hover:text-rose-500 rounded-lg cursor-pointer"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* SECTION 3: Direct Expenses (Labour, Electricity, Packaging, Overheads) */}
              <div className="border-t border-[var(--border-primary)] pt-4 space-y-3">
                <div className="font-bold text-xs text-[var(--text-primary)]">
                  {isHindi
                    ? 'प्रत्यक्ष विनिर्माण व्यय प्रति इकाई (Direct Manufacturing Expenses / Unit)'
                    : 'Direct Manufacturing Expenses (Cost / Unit Produced)'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block font-bold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'मजदूरी (Labour / Unit)' : 'Labour Cost / Unit (₹)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={bomFormLaborCost || ''}
                      onChange={(e) => setBomFormLaborCost(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0.00"
                      className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] font-mono font-bold"
                    />
                    <span className="text-[10px] text-[var(--text-muted)] mt-1 block">
                      Batch: {formatCurrency(bomFormLaborCost * bomFormOutputQty, data.company.currency)}
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'बिजली (Electricity / Unit)' : 'Electricity / Unit (₹)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={bomFormElectricityCost || ''}
                      onChange={(e) => setBomFormElectricityCost(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0.00"
                      className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] font-mono font-bold"
                    />
                    <span className="text-[10px] text-[var(--text-muted)] mt-1 block">
                      Batch: {formatCurrency(bomFormElectricityCost * bomFormOutputQty, data.company.currency)}
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'पैकेजिंग (Packaging / Unit)' : 'Packaging / Unit (₹)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={bomFormPackagingCost || ''}
                      onChange={(e) => setBomFormPackagingCost(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0.00"
                      className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] font-mono font-bold"
                    />
                    <span className="text-[10px] text-[var(--text-muted)] mt-1 block">
                      Batch: {formatCurrency(bomFormPackagingCost * bomFormOutputQty, data.company.currency)}
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'अन्य ओवरहेड (Overhead / Unit)' : 'Other Overhead / Unit (₹)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={bomFormOverheadCost || ''}
                      onChange={(e) => setBomFormOverheadCost(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0.00"
                      className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] font-mono font-bold"
                    />
                    <span className="text-[10px] text-[var(--text-muted)] mt-1 block">
                      Batch: {formatCurrency(bomFormOverheadCost * bomFormOutputQty, data.company.currency)}
                    </span>
                  </div>
                </div>
              </div>

              {/* SECTION 4: Live Cost Calculation Summary Card */}
              {(() => {
                const totalRaw = bomFormLines.reduce((acc, l) => {
                  const w = Number(l.wastePercentage) || 0;
                  const qty = (Number(l.quantityPerUnit) || 0) * (1 + w / 100);
                  return acc + qty * (Number(l.unitCost) || 0);
                }, 0);
                const totalDirectExpenses =
                  ((Number(bomFormLaborCost) || 0) +
                    (Number(bomFormElectricityCost) || 0) +
                    (Number(bomFormPackagingCost) || 0) +
                    (Number(bomFormOverheadCost) || 0)) *
                  bomFormOutputQty;
                const grandTotal = totalRaw + totalDirectExpenses;
                const costPerUnit = grandTotal / (bomFormOutputQty || 1);

                return (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <div>
                        <span className="text-[var(--text-muted)] block text-[10px] uppercase font-bold">Raw Material Cost</span>
                        <span className="font-mono font-bold text-[var(--text-primary)]">{formatCurrency(totalRaw, data.company.currency)}</span>
                      </div>
                      <div>
                        <span className="text-[var(--text-muted)] block text-[10px] uppercase font-bold">Labour & Expenses</span>
                        <span className="font-mono font-bold text-[var(--text-primary)]">{formatCurrency(totalDirectExpenses, data.company.currency)}</span>
                      </div>
                      <div>
                        <span className="text-[var(--text-muted)] block text-[10px] uppercase font-bold">Total Batch Cost</span>
                        <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">{formatCurrency(grandTotal, data.company.currency)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 sm:justify-end">
                      <div className="text-right">
                        <span className="text-[10px] text-[var(--text-muted)] block uppercase font-bold">
                          {isHindi ? 'प्रति इकाई लागत' : 'Unit Production Cost'}
                        </span>
                        <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-base">
                          {formatCurrency(costPerUnit, data.company.currency)} / {bomFormUnit}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* SECTION 5: SOP & Notes */}
              <div>
                <label className="block font-bold text-[var(--text-primary)] mb-1">
                  {isHindi ? 'उत्पादन निर्देश / एसओपी (SOP Notes)' : 'Production Instructions / SOP Notes'}
                </label>
                <textarea
                  rows={2}
                  value={bomFormNotes}
                  onChange={(e) => setBomFormNotes(e.target.value)}
                  placeholder={isHindi ? 'उदा. सिलाई के बाद 100% आयरनिंग एवं पॉलीबैग पैकिंग आवश्यक...' : 'e.g. Ironing and polybag packaging required after stitch QA...'}
                  className="w-full hv-input px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] resize-none"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowCreateBomModal(false);
                  setEditingBomRecipe(null);
                }}
                className="px-4 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-bold text-[var(--text-primary)] cursor-pointer"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSaveBomRecipe}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-bold shadow-lg flex items-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isHindi ? 'बीओएम रेसिपी सेव करें' : 'Save BOM Recipe'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Run Production Batch */}
      {showRunBatchModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fadeIn">
            <div className="hv-elevated px-6 py-4 border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
                  <Play className="w-5 h-5 fill-current" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {isHindi ? 'उत्पादन बैच निष्पादित करें' : 'Run Production Batch'}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {showRunBatchModal.name} &bull; Output: {runBatchOutputQty} {showRunBatchModal.unit}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRunBatchModal(null)}
                className="p-1.5 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-5 text-xs">
              {bomRecipes.length > 1 && (
                <div>
                  <label className="block font-bold text-[var(--text-primary)] mb-1">
                    {isHindi ? 'बीओएम रेसिपी चुनें (Select BOM Recipe)' : 'Select BOM Recipe / Finished Product'}
                  </label>
                  <select
                    value={showRunBatchModal.id}
                    onChange={(e) => {
                      const nextRecipe = bomRecipes.find((r) => r.id === e.target.value);
                      if (nextRecipe) handleOpenRunBatchModal(nextRecipe);
                    }}
                    className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] font-semibold"
                  >
                    {bomRecipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} → {r.finishedItemName} (Std: {r.outputQuantity} {r.unit})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[var(--text-primary)] mb-1">
                    {isHindi ? 'बैच नंबर' : 'Batch Number'}
                  </label>
                  <input
                    type="text"
                    value={runBatchNo}
                    onChange={(e) => setRunBatchNo(e.target.value)}
                    className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[var(--text-primary)] mb-1">
                    {isHindi ? 'उत्पादन दिनांक' : 'Production Date'}
                  </label>
                  <input
                    type="date"
                    value={runBatchDate}
                    onChange={(e) => setRunBatchDate(e.target.value)}
                    className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[var(--text-primary)] mb-1">
                    {isHindi ? 'उत्पादित मात्रा' : 'Qty to Produce'}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      step="any"
                      value={runBatchOutputQty}
                      onChange={(e) => {
                        const nextQty = Math.max(0.001, parseFloat(e.target.value) || 1);
                        setRunBatchOutputQty(nextQty);
                        setRunBatchLabourCostTotal(Math.round((Number(showRunBatchModal.laborCostPerUnit) || 0) * nextQty * 100) / 100);
                        setRunBatchElectricityCostTotal(Math.round((Number(showRunBatchModal.electricityCostPerUnit) || 0) * nextQty * 100) / 100);
                        setRunBatchPackagingCostTotal(Math.round((Number(showRunBatchModal.packagingCostPerUnit) || 0) * nextQty * 100) / 100);
                        setRunBatchOtherOverheadTotal(Math.round((Number(showRunBatchModal.overheadCostPerUnit) || 0) * nextQty * 100) / 100);
                      }}
                      className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] font-bold text-center tabular-nums"
                    />
                    <span className="hv-pill-slate border px-2 py-2 rounded-xl font-bold uppercase text-[10px] shrink-0">
                      {showRunBatchModal.unit}
                    </span>
                  </div>
                </div>
              </div>

              {/* Godowns selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--text-primary)] mb-1">
                    {isHindi ? 'कच्चा माल स्रोत गोदाम (Source Godown)' : 'Raw Material Source Godown'}
                  </label>
                  <select
                    value={runBatchSourceGodownId}
                    onChange={(e) => setRunBatchSourceGodownId(e.target.value)}
                    className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] text-xs"
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[var(--text-primary)] mb-1">
                    {isHindi ? 'तैयार उत्पाद जमा गोदाम (Destination Godown)' : 'Finished Good Destination Godown'}
                  </label>
                  <select
                    value={runBatchTargetGodownId}
                    onChange={(e) => setRunBatchTargetGodownId(e.target.value)}
                    className="w-full hv-input px-3 py-2 rounded-xl border border-[var(--border-subtle)] text-xs"
                  >
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Stock Availability & Scaled Consumption Preview */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-sm text-[var(--text-primary)]">
                    {isHindi ? 'कच्चा माल स्टॉक जांच एवं डिडक्शन पूर्वावलोकन' : 'Raw Material Consumption & Stock Check'}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Scale: {(runBatchOutputQty / (showRunBatchModal.outputQuantity || 1)).toFixed(2)}x
                  </span>
                </div>

                <div className="border border-[var(--border-primary)] rounded-2xl overflow-hidden bg-[var(--bg-elevated)]/50">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] text-[11px] text-[var(--text-muted)] font-bold uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Material</th>
                        <th className="py-2.5 px-3 text-center">Required Qty</th>
                        <th className="py-2.5 px-3 text-center">In Store Stock</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                        <th className="py-2.5 px-3 text-right">Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-primary)]">
                      {showRunBatchModal.materials.map((mat, i) => {
                        const item = data.items.find((it) => it.id === mat.itemId);
                        const curStock = Number(item?.currentStock || 0);
                        const scale = runBatchOutputQty / (showRunBatchModal.outputQuantity || 1);
                        const waste = Number(mat.wastePercentage) || 0;
                        const reqQty = (Number(mat.quantityPerUnit) || 0) * scale * (1 + waste / 100);
                        const rate = Number(mat.unitCost) || Number(item?.purchasePrice) || 0;
                        const lineCost = reqQty * rate;
                        const isShortage = curStock < reqQty;

                        return (
                          <tr key={i} className="hover:bg-[var(--bg-hover)]">
                            <td className="py-2 px-3 font-semibold text-[var(--text-primary)]">
                              <div>{mat.itemName}</div>
                              {waste > 0 && (
                                <span className="text-[10px] text-amber-500 font-normal">
                                  Includes {waste}% scrap allowance
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center font-mono font-bold tabular-nums text-[var(--text-primary)]">
                              {reqQty.toFixed(3)} {mat.unit}
                            </td>
                            <td className="py-2 px-3 text-center font-mono tabular-nums text-[var(--text-secondary)]">
                              {curStock} {mat.unit}
                            </td>
                            <td className="py-2 px-3 text-center">
                              {isShortage ? (
                                <span className="hv-pill-amber border text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Deficit</span>
                                </span>
                              ) : (
                                <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                                  <Check className="w-3 h-3" />
                                  <span>Available</span>
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-[var(--text-primary)]">
                              {formatCurrency(lineCost, data.company.currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Additional Manufacturing Expenses (Labour, Electricity, Packaging, Other Overheads) */}
              <div className="p-3.5 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-elevated)]/40 space-y-3">
                <div className="font-bold text-xs text-[var(--text-primary)]">
                  {isHindi
                    ? 'अतिरिक्त विनिर्माण व्यय (Additional Batch Expenses — कुल ₹)'
                    : 'Additional Manufacturing Expenses (Batch Total ₹)'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'मजदूरी (Labour)' : 'Labour Cost (₹)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={runBatchLabourCostTotal || ''}
                      onChange={(e) => setRunBatchLabourCostTotal(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0.00"
                      className="w-full hv-input px-2.5 py-2 rounded-xl border border-[var(--border-subtle)] font-mono font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'बिजली (Electricity)' : 'Electricity (₹)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={runBatchElectricityCostTotal || ''}
                      onChange={(e) => setRunBatchElectricityCostTotal(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0.00"
                      className="w-full hv-input px-2.5 py-2 rounded-xl border border-[var(--border-subtle)] font-mono font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'पैकेजिंग (Packaging)' : 'Packaging (₹)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={runBatchPackagingCostTotal || ''}
                      onChange={(e) => setRunBatchPackagingCostTotal(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0.00"
                      className="w-full hv-input px-2.5 py-2 rounded-xl border border-[var(--border-subtle)] font-mono font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'अन्य व्यय (Other)' : 'Other Overheads (₹)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={runBatchOtherOverheadTotal || ''}
                      onChange={(e) => setRunBatchOtherOverheadTotal(Math.max(0, parseFloat(e.target.value) || 0))}
                      placeholder="0.00"
                      className="w-full hv-input px-2.5 py-2 rounded-xl border border-[var(--border-subtle)] font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'बैच नोट्स / टिप्पणी (वैकल्पिक)' : 'Batch Notes / Shift Reference (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={runBatchNotes}
                    onChange={(e) => setRunBatchNotes(e.target.value)}
                    placeholder={isHindi ? 'उदा. डे शिफ्ट #1 - क्वालिटी चेक पास' : 'e.g. Day shift #1 - QA inspected'}
                    className="w-full hv-input px-3 py-1.5 rounded-xl border border-[var(--border-subtle)] text-xs"
                  />
                </div>
              </div>

              {/* Total Calculation summary */}
              {(() => {
                const scale = runBatchOutputQty / (showRunBatchModal.outputQuantity || 1);
                const totalRaw = showRunBatchModal.materials.reduce((acc, m) => {
                  const item = data.items.find((it) => it.id === m.itemId);
                  const w = Number(m.wastePercentage) || 0;
                  const req = (Number(m.quantityPerUnit) || 0) * scale * (1 + w / 100);
                  const rate = Number(m.unitCost) || Number(item?.purchasePrice) || 0;
                  return acc + req * rate;
                }, 0);
                const additionalTotal =
                  (Number(runBatchLabourCostTotal) || 0) +
                  (Number(runBatchElectricityCostTotal) || 0) +
                  (Number(runBatchPackagingCostTotal) || 0) +
                  (Number(runBatchOtherOverheadTotal) || 0);
                const grandTotal = totalRaw + additionalTotal;
                const unitCost = grandTotal / (runBatchOutputQty || 1);

                return (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-4">
                      <div>
                        <span className="text-[10px] text-[var(--text-muted)] uppercase font-bold block">
                          Raw Material Cost
                        </span>
                        <span className="text-sm font-mono font-bold tabular-nums text-[var(--text-primary)]">
                          {formatCurrency(totalRaw, data.company.currency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--text-muted)] uppercase font-bold block">
                          Additional Expenses
                        </span>
                        <span className="text-sm font-mono font-bold tabular-nums text-[var(--text-primary)]">
                          {formatCurrency(additionalTotal, data.company.currency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--text-muted)] uppercase font-bold block">
                          Total Batch Cost
                        </span>
                        <span className="text-base font-mono font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(grandTotal, data.company.currency)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-[var(--text-muted)] uppercase font-bold block">
                        Effective Unit Cost
                      </span>
                      <span className="text-base font-mono font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(unitCost, data.company.currency)} / {showRunBatchModal.unit}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="px-6 py-4 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setShowRunBatchModal(null)}
                className="px-4 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-bold text-xs text-[var(--text-primary)] cursor-pointer"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleExecuteProductionBatch}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs shadow-lg flex items-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isHindi ? 'बैच उत्पादन पूर्ण करें (Deduct Stock & Produce)' : 'Confirm & Complete Batch'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Production Slip View & Print */}
      {viewingBatchRecord && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fadeIn">
            <div className="hv-elevated px-6 py-4 border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {isHindi ? 'उत्पादन पर्ची (Production Slip)' : 'Production Slip & Material Voucher'}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] font-mono">
                    Batch #{viewingBatchRecord.batchNumber} &bull; {viewingBatchRecord.date}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    printDomElement('hv-production-slip-print', {
                      paperSize: 'A4',
                      title: `Production-${viewingBatchRecord.batchNumber}`,
                    })
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm transition"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isHindi ? 'प्रिंट' : 'Print'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingBatchRecord(null)}
                  className="p-1.5 rounded-xl hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1 text-xs" id="hv-production-slip-print">
              <div className="border border-slate-300 dark:border-slate-700 rounded-2xl p-5 flex flex-col gap-4 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                {/* Header */}
                <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h2 className="text-lg font-black text-slate-900 dark:text-white">
                      {getSafeCompanyDisplayName(data.company)}
                    </h2>
                    {data.company.gstin && (
                      <p className="text-[11px] text-slate-500 font-mono font-bold">
                        GSTIN: {data.company.gstin}
                      </p>
                    )}
                    {data.company.address && (
                      <p className="text-[11px] text-slate-500 max-w-sm">{data.company.address}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-black text-[11px] px-2.5 py-1 rounded-md uppercase tracking-wider inline-block">
                      Production Voucher
                    </span>
                    <p className="text-xs font-mono font-bold mt-1 text-indigo-600 dark:text-indigo-400">
                      #{viewingBatchRecord.batchNumber}
                    </p>
                    <p className="text-[11px] text-slate-500">{viewingBatchRecord.date}</p>
                  </div>
                </div>

                {/* Output item */}
                <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex justify-between items-center">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Finished Good Output
                    </span>
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      {viewingBatchRecord.finishedItemName}
                    </span>
                    {viewingBatchRecord.godownName && (
                      <span className="text-[11px] text-slate-500 block mt-0.5">
                        Target Godown: {viewingBatchRecord.godownName}
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Quantity Produced
                    </span>
                    <span className="font-mono font-black text-base text-emerald-600 dark:text-emerald-400">
                      {viewingBatchRecord.producedQuantity} {viewingBatchRecord.unit}
                    </span>
                  </div>
                </div>

                {/* Consumed Materials Table */}
                <div>
                  <h4 className="font-bold text-xs text-slate-800 dark:text-slate-200 uppercase tracking-wider mb-2">
                    Raw Materials Consumed
                  </h4>
                  <table className="w-full text-left text-xs border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-[10px] uppercase font-bold text-slate-500">
                      <tr>
                        <th className="py-2 px-3">Item</th>
                        <th className="py-2 px-3 text-right">Consumed Qty</th>
                        <th className="py-2 px-3 text-right">Rate</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                      {viewingBatchRecord.consumedMaterials.map((mat, i) => (
                        <tr key={i}>
                          <td className="py-2 px-3 font-medium">{mat.itemName}</td>
                          <td className="py-2 px-3 text-right font-mono">
                            {mat.consumedQty} {mat.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {formatCurrency(mat.rate, data.company.currency)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold">
                            {formatCurrency(mat.amount, data.company.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Cost Summary Box */}
                <div className="border-t border-slate-200 dark:border-slate-800 pt-3 flex flex-col gap-1.5 font-mono text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-400">
                    <span>Raw Material Cost:</span>
                    <span>{formatCurrency(viewingBatchRecord.rawMaterialCost, data.company.currency)}</span>
                  </div>
                  {(viewingBatchRecord.labourCost || 0) > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Labour Cost:</span>
                      <span>{formatCurrency(viewingBatchRecord.labourCost || 0, data.company.currency)}</span>
                    </div>
                  )}
                  {(viewingBatchRecord.electricityCost || 0) > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Electricity Cost:</span>
                      <span>{formatCurrency(viewingBatchRecord.electricityCost || 0, data.company.currency)}</span>
                    </div>
                  )}
                  {(viewingBatchRecord.packagingCost || 0) > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Packaging Cost:</span>
                      <span>{formatCurrency(viewingBatchRecord.packagingCost || 0, data.company.currency)}</span>
                    </div>
                  )}
                  {(viewingBatchRecord.otherOverheadCost || 0) > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>Other Overheads:</span>
                      <span>{formatCurrency(viewingBatchRecord.otherOverheadCost || 0, data.company.currency)}</span>
                    </div>
                  )}
                  {viewingBatchRecord.additionalCost > 0 &&
                    !(viewingBatchRecord.labourCost || viewingBatchRecord.electricityCost || viewingBatchRecord.packagingCost || viewingBatchRecord.otherOverheadCost) && (
                      <div className="flex justify-between text-slate-600 dark:text-slate-400">
                        <span>Direct Labor & Overheads:</span>
                        <span>{formatCurrency(viewingBatchRecord.additionalCost, data.company.currency)}</span>
                      </div>
                    )}
                  <div className="flex justify-between font-black text-sm text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800 pt-1.5">
                    <span>Total Production Cost:</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(viewingBatchRecord.totalProductionCost, data.company.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-xs text-indigo-600 dark:text-indigo-400">
                    <span>Finished Good Cost / Unit:</span>
                    <span>
                      {formatCurrency(viewingBatchRecord.unitCost, data.company.currency)} / {viewingBatchRecord.unit}
                    </span>
                  </div>
                </div>

                {/* Sign-off footer */}
                <div className="grid grid-cols-2 gap-8 pt-8 text-[11px] text-slate-500">
                  <div className="border-t border-slate-300 dark:border-slate-700 pt-1 text-center">
                    Production Supervisor / QA Passed
                  </div>
                  <div className="border-t border-slate-300 dark:border-slate-700 pt-1 text-center">
                    Inventory / Store Incharge Signature
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Delete BOM Recipe Confirmation */}
      {deleteConfirmRecipe && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-md p-6 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-500">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 flex items-center justify-center">
                <Trash2 className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">
                {isHindi ? 'बीओएम रेसिपी हटाएं?' : 'Delete BOM Recipe?'}
              </h3>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {isHindi
                ? `क्या आप वाकई "${deleteConfirmRecipe.name}" रेसिपी को हटाना चाहते हैं?`
                : `Are you sure you want to delete "${deleteConfirmRecipe.name}"? Past production batches will remain intact.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmRecipe(null)}
                className="px-4 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-bold text-xs"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteBomRecipe(deleteConfirmRecipe.id)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold text-xs shadow-md"
              >
                {isHindi ? 'हां, हटाएं' : 'Delete Recipe'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL: Period Stock Movement Drilldown */}
      {periodDrilldownRow && (
        <PeriodStockMovementModal
          row={periodDrilldownRow}
          period={resolvedStockPeriod}
          currency={currency}
          companyName={getSafeCompanyDisplayName(data.company)}
          isHindi={isHindi}
          onClose={() => setPeriodDrilldownRow(null)}
        />
      )}
    </div>
  );
};
