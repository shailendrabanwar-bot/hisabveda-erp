import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDispatchMetadataItems,
  buildHsnTaxSummary,
  formatCompanyFullAddress,
  formatCompanyStateLabel,
  formatQuantitySummary,
  resolveBankRemittanceInfo,
  resolvePartyStateDisplay,
} from './invoicePrintHelpers';
import { InvoiceItem, SalesInvoice } from '../types';

function makeInvoiceItem(overrides: Partial<InvoiceItem> = {}): InvoiceItem {
  return {
    id: 'line_1',
    itemId: 'item_1',
    itemName: 'Addressable Smoke Detector',
    hsnSacCode: '85311090',
    quantity: 10,
    unit: 'Nos',
    rate: 1000,
    discountPercent: 0,
    taxRate: 18,
    taxAmount: 1800,
    totalAmount: 11800,
    ...overrides,
  };
}

test('formatCompanyFullAddress deduplicates city, state, and pincode cleanly', () => {
  const full = formatCompanyFullAddress({
    address: 'Plot 42, Sector B, Industrial Area',
    city: 'Indore',
    state: 'Madhya Pradesh',
    pincode: '452015',
  });
  assert.equal(full, 'Plot 42, Sector B, Industrial Area, Indore, Madhya Pradesh - 452015');

  const alreadyEmbedded = formatCompanyFullAddress({
    address: 'Plot 42, Indore, Madhya Pradesh - 452015',
    city: 'Indore',
    state: 'Madhya Pradesh',
    pincode: '452015',
  });
  assert.equal(alreadyEmbedded, 'Plot 42, Indore, Madhya Pradesh - 452015');
});

test('formatCompanyStateLabel and resolvePartyStateDisplay resolve GST state names and codes', () => {
  assert.equal(
    formatCompanyStateLabel({ state: 'Madhya Pradesh', stateCode: '23', gstin: '23AAACI1234A1Z5' }),
    'Madhya Pradesh (Code: 23)'
  );
  assert.equal(
    formatCompanyStateLabel({ state: '', stateCode: '', gstin: '27AAACB1234A1Z5' }),
    'Maharashtra (Code: 27)'
  );
  assert.equal(resolvePartyStateDisplay('27AAACB1234A1Z5', ''), 'Maharashtra (27)');
  assert.equal(resolvePartyStateDisplay('URP', 'Delhi'), 'Delhi');
});

test('buildDispatchMetadataItems hides empty optional fields on simple retail invoices and includes populated B2B fields', () => {
  const simpleRetail = buildDispatchMetadataItems({
    invoiceNumber: 'INV-001',
    paymentMode: 'CREDIT',
  });
  assert.deepEqual(simpleRetail, []);

  const b2bInvoice: Partial<SalesInvoice> = {
    orderReferenceNo: 'PO-2026-114',
    orderDate: '2026-07-01',
    referenceNo: 'PI-009',
    termsOfPayment: '30 Days Net',
    ewayBillNumber: '241009988771',
    deliveryNoteNo: 'DN-55',
    shippedVia: 'VRL Logistics',
    vehicleNo: 'MP09AB1234',
    destination: 'Bhopal',
    termsOfDelivery: 'FOR Site',
  };

  const items = buildDispatchMetadataItems(b2bInvoice);
  assert.equal(items.length, 7);
  assert.equal(items[0].value, 'PO-2026-114 · dt. 2026-07-01');
  assert.equal(items[1].value, 'PI-009');
  assert.equal(items[2].value, '30 Days Net');
  assert.equal(items[3].label, 'E-Way Bill / Dispatch Doc');
  assert.ok(items[3].value.includes('EWB 241009988771'));
  assert.ok(items[4].value.includes('MP09AB1234'));
  assert.equal(items[5].value, 'Bhopal');
  assert.equal(items[6].value, 'FOR Site');
});

test('buildHsnTaxSummary groups by HSN/SAC and tax rate for intra-state and inter-state supplies', () => {
  const intra = buildHsnTaxSummary({
    isInterState: false,
    items: [
      makeInvoiceItem({
        id: '1',
        hsnSacCode: '85311090',
        quantity: 2,
        rate: 1000,
        discountPercent: 10,
        taxRate: 18,
        taxAmount: 324,
        cessAmount: 0,
      }),
      makeInvoiceItem({
        id: '2',
        hsnSacCode: '85311090',
        quantity: 1,
        rate: 500,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 90,
        cessAmount: 0,
      }),
      makeInvoiceItem({
        id: '3',
        hsnSacCode: '998719',
        quantity: 1,
        rate: 2000,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 360,
        cessAmount: 40,
      }),
    ],
  });

  assert.equal(intra.rows.length, 2);
  assert.equal(intra.rows[0].hsn, '85311090');
  assert.equal(intra.rows[0].taxableValue, 2300);
  assert.equal(intra.rows[0].cgstAmount, 207);
  assert.equal(intra.rows[0].sgstAmount, 207);
  assert.equal(intra.rows[0].igstAmount, 0);
  assert.equal(intra.totalCessAmount, 40);
  assert.equal(intra.totalTaxAmount, 814);

  const inter = buildHsnTaxSummary({
    isInterState: true,
    items: [
      makeInvoiceItem({
        hsnSacCode: '85311090',
        quantity: 5,
        rate: 1000,
        discountPercent: 0,
        taxRate: 18,
        taxAmount: 900,
      }),
    ],
  });
  assert.equal(inter.rows[0].igstRate, 18);
  assert.equal(inter.rows[0].igstAmount, 900);
  assert.equal(inter.rows[0].cgstAmount, 0);
  assert.equal(inter.rows[0].sgstAmount, 0);
});

test('formatQuantitySummary summarizes uniform and mixed units accurately', () => {
  assert.equal(
    formatQuantitySummary([
      makeInvoiceItem({ quantity: 4, unit: 'Nos' }),
      makeInvoiceItem({ id: '2', quantity: 6, unit: 'Nos' }),
    ]),
    '10 Nos'
  );
  assert.equal(
    formatQuantitySummary([
      makeInvoiceItem({ quantity: 2, unit: 'Nos' }),
      makeInvoiceItem({ id: '2', quantity: 5, unit: 'Mtr' }),
    ]),
    '7 Qty'
  );
});

test('resolveBankRemittanceInfo never falls back to hardcoded owner UPI or bank details', () => {
  const unconfigured = resolveBankRemittanceInfo({
    name: 'Client Trading Co.',
    currency: 'INR',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    branch: '',
    upiId: '',
  });
  assert.equal(unconfigured.hasBankDetails, false);
  assert.equal(unconfigured.hasUpiId, false);
  assert.equal(unconfigured.upiId, '');
  assert.equal(unconfigured.accountHolderName, '');

  const bankOnly = resolveBankRemittanceInfo({
    name: 'Apex Engineers Pvt Ltd',
    currency: 'INR',
    accountHolderName: 'Apex Engineers Private Limited',
    bankName: 'ICICI Bank',
    accountNumber: '123405009988',
    ifscCode: 'icic0001234',
    branch: 'MP Nagar',
    upiId: '',
  });
  assert.equal(bankOnly.hasBankDetails, true);
  assert.equal(bankOnly.hasUpiId, false);
  assert.equal(bankOnly.accountHolderName, 'Apex Engineers Private Limited');
  assert.equal(bankOnly.ifscAndBranch, 'ICIC0001234 · MP Nagar');

  const nonInrWithUpi = resolveBankRemittanceInfo({
    name: 'Dubai Trading LLC',
    currency: 'AED',
    bankName: 'Emirates NBD',
    accountNumber: 'AE00112233',
    ifscCode: 'EBILAEAD',
    branch: 'Deira',
    upiId: 'shouldnotshow@upi',
  });
  assert.equal(nonInrWithUpi.hasBankDetails, true);
  assert.equal(nonInrWithUpi.hasUpiId, false);
  assert.equal(nonInrWithUpi.upiId, '');
});
