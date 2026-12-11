import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import nacl from 'tweetnacl';
import {
  DEFAULT_VENDOR_ED25519_PUBLIC_KEY_B64,
  LICENSE_ENVELOPE_STORAGE_KEY,
  CONSUMED_ACTIVATIONS_STORAGE_KEY,
  CLOCK_WATERMARK_STORAGE_KEY,
  parseAndVerifySignedLicense,
  parseAndVerifyEncryptedLicenseString,
  validateLicenseKey,
  activateLicenseOnMachine,
  deriveActivationCode,
  readConsumedActivationsRegistry,
  getTrialStatus,
  getEditionEntitlements,
  formatLicenseEditionBadge,
  getOrGenerateMachineId,
  MOBILE_MACHINE_ID_STORAGE_KEY,
  isValidMachineIdFormat,
  isMobileMachineId,
  registerDeviceOnLicense,
  resolveLicenseMaxDevices,
  sealLicenseCacheEnvelope,
  readSealedLicenseCacheEnvelope,
  LICENSE_BACKUP_STORAGE_KEY,
  saveVerifiedLicenseBackupToLocalStorage,
  readVerifiedLicenseBackupFromLocalStorage,
  readPersistedLicenseMultiLayer,
  syncLicenseAcrossAllLayers,
  MAX_TRIAL_DAYS,
  MAX_TRIAL_VOUCHERS,
} from './license.ts';
import {
  issueSignedLicenseV3,
  verifySignedLicenseV3,
  deriveActivationCode as keygenDeriveActivationCode,
} from '../../scripts/admin-license-keygen.ts';

function createTestKeyPair() {
  const kp = nacl.sign.keyPair();
  const publicKeyB64 = Buffer.from(kp.publicKey).toString('base64');
  return { kp, publicKeyB64 };
}

function withMockLocalStorage(fn: (store: Map<string, string>) => void) {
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
  try {
    fn(map);
  } finally {
    if (prev === undefined) delete (globalThis as any).localStorage;
    else (globalThis as any).localStorage = prev;
  }
}

test('Ed25519 asymmetric verification rejects forged, legacy symmetric, and bypass keys', () => {
  const { kp, publicKeyB64 } = createTestKeyPair();
  const { publicKeyB64: wrongPubB64 } = createTestKeyPair();
  const machineA = 'HV-HWID-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const machineB = 'HV-HWID-BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
  const owner = 'Sharma Traders';
  const nowMs = Date.UTC(2026, 5, 1, 10, 0, 0);

  // Legacy symmetric, wildcard, and hardcoded master bypass keys must ALL fail
  for (const legacyOrFakeKey of [
    'HV-KEY-2026-PAID',
    'HV-MASTER-2026-OWNER',
    'HV-FAKE-CRACK-9999',
    'HV-2026-PRO-9842-8871',
    'HV-LIC-V2.eyJjb21wYW55IjoiVEVTVElORyJ9.DEADBEEF',
    'SNA-LIC-V2.eyJjb21wYW55IjoiVEVTVElORyJ9.DEADBEEF',
  ]) {
    const res = validateLicenseKey(legacyOrFakeKey, owner, machineA, undefined, nowMs, { publicKeyB64 });
    assert.equal(res.isValid, false, `Expected ${legacyOrFakeKey} to be rejected`);
  }

  // Genuine Ed25519 HV-LIC-V3 cert issued for machineA succeeds on machineA
  const issued = issueSignedLicenseV3(kp, {
    clientName: owner,
    hwid: machineA,
    plan: 'PRO_PERPETUAL',
    mode: 'SINGLE_USER',
    nowMs,
  });
  assert.ok(issued.certificate.startsWith('HV-LIC-V3.'));
  assert.equal(issued.publicKeyB64, publicKeyB64);

  const validOnA = validateLicenseKey(issued.certificate, owner, machineA, undefined, nowMs, { publicKeyB64 });
  assert.equal(validOnA.isValid, true);
  assert.equal(validOnA.licenseType, 'PRO_PERPETUAL');

  // Cross-verify CLI verifySignedLicenseV3 helper
  const cliVerifyA = verifySignedLicenseV3(issued.certificate, publicKeyB64, machineA, nowMs);
  assert.equal(cliVerifyA.valid, true);

  // Fails when verified against wrong public key
  const wrongKeyVerify = validateLicenseKey(issued.certificate, owner, machineA, undefined, nowMs, {
    publicKeyB64: wrongPubB64,
  });
  assert.equal(wrongKeyVerify.isValid, false);

  // Fails when used on a different Machine ID
  const resOnB = validateLicenseKey(issued.certificate, owner, machineB, undefined, nowMs, { publicKeyB64 });
  assert.equal(resOnB.isValid, false);
  assert.ok(resOnB.message.includes('Machine ID mismatch'));
});

test('Rejects payload tampering on HV-LIC-V3 Ed25519 certificates', () => {
  const { kp, publicKeyB64 } = createTestKeyPair();
  const machineA = 'HV-HWID-CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
  const nowMs = Date.UTC(2026, 5, 10, 12, 0, 0);

  const issued = issueSignedLicenseV3(kp, {
    clientName: 'Apex Enterprises',
    gstinOrReg: '27AABCA1234F1Z5',
    hwid: machineA,
    plan: 'STANDARD_ANNUAL',
    validityDays: 365,
    nowMs,
  });

  // Tamper expiresAtMs / hwid in the Base64Url payload while keeping original signature
  const parts = issued.certificate.split('.');
  const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const decoded = JSON.parse(Buffer.from(b64 + '='.repeat((4 - (b64.length % 4)) % 4), 'base64').toString('utf8'));
  decoded.expiresAtMs = Date.UTC(2099, 11, 31);
  decoded.hwid = 'ANY_HARDWARE_ID';
  const tamperedPayloadB64Url = Buffer.from(JSON.stringify(decoded), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  const tamperedCert = `${parts[0]}.${tamperedPayloadB64Url}.${parts[2]}`;

  const parsedTampered = parseAndVerifySignedLicense(tamperedCert, machineA, nowMs, { publicKeyB64 });
  assert.equal(parsedTampered.isValid, false);
  assert.equal(parsedTampered.reason, 'INVALID_SIGNATURE');

  const legacyAlias = parseAndVerifyEncryptedLicenseString(tamperedCert, machineA, nowMs, publicKeyB64);
  assert.equal(legacyAlias.isValid, false);
});

test('Enforces Issued Registry REVOKED status and hardware binding', () => {
  const { kp, publicKeyB64 } = createTestKeyPair();
  const machineA = 'HV-HWID-EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE';
  const nowMs = Date.UTC(2026, 5, 15, 8, 0, 0);

  const issued = issueSignedLicenseV3(kp, {
    clientName: 'Verma Agencies',
    hwid: machineA,
    plan: 'PRO_PERPETUAL',
    nowMs,
  });

  const activeIssued = [
    {
      id: issued.payload.licenseId,
      clientName: 'Verma Agencies',
      licenseKey: issued.certificate,
      licenseMode: 'SINGLE_USER' as const,
      maxSeats: 1,
      issuedDate: '2026-06-15',
      status: 'ACTIVE' as const,
      machineId: machineA,
    },
  ];

  assert.equal(
    validateLicenseKey(issued.certificate, 'Verma Agencies', machineA, activeIssued, nowMs, { publicKeyB64 }).isValid,
    true
  );

  const revokedIssued = [{ ...activeIssued[0], status: 'REVOKED' as const }];
  const revokedRes = validateLicenseKey(issued.certificate, 'Verma Agencies', machineA, revokedIssued, nowMs, {
    publicKeyB64,
  });
  assert.equal(revokedRes.isValid, false);
  assert.ok(revokedRes.message.includes('REVOKED'));

  // Even inside getTrialStatus, a revoked cert in issuedLicenses locks the app on the current machine
  const currentMachine = getOrGenerateMachineId();
  const issuedForCurrent = issueSignedLicenseV3(kp, {
    clientName: 'Verma Agencies',
    hwid: currentMachine,
    plan: 'PRO_PERPETUAL',
    nowMs,
  });
  const statusRevoked = getTrialStatus(
    {
      trialStartDate: new Date(nowMs).toISOString(),
      isLicensed: true,
      licenseKey: issuedForCurrent.certificate,
      machineId: currentMachine,
      issuedLicenses: [
        {
          id: issuedForCurrent.payload.licenseId,
          clientName: 'Verma Agencies',
          licenseKey: issuedForCurrent.certificate,
          licenseMode: 'SINGLE_USER',
          maxSeats: 1,
          issuedDate: '2026-06-15',
          status: 'REVOKED',
          machineId: currentMachine,
        },
      ],
    },
    { vouchers: [], invoices: [], purchaseInvoices: [] },
    nowMs,
    { publicKeyB64 }
  );
  assert.equal(statusRevoked.isLicensed, false);
  assert.equal(statusRevoked.lockReason, 'LICENSE_REVOKED');
});

test('Detects forged isLicensed:true state in getTrialStatus and triggers VAULT_TAMPERED lock', () => {
  withMockLocalStorage(() => {
    const machineId = getOrGenerateMachineId();
    const nowMs = Date.UTC(2026, 6, 10, 12, 0, 0);

    // Attacker sets isLicensed: true in storage JSON without a real Ed25519 signature
    const forgedStateStatus = getTrialStatus(
      {
        trialStartDate: new Date(nowMs).toISOString(),
        isLicensed: true,
        licenseKey: 'HV-FAKE-KEY-BYPASS',
        machineId,
      },
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      nowMs
    );
    assert.equal(forgedStateStatus.isLicensed, false);
    assert.equal(forgedStateStatus.vaultTampered, true);
    assert.equal(forgedStateStatus.lockReason, 'VAULT_TAMPERED');
  });
});

test('Sealed localStorage license envelope rejects JSON/HMAC tampering', () => {
  withMockLocalStorage((store) => {
    const machineId = getOrGenerateMachineId();
    const nowMs = Date.UTC(2026, 6, 10, 12, 0, 0);

    sealLicenseCacheEnvelope(
      {
        maxObservedTimeMs: nowMs,
        lastVerifiedServerTimeMs: nowMs,
        trialStartDate: new Date(nowMs).toISOString(),
        license: null,
      },
      machineId
    );

    const validEnv = readSealedLicenseCacheEnvelope(machineId);
    assert.equal(validEnv.exists, true);
    assert.equal(validEnv.tampered, false);

    // Tamper payload in localStorage directly (e.g. extending trialStartDate)
    const raw = JSON.parse(store.get(LICENSE_ENVELOPE_STORAGE_KEY)!);
    raw.payload.trialStartDate = '2099-01-01T00:00:00.000Z';
    store.set(LICENSE_ENVELOPE_STORAGE_KEY, JSON.stringify(raw));

    const tamperedEnv = readSealedLicenseCacheEnvelope(machineId);
    assert.equal(tamperedEnv.exists, true);
    assert.equal(tamperedEnv.tampered, true);

    const lockedStatus = getTrialStatus(undefined, { vouchers: [], invoices: [], purchaseInvoices: [] }, nowMs);
    assert.equal(lockedStatus.vaultTampered, true);
    assert.equal(lockedStatus.lockReason, 'VAULT_TAMPERED');
  });
});

test('Detects system-clock rollback tampering and locks trial/timed licenses immediately', () => {
  withMockLocalStorage((store) => {
    const startMs = Date.UTC(2026, 4, 10, 10, 0, 0);
    const day12Ms = startMs + 12 * 24 * 60 * 60 * 1000;
    const rolledBackDay2Ms = startMs + 2 * 24 * 60 * 60 * 1000;

    const license = {
      trialStartDate: new Date(startMs).toISOString(),
      lastKnownTimestamp: new Date(day12Ms).toISOString(),
      isLicensed: false,
      machineId: getOrGenerateMachineId(),
    };

    const normalDay12 = getTrialStatus(license, { vouchers: [], invoices: [], purchaseInvoices: [] }, day12Ms);
    assert.equal(normalDay12.isTrialExpired, true);
    assert.equal(normalDay12.clockTampered, false);

    // User rolls clock backwards -> anti-tamper lock triggers!
    const tampered = getTrialStatus(license, { vouchers: [], invoices: [], purchaseInvoices: [] }, rolledBackDay2Ms);
    assert.equal(tampered.clockTampered, true);
    assert.equal(tampered.isTrialExpired, true);
    assert.equal(tampered.isLicensed, false);
    assert.equal(tampered.lockReason, 'CLOCK_TAMPERED');
    assert.equal(store.get(CLOCK_WATERMARK_STORAGE_KEY), String(day12Ms));
  });
});

test('Enforces 7-day AND 50-voucher limits in Trial mode and Machine Mismatch check on copied DB', () => {
  withMockLocalStorage(() => {
    const { kp, publicKeyB64 } = createTestKeyPair();
    const startMs = Date.UTC(2026, 4, 1, 9, 0, 0);
    const currentMachine = getOrGenerateMachineId();

    const trialLic = {
      trialStartDate: new Date(startMs).toISOString(),
      lastKnownTimestamp: new Date(startMs).toISOString(),
      isLicensed: false,
      machineId: currentMachine,
    };

    const makeItems = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `x_${i}` })) as any[];
    const activeStatus = getTrialStatus(
      trialLic,
      { vouchers: makeItems(5), invoices: makeItems(3), purchaseInvoices: makeItems(2) },
      startMs + 2 * 86400000
    );
    assert.equal(activeStatus.isTrialExpired, false);
    assert.equal(activeStatus.daysRemaining, MAX_TRIAL_DAYS - 2);
    assert.equal(activeStatus.vouchersUsed, 10);
    assert.equal(activeStatus.vouchersRemaining, MAX_TRIAL_VOUCHERS - 10);

    const voucherCapStatus = getTrialStatus(
      trialLic,
      { vouchers: makeItems(30), invoices: makeItems(15), purchaseInvoices: makeItems(5) },
      startMs + 2 * 86400000
    );
    assert.equal(voucherCapStatus.isTrialExpired, true);
    assert.equal(voucherCapStatus.lockReason, 'TRIAL_VOUCHERS_EXCEEDED');

    // Genuine Ed25519 cert issued for ANOTHER PC fails cleanly with MACHINE_MISMATCH
    const otherMachine = 'HV-HWID-9999999999999999999999999999999999999999999999999999999999999999';
    const otherPcCert = issueSignedLicenseV3(kp, {
      clientName: 'Copied Shop',
      hwid: otherMachine,
      plan: 'PRO_PERPETUAL',
      nowMs: startMs,
    });
    const copiedStatus = getTrialStatus(
      {
        trialStartDate: new Date(startMs).toISOString(),
        isLicensed: true,
        licenseKey: otherPcCert.certificate,
        machineId: otherMachine,
        licenseMode: 'SINGLE_USER',
      },
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      startMs + 2 * 86400000,
      { publicKeyB64 }
    );
    assert.equal(copiedStatus.machineMismatch, true);
    assert.equal(copiedStatus.isLicensed, false);
    assert.equal(copiedStatus.lockReason, 'MACHINE_MISMATCH');
  });
});

test('activateLicenseOnMachine binds strictly to current Machine ID and starts signed 365-day countdown', () => {
  withMockLocalStorage(() => {
    const { kp, publicKeyB64 } = createTestKeyPair();
    const currentMachine = getOrGenerateMachineId();
    const activationNowMs = Date.UTC(2026, 6, 1, 10, 0, 0);

    const annualCert = issueSignedLicenseV3(kp, {
      clientName: 'Patel Pharma',
      hwid: currentMachine,
      plan: 'STANDARD_ANNUAL',
      validityDays: 365,
      nowMs: activationNowMs,
    });
    assert.match(annualCert.activationCode, /^ACT-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
    assert.equal(annualCert.activationCode, deriveActivationCode(annualCert.certificate, currentMachine));
    assert.equal(annualCert.activationCode, keygenDeriveActivationCode(annualCert.certificate));

    const res = activateLicenseOnMachine({
      inputKey: annualCert.certificate,
      activationCode: annualCert.activationCode,
      registeredOwner: 'Patel Pharma',
      currentMachineId: currentMachine,
      nowMs: activationNowMs,
      publicKeyB64,
    });

    assert.equal(res.success, true);
    assert.ok(res.license);
    assert.equal(res.license.machineId, currentMachine);
    assert.equal(res.license.licenseType, 'STANDARD_ANNUAL');
    assert.equal(res.license.validityDays, 365);
    assert.equal(res.license.licenseSerial, annualCert.payload.licenseId);

    const statusDay100 = getTrialStatus(
      res.license,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      activationNowMs + 100 * 86400000,
      { publicKeyB64 }
    );
    assert.equal(statusDay100.isLicensed, true);
    assert.equal(statusDay100.daysElapsed, 100);
    assert.equal(statusDay100.daysRemaining, 265);

    // Attempting to extend license.expiryDate locally cannot bypass signed payload.expiresAtMs!
    const spoofedExpiryLicense = {
      ...res.license,
      expiryDate: '2099-12-31',
      expiresAtIso: '2099-12-31T23:59:59.000Z',
    };
    const statusExpired = getTrialStatus(
      spoofedExpiryLicense,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      activationNowMs + 366 * 86400000,
      { publicKeyB64 }
    );
    assert.equal(statusExpired.isLicensed, false);
    assert.equal(statusExpired.lockReason, 'LICENSE_EXPIRED');
    assert.equal(statusExpired.daysRemaining, 0);
  });
});

test('Security hardening: client bundle, Electron main/preload, and packaging contain zero private keys or hardcoded secrets', () => {
  const root = process.cwd();
  const licenseTs = fs.readFileSync(path.join(root, 'src/utils/license.ts'), 'utf8');
  const mainJs = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(root, 'electron/preload.js'), 'utf8');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const electronPkg = JSON.parse(fs.readFileSync(path.join(root, 'electron/package.json'), 'utf8'));
  const buildBat = fs.readFileSync(path.join(root, 'scripts/build-windows-exe.bat'), 'utf8');

  // Client license.ts MUST NOT contain symmetric salts, private key signing, or hardcoded demo bypass keys
  assert.equal(/SNA_SECRET_SALT/.test(licenseTs), false);
  assert.equal(/HV-KEY-2026-PAID/.test(licenseTs), false);
  assert.equal(/generateVendorLicenseKey/.test(licenseTs), false);
  assert.ok(licenseTs.includes(DEFAULT_VENDOR_ED25519_PUBLIC_KEY_B64));
  assert.ok(licenseTs.includes('nacl.sign.detached.verify'));

  // Electron main.js & preload.js hardening assertions
  assert.equal(electronPkg.type, 'commonjs');
  assert.equal(/VAULT_ENCRYPTION_SECRET/.test(mainJs), false);
  assert.equal(/HWID-HV-2026-DESKTOP-0001/.test(mainJs), false);
  assert.ok(mainJs.includes("app.getPath('userData')"));
  assert.ok(mainJs.includes('scryptSync'));
  assert.ok(mainJs.includes('aes-256-gcm'));
  assert.ok(mainJs.includes('readPrimaryDiskSerial'));
  assert.ok(mainJs.includes('readCpuProcessorId'));
  assert.ok(mainJs.includes('readSystemBoardUuid'));
  assert.ok(mainJs.includes('sandbox: true'));
  assert.ok(mainJs.includes('devTools: false'));
  assert.ok(mainJs.includes('nacl.sign.detached.verify'));
  assert.ok(preloadJs.includes('Object.freeze'));
  assert.ok(preloadJs.includes('hisabvedaDesktop'));

  // Packaging ASAR + obfuscation + exclusion of keygen script, server mailer & source files
  assert.equal(pkgJson.build.asar, true);
  assert.ok(Array.isArray(pkgJson.build.files));
  assert.ok(pkgJson.build.files.includes('dist/**/*'));
  assert.ok(pkgJson.build.files.includes('!server/**/*'));
  assert.ok(pkgJson.build.files.some((f: string) => f.includes('!scripts/admin-license-keygen') || f === '!scripts/**/*'));
  assert.ok(buildBat.includes('obfuscate-build.mjs'));
  assert.ok(fs.existsSync(path.join(root, 'public/hv-icon.ico')));

  // Auto-license mailer reads signing key from env, never embeds it in client, and enforces persistence in main.js + storage.ts
  const mailerJs = fs.readFileSync(path.join(root, 'server/auto-license-mailer.js'), 'utf8');
  const storageTs = fs.readFileSync(path.join(root, 'src/utils/storage.ts'), 'utf8');
  assert.ok(mailerJs.includes('process.env.PRIVATE_KEY'));
  assert.ok(mailerJs.includes('escapeHtml'));
  assert.ok(mailerJs.includes('isRateLimited'));
  assert.equal(/HV-LIC-V3\./.test(mailerJs), true);
  assert.ok(mainJs.includes('authoritativeLicense'));
  assert.ok(mainJs.includes('syncLicenseToVault'));
  assert.ok(mainJs.includes("ipcMain.on('hv:flush-sync'"));
  assert.ok(storageTs.includes('resolveAuthoritativeLicense'));
});

test('Auto-license mailer rejects invalid HTTP method, validates fields, and signs compatible HV-LIC-V3 certificates', async () => {
  const { handleLicenseRequest, signLicenseCertificate } = await import('../../server/auto-license-mailer.js');
  const makeRes = () => {
    const out: { statusCode: number; headers: Record<string, string>; body: any; ended: boolean } = {
      statusCode: 200,
      headers: {},
      body: null,
      ended: false,
    };
    const resObj: any = {
      set statusCode(code: number) {
        out.statusCode = code;
      },
      get statusCode() {
        return out.statusCode;
      },
      setHeader: (k: string, v: string) => {
        out.headers[k] = v;
      },
      status: (code: number) => {
        out.statusCode = code;
        return {
          json: (payload: any) => {
            out.body = payload;
            out.ended = true;
          },
        };
      },
      end: (raw?: string) => {
        out.ended = true;
        if (raw) out.body = JSON.parse(raw);
      },
    };
    return { out, res: resObj };
  };

  const getMock = makeRes();
  await handleLicenseRequest({ method: 'GET', headers: {} } as any, getMock.res as any);
  assert.equal(getMock.out.statusCode, 405);

  const badHwidMock = makeRes();
  await handleLicenseRequest(
    {
      method: 'POST',
      headers: { 'x-forwarded-for': '127.0.0.99' },
      body: {
        fullName: 'Test Traders',
        email: 'owner@example.com',
        mobile: '+91 9876543210',
        plan: 'STANDARD_ANNUAL',
        machineId: 'INVALID-ID',
      },
    } as any,
    badHwidMock.res as any
  );
  assert.equal(badHwidMock.out.statusCode, 400);
  assert.match(String(badHwidMock.out.body?.error || ''), /Machine ID/i);

  // Verify signLicenseCertificate produces a valid HV-LIC-V3 token accepted by client verifier
  const { kp, publicKeyB64 } = createTestKeyPair();
  const prevKey = process.env.PRIVATE_KEY;
  process.env.PRIVATE_KEY = Buffer.from(kp.secretKey.slice(0, 32)).toString('base64');
  try {
    const hwid = 'HV-HWID-1234567890ABCDEF1234567890ABCDEF';
    const signed = signLicenseCertificate({
      fullName: 'Mail Customer Traders',
      machineId: hwid,
      plan: 'PRO_PERPETUAL',
      mode: 'SINGLE_USER',
      maxSeats: 1,
    });
    assert.ok(signed.certificate.startsWith('HV-LIC-V3.'));
    const verified = verifySignedLicenseV3(signed.certificate, publicKeyB64, hwid);
    assert.equal(verified.valid, true);
    assert.equal(verified.payload?.plan, 'PRO_PERPETUAL');
    assert.equal(verified.payload?.clientName, 'Mail Customer Traders');
  } finally {
    if (prevKey === undefined) delete process.env.PRIVATE_KEY;
    else process.env.PRIVATE_KEY = prevKey;
  }
});

test('Electron main.js prevents unlicensed flush-sync or workspace save from downgrading active license', () => {
  const mainJs = fs.readFileSync(path.join(process.cwd(), 'electron/main.js'), 'utf8');
  assert.ok(mainJs.includes('authoritativeLicense'));
  assert.ok(mainJs.includes('verifySignedLicenseInMain'));
  assert.ok(mainJs.includes("ipcMain.handle('hv:save-license'"));
  assert.ok(mainJs.includes("ipcMain.handle('hv:save-workspace'"));
});

test('Dual-layer activation requires matching ACT-XXXX-XXXX code and enforces single-use against file reset/copy', async () => {
  const { signLicenseCertificate, deriveActivationCode: mailerDeriveActivationCode } = await import('../../server/auto-license-mailer.js');
  withMockLocalStorage((store) => {
    const { kp, publicKeyB64 } = createTestKeyPair();
    const currentMachine = getOrGenerateMachineId();
    const nowMs = Date.UTC(2026, 7, 1, 11, 0, 0);

    const certA = issueSignedLicenseV3(kp, {
      clientName: 'Dual Layer Traders',
      hwid: currentMachine,
      plan: 'PRO_PERPETUAL',
      nowMs,
    });
    const certB = issueSignedLicenseV3(kp, {
      clientName: 'Dual Layer Traders',
      hwid: currentMachine,
      plan: 'PRO_PERPETUAL',
      nowMs,
    });

    // Verify mailer matches the same ACT-XXXX-XXXX deterministic format
    const prevKey = process.env.PRIVATE_KEY;
    process.env.PRIVATE_KEY = Buffer.from(kp.secretKey.slice(0, 32)).toString('base64');
    try {
      const mailed = signLicenseCertificate({
        fullName: 'Mailer Dual Layer',
        machineId: currentMachine,
        plan: 'STANDARD_ANNUAL',
        mode: 'SINGLE_USER',
        maxSeats: 1,
      });
      assert.equal(mailed.activationCode, deriveActivationCode(mailed.certificate, currentMachine));
      assert.equal(mailed.activationCode, mailerDeriveActivationCode(mailed.certificate));
    } finally {
      if (prevKey === undefined) delete process.env.PRIVATE_KEY;
      else process.env.PRIVATE_KEY = prevKey;
    }

    // 1. Missing activation code must fail
    const missingCode = activateLicenseOnMachine({
      inputKey: certA.certificate,
      activationCode: '',
      registeredOwner: 'Dual Layer Traders',
      currentMachineId: currentMachine,
      nowMs,
      publicKeyB64,
    });
    assert.equal(missingCode.success, false);
    assert.match(missingCode.message, /Activation Code/i);

    // 2. Activation code from another certificate must fail
    const swappedCode = activateLicenseOnMachine({
      inputKey: certA.certificate,
      activationCode: certB.activationCode,
      registeredOwner: 'Dual Layer Traders',
      currentMachineId: currentMachine,
      nowMs,
      publicKeyB64,
    });
    assert.equal(swappedCode.success, false);
    assert.match(swappedCode.message, /Invalid Activation Code/i);

    // 3. Valid pair (certA + certA.activationCode normalized without hyphens/lowercase) activates & consumes serial
    const validRes = activateLicenseOnMachine({
      inputKey: certA.certificate,
      activationCode: certA.activationCode.toLowerCase().replace(/-/g, ''),
      registeredOwner: 'Dual Layer Traders',
      currentMachineId: currentMachine,
      nowMs,
      publicKeyB64,
    });
    assert.equal(validRes.success, true);
    assert.ok(store.get(CONSUMED_ACTIVATIONS_STORAGE_KEY));

    const consumedReg = readConsumedActivationsRegistry(currentMachine);
    assert.equal(consumedReg.tampered, false);
    assert.equal(consumedReg.entries.length, 1);
    assert.equal(consumedReg.entries[0].licenseId, certA.payload.licenseId);

    // 4. Even if sealed license envelope / workspace is deleted/reset, reusing consumed certA + activationCode fails!
    store.delete(LICENSE_ENVELOPE_STORAGE_KEY);
    const replayAfterReset = activateLicenseOnMachine({
      inputKey: certA.certificate,
      activationCode: certA.activationCode,
      registeredOwner: 'Dual Layer Traders',
      currentMachineId: currentMachine,
      nowMs: nowMs + 60_000,
      publicKeyB64,
    });
    assert.equal(replayAfterReset.success, false);
    assert.match(replayAfterReset.message, /already been used/i);

    // 5. A newly issued certificate (certB + certB.activationCode) succeeds cleanly
    const upgradeRes = activateLicenseOnMachine({
      inputKey: certB.certificate,
      activationCode: certB.activationCode,
      registeredOwner: 'Dual Layer Traders',
      currentMachineId: currentMachine,
      nowMs: nowMs + 120_000,
      publicKeyB64,
    });
    assert.equal(upgradeRes.success, true);

    // 6. Tampering with encrypted consumed registry triggers VAULT_TAMPERED in getTrialStatus
    const rawConsumed = JSON.parse(store.get(CONSUMED_ACTIVATIONS_STORAGE_KEY)!);
    rawConsumed.ct = 'AAAA' + rawConsumed.ct.slice(4);
    store.set(CONSUMED_ACTIVATIONS_STORAGE_KEY, JSON.stringify(rawConsumed));
    const tamperedStatus = getTrialStatus(upgradeRes.license, { vouchers: [], invoices: [], purchaseInvoices: [] }, nowMs + 180_000, { publicKeyB64 });
    assert.equal(tamperedStatus.vaultTampered, true);
    assert.equal(tamperedStatus.lockReason, 'VAULT_TAMPERED');

    // 7. Tampering with BOTH consumed registry and sealed envelope is automatically overwritten/reset
    //    when a valid new HV-LIC-V3 certificate + ACT-XXXX-XXXX code matching the current Machine ID is activated.
    store.set(LICENSE_ENVELOPE_STORAGE_KEY, '{"payload":{"v":1},"hmac":"DEADBEAF"}');
    const certRecovery = issueSignedLicenseV3(kp, {
      clientName: 'Dual Layer Traders',
      hwid: currentMachine,
      plan: 'PRO_PERPETUAL',
      nowMs: nowMs + 200_000,
    });
    const recoveryRes = activateLicenseOnMachine({
      inputKey: certRecovery.certificate,
      activationCode: certRecovery.activationCode,
      registeredOwner: 'Dual Layer Traders',
      currentMachineId: currentMachine,
      existingLicense: { ...upgradeRes.license!, vaultTampered: true },
      nowMs: nowMs + 240_000,
      publicKeyB64,
    });
    assert.equal(recoveryRes.success, true);
    assert.ok(recoveryRes.license);
    assert.equal(recoveryRes.license!.vaultTampered, false);

    const cleanReg = readConsumedActivationsRegistry(currentMachine);
    assert.equal(cleanReg.tampered, false);
    assert.equal(cleanReg.entries.length, 1);
    assert.equal(cleanReg.entries[0].licenseId, certRecovery.payload.licenseId);

    const cleanEnv = readSealedLicenseCacheEnvelope(currentMachine);
    assert.equal(cleanEnv.exists, true);
    assert.equal(cleanEnv.tampered, false);

    const recoveredStatus = getTrialStatus(
      recoveryRes.license,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      nowMs + 300_000,
      { publicKeyB64 }
    );
    assert.equal(recoveredStatus.isLicensed, true);
    assert.equal(recoveredStatus.vaultTampered, false);
    assert.equal(recoveredStatus.lockReason, 'NONE');
  });
});

test('First-launch automatic 7-day free trial starts unlocked, seals start timestamp, and auto-locks after 7 days or clock rollback', () => {
  withMockLocalStorage((store) => {
    const startMs = Date.UTC(2026, 8, 1, 9, 0, 0);
    const currentMachine = getOrGenerateMachineId();

    // 1. Fresh first launch without prior license: automatically starts 7-day free trial (unlocked)
    const initialStatus = getTrialStatus(undefined, { vouchers: [], invoices: [], purchaseInvoices: [] }, startMs);
    assert.equal(initialStatus.isLicensed, false);
    assert.equal(initialStatus.isTrialExpired, false);
    assert.equal(initialStatus.daysRemaining, MAX_TRIAL_DAYS);
    assert.equal(initialStatus.lockReason, 'NONE');
    assert.ok(store.get(LICENSE_ENVELOPE_STORAGE_KEY), 'Initial trial envelope should be sealed immediately on first launch');

    const sealed = readSealedLicenseCacheEnvelope(currentMachine);
    assert.equal(sealed.exists, true);
    assert.equal(sealed.tampered, false);
    assert.equal(sealed.envelope?.trialStartDate, new Date(startMs).toISOString());

    // 2. Day 4 (3 days elapsed): still active with 4 days remaining
    const midTrial = getTrialStatus(undefined, { vouchers: [], invoices: [], purchaseInvoices: [] }, startMs + 3 * 86400000);
    assert.equal(midTrial.isTrialExpired, false);
    assert.equal(midTrial.daysElapsed, 3);
    assert.equal(midTrial.daysRemaining, 4);
    assert.equal(midTrial.lockReason, 'NONE');

    // 3. System clock rollback before observed high-water mark triggers automatic tamper lock
    const rolledBack = getTrialStatus(undefined, { vouchers: [], invoices: [], purchaseInvoices: [] }, startMs + 1 * 86400000);
    assert.equal(rolledBack.clockTampered, true);
    assert.equal(rolledBack.isTrialExpired, true);
    assert.equal(rolledBack.lockReason, 'CLOCK_TAMPERED');

    // 4. After 7 full days elapsed: trial auto-locks with TRIAL_DAYS_EXPIRED
    const expiredTrial = getTrialStatus(undefined, { vouchers: [], invoices: [], purchaseInvoices: [] }, startMs + MAX_TRIAL_DAYS * 86400000);
    assert.equal(expiredTrial.isTrialExpired, true);
    assert.equal(expiredTrial.daysRemaining, 0);
    assert.equal(expiredTrial.lockReason, 'TRIAL_DAYS_EXPIRED');
  });
});

test('Electron main.js persists consumedSerials in vault and supports external WhatsApp/mailto links', () => {
  const mainJs = fs.readFileSync(path.join(process.cwd(), 'electron/main.js'), 'utf8');
  const preloadJs = fs.readFileSync(path.join(process.cwd(), 'electron/preload.js'), 'utf8');
  assert.ok(mainJs.includes('consumedSerials'));
  assert.ok(mainJs.includes('hisabveda-license.json'));
  assert.ok(mainJs.includes("ipcMain.handle('save-license'"));
  assert.ok(mainJs.includes("ipcMain.handle('load-license'"));
  assert.ok(mainJs.includes("ipcMain.on('hv:load-license-sync'"));
  assert.ok(mainJs.includes('setWindowOpenHandler'));
  assert.ok(mainJs.includes("ipcMain.handle('hv:open-external'"));
  assert.ok(preloadJs.includes('invalidateBootstrapCache'));
  assert.ok(preloadJs.includes("ipcRenderer.invoke('save-license'"));
  assert.ok(preloadJs.includes("ipcRenderer.invoke('load-license'"));
  assert.ok(preloadJs.includes("ipcRenderer.sendSync('hv:load-license-sync'"));
});

test('Multi-layer license sync restores verified HV-LIC-V3 license after origin/workspace wipe and rejects forged backups', async () => {
  const { kp, publicKeyB64 } = createTestKeyPair();
  const machineId = getOrGenerateMachineId();
  const nowMs = Date.now();
  const issued = issueSignedLicenseV3(kp, {
    clientName: 'Persist Enterprises',
    hwid: machineId,
    plan: 'STANDARD_ANNUAL',
    mode: 'SINGLE_USER',
    validityDays: 365,
    nowMs,
  });
  const activationCode = deriveActivationCode(issued.certificate, machineId);

  let recoveredFromBackup: ReturnType<typeof readVerifiedLicenseBackupFromLocalStorage> = null;
  let restoredSync: Awaited<ReturnType<typeof syncLicenseAcrossAllLayers>> | null = null;
  let rejectedForged: ReturnType<typeof readPersistedLicenseMultiLayer> | null = null;

  withMockLocalStorage((store) => {
    const activation = activateLicenseOnMachine({
      inputKey: issued.certificate,
      activationCode,
      registeredOwner: 'Persist Enterprises',
      currentMachineId: machineId,
      nowMs,
      publicKeyB64,
    });
    assert.equal(activation.success, true);
    assert.ok(activation.license);

    assert.equal(saveVerifiedLicenseBackupToLocalStorage(activation.license, machineId, publicKeyB64), true);
    assert.ok(store.get(LICENSE_BACKUP_STORAGE_KEY));

    // Simulate origin switch / workspace clear where sealed envelope was reset but backup or cloud exists
    store.delete(LICENSE_ENVELOPE_STORAGE_KEY);
    recoveredFromBackup = readVerifiedLicenseBackupFromLocalStorage(machineId, publicKeyB64);
    assert.ok(recoveredFromBackup?.isLicensed);
    assert.equal(recoveredFromBackup?.licenseKey, issued.certificate);

    const multi = readPersistedLicenseMultiLayer(null, { publicKeyB64 });
    assert.ok(multi.license?.isLicensed);
    assert.equal(multi.source, 'local-backup');

    // Forged unverified license object must never be accepted by multi-layer reader
    store.clear();
    rejectedForged = readPersistedLicenseMultiLayer(
      {
        trialStartDate: new Date(nowMs).toISOString(),
        isLicensed: true,
        licenseKey: 'HV-LIC-V3.FORGED.SIG',
        registeredOwner: 'Spoofer',
        machineId,
        licenseType: 'PRO_PERPETUAL',
        lastKnownTimestamp: new Date(nowMs).toISOString(),
        clockTamperDetected: false,
      },
      { publicKeyB64 }
    );
  });

  assert.equal(rejectedForged?.license, null);

  // Async cloud layer fallback recovery
  await new Promise<void>((resolve) => {
    withMockLocalStorage(() => {
      syncLicenseAcrossAllLayers(null, {
        publicKeyB64,
        fetchCloudLicense: async () => ({
          trialStartDate: new Date(nowMs).toISOString(),
          trialActivated: true,
          isLicensed: true,
          licenseKey: issued.certificate,
          registeredOwner: 'Persist Enterprises',
          machineId,
          licenseType: 'STANDARD_ANNUAL',
          lastKnownTimestamp: new Date(nowMs).toISOString(),
          clockTamperDetected: false,
        }),
      })
        .then((res) => {
          restoredSync = res;
          resolve();
        })
        .catch(() => resolve());
    });
  });

  assert.equal(restoredSync?.license?.isLicensed, true);
  assert.equal(restoredSync?.restoredFrom, 'firebase-cloud');
});

test('Encodes Starter / Business Pro / CA & Enterprise editions & validities inside signed HV-LIC-V3 certificates and enforces entitlements', () => {
  withMockLocalStorage(() => {
    const { kp, publicKeyB64 } = createTestKeyPair();
    const machineId = getOrGenerateMachineId();
    const nowMs = Date.UTC(2026, 9, 1, 10, 0, 0);

    // 1. Starter Edition + Annual License
    const starterIssued = issueSignedLicenseV3(kp, {
      clientName: 'Kirana Mart',
      hwid: machineId,
      edition: 'STARTER',
      validity: 'ANNUAL',
      nowMs,
    });
    assert.equal(starterIssued.payload.edition, 'STARTER');
    assert.equal(starterIssued.payload.validity, 'ANNUAL');
    assert.equal(starterIssued.payload.mode, 'SINGLE_USER');
    assert.equal(starterIssued.payload.maxSeats, 1);

    const starterAct = activateLicenseOnMachine({
      inputKey: starterIssued.certificate,
      activationCode: starterIssued.activationCode,
      registeredOwner: 'Kirana Mart',
      currentMachineId: machineId,
      nowMs,
      publicKeyB64,
    });
    assert.equal(starterAct.success, true);
    assert.equal(starterAct.license?.licenseEdition, 'STARTER');
    assert.equal(starterAct.license?.licenseValidity, 'ANNUAL');

    const starterStatus = getTrialStatus(starterAct.license, { vouchers: [], invoices: [], purchaseInvoices: [] }, nowMs, {
      publicKeyB64,
    });
    assert.equal(starterStatus.editionBadge, 'Starter Edition — Annual License (1 Year)');

    const starterEnt = getEditionEntitlements(starterAct.license, { vouchers: [], invoices: [], purchaseInvoices: [] }, nowMs, {
      publicKeyB64,
    });
    assert.equal(starterEnt.edition, 'STARTER');
    assert.equal(starterEnt.maxCompanies, 1);
    assert.equal(starterEnt.maxSeats, 1);
    assert.equal(starterEnt.allowMultiCompany, false);
    assert.equal(starterEnt.allowAiScanner, false);
    assert.equal(starterEnt.allowPayroll, false);
    assert.equal(starterEnt.allowEWayBill, false);
    assert.equal(starterEnt.allowMultiDeviceLiveSync, false);
    assert.equal(starterEnt.allowTdsAndGstr2b, false);

    // 2. Tampering edition inside STARTER cert payload must fail Ed25519 signature verification
    const parts = starterIssued.certificate.split('.');
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const decoded = JSON.parse(Buffer.from(b64 + '='.repeat((4 - (b64.length % 4)) % 4), 'base64').toString('utf8'));
    decoded.edition = 'ENTERPRISE';
    const tamperedB64Url = Buffer.from(JSON.stringify(decoded), 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    const tamperedVerify = parseAndVerifySignedLicense(`${parts[0]}.${tamperedB64Url}.${parts[2]}`, machineId, nowMs, {
      publicKeyB64,
    });
    assert.equal(tamperedVerify.isValid, false);
    assert.equal(tamperedVerify.reason, 'INVALID_SIGNATURE');

    // 3. Business Pro Edition + Lifetime License
    const proIssued = issueSignedLicenseV3(kp, {
      clientName: 'Apex Distributors',
      hwid: machineId,
      edition: 'BUSINESS',
      validity: 'LIFETIME',
      nowMs,
    });
    const proAct = activateLicenseOnMachine({
      inputKey: proIssued.certificate,
      activationCode: proIssued.activationCode,
      registeredOwner: 'Apex Distributors',
      currentMachineId: machineId,
      nowMs: nowMs + 1000,
      publicKeyB64,
    });
    assert.equal(proAct.success, true);
    assert.equal(proAct.license?.licenseEdition, 'BUSINESS');
    assert.equal(proAct.license?.licenseValidity, 'LIFETIME');

    const proEnt = getEditionEntitlements(proAct.license, { vouchers: [], invoices: [], purchaseInvoices: [] }, nowMs + 1000, {
      publicKeyB64,
    });
    assert.equal(proEnt.badgeText, 'Business Pro Edition — Lifetime License');
    assert.equal(proEnt.allowMultiCompany, true);
    assert.equal(proEnt.allowMultiCounterSync, true);
    assert.equal(proEnt.allowAiScanner, true);
    assert.equal(proEnt.allowPayroll, true);
    assert.equal(proEnt.allowEWayBill, true);
    assert.equal(proEnt.allowMultiDeviceLiveSync, false);
    assert.equal(proEnt.allowTdsAndGstr2b, false);

    // 4. CA & Enterprise Suite + 7-Day Trial
    const entIssued = issueSignedLicenseV3(kp, {
      clientName: 'Gupta & Co Chartered Accountants',
      hwid: machineId,
      edition: 'ENTERPRISE',
      validity: 'TRIAL',
      nowMs,
    });
    const entAct = activateLicenseOnMachine({
      inputKey: entIssued.certificate,
      activationCode: entIssued.activationCode,
      registeredOwner: 'Gupta & Co Chartered Accountants',
      currentMachineId: machineId,
      nowMs: nowMs + 2000,
      publicKeyB64,
    });
    assert.equal(entAct.success, true);
    assert.equal(entAct.license?.licenseEdition, 'ENTERPRISE');
    assert.equal(entAct.license?.licenseValidity, 'TRIAL');

    const entStatus = getTrialStatus(entAct.license, { vouchers: [], invoices: [], purchaseInvoices: [] }, nowMs + 2000, {
      publicKeyB64,
    });
    assert.equal(entStatus.daysRemaining, 7);
    assert.equal(formatLicenseEditionBadge('ENTERPRISE', 'TRIAL'), 'CA & Enterprise Suite — 7-Day Trial');

    const entEnt = getEditionEntitlements(entAct.license, { vouchers: [], invoices: [], purchaseInvoices: [] }, nowMs + 2000, {
      publicKeyB64,
    });
    assert.equal(entEnt.allowMultiCompany, true);
    assert.equal(entEnt.allowAiScanner, true);
    assert.equal(entEnt.allowPayroll, true);
    assert.equal(entEnt.allowEWayBill, true);
    assert.equal(entEnt.allowMultiDeviceLiveSync, true);
    assert.equal(entEnt.allowTdsAndGstr2b, true);
  });
});

test('Electron startup bundle resolution includes ../dist/index.html, app.asar fallbacks, HashRouter safety, and vite.config base ./', () => {
  const viteConfig = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
  assert.match(viteConfig, /base:\s*['"]\.\/['"]/);

  const mainJs = fs.readFileSync(path.resolve(process.cwd(), 'electron/main.js'), 'utf8');
  assert.match(mainJs, /function resolveLocalIndexHtmlCandidates\(/);
  assert.match(mainJs, /path\.join\(__dirname,\s*['"]\.\.\/dist\/index\.html['"]\)/);
  assert.match(mainJs, /app\.asar/);
  assert.match(mainJs, /loadFile\(localPath,\s*\{\s*hash:\s*['"]\/['"]\s*\}\)/);
  assert.match(mainJs, /https:\/\/hisabveda\.com/);
  assert.match(mainJs, /if\s*\(isMainFrame\s*===\s*false\)\s*return;/);
});

test('Validates Mobile Machine ID (HV-MOB-XXXXXX) and enforces 1/3/5 multi-device license tiers', () => {
  withMockLocalStorage((store) => {
    const { kp, publicKeyB64 } = createTestKeyPair();
    const nowMs = Date.UTC(2026, 10, 1, 12, 0, 0);
    const mobileId = 'HV-MOB-9K4P2X';
    const desktopId = 'HV-HWID-1111111111111111111111111111111111111111111111111111111111111111';

    assert.equal(isMobileMachineId(mobileId), true);
    assert.equal(isValidMachineIdFormat(mobileId), true);
    assert.equal(isValidMachineIdFormat(desktopId), true);
    assert.equal(isValidMachineIdFormat('HV-MOB-12'), false);

    // Issue a 3-Device Business License bound to a mobile machine ID (or multi-device pool)
    const threeDevCert = issueSignedLicenseV3(kp, {
      clientName: 'Hotel Taj Palace',
      hwid: mobileId,
      edition: 'BUSINESS',
      validity: 'ANNUAL',
      maxDevices: 3,
      nowMs,
    });
    assert.equal(threeDevCert.payload.maxDevices, 3);

    const actRes = activateLicenseOnMachine({
      inputKey: threeDevCert.certificate,
      activationCode: threeDevCert.activationCode,
      registeredOwner: 'Hotel Taj Palace',
      currentMachineId: mobileId,
      nowMs,
      publicKeyB64,
    });
    assert.equal(actRes.success, true);
    assert.ok(actRes.license);
    assert.equal(actRes.license.maxDevices, 3);

    // Register Device 2 and Device 3 cleanly
    const reg2 = registerDeviceOnLicense(actRes.license, 'HV-MOB-DEV002', 'Counter Tab 2', nowMs + 1000);
    assert.equal(reg2.exceeded, false);
    assert.equal(reg2.activeDeviceCount, 2);

    const reg3 = registerDeviceOnLicense(reg2.license, desktopId, 'Office Desktop', nowMs + 2000);
    assert.equal(reg3.exceeded, false);
    assert.equal(reg3.activeDeviceCount, 3);

    // 4th device exceeds 3-device limit
    const reg4 = registerDeviceOnLicense(reg3.license, 'HV-MOB-DEV004', 'Phone 4', nowMs + 3000);
    assert.equal(reg4.exceeded, true);
    assert.equal(reg4.activeDeviceCount, 3);

    // Simulate opening the synced cloud license on an unauthorized 4th device (fresh local storage)
    store.clear();
    const statusOnCurrent = getTrialStatus(
      reg3.license,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      nowMs + 4000,
      { publicKeyB64 }
    );
    assert.equal(statusOnCurrent.isLicensed, false);
    assert.equal(statusOnCurrent.deviceLimitExceeded, true);
    assert.equal(statusOnCurrent.lockReason, 'DEVICE_LIMIT_EXCEEDED');
    assert.equal(statusOnCurrent.maxDevices, 3);
    assert.equal(statusOnCurrent.activeDeviceCount, 3);
  });
});

test('CA & Enterprise Suite defaults to 5 devices and auto-syncs Laptop license to Mobile without false VAULT_TAMPERED', async () => {
  const { kp, publicKeyB64 } = createTestKeyPair();
  const nowMs = Date.now();
  const laptopHwid = 'HV-HWID-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const mobileHwid = 'HV-MOB-8X7K2M';

  // Legacy-style Enterprise cert issued without explicit maxDevices should still resolve to 5 devices
  const enterpriseIssued = issueSignedLicenseV3(kp, {
    clientName: 'Sharma CA & Associates',
    hwid: laptopHwid,
    edition: 'ENTERPRISE',
    validity: 'ANNUAL',
    nowMs,
  });

  const maxDevs = resolveLicenseMaxDevices(undefined, enterpriseIssued.payload);
  assert.equal(maxDevs, 5);

  // Activate on Laptop first
  let laptopLicense: ReturnType<typeof activateLicenseOnMachine>['license'];
  withMockLocalStorage(() => {
    const act = activateLicenseOnMachine({
      inputKey: enterpriseIssued.certificate,
      activationCode: enterpriseIssued.activationCode,
      registeredOwner: 'Sharma CA & Associates',
      currentMachineId: laptopHwid,
      nowMs,
      publicKeyB64,
    });
    assert.equal(act.success, true);
    laptopLicense = act.license;
  });
  assert.ok(laptopLicense);
  assert.equal(laptopLicense!.maxDevices, 5);

  // Simulate opening on a Mobile browser (window/localStorage with HV-MOB-* ID and stale/corrupted vault envelope)
  const prevWin = (globalThis as any).window;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const mobileStore = new Map<string, string>();
  mobileStore.set(MOBILE_MACHINE_ID_STORAGE_KEY, mobileHwid);
  mobileStore.set(LICENSE_ENVELOPE_STORAGE_KEY, '{"payload":{"v":1},"hmac":"STALE_MOBILE_SIG"}');

  const prevLs = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k: string) => (mobileStore.has(k) ? mobileStore.get(k)! : null),
    setItem: (k: string, v: string) => {
      mobileStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      mobileStore.delete(k);
    },
    clear: () => mobileStore.clear(),
  };
  (globalThis as any).window = {
    localStorage: (globalThis as any).localStorage,
    innerWidth: 390,
  };
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile Safari/537.36',
      maxTouchPoints: 5,
    },
    configurable: true,
    writable: true,
  });

  try {
    // 1. Mobile stale envelope during trial must auto-heal instead of showing VAULT_TAMPERED
    const mobileTrialCheck = getTrialStatus(undefined, { vouchers: [], invoices: [], purchaseInvoices: [] }, nowMs + 1000, {
      publicKeyB64,
    });
    assert.equal(mobileTrialCheck.vaultTampered, false);
    assert.equal(mobileTrialCheck.lockReason, 'NONE');
    assert.equal(mobileTrialCheck.trialActivated, true);

    // 2. Cloud sync pulls Laptop's Enterprise license and binds Mobile HV-MOB-* slot automatically
    let cloudSyncedBack: any = null;
    const syncRes = await syncLicenseAcrossAllLayers(null, {
      publicKeyB64,
      forceCloudCheck: true,
      fetchCloudLicense: async () => laptopLicense!,
      onSyncDeviceToCloud: async (updated) => {
        cloudSyncedBack = updated;
      },
    });
    assert.ok(syncRes.license?.isLicensed);
    assert.equal(syncRes.restoredFrom, 'firebase-cloud');
    assert.ok(cloudSyncedBack, 'Should write newly authorized mobile device back to Firestore');
    assert.ok(
      syncRes.license!.registeredDevices?.some((d) => d.machineId === mobileHwid),
      'Mobile Machine ID should be bound in registeredDevices'
    );
    assert.equal(syncRes.license!.registeredDevices?.length, 2);

    // 3. Mobile status with synced Enterprise license unlocks immediately without VAULT_TAMPERED
    const mobileLicStatus = getTrialStatus(
      syncRes.license,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      nowMs + 2000,
      { publicKeyB64 }
    );
    assert.equal(mobileLicStatus.isLicensed, true);
    assert.equal(mobileLicStatus.vaultTampered, false);
    assert.equal(mobileLicStatus.lockReason, 'NONE');
    assert.equal(mobileLicStatus.maxDevices, 5);
    assert.equal(mobileLicStatus.activeDeviceCount, 2);

    // 4. Forged license keys must STILL fail on mobile
    const forgedMobile = getTrialStatus(
      {
        trialStartDate: new Date(nowMs).toISOString(),
        isLicensed: true,
        licenseKey: 'HV-FAKE-KEY-BYPASS',
        machineId: mobileHwid,
      },
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      nowMs + 3000,
      { publicKeyB64 }
    );
    assert.equal(forgedMobile.isLicensed, false);
    assert.equal(forgedMobile.vaultTampered, true);
    assert.equal(forgedMobile.lockReason, 'VAULT_TAMPERED');
  } finally {
    (globalThis as any).localStorage = prevLs;
    (globalThis as any).window = prevWin;
    if (prevNavDesc) {
      Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    }
  }
});

test('Generates 100% deterministic HV-MOB-XXXXXXXX / HV-PC-XXXXXXXX IDs across cleared storage & grants Super Admin bypass', () => {
  assert.equal(isValidMachineIdFormat('HV-PC-A1B2C3D4'), true);
  assert.equal(isValidMachineIdFormat('HV-MOB-9F8E7D6C'), true);
  assert.equal(isValidMachineIdFormat('HV-PC-12'), false);

  const prevWin = (globalThis as any).window;
  const prevDoc = (globalThis as any).document;
  const prevScreen = (globalThis as any).screen;
  const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevLs = (globalThis as any).localStorage;

  const mockStore = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (mockStore.has(k) ? mockStore.get(k)! : null),
    setItem: (k: string, v: string) => {
      mockStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      mockStore.delete(k);
    },
    clear: () => mockStore.clear(),
  };

  try {
    const setupBrowserMocks = (opts: {
      renderer: string;
      width: number;
      height: number;
      touchPoints: number;
      platform: string;
      ua: string;
    }) => {
      const mockCtx2d = {
        textBaseline: 'top',
        font: '14px sans-serif',
        fillStyle: '#000',
        globalCompositeOperation: 'source-over',
        fillRect: () => {},
        fillText: () => {},
        beginPath: () => {},
        arc: () => {},
        closePath: () => {},
        fill: () => {},
      };
      const mockWebgl = {
        VENDOR: 0x1f00,
        RENDERER: 0x1f01,
        getExtension: (name: string) =>
          name === 'WEBGL_debug_renderer_info'
            ? { UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246 }
            : null,
        getParameter: (param: number) => {
          if (param === 0x9245) return 'Qualcomm';
          if (param === 0x9246) return opts.renderer;
          return 'WebGLMock';
        },
      };
      (globalThis as any).document = {
        createElement: () => ({
          width: 240,
          height: 60,
          getContext: (kind: string) => (kind === '2d' ? mockCtx2d : mockWebgl),
          toDataURL: () => `data:image/png;base64,${opts.renderer}`,
        }),
      };
      (globalThis as any).screen = {
        width: opts.width,
        height: opts.height,
        colorDepth: 24,
      };
      (globalThis as any).window = {
        localStorage: (globalThis as any).localStorage,
        devicePixelRatio: 3,
        innerWidth: opts.width,
      };
      Object.defineProperty(globalThis, 'navigator', {
        value: {
          userAgent: opts.ua,
          hardwareConcurrency: 8,
          deviceMemory: 8,
          maxTouchPoints: opts.touchPoints,
          platform: opts.platform,
        },
        configurable: true,
        writable: true,
      });
    };

    // 1. Mobile hardware produces deterministic HV-MOB-XXXXXXXX even after localStorage.clear()
    setupBrowserMocks({
      renderer: 'Adreno (TM) 619',
      width: 393,
      height: 873,
      touchPoints: 5,
      platform: 'Linux armv8l',
      ua: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile Safari/537.36',
    });
    const mobId1 = getOrGenerateMachineId();
    assert.match(mobId1, /^HV-MOB-[0-9A-F]{8}$/);
    mockStore.clear(); // Simulate Incognito / cleared browser data
    const mobId2 = getOrGenerateMachineId();
    assert.equal(mobId2, mobId1);

    // 2. Desktop hardware produces deterministic HV-PC-XXXXXXXX distinct from mobile
    mockStore.clear();
    setupBrowserMocks({
      renderer: 'ANGLE (NVIDIA GeForce RTX 3060 Direct3D11)',
      width: 1920,
      height: 1080,
      touchPoints: 0,
      platform: 'Win32',
      ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    });
    const pcId1 = getOrGenerateMachineId();
    assert.match(pcId1, /^HV-PC-[0-9A-F]{8}$/);
    mockStore.clear();
    assert.equal(getOrGenerateMachineId(), pcId1);
    assert.notEqual(pcId1, mobId1);

    // 3. Super Admin permanent bypass returns unrestricted lifetime enterprise access
    const superAdminStatus = getTrialStatus(
      undefined,
      { vouchers: [], invoices: [], purchaseInvoices: [] },
      Date.now(),
      { isSuperAdmin: true }
    );
    assert.equal(superAdminStatus.isLicensed, true);
    assert.equal(superAdminStatus.licenseEdition, 'ENTERPRISE');
    assert.equal(superAdminStatus.maxDevices, 999);
    assert.equal(superAdminStatus.lockReason, 'NONE');
  } finally {
    (globalThis as any).localStorage = prevLs;
    if (prevWin === undefined) delete (globalThis as any).window;
    else (globalThis as any).window = prevWin;
    if (prevDoc === undefined) delete (globalThis as any).document;
    else (globalThis as any).document = prevDoc;
    if (prevScreen === undefined) delete (globalThis as any).screen;
    else (globalThis as any).screen = prevScreen;
    if (prevNavDesc) {
      Object.defineProperty(globalThis, 'navigator', prevNavDesc);
    }
  }
});



