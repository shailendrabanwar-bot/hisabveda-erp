import React, { useState } from 'react';
import { ShoppingBag, Plus, Trash2, X, Calculator, ArrowRight, FileCheck, CheckCircle2, UserPlus, PackagePlus, Sparkles, FileText, AlertCircle, Warehouse, Smartphone, ScanBarcode, ShieldCheck } from 'lucide-react';
import { AppData, PurchaseInvoice, InvoiceItem, PartyMaster, ItemMaster, PurchaseOrder, UserRole, SerialImeiEntry, SerialNumberRecord } from '../../types';
import { formatCurrency } from '../../utils/storage';
import {
  generateNextNumber,
  isDateLockedByBooksLock,
  getCashLedgers,
  getBankLedgers,
  isBankPaymentMode
} from '../../utils/accounting';
import { loadAppConfig } from '../../utils/appConfig';
import { getFinancialYearRange, isDateInFinancialYear, isOptionalGstinValid } from '../../utils/fiscalYear';
import { ensureGodowns, resolveDefaultGodownId } from '../../utils/inventoryBatches';
import { normalizeSerialToken, validateSerialEntriesNoDuplicates } from '../../utils/serialImei';
import { QuickAddPartyModal } from '../Common/QuickAddPartyModal';
import { QuickAddStockItemModal } from '../Common/QuickAddStockItemModal';
import { SearchableItemSelect } from '../Common/SearchableItemSelect';
import { SearchablePartySelect } from '../Common/SearchablePartySelect';
import { PurchaseBillPDFImporter } from './PurchaseBillPDFImporter';
import { resolveCompanyTaxProfile, getCurrencySymbol } from '../../utils/companyProfile';
import { resolveIsInterStateSupply } from '../../utils/gstAuditEngine';

interface PurchaseBillModalProps {
  data: AppData;
  isHindi: boolean;
  editingBill?: PurchaseInvoice | null;
  selectedPOForConversion?: PurchaseOrder | null;
  prefilledImportData?: {
    partyId: string;
    supplierInvoiceNo: string;
    date: string;
    dueDate: string;
    items: InvoiceItem[];
    roundOff?: number;
    notes: string;
    createdVendorName?: string;
    createdItemsCount?: number;
    newParty?: PartyMaster;
    newItems?: ItemMaster[];
  } | null;
  onSaveBill: (bill: PurchaseInvoice) => void;
  onClose: () => void;
  onAddParty?: (party: PartyMaster) => void;
  onAddItem?: (item: ItemMaster) => void;
  allowAiScanner?: boolean;
  aiScannerLockReason?: 'NONE' | 'PLAN_UPGRADE' | 'AMC_EXPIRED' | 'TRIAL_EXPIRED';
  onUpgradePlan?: () => void;
  onScanVaultUpdated?: () => void;
  activeUserRole?: UserRole;
  onRecordAuditLog?: (action: string, details: string) => void;
}

export const PurchaseBillModal: React.FC<PurchaseBillModalProps> = ({
  data,
  isHindi,
  editingBill,
  selectedPOForConversion,
  prefilledImportData,
  onSaveBill,
  onClose,
  onAddParty,
  onAddItem,
  allowAiScanner = true,
  aiScannerLockReason = 'NONE',
  onUpgradePlan,
  onScanVaultUpdated,
  activeUserRole,
  onRecordAuditLog
}) => {
  const currency = data.company.currency;
  const currencySymbol = getCurrencySymbol(currency);
  const taxProfile = resolveCompanyTaxProfile(data.company);
  const gstActive = taxProfile.gstEnabled;
  const showCess = taxProfile.isRegularGst && taxProfile.cessEnabled;
  const companyState = data.company.state;
  const vendors = data.parties.filter(p => p.type === 'VENDOR' || p.type === 'BOTH');
  const fyRange = getFinancialYearRange(data.company.financialYearStart);
  const todayIso = new Date().toISOString().split('T')[0];
  const defaultActiveDate = isDateInFinancialYear(todayIso, fyRange.fyStart) ? todayIso : fyRange.fyEnd;

  const defaultBillNo = editingBill 
    ? editingBill.billNumber 
    : generateNextNumber('PB', data.purchaseInvoices || []);

  const [billNumber, setBillNumber] = useState(defaultBillNo);
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState(
    editingBill ? editingBill.supplierInvoiceNo : (prefilledImportData?.supplierInvoiceNo || (selectedPOForConversion ? `INV-PO-${selectedPOForConversion.poNumber}` : ''))
  );
  const [date, setDate] = useState(editingBill ? editingBill.date : (prefilledImportData?.date || defaultActiveDate));
  const [dueDate, setDueDate] = useState(() => {
    if (editingBill) return editingBill.dueDate;
    if (prefilledImportData?.dueDate) return prefilledImportData.dueDate;
    const base = new Date(defaultActiveDate);
    base.setDate(base.getDate() + 30);
    return base.toISOString().split('T')[0];
  });
  const [validationError, setValidationError] = useState<string | null>(null);

  const defaultPartyId = editingBill
    ? editingBill.partyId
    : (prefilledImportData?.partyId || (selectedPOForConversion ? selectedPOForConversion.partyId : ''));

  const appConfig = loadAppConfig();
  const accountsOnly = Boolean(appConfig.accountingWithoutInventory);
  const batchGodownActive = taxProfile.batchGodownEnabled || Boolean(appConfig.maintainBatches);
  const serialImeiActive = appConfig.industryPreset === 'ELECTRONICS_MOBILE' || Boolean(appConfig.enableSerialImei);
  const cashLedgers = getCashLedgers(data);
  const bankLedgers = getBankLedgers(data);
  const godowns = ensureGodowns(data.godowns);
  const [godownId, setGodownId] = useState<string>(() => editingBill?.godownId || resolveDefaultGodownId(godowns));
  const selectedGodown = godowns.find(g => g.id === godownId) || godowns[0];
  const [partyId, setPartyId] = useState(defaultPartyId);
  const [notes, setNotes] = useState(editingBill ? (editingBill.notes || '') : (prefilledImportData?.notes || ''));
  const [roundOff, setRoundOff] = useState<number>(editingBill ? (editingBill.roundOff || 0) : (prefilledImportData?.roundOff || 0));
  const [amountPaid, setAmountPaid] = useState(editingBill ? editingBill.amountPaid : 0);
  const [status, setStatus] = useState<'PAID' | 'PARTIAL' | 'UNPAID'>(editingBill ? editingBill.status : 'UNPAID');
  const [paymentMode, setPaymentMode] = useState<string>(() => {
    if (editingBill?.paymentMode) return editingBill.paymentMode;
    if ((editingBill?.amountPaid || 0) > 0 || editingBill?.status === 'PAID') return 'CASH';
    return 'CREDIT';
  });
  const [paymentAccountId, setPaymentAccountId] = useState<string>(() => {
    if (editingBill?.paymentAccountId) return editingBill.paymentAccountId;
    const initMode = editingBill?.paymentMode || (((editingBill?.amountPaid || 0) > 0 || editingBill?.status === 'PAID') ? 'CASH' : 'CREDIT');
    if (initMode === 'CREDIT') return '';
    return isBankPaymentMode(initMode) ? (bankLedgers[0]?.id || 'acc_bank') : (cashLedgers[0]?.id || 'acc_cash');
  });

  const [showPdfImporter, setShowPdfImporter] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(() => {
    if (prefilledImportData?.createdVendorName || (prefilledImportData?.createdItemsCount && prefilledImportData.createdItemsCount > 0)) {
      return `✨ AI Auto-Created: Vendor '${prefilledImportData.createdVendorName || 'New Vendor'}' & ${prefilledImportData.createdItemsCount || 0} Stock Items!`;
    }
    return null;
  });

  // Bulk IMEI / Serial Number Entry Modal States
  const [serialModalIdx, setSerialModalIdx] = useState<number | null>(null);
  const [srImei1, setSrImei1] = useState('');
  const [srImei2, setSrImei2] = useState('');
  const [srBulkText, setSrBulkText] = useState('');
  const [srShowBulk, setSrShowBulk] = useState(false);
  const [srError, setSrError] = useState<string | null>(null);
  const srImei1Ref = React.useRef<HTMLInputElement>(null);

  // Quick Add Modal States
  const [showQuickPartyModal, setShowQuickPartyModal] = useState(false);
  const [showQuickItemModal, setShowQuickItemModal] = useState(false);

  const handleQuickPartySaved = (newParty: PartyMaster) => {
    if (onAddParty) {
      onAddParty(newParty);
    }
    setPartyId(newParty.id);
  };

  const handleQuickItemSaved = (newItem: ItemMaster) => {
    if (onAddItem) {
      onAddItem(newItem);
    }
    const rate = newItem.purchasePrice || newItem.salesPrice || newItem.sellingPrice || 0;
    const tRate = gstActive ? (newItem.taxRate ?? newItem.gstRate ?? 0) : 0;
    const cRate = showCess ? (Number(newItem.cessRate) || 0) : 0;
    const lineSubtotal = 1 * rate;
    const tax = (lineSubtotal * tRate) / 100;
    const cessAmt = (lineSubtotal * cRate) / 100;
    const itemToAdd: InvoiceItem = {
      id: 'item_line_' + Date.now(),
      itemId: newItem.id,
      itemName: newItem.name,
      hsnSacCode: newItem.hsnSacCode || '',
      quantity: 1,
      unit: newItem.unit || 'PCS',
      rate: rate,
      discountPercent: 0,
      taxRate: tRate,
      taxAmount: Math.round(tax * 100) / 100,
      cessPercent: cRate > 0 ? cRate : undefined,
      cessAmount: cessAmt > 0 ? Math.round(cessAmt * 100) / 100 : undefined,
      totalAmount: Math.round((lineSubtotal + tax + cessAmt) * 100) / 100,
      brand: newItem.brand,
      modelVariant: newItem.modelVariant,
      warrantyMonths: newItem.warrantyMonths,
    };
    setItems(prev => [...prev, itemToAdd]);
  };

  const selectedParty = data.parties.find(p => p.id === partyId);

  // Initial Line Items
  const [items, setItems] = useState<InvoiceItem[]>(() => {
    if (editingBill && editingBill.items && editingBill.items.length > 0) {
      return editingBill.items;
    }
    if (prefilledImportData && prefilledImportData.items && prefilledImportData.items.length > 0) {
      return prefilledImportData.items;
    }
    if (selectedPOForConversion && selectedPOForConversion.items && selectedPOForConversion.items.length > 0) {
      return selectedPOForConversion.items;
    }
    return [
      {
        id: 'pb_item_1',
        itemId: '',
        itemName: '',
        hsnSacCode: '',
        quantity: 1,
        unit: '',
        rate: 0,
        discountPercent: 0,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 0
      }
    ];
  });

  const isInterState = selectedParty
    ? resolveIsInterStateSupply({
        companyGstin: data.company.gstin,
        companyState,
        companyStateCode: data.company.stateCode,
        partyGstin: selectedParty.gstin,
        partyState: selectedParty.state,
        partyStateCode: selectedParty.stateCode,
      })
    : false;

  // Item Calculations
  const updateItemRow = (index: number, field: keyof InvoiceItem, value: any) => {
    const updated = [...items];
    const item = { ...updated[index] };

    if (field === 'itemId') {
      const master = data.items.find(i => i.id === value);
      if (master) {
        item.itemId = master.id;
        item.itemName = master.name;
        item.hsnSacCode = master.hsnSacCode;
        item.unit = master.unit;
        item.rate = master.purchasePrice || master.salesPrice || 100;
        item.taxRate = gstActive ? (master.taxRate ?? master.gstRate ?? 0) : 0;
        item.cessPercent = showCess ? (Number(master.cessRate) || 0) : 0;
        item.brand = master.brand;
        item.modelVariant = master.modelVariant;
        item.warrantyMonths = master.warrantyMonths;
        item.serialEntries = undefined;
      }
    } else if (field === 'itemName') {
      item.itemName = value;
      const matchingMaster = data.items.find(i => i.name.trim().toLowerCase() === String(value).trim().toLowerCase());
      if (matchingMaster) {
        item.itemId = matchingMaster.id;
        if (matchingMaster.hsnSacCode && !item.hsnSacCode) item.hsnSacCode = matchingMaster.hsnSacCode;
        if (matchingMaster.unit && !item.unit) item.unit = matchingMaster.unit;
        item.brand = matchingMaster.brand;
        item.modelVariant = matchingMaster.modelVariant;
        item.warrantyMonths = matchingMaster.warrantyMonths;
      } else {
        // Generate a new unique itemId for this new stock item
        item.itemId = 'itm_custom_' + Date.now() + '_' + index;
      }
    } else {
      (item as any)[field] = value;
    }

    // Recalculate row
    const qty = Number(item.quantity) || 0;
    const rate = Number(item.rate) || 0;
    const disc = Number(item.discountPercent) || 0;
    const taxRate = gstActive ? (Number(item.taxRate) || 0) : 0;
    const cessPct = showCess ? (Number(item.cessPercent) || 0) : 0;

    const gross = qty * rate;
    const netBase = gross - (gross * (disc / 100));
    const tax = netBase * (taxRate / 100);
    const cessAmt = netBase * (cessPct / 100);

    item.taxRate = taxRate;
    item.taxAmount = Math.round(tax * 100) / 100;
    item.cessAmount = cessPct > 0 ? Math.round(cessAmt * 100) / 100 : undefined;
    item.totalAmount = Math.round((netBase + tax + cessAmt) * 100) / 100;

    updated[index] = item;
    setItems(updated);
  };

  const addItemRow = () => {
    const newIdx = items.length + 1;
    const newItem: InvoiceItem = {
      id: 'pb_item_' + Date.now() + '_' + newIdx,
      itemId: '',
      itemName: '',
      hsnSacCode: '',
      quantity: 1,
      unit: '',
      rate: 0,
      discountPercent: 0,
      taxRate: 0,
      taxAmount: 0,
      totalAmount: 0
    };
    setItems([...items, newItem]);
  };

  const removeItemRow = (index: number) => {
    if (items.length === 1) return;
    setItems(items.filter((_, i) => i !== index));
  };

  // Helper: Validate candidate IMEI entries for a row against data.serialNumbers AND other bill rows
  const validateCandidateSerialsForRow = (lineIdx: number, candidateEntries: SerialImeiEntry[]) => {
    const otherRowRecords: SerialNumberRecord[] = items.flatMap((row, rIdx) =>
      rIdx === lineIdx
        ? []
        : (row.serialEntries || []).map((se, sIdx) => ({
            id: se.id || `tmp_row_${rIdx}_${sIdx}`,
            itemId: row.itemId,
            itemName: row.itemName || `Row #${rIdx + 1}`,
            imei1: se.imei1,
            imei2: se.imei2,
            serialNumber: se.serialNumber,
            status: 'IN_STOCK' as const,
            sourceType: 'PURCHASE_BILL' as const,
          }))
    );
    return validateSerialEntriesNoDuplicates(
      candidateEntries,
      [...(data.serialNumbers || []), ...otherRowRecords],
      { ignorePurchaseBillId: editingBill?.id }
    );
  };

  const openSerialModalForRow = (idx: number) => {
    setSerialModalIdx(idx);
    setSrImei1('');
    setSrImei2('');
    setSrBulkText('');
    setSrShowBulk(false);
    setSrError(null);
    setTimeout(() => srImei1Ref.current?.focus(), 40);
  };

  const handleAddSerialToRow = () => {
    if (serialModalIdx === null) return;
    const row = items[serialModalIdx];
    if (!row) return;
    const clean1 = normalizeSerialToken(srImei1);
    const clean2 = normalizeSerialToken(srImei2);
    if (!clean1) {
      setSrError(isHindi ? 'कृपया IMEI-1 या सीरियल नंबर स्कैन/दर्ज करें।' : 'Please enter or scan IMEI-1 / Serial Number.');
      return;
    }
    const existing = row.serialEntries || [];
    const candidate: SerialImeiEntry = {
      id: `ser_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      imei1: clean1,
      imei2: clean2 || undefined,
      warrantyMonths: row.warrantyMonths,
    };
    const nextEntries = [...existing, candidate];
    const check = validateCandidateSerialsForRow(serialModalIdx, nextEntries);
    if (!check.ok) {
      setSrError(
        check.reason === 'WITHIN_BATCH'
          ? (isHindi ? `डुप्लीकेट IMEI/सीरियल: ${check.duplicateToken} इस आइटम में पहले से जुड़ा है।` : `Duplicate IMEI/Serial: ${check.duplicateToken} is already entered for this item.`)
          : (isHindi
              ? `डुप्लीकेट IMEI/सीरियल: ${check.duplicateToken} पहले से "${check.existingRecord?.itemName || 'रिकॉर्ड'}" में मौजूद है।`
              : `Duplicate IMEI/Serial: ${check.duplicateToken} already exists on "${check.existingRecord?.itemName || 'inventory'}".`)
      );
      return;
    }
    setSrError(null);
    updateItemRow(serialModalIdx, 'serialEntries', nextEntries);
    setSrImei1('');
    setSrImei2('');
    setTimeout(() => srImei1Ref.current?.focus(), 20);
  };

  const handleBulkPasteSerialsToRow = () => {
    if (serialModalIdx === null) return;
    const row = items[serialModalIdx];
    if (!row) return;
    const lines = srBulkText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) {
      setSrError(isHindi ? 'कम से कम एक IMEI/सीरियल पेस्ट करें।' : 'Paste at least one IMEI/Serial line.');
      return;
    }
    const parsed: SerialImeiEntry[] = [];
    for (const line of lines) {
      const parts = line.split(/[,\t;|/]+/).map((p) => normalizeSerialToken(p)).filter(Boolean);
      if (parts.length === 0) continue;
      parsed.push({
        id: `ser_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        imei1: parts[0],
        imei2: parts[1] || undefined,
        serialNumber: parts[2] || undefined,
        warrantyMonths: row.warrantyMonths,
      });
    }
    const nextEntries = [...(row.serialEntries || []), ...parsed];
    const check = validateCandidateSerialsForRow(serialModalIdx, nextEntries);
    if (!check.ok) {
      setSrError(
        check.reason === 'WITHIN_BATCH'
          ? (isHindi ? `डुप्लीकेट IMEI/सीरियल: ${check.duplicateToken}` : `Duplicate IMEI/Serial detected: ${check.duplicateToken}`)
          : (isHindi
              ? `IMEI/सीरियल ${check.duplicateToken} पहले से "${check.existingRecord?.itemName || 'इन्वेंटरी'}" में मौजूद है।`
              : `IMEI/Serial ${check.duplicateToken} already exists on "${check.existingRecord?.itemName || 'inventory'}".`)
      );
      return;
    }
    setSrError(null);
    updateItemRow(serialModalIdx, 'serialEntries', nextEntries);
    setSrBulkText('');
    setSrShowBulk(false);
  };

  // Grand Totals (strict 2-decimal double entry balance)
  const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
  const grossSubtotal = round2(items.reduce((acc, i) => acc + ((Number(i.quantity) || 0) * (Number(i.rate) || 0)), 0));
  const totalDiscount = round2(items.reduce((acc, i) => {
    const gross = (Number(i.quantity) || 0) * (Number(i.rate) || 0);
    return acc + (gross * ((Number(i.discountPercent) || 0) / 100));
  }, 0));
  const subtotal = round2(grossSubtotal - totalDiscount);

  const totalTax = gstActive ? round2(items.reduce((acc, i) => acc + (Number(i.taxAmount) || 0), 0)) : 0;
  const totalCess = showCess ? round2(items.reduce((acc, i) => acc + (Number(i.cessAmount) || 0), 0)) : 0;
  const cgstAmount = !gstActive || isInterState ? 0 : round2(totalTax / 2);
  const sgstAmount = !gstActive || isInterState ? 0 : round2(totalTax - cgstAmount);
  const igstAmount = !gstActive || !isInterState ? 0 : totalTax;
  const baseTotal = round2(subtotal + cgstAmount + sgstAmount + igstAmount + totalCess);
  const grandTotal = Math.max(0, round2(baseTotal + (Number(roundOff) || 0)));
  const exactRoundOff = Math.round((grandTotal - baseTotal) * 100) / 100;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    const appConfig = loadAppConfig();

    if (!partyId || !selectedParty) {
      setValidationError(isHindi ? 'कृपया विक्रेता / सप्लायर चुनें।' : 'Please select a Vendor / Supplier.');
      return;
    }
    const vendorGstinCheck = isOptionalGstinValid(selectedParty.gstin);
    if (!vendorGstinCheck.valid) {
      setValidationError(isHindi ? (vendorGstinCheck.errorHindi || 'विक्रेता GSTIN अमान्य है।') : (vendorGstinCheck.error || 'Vendor GSTIN is invalid.'));
      return;
    }
    if (!billNumber.trim() || !supplierInvoiceNo.trim()) {
      setValidationError(isHindi ? 'सिस्टम रेफ नं. और सप्लायर बिल नंबर दोनों आवश्यक हैं।' : 'System Purchase Ref # and Supplier Invoice # are required.');
      return;
    }
    if (!isDateInFinancialYear(date, fyRange.fyStart)) {
      setValidationError(
        isHindi
          ? `अमान्य परचेज तिथि (${date}): बिल दिनांक सक्रिय वित्तीय वर्ष ${fyRange.label} (${fyRange.displayRange}) के भीतर होना चाहिए।`
          : `Out-of-FY Purchase Date (${date}): Bill date must fall within active ${fyRange.label} (${fyRange.displayRange}).`
      );
      return;
    }
    if (isDateLockedByBooksLock(date, appConfig.booksLockDate)) {
      setValidationError(
        isHindi
          ? `लेखा पुस्तकें लॉक हैं: ${appConfig.booksLockDate} या उससे पहले की तिथि में परचेज बिल दर्ज/संपादित नहीं किया जा सकता।`
          : `Books Locked: Bills dated on or before ${appConfig.booksLockDate} are frozen in Settings.`
      );
      return;
    }
    if (dueDate && dueDate < date) {
      setValidationError(isHindi ? 'भुगतान देय तिथि (Due Date) खरीद तिथि से पहले की नहीं हो सकती।' : 'Payment Due Date cannot be earlier than Purchase Date.');
      return;
    }
    if (items.length === 0 || items.some(it => !it.itemName.trim() || Number(it.quantity) <= 0 || Number(it.rate) < 0 || Number(it.taxRate) < 0 || Number(it.discountPercent) < 0 || Number(it.discountPercent) > 100)) {
      setValidationError(isHindi ? 'सभी आइटम का नाम, मात्रा (> 0), दर (>= 0) और टैक्स (>= 0%) सही होने चाहिए।' : 'Every line item must have valid name, Quantity > 0, Rate >= 0, and Tax Rate >= 0.');
      return;
    }
    if (gstActive && appConfig.hsnMandatory && items.some(it => (it.hsnSacCode || '').trim().length < 4)) {
      setValidationError(isHindi ? 'सेटिंग्स में HSN/SAC अनिवार्य है — प्रत्येक आइटम में कम से कम 4 अंकों का HSN/SAC कोड भरें।' : 'HSN/SAC code (min 4 characters) is mandatory per Settings.');
      return;
    }
    if (grandTotal <= 0) {
      setValidationError(isHindi ? `बिल की कुल राशि ${currencySymbol}0 से अधिक होनी चाहिए।` : 'Grand Total must be greater than zero.');
      return;
    }
    if (amountPaid < 0 || amountPaid > grandTotal) {
      setValidationError(isHindi ? 'अदा की गई राशि 0 से कम या कुल बिल से अधिक नहीं हो सकती।' : 'Amount Paid cannot be negative or exceed Grand Total.');
      return;
    }
    const duplicateVendorBill = (data.purchaseInvoices || []).some(
      b =>
        b.id !== editingBill?.id &&
        b.partyId === partyId &&
        b.supplierInvoiceNo.trim().toLowerCase() === supplierInvoiceNo.trim().toLowerCase()
    );
    if (duplicateVendorBill) {
      setValidationError(
        isHindi
          ? `डुप्लीकेट बिल: सप्लायर बिल "${supplierInvoiceNo}" इस विक्रेता के लिए पहले से मौजूद है।`
          : `Duplicate Bill: Supplier Invoice "${supplierInvoiceNo}" already exists for this vendor.`
      );
      return;
    }

    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      const master = data.items.find(m => m.id === it.itemId);
      const entries = it.serialEntries || [];
      if (entries.length > 0) {
        const dup = validateCandidateSerialsForRow(idx, entries);
        if (!dup.ok) {
          setValidationError(
            dup.reason === 'WITHIN_BATCH'
              ? `Duplicate IMEI/Serial "${dup.duplicateToken}" on "${it.itemName}".`
              : `IMEI/Serial "${dup.duplicateToken}" already exists in inventory (${dup.existingRecord?.itemName || ''}).`
          );
          return;
        }
        if (Math.abs(entries.length - Number(it.quantity)) > 0.0001) {
          setValidationError(
            isHindi
              ? `"${it.itemName}" के लिए दर्ज IMEI की संख्या (${entries.length}) और खरीदी गई मात्रा (${it.quantity}) बराबर होनी चाहिए।`
              : `IMEI count (${entries.length}) for "${it.itemName}" must match purchased quantity (${it.quantity}).`
          );
          return;
        }
      } else if (master?.trackSerialImei && !accountsOnly) {
        setValidationError(
          isHindi
            ? `"${it.itemName}" पर IMEI/सीरियल ट्रैकिंग सक्रिय है — कृपया सभी ${it.quantity} यूनिट्स के IMEI/सीरियल दर्ज करें।`
            : `"${it.itemName}" requires IMEI / Serial entry for all ${it.quantity} purchased unit(s).`
        );
        return;
      }
    }

    let computedStatus = status;
    if (amountPaid >= grandTotal && grandTotal > 0) {
      computedStatus = 'PAID';
    } else if (amountPaid > 0 && amountPaid < grandTotal) {
      computedStatus = 'PARTIAL';
    } else if (amountPaid === 0) {
      computedStatus = 'UNPAID';
    }

    const sanitizedItems = items.map(it => {
      const master = data.items.find(m => m.id === it.itemId);
      return {
        ...it,
        taxRate: gstActive ? (Number(it.taxRate) || 0) : 0,
        taxAmount: gstActive ? (Number(it.taxAmount) || 0) : 0,
        cessPercent: showCess ? it.cessPercent : undefined,
        cessAmount: showCess ? it.cessAmount : undefined,
        godownId: it.godownId || godownId,
        brand: it.brand ?? master?.brand,
        modelVariant: it.modelVariant ?? master?.modelVariant,
        warrantyMonths: it.warrantyMonths ?? master?.warrantyMonths,
      };
    });

    const finalPaymentMode = amountPaid > 0
      ? (paymentMode && paymentMode !== 'CREDIT' ? paymentMode : 'CASH')
      : 'CREDIT';
    const finalPaymentAccountId = amountPaid > 0
      ? (paymentAccountId || (isBankPaymentMode(finalPaymentMode) ? (bankLedgers[0]?.id || 'acc_bank') : (cashLedgers[0]?.id || 'acc_cash')))
      : undefined;

    const newBill: PurchaseInvoice = {
      id: editingBill ? editingBill.id : 'pb_' + Date.now(),
      billNumber,
      supplierInvoiceNo: supplierInvoiceNo || `SUP-${billNumber}`,
      date,
      dueDate,
      godownId,
      godownName: selectedGodown?.name || 'Main Godown',
      partyId,
      partyName: selectedParty ? selectedParty.name : 'Vendor',
      partyGstin: selectedParty?.gstin || '',
      partyState: selectedParty?.state || companyState,
      isInterState: gstActive ? isInterState : false,
      items: sanitizedItems,
      subtotal: grossSubtotal,
      totalDiscount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      cessAmount: totalCess,
      totalTax,
      roundOff: exactRoundOff,
      grandTotal,
      amountPaid,
      paymentMode: finalPaymentMode,
      paymentAccountId: finalPaymentAccountId,
      status: computedStatus,
      poReferenceNo: selectedPOForConversion ? selectedPOForConversion.poNumber : editingBill?.poReferenceNo,
      notes
    };

    onSaveBill(newBill);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto animate-fadeIn">
      <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-[95vw] sm:w-full max-w-5xl mx-auto max-h-[90vh] overflow-y-auto p-4 sm:p-6 text-[var(--text-primary)] space-y-5 shadow-2xl my-auto box-border">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-primary)] pb-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="p-2 sm:p-2.5 hv-pill-amber border rounded-xl shrink-0">
              <ShoppingBag className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] leading-snug break-words">
                {editingBill 
                  ? (isHindi ? `परचेज बिल अपडेट करें (${editingBill.billNumber})` : `Edit Purchase Bill #${editingBill.billNumber}`)
                  : (isHindi ? 'नया परचेज बिल / खरीद प्रविष्टि दर्ज करें' : 'Record New Purchase Invoice / Bill')}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi ? 'विक्रेता (Vendor) से प्राप्त बिल, जीएसटी इनपुट टैक्स एवं स्टॉक इन्वेंटरी वृद्धि' : 'Log vendor bills, claim GST Input Tax Credit (ITC), and auto-update stock'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onAddParty && onAddItem && (
              <button
                type="button"
                onClick={() => {
                  if (!allowAiScanner) {
                    onUpgradePlan?.();
                    return;
                  }
                  setShowPdfImporter(true);
                }}
                className="flex items-center gap-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white hv-keep-white font-bold text-xs px-3 py-2 rounded-xl shadow transition cursor-pointer"
                title={!allowAiScanner ? (aiScannerLockReason === 'AMC_EXPIRED' ? 'Optional Annual AMC Renewal Required' : 'Business Pro Edition Required') : undefined}
              >
                <Sparkles className="w-4 h-4 text-amber-100" />
                <span>{isHindi ? '📄 PDF इंपोर्ट (AI Auto-Create)' : '📄 Import PDF Bill'}</span>
                {!allowAiScanner && (
                  <span className="text-[9px] bg-black/30 px-1.5 py-0.5 rounded font-black">
                    {aiScannerLockReason === 'AMC_EXPIRED' ? 'AMC' : 'PRO'}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] rounded-xl hover:bg-[var(--hover-surface)] transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {importNotice && (
          <div className="p-3 hv-pill-emerald border rounded-xl text-xs font-bold flex items-center justify-between shadow animate-fadeIn">
            <span>{importNotice}</span>
            <button
              type="button"
              onClick={() => setImportNotice(null)}
              className="p-1 hover:bg-emerald-500/20 rounded-lg transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {showPdfImporter && onAddParty && onAddItem && (
          <PurchaseBillPDFImporter
            data={data}
            isHindi={isHindi}
            activeUserRole={activeUserRole}
            allowAiScanner={allowAiScanner}
            aiScannerLockReason={aiScannerLockReason}
            onUpgradePlan={onUpgradePlan}
            onScanVaultUpdated={onScanVaultUpdated}
            onRecordAuditLog={onRecordAuditLog}
            onAddParty={onAddParty}
            onAddItem={onAddItem}
            onClose={() => setShowPdfImporter(false)}
            onImportComplete={(imported) => {
              setShowPdfImporter(false);
              setPartyId(imported.partyId);
              setSupplierInvoiceNo(imported.supplierInvoiceNo);
              setDate(imported.date);
              setDueDate(imported.dueDate);
              if (imported.items && imported.items.length > 0) {
                setItems(imported.items);
              }
              if (imported.roundOff !== undefined) {
                setRoundOff(imported.roundOff);
              }
              if (imported.notes) {
                setNotes(imported.notes);
              }
              if (imported.createdVendorName || (imported.createdItemsCount && imported.createdItemsCount > 0)) {
                setImportNotice(`✨ AI Auto-Created: Vendor '${imported.createdVendorName || 'Vendor'}' & ${imported.createdItemsCount || 0} Stock Items!`);
              }
            }}
          />
        )}

        <form onSubmit={handleSubmit} className="space-y-5 text-xs">
          {validationError && (
            <div className="p-3 hv-pill-rose border rounded-xl font-bold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{validationError}</span>
              </div>
              <button type="button" onClick={() => setValidationError(null)} className="opacity-80 hover:opacity-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {/* Top Invoice Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 hv-elevated p-4 rounded-xl border border-[var(--border-primary)]">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">System Purchase Ref #</label>
              <input
                type="text"
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono text-amber-500 font-bold"
                required
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">Supplier Bill / Invoice # *</label>
              <input
                type="text"
                value={supplierInvoiceNo}
                onChange={(e) => setSupplierInvoiceNo(e.target.value)}
                placeholder="e.g. SUPP-2026-99"
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-bold"
                required
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">Purchase Date *</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
                required
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">Payment Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5"
              />
            </div>
          </div>

          {/* Party Selection, Destination Godown & Tax Type */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 hv-elevated p-4 rounded-xl border border-[var(--border-primary)]">
            <div className="md:col-span-2">
              <div className="flex justify-between items-center mb-1">
                <label className="block text-[var(--text-secondary)] font-semibold">Select Vendor / Supplier *</label>
                <button
                  type="button"
                  onClick={() => setShowQuickPartyModal(true)}
                  className="text-[11px] hv-pill-amber border font-bold flex items-center gap-1 px-2 py-0.5 rounded-lg transition hover:opacity-90 cursor-pointer"
                >
                  <UserPlus className="w-3 h-3" />
                  <span>{isHindi ? '+ नया सप्लायर' : '+ Quick Vendor'}</span>
                </button>
              </div>
              <SearchablePartySelect
                parties={vendors}
                selectedPartyId={partyId}
                onSelectParty={(id) => setPartyId(id)}
                isHindi={isHindi}
                onAddNewParty={() => setShowQuickPartyModal(true)}
                placeholder={isHindi ? '🔍 सप्लायर / वेंडर चुनें या खोजें...' : '🔍 Search or select vendor / supplier...'}
              />
            </div>

            {accountsOnly ? (
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'बिलिंग मोड' : 'Accounting Mode'}
                </label>
                <div className="hv-pill-amber border p-2.5 rounded-xl text-xs font-bold text-center">
                  {isHindi ? 'केवल अकाउंटिंग (No Stock)' : 'Accounts Only (No Stock)'}
                </div>
              </div>
            ) : (batchGodownActive || godowns.length > 1) ? (
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'आवक गोदाम (Dest Godown)' : 'Receive into Godown'}
                </label>
                <select
                  value={godownId}
                  onChange={(e) => setGodownId(e.target.value)}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-cyan-500 font-semibold focus:border-cyan-500 focus:outline-none"
                >
                  {godowns.map(g => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>
            ) : null}

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">Tax Applicability</label>
              <div className="hv-input p-2.5 border border-[var(--border-subtle)] rounded-xl flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)] font-medium truncate">
                  {!gstActive ? 'Non-GST / Tax-Free' : (isInterState ? 'IGST' : 'CGST + SGST')}
                </span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${!gstActive ? 'hv-pill-slate' : (isInterState ? 'hv-pill-amber' : 'hv-pill-emerald')}`}>
                  {!gstActive ? 'EXEMPT' : (isInterState ? 'IGST' : 'INTRA')}
                </span>
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-[var(--text-primary)] uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-amber-500" />
                <span>{accountsOnly ? (isHindi ? `सेवा व खर्च विवरण (${items.length})` : `Expense & Service Particulars (${items.length})`) : `Line Items & Purchase Costing (${items.length})`}</span>
              </h4>

              <div className="flex items-center gap-2">
                {!accountsOnly && (
                  <button
                    type="button"
                    onClick={() => setShowQuickItemModal(true)}
                    className="flex items-center gap-1.5 text-xs font-bold hv-pill-emerald border hover:opacity-90 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    <span>{isHindi ? '+ नया स्टॉक (Item)' : '+ Quick Stock Item'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={addItemRow}
                  className="flex items-center gap-1.5 text-xs font-bold hv-pill-amber border hover:opacity-90 px-3 py-1.5 rounded-xl transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{accountsOnly ? (isHindi ? '+ नई लाइन जोड़ें' : '+ Add Particular Row') : (isHindi ? '+ नया आइटम जोड़ें' : '+ Add Item Line')}</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[var(--border-primary)]">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)] font-bold uppercase text-[10px] border-b border-[var(--border-primary)]">
                  <tr>
                    <th className="p-3">{accountsOnly ? (isHindi ? 'सेवा / खर्च विवरण (Particulars)' : 'Expense / Service Particulars') : 'Item Master'}</th>
                    {gstActive && <th className="p-3 w-20">HSN/SAC</th>}
                    {!accountsOnly && (batchGodownActive || items.some(i => i.batchNumber || i.expiryDate || i.mfgDate)) && (
                      <th className="p-3 min-w-[260px]">{isHindi ? 'बैच / Mfg / एक्सपायरी / MRP' : 'Batch / Mfg / Expiry / MRP'}</th>
                    )}
                    <th className="p-3 w-20">Qty</th>
                    <th className="p-3 w-28">Purchase Rate ({currency})</th>
                    {gstActive && <th className="p-3 w-20">Tax %</th>}
                    {showCess && <th className="p-3 w-20 text-amber-500">Cess %</th>}
                    {gstActive && <th className="p-3 w-28">Tax Amt</th>}
                    <th className="p-3 w-32 text-right">Total ({currency})</th>
                    <th className="p-3 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)] hv-surface">
                  {items.map((item, idx) => (
                    <tr key={item.id || idx} className="hover:bg-[var(--hover-surface)] transition">
                      <td className="p-2 min-w-[200px] space-y-1.5">
                        {accountsOnly ? (
                          <input
                            type="text"
                            value={item.itemName}
                            onChange={(e) => updateItemRow(idx, 'itemName', e.target.value)}
                            placeholder={isHindi ? 'खर्च / सेवा का विवरण लिखें...' : 'Enter expense / service description...'}
                            className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 text-xs font-medium focus:border-amber-500 focus:outline-none"
                          />
                        ) : (
                          <>
                            <SearchableItemSelect
                              items={data.items}
                              selectedItemId={item.itemId}
                              selectedItemName={item.itemName}
                              onSelectItem={(selectedMaster) => {
                                updateItemRow(idx, 'itemId', selectedMaster.id);
                              }}
                              currency={currency}
                              priceType="purchase"
                              isHindi={isHindi}
                              onAddNewItem={() => setShowQuickItemModal(true)}
                            />
                            {(() => {
                              const master = data.items.find(m => m.id === item.itemId);
                              const showSerialBtn = Boolean(
                                item.itemId &&
                                  (serialImeiActive || master?.trackSerialImei || (item.serialEntries && item.serialEntries.length > 0))
                              );
                              if (!showSerialBtn) return null;
                              const enteredCount = item.serialEntries?.length || 0;
                              const targetQty = Math.max(0, Math.floor(Number(item.quantity) || 0));
                              const isComplete = enteredCount > 0 && enteredCount === targetQty;
                              return (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openSerialModalForRow(idx)}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                                      isComplete
                                        ? 'hv-pill-emerald'
                                        : enteredCount > 0
                                        ? 'hv-pill-amber'
                                        : 'bg-violet-600/15 hover:bg-violet-600/25 border-violet-500/40 text-violet-500'
                                    }`}
                                  >
                                    <Smartphone className="w-3 h-3" />
                                    <span>
                                      {isHindi ? 'IMEI / सीरियल' : 'IMEI / Serials'} ({enteredCount}/{targetQty})
                                    </span>
                                  </button>
                                  {(item.warrantyMonths ?? master?.warrantyMonths) ? (
                                    <span className="text-[10px] font-bold text-emerald-500 flex items-center gap-0.5">
                                      <ShieldCheck className="w-3 h-3" />
                                      {item.warrantyMonths ?? master?.warrantyMonths}M Warranty
                                    </span>
                                  ) : null}
                                </div>
                              );
                            })()}
                          </>
                        )}
                      </td>
                      {gstActive && (
                        <td className="p-2">
                          <input
                            type="text"
                            value={item.hsnSacCode}
                            onChange={(e) => updateItemRow(idx, 'hsnSacCode', e.target.value)}
                            className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-2 text-center font-mono"
                          />
                        </td>
                      )}
                      {!accountsOnly && (batchGodownActive || items.some(i => i.batchNumber || i.expiryDate || i.mfgDate)) && (
                        <td className="p-2">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                            <input
                              type="text"
                              value={item.batchNumber || ''}
                              onChange={(e) => updateItemRow(idx, 'batchNumber', e.target.value)}
                              placeholder="Batch #"
                              className="hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1.5 text-[11px] text-indigo-500 font-mono"
                              title="Batch / Lot Number"
                            />
                            <input
                              type="date"
                              value={item.mfgDate || ''}
                              onChange={(e) => updateItemRow(idx, 'mfgDate', e.target.value)}
                              className="hv-input border border-[var(--border-subtle)] rounded-lg px-1 py-1.5 text-[10px] text-emerald-500 font-mono"
                              title="Mfg. Date"
                            />
                            <input
                              type="date"
                              value={item.expiryDate || ''}
                              onChange={(e) => updateItemRow(idx, 'expiryDate', e.target.value)}
                              className="hv-input border border-[var(--border-subtle)] rounded-lg px-1 py-1.5 text-[10px] text-rose-500 font-mono"
                              title="Expiry Date"
                            />
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={item.mrp ?? ''}
                              onChange={(e) => updateItemRow(idx, 'mrp', e.target.value === '' ? undefined : Number(e.target.value))}
                              placeholder="MRP"
                              className="hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1.5 text-[11px] text-cyan-500 font-mono text-right"
                              title="MRP"
                            />
                          </div>
                        </td>
                      )}
                      <td className="p-2">
                        <input
                          type="number"
                          min={1}
                          value={item.quantity}
                          onChange={(e) => updateItemRow(idx, 'quantity', Number(e.target.value))}
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-2 text-center font-bold"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min={0}
                          value={item.rate || ''}
                          placeholder="0"
                          onChange={(e) => updateItemRow(idx, 'rate', Number(e.target.value))}
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-2 text-right text-amber-500 font-mono font-bold"
                        />
                      </td>
                      {gstActive && (
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            value={item.taxRate}
                            onChange={(e) => updateItemRow(idx, 'taxRate', Number(e.target.value))}
                            className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-2 text-center"
                          />
                        </td>
                      )}
                      {showCess && (
                        <td className="p-2">
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={item.cessPercent ?? ''}
                            placeholder="0"
                            onChange={(e) => updateItemRow(idx, 'cessPercent', Number(e.target.value) || 0)}
                            className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-2 text-center text-amber-500 font-mono"
                          />
                        </td>
                      )}
                      {gstActive && (
                        <td className="p-2 text-[var(--text-secondary)] font-mono text-right">
                          {formatCurrency(item.taxAmount, currency)}
                        </td>
                      )}
                      <td className="p-2 text-right font-mono font-bold text-emerald-500">
                        {formatCurrency(item.totalAmount, currency)}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          className="p-1 text-[var(--text-muted)] hover:text-rose-500 transition cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payment & Grand Total Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="space-y-3 hv-elevated p-4 rounded-xl border border-[var(--border-primary)]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'भुगतान माध्यम (Payment Mode)' : 'Payment Mode'}
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => {
                      const nextMode = e.target.value;
                      setPaymentMode(nextMode);
                      if (nextMode === 'CREDIT') {
                        setPaymentAccountId('');
                        setAmountPaid(0);
                      } else if (nextMode === 'CASH') {
                        const existingCash = cashLedgers.find(a => a.id === paymentAccountId);
                        setPaymentAccountId(existingCash?.id || cashLedgers[0]?.id || 'acc_cash');
                        if (amountPaid === 0 && grandTotal > 0) setAmountPaid(grandTotal);
                      } else {
                        const existingBank = bankLedgers.find(a => a.id === paymentAccountId);
                        setPaymentAccountId(existingBank?.id || bankLedgers[0]?.id || 'acc_bank');
                        if (amountPaid === 0 && grandTotal > 0) setAmountPaid(grandTotal);
                      }
                    }}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-semibold"
                  >
                    <option value="CREDIT">{isHindi ? 'उधार / क्रेडिट (Sundry Creditors)' : 'Credit / Unpaid (Creditors)'}</option>
                    <option value="CASH">{isHindi ? 'नकद (Cash)' : 'Cash'}</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">{isHindi ? 'कार्ड (Card)' : 'Card'}</option>
                    <option value="BANK_TRANSFER">{isHindi ? 'बैंक ट्रांसफर (NEFT/RTGS)' : 'Bank Transfer (NEFT/IMPS)'}</option>
                    <option value="CHEQUE">{isHindi ? 'चेक (Cheque)' : 'Cheque'}</option>
                  </select>
                </div>

                {(paymentMode !== 'CREDIT' || amountPaid > 0) && (
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'भुगतान खाता (Paid From Ledger)' : 'Paid From (Cash / Bank)'}
                    </label>
                    <select
                      value={paymentAccountId}
                      onChange={(e) => setPaymentAccountId(e.target.value)}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 text-amber-500 font-semibold"
                    >
                      {(paymentMode === 'CASH'
                        ? (cashLedgers.length > 0 ? cashLedgers : [{ id: 'acc_cash', name: 'Cash in Hand', code: '1010' } as any])
                        : (bankLedgers.length > 0 ? bankLedgers : [{ id: 'acc_bank', name: 'Bank Account', code: '1020' } as any])
                      ).map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.code})
                        </option>
                      ))}
                      {cashLedgers.length > 0 && bankLedgers.length > 0 && (
                        <optgroup label={isHindi ? 'अन्य नकद / बैंक खाते' : 'All Cash & Bank Ledgers'}>
                          {[...cashLedgers, ...bankLedgers].map(acc => (
                            <option key={`all_${acc.id}`} value={acc.id}>
                              {acc.name} ({acc.code})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[var(--text-secondary)] font-semibold">Amount Paid to Vendor ({currency})</label>
                  {grandTotal > 0 && amountPaid < grandTotal && (
                    <button
                      type="button"
                      onClick={() => {
                        setAmountPaid(grandTotal);
                        if (paymentMode === 'CREDIT') {
                          setPaymentMode('CASH');
                          setPaymentAccountId(cashLedgers[0]?.id || 'acc_cash');
                        }
                      }}
                      className="text-[11px] font-bold hv-pill-amber border hover:opacity-90 px-2 py-0.5 rounded-lg cursor-pointer"
                    >
                      {isHindi ? 'पूर्ण भुगतान (Full Paid)' : 'Mark Full Paid'}
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={amountPaid || ''}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setAmountPaid(val);
                    if (val > 0 && paymentMode === 'CREDIT') {
                      setPaymentMode('CASH');
                      setPaymentAccountId(cashLedgers[0]?.id || 'acc_cash');
                    }
                  }}
                  placeholder="0.00"
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Purchase Notes / Remarks</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Additional terms or goods receiving notes..."
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2"
                />
              </div>
            </div>

            {/* Total Summary Breakdown */}
            <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] space-y-2 font-mono">
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>Subtotal (Net Cost):</span>
                <span className="text-[var(--text-primary)]">{formatCurrency(subtotal, currency)}</span>
              </div>

              {gstActive && (
                isInterState ? (
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>IGST:</span>
                    <span className="text-[var(--text-primary)]">{formatCurrency(igstAmount, currency)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-[var(--text-muted)]">
                      <span>CGST:</span>
                      <span className="text-[var(--text-primary)]">{formatCurrency(cgstAmount, currency)}</span>
                    </div>
                    <div className="flex justify-between text-[var(--text-muted)]">
                      <span>SGST:</span>
                      <span className="text-[var(--text-primary)]">{formatCurrency(sgstAmount, currency)}</span>
                    </div>
                  </>
                )
              )}

              {(showCess || totalCess > 0) && (
                <div className="flex justify-between text-amber-500 font-semibold">
                  <span>Cess Total:</span>
                  <span>{formatCurrency(totalCess, currency)}</span>
                </div>
              )}

              {/* Round Off Line */}
              <div className="flex items-center justify-between text-[var(--text-muted)]">
                <span className="flex items-center gap-1.5">
                  <span>Round Off:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const rounded = Math.round(baseTotal);
                      const diff = Math.round((rounded - baseTotal) * 100) / 100;
                      setRoundOff(diff);
                    }}
                    className="text-[10px] text-indigo-500 hover:underline font-sans font-semibold cursor-pointer"
                  >
                    (Auto)
                  </button>
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-[var(--text-muted)]">{currencySymbol}</span>
                  <input
                    type="number"
                    step="0.01"
                    value={roundOff}
                    onChange={(e) => setRoundOff(parseFloat(e.target.value) || 0)}
                    className="w-20 hv-input border border-[var(--border-subtle)] focus:border-indigo-500 rounded px-1.5 py-0.5 text-right text-xs font-mono text-indigo-500 font-bold"
                  />
                </div>
              </div>

              <div className="border-t border-[var(--border-primary)] pt-2 flex justify-between text-base font-bold text-amber-500">
                <span>Grand Total:</span>
                <span>{formatCurrency(grandTotal, currency)}</span>
              </div>

              <div className="flex justify-between text-xs text-rose-500 font-semibold pt-1">
                <span>Balance Payable:</span>
                <span>{formatCurrency(Math.max(0, grandTotal - amountPaid), currency)}</span>
              </div>
            </div>
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-primary)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white hv-keep-white font-bold rounded-xl shadow-lg shadow-amber-600/30 flex items-center gap-2 transition cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isHindi ? 'परचेज बिल सेव करें' : 'Save Purchase Bill'}</span>
            </button>
          </div>
        </form>

        {/* Quick Add Party Nested Modal */}
        {showQuickPartyModal && (
          <QuickAddPartyModal
            isHindi={isHindi}
            initialType="VENDOR"
            onSave={handleQuickPartySaved}
            onClose={() => setShowQuickPartyModal(false)}
          />
        )}

        {/* Quick Add Stock Item Nested Modal */}
        {showQuickItemModal && (
          <QuickAddStockItemModal
            isHindi={isHindi}
            currency={currency}
            gstEnabled={gstActive}
            cessEnabled={showCess}
            onSave={handleQuickItemSaved}
            onClose={() => setShowQuickItemModal(false)}
          />
        )}

        {/* Bulk IMEI / Serial Number Entry Modal */}
        {serialModalIdx !== null && items[serialModalIdx] && (() => {
          const activeRow = items[serialModalIdx];
          const entries = activeRow.serialEntries || [];
          const targetQty = Math.max(0, Math.floor(Number(activeRow.quantity) || 0));
          return (
            <div className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden animate-fadeIn">
                <div className="hv-elevated px-5 py-3.5 border-b border-[var(--border-primary)] flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-violet-600/20 border border-violet-500/40 text-violet-500 flex items-center justify-center">
                      <Smartphone className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-[var(--text-primary)]">
                        {isHindi ? 'परचेज IMEI / सीरियल नंबर एंट्री' : 'Bulk IMEI / Serial Number Entry'}
                      </h4>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {activeRow.itemName} • {isHindi ? 'मात्रा:' : 'Qty:'} <span className="font-mono font-bold">{targetQty}</span> • {isHindi ? 'दर्ज:' : 'Entered:'}{' '}
                        <span className={`font-mono font-black ${entries.length === targetQty ? 'text-emerald-500' : 'text-amber-500'}`}>
                          {entries.length} / {targetQty}
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSerialModalIdx(null)}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-4 space-y-3 overflow-y-auto text-xs flex-1 min-h-0">
                  {srError && (
                    <div className="hv-pill-rose border px-3 py-2 rounded-xl font-bold flex items-center justify-between gap-2">
                      <span>{srError}</span>
                      <button type="button" onClick={() => setSrError(null)} className="cursor-pointer">✕</button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'बारकोड स्कैनर से IMEI-1 स्कैन करें और Enter दबाएं' : 'Scan IMEI-1 / Serial with barcode scanner & press Enter'}
                    </span>
                    <div className="flex items-center gap-2">
                      {entries.length > 0 && entries.length !== targetQty && (
                        <button
                          type="button"
                          onClick={() => updateItemRow(serialModalIdx, 'quantity', entries.length)}
                          className="hv-pill-indigo border px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer"
                        >
                          {isHindi ? `मात्रा = ${entries.length} सेट करें` : `Sync Bill Qty to ${entries.length}`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSrShowBulk((v) => !v)}
                        className="text-indigo-500 font-bold hover:underline cursor-pointer text-[11px]"
                      >
                        {srShowBulk
                          ? (isHindi ? 'सिंगल स्कैन मोड' : 'Back to Scanner Input')
                          : (isHindi ? '+ बल्क पेस्ट (कई IMEI)' : '+ Bulk Paste List')}
                      </button>
                    </div>
                  </div>

                  {srShowBulk ? (
                    <div className="space-y-2 hv-elevated p-3 rounded-xl border border-[var(--border-primary)]">
                      <textarea
                        rows={4}
                        value={srBulkText}
                        onChange={(e) => setSrBulkText(e.target.value)}
                        placeholder={'Paste one unit per line (IMEI1 or IMEI1, IMEI2):\n356789012345671, 356789012345672\n356789012345681'}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2.5 font-mono text-xs"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleBulkPasteSerialsToRow}
                          className="bg-violet-600 hover:bg-violet-500 text-white hv-keep-white font-bold px-4 py-2 rounded-xl cursor-pointer"
                        >
                          {isHindi ? 'सभी IMEI जोड़ें' : 'Add Parsed IMEIs'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 hv-elevated p-3 rounded-xl border border-[var(--border-primary)]">
                      <div className="sm:col-span-5 relative">
                        <ScanBarcode className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-violet-500" />
                        <input
                          ref={srImei1Ref}
                          type="text"
                          value={srImei1}
                          onChange={(e) => setSrImei1(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddSerialToRow();
                            }
                          }}
                          placeholder="IMEI-1 / Serial *"
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg pl-8 pr-2.5 py-2 font-mono font-bold"
                        />
                      </div>
                      <input
                        type="text"
                        value={srImei2}
                        onChange={(e) => setSrImei2(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSerialToRow();
                          }
                        }}
                        placeholder="IMEI-2 (Optional)"
                        className="sm:col-span-5 hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleAddSerialToRow}
                        className="sm:col-span-2 bg-violet-600 hover:bg-violet-500 text-white hv-keep-white font-bold rounded-lg px-3 py-2 cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  )}

                  <div className="border border-[var(--border-primary)] rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="hv-elevated text-[10px] uppercase text-[var(--text-muted)] border-b border-[var(--border-primary)]">
                        <tr>
                          <th className="p-2 w-10 text-center">#</th>
                          <th className="p-2">IMEI-1 / Serial</th>
                          <th className="p-2">IMEI-2</th>
                          <th className="p-2 w-12 text-center">Del</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-primary)]">
                        {entries.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-6 text-center text-[var(--text-muted)]">
                              {isHindi ? 'अभी तक कोई IMEI/सीरियल दर्ज नहीं हुआ है।' : 'No IMEI / Serial numbers added yet.'}
                            </td>
                          </tr>
                        ) : (
                          entries.map((entry, eIdx) => (
                            <tr key={entry.id || eIdx} className="hover:bg-[var(--hover-surface)]">
                              <td className="p-2 text-center font-mono text-[var(--text-muted)]">{eIdx + 1}</td>
                              <td className="p-2 font-mono font-bold text-[var(--text-primary)]">{entry.imei1}</td>
                              <td className="p-2 font-mono text-cyan-500">{entry.imei2 || '—'}</td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const filtered = entries.filter((_, k) => k !== eIdx);
                                    updateItemRow(serialModalIdx, 'serialEntries', filtered);
                                  }}
                                  className="text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="px-5 py-3 hv-elevated border-t border-[var(--border-primary)] flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSerialModalIdx(null)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs cursor-pointer"
                  >
                    {isHindi ? 'पूर्ण (Done)' : 'Done'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
