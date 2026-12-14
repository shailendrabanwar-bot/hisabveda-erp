import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditBooksZeroDifference,
  buildAccountOrPartyLedgerStatement,
  calculateAccountBalances,
  calculateAllPartyOutstandings,
  calculatePartyOutstanding,
  getFinancialSummary,
  isNonAccountingInvoice,
} from './accounting';
import { applySalesInvoiceStockAndBatchChanges } from './inventoryBatches';
import { applySalesInvoiceSerialChanges } from './serialImei';
import { filterAppDataByDateRange } from './fiscalYear';
import { buildGSTR1PortalJsonPayload } from './exportHelpers';
import { computeGstAuditReport } from './gstAuditEngine';
import { buildPeriodicFinancialBreakdown } from './periodicReports';
import { computePartyTreeSummaries } from './statementTree';
import { buildTallyXmlExport } from './caAuditExport';
import { createDefaultChartOfAccounts } from './storage';
import { initialSampleData } from '../data/sampleData';
import { AppData, ItemMaster, PartyMaster, SalesInvoice } from '../types';

function makeErpFixture(): { data: AppData; party: PartyMaster; item: ItemMaster } {
  const party: PartyMaster = {
    id: 'pty_dc_1',
    code: 'CUS-DC1',
    name: 'Shakti Traders',
    type: 'CUSTOMER',
    gstin: '23BBBBB1111B1Z5',
    pan: 'BBBBB1111B',
    email: '',
    phone: '9876543210',
    address: 'Indore',
    state: 'Madhya Pradesh',
    stateCode: '23',
    creditLimit: 0,
    openingBalance: 0,
    balanceType: 'DR',
  };

  const item: ItemMaster = {
    id: 'itm_dc_1',
    code: 'ITM-DC1',
    name: 'Industrial Valve',
    description: 'Valve',
    hsnSacCode: '8481',
    unit: 'PCS',
    purchasePrice: 500,
    salesPrice: 635.59,
    sellingPrice: 635.59,
    taxRate: 18,
    gstRate: 18,
    openingStock: 20,
    currentStock: 20,
    minStockLevel: 5,
    category: 'Machinery',
    godownStocks: { gdw_main: 20 },
  };

  const data: AppData = {
    ...initialSampleData,
    company: {
      ...initialSampleData.company,
      gstin: '23AOZPD9829B1ZP',
      state: 'Madhya Pradesh',
      stateCode: '23',
      financialYearStart: '2026-04-01',
      booksBeginningFrom: '2026-04-01',
    },
    accounts: createDefaultChartOfAccounts().map((a) => ({ ...a, openingBalance: 0 })),
    parties: [party],
    items: [item],
    itemBatches: [],
    serialNumbers: [],
    godowns: [{ id: 'gdw_main', name: 'Main Godown', code: 'MAIN', godownType: 'MAIN_WAREHOUSE', isDefault: true, isActive: true }],
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
    bankStatements: [],
  };

  return { data, party, item };
}

function makeChallan(party: PartyMaster, item: ItemMaster): SalesInvoice {
  // Subtotal 6355.93 + 18% GST (1144.07) = 7500.00
  return {
    id: 'dc_1',
    invoiceNumber: 'DC/2026/001',
    date: '2026-05-10',
    dueDate: '2026-05-10',
    invoiceType: 'DELIVERY_CHALLAN',
    godownId: 'gdw_main',
    godownName: 'Main Godown',
    partyId: party.id,
    partyName: party.name,
    partyGstin: party.gstin,
    partyAddress: party.address,
    partyState: party.state,
    placeOfSupply: party.state,
    isInterState: false,
    items: [
      {
        id: 'line_1',
        itemId: item.id,
        itemName: item.name,
        hsnSacCode: item.hsnSacCode,
        unit: item.unit,
        quantity: 10,
        rate: 635.593,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 1144.07,
        totalAmount: 7500,
      },
    ],
    subtotal: 6355.93,
    totalDiscount: 0,
    cgstAmount: 572.03,
    sgstAmount: 572.04,
    igstAmount: 0,
    totalTax: 1144.07,
    roundOff: 0,
    grandTotal: 7500,
    amountPaid: 0,
    paymentMode: 'CREDIT',
    status: 'UNPAID',
    notes: 'Supply on Approval',
    isRecurring: false,
    frequency: 'NONE',
    deliveryStatus: 'Pending Dispatch',
  };
}

test('Delivery Challan deducts stock ONLY with zero financial or GST impact', () => {
  const { data, party, item } = makeErpFixture();
  const challan = makeChallan(party, item);

  assert.equal(isNonAccountingInvoice(challan), true);

  // Stock deducted from 20 -> 10 on Delivery Challan creation
  const stockRes = applySalesInvoiceStockAndBatchChanges({
    items: data.items,
    batches: data.itemBatches || [],
    godowns: data.godowns,
    previousInvoice: null,
    nextInvoice: challan,
  });
  data.items = stockRes.items;
  data.invoices = [challan];

  assert.equal(data.items[0].currentStock, 10);

  // Financial engine must have ₹0 sales, ₹0 debtors, ₹0 GST
  const balances = calculateAccountBalances(data);
  assert.equal(balances.get('acc_sales')?.netBalance ?? 0, 0);
  assert.equal(balances.get('acc_debtors')?.netBalance ?? 0, 0);
  assert.equal(balances.get('acc_gst_cgst')?.netBalance ?? 0, 0);
  assert.equal(balances.get('acc_gst_sgst')?.netBalance ?? 0, 0);

  const summary = getFinancialSummary(data, { balancesMap: balances });
  assert.equal(summary.totalSales, 0);
  assert.equal(summary.totalReceivables, 0);
  assert.equal(summary.totalTaxPayable, 0);

  const partyOut = calculatePartyOutstanding(party, data);
  assert.equal(partyOut.netBalance, 0);
  assert.equal(partyOut.totalInvoiced, 0);

  const allOut = calculateAllPartyOutstandings(data);
  assert.equal(allOut.get(party.id)?.netBalance ?? 0, 0);

  // Party & Account Ledger statements must show zero vouchers from DC
  const partyLedger = buildAccountOrPartyLedgerStatement(data, { partyOrAccountId: party.id, preferredKind: 'PARTY' });
  assert.equal(partyLedger.rows.length, 0);
  const salesLedger = buildAccountOrPartyLedgerStatement(data, { partyOrAccountId: 'acc_sales', preferredKind: 'ACCOUNT' });
  assert.equal(salesLedger.rows.length, 0);
  const debtorsLedger = buildAccountOrPartyLedgerStatement(data, { partyOrAccountId: 'acc_debtors', preferredKind: 'ACCOUNT' });
  assert.equal(debtorsLedger.rows.length, 0);

  // GST, Periodic P&L, Receivables Tree, and Tally XML must exclude DC
  const gstr1 = buildGSTR1PortalJsonPayload(data.invoices, data.company, data.parties);
  assert.equal(gstr1.b2b.length, 0);
  assert.equal(gstr1.doc_issue.doc_det[0].docs[0].net_issue, 0);

  const gstAudit = computeGstAuditReport(data, 'FY 2026-27');
  assert.equal(gstAudit.totals.booksOutwardTaxable, 0);

  const periodicRows = buildPeriodicFinancialBreakdown(data, 'MONTHLY');
  assert.equal(periodicRows.reduce((s, r) => s + r.salesRevenue, 0), 0);
  assert.equal(periodicRows.reduce((s, r) => s + r.outputGst, 0), 0);

  const treeMap = computePartyTreeSummaries(data);
  assert.equal(treeMap.get(party.id)?.signedAmount ?? 0, 0);

  const tally = buildTallyXmlExport(data, { fyLabel: '2026-27' });
  assert.equal(tally.stats.salesCount, 0);

  const integrity = auditBooksZeroDifference(data);
  assert.equal(integrity.isZeroDifference, true);
  assert.equal(integrity.trialBalanceDiff, 0);
  assert.equal(integrity.balanceSheetDiff, 0);
});

test('Converting Delivery Challan to Sales Invoice posts ₹7,500 ONCE and never double-deducts stock', () => {
  const { data, party, item } = makeErpFixture();
  const challan = makeChallan(party, item);

  // Step 1: Create Challan -> Stock goes 20 -> 10
  data.items = applySalesInvoiceStockAndBatchChanges({
    items: data.items,
    batches: [],
    godowns: data.godowns,
    previousInvoice: null,
    nextInvoice: challan,
  }).items;

  // Step 2: Convert Challan -> Sales Invoice (skipStockDeduction: true, stockDeductionQty: 0)
  const convertedInvoice: SalesInvoice = {
    ...challan,
    id: 'inv_converted_1',
    invoiceNumber: 'INV/2026/001',
    invoiceType: 'TAX_INVOICE',
    date: '2026-05-12',
    deliveryStatus: undefined,
    sourceChallanId: challan.id,
    sourceChallanNumber: challan.invoiceNumber,
    skipStockDeduction: true,
    items: challan.items.map((line) => ({ ...line, stockDeductionQty: 0 })),
  };
  const markedChallan: SalesInvoice = {
    ...challan,
    deliveryStatus: 'Converted to Invoice',
    convertedToInvoiceId: convertedInvoice.id,
    convertedToInvoiceNumber: convertedInvoice.invoiceNumber,
  };

  // Even if stock/serial/FY delta helpers are invoked on convertedInvoice, stock stays 10
  data.items = applySalesInvoiceStockAndBatchChanges({
    items: data.items,
    batches: [],
    godowns: data.godowns,
    previousInvoice: null,
    nextInvoice: convertedInvoice,
  }).items;
  assert.equal(data.items[0].currentStock, 10);

  data.invoices = [convertedInvoice, markedChallan];

  // FY carry-forward filter must deduct only -10 (from challan), NOT -20, leaving openingStock 10
  const nextFyData = filterAppDataByDateRange(data, '2027-04-01', '2028-03-31');
  assert.equal(nextFyData.items[0].currentStock, 10);

  // Financial accounting must reflect ₹7,500 ONCE (6355.93 Sales + 1144.07 GST = 7500 Debtors)
  const balances = calculateAccountBalances(data);
  assert.equal(balances.get('acc_debtors')?.netBalance, 7500);
  assert.equal(balances.get('acc_sales')?.netBalance, 6355.93);
  assert.equal(balances.get('acc_gst_cgst')?.netBalance, 572.03);
  assert.equal(balances.get('acc_gst_sgst')?.netBalance, 572.04);

  const summary = getFinancialSummary(data, { balancesMap: balances });
  assert.equal(summary.totalSales, 6355.93);
  assert.equal(summary.totalReceivables, 7500);

  const partyOut = calculatePartyOutstanding(party, data);
  assert.equal(partyOut.netBalance, 7500);
  assert.equal(partyOut.totalInvoiced, 7500);

  const partyLedger = buildAccountOrPartyLedgerStatement(data, { partyOrAccountId: party.id, preferredKind: 'PARTY' });
  assert.equal(partyLedger.rows.length, 1);
  assert.equal(partyLedger.rows[0].voucherNo, 'INV/2026/001');
  assert.equal(partyLedger.closingBalance, 7500);

  const salesLedger = buildAccountOrPartyLedgerStatement(data, { partyOrAccountId: 'acc_sales', preferredKind: 'ACCOUNT' });
  assert.equal(salesLedger.rows.length, 1);
  assert.equal(salesLedger.rows[0].voucherNo, 'INV/2026/001');

  const gstr1 = buildGSTR1PortalJsonPayload(data.invoices, data.company, data.parties);
  assert.equal(gstr1.b2b.length, 1);
  assert.equal(gstr1.b2b[0].inv.length, 1);
  assert.equal(gstr1.b2b[0].inv[0].val, 7500);
  assert.equal(gstr1.doc_issue.doc_det[0].docs[0].net_issue, 1);

  const integrity = auditBooksZeroDifference(data);
  assert.equal(integrity.isZeroDifference, true);
  assert.equal(integrity.trialBalanceDiff, 0);
  assert.equal(integrity.balanceSheetDiff, 0);

  // Step 3: Deleting converted Tax Invoice must leave stock at 10 and revert accounting to ₹0
  data.items = applySalesInvoiceStockAndBatchChanges({
    items: data.items,
    batches: [],
    godowns: data.godowns,
    previousInvoice: convertedInvoice,
    nextInvoice: null,
  }).items;
  assert.equal(data.items[0].currentStock, 10);

  data.invoices = [{ ...challan, deliveryStatus: 'Delivered' }];
  const afterDeleteBalances = calculateAccountBalances(data);
  assert.equal(afterDeleteBalances.get('acc_debtors')?.netBalance ?? 0, 0);
  assert.equal(afterDeleteBalances.get('acc_sales')?.netBalance ?? 0, 0);
});

test('Serial/IMEI helper skips reverted/sold updates on skipStockDeduction invoices', () => {
  const { data, party, item } = makeErpFixture();
  const serialId = 'ser_1';
  data.serialNumbers = [
    {
      id: serialId,
      itemId: item.id,
      itemName: item.name,
      imei1: 'SN-1001',
      serialNumber: 'SN-1001',
      godownId: 'gdw_main',
      godownName: 'Main Godown',
      status: 'IN_STOCK',
      sourceType: 'MANUAL',
    },
  ];
  const challan: SalesInvoice = {
    ...makeChallan(party, item),
    items: [
      {
        ...makeChallan(party, item).items[0],
        quantity: 1,
        serialEntries: [{ id: serialId, imei1: 'SN-1001', serialNumber: 'SN-1001' }],
      },
    ],
  };

  // Marked SOLD on Challan creation
  let serials = applySalesInvoiceSerialChanges({
    serialNumbers: data.serialNumbers,
    items: data.items,
    previousInvoice: null,
    nextInvoice: challan,
  });
  assert.equal(serials[0].status, 'SOLD');
  assert.equal(serials[0].saleInvoiceId, challan.id);

  // Deleting converted Tax Invoice (skipStockDeduction: true) must NOT revert serial back to IN_STOCK
  const convertedInvoice: SalesInvoice = {
    ...challan,
    id: 'inv_converted_ser',
    invoiceNumber: 'INV/2026/002',
    invoiceType: 'TAX_INVOICE',
    sourceChallanId: challan.id,
    skipStockDeduction: true,
  };
  serials = applySalesInvoiceSerialChanges({
    serialNumbers: serials,
    items: data.items,
    previousInvoice: convertedInvoice,
    nextInvoice: null,
  });
  assert.equal(serials[0].status, 'SOLD');
  assert.equal(serials[0].saleInvoiceId, challan.id);
});
