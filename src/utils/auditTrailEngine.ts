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
    if ('receiptNumber' in obj && ('billId' in obj || 'unitNumber' in obj || 'memberName' in obj)) {
      return 'SOCIETY_RECEIPT';
    }
    if ('billNumber' in obj && ('unitNumber' in obj || 'billingMonth' in obj || 'memberName' in obj)) {
      return 'SOCIETY_BILL';
    }
    if ('billNumber' in obj || 'supplierInvoiceNo' in obj) return 'PURCHASE_BILL';
    if ('isBatch' in obj && Array.isArray(obj.lines)) return 'BANK_TRANSACTION';
    if (
      'description' in obj &&
      'referenceNo' in obj &&
      (obj.type === 'DEBIT' || obj.type === 'CREDIT')
    ) {
      return 'BANK_TRANSACTION';
    }
    if (
      'gstCategory' in obj ||
      ('balanceType' in obj && 'creditLimit' in obj) ||
      ('gstin' in obj && ['CUSTOMER', 'VENDOR', 'BOTH'].includes(String(obj.type || '')))
    ) {
      return 'PARTY';
    }
    if (
      'hsnSacCode' in obj &&
      ('salesPrice' in obj || 'purchasePrice' in obj || 'currentStock' in obj)
    ) {
      return 'ITEM';
    }
  }
  return 'SALES_INVOICE';
}

export type LineItemDiffStatus = 'ADDED' | 'REMOVED' | 'MODIFIED' | 'UNCHANGED';

export interface AuditLineItemDiff {
  key: string;
  status: LineItemDiffStatus;
  itemName: string;
  hsnSacCode?: string;
  unit?: string;
  oldQty?: number;
  newQty?: number;
  oldRate?: number;
  newRate?: number;
  oldDiscount?: number;
  newDiscount?: number;
  oldTaxRate?: number;
  newTaxRate?: number;
  oldTotal?: number;
  newTotal?: number;
  qtyChanged: boolean;
  rateChanged: boolean;
  taxOrDiscChanged: boolean;
}

export interface AuditUnchangedField {
  field: string;
  label: string;
  value: any;
}

export interface AuditFieldInspectionResult {
  entityType: AuditEntityType;
  changedFields: AuditFieldDiff[];
  unchangedFields: AuditUnchangedField[];
  lineItemDiffs: AuditLineItemDiff[];
  netFinancialImpact: number;
  isFinancialEntity: boolean;
}

interface FieldSpec {
  field: string;
  label: string;
  formatter?: (val: any) => any;
}

const currencyFormatter = (v: any) => {
  if (v === undefined || v === null || v === '') return '0.00';
  return Number(v).toFixed(2);
};

const qtyFormatter = (v: any) => {
  if (v === undefined || v === null || v === '') return '0';
  const n = Number(v);
  return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, '');
};

const boolFormatter = (v: any) => (v ? 'Yes' : 'No');

function getFieldSpecsForEntity(resolvedType: AuditEntityType): FieldSpec[] {
  if (resolvedType === 'SALES_INVOICE' || resolvedType === 'PURCHASE_BILL') {
    const specs: FieldSpec[] = [
      {
        field: resolvedType === 'SALES_INVOICE' ? 'invoiceNumber' : 'billNumber',
        label: resolvedType === 'SALES_INVOICE' ? 'Invoice Number' : 'Purchase Bill #',
      },
    ];
    if (resolvedType === 'SALES_INVOICE') {
      specs.push({ field: 'invoiceType', label: 'Invoice Type' });
    } else {
      specs.push({ field: 'supplierInvoiceNo', label: 'Supplier Invoice #' });
      specs.push({ field: 'poReferenceNo', label: 'PO Reference #' });
    }
    specs.push(
      { field: 'date', label: resolvedType === 'SALES_INVOICE' ? 'Invoice Date' : 'Bill Date' },
      { field: 'dueDate', label: 'Due Date' },
      { field: 'partyName', label: resolvedType === 'SALES_INVOICE' ? 'Customer / Buyer' : 'Supplier / Vendor' },
      { field: 'partyGstin', label: 'Party GSTIN' }
    );
    if (resolvedType === 'SALES_INVOICE') {
      specs.push({ field: 'placeOfSupply', label: 'Place of Supply' });
    }
    specs.push(
      { field: 'isInterState', label: 'Inter-State Supply (IGST)', formatter: boolFormatter },
      { field: 'subtotal', label: 'Taxable Amount', formatter: currencyFormatter },
      { field: 'totalDiscount', label: 'Discount Total', formatter: currencyFormatter },
      { field: 'cgstAmount', label: 'CGST Amount', formatter: currencyFormatter },
      { field: 'sgstAmount', label: 'SGST Amount', formatter: currencyFormatter },
      { field: 'igstAmount', label: 'IGST Amount', formatter: currencyFormatter },
      { field: 'totalTax', label: 'GST / Tax Total', formatter: currencyFormatter },
      { field: 'roundOff', label: 'Round Off', formatter: currencyFormatter },
      { field: 'grandTotal', label: 'Grand Total', formatter: currencyFormatter },
      { field: 'amountPaid', label: 'Amount Paid', formatter: currencyFormatter },
      { field: 'paymentMode', label: 'Payment Mode' },
      { field: 'status', label: 'Payment Status' },
      { field: 'godownName', label: 'Godown / Warehouse' },
      { field: 'ewayBillNumber', label: 'E-Way Bill #' },
      { field: 'ewayBillDate', label: 'E-Way Bill Date' },
      { field: 'vehicleNo', label: 'Vehicle #' },
      { field: 'notes', label: 'Narration / Notes' }
    );
    if (resolvedType === 'SALES_INVOICE') {
      specs.push({ field: 'termsConditions', label: 'Terms & Conditions' });
    }
    return specs;
  }

  if (resolvedType === 'VOUCHER') {
    return [
      { field: 'voucherNumber', label: 'Voucher Number' },
      { field: 'type', label: 'Voucher Type' },
      { field: 'date', label: 'Voucher Date' },
      { field: 'partyName', label: 'Party Name' },
      { field: 'paymentMode', label: 'Payment Mode' },
      { field: 'instrumentNumber', label: 'Cheque / Instrument #' },
      { field: 'referenceNo', label: 'Reference #' },
      { field: 'totalAmount', label: 'Total Voucher Amount', formatter: currencyFormatter },
      { field: 'narration', label: 'Narration / Description' },
      { field: 'isReconciled', label: 'Bank Reconciled', formatter: boolFormatter },
    ];
  }

  if (resolvedType === 'BANK_TRANSACTION') {
    return [
      { field: 'date', label: 'Transaction Date' },
      { field: 'description', label: 'Description / Particulars' },
      { field: 'referenceNo', label: 'Reference / UTR #' },
      { field: 'type', label: 'Dr / Cr Type' },
      { field: 'amount', label: 'Transaction Amount', formatter: currencyFormatter },
      { field: 'allocatedAccountName', label: 'Allocated Ledger' },
      { field: 'isReconciled', label: 'Reconciled Status', formatter: boolFormatter },
      { field: 'matchedTxType', label: 'Matched Record Type' },
      { field: 'matchedTxId', label: 'Matched Record ID' },
    ];
  }

  if (resolvedType === 'PARTY') {
    return [
      { field: 'code', label: 'Party Code' },
      { field: 'name', label: 'Party Name' },
      { field: 'type', label: 'Party Type' },
      { field: 'gstin', label: 'GSTIN' },
      { field: 'gstCategory', label: 'GST Category' },
      { field: 'pan', label: 'PAN' },
      { field: 'phone', label: 'Phone / Mobile' },
      { field: 'email', label: 'Email' },
      { field: 'address', label: 'Address' },
      { field: 'state', label: 'State' },
      { field: 'creditLimit', label: 'Credit Limit', formatter: currencyFormatter },
      { field: 'creditDays', label: 'Credit Days' },
      { field: 'openingBalance', label: 'Opening Balance', formatter: currencyFormatter },
      { field: 'balanceType', label: 'Balance Dr/Cr' },
    ];
  }

  if (resolvedType === 'ITEM') {
    return [
      { field: 'code', label: 'Item Code / SKU' },
      { field: 'name', label: 'Item Name' },
      { field: 'itemType', label: 'Item Type' },
      { field: 'hsnSacCode', label: 'HSN / SAC Code' },
      { field: 'category', label: 'Category' },
      { field: 'unit', label: 'Unit' },
      { field: 'purchasePrice', label: 'Purchase Rate', formatter: currencyFormatter },
      { field: 'salesPrice', label: 'Sales Rate', formatter: currencyFormatter },
      { field: 'mrp', label: 'MRP', formatter: currencyFormatter },
      { field: 'taxRate', label: 'GST Rate (%)' },
      { field: 'currentStock', label: 'Current Stock Qty', formatter: qtyFormatter },
      { field: 'minStockLevel', label: 'Reorder / Min Level', formatter: qtyFormatter },
      { field: 'barcode', label: 'Barcode' },
      { field: 'location', label: 'Warehouse Location' },
    ];
  }

  if (resolvedType === 'SOCIETY_BILL') {
    return [
      { field: 'billNumber', label: 'Bill Number' },
      { field: 'billingPeriodLabel', label: 'Billing Period' },
      { field: 'billDate', label: 'Bill Date' },
      { field: 'dueDate', label: 'Due Date' },
      { field: 'wingName', label: 'Wing' },
      { field: 'unitNumber', label: 'Flat / Unit #' },
      { field: 'memberName', label: 'Member Name' },
      { field: 'currentChargesTotal', label: 'Current Charges', formatter: currencyFormatter },
      { field: 'totalTax', label: 'GST / Tax Total', formatter: currencyFormatter },
      { field: 'lateFeeApplied', label: 'Late Fee', formatter: currencyFormatter },
      { field: 'grandTotal', label: 'Grand Total', formatter: currencyFormatter },
      { field: 'amountPaid', label: 'Amount Paid', formatter: currencyFormatter },
      { field: 'status', label: 'Bill Status' },
      { field: 'notes', label: 'Notes' },
    ];
  }

  // SOCIETY_RECEIPT
  return [
    { field: 'receiptNumber', label: 'Receipt Number' },
    { field: 'date', label: 'Receipt Date' },
    { field: 'billNumber', label: 'Against Bill #' },
    { field: 'unitNumber', label: 'Flat / Unit #' },
    { field: 'memberName', label: 'Member Name' },
    { field: 'amount', label: 'Principal Amount', formatter: currencyFormatter },
    { field: 'lateFeeCollected', label: 'Late Fee Collected', formatter: currencyFormatter },
    { field: 'totalReceived', label: 'Total Received', formatter: currencyFormatter },
    { field: 'paymentMode', label: 'Payment Mode' },
    { field: 'depositAccountName', label: 'Deposit Account' },
    { field: 'referenceNo', label: 'Reference #' },
    { field: 'narration', label: 'Narration' },
  ];
}

function computeLineItemDiffs(
  oldObj: any,
  newObj: any,
  resolvedType: AuditEntityType
): AuditLineItemDiff[] {
  if (resolvedType !== 'SALES_INVOICE' && resolvedType !== 'PURCHASE_BILL' && resolvedType !== 'SOCIETY_BILL') {
    return [];
  }
  const rawOld = resolvedType === 'SOCIETY_BILL' ? oldObj?.lines : oldObj?.items;
  const rawNew = resolvedType === 'SOCIETY_BILL' ? newObj?.lines : newObj?.items;
  const oldItems: any[] = Array.isArray(rawOld) ? rawOld : [];
  const newItems: any[] = Array.isArray(rawNew) ? rawNew : [];
  if (oldItems.length === 0 && newItems.length === 0) return [];

  const getName = (line: any) => String(line?.itemName || line?.headName || line?.description || 'Item');
  const getQty = (line: any) => Number(line?.quantity ?? 1);
  const getRate = (line: any) => Number(line?.rate ?? line?.amount ?? 0);
  const getDisc = (line: any) => Number(line?.discountPercent ?? 0);
  const getTax = (line: any) => Number(line?.taxRate ?? line?.gstRate ?? 0);
  const getTotal = (line: any) => Number(line?.totalAmount ?? line?.amount ?? 0);

  const matchedNewIndices = new Set<number>();
  const matchedPairs: Array<{ oldIdx: number; newIdx: number }> = [];

  // Pass 1: Match by exact line id
  oldItems.forEach((oldLine, oldIdx) => {
    if (!oldLine?.id) return;
    const newIdx = newItems.findIndex((nl, idx) => !matchedNewIndices.has(idx) && nl?.id === oldLine.id);
    if (newIdx >= 0) {
      matchedNewIndices.add(newIdx);
      matchedPairs.push({ oldIdx, newIdx });
    }
  });

  // Pass 2: Match remaining by itemId or normalized itemName
  const matchedOldIndices = new Set(matchedPairs.map((p) => p.oldIdx));
  oldItems.forEach((oldLine, oldIdx) => {
    if (matchedOldIndices.has(oldIdx)) return;
    const oldItemId = oldLine?.itemId || oldLine?.headId;
    const oldNameKey = getName(oldLine).trim().toLowerCase();
    const newIdx = newItems.findIndex((nl, idx) => {
      if (matchedNewIndices.has(idx)) return false;
      const newItemId = nl?.itemId || nl?.headId;
      if (oldItemId && newItemId && oldItemId === newItemId) return true;
      return getName(nl).trim().toLowerCase() === oldNameKey;
    });
    if (newIdx >= 0) {
      matchedNewIndices.add(newIdx);
      matchedOldIndices.add(oldIdx);
      matchedPairs.push({ oldIdx, newIdx });
    }
  });

  const rows: AuditLineItemDiff[] = [];

  // Render matched & removed in old order, then newly added
  const pairByOldIdx = new Map(matchedPairs.map((p) => [p.oldIdx, p.newIdx]));

  oldItems.forEach((oldLine, oldIdx) => {
    const newIdx = pairByOldIdx.get(oldIdx);
    if (newIdx === undefined) {
      rows.push({
        key: `rem_${oldIdx}_${oldLine?.id || getName(oldLine)}`,
        status: 'REMOVED',
        itemName: getName(oldLine),
        hsnSacCode: oldLine?.hsnSacCode,
        unit: oldLine?.unit,
        oldQty: getQty(oldLine),
        oldRate: getRate(oldLine),
        oldDiscount: getDisc(oldLine),
        oldTaxRate: getTax(oldLine),
        oldTotal: getTotal(oldLine),
        qtyChanged: true,
        rateChanged: true,
        taxOrDiscChanged: false,
      });
    } else {
      const newLine = newItems[newIdx];
      const oq = getQty(oldLine);
      const nq = getQty(newLine);
      const or = getRate(oldLine);
      const nr = getRate(newLine);
      const od = getDisc(oldLine);
      const nd = getDisc(newLine);
      const ot = getTax(oldLine);
      const nt = getTax(newLine);
      const oTot = getTotal(oldLine);
      const nTot = getTotal(newLine);
      const qtyChanged = Math.abs(oq - nq) > 0.0005;
      const rateChanged = Math.abs(or - nr) > 0.005;
      const taxOrDiscChanged =
        Math.abs(od - nd) > 0.005 ||
        Math.abs(ot - nt) > 0.005 ||
        Math.abs(oTot - nTot) > 0.005;
      const metaChanged =
        getName(oldLine) !== getName(newLine) ||
        (oldLine?.batchNumber || '') !== (newLine?.batchNumber || '') ||
        (oldLine?.godownId || '') !== (newLine?.godownId || '');

      rows.push({
        key: `mod_${oldIdx}_${newIdx}_${newLine?.id || getName(newLine)}`,
        status: qtyChanged || rateChanged || taxOrDiscChanged || metaChanged ? 'MODIFIED' : 'UNCHANGED',
        itemName: getName(newLine),
        hsnSacCode: newLine?.hsnSacCode || oldLine?.hsnSacCode,
        unit: newLine?.unit || oldLine?.unit,
        oldQty: oq,
        newQty: nq,
        oldRate: or,
        newRate: nr,
        oldDiscount: od,
        newDiscount: nd,
        oldTaxRate: ot,
        newTaxRate: nt,
        oldTotal: oTot,
        newTotal: nTot,
        qtyChanged,
        rateChanged,
        taxOrDiscChanged,
      });
    }
  });

  newItems.forEach((newLine, newIdx) => {
    if (matchedNewIndices.has(newIdx)) return;
    rows.push({
      key: `add_${newIdx}_${newLine?.id || getName(newLine)}`,
      status: 'ADDED',
      itemName: getName(newLine),
      hsnSacCode: newLine?.hsnSacCode,
      unit: newLine?.unit,
      newQty: getQty(newLine),
      newRate: getRate(newLine),
      newDiscount: getDisc(newLine),
      newTaxRate: getTax(newLine),
      newTotal: getTotal(newLine),
      qtyChanged: true,
      rateChanged: true,
      taxOrDiscChanged: false,
    });
  });

  return rows;
}

/**
 * Full inspection helper used by AuditLogView's Before vs. After Visual Diff Inspector
 */
export function computeFullAuditFieldInspection(
  oldObj: any,
  newObj: any,
  entityType?: AuditEntityType
): AuditFieldInspectionResult {
  const resolvedType = entityType || inferAuditEntityType(newObj || oldObj);
  if (!oldObj || !newObj) {
    return {
      entityType: resolvedType,
      changedFields: [],
      unchangedFields: [],
      lineItemDiffs: [],
      netFinancialImpact: 0,
      isFinancialEntity: false,
    };
  }

  const changedFields: AuditFieldDiff[] = [];
  const unchangedFields: AuditUnchangedField[] = [];
  const specs = getFieldSpecsForEntity(resolvedType);

  specs.forEach(({ field, label, formatter }) => {
    const rawOld = oldObj[field];
    const rawNew = newObj[field];
    const bothEmpty =
      (rawOld === undefined || rawOld === null || rawOld === '') &&
      (rawNew === undefined || rawNew === null || rawNew === '');
    if (bothEmpty) return;

    const valOld = formatter
      ? formatter(rawOld)
      : rawOld === undefined || rawOld === null || rawOld === ''
        ? '—'
        : rawOld;
    const valNew = formatter
      ? formatter(rawNew)
      : rawNew === undefined || rawNew === null || rawNew === ''
        ? '—'
        : rawNew;

    if (JSON.stringify(valOld) !== JSON.stringify(valNew)) {
      changedFields.push({ field, label, oldValue: valOld, newValue: valNew });
    } else {
      unchangedFields.push({ field, label, value: valNew });
    }
  });

  // Voucher entries diff
  if (resolvedType === 'VOUCHER') {
    const oldEntries = Array.isArray(oldObj.entries) ? oldObj.entries : [];
    const newEntries = Array.isArray(newObj.entries) ? newObj.entries : [];
    const formatEntry = (e: any) =>
      `${e.accountName || e.accountId || 'Account'}: Dr ${Number(e.debit || 0).toFixed(2)} / Cr ${Number(e.credit || 0).toFixed(2)}`;
    if (JSON.stringify(oldEntries) !== JSON.stringify(newEntries)) {
      changedFields.push({
        field: 'entries',
        label: 'Debit/Credit Accounting Legs',
        oldValue: oldEntries.map(formatEntry).join(' | ') || 'None',
        newValue: newEntries.map(formatEntry).join(' | ') || 'None',
      });
    } else if (newEntries.length > 0) {
      unchangedFields.push({
        field: 'entries',
        label: 'Debit/Credit Accounting Legs',
        value: newEntries.map(formatEntry).join(' | '),
      });
    }
  }

  const lineItemDiffs = computeLineItemDiffs(oldObj, newObj, resolvedType);

  let netFinancialImpact = 0;
  let isFinancialEntity = true;
  if (resolvedType === 'SALES_INVOICE' || resolvedType === 'PURCHASE_BILL' || resolvedType === 'SOCIETY_BILL') {
    const grandDelta = Number(newObj.grandTotal ?? 0) - Number(oldObj.grandTotal ?? 0);
    if (Math.abs(grandDelta) >= 0.005) {
      netFinancialImpact = Math.round(grandDelta * 100) / 100;
    } else {
      const paidDelta = Number(newObj.amountPaid ?? 0) - Number(oldObj.amountPaid ?? 0);
      netFinancialImpact = Math.abs(paidDelta) >= 0.005 ? Math.round(paidDelta * 100) / 100 : 0;
    }
  } else if (resolvedType === 'VOUCHER') {
    netFinancialImpact = Math.round((Number(newObj.totalAmount ?? 0) - Number(oldObj.totalAmount ?? 0)) * 100) / 100;
  } else if (resolvedType === 'BANK_TRANSACTION') {
    netFinancialImpact = Math.round((Number(newObj.amount ?? 0) - Number(oldObj.amount ?? 0)) * 100) / 100;
  } else if (resolvedType === 'SOCIETY_RECEIPT') {
    const newAmt = Number(newObj.totalReceived ?? newObj.amount ?? 0);
    const oldAmt = Number(oldObj.totalReceived ?? oldObj.amount ?? 0);
    netFinancialImpact = Math.round((newAmt - oldAmt) * 100) / 100;
  } else if (resolvedType === 'PARTY') {
    netFinancialImpact = Math.round((Number(newObj.openingBalance ?? 0) - Number(oldObj.openingBalance ?? 0)) * 100) / 100;
  } else if (resolvedType === 'ITEM') {
    const oldVal = Number(oldObj.currentStock ?? 0) * Number(oldObj.purchasePrice ?? 0);
    const newVal = Number(newObj.currentStock ?? 0) * Number(newObj.purchasePrice ?? 0);
    netFinancialImpact = Math.round((newVal - oldVal) * 100) / 100;
  } else {
    isFinancialEntity = false;
  }

  return {
    entityType: resolvedType,
    changedFields,
    unchangedFields,
    lineItemDiffs,
    netFinancialImpact,
    isFinancialEntity,
  };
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
  const inspection = computeFullAuditFieldInspection(oldObj, newObj, resolvedType);
  const diffs = [...inspection.changedFields];

  if (resolvedType === 'SALES_INVOICE' || resolvedType === 'PURCHASE_BILL') {
    const oldItems = Array.isArray(oldObj.items) ? oldObj.items : [];
    const newItems = Array.isArray(newObj.items) ? newObj.items : [];
    const formatLine = (i: any) =>
      `${i.itemName || 'Item'} (Qty: ${i.quantity ?? 0} ${i.unit || ''}, Rate: ${Number(i.rate ?? 0).toFixed(2)}, Disc: ${Number(i.discountPercent ?? 0)}%, Tax: ${Number(i.taxRate ?? 0)}%, Total: ${Number(i.totalAmount ?? 0).toFixed(2)})`;

    if (oldItems.length !== newItems.length) {
      diffs.push({
        field: 'items',
        label: 'Line Items',
        oldValue: `${oldItems.length} item(s): ${oldItems.map(formatLine).join(' | ') || 'None'}`,
        newValue: `${newItems.length} item(s): ${newItems.map(formatLine).join(' | ') || 'None'}`,
      });
    } else if (inspection.lineItemDiffs.some((r) => r.status !== 'UNCHANGED')) {
      diffs.push({
        field: 'items',
        label: 'Items & Rates Breakdown',
        oldValue: oldItems.map(formatLine).join(' | '),
        newValue: newItems.map(formatLine).join(' | '),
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
  let updatedBankStatements = Array.isArray(data.bankStatements) ? [...data.bankStatements] : [];
  let updatedParties = Array.isArray(data.parties) ? [...data.parties] : [];
  let updatedItems = Array.isArray(data.items) ? [...data.items] : [];
  let updatedSocietyBills = Array.isArray(data.societyBills) ? [...data.societyBills] : [];
  let updatedSocietyReceipts = Array.isArray(data.societyReceipts) ? [...data.societyReceipts] : [];

  if (itemToRestore.entityType === 'SALES_INVOICE') {
    const existingIdx = updatedInvoices.findIndex(i => i.id === rawData.id);
    if (existingIdx >= 0) updatedInvoices[existingIdx] = rawData;
    else updatedInvoices = [rawData, ...updatedInvoices];
  } else if (itemToRestore.entityType === 'PURCHASE_BILL') {
    const existingIdx = updatedPurchases.findIndex(p => p.id === rawData.id);
    if (existingIdx >= 0) updatedPurchases[existingIdx] = rawData;
    else updatedPurchases = [rawData, ...updatedPurchases];
  } else if (itemToRestore.entityType === 'VOUCHER') {
    const existingIdx = updatedVouchers.findIndex(v => v.id === rawData.id);
    if (existingIdx >= 0) updatedVouchers[existingIdx] = rawData;
    else updatedVouchers = [rawData, ...updatedVouchers];
  } else if (itemToRestore.entityType === 'BANK_TRANSACTION') {
    if (rawData?.isBatch && Array.isArray(rawData.lines)) {
      const existingIds = new Set(updatedBankStatements.map(b => b.id));
      const toRestore = rawData.lines.filter((l: any) => l?.id && !existingIds.has(l.id));
      updatedBankStatements = [...toRestore, ...updatedBankStatements];
    } else {
      const existingIdx = updatedBankStatements.findIndex(b => b.id === rawData.id);
      if (existingIdx >= 0) updatedBankStatements[existingIdx] = rawData;
      else updatedBankStatements = [rawData, ...updatedBankStatements];
    }
  } else if (itemToRestore.entityType === 'PARTY') {
    const existingIdx = updatedParties.findIndex(p => p.id === rawData.id);
    if (existingIdx >= 0) updatedParties[existingIdx] = rawData;
    else updatedParties = [...updatedParties, rawData];
  } else if (itemToRestore.entityType === 'ITEM') {
    const existingIdx = updatedItems.findIndex(i => i.id === rawData.id);
    if (existingIdx >= 0) updatedItems[existingIdx] = rawData;
    else updatedItems = [...updatedItems, rawData];
  } else if (itemToRestore.entityType === 'SOCIETY_BILL') {
    const { _linkedInvoice, _linkedReceipts, _linkedVouchers, ...cleanBill } = rawData;
    const existingIdx = updatedSocietyBills.findIndex(b => b.id === cleanBill.id);
    if (existingIdx >= 0) updatedSocietyBills[existingIdx] = cleanBill;
    else updatedSocietyBills = [cleanBill, ...updatedSocietyBills];
    if (_linkedInvoice && !updatedInvoices.some(i => i.id === _linkedInvoice.id)) {
      updatedInvoices = [_linkedInvoice, ...updatedInvoices];
    }
    if (Array.isArray(_linkedReceipts)) {
      _linkedReceipts.forEach((rc: any) => {
        if (rc?.id && !updatedSocietyReceipts.some(r => r.id === rc.id)) {
          updatedSocietyReceipts = [rc, ...updatedSocietyReceipts];
        }
      });
    }
    if (Array.isArray(_linkedVouchers)) {
      _linkedVouchers.forEach((v: any) => {
        if (v?.id && !updatedVouchers.some(x => x.id === v.id)) {
          updatedVouchers = [v, ...updatedVouchers];
        }
      });
    }
  } else if (itemToRestore.entityType === 'SOCIETY_RECEIPT') {
    const { _linkedVouchers, ...cleanReceipt } = rawData;
    const existingIdx = updatedSocietyReceipts.findIndex(r => r.id === cleanReceipt.id);
    if (existingIdx >= 0) updatedSocietyReceipts[existingIdx] = cleanReceipt;
    else updatedSocietyReceipts = [cleanReceipt, ...updatedSocietyReceipts];
    if (Array.isArray(_linkedVouchers)) {
      _linkedVouchers.forEach((v: any) => {
        if (v?.id && !updatedVouchers.some(x => x.id === v.id)) {
          updatedVouchers = [v, ...updatedVouchers];
        }
      });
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
      bankStatements: updatedBankStatements,
      parties: updatedParties,
      items: updatedItems,
      societyBills: updatedSocietyBills,
      societyReceipts: updatedSocietyReceipts,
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
