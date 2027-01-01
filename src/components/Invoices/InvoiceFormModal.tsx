import React, { useEffect, useState } from 'react';
import { X, Plus, Trash2, Calculator, Receipt, UserPlus, Building2, Calendar, Truck, ChevronDown, ChevronUp, PackagePlus, AlertCircle, Warehouse, Smartphone, ScanBarcode, ShieldCheck, Check, Gem, Sparkles } from 'lucide-react';
import { AppData, SalesInvoice, SalesOrder, InvoiceItem, PartyMaster, ItemMaster, InvoiceType, InvoiceStatus, SerialImeiEntry, JewelleryMetalType, MakingChargeType, OldGoldExchangeDetails, DeliveryChallanStatus, DeliveryChallanReason, UserRole } from '../../types';
import { formatCurrency } from '../../utils/storage';
import {
  generateNextNumber,
  calculatePartyOutstanding,
  isDateLockedByBooksLock,
  getCashLedgers,
  getBankLedgers,
  isBankPaymentMode
} from '../../utils/accounting';
import { loadAppConfig } from '../../utils/appConfig';
import { INDIAN_STATE_CODES } from '../../utils/gstin';
import { getFinancialYearRange, isDateInFinancialYear, isOptionalGstinValid } from '../../utils/fiscalYear';
import {
  ensureGodowns,
  resolveDefaultGodownId,
  getSortedItemBatchesFefo,
  getItemStockInGodown,
  getExpiryStatus,
} from '../../utils/inventoryBatches';
import {
  getAvailableSerialsForItem,
  findSerialRecordByCode,
  extractSerialTokens,
  computeWarrantyExpiryDate,
  normalizeSerialToken,
} from '../../utils/serialImei';
import { QuickAddPartyModal } from '../Common/QuickAddPartyModal';
import { QuickAddStockItemModal } from '../Common/QuickAddStockItemModal';
import { SearchableItemSelect } from '../Common/SearchableItemSelect';
import { SearchablePartySelect } from '../Common/SearchablePartySelect';
import { PurchaseBillPDFImporter, ImportedBillPayload } from '../Purchases/PurchaseBillPDFImporter';
import {
  SMART_CONTROL_CENTER_UPDATED_EVENT,
  SmartControlCenterSettings,
  loadSmartControlCenterSettings,
} from '../Common/SmartControlCenterModal';
import { resolveCompanyTaxProfile } from '../../utils/companyProfile';
import { isValidB2bGstin, resolveIsInterStateSupply } from '../../utils/gstAuditEngine';
import {
  PriceTier,
  computeDueDateFromCreditDays,
  evaluatePartyCreditAndOverdue,
  evaluateCartNegativeStock,
  getItemPriceForTier,
  resolveNegativeStockPolicy,
} from '../../utils/erpSmartHelpers';
import {
  JEWELLERY_METAL_TYPES,
  JEWELLERY_PURITY_PRESETS,
  JewelleryRateBoard,
  computeNetWeightGrams,
  computeJewelleryLinePricing,
  resolveRateFromBoard,
  sanitizeHuidNumber,
  roundMoney,
  hasJewelleryItemSpecs,
} from '../../utils/jewelleryHelpers';

interface InvoiceFormModalProps {
  data: AppData;
  isHindi: boolean;
  onSaveInvoice: (inv: SalesInvoice) => void;
  onClose: () => void;
  editingInvoice?: SalesInvoice | null;
  initialInvoiceType?: InvoiceType;
  onAddParty?: (party: PartyMaster) => void;
  onAddItem?: (item: ItemMaster) => void;
  documentMode?: 'INVOICE' | 'SALES_ORDER';
  editingSalesOrder?: SalesOrder | null;
  existingSalesOrders?: SalesOrder[];
  onSaveSalesOrder?: (so: SalesOrder) => void;
  prefillFromSalesOrder?: SalesOrder | null;
  activeUserRole?: UserRole;
  allowAiScanner?: boolean;
  aiScannerLockReason?: 'NONE' | 'PLAN_UPGRADE' | 'AMC_EXPIRED' | 'TRIAL_EXPIRED';
  onUpgradePlan?: () => void;
  onScanVaultUpdated?: () => void;
  onRecordAuditLog?: (action: string, details: string) => void;
}

export const InvoiceFormModal: React.FC<InvoiceFormModalProps> = ({
  data,
  isHindi,
  onSaveInvoice,
  onClose,
  editingInvoice,
  initialInvoiceType,
  onAddParty,
  onAddItem,
  documentMode = 'INVOICE',
  editingSalesOrder,
  existingSalesOrders,
  onSaveSalesOrder,
  prefillFromSalesOrder,
  activeUserRole,
  allowAiScanner = true,
  aiScannerLockReason = 'NONE',
  onUpgradePlan,
  onScanVaultUpdated,
  onRecordAuditLog,
}) => {
  const isSalesOrderMode = documentMode === 'SALES_ORDER';
  const allSalesOrdersForForm = existingSalesOrders || data.salesOrders || [];
  const sourceOrder = isSalesOrderMode ? editingSalesOrder : prefillFromSalesOrder;
  const currency = data.company.currency;
  const taxProfile = resolveCompanyTaxProfile(data.company);
  const forceZeroTaxByCompany = !taxProfile.shouldChargeGstOnSales;
  const isSellerComposition = taxProfile.isComposition;
  const companyState = data.company.state;
  const fyRange = getFinancialYearRange(data.company.financialYearStart);
  const todayIso = new Date().toISOString().split('T')[0];
  const defaultActiveDate = isDateInFinancialYear(todayIso, fyRange.fyStart) ? todayIso : fyRange.fyEnd;

  type PartyGstFormType = 'REGULAR' | 'UNREGISTERED' | 'COMPOSITION' | 'SEZ';

  const mapPartyCategoryToFormType = (
    gstCategory?: PartyMaster['gstCategory'],
    gstin?: string
  ): PartyGstFormType => {
    if (gstCategory === 'SEZ_DEVELOPER') return 'SEZ';
    if (gstCategory === 'COMPOSITION') return 'COMPOSITION';
    if (gstCategory === 'UNREGISTERED') return 'UNREGISTERED';
    if (gstCategory === 'REGULAR' || gstCategory === 'CASUAL') return 'REGULAR';
    return isValidB2bGstin(gstin) ? 'REGULAR' : 'UNREGISTERED';
  };

  const mapFormTypeToPartyCategory = (formType: PartyGstFormType): PartyMaster['gstCategory'] => {
    if (formType === 'SEZ') return 'SEZ_DEVELOPER';
    if (formType === 'COMPOSITION') return 'COMPOSITION';
    if (formType === 'REGULAR') return 'REGULAR';
    return 'UNREGISTERED';
  };

  const resolvedInitialType: InvoiceType = isSalesOrderMode
    ? (isSellerComposition ? 'EXEMPT' : 'TAX_INVOICE')
    : editingInvoice
    ? (editingInvoice.invoiceType || 'TAX_INVOICE')
    : prefillFromSalesOrder
    ? (isSellerComposition ? 'EXEMPT' : 'TAX_INVOICE')
    : (initialInvoiceType || (isSellerComposition ? 'EXEMPT' : 'TAX_INVOICE'));

  const nextInvNo = isSalesOrderMode
    ? (editingSalesOrder
        ? editingSalesOrder.soNumber
        : generateNextNumber('SO', allSalesOrdersForForm.map(so => ({ poNumber: so.soNumber }))))
    : editingInvoice
    ? editingInvoice.invoiceNumber
    : generateNextNumber(resolvedInitialType === 'DELIVERY_CHALLAN' ? 'DC' : 'INV', data.invoices);

  const [newlyImportedParty, setNewlyImportedParty] = useState<PartyMaster | null>(null);
  const [newlyImportedItems, setNewlyImportedItems] = useState<ItemMaster[]>([]);
  const [showPdfImporter, setShowPdfImporter] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const allKnownParties = React.useMemo(() => {
    const base = data.parties || [];
    if (newlyImportedParty && !base.some((p) => p.id === newlyImportedParty.id)) {
      return [...base, newlyImportedParty];
    }
    return base;
  }, [data.parties, newlyImportedParty]);

  const mergedItemsForModal = React.useMemo(() => {
    const base = data.items || [];
    const existingIds = new Set(base.map((it) => it.id));
    const extras = newlyImportedItems.filter((it) => !existingIds.has(it.id));
    return extras.length > 0 ? [...base, ...extras] : base;
  }, [data.items, newlyImportedItems]);

  const customerParties = allKnownParties.filter(p => p.type !== 'VENDOR');
  const initialPartyId = editingInvoice ? editingInvoice.partyId : (sourceOrder?.partyId || '');
  const initialEditingParty = initialPartyId
    ? allKnownParties.find(p => p.id === initialPartyId)
    : undefined;

  const [invoiceNumber, setInvoiceNumber] = useState(nextInvNo);
  const [date, setDate] = useState(
    editingInvoice ? editingInvoice.date : (isSalesOrderMode && editingSalesOrder ? editingSalesOrder.date : defaultActiveDate)
  );
  const [dueDate, setDueDate] = useState(() => {
    if (editingInvoice) return editingInvoice.dueDate;
    if (isSalesOrderMode && editingSalesOrder?.expectedDeliveryDate) return editingSalesOrder.expectedDeliveryDate;
    const d = new Date(defaultActiveDate);
    d.setDate(d.getDate() + (isSalesOrderMode ? 7 : 15));
    return d.toISOString().split('T')[0];
  });
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(resolvedInitialType);
  const [docTypeManuallySet, setDocTypeManuallySet] = useState<boolean>(
    Boolean(editingInvoice || initialInvoiceType || isSalesOrderMode || prefillFromSalesOrder)
  );
  const godowns = ensureGodowns(data.godowns);
  const [godownId, setGodownId] = useState<string>(
    () => editingInvoice?.godownId || sourceOrder?.godownId || resolveDefaultGodownId(godowns)
  );
  const [partyId, setPartyId] = useState(initialPartyId);
  const [partyGstType, setPartyGstType] = useState<PartyGstFormType>(() => {
    if (editingInvoice) {
      return mapPartyCategoryToFormType(
        editingInvoice.partyGstCategory || initialEditingParty?.gstCategory,
        editingInvoice.partyGstin || initialEditingParty?.gstin
      );
    }
    if (sourceOrder) {
      return mapPartyCategoryToFormType(
        sourceOrder.partyGstCategory || initialEditingParty?.gstCategory,
        sourceOrder.partyGstin || initialEditingParty?.gstin
      );
    }
    return 'UNREGISTERED';
  });
  const [partyGstinInput, setPartyGstinInput] = useState<string>(() => {
    const src = editingInvoice || sourceOrder;
    if (src) {
      const raw =
        (src.partyGstin && src.partyGstin !== 'URP'
          ? src.partyGstin
          : initialEditingParty?.gstin) || '';
      return raw === 'URP' ? '' : raw.toUpperCase();
    }
    return '';
  });
  const [notes, setNotes] = useState(
    editingInvoice ? (editingInvoice.notes || '') : (sourceOrder?.notes || '')
  );
  const [amountPaid, setAmountPaid] = useState(editingInvoice ? editingInvoice.amountPaid : 0);
  const [showAdvanceOnInvoice, setShowAdvanceOnInvoice] = useState<boolean>(() =>
    editingInvoice ? Boolean(editingInvoice.showAdvanceOnInvoice ?? ((editingInvoice.amountPaid || 0) > 0)) : false
  );
  const [advanceNote, setAdvanceNote] = useState<string>(() => editingInvoice?.advanceNote || '');
  const [advanceToggleManual, setAdvanceToggleManual] = useState<boolean>(false);
  const [status, setStatus] = useState<InvoiceStatus>(editingInvoice ? editingInvoice.status : 'UNPAID');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmNegativeStock, setConfirmNegativeStock] = useState(false);
  const [confirmCreditOverride, setConfirmCreditOverride] = useState(false);
  const [priceTier, setPriceTier] = useState<PriceTier>('RETAIL');
  const [dueDateManuallyEdited, setDueDateManuallyEdited] = useState<boolean>(
    Boolean(editingInvoice || editingSalesOrder)
  );
  const [patientName, setPatientName] = useState<string>(editingInvoice?.patientName || '');
  const [patientAgeGender, setPatientAgeGender] = useState<string>(editingInvoice?.patientAgeGender || '');
  const [doctorName, setDoctorName] = useState<string>(editingInvoice?.doctorName || '');
  const [salesperson, setSalesperson] = useState<string>(
    editingInvoice?.salesperson || sourceOrder?.salesperson || ''
  );
  const salespersonSuggestions = React.useMemo(() => {
    const seen = new Map<string, string>();
    const addCandidate = (raw?: string) => {
      const trimmed = (raw || '').trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) seen.set(key, trimmed);
    };
    (data.employees || []).forEach((emp) => {
      if (emp.status !== 'INACTIVE') addCandidate(emp.name);
    });
    (data.invoices || []).forEach((inv) => {
      addCandidate(inv.salesperson);
    });
    allSalesOrdersForForm.forEach((so) => {
      addCandidate(so.salesperson);
    });
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [data.employees, data.invoices, allSalesOrdersForForm]);

  const appConfig = loadAppConfig();
  const [smartSettings, setSmartSettings] = useState<SmartControlCenterSettings>(() =>
    loadSmartControlCenterSettings()
  );
  useEffect(() => {
    const syncSmart = () => setSmartSettings(loadSmartControlCenterSettings());
    window.addEventListener(SMART_CONTROL_CENTER_UPDATED_EVENT, syncSmart);
    window.addEventListener('storage', syncSmart);
    return () => {
      window.removeEventListener(SMART_CONTROL_CENTER_UPDATED_EVENT, syncSmart);
      window.removeEventListener('storage', syncSmart);
    };
  }, []);
  const rawNegativeStockPolicy = resolveNegativeStockPolicy(data.company, appConfig);
  const negativeStockPolicy =
    !smartSettings.warnOnNegativeStock && rawNegativeStockPolicy === 'WARN'
      ? 'ALLOW'
      : rawNegativeStockPolicy;
  const accountsOnly = Boolean(appConfig.accountingWithoutInventory);
  const isMedicalMode = appConfig.industryPreset === 'MEDICAL_PHARMACY' || Boolean(appConfig.enableDoctorPatientFields);
  const showDoctorPatientFields =
    Boolean(appConfig.enableDoctorPatientFields) ||
    appConfig.industryPreset === 'MEDICAL_PHARMACY' ||
    Boolean(editingInvoice?.patientName || editingInvoice?.doctorName || editingInvoice?.patientAgeGender);
  const batchGodownActive = taxProfile.batchGodownEnabled || Boolean(appConfig.maintainBatches) || Boolean(appConfig.enableBatchExpiry) || isMedicalMode;
  const serialImeiActive = appConfig.industryPreset === 'ELECTRONICS_MOBILE' || Boolean(appConfig.enableSerialImei);
  const [jewelleryRates, setJewelleryRates] = useState<JewelleryRateBoard>(() => ({
    gold24k: Number(editingInvoice?.jewelleryRates?.gold24k) || 0,
    gold22k: Number(editingInvoice?.jewelleryRates?.gold22k) || 0,
    gold18k: Number(editingInvoice?.jewelleryRates?.gold18k) || 0,
    silver: Number(editingInvoice?.jewelleryRates?.silver) || 0,
    platinum: Number(editingInvoice?.jewelleryRates?.platinum) || 0,
  }));
  const [oldGoldExchange, setOldGoldExchange] = useState<OldGoldExchangeDetails>(() => ({
    enabled: Boolean(editingInvoice?.oldGoldExchange?.enabled),
    metalType: editingInvoice?.oldGoldExchange?.metalType || 'Gold',
    weightGrams: Number(editingInvoice?.oldGoldExchange?.weightGrams) || 0,
    purityPercent: Number(editingInvoice?.oldGoldExchange?.purityPercent) || 91.6,
    ratePerGram: Number(editingInvoice?.oldGoldExchange?.ratePerGram) || 0,
    exchangeValue: Number(editingInvoice?.oldGoldExchange?.exchangeValue) || 0,
    notes: editingInvoice?.oldGoldExchange?.notes || '',
  }));
  const editingInvoiceSerialIds = React.useMemo(() => {
    const ids = new Set<string>();
    (editingInvoice?.items || []).forEach((it) => {
      (it.serialEntries || []).forEach((se) => {
        if (se.id) ids.add(se.id);
      });
    });
    return ids;
  }, [editingInvoice]);

  // In-Stock IMEI Picker Modal states
  const [serialPickerLineId, setSerialPickerLineId] = useState<string | null>(null);
  const [serialPickerSearch, setSerialPickerSearch] = useState('');
  const [serialPickerError, setSerialPickerError] = useState<string | null>(null);
  const [serialPickerSelection, setSerialPickerSelection] = useState<SerialImeiEntry[]>([]);

  const isBillOfSupplyOrExempt =
    invoiceType === 'NIL_RATED' ||
    invoiceType === 'EXEMPT' ||
    (invoiceType as string) === 'BILL_OF_SUPPLY';
  const hideGstColumnsInTable = isSellerComposition || isBillOfSupplyOrExempt;
  const showCessCol = taxProfile.cessEnabled && !isSellerComposition && !isBillOfSupplyOrExempt;
  const cashLedgers = getCashLedgers(data);
  const bankLedgers = getBankLedgers(data);

  const [paymentMode, setPaymentMode] = useState<string>(() => {
    if (editingInvoice?.paymentMode) return editingInvoice.paymentMode;
    if ((editingInvoice?.amountPaid || 0) > 0) {
      return isBankPaymentMode(editingInvoice?.advanceNote) ? 'BANK_TRANSFER' : 'CASH';
    }
    return 'CREDIT';
  });
  const [paymentAccountId, setPaymentAccountId] = useState<string>(() => {
    if (editingInvoice?.paymentAccountId) return editingInvoice.paymentAccountId;
    const initMode = editingInvoice?.paymentMode || ((editingInvoice?.amountPaid || 0) > 0 ? (isBankPaymentMode(editingInvoice?.advanceNote) ? 'BANK_TRANSFER' : 'CASH') : 'CREDIT');
    if (initMode === 'CREDIT') return '';
    if (isBankPaymentMode(initMode)) return bankLedgers[0]?.id || 'acc_bank';
    return cashLedgers[0]?.id || 'acc_cash';
  });

  const selectedParty = partyId ? allKnownParties.find(p => p.id === partyId) : undefined;
  const selectedGodown = godowns.find(g => g.id === godownId) || godowns[0];

  // Shipping & Dispatch / Consignee Details State
  const [sameAsBilling, setSameAsBilling] = useState(() => {
    if (editingInvoice && editingInvoice.shippingName) {
      return editingInvoice.shippingName === editingInvoice.partyName;
    }
    return true;
  });
  const [shippingName, setShippingName] = useState(editingInvoice?.shippingName || selectedParty?.name || '');
  const [shippingGstin, setShippingGstin] = useState(editingInvoice?.shippingGstin || selectedParty?.gstin || '');
  const [shippingAddress, setShippingAddress] = useState(editingInvoice?.shippingAddress || selectedParty?.address || '');
  const [shippingState, setShippingState] = useState(editingInvoice?.shippingState || selectedParty?.state || '');

  const resolveAutoInvoiceType = (
    nextPartyType: PartyGstFormType,
    nextItems: InvoiceItem[]
  ): InvoiceType => {
    if (isSellerComposition || nextPartyType === 'COMPOSITION') {
      return 'EXEMPT';
    }
    const populatedItems = nextItems.filter(it => Boolean(it.itemId || it.itemName.trim()));
    if (populatedItems.length > 0 && populatedItems.every(it => (Number(it.taxRate) || 0) === 0)) {
      return 'EXEMPT';
    }
    return 'TAX_INVOICE';
  };

  const handlePartyGstTypeChange = (nextType: PartyGstFormType) => {
    setPartyGstType(nextType);
    if (!docTypeManuallySet && invoiceType !== 'DELIVERY_CHALLAN' && invoiceType !== 'PROFORMA' && invoiceType !== 'EXPORT') {
      setInvoiceType(resolveAutoInvoiceType(nextType, items));
    }
  };

  const handlePartySelect = (newId: string) => {
    setPartyId(newId);
    setConfirmCreditOverride(false);
    const p = allKnownParties.find(x => x.id === newId);
    if (p) {
      const cleanGstin = p.gstin && p.gstin !== 'URP' ? p.gstin.trim().toUpperCase() : '';
      const nextFormType = mapPartyCategoryToFormType(p.gstCategory, cleanGstin);
      setPartyGstinInput(cleanGstin);
      setPartyGstType(nextFormType);
      if (!docTypeManuallySet && invoiceType !== 'DELIVERY_CHALLAN' && invoiceType !== 'PROFORMA' && invoiceType !== 'EXPORT') {
        setInvoiceType(resolveAutoInvoiceType(nextFormType, items));
      }
      if (!dueDateManuallyEdited) {
        setDueDate(computeDueDateFromCreditDays(date, p.creditDays, 15));
      }
      if (sameAsBilling) {
        setShippingName(p.name);
        setShippingGstin(cleanGstin || p.gstin || '');
        setShippingAddress(p.address || '');
        setShippingState(p.state || '');
      }
    } else {
      setPartyGstinInput('');
      setPartyGstType('UNREGISTERED');
    }
  };
  const [referenceNo, setReferenceNo] = useState(editingInvoice?.referenceNo || '');
  const [referenceDate, setReferenceDate] = useState(editingInvoice?.referenceDate || '');
  const [deliveryNoteNo, setDeliveryNoteNo] = useState(editingInvoice?.deliveryNoteNo || '');
  const [deliveryNoteDate, setDeliveryNoteDate] = useState(editingInvoice?.deliveryNoteDate || '');
  const [orderReferenceNo, setOrderReferenceNo] = useState(editingInvoice?.orderReferenceNo || '');
  const [orderDate, setOrderDate] = useState(editingInvoice?.orderDate || '');
  const [shippedVia, setShippedVia] = useState(editingInvoice?.shippedVia || '');
  const [destination, setDestination] = useState(editingInvoice?.destination || '');
  const [termsOfPayment, setTermsOfPayment] = useState(editingInvoice?.termsOfPayment || '');
  const [termsOfDelivery, setTermsOfDelivery] = useState(editingInvoice?.termsOfDelivery || '');
  const [ewayBillNumber, setEwayBillNumber] = useState(editingInvoice?.ewayBillNumber || '');
  const [vehicleNo, setVehicleNo] = useState(editingInvoice?.vehicleNo || '');
  const [driverName, setDriverName] = useState(editingInvoice?.driverName || '');
  const [transporterName, setTransporterName] = useState(editingInvoice?.transporterName || editingInvoice?.shippedVia || '');
  const [challanReason, setChallanReason] = useState<string>(editingInvoice?.challanReason || 'Supply on Approval');
  const [deliveryStatus, setDeliveryStatus] = useState<DeliveryChallanStatus>(
    (editingInvoice?.deliveryStatus as DeliveryChallanStatus) || 'Pending Dispatch'
  );
  const [showShippingDetails, setShowShippingDetails] = useState(
    resolvedInitialType === 'DELIVERY_CHALLAN' ||
    !!(
      editingInvoice &&
      (editingInvoice.shippingAddress ||
        editingInvoice.deliveryNoteNo ||
        editingInvoice.referenceNo ||
        editingInvoice.destination ||
        editingInvoice.termsOfPayment ||
        editingInvoice.orderReferenceNo ||
        editingInvoice.ewayBillNumber ||
        editingInvoice.vehicleNo ||
        editingInvoice.driverName ||
        editingInvoice.invoiceType === 'DELIVERY_CHALLAN')
    ) || editingInvoice?.invoiceType === 'DELIVERY_CHALLAN'
  );

  // Quick Add Modal States
  const [showQuickPartyModal, setShowQuickPartyModal] = useState(false);
  const [showQuickItemModal, setShowQuickItemModal] = useState(false);

  const handleQuickPartySaved = (newParty: PartyMaster) => {
    if (onAddParty) {
      onAddParty(newParty);
    }
    setPartyId(newParty.id);
    setConfirmCreditOverride(false);
    const cleanGstin = newParty.gstin && newParty.gstin !== 'URP' ? newParty.gstin.trim().toUpperCase() : '';
    const nextFormType = mapPartyCategoryToFormType(newParty.gstCategory, cleanGstin);
    setPartyGstinInput(cleanGstin);
    setPartyGstType(nextFormType);
    if (!docTypeManuallySet && invoiceType !== 'DELIVERY_CHALLAN' && invoiceType !== 'PROFORMA' && invoiceType !== 'EXPORT') {
      setInvoiceType(resolveAutoInvoiceType(nextFormType, items));
    }
    if (!dueDateManuallyEdited) {
      setDueDate(computeDueDateFromCreditDays(date, newParty.creditDays, 15));
    }
    if (sameAsBilling) {
      setShippingName(newParty.name);
      setShippingGstin(cleanGstin || newParty.gstin || '');
      setShippingAddress(newParty.address || '');
      setShippingState(newParty.state || '');
    }
  };

  const handleQuickItemSaved = (newItem: ItemMaster) => {
    if (onAddItem) {
      onAddItem(newItem);
    }
    const boardRate = resolveRateFromBoard(jewelleryRates, newItem.metalType, newItem.purity);
    const netWt = newItem.netWeightGrams ?? computeNetWeightGrams(newItem.grossWeightGrams, newItem.stoneWeightGrams);
    const makingType: MakingChargeType = newItem.defaultMakingChargeType || 'PER_GRAM';
    const makingVal = Number(newItem.defaultMakingCharge) || 0;
    const jewelleryPricing = computeJewelleryLinePricing({
      grossWeightGrams: newItem.grossWeightGrams,
      stoneWeightGrams: newItem.stoneWeightGrams,
      netWeightGrams: netWt,
      metalRatePerGram: boardRate,
      makingChargeType: makingType,
      makingChargeValue: makingVal,
    });
    const useJewelleryRate = netWt > 0 && (boardRate > 0 || makingVal > 0);
    const rate = useJewelleryRate ? jewelleryPricing.lineUnitRate : getItemPriceForTier(newItem, priceTier);
    const rawMasterTax = Number(newItem.taxRate ?? newItem.gstRate) || 0;
    const tRate = isSellerComposition ? 0 : (rawMasterTax > 0 ? rawMasterTax : (hasJewelleryItemSpecs(newItem) ? 3 : 0));
    const cRate = showCessCol ? (newItem.cessRate || 0) : 0;
    const lineSubtotal = 1 * rate;
    const tax = (lineSubtotal * tRate) / 100;
    const cess = (lineSubtotal * cRate) / 100;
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
      taxAmount: tax,
      cessPercent: cRate,
      cessAmount: cess,
      totalAmount: lineSubtotal + tax + cess,
      metalType: newItem.metalType,
      purity: newItem.purity,
      grossWeightGrams: newItem.grossWeightGrams,
      stoneWeightGrams: newItem.stoneWeightGrams,
      netWeightGrams: netWt > 0 ? netWt : undefined,
      huidNumber: newItem.huidNumber,
      metalRatePerGram: boardRate > 0 ? boardRate : undefined,
      makingChargeType: newItem.defaultMakingChargeType || (newItem.metalType ? 'PER_GRAM' : undefined),
      makingChargeValue: makingVal > 0 ? makingVal : undefined,
      makingChargesAmount: jewelleryPricing.makingChargesAmount > 0 ? jewelleryPricing.makingChargesAmount : undefined,
    };
    const nextItems = [...items, itemToAdd];
    setItems(nextItems);
    if (!docTypeManuallySet && invoiceType !== 'DELIVERY_CHALLAN' && invoiceType !== 'PROFORMA' && invoiceType !== 'EXPORT') {
      setInvoiceType(resolveAutoInvoiceType(partyGstType, nextItems));
    }
  };

  // Line items state
  const [items, setItems] = useState<InvoiceItem[]>(() => {
    if (editingInvoice && editingInvoice.items && editingInvoice.items.length > 0) {
      return editingInvoice.items;
    }
    if (sourceOrder && sourceOrder.items && sourceOrder.items.length > 0) {
      return sourceOrder.items.map((it) => ({ ...it }));
    }
    return [
      {
        id: 'item_line_1',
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

  const isJewelleryMode =
    appConfig.industryPreset === 'JEWELLERY_SHOWROOM' ||
    Boolean(appConfig.enableJewelleryFields) ||
    Boolean(oldGoldExchange.enabled) ||
    items.some((it) => hasJewelleryItemSpecs(it));


  const effectivePartyGstin =
    partyGstType === 'REGULAR' || partyGstType === 'SEZ' || partyGstType === 'COMPOSITION'
      ? partyGstinInput.trim().toUpperCase()
      : '';

  // Determine inter-state using Company & Party GSTIN state codes, Place of Supply, and normalized state names
  const isInterState = selectedParty
    ? resolveIsInterStateSupply({
        companyGstin: data.company.gstin,
        companyState,
        companyStateCode: data.company.stateCode,
        partyGstin: effectivePartyGstin || (partyGstType === 'UNREGISTERED' ? '' : selectedParty.gstin),
        partyState: selectedParty.state,
        partyStateCode: selectedParty.stateCode,
        placeOfSupply: editingInvoice?.placeOfSupply,
      })
    : false;

  const handlePriceTierChange = (nextTier: PriceTier) => {
    setPriceTier(nextTier);
    setItems(prev => prev.map(line => {
      if (!line.itemId) return line;
      const master = data.items.find(i => i.id === line.itemId);
      if (!master) return line;
      const matchedBatch = line.batchId
        ? (data.itemBatches || []).find(b => b.id === line.batchId)
        : undefined;
      const packBaseRate = getItemPriceForTier(master, nextTier, matchedBatch);
      const packCount = line.packUnitsCount || master.packUnitsCount || 1;
      const nextRate = line.billingMode === 'LOOSE' && packCount > 1
        ? Math.round((packBaseRate / packCount) * 100) / 100
        : packBaseRate;
      const qty = Number(line.quantity) || 0;
      const disc = Number(line.discountPercent) || 0;
      const taxRate = isSellerComposition ? 0 : (Number(line.taxRate) || 0);
      const cessPercent = showCessCol ? (Number(line.cessPercent) || 0) : 0;
      const sub = qty * nextRate * (1 - disc / 100);
      const taxAmount = (sub * taxRate) / 100;
      const cessAmount = (sub * cessPercent) / 100;
      return {
        ...line,
        rate: nextRate,
        taxAmount,
        cessAmount,
        totalAmount: sub + taxAmount + cessAmount,
      };
    }));
  };

  const handleItemSelect = (lineId: string, itemId: string) => {
    const master = data.items.find(i => i.id === itemId);
    if (!master) return;

    const fefoBatches = getSortedItemBatchesFefo(data.itemBatches || [], master.id, godownId, { includeExpired: false });
    const firstBatch = fefoBatches[0];

    const nextItems = items.map(line => {
      if (line.id !== lineId) return line;
      const qty = line.quantity;
      const boardRate = resolveRateFromBoard(jewelleryRates, master.metalType, master.purity);
      const netWt = master.netWeightGrams ?? computeNetWeightGrams(master.grossWeightGrams, master.stoneWeightGrams);
      const makingType: MakingChargeType = master.defaultMakingChargeType || 'PER_GRAM';
      const makingVal = Number(master.defaultMakingCharge) || 0;
      const jewelleryPricing = computeJewelleryLinePricing({
        grossWeightGrams: master.grossWeightGrams,
        stoneWeightGrams: master.stoneWeightGrams,
        netWeightGrams: netWt,
        metalRatePerGram: boardRate,
        makingChargeType: makingType,
        makingChargeValue: makingVal,
      });
      const useJewelleryRate = netWt > 0 && (boardRate > 0 || makingVal > 0);
      const rate = useJewelleryRate ? jewelleryPricing.lineUnitRate : getItemPriceForTier(master, priceTier, firstBatch);
      const rawMasterTax = Number(master.taxRate ?? master.gstRate) || 0;
      const taxRate = isSellerComposition ? 0 : (rawMasterTax > 0 ? rawMasterTax : ((isJewelleryMode && hasJewelleryItemSpecs(master)) ? 3 : 0));
      const cessPercent = showCessCol ? (master.cessRate || 0) : 0;
      const sub = qty * rate * (1 - line.discountPercent / 100);
      const taxAmount = (sub * taxRate) / 100;
      const cessAmount = (sub * cessPercent) / 100;
      const totalAmount = sub + taxAmount + cessAmount;

      return {
        ...line,
        itemId: master.id,
        itemName: master.name,
        hsnSacCode: master.hsnSacCode,
        unit: master.unit,
        rate,
        taxRate,
        taxAmount,
        cessPercent,
        cessAmount,
        totalAmount,
        godownId,
        batchId: firstBatch?.id,
        batchNumber: firstBatch?.batchNumber,
        mfgDate: firstBatch?.mfgDate,
        expiryDate: firstBatch?.expiryDate,
        mrp: firstBatch?.mrp ?? master.mrp,
        barcode: firstBatch?.barcode ?? master.barcode,
        saltComposition: master.saltComposition,
        packSize: master.packSize,
        packUnitsCount: master.packUnitsCount,
        drugScheduleTag: master.drugScheduleTag,
        billingMode: 'PACK',
        stockDeductionQty: Number(qty) || 0,
        brand: master.brand,
        modelVariant: master.modelVariant,
        warrantyMonths: master.warrantyMonths,
        warrantyExpiryDate: computeWarrantyExpiryDate(date, master.warrantyMonths),
        serialEntries: [],
        articleStyleNo: master.articleStyleNo,
        variantSize: master.variantSize,
        variantColor: master.variantColor,
        fabricMaterial: master.fabricMaterial,
        metalType: master.metalType || (isJewelleryMode ? 'Gold' : undefined),
        purity: master.purity,
        grossWeightGrams: master.grossWeightGrams,
        stoneWeightGrams: master.stoneWeightGrams,
        netWeightGrams: netWt > 0 ? netWt : undefined,
        huidNumber: master.huidNumber,
        metalRatePerGram: boardRate > 0 ? boardRate : undefined,
        makingChargeType: master.defaultMakingChargeType || (master.metalType ? 'PER_GRAM' : undefined),
        makingChargeValue: makingVal > 0 ? makingVal : undefined,
        makingChargesAmount: jewelleryPricing.makingChargesAmount > 0 ? jewelleryPricing.makingChargesAmount : undefined,
      };
    });
    setItems(nextItems);
    if (!docTypeManuallySet && invoiceType !== 'DELIVERY_CHALLAN' && invoiceType !== 'PROFORMA' && invoiceType !== 'EXPORT') {
      setInvoiceType(resolveAutoInvoiceType(partyGstType, nextItems));
    }
  };

  const handleBatchSelect = (lineId: string, batchId: string) => {
    const batch = (data.itemBatches || []).find(b => b.id === batchId);
    setItems(prev => prev.map(line => {
      if (line.id !== lineId) return line;
      if (!batch) {
        return { ...line, batchId: undefined, batchNumber: undefined, mfgDate: undefined, expiryDate: undefined };
      }
      const packCount = line.packUnitsCount || 1;
      const basePackRate = batch.salesRate || (line.billingMode === 'LOOSE' && packCount > 1 ? line.rate * packCount : line.rate);
      const rate = line.billingMode === 'LOOSE' && packCount > 1
        ? Math.round((basePackRate / packCount) * 100) / 100
        : basePackRate;
      const qty = Number(line.quantity) || 0;
      const disc = Number(line.discountPercent) || 0;
      const taxRate = Number(line.taxRate) || 0;
      const sub = qty * rate * (1 - disc / 100);
      const taxAmount = (sub * taxRate) / 100;
      return {
        ...line,
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        mfgDate: batch.mfgDate,
        expiryDate: batch.expiryDate,
        mrp: batch.mrp ?? line.mrp,
        barcode: batch.barcode ?? line.barcode,
        rate,
        taxAmount,
        totalAmount: sub + taxAmount,
      };
    }));
  };

  const handleBillingUnitModeToggle = (lineId: string, nextMode: 'PACK' | 'LOOSE') => {
    setItems(prev => prev.map(line => {
      if (line.id !== lineId) return line;
      const master = data.items.find(i => i.id === line.itemId);
      const packCount = line.packUnitsCount || master?.packUnitsCount || 1;
      if (packCount <= 1) return line;
      const currentMode = line.billingMode || 'PACK';
      if (currentMode === nextMode) return line;

      const qty = Number(line.quantity) || 0;
      const newRate = nextMode === 'LOOSE'
        ? Math.round(((Number(line.rate) || 0) / packCount) * 100) / 100
        : Math.round(((Number(line.rate) || 0) * packCount) * 100) / 100;
      const newUnit = nextMode === 'LOOSE' ? 'TAB' : (master?.unit || 'STRIP');
      const stockDeductionQty = nextMode === 'LOOSE'
        ? Math.round((qty / packCount) * 10000) / 10000
        : qty;

      const disc = Number(line.discountPercent) || 0;
      const taxRate = isSellerComposition ? 0 : (Number(line.taxRate) || 0);
      const cessPercent = showCessCol ? (Number(line.cessPercent) || 0) : 0;
      const sub = qty * newRate * (1 - disc / 100);
      const taxAmount = (sub * taxRate) / 100;
      const cessAmount = (sub * cessPercent) / 100;

      return {
        ...line,
        billingMode: nextMode,
        unit: newUnit,
        rate: newRate,
        stockDeductionQty,
        taxAmount,
        cessAmount,
        totalAmount: sub + taxAmount + cessAmount,
      };
    }));
  };

  const handleLineChange = (lineId: string, field: keyof InvoiceItem, value: any) => {
    const jewelleryFieldKeys: Array<keyof InvoiceItem> = [
      'metalType',
      'purity',
      'huidNumber',
      'grossWeightGrams',
      'stoneWeightGrams',
      'netWeightGrams',
      'metalRatePerGram',
      'makingChargeType',
      'makingChargeValue',
    ];

    const nextItems = items.map(line => {
      if (line.id !== lineId) return line;

      const updated: InvoiceItem = {
        ...line,
        [field]: field === 'huidNumber' ? sanitizeHuidNumber(String(value)) : value,
      };

      if (jewelleryFieldKeys.includes(field)) {
        if (field === 'grossWeightGrams' || field === 'stoneWeightGrams') {
          updated.netWeightGrams = computeNetWeightGrams(updated.grossWeightGrams, updated.stoneWeightGrams);
        }
        if ((field === 'metalType' || field === 'purity') && !(Number(updated.metalRatePerGram) > 0)) {
          const boardRate = resolveRateFromBoard(jewelleryRates, updated.metalType, updated.purity);
          if (boardRate > 0) updated.metalRatePerGram = boardRate;
        }
        const pricing = computeJewelleryLinePricing(updated);
        updated.makingChargesAmount = pricing.makingChargesAmount > 0 ? pricing.makingChargesAmount : 0;
        if (pricing.netWeightGrams > 0 && ((Number(updated.metalRatePerGram) || 0) > 0 || (Number(updated.makingChargeValue) || 0) > 0)) {
          updated.rate = pricing.lineUnitRate;
        }
      }

      const qty = Number(updated.quantity) || 0;
      const rate = Number(updated.rate) || 0;
      const disc = Number(updated.discountPercent) || 0;
      const taxRate = isSellerComposition ? 0 : (Number(updated.taxRate) || 0);
      const cessPercent = showCessCol ? (Number(updated.cessPercent) || 0) : 0;
      const packCount = updated.packUnitsCount || 1;
      const stockDeductionQty = updated.billingMode === 'LOOSE' && packCount > 1
        ? Math.round((qty / packCount) * 10000) / 10000
        : qty;

      const sub = qty * rate * (1 - disc / 100);
      const taxAmount = (sub * taxRate) / 100;
      const cessAmount = (sub * cessPercent) / 100;
      const totalAmount = sub + taxAmount + cessAmount;

      return {
        ...updated,
        stockDeductionQty,
        taxRate,
        taxAmount,
        cessPercent,
        cessAmount,
        totalAmount
      };
    });
    setItems(nextItems);
    if (field === 'taxRate' && !docTypeManuallySet && invoiceType !== 'DELIVERY_CHALLAN' && invoiceType !== 'PROFORMA' && invoiceType !== 'EXPORT') {
      setInvoiceType(resolveAutoInvoiceType(partyGstType, nextItems));
    }
  };

  const handleApplyJewelleryRatesBoard = (overrideBoard?: JewelleryRateBoard) => {
    const board = overrideBoard || jewelleryRates;
    setItems(prev => prev.map(line => {
      if (!hasJewelleryItemSpecs(line)) return line;
      const resolvedRate = resolveRateFromBoard(board, line.metalType, line.purity);
      if (resolvedRate <= 0) return line;
      const updated: InvoiceItem = { ...line, metalRatePerGram: resolvedRate };
      const pricing = computeJewelleryLinePricing(updated);
      updated.makingChargesAmount = pricing.makingChargesAmount > 0 ? pricing.makingChargesAmount : 0;
      if (pricing.netWeightGrams > 0) {
        updated.rate = pricing.lineUnitRate;
      }
      const qty = Number(updated.quantity) || 0;
      const disc = Number(updated.discountPercent) || 0;
      const taxRate = isSellerComposition ? 0 : (Number(updated.taxRate) || 0);
      const cessPercent = showCessCol ? (Number(updated.cessPercent) || 0) : 0;
      const sub = qty * updated.rate * (1 - disc / 100);
      const taxAmount = (sub * taxRate) / 100;
      const cessAmount = (sub * cessPercent) / 100;
      return {
        ...updated,
        taxAmount,
        cessAmount,
        totalAmount: sub + taxAmount + cessAmount,
      };
    }));
  };

  const handleAddLine = () => {
    const newLine: InvoiceItem = {
      id: 'line_' + Date.now() + Math.random().toString(36).substring(2, 5),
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
    setItems(prev => [...prev, newLine]);
  };

  const handleRemoveLine = (lineId: string) => {
    if (items.length <= 1) return;
    setItems(prev => prev.filter(i => i.id !== lineId));
  };

  // Calculations (respect Seller Composition, Bill of Supply / Nil Rated / Exempt 0% GST, Cess & Auto Round-Off)
  const isZeroTaxInvoice =
    isSellerComposition ||
    isBillOfSupplyOrExempt ||
    (forceZeroTaxByCompany && invoiceType !== 'TAX_INVOICE' && invoiceType !== 'EXPORT' && invoiceType !== 'PROFORMA');
  const subtotal = Math.round(items.reduce((acc, curr) => acc + (Number(curr.quantity) * Number(curr.rate)), 0) * 100) / 100;
  const totalDiscount = Math.round(items.reduce((acc, curr) => acc + (Number(curr.quantity) * Number(curr.rate) * (Number(curr.discountPercent) / 100)), 0) * 100) / 100;
  const totalTax = isZeroTaxInvoice
    ? 0
    : Math.round(items.reduce((acc, curr) => acc + (Number(curr.taxAmount) || 0), 0) * 100) / 100;
  const cessAmount = (isZeroTaxInvoice || !showCessCol)
    ? 0
    : Math.round(items.reduce((acc, curr) => acc + (Number(curr.cessAmount) || 0), 0) * 100) / 100;

  const cgstAmount = isInterState ? 0 : Math.round((totalTax / 2) * 100) / 100;
  const sgstAmount = isInterState ? 0 : Math.round((totalTax - cgstAmount) * 100) / 100;
  const igstAmount = isInterState ? totalTax : 0;

  const rawBeforeExchange = Math.round(((subtotal - totalDiscount) + cgstAmount + sgstAmount + igstAmount + cessAmount) * 100) / 100;
  const oldGoldDeduction = oldGoldExchange.enabled
    ? roundMoney(Math.max(0, Number(oldGoldExchange.exchangeValue) || 0))
    : 0;
  const rawTotal = Math.round(Math.max(0, rawBeforeExchange - oldGoldDeduction) * 100) / 100;
  const useAutoRoundOff = Boolean(appConfig.autoRoundOff) && Boolean(smartSettings.autoSubRupeeRoundOff);
  const grandTotal = useAutoRoundOff
    ? Math.round(rawTotal)
    : rawTotal;
  const roundOff = Math.round((grandTotal - rawTotal) * 100) / 100;
  const showDiscountCol =
    smartSettings.showDiscountColumnInInvoices ||
    items.some((it) => (Number(it.discountPercent) || 0) > 0);
  const showDispatchSection =
    smartSettings.showDispatchAndOrderDetails ||
    invoiceType === 'DELIVERY_CHALLAN' ||
    showShippingDetails;
  const needsEwayBillPrompt =
    smartSettings.autoPromptEwayBillAbove50k &&
    grandTotal > 50000 &&
    !hideGstColumnsInTable &&
    invoiceType !== 'PROFORMA' &&
    !ewayBillNumber.trim();
  const selectedPartyLiveBalance = React.useMemo(() => {
    if (!selectedParty) return 0;
    return calculatePartyOutstanding(selectedParty, data);
  }, [selectedParty, data]);

  // Negative Stock Check (skipped in Accounting-Without-Inventory, Sales Orders, or Challan-converted invoices)
  const negativeStockWarnings = (accountsOnly || isSalesOrderMode || editingInvoice?.skipStockDeduction)
    ? []
    : evaluateCartNegativeStock(items, data.items, godowns, godownId, editingInvoice);

  // Party Credit Limit & Overdue Bills Check (skipped for non-accounting Delivery Challans & Sales Orders)
  const partyCreditEval = selectedParty && invoiceType !== 'DELIVERY_CHALLAN' && !isSalesOrderMode
    ? evaluatePartyCreditAndOverdue(
        selectedParty,
        data,
        date,
        Math.max(0, grandTotal - (amountPaid || 0)),
        editingInvoice?.id,
        appConfig.showCreditLimitWarning ? appConfig.creditLimitAmount : 0
      )
    : null;
  const hasCreditAlert = Boolean(partyCreditEval && partyCreditEval.creditLimitExceeded);
  const hasOverdueAlert = Boolean(partyCreditEval && partyCreditEval.overdueInvoices.length > 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!selectedParty) {
      setValidationError(isHindi ? 'कृपया ग्राहक पार्टी चुनें।' : 'Please select a customer party.');
      return;
    }
    if (!invoiceNumber.trim()) {
      setValidationError(
        isSalesOrderMode
          ? (isHindi ? 'सेल्स ऑर्डर नंबर आवश्यक है।' : 'Sales Order Number is required.')
          : (isHindi ? 'इनवॉइस नंबर आवश्यक है।' : 'Invoice Number is required.')
      );
      return;
    }
    if (isSalesOrderMode) {
      const isDuplicateSo = allSalesOrdersForForm.some(
        so => so.id !== editingSalesOrder?.id && so.soNumber.trim().toLowerCase() === invoiceNumber.trim().toLowerCase()
      );
      if (isDuplicateSo) {
        setValidationError(isHindi ? `सेल्स ऑर्डर नंबर "${invoiceNumber}" पहले से मौजूद है।` : `Sales Order Number "${invoiceNumber}" already exists.`);
        return;
      }
    } else {
      const isDuplicate = data.invoices.some(
        i => i.id !== editingInvoice?.id && i.invoiceNumber.trim().toLowerCase() === invoiceNumber.trim().toLowerCase()
      );
      if (isDuplicate) {
        setValidationError(isHindi ? `इनवॉइस नंबर "${invoiceNumber}" पहले से मौजूद है।` : `Invoice Number "${invoiceNumber}" already exists.`);
        return;
      }
      if (!isDateInFinancialYear(date, fyRange.fyStart)) {
        setValidationError(
          isHindi
            ? `अमान्य इनवॉइस तिथि (${date}): सेल इनवॉइस सक्रिय वित्तीय वर्ष ${fyRange.label} (${fyRange.displayRange}) के भीतर होना चाहिए।`
            : `Out-of-FY Invoice Date (${date}): Sales Invoice must fall within active ${fyRange.label} (${fyRange.displayRange}).`
        );
        return;
      }
      if (isDateLockedByBooksLock(date, appConfig.booksLockDate)) {
        setValidationError(
          isHindi
            ? `लेखा पुस्तकें लॉक हैं: ${appConfig.booksLockDate} या उससे पहले की तिथि में इनवॉइस दर्ज/संपादित नहीं किया जा सकता।`
            : `Books Locked: Invoices dated on or before ${appConfig.booksLockDate} are frozen in Settings.`
        );
        return;
      }
    }
    if (dueDate && dueDate < date) {
      setValidationError(
        isSalesOrderMode
          ? (isHindi ? 'अपेक्षित डिलीवरी तिथि ऑर्डर तिथि से पहले की नहीं हो सकती।' : 'Expected Delivery Date cannot be earlier than Order Date.')
          : (isHindi ? 'नियत तिथि (Due Date) इनवॉइस तिथि से पहले की नहीं हो सकती।' : 'Payment Due Date cannot be earlier than Invoice Date.')
      );
      return;
    }
    if (partyGstType === 'REGULAR' || partyGstType === 'SEZ' || partyGstType === 'COMPOSITION') {
      const partyGstinCheck = isOptionalGstinValid(effectivePartyGstin);
      if (!partyGstinCheck.valid) {
        setValidationError(isHindi ? (partyGstinCheck.errorHindi || 'ग्राहक GSTIN अमान्य है।') : (partyGstinCheck.error || 'Customer GSTIN is invalid.'));
        return;
      }
    }
    if (!sameAsBilling) {
      const shipGstinCheck = isOptionalGstinValid(shippingGstin);
      if (!shipGstinCheck.valid) {
        setValidationError(isHindi ? (shipGstinCheck.errorHindi || 'शिपिंग GSTIN अमान्य है।') : (shipGstinCheck.error || 'Invalid Shipping GSTIN.'));
        return;
      }
    }
    if (items.length === 0 || items.some(it => !it.itemName.trim() || Number(it.quantity) <= 0 || Number(it.rate) < 0 || Number(it.discountPercent) < 0 || Number(it.discountPercent) > 100)) {
      setValidationError(isHindi ? 'सभी आइटम का नाम, मात्रा (> 0), दर (>= 0) और छूट (0-100%) सही होनी चाहिए।' : 'Every line item must have valid name, Quantity > 0, Rate >= 0, and Discount 0–100%.');
      return;
    }
    if (!isZeroTaxInvoice && appConfig.hsnMandatory && items.some(it => (it.hsnSacCode || '').trim().length < 4)) {
      setValidationError(isHindi ? 'सेटिंग्स में HSN/SAC अनिवार्य है — प्रत्येक आइटम में कम से कम 4 अंकों का HSN/SAC कोड भरें।' : 'HSN/SAC code (min 4 digits) is mandatory per Settings.');
      return;
    }
    if (negativeStockPolicy === 'BLOCK' && negativeStockWarnings.length > 0) {
      const w = negativeStockWarnings[0];
      setValidationError(
        isHindi
          ? `स्टॉक अवरुद्ध (Blocked): "${w.name}" का केवल ${w.available} ${w.unit} उपलब्ध है (मांग: ${w.reqQty})। कम स्टॉक बिलिंग बंद (BLOCK) सेट है।`
          : `Stock Blocked: "${w.name}" only has ${w.available} ${w.unit} in stock (requested ${w.reqQty}). Negative stock billing is blocked.`
      );
      return;
    }
    if (negativeStockPolicy === 'WARN' && negativeStockWarnings.length > 0 && !confirmNegativeStock) {
      const w = negativeStockWarnings[0];
      setValidationError(
        isHindi
          ? `कम स्टॉक चेतावनी: "${w.name}" का स्टॉक केवल ${w.available} ${w.unit} उपलब्ध है (मांग: ${w.reqQty})। जारी रखने के लिए नीचे पुष्टि चेकबॉक्स चुनें।`
          : `Negative Stock Warning: "${w.name}" only has ${w.available} ${w.unit} in stock (requested ${w.reqQty}). Check the confirmation box below to proceed.`
      );
      return;
    }
    if ((hasCreditAlert || hasOverdueAlert) && !confirmCreditOverride) {
      if (hasCreditAlert && partyCreditEval) {
        setValidationError(
          isHindi
            ? `क्रेडिट सीमा चेतावनी: इस बिल के बाद ${selectedParty.name} का बकाया (${formatCurrency(partyCreditEval.projectedBalance, currency)}) क्रेडिट सीमा (${formatCurrency(partyCreditEval.creditLimit, currency)}) से अधिक हो जाएगा। पुष्टि चेकबॉक्स चुनें।`
            : `Credit Limit Exceeded: ${selectedParty.name} projected balance (${formatCurrency(partyCreditEval.projectedBalance, currency)}) exceeds limit (${formatCurrency(partyCreditEval.creditLimit, currency)}). Check override box below.`
        );
      } else if (hasOverdueAlert && partyCreditEval) {
        setValidationError(
          isHindi
            ? `बकाया अलर्ट: ${selectedParty.name} के ${partyCreditEval.overdueInvoices.length} बिल (${formatCurrency(partyCreditEval.totalOverdueAmount, currency)}) नियत तिथि से अधिक बकाया हैं। जारी रखने के लिए नीचे पुष्टि चेकबॉक्स चुनें।`
            : `Overdue Bills Alert: ${selectedParty.name} has ${partyCreditEval.overdueInvoices.length} overdue bill(s) totaling ${formatCurrency(partyCreditEval.totalOverdueAmount, currency)}. Check approval box below.`
        );
      }
      return;
    }
    if (oldGoldExchange.enabled && oldGoldDeduction >= rawBeforeExchange) {
      setValidationError(
        isHindi
          ? 'पुराने सोने/चांदी के एक्सचेंज की कटौती राशि कुल बिल राशि से कम होनी चाहिए।'
          : 'Old Gold / Silver Exchange deduction must be less than the Gross Invoice Total.'
      );
      return;
    }
    if (!isSalesOrderMode && invoiceType !== 'DELIVERY_CHALLAN' && grandTotal <= 0) {
      setValidationError(isHindi ? 'इनवॉइस की कुल देय राशि ₹0 से अधिक होनी चाहिए।' : 'Grand Total must be greater than zero.');
      return;
    }
    if (isSalesOrderMode && grandTotal <= 0) {
      setValidationError(isHindi ? 'सेल्स ऑर्डर की कुल राशि ₹0 से अधिक होनी चाहिए।' : 'Sales Order Total must be greater than zero.');
      return;
    }
    if (!isSalesOrderMode && invoiceType !== 'DELIVERY_CHALLAN' && (amountPaid < 0 || amountPaid > grandTotal)) {
      setValidationError(isHindi ? 'प्राप्त राशि 0 से कम या कुल देय राशि से अधिक नहीं हो सकती।' : 'Advance received cannot be negative or exceed Grand Total.');
      return;
    }

    // Ensure no duplicate IMEI / Serial selected across rows on this invoice
    const usedTokensOnInvoice = new Set<string>();
    for (const it of items) {
      for (const se of it.serialEntries || []) {
        for (const tok of extractSerialTokens(se)) {
          if (usedTokensOnInvoice.has(tok)) {
            setValidationError(
              isHindi
                ? `डुप्लीकेट IMEI/सीरियल: ${tok} इस इनवॉइस में एक से अधिक बार चुना गया है।`
                : `Duplicate IMEI / Serial "${tok}" is selected more than once on this invoice.`
            );
            return;
          }
          usedTokensOnInvoice.add(tok);
        }
      }
    }

    const baseSanitized = isZeroTaxInvoice
      ? items.map(it => {
          const lineSub = (Number(it.quantity) || 0) * (Number(it.rate) || 0) * (1 - (Number(it.discountPercent) || 0) / 100);
          const master = data.items.find(m => m.id === it.itemId);
          const wMonths = it.warrantyMonths ?? master?.warrantyMonths;
          const wExp = computeWarrantyExpiryDate(date, wMonths);
          return {
            ...it,
            godownId: it.godownId || godownId,
            stockDeductionQty: editingInvoice?.skipStockDeduction ? 0 : it.stockDeductionQty,
            taxRate: 0,
            taxAmount: 0,
            cessPercent: 0,
            cessAmount: 0,
            totalAmount: Math.round(lineSub * 100) / 100,
            brand: it.brand ?? master?.brand,
            modelVariant: it.modelVariant ?? master?.modelVariant,
            warrantyMonths: wMonths,
            warrantyExpiryDate: wExp,
            articleStyleNo: it.articleStyleNo ?? master?.articleStyleNo,
            variantSize: it.variantSize ?? master?.variantSize,
            variantColor: it.variantColor ?? master?.variantColor,
            fabricMaterial: it.fabricMaterial ?? master?.fabricMaterial,
            serialEntries: (it.serialEntries || []).map(se => ({
              ...se,
              warrantyMonths: se.warrantyMonths ?? wMonths,
              warrantyExpiryDate: computeWarrantyExpiryDate(date, se.warrantyMonths ?? wMonths),
            })),
          };
        })
      : items.map(it => {
          const master = data.items.find(m => m.id === it.itemId);
          const wMonths = it.warrantyMonths ?? master?.warrantyMonths;
          const wExp = computeWarrantyExpiryDate(date, wMonths);
          return {
            ...it,
            godownId: it.godownId || godownId,
            stockDeductionQty: editingInvoice?.skipStockDeduction ? 0 : it.stockDeductionQty,
            cessPercent: showCessCol ? (Number(it.cessPercent) || 0) : 0,
            cessAmount: showCessCol ? (Number(it.cessAmount) || 0) : 0,
            brand: it.brand ?? master?.brand,
            modelVariant: it.modelVariant ?? master?.modelVariant,
            warrantyMonths: wMonths,
            warrantyExpiryDate: wExp,
            articleStyleNo: it.articleStyleNo ?? master?.articleStyleNo,
            variantSize: it.variantSize ?? master?.variantSize,
            variantColor: it.variantColor ?? master?.variantColor,
            fabricMaterial: it.fabricMaterial ?? master?.fabricMaterial,
            serialEntries: (it.serialEntries || []).map(se => ({
              ...se,
              warrantyMonths: se.warrantyMonths ?? wMonths,
              warrantyExpiryDate: computeWarrantyExpiryDate(date, se.warrantyMonths ?? wMonths),
            })),
          };
        });

    const isChallanDoc = invoiceType === 'DELIVERY_CHALLAN';
    const effectiveAmountPaid = isChallanDoc ? 0 : amountPaid;
    const finalPaymentMode = isChallanDoc
      ? 'CREDIT'
      : effectiveAmountPaid > 0
      ? (paymentMode && paymentMode !== 'CREDIT' ? paymentMode : 'CASH')
      : 'CREDIT';
    const finalPaymentAccountId = isChallanDoc
      ? undefined
      : effectiveAmountPaid > 0
      ? (paymentAccountId || (isBankPaymentMode(finalPaymentMode) ? (bankLedgers[0]?.id || 'acc_bank') : (cashLedgers[0]?.id || 'acc_cash')))
      : undefined;

    const preservedExtraLines = (editingInvoice?.extraLedgerLines || []).filter(
      (l) => l.accountId !== 'acc_old_gold_exchange'
    );
    const nextExtraLedgerLines =
      oldGoldExchange.enabled && oldGoldDeduction > 0
        ? [
            ...preservedExtraLines,
            {
              accountId: 'acc_old_gold_exchange',
              accountName: 'Old Gold / Silver Exchange (Trade-In)',
              debit: oldGoldDeduction,
              credit: 0,
            },
          ]
        : preservedExtraLines.length > 0
        ? preservedExtraLines
        : undefined;

    if (isSalesOrderMode && onSaveSalesOrder) {
      const salesOrderPayload: SalesOrder = {
        id: editingSalesOrder ? editingSalesOrder.id : `so_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        docType: 'SALES_ORDER',
        companyId: data.company.id,
        soNumber: invoiceNumber.trim(),
        date,
        expectedDeliveryDate: dueDate || date,
        partyId: selectedParty.id,
        partyName: selectedParty.name,
        partyGstin: partyGstType === 'UNREGISTERED' ? 'URP' : (effectivePartyGstin || 'URP'),
        partyGstCategory: mapFormTypeToPartyCategory(partyGstType),
        partyAddress: selectedParty.address,
        partyState: selectedParty.state,
        placeOfSupply: selectedParty.state,
        isInterState,
        godownId,
        godownName: selectedGodown?.name || 'Main Godown',
        salesperson: salesperson.trim() || undefined,
        items: baseSanitized,
        subtotal,
        totalDiscount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        cessAmount,
        totalTax,
        roundOff,
        grandTotal,
        status: editingSalesOrder?.status || 'OPEN',
        convertedToInvoiceId: editingSalesOrder?.convertedToInvoiceId,
        convertedToInvoiceNumber: editingSalesOrder?.convertedToInvoiceNumber,
        referenceNo: referenceNo.trim() || undefined,
        notes: notes.trim() || undefined,
        termsOfDelivery: termsOfDelivery.trim() || undefined,
        termsOfPayment: termsOfPayment.trim() || undefined,
        createdAt: editingSalesOrder?.createdAt || new Date().toISOString(),
      };
      onSaveSalesOrder(salesOrderPayload);
      return;
    }

    const newInvoice: SalesInvoice = {
      id: editingInvoice ? editingInvoice.id : 'inv_' + Date.now(),
      invoiceNumber: invoiceNumber.trim(),
      date,
      dueDate,
      invoiceType,
      godownId,
      godownName: selectedGodown?.name || 'Main Godown',
      partyId: selectedParty.id,
      partyName: selectedParty.name,
      partyGstin: partyGstType === 'UNREGISTERED' ? 'URP' : (effectivePartyGstin || 'URP'),
      partyGstCategory: mapFormTypeToPartyCategory(partyGstType),
      partyAddress: selectedParty.address,
      partyState: selectedParty.state,
      placeOfSupply: selectedParty.state,
      isInterState,
      items: baseSanitized,
      subtotal,
      totalDiscount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      cessAmount,
      totalTax,
      roundOff,
      registrationTypeAtSupply:
        invoiceType === 'TAX_INVOICE' && taxProfile.gstRegistrationType === 'UNREGISTERED'
          ? 'REGULAR'
          : taxProfile.gstRegistrationType,
      grandTotal,
      amountPaid: effectiveAmountPaid,
      paymentMode: finalPaymentMode,
      paymentAccountId: finalPaymentAccountId,
      paymentBreakdown: undefined,
      showAdvanceOnInvoice: isChallanDoc ? false : showAdvanceOnInvoice,
      advanceNote: isChallanDoc ? undefined : (advanceNote.trim() || undefined),
      status: isChallanDoc
        ? 'UNPAID'
        : effectiveAmountPaid >= grandTotal
        ? 'PAID'
        : effectiveAmountPaid > 0
        ? 'PARTIAL'
        : status,
      notes,
      isRecurring: false,
      frequency: 'NONE',
      // Shipping & Dispatch details
      shippingName: sameAsBilling ? selectedParty.name : (shippingName || selectedParty.name),
      shippingGstin: sameAsBilling
        ? (partyGstType === 'UNREGISTERED' ? 'URP' : (effectivePartyGstin || selectedParty.gstin))
        : (shippingGstin || selectedParty.gstin),
      shippingAddress: sameAsBilling ? selectedParty.address : (shippingAddress || selectedParty.address),
      shippingState: sameAsBilling ? selectedParty.state : (shippingState || selectedParty.state),
      referenceNo: referenceNo.trim() || undefined,
      referenceDate: referenceDate || undefined,
      deliveryNoteNo,
      deliveryNoteDate,
      orderReferenceNo,
      orderDate,
      shippedVia,
      destination: destination.trim() || undefined,
      termsOfPayment: termsOfPayment.trim() || undefined,
      termsOfDelivery,
      ewayBillNumber: ewayBillNumber.trim() || undefined,
      ewayBillDate: editingInvoice?.ewayBillDate,
      vehicleNo: vehicleNo.trim() || undefined,
      driverName: driverName.trim() || undefined,
      transporterName: transporterName.trim() || shippedVia.trim() || undefined,
      challanReason: isChallanDoc ? (challanReason || 'Supply on Approval') : (editingInvoice?.challanReason || undefined),
      deliveryStatus: isChallanDoc ? (deliveryStatus || 'Pending Dispatch') : (editingInvoice?.deliveryStatus || undefined),
      convertedToInvoiceId: editingInvoice?.convertedToInvoiceId,
      convertedToInvoiceNumber: editingInvoice?.convertedToInvoiceNumber,
      sourceChallanId: editingInvoice?.sourceChallanId,
      sourceChallanNumber: editingInvoice?.sourceChallanNumber,
      sourceSalesOrderId: editingInvoice?.sourceSalesOrderId || prefillFromSalesOrder?.id,
      sourceSalesOrderNumber: editingInvoice?.sourceSalesOrderNumber || prefillFromSalesOrder?.soNumber,
      skipStockDeduction: editingInvoice?.skipStockDeduction,
      patientName: patientName.trim() || undefined,
      patientAgeGender: patientAgeGender.trim() || undefined,
      doctorName: doctorName.trim() || undefined,
      salesperson: salesperson.trim() || undefined,
      oldGoldExchange:
        !isChallanDoc && oldGoldExchange.enabled && oldGoldDeduction > 0
          ? {
              ...oldGoldExchange,
              enabled: true,
              exchangeValue: oldGoldDeduction,
            }
          : undefined,
      jewelleryRates: isJewelleryMode ? jewelleryRates : undefined,
      extraLedgerLines: isChallanDoc ? undefined : nextExtraLedgerLines,
    };

    onSaveInvoice(newInvoice);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-[95vw] sm:w-full max-w-5xl mx-auto max-h-[94vh] flex flex-col shadow-2xl overflow-hidden text-[var(--text-primary)] box-border">
        {/* Top Bar */}
        <div className="px-4 py-2.5 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {invoiceType === 'DELIVERY_CHALLAN' ? (
              <Truck className="w-5 h-5 text-amber-500 shrink-0" />
            ) : (
              <Receipt className="w-5 h-5 text-indigo-500 shrink-0" />
            )}
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
              {isSalesOrderMode
                ? (editingSalesOrder
                    ? (isHindi ? `सेल्स ऑर्डर अपडेट करें #${editingSalesOrder.soNumber}` : `Edit Sales Order #${editingSalesOrder.soNumber}`)
                    : (isHindi ? 'नया सेल्स ऑर्डर बनाएँ' : 'Create New Sales Order'))
                : editingInvoice
                ? (invoiceType === 'DELIVERY_CHALLAN'
                    ? (isHindi ? `डिलीवरी चालान अपडेट करें #${editingInvoice.invoiceNumber}` : `Edit Delivery Challan #${editingInvoice.invoiceNumber}`)
                    : (isHindi ? 'सेल इनवॉइस अपडेट करें (Edit Invoice)' : `Edit Sales Invoice #${editingInvoice.invoiceNumber}`))
                : (invoiceType === 'DELIVERY_CHALLAN'
                    ? (isHindi ? 'नया डिलीवरी चालान बनाएँ' : 'Create Delivery Challan')
                    : (isHindi ? 'नया जीएसटी सेल इनवॉइस बनाएँ' : 'Create New Sales Invoice'))}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!isSalesOrderMode && !editingInvoice && (
              <button
                type="button"
                onClick={() => {
                  if (!allowAiScanner) {
                    onUpgradePlan?.();
                    return;
                  }
                  setShowPdfImporter(true);
                }}
                className="flex items-center gap-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white hv-keep-white font-bold text-xs px-2.5 py-1.5 rounded-lg shadow-sm transition cursor-pointer whitespace-nowrap"
                title={!allowAiScanner ? (aiScannerLockReason === 'AMC_EXPIRED' ? 'Optional Annual AMC Renewal Required' : 'Business Pro Edition Required') : (isHindi ? 'PDF या फोटो बिल से ग्राहक व आइटम स्वतः भरें' : 'Scan PDF / Photo Bill to auto-fill Customer & Items')}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-100" />
                <span>{isHindi ? 'AI PDF बिल' : 'AI PDF Bill'}</span>
                {!allowAiScanner && (
                  <span className="text-[9px] bg-black/30 px-1 py-0.2 rounded font-black">
                    {aiScannerLockReason === 'AMC_EXPIRED' ? 'AMC' : 'PRO'}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] rounded-lg hover:bg-[var(--hover-surface)] border border-[var(--border-primary)] transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Invoice Form Body */}
        <form onSubmit={handleSubmit} className="p-2.5 sm:p-3 overflow-y-auto space-y-2.5 text-xs">
          {importNotice && (
            <div className="p-2.5 hv-pill-emerald border rounded-xl font-bold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>{importNotice}</span>
              </div>
              <button type="button" onClick={() => setImportNotice(null)} className="opacity-80 hover:opacity-100 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {validationError && (
            <div className="p-2.5 hv-pill-rose border rounded-xl font-bold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{validationError}</span>
              </div>
              <button type="button" onClick={() => setValidationError(null)} className="opacity-80 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {/* Section 1: Customer & Basic Details */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 hv-elevated p-2.5 rounded-xl border border-[var(--border-primary)]">
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-[var(--text-secondary)] font-semibold">
                  {isHindi ? 'ग्राहक / पार्टी चुनें' : 'Select Customer Party *'}
                </label>
                <button
                  type="button"
                  onClick={() => setShowQuickPartyModal(true)}
                  className="text-[11px] hv-pill-indigo border font-bold flex items-center gap-1 px-2 py-0.5 rounded-lg transition"
                  title={isHindi ? 'नया ग्राहक त्वरित जोड़ें' : '+ Add New Customer Party'}
                >
                  <UserPlus className="w-3 h-3" />
                  <span>{isHindi ? '+ नया ग्राहक (Party)' : '+ Quick Party'}</span>
                </button>
              </div>
              <SearchablePartySelect
                parties={customerParties}
                selectedPartyId={partyId}
                onSelectParty={handlePartySelect}
                isHindi={isHindi}
                onAddNewParty={() => setShowQuickPartyModal(true)}
                placeholder={isHindi ? '🔍 ग्राहक खोजें या चुनें...' : '🔍 Search or select customer party...'}
              />
              {selectedParty && smartSettings.showLiveAccountBalanceDuringEntry && (
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-primary)]">
                  <span className="text-[var(--text-muted)] font-medium">
                    {isHindi ? 'लाइव पार्टी बैलेंस:' : 'Live Ledger Balance:'}
                  </span>
                  <span className={`font-mono tabular-nums font-bold ${selectedPartyLiveBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-indigo-600 dark:text-indigo-400'}`}>
                    {formatCurrency(Math.abs(selectedPartyLiveBalance), currency)}
                    {smartSettings.useDrCrLabels
                      ? (selectedPartyLiveBalance >= 0 ? ' Dr' : ' Cr')
                      : (selectedPartyLiveBalance < 0 ? ' (Adv)' : '')}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isHindi ? 'पार्टी GST पंजीकरण प्रकार' : 'Party GST Type'}
              </label>
              <select
                value={partyGstType}
                onChange={(e) => handlePartyGstTypeChange(e.target.value as PartyGstFormType)}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold focus:border-indigo-500 focus:outline-none"
              >
                <option value="REGULAR">Regular (Registered B2B)</option>
                <option value="UNREGISTERED">Unregistered / Consumer (B2C)</option>
                <option value="COMPOSITION">Composition Dealer</option>
                <option value="SEZ">SEZ / Export</option>
              </select>
              {(partyGstType === 'REGULAR' || partyGstType === 'SEZ') && (
                <div className="mt-2">
                  <label className="block text-[10px] text-[var(--text-muted)] font-semibold mb-0.5">
                    {isHindi ? 'ग्राहक GSTIN (15 अंक)' : 'Customer GSTIN'}
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={partyGstinInput}
                    onChange={(e) => setPartyGstinInput(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ''))}
                    placeholder="e.g. 27ABCDE1234F1Z5"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-1.5 font-mono text-xs uppercase focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isSalesOrderMode
                  ? (isHindi ? 'दस्तावेज़ प्रकार' : 'Document Type')
                  : (isHindi ? 'बिल / इनवॉइस प्रकार' : 'Document / Invoice Type')}
              </label>
              {isSalesOrderMode ? (
                <div className="w-full hv-pill-indigo border rounded-xl px-3 py-2 font-bold text-xs flex items-center justify-between">
                  <span>{isHindi ? 'सेल्स ऑर्डर (Sales Order)' : 'Sales Order (Pre-Invoice)'}</span>
                  <span className="text-[10px] uppercase tracking-wider opacity-80">Non-Posting</span>
                </div>
              ) : (
              <select
                value={invoiceType}
                disabled={Boolean(editingInvoice?.sourceChallanId || editingInvoice?.invoiceType === 'DELIVERY_CHALLAN')}
                onChange={(e) => {
                  const nextT = e.target.value as InvoiceType;
                  setDocTypeManuallySet(true);
                  setInvoiceType(nextT);
                  if (!editingInvoice) {
                    if (nextT === 'DELIVERY_CHALLAN' && (invoiceNumber.startsWith('INV') || invoiceNumber.startsWith('POS'))) {
                      setInvoiceNumber(generateNextNumber('DC', data.invoices));
                      setShowShippingDetails(true);
                    } else if (nextT !== 'DELIVERY_CHALLAN' && invoiceNumber.startsWith('DC')) {
                      setInvoiceNumber(generateNextNumber('INV', data.invoices));
                    }
                  }
                  if (nextT === 'DELIVERY_CHALLAN') {
                    setShowShippingDetails(true);
                    setAmountPaid(0);
                    setPaymentMode('CREDIT');
                    setPaymentAccountId('');
                    setShowAdvanceOnInvoice(false);
                    setAdvanceNote('');
                  }
                }}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold focus:border-indigo-500 focus:outline-none disabled:opacity-70"
              >
                {!isSellerComposition && <option value="TAX_INVOICE">Tax Invoice (GST)</option>}
                <option value="EXEMPT">Bill of Supply (Non-GST / Exempt)</option>
                <option value="DELIVERY_CHALLAN">{isHindi ? 'डिलीवरी चालान (Delivery Challan)' : 'Delivery Challan'}</option>
                <option value="RETAIL_BILL">Retail Bill / POS Receipt</option>
                <option value="PROFORMA">Proforma Invoice</option>
                {!isSellerComposition && <option value="EXPORT">Export / SEZ Invoice</option>}
                <option value="NIL_RATED">Nil Rated Supply (0% GST)</option>
              </select>
              )}
              {!isSalesOrderMode && invoiceType === 'TAX_INVOICE' && partyGstType === 'UNREGISTERED' && (
                <div className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hv-pill-emerald border text-[11px] font-bold">
                  <span>B2C Tax Invoice → Routes to GSTR-1 Table 5/7 (B2C)</span>
                </div>
              )}
              {!isSalesOrderMode && invoiceType === 'TAX_INVOICE' && partyGstType === 'REGULAR' && (
                <div className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hv-pill-emerald border text-[11px] font-bold">
                  <span>B2B Tax Invoice → Routes to GSTR-1 Table 4 (B2B)</span>
                </div>
              )}
              {!isSalesOrderMode && invoiceType === 'TAX_INVOICE' && partyGstType === 'SEZ' && (
                <div className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hv-pill-emerald border text-[11px] font-bold">
                  <span>SEZ / Export Tax Invoice → Routes to GSTR-1 Table 4 / 6</span>
                </div>
              )}
              {!isSalesOrderMode && invoiceType === 'TAX_INVOICE' && partyGstType === 'COMPOSITION' && (
                <div className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hv-pill-amber border text-[11px] font-bold">
                  <span>Composition Party → Use Bill of Supply (Non-GST / Exempt)</span>
                </div>
              )}
              {!isSalesOrderMode && isBillOfSupplyOrExempt && (
                <div className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hv-pill-amber border text-[11px] font-bold">
                  <span>Bill of Supply → Routes to GSTR-1 Table 8 (Exempt / Nil)</span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isSalesOrderMode
                  ? (isHindi ? 'सेल्स ऑर्डर नंबर (SO No.) *' : 'SO Number *')
                  : invoiceType === 'DELIVERY_CHALLAN'
                  ? (isHindi ? 'चालान नंबर (Challan No.) *' : 'Challan Number *')
                  : (isHindi ? 'इनवॉइस नंबर' : 'Invoice Number')}
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 focus:border-indigo-500 focus:outline-none font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isSalesOrderMode
                  ? (isHindi ? 'ऑर्डर तिथि (Order Date)' : 'Order Date')
                  : (isHindi ? 'इनवॉइस तिथि' : 'Invoice Date')}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setDate(nextDate);
                  if (!dueDateManuallyEdited && nextDate) {
                    setDueDate(computeDueDateFromCreditDays(nextDate, selectedParty?.creditDays, isSalesOrderMode ? 7 : 15));
                  }
                }}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 focus:border-indigo-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[var(--text-secondary)] font-semibold">
                  {isSalesOrderMode
                    ? (isHindi ? 'अपेक्षित डिलीवरी तिथि' : 'Expected Delivery Date')
                    : (isHindi ? 'भुगतान नियत तिथि' : 'Payment Due Date')}
                </label>
                {selectedParty?.creditDays !== undefined && selectedParty.creditDays > 0 && (
                  <span className="text-[10px] font-bold hv-pill-indigo border px-1.5 py-0.5 rounded">
                    {selectedParty.creditDays}d terms
                  </span>
                )}
              </div>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDateManuallyEdited(true);
                  setDueDate(e.target.value);
                }}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {accountsOnly ? (
              <div className="flex flex-col justify-end">
                <div className="p-2.5 rounded-xl text-xs font-bold flex items-center justify-between border hv-pill-amber">
                  <span>{isHindi ? 'मोड:' : 'Mode:'}</span>
                  <span>{isHindi ? 'केवल अकाउंटिंग (No Stock)' : 'Accounts-Only (No Stock)'}</span>
                </div>
              </div>
            ) : (batchGodownActive || godowns.length > 1) ? (
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'स्रोत गोदाम (Dispatch Godown)' : 'Source Godown *'}
                </label>
                <select
                  value={godownId}
                  onChange={(e) => setGodownId(e.target.value)}
                  className="w-full hv-input text-cyan-500 border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold focus:border-cyan-500 focus:outline-none"
                >
                  {godowns.map(g => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>
            ) : null}

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isHindi ? 'सेल्समैन (वैकल्पिक)' : 'Salesperson (Optional)'}
              </label>
              <input
                type="text"
                list="hv-invoice-salesperson-list"
                value={salesperson}
                onChange={(e) => setSalesperson(e.target.value)}
                placeholder={isHindi ? 'चुनें या नया नाम लिखें...' : 'Select or type executive name...'}
                className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 focus:border-indigo-500 focus:outline-none"
              />
              <datalist id="hv-invoice-salesperson-list">
                {salespersonSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <div className={accountsOnly || batchGodownActive || godowns.length > 1 ? 'md:col-span-1 flex flex-col justify-end' : 'md:col-span-2 flex flex-col justify-end'}>
              {hideGstColumnsInTable ? (
                <div className="p-2 rounded-xl text-xs font-semibold flex items-center justify-between border hv-pill-amber">
                  <span>{isSellerComposition ? 'Composition Dealer Mode:' : 'Bill of Supply / Non-GST Mode:'}</span>
                  <span>
                    {isSellerComposition
                      ? 'Bill of Supply (0% Tax Collected from Buyer)'
                      : 'Bill of Supply (No GST Columns)'}
                  </span>
                </div>
              ) : (
                <div className={`p-2 rounded-xl text-xs font-semibold flex items-center justify-between border ${
                  isInterState ? 'hv-pill-amber' : 'hv-pill-emerald'
                }`}>
                  <span>Tax Class:</span>
                  <span>{isInterState ? 'IGST (Inter-state)' : 'CGST + SGST (Intra-state)'}</span>
                </div>
              )}
            </div>
          </div>

          {/* Delivery Challan Specific Transport & Reason Details */}
          {invoiceType === 'DELIVERY_CHALLAN' && (
            <div className="hv-pill-amber border rounded-xl p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-amber-500" />
                  <span className="font-bold text-xs text-[var(--text-primary)]">
                    {isHindi ? 'डिलीवरी चालान विवरण एवं वाहन ट्रैकिंग' : 'Delivery Challan Logistics & Reason (Rule 55)'}
                  </span>
                </div>
                <span className="text-[10px] font-bold hv-pill-amber border px-2 py-0.5 rounded-full">
                  Rule 55 CGST Rules
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'चालान का कारण (Challan Reason) *' : 'Challan Reason *'}
                  </label>
                  <select
                    value={challanReason}
                    onChange={(e) => setChallanReason(e.target.value)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 font-semibold"
                  >
                    <option value="Supply on Approval">Supply on Approval</option>
                    <option value="Job Work">Job Work</option>
                    <option value="Stock Transfer">Stock Transfer</option>
                    <option value="Liquid Gas/Goods">Liquid Gas/Goods</option>
                    <option value="Exhibition / Demo">Exhibition / Demo</option>
                    <option value="Others">Others</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'डिलीवरी स्थिति (Status)' : 'Delivery Status'}
                  </label>
                  <select
                    value={deliveryStatus}
                    onChange={(e) => setDeliveryStatus(e.target.value as DeliveryChallanStatus)}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 font-bold text-amber-500"
                  >
                    <option value="Pending Dispatch">Pending Dispatch</option>
                    <option value="In Transit">In Transit</option>
                    <option value="Delivered">Delivered</option>
                    <option value="Converted to Invoice">Converted to Invoice</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'वाहन संख्या (Vehicle No.)' : 'Vehicle No.'}
                  </label>
                  <input
                    type="text"
                    value={vehicleNo}
                    onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                    placeholder="e.g. MP09AB1234"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 font-mono uppercase"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'ड्राइवर / ट्रांसपोर्टर नाम' : 'Transporter / Driver Name'}
                  </label>
                  <input
                    type="text"
                    value={driverName || transporterName || shippedVia}
                    onChange={(e) => {
                      setDriverName(e.target.value);
                      setTransporterName(e.target.value);
                      setShippedVia(e.target.value);
                    }}
                    placeholder="e.g. VRL Logistics / Driver"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Patient & Doctor Prescription Details (Medical / Pharmacy Mode) */}
          {showDoctorPatientFields && (
            <div className="hv-pill-cyan border rounded-xl p-2.5 space-y-2">
              <div className="font-bold text-xs flex items-center gap-2">
                <span>🩺 {isHindi ? 'रोगी एवं डॉक्टर प्रिस्क्रिप्शन विवरण (Patient & Prescription)' : 'Patient & Doctor Prescription Details'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'रोगी का नाम (Patient Name)' : 'Patient Name'}
                  </label>
                  <input
                    type="text"
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="e.g. Suresh Patidar"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'उम्र / लिंग (Patient Age / Gender)' : 'Patient Age / Gender'}
                  </label>
                  <input
                    type="text"
                    value={patientAgeGender}
                    onChange={(e) => setPatientAgeGender(e.target.value)}
                    placeholder="e.g. 42 Yrs / Male"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'डॉक्टर का नाम (Prescribed By)' : 'Doctor Name (Prescribed By)'}
                  </label>
                  <input
                    type="text"
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    placeholder="e.g. Dr. R. K. Joshi (MD)"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Live Customer Credit Limit & Overdue Bills Alert Banner */}
          {selectedParty && partyCreditEval && (hasCreditAlert || hasOverdueAlert) && (
            <div className="hv-pill-amber border rounded-xl px-3 py-2 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    {isHindi
                      ? `${selectedParty.name} — क्रेडिट एवं बकाया चेतावनी`
                      : `${selectedParty.name} — Credit Limit & Overdue Alert`}
                  </span>
                </span>
                <span className="font-mono text-[11px]">
                  {isHindi ? 'वर्तमान बकाया:' : 'Current Outstanding:'}{' '}
                  <strong>{formatCurrency(partyCreditEval.outstandingBalance, currency)}</strong>
                  {partyCreditEval.creditLimit > 0 && ` / Limit: ${formatCurrency(partyCreditEval.creditLimit, currency)}`}
                </span>
              </div>

              {hasCreditAlert && (
                <p className="text-rose-500 font-semibold">
                  {isHindi
                    ? `• इस इनवॉइस के बाद अनुमानित बकाया ${formatCurrency(partyCreditEval.projectedBalance, currency)} सीमा से ${formatCurrency(partyCreditEval.excessAmount, currency)} अधिक हो जाएगा।`
                    : `• Projected balance (${formatCurrency(partyCreditEval.projectedBalance, currency)}) exceeds credit limit by ${formatCurrency(partyCreditEval.excessAmount, currency)}.`}
                </p>
              )}

              {hasOverdueAlert && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold">
                    {isHindi
                      ? `• ${partyCreditEval.overdueInvoices.length} बकाया बिल (Overdue ${formatCurrency(partyCreditEval.totalOverdueAmount, currency)}):`
                      : `• ${partyCreditEval.overdueInvoices.length} Overdue Bill(s) (${formatCurrency(partyCreditEval.totalOverdueAmount, currency)}):`}
                  </span>
                  {partyCreditEval.overdueInvoices.slice(0, 3).map(ov => (
                    <span
                      key={ov.id}
                      className="font-mono text-[10px] hv-pill-rose border px-2 py-0.5 rounded"
                    >
                      {ov.invoiceNumber} ({ov.daysOverdue}d • {formatCurrency(ov.balanceDue, currency)})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Auto-Prompt e-Way Bill Above ₹50,000 */}
          {needsEwayBillPrompt && (
            <div className="hv-pill-amber border rounded-xl px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold flex items-center gap-1.5">
                <Truck className="w-4 h-4 shrink-0" />
                <span>
                  {isHindi
                    ? `₹50,000 से अधिक बिल (${formatCurrency(grandTotal, currency)}) — GST नियमों के अनुसार ई-वे बिल नंबर दर्ज करें।`
                    : `Invoice exceeds ₹50,000 (${formatCurrency(grandTotal, currency)}) — GST e-Way Bill number recommended.`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setShowShippingDetails(true)}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] cursor-pointer"
              >
                {isHindi ? 'ई-वे बिल भरें' : 'Enter e-Way Bill'}
              </button>
            </div>
          )}

          {/* Section 1.5: Shipping / Consignee & Dispatch Details (GST Compliance Format) */}
          {showDispatchSection && (
          <div className="hv-elevated rounded-xl border border-[var(--border-primary)] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowShippingDetails(!showShippingDetails)}
              className="w-full px-3 py-2 flex items-center justify-between text-left font-bold text-[var(--text-primary)] hover:bg-[var(--hover-surface)] transition"
            >
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-cyan-500" />
                <span>{isHindi ? '🚚 शिपिंग एवं डिलीवरी विवरण (Consignee / Shipping & Dispatch Details)' : '🚚 Shipping, Consignee & Dispatch Details'}</span>
                {(!sameAsBilling || deliveryNoteNo) && (
                  <span className="hv-pill-cyan border text-[10px] font-bold px-2 py-0.5 rounded-full">
                    {isHindi ? 'कस्टम शिपिंग लागू' : 'Custom Shipping Set'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[var(--text-muted)] text-xs">
                <span>{showShippingDetails ? (isHindi ? 'छिपाएं' : 'Hide') : (isHindi ? 'देखें / संपादित करें' : 'Expand')}</span>
                {showShippingDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </div>
            </button>

            {showShippingDetails && (
              <div className="p-2.5 border-t border-[var(--border-primary)] space-y-2.5 hv-surface text-xs">
                <div className="flex items-center justify-between hv-elevated p-2.5 rounded-xl border border-[var(--border-primary)]">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    {isHindi ? 'क्या शिपिंग पता बिलिंग पते के समान है?' : 'Same as Billed To (Customer Details)?'}
                  </span>
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-indigo-500">
                    <input
                      type="checkbox"
                      checked={sameAsBilling}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSameAsBilling(checked);
                        if (checked && selectedParty) {
                          setShippingName(selectedParty.name);
                          setShippingGstin(selectedParty.gstin);
                          setShippingAddress(selectedParty.address);
                          setShippingState(selectedParty.state);
                        }
                      }}
                      className="w-4 h-4 rounded border-[var(--border-subtle)] text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>{isHindi ? 'हाँ, बिलिंग पता ही शिपिंग पता है' : 'Yes, same as Billed To'}</span>
                  </label>
                </div>

                {!sameAsBilling && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 hv-elevated rounded-xl border border-[var(--border-subtle)]">
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'प्राप्तकर्ता / शिपिंग नाम (Consignee Name)' : 'Consignee / Ship-To Name'}
                      </label>
                      <input
                        type="text"
                        value={shippingName}
                        onChange={(e) => setShippingName(e.target.value)}
                        placeholder="e.g. Regional Branch / Warehouse Site"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'शिपिंग GSTIN' : 'Consignee GSTIN'}
                      </label>
                      <input
                        type="text"
                        value={shippingGstin}
                        onChange={(e) => setShippingGstin(e.target.value.toUpperCase())}
                        placeholder="15-digit GSTIN"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'शिपिंग का पूरा पता (Shipping Delivery Address)' : 'Full Delivery / Shipping Address'}
                      </label>
                      <input
                        type="text"
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Godown No. 4, Industrial Area Phase II..."
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'शिपिंग राज्य (State)' : 'Shipping State'}
                      </label>
                      <select
                        value={shippingState ? (Object.entries(INDIAN_STATE_CODES).find(([_, name]) => name.toLowerCase() === shippingState.toLowerCase())?.[0] || '') : ''}
                        onChange={(e) => {
                          const code = e.target.value;
                          setShippingState(code ? (INDIAN_STATE_CODES[code] || '') : '');
                        }}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold focus:border-indigo-500 outline-none"
                      >
                        <option value="">{isHindi ? '-- राज्य चुनें --' : '-- Select State --'}</option>
                        {Object.entries(INDIAN_STATE_CODES).map(([code, stName]) => (
                          <option key={code} value={code}>
                            {code} - {stName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* Dispatch & Transport Logistics Details */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'संदर्भ संख्या (Reference No.)' : 'Reference No.'}
                    </label>
                    <input
                      type="text"
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      placeholder="e.g. REF/2026/045"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'संदर्भ दिनांक (Ref Date)' : 'Reference Date'}
                    </label>
                    <input
                      type="date"
                      value={referenceDate}
                      onChange={(e) => setReferenceDate(e.target.value)}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'भुगतान की शर्तें (Mode/Terms of Payment)' : 'Mode / Terms of Payment'}
                    </label>
                    <input
                      type="text"
                      value={termsOfPayment}
                      onChange={(e) => setTermsOfPayment(e.target.value)}
                      placeholder="e.g. 15 Days Credit / NEFT"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'डिलीवरी नोट / चालान नंबर' : 'Delivery Note / Challan No.'}
                    </label>
                    <input
                      type="text"
                      value={deliveryNoteNo}
                      onChange={(e) => setDeliveryNoteNo(e.target.value)}
                      placeholder="e.g. DN/2026/089"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'डिलीवरी चालान दिनांक' : 'Delivery Note Date'}
                    </label>
                    <input
                      type="date"
                      value={deliveryNoteDate}
                      onChange={(e) => setDeliveryNoteDate(e.target.value)}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'बायर्स ऑर्डर नंबर' : 'Buyers Order Reference No.'}
                    </label>
                    <input
                      type="text"
                      value={orderReferenceNo}
                      onChange={(e) => setOrderReferenceNo(e.target.value)}
                      placeholder="e.g. PO-88921"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'ऑर्डर दिनांक' : 'Order Date'}
                    </label>
                    <input
                      type="date"
                      value={orderDate}
                      onChange={(e) => setOrderDate(e.target.value)}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'ट्रांसपोर्टर / डिस्पैच माध्यम' : 'Dispatched Through / Transporter'}
                    </label>
                    <input
                      type="text"
                      value={shippedVia}
                      onChange={(e) => setShippedVia(e.target.value)}
                      placeholder="e.g. VRL Logistics / Self Pickup"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'ई-वे बिल नंबर (E-Way Bill No.)' : 'E-Way Bill No.'}
                    </label>
                    <input
                      type="text"
                      value={ewayBillNumber}
                      onChange={(e) => setEwayBillNumber(e.target.value)}
                      placeholder="e.g. 241009876543"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'वाहन संख्या (Vehicle No.)' : 'Vehicle No.'}
                    </label>
                    <input
                      type="text"
                      value={vehicleNo}
                      onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                      placeholder="e.g. MP09AB1234"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'गंतव्य (Destination)' : 'Destination'}
                    </label>
                    <input
                      type="text"
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="e.g. Indore / Bhopal Site"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi ? 'डिलिवरी की शर्तें' : 'Terms of Delivery'}
                    </label>
                    <input
                      type="text"
                      value={termsOfDelivery}
                      onChange={(e) => setTermsOfDelivery(e.target.value)}
                      placeholder="e.g. FOR Destination / Freight Prepaid"
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
          )}

          {/* Section 2: Items Table */}
          <div className="space-y-2">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h4 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                  {isHindi ? 'सामग्री एवं सेवा विवरण (Line Items)' : 'Invoice Line Items'}
                </h4>
                {!accountsOnly && (
                  <div className="inline-flex items-center hv-elevated border border-[var(--border-subtle)] rounded-lg p-0.5 text-[11px] font-bold">
                    <span className="px-2 text-[var(--text-muted)] hidden sm:inline">
                      {isHindi ? 'मूल्य स्तर:' : 'Price Tier:'}
                    </span>
                    {(
                      [
                        { id: 'RETAIL', label: isHindi ? 'रिटेल' : 'Retail' },
                        { id: 'WHOLESALE', label: isHindi ? 'होलसेल' : 'Wholesale' },
                        { id: 'MRP', label: 'MRP' },
                      ] as const
                    ).map(t => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handlePriceTierChange(t.id)}
                        className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                          priceTier === t.id
                            ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                )}
                {smartSettings.taxInclusiveMrpMode && (
                  <span className="px-2.5 py-1 rounded-lg hv-pill-emerald border text-[11px] font-semibold">
                    {isHindi ? 'टैक्स-सहित MRP मोड सक्रिय' : 'Tax-Inclusive MRP Mode Active'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!accountsOnly && (
                  <button
                    type="button"
                    onClick={() => setShowQuickItemModal(true)}
                    className="flex items-center gap-1 hv-pill-emerald border text-xs px-2.5 py-1.5 rounded-xl transition font-bold"
                    title={isHindi ? 'नया स्टॉक आइटम जोड़ें' : 'Create New Stock Item Master'}
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    <span>{isHindi ? '+ नया स्टॉक (Item)' : '+ Quick Stock Item'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleAddLine}
                  className="flex items-center gap-1 hv-pill-indigo border text-xs px-3 py-1.5 rounded-xl transition font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{accountsOnly ? (isHindi ? 'नई लाइन जोड़ें' : '+ Add Particular Row') : (isHindi ? 'नया आइटम जोड़ें' : '+ Add Item Line')}</span>
                </button>
              </div>
            </div>

            {isJewelleryMode && !accountsOnly && (
              <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-amber-500 font-bold text-xs">
                    <Gem className="w-4 h-4" />
                    <span>
                      {isHindi ? 'आज का धातु भाव प्रति ग्राम (Today’s Metal Rate Board)' : 'Today’s Metal Rate Board (per gram)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleApplyJewelleryRatesBoard()}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white hv-keep-white text-[11px] font-bold transition cursor-pointer"
                  >
                    {isHindi ? 'सभी आइटम पर लागू करें' : 'Apply Rates to Items'}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(
                    [
                      { key: 'gold24k', label: 'Gold 24K / g' },
                      { key: 'gold22k', label: 'Gold 22K (916) / g' },
                      { key: 'gold18k', label: 'Gold 18K / g' },
                      { key: 'silver', label: 'Silver 999 / g' },
                      { key: 'platinum', label: 'Platinum / g' },
                    ] as const
                  ).map((rk) => (
                    <div key={rk.key}>
                      <label className="block text-[10px] text-[var(--text-secondary)] font-semibold mb-0.5">
                        {rk.label}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={jewelleryRates[rk.key] || ''}
                        onChange={(e) =>
                          setJewelleryRates((prev) => ({
                            ...prev,
                            [rk.key]: Math.max(0, parseFloat(e.target.value) || 0),
                          }))
                        }
                        placeholder="0.00"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs font-mono tabular-nums font-bold focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="max-h-[45vh] overflow-y-auto overflow-x-auto border border-[var(--border-primary)] rounded-xl">
              <table className="w-full text-left text-xs text-[var(--text-primary)]">
                <thead className="sticky top-0 z-10 bg-[var(--bg-elevated)] text-[var(--text-secondary)] uppercase font-semibold text-[11px] border-b border-[var(--border-primary)]">
                  <tr>
                    <th className="p-1.5 min-w-[180px]">{accountsOnly ? (isHindi ? 'सेवा / विवरण (Particulars)' : 'Service / Particulars') : 'Item / Product'}</th>
                    {!hideGstColumnsInTable && <th className="p-1.5 w-24">HSN/SAC</th>}
                    <th className="p-1.5 w-20">Qty</th>
                    <th className="p-1.5 w-28">Rate ({currency})</th>
                    {showDiscountCol && <th className="p-1.5 w-20">Disc %</th>}
                    {!hideGstColumnsInTable && (
                      <>
                        <th className="p-1.5 w-20">GST %</th>
                        {showCessCol && <th className="p-1.5 w-20">Cess %</th>}
                        <th className="p-1.5 w-28 text-right">Tax ({currency})</th>
                      </>
                    )}
                    <th className="p-1.5 w-32 text-right">Total ({currency})</th>
                    <th className="p-1.5 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-primary)] hv-surface">
                  {items.map((line) => (
                    <tr key={line.id} className="hover:bg-[var(--hover-surface)]">
                      <td className="p-1.5 min-w-[220px] space-y-1">
                        {accountsOnly ? (
                          <input
                            type="text"
                            value={line.itemName}
                            onChange={(e) => handleLineChange(line.id, 'itemName', e.target.value)}
                            placeholder={isHindi ? 'सेवा / शुल्क का विवरण लिखें...' : 'Enter service / billing description...'}
                            className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-2 text-xs font-medium focus:border-indigo-500 focus:outline-none"
                          />
                        ) : (
                          <>
                            <SearchableItemSelect
                              items={mergedItemsForModal}
                              selectedItemId={line.itemId}
                              selectedItemName={line.itemName}
                              onSelectItem={(master) => handleItemSelect(line.id, master.id)}
                              currency={currency}
                              priceType="sales"
                              priceTier={priceTier}
                              isHindi={isHindi}
                              onAddNewItem={() => setShowQuickItemModal(true)}
                            />
                            {(line.variantSize || line.variantColor || line.articleStyleNo || line.fabricMaterial) && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                {line.variantSize && (
                                  <span className="hv-pill-amber border px-1.5 py-0.5 rounded font-mono font-black">
                                    Size: {line.variantSize}
                                  </span>
                                )}
                                {line.variantColor && (
                                  <span className="hv-pill-cyan border px-1.5 py-0.5 rounded font-bold">
                                    Color: {line.variantColor}
                                  </span>
                                )}
                                {line.articleStyleNo && (
                                  <span className="hv-pill-slate border px-1.5 py-0.5 rounded font-mono">
                                    Style: {line.articleStyleNo}
                                  </span>
                                )}
                                {line.fabricMaterial && (
                                  <span className="text-[var(--text-muted)] font-medium">
                                    {line.fabricMaterial}
                                  </span>
                                )}
                              </div>
                            )}
                            {(line.saltComposition || (line.drugScheduleTag && line.drugScheduleTag !== 'NORMAL') || line.packSize) && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                {line.drugScheduleTag && line.drugScheduleTag !== 'NORMAL' && (
                                  <span className="bg-rose-600 text-white hv-keep-white font-black px-1.5 py-0.5 rounded uppercase">
                                    {line.drugScheduleTag === 'SCHEDULE_H1' ? 'Schedule H1' : line.drugScheduleTag === 'NARCOTIC' ? 'Narcotic' : 'Schedule H'}
                                  </span>
                                )}
                                {line.packSize && (
                                  <span className="hv-pill-cyan border px-1.5 py-0.5 rounded font-semibold">
                                    {line.packSize}
                                  </span>
                                )}
                                {line.saltComposition && (
                                  <span className="text-cyan-600 dark:text-cyan-400 font-medium truncate">
                                    {line.saltComposition}
                                  </span>
                                )}
                              </div>
                            )}
                            {(batchGodownActive || (data.itemBatches || []).length > 0) && (() => {
                              const itemBatches = getSortedItemBatchesFefo(data.itemBatches || [], line.itemId, godownId, { includeExpired: true });
                              const expInfo = line.expiryDate ? getExpiryStatus(line.expiryDate) : null;
                              if (itemBatches.length === 0 && !line.itemId) return null;
                              return (
                                <div className="space-y-1">
                                  {itemBatches.length > 0 ? (
                                    <div className="flex items-center gap-1.5">
                                      <select
                                        value={line.batchId || ''}
                                        onChange={(e) => handleBatchSelect(line.id, e.target.value)}
                                        className="flex-1 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px] text-indigo-500 font-mono"
                                      >
                                        <option value="">{isHindi ? 'कोई बैच नहीं (Auto)' : 'Select Batch (FEFO)'}</option>
                                        {itemBatches.map(b => {
                                          const bexp = getExpiryStatus(b.expiryDate);
                                          return (
                                            <option key={b.id} value={b.id} disabled={bexp.bucket === 'EXPIRED'}>
                                              {b.batchNumber} • Qty:{b.availableQty}{b.mfgDate ? ` • Mfg:${b.mfgDate.slice(0, 7)}` : ''}{b.expiryDate ? ` • Exp:${b.expiryDate.slice(0, 7)}` : ''}{bexp.bucket === 'EXPIRED' ? ' (EXPIRED)' : ''}
                                            </option>
                                          );
                                        })}
                                      </select>
                                      {expInfo && expInfo.bucket === 'EXPIRED' && (
                                        <span className="text-[10px] font-bold text-rose-500">EXPIRED</span>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-3 gap-1">
                                      <input
                                        type="text"
                                        value={line.batchNumber || ''}
                                        onChange={(e) => handleLineChange(line.id, 'batchNumber', e.target.value)}
                                        placeholder="Batch #"
                                        className="hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[10px] font-mono text-indigo-500"
                                        title="Batch Number"
                                      />
                                      <input
                                        type="text"
                                        value={line.mfgDate || ''}
                                        onChange={(e) => handleLineChange(line.id, 'mfgDate', e.target.value)}
                                        placeholder="Mfg MM/YY"
                                        className="hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[10px] font-mono"
                                        title="Manufacturing Date"
                                      />
                                      <input
                                        type="text"
                                        value={line.expiryDate || ''}
                                        onChange={(e) => handleLineChange(line.id, 'expiryDate', e.target.value)}
                                        placeholder="Exp MM/YY"
                                        className="hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[10px] font-mono text-rose-500"
                                        title="Expiry Date"
                                      />
                                    </div>
                                  )}
                                  {(line.batchNumber || line.mfgDate || line.expiryDate) && itemBatches.length > 0 && (
                                    <div className="text-[10px] font-mono text-[var(--text-muted)] flex flex-wrap gap-x-2">
                                      {line.batchNumber && <span>Batch: {line.batchNumber}</span>}
                                      {line.mfgDate && <span>Mfg: {line.mfgDate}</span>}
                                      {line.expiryDate && <span className="text-rose-500 font-semibold">Exp: {line.expiryDate}</span>}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                            {(() => {
                              const master = data.items.find(m => m.id === line.itemId);
                              const availSerials = line.itemId
                                ? getAvailableSerialsForItem(data.serialNumbers, line.itemId, undefined, { includeIds: editingInvoiceSerialIds })
                                : [];
                              const selectedSerials = line.serialEntries || [];
                              const shouldShowImeiBox = Boolean(
                                line.itemId &&
                                  (serialImeiActive || master?.trackSerialImei || availSerials.length > 0 || selectedSerials.length > 0)
                              );
                              if (!shouldShowImeiBox) return null;
                              const effWarranty = line.warrantyMonths ?? master?.warrantyMonths ?? 0;
                              return (
                                <div className="space-y-1 pt-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSerialPickerLineId(line.id);
                                        setSerialPickerSearch('');
                                        setSerialPickerError(null);
                                        setSerialPickerSelection(line.serialEntries || []);
                                      }}
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition ${
                                        selectedSerials.length > 0
                                          ? 'hv-pill-emerald'
                                          : 'bg-violet-600/15 hover:bg-violet-600/25 border-violet-500/40 text-violet-500'
                                      }`}
                                    >
                                      <Smartphone className="w-3 h-3" />
                                      <span>
                                        {isHindi ? 'IMEI / सीरियल चुनें' : 'Select IMEI / Serial'} ({selectedSerials.length}/{availSerials.length} avail)
                                      </span>
                                    </button>
                                    {effWarranty > 0 && (
                                      <span className="text-[10px] font-bold text-emerald-500 flex items-center gap-0.5">
                                        <ShieldCheck className="w-3 h-3" />
                                        {effWarranty}M Warranty
                                      </span>
                                    )}
                                  </div>
                                  {selectedSerials.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {selectedSerials.map((se, sIdx) => (
                                        <span key={se.id || sIdx} className="font-mono text-[10px] hv-pill-slate border px-1.5 py-0.5 rounded">
                                          {se.imei1}{se.imei2 ? ` / ${se.imei2}` : ''}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                            {(isJewelleryMode || hasJewelleryItemSpecs(line)) && (
                              <div className="p-2 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-1.5 text-[11px]">
                                <div className="grid grid-cols-3 gap-1.5">
                                  <select
                                    value={line.metalType || ''}
                                    onChange={(e) => handleLineChange(line.id, 'metalType', e.target.value as JewelleryMetalType | '')}
                                    className="hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[11px] font-semibold"
                                    title="Metal Type"
                                  >
                                    <option value="">Metal</option>
                                    {JEWELLERY_METAL_TYPES.map((m) => (
                                      <option key={m} value={m}>{m}</option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    list={`inv-purity-${line.id}`}
                                    value={line.purity || ''}
                                    onChange={(e) => handleLineChange(line.id, 'purity', e.target.value)}
                                    placeholder="Purity (22K)"
                                    className="hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[11px] font-semibold"
                                    title="Purity / Karat"
                                  />
                                  <datalist id={`inv-purity-${line.id}`}>
                                    {JEWELLERY_PURITY_PRESETS.map((p) => (
                                      <option key={p} value={p} />
                                    ))}
                                  </datalist>
                                  <input
                                    type="text"
                                    maxLength={6}
                                    value={line.huidNumber || ''}
                                    onChange={(e) => handleLineChange(line.id, 'huidNumber', e.target.value)}
                                    placeholder="HUID (6-ch)"
                                    className="hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[11px] font-mono uppercase tracking-wider"
                                    title="HUID / Hallmark Number"
                                  />
                                </div>
                                <div className="grid grid-cols-3 gap-1.5">
                                  <div>
                                    <span className="block text-[9px] text-[var(--text-muted)]">Gross Wt (g)</span>
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.001"
                                      value={line.grossWeightGrams || ''}
                                      onChange={(e) => handleLineChange(line.id, 'grossWeightGrams', Math.max(0, parseFloat(e.target.value) || 0))}
                                      placeholder="0.000"
                                      className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[11px] font-mono tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <span className="block text-[9px] text-[var(--text-muted)]">Stone/Less (g)</span>
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.001"
                                      value={line.stoneWeightGrams || ''}
                                      onChange={(e) => handleLineChange(line.id, 'stoneWeightGrams', Math.max(0, parseFloat(e.target.value) || 0))}
                                      placeholder="0.000"
                                      className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[11px] font-mono tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <span className="block text-[9px] text-amber-600 dark:text-amber-400 font-semibold">Net Wt (g)</span>
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.001"
                                      value={line.netWeightGrams || ''}
                                      onChange={(e) => handleLineChange(line.id, 'netWeightGrams', Math.max(0, parseFloat(e.target.value) || 0))}
                                      placeholder="0.000"
                                      className="w-full hv-input border border-amber-500/40 rounded-lg px-1.5 py-1 text-[11px] font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400"
                                    />
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <div>
                                    <span className="block text-[9px] text-[var(--text-muted)]">Metal Rate / g</span>
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.01"
                                      value={line.metalRatePerGram || ''}
                                      onChange={(e) => handleLineChange(line.id, 'metalRatePerGram', Math.max(0, parseFloat(e.target.value) || 0))}
                                      placeholder="0.00"
                                      className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[11px] font-mono tabular-nums"
                                    />
                                  </div>
                                  <div>
                                    <span className="block text-[9px] text-[var(--text-muted)]">Making Charges</span>
                                    <div className="flex gap-1">
                                      <input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        value={line.makingChargeValue || ''}
                                        onChange={(e) => handleLineChange(line.id, 'makingChargeValue', Math.max(0, parseFloat(e.target.value) || 0))}
                                        placeholder="0"
                                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-1.5 py-1 text-[11px] font-mono tabular-nums"
                                      />
                                      <select
                                        value={line.makingChargeType || 'PER_GRAM'}
                                        onChange={(e) => handleLineChange(line.id, 'makingChargeType', e.target.value as MakingChargeType)}
                                        className="hv-input border border-[var(--border-subtle)] rounded-lg px-1 text-[10px] font-bold"
                                      >
                                        <option value="PER_GRAM">/g</option>
                                        <option value="PERCENT">%</option>
                                      </select>
                                    </div>
                                  </div>
                                </div>
                                {(Number(line.netWeightGrams) > 0 || Number(line.makingChargesAmount) > 0) && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10px] font-mono tabular-nums text-[var(--text-secondary)]">
                                    <span>Metal: {formatCurrency(roundMoney((Number(line.netWeightGrams) || 0) * (Number(line.metalRatePerGram) || 0)), currency)}</span>
                                    <span>Making: {formatCurrency(Number(line.makingChargesAmount) || 0, currency)}</span>
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}
                        <input
                          type="text"
                          value={line.description || ''}
                          onChange={(e) => handleLineChange(line.id, 'description', e.target.value)}
                          placeholder={isHindi ? 'अतिरिक्त विवरण / मॉडल / नोट (वैकल्पिक)...' : 'Optional item specification / sub-description...'}
                          className="w-full hv-input border border-[var(--border-subtle)]/70 rounded-lg px-2 py-1 text-[11px] text-[var(--text-secondary)] focus:border-indigo-500 focus:outline-none"
                        />
                      </td>
                      {!hideGstColumnsInTable && (
                        <td className="p-2">
                          <input
                            type="text"
                            value={line.hsnSacCode}
                            onChange={(e) => handleLineChange(line.id, 'hsnSacCode', e.target.value)}
                            className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-1.5 text-xs font-mono"
                          />
                        </td>
                      )}
                      <td className="p-2 space-y-1">
                        <input
                          type="number"
                          min="1"
                          value={line.quantity}
                          onChange={(e) => handleLineChange(line.id, 'quantity', e.target.value)}
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-1.5 text-xs text-center font-bold"
                        />
                        {line.packUnitsCount && line.packUnitsCount > 1 && (
                          <div className="flex items-center justify-center rounded-lg overflow-hidden border border-[var(--border-subtle)] text-[9px] font-bold">
                            <button
                              type="button"
                              onClick={() => handleBillingUnitModeToggle(line.id, 'PACK')}
                              className={`flex-1 py-0.5 px-1 cursor-pointer transition ${
                                (line.billingMode || 'PACK') === 'PACK'
                                  ? 'bg-indigo-600 text-white hv-keep-white'
                                  : 'hv-elevated text-[var(--text-muted)]'
                              }`}
                              title="Bill in full Strip / Pack"
                            >
                              Pack
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBillingUnitModeToggle(line.id, 'LOOSE')}
                              className={`flex-1 py-0.5 px-1 cursor-pointer transition ${
                                line.billingMode === 'LOOSE'
                                  ? 'bg-cyan-600 text-white hv-keep-white'
                                  : 'hv-elevated text-[var(--text-muted)]'
                              }`}
                              title={`Loose Units (1 Pack = ${line.packUnitsCount})`}
                            >
                              Loose
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          value={line.rate || ''}
                          placeholder="0"
                          onChange={(e) => handleLineChange(line.id, 'rate', e.target.value)}
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-1.5 text-xs font-mono text-right"
                        />
                      </td>
                      {showDiscountCol && (
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={line.discountPercent || ''}
                            placeholder="0"
                            onChange={(e) => handleLineChange(line.id, 'discountPercent', e.target.value)}
                            className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-1.5 text-xs text-center"
                          />
                        </td>
                      )}
                      {!hideGstColumnsInTable && (
                        <>
                          <td className="p-2">
                            <select
                              value={line.taxRate}
                              onChange={(e) => handleLineChange(line.id, 'taxRate', e.target.value)}
                              className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-1.5 text-xs text-center"
                            >
                              <option value="0">0%</option>
                              <option value="0.25">0.25%</option>
                              <option value="3">3%</option>
                              <option value="5">5%</option>
                              <option value="12">12%</option>
                              <option value="18">18%</option>
                              <option value="28">28%</option>
                            </select>
                          </td>
                          {showCessCol && (
                            <td className="p-2">
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={line.cessPercent || ''}
                                placeholder="0"
                                onChange={(e) => handleLineChange(line.id, 'cessPercent', e.target.value)}
                                className="w-full hv-input border border-[var(--border-subtle)] rounded-lg p-1.5 text-xs text-amber-500 font-mono text-center"
                              />
                            </td>
                          )}
                          <td className="p-2 text-right font-mono text-[var(--text-secondary)]">
                            {formatCurrency(isZeroTaxInvoice ? 0 : (Number(line.taxAmount) || 0) + (showCessCol ? Number(line.cessAmount) || 0 : 0), currency)}
                          </td>
                        </>
                      )}
                      <td className="p-2 text-right font-mono font-bold text-indigo-500">
                        {formatCurrency(
                          isZeroTaxInvoice
                            ? Math.round((Number(line.quantity) || 0) * (Number(line.rate) || 0) * (1 - (Number(line.discountPercent) || 0) / 100) * 100) / 100
                            : line.totalAmount,
                          currency
                        )}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.id)}
                          className="p-1 text-[var(--text-muted)] hover:text-rose-500 transition"
                          disabled={items.length <= 1}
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 hv-elevated p-2.5 rounded-xl border border-[var(--border-primary)]">
            <div className="space-y-2">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'विशेष टिप्पणी / नोट' : 'Invoice Notes / Terms'}
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isHindi ? 'भुगतान शर्तें या अतिरिक्त टिप्पणियाँ...' : 'Payment terms, order references...'}
                  className="w-full hv-input border border-[var(--border-subtle)] rounded-xl p-2 focus:border-indigo-500 focus:outline-none h-14"
                />
              </div>

              {isSalesOrderMode ? (
                <div className="p-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 text-xs text-[var(--text-secondary)] space-y-1">
                  <div className="font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 shrink-0" />
                    <span>
                      {isHindi
                        ? 'सेल्स ऑर्डर (Non-Accounting Pre-Invoice Order)'
                        : 'Sales Order (Non-Accounting Order Book Entry)'}
                    </span>
                  </div>
                  <p className="leading-relaxed">
                    {isHindi
                      ? 'यह सेल्स ऑर्डर खाते (Ledger), ट्रायल बैलेंस, स्टॉक या GST को प्रभावित नहीं करेगा। जब आप इसे "Convert to Sales Invoice" पर क्लिक करके इनवॉइस बनाएंगे, तभी लेखा प्रविष्टि और स्टॉक कटौती होगी।'
                      : 'This Sales Order does not affect Ledger balances, Trial Balance, P&L, Stock, or GST until you click "Convert to Sales Invoice".'}
                  </p>
                </div>
              ) : invoiceType === 'DELIVERY_CHALLAN' ? (
                <div className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-[var(--text-secondary)] space-y-1">
                  <div className="font-bold text-amber-500 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 shrink-0" />
                    <span>
                      {isHindi
                        ? 'डिलीवरी चालान (Non-Accounting Stock Voucher)'
                        : 'Delivery Challan (Non-Accounting Stock Voucher)'}
                    </span>
                  </div>
                  <p className="leading-relaxed">
                    {isHindi
                      ? 'डिलीवरी चालान केवल इन्वेंटरी से स्टॉक कम करता है। सेल्स अकाउंट, ग्राहक खाता बही (Ledger) या GST रिटर्न में कोई लेखा प्रविष्टि नहीं होती — टैक्स इनवॉइस में कन्वर्ट करने पर ही लेखा प्रविष्टि होगी।'
                      : 'Delivery Challan only deducts stock from Inventory. No Debit/Credit entries are posted to Sales Account, Customer Ledger, or GST Returns until converted to a Tax Invoice.'}
                  </p>
                </div>
              ) : (
              <div className="space-y-2 hv-elevated p-2.5 rounded-xl border border-[var(--border-subtle)]">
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
                          if (!advanceToggleManual) setShowAdvanceOnInvoice(false);
                        } else if (nextMode === 'CASH') {
                          const existingCash = cashLedgers.find(a => a.id === paymentAccountId);
                          setPaymentAccountId(existingCash?.id || cashLedgers[0]?.id || 'acc_cash');
                          if (amountPaid === 0 && grandTotal > 0) {
                            setAmountPaid(grandTotal);
                            if (!advanceToggleManual) setShowAdvanceOnInvoice(true);
                          }
                        } else {
                          const existingBank = bankLedgers.find(a => a.id === paymentAccountId);
                          setPaymentAccountId(existingBank?.id || bankLedgers[0]?.id || 'acc_bank');
                          if (amountPaid === 0 && grandTotal > 0) {
                            setAmountPaid(grandTotal);
                            if (!advanceToggleManual) setShowAdvanceOnInvoice(true);
                          }
                        }
                      }}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold focus:border-indigo-500 outline-none"
                    >
                      <option value="CREDIT">{isHindi ? 'उधार / क्रेडिट (Sundry Debtors)' : 'Credit / Unpaid (Debtors)'}</option>
                      <option value="CASH">{isHindi ? 'नकद (Cash)' : 'Cash'}</option>
                      <option value="UPI">UPI</option>
                      <option value="CARD">{isHindi ? 'कार्ड (Card)' : 'Card'}</option>
                      <option value="BANK_TRANSFER">{isHindi ? 'बैंक ट्रांसफर (NEFT/RTGS/IMPS)' : 'Bank Transfer (NEFT/IMPS)'}</option>
                      <option value="CHEQUE">{isHindi ? 'चेक (Cheque)' : 'Cheque'}</option>
                    </select>
                  </div>

                  {(paymentMode !== 'CREDIT' || amountPaid > 0) && (
                    <div>
                      <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                        {isHindi ? 'खाते में जमा (Deposit Ledger)' : 'Deposit Into (Cash / Bank)'}
                      </label>
                      <select
                        value={paymentAccountId}
                        onChange={(e) => setPaymentAccountId(e.target.value)}
                        className="w-full hv-input text-emerald-500 border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-semibold focus:border-emerald-500 outline-none"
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
                    <label className="block text-[var(--text-secondary)] font-semibold">
                      {isHindi ? 'प्राप्त अग्रिम / जमा भुगतान (Advance / Amount Paid)' : 'Advance / Amount Paid Now'}
                    </label>
                    {grandTotal > 0 && amountPaid < grandTotal && (
                      <button
                        type="button"
                        onClick={() => {
                          setAmountPaid(grandTotal);
                          if (paymentMode === 'CREDIT') {
                            setPaymentMode('CASH');
                            setPaymentAccountId(cashLedgers[0]?.id || 'acc_cash');
                          }
                          if (!advanceToggleManual) setShowAdvanceOnInvoice(true);
                        }}
                        className="text-[11px] font-bold hv-pill-emerald border px-2 py-0.5 rounded-lg"
                      >
                        {isHindi ? 'पूरा भुगतान (Full Paid)' : 'Mark Full Paid'}
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={amountPaid || ''}
                    placeholder="0.00"
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setAmountPaid(val);
                      if (val > 0 && paymentMode === 'CREDIT') {
                        setPaymentMode('CASH');
                        setPaymentAccountId(cashLedgers[0]?.id || 'acc_cash');
                      }
                      if (!advanceToggleManual) {
                        setShowAdvanceOnInvoice(val > 0);
                      }
                    }}
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2 font-mono font-bold text-emerald-500"
                  />
                </div>

                {(amountPaid > 0 || showAdvanceOnInvoice) && (
                  <div>
                    <label className="block text-[var(--text-muted)] font-semibold mb-1">
                      {isHindi ? 'एडवांस भुगतान माध्यम / संदर्भ (वैकल्पिक)' : 'Payment Reference Note (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={advanceNote}
                      onChange={(e) => setAdvanceNote(e.target.value)}
                      placeholder={isHindi ? 'उदा. UPI / नकद / बैंक रिफ. #1234' : 'e.g. Paid via UPI / Cash / Bank Ref #1234'}
                      className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2"
                    />
                  </div>
                )}

                <label className="flex items-start gap-2.5 cursor-pointer p-2.5 rounded-xl hv-pill-indigo border transition">
                  <input
                    type="checkbox"
                    checked={showAdvanceOnInvoice}
                    onChange={(e) => {
                      setAdvanceToggleManual(true);
                      setShowAdvanceOnInvoice(e.target.checked);
                    }}
                    className="w-4 h-4 mt-0.5 rounded border-[var(--border-subtle)] accent-indigo-500 shrink-0"
                  />
                  <div>
                    <span className="block font-bold">
                      {isHindi
                        ? 'प्रिंटेड इनवॉइस पर एडवांस व वास्तविक शेष/भुगतान राशि दिखाएं (वैकल्पिक)'
                        : 'Show Advance & Actual Net Payable on Printed Invoice (Optional)'}
                    </span>
                    <span className="block text-[11px] text-[var(--text-muted)] mt-0.5">
                      {isHindi
                        ? 'चालू होने पर बिल में कुल राशि में से प्राप्त एडवांस घटाकर वास्तविक देय राशि अलग से दिखेगी।'
                        : 'When enabled, the printed invoice displays Less Advance/Paid and Actual Balance Payable separately.'}
                    </span>
                  </div>
                </label>
              </div>
              )}
            </div>

              <div className="space-y-2 text-xs text-[var(--text-secondary)] hv-elevated p-3 rounded-xl border border-[var(--border-subtle)]">
              {isJewelleryMode && (
                <div className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2 mb-2">
                  <label className="flex items-center justify-between gap-2 cursor-pointer font-bold text-amber-600 dark:text-amber-400">
                    <span className="flex items-center gap-1.5">
                      <Gem className="w-3.5 h-3.5" />
                      <span>
                        {isHindi
                          ? 'पुराना सोना / चांदी एक्सचेंज (Old Gold Trade-In)'
                          : 'Old Gold / Silver Exchange (Trade-In)'}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={oldGoldExchange.enabled}
                      onChange={(e) =>
                        setOldGoldExchange((prev) => ({
                          ...prev,
                          enabled: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-amber-500 rounded"
                    />
                  </label>
                  {oldGoldExchange.enabled && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Old Metal</span>
                        <select
                          value={oldGoldExchange.metalType}
                          onChange={(e) =>
                            setOldGoldExchange((prev) => ({
                              ...prev,
                              metalType: e.target.value as JewelleryMetalType,
                            }))
                          }
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px]"
                        >
                          {JEWELLERY_METAL_TYPES.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Weight (g)</span>
                        <input
                          type="number"
                          min={0}
                          step="0.001"
                          value={oldGoldExchange.weightGrams || ''}
                          onChange={(e) => {
                            const weightGrams = Math.max(0, parseFloat(e.target.value) || 0);
                            setOldGoldExchange((prev) => {
                              const suggested =
                                weightGrams > 0 && (prev.ratePerGram || 0) > 0
                                  ? roundMoney(weightGrams * (prev.ratePerGram || 0) * ((prev.purityPercent || 100) / 100))
                                  : prev.exchangeValue;
                              return { ...prev, weightGrams, exchangeValue: suggested };
                            });
                          }}
                          placeholder="0.000"
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px] font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Purity %</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.1"
                          value={oldGoldExchange.purityPercent || ''}
                          onChange={(e) => {
                            const purityPercent = Math.min(100, Math.max(0, parseFloat(e.target.value) || 0));
                            setOldGoldExchange((prev) => {
                              const suggested =
                                (prev.weightGrams || 0) > 0 && (prev.ratePerGram || 0) > 0
                                  ? roundMoney((prev.weightGrams || 0) * (prev.ratePerGram || 0) * (purityPercent / 100))
                                  : prev.exchangeValue;
                              return { ...prev, purityPercent, exchangeValue: suggested };
                            });
                          }}
                          placeholder="91.6"
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px] font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Rate / g</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={oldGoldExchange.ratePerGram || ''}
                          onChange={(e) => {
                            const ratePerGram = Math.max(0, parseFloat(e.target.value) || 0);
                            setOldGoldExchange((prev) => {
                              const suggested =
                                (prev.weightGrams || 0) > 0 && ratePerGram > 0
                                  ? roundMoney((prev.weightGrams || 0) * ratePerGram * ((prev.purityPercent || 100) / 100))
                                  : prev.exchangeValue;
                              return { ...prev, ratePerGram, exchangeValue: suggested };
                            });
                          }}
                          placeholder="0.00"
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px] font-mono tabular-nums"
                        />
                      </div>
                      <div className="col-span-2">
                        <span className="block text-[10px] text-[var(--text-muted)] mb-0.5">Description / Old Item Note</span>
                        <input
                          type="text"
                          value={oldGoldExchange.notes || ''}
                          onChange={(e) =>
                            setOldGoldExchange((prev) => ({ ...prev, notes: e.target.value }))
                          }
                          placeholder="e.g. Old 22K Bangles (Melted & Tested)"
                          className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px]"
                        />
                      </div>
                      <div className="col-span-2">
                        <span className="block text-[10px] text-amber-600 dark:text-amber-400 font-bold mb-0.5">
                          Exchange Deduction Value ({currency})
                        </span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={oldGoldExchange.exchangeValue || ''}
                          onChange={(e) =>
                            setOldGoldExchange((prev) => ({
                              ...prev,
                              exchangeValue: Math.max(0, parseFloat(e.target.value) || 0),
                            }))
                          }
                          placeholder="0.00"
                          className="w-full hv-input border border-amber-500/40 rounded-lg px-2 py-1 text-[11px] font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-between">
                <span>Subtotal (सकल राशि):</span>
                <span className="font-mono font-semibold text-[var(--text-primary)]">{formatCurrency(subtotal, currency)}</span>
              </div>
              {totalDiscount > 0 && (
                <div className="flex justify-between text-emerald-500">
                  <span>Total Discount:</span>
                  <span className="font-mono font-semibold">-{formatCurrency(totalDiscount, currency)}</span>
                </div>
              )}
              {!hideGstColumnsInTable && (
                !isInterState ? (
                  <>
                    <div className="flex justify-between text-[var(--text-muted)]">
                      <span>CGST (Intra-state):</span>
                      <span className="font-mono font-semibold">{formatCurrency(cgstAmount, currency)}</span>
                    </div>
                    <div className="flex justify-between text-[var(--text-muted)]">
                      <span>SGST (Intra-state):</span>
                      <span className="font-mono font-semibold">{formatCurrency(sgstAmount, currency)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>IGST (Inter-state):</span>
                    <span className="font-mono font-semibold">{formatCurrency(igstAmount, currency)}</span>
                  </div>
                )
              )}
              {(showCessCol || cessAmount > 0) && (
                <div className="flex justify-between text-amber-500">
                  <span>Cess Total:</span>
                  <span className="font-mono font-semibold">{formatCurrency(cessAmount, currency)}</span>
                </div>
              )}
              {oldGoldExchange.enabled && oldGoldDeduction > 0 && (
                <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold">
                  <span>
                    {isHindi
                      ? `घटाया गया पुराना ${oldGoldExchange.metalType} (${(oldGoldExchange.weightGrams || 0).toFixed(3)}g):`
                      : `Less: Old ${oldGoldExchange.metalType} Exchange (${(oldGoldExchange.weightGrams || 0).toFixed(3)}g):`}
                  </span>
                  <span className="font-mono tabular-nums font-bold">-{formatCurrency(oldGoldDeduction, currency)}</span>
                </div>
              )}
              {Math.abs(roundOff) > 0.001 && (
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>{isHindi ? 'राउंड ऑफ (Round Off):' : 'Round Off:'}</span>
                  <span className="font-mono font-semibold">{roundOff > 0 ? '+' : ''}{roundOff.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-[var(--text-primary)] pt-2 border-t border-[var(--border-subtle)]">
                <span>Grand Total (कुल बिल राशि):</span>
                <span className="font-mono text-indigo-500 text-base">{formatCurrency(grandTotal, currency)}</span>
              </div>
              {(showAdvanceOnInvoice || amountPaid > 0) && (
                <>
                  <div className="flex justify-between text-emerald-500 pt-1">
                    <span>{isHindi ? 'घटाया गया एडवांस / प्राप्त राशि:' : 'Less: Advance / Amount Paid:'}</span>
                    <span className="font-mono font-bold">-{formatCurrency(amountPaid, currency)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-black pt-2 border-t border-[var(--border-subtle)] text-amber-500">
                    <span>{isHindi ? 'वास्तविक शेष देय राशि (Actual Balance):' : 'Actual Net Balance Payable:'}</span>
                    <span className="font-mono text-base">
                      {formatCurrency(Math.max(0, Math.round((grandTotal - amountPaid) * 100) / 100), currency)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Accounting Control Warnings (Negative Stock BLOCK/WARN & Credit/Overdue Limit) */}
          {((negativeStockPolicy !== 'ALLOW' && negativeStockWarnings.length > 0) || hasCreditAlert || hasOverdueAlert) && (
            <div className="space-y-2">
              {negativeStockPolicy === 'BLOCK' && negativeStockWarnings.length > 0 && (
                <div className="hv-pill-rose border rounded-xl p-3 text-xs font-semibold">
                  <strong className="font-bold">{isHindi ? 'स्टॉक अवरुद्ध (Stock Blocked): ' : 'Insufficient Stock (Billing Blocked): '}</strong>
                  {negativeStockWarnings.map(w => `${w.name} (${isHindi ? 'उपलब्ध' : 'Avail'}: ${w.available} ${w.unit}, ${isHindi ? 'मांग' : 'Req'}: ${w.reqQty})`).join(', ')}.{' '}
                  {isHindi ? 'जारी रखने से पहले मात्रा कम करें या स्टॉक जोड़ें।' : 'Reduce quantity or add stock before saving.'}
                </div>
              )}

              {((negativeStockPolicy === 'WARN' && negativeStockWarnings.length > 0) || hasCreditAlert || hasOverdueAlert) && (
                <div className="space-y-2 hv-pill-amber border rounded-xl p-3 text-xs">
                  {negativeStockPolicy === 'WARN' && negativeStockWarnings.length > 0 && (
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmNegativeStock}
                        onChange={(e) => setConfirmNegativeStock(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded accent-amber-500 shrink-0"
                      />
                      <span>
                        <strong className="font-bold">{isHindi ? 'कम स्टॉक चेतावनी: ' : 'Negative Stock Warning: '}</strong>
                        {negativeStockWarnings.map(w => `${w.name} (${isHindi ? 'उपलब्ध' : 'Avail'}: ${w.available} ${w.unit}, ${isHindi ? 'मांग' : 'Req'}: ${w.reqQty})`).join(', ')} —{' '}
                        {isHindi ? 'मैं शून्य/नेगेटिव स्टॉक बिलिंग की पुष्टि करता हूँ।' : 'Confirm proceeding with insufficient stock.'}
                      </span>
                    </label>
                  )}
                  {(hasCreditAlert || hasOverdueAlert) && partyCreditEval && (
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmCreditOverride}
                        onChange={(e) => setConfirmCreditOverride(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded accent-amber-500 shrink-0"
                      />
                      <span>
                        <strong className="font-bold">
                          {hasCreditAlert
                            ? (isHindi ? 'क्रेडिट सीमा पार चेतावनी: ' : 'Credit Limit Warning: ')
                            : (isHindi ? 'बकाया बिल चेतावनी: ' : 'Overdue Bills Warning: ')}
                        </strong>
                        {hasCreditAlert && (
                          isHindi
                            ? `${selectedParty?.name} का अनुमानित बकाया ${formatCurrency(partyCreditEval.projectedBalance, currency)} सीमा ${formatCurrency(partyCreditEval.creditLimit, currency)} से अधिक है`
                            : `${selectedParty?.name}'s projected receivable (${formatCurrency(partyCreditEval.projectedBalance, currency)}) exceeds credit limit (${formatCurrency(partyCreditEval.creditLimit, currency)})`
                        )}
                        {hasCreditAlert && hasOverdueAlert ? ' • ' : ''}
                        {hasOverdueAlert && (
                          isHindi
                            ? `${partyCreditEval.overdueInvoices.length} बिल (${formatCurrency(partyCreditEval.totalOverdueAmount, currency)}) ओवरड्यू हैं`
                            : `${partyCreditEval.overdueInvoices.length} overdue invoice(s) (${formatCurrency(partyCreditEval.totalOverdueAmount, currency)}) pending`
                        )}
                        {' — '}
                        {isHindi ? 'मैं स्वीकृति देता हूँ।' : 'Approve override & proceed.'}
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Sticky Bottom Grand Total & Save Action Bar */}
          <div className="sticky bottom-0 z-20 -mx-2.5 sm:-mx-3 -mb-2.5 sm:-mb-3 px-3 py-2.5 hv-surface border-t border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-3 shadow-[0_-6px_16px_rgba(0,0,0,0.08)]">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {isHindi ? 'कुल बिल राशि (Grand Total)' : 'Grand Total'}
                </span>
                <span className="font-mono text-lg font-black tabular-nums text-indigo-500">
                  {formatCurrency(grandTotal, currency)}
                </span>
              </div>
              {(showAdvanceOnInvoice || amountPaid > 0) && (
                <div className="pl-3 border-l border-[var(--border-primary)]">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {isHindi ? 'शेष देय (Balance)' : 'Net Balance Due'}
                  </span>
                  <span className="font-mono text-sm font-black tabular-nums text-amber-500">
                    {formatCurrency(Math.max(0, Math.round((grandTotal - amountPaid) * 100) / 100), currency)}
                  </span>
                </div>
              )}
              <span className="hidden sm:inline text-[11px] font-mono text-[var(--text-muted)]">
                {items.length} {isHindi ? 'आइटम लाइन' : 'line(s)'}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2.5 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] font-semibold rounded-xl transition"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={!isSalesOrderMode && negativeStockPolicy === 'BLOCK' && negativeStockWarnings.length > 0}
                className={`px-4 py-2 disabled:opacity-45 disabled:cursor-not-allowed text-white hv-keep-white font-bold rounded-xl shadow-lg transition cursor-pointer ${
                  isSalesOrderMode
                    ? 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/30'
                    : invoiceType === 'DELIVERY_CHALLAN'
                    ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/30'
                    : 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/30'
                }`}
              >
                {isSalesOrderMode
                  ? (editingSalesOrder
                      ? (isHindi ? 'सेल्स ऑर्डर अपडेट करें' : 'Update Sales Order')
                      : (isHindi ? 'सेल्स ऑर्डर सेव करें' : 'Save Sales Order'))
                  : invoiceType === 'DELIVERY_CHALLAN'
                  ? (isHindi ? 'डिलीवरी चालान सेव एवं जारी करें' : 'Save Delivery Challan')
                  : (isHindi ? 'इनवॉइस सेव एवं जारी करें' : 'Save & Issue Invoice')}
              </button>
            </div>
          </div>
        </form>

        {/* Quick Add Party Nested Modal */}
        {showQuickPartyModal && (
          <QuickAddPartyModal
            isHindi={isHindi}
            initialType="CUSTOMER"
            onSave={handleQuickPartySaved}
            onClose={() => setShowQuickPartyModal(false)}
          />
        )}

        {/* Quick Add Stock Item Nested Modal */}
        {showQuickItemModal && (
          <QuickAddStockItemModal
            isHindi={isHindi}
            currency={currency}
            gstEnabled={!isSellerComposition}
            cessEnabled={showCessCol}
            onSave={handleQuickItemSaved}
            onClose={() => setShowQuickItemModal(false)}
          />
        )}

        {/* In-Stock IMEI / Serial Picker Modal */}
        {serialPickerLineId && (() => {
          const activeLine = items.find(l => l.id === serialPickerLineId);
          if (!activeLine) return null;
          const master = data.items.find(m => m.id === activeLine.itemId);
          const otherLineUsedTokens = new Set<string>();
          items.forEach(l => {
            if (l.id === activeLine.id) return;
            (l.serialEntries || []).forEach(se => {
              extractSerialTokens(se).forEach(t => otherLineUsedTokens.add(t));
            });
          });
          const availSerials = getAvailableSerialsForItem(data.serialNumbers, activeLine.itemId, undefined, {
            includeIds: editingInvoiceSerialIds,
          }).filter(s => !extractSerialTokens(s).some(t => otherLineUsedTokens.has(t)));

          const q = serialPickerSearch.trim().toLowerCase();
          const qNorm = normalizeSerialToken(serialPickerSearch);
          const visibleSerials = q
            ? availSerials.filter(s =>
                extractSerialTokens(s).some(t => t.includes(qNorm)) ||
                (s.godownName || '').toLowerCase().includes(q) ||
                (s.purchaseBillNumber || '').toLowerCase().includes(q)
              )
            : availSerials;

          const selectedSet = new Set(serialPickerSelection.flatMap(se => extractSerialTokens(se)));
          const toggleSerial = (rec: typeof availSerials[number]) => {
            const exists = serialPickerSelection.some(
              se => (se.id && se.id === rec.id) || extractSerialTokens(se).some(t => extractSerialTokens(rec).includes(t))
            );
            if (exists) {
              setSerialPickerSelection(prev =>
                prev.filter(
                  se => !(se.id && se.id === rec.id) && !extractSerialTokens(se).some(t => extractSerialTokens(rec).includes(t))
                )
              );
            } else {
              const wMonths = rec.warrantyMonths ?? activeLine.warrantyMonths ?? master?.warrantyMonths;
              setSerialPickerSelection(prev => [
                ...prev,
                {
                  id: rec.id,
                  imei1: rec.imei1,
                  imei2: rec.imei2,
                  serialNumber: rec.serialNumber,
                  warrantyMonths: wMonths,
                  warrantyExpiryDate: computeWarrantyExpiryDate(date, wMonths),
                },
              ]);
            }
          };

          const handleScanEnter = () => {
            const clean = normalizeSerialToken(serialPickerSearch);
            if (!clean) return;
            if (otherLineUsedTokens.has(clean)) {
              setSerialPickerError(isHindi ? `IMEI ${clean} इसी इनवॉइस की दूसरी पंक्ति में पहले ही चुना जा चुका है।` : `IMEI ${clean} is already selected on another row of this invoice.`);
              return;
            }
            const globalMatch = findSerialRecordByCode(clean, data.serialNumbers);
            if (globalMatch && globalMatch.status === 'SOLD' && !editingInvoiceSerialIds.has(globalMatch.id)) {
              setSerialPickerError(
                isHindi
                  ? `बिक्री अवरुद्ध: IMEI ${clean} पहले ही बिल #${globalMatch.saleInvoiceNumber} (${globalMatch.customerName}) को बेचा जा चुका है!`
                  : `Blocked: IMEI ${clean} was ALREADY SOLD on Invoice #${globalMatch.saleInvoiceNumber} (${globalMatch.customerName})!`
              );
              return;
            }
            const matchAvail = availSerials.find(s => extractSerialTokens(s).includes(clean));
            if (!matchAvail) {
              setSerialPickerError(
                isHindi
                  ? `IMEI ${clean} इस प्रोडक्ट के उपलब्ध इन-स्टॉक रिकॉर्ड में नहीं मिला।`
                  : `IMEI ${clean} was not found in available IN-STOCK units for "${activeLine.itemName}".`
              );
              return;
            }
            setSerialPickerError(null);
            if (!extractSerialTokens(matchAvail).some(t => selectedSet.has(t))) {
              toggleSerial(matchAvail);
            }
            setSerialPickerSearch('');
          };

          const effWarranty = activeLine.warrantyMonths ?? master?.warrantyMonths ?? 0;
          const previewExpiry = computeWarrantyExpiryDate(date, effWarranty);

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
                        {isHindi ? 'इन-स्टॉक IMEI / सीरियल नंबर चुनें' : 'Select In-Stock IMEI / Serial Numbers'}
                      </h4>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {activeLine.itemName} • {availSerials.length} {isHindi ? 'उपलब्ध' : 'In Stock'}
                        {effWarranty > 0 && ` • Warranty: ${effWarranty}M${previewExpiry ? ` (till ${previewExpiry})` : ''}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSerialPickerLineId(null)}
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-4 space-y-3 overflow-y-auto text-xs flex-1 min-h-0">
                  {serialPickerError && (
                    <div className="hv-pill-rose border px-3 py-2 rounded-xl font-bold flex items-center justify-between gap-2">
                      <span>{serialPickerError}</span>
                      <button type="button" onClick={() => setSerialPickerError(null)} className="cursor-pointer">✕</button>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <ScanBarcode className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-violet-500" />
                      <input
                        type="text"
                        autoFocus
                        value={serialPickerSearch}
                        onChange={(e) => {
                          setSerialPickerSearch(e.target.value);
                          setSerialPickerError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleScanEnter();
                          }
                        }}
                        placeholder={isHindi ? 'IMEI-1 / IMEI-2 स्कैन करके Enter दबाएं...' : 'Scan IMEI-1 / IMEI-2 & press Enter to select...'}
                        className="w-full hv-input border border-violet-500/40 rounded-xl pl-9 pr-3 py-2 font-mono font-bold"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleScanEnter}
                      className="bg-violet-600 hover:bg-violet-500 text-white hv-keep-white font-bold px-3.5 py-2 rounded-xl cursor-pointer"
                    >
                      {isHindi ? 'जोड़ें' : 'Select'}
                    </button>
                  </div>

                  <div className="border border-[var(--border-primary)] rounded-xl overflow-hidden max-h-64 overflow-y-auto divide-y divide-[var(--border-primary)]">
                    {visibleSerials.length === 0 ? (
                      <div className="py-8 text-center text-[var(--text-muted)]">
                        {isHindi ? 'इस आइटम के लिए कोई इन-स्टॉक IMEI/सीरियल उपलब्ध नहीं है।' : 'No IN-STOCK IMEI / Serial numbers available for this item.'}
                      </div>
                    ) : (
                      visibleSerials.map((rec) => {
                        const isChecked = serialPickerSelection.some(
                          se => (se.id && se.id === rec.id) || extractSerialTokens(se).some(t => extractSerialTokens(rec).includes(t))
                        );
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => toggleSerial(rec)}
                            className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 transition cursor-pointer ${
                              isChecked ? 'bg-violet-500/15' : 'hover:bg-[var(--hover-surface)]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className={`w-4 h-4 rounded border flex items-center justify-center ${
                                isChecked ? 'bg-violet-600 border-violet-600 text-white' : 'border-[var(--border-subtle)]'
                              }`}>
                                {isChecked && <Check className="w-3 h-3" />}
                              </div>
                              <div>
                                <div className="font-mono font-bold text-[var(--text-primary)]">
                                  {rec.imei1}
                                  {rec.imei2 && <span className="text-cyan-500 font-normal ml-2">IMEI-2: {rec.imei2}</span>}
                                </div>
                                <div className="text-[10px] text-[var(--text-muted)]">
                                  {rec.purchaseBillNumber ? `Bill: ${rec.purchaseBillNumber}` : 'Opening Stock'}
                                  {rec.godownName ? ` • ${rec.godownName}` : ''}
                                </div>
                              </div>
                            </div>
                            <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded-full">
                              IN STOCK
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="px-5 py-3 hv-elevated border-t border-[var(--border-primary)] flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-bold text-[var(--text-secondary)]">
                    {isHindi ? 'चयनित:' : 'Selected:'}{' '}
                    <span className="font-mono text-violet-500">{serialPickerSelection.length}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSerialPickerLineId(null)}
                      className="px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] font-bold text-xs cursor-pointer"
                    >
                      {isHindi ? 'रद्द करें' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setItems(prev =>
                          prev.map(l => {
                            if (l.id !== activeLine.id) return l;
                            const nextQty = serialPickerSelection.length > 0 ? serialPickerSelection.length : l.quantity;
                            const rate = Number(l.rate) || 0;
                            const disc = Number(l.discountPercent) || 0;
                            const taxRate = isSellerComposition ? 0 : (Number(l.taxRate) || 0);
                            const cessPercent = showCessCol ? (Number(l.cessPercent) || 0) : 0;
                            const packCount = l.packUnitsCount || 1;
                            const stockDeductionQty = l.billingMode === 'LOOSE' && packCount > 1
                              ? Math.round((nextQty / packCount) * 10000) / 10000
                              : nextQty;
                            const sub = nextQty * rate * (1 - disc / 100);
                            const taxAmount = (sub * taxRate) / 100;
                            const cessAmount = (sub * cessPercent) / 100;
                            const wMonths = l.warrantyMonths ?? master?.warrantyMonths;
                            return {
                              ...l,
                              quantity: nextQty,
                              stockDeductionQty,
                              taxAmount,
                              cessAmount,
                              totalAmount: sub + taxAmount + cessAmount,
                              warrantyMonths: wMonths,
                              warrantyExpiryDate: computeWarrantyExpiryDate(date, wMonths),
                              serialEntries: serialPickerSelection,
                            };
                          })
                        );
                        setSerialPickerLineId(null);
                      }}
                      className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white hv-keep-white font-bold text-xs cursor-pointer"
                    >
                      {isHindi ? `चयन लागू करें (${serialPickerSelection.length})` : `Apply Selection (${serialPickerSelection.length})`}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* AI PDF / Photo Bill Scanner Modal for Single Sales Invoice Pre-fill */}
      {showPdfImporter && (
        <PurchaseBillPDFImporter
          data={{ ...data, parties: allKnownParties, items: mergedItemsForModal }}
          isHindi={isHindi}
          mode="SALES"
          allowBatchAndRapidGrid={false}
          activeUserRole={activeUserRole}
          allowAiScanner={allowAiScanner}
          aiScannerLockReason={aiScannerLockReason}
          onUpgradePlan={onUpgradePlan}
          onScanVaultUpdated={onScanVaultUpdated}
          onRecordAuditLog={onRecordAuditLog}
          onAddParty={(party) => {
            setNewlyImportedParty(party);
            onAddParty?.(party);
          }}
          onAddItem={(item) => {
            setNewlyImportedItems((prev) => (prev.some((x) => x.id === item.id) ? prev : [...prev, item]));
            onAddItem?.(item);
          }}
          onClose={() => setShowPdfImporter(false)}
          onImportComplete={(imported: ImportedBillPayload) => {
            setShowPdfImporter(false);
            if (imported.newParty) {
              setNewlyImportedParty(imported.newParty);
            }
            if (imported.newItems && imported.newItems.length > 0) {
              setNewlyImportedItems(imported.newItems);
            }
            const matched = imported.newParty || allKnownParties.find((p) => p.id === imported.partyId);
            const cleanGstin = (imported.partyGstin || matched?.gstin || '').trim().toUpperCase();
            const validGstin = cleanGstin && cleanGstin !== 'URP' ? cleanGstin : '';
            const nextGstFormType: PartyGstFormType = validGstin
              ? mapPartyCategoryToFormType(matched?.gstCategory, validGstin)
              : 'UNREGISTERED';

            setPartyId(imported.partyId);
            setPartyGstinInput(validGstin);
            setPartyGstType(nextGstFormType);
            setConfirmCreditOverride(false);

            const scannedNo = (imported.supplierInvoiceNo || '').trim();
            const isDupNo = Boolean(
              scannedNo &&
              data.invoices.some((inv) => inv.invoiceNumber.trim().toLowerCase() === scannedNo.toLowerCase())
            );
            if (scannedNo && !isDupNo) {
              setInvoiceNumber(scannedNo);
            } else if (scannedNo) {
              setReferenceNo(scannedNo);
            }

            if (imported.date) {
              setDate(imported.date);
              if (imported.dueDate && imported.dueDate >= imported.date) {
                setDueDate(imported.dueDate);
              } else {
                setDueDate(imported.date);
              }
              setDueDateManuallyEdited(true);
            }

            const populatedItems = (imported.items || []).map((it) => ({
              ...it,
              godownId: it.godownId || godownId,
              stockDeductionQty: Number(it.quantity) || 0,
              taxRate: isSellerComposition ? 0 : (Number(it.taxRate) || 0),
              taxAmount: isSellerComposition ? 0 : (Number(it.taxAmount) || 0),
              totalAmount: isSellerComposition
                ? Math.round(((Number(it.quantity) || 0) * (Number(it.rate) || 0) * (1 - (Number(it.discountPercent) || 0) / 100)) * 100) / 100
                : (Number(it.totalAmount) || 0),
            }));
            if (populatedItems.length > 0) {
              setItems(populatedItems);
              if (!docTypeManuallySet && invoiceType !== 'DELIVERY_CHALLAN' && invoiceType !== 'PROFORMA' && invoiceType !== 'EXPORT') {
                setInvoiceType(resolveAutoInvoiceType(nextGstFormType, populatedItems));
              }
            }
            if (imported.notes) {
              setNotes(imported.notes);
            }
            if (sameAsBilling && (matched || imported.partyName)) {
              setShippingName(matched?.name || imported.partyName || '');
              setShippingGstin(validGstin || 'URP');
              setShippingAddress(matched?.address || '');
              setShippingState(matched?.state || '');
            }

            setImportNotice(
              isHindi
                ? `✨ PDF / फोटो से "${matched?.name || imported.partyName || 'Customer'}" व ${populatedItems.length} आइटम भर दिए गए — जाँच कर सेव करें!`
                : `✨ Auto-filled ${populatedItems.length} item${populatedItems.length !== 1 ? 's' : ''} for "${matched?.name || imported.partyName || 'Customer'}"${isDupNo ? ` (Invoice # "${scannedNo}" already exists — kept next # & stored original in Reference #)` : ''} — review & save!`
            );
          }}
        />
      )}
    </div>
  );
};
