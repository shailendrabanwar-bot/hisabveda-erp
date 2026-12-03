import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMergedOrdersList,
  computeReceiptTaxSummary,
  computeSelfServiceTransferQuota,
  getDefaultCheckoutPaymentConfig,
  getPlanPriceInr,
  normalizePortalEntityName,
  OFFICIAL_RECEIPT_ISSUER,
} from './customerPortal';

test('OFFICIAL_RECEIPT_ISSUER matches required HisabVeda Infotech details', () => {
  assert.equal(OFFICIAL_RECEIPT_ISSUER.documentTitle, 'Official Payment & License Receipt');
  assert.equal(OFFICIAL_RECEIPT_ISSUER.issuerName, 'HisabVeda Infotech');
  assert.equal(
    OFFICIAL_RECEIPT_ISSUER.address,
    'A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh'
  );
  assert.ok(OFFICIAL_RECEIPT_ISSUER.contactLine.includes('+91 8109955303'));
  assert.ok(OFFICIAL_RECEIPT_ISSUER.contactLine.includes('https://hisabveda.com'));
  assert.equal(OFFICIAL_RECEIPT_ISSUER.phone, '+91 8109955303');
  assert.equal(OFFICIAL_RECEIPT_ISSUER.whatsappNumber, '918109955303');
  assert.equal(OFFICIAL_RECEIPT_ISSUER.upiId, '');
});

test('getDefaultCheckoutPaymentConfig leaves UPI ID empty until configured in Admin Settings', () => {
  const cfg = getDefaultCheckoutPaymentConfig();
  assert.equal(cfg.upiId, '');
  assert.notEqual(cfg.upiId.toLowerCase(), '8109955303@upi');
  assert.equal(cfg.upiPayeeName, 'HisabVeda Infotech');
});

test('computeSelfServiceTransferQuota enforces max 2 resets per calendar year', () => {
  const fixedNow = new Date('2026-12-02T10:00:00Z');
  const emptyQuota = computeSelfServiceTransferQuota([], fixedNow);
  assert.equal(emptyQuota.yearKey, '2026');
  assert.equal(emptyQuota.used, 0);
  assert.equal(emptyQuota.remaining, 2);
  assert.equal(emptyQuota.requiresAdminApproval, false);

  const twoUsed = computeSelfServiceTransferQuota(
    [
      { yearKey: '2026', requestType: 'SELF_SERVICE', status: 'COMPLETED_SELF_SERVICE' },
      { yearKey: '2026', requestType: 'SELF_SERVICE', status: 'COMPLETED_SELF_SERVICE' },
      { yearKey: '2025', requestType: 'SELF_SERVICE', status: 'COMPLETED_SELF_SERVICE' },
    ],
    fixedNow
  );
  assert.equal(twoUsed.used, 2);
  assert.equal(twoUsed.remaining, 0);
  assert.equal(twoUsed.requiresAdminApproval, true);
});

test('computeReceiptTaxSummary charges no separate GST until issuer GSTIN is set', () => {
  const nonGst = computeReceiptTaxSummary(4999, '');
  assert.equal(nonGst.hasIssuerGstin, false);
  assert.equal(nonGst.gstAmountInr, 0);
  assert.equal(nonGst.totalAmountInr, 4999);

  const withGst = computeReceiptTaxSummary(4999, '23AABCH1234F1Z5');
  assert.equal(withGst.hasIssuerGstin, true);
  assert.ok(withGst.gstAmountInr > 0);
  assert.equal(Number((withGst.baseAmountInr + withGst.gstAmountInr).toFixed(2)), 4999);
});

test('getPlanPriceInr and buildMergedOrdersList synthesize receipt for verified commercial licenses', () => {
  assert.equal(getPlanPriceInr('STARTER', 'LIFETIME'), 2999);
  assert.equal(getPlanPriceInr('BUSINESS', 'ANNUAL'), 2999);
  assert.equal(getPlanPriceInr('ENTERPRISE', 'LIFETIME'), 8999);

  const orders = buildMergedOrdersList(
    [],
    [
      {
        id: 'lic_abc123',
        licenseSerial: 'lic_abc123',
        certificate: 'HV-LIC-V3.x.y',
        registeredOwner: 'HisabVeda Infotech',
        edition: 'ENTERPRISE',
        validity: 'LIFETIME',
        editionBadge: 'CA & Enterprise Suite — Lifetime License',
        hwid: 'HV-HWID-1234',
        activatedDate: '2026-12-01',
        expiryDate: 'Never Expires',
        status: 'ACTIVE',
        isLicensed: true,
        daysRemaining: 9999,
        maxSeats: 999,
        source: 'CLOUD',
      },
    ],
    {
      ownerUid: 'uid1',
      ownerEmail: 'user@example.com',
      customerName: 'User One',
    }
  );
  assert.equal(orders.length, 1);
  assert.equal(orders[0].amountInr, 8999);
  assert.equal(orders[0].status, 'PAID');
  assert.equal(orders[0].isSynthesizedFromLicense, true);
});

test('normalizePortalEntityName replaces legacy placeholder with HisabVeda Infotech', () => {
  assert.equal(
    normalizePortalEntityName('HisabVeda Technologies & Trading Pvt Ltd'),
    'HisabVeda Infotech'
  );
  assert.equal(normalizePortalEntityName('  HisabVeda Infotech  '), 'HisabVeda Infotech');
  assert.equal(normalizePortalEntityName(''), '');
});
