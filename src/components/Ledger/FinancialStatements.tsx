import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  PieChart, 
  Printer, 
  FileSpreadsheet, 
  Scale, 
  TrendingUp, 
  CheckCircle2,
  Building2,
  Boxes,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  ListTree,
  Calendar,
  Globe2,
  Clock,
  ChevronDown,
  ChevronRight,
  Download,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  Activity,
  X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Account, AccountGroup, AppData, CompanyDetails, PurchaseInvoice, SalesInvoice, UserRole, Voucher } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import {
  AccountBalance,
  auditBooksZeroDifference,
  buildStockMovementSummaryMap,
  calculateAccountBalances,
  calculateClosingStock,
  getEffectiveAccountCategory,
  getEffectiveOpeningStock,
  getSignedLedgerAmount,
  isDirectExpenseLedger,
  isDirectRevenueLedger,
  isEffectiveStockOpeningAccount,
  isFixedAssetLedger,
  isNonCurrentLiabilityLedger,
  mergeAccountsWithBalancesMap,
  resolveBalanceSheetSide
} from '../../utils/accounting';
import { printFinancialStatementReport } from '../../utils/printReport';
import { FinancialPrintModal } from './FinancialPrintModal';
import { FinancialDetailModal, FinancialDetailPayload, FinancialGroupLedgerRow } from './FinancialDetailModal';
import { LedgerDrilldownModal } from './LedgerDrilldownModal';
import { CashFlowStatementView } from './CashFlowStatementView';
import { calculateCashFlowStatement, buildCashFlowExcelWorkbook, buildStandaloneCashFlowHtmlDocument } from '../../utils/cashFlow';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';
import {
  buildPrimaryGroupHierarchy,
  buildSubGroupHierarchy,
  computePartyTreeSummaries,
  exportFinancialStatementExcel,
  HierarchyChildNode,
  HierarchySubGroupNode,
} from '../../utils/statementTree';
import { loadAppConfig, saveAppConfig } from '../../utils/appConfig';
import {
  SMART_CONTROL_CENTER_STORAGE_KEY,
  SMART_CONTROL_CENTER_UPDATED_EVENT,
  SmartControlCenterSettings,
  loadSmartControlCenterSettings,
} from '../Common/SmartControlCenterModal';
import {
  ALL_FINANCIAL_YEARS,
  filterAppDataByDateRange,
  filterAppDataByFinancialYear,
  filterAppDataByFYRange,
  getAvailableFinancialYears,
  getCurrentFinancialYearStart,
  getFinancialYearRange,
  getFinancialYearStartForDate,
  normalizeDateISO,
  normalizeFYStartDate
} from '../../utils/fiscalYear';
import {
  buildPeriodicFinancialBreakdown,
  ReportGranularity
} from '../../utils/periodicReports';

interface FinancialStatementsProps {
  data: AppData;
  masterData?: AppData;
  activePeriodLabel?: string;
  isHindi: boolean;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  isEditModalOpen?: boolean;
  onEditInvoice?: (inv: SalesInvoice) => void;
  onEditPurchaseBill?: (pur: PurchaseInvoice) => void;
  onEditVoucher?: (vch: Voucher) => void;
  onUpdateCompany?: (comp: CompanyDetails) => void;
}

export const FinancialStatements: React.FC<FinancialStatementsProps> = ({
  data: activeFyData,
  masterData,
  activePeriodLabel,
  isHindi,
  activeUserRole = 'ADMIN',
  permissions,
  isEditModalOpen = false,
  onEditInvoice,
  onEditPurchaseBill,
  onEditVoucher,
  onUpdateCompany,
}) => {
  const effectiveRole = normalizeUserRole(activeUserRole);
  const perms = permissions || getRolePermissions(effectiveRole);
  const fullSource = masterData || activeFyData;

  const earliestRecordDate = useMemo(() => {
    const dates: string[] = [];
    (fullSource.invoices || []).forEach(i => { if (i.date) dates.push(normalizeDateISO(i.date)); });
    (fullSource.purchaseInvoices || []).forEach(p => { if (p.date) dates.push(normalizeDateISO(p.date)); });
    (fullSource.vouchers || []).forEach(v => { if (v.date) dates.push(normalizeDateISO(v.date)); });
    (fullSource.debitCreditNotes || []).forEach(n => { if (n.date) dates.push(normalizeDateISO(n.date)); });
    const valid = dates.filter(Boolean).sort();
    return valid[0] || fullSource.company.booksBeginningFrom || activeFyData.company.financialYearStart;
  }, [fullSource, activeFyData.company.financialYearStart]);

  const availableFysAsc = useMemo(
    () =>
      getAvailableFinancialYears(fullSource)
        .filter((f) => f.fyStart !== ALL_FINANCIAL_YEARS)
        .slice()
        .sort((a, b) => a.fyStart.localeCompare(b.fyStart)),
    [fullSource]
  );

  const activeFyStartClean =
    activeFyData.company.financialYearStart && activeFyData.company.financialYearStart !== ALL_FINANCIAL_YEARS
      ? activeFyData.company.financialYearStart
      : getCurrentFinancialYearStart();

  // Effective Financial Year where Opening Balances belong (strictly anchored to booksBeginningFrom / financialYearStart or earliest active tx FY)
  const effectiveOpeningFyStart = useMemo(() => {
    const booksBegRaw = fullSource.company?.booksBeginningFrom;
    const booksBegFy = booksBegRaw ? getFinancialYearStartForDate(booksBegRaw) : null;
    const companyFyRaw = fullSource.company?.financialYearStart;
    const companyFyNorm = companyFyRaw ? normalizeFYStartDate(companyFyRaw) : ALL_FINANCIAL_YEARS;
    const baseConfiguredFy =
      booksBegFy ||
      (companyFyNorm !== ALL_FINANCIAL_YEARS ? companyFyNorm : activeFyStartClean);

    const earliestTxFy = availableFysAsc.find((fy) => fy.count > 0)?.fyStart;
    if (earliestTxFy && earliestTxFy < baseConfiguredFy) {
      return earliestTxFy;
    }
    return baseConfiguredFy;
  }, [fullSource.company?.booksBeginningFrom, fullSource.company?.financialYearStart, activeFyStartClean, availableFysAsc]);

  const [periodScope, setPeriodScope] = useState<'ACTIVE_FY' | 'FY_RANGE' | 'CUSTOM_RANGE'>('ACTIVE_FY');
  const [fromFyStart, setFromFyStart] = useState<string>(() => effectiveOpeningFyStart);
  const [toFyStart, setToFyStart] = useState<string>(() => activeFyStartClean);
  const [customFrom, setCustomFrom] = useState<string>(() => earliestRecordDate);
  const [customTo, setCustomTo] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [granularity, setGranularity] = useState<ReportGranularity>('SUMMARY');
  const [expandedPeriodKey, setExpandedPeriodKey] = useState<string | null>(null);
  const [showSettingsPopover, setShowSettingsPopover] = useState<boolean>(false);
  const settingsPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showSettingsPopover) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (settingsPopoverRef.current && !settingsPopoverRef.current.contains(ev.target as Node)) {
        setShowSettingsPopover(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showSettingsPopover]);

  const activeCompanyId = String(activeFyData.company?.id || '').trim();
  const prevCompanyIdRef = useRef<string>(activeCompanyId);

  // Sync default To-FY when active Header FY changes (while keeping user choice if already in FY_RANGE)
  useEffect(() => {
    setToFyStart(activeFyStartClean);
  }, [activeFyStartClean]);

  // Reset report scope, date filters & closing stock drafts when active company changes to prevent cross-company leakage
  useEffect(() => {
    if (prevCompanyIdRef.current !== activeCompanyId) {
      prevCompanyIdRef.current = activeCompanyId;
      setPeriodScope('ACTIVE_FY');
      setFromFyStart(effectiveOpeningFyStart);
      setToFyStart(activeFyStartClean);
      setCustomFrom(earliestRecordDate);
      setCustomTo(new Date().toISOString().split('T')[0]);
      setEditingClosingStock(false);
      setClosingStockDraft(
        fullSource.company?.manualClosingStock !== undefined
          ? String(fullSource.company.manualClosingStock)
          : ''
      );
      setExpandedNodes(new Set());
      setDetailModalPayload(null);
      setDrillAccountTarget(null);
      setTbShowEmptyPriorFys(false);
    }
  }, [activeCompanyId, activeFyStartClean, effectiveOpeningFyStart, earliestRecordDate, fullSource.company?.manualClosingStock]);

  // Smart Control Center Read-Only Display Settings
  const [smartControlSettings, setSmartControlSettings] = useState<SmartControlCenterSettings>(() =>
    loadSmartControlCenterSettings()
  );

  // Trial Balance View Settings
  const [tbShowOpening, setTbShowOpening] = useState<boolean>(true);
  const [tbShowTransactions, setTbShowTransactions] = useState<boolean>(true);
  const [tbShowClosing, setTbShowClosing] = useState<boolean>(true);
  const [tbYearWise, setTbYearWise] = useState<boolean>(false);
  const [tbShowEmptyPriorFys, setTbShowEmptyPriorFys] = useState<boolean>(false);
  const [tbColumnLayout, setTbColumnLayout] = useState<'SPLIT_6COL' | 'TALLY_HYBRID' | 'COMBINED_NET'>('SPLIT_6COL');
  const [tbOptionsOpen, setTbOptionsOpen] = useState<boolean>(false);
  const [tbHideNilAccounts, setTbHideNilAccounts] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem(SMART_CONTROL_CENTER_STORAGE_KEY)) {
      return loadSmartControlCenterSettings().hideZeroBalanceAccountsByDefault;
    }
    return !Boolean(loadAppConfig().showZeroBalanceLedgers);
  });
  const [tbShowCodes, setTbShowCodes] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem(SMART_CONTROL_CENTER_STORAGE_KEY)) {
      return loadSmartControlCenterSettings().showAccountCodes;
    }
    return true;
  });

  const fyRangeResult = useMemo(() => {
    if (periodScope !== 'FY_RANGE') return null;
    return filterAppDataByFYRange(fullSource, fromFyStart, toFyStart);
  }, [periodScope, fullSource, fromFyStart, toFyStart]);

  const [editingClosingStock, setEditingClosingStock] = useState(false);
  const [closingStockDraft, setClosingStockDraft] = useState<string>(() =>
    fullSource.company.manualClosingStock !== undefined ? String(fullSource.company.manualClosingStock) : ''
  );

  const rawPeriodData = useMemo(() => {
    const baseData =
      periodScope === 'FY_RANGE' && fyRangeResult
        ? fyRangeResult.filtered
        : periodScope === 'CUSTOM_RANGE'
          ? filterAppDataByDateRange(fullSource, customFrom || undefined, customTo || undefined)
          : activeFyData;
    if (!activeCompanyId) return baseData;
    const belongsToActive = (rec: any): boolean => {
      if (!rec || typeof rec !== 'object') return true;
      const rid = typeof rec.companyId === 'string' ? rec.companyId.trim() : '';
      return !rid || rid === activeCompanyId;
    };
    return {
      ...baseData,
      invoices: (baseData.invoices || []).filter(belongsToActive),
      purchaseInvoices: (baseData.purchaseInvoices || []).filter(belongsToActive),
      vouchers: (baseData.vouchers || []).filter(belongsToActive),
      debitCreditNotes: (baseData.debitCreditNotes || []).filter(belongsToActive),
      parties: (baseData.parties || []).filter(belongsToActive),
      items: (baseData.items || []).filter(belongsToActive),
      accounts: (baseData.accounts || []).filter(belongsToActive),
    };
  }, [periodScope, fyRangeResult, fullSource, activeFyData, customFrom, customTo, activeCompanyId]);

  const data = rawPeriodData;
  const closingStockStorageKey = `hv_manual_closing_stock_v1_${activeCompanyId || 'default'}`;
  const [localClosingStockOverride, setLocalClosingStockOverride] = useState<{
    companyId: string;
    mode: 'AUTO' | 'MANUAL';
    value?: number;
  } | null>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(closingStockStorageKey) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.mode === 'AUTO' || parsed.mode === 'MANUAL')) {
          return {
            companyId: activeCompanyId || 'default',
            mode: parsed.mode,
            value: typeof parsed.value === 'number' && Number.isFinite(parsed.value) ? parsed.value : undefined,
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });

  useEffect(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(closingStockStorageKey) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.mode === 'AUTO' || parsed.mode === 'MANUAL')) {
          setLocalClosingStockOverride({
            companyId: activeCompanyId || 'default',
            mode: parsed.mode,
            value: typeof parsed.value === 'number' && Number.isFinite(parsed.value) ? parsed.value : undefined,
          });
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setLocalClosingStockOverride(null);
  }, [closingStockStorageKey, activeCompanyId]);

  const autoComputedClosingStock = useMemo(
    () => calculateClosingStock({ ...data, company: { ...data.company, closingStockValuationMode: 'AUTO' } }),
    [data]
  );

  const activeLocalOverride =
    localClosingStockOverride && localClosingStockOverride.companyId === (activeCompanyId || 'default')
      ? localClosingStockOverride
      : null;
  const isManualClosingStock = activeLocalOverride
    ? activeLocalOverride.mode === 'MANUAL'
    : data.company.closingStockValuationMode === 'MANUAL';

  const applyClosingStockSetting = (mode: 'AUTO' | 'MANUAL', manualVal?: number) => {
    const roundedManual =
      mode === 'MANUAL'
        ? Math.round(((manualVal !== undefined && Number.isFinite(manualVal) ? manualVal : autoComputedClosingStock) || 0) * 100) / 100
        : undefined;
    const nextLocal = {
      companyId: activeCompanyId || 'default',
      mode,
      value: roundedManual,
    };
    setLocalClosingStockOverride(nextLocal);
    try {
      window.localStorage.setItem(closingStockStorageKey, JSON.stringify(nextLocal));
    } catch {
      // ignore storage errors
    }
    if (onUpdateCompany) {
      const targetCompany = fullSource.company;
      const nextComp: CompanyDetails = {
        ...targetCompany,
        closingStockValuationMode: mode,
        manualClosingStock: mode === 'MANUAL' ? roundedManual : targetCompany.manualClosingStock,
      };
      onUpdateCompany(nextComp);
    }
  };

  const statementPeriodLabel = useMemo(() => {
    if (periodScope === 'FY_RANGE' && fyRangeResult) {
      return `${fyRangeResult.rangeLabel} (${fyRangeResult.displayRange})`;
    }
    if (periodScope === 'CUSTOM_RANGE') {
      return `${customFrom || 'Beginning'} → ${customTo || 'Present'}`;
    }
    if (activePeriodLabel) {
      return activePeriodLabel;
    }
    const r = getFinancialYearRange(activeFyData.company.financialYearStart);
    return `${r.label} (${r.displayRange})`;
  }, [periodScope, fyRangeResult, customFrom, customTo, activePeriodLabel, activeFyData.company.financialYearStart]);

  const currency = data.company.currency;
  const [activeReport, setActiveReport] = useState<'TRADING_PL' | 'BS' | 'TB' | 'CASH_FLOW' | 'SCH34' | 'SCH3_VERTICAL'>('TRADING_PL');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [detailModalPayload, setDetailModalPayload] = useState<FinancialDetailPayload | null>(null);
  const [drillAccountTarget, setDrillAccountTarget] = useState<{ id?: string; name?: string; preferredKind?: 'ACCOUNT' | 'PARTY' } | null>(null);
  const [viewMode, setViewMode] = useState<'condensed' | 'detailed'>(() => {
    return loadAppConfig().defaultFinancialReportMode || 'condensed';
  });
  const [showZeroBalanceLedgers, setShowZeroBalanceLedgers] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.localStorage.getItem(SMART_CONTROL_CENTER_STORAGE_KEY)) {
      return !loadSmartControlCenterSettings().hideZeroBalanceAccountsByDefault;
    }
    return Boolean(loadAppConfig().showZeroBalanceLedgers);
  });
  useEffect(() => {
    setTbHideNilAccounts(!showZeroBalanceLedgers);
  }, [showZeroBalanceLedgers]);
  useEffect(() => {
    const syncSmartSettings = () => {
      const next = loadSmartControlCenterSettings();
      setSmartControlSettings(next);
      setTbHideNilAccounts(next.hideZeroBalanceAccountsByDefault);
      setShowZeroBalanceLedgers(!next.hideZeroBalanceAccountsByDefault);
      setTbShowCodes(next.showAccountCodes);
    };
    window.addEventListener(SMART_CONTROL_CENTER_UPDATED_EVENT, syncSmartSettings);
    window.addEventListener('storage', syncSmartSettings);
    return () => {
      window.removeEventListener(SMART_CONTROL_CENTER_UPDATED_EVENT, syncSmartSettings);
      window.removeEventListener('storage', syncSmartSettings);
    };
  }, []);
  const [showReportSettings, setShowReportSettings] = useState<boolean>(false);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(() => new Set<string>());
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const allExpandableKeysRef = useRef<string[]>([]);

  const isNodeExpanded = (nodeKey: string): boolean => expandedNodes.has(nodeKey);

  const toggleTreeNode = (nodeKey: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeKey)) {
        next.delete(nodeKey);
      } else {
        next.add(nodeKey);
      }
      return next;
    });
  };

  const activeReportTitle = useMemo(() => {
    if (activeReport === 'BS') return isHindi ? 'बैलेंस शीट (Balance Sheet)' : 'Balance Sheet';
    if (activeReport === 'TB') return isHindi ? 'ट्रायल बैलेंस (Trial Balance)' : 'Standard Trial Balance';
    if (activeReport === 'CASH_FLOW') return isHindi ? 'कैश फ्लो विवरण (AS-3 Cash Flow Statement)' : 'Cash Flow Statement (AS-3)';
    if (activeReport === 'SCH34') return 'Schedule III / IV Disclosures';
    if (activeReport === 'SCH3_VERTICAL') return 'Schedule-III Vertical Corporate Format (CY vs PY)';
    return isHindi ? 'व्यापारिक व लाभ-हानि खाता (Trading & P&L)' : 'Trading & Profit Loss A/c';
  }, [activeReport, isHindi]);

  // Alt+F1 Condensed/Detailed + F11/Alt+F Full-Screen + Alt+1..4 Sub-Tabs + F2 Cycle Period + Escape
  useEffect(() => {
    const reportTabsOrder: Array<'TRADING_PL' | 'BS' | 'TB' | 'CASH_FLOW' | 'SCH34' | 'SCH3_VERTICAL'> = ['TRADING_PL', 'BS', 'TB', 'CASH_FLOW', 'SCH34', 'SCH3_VERTICAL'];
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditModalOpen) return;
      if (e.altKey && (e.key === 'F1' || e.code === 'F1')) {
        e.preventDefault();
        setViewMode((prev) => {
          const next = prev === 'condensed' ? 'detailed' : 'condensed';
          setExpandedNodes(next === 'detailed' ? new Set(allExpandableKeysRef.current) : new Set());
          return next;
        });
      } else if (!e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key === 'F11') {
        e.preventDefault();
        setIsFullScreen((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (showSettingsPopover) {
          e.preventDefault();
          setShowSettingsPopover(false);
        } else if (showReportSettings) {
          e.preventDefault();
          setShowReportSettings(false);
        } else if (showPrintModal) {
          e.preventDefault();
          setShowPrintModal(false);
        } else if (isFullScreen && !detailModalPayload && !drillAccountTarget) {
          e.preventDefault();
          setIsFullScreen(false);
        }
      }
    };
    const handleSubTab = (ev: Event) => {
      const idx = (ev as CustomEvent<{ index: number }>).detail?.index;
      if (typeof idx === 'number' && idx >= 1 && idx <= reportTabsOrder.length) {
        setActiveReport(reportTabsOrder[idx - 1]);
      }
    };
    const handleOpenPeriod = () => {
      setPeriodScope((prev) => (prev === 'ACTIVE_FY' ? 'FY_RANGE' : prev === 'FY_RANGE' ? 'CUSTOM_RANGE' : 'ACTIVE_FY'));
    };
    const handleToggleFullScreen = () => {
      setIsFullScreen((prev) => !prev);
    };
    const handleAppEscape = () => {
      if (isEditModalOpen) return;
      if (showPrintModal) {
        setShowPrintModal(false);
      } else if (isFullScreen && !detailModalPayload && !drillAccountTarget) {
        setIsFullScreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('hisabveda:subtab', handleSubTab);
    window.addEventListener('hisabveda:open-period', handleOpenPeriod);
    window.addEventListener('hisabveda:toggle-fullscreen', handleToggleFullScreen);
    window.addEventListener('hisabveda:escape', handleAppEscape);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('hisabveda:subtab', handleSubTab);
      window.removeEventListener('hisabveda:open-period', handleOpenPeriod);
      window.removeEventListener('hisabveda:toggle-fullscreen', handleToggleFullScreen);
      window.removeEventListener('hisabveda:escape', handleAppEscape);
    };
  }, [showPrintModal, showReportSettings, showSettingsPopover, isEditModalOpen, isFullScreen, detailModalPayload, drillAccountTarget]);

  const balancesMap = useMemo<Map<string, AccountBalance>>(() => calculateAccountBalances(data), [data]);
  const allMergedAccounts = useMemo(() => mergeAccountsWithBalancesMap(data, balancesMap), [data, balancesMap]);

  // Tally-style helper: detect tax/statutory ledgers so Net DR balances go to Current Assets (Tax Credits)
  // and only Net CR balances stay under Current Liabilities -> Duties & Taxes.
  const isTaxOrStatutoryLedger = (acc: Account, groups?: AccountGroup[]): boolean => {
    if (!acc) return false;
    const cat = getEffectiveAccountCategory(acc, groups);
    if (cat !== 'ASSET' && cat !== 'LIABILITY') return false;
    let groupNames = '';
    if (groups && acc.parentGroupId) {
      const g = groups.find((grp) => grp.id === acc.parentGroupId);
      if (g) groupNames = `${g.name || ''} ${g.category || ''}`;
    }
    const text = `${acc.name || ''} ${acc.mainGroup || ''} ${acc.subCategory || ''} ${groupNames}`.toLowerCase();
    return /\b(duties|taxes|gst|cgst|sgst|igst|utgst|cess|tds|tcs|itc|vat|excise|customs|electronic credit|input tax|advance tax|tax credit)\b/.test(text);
  };

  const resolveTallyBsSide = (
    acc: Account,
    bal: AccountBalance | undefined,
    groups?: AccountGroup[]
  ): 'ASSET' | 'LIABILITY' | 'EQUITY' | null => {
    if (isTaxOrStatutoryLedger(acc, groups)) {
      const bType = bal ? bal.balanceType : acc.balanceType;
      const net = bal ? bal.netBalance : Math.abs(Number(acc.openingBalance) || 0);
      if (net > 0.005) {
        return bType === 'DR' ? 'ASSET' : 'LIABILITY';
      }
    }
    return resolveBalanceSheetSide(acc, bal, groups);
  };

  // Detect explicit "Closing Stock" ledger balance if item-level WAC valuation is zero
  const closingStockLedgerInfo = useMemo(() => {
    const closingAcc = allMergedAccounts.find((a) => {
      if (a.isGroup) return false;
      const nm = (a.name || '').toLowerCase().trim();
      return nm === 'closing stock' || nm === 'closing inventory';
    });
    if (!closingAcc) return { id: null as string | null, amount: 0 };
    const bal = balancesMap.get(closingAcc.id);
    const amt = bal
      ? (bal.balanceType === 'DR' ? bal.netBalance : -bal.netBalance)
      : (closingAcc.balanceType === 'DR' ? (Number(closingAcc.openingBalance) || 0) : 0);
    return {
      id: closingAcc.id,
      amount: Math.round(Math.max(0, amt) * 100) / 100,
    };
  }, [allMergedAccounts, balancesMap]);

  const effectiveAutoClosingStock = useMemo(() => {
    if (autoComputedClosingStock > 0.005) return autoComputedClosingStock;
    if (closingStockLedgerInfo.amount > 0.005) return closingStockLedgerInfo.amount;
    return autoComputedClosingStock;
  }, [autoComputedClosingStock, closingStockLedgerInfo.amount]);

  const closingStock = useMemo(() => {
    if (isManualClosingStock) {
      if (activeLocalOverride && typeof activeLocalOverride.value === 'number' && Number.isFinite(activeLocalOverride.value)) {
        return Math.round(activeLocalOverride.value * 100) / 100;
      }
      if (typeof data.company?.manualClosingStock === 'number' && Number.isFinite(data.company.manualClosingStock)) {
        return Math.round(data.company.manualClosingStock * 100) / 100;
      }
    }
    return effectiveAutoClosingStock;
  }, [isManualClosingStock, activeLocalOverride, data.company?.manualClosingStock, effectiveAutoClosingStock]);

  const openingStock = useMemo(() => getEffectiveOpeningStock(data), [data]);
  const zeroDiffAudit = useMemo(
    () => auditBooksZeroDifference(data, { balancesMap, closingStock }),
    [data, balancesMap, closingStock]
  );

  const effCatOf = (acc: Account) => getEffectiveAccountCategory(acc, data.accountGroups);

  // Memoize Group classifications and Trading / P&L summaries so toggles (viewMode, fullScreen, accordions) are instant
  const {
    assetAccounts,
    liabilityAccounts,
    equityAccounts,
    salesAccounts,
    indirectRevenueAccounts,
    directExpenseAccounts,
    indirectExpenseAccounts,
    totalSalesRevenue,
    totalDirectExpenses,
    totalTradingDebit,
    totalTradingCredit,
    grossProfit,
    totalIndirectIncome,
    totalIndirectExpenses,
    totalPlCredits,
    totalPlDebits,
    netProfit,
  } = useMemo(() => {
    const groups = data.accountGroups;
    const catOf = (a: Account) => getEffectiveAccountCategory(a, groups);
    const assets: Account[] = [];
    const liabs: Account[] = [];
    const equities: Account[] = [];
    const revs: Account[] = [];
    const exps: Account[] = [];

    for (const a of allMergedAccounts) {
      const cat = catOf(a);
      if (cat === 'REVENUE') {
        revs.push(a);
      } else if (cat === 'EXPENSE') {
        exps.push(a);
      } else {
        const bsSide = resolveTallyBsSide(a, balancesMap.get(a.id), groups);
        if (bsSide === 'ASSET') assets.push(a);
        else if (bsSide === 'LIABILITY') liabs.push(a);
        else if (bsSide === 'EQUITY') equities.push(a);
      }
    }

    const sales: Account[] = [];
    const indRev: Account[] = [];
    for (const a of revs) {
      if (isDirectRevenueLedger(a, groups)) sales.push(a);
      else indRev.push(a);
    }

    const isPurchaseAcc = (a: Account) =>
      `${a.mainGroup || ''} ${a.subCategory || ''} ${a.name || ''}`.toLowerCase().includes('purchase');
    const dirExp: Account[] = [];
    const indExp: Account[] = [];
    for (const a of exps) {
      if (isDirectExpenseLedger(a, groups)) dirExp.push(a);
      else indExp.push(a);
    }
    dirExp.sort((a, b) => (isPurchaseAcc(a) ? 0 : 1) - (isPurchaseAcc(b) ? 0 : 1));

    let salesRev = 0;
    for (const acc of sales) {
      salesRev += getSignedLedgerAmount(balancesMap.get(acc.id), catOf(acc));
    }
    let dirExpTotal = 0;
    for (const acc of dirExp) {
      dirExpTotal += getSignedLedgerAmount(balancesMap.get(acc.id), catOf(acc));
    }
    const trDr = openingStock + dirExpTotal;
    const trCr = salesRev + closingStock;
    const gp = trCr - trDr;

    let indIncTotal = 0;
    for (const acc of indRev) {
      indIncTotal += getSignedLedgerAmount(balancesMap.get(acc.id), catOf(acc));
    }
    let indExpTotal = 0;
    for (const acc of indExp) {
      indExpTotal += getSignedLedgerAmount(balancesMap.get(acc.id), catOf(acc));
    }
    const plCr = (gp > 0 ? gp : 0) + indIncTotal;
    const plDr = (gp < 0 ? Math.abs(gp) : 0) + indExpTotal;
    const np = plCr - plDr;

    return {
      assetAccounts: assets,
      liabilityAccounts: liabs,
      equityAccounts: equities,
      salesAccounts: sales,
      indirectRevenueAccounts: indRev,
      directExpenseAccounts: dirExp,
      indirectExpenseAccounts: indExp,
      totalSalesRevenue: salesRev,
      totalDirectExpenses: dirExpTotal,
      totalTradingDebit: trDr,
      totalTradingCredit: trCr,
      grossProfit: gp,
      totalIndirectIncome: indIncTotal,
      totalIndirectExpenses: indExpTotal,
      totalPlCredits: plCr,
      totalPlDebits: plDr,
      netProfit: np,
    };
  }, [allMergedAccounts, balancesMap, openingStock, closingStock, data.accountGroups]);

  const buildDetailRows = (accs: Account[]): FinancialGroupLedgerRow[] =>
    accs
      .map((acc) => {
        const bal = balancesMap.get(acc.id);
        const openingDr = acc.balanceType === 'DR' ? (acc.openingBalance || 0) : 0;
        const openingCr = acc.balanceType === 'CR' ? (acc.openingBalance || 0) : 0;
        const periodDr = bal ? Math.max(0, Math.round((bal.debit - openingDr) * 100) / 100) : 0;
        const periodCr = bal ? Math.max(0, Math.round((bal.credit - openingCr) * 100) / 100) : 0;
        const closingDr = bal && bal.balanceType === 'DR' ? bal.netBalance : 0;
        const closingCr = bal && bal.balanceType === 'CR' ? bal.netBalance : 0;
        const effectiveSide = resolveTallyBsSide(acc, bal, data.accountGroups) || effCatOf(acc);
        const signedAmount = getSignedLedgerAmount(bal, effectiveSide);
        return {
          account: acc,
          openingDr,
          openingCr,
          periodDr,
          periodCr,
          closingDr,
          closingCr,
          signedAmount,
        };
      })
      .filter((r) => Math.abs(r.openingDr) > 0.005 || Math.abs(r.openingCr) > 0.005 || Math.abs(r.periodDr) > 0.005 || Math.abs(r.periodCr) > 0.005 || Math.abs(r.signedAmount) > 0.005);

  const openGroupDrilldown = (
    title: string,
    accs: Account[],
    opts?: { subtitle?: string; formulaHint?: string; metricLabel?: string; metricValue?: number }
  ) => {
    setDetailModalPayload({
      kind: 'GROUP_LEDGERS',
      title,
      subtitle: opts?.subtitle || statementPeriodLabel,
      formulaHint: opts?.formulaHint,
      metricLabel: opts?.metricLabel,
      metricValue: opts?.metricValue,
      accounts: buildDetailRows(accs),
    });
  };

  const openAccountStatement = (acc: Account) => {
    setDrillAccountTarget({ id: acc.id, name: acc.name, preferredKind: 'ACCOUNT' });
  };

  // 3. TRIAL BALANCE BREAKDOWNS (Opening, Transactions, Closing, Condensed Groups)
  const allBalancesList = useMemo<AccountBalance[]>(() => Array.from<AccountBalance>(balancesMap.values()), [balancesMap]);

  const tbAccountEntries = useMemo(() => {
    return allBalancesList
      .map(bal => {
        if (!bal) return null;
        const acc = bal.account;
        const openingDr = acc.balanceType === 'DR' ? (acc.openingBalance || 0) : 0;
        const openingCr = acc.balanceType === 'CR' ? (acc.openingBalance || 0) : 0;
        const txDebit = Math.max(0, Math.round((bal.debit - openingDr) * 100) / 100);
        const txCredit = Math.max(0, Math.round((bal.credit - openingCr) * 100) / 100);
        const closingDr = bal.balanceType === 'DR' ? bal.netBalance : 0;
        const closingCr = bal.balanceType === 'CR' ? bal.netBalance : 0;
        const hasActivity =
          !tbHideNilAccounts ||
          openingDr > 0.001 ||
          openingCr > 0.001 ||
          txDebit > 0.001 ||
          txCredit > 0.001 ||
          closingDr > 0.001 ||
          closingCr > 0.001;
        if (!hasActivity) return null;
        return { account: acc, bal, openingDr, openingCr, txDebit, txCredit, closingDr, closingCr };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [allBalancesList, tbHideNilAccounts]);

  const tbColumnTotals = useMemo(() => {
    return tbAccountEntries.reduce(
      (acc, e) => ({
        openingDr: acc.openingDr + e.openingDr,
        openingCr: acc.openingCr + e.openingCr,
        txDebit: acc.txDebit + e.txDebit,
        txCredit: acc.txCredit + e.txCredit,
        closingDr: acc.closingDr + e.closingDr,
        closingCr: acc.closingCr + e.closingCr
      }),
      { openingDr: 0, openingCr: 0, txDebit: 0, txCredit: 0, closingDr: 0, closingCr: 0 }
    );
  }, [tbAccountEntries]);

  const totalTbDebit = tbColumnTotals.closingDr;
  const totalTbCredit = tbColumnTotals.closingCr;

  // 4. BALANCE SHEET TOTALS (Signed by Tally-style BS side — Net DR Tax Credits on Assets side)
  const {
    fixedAssetsTotal,
    otherAssetsTotal,
    debitTaxTotal,
    nonTaxCurrentAssetsTotal,
    fixedAssetAccounts,
    otherAssetAccounts,
    debitTaxAccounts,
    nonTaxCurrentAssetAccounts,
    totalAssetsCalculated,
    totalCapitalEquity,
    nonCurrentLiabTotal,
    currentLiabTotal,
    nonCurrentLiabAccounts,
    currentLiabAccounts,
    currentAssetsTotal,
  } = useMemo(() => {
    const groups = data.accountGroups;
    const catOf = (a: Account) => getEffectiveAccountCategory(a, groups);
    const bsSideOf = (a: Account) => resolveTallyBsSide(a, balancesMap.get(a.id), groups) || catOf(a);
    const invAcc = (data.accounts || []).find((a) => a.id === 'acc_inventory');
    const hasExplicitInvAccOpening = Boolean(invAcc && (invAcc.openingBalance || 0) !== 0);
    let fixedTot = 0;
    let otherTot = 0;
    let taxDrTot = 0;
    let nonTaxCurrTot = 0;
    const fixedAccs: Account[] = [];
    const otherAccs: Account[] = [];
    const taxDrAccs: Account[] = [];
    const nonTaxCurrAccs: Account[] = [];
    for (const acc of assetAccounts) {
      if (isEffectiveStockOpeningAccount(acc, data, hasExplicitInvAccOpening)) continue;
      // Avoid double-counting an explicit "Closing Stock" ledger when its value is already in `closingStock`
      if (closingStockLedgerInfo.id && acc.id === closingStockLedgerInfo.id) continue;
      const bal = balancesMap.get(acc.id);
      const isDrTax = isTaxOrStatutoryLedger(acc, groups);
      const amt = isDrTax
        ? (bal ? (bal.balanceType === 'DR' ? bal.netBalance : -bal.netBalance) : (acc.balanceType === 'DR' ? (Number(acc.openingBalance) || 0) : -(Number(acc.openingBalance) || 0)))
        : getSignedLedgerAmount(bal, bsSideOf(acc));
      if (isFixedAssetLedger(acc, groups) && !isDrTax) {
        fixedTot += amt;
        fixedAccs.push(acc);
      } else {
        otherTot += amt;
        otherAccs.push(acc);
        if (isDrTax && Math.abs(amt) > 0.005) {
          taxDrTot += amt;
          taxDrAccs.push(acc);
        } else {
          nonTaxCurrTot += amt;
          nonTaxCurrAccs.push(acc);
        }
      }
    }

    const totalAssets = fixedTot + otherTot + closingStock;

    let totalCapEq = 0;
    for (const bal of allBalancesList) {
      if (catOf(bal.account) === 'EQUITY') {
        totalCapEq += getSignedLedgerAmount(bal, 'EQUITY');
      }
    }

    let nonCurrLiab = 0;
    let currLiab = 0;
    const nonCurrLiabAccs: Account[] = [];
    const currLiabAccs: Account[] = [];
    for (const acc of liabilityAccounts) {
      const bal = balancesMap.get(acc.id);
      const amt = getSignedLedgerAmount(bal, bsSideOf(acc));
      if (isNonCurrentLiabilityLedger(acc, groups)) {
        nonCurrLiab += amt;
        nonCurrLiabAccs.push(acc);
      } else {
        currLiab += amt;
        currLiabAccs.push(acc);
      }
    }

    return {
      fixedAssetsTotal: fixedTot,
      otherAssetsTotal: otherTot,
      debitTaxTotal: taxDrTot,
      nonTaxCurrentAssetsTotal: nonTaxCurrTot,
      fixedAssetAccounts: fixedAccs,
      otherAssetAccounts: otherAccs,
      debitTaxAccounts: taxDrAccs,
      nonTaxCurrentAssetAccounts: nonTaxCurrAccs,
      totalAssetsCalculated: totalAssets,
      totalCapitalEquity: totalCapEq,
      nonCurrentLiabTotal: nonCurrLiab,
      currentLiabTotal: currLiab,
      nonCurrentLiabAccounts: nonCurrLiabAccs,
      currentLiabAccounts: currLiabAccs,
      currentAssetsTotal: otherTot,
    };
  }, [assetAccounts, liabilityAccounts, allBalancesList, balancesMap, closingStock, closingStockLedgerInfo.id, data]);

  // Multi-Level Tally Tree Hierarchies (Group -> Sub-Group -> Parent Ledger -> Sub-Ledger / Party)
  const partyTreeMap = useMemo(() => computePartyTreeSummaries(data), [data]);

  const directExpTree = useMemo(
    () => buildSubGroupHierarchy(directExpenseAccounts, data, balancesMap, partyTreeMap, { primaryGroupLabel: 'Direct Expenses & Purchases', includeZero: showZeroBalanceLedgers }),
    [directExpenseAccounts, data, balancesMap, partyTreeMap, showZeroBalanceLedgers]
  );
  const salesTree = useMemo(
    () => buildSubGroupHierarchy(salesAccounts, data, balancesMap, partyTreeMap, { primaryGroupLabel: 'Sales & Direct Revenues', includeZero: showZeroBalanceLedgers }),
    [salesAccounts, data, balancesMap, partyTreeMap, showZeroBalanceLedgers]
  );
  const indirectExpTree = useMemo(
    () => buildSubGroupHierarchy(indirectExpenseAccounts, data, balancesMap, partyTreeMap, { primaryGroupLabel: 'Indirect Operating Expenses', includeZero: showZeroBalanceLedgers }),
    [indirectExpenseAccounts, data, balancesMap, partyTreeMap, showZeroBalanceLedgers]
  );
  const indirectRevTree = useMemo(
    () => buildSubGroupHierarchy(indirectRevenueAccounts, data, balancesMap, partyTreeMap, { primaryGroupLabel: 'Indirect Incomes & Gains', includeZero: showZeroBalanceLedgers }),
    [indirectRevenueAccounts, data, balancesMap, partyTreeMap, showZeroBalanceLedgers]
  );

  const equityTree = useMemo(
    () => buildSubGroupHierarchy(equityAccounts, data, balancesMap, partyTreeMap, { primaryGroupLabel: 'Capital & Equity Accounts', includeZero: showZeroBalanceLedgers, balanceSheetMode: true }),
    [equityAccounts, data, balancesMap, partyTreeMap, showZeroBalanceLedgers]
  );
  const nonCurrentLiabTree = useMemo(
    () => buildSubGroupHierarchy(nonCurrentLiabAccounts, data, balancesMap, partyTreeMap, { primaryGroupLabel: 'Non-Current Liabilities', includeZero: showZeroBalanceLedgers, balanceSheetMode: true }),
    [nonCurrentLiabAccounts, data, balancesMap, partyTreeMap, showZeroBalanceLedgers]
  );
  const currentLiabTree = useMemo(
    () => buildSubGroupHierarchy(currentLiabAccounts, data, balancesMap, partyTreeMap, { primaryGroupLabel: 'Current Liabilities & Payables', includeZero: showZeroBalanceLedgers, balanceSheetMode: true }),
    [currentLiabAccounts, data, balancesMap, partyTreeMap, showZeroBalanceLedgers]
  );
  const fixedAssetTree = useMemo(
    () => buildSubGroupHierarchy(fixedAssetAccounts, data, balancesMap, partyTreeMap, { primaryGroupLabel: 'Non-Current / Fixed Assets', includeZero: showZeroBalanceLedgers, balanceSheetMode: true }),
    [fixedAssetAccounts, data, balancesMap, partyTreeMap, showZeroBalanceLedgers]
  );
  const currentAssetTree = useMemo(
    () => buildSubGroupHierarchy(nonTaxCurrentAssetAccounts, data, balancesMap, partyTreeMap, { primaryGroupLabel: 'Current Assets & Receivables', includeZero: showZeroBalanceLedgers, balanceSheetMode: true }),
    [nonTaxCurrentAssetAccounts, data, balancesMap, partyTreeMap, showZeroBalanceLedgers]
  );
  const tbPrimaryTree = useMemo(
    () => buildPrimaryGroupHierarchy(allMergedAccounts, data, balancesMap, partyTreeMap, { includeZero: !tbHideNilAccounts }),
    [allMergedAccounts, data, balancesMap, partyTreeMap, tbHideNilAccounts]
  );

  // Category -> Item Closing Stock Valuation Breakdown (exact sync with Trading A/c & Balance Sheet)
  const closingStockCategoryBreakdown = useMemo(() => {
    const movementMap = buildStockMovementSummaryMap(data);
    const byCat = new Map<string, {
      id: string;
      name: string;
      totalQty: number;
      totalValue: number;
      items: Array<{
        id: string;
        name: string;
        unit: string;
        closingQty: number;
        avgRate: number;
        closingValue: number;
      }>;
    }>();

    let itemsTotal = 0;
    movementMap.forEach((row) => {
      if (Math.abs(row.closingValue) <= 0.005 && Math.abs(row.closingQty) <= 0.0001) return;
      const catName = (row.category || 'Primary / Uncategorized').trim() || 'Primary / Uncategorized';
      const catId = catName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'primary';
      const existing = byCat.get(catId) || {
        id: catId,
        name: catName,
        totalQty: 0,
        totalValue: 0,
        items: [],
      };
      existing.totalQty += row.closingQty;
      existing.totalValue = Math.round((existing.totalValue + row.closingValue) * 100) / 100;
      existing.items.push({
        id: row.item.id,
        name: row.item.name,
        unit: row.unit || 'PCS',
        closingQty: row.closingQty,
        avgRate: row.avgRate,
        closingValue: row.closingValue,
      });
      byCat.set(catId, existing);
      itemsTotal += row.closingValue;
    });

    itemsTotal = Math.round(itemsTotal * 100) / 100;
    const categories = Array.from(byCat.values())
      .map((cat) => ({
        ...cat,
        items: cat.items.slice().sort((a, b) => Math.abs(b.closingValue) - Math.abs(a.closingValue)),
      }))
      .sort((a, b) => Math.abs(b.totalValue) - Math.abs(a.totalValue));

    const adjustmentAmount = Math.round((closingStock - itemsTotal) * 100) / 100;
    const totalItemCount = categories.reduce((sum, c) => sum + c.items.length, 0);

    return {
      categories,
      itemsTotal,
      adjustmentAmount,
      totalItemCount,
    };
  }, [data, closingStock]);

  // Unified list of ALL expandable node keys across all 4 levels (BS, P&L, and TB)
  const allExpandableNodeKeys = useMemo(() => {
    const keys: string[] = [
      'pg_direct_exp',
      'pg_sales_rev',
      'pg_indirect_exp',
      'pg_indirect_rev',
      'pg_equity',
      'pg_noncurr_liab',
      'pg_curr_liab',
      'pg_fixed_assets',
      'pg_curr_assets',
      'pg_debit_tax_assets',
      'bs_closing_stock',
      'sch34_part_eq_liab',
      'sch34_grp_equity',
      'sch34_grp_liab',
      'sch34_part_assets',
      'sch34_grp_fixed',
      'sch34_grp_curr',
      'sch34_closing_stock',
      'sch3v_sec_1',
      'sch3v_sec_2',
      'sch3v_sec_3',
      'sch3v_sec_4',
      'sch3v_sec_5',
      'sch3v_sec_5a',
      'sch3v_sec_5b',
      'sch3v_sec_5c',
    ];
    closingStockCategoryBreakdown.categories.forEach((cat) => {
      keys.push(`bs_cs_cat_${cat.id}`);
    });
    const collectSubGroups = (sgs: HierarchySubGroupNode[], prefix: string) => {
      sgs.forEach((sg) => {
        const sgKey = `${prefix}_${sg.id}`;
        keys.push(sgKey);
        sg.ledgers.forEach((l) => {
          keys.push(`${sgKey}_l_${l.id}`);
        });
      });
    };
    collectSubGroups(directExpTree, 'pl');
    collectSubGroups(salesTree, 'pl');
    collectSubGroups(indirectExpTree, 'pl');
    collectSubGroups(indirectRevTree, 'pl');
    collectSubGroups(equityTree, 'bs');
    collectSubGroups(nonCurrentLiabTree, 'bs');
    collectSubGroups(currentLiabTree, 'bs');
    collectSubGroups(fixedAssetTree, 'bs');
    collectSubGroups(currentAssetTree, 'bs');
    tbPrimaryTree.forEach((pg) => {
      const pgKey = `tb_${pg.id}`;
      keys.push(pgKey);
      pg.subGroups.forEach((sg) => {
        const sgKey = `${pgKey}_${sg.id}`;
        keys.push(sgKey);
        sg.ledgers.forEach((l) => {
          keys.push(`${sgKey}_l_${l.id}`);
        });
      });
    });
    return keys;
  }, [
    closingStockCategoryBreakdown.categories,
    directExpTree,
    salesTree,
    indirectExpTree,
    indirectRevTree,
    equityTree,
    nonCurrentLiabTree,
    currentLiabTree,
    fixedAssetTree,
    currentAssetTree,
    tbPrimaryTree,
  ]);

  allExpandableKeysRef.current = allExpandableNodeKeys;

  const didHydrateDetailedRef = useRef(false);
  useEffect(() => {
    if (!didHydrateDetailedRef.current && viewMode === 'detailed' && allExpandableKeysRef.current.length > 0) {
      didHydrateDetailedRef.current = true;
      setExpandedNodes(new Set(allExpandableKeysRef.current));
    }
  }, [viewMode, allExpandableNodeKeys]);

  const expandAllTreeNodes = () => {
    setViewMode('detailed');
    setExpandedNodes(new Set(allExpandableKeysRef.current));
  };

  const collapseAllTreeNodes = () => {
    setViewMode('condensed');
    setExpandedNodes(new Set());
  };

  // Helper to render inline expandable 4-level Tree Hierarchy inside Trading / P&L / Balance Sheet cards
  const renderTreeSubGroups = (
    subGroups: HierarchySubGroupNode[],
    prefix: string,
    accentClass: string,
    bsDenominator?: number
  ) => {
    if (subGroups.length === 0) return null;
    const showBsPct = Boolean(
      bsDenominator &&
      bsDenominator > 0.001 &&
      smartControlSettings.showPercentShareInBalanceSheet
    );
    const stripeCls = smartControlSettings.stripeRowHighlighting
      ? 'even:bg-slate-100/70 dark:even:bg-slate-800/45'
      : '';
    return (
      <div className="space-y-1">
        {subGroups.map((sg) => {
          const sgKey = `${prefix}_${sg.id}`;
          const isSgOpen = isNodeExpanded(sgKey);
          const sgPct = showBsPct && bsDenominator ? (Math.abs(sg.signedAmount) / bsDenominator) * 100 : null;
          return (
            <div key={sgKey} className="rounded-lg border border-[var(--border-primary)]/70 overflow-hidden">
              {/* Level 2: Sub-Group / Category */}
              <div
                onClick={(e) => toggleTreeNode(sgKey, e)}
                className="flex justify-between items-center py-1.5 px-2 bg-[var(--bg-elevated)]/70 hover:bg-[var(--hover-surface)] cursor-pointer transition text-xs font-bold border-l-2 border-indigo-500/50"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  {isSgOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  )}
                  <span className={`truncate ${accentClass}`}>{sg.name}</span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)] font-normal">
                    ({sg.ledgers.length})
                  </span>
                </span>
                <span className={`font-mono tabular-nums shrink-0 ml-2 flex items-center gap-2 ${sg.signedAmount < 0 ? 'text-rose-500' : 'text-[var(--text-primary)]'}`}>
                  {sgPct !== null && (
                    <span className="text-[10px] font-semibold text-indigo-500 dark:text-indigo-400">
                      {sgPct.toFixed(1)}%
                    </span>
                  )}
                  <span>{formatCurrency(sg.signedAmount, currency)}</span>
                </span>
              </div>

              {/* Level 3: Individual Ledgers */}
              {isSgOpen && (
                <div className="ml-3 pl-2.5 pr-1 py-1 space-y-0.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]/50 border-l-2 border-indigo-500/25">
                  {sg.ledgers.map((l, lIdx) => {
                    const lKey = `${sgKey}_l_${l.id}`;
                    const hasChildren = l.children.length > 0;
                    const isLOpen = isNodeExpanded(lKey);
                    const lPct = showBsPct && bsDenominator ? (Math.abs(l.signedAmount) / bsDenominator) * 100 : null;
                    const isLastLedger = lIdx === sg.ledgers.length - 1;
                    return (
                      <div key={lKey} className={stripeCls}>
                        <div
                          onClick={() => openAccountStatement(l.account)}
                          className="relative flex justify-between items-center py-1 px-2 hover:bg-indigo-500/10 rounded cursor-pointer transition group text-xs"
                        >
                          <span className="absolute -left-2.5 top-1/2 w-2.5 border-t border-indigo-500/30 pointer-events-none" />
                          <span className="flex items-center gap-1.5 min-w-0">
                            {hasChildren ? (
                              <button
                                type="button"
                                onClick={(e) => toggleTreeNode(lKey, e)}
                                className="p-0.5 rounded hover:bg-indigo-500/20 text-indigo-500 shrink-0 cursor-pointer"
                                title={isHindi ? 'सब-लेजर / पार्टी खोलें' : 'Expand Sub-Ledgers / Parties'}
                              >
                                {isLOpen ? (
                                  <ChevronDown className="w-3 h-3" />
                                ) : (
                                  <ChevronRight className="w-3 h-3" />
                                )}
                              </button>
                            ) : (
                              <span className="text-[10px] text-[var(--text-muted)]/60 font-mono select-none w-3 text-center shrink-0">
                                {isLastLedger ? '└' : '├'}
                              </span>
                            )}
                            <span className="truncate text-[var(--text-secondary)] group-hover:text-indigo-500 font-medium">
                              {smartControlSettings.showAccountCodes && l.code ? `[${l.code}] ` : ''}
                              {l.name}
                            </span>
                            {hasChildren && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded hv-pill-slate border font-mono shrink-0">
                                {l.children.length}
                              </span>
                            )}
                          </span>
                          <span className={`font-mono tabular-nums font-medium shrink-0 ml-2 flex items-center gap-2 ${l.signedAmount < 0 ? 'text-rose-500' : 'text-[var(--text-primary)]'}`}>
                            {lPct !== null && (
                              <span className="text-[10px] font-medium text-[var(--text-muted)]">
                                {lPct.toFixed(1)}%
                              </span>
                            )}
                            <span>{formatCurrency(l.signedAmount, currency)}</span>
                          </span>
                        </div>

                        {/* Level 4: Sub-Ledgers / Party-wise Breakdown */}
                        {hasChildren && isLOpen && (
                          <div className="ml-4 pl-2.5 py-0.5 space-y-0.5 border-l border-dashed border-emerald-500/45">
                            {l.children.map((ch: HierarchyChildNode, cIdx) => (
                              <div
                                key={`${lKey}_${ch.id}`}
                                onClick={() =>
                                  setDrillAccountTarget({
                                    id: ch.id,
                                    name: ch.name,
                                    preferredKind: ch.kind,
                                  })
                                }
                                className={`relative flex justify-between items-center py-0.5 px-2 hover:bg-emerald-500/10 rounded cursor-pointer transition text-[11px] ${stripeCls}`}
                              >
                                <span className="absolute -left-2.5 top-1/2 w-2 border-t border-dashed border-emerald-500/45 pointer-events-none" />
                                <span className="truncate text-[var(--text-muted)] hover:text-emerald-500 font-normal flex items-center gap-1">
                                  <span className="text-[10px] text-emerald-500/60 font-mono select-none">
                                    {cIdx === l.children.length - 1 ? '└' : '├'}
                                  </span>
                                  <span className="truncate text-emerald-600 dark:text-emerald-400">
                                    {ch.name}
                                  </span>
                                  {smartControlSettings.showAccountCodes && ch.code ? (
                                    <span className="text-[10px] text-[var(--text-muted)] font-mono ml-0.5">
                                      ({ch.code})
                                    </span>
                                  ) : null}
                                </span>
                                <span className="font-mono tabular-nums text-[var(--text-muted)] shrink-0 ml-2">
                                  {formatCurrency(
                                    Math.max(ch.closingDr, ch.closingCr),
                                    currency
                                  )}
                                  {smartControlSettings.useDrCrLabels
                                    ? (ch.closingDr >= ch.closingCr ? ' Dr' : ' Cr')
                                    : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // Trial Balance Condensed Groupings
  const condensedTbGroups = useMemo(() => {
    const tbGroupsMap = new Map<
      string,
      {
        groupName: string;
        category: string;
        openingDr: number;
        openingCr: number;
        txDebit: number;
        txCredit: number;
        dr: number;
        cr: number;
        count: number;
      }
    >();
    for (const entry of tbAccountEntries) {
      const { account, openingDr, openingCr, txDebit, txCredit, closingDr, closingCr } = entry;
      const grp = account.mainGroup || account.subCategory || (
        account.category === 'ASSET' ? 'Current Assets' :
        account.category === 'LIABILITY' ? 'Current Liabilities' :
        account.category === 'EQUITY' ? 'Capital & Reserves' :
        account.category === 'REVENUE' ? 'Sales & Revenues' :
        'Direct & Indirect Expenses'
      );
      if (!tbGroupsMap.has(grp)) {
        tbGroupsMap.set(grp, {
          groupName: grp,
          category: account.category,
          openingDr: 0,
          openingCr: 0,
          txDebit: 0,
          txCredit: 0,
          dr: 0,
          cr: 0,
          count: 0
        });
      }
      const item = tbGroupsMap.get(grp)!;
      item.count += 1;
      item.openingDr += openingDr;
      item.openingCr += openingCr;
      item.txDebit += txDebit;
      item.txCredit += txCredit;
      item.dr += closingDr;
      item.cr += closingCr;
    }
    return Array.from(tbGroupsMap.values());
  }, [tbAccountEntries]);

  // Year-Wise Trial Balance Columns (sorted chronologically ascending)
  // Bind Opening Balances strictly to effectiveOpeningFyStart so empty prior FYs (< effectiveOpeningFyStart with 0 TX) remain ₹0.00.
  const yearWiseMeta = useMemo(() => {
    if (!tbYearWise) {
      return {
        allColumns: [] as Array<{
          fyStart: string;
          label: string;
          shortLabel: string;
          txCount: number;
          isEmptyPrior: boolean;
          balancesMap: Map<string, AccountBalance>;
        }>,
        visibleColumns: [] as Array<{
          fyStart: string;
          label: string;
          shortLabel: string;
          txCount: number;
          isEmptyPrior: boolean;
          balancesMap: Map<string, AccountBalance>;
        }>,
        hiddenEmptyPriorCount: 0,
        cumulativeBalancesMap: new Map<string, AccountBalance>(),
      };
    }

    const activeStartYear = Number(activeFyStartClean.slice(0, 4)) || new Date().getFullYear();
    const openingStartYear = Number(effectiveOpeningFyStart.slice(0, 4)) || activeStartYear;
    const maxShownStartYear = Math.max(activeStartYear, openingStartYear);

    const candidateFys = availableFysAsc.filter((fy) => {
      const startYear = Number(fy.fyStart.slice(0, 4));
      return fy.count > 0 || startYear <= maxShownStartYear;
    });

    const allColumns = candidateFys.map((fy) => {
      const isEmptyPrior = fy.fyStart < effectiveOpeningFyStart && fy.count === 0;
      if (isEmptyPrior) {
        return {
          fyStart: fy.fyStart,
          label: fy.label,
          shortLabel: fy.label.replace(/^FY\s*/i, ''),
          txCount: 0,
          isEmptyPrior: true,
          balancesMap: new Map<string, AccountBalance>(),
        };
      }
      const fyAppData = filterAppDataByFinancialYear(fullSource, fy.fyStart);
      const fyBalances = calculateAccountBalances(fyAppData);
      return {
        fyStart: fy.fyStart,
        label: fy.label,
        shortLabel: fy.label.replace(/^FY\s*/i, ''),
        txCount: fy.count,
        isEmptyPrior: false,
        balancesMap: fyBalances,
      };
    });

    const hiddenEmptyPriorCount = allColumns.filter((c) => c.isEmptyPrior).length;
    const visibleColumns = tbShowEmptyPriorFys
      ? allColumns
      : allColumns.filter((c) => !c.isEmptyPrior);

    // Cumulative closing balance across active financial years [firstActiveFy .. lastActiveFy]
    // Counts Opening Balances strictly ONCE at effectiveOpeningFyStart + all transactions across active years.
    const activeCols = allColumns.filter((c) => !c.isEmptyPrior);
    let cumulativeBalancesMap: Map<string, AccountBalance>;
    if (activeCols.length === 0) {
      cumulativeBalancesMap = new Map<string, AccountBalance>();
    } else if (activeCols.length === 1) {
      cumulativeBalancesMap = activeCols[0].balancesMap;
    } else {
      const firstActiveFy = activeCols[0].fyStart;
      const lastActiveFy = activeCols[activeCols.length - 1].fyStart;
      const cumRangeData = filterAppDataByFYRange(fullSource, firstActiveFy, lastActiveFy).filtered;
      cumulativeBalancesMap = calculateAccountBalances(cumRangeData);
    }

    return {
      allColumns,
      visibleColumns,
      hiddenEmptyPriorCount,
      cumulativeBalancesMap,
    };
  }, [
    tbYearWise,
    availableFysAsc,
    activeFyStartClean,
    effectiveOpeningFyStart,
    fullSource,
    tbShowEmptyPriorFys,
  ]);

  const yearWiseColumns = yearWiseMeta.visibleColumns;

  const yearWiseTableModel = useMemo(() => {
    if (!tbYearWise) {
      return {
        entries: [] as Array<{
          account: Account;
          cumClosingDr: number;
          cumClosingCr: number;
          cumSigned: number;
        }>,
        condensedGroups: [] as Array<{
          groupName: string;
          category: string;
          accounts: Account[];
          count: number;
          cumDr: number;
          cumCr: number;
          cumSigned: number;
        }>,
        cumDrTotal: 0,
        cumCrTotal: 0,
      };
    }

    const cumMap = yearWiseMeta.cumulativeBalancesMap;
    const cols = yearWiseMeta.visibleColumns;

    const orderedAccounts = new Map<string, Account>();
    cumMap.forEach((b, id) => {
      if (b?.account) orderedAccounts.set(id, b.account);
    });
    for (const col of cols) {
      col.balancesMap.forEach((b, id) => {
        if (b?.account && !orderedAccounts.has(id)) {
          orderedAccounts.set(id, b.account);
        }
      });
    }

    let cumDrTotal = 0;
    let cumCrTotal = 0;
    cumMap.forEach((b) => {
      if (b && b.netBalance > 0.001) {
        if (b.balanceType === 'DR') cumDrTotal += b.netBalance;
        else cumCrTotal += b.netBalance;
      }
    });

    const resolveGroupName = (acc: Account) =>
      acc.mainGroup ||
      acc.subCategory ||
      (acc.category === 'ASSET'
        ? 'Current Assets'
        : acc.category === 'LIABILITY'
        ? 'Current Liabilities'
        : acc.category === 'EQUITY'
        ? 'Capital & Reserves'
        : acc.category === 'REVENUE'
        ? 'Sales & Revenues'
        : 'Direct & Indirect Expenses');

    const entries: Array<{
      account: Account;
      cumClosingDr: number;
      cumClosingCr: number;
      cumSigned: number;
    }> = [];

    orderedAccounts.forEach((acc, accId) => {
      const cumBal = cumMap.get(accId);
      const cumClosingDr = cumBal && cumBal.balanceType === 'DR' ? cumBal.netBalance : 0;
      const cumClosingCr = cumBal && cumBal.balanceType === 'CR' ? cumBal.netBalance : 0;
      const cumSigned = cumClosingDr - cumClosingCr;

      let hasColActivity = false;
      for (const col of cols) {
        if (col.isEmptyPrior) continue;
        const cb = col.balancesMap.get(accId);
        if (cb && (cb.netBalance > 0.001 || cb.debit > 0.001 || cb.credit > 0.001)) {
          hasColActivity = true;
          break;
        }
      }

      const hasCumActivity = Boolean(cumBal && (cumBal.netBalance > 0.001 || cumBal.debit > 0.001 || cumBal.credit > 0.001));
      if (tbHideNilAccounts && !hasCumActivity && !hasColActivity) return;

      entries.push({
        account: acc,
        cumClosingDr,
        cumClosingCr,
        cumSigned,
      });
    });

    const grpMap = new Map<
      string,
      {
        groupName: string;
        category: string;
        accounts: Account[];
        count: number;
        cumDr: number;
        cumCr: number;
        cumSigned: number;
      }
    >();

    for (const e of entries) {
      const grp = resolveGroupName(e.account);
      if (!grpMap.has(grp)) {
        grpMap.set(grp, {
          groupName: grp,
          category: e.account.category,
          accounts: [],
          count: 0,
          cumDr: 0,
          cumCr: 0,
          cumSigned: 0,
        });
      }
      const g = grpMap.get(grp)!;
      g.accounts.push(e.account);
      g.count += 1;
      g.cumDr += e.cumClosingDr;
      g.cumCr += e.cumClosingCr;
      g.cumSigned += e.cumSigned;
    }

    return {
      entries,
      condensedGroups: Array.from(grpMap.values()),
      cumDrTotal,
      cumCrTotal,
    };
  }, [tbYearWise, yearWiseMeta, tbHideNilAccounts]);

  // Chronological Periodic Breakdown (Daily / Monthly / Quarterly / Yearly)
  const periodicRows = useMemo(() => {
    if (granularity === 'SUMMARY') return [];
    return buildPeriodicFinancialBreakdown(data, granularity);
  }, [data, granularity]);

  const handleExportPeriodicCsv = () => {
    if (periodicRows.length === 0) return;
    const headers = [
      'Period',
      'Date Range',
      'Transactions',
      'Sales Revenue',
      'Direct Expenses',
      'Gross Profit',
      'Indirect Income',
      'Indirect Expenses',
      'Net Profit',
      'Period Debit',
      'Period Credit',
      'Total Assets (As At End)',
      'Total Liabilities (As At End)',
      'Output GST',
      'Input GST'
    ];
    const rows = periodicRows.map(r => [
      r.label,
      `${r.fromDate} to ${r.toDate}`,
      r.txCount.toString(),
      r.salesRevenue.toFixed(2),
      r.directExpenses.toFixed(2),
      r.grossProfit.toFixed(2),
      r.indirectIncome.toFixed(2),
      r.indirectExpenses.toFixed(2),
      r.netProfit.toFixed(2),
      r.periodDebit.toFixed(2),
      r.periodCredit.toFixed(2),
      r.totalAssets.toFixed(2),
      r.totalLiabilities.toFixed(2),
      r.outputGst.toFixed(2),
      r.inputGst.toFixed(2)
    ]);
    const csvContent = '\uFEFF' + [headers, ...rows].map(r => r.map(c => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${getSafeCompanyDisplayName(data.company, 'Company').replace(/\s+/g, '_')}_${activeReport}_${granularity}_Breakdown.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const totalLiabilitiesVal = nonCurrentLiabTotal + currentLiabTotal;
  const totalLiabilitiesAndEquity = totalCapitalEquity + netProfit + totalLiabilitiesVal;
  const bsDifference = totalAssetsCalculated - totalLiabilitiesAndEquity;

  // Strictly recomputed header reconciliation badge directly from the rendered TB & BS totals of the active company & FY
  const headerReconciliation = useMemo(() => {
    const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
    const tbDr = r2(tbColumnTotals.closingDr);
    const tbCr = r2(tbColumnTotals.closingCr);
    const tbDiff = r2(tbDr - tbCr);
    const bsAssets = r2(totalAssetsCalculated);
    const bsLiabEq = r2(totalLiabilitiesAndEquity);
    const bsDisplay = Math.abs(bsAssets) > 0.005 ? bsAssets : Math.max(Math.abs(bsAssets), Math.abs(bsLiabEq));
    const bsDiff = r2(bsAssets - bsLiabEq);
    const openingDiff = r2(zeroDiffAudit.openingDiff);
    const suspenseBalance = r2(zeroDiffAudit.suspenseBalance);
    const isVerified =
      Math.abs(tbDiff) < 0.01 &&
      Math.abs(bsDiff) < 0.01 &&
      Math.abs(suspenseBalance) < 0.01;
    return {
      tbDr,
      tbCr,
      tbDiff,
      bsAssets,
      bsLiabEq,
      bsDisplay,
      bsDiff,
      openingDiff,
      suspenseBalance,
      isVerified,
    };
  }, [tbColumnTotals.closingDr, tbColumnTotals.closingCr, totalAssetsCalculated, totalLiabilitiesAndEquity, zeroDiffAudit.openingDiff, zeroDiffAudit.suspenseBalance]);

  const cashFlowResult = useMemo(
    () => calculateCashFlowStatement(data, { closingStockOverride: closingStock }),
    [data, closingStock]
  );

  // Full MCA / Ind AS Schedule-III Model (Notes 1–55, CY vs PY, Cash Flow Indirect, SOCE, Ageing & 11 Ratios)
  const scheduleIIIModel = useMemo(() => {
    const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
    const groups = data.accountGroups;
    const catOf = (a: Account) => getEffectiveAccountCategory(a, groups);
    const bsSideOf = (a: Account) => resolveBalanceSheetSide(a, balancesMap.get(a.id), groups) || catOf(a);
    const labelOf = (a: Account) => `${a.name || ''} ${a.subCategory || ''} ${a.mainGroup || ''} ${a.code || ''}`.toLowerCase();
    const matchAny = (txt: string, keys: string[]) => keys.some((k) => txt.includes(k));
    const invAcc = (data.accounts || []).find((a) => a.id === 'acc_inventory');
    const hasExplicitInvAccOpening = Boolean(invAcc && (invAcc.openingBalance || 0) !== 0);

    // Non-Current Asset Notes (1–13)
    const nca: Record<number, number> = {
      1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0, 11: 0, 12: 0, 13: 0,
    };
    // Current Asset Notes (14–21)
    const ca: Record<number, number> = {
      14: closingStock, 15: 0, 16: 0, 17: 0, 18: 0, 19: 0, 20: 0, 21: 0,
    };
    for (const acc of assetAccounts) {
      if (isEffectiveStockOpeningAccount(acc, data, hasExplicitInvAccOpening)) continue;
      const amt = getSignedLedgerAmount(balancesMap.get(acc.id), bsSideOf(acc));
      const txt = labelOf(acc);
      if (isFixedAssetLedger(acc, groups)) {
        if (matchAny(txt, ['cwip', 'capital work'])) nca[2] += amt;
        else if (matchAny(txt, ['investment property'])) nca[3] += amt;
        else if (matchAny(txt, ['goodwill'])) nca[4] += amt;
        else if (matchAny(txt, ['intangible under', 'development'])) nca[6] += amt;
        else if (matchAny(txt, ['intangible', 'software', 'patent', 'trademark', 'license'])) nca[5] += amt;
        else if (matchAny(txt, ['biological'])) nca[7] += amt;
        else if (matchAny(txt, ['investment', 'shares', 'mutual'])) nca[8] += amt;
        else if (matchAny(txt, ['deferred tax'])) nca[12] += amt;
        else if (matchAny(txt, ['security deposit', 'long term loan', 'long-term loan'])) nca[10] += amt;
        else if (matchAny(txt, ['other non-current'])) nca[13] += amt;
        else nca[1] += amt;
      } else {
        if (matchAny(txt, ['current investment', 'short term investment', 'fd ', 'fixed deposit'])) ca[15] += amt;
        else if (matchAny(txt, ['debtor', 'receivable', 'customer'])) ca[16] += amt;
        else if (matchAny(txt, ['cash in hand', 'petty cash', 'cash'])) {
          if (matchAny(txt, ['bank', 'hdfc', 'sbi', 'icici', 'axis', 'kotak', 'pnb', 'bob'])) ca[18] += amt;
          else ca[17] += amt;
        } else if (matchAny(txt, ['bank', 'hdfc', 'sbi', 'icici', 'axis', 'kotak', 'pnb', 'bob', 'current account', 'overdraft'])) ca[18] += amt;
        else if (matchAny(txt, ['loan', 'advance to supplier', 'employee advance'])) ca[19] += amt;
        else if (matchAny(txt, ['interest accrued', 'other financial'])) ca[20] += amt;
        else ca[21] += amt;
      }
    }

    // Equity Notes (22–23)
    let shareCapitalCy = 0;
    let otherEquityOpeningCy = 0;
    let dividendsOrDrawingsCy = 0;
    for (const acc of equityAccounts) {
      const amt = getSignedLedgerAmount(balancesMap.get(acc.id), 'EQUITY');
      const txt = labelOf(acc);
      if (matchAny(txt, ['drawing', 'dividend'])) {
        dividendsOrDrawingsCy += amt;
        otherEquityOpeningCy += amt;
      } else if (matchAny(txt, ['share capital', 'equity capital', 'capital account', 'partner capital', 'owner capital', 'capital'])) {
        shareCapitalCy += amt;
      } else {
        otherEquityOpeningCy += amt;
      }
    }
    const otherEquityClosingCy = r2(otherEquityOpeningCy + netProfit);

    // Non-Current Liability Notes (24–30)
    const ncl: Record<number, number> = { 24: 0, 25: 0, 26: 0, 27: 0, 28: 0, 29: 0, 30: 0 };
    for (const acc of nonCurrentLiabAccounts) {
      const amt = getSignedLedgerAmount(balancesMap.get(acc.id), bsSideOf(acc));
      const txt = labelOf(acc);
      if (matchAny(txt, ['lease'])) ncl[25] += amt;
      else if (matchAny(txt, ['deferred tax'])) ncl[28] += amt;
      else if (matchAny(txt, ['provision', 'gratuity'])) ncl[27] += amt;
      else if (matchAny(txt, ['grant'])) ncl[29] += amt;
      else if (matchAny(txt, ['other financial'])) ncl[26] += amt;
      else if (matchAny(txt, ['other non-current'])) ncl[30] += amt;
      else ncl[24] += amt;
    }

    // Current Liability Notes (31–40) — Split Trade Payables into MSME (33) vs Others (34)
    const cl: Record<number, number> = {
      31: 0, 32: 0, 33: 0, 34: 0, 35: 0, 36: 0, 37: 0, 38: 0, 39: 0, 40: 0,
    };
    const isMsmeText = (txt: string) => matchAny(txt, ['msme', 'udyam', 'micro', 'small enterprise']);
    for (const acc of currentLiabAccounts) {
      const amt = getSignedLedgerAmount(balancesMap.get(acc.id), bsSideOf(acc));
      const txt = labelOf(acc);
      if (matchAny(txt, ['creditor', 'payable', 'vendor', 'supplier'])) {
        if (isMsmeText(txt)) cl[33] += amt;
        else cl[34] += amt;
      } else if (matchAny(txt, ['short term borrowing', 'short-term borrowing', 'cash credit', 'overdraft', 'cc limit', 'od '])) cl[31] += amt;
      else if (matchAny(txt, ['lease'])) cl[32] += amt;
      else if (matchAny(txt, ['gst', 'cgst', 'sgst', 'igst', 'tds', 'tcs', 'pf ', 'esi', 'statutory', 'duties', 'tax payable'])) cl[37] += amt;
      else if (matchAny(txt, ['income tax', 'provision for tax', 'current tax'])) cl[39] += amt;
      else if (matchAny(txt, ['provision', 'outstanding expense'])) cl[38] += amt;
      else if (matchAny(txt, ['advance from customer', 'deferred revenue'])) cl[36] += amt;
      else if (matchAny(txt, ['other financial'])) cl[35] += amt;
      else cl[40] += amt;
    }

    // Live Trade Receivables & Payables Ageing from active company's filtered invoices/bills
    const refDateStr =
      periodScope === 'CUSTOM_RANGE' && customTo
        ? customTo
        : getFinancialYearRange(data.company?.financialYearStart || activeFyStartClean).fyEnd || new Date().toISOString().slice(0, 10);
    const refMs = Date.parse(refDateStr) || Date.now();
    const ageDays = (dateStr?: string) => {
      const t = Date.parse(normalizeDateISO(dateStr || '') || '');
      if (!Number.isFinite(t)) return 0;
      return Math.max(0, Math.floor((refMs - t) / (1000 * 60 * 60 * 24)));
    };
    const partyById = new Map((data.parties || []).map((p) => [p.id, p]));
    const recAge = { lt6m: 0, m6to1y: 0, y1to2: 0, y2to3: 0, gt3y: 0, total: 0 };
    for (const inv of data.invoices || []) {
      const due = r2(Math.max(0, (Number(inv.grandTotal) || 0) - (Number(inv.amountPaid) || 0)));
      if (due <= 0.01) continue;
      const days = ageDays(inv.date);
      if (days <= 180) recAge.lt6m += due;
      else if (days <= 365) recAge.m6to1y += due;
      else if (days <= 730) recAge.y1to2 += due;
      else if (days <= 1095) recAge.y2to3 += due;
      else recAge.gt3y += due;
      recAge.total += due;
    }
    const payAgeMsme = { lt1y: 0, y1to2: 0, y2to3: 0, gt3y: 0, total: 0 };
    const payAgeOther = { lt1y: 0, y1to2: 0, y2to3: 0, gt3y: 0, total: 0 };
    for (const pur of data.purchaseInvoices || []) {
      const due = r2(Math.max(0, (Number(pur.grandTotal) || 0) - (Number(pur.amountPaid) || 0)));
      if (due <= 0.01) continue;
      const pObj = pur.partyId ? (partyById.get(pur.partyId) as Record<string, unknown> | undefined) : undefined;
      const pMeta = `${pur.partyName || ''} ${String(pObj?.name || '')} ${String(pObj?.notes || '')} ${String(pObj?.msmeNumber || '')} ${String(pObj?.udyamNumber || '')}`.toLowerCase();
      const bucket = isMsmeText(pMeta) ? payAgeMsme : payAgeOther;
      const days = ageDays(pur.date);
      if (days <= 365) bucket.lt1y += due;
      else if (days <= 730) bucket.y1to2 += due;
      else if (days <= 1095) bucket.y2to3 += due;
      else bucket.gt3y += due;
      bucket.total += due;
    }
    // Refine Note 33 (MSME) vs Note 34 (Others) ratio when ledger-level payables are unsplit
    const totalPayableBills = payAgeMsme.total + payAgeOther.total;
    if (cl[33] === 0 && cl[34] > 0 && payAgeMsme.total > 0 && totalPayableBills > 0) {
      const msmeAmt = r2(Math.min(cl[34], payAgeMsme.total));
      cl[33] = msmeAmt;
      cl[34] = r2(cl[34] - msmeAmt);
    }

    const totalNonCurrentAssets = r2(Object.values(nca).reduce((s, v) => s + v, 0));
    const totalCurrentAssets = r2(Object.values(ca).reduce((s, v) => s + v, 0));
    const totalAssets = r2(totalNonCurrentAssets + totalCurrentAssets);

    const totalEquity = r2(shareCapitalCy + otherEquityClosingCy);
    const totalNonCurrentLiab = r2(Object.values(ncl).reduce((s, v) => s + v, 0));
    const totalCurrentLiab = r2(Object.values(cl).reduce((s, v) => s + v, 0));
    const totalEquityAndLiab = r2(totalEquity + totalNonCurrentLiab + totalCurrentLiab);
    const bsTallyDiff = r2(totalAssets - totalEquityAndLiab);

    // Statement of Profit & Loss Notes (41–55)
    let costOfMaterials = 0;
    let purchasesStock = 0;
    let employeeExp = 0;
    let financeCosts = 0;
    let depreciation = 0;
    let directOtherExp = 0;
    let otherIndirectExp = 0;
    let exceptionalItems = 0;
    let taxExpense = 0;
    let oci = 0;

    for (const acc of directExpenseAccounts) {
      const amt = getSignedLedgerAmount(balancesMap.get(acc.id), catOf(acc));
      const txt = labelOf(acc);
      if (matchAny(txt, ['raw material', 'material consumed'])) costOfMaterials += amt;
      else if (matchAny(txt, ['purchase'])) purchasesStock += amt;
      else if (matchAny(txt, ['wage', 'salary', 'direct labour', 'labor'])) employeeExp += amt;
      else directOtherExp += amt;
    }
    for (const acc of indirectExpenseAccounts) {
      const amt = getSignedLedgerAmount(balancesMap.get(acc.id), catOf(acc));
      const txt = labelOf(acc);
      if (matchAny(txt, ['salary', 'salaries', 'wage', 'staff', 'employee', 'bonus', 'pf ', 'esi', 'gratuity'])) employeeExp += amt;
      else if (matchAny(txt, ['interest', 'finance', 'bank charge', 'loan charge'])) financeCosts += amt;
      else if (matchAny(txt, ['depreciation', 'amortis', 'amortiz'])) depreciation += amt;
      else if (matchAny(txt, ['income tax', 'deferred tax', 'current tax', 'tax expense'])) taxExpense += amt;
      else if (matchAny(txt, ['exceptional', 'extraordinary'])) exceptionalItems += amt;
      else if (matchAny(txt, ['other comprehensive', 'oci'])) oci += amt;
      else otherIndirectExp += amt;
    }

    const changeInInventory = r2(openingStock - closingStock);
    const revenueOps = r2(totalSalesRevenue);
    const otherIncome = r2(totalIndirectIncome);
    const totalIncome = r2(revenueOps + otherIncome);
    const totalExpenses = r2(
      costOfMaterials +
      purchasesStock +
      changeInInventory +
      employeeExp +
      financeCosts +
      depreciation +
      directOtherExp +
      otherIndirectExp
    );
    const pbet = r2(totalIncome - totalExpenses);
    const pbt = r2(pbet - exceptionalItems);
    const pat = r2(pbt - taxExpense);
    const totalComprehensiveIncome = r2(pat + oci);
    const equitySharesCount = shareCapitalCy > 0 ? Math.max(1, Math.round(shareCapitalCy / 10)) : 10000;
    const eps = r2(pat / equitySharesCount);

    // 11 Mandatory MCA Analytical Ratios
    const totalDebt = r2(ncl[24] + ncl[25] + cl[31] + cl[32]);
    const totalTradeReceivables = r2(ca[16] + nca[9]);
    const totalTradePayables = r2(cl[33] + cl[34]);
    const avgInventory = (openingStock + closingStock) / 2 || closingStock;
    const cogs = r2(costOfMaterials + purchasesStock + changeInInventory + directOtherExp);
    const workingCapital = r2(totalCurrentAssets - totalCurrentLiab);
    const capitalEmployed = r2(totalEquity + totalDebt + ncl[28]);
    const ebit = r2(pbt + financeCosts);
    const ebitda = r2(ebit + depreciation);
    const debtService = r2(financeCosts + Math.max(0, cl[31]));
    const investmentsTotal = r2(nca[8] + ca[15]);

    const ratioSafe = (num: number, den: number) => (Math.abs(den) > 0.001 ? r2(num / den) : null);
    const makeRatio = (
      name: string,
      formula: string,
      num: number,
      den: number,
      unit: 'x' | '%',
      pyVal: number | null = null
    ) => {
      const cyVal = ratioSafe(num, den);
      const variancePct =
        cyVal !== null && pyVal !== null && Math.abs(pyVal) > 0.001
          ? r2(((cyVal - pyVal) / Math.abs(pyVal)) * 100)
          : null;
      const reason =
        pyVal === null || pyVal === 0
          ? 'First / Standalone FY (No PY comparative posted)'
          : variancePct !== null && Math.abs(variancePct) > 25
            ? 'Variance >25% due to change in operating volume/balances'
            : 'Variance within ±25% threshold';
      return { name, formula, numerator: r2(num), denominator: r2(den), cy: cyVal, py: pyVal, variancePct, unit, reason };
    };

    const ratios = [
      makeRatio('1. Current Ratio', 'Current Assets / Current Liabilities', totalCurrentAssets, totalCurrentLiab, 'x'),
      makeRatio('2. Debt-Equity Ratio', 'Total Debt / Shareholders Equity', totalDebt, totalEquity, 'x'),
      makeRatio('3. Debt Service Coverage Ratio (DSCR)', 'EBITDA / (Finance Costs + Short-Term Debt)', ebitda, debtService, 'x'),
      makeRatio('4. Return on Equity (ROE)', '(PAT / Total Equity) × 100', pat * 100, totalEquity, '%'),
      makeRatio('5. Inventory Turnover Ratio', 'COGS / Average Inventory', cogs, avgInventory, 'x'),
      makeRatio('6. Trade Receivables Turnover Ratio', 'Revenue from Operations / Trade Receivables', revenueOps, totalTradeReceivables, 'x'),
      makeRatio('7. Trade Payables Turnover Ratio', 'Net Purchases / Trade Payables', purchasesStock + costOfMaterials, totalTradePayables, 'x'),
      makeRatio('8. Net Capital Turnover Ratio', 'Revenue from Operations / Working Capital', revenueOps, workingCapital, 'x'),
      makeRatio('9. Net Profit Ratio', '(PAT / Revenue from Operations) × 100', pat * 100, revenueOps, '%'),
      makeRatio('10. Return on Capital Employed (ROCE)', '(EBIT / Capital Employed) × 100', ebit * 100, capitalEmployed, '%'),
      makeRatio('11. Return on Investment (ROI)', '(Other Income / Investments) × 100', otherIncome * 100, investmentsTotal, '%'),
    ];

    const balanceSheetRows: Array<{ section: string; note: number | string; label: string; cy: number; py: number; isHeader?: boolean; isTotal?: boolean }> = [
      { section: 'BALANCE SHEET', note: '', label: 'I. ASSETS — (1) Non-Current Assets', cy: 0, py: 0, isHeader: true },
      { section: 'BALANCE SHEET', note: 1, label: 'Property, Plant and Equipment', cy: r2(nca[1]), py: 0 },
      { section: 'BALANCE SHEET', note: 2, label: 'Capital Work-in-Progress', cy: r2(nca[2]), py: 0 },
      { section: 'BALANCE SHEET', note: 3, label: 'Investment Property', cy: r2(nca[3]), py: 0 },
      { section: 'BALANCE SHEET', note: 4, label: 'Goodwill', cy: r2(nca[4]), py: 0 },
      { section: 'BALANCE SHEET', note: 5, label: 'Other Intangible Assets', cy: r2(nca[5]), py: 0 },
      { section: 'BALANCE SHEET', note: 6, label: 'Intangible Assets under Development', cy: r2(nca[6]), py: 0 },
      { section: 'BALANCE SHEET', note: 7, label: 'Biological Assets other than Bearer Plants', cy: r2(nca[7]), py: 0 },
      { section: 'BALANCE SHEET', note: 8, label: 'Financial Assets — Investments (Non-Current)', cy: r2(nca[8]), py: 0 },
      { section: 'BALANCE SHEET', note: 9, label: 'Financial Assets — Trade Receivables (Non-Current)', cy: r2(nca[9]), py: 0 },
      { section: 'BALANCE SHEET', note: 10, label: 'Financial Assets — Loans & Security Deposits', cy: r2(nca[10]), py: 0 },
      { section: 'BALANCE SHEET', note: 11, label: 'Other Non-Current Financial Assets', cy: r2(nca[11]), py: 0 },
      { section: 'BALANCE SHEET', note: 12, label: 'Deferred Tax Assets (Net)', cy: r2(nca[12]), py: 0 },
      { section: 'BALANCE SHEET', note: 13, label: 'Other Non-Current Assets', cy: r2(nca[13]), py: 0 },
      { section: 'BALANCE SHEET', note: '', label: 'Total Non-Current Assets', cy: totalNonCurrentAssets, py: 0, isTotal: true },
      { section: 'BALANCE SHEET', note: '', label: '(2) Current Assets', cy: 0, py: 0, isHeader: true },
      { section: 'BALANCE SHEET', note: 14, label: 'Inventories (Closing Stock)', cy: r2(ca[14]), py: 0 },
      { section: 'BALANCE SHEET', note: 15, label: 'Financial Assets — Current Investments', cy: r2(ca[15]), py: 0 },
      { section: 'BALANCE SHEET', note: 16, label: 'Financial Assets — Trade Receivables', cy: r2(ca[16]), py: 0 },
      { section: 'BALANCE SHEET', note: 17, label: 'Cash and Cash Equivalents (Cash-in-Hand)', cy: r2(ca[17]), py: 0 },
      { section: 'BALANCE SHEET', note: 18, label: 'Bank Balances other than Cash Equivalents', cy: r2(ca[18]), py: 0 },
      { section: 'BALANCE SHEET', note: 19, label: 'Current Loans & Advances', cy: r2(ca[19]), py: 0 },
      { section: 'BALANCE SHEET', note: 20, label: 'Other Current Financial Assets', cy: r2(ca[20]), py: 0 },
      { section: 'BALANCE SHEET', note: 21, label: 'Other Current Assets (GST ITC, Prepaid, etc.)', cy: r2(ca[21]), py: 0 },
      { section: 'BALANCE SHEET', note: '', label: 'Total Current Assets', cy: totalCurrentAssets, py: 0, isTotal: true },
      { section: 'BALANCE SHEET', note: '', label: 'TOTAL ASSETS', cy: totalAssets, py: 0, isTotal: true },
      { section: 'BALANCE SHEET', note: '', label: 'II. EQUITY AND LIABILITIES — Equity', cy: 0, py: 0, isHeader: true },
      { section: 'BALANCE SHEET', note: 22, label: 'Equity Share Capital / Owners Capital', cy: r2(shareCapitalCy), py: 0 },
      { section: 'BALANCE SHEET', note: 23, label: 'Other Equity (Reserves, Surplus & Current PAT)', cy: otherEquityClosingCy, py: 0 },
      { section: 'BALANCE SHEET', note: '', label: 'Total Equity', cy: totalEquity, py: 0, isTotal: true },
      { section: 'BALANCE SHEET', note: '', label: '(1) Non-Current Liabilities', cy: 0, py: 0, isHeader: true },
      { section: 'BALANCE SHEET', note: 24, label: 'Financial Liabilities — Long-Term Borrowings', cy: r2(ncl[24]), py: 0 },
      { section: 'BALANCE SHEET', note: 25, label: 'Lease Liabilities (Non-Current)', cy: r2(ncl[25]), py: 0 },
      { section: 'BALANCE SHEET', note: 26, label: 'Other Non-Current Financial Liabilities', cy: r2(ncl[26]), py: 0 },
      { section: 'BALANCE SHEET', note: 27, label: 'Long-Term Provisions', cy: r2(ncl[27]), py: 0 },
      { section: 'BALANCE SHEET', note: 28, label: 'Deferred Tax Liabilities (Net)', cy: r2(ncl[28]), py: 0 },
      { section: 'BALANCE SHEET', note: 29, label: 'Government Grants (Non-Current)', cy: r2(ncl[29]), py: 0 },
      { section: 'BALANCE SHEET', note: 30, label: 'Other Non-Current Liabilities', cy: r2(ncl[30]), py: 0 },
      { section: 'BALANCE SHEET', note: '', label: 'Total Non-Current Liabilities', cy: totalNonCurrentLiab, py: 0, isTotal: true },
      { section: 'BALANCE SHEET', note: '', label: '(2) Current Liabilities', cy: 0, py: 0, isHeader: true },
      { section: 'BALANCE SHEET', note: 31, label: 'Financial Liabilities — Short-Term Borrowings', cy: r2(cl[31]), py: 0 },
      { section: 'BALANCE SHEET', note: 32, label: 'Lease Liabilities (Current)', cy: r2(cl[32]), py: 0 },
      { section: 'BALANCE SHEET', note: 33, label: 'Trade Payables — Dues of Micro & Small Enterprises (MSME)', cy: r2(cl[33]), py: 0 },
      { section: 'BALANCE SHEET', note: 34, label: 'Trade Payables — Dues of Creditors Other than MSME', cy: r2(cl[34]), py: 0 },
      { section: 'BALANCE SHEET', note: 35, label: 'Other Current Financial Liabilities', cy: r2(cl[35]), py: 0 },
      { section: 'BALANCE SHEET', note: 36, label: 'Other Current Liabilities (Customer Advances)', cy: r2(cl[36]), py: 0 },
      { section: 'BALANCE SHEET', note: 37, label: 'Statutory Dues Payable (GST / TDS / PF / ESI)', cy: r2(cl[37]), py: 0 },
      { section: 'BALANCE SHEET', note: 38, label: 'Short-Term Provisions', cy: r2(cl[38]), py: 0 },
      { section: 'BALANCE SHEET', note: 39, label: 'Current Tax Liabilities (Net)', cy: r2(cl[39]), py: 0 },
      { section: 'BALANCE SHEET', note: 40, label: 'Other Liabilities (Current)', cy: r2(cl[40]), py: 0 },
      { section: 'BALANCE SHEET', note: '', label: 'Total Current Liabilities', cy: totalCurrentLiab, py: 0, isTotal: true },
      { section: 'BALANCE SHEET', note: '', label: 'TOTAL EQUITY AND LIABILITIES', cy: totalEquityAndLiab, py: 0, isTotal: true },
    ];

    const plRows: Array<{ section: string; note: number | string; label: string; cy: number; py: number; isHeader?: boolean; isTotal?: boolean }> = [
      { section: 'PROFIT & LOSS', note: 41, label: 'I. Revenue from Operations', cy: revenueOps, py: 0 },
      { section: 'PROFIT & LOSS', note: 42, label: 'II. Other Income', cy: otherIncome, py: 0 },
      { section: 'PROFIT & LOSS', note: '', label: 'III. Total Income (I + II)', cy: totalIncome, py: 0, isTotal: true },
      { section: 'PROFIT & LOSS', note: '', label: 'IV. Expenses', cy: 0, py: 0, isHeader: true },
      { section: 'PROFIT & LOSS', note: 43, label: 'Cost of Materials Consumed', cy: r2(costOfMaterials), py: 0 },
      { section: 'PROFIT & LOSS', note: 44, label: 'Purchases of Stock-in-Trade', cy: r2(purchasesStock), py: 0 },
      { section: 'PROFIT & LOSS', note: 45, label: 'Changes in Inventories of Finished Goods / Stock-in-Trade', cy: changeInInventory, py: 0 },
      { section: 'PROFIT & LOSS', note: 46, label: 'Employee Benefits Expense', cy: r2(employeeExp), py: 0 },
      { section: 'PROFIT & LOSS', note: 47, label: 'Finance Costs', cy: r2(financeCosts), py: 0 },
      { section: 'PROFIT & LOSS', note: 48, label: 'Depreciation and Amortisation Expense', cy: r2(depreciation), py: 0 },
      { section: 'PROFIT & LOSS', note: 49, label: 'Direct Operating / Manufacturing Expenses', cy: r2(directOtherExp), py: 0 },
      { section: 'PROFIT & LOSS', note: 50, label: 'Other Expenses (Admin, Selling & Distribution)', cy: r2(otherIndirectExp), py: 0 },
      { section: 'PROFIT & LOSS', note: '', label: 'Total Expenses (IV)', cy: totalExpenses, py: 0, isTotal: true },
      { section: 'PROFIT & LOSS', note: '', label: 'V. Profit / (Loss) Before Exceptional Items & Tax (III − IV)', cy: pbet, py: 0, isTotal: true },
      { section: 'PROFIT & LOSS', note: 51, label: 'VI. Exceptional Items', cy: r2(exceptionalItems), py: 0 },
      { section: 'PROFIT & LOSS', note: '', label: 'VII. Profit / (Loss) Before Tax (PBT)', cy: pbt, py: 0, isTotal: true },
      { section: 'PROFIT & LOSS', note: 52, label: 'VIII. Tax Expense (Current & Deferred Tax)', cy: r2(taxExpense), py: 0 },
      { section: 'PROFIT & LOSS', note: '', label: 'IX. Profit / (Loss) for the Period (PAT)', cy: pat, py: 0, isTotal: true },
      { section: 'PROFIT & LOSS', note: 53, label: 'X. Other Comprehensive Income (OCI)', cy: r2(oci), py: 0 },
      { section: 'PROFIT & LOSS', note: 54, label: 'XI. Total Comprehensive Income for the Period', cy: totalComprehensiveIncome, py: 0, isTotal: true },
      { section: 'PROFIT & LOSS', note: 55, label: `XII. Earnings Per Equity Share (Basic & Diluted, FV ₹10, ${equitySharesCount.toLocaleString('en-IN')} shares)`, cy: eps, py: 0, isTotal: true },
    ];

    return {
      balanceSheetRows,
      plRows,
      totalAssets,
      totalEquityAndLiab,
      bsTallyDiff,
      shareCapitalCy: r2(shareCapitalCy),
      otherEquityOpeningCy: r2(otherEquityOpeningCy),
      dividendsOrDrawingsCy: r2(dividendsOrDrawingsCy),
      otherEquityClosingCy,
      totalComprehensiveIncome,
      pat,
      recAge: {
        lt6m: r2(recAge.lt6m),
        m6to1y: r2(recAge.m6to1y),
        y1to2: r2(recAge.y1to2),
        y2to3: r2(recAge.y2to3),
        gt3y: r2(recAge.gt3y),
        total: r2(recAge.total),
      },
      payAgeMsme: {
        lt1y: r2(payAgeMsme.lt1y),
        y1to2: r2(payAgeMsme.y1to2),
        y2to3: r2(payAgeMsme.y2to3),
        gt3y: r2(payAgeMsme.gt3y),
        total: r2(payAgeMsme.total),
      },
      payAgeOther: {
        lt1y: r2(payAgeOther.lt1y),
        y1to2: r2(payAgeOther.y1to2),
        y2to3: r2(payAgeOther.y2to3),
        gt3y: r2(payAgeOther.gt3y),
        total: r2(payAgeOther.total),
      },
      ratios,
    };
  }, [
    data,
    balancesMap,
    assetAccounts,
    equityAccounts,
    nonCurrentLiabAccounts,
    currentLiabAccounts,
    directExpenseAccounts,
    indirectExpenseAccounts,
    openingStock,
    closingStock,
    totalSalesRevenue,
    totalIndirectIncome,
    netProfit,
    periodScope,
    customTo,
    activeFyStartClean,
  ]);

  // Include dynamic Schedule-III Note header keys inside allExpandableKeysRef so Expand All expands every section & Note group
  allExpandableKeysRef.current = [
    ...allExpandableNodeKeys,
    ...scheduleIIIModel.balanceSheetRows
      .map((r, idx) => (r.isHeader ? `sch3v_bs_grp_${idx}` : null))
      .filter((k): k is string => Boolean(k)),
    ...scheduleIIIModel.plRows
      .map((r, idx) => (r.isHeader ? `sch3v_pl_grp_${idx}` : null))
      .filter((k): k is string => Boolean(k)),
  ];

  const handleExportExcel = () => {
    if (activeReport === 'CASH_FLOW') {
      const wb = buildCashFlowExcelWorkbook(cashFlowResult, data, statementPeriodLabel);
      XLSX.writeFile(wb, `CashFlow_${data.company.name.replace(/\s+/g, '_')}_${statementPeriodLabel.replace(/\s+/g, '_')}.xlsx`);
      return;
    }
    exportFinancialStatementExcel({
      reportType: activeReport,
      data,
      periodLabel: statementPeriodLabel,
      balancesMap,
      allMergedAccounts,
      openingStock,
      closingStock,
      grossProfit,
      netProfit,
      totalAssetsCalculated,
      totalLiabilitiesAndEquity,
      tbOptions: {
        showOpening: tbShowOpening,
        showTransactions: tbShowTransactions,
        showClosing: tbShowClosing,
      },
    });
  };

  const statementTabs: ModuleHeaderTab[] = [
    { id: 'TRADING_PL', label: isHindi ? 'व्यापारिक व P&L' : 'Trading & P&L', shortcutTitle: 'Alt+1' },
    { id: 'BS', label: isHindi ? 'बैलेंस शीट' : 'Balance Sheet', shortcutTitle: 'Alt+2' },
    { id: 'TB', label: isHindi ? 'ट्रायल बैलेंस' : 'Trial Balance', shortcutTitle: 'Alt+3' },
    { id: 'CASH_FLOW', label: isHindi ? 'कैश फ्लो (AS-3)' : 'Cash Flow (AS-3)', icon: Activity, shortcutTitle: 'Alt+4' },
    { id: 'SCH34', label: isHindi ? 'Schedule III/IV' : 'Schedule III/IV', icon: Building2, shortcutTitle: 'Alt+5' },
    { id: 'SCH3_VERTICAL', label: isHindi ? 'Sch-III CY/PY' : 'Sch-III CY/PY', icon: Building2 },
  ];

  const fsActiveOptionCount =
    (periodScope !== 'ACTIVE_FY' ? 1 : 0) +
    (granularity !== 'SUMMARY' ? 1 : 0);

  const isExpandedAllActive = viewMode === 'detailed' && expandedNodes.size > 0;

  return (
    <div className="w-full space-y-3 pb-8">
      <ModuleHeaderBar
        title={isHindi ? 'वित्तीय विवरण' : 'Financial Statements'}
        badge={`${statementPeriodLabel} · ${granularity} · ${isExpandedAllActive ? (isHindi ? 'विस्तृत' : 'Detailed') : (isHindi ? 'संक्षिप्त' : 'Condensed')}`}
        tabs={statementTabs}
        activeTab={activeReport}
        onTabChange={(tabId) => setActiveReport(tabId as 'TRADING_PL' | 'BS' | 'TB' | 'CASH_FLOW' | 'SCH34' | 'SCH3_VERTICAL')}
        isHindi={isHindi}
        viewOptionsLabel={isHindi ? 'व्यू व सेटिंग्स' : 'View & Options'}
        activeFilterCount={fsActiveOptionCount}
        isViewOptionsOpen={showSettingsPopover}
        onViewOptionsOpenChange={setShowSettingsPopover}
        primaryActions={
          <div className="flex items-center gap-1.5">
            {(activeReport === 'TRADING_PL' ||
              activeReport === 'BS' ||
              activeReport === 'TB' ||
              activeReport === 'SCH34' ||
              activeReport === 'SCH3_VERTICAL') && (
              <button
                type="button"
                onClick={isExpandedAllActive ? collapseAllTreeNodes : expandAllTreeNodes}
                className={`flex items-center gap-1.5 font-bold text-xs px-2.5 py-1.5 rounded-lg border transition cursor-pointer whitespace-nowrap shrink-0 ${
                  isExpandedAllActive
                    ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500 shadow-sm'
                    : 'hv-elevated text-indigo-500 border-[var(--border-subtle)] hover:bg-indigo-500/10'
                }`}
                title={isHindi ? 'सभी स्तर खोलें / बंद करें (Alt+F1)' : 'Expand All / Collapse All hierarchy levels (Alt+F1)'}
              >
                <ListTree className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isExpandedAllActive
                    ? (isHindi ? 'बंद करें (Collapse All)' : 'Collapse All')
                    : (isHindi ? 'सभी खोलें (Expand All)' : 'Expand All')}
                </span>
              </button>
            )}
            {perms.canExportData && (
              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap shrink-0"
                title={isHindi ? 'A4 प्रिंट व PDF' : 'A4 Preview & PDF'}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isHindi ? 'A4 PDF' : 'A4 PDF'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsFullScreen(true)}
              className="flex items-center gap-1 hv-elevated hover:bg-[var(--hover-surface)] text-[var(--text-primary)] font-bold text-xs px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] transition cursor-pointer whitespace-nowrap shrink-0"
              title={isHindi ? 'फुल-स्क्रीन (F11)' : 'Full-Screen View (F11)'}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isHindi ? 'फुल-स्क्रीन' : 'Full Screen'}</span>
            </button>
          </div>
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs">
            {/* 1. Statement Period Scope (F2) */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-[var(--text-secondary)]">
                <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                <span>{isHindi ? 'रिपोर्ट अवधि (F2)' : 'Statement Period Scope (F2)'}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setPeriodScope('ACTIVE_FY')}
                  className={`px-2 py-1.5 rounded-lg font-bold border transition cursor-pointer text-[11px] ${
                    periodScope === 'ACTIVE_FY'
                      ? 'bg-indigo-600 text-white hv-keep-white border-indigo-400 shadow'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--hover-surface)]'
                  }`}
                >
                  {isHindi ? 'सक्रिय FY' : 'Active FY'}
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodScope('FY_RANGE')}
                  className={`px-2 py-1.5 rounded-lg font-bold border transition flex items-center justify-center gap-1 cursor-pointer text-[11px] ${
                    periodScope === 'FY_RANGE'
                      ? 'bg-emerald-600 text-white hv-keep-white border-emerald-400 shadow'
                      : 'hv-pill-emerald hover:brightness-95'
                  }`}
                >
                  <Globe2 className="w-3 h-3" />
                  <span>{isHindi ? 'FY-से-FY' : 'FY Range'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPeriodScope('CUSTOM_RANGE')}
                  className={`px-2 py-1.5 rounded-lg font-bold border transition cursor-pointer text-[11px] ${
                    periodScope === 'CUSTOM_RANGE'
                      ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                      : 'hv-pill-amber hover:brightness-95'
                  }`}
                >
                  {isHindi ? 'कस्टम' : 'Custom'}
                </button>
              </div>

              {periodScope === 'FY_RANGE' && (
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={fromFyStart}
                    onChange={(e) => setFromFyStart(e.target.value)}
                    className="hv-input px-2 py-1.5 rounded-lg border border-emerald-500/40 font-mono text-[11px] font-bold"
                  >
                    {availableFysAsc.map((fy) => (
                      <option key={fy.fyStart} value={fy.fyStart}>
                        From: {fy.label} ({fy.count})
                      </option>
                    ))}
                  </select>
                  <select
                    value={toFyStart}
                    onChange={(e) => setToFyStart(e.target.value)}
                    className="hv-input px-2 py-1.5 rounded-lg border border-emerald-500/40 font-mono text-[11px] font-bold"
                  >
                    {availableFysAsc.map((fy) => (
                      <option key={fy.fyStart} value={fy.fyStart}>
                        To: {fy.label} ({fy.count})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {periodScope === 'CUSTOM_RANGE' && (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="hv-input px-2 py-1 rounded-lg border border-[var(--border-subtle)] font-mono text-[11px]"
                  />
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="hv-input px-2 py-1 rounded-lg border border-[var(--border-subtle)] font-mono text-[11px]"
                  />
                </div>
              )}
            </div>

            {/* 3. Report Details Granularity */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--border-primary)]">
              <div className="flex items-center gap-1.5 font-bold text-[var(--text-secondary)]">
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                <span>{isHindi ? 'रिपोर्ट विवरण अंतराल (Granularity)' : 'Report Details Granularity'}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'SUMMARY', en: 'Summary', hi: 'सारांश' },
                  { id: 'DAILY', en: 'Daily', hi: 'दैनिक' },
                  { id: 'MONTHLY', en: 'Monthly', hi: 'मासिक' },
                  { id: 'QUARTERLY', en: 'Quarterly', hi: 'तिमाही' },
                  { id: 'YEARLY', en: 'Yearly', hi: 'वार्षिक' }
                ] as { id: ReportGranularity; en: string; hi: string }[]).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setGranularity(opt.id);
                      setExpandedPeriodKey(null);
                    }}
                    className={`px-2 py-1 rounded-lg font-bold border transition cursor-pointer text-[11px] ${
                      granularity === opt.id
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--hover-surface)]'
                    }`}
                  >
                    {isHindi ? opt.hi : opt.en}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Exports, Print & Valuation Rules */}
            <div className="pt-2 border-t border-[var(--border-primary)] flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setShowSettingsPopover(false);
                  setSettingsNotice(null);
                  setClosingStockDraft(
                    fullSource.company.manualClosingStock !== undefined
                      ? String(fullSource.company.manualClosingStock)
                      : String(Math.round(autoComputedClosingStock * 100) / 100)
                  );
                  setShowReportSettings(true);
                }}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[11px] cursor-pointer"
              >
                {isHindi ? 'मूल्यांकन व TB नियम' : 'Valuation & TB Rules'}
              </button>
              {perms.canExportData && (
                <>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-[11px] cursor-pointer flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      printFinancialStatementReport(activeReport, data, isHindi, statementPeriodLabel, {
                        showOpening: tbShowOpening,
                        showTransactions: tbShowTransactions,
                        showClosing: tbShowClosing
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg hv-elevated border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-[11px] cursor-pointer flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                </>
              )}
            </div>
          </div>
        }
      />

      {/* Slim 1-Row Zero-Difference Accounting Integrity Strip */}
      <div
        className={`rounded-xl px-3.5 py-2 border flex flex-wrap items-center justify-between gap-2 text-xs ${
          headerReconciliation.isVerified
            ? 'hv-pill-emerald'
            : 'hv-pill-amber'
        }`}
      >
        <div className="flex items-center gap-1.5 font-bold">
          {headerReconciliation.isVerified ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>
            {headerReconciliation.isVerified
              ? isHindi
                ? 'शून्य-अंतर लेखा सत्यापित'
                : 'Zero-Difference Books Verified (TB & BS Reconciled)'
              : isHindi
              ? 'खाता मिलान चेतावनी'
              : 'Reconciliation Diagnostic Notice'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
          <span>
            TB:{' '}
            <strong className="text-[var(--text-primary)]">
              {formatCurrency(headerReconciliation.tbDr, currency)}
            </strong>
          </span>
          <span>
            BS:{' '}
            <strong className="text-[var(--text-primary)]">
              {formatCurrency(headerReconciliation.bsDisplay, currency)}
            </strong>
          </span>
          <span>
            Diff:{' '}
            <strong className={Math.abs(headerReconciliation.bsDiff) < 0.01 && Math.abs(headerReconciliation.tbDiff) < 0.01 ? 'text-emerald-500' : 'text-rose-500'}>
              {formatCurrency(Math.max(Math.abs(headerReconciliation.tbDiff), Math.abs(headerReconciliation.bsDiff)), currency)}
            </strong>
          </span>
          <span className="text-[var(--text-muted)]">
            (TB Diff: {formatCurrency(Math.abs(headerReconciliation.tbDiff), currency)} • BS Diff: {formatCurrency(Math.abs(headerReconciliation.bsDiff), currency)})
          </span>
          {Math.abs(headerReconciliation.openingDiff) >= 0.01 && (
            <span className="text-amber-500">
              Op. Diff: <strong>{formatCurrency(Math.abs(headerReconciliation.openingDiff), currency)}</strong>
            </span>
          )}
          {headerReconciliation.suspenseBalance >= 0.01 && (
            <span className="text-amber-500">
              Suspense: <strong>{formatCurrency(headerReconciliation.suspenseBalance, currency)}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Report Workspace (shared between Inline & Full-Screen View) */}
      {(() => {
        const reportWorkspaceBody = (
          <div className={isFullScreen ? 'flex-1 min-h-0 overflow-auto space-y-4 pr-1' : 'space-y-4'}>

      {/* PERIODIC BREAKDOWN SCHEDULE (Daily / Monthly / Quarterly / Yearly) */}
      {granularity !== 'SUMMARY' && (
        <div className="hv-surface border border-amber-500/40 rounded-2xl p-4 md:p-5 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-primary)] pb-3">
            <div>
              <h3 className="text-sm font-black text-amber-500 flex items-center gap-2 flex-wrap">
                <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                <span>
                  {granularity === 'DAILY'
                    ? (isHindi ? 'दैनिक (Daily) वित्तीय विश्लेषण एवं वाउचर विवरण' : 'Daily Chronological Financial Breakdown')
                    : granularity === 'MONTHLY'
                      ? (isHindi ? 'मासिक (Monthly) वित्तीय विश्लेषण एवं तुलना' : 'Monthly Financial Breakdown & Trends')
                      : granularity === 'QUARTERLY'
                        ? (isHindi ? 'तिमाही (Quarterly Q1–Q4) वित्तीय विश्लेषण' : 'Quarterly Financial Breakdown (Q1–Q4)')
                        : (isHindi ? 'वार्षिक (Yearly FY-Wise) वित्तीय तुलना' : 'Yearly Financial Breakdown (FY-Wise)')}
                </span>
                <span className="hv-pill-amber border text-[11px] font-mono px-2 py-0.5 rounded-full">
                  {periodicRows.length} {isHindi ? 'अवधियाँ' : 'Periods'}
                </span>
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {isHindi
                  ? 'किसी भी पंक्ति पर क्लिक करके उस दिन/माह/तिमाही/वर्ष के सभी बिल व वाउचर देखें'
                  : 'Click any period row to drill down into exact invoices, purchases, vouchers & notes'}
              </p>
            </div>

            {perms.canExportData && (
              <button
                type="button"
                onClick={handleExportPeriodicCsv}
                disabled={periodicRows.length === 0}
                className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white hv-keep-white font-extrabold text-xs px-3.5 py-2 rounded-xl shadow transition cursor-pointer self-start sm:self-auto"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isHindi ? 'CSV एक्सपोर्ट करें' : `Export ${granularity} CSV`}</span>
              </button>
            )}
          </div>

          {periodicRows.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--text-muted)] hv-elevated rounded-xl border border-[var(--border-primary)]">
              {isHindi
                ? 'चयनित अवधि में कोई लेनदेन नहीं मिला।'
                : 'No transactions found in the selected period scope.'}
            </div>
          ) : (
            <div className={isFullScreen ? 'flex-1 min-h-0 overflow-auto' : 'overflow-x-auto'}>
              <table className="w-full text-left text-sm text-[var(--text-secondary)] min-w-[920px] tabular-nums">
                <thead className="hv-elevated text-[var(--text-secondary)] font-bold text-xs uppercase border-b border-[var(--border-subtle)]">
                  <tr>
                    <th className="p-2.5 w-8"></th>
                    <th className="p-2.5">{isHindi ? 'अवधि (Period)' : 'Period'}</th>
                    <th className="p-2.5 text-center">{isHindi ? 'एंट्रीज़' : 'Txns'}</th>
                    {activeReport === 'BS' ? (
                      <>
                        <th className="p-2.5 text-right">Fixed Assets</th>
                        <th className="p-2.5 text-right">Current Assets</th>
                        <th className="p-2.5 text-right">Total Assets</th>
                        <th className="p-2.5 text-right">Liabilities</th>
                        <th className="p-2.5 text-right">Capital + P&amp;L</th>
                      </>
                    ) : activeReport === 'TB' || activeReport === 'SCH34' ? (
                      <>
                        <th className="p-2.5 text-right">{isHindi ? 'अवधि डेबिट (DR)' : 'Period Debit (DR)'}</th>
                        <th className="p-2.5 text-right">{isHindi ? 'अवधि क्रेडिट (CR)' : 'Period Credit (CR)'}</th>
                        <th className="p-2.5 text-right">{isHindi ? 'बिक्री (Sales)' : 'Sales Rev.'}</th>
                        <th className="p-2.5 text-right">Output GST</th>
                        <th className="p-2.5 text-right">Input GST</th>
                      </>
                    ) : (
                      <>
                        <th className="p-2.5 text-right">{isHindi ? 'बिक्री आय' : 'Sales Revenue'}</th>
                        <th className="p-2.5 text-right">{isHindi ? 'प्रत्यक्ष व्यय/खरीद' : 'Direct Costs'}</th>
                        <th className="p-2.5 text-right">{isHindi ? 'सकल लाभ' : 'Gross Profit'}</th>
                        <th className="p-2.5 text-right">{isHindi ? 'अप्रत्यक्ष व्यय' : 'Indirect Exp.'}</th>
                        <th className="p-2.5 text-right">{isHindi ? 'शुद्ध लाभ / हानि' : 'Net Profit'}</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {periodicRows.map((row) => {
                    const isOpen = expandedPeriodKey === row.key;
                    return (
                      <React.Fragment key={row.key}>
                        <tr
                          onClick={() => setExpandedPeriodKey(isOpen ? null : row.key)}
                          className={`hover:bg-[var(--hover-surface)] transition cursor-pointer ${isOpen ? 'bg-indigo-500/10' : ''}`}
                        >
                          <td className="p-2.5 text-[var(--text-muted)]">
                            {isOpen ? <ChevronDown className="w-4 h-4 text-amber-500" /> : <ChevronRight className="w-4 h-4" />}
                          </td>
                          <td className="p-2.5">
                            <div className="font-bold text-[var(--text-primary)]">{row.label}</div>
                            <div className="text-[10px] text-[var(--text-muted)] font-mono">{row.subLabel}</div>
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="hv-pill-indigo font-mono font-bold px-2 py-0.5 rounded border">
                              {row.txCount}
                            </span>
                          </td>
                          {activeReport === 'BS' ? (
                            <>
                              <td className="p-2.5 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(row.fixedAssets, currency)}</td>
                              <td className="p-2.5 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(row.currentAssets, currency)}</td>
                              <td className="p-2.5 text-right font-mono font-bold text-emerald-500">{formatCurrency(row.totalAssets, currency)}</td>
                              <td className="p-2.5 text-right font-mono text-rose-500">{formatCurrency(row.totalLiabilities, currency)}</td>
                              <td className="p-2.5 text-right font-mono font-bold text-indigo-500">{formatCurrency(row.totalEquityWithProfit, currency)}</td>
                            </>
                          ) : activeReport === 'TB' || activeReport === 'SCH34' ? (
                            <>
                              <td className="p-2.5 text-right font-mono font-bold text-emerald-500">{formatCurrency(row.periodDebit, currency)}</td>
                              <td className="p-2.5 text-right font-mono font-bold text-indigo-500">{formatCurrency(row.periodCredit, currency)}</td>
                              <td className="p-2.5 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(row.salesRevenue, currency)}</td>
                              <td className="p-2.5 text-right font-mono text-amber-500">{formatCurrency(row.outputGst, currency)}</td>
                              <td className="p-2.5 text-right font-mono text-sky-500">{formatCurrency(row.inputGst, currency)}</td>
                            </>
                          ) : (
                            <>
                              <td className="p-2.5 text-right font-mono font-semibold text-emerald-500">{formatCurrency(row.salesRevenue, currency)}</td>
                              <td className="p-2.5 text-right font-mono text-amber-500">{formatCurrency(row.directExpenses, currency)}</td>
                              <td className={`p-2.5 text-right font-mono font-bold ${row.grossProfit >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                {formatCurrency(row.grossProfit, currency)}
                              </td>
                              <td className="p-2.5 text-right font-mono text-rose-500">{formatCurrency(row.indirectExpenses, currency)}</td>
                              <td className={`p-2.5 text-right font-mono font-extrabold ${row.netProfit >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                {formatCurrency(row.netProfit, currency)}
                              </td>
                            </>
                          )}
                        </tr>

                        {isOpen && (
                          <tr className="hv-elevated">
                            <td colSpan={8} className="p-3 border-t border-[var(--border-primary)]">
                              <div className="text-[11px] font-bold text-indigo-500 mb-2 flex items-center justify-between">
                                <span>
                                  {row.label} — {row.items.length} {isHindi ? 'लेनदेन विवरण' : 'Transactions'}
                                </span>
                                <span className="font-mono text-[var(--text-muted)]">
                                  Sales: {row.invoiceCount} • Purchase: {row.purchaseCount} • Vouchers: {row.voucherCount} • Notes: {row.noteCount}
                                </span>
                              </div>
                                <div className="overflow-auto max-h-[380px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                                <table className="w-full text-sm text-left tabular-nums">
                                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-bold text-xs uppercase border-b border-slate-200 dark:border-slate-800">
                                    <tr>
                                      <th className="p-2">Date</th>
                                      <th className="p-2">Ref No</th>
                                      <th className="p-2">Type</th>
                                      <th className="p-2">Party / Particulars</th>
                                      <th className="p-2 text-right">Taxable</th>
                                      <th className="p-2 text-right">GST</th>
                                      <th className="p-2 text-right">Amount</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[var(--border-primary)]">
                                    {row.items.map(item => {
                                      const handleInspectPeriodicItem = () => {
                                        if (item.kind === 'SALES') {
                                          const rec = (data.invoices || []).find(x => x.id === item.id);
                                          if (rec) setDetailModalPayload({ kind: 'TRANSACTION_DETAIL', title: `Sales Invoice #${rec.invoiceNumber}`, voucherKind: 'SALES', record: rec });
                                        } else if (item.kind === 'PURCHASE') {
                                          const rec = (data.purchaseInvoices || []).find(x => x.id === item.id);
                                          if (rec) setDetailModalPayload({ kind: 'TRANSACTION_DETAIL', title: `Purchase Bill #${rec.billNumber}`, voucherKind: 'PURCHASE', record: rec });
                                        } else if (item.kind === 'VOUCHER') {
                                          const rec = (data.vouchers || []).find(x => x.id === item.id);
                                          if (rec) setDetailModalPayload({ kind: 'TRANSACTION_DETAIL', title: `${rec.type} Voucher #${rec.voucherNumber}`, voucherKind: 'VOUCHER', record: rec });
                                        } else if (item.kind === 'NOTE') {
                                          const rec = (data.debitCreditNotes || []).find(x => x.id === item.id);
                                          if (rec) setDetailModalPayload({ kind: 'TRANSACTION_DETAIL', title: `${rec.type} #${rec.noteNumber}`, voucherKind: rec.type, record: rec });
                                        }
                                      };
                                      return (
                                        <tr
                                          key={item.id}
                                          onClick={handleInspectPeriodicItem}
                                          className="hover:bg-indigo-500/10 cursor-pointer transition group"
                                        >
                                          <td className="p-2 font-mono text-[var(--text-muted)]">{item.date}</td>
                                          <td className="p-2 font-mono font-bold text-indigo-500 group-hover:underline">{item.refNo}</td>
                                          <td className="p-2">
                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold hv-pill-slate border">
                                              {item.subType}
                                            </span>
                                          </td>
                                          <td className="p-2 text-[var(--text-secondary)]">{item.partyOrParticulars}</td>
                                          <td className="p-2 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(item.taxableValue, currency)}</td>
                                          <td className="p-2 text-right font-mono text-amber-500">{formatCurrency(item.gstAmount, currency)}</td>
                                          <td className="p-2 text-right font-mono font-bold text-[var(--text-primary)]">{formatCurrency(item.amount, currency)}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                {activeReport !== 'BS' && (
                  <tfoot className="hv-elevated font-bold text-[var(--text-primary)] border-t-2 border-[var(--border-subtle)]">
                    <tr>
                      <td colSpan={2} className="p-2.5 text-right uppercase">
                        {isHindi ? 'कुल अवधि योग:' : 'Period Breakdown Total:'}
                      </td>
                      <td className="p-2.5 text-center font-mono">
                        {periodicRows.reduce((s, r) => s + r.txCount, 0)}
                      </td>
                      {activeReport === 'TB' || activeReport === 'SCH34' ? (
                        <>
                          <td className="p-2.5 text-right font-mono text-emerald-500">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.periodDebit, 0), currency)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-indigo-500">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.periodCredit, 0), currency)}
                          </td>
                          <td className="p-2.5 text-right font-mono">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.salesRevenue, 0), currency)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-amber-500">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.outputGst, 0), currency)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-sky-500">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.inputGst, 0), currency)}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="p-2.5 text-right font-mono text-emerald-500">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.salesRevenue, 0), currency)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-amber-500">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.directExpenses, 0), currency)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-emerald-500">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.grossProfit, 0), currency)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-rose-500">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.indirectExpenses, 0), currency)}
                          </td>
                          <td className="p-2.5 text-right font-mono text-emerald-500">
                            {formatCurrency(periodicRows.reduce((s, r) => s + r.netProfit, 0), currency)}
                          </td>
                        </>
                      )}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      )}

      {/* REPORT 1: TRADING & PROFIT & LOSS ACCOUNT */}
      {activeReport === 'TRADING_PL' && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 md:p-6 shadow-xl space-y-6">
          <div className="text-center border-b border-[var(--border-primary)] pb-4">
            <h2 className="text-base md:text-lg font-black text-[var(--text-primary)]">{getSafeCompanyDisplayName(data.company)}</h2>
            <h3 className="text-xs md:text-sm font-bold text-indigo-500 uppercase tracking-wider mt-1">
              Trading and Profit & Loss Account (व्यापारिक तथा लाभ व हानि खाता)
            </h3>
            <p className="text-[11px] md:text-xs text-[var(--text-muted)]">{statementPeriodLabel}</p>
          </div>

          {/* SECTION A: TRADING ACCOUNT */}
          <div className="space-y-3 hv-elevated p-4 rounded-xl border border-[var(--border-primary)]">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2 gap-2">
              <h4 className="text-xs font-black text-amber-800 dark:text-amber-300 uppercase tracking-wider flex items-center gap-2 min-w-0 truncate">
                <Boxes className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span className="truncate">1. Trading Account Section (व्यापारिक विवरण)</span>
              </h4>
              <span className="text-[10px] text-slate-600 dark:text-slate-400 font-mono shrink-0">Gross Income & Cost of Goods</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm tabular-nums">
              {/* Trading Debit Side */}
              <div className="space-y-2 bg-[var(--bg-surface)] p-3 rounded-lg border border-[var(--border-primary)]">
                <div className="font-bold text-[var(--text-primary)] border-b border-[var(--border-primary)] pb-1 flex justify-between">
                  <span>Dr. Particulars (डेबिट व्यय एवं प्रारम्भिक स्टॉक)</span>
                  <span>Amount ({currency})</span>
                </div>
                <div
                  onClick={() => setDetailModalPayload({
                    kind: 'STOCK_VALUATION',
                    stockType: 'OPENING',
                    title: isHindi ? 'प्रारम्भिक स्टॉक आइटम विवरण (Opening Stock Details)' : 'Opening Stock Valuation Breakdown',
                    subtitle: statementPeriodLabel,
                    accInventoryOpening: openingStock
                  })}
                  className="flex justify-between items-center py-1.5 border-b border-[var(--border-primary)] text-[var(--text-secondary)] hover:bg-indigo-500/10 hover:text-indigo-500 px-1.5 rounded cursor-pointer transition group"
                >
                  <span className="flex items-center gap-1">
                    <span>To Opening Stock (प्रारम्भिक स्टॉक)</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-indigo-500" />
                  </span>
                  <span className="font-mono font-semibold">{formatCurrency(openingStock, currency)}</span>
                </div>
                <div className="rounded-lg border border-[var(--border-primary)] overflow-hidden">
                  <div
                    onClick={(e) => toggleTreeNode('pg_direct_exp', e)}
                    className="flex justify-between items-center py-1.5 px-2 text-amber-500 font-semibold hv-elevated hover:bg-amber-500/15 cursor-pointer transition group"
                  >
                    <span className="flex items-center gap-1.5">
                      {isNodeExpanded('pg_direct_exp') ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>To Purchases & Direct Expenses (खरीद व प्रत्यक्ष व्यय)</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openGroupDrilldown(
                            isHindi ? 'प्रत्यक्ष व्यय व खरीद लेज़र विवरण (Direct Expenses & Purchases)' : 'Direct Expenses & Purchases Breakdown',
                            directExpenseAccounts,
                            { metricLabel: isHindi ? 'कुल प्रत्यक्ष व्यय व खरीद' : 'Total Direct Expenses', metricValue: totalDirectExpenses }
                          );
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-amber-500/40 hover:bg-amber-500/20 cursor-pointer"
                      >
                        {isHindi ? 'डिटेल' : 'Drill'}
                      </button>
                      <span className="font-mono font-bold">{formatCurrency(totalDirectExpenses, currency)}</span>
                    </div>
                  </div>
                  {isNodeExpanded('pg_direct_exp') && (
                    <div className="p-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]">
                      {renderTreeSubGroups(directExpTree, 'pl', 'text-amber-500')}
                    </div>
                  )}
                </div>
                <div
                  onClick={() => openGroupDrilldown(
                    isHindi ? 'कुल प्रत्यक्ष लागत विवरण (Trading Debit Side)' : 'Total Direct Costs Breakdown',
                    directExpenseAccounts,
                    { metricLabel: isHindi ? 'कुल प्रत्यक्ष लागत' : 'Total Direct Costs', metricValue: totalTradingDebit }
                  )}
                  className="flex justify-between font-bold text-amber-800 dark:text-amber-300 pt-2 border-t border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 p-2 rounded cursor-pointer transition"
                >
                  <span>Total Direct Costs:</span>
                  <span className="font-mono">{formatCurrency(totalTradingDebit, currency)}</span>
                </div>
              </div>

              {/* Trading Credit Side */}
              <div className="space-y-2 bg-[var(--bg-surface)] p-3 rounded-lg border border-[var(--border-primary)]">
                <div className="font-bold text-[var(--text-primary)] border-b border-[var(--border-primary)] pb-1 flex justify-between">
                  <span>Cr. Particulars (क्रेडिट बिक्री एवं अंतिम स्टॉक)</span>
                  <span>Amount ({currency})</span>
                </div>
                <div className="rounded-lg border border-[var(--border-primary)] overflow-hidden">
                  <div
                    onClick={(e) => toggleTreeNode('pg_sales_rev', e)}
                    className="flex justify-between items-center py-1.5 px-2 text-emerald-500 font-semibold hv-elevated hover:bg-emerald-500/15 cursor-pointer transition group"
                  >
                    <span className="flex items-center gap-1.5">
                      {isNodeExpanded('pg_sales_rev') ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>By Sales & Direct Revenues (कुल बिक्री एवं प्रत्यक्ष आय)</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openGroupDrilldown(
                            isHindi ? 'बिक्री एवं प्रत्यक्ष आय लेज़र विवरण (Sales & Direct Revenues)' : 'Sales & Direct Revenues Breakdown',
                            salesAccounts,
                            { metricLabel: isHindi ? 'कुल बिक्री एवं प्रत्यक्ष आय' : 'Total Sales Revenue', metricValue: totalSalesRevenue }
                          );
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-emerald-500/40 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        {isHindi ? 'डिटेल' : 'Drill'}
                      </button>
                      <span className="font-mono font-bold">{formatCurrency(totalSalesRevenue, currency)}</span>
                    </div>
                  </div>
                  {isNodeExpanded('pg_sales_rev') && (
                    <div className="p-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]">
                      {renderTreeSubGroups(salesTree, 'pl', 'text-emerald-500')}
                    </div>
                  )}
                </div>
                <div className="border-b border-[var(--border-primary)] rounded">
                  <div className="flex justify-between items-center py-1.5 text-emerald-500 font-semibold hover:bg-emerald-500/10 px-1.5 rounded transition group">
                    <button
                      type="button"
                      onClick={() => setDetailModalPayload({
                        kind: 'STOCK_VALUATION',
                        stockType: 'CLOSING',
                        title: isHindi ? 'अंतिम स्टॉक आइटम विवरण (Closing Stock Valuation)' : 'Closing Stock Valuation Breakdown',
                        subtitle: statementPeriodLabel
                      })}
                      className="flex items-center gap-1 text-left cursor-pointer"
                    >
                      <span>By Closing Stock (अंतिम स्टॉक)</span>
                      <ChevronRight className="w-3.5 h-3.5 opacity-75 group-hover:translate-x-0.5 transition-transform" />
                    </button>
                    <div className="flex items-center gap-2">
                      {!perms.isReadOnly && (
                        <button
                          type="button"
                          onClick={() => {
                            setClosingStockDraft(String(closingStock));
                            setEditingClosingStock(prev => !prev);
                          }}
                          className="text-[11px] font-bold px-2 py-0.5 rounded hv-pill-amber border cursor-pointer"
                          title={isHindi ? 'मैनुअल क्लोजिंग स्टॉक ओवरराइड' : 'Edit / Override Closing Stock'}
                        >
                          {isManualClosingStock ? (isHindi ? 'मैनुअल (बदलें)' : 'Manual (Edit)') : (isHindi ? 'ओवरराइड' : 'Edit / Override')}
                        </button>
                      )}
                      <span className="font-mono">{formatCurrency(closingStock, currency)}</span>
                    </div>
                  </div>
                  {editingClosingStock && !perms.isReadOnly && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 pt-1 hv-elevated border-t border-[var(--border-primary)] text-xs">
                      <span className="text-[var(--text-muted)]">
                        {isHindi ? `ऑटो स्टॉक: ${formatCurrency(effectiveAutoClosingStock, currency)}` : `Auto Stock Value: ${formatCurrency(effectiveAutoClosingStock, currency)}`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="0.01"
                          value={closingStockDraft}
                          onChange={(e) => setClosingStockDraft(e.target.value)}
                          placeholder="0.00"
                          className="w-32 hv-input border border-amber-500/50 rounded px-2 py-1 text-right font-mono focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const parsed = parseFloat(closingStockDraft);
                            if (Number.isFinite(parsed)) {
                              applyClosingStockSetting('MANUAL', parsed);
                              setEditingClosingStock(false);
                            }
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold cursor-pointer"
                        >
                          {isHindi ? 'सहेजें' : 'Apply'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            applyClosingStockSetting('AUTO');
                            setEditingClosingStock(false);
                          }}
                          className="px-2.5 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold cursor-pointer"
                        >
                          {isHindi ? 'ऑटो रीसेट' : 'Use Auto'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex justify-between font-bold text-emerald-500 pt-2 border-t border-[var(--border-subtle)] hv-elevated p-1.5 rounded">
                  <span>Total Trading Credits:</span>
                  <span className="font-mono">{formatCurrency(totalTradingCredit, currency)}</span>
                </div>
              </div>
            </div>

            {/* Gross Profit / Loss Banner */}
            <div
              onClick={() => openGroupDrilldown(
                isHindi ? 'सकल लाभ गणना विवरण (Trading Account Ledgers)' : 'Gross Profit / Trading Account Breakdown',
                [...salesAccounts, ...directExpenseAccounts],
                {
                  formulaHint: `(${formatCurrency(totalSalesRevenue, currency)} Sales + ${formatCurrency(closingStock, currency)} Closing) - (${formatCurrency(openingStock, currency)} Opening + ${formatCurrency(totalDirectExpenses, currency)} Direct Exp)`,
                  metricLabel: grossProfit >= 0 ? 'Gross Profit' : 'Gross Loss',
                  metricValue: grossProfit
                }
              )}
              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-bold cursor-pointer hover:brightness-110 transition ${
                grossProfit >= 0 ? 'hv-pill-emerald' : 'hv-pill-rose'
              }`}
            >
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4" />
                <span>
                  {grossProfit >= 0
                    ? (isHindi ? 'सकल लाभ (Gross Profit c/d - P&L में स्थानांतरित):' : 'Gross Profit c/d (Carried to Profit & Loss A/c):')
                    : (isHindi ? 'सकल हानि (Gross Loss c/d - P&L में स्थानांतरित):' : 'Gross Loss c/d (Carried to Profit & Loss A/c):')}
                </span>
                <ChevronRight className="w-4 h-4 opacity-70" />
              </div>
              <span className="text-base font-black font-mono">{formatCurrency(Math.abs(grossProfit), currency)}</span>
            </div>
          </div>

          {/* SECTION B: PROFIT & LOSS ACCOUNT */}
          <div className="space-y-3 hv-elevated p-4 rounded-xl border border-[var(--border-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-2">
              <h4 className="text-xs font-black text-indigo-500 uppercase tracking-wider flex items-center gap-2">
                <Scale className="w-4 h-4 text-indigo-500" />
                <span>2. Profit & Loss Section (अप्रत्यक्ष आय एवं संचालन व्यय)</span>
              </h4>
              <span className="text-[10px] text-[var(--text-muted)] font-mono">Net Earning Calculation</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm tabular-nums">
              {/* P&L Expenses Side */}
              <div className="space-y-2 bg-[var(--bg-surface)] p-3 rounded-lg border border-[var(--border-primary)]">
                <div className="font-bold text-rose-500 border-b border-[var(--border-primary)] pb-1 flex justify-between">
                  <span>Dr. Indirect Expenses (अप्रत्यक्ष व्यय)</span>
                  <span>Amount ({currency})</span>
                </div>
                {grossProfit < 0 && (
                  <div
                    onClick={() => openGroupDrilldown(
                      isHindi ? 'सकल हानि गणना विवरण (Trading Account Ledgers)' : 'Gross Loss / Trading Account Breakdown',
                      [...salesAccounts, ...directExpenseAccounts],
                      { metricLabel: 'Gross Loss', metricValue: Math.abs(grossProfit) }
                    )}
                    className="flex justify-between items-center py-1 border-b border-[var(--border-primary)] text-rose-500 font-bold hover:bg-rose-500/10 px-1.5 rounded cursor-pointer transition group"
                  >
                    <span className="flex items-center gap-1">
                      <span>To Gross Loss b/d</span>
                      <ChevronRight className="w-3.5 h-3.5 opacity-70" />
                    </span>
                    <span className="font-mono">{formatCurrency(Math.abs(grossProfit), currency)}</span>
                  </div>
                )}
                <div className="rounded-lg border border-[var(--border-primary)] overflow-hidden">
                  <div
                    onClick={(e) => toggleTreeNode('pg_indirect_exp', e)}
                    className="flex justify-between items-center py-1.5 px-2 text-rose-500 font-semibold hv-elevated hover:bg-rose-500/15 cursor-pointer transition group"
                  >
                    <span className="flex items-center gap-1.5">
                      {isNodeExpanded('pg_indirect_exp') ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>To Indirect Operating Expenses (कुल अप्रत्यक्ष संचालन व्यय)</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openGroupDrilldown(
                            isHindi ? 'अप्रत्यक्ष संचालन व्यय विवरण (Indirect Expenses)' : 'Indirect Operating Expenses Breakdown',
                            indirectExpenseAccounts,
                            { metricLabel: isHindi ? 'कुल अप्रत्यक्ष व्यय' : 'Total Indirect Expenses', metricValue: totalIndirectExpenses }
                          );
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-rose-500/40 hover:bg-rose-500/20 cursor-pointer"
                      >
                        {isHindi ? 'डिटेल' : 'Drill'}
                      </button>
                      <span className="font-mono font-bold">{formatCurrency(totalIndirectExpenses, currency)}</span>
                    </div>
                  </div>
                  {isNodeExpanded('pg_indirect_exp') && (
                    <div className="p-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]">
                      {renderTreeSubGroups(indirectExpTree, 'pl', 'text-rose-500')}
                    </div>
                  )}
                </div>
                <div className="flex justify-between font-bold text-rose-500 pt-2 border-t border-[var(--border-subtle)] hv-elevated p-1.5 rounded">
                  <span>Total P&L Debits:</span>
                  <span className="font-mono">{formatCurrency(totalPlDebits, currency)}</span>
                </div>
              </div>

              {/* P&L Incomes Side */}
              <div className="space-y-2 bg-[var(--bg-surface)] p-3 rounded-lg border border-[var(--border-primary)]">
                <div className="font-bold text-emerald-500 border-b border-[var(--border-primary)] pb-1 flex justify-between">
                  <span>Cr. Incomes & Gains (अप्रत्यक्ष आय)</span>
                  <span>Amount ({currency})</span>
                </div>
                {grossProfit >= 0 && (
                  <div
                    onClick={() => openGroupDrilldown(
                      isHindi ? 'सकल लाभ गणना विवरण (Trading Account Ledgers)' : 'Gross Profit / Trading Account Breakdown',
                      [...salesAccounts, ...directExpenseAccounts],
                      { metricLabel: 'Gross Profit', metricValue: grossProfit }
                    )}
                    className="flex justify-between items-center py-1 border-b border-[var(--border-primary)] text-emerald-500 font-bold hover:bg-emerald-500/10 px-1.5 rounded cursor-pointer transition group"
                  >
                    <span className="flex items-center gap-1">
                      <span>By Gross Profit b/d</span>
                      <ChevronRight className="w-3.5 h-3.5 opacity-70" />
                    </span>
                    <span className="font-mono">{formatCurrency(grossProfit, currency)}</span>
                  </div>
                )}
                <div className="rounded-lg border border-[var(--border-primary)] overflow-hidden">
                  <div
                    onClick={(e) => toggleTreeNode('pg_indirect_rev', e)}
                    className="flex justify-between items-center py-1.5 px-2 text-emerald-500 font-semibold hv-elevated hover:bg-emerald-500/15 cursor-pointer transition group"
                  >
                    <span className="flex items-center gap-1.5">
                      {isNodeExpanded('pg_indirect_rev') ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>By Indirect Incomes & Other Gains (कुल अप्रत्यक्ष आय व लाभ)</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openGroupDrilldown(
                            isHindi ? 'अप्रत्यक्ष आय एवं लाभ विवरण (Indirect Incomes)' : 'Indirect Incomes & Other Gains Breakdown',
                            indirectRevenueAccounts,
                            { metricLabel: isHindi ? 'कुल अप्रत्यक्ष आय' : 'Total Indirect Income', metricValue: totalIndirectIncome }
                          );
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-emerald-500/40 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        {isHindi ? 'डिटेल' : 'Drill'}
                      </button>
                      <span className="font-mono font-bold">{formatCurrency(totalIndirectIncome, currency)}</span>
                    </div>
                  </div>
                  {isNodeExpanded('pg_indirect_rev') && (
                    <div className="p-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]">
                      {renderTreeSubGroups(indirectRevTree, 'pl', 'text-emerald-500')}
                    </div>
                  )}
                </div>
                <div className="flex justify-between font-bold text-emerald-500 pt-2 border-t border-[var(--border-subtle)] hv-elevated p-1.5 rounded">
                  <span>Total P&L Credits:</span>
                  <span className="font-mono">{formatCurrency(totalPlCredits, currency)}</span>
                </div>
              </div>
            </div>

            {/* Net Profit Summary Card */}
            <div
              onClick={() => openGroupDrilldown(
                isHindi ? 'शुद्ध लाभ / हानि गणना विवरण (All Revenue & Expense Ledgers)' : 'Net Profit / Loss Complete Breakdown',
                [...salesAccounts, ...indirectRevenueAccounts, ...directExpenseAccounts, ...indirectExpenseAccounts],
                {
                  formulaHint: `Gross Profit (${formatCurrency(grossProfit, currency)}) + Indirect Income (${formatCurrency(totalIndirectIncome, currency)}) - Indirect Expenses (${formatCurrency(totalIndirectExpenses, currency)})`,
                  metricLabel: netProfit >= 0 ? 'Net Profit' : 'Net Loss',
                  metricValue: netProfit
                }
              )}
              className={`p-4 rounded-xl border flex flex-col sm:flex-row items-center justify-between gap-3 cursor-pointer hover:brightness-110 transition ${
                netProfit >= 0 ? 'hv-pill-emerald' : 'hv-pill-rose'
              }`}
            >
              <div>
                <h4 className="text-sm font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>{isHindi ? 'शुद्ध लाभ / हानि (Net Profit / Loss c/f to Capital):' : 'Net Profit / Loss (Transferred to Capital):'}</span>
                  <ChevronRight className="w-4 h-4 opacity-70" />
                </h4>
                <p className="text-[11px] opacity-85 mt-0.5">
                  {isHindi ? 'संचालन तथा प्रत्यक्ष/अप्रत्यक्ष व्यय पश्चात अंतिम वित्तीय परिणाम (क्लिक करके विस्तृत विवरण देखें)' : 'Final net earnings added to Owner Capital in Balance Sheet (Click for complete ledger breakdown)'}
                </p>
              </div>
              <div className="text-2xl font-black font-mono">
                {formatCurrency(netProfit, currency)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* REPORT 2: BALANCE SHEET */}
      {activeReport === 'BS' && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 md:p-6 shadow-xl space-y-6">
          <div className="text-center border-b border-[var(--border-primary)] pb-4">
            <h2 className="text-base md:text-lg font-black text-[var(--text-primary)]">{getSafeCompanyDisplayName(data.company)}</h2>
            <h3 className="text-xs md:text-sm font-bold text-indigo-500 uppercase tracking-wider mt-1">
              Balance Sheet Statement (तुलन पत्र / संपत्ति एवं दायित्व)
            </h3>
            <p className="text-[11px] md:text-xs text-[var(--text-muted)]">Financial Year Statement - HisabVeda Double Entry Balanced Verification</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Liabilities & Capital Side */}
            <div className="space-y-3 hv-elevated p-4 rounded-xl border border-[var(--border-primary)]">
              <h4 className="text-xs font-bold text-rose-500 uppercase tracking-wider border-b border-[var(--border-primary)] pb-2 flex justify-between">
                <span>Capital & Liabilities (दायित्व एवं पूंजी)</span>
                <span>Amount ({currency})</span>
              </h4>
              <div className="space-y-2 text-sm tabular-nums">
                {/* 1. Capital & Equity Tree */}
                <div className="rounded-lg border border-[var(--border-primary)] overflow-hidden">
                  <div
                    onClick={(e) => toggleTreeNode('pg_equity', e)}
                    className="flex justify-between items-center py-1.5 px-2 text-amber-500 font-bold bg-[var(--bg-surface)] hover:bg-amber-500/15 cursor-pointer transition"
                  >
                    <span className="flex items-center gap-1.5">
                      {isNodeExpanded('pg_equity') ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>1. Capital & Equity Accounts (कुल शेयर/पार्टनर पूंजी)</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openGroupDrilldown(
                            isHindi ? 'पूंजी एवं आरक्षित कोष (Capital & Equity Accounts)' : 'Capital & Equity Accounts Breakdown',
                            equityAccounts,
                            { metricLabel: 'Total Capital & Equity', metricValue: totalCapitalEquity }
                          );
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-amber-500/40 hover:bg-amber-500/20 cursor-pointer"
                      >
                        {isHindi ? 'डिटेल' : 'Drill'}
                      </button>
                      <span className="font-mono text-[var(--text-primary)] flex items-center gap-2">
                        {smartControlSettings.showPercentShareInBalanceSheet && totalLiabilitiesAndEquity > 0.001 && (
                          <span className="text-[11px] font-semibold text-indigo-500">
                            {((Math.abs(totalCapitalEquity) / totalLiabilitiesAndEquity) * 100).toFixed(1)}%
                          </span>
                        )}
                        <span>{formatCurrency(totalCapitalEquity, currency)}</span>
                      </span>
                    </div>
                  </div>
                  {isNodeExpanded('pg_equity') && (
                    <div className="p-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]">
                      {renderTreeSubGroups(equityTree, 'bs', 'text-amber-500', totalLiabilitiesAndEquity)}
                    </div>
                  )}
                </div>

                {/* Net Profit */}
                <div
                  onClick={() => openGroupDrilldown(
                    isHindi ? 'शुद्ध लाभ / हानि विवरण (Net Profit P&L Ledgers)' : 'Net Profit Calculation Breakdown',
                    [...salesAccounts, ...indirectRevenueAccounts, ...directExpenseAccounts, ...indirectExpenseAccounts],
                    { metricLabel: netProfit >= 0 ? 'Net Profit' : 'Net Loss', metricValue: netProfit }
                  )}
                  className="flex justify-between items-center py-1.5 border hv-pill-emerald font-bold hover:brightness-110 px-2 rounded cursor-pointer transition group"
                >
                  <span className="flex items-center gap-1">
                    <span>(+) Current Period Net Profit (P&L से शुद्ध लाभ)</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-70" />
                  </span>
                  <span className="font-mono flex items-center gap-2">
                    {smartControlSettings.showPercentShareInBalanceSheet && totalLiabilitiesAndEquity > 0.001 && (
                      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        {((Math.abs(netProfit) / totalLiabilitiesAndEquity) * 100).toFixed(1)}%
                      </span>
                    )}
                    <span>{formatCurrency(netProfit, currency)}</span>
                  </span>
                </div>

                {/* 2. Non-Current Liabilities Tree */}
                {nonCurrentLiabTotal !== 0 && (
                  <div className="rounded-lg border border-[var(--border-primary)] overflow-hidden">
                    <div
                      onClick={(e) => toggleTreeNode('pg_noncurr_liab', e)}
                      className="flex justify-between items-center py-1.5 px-2 text-rose-500 font-semibold bg-[var(--bg-surface)] hover:bg-rose-500/15 cursor-pointer transition"
                    >
                      <span className="flex items-center gap-1.5">
                        {isNodeExpanded('pg_noncurr_liab') ? (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>2. Non-Current / Long-Term Liabilities (दीर्घकालिक ऋण)</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openGroupDrilldown(
                              isHindi ? 'दीर्घकालिक देनदारियाँ (Non-Current Liabilities)' : 'Non-Current / Long-Term Liabilities Breakdown',
                              nonCurrentLiabAccounts,
                              { metricLabel: 'Non-Current Liabilities', metricValue: nonCurrentLiabTotal }
                            );
                          }}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-rose-500/40 hover:bg-rose-500/20 cursor-pointer"
                        >
                          {isHindi ? 'डिटेल' : 'Drill'}
                        </button>
                        <span className="font-mono flex items-center gap-2">
                          {smartControlSettings.showPercentShareInBalanceSheet && totalLiabilitiesAndEquity > 0.001 && (
                            <span className="text-[11px] font-semibold text-indigo-500">
                              {((Math.abs(nonCurrentLiabTotal) / totalLiabilitiesAndEquity) * 100).toFixed(1)}%
                            </span>
                          )}
                          <span>{formatCurrency(nonCurrentLiabTotal, currency)}</span>
                        </span>
                      </div>
                    </div>
                    {isNodeExpanded('pg_noncurr_liab') && (
                      <div className="p-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]">
                        {renderTreeSubGroups(nonCurrentLiabTree, 'bs', 'text-rose-500', totalLiabilitiesAndEquity)}
                      </div>
                    )}
                  </div>
                )}

                {/* 3. Current Liabilities Tree */}
                <div className="rounded-lg border border-[var(--border-primary)] overflow-hidden">
                  <div
                    onClick={(e) => toggleTreeNode('pg_curr_liab', e)}
                    className="flex justify-between items-center py-1.5 px-2 text-rose-500 font-semibold bg-[var(--bg-surface)] hover:bg-rose-500/15 cursor-pointer transition"
                  >
                    <span className="flex items-center gap-1.5">
                      {isNodeExpanded('pg_curr_liab') ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>3. Current Liabilities & Trade Payables (लेनदार व चालू देनदारियां)</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openGroupDrilldown(
                            isHindi ? 'चालू देनदारियाँ व लेनदार (Current Liabilities & Payables)' : 'Current Liabilities & Trade Payables Breakdown',
                            currentLiabAccounts,
                            { metricLabel: 'Current Liabilities', metricValue: currentLiabTotal }
                          );
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-rose-500/40 hover:bg-rose-500/20 cursor-pointer"
                      >
                        {isHindi ? 'डिटेल' : 'Drill'}
                      </button>
                      <span className="font-mono flex items-center gap-2">
                        {smartControlSettings.showPercentShareInBalanceSheet && totalLiabilitiesAndEquity > 0.001 && (
                          <span className="text-[11px] font-semibold text-indigo-500">
                            {((Math.abs(currentLiabTotal) / totalLiabilitiesAndEquity) * 100).toFixed(1)}%
                          </span>
                        )}
                        <span>{formatCurrency(currentLiabTotal, currency)}</span>
                      </span>
                    </div>
                  </div>
                  {isNodeExpanded('pg_curr_liab') && (
                    <div className="p-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]">
                      {renderTreeSubGroups(currentLiabTree, 'bs', 'text-rose-500', totalLiabilitiesAndEquity)}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-between text-xs font-extrabold text-[var(--text-primary)] pt-3 border-t-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 rounded-lg">
                <span>Total Capital & Liabilities:</span>
                <span className="font-mono text-sm text-indigo-500">
                  {smartControlSettings.showPercentShareInBalanceSheet ? '100.0% · ' : ''}
                  {formatCurrency(totalLiabilitiesAndEquity, currency)}
                </span>
              </div>
            </div>

            {/* Assets Side */}
            <div className="space-y-3 hv-elevated p-4 rounded-xl border border-[var(--border-primary)]">
              <h4 className="text-xs font-bold text-emerald-500 uppercase tracking-wider border-b border-[var(--border-primary)] pb-2 flex justify-between">
                <span>Assets & Properties (परिसंपत्तियां)</span>
                <span>{smartControlSettings.showPercentShareInBalanceSheet ? `% Share · Amount (${currency})` : `Amount (${currency})`}</span>
              </h4>
              <div className="space-y-2 text-sm tabular-nums">
                {/* 1. Fixed Assets Tree */}
                <div className="rounded-lg border border-[var(--border-primary)] overflow-hidden">
                  <div
                    onClick={(e) => toggleTreeNode('pg_fixed_assets', e)}
                    className="flex justify-between items-center py-1.5 px-2 text-emerald-500 font-bold bg-[var(--bg-surface)] hover:bg-emerald-500/15 cursor-pointer transition"
                  >
                    <span className="flex items-center gap-1.5">
                      {isNodeExpanded('pg_fixed_assets') ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>1. Non-Current / Fixed Assets (कुल अचल संपत्तियां)</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openGroupDrilldown(
                            isHindi ? 'अचल संपत्तियाँ विवरण (Fixed Assets)' : 'Non-Current / Fixed Assets Breakdown',
                            fixedAssetAccounts,
                            { metricLabel: 'Fixed Assets', metricValue: fixedAssetsTotal }
                          );
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-emerald-500/40 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        {isHindi ? 'डिटेल' : 'Drill'}
                      </button>
                      <span className="font-mono text-[var(--text-primary)] flex items-center gap-2">
                        {smartControlSettings.showPercentShareInBalanceSheet && totalAssetsCalculated > 0.001 && (
                          <span className="text-[11px] font-semibold text-indigo-500">
                            {((Math.abs(fixedAssetsTotal) / totalAssetsCalculated) * 100).toFixed(1)}%
                          </span>
                        )}
                        <span>{formatCurrency(fixedAssetsTotal, currency)}</span>
                      </span>
                    </div>
                  </div>
                  {isNodeExpanded('pg_fixed_assets') && (
                    <div className="p-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]">
                      {renderTreeSubGroups(fixedAssetTree, 'bs', 'text-emerald-500', totalAssetsCalculated)}
                    </div>
                  )}
                </div>

                {/* 2. Current Assets (Tally-Style: Closing Stock + Debit Tax Credits + Sundry Debtors / Bank / Cash) */}
                {(() => {
                  const fullCurrentAssetsTotal = currentAssetsTotal + closingStock;
                  const isCurrentAssetsOpen = isNodeExpanded('pg_curr_assets');
                  const isClosingStockOpen = isNodeExpanded('bs_closing_stock');
                  const isTaxCreditsOpen = isNodeExpanded('pg_debit_tax_assets');
                  return (
                    <div className="rounded-lg border border-emerald-500/35 overflow-hidden">
                      {/* Level 1: Current Assets Primary Group */}
                      <div
                        onClick={(e) => toggleTreeNode('pg_curr_assets', e)}
                        className="flex justify-between items-center py-1.5 px-2 text-emerald-500 font-bold bg-[var(--bg-surface)] hover:bg-emerald-500/15 cursor-pointer transition"
                      >
                        <span className="flex items-center gap-1.5">
                          {isCurrentAssetsOpen ? (
                            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>2. Current Assets (चालू संपत्तियां — Stock, Tax Credits, Bank & Debtors)</span>
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openGroupDrilldown(
                                isHindi ? 'चालू संपत्तियाँ, बैंक, नकद व देनदार' : 'Current Assets Breakdown (Excl. Closing Stock)',
                                [...debitTaxAccounts, ...nonTaxCurrentAssetAccounts],
                                { metricLabel: 'Total Current Assets (Incl. Closing Stock)', metricValue: fullCurrentAssetsTotal }
                              );
                            }}
                            className="text-[10px] px-1.5 py-0.5 rounded border border-emerald-500/40 hover:bg-emerald-500/20 cursor-pointer"
                          >
                            {isHindi ? 'डिटेल' : 'Drill'}
                          </button>
                          <span className="font-mono text-[var(--text-primary)] flex items-center gap-2">
                            {smartControlSettings.showPercentShareInBalanceSheet && totalAssetsCalculated > 0.001 && (
                              <span className="text-[11px] font-semibold text-indigo-500">
                                {((Math.abs(fullCurrentAssetsTotal) / totalAssetsCalculated) * 100).toFixed(1)}%
                              </span>
                            )}
                            <span>{formatCurrency(fullCurrentAssetsTotal, currency)}</span>
                          </span>
                        </div>
                      </div>

                      {isCurrentAssetsOpen && (
                        <div className="p-1.5 space-y-1.5 bg-[var(--bg-surface)] border-t border-[var(--border-primary)]">
                          {/* Level 2: Closing Stock (Exact Sync with Trading A/c + Expandable Category/Item Breakdown + Inline Edit) */}
                          <div className="rounded-lg border border-emerald-500/40 overflow-hidden">
                            <div
                              onClick={(e) => toggleTreeNode('bs_closing_stock', e)}
                              className="flex flex-wrap justify-between items-center py-1.5 px-2 hv-pill-emerald font-bold gap-2 cursor-pointer border-l-2 border-emerald-500"
                            >
                              <span className="flex items-center gap-1.5 min-w-0 text-xs">
                                {isClosingStockOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span className="truncate">
                                  {isHindi ? 'Closing Stock (अंतिम स्टॉक मूल्यांकन)' : 'Closing Stock (अंतिम स्टॉक)'}
                                </span>
                                <span className="text-[10px] font-mono font-normal opacity-80 shrink-0">
                                  ({closingStockCategoryBreakdown.totalItemCount})
                                </span>
                                {isManualClosingStock && (
                                  <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 shrink-0">
                                    Manual
                                  </span>
                                )}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {!perms.isReadOnly && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setClosingStockDraft(String(closingStock));
                                      setEditingClosingStock((prev) => !prev);
                                    }}
                                    className="text-[10px] font-bold px-2 py-0.5 rounded hv-pill-amber border cursor-pointer whitespace-nowrap"
                                    title={isHindi ? 'मैनुअल क्लोजिंग स्टॉक ओवरराइड' : 'Edit / Override Closing Stock'}
                                  >
                                    {isManualClosingStock ? (isHindi ? 'बदलें' : 'Edit') : (isHindi ? 'ओवरराइड' : 'Edit')}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDetailModalPayload({
                                      kind: 'STOCK_VALUATION',
                                      stockType: 'CLOSING',
                                      title: isHindi ? 'अंतिम स्टॉक मूल्यांकन विवरण (Closing Stock Breakdown)' : 'Closing Stock Valuation Breakdown',
                                      subtitle: statementPeriodLabel,
                                    });
                                  }}
                                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-emerald-500/40 hover:bg-emerald-500/20 cursor-pointer"
                                  title={isHindi ? 'पूर्ण स्टॉक मूल्यांकन रिपोर्ट' : 'Full Stock Valuation Modal'}
                                >
                                  {isHindi ? 'रिपोर्ट' : 'Report'}
                                </button>
                                <span className="font-mono text-xs flex items-center gap-1.5 ml-1">
                                  {smartControlSettings.showPercentShareInBalanceSheet && totalAssetsCalculated > 0.001 && (
                                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                      {((Math.abs(closingStock) / totalAssetsCalculated) * 100).toFixed(1)}%
                                    </span>
                                  )}
                                  <span>{formatCurrency(closingStock, currency)}</span>
                                </span>
                              </div>
                            </div>

                            {editingClosingStock && !perms.isReadOnly && (
                              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 hv-elevated border-t border-[var(--border-primary)] text-xs">
                                <span className="text-[var(--text-muted)]">
                                  {isHindi
                                    ? `ऑटो स्टॉक: ${formatCurrency(effectiveAutoClosingStock, currency)}`
                                    : `Auto Stock: ${formatCurrency(effectiveAutoClosingStock, currency)}`}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={closingStockDraft}
                                    onChange={(e) => setClosingStockDraft(e.target.value)}
                                    placeholder="0.00"
                                    className="w-36 hv-input border border-amber-500/50 rounded px-2 py-1 text-right font-mono focus:outline-none focus:border-amber-400"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const parsed = parseFloat(closingStockDraft);
                                      if (Number.isFinite(parsed)) {
                                        applyClosingStockSetting('MANUAL', parsed);
                                        setEditingClosingStock(false);
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold cursor-pointer"
                                  >
                                    {isHindi ? 'सहेजें' : 'Apply'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      applyClosingStockSetting('AUTO');
                                      setEditingClosingStock(false);
                                    }}
                                    className="px-2.5 py-1 rounded bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold cursor-pointer"
                                  >
                                    {isHindi ? 'ऑटो' : 'Use Auto'}
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Level 3 & 4: Closing Stock Category -> Item Breakdown */}
                            {isClosingStockOpen && (
                              <div className="ml-3 pl-2.5 pr-1 py-1.5 space-y-1 bg-[var(--bg-surface)] border-t border-emerald-500/25 border-l-2 border-emerald-500/35 text-xs">
                                {closingStockCategoryBreakdown.categories.length === 0 ? (
                                  <div className="px-2 py-1 text-[11px] text-[var(--text-muted)] italic">
                                    {Math.abs(closingStock) > 0.005
                                      ? (isHindi
                                        ? 'स्टॉक आइटम विवरण उपलब्ध नहीं — मैनुअल / लेज़र मूल्यांकन सक्रिय है।'
                                        : 'No item-wise stock rows — showing manual / ledger Closing Stock value.')
                                      : (isHindi
                                        ? 'कोई अंतिम स्टॉक आइटम नहीं — टैली मूल्य दर्ज करने हेतु Edit दबाएं।'
                                        : 'No closing stock valued — click Edit to enter a Tally Closing Stock figure.')}
                                  </div>
                                ) : (
                                  closingStockCategoryBreakdown.categories.map((cat) => {
                                    const catKey = `bs_cs_cat_${cat.id}`;
                                    const isCatOpen = isNodeExpanded(catKey);
                                    return (
                                      <div key={catKey} className="rounded border border-[var(--border-primary)]/60 overflow-hidden">
                                        {/* Level 3: Stock Category */}
                                        <div
                                          onClick={(e) => toggleTreeNode(catKey, e)}
                                          className="relative flex justify-between items-center py-1 px-2 bg-[var(--bg-elevated)]/55 hover:bg-emerald-500/10 cursor-pointer transition font-semibold text-xs"
                                        >
                                          <span className="absolute -left-2.5 top-1/2 w-2.5 border-t border-emerald-500/30 pointer-events-none" />
                                          <span className="flex items-center gap-1.5 min-w-0">
                                            {isCatOpen ? (
                                              <ChevronDown className="w-3 h-3 text-emerald-500 shrink-0" />
                                            ) : (
                                              <ChevronRight className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                                            )}
                                            <span className="truncate text-[var(--text-primary)]">{cat.name}</span>
                                            <span className="text-[10px] font-mono text-[var(--text-muted)] font-normal">
                                              ({cat.items.length} {cat.items.length === 1 ? 'item' : 'items'})
                                            </span>
                                          </span>
                                          <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                                            {formatCurrency(cat.totalValue, currency)}
                                          </span>
                                        </div>

                                        {/* Level 4: Individual Stock Items */}
                                        {isCatOpen && (
                                          <div className="ml-4 pl-2.5 pr-1 py-0.5 space-y-0.5 border-t border-[var(--border-primary)]/40 border-l border-dashed border-emerald-500/45 bg-[var(--bg-surface)]">
                                            {cat.items.map((it, itIdx) => (
                                              <div
                                                key={`${catKey}_${it.id}`}
                                                onClick={() =>
                                                  setDetailModalPayload({
                                                    kind: 'STOCK_VALUATION',
                                                    stockType: 'CLOSING',
                                                    title: isHindi ? 'अंतिम स्टॉक मूल्यांकन विवरण (Closing Stock Breakdown)' : 'Closing Stock Valuation Breakdown',
                                                    subtitle: statementPeriodLabel,
                                                  })
                                                }
                                                className="relative flex justify-between items-center py-0.5 px-2 hover:bg-emerald-500/10 rounded cursor-pointer transition text-[11px]"
                                              >
                                                <span className="absolute -left-2.5 top-1/2 w-2 border-t border-dashed border-emerald-500/45 pointer-events-none" />
                                                <div className="min-w-0 pr-2 flex items-center gap-1">
                                                  <span className="text-[10px] text-emerald-500/60 font-mono select-none">
                                                    {itIdx === cat.items.length - 1 ? '└' : '├'}
                                                  </span>
                                                  <span className="truncate text-[var(--text-secondary)]">{it.name}</span>
                                                  <span className="text-[10px] text-[var(--text-muted)] font-mono shrink-0">
                                                    ({Number(it.closingQty.toFixed(2))} {it.unit} × {formatCurrency(it.avgRate, currency)})
                                                  </span>
                                                </div>
                                                <span className="font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                                                  {formatCurrency(it.closingValue, currency)}
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })
                                )}

                                {Math.abs(closingStockCategoryBreakdown.adjustmentAmount) > 0.005 && (
                                  <div className="flex justify-between items-center px-2 py-1 rounded bg-amber-500/10 border border-amber-500/35 text-[11px]">
                                    <span className="text-amber-700 dark:text-amber-300 font-semibold truncate pr-2">
                                      {isManualClosingStock
                                        ? (isHindi ? 'मैनुअल टैली ओवरराइड समायोजन (Adjustment)' : 'Manual Tally Override Adjustment')
                                        : (isHindi ? 'क्लोजिंग स्टॉक लेज़र समायोजन' : 'Closing Stock Ledger Adjustment')}
                                    </span>
                                    <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300 shrink-0">
                                      {closingStockCategoryBreakdown.adjustmentAmount >= 0 ? '+' : ''}
                                      {formatCurrency(closingStockCategoryBreakdown.adjustmentAmount, currency)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Level 2: Tally-Style Duties & Taxes / Input GST / TDS Credits (Net DR Balances) */}
                          {debitTaxAccounts.length > 0 && (
                            <div className="rounded-lg border border-sky-500/35 overflow-hidden">
                              <div
                                onClick={(e) => toggleTreeNode('pg_debit_tax_assets', e)}
                                className="flex justify-between items-center py-1.5 px-2 text-sky-600 dark:text-sky-400 font-bold bg-sky-500/10 hover:bg-sky-500/15 cursor-pointer transition text-xs border-l-2 border-sky-500"
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  {isTaxCreditsOpen ? (
                                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span className="truncate">
                                    {isHindi
                                      ? 'Duties & Taxes / Tax Credits (Input GST / TDS / TCS — DR)'
                                      : 'Duties & Taxes / Tax Credits (Input GST / TDS / TCS — DR)'}
                                  </span>
                                  <span className="text-[10px] font-mono text-[var(--text-muted)] font-normal">
                                    ({debitTaxAccounts.length})
                                  </span>
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openGroupDrilldown(
                                        isHindi ? 'ड्यूटी व टैक्स क्रेडिट (Current Assets — DR)' : 'Duties & Taxes / Tax Credits (Net Debit)',
                                        debitTaxAccounts,
                                        { metricLabel: 'Total Tax Credits (DR)', metricValue: debitTaxTotal }
                                      );
                                    }}
                                    className="text-[10px] px-1.5 py-0.5 rounded border border-sky-500/40 hover:bg-sky-500/20 cursor-pointer"
                                  >
                                    {isHindi ? 'डिटेल' : 'Drill'}
                                  </button>
                                  <span className="font-mono text-[var(--text-primary)] flex items-center gap-2">
                                    {smartControlSettings.showPercentShareInBalanceSheet && totalAssetsCalculated > 0.001 && (
                                      <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                                        {((Math.abs(debitTaxTotal) / totalAssetsCalculated) * 100).toFixed(1)}%
                                      </span>
                                    )}
                                    <span>{formatCurrency(debitTaxTotal, currency)}</span>
                                  </span>
                                </div>
                              </div>
                              {isTaxCreditsOpen && (
                                <div className="ml-3 pl-2.5 pr-1 py-1 space-y-0.5 bg-[var(--bg-surface)] border-t border-sky-500/25 border-l-2 border-sky-500/30 text-xs">
                                  {debitTaxAccounts.map((acc, idx) => {
                                    const bal = balancesMap.get(acc.id);
                                    const amt = bal
                                      ? (bal.balanceType === 'DR' ? bal.netBalance : -bal.netBalance)
                                      : (acc.balanceType === 'DR' ? (Number(acc.openingBalance) || 0) : -(Number(acc.openingBalance) || 0));
                                    return (
                                      <button
                                        type="button"
                                        key={acc.id}
                                        onClick={() => openAccountStatement(acc)}
                                        className="relative w-full flex items-center justify-between px-2 py-1 hover:bg-sky-500/10 rounded text-left cursor-pointer transition"
                                      >
                                        <span className="absolute -left-2.5 top-1/2 w-2 border-t border-sky-500/30 pointer-events-none" />
                                        <span className="text-[var(--text-secondary)] font-medium truncate pr-2 flex items-center gap-1.5">
                                          <span className="text-[10px] text-sky-500/60 font-mono select-none">
                                            {idx === debitTaxAccounts.length - 1 ? '└' : '├'}
                                          </span>
                                          <span className="truncate">{acc.name}</span>
                                        </span>
                                        <span className="font-mono font-semibold text-sky-600 dark:text-sky-400 shrink-0">
                                          {formatCurrency(amt, currency)} DR
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Level 2+: Remaining Current Asset Sub-Groups (Sundry Debtors, Bank, Cash, etc.) */}
                          {renderTreeSubGroups(currentAssetTree, 'bs', 'text-emerald-500', totalAssetsCalculated)}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div className="flex justify-between text-xs font-extrabold text-[var(--text-primary)] pt-3 border-t-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 rounded-lg">
                <span>Total Assets:</span>
                <span className="font-mono text-sm text-emerald-500">
                  {smartControlSettings.showPercentShareInBalanceSheet ? '100.0% · ' : ''}
                  {formatCurrency(totalAssetsCalculated, currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Balanced Status Badge */}
          <div
            className={`p-3.5 rounded-xl flex items-center justify-between text-sm font-bold border ${
              Math.abs(bsDifference) < 0.001
                ? 'hv-pill-emerald'
                : 'hv-pill-amber'
            }`}
          >
            <div className="flex items-center gap-2">
              {Math.abs(bsDifference) < 0.001 ? (
                <ShieldCheck className="w-5 h-5 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 shrink-0" />
              )}
              <span>
                {Math.abs(bsDifference) < 0.001
                  ? (isHindi ? '✓ बैलेंस शीट 100% संतुलित व टली है (Total Liabilities = Total Assets)' : '✓ Balance Sheet 100% Tallied & Balanced (Liabilities = Assets)')
                  : (isHindi
                      ? `बैलेंस शीट अंतर मिला: ${formatCurrency(Math.abs(bsDifference), currency)} (Opening Stock / Ledgers जाँचें)`
                      : `Balance Sheet Difference Detected: ${formatCurrency(Math.abs(bsDifference), currency)} (Review Opening Stock / Ledgers)`)}
              </span>
            </div>
            <span className="font-mono tabular-nums text-base font-black">{formatCurrency(totalAssetsCalculated, currency)}</span>
          </div>
        </div>
      )}

      {/* REPORT 3: TRIAL BALANCE */}
      {activeReport === 'TB' && (() => {
        const showClosingCol = tbShowClosing || (!tbShowOpening && !tbShowTransactions);
        const isCombinedNet = tbColumnLayout === 'COMBINED_NET';
        const isTallyHybrid = tbColumnLayout === 'TALLY_HYBRID';
        const visibleSectionCount = (tbShowOpening ? 1 : 0) + (tbShowTransactions ? 1 : 0) + (showClosingCol ? 1 : 0);

        const renderCombinedNetBalance = (dr: number, cr: number, tdClass = 'p-3') => {
          const net = dr - cr;
          if (Math.abs(net) <= 0.001) {
            return (
              <td className={`${tdClass} text-right font-mono text-[var(--text-muted)] border-l border-[var(--border-primary)]`}>
                -
              </td>
            );
          }
          const isDr = net > 0;
          return (
            <td
              className={`${tdClass} text-right font-mono font-semibold whitespace-nowrap border-l border-[var(--border-primary)] ${
                isDr ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400'
              }`}
            >
              {formatCurrency(Math.abs(net), currency)}
              {smartControlSettings.useDrCrLabels && (
                <>
                  {' '}
                  <span
                    className={`inline-block text-[10px] font-extrabold px-1 py-0.2 rounded ${
                      isDr
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                    }`}
                  >
                    {isDr ? 'Dr' : 'Cr'}
                  </span>
                </>
              )}
            </td>
          );
        };

        const renderCombinedTxActivity = (dr: number, cr: number, tdClass = 'p-3') => {
          const hasDr = dr > 0.001;
          const hasCr = cr > 0.001;
          if (!hasDr && !hasCr) {
            return (
              <td className={`${tdClass} text-right font-mono text-[var(--text-muted)] border-l border-[var(--border-primary)]`}>
                -
              </td>
            );
          }
          const net = dr - cr;
          const isNetDr = net >= 0;
          return (
            <td className={`${tdClass} text-right font-mono whitespace-nowrap border-l border-[var(--border-primary)]`}>
              <div
                className={`font-semibold ${
                  Math.abs(net) <= 0.001
                    ? 'text-[var(--text-secondary)]'
                    : isNetDr
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-sky-600 dark:text-sky-400'
                }`}
              >
                {Math.abs(net) <= 0.001 ? (
                  formatCurrency(0, currency)
                ) : (
                  <>
                    {formatCurrency(Math.abs(net), currency)}{' '}
                    <span className="text-[10px] font-extrabold">{isNetDr ? 'Dr' : 'Cr'}</span>
                  </>
                )}
              </div>
              {hasDr && hasCr && (
                <div className="text-[9.5px] text-[var(--text-muted)] leading-tight">
                  Dr {formatCurrency(dr, currency)} · Cr {formatCurrency(cr, currency)}
                </div>
              )}
            </td>
          );
        };

        const renderTbMetricCells = (
          openingDr: number,
          openingCr: number,
          periodDr: number,
          periodCr: number,
          closingDr: number,
          closingCr: number,
          tdPad: string,
          closingWeightClass = 'font-bold',
          openingToneClass = 'text-[var(--text-secondary)]'
        ) => {
          if (isCombinedNet) {
            return (
              <>
                {tbShowOpening && renderCombinedNetBalance(openingDr, openingCr, tdPad)}
                {tbShowTransactions && renderCombinedTxActivity(periodDr, periodCr, tdPad)}
                {showClosingCol && renderCombinedNetBalance(closingDr, closingCr, `${tdPad} ${closingWeightClass}`.trim())}
              </>
            );
          }

          if (isTallyHybrid) {
            return (
              <>
                {tbShowOpening && renderCombinedNetBalance(openingDr, openingCr, tdPad)}
                {tbShowTransactions && (
                  <>
                    <td className={`${tdPad} text-right font-mono text-amber-500 border-l border-[var(--border-primary)]`}>
                      {periodDr > 0.001 ? formatCurrency(periodDr, currency) : '-'}
                    </td>
                    <td className={`${tdPad} text-right font-mono text-sky-500`}>
                      {periodCr > 0.001 ? formatCurrency(periodCr, currency) : '-'}
                    </td>
                  </>
                )}
                {showClosingCol && renderCombinedNetBalance(closingDr, closingCr, `${tdPad} ${closingWeightClass}`.trim())}
              </>
            );
          }

          return (
            <>
              {tbShowOpening && (
                <>
                  <td className={`${tdPad} text-right font-mono ${openingToneClass} border-l border-[var(--border-primary)]`}>
                    {openingDr > 0.001 ? formatCurrency(openingDr, currency) : '-'}
                  </td>
                  <td className={`${tdPad} text-right font-mono ${openingToneClass}`}>
                    {openingCr > 0.001 ? formatCurrency(openingCr, currency) : '-'}
                  </td>
                </>
              )}
              {tbShowTransactions && (
                <>
                  <td className={`${tdPad} text-right font-mono text-amber-500 border-l border-[var(--border-primary)]`}>
                    {periodDr > 0.001 ? formatCurrency(periodDr, currency) : '-'}
                  </td>
                  <td className={`${tdPad} text-right font-mono text-sky-500`}>
                    {periodCr > 0.001 ? formatCurrency(periodCr, currency) : '-'}
                  </td>
                </>
              )}
              {showClosingCol && (
                <>
                  <td className={`${tdPad} text-right font-mono text-emerald-500 ${closingWeightClass} border-l border-[var(--border-primary)]`.trim()}>
                    {closingDr > 0.001 ? formatCurrency(closingDr, currency) : '-'}
                  </td>
                  <td className={`${tdPad} text-right font-mono text-indigo-500 ${closingWeightClass}`.trim()}>
                    {closingCr > 0.001 ? formatCurrency(closingCr, currency) : '-'}
                  </td>
                </>
              )}
            </>
          );
        };

        return (
        <div className="flex flex-col hv-surface border border-[var(--border-primary)] rounded-2xl p-4 md:p-5 shadow-sm gap-3.5">
          <div className="shrink-0 text-center border-b border-[var(--border-primary)] pb-3">
            <h2 className="text-base md:text-lg font-black text-[var(--text-primary)]">{getSafeCompanyDisplayName(data.company)}</h2>
            <h3 className="text-xs md:text-sm font-bold text-indigo-500 uppercase tracking-wider mt-0.5">
              Standard Trial Balance Statement (तलपट / ट्रायल बैलेंस)
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {viewMode === 'condensed' 
                ? (isHindi ? 'संक्षिप्त समूह-वाइज़ तलपट दृश्य' : 'Condensed Group-Wise Summary View') 
                : (isHindi ? 'विस्तृत सभी उप-लेजर खाता दृश्य' : 'Detailed All Sub-Ledger Account View')}
              {!tbYearWise && (
                isTallyHybrid
                  ? (isHindi ? ' • टैली हाइब्रिड (Net Opening + Dr/Cr Txns + Net Closing)' : ' • Tally Hybrid (4 Columns)')
                  : isCombinedNet
                  ? (isHindi ? ' • संयुक्त नेट (Opening Net | Txns | Closing Net)' : ' • Combined Netted (3 Columns)')
                  : (isHindi ? ' • 6-कॉलम Dr/Cr' : ' • Split Dr/Cr (6 Columns)')
              )}
              {tbYearWise ? (isHindi ? ' • वर्ष-वार तुलनात्मक (Year-Wise)' : ' • Year-Wise Comparison') : ''}
            </p>
          </div>

          {/* Trial Balance View Settings Bar (F12 Display Options) */}
          <div className="shrink-0 hv-elevated border border-[var(--border-primary)] rounded-xl p-2 px-3 flex flex-col gap-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTbOptionsOpen((prev) => !prev)}
                  aria-expanded={tbOptionsOpen}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-bold border transition cursor-pointer ${
                    tbOptionsOpen
                      ? 'bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/40'
                      : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-primary)] hover:border-indigo-500/40'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{isHindi ? 'ट्रायल बैलेंस विकल्प' : 'Trial Balance Options'}</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${tbOptionsOpen ? 'rotate-180' : ''}`} />
                </button>
                {tbYearWise && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold hv-pill-emerald border">
                    {isHindi
                      ? `वर्ष-वार चालू (प्रारंभिक: ${getFinancialYearRange(effectiveOpeningFyStart).shortLabel})`
                      : `Year-Wise Active (Op. Bal: ${getFinancialYearRange(effectiveOpeningFyStart).shortLabel})`}
                  </span>
                )}
                {tbYearWise && yearWiseMeta.hiddenEmptyPriorCount > 0 && (
                  <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-primary)] text-[var(--text-primary)] cursor-pointer hover:border-indigo-500/40 select-none text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      checked={tbShowEmptyPriorFys}
                      onChange={(e) => setTbShowEmptyPriorFys(e.target.checked)}
                      className="accent-indigo-500 rounded"
                    />
                    <span>
                      {isHindi
                        ? `खाली पिछले वर्ष दिखाएं (${yearWiseMeta.hiddenEmptyPriorCount})`
                        : `Show Empty Prior FYs${!tbShowEmptyPriorFys ? ` (${yearWiseMeta.hiddenEmptyPriorCount} hidden)` : ''}`}
                    </span>
                  </label>
                )}
              </div>

              {/* Column Layout Mode Toggle (Split Dr/Cr vs Tally Hybrid vs Combined Netted) */}
              <div className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-primary)]">
                <button
                  type="button"
                  disabled={tbYearWise}
                  onClick={() => setTbColumnLayout('SPLIT_6COL')}
                  className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition cursor-pointer disabled:opacity-50 ${
                    tbColumnLayout === 'SPLIT_6COL'
                      ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'Split Dr/Cr (6 कॉलम)' : 'Split Dr/Cr (6 Cols)'}
                </button>
                <button
                  type="button"
                  disabled={tbYearWise}
                  onClick={() => setTbColumnLayout('TALLY_HYBRID')}
                  className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition cursor-pointer disabled:opacity-50 ${
                    tbColumnLayout === 'TALLY_HYBRID'
                      ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'टैली हाइब्रिड (4 कॉलम)' : 'Tally Hybrid (4 Cols)'}
                </button>
                <button
                  type="button"
                  disabled={tbYearWise}
                  onClick={() => setTbColumnLayout('COMBINED_NET')}
                  className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition cursor-pointer disabled:opacity-50 ${
                    tbColumnLayout === 'COMBINED_NET'
                      ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'संयुक्त नेट (3 कॉलम)' : 'Combined Netted (3 Cols)'}
                </button>
              </div>
            </div>

            {tbOptionsOpen && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-primary)]">
                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-primary)] text-[var(--text-primary)] cursor-pointer hover:border-indigo-500/40 select-none">
                  <input
                    type="checkbox"
                    checked={tbShowOpening}
                    disabled={tbYearWise}
                    onChange={(e) => setTbShowOpening(e.target.checked)}
                    className="accent-indigo-500 rounded"
                  />
                  <span>{isHindi ? 'प्रारंभिक शेष (Opening)' : 'Show Opening'}</span>
                </label>

                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-primary)] text-[var(--text-primary)] cursor-pointer hover:border-indigo-500/40 select-none">
                  <input
                    type="checkbox"
                    checked={tbShowTransactions}
                    disabled={tbYearWise}
                    onChange={(e) => setTbShowTransactions(e.target.checked)}
                    className="accent-indigo-500 rounded"
                  />
                  <span>{isHindi ? 'लेनदेन विवरण (Transactions)' : 'Show Transactions'}</span>
                </label>

                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-primary)] text-[var(--text-primary)] cursor-pointer hover:border-indigo-500/40 select-none">
                  <input
                    type="checkbox"
                    checked={showClosingCol}
                    disabled={tbYearWise}
                    onChange={(e) => setTbShowClosing(e.target.checked)}
                    className="accent-indigo-500 rounded"
                  />
                  <span>{isHindi ? 'अंतिम शेष (Closing)' : 'Show Closing'}</span>
                </label>

                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-primary)] text-[var(--text-primary)] cursor-pointer hover:border-amber-500/40 select-none">
                  <input
                    type="checkbox"
                    checked={tbHideNilAccounts}
                    onChange={(e) => setTbHideNilAccounts(e.target.checked)}
                    className="accent-amber-500 rounded"
                  />
                  <span>{isHindi ? 'शून्य खाते छुपाएं (Hide Nil)' : 'Hide Nil Accounts'}</span>
                </label>

                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-primary)] text-[var(--text-primary)] cursor-pointer hover:border-cyan-500/40 select-none">
                  <input
                    type="checkbox"
                    checked={tbShowCodes}
                    onChange={(e) => setTbShowCodes(e.target.checked)}
                    className="accent-cyan-500 rounded"
                  />
                  <span>{isHindi ? 'खाता कोड (Show Codes)' : 'Show Codes'}</span>
                </label>

                <button
                  type="button"
                  onClick={() => setTbYearWise(prev => !prev)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold border transition cursor-pointer ${
                    tbYearWise
                      ? 'bg-emerald-600 text-white hv-keep-white border-emerald-500 shadow'
                      : 'hv-pill-emerald hover:opacity-90'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'वर्ष-वार तुलना (Year-Wise)' : 'Year-Wise Breakdown'}</span>
                </button>
              </div>
            )}
          </div>

          {tbYearWise ? (
            <div className="overflow-auto max-h-[68vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-left text-sm text-slate-900 dark:text-slate-100 min-w-[780px] tabular-nums">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-bold text-xs uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  <tr>
                    {tbShowCodes && <th className="p-3">{viewMode === 'condensed' ? '#' : 'Code'}</th>}
                    <th className="p-3">{viewMode === 'condensed' ? 'Account Group' : 'Account Particulars'}</th>
                    <th className="p-3">Category</th>
                    {yearWiseColumns.map(col => (
                      <th key={col.fyStart} className="p-3 text-right border-l border-[var(--border-primary)]">
                        <div>{col.shortLabel}</div>
                        <div className="text-[9px] text-[var(--text-muted)] font-normal">
                          ({col.txCount} tx){col.fyStart === effectiveOpeningFyStart ? ' • Op. Bal' : ''}
                        </div>
                      </th>
                    ))}
                    <th className="p-3 text-right border-l border-[var(--border-subtle)] text-emerald-500">
                      <div>Cumulative</div>
                      <div className="text-[9px] text-[var(--text-muted)] font-normal">
                        ({getFinancialYearRange(effectiveOpeningFyStart).shortLabel} Onwards)
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)]">
                  {viewMode === 'condensed' ? (
                    yearWiseTableModel.condensedGroups.map((g, idx) => {
                      return (
                        <tr
                          key={g.groupName}
                          onClick={() => openGroupDrilldown(
                            `${g.groupName} (${g.category})`,
                            g.accounts,
                            { metricLabel: 'Net Group Balance', metricValue: Math.abs(g.cumSigned) }
                          )}
                          className="hover:bg-[var(--hover-surface)] cursor-pointer transition group"
                        >
                          {tbShowCodes && <td className="p-3 font-mono font-bold text-[var(--text-muted)]">{idx + 1}</td>}
                          <td className="p-3 font-bold text-[var(--text-primary)] group-hover:text-indigo-500">
                            {g.groupName} <span className="text-[10px] text-[var(--text-muted)] font-normal">({g.count})</span>
                          </td>
                          <td className="p-3 text-[var(--text-muted)]">{g.category}</td>
                          {yearWiseColumns.map(col => {
                            if (col.isEmptyPrior) {
                              return (
                                <td key={col.fyStart} className="p-3 text-right font-mono border-l border-[var(--border-primary)] text-[var(--text-muted)]">
                                  {formatCurrency(0, currency)}
                                </td>
                              );
                            }
                            let grpSigned = 0;
                            for (const acc of g.accounts) {
                              const b = col.balancesMap.get(acc.id);
                              if (b) {
                                grpSigned += b.balanceType === 'DR' ? b.netBalance : -b.netBalance;
                              }
                            }
                            return (
                              <td key={col.fyStart} className="p-3 text-right font-mono border-l border-[var(--border-primary)]">
                                {Math.abs(grpSigned) > 0.001 ? (
                                  <span className={grpSigned >= 0 ? 'text-emerald-500 font-semibold' : 'text-indigo-500 font-semibold'}>
                                    {formatCurrency(Math.abs(grpSigned), currency)}{' '}
                                    <span className="text-[10px]">{grpSigned >= 0 ? 'Dr' : 'Cr'}</span>
                                  </span>
                                ) : '-'}
                              </td>
                            );
                          })}
                          <td className="p-3 text-right font-mono font-bold border-l border-[var(--border-primary)]">
                            {Math.abs(g.cumSigned) > 0.001 ? (
                              <span className={g.cumSigned >= 0 ? 'text-emerald-500' : 'text-indigo-500'}>
                                {formatCurrency(Math.abs(g.cumSigned), currency)} {g.cumSigned >= 0 ? 'Dr' : 'Cr'}
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">{formatCurrency(0, currency)}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    yearWiseTableModel.entries.map(({ account, cumSigned }) => {
                      return (
                        <tr
                          key={account.id}
                          onClick={() => openAccountStatement(account)}
                          className="hover:bg-[var(--hover-surface)] cursor-pointer transition group"
                        >
                          {tbShowCodes && <td className="p-3 font-mono font-bold text-indigo-500">{account.code}</td>}
                          <td className="p-3 font-semibold text-[var(--text-primary)] group-hover:text-indigo-500">{account.name}</td>
                          <td className="p-3 text-[var(--text-muted)]">{account.category}</td>
                          {yearWiseColumns.map(col => {
                            if (col.isEmptyPrior) {
                              return (
                                <td key={col.fyStart} className="p-3 text-right font-mono border-l border-[var(--border-primary)] text-[var(--text-muted)]">
                                  {formatCurrency(0, currency)}
                                </td>
                              );
                            }
                            const b = col.balancesMap.get(account.id);
                            const amt = b?.netBalance || 0;
                            const isDr = (b?.balanceType || 'DR') === 'DR';
                            return (
                              <td key={col.fyStart} className="p-3 text-right font-mono border-l border-[var(--border-primary)]">
                                {amt > 0.001 ? (
                                  <span className={isDr ? 'text-emerald-500 font-semibold' : 'text-indigo-500 font-semibold'}>
                                    {formatCurrency(amt, currency)} <span className="text-[10px]">{isDr ? 'Dr' : 'Cr'}</span>
                                  </span>
                                ) : '-'}
                              </td>
                            );
                          })}
                          <td className="p-3 text-right font-mono font-bold border-l border-[var(--border-primary)]">
                            {Math.abs(cumSigned) > 0.001 ? (
                              <span className={cumSigned >= 0 ? 'text-emerald-500' : 'text-indigo-500'}>
                                {formatCurrency(Math.abs(cumSigned), currency)} {cumSigned >= 0 ? 'Dr' : 'Cr'}
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">{formatCurrency(0, currency)}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot className="bg-[var(--bg-elevated)] font-bold text-xs text-[var(--text-primary)] border-t-2 border-[var(--border-subtle)]">
                  <tr>
                    <td colSpan={tbShowCodes ? 3 : 2} className="p-3 text-right uppercase">Year-Wise Dr / Cr Totals:</td>
                    {yearWiseColumns.map(col => {
                      let drSum = 0;
                      let crSum = 0;
                      col.balancesMap.forEach((b) => {
                        if (b.netBalance > 0.001) {
                          if (b.balanceType === 'DR') drSum += b.netBalance;
                          else crSum += b.netBalance;
                        }
                      });
                      return (
                        <td key={col.fyStart} className="p-3 text-right font-mono text-xs border-l border-[var(--border-subtle)]">
                          <div className={col.isEmptyPrior ? 'text-[var(--text-muted)]' : 'text-emerald-500'}>Dr {formatCurrency(drSum, currency)}</div>
                          <div className={col.isEmptyPrior ? 'text-[var(--text-muted)]' : 'text-indigo-500'}>Cr {formatCurrency(crSum, currency)}</div>
                        </td>
                      );
                    })}
                    <td className="p-3 text-right font-mono text-xs border-l border-[var(--border-subtle)]">
                      <div className="text-emerald-500">Dr {formatCurrency(yearWiseTableModel.cumDrTotal, currency)}</div>
                      <div className="text-indigo-500">Cr {formatCurrency(yearWiseTableModel.cumCrTotal, currency)}</div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="overflow-auto max-h-[68vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table
                className={`w-full text-left text-sm text-slate-900 dark:text-slate-100 tabular-nums ${
                  isCombinedNet
                    ? visibleSectionCount >= 3
                      ? 'min-w-[820px]'
                      : visibleSectionCount === 2
                      ? 'min-w-[680px]'
                      : 'min-w-[540px]'
                    : isTallyHybrid
                    ? visibleSectionCount >= 3
                      ? 'min-w-[960px]'
                      : visibleSectionCount === 2
                      ? 'min-w-[780px]'
                      : 'min-w-[580px]'
                    : visibleSectionCount >= 3
                    ? 'min-w-[1160px]'
                    : visibleSectionCount === 2
                    ? 'min-w-[920px]'
                    : 'min-w-[720px]'
                }`}
              >
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-bold text-xs uppercase tracking-wider border-b border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  <tr>
                    {tbShowCodes && <th className="p-3">{viewMode === 'condensed' ? '#' : 'Code'}</th>}
                    <th className="p-3">{viewMode === 'condensed' ? 'Account Group / Head' : 'Account Particulars'}</th>
                    <th className="p-3">Category</th>
                    {isCombinedNet ? (
                      <>
                        {tbShowOpening && (
                          <th className="p-3 text-right border-l border-[var(--border-primary)]">
                            Opening Net ({currency})
                          </th>
                        )}
                        {tbShowTransactions && (
                          <th className="p-3 text-right border-l border-[var(--border-primary)]">
                            Current Year Txns ({currency})
                          </th>
                        )}
                        {showClosingCol && (
                          <th className="p-3 text-right border-l border-[var(--border-primary)]">
                            Closing Net ({currency})
                          </th>
                        )}
                      </>
                    ) : isTallyHybrid ? (
                      <>
                        {tbShowOpening && (
                          <th className="p-3 text-right border-l border-[var(--border-primary)]">
                            Opening Balance ({currency})
                          </th>
                        )}
                        {tbShowTransactions && (
                          <>
                            <th className="p-3 text-right border-l border-[var(--border-primary)]">
                              Transactions Debit ({currency})
                            </th>
                            <th className="p-3 text-right">
                              Transactions Credit ({currency})
                            </th>
                          </>
                        )}
                        {showClosingCol && (
                          <th className="p-3 text-right border-l border-[var(--border-primary)]">
                            Closing Balance ({currency})
                          </th>
                        )}
                      </>
                    ) : (
                      <>
                        {tbShowOpening && (
                          <>
                            <th className="p-3 text-right border-l border-[var(--border-primary)]">Opening DR ({currency})</th>
                            <th className="p-3 text-right">Opening CR ({currency})</th>
                          </>
                        )}
                        {tbShowTransactions && (
                          <>
                            <th className="p-3 text-right border-l border-[var(--border-primary)]">Txns Debit ({currency})</th>
                            <th className="p-3 text-right">Txns Credit ({currency})</th>
                          </>
                        )}
                        {showClosingCol && (
                          <>
                            <th className="p-3 text-right border-l border-[var(--border-primary)]">Closing DR ({currency})</th>
                            <th className="p-3 text-right">Closing CR ({currency})</th>
                          </>
                        )}
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className={`divide-y divide-[var(--border-primary)] ${smartControlSettings.stripeRowHighlighting ? '[&>tr:nth-child(even)]:bg-slate-50 dark:[&>tr:nth-child(even)]:bg-slate-800/35' : ''}`}>
                  {tbPrimaryTree.map((pg, idx) => {
                    const pgKey = `tb_${pg.id}`;
                    const isPgOpen = isNodeExpanded(pgKey);
                    return (
                      <React.Fragment key={pgKey}>
                        {/* Level 1: Primary Group */}
                        <tr
                          onClick={(e) => toggleTreeNode(pgKey, e)}
                          className="hover:bg-[var(--hover-surface)] cursor-pointer transition group bg-[var(--bg-elevated)]/60 border-l-2 border-indigo-500/60"
                        >
                          {tbShowCodes && <td className="p-3 font-mono font-bold text-[var(--text-muted)]">{idx + 1}</td>}
                          <td className="p-3 font-extrabold text-xs uppercase tracking-wide text-[var(--text-primary)] flex items-center gap-2 group-hover:text-indigo-500">
                            {isPgOpen ? (
                              <ChevronDown className="w-4 h-4 text-indigo-500 shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                            )}
                            <span>{pg.name}</span>
                            <span className="text-[10px] text-[var(--text-muted)] font-normal normal-case tracking-normal">
                              ({pg.subGroups.length} {isHindi ? 'सब-ग्रुप' : 'sub-groups'})
                            </span>
                          </td>
                          <td className="p-3 text-xs text-[var(--text-muted)] font-semibold">{pg.category}</td>
                          {renderTbMetricCells(
                            pg.openingDr,
                            pg.openingCr,
                            pg.periodDr,
                            pg.periodCr,
                            pg.closingDr,
                            pg.closingCr,
                            'p-3',
                            'font-extrabold'
                          )}
                        </tr>

                        {isPgOpen &&
                          pg.subGroups.map((sg) => {
                            const sgKey = `${pgKey}_${sg.id}`;
                            const isSgOpen = isNodeExpanded(sgKey);
                            return (
                              <React.Fragment key={sgKey}>
                                {/* Level 2: Sub-Group / Category */}
                                <tr
                                  onClick={(e) => toggleTreeNode(sgKey, e)}
                                  className="hover:bg-[var(--hover-surface)] cursor-pointer transition bg-[var(--bg-surface)]"
                                >
                                  {tbShowCodes && <td className="py-2 px-3 font-mono text-[10px] text-[var(--text-muted)]">Sub</td>}
                                  <td className="py-2 px-3 pl-7 font-bold text-xs text-indigo-500 flex items-center gap-1.5">
                                    <span className="text-[var(--text-muted)]/50 font-mono select-none">├─</span>
                                    {isSgOpen ? (
                                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span>{sg.name}</span>
                                    <span className="text-[10px] text-[var(--text-muted)] font-normal">({sg.ledgers.length})</span>
                                  </td>
                                  <td className="py-2 px-3 text-[11px] text-[var(--text-muted)]">Sub-Group</td>
                                  {renderTbMetricCells(
                                    sg.openingDr,
                                    sg.openingCr,
                                    sg.periodDr,
                                    sg.periodCr,
                                    sg.closingDr,
                                    sg.closingCr,
                                    'py-2 px-3',
                                    'font-semibold'
                                  )}
                                </tr>

                                {isSgOpen &&
                                  sg.ledgers.map((l, lIdx) => {
                                    const lKey = `${sgKey}_l_${l.id}`;
                                    const hasChildren = l.children.length > 0;
                                    const isLOpen = isNodeExpanded(lKey);
                                    const isLastLedger = lIdx === sg.ledgers.length - 1;
                                    return (
                                      <React.Fragment key={lKey}>
                                        {/* Level 3: Individual Ledger */}
                                        <tr
                                          onClick={() => openAccountStatement(l.account)}
                                          className="hover:bg-indigo-500/10 cursor-pointer transition group text-xs"
                                        >
                                          {tbShowCodes && <td className="py-1.5 px-3 font-mono font-semibold text-indigo-500">{l.code}</td>}
                                          <td className="py-1.5 px-3 pl-12 font-medium text-[var(--text-primary)] group-hover:text-indigo-500 flex items-center gap-1.5">
                                            <span className="text-indigo-500/40 font-mono select-none">
                                              {isLastLedger ? '└─' : '├─'}
                                            </span>
                                            {hasChildren && (
                                              <button
                                                type="button"
                                                onClick={(e) => toggleTreeNode(lKey, e)}
                                                className="p-0.5 rounded hover:bg-indigo-500/20 text-indigo-500 cursor-pointer shrink-0"
                                                title={isHindi ? 'पार्टी / सब-लेज़र खोलें' : 'Expand Sub-Ledgers / Parties'}
                                              >
                                                {isLOpen ? (
                                                  <ChevronDown className="w-3.5 h-3.5" />
                                                ) : (
                                                  <ChevronRight className="w-3.5 h-3.5" />
                                                )}
                                              </button>
                                            )}
                                            <span>{l.name}</span>
                                            {hasChildren && (
                                              <span className="text-[10px] px-1.5 py-0.2 rounded hv-pill-slate border font-mono">
                                                {l.children.length}
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-1.5 px-3 text-[11px] text-[var(--text-muted)]">Ledger ({l.account.category})</td>
                                          {renderTbMetricCells(
                                            l.openingDr,
                                            l.openingCr,
                                            l.periodDr,
                                            l.periodCr,
                                            l.closingDr,
                                            l.closingCr,
                                            'py-1.5 px-3',
                                            'font-medium'
                                          )}
                                        </tr>

                                        {/* Level 4: Sub-Ledger / Party Breakdown */}
                                        {hasChildren &&
                                          isLOpen &&
                                          l.children.map((ch, cIdx) => (
                                            <tr
                                              key={`${lKey}_${ch.id}`}
                                              onClick={() =>
                                                setDrillAccountTarget({
                                                  id: ch.id,
                                                  name: ch.name,
                                                  preferredKind: ch.kind,
                                                })
                                              }
                                              className="bg-[var(--bg-elevated)]/30 hover:bg-emerald-500/10 cursor-pointer transition text-[11px]"
                                            >
                                              {tbShowCodes && <td className="py-1 px-3 font-mono text-[var(--text-muted)]">{ch.code || '-'}</td>}
                                              <td className="py-1 px-3 pl-[4.5rem] text-emerald-600 dark:text-emerald-400 font-normal">
                                                <span className="text-emerald-500/60 font-mono mr-1.5 select-none">
                                                  {cIdx === l.children.length - 1 ? '└─' : '├─'}
                                                </span>
                                                {ch.name}
                                              </td>
                                              <td className="py-1 px-3 text-[10px] text-[var(--text-muted)]">
                                                {ch.kind === 'PARTY' ? 'Party Sub-Ledger' : 'Sub-Ledger'}
                                              </td>
                                              {renderTbMetricCells(
                                                ch.openingDr,
                                                ch.openingCr,
                                                ch.periodDr,
                                                ch.periodCr,
                                                ch.closingDr,
                                                ch.closingCr,
                                                'py-1 px-3',
                                                '',
                                                'text-[var(--text-muted)]'
                                              )}
                                            </tr>
                                          ))}
                                      </React.Fragment>
                                    );
                                  })}
                              </React.Fragment>
                            );
                          })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                <tfoot className="bg-[var(--bg-elevated)] font-bold text-xs text-[var(--text-primary)] border-t-2 border-[var(--border-subtle)]">
                  <tr>
                    <td colSpan={tbShowCodes ? 3 : 2} className="p-3 text-right uppercase">Total Trial Balance:</td>
                    {isCombinedNet ? (
                      <>
                        {tbShowOpening && (
                          <td className="p-3 text-right font-mono border-l border-[var(--border-subtle)] whitespace-nowrap">
                            <div className="text-[var(--text-primary)]">Dr {formatCurrency(tbColumnTotals.openingDr, currency)}</div>
                            <div className="text-[var(--text-secondary)]">Cr {formatCurrency(tbColumnTotals.openingCr, currency)}</div>
                          </td>
                        )}
                        {tbShowTransactions && (
                          <td className="p-3 text-right font-mono border-l border-[var(--border-subtle)] whitespace-nowrap">
                            <div className="text-amber-500">Dr {formatCurrency(tbColumnTotals.txDebit, currency)}</div>
                            <div className="text-sky-500">Cr {formatCurrency(tbColumnTotals.txCredit, currency)}</div>
                          </td>
                        )}
                        {showClosingCol && (
                          <td className="p-3 text-right font-mono border-l border-[var(--border-subtle)] whitespace-nowrap">
                            <div className="text-emerald-500 font-extrabold">Dr {formatCurrency(totalTbDebit, currency)}</div>
                            <div className="text-indigo-500 font-extrabold">Cr {formatCurrency(totalTbCredit, currency)}</div>
                          </td>
                        )}
                      </>
                    ) : isTallyHybrid ? (
                      <>
                        {tbShowOpening && (
                          <td className="p-3 text-right font-mono border-l border-[var(--border-subtle)] whitespace-nowrap">
                            <div className="text-[var(--text-primary)]">Dr {formatCurrency(tbColumnTotals.openingDr, currency)}</div>
                            <div className="text-[var(--text-secondary)]">Cr {formatCurrency(tbColumnTotals.openingCr, currency)}</div>
                          </td>
                        )}
                        {tbShowTransactions && (
                          <>
                            <td className="p-3 text-right font-mono text-amber-500 border-l border-[var(--border-subtle)]">
                              {formatCurrency(tbColumnTotals.txDebit, currency)}
                            </td>
                            <td className="p-3 text-right font-mono text-sky-500">
                              {formatCurrency(tbColumnTotals.txCredit, currency)}
                            </td>
                          </>
                        )}
                        {showClosingCol && (
                          <td className="p-3 text-right font-mono border-l border-[var(--border-subtle)] whitespace-nowrap">
                            <div className="text-emerald-500 font-extrabold">Dr {formatCurrency(totalTbDebit, currency)}</div>
                            <div className="text-indigo-500 font-extrabold">Cr {formatCurrency(totalTbCredit, currency)}</div>
                          </td>
                        )}
                      </>
                    ) : (
                      <>
                        {tbShowOpening && (
                          <>
                            <td className="p-3 text-right font-mono text-[var(--text-primary)] border-l border-[var(--border-subtle)]">
                              {formatCurrency(tbColumnTotals.openingDr, currency)}
                            </td>
                            <td className="p-3 text-right font-mono text-[var(--text-primary)]">
                              {formatCurrency(tbColumnTotals.openingCr, currency)}
                            </td>
                          </>
                        )}
                        {tbShowTransactions && (
                          <>
                            <td className="p-3 text-right font-mono text-amber-500 border-l border-[var(--border-subtle)]">
                              {formatCurrency(tbColumnTotals.txDebit, currency)}
                            </td>
                            <td className="p-3 text-right font-mono text-sky-500">
                              {formatCurrency(tbColumnTotals.txCredit, currency)}
                            </td>
                          </>
                        )}
                        {showClosingCol && (
                          <>
                            <td className="p-3 text-right font-mono text-emerald-500 text-sm font-extrabold border-l border-[var(--border-subtle)]">
                              {formatCurrency(totalTbDebit, currency)}
                            </td>
                            <td className="p-3 text-right font-mono text-indigo-500 text-sm font-extrabold">
                              {formatCurrency(totalTbCredit, currency)}
                            </td>
                          </>
                        )}
                      </>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="shrink-0 hv-elevated p-3 rounded-xl border border-[var(--border-primary)] flex items-center justify-between text-sm">
            <div className={`flex items-center gap-2 font-bold ${Math.abs(totalTbDebit - totalTbCredit) < 0.001 ? 'text-emerald-500' : 'text-amber-500'}`}>
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {Math.abs(totalTbDebit - totalTbCredit) < 0.001
                  ? (isHindi ? 'ट्रायल बैलेंस टली स्थिति: डेबिट = क्रेडिट बराबर है' : 'Trial Balance Status: Debit Equals Credit')
                  : (isHindi ? 'ट्रायल बैलेंस में अंतर मिला (Opening Balance जाँचें)' : 'Trial Balance Difference Detected (Review Opening Balances)')}
              </span>
            </div>
            <div className="font-mono tabular-nums text-[var(--text-secondary)]">
              Difference: <strong className={Math.abs(totalTbDebit - totalTbCredit) < 0.001 ? 'text-emerald-500' : 'text-amber-500'}>
                {formatCurrency(Math.abs(totalTbDebit - totalTbCredit), currency)}
              </strong>
            </div>
          </div>
        </div>
        );
      })()}

      {/* REPORT: CASH FLOW STATEMENT (AS-3 / Ind AS-7) */}
      {activeReport === 'CASH_FLOW' && (
        <CashFlowStatementView
          cashFlow={cashFlowResult}
          data={data}
          periodLabel={statementPeriodLabel}
          isHindi={isHindi}
          canExportData={perms.canExportData}
          onOpenDetailModal={(payload) => setDetailModalPayload(payload)}
          onInspectCashBankLedger={(acc) => setDrillAccountTarget({ id: acc.id, name: acc.name, preferredKind: 'ACCOUNT' })}
          onExportExcel={handleExportExcel}
          onBrowserPrint={() => {
            const html = buildStandaloneCashFlowHtmlDocument(cashFlowResult, data, statementPeriodLabel);
            const printWin = window.open('', '_blank');
            if (printWin) {
              printWin.document.write(html);
              printWin.document.close();
              printWin.focus();
              printWin.print();
            }
          }}
        />
      )}

      {/* REPORT 4: SCHEDULE III / SCHEDULE IV DISCLOSURES */}
      {activeReport === 'SCH34' && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 md:p-6 shadow-xl space-y-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-[var(--border-primary)] pb-4">
            <div>
              <h2 className="text-base md:text-lg font-black text-[var(--text-primary)]">{getSafeCompanyDisplayName(data.company)}</h2>
              <h3 className="text-xs md:text-sm font-bold text-amber-500 uppercase tracking-wider mt-0.5 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-amber-500" />
                <span>Schedule III / Schedule IV Disclosures (Income Tax Return & Companies Act)</span>
              </h3>
              <p className="text-xs text-[var(--text-muted)]">ITR Disclosures & Statutory Financial Statement Classification</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveReport('SCH3_VERTICAL')}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition cursor-pointer"
              >
                <Scale className="w-4 h-4 text-white hv-keep-white" />
                <span>{isHindi ? 'पूर्ण MCA Ind AS Schedule-III देखें' : 'Open Full MCA / Ind AS Schedule-III'}</span>
              </button>
              {perms.canExportData && (
                <button
                  onClick={() => {
                    const rows = [
                      ['Schedule Section', 'Account Code', 'Account Particulars', 'ITR Category', 'Debit (INR)', 'Credit (INR)'],
                      ...allMergedAccounts.map(acc => {
                        const bal = balancesMap.get(acc.id);
                        const isDr = bal?.balanceType === 'DR';
                        const amt = bal?.netBalance || 0;
                        return [
                          acc.category,
                          acc.code,
                          acc.name,
                          acc.subCategory || acc.category,
                          isDr ? amt : 0,
                          !isDr ? amt : 0
                        ];
                      }),
                      ['TOTAL', '', '', '', totalTbDebit, totalTbCredit]
                    ];
                    const csvContent = "data:text/csv;charset=utf-8," + rows.map(e => e.join(",")).join("\n");
                    const encodedUri = encodeURI(csvContent);
                    const link = document.createElement("a");
                    link.setAttribute("href", encodedUri);
                    link.setAttribute("download", `Schedule_III_IV_Trial_Balance_${getSafeCompanyDisplayName(data.company, 'Company').replace(/\s+/g, '_')}.csv`);
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                  }}
                  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow transition"
                >
                  <FileSpreadsheet className="w-4 h-4 text-white hv-keep-white" />
                  <span>Export Schedule III/IV CSV</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4 text-sm tabular-nums">
            {(() => {
              const sch34EquityTotal = equityAccounts.reduce(
                (s, acc) => s + getSignedLedgerAmount(balancesMap.get(acc.id), acc.category),
                0
              );
              const sch34LiabTotal = liabilityAccounts.reduce((s, acc) => {
                const bal = balancesMap.get(acc.id);
                const side = resolveBalanceSheetSide(acc, bal, data.accountGroups) || effCatOf(acc);
                return s + getSignedLedgerAmount(bal, side);
              }, 0);
              const sch34FixedTotal = fixedAssetAccounts.reduce((s, acc) => {
                const bal = balancesMap.get(acc.id);
                const side = resolveBalanceSheetSide(acc, bal, data.accountGroups) || effCatOf(acc);
                return s + getSignedLedgerAmount(bal, side);
              }, 0);
              const sch34CurrOtherTotal = otherAssetAccounts.reduce((s, acc) => {
                const bal = balancesMap.get(acc.id);
                const side = resolveBalanceSheetSide(acc, bal, data.accountGroups) || effCatOf(acc);
                return s + getSignedLedgerAmount(bal, side);
              }, 0);
              const sch34CurrTotal = sch34CurrOtherTotal + closingStock;
              const sch34EqLiabTotal = sch34EquityTotal + sch34LiabTotal;
              const sch34AssetsTotal = sch34FixedTotal + sch34CurrTotal;

              const part1Open = isNodeExpanded('sch34_part_eq_liab');
              const grpEquityOpen = isNodeExpanded('sch34_grp_equity');
              const grpLiabOpen = isNodeExpanded('sch34_grp_liab');
              const part2Open = isNodeExpanded('sch34_part_assets');
              const grpFixedOpen = isNodeExpanded('sch34_grp_fixed');
              const grpCurrOpen = isNodeExpanded('sch34_grp_curr');
              const closingStockOpen = isNodeExpanded('sch34_closing_stock');

              return (
                <>
                  {/* PART 1: EQUITY AND LIABILITIES */}
                  <div className="hv-elevated p-3 md:p-4 rounded-xl border border-[var(--border-primary)] space-y-2.5">
                    <button
                      type="button"
                      onClick={(e) => toggleTreeNode('sch34_part_eq_liab', e)}
                      className={`w-full text-left text-xs font-extrabold text-indigo-500 uppercase tracking-wider flex items-center justify-between gap-2 cursor-pointer ${
                        part1Open ? 'border-b border-[var(--border-primary)] pb-2' : ''
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {part1Open ? (
                          <ChevronDown className="w-4 h-4 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 shrink-0" />
                        )}
                        <span>I. EQUITY AND LIABILITIES (समता एवं दायित्व)</span>
                      </span>
                      <span className="flex items-center gap-3 shrink-0">
                        <span className="hidden sm:inline text-[10px] text-[var(--text-muted)] font-normal normal-case">
                          {equityAccounts.length + liabilityAccounts.length} ledgers
                        </span>
                        <span className="font-mono text-indigo-500 font-black">
                          {formatCurrency(Math.abs(sch34EqLiabTotal), currency)}
                        </span>
                      </span>
                    </button>

                    {part1Open && (
                      <div className="space-y-2 pl-2 border-l border-indigo-500/25 ml-1.5">
                        {/* Group 1: Shareholders' Funds */}
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={(e) => toggleTreeNode('sch34_grp_equity', e)}
                            className="w-full flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer transition text-left"
                          >
                            <span className="flex items-center gap-1.5 font-bold text-amber-500 text-[11px] uppercase">
                              {grpEquityOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>1. Shareholders' Funds &amp; Capital Accounts ({equityAccounts.length})</span>
                            </span>
                            <span className="font-mono text-xs text-indigo-500 font-bold">
                              {formatCurrency(Math.abs(sch34EquityTotal), currency)}
                            </span>
                          </button>
                          {grpEquityOpen && (
                            <div className="pl-4 border-l border-amber-500/25 ml-2.5 space-y-0.5">
                              {equityAccounts.map((acc) => {
                                const bal = balancesMap.get(acc.id);
                                const amt = getSignedLedgerAmount(bal, acc.category);
                                return (
                                  <div
                                    key={acc.id}
                                    onClick={() => openAccountStatement(acc)}
                                    className="flex justify-between items-center py-1 border-b border-[var(--border-primary)] px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] rounded cursor-pointer transition group"
                                  >
                                    <span className="flex items-center gap-1 min-w-0">
                                      <span className="truncate">[{acc.code}] {acc.name} ({acc.subCategory})</span>
                                      <ChevronRight className="w-3 h-3 text-[var(--text-muted)] group-hover:text-indigo-500 shrink-0" />
                                    </span>
                                    <span className="font-mono text-indigo-500 font-bold shrink-0 ml-2">
                                      {formatCurrency(Math.abs(amt), currency)} {bal?.balanceType || 'CR'}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Group 2: Liabilities & Trade Payables */}
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={(e) => toggleTreeNode('sch34_grp_liab', e)}
                            className="w-full flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer transition text-left"
                          >
                            <span className="flex items-center gap-1.5 font-bold text-amber-500 text-[11px] uppercase">
                              {grpLiabOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>2. Liabilities &amp; Trade Payables ({liabilityAccounts.length})</span>
                            </span>
                            <span className="font-mono text-xs text-rose-500 font-bold">
                              {formatCurrency(Math.abs(sch34LiabTotal), currency)}
                            </span>
                          </button>
                          {grpLiabOpen && (
                            <div className="pl-4 border-l border-rose-500/25 ml-2.5 space-y-0.5">
                              {liabilityAccounts.map((acc) => {
                                const bal = balancesMap.get(acc.id);
                                const side = resolveBalanceSheetSide(acc, bal, data.accountGroups) || effCatOf(acc);
                                const amt = getSignedLedgerAmount(bal, side);
                                return (
                                  <div
                                    key={acc.id}
                                    onClick={() => openAccountStatement(acc)}
                                    className="flex justify-between items-center py-1 border-b border-[var(--border-primary)] px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] rounded cursor-pointer transition group"
                                  >
                                    <span className="flex items-center gap-1 min-w-0">
                                      <span className="truncate">[{acc.code}] {acc.name} ({acc.subCategory})</span>
                                      <ChevronRight className="w-3 h-3 text-[var(--text-muted)] group-hover:text-rose-500 shrink-0" />
                                    </span>
                                    <span className="font-mono text-rose-500 font-bold shrink-0 ml-2">
                                      {formatCurrency(Math.abs(amt), currency)} {bal?.balanceType || 'CR'}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* PART 2: ASSETS */}
                  <div className="hv-elevated p-3 md:p-4 rounded-xl border border-[var(--border-primary)] space-y-2.5">
                    <button
                      type="button"
                      onClick={(e) => toggleTreeNode('sch34_part_assets', e)}
                      className={`w-full text-left text-xs font-extrabold text-emerald-500 uppercase tracking-wider flex items-center justify-between gap-2 cursor-pointer ${
                        part2Open ? 'border-b border-[var(--border-primary)] pb-2' : ''
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {part2Open ? (
                          <ChevronDown className="w-4 h-4 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 shrink-0" />
                        )}
                        <span>II. ASSETS (परिसंपत्तियां)</span>
                      </span>
                      <span className="flex items-center gap-3 shrink-0">
                        <span className="hidden sm:inline text-[10px] text-[var(--text-muted)] font-normal normal-case">
                          {fixedAssetAccounts.length + otherAssetAccounts.length + 1} ledgers
                        </span>
                        <span className="font-mono text-emerald-500 font-black">
                          {formatCurrency(Math.abs(sch34AssetsTotal), currency)}
                        </span>
                      </span>
                    </button>

                    {part2Open && (
                      <div className="space-y-2 pl-2 border-l border-emerald-500/25 ml-1.5">
                        {/* Group 1: Non-Current Assets & Fixed Assets */}
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={(e) => toggleTreeNode('sch34_grp_fixed', e)}
                            className="w-full flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer transition text-left"
                          >
                            <span className="flex items-center gap-1.5 font-bold text-emerald-500 text-[11px] uppercase">
                              {grpFixedOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>1. Non-Current Assets &amp; Fixed Assets ({fixedAssetAccounts.length})</span>
                            </span>
                            <span className="font-mono text-xs text-emerald-500 font-bold">
                              {formatCurrency(Math.abs(sch34FixedTotal), currency)}
                            </span>
                          </button>
                          {grpFixedOpen && (
                            <div className="pl-4 border-l border-emerald-500/25 ml-2.5 space-y-0.5">
                              {fixedAssetAccounts.map((acc) => {
                                const bal = balancesMap.get(acc.id);
                                const side = resolveBalanceSheetSide(acc, bal, data.accountGroups) || effCatOf(acc);
                                const amt = getSignedLedgerAmount(bal, side);
                                return (
                                  <div
                                    key={acc.id}
                                    onClick={() => openAccountStatement(acc)}
                                    className="flex justify-between items-center py-1 border-b border-[var(--border-primary)] px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] rounded cursor-pointer transition group"
                                  >
                                    <span className="flex items-center gap-1 min-w-0">
                                      <span className="truncate">[{acc.code}] {acc.name} ({acc.subCategory || acc.category})</span>
                                      <ChevronRight className="w-3 h-3 text-[var(--text-muted)] group-hover:text-emerald-500 shrink-0" />
                                    </span>
                                    <span className="font-mono text-emerald-500 font-bold shrink-0 ml-2">
                                      {formatCurrency(Math.abs(amt), currency)} {bal?.balanceType || 'DR'}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Group 2: Current Assets */}
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={(e) => toggleTreeNode('sch34_grp_curr', e)}
                            className="w-full flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer transition text-left"
                          >
                            <span className="flex items-center gap-1.5 font-bold text-emerald-500 text-[11px] uppercase">
                              {grpCurrOpen ? (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>2. Current Assets (Inventories, Receivables, Cash &amp; Bank) ({otherAssetAccounts.length + 1})</span>
                            </span>
                            <span className="font-mono text-xs text-emerald-500 font-bold">
                              {formatCurrency(Math.abs(sch34CurrTotal), currency)}
                            </span>
                          </button>
                          {grpCurrOpen && (
                            <div className="pl-4 border-l border-emerald-500/25 ml-2.5 space-y-0.5">
                              <div className="border-b border-[var(--border-primary)]">
                                <div className="flex justify-between items-center py-1 px-2 text-xs text-emerald-500 font-bold hover:bg-[var(--hover-surface)] rounded transition">
                                  <button
                                    type="button"
                                    onClick={(e) => toggleTreeNode('sch34_closing_stock', e)}
                                    className="flex items-center gap-1 text-left cursor-pointer"
                                  >
                                    {closingStockOpen ? (
                                      <ChevronDown className="w-3 h-3 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-3 h-3 shrink-0" />
                                    )}
                                    <span>Closing Inventories / Stock-in-Hand (अंतिम स्टॉक)</span>
                                  </button>
                                  <div className="flex items-center gap-2 shrink-0 ml-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDetailModalPayload({
                                          kind: 'STOCK_VALUATION',
                                          stockType: 'CLOSING',
                                          title: isHindi ? 'अंतिम स्टॉक मूल्यांकन विवरण (Closing Stock Breakdown)' : 'Closing Stock Valuation Breakdown',
                                          subtitle: statementPeriodLabel,
                                        })
                                      }
                                      className="text-[10px] underline text-emerald-500/80 hover:text-emerald-400 cursor-pointer font-semibold"
                                    >
                                      {isHindi ? 'विवरण' : 'Details'}
                                    </button>
                                    <span className="font-mono">{formatCurrency(closingStock, currency)} DR</span>
                                  </div>
                                </div>
                                {closingStockOpen && closingStockCategoryBreakdown.categories.length > 0 && (
                                  <div className="pl-5 pb-1.5 space-y-0.5">
                                    {closingStockCategoryBreakdown.categories.map((cat) => (
                                      <div
                                        key={cat.id}
                                        className="flex justify-between items-center py-0.5 px-2 text-[11px] text-[var(--text-secondary)]"
                                      >
                                        <span>{cat.name} ({cat.items.length})</span>
                                        <span className="font-mono">{formatCurrency(cat.totalValue, currency)}</span>
                                      </div>
                                    ))}
                                    {Math.abs(closingStockCategoryBreakdown.adjustmentAmount) > 0.01 && (
                                      <div className="flex justify-between items-center py-0.5 px-2 text-[11px] text-amber-500 italic">
                                        <span>{isHindi ? 'समायोजन / मैनुअल स्टॉक' : 'Ledger / Physical Adjustment'}</span>
                                        <span className="font-mono">
                                          {formatCurrency(closingStockCategoryBreakdown.adjustmentAmount, currency)}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>

                              {otherAssetAccounts.map((acc) => {
                                const bal = balancesMap.get(acc.id);
                                const side = resolveBalanceSheetSide(acc, bal, data.accountGroups) || effCatOf(acc);
                                const amt = getSignedLedgerAmount(bal, side);
                                return (
                                  <div
                                    key={acc.id}
                                    onClick={() => openAccountStatement(acc)}
                                    className="flex justify-between items-center py-1 border-b border-[var(--border-primary)] px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] rounded cursor-pointer transition group"
                                  >
                                    <span className="flex items-center gap-1 min-w-0">
                                      <span className="truncate">[{acc.code}] {acc.name} ({acc.subCategory || acc.category})</span>
                                      <ChevronRight className="w-3 h-3 text-[var(--text-muted)] group-hover:text-emerald-500 shrink-0" />
                                    </span>
                                    <span className="font-mono text-emerald-500 font-bold shrink-0 ml-2">
                                      {formatCurrency(Math.abs(amt), currency)} {bal?.balanceType || 'DR'}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* REPORT 5: FULL MCA / Ind AS SCHEDULE-III STATUTORY FORMAT (NOTES 1–55, CY vs PY) */}
      {activeReport === 'SCH3_VERTICAL' && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 md:p-6 shadow-xl space-y-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-[var(--border-primary)] pb-4">
            <div>
              <h2 className="text-base md:text-lg font-black text-[var(--text-primary)]">{getSafeCompanyDisplayName(data.company)}</h2>
              <h3 className="text-xs md:text-sm font-bold text-emerald-500 uppercase tracking-wider mt-0.5 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-500" />
                <span>Full MCA / Ind AS Schedule-III Statutory Financial Statements (Notes 1–55)</span>
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Companies Act 2013 Division II (Ind AS) — Balance Sheet, Statement of P&amp;L, Cash Flows (Indirect), SOCE &amp; MCA Disclosures ({statementPeriodLabel})
              </p>
            </div>

            {perms.canExportData && (
              <button
                onClick={() => {
                  const cf = cashFlowResult;
                  const rows: Array<Array<string | number>> = [
                    ['Section', 'Note No.', 'Particulars', 'Current Year (CY)', 'Previous Year (PY)', 'Disclosure / Remarks'],
                    ...scheduleIIIModel.balanceSheetRows.map((r) => [
                      r.section,
                      r.note,
                      r.label,
                      r.isHeader ? '' : r.cy,
                      r.isHeader ? '' : r.py,
                      '',
                    ]),
                    [
                      'BALANCE SHEET',
                      '',
                      'Balance Sheet Tally Check (Total Assets - Total Equity & Liabilities)',
                      scheduleIIIModel.bsTallyDiff,
                      0,
                      Math.abs(scheduleIIIModel.bsTallyDiff) < 0.01 ? 'TALLIED (Zero Difference)' : 'CHECK DIFF',
                    ],
                    ['', '', '', '', '', ''],
                    ...scheduleIIIModel.plRows.map((r) => [
                      r.section,
                      r.note,
                      r.label,
                      r.isHeader ? '' : r.cy,
                      r.isHeader ? '' : r.py,
                      '',
                    ]),
                    ['', '', '', '', '', ''],
                    ['CASH FLOW (INDIRECT)', '', 'Profit / (Loss) Before Tax', cf.indirect.netProfitBeforeTax, 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'Operating Profit Before Working Capital Changes', cf.indirect.operatingProfitBeforeWC, 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'Cash Generated from Operations', cf.indirect.cashGeneratedFromOperations, 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'Less: Direct Taxes Paid', -Math.abs(cf.indirect.directTaxesPaid), 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'A. Net Cash from / (used in) Operating Activities', cf.indirect.netCashFromOperating, 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'B. Net Cash from / (used in) Investing Activities', cf.investing.netCashFromInvesting, 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'C. Net Cash from / (used in) Financing Activities', cf.financing.netCashFromFinancing, 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'Net Increase / (Decrease) in Cash & Cash Equivalents (A+B+C)', cf.reconciliation.netChangeInCash, 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'Opening Cash & Bank Balances', cf.reconciliation.openingCashAndBank, 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'Closing Cash & Bank Balances (Cash Flow)', cf.reconciliation.closingCashAndBank, 0, ''],
                    ['CASH FLOW (INDIRECT)', '', 'Closing Cash & Bank Balances (Balance Sheet)', cf.reconciliation.balanceSheetCashAndBank, 0, ''],
                    [
                      'CASH FLOW (INDIRECT)',
                      '',
                      'Cash Flow Reconciliation Variance',
                      cf.reconciliation.bsVariance,
                      0,
                      cf.reconciliation.isReconciledWithBalanceSheet ? 'RECONCILED' : 'CHECK VARIANCE',
                    ],
                    ['', '', '', '', '', ''],
                    ['CHANGES IN EQUITY', '22', 'Equity Share Capital — Opening Balance', scheduleIIIModel.shareCapitalCy, 0, 'No prior period errors'],
                    ['CHANGES IN EQUITY', '22', 'Equity Share Capital — Closing Balance', scheduleIIIModel.shareCapitalCy, 0, ''],
                    ['CHANGES IN EQUITY', '23', 'Other Equity — Opening Balance', scheduleIIIModel.otherEquityOpeningCy, 0, ''],
                    ['CHANGES IN EQUITY', '23', 'Other Equity — Add: Total Comprehensive Income / PAT', scheduleIIIModel.totalComprehensiveIncome, 0, ''],
                    ['CHANGES IN EQUITY', '23', 'Other Equity — Closing Balance', scheduleIIIModel.otherEquityClosingCy, 0, ''],
                    ['', '', '', '', '', ''],
                    ['RECEIVABLES AGEING', '16', 'Trade Receivables < 6 months', scheduleIIIModel.recAge.lt6m, 0, 'Undisputed - Considered Good'],
                    ['RECEIVABLES AGEING', '16', 'Trade Receivables 6 months - 1 year', scheduleIIIModel.recAge.m6to1y, 0, 'Undisputed - Considered Good'],
                    ['RECEIVABLES AGEING', '16', 'Trade Receivables 1 - 2 years', scheduleIIIModel.recAge.y1to2, 0, 'Undisputed - Considered Good'],
                    ['RECEIVABLES AGEING', '16', 'Trade Receivables 2 - 3 years', scheduleIIIModel.recAge.y2to3, 0, 'Undisputed - Considered Good'],
                    ['RECEIVABLES AGEING', '16', 'Trade Receivables > 3 years', scheduleIIIModel.recAge.gt3y, 0, 'Undisputed - Considered Good'],
                    ['RECEIVABLES AGEING', '16', 'Total Trade Receivables (Invoice Ageing)', scheduleIIIModel.recAge.total, 0, ''],
                    ['', '', '', '', '', ''],
                    ['PAYABLES AGEING (MSME)', '33', 'MSME < 1 year', scheduleIIIModel.payAgeMsme.lt1y, 0, 'Undisputed Dues'],
                    ['PAYABLES AGEING (MSME)', '33', 'MSME 1 - 2 years', scheduleIIIModel.payAgeMsme.y1to2, 0, 'Undisputed Dues'],
                    ['PAYABLES AGEING (MSME)', '33', 'MSME 2 - 3 years', scheduleIIIModel.payAgeMsme.y2to3, 0, 'Undisputed Dues'],
                    ['PAYABLES AGEING (MSME)', '33', 'MSME > 3 years', scheduleIIIModel.payAgeMsme.gt3y, 0, 'Undisputed Dues'],
                    ['PAYABLES AGEING (MSME)', '33', 'Total MSME Trade Payables', scheduleIIIModel.payAgeMsme.total, 0, ''],
                    ['PAYABLES AGEING (OTHERS)', '34', 'Others < 1 year', scheduleIIIModel.payAgeOther.lt1y, 0, 'Undisputed Dues'],
                    ['PAYABLES AGEING (OTHERS)', '34', 'Others 1 - 2 years', scheduleIIIModel.payAgeOther.y1to2, 0, 'Undisputed Dues'],
                    ['PAYABLES AGEING (OTHERS)', '34', 'Others 2 - 3 years', scheduleIIIModel.payAgeOther.y2to3, 0, 'Undisputed Dues'],
                    ['PAYABLES AGEING (OTHERS)', '34', 'Others > 3 years', scheduleIIIModel.payAgeOther.gt3y, 0, 'Undisputed Dues'],
                    ['PAYABLES AGEING (OTHERS)', '34', 'Total Other Trade Payables', scheduleIIIModel.payAgeOther.total, 0, ''],
                    ['', '', '', '', '', ''],
                    ['ANALYTICAL RATIOS', '', 'Ratio Name (Formula)', 'CY Value', 'PY Value', 'Variance % | Reason (>25%)'],
                    ...scheduleIIIModel.ratios.map((rt) => [
                      'ANALYTICAL RATIOS',
                      '',
                      `${rt.name} (${rt.formula})`,
                      rt.cy !== null ? `${rt.cy}${rt.unit}` : 'N/A',
                      rt.py !== null ? `${rt.py}${rt.unit}` : '0',
                      `${rt.variancePct !== null ? `${rt.variancePct}%` : 'N/A'} | ${rt.reason}`,
                    ]),
                  ];
                  const csvBody = rows
                    .map((row) =>
                      row
                        .map((cell) => {
                          const s = String(cell ?? '');
                          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
                        })
                        .join(',')
                    )
                    .join('\n');
                  const encodedUri = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvBody);
                  const link = document.createElement('a');
                  link.setAttribute('href', encodedUri);
                  link.setAttribute(
                    'download',
                    `Schedule_III_IndAS_Full_${getSafeCompanyDisplayName(data.company, 'Company').replace(/\s+/g, '_')}.csv`
                  );
                  document.body.appendChild(link);
                  link.click();
                  link.remove();
                }}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-white hv-keep-white" />
                <span>Export Schedule-III CSV (All 5 Sections)</span>
              </button>
            )}
          </div>

          <div className="space-y-4 text-xs tabular-nums">
            {/* SECTION 1: BALANCE SHEET (NOTES 1–40) */}
            <div className="space-y-2 hv-canvas rounded-xl border border-[var(--border-primary)] p-3">
              <button
                type="button"
                onClick={(e) => toggleTreeNode('sch3v_sec_1', e)}
                className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
              >
                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
                  {isNodeExpanded('sch3v_sec_1') ? (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  )}
                  <span>1. Balance Sheet (Notes 1–40) — Ind AS Schedule-III</span>
                </h4>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-bold text-[var(--text-secondary)]">
                    Total Assets: {formatCurrency(scheduleIIIModel.totalAssets, currency)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                      Math.abs(scheduleIIIModel.bsTallyDiff) < 0.01 ? 'hv-pill-emerald' : 'hv-pill-amber'
                    }`}
                  >
                    {Math.abs(scheduleIIIModel.bsTallyDiff) < 0.01 ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {Math.abs(scheduleIIIModel.bsTallyDiff) < 0.01
                        ? 'TALLIED (₹0.00)'
                        : `DIFF ${formatCurrency(Math.abs(scheduleIIIModel.bsTallyDiff), currency)}`}
                    </span>
                  </span>
                </div>
              </button>
              {isNodeExpanded('sch3v_sec_1') && (
                <div className="overflow-x-auto border border-[var(--border-primary)] rounded-xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="hv-elevated border-b border-[var(--border-primary)] text-[11px] font-bold text-[var(--text-secondary)]">
                        <th className="p-2.5">Particulars</th>
                        <th className="p-2.5 text-center w-20">Note No.</th>
                        <th className="p-2.5 text-right text-emerald-500 w-36">Current Year (CY)</th>
                        <th className="p-2.5 text-right text-indigo-400 w-36">Previous Year (PY)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-primary)]">
                      {(() => {
                        let currentGroupKey: string | null = null;
                        return scheduleIIIModel.balanceSheetRows.map((row, idx) => {
                          if (row.isHeader) {
                            currentGroupKey = `sch3v_bs_grp_${idx}`;
                            const grpOpen = isNodeExpanded(currentGroupKey);
                            const gKey = currentGroupKey;
                            return (
                              <tr
                                key={`bs-h-${idx}`}
                                onClick={(e) => toggleTreeNode(gKey, e)}
                                className="bg-indigo-950/20 hover:bg-indigo-950/35 font-bold text-indigo-400 cursor-pointer transition"
                              >
                                <td className="p-2.5" colSpan={4}>
                                  <span className="inline-flex items-center gap-1.5">
                                    {grpOpen ? (
                                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span>{row.label}</span>
                                  </span>
                                </td>
                              </tr>
                            );
                          }
                          const isGrandTotal =
                            row.label === 'TOTAL ASSETS' || row.label === 'TOTAL EQUITY AND LIABILITIES';
                          if (currentGroupKey && !isNodeExpanded(currentGroupKey) && !isGrandTotal) {
                            return null;
                          }
                          return (
                            <tr
                              key={`bs-r-${idx}`}
                              className={row.isTotal ? 'hv-elevated font-black' : 'hover:bg-[var(--hover-surface)]'}
                            >
                              <td className={`p-2 ${row.isTotal ? '' : 'pl-8'} text-[var(--text-primary)]`}>
                                {row.label}
                              </td>
                              <td className="p-2 text-center font-mono text-[var(--text-muted)]">{row.note}</td>
                              <td
                                className={`p-2 text-right font-mono ${
                                  row.isTotal ? 'text-emerald-500 font-black' : 'font-semibold text-[var(--text-primary)]'
                                }`}
                              >
                                {formatCurrency(row.cy, currency)}
                              </td>
                              <td className="p-2 text-right font-mono text-[var(--text-secondary)]">
                                {formatCurrency(row.py, currency)}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* SECTION 2: STATEMENT OF PROFIT & LOSS (NOTES 41–55) */}
            <div className="space-y-2 hv-elevated/40 rounded-xl border border-[var(--border-primary)] p-3">
              <button
                type="button"
                onClick={(e) => toggleTreeNode('sch3v_sec_2', e)}
                className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
              >
                <h4 className="text-xs font-black uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                  {isNodeExpanded('sch3v_sec_2') ? (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  )}
                  <span>2. Statement of Profit &amp; Loss (Notes 41–55)</span>
                </h4>
                <span className="font-mono text-[11px] font-bold text-emerald-500">
                  PAT: {formatCurrency(scheduleIIIModel.pat, currency)}
                </span>
              </button>
              {isNodeExpanded('sch3v_sec_2') && (
                <div className="overflow-x-auto border border-[var(--border-primary)] rounded-xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="hv-elevated border-b border-[var(--border-primary)] text-[11px] font-bold text-[var(--text-secondary)]">
                        <th className="p-2.5">Particulars</th>
                        <th className="p-2.5 text-center w-20">Note No.</th>
                        <th className="p-2.5 text-right text-emerald-500 w-36">Current Year (CY)</th>
                        <th className="p-2.5 text-right text-indigo-400 w-36">Previous Year (PY)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-primary)]">
                      {(() => {
                        let currentGroupKey: string | null = null;
                        return scheduleIIIModel.plRows.map((row, idx) => {
                          if (row.isHeader) {
                            currentGroupKey = `sch3v_pl_grp_${idx}`;
                            const grpOpen = isNodeExpanded(currentGroupKey);
                            const gKey = currentGroupKey;
                            return (
                              <tr
                                key={`pl-h-${idx}`}
                                onClick={(e) => toggleTreeNode(gKey, e)}
                                className="bg-amber-950/20 hover:bg-amber-950/35 font-bold text-amber-500 cursor-pointer transition"
                              >
                                <td className="p-2.5" colSpan={4}>
                                  <span className="inline-flex items-center gap-1.5">
                                    {grpOpen ? (
                                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span>{row.label}</span>
                                  </span>
                                </td>
                              </tr>
                            );
                          }
                          if (row.isTotal && row.label === 'Total Expenses (IV)') {
                            currentGroupKey = null;
                          }
                          if (currentGroupKey && !isNodeExpanded(currentGroupKey)) {
                            return null;
                          }
                          return (
                            <tr
                              key={`pl-r-${idx}`}
                              className={row.isTotal ? 'hv-elevated font-black' : 'hover:bg-[var(--hover-surface)]'}
                            >
                              <td className={`p-2 ${row.isTotal ? '' : 'pl-8'} text-[var(--text-primary)]`}>
                                {row.label}
                              </td>
                              <td className="p-2 text-center font-mono text-[var(--text-muted)]">{row.note}</td>
                              <td
                                className={`p-2 text-right font-mono ${
                                  row.isTotal ? 'text-emerald-500 font-black' : 'font-semibold text-[var(--text-primary)]'
                                }`}
                              >
                                {row.note === 55 ? `${row.cy.toFixed(2)}` : formatCurrency(row.cy, currency)}
                              </td>
                              <td className="p-2 text-right font-mono text-[var(--text-secondary)]">
                                {row.note === 55 ? '0.00' : formatCurrency(row.py, currency)}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* SECTION 3: STATEMENT OF CASH FLOWS (INDIRECT METHOD) */}
            <div className="space-y-2 hv-elevated/40 rounded-xl border border-[var(--border-primary)] p-3">
              <button
                type="button"
                onClick={(e) => toggleTreeNode('sch3v_sec_3', e)}
                className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
              >
                <h4 className="text-xs font-black uppercase tracking-wider text-cyan-500 flex items-center gap-1.5">
                  {isNodeExpanded('sch3v_sec_3') ? (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  )}
                  <span>3. Statement of Cash Flows (Indirect Method)</span>
                </h4>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                    cashFlowResult.reconciliation.isReconciledWithBalanceSheet ? 'hv-pill-emerald' : 'hv-pill-amber'
                  }`}
                >
                  {cashFlowResult.reconciliation.isReconciledWithBalanceSheet ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {cashFlowResult.reconciliation.isReconciledWithBalanceSheet
                      ? 'RECONCILED WITH BS'
                      : `Variance ${formatCurrency(Math.abs(cashFlowResult.reconciliation.bsVariance), currency)}`}
                  </span>
                </span>
              </button>
              {isNodeExpanded('sch3v_sec_3') && (
                <div className="overflow-x-auto border border-[var(--border-primary)] rounded-xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="hv-elevated border-b border-[var(--border-primary)] text-[11px] font-bold text-[var(--text-secondary)]">
                        <th className="p-2.5">Cash Flow Activity</th>
                        <th className="p-2.5 text-right text-emerald-500 w-40">Current Year (CY)</th>
                        <th className="p-2.5 text-right text-indigo-400 w-40">Previous Year (PY)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-primary)]">
                      <tr><td className="p-2 pl-5">Profit / (Loss) Before Tax</td><td className="p-2 text-right font-mono">{formatCurrency(cashFlowResult.indirect.netProfitBeforeTax, currency)}</td><td className="p-2 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(0, currency)}</td></tr>
                      <tr><td className="p-2 pl-5">Operating Profit Before Working Capital Changes</td><td className="p-2 text-right font-mono">{formatCurrency(cashFlowResult.indirect.operatingProfitBeforeWC, currency)}</td><td className="p-2 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(0, currency)}</td></tr>
                      <tr className="font-bold"><td className="p-2">A. Net Cash from / (used in) Operating Activities</td><td className="p-2 text-right font-mono text-emerald-500">{formatCurrency(cashFlowResult.indirect.netCashFromOperating, currency)}</td><td className="p-2 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(0, currency)}</td></tr>
                      <tr className="font-bold"><td className="p-2">B. Net Cash from / (used in) Investing Activities</td><td className="p-2 text-right font-mono text-emerald-500">{formatCurrency(cashFlowResult.investing.netCashFromInvesting, currency)}</td><td className="p-2 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(0, currency)}</td></tr>
                      <tr className="font-bold"><td className="p-2">C. Net Cash from / (used in) Financing Activities</td><td className="p-2 text-right font-mono text-emerald-500">{formatCurrency(cashFlowResult.financing.netCashFromFinancing, currency)}</td><td className="p-2 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(0, currency)}</td></tr>
                      <tr className="hv-elevated font-bold"><td className="p-2">Net Change in Cash &amp; Cash Equivalents (A + B + C)</td><td className="p-2 text-right font-mono">{formatCurrency(cashFlowResult.reconciliation.netChangeInCash, currency)}</td><td className="p-2 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(0, currency)}</td></tr>
                      <tr><td className="p-2 pl-5">Add: Opening Cash &amp; Bank Balances</td><td className="p-2 text-right font-mono">{formatCurrency(cashFlowResult.reconciliation.openingCashAndBank, currency)}</td><td className="p-2 text-right font-mono text-[var(--text-secondary)]">{formatCurrency(0, currency)}</td></tr>
                      <tr className="hv-elevated font-black"><td className="p-2">Closing Cash &amp; Bank Balances (BS: {formatCurrency(cashFlowResult.reconciliation.balanceSheetCashAndBank, currency)})</td><td className="p-2 text-right font-mono text-emerald-500">{formatCurrency(cashFlowResult.reconciliation.closingCashAndBank, currency)}</td><td className="p-2 text-right font-mono text-indigo-400">{formatCurrency(0, currency)}</td></tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* SECTION 4: STATEMENT OF CHANGES IN EQUITY */}
            <div className="space-y-2 hv-elevated/40 rounded-xl border border-[var(--border-primary)] p-3">
              <button
                type="button"
                onClick={(e) => toggleTreeNode('sch3v_sec_4', e)}
                className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
              >
                <h4 className="text-xs font-black uppercase tracking-wider text-amber-500 flex items-center gap-1.5">
                  {isNodeExpanded('sch3v_sec_4') ? (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  )}
                  <span>4. Statement of Changes in Equity (SOCE)</span>
                </h4>
                <span className="font-mono text-[11px] font-bold text-amber-500">
                  Closing Equity: {formatCurrency(scheduleIIIModel.shareCapitalCy + scheduleIIIModel.otherEquityClosingCy, currency)}
                </span>
              </button>
              {isNodeExpanded('sch3v_sec_4') && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="overflow-x-auto border border-[var(--border-primary)] rounded-xl">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="hv-elevated border-b border-[var(--border-primary)] text-[11px] font-bold">
                          <th className="p-2.5">A. Equity Share Capital (Note 22)</th>
                          <th className="p-2.5 text-right">Amount (CY)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-primary)]">
                        <tr><td className="p-2">Balance at beginning of reporting period</td><td className="p-2 text-right font-mono">{formatCurrency(scheduleIIIModel.shareCapitalCy, currency)}</td></tr>
                        <tr><td className="p-2">Changes due to prior period errors</td><td className="p-2 text-right font-mono">{formatCurrency(0, currency)}</td></tr>
                        <tr><td className="p-2">Changes in equity share capital during CY</td><td className="p-2 text-right font-mono">{formatCurrency(0, currency)}</td></tr>
                        <tr className="hv-elevated font-black"><td className="p-2">Balance at end of reporting period</td><td className="p-2 text-right font-mono text-emerald-500">{formatCurrency(scheduleIIIModel.shareCapitalCy, currency)}</td></tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="overflow-x-auto border border-[var(--border-primary)] rounded-xl">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="hv-elevated border-b border-[var(--border-primary)] text-[11px] font-bold">
                          <th className="p-2.5">B. Other Equity / Reserves &amp; Surplus (Note 23)</th>
                          <th className="p-2.5 text-right">Amount (CY)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-primary)]">
                        <tr><td className="p-2">Opening Reserves &amp; Surplus (incl. Drawings)</td><td className="p-2 text-right font-mono">{formatCurrency(scheduleIIIModel.otherEquityOpeningCy, currency)}</td></tr>
                        <tr><td className="p-2">Add: Total Comprehensive Income / Profit (Loss)</td><td className="p-2 text-right font-mono">{formatCurrency(scheduleIIIModel.totalComprehensiveIncome, currency)}</td></tr>
                        <tr><td className="p-2">Less: Dividends / Transfers</td><td className="p-2 text-right font-mono">{formatCurrency(0, currency)}</td></tr>
                        <tr className="hv-elevated font-black"><td className="p-2">Closing Other Equity</td><td className="p-2 text-right font-mono text-emerald-500">{formatCurrency(scheduleIIIModel.otherEquityClosingCy, currency)}</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* SECTION 5: MANDATORY MCA DISCLOSURES (AGEING & 11 ANALYTICAL RATIOS) */}
            <div className="space-y-3 hv-elevated/40 rounded-xl border border-[var(--border-primary)] p-3">
              <button
                type="button"
                onClick={(e) => toggleTreeNode('sch3v_sec_5', e)}
                className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
              >
                <h4 className="text-xs font-black uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                  {isNodeExpanded('sch3v_sec_5') ? (
                    <ChevronDown className="w-4 h-4 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  )}
                  <span>5. Mandatory MCA Disclosures (Ageing Schedules &amp; 11 Analytical Ratios)</span>
                </h4>
                <span className="text-[11px] font-bold text-[var(--text-muted)]">
                  {scheduleIIIModel.ratios.length} Ratios • 2 Ageing Schedules
                </span>
              </button>

              {isNodeExpanded('sch3v_sec_5') && (
                <div className="space-y-2.5 pl-2 border-l border-rose-500/25 ml-1.5">
                  {/* 5A. Trade Receivables Ageing */}
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={(e) => toggleTreeNode('sch3v_sec_5a', e)}
                      className="w-full flex items-center justify-between px-2 py-1 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer text-[11px] font-bold text-[var(--text-primary)]"
                    >
                      <span className="flex items-center gap-1.5">
                        {isNodeExpanded('sch3v_sec_5a') ? (
                          <ChevronDown className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                        )}
                        <span>5A. Trade Receivables Ageing (Note 16)</span>
                      </span>
                      <span className="font-mono text-emerald-500">
                        {formatCurrency(scheduleIIIModel.recAge.total, currency)}
                      </span>
                    </button>
                    {isNodeExpanded('sch3v_sec_5a') && (
                      <div className="overflow-x-auto border border-[var(--border-primary)] rounded-xl">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="hv-elevated border-b border-[var(--border-primary)] text-[11px] font-bold">
                              <th className="p-2.5">Category</th>
                              <th className="p-2.5 text-right">&lt; 6 Months</th>
                              <th className="p-2.5 text-right">6m – 1 Year</th>
                              <th className="p-2.5 text-right">1 – 2 Years</th>
                              <th className="p-2.5 text-right">2 – 3 Years</th>
                              <th className="p-2.5 text-right">&gt; 3 Years</th>
                              <th className="p-2.5 text-right text-emerald-500">Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr className="font-mono">
                              <td className="p-2.5 font-sans font-semibold">Undisputed — Considered Good</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.recAge.lt6m, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.recAge.m6to1y, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.recAge.y1to2, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.recAge.y2to3, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.recAge.gt3y, currency)}</td>
                              <td className="p-2.5 text-right font-black text-emerald-500">{formatCurrency(scheduleIIIModel.recAge.total, currency)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* 5B. Trade Payables Ageing (MSME vs Others) */}
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={(e) => toggleTreeNode('sch3v_sec_5b', e)}
                      className="w-full flex items-center justify-between px-2 py-1 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer text-[11px] font-bold text-[var(--text-primary)]"
                    >
                      <span className="flex items-center gap-1.5">
                        {isNodeExpanded('sch3v_sec_5b') ? (
                          <ChevronDown className="w-3.5 h-3.5 text-amber-500" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                        )}
                        <span>5B. Trade Payables Ageing — MSME vs Others (Notes 33 &amp; 34)</span>
                      </span>
                      <span className="font-mono text-amber-500">
                        {formatCurrency(scheduleIIIModel.payAgeMsme.total + scheduleIIIModel.payAgeOther.total, currency)}
                      </span>
                    </button>
                    {isNodeExpanded('sch3v_sec_5b') && (
                      <div className="overflow-x-auto border border-[var(--border-primary)] rounded-xl">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="hv-elevated border-b border-[var(--border-primary)] text-[11px] font-bold">
                              <th className="p-2.5">Category</th>
                              <th className="p-2.5 text-right">&lt; 1 Year</th>
                              <th className="p-2.5 text-right">1 – 2 Years</th>
                              <th className="p-2.5 text-right">2 – 3 Years</th>
                              <th className="p-2.5 text-right">&gt; 3 Years</th>
                              <th className="p-2.5 text-right text-emerald-500">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-primary)] font-mono">
                            <tr>
                              <td className="p-2.5 font-sans font-semibold">(i) MSME (Micro &amp; Small Enterprises)</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.payAgeMsme.lt1y, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.payAgeMsme.y1to2, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.payAgeMsme.y2to3, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.payAgeMsme.gt3y, currency)}</td>
                              <td className="p-2.5 text-right font-bold text-amber-500">{formatCurrency(scheduleIIIModel.payAgeMsme.total, currency)}</td>
                            </tr>
                            <tr>
                              <td className="p-2.5 font-sans font-semibold">(ii) Others</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.payAgeOther.lt1y, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.payAgeOther.y1to2, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.payAgeOther.y2to3, currency)}</td>
                              <td className="p-2.5 text-right">{formatCurrency(scheduleIIIModel.payAgeOther.gt3y, currency)}</td>
                              <td className="p-2.5 text-right font-bold text-emerald-500">{formatCurrency(scheduleIIIModel.payAgeOther.total, currency)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* 5C. 11 MCA Analytical Ratios */}
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={(e) => toggleTreeNode('sch3v_sec_5c', e)}
                      className="w-full flex items-center justify-between px-2 py-1 rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer text-[11px] font-bold text-[var(--text-primary)]"
                    >
                      <span className="flex items-center gap-1.5">
                        {isNodeExpanded('sch3v_sec_5c') ? (
                          <ChevronDown className="w-3.5 h-3.5 text-indigo-400" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                        )}
                        <span>5C. 11 MCA Analytical Ratios</span>
                      </span>
                      <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                        {scheduleIIIModel.ratios.length} items
                      </span>
                    </button>
                    {isNodeExpanded('sch3v_sec_5c') && (
                      <div className="overflow-x-auto border border-[var(--border-primary)] rounded-xl">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="hv-elevated border-b border-[var(--border-primary)] text-[11px] font-bold">
                              <th className="p-2.5">Analytical Ratio</th>
                              <th className="p-2.5">Formula</th>
                              <th className="p-2.5 text-right text-emerald-500">CY</th>
                              <th className="p-2.5 text-right text-indigo-400">PY</th>
                              <th className="p-2.5 text-right">% Variance</th>
                              <th className="p-2.5">Reason for Variance (&gt;25%)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-primary)]">
                            {scheduleIIIModel.ratios.map((rt) => (
                              <tr key={rt.name} className="hover:bg-[var(--hover-surface)]">
                                <td className="p-2 font-semibold text-[var(--text-primary)] whitespace-nowrap">{rt.name}</td>
                                <td className="p-2 text-[var(--text-muted)] text-[11px]">{rt.formula}</td>
                                <td className="p-2 text-right font-mono font-bold text-emerald-500 whitespace-nowrap">
                                  {rt.cy !== null ? `${rt.cy.toFixed(2)}${rt.unit}` : 'N/A'}
                                </td>
                                <td className="p-2 text-right font-mono text-[var(--text-secondary)] whitespace-nowrap">
                                  {rt.py !== null ? `${rt.py.toFixed(2)}${rt.unit}` : '0.00'}
                                </td>
                                <td className="p-2 text-right font-mono whitespace-nowrap">
                                  {rt.variancePct !== null ? `${rt.variancePct.toFixed(1)}%` : '—'}
                                </td>
                                <td className="p-2 text-[11px] text-[var(--text-secondary)]">{rt.reason}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
          </div>
        );

        if (isFullScreen && typeof document !== 'undefined') {
          return (
            <>
              {createPortal(
                <div
                  data-theme="slate"
                  className="comfortable-erp-view fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col overflow-hidden"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`${activeReportTitle} — Full Screen View`}
                >
                  {/* Sticky Compact Full-Screen Header */}
                  <header className="shrink-0 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-3 sm:px-5 py-2.5 flex flex-col gap-2 shadow-2xl">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-2 rounded-xl bg-indigo-600/25 border border-indigo-500/40 text-indigo-300 shrink-0">
                          <PieChart className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm sm:text-base font-black text-white truncate">
                              {activeReportTitle}
                            </h2>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-amber-300 truncate max-w-[260px]">
                              {getSafeCompanyDisplayName(data.company)}
                            </span>
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-indigo-950/80 border border-indigo-500/40 text-indigo-200 whitespace-nowrap">
                              {statementPeriodLabel}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border whitespace-nowrap ${
                                headerReconciliation.isVerified
                                  ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                                  : 'bg-amber-950/70 border-amber-500/40 text-amber-300'
                              }`}
                            >
                              {headerReconciliation.isVerified ? 'Zero-Diff Verified' : 'Check Diff'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Unified Expand All / Collapse All Toggle */}
                        <button
                          type="button"
                          onClick={isExpandedAllActive ? collapseAllTreeNodes : expandAllTreeNodes}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-bold text-xs transition cursor-pointer whitespace-nowrap ${
                            isExpandedAllActive
                              ? 'bg-indigo-600 text-white border-indigo-500 shadow'
                              : 'bg-slate-950 text-indigo-300 border-slate-700 hover:bg-indigo-500/20'
                          }`}
                          title={isHindi ? 'सभी स्तर खोलें / बंद करें (Alt+F1)' : 'Expand All / Collapse All hierarchy levels (Alt+F1)'}
                        >
                          <ListTree className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isExpandedAllActive
                              ? (isHindi ? 'बंद करें (Collapse All)' : 'Collapse All')
                              : (isHindi ? 'सभी खोलें (Expand All)' : 'Expand All')}
                          </span>
                        </button>

                        {perms.canExportData && (
                          <>
                            <button
                              type="button"
                              onClick={handleExportExcel}
                              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-3 py-2 rounded-lg shadow transition cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                              <span>{isHindi ? 'Excel (.xlsx)' : 'Export Excel'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowPrintModal(true)}
                              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs px-3 py-2 rounded-lg shadow transition cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>{isHindi ? 'प्रिंट / PDF' : 'Print / PDF'}</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => setIsFullScreen(false)}
                          className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs px-3.5 py-2 rounded-lg shadow-lg transition cursor-pointer whitespace-nowrap shrink-0"
                          title={isHindi ? 'फुल-स्क्रीन से बाहर निकलें (Esc)' : 'Exit Full Screen (Esc)'}
                        >
                          <Minimize2 className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'बंद करें (Esc)' : 'Exit Full Screen (Esc)'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Compact Secondary Switcher Strip: Report Tabs + Period Scope + Granularity */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 text-xs">
                      <div className="flex items-center gap-1 overflow-x-auto">
                        {(
                          [
                            { id: 'TRADING_PL', en: 'Trading & P&L', hi: 'ट्रेडिंग व P&L' },
                            { id: 'BS', en: 'Balance Sheet', hi: 'बैलेंस शीट' },
                            { id: 'TB', en: 'Trial Balance', hi: 'ट्रायल बैलेंस' },
                            { id: 'SCH34', en: 'Schedule III/IV', hi: 'Schedule III/IV' },
                            { id: 'SCH3_VERTICAL', en: 'Schedule-III Vertical (CY vs PY)', hi: 'Schedule-III वर्टिकल' },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setActiveReport(t.id)}
                            className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer whitespace-nowrap ${
                              activeReport === t.id
                                ? 'bg-indigo-600 text-white shadow'
                                : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {isHindi ? t.hi : t.en}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'SUMMARY', en: 'Summary', hi: 'सारांश' },
                            { id: 'DAILY', en: 'Daily', hi: 'दैनिक' },
                            { id: 'MONTHLY', en: 'Monthly', hi: 'मासिक' },
                            { id: 'QUARTERLY', en: 'Quarterly', hi: 'तिमाही' },
                            { id: 'YEARLY', en: 'Yearly', hi: 'वार्षिक' },
                          ] as { id: ReportGranularity; en: string; hi: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setGranularity(opt.id);
                              setExpandedPeriodKey(null);
                            }}
                            className={`px-2.5 py-1 rounded-lg font-semibold border transition cursor-pointer whitespace-nowrap ${
                              granularity === opt.id
                                ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                            }`}
                          >
                            {isHindi ? opt.hi : opt.en}
                          </button>
                        ))}
                      </div>
                    </div>
                  </header>

                  {/* 100% Width & Height Report Canvas */}
                  <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-4 overflow-hidden">
                    {reportWorkspaceBody}
                  </div>
                </div>,
                document.body
              )}
              <div className="flex-1 min-h-0 flex items-center justify-center text-xs text-[var(--text-muted)] hv-surface rounded-2xl border border-[var(--border-primary)]">
                {isHindi ? 'रिपोर्ट फुल-स्क्रीन व्यू में खुली है — बाहर निकलने के लिए Esc दबाएँ' : 'Report open in Full-Screen Workspace — press Esc to exit'}
              </div>
            </>
          );
        }

        return reportWorkspaceBody;
      })()}

      {/* FINANCIAL STATEMENT PRINT & EXPORT MODAL */}
      {showPrintModal && (
        <FinancialPrintModal
          data={data}
          isHindi={isHindi}
          activeReport={activeReport}
          initialViewMode={viewMode}
          periodLabel={statementPeriodLabel}
          tbOptions={{
            showOpening: tbShowOpening,
            showTransactions: tbShowTransactions,
            showClosing: tbShowClosing
          }}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {/* INTERACTIVE DETAIL DRILLDOWN MODAL (4-Layer Multi-Level + Edit) */}
      {detailModalPayload && (
        <FinancialDetailModal
          data={data}
          isHindi={isHindi}
          payload={detailModalPayload}
          reportTitle={activeReportTitle}
          isEditModalOpen={isEditModalOpen}
          onClose={() => setDetailModalPayload(null)}
          onInspectAccountOrParty={(id, name, preferredKind) => setDrillAccountTarget({ id, name, preferredKind })}
          onEditInvoice={!perms.isReadOnly ? onEditInvoice : undefined}
          onEditPurchaseBill={!perms.isReadOnly ? onEditPurchaseBill : undefined}
          onEditVoucher={!perms.isReadOnly ? onEditVoucher : undefined}
        />
      )}

      {/* INDIVIDUAL ACCOUNT / PARTY LEDGER STATEMENT MODAL */}
      {drillAccountTarget && (
        <LedgerDrilldownModal
          data={data}
          isHindi={isHindi}
          partyOrAccountId={drillAccountTarget.id}
          targetName={drillAccountTarget.name}
          preferredKind={drillAccountTarget.preferredKind}
          reportTitle={activeReportTitle}
          isEditModalOpen={isEditModalOpen}
          onClose={() => setDrillAccountTarget(null)}
          onEditInvoice={!perms.isReadOnly ? onEditInvoice : undefined}
          onEditPurchaseBill={!perms.isReadOnly ? onEditPurchaseBill : undefined}
          onEditVoucher={!perms.isReadOnly ? onEditVoucher : undefined}
        />
      )}

      {/* REPORT SETTINGS MODAL (Closing Stock Mode, View Mode, Zero Balances, TB Columns, Negative Stock Billing) */}
      {showReportSettings && (
        <div className="fixed inset-0 z-[96] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden my-auto">
            <div className="hv-elevated px-5 py-4 border-b border-[var(--border-primary)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl hv-pill-indigo border">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-[var(--text-primary)]">
                    {isHindi ? 'वित्तीय रिपोर्ट सेटिंग्स (Report Settings)' : 'Financial Report & Valuation Settings'}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {isHindi ? 'स्टॉक मूल्यांकन, ट्रायल बैलेंस कॉलम और प्रदर्शन विकल्प नियंत्रित करें' : 'Configure Closing Stock mode, Trial Balance columns, and Tally accounting rules'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowReportSettings(false)}
                className="p-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition cursor-pointer"
                aria-label={isHindi ? 'बंद करें' : 'Close Settings'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
              {settingsNotice && (
                <div className="hv-pill-emerald border rounded-xl px-3.5 py-2.5 font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{settingsNotice}</span>
                </div>
              )}

              {/* 1. Closing Stock Valuation Mode */}
              <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <Boxes className="w-4 h-4 text-amber-500" />
                    {isHindi ? 'अंतिम स्टॉक मूल्यांकन विधि (Closing Stock Mode)' : 'Closing Stock Valuation Mode'}
                  </span>
                  <span className="font-mono font-bold text-indigo-500">
                    Auto WAC: {formatCurrency(autoComputedClosingStock, currency)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      applyClosingStockSetting('AUTO');
                      setSettingsNotice(isHindi ? 'Auto WAC स्टॉक मूल्यांकन सक्रिय किया गया' : 'Switched to Auto WAC (Tally Engine) Closing Stock');
                    }}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      !isManualClosingStock
                        ? 'bg-indigo-600/10 border-indigo-500 text-[var(--text-primary)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="font-bold">{isHindi ? 'Auto WAC (स्वचालित Tally इंजन)' : 'Auto WAC (Tally Engine)'}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {isHindi ? 'सभी आइटमों के भारित औसत मूल्य के आधार पर' : 'Weighted Average Cost across all active & non-moving stock'}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const val = parseFloat(closingStockDraft);
                      applyClosingStockSetting('MANUAL', Number.isFinite(val) ? val : autoComputedClosingStock);
                      setSettingsNotice(isHindi ? 'मैनुअल क्लोज़िंग स्टॉक सक्रिय किया गया' : 'Manual Closing Stock Override enabled');
                    }}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      isManualClosingStock
                        ? 'bg-amber-500/10 border-amber-500 text-[var(--text-primary)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="font-bold">{isHindi ? 'मैनुअल ओवरराइड (Manual Value)' : 'Manual Override Value'}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {isHindi ? 'स्वयं निर्धारित क्लोज़िंग स्टॉक राशि दर्ज करें' : 'Enter a custom audited closing stock figure'}
                    </div>
                  </button>
                </div>

                {isManualClosingStock && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      step="0.01"
                      value={closingStockDraft}
                      onChange={(e) => setClosingStockDraft(e.target.value)}
                      placeholder="Enter Closing Stock Value"
                      className="flex-1 hv-input border border-amber-500/50 rounded-xl px-3 py-2 font-mono text-sm outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = parseFloat(closingStockDraft);
                        if (Number.isFinite(parsed)) {
                          applyClosingStockSetting('MANUAL', parsed);
                          setSettingsNotice(isHindi ? 'मैनुअल स्टॉक मूल्य सहेजा गया' : 'Manual Closing Stock value updated');
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold cursor-pointer transition"
                    >
                      {isHindi ? 'लागू करें' : 'Apply Value'}
                    </button>
                  </div>
                )}
              </div>

              {/* 2. Display & Zero-Balance Ledgers */}
              <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] space-y-3">
                <div className="font-extrabold text-sm text-[var(--text-primary)]">
                  {isHindi ? 'प्रदर्शन एवं शून्य-शेष विकल्प (Display & Hierarchy)' : 'Statement Display & Zero-Balance Rules'}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    {isHindi ? 'डिफ़ॉल्ट दृश्य (View Mode):' : 'Default View Mode:'}
                  </span>
                  <div className="flex items-center bg-[var(--bg-surface)] p-1 rounded-xl border border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('condensed');
                        collapseAllTreeNodes();
                        const cfg = loadAppConfig();
                        saveAppConfig({ ...cfg, defaultFinancialReportMode: 'condensed' });
                      }}
                      className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                        viewMode === 'condensed' ? 'bg-indigo-600 text-white hv-keep-white' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {isHindi ? 'संक्षिप्त (Condensed)' : 'Condensed'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        expandAllTreeNodes();
                        const cfg = loadAppConfig();
                        saveAppConfig({ ...cfg, defaultFinancialReportMode: 'detailed' });
                      }}
                      className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                        viewMode === 'detailed' ? 'bg-indigo-600 text-white hv-keep-white' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {isHindi ? 'विस्तृत (Detailed)' : 'Detailed'}
                    </button>
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] cursor-pointer">
                  <div>
                    <div className="font-bold text-[var(--text-primary)]">
                      {isHindi ? 'शून्य-शेष वाले खाते दिखाएँ (Show Zero-Balance Ledgers)' : 'Show Zero-Balance Ledgers'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'बिना गतिविधि या 0 शेष वाले लेज़र भी रिपोर्ट में शामिल करें' : 'Include ledgers with ₹0.00 activity in P&L, Balance Sheet & Trial Balance'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={showZeroBalanceLedgers}
                    onChange={(e) => {
                      const nextVal = e.target.checked;
                      setShowZeroBalanceLedgers(nextVal);
                      const cfg = loadAppConfig();
                      saveAppConfig({ ...cfg, showZeroBalanceLedgers: nextVal });
                    }}
                    className="w-4 h-4 accent-indigo-600 cursor-pointer"
                  />
                </label>
              </div>

              {/* 3. Trial Balance Columns */}
              <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] space-y-2.5">
                <div className="font-extrabold text-sm text-[var(--text-primary)]">
                  {isHindi ? 'ट्रायल बैलेंस कॉलम (Trial Balance Columns)' : 'Trial Balance Column Visibility'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tbShowOpening}
                      onChange={(e) => setTbShowOpening(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    <span className="font-semibold text-[var(--text-primary)]">{isHindi ? 'प्रारंभिक शेष (Opening)' : 'Opening Balance'}</span>
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tbShowTransactions}
                      onChange={(e) => setTbShowTransactions(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    <span className="font-semibold text-[var(--text-primary)]">{isHindi ? 'अवधि लेनदेन (Transactions Dr/Cr)' : 'Period Transactions (Dr/Cr)'}</span>
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tbShowClosing}
                      onChange={(e) => setTbShowClosing(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    <span className="font-semibold text-[var(--text-primary)]">{isHindi ? 'अंतिम शेष (Closing)' : 'Closing Balance'}</span>
                  </label>
                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tbYearWise}
                      onChange={(e) => setTbYearWise(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    <span className="font-semibold text-[var(--text-primary)]">{isHindi ? 'वर्ष-वार तुलना (Year-Wise)' : 'Year-Wise Comparison'}</span>
                  </label>
                </div>
              </div>

              {/* 4. Negative Stock Accounting & Billing Rule */}
              <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] space-y-2.5">
                <div className="font-extrabold text-sm text-[var(--text-primary)]">
                  {isHindi ? 'नेगेटिव स्टॉक बिलिंग व मूल्यांकन नियम (Tally Mode)' : 'Negative Stock Valuation & Billing Rule'}
                </div>
                <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] cursor-pointer">
                  <div>
                    <div className="font-bold text-[var(--text-primary)]">
                      {isHindi ? 'नेगेटिव स्टॉक की अनुमति दें (Allow Negative Stock - Tally Mode)' : 'Allow Negative Stock (Tally Mode)'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {isHindi
                        ? 'सक्रिय होने पर नेगेटिव स्टॉक बिलिंग एवं नेगेटिव स्टॉक समूहों का सटीक Tally मूल्यांकन मान्य रहता है'
                        : 'Permits negative stock billing and nets negative stock groups directly in Closing Stock valuation'}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={fullSource.company.allowNegativeStock !== false}
                    onChange={(e) => {
                      const allow = e.target.checked;
                      const cfg = loadAppConfig();
                      saveAppConfig({
                        ...cfg,
                        negativeStockMode: allow ? 'ALLOW' : 'BLOCK',
                        negativeStockWarning: !allow,
                      });
                      onUpdateCompany?.({
                        ...fullSource.company,
                        allowNegativeStock: allow,
                      });
                      setSettingsNotice(
                        allow
                          ? (isHindi ? 'Tally नेगेटिव स्टॉक मोड सक्रिय किया गया' : 'Negative Stock Tally Mode enabled')
                          : (isHindi ? 'नेगेटिव स्टॉक बिलिंग प्रतिबंधित की गई' : 'Negative Stock billing blocked')
                      );
                    }}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div className="hv-elevated px-5 py-3 border-t border-[var(--border-primary)] flex justify-end">
              <button
                type="button"
                onClick={() => setShowReportSettings(false)}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-extrabold text-xs cursor-pointer transition shadow"
              >
                {isHindi ? 'हो गया (Done)' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
