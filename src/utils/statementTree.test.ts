import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateAccountBalances, mergeAccountsWithBalancesMap } from './accounting';
import {
  buildPrimaryGroupHierarchy,
  buildSubGroupHierarchy,
  computePartyTreeSummaries,
  round2,
} from './statementTree';
import type { AppData } from '../types';

function makeHierarchySampleData(): AppData {
  return {
    company: {
      id: 'cmp_tree',
      name: 'HisabVeda Infotech',
      tagline: 'Audit Test',
      address: 'Bhopal',
      gstin: '23AABCH1234F1Z5',
      pan: 'AABCH1234F',
      state: 'Madhya Pradesh',
      stateCode: '23',
      phone: '+91 8109955303',
      email: 'support@hisabveda.com',
      bankName: 'HDFC Bank',
      accountNumber: '50200012345678',
      ifscCode: 'HDFC0000001',
      branch: 'Bhopal',
      upiId: '',
      terms: '',
      financialYearStart: '2026-04-01',
      currency: 'INR',
    },
    accounts: [
      {
        id: 'acc_debtors',
        code: '1100',
        name: 'Sundry Debtors',
        category: 'ASSET',
        subCategory: 'Sundry Debtors',
        mainGroup: 'Sundry Debtors',
        openingBalance: 10000,
        balanceType: 'DR',
      },
      {
        id: 'acc_creditors',
        code: '2100',
        name: 'Sundry Creditors',
        category: 'LIABILITY',
        subCategory: 'Sundry Creditors',
        mainGroup: 'Sundry Creditors',
        openingBalance: 5000,
        balanceType: 'CR',
      },
      {
        id: 'acc_bank_main',
        code: '1020',
        name: 'HDFC Current Account',
        category: 'ASSET',
        subCategory: 'Bank Accounts',
        mainGroup: 'Bank Accounts',
        openingBalance: 50000,
        balanceType: 'DR',
      },
      {
        id: 'acc_bank_sub',
        code: '1021',
        name: 'HDFC OD Escrow Sub-Ledger',
        category: 'ASSET',
        subCategory: 'Bank Accounts',
        mainGroup: 'Bank Accounts',
        parentGroupId: 'acc_bank_main',
        openingBalance: 12000,
        balanceType: 'DR',
      },
      {
        id: 'acc_sales',
        code: '4001',
        name: 'Sales Account',
        category: 'REVENUE',
        subCategory: 'Sales Accounts',
        mainGroup: 'Direct Incomes',
        openingBalance: 0,
        balanceType: 'CR',
      },
    ],
    accountGroups: [
      {
        id: 'grp_ca',
        code: 'G-CA',
        name: 'Current Assets',
        category: 'ASSET',
        nature: 'ASSET',
        isSystem: true,
      },
      {
        id: 'grp_debtors',
        code: 'G-SD',
        name: 'Sundry Debtors',
        category: 'ASSET',
        nature: 'ASSET',
        parentGroupId: 'grp_ca',
        parentGroupName: 'Current Assets',
        isSystem: true,
      },
      {
        id: 'grp_bank',
        code: 'G-BK',
        name: 'Bank Accounts',
        category: 'ASSET',
        nature: 'ASSET',
        parentGroupId: 'grp_ca',
        parentGroupName: 'Current Assets',
        isSystem: true,
      },
      {
        id: 'grp_cl',
        code: 'G-CL',
        name: 'Current Liabilities',
        category: 'LIABILITY',
        nature: 'LIABILITY',
        isSystem: true,
      },
      {
        id: 'grp_creditors',
        code: 'G-SC',
        name: 'Sundry Creditors',
        category: 'LIABILITY',
        nature: 'LIABILITY',
        parentGroupId: 'grp_cl',
        parentGroupName: 'Current Liabilities',
        isSystem: true,
      },
    ],
    parties: [
      {
        id: 'pty_c1',
        code: 'C001',
        name: 'Alpha Traders',
        type: 'CUSTOMER',
        gstin: '',
        pan: '',
        email: '',
        phone: '9800000001',
        address: 'Indore',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 0,
        openingBalance: 10000,
        balanceType: 'DR',
      },
      {
        id: 'pty_v1',
        code: 'V001',
        name: 'Beta Suppliers',
        type: 'VENDOR',
        gstin: '',
        pan: '',
        email: '',
        phone: '9800000002',
        address: 'Bhopal',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 0,
        openingBalance: 5000,
        balanceType: 'CR',
      },
    ],
    items: [],
    invoices: [
      {
        id: 'inv_1',
        invoiceNumber: 'INV-001',
        date: '2026-05-01',
        dueDate: '2026-05-15',
        invoiceType: 'TAX_INVOICE',
        partyId: 'pty_c1',
        partyName: 'Alpha Traders',
        partyGstin: '',
        partyAddress: 'Indore',
        partyState: 'Madhya Pradesh',
        placeOfSupply: 'Madhya Pradesh',
        isInterState: false,
        items: [],
        subtotal: 20000,
        totalDiscount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalTax: 0,
        roundOff: 0,
        grandTotal: 20000,
        amountPaid: 5000,
        status: 'PARTIAL',
      },
    ],
    purchaseInvoices: [
      {
        id: 'pur_1',
        billNumber: 'PB-001',
        supplierInvoiceNo: 'SUP-91',
        date: '2026-05-02',
        dueDate: '2026-05-20',
        partyId: 'pty_v1',
        partyName: 'Beta Suppliers',
        partyState: 'Madhya Pradesh',
        isInterState: false,
        items: [],
        subtotal: 8000,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalTax: 0,
        grandTotal: 8000,
        amountPaid: 0,
        status: 'UNPAID',
      },
    ],
    debitCreditNotes: [],
    vouchers: [
      {
        id: 'vch_1',
        voucherNumber: 'REC-001',
        date: '2026-05-05',
        type: 'RECEIPT',
        partyId: 'pty_c1',
        partyName: 'Alpha Traders',
        referenceNo: 'INV-001',
        narration: 'Part payment against INV-001',
        totalAmount: 5000,
        entries: [
          {
            id: 'e1',
            accountId: 'acc_bank_main',
            accountName: 'HDFC Current Account',
            accountCode: '1020',
            debit: 5000,
            credit: 0,
          },
          {
            id: 'e2',
            accountId: 'acc_debtors',
            accountName: 'Sundry Debtors',
            accountCode: '1100',
            debit: 0,
            credit: 5000,
          },
        ],
      },
    ],
    bankStatements: [],
    auditLogs: [],
    employees: [],
    payrolls: [],
    securityPin: '',
    pinRequired: false,
  };
}

test('computePartyTreeSummaries rolls up invoices, bills, and linked receipts without double counting', () => {
  const data = makeHierarchySampleData();
  const partyMap = computePartyTreeSummaries(data);

  const alpha = partyMap.get('pty_c1');
  assert.ok(alpha);
  assert.equal(alpha.openingDr, 10000);
  assert.equal(alpha.periodDr, 20000);
  // Linked receipt REC-001 already settles INV-001, so periodCr must be 5000 (not 10000)
  assert.equal(alpha.periodCr, 5000);
  assert.equal(alpha.closingDr, 25000);

  const beta = partyMap.get('pty_v1');
  assert.ok(beta);
  assert.equal(beta.openingCr, 5000);
  assert.equal(beta.periodCr, 8000);
  assert.equal(beta.closingCr, 13000);
});

test('buildPrimaryGroupHierarchy builds 4-level Group -> Sub-Group -> Parent Ledger -> Sub-Ledger/Party tree', () => {
  const data = makeHierarchySampleData();
  const balancesMap = calculateAccountBalances(data);
  const merged = mergeAccountsWithBalancesMap(data, balancesMap);
  const partyMap = computePartyTreeSummaries(data);

  const primaryGroups = buildPrimaryGroupHierarchy(merged, data, balancesMap, partyMap);
  const currentAssets = primaryGroups.find((pg) => pg.name === 'Current Assets');
  assert.ok(currentAssets, 'Expected Current Assets primary group');

  const debtorsSubGroup = currentAssets.subGroups.find((sg) => sg.name === 'Sundry Debtors');
  assert.ok(debtorsSubGroup, 'Expected Sundry Debtors sub-group under Current Assets');
  assert.equal(debtorsSubGroup.ledgers[0].name, 'Sundry Debtors');
  assert.ok(
    debtorsSubGroup.ledgers[0].children.some((c) => c.kind === 'PARTY' && c.name === 'Alpha Traders'),
    'Expected Alpha Traders party sub-ledger attached under Sundry Debtors'
  );

  const bankSubGroup = currentAssets.subGroups.find((sg) => sg.name === 'Bank Accounts');
  assert.ok(bankSubGroup, 'Expected Bank Accounts sub-group under Current Assets');
  const hdfcParent = bankSubGroup.ledgers.find((l) => l.id === 'acc_bank_main');
  assert.ok(hdfcParent);
  assert.ok(
    hdfcParent.children.some((c) => c.kind === 'ACCOUNT' && c.id === 'acc_bank_sub'),
    'Expected explicit child account acc_bank_sub nested under parent acc_bank_main'
  );
});

test('buildSubGroupHierarchy returns pure finite numeric totals', () => {
  const data = makeHierarchySampleData();
  const balancesMap = calculateAccountBalances(data);
  const merged = mergeAccountsWithBalancesMap(data, balancesMap);
  const partyMap = computePartyTreeSummaries(data);

  const subGroups = buildSubGroupHierarchy(merged, data, balancesMap, partyMap);
  assert.ok(subGroups.length >= 2);
  for (const sg of subGroups) {
    assert.equal(typeof sg.closingDr, 'number');
    assert.equal(typeof sg.closingCr, 'number');
    assert.equal(round2(sg.closingDr), sg.closingDr);
  }
});
