import test from 'node:test';
import assert from 'node:assert/strict';
import { searchHsnDirectory } from '../data/hsnDirectory';
import {
  DEFAULT_APP_CONFIG,
  INDUSTRY_PROFILE_OPTIONS,
  applyIndustryPreset,
  buildAppConfigForCompany,
  generateNextItemCode,
  isNavTabEnabled,
} from './appConfig';
import { applyProductionBatchToAppData } from './manufacturing';
import { AppData, ProductionBatchExecutionPayload } from '../types';

test('searchHsnDirectory finds accurate HSN/SAC codes and GST slabs across categories', () => {
  const chairHits = searchHsnDirectory('wooden chair');
  assert.ok(chairHits.length > 0);
  assert.equal(chairHits[0].code, '9403');
  assert.equal(chairHits[0].gstRate, 18);

  const varnishHits = searchHsnDirectory('wood varnish');
  assert.ok(varnishHits.length > 0);
  assert.equal(varnishHits[0].code, '3208');
  assert.equal(varnishHits[0].gstRate, 18);

  const pharmaHits = searchHsnDirectory('paracetamol');
  assert.ok(pharmaHits.length > 0);
  assert.equal(pharmaHits[0].code, '3004');
  assert.equal(pharmaHits[0].gstRate, 12);

  const mobileHits = searchHsnDirectory('smartphone');
  assert.ok(mobileHits.length > 0);
  assert.equal(mobileHits[0].code, '8517');
  assert.equal(mobileHits[0].gstRate, 18);

  const tshirtHits = searchHsnDirectory('t-shirt');
  assert.ok(tshirtHits.length > 0);
  assert.equal(tshirtHits[0].code, '6109');
  assert.equal(tshirtHits[0].gstRate, 5);

  const jewelleryHits = searchHsnDirectory('gold ring');
  assert.ok(jewelleryHits.length > 0);
  assert.equal(jewelleryHits[0].code, '7113');
  assert.equal(jewelleryHits[0].gstRate, 3);

  const sacHits = searchHsnDirectory('software development');
  assert.ok(sacHits.length > 0);
  assert.equal(sacHits[0].code, '998314');
  assert.equal(sacHits[0].gstRate, 18);

  const directCodeHits = searchHsnDirectory('9403');
  assert.equal(directCodeHits[0].code, '9403');
});

test('generateNextItemCode supports custom prefixes, increments, and duplicate skipping', () => {
  assert.equal(generateNextItemCode([], 'ITM-', 1001), 'ITM-1001');
  assert.equal(generateNextItemCode([], 'SKU-', 101), 'SKU-101');

  const items = [
    { code: 'SKU-101' },
    { code: 'SKU-102' },
    { code: 'SKU-104' },
  ];
  assert.equal(generateNextItemCode(items, 'SKU-', 101), 'SKU-105');

  const mixedItems = [{ code: 'HV-009' }, { code: 'HV-010' }];
  assert.equal(generateNextItemCode(mixedItems, 'HV-', 1), 'HV-011');
});

test('applyIndustryPreset and isNavTabEnabled enforce strict module-wise F12 visibility', () => {
  const mfg = applyIndustryPreset(DEFAULT_APP_CONFIG, 'MANUFACTURING_PRODUCTION');
  assert.equal(mfg.enableManufacturing, true);
  assert.equal(mfg.enableBatchExpiry, false);
  assert.equal(mfg.enableSizeColorVariants, false);
  assert.equal(mfg.enableSerialImei, false);
  assert.equal(mfg.enableJewelleryFields, false);
  assert.equal(isNavTabEnabled('manufacturing', mfg), true);

  const garments = applyIndustryPreset(mfg, 'GARMENTS_FOOTWEAR');
  assert.equal(garments.enableSizeColorVariants, true);
  assert.equal(garments.enableManufacturing, false);
  assert.equal(garments.enableBatchExpiry, false);
  assert.equal(isNavTabEnabled('manufacturing', garments), false);

  const medical = applyIndustryPreset(mfg, 'MEDICAL_PHARMACY');
  assert.equal(medical.enableBatchExpiry, true);
  assert.equal(medical.enableSizeColorVariants, false);
  assert.equal(medical.enableManufacturing, false);

  const electronics = applyIndustryPreset(mfg, 'ELECTRONICS_MOBILE');
  assert.equal(electronics.enableSerialImei, true);
  assert.equal(electronics.enableBatchExpiry, false);
  assert.equal(electronics.enableManufacturing, false);

  const jewellery = applyIndustryPreset(mfg, 'JEWELLERY_SHOWROOM');
  assert.equal(jewellery.enableJewelleryFields, true);
  assert.equal(jewellery.enableManufacturing, false);

  const accountsOnlyMfg = { ...mfg, accountingWithoutInventory: true };
  assert.equal(isNavTabEnabled('manufacturing', accountsOnlyMfg), false);
});

test('applyProductionBatchToAppData atomically converts raw materials to finished goods without financial vouchers', () => {
  const initialInvoices = [{ id: 'inv_1' } as any];
  const initialPurchases = [{ id: 'pur_1' } as any];
  const initialVouchers = [{ id: 'vch_1' } as any];
  const initialAccounts = [{ id: 'acc_1', name: 'Sales Account' } as any];

  const prevData: AppData = {
    company: {
      name: 'WoodCraft Works',
      tagline: 'Furniture Manufacturing',
      address: '',
      gstin: '',
      pan: '',
      phone: '',
      email: '',
      state: 'Maharashtra',
      stateCode: '27',
      bankName: '',
      accountNumber: '',
      ifscCode: '',
      branch: '',
      upiId: '',
      terms: '',
      financialYearStart: '2026-04-01',
      currency: 'INR',
    },
    godowns: [
      {
        id: 'gdw_main',
        name: 'Main Factory Store',
        code: 'GDW-01',
        godownType: 'MAIN_WAREHOUSE',
        isDefault: true,
        isPosCounter: false,
        isActive: true,
      },
    ],
    items: [
      {
        id: 'rm_wood',
        code: 'RM-01',
        name: 'Teak Wood Planks',
        description: 'Teak Wood Planks',
        hsnSacCode: '4407',
        unit: 'CFT',
        category: 'Raw Materials',
        purchasePrice: 500,
        salesPrice: 650,
        taxRate: 18,
        currentStock: 100,
        minStockLevel: 10,
        reorderQuantity: 25,
        defaultGodownId: 'gdw_main',
        godownStocks: { gdw_main: 100 },
      },
      {
        id: 'rm_varnish',
        code: 'RM-02',
        name: 'Wood Varnish',
        description: 'Wood Varnish',
        hsnSacCode: '3208',
        unit: 'LTR',
        category: 'Raw Materials',
        purchasePrice: 300,
        salesPrice: 400,
        taxRate: 18,
        currentStock: 20,
        minStockLevel: 5,
        reorderQuantity: 10,
        defaultGodownId: 'gdw_main',
        godownStocks: { gdw_main: 20 },
      },
      {
        id: 'fg_chair',
        code: 'FG-01',
        name: 'Dining Wooden Chair',
        description: 'Dining Wooden Chair',
        hsnSacCode: '9403',
        unit: 'PCS',
        category: 'Finished Goods',
        purchasePrice: 0,
        salesPrice: 2800,
        taxRate: 18,
        currentStock: 0,
        minStockLevel: 5,
        reorderQuantity: 10,
        defaultGodownId: 'gdw_main',
        godownStocks: { gdw_main: 0 },
      },
    ],
    accounts: initialAccounts,
    parties: [],
    invoices: initialInvoices,
    purchaseInvoices: initialPurchases,
    vouchers: initialVouchers,
    employees: [],
    payrolls: [],
    bankStatements: [],
    auditLogs: [],
    securityPin: null,
    pinRequired: false,
    stockAdjustments: [],
  };

  // Raw Material Cost for 10 chairs: 10*500 (5000) + 5*300 (1500) = 6500
  // Expenses: Labour 1200 + Electricity 300 + Packaging 500 + Other 0 = 2000
  // Total Production Cost = 8500 -> Effective Unit Cost = 850/chair
  const payload: ProductionBatchExecutionPayload = {
    batchRecord: {
      id: 'batch_001',
      batchNumber: 'MFG-202604-001',
      recipeId: 'bom_chair',
      finishedItemId: 'fg_chair',
      finishedItemName: 'Dining Wooden Chair',
      producedQuantity: 10,
      unit: 'PCS',
      godownId: 'gdw_main',
      godownName: 'Main Factory Store',
      date: '2026-04-15',
      rawMaterialCost: 6500,
      additionalCost: 2000,
      labourCost: 1200,
      electricityCost: 300,
      packagingCost: 500,
      otherOverheadCost: 0,
      totalProductionCost: 8500,
      unitCost: 850,
      status: 'COMPLETED',
      consumedMaterials: [
        { itemId: 'rm_wood', itemName: 'Teak Wood Planks', consumedQty: 10, unit: 'CFT', rate: 500, amount: 5000 },
        { itemId: 'rm_varnish', itemName: 'Wood Varnish', consumedQty: 5, unit: 'LTR', rate: 300, amount: 1500 },
      ],
    },
    rawAdjustments: [
      { itemId: 'rm_wood', consumedQty: 10, godownId: 'gdw_main' },
      { itemId: 'rm_varnish', consumedQty: 5, godownId: 'gdw_main' },
    ],
    finishedGoodId: 'fg_chair',
    producedQuantity: 10,
    targetGodownId: 'gdw_main',
    totalProductionCost: 8500,
    effectiveUnitCost: 850,
  };

  const next = applyProductionBatchToAppData(prevData, payload, 'Factory Manager');

  const wood = next.items.find((i) => i.id === 'rm_wood')!;
  const varnish = next.items.find((i) => i.id === 'rm_varnish')!;
  const chair = next.items.find((i) => i.id === 'fg_chair')!;

  assert.equal(wood.currentStock, 90);
  assert.equal(wood.godownStocks?.gdw_main, 90);
  assert.equal(varnish.currentStock, 15);
  assert.equal(varnish.godownStocks?.gdw_main, 15);

  assert.equal(chair.currentStock, 10);
  assert.equal(chair.godownStocks?.gdw_main, 10);
  assert.equal(chair.purchasePrice, 850);

  assert.equal(next.productionBatches?.length, 1);
  assert.equal(next.productionBatches?.[0].labourCost, 1200);
  assert.equal(next.productionBatches?.[0].electricityCost, 300);
  assert.equal(next.productionBatches?.[0].packagingCost, 500);
  assert.equal(next.stockAdjustments?.length, 3);

  // Critical Accounting Guardrail: zero Sales/Purchase/Journal financial vouchers touched
  assert.strictEqual(next.invoices, initialInvoices);
  assert.strictEqual(next.purchaseInvoices, initialPurchases);
  assert.strictEqual(next.vouchers, initialVouchers);
  assert.strictEqual(next.accounts, initialAccounts);
});

test('INDUSTRY_PROFILE_OPTIONS includes all 12 profiles and buildAppConfigForCompany auto-configures modules and default units cleanly', () => {
  assert.equal(INDUSTRY_PROFILE_OPTIONS.length, 12);
  const ids = INDUSTRY_PROFILE_OPTIONS.map((o) => o.id);
  assert.deepEqual(ids, [
    'WHOLESALE_DISTRIBUTOR',
    'GENERAL_RETAIL',
    'MEDICAL_PHARMACY',
    'JEWELLERY_SHOWROOM',
    'GARMENTS_FOOTWEAR',
    'ELECTRONICS_MOBILE',
    'MANUFACTURING_PRODUCTION',
    'RESTAURANT_CAFE',
    'HOTEL_RESORT',
    'SCHOOL_COACHING',
    'SERVICE_AGENCY',
    'HOUSING_SOCIETY',
  ]);

  const medicalCfg = buildAppConfigForCompany(DEFAULT_APP_CONFIG, {
    industryPreset: 'MEDICAL_PHARMACY',
    businessType: 'GENERAL',
    gstEnabled: true,
    batchGodownEnabled: true,
  });
  assert.equal(medicalCfg.enableBatchExpiry, true);
  assert.equal(medicalCfg.maintainBatches, true);
  assert.equal(medicalCfg.enableDoctorPatientFields, true);
  assert.equal(medicalCfg.enableHousingSociety, false);
  assert.equal(medicalCfg.defaultUnit, 'BOX');

  const jewelleryCfg = buildAppConfigForCompany(medicalCfg, {
    industryPreset: 'JEWELLERY_SHOWROOM',
    businessType: 'GENERAL',
    gstEnabled: true,
    batchGodownEnabled: false,
  });
  assert.equal(jewelleryCfg.enableJewelleryFields, true);
  assert.equal(jewelleryCfg.enableBatchExpiry, false);
  assert.equal(jewelleryCfg.defaultUnit, 'GMS');

  const restaurantCfg = buildAppConfigForCompany(jewelleryCfg, {
    industryPreset: 'RESTAURANT_CAFE',
    businessType: 'RESTAURANT',
    gstEnabled: true,
  });
  assert.equal(restaurantCfg.enableRestaurantKotPos, true);
  assert.equal(restaurantCfg.enableHotelRoomBooking, false);
  assert.equal(restaurantCfg.enableJewelleryFields, false);
  assert.equal(isNavTabEnabled('restaurant-pos', restaurantCfg), true);

  const societyCfg = buildAppConfigForCompany(restaurantCfg, {
    industryPreset: 'HOUSING_SOCIETY',
    businessType: 'GENERAL',
    gstEnabled: false,
  });
  assert.equal(societyCfg.enableHousingSociety, true);
  assert.equal(societyCfg.accountingWithoutInventory, true);
  assert.equal(societyCfg.enableGstCompliance, false);
  assert.equal(isNavTabEnabled('society', societyCfg), true);
  assert.equal(isNavTabEnabled('pos', societyCfg), false);
});

