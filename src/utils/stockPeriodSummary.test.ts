import test from 'node:test';
import assert from 'node:assert/strict';
import { AppData } from '../types';
import { createFreshAppData } from './storage';
import {
  calculatePeriodStockSummary,
  getAvailableStockPeriodOptions,
  resolveStockPeriod,
  switchStockPeriodGranularity,
} from './stockPeriodSummary';

function buildMultiPeriodStockFixture(): AppData {
  const base = createFreshAppData('Apex Manufacturing & Trading Pvt Ltd');
  return {
    ...base,
    company: {
      ...base.company,
      financialYearStart: '2026-04-01',
    },
    items: [
      {
        id: 'itm_steel',
        code: 'RM-001',
        name: 'MS Steel Sheet',
        description: 'MS Steel Sheet Raw Material',
        category: 'Raw Material',
        unit: 'Kg',
        openingStock: 100,
        currentStock: 125,
        minStockLevel: 20,
        purchasePrice: 80,
        salesPrice: 120,
        hsnSacCode: '7208',
        taxRate: 18,
      },
      {
        id: 'itm_widget',
        code: 'FG-001',
        name: 'Finished Steel Bracket',
        description: 'Finished Steel Bracket Assembly',
        category: 'Finished Goods',
        unit: 'Pcs',
        openingStock: 10,
        currentStock: 15,
        minStockLevel: 5,
        purchasePrice: 200,
        salesPrice: 350,
        hsnSacCode: '7326',
        taxRate: 18,
      },
    ],
    purchaseInvoices: [
      {
        id: 'pur_q1',
        billNumber: 'PUR-001',
        supplierInvoiceNo: 'SUP-001',
        date: '2026-04-10',
        dueDate: '2026-04-10',
        partyId: 'sup_1',
        partyName: 'Tata Steel Distributors',
        isInterState: false,
        subtotal: 4000,
        totalDiscount: 0,
        cgstAmount: 360,
        sgstAmount: 360,
        igstAmount: 0,
        totalTax: 720,
        roundOff: 0,
        grandTotal: 4720,
        amountPaid: 4720,
        status: 'PAID',
        items: [
          {
            id: 'pi_1',
            itemId: 'itm_steel',
            itemName: 'MS Steel Sheet',
            hsnSacCode: '7208',
            quantity: 50,
            unit: 'Kg',
            rate: 80,
            discountPercent: 0,
            taxRate: 18,
            taxAmount: 720,
            totalAmount: 4720,
          },
        ],
      },
      {
        id: 'pur_q2',
        billNumber: 'PUR-002',
        supplierInvoiceNo: 'SUP-002',
        date: '2026-07-15',
        dueDate: '2026-07-15',
        partyId: 'sup_1',
        partyName: 'Tata Steel Distributors',
        isInterState: false,
        subtotal: 2000,
        totalDiscount: 0,
        cgstAmount: 180,
        sgstAmount: 180,
        igstAmount: 0,
        totalTax: 360,
        roundOff: 0,
        grandTotal: 2360,
        amountPaid: 2360,
        status: 'PAID',
        items: [
          {
            id: 'pi_2',
            itemId: 'itm_steel',
            itemName: 'MS Steel Sheet',
            hsnSacCode: '7208',
            quantity: 20,
            unit: 'Kg',
            rate: 100,
            discountPercent: 0,
            taxRate: 18,
            taxAmount: 360,
            totalAmount: 2360,
          },
        ],
      },
    ],
    invoices: [
      {
        id: 'inv_q1',
        invoiceNumber: 'INV-001',
        date: '2026-04-20',
        dueDate: '2026-04-20',
        invoiceType: 'TAX_INVOICE',
        partyId: 'cus_1',
        partyName: 'Metro Builders',
        partyGstin: '27AAAAA0000A1Z5',
        partyAddress: 'Mumbai',
        partyState: 'Maharashtra',
        placeOfSupply: 'Maharashtra',
        isInterState: false,
        subtotal: 3600,
        totalDiscount: 0,
        cgstAmount: 324,
        sgstAmount: 324,
        igstAmount: 0,
        totalTax: 648,
        roundOff: 0,
        grandTotal: 4248,
        amountPaid: 4248,
        status: 'PAID',
        items: [
          {
            id: 'si_1',
            itemId: 'itm_steel',
            itemName: 'MS Steel Sheet',
            hsnSacCode: '7208',
            quantity: 30,
            unit: 'Kg',
            rate: 120,
            discountPercent: 0,
            taxRate: 18,
            taxAmount: 648,
            totalAmount: 4248,
          },
        ],
      },
      {
        id: 'inv_q3',
        invoiceNumber: 'INV-002',
        date: '2026-10-12',
        dueDate: '2026-10-12',
        invoiceType: 'TAX_INVOICE',
        partyId: 'cus_1',
        partyName: 'Metro Builders',
        partyGstin: '27AAAAA0000A1Z5',
        partyAddress: 'Mumbai',
        partyState: 'Maharashtra',
        placeOfSupply: 'Maharashtra',
        isInterState: false,
        subtotal: 3500,
        totalDiscount: 0,
        cgstAmount: 315,
        sgstAmount: 315,
        igstAmount: 0,
        totalTax: 630,
        roundOff: 0,
        grandTotal: 4130,
        amountPaid: 4130,
        status: 'PAID',
        items: [
          {
            id: 'si_2',
            itemId: 'itm_widget',
            itemName: 'Finished Steel Bracket',
            hsnSacCode: '7326',
            quantity: 10,
            unit: 'Pcs',
            rate: 350,
            discountPercent: 0,
            taxRate: 18,
            taxAmount: 630,
            totalAmount: 4130,
          },
        ],
      },
    ],
    stockAdjustments: [
      {
        id: 'adj_cons_1',
        date: '2026-10-05',
        itemId: 'itm_steel',
        itemName: 'MS Steel Sheet',
        previousStock: 140,
        newStock: 125,
        difference: -15,
        reason: 'Production Consumption',
        notes: 'Batch BOM consumed',
      },
      {
        id: 'adj_prod_1',
        date: '2026-10-05',
        itemId: 'itm_widget',
        itemName: 'Finished Steel Bracket',
        previousStock: 10,
        newStock: 25,
        difference: 15,
        reason: 'Production Output',
        notes: 'Batch BOM produced',
      },
    ],
  };
}

test('resolveStockPeriod accurately maps Daily, Monthly, Quarterly, Half-Yearly, Yearly, and Custom', () => {
  const daily = resolveStockPeriod({ granularity: 'DAILY', periodKey: '2026-04-20' });
  assert.equal(daily.fromDate, '2026-04-20');
  assert.equal(daily.toDate, '2026-04-20');
  assert.equal(daily.label, '20 Apr 2026');

  const monthly = resolveStockPeriod({ granularity: 'MONTHLY', periodKey: '2026-04' });
  assert.equal(monthly.fromDate, '2026-04-01');
  assert.equal(monthly.toDate, '2026-04-30');
  assert.equal(monthly.label, 'Apr 2026');

  const q1 = resolveStockPeriod({ granularity: 'QUARTERLY', periodKey: '2026-Q1' });
  assert.equal(q1.fromDate, '2026-04-01');
  assert.equal(q1.toDate, '2026-06-30');
  assert.equal(q1.label, 'Q1 (Apr–Jun 2026)');

  const q4 = resolveStockPeriod({ granularity: 'QUARTERLY', periodKey: '2026-Q4' });
  assert.equal(q4.fromDate, '2027-01-01');
  assert.equal(q4.toDate, '2027-03-31');
  assert.equal(q4.label, 'Q4 (Jan–Mar 2027)');

  const h2 = resolveStockPeriod({ granularity: 'HALF_YEARLY', periodKey: '2026-H2' });
  assert.equal(h2.fromDate, '2026-10-01');
  assert.equal(h2.toDate, '2027-03-31');
  assert.equal(h2.label, 'H2 (Oct 2026–Mar 2027)');

  const fy = resolveStockPeriod({ granularity: 'YEARLY', periodKey: 'FY2026-27' });
  assert.equal(fy.fromDate, '2026-04-01');
  assert.equal(fy.toDate, '2027-03-31');
  assert.equal(fy.label, 'FY 2026-27');

  const custom = resolveStockPeriod({
    granularity: 'CUSTOM',
    periodKey: '',
    customFrom: '2026-05-01',
    customTo: '2026-04-01', // reversed input auto-normalized
  });
  assert.equal(custom.fromDate, '2026-04-01');
  assert.equal(custom.toDate, '2026-05-01');

  const switched = switchStockPeriodGranularity(
    { granularity: 'DAILY', periodKey: '2026-07-15' },
    'QUARTERLY'
  );
  assert.equal(switched.granularity, 'QUARTERLY');
  assert.equal(switched.periodKey, '2026-Q2');
});

test('Period Stock Summary preserves exact Opening + Inward - Outward = Closing rollover across Daily, Monthly, Quarterly, Half-Yearly, and Yearly', () => {
  const data = buildMultiPeriodStockFixture();

  // Daily check on 2026-04-20 (Purchase on Apr 10 rolled into Apr 20 Opening)
  const dayApr20 = calculatePeriodStockSummary(
    data,
    resolveStockPeriod({ granularity: 'DAILY', periodKey: '2026-04-20' }),
    'WAC'
  );
  const steelDay = dayApr20.items.find((r) => r.item.id === 'itm_steel')!;
  assert.equal(steelDay.openingQty, 150); // 100 initial + 50 purchased on 2026-04-10
  assert.equal(steelDay.inwardQty, 0);
  assert.equal(steelDay.outwardQty, 30);
  assert.equal(steelDay.closingQty, 120);
  assert.equal(steelDay.movements.at(-1)?.runningBalance, 120);

  // Next day (2026-04-21) Opening must equal Apr 20 Closing!
  const dayApr21 = calculatePeriodStockSummary(
    data,
    resolveStockPeriod({ granularity: 'DAILY', periodKey: '2026-04-21' }),
    'WAC'
  );
  const steelDayNext = dayApr21.items.find((r) => r.item.id === 'itm_steel')!;
  assert.equal(steelDayNext.openingQty, steelDay.closingQty);
  assert.equal(steelDayNext.closingQty, 120);

  // Quarterly rollover Q1 -> Q2 -> Q3 -> Q4 vs Full Year FY 2026-27
  const q1 = calculatePeriodStockSummary(data, resolveStockPeriod({ granularity: 'QUARTERLY', periodKey: '2026-Q1' }));
  const q2 = calculatePeriodStockSummary(data, resolveStockPeriod({ granularity: 'QUARTERLY', periodKey: '2026-Q2' }));
  const q3 = calculatePeriodStockSummary(data, resolveStockPeriod({ granularity: 'QUARTERLY', periodKey: '2026-Q3' }));
  const q4 = calculatePeriodStockSummary(data, resolveStockPeriod({ granularity: 'QUARTERLY', periodKey: '2026-Q4' }));
  const fy = calculatePeriodStockSummary(data, resolveStockPeriod({ granularity: 'YEARLY', periodKey: 'FY2026-27' }));

  const sQ1 = q1.items.find((r) => r.item.id === 'itm_steel')!;
  const sQ2 = q2.items.find((r) => r.item.id === 'itm_steel')!;
  const sQ3 = q3.items.find((r) => r.item.id === 'itm_steel')!;
  const sQ4 = q4.items.find((r) => r.item.id === 'itm_steel')!;
  const sFy = fy.items.find((r) => r.item.id === 'itm_steel')!;

  assert.equal(sQ1.openingQty, 100);
  assert.equal(sQ1.inwardQty, 50);
  assert.equal(sQ1.outwardQty, 30);
  assert.equal(sQ1.closingQty, 120);

  assert.equal(sQ2.openingQty, sQ1.closingQty);
  assert.equal(sQ2.inwardQty, 20);
  assert.equal(sQ2.outwardQty, 0);
  assert.equal(sQ2.closingQty, 140);

  assert.equal(sQ3.openingQty, sQ2.closingQty);
  assert.equal(sQ3.outwardQty, 15);
  assert.equal(sQ3.consumptionQty, 15);
  assert.equal(sQ3.closingQty, 125);

  assert.equal(sQ4.openingQty, sQ3.closingQty);
  assert.equal(sQ4.closingQty, sFy.closingQty);
  assert.equal(
    sQ1.inwardQty + sQ2.inwardQty + sQ3.inwardQty + sQ4.inwardQty,
    sFy.inwardQty
  );
  assert.equal(
    sQ1.outwardQty + sQ2.outwardQty + sQ3.outwardQty + sQ4.outwardQty,
    sFy.outwardQty
  );

  // Finished Goods Production Output & Sales inside Q3
  const wQ3 = q3.items.find((r) => r.item.id === 'itm_widget')!;
  assert.equal(wQ3.openingQty, 10);
  assert.equal(wQ3.productionQty, 15);
  assert.equal(wQ3.inwardQty, 15);
  assert.equal(wQ3.salesQty, 10);
  assert.equal(wQ3.outwardQty, 10);
  assert.equal(wQ3.closingQty, 15);
  assert.equal(wQ3.movements.at(-1)?.runningBalance, 15);

  // Half-Yearly H1 + H2 totals equal Full Year
  const h1 = calculatePeriodStockSummary(data, resolveStockPeriod({ granularity: 'HALF_YEARLY', periodKey: '2026-H1' }));
  const h2 = calculatePeriodStockSummary(data, resolveStockPeriod({ granularity: 'HALF_YEARLY', periodKey: '2026-H2' }));
  assert.equal(h1.totals.closingQty, h2.totals.openingQty);
  assert.equal(h2.totals.closingQty, fy.totals.closingQty);
  assert.equal(h1.totals.closingValue, h2.totals.openingValue);
  assert.equal(h2.totals.closingValue, fy.totals.closingValue);

  // Active daily period options discover transaction dates
  const dailyOpts = getAvailableStockPeriodOptions(data, 'DAILY', new Date('2026-10-15T12:00:00Z'));
  assert.ok(dailyOpts.some((o) => o.key === '2026-04-10' && o.txCount >= 1));
  assert.ok(dailyOpts.some((o) => o.key === '2026-10-05' && o.txCount >= 2));
});
