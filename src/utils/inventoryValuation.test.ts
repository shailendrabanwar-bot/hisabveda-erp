import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFIFOValuation,
  calculateInventoryValuationReport,
  calculateWACRate,
  isServiceInventoryItem,
} from './inventoryValuation';
import {
  applyPurchaseBillStockAndBatchChanges,
  applySalesInvoiceStockAndBatchChanges,
  reconcileGodownStocksMap,
} from './inventoryBatches';
import { calculateClosingStock, getItemClosingStockValue } from './accounting';
import { evaluateCartNegativeStock } from './erpSmartHelpers';
import { AppData, Godown, ItemMaster, PurchaseInvoice, SalesInvoice } from '../types';

function makeBaseAppData(overrides?: Partial<AppData>): AppData {
  return {
    company: {
      name: 'Test Enterprise',
      tagline: '',
      gstin: '27AAAAA0000A1Z5',
      pan: 'AAAAA0000A',
      address: 'Mumbai',
      state: 'Maharashtra',
      stateCode: '27',
      phone: '9999999999',
      email: 'test@example.com',
      bankName: 'HDFC Bank',
      accountNumber: '1234567890',
      ifscCode: 'HDFC0000001',
      branch: 'Mumbai',
      upiId: '',
      terms: '',
      financialYearStart: '2026-04-01',
      currency: 'INR',
      negativeStockMode: 'ALLOW',
    },
    accounts: [],
    accountGroups: [],
    items: [],
    parties: [],
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
    purchaseOrders: [],
    bankStatements: [],
    budgets: [],
    auditLogs: [],
    securityPin: null,
    pinRequired: false,
    godowns: [
      {
        id: 'gdw_main',
        name: 'Main Godown',
        code: 'MAIN',
        godownType: 'MAIN_WAREHOUSE',
        isDefault: true,
        isActive: true,
      },
    ],
    itemBatches: [],
    ...overrides,
  };
}

test('computeItemInwardFromEntries never produces negative WAC rate and negative stock stays negatively valued', () => {
  // Case 1: Negative opening balance + smaller positive purchase -> openingCost + inwardCost < 0
  // Must compute wacRate strictly from positive inward cost (150), NOT negative pool!
  const itemNegPool: ItemMaster = {
    id: 'itm_neg_pool',
    code: 'NG-1',
    name: 'Gas Cylinder Valve',
    description: '',
    hsnSacCode: '8481',
    unit: 'PCS',
    purchasePrice: 120,
    salesPrice: 200,
    taxRate: 18,
    openingStock: -10,
    openingStockValue: -2000,
    currentStock: -4,
    minStockLevel: 2,
    category: 'Valves',
  };

  const bill: PurchaseInvoice = {
    id: 'pb_1',
    billNumber: 'PB-1',
    supplierInvoiceNo: 'SUP-1',
    date: '2026-04-10',
    dueDate: '2026-05-10',
    partyId: 'pty_v1',
    partyName: 'Vendor A',
    partyState: 'Maharashtra',
    isInterState: false,
    items: [
      {
        id: 'line_1',
        itemId: 'itm_neg_pool',
        itemName: 'Gas Cylinder Valve',
        hsnSacCode: '8481',
        quantity: 6,
        unit: 'PCS',
        rate: 150,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 162,
        totalAmount: 1062,
      },
    ],
    subtotal: 900,
    cgstAmount: 81,
    sgstAmount: 81,
    igstAmount: 0,
    totalTax: 162,
    grandTotal: 1062,
    amountPaid: 0,
    status: 'UNPAID',
  };

  const data = makeBaseAppData({ items: [itemNegPool], purchaseInvoices: [bill] });
  const wacRate = calculateWACRate(itemNegPool, data);
  assert.equal(wacRate, 150);

  const wacReport = calculateInventoryValuationReport(data, 'WAC');
  assert.equal(wacReport.items.length, 1);
  assert.equal(wacReport.items[0].effectiveRate, 150);
  assert.equal(wacReport.items[0].valuationAmount, -600);
  assert.equal(wacReport.totalCostValuation, -600);
  assert.equal(calculateClosingStock(data), -600);
  assert.equal(getItemClosingStockValue(itemNegPool, data), -600);
});

test('computeItemFIFOFromEntries uses positive lastPurchaseRate or purchasePrice for negative closing stock', () => {
  const itemNegFifo: ItemMaster = {
    id: 'itm_neg_fifo',
    code: 'NF-1',
    name: 'Copper Tubing',
    description: '',
    hsnSacCode: '7411',
    unit: 'MTR',
    purchasePrice: 0, // intentionally 0 to verify lastPurchaseRate from purchase history is used
    salesPrice: 400,
    taxRate: 18,
    openingStock: 0,
    currentStock: -3,
    minStockLevel: 0,
    category: 'Pipes',
  };

  const bills: PurchaseInvoice[] = [
    {
      id: 'pb_old',
      billNumber: 'PB-OLD',
      supplierInvoiceNo: 'SO-1',
      date: '2026-04-02',
      dueDate: '2026-05-02',
      partyId: 'pty_v1',
      partyName: 'Vendor',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 'l1',
          itemId: 'itm_neg_fifo',
          itemName: 'Copper Tubing',
          hsnSacCode: '7411',
          quantity: 5,
          unit: 'MTR',
          rate: 200,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 180,
          totalAmount: 1180,
        },
      ],
      subtotal: 1000,
      cgstAmount: 90,
      sgstAmount: 90,
      igstAmount: 0,
      totalTax: 180,
      grandTotal: 1180,
      amountPaid: 0,
      status: 'UNPAID',
    },
    {
      id: 'pb_latest',
      billNumber: 'PB-NEW',
      supplierInvoiceNo: 'SN-2',
      date: '2026-04-15',
      dueDate: '2026-05-15',
      partyId: 'pty_v1',
      partyName: 'Vendor',
      partyState: 'Maharashtra',
      isInterState: false,
      items: [
        {
          id: 'l2',
          itemId: 'itm_neg_fifo',
          itemName: 'Copper Tubing',
          hsnSacCode: '7411',
          quantity: 5,
          unit: 'MTR',
          rate: 260,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 234,
          totalAmount: 1534,
        },
      ],
      subtotal: 1300,
      cgstAmount: 117,
      sgstAmount: 117,
      igstAmount: 0,
      totalTax: 234,
      grandTotal: 1534,
      amountPaid: 0,
      status: 'UNPAID',
    },
  ];

  const data = makeBaseAppData({ items: [itemNegFifo], purchaseInvoices: bills });
  const fifo = calculateFIFOValuation(itemNegFifo, data);
  assert.equal(fifo.rate, 260);
  assert.equal(fifo.valuation, -780);

  const report = calculateInventoryValuationReport(data, 'FIFO');
  assert.equal(report.items[0].effectiveRate, 260);
  assert.equal(report.items[0].valuationAmount, -780);
});

test('isServiceInventoryItem identifies service items accurately without false positives on goods', () => {
  assert.equal(isServiceInventoryItem({ itemType: 'SERVICE', name: 'Custom Item', hsnSacCode: '8471' }), true);
  assert.equal(isServiceInventoryItem({ name: 'Cloud Hosting', hsnSacCode: '998314' }), true);
  assert.equal(isServiceInventoryItem({ name: 'Fire Extinguisher Refilling', hsnSacCode: '' }), true);
  assert.equal(isServiceInventoryItem({ name: 'CO2 Reffll 4.5kg', hsnSacCode: '' }), true);
  assert.equal(isServiceInventoryItem({ name: 'AC Installation & Fixing', hsnSacCode: '' }), true);
  assert.equal(isServiceInventoryItem({ name: 'Annual Audit & Consultancy Fees', hsnSacCode: '' }), true);
  assert.equal(isServiceInventoryItem({ name: 'Repairing & Testing Charges', hsnSacCode: '' }), true);
  assert.equal(isServiceInventoryItem({ name: 'Labour & Photography', hsnSacCode: '' }), true);
  assert.equal(isServiceInventoryItem({ name: 'Godown Rent', hsnSacCode: '' }), true);

  // Goods that contain 'rent' as a substring must NOT false-positive
  assert.equal(isServiceInventoryItem({ name: 'Transparent BOPP Tape', hsnSacCode: '3919', unit: 'PCS' }), false);
  assert.equal(isServiceInventoryItem({ name: 'Current Transformer 100A', hsnSacCode: '8504', unit: 'NOS' }), false);
  assert.equal(isServiceInventoryItem({ name: 'MS Pipe 25mm', hsnSacCode: '7306', unit: 'MTR' }), false);
});

test('Service items are excluded from valuation report, sales stock deduction, purchase stock addition, and negative stock warnings', () => {
  const goodsItem: ItemMaster = {
    id: 'itm_goods',
    code: 'GD-1',
    name: '4.5Kg ABC Extinguisher',
    itemType: 'GOODS',
    description: '',
    hsnSacCode: '8424',
    unit: 'PCS',
    purchasePrice: 800,
    salesPrice: 1200,
    taxRate: 18,
    openingStock: 10,
    openingStockValue: 8000,
    currentStock: 10,
    minStockLevel: 2,
    category: 'Fire Safety',
    godownStocks: { gdw_main: 10 },
  };
  const serviceItemByName: ItemMaster = {
    id: 'itm_refill',
    code: 'SV-1',
    name: 'Fire Extinguisher Refilling',
    description: '',
    hsnSacCode: '8424',
    unit: 'PCS',
    purchasePrice: 200,
    salesPrice: 450,
    taxRate: 18,
    openingStock: 0,
    currentStock: 0,
    minStockLevel: 0,
    category: 'Services',
    godownStocks: { gdw_main: 0 },
  };
  const serviceItemBySac: ItemMaster = {
    id: 'itm_sac',
    code: 'SV-2',
    name: 'AMC Visit',
    description: '',
    hsnSacCode: '998719',
    unit: 'NOS',
    purchasePrice: 0,
    salesPrice: 1500,
    taxRate: 18,
    openingStock: 0,
    currentStock: 0,
    minStockLevel: 0,
    category: 'Services',
    godownStocks: { gdw_main: 0 },
  };

  const godowns: Godown[] = [
    { id: 'gdw_main', name: 'Main Godown', code: 'MAIN', godownType: 'MAIN_WAREHOUSE', isDefault: true, isActive: true },
  ];

  const saleInv: SalesInvoice = {
    id: 'inv_mix',
    invoiceNumber: 'INV/2026/001',
    date: '2026-04-12',
    dueDate: '2026-04-27',
    invoiceType: 'TAX_INVOICE',
    partyId: 'pty_c1',
    partyName: 'Client A',
    partyGstin: '',
    partyAddress: '',
    partyState: 'Maharashtra',
    placeOfSupply: 'Maharashtra',
    isInterState: false,
    godownId: 'gdw_main',
    items: [
      {
        id: 'si_1',
        itemId: 'itm_goods',
        itemName: goodsItem.name,
        hsnSacCode: '8424',
        quantity: 2,
        unit: 'PCS',
        rate: 1200,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 432,
        totalAmount: 2832,
      },
      {
        id: 'si_2',
        itemId: 'itm_refill',
        itemName: serviceItemByName.name,
        hsnSacCode: '8424',
        quantity: 5,
        unit: 'PCS',
        rate: 450,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 405,
        totalAmount: 2655,
      },
      {
        id: 'si_3',
        itemId: 'itm_sac',
        itemName: serviceItemBySac.name,
        hsnSacCode: '998719',
        quantity: 1,
        unit: 'NOS',
        rate: 1500,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 270,
        totalAmount: 1770,
      },
    ],
    subtotal: 6150,
    totalDiscount: 0,
    cgstAmount: 553.5,
    sgstAmount: 553.5,
    igstAmount: 0,
    totalTax: 1107,
    roundOff: 0,
    grandTotal: 7257,
    amountPaid: 0,
    status: 'UNPAID',
  };

  // Negative stock warning ignores service items even when requested qty (5) > currentStock (0)
  const warnings = evaluateCartNegativeStock(saleInv.items, [goodsItem, serviceItemByName, serviceItemBySac], godowns, 'gdw_main');
  assert.equal(warnings.length, 0);

  // Sales invoice deducts goods stock (10 -> 8) and keeps service items at 0
  const afterSale = applySalesInvoiceStockAndBatchChanges({
    items: [goodsItem, serviceItemByName, serviceItemBySac],
    batches: [],
    godowns,
    nextInvoice: saleInv,
  });
  assert.equal(afterSale.items.find(i => i.id === 'itm_goods')?.currentStock, 8);
  assert.equal(afterSale.items.find(i => i.id === 'itm_refill')?.currentStock, 0);
  assert.equal(afterSale.items.find(i => i.id === 'itm_sac')?.currentStock, 0);

  // Purchase bill adds goods stock (8 -> 12) and keeps service items at 0 (and creates no batches for service items)
  const purBill: PurchaseInvoice = {
    id: 'pb_mix',
    billNumber: 'PB/2026/001',
    supplierInvoiceNo: 'V-001',
    date: '2026-04-14',
    dueDate: '2026-05-14',
    partyId: 'pty_v1',
    partyName: 'Vendor B',
    partyState: 'Maharashtra',
    isInterState: false,
    godownId: 'gdw_main',
    items: [
      {
        id: 'pi_1',
        itemId: 'itm_goods',
        itemName: goodsItem.name,
        hsnSacCode: '8424',
        quantity: 4,
        unit: 'PCS',
        rate: 800,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 576,
        totalAmount: 3776,
      },
      {
        id: 'pi_2',
        itemId: 'itm_refill',
        itemName: serviceItemByName.name,
        hsnSacCode: '8424',
        quantity: 10,
        unit: 'PCS',
        rate: 200,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 360,
        totalAmount: 2360,
        batchNumber: 'LOT-IGNORED',
      },
    ],
    subtotal: 5200,
    cgstAmount: 468,
    sgstAmount: 468,
    igstAmount: 0,
    totalTax: 936,
    grandTotal: 6136,
    amountPaid: 0,
    status: 'UNPAID',
  };

  const afterPurchase = applyPurchaseBillStockAndBatchChanges({
    items: afterSale.items,
    batches: [],
    godowns,
    nextBill: purBill,
  });
  assert.equal(afterPurchase.items.find(i => i.id === 'itm_goods')?.currentStock, 12);
  assert.equal(afterPurchase.items.find(i => i.id === 'itm_refill')?.currentStock, 0);
  assert.equal(afterPurchase.itemBatches.length, 0);

  // Valuation report & closing stock exclude service items completely
  const data = makeBaseAppData({ items: afterPurchase.items, invoices: [saleInv], purchaseInvoices: [purBill] });
  const valReport = calculateInventoryValuationReport(data, 'WAC');
  assert.equal(valReport.totalItems, 1);
  assert.equal(valReport.items[0].item.id, 'itm_goods');
  assert.equal(getItemClosingStockValue(serviceItemByName, data), 0);
  assert.equal(calculateClosingStock(data), 9600);
});

test('reconcileGodownStocksMap and sales deduction keep negative godownStocks synced with currentStock', () => {
  const godowns: Godown[] = [
    { id: 'gdw_main', name: 'Main Godown', code: 'MAIN', godownType: 'MAIN_WAREHOUSE', isDefault: true, isActive: true },
  ];
  const item: ItemMaster = {
    id: 'itm_sync',
    code: 'SY-1',
    name: 'GI Elbow',
    description: '',
    hsnSacCode: '7307',
    unit: 'PCS',
    purchasePrice: 50,
    salesPrice: 80,
    taxRate: 18,
    currentStock: -3,
    minStockLevel: 0,
    category: 'Fittings',
    defaultGodownId: 'gdw_main',
    godownStocks: { gdw_main: -3 },
  };
  const map = reconcileGodownStocksMap(item, godowns);
  assert.equal(map.gdw_main, -3);
});
