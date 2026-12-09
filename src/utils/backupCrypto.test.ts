import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BackupDecryptionError,
  BackupPasswordRequiredError,
  HISABVEDA_ENCRYPTED_BACKUP_FORMAT,
  decryptHvBackupEnvelope,
  encryptHvBackupPayload,
  inspectHvBackupRawText,
} from './backupCrypto';
import {
  parseClientBackupOrDatabaseFile,
  parseClientBackupOrDatabaseFileAsync,
} from './caAuditorLoader';
import { initialSampleData } from '../data/sampleData';

test('encryptHvBackupPayload creates AES-256 envelope without exposing plaintext and auto-decrypts without password', async () => {
  const innerEnvelope = {
    format: 'HISABVEDA_HVBACKUP',
    hvbackupVersion: 1,
    exportedAt: '2026-04-01T10:00:00.000Z',
    companyName: 'Agni Fire Protection Systems Pvt Ltd',
    gstin: '23AABCA9999K1Z5',
    data: {
      ...initialSampleData,
      company: {
        ...initialSampleData.company,
        name: 'Agni Fire Protection Systems Pvt Ltd',
        gstin: '23AABCA9999K1Z5',
      },
    },
  };

  const encryptedRaw = await encryptHvBackupPayload(innerEnvelope);
  assert.equal(encryptedRaw.includes('Agni Fire Protection Systems Pvt Ltd'), false);
  assert.equal(encryptedRaw.includes('23AABCA9999K1Z5'), false);

  const inspected = inspectHvBackupRawText(encryptedRaw);
  assert.equal(inspected.isEncryptedV1, true);
  assert.equal(inspected.passwordProtected, false);
  assert.equal(inspected.envelope?.format, HISABVEDA_ENCRYPTED_BACKUP_FORMAT);
  assert.equal(inspected.envelope?.encrypted, true);

  // Sync parser raises BackupPasswordRequiredError/loader hint
  assert.throws(
    () => parseClientBackupOrDatabaseFile(encryptedRaw, 'Agni.hvbackup'),
    BackupPasswordRequiredError
  );

  // Async parser auto-decrypts seamlessly with built-in vault key
  const parsed = await parseClientBackupOrDatabaseFileAsync(encryptedRaw, 'Agni.hvbackup');
  assert.equal(parsed.workspaces.length, 1);
  assert.equal(parsed.workspaces[0].companyName, 'Agni Fire Protection Systems Pvt Ltd');
  assert.equal(parsed.workspaces[0].gstin, '23AABCA9999K1Z5');
});

test('password-protected .hvbackup enforces password and detects tampering', async () => {
  const innerEnvelope = {
    format: 'HISABVEDA_HVBACKUP',
    hvbackupVersion: 1,
    exportedAt: '2026-04-01T11:00:00.000Z',
    companyName: 'Secret Vault Enterprises',
    gstin: '27AABCS1234D1Z1',
    data: {
      ...initialSampleData,
      company: {
        ...initialSampleData.company,
        name: 'Secret Vault Enterprises',
        gstin: '27AABCS1234D1Z1',
      },
    },
  };

  const encryptedRaw = await encryptHvBackupPayload(innerEnvelope, 'MyStrongPass#2026');
  const inspected = inspectHvBackupRawText(encryptedRaw);
  assert.equal(inspected.isEncryptedV1, true);
  assert.equal(inspected.passwordProtected, true);

  await assert.rejects(
    () => parseClientBackupOrDatabaseFileAsync(encryptedRaw, 'Secret.hvbackup'),
    BackupPasswordRequiredError
  );

  await assert.rejects(
    () => parseClientBackupOrDatabaseFileAsync(encryptedRaw, 'Secret.hvbackup', 'WrongPass'),
    BackupDecryptionError
  );

  const decrypted = await parseClientBackupOrDatabaseFileAsync(
    encryptedRaw,
    'Secret.hvbackup',
    'MyStrongPass#2026'
  );
  assert.equal(decrypted.workspaces[0].companyName, 'Secret Vault Enterprises');

  // Tamper ciphertext byte
  const env = JSON.parse(encryptedRaw);
  const cipherChars = env.ciphertext.split('');
  cipherChars[4] = cipherChars[4] === 'A' ? 'B' : 'A';
  env.ciphertext = cipherChars.join('');

  await assert.rejects(
    () => decryptHvBackupEnvelope(env, 'MyStrongPass#2026'),
    BackupDecryptionError
  );
});

test('legacy unencrypted JSON backups continue to parse seamlessly via async loader', async () => {
  const legacyJson = JSON.stringify({
    ...initialSampleData,
    company: {
      ...initialSampleData.company,
      name: 'Legacy Trading Co',
      gstin: '07AABCL5678E1Z2',
    },
  });

  const parsed = await parseClientBackupOrDatabaseFileAsync(
    legacyJson,
    'Accounting_Software_Backup_2026-04-01.json'
  );
  assert.equal(parsed.workspaces.length, 1);
  assert.equal(parsed.workspaces[0].companyName, 'Legacy Trading Co');
});
