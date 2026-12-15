import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditBooksZeroDifference,
  buildAccountOrPartyLedgerStatement,
  getEffectiveAccountCategory,
  getFinancialSummary,
  getItemClosingStockValue,
  performFinancialYearShift,
  resolveBalanceSheetSide,
} from './accounting';
import { AppData } from '../types';

function makeCleanData(overrides?: Partial<AppData>): AppData {
  return {
    company: {
      id: 'cmp_1',
      name: 'CA Audit Co (FY 2025-26)',
      tagline: '',
      gstin: '27AAAAA0000A1Z5',
      pan: 'AAAAA0000A',
      address: 'Mumbai',
      state: 'Maharashtra',
      stateCode: '27',
      phone: '9999999999',
      email: 'ca@example.com',
      bankName: 'HDFC Bank',
      accountNumber: '1234567890',
      ifscCode: 'HDFC0000001',
      branch: 'Fort',
      upiId: '',
      terms: '',
      financialYearStart: '2025-04-01',
      currency: 'INR',
    },
    accounts: [
      { id: 'acc_cash', code: '1010', name: 'Cash in Hand', category: 'ASSET', subCategory: 'Cash & Bank', mainGroup: 'Cash & Bank Accounts', openingBalance: 50000, balanceType: 'DR', isSystem: true },
      { id: 'acc_bank_hdfc', code: '1020', name: 'HDFC Current Account', category: 'ASSET', subCategory: 'Cash & Bank', mainGroup: 'Cash & Bank Accounts', openingBalance: 100000, balanceType: 'DR', isSystem: true },
      { id: 'acc_debtors', code: '1100', name: 'Sundry Debtors', category: 'ASSET', subCategory: 'Current Assets', mainGroup: 'Sundry Debtors', openingBalance: 0, balanceType: 'DR', isSystem: true },
      { id: 'acc_inventory', code: '1200', name: 'Stock in Hand / Inventory', category: 'ASSET', subCategory: 'Current Assets', mainGroup: 'Current Assets', openingBalance: 10000, balanceType: 'DR', isSystem: true },
      { id: 'acc_itc_cgst', code: '1310', name: 'Input Tax Credit - CGST', category: 'ASSET', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'DR', isSystem: true },
      { id: 'acc_itc_sgst', code: '1320', name: 'Input Tax Credit - SGST', category: 'ASSET', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'DR', isSystem: true },
      { id: 'acc_itc_igst', code: '1330', name: 'Input Tax Credit - IGST', category: 'ASSET', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'DR', isSystem: true },
      { id: 'acc_itc_cess', code: '1340', name: 'Input Tax Credit - Cess', category: 'ASSET', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'DR', isSystem: true },
      { id: 'acc_creditors', code: '2010', name: 'Sundry Creditors', category: 'LIABILITY', subCategory: 'Current Liabilities', mainGroup: 'Sundry Creditors', openingBalance: 0, balanceType: 'CR', isSystem: true },
      { id: 'acc_gst_cgst', code: '2110', name: 'Output GST Payable - CGST', category: 'LIABILITY', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'CR', isSystem: true },
      { id: 'acc_gst_sgst', code: '2120', name: 'Output GST Payable - SGST', category: 'LIABILITY', subCategory: 'Duties & Taxes', mainGroup: 'Duties & Taxes', openingBalance: 0, balanceType: 'CR', isSystem: true },
      { id: 'acc_capital', code: '3010', name: 'Owner Capital Account', category: 'EQUITY', subCategory: 'Capital', mainGroup: 'Capital Account', openingBalance: 160000, balanceType: 'CR', isSystem: true },
      { id: 'acc_retained_earnings', code: '3020', name: 'Retained Earnings', category: 'EQUITY', subCategory: 'Reserve & Surplus', mainGroup: 'Reserves & Surplus', openingBalance: 0, balanceType: 'CR', isSystem: true },
      { id: 'acc_sales', code: '4010', name: 'Sales Account', category: 'REVENUE', subCategory: 'Direct Revenue', mainGroup: 'Direct Incomes', openingBalance: 0, balanceType: 'CR', isSystem: true },
      { id: 'acc_cogs', code: '5010', name: 'Purchase Account (COGS)', category: 'EXPENSE', subCategory: 'Direct Expenses', mainGroup: 'Direct Expenses', openingBalance: 0, balanceType: 'DR', isSystem: true },
      { id: 'acc_salary', code: '5110', name: 'Salaries & Wages', category: 'EXPENSE', subCategory: 'Indirect Expenses', mainGroup: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: true },
    ],
    accountGroups: [
      { id: 'grp_duties', code: 'GRP-201', name: 'Duties & Taxes', category: 'LIABILITY', nature: 'LIABILITY' },
    ],
    items: [
      {
        id: 'itm_1',
        code: 'P-1',
        name: 'Steel Valve',
        description: '',
        hsnSacCode: '8481',
        unit: 'PCS',
        purchasePrice: 500,
        salesPrice: 1000,
        taxRate: 18,
        openingStock: 20,
        openingStockValue: 10000,
        currentStock: 30, // 20 opening + 20 purchased - 10 sold = 30 * 500 = 15000 closing stock
        minStockLevel: 2,
        category: 'Valves',
      },
    ],
    parties: [
      {
        id: 'pty_c1',
        code: 'C01',
        name: 'Metro Traders',
        type: 'CUSTOMER',
        gstin: '',
        pan: '',
        address: 'Mumbai',
        state: 'Maharashtra',
        stateCode: '27',
        phone: '9888888888',
        email: '',
        creditLimit: 0,
        openingBalance: 0,
        balanceType: 'DR',
      },
      {
        id: 'pty_v1',
        code: 'V01',
        name: 'Apex Steel Supply',
        type: 'VENDOR',
        gstin: '',
        pan: '',
        address: 'Pune',
        state: 'Maharashtra',
        stateCode: '27',
        phone: '9777777777',
        email: '',
        creditLimit: 0,
        openingBalance: 0,
        balanceType: 'CR',
      },
    ],
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
    purchaseOrders: [],
    bankStatements: [],
    budgets: [],
    auditLogs: [],
    securityPin: null,
    pinRequired: false,
    ...overrides,
  };
}

test('ITC ledgers classify strictly as ASSET (Current Assets) with zero Balance Sheet diff', () => {
  const data = makeCleanData({
    purchaseInvoices: [
      {
        id: 'pb_1',
        billNumber: 'PB/25/01',
        supplierInvoiceNo: 'SUP/01',
        date: '2025-05-10',
        dueDate: '2025-06-10',
        partyId: 'pty_v1',
        partyName: 'Apex Steel Supply',
        partyState: 'Maharashtra',
        isInterState: false,
        items: [
          {
            id: 'l1',
            itemId: 'itm_1',
            itemName: 'Steel Valve',
            hsnSacCode: '8481',
            quantity: 20,
            unit: 'PCS',
            rate: 500,
            discountPercent: 0,
            taxRate: 18,
            taxAmount: 1800,
            totalAmount: 11800,
          },
        ],
        subtotal: 10000,
        cgstAmount: 900,
        sgstAmount: 900,
        igstAmount: 0,
        totalTax: 1800,
        grandTotal: 11800,
        amountPaid: 0,
        status: 'UNPAID',
      },
    ],
  });

  for (const id of ['acc_itc_cgst', 'acc_itc_sgst', 'acc_itc_igst', 'acc_itc_cess']) {
    const acc = data.accounts.find(a => a.id === id)!;
    assert.equal(getEffectiveAccountCategory(acc, data.accountGroups), 'ASSET');
    assert.equal(resolveBalanceSheetSide(acc, undefined, data.accountGroups), 'ASSET');
  }

  const audit = auditBooksZeroDifference(data);
  assert.equal(audit.trialBalanceDiff, 0);
  assert.equal(audit.balanceSheetDiff, 0);
});

test('performFinancialYearShift resets Nominal accounts, transfers Net Profit to Retained Earnings, updates Opening Stock, and balances new FY at 0.00 diff', () => {
  const data = makeCleanData({
    purchaseInvoices: [
      {
        id: 'pb_1',
        billNumber: 'PB/25/01',
        supplierInvoiceNo: 'SUP/01',
        date: '2025-05-10',
        dueDate: '2025-06-10',
        partyId: 'pty_v1',
        partyName: 'Apex Steel Supply',
        partyState: 'Maharashtra',
        isInterState: false,
        items: [
          {
            id: 'l1',
            itemId: 'itm_1',
            itemName: 'Steel Valve',
            hsnSacCode: '8481',
            quantity: 20,
            unit: 'PCS',
            rate: 500,
            discountPercent: 0,
            taxRate: 18,
            taxAmount: 1800,
            totalAmount: 11800,
          },
        ],
        subtotal: 10000,
        cgstAmount: 900,
        sgstAmount: 900,
        igstAmount: 0,
        totalTax: 1800,
        grandTotal: 11800,
        amountPaid: 11800,
        paymentMode: 'BANK',
        paymentAccountId: 'acc_bank_hdfc',
        status: 'PAID',
      },
    ],
    invoices: [
      {
        id: 'inv_1',
        invoiceNumber: 'INV/25/01',
        date: '2025-06-12',
        dueDate: '2025-07-12',
        invoiceType: 'TAX_INVOICE',
        partyId: 'pty_c1',
        partyName: 'Metro Traders',
        partyGstin: '',
        partyAddress: 'Mumbai',
        partyState: 'Maharashtra',
        placeOfSupply: 'Maharashtra',
        isInterState: false,
        items: [
          {
            id: 's1',
            itemId: 'itm_1',
            itemName: 'Steel Valve',
            hsnSacCode: '8481',
            quantity: 10,
            unit: 'PCS',
            rate: 1000,
            discountPercent: 0,
            taxRate: 18,
            taxAmount: 1800,
            totalAmount: 11800,
          },
        ],
        subtotal: 10000,
        totalDiscount: 0,
        cgstAmount: 900,
        sgstAmount: 900,
        igstAmount: 0,
        totalTax: 1800,
        roundOff: 0,
        grandTotal: 11800,
        amountPaid: 5000,
        paymentMode: 'UPI',
        paymentAccountId: 'acc_bank_hdfc',
        status: 'PARTIAL',
      },
    ],
    vouchers: [
      {
        id: 'vch_sal',
        voucherNumber: 'PMT-01',
        date: '2025-06-30',
        type: 'PAYMENT',
        partyName: 'Staff',
        totalAmount: 2000,
        paymentMode: 'CASH',
        narration: 'Staff salary paid',
        entries: [
          { id: 'e1', accountId: 'acc_salary', accountCode: '5110', accountName: 'Salaries & Wages', debit: 2000, credit: 0 },
          { id: 'e2', accountId: 'acc_cash', accountCode: '1010', accountName: 'Cash in Hand', debit: 0, credit: 2000 },
        ],
      },
    ],
  });

  // Year 1 Profit check:
  // Revenue = 10000, Closing Stock = 15000 => Credit side = 25000
  // Purchases = 10000, Salary = 2000, Opening Stock = 10000 => Debit side = 22000
  // Net Profit = 3000
  const y1Summary = getFinancialSummary(data);
  assert.equal(y1Summary.netProfit, 3000);
  const y1Audit = auditBooksZeroDifference(data);
  assert.equal(y1Audit.trialBalanceDiff, 0);
  assert.equal(y1Audit.balanceSheetDiff, 0);

  const shifted = performFinancialYearShift(data, '2026-04-01');
  const byId = new Map(shifted.newAccounts.map(a => [a.id, a]));

  // Nominal accounts MUST reset to 0 opening balance
  assert.equal(byId.get('acc_sales')?.openingBalance, 0);
  assert.equal(byId.get('acc_cogs')?.openingBalance, 0);
  assert.equal(byId.get('acc_salary')?.openingBalance, 0);

  // Real accounts MUST carry forward closing balances (including ITC as Asset DR, Opening Stock = 15000 DR)
  assert.equal(byId.get('acc_cash')?.openingBalance, 48000);
  assert.equal(byId.get('acc_bank_hdfc')?.openingBalance, 93200);
  assert.equal(byId.get('acc_debtors')?.openingBalance, 6800);
  assert.equal(byId.get('acc_inventory')?.openingBalance, 15000);
  assert.equal(byId.get('acc_itc_cgst')?.openingBalance, 900);
  assert.equal(byId.get('acc_itc_sgst')?.openingBalance, 900);
  assert.equal(byId.get('acc_gst_cgst')?.openingBalance, 900);
  assert.equal(byId.get('acc_gst_sgst')?.openingBalance, 900);

  // Net Profit (3000 CR) MUST be transferred into Retained Earnings
  assert.equal(byId.get('acc_retained_earnings')?.openingBalance, 3000);
  assert.equal(byId.get('acc_retained_earnings')?.balanceType, 'CR');

  // New FY Opening Trial Balance & Balance Sheet MUST tally with ₹0.00 diff!
  const y2Data: AppData = {
    ...data,
    company: shifted.newCompany,
    accounts: shifted.newAccounts,
    parties: shifted.newParties,
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
  };
  const y2Audit = auditBooksZeroDifference(y2Data);
  assert.equal(y2Audit.openingDiff, 0);
  assert.equal(y2Audit.trialBalanceDiff, 0);
  assert.equal(y2Audit.balanceSheetDiff, 0);
});

test('getFinancialSummary does not treat Customer Advance Receipt (acc_debtors CR balance) as Receivable', () => {
  const data = makeCleanData({
    vouchers: [
      {
        id: 'vch_adv',
        voucherNumber: 'REC-ADV-01',
        date: '2025-06-01',
        type: 'RECEIPT',
        partyId: 'pty_c1',
        partyName: 'Metro Traders',
        totalAmount: 25000,
        paymentMode: 'BANK_TRANSFER',
        narration: 'Advance received from Metro Traders',
        entries: [
          { id: 'e1', accountId: 'acc_bank_hdfc', accountCode: '1020', accountName: 'HDFC Current Account', debit: 25000, credit: 0 },
          { id: 'e2', accountId: 'acc_debtors', accountCode: '1100', accountName: 'Sundry Debtors', debit: 0, credit: 25000 },
        ],
      },
    ],
  });

  const summary = getFinancialSummary(data);
  assert.equal(summary.totalReceivables, 0);
});

test('getItemClosingStockValue returns 0 for service items and buildAccountOrPartyLedgerStatement shows exact resolved Bank/Cash ledger name', () => {
  const data = makeCleanData({
    items: [
      {
        id: 'itm_svc',
        code: 'SV-1',
        name: 'Installation & Testing Charges',
        description: '',
        hsnSacCode: '998719',
        unit: 'PCS',
        purchasePrice: 500,
        salesPrice: 1200,
        taxRate: 18,
        openingStock: 0,
        currentStock: -4,
        minStockLevel: 0,
        category: 'Services',
      },
    ],
    invoices: [
      {
        id: 'inv_hdfc',
        invoiceNumber: 'INV/25/99',
        date: '2025-07-01',
        dueDate: '2025-07-01',
        invoiceType: 'TAX_INVOICE',
        partyId: 'pty_c1',
        partyName: 'Metro Traders',
        partyGstin: '',
        partyAddress: 'Mumbai',
        partyState: 'Maharashtra',
        placeOfSupply: 'Maharashtra',
        isInterState: false,
        items: [],
        subtotal: 5000,
        totalDiscount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalTax: 0,
        roundOff: 0,
        grandTotal: 5000,
        amountPaid: 5000,
        paymentMode: 'UPI',
        paymentAccountId: 'acc_bank_hdfc',
        status: 'PAID',
      },
    ],
    purchaseInvoices: [
      {
        id: 'pb_cash',
        billNumber: 'PB/25/99',
        supplierInvoiceNo: 'SUP/99',
        date: '2025-07-02',
        dueDate: '2025-07-02',
        partyId: 'pty_v1',
        partyName: 'Apex Steel Supply',
        partyState: 'Maharashtra',
        isInterState: false,
        items: [],
        subtotal: 2000,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalTax: 0,
        grandTotal: 2000,
        amountPaid: 2000,
        paymentMode: 'CASH',
        paymentAccountId: 'acc_cash',
        status: 'PAID',
      },
    ],
  });

  assert.equal(getItemClosingStockValue(data.items[0], data), 0);

  const custStmt = buildAccountOrPartyLedgerStatement(data, {
    partyOrAccountId: 'pty_c1',
    preferredKind: 'PARTY',
  });
  const custPayRow = custStmt.rows.find(r => r.id === 'inv_pay_inv_hdfc');
  assert.ok(custPayRow);
  assert.equal(custPayRow.opposingLedger, 'By HDFC Current Account');
  assert.equal(custPayRow.opposingLedger.includes('Cash/Bank Account'), false);

  const venStmt = buildAccountOrPartyLedgerStatement(data, {
    partyOrAccountId: 'pty_v1',
    preferredKind: 'PARTY',
  });
  const venPayRow = venStmt.rows.find(r => r.id === 'pur_pay_pb_cash');
  assert.ok(venPayRow);
  assert.equal(venPayRow.opposingLedger, 'To Cash in Hand');
  assert.equal(venPayRow.opposingLedger.includes('Cash/Bank Account'), false);
});
