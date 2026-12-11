import { auth, db } from '../lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const ADMIN_VAULT_DOC_PATH = 'admin_vault/license_key';

async function deriveAesKey(masterPin: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(masterPin.trim()),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptAndStoreAdminPrivateKey(masterPin: string, privateKey: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || user.email?.toLowerCase() !== 'shailendrabanwar@gmail.com') {
    throw new Error('Unauthorized: Only Super Admin can store encrypted private key.');
  }
  const cleanPin = (masterPin || '').trim();
  if (cleanPin.length < 6) {
    throw new Error('Master PIN must be at least 6 digits.');
  }
  const cleanKey = (privateKey || '').trim();
  if (cleanKey.length < 32) {
    throw new Error('Invalid private key format.');
  }

  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(cleanPin, salt);
  const enc = new TextEncoder();
  const encryptedBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    enc.encode(cleanKey)
  );

  const payload = {
    ciphertext: btoa(String.fromCharCode(...new Uint8Array(encryptedBuf))),
    salt: btoa(String.fromCharCode(...salt)),
    iv: btoa(String.fromCharCode(...iv)),
    updatedAtIso: new Date().toISOString(),
    adminEmail: user.email,
  };

  await setDoc(doc(db, ADMIN_VAULT_DOC_PATH), payload);
  return true;
}

export async function decryptAndRetrieveAdminPrivateKey(masterPin: string): Promise<string> {
  const user = auth.currentUser;
  if (!user || user.email?.toLowerCase() !== 'shailendrabanwar@gmail.com') {
    throw new Error('Unauthorized: Only Super Admin can decrypt private key.');
  }
  const cleanPin = (masterPin || '').trim();
  if (!cleanPin) {
    throw new Error('Enter Master PIN.');
  }

  const docSnap = await getDoc(doc(db, ADMIN_VAULT_DOC_PATH));
  if (!docSnap.exists()) {
    throw new Error('No encrypted private key found in cloud vault. Please set up one-time encrypted key.');
  }

  const data = docSnap.data();
  const ciphertext = Uint8Array.from(atob(data.ciphertext), c => c.charCodeAt(0));
  const salt = Uint8Array.from(atob(data.salt), c => c.charCodeAt(0));
  const iv = Uint8Array.from(atob(data.iv), c => c.charCodeAt(0));

  const aesKey = await deriveAesKey(cleanPin, salt);
  try {
    const decryptedBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      ciphertext
    );
    const dec = new TextDecoder();
    return dec.decode(decryptedBuf);
  } catch {
    throw new Error('Incorrect Master PIN or corrupted key.');
  }
}

export async function hasEncryptedAdminVaultKey(): Promise<boolean> {
  try {
    const docSnap = await getDoc(doc(db, ADMIN_VAULT_DOC_PATH));
    return docSnap.exists() && Boolean(docSnap.data()?.ciphertext);
  } catch {
    return false;
  }
}
