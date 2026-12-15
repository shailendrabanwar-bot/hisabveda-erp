import { Account, AppData, PartyMaster } from '../types';

/**
 * Generates a canonical normalized lookup key for Indian accounting ledgers & party names.
 * Handles common Tally / ERP variations such as:
 * - "M/s Sharma Traders A/c" vs "Sharma Traders" vs "Sharma  Traders (Dr)"
 * - "HDFC Bank Account" vs "HDFC Bank A/c"
 * - "Cash-in-Hand" vs "Cash in Hand" vs "Cash A/c"
 */
export function canonicalLedgerKey(name: string): string {
  let s = (name || '').toLowerCase().trim();
  if (!s) return '';

  // Remove trailing Dr/Cr markers in parentheses e.g. "(Dr)", "(Cr)"
  s = s.replace(/\(\s*(dr|cr|debit|credit)\s*\)/gi, ' ');

  // Remove common Indian business honorific prefixes
  s = s.replace(/^(m\/s\.?|ms\.?|mr\.?|mrs\.?|shri|smt\.?|late)\s+/i, '');

  // Normalize '&' -> 'and' and common corporate abbreviations
  s = s
    .replace(/&/g, ' and ')
    .replace(/\bprivate\s+limited\b/gi, 'pvtltd')
    .replace(/\bpvt\.?\s*ltd\.?\b/gi, 'pvtltd')
    .replace(/\blimited\b/gi, 'ltd')
    .replace(/\baccount\b|\baccounts\b|\ba\/c\b|\bacct\.?\b|\bledger\b/gi, ' ');

  // Canonical alias for primary Cash ledger variations
  const collapsed = s.replace(/[^a-z0-9]/g, '');
  if (collapsed === 'cashinhand' || collapsed === 'cash') {
    return 'cash';
  }
  return collapsed;
}

/**
 * Tokenizes a name after removing filler words for fuzzy similarity matching.
 */
function canonicalTokens(name: string): string[] {
  let s = (name || '').toLowerCase().trim();
  s = s.replace(/\(\s*(dr|cr|debit|credit)\s*\)/gi, ' ');
  s = s.replace(/^(m\/s\.?|ms\.?|mr\.?|mrs\.?|shri|smt\.?|late)\s+/i, '');
  s = s
    .replace(/&/g, ' and ')
    .replace(/\b(private|pvt|limited|ltd|llp|inc|co|company|account|accounts|a\/c|acct|ledger|the|and|in|hand)\b/gi, ' ');

  return s
    .split(/[^a-z0-9]+/)
    .map(t => t.trim())
    .filter(t => t.length > 0);
}

let _levRowA = new Int32Array(128);
let _levRowB = new Int32Array(128);

/**
 * Levenshtein distance for fuzzy name similarity checking (zero-allocation two-row DP with optional maxDist early exit).
 */
function levenshtein(a: string, b: string, maxDist: number = 0x7fffffff): number {
  if (a === b) return 0;
  let m = a.length;
  let n = b.length;
  if (!m) return n;
  if (!n) return m;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;

  // Ensure n <= m so DP rows are minimal width
  if (n > m) {
    const tmpStr = a;
    a = b;
    b = tmpStr;
    const tmpLen = m;
    m = n;
    n = tmpLen;
  }

  if (_levRowA.length <= n) {
    const cap = Math.max(n + 1, _levRowA.length * 2);
    _levRowA = new Int32Array(cap);
    _levRowB = new Int32Array(cap);
  }

  let prev = _levRowA;
  let curr = _levRowB;
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    const chA = a.charCodeAt(i - 1);
    curr[0] = i;
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      const val = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

const STATUTORY_SUBHEADS = ['cgst', 'sgst', 'utgst', 'ugst', 'igst', 'cess', 'tds', 'tcs', 'vat', 'epf', 'pf', 'esi', 'esic', 'pt'] as const;
const STATUTORY_SUBHEAD_REGEXES = STATUTORY_SUBHEADS.map(h => new RegExp(`\\b${h}\\b`, 'i'));

const RX_DIGIT_TOKENS = /\d+[a-z]{0,2}\b/g;
const RX_ELEC_CREDIT = /\belectronic\s+credit\b|\be[\s-]*credit\b/i;
const RX_ELEC_CASH = /\belectronic\s+cash\b|\be[\s-]*cash\b/i;
const RX_ELEC_LIAB = /\belectronic\s+liability\b|\be[\s-]*liability\b/i;
const RX_INPUT_ITC = /\b(input\s*tax\s*credit|itc|input)\b/i;
const RX_OUTPUT_PAYABLE = /\b(output|payable|liability)\b/i;

const EXCLUSIVE_PAIR_REGEXES: Array<[RegExp, RegExp]> = [
  [/\brcm\b|\breverse\s+charge\b/i, /\bnon[\s-]*rcm\b|\bforward\s+charge\b/i],
  [/\bdebit\b/i, /\bcredit\b/i],
  [/\breceivable\b|\breceived\b|\brecovered\b/i, /\bpayable\b|\bpaid\b|\ballowed\b/i],
  [/\binward\b/i, /\boutward\b/i],
  [/\bopening\b/i, /\bclosing\b/i],
  [/\bsales?\b/i, /\bpurchases?\b/i],
  [/\bdirect\b/i, /\bindirect\b/i],
  [/\bsaving(s)?\b/i, /\bcurrent\b|\bod\b|\boverdraft\b|\bcc\b/i],
];

interface ConflictSignature {
  numTokensKey: string;
  statMask: number;
  gstKind: number;
  pairMask: number;
}

function computeConflictSignature(name: string): ConflictSignature {
  const s = (name || '').toLowerCase();
  const matches = s.match(RX_DIGIT_TOKENS);
  const numTokensKey = matches && matches.length > 0 ? (matches.length === 1 ? matches[0] : [...matches].sort().join('|')) : '';

  let statMask = 0;
  for (let i = 0; i < STATUTORY_SUBHEAD_REGEXES.length; i++) {
    if (STATUTORY_SUBHEAD_REGEXES[i].test(s)) {
      statMask |= (1 << i);
    }
  }

  let gstKind = 0;
  if (RX_ELEC_CREDIT.test(s)) gstKind = 1;
  else if (RX_ELEC_CASH.test(s)) gstKind = 2;
  else if (RX_ELEC_LIAB.test(s)) gstKind = 3;
  else if (RX_INPUT_ITC.test(s)) gstKind = 4;
  else if (RX_OUTPUT_PAYABLE.test(s)) gstKind = 5;

  let pairMask = 0;
  for (let i = 0; i < EXCLUSIVE_PAIR_REGEXES.length; i++) {
    const [rx1, rx2] = EXCLUSIVE_PAIR_REGEXES[i];
    if (rx1.test(s)) pairMask |= (1 << (i * 2));
    if (rx2.test(s)) pairMask |= (1 << (i * 2 + 1));
  }

  return { numTokensKey, statMask, gstKind, pairMask };
}

function hasSignatureConflict(a: ConflictSignature, b: ConflictSignature): boolean {
  if (a.numTokensKey !== b.numTokensKey) return true;
  if (a.statMask !== b.statMask) return true;
  if ((a.gstKind !== 0 || b.gstKind !== 0) && a.gstKind !== b.gstKind) return true;
  if ((((a.pairMask & 0x5555) << 1) & b.pairMask) !== 0) return true;
  if ((((b.pairMask & 0x5555) << 1) & a.pairMask) !== 0) return true;
  // Asymmetric RCM presence
  if (((a.pairMask ^ b.pairMask) & 1) !== 0) return true;
  return false;
}

/**
 * Strict statutory & directional accounting guard.
 * Guarantees that distinct GST/statutory/accounting ledgers such as:
 * - "Electronic Credit Ledger CGST" vs "Input Tax Credit - CGST"
 * - "Electronic Credit Ledger CGST" vs "Electronic Cash Ledger CGST"
 * - "Input Tax Credit - CGST" vs "Input Tax Credit - SGST"
 * - "CGST Input" vs "CGST Output"
 * - "Interest Paid" vs "Interest Received"
 * NEVER get flagged as duplicates.
 */
export function hasStatutoryOrNumericConflict(nameA: string, nameB: string): boolean {
  return hasSignatureConflict(computeConflictSignature(nameA), computeConflictSignature(nameB));
}

/**
 * Computes similarity score [0..100] between two names.
 */
export function computeNameSimilarity(nameA: string, nameB: string): number {
  if (hasStatutoryOrNumericConflict(nameA, nameB)) return 0;

  const keyA = canonicalLedgerKey(nameA);
  const keyB = canonicalLedgerKey(nameB);
  if (!keyA || !keyB) return 0;
  if (keyA === keyB) return 100;

  const tokA = canonicalTokens(nameA);
  const tokB = canonicalTokens(nameB);
  if (tokA.length > 0 && tokB.length > 0 && tokA.join('') === tokB.join('')) {
    return 98;
  }

  // Guard against false merges on distinct leading acronyms (e.g. "lnct" vs "jnct")
  // or distinct leading words (e.g. "narendra" vs "dharmendra").
  if (tokA.length >= 2 && tokB.length >= 2) {
    const firstA = tokA[0];
    const firstB = tokB[0];
    if (firstA !== firstB) {
      if (firstA.length <= 5 && firstB.length <= 5) {
        return 0;
      }
      if (levenshtein(firstA, firstB, 1) > 1) {
        return 0;
      }
    }
  }

  // Only perform edit-distance check on reasonably sized keys to prevent short-code false positives
  const maxLen = Math.max(keyA.length, keyB.length);
  if (maxLen < 6) return 0;

  const dist = levenshtein(keyA, keyB);
  const charScore = Math.round(((maxLen - dist) / maxLen) * 100);

  // Also check token overlap (order-independent e.g. "Traders Sharma" vs "Sharma Traders")
  if (tokA.length >= 2 && tokB.length >= 2 && tokA.length === tokB.length) {
    const sortedA = [...tokA].sort().join('|');
    const sortedB = [...tokB].sort().join('|');
    if (sortedA === sortedB) return 95;
  }

  return charScore;
}

export interface DuplicateLedgerCluster {
  clusterId: string;
  entityType: 'ACCOUNT' | 'PARTY';
  matchType: 'EXACT_NAME' | 'SIMILAR_NAME' | 'GSTIN_MATCH';
  confidence: number;
  reason: string;
  reasonHindi: string;
  primaryAccount?: Account;
  duplicateAccounts?: Account[];
  primaryParty?: PartyMaster;
  duplicateParties?: PartyMaster[];
  txCounts: Record<string, number>;
}

export interface DuplicateAuditReport {
  accountClusters: DuplicateLedgerCluster[];
  partyClusters: DuplicateLedgerCluster[];
  totalDuplicateRecords: number;
}

/**
 * Counts transaction references for each Account ID & Party ID so auto-merge keeps the most active ledger as primary.
 */
function buildUsageCountMaps(data: AppData): {
  accCounts: Map<string, number>;
  partyCounts: Map<string, number>;
} {
  const accCounts = new Map<string, number>();
  const partyCounts = new Map<string, number>();

  const bumpAcc = (id?: string) => {
    if (!id) return;
    accCounts.set(id, (accCounts.get(id) || 0) + 1);
  };
  const bumpParty = (id?: string) => {
    if (!id) return;
    partyCounts.set(id, (partyCounts.get(id) || 0) + 1);
  };

  (data.vouchers || []).forEach(v => {
    if (v.partyId) bumpParty(v.partyId);
    if (v.bankAccountId) bumpAcc(v.bankAccountId);
    (v.entries || []).forEach(e => bumpAcc(e.accountId));
  });
  (data.invoices || []).forEach(i => bumpParty(i.partyId));
  (data.purchaseInvoices || []).forEach(p => bumpParty(p.partyId));
  (data.purchaseOrders || []).forEach(po => bumpParty(po.partyId));
  (data.debitCreditNotes || []).forEach(n => bumpParty(n.partyId));
  (data.bankStatements || []).forEach(b => bumpAcc(b.allocatedAccountId));
  (data.budgets || []).forEach(b => bumpAcc(b.accountId));

  return { accCounts, partyCounts };
}

/**
 * Audits Chart of Accounts and Party Masters for exact and fuzzy duplicate ledgers.
 */
interface PreparedNameMeta extends ConflictSignature {
  key: string;
  tokJoined: string;
  sortedTokensKey: string;
  tokensLen: number;
  firstTok: string;
}

function prepareNameMeta(name: string): PreparedNameMeta {
  const sig = computeConflictSignature(name);
  const key = canonicalLedgerKey(name);
  if (!key) {
    return { ...sig, key: '', tokJoined: '', sortedTokensKey: '', tokensLen: 0, firstTok: '' };
  }
  const tok = canonicalTokens(name);
  const tokJoined = tok.length > 0 ? tok.join('') : '';
  const sortedTokensKey = tok.length >= 2 ? [...tok].sort().join('|') : '';
  return {
    ...sig,
    key,
    tokJoined,
    sortedTokensKey,
    tokensLen: tok.length,
    firstTok: tok[0] || '',
  };
}

function computeSimilarityFromMeta(a: PreparedNameMeta, b: PreparedNameMeta): number {
  if (!a.key || !b.key) return 0;
  if (a.key === b.key) return 100;
  if (a.tokJoined && b.tokJoined && a.tokJoined === b.tokJoined) {
    return 98;
  }

  if (a.tokensLen >= 2 && b.tokensLen >= 2 && a.firstTok && b.firstTok && a.firstTok !== b.firstTok) {
    if (a.firstTok.length <= 5 && b.firstTok.length <= 5) {
      return 0;
    }
    if (levenshtein(a.firstTok, b.firstTok, 1) > 1) {
      return 0;
    }
  }

  const maxLen = Math.max(a.key.length, b.key.length);
  if (maxLen < 6) return 0;

  if (
    a.tokensLen >= 2 &&
    b.tokensLen >= 2 &&
    a.tokensLen === b.tokensLen &&
    a.sortedTokensKey === b.sortedTokensKey
  ) {
    return 95;
  }

  // Edit distance cannot reach >= 88% if length delta exceeds maxAllowedDist
  const maxAllowedDist = Math.floor(maxLen * 0.125);
  if (Math.abs(a.key.length - b.key.length) > maxAllowedDist) {
    return 0;
  }

  const dist = levenshtein(a.key, b.key, maxAllowedDist);
  if (dist > maxAllowedDist) return 0;
  return Math.round(((maxLen - dist) / maxLen) * 100);
}

function addToIndexBucket<K>(map: Map<K, number[]>, key: K, idx: number) {
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  list.push(idx);
}

function lowerBoundGreater(arr: number[], target: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] <= target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function collectFuzzyTrigramCandidates(
  baseMeta: PreparedNameMeta,
  trigramMap: Map<string, number[]>,
  outSet: Set<number>,
  minIdx: number,
  visitedFlags: Uint8Array,
  metas: PreparedNameMeta[]
) {
  const key = baseMeta.key;
  const keyLen = key.length;
  if (keyLen < 7) return;
  const maxPossibleLen = Math.ceil(keyLen / 0.875);
  const maxEdits = Math.max(1, Math.floor(maxPossibleLen * 0.125));
  const numPos = keyLen - 2;
  const probeLimit = Math.min(numPos, 3 * maxEdits + 1);

  const scanBucket = (bucket: number[]) => {
    const len = bucket.length;
    if (len === 0 || bucket[len - 1] <= minIdx) return;
    const start = len > 8 ? lowerBoundGreater(bucket, minIdx) : 0;
    for (let b = start; b < len; b++) {
      const j = bucket[b];
      if (j <= minIdx || visitedFlags[j]) continue;
      const candMeta = metas[j];
      if (hasSignatureConflict(baseMeta, candMeta)) continue;
      const candLen = candMeta.key.length;
      const mx = keyLen > candLen ? keyLen : candLen;
      if (Math.abs(keyLen - candLen) <= Math.floor(mx * 0.125)) {
        outSet.add(j);
      }
    }
  };

  if (numPos <= probeLimit) {
    for (let p = 0; p < numPos; p++) {
      const bucket = trigramMap.get(key.slice(p, p + 3));
      if (bucket && bucket.length > 1) scanBucket(bucket);
    }
    return;
  }

  // Pick the 3*k + 1 rarest trigram positions with >= 2 entries without wrapper object allocations
  const buckets: (number[] | undefined)[] = new Array(numPos);
  const lengths = new Int32Array(numPos);
  const order = new Int32Array(numPos);
  for (let p = 0; p < numPos; p++) {
    const bucket = trigramMap.get(key.slice(p, p + 3));
    buckets[p] = bucket;
    lengths[p] = bucket && bucket.length > 1 ? bucket.length : 0x7fffffff;
    order[p] = p;
  }
  // Partial selection sort for top probeLimit smallest buckets (>= 2 entries)
  for (let i = 0; i < probeLimit; i++) {
    let minPos = i;
    let minLen = lengths[order[i]];
    for (let j = i + 1; j < numPos; j++) {
      const curLen = lengths[order[j]];
      if (curLen < minLen) {
        minLen = curLen;
        minPos = j;
        if (minLen <= 2) break;
      }
    }
    if (minLen === 0x7fffffff) break;
    if (minPos !== i) {
      const tmp = order[i];
      order[i] = order[minPos];
      order[minPos] = tmp;
    }
    const bucket = buckets[order[i]];
    if (bucket) {
      scanBucket(bucket);
    }
  }
}

/**
 * Audits Chart of Accounts and Party Masters for exact and fuzzy duplicate ledgers.
 */
export function findDuplicateLedgersAndParties(data: AppData): DuplicateAuditReport {
  const { accCounts, partyCounts } = buildUsageCountMaps(data);

  // 1. Inspect Accounts (Indexed by category + exact key + token keys + 3-gram buckets)
  const accounts = (data.accounts || []).filter(a => !a.isGroup);
  const visitedAccFlags = new Uint8Array(accounts.length);
  const accountClusters: DuplicateLedgerCluster[] = [];

  const accMetas = accounts.map(a => prepareNameMeta(a.name));
  const accByPartition = new Map<string, number[]>();
  for (let i = 0; i < accounts.length; i++) {
    const m = accMetas[i];
    if (!m.key) continue;
    const partKey = `${accounts[i].category}\0${m.numTokensKey}\0${m.statMask}\0${m.gstKind}`;
    addToIndexBucket(accByPartition, partKey, i);
  }

  accByPartition.forEach(catIndices => {
    if (catIndices.length < 2) return;
    const keyMap = new Map<string, number[]>();
    const tokJoinedMap = new Map<string, number[]>();
    const sortedTokMap = new Map<string, number[]>();
    const trigramMap = new Map<string, number[]>();

    for (let k = 0; k < catIndices.length; k++) {
      const idx = catIndices[k];
      const m = accMetas[idx];
      addToIndexBucket(keyMap, m.key, idx);
      if (m.tokJoined) addToIndexBucket(tokJoinedMap, m.tokJoined, idx);
      if (m.tokensLen >= 2 && m.sortedTokensKey) addToIndexBucket(sortedTokMap, m.sortedTokensKey, idx);
      if (m.key.length >= 7) {
        const seenGrams = new Set<string>();
        for (let p = 0; p <= m.key.length - 3; p++) {
          const gram = m.key.slice(p, p + 3);
          if (!seenGrams.has(gram)) {
            seenGrams.add(gram);
            addToIndexBucket(trigramMap, gram, idx);
          }
        }
      }
    }

    const candSet = new Set<number>();
    for (let k = 0; k < catIndices.length; k++) {
      const i = catIndices[k];
      if (visitedAccFlags[i]) continue;
      const base = accounts[i];
      const baseMeta = accMetas[i];
      if (!baseMeta.key) continue;

      candSet.clear();
      const kb = keyMap.get(baseMeta.key);
      if (kb) for (const j of kb) if (j > i && !visitedAccFlags[j]) candSet.add(j);
      if (baseMeta.tokJoined) {
        const tb = tokJoinedMap.get(baseMeta.tokJoined);
        if (tb) for (const j of tb) if (j > i && !visitedAccFlags[j]) candSet.add(j);
      }
      if (baseMeta.tokensLen >= 2 && baseMeta.sortedTokensKey) {
        const sb = sortedTokMap.get(baseMeta.sortedTokensKey);
        if (sb) for (const j of sb) if (j > i && !visitedAccFlags[j]) candSet.add(j);
      }
      collectFuzzyTrigramCandidates(baseMeta, trigramMap, candSet, i, visitedAccFlags, accMetas);

      if (candSet.size === 0) continue;
      const sortedCands = Array.from(candSet).sort((a, b) => a - b);

      const group: Array<{ idx: number; acc: Account; score: number }> = [{ idx: i, acc: base, score: 100 }];
      for (let c = 0; c < sortedCands.length; c++) {
        const j = sortedCands[c];
        if (visitedAccFlags[j]) continue;
        if (hasSignatureConflict(baseMeta, accMetas[j])) continue;
        const sim = computeSimilarityFromMeta(baseMeta, accMetas[j]);
        if (sim >= 88) {
          group.push({ idx: j, acc: accounts[j], score: sim });
        }
      }

      if (group.length > 1) {
        group.forEach(g => { visitedAccFlags[g.idx] = 1; });

        // Sort to select best primary ledger: System > Higher Tx Usage > Non-zero Opening > Shorter Clean Name
        const sorted = [...group].sort((a, b) => {
          if (Boolean(a.acc.isSystem) !== Boolean(b.acc.isSystem)) return a.acc.isSystem ? -1 : 1;
          const aTx = accCounts.get(a.acc.id) || 0;
          const bTx = accCounts.get(b.acc.id) || 0;
          if (aTx !== bTx) return bTx - aTx;
          const aOp = Math.abs(a.acc.openingBalance || 0) > 0 ? 1 : 0;
          const bOp = Math.abs(b.acc.openingBalance || 0) > 0 ? 1 : 0;
          if (aOp !== bOp) return bOp - aOp;
          return a.acc.name.length - b.acc.name.length;
        });

        const primary = sorted[0].acc;
        const dups = sorted.slice(1).map(s => s.acc);
        const minScore = Math.min(...sorted.slice(1).map(s => s.score));
        const isExact = minScore >= 98;

        const txCounts: Record<string, number> = {};
        sorted.forEach(s => {
          txCounts[s.acc.id] = accCounts.get(s.acc.id) || 0;
        });

        accountClusters.push({
          clusterId: `dup_acc_${primary.id}`,
          entityType: 'ACCOUNT',
          matchType: isExact ? 'EXACT_NAME' : 'SIMILAR_NAME',
          confidence: minScore,
          reason: isExact
            ? `Same ledger name/alias under ${primary.category} (${dups.map(d => `"${d.name}"`).join(', ')})`
            : `Similar spelling (${minScore}% match) under ${primary.category}: ${dups.map(d => `"${d.name}"`).join(', ')}`,
          reasonHindi: isExact
            ? `${primary.category} श्रेणी में समान नाम वाले लेज़र मिले (${dups.map(d => `"${d.name}"`).join(', ')})`
            : `${primary.category} श्रेणी में मिलते-जुलते नाम (${minScore}% मिलान): ${dups.map(d => `"${d.name}"`).join(', ')}`,
          primaryAccount: primary,
          duplicateAccounts: dups,
          txCounts
        });
      }
    }
  });

  // 2. Inspect Parties (Customers & Vendors)
  const parties = data.parties || [];
  const visitedPartyFlags = new Uint8Array(parties.length);
  const partyClusters: DuplicateLedgerCluster[] = [];

  if (parties.length > 1) {
    const partyMetas = parties.map(p => prepareNameMeta(p.name));
    const partyGstins = parties.map(p => (p.gstin || '').toUpperCase().trim());

    const gstinMap = new Map<string, number[]>();
    const partyBySig = new Map<string, number[]>();
    const partySigKeys = new Array<string>(parties.length);

    for (let i = 0; i < parties.length; i++) {
      const m = partyMetas[i];
      if (m.key) {
        const sigKey = `${m.numTokensKey}\0${m.statMask}\0${m.gstKind}`;
        partySigKeys[i] = sigKey;
        addToIndexBucket(partyBySig, sigKey, i);
      } else {
        partySigKeys[i] = '';
      }
      if (partyGstins[i].length === 15) {
        addToIndexBucket(gstinMap, partyGstins[i], i);
      }
    }

    interface PartyNameIndexes {
      keyMap: Map<string, number[]>;
      tokJoinedMap: Map<string, number[]>;
      sortedTokMap: Map<string, number[]>;
      trigramMap: Map<string, number[]>;
    }
    const sigIndexCache = new Map<string, PartyNameIndexes>();
    partyBySig.forEach((indices, sigKey) => {
      if (indices.length < 2) return;
      const keyMap = new Map<string, number[]>();
      const tokJoinedMap = new Map<string, number[]>();
      const sortedTokMap = new Map<string, number[]>();
      const trigramMap = new Map<string, number[]>();
      for (let k = 0; k < indices.length; k++) {
        const idx = indices[k];
        const m = partyMetas[idx];
        addToIndexBucket(keyMap, m.key, idx);
        if (m.tokJoined) addToIndexBucket(tokJoinedMap, m.tokJoined, idx);
        if (m.tokensLen >= 2 && m.sortedTokensKey) addToIndexBucket(sortedTokMap, m.sortedTokensKey, idx);
        if (m.key.length >= 7) {
          const seenGrams = new Set<string>();
          for (let p = 0; p <= m.key.length - 3; p++) {
            const gram = m.key.slice(p, p + 3);
            if (!seenGrams.has(gram)) {
              seenGrams.add(gram);
              addToIndexBucket(trigramMap, gram, idx);
            }
          }
        }
      }
      sigIndexCache.set(sigKey, { keyMap, tokJoinedMap, sortedTokMap, trigramMap });
    });

    const candSet = new Set<number>();
    for (let i = 0; i < parties.length; i++) {
      if (visitedPartyFlags[i]) continue;
      const base = parties[i];

      const baseMeta = partyMetas[i];
      const baseGstin = partyGstins[i];
      const hasValidBaseGstin = baseGstin.length === 15;
      if (!baseMeta.key && !hasValidBaseGstin) continue;

      candSet.clear();
      if (hasValidBaseGstin) {
        const gb = gstinMap.get(baseGstin);
        if (gb) for (const j of gb) if (j > i && !visitedPartyFlags[j]) candSet.add(j);
      }
      const sigIndexes = baseMeta.key ? sigIndexCache.get(partySigKeys[i]) : undefined;
      if (sigIndexes) {
        const kb = sigIndexes.keyMap.get(baseMeta.key);
        if (kb) for (const j of kb) if (j > i && !visitedPartyFlags[j]) candSet.add(j);
        if (baseMeta.tokJoined) {
          const tb = sigIndexes.tokJoinedMap.get(baseMeta.tokJoined);
          if (tb) for (const j of tb) if (j > i && !visitedPartyFlags[j]) candSet.add(j);
        }
        if (baseMeta.tokensLen >= 2 && baseMeta.sortedTokensKey) {
          const sb = sigIndexes.sortedTokMap.get(baseMeta.sortedTokensKey);
          if (sb) for (const j of sb) if (j > i && !visitedPartyFlags[j]) candSet.add(j);
        }
        collectFuzzyTrigramCandidates(baseMeta, sigIndexes.trigramMap, candSet, i, visitedPartyFlags, partyMetas);
      }

      if (candSet.size === 0) continue;
      const sortedCands = Array.from(candSet).sort((a, b) => a - b);

      const group: Array<{ idx: number; party: PartyMaster; score: number; byGstin: boolean }> = [
        { idx: i, party: base, score: 100, byGstin: false }
      ];

      for (let c = 0; c < sortedCands.length; c++) {
        const j = sortedCands[c];
        if (visitedPartyFlags[j]) continue;
        const cand = parties[j];

        const candGstin = partyGstins[j];
        const gstinMatch = hasValidBaseGstin && candGstin.length === 15 && candGstin === baseGstin;

        // Do not falsely merge two parties with completely different valid 15-digit GSTINs
        if (!gstinMatch && hasValidBaseGstin && candGstin.length === 15 && candGstin !== baseGstin) {
          continue;
        }

        // Do not falsely merge two parties with differing numeric tokens unless exact 15-digit GSTIN matches
        if (!gstinMatch && hasSignatureConflict(baseMeta, partyMetas[j])) {
          continue;
        }

        const sim = baseMeta.key ? computeSimilarityFromMeta(baseMeta, partyMetas[j]) : 0;
        if (gstinMatch || sim >= 88) {
          group.push({ idx: j, party: cand, score: gstinMatch ? 100 : sim, byGstin: gstinMatch });
        }
      }

      if (group.length > 1) {
        group.forEach(g => { visitedPartyFlags[g.idx] = 1; });

        const sorted = [...group].sort((a, b) => {
          const aG = (a.party.gstin || '').length === 15 ? 1 : 0;
          const bG = (b.party.gstin || '').length === 15 ? 1 : 0;
          if (aG !== bG) return bG - aG;
          const aTx = partyCounts.get(a.party.id) || 0;
          const bTx = partyCounts.get(b.party.id) || 0;
          if (aTx !== bTx) return bTx - aTx;
          const aOp = Math.abs(a.party.openingBalance || 0) > 0 ? 1 : 0;
          const bOp = Math.abs(b.party.openingBalance || 0) > 0 ? 1 : 0;
          if (aOp !== bOp) return bOp - aOp;
          return a.party.name.length - b.party.name.length;
        });

        const primary = sorted[0].party;
        const dups = sorted.slice(1).map(s => s.party);
        const anyGstin = sorted.some(s => s.byGstin);
        const minScore = Math.min(...sorted.slice(1).map(s => s.score));
        const isExact = minScore >= 98;

        const txCounts: Record<string, number> = {};
        sorted.forEach(s => {
          txCounts[s.party.id] = partyCounts.get(s.party.id) || 0;
        });

        partyClusters.push({
          clusterId: `dup_pty_${primary.id}`,
          entityType: 'PARTY',
          matchType: anyGstin ? 'GSTIN_MATCH' : isExact ? 'EXACT_NAME' : 'SIMILAR_NAME',
          confidence: anyGstin ? 100 : minScore,
          reason: anyGstin
            ? `Same 15-digit GSTIN (${primary.gstin}) across ${sorted.length} parties`
            : isExact
            ? `Exact canonical party name match (${dups.map(d => `"${d.name}"`).join(', ')})`
            : `Similar party spelling (${minScore}% match): ${dups.map(d => `"${d.name}"`).join(', ')}`,
          reasonHindi: anyGstin
            ? `एक ही GSTIN (${primary.gstin}) पर ${sorted.length} डुप्लीकेट पार्टी मिलीं`
            : isExact
            ? `समान नाम वाली डुप्लीकेट पार्टी (${dups.map(d => `"${d.name}"`).join(', ')})`
            : `मिलते-जुलते पार्टी नाम (${minScore}% मिलान): ${dups.map(d => `"${d.name}"`).join(', ')}`,
          primaryParty: primary,
          duplicateParties: dups,
          txCounts
        });
      }
    }
  }

  const totalDuplicateRecords =
    accountClusters.reduce((s, c) => s + (c.duplicateAccounts?.length || 0), 0) +
    partyClusters.reduce((s, c) => s + (c.duplicateParties?.length || 0), 0);

  return {
    accountClusters,
    partyClusters,
    totalDuplicateRecords
  };
}

export interface MergeDuplicatesResult {
  updatedData: AppData;
  mergedAccountsCount: number;
  mergedPartiesCount: number;
  relinkedEntriesCount: number;
}

/**
 * Merges duplicate Accounts & Parties cleanly, re-pointing all invoices, purchases, vouchers,
 * debit/credit notes, bank statements, and budgets to the surviving primary master record.
 */
export function mergeDuplicateLedgersAndParties(
  data: AppData,
  selectedClusterIds?: string[],
  balanceStrategy: 'KEEP_PRIMARY_OR_NONZERO' | 'SUM' = 'KEEP_PRIMARY_OR_NONZERO'
): MergeDuplicatesResult {
  const report = findDuplicateLedgersAndParties(data);
  const filterSet = selectedClusterIds && selectedClusterIds.length > 0 ? new Set(selectedClusterIds) : null;

  const targetAccClusters = report.accountClusters.filter(c => !filterSet || filterSet.has(c.clusterId));
  const targetPartyClusters = report.partyClusters.filter(c => !filterSet || filterSet.has(c.clusterId));

  const accRedirect = new Map<string, Account>();
  const removedAccIds = new Set<string>();
  const mergedPrimaryAccUpdates = new Map<string, Account>();

  for (const cluster of targetAccClusters) {
    if (!cluster.primaryAccount || !cluster.duplicateAccounts?.length) continue;
    let primary = { ...cluster.primaryAccount };

    let signedBal = primary.balanceType === 'CR' ? -(primary.openingBalance || 0) : (primary.openingBalance || 0);
    for (const dup of cluster.duplicateAccounts) {
      removedAccIds.add(dup.id);
      if (!primary.accountNumber && dup.accountNumber) {
        primary.accountNumber = dup.accountNumber;
      }
      if (!primary.externalGuid && dup.externalGuid) {
        primary.externalGuid = dup.externalGuid;
      }
      const dupSigned = dup.balanceType === 'CR' ? -(dup.openingBalance || 0) : (dup.openingBalance || 0);
      if (balanceStrategy === 'SUM') {
        signedBal += dupSigned;
      } else if (Math.abs(signedBal) < 0.01 && Math.abs(dupSigned) > 0.01) {
        signedBal = dupSigned;
      }
    }

    primary.openingBalance = Math.round(Math.abs(signedBal) * 100) / 100;
    primary.balanceType = signedBal >= 0 ? 'DR' : 'CR';
    mergedPrimaryAccUpdates.set(primary.id, primary);

    for (const dup of cluster.duplicateAccounts) {
      accRedirect.set(dup.id, primary);
    }
  }

  const partyRedirect = new Map<string, PartyMaster>();
  const removedPartyIds = new Set<string>();
  const mergedPrimaryPartyUpdates = new Map<string, PartyMaster>();

  for (const cluster of targetPartyClusters) {
    if (!cluster.primaryParty || !cluster.duplicateParties?.length) continue;
    let primary = { ...cluster.primaryParty };

    let signedBal = primary.balanceType === 'CR' ? -(primary.openingBalance || 0) : (primary.openingBalance || 0);
    for (const dup of cluster.duplicateParties) {
      removedPartyIds.add(dup.id);
      if (!primary.gstin && dup.gstin) primary.gstin = dup.gstin;
      if (!primary.pan && dup.pan) primary.pan = dup.pan;
      if (!primary.email && dup.email) primary.email = dup.email;
      if (!primary.phone && dup.phone) primary.phone = dup.phone;
      if (!primary.address && dup.address) primary.address = dup.address;
      if (!primary.pincode && dup.pincode) primary.pincode = dup.pincode;
      if (!primary.legalName && dup.legalName) primary.legalName = dup.legalName;
      if (!primary.tradeName && dup.tradeName) primary.tradeName = dup.tradeName;
      if (!primary.externalGuid && dup.externalGuid) primary.externalGuid = dup.externalGuid;
      if (primary.type !== dup.type) primary.type = 'BOTH';

      const dupSigned = dup.balanceType === 'CR' ? -(dup.openingBalance || 0) : (dup.openingBalance || 0);
      if (balanceStrategy === 'SUM') {
        signedBal += dupSigned;
      } else if (Math.abs(signedBal) < 0.01 && Math.abs(dupSigned) > 0.01) {
        signedBal = dupSigned;
      }
    }

    primary.openingBalance = Math.round(Math.abs(signedBal) * 100) / 100;
    primary.balanceType = signedBal >= 0 ? 'DR' : 'CR';
    if ('openingBalanceType' in primary) {
      primary.openingBalanceType = primary.balanceType;
    }
    mergedPrimaryPartyUpdates.set(primary.id, primary);

    for (const dup of cluster.duplicateParties) {
      partyRedirect.set(dup.id, primary);
    }
  }

  let relinkedEntriesCount = 0;

  // Build name fallback map for old vouchers that matched by name or legacy ID
  const dupAccByName = new Map<string, Account>();
  targetAccClusters.forEach(c => {
    const updatedPrimary = c.primaryAccount ? mergedPrimaryAccUpdates.get(c.primaryAccount.id) : undefined;
    if (!updatedPrimary) return;
    c.duplicateAccounts?.forEach(d => {
      dupAccByName.set(d.name.toLowerCase().trim(), updatedPrimary);
    });
  });

  const dupPartyByName = new Map<string, PartyMaster>();
  targetPartyClusters.forEach(c => {
    const updatedPrimary = c.primaryParty ? mergedPrimaryPartyUpdates.get(c.primaryParty.id) : undefined;
    if (!updatedPrimary) return;
    c.duplicateParties?.forEach(d => {
      dupPartyByName.set(d.name.toLowerCase().trim(), updatedPrimary);
    });
  });

  const resolveNewParty = (pId?: string, pName?: string): PartyMaster | undefined => {
    if (pId && partyRedirect.has(pId)) {
      const target = partyRedirect.get(pId)!;
      return mergedPrimaryPartyUpdates.get(target.id) || target;
    }
    if (pName && dupPartyByName.has(pName.toLowerCase().trim())) {
      return dupPartyByName.get(pName.toLowerCase().trim());
    }
    return undefined;
  };

  const resolveNewAccount = (aId?: string, aName?: string): Account | undefined => {
    if (aId && accRedirect.has(aId)) {
      const target = accRedirect.get(aId)!;
      return mergedPrimaryAccUpdates.get(target.id) || target;
    }
    if (aName && dupAccByName.has(aName.toLowerCase().trim())) {
      return dupAccByName.get(aName.toLowerCase().trim());
    }
    return undefined;
  };

  const nextAccounts = (data.accounts || [])
    .filter(a => !removedAccIds.has(a.id))
    .map(a => mergedPrimaryAccUpdates.get(a.id) || a);

  const nextParties = (data.parties || [])
    .filter(p => !removedPartyIds.has(p.id))
    .map(p => mergedPrimaryPartyUpdates.get(p.id) || p);

  const nextVouchers = (data.vouchers || []).map(v => {
    let changed = false;
    let nextBankAccountId = v.bankAccountId;
    const bankTarget = resolveNewAccount(v.bankAccountId);
    if (bankTarget) {
      nextBankAccountId = bankTarget.id;
      changed = true;
    }

    let nextPartyId = v.partyId;
    let nextPartyName = v.partyName;
    const partyTarget = resolveNewParty(v.partyId, v.partyName);
    if (partyTarget) {
      nextPartyId = partyTarget.id;
      nextPartyName = partyTarget.name;
      changed = true;
    }

    const nextEntries = (v.entries || []).map(e => {
      const accTarget = resolveNewAccount(e.accountId, e.accountName);
      if (accTarget) {
        relinkedEntriesCount++;
        changed = true;
        return {
          ...e,
          accountId: accTarget.id,
          accountCode: accTarget.code,
          accountName: accTarget.name
        };
      }
      return e;
    });

    if (!changed) return v;
    return {
      ...v,
      ...(nextBankAccountId ? { bankAccountId: nextBankAccountId } : {}),
      ...(nextPartyId ? { partyId: nextPartyId } : {}),
      ...(nextPartyName ? { partyName: nextPartyName } : {}),
      entries: nextEntries
    };
  });

  const nextInvoices = (data.invoices || []).map(inv => {
    const partyTarget = resolveNewParty(inv.partyId, inv.partyName);
    if (!partyTarget) return inv;
    relinkedEntriesCount++;
    return {
      ...inv,
      partyId: partyTarget.id,
      partyName: partyTarget.name,
      ...(partyTarget.gstin ? { partyGstin: partyTarget.gstin } : {})
    };
  });

  const nextPurchases = (data.purchaseInvoices || []).map(pur => {
    const partyTarget = resolveNewParty(pur.partyId, pur.partyName);
    if (!partyTarget) return pur;
    relinkedEntriesCount++;
    return {
      ...pur,
      partyId: partyTarget.id,
      partyName: partyTarget.name,
      ...(partyTarget.gstin ? { partyGstin: partyTarget.gstin } : {})
    };
  });

  const nextPOs = (data.purchaseOrders || []).map(po => {
    const partyTarget = resolveNewParty(po.partyId, po.partyName);
    if (!partyTarget) return po;
    relinkedEntriesCount++;
    return {
      ...po,
      partyId: partyTarget.id,
      partyName: partyTarget.name,
      ...(partyTarget.gstin ? { partyGstin: partyTarget.gstin } : {})
    };
  });

  const nextNotes = (data.debitCreditNotes || []).map(note => {
    const partyTarget = resolveNewParty(note.partyId, note.partyName);
    if (!partyTarget) return note;
    relinkedEntriesCount++;
    return {
      ...note,
      partyId: partyTarget.id,
      partyName: partyTarget.name,
      ...(partyTarget.gstin ? { partyGstin: partyTarget.gstin } : {})
    };
  });

  const nextStatements = (data.bankStatements || []).map(st => {
    const accTarget = resolveNewAccount(st.allocatedAccountId, st.allocatedAccountName);
    if (!accTarget) return st;
    relinkedEntriesCount++;
    return {
      ...st,
      allocatedAccountId: accTarget.id,
      allocatedAccountName: accTarget.name
    };
  });

  const nextBudgets = (data.budgets || []).map(b => {
    const accTarget = resolveNewAccount(b.accountId, b.accountName);
    if (!accTarget) return b;
    relinkedEntriesCount++;
    return {
      ...b,
      accountId: accTarget.id,
      accountName: accTarget.name
    };
  });

  return {
    updatedData: {
      ...data,
      accounts: nextAccounts,
      parties: nextParties,
      vouchers: nextVouchers,
      invoices: nextInvoices,
      purchaseInvoices: nextPurchases,
      purchaseOrders: nextPOs,
      debitCreditNotes: nextNotes,
      bankStatements: nextStatements,
      budgets: nextBudgets
    },
    mergedAccountsCount: removedAccIds.size,
    mergedPartiesCount: removedPartyIds.size,
    relinkedEntriesCount
  };
}

/**
 * Built-in template ledger IDs seeded by `createDefaultChartOfAccounts()`.
 * Core control accounts (`acc_debtors`, `acc_creditors`, `acc_inventory`) are protected when
 * parties/items exist; unused zero-balance template ledgers can be safely identified & cleaned.
 */
export const DEFAULT_TEMPLATE_LEDGER_IDS = new Set<string>([
  'acc_cash',
  'acc_bank',
  'acc_debtors',
  'acc_inventory',
  'acc_itc_cgst',
  'acc_itc_sgst',
  'acc_itc_igst',
  'acc_security_deposit',
  'acc_advance_staff',
  'acc_prepaid_exp',
  'acc_furniture',
  'acc_computer_it',
  'acc_machinery',
  'acc_vehicle',
  'acc_creditors',
  'acc_gst_cgst',
  'acc_gst_sgst',
  'acc_gst_igst',
  'acc_tds_payable',
  'acc_epf_payable',
  'acc_esi_payable',
  'acc_tds_salary_payable',
  'acc_pt_payable',
  'acc_net_salary_payable',
  'acc_outstanding_exp',
  'acc_advance_cust',
  'acc_unsecured_loan',
  'acc_capital',
  'acc_retained',
  'acc_drawings',
  'acc_sales',
  'acc_services',
  'acc_other_inc',
  'acc_commission_rec',
  'acc_freight_rec',
  'acc_misc_income',
  'acc_cogs',
  'acc_freight_inward',
  'acc_carriage_inward',
  'acc_loading_unloading',
  'acc_packing_material',
  'acc_direct_wages',
  'acc_factory_power',
  'acc_factory_rent',
  'acc_custom_clearing',
  'acc_job_work',
  'acc_machinery_maint',
  'acc_raw_material',
  'acc_transport_inward',
  'acc_salary',
  'acc_salary_basic',
  'acc_hra',
  'acc_conveyance',
  'acc_special_allowance',
  'acc_overtime',
  'acc_staff_welfare',
  'acc_bonus_incentive',
  'acc_rent',
  'acc_electric',
  'acc_bank_chg',
  'acc_software',
  'acc_telephone_net',
  'acc_printing_stationery',
  'acc_postage_courier',
  'acc_office_exp',
  'acc_repairs_maint',
  'acc_housekeeping',
  'acc_travelling_exp',
  'acc_fuel_petrol',
  'acc_vehicle_maint',
  'acc_freight_outward',
  'acc_advertisement',
  'acc_sales_commission',
  'acc_discount_allowed',
  'acc_bad_debts',
  'acc_audit_legal',
  'acc_insurance',
  'acc_interest_paid',
  'acc_depreciation',
  'acc_rates_taxes',
  'acc_late_fee_penalty',
  'acc_donation_charity',
  'acc_round_off',
  'acc_suspense',
]);

const PROTECTED_CORE_CONTROL_IDS = new Set<string>([
  'acc_debtors',
  'acc_creditors',
  'acc_inventory',
]);

export interface EmptySystemLedgerSuggestion {
  account: Account;
  reason: string;
}

export function buildReferencedAccountIdSet(data: AppData): Set<string> {
  const used = new Set<string>();
  const mark = (id?: string) => {
    if (id) used.add(id);
  };
  (data.vouchers || []).forEach(v => {
    mark(v.bankAccountId);
    (v.entries || []).forEach(e => mark(e.accountId));
  });
  (data.invoices || []).forEach(inv => {
    mark(inv.paymentAccountId);
    mark(inv.primaryAccountId);
    (inv.extraLedgerLines || []).forEach(l => mark(l.accountId));
  });
  (data.purchaseInvoices || []).forEach(pur => {
    mark(pur.paymentAccountId);
    mark(pur.primaryAccountId);
    (pur.extraLedgerLines || []).forEach(l => mark(l.accountId));
  });
  (data.debitCreditNotes || []).forEach(n => {
    mark(n.primaryAccountId);
    (n.extraLedgerLines || []).forEach(l => mark(l.accountId));
  });
  (data.bankStatements || []).forEach(b => mark(b.allocatedAccountId));
  (data.budgets || []).forEach(b => mark(b.accountId));
  (data.accounts || []).forEach(a => mark(a.parentGroupId));
  return used;
}

/**
 * Finds built-in default template ledgers that have ₹0.00 opening balance and 0 references
 * anywhere in vouchers, invoices, purchases, bank statements, or budgets.
 */
export function findEmptyDefaultSystemLedgers(
  data: AppData,
  extraProtectedAccountIds?: Set<string>
): EmptySystemLedgerSuggestion[] {
  const accounts = data.accounts || [];
  if (accounts.length === 0) return [];
  const referencedIds = buildReferencedAccountIdSet(data);

  const nonDefaultBankExists = accounts.some(
    a =>
      a.id !== 'acc_bank' &&
      ((a.mainGroup || '').toLowerCase().includes('bank') ||
        (a.subCategory || '').toLowerCase().includes('bank'))
  );
  const nonDefaultCashExists = accounts.some(
    a =>
      a.id !== 'acc_cash' &&
      ((a.mainGroup || '').toLowerCase().includes('cash') ||
        (a.subCategory || '').toLowerCase().includes('cash'))
  );
  const hasImportedOrCustomLedgers = accounts.some(a => !DEFAULT_TEMPLATE_LEDGER_IDS.has(a.id));

  const suggestions: EmptySystemLedgerSuggestion[] = [];
  for (const acc of accounts) {
    if (!DEFAULT_TEMPLATE_LEDGER_IDS.has(acc.id)) continue;
    if (PROTECTED_CORE_CONTROL_IDS.has(acc.id)) continue;
    if (extraProtectedAccountIds?.has(acc.id)) continue;
    if (Math.abs(acc.openingBalance || 0) >= 0.005) continue;
    if (referencedIds.has(acc.id)) continue;

    // Keep default Cash in Hand if no custom/imported Cash ledger exists yet
    if (acc.id === 'acc_cash' && !nonDefaultCashExists) continue;
    // Keep default Bank Account only if user has zero other accounts at all
    if (acc.id === 'acc_bank' && !nonDefaultBankExists && !hasImportedOrCustomLedgers) continue;

    suggestions.push({
      account: acc,
      reason:
        acc.id === 'acc_bank' && nonDefaultBankExists
          ? 'Unused ₹0.00 default bank ledger (company has active bank account)'
          : 'Unused ₹0.00 default template ledger with 0 transactions',
    });
  }
  return suggestions;
}

/**
 * Safely removes only explicitly specified (or verified unused ₹0.00) default system ledgers.
 */
export function pruneEmptySystemLedgers(
  data: AppData,
  accountIds?: string[],
  extraProtectedAccountIds?: Set<string>
): { updatedData: AppData; removedCount: number; removedNames: string[] } {
  const candidates = findEmptyDefaultSystemLedgers(data, extraProtectedAccountIds);
  const candidateMap = new Map(candidates.map(c => [c.account.id, c.account]));
  const targetIds = new Set<string>(
    accountIds && accountIds.length > 0
      ? accountIds.filter(id => candidateMap.has(id))
      : candidates.map(c => c.account.id)
  );
  if (targetIds.size === 0) {
    return { updatedData: data, removedCount: 0, removedNames: [] };
  }
  const removedNames: string[] = [];
  const nextAccounts = (data.accounts || []).filter(acc => {
    if (targetIds.has(acc.id)) {
      removedNames.push(acc.name);
      return false;
    }
    return true;
  });
  return {
    updatedData: {
      ...data,
      accounts: nextAccounts,
    },
    removedCount: removedNames.length,
    removedNames,
  };
}
