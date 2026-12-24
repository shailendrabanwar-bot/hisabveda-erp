import { DEFAULT_LIVE_BACKEND_URL, getBackendApiBaseUrl } from './apiBase';
import {
  FetchedGSTINDetails,
  INDIAN_STATE_CODES,
  fetchGSTINDetailsAsync,
  saveGSTINToCache,
  validateGSTIN,
} from './gstin';

export const API_BASE_URL: string =
  getBackendApiBaseUrl() ||
  (typeof window !== 'undefined' &&
  (/hisabveda\.(com|in)$/i.test(window.location.hostname) ||
    /\.(web\.app|firebaseapp\.com)$/i.test(window.location.hostname) ||
    window.location.protocol === 'file:' ||
    /Electron/i.test(navigator?.userAgent || '') ||
    Boolean((window as any)?.Capacitor?.isNativePlatform?.()))
    ? DEFAULT_LIVE_BACKEND_URL
    : '');

export interface LiveGstinLookupResult {
  success: boolean;
  details?: FetchedGSTINDetails;
  partialDetails?: Partial<FetchedGSTINDetails>;
  error?: string;
  errorCode?: string;
  source?: string;
  isFromPortal?: boolean;
  quotaExceeded?: boolean;
}

const GSTIN_LIVE_CACHE_KEY = 'hv_gstin_live_cache_v5';
const GSTIN_LIVE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface CachedLiveGstinEntry {
  details: FetchedGSTINDetails;
  cachedAtMs: number;
  expiresAtMs: number;
}

function readLiveGstinCache7d(cleanGstin: string): FetchedGSTINDetails | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(GSTIN_LIVE_CACHE_KEY);
    if (!raw) return null;
    const store = JSON.parse(raw) as Record<string, CachedLiveGstinEntry>;
    const entry = store?.[cleanGstin];
    if (!entry || !entry.details) return null;
    if (!entry.expiresAtMs || entry.expiresAtMs <= Date.now()) {
      delete store[cleanGstin];
      window.localStorage.setItem(GSTIN_LIVE_CACHE_KEY, JSON.stringify(store));
      return null;
    }
    if (!entry.details.tradeName && !entry.details.legalName) return null;
    return {
      ...entry.details,
      source: 'GSTN Live Record (7d Cache)',
    };
  } catch {
    return null;
  }
}

function saveLiveGstinCache7d(cleanGstin: string, details: FetchedGSTINDetails): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (!cleanGstin || (!details.tradeName && !details.legalName)) return;
  try {
    const raw = window.localStorage.getItem(GSTIN_LIVE_CACHE_KEY);
    const store: Record<string, CachedLiveGstinEntry> = raw ? JSON.parse(raw) : {};
    const keys = Object.keys(store);
    if (keys.length >= 500) {
      keys
        .sort((a, b) => (store[a]?.cachedAtMs || 0) - (store[b]?.cachedAtMs || 0))
        .slice(0, keys.length - 450)
        .forEach((k) => delete store[k]);
    }
    const now = Date.now();
    store[cleanGstin] = {
      details,
      cachedAtMs: now,
      expiresAtMs: now + GSTIN_LIVE_CACHE_TTL_MS,
    };
    window.localStorage.setItem(GSTIN_LIVE_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchLiveGstinDetails(
  rawGstin: string,
  options?: { isHindi?: boolean }
): Promise<LiveGstinLookupResult> {
  const isHindi = Boolean(options?.isHindi);
  const cleanGstin = String(rawGstin || '')
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '');

  if (!cleanGstin || cleanGstin.length < 2) {
    return {
      success: false,
      errorCode: 'INVALID_INPUT',
      error: isHindi
        ? 'कम से कम 2-डिजिट राज्य कोड या 15-डिजिट GSTIN दर्ज करें!'
        : 'Enter at least 2-digit State Code or 15-digit GSTIN',
    };
  }

  const scPrefix = cleanGstin.substring(0, 2);
  const derivedState = INDIAN_STATE_CODES[scPrefix] || '';
  const derivedPan =
    cleanGstin.length >= 12 && /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanGstin.substring(2, 12))
      ? cleanGstin.substring(2, 12)
      : '';

  const partialDetails: Partial<FetchedGSTINDetails> = {
    gstin: cleanGstin,
    stateCode: derivedState ? scPrefix : '',
    stateName: derivedState,
    pan: derivedPan,
    taxpayerType:
      cleanGstin.length === 15 && cleanGstin.charAt(13) !== 'Z' && cleanGstin.charAt(13) !== '0'
        ? 'Composition'
        : 'Regular',
  };

  if (cleanGstin.length === 15) {
    const validation = validateGSTIN(cleanGstin);
    if (!validation.isValid) {
      return {
        success: false,
        partialDetails,
        errorCode: 'INVALID_GSTIN',
        error: isHindi ? validation.errorHindi || validation.error : validation.error,
      };
    }
    if (validation.checksumValid === false) {
      return {
        success: false,
        partialDetails,
        errorCode: 'CHECKSUM_ERROR',
        error: isHindi
          ? `चेकसम त्रुटि: अंतिम अक्षर '${validation.actualChecksum}' की जगह '${validation.expectedChecksum}' होना चाहिए।`
          : `Checksum error: Expected '${validation.expectedChecksum}' instead of '${validation.actualChecksum}'.`,
      };
    }

    // 7-day localStorage cache check (uses 0 gstinapi.in credits on repeat lookups)
    const cached7d = readLiveGstinCache7d(cleanGstin);
    if (cached7d) {
      return {
        success: true,
        details: cached7d,
        partialDetails: cached7d,
        source: cached7d.source || 'GSTN Live Record (7d Cache)',
        isFromPortal: true,
      };
    }
  }

  let serverLookupError = '';
  let serverErrorCode = '';

  if (cleanGstin.length === 15) {
    const lookupPath = `/api/gst/lookup/${encodeURIComponent(cleanGstin)}`;
    const primaryUrl = `${API_BASE_URL}${lookupPath}`;
    const fallbackUrl = `${DEFAULT_LIVE_BACKEND_URL}${lookupPath}`;
    let liveJson: any = null;

    try {
      let resp = await fetch(primaryUrl, { method: 'GET' });
      if (resp.status === 404 && primaryUrl !== fallbackUrl) {
        resp = await fetch(fallbackUrl, { method: 'GET' });
      }
      liveJson = await resp.json().catch(() => null);
      if (liveJson?.errorCode === 'NOT_CONFIGURED' && primaryUrl !== fallbackUrl) {
        const fallbackResp = await fetch(fallbackUrl, { method: 'GET' });
        const fallbackJson = await fallbackResp.json().catch(() => null);
        if (fallbackJson) {
          liveJson = fallbackJson;
        }
      }
      if (!resp.ok && !liveJson?.error) {
        serverLookupError = `HTTP ${resp.status} from GST lookup server`;
      }
    } catch (netErr: any) {
      serverLookupError = netErr?.message || 'Unable to reach GST lookup server.';
      serverErrorCode = 'NETWORK_ERROR';
      liveJson = null;
    }

    const livePayload = liveJson?.data || liveJson;
    const liveTradeName = String(livePayload?.tradeName || livePayload?.legalName || '').trim();
    const liveLegalName = String(livePayload?.legalName || liveTradeName).trim();

    if (liveJson?.success && liveTradeName) {
      const liveStateCode = String(livePayload?.stateCode || scPrefix).slice(0, 2);
      const liveStateName = INDIAN_STATE_CODES[liveStateCode] || derivedState || '';
      const liveAddr = String(livePayload?.address || '').trim();
      const livePin = String(
        livePayload?.pincode || liveAddr.match(/\b([1-9][0-9]{5})\b/)?.[1] || ''
      ).trim();

      const rawStatus = String(livePayload?.status || 'Active');
      const normStatus: 'Active' | 'Cancelled' | 'Suspended' = /cancel/i.test(rawStatus)
        ? 'Cancelled'
        : /suspend/i.test(rawStatus)
        ? 'Suspended'
        : 'Active';

      const rawTaxpayerType = String(livePayload?.taxpayerType || 'Regular');
      const normTaxpayerType: FetchedGSTINDetails['taxpayerType'] = /comp/i.test(rawTaxpayerType)
        ? 'Composition'
        : /sez/i.test(rawTaxpayerType)
        ? 'SEZ Unit'
        : 'Regular';

      const sourceLabel = liveJson?.cached
        ? 'GSTN Live Record (7d Cache)'
        : 'GST Portal (gstinapi.in)';

      const liveDetails: FetchedGSTINDetails = {
        gstin: cleanGstin,
        legalName: liveLegalName,
        tradeName: liveTradeName,
        pan: cleanGstin.substring(2, 12),
        stateCode: liveStateCode,
        stateName: liveStateName,
        taxpayerType: normTaxpayerType,
        status: normStatus,
        registrationDate: String(livePayload?.registrationDate || '').trim(),
        principalAddress: liveAddr,
        city: liveStateName,
        pincode: livePin,
        constitutionOfBusiness: livePayload?.constitutionOfBusiness,
        einvoiceStatus: 'Enabled',
        isLivePortalData: true,
        checksumValid: true,
        source: sourceLabel,
      };

      saveLiveGstinCache7d(cleanGstin, liveDetails);
      saveGSTINToCache(liveDetails);
      return {
        success: true,
        details: liveDetails,
        partialDetails: liveDetails,
        source: sourceLabel,
        isFromPortal: true,
      };
    }

    if (liveJson && liveJson.success === false && liveJson.error) {
      serverLookupError = String(liveJson.error).trim();
      serverErrorCode = String(liveJson.errorCode || 'UPSTREAM_ERROR');
    } else if (!serverLookupError) {
      serverLookupError = 'GSTIN details not returned from GST portal API.';
      serverErrorCode = 'UPSTREAM_ERROR';
    }
  }

  // Fallback to local verified cache or secondary lookup if it yields a real business name
  try {
    const clientRes = await fetchGSTINDetailsAsync(cleanGstin);
    if (clientRes.success && clientRes.details) {
      const d = clientRes.details;
      const bName = (d.tradeName || d.legalName || '').trim();
      if (bName) {
        return {
          success: true,
          details: d,
          partialDetails: d,
          source: d.source || (d.isLivePortalData ? 'Live Verified Record' : 'Verified Registry'),
          isFromPortal: Boolean(d.isLivePortalData),
        };
      }
      return {
        success: false,
        partialDetails: d,
        errorCode: serverErrorCode || (clientRes.quotaExceeded ? 'QUOTA_EXCEEDED' : 'NOT_FOUND'),
        quotaExceeded: clientRes.quotaExceeded,
        error:
          serverLookupError ||
          (cleanGstin.length < 15
            ? isHindi
              ? `राज्य कोड ऑटो-भरा गया (${d.stateCode} - ${d.stateName})। पूरा GSTIN दर्ज करें।`
              : `State code auto-filled (${d.stateCode} - ${d.stateName}). Enter full 15-digit GSTIN to fetch details.`
            : isHindi
            ? 'लाइव GST पोर्टल से विवरण नहीं मिला। कृपया नाम मैन्युअल दर्ज करें या Paste करें।'
            : 'Could not fetch live GSTIN details from portal. Enter details manually or Paste from Govt Search.'),
      };
    }
    return {
      success: false,
      partialDetails,
      errorCode: serverErrorCode || 'VERIFICATION_FAILED',
      error: serverLookupError || clientRes.error || 'GSTIN verification failed.',
    };
  } catch (err: any) {
    return {
      success: false,
      partialDetails,
      errorCode: serverErrorCode || 'LOOKUP_FAILED',
      error: serverLookupError || err?.message || 'GSTIN lookup failed.',
    };
  }
}
