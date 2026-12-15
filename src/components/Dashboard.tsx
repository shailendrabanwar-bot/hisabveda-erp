import React, { useMemo, useState } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  CreditCard, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Landmark, 
  FileCheck2, 
  AlertTriangle, 
  Plus, 
  Clock, 
  CheckCircle2, 
  Receipt, 
  PieChart as PieChartIcon,
  BarChart2,
  FileText,
  X,
  ExternalLink,
  ShoppingBag,
  UtensilsCrossed
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  Legend,
  Cell
} from 'recharts';
import { AppData, Currency, SalesInvoice, Voucher, PurchaseInvoice, UserRole } from '../types';
import { formatCurrency } from '../utils/storage';
import { RolePermissions, canAccessTab, getRolePermissions, normalizeUserRole } from '../utils/rbac';
import { AppConfiguration, isNavTabEnabled, loadAppConfig } from '../utils/appConfig';
import { getFinancialSummary, calculateAccountBalances, isBankAccount } from '../utils/accounting';
import { getFinancialYearRange, getCurrentFinancialYearStart } from '../utils/fiscalYear';
import { StatutoryDueDateAlerts } from './Tax/StatutoryDueDateAlerts';

interface DashboardProps {
  data: AppData;
  isHindi: boolean;
  onNavigateTab: (tab: any, accountId?: string) => void;
  onOpenQuickModal: (type: 'invoice' | 'journal' | 'payment' | 'receipt') => void;
  onPrintInvoice: (inv: SalesInvoice) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  appConfig?: AppConfiguration;
}

function sortByRecentDate<T extends { date?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export const Dashboard: React.FC<DashboardProps> = ({
  data,
  isHindi,
  onNavigateTab,
  onOpenQuickModal,
  onPrintInvoice,
  activeUserRole = 'ADMIN',
  permissions,
  appConfig
}) => {
  const effectiveConfig = appConfig || loadAppConfig();
  const effectiveRole = normalizeUserRole(activeUserRole);
  const perms = permissions || getRolePermissions(effectiveRole);
  const [showCashBankModal, setShowCashBankModal] = useState(false);
  const currency = data.company.currency;
  const balancesMap = useMemo(() => calculateAccountBalances(data), [data]);
  const summary = useMemo(() => getFinancialSummary(data, { balancesMap }), [data, balancesMap]);
  const fyRange = useMemo(
    () => getFinancialYearRange(data.company.financialYearStart),
    [data.company.financialYearStart]
  );

  const cashBankAccounts = useMemo(
    () =>
      data.accounts.filter(isBankAccount).map(acc => {
        const balInfo = balancesMap.get(acc.id);
        const netBal = balInfo ? (balInfo.balanceType === 'DR' ? balInfo.netBalance : -balInfo.netBalance) : acc.openingBalance;
        return {
          account: acc,
          balance: netBal,
          debit: balInfo?.debit || 0,
          credit: balInfo?.credit || 0
        };
      }),
    [data.accounts, balancesMap]
  );

  // Dynamic Chart Data preparation: Group real monthly sales, purchases & expenses
  const monthlyData = useMemo(() => {
    const expenseAccountIds = new Set(
      data.accounts.filter(a => a.category === 'EXPENSE').map(a => a.id)
    );

    const monthlyMap = new Map<string, { sales: number; purchases: number; expenses: number }>();
    const ensureMonth = (ym: string) => {
      if (!monthlyMap.has(ym)) {
        monthlyMap.set(ym, { sales: 0, purchases: 0, expenses: 0 });
      }
      return monthlyMap.get(ym)!;
    };

    for (const inv of (Array.isArray(data.invoices) ? data.invoices : [])) {
      if (!inv || inv.status === 'CANCELLED' || inv.invoiceType === 'DELIVERY_CHALLAN' || !inv.date) continue;
      const ym = inv.date.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) {
        ensureMonth(ym).sales += Number(inv.grandTotal ?? (inv as any).totalAmount ?? 0);
      }
    }

    for (const pur of (Array.isArray(data.purchaseInvoices) ? data.purchaseInvoices : [])) {
      if (!pur || pur.status === 'CANCELLED' || !pur.date) continue;
      const ym = pur.date.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) {
        ensureMonth(ym).purchases += Number(pur.grandTotal ?? (pur as any).totalAmount ?? 0);
      }
    }

    for (const vch of (Array.isArray(data.vouchers) ? data.vouchers : [])) {
      if (!vch || !vch.date) continue;
      const ym = vch.date.slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) {
        let vchExpense = 0;
        const entries = Array.isArray(vch.entries) ? vch.entries : [];
        for (const line of entries) {
          if (line && line.accountId && expenseAccountIds.has(line.accountId)) {
            vchExpense += (Number(line.debit) || 0) - (Number(line.credit) || 0);
          }
        }
        if (vchExpense > 0) {
          ensureMonth(ym).expenses += vchExpense;
        }
      }
    }

    const isCurrentFY = fyRange.fyStart === getCurrentFinancialYearStart();

    // Ensure active FY months (Apr through current month if current FY, else Apr–Mar) are represented continuously
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1; // 1..12
    const fyStartYear = fyRange.fyStartYear;
    const fyMonths: string[] = [];
    for (let m = 4; m <= 12; m++) {
      const ym = `${fyStartYear}-${String(m).padStart(2, '0')}`;
      if (!isCurrentFY || fyStartYear < currentYear || m <= currentMonth) fyMonths.push(ym);
    }
    for (let m = 1; m <= 3; m++) {
      const endYr = fyStartYear + 1;
      if (!isCurrentFY || endYr < currentYear || (endYr === currentYear && m <= currentMonth)) {
        fyMonths.push(`${endYr}-${String(m).padStart(2, '0')}`);
      }
    }

    const allMonthsSet = new Set<string>([...fyMonths, ...monthlyMap.keys()]);
    const sortedMonths = Array.from(allMonthsSet).sort().slice(-12);
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    return sortedMonths.map(ym => {
      const [yr, mo] = ym.split('-');
      const mIdx = Math.max(0, Math.min(11, parseInt(mo, 10) - 1));
      const bucket = monthlyMap.get(ym) || { sales: 0, purchases: 0, expenses: 0 };
      return {
        month: `${monthNames[mIdx]} '${yr.slice(-2)}`,
        sales: Math.round(bucket.sales),
        purchases: Math.round(bucket.purchases),
        expenses: Math.round(bucket.expenses)
      };
    });
  }, [data.accounts, data.invoices, data.purchaseInvoices, data.vouchers, data.company.financialYearStart]);

  const recentInvoices = useMemo(
    () =>
      sortByRecentDate<SalesInvoice>(
        (data.invoices || []).filter((inv) => inv.invoiceType !== 'DELIVERY_CHALLAN')
      ).slice(0, 5),
    [data.invoices]
  );
  const recentPurchases = useMemo(() => sortByRecentDate<PurchaseInvoice>(data.purchaseInvoices || []).slice(0, 5), [data.purchaseInvoices]);
  const recentVouchers = useMemo(() => sortByRecentDate<Voucher>(Array.isArray(data.vouchers) ? data.vouchers : []).slice(0, 5), [data.vouchers]);

  const isFreshWorkspace =
    !data.company.name?.trim() &&
    data.invoices.length === 0 &&
    data.vouchers.length === 0 &&
    data.parties.length === 0 &&
    data.items.length === 0;

  return (
    <div className="p-2.5 sm:p-4 md:p-6 space-y-3.5 md:space-y-5 max-w-7xl mx-auto w-full max-w-full overflow-x-hidden">
      {/* Clean Onboarding Banner for Brand-New Workspaces */}
      {isFreshWorkspace && (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl p-3.5 sm:p-5 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold hv-pill-emerald border px-2.5 py-0.5 rounded-full uppercase tracking-wider">
              <CheckCircle2 className="w-4 h-4" />
              <span>{isHindi ? 'आपका नया अकाउंटिंग कार्यक्षेत्र तैयार है' : 'Your Clean Accounting Workspace is Ready'}</span>
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-[var(--text-primary)]">
              {isHindi
                ? 'शुरुआत करने के लिए अपनी कंपनी का नाम, राज्य और लोगो सेट करें'
                : 'Complete Your Business Profile to Start Billing & Accounting'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] max-w-2xl leading-relaxed">
              {isHindi
                ? 'डिफ़ॉल्ट लेजर (Cash, Bank, Sales, Purchase, CGST, SGST, IGST) 0 बैलेंस के साथ तैयार हैं। प्रैक्टिस करने के लिए आप Settings में "Load Sample Demo Data" भी चला सकते हैं।'
                : 'Standard Chart of Accounts ledgers (Cash, Bank, Sales, Purchase, CGST, SGST, IGST) are pre-configured with 0 opening balance. Want to practice first? You can load sample demo data inside Settings.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {perms.canEditCompanySettings && (
              <button
                type="button"
                onClick={() => onNavigateTab('settings')}
                className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow-lg shadow-indigo-600/30 transition cursor-pointer"
              >
                <span>{isHindi ? 'कंपनी प्रोफ़ाइल सेट करें' : 'Setup Company Profile'}</span>
                <ArrowUpRight className="w-4 h-4" />
              </button>
            )}
            {perms.canCreateEditMasters && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateTab('parties')}
                  className="flex items-center gap-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-bold px-3.5 py-2.5 rounded-xl transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isHindi ? 'पार्टी जोड़ें' : 'Add Party'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('items')}
                  className="flex items-center gap-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-bold px-3.5 py-2.5 rounded-xl transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-cyan-500" />
                  <span>{isHindi ? 'आइटम जोड़ें' : 'Add Item'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* 30-Second First Invoice Guide Banner (When 0 Invoices exist) */}
      {data.invoices.length === 0 && (
        <div className="bg-gradient-to-r from-emerald-600/12 via-indigo-600/12 to-violet-600/12 border border-emerald-500/45 rounded-2xl p-3 sm:p-4 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-emerald-600 text-white hv-keep-white flex items-center justify-center shadow-md shadow-emerald-600/25 shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-[var(--text-primary)]">
                  {isHindi ? 'अपना पहला बिक्री इनवॉइस बनाएं' : 'Create Your First Sales Invoice'}
                </h3>
                <span className="hv-pill-emerald border text-[10px] font-extrabold px-2 py-0.5 rounded-full font-mono">
                  30s Quick Bill (F8)
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] mt-0.5">
                {isHindi
                  ? 'ऑटो जीएसटी बिल, थर्मल/A4 प्रिंट और WhatsApp PDF शेयर तुरंत शुरू करें।'
                  : 'Auto GST calculation, thermal/A4 print & WhatsApp PDF sharing ready out of the box.'}
              </p>
            </div>
          </div>
          {perms.canCreateEditTransactions && (
            <button
              type="button"
              onClick={() => onOpenQuickModal('invoice')}
              className="w-full sm:w-auto min-h-[42px] px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white hv-keep-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md shadow-emerald-600/25 transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{isHindi ? 'पहला इनवॉइस बनाएं (F8)' : 'Create First Invoice (F8)'}</span>
            </button>
          )}
        </div>
      )}

      {/* 4 Quick-Action Cards (2-Col Compact on Mobile, 4-Col on Desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3.5">
        {/* Card 1: + New Sales Invoice (F8) */}
        <div
          onClick={() => {
            if (perms.canCreateEditTransactions) onOpenQuickModal('invoice');
          }}
          className={`p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border transition-all duration-200 flex flex-col justify-between gap-2 sm:gap-3 shadow-sm group ${
            perms.canCreateEditTransactions
              ? 'bg-gradient-to-br from-emerald-500/10 via-[var(--bg-surface)] to-[var(--bg-surface)] border-emerald-500/40 hover:border-emerald-500 cursor-pointer md:hover:-translate-y-0.5'
              : 'opacity-70 cursor-not-allowed bg-[var(--bg-surface)] border-[var(--border-primary)]'
          }`}
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-emerald-600 text-white hv-keep-white flex items-center justify-center shadow-sm shrink-0">
              <Receipt className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <span className="font-mono text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-md hv-pill-emerald border">
              F8
            </span>
          </div>
          <div>
            <div className="text-xs sm:text-base font-black text-[var(--text-primary)] group-hover:text-emerald-500 transition flex items-center gap-1 leading-tight">
              <span>{isHindi ? '+ बिक्री बिल' : '+ Sales Invoice'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-0 md:group-hover:opacity-100 transition hidden sm:inline" />
            </div>
            <p className="text-[10px] sm:text-[11px] text-[var(--text-muted)] mt-0.5 line-clamp-1">
              {isHindi ? 'जीएसटी इनवॉइस / POS बिल' : 'GST Tax Invoice & POS'}
            </p>
          </div>
        </div>

        {/* Card 2: + Purchase Bill (F9) */}
        <div
          onClick={() => {
            if (perms.canCreateEditVouchers && isNavTabEnabled('purchases', effectiveConfig)) {
              onNavigateTab('purchases');
            }
          }}
          className={`p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border transition-all duration-200 flex flex-col justify-between gap-2 sm:gap-3 shadow-sm group ${
            perms.canCreateEditVouchers && isNavTabEnabled('purchases', effectiveConfig)
              ? 'bg-gradient-to-br from-amber-500/10 via-[var(--bg-surface)] to-[var(--bg-surface)] border-amber-500/40 hover:border-amber-500 cursor-pointer md:hover:-translate-y-0.5'
              : 'opacity-70 cursor-not-allowed bg-[var(--bg-surface)] border-[var(--border-primary)]'
          }`}
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-amber-600 text-white hv-keep-white flex items-center justify-center shadow-sm shrink-0">
              <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <span className="font-mono text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-md hv-pill-amber border">
              F9
            </span>
          </div>
          <div>
            <div className="text-xs sm:text-base font-black text-[var(--text-primary)] group-hover:text-amber-500 transition flex items-center gap-1 leading-tight">
              <span>{isHindi ? '+ खरीद बिल' : '+ Purchase Bill'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-0 md:group-hover:opacity-100 transition hidden sm:inline" />
            </div>
            <p className="text-[10px] sm:text-[11px] text-[var(--text-muted)] mt-0.5 line-clamp-1">
              {isHindi ? 'सप्लायर बिल व स्टॉक आवक' : 'Vendor Bill & Stock In'}
            </p>
          </div>
        </div>

        {/* Card 3: + Receipt / Payment (F5/F6) */}
        <div
          className={`p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border transition-all duration-200 flex flex-col justify-between gap-2 sm:gap-3 shadow-sm ${
            perms.canCreateEditVouchers
              ? 'bg-gradient-to-br from-indigo-500/10 via-[var(--bg-surface)] to-[var(--bg-surface)] border-indigo-500/40'
              : 'opacity-70 cursor-not-allowed bg-[var(--bg-surface)] border-[var(--border-primary)]'
          }`}
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-indigo-600 text-white hv-keep-white flex items-center justify-center shadow-sm shrink-0">
              <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="flex items-center gap-1 font-mono text-[9px] sm:text-xs font-black">
              <span className="px-1 py-0.5 rounded hv-pill-indigo border">F6</span>
              <span className="px-1 py-0.5 rounded hv-pill-rose border">F5</span>
            </div>
          </div>
          <div>
            <div className="text-xs sm:text-base font-black text-[var(--text-primary)] leading-tight">
              <span>{isHindi ? 'रसीद / पेमेंट' : 'Receipt / Pay'}</span>
            </div>
            <div className="grid grid-cols-2 gap-1 sm:gap-1.5 mt-1.5">
              <button
                type="button"
                onClick={() => onOpenQuickModal('receipt')}
                className="min-h-[30px] sm:min-h-[34px] px-1.5 py-1 bg-emerald-600/15 hover:bg-emerald-600 text-emerald-600 hover:text-white rounded-lg border border-emerald-500/30 text-[10px] sm:text-xs font-bold transition flex items-center justify-center gap-0.5 cursor-pointer"
                title="Customer Receipt Inflow (F6)"
              >
                <ArrowUpRight className="w-3 h-3 shrink-0" />
                <span>{isHindi ? 'रसीद' : 'In'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenQuickModal('payment')}
                className="min-h-[30px] sm:min-h-[34px] px-1.5 py-1 bg-rose-600/15 hover:bg-rose-600 text-rose-600 hover:text-white rounded-lg border border-rose-500/30 text-[10px] sm:text-xs font-bold transition flex items-center justify-center gap-0.5 cursor-pointer"
                title="Vendor / Expense Payment (F5)"
              >
                <ArrowDownLeft className="w-3 h-3 shrink-0" />
                <span>{isHindi ? 'पेमेंट' : 'Out'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Card 4: View Reports & GST (Alt+G) */}
        <div
          onClick={() => onNavigateTab('statements')}
          className="p-2.5 sm:p-4 rounded-xl sm:rounded-2xl border transition-all duration-200 flex flex-col justify-between gap-2 sm:gap-3 shadow-sm group bg-gradient-to-br from-purple-500/10 via-[var(--bg-surface)] to-[var(--bg-surface)] border-purple-500/40 hover:border-purple-500 cursor-pointer md:hover:-translate-y-0.5"
        >
          <div className="flex items-start justify-between gap-1.5">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-purple-600 text-white hv-keep-white flex items-center justify-center shadow-sm shrink-0">
              <BarChart2 className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <span className="font-mono text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-md hv-pill-purple border">
              Alt+G
            </span>
          </div>
          <div>
            <div className="text-xs sm:text-base font-black text-[var(--text-primary)] group-hover:text-purple-500 transition flex items-center gap-1 leading-tight">
              <span>{isHindi ? 'रिपोर्ट्स व GST' : 'Reports & GST'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-0 md:group-hover:opacity-100 transition hidden sm:inline" />
            </div>
            <p className="text-[10px] sm:text-[11px] text-[var(--text-muted)] mt-0.5 line-clamp-1">
              {isHindi ? 'P&L, बैलेंस शीट व GSTR-1' : 'P&L, Balance Sheet & GST'}
            </p>
          </div>
        </div>
      </div>

      {/* Overview Status Bar & Period Info */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 sm:gap-3 text-[var(--text-primary)]">
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
            {isHindi ? 'वित्तीय स्थिति' : 'Financial Overview'}
          </span>
          <span className="hv-pill-emerald border text-[10px] sm:text-[11px] px-2 py-0.5 rounded-md font-bold">
            Active Books
          </span>
          <span className="hv-pill-indigo border text-[10px] sm:text-[11px] px-2 py-0.5 rounded-md font-bold font-mono">
            {fyRange.label}
          </span>
          {effectiveConfig.accountingWithoutInventory && (
            <span className="hv-pill-amber border text-[10px] sm:text-[11px] px-2 py-0.5 rounded-md font-bold">
              {isHindi ? 'केवल अकाउंटिंग' : 'Accounts-Only'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isNavTabEnabled('restaurant-pos', effectiveConfig) && canAccessTab(effectiveRole, 'restaurant-pos') && (
            <button
              onClick={() => onNavigateTab('restaurant-pos')}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-bold px-3 py-1.5 rounded-xl shadow transition cursor-pointer"
            >
              <UtensilsCrossed className="w-3.5 h-3.5" />
              <span>{isHindi ? 'रेस्टोरेंट व होटल POS' : 'Restaurant & Hotel POS'}</span>
            </button>
          )}
          {perms.canCreateEditVouchers && (
            <button
              onClick={() => onOpenQuickModal('journal')}
              className="flex items-center gap-1 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-semibold px-2.5 py-1.5 rounded-xl transition cursor-pointer"
              title="Journal Entry (F7)"
            >
              <ArrowUpRight className="w-3 h-3 text-indigo-500" />
              <span>{isHindi ? 'जर्नल वाउचर (F7)' : 'Journal (F7)'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Alert Notifications if any */}
      {(summary.unreconciledBankCount > 0 || summary.totalReceivables > 0 || summary.totalPayables > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {summary.unreconciledBankCount > 0 && (
            <div className="hv-pill-rose border rounded-xl p-3.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  <strong>{summary.unreconciledBankCount}</strong> {isHindi ? 'बैंक स्टेटमेंट एंट्रीज़ रिकॉन्साइल होना बाक़ी हैं।' : 'unreconciled bank statement entries found.'}
                </span>
              </div>
              {perms.canReconcileBank && isNavTabEnabled('reconciliation', effectiveConfig) && (
                <button
                  onClick={() => onNavigateTab('reconciliation')}
                  className="bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-semibold px-2.5 py-1 rounded-lg transition shrink-0 cursor-pointer"
                >
                  {isHindi ? 'अभी रिकॉन्साइल करें' : 'Reconcile Now'}
                </button>
              )}
            </div>
          )}

          {summary.totalReceivables > 0 && (
            <div className="hv-pill-amber border rounded-xl p-3.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  {isHindi ? 'कुल बकाया ग्राहक भुगतान:' : 'Pending Customer Receivables:'} <strong>{formatCurrency(summary.totalReceivables, currency)}</strong>
                </span>
              </div>
              {canAccessTab(effectiveRole, 'invoices') && (
                <button
                  onClick={() => onNavigateTab('invoices')}
                  className="bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-semibold px-2.5 py-1 rounded-lg transition shrink-0 cursor-pointer"
                >
                  {isHindi ? 'इनवॉइस देखें' : 'View Invoices'}
                </button>
              )}
            </div>
          )}

          {summary.totalPayables > 0 && isNavTabEnabled('purchases', effectiveConfig) && (
            <div className="hv-pill-indigo border rounded-xl p-3.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>
                  {isHindi ? 'सप्लायर बकाया देनदारी:' : 'Pending Vendor Payables:'} <strong>{formatCurrency(summary.totalPayables, currency)}</strong>
                </span>
              </div>
              {canAccessTab(effectiveRole, 'purchases') && (
                <button
                  onClick={() => onNavigateTab('purchases')}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-semibold px-2.5 py-1 rounded-lg transition shrink-0 cursor-pointer"
                >
                  {isHindi ? 'परचेज देखें' : 'View Purchases'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Statutory Return Due Date Alerts Banner */}
      <StatutoryDueDateAlerts isHindi={isHindi} activeFy="2026-27" onNavigateTab={onNavigateTab} compact={true} />

      {/* Primary KPI Metrics Grid (2-Col Compact on Mobile, 4-Col on Desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3.5">
        {/* Card 1: Total Sales */}
        <div 
          onClick={() => onNavigateTab('invoices')}
          className="bg-[var(--bg-surface)] border border-[var(--border-primary)] hover:border-indigo-500 cursor-pointer rounded-xl sm:rounded-2xl p-2.5 sm:p-4 shadow-sm relative overflow-hidden group transition md:hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] sm:text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider line-clamp-1">
              {isHindi ? 'कुल बिक्री' : 'Total Sales'}
            </span>
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl hv-pill-indigo border flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
            </div>
          </div>
          <div className="mt-1.5 sm:mt-3">
            <div className="text-base sm:text-xl md:text-2xl font-bold text-[var(--text-primary)] tracking-tight tabular-nums truncate">
              {formatCurrency(summary.totalSales, currency)}
            </div>
            <div className="flex items-center gap-1 mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-emerald-500 font-semibold truncate">
              <ArrowUpRight className="w-3 h-3 shrink-0" />
              <span className="truncate">{isHindi ? 'सभी इनवॉइस देखें' : 'View invoices'}</span>
            </div>
          </div>
        </div>

        {/* Card 2: Net Profit / Loss */}
        <div 
          onClick={() => onNavigateTab('statements')}
          className="bg-[var(--bg-surface)] border border-[var(--border-primary)] hover:border-emerald-500 cursor-pointer rounded-xl sm:rounded-2xl p-2.5 sm:p-4 shadow-sm relative overflow-hidden group transition md:hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] sm:text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider line-clamp-1">
              {isHindi ? 'शुद्ध लाभ' : 'Net Profit'}
            </span>
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl hv-pill-emerald border flex items-center justify-center shrink-0">
              <DollarSign className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
            </div>
          </div>
          <div className="mt-1.5 sm:mt-3">
            <div className={`text-base sm:text-xl md:text-2xl font-bold tracking-tight tabular-nums truncate ${summary.netProfit >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
              {formatCurrency(summary.netProfit, currency)}
            </div>
            <div className="flex items-center gap-1 mt-0.5 sm:mt-1 text-[10px] sm:text-xs text-emerald-500 font-semibold truncate">
              <ArrowUpRight className="w-3 h-3 shrink-0" />
              <span className="truncate">{isHindi ? 'P&L रिपोर्ट देखें' : 'P&L Statement'}</span>
            </div>
          </div>
        </div>

        {/* Card 3: Cash & Bank Balance */}
        <div 
          onClick={() => setShowCashBankModal(true)}
          className="bg-[var(--bg-surface)] border border-[var(--border-primary)] hover:border-blue-500 cursor-pointer rounded-xl sm:rounded-2xl p-2.5 sm:p-4 shadow-sm relative overflow-hidden group transition md:hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] sm:text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider line-clamp-1">
              {isHindi ? 'कैश व बैंक' : 'Cash & Bank'}
            </span>
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl hv-pill-blue border flex items-center justify-center shrink-0">
              <Landmark className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
            </div>
          </div>
          <div className="mt-1.5 sm:mt-3">
            <div className="text-base sm:text-xl md:text-2xl font-bold text-[var(--text-primary)] tracking-tight tabular-nums truncate">
              {formatCurrency(summary.cashAndBankBalance, currency)}
            </div>
            <div className="flex items-center justify-between mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-blue-500 font-semibold gap-1">
              <span className="truncate">{isHindi ? 'खाता विवरण देखें' : 'View breakdown'}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </div>
          </div>
        </div>

        {/* Card 4: Tax Liabilities (GST/VAT & TDS) */}
        <div 
          onClick={() => onNavigateTab('tax')}
          className="bg-[var(--bg-surface)] border border-[var(--border-primary)] hover:border-amber-500 cursor-pointer rounded-xl sm:rounded-2xl p-2.5 sm:p-4 shadow-sm relative overflow-hidden group transition md:hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] sm:text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider line-clamp-1">
              {isHindi ? 'GST / TDS देय' : 'Tax Payable'}
            </span>
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl hv-pill-amber border flex items-center justify-center shrink-0">
              <FileCheck2 className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
            </div>
          </div>
          <div className="mt-1.5 sm:mt-3">
            <div className="text-base sm:text-xl md:text-2xl font-bold text-amber-500 tracking-tight tabular-nums truncate">
              {formatCurrency(summary.totalTaxPayable, currency)}
            </div>
            <div className="flex items-center justify-between mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-amber-500 font-semibold">
              <span className="truncate">{isHindi ? 'GST एवं TDS रिपोर्ट' : 'GST & TDS Returns'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 sm:gap-5">
        {/* Sales & Revenue Trend Chart (2 columns) */}
        <div className="lg:col-span-2 bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl p-3.5 sm:p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-indigo-500" />
                {isHindi ? 'मासिक बिक्री, खरीद और खर्च रुझान' : 'Monthly Sales, Purchases & Expense Trend'}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi ? 'वित्तीय वर्ष 2026-27 के लिए वास्तविक समय आय, खरीद व व्यय ग्राफ' : 'Real-time sales, purchases & operational cost analytics'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)] flex-wrap">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span> Sales
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> Purchases
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span> Expenses
              </span>
            </div>
          </div>

          <div className="h-48 sm:h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorPurchases" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35}/>
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorExpenses" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" opacity={0.65} />
                <XAxis dataKey="month" stroke="var(--chart-axis)" fontSize={11} tickLine={false} />
                <YAxis stroke="var(--chart-axis)" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', borderRadius: '0.75rem', color: 'var(--text-primary)', fontSize: '12px' }}
                  formatter={(val: any) => formatCurrency(Number(val), currency)}
                />
                <Area type="monotone" dataKey="sales" stroke="#6366f1" strokeWidth={2} fillOpacity={1} fill="url(#colorSales)" name="Sales" />
                <Area type="monotone" dataKey="purchases" stroke="#f59e0b" strokeWidth={2} fillOpacity={1} fill="url(#colorPurchases)" name="Purchases" />
                <Area type="monotone" dataKey="expenses" stroke="#f43f5e" strokeWidth={2} fillOpacity={1} fill="url(#colorExpenses)" name="Expenses" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Collection & Purchases Breakdown (1 column) */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl p-3.5 sm:p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2 mb-1">
              <PieChartIcon className="w-4 h-4 text-emerald-500" />
              {isHindi ? 'भुगतान व खरीद स्थिति ब्रेकडाउन' : 'Invoicing, Purchases & Payables'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mb-4">
              {isHindi ? 'प्राप्त राशि, बकाया और कुल खरीद विवरण' : 'Collected revenue, receivables & vendor purchases'}
            </p>

            <div className="space-y-3">
              <div
                onClick={() => onNavigateTab('invoices')}
                className="bg-[var(--bg-elevated)] hover:border-emerald-500 cursor-pointer rounded-xl p-3 border border-[var(--border-subtle)] transition"
              >
                <div className="flex justify-between items-center text-xs">
                  <span className="text-[var(--text-secondary)] font-medium">{isHindi ? 'कुल प्राप्त राशि (Collected)' : 'Total Collected Revenue'}</span>
                  <span className="text-emerald-500 font-bold tabular-nums">{formatCurrency(summary.totalCollected, currency)}</span>
                </div>
                <div className="w-full hv-progress-track h-2 rounded-full mt-2 overflow-hidden">
                  <div 
                    className="bg-emerald-500 h-full rounded-full transition-all duration-500" 
                    style={{ width: `${summary.totalSales > 0 ? Math.min(100, (summary.totalCollected / summary.totalSales) * 100) : 0}%` }}
                  ></div>
                </div>
              </div>

              <div
                onClick={() => onNavigateTab('invoices')}
                className="bg-[var(--bg-elevated)] hover:border-amber-500 cursor-pointer rounded-xl p-3 border border-[var(--border-subtle)] transition"
              >
                <div className="flex justify-between items-center text-xs">
                  <span className="text-[var(--text-secondary)] font-medium">{isHindi ? 'बकाया लेनदारी (Outstanding)' : 'Customer Outstanding'}</span>
                  <span className="text-amber-500 font-bold tabular-nums">{formatCurrency(summary.totalReceivables, currency)}</span>
                </div>
                <div className="w-full hv-progress-track h-2 rounded-full mt-2 overflow-hidden">
                  <div 
                    className="bg-amber-500 h-full rounded-full transition-all duration-500" 
                    style={{ width: `${summary.totalSales > 0 ? Math.min(100, (summary.totalReceivables / summary.totalSales) * 100) : 0}%` }}
                  ></div>
                </div>
              </div>

              <div
                onClick={() => onNavigateTab('purchases')}
                className="bg-[var(--bg-elevated)] hover:border-amber-500 cursor-pointer rounded-xl p-3 border border-[var(--border-subtle)] transition"
              >
                <div className="flex justify-between items-center text-xs">
                  <span className="text-[var(--text-secondary)] font-medium">{isHindi ? 'कुल खरीद (Total Purchases)' : 'Total Purchases'}</span>
                  <span className="text-amber-500 font-bold tabular-nums">{formatCurrency(summary.totalPurchases, currency)}</span>
                </div>
                <div className="flex justify-between items-center text-[11px] mt-1.5 pt-1.5 border-t border-[var(--border-subtle)]">
                  <span className="text-[var(--text-muted)]">{isHindi ? 'विक्रेता देनदारी (Payables)' : 'Vendor Payables'}</span>
                  <span className="text-rose-500 font-bold tabular-nums">{formatCurrency(summary.totalPayables, currency)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--border-primary)] grid grid-cols-2 gap-2 text-center">
            <button
              onClick={() => onNavigateTab('invoices')}
              className="text-xs text-indigo-500 hover:underline font-semibold flex items-center justify-center gap-1 py-1.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg cursor-pointer"
            >
              <span>{isHindi ? 'बिक्री इनवॉइस' : 'Sales Invoices'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onNavigateTab('purchases')}
              className="text-xs text-amber-500 hover:underline font-semibold flex items-center justify-center gap-1 py-1.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg cursor-pointer"
            >
              <span>{isHindi ? 'परचेज बिल' : 'Purchase Bills'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Recent Entries Grid: Sales Invoices + Purchase Bills */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-5">
        {/* Recent Invoices Card List (Mobile) + Table (Desktop) */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl p-3.5 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Receipt className="w-4 h-4 text-indigo-500" />
              {isHindi ? 'हाल ही के बिक्री इनवॉइस' : 'Recent Sales Invoices'}
            </h3>
            <button
              onClick={() => onNavigateTab('invoices')}
              className="text-xs text-indigo-500 hover:underline font-semibold cursor-pointer"
            >
              {isHindi ? 'सभी देखें →' : 'View All →'}
            </button>
          </div>

          <div className="md:hidden space-y-2">
            {recentInvoices.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--text-muted)]">
                {isHindi ? 'अभी तक कोई बिक्री इनवॉइस दर्ज नहीं है।' : 'No sales invoices recorded yet.'}
              </div>
            ) : (
              recentInvoices.map((inv) => (
                <div
                  key={`m_${inv.id}`}
                  onClick={() => onNavigateTab('invoices')}
                  className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 active:scale-[0.99] transition cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-indigo-500 font-mono">{inv.invoiceNumber}</span>
                      <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-bold border ${
                        inv.status === 'PAID' ? 'hv-pill-emerald' :
                        inv.status === 'UNPAID' ? 'hv-pill-rose' :
                        'hv-pill-amber'
                      }`}>
                        {inv.status}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate mt-0.5">{inv.partyName}</div>
                    <div className="text-[10px] text-[var(--text-muted)] font-mono">{inv.date}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-extrabold text-[var(--text-primary)] tabular-nums">
                      {formatCurrency(inv.grandTotal ?? (inv as any).totalAmount ?? 0, currency)}
                    </span>
                    {perms.canExportData && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPrintInvoice(inv);
                        }}
                        className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center bg-[var(--bg-surface)] border border-[var(--border-primary)] text-[var(--text-secondary)] rounded-lg cursor-pointer"
                        title={isHindi ? 'प्रिंट इनवॉइस' : 'Print Invoice'}
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs text-[var(--text-secondary)]">
              <thead className="bg-[var(--bg-elevated)] text-[var(--text-muted)] text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="p-2.5 rounded-l-lg">Invoice #</th>
                  <th className="p-2.5">Party Name</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5 text-right">Amount</th>
                  <th className="p-2.5 text-center">Status</th>
                  <th className="p-2.5 rounded-r-lg text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {recentInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-[var(--text-muted)]">
                      {isHindi ? 'अभी तक कोई बिक्री इनवॉइस दर्ज नहीं है।' : 'No sales invoices recorded yet.'}
                    </td>
                  </tr>
                ) : (
                  recentInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[var(--hover-surface)] transition">
                      <td className="p-2.5 font-bold text-indigo-500">{inv.invoiceNumber}</td>
                      <td className="p-2.5 max-w-[140px] truncate text-[var(--text-primary)] font-medium">{inv.partyName}</td>
                      <td className="p-2.5 text-[var(--text-muted)]">{inv.date}</td>
                      <td className="p-2.5 text-right font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatCurrency(inv.grandTotal ?? (inv as any).totalAmount ?? 0, currency)}
                      </td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          inv.status === 'PAID' ? 'hv-pill-emerald' :
                          inv.status === 'UNPAID' ? 'hv-pill-rose' :
                          'hv-pill-amber'
                        }`}>
                          {inv.status}
                        </span>
                      </td>
                      <td className="p-2.5 text-right">
                        {perms.canExportData ? (
                          <button
                            onClick={() => onPrintInvoice(inv)}
                            className="p-1 hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] rounded transition cursor-pointer"
                            title={isHindi ? 'प्रिंट इनवॉइस' : 'Print Invoice'}
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[10px] text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Purchase Bills Card List (Mobile) + Table (Desktop) */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl p-3.5 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-amber-500" />
              {isHindi ? 'हाल ही के परचेज बिल' : 'Recent Purchase Bills'}
            </h3>
            <button
              onClick={() => onNavigateTab('purchases')}
              className="text-xs text-amber-500 hover:underline font-semibold cursor-pointer"
            >
              {isHindi ? 'सभी देखें →' : 'View All →'}
            </button>
          </div>

          <div className="md:hidden space-y-2">
            {recentPurchases.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--text-muted)] space-y-2">
                <p>{isHindi ? 'अभी तक कोई परचेज बिल दर्ज नहीं है।' : 'No purchase bills recorded yet.'}</p>
                {perms.canCreateEditVouchers && (
                  <button
                    onClick={() => onNavigateTab('purchases')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 hv-pill-amber border rounded-lg text-[11px] font-semibold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isHindi ? 'नया परचेज बिल डालें' : 'Add Purchase Bill'}</span>
                  </button>
                )}
              </div>
            ) : (
              recentPurchases.map((bill) => (
                <div
                  key={`mp_${bill.id}`}
                  onClick={() => onNavigateTab('purchases')}
                  className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-amber-500 font-mono">{bill.billNumber}</span>
                      <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-bold border ${
                        bill.status === 'PAID' ? 'hv-pill-emerald' :
                        bill.status === 'UNPAID' ? 'hv-pill-rose' :
                        'hv-pill-amber'
                      }`}>
                        {bill.status}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate mt-0.5">{bill.partyName || (bill as any).supplierName}</div>
                    <div className="text-[10px] text-[var(--text-muted)] font-mono">{bill.date}</div>
                  </div>
                  <div className="text-xs font-extrabold text-[var(--text-primary)] tabular-nums shrink-0">
                    {formatCurrency(bill.grandTotal ?? (bill as any).totalAmount ?? 0, currency)}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs text-[var(--text-secondary)]">
              <thead className="bg-[var(--bg-elevated)] text-[var(--text-muted)] text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="p-2.5 rounded-l-lg">Bill #</th>
                  <th className="p-2.5">Vendor Name</th>
                  <th className="p-2.5">Date</th>
                  <th className="p-2.5 text-right">Amount</th>
                  <th className="p-2.5 rounded-r-lg text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {recentPurchases.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-[var(--text-muted)]">
                      <div className="space-y-2">
                        <p>{isHindi ? 'अभी तक कोई परचेज बिल दर्ज नहीं है।' : 'No purchase bills recorded yet.'}</p>
                        {perms.canCreateEditVouchers && (
                          <button
                            onClick={() => onNavigateTab('purchases')}
                            className="inline-flex items-center gap-1 px-3 py-1 hv-pill-amber border rounded-lg text-[11px] font-semibold transition cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{isHindi ? 'नया परचेज बिल डालें' : 'Add Purchase Bill'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  recentPurchases.map((bill) => (
                    <tr
                      key={bill.id}
                      onClick={() => onNavigateTab('purchases')}
                      className="hover:bg-[var(--hover-surface)] cursor-pointer transition"
                    >
                      <td className="p-2.5 font-bold text-amber-500">
                        <div>{bill.billNumber}</div>
                        {bill.supplierInvoiceNo && (
                          <div className="text-[10px] font-normal text-[var(--text-muted)]">{bill.supplierInvoiceNo}</div>
                        )}
                      </td>
                      <td className="p-2.5 max-w-[140px] truncate text-[var(--text-primary)] font-medium">{bill.partyName || (bill as any).supplierName}</td>
                      <td className="p-2.5 text-[var(--text-muted)]">{bill.date}</td>
                      <td className="p-2.5 text-right font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatCurrency(bill.grandTotal ?? (bill as any).totalAmount ?? 0, currency)}
                      </td>
                      <td className="p-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          bill.status === 'PAID' ? 'hv-pill-emerald' :
                          bill.status === 'UNPAID' ? 'hv-pill-rose' :
                          'hv-pill-amber'
                        }`}>
                          {bill.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Vouchers (Mobile Card List + Desktop Table) */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl p-3.5 sm:p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <ArrowUpRight className="w-4 h-4 text-emerald-500" />
            {isHindi ? 'हाल ही की वाउचर प्रविष्टियाँ' : 'Recent Voucher Entries'}
          </h3>
          <button
            onClick={() => onNavigateTab('vouchers')}
            className="text-xs text-indigo-500 hover:underline font-semibold cursor-pointer"
          >
            {isHindi ? 'सभी देखें →' : 'View All →'}
          </button>
        </div>

        <div className="md:hidden space-y-2">
          {recentVouchers.length === 0 ? (
            <div className="p-4 text-center text-xs text-[var(--text-muted)]">
              {isHindi ? 'अभी तक कोई वाउचर प्रविष्टि दर्ज नहीं है।' : 'No voucher entries recorded yet.'}
            </div>
          ) : (
            recentVouchers.map((vch) => (
              <div
                key={`mv_${vch.id}`}
                onClick={() => onNavigateTab('vouchers')}
                className="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-extrabold text-emerald-500 font-mono">{vch.voucherNumber}</span>
                    <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${
                      vch.type === 'JOURNAL' ? 'hv-pill-indigo' :
                      vch.type === 'PAYMENT' ? 'hv-pill-rose' :
                      'hv-pill-emerald'
                    }`}>
                      {vch.type}
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)] font-mono">{vch.date}</span>
                  </div>
                  {vch.narration && (
                    <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5 italic">{vch.narration}</div>
                  )}
                </div>
                <span className="text-xs font-extrabold text-[var(--text-primary)] tabular-nums shrink-0">
                  {formatCurrency(vch.totalAmount, currency)}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-[var(--text-secondary)]">
            <thead className="bg-[var(--bg-elevated)] text-[var(--text-muted)] text-[11px] uppercase tracking-wider">
              <tr>
                <th className="p-2.5 rounded-l-lg">Voucher #</th>
                <th className="p-2.5">Type</th>
                <th className="p-2.5">Date</th>
                <th className="p-2.5 text-right">Total Amount</th>
                <th className="p-2.5 rounded-r-lg">Narration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)]">
              {recentVouchers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-[var(--text-muted)]">
                    {isHindi ? 'अभी तक कोई वाउचर प्रविष्टि दर्ज नहीं है।' : 'No voucher entries recorded yet.'}
                  </td>
                </tr>
              ) : (
                recentVouchers.map((vch) => (
                  <tr key={vch.id} className="hover:bg-[var(--hover-surface)] transition">
                    <td className="p-2.5 font-bold text-emerald-500">{vch.voucherNumber}</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                        vch.type === 'JOURNAL' ? 'hv-pill-indigo' :
                        vch.type === 'PAYMENT' ? 'hv-pill-rose' :
                        'hv-pill-emerald'
                      }`}>
                        {vch.type}
                      </span>
                    </td>
                    <td className="p-2.5 text-[var(--text-muted)]">{vch.date}</td>
                    <td className="p-2.5 text-right font-semibold text-[var(--text-primary)] tabular-nums">
                      {formatCurrency(vch.totalAmount, currency)}
                    </td>
                    <td className="p-2.5 max-w-[260px] truncate text-[var(--text-muted)] italic">
                      {vch.narration}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cash & Bank Account Details Modal */}
      {showCashBankModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-fade-in">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="p-4 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl hv-pill-blue border flex items-center justify-center">
                  <Landmark className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text-primary)]">
                    {isHindi ? 'कैश एवं बैंक खाते विवरण' : 'Cash & Bank Accounts Detail Breakdown'}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {isHindi ? 'सभी एक्टिव बैंक लेज़र एवं कैश बैलेंस की वास्तविक स्थिति' : 'Live balance breakdown across all bank and cash ledgers'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowCashBankModal(false)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg hover:bg-[var(--hover-surface)] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Total Summary Banner */}
            <div className="hv-pill-blue border-b p-4 flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider">
                  {isHindi ? 'कुल कैश एवं बैंक बैलेंस' : 'Total Net Cash & Bank Balance'}
                </span>
                <div className="text-2xl font-black tracking-tight tabular-nums">
                  {formatCurrency(summary.cashAndBankBalance, currency)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {perms.canReconcileBank && (
                  <button
                    onClick={() => {
                      setShowCashBankModal(false);
                      onNavigateTab('reconciliation');
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-md cursor-pointer"
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'बैंक रिकॉन्सिलेशन' : 'Bank Reconciliation'}</span>
                  </button>
                )}
                {canAccessTab(effectiveRole, 'ledger') && (
                  <button
                    onClick={() => {
                      setShowCashBankModal(false);
                      onNavigateTab('ledger');
                    }}
                    className="px-3 py-1.5 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-xl text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'खाता बही (Ledger)' : 'Chart of Accounts'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Account List Table */}
            <div className="p-4 max-h-[350px] overflow-y-auto space-y-2">
              {cashBankAccounts.length === 0 ? (
                <div className="text-center py-8 text-[var(--text-muted)] text-xs">
                  {isHindi ? 'कोई कैश या बैंक खाता उपलब्ध नहीं है।' : 'No Cash or Bank accounts found.'}
                </div>
              ) : (
                cashBankAccounts.map(({ account, balance, debit, credit }) => (
                  <div 
                    key={account.id}
                    className="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-blue-500 rounded-xl p-3 flex items-center justify-between transition"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg hv-pill-blue border flex items-center justify-center font-bold text-xs">
                        {account.code.slice(0, 4)}
                      </div>
                      <div>
                        <div className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                          <span>{account.name}</span>
                          <span className="text-[10px] hv-pill-slate border px-2 py-0.5 rounded-md font-mono">
                            {account.subCategory || 'Cash & Bank'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-3 mt-0.5 tabular-nums">
                          <span>Opening: {formatCurrency(account.openingBalance, currency)}</span>
                          <span>Dr: {formatCurrency(debit, currency)}</span>
                          <span>Cr: {formatCurrency(credit, currency)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className={`font-extrabold text-base tabular-nums ${balance >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {formatCurrency(Math.abs(balance), currency)} {balance >= 0 ? 'Dr' : 'Cr'}
                      </div>
                      <button
                        onClick={() => {
                          setShowCashBankModal(false);
                          onNavigateTab('ledger', account.id);
                        }}
                        className="text-[10px] text-indigo-500 hover:underline font-semibold cursor-pointer"
                      >
                        {isHindi ? 'लेज़र विवरण देखें →' : 'View Ledger →'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 bg-[var(--bg-elevated)] border-t border-[var(--border-primary)] text-right">
              <button
                onClick={() => setShowCashBankModal(false)}
                className="px-4 py-2 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-xl text-xs font-semibold transition cursor-pointer"
              >
                {isHindi ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
