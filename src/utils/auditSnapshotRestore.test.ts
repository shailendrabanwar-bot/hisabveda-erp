import test from 'node:test';
import assert from 'node:assert/strict';
import { AppData, PurchaseInvoice, SalesInvoice, Voucher } from '../types';
import { createFreshAppData, logAuditAction } from './storage';
import { computeAuditFieldDiffs, inferAuditEntityType } from './auditTrailEngine';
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

  // Verify mergeCloudAndLocalAppData preserves restoredAt across local/remote merge
  const localWithRestored: AppData = {
    ...reassembled,
    auditLogs: reassembled.auditLogs.map((l) =>
      l.id === afterDelete.auditLogs[0].id
        ? { ...l, restoredAt: '18 Dec 2026, 04:15:00 pm', restoredBy: 'Admin' }
        : l
    ),
  };
  const merged = mergeCloudAndLocalAppData(localWithRestored, reassembled);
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
