import test from 'node:test';
import assert from 'node:assert/strict';
import { AppData } from '../types';
import { initialSampleData } from '../data/sampleData';
import { createDefaultChartOfAccounts } from './storage';
import { filterAppDataByFinancialYear } from './fiscalYear';
import { calculateCashFlowStatement, buildCashFlowExcelWorkbook } from './cashFlow';

function makeBaseData(overrides: Partial<AppData['company']>): AppData {
  const base: AppData = JSON.parse(JSON.stringify(initialSampleData));
  return {
    ...base,
    company: {
      ...base.company,
      ...overrides,
    },
    parties: [],
    items: [],
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
    budgets: [],
    bankStatements: [],
  };
}

function createCashFlowFixture(): AppData {
  const accounts = createDefaultChartOfAccounts().map((acc) => {
    if (acc.id === 'acc_cash') return { ...acc, openingBalance: 50000, balanceType: 'DR' as const };
    if (acc.id === 'acc_bank') return { ...acc, openingBalance: 200000, balanceType: 'DR' as const };
    if (acc.id === 'acc_capital') return { ...acc, openingBalance: 350000, balanceType: 'CR' as const };
    if (acc.id === 'acc_inventory') return { ...acc, openingBalance: 100000, balanceType: 'DR' as const };
    if (acc.id === 'acc_machinery') return { ...acc, openingBalance: 100000, balanceType: 'DR' as const };
    return { ...acc, openingBalance: 0 };
  });

  // Add Loan, Loan Interest, and Income Tax ledgers
  accounts.push(
    {
      id: 'acc_term_loan',
      code: '2510',
      name: 'HDFC Term Loan (Secured)',
      category: 'LIABILITY',
      subCategory: 'Loans (Liability)',
      mainGroup: 'Secured Loans',
      openingBalance: 100000,
      balanceType: 'CR',
    },
    {
      id: 'acc_loan_interest',
      code: '5420',
      name: 'Interest on Term Loan',
      category: 'EXPENSE',
      subCategory: 'Indirect Expenses',
      mainGroup: 'Indirect Expenses',
      openingBalance: 0,
      balanceType: 'DR',
    },
    {
      id: 'acc_income_tax',
      code: '5430',
      name: 'Income Tax Expense',
      category: 'EXPENSE',
      subCategory: 'Indirect Expenses',
      mainGroup: 'Indirect Expenses',
      openingBalance: 0,
      balanceType: 'DR',
    }
  );
  // Check Opening Trial Balance balance:
  // DR = Cash 50k + Bank 200k + Inv 100k + Machinery 100k = 450k
  // CR = Capital 350k + Loan 100k = 450k. Balanced!

  const data = makeBaseData({
    name: 'Narmada Agro Industries Pvt Ltd',
    gstin: '23AABCU9603R1ZM',
    pan: 'AABCU9603R',
    address: 'Indore',
    state: 'Madhya Pradesh',
    stateCode: '23',
    phone: '9826000001',
    email: 'accounts@narmada.in',
    financialYearStart: '2026-04-01',
    currency: 'INR',
  });

  data.accounts = accounts;
  data.parties = [
    {
      id: 'pty_cust',
      code: 'P001',
      name: 'Kisan Traders',
      type: 'CUSTOMER',
      gstin: '23AAACT2727Q1ZW',
      pan: 'AAACT2727Q',
      email: 'kisan@example.in',
      phone: '9826000010',
      address: 'Indore',
      state: 'Madhya Pradesh',
      stateCode: '23',
      creditLimit: 0,
      openingBalance: 0,
      balanceType: 'DR',
    },
    {
      id: 'pty_supp',
      code: 'P002',
      name: 'Malwa Suppliers',
      type: 'VENDOR',
      gstin: '23AAACR5055K1Z5',
      pan: 'AAACR5055K',
      email: 'malwa@example.in',
      phone: '9826000020',
      address: 'Ujjain',
      state: 'Madhya Pradesh',
      stateCode: '23',
      creditLimit: 0,
      openingBalance: 0,
      balanceType: 'CR',
    },
  ];
  data.items = [
    {
      id: 'itm_1',
      code: 'SKU-1',
      name: 'Grain Bag 50Kg',
      description: 'Agricultural grain bag',
      unit: 'BAG',
      hsnSacCode: '1001',
      taxRate: 0,
      purchasePrice: 1000,
      salesPrice: 1500,
      openingStock: 100,
      openingStockValue: 100000,
      currentStock: 130,
      minStockLevel: 10,
      category: 'Goods',
    },
  ];
  data.invoices = [
    {
      id: 'inv_1',
      invoiceNumber: 'NAI/001',
      date: '2026-05-10',
      dueDate: '2026-06-10',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_cust',
      partyName: 'Kisan Traders',
      partyGstin: '23AAACT2727Q1ZW',
      partyAddress: 'Indore',
      partyState: 'Madhya Pradesh',
      placeOfSupply: '23-Madhya Pradesh',
      isInterState: false,
      items: [
        {
          id: 'ii_1',
          itemId: 'itm_1',
          itemName: 'Grain Bag 50Kg',
          hsnSacCode: '1001',
          unit: 'BAG',
          quantity: 30,
          rate: 1500,
          discountPercent: 0,
          taxRate: 0,
          taxAmount: 0,
          totalAmount: 45000,
        },
      ],
      subtotal: 45000,
      totalDiscount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      totalTax: 0,
      roundOff: 0,
      grandTotal: 45000,
      paymentMode: 'CREDIT',
      status: 'UNPAID',
      amountPaid: 30000,
    },
  ];
  data.purchaseInvoices = [
    {
      id: 'pur_1',
      billNumber: 'PB/001',
      supplierInvoiceNo: 'SUP/001',
      date: '2026-05-05',
      dueDate: '2026-06-05',
      partyId: 'pty_supp',
      partyName: 'Malwa Suppliers',
      partyGstin: '23AAACR5055K1Z5',
      isInterState: false,
      items: [
        {
          id: 'pi_1',
          itemId: 'itm_1',
          itemName: 'Grain Bag 50Kg',
          hsnSacCode: '1001',
          unit: 'BAG',
          quantity: 60,
          rate: 1000,
          discountPercent: 0,
          taxRate: 0,
          taxAmount: 0,
          totalAmount: 60000,
        },
      ],
      subtotal: 60000,
      totalDiscount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      totalTax: 0,
      grandTotal: 60000,
      paymentMode: 'CREDIT',
      status: 'PARTIAL',
      amountPaid: 40000,
    },
  ];
  data.vouchers = [
    // 1. Receipt from Customer: +30,000 into Bank
    {
      id: 'v_rcp_cust',
      voucherNumber: 'RCP/001',
      type: 'RECEIPT',
      date: '2026-05-15',
      partyId: 'pty_cust',
      partyName: 'Kisan Traders',
      referenceNo: 'NAI/001',
      linkedInvoiceId: 'inv_1',
      totalAmount: 30000,
      entries: [
        { id: 'e1', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 30000, credit: 0 },
        { id: 'e2', accountId: 'acc_debtors', accountCode: '1100', accountName: 'Sundry Debtors', debit: 0, credit: 30000 },
      ],
      narration: 'Received from Kisan Traders',
    },
    // 2. Payment to Supplier: -40,000 from Bank
    {
      id: 'v_pay_supp',
      voucherNumber: 'PAY/001',
      type: 'PAYMENT',
      date: '2026-05-16',
      partyId: 'pty_supp',
      partyName: 'Malwa Suppliers',
      referenceNo: 'PB/001',
      linkedPurchaseId: 'pur_1',
      totalAmount: 40000,
      entries: [
        { id: 'e3', accountId: 'acc_creditors', accountCode: '2100', accountName: 'Sundry Creditors', debit: 40000, credit: 0 },
        { id: 'e4', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 0, credit: 40000 },
      ],
      narration: 'Paid to Malwa Suppliers',
    },
    // 3. Purchase of Fixed Asset: -80,000 from Bank (Investing Outflow)
    {
      id: 'v_pay_fa',
      voucherNumber: 'PAY/002',
      type: 'PAYMENT',
      date: '2026-06-01',
      totalAmount: 80000,
      entries: [
        { id: 'e5', accountId: 'acc_machinery', accountCode: '1530', accountName: 'Plant & Machinery', debit: 80000, credit: 0 },
        { id: 'e6', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 0, credit: 80000 },
      ],
      narration: 'New machine purchased',
    },
    // 4. Depreciation JV: 15,000 (Non-cash add-back)
    {
      id: 'v_jv_dep',
      voucherNumber: 'JV/001',
      type: 'JOURNAL',
      date: '2026-06-30',
      totalAmount: 15000,
      entries: [
        { id: 'e7', accountId: 'acc_depreciation', accountCode: '5410', accountName: 'Depreciation Expense', debit: 15000, credit: 0 },
        { id: 'e8', accountId: 'acc_machinery', accountCode: '1530', accountName: 'Plant & Machinery', debit: 0, credit: 15000 },
      ],
      narration: 'Depreciation on machinery',
    },
    // 5. Term Loan Proceeds: +100,000 into Bank (Financing Inflow)
    {
      id: 'v_rcp_loan',
      voucherNumber: 'RCP/002',
      type: 'RECEIPT',
      date: '2026-07-01',
      totalAmount: 100000,
      entries: [
        { id: 'e9', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 100000, credit: 0 },
        { id: 'e10', accountId: 'acc_term_loan', accountCode: '2510', accountName: 'HDFC Term Loan', debit: 0, credit: 100000 },
      ],
      narration: 'Loan disbursed',
    },
    // 6. Capital Introduced: +50,000 into Cash (Financing Inflow)
    {
      id: 'v_rcp_cap',
      voucherNumber: 'RCP/003',
      type: 'RECEIPT',
      date: '2026-07-05',
      totalAmount: 50000,
      entries: [
        { id: 'e11', accountId: 'acc_cash', accountCode: '1010', accountName: 'Cash in Hand', debit: 50000, credit: 0 },
        { id: 'e12', accountId: 'acc_capital', accountCode: '3010', accountName: 'Owner Capital', debit: 0, credit: 50000 },
      ],
      narration: 'Fresh equity capital',
    },
    // 7. Loan Interest Paid: -12,000 from Bank (Financing Outflow + added back in Operating)
    {
      id: 'v_pay_int',
      voucherNumber: 'PAY/003',
      type: 'PAYMENT',
      date: '2026-08-01',
      totalAmount: 12000,
      entries: [
        { id: 'e13', accountId: 'acc_loan_interest', accountCode: '5420', accountName: 'Interest on Term Loan', debit: 12000, credit: 0 },
        { id: 'e14', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 0, credit: 12000 },
      ],
      narration: 'Interest paid on term loan',
    },
    // 8. Income Tax Paid: -5,000 from Bank (Direct Taxes Paid in Operating)
    {
      id: 'v_pay_tax',
      voucherNumber: 'PAY/004',
      type: 'PAYMENT',
      date: '2026-08-15',
      totalAmount: 5000,
      entries: [
        { id: 'e15', accountId: 'acc_income_tax', accountCode: '5430', accountName: 'Income Tax Expense', debit: 5000, credit: 0 },
        { id: 'e16', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 0, credit: 5000 },
      ],
      narration: 'Advance income tax paid',
    },
    // 9. Contra transfer Cash -> Bank 20,000 (Zero effect on total Cash & Bank)
    {
      id: 'v_ctr_1',
      voucherNumber: 'CTR/001',
      type: 'CONTRA',
      date: '2026-08-20',
      totalAmount: 20000,
      entries: [
        { id: 'e17', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 20000, credit: 0 },
        { id: 'e18', accountId: 'acc_cash', accountCode: '1010', accountName: 'Cash in Hand', debit: 0, credit: 20000 },
      ],
      narration: 'Cash deposited to bank',
    },
  ];

  return data;
}

test('calculateCashFlowStatement computes AS-3 3-activity flows and reconciles 100% with Balance Sheet Closing Cash & Bank', () => {
  const raw = createCashFlowFixture();
  const filtered = filterAppDataByFinancialYear(raw, '2026-04-01');
  const cf = calculateCashFlowStatement(filtered);

  assert.equal(cf.indirect.netProfitAfterTax, -17000);
  assert.equal(cf.indirect.netProfitBeforeTax, -12000);
  assert.equal(cf.indirect.operatingProfitBeforeWC, 15000);
  assert.equal(cf.indirect.cashGeneratedFromOperations, -10000);
  assert.equal(cf.indirect.directTaxesPaid, -5000);
  assert.equal(cf.indirect.netCashFromOperating, -15000);

  assert.equal(cf.direct.cashReceiptsFromCustomers, 30000);
  assert.equal(cf.direct.cashPaidToSuppliersAndExpenses, -40000);
  assert.equal(cf.direct.netCashFromOperating, -15000);
  assert.equal(cf.direct.nonCashReclassAdjustment, 0);

  assert.equal(cf.investing.capexOutflow, -80000);
  assert.equal(cf.investing.netCashFromInvesting, -80000);

  assert.equal(cf.financing.capitalIntroduced, 50000);
  assert.equal(cf.financing.loanProceeds, 100000);
  assert.equal(cf.financing.financeCostsPaid, -12000);
  assert.equal(cf.financing.netCashFromFinancing, 138000);

  assert.equal(cf.reconciliation.openingCashAndBank, 250000);
  assert.equal(cf.reconciliation.netChangeInCash, 43000);
  assert.equal(cf.reconciliation.closingCashInHand, 80000);
  assert.equal(cf.reconciliation.closingBankBalances, 213000);
  assert.equal(cf.reconciliation.closingCashAndBank, 293000);
  assert.equal(cf.reconciliation.balanceSheetCashAndBank, 293000);
  assert.equal(cf.reconciliation.variance, 0);
  assert.equal(cf.reconciliation.bsVariance, 0);
  assert.equal(cf.reconciliation.isReconciledWithBalanceSheet, true);
  assert.equal(cf.reconciliation.contraVolume, 20000);

  const wb = buildCashFlowExcelWorkbook(cf, filtered.company, 'FY 2026-27', '2026-08-31 12:00:00');
  assert.deepEqual(wb.SheetNames, [
    'Cash_Flow_Indirect_AS3',
    'Cash_Flow_Direct_Summary',
    'Cash_Bank_Reconciliation',
  ]);
});

test('calculateCashFlowStatement handles fixed asset disposal with profit, loan repayment, and drawings', () => {
  const accounts = createDefaultChartOfAccounts().map((acc) => {
    if (acc.id === 'acc_bank') return { ...acc, openingBalance: 300000, balanceType: 'DR' as const };
    if (acc.id === 'acc_machinery') return { ...acc, openingBalance: 200000, balanceType: 'DR' as const };
    if (acc.id === 'acc_capital') return { ...acc, openingBalance: 400000, balanceType: 'CR' as const };
    if (acc.id === 'acc_unsecured_loan') return { ...acc, openingBalance: 100000, balanceType: 'CR' as const };
    return { ...acc, openingBalance: 0 };
  });
  accounts.push({
    id: 'acc_profit_on_sale',
    code: '4490',
    name: 'Profit on Sale of Machinery',
    category: 'REVENUE',
    subCategory: 'Indirect Income',
    mainGroup: 'Indirect Incomes',
    openingBalance: 0,
    balanceType: 'CR',
  });

  const data = makeBaseData({
    name: 'Vindhya Infra',
    gstin: '',
    pan: 'AABCV1234R',
    address: 'Bhopal',
    state: 'Madhya Pradesh',
    stateCode: '23',
    phone: '',
    email: '',
    financialYearStart: '2026-04-01',
    currency: 'INR',
  });
  data.accounts = accounts;
  data.vouchers = [
    {
      id: 'v_sale_fa',
      voucherNumber: 'RCP/101',
      type: 'RECEIPT',
      date: '2026-06-10',
      totalAmount: 70000,
      entries: [
        { id: 's1', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 70000, credit: 0 },
        { id: 's2', accountId: 'acc_machinery', accountCode: '1530', accountName: 'Plant, Machinery & Tools', debit: 0, credit: 50000 },
        { id: 's3', accountId: 'acc_profit_on_sale', accountCode: '4490', accountName: 'Profit on Sale of Machinery', debit: 0, credit: 20000 },
      ],
      narration: 'Sold old machine at profit',
    },
    {
      id: 'v_repay',
      voucherNumber: 'PAY/101',
      type: 'PAYMENT',
      date: '2026-06-15',
      totalAmount: 40000,
      entries: [
        { id: 'l1', accountId: 'acc_unsecured_loan', accountCode: '2400', accountName: 'Loans & Borrowings', debit: 40000, credit: 0 },
        { id: 'l2', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 0, credit: 40000 },
      ],
      narration: 'Repaid loan installment',
    },
    {
      id: 'v_draw',
      voucherNumber: 'PAY/102',
      type: 'PAYMENT',
      date: '2026-06-20',
      totalAmount: 25000,
      entries: [
        { id: 'd1', accountId: 'acc_drawings', accountCode: '3030', accountName: 'Owner Drawings', debit: 25000, credit: 0 },
        { id: 'd2', accountId: 'acc_bank', accountCode: '1020', accountName: 'Bank Account', debit: 0, credit: 25000 },
      ],
      narration: 'Owner cash withdrawal',
    },
  ];

  const cf = calculateCashFlowStatement(data);
  assert.equal(cf.indirect.netProfitBeforeTax, 20000);
  assert.equal(cf.indirect.operatingProfitBeforeWC, 0);
  assert.equal(cf.indirect.netCashFromOperating, 0);
  assert.equal(cf.investing.assetAndInvestmentSalesInflow, 70000);
  assert.equal(cf.investing.netCashFromInvesting, 70000);
  assert.equal(cf.financing.drawingsAndDividends, -25000);
  assert.equal(cf.financing.loanRepayments, -40000);
  assert.equal(cf.financing.netCashFromFinancing, -65000);
  assert.equal(cf.reconciliation.netChangeInCash, 5000);
  assert.equal(cf.reconciliation.closingCashAndBank, 305000);
  assert.equal(cf.reconciliation.balanceSheetCashAndBank, 305000);
  assert.equal(cf.reconciliation.isReconciledWithBalanceSheet, true);
});
