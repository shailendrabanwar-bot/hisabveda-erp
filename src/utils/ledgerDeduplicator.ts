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

/**
 * Computes similarity score [0..100] between two names.
 */
export function computeNameSimilarity(nameA: string, nameB: string): number {
  const keyA = canonicalLedgerKey(nameA);
  const keyB = canonicalLedgerKey(nameB);
  if (!keyA || !keyB) return 0;
  if (keyA === keyB) return 100;

  const tokA = canonicalTokens(nameA);
  const tokB = canonicalTokens(nameB);
  if (tokA.length > 0 && tokB.length > 0 && tokA.join('') === tokB.join('')) {
    return 98;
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
interface PreparedNameMeta {
  key: string;
  tokJoined: string;
  sortedTokensKey: string;
  tokensLen: number;
}

function prepareNameMeta(name: string): PreparedNameMeta {
  const key = canonicalLedgerKey(name);
  if (!key) {
    return { key: '', tokJoined: '', sortedTokensKey: '', tokensLen: 0 };
  }
  const tok = canonicalTokens(name);
  const tokJoined = tok.length > 0 ? tok.join('') : '';
  const sortedTokensKey = tok.length >= 2 ? [...tok].sort().join('|') : '';
  return {
    key,
    tokJoined,
    sortedTokensKey,
    tokensLen: tok.length,
  };
}

function computeSimilarityFromMeta(a: PreparedNameMeta, b: PreparedNameMeta): number {
  if (!a.key || !b.key) return 0;
  if (a.key === b.key) return 100;
  if (a.tokJoined && b.tokJoined && a.tokJoined === b.tokJoined) {
    return 98;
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
  key: string,
  trigramMap: Map<string, number[]>,
  outSet: Set<number>,
  minIdx: number,
  visitedFlags: Uint8Array,
  metas: PreparedNameMeta[]
) {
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
      const candLen = metas[j].key.length;
      const mx = keyLen > candLen ? keyLen : candLen;
      if (Math.abs(keyLen - candLen) <= Math.floor(mx * 0.125)) {
        outSet.add(j);
      }
    }
  };

  if (numPos <= probeLimit) {
    for (let p = 0; p < numPos; p++) {
      const bucket = trigramMap.get(key.slice(p, p + 3));
      if (bucket) scanBucket(bucket);
    }
    return;
  }

  // Pick the 3*k + 1 rarest trigram positions without wrapper object allocations
  const buckets: (number[] | undefined)[] = new Array(numPos);
  const lengths = new Int32Array(numPos);
  const order = new Int32Array(numPos);
  for (let p = 0; p < numPos; p++) {
    const bucket = trigramMap.get(key.slice(p, p + 3));
    buckets[p] = bucket;
    lengths[p] = bucket && bucket.length > 1 ? bucket.length : 0;
    order[p] = p;
  }
  // Partial selection sort for top probeLimit smallest buckets
  for (let i = 0; i < probeLimit; i++) {
    let minPos = i;
    let minLen = lengths[order[i]];
    if (minLen > 0) {
      for (let j = i + 1; j < numPos; j++) {
        const curLen = lengths[order[j]];
        if (curLen < minLen) {
          minLen = curLen;
          minPos = j;
          if (minLen === 0) break;
        }
      }
      if (minPos !== i) {
        const tmp = order[i];
        order[i] = order[minPos];
        order[minPos] = tmp;
      }
    }
    const bucket = buckets[order[i]];
    if (bucket && lengths[order[i]] > 0) {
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
  const accByCategory = new Map<string, number[]>();
  for (let i = 0; i < accounts.length; i++) {
    if (!accMetas[i].key) continue;
    addToIndexBucket(accByCategory, accounts[i].category, i);
  }

  accByCategory.forEach(catIndices => {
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
      collectFuzzyTrigramCandidates(baseMeta.key, trigramMap, candSet, i, visitedAccFlags, accMetas);

      if (candSet.size === 0) continue;
      const sortedCands = Array.from(candSet).sort((a, b) => a - b);

      const group: Array<{ idx: number; acc: Account; score: number }> = [{ idx: i, acc: base, score: 100 }];
      for (let c = 0; c < sortedCands.length; c++) {
        const j = sortedCands[c];
        if (visitedAccFlags[j]) continue;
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

    const keyMap = new Map<string, number[]>();
    const tokJoinedMap = new Map<string, number[]>();
    const sortedTokMap = new Map<string, number[]>();
    const gstinMap = new Map<string, number[]>();
    const trigramMap = new Map<string, number[]>();

    for (let i = 0; i < parties.length; i++) {
      const m = partyMetas[i];
      if (m.key) {
        addToIndexBucket(keyMap, m.key, i);
        if (m.tokJoined) addToIndexBucket(tokJoinedMap, m.tokJoined, i);
        if (m.tokensLen >= 2 && m.sortedTokensKey) addToIndexBucket(sortedTokMap, m.sortedTokensKey, i);
        if (m.key.length >= 7) {
          const seenGrams = new Set<string>();
          for (let p = 0; p <= m.key.length - 3; p++) {
            const gram = m.key.slice(p, p + 3);
            if (!seenGrams.has(gram)) {
              seenGrams.add(gram);
              addToIndexBucket(trigramMap, gram, i);
            }
          }
        }
      }
      if (partyGstins[i].length === 15) {
        addToIndexBucket(gstinMap, partyGstins[i], i);
      }
    }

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
      if (baseMeta.key) {
        const kb = keyMap.get(baseMeta.key);
        if (kb) for (const j of kb) if (j > i && !visitedPartyFlags[j]) candSet.add(j);
        if (baseMeta.tokJoined) {
          const tb = tokJoinedMap.get(baseMeta.tokJoined);
          if (tb) for (const j of tb) if (j > i && !visitedPartyFlags[j]) candSet.add(j);
        }
        if (baseMeta.tokensLen >= 2 && baseMeta.sortedTokensKey) {
          const sb = sortedTokMap.get(baseMeta.sortedTokensKey);
          if (sb) for (const j of sb) if (j > i && !visitedPartyFlags[j]) candSet.add(j);
        }
        collectFuzzyTrigramCandidates(baseMeta.key, trigramMap, candSet, i, visitedPartyFlags, partyMetas);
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
