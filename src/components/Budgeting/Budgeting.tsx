import React, { useState } from 'react';
import { 
  PiggyBank, 
  Plus, 
  Search, 
  Filter, 
  AlertTriangle, 
  TrendingUp, 
  TrendingDown, 
  CheckCircle2, 
  Edit3, 
  Trash2, 
  ChevronLeft, 
  ChevronRight, 
  Calendar, 
  DollarSign, 
  ArrowUpRight, 
  FileText, 
  BarChart2, 
  Info,
  CreditCard
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Legend, 
  Cell,
  PieChart,
  Pie
} from 'recharts';
import { AppData, CategoryBudget, Account, UserRole } from '../../types';
import { formatCurrency } from '../../utils/storage';
import {
  getMonthlyLedgerActualExpense,
  getLedgerBudgetVarianceSummary,
} from '../../utils/accounting';
import { BudgetFormModal } from './BudgetFormModal';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import { ModuleHeaderBar } from '../Common/ModuleHeaderBar';

interface BudgetingProps {
  data: AppData;
  isHindi: boolean;
  onSaveBudget: (budget: CategoryBudget) => void;
  onDeleteBudget: (budgetId: string) => void;
  onOpenQuickModal: (type: 'payment' | 'journal') => void;
  onNavigateTab: (tab: any, accountId?: string) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
}

export const Budgeting: React.FC<BudgetingProps> = ({
  data,
  isHindi,
  onSaveBudget,
  onDeleteBudget,
  onOpenQuickModal,
  onNavigateTab,
  activeUserRole,
  permissions
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const currency = data.company.currency;
  const budgets = data.budgets || [];

  // Selected Period State (Default to 2026-07)
  const [selectedMonth, setSelectedMonth] = useState<string>('2026-07');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OVER_BUDGET' | 'NEAR_LIMIT' | 'WITHIN_BUDGET'>('ALL');
  const [showCharts, setShowCharts] = useState<boolean>(false);

  // Modal State
  const [showModal, setShowModal] = useState<boolean>(false);
  const [budgetToEdit, setBudgetToEdit] = useState<CategoryBudget | null>(null);
  const [defaultAccountId, setDefaultAccountId] = useState<string | undefined>(undefined);
  const [confirmDeleteBudget, setConfirmDeleteBudget] = useState<{ id: string; name: string } | null>(null);

  // Month Navigator Handlers
  const handlePrevMonth = () => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const date = new Date(year, month - 2, 1);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    setSelectedMonth(`${y}-${m}`);
  };

  const handleNextMonth = () => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const date = new Date(year, month, 1);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    setSelectedMonth(`${y}-${m}`);
  };

  // Helper: Calculate live actual spent for an account in selectedMonth from accounting.ts GL engine
  const getActualSpentForAccount = (accountId: string): number =>
    getMonthlyLedgerActualExpense(data, accountId, selectedMonth);

  // Process Budget Items with live Budget vs. Actual Variance (₹ & %) from accounting.ts
  const budgetItemsProcessed = budgets.map((b) => {
    const variance = getLedgerBudgetVarianceSummary(data, b, selectedMonth);
    const actualSpent = variance.actualExpense;
    const remaining = variance.varianceAmount;
    const percentUsed = variance.utilizationPercent;

    let status: 'WITHIN_BUDGET' | 'NEAR_LIMIT' | 'OVER_BUDGET' = 'WITHIN_BUDGET';
    if (variance.status === 'EXCEEDED') status = 'OVER_BUDGET';
    else if (variance.status === 'WARNING') status = 'NEAR_LIMIT';

    return {
      ...b,
      actualSpent,
      remaining,
      percentUsed,
      variancePercent: variance.variancePercent,
      status
    };
  });

  // Calculate Overall Totals
  const totalBudgetLimit = budgetItemsProcessed.reduce((acc, curr) => acc + curr.monthlyLimit, 0);
  const totalActualSpent = budgetItemsProcessed.reduce((acc, curr) => acc + curr.actualSpent, 0);
  const totalRemaining = totalBudgetLimit - totalActualSpent;
  const overallPercent = totalBudgetLimit > 0 ? (totalActualSpent / totalBudgetLimit) * 100 : 0;

  const overBudgetCount = budgetItemsProcessed.filter((b) => b.status === 'OVER_BUDGET').length;
  const nearLimitCount = budgetItemsProcessed.filter((b) => b.status === 'NEAR_LIMIT').length;

  // Filtered Budget Items
  const filteredBudgets = budgetItemsProcessed.filter((b) => {
    const matchesSearch = 
      b.accountName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (b.notes && b.notes.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesStatus = statusFilter === 'ALL' || b.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  // Chart Data Preparation
  const chartData = budgetItemsProcessed.map((b) => ({
    name: b.accountName.length > 15 ? b.accountName.substring(0, 15) + '...' : b.accountName,
    fullName: b.accountName,
    budget: b.monthlyLimit,
    spent: b.actualSpent,
    status: b.status
  }));

  const pieChartData = budgetItemsProcessed
    .filter((b) => b.actualSpent > 0)
    .map((b) => ({
      name: b.accountName,
      value: b.actualSpent
    }));

  const PIE_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#8b5cf6'];

  // Unbudgeted Expense Accounts
  const budgetedAccountIds = new Set(budgets.map((b) => b.accountId));
  const unbudgetedExpenseAccounts = data.accounts.filter(
    (a) => a.category === 'EXPENSE' && !budgetedAccountIds.has(a.id)
  );

  // Form Open Helpers
  const handleOpenAddModal = (accId?: string) => {
    setBudgetToEdit(null);
    setDefaultAccountId(accId);
    setShowModal(true);
  };

  const handleOpenEditModal = (budget: CategoryBudget) => {
    setBudgetToEdit(budget);
    setDefaultAccountId(undefined);
    setShowModal(true);
  };

  // Format month title nicely (e.g., "July 2026")
  const formatMonthDisplay = (monthStr: string) => {
    const [year, m] = monthStr.split('-').map(Number);
    const date = new Date(year, m - 1, 1);
    return date.toLocaleString(isHindi ? 'hi-IN' : 'en-US', { month: 'long', year: 'numeric' });
  };

  const budgetActiveFilterCount =
    (searchQuery.trim() ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (showCharts ? 1 : 0);

  return (
    <div className="w-full space-y-3 pb-8 text-[var(--text-primary)]">
      <ModuleHeaderBar
        title={isHindi ? 'मासिक बजट (Budgeting)' : 'Monthly Budgeting'}
        badge={`${formatMonthDisplay(selectedMonth)} · ${budgets.length} Limits`}
        isHindi={isHindi}
        activeFilterCount={budgetActiveFilterCount}
        headerRightExtra={
          <div className="flex items-center bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-lg p-0.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1 hover:bg-[var(--hover-surface)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              title={isHindi ? 'पिछला महीना' : 'Previous Month'}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono text-[11px] font-bold text-[var(--text-primary)] whitespace-nowrap">
              {selectedMonth}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1 hover:bg-[var(--hover-surface)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              title={isHindi ? 'अगला महीना' : 'Next Month'}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        }
        primaryActions={
          perms.canCreateEditVouchers ? (
            <button
              type="button"
              onClick={() => handleOpenAddModal()}
              className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isHindi ? 'नया बजट' : 'Set Limit'}</span>
            </button>
          ) : undefined
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">
                {isHindi ? 'खोजें' : 'Search Budgets'}
              </label>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isHindi ? 'बजट खाता या टिप्पणी खोजें...' : 'Search budget accounts or notes...'}
                className="w-full hv-input text-xs rounded-lg px-2.5 py-1.5 border border-[var(--border-subtle)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">
                {isHindi ? 'बजट स्थिति' : 'Budget Status'}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'ALL', label: isHindi ? 'सभी' : 'All' },
                  { id: 'OVER_BUDGET', label: isHindi ? 'ओवर बजट' : 'Over Budget' },
                  { id: 'NEAR_LIMIT', label: isHindi ? 'सीमा के पास (>75%)' : 'Near Limit (>75%)' },
                  { id: 'WITHIN_BUDGET', label: isHindi ? 'सामान्य (<75%)' : 'Within Limit' }
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id as any)}
                    className={`text-[11px] px-2.5 py-1.5 rounded-lg font-bold border transition cursor-pointer ${
                      statusFilter === st.id
                        ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500 shadow-sm'
                        : 'hv-elevated text-[var(--text-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-primary)] space-y-1.5">
              <button
                type="button"
                onClick={() => setShowCharts((v) => !v)}
                className={`w-full px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer ${
                  showCharts ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500' : 'hv-elevated text-[var(--text-primary)] border-[var(--border-subtle)]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'बजट तुलना चार्ट्स' : 'Analytics Charts'}</span>
                </span>
                <span className="text-[10px] opacity-80">{showCharts ? 'Hide' : 'Show'}</span>
              </button>

              {(searchQuery.trim() || statusFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('ALL');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg hv-pill-rose border text-xs font-bold cursor-pointer"
                >
                  {isHindi ? 'फ़िल्टर रीसेट करें' : 'Reset Filters'}
                </button>
              )}
            </div>
          </div>
        }
      />

      {/* Slim 1-Row Budget KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="truncate">{isHindi ? 'निर्धारित बजट' : 'Budgeted Limit'}</span>
            <PiggyBank className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          </div>
          <p className="text-sm sm:text-base font-mono font-bold text-slate-900 dark:text-white mt-0.5 tabular-nums truncate">
            {formatCurrency(totalBudgetLimit, currency)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setShowCharts((v) => !v)}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="truncate">{isHindi ? 'वास्तविक खर्च' : 'Actual Spent'}</span>
            <DollarSign className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <p className="text-sm sm:text-base font-mono font-bold text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums truncate">
            {formatCurrency(totalActualSpent, currency)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(totalRemaining >= 0 ? 'WITHIN_BUDGET' : 'OVER_BUDGET')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="truncate">{totalRemaining >= 0 ? (isHindi ? 'शेष बजट' : 'Remaining') : (isHindi ? 'अतिरिक्त खर्च' : 'Over Budget')}</span>
            {totalRemaining >= 0 ? <TrendingDown className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" /> : <TrendingUp className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />}
          </div>
          <p className={`text-sm sm:text-base font-mono font-bold mt-0.5 tabular-nums truncate ${totalRemaining >= 0 ? 'text-sky-700 dark:text-sky-300' : 'text-rose-700 dark:text-rose-300'}`}>
            {formatCurrency(Math.abs(totalRemaining), currency)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(overBudgetCount > 0 ? 'OVER_BUDGET' : nearLimitCount > 0 ? 'NEAR_LIMIT' : 'ALL')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="truncate">{isHindi ? 'उपयोग दर' : 'Utilization'}</span>
            <span className={`text-[10px] font-bold shrink-0 ${overBudgetCount > 0 ? 'text-rose-700 dark:text-rose-300' : nearLimitCount > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
              {overBudgetCount > 0 ? `${overBudgetCount} Over` : nearLimitCount > 0 ? `${nearLimitCount} Near` : 'Healthy'}
            </span>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-sm sm:text-base font-mono font-bold tabular-nums text-slate-900 dark:text-white">{overallPercent.toFixed(1)}%</span>
            <div className="flex-1 bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  overallPercent > 100 ? 'bg-rose-500' : overallPercent >= 75 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, overallPercent)}%` }}
              />
            </div>
          </div>
        </button>
      </div>

      {/* Active filter indicator */}
      {(searchQuery.trim() || statusFilter !== 'ALL') && (
        <div className="hv-surface border border-[var(--border-primary)] px-3 py-1.5 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--text-secondary)]">
            Showing <strong>{filteredBudgets.length}</strong> of {budgets.length} budgets
            {statusFilter !== 'ALL' ? ` · ${statusFilter.replace('_', ' ')}` : ''}
            {searchQuery ? ` · "${searchQuery}"` : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('ALL');
            }}
            className="text-indigo-500 font-bold hover:underline cursor-pointer"
          >
            {isHindi ? 'रीसेट' : 'Reset'}
          </button>
        </div>
      )}

      {/* Visual Analytics Charts Section (Collapsed by default; toggle in View & Options) */}
      {showCharts && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Main Bar Chart: Budget vs Actual */}
        <div className="lg:col-span-2 bg-[var(--bg-surface)] rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 p-4 shadow-md space-y-3">
          <div className="flex items-center justify-between pb-3">
            <div>
              <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-indigo-500" />
                <span>{isHindi ? 'बजट सीमा बनाम वास्तविक खर्च तुलना' : 'Budget Limit vs. Actual Spent Comparison'}</span>
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi ? 'प्रत्येक खर्च खाते के लिए दृश्य प्रगति' : 'Visual comparison per budgeted account category'}
              </p>
            </div>
            <span className="text-xs font-mono hv-pill-indigo border px-2.5 py-1 rounded-lg font-bold">
              {selectedMonth}
            </span>
          </div>

          <div className="h-64 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" opacity={0.65} />
                <XAxis 
                  dataKey="name" 
                  stroke="var(--chart-axis)" 
                  fontSize={11} 
                  tickLine={false} 
                  angle={-15} 
                  textAnchor="end"
                />
                <YAxis stroke="var(--chart-axis)" fontSize={11} tickLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', borderRadius: '12px', color: 'var(--text-primary)' }}
                  formatter={(value: any) => [formatCurrency(Number(value), currency), '']}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                <Bar dataKey="budget" name={isHindi ? 'बजट सीमा (Budget Limit)' : 'Budget Limit'} fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="spent" name={isHindi ? 'वास्तविक खर्च (Actual Spent)' : 'Actual Spent'} radius={[4, 4, 0, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell 
                      key={`cell-${index}`} 
                      fill={
                        entry.status === 'OVER_BUDGET' 
                          ? '#f43f5e' 
                          : entry.status === 'NEAR_LIMIT' 
                          ? '#f59e0b' 
                          : '#10b981'
                      } 
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Expense Distribution Pie Chart */}
        <div className="bg-[var(--bg-surface)] rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 p-4 shadow-md space-y-3 flex flex-col">
          <div className="pb-3">
            <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
              <PieChart className="w-4 h-4 text-emerald-500" />
              <span>{isHindi ? 'खर्च वितरण (Spending Share)' : 'Expense Distribution Share'}</span>
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {isHindi ? 'कुल खर्च का श्रेणी-वार वितरण' : 'Breakdown of actual monthly spending'}
            </p>
          </div>

          <div className="flex-1 flex items-center justify-center min-h-[200px]">
            {pieChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie
                    data={pieChartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {pieChartData.map((entry, index) => (
                      <Cell key={`pie-cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', borderRadius: '12px', color: 'var(--text-primary)' }}
                    formatter={(value: any) => [formatCurrency(Number(value), currency), 'Spent']}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-center py-8 text-[var(--text-muted)] text-xs">
                <Info className="w-6 h-6 mx-auto mb-2 text-[var(--text-muted)]" />
                <p>{isHindi ? 'इस माह के लिए कोई खर्च दर्ज नहीं है।' : 'No actual expenses recorded for this month.'}</p>
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Budget Categories Grid Display */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base text-[var(--text-primary)] flex items-center gap-2">
            <PiggyBank className="w-5 h-5 text-indigo-500" />
            <span>{isHindi ? 'निर्धारित बजट सीमा सूची' : 'Budgeted Expense Categories'}</span>
            <span className="text-xs font-normal text-[var(--text-muted)] font-mono">({filteredBudgets.length})</span>
          </h3>
        </div>

        {filteredBudgets.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredBudgets.map((item) => {
              const isOver = item.status === 'OVER_BUDGET';
              const isNear = item.status === 'NEAR_LIMIT';

              return (
                <div
                  key={item.id}
                  className={`bg-white dark:bg-slate-900 rounded-xl border p-4 shadow-xs transition space-y-3 flex flex-col justify-between min-w-0 overflow-hidden ${
                    isOver
                      ? 'border-rose-400 dark:border-rose-500/60'
                      : isNear
                      ? 'border-amber-400 dark:border-amber-500/50'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500'
                  }`}
                >
                  {/* Card Header (clickable to open ledger) */}
                  <button
                    type="button"
                    onClick={() => onNavigateTab('ledger', item.accountId)}
                    className="w-full text-left cursor-pointer group space-y-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/60">
                            {item.category}
                          </span>
                          <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-300 group-hover:underline mt-1.5 leading-snug truncate">
                            {item.accountName}
                          </h4>
                        </div>

                        {/* Status Badge */}
                        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 flex items-center gap-1 ${
                          isOver
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-700/60'
                            : isNear
                            ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60'
                            : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                        }`}>
                          {isOver && <AlertTriangle className="w-3 h-3" />}
                          {isNear && <Info className="w-3 h-3" />}
                          {!isOver && !isNear && <CheckCircle2 className="w-3 h-3" />}
                          <span>
                            {isOver
                              ? (isHindi ? 'ओवर बजट' : 'OVER BUDGET')
                              : isNear
                              ? (isHindi ? 'सीमा के पास' : 'NEAR LIMIT')
                              : (isHindi ? 'सामान्य' : 'WITHIN LIMIT')}
                          </span>
                        </span>
                      </div>

                      {item.notes && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 italic mt-1.5 line-clamp-2">
                          "{item.notes}"
                        </p>
                      )}
                    </div>

                    {/* Amounts & Numbers */}
                    <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-200/80 dark:divide-slate-700 p-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs pb-1.5">
                        <span className="text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'वास्तविक खर्च:' : 'Actual Spent:'}</span>
                        <span className={`font-mono font-bold tabular-nums shrink-0 ${isOver ? 'text-rose-700 dark:text-rose-300' : 'text-slate-900 dark:text-white'}`}>
                          {formatCurrency(item.actualSpent, currency)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs py-1.5">
                        <span className="text-slate-600 dark:text-slate-300 truncate">{isHindi ? 'मासिक बजट सीमा:' : 'Monthly Limit:'}</span>
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums shrink-0">
                          {formatCurrency(item.monthlyLimit, currency)}
                        </span>
                      </div>

                      <div className="pt-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 dark:text-slate-300 truncate">
                          {item.remaining >= 0 ? (isHindi ? 'बजट अंतर (Variance):' : 'Variance (Remaining):') : (isHindi ? 'अतिरिक्त खर्च (Overrun):' : 'Overrun Variance:')}
                        </span>
                        <span className={`font-mono font-bold tabular-nums shrink-0 ${item.remaining >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                          {item.remaining < 0 ? '+' : '-'}{formatCurrency(Math.abs(item.remaining), currency)} ({item.variancePercent >= 0 ? '+' : ''}{item.variancePercent.toFixed(1)}%)
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar Visualization */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-300 font-medium">{isHindi ? 'उपयोग:' : 'Utilization:'}</span>
                        <span className={`font-mono font-bold tabular-nums ${
                          isOver ? 'text-rose-700 dark:text-rose-300' : isNear ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
                        }`}>
                          {item.percentUsed.toFixed(1)}%
                        </span>
                      </div>

                      <div className="w-full bg-slate-200 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden p-0.5">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isOver
                              ? 'bg-rose-500'
                              : isNear
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, item.percentUsed)}%` }}
                        ></div>
                      </div>

                      {isOver && (
                        <p className="text-[10px] text-rose-700 dark:text-rose-300 font-semibold mt-1 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>
                            {isHindi
                              ? `सावधानी: इस खाते पर बजट सीमा ${formatCurrency(Math.abs(item.remaining), currency)} से अधिक हो गई है!`
                              : `Alert: Limit exceeded by ${formatCurrency(Math.abs(item.remaining), currency)}!`}
                          </span>
                        </p>
                      )}
                    </div>
                  </button>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-2.5 gap-2">
                    <div className="flex items-center gap-1">
                      {perms.canCreateEditVouchers && (
                        <button
                          onClick={() => handleOpenEditModal(item)}
                          className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-300 rounded-lg transition cursor-pointer"
                          title={isHindi ? 'बजट संपादित करें' : 'Edit Budget Limit'}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}
                      {perms.canDeleteRecords && (
                        <button
                          onClick={() => setConfirmDeleteBudget({ id: item.id, name: item.accountName })}
                          className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-300 rounded-lg transition cursor-pointer"
                          title={isHindi ? 'बजट हटाएँ' : 'Delete Budget'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onNavigateTab('ledger', item.accountId)}
                        className="text-[11px] text-indigo-700 dark:text-indigo-300 font-semibold flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <span>{isHindi ? 'लेज़र' : 'Ledger'}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>

                      {perms.canCreateEditVouchers && (
                        <button
                          onClick={() => onOpenQuickModal('payment')}
                          className="text-[11px] bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 text-slate-900 dark:text-white hover:text-white px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold transition cursor-pointer"
                        >
                          {isHindi ? '+ खर्च दर्ज करें' : '+ Record Expense'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
            <PiggyBank className="w-10 h-10 text-slate-400 dark:text-slate-500 mx-auto" />
            <h4 className="font-bold text-slate-900 dark:text-white text-sm">
              {isHindi ? 'कोई बजट सीमा नहीं मिली' : 'No Budget Limits Found'}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {isHindi
                ? 'अपने व्यवसाय के खर्चों पर नियंत्रण रखने के लिए खर्च खातों के लिए मासिक सीमा निर्धारित करें।'
                : 'Set monthly budget limits for your expense accounts to stay in control of business costs.'}
            </p>
            {perms.canCreateEditVouchers && (
              <button
                onClick={() => handleOpenAddModal()}
                className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-4 py-2 rounded-xl shadow-lg shadow-indigo-600/30 transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isHindi ? 'बजट सीमा बनाएँ' : 'Create Budget Limit'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Unbudgeted Expense Accounts Quick Section */}
      {unbudgetedExpenseAccounts.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between pb-2.5">
            <div>
              <h4 className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>{isHindi ? 'बिना बजट वाले खर्च खाते' : 'Expense Accounts Without Budget Limits'}</span>
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isHindi ? 'नीचे दिए गए खातों के लिए त्वरित 1-क्लिक में बजट सीमा जोड़ें:' : 'Set budget limits for these accounts with 1-click:'}
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {unbudgetedExpenseAccounts.length} {isHindi ? 'खाते' : 'accounts'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-3">
            {unbudgetedExpenseAccounts.map((acc) => {
              const spent = getActualSpentForAccount(acc.id);
              return (
                <div
                  key={acc.id}
                  className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 rounded-xl flex items-center justify-between gap-2 text-xs hover:border-indigo-400 dark:hover:border-indigo-500 transition min-w-0 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onNavigateTab('ledger', acc.id)}
                    className="text-left min-w-0 flex-1 cursor-pointer group"
                  >
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono block truncate">{acc.code}</span>
                    <span className="font-bold text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-300 group-hover:underline block truncate">{acc.name}</span>
                    <span className="text-[10px] text-indigo-700 dark:text-indigo-300 font-mono tabular-nums truncate block">
                      Spent: {formatCurrency(spent, currency)}
                    </span>
                  </button>
                  {perms.canCreateEditVouchers && (
                    <button
                      onClick={() => handleOpenAddModal(acc.id)}
                      className="flex items-center gap-1 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/60 hover:bg-indigo-600 hover:text-white text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{isHindi ? 'बजट तय करें' : 'Set Budget'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Budget Form Modal */}
      {showModal && (
        <BudgetFormModal
          data={data}
          isHindi={isHindi}
          budgetToEdit={budgetToEdit}
          defaultAccountId={defaultAccountId}
          selectedMonth={selectedMonth}
          actualSpentForAccount={getActualSpentForAccount}
          onSaveBudget={onSaveBudget}
          onClose={() => setShowModal(false)}
        />
      )}

      {/* Inline Delete Budget Confirmation Modal */}
      {confirmDeleteBudget && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-500/50 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-700/60 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">
                  {isHindi ? 'बजट सीमा हटाने की पुष्टि' : 'Delete Budget Limit?'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{confirmDeleteBudget.name}</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isHindi
                ? `क्या आप वाकई "${confirmDeleteBudget.name}" की मासिक बजट सीमा हटाना चाहते हैं?`
                : `Are you sure you want to remove the monthly budget limit for "${confirmDeleteBudget.name}"?`}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBudget(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-semibold rounded-xl text-xs transition cursor-pointer"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteBudget(confirmDeleteBudget.id);
                  setConfirmDeleteBudget(null);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-bold rounded-xl text-xs transition shadow-lg shadow-rose-600/30 cursor-pointer"
              >
                {isHindi ? 'हाँ, डिलीट करें' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
