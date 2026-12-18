import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AppData,
  BankStatementLine,
  ItemMaster,
  PartyMaster,
  PurchaseInvoice,
  SalesInvoice,
  SocietyMaintenanceBill,
  SocietyReceipt,
  Voucher,
} from '../types';
import { createFreshAppData, logAuditAction } from './storage';
import {
  computeAuditFieldDiffs,
  computeFullAuditFieldInspection,
  inferAuditEntityType,
  restoreFromDeletedVault,
  softDeleteToVault,
} from './auditTrailEngine';
import {
  assembleAppDataFromShardsAndHeader,
  buildShardsForCollection,
  mergeCloudAndLocalAppData,
} from './cloudSync';

test('logAuditAction stores cloned edit and delete snapshots and syncs via Cloud Sync shards', () => {
  const base: AppData = createFreshAppData('cmp_audit_test', 'Audit Test Co');

  const oldInvoice: SalesInvoice = {
    id: 'inv_101',
    invoiceNumber: 'INV-101',
    date: '2026-12-10',
    dueDate: '2026-12-25',
    invoiceType: 'TAX_INVOICE',
    partyId: 'pty_1',
    partyName: 'Alpha Traders',
    partyGstin: '27AAACR5055K1Z1',
    partyAddress: 'Mumbai',
    partyState: 'Maharashtra',
    placeOfSupply: 'Maharashtra',
    isInterState: false,
    items: [
      {
        id: 'li_1',
        itemId: 'itm_1',
        itemName: 'Laptop Stand',
        hsnSacCode: '7326',
        quantity: 2,
        unit: 'PCS',
        rate: 1000,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 360,
        totalAmount: 2360,
      },
    ],
    subtotal: 2000,
    totalDiscount: 0,
    cgstAmount: 180,
    sgstAmount: 180,
    igstAmount: 0,
    totalTax: 360,
    roundOff: 0,
    grandTotal: 2360,
    amountPaid: 0,
    status: 'UNPAID',
  };

  const updatedInvoice: SalesInvoice = {
    ...oldInvoice,
    items: [
      {
        ...oldInvoice.items[0],
        quantity: 5,
        taxAmount: 900,
        totalAmount: 5900,
      },
    ],
    subtotal: 5000,
    cgstAmount: 450,
    sgstAmount: 450,
    totalTax: 900,
    grandTotal: 5900,
    status: 'PAID',
    amountPaid: 5900,
  };

  const afterEdit = logAuditAction(
    base,
    'Sales Invoice Updated',
    'Invoice INV-101 updated',
    'Admin',
    {
      entityType: 'SALES_INVOICE',
      entityId: updatedInvoice.id,
      entityNumber: updatedInvoice.invoiceNumber,
      previousData: oldInvoice,
      updatedData: updatedInvoice,
    }
  );

  // Mutating original object after logging must not mutate stored snapshot
  oldInvoice.grandTotal = 999999;

  const editLog = afterEdit.auditLogs[0];
  assert.equal(editLog.entityType, 'SALES_INVOICE');
  assert.equal(editLog.previousData.grandTotal, 2360);
  assert.equal(editLog.updatedData.grandTotal, 5900);

  const diffs = computeAuditFieldDiffs(editLog.previousData, editLog.updatedData);
  assert.ok(diffs.some((d) => d.field === 'grandTotal' && d.oldValue === '2360.00' && d.newValue === '5900.00'));
  assert.ok(diffs.some((d) => d.field === 'status' && d.oldValue === 'UNPAID' && d.newValue === 'PAID'));
  assert.ok(diffs.some((d) => d.field === 'items'));

  const deletedVoucher: Voucher = {
    id: 'vch_202',
    voucherNumber: 'PAY-202',
    type: 'PAYMENT',
    date: '2026-12-12',
    totalAmount: 4500,
    narration: 'Office internet bill',
    entries: [
      { id: 'e1', accountId: 'acc_exp', accountName: 'Internet Expense', accountCode: '4020', debit: 4500, credit: 0 },
      { id: 'e2', accountId: 'acc_bank', accountName: 'HDFC Bank', accountCode: '1020', debit: 0, credit: 4500 },
    ],
  };

  const afterDelete = logAuditAction(
    afterEdit,
    'Voucher Deleted',
    'Deleted PAYMENT voucher PAY-202',
    'Admin',
    {
      entityType: 'VOUCHER',
      entityId: deletedVoucher.id,
      entityNumber: deletedVoucher.voucherNumber,
      deletedSnapshot: deletedVoucher,
    }
  );

  assert.equal(afterDelete.auditLogs[0].deletedSnapshot.voucherNumber, 'PAY-202');
  assert.equal(inferAuditEntityType(afterDelete.auditLogs[0].deletedSnapshot), 'VOUCHER');

  // Verify Cloud Sync sharding and reassembly preserve snapshot fields
  const shards = buildShardsForCollection('auditLogs', afterDelete.auditLogs);
  const shardDocs = shards.map((s) => ({
    collectionKey: 'auditLogs',
    shardIndex: s.shardIndex,
    items: s.items,
  }));
  const reassembled = assembleAppDataFromShardsAndHeader(
    'cmp_audit_test',
    { company: afterDelete.company, syncSchemaVersion: 2 },
    shardDocs
  );
  assert.equal(reassembled.auditLogs.length, afterDelete.auditLogs.length);
  assert.equal(reassembled.auditLogs[0].deletedSnapshot.voucherNumber, 'PAY-202');
  assert.equal(reassembled.auditLogs[1].previousData.grandTotal, 2360);
  assert.equal(reassembled.auditTrail?.[0].deletedSnapshot.id, 'vch_202');

  // Verify mergeCloudAndLocalAppData preserves restored & restoredAt across local/remote merge
  const localWithRestored: AppData = {
    ...reassembled,
    auditLogs: reassembled.auditLogs.map((l) =>
      l.id === afterDelete.auditLogs[0].id
        ? { ...l, restored: true, restoredAt: '18 Dec 2026, 04:15:00 pm', restoredBy: 'Admin' }
        : l
    ),
  };
  const merged = mergeCloudAndLocalAppData(localWithRestored, reassembled);
  assert.equal(merged.auditLogs[0].restored, true);
  assert.equal(merged.auditLogs[0].restoredAt, '18 Dec 2026, 04:15:00 pm');
  assert.equal(merged.auditTrail?.[0].restoredBy, 'Admin');
});

test('computeAuditFieldDiffs detects Purchase Bill and Voucher modifications', () => {
  const oldBill: PurchaseInvoice = {
    id: 'pb_1',
    billNumber: 'PB-01',
    supplierInvoiceNo: 'SUP-900',
    date: '2026-12-01',
    dueDate: '2026-12-15',
    partyId: 'ven_1',
    partyName: 'Beta Distributors',
    isInterState: false,
    items: [],
    subtotal: 1000,
    cgstAmount: 90,
    sgstAmount: 90,
    igstAmount: 0,
    totalTax: 180,
    grandTotal: 1180,
    amountPaid: 0,
    status: 'UNPAID',
  };
  const newBill: PurchaseInvoice = {
    ...oldBill,
    supplierInvoiceNo: 'SUP-901',
    grandTotal: 1200,
    notes: 'Updated vendor invoice no',
  };
  const pbDiffs = computeAuditFieldDiffs(oldBill, newBill);
  assert.ok(pbDiffs.some((d) => d.field === 'supplierInvoiceNo' && d.oldValue === 'SUP-900' && d.newValue === 'SUP-901'));
  assert.ok(pbDiffs.some((d) => d.field === 'grandTotal' && d.oldValue === '1180.00' && d.newValue === '1200.00'));
  assert.ok(pbDiffs.some((d) => d.field === 'notes' && d.newValue === 'Updated vendor invoice no'));
});

test('computeFullAuditFieldInspection computes net impact, unchanged fields, and ADDED/REMOVED/MODIFIED line items', () => {
  const oldInv: SalesInvoice = {
    id: 'inv_diff_1',
    invoiceNumber: 'INV-500',
    date: '2026-12-05',
    dueDate: '2026-12-20',
    invoiceType: 'TAX_INVOICE',
    partyId: 'pty_1',
    partyName: 'Sunrise Enterprises',
    partyGstin: '27AAACR5055K1Z1',
    partyAddress: 'Pune',
    partyState: 'Maharashtra',
    placeOfSupply: 'Maharashtra',
    isInterState: false,
    items: [
      {
        id: 'row_1',
        itemId: 'itm_a',
        itemName: 'Router AX3000',
        hsnSacCode: '8517',
        quantity: 2,
        unit: 'PCS',
        rate: 2500,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 900,
        totalAmount: 5900,
      },
      {
        id: 'row_2',
        itemId: 'itm_b',
        itemName: 'LAN Cable 10m',
        hsnSacCode: '8544',
        quantity: 5,
        unit: 'PCS',
        rate: 200,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 180,
        totalAmount: 1180,
      },
    ],
    subtotal: 6000,
    totalDiscount: 0,
    cgstAmount: 540,
    sgstAmount: 540,
    igstAmount: 0,
    totalTax: 1080,
    roundOff: 0,
    grandTotal: 7080,
    amountPaid: 0,
    paymentMode: 'BANK_TRANSFER',
    status: 'UNPAID',
  };

  const newInv: SalesInvoice = {
    ...oldInv,
    items: [
      {
        ...oldInv.items[0],
        quantity: 3,
        rate: 2600,
        taxAmount: 1404,
        totalAmount: 9204,
      },
      {
        id: 'row_3',
        itemId: 'itm_c',
        itemName: 'Switch 8-Port',
        hsnSacCode: '8517',
        quantity: 1,
        unit: 'PCS',
        rate: 1000,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 180,
        totalAmount: 1180,
      },
    ],
    subtotal: 8800,
    cgstAmount: 792,
    sgstAmount: 792,
    totalTax: 1584,
    grandTotal: 10384,
  };

  const inspection = computeFullAuditFieldInspection(oldInv, newInv, 'SALES_INVOICE');
  assert.equal(inspection.netFinancialImpact, 3304);
  assert.ok(inspection.changedFields.some((f) => f.field === 'grandTotal'));
  assert.ok(inspection.unchangedFields.some((f) => f.field === 'partyName' && f.value === 'Sunrise Enterprises'));
  assert.ok(inspection.unchangedFields.some((f) => f.field === 'paymentMode' && f.value === 'BANK_TRANSFER'));

  assert.equal(inspection.lineItemDiffs.length, 3);
  const modRow = inspection.lineItemDiffs.find((r) => r.itemName === 'Router AX3000');
  const remRow = inspection.lineItemDiffs.find((r) => r.itemName === 'LAN Cable 10m');
  const addRow = inspection.lineItemDiffs.find((r) => r.itemName === 'Switch 8-Port');
  assert.equal(modRow?.status, 'MODIFIED');
  assert.equal(modRow?.qtyChanged, true);
  assert.equal(modRow?.rateChanged, true);
  assert.equal(remRow?.status, 'REMOVED');
  assert.equal(addRow?.status, 'ADDED');
});

test('inferAuditEntityType and restoreFromDeletedVault support Bank, Party, Item, and Society entities', () => {
  const bankLine: BankStatementLine = {
    id: 'bnk_1',
    date: '2026-12-10',
    description: 'NEFT Rent Payment',
    referenceNo: 'UTR12345',
    type: 'DEBIT',
    amount: 15000,
    reconciled: false,
  };
  const party: PartyMaster = {
    id: 'pty_9',
    code: 'CUST-09',
    name: 'Metro Retail',
    type: 'CUSTOMER',
    gstin: '27AAACR5055K1Z1',
    pan: 'AAACR5055K',
    email: 'a@b.com',
    phone: '9999999999',
    address: 'Mumbai',
    state: 'Maharashtra',
    stateCode: '27',
    creditLimit: 50000,
    openingBalance: 0,
    balanceType: 'DR',
    gstCategory: 'REGULAR',
  };
  const item: ItemMaster = {
    id: 'itm_9',
    code: 'SKU-09',
    name: 'Thermal Paper Roll',
    description: 'Thermal Paper Roll',
    hsnSacCode: '4811',
    unit: 'PCS',
    purchasePrice: 40,
    salesPrice: 60,
    taxRate: 12,
    currentStock: 100,
    minStockLevel: 10,
    category: 'Consumables',
  };
  const socBill: SocietyMaintenanceBill = {
    id: 'sb_1',
    billNumber: 'SOC-2026-01',
    billingMonth: '2026-12',
    billDate: '2026-12-01',
    dueDate: '2026-12-10',
    unitId: 'u_1',
    wingId: 'w_1',
    wingName: 'A',
    unitNumber: 'A-101',
    memberName: 'Rajesh Sharma',
    ownershipType: 'OWNER',
    areaSqFt: 1100,
    parkingSlots: 1,
    partyId: 'pty_soc_1',
    lines: [],
    currentChargesTotal: 3500,
    gstApplied: false,
    gstRate: 0,
    cgstAmount: 0,
    sgstAmount: 0,
    totalTax: 0,
    roundOff: 0,
    grandTotal: 3500,
    previousArrears: 0,
    lateFeeApplied: 0,
    lateFeePaid: 0,
    totalPayableWithArrears: 3500,
    amountPaid: 0,
    status: 'UNPAID',
  };
  const socReceipt: SocietyReceipt = {
    id: 'sr_1',
    receiptNumber: 'SR-2026-01',
    date: '2026-12-08',
    billId: 'sb_1',
    billNumber: 'SOC-2026-01',
    billingMonth: '2026-12',
    unitId: 'u_1',
    wingName: 'A',
    unitNumber: 'A-101',
    memberName: 'Rajesh Sharma',
    partyId: 'pty_soc_1',
    amount: 3500,
    lateFeeCollected: 0,
    totalReceived: 3500,
    paymentMode: 'UPI',
    depositAccountId: 'acc_bank',
    depositAccountName: 'HDFC Bank',
  };

  assert.equal(inferAuditEntityType(bankLine), 'BANK_TRANSACTION');
  assert.equal(inferAuditEntityType(party), 'PARTY');
  assert.equal(inferAuditEntityType(item), 'ITEM');
  assert.equal(inferAuditEntityType(socBill), 'SOCIETY_BILL');
  assert.equal(inferAuditEntityType(socReceipt), 'SOCIETY_RECEIPT');

  let state = createFreshAppData('cmp_univ_test', 'Universal Test Co');
  state = softDeleteToVault(state, {
    entityType: 'BANK_TRANSACTION',
    entityId: bankLine.id,
    entityNumber: bankLine.referenceNo,
    userName: 'Admin',
    snapshotData: bankLine,
  });
  const vaultId = state.deletedVault![0].id;
  const restored = restoreFromDeletedVault(state, vaultId, 'Admin');
  assert.ok(restored);
  assert.equal(restored!.entityType, 'BANK_TRANSACTION');
  assert.ok(restored!.updatedData.bankStatements.some((b) => b.id === 'bnk_1'));
});

