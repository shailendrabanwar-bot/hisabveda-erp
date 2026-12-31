import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Landmark, 
  CheckCircle2, 
  Plus, 
  RefreshCw, 
  FileCheck2, 
  AlertCircle, 
  Upload, 
  ArrowRight, 
  Sparkles,
  Search,
  Check,
  UploadCloud,
  FileSpreadsheet,
  Zap,
  Filter,
  ChevronDown,
  Info,
  CheckCheck,
  ListFilter,
  Trash2,
  Calendar,
  X,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  Printer,
  FileText,
  HelpCircle,
  Clock,
  ShieldCheck,
  Layers,
  Download,
  Sliders,
  Loader2,
  Edit2
} from 'lucide-react';
import { AppData, Account, BankStatementLine, Voucher, UserRole, TempScanVaultRecord } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';
import { calculateAccountBalances, getFinancialSummary, isBankAccount, isCashLedger, isCashOrBankLedger, isDateLockedByBooksLock } from '../../utils/accounting';
import { getFinancialYearRange, isDateInFinancialYear, isStrictBankLedger } from '../../utils/fiscalYear';
import { BankStatementImportUtility } from './BankStatementImportUtility';
import { AppConfiguration, loadAppConfig } from '../../utils/appConfig';
import { printDomElement } from '../../utils/printReport';
import { formatCompanyContactLine, formatCompanyFullAddress } from '../../utils/invoicePrintHelpers';
import { exportElementToPdf } from '../../utils/pdfExport';
import { PrintConfigPanel, getPaperPaddingClass, getPaperWidthClass } from '../Common/PrintConfigPanel';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import { RowActionsMenu, RowActionItem } from '../Common/RowActionsMenu';
import {
  BankPeriodGranularity,
  buildBankPeriodicSummary,
  buildBankVoucherIndex,
  getBankPeriodInfo,
  isBankNameMatch,
  selectPreferredBankAccount,
} from '../../utils/bankPeriod';
import {
  TEMP_SCAN_AUTO_DELETE_WARNING,
  TEMP_SCAN_AUTO_DELETE_WARNING_HI,
  listActiveTempScans,
  deleteTempScanById,
  clearAllTempScans,
  downloadTempScanCopy,
  formatRemainingTimeShort,
} from '../../utils/tempScanVault';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';
import { AiComplianceCopilot } from '../Common/AiComplianceCopilot';
import { VoucherEditModal } from '../Vouchers/VoucherList';

interface BankReconciliationProps {
  data: AppData;
  isHindi: boolean;
  onReconcileMatch: (statementId: string, matchedType: 'INVOICE' | 'VOUCHER', matchedId: string) => void;
  onAddStatementLine: (line: BankStatementLine) => void;
  onBatchAddStatementLines?: (lines: BankStatementLine[]) => void;
  onPostBankVouchersBatch?: (lines: BankStatementLine[], bankAccountId: string) => void;
  onCreateBankLedgerQuick?: (bankName: string, accountNumber?: string) => void;
  onUpdateAccount?: (account: Account) => void;
  onQuickCreateBankChargeVoucher: (voucher: Voucher) => void;
  onDeleteStatementLine?: (statementId: string) => void;
  onClearAllBankStatements?: () => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  allowAiScanner?: boolean;
  aiScannerLockReason?: 'NONE' | 'PLAN_UPGRADE' | 'AMC_EXPIRED' | 'TRIAL_EXPIRED';
  onUpgradePlan?: () => void;
  onScanVaultUpdated?: () => void;
  onNavigateTab?: (tab: string) => void;
}

export interface VoucherMatchSuggestion {
  voucher: Voucher;
  score: number; // 0 to 100
  confidenceLabel: 'HIGH' | 'MEDIUM' | 'LOW';
  reasons: string[];
  daysDiff: number;
  amountDiff: number;
}

// Auto-Matching Algorithm: Computes match scores based on date proximity, amount similarity, reference numbers, and direction
export function computeVoucherMatches(
  statementLine: BankStatementLine,
  vouchers: Voucher[],
  selectedBankId?: string,
  selectedBankName?: string
): VoucherMatchSuggestion[] {
  const lineDate = new Date(statementLine.date).getTime();
  if (isNaN(lineDate)) return [];

  const suggestions: VoucherMatchSuggestion[] = [];

  for (const v of vouchers) {
    if (v.isReconciled) continue; // Skip already reconciled vouchers

    let score = 0;
    const reasons: string[] = [];

    // 0. Direction & Transaction Type Compatibility
    const isStmtDebit = statementLine.type === 'DEBIT'; // Money out of bank
    const bankEntry = selectedBankId && Array.isArray(v?.entries)
      ? v.entries.find(e => e.accountId === selectedBankId || (selectedBankName && isBankNameMatch(e.accountName, selectedBankName)))
      : undefined;
    
    if (bankEntry) {
      if (isStmtDebit && bankEntry.debit > 0 && bankEntry.credit === 0) {
        // Bank is debited in book = money coming in, but statement shows money out -> Incompatible
        continue;
      }
      if (!isStmtDebit && bankEntry.credit > 0 && bankEntry.debit === 0) {
        // Bank is credited in book = money going out, but statement shows money in -> Incompatible
        continue;
      }
      // Give direction bonus if properly aligned
      if ((isStmtDebit && bankEntry.credit > 0) || (!isStmtDebit && bankEntry.debit > 0)) {
        score += 20;
        reasons.push(isStmtDebit ? 'Aligned Payment/Outflow' : 'Aligned Deposit/Inflow');
      }
    } else {
      if (isStmtDebit && v.type === 'RECEIPT') continue;
      if (!isStmtDebit && v.type === 'PAYMENT') continue;
      if ((isStmtDebit && v.type === 'PAYMENT') || (!isStmtDebit && v.type === 'RECEIPT')) {
        score += 15;
      }
    }

    // 1. Reference / UTR Number Match
    const stmtRef = (statementLine.referenceNo || '').trim().toLowerCase();
    const vchRef = (v.referenceNo || '').trim().toLowerCase();
    const vchBankRef = (v.bankReferenceNo || '').trim().toLowerCase();
    const vchNum = (v.voucherNumber || '').trim().toLowerCase();

    if (stmtRef && stmtRef.length >= 3) {
      if (vchRef && (vchRef.includes(stmtRef) || stmtRef.includes(vchRef))) {
        score += 45;
        reasons.push('Exact Reference / UTR Match');
      } else if (vchBankRef && (vchBankRef.includes(stmtRef) || stmtRef.includes(vchBankRef))) {
        score += 40;
        reasons.push('Bank Reference Match');
      } else if (vchNum && vchNum.includes(stmtRef)) {
        score += 35;
        reasons.push('Voucher No Match');
      }
    }

    // 2. Amount Match
    const amountDiff = Math.abs(v.totalAmount - statementLine.amount);
    if (amountDiff < 0.01) {
      score += 45;
      reasons.push('Exact Amount Match');
    } else if (amountDiff <= 5) {
      score += 25;
      reasons.push(`Minor Difference (₹${amountDiff.toFixed(2)})`);
    }

    // 3. Date Proximity
    const vchDate = new Date(v.date).getTime();
    const daysDiff = Math.round(Math.abs(lineDate - vchDate) / (1000 * 60 * 60 * 24));

    if (daysDiff === 0) {
      score += 25;
      reasons.push('Same Date');
    } else if (daysDiff <= 3) {
      score += 20;
      reasons.push(`Within 3 days (${daysDiff}d)`);
    } else if (daysDiff <= 7) {
      score += 10;
      reasons.push(`Within 7 days`);
    }

    // 4. Party / Narration Match
    const narration = (statementLine.description || '').toLowerCase();
    const vchNarration = (v.narration || '').toLowerCase();
    const partyName = (v.partyName || '').toLowerCase();

    if (partyName && narration.includes(partyName)) {
      score += 20;
      reasons.push(`Party Name '${v.partyName}' in Narration`);
    } else if (vchNarration && (narration.includes(vchNarration) || vchNarration.includes(narration))) {
      score += 15;
      reasons.push('Narration Keyword Match');
    }

    // Cap score at 100
    score = Math.min(100, Math.max(0, score));

    if (score >= 35) {
      let confidenceLabel: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
      if (score >= 70) confidenceLabel = 'HIGH';
      else if (score >= 45) confidenceLabel = 'MEDIUM';

      suggestions.push({
        voucher: v,
        score,
        confidenceLabel,
        reasons,
        daysDiff,
        amountDiff
      });
    }
  }

  return suggestions.sort((a, b) => b.score - a.score);
}

export const BankReconciliation: React.FC<BankReconciliationProps> = ({
  data,
  isHindi,
  onReconcileMatch,
  onAddStatementLine,
  onBatchAddStatementLines,
  onPostBankVouchersBatch,
  onCreateBankLedgerQuick,
  onUpdateAccount,
  onQuickCreateBankChargeVoucher,
  onDeleteStatementLine,
  onClearAllBankStatements,
  activeUserRole,
  permissions,
  allowAiScanner = true,
  aiScannerLockReason = 'NONE',
  onUpgradePlan,
  onScanVaultUpdated,
  onNavigateTab
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  // Active Tab: RECONCILE | STATEMENT | BOOKS | REPORT
  const [activeTab, setActiveTab] = useState<'RECONCILE' | 'STATEMENT' | 'BOOKS' | 'REPORT'>('RECONCILE');
  const [drillVoucher, setDrillVoucher] = useState<Voucher | null>(null);
  const [editingVoucher, setEditingVoucher] = useState<Voucher | null>(null);
  const [drillLine, setDrillLine] = useState<BankStatementLine | null>(null);
  const [showAiCopilot, setShowAiCopilot] = useState<boolean>(false);
  const [activeBankScans, setActiveBankScans] = useState<TempScanVaultRecord[]>(() =>
    listActiveTempScans('BANK_STATEMENT')
  );
  
  // Active Financial Year info
  const fyRange = getFinancialYearRange(data.company.financialYearStart);

  // Strict Bank Accounts list (excludes Cash in Hand / Petty Cash; supports Bank Accounts & Bank OD A/c groups)
  const bankAccounts = useMemo(() => {
    return (data.accounts || []).filter(acc => isStrictBankLedger(acc, data.accountGroups));
  }, [data.accounts, data.accountGroups]);

  // Exact ledger closing balances (matches Chart of Accounts / Ledger / Balance Sheet to the paisa)
  const accountBalancesMap = useMemo(() => calculateAccountBalances(data), [data]);

  // Single-pass multi-signal voucher index (ID + normalized name + account group)
  const bankVoucherIndex = useMemo(() => {
    return buildBankVoucherIndex(data, bankAccounts);
  }, [data, bankAccounts]);

  const voucherCountByBankId = bankVoucherIndex.voucherCountByBankId;

  const preferredBankId = useMemo(() => {
    return selectPreferredBankAccount(bankAccounts, voucherCountByBankId, accountBalancesMap);
  }, [bankAccounts, voucherCountByBankId, accountBalancesMap]);

  const userPickedBankRef = useRef<boolean>(false);
  const [selectedBankId, setSelectedBankId] = useState<string>(
    () => preferredBankId || bankAccounts[0]?.id || ''
  );

  // Automatically select first bank ledger with transactions (or non-zero balance) whenever data updates
  useEffect(() => {
    if (bankAccounts.length === 0) {
      if (selectedBankId !== '') setSelectedBankId('');
      return;
    }
    const current = bankAccounts.find((a) => a.id === selectedBankId);
    if (!current) {
      userPickedBankRef.current = false;
      setSelectedBankId(preferredBankId || bankAccounts[0].id);
      return;
    }
    if (!userPickedBankRef.current && preferredBankId && preferredBankId !== current.id) {
      const curBal = accountBalancesMap.get(current.id);
      const curHasActivity =
        (voucherCountByBankId.get(current.id) || 0) > 0 ||
        Math.abs(Number(current.openingBalance) || 0) > 0.001 ||
        Math.abs(curBal?.netBalance || 0) > 0.001;
      if (!curHasActivity) {
        setSelectedBankId(preferredBankId);
      }
    }
  }, [bankAccounts, selectedBankId, preferredBankId, voucherCountByBankId, accountBalancesMap]);

  const selectedBank = useMemo(() => {
    return bankAccounts.find(a => a.id === selectedBankId) || bankAccounts.find(a => a.id === preferredBankId) || bankAccounts[0];
  }, [bankAccounts, selectedBankId, preferredBankId]);

  const [quickBankName, setQuickBankName] = useState(data.company.bankName || '');
  const [quickBankAccNo, setQuickBankAccNo] = useState(data.company.accountNumber || '');
  const [brsAlert, setBrsAlert] = useState<string | null>(null);

  // Import Modal
  const [showImportModal, setShowImportModal] = useState(false);

  // Print Config & PDF State for BRS Official Report
  const [brsPrintConfig, setBrsPrintConfig] = useState<AppConfiguration>(() => loadAppConfig());
  const [showBrsPrintConfig, setShowBrsPrintConfig] = useState(false);
  const [isDownloadingBrsPdf, setIsDownloadingBrsPdf] = useState(false);

  // Manual Match Modal
  const [matchingStatementLine, setMatchingStatementLine] = useState<BankStatementLine | null>(null);

  // Quick Missing Voucher Modal
  const [quickVoucherLine, setQuickVoucherLine] = useState<BankStatementLine | null>(null);
  const [quickVoucherType, setQuickVoucherType] = useState<'PAYMENT' | 'RECEIPT' | 'BANK_CHARGES' | 'INTEREST'>('PAYMENT');
  const [quickTargetAccountId, setQuickTargetAccountId] = useState<string>('');

  // Filters & Search
  const [searchFilter, setSearchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNRECONCILED' | 'RECONCILED'>('UNRECONCILED');
  const [bookVoucherTypeFilter, setBookVoucherTypeFilter] = useState<'ALL' | 'PAYMENT' | 'RECEIPT' | 'CONTRA' | 'JOURNAL'>('ALL');
  const [bookSearchFilter, setBookSearchFilter] = useState('');
  const [periodGranularity, setPeriodGranularity] = useState<BankPeriodGranularity>('ALL');
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('');
  const [showPeriodBreakdown, setShowPeriodBreakdown] = useState<boolean>(true);

  // All Payment, Receipt, Contra, and Journal vouchers involving selected bank (sorted chronologically)
  const bankBookVouchers = useMemo(() => {
    if (!selectedBank) return [];
    const list = bankVoucherIndex.vouchersByBankId.get(selectedBank.id) || [];
    return [...list].sort((a, b) => {
      const dateCmp = (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.voucherNumber || '').localeCompare(b.voucherNumber || '');
    });
  }, [bankVoucherIndex, selectedBank]);

  // Statement lines (scoped to selectedBankId if line.bankAccountId is stamped, otherwise all)
  const statementLines = useMemo(() => {
    const allLines = data.bankStatements || [];
    if (!selectedBank) return allLines;
    const hasScopedLines = allLines.some(l => Boolean((l as any).bankAccountId));
    if (!hasScopedLines) return allLines;
    return allLines.filter(l => !(l as any).bankAccountId || (l as any).bankAccountId === selectedBank.id);
  }, [data.bankStatements, selectedBank]);

  // Daily / Weekly / Monthly / Quarterly period summary buckets
  const periodicBuckets = useMemo(() => {
    return buildBankPeriodicSummary(
      statementLines,
      bankBookVouchers,
      selectedBank?.id,
      periodGranularity,
      selectedBank ? (v) => bankVoucherIndex.getVoucherFlowForBank(v, selectedBank) : undefined
    );
  }, [statementLines, bankBookVouchers, selectedBank, bankVoucherIndex, periodGranularity]);

  const activePeriodBucket = useMemo(() => {
    if (periodGranularity === 'ALL' || !selectedPeriodKey) return null;
    return periodicBuckets.find(b => b.key === selectedPeriodKey) || null;
  }, [periodGranularity, selectedPeriodKey, periodicBuckets]);

  const periodScopedStatementLines = useMemo(() => {
    if (periodGranularity === 'ALL' || !selectedPeriodKey) return statementLines;
    return statementLines.filter(line => getBankPeriodInfo(line.date, periodGranularity)?.key === selectedPeriodKey);
  }, [statementLines, periodGranularity, selectedPeriodKey]);

  const periodScopedBankVouchers = useMemo(() => {
    if (periodGranularity === 'ALL' || !selectedPeriodKey) return bankBookVouchers;
    return bankBookVouchers.filter(v => getBankPeriodInfo(v.date, periodGranularity)?.key === selectedPeriodKey);
  }, [bankBookVouchers, periodGranularity, selectedPeriodKey]);

  const handleExportBankPeriodCsv = () => {
    if (periodicBuckets.length === 0) return;
    const headers = [
      'Period',
      'From Date',
      'To Date',
      'Statement Deposits (Cr)',
      'Statement Withdrawals (Dr)',
      'Statement Net Flow',
      'Statement Txns',
      'Matched Txns',
      'Pending Txns',
      'Books Receipts (In)',
      'Books Payments (Out)',
      'Books Voucher Count'
    ];
    const rows = periodicBuckets.map(b => [
      b.label,
      b.fromDate,
      b.toDate,
      b.stmtCredit.toFixed(2),
      b.stmtDebit.toFixed(2),
      b.stmtNetFlow.toFixed(2),
      String(b.stmtCount),
      String(b.stmtReconciledCount),
      String(b.stmtPendingCount),
      b.bookReceipts.toFixed(2),
      b.bookPayments.toFixed(2),
      String(b.bookCount)
    ]);
    const csvContent = '\uFEFF' + [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Bank_${(selectedBank?.name || 'Account').replace(/\s+/g, '_')}_${periodGranularity}_Summary.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  // Filtered statement lines
  const visibleStatementLines = useMemo(() => {
    return periodScopedStatementLines.filter(line => {
      const isReconciled = !!(line.reconciled || line.isReconciled);
      if (statusFilter === 'UNRECONCILED' && isReconciled) return false;
      if (statusFilter === 'RECONCILED' && !isReconciled) return false;

      const q = searchFilter.toLowerCase().trim();
      if (q) {
        const matchDesc = line.description.toLowerCase().includes(q);
        const matchRef = (line.referenceNo || '').toLowerCase().includes(q);
        const matchAmt = line.amount.toString().includes(q);
        const matchDate = line.date.includes(q);
        return matchDesc || matchRef || matchAmt || matchDate;
      }
      return true;
    });
  }, [periodScopedStatementLines, statusFilter, searchFilter]);

  // Financial Balances (Book Balance vs Statement Balance)
  const balances = useMemo(() => {
    const isVoucherCleared = (v: Voucher) => Boolean(v.isReconciled || v.bankersDate || v.reconciledDate);

    // 1. Opening & Closing Bank Balance as per Company Books (exact parity with calculateAccountBalances)
    let openingBookBalance = 0;
    let bookBalance = 0;
    if (selectedBank) {
      const opBal = Number(selectedBank.openingBalance) || 0;
      const isDr = selectedBank.balanceType
        ? selectedBank.balanceType === 'DR'
        : selectedBank.category === 'ASSET';
      openingBookBalance = isDr ? opBal : -opBal;

      const calcBal = accountBalancesMap.get(selectedBank.id);
      if (calcBal) {
        bookBalance = calcBal.balanceType === 'DR' ? calcBal.netBalance : -calcBal.netBalance;
      } else {
        bookBalance = openingBookBalance;
      }
      bookBalance += bankVoucherIndex.fallbackFlowDeltaByBankId.get(selectedBank.id) || 0;
    }

    // 2. Unreconciled Statement Items
    const unreconciledDebits = statementLines
      .filter(l => !(l.reconciled || l.isReconciled) && l.type === 'DEBIT')
      .reduce((sum, l) => sum + l.amount, 0);

    const unreconciledCredits = statementLines
      .filter(l => !(l.reconciled || l.isReconciled) && l.type === 'CREDIT')
      .reduce((sum, l) => sum + l.amount, 0);

    // 3. Unreconciled Book Vouchers (Payment, Receipt, Contra, Journal bank inflows & outflows)
    let unreconciledBookPayments = 0;
    let unreconciledBookReceipts = 0;
    if (selectedBank) {
      for (const v of bankBookVouchers) {
        if (isVoucherCleared(v)) continue;
        const flow = bankVoucherIndex.getVoucherFlowForBank(v, selectedBank);
        unreconciledBookReceipts += flow.debit;
        unreconciledBookPayments += flow.credit;
      }
    }

    // 4. Statement Closing Balance
    let statementClosingBalance = bookBalance + unreconciledBookPayments - unreconciledBookReceipts + unreconciledCredits - unreconciledDebits;
    const linesWithBalance = statementLines.filter(l => l.runningBalance !== undefined && l.runningBalance !== null && !isNaN(Number(l.runningBalance)));
    
    if (linesWithBalance.length > 0) {
      // Find the transaction with the latest date
      const sortedByDate = [...linesWithBalance].sort((a, b) => {
        const timeA = new Date(a.date).getTime() || 0;
        const timeB = new Date(b.date).getTime() || 0;
        return timeB - timeA; // latest date first
      });
      statementClosingBalance = Number(sortedByDate[0].runningBalance);
    }

    // 5. Reconciled Balance & Variance
    const reconciledBookBalance = bookBalance + unreconciledBookPayments - unreconciledBookReceipts + unreconciledCredits - unreconciledDebits;
    const difference = Math.abs(reconciledBookBalance - statementClosingBalance);
    const isFullyReconciled = difference < 0.05 && statementLines.filter(l => !(l.reconciled || l.isReconciled)).length === 0;

    return {
      openingBookBalance: Math.round(openingBookBalance * 100) / 100,
      bookBalance: Math.round(bookBalance * 100) / 100,
      statementClosingBalance: Math.round(statementClosingBalance * 100) / 100,
      unreconciledDebits: Math.round(unreconciledDebits * 100) / 100,
      unreconciledCredits: Math.round(unreconciledCredits * 100) / 100,
      unreconciledBookPayments: Math.round(unreconciledBookPayments * 100) / 100,
      unreconciledBookReceipts: Math.round(unreconciledBookReceipts * 100) / 100,
      difference: Math.round(difference * 100) / 100,
      isFullyReconciled
    };
  }, [selectedBank, accountBalancesMap, bankVoucherIndex, statementLines, bankBookVouchers]);

  // Precomputed rows with Debit, Credit, and Running Book Balance for selected bank
  const bookVoucherLedgerModel = useMemo(() => {
    if (!selectedBank) {
      return { rows: [], filteredRows: [], totalDebit: 0, totalCredit: 0, closingBalance: 0 };
    }
    let running = balances.openingBookBalance;
    let totalDebit = 0;
    let totalCredit = 0;
    const rows = periodScopedBankVouchers.map(v => {
      const flow = bankVoucherIndex.getVoucherFlowForBank(v, selectedBank);
      totalDebit += flow.debit;
      totalCredit += flow.credit;
      running = Math.round((running + flow.debit - flow.credit) * 100) / 100;
      const clearanceDate = v.bankersDate || v.reconciledDate || '';
      const instrumentRef = v.instrumentNumber || v.bankReferenceNo || v.referenceNo || '';
      const isCleared = Boolean(v.isReconciled || clearanceDate);
      return {
        voucher: v,
        debit: Math.round(flow.debit * 100) / 100,
        credit: Math.round(flow.credit * 100) / 100,
        runningBalance: running,
        clearanceDate,
        instrumentRef,
        isCleared,
      };
    });

    const q = bookSearchFilter.toLowerCase().trim();
    const filteredRows = rows.filter(r => {
      if (bookVoucherTypeFilter !== 'ALL' && (r.voucher.type || '').toUpperCase() !== bookVoucherTypeFilter) {
        return false;
      }
      if (q) {
        const hay = `${r.voucher.voucherNumber || ''} ${r.voucher.partyName || ''} ${r.voucher.narration || ''} ${r.instrumentRef} ${r.voucher.date || ''} ${r.debit} ${r.credit}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    return {
      rows,
      filteredRows,
      totalDebit: Math.round(totalDebit * 100) / 100,
      totalCredit: Math.round(totalCredit * 100) / 100,
      closingBalance: balances.bookBalance,
    };
  }, [selectedBank, periodScopedBankVouchers, bankVoucherIndex, balances.openingBookBalance, balances.bookBalance, bookVoucherTypeFilter, bookSearchFilter]);

  // 1-Click Auto Match Handler
  const handleRunAutoMatch = () => {
    const unreconciledStatements = statementLines.filter(l => !(l.reconciled || l.isReconciled));
    const unreconciledVouchers = bankBookVouchers.filter(v => !(v.isReconciled || v.bankersDate || v.reconciledDate));

    const matchedVoucherIds = new Set<string>();

    unreconciledStatements.forEach(line => {
      const availableVouchers = unreconciledVouchers.filter(v => !matchedVoucherIds.has(v.id));
      const suggestions = computeVoucherMatches(line, availableVouchers, selectedBank?.id, selectedBank?.name);
      
      // Auto-match high-confidence suggestions (score >= 70)
      if (suggestions.length > 0 && suggestions[0].score >= 70) {
        const topMatch = suggestions[0].voucher;
        matchedVoucherIds.add(topMatch.id);
        onReconcileMatch(line.id, 'VOUCHER', topMatch.id);
      }
    });
  };

  // Quick Missing Voucher Creation Execution
  const handleExecuteCreateQuickVoucher = () => {
    if (!quickVoucherLine || !selectedBank) return;

    const timestamp = Date.now();
    const dateStr = quickVoucherLine.date || new Date().toISOString().split('T')[0];
    const amt = Math.round((Number(quickVoucherLine.amount) || 0) * 100) / 100;
    const appConfig = loadAppConfig();

    if (!isDateInFinancialYear(dateStr, fyRange.fyStart)) {
      setBrsAlert(
        isHindi
          ? `अमान्य तिथि (${dateStr}): स्टेटमेंट प्रविष्टि सक्रिय वित्तीय वर्ष ${fyRange.label} से बाहर है।`
          : `Out-of-FY Date (${dateStr}): Statement line must fall within active ${fyRange.label}.`
      );
      return;
    }
    if (isDateLockedByBooksLock(dateStr, appConfig.booksLockDate)) {
      setBrsAlert(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं: ${appConfig.booksLockDate} या उससे पहले की तिथि में वाउचर दर्ज नहीं किया जा सकता।`
          : `Books Locked: Transactions on or before ${appConfig.booksLockDate} are frozen in Settings.`
      );
      return;
    }

    const leafAccounts = data.accounts.filter(a => !a.isGroup && a.id !== selectedBank.id);
    const nonMoneyAccounts = leafAccounts.filter(a => !isCashOrBankLedger(a));

    let targetAcc = leafAccounts.find(a => a.id === quickTargetAccountId);
    if (!targetAcc) {
      if (quickVoucherType === 'BANK_CHARGES') {
        targetAcc =
          nonMoneyAccounts.find(a => a.category === 'EXPENSE' && (a.name.toLowerCase().includes('bank charge') || a.name.toLowerCase().includes('charges'))) ||
          nonMoneyAccounts.find(a => a.category === 'EXPENSE');
      } else if (quickVoucherType === 'INTEREST') {
        targetAcc =
          nonMoneyAccounts.find(a => a.category === 'REVENUE' && (a.name.toLowerCase().includes('interest') || a.name.toLowerCase().includes('income'))) ||
          nonMoneyAccounts.find(a => a.category === 'REVENUE');
      } else {
        targetAcc =
          nonMoneyAccounts.find(a => a.id === 'acc_suspense' || a.name.toLowerCase().includes('suspense')) ||
          nonMoneyAccounts[0];
      }
    }

    if (!targetAcc) {
      setBrsAlert(
        isHindi
          ? 'कृपया काउंटर लेजर खाता चुनें — वैध लेजर उपलब्ध नहीं है।'
          : 'Please select a valid counter ledger account.'
      );
      return;
    }

    const isDebit = quickVoucherLine.type === 'DEBIT';
    const isContraTarget = isCashOrBankLedger(targetAcc);
    const voucherType = isContraTarget ? 'CONTRA' : (isDebit ? 'PAYMENT' : 'RECEIPT');
    const vchNo = (isContraTarget ? 'CNT-' : isDebit ? 'PAY-' : 'REC-') + Math.floor(100000 + Math.random() * 900000);

    const newVoucher: Voucher = {
      id: `vch_quick_brs_${timestamp}`,
      voucherNumber: vchNo,
      date: dateStr,
      type: voucherType,
      paymentMode: isContraTarget && isCashLedger(targetAcc) ? 'CASH' : 'BANK_TRANSFER',
      bankAccountId: selectedBank.id,
      entries: [
        {
          id: `ent_1_${timestamp}`,
          accountId: isDebit ? targetAcc.id : selectedBank.id,
          accountCode: isDebit ? targetAcc.code : selectedBank.code,
          accountName: isDebit ? targetAcc.name : selectedBank.name,
          debit: amt,
          credit: 0
        },
        {
          id: `ent_2_${timestamp}`,
          accountId: isDebit ? selectedBank.id : targetAcc.id,
          accountCode: isDebit ? selectedBank.code : targetAcc.code,
          accountName: isDebit ? selectedBank.name : targetAcc.name,
          debit: 0,
          credit: amt
        }
      ],
      totalAmount: amt,
      narration: `BRS Direct Entry: ${quickVoucherLine.description} (Ref: ${quickVoucherLine.referenceNo || 'N/A'})`,
      bankReferenceNo: quickVoucherLine.referenceNo || '',
      isReconciled: true,
      reconciledDate: dateStr,
      createdBy: 'Bank Reconciliation Utility'
    };

    onQuickCreateBankChargeVoucher(newVoucher);
    onReconcileMatch(quickVoucherLine.id, 'VOUCHER', newVoucher.id);
    setQuickVoucherLine(null);
  };

  const renderBooksVouchersSection = (compactHeader?: boolean) => (
    <div className="flex flex-col hv-surface border border-[var(--border-primary)] rounded-2xl p-4 md:p-5 gap-3 shadow-xl">
      <div className="shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Landmark className="w-4 h-4 text-indigo-500" />
            <span>
              {compactHeader
                ? (isHindi ? 'कंपनी बैंक बुक वाउचर्स (Payment / Receipt / Contra / Journal)' : 'Books Bank Vouchers (Payment / Receipt / Contra / Journal)')
                : (isHindi ? 'कंपनी बैंक वही खाते (Bank Book Vouchers)' : 'Company Bank Book Vouchers')}
            </span>
            <span className="text-[11px] font-mono hv-pill-indigo border px-2 py-0.5 rounded-lg font-bold">
              {bookVoucherLedgerModel.filteredRows.length} / {periodScopedBankVouchers.length}
            </span>
          </h3>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {selectedBank?.name} · {isHindi ? 'पुस्तक शेष:' : 'Book Balance:'}{' '}
            <strong className="font-mono text-[var(--text-primary)]">
              {formatCurrency(balances.bookBalance, data.company.currency)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-2.5" />
            <input
              type="text"
              value={bookSearchFilter}
              onChange={(e) => setBookSearchFilter(e.target.value)}
              placeholder={isHindi ? 'वाउचर, पार्टी या UTR खोजें...' : 'Search voucher, party, UTR...'}
              className="hv-input border border-[var(--border-subtle)] text-xs rounded-lg pl-8 pr-3 py-1.5 w-full focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div className="flex flex-wrap rounded-lg hv-elevated p-0.5 border border-[var(--border-subtle)] text-[11px] font-bold">
            {(['ALL', 'PAYMENT', 'RECEIPT', 'CONTRA', 'JOURNAL'] as const).map(vt => (
              <button
                key={vt}
                type="button"
                onClick={() => setBookVoucherTypeFilter(vt)}
                className={`px-2.5 py-1 rounded transition cursor-pointer ${
                  bookVoucherTypeFilter === vt
                    ? 'bg-indigo-600 text-white hv-keep-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {vt === 'ALL' ? (isHindi ? 'सभी' : 'All') : vt}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[960px]">
          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 uppercase text-[10px] font-bold border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="p-3 w-28 whitespace-nowrap">{isHindi ? 'दिनांक' : 'Date'}</th>
              <th className="p-3 w-32 whitespace-nowrap">{isHindi ? 'वाउचर नं.' : 'Voucher No'}</th>
              <th className="p-3 w-24 text-center whitespace-nowrap">{isHindi ? 'प्रकार' : 'Type'}</th>
              <th className="p-3 min-w-[200px]">{isHindi ? 'पार्टी / विवरण' : 'Party / Narration'}</th>
              <th className="p-3 w-36 whitespace-nowrap">{isHindi ? 'इंस्ट्रूमेंट / UTR' : 'Instrument / UTR'}</th>
              <th className="p-3 w-28 text-right whitespace-nowrap text-emerald-500">{isHindi ? 'जमा / Debit (₹)' : 'Debit / In (₹)'}</th>
              <th className="p-3 w-28 text-right whitespace-nowrap text-rose-500">{isHindi ? 'निकासी / Credit (₹)' : 'Credit / Out (₹)'}</th>
              <th className="p-3 w-32 text-right whitespace-nowrap">{isHindi ? 'रनिंग शेष (₹)' : 'Running Bal (₹)'}</th>
              <th className="p-3 w-28 whitespace-nowrap">{isHindi ? 'क्लियरेंस' : 'Clearance'}</th>
              <th className="p-3 w-28 text-center whitespace-nowrap">{isHindi ? 'स्थिति' : 'Status'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 hv-surface">
            <tr className="bg-[var(--bg-elevated)]/60 font-bold text-[var(--text-secondary)]">
              <td className="p-2.5 font-mono text-[11px]" colSpan={5}>
                {isHindi ? 'प्रारंभिक शेष (Opening Balance)' : 'Opening Balance (as per Books)'}
              </td>
              <td className="p-2.5 text-right font-mono tabular-nums text-emerald-500">
                {balances.openingBookBalance > 0 ? formatCurrency(balances.openingBookBalance, data.company.currency) : '—'}
              </td>
              <td className="p-2.5 text-right font-mono tabular-nums text-rose-500">
                {balances.openingBookBalance < 0 ? formatCurrency(Math.abs(balances.openingBookBalance), data.company.currency) : '—'}
              </td>
              <td className="p-2.5 text-right font-mono tabular-nums font-extrabold text-[var(--text-primary)]">
                {formatCurrency(balances.openingBookBalance, data.company.currency)}
              </td>
              <td className="p-2.5" colSpan={2}></td>
            </tr>

            {bookVoucherLedgerModel.filteredRows.length === 0 ? (
              <tr>
                <td colSpan={10} className="p-8 text-center text-xs text-[var(--text-muted)]">
                  {isHindi
                    ? 'इस बैंक खाते और फ़िल्टर के लिए कोई वाउचर प्रविष्टि नहीं मिली।'
                    : 'No bank vouchers match the selected bank account and filter.'}
                </td>
              </tr>
            ) : (
              bookVoucherLedgerModel.filteredRows.map(({ voucher: v, debit, credit, runningBalance, clearanceDate, instrumentRef, isCleared }) => (
                <tr key={v.id} className="hover:bg-[var(--hover-surface)] transition">
                  <td className="p-3 font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">{v.date}</td>
                  <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setDrillVoucher(v)}
                      className="cursor-pointer hover:underline text-left font-mono font-bold"
                      title={isHindi ? 'वाउचर विवरण देखें' : 'Click to inspect Voucher details'}
                    >
                      {v.voucherNumber}
                    </button>
                  </td>
                  <td className="p-3 text-center whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold border ${
                      v.type === 'RECEIPT'
                        ? 'hv-pill-emerald'
                        : v.type === 'PAYMENT'
                        ? 'hv-pill-rose'
                        : v.type === 'CONTRA'
                        ? 'hv-pill-indigo'
                        : 'hv-pill-amber'
                    }`}>
                      {v.type}
                    </span>
                  </td>
                  <td className="p-3 min-w-[200px]">
                    <button
                      type="button"
                      onClick={() => setDrillVoucher(v)}
                      className="text-[var(--text-primary)] font-semibold hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left block"
                      title={isHindi ? 'वाउचर विवरण देखें' : 'Click to inspect Voucher details'}
                    >
                      {v.partyName || v.narration || 'Bank Transaction'}
                    </button>
                    {v.partyName && v.narration && <div className="text-[11px] text-[var(--text-muted)]">{v.narration}</div>}
                  </td>
                  <td className="p-3 font-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                    {instrumentRef || <span className="text-[var(--text-muted)]">—</span>}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums font-bold text-emerald-500 whitespace-nowrap">
                    {debit > 0 ? formatCurrency(debit, data.company.currency) : '—'}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums font-bold text-rose-500 whitespace-nowrap">
                    {credit > 0 ? formatCurrency(credit, data.company.currency) : '—'}
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)] whitespace-nowrap">
                    {formatCurrency(runningBalance, data.company.currency)}
                  </td>
                  <td className="p-3 font-mono tabular-nums text-[11px] whitespace-nowrap">
                    {clearanceDate ? (
                      <span className="text-emerald-500 font-semibold">{clearanceDate}</span>
                    ) : (
                      <span className="text-amber-500 font-semibold">
                        {isHindi ? 'लंबित' : 'Uncleared'}
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-center whitespace-nowrap">
                    {isCleared ? (
                      <span className="text-emerald-500 font-bold text-xs flex items-center justify-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'क्लियर' : 'Cleared'}</span>
                      </span>
                    ) : (
                      <span className="text-amber-500 font-semibold text-xs">
                        {isHindi ? 'लंबित' : 'Uncleared'}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-primary)] font-extrabold text-xs">
            <tr>
              <td className="p-3 text-[var(--text-primary)]" colSpan={5}>
                {isHindi ? 'कुल बैंक पुस्तक योग व अंतिम शेष (Closing Book Balance)' : 'Total Books Bank Movements & Closing Book Balance'}
              </td>
              <td className="p-3 text-right font-mono tabular-nums text-emerald-500 whitespace-nowrap">
                {formatCurrency(bookVoucherLedgerModel.totalDebit, data.company.currency)}
              </td>
              <td className="p-3 text-right font-mono tabular-nums text-rose-500 whitespace-nowrap">
                {formatCurrency(bookVoucherLedgerModel.totalCredit, data.company.currency)}
              </td>
              <td className="p-3 text-right font-mono tabular-nums text-[var(--text-primary)] whitespace-nowrap">
                {formatCurrency(balances.bookBalance, data.company.currency)}
              </td>
              <td className="p-3" colSpan={2}></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );

  const brsPendingCount = statementLines.filter(l => !(l.reconciled || l.isReconciled)).length;
  const brsTabs: ModuleHeaderTab[] = [
    {
      id: 'RECONCILE',
      label: isHindi ? 'मिलान वर्कस्पेस' : 'Reconciliation Match',
      icon: Layers,
      badge: periodScopedStatementLines.filter(l => !(l.reconciled || l.isReconciled)).length || undefined,
    },
    {
      id: 'STATEMENT',
      label: isHindi ? 'स्टेटमेंट रजिस्टर' : 'Statement Register',
      icon: FileText,
      badge: periodScopedStatementLines.length,
    },
    {
      id: 'BOOKS',
      label: isHindi ? 'बैंक वाउचर्स' : 'Books Vouchers',
      icon: Landmark,
      badge: periodScopedBankVouchers.length,
    },
    {
      id: 'REPORT',
      label: isHindi ? 'आधिकारिक BRS रिपोर्ट' : 'Official BRS Report',
      icon: Printer,
    },
  ];

  const brsActiveFilterCount =
    (searchFilter.trim() ? 1 : 0) +
    (statusFilter !== 'UNRECONCILED' ? 1 : 0) +
    (periodGranularity !== 'ALL' ? 1 : 0) +
    (selectedPeriodKey ? 1 : 0) +
    (showAiCopilot ? 1 : 0);

  return (
    <div className="w-full space-y-3 pb-8">
      <ModuleHeaderBar
        title={isHindi ? 'बैंक समाधान (BRS)' : 'Bank Reconciliation'}
        badge={
          balances.isFullyReconciled
            ? (isHindi ? '100% समाधान' : '100% Reconciled')
            : `${brsPendingCount} ${isHindi ? 'लंबित' : 'Pending'}`
        }
        tabs={brsTabs}
        activeTab={activeTab}
        onTabChange={(id) => setActiveTab(id as 'RECONCILE' | 'STATEMENT' | 'BOOKS' | 'REPORT')}
        isHindi={isHindi}
        activeFilterCount={brsActiveFilterCount}
        headerRightExtra={
          bankAccounts.length > 0 ? (
            <select
              value={selectedBank?.id || ''}
              onChange={(e) => {
                userPickedBankRef.current = true;
                setSelectedBankId(e.target.value);
                setBrsAlert(null);
              }}
              className="hv-input border border-[var(--border-subtle)] text-xs font-bold rounded-lg px-2.5 py-1.5 focus:outline-none max-w-[180px]"
            >
              {bankAccounts.map(b => (
                <option key={b.id} value={b.id}>
                  {b.name} {b.accountNumber ? `(*${b.accountNumber.slice(-4)})` : ''}
                </option>
              ))}
            </select>
          ) : null
        }
        primaryActions={
          perms.canReconcileBank ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRunAutoMatch}
                disabled={!selectedBank || brsPendingCount === 0}
                className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white hv-keep-white font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isHindi ? 'ऑटो-मैच' : 'Auto Match'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (bankAccounts.length === 0) {
                    setBrsAlert(
                      isHindi
                        ? 'बैंक स्टेटमेंट अपलोड करने से पहले कृपया अपनी कंपनी का बैंक खाता लेजर (Bank Ledger) नीचे जोड़ें।'
                        : 'Please create your company Bank Account Ledger below before importing a bank statement.'
                    );
                    return;
                  }
                  setBrsAlert(null);
                  setShowImportModal(true);
                }}
                className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isHindi ? 'इम्पोर्ट' : 'Import'}</span>
              </button>
            </div>
          ) : undefined
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono">
              <span>{fyRange.label} ({fyRange.displayRange})</span>
              <span>{selectedBank?.name || 'No Bank'}</span>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">
                {isHindi ? 'स्टेटमेंट खोजें' : 'Search Statement Entries'}
              </label>
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder={isHindi ? 'विवरण, राशि या UTR खोजें...' : 'Search description, amount or UTR...'}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">
                {isHindi ? 'मिलान स्थिति (Match Status)' : 'Reconciliation Status'}
              </label>
              <div className="grid grid-cols-3 gap-1 hv-elevated p-1 rounded-lg border border-[var(--border-subtle)]">
                {(['UNRECONCILED', 'RECONCILED', 'ALL'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`py-1 px-2 rounded text-[11px] font-bold cursor-pointer ${
                      statusFilter === st
                        ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {st === 'UNRECONCILED' ? (isHindi ? 'लंबित' : 'Pending') : st === 'RECONCILED' ? (isHindi ? 'पूर्ण' : 'Matched') : (isHindi ? 'सभी' : 'All')}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[var(--border-primary)]">
              <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">
                {isHindi ? 'बैंक अवधि विश्लेषण (Period Breakdown)' : 'Period Breakdown Granularity'}
              </label>
              <div className="flex flex-wrap gap-1">
                {([
                  { id: 'ALL', hi: 'सभी', en: 'All' },
                  { id: 'DAILY', hi: 'दैनिक', en: 'Daily' },
                  { id: 'WEEKLY', hi: 'साप्ताहिक', en: 'Weekly' },
                  { id: 'MONTHLY', hi: 'मासिक', en: 'Monthly' },
                  { id: 'QUARTERLY', hi: 'तिमाही', en: 'Quarterly' }
                ] as { id: BankPeriodGranularity; hi: string; en: string }[]).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPeriodGranularity(opt.id);
                      setSelectedPeriodKey('');
                      if (opt.id !== 'ALL') setShowPeriodBreakdown(true);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      periodGranularity === opt.id
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'hv-elevated text-[var(--text-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {isHindi ? opt.hi : opt.en}
                  </button>
                ))}
              </div>
              {periodGranularity !== 'ALL' && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <select
                    value={selectedPeriodKey}
                    onChange={(e) => setSelectedPeriodKey(e.target.value)}
                    className="flex-1 hv-input border border-[var(--border-subtle)] text-xs font-bold rounded-lg px-2 py-1.5"
                  >
                    <option value="">{isHindi ? `-- सभी ${periodicBuckets.length} अवधियाँ --` : `-- All ${periodicBuckets.length} Periods --`}</option>
                    {periodicBuckets.map(b => (
                      <option key={b.key} value={b.key}>
                        {b.label} ({b.stmtCount + b.bookCount})
                      </option>
                    ))}
                  </select>
                  {perms.canExportData && periodicBuckets.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportBankPeriodCsv}
                      className="px-2.5 py-1.5 rounded-lg hv-pill-emerald border text-xs font-bold cursor-pointer flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-[var(--border-primary)] space-y-1.5">
              <button
                type="button"
                onClick={() => setShowAiCopilot((v) => !v)}
                className={`w-full px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center justify-between cursor-pointer ${
                  showAiCopilot ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500' : 'hv-elevated text-[var(--text-primary)] border-[var(--border-subtle)]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'AI अनुपालन कोपायलट' : 'AI Compliance Copilot'}</span>
                </span>
                <span className="text-[10px] opacity-80">{showAiCopilot ? 'Hide' : 'Show'}</span>
              </button>

              {onClearAllBankStatements && perms.canDeleteRecords && statementLines.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAllBankStatements}
                  className="w-full px-3 py-1.5 rounded-lg hv-pill-rose border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'सभी स्टेटमेंट साफ़ करें' : 'Clear All Statement Entries'}</span>
                </button>
              )}
            </div>
          </div>
        }
      />

      {showAiCopilot && (
        <AiComplianceCopilot
          data={data}
          isHindi={isHindi}
          mode="RECONCILIATION"
          onNavigateTab={onNavigateTab}
        />
      )}

      {/* Bank Ledger Missing / Validation Guard Banner */}
      {(bankAccounts.length === 0 || brsAlert) && (
        <div className="hv-pill-rose border p-3 rounded-xl space-y-2 shadow-sm">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h3 className="text-xs font-bold">
                {isHindi
                  ? 'कंपनी का बैंक खाता लेजर सत्यापन आवश्यक है (Bank Ledger Guard)'
                  : 'Company Bank Account Ledger Verification Required'}
              </h3>
              <p className="text-xs opacity-90">
                {brsAlert || (isHindi
                  ? 'बैंक स्टेटमेंट किसी भी अनजान व्यक्ति का अपलोड न हो, इसके लिए कंपनी के Chart of Accounts में वास्तविक बैंक खाता लेजर होना अनिवार्य है।'
                  : 'To prevent third-party statements from being imported, your Chart of Accounts must have a configured Company Bank Account Ledger with account number.')}
              </p>
            </div>
          </div>

          {bankAccounts.length === 0 && onCreateBankLedgerQuick && perms.canReconcileBank && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <input
                type="text"
                value={quickBankName}
                onChange={(e) => setQuickBankName(e.target.value)}
                placeholder={isHindi ? 'बैंक का नाम (उदा. HDFC Bank)' : 'Bank Name (e.g. HDFC Bank)'}
                className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
              />
              <input
                type="text"
                value={quickBankAccNo}
                onChange={(e) => setQuickBankAccNo(e.target.value)}
                placeholder={isHindi ? 'कंपनी बैंक खाता संख्या (A/c No.)' : 'Company Bank A/c Number'}
                className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (!quickBankName.trim() || !quickBankAccNo.trim()) {
                    setBrsAlert(isHindi ? 'कृपया बैंक का नाम और खाता संख्या दोनों दर्ज करें।' : 'Please enter both Bank Name and Account Number.');
                    return;
                  }
                  onCreateBankLedgerQuick(quickBankName.trim(), quickBankAccNo.trim());
                  setBrsAlert(null);
                }}
                className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold px-3 py-1.5 rounded-lg text-xs transition"
              >
                {isHindi ? '+ कंपनी बैंक लेजर बनाएं' : '+ Create Company Bank Ledger'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* LOCAL-ONLY TEMP BANK SCAN VAULT BANNER + INSTANT CLEANUP */}
      {activeBankScans.length > 0 && (
        <div className="hv-pill-amber border rounded-xl p-2.5 text-xs space-y-1.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2 flex-1 min-w-0">
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
              <span className="font-bold text-[var(--text-primary)] leading-snug">
                {isHindi
                  ? 'अस्थायी बैंक PDF केवल लोकल मेमोरी में हैं (शून्य क्लाउड अपलोड) और सेव करते ही तुरंत हट जाते हैं।'
                  : 'Temporary bank PDFs stay 100% local (zero cloud upload) and auto-delete instantly on save.'}
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await clearAllTempScans('BANK_STATEMENT');
                setActiveBankScans([]);
                onScanVaultUpdated?.();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 font-extrabold text-[10px] transition cursor-pointer shrink-0"
            >
              <Trash2 className="w-3 h-3" />
              <span>{isHindi ? 'सभी टेम्प फ़ाइलें हटाएं' : 'Clear All Temp Files'}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            {activeBankScans.map((scan) => (
              <div
                key={scan.id}
                className="inline-flex items-center gap-2 bg-[var(--bg-surface)]/85 border border-[var(--border-primary)] rounded-lg px-2 py-1 text-[11px]"
              >
                <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="font-semibold text-[var(--text-primary)] truncate max-w-[160px]">{scan.fileName}</span>
                <span className="font-mono text-[10px] text-amber-500 font-bold">
                  {formatRemainingTimeShort(scan.expiresAtMs, Date.now(), isHindi)}
                </span>
                <button
                  type="button"
                  onClick={() => downloadTempScanCopy(scan.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[10px] transition cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>{isHindi ? 'कॉपी सेव करें' : 'Save Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteTempScanById(scan.id);
                    setActiveBankScans(listActiveTempScans('BANK_STATEMENT'));
                    onScanVaultUpdated?.();
                  }}
                  className="inline-flex items-center justify-center w-5 h-5 rounded border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 transition cursor-pointer"
                  title={isHindi ? 'हटाएं' : 'Remove temp file'}
                  aria-label={`Remove ${scan.fileName}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Ultra-Slim 1-Row BRS KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('BOOKS')}
          className="text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 py-2.5 px-3 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300 text-[11px] font-bold">
            <span className="truncate">{isHindi ? 'लेजर शेष (Books)' : 'Books Balance'}</span>
            <Landmark className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          </div>
          <div className="text-sm sm:text-base font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5 truncate">
            {formatCurrency(balances.bookBalance, data.company.currency)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('STATEMENT')}
          className="text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 py-2.5 px-3 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300 text-[11px] font-bold">
            <span className="truncate">{isHindi ? 'बैंक स्टेटमेंट शेष' : 'Statement Balance'}</span>
            <FileCheck2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <div className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono tabular-nums mt-0.5 truncate">
            {formatCurrency(balances.statementClosingBalance, data.company.currency)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('RECONCILE')}
          className="text-left bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 py-2.5 px-3 min-w-0 overflow-hidden shadow-sm transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300 text-[11px] font-bold">
            <span className="truncate">{isHindi ? 'अन-रिकन्साइल्ड' : 'Uncleared'}</span>
            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs sm:text-sm font-mono font-bold tabular-nums mt-0.5 min-w-0">
            <span className="text-emerald-700 dark:text-emerald-300 truncate">+{formatCurrency(balances.unreconciledCredits, data.company.currency)}</span>
            <span className="text-rose-700 dark:text-rose-300 truncate">-{formatCurrency(balances.unreconciledDebits, data.company.currency)}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('REPORT')}
          className={`text-left py-2.5 px-3 rounded-xl border min-w-0 overflow-hidden shadow-sm transition cursor-pointer ${
            balances.difference < 0.05
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
            <span className="truncate">{isHindi ? 'समाधान अंतर' : 'BRS Difference'}</span>
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="text-sm sm:text-base font-bold font-mono tabular-nums mt-0.5 truncate">
            {formatCurrency(balances.difference, data.company.currency)}
          </div>
        </button>
      </div>

      {/* Period Summary Breakdown Table (only when granularity selected in View & Options) */}
      {periodGranularity !== 'ALL' && showPeriodBreakdown && (
        <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-500" />
              <span>{periodGranularity} Bank Period Summary ({periodicBuckets.length})</span>
            </span>
            <button
              type="button"
              onClick={() => setShowPeriodBreakdown(false)}
              className="text-[11px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {isHindi ? 'छुपाएँ' : 'Hide'}
            </button>
          </div>
          {periodicBuckets.length === 0 ? (
            <div className="p-4 text-center text-xs text-[var(--text-muted)]">
              {isHindi ? 'कोई प्रविष्टि उपलब्ध नहीं है।' : 'No statement lines or bank book vouchers found.'}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto hv-surface">
              <table className="w-full text-left text-xs min-w-[760px]">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 uppercase text-[10px] font-bold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-2.5">{isHindi ? 'अवधि (Period)' : 'Period'}</th>
                    <th className="p-2.5 text-right text-emerald-500">{isHindi ? 'बैंक जमा (Cr)' : 'Stmt Deposits (Cr)'}</th>
                    <th className="p-2.5 text-right text-rose-500">{isHindi ? 'बैंक निकासी (Dr)' : 'Stmt Withdrawals (Dr)'}</th>
                    <th className="p-2.5 text-right">{isHindi ? 'नेट स्टेटमेंट' : 'Net Stmt Flow'}</th>
                    <th className="p-2.5 text-right text-indigo-500">{isHindi ? 'बुक्स प्राप्ति' : 'Books Receipts'}</th>
                    <th className="p-2.5 text-right text-amber-500">{isHindi ? 'बुक्स भुगतान' : 'Books Payments'}</th>
                    <th className="p-2.5 text-center">{isHindi ? 'मिलान स्थिति' : 'Match Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 hv-surface">
                  {periodicBuckets.map(bucket => {
                    const isSelected = selectedPeriodKey === bucket.key;
                    return (
                      <tr
                        key={bucket.key}
                        onClick={() => setSelectedPeriodKey(isSelected ? '' : bucket.key)}
                        className={`cursor-pointer transition ${
                          isSelected ? 'hv-pill-amber' : 'hover:bg-[var(--hover-surface)]'
                        }`}
                      >
                        <td className="p-2.5">
                          <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                            <span>{bucket.label}</span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-amber-500" />}
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)] font-mono">
                            {bucket.fromDate === bucket.toDate ? bucket.fromDate : `${bucket.fromDate} → ${bucket.toDate}`}
                          </div>
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-emerald-500">
                          +{formatCurrency(bucket.stmtCredit, data.company.currency)}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-rose-500">
                          -{formatCurrency(bucket.stmtDebit, data.company.currency)}
                        </td>
                        <td className={`p-2.5 text-right font-mono font-extrabold ${bucket.stmtNetFlow >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                          {formatCurrency(bucket.stmtNetFlow, data.company.currency)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-indigo-500">
                          {formatCurrency(bucket.bookReceipts, data.company.currency)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-amber-500">
                          {formatCurrency(bucket.bookPayments, data.company.currency)}
                        </td>
                        <td className="p-2.5 text-center font-mono text-[11px]">
                          <span className="text-emerald-500 font-bold">{bucket.stmtReconciledCount}</span>
                          <span className="text-[var(--text-muted)]"> / </span>
                          <span className="text-amber-500 font-bold">{bucket.stmtPendingCount} pending</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: RECONCILIATION WORKSPACE (Side-by-Side Match & Create) */}
      {activeTab === 'RECONCILE' && (
        <div className="flex flex-col gap-3">
          {(searchFilter.trim() || statusFilter !== 'UNRECONCILED' || activePeriodBucket) && (
            <div className="hv-surface border border-[var(--border-primary)] px-3 py-1.5 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                Showing <strong>{visibleStatementLines.length}</strong> entries · Status: <strong>{statusFilter}</strong>
                {searchFilter ? ` · "${searchFilter}"` : ''}
                {activePeriodBucket ? ` · ${activePeriodBucket.label}` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchFilter('');
                  setStatusFilter('UNRECONCILED');
                  setSelectedPeriodKey('');
                }}
                className="text-indigo-500 font-bold hover:underline cursor-pointer"
              >
                {isHindi ? 'रीसेट' : 'Reset'}
              </button>
            </div>
          )}

          {/* Statement Lines Match Table */}
          {visibleStatementLines.length === 0 ? (
            <div className="space-y-3">
              <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-6 text-center space-y-2.5">
                <div className="w-11 h-11 rounded-2xl hv-pill-emerald border flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  {statementLines.length === 0
                    ? (isHindi ? 'कोई बैंक स्टेटमेंट अपलोड नहीं हुआ है — कंपनी बैंक वाउचर्स नीचे देखें' : 'No Bank Statement Uploaded Yet — Showing Books Bank Vouchers Below')
                    : (isHindi ? 'कोई लंबित बैंक स्टेटमेंट प्रविष्टि नहीं है!' : 'No Pending Bank Statement Lines!')}
                </h4>
                <p className="text-xs text-[var(--text-muted)] max-w-lg mx-auto">
                  {isHindi 
                    ? 'CSV/PDF/Excel स्टेटमेंट अपलोड करके मिलान करें या नीचे दर्ज सभी बैंक वाउचर्स (Payment, Receipt, Contra, Journal) की समीक्षा करें।' 
                    : 'Upload a CSV/PDF/Excel bank statement to auto-match entries, or review all recorded Payment, Receipt, Contra, and Journal vouchers below.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  {perms.canReconcileBank && (
                    <button
                      onClick={() => setShowImportModal(true)}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-bold px-4 py-2 rounded-xl transition cursor-pointer"
                    >
                      {isHindi ? '+ नया बैंक स्टेटमेंट अपलोड करें' : '+ Upload Bank Statement'}
                    </button>
                  )}
                  {periodScopedBankVouchers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('BOOKS')}
                      className="hv-pill-indigo border text-xs font-bold px-4 py-2 rounded-xl transition cursor-pointer"
                    >
                      {isHindi
                        ? `पूर्ण बैंक रजिस्टर खोलें (${periodScopedBankVouchers.length})`
                        : `Open Full Books Register (${periodScopedBankVouchers.length})`}
                    </button>
                  )}
                </div>
              </div>

              {periodScopedBankVouchers.length > 0 && renderBooksVouchersSection(true)}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto hv-surface shadow-sm">
              <table className="w-full text-left text-xs min-w-[880px]">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 uppercase text-[10px] font-bold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3 w-28 whitespace-nowrap">{isHindi ? 'दिनांक' : 'Date'}</th>
                    <th className="p-3 min-w-[200px]">{isHindi ? 'बैंक स्टेटमेंट विवरण' : 'Bank Statement Particulars'}</th>
                    <th className="p-3 w-32 whitespace-nowrap">{isHindi ? 'संदर्भ / UTR' : 'Ref / UTR'}</th>
                    <th className="p-3 w-28 text-center whitespace-nowrap">{isHindi ? 'प्रकार' : 'Type'}</th>
                    <th className="p-3 w-32 text-right whitespace-nowrap">{isHindi ? 'राशि (₹)' : 'Amount (₹)'}</th>
                    <th className="p-3 w-40 whitespace-nowrap">{isHindi ? 'मिलान स्थिति' : 'Match Status'}</th>
                    <th className="p-3 w-28 text-right whitespace-nowrap">{isHindi ? 'कार्यवाही' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 hv-surface">
                  {visibleStatementLines.map((line) => {
                    const isReconciled = !!(line.reconciled || line.isReconciled);
                    const matchedVoucher = isReconciled && line.matchedVoucherId 
                      ? data.vouchers.find(v => v.id === line.matchedVoucherId) 
                      : null;

                    // Compute top suggestions if unreconciled
                    const suggestions = !isReconciled ? computeVoucherMatches(line, bankBookVouchers, selectedBank?.id, selectedBank?.name) : [];
                    const topSuggestion = suggestions.length > 0 ? suggestions[0] : null;

                    return (
                      <tr key={line.id} className="hover:bg-[var(--hover-surface)] transition">
                        <td className="p-3 font-mono text-[var(--text-secondary)] whitespace-nowrap">{line.date}</td>
                        
                        <td className="p-3 min-w-[200px]">
                          <button
                            type="button"
                            onClick={() => setDrillLine(line)}
                            className="font-semibold text-[var(--text-primary)] hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left block"
                            title={isHindi ? 'बैंक प्रविष्टि विवरण देखें' : 'Click to inspect Bank Statement entry'}
                          >
                            {line.description}
                          </button>
                          {topSuggestion && (
                            <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1 flex-wrap">
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span>
                                {isHindi ? 'सुझाया गया मिलान:' : 'Suggested Match:'}{' '}
                                <button
                                  type="button"
                                  onClick={() => setDrillVoucher(topSuggestion.voucher)}
                                  className="font-bold underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                                >
                                  {topSuggestion.voucher.voucherNumber}
                                </button>{' '}
                                ({topSuggestion.voucher.partyName || topSuggestion.voucher.type}) - {topSuggestion.score}%
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="p-3 font-mono text-[var(--text-muted)] text-[11px] whitespace-nowrap">
                          {line.referenceNo || '-'}
                        </td>

                        <td className="p-3 text-center whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold border ${
                            line.type === 'CREDIT' 
                              ? 'hv-pill-emerald' 
                              : 'hv-pill-rose'
                          }`}>
                            {line.type === 'CREDIT' ? 'CR (Deposit)' : 'DR (Withdrawal)'}
                          </span>
                        </td>

                        <td className={`p-3 text-right font-mono font-bold whitespace-nowrap ${
                          line.type === 'CREDIT' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                        }`}>
                          {formatCurrency(line.amount, data.company.currency)}
                        </td>

                        <td className="p-3 whitespace-nowrap">
                          {isReconciled ? (
                            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-bold text-xs">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>{isHindi ? 'समाधान पूर्ण' : 'Reconciled'}</span>
                              {matchedVoucher && (
                                <button
                                  type="button"
                                  onClick={() => setDrillVoucher(matchedVoucher)}
                                  className="text-[10px] text-indigo-600 dark:text-indigo-400 font-mono hover:underline cursor-pointer"
                                  title={isHindi ? 'मिलान किया गया वाउचर खोलें' : 'Click to inspect matched voucher'}
                                >
                                  ({matchedVoucher.voucherNumber})
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 text-amber-500 font-semibold text-xs">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              <span>{isHindi ? 'लंबित' : 'Pending Match'}</span>
                            </div>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="p-3 text-right whitespace-nowrap">
                          {(() => {
                            const items: RowActionItem[] = [
                              {
                                id: 'match',
                                label: isHindi ? 'वाउचर से मिलान करें' : 'Match with Voucher',
                                icon: <CheckCircle2 className="w-3.5 h-3.5" />,
                                variant: 'primary',
                                hidden: !(perms.canReconcileBank && !isReconciled),
                                onClick: () => setMatchingStatementLine(line),
                              },
                              {
                                id: 'create-voucher',
                                label: isHindi ? '+ नया वाउचर बनाएं' : '+ Create Voucher',
                                icon: <Plus className="w-3.5 h-3.5" />,
                                variant: 'success',
                                hidden: !(perms.canReconcileBank && !isReconciled),
                                onClick: () => {
                                  setQuickVoucherLine(line);
                                  setQuickVoucherType(line.type === 'DEBIT' ? 'PAYMENT' : 'RECEIPT');
                                },
                              },
                              {
                                id: 'unmatch',
                                label: isHindi ? 'अन-मैच करें' : 'Unmatch Entry',
                                icon: <RefreshCw className="w-3.5 h-3.5" />,
                                variant: 'warning',
                                hidden: !(perms.canReconcileBank && isReconciled),
                                onClick: () => onReconcileMatch(line.id, 'VOUCHER', ''),
                              },
                              {
                                id: 'delete',
                                label: isHindi ? 'प्रविष्टि हटाएँ' : 'Delete Statement Line',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger',
                                dividerBefore: true,
                                hidden: !(onDeleteStatementLine && perms.canDeleteRecords),
                                onClick: () => onDeleteStatementLine?.(line.id),
                              },
                            ];
                            return items.some((i) => !i.hidden) ? (
                              <RowActionsMenu
                                label={isHindi ? 'एक्शन' : 'Actions'}
                                items={items}
                              />
                            ) : (
                              <span className="text-[10px] text-[var(--text-muted)] font-semibold">
                                {isHindi ? 'रीड-ओनली' : 'View Only'}
                              </span>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

        </div>
      )}

      {/* TAB 2: STATEMENT REGISTER */}
      {activeTab === 'STATEMENT' && (
        <div className="flex flex-col hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 p-4 gap-3">
          <div className="shrink-0 flex items-center justify-between pb-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-500" />
              <span>{isHindi ? 'बैंक स्टेटमेंट सम्पूर्ण लेजर' : 'Bank Statement Full Ledger'}</span>
            </h3>
            {perms.canReconcileBank && (
              <button
                onClick={() => setShowImportModal(true)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-bold px-3 py-1.5 rounded-xl transition"
              >
                {isHindi ? '+ नया स्टेटमेंट जोड़ें' : '+ Import More'}
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 uppercase text-[10px] font-bold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3 w-28 whitespace-nowrap">{isHindi ? 'दिनांक' : 'Date'}</th>
                  <th className="p-3 min-w-[200px]">{isHindi ? 'विवरण' : 'Particulars'}</th>
                  <th className="p-3 w-32 whitespace-nowrap">{isHindi ? 'Ref / UTR' : 'Ref No'}</th>
                  <th className="p-3 w-28 text-right whitespace-nowrap text-rose-700 dark:text-rose-300">{isHindi ? 'डेबिट / Withdrawal' : 'Debit (Dr)'}</th>
                  <th className="p-3 w-28 text-right whitespace-nowrap text-emerald-700 dark:text-emerald-300">{isHindi ? 'क्रेडिट / Deposit' : 'Credit (Cr)'}</th>
                  <th className="p-3 w-32 text-right whitespace-nowrap">{isHindi ? 'रनिंग बैलेंस' : 'Running Balance'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 hv-surface">
                {periodScopedStatementLines.map(l => (
                  <tr
                    key={l.id}
                    onClick={() => setDrillLine(l)}
                    className="hover:bg-[var(--hover-surface)] cursor-pointer transition"
                  >
                    <td className="p-3 font-mono text-[var(--text-secondary)] whitespace-nowrap">{l.date}</td>
                    <td className="p-3 text-[var(--text-primary)] min-w-[200px] font-medium hover:underline hover:text-indigo-600 dark:hover:text-indigo-400">{l.description}</td>
                    <td className="p-3 font-mono text-[var(--text-muted)] text-[11px] whitespace-nowrap">{l.referenceNo || '-'}</td>
                    <td className="p-3 text-right font-mono text-rose-500 whitespace-nowrap">
                      {l.type === 'DEBIT' ? formatCurrency(l.amount, data.company.currency) : '-'}
                    </td>
                    <td className="p-3 text-right font-mono text-emerald-500 whitespace-nowrap">
                      {l.type === 'CREDIT' ? formatCurrency(l.amount, data.company.currency) : '-'}
                    </td>
                    <td className="p-3 text-right font-mono text-[var(--text-primary)] font-bold whitespace-nowrap">
                      {l.runningBalance !== undefined ? formatCurrency(l.runningBalance, data.company.currency) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: BOOKS BANK VOUCHERS */}
      {activeTab === 'BOOKS' && renderBooksVouchersSection(false)}

      {/* TAB 4: OFFICIAL BRS AUDIT REPORT (Printable) */}
      {activeTab === 'REPORT' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 hv-surface border border-[var(--border-primary)] p-4 rounded-2xl no-print shadow-lg">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Printer className="w-4 h-4 text-emerald-500" />
                <span>{isHindi ? 'आधिकारिक BRS ऑडिट रिपोर्ट पूर्वावलोकन' : 'Official BRS Audit Report Preview'}</span>
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {isHindi ? 'लेजर और बैंक स्टेटमेंट का प्रमाणित समाधान विवरण' : 'Certified reconciliation statement for management & tax auditors'}
              </p>
            </div>
            {perms.canExportData && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBrsPrintConfig(prev => !prev)}
                  className={`flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl border transition cursor-pointer ${
                    showBrsPrintConfig
                      ? 'hv-pill-amber'
                      : 'bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'प्रिंट सेटिंग्स' : 'Print Config'}</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    setIsDownloadingBrsPdf(true);
                    const brsPaper =
                      brsPrintConfig.defaultPaperSize === 'A5'
                        ? 'A5'
                        : brsPrintConfig.defaultPaperSize === 'Letter'
                        ? 'Letter'
                        : 'A4';
                    await exportElementToPdf('printable-brs-report', {
                      filename: `BRS_Statement_${selectedBank?.name || 'Bank'}_${new Date().toISOString().split('T')[0]}`,
                      paperSize: brsPaper,
                      orientation: brsPrintConfig.printOrientation,
                      marginMode: brsPrintConfig.printMargins,
                      scale: 2
                    });
                    setIsDownloadingBrsPdf(false);
                  }}
                  disabled={isDownloadingBrsPdf}
                  className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-extrabold px-3.5 py-2 rounded-xl shadow-md transition cursor-pointer disabled:opacity-60"
                >
                  {isDownloadingBrsPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  <span>{isDownloadingBrsPdf ? (isHindi ? 'PDF बन रहा है...' : 'Saving PDF...') : (isHindi ? 'PDF डाउनलोड' : 'Download PDF')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const printArea = document.getElementById('printable-brs-report');
                    if (!printArea) return;
                    const blob = new Blob([`<!DOCTYPE html><html><head><title>BRS Report - ${getSafeCompanyDisplayName(data.company)}</title><style>body{font-family:sans-serif;padding:25px;color:#0f172a;}table{width:100%;border-collapse:collapse;margin-top:15px;font-size:12px;}th,td{padding:8px;border:1px solid #cbd5e1;}.text-right{text-align:right;}.mono{font-family:monospace;}</style></head><body>${printArea.innerHTML}</body></html>`], { type: 'text/html;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `BRS_Report_${new Date().toISOString().split('T')[0]}.html`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                  }}
                  className="flex items-center gap-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-sky-500" />
                  <span>HTML</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    printDomElement('printable-brs-report', {
                      paperSize:
                        brsPrintConfig.defaultPaperSize === 'A5'
                          ? 'A5'
                          : brsPrintConfig.defaultPaperSize === 'Letter'
                          ? 'Letter'
                          : 'A4',
                      orientation: brsPrintConfig.printOrientation,
                      marginMode: brsPrintConfig.printMargins,
                      title: `BRS Report - ${getSafeCompanyDisplayName(data.company)}`
                    })
                  }
                  className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-extrabold px-4 py-2 rounded-xl shadow-md transition cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isHindi ? 'प्रिंट करें' : 'Print'}</span>
                </button>
              </div>
            )}
          </div>

          {showBrsPrintConfig && (
            <div className="rounded-2xl overflow-hidden border border-[var(--border-primary)] no-print">
              <PrintConfigPanel
                config={brsPrintConfig}
                onChange={setBrsPrintConfig}
                isHindi={isHindi}
                docKind="brs"
              />
            </div>
          )}

          <div
            id="printable-brs-report"
            style={{
              fontSize: brsPrintConfig.printFontScale === 'compact' ? '92%' : brsPrintConfig.printFontScale === 'large' ? '108%' : undefined
            }}
            className={`printable-area bg-white text-slate-900 rounded-2xl shadow-2xl space-y-6 max-w-4xl mx-auto font-sans border border-slate-200 ${getPaperPaddingClass(brsPrintConfig.printMargins)} ${getPaperWidthClass(brsPrintConfig.defaultPaperSize === 'A5' ? 'A5' : 'A4', brsPrintConfig.printOrientation)}`}
          >
          
          {/* Report Header */}
          <div className="text-center border-b pb-4">
            {brsPrintConfig.showCompanyLogoOnPrint && data.company.logoUrl && (
              <img src={data.company.logoUrl} alt={getSafeCompanyDisplayName(data.company)} className="max-h-12 mx-auto mb-2 object-contain" />
            )}
            <h2 className="text-xl font-extrabold uppercase tracking-wide">{getSafeCompanyDisplayName(data.company)}</h2>
            <p className="text-xs text-slate-600">
              {formatCompanyFullAddress(data.company) || data.company.address} {data.company.gstin ? `| GSTIN: ${data.company.gstin}` : ''}
            </p>
            {formatCompanyContactLine(data.company, ' | ') && (
              <p className="text-[11px] text-slate-500 mt-0.5">{formatCompanyContactLine(data.company, ' | ')}</p>
            )}
            <h3 className="text-base font-bold text-indigo-900 mt-2">
              {isHindi ? 'बैंक समाधान विवरण (Bank Reconciliation Statement)' : 'BANK RECONCILIATION STATEMENT (BRS)'}
            </h3>
            <p className="text-xs text-slate-500 font-medium">
              As on: {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} | Bank: <strong>{selectedBank?.name}</strong>
            </p>
          </div>

          {/* BRS Mathematical Table */}
          <div className="space-y-4 text-xs overflow-x-auto w-full">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b-2 border-slate-900 font-bold text-slate-800 uppercase">
                  <th className="py-2 text-left">{isHindi ? 'विवरण' : 'Particulars'}</th>
                  <th className="py-2 text-right w-36">{isHindi ? 'राशि (₹)' : 'Amount (₹)'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                
                {/* 1. Books Balance */}
                <tr className="font-bold bg-slate-50">
                  <td className="py-2.5">
                    {isHindi ? '1. कंपनी बहीखाते अनुसार बैंक शेष (Balance as per Books):' : '1. Balance as per Company Books:'}
                  </td>
                  <td className="py-2.5 text-right font-mono font-extrabold text-sm">
                    {formatCurrency(balances.bookBalance, data.company.currency)}
                  </td>
                </tr>

                {/* 2. Add: Uncleared Credits in Bank */}
                <tr>
                  <td className="py-2 pl-4 text-slate-700">
                    (+) {isHindi ? 'बैंक में जमा हुई राशि जो बहियों में दर्ज नहीं थी (Amounts Credited in Bank):' : 'Amounts Credited directly in Bank Statement:'}
                  </td>
                  <td className="py-2 text-right font-mono text-emerald-700">
                    +{formatCurrency(balances.unreconciledCredits, data.company.currency)}
                  </td>
                </tr>

                {/* 3. Less: Uncleared Debits in Bank */}
                <tr>
                  <td className="py-2 pl-4 text-slate-700">
                    (-) {isHindi ? 'बैंक द्वारा काटी गई राशि / बैंक शुल्क जो बहियों में दर्ज नहीं थे (Bank Debits/Charges):' : 'Direct Debits / Bank Charges not yet in books:'}
                  </td>
                  <td className="py-2 text-right font-mono text-rose-700">
                    -{formatCurrency(balances.unreconciledDebits, data.company.currency)}
                  </td>
                </tr>

                {/* 4. Calculated Reconciled Balance */}
                <tr className="font-extrabold bg-indigo-50/50 border-t-2 border-slate-400">
                  <td className="py-2.5 text-indigo-950">
                    {isHindi ? 'समायोजित शेष (Reconciled Bank Balance):' : 'Reconciled Bank Balance:'}
                  </td>
                  <td className="py-2.5 text-right font-mono font-extrabold text-indigo-950">
                    {formatCurrency(balances.statementClosingBalance, data.company.currency)}
                  </td>
                </tr>

                {/* 5. Statement Balance Comparison */}
                <tr className="font-bold bg-emerald-50 text-emerald-950">
                  <td className="py-2.5">
                    {isHindi ? '2. बैंक स्टेटमेंट/पासबुक अनुसार शेष (Balance as per Statement):' : '2. Balance as per Bank Statement / Passbook:'}
                  </td>
                  <td className="py-2.5 text-right font-mono font-extrabold text-sm">
                    {formatCurrency(balances.statementClosingBalance, data.company.currency)}
                  </td>
                </tr>

                {/* 6. Net Difference */}
                <tr className="font-extrabold border-t-2 border-b-2 border-slate-900">
                  <td className="py-3">
                    {isHindi ? 'शुद्ध समाधान अंतर (Net BRS Difference):' : 'NET BRS DIFFERENCE:'}
                  </td>
                  <td className="py-3 text-right font-mono text-sm">
                    {balances.difference < 0.05 ? '₹ 0.00 (NIL)' : formatCurrency(balances.difference, data.company.currency)}
                  </td>
                </tr>

              </tbody>
            </table>
          </div>

          {/* Signatures & Certification */}
          {brsPrintConfig.showAuthorizedSignatory && (
            <div className="pt-8 flex justify-between items-end text-xs text-slate-700 border-t footer">
              <div className="text-center">
                <div className="w-40 border-b border-slate-400 mb-1"></div>
                <span>{isHindi ? 'तैयारकर्ता (Prepared By)' : 'Prepared By Accountant'}</span>
              </div>
              <div className="text-center">
                <div className="w-40 border-b border-slate-400 mb-1"></div>
                <span>{isHindi ? 'सत्यापितकर्ता / CA (Auditor Sign)' : 'Auditor / Authorized Signatory'}</span>
              </div>
            </div>
          )}

          {/* Print Button */}
          {perms.canExportData && (
            <div className="text-center pt-4 no-print">
              <button
                onClick={() =>
                  printDomElement('printable-brs-report', {
                    paperSize: brsPrintConfig.defaultPaperSize === 'A5' ? 'A5' : 'A4',
                    orientation: brsPrintConfig.printOrientation,
                    marginMode: brsPrintConfig.printMargins,
                    title: `BRS Report - ${getSafeCompanyDisplayName(data.company)}`
                  })
                }
                className="bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-6 py-2.5 rounded-xl text-xs flex items-center gap-2 mx-auto transition cursor-pointer shadow-sm"
              >
                <Printer className="w-4 h-4" />
                <span>{isHindi ? 'यह BRS रिपोर्ट प्रिंट करें (Print Report)' : 'Print BRS Statement'}</span>
              </button>
            </div>
          )}

        </div>
      </div>
      )}

      {/* MODAL 1: IMPORT BANK STATEMENT */}
      {showImportModal && (
        <BankStatementImportUtility
          data={data}
          isHindi={isHindi}
          onImportStatementLines={(lines) => {
            if (onBatchAddStatementLines) {
              onBatchAddStatementLines(lines);
            } else {
              lines.forEach(l => onAddStatementLine(l));
            }
            setActiveBankScans(listActiveTempScans('BANK_STATEMENT'));
            onScanVaultUpdated?.();
            setShowImportModal(false);
          }}
          onPostBankVouchersBatch={onPostBankVouchersBatch}
          onCreateBankLedgerQuick={onCreateBankLedgerQuick}
          allowAiScanner={allowAiScanner}
          aiScannerLockReason={aiScannerLockReason}
          onUpgradePlan={onUpgradePlan}
          onScanVaultUpdated={() => {
            setActiveBankScans(listActiveTempScans('BANK_STATEMENT'));
            onScanVaultUpdated?.();
          }}
          onClose={() => {
            setActiveBankScans(listActiveTempScans('BANK_STATEMENT'));
            setShowImportModal(false);
          }}
        />
      )}

      {/* MODAL 2: MANUAL MATCH MODAL */}
      {matchingStatementLine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="hv-surface border border-[var(--border-subtle)] w-full max-w-2xl rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-[var(--text-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{isHindi ? 'स्टेटमेंट प्रविष्टि का वाउचर से मिलान' : 'Match Statement Entry with Book Voucher'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setMatchingStatementLine(null)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-primary)] transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Target Statement Line Info */}
            <div className="hv-elevated p-3.5 rounded-xl border border-[var(--border-subtle)] space-y-1">
              <div className="flex justify-between text-xs font-bold text-[var(--text-primary)]">
                <span>{matchingStatementLine.description}</span>
                <span className={matchingStatementLine.type === 'CREDIT' ? 'text-emerald-500' : 'text-rose-500'}>
                  {formatCurrency(matchingStatementLine.amount, data.company.currency)} ({matchingStatementLine.type})
                </span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] font-mono">
                Date: {matchingStatementLine.date} | Ref: {matchingStatementLine.referenceNo || 'N/A'}
              </div>
            </div>

            {/* Matching Suggestions List */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[var(--text-secondary)]">
                {isHindi ? 'उपलब्ध वाउचर्स (Available Book Vouchers):' : 'Select Matching Voucher from Books:'}
              </h4>

              <div className="max-h-60 overflow-y-auto space-y-2">
                {bankBookVouchers
                  .filter(v => !v.isReconciled)
                  .map(v => {
                    const isExactAmt = Math.abs(v.totalAmount - matchingStatementLine.amount) < 0.01;
                    return (
                      <div
                        key={v.id}
                        onClick={() => {
                          onReconcileMatch(matchingStatementLine.id, 'VOUCHER', v.id);
                          setMatchingStatementLine(null);
                        }}
                        className={`p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                          isExactAmt 
                            ? 'hv-pill-emerald' 
                            : 'hv-elevated border-[var(--border-subtle)] hover:bg-[var(--hover-surface)]'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                            <span>{v.voucherNumber} ({v.type})</span>
                            {isExactAmt && (
                              <span className="hv-pill-emerald border text-[10px] px-1.5 py-0.2 rounded font-bold">
                                {isHindi ? 'सटीक राशि' : 'Exact Amount'}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] font-mono">
                            {v.date} | {v.partyName || v.narration}
                          </div>
                        </div>

                        <div className="text-right font-mono font-bold text-[var(--text-primary)] text-xs">
                          {formatCurrency(v.totalAmount, data.company.currency)}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setMatchingStatementLine(null)}
                className="bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] px-4 py-2 rounded-xl text-xs font-bold transition"
              >
                {isHindi ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: QUICK CREATE MISSING VOUCHER */}
      {quickVoucherLine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="hv-surface border border-[var(--border-subtle)] w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4 text-[var(--text-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-500" />
                <span>{isHindi ? 'स्टेटमेंट लाइन से सीधे वाउचर बनाएं' : 'Create Missing Voucher'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setQuickVoucherLine(null)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-primary)] transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="hv-elevated p-3 rounded-xl border border-[var(--border-subtle)] text-xs space-y-1">
              <div className="text-[var(--text-primary)] font-bold">{quickVoucherLine.description}</div>
              <div className="text-[var(--text-muted)] font-mono flex justify-between">
                <span>Date: {quickVoucherLine.date}</span>
                <span className={quickVoucherLine.type === 'CREDIT' ? 'text-emerald-500 font-bold' : 'text-rose-500 font-bold'}>
                  {formatCurrency(quickVoucherLine.amount, data.company.currency)} ({quickVoucherLine.type})
                </span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[var(--text-secondary)] font-semibold mb-1 block">
                  {isHindi ? 'विपरीत खाता (Counter Ledger Account):' : 'Counter Ledger Account:'}
                </label>
                <select
                  value={quickTargetAccountId}
                  onChange={(e) => setQuickTargetAccountId(e.target.value)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-2.5 focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                >
                  <option value="">-- {isHindi ? 'खाता चुनें' : 'Select Account'} --</option>
                  {data.accounts.filter(acc => !acc.isGroup && acc.id !== selectedBank?.id).map(acc => (
                    <option key={acc.id} value={acc.id}>
                      [{acc.code}] {acc.name} ({acc.category}){isCashOrBankLedger(acc) ? ' → Contra' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setQuickVoucherLine(null)}
                className="bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] px-4 py-2 rounded-xl text-xs font-bold transition"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleExecuteCreateQuickVoucher}
                className="bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white px-5 py-2 rounded-xl text-xs font-extrabold transition shadow-lg shadow-emerald-600/30"
              >
                {isHindi ? 'वाउचर बनाएं व समाधान करें' : 'Post & Reconcile'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Voucher Drilldown Modal */}
      {drillVoucher && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDrillVoucher(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-xl rounded-2xl p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-extrabold text-sm text-indigo-700 dark:text-indigo-300">
                    {drillVoucher.voucherNumber}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60">
                    {drillVoucher.type}
                  </span>
                  {drillVoucher.isReconciled && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                      Reconciled
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {drillVoucher.date} {drillVoucher.referenceNo ? `· Ref/UTR: ${drillVoucher.referenceNo}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrillVoucher(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 min-w-0">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Party / Payee</div>
                <div className="font-bold text-slate-900 dark:text-white truncate mt-0.5">{drillVoucher.partyName || '—'}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 min-w-0 text-right">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total Amount</div>
                <div className="font-mono font-extrabold text-indigo-700 dark:text-indigo-300 mt-0.5 truncate">
                  {formatCurrency(drillVoucher.totalAmount, data.company.currency)}
                </div>
              </div>
            </div>

            {drillVoucher.narration && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                <span className="font-bold block text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">Narration</span>
                {drillVoucher.narration}
              </div>
            )}

            {(drillVoucher.entries || []).length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase font-bold">
                    <tr>
                      <th className="p-2.5">Ledger Account</th>
                      <th className="p-2.5 text-right">Debit</th>
                      <th className="p-2.5 text-right">Credit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                    {(drillVoucher.entries || []).map((entry, idx) => (
                      <tr key={idx}>
                        <td className="p-2.5 font-sans font-medium text-slate-900 dark:text-slate-100">
                          {entry.accountName || data.accounts.find(a => a.id === entry.accountId)?.name || entry.accountId}
                        </td>
                        <td className="p-2.5 text-right text-emerald-700 dark:text-emerald-300">
                          {entry.debit > 0 ? formatCurrency(entry.debit, data.company.currency) : '—'}
                        </td>
                        <td className="p-2.5 text-right text-rose-700 dark:text-rose-300">
                          {entry.credit > 0 ? formatCurrency(entry.credit, data.company.currency) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              {perms.canCreateEditVouchers && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingVoucher(drillVoucher);
                    setDrillVoucher(null);
                  }}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5 shadow-sm transition"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'वाउचर संपादित करें' : 'Edit Voucher'}</span>
                </button>
              )}
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => {
                    setDrillVoucher(null);
                    onNavigateTab('vouchers');
                  }}
                  className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isHindi ? 'वाउचर रजिस्टर खोलें →' : 'Open Vouchers →'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrillVoucher(null)}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                {isHindi ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bank Statement Line Drilldown Modal */}
      {drillLine && (() => {
        const linkedVoucher = drillLine.matchedVoucherId
          ? data.vouchers.find(v => v.id === drillLine.matchedVoucherId)
          : null;
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setDrillLine(null)}
          >
            <div
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-lg rounded-2xl p-5 shadow-2xl space-y-4 text-slate-900 dark:text-slate-100"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 dark:text-white break-words">{drillLine.description}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-mono mt-0.5">
                    {drillLine.date} {drillLine.referenceNo ? `· Ref: ${drillLine.referenceNo}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrillLine(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Type</div>
                  <div className={`font-bold mt-0.5 ${drillLine.type === 'CREDIT' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    {drillLine.type === 'CREDIT' ? 'CR (Deposit)' : 'DR (Withdrawal)'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-right">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Amount</div>
                  <div className={`font-mono font-extrabold mt-0.5 ${drillLine.type === 'CREDIT' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    {formatCurrency(drillLine.amount, data.company.currency)}
                  </div>
                </div>
              </div>

              {linkedVoucher && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-emerald-800 dark:text-emerald-200">Matched Voucher: {linkedVoucher.voucherNumber}</div>
                    <div className="text-emerald-700 dark:text-emerald-300 truncate">{linkedVoucher.partyName || linkedVoucher.narration}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {perms.canCreateEditVouchers && (
                      <button
                        type="button"
                        onClick={() => {
                          setDrillLine(null);
                          setEditingVoucher(linkedVoucher);
                        }}
                        className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg font-extrabold cursor-pointer flex items-center gap-1"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>{isHindi ? 'संपादित' : 'Edit'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDrillLine(null);
                        setDrillVoucher(linkedVoucher);
                      }}
                      className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white rounded-lg font-bold shrink-0 cursor-pointer"
                    >
                      Inspect →
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDrillLine(null)}
                  className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isHindi ? 'बंद करें' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Full Edit Voucher Modal (searchable Party & Ledger, Debit/Credit lines, preserve reconciliation) */}
      {editingVoucher && (
        <VoucherEditModal
          voucher={editingVoucher}
          data={data}
          isHindi={isHindi}
          onSave={(updated) => {
            onQuickCreateBankChargeVoucher(updated);
            setEditingVoucher(null);
            setBrsAlert(
              isHindi
                ? `वाउचर ${updated.voucherNumber} सफलतापूर्वक अपडेट हो गया।`
                : `Voucher ${updated.voucherNumber} updated successfully across Vouchers & Bank Reconciliation.`
            );
          }}
          onClose={() => setEditingVoucher(null)}
        />
      )}
    </div>
  );
};
