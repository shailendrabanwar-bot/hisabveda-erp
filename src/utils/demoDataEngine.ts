import { AppData, ItemMaster, PartyMaster, SalesInvoice, PurchaseInvoice, Voucher, ItemBatch, SerialNumberRecord, BomRecipe, ProductionBatchRecord, StockAdjustmentRecord, Godown } from '../types';
import { AppConfiguration, applyIndustryPreset, IndustryPreset, loadAppConfig } from './appConfig';
import { ensureGodowns, resolveDefaultGodownId } from './inventoryBatches';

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
        date: '2026-04-02',
        supplierId: 'demo_party_supplier_rajesh',
        supplierName: 'M/s Rajesh Jewellers Bullion Syndicate',
        supplierGstin: '27AAAAA0000A1Z5',
        items: [
          { itemId: 'demo_item_gold_chain', itemName: '22K Solid Gold Interlocked Chain', hsnSacCode: '7113', quantity: 10, unit: 'GMS', price: 110000, amount: 1100000, gstRate: 3 }
        ],
        subTotal: 1100000,
        taxAmount: 33000,
        totalAmount: 1133000,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    invoices: [
      {
        id: 'demo_inv_jwl_1',
        invoiceNumber: 'INV/2026-27/001',
        date: '2026-04-05',
        partyId: 'demo_party_cust_sunita',
        partyName: 'Mrs. Sunita Ramesh Sharma',
        partyGstin: '',
        items: [
          { itemId: 'demo_item_gold_chain', itemName: '22K Solid Gold Interlocked Chain', hsnSacCode: '7113', quantity: 20.5, unit: 'GMS', price: 125000, amount: 1250000, gstRate: 3, makingCharge: 30750 }
        ],
        subTotal: 1280750,
        taxAmount: 38422.50,
        totalAmount: 1319172.50,
        status: 'PAID',
        isDemoData: true,
      } as any
    ],
    vouchers: [
      {
        id: 'demo_vch_jwl_1',
        voucherNumber: 'REC/2026/001',
        voucherType: 'receipt',
        date: '2026-04-05',
        partyId: 'demo_party_cust_sunita',
        partyName: 'Mrs. Sunita Ramesh Sharma',
        amount: 1319172.50,
        narration: 'Received via RTGS against Tax Invoice INV/2026-27/001',
        isDemoData: true,
      } as any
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
    vouchers: []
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
    vouchers: []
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
    vouchers: []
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
    vouchers: []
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
    vouchers: []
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
    vouchers: []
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
    vouchers: []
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
    purchaseInvoices: [],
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
    vouchers: []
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
    purchaseInvoices: [],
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
    vouchers: []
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
    purchaseInvoices: [],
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
    vouchers: []
  },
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

  // 3. Merge new demo package records
  const godowns = ensureGodowns([...(cleanData.godowns || []), ...(packageDef.godowns || [])]);
  const items = [...(packageDef.items || []), ...(cleanData.items || [])];
  const parties = [...(packageDef.parties || []), ...(cleanData.parties || [])];
  const invoices = [...(packageDef.invoices || []), ...(cleanData.invoices || [])];
  const purchaseInvoices = [...(packageDef.purchaseInvoices || []), ...(cleanData.purchaseInvoices || [])];
  const vouchers = [...(packageDef.vouchers || []), ...(cleanData.vouchers || [])];
  const itemBatches = [...(packageDef.itemBatches || []), ...(packageDef.itemBatches || [])];
  const serialNumbers = [...(packageDef.serialNumbers || []), ...(packageDef.serialNumbers || [])];
  const bomRecipes = [...(packageDef.bomRecipes || []), ...(cleanData.bomRecipes || [])];
  const productionBatches = [...(packageDef.productionBatches || []), ...(cleanData.productionBatches || [])];

  const nextData: AppData = {
    ...cleanData,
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
  };

  return { nextData, nextConfig };
}

/**
 * Remove only records tagged with `isDemoData: true`, leaving live client data 100% intact
 */
export function clearDemoData(currentData: AppData): AppData {
  return {
    ...currentData,
    items: (currentData.items || []).filter((it: any) => !it.isDemoData),
    parties: (currentData.parties || []).filter((p: any) => !p.isDemoData),
    invoices: (currentData.invoices || []).filter((inv: any) => !inv.isDemoData),
    purchaseInvoices: (currentData.purchaseInvoices || []).filter((pi: any) => !pi.isDemoData),
    vouchers: (currentData.vouchers || []).filter((v: any) => !v.isDemoData),
    itemBatches: (currentData.itemBatches || []).filter((b: any) => !b.isDemoData),
    serialNumbers: (currentData.serialNumbers || []).filter((s: any) => !s.isDemoData),
    bomRecipes: (currentData.bomRecipes || []).filter((r: any) => !r.isDemoData),
    productionBatches: (currentData.productionBatches || []).filter((pb: any) => !pb.isDemoData),
    stockAdjustments: (currentData.stockAdjustments || []).filter((sa: any) => !sa.isDemoData),
  };
}
