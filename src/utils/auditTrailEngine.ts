import { 
  AppData, 
  AuditEntityType, 
  AuditFieldDiff, 
  AuditVersionAction, 
  AuditVersionRecord, 
  DeletedEntryVaultRecord, 
  SalesInvoice, 
  PurchaseInvoice, 
  Voucher 
} from '../types';
import { logAuditAction } from './storage';

/**
 * Detects running device type for audit logging (Desktop vs Mobile)
 */
export function detectDeviceType(): string {
  if (typeof window === 'undefined') return 'Desktop';
  const ua = window.navigator.userAgent.toLowerCase();
  const isMobile = /mobile|android|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(ua);
  return isMobile ? 'Mobile' : 'Desktop';
}

/**
 * Formats a clean audit timestamp in Indian Locale
 */
export function formatAuditTimestamp(dateObj = new Date()): { formatted: string; iso: string } {
  return {
    formatted: dateObj.toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'medium'
    }),
    iso: dateObj.toISOString()
  };
}

export function inferAuditEntityType(obj: any): AuditEntityType {
  if (obj && typeof obj === 'object') {
    if ('voucherNumber' in obj || Array.isArray(obj.entries)) return 'VOUCHER';
    if ('billNumber' in obj || 'supplierInvoiceNo' in obj) return 'PURCHASE_BILL';
  }
  return 'SALES_INVOICE';
}

/**
 * Compares two snapshots and calculates field-level differences
 */
export function computeAuditFieldDiffs(
  oldObj: any,
  newObj: any,
  entityType?: AuditEntityType
): AuditFieldDiff[] {
  if (!oldObj || !newObj) return [];
  const resolvedType = entityType || inferAuditEntityType(newObj || oldObj);
  const diffs: AuditFieldDiff[] = [];

  const checkField = (field: string, label: string, formatter?: (val: any) => any) => {
    const rawOld = oldObj[field];
    const rawNew = newObj[field];
    if (
      (rawOld === undefined || rawOld === null || rawOld === '') &&
      (rawNew === undefined || rawNew === null || rawNew === '')
    ) {
      return;
    }
    const valOld = formatter ? formatter(rawOld) : (rawOld === undefined || rawOld === null || rawOld === '' ? '—' : rawOld);
    const valNew = formatter ? formatter(rawNew) : (rawNew === undefined || rawNew === null || rawNew === '' ? '—' : rawNew);

    if (JSON.stringify(valOld) !== JSON.stringify(valNew)) {
      diffs.push({
        field,
        label,
        oldValue: valOld,
        newValue: valNew
      });
    }
  };

  const currencyFormatter = (v: any) => {
    if (v === undefined || v === null || v === '') return '0.00';
    return Number(v).toFixed(2);
  };

  const boolFormatter = (v: any) => (v ? 'Yes' : 'No');

  if (resolvedType === 'SALES_INVOICE' || resolvedType === 'PURCHASE_BILL') {
    checkField(resolvedType === 'SALES_INVOICE' ? 'invoiceNumber' : 'billNumber', resolvedType === 'SALES_INVOICE' ? 'Invoice Number' : 'Purchase Bill #');
    if (resolvedType === 'SALES_INVOICE') {
      checkField('invoiceType', 'Invoice Type');
    } else {
      checkField('supplierInvoiceNo', 'Supplier Invoice #');
      checkField('poReferenceNo', 'PO Reference #');
    }
    checkField('date', resolvedType === 'SALES_INVOICE' ? 'Invoice Date' : 'Bill Date');
    checkField('dueDate', 'Due Date');
    checkField('partyName', resolvedType === 'SALES_INVOICE' ? 'Customer / Buyer' : 'Supplier / Vendor');
    checkField('partyGstin', 'Party GSTIN');
    if (resolvedType === 'SALES_INVOICE') {
      checkField('placeOfSupply', 'Place of Supply');
    }
    checkField('isInterState', 'Inter-State Supply (IGST)', boolFormatter);
    checkField('subtotal', 'Taxable Amount', currencyFormatter);
    checkField('totalDiscount', 'Discount Total', currencyFormatter);
    checkField('cgstAmount', 'CGST Amount', currencyFormatter);
    checkField('sgstAmount', 'SGST Amount', currencyFormatter);
    checkField('igstAmount', 'IGST Amount', currencyFormatter);
    checkField('totalTax', 'GST / Tax Total', currencyFormatter);
    checkField('roundOff', 'Round Off', currencyFormatter);
    checkField('grandTotal', 'Grand Total', currencyFormatter);
    checkField('amountPaid', 'Amount Paid', currencyFormatter);
    checkField('paymentMode', 'Payment Mode');
    checkField('status', 'Payment Status');
    checkField('godownName', 'Godown / Warehouse');
    checkField('ewayBillNumber', 'E-Way Bill #');
    checkField('vehicleNo', 'Vehicle #');
    checkField('notes', 'Narration / Notes');
    if (resolvedType === 'SALES_INVOICE') {
      checkField('termsConditions', 'Terms & Conditions');
    }

    const oldItems = Array.isArray(oldObj.items) ? oldObj.items : [];
    const newItems = Array.isArray(newObj.items) ? newObj.items : [];
    const formatLine = (i: any) =>
      `${i.itemName || 'Item'} (Qty: ${i.quantity ?? 0} ${i.unit || ''}, Rate: ${Number(i.rate ?? 0).toFixed(2)}, Disc: ${Number(i.discountPercent ?? 0)}%, Tax: ${Number(i.taxRate ?? 0)}%, Total: ${Number(i.totalAmount ?? 0).toFixed(2)})`;

    if (oldItems.length !== newItems.length) {
      diffs.push({
        field: 'items',
        label: 'Line Items',
        oldValue: `${oldItems.length} item(s): ${oldItems.map(formatLine).join(' | ') || 'None'}`,
        newValue: `${newItems.length} item(s): ${newItems.map(formatLine).join(' | ') || 'None'}`
      });
    } else {
      let hasItemChanges = false;
      for (let i = 0; i < oldItems.length; i++) {
        if (
          oldItems[i].itemId !== newItems[i].itemId ||
          oldItems[i].itemName !== newItems[i].itemName ||
          Number(oldItems[i].quantity) !== Number(newItems[i].quantity) ||
          Number(oldItems[i].rate) !== Number(newItems[i].rate) ||
          Number(oldItems[i].discountPercent || 0) !== Number(newItems[i].discountPercent || 0) ||
          Number(oldItems[i].taxRate || 0) !== Number(newItems[i].taxRate || 0) ||
          Number(oldItems[i].totalAmount || 0) !== Number(newItems[i].totalAmount || 0) ||
          (oldItems[i].batchNumber || '') !== (newItems[i].batchNumber || '') ||
          (oldItems[i].godownId || '') !== (newItems[i].godownId || '')
        ) {
          hasItemChanges = true;
          break;
        }
      }
      if (hasItemChanges) {
        diffs.push({
          field: 'items',
          label: 'Items & Rates Breakdown',
          oldValue: oldItems.map(formatLine).join(' | '),
          newValue: newItems.map(formatLine).join(' | ')
        });
      }
    }
  } else if (resolvedType === 'VOUCHER') {
    checkField('voucherNumber', 'Voucher Number');
    checkField('type', 'Voucher Type');
    checkField('date', 'Voucher Date');
    checkField('partyName', 'Party Name');
    checkField('paymentMode', 'Payment Mode');
    checkField('instrumentNumber', 'Cheque / Instrument #');
    checkField('referenceNo', 'Reference #');
    checkField('totalAmount', 'Total Voucher Amount', currencyFormatter);
    checkField('narration', 'Narration / Description');
    checkField('isReconciled', 'Bank Reconciled', boolFormatter);

    const oldEntries = Array.isArray(oldObj.entries) ? oldObj.entries : [];
    const newEntries = Array.isArray(newObj.entries) ? newObj.entries : [];
    const formatEntry = (e: any) =>
      `${e.accountName || e.accountId || 'Account'}: Dr ${Number(e.debit || 0).toFixed(2)} / Cr ${Number(e.credit || 0).toFixed(2)}`;
    if (JSON.stringify(oldEntries) !== JSON.stringify(newEntries)) {
      diffs.push({
        field: 'entries',
        label: 'Debit/Credit Accounting Legs',
        oldValue: oldEntries.map(formatEntry).join(' | ') || 'None',
        newValue: newEntries.map(formatEntry).join(' | ') || 'None'
      });
    }
  }

  return diffs;
}

export interface RecordVersionParams {
  entityType: AuditEntityType;
  entityId: string;
  entityNumber: string;
  action: AuditVersionAction;
  userName: string;
  userRole?: string;
  snapshotData: any;
  previousSnapshotData?: any;
  remarks?: string;
}

/**
 * Records an immutable version snapshot of an invoice, bill, or voucher in AppData
 */
export function recordVersionSnapshot(
  data: AppData,
  params: RecordVersionParams
): AppData {
  const currentVersions = Array.isArray(data.auditVersions) ? [...data.auditVersions] : [];
  
  // Find highest version number for this specific entity
  const entityVersions = currentVersions.filter(v => v.entityId === params.entityId);
  const nextVersionNumber = entityVersions.length > 0 
    ? Math.max(...entityVersions.map(v => v.versionNumber || 1)) + 1 
    : 1;

  const { formatted, iso } = formatAuditTimestamp();
  const device = detectDeviceType();

  const changedFields = (params.action === 'ALTERED' && params.previousSnapshotData)
    ? computeAuditFieldDiffs(params.previousSnapshotData, params.snapshotData, params.entityType)
    : undefined;

  const newRecord: AuditVersionRecord = {
    id: `ver_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    entityType: params.entityType,
    entityId: params.entityId,
    entityNumber: params.entityNumber,
    versionNumber: nextVersionNumber,
    action: params.action,
    timestamp: formatted,
    timestampIso: iso,
    userName: params.userName || 'Admin',
    userRole: params.userRole || 'ADMIN',
    device,
    changedFields,
    snapshotData: JSON.parse(JSON.stringify(params.snapshotData)),
    remarks: params.remarks
  };

  // Keep up to 1000 immutable version records
  const updatedVersions = [newRecord, ...currentVersions].slice(0, 1000);

  return {
    ...data,
    auditVersions: updatedVersions
  };
}

export interface SoftDeleteParams {
  entityType: AuditEntityType;
  entityId: string;
  entityNumber: string;
  userName: string;
  userRole?: string;
  snapshotData: any;
  reason?: string;
}

/**
 * Soft-deletes a record: records a DELETED version and moves its snapshot into the Deleted Entries (Recycle Vault)
 */
export function softDeleteToVault(
  data: AppData,
  params: SoftDeleteParams
): AppData {
  const { formatted } = formatAuditTimestamp();
  const device = detectDeviceType();

  // 1. Record the DELETED version snapshot in version history
  const withVersion = recordVersionSnapshot(data, {
    entityType: params.entityType,
    entityId: params.entityId,
    entityNumber: params.entityNumber,
    action: 'DELETED',
    userName: params.userName,
    userRole: params.userRole,
    snapshotData: params.snapshotData,
    remarks: params.reason ? `Deleted: ${params.reason}` : 'Deleted by user'
  });

  // Calculate version count for this entity
  const versionsCount = (withVersion.auditVersions || []).filter(v => v.entityId === params.entityId).length;

  const partyName = params.snapshotData.partyName || 
                    params.snapshotData.customerName || 
                    params.snapshotData.supplierName || 
                    (params.snapshotData.type ? `${params.snapshotData.type} Voucher` : 'General Entry');

  const amount = Number(
    params.snapshotData.grandTotal ?? 
    params.snapshotData.totalAmount ?? 
    params.snapshotData.subtotal ?? 
    0
  );

  const vaultRecord: DeletedEntryVaultRecord = {
    id: `vault_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    entityType: params.entityType,
    entityId: params.entityId,
    entityNumber: params.entityNumber,
    partyName,
    amount,
    date: params.snapshotData.date || new Date().toISOString().substring(0, 10),
    deletedAt: formatted,
    deletedBy: params.userName || 'Admin',
    device,
    reason: params.reason || 'Soft-deleted by user',
    data: JSON.parse(JSON.stringify(params.snapshotData)),
    versionCount: versionsCount
  };

  const currentVault = Array.isArray(withVersion.deletedVault) ? [...withVersion.deletedVault] : [];
  const updatedVault = [vaultRecord, ...currentVault].slice(0, 500);

  return {
    ...withVersion,
    deletedVault: updatedVault
  };
}

/**
 * Restores a soft-deleted entry back to active books from the Deleted Vault
 */
export function restoreFromDeletedVault(
  data: AppData,
  vaultId: string,
  userName = 'Admin',
  userRole = 'ADMIN'
): { updatedData: AppData; restoredNumber: string; entityType: AuditEntityType } | null {
  const vault = Array.isArray(data.deletedVault) ? data.deletedVault : [];
  const itemToRestore = vault.find(v => v.id === vaultId);
  if (!itemToRestore) return null;

  const rawData = itemToRestore.data;
  let updatedInvoices = Array.isArray(data.invoices) ? [...data.invoices] : [];
  let updatedPurchases = Array.isArray(data.purchaseInvoices) ? [...data.purchaseInvoices] : [];
  let updatedVouchers = Array.isArray(data.vouchers) ? [...data.vouchers] : [];

  if (itemToRestore.entityType === 'SALES_INVOICE') {
    // Prevent duplicate ID collision
    const existingIdx = updatedInvoices.findIndex(i => i.id === rawData.id);
    if (existingIdx >= 0) {
      updatedInvoices[existingIdx] = rawData;
    } else {
      updatedInvoices = [rawData, ...updatedInvoices];
    }
  } else if (itemToRestore.entityType === 'PURCHASE_BILL') {
    const existingIdx = updatedPurchases.findIndex(p => p.id === rawData.id);
    if (existingIdx >= 0) {
      updatedPurchases[existingIdx] = rawData;
    } else {
      updatedPurchases = [rawData, ...updatedPurchases];
    }
  } else if (itemToRestore.entityType === 'VOUCHER') {
    const existingIdx = updatedVouchers.findIndex(v => v.id === rawData.id);
    if (existingIdx >= 0) {
      updatedVouchers[existingIdx] = rawData;
    } else {
      updatedVouchers = [rawData, ...updatedVouchers];
    }
  }

  // Remove from vault
  const remainingVault = vault.filter(v => v.id !== vaultId);

  // Record a RESTORED version record
  const withVersion = recordVersionSnapshot(
    {
      ...data,
      invoices: updatedInvoices,
      purchaseInvoices: updatedPurchases,
      vouchers: updatedVouchers,
      deletedVault: remainingVault
    },
    {
      entityType: itemToRestore.entityType,
      entityId: itemToRestore.entityId,
      entityNumber: itemToRestore.entityNumber,
      action: 'RESTORED',
      userName,
      userRole,
      snapshotData: rawData,
      remarks: `Restored to active books from Deleted Entries Vault by ${userName}`
    }
  );

  // Also log into standard audit logs
  const finalData = logAuditAction(
    withVersion,
    `${itemToRestore.entityType.replace('_', ' ')} Restored`,
    `Restored ${itemToRestore.entityNumber} (${itemToRestore.partyName || ''}) from Deleted Entries Vault by ${userName}`,
    userName
  );

  return {
    updatedData: finalData,
    restoredNumber: itemToRestore.entityNumber,
    entityType: itemToRestore.entityType
  };
}

/**
 * Returns all versions for a given entity, sorted latest-first
 */
export function getEntityVersions(
  auditVersions: AuditVersionRecord[] | undefined,
  entityId: string
): AuditVersionRecord[] {
  if (!Array.isArray(auditVersions)) return [];
  return auditVersions
    .filter(v => v.entityId === entityId)
    .sort((a, b) => (b.versionNumber || 0) - (a.versionNumber || 0));
}

/**
 * Returns the version count for an entity
 */
export function getEntityVersionCount(
  auditVersions: AuditVersionRecord[] | undefined,
  entityId: string
): number {
  if (!Array.isArray(auditVersions)) return 1;
  return auditVersions.filter(v => v.entityId === entityId).length || 1;
}

/**
 * Generates sample seed version history if auditVersions is completely empty,
 * enabling immediate review of the side-by-side diff inspector on fresh/demo data.
 */
export function seedSampleAuditVersions(data: AppData): AppData {
  if (Array.isArray(data.auditVersions) && data.auditVersions.length > 0) {
    return data;
  }

  const versions: AuditVersionRecord[] = [];
  const vault: DeletedEntryVaultRecord[] = [];

  // 1. Seed versions for first invoice if present
  if (Array.isArray(data.invoices) && data.invoices.length > 0) {
    const inv = data.invoices[0];
    const prevInv = {
      ...inv,
      grandTotal: Math.round(Number(inv.grandTotal || 1000) * 0.9),
      subtotal: Math.round(Number(inv.subtotal || 800) * 0.9),
      notes: 'Initial quotation terms approved'
    };

    versions.push({
      id: `ver_seed_inv_1`,
      entityType: 'SALES_INVOICE',
      entityId: inv.id,
      entityNumber: inv.invoiceNumber,
      versionNumber: 1,
      action: 'CREATED',
      timestamp: '15 Dec 2026, 11:30 AM',
      timestampIso: '2026-12-15T11:30:00.000Z',
      userName: 'Admin User',
      userRole: 'ADMIN',
      device: 'Desktop',
      snapshotData: prevInv,
      remarks: 'Initial sales invoice generated from sales counter'
    });

    versions.push({
      id: `ver_seed_inv_2`,
      entityType: 'SALES_INVOICE',
      entityId: inv.id,
      entityNumber: inv.invoiceNumber,
      versionNumber: 2,
      action: 'ALTERED',
      timestamp: '17 Dec 2026, 04:15 PM',
      timestampIso: '2026-12-17T16:15:00.000Z',
      userName: 'Accounts Manager',
      userRole: 'ACCOUNTANT',
      device: 'Desktop',
      changedFields: computeAuditFieldDiffs(prevInv, inv, 'SALES_INVOICE'),
      snapshotData: inv,
      remarks: 'Quantity updated as per client WhatsApp confirmation'
    });
  }

  // 2. Seed a sample soft-deleted voucher in the vault to demonstrate Restore
  const sampleDeletedVoucherId = 'vch_sample_deleted_01';
  const sampleDeletedVoucher: Voucher = {
    id: sampleDeletedVoucherId,
    voucherNumber: 'PAY-2026-901',
    date: '2026-12-14',
    type: 'PAYMENT',
    totalAmount: 18500,
    narration: 'Office Stationeries & Pantry Expense (Cash Settlement)',
    entries: [
      { id: 've_del_1', accountId: 'acc_office_exp', accountName: 'Printing & Stationery', accountCode: '4010', debit: 18500, credit: 0 },
      { id: 've_del_2', accountId: 'acc_cash', accountName: 'Cash-in-Hand', accountCode: '1010', debit: 0, credit: 18500 },
    ]
  };

  versions.push({
    id: `ver_seed_vch_1`,
    entityType: 'VOUCHER',
    entityId: sampleDeletedVoucherId,
    entityNumber: sampleDeletedVoucher.voucherNumber,
    versionNumber: 1,
    action: 'CREATED',
    timestamp: '14 Dec 2026, 02:20 PM',
    timestampIso: '2026-12-14T14:20:00.000Z',
    userName: 'Operator 1',
    userRole: 'DATA_ENTRY',
    device: 'Mobile',
    snapshotData: sampleDeletedVoucher,
    remarks: 'Cash payment voucher posted'
  });

  versions.push({
    id: `ver_seed_vch_2`,
    entityType: 'VOUCHER',
    entityId: sampleDeletedVoucherId,
    entityNumber: sampleDeletedVoucher.voucherNumber,
    versionNumber: 2,
    action: 'DELETED',
    timestamp: '16 Dec 2026, 05:40 PM',
    timestampIso: '2026-12-16T17:40:00.000Z',
    userName: 'Admin User',
    userRole: 'ADMIN',
    device: 'Desktop',
    snapshotData: sampleDeletedVoucher,
    remarks: 'Duplicate bill voucher removed; moved to Recycle Vault'
  });

  vault.push({
    id: `vault_seed_vch_01`,
    entityType: 'VOUCHER',
    entityId: sampleDeletedVoucherId,
    entityNumber: sampleDeletedVoucher.voucherNumber,
    partyName: 'Printing & Stationery Expense',
    amount: 18500,
    date: '2026-12-14',
    deletedAt: '16 Dec 2026, 05:40 PM',
    deletedBy: 'Admin User',
    device: 'Desktop',
    reason: 'Duplicate payment voucher removed by Admin',
    data: sampleDeletedVoucher,
    versionCount: 2
  });

  return {
    ...data,
    auditVersions: versions,
    deletedVault: vault
  };
}
