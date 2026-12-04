import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeClientAppDataForReadOnly,
  parseClientBackupOrDatabaseFile,
} from './caAuditorLoader';
import {
  createSampleDemoData,
  isStorageReadOnlyMode,
  logAuditAction,
  saveAppData,
  flushPendingAppDataSave,
  clearUserLocalData,
  setStorageReadOnlyMode,
} from './storage';
import { getRolePermissions } from './rbac';
import { buildTallyXmlExport } from './caAuditExport';

test('parseClientBackupOrDatabaseFile handles .hvbackup envelope cleanly and strips PIN lock', () => {
  const sample = createSampleDemoData('cmp_client_1');
  sample.company.name = 'Verma Hardware Traders';
  sample.company.gstin = '23AAACV1234F1Z5';
  sample.securityPin = '9988';
  sample.pinRequired = true;

  const hvBackupRaw = JSON.stringify({
    format: 'HISABVEDA_HVBACKUP',
    hvbackupVersion: 1,
    exportedAt: '2026-12-01T10:00:00.000Z',
    companyName: sample.company.name,
    gstin: sample.company.gstin,
    data: sample,
  });

  const parsed = parseClientBackupOrDatabaseFile(`\uFEFF  ${hvBackupRaw}`, 'Verma_Hardware.hvbackup');
  assert.equal(parsed.workspaces.length, 1);
  assert.equal(parsed.formatLabel, 'HisabVeda Client Backup (.hvbackup)');
  const ws = parsed.workspaces[0];
  assert.equal(ws.companyName, 'Verma Hardware Traders');
  assert.equal(ws.gstin, '23AAACV1234F1Z5');
  assert.equal(ws.data.securityPin, null);
  assert.equal(ws.data.pinRequired, false);
  assert.ok(ws.invoiceCount >= 1);
  assert.ok(ws.voucherCount >= 1);

  // Confirm CA can immediately export Tally XML from read-only loaded client data
  const tallyXml = buildTallyXmlExport(ws.data, {
    fyLabel: 'FY 2026-27',
  });
  assert.ok(tallyXml.xml.includes('<ENVELOPE>'));
  assert.ok(tallyXml.xml.includes('<LEDGER NAME='));
});

test('parseClientBackupOrDatabaseFile handles raw JSON backup and multi-workspace desktop database', () => {
  const wsAlpha = createSampleDemoData('cmp_alpha');
  wsAlpha.company.name = 'Alpha Distributors';
  wsAlpha.invoices = wsAlpha.invoices.slice(0, 1);
  wsAlpha.vouchers = [];
  wsAlpha.purchaseInvoices = [];

  const wsBeta = createSampleDemoData('cmp_beta');
  wsBeta.company.name = 'Beta Manufacturing Pvt Ltd';

  // Raw AppData JSON
  const rawParsed = parseClientBackupOrDatabaseFile(JSON.stringify(wsBeta), 'Accounting_Software_Backup_Beta.json');
  assert.equal(rawParsed.workspaces.length, 1);
  assert.equal(rawParsed.workspaces[0].companyName, 'Beta Manufacturing Pvt Ltd');

  // Electron desktop hisabveda-db.json
  const dbJson = JSON.stringify({
    updatedAt: '2026-12-02T14:30:00.000Z',
    workspaces: {
      uid_alpha: { data: wsAlpha },
      uid_beta: { data: wsBeta },
    },
  });

  const dbParsed = parseClientBackupOrDatabaseFile(dbJson, 'hisabveda-db.json');
  assert.equal(dbParsed.workspaces.length, 2);
  assert.equal(dbParsed.formatLabel, 'HisabVeda Desktop Database (.json)');
  // Higher activity workspace (Beta) is sorted first
  assert.equal(dbParsed.workspaces[0].companyName, 'Beta Manufacturing Pvt Ltd');
  assert.equal(dbParsed.workspaces[1].companyName, 'Alpha Distributors');
});

test('parseClientBackupOrDatabaseFile rejects empty, malformed, or unrelated JSON files', () => {
  assert.throws(() => parseClientBackupOrDatabaseFile('', 'empty.hvbackup'), /empty/i);
  assert.throws(() => parseClientBackupOrDatabaseFile('{not-json', 'broken.json'), /unable to parse/i);
  assert.throws(() => parseClientBackupOrDatabaseFile(JSON.stringify({ hello: 'world' }), 'other.json'), /unsupported/i);
});

test('setStorageReadOnlyMode enforces zero localStorage writes and blocks auditLog mutations', () => {
  const store = new Map<string, string>();
  const prevLocalStorage = (globalThis as any).localStorage;
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    get length() {
      return store.size;
    },
  };

  try {
    store.set('apex_accounting_data_v2_user1', '{"protected":true}');
    const sample = normalizeClientAppDataForReadOnly(createSampleDemoData('cmp_ro'));
    const initialLogCount = sample.auditLogs.length;

    setStorageReadOnlyMode(true);
    assert.equal(isStorageReadOnlyMode(), true);

    saveAppData(sample, 'user1', { immediate: true });
    flushPendingAppDataSave();
    clearUserLocalData('user1');
    const afterLog = logAuditAction(sample, 'Attempted Write', 'Should not mutate');

    assert.equal(store.get('apex_accounting_data_v2_user1'), '{"protected":true}');
    assert.equal(afterLog.auditLogs.length, initialLogCount);
  } finally {
    setStorageReadOnlyMode(false);
    assert.equal(isStorageReadOnlyMode(), false);
    if (prevLocalStorage === undefined) {
      delete (globalThis as any).localStorage;
    } else {
      (globalThis as any).localStorage = prevLocalStorage;
    }
  }
});

test('AUDITOR RBAC profile grants full read & export visibility while blocking all edits/settings', () => {
  const perms = getRolePermissions('AUDITOR');
  assert.equal(perms.isReadOnly, true);
  assert.equal(perms.canExportData, true);
  assert.equal(perms.canViewFinancialStatements, true);
  assert.equal(perms.canViewAuditLog, true);

  assert.equal(perms.canCreateEditTransactions, false);
  assert.equal(perms.canCreateEditVouchers, false);
  assert.equal(perms.canCreateEditMasters, false);
  assert.equal(perms.canDeleteRecords, false);
  assert.equal(perms.canBulkReclassify, false);
  assert.equal(perms.canEditCompanySettings, false);
  assert.equal(perms.canManageUsersAndPin, false);
  assert.equal(perms.canManageCompanies, false);
  assert.equal(perms.canResetWorkspace, false);
  assert.equal(perms.canImportData, false);
  assert.equal(perms.canReconcileBank, false);
  assert.equal(perms.canManagePayroll, false);
  assert.equal(perms.canUseAdminBackup, false);
});
