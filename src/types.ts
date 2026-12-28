export type Currency = 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED';
export type NumberFormatMode = 'INDIAN' | 'INTERNATIONAL';
export type CompanyGstRegistrationType = 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED' | 'SEZ_EXPORT';
export type IndustryPreset =
  | 'MEDICAL_PHARMACY'
  | 'GENERAL_RETAIL'
  | 'ELECTRONICS_MOBILE'
  | 'GARMENTS_FOOTWEAR'
  | 'JEWELLERY_SHOWROOM'
  | 'RESTAURANT_CAFE'
  | 'HOTEL_RESORT'
  | 'SCHOOL_COACHING'
  | 'WHOLESALE_DISTRIBUTOR'
  | 'MANUFACTURING_PRODUCTION'
  | 'SERVICE_AGENCY'
  | 'HOUSING_SOCIETY'
  | 'CUSTOM';

export type AccountCategory = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

export interface AccountGroup {
  id: string;
  code: string;
  name: string;
  category: AccountCategory;
  nature?: 'ASSET' | 'LIABILITY' | 'INCOME' | 'EXPENSE';
  affectsGrossProfit?: boolean;
  parentGroupId?: string; // ID of parent group if this is a sub-group
  parentGroupName?: string; // Name of parent group e.g. "Indirect Expenses"
  isSystem?: boolean;
  description?: string;
}

export interface Account {
  id: string;
  code: string;
  name: string;
  category: AccountCategory;
  subCategory: string; // e.g. "Current Asset", "Sundry Debtors", "Direct Expense", "Bank Account"
  mainGroup?: string; // Main Accounting Group e.g. "Sundry Debtors", "Direct Expenses", "Bank Accounts", "Fixed Assets"
  parentGroupId?: string; // ID of Parent Group if this is a Sub-Ledger or Sub-Group
  isGroup?: boolean; // true if this is a Group heading
  isSubLedger?: boolean; // true if this is a sub-account/sub-ledger
  accountNumber?: string; // Bank Account number or reference
  openingBalance: number;
  balanceType: 'DR' | 'CR';
  isSystem?: boolean;
  externalGuid?: string;
}

export interface ItemMaster {
  id: string;
  code: string;
  name: string;
  itemType?: 'GOODS' | 'SERVICE';
  description: string;
  hsnSacCode: string;
  unit: string; // Pcs, Kg, Box, Service, Mtr, Box
  purchasePrice: number;
  salesPrice: number;
  sellingPrice?: number; // Alias for salesPrice
  wholesalePrice?: number; // Wholesale tier price
  taxRate: number; // e.g. 18 for 18%
  gstRate?: number; // Alias for taxRate
  cessRate?: number; // Optional Cess % e.g. 12 for 12%
  currentStock: number;
  openingStock?: number;
  minStockLevel: number; // Reorder Point
  minStockAlert?: number;
  reorderQuantity?: number; // Recommended Reorder Batch Qty
  maxStockLevel?: number; // Maximum stock threshold
  location?: string; // Warehouse rack / godown location
  category: string;
  valuationMethod?: 'FIFO' | 'WEIGHTED_AVG' | 'PURCHASE_COST';
  barcode?: string;
  mrp?: number;
  defaultGodownId?: string;
  godownStocks?: Record<string, number>;
  trackBatchExpiry?: boolean;
  openingStockValue?: number;
  closingStockValue?: number;
  importedClosingQty?: number;
  importedPurchasePrice?: number;
  externalGuid?: string;
  saltComposition?: string;
  packSize?: string;
  packUnitsCount?: number;
  drugScheduleTag?: 'NORMAL' | 'SCHEDULE_H' | 'SCHEDULE_H1' | 'NARCOTIC';
  brand?: string;
  modelVariant?: string;
  warrantyMonths?: number;
  trackSerialImei?: boolean;
  articleStyleNo?: string;
  variantSize?: string;
  variantColor?: string;
  fabricMaterial?: string;
  foodType?: 'VEG' | 'NON_VEG' | 'EGG';
  defaultPortion?: 'Half' | 'Full' | 'Regular' | 'Large';
  portionPrices?: {
    half?: number;
    full?: number;
    regular?: number;
    large?: number;
  };
  metalType?: JewelleryMetalType;
  purity?: string;
  grossWeightGrams?: number;
  stoneWeightGrams?: number;
  netWeightGrams?: number;
  huidNumber?: string;
  defaultMakingCharge?: number;
  defaultMakingChargeType?: MakingChargeType;
}

export type JewelleryMetalType = 'Gold' | 'Silver' | 'Diamond' | 'Platinum';
export type MakingChargeType = 'PER_GRAM' | 'PERCENT';

export interface OldGoldExchangeDetails {
  enabled: boolean;
  metalType: JewelleryMetalType | string;
  weightGrams: number;
  purityPercent: number;
  ratePerGram?: number;
  exchangeValue: number;
  notes?: string;
}

export interface SerialImeiEntry {
  id: string;
  imei1: string;
  imei2?: string;
  serialNumber?: string;
  warrantyMonths?: number;
  warrantyExpiryDate?: string;
}

export interface SerialNumberRecord {
  id: string;
  itemId: string;
  itemName: string;
  itemCode?: string;
  brand?: string;
  modelVariant?: string;
  imei1: string;
  imei2?: string;
  serialNumber?: string;
  godownId: string;
  godownName?: string;
  status: 'IN_STOCK' | 'SOLD' | 'RETURNED';
  sourceType: 'PURCHASE_BILL' | 'OPENING_STOCK' | 'MANUAL';
  purchaseBillId?: string;
  purchaseBillNumber?: string;
  supplierInvoiceNo?: string;
  supplierId?: string;
  supplierName?: string;
  purchaseDate?: string;
  purchaseRate?: number;
  saleInvoiceId?: string;
  saleInvoiceNumber?: string;
  customerId?: string;
  customerName?: string;
  saleDate?: string;
  saleRate?: number;
  warrantyMonths?: number;
  warrantyExpiryDate?: string;
  notes?: string;
  createdAt?: string;
  isDemoData?: boolean;
}

export type GodownType = 'MAIN_WAREHOUSE' | 'RETAIL_SHOP' | 'POS_COUNTER' | 'COLD_STORAGE' | 'BRANCH';

export interface Godown {
  id: string;
  name: string;
  code: string;
  address?: string;
  managerName?: string;
  phone?: string;
  godownType: GodownType;
  isDefault?: boolean;
  isPosCounter?: boolean;
  isActive: boolean;
}

export interface ItemBatch {
  id: string;
  itemId: string;
  itemName: string;
  itemCode?: string;
  godownId: string;
  godownName?: string;
  batchNumber: string;
  mfgDate?: string;
  expiryDate?: string;
  mrp?: number;
  purchaseRate: number;
  salesRate: number;
  initialQty: number;
  availableQty: number;
  barcode?: string;
  supplierInvoiceNo?: string;
  purchaseBillId?: string;
  notes?: string;
  status: 'ACTIVE' | 'EXPIRED' | 'DEPLETED' | 'WRITTEN_OFF';
  createdAt?: string;
}

export interface StockTransferLine {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  quantity: number;
  batchId?: string;
  batchNumber?: string;
  expiryDate?: string;
  mrp?: number;
  rate?: number;
}

export interface StockTransfer {
  id: string;
  transferNumber: string;
  date: string;
  fromGodownId: string;
  fromGodownName: string;
  toGodownId: string;
  toGodownName: string;
  items: StockTransferLine[];
  totalQuantity: number;
  notes?: string;
  transferredBy?: string;
  status: 'COMPLETED' | 'CANCELLED';
}

export interface StockAdjustmentRecord {
  id: string;
  itemId: string;
  itemName: string;
  itemCode?: string;
  date: string;
  previousStock: number;
  newStock: number;
  difference: number;
  reason: string;
  notes?: string;
  adjustedBy?: string;
  godownId?: string;
  godownName?: string;
  batchId?: string;
  batchNumber?: string;
}

export type PartyType = 'CUSTOMER' | 'VENDOR' | 'BOTH';

export interface PartyMaster {
  id: string;
  code: string;
  name: string;
  legalName?: string;
  tradeName?: string;
  contactPerson?: string;
  type: PartyType;
  gstin: string;
  pan: string;
  email: string;
  phone: string;
  address: string;
  pincode?: string;
  state: string;
  stateCode: string;
  creditLimit: number;
  creditDays?: number;
  openingBalance: number;
  balanceType: 'DR' | 'CR';
  openingBalanceType?: 'DR' | 'CR';
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  gstCategory?: 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED' | 'SEZ_DEVELOPER' | 'CASUAL';
  taxpayerStatus?: 'Active' | 'Cancelled' | 'Suspended';
  externalGuid?: string;
}

export interface InvoiceItem {
  id: string;
  itemId: string;
  itemName: string;
  description?: string;
  hsnSacCode: string;
  quantity: number;
  unit: string;
  rate: number;
  discountPercent: number;
  taxRate: number; // e.g., 18
  taxAmount: number;
  cessPercent?: number;
  cessAmount?: number;
  totalAmount: number; // Subtotal + Tax + Cess
  barcode?: string;
  batchId?: string;
  batchNumber?: string;
  expiryDate?: string;
  mfgDate?: string;
  mrp?: number;
  godownId?: string;
  godownName?: string;
  saltComposition?: string;
  packSize?: string;
  packUnitsCount?: number;
  drugScheduleTag?: 'NORMAL' | 'SCHEDULE_H' | 'SCHEDULE_H1' | 'NARCOTIC';
  billingMode?: 'PACK' | 'LOOSE';
  stockDeductionQty?: number;
  brand?: string;
  modelVariant?: string;
  warrantyMonths?: number;
  warrantyExpiryDate?: string;
  serialEntries?: SerialImeiEntry[];
  articleStyleNo?: string;
  variantSize?: string;
  variantColor?: string;
  fabricMaterial?: string;
  portionLabel?: string;
  foodType?: 'VEG' | 'NON_VEG' | 'EGG';
  metalType?: JewelleryMetalType;
  purity?: string;
  grossWeightGrams?: number;
  stoneWeightGrams?: number;
  netWeightGrams?: number;
  huidNumber?: string;
  metalRatePerGram?: number;
  makingChargeType?: MakingChargeType;
  makingChargeValue?: number;
  makingChargesAmount?: number;
}

export type InvoiceType = 'TAX_INVOICE' | 'RETAIL_BILL' | 'PROFORMA' | 'EXPORT' | 'NIL_RATED' | 'EXEMPT' | 'DELIVERY_CHALLAN';
export type InvoiceStatus = 'PAID' | 'PARTIAL' | 'UNPAID' | 'CANCELLED';
export type RecurringFrequency = 'NONE' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
export type DeliveryChallanStatus = 'Pending Dispatch' | 'In Transit' | 'Delivered' | 'Converted to Invoice';
export type DeliveryChallanReason =
  | 'Supply on Approval'
  | 'Job Work'
  | 'Stock Transfer'
  | 'Liquid Gas/Goods'
  | 'Exhibition / Demo'
  | 'Others';

export interface MediaAttachment {
  id: string;
  title: string;
  type: 'VIDEO' | 'DOCUMENT' | 'IMAGE';
  fileUrl: string;
  fileName: string;
  fileSize: string;
  uploadedAt: string;
  category?: string;
  notes?: string;
}

export interface ExtraInvoiceLedgerLine {
  accountId: string;
  accountName?: string;
  debit: number;
  credit: number;
}

export interface SalesInvoice {
  id: string;
  invoiceNumber: string;
  date: string;
  dueDate: string;
  invoiceType: InvoiceType;
  partyId: string;
  partyName: string;
  partyGstin: string;
  partyGstCategory?: 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED' | 'SEZ_DEVELOPER' | 'CASUAL';
  partyAddress: string;
  partyState: string;
  placeOfSupply: string; // State
  isInterState: boolean; // if true, IGST else CGST+SGST
  items: InvoiceItem[];
  subtotal: number;
  totalDiscount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount?: number;
  totalTax: number;
  roundOff: number;
  registrationTypeAtSupply?: CompanyGstRegistrationType;
  grandTotal: number;
  amountPaid: number;
  showAdvanceOnInvoice?: boolean;
  advanceNote?: string;
  status: InvoiceStatus;
  paymentMode?: string;
  paymentAccountId?: string;
  notes?: string;
  termsConditions?: string;
  isRecurring?: boolean;
  frequency?: RecurringFrequency;
  nextRecurringDate?: string;
  lastGeneratedDate?: string;
  recurringParentId?: string;
  mediaAttachments?: MediaAttachment[];
  // Shipping & Logistics / E-Waybill details
  shippingName?: string;
  shippingGstin?: string;
  shippingAddress?: string;
  shippingState?: string;
  deliveryNoteNo?: string;
  deliveryNoteDate?: string;
  orderReferenceNo?: string;
  orderDate?: string;
  referenceNo?: string;
  referenceDate?: string;
  shippedVia?: string;
  destination?: string;
  termsOfDelivery?: string;
  termsOfPayment?: string;
  partyCity?: string;
  partyPincode?: string;
  ewayBillNumber?: string;
  ewayBillDate?: string;
  godownId?: string;
  godownName?: string;
  isPosSale?: boolean;
  posCounterName?: string;
  patientName?: string;
  patientAgeGender?: string;
  doctorName?: string;
  tenderedAmount?: number;
  changeAmount?: number;
  paymentBreakdown?: {
    cash: number;
    upi: number;
    card: number;
    credit: number;
  };
  primaryAccountId?: string;
  extraLedgerLines?: ExtraInvoiceLedgerLine[];
  vehicleNo?: string;
  transporterId?: string;
  externalGuid?: string;
  hotelFolio?: HotelFolioMetadata;
  oldGoldExchange?: OldGoldExchangeDetails;
  jewelleryRates?: {
    gold24k?: number;
    gold22k?: number;
    gold18k?: number;
    silver?: number;
    platinum?: number;
  };
  deliveryStatus?: DeliveryChallanStatus | string;
  driverName?: string;
  transporterName?: string;
  challanReason?: DeliveryChallanReason | string;
  convertedToInvoiceId?: string;
  convertedToInvoiceNumber?: string;
  sourceChallanId?: string;
  sourceChallanNumber?: string;
  skipStockDeduction?: boolean;
  salesperson?: string;
  docType?: 'INVOICE' | 'SALES_ORDER';
  sourceSalesOrderId?: string;
  sourceSalesOrderNumber?: string;
}

export type FoodDietaryType = 'VEG' | 'NON_VEG' | 'EGG';
export type MenuPortionOption = 'Half' | 'Full' | 'Regular' | 'Large';
export type RestaurantOrderMode = 'DINE_IN' | 'TAKEAWAY' | 'HOME_DELIVERY' | 'ROOM_SERVICE';
export type RestaurantTableStatus = 'AVAILABLE' | 'OCCUPIED' | 'BILL_PRINTED';
export type HotelRoomType = 'Standard' | 'Deluxe' | 'Suite';
export type HotelRoomStatus = 'AVAILABLE' | 'OCCUPIED' | 'CLEANING';
export type HotelIdProofType = 'Aadhaar' | 'Passport' | 'Driving License' | 'Voter ID' | 'PAN';

export interface HotelRoomCharge {
  id: string;
  kotNumber?: string;
  createdAt: string;
  description: string;
  items: Array<{
    itemId: string;
    itemName: string;
    portionLabel?: string;
    foodType?: FoodDietaryType;
    hsnSacCode?: string;
    unit?: string;
    qty: number;
    rate: number;
    taxRate: number;
    taxAmount: number;
    totalAmount: number;
  }>;
  subtotal: number;
  totalTax: number;
  grandTotal: number;
}

export interface HotelGuestStay {
  stayId: string;
  guestName: string;
  guestPhone: string;
  partyId?: string;
  guestGstin?: string;
  guestAddress?: string;
  idProofType: HotelIdProofType;
  idProofNumber: string;
  checkInAt: string; // ISO datetime-local string YYYY-MM-DDTHH:mm
  expectedNights: number;
  adultsCount?: number;
  advancePaid: number;
  advancePaymentMode?: 'CASH' | 'UPI' | 'CARD';
  notes?: string;
  foodCharges: HotelRoomCharge[];
}

export interface HotelRoomState {
  id: string;
  roomNumber: string;
  roomType: HotelRoomType;
  tariffPerNight: number;
  floor?: string;
  status: HotelRoomStatus;
  currentStay?: HotelGuestStay | null;
}

export interface HotelFolioMetadata {
  roomNumber: string;
  roomType: string;
  guestName: string;
  guestPhone?: string;
  idProofType?: string;
  idProofNumber?: string;
  checkInAt: string;
  checkOutAt: string;
  nights: number;
  tariffPerNight: number;
  advancePaid: number;
  foodChargesTotal?: number;
  orderCount?: number;
}

export type VoucherType = 'JOURNAL' | 'PAYMENT' | 'RECEIPT' | 'DEBIT_NOTE' | 'CREDIT_NOTE' | 'CONTRA';

export type NoteType = 'DEBIT_NOTE' | 'CREDIT_NOTE';

export interface DebitCreditNote {
  id: string;
  noteNumber: string; // e.g. DN-2026-001 or CN-2026-001
  type: NoteType;
  date: string;
  partyId: string;
  partyName: string;
  partyGstin?: string;
  partyGstCategory?: PartyMaster['gstCategory'];
  originalInvoiceNo?: string;
  originalInvoiceDate?: string;
  reason: string; // e.g., 'Goods Returned', 'Discount Allowed', 'Price Difference', 'Damaged Stock'
  items: InvoiceItem[];
  subtotal: number;
  totalDiscount?: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount?: number;
  totalTax: number;
  roundOff?: number;
  grandTotal: number;
  remarks?: string;
  primaryAccountId?: string;
  extraLedgerLines?: ExtraInvoiceLedgerLine[];
  externalGuid?: string;
}

export interface JournalEntryLine {
  id: string;
  accountId: string;
  accountName: string;
  accountCode: string;
  debit: number;
  credit: number;
  narration?: string;
}

export interface Voucher {
  id: string;
  voucherNumber: string;
  type: VoucherType;
  date: string;
  bankersDate?: string;
  instrumentNumber?: string;
  referenceNo?: string;
  partyId?: string;
  partyName?: string;
  paymentMode?: 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'UPI' | 'CARD';
  bankAccountId?: string;
  linkedInvoiceId?: string;
  linkedPurchaseId?: string;
  entries: JournalEntryLine[];
  totalAmount: number;
  narration: string;
  isReconciled?: boolean;
  reconciledDate?: string;
  createdBy?: string;
  bankReferenceNo?: string;
  externalGuid?: string;
}

export interface BankStatementLine {
  id: string;
  date: string;
  description: string;
  referenceNo: string;
  type: 'DEBIT' | 'CREDIT';
  amount: number;
  debit?: number;
  credit?: number;
  runningBalance?: number;
  reconciled: boolean;
  isReconciled?: boolean;
  matchedVoucherId?: string;
  matchedTxId?: string;
  matchedTxType?: 'INVOICE' | 'VOUCHER' | string;
  allocatedAccountId?: string;
  allocatedAccountName?: string;
}

export interface Employee {
  id: string;
  employeeCode: string;
  name: string;
  designation: string;
  department: string;
  joiningDate: string;
  phone: string;
  email: string;
  pan: string;
  aadhaar?: string;
  bankAccountNo: string;
  bankName: string;
  ifscCode: string;
  basicSalary: number;
  hra: number;
  conveyanceAllowance: number;
  specialAllowance: number;
  pfDeduction: number;
  esiDeduction: number;
  tdsDeduction: number;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface PayrollRecord {
  id: string;
  payrollMonth: string; // e.g. "2026-07" or "July 2026"
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  designation: string;
  department: string;
  workingDays: number;
  presentDays: number;
  leaveDays: number;
  overtimeHours?: number;
  overtimePay?: number;
  basicSalary: number;
  hra: number;
  conveyanceAllowance: number;
  specialAllowance: number;
  grossSalary: number;
  pfDeduction: number;
  pfEmployerContribution?: number;
  esiDeduction: number;
  esicEmployerContribution?: number;
  professionalTax?: number;
  tdsDeduction: number;
  advanceDeduction?: number;
  leaveDeduction?: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  paymentStatus: 'PAID' | 'PENDING';
  paymentDate?: string;
  paymentMode?: string;
  settlementMode?: 'PAYABLE' | 'BANK' | 'CASH';
  settlementAccountId?: string;
  voucherId?: string;
  postedVoucherId?: string;
  postedVoucherNo?: string;
  paymentVoucherId?: string;
  paymentVoucherNo?: string;
}

export interface LanLiveSnapshot {
  companyName: string;
  currency: Currency;
  numberFormat?: NumberFormatMode;
  updatedAt: string;
  fyLabel?: string;
  summary: {
    totalSales: number;
    todaySales: number;
    totalCollected: number;
    totalReceivables: number;
    totalPayables: number;
    cashAndBankBalance: number;
    netProfit: number;
    invoiceCount: number;
    pendingInvoicesCount: number;
  };
  cashBankAccounts: Array<{
    id: string;
    name: string;
    code: string;
    kind: 'CASH' | 'BANK';
    balance: number;
    balanceType: 'DR' | 'CR';
  }>;
  partyOutstandings: Array<{
    id: string;
    name: string;
    phone?: string;
    type: 'CUSTOMER' | 'VENDOR' | 'BOTH';
    balance: number;
    balanceType: 'DR' | 'CR';
    pendingInvoicesCount: number;
  }>;
  recentInvoices: Array<{
    id: string;
    invoiceNumber: string;
    date: string;
    partyName: string;
    grandTotal: number;
    amountPaid: number;
    status: string;
  }>;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  date: string;
  expectedDeliveryDate: string;
  partyId: string;
  partyName: string;
  partyGstin?: string;
  partyState?: string;
  items: InvoiceItem[];
  subtotal: number;
  totalTax: number;
  grandTotal: number;
  status: 'PENDING' | 'APPROVED' | 'FULFILLED' | 'CANCELLED';
  notes?: string;
}

export type SalesOrderStatus = 'OPEN' | 'CONVERTED' | 'CANCELLED';

export interface SalesOrder {
  id: string;
  docType?: 'SALES_ORDER';
  companyId?: string;
  soNumber: string;
  date: string;
  expectedDeliveryDate: string;
  partyId: string;
  partyName: string;
  partyGstin?: string;
  partyGstCategory?: PartyMaster['gstCategory'];
  partyAddress?: string;
  partyState?: string;
  placeOfSupply?: string;
  isInterState: boolean;
  godownId?: string;
  godownName?: string;
  salesperson?: string;
  items: InvoiceItem[];
  subtotal: number;
  totalDiscount?: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount?: number;
  totalTax: number;
  roundOff?: number;
  grandTotal: number;
  status: SalesOrderStatus;
  convertedToInvoiceId?: string;
  convertedToInvoiceNumber?: string;
  referenceNo?: string;
  notes?: string;
  termsOfDelivery?: string;
  termsOfPayment?: string;
  createdAt?: string;
}

export interface PurchaseInvoice {
  id: string;
  billNumber: string; // Internal PB No
  supplierInvoiceNo: string; // Vendor's Tax Invoice No
  date: string;
  dueDate: string;
  partyId: string;
  partyName: string;
  partyGstin?: string;
  partyState?: string;
  isInterState: boolean;
  items: InvoiceItem[];
  subtotal: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount?: number;
  totalTax: number;
  totalDiscount?: number;
  roundOff?: number;
  grandTotal: number;
  amountPaid: number;
  status: InvoiceStatus;
  paymentMode?: string;
  paymentAccountId?: string;
  poReferenceNo?: string;
  notes?: string;
  godownId?: string;
  godownName?: string;
  primaryAccountId?: string;
  extraLedgerLines?: ExtraInvoiceLedgerLine[];
  ewayBillNumber?: string;
  vehicleNo?: string;
  transporterId?: string;
  externalGuid?: string;
}

export type BusinessType = 'GENERAL' | 'RESTAURANT';

export interface CompanyDetails {
  id?: string;
  name: string;
  tradeName?: string;
  tagline: string;
  gstin: string;
  pan: string;
  email: string;
  phone: string;
  alternatePhone?: string;
  whatsappNumber?: string;
  website?: string;
  address: string;
  city?: string;
  pincode?: string;
  state: string;
  stateCode: string;
  bankName: string;
  accountHolderName?: string;
  accountNumber: string;
  ifscCode: string;
  branch: string;
  upiId: string;
  declaration?: string;
  logoUrl?: string;
  signatureUrl?: string;
  authorizedSignatory?: string;
  terms: string;
  currency: Currency;
  country?: string; // e.g., 'India', 'UAE', 'United States', 'United Kingdom'
  numberFormat?: NumberFormatMode; // 'INDIAN' (Lakhs/Crores) vs 'INTERNATIONAL' (Millions)
  businessType?: BusinessType; // 'GENERAL' (Trading/Services) vs 'RESTAURANT' (Hotel & Restaurant POS/KOT)
  industryPreset?: IndustryPreset; // Selected Industry Profile for auto-configuring modules, units & F12 settings
  industryType?: IndustryPreset | string; // Cloud-sync compatible industry type mirror of industryPreset
  societyGstApplicable?: boolean; // Cloud-sync mirror of societySettings.gstApplicable
  isDemoCompany?: boolean; // Super-Admin exclusive isolated [DEMO] sandbox company flag
  demoIndustryPreset?: 'GENERAL_RETAIL' | 'MEDICAL_PHARMACY' | 'HOUSING_SOCIETY' | 'SCHOOL_COACHING' | 'ELECTRONICS_MOBILE' | 'SERVICE_AGENCY';
  demoSandboxKey?: string; // Explicit isolated localStorage bucket key (hv_demo_sandbox_<industry>_<id>)
  isConfigured?: boolean; // Set true once company onboarding / setup or Tally XML import is completed
  gstEnabled?: boolean; // Enable/Disable GST across billing, POS, print
  gstRegistrationType?: CompanyGstRegistrationType; // REGULAR | COMPOSITION | UNREGISTERED | SEZ_EXPORT
  compositionTaxRate?: number; // Composition dealer turnover tax % (default 1%)
  cessEnabled?: boolean; // Enable/Disable Cess columns
  ewayBillEnabled?: boolean; // Enable/Disable E-Way Bill fields & prompts
  tdsTcsEnabled?: boolean; // Enable/Disable TDS / TCS workflows
  batchGodownEnabled?: boolean; // Enable/Disable Batch/Expiry & Multi-Godown Inventory
  negativeStockMode?: 'ALLOW' | 'WARN' | 'BLOCK'; // Negative stock control policy
  allowNegativeStock?: boolean; // Allow negative stock billing override toggle
  financialYearStart?: string; // e.g., "2026-04-01"
  booksBeginningFrom?: string; // e.g., "2026-04-01"
  closingStockValuationMode?: 'AUTO' | 'MANUAL';
  manualClosingStock?: number;
  mobileOtpVerified?: boolean;
  verifiedMobile?: string;
  verifiedMobileAtIso?: string;
  verifiedOwnerName?: string;
  drugLicenseNo?: string;
  pharmacistDetails?: string;
  fssaiNo?: string;
}

export type AuditVersionAction = 'CREATED' | 'ALTERED' | 'DELETED' | 'RESTORED';
export type AuditEntityType =
  | 'SALES_INVOICE'
  | 'PURCHASE_BILL'
  | 'VOUCHER'
  | 'BANK_TRANSACTION'
  | 'PARTY'
  | 'ITEM'
  | 'SOCIETY_BILL'
  | 'SOCIETY_RECEIPT';

export interface AuditFieldDiff {
  field: string;
  label: string;
  oldValue: any;
  newValue: any;
}

export interface AuditVersionRecord {
  id: string;
  entityType: AuditEntityType;
  entityId: string;
  entityNumber: string;
  versionNumber: number;
  action: AuditVersionAction;
  timestamp: string;
  timestampIso: string;
  userName: string;
  userRole?: string;
  device?: string;
  changedFields?: AuditFieldDiff[];
  snapshotData: any;
  remarks?: string;
}

export interface DeletedEntryVaultRecord {
  id: string;
  entityType: AuditEntityType;
  entityId: string;
  entityNumber: string;
  partyName?: string;
  amount: number;
  date: string;
  deletedAt: string;
  deletedBy: string;
  device?: string;
  reason?: string;
  data: any;
  versionCount: number;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string; // e.g. "Invoice Created", "Payment Voucher Added"
  details: string;
  user: string;
  entityType?: AuditEntityType;
  entityId?: string;
  entityNumber?: string;
  previousData?: any;
  updatedData?: any;
  deletedSnapshot?: any;
  restored?: boolean;
  restoredAt?: string;
  restoredBy?: string;
}

export interface CategoryBudget {
  id: string;
  accountId: string; // Account ID from Chart of Accounts or category key
  accountName: string;
  category: string; // e.g., 'Indirect Expenses', 'Direct Expenses', 'Operations'
  monthlyLimit: number;
  period?: string; // YYYY-MM or 'ALL'
  notes?: string;
}

export type LicenseEdition = 'STARTER' | 'BUSINESS' | 'ENTERPRISE';
export type PlanTier = 'STARTER' | 'BUSINESS_PRO' | 'ENTERPRISE_CA';
export type LicenseValidity = 'TRIAL' | 'ANNUAL' | 'THREE_YEARS' | 'LIFETIME';
export type DailySyncSlot = '10:30' | '13:30' | '16:30' | '19:30' | '22:00';

export interface RegisteredDeviceEntry {
  machineId: string;
  deviceType: 'Desktop' | 'Mobile';
  deviceLabel?: string;
  registeredAtIso: string;
  lastSeenAtIso: string;
}

export interface IssuedLicenseRecord {
  id: string;
  clientName: string;
  licenseKey: string;
  licenseMode: 'SINGLE_USER' | 'MULTI_USER';
  licenseType?: 'TRIAL' | 'STANDARD_ANNUAL' | 'PRO_PERPETUAL' | 'ENTERPRISE' | 'REVOKED';
  licenseEdition?: LicenseEdition;
  planTier?: PlanTier;
  licenseValidity?: LicenseValidity;
  validityDays?: number;
  maxSeats: number;
  maxDevices?: number;
  issuedDate: string;
  expiryDate?: string;
  activatedAt?: number;
  amcExpiresAt?: number;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  phone?: string;
  machineId?: string;
}

export interface LicenseInfo {
  trialStartDate: string; // ISO string when first launched
  trialActivated?: boolean; // True once user starts 7-Day Free Trial (or activates commercial license)
  trialMobile?: string; // Customer mobile number provided during 1-step free trial onboarding
  isLicensed: boolean; // true if perpetual / paid serial key entered
  licenseKey?: string; // Activated serial key
  licenseSerial?: string; // Unique certificate serial (payload.licenseId)
  activationCodeHash?: string; // SHA-256 hash of consumed single-use ACT-XXXX-XXXX code
  registeredOwner?: string; // Owner/Company name
  machineId: string; // Unique Machine / Hardware Fingerprint (or HV-MOB-XXXXXX on Mobile/Web)
  ownerPin?: string; // Master Owner Security PIN
  activatedDate?: string; // Date of activation (YYYY-MM-DD)
  activatedAtIso?: string; // Exact ISO timestamp when activated
  expiryDate?: string; // License Expiry Date (or 2099-12-31 for Lifetime)
  expiresAtIso?: string; // Exact ISO expiration timestamp for countdown
  validityDays?: number; // Duration days (7 for trial, 365 for annual, 9999 for lifetime)
  licenseType?: 'TRIAL' | 'STANDARD_ANNUAL' | 'PRO_PERPETUAL' | 'ENTERPRISE' | 'REVOKED';
  licenseEdition?: LicenseEdition; // Starter / Business Pro / CA & Enterprise Suite (derived from signed payload)
  planTier?: PlanTier; // Canonical plan tier ('STARTER' | 'BUSINESS_PRO' | 'ENTERPRISE_CA')
  licenseValidity?: LicenseValidity; // TRIAL / ANNUAL / LIFETIME (derived from signed payload)
  activatedAt?: number; // Epoch ms when commercial license was activated
  amcExpiresAt?: number; // Epoch ms when 1-Year Free Mobile View & AI Scanner AMC expires (+365d)
  licenseMode?: 'SINGLE_USER' | 'MULTI_USER'; // Single User (1 seat) or Multi User
  maxSeats?: number;
  maxDevices?: number; // Multi-device license limit (1, 3, or 5 devices)
  boundMobile?: string; // Primary bound 10-digit Indian mobile number (1-Mobile permanent lock)
  licenseVersion?: number; // Monotonic license version (incremented on Super Admin reset)
  revokedMachineIds?: string[]; // Permanently revoked Machine IDs killed by Super Admin reset
  lastResetAtIso?: string;
  lastResetReason?: string;
  resetByAdmin?: string;
  registeredDevices?: RegisteredDeviceEntry[]; // Active device slots consuming this license
  issuedLicenses?: IssuedLicenseRecord[];
  lastKnownTimestamp?: string; // High-water monotonic timestamp for clock-rollback detection
  clockTamperDetected?: boolean;
  vaultTampered?: boolean;
}

export type PlatformRole = 'super_admin' | 'customer';
export type UserRole = 'ADMIN' | 'MANAGER' | 'ACCOUNTANT' | 'BILLING' | 'AUDITOR' | 'VIEWER';

export interface UserProfile {
  id: string;
  name: string;
  role: UserRole;
  email: string;
  password?: string;
  pin: string;
  permissions?: string[];
  companyId?: string;
  businessName?: string;
  phone?: string;
  address?: string;
  gstin?: string;
  hardwareId?: string;
  deviceModel?: string;
  lastLoginAt?: string;
  lastLoginAtMs?: number;
  deviceMismatchAlert?: boolean;
  deviceMismatchAttemptId?: string;
  deviceMismatchAttemptModel?: string;
  deviceMismatchAt?: string;
  deviceMismatchAtMs?: number;
  deviceLockResetAtMs?: number;
  updatedAtMs?: number;
  updatedAtIso?: string;
}

export interface AdminDeviceAlertNotification {
  id: string;
  type: 'DEVICE_MISMATCH';
  ownerUid: string;
  ownerEmail: string;
  customerName?: string;
  businessName?: string;
  phone?: string;
  registeredHardwareId: string;
  attemptedHardwareId: string;
  attemptedDeviceModel?: string;
  message: string;
  status: 'UNREAD' | 'RESOLVED';
  createdAtMs: number;
  createdAtIso: string;
  updatedAtMs: number;
  updatedAtIso: string;
}

export type PortalTabId =
  | 'overview'
  | 'licenses'
  | 'downloads'
  | 'billing'
  | 'profile'
  | 'support'
  | 'admin';

export interface DeviceTransferRequest {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  ownerName?: string;
  licenseId: string;
  edition?: LicenseEdition;
  validity?: LicenseValidity;
  oldHwid: string;
  newHwid: string;
  reason: string;
  requestType: 'SELF_SERVICE' | 'ADMIN_APPROVAL';
  status: 'COMPLETED_SELF_SERVICE' | 'PENDING_ADMIN' | 'APPROVED' | 'REJECTED';
  yearKey: string;
  adminNote?: string;
  replacementCertificate?: string;
  replacementActivationCode?: string;
  createdAtMs: number;
  createdAtIso: string;
  updatedAtMs: number;
  updatedAtIso: string;
}

export interface PortalOrder {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  customerName?: string;
  businessName?: string;
  phone?: string;
  address?: string;
  customerGstin?: string;
  edition: LicenseEdition;
  validity: LicenseValidity;
  amountInr: number;
  paymentMethod: 'UPI' | 'BANK_TRANSFER' | 'DIRECT_INVOICE' | 'UPGRADE_REQUEST' | 'RAZORPAY';
  paymentReference?: string;
  receiptNumber: string;
  status: 'PAID' | 'PENDING_VERIFICATION' | 'CANCELLED';
  licenseId?: string;
  isSynthesizedFromLicense?: boolean;
  createdAtMs: number;
  createdAtIso: string;
  updatedAtMs: number;
  updatedAtIso: string;
}

export type SupportTicketCategory =
  | 'BILLING_GST'
  | 'LICENSE_HWID'
  | 'CLOUD_SYNC'
  | 'DESKTOP_APP'
  | 'ACCOUNTING_HELP'
  | 'OTHER';

export type SupportTicketPriority = 'NORMAL' | 'HIGH' | 'URGENT';

export interface SupportTicket {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  ownerName?: string;
  phone?: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  subject: string;
  description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  adminReply?: string;
  createdAtMs: number;
  createdAtIso: string;
  updatedAtMs: number;
  updatedAtIso: string;
}

export interface PortalLicenseItem {
  id: string;
  licenseSerial: string;
  certificate: string;
  activationCode?: string;
  registeredOwner: string;
  edition: LicenseEdition;
  validity: LicenseValidity;
  editionBadge: string;
  hwid: string;
  activatedDate: string;
  expiryDate: string;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'TRIAL';
  isLicensed: boolean;
  daysRemaining: number;
  maxSeats: number;
  maxDevices?: number;
  boundMobile?: string;
  boundDevices?: string[];
  licenseVersion?: number;
  revokedMachineIds?: string[];
  source: 'CLOUD' | 'LOCAL' | 'TRIAL';
}

export interface GstrPortalPurchaseEntry {
  id: string;
  source: 'GSTR2A' | 'GSTR2B';
  returnPeriod: string; // MMYYYY e.g. '072026' or 'YYYY-MM'
  vendorGstin: string;
  vendorName: string;
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  invoiceType: 'Regular' | 'SEZ' | 'Deemed Export' | 'Credit/Debit Note';
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess?: number;
  totalTax: number;
  itcEligibility: 'ELIGIBLE' | 'INELIGIBLE' | 'BLOCK_SEC_17_5';
  gstr1FilingStatus?: string;
  gstr1FilingDate?: string;
  reverseCharge?: boolean;
}

export interface GstPortalFiledReturn {
  id: string;
  returnType: 'GSTR1' | 'GSTR3B';
  periodKey: string; // YYYY-MM e.g. '2026-07'
  periodLabel?: string;
  outwardTaxable: number;
  outwardIgst: number;
  outwardCgst: number;
  outwardSgst: number;
  itcIgst: number;
  itcCgst: number;
  itcSgst: number;
  taxPaidItc: number;
  taxPaidCash: number;
  lateFeeInterest?: number;
  filingDate?: string;
  arn?: string;
  source?: 'JSON_IMPORT' | 'EXCEL_IMPORT' | 'MANUAL' | 'BOOKS_SYNC';
}

export interface Gstr9ManualAdjustments {
  fyLabel: string;
  outwardZeroRatedTaxable?: number;
  outwardNilExemptNonGst?: number;
  itcReversedRule37?: number;
  itcReversedRule42_43?: number;
  itcBlockedSec17_5?: number;
  previousFyTaxableAdj?: number;
  previousFyTaxAdj?: number;
  previousFyItcClaimedNextFy?: number;
  previousFyItcReversedNextFy?: number;
  lateFeeInterestPaid?: number;
  auditorRemarks?: string;
}

export interface GstPortalData {
  gstr2aEntries?: GstrPortalPurchaseEntry[];
  gstr2bEntries?: GstrPortalPurchaseEntry[];
  filedReturns?: GstPortalFiledReturn[];
  gstr9Adjustments?: Record<string, Gstr9ManualAdjustments>;
  lastImportedAt?: string;
}

export interface BomMaterialLine {
  itemId: string;
  itemName: string;
  quantityPerUnit: number;
  unit: string;
  wastePercentage?: number;
  unitCost?: number;
}

export interface BomRecipe {
  id: string;
  name: string;
  finishedItemId: string;
  finishedItemName: string;
  finishedItemCode?: string;
  outputQuantity: number;
  unit: string;
  materials: BomMaterialLine[];
  laborCostPerUnit?: number;
  overheadCostPerUnit?: number;
  electricityCostPerUnit?: number;
  packagingCostPerUnit?: number;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ProductionBatchRecord {
  id: string;
  batchNumber: string;
  recipeId?: string;
  finishedItemId: string;
  finishedItemName: string;
  producedQuantity: number;
  unit: string;
  godownId?: string;
  godownName?: string;
  date: string;
  rawMaterialCost: number;
  additionalCost: number;
  labourCost?: number;
  electricityCost?: number;
  packagingCost?: number;
  otherOverheadCost?: number;
  totalProductionCost: number;
  unitCost: number;
  consumedMaterials: Array<{
    itemId: string;
    itemName: string;
    consumedQty: number;
    unit: string;
    rate: number;
    amount: number;
  }>;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'CANCELLED';
  notes?: string;
}

export interface ProductionBatchExecutionPayload {
  batchRecord: ProductionBatchRecord;
  rawAdjustments: Array<{
    itemId: string;
    consumedQty: number;
    godownId?: string;
  }>;
  finishedGoodId: string;
  producedQuantity: number;
  targetGodownId?: string;
  totalProductionCost: number;
  effectiveUnitCost: number;
}

export type SocietyLateFeeType = 'PERCENT_PA' | 'PERCENT_MONTHLY' | 'FIXED_PER_MONTH' | 'FIXED_PER_DAY';
export type SocietyHeadCalculationType = 'FIXED' | 'PER_SQ_FT' | 'PER_PARKING_SLOT';
export type SocietyHeadApplyTo = 'ALL' | 'OWNER_ONLY' | 'TENANT_ONLY';
export type SocietyPaymentMode = 'CASH' | 'UPI' | 'CHEQUE' | 'BANK_TRANSFER';
export type SocietyBillingFrequency = 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'YEARLY';

export interface SocietySettings {
  societyName?: string;
  registrationNumber?: string;
  billingFrequency?: SocietyBillingFrequency;
  gstApplicable: boolean;
  gstThresholdMonthly: number;
  gstRate: number;
  defaultDueDay: number;
  lateFeeEnabled: boolean;
  lateFeeType: SocietyLateFeeType;
  lateFeeValue: number;
  lateFeeGraceDays: number;
  billPrefix: string;
  receiptPrefix: string;
  defaultBankAccountId?: string;
  upiId?: string;
  termsAndNotes?: string;
}

export interface SocietyWing {
  id: string;
  name: string;
  code: string;
  totalFloors?: number;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  isDemoData?: boolean;
}

export interface SocietyVehicle {
  id: string;
  vehicleType: 'TWO_WHEELER' | 'FOUR_WHEELER';
  vehicleNumber: string;
  parkingSlot?: string;
}

export interface SocietyUnit {
  id: string;
  wingId: string;
  wingName: string;
  unitNumber: string;
  unitType: 'FLAT' | 'SHOP' | 'PENTHOUSE' | 'VILLA' | 'PLOT';
  floor: string;
  areaSqFt: number;
  ownershipType: 'OWNER' | 'TENANT';
  memberName: string;
  mobile: string;
  email?: string;
  tenantName?: string;
  tenantMobile?: string;
  parkingSlots: number;
  vehicleNumbers?: string;
  vehicles?: SocietyVehicle[];
  intercomExt?: string;
  openingArrears?: number;
  linkedPartyId: string;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  isDemoData?: boolean;
}

export interface SocietyMaintenanceHead {
  id: string;
  name: string;
  code?: string;
  calculationType: SocietyHeadCalculationType;
  rate: number;
  applyTo: SocietyHeadApplyTo;
  gstApplicable: boolean;
  hsnSacCode?: string;
  linkedAccountId: string;
  linkedAccountName?: string;
  isActive: boolean;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
  isDemoData?: boolean;
}

export interface SocietyBillLineItem {
  id: string;
  headId: string;
  headName: string;
  calculationType: SocietyHeadCalculationType;
  quantity: number;
  rate: number;
  billingMonths?: number;
  amount: number;
  gstApplicable: boolean;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  totalTax: number;
  totalAmount: number;
  linkedAccountId: string;
  hsnSacCode?: string;
}

export interface SocietyMaintenanceBill {
  id: string;
  billNumber: string;
  billingMonth: string; // YYYY-MM or canonical period token (YYYY-Q1, YYYY-H1, FYYYYY-YY)
  billingFrequency?: SocietyBillingFrequency;
  billingMonths?: number;
  billingPeriodLabel?: string;
  billingStartDate?: string; // YYYY-MM-DD
  billingEndDate?: string; // YYYY-MM-DD
  billDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  unitId: string;
  wingId: string;
  wingName: string;
  unitNumber: string;
  memberName: string;
  mobile?: string;
  email?: string;
  ownershipType: 'OWNER' | 'TENANT';
  areaSqFt: number;
  parkingSlots: number;
  partyId: string;
  lines: SocietyBillLineItem[];
  currentChargesTotal: number;
  gstApplied: boolean;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  totalTax: number;
  roundOff: number;
  grandTotal: number; // Current period charges + GST + roundOff (posted to Debtors/Income)
  previousArrears: number; // Unpaid prior dues (for bill display & net payable)
  lateFeeApplied: number;
  lateFeePaid: number;
  totalPayableWithArrears: number;
  amountPaid: number; // Principal collected against this bill
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'CANCELLED';
  linkedInvoiceId?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  isDemoData?: boolean;
}

export interface SocietyReceipt {
  id: string;
  receiptNumber: string;
  date: string; // YYYY-MM-DD
  billId: string;
  billNumber: string;
  billingMonth: string;
  billingFrequency?: SocietyBillingFrequency;
  billingMonths?: number;
  billingPeriodLabel?: string;
  unitId: string;
  wingName: string;
  unitNumber: string;
  memberName: string;
  partyId: string;
  amount: number; // Principal towards bill
  lateFeeCollected: number;
  totalReceived: number;
  paymentMode: SocietyPaymentMode;
  depositAccountId: string;
  depositAccountName: string;
  referenceNo?: string;
  chequeDate?: string;
  bankName?: string;
  narration?: string;
  linkedVoucherId?: string;
  linkedLateFeeVoucherId?: string;
  createdAt?: string;
  updatedAt?: string;
  isDemoData?: boolean;
}

export interface SocietyNotice {
  id: string;
  title: string;
  message?: string;
  description?: string;
  category?: string;
  date?: string;
  expiresAt?: string;
  wingId?: string;
  wingName?: string;
  pinned?: boolean;
  status?: 'ACTIVE' | 'ARCHIVED' | string;
  createdAt?: string;
  updatedAt?: string;
  isDemoData?: boolean;
}

export interface SocietyComplaint {
  id: string;
  ticketNumber?: string;
  unitId?: string;
  wingId?: string;
  wingName?: string;
  unitNumber?: string;
  memberName?: string;
  title?: string;
  subject?: string;
  description?: string;
  category?: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' | string;
  status?: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | string;
  resolutionNote?: string;
  date?: string;
  createdAt?: string;
  updatedAt?: string;
  resolvedAt?: string;
  isDemoData?: boolean;
}

export interface SocietyDefaulterAgeingRow {
  unitId: string;
  wingName: string;
  unitNumber: string;
  memberName: string;
  mobile: string;
  ownershipType: 'OWNER' | 'TENANT';
  vehicles?: SocietyVehicle[];
  vehicleSummary?: string;
  openingArrears: number;
  currentPendingBills: number;
  accruedLateFee: number;
  culturalFundDue?: number;
  otherChargesDue?: number;
  totalDue: number;
  bucket0to30: number;
  bucket31to60: number;
  bucket61to90: number;
  bucket90Plus: number;
  oldestDueDate: string;
  unpaidBillsCount: number;
  overdueDays: number;
}

export interface SocietyIncomeExpenditureReport {
  fromDate?: string;
  toDate?: string;
  incomeLines: Array<{ accountId: string; accountName: string; code: string; amount: number }>;
  expenseLines: Array<{ accountId: string; accountName: string; code: string; amount: number }>;
  totalIncome: number;
  totalExpense: number;
  netSurplusDeficit: number;
  sinkingFundBalance: number;
  repairFundBalance: number;
  totalSocietyReserves: number;
  totalBilledInPeriod: number;
  totalCollectedInPeriod: number;
  totalPendingReceivables: number;
}

export interface AppData {
  company: CompanyDetails;
  accounts: Account[];
  accountGroups?: AccountGroup[];
  items: ItemMaster[];
  parties: PartyMaster[];
  invoices: SalesInvoice[];
  salesOrders?: SalesOrder[];
  purchaseOrders?: PurchaseOrder[];
  purchaseInvoices?: PurchaseInvoice[];
  vouchers: Voucher[];
  debitCreditNotes?: DebitCreditNote[];
  stockAdjustments?: StockAdjustmentRecord[];
  godowns?: Godown[];
  itemBatches?: ItemBatch[];
  serialNumbers?: SerialNumberRecord[];
  stockTransfers?: StockTransfer[];
  bankStatements: BankStatementLine[];
  auditLogs: AuditLog[];
  auditTrail?: AuditLog[];
  auditVersions?: AuditVersionRecord[];
  deletedVault?: DeletedEntryVaultRecord[];
  securityPin: string | null;
  pinRequired: boolean;
  budgets?: CategoryBudget[];
  license?: LicenseInfo;
  usersList?: UserProfile[];
  userProfiles?: UserProfile[];
  employees?: Employee[];
  payrolls?: PayrollRecord[];
  activeUser?: UserProfile;
  companiesList?: CompanyDetails[];
  companiesStores?: { [companyId: string]: Partial<AppData> };
  mediaAttachments?: MediaAttachment[];
  softwareVersion?: string;
  standardLedgersSeeded?: boolean;
  gstPortalData?: GstPortalData;
  syncSchemaVersion?: number;
  bomRecipes?: BomRecipe[];
  productionBatches?: ProductionBatchRecord[];
  societySettings?: SocietySettings;
  societyWings?: SocietyWing[];
  societyUnits?: SocietyUnit[];
  societyMaintenanceHeads?: SocietyMaintenanceHead[];
  societyHeads?: SocietyMaintenanceHead[];
  societyBills?: SocietyMaintenanceBill[];
  societyReceipts?: SocietyReceipt[];
  societyNotices?: SocietyNotice[];
  societyComplaints?: SocietyComplaint[];
  schoolSettings?: SchoolSettings;
  schoolClasses?: SchoolClassSection[];
  schoolStudents?: SchoolStudent[];
  schoolFeeDemands?: SchoolFeeDemand[];
  schoolFeeReceipts?: SchoolFeeReceipt[];
  schoolCertificates?: SchoolCertificate[];
}

export interface SchoolSettings {
  instituteName: string;
  affiliationBoard?: string;
  affiliationNumber?: string;
  academicSession: string;
  principalName?: string;
  receiptPrefix: string;
  bonafidePrefix: string;
  tcPrefix: string;
  feeDueDay: number;
}

export interface SchoolClassSection {
  id: string;
  className: string;
  section: string;
  academicSession: string;
  monthlyTuitionFee: number;
  admissionFee: number;
  examFee: number;
  transportFee?: number;
  capacity?: number;
  classTeacher?: string;
  isDemoData?: boolean;
}

export type SchoolStudentStatus = 'ACTIVE' | 'ALUMNI' | 'TC_ISSUED';

export interface SchoolStudent {
  id: string;
  admissionNo: string;
  rollNo: string;
  studentName: string;
  parentName: string;
  motherName?: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  dob?: string;
  gender?: 'MALE' | 'FEMALE' | 'OTHER';
  classId: string;
  className: string;
  section: string;
  admissionDate: string;
  monthlyFeeOverride?: number;
  scholarshipDiscount?: number;
  transportOpted?: boolean;
  status: SchoolStudentStatus;
  tcIssuedDate?: string;
  tcNumber?: string;
  isDemoData?: boolean;
}

export interface SchoolFeeDemand {
  id: string;
  demandNo: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  classId: string;
  className: string;
  section: string;
  parentPhone: string;
  periodLabel: string; // e.g., "December 2026"
  issueDate: string;
  dueDate: string;
  tuitionFee: number;
  admissionFee: number;
  examFee: number;
  transportFee: number;
  discount: number;
  lateFine: number;
  totalAmount: number;
  paidAmount: number;
  status: 'UNPAID' | 'PARTIAL' | 'PAID';
  isDemoData?: boolean;
}

export interface SchoolFeeReceipt {
  id: string;
  receiptNo: string;
  demandId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  className: string;
  section: string;
  parentName: string;
  periodLabel: string;
  paymentDate: string;
  amount: number;
  paymentMode: 'CASH' | 'UPI' | 'BANK' | 'CHEQUE';
  referenceNo?: string;
  depositAccountId?: string;
  depositAccountName?: string;
  remarks?: string;
  linkedVoucherId?: string;
  isDemoData?: boolean;
}

export interface SchoolCertificate {
  id: string;
  certificateNo: string;
  type: 'BONAFIDE' | 'TC';
  studentId: string;
  studentName: string;
  parentName: string;
  motherName?: string;
  admissionNo: string;
  className: string;
  section: string;
  dob?: string;
  academicSession: string;
  issueDate: string;
  purpose?: string; // For Bonafide
  conduct?: string; // For TC
  reasonForLeaving?: string; // For TC
  lastAttendanceDate?: string; // For TC
  isPromoted?: boolean; // For TC
  remarks?: string;
  isDemoData?: boolean;
}

export interface MobileSummaryLowStockItem {
  id: string;
  name: string;
  currentStock: number;
  minStockLevel: number;
  unit: string;
}

export interface MobileSummaryPartyBalance {
  id: string;
  name: string;
  type: 'CUSTOMER' | 'VENDOR' | 'BOTH';
  phone?: string;
  balance: number;
  balanceType: 'RECEIVABLE' | 'PAYABLE' | 'SETTLED';
  lastTxDate?: string;
}

export interface MobileDailySummary {
  companyId: string;
  companyName: string;
  currency: string;
  fyLabel: string;
  syncSlot: DailySyncSlot | 'MANUAL';
  syncedAtMs: number;
  syncedAtIso: string;
  lastSyncedFormatted: string;
  updatedAtMs: number;
  updatedByDevice: string;
  salesTotalToday: number;
  salesTotalFy: number;
  purchasesTotalToday: number;
  purchasesTotalFy: number;
  cashBalance: number;
  bankBalance: number;
  receivablesTotal: number;
  payablesTotal: number;
  lowStockCount: number;
  lowStockItems: MobileSummaryLowStockItem[];
  partyBalances90d: MobileSummaryPartyBalance[];
}

export type CustomerNotificationCategory =
  | 'SYNC_DONE'
  | 'SYNC_SKIPPED_OFFLINE'
  | 'SCAN_EXPIRING_2H'
  | 'AMC_EXPIRY_REMINDER'
  | 'AMC_EXPIRED';

export interface CustomerNotificationItem {
  id: string;
  dedupeKey: string;
  category: CustomerNotificationCategory;
  title: string;
  titleHi?: string;
  message: string;
  messageHi?: string;
  createdAtMs: number;
  read: boolean;
  actionType?: 'SYNC_NOW' | 'OPEN_PURCHASE_SCAN' | 'OPEN_BANK_SCAN' | 'OPEN_RENEW_AMC';
  meta?: Record<string, string | number>;
}

export interface TempScanVaultRecord {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  source: 'PURCHASE_SCAN' | 'BANK_STATEMENT';
  createdAtMs: number;
  savedToLedgerAtMs?: number;
  expiresAtMs?: number;
}

