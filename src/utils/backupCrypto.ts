export const HISABVEDA_ENCRYPTED_BACKUP_FORMAT = 'HISABVEDA_ENCRYPTED_BACKUP_V1' as const;

// Built-in application vault key seed combined with optional user password & random per-file salt
const HISABVEDA_VAULT_KEY_SEED = 'HV_ERP_VAULT_AES256_GCM_2026::SNA_SOLUTIONS::INDIA_GST_LEDGER_SHIELD';
const PBKDF2_ITERATIONS = 100000;

export interface EncryptedHvBackupEnvelopeV1 {
  format: typeof HISABVEDA_ENCRYPTED_BACKUP_FORMAT;
  encrypted: true;
  passwordProtected: boolean;
  salt: string;
  iv: string;
  ciphertext: string;
}

export class BackupPasswordRequiredError extends Error {
  public readonly code = 'BACKUP_PASSWORD_REQUIRED' as const;
  constructor(message = 'This encrypted .hvbackup file is password-protected. Please enter the backup password.') {
    super(message);
    this.name = 'BackupPasswordRequiredError';
  }
}

export class BackupDecryptionError extends Error {
  public readonly code = 'BACKUP_DECRYPT_FAILED' as const;
  constructor(message = 'Unable to decrypt .hvbackup file.') {
    super(message);
    this.name = 'BackupDecryptionError';
  }
}

function getSubtleCrypto(): SubtleCrypto {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle || typeof cryptoApi.getRandomValues !== 'function') {
    throw new BackupDecryptionError(
      'Web Crypto AES-256 API is unavailable in this browser/runtime context.'
    );
  }
  return cryptoApi.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesGcmKey(salt: Uint8Array, optionalPassword?: string): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const normalizedPwd = (optionalPassword || '').trim();
  const secretString = `${HISABVEDA_VAULT_KEY_SEED}::${normalizedPwd ? `PWD:${normalizedPwd}` : 'VAULT_ONLY'}`;
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(secretString),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  // Copy salt into a fresh ArrayBuffer-backed Uint8Array for strict BufferSource compatibility
  const saltBuffer = new Uint8Array(salt.byteLength);
  saltBuffer.set(salt);

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function isEncryptedHvBackupEnvelope(candidate: unknown): candidate is EncryptedHvBackupEnvelopeV1 {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
  const obj = candidate as Record<string, unknown>;
  return (
    obj.format === HISABVEDA_ENCRYPTED_BACKUP_FORMAT &&
    obj.encrypted === true &&
    typeof obj.passwordProtected === 'boolean' &&
    typeof obj.salt === 'string' &&
    typeof obj.iv === 'string' &&
    typeof obj.ciphertext === 'string'
  );
}

export function inspectHvBackupRawText(rawText: string): {
  isEncryptedV1: boolean;
  passwordProtected: boolean;
  envelope?: EncryptedHvBackupEnvelopeV1;
} {
  const cleanText = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return { isEncryptedV1: false, passwordProtected: false };
  }
  try {
    const parsed = JSON.parse(cleanText);
    if (isEncryptedHvBackupEnvelope(parsed)) {
      return {
        isEncryptedV1: true,
        passwordProtected: Boolean(parsed.passwordProtected),
        envelope: parsed,
      };
    }
  } catch {
    // Non-JSON or malformed; caller will handle parse errors in the standard path
  }
  return { isEncryptedV1: false, passwordProtected: false };
}

export async function encryptHvBackupPayload(
  payload: unknown,
  optionalPassword?: string
): Promise<string> {
  const subtle = getSubtleCrypto();
  const cleanPwd = (optionalPassword || '').trim();
  const passwordProtected = cleanPwd.length > 0;

  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const key = await deriveAesGcmKey(salt, cleanPwd || undefined);
  const plaintext = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const encoded = new TextEncoder().encode(plaintext);

  const encryptedBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );

  const envelope: EncryptedHvBackupEnvelopeV1 = {
    format: HISABVEDA_ENCRYPTED_BACKUP_FORMAT,
    encrypted: true,
    passwordProtected,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
  };

  return JSON.stringify(envelope, null, 2);
}

export async function decryptHvBackupEnvelope(
  envelope: EncryptedHvBackupEnvelopeV1,
  password?: string
): Promise<string> {
  if (!isEncryptedHvBackupEnvelope(envelope)) {
    throw new BackupDecryptionError('Invalid encrypted .hvbackup file structure.');
  }

  const cleanPwd = (password || '').trim();
  if (envelope.passwordProtected && !cleanPwd) {
    throw new BackupPasswordRequiredError();
  }

  const subtle = getSubtleCrypto();
  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToBytes(envelope.salt);
    iv = base64ToBytes(envelope.iv);
    ciphertext = base64ToBytes(envelope.ciphertext);
  } catch {
    throw new BackupDecryptionError(
      'Encrypted .hvbackup file integrity verification failed (corrupted or edited encoding).'
    );
  }

  const ivBuffer = new Uint8Array(iv.byteLength);
  ivBuffer.set(iv);
  const cipherBuffer = new Uint8Array(ciphertext.byteLength);
  cipherBuffer.set(ciphertext);

  const key = await deriveAesGcmKey(salt, envelope.passwordProtected ? cleanPwd : undefined);

  try {
    const decryptedBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuffer },
      key,
      cipherBuffer
    );
    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    if (envelope.passwordProtected) {
      throw new BackupDecryptionError(
        'Incorrect backup password, or the .hvbackup file has been tampered with/corrupted.'
      );
    }
    throw new BackupDecryptionError(
      'Encrypted .hvbackup integrity check failed — the file may have been modified or corrupted.'
    );
  }
}
