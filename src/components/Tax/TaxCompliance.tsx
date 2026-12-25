import React, { useState, useEffect, useMemo } from 'react';
import { 
  FileCheck2, 
  Download, 
  Building2, 
  CheckCircle2, 
  ArrowUpRight, 
  ArrowRight,
  PieChart as PieChartIcon,
  Calculator,
  ShieldCheck,
  Search,
  Check,
  AlertCircle,
  FileSpreadsheet,
  Globe,
  Sparkles,
  Receipt,
  Coins,
  FileText,
  Layers,
  Calendar,
  Filter,
  Truck,
  ClipboardCheck,
  BookOpenCheck,
  Lock,
  X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Account, AppData, GstPortalData, SalesInvoice, UserRole, Voucher } from '../../types';
import { formatCurrency, loadAppData, saveAppData } from '../../utils/storage';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import { getFinancialSummary, calculateAccountBalances } from '../../utils/accounting';
import { exportGSTR1PortalJson, exportGSTR1OfflineExcelCsv } from '../../utils/exportHelpers';
import { fetchGSTINDetails } from '../../utils/gstin';
import { resolveCompanyTaxProfile, computeCompositionTurnoverSummary } from '../../utils/companyProfile';
import { Gstr1Report } from './Gstr1Report';
import { StatutoryDueDateAlerts } from './StatutoryDueDateAlerts';
import { Gstr2bReconciliation } from './Gstr2bReconciliation';
import { Gstr9AnnualReturn } from './Gstr9AnnualReturn';
import { GstReturnAuditReport } from './GstReturnAuditReport';
import { TdsAutomation } from './TdsAutomation';
import { EWayBillTab } from './EWayBillTab';
import { fetchLiveTaxCirculars, loadTaxRulesConfig, saveTaxRulesConfig, applyTaxCircularImpact } from '../../utils/taxRulesEngine';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';
import { AiComplianceCopilot } from '../Common/AiComplianceCopilot';

interface TaxComplianceProps {
  data: AppData;
  isHindi: boolean;
  activeFyLabel?: string;
  onSelectInvoice?: (inv: SalesInvoice) => void;
  onPrintInvoice?: (inv: SalesInvoice) => void;
  onEditInvoice?: (inv: SalesInvoice) => void;
  onOpenEWayBillModal?: (invoiceIds?: string[]) => void;
  onUpdateGstPortalData?: (updater: (prev: GstPortalData) => GstPortalData) => void;
  onPostTdsVoucher?: (voucher: Voucher) => void;
  onNavigateTab?: (tab: string) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  allowEWayBill?: boolean;
  allowTdsAndGstr2b?: boolean;
  onUpgradePlan?: () => void;
}

// Indian State Codes mapping for GSTIN validation
const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '36': 'Telangana',
  '37': 'Andhra Pradesh'
};

export const TaxCompliance: React.FC<TaxComplianceProps> = ({ 
  data, 
  isHindi, 
  activeFyLabel = '2026-27',
  onSelectInvoice, 
  onPrintInvoice,
  onEditInvoice,
  onOpenEWayBillModal,
  onUpdateGstPortalData,
  onPostTdsVoucher,
  onNavigateTab,
  activeUserRole = 'ADMIN',
  permissions,
  allowEWayBill = true,
  allowTdsAndGstr2b = true,
  onUpgradePlan
}) => {
  const effectiveRole = normalizeUserRole(activeUserRole);
  const perms = permissions || getRolePermissions(effectiveRole);
  const canEditGstPortal = !perms.isReadOnly && (perms.canCreateEditVouchers || perms.canCreateEditTransactions);
  const [localPostedTdsVouchers, setLocalPostedTdsVouchers] = useState<Voucher[]>(() => {
    try {
      const persisted = loadAppData();
      return (persisted.vouchers || []).filter((v) => v.id.startsWith('vch_tds_'));
    } catch {
      return [];
    }
  });

  const effectiveData = useMemo(() => {
    if (localPostedTdsVouchers.length === 0) return data;
    const existingIds = new Set((data.vouchers || []).map((v) => v.id));
    const additions = localPostedTdsVouchers.filter((v) => !existingIds.has(v.id));
    if (additions.length === 0) return data;
    return {
      ...data,
      vouchers: [...(data.vouchers || []), ...additions],
    };
  }, [data, localPostedTdsVouchers]);

  const handlePostTdsVoucher = (voucherData: Partial<Voucher>) => {
    if (!canEditGstPortal) return;
    const completeVoucher: Voucher = {
      id: voucherData.id || `vch_tds_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      voucherNumber: voucherData.voucherNumber || `JV-TDS-${Date.now().toString().slice(-5)}`,
      type: voucherData.type || 'JOURNAL',
      date: voucherData.date || new Date().toISOString().split('T')[0],
      partyId: voucherData.partyId,
      partyName: voucherData.partyName,
      entries: Array.isArray(voucherData.entries) ? voucherData.entries : [],
      totalAmount: Number(voucherData.totalAmount) || 0,
      narration: voucherData.narration || 'TDS Deduction Journal Voucher',
    };

    setLocalPostedTdsVouchers((prev) =>
      prev.some((v) => v.id === completeVoucher.id) ? prev : [...prev, completeVoucher]
    );

    if (onPostTdsVoucher) {
      onPostTdsVoucher(completeVoucher);
    } else {
      try {
        const persisted = loadAppData();
        if (!persisted.vouchers.some((v) => v.id === completeVoucher.id)) {
          persisted.vouchers = [...persisted.vouchers, completeVoucher];
          saveAppData(persisted, undefined, { immediate: true });
        }
      } catch {
        // Non-fatal fallback
      }
    }
  };

  const currency = effectiveData.company.currency;
  const taxProfile = resolveCompanyTaxProfile(effectiveData.company);
  const balancesMap = useMemo(() => calculateAccountBalances(effectiveData), [effectiveData]);
  const summary = useMemo(() => getFinancialSummary(effectiveData, { balancesMap }), [effectiveData, balancesMap]);

  // Active Tab & View Options state
  const [activeTab, setActiveTab] = useState<'GSTR3B' | 'GSTR1' | 'GSTR2B' | 'GSTR9' | 'GST_AUDIT' | 'TDS' | 'EWAY_BILL' | 'INSPECTOR'>('GSTR3B');
  const [showAiCopilot, setShowAiCopilot] = useState(false);
  const [gstDrillSection, setGstDrillSection] = useState<'OUTPUT' | 'ITC' | 'NET' | 'COMPOSITION' | null>(null);
  const [drillVoucherNo, setDrillVoucherNo] = useState<string | null>(null);

  // GST Inspector state
  const [testGstin, setTestGstin] = useState(data.company.gstin || '07AAAAA0000A1Z5');
  const [taxCirculars, setTaxCirculars] = useState<any[]>([]);
  const [appliedCircularIds, setAppliedCircularIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    void fetchLiveTaxCirculars().then(setTaxCirculars);
  }, []);

  const handleAutoApplyCircular = (circId: string) => {
    applyTaxCircularImpact(circId);
    setAppliedCircularIds(prev => ({ ...prev, [circId]: true }));
  };

  // Header-selected Financial Year / Period lock: GSTR-3B Change Period locks to Header FY/Period
  const cleanActiveFy = (activeFyLabel || '').trim();
  const isHeaderSingleFy = /^\d{4}-\d{2}$/.test(cleanActiveFy);
  const isHeaderLockedFy = Boolean(cleanActiveFy) && cleanActiveFy !== 'All Years';

  // Return Period Filtering state
  const [filingFrequency, setFilingFrequency] = useState<'MONTHLY' | 'QUARTERLY' | 'ALL'>('ALL');
  const [selectedFy, setSelectedFy] = useState<string>(() => (isHeaderSingleFy ? cleanActiveFy : 'ALL'));
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth());
  const [selectedQuarter, setSelectedQuarter] = useState<'Q1' | 'Q2' | 'Q3' | 'Q4'>('Q1');
  const [showPeriodModal, setShowPeriodModal] = useState<boolean>(false);

  // Always keep TaxCompliance synced with Header's active Financial Year / Period selection
  useEffect(() => {
    setSelectedFy(isHeaderSingleFy ? cleanActiveFy : 'ALL');
  }, [isHeaderSingleFy, cleanActiveFy]);

  // Keyboard shortcuts for Tax tabs (Alt+1..8), Period modal (F2), and Escape
  useEffect(() => {
    const tabOrder: Array<'GSTR3B' | 'GSTR1' | 'GSTR2B' | 'GSTR9' | 'GST_AUDIT' | 'TDS' | 'EWAY_BILL' | 'INSPECTOR'> = [
      'GSTR3B', 'GSTR1', 'GSTR2B', 'GSTR9', 'GST_AUDIT', 'TDS', 'EWAY_BILL', 'INSPECTOR'
    ];
    const handleSubTab = (ev: Event) => {
      const idx = (ev as CustomEvent<{ index: number }>).detail?.index;
      if (typeof idx === 'number' && idx >= 1 && idx <= tabOrder.length) {
        setActiveTab(tabOrder[idx - 1]);
      }
    };
    const handleOpenPeriod = () => {
      setShowPeriodModal(true);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showPeriodModal) {
        setShowPeriodModal(false);
      }
    };
    window.addEventListener('hisabveda:subtab', handleSubTab);
    window.addEventListener('hisabveda:open-period', handleOpenPeriod);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('hisabveda:subtab', handleSubTab);
      window.removeEventListener('hisabveda:open-period', handleOpenPeriod);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showPeriodModal]);

  // Date Parsing Helper
  const parseDate = (dateStr?: string): { year: number; month: number } => {
    if (!dateStr) return { year: new Date().getFullYear(), month: new Date().getMonth() };
    const clean = dateStr.split('T')[0].trim();
    const parts = clean.split(/[-/.]/);
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        if (!isNaN(y) && !isNaN(m) && m >= 0 && m <= 11) return { year: y, month: m };
      } else if (parts[2].length === 4) {
        const y = parseInt(parts[2], 10);
        const m = parseInt(parts[1], 10) - 1;
        if (!isNaN(y) && !isNaN(m) && m >= 0 && m <= 11) return { year: y, month: m };
      }
    }
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return { year: d.getFullYear(), month: d.getMonth() };
    }
    return { year: new Date().getFullYear(), month: new Date().getMonth() };
  };

  // Indian FY Helper
  const getFy = (year: number, month: number): string => {
    const startYear = month >= 3 ? year : year - 1;
    const endYearShort = (startYear + 1).toString().slice(-2);
    return `${startYear}-${endYearShort}`;
  };

  const MONTH_LIST = [
    { idx: 3, en: 'April', hi: 'अप्रैल', q: 'Q1' },
    { idx: 4, en: 'May', hi: 'मई', q: 'Q1' },
    { idx: 5, en: 'June', hi: 'जून', q: 'Q1' },
    { idx: 6, en: 'July', hi: 'जुलाई', q: 'Q2' },
    { idx: 7, en: 'August', hi: 'अगस्त', q: 'Q2' },
    { idx: 8, en: 'September', hi: 'सितंबर', q: 'Q2' },
    { idx: 9, en: 'October', hi: 'अक्टूबर', q: 'Q3' },
    { idx: 10, en: 'November', hi: 'नवंबर', q: 'Q3' },
    { idx: 11, en: 'December', hi: 'दिसंबर', q: 'Q3' },
    { idx: 0, en: 'January', hi: 'जनवरी', q: 'Q4' },
    { idx: 1, en: 'February', hi: 'फरवरी', q: 'Q4' },
    { idx: 2, en: 'March', hi: 'मार्च', q: 'Q4' }
  ];

  // Dynamically collect available FYs
  const availableFys = React.useMemo(() => {
    const fySet = new Set<string>();
    effectiveData.invoices.forEach(inv => {
      if (inv.status !== 'CANCELLED' && inv.invoiceType !== 'DELIVERY_CHALLAN') {
        const { year, month } = parseDate(inv.date);
        fySet.add(getFy(year, month));
      }
    });
    effectiveData.vouchers.forEach(vch => {
      const { year, month } = parseDate(vch.date);
      fySet.add(getFy(year, month));
    });
    fySet.add('2025-26');
    fySet.add('2026-27');
    fySet.add('2024-25');
    return Array.from(fySet).sort().reverse();
  }, [effectiveData.invoices, effectiveData.vouchers]);

  const effectiveFy = selectedFy;

  // Filter Active Invoices by Status and Selected Return Period
  const activeInvoices = useMemo(() => {
    return effectiveData.invoices.filter(inv => {
      if (inv.status === 'CANCELLED' || inv.invoiceType === 'DELIVERY_CHALLAN') return false;
      if (filingFrequency === 'ALL' && effectiveFy === 'ALL') return true;

      const { year, month } = parseDate(inv.date);
      const invFy = getFy(year, month);

      if (effectiveFy !== 'ALL' && invFy !== effectiveFy) return false;
      if (filingFrequency === 'ALL') return true;

      if (filingFrequency === 'MONTHLY') {
        return month === selectedMonth;
      }
      if (filingFrequency === 'QUARTERLY') {
        if (selectedQuarter === 'Q1') return month === 3 || month === 4 || month === 5;
        if (selectedQuarter === 'Q2') return month === 6 || month === 7 || month === 8;
        if (selectedQuarter === 'Q3') return month === 9 || month === 10 || month === 11;
        if (selectedQuarter === 'Q4') return month === 0 || month === 1 || month === 2;
      }
      return true;
    });
  }, [effectiveData.invoices, filingFrequency, effectiveFy, selectedMonth, selectedQuarter]);

  // Filter Active Vouchers by Selected Return Period
  const activeVouchers = useMemo(() => {
    return effectiveData.vouchers.filter(vch => {
      if (filingFrequency === 'ALL' && effectiveFy === 'ALL') return true;

      const { year, month } = parseDate(vch.date);
      const vchFy = getFy(year, month);

      if (effectiveFy !== 'ALL' && vchFy !== effectiveFy) return false;
      if (filingFrequency === 'ALL') return true;

      if (filingFrequency === 'MONTHLY') {
        return month === selectedMonth;
      }
      if (filingFrequency === 'QUARTERLY') {
        if (selectedQuarter === 'Q1') return month === 3 || month === 4 || month === 5;
        if (selectedQuarter === 'Q2') return month === 6 || month === 7 || month === 8;
        if (selectedQuarter === 'Q3') return month === 9 || month === 10 || month === 11;
        if (selectedQuarter === 'Q4') return month === 0 || month === 1 || month === 2;
      }
      return true;
    });
  }, [effectiveData.vouchers, filingFrequency, effectiveFy, selectedMonth, selectedQuarter]);

  // Compute Outward GST Totals from Active Sales Invoices
  const {
    totalB2BSales,
    totalCGST,
    totalSGST,
    totalIGST,
    totalOutwardCess,
    compositionSummary,
    totalOutputGST
  } = useMemo(() => {
    let b2bSales = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    let cess = 0;

    for (const inv of activeInvoices) {
      b2bSales += (inv.subtotal - inv.totalDiscount);
      cgst += inv.cgstAmount;
      sgst += inv.sgstAmount;
      igst += inv.igstAmount;
      cess += Number(inv.cessAmount) || 0;
    }

    const compSummary = computeCompositionTurnoverSummary(activeInvoices, data.company);
    return {
      totalB2BSales: b2bSales,
      totalCGST: cgst,
      totalSGST: sgst,
      totalIGST: igst,
      totalOutwardCess: cess,
      compositionSummary: compSummary,
      totalOutputGST: cgst + sgst + igst + cess,
    };
  }, [activeInvoices, data.company]);

  // Match both standard ITC IDs and imported Tally/custom ASSET ITC ledgers (excluding Output/Liability ledgers)
  const {
    itcHeadById,
    purchaseOrExpenseAccIds,
    ledgerItcCgst,
    ledgerItcSgst,
    ledgerItcIgst,
    ledgerItcCess
  } = useMemo(() => {
    const classifyItcHead = (
      acc?: Pick<Account, 'id' | 'name' | 'category' | 'subCategory' | 'mainGroup'>
    ): 'CGST' | 'SGST' | 'IGST' | 'CESS' | null => {
      if (!acc) return null;
      if (acc.id === 'acc_itc_cgst') return 'CGST';
      if (acc.id === 'acc_itc_sgst') return 'SGST';
      if (acc.id === 'acc_itc_igst') return 'IGST';
      if (acc.id === 'acc_itc_cess') return 'CESS';

      if (acc.category === 'LIABILITY') return null;
      const name = (acc.name || '').trim();
      const meta = `${name} ${acc.subCategory || ''} ${acc.mainGroup || ''}`;
      if (/output|payable|liability/i.test(name)) return null;

      const isItcLedger =
        acc.id.startsWith('acc_itc_') ||
        /(input\s*tax\s*credit|\bitc\b|electronic\s*credit|\binput\b)/i.test(meta);
      if (!isItcLedger) return null;
      if (acc.category && acc.category !== 'ASSET' && !acc.id.startsWith('acc_itc_')) return null;

      if (/igst/i.test(name)) return 'IGST';
      if (/cgst/i.test(name)) return 'CGST';
      if (/sgst|utgst/i.test(name)) return 'SGST';
      if (/cess/i.test(name)) return 'CESS';
      return null;
    };

    const headMap = new Map<string, 'CGST' | 'SGST' | 'IGST' | 'CESS'>([
      ['acc_itc_cgst', 'CGST'],
      ['acc_itc_sgst', 'SGST'],
      ['acc_itc_igst', 'IGST'],
      ['acc_itc_cess', 'CESS'],
    ]);

    const purchaseIds = new Set<string>([
      'acc_cogs', 'acc_rent', 'acc_electric', 'acc_software', 'acc_creditors',
      'acc_itc_cgst', 'acc_itc_sgst', 'acc_itc_igst', 'acc_itc_cess',
    ]);

    for (const acc of effectiveData.accounts || []) {
      const itcHead = classifyItcHead(acc);
      if (itcHead) {
        headMap.set(acc.id, itcHead);
        purchaseIds.add(acc.id);
        continue;
      }
      const meta = `${acc.name || ''} ${acc.subCategory || ''} ${acc.mainGroup || ''}`;
      if (acc.category === 'EXPENSE' || /\b(purchase|cogs|cost\s*of\s*goods)\b/i.test(meta)) {
        purchaseIds.add(acc.id);
      }
    }

    let cSum = 0;
    let sSum = 0;
    let iSum = 0;
    let cessSum = 0;
    headMap.forEach((head, accId) => {
      const bal = balancesMap.get(accId)?.netBalance ?? 0;
      if (head === 'CGST') cSum += bal;
      else if (head === 'SGST') sSum += bal;
      else if (head === 'IGST') iSum += bal;
      else if (head === 'CESS') cessSum += bal;
    });

    return {
      itcHeadById: headMap,
      purchaseOrExpenseAccIds: purchaseIds,
      ledgerItcCgst: cSum,
      ledgerItcSgst: sSum,
      ledgerItcIgst: iSum,
      ledgerItcCess: cessSum,
    };
  }, [effectiveData.accounts, balancesMap]);

  // Aggregate Inward Supplies / Purchase Vouchers
  const {
    totalInwardTaxableValue,
    inwardVoucherCount,
    inwardVouchersList,
    periodItcCgst,
    periodItcSgst,
    periodItcIgst,
    periodItcCess
  } = useMemo(() => {
    let taxableSum = 0;
    let count = 0;
    const list: Array<{ voucherNumber: string; date: string; partyName?: string; narration: string; amount: number; type: string }> = [];
    let itcC = 0;
    let itcS = 0;
    let itcI = 0;
    let itcCessSum = 0;

    const classifyEntryFallback = (accountName?: string): 'CGST' | 'SGST' | 'IGST' | 'CESS' | null => {
      const name = (accountName || '').trim();
      if (!name || /output|payable|liability/i.test(name)) return null;
      if (!/(input\s*tax\s*credit|\bitc\b|electronic\s*credit|\binput\b)/i.test(name)) {
        return null;
      }
      if (/igst/i.test(name)) return 'IGST';
      if (/cgst/i.test(name)) return 'CGST';
      if (/sgst|utgst/i.test(name)) return 'SGST';
      if (/cess/i.test(name)) return 'CESS';
      return null;
    };

    for (const vch of activeVouchers) {
      let vchTaxable = 0;
      let isPurchaseOrExpense = false;

      const entries = Array.isArray(vch?.entries) ? vch.entries : [];
      for (const entry of entries) {
        if (entry.debit > 0) {
          const itcHead = itcHeadById.get(entry.accountId) || classifyEntryFallback(entry.accountName);
          if (itcHead === 'CGST') itcC += entry.debit;
          else if (itcHead === 'SGST') itcS += entry.debit;
          else if (itcHead === 'IGST') itcI += entry.debit;
          else if (itcHead === 'CESS') itcCessSum += entry.debit;

          const isDynamicPurchaseName = /\b(purchase|cogs|expense)\b/i.test(entry.accountName || '');
          if (itcHead || purchaseOrExpenseAccIds.has(entry.accountId) || isDynamicPurchaseName) {
            isPurchaseOrExpense = true;
            if (!itcHead) {
              vchTaxable += entry.debit;
            }
          }
        }
      }

      if (isPurchaseOrExpense) {
        taxableSum += (vchTaxable || vch.totalAmount);
        count++;
        list.push({
          voucherNumber: vch.voucherNumber,
          date: vch.date,
          partyName: vch.partyName || 'Multiple Accounts',
          narration: vch.narration,
          amount: vch.totalAmount,
          type: vch.type
        });
      }
    }

    return {
      totalInwardTaxableValue: taxableSum,
      inwardVoucherCount: count,
      inwardVouchersList: list,
      periodItcCgst: itcC,
      periodItcSgst: itcS,
      periodItcIgst: itcI,
      periodItcCess: itcCessSum
    };
  }, [activeVouchers, itcHeadById, purchaseOrExpenseAccIds]);

  // ITC calculation logic with graceful fallback
  const itcCgst = (filingFrequency === 'ALL' && effectiveFy === 'ALL')
    ? ledgerItcCgst
    : (periodItcCgst > 0 ? periodItcCgst : ledgerItcCgst);
  const itcSgst = (filingFrequency === 'ALL' && effectiveFy === 'ALL')
    ? ledgerItcSgst
    : (periodItcSgst > 0 ? periodItcSgst : ledgerItcSgst);
  const itcIgst = (filingFrequency === 'ALL' && effectiveFy === 'ALL')
    ? ledgerItcIgst
    : (periodItcIgst > 0 ? periodItcIgst : ledgerItcIgst);
  const itcCess = (filingFrequency === 'ALL' && effectiveFy === 'ALL')
    ? ledgerItcCess
    : (periodItcCess > 0 ? periodItcCess : ledgerItcCess);

  const totalAvailableITC = itcCgst + itcSgst + itcIgst + itcCess;

  const getPeriodDisplayLabel = () => {
    if (filingFrequency === 'ALL' && effectiveFy === 'ALL') {
      return isHindi ? 'संपूर्ण अवधि (सभी रिकॉर्ड / All Period)' : 'All Records (All Period)';
    }
    if (filingFrequency === 'ALL') {
      return `FY ${effectiveFy} (${isHindi ? 'सक्रिय वित्तीय वर्ष की संपूर्ण अवधि' : 'All Period – Full Active FY'})`;
    }

    const fyLabel = effectiveFy === 'ALL' ? '' : ` (FY ${effectiveFy})`;

    if (filingFrequency === 'MONTHLY') {
      const mObj = MONTH_LIST.find(m => m.idx === selectedMonth);
      const startYear = effectiveFy !== 'ALL' ? (parseInt(effectiveFy.split('-')[0], 10) || new Date().getFullYear()) : new Date().getFullYear();
      const calYear = selectedMonth >= 3 ? startYear : startYear + 1;
      return `${isHindi ? mObj?.hi : mObj?.en} ${calYear}${fyLabel}`;
    }

    if (filingFrequency === 'QUARTERLY') {
      return `${selectedQuarter} Return${fyLabel}`;
    }

    return `FY ${effectiveFy}`;
  };

  const getReturnPeriodCode = () => {
    const fyRef = effectiveFy !== 'ALL' ? effectiveFy : 'ALL';
    if (filingFrequency === 'MONTHLY') {
      const startYear = fyRef !== 'ALL' ? (parseInt(fyRef.split('-')[0], 10) || new Date().getFullYear()) : new Date().getFullYear();
      const calYear = selectedMonth >= 3 ? startYear : startYear + 1;
      return `${String(selectedMonth + 1).padStart(2, '0')}${calYear}`;
    }
    if (filingFrequency === 'QUARTERLY') {
      return `${selectedQuarter}_${fyRef}`;
    }
    return `FY_${fyRef}`;
  };

  const getRecordCountForMonth = (mIdx: number) => {
    const invCount = data.invoices.filter(i => {
      if (i.status === 'CANCELLED' || i.invoiceType === 'DELIVERY_CHALLAN') return false;
      const { year, month } = parseDate(i.date);
      if (effectiveFy !== 'ALL' && getFy(year, month) !== effectiveFy) return false;
      return month === mIdx;
    }).length;

    const vchCount = data.vouchers.filter(v => {
      const { year, month } = parseDate(v.date);
      if (effectiveFy !== 'ALL' && getFy(year, month) !== effectiveFy) return false;
      return month === mIdx;
    }).length;

    return invCount + vchCount;
  };

  const getRecordCountForQuarter = (qKey: 'Q1' | 'Q2' | 'Q3' | 'Q4') => {
    const invs = data.invoices.filter(i => {
      if (i.status === 'CANCELLED' || i.invoiceType === 'DELIVERY_CHALLAN') return false;
      const { year, month } = parseDate(i.date);
      if (effectiveFy !== 'ALL' && getFy(year, month) !== effectiveFy) return false;
      if (qKey === 'Q1') return month === 3 || month === 4 || month === 5;
      if (qKey === 'Q2') return month === 6 || month === 7 || month === 8;
      if (qKey === 'Q3') return month === 9 || month === 10 || month === 11;
      if (qKey === 'Q4') return month === 0 || month === 1 || month === 2;
      return false;
    }).length;

    const vchs = data.vouchers.filter(v => {
      const { year, month } = parseDate(v.date);
      if (effectiveFy !== 'ALL' && getFy(year, month) !== effectiveFy) return false;
      if (qKey === 'Q1') return month === 3 || month === 4 || month === 5;
      if (qKey === 'Q2') return month === 6 || month === 7 || month === 8;
      if (qKey === 'Q3') return month === 9 || month === 10 || month === 11;
      if (qKey === 'Q4') return month === 0 || month === 1 || month === 2;
      return false;
    }).length;

    return invs + vchs;
  };

  // Statutory GST Set-Off Computation Rules
  const outputIgst = totalIGST;
  const outputCgst = totalCGST;
  const outputSgst = totalSGST;

  // Set-off 1: IGST Output Liability against IGST ITC -> CGST ITC -> SGST ITC
  const igstPaidViaIgstItc = Math.min(outputIgst, itcIgst);
  let remOutputIgst = outputIgst - igstPaidViaIgstItc;
  let remItcIgst = itcIgst - igstPaidViaIgstItc;

  const igstPaidViaCgstItc = Math.min(remOutputIgst, itcCgst);
  remOutputIgst -= igstPaidViaCgstItc;
  let remItcCgst = itcCgst - igstPaidViaCgstItc;

  const igstPaidViaSgstItc = Math.min(remOutputIgst, itcSgst);
  remOutputIgst -= igstPaidViaSgstItc;
  let remItcSgst = itcSgst - igstPaidViaSgstItc;

  // Set-off 2: CGST Output Liability against CGST ITC -> IGST ITC
  const cgstPaidViaCgstItc = Math.min(outputCgst, remItcCgst);
  let remOutputCgst = outputCgst - cgstPaidViaCgstItc;
  remItcCgst -= cgstPaidViaCgstItc;

  const cgstPaidViaIgstItc = Math.min(remOutputCgst, remItcIgst);
  remOutputCgst -= cgstPaidViaIgstItc;
  remItcIgst -= cgstPaidViaIgstItc;

  // Set-off 3: SGST Output Liability against SGST ITC -> IGST ITC
  const sgstPaidViaSgstItc = Math.min(outputSgst, remItcSgst);
  let remOutputSgst = outputSgst - sgstPaidViaSgstItc;
  remItcSgst -= sgstPaidViaSgstItc;

  const sgstPaidViaIgstItc = Math.min(remOutputSgst, remItcIgst);
  remOutputSgst -= sgstPaidViaIgstItc;
  remItcIgst -= sgstPaidViaIgstItc;

  // Cash Payable Breakdown
  const cashPayableIgst = Math.max(0, remOutputIgst);
  const cashPayableCgst = Math.max(0, remOutputCgst);
  const cashPayableSgst = Math.max(0, remOutputSgst);
  const cashPayableCess = Math.max(0, totalOutwardCess - itcCess);
  const totalNetCashPayable = cashPayableIgst + cashPayableCgst + cashPayableSgst + cashPayableCess;

  const totalItcUtilized = (outputIgst - cashPayableIgst) + (outputCgst - cashPayableCgst) + (outputSgst - cashPayableSgst) + Math.min(totalOutwardCess, itcCess);
  const totalItcCarryForward = remItcIgst + remItcCgst + remItcSgst + Math.max(0, itcCess - totalOutwardCess);

  // Validate GSTIN Helper
  const validateGstinDetails = (gstinStr: string) => {
    const clean = (gstinStr || '').trim().toUpperCase();
    const fetched = fetchGSTINDetails(clean);

    if (fetched.success && fetched.details) {
      const d = fetched.details;
      const isInterstate = d.stateCode !== (data.company.stateCode || '07');
      const hasName = !!(d.legalName || d.tradeName);
      const nameStr = hasName ? `${d.legalName || d.tradeName} | ` : '';
      return {
        isValid: true,
        stateCode: d.stateCode,
        stateName: d.stateName,
        pan: d.pan,
        tradeName: d.tradeName,
        legalName: d.legalName,
        address: d.principalAddress,
        constitutionOfBusiness: d.constitutionOfBusiness || 'Company',
        status: d.status,
        isInterstate,
        supplyType: isInterstate ? 'INTER-STATE (IGST Applicable)' : 'INTRA-STATE (CGST + SGST Applicable)',
        message: `Valid GSTIN (${d.gstin}): ${nameStr}State: ${d.stateName} (${d.stateCode}) | PAN: ${d.pan} | Type: ${d.constitutionOfBusiness || 'Company'} | Status: ${d.status}`
      };
    }

    return {
      isValid: false,
      stateCode: '',
      stateName: 'Unknown',
      pan: '',
      tradeName: '',
      legalName: '',
      address: '',
      isInterstate: false,
      supplyType: '',
      message: fetched.error || 'Invalid GSTIN structure.'
    };
  };

  const inspectedGstinInfo = validateGstinDetails(testGstin);

  // HSN Breakdown map
  const hsnMap = new Map<string, { hsn: string; taxable: number; taxRate: number; tax: number; uom: string; qty: number }>();

  for (const inv of activeInvoices) {
    if (inv.status === 'CANCELLED' || inv.invoiceType === 'DELIVERY_CHALLAN') continue;
    for (const item of inv.items) {
      const existing = hsnMap.get(item.hsnSacCode) || {
        hsn: item.hsnSacCode,
        taxable: 0,
        taxRate: item.taxRate,
        tax: 0,
        uom: item.unit || 'Pcs',
        qty: 0
      };
      existing.taxable += (item.quantity * item.rate * (1 - item.discountPercent / 100));
      existing.tax += item.taxAmount;
      existing.qty += item.quantity;
      hsnMap.set(item.hsnSacCode, existing);
    }
  }

  // GSTR-1 Portal JSON Export
  const handleExportGstr1Json = () => {
    exportGSTR1PortalJson(activeInvoices, data.company, data.parties);
  };

  const handleExportGstr1Excel = () => {
    exportGSTR1OfflineExcelCsv(activeInvoices, data.company, data.parties);
  };


  // GSTR-3B Portal JSON Export
  const handleExportGstr3bJson = () => {
    const periodCode = getReturnPeriodCode();
    const gstr3bPayload = {
      gstin: (data.company.gstin || '23AOZPD9829B1ZP').trim().toUpperCase(),
      ret_period: periodCode,
      version: 'GST3.2.2',
      gt: 0,
      sec_sum: {
        sup_details: {
          osup_det: {
            txval: Number(totalB2BSales.toFixed(2)),
            iamt: Number(totalIGST.toFixed(2)),
            camt: Number(totalCGST.toFixed(2)),
            samt: Number(totalSGST.toFixed(2)),
            csamt: Number(totalOutwardCess.toFixed(2))
          },
          osup_zero: { txval: 0, iamt: 0, csamt: 0 },
          osup_nil_exmp: { txval: 0 },
          isup_rev: { txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 },
          osup_nongst: { txval: 0 }
        },
        itc_elg: {
          itc_avl: [
            {
              ty: 'OTH',
              iamt: Number(itcIgst.toFixed(2)),
              camt: Number(itcCgst.toFixed(2)),
              samt: Number(itcSgst.toFixed(2)),
              csamt: Number(itcCess.toFixed(2))
            }
          ],
          itc_rev: [],
          itc_net: {
            iamt: Number(itcIgst.toFixed(2)),
            camt: Number(itcCgst.toFixed(2)),
            samt: Number(itcSgst.toFixed(2)),
            csamt: Number(itcCess.toFixed(2))
          }
        },
        inward_sup: {
          isup_details: [
            {
              ty: 'GST',
              inter: 0,
              intra: Number(totalInwardTaxableValue.toFixed(2))
            }
          ]
        },
        tax_pay: {
          tax_details: [
            {
              trans_desc: 'Integrated Tax',
              tx: Number(outputIgst.toFixed(2)),
              iamt: Number(igstPaidViaIgstItc.toFixed(2)),
              camt: Number(igstPaidViaCgstItc.toFixed(2)),
              samt: Number(igstPaidViaSgstItc.toFixed(2)),
              csamt: 0,
              pad_cash: Number(cashPayableIgst.toFixed(2))
            },
            {
              trans_desc: 'Central Tax',
              tx: Number(outputCgst.toFixed(2)),
              iamt: Number(cgstPaidViaIgstItc.toFixed(2)),
              camt: Number(cgstPaidViaCgstItc.toFixed(2)),
              samt: 0,
              csamt: 0,
              pad_cash: Number(cashPayableCgst.toFixed(2))
            },
            {
              trans_desc: 'State/UT Tax',
              tx: Number(outputSgst.toFixed(2)),
              iamt: Number(sgstPaidViaIgstItc.toFixed(2)),
              camt: 0,
              samt: Number(sgstPaidViaSgstItc.toFixed(2)),
              csamt: 0,
              pad_cash: Number(cashPayableSgst.toFixed(2))
            }
          ]
        }
      }
    };

    const jsonString = JSON.stringify(gstr3bPayload, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GSTR3B_Return_Upload_${gstr3bPayload.gstin}_${periodCode}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // GSTR-3B Excel (.xlsx) Export
  const round2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;

  const handleExportGstr3bExcel = () => {
    const periodCode = getReturnPeriodCode();
    const periodTitle = getPeriodDisplayLabel();
    const wb = XLSX.utils.book_new();

    const t3Rows: (string | number)[][] = [
      ['Company', data.company.name, 'GSTIN', data.company.gstin || '', 'Period', periodTitle],
      [],
      ['Nature of Supplies', 'Total Taxable Value', 'Integrated Tax (IGST)', 'Central Tax (CGST)', 'State/UT Tax (SGST)', 'Cess'],
      ['3.1(a) Outward taxable supplies (other than zero rated, nil rated, exempted)', round2(totalB2BSales), round2(totalIGST), round2(totalCGST), round2(totalSGST), round2(totalOutwardCess)],
      ['3.1(b) Outward taxable supplies (zero rated)', 0, 0, 0, 0, 0],
      ['3.1(c) Other outward supplies (Nil rated, exempted)', 0, 0, 0, 0, 0],
      ['3.1(d) Inward supplies liable to reverse charge', 0, 0, 0, 0, 0],
      ['3.1(e) Non-GST outward supplies', 0, 0, 0, 0, 0],
      ['TOTAL OUTWARD TAX LIABILITY', round2(totalB2BSales), round2(totalIGST), round2(totalCGST), round2(totalSGST), round2(totalOutwardCess)]
    ];
    const ws3 = XLSX.utils.aoa_to_sheet(t3Rows);
    ws3['!cols'] = [{ wch: 52 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'GSTR3B_Table_3_1');

    const t4Rows: (string | number)[][] = [
      ['Details', 'Integrated Tax (IGST)', 'Central Tax (CGST)', 'State/UT Tax (SGST)', 'Cess'],
      ['4(A)(5) All Other ITC (From Purchases/Vouchers)', round2(itcIgst), round2(itcCgst), round2(itcSgst), round2(itcCess)],
      ['4(B) ITC Reversed', 0, 0, 0, 0],
      ['4(C) NET ITC AVAILABLE', round2(itcIgst), round2(itcCgst), round2(itcSgst), round2(itcCess)]
    ];
    const ws4 = XLSX.utils.aoa_to_sheet(t4Rows);
    ws4['!cols'] = [{ wch: 44 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws4, 'GSTR3B_Table_4_ITC');

    const t6Rows: (string | number)[][] = [
      ['Tax Head', 'Total Tax Payable', 'Paid via IGST ITC', 'Paid via CGST ITC', 'Paid via SGST ITC', 'Total ITC Set-Off', 'Net Cash Payable'],
      ['Integrated Tax (IGST)', round2(outputIgst), round2(igstPaidViaIgstItc), round2(igstPaidViaCgstItc), round2(igstPaidViaSgstItc), round2(igstPaidViaIgstItc + igstPaidViaCgstItc + igstPaidViaSgstItc), round2(cashPayableIgst)],
      ['Central Tax (CGST)', round2(outputCgst), round2(cgstPaidViaIgstItc), round2(cgstPaidViaCgstItc), 0, round2(cgstPaidViaIgstItc + cgstPaidViaCgstItc), round2(cashPayableCgst)],
      ['State/UT Tax (SGST)', round2(outputSgst), round2(sgstPaidViaIgstItc), 0, round2(sgstPaidViaSgstItc), round2(sgstPaidViaIgstItc + sgstPaidViaSgstItc), round2(cashPayableSgst)],
      ['TOTAL NET TAX PAYABLE', round2(totalOutputGST), round2(igstPaidViaIgstItc + cgstPaidViaIgstItc + sgstPaidViaIgstItc), round2(igstPaidViaCgstItc + cgstPaidViaCgstItc), round2(igstPaidViaSgstItc + sgstPaidViaSgstItc), round2(totalItcUtilized), round2(totalNetCashPayable)]
    ];
    const ws6 = XLSX.utils.aoa_to_sheet(t6Rows);
    ws6['!cols'] = [{ wch: 26 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws6, 'GSTR3B_Table_6_SetOff');

    const inwardRows: (string | number)[][] = [
      ['Voucher No', 'Date', 'Type', 'Party Name', 'Narration', 'Amount'],
      ...inwardVouchersList.map(v => [v.voucherNumber, v.date, v.type, v.partyName || '', v.narration || '', round2(v.amount)])
    ];
    const wsInw = XLSX.utils.aoa_to_sheet(inwardRows);
    wsInw['!cols'] = [{ wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 28 }, { wch: 36 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, wsInw, 'GSTR3B_Inward_Vouchers');

    XLSX.writeFile(wb, `GSTR3B_Filing_Summary_${(data.company.name || 'Company').replace(/\s+/g, '_')}_${periodCode}.xlsx`);
  };

  const taxTabs: ModuleHeaderTab[] = [
    { id: 'GSTR3B', label: isHindi ? 'GSTR-3B' : 'GSTR-3B', icon: Calculator, shortcutTitle: 'Alt + 1' },
    { id: 'GSTR1', label: isHindi ? 'GSTR-1' : 'GSTR-1', icon: FileText, shortcutTitle: 'Alt + 2' },
    {
      id: 'GSTR2B',
      label: isHindi ? 'GSTR-2A/2B' : 'GSTR-2A/2B',
      icon: Sparkles,
      badge: !allowTdsAndGstr2b ? 'ENT' : undefined,
      shortcutTitle: 'Alt + 3',
    },
    { id: 'GSTR9', label: isHindi ? 'GSTR-9' : 'GSTR-9', icon: BookOpenCheck, shortcutTitle: 'Alt + 4' },
    { id: 'GST_AUDIT', label: isHindi ? 'GST ऑडिट' : 'GST Audit', icon: ClipboardCheck, shortcutTitle: 'Alt + 5' },
    ...(taxProfile.tdsTcsEnabled
      ? [{
          id: 'TDS',
          label: isHindi ? 'TDS 26Q' : 'TDS 26Q',
          icon: FileCheck2,
          badge: !allowTdsAndGstr2b ? 'ENT' : undefined,
          shortcutTitle: 'Alt + 6',
        }]
      : []),
    ...(taxProfile.gstEnabled && taxProfile.ewayBillEnabled
      ? [{
          id: 'EWAY_BILL',
          label: isHindi ? 'ई-वे बिल' : 'e-Way Bill',
          icon: Truck,
          badge: !allowEWayBill ? 'PRO' : undefined,
          shortcutTitle: 'Alt + 7',
        }]
      : []),
    { id: 'INSPECTOR', label: isHindi ? 'GSTIN जांच' : 'GSTIN Inspector', icon: ShieldCheck, shortcutTitle: 'Alt + 8' },
  ];

  const activeOptionCount = (filingFrequency !== 'ALL' ? 1 : 0) + (showAiCopilot ? 1 : 0);

  return (
    <div className="w-full space-y-3 pb-8">
      {/* Single Slim Top Header Bar with View & Options Drawer */}
      <ModuleHeaderBar
        title={isHindi ? 'जीएसटी व टीडीएस अनुपालन' : 'GST & TDS Compliance'}
        badge={taxProfile.isComposition ? 'CMP-08' : getPeriodDisplayLabel()}
        tabs={taxTabs}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as typeof activeTab)}
        isHindi={isHindi}
        activeFilterCount={activeOptionCount}
        primaryActions={
          <button
            type="button"
            onClick={() => setShowPeriodModal(true)}
            title={isHindi ? 'रिटर्न अवधि बदलें (F2)' : 'Change Filing Period (F2)'}
            className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-lg shadow-sm transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>{isHindi ? 'अवधि (F2)' : 'Period (F2)'}</span>
          </button>
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                {isHindi ? 'रिटर्न दाखिल करने की अवधि' : 'Return Filing Period'}
              </span>
              <button
                type="button"
                onClick={() => setShowPeriodModal(true)}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg hv-elevated border border-[var(--border-subtle)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] font-semibold cursor-pointer"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <Filter className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="truncate font-mono">{getPeriodDisplayLabel()}</span>
                </span>
                <span className="text-[10px] font-bold text-amber-500 shrink-0 ml-2">F2</span>
              </button>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                <span className="font-bold text-[var(--text-primary)]">
                  {isHindi ? 'AI अनुपालन कोपायलट' : 'AI Compliance Copilot'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAiCopilot((v) => !v)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  showAiCopilot
                    ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                    : 'hv-elevated text-[var(--text-secondary)] border-[var(--border-subtle)]'
                }`}
              >
                {showAiCopilot ? (isHindi ? 'छिपाएं' : 'Hide') : (isHindi ? 'दिखाएं' : 'Show')}
              </button>
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                {isHindi ? 'पोर्टल व एक्सपोर्ट विकल्प' : 'Portal & Statutory Exports'}
              </span>
              <a
                href="https://www.gst.gov.in"
                target="_blank"
                rel="noreferrer"
                className="w-full flex items-center justify-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs px-3 py-2 rounded-lg transition cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{isHindi ? 'जीएसटी पोर्टल खोलें (gst.gov.in)' : 'Open GST Portal (gst.gov.in)'}</span>
              </a>

              {perms.canExportData && (
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleExportGstr3bJson}
                    className="flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[11px] px-2.5 py-2 rounded-lg transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>GSTR-3B JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportGstr3bExcel}
                    className="flex items-center justify-center gap-1.5 hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-[11px] px-2.5 py-2 rounded-lg transition cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                    <span>GSTR-3B Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportGstr1Json}
                    className="flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[11px] px-2.5 py-2 rounded-lg transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>GSTR-1 JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportGstr1Excel}
                    className="flex items-center justify-center gap-1.5 hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-[11px] px-2.5 py-2 rounded-lg transition cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-amber-500" />
                    <span>GSTR-1 Excel</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        }
      />

      {/* Collapsible AI Compliance Copilot (Hidden by Default) */}
      {showAiCopilot && (
        <AiComplianceCopilot
          data={data}
          isHindi={isHindi}
          mode="TAX"
          onNavigateTab={onNavigateTab}
        />
      )}

      {/* Non-GST / Composition Dealer Mode Banners */}
      {taxProfile.isNonGst && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl py-2.5 px-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="text-xs text-amber-900 dark:text-amber-100 min-w-0">
            <strong className="text-amber-800 dark:text-amber-300 mr-1.5">{isHindi ? 'गैर-जीएसटी मोड:' : 'Non-GST Mode:'}</strong>
            {isHindi
              ? `${data.company.name} के लिए GST अक्षम है (${taxProfile.country} • ${currency})।`
              : `GST collection disabled for ${data.company.name} (${taxProfile.country} • ${currency}).`}
          </div>
          <span className="text-[11px] font-mono font-bold bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 px-2 py-0.5 rounded shrink-0">
            Non-GST
          </span>
        </div>
      )}

      {taxProfile.isComposition && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setGstDrillSection('COMPOSITION')}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
          >
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase truncate">
              {isHindi ? 'बिल ऑफ सप्लाई (CMP-08)' : 'CMP-08 Bills'}
            </span>
            <span className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-mono tabular-nums shrink-0">
              {compositionSummary.invoiceCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setGstDrillSection('COMPOSITION')}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
          >
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase truncate">
              {isHindi ? 'टर्नओवर' : 'Taxable Turnover'}
            </span>
            <span className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums truncate">
              {formatCurrency(compositionSummary.taxableTurnover, currency)}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setGstDrillSection('COMPOSITION')}
            className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 hover:border-amber-400 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
          >
            <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 uppercase truncate">
              {isHindi ? `देय कर (${compositionSummary.compositionTaxRate}%)` : `Tax (${compositionSummary.compositionTaxRate}%)`}
            </span>
            <span className="text-sm sm:text-base font-bold text-amber-700 dark:text-amber-300 font-mono tabular-nums truncate">
              {formatCurrency(compositionSummary.compositionTaxPayable, currency)}
            </span>
          </button>
        </div>
      )}

      {/* Ultra-Slim 1-Row Statutory Tax Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => setGstDrillSection(taxProfile.isComposition ? 'COMPOSITION' : 'NET')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 rounded-xl py-2.5 px-3 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
          title={isHindi ? 'कर विवरण देखें' : 'Click to inspect tax liability breakdown'}
        >
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider block truncate">
            {isHindi ? 'कुल देय कर' : 'Pending Tax Liability'}
          </span>
          <div className="text-sm sm:text-base font-bold text-amber-700 dark:text-amber-300 font-mono tabular-nums mt-0.5 truncate">
            {formatCurrency(taxProfile.isComposition ? compositionSummary.compositionTaxPayable : summary.totalTaxPayable, currency)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setGstDrillSection('OUTPUT')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-rose-400 dark:hover:border-rose-500 rounded-xl py-2.5 px-3 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
          title={isHindi ? 'आउटवर्ड GST बिक्री बिल देखें' : 'Click to drill into outward GST sales invoices'}
        >
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider block truncate">
            {isHindi ? 'आउटवर्ड GST देयता' : 'Output GST (3.1)'}
          </span>
          <div className="text-sm sm:text-base font-bold text-rose-700 dark:text-rose-300 font-mono tabular-nums mt-0.5 truncate">
            {formatCurrency(totalOutputGST, currency)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setGstDrillSection('ITC')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 rounded-xl py-2.5 px-3 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
          title={isHindi ? 'ITC खरीद व वाउचर देखें' : 'Click to drill into ITC purchase & expense vouchers'}
        >
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wider block truncate">
            {isHindi ? 'उपलब्ध ITC (Table 4)' : 'Available ITC (Table 4)'}
          </span>
          <div className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums mt-0.5 truncate">
            {formatCurrency(totalAvailableITC, currency)}
          </div>
        </button>

        <div
          onClick={() => setGstDrillSection(taxProfile.isComposition ? 'COMPOSITION' : 'NET')}
          className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 hover:border-amber-400 rounded-xl py-2.5 px-3 flex items-center justify-between gap-2 min-w-0 overflow-hidden transition cursor-pointer shadow-xs"
          title={isHindi ? 'GST सेट-ऑफ विवरण देखें' : 'Click to view GST set-off settlement summary'}
        >
          <div className="min-w-0 flex-1">
            <span className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300 uppercase tracking-wider block truncate">
              {taxProfile.isComposition ? (isHindi ? 'कंपोज़िशन कर' : 'Composition Tax') : (isHindi ? 'नकद GST देय' : 'Net GST Cash')}
            </span>
            <div className="text-sm sm:text-base font-bold text-amber-700 dark:text-amber-200 font-mono tabular-nums mt-0.5 truncate">
              {formatCurrency(taxProfile.isComposition ? compositionSummary.compositionTaxPayable : totalNetCashPayable, currency)}
            </div>
          </div>
          {taxProfile.tdsTcsEnabled && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveTab('TDS');
              }}
              className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[10px] rounded-lg transition shrink-0 cursor-pointer"
              title={isHindi ? 'टीडीएस विवरण देखें' : 'Manage TDS Returns'}
            >
              TDS {formatCurrency(Math.max(0, summary.totalTaxPayable - totalNetCashPayable), currency)}
            </button>
          )}
        </div>
      </div>

      {/* Active Statutory Tab Content */}
      <div className="space-y-4">
      {/* TAB: GSTR-9 ANNUAL RETURN FILING */}
      {activeTab === 'GSTR9' && (
        <div className="animate-fadeIn">
          <Gstr9AnnualReturn
            data={data}
            isHindi={isHindi}
            onUpdateGstPortalData={canEditGstPortal ? onUpdateGstPortalData : undefined}
          />
        </div>
      )}

      {/* TAB: GST RETURN VS SOFTWARE AUDIT REPORT */}
      {activeTab === 'GST_AUDIT' && (
        <div className="animate-fadeIn">
          <GstReturnAuditReport
            data={data}
            isHindi={isHindi}
            onUpdateGstPortalData={canEditGstPortal ? onUpdateGstPortalData : undefined}
          />
        </div>
      )}

      {/* TAB 1: GSTR-3B MONTHLY FILING & NET TAX LIABILITY GENERATOR */}
      {activeTab === 'GSTR3B' && (
        <div className="space-y-4 animate-fadeIn">
          {/* TABLE 3.1: DETAILS OF OUTWARD SUPPLIES */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3">
              <div>
                <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-indigo-500" />
                  <span>3.1 Details of Outward Supplies and Inward Supplies liable to reverse charge</span>
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isHindi
                    ? `अवधि: ${getPeriodDisplayLabel()} के सक्रिय बिक्री इनवॉइस से संकलित`
                    : `Aggregated from active sales invoices for ${getPeriodDisplayLabel()}`}
                </p>
              </div>

              <span className="text-[10px] font-mono hv-pill-indigo px-2.5 py-1 rounded-lg border font-bold self-start sm:self-auto">
                Table 3.1 Compliant
              </span>
            </div>

            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-[11px] uppercase tracking-wider font-bold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3">Nature of Supplies</th>
                    <th className="p-3 text-right">Total Taxable Value</th>
                    <th className="p-3 text-right text-indigo-700 dark:text-indigo-300">Integrated Tax (IGST)</th>
                    <th className="p-3 text-right text-indigo-700 dark:text-indigo-300">Central Tax (CGST)</th>
                    <th className="p-3 text-right text-indigo-700 dark:text-indigo-300">State/UT Tax (SGST)</th>
                    <th className="p-3 text-right">Cess</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                  <tr
                    onClick={() => setGstDrillSection('OUTPUT')}
                    className="hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 cursor-pointer transition-colors"
                    title={isHindi ? 'बिक्री इनवॉइस देखें' : 'Click to drill into outward taxable invoices'}
                  >
                    <td className="p-3 font-sans font-medium text-slate-900 dark:text-white">
                      (a) Outward taxable supplies (other than zero rated, nil rated and exempted)
                    </td>
                    <td className="p-3 text-right font-bold text-slate-900 dark:text-white">{formatCurrency(totalB2BSales, currency)}</td>
                    <td className="p-3 text-right text-indigo-700 dark:text-indigo-300">{formatCurrency(totalIGST, currency)}</td>
                    <td className="p-3 text-right text-indigo-700 dark:text-indigo-300">{formatCurrency(totalCGST, currency)}</td>
                    <td className="p-3 text-right text-indigo-700 dark:text-indigo-300">{formatCurrency(totalSGST, currency)}</td>
                    <td className="p-3 text-right text-amber-700 dark:text-amber-300">{formatCurrency(totalOutwardCess, currency)}</td>
                  </tr>

                  <tr className="text-slate-500 dark:text-slate-400">
                    <td className="p-3 font-sans">(b) Outward taxable supplies (zero rated)</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                  </tr>

                  <tr className="text-slate-500 dark:text-slate-400">
                    <td className="p-3 font-sans">(c) Other outward supplies (Nil rated, exempted)</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">-</td>
                    <td className="p-3 text-right">-</td>
                    <td className="p-3 text-right">-</td>
                    <td className="p-3 text-right">-</td>
                  </tr>

                  <tr className="text-slate-500 dark:text-slate-400">
                    <td className="p-3 font-sans">(d) Inward supplies liable to reverse charge</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr
                    onClick={() => setGstDrillSection('OUTPUT')}
                    className="bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 cursor-pointer border-t-2 border-slate-200 dark:border-slate-700 font-bold text-amber-800 dark:text-amber-300 text-xs font-mono transition-colors"
                  >
                    <td className="p-3 uppercase font-sans">Total Outward Tax Liabilities (Table 3.1)</td>
                    <td className="p-3 text-right">{formatCurrency(totalB2BSales, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(totalIGST, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(totalCGST, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(totalSGST, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(totalOutwardCess, currency)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* TABLE 4: ELIGIBLE INPUT TAX CREDIT (ITC) */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3">
              <div>
                <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-500" />
                  <span>4. Eligible Input Tax Credit (ITC) from Purchases & Vouchers</span>
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">Aggregated from inward vouchers, purchase bills, and ITC accounts in Chart of Accounts</p>
              </div>

              <span className="text-[10px] font-mono hv-pill-emerald px-2.5 py-1 rounded-lg border font-bold self-start sm:self-auto">
                Table 4 Compliant
              </span>
            </div>

            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-[11px] uppercase tracking-wider font-bold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3">Details</th>
                    <th className="p-3 text-right text-emerald-700 dark:text-emerald-300">Integrated Tax (IGST)</th>
                    <th className="p-3 text-right text-emerald-700 dark:text-emerald-300">Central Tax (CGST)</th>
                    <th className="p-3 text-right text-emerald-700 dark:text-emerald-300">State/UT Tax (SGST)</th>
                    <th className="p-3 text-right">Cess</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                  <tr
                    onClick={() => setGstDrillSection('ITC')}
                    className="font-bold text-slate-900 dark:text-white hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 cursor-pointer transition-colors"
                    title={isHindi ? 'ITC वाउचर विवरण देखें' : 'Click to drill into ITC purchase & expense vouchers'}
                  >
                    <td className="p-3 font-sans">(A) ITC Available (whether in full or part)</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(itcIgst, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(itcCgst, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(itcSgst, currency)}</td>
                    <td className="p-3 text-right text-amber-700 dark:text-amber-300">{formatCurrency(itcCess, currency)}</td>
                  </tr>

                  <tr className="text-slate-500 dark:text-slate-400 text-[11px]">
                    <td className="p-3 pl-6 font-sans">└ (1) Import of Goods</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">-</td>
                    <td className="p-3 text-right">-</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                  </tr>

                  <tr className="text-slate-500 dark:text-slate-400 text-[11px]">
                    <td className="p-3 pl-6 font-sans">└ (2) Import of Services</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">-</td>
                    <td className="p-3 text-right">-</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                  </tr>

                  <tr
                    onClick={() => setGstDrillSection('ITC')}
                    className="text-slate-700 dark:text-slate-200 font-semibold hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 cursor-pointer transition-colors"
                    title={isHindi ? 'ITC वाउचर विवरण देखें' : 'Click to drill into ITC purchase & expense vouchers'}
                  >
                    <td className="p-3 pl-6 font-sans">└ (5) All Other ITC (From Purchase Vouchers & Expenses)</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(itcIgst, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(itcCgst, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(itcSgst, currency)}</td>
                    <td className="p-3 text-right text-amber-700 dark:text-amber-300">{formatCurrency(itcCess, currency)}</td>
                  </tr>

                  <tr className="text-slate-500 dark:text-slate-400">
                    <td className="p-3 font-sans">(B) ITC Reversed</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(0, currency)}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr
                    onClick={() => setGstDrillSection('ITC')}
                    className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60 cursor-pointer border-t-2 border-emerald-200 dark:border-emerald-800 font-bold font-mono transition-colors"
                  >
                    <td className="p-3 uppercase font-sans">(C) NET ITC AVAILABLE (A - B)</td>
                    <td className="p-3 text-right">{formatCurrency(itcIgst, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(itcCgst, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(itcSgst, currency)}</td>
                    <td className="p-3 text-right">{formatCurrency(itcCess, currency)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* TABLE 6: PAYMENT OF TAX & SET-OFF SETTLEMENT MATRIX */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3">
              <div>
                <h3 className="text-sm font-extrabold text-amber-500 flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-amber-500" />
                  <span>6. Payment of Tax & Statutory GST Set-Off Settlement Engine</span>
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">Automatic set-off rules applied: IGST set off first against IGST/CGST/SGST ITC; CGST/SGST against CGST/SGST/IGST ITC</p>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  ITC Set-Off: <strong className="text-emerald-500">{formatCurrency(totalItcUtilized, currency)}</strong>
                </span>
                {perms.canExportData && (
                  <button
                    onClick={handleExportGstr3bExcel}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-3 py-1.5 rounded-lg shadow transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Export Excel</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-[11px] uppercase tracking-wider font-bold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3">Description</th>
                    <th className="p-3 text-right text-rose-700 dark:text-rose-300">Total Tax Payable</th>
                    <th className="p-3 text-right text-emerald-700 dark:text-emerald-300">Paid via IGST ITC</th>
                    <th className="p-3 text-right text-emerald-700 dark:text-emerald-300">Paid via CGST ITC</th>
                    <th className="p-3 text-right text-emerald-700 dark:text-emerald-300">Paid via SGST ITC</th>
                    <th className="p-3 text-right text-amber-800 dark:text-amber-300 font-extrabold">Net Cash Payable (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                  <tr
                    onClick={() => setGstDrillSection('NET')}
                    className="hover:bg-amber-50/60 dark:hover:bg-amber-950/20 cursor-pointer transition-colors"
                    title={isHindi ? 'सेट-ऑफ विवरण देखें' : 'Click to inspect GST set-off breakdown'}
                  >
                    <td className="p-3 font-sans font-bold text-slate-900 dark:text-white">Integrated Tax (IGST)</td>
                    <td className="p-3 text-right font-bold text-rose-700 dark:text-rose-300">{formatCurrency(outputIgst, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(igstPaidViaIgstItc, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(igstPaidViaCgstItc, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(igstPaidViaSgstItc, currency)}</td>
                    <td className="p-3 text-right font-black text-amber-800 dark:text-amber-300 text-sm bg-slate-50/80 dark:bg-slate-800/50">
                      {formatCurrency(cashPayableIgst, currency)}
                    </td>
                  </tr>

                  <tr
                    onClick={() => setGstDrillSection('NET')}
                    className="hover:bg-amber-50/60 dark:hover:bg-amber-950/20 cursor-pointer transition-colors"
                    title={isHindi ? 'सेट-ऑफ विवरण देखें' : 'Click to inspect GST set-off breakdown'}
                  >
                    <td className="p-3 font-sans font-bold text-slate-900 dark:text-white">Central Tax (CGST)</td>
                    <td className="p-3 text-right font-bold text-rose-700 dark:text-rose-300">{formatCurrency(outputCgst, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(cgstPaidViaIgstItc, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(cgstPaidViaCgstItc, currency)}</td>
                    <td className="p-3 text-right text-slate-500 dark:text-slate-400">-</td>
                    <td className="p-3 text-right font-black text-amber-800 dark:text-amber-300 text-sm bg-slate-50/80 dark:bg-slate-800/50">
                      {formatCurrency(cashPayableCgst, currency)}
                    </td>
                  </tr>

                  <tr
                    onClick={() => setGstDrillSection('NET')}
                    className="hover:bg-amber-50/60 dark:hover:bg-amber-950/20 cursor-pointer transition-colors"
                    title={isHindi ? 'सेट-ऑफ विवरण देखें' : 'Click to inspect GST set-off breakdown'}
                  >
                    <td className="p-3 font-sans font-bold text-slate-900 dark:text-white">State/UT Tax (SGST)</td>
                    <td className="p-3 text-right font-bold text-rose-700 dark:text-rose-300">{formatCurrency(outputSgst, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(sgstPaidViaIgstItc, currency)}</td>
                    <td className="p-3 text-right text-slate-500 dark:text-slate-400">-</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(sgstPaidViaSgstItc, currency)}</td>
                    <td className="p-3 text-right font-black text-amber-800 dark:text-amber-300 text-sm bg-slate-50/80 dark:bg-slate-800/50">
                      {formatCurrency(cashPayableSgst, currency)}
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr
                    onClick={() => setGstDrillSection('NET')}
                    className="bg-slate-50 dark:bg-slate-800/60 hover:bg-amber-50/70 dark:hover:bg-amber-950/30 cursor-pointer border-t-2 border-amber-300 dark:border-amber-700/60 font-black text-xs font-mono transition-colors"
                  >
                    <td className="p-3 font-sans uppercase text-amber-800 dark:text-amber-300">TOTAL NET GST LIABILITY SETTLEMENT</td>
                    <td className="p-3 text-right text-rose-700 dark:text-rose-300">{formatCurrency(totalOutputGST, currency)}</td>
                    <td className="p-3 text-right text-emerald-700 dark:text-emerald-300" colSpan={3}>
                      Total ITC Set-Off: {formatCurrency(totalItcUtilized, currency)}
                    </td>
                    <td className="p-3 text-right bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 text-sm sm:text-base">
                      {formatCurrency(totalNetCashPayable, currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Carry Forward ITC Callout */}
            <div className="flex flex-col sm:flex-row items-center justify-between px-4 py-2.5 bg-emerald-50/70 dark:bg-emerald-950/25 text-xs gap-2">
              <span className="text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Remaining ITC carried forward to next filing period:</span>
              </span>
              <div className="flex flex-wrap items-center gap-4 font-mono font-bold text-emerald-700 dark:text-emerald-300">
                <span>IGST: {formatCurrency(remItcIgst, currency)}</span>
                <span>CGST: {formatCurrency(remItcCgst, currency)}</span>
                <span>SGST: {formatCurrency(remItcSgst, currency)}</span>
              </div>
            </div>
          </div>

          {/* INWARD SUPPLIES VOUCHERS BREAKDOWN CARD */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Inward Purchases & Expense Vouchers Contributing to ITC ({inwardVoucherCount})</span>
              </h3>
              <span className="text-xs text-slate-600 dark:text-slate-300">Total Inward Taxable Base: <strong className="font-mono text-slate-900 dark:text-white">{formatCurrency(totalInwardTaxableValue, currency)}</strong></span>
            </div>

            <div className="divide-y divide-slate-200/80 dark:divide-slate-800 text-xs max-h-[380px] overflow-y-auto">
              {inwardVouchersList.map((vch) => (
                <button
                  type="button"
                  key={vch.voucherNumber}
                  onClick={() => setDrillVoucherNo(vch.voucherNumber)}
                  className="w-full text-left flex flex-col sm:flex-row sm:items-center justify-between px-4 py-2.5 hover:bg-indigo-50/60 dark:hover:bg-slate-800/60 transition gap-2 cursor-pointer"
                  title={isHindi ? 'वाउचर प्रविष्टि देखें' : 'Click to inspect voucher Dr/Cr entries'}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800/60 shrink-0">
                      {vch.voucherNumber}
                    </span>
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900 dark:text-white block truncate">{vch.partyName}</span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 block truncate">{vch.narration} • {vch.date}</span>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300 self-end sm:self-center shrink-0">
                    {formatCurrency(vch.amount, currency)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GSTR-1 OUTWARD SUPPLIES & HSN SUMMARY */}
      {activeTab === 'GSTR1' && (
        <Gstr1Report 
          data={data} 
          isHindi={isHindi} 
          onSelectInvoice={onPrintInvoice || onSelectInvoice}
          filingFrequency={filingFrequency}
          onChangeFilingFrequency={setFilingFrequency}
          selectedFy={effectiveFy}
          onChangeSelectedFy={setSelectedFy}
          selectedMonth={selectedMonth}
          onChangeSelectedMonth={setSelectedMonth}
          selectedQuarter={selectedQuarter}
          onChangeSelectedQuarter={setSelectedQuarter}
          onOpenPeriodModal={() => setShowPeriodModal(true)}
        />
      )}

      {/* TAB 3: GSTR-2A & 2B RECONCILIATION */}
      {activeTab === 'GSTR2B' && (
        allowTdsAndGstr2b ? (
          <Gstr2bReconciliation
            data={data}
            isHindi={isHindi}
            onUpdateGstPortalData={canEditGstPortal ? onUpdateGstPortalData : undefined}
          />
        ) : (
          <div className="hv-surface border border-indigo-500/40 rounded-2xl p-8 text-center space-y-3 shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center mx-auto border border-indigo-500/30">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-base font-black text-[var(--text-primary)]">
              {isHindi ? 'GSTR-2A / 2B मिलान — CA & Enterprise Suite आवश्यक' : 'GSTR-2A & 2B Matching Requires CA & Enterprise Suite'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] max-w-lg mx-auto">
              {isHindi
                ? 'ऑटोमैटिक GSTR-2A/2B ITC मिलान और TDS 26Q अनुपालन केवल CA & Enterprise Suite लाइसेंस में उपलब्ध हैं।'
                : 'Automated GSTR-2A/2B ITC matching and TDS 26Q compliance are exclusive to the CA & Enterprise Suite plan.'}
            </p>
            {onUpgradePlan && (
              <button
                type="button"
                onClick={onUpgradePlan}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-black text-xs transition cursor-pointer shadow"
              >
                {isHindi ? 'CA & Enterprise Suite में अपग्रेड करें' : 'Upgrade to CA & Enterprise Suite'}
              </button>
            )}
          </div>
        )
      )}

      {/* TAB 4: AUTOMATED TDS COMPLIANCE */}
      {activeTab === 'TDS' && (
        allowTdsAndGstr2b ? (
          <TdsAutomation
            data={effectiveData}
            isHindi={isHindi}
            onPostTdsVoucher={canEditGstPortal ? handlePostTdsVoucher : undefined}
          />
        ) : (
          <div className="hv-surface border border-indigo-500/40 rounded-2xl p-8 text-center space-y-3 shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center mx-auto border border-indigo-500/30">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-base font-black text-[var(--text-primary)]">
              {isHindi ? 'TDS 26Q एवं ऑटोमेशन — CA & Enterprise Suite आवश्यक' : 'TDS Return (26Q) & Automation Requires CA & Enterprise Suite'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] max-w-lg mx-auto">
              {isHindi
                ? 'TDS कटौती, 26Q रिटर्न और GSTR-2B मिलान केवल CA & Enterprise Suite लाइसेंस में उपलब्ध हैं।'
                : 'TDS deduction tracking, 26Q compliance, and GSTR-2B matching are included in the CA & Enterprise Suite plan.'}
            </p>
            {onUpgradePlan && (
              <button
                type="button"
                onClick={onUpgradePlan}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-black text-xs transition cursor-pointer shadow"
              >
                {isHindi ? 'CA & Enterprise Suite में अपग्रेड करें' : 'Upgrade to CA & Enterprise Suite'}
              </button>
            )}
          </div>
        )
      )}

      {/* TAB 5: E-WAY BILL BULK PORTAL JSON GENERATOR */}
      {activeTab === 'EWAY_BILL' && (
        allowEWayBill ? (
          <EWayBillTab
            data={data}
            isHindi={isHindi}
            onOpenModal={perms.canCreateEditTransactions && onOpenEWayBillModal ? (ids) => onOpenEWayBillModal(ids) : undefined}
          />
        ) : (
          <div className="hv-surface border border-amber-500/40 rounded-2xl p-8 text-center space-y-3 shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto border border-amber-500/30">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-base font-black text-[var(--text-primary)]">
              {isHindi ? 'e-Way Bill JSON जनरेटर — Business Pro Edition आवश्यक' : 'E-Way Bill JSON Generator Requires Business Pro Edition'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] max-w-lg mx-auto">
              {isHindi
                ? 'ई-वे बिल JSON एवं चालान जनरेशन Business Pro Edition और CA & Enterprise Suite में उपलब्ध हैं।'
                : 'E-Way Bill portal JSON generation and bulk challan tools are unlocked in Business Pro Edition and CA & Enterprise Suite.'}
            </p>
            {onUpgradePlan && (
              <button
                type="button"
                onClick={onUpgradePlan}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition cursor-pointer shadow"
              >
                {isHindi ? 'Business Pro में अपग्रेड करें' : 'Upgrade to Business Pro'}
              </button>
            )}
          </div>
        )
      )}

      {/* TAB 6: GSTIN & STATE SUPPLY INSPECTOR */}
      {activeTab === 'INSPECTOR' && (
        <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-lg space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-500" />
              <span>{isHindi ? 'जीएसटी नंबर सत्यापन एवं राज्य आपूर्ति नियम जांच' : 'GSTIN Validation & State Supply Inspector'}</span>
            </h3>
            <span className="text-xs text-indigo-500 font-semibold flex items-center gap-1">
              <Globe className="w-3.5 h-3.5" /> Company Home State Code: <strong className="font-mono text-[var(--text-primary)]">{data.company.stateCode || '07'} ({data.company.state || 'Delhi'})</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="md:col-span-1 space-y-1.5">
              <label className="block text-[var(--text-secondary)] font-bold">Inspect Party GSTIN:</label>
              <div className="relative">
                <input
                  type="text"
                  maxLength={15}
                  value={testGstin}
                  onChange={(e) => setTestGstin(e.target.value.toUpperCase())}
                  className="w-full hv-input border rounded-xl px-3.5 py-2.5 text-xs text-amber-500 font-mono font-bold tracking-wider focus:border-amber-500 outline-none uppercase"
                  placeholder="e.g. 27AAAAA0000A1Z5"
                />
              </div>
            </div>

            <div className="md:col-span-2 hv-elevated p-3 rounded-xl border border-[var(--border-subtle)] flex flex-col justify-center space-y-1">
              <div className="flex items-center justify-between font-bold">
                <span className={`text-xs flex items-center gap-1.5 ${inspectedGstinInfo.isValid ? 'text-emerald-500' : 'text-rose-500'}`}>
                  {inspectedGstinInfo.isValid ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                  <span>{inspectedGstinInfo.message}</span>
                </span>

                {inspectedGstinInfo.isValid && (
                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${
                    inspectedGstinInfo.isInterstate ? 'hv-pill-amber' : 'hv-pill-indigo'
                  }`}>
                    {inspectedGstinInfo.supplyType}
                  </span>
                )}
              </div>

              {inspectedGstinInfo.isValid && (
                <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--text-muted)] pt-1 font-mono">
                  <span>State Code: <strong className="text-[var(--text-primary)]">{inspectedGstinInfo.stateCode}</strong></span>
                  <span>State: <strong className="text-[var(--text-primary)]">{inspectedGstinInfo.stateName}</strong></span>
                  <span>PAN Extracted: <strong className="text-indigo-500">{inspectedGstinInfo.pan}</strong></span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Return Filing Period Selector Modal */}
      {showPeriodModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-5 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
              <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Calendar className="w-5 h-5 text-amber-500" />
                <span>{isHindi ? 'जीएसटी रिटर्न अवधि चुनें (Select GST Return Period)' : 'Select GST Return Period'}</span>
              </h3>
              <button
                onClick={() => setShowPeriodModal(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-lg font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Active Financial Year Banner (Locked to Header FY when selected) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[var(--text-secondary)]">
                {isHindi ? 'सक्रिय वित्तीय वर्ष (Active Financial Year):' : 'Active Financial Year (FY):'}
              </label>
              {isHeaderLockedFy ? (
                <div className="hv-elevated border border-emerald-500/40 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold font-mono text-emerald-500">
                      {isHeaderSingleFy ? `FY ${cleanActiveFy}` : cleanActiveFy} ({isHindi ? 'सक्रिय व लॉक' : 'Synced & Locked to Header'})
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {isHindi
                        ? 'आपने ऊपर मुख्य मेनू में यह अवधि चुनी है, इसलिए यहाँ केवल मासिक, तिमाही या पूरी सक्रिय अवधि चुनें।'
                        : 'Locked to your selected Header Financial Year/Period — filter below by Monthly, Quarterly, or All Period within this selection.'}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono hv-pill-emerald border px-2 py-0.5 rounded-lg shrink-0 font-bold">
                    LOCKED
                  </span>
                </div>
              ) : (
                <select
                  value={selectedFy}
                  onChange={(e) => setSelectedFy(e.target.value)}
                  className="w-full hv-input border text-amber-500 font-mono font-bold text-xs rounded-xl px-3.5 py-2.5 outline-none cursor-pointer"
                >
                  <option value="ALL">{isHindi ? 'सभी वर्ष (All Period)' : 'All Period (Selected Range)'}</option>
                  {availableFys.map(fy => (
                    <option key={fy} value={fy}>FY {fy}</option>
                  ))}
                </select>
              )}
            </div>

            {/* Frequency Selector Tabs */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[var(--text-secondary)]">
                {isHindi ? 'फाइलिंग आवृत्ति (Filing Frequency):' : 'Filing Frequency:'}
              </label>
              <div className="grid grid-cols-3 gap-2 hv-elevated p-1.5 rounded-xl border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setFilingFrequency('MONTHLY')}
                  className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                    filingFrequency === 'MONTHLY'
                      ? 'bg-amber-500 text-slate-950 font-black'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'मासिक (Monthly)' : 'Monthly'}
                </button>

                <button
                  type="button"
                  onClick={() => setFilingFrequency('QUARTERLY')}
                  className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                    filingFrequency === 'QUARTERLY'
                      ? 'bg-amber-500 text-slate-950 font-black'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'तिमाही (Quarterly)' : 'Quarterly'}
                </button>

                <button
                  type="button"
                  onClick={() => setFilingFrequency('ALL')}
                  className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
                    filingFrequency === 'ALL'
                      ? 'bg-indigo-600 text-white hv-keep-white font-bold'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isHindi ? 'पूरी अवधि (All Period)' : 'All Period'}
                </button>
              </div>
            </div>

            {/* Monthly Grid Selector */}
            {filingFrequency === 'MONTHLY' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[var(--text-secondary)]">
                  {isHindi ? 'माह चुनें (Select Month):' : 'Select Return Month:'}
                </label>
                <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                  {MONTH_LIST.map((m) => {
                    const count = getRecordCountForMonth(m.idx);
                    const isSelected = selectedMonth === m.idx && filingFrequency === 'MONTHLY';
                    const startYear = effectiveFy !== 'ALL' ? (parseInt(effectiveFy.split('-')[0], 10) || new Date().getFullYear()) : new Date().getFullYear();
                    const calYear = m.idx >= 3 ? startYear : startYear + 1;

                    return (
                      <button
                        key={m.idx}
                        type="button"
                        onClick={() => setSelectedMonth(m.idx)}
                        className={`p-2.5 text-left rounded-xl border text-xs transition flex flex-col justify-between cursor-pointer ${
                          isSelected
                            ? 'hv-pill-amber font-bold'
                            : 'hv-elevated border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
                        }`}
                      >
                        <span className="font-bold block">{isHindi ? m.hi : m.en}</span>
                        <span className="text-[10px] text-[var(--text-muted)] font-mono flex items-center justify-between mt-1">
                          <span>{calYear}</span>
                          <span className={count > 0 ? 'text-emerald-500 font-bold' : 'text-[var(--text-muted)]'}>
                            {count} rec
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quarterly Grid Selector */}
            {filingFrequency === 'QUARTERLY' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[var(--text-secondary)]">
                  {isHindi ? 'तिमाही चुनें (Select Quarter):' : 'Select Quarter:'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'Q1', labelEn: 'Q1 (Apr - Jun)', labelHi: 'Q1 (अप्रैल - जून)' },
                    { key: 'Q2', labelEn: 'Q2 (Jul - Sep)', labelHi: 'Q2 (जुलाई - सितंबर)' },
                    { key: 'Q3', labelEn: 'Q3 (Oct - Dec)', labelHi: 'Q3 (अक्टूबर - दिसंबर)' },
                    { key: 'Q4', labelEn: 'Q4 (Jan - Mar)', labelHi: 'Q4 (जनवरी - मार्च)' },
                  ].map((q) => {
                    const count = getRecordCountForQuarter(q.key as any);
                    const isSelected = selectedQuarter === q.key && filingFrequency === 'QUARTERLY';

                    return (
                      <button
                        key={q.key}
                        type="button"
                        onClick={() => setSelectedQuarter(q.key as any)}
                        className={`p-3 text-left rounded-xl border text-xs transition flex flex-col justify-between cursor-pointer ${
                          isSelected
                            ? 'hv-pill-amber font-bold'
                            : 'hv-elevated border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
                        }`}
                      >
                        <span className="font-bold">{isHindi ? q.labelHi : q.labelEn}</span>
                        <span className={`text-[10px] font-mono mt-2 ${count > 0 ? 'text-emerald-500 font-bold' : 'text-[var(--text-muted)]'}`}>
                          {count} Records found
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-primary)]">
              <button
                type="button"
                onClick={() => setShowPeriodModal(false)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs rounded-xl transition cursor-pointer"
              >
                {isHindi ? 'अवधि लागू करें (Apply Period)' : 'Apply Period Filter'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GST Summary Section Drilldown Modal */}
      {gstDrillSection && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setGstDrillSection(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[85vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  {gstDrillSection === 'OUTPUT' && (isHindi ? 'आउटवर्ड GST बिक्री इनवॉइस (Table 3.1)' : 'Outward GST Sales Invoices (Table 3.1)')}
                  {gstDrillSection === 'ITC' && (isHindi ? 'ITC खरीद एवं व्यय वाउचर (Table 4)' : 'Eligible ITC Purchase & Expense Vouchers (Table 4)')}
                  {gstDrillSection === 'NET' && (isHindi ? 'शुद्ध GST नकद देयता एवं सेट-ऑफ सारांश (Table 6)' : 'Net GST Cash Liability & Set-Off Breakdown (Table 6)')}
                  {gstDrillSection === 'COMPOSITION' && (isHindi ? 'कंपोज़िशन टर्नओवर बिल (CMP-08)' : 'Composition Turnover Bills (CMP-08)')}
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">{getPeriodDisplayLabel()}</p>
              </div>
              <button
                type="button"
                onClick={() => setGstDrillSection(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close drilldown"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-auto flex-1 p-4 space-y-3">
              {(gstDrillSection === 'OUTPUT' || gstDrillSection === 'COMPOSITION') && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] uppercase text-slate-600 dark:text-slate-400 block">Invoices</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{activeInvoices.length}</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] uppercase text-slate-600 dark:text-slate-400 block">Taxable Value</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{formatCurrency(totalB2BSales, currency)}</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60">
                      <span className="text-[10px] uppercase text-rose-700 dark:text-rose-300 block">Total Output GST</span>
                      <span className="font-mono font-bold text-rose-700 dark:text-rose-200">{formatCurrency(totalOutputGST, currency)}</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60">
                      <span className="text-[10px] uppercase text-indigo-700 dark:text-indigo-300 block">IGST / CGST / SGST</span>
                      <span className="font-mono text-[11px] font-bold text-indigo-800 dark:text-indigo-200 truncate block">
                        {formatCurrency(totalIGST, currency)} / {formatCurrency(totalCGST, currency)} / {formatCurrency(totalSGST, currency)}
                      </span>
                    </div>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="p-2.5">Invoice No</th>
                          <th className="p-2.5">Date</th>
                          <th className="p-2.5">Customer</th>
                          <th className="p-2.5 text-right">Taxable</th>
                          <th className="p-2.5 text-right">GST</th>
                          <th className="p-2.5 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                        {activeInvoices.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-6 text-center text-slate-500 dark:text-slate-400 font-sans">
                              {isHindi ? 'इस अवधि में कोई बिक्री इनवॉइस नहीं है।' : 'No active sales invoices in this period.'}
                            </td>
                          </tr>
                        ) : activeInvoices.map((inv) => (
                          <tr
                            key={inv.id}
                            onClick={() => {
                              setGstDrillSection(null);
                              if (onPrintInvoice) onPrintInvoice(inv);
                              else if (onSelectInvoice) onSelectInvoice(inv);
                              else if (onEditInvoice) onEditInvoice(inv);
                            }}
                            className="hover:bg-indigo-50/70 dark:hover:bg-slate-800/70 cursor-pointer transition-colors"
                          >
                            <td className="p-2.5 font-bold text-indigo-700 dark:text-indigo-300 underline">{inv.invoiceNumber}</td>
                            <td className="p-2.5 text-slate-600 dark:text-slate-300">{inv.date}</td>
                            <td className="p-2.5 font-sans font-semibold text-slate-900 dark:text-white">{inv.partyName}</td>
                            <td className="p-2.5 text-right text-slate-700 dark:text-slate-200">{formatCurrency(inv.subtotal - inv.totalDiscount, currency)}</td>
                            <td className="p-2.5 text-right text-rose-700 dark:text-rose-300">{formatCurrency((inv.cgstAmount || 0) + (inv.sgstAmount || 0) + (inv.igstAmount || 0), currency)}</td>
                            <td className="p-2.5 text-right font-bold text-slate-900 dark:text-white">{formatCurrency(inv.grandTotal, currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {gstDrillSection === 'ITC' && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] uppercase text-slate-600 dark:text-slate-400 block">ITC Vouchers</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{inwardVoucherCount}</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                      <span className="text-[10px] uppercase text-emerald-700 dark:text-emerald-300 block">IGST ITC</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-200">{formatCurrency(itcIgst, currency)}</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                      <span className="text-[10px] uppercase text-emerald-700 dark:text-emerald-300 block">CGST ITC</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-200">{formatCurrency(itcCgst, currency)}</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                      <span className="text-[10px] uppercase text-emerald-700 dark:text-emerald-300 block">SGST ITC</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-200">{formatCurrency(itcSgst, currency)}</span>
                    </div>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="p-2.5">Voucher No</th>
                          <th className="p-2.5">Date</th>
                          <th className="p-2.5">Party / Ledger</th>
                          <th className="p-2.5">Type</th>
                          <th className="p-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                        {inwardVouchersList.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="p-6 text-center text-slate-500 dark:text-slate-400 font-sans">
                              {isHindi ? 'इस अवधि में कोई खरीद/ITC वाउचर नहीं है।' : 'No inward purchase or expense vouchers found in this period.'}
                            </td>
                          </tr>
                        ) : inwardVouchersList.map((vch) => (
                          <tr
                            key={vch.voucherNumber}
                            onClick={() => {
                              setGstDrillSection(null);
                              setDrillVoucherNo(vch.voucherNumber);
                            }}
                            className="hover:bg-emerald-50/60 dark:hover:bg-slate-800/70 cursor-pointer transition-colors"
                          >
                            <td className="p-2.5 font-bold text-indigo-700 dark:text-indigo-300 underline">{vch.voucherNumber}</td>
                            <td className="p-2.5 text-slate-600 dark:text-slate-300">{vch.date}</td>
                            <td className="p-2.5 font-sans font-semibold text-slate-900 dark:text-white">{vch.partyName}</td>
                            <td className="p-2.5 font-sans text-slate-600 dark:text-slate-300">{vch.type}</td>
                            <td className="p-2.5 text-right font-bold text-emerald-700 dark:text-emerald-300">{formatCurrency(vch.amount, currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {gstDrillSection === 'NET' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60">
                      <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 uppercase block">Total Output GST</span>
                      <span className="text-base font-bold font-mono text-rose-800 dark:text-rose-200">{formatCurrency(totalOutputGST, currency)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase block">ITC Set-Off Utilized</span>
                      <span className="text-base font-bold font-mono text-emerald-800 dark:text-emerald-200">{formatCurrency(totalItcUtilized, currency)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60">
                      <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 uppercase block">Net Cash Payable</span>
                      <span className="text-base font-bold font-mono text-amber-800 dark:text-amber-200">{formatCurrency(totalNetCashPayable, currency)}</span>
                    </div>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                    <table className="w-full text-xs text-left font-mono">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700 font-sans">
                        <tr>
                          <th className="p-2.5">Tax Head</th>
                          <th className="p-2.5 text-right">Output</th>
                          <th className="p-2.5 text-right">ITC Used</th>
                          <th className="p-2.5 text-right">Net Cash</th>
                          <th className="p-2.5 text-right">Carry-Forward ITC</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                        <tr>
                          <td className="p-2.5 font-sans font-bold text-slate-900 dark:text-white">IGST</td>
                          <td className="p-2.5 text-right text-rose-700 dark:text-rose-300">{formatCurrency(outputIgst, currency)}</td>
                          <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(igstPaidViaIgstItc + igstPaidViaCgstItc + igstPaidViaSgstItc, currency)}</td>
                          <td className="p-2.5 text-right font-bold text-amber-800 dark:text-amber-300">{formatCurrency(cashPayableIgst, currency)}</td>
                          <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(remItcIgst, currency)}</td>
                        </tr>
                        <tr>
                          <td className="p-2.5 font-sans font-bold text-slate-900 dark:text-white">CGST</td>
                          <td className="p-2.5 text-right text-rose-700 dark:text-rose-300">{formatCurrency(outputCgst, currency)}</td>
                          <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(cgstPaidViaIgstItc + cgstPaidViaCgstItc, currency)}</td>
                          <td className="p-2.5 text-right font-bold text-amber-800 dark:text-amber-300">{formatCurrency(cashPayableCgst, currency)}</td>
                          <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(remItcCgst, currency)}</td>
                        </tr>
                        <tr>
                          <td className="p-2.5 font-sans font-bold text-slate-900 dark:text-white">SGST</td>
                          <td className="p-2.5 text-right text-rose-700 dark:text-rose-300">{formatCurrency(outputSgst, currency)}</td>
                          <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(sgstPaidViaIgstItc + sgstPaidViaSgstItc, currency)}</td>
                          <td className="p-2.5 text-right font-bold text-amber-800 dark:text-amber-300">{formatCurrency(cashPayableSgst, currency)}</td>
                          <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(remItcSgst, currency)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex flex-wrap items-center justify-end gap-2">
              {gstDrillSection === 'OUTPUT' && onNavigateTab && (
                <button
                  type="button"
                  onClick={() => {
                    setGstDrillSection(null);
                    onNavigateTab('invoices');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                >
                  Open Sales Invoices →
                </button>
              )}
              {gstDrillSection === 'ITC' && onNavigateTab && (
                <button
                  type="button"
                  onClick={() => {
                    setGstDrillSection(null);
                    onNavigateTab('purchases');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  Open Purchases →
                </button>
              )}
              <button
                type="button"
                onClick={() => setGstDrillSection(null)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inward Voucher Detail Drilldown Modal */}
      {drillVoucherNo && (() => {
        const matchedVch = activeVouchers.find((v) => v.voucherNumber === drillVoucherNo);
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setDrillVoucherNo(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[85vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-mono truncate">
                    {drillVoucherNo} {matchedVch ? `• ${matchedVch.type}` : ''}
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {matchedVch ? `${matchedVch.date} • ${matchedVch.partyName || 'Multiple Ledgers'}` : 'Voucher Details'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrillVoucherNo(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Close voucher drilldown"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 overflow-auto flex-1 space-y-3 text-xs">
                {matchedVch ? (
                  <>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                          <tr>
                            <th className="p-2.5">Ledger Account</th>
                            <th className="p-2.5 text-right">Debit (Dr)</th>
                            <th className="p-2.5 text-right">Credit (Cr)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                          {(matchedVch.entries || []).map((ent, idx) => (
                            <tr key={idx}>
                              <td className="p-2.5 font-sans font-medium text-slate-900 dark:text-white">
                                {ent.accountName || data.accounts.find((a) => a.id === ent.accountId)?.name || ent.accountId}
                              </td>
                              <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-300">
                                {ent.debit > 0 ? formatCurrency(ent.debit, currency) : '—'}
                              </td>
                              <td className="p-2.5 text-right text-rose-700 dark:text-rose-300">
                                {ent.credit > 0 ? formatCurrency(ent.credit, currency) : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {matchedVch.narration && (
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                        <span className="font-bold text-slate-900 dark:text-white">Narration: </span>
                        {matchedVch.narration}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">Voucher record not found in active period.</p>
                )}
              </div>
              <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-end gap-2">
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrillVoucherNo(null);
                      onNavigateTab('vouchers');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Open Vouchers →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrillVoucherNo(null)}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

