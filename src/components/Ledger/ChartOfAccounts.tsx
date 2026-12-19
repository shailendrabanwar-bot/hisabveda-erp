import React, { useState, useMemo, useEffect } from 'react';
import { 
  BookOpen, 
  Plus, 
  Search, 
  ArrowRight, 
  FolderTree, 
  Layers, 
  ListTree,
  ChevronRight, 
  ChevronDown,
  CheckCircle2,
  FolderPlus,
  CornerDownRight,
  Info,
  Printer,
  Edit3,
  Trash2,
  Eye,
  AlertCircle,
  GitMerge,
  Sparkles,
  X,
  FileSpreadsheet
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { AppData, Account, AccountCategory, AccountGroup, UserRole } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { calculateAccountBalances, calculateAllPartyOutstandings } from '../../utils/accounting';
import {
  findDuplicateLedgersAndParties,
  findEmptyDefaultSystemLedgers,
} from '../../utils/ledgerDeduplicator';
import { printHtmlDocument } from '../../utils/printReport';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';

interface ChartOfAccountsProps {
  data: AppData;
  isHindi: boolean;
  onSelectAccountLedger: (accId: string) => void;
  onAddAccount: (acc: Account) => void;
  onUpdateAccount?: (acc: Account) => void;
  onDeleteAccount?: (accId: string) => void;
  onAddGroup?: (group: AccountGroup) => void;
  onDeleteGroup?: (groupId: string) => void;
  onMergeDuplicateLedgers?: (
    selectedClusterIds?: string[],
    balanceStrategy?: 'KEEP_PRIMARY_OR_NONZERO' | 'SUM'
  ) => { mergedAccountsCount: number; mergedPartiesCount: number; relinkedEntriesCount: number } | void;
  onPruneEmptySystemLedgers?: (accountIds?: string[]) => { removedCount: number } | void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
}

export const DEFAULT_GROUPS: AccountGroup[] = [
  { id: 'grp_cash_bank', code: 'GRP-101', name: 'Cash & Bank Accounts', category: 'ASSET', parentGroupName: 'Current Assets' },
  { id: 'grp_sundry_debtors', code: 'GRP-102', name: 'Sundry Debtors', category: 'ASSET', parentGroupName: 'Current Assets' },
  { id: 'grp_current_assets', code: 'GRP-103', name: 'Current Assets', category: 'ASSET' },
  { id: 'grp_fixed_assets', code: 'GRP-104', name: 'Fixed Assets', category: 'ASSET' },
  { id: 'grp_sundry_creditors', code: 'GRP-201', name: 'Sundry Creditors', category: 'LIABILITY', parentGroupName: 'Current Liabilities' },
  { id: 'grp_duties_taxes', code: 'GRP-202', name: 'Duties & Taxes', category: 'LIABILITY', parentGroupName: 'Current Liabilities' },
  { id: 'grp_statutory_payables', code: 'GRP-203', name: 'Statutory & Payroll Liabilities', category: 'LIABILITY', parentGroupName: 'Current Liabilities' },
  { id: 'grp_current_liabilities', code: 'GRP-204', name: 'Current Liabilities', category: 'LIABILITY' },
  { id: 'grp_loans_liabilities', code: 'GRP-205', name: 'Loans & Liabilities', category: 'LIABILITY' },
  { id: 'grp_direct_expenses', code: 'GRP-501', name: 'Direct Expenses', category: 'EXPENSE' },
  { id: 'grp_indirect_expenses', code: 'GRP-502', name: 'Indirect Expenses', category: 'EXPENSE' },
  { id: 'grp_employee_benefits', code: 'GRP-503', name: 'Employee Benefits & Salary Expense', category: 'EXPENSE', parentGroupName: 'Indirect Expenses' },
  { id: 'grp_direct_income', code: 'GRP-401', name: 'Direct Incomes', category: 'REVENUE' },
  { id: 'grp_indirect_income', code: 'GRP-402', name: 'Indirect Incomes', category: 'REVENUE' },
  { id: 'grp_capital', code: 'GRP-301', name: 'Capital Account', category: 'EQUITY' },
  { id: 'grp_reserves', code: 'GRP-302', name: 'Reserves & Surplus', category: 'EQUITY' }
];

export const ChartOfAccounts: React.FC<ChartOfAccountsProps> = ({
  data,
  isHindi,
  onSelectAccountLedger,
  onAddAccount,
  onUpdateAccount,
  onDeleteAccount,
  onAddGroup,
  onDeleteGroup,
  onMergeDuplicateLedgers,
  onPruneEmptySystemLedgers,
  activeUserRole,
  permissions
}) => {
  const perms = permissions || getRolePermissions(normalizeUserRole(activeUserRole || 'ADMIN'));
  const currency = data.company.currency;
  const balancesMap = useMemo(() => calculateAccountBalances(data), [data]);
  const partyOutstandingsMap = useMemo(() => calculateAllPartyOutstandings(data), [data]);

  const dupAudit = useMemo(() => findDuplicateLedgersAndParties(data), [data]);
  const emptyDefaultLedgers = useMemo(() => findEmptyDefaultSystemLedgers(data), [data]);

  const dismissedStorageKey = `hv_dismissed_merge_clusters_${data.company.id || 'default'}`;
  const [dismissedClusterIds, setDismissedClusterIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(dismissedStorageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [keptEmptyLedgerIds, setKeptEmptyLedgerIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(dismissedStorageKey);
      setDismissedClusterIds(raw ? JSON.parse(raw) : []);
    } catch {
      setDismissedClusterIds([]);
    }
  }, [dismissedStorageKey]);

  const dismissedSet = useMemo(() => new Set(dismissedClusterIds), [dismissedClusterIds]);
  const keptEmptySet = useMemo(() => new Set(keptEmptyLedgerIds), [keptEmptyLedgerIds]);

  const visibleAccountClusters = useMemo(
    () => dupAudit.accountClusters.filter(c => !dismissedSet.has(c.clusterId)),
    [dupAudit.accountClusters, dismissedSet]
  );
  const visiblePartyClusters = useMemo(
    () => dupAudit.partyClusters.filter(c => !dismissedSet.has(c.clusterId)),
    [dupAudit.partyClusters, dismissedSet]
  );
  const visibleEmptyDefaults = useMemo(
    () => emptyDefaultLedgers.filter(s => !keptEmptySet.has(s.account.id)),
    [emptyDefaultLedgers, keptEmptySet]
  );

  const visibleDuplicateCount =
    visibleAccountClusters.reduce((s, c) => s + (c.duplicateAccounts?.length || 0), 0) +
    visiblePartyClusters.reduce((s, c) => s + (c.duplicateParties?.length || 0), 0);
  const smartSuggestionBadgeCount = visibleDuplicateCount + visibleEmptyDefaults.length;

  const markClusterKeepSeparate = (clusterId: string) => {
    setDismissedClusterIds(prev => {
      const next = prev.includes(clusterId) ? prev : [...prev, clusterId];
      try {
        localStorage.setItem(dismissedStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setSelectedDupClusterIds(prev => prev.filter(id => id !== clusterId));
  };

  const resetDismissedSuggestions = () => {
    setDismissedClusterIds([]);
    setKeptEmptyLedgerIds([]);
    try {
      localStorage.removeItem(dismissedStorageKey);
    } catch {
      // ignore
    }
  };

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [coaViewMode, setCoaViewMode] = useState<'detailed' | 'condensed'>('detailed');

  // Alt+F1 Keyboard Shortcut for Condensed / Detailed Chart of Accounts View
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'F1' || e.code === 'F1')) {
        e.preventDefault();
        setCoaViewMode(prev => (prev === 'condensed' ? 'detailed' : 'condensed'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Modal States
  const [showAddAccountModal, setShowAddAccountModal] = useState(false);
  const [showAddGroupModal, setShowAddGroupModal] = useState(false);
  const [showDupAuditModal, setShowDupAuditModal] = useState(false);
  const [selectedDupClusterIds, setSelectedDupClusterIds] = useState<string[]>([]);
  const [dupMergeStrategy, setDupMergeStrategy] = useState<'KEEP_PRIMARY_OR_NONZERO' | 'SUM'>('KEEP_PRIMARY_OR_NONZERO');
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [summaryGroup, setSummaryGroup] = useState<{ name: string; accounts: Account[] } | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{ kind: 'GROUP' | 'ACCOUNT'; id: string; name: string } | null>(null);

  const openDupAuditModal = () => {
    const allIds = [
      ...visibleAccountClusters.map(c => c.clusterId),
      ...visiblePartyClusters.map(c => c.clusterId)
    ];
    setSelectedDupClusterIds(allIds);
    setShowDupAuditModal(true);
  };

  // New Group Form State
  const [grpCode, setGrpCode] = useState('');
  const [grpName, setGrpName] = useState('');
  const [grpCategory, setGrpCategory] = useState<AccountCategory | ''>('');
  const [grpParentId, setGrpParentId] = useState<string>(''); // empty string means Primary Group
  const [grpDescription, setGrpDescription] = useState('');

  // New Account / Sub-Ledger Form State
  const [accCode, setAccCode] = useState('');
  const [accName, setAccName] = useState('');
  const [accCategory, setAccCategory] = useState<AccountCategory | ''>('');
  const [accSelectedGroup, setAccSelectedGroup] = useState<string>('');
  const [accIsSubLedger, setAccIsSubLedger] = useState<boolean>(true);
  const [accAccountNumber, setAccAccountNumber] = useState<string>('');
  const [accOpeningBalance, setAccOpeningBalance] = useState<number>(0);
  const [accBalanceType, setAccBalanceType] = useState<'DR' | 'CR'>('DR');

  const openCreateGroupModal = () => {
    setGrpCode('');
    setGrpName('');
    setGrpCategory('');
    setGrpParentId('');
    setGrpDescription('');
    setShowAddGroupModal(true);
  };

  const openCreateAccountModal = () => {
    setAccCode('');
    setAccName('');
    setAccCategory('');
    setAccSelectedGroup('');
    setAccIsSubLedger(true);
    setAccAccountNumber('');
    setAccOpeningBalance(0);
    setAccBalanceType('DR');
    setShowAddAccountModal(true);
  };

  // Combined Account Groups
  const allGroups = useMemo(() => {
    const combined = [...DEFAULT_GROUPS];
    (data.accountGroups || []).forEach(g => {
      if (!combined.some(c => c.id === g.id || c.name.toLowerCase() === g.name.toLowerCase())) {
        combined.push(g);
      }
    });
    return combined;
  }, [data.accountGroups]);

  // Filtered Groups based on category
  const activeCategoryGroups = useMemo(() => {
    return allGroups.filter(g => grpCategory === g.category);
  }, [allGroups, grpCategory]);

  const groupByKeyMap = useMemo(() => {
    const map = new Map<string, AccountGroup>();
    for (const g of allGroups) {
      if (!map.has(g.name)) map.set(g.name, g);
      if (!map.has(g.id)) map.set(g.id, g);
    }
    return map;
  }, [allGroups]);

  const customGroupIdSet = useMemo(
    () => new Set((data.accountGroups || []).map(g => g.id)),
    [data.accountGroups]
  );

  const { customerPartiesCount, vendorPartiesCount } = useMemo(() => {
    let cust = 0;
    let vend = 0;
    for (const p of data.parties) {
      if (p.type === 'CUSTOMER' || p.type === 'BOTH') cust++;
      if (p.type === 'VENDOR' || p.type === 'BOTH') vend++;
    }
    return { customerPartiesCount: cust, vendorPartiesCount: vend };
  }, [data.parties]);

  const filteredAccounts = useMemo(() => {
    const q = search.toLowerCase();
    return data.accounts.filter(a => {
      const matchesCat = selectedCategory === 'ALL' || a.category === selectedCategory;
      if (!matchesCat) return false;
      if (!search) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.code.includes(search) ||
        (a.mainGroup || '').toLowerCase().includes(q) ||
        a.subCategory.toLowerCase().includes(q)
      );
    });
  }, [data.accounts, selectedCategory, search]);

  // Group accounts by Main Group
  const groupedMap = useMemo(() => {
    const map = new Map<string, Account[]>();
    filteredAccounts.forEach(acc => {
      const groupKey = acc.mainGroup || acc.subCategory || 'General Accounts';
      if (!map.has(groupKey)) {
        map.set(groupKey, []);
      }
      map.get(groupKey)!.push(acc);
    });
    return map;
  }, [filteredAccounts]);

  // Print Chart of Accounts Statement (Condensed Group Summary or Detailed Sub-Ledgers)
  const handlePrintChartOfAccounts = () => {
    const isCondensedPrint = coaViewMode === 'condensed';
    const tableHeaderHtml = isCondensedPrint
      ? `
        <tr>
          <th style="width: 45px;">#</th>
          <th>Primary / Account Group Head</th>
          <th>Category</th>
          <th class="text-right">Ledgers</th>
          <th class="text-right">Opening Balance</th>
          <th class="text-right">Net Current Balance</th>
        </tr>
      `
      : `
        <tr>
          <th style="width: 80px;">Code</th>
          <th>Sub-Ledger Account Name</th>
          <th>Category</th>
          <th>Group / Sub-Group</th>
          <th class="text-right">Opening Balance</th>
          <th class="text-right">Net Current Balance</th>
        </tr>
      `;

    const tableBodyHtml = isCondensedPrint
      ? Array.from(groupedMap.entries()).map(([groupName, accs], idx) => {
          const matchedGroupObj = groupByKeyMap.get(groupName);
          const grpCat = accs[0]?.category || matchedGroupObj?.category || 'EXPENSE';
          let openSigned = 0;
          let netSigned = 0;
          accs.forEach(acc => {
            openSigned += acc.balanceType === 'CR' ? -(acc.openingBalance || 0) : (acc.openingBalance || 0);
            const b = balancesMap.get(acc.id);
            if (b) {
              netSigned += b.balanceType === 'CR' ? -b.netBalance : b.netBalance;
            }
          });
          return `
            <tr>
              <td class="font-mono">${idx + 1}</td>
              <td><b>${groupName}</b>${matchedGroupObj?.parentGroupName ? ` <span style="color:#64748b;font-size:10px;">(Under: ${matchedGroupObj.parentGroupName})</span>` : ''}</td>
              <td>${grpCat}</td>
              <td class="text-right font-mono">${accs.length}</td>
              <td class="text-right font-mono">${formatCurrency(Math.abs(openSigned), currency)} (${openSigned >= 0 ? 'DR' : 'CR'})</td>
              <td class="text-right font-mono" style="font-weight: bold;">${formatCurrency(Math.abs(netSigned), currency)} (${netSigned >= 0 ? 'DR' : 'CR'})</td>
            </tr>
          `;
        }).join('')
      : Array.from(groupedMap.entries()).map(([groupName, accs]) => `
          <tr class="group-row">
            <td colspan="6">Group: ${groupName} (${accs.length} Ledgers)</td>
          </tr>
          ${accs.map(acc => {
            const balInfo = balancesMap.get(acc.id);
            return `
              <tr>
                <td class="font-mono" style="font-weight: bold;">${acc.code}</td>
                <td>${acc.name} ${acc.accountNumber ? `(A/c No: ${acc.accountNumber})` : ''}</td>
                <td>${acc.category}</td>
                <td>${acc.subCategory}</td>
                <td class="text-right font-mono">${formatCurrency(acc.openingBalance, currency)} (${acc.balanceType})</td>
                <td class="text-right font-mono" style="font-weight: bold;">${formatCurrency(balInfo?.netBalance || 0, currency)} (${balInfo?.balanceType || 'DR'})</td>
              </tr>
            `;
          }).join('')}
        `).join('');

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Chart of Accounts (${isCondensedPrint ? 'Condensed' : 'Detailed'}) - ${getSafeCompanyDisplayName(data.company)}</title>
          <style>
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 25px; color: #0f172a; font-size: 11px; }
            .header { border-bottom: 2px solid #334155; padding-bottom: 10px; margin-bottom: 15px; }
            h1 { font-size: 18px; margin: 0; text-transform: uppercase; color: #1e293b; }
            .sub { font-size: 11px; color: #64748b; margin-top: 3px; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 11px; }
            th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
            th { background-color: #f1f5f9; font-weight: bold; text-transform: uppercase; }
            .group-row { background-color: #e2e8f0; font-weight: bold; color: #1e293b; }
            .text-right { text-align: right; }
            .font-mono { font-family: monospace; }
            @media print {
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${getSafeCompanyDisplayName(data.company)}</h1>
            <div class="sub">Chart of Accounts (${isCondensedPrint ? 'Condensed Group-Wise Summary' : 'Detailed Sub-Ledger Directory'}) | Date: ${new Date().toLocaleDateString()}</div>
          </div>
          <table>
            <thead>
              ${tableHeaderHtml}
            </thead>
            <tbody>
              ${tableBodyHtml}
            </tbody>
          </table>
          <script>
            window.onload = function() {
              window.print();
            }
          </script>
        </body>
      </html>
    `;
    printHtmlDocument(html);
  };

  // Export Chart of Accounts to Clean Tabular Excel (.xlsx)
  const round2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;

  const handleExportChartOfAccountsExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Primary & Sub-Groups Summary
    const groupHeaders = [
      'Group Name',
      'Parent Group',
      'Category',
      'Ledgers Count',
      'Opening Balance',
      'Opening Dr/Cr',
      'Current Net Balance',
      'Current Dr/Cr'
    ];
    const groupRows: (string | number)[][] = Array.from(groupedMap.entries()).map(([groupName, accs]) => {
      const matchedGroupObj = groupByKeyMap.get(groupName);
      const grpCat = accs[0]?.category || matchedGroupObj?.category || 'EXPENSE';
      let openSigned = 0;
      let netSigned = 0;
      accs.forEach(acc => {
        openSigned += acc.balanceType === 'CR' ? -(acc.openingBalance || 0) : (acc.openingBalance || 0);
        const b = balancesMap.get(acc.id);
        if (b) {
          netSigned += b.balanceType === 'CR' ? -b.netBalance : b.netBalance;
        }
      });
      return [
        groupName,
        matchedGroupObj?.parentGroupName || '',
        grpCat,
        accs.length,
        round2(Math.abs(openSigned)),
        openSigned >= 0 ? 'DR' : 'CR',
        round2(Math.abs(netSigned)),
        netSigned >= 0 ? 'DR' : 'CR'
      ];
    });
    const wsGroups = XLSX.utils.aoa_to_sheet([groupHeaders, ...groupRows]);
    wsGroups['!cols'] = [{ wch: 30 }, { wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 14 }, { wch: 20 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsGroups, 'Groups_Summary');

    // Sheet 2: Detailed Ledgers & Party Sub-Ledgers
    const ledgerHeaders = [
      'Code',
      'Ledger / Party Name',
      'Record Kind',
      'Category',
      'Primary / Main Group',
      'Sub-Group / Sub-Category',
      'Bank A/c / GSTIN',
      'Opening Balance',
      'Opening Dr/Cr',
      'Current Net Balance',
      'Current Dr/Cr'
    ];
    const ledgerRows: (string | number)[][] = [];
    Array.from(groupedMap.entries()).forEach(([groupName, accs]) => {
      accs.forEach(acc => {
        const balInfo = balancesMap.get(acc.id);
        ledgerRows.push([
          acc.code,
          acc.name,
          'LEDGER',
          acc.category,
          acc.mainGroup || groupName,
          acc.subCategory || '',
          acc.accountNumber || '',
          round2(acc.openingBalance || 0),
          acc.balanceType || 'DR',
          round2(balInfo?.netBalance || 0),
          balInfo?.balanceType || 'DR'
        ]);
      });

      const grpLower = groupName.toLowerCase();
      const isDebtorsGroup = grpLower.includes('debtor') || grpLower.includes('receivable');
      const isCreditorsGroup = grpLower.includes('creditor') || grpLower.includes('payable');
      if (isDebtorsGroup || isCreditorsGroup) {
        const partyList = isDebtorsGroup
          ? data.parties.filter(p => (p.type === 'CUSTOMER' || p.type === 'BOTH') && (!search || p.name.toLowerCase().includes(search.toLowerCase()) || p.code.toLowerCase().includes(search.toLowerCase())))
          : data.parties.filter(p => (p.type === 'VENDOR' || p.type === 'BOTH') && (!search || p.name.toLowerCase().includes(search.toLowerCase()) || p.code.toLowerCase().includes(search.toLowerCase())));
        partyList.forEach(p => {
          const out = partyOutstandingsMap.get(p.id) || {
            netBalance: Math.abs(p.openingBalance || 0),
            balanceType: p.balanceType || 'DR',
            signedBalance: 0,
            totalInvoiced: 0,
            totalPaid: 0,
            pendingInvoicesCount: 0,
          };
          ledgerRows.push([
            p.code,
            p.name,
            isDebtorsGroup ? 'CUSTOMER_PARTY' : 'VENDOR_PARTY',
            isDebtorsGroup ? 'ASSET' : 'LIABILITY',
            groupName,
            'Party Sub-Ledger',
            p.gstin || '',
            round2(p.openingBalance || 0),
            p.balanceType || 'DR',
            round2(out.netBalance || 0),
            out.balanceType
          ]);
        });
      }
    });
    const wsLedgers = XLSX.utils.aoa_to_sheet([ledgerHeaders, ...ledgerRows]);
    wsLedgers['!cols'] = [{ wch: 14 }, { wch: 32 }, { wch: 16 }, { wch: 14 }, { wch: 24 }, { wch: 24 }, { wch: 20 }, { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsLedgers, 'Ledgers_&_Parties');

    const safeCompany = getSafeCompanyDisplayName(data.company, 'Company').replace(/\s+/g, '_');
    XLSX.writeFile(wb, `Chart_Of_Accounts_${safeCompany}_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  // Handle Save New Group or Sub-Group
  const handleSaveGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!grpName.trim() || !grpCategory) return;

    const parentGroupObj = allGroups.find(g => g.id === grpParentId);
    const autoGrpCode = grpCode.trim() || ('GRP-' + Math.floor(100 + Math.random() * 900));

    const newGroup: AccountGroup = {
      id: 'grp_' + Date.now(),
      code: autoGrpCode.toUpperCase(),
      name: grpName.trim(),
      category: grpCategory as AccountCategory,
      parentGroupId: grpParentId || undefined,
      parentGroupName: parentGroupObj ? parentGroupObj.name : undefined,
      description: grpDescription.trim() || undefined
    };

    if (onAddGroup) {
      onAddGroup(newGroup);
    }
    
    setShowAddGroupModal(false);
    setGrpCode('');
    setGrpName('');
    setGrpCategory('');
    setGrpParentId('');
    setGrpDescription('');
  };

  // Handle Save New Sub-Ledger Account
  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim() || !accCategory || !accSelectedGroup) return;

    const targetGrpObj = allGroups.find(g => g.name === accSelectedGroup || g.id === accSelectedGroup);
    const grpNameStr = targetGrpObj ? targetGrpObj.name : accSelectedGroup;

    // Automatically generate clean ledger code based on category (No user input required)
    const categoryPrefix = accCategory === 'ASSET' ? '1' 
      : accCategory === 'LIABILITY' ? '2' 
      : accCategory === 'EQUITY' ? '3' 
      : accCategory === 'REVENUE' ? '4' 
      : '5';
    const autoAccCode = accCode.trim() || `${categoryPrefix}${Math.floor(1000 + Math.random() * 9000)}`;

    const newAcc: Account = {
      id: 'acc_' + Date.now(),
      code: autoAccCode,
      name: accName.trim(),
      category: accCategory as AccountCategory,
      subCategory: targetGrpObj?.parentGroupName || targetGrpObj?.name || 'General Accounts',
      mainGroup: grpNameStr,
      accountNumber: accAccountNumber.trim() || undefined,
      isSubLedger: accIsSubLedger,
      openingBalance: accOpeningBalance,
      balanceType: accBalanceType
    };

    onAddAccount(newAcc);
    setShowAddAccountModal(false);
    setAccCode('');
    setAccName('');
    setAccCategory('');
    setAccSelectedGroup('');
    setAccAccountNumber('');
    setAccOpeningBalance(0);
  };

  // Open Edit Ledger Modal
  const handleOpenEditAccount = (acc: Account) => {
    setEditingAccount(acc);
    setAccCode(acc.code);
    setAccName(acc.name);
    setAccCategory(acc.category);
    setAccSelectedGroup(acc.mainGroup || acc.subCategory || 'Cash & Bank Accounts');
    setAccAccountNumber(acc.accountNumber || '');
    setAccOpeningBalance(acc.openingBalance);
    setAccBalanceType(acc.balanceType);
  };

  // Handle Update Existing Ledger Account
  const handleUpdateExistingAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || !accName.trim() || !onUpdateAccount) return;

    const targetGrpObj = allGroups.find(g => g.name === accSelectedGroup || g.id === accSelectedGroup);
    const grpNameStr = targetGrpObj ? targetGrpObj.name : accSelectedGroup;

    const updated: Account = {
      ...editingAccount,
      code: editingAccount.code || accCode.trim() || `ACC-${Date.now().toString().slice(-4)}`,
      name: accName.trim(),
      category: (accCategory || editingAccount.category) as AccountCategory,
      subCategory: targetGrpObj?.parentGroupName || targetGrpObj?.name || editingAccount.subCategory,
      mainGroup: grpNameStr,
      accountNumber: accAccountNumber.trim() || undefined,
      openingBalance: accOpeningBalance,
      balanceType: accBalanceType
    };

    onUpdateAccount(updated);
    setEditingAccount(null);
  };

  return (
    <div className="md:h-full md:min-h-0 flex flex-col p-2.5 sm:p-4 md:p-5 gap-2.5 sm:gap-3.5 w-full md:overflow-hidden animate-fadeIn">
      {/* Top Header Banner */}
      <div className="shrink-0 flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 sm:gap-4 bg-white dark:bg-slate-900 p-3 sm:p-4 md:p-5 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm min-w-0">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FolderTree className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="truncate">{isHindi ? 'लेजर ग्रुप एवं खाता बही मास्टर (Chart of Accounts & Ledger Master)' : 'Chart of Accounts & Master Ledger Directory'}</span>
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            {isHindi 
              ? 'मुख्य समूहों (Primary Groups), सब-ग्रुप्स (Sub-Groups) एवं लेजर खातों को देखें, जोड़ें, सम्पादित (Edit) या डिलीट (Delete) करें'
              : 'Multi-level account groups hierarchy, edit/delete ledgers, statutory payables, salary components, and print master statement'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {(onMergeDuplicateLedgers || onPruneEmptySystemLedgers) && !perms.isReadOnly && perms.canCreateEditMasters && (
            <button
              type="button"
              onClick={openDupAuditModal}
              className={`flex items-center gap-1.5 font-bold text-xs px-3.5 py-2.5 rounded-xl border transition cursor-pointer ${
                smartSuggestionBadgeCount > 0
                  ? 'hv-pill-amber hover:brightness-95 shadow-lg shadow-amber-500/10'
                  : 'bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-emerald-500 border-emerald-500/40'
              }`}
              title={isHindi ? 'AI स्मार्ट मर्ज सुझाव और खाली डिफ़ॉल्ट लेज़र जाँचें' : 'Review AI Smart Merge Suggestions & unused ₹0 default ledgers'}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{isHindi ? 'AI स्मार्ट मर्ज सुझाव' : 'AI Smart Merge Suggestions'}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold font-mono ${
                smartSuggestionBadgeCount > 0
                  ? 'bg-amber-400 text-slate-950'
                  : 'hv-pill-emerald border'
              }`}>
                {smartSuggestionBadgeCount > 0 ? smartSuggestionBadgeCount : '0 ✓'}
              </span>
            </button>
          )}

          {perms.canExportData && (
            <>
              <button
                type="button"
                onClick={handleExportChartOfAccountsExcel}
                className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs px-3.5 py-2.5 rounded-xl shadow transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{isHindi ? 'Excel (.xlsx) एक्सपोर्ट' : 'Export Excel (.xlsx)'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintChartOfAccounts}
                className="flex items-center gap-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-emerald-500 border border-emerald-500/40 font-bold text-xs px-3.5 py-2.5 rounded-xl transition cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-500" />
                <span>{isHindi ? 'प्रिंट खाता सूची' : 'Print Master Chart'}</span>
              </button>
            </>
          )}

          {perms.canCreateEditVouchers && (
            <>
              <button
                onClick={openCreateGroupModal}
                className="flex items-center gap-1.5 hv-pill-indigo hover:brightness-95 border font-bold text-xs px-3.5 py-2.5 rounded-xl transition"
              >
                <FolderPlus className="w-4 h-4" />
                <span>{isHindi ? '+ नया ग्रुप / सब-ग्रुप' : '+ Create Group'}</span>
              </button>

              <button
                onClick={openCreateAccountModal}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-lg shadow-indigo-600/30 transition"
              >
                <Plus className="w-4 h-4" />
                <span>{isHindi ? '+ नया लेजर खाता' : '+ Create Sub-Ledger Account'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Group Hierarchy Bar */}
      <div className="shrink-0 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300 shadow-sm min-w-0">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span className="font-semibold text-slate-900 dark:text-white">
            {isHindi ? 'कुल खाता समूह एवं लेजर दर्ज हैं:' : 'Active Account Groups & Registered Ledgers:'}
          </span>
          <span className="bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 font-bold font-mono px-2 py-0.5 rounded text-xs">
            {allGroups.length} {isHindi ? 'ग्रुप्स' : 'Groups'} / {data.accounts.length} {isHindi ? 'लेजर्स' : 'Ledgers'}
          </span>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1 min-w-0">
          <Info className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{isHindi ? 'बैंक रिकॉन्सिलिएशन या वाउचर में नया बैंक लेजर जोड़ने पर वह स्वतः यहाँ दिखेगा।' : 'Bank ledgers added in Reconciliation or Vouchers sync instantly to Chart of Accounts.'}</span>
        </div>
      </div>

      {/* Filter Bar + Condensed / Detailed View Switcher */}
      <div className="shrink-0 sticky top-11 md:static z-20 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3 rounded-xl border border-slate-200 dark:border-slate-800 border-b shadow-sm min-w-0">
        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 absolute left-3 top-3 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isHindi ? 'ग्रुप, खाता नाम या कोड खोजें...' : 'Search Group, Sub-Group, Account Name or Code...'}
            className="w-full hv-input text-sm rounded-xl pl-9 pr-3 py-2 border border-[var(--border-subtle)] focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 flex-1">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {['ALL', 'ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`text-xs px-3 py-1.5 rounded-lg font-semibold transition shrink-0 cursor-pointer border ${
                  selectedCategory === cat
                    ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500 shadow'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--hover-surface)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Condensed vs Detailed View Mode Switcher */}
          <div className="flex items-center hv-elevated p-1 rounded-xl border border-[var(--border-subtle)] text-xs shrink-0">
            <button
              type="button"
              onClick={() => setCoaViewMode('condensed')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition cursor-pointer ${
                coaViewMode === 'condensed'
                  ? 'bg-indigo-600 text-white hv-keep-white shadow'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title={isHindi ? 'संक्षिप्त समूह सारांश (केवल मुख्य ग्रुप्स व कुल शेष)' : 'Condensed View (Group-Wise Summary Totals)'}
            >
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              <span>{isHindi ? 'संक्षिप्त (Condensed)' : 'Condensed'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCoaViewMode('detailed')}
              className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition cursor-pointer ${
                coaViewMode === 'detailed'
                  ? 'bg-indigo-600 text-white hv-keep-white shadow'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title={isHindi ? 'विस्तृत दृश्य (सभी सब-लेजर व पार्टी खातों के साथ)' : 'Detailed View (Expanded All Sub-Ledgers & Parties)'}
            >
              <ListTree className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isHindi ? 'विस्तृत (Detailed)' : 'Detailed'}</span>
            </button>
            <span className="hidden xl:inline text-[10px] text-[var(--text-muted)] font-mono px-2">
              Alt+F1
            </span>
          </div>
        </div>
      </div>

      {/* Accounts View: Condensed Group Summary Table vs Detailed Expanded Cards */}
      {coaViewMode === 'condensed' ? (
        <div className="flex-1 min-h-0 flex flex-col hv-surface border border-[var(--border-primary)] rounded-2xl shadow-xl overflow-hidden">
          <div className="shrink-0 p-3.5 px-4 hv-elevated border-b border-[var(--border-primary)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-500" />
                <span>{isHindi ? 'संक्षिप्त चार्ट ऑफ़ अकाउंट्स (Group-Wise Condensed Summary)' : 'Condensed Chart of Accounts — Group-Wise Summary'}</span>
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {isHindi
                  ? 'प्रत्येक खाता समूह का प्रारंभिक व वर्तमान शुद्ध शेष देखें — विस्तृत देखने हेतु किसी ग्रुप पर क्लिक करें'
                  : 'Group-level Opening & Net Current Balances — click Group Summary or switch to Detailed (Alt+F1) to inspect sub-ledgers'}
              </p>
            </div>
            <span className="text-xs font-mono hv-pill-indigo px-2.5 py-1 rounded-lg border self-start sm:self-auto font-semibold">
              {groupedMap.size} {isHindi ? 'ग्रुप्स' : 'Groups'} • {filteredAccounts.length} {isHindi ? 'लेजर्स' : 'Ledgers'}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-auto">
            <table className="hidden md:table w-full text-left text-sm text-[var(--text-secondary)] min-w-[720px]">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-bold text-xs uppercase border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3 w-12">#</th>
                  <th className="p-3">{isHindi ? 'खाता समूह (Account Group)' : 'Account Group / Parent'}</th>
                  <th className="p-3">{isHindi ? 'श्रेणी' : 'Category'}</th>
                  <th className="p-3 text-center">{isHindi ? 'खाते / पार्टी' : 'Ledgers'}</th>
                  <th className="p-3 text-right">{isHindi ? 'प्रारंभिक शेष (Opening)' : 'Opening Balance'}</th>
                  <th className="p-3 text-right">{isHindi ? 'शुद्ध वर्तमान शेष (Closing)' : 'Net Current Balance'}</th>
                  <th className="p-3 text-right">{isHindi ? 'कार्रवाई' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-primary)]">
                {Array.from(groupedMap.entries()).map(([groupName, accounts], idx) => {
                  const matchedGroupObj = groupByKeyMap.get(groupName);
                  const groupCategory = accounts[0]?.category || matchedGroupObj?.category || 'EXPENSE';

                  let openSigned = 0;
                  let netSigned = 0;
                  accounts.forEach(acc => {
                    openSigned += acc.balanceType === 'CR' ? -(acc.openingBalance || 0) : (acc.openingBalance || 0);
                    const b = balancesMap.get(acc.id);
                    if (b) {
                      netSigned += b.balanceType === 'CR' ? -b.netBalance : b.netBalance;
                    }
                  });

                  const grpLower = groupName.toLowerCase();
                  const isDebtorsGroup = grpLower.includes('debtor') || grpLower.includes('receivable');
                  const isCreditorsGroup = grpLower.includes('creditor') || grpLower.includes('payable');
                  const matchingPartiesCount = isDebtorsGroup
                    ? customerPartiesCount
                    : isCreditorsGroup
                      ? vendorPartiesCount
                      : 0;

                  return (
                    <tr key={groupName} className="hover:bg-[var(--hover-surface)] transition">
                      <td className="p-3 font-mono font-bold text-[var(--text-muted)]">{idx + 1}</td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => setSummaryGroup({ name: groupName, accounts })}
                          className="font-bold text-[var(--text-primary)] flex items-center gap-2 flex-wrap hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                          title={isHindi ? 'ग्रुप समरी देखें' : 'Click to inspect Group Summary'}
                        >
                          <span>{groupName}</span>
                          {matchedGroupObj?.parentGroupName && (
                            <span className="text-[10px] hv-pill-indigo px-1.5 py-0.5 rounded border font-mono">
                              ↳ {matchedGroupObj.parentGroupName}
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase border ${
                          groupCategory === 'ASSET' ? 'hv-pill-emerald' :
                          groupCategory === 'LIABILITY' ? 'hv-pill-rose' :
                          groupCategory === 'REVENUE' ? 'hv-pill-indigo' :
                          'hv-pill-amber'
                        }`}>
                          {groupCategory}
                        </span>
                      </td>
                      <td className="p-3 text-center font-mono">
                        <span className="hv-pill-slate px-2 py-0.5 rounded border font-bold">
                          {accounts.length}
                        </span>
                        {matchingPartiesCount > 0 && (
                          <span className="ml-1 text-[10px] text-emerald-500 font-semibold">
                            +{matchingPartiesCount} {isHindi ? 'पार्टियां' : 'Parties'}
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                        {formatCurrency(Math.abs(openSigned), currency)}{' '}
                        <span className="text-xs font-bold">({openSigned >= 0 ? 'DR' : 'CR'})</span>
                      </td>
                      <td className={`p-3 text-right font-mono tabular-nums font-bold ${netSigned >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-indigo-700 dark:text-indigo-300'}`}>
                        <button
                          type="button"
                          onClick={() => setSummaryGroup({ name: groupName, accounts })}
                          className="cursor-pointer hover:underline font-mono tabular-nums font-bold text-right"
                          title={isHindi ? 'ग्रुप समरी देखें' : 'Click to inspect Group Summary'}
                        >
                          {formatCurrency(Math.abs(netSigned), currency)}{' '}
                          <span className="text-xs">({netSigned >= 0 ? 'DR' : 'CR'})</span>
                        </button>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSummaryGroup({ name: groupName, accounts })}
                            className="px-2.5 py-1 hv-pill-indigo hover:brightness-95 border rounded-lg text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer"
                          >
                            <FolderTree className="w-3 h-3" />
                            <span>{isHindi ? 'समरी देखें' : 'Inspect'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSearch(groupName);
                              setCoaViewMode('detailed');
                            }}
                            className="px-2.5 py-1 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-lg text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer"
                            title={isHindi ? 'इस ग्रुप के सभी सब-लेजर खोलें' : 'Expand detailed ledgers for this group'}
                          >
                            <Eye className="w-3 h-3" />
                            <span>{isHindi ? 'खोलें' : 'Expand'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Mobile Card View (< 768px) for Condensed Groups */}
            <div className="md:hidden divide-y divide-[var(--border-primary)] p-2 space-y-2">
              {Array.from(groupedMap.entries()).map(([groupName, accounts]) => {
                const matchedGroupObj = groupByKeyMap.get(groupName);
                const groupCategory = accounts[0]?.category || matchedGroupObj?.category || 'EXPENSE';
                let openSigned = 0;
                let netSigned = 0;
                accounts.forEach(acc => {
                  openSigned += acc.balanceType === 'CR' ? -(acc.openingBalance || 0) : (acc.openingBalance || 0);
                  const b = balancesMap.get(acc.id);
                  if (b) netSigned += b.balanceType === 'CR' ? -b.netBalance : b.netBalance;
                });
                const grpLower = groupName.toLowerCase();
                const isDebtorsGroup = grpLower.includes('debtor') || grpLower.includes('receivable');
                const isCreditorsGroup = grpLower.includes('creditor') || grpLower.includes('payable');
                const matchingPartiesCount = isDebtorsGroup ? customerPartiesCount : isCreditorsGroup ? vendorPartiesCount : 0;

                return (
                  <div key={`mob-grp-${groupName}`} className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setSummaryGroup({ name: groupName, accounts })}
                          className="font-bold text-xs text-[var(--text-primary)] truncate block max-w-full hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                        >
                          {groupName}
                        </button>
                        <div className="text-[10px] text-[var(--text-muted)] font-mono">
                          {accounts.length} {isHindi ? 'लेजर्स' : 'Ledgers'}
                          {matchingPartiesCount > 0 ? ` + ${matchingPartiesCount} ${isHindi ? 'पार्टियां' : 'Parties'}` : ''}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase border shrink-0 ${
                        groupCategory === 'ASSET' ? 'hv-pill-emerald' :
                        groupCategory === 'LIABILITY' ? 'hv-pill-rose' :
                        groupCategory === 'REVENUE' ? 'hv-pill-indigo' : 'hv-pill-amber'
                      }`}>
                        {groupCategory}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums bg-[var(--bg-surface)] p-2 rounded-lg border border-[var(--border-subtle)]">
                      <div>
                        <span className="text-[10px] text-[var(--text-muted)] block">Opening</span>
                        <span className="font-semibold text-[var(--text-secondary)]">
                          {formatCurrency(Math.abs(openSigned), currency)} ({openSigned >= 0 ? 'DR' : 'CR'})
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-[var(--text-muted)] block">Closing Net</span>
                        <button
                          type="button"
                          onClick={() => setSummaryGroup({ name: groupName, accounts })}
                          className={`font-bold hover:underline cursor-pointer ${netSigned >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-indigo-700 dark:text-indigo-300'}`}
                        >
                          {formatCurrency(Math.abs(netSigned), currency)} ({netSigned >= 0 ? 'DR' : 'CR'})
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSummaryGroup({ name: groupName, accounts })}
                        className="flex-1 min-h-[38px] px-2.5 py-1.5 hv-pill-indigo border rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <FolderTree className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'समरी' : 'Inspect'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSearch(groupName);
                          setCoaViewMode('detailed');
                        }}
                        className="flex-1 min-h-[38px] px-2.5 py-1.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'खोलें' : 'Expand'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
      <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
        {Array.from(groupedMap.entries()).map(([groupName, accounts]) => {
          const matchedGroupObj = groupByKeyMap.get(groupName);
          const groupCategory = accounts[0]?.category || matchedGroupObj?.category || 'EXPENSE';
          const isCustomGroup = Boolean(matchedGroupObj?.id && customGroupIdSet.has(matchedGroupObj.id));
          
          const groupTotalBalance = accounts.reduce((sum, acc) => {
            const b = balancesMap.get(acc.id);
            return sum + (b?.netBalance || 0);
          }, 0);

          return (
            <div key={groupName} className="hv-surface border border-[var(--border-primary)] rounded-2xl shadow-xl overflow-hidden">
              {/* Group Header */}
              <div className="p-4 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 hv-pill-indigo rounded-xl border">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-[var(--text-primary)] text-xs tracking-wide flex items-center gap-2 flex-wrap">
                      <span>{groupName}</span>
                      
                      {matchedGroupObj?.parentGroupName && (
                        <span className="text-[10px] hv-pill-indigo px-2 py-0.5 rounded border font-mono flex items-center gap-1">
                          <CornerDownRight className="w-3 h-3" />
                          <span>Sub-Group of {matchedGroupObj.parentGroupName}</span>
                        </span>
                      )}

                      <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase border ${
                        groupCategory === 'ASSET' ? 'hv-pill-emerald' :
                        groupCategory === 'LIABILITY' ? 'hv-pill-rose' :
                        groupCategory === 'REVENUE' ? 'hv-pill-indigo' :
                        'hv-pill-amber'
                      }`}>
                        {groupCategory}
                      </span>

                      {isCustomGroup && onDeleteGroup && matchedGroupObj && perms.canDeleteRecords && (
                        <button
                          onClick={() =>
                            setConfirmDeleteTarget({
                              kind: 'GROUP',
                              id: matchedGroupObj.id,
                              name: matchedGroupObj.name
                            })
                          }
                          className="text-[10px] hv-pill-rose hover:brightness-95 border px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete Group</span>
                        </button>
                      )}
                    </h3>
                    <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                      {accounts.length} {isHindi ? 'उप-लेजर खाते इस ग्रुप में पंजीकृत हैं' : 'Sub-Ledger Accounts registered under this group'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setSummaryGroup({ name: groupName, accounts })}
                    className="px-3 py-1.5 hv-pill-indigo hover:brightness-95 border rounded-xl text-xs font-semibold transition flex items-center gap-1.5"
                  >
                    <FolderTree className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'ग्रुप समरी (Group Summary)' : 'Group Summary'}</span>
                  </button>

                  <div className="text-right font-mono">
                    <div className="text-[10px] text-[var(--text-muted)]">Group Total Balance:</div>
                    <div className="text-xs font-bold text-indigo-500">{formatCurrency(groupTotalBalance, currency)}</div>
                  </div>
                </div>
              </div>

              {/* Sub-Ledgers Table */}
              <div className="overflow-auto max-h-[420px]">
                <table className="hidden md:table w-full text-left text-sm text-[var(--text-secondary)]">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-bold text-xs uppercase border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3 w-20">Code</th>
                      <th className="p-3">Sub-Ledger Account Name</th>
                      <th className="p-3">Type / Category</th>
                      <th className="p-3 text-right">Opening Bal</th>
                      <th className="p-3 text-right">Net Current Balance</th>
                      <th className="p-3 text-right">Actions (View / Edit / Delete)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-primary)]">
                    {accounts.map((acc) => {
                      const balInfo = balancesMap.get(acc.id);
                      return (
                        <tr key={acc.id} className="hover:bg-[var(--hover-surface)] transition">
                          <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 pl-6">
                            <button
                              type="button"
                              onClick={() => onSelectAccountLedger(acc.id)}
                              className="cursor-pointer hover:underline font-mono font-bold text-left"
                              title={isHindi ? 'लेजर ट्रांज़ैक्शन खोलें' : 'Click to open Ledger transactions'}
                            >
                              {acc.code}
                            </button>
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                              <span className="text-[var(--text-muted)]">├─</span>
                              <button
                                type="button"
                                onClick={() => onSelectAccountLedger(acc.id)}
                                className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 font-semibold text-left"
                                title={isHindi ? 'लेजर ट्रांज़ैक्शन खोलें' : 'Click to open Ledger transactions'}
                              >
                                {acc.name}
                              </button>
                              {acc.accountNumber && (
                                <span className="text-xs hv-pill-indigo font-mono px-1.5 py-0.5 rounded border">
                                  A/c: {acc.accountNumber}
                                </span>
                              )}
                              {acc.isSystem && (
                                <span className="text-[10px] hv-pill-amber px-1.5 py-0.5 rounded border">System</span>
                              )}
                            </div>
                          </td>
                          <td className="p-3">
                            <span className="hv-pill-slate border px-2 py-0.5 rounded text-xs font-medium">
                              {acc.subCategory || 'Sub-Ledger'}
                            </span>
                          </td>
                          <td className="p-3 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                            {formatCurrency(acc.openingBalance, currency)} ({acc.balanceType})
                          </td>
                          <td className="p-3 text-right font-mono tabular-nums font-bold text-[var(--text-primary)]">
                            <button
                              type="button"
                              onClick={() => onSelectAccountLedger(acc.id)}
                              className="cursor-pointer hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 font-mono tabular-nums font-bold text-right"
                              title={isHindi ? 'लेजर ट्रांज़ैक्शन खोलें' : 'Click to open Ledger transactions'}
                            >
                              {formatCurrency(balInfo?.netBalance || 0, currency)} ({balInfo?.balanceType || 'DR'})
                            </button>
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => onSelectAccountLedger(acc.id)}
                                title="View Ledger Transactions"
                                className="px-2.5 py-1 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-indigo-500 rounded-lg text-xs font-semibold transition flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View</span>
                              </button>

                              {onUpdateAccount && perms.canCreateEditVouchers && (
                                <button
                                  onClick={() => handleOpenEditAccount(acc)}
                                  title="Edit Ledger Account"
                                  className="px-2.5 py-1 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-amber-500 rounded-lg text-xs font-semibold transition flex items-center gap-1"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>Edit</span>
                                </button>
                              )}

                              {onDeleteAccount && !acc.isSystem && perms.canDeleteRecords && (
                                <button
                                  onClick={() =>
                                    setConfirmDeleteTarget({
                                      kind: 'ACCOUNT',
                                      id: acc.id,
                                      name: acc.name
                                    })
                                  }
                                  title="Delete Ledger Account"
                                  className="px-2 py-1 hv-pill-rose hover:brightness-95 border rounded-lg text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {/* Render Party Sub-Ledgers if viewing Sundry Debtors or Sundry Creditors */}
                    {(() => {
                      const grpLower = groupName.toLowerCase();
                      const isDebtorsGroup = grpLower.includes('debtor') || grpLower.includes('receivable');
                      const isCreditorsGroup = grpLower.includes('creditor') || grpLower.includes('payable');

                      if (!isDebtorsGroup && !isCreditorsGroup) return null;

                      const partyList = isDebtorsGroup 
                        ? data.parties.filter(p => (p.type === 'CUSTOMER' || p.type === 'BOTH') && (
                            !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.code.toLowerCase().includes(search.toLowerCase())
                          ))
                        : data.parties.filter(p => (p.type === 'VENDOR' || p.type === 'BOTH') && (
                            !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.code.toLowerCase().includes(search.toLowerCase())
                          ));

                      if (partyList.length === 0) return null;

                      return partyList.map(p => {
                        const out = partyOutstandingsMap.get(p.id) || {
                          netBalance: Math.abs(p.openingBalance || 0),
                          balanceType: p.balanceType || 'DR',
                          signedBalance: 0,
                          totalInvoiced: 0,
                          totalPaid: 0,
                          pendingInvoicesCount: 0,
                        };
                        return (
                          <tr key={`party_${p.id}`} className="hover:bg-[var(--hover-surface)] transition bg-indigo-500/5">
                            <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400 pl-6">
                              <button
                                type="button"
                                onClick={() => onSelectAccountLedger(p.id)}
                                className="cursor-pointer hover:underline font-mono font-bold text-left"
                                title={isHindi ? 'पार्टी लेजर खोलें' : 'Click to open Party Ledger'}
                              >
                                {p.code}
                              </button>
                            </td>
                            <td className="p-3">
                              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                                <span className="text-[var(--text-muted)]">├─</span>
                                <button
                                  type="button"
                                  onClick={() => onSelectAccountLedger(p.id)}
                                  className="text-emerald-700 dark:text-emerald-300 font-bold hover:underline cursor-pointer text-left"
                                  title={isHindi ? 'पार्टी लेजर खोलें' : 'Click to open Party Ledger'}
                                >
                                  {p.name}
                                </button>
                                <span className="text-[9px] hv-pill-emerald font-semibold px-1.5 py-0.5 rounded border">
                                  {isDebtorsGroup ? 'Customer Party' : 'Vendor Party'}
                                </span>
                                {p.gstin && (
                                  <span className="text-[10px] hv-pill-slate font-mono px-1.5 py-0.5 rounded border">
                                    GSTIN: {p.gstin}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3">
                              <span className="hv-pill-indigo border px-2 py-0.5 rounded text-[10px] font-medium">
                                Party Ledger Master
                              </span>
                            </td>
                            <td className="p-3 text-right font-mono text-[var(--text-muted)]">
                              {formatCurrency(p.openingBalance || 0, currency)} ({p.balanceType || 'DR'})
                            </td>
                            <td className="p-3 text-right font-mono font-bold text-emerald-700 dark:text-emerald-300">
                              <button
                                type="button"
                                onClick={() => onSelectAccountLedger(p.id)}
                                className="cursor-pointer hover:underline font-mono font-bold text-right"
                                title={isHindi ? 'पार्टी लेजर खोलें' : 'Click to open Party Ledger'}
                              >
                                {formatCurrency(out.netBalance, currency)} ({out.balanceType})
                              </button>
                            </td>
                            <td className="p-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => onSelectAccountLedger(p.id)}
                                  title="View Party Ledger Statement"
                                  className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white rounded-lg text-xs font-bold transition flex items-center gap-1 shadow-md shadow-indigo-600/30"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{isHindi ? 'लेजर देखें' : 'View Ledger'}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>

                {/* Mobile Card View (< 768px) for Detailed Sub-Ledgers & Parties */}
                <div className="md:hidden divide-y divide-[var(--border-primary)] p-2 space-y-2">
                  {accounts.map((acc) => {
                    const balInfo = balancesMap.get(acc.id);
                    return (
                      <div key={`mob-acc-${acc.id}`} className="p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectAccountLedger(acc.id)}
                              className="font-bold text-xs text-[var(--text-primary)] truncate block max-w-full hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer text-left"
                            >
                              {acc.name}
                            </button>
                            <div className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 font-bold">
                              {acc.code} · {acc.subCategory || 'Sub-Ledger'}
                            </div>
                          </div>
                          {acc.isSystem && (
                            <span className="text-[9px] hv-pill-amber px-1.5 py-0.5 rounded border shrink-0">System</span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums bg-[var(--bg-surface)] p-2 rounded-lg border border-[var(--border-subtle)]">
                          <div>
                            <span className="text-[10px] text-[var(--text-muted)] block">Opening</span>
                            <span>{formatCurrency(acc.openingBalance, currency)} ({acc.balanceType})</span>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-[var(--text-muted)] block">Closing Net</span>
                            <button
                              type="button"
                              onClick={() => onSelectAccountLedger(acc.id)}
                              className="font-bold text-[var(--text-primary)] hover:underline hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                            >
                              {formatCurrency(balInfo?.netBalance || 0, currency)} ({balInfo?.balanceType || 'DR'})
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectAccountLedger(acc.id)}
                            className="flex-1 min-h-[38px] px-2.5 py-1.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-indigo-500 rounded-lg text-xs font-bold flex items-center justify-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          {onUpdateAccount && perms.canCreateEditVouchers && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditAccount(acc)}
                              className="min-h-[38px] px-3 py-1.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-amber-500 rounded-lg text-xs font-bold flex items-center justify-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                          )}
                          {onDeleteAccount && !acc.isSystem && perms.canDeleteRecords && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTarget({ kind: 'ACCOUNT', id: acc.id, name: acc.name })}
                              className="min-h-[38px] px-2.5 py-1.5 hv-pill-rose border rounded-lg text-xs font-bold flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {(() => {
                    const grpLower = groupName.toLowerCase();
                    const isDebtorsGroup = grpLower.includes('debtor') || grpLower.includes('receivable');
                    const isCreditorsGroup = grpLower.includes('creditor') || grpLower.includes('payable');
                    if (!isDebtorsGroup && !isCreditorsGroup) return null;
                    const partyList = isDebtorsGroup
                      ? data.parties.filter(p => (p.type === 'CUSTOMER' || p.type === 'BOTH') && (!search || p.name.toLowerCase().includes(search.toLowerCase()) || p.code.toLowerCase().includes(search.toLowerCase())))
                      : data.parties.filter(p => (p.type === 'VENDOR' || p.type === 'BOTH') && (!search || p.name.toLowerCase().includes(search.toLowerCase()) || p.code.toLowerCase().includes(search.toLowerCase())));
                    return partyList.map(p => {
                      const out = partyOutstandingsMap.get(p.id) || {
                        netBalance: Math.abs(p.openingBalance || 0),
                        balanceType: p.balanceType || 'DR',
                      };
                      return (
                        <div key={`mob-pty-${p.id}`} className="p-3 rounded-xl bg-indigo-500/5 border border-[var(--border-primary)] space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onSelectAccountLedger(p.id)}
                                className="font-bold text-xs text-emerald-700 dark:text-emerald-300 truncate block max-w-full hover:underline cursor-pointer text-left"
                              >
                                {p.name}
                              </button>
                              <div className="text-[10px] font-mono text-[var(--text-muted)]">
                                {p.code} {p.gstin ? `· ${p.gstin}` : ''}
                              </div>
                            </div>
                            <span className="text-[9px] hv-pill-emerald px-1.5 py-0.5 rounded border shrink-0">
                              {isDebtorsGroup ? 'Customer' : 'Vendor'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs font-mono tabular-nums bg-[var(--bg-surface)] p-2 rounded-lg border border-[var(--border-subtle)]">
                            <span className="text-[var(--text-muted)]">Net Balance</span>
                            <button
                              type="button"
                              onClick={() => onSelectAccountLedger(p.id)}
                              className="font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                            >
                              {formatCurrency(out.netBalance, currency)} ({out.balanceType})
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => onSelectAccountLedger(p.id)}
                            className="w-full min-h-[38px] px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white rounded-lg text-xs font-bold flex items-center justify-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{isHindi ? 'लेजर देखें' : 'View Ledger'}</span>
                          </button>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Modal 1: Add New Group / Sub-Group */}
      {showAddGroupModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-lg p-5 md:p-6 text-[var(--text-secondary)] space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2 border-b border-[var(--border-primary)] pb-3">
              <FolderPlus className="w-5 h-5 text-indigo-500" />
              <span>{isHindi ? 'नया खाता ग्रुप या सब-ग्रुप बनाएं' : 'Create New Account Group / Sub-Group'}</span>
            </h3>

            <form onSubmit={handleSaveGroup} className="space-y-4 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'खाता श्रेणी (Category) *' : 'Account Category *'}
                </label>
                <select
                  value={grpCategory}
                  onChange={(e) => {
                    const newCat = e.target.value as AccountCategory | '';
                    setGrpCategory(newCat);
                    setGrpParentId('');
                  }}
                  required
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-[var(--text-primary)] font-medium"
                >
                  <option value="">{isHindi ? '-- श्रेणी चुनें --' : '-- Select Category --'}</option>
                  <option value="ASSET">ASSET (संपत्ति)</option>
                  <option value="LIABILITY">LIABILITY (देनदारी)</option>
                  <option value="EQUITY">EQUITY (पूंजी/इक्विटी)</option>
                  <option value="REVENUE">REVENUE (आय/बिक्री)</option>
                  <option value="EXPENSE">EXPENSE (खर्च/लागत)</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'ग्रुप का नाम (Group Name) *' : 'Group Name *'}
                </label>
                <input
                  type="text"
                  value={grpName}
                  onChange={(e) => setGrpName(e.target.value)}
                  placeholder={isHindi ? 'उदा: Employee Welfare Expenses' : 'e.g. Employee Welfare & Allowances'}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-[var(--text-primary)] font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'पेरेंट ग्रुप (सब-ग्रुप बनाने के लिए पैरेंट ग्रुप चुनें)' : 'Parent Group (Select to create as Sub-Group)'}
                </label>
                <select
                  value={grpParentId}
                  onChange={(e) => setGrpParentId(e.target.value)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-bold"
                >
                  <option value="">{isHindi ? 'कोई नहीं (मुख्य प्राइमरी ग्रुप बनाएं)' : 'None (Create as Top Primary Group)'}</option>
                  {activeCategoryGroups.map(g => (
                    <option key={g.id} value={g.id}>
                      ↳ Sub-Group under: {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'विवरण (Description / Notes)' : 'Description / Purpose'}
                </label>
                <input
                  type="text"
                  value={grpDescription}
                  onChange={(e) => setGrpDescription(e.target.value)}
                  placeholder="e.g. For grouping staff medical insurance, PF, and employee benefit ledgers"
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-primary)]">
                <button
                  type="button"
                  onClick={() => setShowAddGroupModal(false)}
                  className="px-4 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold rounded-xl"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold rounded-xl shadow-lg shadow-indigo-600/30 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isHindi ? 'ग्रुप सेव करें' : 'Save Account Group'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Add New Sub-Ledger Account */}
      {showAddAccountModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-lg p-5 md:p-6 text-[var(--text-secondary)] space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2 border-b border-[var(--border-primary)] pb-3">
              <FolderTree className="w-5 h-5 text-indigo-500" />
              <span>{isHindi ? 'नया लेजर खाता बनाएं' : 'Create Sub-Ledger Account'}</span>
            </h3>

            <form onSubmit={handleSaveAccount} className="space-y-4 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'खाता वर्ग (Account Category) *' : 'Account Category *'}
                </label>
                <select
                  value={accCategory}
                  onChange={(e) => setAccCategory(e.target.value as any)}
                  required
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-medium"
                >
                  <option value="">{isHindi ? '-- खाता वर्ग चुनें --' : '-- Select Category --'}</option>
                  <option value="ASSET">ASSET (संपत्ति)</option>
                  <option value="LIABILITY">LIABILITY (देनदारी)</option>
                  <option value="EQUITY">EQUITY (पूंजी/इक्विटी)</option>
                  <option value="REVENUE">REVENUE (आय/बिक्री)</option>
                  <option value="EXPENSE">EXPENSE (खर्च/लागत)</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'खाता समूह चुनें (Select Group / Sub-Group) *' : 'Select Account Group / Sub-Group *'}
                </label>
                <select
                  value={accSelectedGroup}
                  onChange={(e) => setAccSelectedGroup(e.target.value)}
                  required
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-bold"
                >
                  <option value="">{isHindi ? '-- खाता समूह चुनें --' : '-- Select Account Group --'}</option>
                  {allGroups.map(g => (
                    <option key={g.id} value={g.name}>
                      {g.name} {g.parentGroupName ? `(Sub-Group under ${g.parentGroupName})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'लेजर का नाम (Sub-Ledger Account Name) *' : 'Sub-Ledger Account Name *'}
                </label>
                <input
                  type="text"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="e.g. Staff Medical Insurance Exp A/c or HDFC Bank Current A/c"
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'बैंक खाता संख्या / संदर्भ (Bank Account No / Ref)' : 'Bank Account Number / External Ref'}
                </label>
                <input
                  type="text"
                  value={accAccountNumber}
                  onChange={(e) => setAccAccountNumber(e.target.value)}
                  placeholder="e.g. 50200012345678"
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'प्रारंभिक शेष (Opening Balance)' : 'Opening Balance'}
                  </label>
                  <input
                    type="number"
                    value={accOpeningBalance || ''}
                    onChange={(e) => setAccOpeningBalance(Number(e.target.value) || 0)}
                    placeholder="0.00"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'शेष प्रकार (Dr / Cr)' : 'Balance Type (Dr / Cr)'}
                  </label>
                  <select
                    value={accBalanceType}
                    onChange={(e) => setAccBalanceType(e.target.value as any)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-bold"
                  >
                    <option value="DR">DR (Debit)</option>
                    <option value="CR">CR (Credit)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-primary)]">
                <button
                  type="button"
                  onClick={() => setShowAddAccountModal(false)}
                  className="px-4 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold rounded-xl"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold rounded-xl shadow-lg shadow-indigo-600/30 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isHindi ? 'लेजर खाता सेव करें' : 'Save Sub-Ledger Account'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Edit Existing Sub-Ledger Account */}
      {editingAccount && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-lg p-5 md:p-6 text-[var(--text-secondary)] space-y-4 shadow-2xl animate-fadeIn">
            <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2 border-b border-[var(--border-primary)] pb-3">
              <Edit3 className="w-5 h-5 text-amber-500" />
              <span>{isHindi ? 'लेजर खाता संपादित करें (Edit Sub-Ledger Account)' : 'Edit Sub-Ledger Account'}</span>
            </h3>

            <form onSubmit={handleUpdateExistingAccount} className="space-y-4 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Account Category *</label>
                <select
                  value={accCategory}
                  onChange={(e) => setAccCategory(e.target.value as any)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-medium"
                >
                  <option value="ASSET">ASSET (संपत्ति)</option>
                  <option value="LIABILITY">LIABILITY (देनदारी)</option>
                  <option value="EQUITY">EQUITY (पूंजी/इक्विटी)</option>
                  <option value="REVENUE">REVENUE (आय/बिक्री)</option>
                  <option value="EXPENSE">EXPENSE (खर्च/लागत)</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Account Group / Sub-Group *</label>
                <select
                  value={accSelectedGroup}
                  onChange={(e) => setAccSelectedGroup(e.target.value)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-bold"
                >
                  {allGroups.map(g => (
                    <option key={g.id} value={g.name}>
                      {g.name} {g.parentGroupName ? `(Sub-Group under ${g.parentGroupName})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Account Name *</label>
                <input
                  type="text"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Bank Account Number / External Ref</label>
                <input
                  type="text"
                  value={accAccountNumber}
                  onChange={(e) => setAccAccountNumber(e.target.value)}
                  placeholder="e.g. 50200012345678"
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">Opening Balance</label>
                  <input
                    type="number"
                    value={accOpeningBalance}
                    onChange={(e) => setAccOpeningBalance(Number(e.target.value))}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">Balance Type (Dr / Cr)</label>
                  <select
                    value={accBalanceType}
                    onChange={(e) => setAccBalanceType(e.target.value as any)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-bold"
                  >
                    <option value="DR">DR (Debit)</option>
                    <option value="CR">CR (Credit)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-primary)]">
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="px-4 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold rounded-xl shadow-lg shadow-amber-600/30 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Update Account</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Group Summary Modal */}
      {summaryGroup && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2 hv-pill-indigo rounded-xl border">
                  <FolderTree className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {isHindi ? `ग्रुप समरी: ${summaryGroup.name}` : `Group Summary: ${summaryGroup.name}`}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    {isHindi ? `इस ग्रुप के अंतर्गत शामिल कुल ${summaryGroup.accounts.length} सब-लेजर खाते` : `${summaryGroup.accounts.length} Sub-Ledgers included in this group`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSummaryGroup(null)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg hover:bg-[var(--hover-surface)]"
              >
                ✕
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto divide-y divide-[var(--border-primary)] border border-[var(--border-primary)] rounded-xl hv-elevated">
              {summaryGroup.accounts.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                  {isHindi ? 'इस ग्रुप में कोई सब-लेजर खाता मौजूद नहीं है।' : 'No sub-ledger accounts under this group yet.'}
                </div>
              ) : (
                summaryGroup.accounts.map(acc => {
                  const bal = balancesMap.get(acc.id);
                  return (
                    <div key={acc.id} className="p-3.5 flex items-center justify-between hover:bg-[var(--hover-surface)] transition">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-indigo-500">{acc.code}</span>
                          <span className="font-bold text-[var(--text-primary)] text-xs">{acc.name}</span>
                          {acc.accountNumber && (
                            <span className="text-[10px] hv-pill-cyan px-1.5 py-0.5 rounded border font-mono">
                              A/c: {acc.accountNumber}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-3">
                          <span>{acc.subCategory || acc.category}</span>
                          <span>•</span>
                          <span>{isHindi ? 'प्रारंभिक:' : 'Opening:'} {formatCurrency(acc.openingBalance, currency)} ({acc.balanceType})</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <div className="text-[10px] text-[var(--text-muted)]">{isHindi ? 'वर्तमान बैलेंस' : 'Net Balance'}</div>
                          <div className="text-xs font-bold text-indigo-500 font-mono">
                            {formatCurrency(bal?.netBalance || 0, currency)} ({bal?.balanceType || 'DR'})
                          </div>
                        </div>

                        <button
                          onClick={() => {
                            setSummaryGroup(null);
                            onSelectAccountLedger(acc.id);
                          }}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white rounded-xl text-xs font-bold transition shadow-lg shadow-indigo-600/30 flex items-center gap-1.5 shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'लेजर खोलें (Dr/Cr breakdown)' : 'View Ledger'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSummaryGroup(null)}
                className="px-4 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-bold rounded-xl text-xs transition"
              >
                {isHindi ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Smart Merge Suggestions & Empty Default Ledger Inspector Modal */}
      {showDupAuditModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden animate-fadeIn">
            <div className="p-4 sm:p-5 border-b border-[var(--border-primary)] flex items-start justify-between gap-3 hv-elevated">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl hv-pill-amber border flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-primary)]">
                    {isHindi ? 'AI स्मार्ट मर्ज सुझाव (उपयोगकर्ता स्वीकृति आवश्यक)' : 'AI Smart Merge Suggestions (Explicit Approval)'}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {isHindi
                      ? 'समान दिखने वाले लेज़र साइड-बाय-साइड देखें और स्वयं Approve Merge या Keep Separate चुनें। GST/सांविधिक खाते (जैसे Electronic Credit Ledger vs ITC) स्वतः सुरक्षित हैं।'
                      : 'Review suspected duplicate ledgers side-by-side with live closing balances. Explicitly choose Approve Merge or Keep Separate. Statutory GST ledgers are never auto-merged.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDupAuditModal(false)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg hover:bg-[var(--hover-surface)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
              {(dismissedClusterIds.length > 0 || keptEmptyLedgerIds.length > 0) && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl hv-elevated border border-[var(--border-primary)]">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {isHindi
                      ? `${dismissedClusterIds.length + keptEmptyLedgerIds.length} सुझाव "Keep Separate" के रूप में सुरक्षित रखे गए हैं।`
                      : `${dismissedClusterIds.length + keptEmptyLedgerIds.length} suggestion(s) kept separate by your choice.`}
                  </span>
                  <button
                    type="button"
                    onClick={resetDismissedSuggestions}
                    className="text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
                  >
                    {isHindi ? 'सभी फिर से दिखाएँ' : 'Show Kept-Separate'}
                  </button>
                </div>
              )}

              {visibleAccountClusters.length === 0 && visiblePartyClusters.length === 0 && visibleEmptyDefaults.length === 0 ? (
                <div className="p-8 text-center space-y-2 hv-pill-emerald border rounded-2xl">
                  <CheckCircle2 className="w-10 h-10 mx-auto" />
                  <p className="font-bold text-sm">
                    {isHindi ? 'बधाई हो! कोई लंबित मर्ज या सफाई सुझाव नहीं है।' : 'All Clean! No Pending Merge or Cleanup Suggestions'}
                  </p>
                  <p className="text-[var(--text-muted)] text-xs">
                    {isHindi
                      ? 'आपका चार्ट ऑफ़ एकाउंट्स और पार्टी मास्टर 100% साफ़ और ऑडिट-सुरक्षित है।'
                      : 'Your Chart of Accounts and Party Master are clean, verified, and GST-audit safe.'}
                  </p>
                </div>
              ) : (
                <>
                  {(visibleAccountClusters.length > 0 || visiblePartyClusters.length > 0) && (
                    <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="font-bold text-[var(--text-secondary)]">
                        {isHindi ? 'ओपनिंग बैलेंस मर्ज नियम:' : 'Opening Balance Merge Rule:'}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDupMergeStrategy('KEEP_PRIMARY_OR_NONZERO')}
                          className={`px-3 py-1.5 rounded-lg font-bold border transition cursor-pointer ${
                            dupMergeStrategy === 'KEEP_PRIMARY_OR_NONZERO'
                              ? 'bg-indigo-600 text-white hv-keep-white border-indigo-400'
                              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                          }`}
                        >
                          {isHindi ? 'मुख्य / गैर-शून्य बैलेंस रखें (अनुशंसित)' : 'Keep Primary / Non-Zero (Recommended)'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDupMergeStrategy('SUM')}
                          className={`px-3 py-1.5 rounded-lg font-bold border transition cursor-pointer ${
                            dupMergeStrategy === 'SUM'
                              ? 'bg-indigo-600 text-white hv-keep-white border-indigo-400'
                              : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                          }`}
                        >
                          {isHindi ? 'सभी का योग जोड़ें (Sum)' : 'Sum All Openings'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Account Clusters — Side-by-Side Comparison */}
                  {visibleAccountClusters.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="font-extrabold text-indigo-500 uppercase tracking-wide text-[11px]">
                        {isHindi
                          ? `संभावित डुप्लीकेट लेज़र खाते (${visibleAccountClusters.length} सुझाव)`
                          : `Suspected Duplicate Ledger Accounts (${visibleAccountClusters.length} suggestions)`}
                      </h4>
                      {visibleAccountClusters.map((cluster) => {
                        const primary = cluster.primaryAccount;
                        const dups = cluster.duplicateAccounts || [];
                        if (!primary || dups.length === 0) return null;
                        const checked = selectedDupClusterIds.includes(cluster.clusterId);
                        const primBal = balancesMap.get(primary.id);
                        return (
                          <div key={cluster.clusterId} className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5 space-y-3">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <label className="flex items-center gap-2 cursor-pointer font-bold text-[var(--text-primary)]">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    setSelectedDupClusterIds(prev =>
                                      e.target.checked
                                        ? [...prev, cluster.clusterId]
                                        : prev.filter(id => id !== cluster.clusterId)
                                    );
                                  }}
                                  className="accent-amber-500 rounded cursor-pointer"
                                />
                                <span>{primary.name}</span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded hv-pill-amber border">
                                  {cluster.confidence}% {isHindi ? 'मिलान' : 'Match'}
                                </span>
                              </label>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => markClusterKeepSeparate(cluster.clusterId)}
                                  className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-bold text-[11px] cursor-pointer transition"
                                >
                                  {isHindi ? 'अलग रखें (Keep Separate)' : 'Keep Separate'}
                                </button>
                                {onMergeDuplicateLedgers && perms.canBulkReclassify && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onMergeDuplicateLedgers([cluster.clusterId], dupMergeStrategy);
                                      setSelectedDupClusterIds(prev => prev.filter(id => id !== cluster.clusterId));
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-[11px] flex items-center gap-1 cursor-pointer transition shadow"
                                  >
                                    <GitMerge className="w-3.5 h-3.5" />
                                    <span>{isHindi ? 'मर्ज स्वीकृत करें (Approve Merge)' : 'Approve Merge'}</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {/* Left: Primary Ledger */}
                              <div className="hv-surface border border-emerald-500/40 rounded-xl p-2.5 space-y-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded hv-pill-emerald border">
                                    PRIMARY • {primary.code}
                                  </span>
                                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                                    {cluster.txCounts[primary.id] || 0} txns
                                  </span>
                                </div>
                                <p className="font-bold text-[var(--text-primary)]">{primary.name}</p>
                                <p className="text-[11px] text-[var(--text-muted)]">{primary.mainGroup || primary.subCategory} ({primary.category})</p>
                                <div className="flex items-center justify-between pt-1 border-t border-[var(--border-primary)] text-[11px] font-mono">
                                  <span>Op: {formatCurrency(primary.openingBalance || 0, currency)} {primary.balanceType}</span>
                                  <span className="font-bold text-emerald-500">
                                    Bal: {formatCurrency(primBal?.netBalance || 0, currency)} {primBal?.balanceType || primary.balanceType}
                                  </span>
                                </div>
                              </div>

                              {/* Right: Duplicate Ledger(s) */}
                              <div className="space-y-2">
                                {dups.map((dup) => {
                                  const dupBal = balancesMap.get(dup.id);
                                  return (
                                    <div key={dup.id} className="hv-surface border border-rose-500/40 rounded-xl p-2.5 space-y-1">
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded hv-pill-rose border">
                                          MERGE INTO PRIMARY • {dup.code}
                                        </span>
                                        <span className="text-[10px] font-mono text-[var(--text-muted)]">
                                          {cluster.txCounts[dup.id] || 0} txns
                                        </span>
                                      </div>
                                      <p className="font-bold text-[var(--text-primary)]">{dup.name}</p>
                                      <p className="text-[11px] text-[var(--text-muted)]">{dup.mainGroup || dup.subCategory} ({dup.category})</p>
                                      <div className="flex items-center justify-between pt-1 border-t border-[var(--border-primary)] text-[11px] font-mono">
                                        <span>Op: {formatCurrency(dup.openingBalance || 0, currency)} {dup.balanceType}</span>
                                        <span className="font-bold text-rose-500">
                                          Bal: {formatCurrency(dupBal?.netBalance || 0, currency)} {dupBal?.balanceType || dup.balanceType}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Party Clusters — Side-by-Side Comparison */}
                  {visiblePartyClusters.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="font-extrabold text-emerald-500 uppercase tracking-wide text-[11px]">
                        {isHindi
                          ? `संभावित डुप्लीकेट पार्टियाँ / ग्राहक / सप्लायर (${visiblePartyClusters.length} सुझाव)`
                          : `Suspected Duplicate Parties / Customers / Vendors (${visiblePartyClusters.length} suggestions)`}
                      </h4>
                      {visiblePartyClusters.map((cluster) => {
                        const primary = cluster.primaryParty;
                        const dups = cluster.duplicateParties || [];
                        if (!primary || dups.length === 0) return null;
                        const checked = selectedDupClusterIds.includes(cluster.clusterId);
                        const primOut = partyOutstandingsMap.get(primary.id);
                        return (
                          <div key={cluster.clusterId} className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5 space-y-3">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <label className="flex items-center gap-2 cursor-pointer font-bold text-[var(--text-primary)]">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    setSelectedDupClusterIds(prev =>
                                      e.target.checked
                                        ? [...prev, cluster.clusterId]
                                        : prev.filter(id => id !== cluster.clusterId)
                                    );
                                  }}
                                  className="accent-amber-500 rounded cursor-pointer"
                                />
                                <span>{primary.name}</span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded hv-pill-amber border">
                                  {cluster.confidence}% {isHindi ? 'मिलान' : 'Match'}
                                </span>
                              </label>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => markClusterKeepSeparate(cluster.clusterId)}
                                  className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-bold text-[11px] cursor-pointer transition"
                                >
                                  {isHindi ? 'अलग रखें (Keep Separate)' : 'Keep Separate'}
                                </button>
                                {onMergeDuplicateLedgers && perms.canBulkReclassify && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onMergeDuplicateLedgers([cluster.clusterId], dupMergeStrategy);
                                      setSelectedDupClusterIds(prev => prev.filter(id => id !== cluster.clusterId));
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-[11px] flex items-center gap-1 cursor-pointer transition shadow"
                                  >
                                    <GitMerge className="w-3.5 h-3.5" />
                                    <span>{isHindi ? 'मर्ज स्वीकृत करें (Approve Merge)' : 'Approve Merge'}</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              <div className="hv-surface border border-emerald-500/40 rounded-xl p-2.5 space-y-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded hv-pill-emerald border">
                                    PRIMARY • {primary.gstin || primary.code}
                                  </span>
                                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                                    {cluster.txCounts[primary.id] || 0} txns
                                  </span>
                                </div>
                                <p className="font-bold text-[var(--text-primary)]">{primary.name}</p>
                                <p className="text-[11px] text-[var(--text-muted)]">{primary.type} {primary.state ? `• ${primary.state}` : ''}</p>
                                <div className="flex items-center justify-between pt-1 border-t border-[var(--border-primary)] text-[11px] font-mono">
                                  <span>Op: {formatCurrency(primary.openingBalance || 0, currency)} {primary.balanceType}</span>
                                  <span className="font-bold text-emerald-500">
                                    Bal: {formatCurrency(primOut?.netBalance || 0, currency)} {primOut?.balanceType || primary.balanceType}
                                  </span>
                                </div>
                              </div>

                              <div className="space-y-2">
                                {dups.map((dup) => {
                                  const dupOut = partyOutstandingsMap.get(dup.id);
                                  return (
                                    <div key={dup.id} className="hv-surface border border-rose-500/40 rounded-xl p-2.5 space-y-1">
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded hv-pill-rose border">
                                          MERGE INTO PRIMARY • {dup.gstin || dup.code}
                                        </span>
                                        <span className="text-[10px] font-mono text-[var(--text-muted)]">
                                          {cluster.txCounts[dup.id] || 0} txns
                                        </span>
                                      </div>
                                      <p className="font-bold text-[var(--text-primary)]">{dup.name}</p>
                                      <p className="text-[11px] text-[var(--text-muted)]">{dup.type} {dup.state ? `• ${dup.state}` : ''}</p>
                                      <div className="flex items-center justify-between pt-1 border-t border-[var(--border-primary)] text-[11px] font-mono">
                                        <span>Op: {formatCurrency(dup.openingBalance || 0, currency)} {dup.balanceType}</span>
                                        <span className="font-bold text-rose-500">
                                          Bal: {formatCurrency(dupOut?.netBalance || 0, currency)} {dupOut?.balanceType || dup.balanceType}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Zero-Balance Default System Ledgers Cleanup */}
                  {visibleEmptyDefaults.length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-[var(--border-primary)]">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <h4 className="font-extrabold text-sky-500 uppercase tracking-wide text-[11px]">
                            {isHindi
                              ? `₹0.00 बिना उपयोग वाले डिफ़ॉल्ट सिस्टम लेज़र (${visibleEmptyDefaults.length})`
                              : `Unused ₹0.00 Default System Ledgers (${visibleEmptyDefaults.length})`}
                          </h4>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {isHindi
                              ? 'इन डिफ़ॉल्ट खातों में ₹0.00 बैलेंस और 0 ट्रांज़ैक्शन हैं — चाहें तो इन्हें साफ करें या Keep दबाएँ।'
                              : 'These seeded default template ledgers have ₹0.00 balance and 0 voucher references.'}
                          </p>
                        </div>
                        {onPruneEmptySystemLedgers && perms.canBulkReclassify && (
                          <button
                            type="button"
                            onClick={() => onPruneEmptySystemLedgers(visibleEmptyDefaults.map(s => s.account.id))}
                            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white hv-keep-white font-bold text-[11px] cursor-pointer transition shadow"
                          >
                            {isHindi ? `सभी खाली हटाएँ (${visibleEmptyDefaults.length})` : `Remove All Unused (${visibleEmptyDefaults.length})`}
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                        {visibleEmptyDefaults.map(({ account: acc, reason }) => (
                          <div key={acc.id} className="hv-elevated border border-[var(--border-primary)] rounded-xl p-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-[var(--text-primary)] truncate">
                                [{acc.code}] {acc.name}
                              </p>
                              <p className="text-[10px] text-[var(--text-muted)] truncate">
                                {acc.mainGroup || acc.subCategory} • ₹0.00 • {reason}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setKeptEmptyLedgerIds(prev => [...prev, acc.id])}
                                className="px-2 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold text-[10px] cursor-pointer"
                              >
                                {isHindi ? 'रखें' : 'Keep'}
                              </button>
                              {onPruneEmptySystemLedgers && perms.canBulkReclassify && (
                                <button
                                  type="button"
                                  onClick={() => onPruneEmptySystemLedgers([acc.id])}
                                  className="px-2 py-1 rounded-lg hv-pill-rose border font-bold text-[10px] cursor-pointer hover:opacity-90"
                                >
                                  {isHindi ? 'हटाएँ' : 'Remove'}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="p-4 border-t border-[var(--border-primary)] hv-elevated flex items-center justify-between gap-3">
              <span className="text-xs text-[var(--text-muted)]">
                {visibleDuplicateCount > 0
                  ? (isHindi
                      ? `${selectedDupClusterIds.length} समूह चुने गए`
                      : `${selectedDupClusterIds.length} cluster(s) selected for merge`)
                  : ''}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDupAuditModal(false)}
                  className="px-4 py-2 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  {isHindi ? 'बंद करें' : 'Close'}
                </button>
                {onMergeDuplicateLedgers && visibleDuplicateCount > 0 && (
                  perms.canBulkReclassify ? (
                    <button
                      type="button"
                      disabled={selectedDupClusterIds.length === 0}
                      onClick={() => {
                        onMergeDuplicateLedgers(selectedDupClusterIds, dupMergeStrategy);
                        setSelectedDupClusterIds([]);
                      }}
                      className={`px-5 py-2 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 ${
                        selectedDupClusterIds.length > 0
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-lg cursor-pointer'
                          : 'bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-subtle)] cursor-not-allowed'
                      }`}
                    >
                      <GitMerge className="w-4 h-4" />
                      <span>{isHindi ? 'चयनित मर्ज स्वीकृत करें' : 'Approve Merge Selected'}</span>
                    </button>
                  ) : (
                    <span className="text-[11px] hv-pill-amber border px-3 py-1.5 rounded-xl font-semibold">
                      {isHindi ? 'केवल रीड-ओनली ऑडिट (मर्ज अनुमति नहीं)' : 'Audit Preview Only (No Merge Permission)'}
                    </span>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Delete Confirmation Modal */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="hv-surface border border-rose-500/40 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl hv-pill-rose border flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-[var(--text-primary)]">
                  {confirmDeleteTarget.kind === 'GROUP'
                    ? (isHindi ? 'खाता समूह हटाने की पुष्टि' : 'Delete Custom Account Group?')
                    : (isHindi ? 'लेजर खाता हटाने की पुष्टि' : 'Delete Ledger Account?')}
                </h3>
                <p className="text-xs text-[var(--text-muted)]">{confirmDeleteTarget.name}</p>
              </div>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {confirmDeleteTarget.kind === 'GROUP'
                ? (isHindi
                    ? `क्या आप वाकई कस्टम ग्रुप "${confirmDeleteTarget.name}" को हटाना चाहते हैं?`
                    : `Are you sure you want to delete custom account group "${confirmDeleteTarget.name}"?`)
                : (isHindi
                    ? `क्या आप वाकई लेजर खाता "${confirmDeleteTarget.name}" को स्थायी रूप से हटाना चाहते हैं?`
                    : `Are you sure you want to permanently delete ledger account "${confirmDeleteTarget.name}"?`)}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold rounded-xl text-xs transition cursor-pointer"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmDeleteTarget.kind === 'GROUP' && onDeleteGroup) {
                    onDeleteGroup(confirmDeleteTarget.id);
                  } else if (confirmDeleteTarget.kind === 'ACCOUNT' && onDeleteAccount) {
                    onDeleteAccount(confirmDeleteTarget.id);
                  }
                  setConfirmDeleteTarget(null);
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
