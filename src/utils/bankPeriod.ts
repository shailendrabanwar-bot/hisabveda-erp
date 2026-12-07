import { Account, AccountGroup, AppData, BankStatementLine, JournalEntryLine, Voucher } from '../types';
import { isCashLedger } from './accounting';
import type { AccountBalance } from './accounting';

export type BankPeriodGranularity = 'ALL' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY';

export interface BankPeriodBucket {
  key: string;
  label: string;
  fromDate: string;
  toDate: string;
  stmtCredit: number;
  stmtDebit: number;
  stmtNetFlow: number;
  stmtCount: number;
  stmtReconciledCount: number;
  stmtPendingCount: number;
  bookReceipts: number;
  bookPayments: number;
  bookNetFlow: number;
  bookCount: number;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function normalizeBankIsoDate(rawDate?: string): string | null {
  if (!rawDate) return null;
  const trimmed = String(rawDate).trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }
  const dmyMatch = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    if (y >= 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }
  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return null;
  return `${parsed.getUTCFullYear()}-${pad2(parsed.getUTCMonth() + 1)}-${pad2(parsed.getUTCDate())}`;
}

function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${pad2(d)} ${SHORT_MONTHS[(m - 1) % 12]} ${y}`;
}

export function getBankPeriodInfo(
  rawDate: string | undefined,
  granularity: BankPeriodGranularity
): { key: string; label: string; fromDate: string; toDate: string } | null {
  if (granularity === 'ALL') return null;
  const iso = normalizeBankIsoDate(rawDate);
  if (!iso) return null;

  const [y, m, d] = iso.split('-').map(Number);

  if (granularity === 'DAILY') {
    return {
      key: iso,
      label: formatShortDate(iso),
      fromDate: iso,
      toDate: iso,
    };
  }

  if (granularity === 'WEEKLY') {
    const utcDate = new Date(Date.UTC(y, m - 1, d));
    const dayOfWeek = utcDate.getUTCDay(); // 0=Sun .. 6=Sat
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(utcDate);
    monday.setUTCDate(utcDate.getUTCDate() + diffToMonday);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);

    const mondayIso = `${monday.getUTCFullYear()}-${pad2(monday.getUTCMonth() + 1)}-${pad2(monday.getUTCDate())}`;
    const sundayIso = `${sunday.getUTCFullYear()}-${pad2(sunday.getUTCMonth() + 1)}-${pad2(sunday.getUTCDate())}`;
    return {
      key: `W_${mondayIso}`,
      label: `${pad2(monday.getUTCDate())} ${SHORT_MONTHS[monday.getUTCMonth()]} – ${pad2(sunday.getUTCDate())} ${SHORT_MONTHS[sunday.getUTCMonth()]} ${sunday.getUTCFullYear()}`,
      fromDate: mondayIso,
      toDate: sundayIso,
    };
  }

  if (granularity === 'MONTHLY') {
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return {
      key: `${y}-${pad2(m)}`,
      label: `${FULL_MONTHS[(m - 1) % 12]} ${y}`,
      fromDate: `${y}-${pad2(m)}-01`,
      toDate: `${y}-${pad2(m)}-${pad2(lastDay)}`,
    };
  }

  // QUARTERLY (Indian FY: Q1 Apr-Jun, Q2 Jul-Sep, Q3 Oct-Dec, Q4 Jan-Mar)
  const qNum = m >= 4 && m <= 6 ? 1 : m >= 7 && m <= 9 ? 2 : m >= 10 && m <= 12 ? 3 : 4;
  const fyStartYear = m >= 4 ? y : y - 1;
  const fyShortNext = pad2((fyStartYear + 1) % 100);
  const qRanges: Record<number, { start: string; end: string; months: string }> = {
    1: { start: `${fyStartYear}-04-01`, end: `${fyStartYear}-06-30`, months: 'Apr–Jun' },
    2: { start: `${fyStartYear}-07-01`, end: `${fyStartYear}-09-30`, months: 'Jul–Sep' },
    3: { start: `${fyStartYear}-10-01`, end: `${fyStartYear}-12-31`, months: 'Oct–Dec' },
    4: { start: `${fyStartYear + 1}-01-01`, end: `${fyStartYear + 1}-03-31`, months: 'Jan–Mar' },
  };
  const info = qRanges[qNum];
  return {
    key: `FY${fyStartYear}_Q${qNum}`,
    label: `Q${qNum} (${info.months}) FY ${fyStartYear}-${fyShortNext}`,
    fromDate: info.start,
    toDate: info.end,
  };
}

export function buildBankPeriodicSummary(
  statementLines: BankStatementLine[],
  bankBookVouchers: Voucher[],
  selectedBankId: string | undefined,
  granularity: BankPeriodGranularity,
  getVoucherFlow?: (v: Voucher) => { debit: number; credit: number }
): BankPeriodBucket[] {
  if (granularity === 'ALL') return [];

  const map = new Map<string, BankPeriodBucket>();

  const getOrCreate = (info: { key: string; label: string; fromDate: string; toDate: string }): BankPeriodBucket => {
    let bucket = map.get(info.key);
    if (!bucket) {
      bucket = {
        key: info.key,
        label: info.label,
        fromDate: info.fromDate,
        toDate: info.toDate,
        stmtCredit: 0,
        stmtDebit: 0,
        stmtNetFlow: 0,
        stmtCount: 0,
        stmtReconciledCount: 0,
        stmtPendingCount: 0,
        bookReceipts: 0,
        bookPayments: 0,
        bookNetFlow: 0,
        bookCount: 0,
      };
      map.set(info.key, bucket);
    }
    return bucket;
  };

  for (const line of statementLines) {
    const info = getBankPeriodInfo(line.date, granularity);
    if (!info) continue;
    const b = getOrCreate(info);
    const amt = Number(line.amount) || 0;
    if (line.type === 'CREDIT') b.stmtCredit += amt;
    else b.stmtDebit += amt;
    b.stmtNetFlow = b.stmtCredit - b.stmtDebit;
    b.stmtCount += 1;
    if (line.reconciled || line.isReconciled) b.stmtReconciledCount += 1;
    else b.stmtPendingCount += 1;
  }

  for (const v of bankBookVouchers) {
    const info = getBankPeriodInfo(v.date, granularity);
    if (!info) continue;
    const b = getOrCreate(info);
    let receiptAmt = 0;
    let paymentAmt = 0;
    if (getVoucherFlow) {
      const flow = getVoucherFlow(v);
      receiptAmt = flow.debit;
      paymentAmt = flow.credit;
    } else if (selectedBankId) {
      for (const e of v.entries || []) {
        if (e.accountId === selectedBankId) {
          receiptAmt += Number(e.debit) || 0;
          paymentAmt += Number(e.credit) || 0;
        }
      }
    } else if (v.type === 'RECEIPT') {
      receiptAmt = Number(v.totalAmount) || 0;
    } else if (v.type === 'PAYMENT') {
      paymentAmt = Number(v.totalAmount) || 0;
    }
    b.bookReceipts += receiptAmt;
    b.bookPayments += paymentAmt;
    b.bookNetFlow = b.bookReceipts - b.bookPayments;
    b.bookCount += 1;
  }

  return Array.from(map.values())
    .map((b) => ({
      ...b,
      stmtCredit: Math.round(b.stmtCredit * 100) / 100,
      stmtDebit: Math.round(b.stmtDebit * 100) / 100,
      stmtNetFlow: Math.round(b.stmtNetFlow * 100) / 100,
      bookReceipts: Math.round(b.bookReceipts * 100) / 100,
      bookPayments: Math.round(b.bookPayments * 100) / 100,
      bookNetFlow: Math.round(b.bookNetFlow * 100) / 100,
    }))
    .sort((a, b) => b.fromDate.localeCompare(a.fromDate));
}

export function normalizeBankLedgerName(raw?: string): string {
  let s = (raw || '').toLowerCase().trim();
  if (!s) return '';
  // Strip bracketed code prefixes e.g. "[6194] HDFC Bank A/c" -> "hdfc bank a/c"
  s = s.replace(/^\s*\[[^\]]*\]\s*/g, '');
  s = s
    .replace(/\(\s*(dr|cr|debit|credit)\s*\)/gi, ' ')
    .replace(/&/g, ' and ')
    .replace(/\b(a\/c|ac|acct|account|accounts|ledger|ltd|limited)\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return s;
}

function normalizeBankBaseWithoutTrailingDigits(raw?: string): string {
  const norm = normalizeBankLedgerName(raw);
  if (!norm) return '';
  return norm.replace(/\b\d{3,}\b/g, '').replace(/\s+/g, ' ').trim();
}

function extractBankDigits(raw?: string): string {
  const matches = (raw || '').match(/\d{3,}/g);
  if (!matches || matches.length === 0) return '';
  return [...matches].sort().join('|');
}

export function isBankNameMatch(nameA?: string, nameB?: string): boolean {
  const normA = normalizeBankLedgerName(nameA);
  const normB = normalizeBankLedgerName(nameB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  // Guard distinct account suffixes e.g. HDFC 6194 vs HDFC 8821
  const digA = extractBankDigits(nameA);
  const digB = extractBankDigits(nameB);
  if (digA && digB && digA !== digB) return false;

  const baseA = normalizeBankBaseWithoutTrailingDigits(nameA);
  const baseB = normalizeBankBaseWithoutTrailingDigits(nameB);
  return Boolean(baseA && baseB && baseA === baseB);
}

export type BankGroupKind = 'BANK_AC' | 'BANK_OD' | '';

export function resolveAccountBankGroupKind(
  acc?: Account | null,
  accountGroups?: AccountGroup[]
): BankGroupKind {
  if (!acc || acc.isGroup) return '';
  if (isCashLedger(acc)) return '';
  const cat = (acc.category || '').toUpperCase().trim();
  if (cat && cat !== 'ASSET' && cat !== 'LIABILITY') return '';
  const nLow = (acc.name || '').toLowerCase();
  if (
    nLow.includes('cash in hand') ||
    nLow.includes('cash-in-hand') ||
    nLow.includes('petty cash') ||
    nLow === 'cash'
  ) {
    return '';
  }
  const parts = [
    acc.subCategory || '',
    acc.mainGroup || '',
    (acc as any).tallyGroup || '',
    (acc as any).groupName || '',
  ];
  if (accountGroups && accountGroups.length > 0 && acc.parentGroupId) {
    const grpMap = new Map(accountGroups.map(g => [g.id, g]));
    const visited = new Set<string>();
    let curId: string | undefined = acc.parentGroupId;
    while (curId && !visited.has(curId)) {
      visited.add(curId);
      const grp = grpMap.get(curId);
      if (!grp) break;
      parts.push(grp.name || '', grp.parentGroupName || '');
      curId = grp.parentGroupId;
    }
  }
  const combined = parts.join(' ').toLowerCase();
  if (
    combined.includes('cash in hand') ||
    combined.includes('cash-in-hand') ||
    combined.includes('petty cash')
  ) {
    return '';
  }
  if (
    combined.includes('bank od') ||
    combined.includes('bank occ') ||
    combined.includes('overdraft') ||
    combined.includes('cash credit')
  ) {
    return 'BANK_OD';
  }
  if (
    combined.includes('bank account') ||
    combined.includes('cash & bank') ||
    combined.includes('cash and bank') ||
    (acc as any).type === 'BANK'
  ) {
    return 'BANK_AC';
  }
  return '';
}

function classifyGenericGroupName(raw?: string): BankGroupKind {
  const s = (raw || '').toLowerCase().trim();
  if (!s) return '';
  if (
    s === 'bank od' ||
    s === 'bank od a/c' ||
    s === 'bank od account' ||
    s === 'bank occ a/c' ||
    s === 'overdraft'
  ) {
    return 'BANK_OD';
  }
  if (s === 'bank accounts' || s === 'bank account' || s === 'cash & bank accounts') {
    return 'BANK_AC';
  }
  return '';
}

export interface BankVoucherIndex {
  vouchersByBankId: Map<string, Voucher[]>;
  voucherCountByBankId: Map<string, number>;
  fallbackFlowDeltaByBankId: Map<string, number>;
  isEntryMatchedToBank: (entry: JournalEntryLine, bank: Account) => boolean;
  getVoucherFlowForBank: (voucher: Voucher, bank: Account) => { debit: number; credit: number };
}

/**
 * Single-pass multi-signal index matching Payment, Receipt, Contra, and Journal vouchers
 * to Bank ledgers via:
 *   1. Exact Ledger ID (`e.accountId === bank.id` / `v.bankAccountId === bank.id`)
 *   2. Normalized Ledger Name (`e.accountName` / `v.paymentMode` / `bankAccountName`)
 *   3. Account Group fallback (`"Bank Accounts"` / `"Bank OD A/c"`) when not claimed by another bank
 */
export function buildBankVoucherIndex(
  data: AppData,
  bankAccounts: Account[]
): BankVoucherIndex {
  const vouchersByBankId = new Map<string, Voucher[]>();
  const voucherCountByBankId = new Map<string, number>();
  const fallbackFlowDeltaByBankId = new Map<string, number>();

  for (const b of bankAccounts) {
    vouchersByBankId.set(b.id, []);
    voucherCountByBankId.set(b.id, 0);
    fallbackFlowDeltaByBankId.set(b.id, 0);
  }

  const bankById = new Map(bankAccounts.map(b => [b.id, b]));
  const accountsById = new Map((data.accounts || []).map(a => [a.id, a]));
  const bankGroupKinds = new Map<string, BankGroupKind>();
  const banksByGroupKind = new Map<BankGroupKind, Account[]>();
  for (const b of bankAccounts) {
    const kind = resolveAccountBankGroupKind(b, data.accountGroups) || 'BANK_AC';
    bankGroupKinds.set(b.id, kind);
    const list = banksByGroupKind.get(kind) || [];
    list.push(b);
    banksByGroupKind.set(kind, list);
  }

  // Pass 1: count direct ID/name hits per bank so generic group fallbacks pick the genuinely active bank in that group
  const directHitsByBankId = new Map<string, number>();
  for (const v of data.vouchers || []) {
    if (!v || (v as any).isCancelled || (v as any).isOptional) continue;
    for (const e of v.entries || []) {
      if (e.accountId && bankById.has(e.accountId)) {
        directHitsByBankId.set(e.accountId, (directHitsByBankId.get(e.accountId) || 0) + 1);
      } else if (e.accountName) {
        const m = bankAccounts.find(b => isBankNameMatch(e.accountName, b.name));
        if (m) directHitsByBankId.set(m.id, (directHitsByBankId.get(m.id) || 0) + 1);
      }
    }
  }

  // Primary bank per group (prefers active bank with transactions > non-zero opening > non-acc_bank)
  const pickPrimaryBankForGroup = (kind: BankGroupKind): Account | undefined => {
    const groupBanks = banksByGroupKind.get(kind) || [];
    if (groupBanks.length === 0) return undefined;
    const scored = [...groupBanks].sort((a, b) => {
      const aHits = directHitsByBankId.get(a.id) || 0;
      const bHits = directHitsByBankId.get(b.id) || 0;
      if ((aHits > 0) !== (bHits > 0)) return bHits > 0 ? 1 : -1;
      const aNotPlaceholder = a.id !== 'acc_bank' ? 1 : 0;
      const bNotPlaceholder = b.id !== 'acc_bank' ? 1 : 0;
      if (aNotPlaceholder !== bNotPlaceholder) return bNotPlaceholder - aNotPlaceholder;
      const aOp = Math.abs(Number(a.openingBalance) || 0) > 0.001 ? 1 : 0;
      const bOp = Math.abs(Number(b.openingBalance) || 0) > 0.001 ? 1 : 0;
      if (aOp !== bOp) return bOp - aOp;
      return bHits - aHits;
    });
    return scored[0];
  };

  const resolveBankForEntry = (entry: JournalEntryLine): { bank?: Account; exactById: boolean } => {
    if (entry.accountId && bankById.has(entry.accountId)) {
      return { bank: bankById.get(entry.accountId), exactById: true };
    }
    const genericGroupKind = classifyGenericGroupName(entry.accountName);
    if (!genericGroupKind && entry.accountName) {
      const nameMatches = bankAccounts.filter(b => isBankNameMatch(entry.accountName, b.name));
      if (nameMatches.length > 0) {
        const chosen = nameMatches.find(b => b.id !== 'acc_bank') || nameMatches[0];
        return { bank: chosen, exactById: false };
      }
    }
    const refAcc = entry.accountId ? accountsById.get(entry.accountId) : undefined;
    if (refAcc) {
      if (isCashLedger(refAcc)) {
        return { bank: undefined, exactById: false };
      }
      if (bankById.has(refAcc.id)) {
        return { bank: bankById.get(refAcc.id), exactById: true };
      }
    }
    // Group fallback only when entry is unlinked/generic bank group (never stealing from another bank ledger)
    const entryGroupKind =
      (refAcc ? resolveAccountBankGroupKind(refAcc, data.accountGroups) : '') ||
      genericGroupKind;
    if (entryGroupKind) {
      const target = pickPrimaryBankForGroup(entryGroupKind);
      if (target) return { bank: target, exactById: false };
    }
    return { bank: undefined, exactById: false };
  };

  const entryMatchCache = new WeakMap<JournalEntryLine, Account | null>();

  for (const v of data.vouchers || []) {
    if (!v || (v as any).isCancelled || (v as any).isOptional) continue;

    const touchedBankIds = new Set<string>();
    const flowByBank = new Map<string, { debit: number; credit: number; nonExactNet: number }>();

    for (const e of v.entries || []) {
      const { bank, exactById } = resolveBankForEntry(e);
      entryMatchCache.set(e, bank || null);
      if (!bank) continue;
      touchedBankIds.add(bank.id);
      const prev = flowByBank.get(bank.id) || { debit: 0, credit: 0, nonExactNet: 0 };
      const dr = Number(e.debit) || 0;
      const cr = Number(e.credit) || 0;
      prev.debit += dr;
      prev.credit += cr;
      if (!exactById) {
        prev.nonExactNet += dr - cr;
      }
      flowByBank.set(bank.id, prev);
    }

    // Fallback: voucher header `bankAccountId`, `bankAccountName`, or `paymentMode`
    if (touchedBankIds.size === 0) {
      let headerBank: Account | undefined;
      let exactById = false;
      if (v.bankAccountId && bankById.has(v.bankAccountId)) {
        headerBank = bankById.get(v.bankAccountId);
        exactById = true;
      } else {
        const candidateLabels = [
          (v as any).bankAccountName,
          v.bankAccountId,
          v.paymentMode,
        ].filter(Boolean) as string[];
        for (const label of candidateLabels) {
          const m = bankAccounts.find(b => isBankNameMatch(label, b.name));
          if (m) {
            headerBank = m;
            break;
          }
          const gk = classifyGenericGroupName(label);
          if (gk) {
            headerBank = pickPrimaryBankForGroup(gk);
            if (headerBank) break;
          }
        }
      }
      if (headerBank) {
        touchedBankIds.add(headerBank.id);
        const amt = Number(v.totalAmount) || 0;
        const dr = v.type === 'RECEIPT' ? amt : 0;
        const cr = v.type === 'PAYMENT' ? amt : 0;
        flowByBank.set(headerBank.id, {
          debit: dr,
          credit: cr,
          // calculateAccountBalances does not process header-only bankAccountId without matching entry accountId
          nonExactNet: exactById ? (dr - cr) : (dr - cr),
        });
      }
    }

    touchedBankIds.forEach((bId) => {
      vouchersByBankId.get(bId)?.push(v);
      voucherCountByBankId.set(bId, (voucherCountByBankId.get(bId) || 0) + 1);
      const flow = flowByBank.get(bId);
      if (flow && Math.abs(flow.nonExactNet) > 0.0001) {
        fallbackFlowDeltaByBankId.set(bId, (fallbackFlowDeltaByBankId.get(bId) || 0) + flow.nonExactNet);
      }
    });
  }

  const isEntryMatchedToBank = (entry: JournalEntryLine, bank: Account): boolean => {
    const cached = entryMatchCache.get(entry);
    if (cached !== undefined) {
      return cached?.id === bank.id;
    }
    return resolveBankForEntry(entry).bank?.id === bank.id;
  };

  const getVoucherFlowForBank = (voucher: Voucher, bank: Account): { debit: number; credit: number } => {
    let debit = 0;
    let credit = 0;
    let matchedEntry = false;
    for (const e of voucher.entries || []) {
      if (isEntryMatchedToBank(e, bank)) {
        debit += Number(e.debit) || 0;
        credit += Number(e.credit) || 0;
        matchedEntry = true;
      }
    }
    if (!matchedEntry) {
      const amt = Number(voucher.totalAmount) || 0;
      if (voucher.type === 'RECEIPT') debit += amt;
      else if (voucher.type === 'PAYMENT') credit += amt;
    }
    return { debit, credit };
  };

  return {
    vouchersByBankId,
    voucherCountByBankId,
    fallbackFlowDeltaByBankId,
    isEntryMatchedToBank,
    getVoucherFlowForBank,
  };
}

/**
 * Automatically selects the first active bank ledger with transactions (or non-zero balance),
 * preferring real company bank ledgers (e.g. HDFC Bank A/c) over an empty default Bank Account (1020).
 */
export function selectPreferredBankAccount(
  bankAccounts: Account[],
  voucherCountByBankId: Map<string, number>,
  accountBalancesMap?: Map<string, AccountBalance>
): string {
  if (bankAccounts.length === 0) return '';

  // 1. Prefer the first non-default-placeholder bank ledger that actually has transactions
  const companyBankWithTx = bankAccounts.find(
    a => a.id !== 'acc_bank' && (voucherCountByBankId.get(a.id) || 0) > 0
  );
  if (companyBankWithTx) return companyBankWithTx.id;

  // 2. Otherwise the first bank ledger with transactions (even if it's acc_bank)
  const anyBankWithTx = bankAccounts.find(a => (voucherCountByBankId.get(a.id) || 0) > 0);
  if (anyBankWithTx) return anyBankWithTx.id;

  // 3. Otherwise the first non-default bank ledger with non-zero opening/net balance
  const hasNonZeroBal = (acc: Account): boolean => {
    if (Math.abs(Number(acc.openingBalance) || 0) > 0.001) return true;
    const bal = accountBalancesMap?.get(acc.id);
    return Boolean(bal && Math.abs(bal.netBalance || 0) > 0.001);
  };
  const companyBankWithBal = bankAccounts.find(a => a.id !== 'acc_bank' && hasNonZeroBal(a));
  if (companyBankWithBal) return companyBankWithBal.id;

  const anyBankWithBal = bankAccounts.find(hasNonZeroBal);
  if (anyBankWithBal) return anyBankWithBal.id;

  // 4. Otherwise first non-placeholder bank ledger, then bankAccounts[0]
  return bankAccounts.find(a => a.id !== 'acc_bank')?.id || bankAccounts[0].id;
}

