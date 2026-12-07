import test from 'node:test';
import assert from 'node:assert/strict';
import { formatGstUqcCode, normalizeUqc } from './ewayBill';
import {
  computeGstr9Summary,
  reconcileGstr2Entries,
  resolveTransactionGstDetails,
  syncPartyDetailsAcrossAppData,
} from './gstAuditEngine';
import { calculateInventoryValuationReport } from './inventoryValuation';
import {
  auditBooksZeroDifference,
  buildAccountOrPartyLedgerStatement,
  buildMonthlyLedgerSummary,
  buildStockMovementSummaryMap,
  calculateAccountBalances,
  calculateAllPartyOutstandings,
  calculateClosingStock,
  calculatePartyOutstanding,
  getEffectiveAccountCategory,
  getFinancialSummary,
  getItemClosingStockValue,
  getSignedLedgerAmount,
  isBankLedger,
  isDirectExpenseLedger,
  isDirectRevenueLedger,
  normalizeVoucherWithRoundOff,
  resolveBalanceSheetSide,
} from './accounting';
import { buildPeriodicFinancialBreakdown } from './periodicReports';
import { filterAppDataByDateRange, filterAppDataByFinancialYear, isStrictBankLedger } from './fiscalYear';
import { buildBankVoucherIndex, selectPreferredBankAccount } from './bankPeriod';
import {
  findDuplicateLedgersAndParties,
  findEmptyDefaultSystemLedgers,
  hasStatutoryOrNumericConflict,
  pruneEmptySystemLedgers,
} from './ledgerDeduplicator';
import { createDefaultChartOfAccounts } from './storage';
import { initialSampleData } from '../data/sampleData';
import { AppData } from '../types';

function makeCleanErpData(): AppData {
  return {
    ...initialSampleData,
    company: {
      ...initialSampleData.company,
      financialYearStart: '2025-04-01',
      booksBeginningFrom: '2025-04-01',
    },
    accounts: createDefaultChartOfAccounts().map((a) => ({ ...a, openingBalance: 0 })),
    parties: [],
    items: [],
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
    bankStatements: [],
  };
}

test('formatGstUqcCode maps units into full GST portal UQC descriptors', () => {
  assert.equal(normalizeUqc('Meters'), 'MTR');
  assert.equal(formatGstUqcCode('Mtr'), 'MTR-METERS');
  assert.equal(formatGstUqcCode('Nos'), 'NOS-NUMBERS');
  assert.equal(formatGstUqcCode('Pack'), 'PAC-PACKS');
  assert.equal(formatGstUqcCode('kg'), 'KGS-KILOGRAMS');
});

test('reconcileGstr2Entries applies INR 2.00 tolerance before flagging mismatch', () => {
  const purchase = {
    id: 'pur_1',
    billNumber: 'PB-1',
    supplierInvoiceNo: 'SUP/25/101',
    date: '2025-08-12',
    dueDate: '2025-09-11',
    partyId: 'p1',
    partyName: 'Alpha Traders',
    partyGstin: '27AAAAA0000A1Z5',
    partyState: 'Maharashtra',
    isInterState: false,
    items: [],
    subtotal: 10000,
    totalDiscount: 0,
    cgstAmount: 900,
    sgstAmount: 900,
    igstAmount: 0,
    totalTax: 1800,
    grandTotal: 11800,
    amountPaid: 0,
    status: 'UNPAID' as const,
  };

  const withinTolerance = reconcileGstr2Entries(
    [purchase],
    [],
    [
      {
        id: '2b_1',
        source: 'GSTR2B',
        returnPeriod: '082025',
        vendorName: 'Alpha Traders',
        vendorGstin: '27AAAAA0000A1Z5',
        invoiceNumber: 'SUP/25/101',
        invoiceDate: '2025-08-12',
        invoiceType: 'Regular',
        taxableValue: 10001.5,
        cgst: 900.9,
        sgst: 900.9,
        igst: 0,
        cess: 0,
        totalTax: 1801.8,
        itcEligibility: 'ELIGIBLE',
      },
    ],
    '2B_VS_BOOKS'
  );
  assert.equal(withinTolerance.rows[0].status, 'EXACT_MATCH');

  const outsideTolerance = reconcileGstr2Entries(
    [purchase],
    [],
    [
      {
        id: '2b_2',
        source: 'GSTR2B',
        returnPeriod: '082025',
        vendorName: 'Alpha Traders',
        vendorGstin: '27AAAAA0000A1Z5',
        invoiceNumber: 'SUP/25/101',
        invoiceDate: '2025-08-12',
        invoiceType: 'Regular',
        taxableValue: 10000,
        cgst: 901.5,
        sgst: 901.5,
        igst: 0,
        cess: 0,
        totalTax: 1803,
        itcEligibility: 'ELIGIBLE',
      },
    ],
    '2B_VS_BOOKS'
  );
  assert.equal(outsideTolerance.rows[0].status, 'AMOUNT_TAX_DIFF');
});

test('calculateInventoryValuationReport supports WAC total valuation and 3-decimal quantities', () => {
  const data = makeCleanErpData();
  data.items = [
    {
      id: 'itm_wac',
      code: 'CBL-01',
      name: 'Copper Cable',
      description: '',
      hsnSacCode: '8544',
      unit: 'MTR',
      purchasePrice: 100,
      salesPrice: 150,
      taxRate: 18,
      openingStock: 10,
      openingStockValue: 1000,
      currentStock: 15.125,
      minStockLevel: 2,
      category: 'Cables',
    },
  ];
  data.purchaseInvoices = [
    {
      id: 'pb_wac',
      billNumber: 'PB-10',
      supplierInvoiceNo: 'S-10',
      date: '2025-05-01',
      dueDate: '2025-05-31',
      partyId: 'v1',
      partyName: 'Wire Mill',
      partyState: 'Delhi',
      isInterState: false,
      items: [
        {
          id: 'li_1',
          itemId: 'itm_wac',
          itemName: 'Copper Cable',
          hsnSacCode: '8544',
          quantity: 10,
          unit: 'MTR',
          rate: 120,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 216,
          totalAmount: 1416,
        },
      ],
      subtotal: 1200,
      totalDiscount: 0,
      cgstAmount: 108,
      sgstAmount: 108,
      igstAmount: 0,
      totalTax: 216,
      grandTotal: 1416,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];

  const report = calculateInventoryValuationReport(data, 'WAC');
  assert.equal(report.totalStockUnits, 15.125);
  assert.equal(report.items[0].effectiveRate, 110);
  assert.equal(Math.round(report.items[0].valuationAmount * 100) / 100, 1663.75);
  assert.equal(Math.round(report.totalCostValuation * 100) / 100, 1663.75);
});

test('buildMonthlyLedgerSummary reconciles Apr-Mar monthly closing with statement & auditBooksZeroDifference reports clean books', () => {
  const data = makeCleanErpData();
  const cashAcc = data.accounts.find((a) => a.id === 'acc_cash')!;
  const capAcc = data.accounts.find((a) => a.id === 'acc_capital')!;
  cashAcc.openingBalance = 50000;
  cashAcc.balanceType = 'DR';
  capAcc.openingBalance = 50000;
  capAcc.balanceType = 'CR';

  data.vouchers = [
    {
      id: 'v1',
      voucherNumber: 'PMT-01',
      type: 'PAYMENT',
      date: '2025-06-15',
      totalAmount: 2000,
      narration: 'Office rent',
      entries: [
        { id: 'e1', accountId: 'acc_rent', accountName: 'Rent Expense', accountCode: '5010', debit: 2000, credit: 0 },
        { id: 'e2', accountId: 'acc_cash', accountName: 'Cash in Hand', accountCode: '1001', debit: 0, credit: 2000 },
      ],
    },
  ];

  const monthly = buildMonthlyLedgerSummary(
    data,
    { partyOrAccountId: 'acc_cash', targetName: 'Cash in Hand', preferredKind: 'ACCOUNT' },
    '2025-04-01'
  );
  assert.equal(monthly.months.length, 12);
  const june = monthly.months.find((m) => m.monthKey === '2025-06')!;
  assert.equal(june.credit, 2000);
  assert.equal(june.txCount, 1);
  assert.equal(june.closingBalance, 48000);
  assert.equal(june.closingType, 'DR');
  assert.equal(monthly.closingBalance, 48000);

  const zeroDiff = auditBooksZeroDifference(data);
  assert.equal(zeroDiff.isZeroDifference, true);
  assert.equal(zeroDiff.trialBalanceDiff, 0);
  assert.equal(zeroDiff.balanceSheetDiff, 0);
  assert.equal(zeroDiff.unbalancedVouchersCount, 0);
});

test('dynamically resolves Party Master GSTIN for B2B classification and propagates Party GSTIN edits across all invoices & notes', () => {
  const data = makeCleanErpData();
  data.parties = [
    {
      id: 'pty_1',
      code: 'CUST-1',
      name: 'Kiran Electricals',
      type: 'BOTH',
      gstin: '27AABCK1234L1Z9',
      pan: 'AABCK1234L',
      email: '',
      phone: '',
      address: 'Pune MIDC',
      state: 'Maharashtra',
      stateCode: '27',
      creditLimit: 0,
      openingBalance: 0,
      balanceType: 'DR',
      gstCategory: 'REGULAR',
    },
  ];
  // Legacy invoice saved BEFORE party had GSTIN (blank GSTIN & UNREGISTERED category)
  data.invoices = [
    {
      id: 'inv_legacy_1',
      invoiceNumber: 'INV-501',
      date: '2025-07-10',
      dueDate: '2025-07-10',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_1',
      partyName: 'Kiran Electricals',
      partyGstin: '',
      partyGstCategory: 'UNREGISTERED',
      partyAddress: '',
      partyState: 'Delhi',
      placeOfSupply: 'Delhi',
      isInterState: true,
      items: [],
      subtotal: 10000,
      totalDiscount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 1800,
      totalTax: 1800,
      roundOff: 0,
      grandTotal: 11800,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];
  data.purchaseInvoices = [
    {
      id: 'pur_legacy_1',
      billNumber: 'PB-501',
      supplierInvoiceNo: 'KE/25/501',
      date: '2025-07-11',
      dueDate: '2025-07-11',
      partyId: 'pty_1',
      partyName: 'Kiran Electricals',
      partyGstin: '',
      partyState: 'Delhi',
      isInterState: true,
      items: [],
      subtotal: 5000,
      totalDiscount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 900,
      totalTax: 900,
      grandTotal: 5900,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];
  data.debitCreditNotes = [
    {
      id: 'note_legacy_1',
      noteNumber: 'CN-501',
      type: 'CREDIT_NOTE',
      date: '2025-07-12',
      partyId: 'pty_1',
      partyName: 'Kiran Electricals',
      partyGstin: '',
      reason: 'Price Difference',
      items: [],
      subtotal: 1000,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 180,
      totalTax: 180,
      grandTotal: 1180,
    },
  ];

  // 1. Live resolver classifies legacy invoice under B2B immediately without mutating invoice yet
  const resolved = resolveTransactionGstDetails(data.invoices[0], data.parties, data.company.state);
  assert.equal(resolved.gstin, '27AABCK1234L1Z9');
  assert.equal(resolved.isB2b, true);
  assert.equal(resolved.state, 'Maharashtra');

  const gstr9 = computeGstr9Summary(data, '2025-26');
  assert.equal(gstr9.table4.b2bTaxable, 10000);
  assert.equal(gstr9.table4.b2cTaxable, 0);

  // 2. GSTR-2B reconciliation sees vendor GSTIN from Party Master and scores exact match
  const gstr2bRec = reconcileGstr2Entries(
    data.purchaseInvoices,
    [],
    [
      {
        id: '2b_k1',
        source: 'GSTR2B',
        returnPeriod: '072025',
        vendorName: 'Different Trade Name',
        vendorGstin: '27AABCK1234L1Z9',
        invoiceNumber: 'KE/25/501',
        invoiceDate: '2025-07-11',
        invoiceType: 'Regular',
        taxableValue: 5000,
        igst: 900,
        cgst: 0,
        sgst: 0,
        cess: 0,
        totalTax: 900,
        itcEligibility: 'ELIGIBLE',
      },
    ],
    '2B_VS_BOOKS',
    data.parties
  );
  assert.equal(gstr2bRec.rows[0].status, 'EXACT_MATCH');
  assert.equal(gstr2bRec.rows[0].vendorGstin, '27AABCK1234L1Z9');

  // 3. Propagate Party Master update across existing invoices, purchases, and notes
  const synced = syncPartyDetailsAcrossAppData(data, data.parties[0]);
  assert.equal(synced.invoices[0].partyGstin, '27AABCK1234L1Z9');
  assert.equal(synced.invoices[0].partyGstCategory, 'REGULAR');
  assert.equal(synced.invoices[0].partyState, 'Maharashtra');
  assert.equal(synced.invoices[0].placeOfSupply, 'Maharashtra');
  assert.equal(synced.purchaseInvoices[0].partyGstin, '27AABCK1234L1Z9');
  assert.equal(synced.purchaseInvoices[0].partyState, 'Maharashtra');
  assert.equal(synced.debitCreditNotes[0].partyGstin, '27AABCK1234L1Z9');
});

test('Sales Invoice & POS Cash/UPI/Card/Split immediately post to exact Cash-in-Hand & Bank ledgers with zero Balance Sheet diff', () => {
  const data = makeCleanErpData();
  data.accounts = [
    ...data.accounts,
    {
      id: 'acc_hdfc',
      code: '1021',
      name: 'HDFC Bank Current A/c',
      category: 'ASSET',
      subCategory: 'Bank Account',
      mainGroup: 'Bank Accounts',
      openingBalance: 10000,
      balanceType: 'DR',
    },
    {
      id: 'acc_icici',
      code: '1022',
      name: 'ICICI Bank UPI A/c',
      category: 'ASSET',
      subCategory: 'Bank Account',
      mainGroup: 'Bank Accounts',
      openingBalance: 5000,
      balanceType: 'DR',
    },
  ];
  const cashAcc = data.accounts.find((a) => a.id === 'acc_cash')!;
  cashAcc.openingBalance = 2000;

  // 1. Cash Sales Invoice (full paid Cash -> debits acc_cash ₹1180, leaves 0 in Sundry Debtors)
  // 2. UPI Sales Invoice deposited into ICICI Bank (debits acc_icici ₹2360, leaves 0 in Sundry Debtors)
  // 3. POS Split Sale (Cash ₹500 + UPI ₹600 to HDFC + Credit ₹80 -> Debits acc_cash ₹500, acc_hdfc ₹600, acc_debtors ₹80)
  data.invoices = [
    {
      id: 'inv_cash_1',
      invoiceNumber: 'INV-CASH-1',
      date: '2025-07-05',
      dueDate: '2025-07-05',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_c1',
      partyName: 'Cash Buyer',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 1000,
      totalDiscount: 0,
      cgstAmount: 90,
      sgstAmount: 90,
      igstAmount: 0,
      totalTax: 180,
      roundOff: 0,
      grandTotal: 1180,
      amountPaid: 1180,
      paymentMode: 'CASH',
      paymentAccountId: 'acc_cash',
      status: 'PAID',
    },
    {
      id: 'inv_upi_1',
      invoiceNumber: 'INV-UPI-1',
      date: '2025-07-06',
      dueDate: '2025-07-06',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_c2',
      partyName: 'UPI Buyer',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 2000,
      totalDiscount: 0,
      cgstAmount: 180,
      sgstAmount: 180,
      igstAmount: 0,
      totalTax: 360,
      roundOff: 0,
      grandTotal: 2360,
      amountPaid: 2360,
      paymentMode: 'UPI',
      paymentAccountId: 'acc_icici',
      status: 'PAID',
    },
    {
      id: 'inv_pos_split',
      invoiceNumber: 'POS-001',
      date: '2025-07-07',
      dueDate: '2025-07-07',
      invoiceType: 'RETAIL_BILL',
      isPosSale: true,
      partyId: 'pty_c3',
      partyName: 'Split Customer',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 1000,
      totalDiscount: 0,
      cgstAmount: 90,
      sgstAmount: 90,
      igstAmount: 0,
      totalTax: 180,
      roundOff: 0,
      grandTotal: 1180,
      amountPaid: 1100,
      paymentMode: 'SPLIT',
      paymentAccountId: 'acc_hdfc',
      paymentBreakdown: { cash: 500, upi: 400, card: 200, credit: 80 },
      status: 'PARTIAL',
    },
  ];

  const balances = calculateAccountBalances(data);
  const signedDr = (id: string) => {
    const b = balances.get(id);
    if (!b) return 0;
    return b.balanceType === 'DR' ? b.netBalance : -b.netBalance;
  };
  assert.equal(signedDr('acc_cash'), 2000 + 1180 + 500);
  assert.equal(signedDr('acc_icici'), 5000 + 2360);
  assert.equal(signedDr('acc_hdfc'), 10000 + 600);
  assert.equal(signedDr('acc_debtors'), 80);

  const summary = getFinancialSummary(data);
  assert.equal(summary.cashAndBankBalance, 3680 + 7360 + 10600);
  assert.equal(summary.totalReceivables, 80);

  // Cash ledger drill-down statement matches exact closing balance
  const cashStmt = buildAccountOrPartyLedgerStatement(data, {
    partyOrAccountId: 'acc_cash',
    targetName: 'Cash in Hand',
    preferredKind: 'ACCOUNT',
  });
  assert.equal(cashStmt.closingBalance, 3680);
  assert.equal(cashStmt.rows.length, 2);

  // Zero TB / BS / Double-Entry Difference
  const audit = auditBooksZeroDifference(data);
  assert.equal(audit.trialBalanceDiff, 0);
  assert.equal(audit.balanceSheetDiff, 0);
  assert.equal(audit.unbalancedVouchersCount, 0);
  assert.equal(audit.unbalancedSalesCount, 0);
  assert.equal(audit.isZeroDifference, true);
});

test('Purchase Bills & Expense Payment Vouchers immediately credit Cash/Bank ledgers and reconcile Debtors/Creditors', () => {
  const data = makeCleanErpData();
  data.accounts = [
    ...data.accounts,
    {
      id: 'acc_hdfc',
      code: '1021',
      name: 'HDFC Bank Current A/c',
      category: 'ASSET',
      subCategory: 'Bank Account',
      mainGroup: 'Bank Accounts',
      openingBalance: 50000,
      balanceType: 'DR',
    },
  ];
  const cashAcc = data.accounts.find((a) => a.id === 'acc_cash')!;
  cashAcc.openingBalance = 25000;

  // 1. Purchase Bill paid in full via Cash (₹5,900 -> credits acc_cash ₹5,900, leaves ₹0 in Creditors)
  // 2. Purchase Bill partially paid via HDFC Bank (₹4,000 paid of ₹11,800 -> credits acc_hdfc ₹4,000, Credits ₹7,800 to Creditors)
  data.purchaseInvoices = [
    {
      id: 'pur_cash_1',
      billNumber: 'PB-101',
      supplierInvoiceNo: 'SUP/101',
      date: '2025-07-08',
      dueDate: '2025-07-08',
      partyId: 'pty_v1',
      partyName: 'Local Depot',
      partyGstin: '',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 5000,
      cgstAmount: 450,
      sgstAmount: 450,
      igstAmount: 0,
      totalTax: 900,
      roundOff: 0,
      grandTotal: 5900,
      amountPaid: 5900,
      paymentMode: 'CASH',
      paymentAccountId: 'acc_cash',
      status: 'PAID',
    },
    {
      id: 'pur_bank_partial',
      billNumber: 'PB-102',
      supplierInvoiceNo: 'SUP/102',
      date: '2025-07-09',
      dueDate: '2025-08-08',
      partyId: 'pty_v2',
      partyName: 'Wholesale Co',
      partyGstin: '',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 10000,
      cgstAmount: 900,
      sgstAmount: 900,
      igstAmount: 0,
      totalTax: 1800,
      roundOff: 0,
      grandTotal: 11800,
      amountPaid: 4000,
      paymentMode: 'BANK_TRANSFER',
      paymentAccountId: 'acc_hdfc',
      status: 'PARTIAL',
    },
  ];

  // 3. Expense Payment Voucher via HDFC Bank (Office Rent ₹3,000)
  data.vouchers = [
    {
      id: 'vch_exp_1',
      voucherNumber: 'PAY-001',
      type: 'PAYMENT',
      date: '2025-07-10',
      narration: 'Office rent paid',
      totalAmount: 3000,
      paymentMode: 'BANK_TRANSFER',
      entries: [
        { id: 'e1', accountId: 'acc_rent', accountName: 'Office Rent Expense', accountCode: '5120', debit: 3000, credit: 0 },
        { id: 'e2', accountId: 'acc_hdfc', accountName: 'HDFC Bank Current A/c', accountCode: '1021', debit: 0, credit: 3000 },
      ],
    },
  ];

  const balances = calculateAccountBalances(data);
  const bal = (id: string) => balances.get(id)?.netBalance || 0;
  assert.equal(bal('acc_cash'), 25000 - 5900);
  assert.equal(bal('acc_hdfc'), 50000 - 4000 - 3000);
  assert.equal(bal('acc_creditors'), 7800);
  assert.equal(bal('acc_rent'), 3000);

  const bankStmt = buildAccountOrPartyLedgerStatement(data, {
    partyOrAccountId: 'acc_hdfc',
    targetName: 'HDFC Bank Current A/c',
    preferredKind: 'ACCOUNT',
  });
  assert.equal(bankStmt.closingBalance, 43000);
  assert.equal(bankStmt.rows.length, 2);

  const audit = auditBooksZeroDifference(data);
  assert.equal(audit.trialBalanceDiff, 0);
  assert.equal(audit.balanceSheetDiff, 0);
  assert.equal(audit.unbalancedPurchasesCount, 0);
  assert.equal(audit.isZeroDifference, true);
});

test('Linked Receipt/Payment vouchers do not double-count Cash/Bank settlements', () => {
  const data = makeCleanErpData();
  data.invoices = [
    {
      id: 'inv_linked_1',
      invoiceNumber: 'INV/2025/001',
      date: '2025-07-01',
      dueDate: '2025-07-15',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_1',
      partyName: 'Omega Corp',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 1000,
      totalDiscount: 0,
      cgstAmount: 90,
      sgstAmount: 90,
      igstAmount: 0,
      totalTax: 180,
      roundOff: 0,
      grandTotal: 1180,
      amountPaid: 1180,
      paymentMode: 'CASH',
      paymentAccountId: 'acc_cash',
      status: 'PAID',
    },
  ];
  data.vouchers = [
    {
      id: 'v_rct_1',
      voucherNumber: 'RCT/2025/001',
      type: 'RECEIPT',
      date: '2025-07-02',
      partyId: 'pty_1',
      partyName: 'Omega Corp',
      referenceNo: 'INV/2025/001',
      linkedInvoiceId: 'inv_linked_1',
      narration: 'Receipt against INV/2025/001',
      totalAmount: 1180,
      entries: [
        { id: 'e1', accountId: 'acc_cash', accountName: 'Cash in Hand', accountCode: '1010', debit: 1180, credit: 0 },
        { id: 'e2', accountId: 'acc_debtors', accountName: 'Sundry Debtors', accountCode: '1030', debit: 0, credit: 1180 },
      ],
    },
  ];

  const balances = calculateAccountBalances(data);
  assert.equal(balances.get('acc_cash')?.netBalance, 1180); // Debited ONCE, never ₹2,360
  assert.equal(balances.get('acc_debtors')?.netBalance || 0, 0); // Cleared cleanly to zero
  const audit = auditBooksZeroDifference(data);
  assert.equal(audit.isZeroDifference, true);
});

test('auditBooksZeroDifference detects unbalanced Double-Entry records cleanly', () => {
  const data = makeCleanErpData();
  data.vouchers = [
    {
      id: 'v_bad',
      voucherNumber: 'JRN-BAD',
      type: 'JOURNAL',
      date: '2025-07-12',
      narration: 'Intentionally unbalanced',
      totalAmount: 500,
      entries: [
        { id: 'e1', accountId: 'acc_rent', accountName: 'Office Rent Expense', accountCode: '5120', debit: 500, credit: 0 },
        { id: 'e2', accountId: 'acc_creditors', accountName: 'Sundry Creditors', accountCode: '2010', debit: 0, credit: 400 },
      ],
    },
  ];

  const audit = auditBooksZeroDifference(data);
  assert.equal(audit.unbalancedVouchersCount, 1);
  assert.equal(audit.isZeroDifference, false);
});

test('Sub-rupee remainders auto-route to Round Off ledger across Sales, Purchase, Debit/Credit Notes & Vouchers with strict <0.001 zero difference', () => {
  const data = makeCleanErpData();
  // 1. Sales Invoice with sub-rupee fractional diff (no explicit roundOff set -> 0.33 diff)
  data.invoices = [
    {
      id: 'inv_ro_1',
      invoiceNumber: 'INV-RO-1',
      date: '2025-08-05',
      dueDate: '2025-08-05',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_ro1',
      partyName: 'Paise Customer',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 1000,
      totalDiscount: 100,
      cgstAmount: 81.17,
      sgstAmount: 81.16,
      igstAmount: 0,
      totalTax: 162.33,
      roundOff: 0,
      grandTotal: 1062, // 900 + 162.33 = 1062.33 -> -0.33 auto-routed to Round Off Credit/Income
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];

  // 2. Purchase Bill with 0.28 paise diff (1000 - 50 + 171.28 = 1121.28 -> grandTotal 1121)
  data.purchaseInvoices = [
    {
      id: 'pur_ro_1',
      billNumber: 'PB-RO-1',
      supplierInvoiceNo: 'SUP-RO-1',
      date: '2025-08-06',
      dueDate: '2025-08-06',
      partyId: 'pty_ro2',
      partyName: 'Paise Supplier',
      partyGstin: '',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 1000,
      totalDiscount: 50,
      cgstAmount: 85.64,
      sgstAmount: 85.64,
      igstAmount: 0,
      totalTax: 171.28,
      grandTotal: 1121,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];

  // 3. Credit Note with Discount + sub-rupee diff
  data.debitCreditNotes = [
    {
      id: 'cn_ro_1',
      noteNumber: 'CN-RO-1',
      type: 'CREDIT_NOTE',
      date: '2025-08-07',
      partyId: 'pty_ro1',
      partyName: 'Paise Customer',
      reason: 'Sales Return with Discount',
      items: [],
      subtotal: 200,
      totalDiscount: 20,
      cgstAmount: 16.33,
      sgstAmount: 16.34,
      igstAmount: 0,
      totalTax: 32.67,
      roundOff: -0.67,
      grandTotal: 212,
    },
  ];

  // 4. Journal Voucher normalized through normalizeVoucherWithRoundOff with +0.45 Dr/Cr gap
  const normalizedJrn = normalizeVoucherWithRoundOff(
    {
      id: 'vch_ro_1',
      voucherNumber: 'JRN-RO-1',
      type: 'JOURNAL',
      date: '2025-08-08',
      totalAmount: 500,
      narration: 'Vendor settlement with sub-rupee diff',
      entries: [
        { id: 'j1', accountId: 'acc_rent', accountName: 'Rent Expense', accountCode: '5010', debit: 500.45, credit: 0 },
        { id: 'j2', accountId: 'acc_creditors', accountName: 'Sundry Creditors', accountCode: '2010', debit: 0, credit: 500 },
      ],
    },
    data.accounts
  );
  data.vouchers = [normalizedJrn];

  // Voucher itself is now strictly balanced (< 0.001) with explicit Round Off entry
  const jrnDr = normalizedJrn.entries.reduce((s, e) => s + e.debit, 0);
  const jrnCr = normalizedJrn.entries.reduce((s, e) => s + e.credit, 0);
  assert.ok(Math.abs(jrnDr - jrnCr) < 0.001);
  assert.equal(normalizedJrn.entries.some((e) => e.accountId === 'acc_round_off'), true);

  const audit = auditBooksZeroDifference(data);
  assert.equal(audit.trialBalanceDiff, 0);
  assert.equal(audit.balanceSheetDiff, 0);
  assert.equal(audit.unbalancedVouchersCount, 0);
  assert.equal(audit.unbalancedSalesCount, 0);
  assert.equal(audit.unbalancedPurchasesCount, 0);
  assert.equal(audit.unbalancedNotesCount, 0);
  assert.equal(audit.isZeroDifference, true);

  // Round Off Ledger Statement must match calculateAccountBalances 1:1
  const balances = calculateAccountBalances(data);
  const roBal = balances.get('acc_round_off')!;
  const roStmt = buildAccountOrPartyLedgerStatement(data, {
    partyOrAccountId: 'acc_round_off',
    targetName: 'Round Off Account',
    preferredKind: 'ACCOUNT',
  });
  assert.ok(Math.abs(roStmt.closingBalance - roBal.netBalance) < 0.001);
  assert.equal(roStmt.closingType, roBal.balanceType);

  // Periodic breakdown matches strict zero-difference Debits & Credits
  const monthly = buildPeriodicFinancialBreakdown(data, 'MONTHLY');
  const aug = monthly.find((m) => m.key === '2025-08')!;
  assert.ok(Math.abs(aug.periodDebit - aug.periodCredit) < 0.001);
});

test('Real-time Closing Stock recalculates immediately when item quantity or purchase rate changes after Tally import', () => {
  const data = makeCleanErpData();
  data.items = [
    {
      id: 'itm_sync_1',
      code: 'MED-01',
      name: 'Paracetamol Box',
      description: '',
      hsnSacCode: '3004',
      unit: 'BOX',
      purchasePrice: 100,
      importedPurchasePrice: 100,
      salesPrice: 140,
      taxRate: 12,
      openingStock: 10,
      currentStock: 10,
      importedClosingQty: 10,
      closingStockValue: 980, // FIFO/cost valuation preserved from Tally while unchanged
      minStockLevel: 2,
      category: 'Pharma',
    },
  ];

  // 1. Initially unchanged -> preserves exact Tally valuation 980
  assert.equal(getItemClosingStockValue(data.items[0]), 980);
  assert.equal(calculateClosingStock(data), 980);

  // 2. User edits Purchase Rate to 125 (keeping same stock 10) -> recalculates immediately as 10 * 125 = 1250
  const rateEditedData: AppData = {
    ...data,
    items: [{ ...data.items[0], purchasePrice: 125 }],
  };
  assert.equal(getItemClosingStockValue(rateEditedData.items[0]), 1250);
  assert.equal(calculateClosingStock(rateEditedData), 1250);
  const fyAfterRateEdit = filterAppDataByFinancialYear(rateEditedData, '2025-04-01');
  assert.equal(calculateClosingStock(fyAfterRateEdit), 1250);

  // 3. User adjusts Stock Quantity to 14 (at rate 100) -> recalculates immediately as 14 * 100 = 1400
  const qtyEditedData: AppData = {
    ...data,
    items: [{ ...data.items[0], currentStock: 14 }],
  };
  assert.equal(getItemClosingStockValue(qtyEditedData.items[0]), 1400);
  assert.equal(calculateClosingStock(qtyEditedData), 1400);
  const fyAfterQtyEdit = filterAppDataByFinancialYear(qtyEditedData, '2025-04-01');
  assert.equal(calculateClosingStock(fyAfterQtyEdit), 1400);
});

test('Weighted Average Cost closing stock, Purchase Accounts Debit classification, Sales Bills to Make Net Sales, and Purchase Bill Pay settlement', () => {
  const data = makeCleanErpData();
  data.accounts = [
    ...data.accounts,
    {
      id: 'acc_hdfc',
      code: '1025',
      name: 'HDFC Bank',
      category: 'ASSET',
      subCategory: 'Bank Account',
      mainGroup: 'Bank Accounts',
      openingBalance: 100000,
      balanceType: 'DR',
    },
    {
      id: 'acc_gst_pur',
      code: '5015',
      name: 'GST-Purchase',
      category: 'EXPENSE',
      subCategory: 'Purchase Accounts',
      mainGroup: 'Purchase Accounts',
      openingBalance: 0,
      balanceType: 'DR',
    },
    {
      id: 'acc_pur_ret',
      code: '5016',
      name: 'Purchase Return',
      category: 'EXPENSE',
      subCategory: 'Purchase Accounts',
      mainGroup: 'Purchase Accounts',
      openingBalance: 0,
      balanceType: 'DR',
    },
    {
      id: 'acc_sales_to_make',
      code: '4015',
      name: 'Sales Bills to Make',
      category: 'REVENUE',
      subCategory: 'Sales Accounts',
      mainGroup: 'Sales Accounts',
      openingBalance: 0,
      balanceType: 'DR',
    },
  ];
  data.items = [
    {
      id: 'itm_wac',
      code: 'FIRE-01',
      name: 'MS Hydrant Valve',
      description: '',
      hsnSacCode: '8481',
      unit: 'Nos',
      purchasePrice: 900,
      importedPurchasePrice: 900,
      salesPrice: 1500,
      taxRate: 18,
      openingStock: 10,
      openingStockValue: 8000, // Opening rate 800
      currentStock: 12,
      minStockLevel: 1,
      category: 'Fire Safety',
    },
  ];

  // Inward Purchase of 10 Nos @ 1200 taxable (12000 + 2160 GST = 14160), paid via HDFC Bank
  data.purchaseInvoices = [
    {
      id: 'pur_wac_1',
      billNumber: 'PB-WAC-1',
      supplierInvoiceNo: 'SUP-WAC-1',
      date: '2025-09-01',
      dueDate: '2025-09-15',
      partyId: 'pty_v1',
      partyName: 'Hydrant Supplier',
      partyGstin: '',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 'pi_1',
          itemId: 'itm_wac',
          itemName: 'MS Hydrant Valve',
          hsnSacCode: '8481',
          quantity: 10,
          unit: 'Nos',
          rate: 1200,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 2160,
          totalAmount: 14160,
        },
      ],
      subtotal: 12000,
      cgstAmount: 1080,
      sgstAmount: 1080,
      igstAmount: 0,
      totalTax: 2160,
      roundOff: 0,
      grandTotal: 14160,
      amountPaid: 14160,
      paymentMode: 'BANK_TRANSFER',
      paymentAccountId: 'acc_hdfc',
      status: 'PAID',
    },
  ];

  // Sales of ₹1,00,000 + Journal DR adjustment on Sales Bills to Make ₹14,900
  data.invoices = [
    {
      id: 'inv_wac_1',
      invoiceNumber: 'INV-WAC-1',
      date: '2025-09-05',
      dueDate: '2025-09-20',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_c1',
      partyName: 'Client Alpha',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 100000,
      totalDiscount: 0,
      cgstAmount: 9000,
      sgstAmount: 9000,
      igstAmount: 0,
      totalTax: 18000,
      roundOff: 0,
      grandTotal: 118000,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];
  data.vouchers = [
    {
      id: 'vch_stm_1',
      voucherNumber: 'JRN-STM-1',
      type: 'JOURNAL',
      date: '2025-09-30',
      narration: 'Unbilled revenue adjustment',
      totalAmount: 14900,
      entries: [
        { id: 'e1', accountId: 'acc_sales_to_make', accountName: 'Sales Bills to Make', accountCode: '4015', debit: 14900, credit: 0 },
        { id: 'e2', accountId: 'acc_debtors', accountName: 'Sundry Debtors', accountCode: '1030', debit: 0, credit: 14900 },
      ],
    },
  ];

  // WAC = (8000 + 12000) / (10 + 10) = 1000/No; 12 closing -> 12,000
  assert.equal(getItemClosingStockValue(data.items[0], data), 12000);
  assert.equal(calculateClosingStock(data), 12000);

  // GST-Purchase & Purchase Return stay under EXPENSE (Direct Expenses / Purchases on Debit side)
  const gstPurAcc = data.accounts.find((a) => a.id === 'acc_gst_pur')!;
  const purRetAcc = data.accounts.find((a) => a.id === 'acc_pur_ret')!;
  const stmAcc = data.accounts.find((a) => a.id === 'acc_sales_to_make')!;
  assert.equal(getEffectiveAccountCategory(gstPurAcc, data.accountGroups), 'EXPENSE');
  assert.equal(getEffectiveAccountCategory(purRetAcc, data.accountGroups), 'EXPENSE');
  assert.equal(isDirectExpenseLedger(gstPurAcc, data.accountGroups), true);
  assert.equal(isDirectExpenseLedger(purRetAcc, data.accountGroups), true);
  assert.equal(isDirectRevenueLedger(stmAcc, data.accountGroups), true);

  // Purchase paid via HDFC credits HDFC Bank & clears Creditors to 0 with ₹0.00 diff
  const balances = calculateAccountBalances(data);
  assert.equal(balances.get('acc_hdfc')?.netBalance, 100000 - 14160);
  assert.equal(balances.get('acc_creditors')?.netBalance || 0, 0);
  assert.equal(getSignedLedgerAmount(balances.get('acc_sales_to_make'), 'REVENUE'), -14900);

  const periodic = buildPeriodicFinancialBreakdown(data, 'MONTHLY');
  assert.equal(periodic[0].salesRevenue, 100000 - 14900);

  const audit = auditBooksZeroDifference(data);
  assert.equal(audit.trialBalanceDiff, 0);
  assert.equal(audit.balanceSheetDiff, 0);
  assert.equal(audit.isZeroDifference, true);
});

test('calculateAllPartyOutstandings matches calculatePartyOutstanding 1:1 across invoices, purchases, receipts, payments, and notes', () => {
  const data = makeCleanErpData();
  data.parties = [
    {
      id: 'pty_c1',
      code: 'C-01',
      name: 'Apex Distributors',
      type: 'CUSTOMER',
      gstin: '',
      pan: '',
      email: '',
      phone: '',
      address: '',
      state: 'Maharashtra',
      stateCode: '27',
      creditLimit: 0,
      openingBalance: 15000,
      balanceType: 'DR',
    },
    {
      id: 'pty_v1',
      code: 'V-01',
      name: 'Bharat Steel',
      type: 'VENDOR',
      gstin: '',
      pan: '',
      email: '',
      phone: '',
      address: '',
      state: 'Maharashtra',
      stateCode: '27',
      creditLimit: 0,
      openingBalance: 8000,
      balanceType: 'CR',
    },
  ];
  data.invoices = [
    {
      id: 'inv_m1',
      invoiceNumber: 'INV-M1',
      date: '2025-07-01',
      dueDate: '2025-07-15',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_c1',
      partyName: 'Apex Distributors',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 10000,
      totalDiscount: 0,
      cgstAmount: 900,
      sgstAmount: 900,
      igstAmount: 0,
      totalTax: 1800,
      roundOff: 0,
      grandTotal: 11800,
      amountPaid: 5000,
      paymentMode: 'BANK_TRANSFER',
      status: 'PARTIAL',
    },
  ];
  data.purchaseInvoices = [
    {
      id: 'pur_m1',
      billNumber: 'PB-M1',
      supplierInvoiceNo: 'BS/01',
      date: '2025-07-03',
      dueDate: '2025-07-20',
      partyId: 'pty_v1',
      partyName: 'Bharat Steel',
      partyGstin: '',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [],
      subtotal: 20000,
      cgstAmount: 1800,
      sgstAmount: 1800,
      igstAmount: 0,
      totalTax: 3600,
      roundOff: 0,
      grandTotal: 23600,
      amountPaid: 10000,
      paymentMode: 'BANK_TRANSFER',
      status: 'PARTIAL',
    },
  ];
  data.debitCreditNotes = [
    {
      id: 'cn_m1',
      noteNumber: 'CN-M1',
      type: 'CREDIT_NOTE',
      date: '2025-07-10',
      partyId: 'pty_c1',
      partyName: 'Apex Distributors',
      reason: 'Discount',
      items: [],
      subtotal: 1000,
      cgstAmount: 90,
      sgstAmount: 90,
      igstAmount: 0,
      totalTax: 180,
      grandTotal: 1180,
    },
    {
      id: 'dn_m1',
      noteNumber: 'DN-M1',
      type: 'DEBIT_NOTE',
      date: '2025-07-11',
      partyId: 'pty_v1',
      partyName: 'Bharat Steel',
      reason: 'Shortage',
      items: [],
      subtotal: 2000,
      cgstAmount: 180,
      sgstAmount: 180,
      igstAmount: 0,
      totalTax: 360,
      grandTotal: 2360,
    },
  ];
  data.vouchers = [
    {
      id: 'vch_rct_unlinked',
      voucherNumber: 'RCT-U1',
      type: 'RECEIPT',
      date: '2025-07-12',
      partyId: 'pty_c1',
      partyName: 'Apex Distributors',
      narration: 'On-account payment',
      totalAmount: 2500,
      entries: [
        { id: 'e1', accountId: 'acc_cash', accountName: 'Cash in Hand', accountCode: '1001', debit: 2500, credit: 0 },
        { id: 'e2', accountId: 'acc_debtors', accountName: 'Sundry Debtors', accountCode: '1030', debit: 0, credit: 2500 },
      ],
    },
    {
      id: 'vch_pmt_unlinked',
      voucherNumber: 'PMT-U1',
      type: 'PAYMENT',
      date: '2025-07-13',
      partyId: 'pty_v1',
      partyName: 'Bharat Steel',
      narration: 'Advance payment',
      totalAmount: 3000,
      entries: [
        { id: 'e1', accountId: 'acc_creditors', accountName: 'Sundry Creditors', accountCode: '2010', debit: 3000, credit: 0 },
        { id: 'e2', accountId: 'acc_cash', accountName: 'Cash in Hand', accountCode: '1001', debit: 0, credit: 3000 },
      ],
    },
  ];

  const batchMap = calculateAllPartyOutstandings(data);
  for (const p of data.parties) {
    const single = calculatePartyOutstanding(p, data);
    const batch = batchMap.get(p.id)!;
    assert.ok(batch);
    assert.equal(batch.netBalance, single.netBalance);
    assert.equal(batch.balanceType, single.balanceType);
    assert.equal(batch.signedBalance, single.signedBalance);
    assert.equal(batch.totalInvoiced, single.totalInvoiced);
    assert.equal(batch.totalPaid, single.totalPaid);
    assert.equal(batch.pendingInvoicesCount, single.pendingInvoicesCount);
  }
});

test('buildStockMovementSummaryMap and WAC InventoryValuationReport match calculateClosingStock across non-moving and negative stock items', () => {
  const data = makeCleanErpData();
  data.items = [
    {
      id: 'itm_active',
      code: 'ACT-1',
      name: 'Valve Brass',
      description: '',
      hsnSacCode: '8481',
      unit: 'NOS',
      purchasePrice: 500,
      importedPurchasePrice: 500,
      salesPrice: 700,
      taxRate: 18,
      openingStock: 10,
      openingStockValue: 4000,
      currentStock: 14,
      minStockLevel: 2,
      category: 'Valves',
    },
    {
      id: 'itm_nonmoving',
      code: 'NM-1',
      name: 'Dead Stock Flange',
      description: '',
      hsnSacCode: '7307',
      unit: 'NOS',
      purchasePrice: 250,
      importedPurchasePrice: 250,
      salesPrice: 400,
      taxRate: 18,
      openingStock: 8,
      openingStockValue: 1960,
      currentStock: 8,
      importedClosingQty: 8,
      closingStockValue: 1960,
      minStockLevel: 1,
      category: 'Flanges',
    },
    {
      id: 'itm_negative',
      code: 'NEG-1',
      name: 'MS Pipe 50mm',
      description: '',
      hsnSacCode: '7306',
      unit: 'MTR',
      purchasePrice: 300,
      importedPurchasePrice: 300,
      salesPrice: 420,
      taxRate: 18,
      openingStock: 5,
      openingStockValue: 1500,
      currentStock: -3,
      minStockLevel: 1,
      category: 'MS PIPES',
    },
  ];
  data.purchaseInvoices = [
    {
      id: 'pb_s1',
      billNumber: 'PB-S1',
      supplierInvoiceNo: 'S1',
      date: '2025-07-05',
      dueDate: '2025-08-05',
      partyId: 'v1',
      partyName: 'Supplier',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 'l1',
          itemId: 'itm_active',
          itemName: 'Valve Brass',
          hsnSacCode: '8481',
          quantity: 10,
          unit: 'NOS',
          rate: 600,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 1080,
          totalAmount: 7080,
        },
      ],
      subtotal: 6000,
      cgstAmount: 540,
      sgstAmount: 540,
      igstAmount: 0,
      totalTax: 1080,
      grandTotal: 7080,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];
  data.invoices = [
    {
      id: 'inv_s1',
      invoiceNumber: 'INV-S1',
      date: '2025-07-08',
      dueDate: '2025-08-08',
      invoiceType: 'TAX_INVOICE',
      partyId: 'c1',
      partyName: 'Customer',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 's1',
          itemId: 'itm_active',
          itemName: 'Valve Brass',
          hsnSacCode: '8481',
          quantity: 6,
          unit: 'NOS',
          rate: 700,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 756,
          totalAmount: 4956,
        },
      ],
      subtotal: 4200,
      totalDiscount: 0,
      cgstAmount: 378,
      sgstAmount: 378,
      igstAmount: 0,
      totalTax: 756,
      roundOff: 0,
      grandTotal: 4956,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];

  const tradingClosing = calculateClosingStock(data);
  const mvMap = buildStockMovementSummaryMap(data);
  const mvTotal = Array.from(mvMap.values()).reduce((s, r) => s + r.closingValue, 0);
  const wacReport = calculateInventoryValuationReport(data, 'WAC');

  // Active: WAC=(4000+6000)/(10+10)=500 * 14 = 7000
  // Non-moving: 1960
  // Negative: -3 * (1500/5=300) = -900
  // Sum = 7000 + 1960 - 900 = 8060
  assert.equal(Math.round(tradingClosing * 100) / 100, 8060);
  assert.equal(Math.round(mvTotal * 100) / 100, 8060);
  assert.equal(Math.round(wacReport.totalCostValuation * 100) / 100, 8060);
  assert.equal(wacReport.totalStockUnits, 19);

  const activeRow = mvMap.get('itm_active')!;
  assert.equal(activeRow.openingQty, 10);
  assert.equal(activeRow.openingValue, 4000);
  assert.equal(activeRow.inwardQty, 10);
  assert.equal(activeRow.inwardValue, 6000);
  assert.equal(activeRow.outwardQty, 6);
  assert.equal(activeRow.closingValue, 7000);

  const repActive = wacReport.items.find((i) => i.item.id === 'itm_active')!;
  assert.equal(repActive.openingQty, 10);
  assert.equal(repActive.inwardQty, 10);
  assert.equal(repActive.outwardQty, 6);
  assert.equal(repActive.valuationAmount, 7000);
});

test('Multi-FY filterAppDataByFinancialYear keeps Trading & P&L Closing Stock equal to WAC InventoryValuationReport and balanced BS', () => {
  const data = makeCleanErpData();
  data.company.financialYearStart = '2026-04-01';
  data.company.booksBeginningFrom = '2025-04-01';
  data.items = [
    {
      id: 'itm_multi_active',
      code: 'MA-1',
      name: 'Brass Valve',
      description: '',
      hsnSacCode: '8481',
      unit: 'NOS',
      purchasePrice: 500,
      importedPurchasePrice: 500,
      salesPrice: 750,
      taxRate: 18,
      openingStock: 10,
      openingStockValue: 4000,
      currentStock: 19,
      minStockLevel: 2,
      category: 'Valves',
    },
    {
      id: 'itm_multi_dead',
      code: 'MD-1',
      name: 'Dead Gasket',
      description: '',
      hsnSacCode: '4016',
      unit: 'NOS',
      purchasePrice: 200,
      importedPurchasePrice: 200,
      salesPrice: 300,
      taxRate: 18,
      openingStock: 15,
      openingStockValue: 2925,
      currentStock: 15,
      minStockLevel: 1,
      category: 'Gaskets',
    },
    {
      id: 'itm_multi_neg',
      code: 'MN-1',
      name: 'MS Pipe 80mm',
      description: '',
      hsnSacCode: '7306',
      unit: 'MTR',
      purchasePrice: 400,
      importedPurchasePrice: 400,
      salesPrice: 550,
      taxRate: 18,
      openingStock: 4,
      openingStockValue: 1600,
      currentStock: -2,
      minStockLevel: 1,
      category: 'MS PIPES',
    },
  ];
  data.purchaseInvoices = [
    {
      id: 'pb_fy1',
      billNumber: 'PB-FY1',
      supplierInvoiceNo: 'S-FY1',
      date: '2025-11-10',
      dueDate: '2025-12-10',
      partyId: 'v1',
      partyName: 'Supplier One',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 'l1',
          itemId: 'itm_multi_active',
          itemName: 'Brass Valve',
          hsnSacCode: '8481',
          quantity: 10,
          unit: 'NOS',
          rate: 600,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 1080,
          totalAmount: 7080,
        },
      ],
      subtotal: 6000,
      cgstAmount: 540,
      sgstAmount: 540,
      igstAmount: 0,
      totalTax: 1080,
      grandTotal: 7080,
      amountPaid: 0,
      status: 'UNPAID',
    },
    {
      id: 'pb_fy2',
      billNumber: 'PB-FY2',
      supplierInvoiceNo: 'S-FY2',
      date: '2026-06-15',
      dueDate: '2026-07-15',
      partyId: 'v1',
      partyName: 'Supplier One',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 'l2',
          itemId: 'itm_multi_active',
          itemName: 'Brass Valve',
          hsnSacCode: '8481',
          quantity: 5,
          unit: 'NOS',
          rate: 700,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 630,
          totalAmount: 4130,
        },
      ],
      subtotal: 3500,
      cgstAmount: 315,
      sgstAmount: 315,
      igstAmount: 0,
      totalTax: 630,
      grandTotal: 4130,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];
  data.invoices = [
    {
      id: 'inv_fy1',
      invoiceNumber: 'INV-FY1',
      date: '2026-01-20',
      dueDate: '2026-02-20',
      invoiceType: 'TAX_INVOICE',
      partyId: 'c1',
      partyName: 'Customer One',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 's1',
          itemId: 'itm_multi_active',
          itemName: 'Brass Valve',
          hsnSacCode: '8481',
          quantity: 4,
          unit: 'NOS',
          rate: 750,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 540,
          totalAmount: 3540,
        },
      ],
      subtotal: 3000,
      totalDiscount: 0,
      cgstAmount: 270,
      sgstAmount: 270,
      igstAmount: 0,
      totalTax: 540,
      roundOff: 0,
      grandTotal: 3540,
      amountPaid: 0,
      status: 'UNPAID',
    },
    {
      id: 'inv_fy2',
      invoiceNumber: 'INV-FY2',
      date: '2026-07-01',
      dueDate: '2026-08-01',
      invoiceType: 'TAX_INVOICE',
      partyId: 'c1',
      partyName: 'Customer One',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 's2',
          itemId: 'itm_multi_active',
          itemName: 'Brass Valve',
          hsnSacCode: '8481',
          quantity: 2,
          unit: 'NOS',
          rate: 750,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 270,
          totalAmount: 1770,
        },
        {
          id: 's3',
          itemId: 'itm_multi_neg',
          itemName: 'MS Pipe 80mm',
          hsnSacCode: '7306',
          quantity: 6,
          unit: 'MTR',
          rate: 550,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 594,
          totalAmount: 3894,
        },
      ],
      subtotal: 4800,
      totalDiscount: 0,
      cgstAmount: 432,
      sgstAmount: 432,
      igstAmount: 0,
      totalTax: 864,
      roundOff: 0,
      grandTotal: 5664,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];

  const fy2627 = filterAppDataByFinancialYear(data, '2026-04-01');
  const fyClosing = calculateClosingStock(fy2627);
  const fullWacReport = calculateInventoryValuationReport(data, 'WAC');
  const fyMvMap = buildStockMovementSummaryMap(fy2627);
  const fyMvTotal = Math.round(Array.from(fyMvMap.values()).reduce((s, r) => s + r.closingValue, 0) * 100) / 100;

  // Expected:
  // Active: WAC=(4000+6000+3500)/(10+10+5)=540 * 19 = 10260
  // Dead: 2925
  // Negative: -2 * (1600/4=400) = -800
  // Total = 10260 + 2925 - 800 = 12385
  assert.equal(fyClosing, 12385);
  assert.equal(fullWacReport.totalCostValuation, 12385);
  assert.equal(fyMvTotal, 12385);
  assert.equal(auditBooksZeroDifference(fy2627).balanceSheetDiff, 0);
});

test('Core accounting, FY filtering, inventory valuation, and duplicate detection complete under 100ms on 1000+ ledgers/items and 3000+ transactions', () => {
  const data = makeCleanErpData();
  const extraAccounts = Array.from({ length: 1000 }, (_, i) => ({
    id: `acc_perf_${i}`,
    code: `${5000 + i}`,
    name: i % 250 === 0 ? `Office Stationery Supplies ${Math.floor(i / 250)}` : `Expense Ledger ${i} Pvt Ltd`,
    category: 'EXPENSE' as const,
    subCategory: 'Indirect Expenses',
    mainGroup: 'Indirect Expenses',
    openingBalance: 100,
    balanceType: 'DR' as const,
  }));
  data.accounts = [...data.accounts, ...extraAccounts];

  data.parties = Array.from({ length: 1000 }, (_, i) => ({
    id: `pty_perf_${i}`,
    code: `P-${1000 + i}`,
    name: `Customer Trader ${i} Enterprises`,
    type: (i % 2 === 0 ? 'CUSTOMER' : 'VENDOR') as 'CUSTOMER' | 'VENDOR',
    gstin: '',
    pan: '',
    email: '',
    phone: '',
    address: '',
    state: 'Maharashtra',
    stateCode: '27',
    creditLimit: 0,
    openingBalance: 500,
    balanceType: i % 2 === 0 ? ('DR' as const) : ('CR' as const),
  }));

  data.items = Array.from({ length: 1000 }, (_, i) => ({
    id: `itm_perf_${i}`,
    code: `SKU-${i}`,
    name: `Industrial Valve ${i}`,
    description: '',
    hsnSacCode: '8481',
    unit: 'NOS',
    purchasePrice: 100 + (i % 50),
    salesPrice: 150 + (i % 50),
    taxRate: 18,
    openingStock: 20,
    openingStockValue: 20 * (100 + (i % 50)),
    currentStock: 25,
    minStockLevel: 2,
    category: `Group ${i % 20}`,
  }));

  data.invoices = Array.from({ length: 1000 }, (_, i) => ({
    id: `inv_perf_${i}`,
    invoiceNumber: `INV-${i}`,
    date: i < 300 ? '2025-11-15' : '2026-06-15',
    dueDate: '2026-07-15',
    invoiceType: 'TAX_INVOICE' as const,
    partyId: `pty_perf_${(i * 2) % 1000}`,
    partyName: `Customer Trader ${(i * 2) % 1000} Enterprises`,
    partyGstin: '',
    partyAddress: '',
    partyState: 'Maharashtra',
    placeOfSupply: 'Maharashtra',
    isInterState: false,
    items: [
      {
        id: `li_${i}`,
        itemId: `itm_perf_${i}`,
        itemName: `Industrial Valve ${i}`,
        hsnSacCode: '8481',
        quantity: 2,
        unit: 'NOS',
        rate: 150,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 54,
        totalAmount: 354,
      },
    ],
    subtotal: 300,
    totalDiscount: 0,
    cgstAmount: 27,
    sgstAmount: 27,
    igstAmount: 0,
    totalTax: 54,
    roundOff: 0,
    grandTotal: 354,
    amountPaid: 0,
    status: 'UNPAID' as const,
  }));

  data.purchaseInvoices = Array.from({ length: 1000 }, (_, i) => ({
    id: `pb_perf_${i}`,
    billNumber: `PB-${i}`,
    supplierInvoiceNo: `SUP-${i}`,
    date: i < 300 ? '2025-10-10' : '2026-05-10',
    dueDate: '2026-06-10',
    partyId: `pty_perf_${(i * 2 + 1) % 1000}`,
    partyName: `Customer Trader ${(i * 2 + 1) % 1000} Enterprises`,
    partyState: 'Maharashtra',
    isInterState: false,
    items: [
      {
        id: `lp_${i}`,
        itemId: `itm_perf_${i}`,
        itemName: `Industrial Valve ${i}`,
        hsnSacCode: '8481',
        quantity: 7,
        unit: 'NOS',
        rate: 100,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 126,
        totalAmount: 826,
      },
    ],
    subtotal: 700,
    cgstAmount: 63,
    sgstAmount: 63,
    igstAmount: 0,
    totalTax: 126,
    grandTotal: 826,
    amountPaid: 0,
    status: 'UNPAID' as const,
  }));

  data.vouchers = Array.from({ length: 1000 }, (_, i) => ({
    id: `vch_perf_${i}`,
    voucherNumber: `JV-${i}`,
    type: 'JOURNAL' as const,
    date: i < 300 ? '2025-12-01' : '2026-06-20',
    narration: 'Expense entry',
    totalAmount: 100,
    entries: [
      { id: `e1_${i}`, accountId: `acc_perf_${i}`, accountName: `Expense Ledger ${i} Pvt Ltd`, accountCode: `${5000 + i}`, debit: 100, credit: 0 },
      { id: `e2_${i}`, accountId: 'acc_cash', accountName: 'Cash in Hand', accountCode: '1001', debit: 0, credit: 100 },
    ],
  }));

  const measureMs = <T,>(fn: () => T): { ms: number; res: T } => {
    const t0 = performance.now();
    const res = fn();
    return { ms: performance.now() - t0, res };
  };

  // Warmup once for JIT, then assert runtime
  calculateAccountBalances(data);

  const bRes = measureMs(() => calculateAccountBalances(data));
  const cRes = measureMs(() => calculateClosingStock(data));
  const aRes = measureMs(() => auditBooksZeroDifference(data, { balancesMap: bRes.res, closingStock: cRes.res }));
  const mRes = measureMs(() => buildStockMovementSummaryMap(data));
  const wRes = measureMs(() => calculateInventoryValuationReport(data, 'WAC'));
  const fRes = measureMs(() => filterAppDataByDateRange(data, '2026-04-01', '2027-03-31'));
  const dRes = measureMs(() => findDuplicateLedgersAndParties(data));

  assert.ok(bRes.ms < 100, `calculateAccountBalances took ${bRes.ms.toFixed(1)}ms`);
  assert.ok(cRes.ms < 100, `calculateClosingStock took ${cRes.ms.toFixed(1)}ms`);
  assert.ok(aRes.ms < 100, `auditBooksZeroDifference took ${aRes.ms.toFixed(1)}ms`);
  assert.ok(mRes.ms < 100, `buildStockMovementSummaryMap took ${mRes.ms.toFixed(1)}ms`);
  assert.ok(wRes.ms < 100, `calculateInventoryValuationReport took ${wRes.ms.toFixed(1)}ms`);
  assert.ok(fRes.ms < 100, `filterAppDataByDateRange took ${fRes.ms.toFixed(1)}ms`);
  assert.ok(dRes.ms < 100, `findDuplicateLedgersAndParties took ${dRes.ms.toFixed(1)}ms`);
});

test('Single-Source-of-Truth: Closing Stock WAC matches identically across Inventory, Trading & P&L, and Movement Breakdown', () => {
  const data = makeCleanErpData();
  data.items = [
    {
      id: 'itm_non_moving',
      code: 'NM-1',
      name: 'Non-Moving Opening Item',
      description: '',
      hsnSacCode: '7308',
      unit: 'NOS',
      purchasePrice: 120,
      salesPrice: 150,
      taxRate: 18,
      openingStock: 10,
      openingStockValue: 1234.56,
      currentStock: 10,
      minStockLevel: 0,
      category: 'Structural',
    },
    {
      id: 'itm_neg',
      code: 'NEG-1',
      name: 'Negative Stock Item',
      description: '',
      hsnSacCode: '7308',
      unit: 'NOS',
      purchasePrice: 200,
      salesPrice: 260,
      taxRate: 18,
      openingStock: 0,
      openingStockValue: 0,
      currentStock: -3,
      minStockLevel: 0,
      category: 'Fasteners',
    },
    {
      id: 'itm_wac',
      code: 'WAC-1',
      name: 'Weighted Avg Item',
      description: '',
      hsnSacCode: '7308',
      unit: 'NOS',
      purchasePrice: 100,
      salesPrice: 160,
      taxRate: 18,
      openingStock: 5,
      openingStockValue: 500,
      currentStock: 10,
      minStockLevel: 0,
      category: 'Valves',
    },
  ];
  data.purchaseInvoices = [
    {
      id: 'pur_wac_1',
      billNumber: 'PB-1',
      supplierInvoiceNo: 'SUP-1',
      date: '2025-05-01',
      dueDate: '2025-05-31',
      partyId: 'pty_v1',
      partyName: 'Supplier One',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 'pl_1',
          itemId: 'itm_wac',
          itemName: 'Weighted Avg Item',
          hsnSacCode: '7308',
          quantity: 10,
          unit: 'NOS',
          rate: 160,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 288,
          totalAmount: 1888,
        },
      ],
      subtotal: 1600,
      cgstAmount: 144,
      sgstAmount: 144,
      igstAmount: 0,
      totalTax: 288,
      grandTotal: 1888,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];
  data.invoices = [
    {
      id: 'inv_wac_1',
      invoiceNumber: 'INV-1',
      date: '2025-06-01',
      dueDate: '2025-06-30',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_c1',
      partyName: 'Customer One',
      partyGstin: '',
      partyAddress: '',
      partyState: 'Maharashtra',
      placeOfSupply: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 'sl_1',
          itemId: 'itm_wac',
          itemName: 'Weighted Avg Item',
          hsnSacCode: '7308',
          quantity: 5,
          unit: 'NOS',
          rate: 220,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 198,
          totalAmount: 1298,
        },
        {
          id: 'sl_2',
          itemId: 'itm_neg',
          itemName: 'Negative Stock Item',
          hsnSacCode: '7308',
          quantity: 3,
          unit: 'NOS',
          rate: 260,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 140.4,
          totalAmount: 920.4,
        },
      ],
      subtotal: 1880,
      totalDiscount: 0,
      cgstAmount: 169.2,
      sgstAmount: 169.2,
      igstAmount: 0,
      totalTax: 338.4,
      roundOff: 0,
      grandTotal: 2218.4,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];

  const invReport = calculateInventoryValuationReport(data, 'WAC');
  const accountingClosing = calculateClosingStock(data);
  const movementMap = buildStockMovementSummaryMap(data);
  let movementSum = 0;
  movementMap.forEach((row) => {
    movementSum += row.closingValue;
  });
  movementSum = Math.round(movementSum * 100) / 100;

  assert.equal(accountingClosing, invReport.totalCostValuation);
  assert.equal(movementSum, invReport.totalCostValuation);
  // itm_non_moving = 1234.56, itm_neg = -3 * 200 = -600, itm_wac = (500 + 1600)/15 * 10 = 1400 => 2034.56
  assert.equal(accountingClosing, 2034.56);
});

test('Tally Dynamic Balance Sheet placement: Branch/Divisions DR goes to Assets positive and keeps BS difference ₹0.00', () => {
  const data = makeCleanErpData();
  data.accounts = [
    ...data.accounts,
    {
      id: 'acc_branch_div',
      code: '2901',
      name: 'Infinity Services-Division',
      category: 'LIABILITY',
      subCategory: 'Branch / Divisions',
      mainGroup: 'Branch / Divisions',
      openingBalance: 181165,
      balanceType: 'DR',
      isSystem: false,
    },
  ];
  const capital = data.accounts.find((a) => a.id === 'acc_capital')!;
  capital.openingBalance = 181165;
  capital.balanceType = 'CR';

  const balancesMap = calculateAccountBalances(data);
  const branchAcc = data.accounts.find((a) => a.id === 'acc_branch_div')!;
  const branchBal = balancesMap.get('acc_branch_div')!;
  const placement = resolveBalanceSheetSide(branchAcc, branchBal, data.accountGroups);

  assert.equal(placement, 'ASSET');
  assert.equal(getSignedLedgerAmount(branchBal, placement!), 181165);

  const audit = auditBooksZeroDifference(data, { balancesMap, closingStock: 0 });
  assert.equal(audit.trialBalanceDiff, 0);
  assert.equal(audit.balanceSheetDiff, 0);
  assert.equal(audit.isZeroDifference, true);
});

test('Safe AI Merge Suggestions: never clusters statutory GST ledgers while catching genuine spelling duplicates', () => {
  const data = makeCleanErpData();
  data.accounts = [
    ...data.accounts,
    {
      id: 'gst_1',
      code: '7001',
      name: 'Electronic Credit Ledger CGST',
      category: 'ASSET',
      subCategory: 'Duties & Taxes',
      mainGroup: 'Duties & Taxes',
      openingBalance: 15000,
      balanceType: 'DR',
      isSystem: false,
    },
    {
      id: 'gst_2',
      code: '7002',
      name: 'Electronic Cash Ledger CGST',
      category: 'ASSET',
      subCategory: 'Duties & Taxes',
      mainGroup: 'Duties & Taxes',
      openingBalance: 2000,
      balanceType: 'DR',
      isSystem: false,
    },
    {
      id: 'gst_3',
      code: '7003',
      name: 'Electronic Credit Ledger SGST',
      category: 'ASSET',
      subCategory: 'Duties & Taxes',
      mainGroup: 'Duties & Taxes',
      openingBalance: 12000,
      balanceType: 'DR',
      isSystem: false,
    },
    {
      id: 'dup_exp_1',
      code: '7101',
      name: 'Telephone & Internet Charges',
      category: 'EXPENSE',
      subCategory: 'Indirect Expenses',
      mainGroup: 'Indirect Expenses',
      openingBalance: 0,
      balanceType: 'DR',
      isSystem: false,
    },
    {
      id: 'dup_exp_2',
      code: '7102',
      name: 'Telephone & Internet Charge',
      category: 'EXPENSE',
      subCategory: 'Indirect Expenses',
      mainGroup: 'Indirect Expenses',
      openingBalance: 0,
      balanceType: 'DR',
      isSystem: false,
    },
  ];

  assert.equal(hasStatutoryOrNumericConflict('Electronic Credit Ledger CGST', 'Input Tax Credit - CGST'), true);
  assert.equal(hasStatutoryOrNumericConflict('Input Tax Credit - CGST', 'Input Tax Credit - SGST'), true);
  assert.equal(hasStatutoryOrNumericConflict('TDS 194C Payable', 'TDS 194J Payable'), true);

  const report = findDuplicateLedgersAndParties(data);
  const clusteredIds = new Set(
    report.accountClusters.flatMap((c) => [
      c.primaryAccount?.id,
      ...(c.duplicateAccounts || []).map((d) => d.id),
    ])
  );

  assert.equal(clusteredIds.has('gst_1'), false);
  assert.equal(clusteredIds.has('gst_2'), false);
  assert.equal(clusteredIds.has('gst_3'), false);
  assert.equal(clusteredIds.has('acc_itc_cgst'), false);
  assert.equal(clusteredIds.has('acc_itc_sgst'), false);
  assert.equal(clusteredIds.has('dup_exp_1') && clusteredIds.has('dup_exp_2'), true);
});

test('Clean Tally Import: prunes only unused ₹0.00 default template ledgers and keeps used ledgers untouched', () => {
  const data = makeCleanErpData();
  data.accounts.push({
    id: 'acc_hdfc_real',
    code: '6194',
    name: '[6194] HDFC Bank A/c',
    category: 'ASSET',
    subCategory: 'Cash & Bank',
    mainGroup: 'Bank Accounts',
    openingBalance: 50000,
    balanceType: 'DR',
    isSystem: false,
  });
  data.vouchers = [
    {
      id: 'vch_keep_rent',
      voucherNumber: 'PMT-1',
      type: 'PAYMENT',
      date: '2025-05-01',
      narration: 'Rent paid',
      totalAmount: 10000,
      entries: [
        { id: 'e1', accountId: 'acc_rent', accountCode: '5120', accountName: 'Office / Shop Rent Expense', debit: 10000, credit: 0 },
        { id: 'e2', accountId: 'acc_hdfc_real', accountCode: '6194', accountName: '[6194] HDFC Bank A/c', debit: 0, credit: 10000 },
      ],
    },
  ];

  const emptySuggestions = findEmptyDefaultSystemLedgers(data);
  const emptyIds = new Set(emptySuggestions.map((s) => s.account.id));

  assert.equal(emptyIds.has('acc_bank'), true);
  assert.equal(emptyIds.has('acc_rent'), false);
  assert.equal(emptyIds.has('acc_hdfc_real'), false);
  assert.equal(emptyIds.has('acc_debtors'), false);
  assert.equal(emptyIds.has('acc_creditors'), false);
  assert.equal(emptyIds.has('acc_inventory'), false);

  const pruneRes = pruneEmptySystemLedgers(data);
  assert.ok(pruneRes.removedCount > 0);
  const remainingIds = new Set(pruneRes.updatedData.accounts.map((a) => a.id));
  assert.equal(remainingIds.has('acc_bank'), false);
  assert.equal(remainingIds.has('acc_rent'), true);
  assert.equal(remainingIds.has('acc_hdfc_real'), true);
});

test('BRS auto-selects first active bank ledger (including Bank OD A/c) and matches Payment/Receipt/Contra/Journal by ID, normalized name, or group', () => {
  const data = makeCleanErpData();
  data.accountGroups = [
    ...(data.accountGroups || []),
    { id: 'grp_bank_od', code: 'GRP-OD', name: 'Bank OD A/c', category: 'LIABILITY', parentGroupName: 'Loans (Liability)' },
  ];
  data.accounts = [
    ...data.accounts,
    {
      id: 'acc_hdfc_main',
      code: '6194',
      name: '[6194] HDFC Bank A/c',
      category: 'ASSET',
      subCategory: 'Bank Accounts',
      mainGroup: 'Bank Accounts',
      openingBalance: 100000,
      balanceType: 'DR',
      isSystem: false,
    },
    {
      id: 'acc_od_sbi',
      code: '7010',
      name: 'SBI Working Capital',
      category: 'LIABILITY',
      subCategory: 'Loans & Liabilities',
      mainGroup: 'Loans & Liabilities',
      parentGroupId: 'grp_bank_od',
      openingBalance: 25000,
      balanceType: 'CR',
      isSystem: false,
    },
  ];

  // Both asset Bank Accounts and nested Bank OD A/c are recognized
  const banks = data.accounts.filter((a) => isStrictBankLedger(a, data.accountGroups));
  assert.ok(banks.some((b) => b.id === 'acc_hdfc_main'));
  assert.ok(banks.some((b) => b.id === 'acc_od_sbi'));
  assert.equal(isBankLedger(data.accounts.find((a) => a.id === 'acc_bank_chg'), data.accountGroups), false);

  data.vouchers = [
    // 1. Receipt matched by exact ID (+15,000)
    {
      id: 'v_rec',
      voucherNumber: 'REC-1',
      type: 'RECEIPT',
      date: '2025-05-05',
      narration: 'Customer receipt',
      totalAmount: 15000,
      entries: [
        { id: 'e1', accountId: 'acc_hdfc_main', accountCode: '6194', accountName: '[6194] HDFC Bank A/c', debit: 15000, credit: 0 },
        { id: 'e2', accountId: 'acc_debtors', accountCode: '1100', accountName: 'Sundry Debtors', debit: 0, credit: 15000 },
      ],
    },
    // 2. Payment matched by normalized name (staled/missing ID) (-10,812.21)
    {
      id: 'v_pay',
      voucherNumber: 'PAY-1',
      type: 'PAYMENT',
      date: '2025-05-06',
      narration: 'Vendor payment',
      totalAmount: 10812.21,
      entries: [
        { id: 'e3', accountId: 'acc_creditors', accountCode: '2010', accountName: 'Sundry Creditors', debit: 10812.21, credit: 0 },
        { id: 'e4', accountId: 'stale_hdfc_id', accountCode: '6194', accountName: 'HDFC Bank Account', debit: 0, credit: 10812.21 },
      ],
    },
    // 3. Contra matched by exact ID (+5,000)
    {
      id: 'v_cnt',
      voucherNumber: 'CNT-1',
      type: 'CONTRA',
      date: '2025-05-07',
      narration: 'Cash deposit',
      totalAmount: 5000,
      entries: [
        { id: 'e5', accountId: 'acc_hdfc_main', accountCode: '6194', accountName: '[6194] HDFC Bank A/c', debit: 5000, credit: 0 },
        { id: 'e6', accountId: 'acc_cash', accountCode: '1010', accountName: 'Cash in Hand', debit: 0, credit: 5000 },
      ],
    },
    // 4. Journal matched by generic group "Bank Accounts" (-5,000)
    {
      id: 'v_jrn',
      voucherNumber: 'JRN-1',
      type: 'JOURNAL',
      date: '2025-05-08',
      narration: 'Bank charges adjustment',
      totalAmount: 5000,
      entries: [
        { id: 'e7', accountId: 'acc_bank_chg', accountCode: '5140', accountName: 'Bank Charges', debit: 5000, credit: 0 },
        { id: 'e8', accountId: 'unlinked_grp_bank', accountCode: '', accountName: 'Bank Accounts', debit: 0, credit: 5000 },
      ],
    },
  ];

  const idx = buildBankVoucherIndex(data, banks);
  const balMap = calculateAccountBalances(data);
  const preferredId = selectPreferredBankAccount(banks, idx.voucherCountByBankId, balMap);

  assert.equal(preferredId, 'acc_hdfc_main');
  const hdfcVouchers = idx.vouchersByBankId.get('acc_hdfc_main') || [];
  assert.equal(hdfcVouchers.length, 4);
  assert.deepEqual(
    hdfcVouchers.map((v) => v.type),
    ['RECEIPT', 'PAYMENT', 'CONTRA', 'JOURNAL']
  );

  // Opening 1,00,000 + 15,000 - 10,812.21 + 5,000 - 5,000 = 1,04,187.79
  const baseBal = balMap.get('acc_hdfc_main')!;
  const signedBase = baseBal.balanceType === 'DR' ? baseBal.netBalance : -baseBal.netBalance;
  const bookBal = Math.round((signedBase + (idx.fallbackFlowDeltaByBankId.get('acc_hdfc_main') || 0)) * 100) / 100;
  assert.equal(bookBal, 104187.79);
});







