import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDocFromServer,
  disableNetwork,
  enableNetwork,
  type Firestore,
} from 'firebase/firestore';
import { getAuth, type Auth } from 'firebase/auth';
import appletFirebaseConfig from '../../firebase-applet-config.json';

function cleanEnvValue(raw: unknown): string {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (!val) return '';
  if (/^(MY_|YOUR_|REPLACE_|PLACEHOLDER|undefined|null)/i.test(val)) return '';
  if (val.includes('YOUR_API_KEY') || val.includes('MY_FIREBASE')) return '';
  return val;
}

const envMeta =
  typeof import.meta !== 'undefined' && (import.meta as any).env
    ? ((import.meta as any).env as Record<string, unknown>)
    : {};

const envOverrides = {
  apiKey: cleanEnvValue(envMeta.VITE_FIREBASE_API_KEY),
  authDomain: cleanEnvValue(envMeta.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: cleanEnvValue(envMeta.VITE_FIREBASE_PROJECT_ID),
  storageBucket: cleanEnvValue(envMeta.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: cleanEnvValue(envMeta.VITE_FIREBASE_MESSAGING_SENDER_ID),
  appId: cleanEnvValue(envMeta.VITE_FIREBASE_APP_ID),
  firestoreDatabaseId: cleanEnvValue(envMeta.VITE_FIREBASE_FIRESTORE_DATABASE_ID),
};

const hasAnyEnvOverride = Object.values(envOverrides).some(Boolean);
const hasAllCoreEnvOverrides = Boolean(
  envOverrides.apiKey && envOverrides.authDomain && envOverrides.projectId && envOverrides.appId
);

const resolvedFirebaseConfig = {
  apiKey: envOverrides.apiKey || String(appletFirebaseConfig.apiKey || '').trim(),
  authDomain: envOverrides.authDomain || String(appletFirebaseConfig.authDomain || '').trim(),
  projectId: envOverrides.projectId || String(appletFirebaseConfig.projectId || '').trim(),
  storageBucket: envOverrides.storageBucket || String(appletFirebaseConfig.storageBucket || '').trim(),
  messagingSenderId:
    envOverrides.messagingSenderId || String(appletFirebaseConfig.messagingSenderId || '').trim(),
  appId: envOverrides.appId || String(appletFirebaseConfig.appId || '').trim(),
  firestoreDatabaseId:
    envOverrides.firestoreDatabaseId || String(appletFirebaseConfig.firestoreDatabaseId || '').trim(),
};

const missingFields: string[] = [];
if (!resolvedFirebaseConfig.apiKey) missingFields.push('VITE_FIREBASE_API_KEY');
if (!resolvedFirebaseConfig.authDomain) missingFields.push('VITE_FIREBASE_AUTH_DOMAIN');
if (!resolvedFirebaseConfig.projectId) missingFields.push('VITE_FIREBASE_PROJECT_ID');
if (!resolvedFirebaseConfig.appId) missingFields.push('VITE_FIREBASE_APP_ID');

const invalidFields: string[] = [];
if (resolvedFirebaseConfig.apiKey && !/^AIza[0-9A-Za-z_-]{20,}$/.test(resolvedFirebaseConfig.apiKey)) {
  invalidFields.push('VITE_FIREBASE_API_KEY');
}

export interface FirebaseConfigStatus {
  isValid: boolean;
  source: 'env' | 'applet-config' | 'mixed';
  missingFields: string[];
  invalidFields: string[];
  projectId: string;
  errorMessage: string | null;
}

export function getFirebaseConfigErrorMessage(isHindi = false): string {
  if (missingFields.length > 0 || invalidFields.length > 0) {
    return isHindi
      ? 'HisabVeda Secure Cloud सेवा अभी उपलब्ध नहीं है। आपका डेटा लोकल डिवाइस मोड में सुरक्षित रूप से सहेजा जा रहा है।'
      : 'HisabVeda Secure Cloud configuration is currently unavailable. Your workspace continues safely in Local Device Mode.';
  }
  return '';
}

export const firebaseConfigStatus: FirebaseConfigStatus = {
  isValid: missingFields.length === 0 && invalidFields.length === 0,
  source: hasAllCoreEnvOverrides ? 'env' : hasAnyEnvOverride ? 'mixed' : 'applet-config',
  missingFields,
  invalidFields,
  projectId: resolvedFirebaseConfig.projectId,
  errorMessage:
    missingFields.length > 0 || invalidFields.length > 0 ? getFirebaseConfigErrorMessage(false) : null,
};

let initializedApp: FirebaseApp;
let initializedAuth: Auth;
let initializedDb: Firestore;

try {
  initializedApp =
    getApps().find((existing) => existing.name === '[DEFAULT]') ||
    initializeApp({
      apiKey: resolvedFirebaseConfig.apiKey || 'AIzaSyInvalidPlaceholderConfigKey',
      authDomain: resolvedFirebaseConfig.authDomain || 'localhost',
      projectId: resolvedFirebaseConfig.projectId || 'hisabveda-unconfigured',
      storageBucket: resolvedFirebaseConfig.storageBucket || undefined,
      messagingSenderId: resolvedFirebaseConfig.messagingSenderId || undefined,
      appId: resolvedFirebaseConfig.appId || '1:000000000000:web:000000000000',
    });
  initializedAuth = getAuth(initializedApp);
  initializedDb =
    resolvedFirebaseConfig.firestoreDatabaseId && resolvedFirebaseConfig.firestoreDatabaseId !== '(default)'
      ? getFirestore(initializedApp, resolvedFirebaseConfig.firestoreDatabaseId)
      : getFirestore(initializedApp);
} catch (initError) {
  console.error('Firebase initialization notice:', initError);
  initializedApp =
    getApps()[0] ||
    initializeApp({
      apiKey: 'AIzaSyInvalidPlaceholderConfigKey',
      authDomain: 'localhost',
      projectId: 'hisabveda-unconfigured',
      appId: '1:000000000000:web:000000000000',
    });
  initializedAuth = getAuth(initializedApp);
  initializedDb = getFirestore(initializedApp);
}

// Shared Default Firebase App, Auth & Firestore Instances
export const app: FirebaseApp = initializedApp;
export const auth: Auth = initializedAuth;
export const db: Firestore = initializedDb;

export const FIREBASE_QUOTA_UPGRADE_URL = `https://console.firebase.google.com/project/${resolvedFirebaseConfig.projectId}/firestore/databases/${resolvedFirebaseConfig.firestoreDatabaseId || '(default)'}/data?openUpgradeDialog=true`;

const QUOTA_PAUSE_KEY = 'hv_firestore_quota_paused_day';
export let firestoreQuotaPaused = false;
let quotaPausedInMemory = false;

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isFirestoreQuotaError(error: unknown): boolean {
  if (!error) return false;
  const code = typeof (error as any)?.code === 'string' ? (error as any).code : '';
  const msg =
    error instanceof Error
      ? error.message
      : typeof (error as any)?.message === 'string'
        ? (error as any).message
        : String(error);
  const lower = msg.toLowerCase();
  return (
    code === 'resource-exhausted' ||
    lower.includes('resource-exhausted') ||
    lower.includes('quota limit exceeded') ||
    lower.includes('quota exceeded')
  );
}

export function isFirestoreQuotaPaused(): boolean {
  if (firestoreQuotaPaused || quotaPausedInMemory) return true;
  if (typeof window === 'undefined') return false;
  try {
    const savedDay = sessionStorage.getItem(QUOTA_PAUSE_KEY);
    if (savedDay && savedDay === getUtcDayKey()) {
      quotaPausedInMemory = true;
      firestoreQuotaPaused = true;
      return true;
    }
    if (savedDay && savedDay !== getUtcDayKey()) {
      sessionStorage.removeItem(QUOTA_PAUSE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
  return false;
}

export async function pauseFirestoreForQuota(): Promise<void> {
  const alreadyPaused = isFirestoreQuotaPaused();
  quotaPausedInMemory = true;
  firestoreQuotaPaused = true;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(QUOTA_PAUSE_KEY, getUtcDayKey());
    } catch {
      // Ignore storage access errors
    }
    if (!alreadyPaused) {
      console.warn('Firestore quota reached (resource-exhausted). Cloud writes paused for this session; falling back cleanly to localStorage.');
      window.dispatchEvent(new CustomEvent('sna_cloud_quota_exceeded'));
    }
  }
  // Halt pending Firestore SDK backoff write retries cleanly while local vault continues working
  try {
    await disableNetwork(db);
  } catch {
    // Ignore network toggle errors
  }
}

export async function disableFirestoreNetwork(): Promise<void> {
  try {
    await disableNetwork(db);
  } catch {
    // ignore
  }
}

export async function enableFirestoreNetwork(): Promise<void> {
  try {
    await enableNetwork(db);
  } catch {
    // ignore
  }
}

export async function resumeFirestoreFromQuota(): Promise<void> {
  quotaPausedInMemory = false;
  firestoreQuotaPaused = false;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(QUOTA_PAUSE_KEY);
    } catch {
      // Ignore
    }
  }
  try {
    await enableNetwork(db);
  } catch {
    // Ignore
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId ?? null,
          email: provider.email ?? null,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isFirestoreQuotaError(error)) {
    const wasPaused = isFirestoreQuotaPaused();
    void pauseFirestoreForQuota();
    const errInfo = buildFirestoreErrorInfo(error, operationType, path);
    if (!wasPaused) {
      console.warn('Firestore quota exceeded:', JSON.stringify(errInfo));
    }
    throw new Error(JSON.stringify(errInfo));
  }
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  if (!isFirestoreQuotaPaused()) {
    console.error('Firestore Error:', JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

// Connection test helper
export async function testFirestoreConnection(): Promise<boolean> {
  if (isFirestoreQuotaPaused()) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error: any) {
    if (isFirestoreQuotaError(error)) {
      void pauseFirestoreForQuota();
      return false;
    }
    if (error?.code === 'not-found' || error?.code === 'permission-denied') {
      return true;
    }
    const msg = String(error?.message || '');
    if (msg.includes('the client is offline') || msg.includes('offline')) {
      return false;
    }
    console.warn('Firestore connection health check notice:', msg);
    return false;
  }
}
