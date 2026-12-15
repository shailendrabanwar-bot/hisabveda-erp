import test from 'node:test';
import assert from 'node:assert/strict';
import { AppData, ItemMaster, PartyMaster } from '../types';
import { initialSampleData } from '../data/sampleData';
import {
  normalizeStockItemName,
  findStockSmartMergeClusters,
  executeStockSmartMerge,
} from './stockDeduplicator';
import {
  computeNameSimilarity,
  findDuplicateLedgersAndParties,
} from './ledgerDeduplicator';
import {
  filterTallyPayloadByCutoffDate,
  resolveTallyImportCutoffDate,
  TallyImportCommitPayload,
} from './tallyXmlImporter';
import { syncPartyDetailsAcrossAppData } from './partySync';

function makeBaseData(overrides?: Partial<AppData>): AppData {
  return {
    ...initialSampleData,
    company: {
      ...initialSampleData.company,
      name: 'Apex Engineering Pvt Ltd',
      gstin: '23AABCA1234E1Z5',
      financialYearStart: '2026-04-01',
      booksBeginningFrom: '2026-04-01',
      isConfigured: true,
    },
    parties: [],
    items: [],
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
    ...overrides,
  };
}

function makeItem(overrides: Partial<ItemMaster>): ItemMaster {
  return {
    id: overrides.id || 'item_1',
    name: overrides.name || 'Test Item',
    code: overrides.code || '',
    description: overrides.description || '',
    hsnSacCode: overrides.hsnSacCode ?? '7306',
    unit: overrides.unit || 'NOS',
    purchasePrice: overrides.purchasePrice ?? 100,
    salesPrice: overrides.salesPrice ?? 150,
    taxRate: overrides.taxRate ?? 18,
    openingStock: overrides.openingStock ?? 0,
    currentStock: overrides.currentStock ?? 0,
    minStockLevel: overrides.minStockLevel ?? 0,
    category: overrides.category || 'General',
    ...overrides,
  };
}

function makeParty(overrides: Partial<PartyMaster>): PartyMaster {
  return {
    id: overrides.id || 'pty_1',
    code: overrides.code || 'PTY001',
    name: overrides.name || 'Test Party',
    type: overrides.type || 'CUSTOMER',
    gstin: overrides.gstin || '',
    pan: overrides.pan || '',
    email: overrides.email || '',
    phone: overrides.phone || '',
    address: overrides.address || '',
    state: overrides.state || 'Madhya Pradesh',
    stateCode: overrides.stateCode || '23',
    creditLimit: overrides.creditLimit ?? 0,
    openingBalance: overrides.openingBalance ?? 0,
    balanceType: overrides.balanceType || 'DR',
    ...overrides,
  };
}

test('Tally Cut-Off Date: resolves company.booksBeginningFrom & filters prior-year transactions cleanly', () => {
  const base = makeBaseData();

  // Configured company (booksBeginningFrom: 2026-04-01) must protect against older <BOOKSFROM> in XML
  const resolvedCutoff = resolveTallyImportCutoffDate(base.company, {
    companyInfo: { name: 'Apex Engineering Pvt Ltd', booksBeginningFrom: '2024-04-01' },
  });
  assert.equal(resolvedCutoff, '2026-04-01');

  // Unconfigured company accepts XML booksBeginningFrom (e.g. 2025-04-01)
  const unconfiguredCutoff = resolveTallyImportCutoffDate(
    { ...base.company, name: 'My Business', gstin: '', isConfigured: false, booksBeginningFrom: '2026-04-01' },
    { companyInfo: { name: 'Sunrise Traders', booksBeginningFrom: '2025-04-01' } }
  );
  assert.equal(unconfiguredCutoff, '2025-04-01');

  const payload: TallyImportCommitPayload = {
    accounts: [],
    parties: [],
    items: [],
    invoices: [
      { id: 'inv_old', date: '2026-03-31', invoiceNumber: 'INV/OLD', partyId: 'p1', partyName: 'P1', items: [], totalTaxable: 1000, totalGst: 180, grandTotal: 1180 } as any,
      { id: 'inv_on', date: '2026-04-01', invoiceNumber: 'INV/001', partyId: 'p1', partyName: 'P1', items: [], totalTaxable: 2000, totalGst: 360, grandTotal: 2360 } as any,
    ],
    purchaseInvoices: [
      { id: 'pur_old', date: '2025-12-15', billNumber: 'PUR/OLD', partyId: 'p2', partyName: 'P2', items: [], totalTaxable: 500, totalGst: 90, grandTotal: 590 } as any,
      { id: 'pur_new', date: '2026-05-10', billNumber: 'PUR/001', partyId: 'p2', partyName: 'P2', items: [], totalTaxable: 800, totalGst: 144, grandTotal: 944 } as any,
    ],
    vouchers: [
      { id: 'vch_old', date: '2025-08-01', voucherNumber: 'PMT/OLD', type: 'PAYMENT', narration: '', totalAmount: 100, entries: [] },
      { id: 'vch_new', date: '2026-04-05', voucherNumber: 'PMT/001', type: 'PAYMENT', narration: '', totalAmount: 200, entries: [] },
    ],
    debitCreditNotes: [
      { id: 'dn_old', date: '2026-01-20', noteNumber: 'CN/OLD', noteType: 'CREDIT_NOTE', partyId: 'p1', partyName: 'P1', items: [], totalTaxable: 100, totalGst: 18, grandTotal: 118 } as any,
      { id: 'dn_new', date: '2026-06-01', noteNumber: 'CN/001', noteType: 'CREDIT_NOTE', partyId: 'p1', partyName: 'P1', items: [], totalTaxable: 150, totalGst: 27, grandTotal: 177 } as any,
    ],
    minDate: '2025-08-01',
    maxDate: '2026-06-01',
  };

  const { filteredPayload, skippedPriorCount, cutoffDateIso } = filterTallyPayloadByCutoffDate(payload, resolvedCutoff);
  assert.equal(cutoffDateIso, '2026-04-01');
  assert.equal(skippedPriorCount, 4);
  assert.deepEqual(filteredPayload.invoices.map(i => i.id), ['inv_on']);
  assert.deepEqual(filteredPayload.purchaseInvoices.map(p => p.id), ['pur_new']);
  assert.deepEqual(filteredPayload.vouchers.map(v => v.id), ['vch_new']);
  assert.deepEqual(filteredPayload.debitCreditNotes.map(n => n.id), ['dn_new']);
  assert.equal(filteredPayload.minDate, '2026-04-01');
  assert.equal(filteredPayload.maxDate, '2026-06-01');
});

test('Stock Smart Merge: preserves material prefixes (MS/SS/GI/DI/CPVC/UPVC/PVC) and excludes service items', () => {
  assert.notEqual(normalizeStockItemName('MS Pipe 50mm'), normalizeStockItemName('GI Pipe 50mm'));
  assert.notEqual(normalizeStockItemName('CPVC Elbow 25mm'), normalizeStockItemName('UPVC Elbow 25mm'));
  assert.notEqual(normalizeStockItemName('SS Valve 2 inch'), normalizeStockItemName('PVC Valve 2 inch'));
  assert.equal(normalizeStockItemName('MS Pipe 2 inch'), normalizeStockItemName('MS Pipe 50mm'));

  const data = makeBaseData({
    items: [
      makeItem({ id: 'it_ms', name: 'MS Pipe 50mm', currentStock: 20 }),
      makeItem({ id: 'it_gi', name: 'GI Pipe 50mm', currentStock: 15 }),
      makeItem({ id: 'it_cpvc', name: 'CPVC Pipe 25mm', currentStock: 10 }),
      makeItem({ id: 'it_upvc', name: 'UPVC Pipe 25mm', currentStock: 10 }),
      makeItem({ id: 'srv_1', name: 'Fire Extinguisher Refilling', hsnSacCode: '998719', currentStock: -5 }),
      makeItem({ id: 'srv_2', name: 'Fire Extinguisher Refill', hsnSacCode: '998719', currentStock: 0 }),
      makeItem({ id: 'srv_3', name: 'AC Installation Service', itemType: 'SERVICE', hsnSacCode: '9987', currentStock: 0 }),
      makeItem({ id: 'srv_4', name: 'AC Installation & Repair', itemType: 'SERVICE', hsnSacCode: '9987', currentStock: 0 }),
    ],
  });

  const clusters = findStockSmartMergeClusters(data);
  assert.equal(clusters.length, 0);
});

test('Stock Smart Merge: picks positive currentStock > 0 as primaryItem and clears imported closing valuation fields', () => {
  const data = makeBaseData({
    items: [
      makeItem({
        id: 'it_neg',
        name: 'MS Pipe 2 inch',
        currentStock: -12,
        openingStock: 0,
        purchasePrice: 400,
        closingStockValue: -4800,
        importedClosingQty: -12,
        importedPurchasePrice: 400,
      }),
      makeItem({
        id: 'it_pos',
        name: 'MS Pipe 50mm',
        currentStock: 30,
        openingStock: 10,
        openingStockValue: 5000,
        purchasePrice: 500,
        closingStockValue: 15000,
        importedClosingQty: 30,
        importedPurchasePrice: 500,
      }),
    ],
  });

  const clusters = findStockSmartMergeClusters(data);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].primaryItem.id, 'it_pos');
  assert.deepEqual(clusters[0].duplicateItems.map(d => d.id), ['it_neg']);

  const merged = executeStockSmartMerge(data, {
    primaryItemId: clusters[0].primaryItem.id,
    duplicateItemIds: clusters[0].duplicateItems.map(d => d.id),
  });

  assert.equal(merged.items.length, 1);
  const surviving = merged.items[0];
  assert.equal(surviving.id, 'it_pos');
  assert.equal(surviving.currentStock, 18);
  assert.equal(surviving.closingStockValue, undefined);
  assert.equal(surviving.importedClosingQty, undefined);
  assert.equal(surviving.importedPurchasePrice, undefined);
});

test('Party & Ledger Smart Merge: prevents false merges on distinct leading acronyms or first words', () => {
  // Distinct short acronyms
  assert.equal(computeNameSimilarity('LNCT College Bhopal', 'JNCT College Bhopal'), 0);
  assert.equal(computeNameSimilarity('SBI Main Branch', 'CBI Main Branch'), 0);

  // Distinct first words (edit distance > 1)
  assert.equal(computeNameSimilarity('Narendra Kumar Enterprises', 'Dharmendra Kumar Enterprises'), 0);
  assert.equal(computeNameSimilarity('Mahendra Steel Traders', 'Rajendra Steel Traders'), 0);

  // Valid duplicates still merge
  assert.ok(computeNameSimilarity('M/s Sharma Traders A/c', 'Sharma Traders') >= 95);
  assert.ok(computeNameSimilarity('Suresh Kumar Traders', 'Sureshh Kumar Traders') >= 88);

  const data = makeBaseData({
    parties: [
      makeParty({ id: 'p_lnct', name: 'LNCT College Bhopal' }),
      makeParty({ id: 'p_jnct', name: 'JNCT College Bhopal' }),
      makeParty({ id: 'p_narendra', name: 'Narendra Kumar Enterprises' }),
      makeParty({ id: 'p_dharmendra', name: 'Dharmendra Kumar Enterprises' }),
      makeParty({ id: 'p_sharma_1', name: 'M/s Sharma Traders A/c' }),
      makeParty({ id: 'p_sharma_2', name: 'Sharma Traders' }),
    ],
  });

  const audit = findDuplicateLedgersAndParties(data);
  assert.equal(audit.partyClusters.length, 1);
  const clusteredIds = new Set([
    audit.partyClusters[0].primaryParty?.id,
    ...(audit.partyClusters[0].duplicateParties || []).map(p => p.id),
  ]);
  assert.equal(clusteredIds.has('p_lnct'), false);
  assert.equal(clusteredIds.has('p_jnct'), false);
  assert.equal(clusteredIds.has('p_narendra'), false);
  assert.equal(clusteredIds.has('p_dharmendra'), false);
  assert.equal(clusteredIds.has('p_sharma_1') && clusteredIds.has('p_sharma_2'), true);
});

test('External Import GSTIN Sync: syncPartyDetailsAcrossAppData updates matching invoices/purchases', () => {
  const data = makeBaseData({
    parties: [
      makeParty({ id: 'ext_p1', name: 'Global Tech India', gstin: '27AABCG9999K1Z1', state: 'Maharashtra', stateCode: '27' }),
    ],
    invoices: [
      { id: 'inv_1', date: '2026-04-10', invoiceNumber: 'INV/1', partyId: 'ext_p1', partyName: 'Global Tech India', partyGstin: '', items: [], totalTaxable: 1000, totalGst: 180, grandTotal: 1180 } as any,
    ],
  });
  const synced = syncPartyDetailsAcrossAppData(data, data.parties[0]);
  assert.equal(synced.invoices[0].partyGstin, '27AABCG9999K1Z1');
});
