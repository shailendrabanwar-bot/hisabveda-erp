import React, { useState, useMemo } from 'react';
import { 
  Users, 
  UserPlus, 
  FileText, 
  DollarSign, 
  Calendar, 
  CheckCircle2, 
  Search, 
  Plus, 
  Printer, 
  Eye, 
  Edit, 
  Building2, 
  ShieldCheck, 
  Briefcase, 
  ArrowRight,
  TrendingUp,
  CreditCard,
  X,
  FileCheck2,
  Trash2,
  Landmark,
  BookCheck
} from 'lucide-react';
import { AppData, Employee, PayrollRecord, Voucher, UserRole } from '../../types';
import { SalarySlipModal } from './SalarySlipModal';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import { isBankLedger, isCashLedger } from '../../utils/accounting';
import { calculateIndianStatutoryPayroll } from '../../utils/enterpriseErpHelpers';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';
import { RowActionsMenu, RowActionItem } from '../Common/RowActionsMenu';

export interface PayrollBatchSaveOptions {
  postVoucher: boolean;
  settlementMode: 'PAYABLE' | 'BANK' | 'CASH';
  settlementAccountId?: string;
}

interface PayrollManagementProps {
  data: AppData;
  isHindi: boolean;
  currency: string;
  onSaveEmployee: (employee: Employee) => void;
  onDeleteEmployee?: (empId: string) => void;
  onSavePayrollBatch: (payrolls: PayrollRecord[], options: PayrollBatchSaveOptions) => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
}

export const PayrollManagement: React.FC<PayrollManagementProps> = ({
  data,
  isHindi,
  currency,
  onSaveEmployee,
  onDeleteEmployee,
  onSavePayrollBatch,
  activeUserRole,
  permissions
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const [activeTab, setActiveTab] = useState<'EMPLOYEES' | 'PROCESSING' | 'SLIPS'>('PROCESSING');
  const [selectedMonth, setSelectedMonth] = useState<string>('2026-07');
  const [searchQuery, setSearchQuery] = useState<string>('');
  
  // Modals
  const [showAddEmpModal, setShowAddEmpModal] = useState<boolean>(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [selectedSlipPayroll, setSelectedSlipPayroll] = useState<PayrollRecord | null>(null);
  const [detailEmp, setDetailEmp] = useState<Employee | null>(null);
  const [drillVoucherNo, setDrillVoucherNo] = useState<string | null>(null);

  const employees = data.employees || [];
  const payrolls = data.payrolls || [];

  // Employee Form State
  const [empName, setEmpName] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [empDesignation, setEmpDesignation] = useState('');
  const [empDepartment, setEmpDepartment] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPan, setEmpPan] = useState('');
  const [empAadhaar, setEmpAadhaar] = useState('');
  const [empBankName, setEmpBankName] = useState('');
  const [empAccountNo, setEmpAccountNo] = useState('');
  const [empIfsc, setEmpIfsc] = useState('');
  const [empBasic, setEmpBasic] = useState<number>(0);
  const [empHra, setEmpHra] = useState<number>(0);
  const [empConveyance, setEmpConveyance] = useState<number>(0);
  const [empSpecial, setEmpSpecial] = useState<number>(0);
  const [empPf, setEmpPf] = useState<number>(0);
  const [empEsi, setEmpEsi] = useState<number>(0);
  const [empTds, setEmpTds] = useState<number>(0);

  const handleOpenAddEmp = (emp?: Employee) => {
    if (emp) {
      setEditingEmp(emp);
      setEmpName(emp.name);
      setEmpCode(emp.employeeCode);
      setEmpDesignation(emp.designation);
      setEmpDepartment(emp.department);
      setEmpPhone(emp.phone || '');
      setEmpEmail(emp.email || '');
      setEmpPan(emp.pan || '');
      setEmpAadhaar(emp.aadhaar || '');
      setEmpBankName(emp.bankName || '');
      setEmpAccountNo(emp.bankAccountNo || '');
      setEmpIfsc(emp.ifscCode || '');
      setEmpBasic(emp.basicSalary || 0);
      setEmpHra(emp.hra || 0);
      setEmpConveyance(emp.conveyanceAllowance || 0);
      setEmpSpecial(emp.specialAllowance || 0);
      setEmpPf(emp.pfDeduction || 0);
      setEmpEsi(emp.esiDeduction || 0);
      setEmpTds(emp.tdsDeduction || 0);
    } else {
      setEditingEmp(null);
      setEmpName('');
      setEmpCode('');
      setEmpDesignation('');
      setEmpDepartment('');
      setEmpPhone('');
      setEmpEmail('');
      setEmpPan('');
      setEmpAadhaar('');
      setEmpBankName('');
      setEmpAccountNo('');
      setEmpIfsc('');
      setEmpBasic(0);
      setEmpHra(0);
      setEmpConveyance(0);
      setEmpSpecial(0);
      setEmpPf(0);
      setEmpEsi(0);
      setEmpTds(0);
    }
    setShowAddEmpModal(true);
  };

  const handleSaveEmployeeForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empName.trim()) return;

    const newEmp: Employee = {
      id: editingEmp ? editingEmp.id : `emp_${Date.now()}`,
      employeeCode: empCode || `EMP-${Date.now()}`,
      name: empName.trim(),
      designation: empDesignation || 'Staff Member',
      department: empDepartment,
      joiningDate: editingEmp ? editingEmp.joiningDate : new Date().toISOString().split('T')[0],
      phone: empPhone,
      email: empEmail,
      pan: empPan,
      aadhaar: empAadhaar,
      bankAccountNo: empAccountNo,
      bankName: empBankName,
      ifscCode: empIfsc,
      basicSalary: Number(empBasic) || 0,
      hra: Number(empHra) || 0,
      conveyanceAllowance: Number(empConveyance) || 0,
      specialAllowance: Number(empSpecial) || 0,
      pfDeduction: Number(empPf) || 0,
      esiDeduction: Number(empEsi) || 0,
      tdsDeduction: Number(empTds) || 0,
      status: 'ACTIVE'
    };

    onSaveEmployee(newEmp);
    setShowAddEmpModal(false);
  };

  // Filtered employees
  const filteredEmployees = useMemo(() => {
    return employees.filter(e => 
      e.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.employeeCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.department.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [employees, searchQuery]);

  // Filtered payrolls
  const filteredPayrolls = useMemo(() => {
    return payrolls.filter(p => 
      p.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.payrollMonth.includes(searchQuery)
    );
  }, [payrolls, searchQuery]);

  // Statutory Auto-Deduction & Accounting Settlement Controls
  const [applyAutoPf12, setApplyAutoPf12] = useState<boolean>(true);
  const [capPfAt15k, setCapPfAt15k] = useState<boolean>(false);
  const [applyAutoEsic, setApplyAutoEsic] = useState<boolean>(true);
  const [applyAutoPt, setApplyAutoPt] = useState<boolean>(true);

  const bankLedgers = useMemo(() => (data.accounts || []).filter(isBankLedger), [data.accounts]);
  const cashLedgers = useMemo(() => (data.accounts || []).filter(isCashLedger), [data.accounts]);

  const [settlementMode, setSettlementMode] = useState<'PAYABLE' | 'BANK' | 'CASH'>(() =>
    bankLedgers.length > 0 ? 'BANK' : cashLedgers.length > 0 ? 'CASH' : 'PAYABLE'
  );
  const [settlementAccountId, setSettlementAccountId] = useState<string>(
    () => bankLedgers[0]?.id || cashLedgers[0]?.id || ''
  );

  // Monthly Processing Batch Setup (per-employee editable Working Days, LOP Leave, Advance, TDS)
  const [draftPayrolls, setDraftPayrolls] = useState<{
    [empId: string]: {
      workingDays: number;
      leaveDays: number;
      overtimeHours: number;
      advanceDeduction: number;
      tdsOverride?: number;
    };
  }>({});

  const monthPayrolls = useMemo(() => {
    const settlementAcc =
      settlementMode === 'PAYABLE'
        ? undefined
        : (data.accounts || []).find((a) => a.id === settlementAccountId);

    return employees
      .filter((e) => e.status === 'ACTIVE')
      .map((emp) => {
        const existing = payrolls.find(
          (p) => p.employeeId === emp.id && p.payrollMonth === selectedMonth
        );
        const draft = draftPayrolls[emp.id];
        if (existing && !draft) return existing;

        const workingDays = draft?.workingDays ?? existing?.workingDays ?? 26;
        const leaveDays = draft?.leaveDays ?? existing?.leaveDays ?? 0;
        const overtimeHours = draft?.overtimeHours ?? existing?.overtimeHours ?? 0;
        const advanceDeduction =
          draft?.advanceDeduction ?? existing?.advanceDeduction ?? 0;
        const tdsOverride =
          draft?.tdsOverride !== undefined
            ? draft.tdsOverride
            : existing?.tdsDeduction ?? emp.tdsDeduction;

        const overtimePay = Math.round(
          ((emp.basicSalary || 0) / 240) * 1.5 * overtimeHours
        );

        const calc = calculateIndianStatutoryPayroll({
          employee: emp,
          payrollMonth: selectedMonth,
          workingDays,
          unpaidLeaveDays: leaveDays,
          overtimeHours,
          overtimePay,
          advanceDeduction,
          tdsOverride,
          applyAutoPf12,
          capPfAt15k,
          applyAutoEsic,
          applyAutoPt,
        });

        return {
          id: existing?.id || `pay_${emp.id}_${selectedMonth}`,
          payrollMonth: selectedMonth,
          employeeId: emp.id,
          employeeName: emp.name,
          employeeCode: emp.employeeCode,
          designation: emp.designation,
          department: emp.department,
          workingDays: calc.workingDays,
          presentDays: calc.presentDays,
          leaveDays: calc.leaveDays,
          overtimeHours,
          overtimePay: calc.overtimePay,
          basicSalary: calc.earnedBasic,
          hra: calc.earnedHra,
          conveyanceAllowance: calc.earnedConveyance,
          specialAllowance: calc.earnedSpecial,
          grossSalary: calc.grossSalary,
          pfDeduction: calc.pfDeduction,
          pfEmployerContribution: calc.pfEmployerContribution,
          esiDeduction: calc.esiDeduction,
          esicEmployerContribution: calc.esicEmployerContribution,
          professionalTax: calc.professionalTax,
          tdsDeduction: calc.tdsDeduction,
          advanceDeduction: calc.advanceDeduction,
          leaveDeduction: calc.leaveDeduction,
          otherDeductions: calc.advanceDeduction,
          totalDeductions: calc.totalDeductions,
          netSalary: calc.netSalary,
          paymentStatus: settlementMode === 'PAYABLE' ? ('PENDING' as const) : ('PAID' as const),
          paymentDate: existing?.paymentDate || new Date().toISOString().split('T')[0],
          paymentMode:
            settlementMode === 'CASH'
              ? 'CASH'
              : settlementMode === 'BANK'
              ? 'BANK_TRANSFER'
              : 'ACCRUED_PAYABLE',
          settlementMode,
          settlementAccountId: settlementAcc?.id,
          postedVoucherId: existing?.postedVoucherId,
          postedVoucherNo: existing?.postedVoucherNo,
          paymentVoucherId: existing?.paymentVoucherId,
          paymentVoucherNo: existing?.paymentVoucherNo,
        } satisfies PayrollRecord;
      });
  }, [
    employees,
    payrolls,
    selectedMonth,
    draftPayrolls,
    applyAutoPf12,
    capPfAt15k,
    applyAutoEsic,
    applyAutoPt,
    settlementMode,
    settlementAccountId,
    data.accounts,
  ]);

  const totalMonthlyPayout = monthPayrolls.reduce((sum, p) => sum + p.netSalary, 0);
  const totalMonthlyStatutory = monthPayrolls.reduce(
    (sum, p) => sum + p.pfDeduction + p.esiDeduction + (p.professionalTax || 0) + p.tdsDeduction,
    0
  );
  const totalMonthlyAdvance = monthPayrolls.reduce((sum, p) => sum + (p.advanceDeduction || 0), 0);
  const monthPostedCount = monthPayrolls.filter((p) => Boolean(p.postedVoucherId || p.voucherId)).length;

  const handleSettlementModeChange = (mode: 'PAYABLE' | 'BANK' | 'CASH') => {
    setSettlementMode(mode);
    if (mode === 'BANK') {
      setSettlementAccountId(bankLedgers[0]?.id || '');
    } else if (mode === 'CASH') {
      setSettlementAccountId(cashLedgers[0]?.id || '');
    } else {
      setSettlementAccountId('');
    }
  };

  const handleSaveDraftOnly = () => {
    if (monthPayrolls.length === 0) return;
    onSavePayrollBatch(monthPayrolls, {
      postVoucher: false,
      settlementMode,
      settlementAccountId: settlementMode === 'PAYABLE' ? undefined : settlementAccountId,
    });
    setActiveTab('SLIPS');
  };

  const handleExecutePayrollBatch = () => {
    if (monthPayrolls.length === 0) return;
    onSavePayrollBatch(monthPayrolls, {
      postVoucher: true,
      settlementMode,
      settlementAccountId: settlementMode === 'PAYABLE' ? undefined : settlementAccountId,
    });
    setActiveTab('SLIPS');
  };

  const totalMonthlyGross = monthPayrolls.reduce((sum, p) => sum + p.grossSalary, 0);
  const totalMonthlyPfEsi = monthPayrolls.reduce((sum, p) => sum + p.pfDeduction + p.esiDeduction, 0);
  const totalMonthlyPtTds = monthPayrolls.reduce((sum, p) => sum + (p.professionalTax || 0) + p.tdsDeduction, 0);
  const totalSlipsGross = filteredPayrolls.reduce((sum, p) => sum + p.grossSalary, 0);
  const totalSlipsDeductions = filteredPayrolls.reduce((sum, p) => sum + p.totalDeductions, 0);
  const totalSlipsNet = filteredPayrolls.reduce((sum, p) => sum + p.netSalary, 0);

  const payrollTabs: ModuleHeaderTab[] = [
    { id: 'PROCESSING', label: isHindi ? 'मासिक पेरोल' : 'Monthly Payroll', icon: Calendar, badge: monthPayrolls.length },
    { id: 'SLIPS', label: isHindi ? 'सैलरी स्लिप्स' : 'Salary Slips', icon: FileCheck2, badge: filteredPayrolls.length },
    { id: 'EMPLOYEES', label: isHindi ? 'कर्मचारी सूची' : 'Employees', icon: Users, badge: employees.length },
  ];

  const payrollActiveOptionCount =
    (searchQuery.trim() ? 1 : 0) +
    (!applyAutoPf12 || !applyAutoEsic || !applyAutoPt || capPfAt15k ? 1 : 0);

  return (
    <div className="w-full space-y-3 pb-8">
      <ModuleHeaderBar
        title={isHindi ? 'पेरोल एवं वेतन' : 'Payroll & Salary'}
        badge={`${selectedMonth} · ${monthPostedCount}/${monthPayrolls.length} Posted`}
        tabs={payrollTabs}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as 'EMPLOYEES' | 'PROCESSING' | 'SLIPS')}
        isHindi={isHindi}
        activeFilterCount={payrollActiveOptionCount}
        headerRightExtra={
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-xs rounded-lg px-2 py-1 outline-none border border-slate-200 dark:border-slate-700"
          />
        }
        primaryActions={
          perms.canManagePayroll ? (
            <div className="flex items-center gap-1.5">
              {activeTab === 'PROCESSING' ? (
                <>
                  <button
                    type="button"
                    onClick={handleSaveDraftOnly}
                    className="px-2.5 py-1.5 hv-elevated hover:bg-[var(--hover-surface)] text-[var(--text-primary)] font-bold text-xs rounded-lg border border-[var(--border-subtle)] transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isHindi ? 'ड्राफ्ट' : 'Draft'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExecutePayrollBatch}
                    className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <BookCheck className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'पोस्ट पेरोल' : 'Post Payroll'}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleOpenAddEmp()}
                  className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{isHindi ? '+ कर्मचारी' : '+ Employee'}</span>
                </button>
              )}
            </div>
          ) : undefined
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">
                {isHindi ? 'कर्मचारी / स्लिप खोजें' : 'Search Employee / Slips'}
              </label>
              <input
                type="text"
                placeholder={isHindi ? 'नाम, कोड या विभाग खोजें...' : 'Search name, code, department...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full hv-input text-xs rounded-lg px-2.5 py-1.5 outline-none border border-[var(--border-subtle)]"
              />
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[var(--border-primary)]">
              <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">
                {isHindi ? 'भुगतान खाता (Settlement)' : 'Settlement Ledger'}
              </label>
              <select
                value={settlementMode}
                onChange={(e) => handleSettlementModeChange(e.target.value as 'PAYABLE' | 'BANK' | 'CASH')}
                className="w-full hv-input text-xs font-bold rounded-lg px-2.5 py-1.5 outline-none border border-[var(--border-subtle)]"
              >
                <option value="BANK">{isHindi ? 'बैंक से भुगतान (Bank)' : 'Bank Account Payout'}</option>
                <option value="CASH">{isHindi ? 'नकद भुगतान (Cash)' : 'Cash Payout'}</option>
                <option value="PAYABLE">{isHindi ? 'देय वेतन बकाया (Payable)' : 'Accrue in Salary Payable'}</option>
              </select>
              {settlementMode !== 'PAYABLE' && (
                <select
                  value={settlementAccountId}
                  onChange={(e) => setSettlementAccountId(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-lg px-2.5 py-1.5 outline-none"
                >
                  {(settlementMode === 'CASH' ? cashLedgers : bankLedgers).map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      [{acc.code}] {acc.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[var(--border-primary)]">
              <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">
                {isHindi ? 'स्वचालित भारतीय कटौती' : 'Statutory Deductions'}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex items-center gap-1.5 cursor-pointer text-[var(--text-primary)] select-none">
                  <input type="checkbox" checked={applyAutoPf12} onChange={(e) => setApplyAutoPf12(e.target.checked)} className="accent-indigo-500" />
                  <span>PF 12%</span>
                </label>
                {applyAutoPf12 && (
                  <label className="flex items-center gap-1.5 cursor-pointer text-[var(--text-secondary)] select-none">
                    <input type="checkbox" checked={capPfAt15k} onChange={(e) => setCapPfAt15k(e.target.checked)} className="accent-indigo-500" />
                    <span>PF ₹15k Cap</span>
                  </label>
                )}
                <label className="flex items-center gap-1.5 cursor-pointer text-[var(--text-primary)] select-none">
                  <input type="checkbox" checked={applyAutoEsic} onChange={(e) => setApplyAutoEsic(e.target.checked)} className="accent-emerald-500" />
                  <span>ESIC ≤₹21k</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer text-[var(--text-primary)] select-none">
                  <input type="checkbox" checked={applyAutoPt} onChange={(e) => setApplyAutoPt(e.target.checked)} className="accent-amber-500" />
                  <span>Prof. Tax</span>
                </label>
              </div>
            </div>

            {perms.canManagePayroll && (
              <div className="pt-2 border-t border-[var(--border-primary)]">
                <button
                  type="button"
                  onClick={() => handleOpenAddEmp()}
                  className="w-full px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{isHindi ? '+ नया कर्मचारी जोड़ें' : '+ Add New Employee'}</span>
                </button>
              </div>
            )}
          </div>
        }
      />

      {/* Slim 1-Row Payroll KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('EMPLOYEES')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="truncate">{isHindi ? 'सक्रिय कर्मचारी' : 'Active Payroll Staff'}</span>
            <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          </div>
          <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 truncate">
            {monthPayrolls.length} <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">/ {employees.length} Total</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('PROCESSING')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="truncate">{isHindi ? 'कुल ग्रॉस वेतन' : 'Earned Gross Payroll'}</span>
            <DollarSign className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
          </div>
          <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 truncate">
            ₹{totalMonthlyGross.toLocaleString('en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('PROCESSING')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-rose-400 dark:hover:border-rose-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="truncate">{isHindi ? 'वैधानिक व एडवांस कटौती' : 'Statutory & Advance'}</span>
            <ShieldCheck className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
          </div>
          <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-0.5 truncate">
            -₹{(totalMonthlyStatutory + totalMonthlyAdvance).toLocaleString('en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('SLIPS')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="truncate">{isHindi ? 'शुद्ध वेतन देय' : 'Total Net Payout'}</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-0.5 truncate">
            ₹{totalMonthlyPayout.toLocaleString('en-IN')}
          </div>
        </button>
      </div>

      {/* TAB 1: MONTHLY PROCESSING */}
      {activeTab === 'PROCESSING' && (
        <div className="space-y-2.5">
          {/* Compact settlement status line */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-1.5 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Landmark className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {isHindi ? 'भुगतान:' : 'Settle:'} <strong className="text-slate-900 dark:text-white">{settlementMode}</strong>
                {settlementMode !== 'PAYABLE' && settlementAccountId
                  ? ` (${(data.accounts || []).find(a => a.id === settlementAccountId)?.name || ''})`
                  : ''}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                · {[applyAutoPf12 && 'PF 12%', applyAutoEsic && 'ESIC', applyAutoPt && 'PT'].filter(Boolean).join(', ') || 'Manual'}
              </span>
            </div>
            {monthPostedCount > 0 && (
              <span className="text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60 px-2 py-0.5 rounded-md">
                {isHindi ? `${monthPostedCount} पोस्टेड` : `${monthPostedCount} Posted to Accounts`}
              </span>
            )}
          </div>

          {/* Table */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto max-h-[65vh] shadow-xs">
              <table className="w-full text-left border-collapse text-xs min-w-[900px]">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <tr className="text-slate-700 dark:text-slate-300 font-bold uppercase text-[11px]">
                    <th className="p-3">Employee</th>
                    <th className="p-3 text-center">Working / LOP Days</th>
                    <th className="p-3 text-right">Earned Gross</th>
                    <th className="p-3 text-right">PF (12%) + ESIC</th>
                    <th className="p-3 text-right">PT + TDS</th>
                    <th className="p-3 text-right">Advance Ded.</th>
                    <th className="p-3 text-right font-extrabold text-emerald-700 dark:text-emerald-300">Net Salary</th>
                    <th className="p-3 text-right">{isHindi ? 'कार्रवाई' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 text-slate-900 dark:text-slate-100">
                  {monthPayrolls.map((pay) => {
                    const draft = draftPayrolls[pay.employeeId];
                    const curWorkingDays = draft?.workingDays ?? pay.workingDays ?? 26;
                    const curLeaveDays = draft?.leaveDays ?? pay.leaveDays ?? 0;
                    const curAdvance = draft?.advanceDeduction ?? pay.advanceDeduction ?? 0;
                    const curTds = draft?.tdsOverride ?? pay.tdsDeduction ?? 0;
                    const updateDraft = (patch: Partial<NonNullable<typeof draft>>) => {
                      setDraftPayrolls((prev) => ({
                        ...prev,
                        [pay.employeeId]: {
                          workingDays: prev[pay.employeeId]?.workingDays ?? curWorkingDays,
                          leaveDays: prev[pay.employeeId]?.leaveDays ?? curLeaveDays,
                          overtimeHours: prev[pay.employeeId]?.overtimeHours ?? pay.overtimeHours ?? 0,
                          advanceDeduction: prev[pay.employeeId]?.advanceDeduction ?? curAdvance,
                          tdsOverride: prev[pay.employeeId]?.tdsOverride ?? curTds,
                          ...patch,
                        },
                      }));
                    };
                    const empObj = employees.find((e) => e.id === pay.employeeId);

                    return (
                      <tr key={pay.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 font-mono transition-colors">
                        <td className="p-3 font-sans">
                          <button
                            type="button"
                            onClick={() => empObj ? setDetailEmp(empObj) : setSelectedSlipPayroll(pay)}
                            className="text-left group cursor-pointer"
                          >
                            <strong className="text-slate-900 dark:text-white group-hover:text-indigo-700 dark:group-hover:text-indigo-300 group-hover:underline block font-bold">
                              {pay.employeeName}
                            </strong>
                            <span className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold block">
                              {pay.employeeCode} • {pay.designation}
                            </span>
                          </button>
                          {(pay.postedVoucherNo || pay.paymentVoucherNo) && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] font-mono font-semibold">
                              {pay.postedVoucherNo && (
                                <button
                                  type="button"
                                  onClick={() => setDrillVoucherNo(pay.postedVoucherNo!)}
                                  className="text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                >
                                  GL: {pay.postedVoucherNo}
                                </button>
                              )}
                              {pay.paymentVoucherNo && (
                                <button
                                  type="button"
                                  onClick={() => setDrillVoucherNo(pay.paymentVoucherNo!)}
                                  className="text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                                >
                                  • {pay.paymentVoucherNo}
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="p-3 text-center font-sans">
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              min="1"
                              max="31"
                              disabled={!perms.canManagePayroll}
                              value={curWorkingDays}
                              onChange={(e) =>
                                updateDraft({
                                  workingDays: Math.max(1, Math.min(31, parseInt(e.target.value, 10) || 26)),
                                })
                              }
                              title="Working Days"
                              className="w-12 hv-input text-center font-bold rounded px-1 py-1 outline-none disabled:opacity-60"
                            />
                            <span className="text-[10px] text-[var(--text-secondary)] font-semibold">LOP:</span>
                            <input
                              type="number"
                              min="0"
                              max={curWorkingDays}
                              step="0.5"
                              disabled={!perms.canManagePayroll}
                              value={curLeaveDays}
                              onChange={(e) =>
                                updateDraft({
                                  leaveDays: Math.max(0, Math.min(curWorkingDays, Number(e.target.value) || 0)),
                                })
                              }
                              title="Unpaid Leave / LOP Days"
                              className="w-12 bg-slate-50 dark:bg-slate-800 border border-amber-400/70 dark:border-amber-500/50 text-center font-bold text-amber-800 dark:text-amber-300 rounded px-1 py-1 outline-none disabled:opacity-60"
                            />
                          </div>
                          {(pay.leaveDeduction || 0) > 0 && (
                            <span className="text-[10px] text-amber-800 dark:text-amber-300 block mt-0.5 font-mono font-semibold">
                              -{currency} {(pay.leaveDeduction || 0).toLocaleString('en-IN')} LOP
                            </span>
                          )}
                        </td>

                        <td className="p-3 text-right font-bold text-slate-900 dark:text-white">
                          ₹{pay.grossSalary.toLocaleString('en-IN')}
                        </td>

                        <td className="p-3 text-right">
                          <div className="font-bold text-rose-700 dark:text-rose-300">
                            -₹{(pay.pfDeduction + pay.esiDeduction).toLocaleString('en-IN')}
                          </div>
                          <div className="text-[10px] text-slate-600 dark:text-slate-400">
                            PF: ₹{pay.pfDeduction.toLocaleString('en-IN')} | ESI: ₹{pay.esiDeduction.toLocaleString('en-IN')}
                          </div>
                          {(pay.esicEmployerContribution || 0) > 0 && (
                            <div className="text-[10px] text-indigo-700 dark:text-indigo-300 font-semibold">
                              Er ESIC (3.25%): ₹{(pay.esicEmployerContribution || 0).toLocaleString('en-IN')}
                            </div>
                          )}
                        </td>

                        <td className="p-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <span className="text-[10px] text-slate-600 dark:text-slate-400">PT: ₹{pay.professionalTax || 0}</span>
                            <span className="text-slate-400 dark:text-slate-600">|</span>
                            <span className="text-[10px] text-slate-600 dark:text-slate-400">TDS:</span>
                            <input
                              type="number"
                              min="0"
                              disabled={!perms.canManagePayroll}
                              value={curTds || ''}
                              placeholder="0"
                              onChange={(e) =>
                                updateDraft({ tdsOverride: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-16 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-right font-bold text-rose-700 dark:text-rose-300 rounded px-1.5 py-0.5 outline-none"
                            />
                          </div>
                        </td>

                        <td className="p-3 text-right">
                          <input
                            type="number"
                            min="0"
                            disabled={!perms.canManagePayroll}
                            value={curAdvance || ''}
                            placeholder="0"
                            onChange={(e) =>
                              updateDraft({ advanceDeduction: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="w-20 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-right font-bold text-rose-700 dark:text-rose-300 rounded px-2 py-1 outline-none disabled:opacity-60"
                          />
                        </td>

                        <td className="p-3 text-right font-extrabold text-emerald-700 dark:text-emerald-300 text-sm">
                          ₹{pay.netSalary.toLocaleString('en-IN')}
                        </td>

                        <td className="p-3 text-right font-sans whitespace-nowrap">
                          {perms.canExportData ? (
                            <RowActionsMenu
                              label={isHindi ? 'एक्शन' : 'Actions'}
                              items={[
                                {
                                  id: 'view-slip',
                                  label: isHindi ? 'सैलरी स्लिप देखें / प्रिंट' : 'View / Print Salary Slip',
                                  icon: <Printer className="w-3.5 h-3.5" />,
                                  variant: 'primary',
                                  onClick: () => setSelectedSlipPayroll(pay),
                                },
                                {
                                  id: 'voucher',
                                  label: isHindi ? `वाउचर देखें (${pay.postedVoucherNo})` : `View Voucher (${pay.postedVoucherNo})`,
                                  icon: <BookCheck className="w-3.5 h-3.5" />,
                                  hidden: !pay.postedVoucherNo,
                                  onClick: () => {
                                    if (pay.postedVoucherNo) setDrillVoucherNo(pay.postedVoucherNo);
                                  },
                                },
                                {
                                  id: 'pay-voucher',
                                  label: isHindi ? `पेमेंट वाउचर (${pay.paymentVoucherNo})` : `Payment Voucher (${pay.paymentVoucherNo})`,
                                  icon: <CreditCard className="w-3.5 h-3.5" />,
                                  variant: 'success',
                                  hidden: !pay.paymentVoucherNo,
                                  onClick: () => {
                                    if (pay.paymentVoucherNo) setDrillVoucherNo(pay.paymentVoucherNo);
                                  },
                                },
                              ] as RowActionItem[]}
                            />
                          ) : (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {monthPayrolls.length > 0 && (
                  <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 font-mono font-extrabold text-xs">
                    <tr>
                      <td className="p-3 font-sans text-slate-900 dark:text-white uppercase" colSpan={2}>
                        {isHindi ? 'मासिक पेरोल योग' : 'Monthly Payroll Total'} ({monthPayrolls.length})
                      </td>
                      <td className="p-3 text-right text-slate-900 dark:text-white">₹{totalMonthlyGross.toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right text-rose-700 dark:text-rose-300">-₹{totalMonthlyPfEsi.toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right text-rose-700 dark:text-rose-300">-₹{totalMonthlyPtTds.toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right text-rose-700 dark:text-rose-300">-₹{totalMonthlyAdvance.toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right text-emerald-700 dark:text-emerald-300 text-sm">₹{totalMonthlyPayout.toLocaleString('en-IN')}</td>
                      <td className="p-3"></td>
                    </tr>
                  </tfoot>
                )}
              </table>
          </div>
        </div>
      )}

      {/* TAB 2: SALARY SLIPS & HISTORY */}
      {activeTab === 'SLIPS' && (
        <div className="space-y-3">
          {searchQuery.trim() && (
            <div className="hv-surface border border-[var(--border-primary)] px-3 py-1.5 rounded-xl flex items-center justify-between text-xs">
              <span>Filtering slips by <strong>&ldquo;{searchQuery}&rdquo;</strong> ({filteredPayrolls.length})</span>
              <button type="button" onClick={() => setSearchQuery('')} className="text-indigo-500 font-bold cursor-pointer">Reset</button>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto max-h-[65vh] shadow-xs">
              <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <tr className="text-slate-700 dark:text-slate-300 font-bold uppercase text-[11px]">
                    <th className="p-3">Month</th>
                    <th className="p-3">Employee Name</th>
                    <th className="p-3">Code</th>
                    <th className="p-3">GL Ref</th>
                    <th className="p-3 text-right">Gross Salary</th>
                    <th className="p-3 text-right">Deductions</th>
                    <th className="p-3 text-right">Net Payable</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-right">{isHindi ? 'कार्रवाई' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 text-slate-900 dark:text-slate-100 font-mono">
                  {filteredPayrolls.length > 0 ? (
                    filteredPayrolls.map((p) => {
                      const empObj = employees.find((e) => e.id === p.employeeId);
                      return (
                      <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                        <td className="p-3 font-bold text-indigo-700 dark:text-indigo-300">{p.payrollMonth}</td>
                        <td className="p-3 font-sans font-bold text-slate-900 dark:text-white">
                          <button
                            type="button"
                            onClick={() => empObj ? setDetailEmp(empObj) : setSelectedSlipPayroll(p)}
                            className="text-left hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline cursor-pointer"
                          >
                            <div>{p.employeeName}</div>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">{p.designation}</span>
                          </button>
                        </td>
                        <td className="p-3 text-slate-600 dark:text-slate-300">{p.employeeCode}</td>
                        <td className="p-3 text-[11px]">
                          {p.postedVoucherNo || p.paymentVoucherNo ? (
                            <div className="font-semibold space-y-0.5">
                              {p.postedVoucherNo && (
                                <button
                                  type="button"
                                  onClick={() => setDrillVoucherNo(p.postedVoucherNo!)}
                                  className="block text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                >
                                  {p.postedVoucherNo}
                                </button>
                              )}
                              {p.paymentVoucherNo && (
                                <button
                                  type="button"
                                  onClick={() => setDrillVoucherNo(p.paymentVoucherNo!)}
                                  className="block text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                                >
                                  {p.paymentVoucherNo}
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400 font-sans">Draft Only</span>
                          )}
                        </td>
                        <td className="p-3 text-right font-bold text-slate-900 dark:text-white">₹{p.grossSalary.toLocaleString('en-IN')}</td>
                        <td className="p-3 text-right text-rose-700 dark:text-rose-300 font-semibold">-₹{p.totalDeductions.toLocaleString('en-IN')}</td>
                        <td className="p-3 text-right font-extrabold text-emerald-700 dark:text-emerald-300">
                          <button
                            type="button"
                            onClick={() => setSelectedSlipPayroll(p)}
                            className="hover:underline cursor-pointer"
                          >
                            ₹{p.netSalary.toLocaleString('en-IN')}
                          </button>
                        </td>
                        <td className="p-3 text-center font-sans">
                          <span className={`border text-[10px] font-bold px-2 py-0.5 rounded ${
                            p.paymentStatus === 'PAID'
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60'
                          }`}>
                            {p.paymentStatus}
                          </span>
                        </td>
                        <td className="p-3 text-right font-sans whitespace-nowrap">
                          {perms.canExportData ? (
                            <RowActionsMenu
                              label={isHindi ? 'एक्शन' : 'Actions'}
                              items={[
                                {
                                  id: 'print-slip',
                                  label: isHindi ? 'सैलरी स्लिप प्रिंट करें' : 'Print Salary Slip',
                                  icon: <Printer className="w-3.5 h-3.5" />,
                                  variant: 'primary',
                                  onClick: () => setSelectedSlipPayroll(p),
                                },
                                {
                                  id: 'posted-voucher',
                                  label: isHindi ? `GL वाउचर (${p.postedVoucherNo})` : `View GL Voucher (${p.postedVoucherNo})`,
                                  icon: <BookCheck className="w-3.5 h-3.5" />,
                                  hidden: !p.postedVoucherNo,
                                  onClick: () => {
                                    if (p.postedVoucherNo) setDrillVoucherNo(p.postedVoucherNo);
                                  },
                                },
                                {
                                  id: 'payment-voucher',
                                  label: isHindi ? `पेमेंट वाउचर (${p.paymentVoucherNo})` : `Payment Voucher (${p.paymentVoucherNo})`,
                                  icon: <CreditCard className="w-3.5 h-3.5" />,
                                  variant: 'success',
                                  hidden: !p.paymentVoucherNo,
                                  onClick: () => {
                                    if (p.paymentVoucherNo) setDrillVoucherNo(p.paymentVoucherNo);
                                  },
                                },
                              ] as RowActionItem[]}
                            />
                          ) : (
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );})
                  ) : (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-500 dark:text-slate-400 font-sans">
                        No processed payroll slips found for selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
                {filteredPayrolls.length > 0 && (
                  <tfoot className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 font-mono font-extrabold text-xs">
                    <tr>
                      <td className="p-3 font-sans text-slate-900 dark:text-white uppercase" colSpan={4}>
                        {isHindi ? 'कुल स्लिप्स योग' : 'Total Salary Slips'} ({filteredPayrolls.length})
                      </td>
                      <td className="p-3 text-right text-slate-900 dark:text-white">₹{totalSlipsGross.toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right text-rose-700 dark:text-rose-300">-₹{totalSlipsDeductions.toLocaleString('en-IN')}</td>
                      <td className="p-3 text-right text-emerald-700 dark:text-emerald-300">₹{totalSlipsNet.toLocaleString('en-IN')}</td>
                      <td className="p-3" colSpan={2}></td>
                    </tr>
                  </tfoot>
                )}
              </table>
          </div>
        </div>
      )}

      {/* TAB 3: EMPLOYEES DIRECTORY */}
      {activeTab === 'EMPLOYEES' && (
        <div className="space-y-3">
          {searchQuery.trim() && (
            <div className="hv-surface border border-[var(--border-primary)] px-3 py-1.5 rounded-xl flex items-center justify-between text-xs">
              <span>Filtering staff by <strong>&ldquo;{searchQuery}&rdquo;</strong> ({filteredEmployees.length})</span>
              <button type="button" onClick={() => setSearchQuery('')} className="text-indigo-500 font-bold cursor-pointer">Reset</button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredEmployees.map((emp) => (
              <div
                key={emp.id}
                onClick={() => setDetailEmp(emp)}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 p-5 space-y-4 shadow-xs transition cursor-pointer min-w-0 overflow-hidden"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">{emp.name}</h4>
                    <p className="text-xs text-indigo-700 dark:text-indigo-300 font-mono font-semibold truncate">{emp.employeeCode} • {emp.designation}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{emp.department || 'General'}</p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {perms.canManagePayroll && (
                      <button
                        type="button"
                        onClick={() => handleOpenAddEmp(emp)}
                        className="p-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition cursor-pointer"
                        title={isHindi ? 'कर्मचारी विवरण बदलें' : 'Edit Employee'}
                      >
                        <Edit className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                      </button>
                    )}

                    {onDeleteEmployee && perms.canDeleteRecords && (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteEmployee(emp.id);
                        }}
                        className="p-1.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-lg transition cursor-pointer"
                        title={isHindi ? 'कर्मचारी हटाएँ' : 'Delete Employee'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 rounded-xl grid grid-cols-2 gap-2 text-[11px]">
                  <div className="min-w-0">
                    <span className="text-slate-500 dark:text-slate-400 block font-semibold truncate">Basic Pay:</span>
                    <strong className="text-slate-900 dark:text-white font-mono truncate block">₹{emp.basicSalary.toLocaleString('en-IN')}</strong>
                  </div>

                  <div className="min-w-0">
                    <span className="text-slate-500 dark:text-slate-400 block font-semibold truncate">HRA Allowance:</span>
                    <strong className="text-slate-900 dark:text-white font-mono truncate block">₹{emp.hra.toLocaleString('en-IN')}</strong>
                  </div>

                  <div className="min-w-0">
                    <span className="text-slate-500 dark:text-slate-400 block font-semibold truncate">PAN Number:</span>
                    <strong className="text-indigo-700 dark:text-indigo-300 font-mono truncate block">{emp.pan || 'N/A'}</strong>
                  </div>

                  <div className="min-w-0">
                    <span className="text-slate-500 dark:text-slate-400 block font-semibold truncate">Aadhaar Number:</span>
                    <strong className="text-amber-800 dark:text-amber-300 font-mono truncate block">{emp.aadhaar || 'N/A'}</strong>
                  </div>

                  <div className="min-w-0">
                    <span className="text-slate-500 dark:text-slate-400 block font-semibold truncate">Bank Account:</span>
                    <strong className="text-slate-700 dark:text-slate-200 font-mono truncate block">{emp.bankAccountNo ? '••••' + emp.bankAccountNo.slice(-4) : 'N/A'}</strong>
                  </div>

                  <div className="min-w-0">
                    <span className="text-slate-500 dark:text-slate-400 block font-semibold truncate">PF Deduction:</span>
                    <strong className="text-rose-700 dark:text-rose-300 font-mono truncate block">₹{emp.pfDeduction.toLocaleString('en-IN')}</strong>
                  </div>
                </div>
                <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 flex items-center justify-between pt-1">
                  <span>{payrolls.filter((p) => p.employeeId === emp.id).length} Salary Slips</span>
                  <span className="inline-flex items-center gap-1">
                    {isHindi ? 'प्रोफ़ाइल व इतिहास देखें' : 'View Profile & Slips'}
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add / Edit Employee Modal */}
      {showAddEmpModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            <div className="bg-slate-50 dark:bg-slate-900 px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>{editingEmp ? (isHindi ? 'कर्मचारी विवरण बदलें (Edit Employee)' : 'Edit Employee Details') : (isHindi ? 'नया कर्मचारी मास्टर जोड़ें (Add Employee)' : 'Add New Employee Master')}</span>
              </h3>

              <button onClick={() => setShowAddEmpModal(false)} className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 transition cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployeeForm} className="p-4 sm:p-6 space-y-5 text-xs overflow-y-auto flex-1 text-slate-900 dark:text-slate-100">
              {/* Section 1: Basic & Position Info */}
              <div>
                <h4 className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider mb-2 pb-1 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span>1. Employee Information (कर्मचारी प्राथमिक जानकारी)</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1 font-bold">Full Employee Name *</label>
                    <input
                      type="text"
                      required
                      value={empName}
                      onChange={(e) => setEmpName(e.target.value)}
                      placeholder="e.g. Ramesh Kumar"
                      className="w-full hv-input rounded-xl px-3 py-2 outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[var(--text-secondary)] mb-1 font-bold">Employee Code</label>
                    <input
                      type="text"
                      value={empCode}
                      onChange={(e) => setEmpCode(e.target.value)}
                      placeholder="Auto / e.g. EMP-001"
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-indigo-700 dark:text-indigo-300 font-mono font-bold outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">Designation</label>
                    <input
                      type="text"
                      value={empDesignation}
                      onChange={(e) => setEmpDesignation(e.target.value)}
                      placeholder="e.g. Senior Accountant"
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">Department</label>
                    <select
                      value={empDepartment}
                      onChange={(e) => setEmpDepartment(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 outline-none"
                    >
                      <option value="">-- Select Department --</option>
                      <option value="Finance & Accounts">Finance & Accounts</option>
                      <option value="Sales & Marketing">Sales & Marketing</option>
                      <option value="Operations & Billing">Operations & Billing</option>
                      <option value="Human Resources">Human Resources</option>
                      <option value="Administration">Administration</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: Bank & Identification */}
              <div>
                <h4 className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider mb-2 pb-1 border-b border-slate-200 dark:border-slate-800">
                  2. Bank & ID Registration (बैंक व पहचान संख्या)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">Bank Name & IFSC Code</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Bank Name"
                        value={empBankName}
                        onChange={(e) => setEmpBankName(e.target.value)}
                        className="w-1/2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-2 outline-none"
                      />
                      <input
                        type="text"
                        placeholder="IFSC Code"
                        value={empIfsc}
                        onChange={(e) => setEmpIfsc(e.target.value.toUpperCase())}
                        className="w-1/2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-2 text-indigo-700 dark:text-indigo-300 font-mono outline-none uppercase"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">Bank Account Number</label>
                    <input
                      type="text"
                      placeholder="Account Number"
                      value={empAccountNo}
                      onChange={(e) => setEmpAccountNo(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">PAN Number (पैन कार्ड)</label>
                    <input
                      type="text"
                      value={empPan}
                      onChange={(e) => setEmpPan(e.target.value.toUpperCase())}
                      placeholder="e.g. ABCDE1234F"
                      maxLength={10}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-indigo-700 dark:text-indigo-300 font-mono font-bold outline-none uppercase placeholder:normal-case"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-bold">Aadhaar Number (आधार नंबर)</label>
                    <input
                      type="text"
                      value={empAadhaar}
                      onChange={(e) => setEmpAadhaar(e.target.value)}
                      placeholder="e.g. 1234 5678 9012"
                      maxLength={14}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-amber-800 dark:text-amber-300 font-mono font-bold outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Earnings Breakdown (Fully Customizable) */}
              <div className="bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-3.5 rounded-xl space-y-3">
                <div className="flex items-center justify-between border-b border-emerald-200 dark:border-emerald-800/60 pb-1.5">
                  <h4 className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>3. Earnings Structure / भत्ते व कमाई (Full Options)</span>
                  </h4>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                    Gross: ₹{(empBasic + empHra + empConveyance + empSpecial).toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-900 dark:text-slate-100 mb-1 font-bold">Basic Monthly Salary (बेसिक वेतन) ₹ *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={empBasic || ''}
                      placeholder="0"
                      onChange={(e) => setEmpBasic(Number(e.target.value))}
                      className="w-full bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-600/60 rounded-xl px-3 py-2 text-emerald-700 dark:text-emerald-300 font-mono font-bold outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-900 dark:text-slate-100 mb-1 font-bold">HRA Allowance (घर का किराया भत्ता) ₹</label>
                    <input
                      type="number"
                      min="0"
                      value={empHra || ''}
                      onChange={(e) => setEmpHra(Number(e.target.value))}
                      placeholder="0"
                      className="w-full bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-600/60 rounded-xl px-3 py-2 text-emerald-700 dark:text-emerald-300 font-mono font-bold outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-900 dark:text-slate-100 mb-1 font-bold">Conveyance Allowance (यात्रा भत्ता) ₹</label>
                    <input
                      type="number"
                      min="0"
                      value={empConveyance || ''}
                      onChange={(e) => setEmpConveyance(Number(e.target.value))}
                      placeholder="0"
                      className="w-full bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-600/60 rounded-xl px-3 py-2 text-emerald-700 dark:text-emerald-300 font-mono font-bold outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-900 dark:text-slate-100 mb-1 font-bold">Special / Other Allowance (विशेष भत्ता) ₹</label>
                    <input
                      type="number"
                      min="0"
                      value={empSpecial || ''}
                      onChange={(e) => setEmpSpecial(Number(e.target.value))}
                      placeholder="0"
                      className="w-full bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-600/60 rounded-xl px-3 py-2 text-emerald-700 dark:text-emerald-300 font-mono font-bold outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Deductions Breakdown (Fully Customizable - TDS, PF, ESI) */}
              <div className="bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 p-3.5 rounded-xl space-y-3">
                <div className="flex items-center justify-between border-b border-rose-200 dark:border-rose-800/60 pb-1.5">
                  <h4 className="text-xs font-extrabold text-rose-700 dark:text-rose-300 uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>4. Deductions Structure / कटौती विवरण (0 if No Deduction)</span>
                  </h4>
                  <span className="text-[10px] text-rose-700 dark:text-rose-300 font-mono font-bold">
                    Total Deductions: ₹{(empPf + empEsi + empTds).toLocaleString('en-IN')}
                  </span>
                </div>

                <p className="text-[10px] text-slate-600 dark:text-slate-300 italic">
                  नोट: यदि आप कर्मचारी से TDS, PF या ESI नहीं काटना चाहते हैं, तो मान 0 रखें। बिना किसी कटौती के पूरा बेसिक वेतन पे किया जा सकता है।
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-900 dark:text-slate-100 mb-1 font-bold">PF Deduction (पीएफ कटौती) ₹</label>
                    <input
                      type="number"
                      min="0"
                      value={empPf || ''}
                      onChange={(e) => setEmpPf(Number(e.target.value))}
                      placeholder="0"
                      className="w-full bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-600/60 rounded-xl px-3 py-2 text-rose-700 dark:text-rose-300 font-mono font-bold outline-none focus:border-rose-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-900 dark:text-slate-100 mb-1 font-bold">ESI Deduction (ईएसआई कटौती) ₹</label>
                    <input
                      type="number"
                      min="0"
                      value={empEsi || ''}
                      onChange={(e) => setEmpEsi(Number(e.target.value))}
                      placeholder="0"
                      className="w-full bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-600/60 rounded-xl px-3 py-2 text-rose-700 dark:text-rose-300 font-mono font-bold outline-none focus:border-rose-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-900 dark:text-slate-100 mb-1 font-bold">TDS / Income Tax Deduction ₹</label>
                    <input
                      type="number"
                      min="0"
                      value={empTds || ''}
                      onChange={(e) => setEmpTds(Number(e.target.value))}
                      placeholder="0"
                      className="w-full bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-600/60 rounded-xl px-3 py-2 text-rose-700 dark:text-rose-300 font-mono font-bold outline-none focus:border-rose-500"
                    />
                  </div>
                </div>
              </div>

              {/* Calculated Summary Bar */}
              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-600 dark:text-slate-300 text-[10px] block font-bold uppercase">Resulting Monthly Net Salary</span>
                  <span className="text-emerald-700 dark:text-emerald-300 font-mono font-extrabold text-base">
                    ₹{((empBasic + empHra + empConveyance + empSpecial) - (empPf + empEsi + empTds)).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="text-right text-[10px] text-slate-600 dark:text-slate-300">
                  <span>Gross: ₹{(empBasic + empHra + empConveyance + empSpecial).toLocaleString('en-IN')}</span>
                  <span className="mx-1 text-slate-400">|</span>
                  <span className="text-rose-700 dark:text-rose-300 font-semibold">Deductions: ₹{(empPf + empEsi + empTds).toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddEmpModal(false)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-bold rounded-xl transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold rounded-xl shadow-lg transition cursor-pointer"
                >
                  Save Employee Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Salary Slip Print Modal */}
      {selectedSlipPayroll && (
        <SalarySlipModal
          company={data.company}
          payroll={selectedSlipPayroll}
          employee={employees.find(e => e.id === selectedSlipPayroll.employeeId)}
          isHindi={isHindi}
          currency={currency}
          onClose={() => setSelectedSlipPayroll(null)}
        />
      )}

      {/* Employee Profile & Salary History Drilldown Modal */}
      {detailEmp && (() => {
        const empHistory = payrolls
          .filter((p) => p.employeeId === detailEmp.id)
          .sort((a, b) => b.payrollMonth.localeCompare(a.payrollMonth));
        const grossFixed = (detailEmp.basicSalary || 0) + (detailEmp.hra || 0) + (detailEmp.conveyanceAllowance || 0) + (detailEmp.specialAllowance || 0);
        const dedFixed = (detailEmp.pfDeduction || 0) + (detailEmp.esiDeduction || 0) + (detailEmp.tdsDeduction || 0);
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden my-auto">
              <div className="bg-slate-50 dark:bg-slate-900 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">{detailEmp.name}</h3>
                  <p className="text-[11px] font-mono text-indigo-700 dark:text-indigo-300 truncate">
                    {detailEmp.employeeCode} • {detailEmp.designation} {detailEmp.department ? `• ${detailEmp.department}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {perms.canManagePayroll && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailEmp;
                        setDetailEmp(null);
                        handleOpenAddEmp(target);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailEmp(null)}
                    className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block truncate">Fixed Gross</span>
                    <strong className="font-mono text-slate-900 dark:text-white truncate block">₹{grossFixed.toLocaleString('en-IN')}</strong>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block truncate">Fixed Deductions</span>
                    <strong className="font-mono text-rose-700 dark:text-rose-300 truncate block">-₹{dedFixed.toLocaleString('en-IN')}</strong>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block truncate">Est. Net Pay</span>
                    <strong className="font-mono text-emerald-700 dark:text-emerald-300 truncate block">₹{(grossFixed - dedFixed).toLocaleString('en-IN')}</strong>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block truncate">Bank / IFSC</span>
                    <strong className="font-mono text-slate-700 dark:text-slate-200 truncate block">{detailEmp.bankName || 'N/A'}</strong>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                  <div><span className="text-slate-500 dark:text-slate-400">PAN:</span> <strong className="font-mono text-indigo-700 dark:text-indigo-300">{detailEmp.pan || 'N/A'}</strong></div>
                  <div><span className="text-slate-500 dark:text-slate-400">Aadhaar:</span> <strong className="font-mono text-amber-800 dark:text-amber-300">{detailEmp.aadhaar || 'N/A'}</strong></div>
                  <div><span className="text-slate-500 dark:text-slate-400">Account No:</span> <strong className="font-mono text-slate-900 dark:text-white">{detailEmp.bankAccountNo || 'N/A'}</strong></div>
                  <div><span className="text-slate-500 dark:text-slate-400">IFSC:</span> <strong className="font-mono text-slate-900 dark:text-white">{detailEmp.ifscCode || 'N/A'}</strong></div>
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white mb-2">Salary Slip History ({empHistory.length})</h4>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-auto max-h-60">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                        <tr className="text-slate-700 dark:text-slate-300 uppercase text-[10px] font-bold">
                          <th className="p-2.5">Month</th>
                          <th className="p-2.5 text-right">Gross</th>
                          <th className="p-2.5 text-right">Deductions</th>
                          <th className="p-2.5 text-right">Net Pay</th>
                          <th className="p-2.5 text-center">Status</th>
                          <th className="p-2.5 text-center">Slip</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                        {empHistory.length === 0 ? (
                          <tr><td colSpan={6} className="p-6 text-center text-slate-500 dark:text-slate-400 font-sans">No salary slips generated yet for this employee.</td></tr>
                        ) : (
                          empHistory.map((sl) => (
                            <tr key={sl.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                              <td className="p-2.5 font-bold text-indigo-700 dark:text-indigo-300">{sl.payrollMonth}</td>
                              <td className="p-2.5 text-right text-slate-900 dark:text-white">₹{sl.grossSalary.toLocaleString('en-IN')}</td>
                              <td className="p-2.5 text-right text-rose-700 dark:text-rose-300">-₹{sl.totalDeductions.toLocaleString('en-IN')}</td>
                              <td className="p-2.5 text-right font-bold text-emerald-700 dark:text-emerald-300">₹{sl.netSalary.toLocaleString('en-IN')}</td>
                              <td className="p-2.5 text-center font-sans">
                                <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${sl.paymentStatus === 'PAID' ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60' : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60'}`}>
                                  {sl.paymentStatus}
                                </span>
                              </td>
                              <td className="p-2.5 text-center font-sans">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDetailEmp(null);
                                    setSelectedSlipPayroll(sl);
                                  }}
                                  className="text-indigo-700 dark:text-indigo-300 font-bold hover:underline cursor-pointer"
                                >
                                  Open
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
            </div>
          </div>
        );
      })()}

      {/* Posted GL Voucher Drilldown Modal */}
      {drillVoucherNo && (() => {
        const voucher: Voucher | undefined = (data.vouchers || []).find(
          (v) => v.voucherNumber === drillVoucherNo
        );
        return (
          <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden">
              <div className="bg-slate-50 dark:bg-slate-900 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white font-mono">Voucher: {drillVoucherNo}</h3>
                  {voucher && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{voucher.type} • {voucher.date}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setDrillVoucherNo(null)}
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-xs">
                {voucher ? (
                  <>
                    <p className="text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                      {voucher.narration || 'Payroll GL Posting'}
                    </p>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-auto max-h-60">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                          <tr className="text-slate-700 dark:text-slate-300 uppercase text-[10px] font-bold">
                            <th className="p-2.5">Ledger Account</th>
                            <th className="p-2.5 text-right">Debit</th>
                            <th className="p-2.5 text-right">Credit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono">
                          {(voucher.entries || []).map((ln, idx) => (
                            <tr key={idx}>
                              <td className="p-2.5 font-sans font-semibold text-slate-900 dark:text-white">{ln.accountName}</td>
                              <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-300">{ln.debit > 0 ? `₹${ln.debit.toLocaleString('en-IN')}` : '—'}</td>
                              <td className="p-2.5 text-right text-rose-700 dark:text-rose-300">{ln.credit > 0 ? `₹${ln.credit.toLocaleString('en-IN')}` : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400 py-4 text-center">Voucher record {drillVoucherNo} not found in active vouchers.</p>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
