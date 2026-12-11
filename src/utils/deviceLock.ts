import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  buildFirestoreErrorInfo,
  isFirestoreQuotaError,
  isFirestoreQuotaPaused,
  OperationType,
  pauseFirestoreForQuota,
} from '../lib/firebase';
import { AdminDeviceAlertNotification, UserProfile, UserRole } from '../types';
import {
  cacheHardwareIdInIndexedDB,
  getDeviceLabelAndModel,
  getOrGenerateMachineId,
  resolveLicenseMaxDevices,
} from './license';
import { isSuperAdminIdentity } from './rbac';
import { approveLicenseDeviceResetAsAdmin, fetchActiveCloudLicenseForUser } from './cloudSync';

export const ADMIN_WHATSAPP_NUMBER_10 = '7489655303';
export const ADMIN_WHATSAPP_NUMBER_INTL = '917489655303';
export const ADMIN_SUPPORT_EMAIL = 'shailendrabanwar@gmail.com';

export interface DeviceLockMismatchInfo {
  uid: string;
  customerName: string;
  businessName: string;
  customerEmail: string;
  customerPhone: string;
  registeredHardwareId: string;
  registeredDeviceModel: string;
  currentHardwareId: string;
  currentDeviceModel: string;
  detectedAt: string;
}

export interface DeviceLockCheckResult {
  status:
    | 'BYPASSED_SUPER_ADMIN'
    | 'AUTHORIZED'
    | 'AUTHORIZED_MULTI_DEVICE'
    | 'BOUND_FIRST_LOGIN'
    | 'MISMATCH_BLOCKED'
    | 'SKIPPED_UNVERIFIED';
  hardwareId: string;
  deviceModel: string;
  mismatch?: DeviceLockMismatchInfo;
}

export interface CustomerDeviceUserRecord {
  id: string;
  name: string;
  businessName: string;
  email: string;
  phone: string;
  role: UserRole;
  companyId: string;
  hardwareId: string;
  deviceModel: string;
  lastLoginAt: string;
  lastLoginAtMs: number;
  deviceMismatchAlert: boolean;
  deviceMismatchAttemptId: string;
  deviceMismatchAttemptModel: string;
  deviceMismatchAt: string;
  deviceMismatchAtMs: number;
  deviceLockResetAtMs: number;
  updatedAtMs: number;
  updatedAtIso: string;
}

export function formatDeviceActivityTimestamp(ms: number = Date.now()): string {
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function isVerifiedFirebaseSession(): boolean {
  const user = auth.currentUser;
  if (!user) return false;
  return Boolean(
    user.emailVerified ||
      Boolean(user.phoneNumber) ||
      user.providerData?.some((p) => p.providerId === 'phone')
  );
}

export async function verifyAndTrackUserDeviceLock(params: {
  uid: string;
  email?: string | null;
  phone?: string | null;
  name?: string | null;
  businessName?: string | null;
  companyId?: string | null;
}): Promise<DeviceLockCheckResult> {
  const currentHardwareId = getOrGenerateMachineId().trim().toUpperCase();
  const currentDeviceModel = getDeviceLabelAndModel();
  void cacheHardwareIdInIndexedDB(currentHardwareId, currentDeviceModel);

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const formattedNow = formatDeviceActivityTimestamp(nowMs);

  const isAdmin = isSuperAdminIdentity({
    email: params.email || auth.currentUser?.email,
    phone: params.phone || auth.currentUser?.phoneNumber,
  });

  if (isAdmin) {
    // Super Admin accounts bypass all hardware locks permanently.
    // Best-effort update of lastLoginAt without enforcing hardwareId binding.
    if (auth.currentUser?.uid === params.uid && isVerifiedFirebaseSession() && !isFirestoreQuotaPaused()) {
      try {
        const userRef = doc(db, 'users', params.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          await updateDoc(userRef, {
            lastLoginAt: formattedNow,
            lastLoginAtMs: nowMs,
            deviceModel: currentDeviceModel.slice(0, 160),
            updatedAtMs: nowMs,
            updatedAtIso: nowIso,
          });
        }
      } catch {
        // Never block Super Admin on telemetry error
      }
    }
    return {
      status: 'BYPASSED_SUPER_ADMIN',
      hardwareId: currentHardwareId,
      deviceModel: currentDeviceModel,
    };
  }

  if (!params.uid || auth.currentUser?.uid !== params.uid || !isVerifiedFirebaseSession() || isFirestoreQuotaPaused()) {
    return {
      status: 'SKIPPED_UNVERIFIED',
      hardwareId: currentHardwareId,
      deviceModel: currentDeviceModel,
    };
  }

  const userPath = `users/${params.uid}`;
  const userRef = doc(db, 'users', params.uid);

  try {
    const snap = await getDoc(userRef);
    const resolvedEmail = (
      params.email ||
      auth.currentUser?.email ||
      (params.phone ? `${params.phone.replace(/\D+/g, '').slice(-10)}@mobile.hisabveda.local` : `${params.uid}@mobile.hisabveda.local`)
    )
      .trim()
      .slice(0, 200);
    const resolvedCompanyId = (params.companyId || `cmp_${params.uid}`).slice(0, 140);

    if (!snap.exists()) {
      const initialProfile: Record<string, any> = {
        id: params.uid,
        name: (params.name || auth.currentUser?.displayName || 'Customer').trim().slice(0, 120),
        email: resolvedEmail,
        role: 'ADMIN',
        companyId: resolvedCompanyId,
        pin: '',
        ...(params.businessName ? { businessName: params.businessName.trim().slice(0, 160) } : {}),
        ...(params.phone || auth.currentUser?.phoneNumber
          ? { phone: String(params.phone || auth.currentUser?.phoneNumber).trim().slice(0, 30) }
          : {}),
        hardwareId: currentHardwareId,
        deviceModel: currentDeviceModel.slice(0, 160),
        lastLoginAt: formattedNow,
        lastLoginAtMs: nowMs,
        deviceMismatchAlert: false,
        updatedAtMs: nowMs,
        updatedAtIso: nowIso,
      };
      await setDoc(userRef, initialProfile);
      return {
        status: 'BOUND_FIRST_LOGIN',
        hardwareId: currentHardwareId,
        deviceModel: currentDeviceModel,
      };
    }

    const existing = snap.data() as Partial<UserProfile>;
    const boundHardwareId = String(existing.hardwareId || '').trim().toUpperCase();
    const customerName = String(existing.name || params.name || auth.currentUser?.displayName || 'Customer').trim();
    const businessName = String(existing.businessName || params.businessName || '').trim();
    const customerPhone = String(existing.phone || params.phone || auth.currentUser?.phoneNumber || '').trim();
    const customerEmail = String(existing.email || resolvedEmail).trim();

    // Case 1: First-time binding or post-Admin reset (hardwareId is empty)
    if (!boundHardwareId) {
      const bindPayload: Record<string, any> = {
        hardwareId: currentHardwareId,
        deviceModel: currentDeviceModel.slice(0, 160),
        lastLoginAt: formattedNow,
        lastLoginAtMs: nowMs,
        updatedAtMs: nowMs,
        updatedAtIso: nowIso,
      };
      if (existing.deviceMismatchAlert !== true) {
        bindPayload.deviceMismatchAlert = false;
      }
      await updateDoc(userRef, bindPayload);
      return {
        status: 'BOUND_FIRST_LOGIN',
        hardwareId: currentHardwareId,
        deviceModel: currentDeviceModel,
      };
    }

    // Case 2: Exact Hardware ID match -> track activity & authorize
    if (boundHardwareId === currentHardwareId) {
      await updateDoc(userRef, {
        deviceModel: currentDeviceModel.slice(0, 160),
        lastLoginAt: formattedNow,
        lastLoginAtMs: nowMs,
        updatedAtMs: nowMs,
        updatedAtIso: nowIso,
      });
      return {
        status: 'AUTHORIZED',
        hardwareId: currentHardwareId,
        deviceModel: currentDeviceModel,
      };
    }

    // Case 3: Check if user holds an active multi-device paid cloud license with room for this device
    try {
      const cloudLic = await fetchActiveCloudLicenseForUser(currentHardwareId);
      if (cloudLic?.isLicensed) {
        const maxDevs = resolveLicenseMaxDevices(cloudLic);
        const regDevices = Array.isArray(cloudLic.registeredDevices) ? cloudLic.registeredDevices : [];
        const alreadyBoundOnLic = regDevices.some(
          (d) => String(d.machineId || '').trim().toUpperCase() === currentHardwareId
        );
        const hasQuotaRoom = maxDevs > 1 && (alreadyBoundOnLic || regDevices.length < maxDevs);
        if (hasQuotaRoom) {
          await updateDoc(userRef, {
            lastLoginAt: formattedNow,
            lastLoginAtMs: nowMs,
            updatedAtMs: nowMs,
            updatedAtIso: nowIso,
          });
          return {
            status: 'AUTHORIZED_MULTI_DEVICE',
            hardwareId: currentHardwareId,
            deviceModel: currentDeviceModel,
          };
        }
      }
    } catch {
      // Fall through to strict hardware mismatch lock
    }

    // Case 4: Unrecognized Device Mismatch! Log alert on /users/{uid} and create admin_notifications record
    const lastAttemptId = String(existing.deviceMismatchAttemptId || '').trim().toUpperCase();
    const lastAttemptMs = Number(existing.deviceMismatchAtMs || 0);
    const shouldCreateNotification =
      !existing.deviceMismatchAlert ||
      lastAttemptId !== currentHardwareId ||
      nowMs - lastAttemptMs > 10 * 60 * 1000;

    await updateDoc(userRef, {
      deviceMismatchAlert: true,
      deviceMismatchAttemptId: currentHardwareId,
      deviceMismatchAttemptModel: currentDeviceModel.slice(0, 160),
      deviceMismatchAt: formattedNow,
      deviceMismatchAtMs: nowMs,
      updatedAtMs: nowMs,
      updatedAtIso: nowIso,
    });

    if (shouldCreateNotification) {
      const notifId = `alert_${nowMs}_${params.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12)}`;
      const notifDoc: AdminDeviceAlertNotification = {
        id: notifId,
        type: 'DEVICE_MISMATCH',
        ownerUid: params.uid,
        ownerEmail: customerEmail || `${params.uid}@mobile.hisabveda.local`,
        customerName: customerName.slice(0, 120),
        ...(businessName ? { businessName: businessName.slice(0, 160) } : {}),
        ...(customerPhone ? { phone: customerPhone.slice(0, 30) } : {}),
        registeredHardwareId: boundHardwareId,
        attemptedHardwareId: currentHardwareId,
        attemptedDeviceModel: currentDeviceModel.slice(0, 160),
        message: `${businessName || customerName} attempted login from unrecognized device ${currentHardwareId} (${currentDeviceModel}). Registered ID: ${boundHardwareId}.`.slice(
          0,
          500
        ),
        status: 'UNREAD',
        createdAtMs: nowMs,
        createdAtIso: nowIso,
        updatedAtMs: nowMs,
        updatedAtIso: nowIso,
      };
      try {
        await setDoc(doc(db, 'admin_notifications', notifId), notifDoc);
      } catch (notifErr) {
        console.warn(
          'Admin notification log warning:',
          JSON.stringify(buildFirestoreErrorInfo(notifErr, OperationType.WRITE, `admin_notifications/${notifId}`))
        );
      }
    }

    return {
      status: 'MISMATCH_BLOCKED',
      hardwareId: currentHardwareId,
      deviceModel: currentDeviceModel,
      mismatch: {
        uid: params.uid,
        customerName,
        businessName,
        customerEmail,
        customerPhone,
        registeredHardwareId: boundHardwareId,
        registeredDeviceModel: String(existing.deviceModel || 'Registered Device').trim(),
        currentHardwareId,
        currentDeviceModel,
        detectedAt: formattedNow,
      },
    };
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      void pauseFirestoreForQuota();
    } else {
      console.warn(
        'Device lock check notice:',
        JSON.stringify(buildFirestoreErrorInfo(err, OperationType.GET, userPath))
      );
    }
    return {
      status: 'SKIPPED_UNVERIFIED',
      hardwareId: currentHardwareId,
      deviceModel: currentDeviceModel,
    };
  }
}

export async function listCustomerDeviceUsersForAdmin(): Promise<CustomerDeviceUserRecord[]> {
  if (isFirestoreQuotaPaused()) return [];
  try {
    const snap = await getDocs(collection(db, 'users'));
    return snap.docs
      .map((d) => {
        const data = d.data() || {};
        return {
          id: String(data.id || d.id),
          name: String(data.name || 'Customer'),
          businessName: String(data.businessName || ''),
          email: String(data.email || ''),
          phone: String(data.phone || ''),
          role: (data.role as UserRole) || 'ADMIN',
          companyId: String(data.companyId || `cmp_${d.id}`),
          hardwareId: String(data.hardwareId || '').trim().toUpperCase(),
          deviceModel: String(data.deviceModel || ''),
          lastLoginAt: String(data.lastLoginAt || ''),
          lastLoginAtMs: Number(data.lastLoginAtMs || 0),
          deviceMismatchAlert: Boolean(data.deviceMismatchAlert),
          deviceMismatchAttemptId: String(data.deviceMismatchAttemptId || '').trim().toUpperCase(),
          deviceMismatchAttemptModel: String(data.deviceMismatchAttemptModel || ''),
          deviceMismatchAt: String(data.deviceMismatchAt || ''),
          deviceMismatchAtMs: Number(data.deviceMismatchAtMs || 0),
          deviceLockResetAtMs: Number(data.deviceLockResetAtMs || 0),
          updatedAtMs: Number(data.updatedAtMs || 0),
          updatedAtIso: String(data.updatedAtIso || ''),
        };
      })
      .filter((u) => !isSuperAdminIdentity({ email: u.email, phone: u.phone }))
      .sort((a, b) => {
        if (a.deviceMismatchAlert !== b.deviceMismatchAlert) {
          return a.deviceMismatchAlert ? -1 : 1;
        }
        return (b.lastLoginAtMs || b.updatedAtMs || 0) - (a.lastLoginAtMs || a.updatedAtMs || 0);
      });
  } catch (err) {
    console.warn(
      'List customer devices warning:',
      JSON.stringify(buildFirestoreErrorInfo(err, OperationType.LIST, 'users'))
    );
    return [];
  }
}

export async function listAdminDeviceAlerts(): Promise<AdminDeviceAlertNotification[]> {
  if (isFirestoreQuotaPaused()) return [];
  try {
    const snap = await getDocs(collection(db, 'admin_notifications'));
    return snap.docs
      .map((d) => d.data() as AdminDeviceAlertNotification)
      .filter((n) => n && n.type === 'DEVICE_MISMATCH')
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch (err) {
    console.warn(
      'List admin notifications warning:',
      JSON.stringify(buildFirestoreErrorInfo(err, OperationType.LIST, 'admin_notifications'))
    );
    return [];
  }
}

export async function resetCustomerDeviceLockAsAdmin(
  targetUid: string,
  adminEmail: string = ADMIN_SUPPORT_EMAIL
): Promise<boolean> {
  if (isFirestoreQuotaPaused()) {
    throw new Error('Cloud database daily quota paused. Please try again later.');
  }
  const cleanUid = (targetUid || '').trim();
  if (!cleanUid) throw new Error('Invalid customer user ID.');

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const userRef = doc(db, 'users', cleanUid);

  try {
    await updateDoc(userRef, {
      hardwareId: '',
      deviceModel: '',
      deviceMismatchAlert: false,
      deviceMismatchAttemptId: '',
      deviceMismatchAttemptModel: '',
      deviceMismatchAt: '',
      deviceMismatchAtMs: 0,
      deviceLockResetAtMs: nowMs,
      updatedAtMs: nowMs,
      updatedAtIso: nowIso,
    });

    // Resolve any unread admin_notifications for this customer
    try {
      const allNotifs = await getDocs(collection(db, 'admin_notifications'));
      const matching = allNotifs.docs.filter((d) => {
        const nd = d.data() || {};
        return nd.ownerUid === cleanUid && nd.status === 'UNREAD';
      });
      await Promise.all(
        matching.map((d) =>
          updateDoc(doc(db, 'admin_notifications', d.id), {
            status: 'RESOLVED',
            updatedAtMs: nowMs,
            updatedAtIso: nowIso,
          }).catch(() => {})
        )
      );
    } catch {
      // non-fatal if notifications query fails
    }

    // Also reset any cloud license bindings linked to this customer UID
    try {
      const licSnap = await getDocs(
        query(collection(db, 'licenses'), where('ownerUid', '==', cleanUid))
      );
      await Promise.all(
        licSnap.docs.map((licDoc) =>
          approveLicenseDeviceResetAsAdmin({
            licenseId: licDoc.id,
            resetReason: 'Super Admin Device Lock Reset (New Device Authorization)',
            clearBoundMobile: false,
            adminIdentity: adminEmail,
          }).catch(() => {})
        )
      );
    } catch {
      // non-fatal if customer has no cloud license doc yet
    }

    return true;
  } catch (err: any) {
    throw new Error(
      err?.message ||
        JSON.stringify(buildFirestoreErrorInfo(err, OperationType.UPDATE, `users/${cleanUid}`))
    );
  }
}
