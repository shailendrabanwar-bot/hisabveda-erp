import * as XLSX from 'xlsx';
import { Account, AccountCategory, AccountGroup, AppData, PartyMaster } from '../types';
import {
  AccountBalance,
  getEffectiveAccountCategory,
  getSignedLedgerAmount,
  isEffectiveStockOpeningAccount,
  isFixedAssetLedger,
  isNonCurrentLiabilityLedger,
  resolveBalanceSheetSide,
} from './accounting';
import { getSafeCompanyDisplayName } from './companyProfile';
import { buildCashFlowExcelWorkbook, calculateCashFlowStatement } from './cashFlow';

export interface AccountingAmounts {
  openingDr: number;
  openingCr: number;
  periodDr: number;
  periodCr: number;
  closingDr: number;
  closingCr: number;
  signedAmount: number;
}

export interface HierarchyChildNode extends AccountingAmounts {
  id: string;
  code: string;
  name: string;
  kind: 'ACCOUNT' | 'PARTY';
  gstin?: string;
  subLabel?: string;
  account?: Account;
  party?: PartyMaster;
}

export interface HierarchyLedgerNode extends AccountingAmounts {
  id: string;
  code: string;
  name: string;
  account: Account;
  subGroupName: string;
  children: HierarchyChildNode[];
}

export interface HierarchySubGroupNode extends AccountingAmounts {
  id: string;
  name: string;
  parentGroupName: string;
  ledgers: HierarchyLedgerNode[];
}

export interface HierarchyPrimaryGroupNode extends AccountingAmounts {
  id: string;
  name: string;
  category: AccountCategory;
  subGroups: HierarchySubGroupNode[];
}

export const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

const emptyAmounts = (): AccountingAmounts => ({
  openingDr: 0,
  openingCr: 0,
  periodDr: 0,
  periodCr: 0,
  closingDr: 0,
  closingCr: 0,
  signedAmount: 0,
});

const addAmounts = (target: AccountingAmounts, add: AccountingAmounts): void => {
  target.openingDr = round2(target.openingDr + add.openingDr);
  target.openingCr = round2(target.openingCr + add.openingCr);
  target.periodDr = round2(target.periodDr + add.periodDr);
  target.periodCr = round2(target.periodCr + add.periodCr);
  target.closingDr = round2(target.closingDr + add.closingDr);
  target.closingCr = round2(target.closingCr + add.closingCr);
  target.signedAmount = round2(target.signedAmount + add.signedAmount);
};

export const isDebtorLedgerAccount = (acc: Account): boolean => {
  if (acc.id === 'acc_debtors') return true;
  const text = `${acc.mainGroup || ''} ${acc.subCategory || ''} ${acc.name || ''}`.toLowerCase();
  return text.includes('sundry debtor') || (acc.category === 'ASSET' && text.includes('debtor'));
};

export const isCreditorLedgerAccount = (acc: Account): boolean => {
  if (acc.id === 'acc_creditors') return true;
  const text = `${acc.mainGroup || ''} ${acc.subCategory || ''} ${acc.name || ''}`.toLowerCase();
  return text.includes('sundry creditor') || (acc.category === 'LIABILITY' && text.includes('creditor'));
};

/**
 * Computes Opening, Period Debit/Credit, and Closing Dr/Cr for every PartyMaster
 * in a single fast pass so Debtor/Creditor parent ledgers can expand down to Party Sub-Ledgers.
 */
export function computePartyTreeSummaries(data: AppData): Map<string, HierarchyChildNode> {
  const parties = data.parties || [];
  const map = new Map<string, HierarchyChildNode>();
  const nameToIds = new Map<string, string[]>();

  for (const p of parties) {
    const openAmt = Math.abs(Number(p.openingBalance) || 0);
    const openType = p.openingBalanceType || p.balanceType || 'DR';
    const openingDr = openType === 'DR' ? round2(openAmt) : 0;
    const openingCr = openType === 'CR' ? round2(openAmt) : 0;
    map.set(p.id, {
      id: p.id,
      code: p.code || '',
      name: p.name,
      kind: 'PARTY',
      gstin: p.gstin || '',
      subLabel: p.type,
      party: p,
      openingDr,
      openingCr,
      periodDr: 0,
      periodCr: 0,
      closingDr: 0,
      closingCr: 0,
      signedAmount: 0,
    });
    const norm = (p.name || '').trim().toLowerCase();
    if (norm) {
      const list = nameToIds.get(norm) || [];
      list.push(p.id);
      nameToIds.set(norm, list);
    }
  }

  const resolvePartyId = (partyId?: string, partyName?: string): string | undefined => {
    if (partyId && map.has(partyId)) return partyId;
    const norm = (partyName || '').trim().toLowerCase();
    if (!norm) return undefined;
    const matches = nameToIds.get(norm);
    return matches && matches.length > 0 ? matches[0] : undefined;
  };

  // Pre-index receipt/payment vouchers by party ID (O(V)) to avoid O(Invoices * Vouchers) scans
  const receiptsByPid = new Map<string, typeof data.vouchers>();
  const paymentsByPid = new Map<string, typeof data.vouchers>();
  for (const v of data.vouchers || []) {
    if (!v || (v as any).isOptional || (v as any).isCancelled) continue;
    if (v.type !== 'RECEIPT' && v.type !== 'PAYMENT') continue;
    const pid = resolvePartyId(v.partyId, v.partyName);
    if (!pid) continue;
    const targetMap = v.type === 'RECEIPT' ? receiptsByPid : paymentsByPid;
    let list = targetMap.get(pid);
    if (!list) {
      list = [];
      targetMap.set(pid, list);
    }
    list.push(v);
  }

  for (const inv of data.invoices || []) {
    if (!inv || inv.status === 'CANCELLED' || inv.invoiceType === 'DELIVERY_CHALLAN') continue;
    const pid = resolvePartyId(inv.partyId, inv.partyName);
    if (!pid) continue;
    const node = map.get(pid)!;
    node.periodDr = round2(node.periodDr + (Number(inv.grandTotal) || 0));
    if ((inv.amountPaid || 0) > 0) {
      const partyReceipts = receiptsByPid.get(pid);
      const hasLinkedReceipt = partyReceipts
        ? partyReceipts.some(
            (v) =>
              v.referenceNo === inv.invoiceNumber ||
              (v.narration && v.narration.includes(inv.invoiceNumber))
          )
        : false;
      if (!hasLinkedReceipt) {
        node.periodCr = round2(node.periodCr + (Number(inv.amountPaid) || 0));
      }
    }
  }

  for (const pur of data.purchaseInvoices || []) {
    if (!pur || pur.status === 'CANCELLED') continue;
    const pid = resolvePartyId(pur.partyId || (pur as any).vendorId, pur.partyName);
    if (!pid) continue;
    const node = map.get(pid)!;
    node.periodCr = round2(node.periodCr + (Number(pur.grandTotal) || 0));
    if ((pur.amountPaid || 0) > 0) {
      const partyPayments = paymentsByPid.get(pid);
      const hasLinkedPayment = partyPayments
        ? partyPayments.some(
            (v) =>
              v.referenceNo === pur.billNumber ||
              (pur.supplierInvoiceNo && v.referenceNo === pur.supplierInvoiceNo) ||
              (v.narration && v.narration.includes(pur.billNumber))
          )
        : false;
      if (!hasLinkedPayment) {
        node.periodDr = round2(node.periodDr + (Number(pur.amountPaid) || 0));
      }
    }
  }

  for (const vch of data.vouchers || []) {
    if (!vch || (vch as any).isOptional || (vch as any).isCancelled) continue;
    const pidFromHeader = resolvePartyId(vch.partyId, vch.partyName);
    let appliedToLine = false;
    for (const line of vch.entries || []) {
      if (line.accountId && map.has(line.accountId)) {
        const node = map.get(line.accountId)!;
        node.periodDr = round2(node.periodDr + (Number(line.debit) || 0));
        node.periodCr = round2(node.periodCr + (Number(line.credit) || 0));
        appliedToLine = true;
      }
    }
    if (!appliedToLine && pidFromHeader) {
      const node = map.get(pidFromHeader)!;
      if (vch.type === 'RECEIPT') {
        node.periodCr = round2(node.periodCr + (Number(vch.totalAmount) || 0));
      } else if (vch.type === 'PAYMENT') {
        node.periodDr = round2(node.periodDr + (Number(vch.totalAmount) || 0));
      }
    }
  }

  for (const note of data.debitCreditNotes || []) {
    if (!note) continue;
    const pid = resolvePartyId(note.partyId, note.partyName);
    if (!pid) continue;
    const node = map.get(pid)!;
    if (note.type === 'CREDIT_NOTE') {
      node.periodCr = round2(node.periodCr + (Number(note.grandTotal) || 0));
    } else {
      node.periodDr = round2(node.periodDr + (Number(note.grandTotal) || 0));
    }
  }

  for (const node of map.values()) {
    const netDr = round2(node.openingDr - node.openingCr + (node.periodDr - node.periodCr));
    node.closingDr = netDr >= 0 ? netDr : 0;
    node.closingCr = netDr < 0 ? round2(Math.abs(netDr)) : 0;
    const isVendor = node.party?.type === 'VENDOR';
    node.signedAmount = isVendor ? round2(-netDr) : netDr;
  }

  return map;
}

export function buildLedgerAmounts(
  acc: Account,
  bal: AccountBalance | undefined,
  effCat: AccountCategory
): AccountingAmounts {
  const openingDr = acc.balanceType === 'DR' ? round2(acc.openingBalance || 0) : 0;
  const openingCr = acc.balanceType === 'CR' ? round2(acc.openingBalance || 0) : 0;
  const periodDr = bal ? Math.max(0, round2(bal.debit - openingDr)) : 0;
  const periodCr = bal ? Math.max(0, round2(bal.credit - openingCr)) : 0;
  const closingDr = bal && bal.balanceType === 'DR' ? round2(bal.netBalance) : 0;
  const closingCr = bal && bal.balanceType === 'CR' ? round2(bal.netBalance) : 0;
  const signedAmount = round2(getSignedLedgerAmount(bal, effCat));
  return {
    openingDr,
    openingCr,
    periodDr,
    periodCr,
    closingDr,
    closingCr,
    signedAmount,
  };
}

export function isNonZeroAmounts(a: AccountingAmounts): boolean {
  return (
    Math.abs(a.openingDr) > 0.005 ||
    Math.abs(a.openingCr) > 0.005 ||
    Math.abs(a.periodDr) > 0.005 ||
    Math.abs(a.periodCr) > 0.005 ||
    Math.abs(a.closingDr) > 0.005 ||
    Math.abs(a.closingCr) > 0.005 ||
    Math.abs(a.signedAmount) > 0.005
  );
}

export function resolveAccountGroupMeta(
  acc: Account,
  effCat: AccountCategory,
  accountGroups?: AccountGroup[],
  preIndexed?: { byId: Map<string, AccountGroup>; byName: Map<string, AccountGroup> }
): { primaryGroupName: string; subGroupName: string } {
  const subGroupName =
    acc.mainGroup?.trim() ||
    acc.subCategory?.trim() ||
    (effCat === 'ASSET'
      ? 'Current Assets'
      : effCat === 'LIABILITY'
      ? 'Current Liabilities'
      : effCat === 'EQUITY'
      ? 'Capital Account'
      : effCat === 'REVENUE'
      ? 'Direct Incomes'
      : 'Indirect Expenses');

  let matchedGroup: AccountGroup | undefined;
  let parentGrp: AccountGroup | undefined;
  if (preIndexed) {
    matchedGroup =
      (acc.parentGroupId ? preIndexed.byId.get(acc.parentGroupId) : undefined) ||
      preIndexed.byName.get(subGroupName.toLowerCase());
    if (matchedGroup?.parentGroupId && !matchedGroup.parentGroupName?.trim()) {
      parentGrp = preIndexed.byId.get(matchedGroup.parentGroupId);
    }
  } else {
    matchedGroup = (accountGroups || []).find(
      (g) =>
        (acc.parentGroupId && g.id === acc.parentGroupId) ||
        g.name.toLowerCase() === subGroupName.toLowerCase()
    );
    if (matchedGroup?.parentGroupId && !matchedGroup.parentGroupName?.trim()) {
      parentGrp = (accountGroups || []).find((g) => g.id === matchedGroup!.parentGroupId);
    }
  }

  let primaryGroupName = matchedGroup?.parentGroupName?.trim() || '';
  if (!primaryGroupName && parentGrp) {
    primaryGroupName = parentGrp.name;
  }

  if (!primaryGroupName) {
    if (effCat === 'ASSET') {
      primaryGroupName = isFixedAssetLedger(acc, accountGroups) ? 'Fixed Assets' : 'Current Assets';
    } else if (effCat === 'LIABILITY') {
      primaryGroupName = isNonCurrentLiabilityLedger(acc, accountGroups)
        ? 'Non-Current / Long-Term Liabilities'
        : 'Current Liabilities';
    } else if (effCat === 'EQUITY') {
      primaryGroupName = 'Capital & Equity';
    } else if (effCat === 'REVENUE') {
      primaryGroupName = subGroupName.toLowerCase().includes('indirect')
        ? 'Indirect Incomes'
        : 'Direct Incomes / Sales';
    } else {
      primaryGroupName = subGroupName.toLowerCase().includes('direct') ||
        subGroupName.toLowerCase().includes('purchase')
        ? 'Direct Expenses & Purchases'
        : 'Indirect Expenses';
    }
  }

  return { primaryGroupName, subGroupName };
}

/**
 * Builds an expandable Sub-Group -> Parent Ledger -> Sub-Ledger / Party Ledger tree
 * for a slice of accounts (used in FinancialStatements sections and FinancialDetailModal).
 */
export function buildSubGroupHierarchy(
  accounts: Account[],
  data: AppData,
  balancesMap: Map<string, AccountBalance>,
  partyMap: Map<string, HierarchyChildNode>,
  options?: {
    primaryGroupLabel?: string;
    includeZero?: boolean;
    balanceSheetMode?: boolean;
  }
): HierarchySubGroupNode[] {
  const accountById = new Map<string, Account>(accounts.map((a) => [a.id, a]));

  // Find explicit child sub-ledger accounts pointing to a parent Account ID
  const childAccountsByParentId = new Map<string, Account[]>();
  const attachedAsChildIds = new Set<string>();

  for (const acc of accounts) {
    if (acc.parentGroupId && acc.parentGroupId !== acc.id && accountById.has(acc.parentGroupId)) {
      const parentAcc = accountById.get(acc.parentGroupId)!;
      if (!parentAcc.isGroup) {
        const list = childAccountsByParentId.get(parentAcc.id) || [];
        list.push(acc);
        childAccountsByParentId.set(parentAcc.id, list);
        attachedAsChildIds.add(acc.id);
      }
    }
  }

  const subGroupsMap = new Map<string, HierarchySubGroupNode>();
  const groupById = new Map<string, AccountGroup>();
  const groupByName = new Map<string, AccountGroup>();
  for (const g of data.accountGroups || []) {
    if (!g) continue;
    if (g.id) groupById.set(g.id, g);
    const low = (g.name || '').toLowerCase();
    if (low && !groupByName.has(low)) groupByName.set(low, g);
  }
  const groupIndex = { byId: groupById, byName: groupByName };

  // Pre-partition Debtor / Creditor party children once rather than scanning all parties per Debtor/Creditor ledger
  const debtorPartyChildren: HierarchyChildNode[] = [];
  const creditorPartyChildren: HierarchyChildNode[] = [];
  for (const pNode of partyMap.values()) {
    if (!isNonZeroAmounts(pNode)) continue;
    const pType = pNode.party?.type;
    if (pType === 'CUSTOMER' || (pType === 'BOTH' && (pNode.closingDr > 0.005 || pNode.closingCr <= 0.005))) {
      debtorPartyChildren.push(pNode);
    }
    if (pType === 'VENDOR' || (pType === 'BOTH' && pNode.closingCr > 0.005)) {
      creditorPartyChildren.push(pNode);
    }
  }

  for (const acc of accounts) {
    if (acc.isGroup || attachedAsChildIds.has(acc.id)) continue;
    const effCat = getEffectiveAccountCategory(acc, data.accountGroups);
    const bal = balancesMap.get(acc.id);
    const displayCat = options?.balanceSheetMode
      ? (resolveBalanceSheetSide(acc, bal, data.accountGroups) || effCat)
      : effCat;
    const amounts = buildLedgerAmounts(acc, bal, displayCat);
    if (!options?.includeZero && !isNonZeroAmounts(amounts)) continue;

    const meta = resolveAccountGroupMeta(acc, displayCat, data.accountGroups, groupIndex);
    const subGroupName = meta.subGroupName;
    const parentGroupName = options?.primaryGroupLabel || meta.primaryGroupName;

    // Build children (explicit child sub-ledgers + Party Sub-Ledgers for Sundry Debtors / Creditors)
    const children: HierarchyChildNode[] = [];
    const childAccs = childAccountsByParentId.get(acc.id) || [];
    for (const cAcc of childAccs) {
      const cEffCat = getEffectiveAccountCategory(cAcc, data.accountGroups);
      const cBal = balancesMap.get(cAcc.id);
      const cDisplayCat = options?.balanceSheetMode
        ? (resolveBalanceSheetSide(cAcc, cBal, data.accountGroups) || cEffCat)
        : cEffCat;
      const cAmounts = buildLedgerAmounts(cAcc, cBal, cDisplayCat);
      if (options?.includeZero || isNonZeroAmounts(cAmounts)) {
        children.push({
          id: cAcc.id,
          code: cAcc.code,
          name: cAcc.name,
          kind: 'ACCOUNT',
          subLabel: cAcc.subCategory,
          account: cAcc,
          ...cAmounts,
        });
      }
    }

    if (isDebtorLedgerAccount(acc)) {
      children.push(...debtorPartyChildren);
    } else if (isCreditorLedgerAccount(acc)) {
      children.push(...creditorPartyChildren);
    }

    children.sort(
      (a, b) =>
        Math.max(b.closingDr, b.closingCr, Math.abs(b.signedAmount)) -
        Math.max(a.closingDr, a.closingCr, Math.abs(a.signedAmount))
    );

    if (!subGroupsMap.has(subGroupName)) {
      subGroupsMap.set(subGroupName, {
        id: `sg_${parentGroupName}_${subGroupName}`,
        name: subGroupName,
        parentGroupName,
        ledgers: [],
        ...emptyAmounts(),
      });
    }

    const sg = subGroupsMap.get(subGroupName)!;
    const ledgerNode: HierarchyLedgerNode = {
      id: acc.id,
      code: acc.code,
      name: acc.name,
      account: acc,
      subGroupName,
      children,
      ...amounts,
    };
    sg.ledgers.push(ledgerNode);
    addAmounts(sg, amounts);
  }

  const list = Array.from(subGroupsMap.values());
  list.forEach((sg) => {
    sg.ledgers.sort((a, b) => Math.abs(b.signedAmount) - Math.abs(a.signedAmount));
  });
  list.sort((a, b) => {
    const purA = (a.name || '').toLowerCase().includes('purchase') ? 0 : 1;
    const purB = (b.name || '').toLowerCase().includes('purchase') ? 0 : 1;
    if (purA !== purB) return purA - purB;
    return Math.abs(b.signedAmount) - Math.abs(a.signedAmount);
  });
  return list;
}

export function buildPrimaryGroupHierarchy(
  accounts: Account[],
  data: AppData,
  balancesMap: Map<string, AccountBalance>,
  partyMap: Map<string, HierarchyChildNode>,
  options?: { includeZero?: boolean; balanceSheetMode?: boolean }
): HierarchyPrimaryGroupNode[] {
  const subGroups = buildSubGroupHierarchy(accounts, data, balancesMap, partyMap, options);
  const primaryMap = new Map<string, HierarchyPrimaryGroupNode>();

  for (const sg of subGroups) {
    const firstLedger = sg.ledgers[0]?.account;
    const cat = firstLedger
      ? (options?.balanceSheetMode
          ? (resolveBalanceSheetSide(firstLedger, balancesMap.get(firstLedger.id), data.accountGroups) ||
             getEffectiveAccountCategory(firstLedger, data.accountGroups))
          : getEffectiveAccountCategory(firstLedger, data.accountGroups))
      : 'ASSET';
    const key = sg.parentGroupName || sg.name;
    if (!primaryMap.has(key)) {
      primaryMap.set(key, {
        id: `pg_${key}`,
        name: key,
        category: cat,
        subGroups: [],
        ...emptyAmounts(),
      });
    }
    const pg = primaryMap.get(key)!;
    pg.subGroups.push(sg);
    addAmounts(pg, sg);
  }

  return Array.from(primaryMap.values()).sort(
    (a, b) => Math.abs(b.closingDr - b.closingCr) - Math.abs(a.closingDr - a.closingCr)
  );
}

/**
 * Clean tabular `.xlsx` workbook exporter with pure numeric Debit / Credit / Balance cells
 * (zero currency symbols inside number cells so Excel `=SUM(...)` works seamlessly).
 */
export function exportFinancialStatementExcel(params: {
  reportType: 'TRADING_PL' | 'BS' | 'TB' | 'SCH34' | 'CASH_FLOW';
  data: AppData;
  periodLabel: string;
  balancesMap: Map<string, AccountBalance>;
  allMergedAccounts: Account[];
  openingStock: number;
  closingStock: number;
  grossProfit: number;
  netProfit: number;
  totalAssetsCalculated: number;
  totalLiabilitiesAndEquity: number;
  tbOptions?: {
    showOpening: boolean;
    showTransactions: boolean;
    showClosing: boolean;
  };
}) {
  const {
    reportType,
    data,
    periodLabel,
    balancesMap,
    allMergedAccounts,
    openingStock,
    closingStock,
    grossProfit,
    netProfit,
    totalAssetsCalculated,
    totalLiabilitiesAndEquity,
    tbOptions = { showOpening: true, showTransactions: true, showClosing: true },
  } = params;

  const safeCompanyDisplayName = getSafeCompanyDisplayName(data.company);
  const safeName = (getSafeCompanyDisplayName(data.company, 'Company')).replace(/[^a-zA-Z0-9]/g, '_');

  if (reportType === 'CASH_FLOW') {
    const cf = calculateCashFlowStatement(data, { closingStockOverride: closingStock });
    const cfWb = buildCashFlowExcelWorkbook(cf, data.company, periodLabel);
    XLSX.writeFile(cfWb, `Cash_Flow_Statement_AS3_${safeName}.xlsx`);
    return;
  }

  const partyMap = computePartyTreeSummaries(data);
  const wb = XLSX.utils.book_new();

  const flattenTreeToSheetRows = (
    primaryGroups: HierarchyPrimaryGroupNode[],
    sectionLabel?: string
  ): any[][] => {
    const rows: any[][] = [];
    for (const pg of primaryGroups) {
      rows.push([
        sectionLabel || pg.category,
        'Group',
        pg.name,
        '',
        '',
        '',
        round2(pg.openingDr),
        round2(pg.openingCr),
        round2(pg.periodDr),
        round2(pg.periodCr),
        round2(pg.closingDr),
        round2(pg.closingCr),
        round2(pg.signedAmount),
      ]);
      for (const sg of pg.subGroups) {
        rows.push([
          sectionLabel || pg.category,
          'Sub-Group',
          pg.name,
          sg.name,
          '',
          '',
          round2(sg.openingDr),
          round2(sg.openingCr),
          round2(sg.periodDr),
          round2(sg.periodCr),
          round2(sg.closingDr),
          round2(sg.closingCr),
          round2(sg.signedAmount),
        ]);
        for (const l of sg.ledgers) {
          rows.push([
            sectionLabel || pg.category,
            'Parent Ledger',
            pg.name,
            sg.name,
            l.name,
            l.code,
            round2(l.openingDr),
            round2(l.openingCr),
            round2(l.periodDr),
            round2(l.periodCr),
            round2(l.closingDr),
            round2(l.closingCr),
            round2(l.signedAmount),
          ]);
          for (const ch of l.children) {
            rows.push([
              sectionLabel || pg.category,
              ch.kind === 'PARTY' ? 'Party Sub-Ledger' : 'Sub-Ledger',
              pg.name,
              sg.name,
              `${l.name} > ${ch.name}`,
              ch.code || '',
              round2(ch.openingDr),
              round2(ch.openingCr),
              round2(ch.periodDr),
              round2(ch.periodCr),
              round2(ch.closingDr),
              round2(ch.closingCr),
              round2(ch.signedAmount),
            ]);
          }
        }
      }
    }
    return rows;
  };

  const treeHeaders = [
    'Section / Category',
    'Hierarchy Level',
    'Primary Group',
    'Sub-Group',
    'Ledger / Party Account',
    'Code',
    'Opening Debit',
    'Opening Credit',
    'Period Debit',
    'Period Credit',
    'Closing Debit',
    'Closing Credit',
    'Net Signed Balance',
  ];

  const effCatOf = (acc: Account) => getEffectiveAccountCategory(acc, data.accountGroups);

  if (reportType === 'BS') {
    const bsSideOf = (a: Account) => resolveBalanceSheetSide(a, balancesMap.get(a.id), data.accountGroups);
    const assetAccs = allMergedAccounts.filter(
      (a) => bsSideOf(a) === 'ASSET' && !isEffectiveStockOpeningAccount(a, data)
    );
    const liabEqAccs = allMergedAccounts.filter((a) => {
      const side = bsSideOf(a);
      return side === 'LIABILITY' || side === 'EQUITY';
    });

    const assetGroups = buildPrimaryGroupHierarchy(assetAccs, data, balancesMap, partyMap, { balanceSheetMode: true });
    const liabEqGroups = buildPrimaryGroupHierarchy(liabEqAccs, data, balancesMap, partyMap, { balanceSheetMode: true });

    const bsRows: any[][] = [
      [`${safeCompanyDisplayName} — Balance Sheet Statement (Tally Hierarchy)`],
      [`Period: ${periodLabel} | Currency: ${data.company.currency || 'INR'}`],
      [],
      treeHeaders,
      ...flattenTreeToSheetRows(liabEqGroups, 'Capital & Liabilities'),
      [
        'Capital & Liabilities',
        'Computed',
        'Reserves & Surplus',
        'Profit & Loss A/c',
        'Current Period Net Profit / (Loss)',
        '',
        0,
        0,
        0,
        0,
        netProfit < 0 ? round2(Math.abs(netProfit)) : 0,
        netProfit >= 0 ? round2(netProfit) : 0,
        round2(netProfit),
      ],
      [
        'Capital & Liabilities TOTAL',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        round2(totalLiabilitiesAndEquity),
        round2(totalLiabilitiesAndEquity),
      ],
      [],
      ...flattenTreeToSheetRows(assetGroups, 'Assets'),
      [
        'Assets',
        'Computed',
        'Current Assets',
        'Stock-in-Hand',
        'Closing Stock Valuation',
        '',
        0,
        0,
        0,
        0,
        round2(closingStock),
        0,
        round2(closingStock),
      ],
      [
        'Assets TOTAL',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        round2(totalAssetsCalculated),
        '',
        round2(totalAssetsCalculated),
      ],
    ];

    const ws = XLSX.utils.aoa_to_sheet(bsRows);
    ws['!cols'] = [
      { wch: 22 },
      { wch: 16 },
      { wch: 24 },
      { wch: 24 },
      { wch: 32 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Balance Sheet Tree');
    XLSX.writeFile(wb, `Balance_Sheet_Tree_${safeName}.xlsx`);
    return;
  }

  if (reportType === 'TRADING_PL') {
    const revAndExpAccs = allMergedAccounts.filter((a) => {
      const cat = effCatOf(a);
      return cat === 'REVENUE' || cat === 'EXPENSE';
    });
    const plGroups = buildPrimaryGroupHierarchy(revAndExpAccs, data, balancesMap, partyMap);

    const rows: any[][] = [
      [`${safeCompanyDisplayName} — Trading & Profit & Loss Statement`],
      [`Period: ${periodLabel} | Currency: ${data.company.currency || 'INR'}`],
      [],
      treeHeaders,
      [
        'TRADING ACCOUNT',
        'Computed',
        'Direct Costs',
        'Opening Stock',
        'Opening Stock Valuation',
        '',
        round2(openingStock),
        0,
        0,
        0,
        round2(openingStock),
        0,
        round2(openingStock),
      ],
      ...flattenTreeToSheetRows(plGroups),
      [
        'TRADING ACCOUNT',
        'Computed',
        'Stock-in-Hand',
        'Closing Stock',
        'Closing Stock Valuation',
        '',
        0,
        0,
        0,
        0,
        0,
        round2(closingStock),
        round2(closingStock),
      ],
      [
        'SUMMARY',
        'Result',
        'Trading Account',
        '',
        grossProfit >= 0 ? 'Gross Profit c/d' : 'Gross Loss c/d',
        '',
        '',
        '',
        '',
        '',
        grossProfit < 0 ? round2(Math.abs(grossProfit)) : 0,
        grossProfit >= 0 ? round2(grossProfit) : 0,
        round2(grossProfit),
      ],
      [
        'SUMMARY',
        'Result',
        'Profit & Loss',
        '',
        netProfit >= 0 ? 'Net Profit c/f' : 'Net Loss c/f',
        '',
        '',
        '',
        '',
        '',
        netProfit < 0 ? round2(Math.abs(netProfit)) : 0,
        netProfit >= 0 ? round2(netProfit) : 0,
        round2(netProfit),
      ],
    ];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 20 },
      { wch: 16 },
      { wch: 24 },
      { wch: 24 },
      { wch: 32 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Trading & P&L');
    XLSX.writeFile(wb, `Trading_PL_Statement_${safeName}.xlsx`);
    return;
  }

  // TB or SCH34
  const primaryGroups = buildPrimaryGroupHierarchy(allMergedAccounts, data, balancesMap, partyMap);

  const tbHeaders: string[] = [
    'Hierarchy Level',
    'Primary Group',
    'Sub-Group',
    'Code',
    'Account / Party Name',
    'Category',
  ];
  if (tbOptions.showOpening) tbHeaders.push('Opening Debit', 'Opening Credit');
  if (tbOptions.showTransactions) tbHeaders.push('Transactions Debit', 'Transactions Credit');
  if (tbOptions.showClosing || (!tbOptions.showOpening && !tbOptions.showTransactions)) {
    tbHeaders.push('Closing Debit', 'Closing Credit');
  }

  const pushNumericCols = (arr: any[], a: AccountingAmounts) => {
    if (tbOptions.showOpening) arr.push(round2(a.openingDr), round2(a.openingCr));
    if (tbOptions.showTransactions) arr.push(round2(a.periodDr), round2(a.periodCr));
    if (tbOptions.showClosing || (!tbOptions.showOpening && !tbOptions.showTransactions)) {
      arr.push(round2(a.closingDr), round2(a.closingCr));
    }
  };

  const tbRows: any[][] = [
    [`${safeCompanyDisplayName} — ${reportType === 'SCH34' ? 'Schedule III / IV' : 'Trial Balance Statement'}`],
    [`Period: ${periodLabel} | Currency: ${data.company.currency || 'INR'}`],
    [],
    tbHeaders,
  ];

  const grandTotals = emptyAmounts();
  for (const pg of primaryGroups) {
    const pgRow: any[] = ['Group', pg.name, '', '', pg.name, pg.category];
    pushNumericCols(pgRow, pg);
    tbRows.push(pgRow);
    addAmounts(grandTotals, pg);

    for (const sg of pg.subGroups) {
      const sgRow: any[] = ['Sub-Group', pg.name, sg.name, '', sg.name, pg.category];
      pushNumericCols(sgRow, sg);
      tbRows.push(sgRow);

      for (const l of sg.ledgers) {
        const lRow: any[] = ['Parent Ledger', pg.name, sg.name, l.code, l.name, l.account.category];
        pushNumericCols(lRow, l);
        tbRows.push(lRow);

        for (const ch of l.children) {
          const chRow: any[] = [
            ch.kind === 'PARTY' ? 'Party Sub-Ledger' : 'Sub-Ledger',
            pg.name,
            sg.name,
            ch.code || '',
            `${l.name} > ${ch.name}`,
            l.account.category,
          ];
          pushNumericCols(chRow, ch);
          tbRows.push(chRow);
        }
      }
    }
  }

  const totalRow: any[] = ['TOTAL', '', '', '', 'Grand Total', ''];
  pushNumericCols(totalRow, grandTotals);
  tbRows.push(totalRow);

  const ws = XLSX.utils.aoa_to_sheet(tbRows);
  ws['!cols'] = [
    { wch: 16 },
    { wch: 24 },
    { wch: 24 },
    { wch: 12 },
    { wch: 32 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, reportType === 'SCH34' ? 'Schedule III IV' : 'Trial Balance');
  XLSX.writeFile(wb, `${reportType === 'SCH34' ? 'Schedule_III_IV' : 'Trial_Balance'}_${safeName}.xlsx`);
}
