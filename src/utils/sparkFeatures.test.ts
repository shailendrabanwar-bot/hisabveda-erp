import test from 'node:test';
import assert from 'node:assert/strict';
import nacl from 'tweetnacl';
import {
  ONE_YEAR_AMC_MS,
  activateLicenseOnMachine,
  getEditionEntitlements,
  getOrGenerateMachineId,
  getTrialStatus,
  toPlanTier,
} from './license.ts';
import {
  DAILY_SYNC_SLOTS,
  MAX_MANUAL_SYNCS_PER_HOUR,
  buildDailySummaryPayload,
  canManualSyncNow,
  formatSyncTimestamp,
  getDueDailySyncSlot,
  markDailySyncSlotHandled,
  recordManualSyncAttempt,
} from './mobileSummarySync.ts';
import {
  TEMP_SCAN_AUTO_DELETE_WARNING,
  TEMP_SCAN_TTL_MS,
  getTempScansExpiringWithinWindow,
  listActiveTempScans,
  markTempScanSavedToLedger,
  purgeExpiredTempScans,
  purgeTempScansBySource,
  storeTempScanFile,
} from './tempScanVault.ts';
import {
  clearAllCustomerNotifications,
  dismissCustomerNotification,
  getUnreadCustomerNotificationCount,
  listCustomerNotifications,
  markCustomerNotificationRead,
  recordDailySyncNotification,
  syncAmcExpiryNotifications,
  syncScanExpiringNotifications,
} from './customerNotifications.ts';
import { issueSignedLicenseV3 } from '../../scripts/admin-license-keygen.ts';
import type { AppData } from '../types.ts';

function withMockLocalStorage(fn: (store: Map<string, string>) => void | Promise<void>): Promise<void> | void {
  const prev = (globalThis as any).localStorage;
  const map = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
  const restore = () => {
    if (prev === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = prev;
  };
  try {
    const out = fn(map);
    if (out && typeof (out as Promise<void>).then === 'function') {
      return (out as Promise<void>).finally(restore);
    }
    restore();
  } catch (err) {
    restore();
    throw err;
  }
}

function createTestKeyPair() {
  const kp = nacl.sign.keyPair();
  const publicKeyB64 = Buffer.from(kp.publicKey).toString('base64');
  return { kp, publicKeyB64 };
}

test('Plan-based gating & 1-Year Free AMC keep Desktop Offline Billing active forever after AMC expiry', () => {
  withMockLocalStorage(() => {
    const { kp, publicKeyB64 } = createTestKeyPair();
    const machineId = getOrGenerateMachineId();
    const activationMs = Date.UTC(2026, 0, 1, 10, 0, 0);

    // 1. STARTER Lifetime license: 1-year free Mobile Sync active initially, AI Scanner/Industry Presets/CA Audit locked
    const starterIssued = issueSignedLicenseV3(kp, {
      clientName: 'Starter Kirana',
      hwid: machineId,
      edition: 'STARTER',
      validity: 'LIFETIME',
      nowMs: activationMs,
    });
    const starterAct = activateLicenseOnMachine({
      inputKey: starterIssued.certificate,
      activationCode: starterIssued.activationCode,
      registeredOwner: 'Starter Kirana',
      currentMachineId: machineId,
      nowMs: activationMs,
      publicKeyB64,
    });
    assert.equal(starterAct.success, true);
    assert.equal(toPlanTier('STARTER'), 'STARTER');
    assert.equal(starterAct.license?.activatedAt, activationMs);
    assert.equal(starterAct.license?.amcExpiresAt, activationMs + ONE_YEAR_AMC_MS);

    const starterEntActive = getEditionEntitlements(
      starterAct.license,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      activationMs + 30 * 86400000,
      { publicKeyB64 }
    );
    assert.equal(starterEntActive.planTier, 'STARTER');
    assert.equal(starterEntActive.allowMobileSync, true);
    assert.equal(starterEntActive.allowAiScanner, false);
    assert.equal(starterEntActive.aiScannerLockReason, 'PLAN_UPGRADE');
    assert.equal(starterEntActive.allowAllIndustryPresets, false);
    assert.equal(starterEntActive.allowCaAudit, false);
    assert.equal(starterEntActive.isAmcExpired, false);

    // 2. BUSINESS_PRO Lifetime license: AI Scanner & all 7 industry presets active in Year 1; CA Audit locked
    globalThis.localStorage.clear();
    const proIssued = issueSignedLicenseV3(kp, {
      clientName: 'Pro Retail',
      hwid: machineId,
      edition: 'BUSINESS',
      validity: 'LIFETIME',
      nowMs: activationMs,
    });
    const proAct = activateLicenseOnMachine({
      inputKey: proIssued.certificate,
      activationCode: proIssued.activationCode,
      registeredOwner: 'Pro Retail',
      currentMachineId: machineId,
      nowMs: activationMs + 1000,
      publicKeyB64,
    });
    assert.equal(proAct.success, true);

    const proEntYear1 = getEditionEntitlements(
      proAct.license,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      activationMs + 180 * 86400000,
      { publicKeyB64 }
    );
    assert.equal(proEntYear1.planTier, 'BUSINESS_PRO');
    assert.equal(proEntYear1.allowAiScanner, true);
    assert.equal(proEntYear1.allowAllIndustryPresets, true);
    assert.equal(proEntYear1.allowMobileSync, true);
    assert.equal(proEntYear1.allowCaAudit, false);
    assert.equal(proEntYear1.isAmcExpired, false);

    // 3. After Year 1 AMC expires (>365 days): Desktop Offline Billing MUST stay 100% active forever!
    // Only Mobile Sync & AI Scanner are softly restricted with AMC_EXPIRED reason.
    const afterYear1Ms = activationMs + ONE_YEAR_AMC_MS + 10 * 86400000;
    const desktopStatusAfterAmc = getTrialStatus(
      proAct.license,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      afterYear1Ms,
      { publicKeyB64 }
    );
    assert.equal(desktopStatusAfterAmc.isLicensed, true);
    assert.equal(desktopStatusAfterAmc.lockReason, 'NONE');

    const proEntAfterAmc = getEditionEntitlements(
      proAct.license,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      afterYear1Ms,
      { publicKeyB64 }
    );
    assert.equal(proEntAfterAmc.isAmcExpired, true);
    assert.equal(proEntAfterAmc.allowMobileSync, false);
    assert.equal(proEntAfterAmc.mobileSyncLockReason, 'AMC_EXPIRED');
    assert.equal(proEntAfterAmc.allowAiScanner, false);
    assert.equal(proEntAfterAmc.aiScannerLockReason, 'AMC_EXPIRED');
    // Offline ERP presets / GST / payroll remain unlocked
    assert.equal(proEntAfterAmc.allowAllIndustryPresets, true);
    assert.equal(proEntAfterAmc.allowPayroll, true);

    // 4. ENTERPRISE_CA unlocks CA Audit & defaults to 3 PCs when generated via Enterprise preset
    globalThis.localStorage.clear();
    const entIssued = issueSignedLicenseV3(kp, {
      clientName: 'Sharma & Co CA',
      hwid: machineId,
      edition: 'ENTERPRISE',
      validity: 'LIFETIME',
      maxDevices: 3,
      nowMs: activationMs,
    });
    const entAct = activateLicenseOnMachine({
      inputKey: entIssued.certificate,
      activationCode: entIssued.activationCode,
      registeredOwner: 'Sharma & Co CA',
      currentMachineId: machineId,
      nowMs: activationMs + 2000,
      publicKeyB64,
    });
    assert.equal(entAct.success, true);
    assert.equal(entAct.license?.maxDevices, 3);
    const entStatus = getEditionEntitlements(
      entAct.license,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      activationMs + 2000,
      { publicKeyB64 }
    );
    assert.equal(entStatus.planTier, 'ENTERPRISE_CA');
    assert.equal(entStatus.allowCaAudit, true);
    assert.equal(entStatus.allowMultiDeviceLiveSync, true);
  });
});

test('5-Time Daily Mobile Sync triggers exact slots (10:30..22:00), enforces 4/hr manual cap, and builds <50KB payload', () => {
  withMockLocalStorage(() => {
    assert.deepEqual(DAILY_SYNC_SLOTS, ['10:30', '13:30', '16:30', '19:30', '22:00']);

    // Before 10:30 -> no slot due
    const morning9 = new Date(2026, 11, 12, 9, 45, 0);
    assert.equal(getDueDailySyncSlot(morning9), null);

    // At 10:35 -> 10:30 slot due
    const slot1Time = new Date(2026, 11, 12, 10, 35, 0);
    assert.equal(getDueDailySyncSlot(slot1Time), '10:30');
    markDailySyncSlotHandled('10:30', 'SYNCED', slot1Time);
    assert.equal(getDueDailySyncSlot(slot1Time), null);

    // At 16:40 -> latest missed/arrived unhandled slot (16:30) triggers once
    const slot3Time = new Date(2026, 11, 12, 16, 40, 0);
    assert.equal(getDueDailySyncSlot(slot3Time), '16:30');
    markDailySyncSlotHandled('16:30', 'SKIPPED_OFFLINE', slot3Time);
    assert.equal(getDueDailySyncSlot(slot3Time), null);

    // At 22:05 -> 22:00 slot triggers
    const slot5Time = new Date(2026, 11, 12, 22, 5, 0);
    assert.equal(getDueDailySyncSlot(slot5Time), '22:00');

    // Manual sync rate limit: max 4/hour
    const baseMs = Date.UTC(2026, 11, 12, 11, 0, 0);
    for (let i = 0; i < MAX_MANUAL_SYNCS_PER_HOUR; i++) {
      assert.equal(canManualSyncNow(baseMs + i * 60000).allowed, true);
      recordManualSyncAttempt(baseMs + i * 60000);
    }
    const blocked = canManualSyncNow(baseMs + 5 * 60000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remainingThisHour, 0);
    assert.ok(blocked.retryAfterMinutes >= 50);

    // Window resets after 1 hour
    assert.equal(canManualSyncNow(baseMs + 61 * 60000).allowed, true);

    // Timestamp format: "12 Dec, 01:30 PM"
    const fmt = formatSyncTimestamp(new Date(2026, 11, 12, 13, 30, 0).getTime());
    assert.equal(fmt, '12 Dec, 01:30 PM');

    // Lightweight dailySummary payload (< 50 KB)
    const todayDate = new Date().toISOString().slice(0, 10);
    const sampleAppData = {
      company: { id: 'cmp_test', name: 'Khandelwal Traders', currency: 'INR' },
      accounts: [
        { id: 'cash_1', name: 'Cash in Hand', category: 'ASSET', subCategory: 'Cash in Hand', openingBalance: 15000, balanceType: 'DR' },
        { id: 'bank_1', name: 'HDFC Bank', category: 'ASSET', subCategory: 'Bank Accounts', openingBalance: 85000, balanceType: 'DR' },
      ],
      parties: [
        { id: 'p_1', name: 'Ramesh Kirana', type: 'CUSTOMER', phone: '9876543210', openingBalance: 0, openingBalanceType: 'DR' },
        { id: 'p_2', name: 'Mahaveer Wholesale', type: 'VENDOR', openingBalance: 0, openingBalanceType: 'CR' },
      ],
      items: [
        { id: 'i_1', name: 'Cooking Oil 1L', unit: 'PCS', currentStock: 2, minStockLevel: 10 },
        { id: 'i_2', name: 'Sugar 1Kg', unit: 'KG', currentStock: 50, minStockLevel: 10 },
      ],
      invoices: [
        { id: 'inv_1', partyId: 'p_1', date: todayDate, grandTotal: 5000, amountPaid: 1000, status: 'PARTIAL' },
      ],
      purchaseInvoices: [
        { id: 'pb_1', partyId: 'p_2', date: todayDate, grandTotal: 12000, amountPaid: 2000 },
      ],
      vouchers: [],
      debitCreditNotes: [],
    } as unknown as AppData;

    const payload = buildDailySummaryPayload(sampleAppData, {
      companyId: 'cmp_test',
      fyLabel: 'FY 2026-27',
      deviceId: 'HV-PC-1234',
      slot: '13:30',
    });
    assert.equal(payload.salesTotalToday, 5000);
    assert.equal(payload.purchasesTotalToday, 12000);
    assert.equal(payload.cashBalance, 15000);
    assert.equal(payload.bankBalance, 85000);
    assert.equal(payload.receivablesTotal, 4000);
    assert.equal(payload.payablesTotal, 10000);
    assert.equal(payload.lowStockCount, 1);
    assert.equal(payload.partyBalances90d.length, 2);
    assert.ok(Buffer.byteLength(JSON.stringify(payload), 'utf8') < 50 * 1024);
  });
});

test('TempScanVault starts 24h auto-delete timer upon ledger save, emits 2h warning, and purges expired files cleanly', async () => {
  await withMockLocalStorage(async () => {
    assert.equal(
      TEMP_SCAN_AUTO_DELETE_WARNING,
      'Raw PDF/Scan files auto-delete after 24 hours for speed and privacy. Your accounting entries remain permanently safe. Save a local copy if needed.'
    );

    const t0 = Date.UTC(2026, 11, 10, 9, 0, 0);
    const rec = await storeTempScanFile({
      fileName: 'supplier-bill-dec.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 245000,
      source: 'PURCHASE_SCAN',
      nowMs: t0,
    });

    // Before ledger save, expiresAtMs is not set yet
    assert.equal(rec.expiresAtMs, undefined);
    assert.equal(listActiveTempScans('PURCHASE_SCAN', t0).length, 1);

    // Once saved to ledger, 24h countdown starts
    const tSave = t0 + 5 * 60000;
    const saved = markTempScanSavedToLedger(rec.id, tSave);
    assert.ok(saved?.expiresAtMs);
    assert.equal(saved!.expiresAtMs, tSave + TEMP_SCAN_TTL_MS);

    // At 12h elapsed, not inside 2h warning window
    assert.equal(getTempScansExpiringWithinWindow(undefined, tSave + 12 * 3600000).length, 0);

    // At 22h 30m elapsed (1h 30m remaining), appears in 2h warning window
    const t22h30m = tSave + 22.5 * 3600000;
    const expiringSoon = getTempScansExpiringWithinWindow(undefined, t22h30m);
    assert.equal(expiringSoon.length, 1);
    assert.equal(expiringSoon[0].id, rec.id);

    // At 24h + 1s elapsed, auto-purge deletes metadata safely
    const tExpired = tSave + TEMP_SCAN_TTL_MS + 1000;
    const purged = await purgeExpiredTempScans(tExpired);
    assert.equal(purged.length, 1);
    assert.equal(purged[0].id, rec.id);
    assert.equal(listActiveTempScans('PURCHASE_SCAN', tExpired).length, 0);
  });
});

test('purgeTempScansBySource clears purchase scan accumulation without removing bank statement scans', async () => {
  await withMockLocalStorage(async () => {
    const t0 = Date.UTC(2026, 11, 15, 10, 0, 0);
    await storeTempScanFile({
      fileName: 'bill-1.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 12000,
      source: 'PURCHASE_SCAN',
      nowMs: t0,
    });
    const activePurchase = await storeTempScanFile({
      fileName: 'bill-2.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 15000,
      source: 'PURCHASE_SCAN',
      nowMs: t0 + 1000,
    });
    const bankScan = await storeTempScanFile({
      fileName: 'bank.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 22000,
      source: 'BANK_STATEMENT',
      nowMs: t0 + 2000,
    });

    const removedPrevious = await purgeTempScansBySource('PURCHASE_SCAN', activePurchase.id);
    assert.equal(removedPrevious, 1);
    assert.equal(listActiveTempScans('PURCHASE_SCAN', t0 + 3000).length, 1);
    assert.equal(listActiveTempScans('PURCHASE_SCAN', t0 + 3000)[0].id, activePurchase.id);

    const removedAll = await purgeTempScansBySource('PURCHASE_SCAN');
    assert.equal(removedAll, 1);
    assert.equal(listActiveTempScans('PURCHASE_SCAN', t0 + 4000).length, 0);
    assert.equal(listActiveTempScans('BANK_STATEMENT', t0 + 4000).length, 1);
    assert.equal(listActiveTempScans('BANK_STATEMENT', t0 + 4000)[0].id, bankScan.id);
  });
});

test('CustomerNotificationCenter deduplicates Sync, 2h Scan Expiry, and AMC alerts and tracks unread counts', () => {
  withMockLocalStorage(() => {
    clearAllCustomerNotifications();
    const nowMs = Date.UTC(2026, 11, 12, 13, 30, 0);

    // 1. Daily Sync notification (deduplicated per slot + day)
    recordDailySyncNotification({ status: 'SYNCED', slot: '13:30', atMs: nowMs, dateKey: '2026-12-12' });
    recordDailySyncNotification({ status: 'SYNCED', slot: '13:30', atMs: nowMs + 5000, dateKey: '2026-12-12' });
    recordDailySyncNotification({ status: 'SKIPPED_OFFLINE', slot: '16:30', atMs: nowMs + 3 * 3600000, dateKey: '2026-12-12' });

    // 2. 2-Hour Scan Expiry alert (deduplicated per scanId)
    const scanRec = {
      id: 'scan_test_1',
      fileName: 'hdfc-dec.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 12000,
      source: 'BANK_STATEMENT' as const,
      createdAtMs: nowMs - 22 * 3600000,
      savedToLedgerAtMs: nowMs - 22 * 3600000,
      expiresAtMs: nowMs + 90 * 60000,
    };
    syncScanExpiringNotifications([scanRec], nowMs);
    syncScanExpiringNotifications([scanRec], nowMs + 60000);

    // 3. AMC reminder (7 days left)
    syncAmcExpiryNotifications({
      amcExpiresAt: nowMs + 6 * 86400000,
      planTier: 'BUSINESS_PRO',
      isCommercialActive: true,
      nowMs,
    });

    const list = listCustomerNotifications();
    assert.equal(list.length, 4);
    assert.equal(getUnreadCustomerNotificationCount(), 4);

    // Mark 1 read and dismiss 1
    markCustomerNotificationRead(list[0].id);
    assert.equal(getUnreadCustomerNotificationCount(), 3);
    dismissCustomerNotification(list[1].id);
    assert.equal(listCustomerNotifications().length, 3);
  });
});
