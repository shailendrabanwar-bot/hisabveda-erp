import {
  AppData,
  ItemMaster,
  PartyMaster,
  SalesInvoice,
  PurchaseInvoice,
  Voucher,
  ItemBatch,
  SerialNumberRecord,
  BomRecipe,
  ProductionBatchRecord,
  StockAdjustmentRecord,
  Godown,
  SocietySettings,
  SocietyWing,
  SocietyUnit,
  SocietyMaintenanceHead,
  SocietyMaintenanceBill,
  SocietyReceipt,
} from '../types';
import { AppConfiguration, applyIndustryPreset, IndustryPreset, loadAppConfig } from './appConfig';
import { ensureGodowns, resolveDefaultGodownId } from './inventoryBatches';
import {
  buildSocietySalesInvoiceFromBill,
  computeUnitMaintenanceCharges,
  createDefaultSocietyMaintenanceHeads,
  DEFAULT_SOCIETY_SETTINGS,
  ensureSocietyAccounts,
  getUnitPreviousArrears,
  recordSocietyMaintenanceReceipt,
  SOCIETY_ACCOUNT_IDS,
  syncUnitsWithParties,
} from './societyManagement';

export interface IndustryDemoPackage {
  preset: IndustryPreset;
  titleEn: string;
  titleHi: string;
  descriptionEn: string;
  descriptionHi: string;
  iconName: string;
  configOverrides: Partial<AppConfiguration>;
  items: ItemMaster[];
  parties: PartyMaster[];
  invoices: SalesInvoice[];
  purchaseInvoices: PurchaseInvoice[];
  vouchers: Voucher[];
  itemBatches?: ItemBatch[];
  serialNumbers?: SerialNumberRecord[];
  bomRecipes?: BomRecipe[];
  productionBatches?: ProductionBatchRecord[];
  godowns?: Godown[];
  societySettings?: SocietySettings;
  societyWings?: SocietyWing[];
  societyUnits?: SocietyUnit[];
  societyMaintenanceHeads?: SocietyMaintenanceHead[];
  societyBills?: SocietyMaintenanceBill[];
  societyReceipts?: SocietyReceipt[];
}

const ACC_BANK = { id: 'acc_bank', name: 'Bank Account', code: '1020' };
const ACC_CASH = { id: 'acc_cash', name: 'Cash in Hand', code: '1010' };
const ACC_DEBTORS = { id: 'acc_debtors', name: 'Sundry Debtors (Receivables)', code: '1100' };
const ACC_CREDITORS = { id: 'acc_creditors', name: 'Sundry Creditors (Payables)', code: '2010' };

function createBalancedVoucher(params: {
  id: string;
  voucherNumber: string;
  type: 'RECEIPT' | 'PAYMENT' | 'JOURNAL' | 'CONTRA';
  date: string;
  partyId?: string;
  partyName?: string;
  paymentMode: 'BANK_TRANSFER' | 'CASH' | 'UPI';
  bankAccountId?: string;
  amount: number;
  narration: string;
  debitAccount: { id: string; name: string; code: string };
  creditAccount: { id: string; name: string; code: string };
}): Voucher {
  return {
    id: params.id,
    voucherNumber: params.voucherNumber,
    type: params.type,
    date: params.date,
    partyId: params.partyId,
    partyName: params.partyName,
    paymentMode: params.paymentMode,
    bankAccountId: params.bankAccountId || (params.paymentMode === 'CASH' ? 'acc_cash' : 'acc_bank'),
    totalAmount: params.amount,
    narration: params.narration,
    entries: [
      {
        id: `${params.id}_dr`,
        accountId: params.debitAccount.id,
        accountName: params.debitAccount.name,
        accountCode: params.debitAccount.code,
        debit: params.amount,
        credit: 0,
        narration: params.narration,
      },
      {
        id: `${params.id}_cr`,
        accountId: params.creditAccount.id,
        accountName: params.creditAccount.name,
        accountCode: params.creditAccount.code,
        debit: 0,
        credit: params.amount,
        narration: params.narration,
      },
    ],
    isDemoData: true,
  } as Voucher;
}

export const ALL_INDUSTRY_DEMO_PACKAGES: Record<IndustryPreset, IndustryDemoPackage> = {
  JEWELLERY_SHOWROOM: {
    preset: 'JEWELLERY_SHOWROOM',
    titleEn: 'Jewellery & Gold/Silver Showroom',
    titleHi: 'ज्वेलरी और गोल्ड/सिल्वर शोरूम',
    descriptionEn: 'Gross/Net Wt, 22K/18K/925 purity, HUID Hallmark, Making Charges & 3% GST.',
    descriptionHi: 'ग्रॉस/नेट वजन, 22K/18K शुद्धता, HUID हॉलमार्क, मेकिंग चार्ज और 3% जीएसटी।',
    iconName: 'Gem',
    configOverrides: {
      industryPreset: 'JEWELLERY_SHOWROOM',
      enableJewelleryFields: true,
      enableBatchExpiry: false,
      enableSerialImei: false,
      enableSizeColorVariants: false,
      enableManufacturing: false,
      enableMrpAndWholesale: false,
      defaultUnit: 'GMS',
    },
    godowns: [
      { id: 'gdn_jewel_1', name: 'Main Vault & Showroom', code: 'VAULT-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: true, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_gold_chain',
        code: 'JWL-GC-01',
        name: '22K Solid Gold Interlocked Chain',
        description: '22K (916) Hallmark Gold Chain with Lobster Clasp',
        hsnSacCode: '7113',
        unit: 'GMS',
        category: 'Jewellery & Ornaments',
        purchasePrice: 110000,
        salesPrice: 125000,
        mrp: 128000,
        taxRate: 3,
        gstRate: 3,
        currentStock: 25,
        minStockLevel: 5,
        defaultGodownId: 'gdn_jewel_1',
        metalType: 'Gold',
        purity: '22K (916)',
        grossWeightGrams: 20.500,
        stoneWeightGrams: 0,
        netWeightGrams: 20.500,
        huidNumber: 'A1B2C3',
        defaultMakingCharge: 1500,
        defaultMakingChargeType: 'PER_GRAM',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_diam_ring',
        code: 'JWL-DR-02',
        name: '18K Solitaire Diamond Ring',
        description: '18K Gold Diamond Ring with GIA Certified Solitaire',
        hsnSacCode: '7113',
        unit: 'PCS',
        category: 'Jewellery & Ornaments',
        purchasePrice: 62000,
        salesPrice: 75000,
        mrp: 79000,
        taxRate: 3,
        gstRate: 3,
        currentStock: 12,
        minStockLevel: 3,
        defaultGodownId: 'gdn_jewel_1',
        metalType: 'Diamond',
        purity: '18K (750)',
        grossWeightGrams: 4.200,
        stoneWeightGrams: 0.500,
        netWeightGrams: 3.700,
        huidNumber: 'D9E8F7',
        defaultMakingCharge: 3500,
        defaultMakingChargeType: 'PERCENT',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_silver_anklet',
        code: 'JWL-SA-03',
        name: '925 Sterling Silver Designer Payal',
        description: '925 Hallmarked Silver Anklet Pair with Ghungroos',
        hsnSacCode: '7113',
        unit: 'GMS',
        category: 'Jewellery & Ornaments',
        purchasePrice: 3800,
        salesPrice: 4800,
        mrp: 5200,
        taxRate: 3,
        gstRate: 3,
        currentStock: 45,
        minStockLevel: 10,
        defaultGodownId: 'gdn_jewel_1',
        metalType: 'Silver',
        purity: '925 Silver',
        grossWeightGrams: 55.000,
        stoneWeightGrams: 0,
        netWeightGrams: 55.000,
        huidNumber: 'S5T4U3',
        defaultMakingCharge: 400,
        defaultMakingChargeType: 'PER_GRAM',
        isDemoData: true,
      } as any,
    ],
    parties: [
      {
        id: 'demo_party_supplier_rajesh',
        name: 'M/s Rajesh Jewellers Bullion Syndicate',
        gstin: '27AAAAA0000A1Z5',
        phone: '9822011223',
        email: 'rajesh.bullion@gmail.com',
        address: 'Zaveri Bazaar, Mumbai, MH',
        state: 'Maharashtra',
        stateCode: '27',
        openingBalance: 0,
        balanceType: 'CR',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_cust_sunita',
        name: 'Mrs. Sunita Ramesh Sharma',
        gstin: '',
        phone: '9890044556',
        email: 'sunita.sharma@yahoo.com',
        address: 'Andheri West, Mumbai, MH',
        state: 'Maharashtra',
        stateCode: '27',
        openingBalance: 0,
        balanceType: 'DR',
        isDemoData: true,
      } as any,
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_jwl_1',
        billNumber: 'PUR/2026/089',
        supplierInvoiceNo: 'RJ-BULL-089',
        date: '2026-04-02',
        dueDate: '2026-04-12',
        partyId: 'demo_party_supplier_rajesh',
        partyName: 'M/s Rajesh Jewellers Bullion Syndicate',
        partyGstin: '27AAAAA0000A1Z5',
        partyState: 'Maharashtra',
        supplierId: 'demo_party_supplier_rajesh',
        supplierName: 'M/s Rajesh Jewellers Bullion Syndicate',
        supplierGstin: '27AAAAA0000A1Z5',
        items: [
          {
            id: 'item_pur_jwl_1',
            itemId: 'demo_item_gold_chain',
            itemName: '22K Solid Gold Interlocked Chain',
            hsnSacCode: '7113',
            quantity: 10,
            unit: 'GMS',
            rate: 110000,
            price: 110000,
            discountPercent: 0,
            amount: 1100000,
            totalAmount: 1133000,
            taxRate: 3,
            taxAmount: 33000,
          }
        ],
        subtotal: 1100000,
        subTotal: 1100000,
        taxAmount: 33000,
        totalTax: 33000,
        cgstAmount: 16500,
        sgstAmount: 16500,
        igstAmount: 0,
        grandTotal: 1133000,
        totalAmount: 1133000,
        amountPaid: 500000,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_jwl_1',
        invoiceNumber: 'INV/2026-27/001',
        invoiceType: 'TAX_INVOICE',
        date: '2026-04-05',
        dueDate: '2026-04-15',
        partyId: 'demo_party_cust_sunita',
        partyName: 'Mrs. Sunita Ramesh Sharma',
        partyGstin: '',
        partyAddress: 'Andheri West, Mumbai, MH',
        partyState: 'Maharashtra',
        placeOfSupply: 'Maharashtra',
        items: [
          {
            id: 'item_inv_jwl_1',
            itemId: 'demo_item_gold_chain',
            itemName: '22K Solid Gold Interlocked Chain',
            hsnSacCode: '7113',
            quantity: 20.5,
            unit: 'GMS',
            rate: 125000,
            price: 125000,
            discountPercent: 0,
            amount: 1250000,
            totalAmount: 1319172.50,
            taxRate: 3,
            taxAmount: 38422.50,
            makingCharge: 30750,
          }
        ],
        subtotal: 1280750,
        subTotal: 1280750,
        taxAmount: 38422.50,
        totalTax: 38422.50,
        cgstAmount: 19211.25,
        sgstAmount: 19211.25,
        igstAmount: 0,
        grandTotal: 1319172.50,
        totalAmount: 1319172.50,
        amountPaid: 1319172.50,
        status: 'PAID',
        paymentMode: 'Bank Transfer',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_jwl_1',
        voucherNumber: 'RCT/JWL/2026/001',
        type: 'RECEIPT',
        date: '2026-04-05',
        partyId: 'demo_party_cust_sunita',
        partyName: 'Mrs. Sunita Ramesh Sharma',
        paymentMode: 'BANK_TRANSFER',
        amount: 1319172.50,
        narration: 'RTGS payment received from Mrs. Sunita Ramesh Sharma against Tax Invoice INV/2026-27/001',
        debitAccount: ACC_BANK,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_jwl_2',
        voucherNumber: 'PAY/JWL/2026/001',
        type: 'PAYMENT',
        date: '2026-04-02',
        partyId: 'demo_party_supplier_rajesh',
        partyName: 'M/s Rajesh Jewellers Bullion Syndicate',
        paymentMode: 'BANK_TRANSFER',
        amount: 500000,
        narration: 'RTGS advance payment to M/s Rajesh Jewellers Bullion Syndicate against Bill PUR/2026/089',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },

  MEDICAL_PHARMACY: {
    preset: 'MEDICAL_PHARMACY',
    titleEn: 'Medical / Pharmacy & Chemist',
    titleHi: 'मेडिकल / फार्मेसी और केमिस्ट',
    descriptionEn: 'FEFO batch/expiry tracking, salt composition, strip-to-loose conversion & Schedule H/H1 tags.',
    descriptionHi: 'FEFO बैच/एक्सपायरी ट्रैकिंग, सॉल्ट कंपोजिशन, स्ट्रिप-टू-लूज कन्वर्जन और शेड्यूल H/H1 टैग्स।',
    iconName: 'Activity',
    configOverrides: {
      industryPreset: 'MEDICAL_PHARMACY',
      enableBatchExpiry: true,
      maintainBatches: true,
      enableDoctorPatientFields: true,
      enableSerialImei: false,
      enableSizeColorVariants: false,
      enableManufacturing: false,
      defaultUnit: 'STRIP',
    },
    godowns: [
      { id: 'gdn_pharma_1', name: 'Main Dispensary & Cold Room', code: 'MED-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: true, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_dolo',
        code: 'MED-DOL-650',
        name: 'Dolo 650mg Tablet',
        description: 'Paracetamol 650mg Antipyretic Analgesic Strip',
        hsnSacCode: '3004',
        unit: 'STRIP',
        category: 'Medicines & Pharma',
        purchasePrice: 24.00,
        salesPrice: 35.00,
        mrp: 38.00,
        taxRate: 12,
        gstRate: 12,
        currentStock: 150,
        minStockLevel: 25,
        defaultGodownId: 'gdn_pharma_1',
        trackBatchExpiry: true,
        saltComposition: 'Paracetamol 650mg',
        packSize: '1x15 Strip',
        packUnitsCount: 15,
        drugScheduleTag: 'NORMAL',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_azith',
        code: 'MED-AZI-500',
        name: 'Azithromycin 500mg Antibiotic',
        description: 'Schedule H Broad-spectrum Antibiotic Tablet 5s',
        hsnSacCode: '3004',
        unit: 'STRIP',
        category: 'Medicines & Pharma',
        purchasePrice: 85.00,
        salesPrice: 120.00,
        mrp: 128.00,
        taxRate: 12,
        gstRate: 12,
        currentStock: 60,
        minStockLevel: 15,
        defaultGodownId: 'gdn_pharma_1',
        trackBatchExpiry: true,
        saltComposition: 'Azithromycin Dihydrate 500mg',
        packSize: '1x5 Strip',
        packUnitsCount: 5,
        drugScheduleTag: 'SCHEDULE_H',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_syrup',
        code: 'MED-SYR-100',
        name: 'Ascoril D+ Cough Syrup 100ml',
        description: 'Cough Relief Expectorant Syrup Bottle',
        hsnSacCode: '3004',
        unit: 'BTL',
        category: 'Medicines & Pharma',
        purchasePrice: 68.00,
        salesPrice: 95.00,
        mrp: 102.00,
        taxRate: 12,
        gstRate: 12,
        currentStock: 35,
        minStockLevel: 10,
        defaultGodownId: 'gdn_pharma_1',
        trackBatchExpiry: true,
        saltComposition: 'Dextromethorphan HBr + Chlorpheniramine Maleate',
        packSize: '100ml Bottle',
        packUnitsCount: 1,
        drugScheduleTag: 'NORMAL',
        isDemoData: true,
      } as any,
    ],
    itemBatches: [
      {
        id: 'demo_bat_dolo_1',
        itemId: 'demo_item_dolo',
        itemName: 'Dolo 650mg Tablet',
        godownId: 'gdn_pharma_1',
        godownName: 'Main Dispensary & Cold Room',
        batchNumber: 'DOL-2026B1',
        mfgDate: '2026-01-10',
        expiryDate: '2028-06-30',
        mrp: 38,
        purchaseRate: 24,
        salesRate: 35,
        initialQty: 150,
        availableQty: 150,
        status: 'ACTIVE',
        isDemoData: true,
      } as any,
      {
        id: 'demo_bat_near_exp',
        itemId: 'demo_item_syrup',
        itemName: 'Ascoril D+ Cough Syrup 100ml',
        godownId: 'gdn_pharma_1',
        godownName: 'Main Dispensary & Cold Room',
        batchNumber: 'EXP-NEAR-01',
        mfgDate: '2024-01-10',
        expiryDate: '2026-01-20',
        mrp: 102,
        purchaseRate: 68,
        salesRate: 95,
        initialQty: 20,
        availableQty: 15,
        status: 'NEAR_EXPIRY',
        isDemoData: true,
      } as any
    ],
    parties: [
      {
        id: 'demo_party_pharma_dist',
        name: 'Apex Pharma Distributors & Life Sciences',
        gstin: '27BBBBB1111B1Z2',
        phone: '9823044556',
        email: 'apex.pharma@gmail.com',
        address: 'Pharma Plaza, Pune, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_walkin_med',
        name: 'Walk-in Hospital Patient / OPD',
        gstin: '',
        phone: '9000011111',
        email: '',
        address: 'Local Area',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_med_1',
        billNumber: 'PUR/MED/2026/012',
        date: '2026-04-03',
        supplierId: 'demo_party_pharma_dist',
        supplierName: 'Apex Pharma Distributors & Life Sciences',
        supplierGstin: '27BBBBB1111B1Z2',
        items: [
          { itemId: 'demo_item_dolo', itemName: 'Dolo 650mg Tablet', hsnSacCode: '3004', quantity: 150, unit: 'STRIP', price: 24, amount: 3600, gstRate: 12 }
        ],
        subTotal: 3600,
        taxAmount: 432,
        totalAmount: 4032,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_med_1',
        invoiceNumber: 'INV/2026-27/002',
        date: '2026-04-04',
        partyId: 'demo_party_walkin_med',
        partyName: 'Walk-in Hospital Patient / OPD',
        partyGstin: '',
        items: [
          { itemId: 'demo_item_dolo', itemName: 'Dolo 650mg Tablet', hsnSacCode: '3004', quantity: 5, unit: 'STRIP', price: 35, amount: 175, gstRate: 12 }
        ],
        subTotal: 175,
        taxAmount: 21,
        totalAmount: 196,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_med_1',
        voucherNumber: 'RCT/MED/2026/001',
        type: 'RECEIPT',
        date: '2026-04-04',
        partyId: 'demo_party_walkin_med',
        partyName: 'Walk-in Hospital Patient / OPD',
        paymentMode: 'CASH',
        amount: 196,
        narration: 'Cash collected at dispensary counter for medicine bill INV/2026-27/002',
        debitAccount: ACC_CASH,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_med_2',
        voucherNumber: 'PAY/MED/2026/001',
        type: 'PAYMENT',
        date: '2026-04-03',
        partyId: 'demo_party_pharma_dist',
        partyName: 'Apex Pharma Distributors & Life Sciences',
        paymentMode: 'BANK_TRANSFER',
        amount: 4032,
        narration: 'NEFT payment against medicine stock bill PUR/MED/2026/012',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },

  GARMENTS_FOOTWEAR: {
    preset: 'GARMENTS_FOOTWEAR',
    titleEn: 'Garments, Textiles & Footwear',
    titleHi: 'गारमेंट्स, टेक्सटाइल्स और फुटवियर',
    descriptionEn: 'Size & Color variants matrix, barcode POS counter & article style management.',
    descriptionHi: 'साइज और कलर वेरिएंट मैट्रिक्स, बारकोड POS काउंटर और आर्टिकल स्टाइल प्रबंधन।',
    iconName: 'Shirt',
    configOverrides: {
      industryPreset: 'GARMENTS_FOOTWEAR',
      enableSizeColorVariants: true,
      enableBarcodePos: true,
      enableBatchExpiry: false,
      enableSerialImei: false,
      enableManufacturing: false,
      defaultUnit: 'PCS',
    },
    godowns: [
      { id: 'gdn_garment_1', name: 'Showroom & Fitting Lounge', code: 'GAR-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: true, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_shirt',
        code: 'GAR-SHIRT-01',
        name: 'Men 100% Cotton Formal Shirt',
        description: 'Full Sleeve Slim Fit Cotton Shirt (S/M/L/XL)',
        hsnSacCode: '6205',
        unit: 'PCS',
        category: 'Textiles & Garments',
        purchasePrice: 850,
        salesPrice: 1499,
        mrp: 1999,
        taxRate: 12,
        gstRate: 12,
        currentStock: 40,
        minStockLevel: 8,
        defaultGodownId: 'gdn_garment_1',
        articleStyleNo: 'ART-SH-202',
        variantSize: 'L',
        variantColor: 'Navy Blue',
        fabricMaterial: '100% Combed Cotton',
        barcode: '8901001001015',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_shoes',
        code: 'GAR-SHOES-02',
        name: 'Athletic Running Sports Shoes',
        description: 'Lightweight Breathable Mesh Sneakers for Men',
        hsnSacCode: '6403',
        unit: 'PAIR',
        category: 'Textiles & Garments',
        purchasePrice: 1200,
        salesPrice: 2299,
        mrp: 2999,
        taxRate: 12,
        gstRate: 12,
        currentStock: 25,
        minStockLevel: 5,
        defaultGodownId: 'gdn_garment_1',
        articleStyleNo: 'NK-RUN-90',
        variantSize: '9',
        variantColor: 'Jet Black',
        fabricMaterial: 'Mesh & Phylon Sole',
        barcode: '8901001001022',
        isDemoData: true,
      } as any,
    ],
    parties: [
      {
        id: 'demo_party_garment_sup',
        name: 'Apex Textile Mills & Garments Hub',
        gstin: '27CCCCC2222C1Z9',
        phone: '9822133445',
        email: 'apex.textile@gmail.com',
        address: 'Textile Market, Surat, GJ',
        state: 'Gujarat',
        stateCode: '24',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_garment_cust',
        name: 'Retail Walk-in Customer',
        gstin: '',
        phone: '9111122222',
        email: '',
        address: 'Local',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_garment_1',
        billNumber: 'PUR/GAR/2026/005',
        date: '2026-04-01',
        supplierId: 'demo_party_garment_sup',
        supplierName: 'Apex Textile Mills & Garments Hub',
        supplierGstin: '27CCCCC2222C1Z9',
        items: [
          { itemId: 'demo_item_shirt', itemName: 'Men 100% Cotton Formal Shirt', hsnSacCode: '6205', quantity: 40, unit: 'PCS', price: 850, amount: 34000, gstRate: 12 }
        ],
        subTotal: 34000,
        taxAmount: 4080,
        totalAmount: 38080,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_garment_1',
        invoiceNumber: 'INV/2026-27/003',
        date: '2026-04-06',
        partyId: 'demo_party_garment_cust',
        partyName: 'Retail Walk-in Customer',
        partyGstin: '',
        items: [
          { itemId: 'demo_item_shirt', itemName: 'Men 100% Cotton Formal Shirt', hsnSacCode: '6205', quantity: 1, unit: 'PCS', price: 1499, amount: 1499, gstRate: 12 }
        ],
        subTotal: 1499,
        taxAmount: 179.88,
        totalAmount: 1678.88,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_gar_1',
        voucherNumber: 'RCT/GAR/2026/001',
        type: 'RECEIPT',
        date: '2026-04-06',
        partyId: 'demo_party_garment_cust',
        partyName: 'Retail Walk-in Customer',
        paymentMode: 'UPI',
        amount: 1678.88,
        narration: 'UPI QR payment received at retail POS counter for INV/2026-27/003',
        debitAccount: ACC_BANK,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_gar_2',
        voucherNumber: 'PAY/GAR/2026/001',
        type: 'PAYMENT',
        date: '2026-04-01',
        partyId: 'demo_party_garment_sup',
        partyName: 'Apex Textile Mills & Garments Hub',
        paymentMode: 'BANK_TRANSFER',
        amount: 38080,
        narration: 'IMPS payment to Apex Textile Mills for Surat fabric lot PUR/GAR/2026/005',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },

  ELECTRONICS_MOBILE: {
    preset: 'ELECTRONICS_MOBILE',
    titleEn: 'Electronics, Mobile & Appliances',
    titleHi: 'इलेक्ट्रॉनिक्स, मोबाइल और एप्लायंसेज',
    descriptionEn: '15-digit IMEI / Serial number tracking, warranty period & POS barcode scanning.',
    descriptionHi: '15-अंकों का IMEI / सीरियल नंबर ट्रैकिंग, वारंटी अवधि और POS बारकोड स्कैनिंग।',
    iconName: 'Smartphone',
    configOverrides: {
      industryPreset: 'ELECTRONICS_MOBILE',
      enableSerialImei: true,
      enableBarcodePos: true,
      enableBatchExpiry: false,
      enableSizeColorVariants: false,
      enableManufacturing: false,
      defaultUnit: 'PCS',
    },
    godowns: [
      { id: 'gdn_elec_1', name: 'Main Electronics Showroom & Service Desk', code: 'ELC-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: true, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_smartphone',
        code: 'ELC-MOB-5G',
        name: 'Quantum 5G Flagship Smartphone 256GB',
        description: 'Octa-core 5G Phone with 12GB RAM & AMOLED Display',
        hsnSacCode: '8517',
        unit: 'PCS',
        category: 'Electronics & IT',
        purchasePrice: 42000,
        salesPrice: 54999,
        mrp: 59999,
        taxRate: 18,
        gstRate: 18,
        currentStock: 5,
        minStockLevel: 2,
        defaultGodownId: 'gdn_elec_1',
        brand: 'Quantum Mobile',
        modelVariant: '12GB/256GB Phantom Black',
        warrantyMonths: 12,
        trackSerialImei: true,
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_thermal_printer',
        code: 'ELC-PRN-3INCH',
        name: 'POS 80mm Thermal Receipt Printer USB+LAN',
        description: 'High-speed Auto-cutter POS Receipt Printer for Billing',
        hsnSacCode: '8471',
        unit: 'PCS',
        category: 'Electronics & IT',
        purchasePrice: 5200,
        salesPrice: 7500,
        mrp: 8500,
        taxRate: 18,
        gstRate: 18,
        currentStock: 8,
        minStockLevel: 2,
        defaultGodownId: 'gdn_elec_1',
        brand: 'TVS Electronics',
        modelVariant: 'RP320 Thermal',
        warrantyMonths: 12,
        trackSerialImei: true,
        isDemoData: true,
      } as any,
    ],
    serialNumbers: [
      { id: 'ser_demo_1', itemId: 'demo_item_smartphone', itemName: 'Quantum 5G Flagship Smartphone 256GB', imei1: '356789012345671', imei2: '356789012345672', godownId: 'gdn_elec_1', sourceType: 'OPENING_STOCK', warrantyMonths: 12, status: 'IN_STOCK', isDemoData: true } as any,
      { id: 'ser_demo_2', itemId: 'demo_item_smartphone', itemName: 'Quantum 5G Flagship Smartphone 256GB', imei1: '356789012345678', imei2: '356789012345679', godownId: 'gdn_elec_1', sourceType: 'OPENING_STOCK', warrantyMonths: 12, status: 'IN_STOCK', isDemoData: true } as any,
      { id: 'ser_demo_3', itemId: 'demo_item_smartphone', itemName: 'Quantum 5G Flagship Smartphone 256GB', imei1: '356789012345680', imei2: '356789012345681', godownId: 'gdn_elec_1', sourceType: 'OPENING_STOCK', warrantyMonths: 12, status: 'IN_STOCK', isDemoData: true } as any,
    ],
    parties: [
      {
        id: 'demo_party_redington',
        name: 'Redington India Tech Distribution Ltd',
        gstin: '27DDDDD3333D1Z8',
        phone: '9820055667',
        email: 'redington.tech@gmail.com',
        address: 'Bandra Kurla Complex, Mumbai, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_tech_buyer',
        name: 'Mr. Amitav Ghosh',
        gstin: '',
        phone: '9830011223',
        email: 'amitav.ghosh@gmail.com',
        address: 'Powai, Mumbai, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_elec_1',
        billNumber: 'PUR/ELC/2026/041',
        date: '2026-04-02',
        supplierId: 'demo_party_redington',
        supplierName: 'Redington India Tech Distribution Ltd',
        supplierGstin: '27DDDDD3333D1Z8',
        items: [
          { itemId: 'demo_item_smartphone', itemName: 'Quantum 5G Flagship Smartphone 256GB', hsnSacCode: '8517', quantity: 3, unit: 'PCS', price: 42000, amount: 126000, gstRate: 18 }
        ],
        subTotal: 126000,
        taxAmount: 22680,
        totalAmount: 148680,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_elec_1',
        invoiceNumber: 'INV/2026-27/004',
        date: '2026-04-06',
        partyId: 'demo_party_tech_buyer',
        partyName: 'Mr. Amitav Ghosh',
        partyGstin: '',
        items: [
          { itemId: 'demo_item_smartphone', itemName: 'Quantum 5G Flagship Smartphone 256GB', hsnSacCode: '8517', quantity: 1, unit: 'PCS', price: 54999, amount: 54999, gstRate: 18 }
        ],
        subTotal: 54999,
        taxAmount: 9899.82,
        totalAmount: 64898.82,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_elec_1',
        voucherNumber: 'RCT/ELC/2026/001',
        type: 'RECEIPT',
        date: '2026-04-06',
        partyId: 'demo_party_tech_buyer',
        partyName: 'Mr. Amitav Ghosh',
        paymentMode: 'UPI',
        amount: 64898.82,
        narration: 'Card swipe / POS settlement for 5G Smartphone INV/2026-27/004',
        debitAccount: ACC_BANK,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_elec_2',
        voucherNumber: 'PAY/ELC/2026/001',
        type: 'PAYMENT',
        date: '2026-04-02',
        partyId: 'demo_party_redington',
        partyName: 'Redington India Tech Distribution Ltd',
        paymentMode: 'BANK_TRANSFER',
        amount: 148680,
        narration: 'RTGS payment to Redington for IT stock bill PUR/ELC/2026/041',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },

  MANUFACTURING_PRODUCTION: {
    preset: 'MANUFACTURING_PRODUCTION',
    titleEn: 'Manufacturing & Production Unit',
    titleHi: 'मैन्युफैक्चरिंग और प्रोडक्शन यूनिट',
    descriptionEn: 'Bill of Materials (BOM), Raw-to-Finished conversion, labor/electricity batch costing & E-Way bills.',
    descriptionHi: 'बिल ऑफ मटेरियल्स (BOM), रॉ-टू-फिनिश कन्वर्जन, लेबर/बिजली बैच कॉस्टिंग और ई-वे बिल।',
    iconName: 'Factory',
    configOverrides: {
      industryPreset: 'MANUFACTURING_PRODUCTION',
      enableManufacturing: true,
      enableTransporterVehicleDetails: true,
      enableBatchExpiry: false,
      enableSerialImei: false,
      enableSizeColorVariants: false,
      defaultUnit: 'PCS',
    },
    godowns: [
      { id: 'gdn_mfg_store', name: 'Main Factory Raw Store', code: 'FAC-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: false, isActive: true },
      { id: 'gdn_mfg_fin', name: 'Finished Goods Bay', code: 'FAC-02', godownType: 'BRANCH', isDefault: false, isPosCounter: false, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_rm_wood',
        code: 'RM-WOOD-01',
        name: 'Teak Wood Planks (Grade A)',
        description: 'Seasoned Teak Wood Timber Planks for Furniture',
        hsnSacCode: '4407',
        unit: 'CFT',
        category: 'Raw Materials',
        purchasePrice: 500,
        salesPrice: 650,
        taxRate: 18,
        currentStock: 250,
        minStockLevel: 30,
        defaultGodownId: 'gdn_mfg_store',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_rm_varnish',
        code: 'RM-VAR-02',
        name: 'Polyurethane Wood Varnish',
        description: 'Glossy PU Wood Polish & Varnish',
        hsnSacCode: '3208',
        unit: 'LTR',
        category: 'Raw Materials',
        purchasePrice: 300,
        salesPrice: 400,
        taxRate: 18,
        currentStock: 60,
        minStockLevel: 10,
        defaultGodownId: 'gdn_mfg_store',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_fg_desk',
        code: 'FG-DESK-01',
        name: 'Executive Wooden Office Desk',
        description: 'Solid Teak Wood Executive Office Table with Drawers',
        hsnSacCode: '9403',
        unit: 'PCS',
        category: 'Finished Goods',
        purchasePrice: 8500,
        salesPrice: 16500,
        mrp: 18999,
        taxRate: 18,
        gstRate: 18,
        currentStock: 8,
        minStockLevel: 2,
        defaultGodownId: 'gdn_mfg_fin',
        isDemoData: true,
      } as any,
    ],
    bomRecipes: [
      {
        id: 'demo_bom_desk',
        name: 'Executive Wooden Desk - Standard Batch',
        finishedItemId: 'demo_item_fg_desk',
        finishedItemName: 'Executive Wooden Office Desk',
        outputQuantity: 1,
        unit: 'PCS',
        materials: [
          { itemId: 'demo_item_rm_wood', itemName: 'Teak Wood Planks (Grade A)', quantityPerUnit: 12, unit: 'CFT', wastePercentage: 5, unitCost: 500 },
          { itemId: 'demo_item_rm_varnish', itemName: 'Polyurethane Wood Varnish', quantityPerUnit: 2, unit: 'LTR', wastePercentage: 0, unitCost: 300 },
        ],
        laborCostPerUnit: 1200,
        electricityCostPerUnit: 300,
        packagingCostPerUnit: 400,
        overheadCostPerUnit: 100,
        notes: 'Standard manufacturing SOP with sanding and 3-coat PU finish.',
        isDemoData: true,
      } as any
    ],
    productionBatches: [
      {
        id: 'demo_batch_001',
        batchNumber: 'MFG-2026-001',
        recipeId: 'demo_bom_desk',
        finishedItemId: 'demo_item_fg_desk',
        finishedItemName: 'Executive Wooden Office Desk',
        producedQuantity: 5,
        unit: 'PCS',
        godownId: 'gdn_mfg_fin',
        godownName: 'Finished Goods Bay',
        date: '2026-04-03',
        rawMaterialCost: 32100,
        additionalCost: 10000,
        totalProductionCost: 42100,
        unitCost: 8420,
        status: 'COMPLETED',
        notes: 'Batch production executed successfully.',
        consumedMaterials: [
          { itemId: 'demo_item_rm_wood', itemName: 'Teak Wood Planks (Grade A)', consumedQty: 63, unit: 'CFT', rate: 500, amount: 31500 },
          { itemId: 'demo_item_rm_varnish', itemName: 'Polyurethane Wood Varnish', consumedQty: 10, unit: 'LTR', rate: 300, amount: 600 },
        ],
        isDemoData: true,
      } as any
    ],
    parties: [
      {
        id: 'demo_party_timber_sup',
        name: 'Central Timber & Plywood Corporation',
        gstin: '27EEEEE4444E1Z7',
        phone: '9820011223',
        email: 'central.timber@gmail.com',
        address: 'Timber Market, Nagpur, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_corp_buyer',
        name: 'Apex Infotech Solutions Corporate Office',
        gstin: '27AAAAA5555A1Z1',
        phone: '9890088999',
        email: 'procurement@apexinfotech.com',
        address: 'Hinjawadi IT Park, Pune, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_mfg_1',
        billNumber: 'PUR/TIMBER/2026/08',
        date: '2026-04-01',
        supplierId: 'demo_party_timber_sup',
        supplierName: 'Central Timber & Plywood Corporation',
        supplierGstin: '27EEEEE4444E1Z7',
        items: [
          { itemId: 'demo_item_rm_wood', itemName: 'Teak Wood Planks (Grade A)', hsnSacCode: '4407', quantity: 250, unit: 'CFT', price: 500, amount: 125000, gstRate: 18 }
        ],
        subTotal: 125000,
        taxAmount: 22500,
        totalAmount: 147500,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_mfg_1',
        invoiceNumber: 'INV/2026-27/005',
        date: '2026-04-06',
        partyId: 'demo_party_corp_buyer',
        partyName: 'Apex Infotech Solutions Corporate Office',
        partyGstin: '27AAAAA5555A1Z1',
        items: [
          { itemId: 'demo_item_fg_desk', itemName: 'Executive Wooden Office Desk', hsnSacCode: '9403', quantity: 3, unit: 'PCS', price: 16500, amount: 49500, gstRate: 18 }
        ],
        subTotal: 49500,
        taxAmount: 8910,
        totalAmount: 58410,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_mfg_1',
        voucherNumber: 'RCT/MFG/2026/001',
        type: 'RECEIPT',
        date: '2026-04-06',
        partyId: 'demo_party_corp_buyer',
        partyName: 'Apex Infotech Solutions Corporate Office',
        paymentMode: 'BANK_TRANSFER',
        amount: 58410,
        narration: 'NEFT received from Apex Infotech against Finished Goods Invoice INV/2026-27/005',
        debitAccount: ACC_BANK,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_mfg_2',
        voucherNumber: 'PAY/MFG/2026/001',
        type: 'PAYMENT',
        date: '2026-04-01',
        partyId: 'demo_party_timber_sup',
        partyName: 'Central Timber & Plywood Corporation',
        paymentMode: 'BANK_TRANSFER',
        amount: 147500,
        narration: 'RTGS payment against Timber raw material invoice PUR/TIMBER/2026/08',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },

  GENERAL_RETAIL: {
    preset: 'GENERAL_RETAIL',
    titleEn: 'Kirana, General Retail & Supermarket',
    titleHi: 'किराना, जनरल रिटेल और सुपरमार्केट',
    descriptionEn: 'Barcode POS counter, MRP & wholesale pricing tiers, FMCG groceries with GST slabs.',
    descriptionHi: 'बारकोड POS काउंटर, MRP और थोक मूल्य टियर्स, GST स्लैब के साथ FMCG किराना सामान।',
    iconName: 'ShoppingBag',
    configOverrides: {
      industryPreset: 'GENERAL_RETAIL',
      enableBarcodePos: true,
      enableMrpAndWholesale: true,
      enableBatchExpiry: true,
      enableSerialImei: false,
      enableSizeColorVariants: false,
      defaultUnit: 'PCS',
    },
    godowns: [
      { id: 'gdn_retail_1', name: 'Supermarket Floor & Counter 1', code: 'RET-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: true, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_atta',
        code: 'RET-ATTA-10',
        name: 'Shuddh Chakki Fresh Atta 10kg',
        description: '100% MP Sharbati Wheat Flour Pack',
        hsnSacCode: '1101',
        unit: 'BAG',
        category: 'FMCG Groceries',
        purchasePrice: 360,
        salesPrice: 420,
        mrp: 450,
        taxRate: 5,
        gstRate: 5,
        currentStock: 80,
        minStockLevel: 15,
        defaultGodownId: 'gdn_retail_1',
        barcode: '8901055010011',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_oil',
        code: 'RET-OIL-1L',
        name: 'Fortune Refined Sunflower Oil 1L Pouch',
        description: 'Light & Healthy Cooking Oil 1 Litre',
        hsnSacCode: '1512',
        unit: 'Ltr',
        category: 'FMCG Groceries',
        purchasePrice: 125,
        salesPrice: 145,
        mrp: 155,
        taxRate: 5,
        gstRate: 5,
        currentStock: 120,
        minStockLevel: 20,
        defaultGodownId: 'gdn_retail_1',
        barcode: '8901055010028',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_tea',
        code: 'RET-TEA-500',
        name: 'Tata Tea Gold Leaf 500g Carton',
        description: 'Rich Aroma Long Leaf Tea Blend',
        hsnSacCode: '0902',
        unit: 'PKT',
        category: 'FMCG Groceries',
        purchasePrice: 265,
        salesPrice: 310,
        mrp: 330,
        taxRate: 5,
        gstRate: 5,
        currentStock: 60,
        minStockLevel: 10,
        defaultGodownId: 'gdn_retail_1',
        barcode: '8901055010035',
        isDemoData: true,
      } as any,
    ],
    parties: [
      {
        id: 'demo_party_fmcg_sup',
        name: 'Sahyadri FMCG Super Distributors',
        gstin: '27FFFFF5555F1Z6',
        phone: '9822344556',
        email: 'sahyadri.fmcg@gmail.com',
        address: 'APMC Market, Vashi, Navi Mumbai, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_retail_walkin',
        name: 'Supermarket Daily Walk-in Customer',
        gstin: '',
        phone: '9000022222',
        email: '',
        address: 'Local',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_ret_1',
        billNumber: 'PUR/RET/2026/015',
        date: '2026-04-02',
        supplierId: 'demo_party_fmcg_sup',
        supplierName: 'Sahyadri FMCG Super Distributors',
        supplierGstin: '27FFFFF5555F1Z6',
        items: [
          { itemId: 'demo_item_atta', itemName: 'Shuddh Chakki Fresh Atta 10kg', hsnSacCode: '1101', quantity: 80, unit: 'BAG', price: 360, amount: 28800, gstRate: 5 }
        ],
        subTotal: 28800,
        taxAmount: 1440,
        totalAmount: 30240,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_ret_1',
        invoiceNumber: 'INV/2026-27/006',
        date: '2026-04-06',
        partyId: 'demo_party_retail_walkin',
        partyName: 'Supermarket Daily Walk-in Customer',
        partyGstin: '',
        items: [
          { itemId: 'demo_item_oil', itemName: 'Fortune Refined Sunflower Oil 1L Pouch', hsnSacCode: '1512', quantity: 2, unit: 'Ltr', price: 145, amount: 290, gstRate: 5 }
        ],
        subTotal: 290,
        taxAmount: 14.50,
        totalAmount: 304.50,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_ret_1',
        voucherNumber: 'RCT/RET/2026/001',
        type: 'RECEIPT',
        date: '2026-04-06',
        partyId: 'demo_party_retail_walkin',
        partyName: 'Supermarket Daily Walk-in Customer',
        paymentMode: 'CASH',
        amount: 304.50,
        narration: 'Cash collected at POS billing counter for INV/2026-27/006',
        debitAccount: ACC_CASH,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_ret_2',
        voucherNumber: 'PAY/RET/2026/001',
        type: 'PAYMENT',
        date: '2026-04-02',
        partyId: 'demo_party_fmcg_sup',
        partyName: 'Sahyadri FMCG Super Distributors',
        paymentMode: 'BANK_TRANSFER',
        amount: 30240,
        narration: 'Cheque/NEFT clearing to Sahyadri FMCG against grocery bill PUR/RET/2026/015',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },

  WHOLESALE_DISTRIBUTOR: {
    preset: 'WHOLESALE_DISTRIBUTOR',
    titleEn: 'Wholesale Distributor & Trading',
    titleHi: 'थोक वितरक और ट्रेडिंग',
    descriptionEn: 'Multi-godown warehouse management, B2B wholesale pricing, E-Way bills & transport details.',
    descriptionHi: 'मल्टी-गोदाम वेयरहाउस प्रबंधन, B2B थोक मूल्य निर्धारण, ई-वे बिल और ट्रांसपोर्ट विवरण।',
    iconName: 'Truck',
    configOverrides: {
      industryPreset: 'WHOLESALE_DISTRIBUTOR',
      enableMrpAndWholesale: true,
      enableMultiGodown: true,
      enableTransporterVehicleDetails: true,
      enableBarcodePos: false,
      enableBatchExpiry: false,
      enableSerialImei: false,
      enableSizeColorVariants: false,
      defaultUnit: 'PCS',
    },
    godowns: [
      { id: 'gdn_wh_main', name: 'Central Distribution Warehouse', code: 'WH-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: false, isActive: true },
      { id: 'gdn_wh_rack', name: 'Rack A - Sanitary & Hardware', code: 'WH-02', godownType: 'BRANCH', isDefault: false, isPosCounter: false, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_pvc_pipe',
        code: 'TRD-PVC-4INCH',
        name: 'Supreme 4-inch Heavy Duty PVC Pipe (6m)',
        description: 'Agricultural & Drainage UPVC/PVC Pressure Pipe',
        hsnSacCode: '3917',
        unit: 'PCS',
        category: 'Hardware & Sanitary',
        purchasePrice: 950,
        salesPrice: 1200,
        wholesalePrice: 1080,
        taxRate: 18,
        gstRate: 18,
        currentStock: 150,
        minStockLevel: 25,
        defaultGodownId: 'gdn_wh_main',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_led_bulb',
        code: 'TRD-LED-10W',
        name: 'Havells 10W B22 LED Bulb Box (Pack of 10)',
        description: 'Energy Saving Cool Day Light LED Bulbs',
        hsnSacCode: '8539',
        unit: 'BOX',
        category: 'Electricals & Power',
        purchasePrice: 1350,
        salesPrice: 1800,
        wholesalePrice: 1550,
        taxRate: 18,
        gstRate: 18,
        currentStock: 90,
        minStockLevel: 15,
        defaultGodownId: 'gdn_wh_rack',
        isDemoData: true,
      } as any,
    ],
    parties: [
      {
        id: 'demo_party_supreme_ind',
        name: 'Supreme Industrial Polymers Pvt Ltd',
        gstin: '27GGGGG6666G1Z5',
        phone: '9820077889',
        email: 'supreme.ind@gmail.com',
        address: 'MIDC Industrial Area, Nashik, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_dealer_partner',
        name: 'Shree Balaji Hardware & Electricals Dealer',
        gstin: '27HHHHH7777H1Z4',
        phone: '9890022334',
        email: 'balaji.hardware@gmail.com',
        address: 'Main Market, Kolhapur, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_wh_1',
        billNumber: 'PUR/WHOLE/2026/09',
        date: '2026-04-02',
        supplierId: 'demo_party_supreme_ind',
        supplierName: 'Supreme Industrial Polymers Pvt Ltd',
        supplierGstin: '27GGGGG6666G1Z5',
        items: [
          { itemId: 'demo_item_pvc_pipe', itemName: 'Supreme 4-inch Heavy Duty PVC Pipe (6m)', hsnSacCode: '3917', quantity: 150, unit: 'PCS', price: 950, amount: 142500, gstRate: 18 }
        ],
        subTotal: 142500,
        taxAmount: 25650,
        totalAmount: 168150,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_wh_1',
        invoiceNumber: 'INV/2026-27/007',
        date: '2026-04-06',
        partyId: 'demo_party_dealer_partner',
        partyName: 'Shree Balaji Hardware & Electricals Dealer',
        partyGstin: '27HHHHH7777H1Z4',
        items: [
          { itemId: 'demo_item_pvc_pipe', itemName: 'Supreme 4-inch Heavy Duty PVC Pipe (6m)', hsnSacCode: '3917', quantity: 30, unit: 'PCS', price: 1080, amount: 32400, gstRate: 18 }
        ],
        subTotal: 32400,
        taxAmount: 5832,
        totalAmount: 38232,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_wh_1',
        voucherNumber: 'RCT/WH/2026/001',
        type: 'RECEIPT',
        date: '2026-04-06',
        partyId: 'demo_party_dealer_partner',
        partyName: 'Shree Balaji Hardware & Electricals Dealer',
        paymentMode: 'BANK_TRANSFER',
        amount: 38232,
        narration: 'RTGS clearance against B2B wholesale invoice INV/2026-27/007',
        debitAccount: ACC_BANK,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_wh_2',
        voucherNumber: 'PAY/WH/2026/001',
        type: 'PAYMENT',
        date: '2026-04-02',
        partyId: 'demo_party_supreme_ind',
        partyName: 'Supreme Industrial Polymers Pvt Ltd',
        paymentMode: 'BANK_TRANSFER',
        amount: 168150,
        narration: 'RTGS payment for PVC Pipe wholesale consignment PUR/WHOLE/2026/09',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },

  RESTAURANT_CAFE: {
    preset: 'RESTAURANT_CAFE',
    titleEn: 'Restaurant, Cafe & Bakery (F&B)',
    titleHi: 'रेस्टोरेंट, कैफे और बेकरी (F&B)',
    descriptionEn: 'Restaurant KOT POS counter, table ordering, recipe costing & 5% GST food service.',
    descriptionHi: 'रेस्टोरेंट KOT POS काउंटर, टेबल ऑर्डरिंग, रेसिपी कॉस्टिंग और 5% जीएसटी फूड सर्विस।',
    iconName: 'UtensilsCrossed',
    configOverrides: {
      industryPreset: 'RESTAURANT_CAFE',
      enableRestaurantKotPos: true,
      enableManufacturing: true,
      enableBatchExpiry: true,
      enableSerialImei: false,
      enableSizeColorVariants: false,
      defaultUnit: 'PLATE',
    },
    godowns: [
      { id: 'gdn_rest_kitchen', name: 'Main Kitchen & Bar', code: 'KITCHEN-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: true, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_paneer_tikka',
        code: 'FB-PT-01',
        name: 'Tandoori Paneer Tikka Masala',
        description: 'Spicy Chargrilled Cottage Cheese with Bell Peppers',
        hsnSacCode: '996331',
        unit: 'PLATE',
        category: 'Restaurant Menu',
        purchasePrice: 120,
        salesPrice: 340,
        taxRate: 5,
        gstRate: 5,
        currentStock: 50,
        minStockLevel: 10,
        defaultGodownId: 'gdn_rest_kitchen',
        foodType: 'VEG',
        defaultPortion: 'Full',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_cold_coffee',
        code: 'FB-CC-02',
        name: 'Classic Chilled Cold Coffee with Ice Cream',
        description: 'Blended Espresso with Vanilla Ice Cream scoop',
        hsnSacCode: '2202',
        unit: 'GLASS',
        category: 'Cafe Beverages',
        purchasePrice: 40,
        salesPrice: 160,
        taxRate: 18,
        gstRate: 18,
        currentStock: 100,
        minStockLevel: 20,
        defaultGodownId: 'gdn_rest_kitchen',
        foodType: 'VEG',
        defaultPortion: 'Regular',
        isDemoData: true,
      } as any,
    ],
    parties: [
      {
        id: 'demo_party_dairy_farm',
        name: 'Gokul Fresh Dairy & Vegetable Farm',
        gstin: '27IIIII8888I1Z3',
        phone: '9820099001',
        email: 'gokul.dairy@gmail.com',
        address: 'Local Farm Fresh Hub, Pune, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_dine_guest',
        name: 'Dine-in Restaurant Guest',
        gstin: '',
        phone: '9000033333',
        email: '',
        address: 'Table #4',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_rest_1',
        billNumber: 'PUR/FB/2026/022',
        date: '2026-04-03',
        supplierId: 'demo_party_dairy_farm',
        supplierName: 'Gokul Fresh Dairy & Vegetable Farm',
        supplierGstin: '27IIIII8888I1Z3',
        items: [
          { itemId: 'demo_item_paneer_tikka', itemName: 'Tandoori Paneer Tikka Masala', hsnSacCode: '996331', quantity: 50, unit: 'PLATE', price: 120, amount: 6000, gstRate: 5 }
        ],
        subTotal: 6000,
        taxAmount: 300,
        totalAmount: 6300,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_rest_1',
        invoiceNumber: 'KOT/2026-27/001',
        date: '2026-04-06',
        partyId: 'demo_party_dine_guest',
        partyName: 'Dine-in Restaurant Guest (Table #4)',
        partyGstin: '',
        items: [
          { itemId: 'demo_item_paneer_tikka', itemName: 'Tandoori Paneer Tikka Masala', hsnSacCode: '996331', quantity: 1, unit: 'PLATE', price: 340, amount: 340, gstRate: 5 },
          { itemId: 'demo_item_cold_coffee', itemName: 'Classic Chilled Cold Coffee with Ice Cream', hsnSacCode: '2202', quantity: 2, unit: 'GLASS', price: 160, amount: 320, gstRate: 18 }
        ],
        subTotal: 660,
        taxAmount: 74.60,
        totalAmount: 734.60,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_rest_1',
        voucherNumber: 'RCT/REST/2026/001',
        type: 'RECEIPT',
        date: '2026-04-06',
        partyId: 'demo_party_dine_guest',
        partyName: 'Dine-in Restaurant Guest (Table #4)',
        paymentMode: 'UPI',
        amount: 734.60,
        narration: 'UPI settlement for Restaurant KOT bill KOT/2026-27/001',
        debitAccount: ACC_BANK,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_rest_2',
        voucherNumber: 'PAY/REST/2026/001',
        type: 'PAYMENT',
        date: '2026-04-03',
        partyId: 'demo_party_dairy_farm',
        partyName: 'Gokul Fresh Dairy & Vegetable Farm',
        paymentMode: 'CASH',
        amount: 6300,
        narration: 'Cash paid for farm fresh paneer & dairy supply PUR/FB/2026/022',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_CASH,
      }),
    ]
  },

  HOTEL_RESORT: {
    preset: 'HOTEL_RESORT',
    titleEn: 'Hotel, Resort & Lodge',
    titleHi: 'होटल, रिज़ॉर्ट और लॉज',
    descriptionEn: 'Room booking check-in/checkout, restaurant KOT service bills & 12% GST accommodation.',
    descriptionHi: 'रूम बुकिंग चेक-इन/चेकआउट, रेस्टोरेंट KOT सर्विस बिल और 12% जीएसटी अकोमोडेशन।',
    iconName: 'Building2',
    configOverrides: {
      industryPreset: 'HOTEL_RESORT',
      enableHotelRoomBooking: true,
      enableRestaurantKotPos: true,
      enableBatchExpiry: false,
      enableSerialImei: false,
      enableSizeColorVariants: false,
      defaultUnit: 'NIGHT',
    },
    godowns: [
      { id: 'gdn_hotel_desk', name: 'Front Desk & Reception', code: 'HOTEL-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: true, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_deluxe_room',
        code: 'HOTEL-ROOM-DLX',
        name: 'Deluxe AC Room per Night Stay',
        description: 'King Size Bed with Balcony View & Breakfast Included',
        hsnSacCode: '996311',
        unit: 'NIGHT',
        category: 'Hotel Accommodation',
        purchasePrice: 1200,
        salesPrice: 3500,
        taxRate: 12,
        gstRate: 12,
        currentStock: 15,
        minStockLevel: 2,
        defaultGodownId: 'gdn_hotel_desk',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_exec_suite',
        code: 'HOTEL-ROOM-STE',
        name: 'Executive Suite Room per Night Stay',
        description: 'Luxurious 2-Room Suite with Jacuzzi & Lounge Access',
        hsnSacCode: '996311',
        unit: 'NIGHT',
        category: 'Hotel Accommodation',
        purchasePrice: 2400,
        salesPrice: 6500,
        taxRate: 12,
        gstRate: 12,
        currentStock: 5,
        minStockLevel: 1,
        defaultGodownId: 'gdn_hotel_desk',
        isDemoData: true,
      } as any,
    ],
    parties: [
      {
        id: 'demo_party_hotel_laundry_sup',
        name: 'Sparkle Hospitality Linen & Amenities',
        gstin: '27KKKKK1111K1Z2',
        phone: '9820011998',
        email: 'sparkle.linen@gmail.com',
        address: 'Hospitality Plaza, Mumbai, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_hotel_guest',
        name: 'Dr. Vikramaditya Roy',
        gstin: '',
        phone: '9820044332',
        email: 'vikram.roy@gmail.com',
        address: 'Bangalore, KA',
        state: 'Karnataka',
        stateCode: '29',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_hotel_1',
        billNumber: 'PUR/HTL/2026/003',
        date: '2026-04-02',
        supplierId: 'demo_party_hotel_laundry_sup',
        supplierName: 'Sparkle Hospitality Linen & Amenities',
        supplierGstin: '27KKKKK1111K1Z2',
        items: [
          { itemId: 'demo_item_deluxe_room', itemName: 'Linen & Toiletries Service Supplies', hsnSacCode: '996311', quantity: 1, unit: 'SET', price: 2400, amount: 2400, gstRate: 12 }
        ],
        subTotal: 2400,
        taxAmount: 288,
        totalAmount: 2688,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_hotel_1',
        invoiceNumber: 'HOTEL/2026-27/001',
        date: '2026-04-06',
        partyId: 'demo_party_hotel_guest',
        partyName: 'Dr. Vikramaditya Roy',
        partyGstin: '',
        items: [
          { itemId: 'demo_item_deluxe_room', itemName: 'Deluxe AC Room per Night Stay', hsnSacCode: '996311', quantity: 2, unit: 'NIGHT', price: 3500, amount: 7000, gstRate: 12 }
        ],
        subTotal: 7000,
        taxAmount: 840,
        totalAmount: 7840,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_hotel_1',
        voucherNumber: 'RCT/HTL/2026/001',
        type: 'RECEIPT',
        date: '2026-04-06',
        partyId: 'demo_party_hotel_guest',
        partyName: 'Dr. Vikramaditya Roy',
        paymentMode: 'BANK_TRANSFER',
        amount: 7840,
        narration: 'Online payment received for Deluxe AC Room stay HOTEL/2026-27/001',
        debitAccount: ACC_BANK,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_hotel_2',
        voucherNumber: 'PAY/HTL/2026/001',
        type: 'PAYMENT',
        date: '2026-04-02',
        partyId: 'demo_party_hotel_laundry_sup',
        partyName: 'Sparkle Hospitality Linen & Amenities',
        paymentMode: 'BANK_TRANSFER',
        amount: 2688,
        narration: 'Bank transfer for hotel guest amenities bill PUR/HTL/2026/003',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },

  SCHOOL_COACHING: {
    preset: 'SCHOOL_COACHING',
    titleEn: 'School, College & Coaching Institute',
    titleHi: 'स्कूल, कॉलेज और कोचिंग संस्थान',
    descriptionEn: 'Tuition fees, admission fee receipts, student records & exempt educational services.',
    descriptionHi: 'ट्यूशन फीस, एडमिशन फीस रसीदें, छात्र रिकॉर्ड और छूट प्राप्त शैक्षणिक सेवाएं।',
    iconName: 'GraduationCap',
    configOverrides: {
      industryPreset: 'SCHOOL_COACHING',
      enableCustomerPortalModule: true,
      enablePayrollAttendance: true,
      enableBatchExpiry: false,
      enableSerialImei: false,
      defaultUnit: 'MONTH',
    },
    godowns: [
      { id: 'gdn_school_office', name: 'School Accounts Office', code: 'SCH-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: false, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_tuition_fee',
        code: 'EDU-FEE-TUITION',
        name: 'Monthly Tuition & Academic Fee (Grade 10)',
        description: 'Comprehensive Monthly Instruction Fee',
        hsnSacCode: '9992',
        unit: 'MONTH',
        category: 'Educational Fees',
        purchasePrice: 0,
        salesPrice: 3500,
        taxRate: 0,
        gstRate: 0,
        currentStock: 500,
        minStockLevel: 0,
        defaultGodownId: 'gdn_school_office',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_admission_fee',
        code: 'EDU-FEE-ADM',
        name: 'Annual Admission & Registration Fee',
        description: 'One-time Annual Enrolment & Infrastructure Fee',
        hsnSacCode: '9992',
        unit: 'STUDENT',
        category: 'Educational Fees',
        purchasePrice: 0,
        salesPrice: 12000,
        taxRate: 0,
        gstRate: 0,
        currentStock: 200,
        minStockLevel: 0,
        defaultGodownId: 'gdn_school_office',
        isDemoData: true,
      } as any,
    ],
    parties: [
      {
        id: 'demo_party_edu_stationery_sup',
        name: 'Vidya Academic Books & Lab Supplies',
        gstin: '27LLLLL2222L1Z4',
        phone: '9820033441',
        email: 'vidya.books@gmail.com',
        address: 'Appa Balwant Chowk, Pune, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_student_parent',
        name: 'Mr. & Mrs. Kulkarni (Parent of Aarav Kulkarni)',
        gstin: '',
        phone: '9820012345',
        email: 'kulkarni.parent@gmail.com',
        address: 'Shivaji Nagar, Pune, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_edu_1',
        billNumber: 'PUR/EDU/2026/007',
        date: '2026-04-01',
        supplierId: 'demo_party_edu_stationery_sup',
        supplierName: 'Vidya Academic Books & Lab Supplies',
        supplierGstin: '27LLLLL2222L1Z4',
        items: [
          { itemId: 'demo_item_tuition_fee', itemName: 'Class 10 CBSE Curriculum Workbooks Lot', hsnSacCode: '4901', quantity: 1, unit: 'LOT', price: 2100, amount: 2100, gstRate: 0 }
        ],
        subTotal: 2100,
        taxAmount: 0,
        totalAmount: 2100,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_edu_1',
        invoiceNumber: 'FEE/2026-27/001',
        date: '2026-04-05',
        partyId: 'demo_party_student_parent',
        partyName: 'Mr. & Mrs. Kulkarni (Parent of Aarav Kulkarni)',
        partyGstin: '',
        items: [
          { itemId: 'demo_item_tuition_fee', itemName: 'Monthly Tuition & Academic Fee (Grade 10)', hsnSacCode: '9992', quantity: 1, unit: 'MONTH', price: 3500, amount: 3500, gstRate: 0 }
        ],
        subTotal: 3500,
        taxAmount: 0,
        totalAmount: 3500,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_edu_1',
        voucherNumber: 'RCT/EDU/2026/001',
        type: 'RECEIPT',
        date: '2026-04-05',
        partyId: 'demo_party_student_parent',
        partyName: 'Mr. & Mrs. Kulkarni (Parent of Aarav Kulkarni)',
        paymentMode: 'UPI',
        amount: 3500,
        narration: 'UPI fee payment for Monthly Tuition (Grade 10) receipt FEE/2026-27/001',
        debitAccount: ACC_BANK,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_edu_2',
        voucherNumber: 'PAY/EDU/2026/001',
        type: 'PAYMENT',
        date: '2026-04-01',
        partyId: 'demo_party_edu_stationery_sup',
        partyName: 'Vidya Academic Books & Lab Supplies',
        paymentMode: 'BANK_TRANSFER',
        amount: 2100,
        narration: 'Payment for examination workbooks PUR/EDU/2026/007',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },

  SERVICE_AGENCY: {
    preset: 'SERVICE_AGENCY',
    titleEn: 'Service Agency, CA, Consultant & Freelancer',
    titleHi: 'सर्विस एजेंसी, CA, कंसलटेंट और फ्रीलांसर',
    descriptionEn: 'Accounts-Only service billing mode, retainer invoices, SAC 9983 professional fees & receipts.',
    descriptionHi: 'अकाउंट्स-ओनली सर्विस बिलिंग मोड, रिटेनर इनवॉइस, SAC 9983 प्रोफेशनल फीस और रसीदें।',
    iconName: 'Briefcase',
    configOverrides: {
      industryPreset: 'SERVICE_AGENCY',
      accountingWithoutInventory: true,
      enableTaxCompliance: true,
      enableBatchExpiry: false,
      enableSerialImei: false,
      enableSizeColorVariants: false,
      defaultUnit: 'SERVICE',
    },
    godowns: [
      { id: 'gdn_service_desk', name: 'Consulting Office Desk', code: 'SRV-01', godownType: 'MAIN_WAREHOUSE', isDefault: true, isPosCounter: false, isActive: true }
    ],
    items: [
      {
        id: 'demo_item_gst_filing',
        code: 'SRV-CA-GST',
        name: 'Monthly GST Retainer & Tax Filing Service',
        description: 'GSTR-1, GSTR-3B Filing & Reconciliation Retainer Fee',
        hsnSacCode: '998313',
        unit: 'MONTH',
        category: 'Professional Services',
        purchasePrice: 0,
        salesPrice: 7500,
        taxRate: 18,
        gstRate: 18,
        currentStock: 100,
        minStockLevel: 0,
        defaultGodownId: 'gdn_service_desk',
        isDemoData: true,
      } as any,
      {
        id: 'demo_item_software_dev',
        code: 'SRV-DEV-CONS',
        name: 'Custom Software Development & Cloud Consulting',
        description: 'Full-stack Engineering & Architecture Consulting per hour/milestone',
        hsnSacCode: '998314',
        unit: 'HOUR',
        category: 'IT & Digital Services',
        purchasePrice: 0,
        salesPrice: 2500,
        taxRate: 18,
        gstRate: 18,
        currentStock: 200,
        minStockLevel: 0,
        defaultGodownId: 'gdn_service_desk',
        isDemoData: true,
      } as any,
    ],
    parties: [
      {
        id: 'demo_party_cloud_hosting_sup',
        name: 'CloudScale Infrastructure & Datacenter Ltd',
        gstin: '27MMMMM3333M1Z6',
        phone: '9820066778',
        email: 'billing@cloudscale.in',
        address: 'Cyber City, Pune, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any,
      {
        id: 'demo_party_client_startup',
        name: 'VedaTech Digital Innovations Pvt Ltd',
        gstin: '27JJJJJ9999J1Z1',
        phone: '9820088999',
        email: 'founders@vedatech.io',
        address: 'Kalyani Nagar, Pune, MH',
        state: 'Maharashtra',
        stateCode: '27',
        isDemoData: true,
      } as any
    ],
    purchaseInvoices: [
      {
        id: 'demo_pur_srv_1',
        billNumber: 'PUR/SRV/2026/019',
        date: '2026-04-01',
        supplierId: 'demo_party_cloud_hosting_sup',
        supplierName: 'CloudScale Infrastructure & Datacenter Ltd',
        supplierGstin: '27MMMMM3333M1Z6',
        items: [
          { itemId: 'demo_item_software_dev', itemName: 'Managed Cloud VPS & CDN Hosting Server', hsnSacCode: '998315', quantity: 1, unit: 'MONTH', price: 2500, amount: 2500, gstRate: 18 }
        ],
        subTotal: 2500,
        taxAmount: 450,
        totalAmount: 2950,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_srv_1',
        invoiceNumber: 'INV/2026-27/008',
        date: '2026-04-06',
        partyId: 'demo_party_client_startup',
        partyName: 'VedaTech Digital Innovations Pvt Ltd',
        partyGstin: '27JJJJJ9999J1Z1',
        items: [
          { itemId: 'demo_item_gst_filing', itemName: 'Monthly GST Retainer & Tax Filing Service', hsnSacCode: '998313', quantity: 1, unit: 'MONTH', price: 7500, amount: 7500, gstRate: 18 }
        ],
        subTotal: 7500,
        taxAmount: 1350,
        totalAmount: 8850,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      createBalancedVoucher({
        id: 'demo_vch_srv_1',
        voucherNumber: 'RCT/SRV/2026/001',
        type: 'RECEIPT',
        date: '2026-04-06',
        partyId: 'demo_party_client_startup',
        partyName: 'VedaTech Digital Innovations Pvt Ltd',
        paymentMode: 'BANK_TRANSFER',
        amount: 8850,
        narration: 'NEFT received from VedaTech for Monthly GST Retainer Invoice INV/2026-27/008',
        debitAccount: ACC_BANK,
        creditAccount: ACC_DEBTORS,
      }),
      createBalancedVoucher({
        id: 'demo_vch_srv_2',
        voucherNumber: 'PAY/SRV/2026/001',
        type: 'PAYMENT',
        date: '2026-04-01',
        partyId: 'demo_party_cloud_hosting_sup',
        partyName: 'CloudScale Infrastructure & Datacenter Ltd',
        paymentMode: 'BANK_TRANSFER',
        amount: 2950,
        narration: 'Corporate card payment for cloud servers PUR/SRV/2026/019',
        debitAccount: ACC_CREDITORS,
        creditAccount: ACC_BANK,
      }),
    ]
  },
  HOUSING_SOCIETY: (() => {
    const societySettings: SocietySettings = {
      ...DEFAULT_SOCIETY_SETTINGS,
      societyName: 'Emerald Heights Co-operative Housing Society Ltd.',
      registrationNumber: 'CHS/MUM/HSG/2019/4821',
      gstApplicable: false,
      gstThresholdMonthly: 7500,
      gstRate: 18,
      defaultDueDay: 10,
      lateFeeEnabled: true,
      lateFeeType: 'PERCENT_PA',
      lateFeeValue: 18,
      lateFeeGraceDays: 5,
      billPrefix: 'MAINT/',
      receiptPrefix: 'SRCP/',
      defaultBankAccountId: 'acc_bank',
      upiId: 'emeraldheights.chs@sbi',
    };

    const societyWings: SocietyWing[] = [
      { id: 'demo_wing_a', name: 'Wing A (Lotus)', code: 'A', totalFloors: 7, description: 'Residential Wing A', isDemoData: true },
      { id: 'demo_wing_b', name: 'Wing B (Orchid)', code: 'B', totalFloors: 7, description: 'Residential & Commercial Front', isDemoData: true },
    ];

    const rawUnits: SocietyUnit[] = [
      {
        id: 'demo_unit_a101',
        wingId: 'demo_wing_a',
        wingName: 'Wing A (Lotus)',
        unitNumber: 'A-101',
        unitType: 'FLAT',
        floor: '1',
        areaSqFt: 1100,
        ownershipType: 'OWNER',
        memberName: 'Rajeshwar Kulkarni',
        mobile: '9820112233',
        email: 'rajeshwar.k@example.com',
        parkingSlots: 1,
        vehicleNumbers: 'MH02AB1101',
        openingArrears: 0,
        linkedPartyId: 'demo_pty_soc_a101',
        status: 'ACTIVE',
        isDemoData: true,
      },
      {
        id: 'demo_unit_a102',
        wingId: 'demo_wing_a',
        wingName: 'Wing A (Lotus)',
        unitNumber: 'A-102',
        unitType: 'FLAT',
        floor: '1',
        areaSqFt: 1350,
        ownershipType: 'TENANT',
        memberName: 'Nitin Joshi',
        mobile: '9820223344',
        email: 'nitin.joshi@example.com',
        tenantName: 'Saurabh Verma',
        tenantMobile: '9820998811',
        parkingSlots: 1,
        vehicleNumbers: 'MH02CD2202',
        openingArrears: 4500,
        linkedPartyId: 'demo_pty_soc_a102',
        status: 'ACTIVE',
        isDemoData: true,
      },
      {
        id: 'demo_unit_a201',
        wingId: 'demo_wing_a',
        wingName: 'Wing A (Lotus)',
        unitNumber: 'A-201',
        unitType: 'FLAT',
        floor: '2',
        areaSqFt: 1650,
        ownershipType: 'OWNER',
        memberName: 'Dr. Ananya Deshmukh',
        mobile: '9820334455',
        email: 'ananya.d@example.com',
        parkingSlots: 2,
        vehicleNumbers: 'MH02EF3303',
        openingArrears: 0,
        linkedPartyId: 'demo_pty_soc_a201',
        status: 'ACTIVE',
        isDemoData: true,
      },
      {
        id: 'demo_unit_a202',
        wingId: 'demo_wing_a',
        wingName: 'Wing A (Lotus)',
        unitNumber: 'A-202',
        unitType: 'FLAT',
        floor: '2',
        areaSqFt: 1100,
        ownershipType: 'OWNER',
        memberName: 'Prakash Agarwal',
        mobile: '9820445566',
        email: 'prakash.a@example.com',
        parkingSlots: 1,
        vehicleNumbers: 'MH02GH4404',
        openingArrears: 0,
        linkedPartyId: 'demo_pty_soc_a202',
        status: 'ACTIVE',
        isDemoData: true,
      },
      {
        id: 'demo_unit_b101',
        wingId: 'demo_wing_b',
        wingName: 'Wing B (Orchid)',
        unitNumber: 'B-101',
        unitType: 'FLAT',
        floor: '1',
        areaSqFt: 1850,
        ownershipType: 'OWNER',
        memberName: 'Vikramaditya Nair',
        mobile: '9820556677',
        email: 'vikram.nair@example.com',
        parkingSlots: 2,
        vehicleNumbers: 'MH02IJ5505',
        openingArrears: 0,
        linkedPartyId: 'demo_pty_soc_b101',
        status: 'ACTIVE',
        isDemoData: true,
      },
      {
        id: 'demo_unit_b102',
        wingId: 'demo_wing_b',
        wingName: 'Wing B (Orchid)',
        unitNumber: 'B-102',
        unitType: 'FLAT',
        floor: '1',
        areaSqFt: 1450,
        ownershipType: 'TENANT',
        memberName: 'Kavita Mehta',
        mobile: '9820667788',
        email: 'kavita.m@example.com',
        tenantName: 'Rohan Kapoor',
        parkingSlots: 1,
        vehicleNumbers: 'MH02KL6606',
        openingArrears: 0,
        linkedPartyId: 'demo_pty_soc_b102',
        status: 'ACTIVE',
        isDemoData: true,
      },
      {
        id: 'demo_unit_b201',
        wingId: 'demo_wing_b',
        wingName: 'Wing B (Orchid)',
        unitNumber: 'B-201',
        unitType: 'PENTHOUSE',
        floor: '7',
        areaSqFt: 2250,
        ownershipType: 'OWNER',
        memberName: 'Harshvardhan Singhania',
        mobile: '9820778899',
        email: 'harsh.s@example.com',
        parkingSlots: 2,
        vehicleNumbers: 'MH02MN7707',
        openingArrears: 0,
        linkedPartyId: 'demo_pty_soc_b201',
        status: 'ACTIVE',
        isDemoData: true,
      },
      {
        id: 'demo_unit_shop01',
        wingId: 'demo_wing_b',
        wingName: 'Wing B (Orchid)',
        unitNumber: 'Shop-01',
        unitType: 'SHOP',
        floor: 'G',
        areaSqFt: 650,
        ownershipType: 'OWNER',
        memberName: 'Suresh Kirana & Mart',
        mobile: '9820889900',
        email: 'suresh.mart@example.com',
        parkingSlots: 0,
        openingArrears: 0,
        linkedPartyId: 'demo_pty_soc_shop01',
        status: 'ACTIVE',
        isDemoData: true,
      },
    ];

    const societyHeads = createDefaultSocietyMaintenanceHeads(true);
    const { units: societyUnits, parties: syncedParties } = syncUnitsWithParties(rawUnits, [], 'Maharashtra', '27');
    const taggedParties = syncedParties.map((p) => ({ ...p, isDemoData: true } as PartyMaster));
    const seedAccounts = ensureSocietyAccounts([
      { id: 'acc_cash', code: '1010', name: 'Cash in Hand', category: 'ASSET', subCategory: 'Cash & Bank', openingBalance: 0, balanceType: 'DR', isSystem: true },
      { id: 'acc_bank', code: '1020', name: 'Bank Account', category: 'ASSET', subCategory: 'Cash & Bank', openingBalance: 0, balanceType: 'DR', isSystem: true },
      { id: 'acc_debtors', code: '1100', name: 'Sundry Debtors (Receivables)', category: 'ASSET', subCategory: 'Current Assets', openingBalance: 0, balanceType: 'DR', isSystem: true },
      { id: 'acc_housekeeping', code: '5180', name: 'Housekeeping, Cleaning & Security Charges', category: 'EXPENSE', subCategory: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR' },
      { id: 'acc_electric', code: '5130', name: 'Electricity & Water Utility Bills', category: 'EXPENSE', subCategory: 'Indirect Expenses', openingBalance: 0, balanceType: 'DR', isSystem: true },
    ]);

    const demoBills: SocietyMaintenanceBill[] = [];
    const demoInvoices: SalesInvoice[] = [];

    const periods = [
      { billingMonth: '2026-04', billDate: '2026-04-01', dueDate: '2026-04-10', tag: '202604' },
      { billingMonth: '2026-05', billDate: '2026-05-01', dueDate: '2026-05-10', tag: '202605' },
    ];

    let billSeq = 0;
    for (const per of periods) {
      for (const unit of societyUnits) {
        billSeq += 1;
        const breakdown = computeUnitMaintenanceCharges(unit, societyHeads, societySettings);
        const previousArrears = getUnitPreviousArrears(unit, demoBills, per.billingMonth);
        const billId = `demo_soc_bill_${per.tag}_${unit.id}`;
        const linkedInvoiceId = `demo_inv_soc_${per.tag}_${unit.id}`;
        const billNumber = `MAINT/${per.tag}/${unit.unitNumber.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}-${String(billSeq).padStart(3, '0')}`;

        const bill: SocietyMaintenanceBill = {
          id: billId,
          billNumber,
          billingMonth: per.billingMonth,
          billDate: per.billDate,
          dueDate: per.dueDate,
          unitId: unit.id,
          wingId: unit.wingId,
          wingName: unit.wingName,
          unitNumber: unit.unitNumber,
          memberName: unit.memberName,
          mobile: unit.mobile,
          email: unit.email,
          ownershipType: unit.ownershipType,
          areaSqFt: unit.areaSqFt,
          parkingSlots: unit.parkingSlots,
          partyId: unit.linkedPartyId,
          lines: breakdown.lines,
          currentChargesTotal: breakdown.currentChargesTotal,
          gstApplied: breakdown.gstApplied,
          gstRate: breakdown.gstRate,
          cgstAmount: breakdown.cgstAmount,
          sgstAmount: breakdown.sgstAmount,
          totalTax: breakdown.totalTax,
          roundOff: breakdown.roundOff,
          grandTotal: breakdown.grandTotal,
          previousArrears,
          lateFeeApplied: 0,
          lateFeePaid: 0,
          totalPayableWithArrears: Math.round((breakdown.grandTotal + previousArrears) * 100) / 100,
          amountPaid: 0,
          status: 'UNPAID',
          linkedInvoiceId,
          notes: societySettings.termsAndNotes,
          isDemoData: true,
        };

        const inv = buildSocietySalesInvoiceFromBill(
          bill,
          unit,
          { accounts: seedAccounts, company: { state: 'Maharashtra' } as any },
          societySettings
        );
        demoBills.push(bill);
        demoInvoices.push({ ...inv, isDemoData: true } as SalesInvoice);
      }
    }

    let workingState: AppData = {
      company: { state: 'Maharashtra', stateCode: '27' } as any,
      accounts: seedAccounts,
      items: [],
      parties: taggedParties,
      invoices: demoInvoices,
      vouchers: [
        createBalancedVoucher({
          id: 'demo_vch_soc_exp_1',
          voucherNumber: 'PAY/SOC/2026/001',
          type: 'PAYMENT',
          date: '2026-04-12',
          paymentMode: 'BANK_TRANSFER',
          amount: 24000,
          narration: 'Monthly Security Guard & Housekeeping Agency payment (April 2026)',
          debitAccount: { id: 'acc_housekeeping', name: 'Housekeeping, Cleaning & Security Charges', code: '5180' },
          creditAccount: ACC_BANK,
        }),
        createBalancedVoucher({
          id: 'demo_vch_soc_exp_2',
          voucherNumber: 'PAY/SOC/2026/002',
          type: 'PAYMENT',
          date: '2026-05-08',
          paymentMode: 'BANK_TRANSFER',
          amount: 14500,
          narration: 'Common Area Electricity & Lift AMC Charges (May 2026)',
          debitAccount: { id: 'acc_electric', name: 'Electricity & Water Utility Bills', code: '5130' },
          creditAccount: ACC_BANK,
        }),
      ],
      bankStatements: [],
      auditLogs: [],
      securityPin: null,
      pinRequired: false,
      societySettings,
      societyWings,
      societyUnits,
      societyMaintenanceHeads: societyHeads,
      societyBills: demoBills,
      societyReceipts: [],
    };

    // Collect full April payments for 5 units & partial/May payments for 3 units so Defaulter Ageing shows realistic data
    const receiptPlans = [
      { billId: 'demo_soc_bill_202604_demo_unit_a101', date: '2026-04-07', mode: 'UPI' as const, depositId: 'acc_bank', ref: 'UPI-60978211', lateFee: 0, ratio: 1 },
      { billId: 'demo_soc_bill_202604_demo_unit_a201', date: '2026-04-08', mode: 'BANK_TRANSFER' as const, depositId: 'acc_bank', ref: 'NEFT-88441209', lateFee: 0, ratio: 1 },
      { billId: 'demo_soc_bill_202604_demo_unit_a202', date: '2026-04-09', mode: 'CASH' as const, depositId: 'acc_cash', ref: 'CASH-A202', lateFee: 0, ratio: 1 },
      { billId: 'demo_soc_bill_202604_demo_unit_b101', date: '2026-04-06', mode: 'UPI' as const, depositId: 'acc_bank', ref: 'UPI-55210099', lateFee: 0, ratio: 1 },
      { billId: 'demo_soc_bill_202604_demo_unit_b201', date: '2026-04-18', mode: 'CHEQUE' as const, depositId: 'acc_bank', ref: 'CHQ-409112', lateFee: 150, ratio: 1 },
      { billId: 'demo_soc_bill_202605_demo_unit_a101', date: '2026-05-06', mode: 'UPI' as const, depositId: 'acc_bank', ref: 'UPI-77120045', lateFee: 0, ratio: 1 },
      { billId: 'demo_soc_bill_202605_demo_unit_b101', date: '2026-05-09', mode: 'BANK_TRANSFER' as const, depositId: 'acc_bank', ref: 'IMPS-9910023', lateFee: 0, ratio: 1 },
    ];

    for (const plan of receiptPlans) {
      const targetBill = (workingState.societyBills || []).find((b) => b.id === plan.billId);
      if (!targetBill) continue;
      const amt = Math.round(targetBill.grandTotal * plan.ratio * 100) / 100;
      const res = recordSocietyMaintenanceReceipt(workingState, {
        billId: targetBill.id,
        amount: amt,
        lateFeeCollected: plan.lateFee,
        date: plan.date,
        paymentMode: plan.mode,
        depositAccountId: plan.depositId,
        referenceNo: plan.ref,
        isDemoData: true,
      });
      workingState = res.updatedData;
    }

    return {
      preset: 'HOUSING_SOCIETY' as IndustryPreset,
      titleEn: 'Housing Society & Apartment (RWA)',
      titleHi: 'हाउसिंग सोसाइटी व अपार्टमेंट (RWA)',
      descriptionEn: 'Wings/Flats master, Bulk Monthly Maintenance Bills, GST ₹7,500 toggle, Sinking Fund & Defaulter Ageing.',
      descriptionHi: 'विंग/फ्लैट मास्टर, एक-क्लिक मासिक मेंटेनेंस बिल, GST ₹7,500 नियम, सिंकिंग फंड व बकाया रिमाइंडर।',
      iconName: 'Building2',
      configOverrides: {
        industryPreset: 'HOUSING_SOCIETY',
        accountingWithoutInventory: true,
        enableHousingSociety: true,
        enableTaxCompliance: true,
        enableBankReconciliation: true,
      },
      items: [],
      parties: workingState.parties,
      invoices: workingState.invoices,
      purchaseInvoices: [],
      vouchers: workingState.vouchers,
      societySettings: workingState.societySettings,
      societyWings: workingState.societyWings,
      societyUnits: workingState.societyUnits,
      societyMaintenanceHeads: workingState.societyMaintenanceHeads,
      societyBills: workingState.societyBills,
      societyReceipts: workingState.societyReceipts,
    };
  })(),

  CUSTOM: {
    preset: 'CUSTOM',
    titleEn: 'Custom Business',
    titleHi: 'कस्टम बिजनेस',
    descriptionEn: '',
    descriptionHi: '',
    iconName: 'Building',
    configOverrides: {},
    items: [],
    parties: [],
    invoices: [],
    purchaseInvoices: [],
    vouchers: []
  }
};

/**
 * Normalize a SalesInvoice record so every required field & items array is consistently populated
 */
function normalizeDemoInvoice(inv: any): SalesInvoice {
  const rawItems = Array.isArray(inv?.items) ? inv.items : [];
  const items = rawItems.map((it: any, idx: number) => {
    const qty = Number(it.quantity ?? 1);
    const rate = Number(it.rate ?? it.price ?? 0);
    const taxRate = Number(it.taxRate ?? it.gstRate ?? 0);
    const amount = Number(it.amount ?? qty * rate);
    const taxAmount = Number(it.taxAmount ?? Number(((amount * taxRate) / 100).toFixed(2)));
    const totalAmount = Number(it.totalAmount ?? Number((amount + taxAmount).toFixed(2)));
    return {
      ...it,
      id: it.id || `${inv.id || 'inv'}_it_${idx + 1}`,
      quantity: qty,
      rate,
      price: rate,
      discountPercent: Number(it.discountPercent ?? 0),
      taxRate,
      gstRate: taxRate,
      amount,
      taxAmount,
      totalAmount,
    };
  });
  const subtotal = Number(inv.subtotal ?? inv.subTotal ?? items.reduce((s: number, it: any) => s + it.amount, 0));
  const totalTax = Number(inv.totalTax ?? inv.taxAmount ?? items.reduce((s: number, it: any) => s + it.taxAmount, 0));
  const grandTotal = Number(inv.grandTotal ?? inv.totalAmount ?? Number((subtotal + totalTax).toFixed(2)));
  const isPaid = inv.status === 'PAID';
  return {
    ...inv,
    invoiceType: inv.invoiceType || 'TAX_INVOICE',
    dueDate: inv.dueDate || inv.date,
    partyState: inv.partyState || 'Maharashtra',
    placeOfSupply: inv.placeOfSupply || 'Maharashtra',
    items,
    subtotal,
    subTotal: subtotal,
    totalTax,
    taxAmount: totalTax,
    cgstAmount: Number(inv.cgstAmount ?? Number((totalTax / 2).toFixed(2))),
    sgstAmount: Number(inv.sgstAmount ?? Number((totalTax / 2).toFixed(2))),
    igstAmount: Number(inv.igstAmount ?? 0),
    grandTotal,
    totalAmount: grandTotal,
    amountPaid: Number(inv.amountPaid ?? (isPaid ? grandTotal : 0)),
    paymentMode: inv.paymentMode || 'Bank Transfer',
  } as SalesInvoice;
}

/**
 * Normalize a PurchaseInvoice record so every required field & items array is consistently populated
 */
function normalizeDemoPurchaseInvoice(pur: any): PurchaseInvoice {
  const rawItems = Array.isArray(pur?.items) ? pur.items : [];
  const items = rawItems.map((it: any, idx: number) => {
    const qty = Number(it.quantity ?? 1);
    const rate = Number(it.rate ?? it.price ?? 0);
    const taxRate = Number(it.taxRate ?? it.gstRate ?? 0);
    const amount = Number(it.amount ?? qty * rate);
    const taxAmount = Number(it.taxAmount ?? Number(((amount * taxRate) / 100).toFixed(2)));
    const totalAmount = Number(it.totalAmount ?? Number((amount + taxAmount).toFixed(2)));
    return {
      ...it,
      id: it.id || `${pur.id || 'pur'}_it_${idx + 1}`,
      quantity: qty,
      rate,
      price: rate,
      discountPercent: Number(it.discountPercent ?? 0),
      taxRate,
      gstRate: taxRate,
      amount,
      taxAmount,
      totalAmount,
    };
  });
  const subtotal = Number(pur.subtotal ?? pur.subTotal ?? items.reduce((s: number, it: any) => s + it.amount, 0));
  const totalTax = Number(pur.totalTax ?? pur.taxAmount ?? items.reduce((s: number, it: any) => s + it.taxAmount, 0));
  const grandTotal = Number(pur.grandTotal ?? pur.totalAmount ?? Number((subtotal + totalTax).toFixed(2)));
  const isPaid = pur.status === 'PAID';
  const partyId = pur.partyId || pur.supplierId || '';
  const partyName = pur.partyName || pur.supplierName || '';
  const partyGstin = pur.partyGstin ?? pur.supplierGstin ?? '';
  return {
    ...pur,
    dueDate: pur.dueDate || pur.date,
    supplierInvoiceNo: pur.supplierInvoiceNo || pur.billNumber,
    partyId,
    partyName,
    partyGstin,
    partyState: pur.partyState || 'Maharashtra',
    supplierId: partyId,
    supplierName: partyName,
    supplierGstin: partyGstin,
    items,
    subtotal,
    subTotal: subtotal,
    totalTax,
    taxAmount: totalTax,
    cgstAmount: Number(pur.cgstAmount ?? Number((totalTax / 2).toFixed(2))),
    sgstAmount: Number(pur.sgstAmount ?? Number((totalTax / 2).toFixed(2))),
    igstAmount: Number(pur.igstAmount ?? 0),
    grandTotal,
    totalAmount: grandTotal,
    amountPaid: Number(pur.amountPaid ?? (isPaid ? grandTotal : 0)),
  } as PurchaseInvoice;
}

/**
 * Switch workspace appConfig and demo dataset to the selected industry preset
 */
export function switchIndustryDemoData(currentData: AppData, preset: IndustryPreset): { nextData: AppData; nextConfig: AppConfiguration } {
  const packageDef = ALL_INDUSTRY_DEMO_PACKAGES[preset] || ALL_INDUSTRY_DEMO_PACKAGES['GENERAL_RETAIL'];
  
  // 1. Update AppConfig F12 toggles
  let nextConfig = loadAppConfig();
  nextConfig = applyIndustryPreset(nextConfig, preset);
  // Apply specific overrides
  nextConfig = {
    ...nextConfig,
    ...packageDef.configOverrides,
  };

  // 2. Clean out old demo records from currentData
  const cleanData = clearDemoData(currentData);

  // 3. Merge new demo package records (ensuring balanced vouchers & normalized invoices/items)
  const rawGodowns = [...(cleanData.godowns || []), ...(packageDef.godowns || [])];
  const uniqueGodowns = Array.from(new Map(rawGodowns.filter((g) => g && g.id).map((g) => [g.id, g])).values());
  const godowns = ensureGodowns(uniqueGodowns);
  const items = [...(packageDef.items || []), ...(cleanData.items || [])];
  const parties = [...(packageDef.parties || []), ...(cleanData.parties || [])];
  const invoices = [...(packageDef.invoices || []).map(normalizeDemoInvoice), ...(cleanData.invoices || [])];
  const purchaseInvoices = [...(packageDef.purchaseInvoices || []).map(normalizeDemoPurchaseInvoice), ...(cleanData.purchaseInvoices || [])];
  const vouchers = [
    ...(packageDef.vouchers || []).map((v: any) => ({
      ...v,
      entries: Array.isArray(v?.entries) ? v.entries : [],
    })),
    ...(cleanData.vouchers || []),
  ];
  const itemBatches = [...(packageDef.itemBatches || []), ...(cleanData.itemBatches || [])];
  const serialNumbers = [...(packageDef.serialNumbers || []), ...(cleanData.serialNumbers || [])];
  const bomRecipes = [...(packageDef.bomRecipes || []), ...(cleanData.bomRecipes || [])];
  const productionBatches = [...(packageDef.productionBatches || []), ...(cleanData.productionBatches || [])];
  const societyWings = [...(packageDef.societyWings || []), ...(cleanData.societyWings || [])];
  const societyUnits = [...(packageDef.societyUnits || []), ...(cleanData.societyUnits || [])];
  const societyMaintenanceHeads = [
    ...(packageDef.societyMaintenanceHeads || []),
    ...(cleanData.societyMaintenanceHeads || []),
  ];
  const societyBills = [...(packageDef.societyBills || []), ...(cleanData.societyBills || [])];
  const societyReceipts = [...(packageDef.societyReceipts || []), ...(cleanData.societyReceipts || [])];

  const accounts =
    preset === 'HOUSING_SOCIETY'
      ? ensureSocietyAccounts(cleanData.accounts || [])
      : cleanData.accounts || [];

  const targetBusinessType: 'GENERAL' | 'RESTAURANT' =
    preset === 'RESTAURANT_CAFE' || preset === 'HOTEL_RESORT' ? 'RESTAURANT' : 'GENERAL';
  const nextCompany = cleanData.company
    ? {
        ...cleanData.company,
        industryPreset: preset,
        industryType: preset,
        businessType: targetBusinessType,
        ...(preset === 'HOUSING_SOCIETY' && packageDef.societySettings
          ? { societyGstApplicable: Boolean(packageDef.societySettings.gstApplicable) }
          : {}),
      }
    : cleanData.company;
  const nextCompaniesList = Array.isArray(cleanData.companiesList)
    ? cleanData.companiesList.map((c) =>
        nextCompany && (c.id === nextCompany.id || c.name === nextCompany.name) ? nextCompany : c
      )
    : cleanData.companiesList;

  const nextData: AppData = {
    ...cleanData,
    company: nextCompany,
    companiesList: nextCompaniesList,
    accounts,
    godowns,
    items,
    parties,
    invoices,
    purchaseInvoices,
    vouchers,
    itemBatches,
    serialNumbers,
    bomRecipes,
    productionBatches,
    ...(packageDef.societySettings ? { societySettings: { ...packageDef.societySettings } } : {}),
    societyWings,
    societyUnits,
    societyMaintenanceHeads,
    societyBills,
    societyReceipts,
  };

  return { nextData, nextConfig };
}

/**
 * Remove only records tagged with `isDemoData: true`, leaving live client data 100% intact
 */
export function clearDemoData(currentData: AppData): AppData {
  const isDemo = (record: any) => Boolean(
    record && (record.isDemoData === true || (typeof record.id === 'string' && record.id.startsWith('demo_')))
  );

  return {
    ...currentData,
    items: (currentData.items || []).filter((it: any) => !isDemo(it)),
    parties: (currentData.parties || []).filter((p: any) => !isDemo(p)),
    invoices: (currentData.invoices || []).filter((inv: any) => !isDemo(inv)),
    purchaseInvoices: (currentData.purchaseInvoices || []).filter((pi: any) => !isDemo(pi)),
    vouchers: (currentData.vouchers || []).filter((v: any) => !isDemo(v)),
    itemBatches: (currentData.itemBatches || []).filter((b: any) => !isDemo(b)),
    serialNumbers: (currentData.serialNumbers || []).filter((s: any) => !isDemo(s)),
    bomRecipes: (currentData.bomRecipes || []).filter((r: any) => !isDemo(r)),
    productionBatches: (currentData.productionBatches || []).filter((pb: any) => !isDemo(pb)),
    stockAdjustments: (currentData.stockAdjustments || []).filter((sa: any) => !isDemo(sa)),
    societyWings: (currentData.societyWings || []).filter((w: any) => !isDemo(w)),
    societyUnits: (currentData.societyUnits || []).filter((u: any) => !isDemo(u)),
    societyMaintenanceHeads: (currentData.societyMaintenanceHeads || []).filter((h: any) => !isDemo(h)),
    societyBills: (currentData.societyBills || []).filter((b: any) => !isDemo(b)),
    societyReceipts: (currentData.societyReceipts || []).filter((r: any) => !isDemo(r)),
  };
}
