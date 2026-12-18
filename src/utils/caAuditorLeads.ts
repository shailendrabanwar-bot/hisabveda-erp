import { collection, doc, getDocs, limit, orderBy, query, setDoc } from 'firebase/firestore';
import {
  auth,
  buildFirestoreErrorInfo,
  db,
  disableFirestoreNetwork,
  enableFirestoreNetwork,
  firebaseConfigStatus,
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  OperationType,
  pauseFirestoreForQuota,
} from '../lib/firebase';
import {
  detectVerificationDeviceType,
  getActiveVerificationMachineId,
  isValidIndianMobile,
  isValidLeadEmail,
  normalizeIndianMobile,
} from './mobileVerification';

export interface CaAuditorVerificationInput {
  auditorName: string;
  firmName: string;
  icaiNo?: string;
  mobile: string;
  email: string;
  clientName: string;
}

export interface VerifiedCaAuditorProfile {
  id: string;
  auditorName: string;
  firmName: string;
  icaiNo?: string;
  mobile: string;
  email: string;
  clientName: string;
  timestamp: string;
  source: 'CA_AUDITOR_VIEWER';
}

export interface CaAuditorLeadRecord extends VerifiedCaAuditorProfile {
  ownerUid?: string;
  deviceType: 'Mobile' | 'Desktop';
  machineId: string;
  userAgent?: string;
  createdAtMs: number;
  createdAtIso: string;
}

export interface CaAuditorValidationErrors {
  auditorName?: string;
  firmName?: string;
  icaiNo?: string;
  mobile?: string;
  email?: string;
  clientName?: string;
}

export interface CaAuditorValidationResult {
  valid: boolean;
  errors: CaAuditorValidationErrors;
  normalized?: {
    auditorName: string;
    firmName: string;
    icaiNo: string;
    mobile: string;
    email: string;
    clientName: string;
  };
}

const CA_AUDITOR_LEADS_STORAGE_KEY = 'hv_ca_auditor_leads_local_v1';
const CA_AUDITOR_VERIFIED_PROFILE_KEY = 'hv_ca_auditor_verified_profile_v1';

export function validateCaAuditorVerification(
  input: CaAuditorVerificationInput,
  isHindi = false
): CaAuditorValidationResult {
  const auditorName = String(input.auditorName || '').trim().slice(0, 120);
  const firmName = String(input.firmName || '').trim().slice(0, 160);
  const icaiNo = String(input.icaiNo || '').trim().slice(0, 64);
  const mobile = normalizeIndianMobile(input.mobile || '');
  const email = String(input.email || '').trim().toLowerCase().slice(0, 200);
  const clientName = String(input.clientName || '').trim().slice(0, 160);

  const errors: CaAuditorValidationErrors = {};

  if (auditorName.length < 2) {
    errors.auditorName = isHindi
      ? 'ऑडिटर का पूरा नाम आवश्यक है (न्यूनतम 2 अक्षर)।'
      : 'Auditor full name is required (min 2 characters).';
  }
  if (firmName.length < 2) {
    errors.firmName = isHindi
      ? 'CA फ़र्म / प्रैक्टिस का नाम आवश्यक है (न्यूनतम 2 अक्षर)।'
      : 'CA Firm / Practice name is required (min 2 characters).';
  }
  if (icaiNo.length > 64) {
    errors.icaiNo = isHindi
      ? 'ICAI मेंबरशिप नंबर अधिकतम 64 अक्षरों का हो सकता है।'
      : 'ICAI Membership No. must be 64 characters or fewer.';
  }
  if (!isValidIndianMobile(mobile)) {
    errors.mobile = isHindi
      ? 'कृपया वैध 10-अंकीय भारतीय मोबाइल नंबर दर्ज करें (6-9 से शुरू)।'
      : 'Enter a valid 10-digit Indian mobile number (starting with 6-9).';
  }
  if (!isValidLeadEmail(email) || email.length < 5) {
    errors.email = isHindi
      ? 'कृपया वैध आधिकारिक ईमेल आईडी दर्ज करें।'
      : 'Enter a valid official email address.';
  }
  if (clientName.length < 2) {
    errors.clientName = isHindi
      ? 'ऑडिट किए जाने वाले क्लाइंट / संस्था का नाम आवश्यक है।'
      : 'Client / entity name being audited is required.';
  }

  const valid = Object.keys(errors).length === 0;
  return {
    valid,
    errors,
    normalized: valid
      ? {
          auditorName,
          firmName,
          icaiNo,
          mobile,
          email,
          clientName,
        }
      : undefined,
  };
}

export function getLocalCaAuditorLeads(): CaAuditorLeadRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CA_AUDITOR_LEADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CaAuditorLeadRecord[]) : [];
  } catch {
    return [];
  }
}

function saveLocalCaAuditorLead(record: CaAuditorLeadRecord): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const existing = getLocalCaAuditorLeads().filter((item) => item?.id !== record.id);
    const updated = [record, ...existing].slice(0, 200);
    localStorage.setItem(CA_AUDITOR_LEADS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSavedVerifiedCaAuditor(): VerifiedCaAuditorProfile | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CA_AUDITOR_VERIFIED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VerifiedCaAuditorProfile;
    if (
      !parsed ||
      typeof parsed.auditorName !== 'string' ||
      typeof parsed.firmName !== 'string' ||
      !isValidIndianMobile(parsed.mobile || '') ||
      !isValidLeadEmail(parsed.email || '') ||
      typeof parsed.clientName !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveVerifiedCaAuditor(profile: VerifiedCaAuditorProfile): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CA_AUDITOR_VERIFIED_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedVerifiedCaAuditor(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(CA_AUDITOR_VERIFIED_PROFILE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function saveCaAuditorLeadToFirestore(
  record: CaAuditorLeadRecord
): Promise<{ synced: boolean; error?: string }> {
  if (isFirestoreQuotaPaused() || !firebaseConfigStatus.isValid) {
    return { synced: false };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { synced: false };
  }

  const safeDocId = record.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const firestorePath = `ca_auditor_leads/${safeDocId}`;
  const wasSignedOut = !auth.currentUser;

  const firestorePayload: Record<string, string | number> = {
    id: safeDocId,
    auditorName: record.auditorName.slice(0, 120),
    firmName: record.firmName.slice(0, 160),
    mobile: normalizeIndianMobile(record.mobile),
    email: record.email.trim().toLowerCase().slice(0, 200),
    clientName: record.clientName.slice(0, 160),
    timestamp: record.timestamp.slice(0, 40),
    source: 'CA_AUDITOR_VIEWER',
    deviceType: record.deviceType,
    machineId: (record.machineId || 'UNKNOWN').slice(0, 100),
    userAgent: (record.userAgent || '').slice(0, 300),
    createdAtMs: record.createdAtMs,
    createdAtIso: record.createdAtIso.slice(0, 40),
  };

  if (record.icaiNo) {
    firestorePayload.icaiNo = record.icaiNo.slice(0, 64);
  }
  if (record.ownerUid) {
    firestorePayload.ownerUid = record.ownerUid.slice(0, 128);
  }

  try {
    if (wasSignedOut) {
      await enableFirestoreNetwork();
    }
    await setDoc(doc(db, 'ca_auditor_leads', safeDocId), firestorePayload);
    return { synced: true };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      void pauseFirestoreForQuota();
    }
    const errInfo = buildFirestoreErrorInfo(error, OperationType.CREATE, firestorePath);
    console.error('Firestore Error (ca_auditor_leads):', JSON.stringify(errInfo));
    return { synced: false, error: errInfo.error };
  } finally {
    if (wasSignedOut) {
      await disableFirestoreNetwork();
    }
  }
}

export async function submitCaAuditorVerification(
  input: CaAuditorVerificationInput,
  isHindi = false
): Promise<{
  success: boolean;
  record?: CaAuditorLeadRecord;
  cloudSynced?: boolean;
  errors?: CaAuditorValidationErrors;
}> {
  const validation = validateCaAuditorVerification(input, isHindi);
  if (!validation.valid || !validation.normalized) {
    return { success: false, errors: validation.errors };
  }

  const { auditorName, firmName, icaiNo, mobile, email, clientName } = validation.normalized;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const deviceType = detectVerificationDeviceType();
  const machineId = getActiveVerificationMachineId();
  const userAgent = typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 300) : '';
  const safeId = `ca_aud_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;

  const record: CaAuditorLeadRecord = {
    id: safeId,
    ...(auth.currentUser?.uid ? { ownerUid: auth.currentUser.uid } : {}),
    auditorName,
    firmName,
    ...(icaiNo ? { icaiNo } : {}),
    mobile,
    email,
    clientName,
    timestamp: nowIso,
    source: 'CA_AUDITOR_VIEWER',
    deviceType,
    machineId,
    userAgent,
    createdAtMs: nowMs,
    createdAtIso: nowIso,
  };

  saveLocalCaAuditorLead(record);
  saveVerifiedCaAuditor({
    id: record.id,
    auditorName: record.auditorName,
    firmName: record.firmName,
    ...(record.icaiNo ? { icaiNo: record.icaiNo } : {}),
    mobile: record.mobile,
    email: record.email,
    clientName: record.clientName,
    timestamp: record.timestamp,
    source: record.source,
  });

  const syncResult = await Promise.race([
    saveCaAuditorLeadToFirestore(record),
    new Promise<{ synced: boolean }>((resolve) => setTimeout(() => resolve({ synced: false }), 2500)),
  ]);

  return {
    success: true,
    record,
    cloudSynced: syncResult.synced,
  };
}

export async function fetchSuperAdminCaAuditorLeads(): Promise<CaAuditorLeadRecord[]> {
  const mergedMap = new Map<string, CaAuditorLeadRecord>();
  const addRecord = (rec: CaAuditorLeadRecord) => {
    if (!rec || !rec.auditorName || !rec.mobile) return;
    const dedupKey = rec.id || `${rec.mobile}_${rec.createdAtMs}`;
    if (!mergedMap.has(dedupKey)) {
      mergedMap.set(dedupKey, rec);
    }
  };

  try {
    if (auth.currentUser && !isFirestoreQuotaPaused() && firebaseConfigStatus.isValid) {
      const pathForGetDocs = 'ca_auditor_leads';
      try {
        const q = query(collection(db, pathForGetDocs), orderBy('createdAtMs', 'desc'), limit(250));
        const snap = await getDocs(q);
        snap.forEach((docSnap) => {
          addRecord(docSnap.data() as CaAuditorLeadRecord);
        });
      } catch (error) {
        if (isFirestoreQuotaError(error)) {
          void pauseFirestoreForQuota();
        }
        const errInfo = buildFirestoreErrorInfo(error, OperationType.LIST, pathForGetDocs);
        console.error('Firestore Error (ca_auditor_leads list):', JSON.stringify(errInfo));
      }
    }
  } catch {
    // Non-fatal fallback to local records
  }

  for (const localItem of getLocalCaAuditorLeads()) {
    addRecord(localItem);
  }

  return Array.from(mergedMap.values()).sort(
    (a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0)
  );
}

export function exportCaAuditorLeadsCsv(leads: CaAuditorLeadRecord[]): void {
  const escapeCell = (v: unknown) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return `"${s}"`;
  };

  const headers = [
    'Log ID',
    'Auditor Name',
    'CA Firm / Practice Name',
    'ICAI Membership No.',
    'Mobile Number',
    'Official Email ID',
    'Client / Entity Audited',
    'Device Type',
    'Machine ID',
    'Source',
    'Verified Timestamp (ISO)',
  ];
  const rows = leads.map((l) =>
    [
      l.id,
      l.auditorName,
      l.firmName,
      l.icaiNo || '',
      l.mobile,
      l.email,
      l.clientName,
      l.deviceType || 'Desktop',
      l.machineId || '',
      l.source || 'CA_AUDITOR_VIEWER',
      l.timestamp || l.createdAtIso,
    ]
      .map(escapeCell)
      .join(',')
  );

  const csv = [headers.map(escapeCell).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `HisabVeda_CA_Auditor_Access_Logs_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
