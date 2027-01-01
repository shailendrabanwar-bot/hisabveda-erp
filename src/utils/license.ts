import nacl from 'tweetnacl';
import {
  AppData,
  IssuedLicenseRecord,
  LicenseEdition,
  LicenseInfo,
  LicenseValidity,
  PlanTier,
  RegisteredDeviceEntry,
} from '../types';
import { resolveApiUrl } from './apiBase';

const MACHINE_ID_STORAGE_KEY = 'sna_machine_fingerprint_v1';
const PERSISTENT_HWID_COOKIE = 'hv_persistent_hwid_v1';
export const MOBILE_MACHINE_ID_STORAGE_KEY = 'hv_mobile_machine_id_v1';
export const DEVICE_REGISTRY_STORAGE_KEY_PREFIX = 'hv_device_registry_v1_';
export const CLOCK_WATERMARK_STORAGE_KEY = 'hv_clock_watermark_v1';
export const LICENSE_ENVELOPE_STORAGE_KEY = 'hv_secure_license_envelope_v1';
export const LICENSE_BACKUP_STORAGE_KEY = 'hv_activated_license_backup_v1';
export const CONSUMED_ACTIVATIONS_STORAGE_KEY = 'hv_consumed_activations_v1';
export const LICENSE_KILLSWITCH_STORAGE_KEY = 'hv_license_killswitch_v1';
export const MAX_TRIAL_DAYS = 7;
export const MAX_TRIAL_VOUCHERS = 50;
export const ONE_YEAR_AMC_MS = 365 * 86400000;
export const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutes tolerance for minor NTP drift
const ACTIVATION_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export const DEVICE_MOBILE_LIMIT_EXCEEDED_MESSAGE =
  'Device/Mobile Limit Reached. Your license is permanently bound to your registered device(s). If your phone or PC is damaged/replaced, please contact HisabVeda Customer Support for an official device reset.';

export function normalizeLicenseMobile(raw?: string | null): string {
  let digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  else if (digits.length > 10) digits = digits.slice(-10);
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

export interface DeviceLimitTierOption {
  id: 1 | 2 | 3 | 5;
  label: string;
  labelHi: string;
  description: string;
  descriptionHi: string;
}

export const DEVICE_LIMIT_TIERS: DeviceLimitTierOption[] = [
  {
    id: 1,
    label: '1 Device',
    labelHi: '1 डिवाइस',
    description: 'Single PC or Mobile Device',
    descriptionHi: 'केवल 1 कंप्यूटर या मोबाइल डिवाइस',
  },
  {
    id: 2,
    label: '2 Devices (PC + Web)',
    labelHi: '2 डिवाइस (PC + वेब)',
    description: '1 Desktop PC (.exe) + 1 Web / Mobile browser',
    descriptionHi: '1 डेस्कटॉप PC (.exe) + 1 वेब / मोबाइल ब्राउज़र',
  },
  {
    id: 3,
    label: 'Up to 3 Devices',
    labelHi: 'अधिकतम 3 डिवाइस',
    description: 'Share across up to 3 PCs / Mobiles',
    descriptionHi: 'अधिकतम 3 PC या मोबाइल डिवाइस पर उपयोग करें',
  },
  {
    id: 5,
    label: 'Up to 5 Devices',
    labelHi: 'अधिकतम 5 डिवाइस',
    description: 'Multi-counter / branch team up to 5 devices',
    descriptionHi: 'मल्टी-काउंटर / टीम के 5 डिवाइस तक उपयोग करें',
  },
];

/**
 * 32-byte Ed25519 Public Key ONLY (safe for browser & Electron distribution).
 * Matching Private Key is stored strictly offline or in server `process.env.LICENSE_PRIVATE_KEY`.
 */
export const DEFAULT_VENDOR_ED25519_PUBLIC_KEY_B64 = 'k9ux0kyzL0C1lOC7QkRHxkY2ILtxX8j0FDb9NL4/VWs=';

export function getConfiguredPublicKeyB64(override?: string): string {
  if (override && override.trim()) return override.trim();
  try {
    const viteKey = (import.meta as any)?.env?.VITE_LICENSE_PUBLIC_KEY;
    if (typeof viteKey === 'string' && viteKey.trim()) return viteKey.trim();
  } catch {
    // ignore non-Vite runtime
  }
  if (typeof process !== 'undefined' && process.env?.VITE_LICENSE_PUBLIC_KEY) {
    return process.env.VITE_LICENSE_PUBLIC_KEY.trim();
  }
  return DEFAULT_VENDOR_ED25519_PUBLIC_KEY_B64;
}

// ---------------------------------------------------------------------------
// UTF-8, Base64Url, Pure-TS RFC 6234 SHA-256 & RFC 2104 HMAC-SHA256
// ---------------------------------------------------------------------------

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function utf8ToBytes(str: string): Uint8Array {
  return textEncoder.encode(str);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/').trim();
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(padded, 'base64'));
  }
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256BytesSync(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;

  const dv = new DataView(padded.buffer);
  const hi = Math.floor(bitLen / 0x100000000);
  const lo = bitLen >>> 0;
  dv.setUint32(paddedLen - 8, hi, false);
  dv.setUint32(paddedLen - 4, lo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = dv.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outDv = new DataView(out.buffer);
  outDv.setUint32(0, h0, false);
  outDv.setUint32(4, h1, false);
  outDv.setUint32(8, h2, false);
  outDv.setUint32(12, h3, false);
  outDv.setUint32(16, h4, false);
  outDv.setUint32(20, h5, false);
  outDv.setUint32(24, h6, false);
  outDv.setUint32(28, h7, false);
  return out;
}

export function sha256HexSync(input: string): string {
  const digest = sha256BytesSync(utf8ToBytes(input));
  let hex = '';
  for (let i = 0; i < digest.length; i++) {
    hex += digest[i].toString(16).padStart(2, '0');
  }
  return hex.toUpperCase();
}

export function hmacSha256HexSync(keyStr: string, messageStr: string): string {
  const blockSize = 64;
  let keyBytes = utf8ToBytes(keyStr);
  if (keyBytes.length > blockSize) {
    keyBytes = sha256BytesSync(keyBytes);
  }
  const paddedKey = new Uint8Array(blockSize);
  paddedKey.set(keyBytes);

  const oKeyPad = new Uint8Array(blockSize);
  const iKeyPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    oKeyPad[i] = paddedKey[i] ^ 0x5c;
    iKeyPad[i] = paddedKey[i] ^ 0x36;
  }

  const msgBytes = utf8ToBytes(messageStr);
  const innerInput = new Uint8Array(blockSize + msgBytes.length);
  innerInput.set(iKeyPad);
  innerInput.set(msgBytes, blockSize);
  const innerHash = sha256BytesSync(innerInput);

  const outerInput = new Uint8Array(blockSize + 32);
  outerInput.set(oKeyPad);
  outerInput.set(innerHash, blockSize);
  const outerHash = sha256BytesSync(outerInput);

  let hex = '';
  for (let i = 0; i < outerHash.length; i++) {
    hex += outerHash[i].toString(16).padStart(2, '0');
  }
  return hex.toUpperCase();
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

// ---------------------------------------------------------------------------
// Storage Helpers & Sealed License Cache Envelope
// ---------------------------------------------------------------------------

function safeReadLocalStorage(key: string): string | null {
  try {
    const ls = typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : (globalThis as any)?.localStorage;
    if (!ls || typeof ls.getItem !== 'function') return null;
    return ls.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteLocalStorage(key: string, value: string): void {
  try {
    const ls = typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : (globalThis as any)?.localStorage;
    if (!ls || typeof ls.setItem !== 'function') return;
    ls.setItem(key, value);
  } catch {
    // ignore storage write failures
  }
}

export function isDesktopAppRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.hisabvedaDesktop?.isDesktopApp || window.snaNativeAPI?.isDesktopApp);
}

export function isMobileMachineId(id?: string | null): boolean {
  return Boolean(id && id.trim().toUpperCase().startsWith('HV-MOB-'));
}

export function isValidMachineIdFormat(id?: string | null): boolean {
  const clean = (id || '').trim().toUpperCase();
  if (!clean) return false;
  if (clean === 'ANY_HARDWARE_ID') return true;
  return (
    /^HV-HWID-[A-F0-9]{16,64}$/.test(clean) ||
    /^HV-MOB-[A-Z0-9]{6,16}$/.test(clean) ||
    /^HV-PC-[A-Z0-9]{6,16}$/.test(clean) ||
    /^HV-WEB-[A-Z0-9]{6,16}$/.test(clean) ||
    /^HV-WIN-[A-Z0-9]{6,16}$/.test(clean)
  );
}

export function isTouchOrMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(ua)) {
    return true;
  }
  const touchPoints = Number(navigator.maxTouchPoints || 0);
  const platform = String((navigator as any).platform || '');
  if (touchPoints > 0 && /Android|iPhone|iPad|iPod|Linux arm|Linux aarch64/i.test(platform)) {
    return true;
  }
  if (window.innerWidth > 0 && window.innerWidth <= 1024 && touchPoints > 1) {
    return true;
  }
  return false;
}

export function getBrowserDeviceType(): 'Desktop' | 'Mobile' {
  return isTouchOrMobileDevice() ? 'Mobile' : 'Desktop';
}

export interface WebGLHardwareInfo {
  vendor: string;
  renderer: string;
}

export function getWebGLHardwareInfo(): WebGLHardwareInfo {
  if (typeof document === 'undefined') {
    return { vendor: 'NO_DOM', renderer: 'NO_DOM' };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGLRenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { vendor: 'NO_WEBGL', renderer: 'NO_WEBGL' };
    }
    let vendor = '';
    let renderer = '';
    try {
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        vendor = String(gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) || '');
        renderer = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '');
      }
      if (!vendor) vendor = String(gl.getParameter(gl.VENDOR) || '');
      if (!renderer) renderer = String(gl.getParameter(gl.RENDERER) || '');
    } catch {
      // ignore parameter access errors
    }
    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // ignore context cleanup errors
    }
    return {
      vendor: vendor.trim() || 'UNKNOWN_VENDOR',
      renderer: renderer.trim() || 'UNKNOWN_RENDERER',
    };
  } catch {
    return { vendor: 'WEBGL_ERROR', renderer: 'WEBGL_ERROR' };
  }
}

export function getCanvas2dFingerprintHash(): string {
  if (typeof document === 'undefined') return 'NO_DOM_CANVAS';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 280;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'NO_2D_CTX';

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#f60';
    ctx.fillRect(10, 4, 96, 28);

    ctx.fillStyle = '#069';
    ctx.font = '14px "Arial", sans-serif';
    ctx.fillText('HisabVeda-HW-ID-v3!@#', 6, 8);

    ctx.fillStyle = 'rgba(102, 204, 0, 0.72)';
    ctx.font = 'bold 13px "Times New Roman", serif';
    ctx.fillText('7489655303-ERP-VAULT', 12, 30);

    ctx.strokeStyle = '#4f46e5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(220, 30, 18, 0, Math.PI * 1.65, false);
    ctx.stroke();

    const dataUrl = canvas.toDataURL();
    return sha256HexSync(dataUrl).slice(0, 32);
  } catch {
    return 'CANVAS_ERROR';
  }
}

export interface DeterministicHardwareSignals {
  webglVendor: string;
  webglRenderer: string;
  canvasHash: string;
  screenWidth: number;
  screenHeight: number;
  colorDepth: number;
  devicePixelRatio: number;
  hardwareConcurrency: number;
  deviceMemory: number;
  maxTouchPoints: number;
  platform: string;
}

export function getHardwareFingerprintSignals(): DeterministicHardwareSignals {
  const webgl = getWebGLHardwareInfo();
  const canvasHash = getCanvas2dFingerprintHash();

  const scr = typeof screen !== 'undefined' ? screen : undefined;
  const win = typeof window !== 'undefined' ? window : undefined;
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;

  const rawW = Number(scr?.width || 0);
  const rawH = Number(scr?.height || 0);
  // Normalize physical screen dimensions so portrait/landscape rotation on mobile produces the exact same ID
  const screenWidth = Math.min(rawW, rawH) || rawW;
  const screenHeight = Math.max(rawW, rawH) || rawH;

  return {
    webglVendor: webgl.vendor,
    webglRenderer: webgl.renderer,
    canvasHash,
    screenWidth,
    screenHeight,
    colorDepth: Number(scr?.colorDepth || 24),
    devicePixelRatio: Number((Number(win?.devicePixelRatio || 1)).toFixed(2)),
    hardwareConcurrency: Number(nav?.hardwareConcurrency || 0),
    deviceMemory: Number((nav as any)?.deviceMemory || 0),
    maxTouchPoints: Number(nav?.maxTouchPoints || 0),
    platform: String((nav as any)?.platform || 'unknown').trim(),
  };
}

function extractReadableGpuShortName(renderer: string): string {
  const r = (renderer || '').trim();
  if (!r || r === 'NO_DOM' || r === 'NO_WEBGL' || r === 'UNKNOWN_RENDERER') return '';
  // Extract common mobile/desktop GPU identifiers e.g. Adreno (TM) 619, Mali-G57, Apple GPU, Intel UHD
  const angleMatch = r.match(/ANGLE\s*\((?:[^,]+,\s*)?([^,)]+)/i);
  const clean = (angleMatch ? angleMatch[1] : r)
    .replace(/\(TM\)|\(R\)|Direct3D\d*|vs_\d+_\d+|ps_\d+_\d+|OpenGL.*$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.slice(0, 32);
}

export function getDeviceLabelAndModel(): string {
  try {
    if (typeof window !== 'undefined' && window.hisabvedaDesktop?.getHardwareSummary) {
      const summary = window.hisabvedaDesktop.getHardwareSummary();
      if (summary) {
        const osLabel =
          summary.platform === 'win32'
            ? 'Windows Desktop EXE'
            : summary.platform === 'darwin'
              ? 'macOS Desktop'
              : 'Desktop App';
        const cpuShort = summary.cpuModel ? summary.cpuModel.split('@')[0].trim().slice(0, 28) : '';
        return cpuShort ? `${osLabel} (${cpuShort})` : osLabel;
      }
    }
  } catch {
    // ignore desktop bridge read failures
  }

  if (typeof navigator === 'undefined') return 'Unknown Device';
  const ua = navigator.userAgent || '';
  const platform = String((navigator as any).platform || '');
  const webgl = getWebGLHardwareInfo();
  const gpuShort = extractReadableGpuShortName(webgl.renderer);

  if (/iPhone/i.test(ua)) {
    return gpuShort ? `iPhone / iOS (${gpuShort})` : 'iPhone / iOS';
  }
  if (/iPad/i.test(ua) || (/Mac/i.test(platform) && Number(navigator.maxTouchPoints || 0) > 1)) {
    return gpuShort ? `iPad / iPadOS (${gpuShort})` : 'iPad / iPadOS';
  }
  if (/Android/i.test(ua)) {
    return gpuShort ? `Android Mobile (${gpuShort})` : 'Android Mobile';
  }
  if (isTouchOrMobileDevice()) {
    return gpuShort ? `Mobile / Tablet (${gpuShort})` : 'Mobile / Tablet';
  }
  if (/Windows/i.test(ua) || /Win/i.test(platform)) {
    return gpuShort ? `Windows PC (${gpuShort})` : 'Windows PC';
  }
  if (/Macintosh|Mac OS/i.test(ua) || /Mac/i.test(platform)) {
    return gpuShort ? `Mac Desktop (${gpuShort})` : 'Mac Desktop';
  }
  if (/Linux/i.test(ua) || /Linux/i.test(platform)) {
    return gpuShort ? `Linux PC (${gpuShort})` : 'Linux PC';
  }
  return gpuShort ? `Web Browser (${gpuShort})` : 'Web Browser';
}

const HARDWARE_ID_INDEXED_DB_NAME = 'hv_hardware_vault_v1';
const HARDWARE_ID_INDEXED_DB_STORE = 'device_identity';

export async function cacheHardwareIdInIndexedDB(machineId: string, deviceModel?: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const cleanId = (machineId || '').trim().toUpperCase();
  if (!cleanId) return;
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.open(HARDWARE_ID_INDEXED_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(HARDWARE_ID_INDEXED_DB_STORE)) {
          db.createObjectStore(HARDWARE_ID_INDEXED_DB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(HARDWARE_ID_INDEXED_DB_STORE, 'readwrite');
          const store = tx.objectStore(HARDWARE_ID_INDEXED_DB_STORE);
          store.put(
            {
              machineId: cleanId,
              deviceModel: deviceModel || getDeviceLabelAndModel(),
              updatedAtIso: new Date().toISOString(),
            },
            'primary_hwid'
          );
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readHardwareIdFromIndexedDB(): Promise<string | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise<string | null>((resolve) => {
    try {
      const req = indexedDB.open(HARDWARE_ID_INDEXED_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(HARDWARE_ID_INDEXED_DB_STORE)) {
          db.createObjectStore(HARDWARE_ID_INDEXED_DB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(HARDWARE_ID_INDEXED_DB_STORE, 'readonly');
          const store = tx.objectStore(HARDWARE_ID_INDEXED_DB_STORE);
          const getReq = store.get('primary_hwid');
          getReq.onsuccess = () => {
            const val = getReq.result;
            db.close();
            const id = typeof val?.machineId === 'string' ? val.machineId.trim().toUpperCase() : '';
            resolve(isValidMachineIdFormat(id) ? id : null);
          };
          getReq.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readCookieHwid(): string | null {
  try {
    if (typeof document === 'undefined' || !document.cookie) return null;
    const match = document.cookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${PERSISTENT_HWID_COOKIE}=`));
    if (!match) return null;
    const raw = decodeURIComponent(match.slice(PERSISTENT_HWID_COOKIE.length + 1)).trim().toUpperCase();
    return isValidMachineIdFormat(raw) && raw !== 'ANY_HARDWARE_ID' ? raw : null;
  } catch {
    return null;
  }
}

function writeCookieHwid(hwid: string): void {
  try {
    if (typeof document === 'undefined') return;
    const clean = (hwid || '').trim().toUpperCase();
    if (!clean) return;
    const maxAgeTenYears = 10 * 365 * 24 * 60 * 60;
    document.cookie = `${PERSISTENT_HWID_COOKIE}=${encodeURIComponent(clean)}; path=/; max-age=${maxAgeTenYears}; SameSite=Lax`;
  } catch {
    // ignore cookie errors in restricted contexts
  }
}

function fnv1aHashHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function computeDeterministicBrowserHardwareId(): string {
  const signals = getHardwareFingerprintSignals();
  const canonicalSeed = [
    'HISABVEDA-HWID-STABLE-V5',
    signals.webglVendor,
    signals.webglRenderer,
    String(signals.screenWidth),
    String(signals.screenHeight),
    String(signals.hardwareConcurrency),
    signals.platform,
  ].join('|');
  const hex8 = sha256HexSync(canonicalSeed).slice(0, 8).toUpperCase();
  return isTouchOrMobileDevice() ? `HV-MOB-${hex8}` : `HV-PC-${hex8}`;
}

export async function cacheSealedEnvelopeInIndexedDB(
  serializedEnvelope: string,
  maxObservedTimeMs: number
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.open(HARDWARE_ID_INDEXED_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(HARDWARE_ID_INDEXED_DB_STORE)) {
          db.createObjectStore(HARDWARE_ID_INDEXED_DB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(HARDWARE_ID_INDEXED_DB_STORE, 'readwrite');
          const store = tx.objectStore(HARDWARE_ID_INDEXED_DB_STORE);
          store.put(
            {
              serializedEnvelope,
              maxObservedTimeMs,
              updatedAtIso: new Date().toISOString(),
            },
            'sealed_license_envelope'
          );
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readSealedEnvelopeFromIndexedDB(): Promise<{
  serializedEnvelope: string | null;
  maxObservedTimeMs: number;
}> {
  if (typeof indexedDB === 'undefined') return { serializedEnvelope: null, maxObservedTimeMs: 0 };
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(HARDWARE_ID_INDEXED_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(HARDWARE_ID_INDEXED_DB_STORE)) {
          db.createObjectStore(HARDWARE_ID_INDEXED_DB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(HARDWARE_ID_INDEXED_DB_STORE, 'readonly');
          const store = tx.objectStore(HARDWARE_ID_INDEXED_DB_STORE);
          const getReq = store.get('sealed_license_envelope');
          getReq.onsuccess = () => {
            const val = getReq.result;
            db.close();
            const serializedEnvelope = typeof val?.serializedEnvelope === 'string' ? val.serializedEnvelope : null;
            const maxObservedTimeMs = Number(val?.maxObservedTimeMs || 0);
            resolve({ serializedEnvelope, maxObservedTimeMs });
          };
          getReq.onerror = () => {
            db.close();
            resolve({ serializedEnvelope: null, maxObservedTimeMs: 0 });
          };
        } catch {
          resolve({ serializedEnvelope: null, maxObservedTimeMs: 0 });
        }
      };
      req.onerror = () => resolve({ serializedEnvelope: null, maxObservedTimeMs: 0 });
    } catch {
      resolve({ serializedEnvelope: null, maxObservedTimeMs: 0 });
    }
  });
}

export async function hydrateAndSyncDeterministicHardwareId(): Promise<{
  machineId: string;
  deviceModel: string;
}> {
  const machineId = getOrGenerateMachineId();
  const deviceModel = getDeviceLabelAndModel();
  await cacheHardwareIdInIndexedDB(machineId, deviceModel);

  try {
    const dbEnv = await readSealedEnvelopeFromIndexedDB();
    if (dbEnv.serializedEnvelope && !safeReadLocalStorage(LICENSE_ENVELOPE_STORAGE_KEY)) {
      safeWriteLocalStorage(LICENSE_ENVELOPE_STORAGE_KEY, dbEnv.serializedEnvelope);
      memorySealedEnvelopeCache = dbEnv.serializedEnvelope;
    }
  } catch {
    // ignore
  }

  return { machineId, deviceModel };
}

export function getOrGenerateMachineId(): string {
  try {
    // Priority 1: Electron Desktop Native Hardware Machine ID
    if (typeof window !== 'undefined' && window.hisabvedaDesktop?.getMachineId) {
      const desktopId = window.hisabvedaDesktop.getMachineId();
      if (desktopId && typeof desktopId === 'string' && desktopId.trim()) {
        const normalized = desktopId.trim().toUpperCase();
        safeWriteLocalStorage(MACHINE_ID_STORAGE_KEY, normalized);
        safeWriteLocalStorage(MOBILE_MACHINE_ID_STORAGE_KEY, normalized);
        writeCookieHwid(normalized);
        void cacheHardwareIdInIndexedDB(normalized);
        return normalized;
      }
    }

    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      const nodeSeed = [
        'HISABVEDA-NODE-HWID-V3',
        typeof process !== 'undefined' ? `${process.platform}|${process.arch}|${process.cwd()}` : 'NODE',
      ].join('|');
      return `HV-HWID-${sha256HexSync(nodeSeed)}`;
    }

    // Priority 2: Existing saved MACHINE_ID_STORAGE_KEY or MOBILE_MACHINE_ID_STORAGE_KEY (normal Web & PWA share exact ID)
    const storedLocalId = (safeReadLocalStorage(MACHINE_ID_STORAGE_KEY) || '').trim().toUpperCase();
    const storedMobileId = (safeReadLocalStorage(MOBILE_MACHINE_ID_STORAGE_KEY) || '').trim().toUpperCase();
    const cookieId = readCookieHwid();
    const existingCandidate =
      (isValidMachineIdFormat(storedLocalId) && storedLocalId !== 'ANY_HARDWARE_ID' ? storedLocalId : null) ||
      (isValidMachineIdFormat(storedMobileId) && storedMobileId !== 'ANY_HARDWARE_ID' ? storedMobileId : null) ||
      cookieId;

    if (existingCandidate) {
      safeWriteLocalStorage(MACHINE_ID_STORAGE_KEY, existingCandidate);
      safeWriteLocalStorage(MOBILE_MACHINE_ID_STORAGE_KEY, existingCandidate);
      writeCookieHwid(existingCandidate);
      void cacheHardwareIdInIndexedDB(existingCandidate);
      return existingCandidate;
    }

    // Priority 3: Deterministic stable hardware seed (HISABVEDA-HWID-STABLE-V5 — excludes canvasHash & devicePixelRatio)
    const deterministicId = computeDeterministicBrowserHardwareId();
    safeWriteLocalStorage(MOBILE_MACHINE_ID_STORAGE_KEY, deterministicId);
    safeWriteLocalStorage(MACHINE_ID_STORAGE_KEY, deterministicId);
    writeCookieHwid(deterministicId);
    void cacheHardwareIdInIndexedDB(deterministicId);
    return deterministicId;
  } catch {
    return isTouchOrMobileDevice()
      ? `HV-MOB-${fnv1aHashHex('HISABVEDA-FALLBACK-MOB-V5')}`
      : `HV-PC-${fnv1aHashHex('HISABVEDA-FALLBACK-PC-V5')}`;
  }
}

export interface HardwareBindingInfo {
  machineId: string;
  deviceModel: string;
  isDesktopHardwareVerified: boolean;
  hostname?: string;
  platform?: string;
  arch?: string;
  cpuModel?: string;
  cpuCores?: number;
  hasSystemUuid?: boolean;
  hasMachineGuid?: boolean;
  hasDiskSerial?: boolean;
}

export function getHardwareBindingInfo(): HardwareBindingInfo {
  const machineId = getOrGenerateMachineId();
  const deviceModel = getDeviceLabelAndModel();
  try {
    if (typeof window !== 'undefined' && window.hisabvedaDesktop?.getHardwareSummary) {
      const summary = window.hisabvedaDesktop.getHardwareSummary();
      if (summary) {
        return {
          machineId: (summary.machineId || machineId).trim().toUpperCase(),
          deviceModel,
          isDesktopHardwareVerified: true,
          hostname: summary.hostname,
          platform: summary.platform,
          arch: summary.arch,
          cpuModel: summary.cpuModel,
          cpuCores: summary.cpuCores,
          hasSystemUuid: summary.hasSystemUuid,
          hasMachineGuid: summary.hasMachineGuid,
          hasDiskSerial: (summary as any).hasDiskSerial,
        };
      }
    }
  } catch {
    // fallback below
  }
  return {
    machineId,
    deviceModel,
    isDesktopHardwareVerified: isDesktopAppRuntime(),
  };
}

export interface ConsumedActivationEntry {
  licenseId: string;
  nonceHash: string;
  activationCodeHash: string;
  hwid: string;
  consumedAtIso: string;
}

export interface SealedLicenseEnvelope {
  v: 1;
  machineId: string;
  maxObservedTimeMs: number;
  lastVerifiedServerTimeMs: number;
  trialStartDate: string;
  trialActivated?: boolean;
  trialBusinessName?: string;
  trialMobile?: string;
  license: LicenseInfo | null;
  consumedSerials?: ConsumedActivationEntry[];
}

function computeEnvelopeMac(machineId: string, bodyJson: string): string {
  return hmacSha256HexSync(`HV_ENVELOPE_MAC_V1:${machineId.trim().toUpperCase()}`, bodyJson);
}

function encryptVaultBytesSync(plainText: string, machineId: string, saltHex: string): string {
  const plainBytes = utf8ToBytes(plainText);
  const cipher = new Uint8Array(plainBytes.length);
  const keyBase = `HV_CONSUMED_ENC_V1|${machineId.trim().toUpperCase()}|${saltHex}`;
  for (let offset = 0; offset < plainBytes.length; offset += 32) {
    const blockIdx = Math.floor(offset / 32);
    const keystream = sha256BytesSync(utf8ToBytes(`${keyBase}|${blockIdx}`));
    const blockEnd = Math.min(plainBytes.length, offset + 32);
    for (let i = offset; i < blockEnd; i++) {
      cipher[i] = plainBytes[i] ^ keystream[i - offset];
    }
  }
  return bytesToBase64(cipher);
}

function decryptVaultBytesSync(cipherB64: string, machineId: string, saltHex: string): string {
  const cipher = base64ToBytes(cipherB64);
  const plain = new Uint8Array(cipher.length);
  const keyBase = `HV_CONSUMED_ENC_V1|${machineId.trim().toUpperCase()}|${saltHex}`;
  for (let offset = 0; offset < cipher.length; offset += 32) {
    const blockIdx = Math.floor(offset / 32);
    const keystream = sha256BytesSync(utf8ToBytes(`${keyBase}|${blockIdx}`));
    const blockEnd = Math.min(cipher.length, offset + 32);
    for (let i = offset; i < blockEnd; i++) {
      plain[i] = cipher[i] ^ keystream[i - offset];
    }
  }
  return bytesToUtf8(plain);
}

let memorySealedEnvelopeCache: string | null = null;

export function sealLicenseCacheEnvelope(
  envelope: Omit<SealedLicenseEnvelope, 'v' | 'machineId'>,
  machineId: string = getOrGenerateMachineId()
): string {
  const normId = machineId.trim().toUpperCase();
  const existing = readSealedLicenseCacheEnvelope(normId);
  const mergedConsumed = envelope.consumedSerials ?? existing.envelope?.consumedSerials ?? [];
  const resolvedTrialActivated = Boolean(
    envelope.trialActivated ||
    existing.envelope?.trialActivated ||
    envelope.license?.trialActivated ||
    envelope.license?.isLicensed
  );
  const resolvedBusinessName =
    envelope.trialBusinessName ||
    existing.envelope?.trialBusinessName ||
    envelope.license?.registeredOwner ||
    undefined;
  const resolvedMobile =
    envelope.trialMobile ||
    existing.envelope?.trialMobile ||
    envelope.license?.trialMobile ||
    undefined;
  const payload: SealedLicenseEnvelope = {
    v: 1,
    machineId: normId,
    maxObservedTimeMs: Math.max(0, Number(envelope.maxObservedTimeMs || 0)),
    lastVerifiedServerTimeMs: Math.max(0, Number(envelope.lastVerifiedServerTimeMs || 0)),
    trialStartDate: envelope.trialStartDate || new Date().toISOString(),
    ...(resolvedTrialActivated ? { trialActivated: true } : {}),
    ...(resolvedBusinessName ? { trialBusinessName: resolvedBusinessName } : {}),
    ...(resolvedMobile ? { trialMobile: resolvedMobile } : {}),
    license: envelope.license || null,
    ...(mergedConsumed.length > 0 ? { consumedSerials: mergedConsumed } : {}),
  };
  const bodyJson = JSON.stringify(payload);
  const hmac = computeEnvelopeMac(normId, bodyJson);
  const serialized = JSON.stringify({ payload, hmac });
  memorySealedEnvelopeCache = serialized;
  safeWriteLocalStorage(LICENSE_ENVELOPE_STORAGE_KEY, serialized);
  void cacheSealedEnvelopeInIndexedDB(serialized, payload.maxObservedTimeMs);
  return serialized;
}

export function readSealedLicenseCacheEnvelope(
  machineId: string = getOrGenerateMachineId()
): { exists: boolean; tampered: boolean; envelope: SealedLicenseEnvelope | null } {
  let raw = safeReadLocalStorage(LICENSE_ENVELOPE_STORAGE_KEY);
  if (!raw && memorySealedEnvelopeCache) {
    raw = memorySealedEnvelopeCache;
  }
  if (!raw) {
    return { exists: false, tampered: false, envelope: null };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.payload || typeof parsed.hmac !== 'string') {
      return { exists: true, tampered: true, envelope: null };
    }
    const normId = machineId.trim().toUpperCase();
    const expectedHmac = computeEnvelopeMac(normId, JSON.stringify(parsed.payload));
    if (!constantTimeHexEqual(parsed.hmac.toUpperCase(), expectedHmac)) {
      return { exists: true, tampered: true, envelope: null };
    }
    return { exists: true, tampered: false, envelope: parsed.payload as SealedLicenseEnvelope };
  } catch {
    return { exists: true, tampered: true, envelope: null };
  }
}

export function readConsumedActivationsRegistry(
  machineId: string = getOrGenerateMachineId()
): { tampered: boolean; entries: ConsumedActivationEntry[] } {
  const normId = machineId.trim().toUpperCase();
  const envelopeRes = readSealedLicenseCacheEnvelope(normId);
  const envEntries = Array.isArray(envelopeRes.envelope?.consumedSerials)
    ? envelopeRes.envelope!.consumedSerials!
    : [];

  const raw = safeReadLocalStorage(CONSUMED_ACTIVATIONS_STORAGE_KEY);
  if (!raw) {
    return { tampered: envelopeRes.tampered, entries: envEntries };
  }

  try {
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.v !== 1 ||
      typeof parsed.salt !== 'string' ||
      typeof parsed.ct !== 'string' ||
      typeof parsed.mac !== 'string'
    ) {
      return { tampered: true, entries: envEntries };
    }
    const expectedMac = hmacSha256HexSync(
      `HV_CONSUMED_MAC_V1:${normId}`,
      `${parsed.v}|${parsed.salt}|${parsed.ct}`
    );
    if (!constantTimeHexEqual(parsed.mac.toUpperCase(), expectedMac)) {
      return { tampered: true, entries: envEntries };
    }
    const plainJson = decryptVaultBytesSync(parsed.ct, normId, parsed.salt);
    const decoded = JSON.parse(plainJson);
    if (!Array.isArray(decoded)) {
      return { tampered: true, entries: envEntries };
    }
    const mergedMap = new Map<string, ConsumedActivationEntry>();
    for (const item of [...envEntries, ...(decoded as ConsumedActivationEntry[])]) {
      if (item && typeof item.licenseId === 'string') {
        mergedMap.set(item.licenseId, item);
      }
    }
    return { tampered: envelopeRes.tampered, entries: Array.from(mergedMap.values()) };
  } catch {
    return { tampered: true, entries: envEntries };
  }
}

export function writeConsumedActivationsRegistry(
  entries: ConsumedActivationEntry[],
  machineId: string = getOrGenerateMachineId()
): void {
  const normId = machineId.trim().toUpperCase();
  const salt = sha256HexSync(`${normId}|${entries.length}|${Date.now()}`).slice(0, 24);
  const ct = encryptVaultBytesSync(JSON.stringify(entries), normId, salt);
  const mac = hmacSha256HexSync(`HV_CONSUMED_MAC_V1:${normId}`, `1|${salt}|${ct}`);
  safeWriteLocalStorage(
    CONSUMED_ACTIVATIONS_STORAGE_KEY,
    JSON.stringify({ v: 1, salt, ct, mac })
  );
}

export function normalizeActivationCode(rawCode: string): string {
  const clean = (rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 11 && clean.startsWith('ACT')) {
    return `ACT-${clean.slice(3, 7)}-${clean.slice(7, 11)}`;
  }
  if (clean.length === 8) {
    return `ACT-${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
  }
  return (rawCode || '').trim().toUpperCase();
}

export function deriveActivationCode(certificate: string, expectedMachineId?: string): string {
  try {
    const trimmed = (certificate || '').trim();
    const parts = trimmed.split('.');
    if (parts.length !== 3 || parts[0] !== 'HV-LIC-V3') return '';
    const decodedJson = bytesToUtf8(base64ToBytes(parts[1]));
    const payload = JSON.parse(decodedJson) as SignedLicensePayloadV3;
    if (!payload || !payload.licenseId || !payload.hwid) return '';
    const payloadHwid = String(payload.hwid).trim().toUpperCase();
    const effectiveHwid =
      payloadHwid === 'ANY_HARDWARE_ID'
        ? 'ANY_HARDWARE_ID'
        : (expectedMachineId ? expectedMachineId.trim().toUpperCase() : payloadHwid);
    const seed = `HV-ACT-V1|${parts[2]}|${effectiveHwid}|${String(payload.licenseId).trim()}|${String(payload.nonce || '').trim()}`;
    const digest = sha256BytesSync(utf8ToBytes(seed));
    let chars = '';
    for (let i = 0; i < 8; i++) {
      chars += ACTIVATION_CODE_ALPHABET[digest[i] & 31];
    }
    return `ACT-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
  } catch {
    return '';
  }
}

export function isActivationCodeConsumed(
  payload: Pick<SignedLicensePayloadV3, 'licenseId' | 'nonce' | 'hwid'>,
  activationCode: string,
  machineId: string = getOrGenerateMachineId()
): { consumed: boolean; tampered: boolean } {
  const reg = readConsumedActivationsRegistry(machineId);
  if (reg.tampered) {
    return { consumed: true, tampered: true };
  }
  const normCode = normalizeActivationCode(activationCode);
  const nonceHash = sha256HexSync(`${payload.licenseId}|${payload.nonce || ''}|${payload.hwid}`);
  const codeHash = sha256HexSync(`${normCode}|${payload.licenseId}`);
  const match = reg.entries.some(
    (entry) =>
      entry.licenseId === payload.licenseId ||
      entry.nonceHash === nonceHash ||
      entry.activationCodeHash === codeHash
  );
  return { consumed: match, tampered: false };
}

// ---------------------------------------------------------------------------
// Monotonic Clock & Server Time Attestation
// ---------------------------------------------------------------------------

let lastVerifiedServerTimeCacheMs = 0;

export function getLastVerifiedServerTimeMs(): number {
  const env = readSealedLicenseCacheEnvelope();
  return Math.max(lastVerifiedServerTimeCacheMs, env.envelope?.lastVerifiedServerTimeMs || 0);
}

export async function syncServerClockFromApi(apiBaseUrl = ''): Promise<number | null> {
  if (typeof fetch !== 'function') return null;
  try {
    const endpoint = apiBaseUrl ? `${apiBaseUrl.replace(/\/+$/, '')}/api/license/time` : resolveApiUrl('/api/license/time');
    const res = await fetch(endpoint, { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return null;
    const json = await res.json();
    const serverTimeMs = Number(json?.serverTimeMs || 0);
    if (!Number.isFinite(serverTimeMs) || serverTimeMs <= 0) return null;

    // Verify server Ed25519 signature on time payload if publicKeyB64 & signature provided
    if (json.signature && json.publicKeyB64 && json.nonce) {
      const msg = utf8ToBytes(`HV-TIME-V1.${serverTimeMs}.${json.nonce}`);
      const sig = base64ToBytes(String(json.signature));
      const pub = base64ToBytes(String(json.publicKeyB64));
      if (pub.length !== nacl.sign.publicKeyLength || sig.length !== nacl.sign.signatureLength) {
        return null;
      }
      if (!nacl.sign.detached.verify(msg, sig, pub)) {
        return null;
      }
    }

    lastVerifiedServerTimeCacheMs = Math.max(lastVerifiedServerTimeCacheMs, serverTimeMs);
    const machineId = getOrGenerateMachineId();
    const current = readSealedLicenseCacheEnvelope(machineId);
    sealLicenseCacheEnvelope(
      {
        maxObservedTimeMs: Math.max(current.envelope?.maxObservedTimeMs || 0, serverTimeMs),
        lastVerifiedServerTimeMs: lastVerifiedServerTimeCacheMs,
        trialStartDate: current.envelope?.trialStartDate || new Date(serverTimeMs).toISOString(),
        trialActivated: current.envelope?.trialActivated ?? true,
        license: current.envelope?.license || null,
      },
      machineId
    );
    return serverTimeMs;
  } catch {
    return null;
  }
}

export interface ClockIntegrityResult {
  clockTampered: boolean;
  highWaterMs: number;
  effectiveNowMs: number;
}

export function checkAndAdvanceClockWatermark(
  license?: LicenseInfo,
  nowMs: number = Date.now()
): ClockIntegrityResult {
  const machineId = getOrGenerateMachineId();
  const envelopeRes = readSealedLicenseCacheEnvelope(machineId);
  const envHighWater = envelopeRes.envelope?.maxObservedTimeMs || 0;
  const envServerTime = envelopeRes.envelope?.lastVerifiedServerTimeMs || 0;

  let storedWatermark = 0;
  const rawWatermark = safeReadLocalStorage(CLOCK_WATERMARK_STORAGE_KEY);
  if (rawWatermark) {
    const parsed = Number(rawWatermark);
    if (Number.isFinite(parsed) && parsed > 0) {
      storedWatermark = parsed;
    }
  }

  let desktopClockTampered = false;
  let desktopMaxMs = 0;
  if (typeof window !== 'undefined' && window.hisabvedaDesktop?.checkClockSync) {
    try {
      const desktopRes = window.hisabvedaDesktop.checkClockSync(nowMs);
      if (desktopRes) {
        desktopClockTampered = Boolean(desktopRes.clockTampered);
        desktopMaxMs = Number(desktopRes.maxObservedTimeMs || 0);
      }
    } catch {
      // ignore desktop bridge error
    }
  }

  const licenseLastKnownMs = license?.lastKnownTimestamp ? Date.parse(license.lastKnownTimestamp) : 0;
  const trialStartMs = license?.trialStartDate ? Date.parse(license.trialStartDate) : 0;
  const activatedMs = (license?.activatedAtIso || license?.activatedDate)
    ? Date.parse(license.activatedAtIso || license.activatedDate || '')
    : 0;

  const previousHighWater = Math.max(
    storedWatermark,
    envHighWater,
    envServerTime,
    lastVerifiedServerTimeCacheMs,
    desktopMaxMs,
    Number.isFinite(licenseLastKnownMs) ? licenseLastKnownMs : 0,
    Number.isFinite(activatedMs) ? activatedMs : 0
  );

  const rolledBackFromWatermark =
    previousHighWater > 0 && nowMs + CLOCK_SKEW_TOLERANCE_MS < previousHighWater;
  const rolledBackBeforeTrial =
    Number.isFinite(trialStartMs) && trialStartMs > 0 && nowMs + CLOCK_SKEW_TOLERANCE_MS < trialStartMs;

  if (desktopClockTampered || rolledBackFromWatermark || rolledBackBeforeTrial) {
    const preservedHighWater = Math.max(
      previousHighWater,
      Number.isFinite(trialStartMs) ? trialStartMs : 0
    );
    if (preservedHighWater > 0) {
      safeWriteLocalStorage(CLOCK_WATERMARK_STORAGE_KEY, String(preservedHighWater));
    }
    return {
      clockTampered: true,
      highWaterMs: preservedHighWater,
      effectiveNowMs: Math.max(nowMs, preservedHighWater),
    };
  }

  const nextHighWater = Math.max(previousHighWater, nowMs);
  safeWriteLocalStorage(CLOCK_WATERMARK_STORAGE_KEY, String(nextHighWater));

  const currentEnv = readSealedLicenseCacheEnvelope(machineId);
  if (currentEnv.envelope) {
    const updatedPayload = {
      ...currentEnv.envelope,
      maxObservedTimeMs: Math.max(currentEnv.envelope.maxObservedTimeMs, nextHighWater),
    };
    const bodyJson = JSON.stringify(updatedPayload);
    const hmac = computeEnvelopeMac(machineId, bodyJson);
    const serialized = JSON.stringify({ payload: updatedPayload, hmac });
    memorySealedEnvelopeCache = serialized;
    safeWriteLocalStorage(LICENSE_ENVELOPE_STORAGE_KEY, serialized);
    void cacheSealedEnvelopeInIndexedDB(serialized, nextHighWater);
  }

  return {
    clockTampered: false,
    highWaterMs: nextHighWater,
    effectiveNowMs: nowMs,
  };
}

// ---------------------------------------------------------------------------
// Ed25519 Signed License Certificate Parsing & Verification (Public Key Only)
// ---------------------------------------------------------------------------

export interface SignedLicensePayloadV3 {
  v: 3;
  app: 'HISABVEDA_ERP';
  licenseId: string;
  clientName: string;
  gstinOrReg?: string;
  hwid: string;
  plan: 'TRIAL' | 'STANDARD_ANNUAL' | 'PRO_PERPETUAL' | 'ENTERPRISE';
  edition?: LicenseEdition;
  validity?: LicenseValidity;
  mode: 'SINGLE_USER' | 'MULTI_USER';
  maxSeats: number;
  maxDevices?: number;
  ownerEmail?: string;
  issuedAtMs: number;
  expiresAtMs: number;
  serverTimeMs?: number;
  nonce?: string;
}

export interface LicenseEditionMeta {
  id: LicenseEdition;
  label: string;
  labelHi: string;
  summary: string;
  summaryHi: string;
  mode: 'SINGLE_USER' | 'MULTI_USER';
  maxSeats: number;
  maxCompanies: number;
}

export const LICENSE_EDITION_METADATA: Record<LicenseEdition, LicenseEditionMeta> = {
  STARTER: {
    id: 'STARTER',
    label: 'Starter Edition',
    labelHi: 'स्टार्टर एडिशन',
    summary: '1 Desktop PC + 1 Owner Mobile View (1 Company)',
    summaryHi: '1 डेस्कटॉप PC + 1 ओनर मोबाइल व्यू (1 कंपनी)',
    mode: 'SINGLE_USER',
    maxSeats: 1,
    maxCompanies: 1,
  },
  BUSINESS: {
    id: 'BUSINESS',
    label: 'Business Pro Edition',
    labelHi: 'बिजनेस प्रो एडिशन',
    summary: '1 Desktop PC + 3 Staff/Mobile Views (1+3, up to 5 Companies)',
    summaryHi: '1 डेस्कटॉप PC + 3 स्टाफ/मोबाइल व्यू (1+3, अधिकतम 5 कंपनियाँ)',
    mode: 'MULTI_USER',
    maxSeats: 3,
    maxCompanies: 5,
  },
  ENTERPRISE: {
    id: 'ENTERPRISE',
    label: 'CA & Enterprise Suite',
    labelHi: 'CA एवं एंटरप्राइज सूट',
    summary: '1 Desktop PC + 5 Staff/Mobile Views (1+5, Unlimited Companies & CAs)',
    summaryHi: '1 डेस्कटॉप PC + 5 स्टाफ/मोबाइल व्यू (1+5, असीमित कंपनियाँ & CA)',
    mode: 'MULTI_USER',
    maxSeats: 5,
    maxCompanies: Infinity,
  },
};

export interface LicenseValidityMeta {
  id: LicenseValidity;
  label: string;
  labelHi: string;
  shortLabel: string;
  validityDays: number;
}

export const LICENSE_VALIDITY_METADATA: Record<LicenseValidity, LicenseValidityMeta> = {
  TRIAL: {
    id: 'TRIAL',
    label: '7-Day Trial',
    labelHi: '7-दिवसीय ट्रायल',
    shortLabel: '7-Day Trial',
    validityDays: 7,
  },
  ANNUAL: {
    id: 'ANNUAL',
    label: 'Annual License (1 Year)',
    labelHi: 'वार्षिक लाइसेंस (1 वर्ष)',
    shortLabel: 'Annual License',
    validityDays: 365,
  },
  THREE_YEARS: {
    id: 'THREE_YEARS',
    label: '3 Years License',
    labelHi: '3-वर्षीय लाइसेंस',
    shortLabel: '3 Years',
    validityDays: 1095,
  },
  LIFETIME: {
    id: 'LIFETIME',
    label: 'Lifetime License (One-Time)',
    labelHi: 'आजीवन लाइसेंस (One-Time)',
    shortLabel: 'Lifetime License',
    validityDays: 9999,
  },
};

export function resolvePlanFromEditionAndValidity(
  edition: LicenseEdition,
  validity: LicenseValidity
): SignedLicensePayloadV3['plan'] {
  if (validity === 'TRIAL') return 'TRIAL';
  if (validity === 'LIFETIME') return 'PRO_PERPETUAL';
  if (edition === 'ENTERPRISE') return 'ENTERPRISE';
  return 'STANDARD_ANNUAL';
}

export function resolveEditionFromPayload(
  payload: Pick<SignedLicensePayloadV3, 'edition' | 'plan' | 'mode'>
): LicenseEdition {
  if (payload.edition === 'STARTER' || payload.edition === 'BUSINESS' || payload.edition === 'ENTERPRISE') {
    return payload.edition;
  }
  if (payload.plan === 'ENTERPRISE') return 'ENTERPRISE';
  if (payload.mode === 'SINGLE_USER' && payload.plan === 'STANDARD_ANNUAL') return 'STARTER';
  return 'BUSINESS';
}

export function resolveValidityFromPayload(
  payload: Pick<SignedLicensePayloadV3, 'validity' | 'plan' | 'issuedAtMs' | 'expiresAtMs'>
): LicenseValidity {
  if (payload.validity === 'TRIAL' || payload.validity === 'ANNUAL' || payload.validity === 'THREE_YEARS' || payload.validity === 'LIFETIME') {
    return payload.validity;
  }
  if (payload.plan === 'TRIAL') return 'TRIAL';
  const spanDays =
    Number.isFinite(payload.expiresAtMs) && Number.isFinite(payload.issuedAtMs)
      ? (payload.expiresAtMs - payload.issuedAtMs) / 86400000
      : 0;
  if (payload.plan === 'PRO_PERPETUAL' || spanDays >= 3650) return 'LIFETIME';
  if (spanDays >= 1000 && spanDays <= 1200) return 'THREE_YEARS';
  return 'ANNUAL';
}

export function toPlanTier(
  edition?: LicenseEdition,
  rawPlanTier?: string | null
): PlanTier {
  const norm = String(rawPlanTier || '').trim().toUpperCase();
  if (norm === 'ENTERPRISE_CA' || norm === 'ENTERPRISE') return 'ENTERPRISE_CA';
  if (norm === 'BUSINESS_PRO' || norm === 'BUSINESS') return 'BUSINESS_PRO';
  if (norm === 'STARTER') return 'STARTER';
  if (edition === 'ENTERPRISE') return 'ENTERPRISE_CA';
  if (edition === 'STARTER') return 'STARTER';
  return 'BUSINESS_PRO';
}

export function fromPlanTier(planTier?: string | null): LicenseEdition {
  const norm = String(planTier || '').trim().toUpperCase();
  if (norm === 'ENTERPRISE_CA' || norm === 'ENTERPRISE') return 'ENTERPRISE';
  if (norm === 'STARTER') return 'STARTER';
  return 'BUSINESS';
}

export function formatLicenseEditionBadge(
  edition: LicenseEdition,
  validity: LicenseValidity,
  isHindi = false
): string {
  const ed = LICENSE_EDITION_METADATA[edition] || LICENSE_EDITION_METADATA.BUSINESS;
  const val = LICENSE_VALIDITY_METADATA[validity] || LICENSE_VALIDITY_METADATA.ANNUAL;
  if (isHindi) {
    return `${ed.labelHi} — ${val.labelHi}`;
  }
  const valShort =
    validity === 'LIFETIME'
      ? 'Lifetime License'
      : validity === 'THREE_YEARS'
        ? '3 Years License'
        : validity === 'TRIAL'
          ? '7-Day Trial'
          : 'Annual License (1 Year)';
  return `${ed.label} — ${valShort}`;
}

export interface EditionEntitlements {
  edition: LicenseEdition;
  planTier: PlanTier;
  editionLabel: string;
  editionLabelHi: string;
  editionSummary: string;
  validity: LicenseValidity;
  validityLabel: string;
  badgeText: string;
  isFullTrialEvaluation: boolean;
  isCommercialActive: boolean;
  activatedAt?: number;
  amcExpiresAt?: number;
  isAmcExpired: boolean;
  amcDaysRemaining: number | null;
  maxCompanies: number;
  maxSeats: number;
  allowMultiCompany: boolean;
  allowMultiCounterSync: boolean;
  allowAiScanner: boolean;
  allowMobileSync: boolean;
  allowCaAudit: boolean;
  allowAllIndustryPresets: boolean;
  allowPayroll: boolean;
  allowEWayBill: boolean;
  allowMultiDeviceLiveSync: boolean;
  allowTdsAndGstr2b: boolean;
  aiScannerLockReason: 'NONE' | 'PLAN_UPGRADE' | 'AMC_EXPIRED' | 'TRIAL_EXPIRED';
  mobileSyncLockReason: 'NONE' | 'AMC_EXPIRED' | 'TRIAL_EXPIRED';
}

export interface VerifySignedCertificateResult {
  isValid: boolean;
  reason?: 'MALFORMED' | 'INVALID_SIGNATURE' | 'MACHINE_MISMATCH' | 'EXPIRED';
  error?: string;
  payload?: SignedLicensePayloadV3;
}

export function parseAndVerifySignedLicense(
  licString: string,
  expectedMachineId?: string,
  nowMs: number = Date.now(),
  options?: {
    publicKeyB64?: string;
    skipMachineCheck?: boolean;
    skipExpiryCheck?: boolean;
  }
): VerifySignedCertificateResult {
  try {
    const trimmed = (licString || '').trim();
    if (!trimmed.startsWith('HV-LIC-V3.')) {
      return {
        isValid: false,
        reason: 'MALFORMED',
        error: 'Invalid or legacy license format. Only Ed25519-signed HV-LIC-V3 certificates are accepted.',
      };
    }

    const parts = trimmed.split('.');
    if (parts.length !== 3) {
      return { isValid: false, reason: 'MALFORMED', error: 'Malformed HV-LIC-V3 certificate structure.' };
    }

    const unsignedToken = `${parts[0]}.${parts[1]}`;
    const sigBytes = base64ToBytes(parts[2]);
    const pubKeyBytes = base64ToBytes(getConfiguredPublicKeyB64(options?.publicKeyB64));

    if (
      sigBytes.length !== nacl.sign.signatureLength ||
      pubKeyBytes.length !== nacl.sign.publicKeyLength
    ) {
      return {
        isValid: false,
        reason: 'INVALID_SIGNATURE',
        error: 'Invalid Ed25519 signature or public key length.',
      };
    }

    const sigOk = nacl.sign.detached.verify(utf8ToBytes(unsignedToken), sigBytes, pubKeyBytes);
    if (!sigOk) {
      return {
        isValid: false,
        reason: 'INVALID_SIGNATURE',
        error: 'Ed25519 cryptographic signature verification failed (tampered or forged certificate).',
      };
    }

    const decodedJson = bytesToUtf8(base64ToBytes(parts[1]));
    const payload = JSON.parse(decodedJson) as SignedLicensePayloadV3;

    if (
      !payload ||
      payload.v !== 3 ||
      payload.app !== 'HISABVEDA_ERP' ||
      !payload.clientName ||
      !payload.hwid ||
      !Number.isFinite(payload.expiresAtMs)
    ) {
      return { isValid: false, reason: 'MALFORMED', error: 'Signed license payload is missing required claims.' };
    }

    const payloadHwid = String(payload.hwid).trim().toUpperCase();
    const targetHwid = expectedMachineId ? expectedMachineId.trim().toUpperCase() : '';
    if (!options?.skipMachineCheck && targetHwid && payloadHwid !== 'ANY_HARDWARE_ID' && payloadHwid !== targetHwid) {
      return {
        isValid: false,
        reason: 'MACHINE_MISMATCH',
        error: `Machine ID mismatch: Certificate is locked to ${payloadHwid} (this PC is ${targetHwid}).`,
        payload,
      };
    }

    if (!options?.skipExpiryCheck && payload.expiresAtMs < nowMs) {
      return {
        isValid: false,
        reason: 'EXPIRED',
        error: 'Signed license certificate has expired.',
        payload,
      };
    }

    return { isValid: true, payload };
  } catch {
    return {
      isValid: false,
      reason: 'MALFORMED',
      error: 'Failed to decode Ed25519 license certificate.',
    };
  }
}

export function parseAndVerifyEncryptedLicenseString(
  licString: string,
  expectedMachineId?: string,
  nowMs: number = Date.now(),
  publicKeyB64?: string
): { isValid: boolean; data?: SignedLicensePayloadV3; error?: string } {
  const res = parseAndVerifySignedLicense(licString, expectedMachineId, nowMs, { publicKeyB64 });
  return {
    isValid: res.isValid,
    data: res.payload,
    error: res.error,
  };
}

// ---------------------------------------------------------------------------
// Trial Status, License Validation & Activation
// ---------------------------------------------------------------------------

export function getDefaultLicenseInfo(): LicenseInfo {
  const nowIso = new Date().toISOString();
  return {
    trialStartDate: nowIso,
    isLicensed: false,
    licenseKey: '',
    registeredOwner: '',
    machineId: getOrGenerateMachineId(),
    licenseType: 'TRIAL',
    lastKnownTimestamp: nowIso,
    clockTamperDetected: false,
  };
}

export type TrialLockReason =
  | 'NONE'
  | 'TRIAL_DAYS_EXPIRED'
  | 'TRIAL_VOUCHERS_EXCEEDED'
  | 'LICENSE_EXPIRED'
  | 'LICENSE_REVOKED'
  | 'CLOCK_TAMPERED'
  | 'MACHINE_MISMATCH'
  | 'MOBILE_MISMATCH'
  | 'DEVICE_LIMIT_EXCEEDED'
  | 'VAULT_TAMPERED';

export interface TrialStatus {
  isLicensed: boolean;
  trialActivated: boolean;
  daysElapsed: number;
  daysRemaining: number;
  hoursRemaining?: number;
  vouchersUsed: number;
  vouchersRemaining: number;
  maxTrialVouchers: number;
  maxTrialDays: number;
  isTrialExpired: boolean;
  clockTampered: boolean;
  machineMismatch: boolean;
  mobileMismatch?: boolean;
  deviceLimitExceeded?: boolean;
  activeDeviceCount?: number;
  maxDevices?: number;
  boundMobile?: string;
  registeredDevices?: RegisteredDeviceEntry[];
  vaultTampered?: boolean;
  lockReason: TrialLockReason;
  trialStartDate: Date;
  expiresAt?: Date | null;
  boundMachineId?: string;
  currentMachineId?: string;
  licenseType: string;
  licenseEdition?: LicenseEdition;
  licenseValidity?: LicenseValidity;
  editionBadge?: string;
  revokedReason?: string;
}

export interface KillSwitchLedgerEntry {
  minVersion: number;
  revokedMachineIds: string[];
  revokedAtIso: string;
  reason?: string;
}

export function readLicenseKillSwitchLedger(): Record<string, KillSwitchLedgerEntry> {
  try {
    const raw = safeReadLocalStorage(LICENSE_KILLSWITCH_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, KillSwitchLedgerEntry>;
  } catch {
    return {};
  }
}

export function recordLicenseKillSwitch(params: {
  licenseSerial?: string | null;
  minVersion?: number;
  revokedMachineIds?: string[];
  reason?: string;
}): void {
  const serial = (params.licenseSerial || '*').trim() || '*';
  const ledger = readLicenseKillSwitchLedger();
  const prev = ledger[serial];
  const mergedRevoked = Array.from(
    new Set([
      ...(prev?.revokedMachineIds || []).map((m) => m.trim().toUpperCase()),
      ...(params.revokedMachineIds || []).map((m) => m.trim().toUpperCase()),
    ].filter(Boolean))
  );
  const nextMinVer = Math.max(prev?.minVersion || 1, Number(params.minVersion || 1));
  ledger[serial] = {
    minVersion: nextMinVer,
    revokedMachineIds: mergedRevoked,
    revokedAtIso: new Date().toISOString(),
    ...(params.reason ? { reason: params.reason } : prev?.reason ? { reason: prev.reason } : {}),
  };
  try {
    safeWriteLocalStorage(LICENSE_KILLSWITCH_STORAGE_KEY, JSON.stringify(ledger));
  } catch {
    // ignore storage errors
  }
}

export function isLicenseKilledForMachine(
  license: LicenseInfo | null | undefined,
  machineId: string
): boolean {
  const normId = (machineId || '').trim().toUpperCase();
  if (!normId) return false;
  const serial = (license?.licenseSerial || '').trim();
  const licVer = Number(license?.licenseVersion || 1);
  const revokedList = Array.isArray(license?.revokedMachineIds)
    ? license!.revokedMachineIds!.map((m) => String(m || '').trim().toUpperCase())
    : [];
  if (revokedList.includes(normId)) return true;

  const ledger = readLicenseKillSwitchLedger();
  if (serial && ledger[serial]) {
    const entry = ledger[serial];
    if (entry.revokedMachineIds.includes(normId)) return true;
    if (licVer < entry.minVersion) return true;
  }
  if (!license?.isLicensed) {
    // Check whether this specific hardware machine was permanently killed across any serial when no fresh valid license is active
    for (const [entrySerial, entry] of Object.entries(ledger)) {
      if (entry.revokedMachineIds.includes(normId) && (!serial || serial === entrySerial)) {
        return true;
      }
    }
  }
  return false;
}

export function clearLocalLicenseCachesForKillSwitch(
  license?: LicenseInfo | null,
  options?: {
    machineId?: string;
    minVersion?: number;
    revokedMachineIds?: string[];
    reason?: string;
  }
): void {
  const normId = (options?.machineId || getOrGenerateMachineId()).trim().toUpperCase();
  const serial = (license?.licenseSerial || '').trim() || '*';
  const revokedIds = Array.from(
    new Set([
      ...(license?.revokedMachineIds || []),
      ...(options?.revokedMachineIds || []),
      normId,
    ].map((m) => String(m || '').trim().toUpperCase()).filter(Boolean))
  );
  recordLicenseKillSwitch({
    licenseSerial: serial,
    minVersion: Math.max(Number(license?.licenseVersion || 1), Number(options?.minVersion || 2)),
    revokedMachineIds: revokedIds,
    reason: options?.reason || 'License device binding was reset by Super Admin.',
  });

  try {
    const ls = typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : (globalThis as any)?.localStorage;
    if (ls) {
      ls.removeItem(LICENSE_BACKUP_STORAGE_KEY);
      if (serial && serial !== '*') {
        ls.removeItem(`${DEVICE_REGISTRY_STORAGE_KEY_PREFIX}${serial}`);
      }
      if (typeof ls.length === 'number' && typeof ls.key === 'function') {
        const keysToClear: string[] = [];
        for (let i = 0; i < ls.length; i++) {
          const k = ls.key(i);
          if (k && k.startsWith(DEVICE_REGISTRY_STORAGE_KEY_PREFIX)) {
            keysToClear.push(k);
          }
        }
        keysToClear.forEach((k) => ls.removeItem(k));
      }
    }
  } catch {
    // ignore storage errors
  }

  const existingEnv = readSealedLicenseCacheEnvelope(normId);
  if (!existingEnv.tampered) {
    sealLicenseCacheEnvelope(
      {
        maxObservedTimeMs: Math.max(Date.now(), existingEnv.envelope?.maxObservedTimeMs || 0),
        lastVerifiedServerTimeMs: Math.max(
          getLastVerifiedServerTimeMs(),
          existingEnv.envelope?.lastVerifiedServerTimeMs || 0
        ),
        trialStartDate: existingEnv.envelope?.trialStartDate || license?.trialStartDate || new Date().toISOString(),
        trialActivated: true,
        license: null,
        consumedSerials: existingEnv.envelope?.consumedSerials || [],
      },
      normId
    );
  }

  if (typeof window !== 'undefined' && window.hisabvedaDesktop) {
    const wipedDesktopState: LicenseInfo = {
      trialStartDate: license?.trialStartDate || new Date().toISOString(),
      trialActivated: true,
      isLicensed: false,
      licenseKey: '',
      ...(serial !== '*' ? { licenseSerial: serial } : {}),
      machineId: normId,
      licenseType: 'REVOKED',
      licenseVersion: Math.max(Number(license?.licenseVersion || 1), Number(options?.minVersion || 2)),
      revokedMachineIds: revokedIds,
      lastResetReason: options?.reason || 'Revoked by Super Admin Device Reset',
      lastKnownTimestamp: new Date().toISOString(),
    };
    saveLicenseToDesktopPersistence(wipedDesktopState).catch(() => false);
  }
}

function readLocalDeviceRegistry(licenseSerial: string): RegisteredDeviceEntry[] {
  if (!licenseSerial) return [];
  try {
    const raw = safeReadLocalStorage(`${DEVICE_REGISTRY_STORAGE_KEY_PREFIX}${licenseSerial}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalDeviceRegistry(licenseSerial: string, entries: RegisteredDeviceEntry[]): void {
  if (!licenseSerial) return;
  try {
    safeWriteLocalStorage(`${DEVICE_REGISTRY_STORAGE_KEY_PREFIX}${licenseSerial}`, JSON.stringify(entries));
  } catch {
    // ignore
  }
}

export function mergeRegisteredDevices(
  license: LicenseInfo | undefined,
  signedPayload?: SignedLicensePayloadV3
): RegisteredDeviceEntry[] {
  const serial = license?.licenseSerial || signedPayload?.licenseId || '';
  const fromLicense = Array.isArray(license?.registeredDevices) ? license.registeredDevices : [];
  const fromLocal = readLocalDeviceRegistry(serial);
  const byId = new Map<string, RegisteredDeviceEntry>();

  const pushEntry = (entry: RegisteredDeviceEntry) => {
    const mid = (entry.machineId || '').trim().toUpperCase();
    if (!mid || mid === 'ANY_HARDWARE_ID') return;
    if (!byId.has(mid)) {
      byId.set(mid, { ...entry, machineId: mid });
    }
  };

  fromLicense.forEach(pushEntry);
  fromLocal.forEach(pushEntry);

  const signedHwid = (signedPayload?.hwid || '').trim().toUpperCase();
  if (signedHwid && signedHwid !== 'ANY_HARDWARE_ID' && !byId.has(signedHwid)) {
    byId.set(signedHwid, {
      machineId: signedHwid,
      deviceType: isMobileMachineId(signedHwid) ? 'Mobile' : 'Desktop',
      deviceLabel: isMobileMachineId(signedHwid) ? 'Mobile / Web Browser' : 'Primary PC',
      registeredAtIso: license?.activatedAtIso || new Date().toISOString(),
      lastSeenAtIso: license?.lastKnownTimestamp || new Date().toISOString(),
    });
  }

  return Array.from(byId.values());
}

export function resolveLicenseMaxDevices(
  license?: LicenseInfo,
  signedPayload?: SignedLicensePayloadV3
): number {
  const explicit = Number(signedPayload?.maxDevices ?? license?.maxDevices);
  const resolvedEd = signedPayload
    ? resolveEditionFromPayload(signedPayload)
    : license?.licenseEdition;

  if (Number.isFinite(explicit) && explicit >= 1) {
    return Math.floor(explicit);
  }
  if (resolvedEd === 'ENTERPRISE' || signedPayload?.plan === 'ENTERPRISE' || license?.licenseType === 'ENTERPRISE') {
    return 6;
  }
  if (resolvedEd === 'BUSINESS' || signedPayload?.plan === 'STANDARD_ANNUAL' || license?.licenseType === 'STANDARD_ANNUAL' || license?.licenseType === 'PRO_PERPETUAL') {
    return 4;
  }
  if (resolvedEd === 'STARTER' || license?.licenseType === 'TRIAL') {
    return 2;
  }
  return 2;
}

export function registerDeviceOnLicense(
  license: LicenseInfo,
  machineId?: string,
  deviceLabel?: string,
  nowMs: number = Date.now(),
  options?: { activeMobile?: string }
): {
  exceeded: boolean;
  revoked?: boolean;
  mobileMismatch?: boolean;
  activeDeviceCount: number;
  maxDevices: number;
  license: LicenseInfo;
} {
  const normId = (machineId || getOrGenerateMachineId()).trim().toUpperCase();
  const serial = license.licenseSerial || '';
  const check = parseAndVerifySignedLicense(license.licenseKey || '', normId, nowMs, {
    skipMachineCheck: true,
    skipExpiryCheck: true,
  });
  const maxDevices = resolveLicenseMaxDevices(license, check.payload);
  const existing = mergeRegisteredDevices(license, check.payload);
  const nowIso = new Date(nowMs).toISOString();

  // Enforce permanent revocation list & local kill switch
  if (isLicenseKilledForMachine(license, normId)) {
    return {
      exceeded: true,
      revoked: true,
      activeDeviceCount: existing.length,
      maxDevices,
      license: {
        ...license,
        maxDevices,
        registeredDevices: existing,
      },
    };
  }

  // Enforce 1-Primary-Mobile permanent lock when activeMobile is verified
  const incomingMobile = normalizeLicenseMobile(options?.activeMobile);
  const existingBoundMobile = normalizeLicenseMobile(license.boundMobile);
  if (incomingMobile && existingBoundMobile && incomingMobile !== existingBoundMobile) {
    return {
      exceeded: true,
      mobileMismatch: true,
      activeDeviceCount: existing.length,
      maxDevices,
      license: {
        ...license,
        maxDevices,
        boundMobile: existingBoundMobile,
        registeredDevices: existing,
      },
    };
  }
  const effectiveBoundMobile = existingBoundMobile || incomingMobile || undefined;

  const existingIdx = existing.findIndex((d) => d.machineId === normId);
  if (existingIdx >= 0) {
    const updatedDevices = existing.map((d, idx) =>
      idx === existingIdx
        ? { ...d, lastSeenAtIso: nowIso, ...(deviceLabel ? { deviceLabel } : {}) }
        : d
    );
    writeLocalDeviceRegistry(serial, updatedDevices);
    return {
      exceeded: updatedDevices.length > maxDevices && existingIdx >= maxDevices,
      activeDeviceCount: updatedDevices.length,
      maxDevices,
      license: {
        ...license,
        maxDevices,
        licenseVersion: license.licenseVersion || 1,
        ...(effectiveBoundMobile ? { boundMobile: effectiveBoundMobile } : {}),
        registeredDevices: updatedDevices,
      },
    };
  }

  if (existing.length >= maxDevices) {
    return {
      exceeded: true,
      activeDeviceCount: existing.length,
      maxDevices,
      license: {
        ...license,
        maxDevices,
        ...(effectiveBoundMobile ? { boundMobile: effectiveBoundMobile } : {}),
        registeredDevices: existing,
      },
    };
  }

  const nextDevices: RegisteredDeviceEntry[] = [
    ...existing,
    {
      machineId: normId,
      deviceType: isMobileMachineId(normId) ? 'Mobile' : getBrowserDeviceType(),
      deviceLabel: deviceLabel || (isMobileMachineId(normId) ? 'Mobile / Browser Device' : 'Desktop PC'),
      registeredAtIso: nowIso,
      lastSeenAtIso: nowIso,
    },
  ];
  writeLocalDeviceRegistry(serial, nextDevices);

  return {
    exceeded: false,
    activeDeviceCount: nextDevices.length,
    maxDevices,
    license: {
      ...license,
      maxDevices,
      licenseVersion: license.licenseVersion || 1,
      ...(effectiveBoundMobile ? { boundMobile: effectiveBoundMobile } : {}),
      registeredDevices: nextDevices,
    },
  };
}

export function countTrialTransactions(
  usageData?: Partial<Pick<AppData, 'vouchers' | 'invoices' | 'purchaseInvoices'>>
): number {
  if (!usageData) return 0;
  return (
    (usageData.vouchers?.length || 0) +
    (usageData.invoices?.length || 0) +
    (usageData.purchaseInvoices?.length || 0)
  );
}

export function getTrialStatus(
  license?: LicenseInfo,
  usageData?: Partial<Pick<AppData, 'vouchers' | 'invoices' | 'purchaseInvoices'>>,
  nowMs: number = Date.now(),
  options?: { publicKeyB64?: string; isSuperAdmin?: boolean; activeMobile?: string; activeEmail?: string }
): TrialStatus {
  const currentMachineId = getOrGenerateMachineId().trim().toUpperCase();
  const isMobileContext = isMobileMachineId(currentMachineId) || getBrowserDeviceType() === 'Mobile';
  const vouchersUsed = countTrialTransactions(usageData);
  const vouchersRemaining = Math.max(0, MAX_TRIAL_VOUCHERS - vouchersUsed);

  // Whitelisted Super Admin / Owner accounts permanently unlock CA & Enterprise Suite (Unlimited Devices)
  if (options?.isSuperAdmin) {
    const parsedStart = new Date(license?.trialStartDate || nowMs);
    const trialStartDate = isNaN(parsedStart.getTime()) ? new Date(nowMs) : parsedStart;
    return {
      isLicensed: true,
      trialActivated: true,
      daysElapsed: 0,
      daysRemaining: 9999,
      hoursRemaining: 9999 * 24,
      vouchersUsed,
      vouchersRemaining: Infinity,
      maxTrialVouchers: MAX_TRIAL_VOUCHERS,
      maxTrialDays: MAX_TRIAL_DAYS,
      isTrialExpired: false,
      clockTampered: false,
      machineMismatch: false,
      mobileMismatch: false,
      deviceLimitExceeded: false,
      activeDeviceCount: 1,
      maxDevices: 999,
      registeredDevices: license?.registeredDevices || [],
      vaultTampered: false,
      lockReason: 'NONE',
      trialStartDate,
      expiresAt: new Date(Date.UTC(2099, 11, 31, 23, 59, 59, 999)),
      boundMachineId: currentMachineId,
      currentMachineId,
      licenseType: 'ENTERPRISE',
      licenseEdition: 'ENTERPRISE',
      licenseValidity: 'LIFETIME',
      editionBadge: 'CA & Enterprise Suite — Lifetime (Super Admin)',
    };
  }

  let envelopeCheck = readSealedLicenseCacheEnvelope(currentMachineId);
  let consumedCheck = readConsumedActivationsRegistry(currentMachineId);
  const clockIntegrity = checkAndAdvanceClockWatermark(license, nowMs);

  // Enforce local Kill-Switch lock even after cached license removal so a revoked device cannot fall back to trial
  if (isLicenseKilledForMachine(license, currentMachineId)) {
    const ledger = readLicenseKillSwitchLedger();
    const serial = (license?.licenseSerial || '').trim();
    const killedReason =
      license?.lastResetReason ||
      (serial && ledger[serial]?.reason) ||
      Object.values(ledger).find((e) => e.revokedMachineIds.includes(currentMachineId))?.reason ||
      'This device was deactivated via an official Admin Device Reset.';
    return {
      isLicensed: false,
      trialActivated: true,
      daysElapsed: MAX_TRIAL_DAYS,
      daysRemaining: 0,
      hoursRemaining: 0,
      vouchersUsed,
      vouchersRemaining,
      maxTrialVouchers: MAX_TRIAL_VOUCHERS,
      maxTrialDays: MAX_TRIAL_DAYS,
      isTrialExpired: true,
      clockTampered: false,
      machineMismatch: false,
      vaultTampered: false,
      lockReason: 'LICENSE_REVOKED',
      trialStartDate: new Date(license?.trialStartDate || nowMs),
      boundMachineId: license?.machineId || currentMachineId,
      currentMachineId,
      licenseType: 'REVOKED',
      revokedReason: killedReason,
    };
  }

  const preSigCheck =
    license?.isLicensed && license?.licenseKey
      ? parseAndVerifySignedLicense(license.licenseKey, currentMachineId, clockIntegrity.effectiveNowMs, {
          publicKeyB64: options?.publicKeyB64,
          skipMachineCheck: true,
          skipExpiryCheck: true,
        })
      : null;
  const hasValidVerifiedCert = Boolean(preSigCheck?.isValid && preSigCheck?.payload);
  const hasForgedLicenseFlag = Boolean(license?.isLicensed && !hasValidVerifiedCert);

  // Never falsely lock mobile browsers (HV-MOB-* / Incognito / browser updates) with VAULT_TAMPERED
  // unless an explicitly forged license key is detected without valid cryptographic proof.
  if ((envelopeCheck.tampered || consumedCheck.tampered) && isMobileContext && !hasForgedLicenseFlag) {
    const healedStartIso =
      license?.trialStartDate || new Date(nowMs).toISOString();
    const healedLicense: LicenseInfo | null =
      hasValidVerifiedCert && license ? { ...license, vaultTampered: false } : null;
    if (consumedCheck.tampered) {
      // Never wipe consumedSerials during mobile auto-heal
      writeConsumedActivationsRegistry(consumedCheck.entries, currentMachineId);
      consumedCheck = { tampered: false, entries: consumedCheck.entries };
    }
    sealLicenseCacheEnvelope(
      {
        maxObservedTimeMs: Math.max(nowMs, clockIntegrity.highWaterMs),
        lastVerifiedServerTimeMs: getLastVerifiedServerTimeMs(),
        trialStartDate: healedStartIso,
        trialActivated: true,
        ...(license?.registeredOwner ? { trialBusinessName: license.registeredOwner } : {}),
        ...(license?.trialMobile ? { trialMobile: license.trialMobile } : {}),
        license: healedLicense,
        consumedSerials: consumedCheck.entries,
      },
      currentMachineId
    );
    envelopeCheck = readSealedLicenseCacheEnvelope(currentMachineId);
  }

  const sealedTrialActivated = Boolean(
    license?.isLicensed ||
    license?.trialActivated ||
    (!envelopeCheck.tampered && envelopeCheck.envelope?.trialActivated) ||
    !envelopeCheck.exists ||
    isMobileContext
  );

  if (envelopeCheck.tampered || consumedCheck.tampered) {
    return {
      isLicensed: false,
      trialActivated: false,
      daysElapsed: MAX_TRIAL_DAYS,
      daysRemaining: 0,
      hoursRemaining: 0,
      vouchersUsed,
      vouchersRemaining,
      maxTrialVouchers: MAX_TRIAL_VOUCHERS,
      maxTrialDays: MAX_TRIAL_DAYS,
      isTrialExpired: true,
      clockTampered: false,
      machineMismatch: true,
      vaultTampered: true,
      lockReason: 'VAULT_TAMPERED',
      trialStartDate: new Date(nowMs),
      boundMachineId: license?.machineId || currentMachineId,
      currentMachineId,
      licenseType: 'VAULT_LOCKED',
    };
  }

  if (!license) {
    const sealedStartMs = envelopeCheck.envelope?.trialStartDate
      ? Date.parse(envelopeCheck.envelope.trialStartDate)
      : NaN;
    const effectiveStartMs = Number.isFinite(sealedStartMs) && sealedStartMs > 0 ? sealedStartMs : nowMs;
    const hasLocalStorage =
      typeof window !== 'undefined'
        ? Boolean(window.localStorage)
        : Boolean((globalThis as any)?.localStorage);
    if (!envelopeCheck.exists && hasLocalStorage) {
      sealLicenseCacheEnvelope(
        {
          maxObservedTimeMs: Math.max(nowMs, clockIntegrity.highWaterMs),
          lastVerifiedServerTimeMs: getLastVerifiedServerTimeMs(),
          trialStartDate: new Date(effectiveStartMs).toISOString(),
          trialActivated: true,
          license: null,
        },
        currentMachineId
      );
    }
    const diffTime = Math.max(0, clockIntegrity.effectiveNowMs - effectiveStartMs);
    const daysElapsed = Math.floor(diffTime / 86400000);
    const daysRemaining = Math.max(0, MAX_TRIAL_DAYS - daysElapsed);
    const hoursRemaining = Math.max(0, Math.ceil((MAX_TRIAL_DAYS * 86400000 - diffTime) / 3600000));
    const daysExceeded = daysElapsed >= MAX_TRIAL_DAYS;
    const vouchersExceeded = usageData ? vouchersUsed >= MAX_TRIAL_VOUCHERS : false;
    return {
      isLicensed: false,
      trialActivated: sealedTrialActivated,
      daysElapsed,
      daysRemaining,
      hoursRemaining,
      vouchersUsed,
      vouchersRemaining,
      maxTrialVouchers: MAX_TRIAL_VOUCHERS,
      maxTrialDays: MAX_TRIAL_DAYS,
      isTrialExpired: clockIntegrity.clockTampered || daysExceeded || vouchersExceeded,
      clockTampered: clockIntegrity.clockTampered,
      machineMismatch: false,
      vaultTampered: false,
      lockReason: clockIntegrity.clockTampered
        ? 'CLOCK_TAMPERED'
        : vouchersExceeded
          ? 'TRIAL_VOUCHERS_EXCEEDED'
          : daysExceeded
            ? 'TRIAL_DAYS_EXPIRED'
            : 'NONE',
      trialStartDate: new Date(effectiveStartMs),
      expiresAt: new Date(effectiveStartMs + MAX_TRIAL_DAYS * 86400000),
      currentMachineId,
      licenseType: 'TRIAL',
    };
  }

  const parsedStart = new Date(license.trialStartDate || nowMs);
  const trialStartDate = isNaN(parsedStart.getTime()) ? new Date(nowMs) : parsedStart;

  if (license.vaultTampered && (!isMobileContext || hasForgedLicenseFlag)) {
    return {
      isLicensed: false,
      trialActivated: sealedTrialActivated,
      daysElapsed: MAX_TRIAL_DAYS,
      daysRemaining: 0,
      hoursRemaining: 0,
      vouchersUsed,
      vouchersRemaining,
      maxTrialVouchers: MAX_TRIAL_VOUCHERS,
      maxTrialDays: MAX_TRIAL_DAYS,
      isTrialExpired: true,
      clockTampered: false,
      machineMismatch: true,
      vaultTampered: true,
      lockReason: 'VAULT_TAMPERED',
      trialStartDate,
      boundMachineId: license.machineId,
      currentMachineId,
      licenseType: 'VAULT_LOCKED',
    };
  }

  if (clockIntegrity.clockTampered) {
    return {
      isLicensed: false,
      trialActivated: sealedTrialActivated,
      daysElapsed: MAX_TRIAL_DAYS,
      daysRemaining: 0,
      hoursRemaining: 0,
      vouchersUsed,
      vouchersRemaining,
      maxTrialVouchers: MAX_TRIAL_VOUCHERS,
      maxTrialDays: MAX_TRIAL_DAYS,
      isTrialExpired: true,
      clockTampered: true,
      machineMismatch: false,
      vaultTampered: false,
      lockReason: 'CLOCK_TAMPERED',
      trialStartDate,
      boundMachineId: license.machineId,
      currentMachineId,
      licenseType: 'CLOCK_LOCKED',
    };
  }

  if (license.isLicensed) {
    // Cryptographically re-verify the Ed25519 certificate on EVERY check — unsigned/tampered state cannot unlock
    const sigCheck = parseAndVerifySignedLicense(
      license.licenseKey || '',
      currentMachineId,
      clockIntegrity.effectiveNowMs,
      {
        publicKeyB64: options?.publicKeyB64,
        skipMachineCheck: true,
        skipExpiryCheck: true,
      }
    );

    if (!sigCheck.isValid || !sigCheck.payload) {
      return {
        isLicensed: false,
        trialActivated: true,
        daysElapsed: MAX_TRIAL_DAYS,
        daysRemaining: 0,
        hoursRemaining: 0,
        vouchersUsed,
        vouchersRemaining,
        maxTrialVouchers: MAX_TRIAL_VOUCHERS,
        maxTrialDays: MAX_TRIAL_DAYS,
        isTrialExpired: true,
        clockTampered: false,
        machineMismatch: true,
        vaultTampered: true,
        lockReason: 'VAULT_TAMPERED',
        trialStartDate,
        boundMachineId: license.machineId,
        currentMachineId,
        licenseType: 'SIGNATURE_INVALID',
      };
    }

    const signedPayload = sigCheck.payload;
    const signedHwid = signedPayload.hwid.trim().toUpperCase();
    const recordHwid = (license.machineId || '').trim().toUpperCase();
    const maxDevices = resolveLicenseMaxDevices(license, signedPayload);
    let mergedDevices = mergeRegisteredDevices(license, signedPayload);
    let currentDeviceIndex = mergedDevices.findIndex((d) => d.machineId === currentMachineId);
    let currentInRegistered = currentDeviceIndex >= 0;

    const activeEmailNorm = String(options?.activeEmail || '').trim().toLowerCase();
    const licenseOwnerEmailNorm = String((license as { ownerEmail?: string }).ownerEmail || signedPayload.ownerEmail || '').trim().toLowerCase();
    const ownerEmailMatchesUser = Boolean(
      activeEmailNorm && licenseOwnerEmailNorm && activeEmailNorm === licenseOwnerEmailNorm
    );

    // Revocation check against tracked issuedLicenses registry OR Super Admin device reset list/kill switch
    const revokedMatch = (license.issuedLicenses || []).find(
      (rec) =>
        rec.status === 'REVOKED' &&
        (rec.id === signedPayload.licenseId || rec.licenseKey.trim() === (license.licenseKey || '').trim())
    );
    const killSwitchMatch = isLicenseKilledForMachine(
      { ...license, licenseSerial: license.licenseSerial || signedPayload.licenseId },
      currentMachineId
    );
    if (revokedMatch || killSwitchMatch) {
      return {
        isLicensed: false,
        trialActivated: true,
        daysElapsed: MAX_TRIAL_DAYS,
        daysRemaining: 0,
        hoursRemaining: 0,
        vouchersUsed,
        vouchersRemaining,
        maxTrialVouchers: MAX_TRIAL_VOUCHERS,
        maxTrialDays: MAX_TRIAL_DAYS,
        isTrialExpired: true,
        clockTampered: false,
        machineMismatch: false,
        vaultTampered: false,
        lockReason: 'LICENSE_REVOKED',
        trialStartDate,
        boundMachineId: signedHwid,
        currentMachineId,
        licenseType: 'REVOKED',
        revokedReason: license.lastResetReason || 'License revoked or reset by Super Admin.',
      };
    }

    // 1-Primary-Mobile permanent binding check
    const boundMobileNorm = normalizeLicenseMobile(license.boundMobile);
    const activeMobileNorm = normalizeLicenseMobile(options?.activeMobile);
    if (boundMobileNorm && activeMobileNorm && boundMobileNorm !== activeMobileNorm) {
      return {
        isLicensed: false,
        trialActivated: true,
        daysElapsed: MAX_TRIAL_DAYS,
        daysRemaining: 0,
        hoursRemaining: 0,
        vouchersUsed,
        vouchersRemaining,
        maxTrialVouchers: MAX_TRIAL_VOUCHERS,
        maxTrialDays: MAX_TRIAL_DAYS,
        isTrialExpired: true,
        clockTampered: false,
        machineMismatch: false,
        mobileMismatch: true,
        deviceLimitExceeded: true,
        boundMobile: boundMobileNorm,
        activeDeviceCount: mergedDevices.length,
        maxDevices,
        registeredDevices: mergedDevices,
        vaultTampered: false,
        lockReason: 'MOBILE_MISMATCH',
        trialStartDate,
        boundMachineId: signedHwid !== 'ANY_HARDWARE_ID' ? signedHwid : recordHwid,
        currentMachineId,
        licenseType: signedPayload.plan || license.licenseType || 'MOBILE_LOCKED',
      };
    }

    // Multi-device check (supports 1, 2, 3, and 5 device tiers)
    let activeDeviceCount = mergedDevices.length || (signedHwid !== 'ANY_HARDWARE_ID' ? 1 : 0);
    const isMultiDeviceKey = maxDevices > 1 || signedHwid === 'ANY_HARDWARE_ID';

    // Seamless auto-binding for matching signed-in ownerEmail when within maxDevices quota
    // (prevents HV-WIN .exe vs HV-WEB browser Machine ID mismatch blocks)
    if (!currentInRegistered && ownerEmailMatchesUser && activeDeviceCount < maxDevices) {
      const autoBound = registerDeviceOnLicense(license, currentMachineId, undefined, clockIntegrity.effectiveNowMs, {
        activeMobile: options?.activeMobile,
      });
      if (!autoBound.exceeded && !autoBound.revoked && !autoBound.mobileMismatch) {
        mergedDevices = autoBound.license.registeredDevices || mergedDevices;
        currentDeviceIndex = mergedDevices.findIndex((d) => d.machineId === currentMachineId);
        currentInRegistered = currentDeviceIndex >= 0;
        activeDeviceCount = mergedDevices.length || activeDeviceCount;
      }
    }

    if (currentInRegistered && currentDeviceIndex >= maxDevices) {
      return {
        isLicensed: false,
        trialActivated: true,
        daysElapsed: MAX_TRIAL_DAYS,
        daysRemaining: 0,
        hoursRemaining: 0,
        vouchersUsed,
        vouchersRemaining,
        maxTrialVouchers: MAX_TRIAL_VOUCHERS,
        maxTrialDays: MAX_TRIAL_DAYS,
        isTrialExpired: true,
        clockTampered: false,
        machineMismatch: false,
        deviceLimitExceeded: true,
        activeDeviceCount,
        maxDevices,
        boundMobile: boundMobileNorm || undefined,
        registeredDevices: mergedDevices,
        vaultTampered: false,
        lockReason: 'DEVICE_LIMIT_EXCEEDED',
        trialStartDate,
        boundMachineId: signedHwid !== 'ANY_HARDWARE_ID' ? signedHwid : recordHwid,
        currentMachineId,
        licenseType: signedPayload.plan || license.licenseType || 'DEVICE_LIMIT_EXCEEDED',
      };
    }

    if (!currentInRegistered && isMultiDeviceKey && activeDeviceCount >= maxDevices) {
      return {
        isLicensed: false,
        trialActivated: true,
        daysElapsed: MAX_TRIAL_DAYS,
        daysRemaining: 0,
        hoursRemaining: 0,
        vouchersUsed,
        vouchersRemaining,
        maxTrialVouchers: MAX_TRIAL_VOUCHERS,
        maxTrialDays: MAX_TRIAL_DAYS,
        isTrialExpired: true,
        clockTampered: false,
        machineMismatch: false,
        deviceLimitExceeded: true,
        activeDeviceCount,
        maxDevices,
        boundMobile: boundMobileNorm || undefined,
        registeredDevices: mergedDevices,
        vaultTampered: false,
        lockReason: 'DEVICE_LIMIT_EXCEEDED',
        trialStartDate,
        boundMachineId: signedHwid !== 'ANY_HARDWARE_ID' ? signedHwid : recordHwid,
        currentMachineId,
        licenseType: signedPayload.plan || license.licenseType || 'DEVICE_LIMIT_EXCEEDED',
      };
    }

    const machineMismatch = Boolean(
      !currentInRegistered &&
      maxDevices <= 1 &&
      (
        (signedHwid !== 'ANY_HARDWARE_ID' && signedHwid !== currentMachineId) ||
        (recordHwid && recordHwid !== 'ANY_HARDWARE_ID' && recordHwid !== currentMachineId)
      )
    );

    if (machineMismatch) {
      return {
        isLicensed: false,
        trialActivated: true,
        daysElapsed: MAX_TRIAL_DAYS,
        daysRemaining: 0,
        hoursRemaining: 0,
        vouchersUsed,
        vouchersRemaining,
        maxTrialVouchers: MAX_TRIAL_VOUCHERS,
        maxTrialDays: MAX_TRIAL_DAYS,
        isTrialExpired: true,
        clockTampered: false,
        machineMismatch: true,
        deviceLimitExceeded: false,
        activeDeviceCount,
        maxDevices,
        boundMobile: boundMobileNorm || undefined,
        registeredDevices: mergedDevices,
        vaultTampered: false,
        lockReason: 'MACHINE_MISMATCH',
        trialStartDate,
        boundMachineId: signedHwid !== 'ANY_HARDWARE_ID' ? signedHwid : recordHwid,
        currentMachineId,
        licenseType: signedPayload.plan || license.licenseType || 'MACHINE_LOCKED',
      };
    }

    // Authoritative expiry comes strictly from signed Ed25519 payload.expiresAtMs
    const expiresAt = new Date(signedPayload.expiresAtMs);
    const diffMs = signedPayload.expiresAtMs - clockIntegrity.effectiveNowMs;
    const isExpired = diffMs <= 0;
    const daysRemaining = isExpired ? 0 : Math.ceil(diffMs / 86400000);
    const hoursRemaining = isExpired ? 0 : Math.max(0, Math.ceil(diffMs / 3600000));

    if (isExpired) {
      return {
        isLicensed: false,
        trialActivated: true,
        daysElapsed: license.validityDays || 365,
        daysRemaining: 0,
        hoursRemaining: 0,
        vouchersUsed,
        vouchersRemaining,
        maxTrialVouchers: MAX_TRIAL_VOUCHERS,
        maxTrialDays: MAX_TRIAL_DAYS,
        isTrialExpired: true,
        clockTampered: false,
        machineMismatch: false,
        vaultTampered: false,
        lockReason: 'LICENSE_EXPIRED',
        trialStartDate,
        expiresAt,
        boundMachineId: signedHwid,
        currentMachineId,
        licenseType: signedPayload.plan || 'EXPIRED',
      };
    }

    const activatedMs = signedPayload.issuedAtMs || Date.parse(license.activatedAtIso || '');
    const daysElapsed = Number.isFinite(activatedMs)
      ? Math.max(0, Math.floor((clockIntegrity.effectiveNowMs - activatedMs) / 86400000))
      : 0;
    const resolvedEdition = resolveEditionFromPayload(signedPayload);
    const resolvedValidity = resolveValidityFromPayload(signedPayload);
    const editionBadge = formatLicenseEditionBadge(resolvedEdition, resolvedValidity, false);

    return {
      isLicensed: true,
      trialActivated: true,
      daysElapsed,
      daysRemaining: Math.max(1, daysRemaining),
      hoursRemaining,
      vouchersUsed,
      vouchersRemaining,
      maxTrialVouchers: MAX_TRIAL_VOUCHERS,
      maxTrialDays: MAX_TRIAL_DAYS,
      isTrialExpired: false,
      clockTampered: false,
      machineMismatch: false,
      deviceLimitExceeded: false,
      activeDeviceCount: Math.max(1, activeDeviceCount),
      maxDevices,
      registeredDevices: mergedDevices,
      vaultTampered: false,
      lockReason: 'NONE',
      trialStartDate,
      expiresAt,
      boundMachineId: signedHwid === 'ANY_HARDWARE_ID' ? currentMachineId : signedHwid,
      currentMachineId,
      licenseType: signedPayload.plan,
      licenseEdition: resolvedEdition,
      licenseValidity: resolvedValidity,
      editionBadge,
    };
  }

  const diffTime = Math.max(0, clockIntegrity.effectiveNowMs - trialStartDate.getTime());
  const daysElapsed = Math.floor(diffTime / 86400000);
  const daysRemaining = Math.max(0, MAX_TRIAL_DAYS - daysElapsed);
  const hoursRemaining = Math.max(0, Math.ceil((MAX_TRIAL_DAYS * 86400000 - diffTime) / 3600000));
  const daysExceeded = daysElapsed >= MAX_TRIAL_DAYS;
  const vouchersExceeded = usageData ? vouchersUsed >= MAX_TRIAL_VOUCHERS : false;
  const isTrialExpired = daysExceeded || vouchersExceeded;

  return {
    isLicensed: false,
    trialActivated: sealedTrialActivated,
    daysElapsed,
    daysRemaining,
    hoursRemaining,
    vouchersUsed,
    vouchersRemaining,
    maxTrialVouchers: MAX_TRIAL_VOUCHERS,
    maxTrialDays: MAX_TRIAL_DAYS,
    isTrialExpired,
    clockTampered: false,
    machineMismatch: false,
    vaultTampered: false,
    lockReason: vouchersExceeded
      ? 'TRIAL_VOUCHERS_EXCEEDED'
      : daysExceeded
        ? 'TRIAL_DAYS_EXPIRED'
        : 'NONE',
    trialStartDate,
    expiresAt: new Date(trialStartDate.getTime() + MAX_TRIAL_DAYS * 86400000),
    boundMachineId: license.machineId || currentMachineId,
    currentMachineId,
    licenseType: 'TRIAL',
  };
}

// Validate signed Ed25519 certificate strictly against Hardware ID, Revocation Registry & Monotonic Clock
export function validateLicenseKey(
  inputKey: string,
  _registeredOwner: string,
  machineId: string,
  issuedLicenses?: IssuedLicenseRecord[],
  nowMs: number = Date.now(),
  options?: {
    publicKeyB64?: string;
    activationCode?: string;
    requireActivationCode?: boolean;
    ownerEmail?: string;
    activeEmail?: string;
  }
): {
  isValid: boolean;
  message: string;
  licenseType?: 'TRIAL' | 'STANDARD_ANNUAL' | 'PRO_PERPETUAL' | 'ENTERPRISE';
  validityDays?: number;
  expiryDate?: string;
  expiresAtIso?: string;
  signedPayload?: SignedLicensePayloadV3;
  expectedActivationCode?: string;
} {
  const trimmedKey = (inputKey || '').trim();
  const normalizedMachineId = (machineId || getOrGenerateMachineId()).trim().toUpperCase();

  if (!trimmedKey) {
    return { isValid: false, message: 'Please enter a valid Ed25519-signed HV-LIC-V3 license certificate.' };
  }

  const clockIntegrity = checkAndAdvanceClockWatermark(undefined, nowMs);
  if (clockIntegrity.clockTampered) {
    return {
      isValid: false,
      message: 'System clock rollback detected! Restore your computer date/time to activate a license.',
    };
  }

  let verified = parseAndVerifySignedLicense(
    trimmedKey,
    normalizedMachineId,
    clockIntegrity.effectiveNowMs,
    { publicKeyB64: options?.publicKeyB64 }
  );

  let isMultiDeviceTransfer = false;
  const activeEmailNorm = String(options?.activeEmail || '').trim().toLowerCase();
  const ownerEmailNorm = String(options?.ownerEmail || verified.payload?.ownerEmail || '').trim().toLowerCase();
  const ownerEmailMatches = Boolean(activeEmailNorm && ownerEmailNorm && activeEmailNorm === ownerEmailNorm);
  if (
    !verified.isValid &&
    verified.reason === 'MACHINE_MISMATCH' &&
    verified.payload &&
    (resolveLicenseMaxDevices(undefined, verified.payload) > 1 || ownerEmailMatches)
  ) {
    const maxDev = resolveLicenseMaxDevices(undefined, verified.payload);
    const existingDevices = mergeRegisteredDevices(undefined, verified.payload);
    if (existingDevices.length < maxDev || existingDevices.some((d) => d.machineId === normalizedMachineId)) {
      verified = parseAndVerifySignedLicense(
        trimmedKey,
        normalizedMachineId,
        clockIntegrity.effectiveNowMs,
        { publicKeyB64: options?.publicKeyB64, skipMachineCheck: true }
      );
      isMultiDeviceTransfer = true;
    } else {
      return {
        isValid: false,
        message: `Device limit exceeded (${existingDevices.length}/${maxDev} devices already active). Upgrade to a higher device tier.`,
      };
    }
  }

  if (!verified.isValid || !verified.payload) {
    return {
      isValid: false,
      message: verified.error || 'License certificate Ed25519 verification failed.',
    };
  }

  const payload = verified.payload;
  const expectedActivationCode = deriveActivationCode(trimmedKey, normalizedMachineId);
  const primaryActivationCode = isMultiDeviceTransfer
    ? deriveActivationCode(trimmedKey, payload.hwid)
    : expectedActivationCode;

  if (options?.requireActivationCode || options?.activationCode !== undefined) {
    const providedCode = normalizeActivationCode(options?.activationCode || '');
    if (!providedCode) {
      return {
        isValid: false,
        message: 'Unique Activation Code (ACT-XXXX-XXXX) is required along with the HV-LIC-V3 certificate.',
      };
    }
    const matchesCurrent = Boolean(expectedActivationCode && constantTimeHexEqual(providedCode, expectedActivationCode));
    const matchesPrimary = Boolean(primaryActivationCode && constantTimeHexEqual(providedCode, primaryActivationCode));
    if (!matchesCurrent && !matchesPrimary) {
      return {
        isValid: false,
        message: 'Invalid Activation Code (ACT-XXXX-XXXX): does not match this Machine ID and HV-LIC-V3 certificate.',
      };
    }
  }

  // Check revocation / status in Admin Issued Licenses Registry if present
  if (issuedLicenses && issuedLicenses.length > 0) {
    const matched = issuedLicenses.find(
      (r) => r.id === payload.licenseId || r.licenseKey.trim() === trimmedKey
    );
    if (matched?.status === 'REVOKED') {
      return {
        isValid: false,
        message: `License Certificate for ${payload.clientName} has been REVOKED by administrator.`,
      };
    }
    if (matched?.status === 'EXPIRED') {
      return {
        isValid: false,
        message: `License Certificate for ${payload.clientName} has EXPIRED.`,
      };
    }
  }

  const totalDays = Math.max(
    1,
    Math.round((payload.expiresAtMs - payload.issuedAtMs) / 86400000)
  );
  const expiresAtIso = new Date(payload.expiresAtMs).toISOString();
  const resolvedEdition = resolveEditionFromPayload(payload);
  const resolvedValidity = resolveValidityFromPayload(payload);
  const editionBadge = formatLicenseEditionBadge(resolvedEdition, resolvedValidity, false);

  return {
    isValid: true,
    message: `Ed25519 Signed License Verified for ${payload.clientName} (${editionBadge})!`,
    licenseType: payload.plan,
    validityDays: resolvedValidity === 'LIFETIME' || payload.plan === 'PRO_PERPETUAL' ? 9999 : totalDays,
    expiryDate: expiresAtIso.split('T')[0],
    expiresAtIso,
    signedPayload: payload,
    expectedActivationCode,
  };
}

export function getEditionEntitlements(
  license?: LicenseInfo,
  usageData?: Partial<Pick<AppData, 'vouchers' | 'invoices' | 'purchaseInvoices'>>,
  nowMs: number = Date.now(),
  options?: { publicKeyB64?: string; isHindi?: boolean; isSuperAdmin?: boolean; activeMobile?: string; activeEmail?: string }
): EditionEntitlements {
  const status = getTrialStatus(license, usageData, nowMs, {
    publicKeyB64: options?.publicKeyB64,
    isSuperAdmin: options?.isSuperAdmin,
    activeMobile: options?.activeMobile,
    activeEmail: options?.activeEmail,
  });
  const isHindi = Boolean(options?.isHindi);

  if (!status.isLicensed) {
    if (!status.isTrialExpired) {
      return {
        edition: 'ENTERPRISE',
        planTier: 'ENTERPRISE_CA',
        editionLabel: '7-Day Free Trial (Full Evaluation)',
        editionLabelHi: '7-दिवसीय नि:शुल्क ट्रायल (पूर्ण फीचर्स)',
        editionSummary: `Full ERP evaluation active (${status.daysRemaining} days / ${status.vouchersRemaining} vouchers left)`,
        validity: 'TRIAL',
        validityLabel: '7-Day Free Trial',
        badgeText: isHindi ? '7-दिवसीय फ्री ट्रायल (सक्रिय)' : '7-Day Free Trial (Full Features)',
        isFullTrialEvaluation: true,
        isCommercialActive: false,
        isAmcExpired: false,
        amcDaysRemaining: null,
        maxCompanies: Infinity,
        maxSeats: Infinity,
        allowMultiCompany: true,
        allowMultiCounterSync: true,
        allowAiScanner: true,
        allowMobileSync: true,
        allowCaAudit: true,
        allowAllIndustryPresets: true,
        allowPayroll: true,
        allowEWayBill: true,
        allowMultiDeviceLiveSync: true,
        allowTdsAndGstr2b: true,
        aiScannerLockReason: 'NONE',
        mobileSyncLockReason: 'NONE',
      };
    }
    return {
      edition: 'STARTER',
      planTier: 'STARTER',
      editionLabel: 'Trial Expired',
      editionLabelHi: 'ट्रायल समाप्त',
      editionSummary: 'Activate a valid HV-LIC-V3 license certificate to continue',
      validity: 'TRIAL',
      validityLabel: 'Expired',
      badgeText: isHindi ? 'लाइसेंस आवश्यक' : 'Activation Required',
      isFullTrialEvaluation: false,
      isCommercialActive: false,
      isAmcExpired: false,
      amcDaysRemaining: null,
      maxCompanies: 1,
      maxSeats: 1,
      allowMultiCompany: false,
      allowMultiCounterSync: false,
      allowAiScanner: false,
      allowMobileSync: false,
      allowCaAudit: false,
      allowAllIndustryPresets: false,
      allowPayroll: false,
      allowEWayBill: false,
      allowMultiDeviceLiveSync: false,
      allowTdsAndGstr2b: false,
      aiScannerLockReason: 'TRIAL_EXPIRED',
      mobileSyncLockReason: 'TRIAL_EXPIRED',
    };
  }

  const edition = status.licenseEdition || (license?.planTier ? fromPlanTier(license.planTier) : 'BUSINESS');
  const planTier = toPlanTier(edition, license?.planTier);
  const validity = status.licenseValidity || 'ANNUAL';
  const meta = LICENSE_EDITION_METADATA[edition];
  const valMeta = LICENSE_VALIDITY_METADATA[validity];
  const badgeText = formatLicenseEditionBadge(edition, validity, isHindi);

  const parsedActivatedIso = license?.activatedAtIso ? Date.parse(license.activatedAtIso) : NaN;
  const activatedAt =
    typeof license?.activatedAt === 'number' && Number.isFinite(license.activatedAt) && license.activatedAt > 0
      ? license.activatedAt
      : Number.isFinite(parsedActivatedIso) && parsedActivatedIso > 0
        ? parsedActivatedIso
        : status.trialStartDate.getTime();
  const amcExpiresAt =
    typeof license?.amcExpiresAt === 'number' && Number.isFinite(license.amcExpiresAt) && license.amcExpiresAt > 0
      ? license.amcExpiresAt
      : activatedAt + ONE_YEAR_AMC_MS;
  const isAmcExpired = Boolean(!options?.isSuperAdmin && nowMs > amcExpiresAt);
  const amcDaysRemaining = Math.max(0, Math.ceil((amcExpiresAt - nowMs) / 86400000));

  if (edition === 'STARTER') {
    return {
      edition,
      planTier: 'STARTER',
      editionLabel: meta.label,
      editionLabelHi: meta.labelHi,
      editionSummary: isHindi ? meta.summaryHi : meta.summary,
      validity,
      validityLabel: isHindi ? valMeta.labelHi : valMeta.label,
      badgeText,
      isFullTrialEvaluation: false,
      isCommercialActive: true,
      activatedAt,
      amcExpiresAt,
      isAmcExpired,
      amcDaysRemaining,
      maxCompanies: 1,
      maxSeats: 1,
      allowMultiCompany: false,
      allowMultiCounterSync: false,
      allowAiScanner: false,
      allowMobileSync: !isAmcExpired,
      allowCaAudit: false,
      allowAllIndustryPresets: false,
      allowPayroll: false,
      allowEWayBill: false,
      allowMultiDeviceLiveSync: false,
      allowTdsAndGstr2b: false,
      aiScannerLockReason: 'PLAN_UPGRADE',
      mobileSyncLockReason: isAmcExpired ? 'AMC_EXPIRED' : 'NONE',
    };
  }

  if (edition === 'BUSINESS') {
    return {
      edition,
      planTier: planTier === 'ENTERPRISE_CA' ? 'BUSINESS_PRO' : planTier,
      editionLabel: meta.label,
      editionLabelHi: meta.labelHi,
      editionSummary: isHindi ? meta.summaryHi : meta.summary,
      validity,
      validityLabel: isHindi ? valMeta.labelHi : valMeta.label,
      badgeText,
      isFullTrialEvaluation: false,
      isCommercialActive: true,
      activatedAt,
      amcExpiresAt,
      isAmcExpired,
      amcDaysRemaining,
      maxCompanies: Infinity,
      maxSeats: Math.max(5, license?.maxSeats || meta.maxSeats),
      allowMultiCompany: true,
      allowMultiCounterSync: true,
      allowAiScanner: !isAmcExpired,
      allowMobileSync: !isAmcExpired,
      allowCaAudit: false,
      allowAllIndustryPresets: true,
      allowPayroll: true,
      allowEWayBill: true,
      allowMultiDeviceLiveSync: false,
      allowTdsAndGstr2b: false,
      aiScannerLockReason: isAmcExpired ? 'AMC_EXPIRED' : 'NONE',
      mobileSyncLockReason: isAmcExpired ? 'AMC_EXPIRED' : 'NONE',
    };
  }

  return {
    edition: 'ENTERPRISE',
    planTier: 'ENTERPRISE_CA',
    editionLabel: meta.label,
    editionLabelHi: meta.labelHi,
    editionSummary: isHindi ? meta.summaryHi : meta.summary,
    validity,
    validityLabel: isHindi ? valMeta.labelHi : valMeta.label,
    badgeText,
    isFullTrialEvaluation: false,
    isCommercialActive: true,
    activatedAt,
    amcExpiresAt,
    isAmcExpired,
    amcDaysRemaining,
    maxCompanies: Infinity,
    maxSeats: Infinity,
    allowMultiCompany: true,
    allowMultiCounterSync: true,
    allowAiScanner: !isAmcExpired,
    allowMobileSync: !isAmcExpired,
    allowCaAudit: true,
    allowAllIndustryPresets: true,
    allowPayroll: true,
    allowEWayBill: true,
    allowMultiDeviceLiveSync: true,
    allowTdsAndGstr2b: true,
    aiScannerLockReason: isAmcExpired ? 'AMC_EXPIRED' : 'NONE',
    mobileSyncLockReason: isAmcExpired ? 'AMC_EXPIRED' : 'NONE',
  };
}

export interface ActivateLicenseParams {
  inputKey: string;
  activationCode: string;
  registeredOwner: string;
  currentMachineId: string;
  ownerPin?: string;
  boundMobile?: string;
  licenseMode?: 'SINGLE_USER' | 'MULTI_USER';
  maxSeats?: number;
  existingLicense?: LicenseInfo;
  issuedLicenses?: IssuedLicenseRecord[];
  nowMs?: number;
  publicKeyB64?: string;
}

export interface ActivateLicenseResult {
  success: boolean;
  message: string;
  license?: LicenseInfo;
}

export function activateLicenseOnMachine(params: ActivateLicenseParams): ActivateLicenseResult {
  const nowMs = params.nowMs ?? Date.now();
  const normalizedMachineId = (params.currentMachineId || getOrGenerateMachineId()).trim().toUpperCase();
  const normalizedCode = normalizeActivationCode(params.activationCode || '');

  const validation = validateLicenseKey(
    params.inputKey,
    params.registeredOwner,
    normalizedMachineId,
    params.issuedLicenses,
    nowMs,
    {
      publicKeyB64: params.publicKeyB64,
      activationCode: normalizedCode,
      requireActivationCode: true,
    }
  );

  if (!validation.isValid || !validation.signedPayload || !validation.expectedActivationCode) {
    return {
      success: false,
      message: validation.message,
    };
  }

  const payload = validation.signedPayload;

  // Reject activation if this Machine ID or license serial was permanently revoked via Kill Switch
  if (
    isLicenseKilledForMachine(
      { ...(params.existingLicense || getDefaultLicenseInfo()), licenseSerial: payload.licenseId, licenseVersion: 1 },
      normalizedMachineId
    )
  ) {
    return {
      success: false,
      message:
        'This device was deactivated via an official Admin Device Reset. Please request a fresh certificate or use an authorized replacement device.',
    };
  }

  // Enforce 1-Primary-Mobile binding if license already has a boundMobile
  const reqMobileNorm = normalizeLicenseMobile(params.boundMobile || params.existingLicense?.trialMobile);
  const existingBoundMobile = normalizeLicenseMobile(params.existingLicense?.boundMobile);
  if (
    params.existingLicense?.licenseSerial === payload.licenseId &&
    existingBoundMobile &&
    reqMobileNorm &&
    existingBoundMobile !== reqMobileNorm
  ) {
    return {
      success: false,
      message: DEVICE_MOBILE_LIMIT_EXCEEDED_MESSAGE,
    };
  }
  const resolvedBoundMobile = existingBoundMobile || reqMobileNorm || undefined;

  // Enforce single-use activation code / license serial check in encrypted storage.
  // If the stored registry or envelope failed integrity verification (e.g. corrupted blob or
  // stale/legacy Machine ID entry) AND the user has presented a cryptographically verified
  // HV-LIC-V3 certificate + matching ACT-XXXX-XXXX code for this machine, automatically reset
  // and overwrite the old tampered registry entries instead of blocking activation.
  const regCheck = readConsumedActivationsRegistry(normalizedMachineId);

  const nonceHash = sha256HexSync(`${payload.licenseId}|${payload.nonce || ''}|${payload.hwid}`);
  const activationCodeHash = sha256HexSync(`${validation.expectedActivationCode}|${payload.licenseId}`);

  const baseConsumedEntries = regCheck.tampered ? [] : regCheck.entries;
  const alreadyConsumed =
    !regCheck.tampered &&
    baseConsumedEntries.some(
      (entry) =>
        entry.licenseId === payload.licenseId ||
        entry.nonceHash === nonceHash ||
        entry.activationCodeHash === activationCodeHash
    );

  if (alreadyConsumed) {
    return {
      success: false,
      message: 'This Activation Code has already been used on this machine and cannot be reused after a reset or file copy.',
    };
  }

  const activatedMs = payload.issuedAtMs || nowMs;
  const activatedAtIso = new Date(activatedMs).toISOString();
  const expiresAtIso = validation.expiresAtIso || new Date(payload.expiresAtMs).toISOString();
  const expiryDate = expiresAtIso.split('T')[0];

  const newConsumedEntry: ConsumedActivationEntry = {
    licenseId: payload.licenseId,
    nonceHash,
    activationCodeHash,
    hwid: payload.hwid === 'ANY_HARDWARE_ID' ? normalizedMachineId : payload.hwid,
    consumedAtIso: new Date(nowMs).toISOString(),
  };
  const updatedConsumedEntries = [...baseConsumedEntries, newConsumedEntry];

  const resolvedEdition = resolveEditionFromPayload(payload);
  const resolvedPlanTier = toPlanTier(resolvedEdition);
  const resolvedValidity = resolveValidityFromPayload(payload);
  const editionDefaults = LICENSE_EDITION_METADATA[resolvedEdition];
  const signedMode = payload.mode || editionDefaults.mode;
  const signedMaxSeats =
    payload.maxSeats ||
    (signedMode === 'SINGLE_USER' ? 1 : editionDefaults.maxSeats);

  const signedMaxDevices = resolveLicenseMaxDevices(params.existingLicense, payload);
  const amcExpiresAt =
    params.existingLicense?.licenseSerial === payload.licenseId &&
    typeof params.existingLicense?.amcExpiresAt === 'number' &&
    params.existingLicense.amcExpiresAt > 0
      ? params.existingLicense.amcExpiresAt
      : activatedMs + ONE_YEAR_AMC_MS;

  const initialRegDevices: RegisteredDeviceEntry[] = [
    ...(Array.isArray(params.existingLicense?.registeredDevices) &&
    params.existingLicense?.licenseSerial === payload.licenseId
      ? params.existingLicense.registeredDevices
      : []
    ).filter((d) => d.machineId !== normalizedMachineId),
    {
      machineId: normalizedMachineId,
      deviceType: isMobileMachineId(normalizedMachineId) ? 'Mobile' : getBrowserDeviceType(),
      deviceLabel: isMobileMachineId(normalizedMachineId) ? 'Mobile / Web Browser' : 'Desktop PC',
      registeredAtIso: new Date(nowMs).toISOString(),
      lastSeenAtIso: new Date(nowMs).toISOString(),
    },
  ];
  writeLocalDeviceRegistry(payload.licenseId, initialRegDevices);

  const license: LicenseInfo = {
    trialStartDate: params.existingLicense?.trialStartDate || activatedAtIso,
    trialActivated: true,
    isLicensed: true,
    licenseKey: params.inputKey.trim(),
    licenseSerial: payload.licenseId,
    activationCodeHash,
    registeredOwner: payload.clientName || params.registeredOwner.trim() || 'CLIENT',
    machineId: payload.hwid === 'ANY_HARDWARE_ID' ? normalizedMachineId : payload.hwid,
    ...(params.ownerPin?.trim() ? { ownerPin: params.ownerPin.trim() } : {}),
    ...(resolvedBoundMobile ? { boundMobile: resolvedBoundMobile } : {}),
    licenseVersion: params.existingLicense?.licenseSerial === payload.licenseId
      ? (params.existingLicense.licenseVersion || 1)
      : 1,
    revokedMachineIds: params.existingLicense?.licenseSerial === payload.licenseId
      ? (params.existingLicense.revokedMachineIds || [])
      : [],
    activatedDate: activatedAtIso.split('T')[0],
    activatedAtIso,
    activatedAt: activatedMs,
    amcExpiresAt,
    expiryDate,
    expiresAtIso,
    validityDays: validation.validityDays ?? 365,
    licenseType: payload.plan,
    licenseEdition: resolvedEdition,
    planTier: resolvedPlanTier,
    licenseValidity: resolvedValidity,
    licenseMode: signedMode,
    maxSeats: signedMaxSeats,
    maxDevices: signedMaxDevices,
    registeredDevices: initialRegDevices,
    issuedLicenses: params.issuedLicenses || params.existingLicense?.issuedLicenses,
    lastKnownTimestamp: new Date(nowMs).toISOString(),
    clockTamperDetected: false,
    vaultTampered: false,
  };

  // Persist consumed serial/nonce into BOTH encrypted standalone registry AND HMAC-sealed envelope
  writeConsumedActivationsRegistry(updatedConsumedEntries, normalizedMachineId);
  sealLicenseCacheEnvelope(
    {
      maxObservedTimeMs: Math.max(nowMs, getLastVerifiedServerTimeMs()),
      lastVerifiedServerTimeMs: getLastVerifiedServerTimeMs(),
      trialStartDate: license.trialStartDate,
      trialActivated: true,
      trialBusinessName: license.registeredOwner,
      trialMobile: params.existingLicense?.trialMobile,
      license,
      consumedSerials: updatedConsumedEntries,
    },
    normalizedMachineId
  );

  return {
    success: true,
    message: validation.message,
    license,
  };
}

export interface StartFreeTrialParams {
  businessName: string;
  mobileNumber: string;
  currentMachineId?: string;
  existingLicense?: LicenseInfo;
  nowMs?: number;
}

export interface StartFreeTrialResult {
  success: boolean;
  message: string;
  license?: LicenseInfo;
}

export function startFreeTrialOnMachine(params: StartFreeTrialParams): StartFreeTrialResult {
  const nowMs = params.nowMs ?? Date.now();
  const normalizedMachineId = (params.currentMachineId || getOrGenerateMachineId()).trim().toUpperCase();
  const cleanName = (params.businessName || '').trim();
  const rawMobile = (params.mobileNumber || '').trim();
  const mobileDigits = rawMobile.replace(/\D/g, '');

  if (cleanName.length < 2) {
    return {
      success: false,
      message: 'Please enter your Name or Business Name to start the 7-Day Free Trial.',
    };
  }
  if (mobileDigits.length < 10) {
    return {
      success: false,
      message: 'Please enter a valid 10-digit Mobile Number to start the 7-Day Free Trial.',
    };
  }

  const envelopeCheck = readSealedLicenseCacheEnvelope(normalizedMachineId);
  if (envelopeCheck.tampered) {
    return {
      success: false,
      message: 'Encrypted trial vault failed verification. Please activate a commercial license.',
    };
  }

  const clockIntegrity = checkAndAdvanceClockWatermark(params.existingLicense, nowMs);
  if (clockIntegrity.clockTampered) {
    return {
      success: false,
      message: 'System clock rollback detected! Restore your computer date/time to continue.',
    };
  }

  const alreadyActivated = Boolean(
    envelopeCheck.envelope?.trialActivated || params.existingLicense?.trialActivated
  );
  const existingStartIso =
    envelopeCheck.envelope?.trialStartDate || params.existingLicense?.trialStartDate;
  const existingStartMs = existingStartIso ? Date.parse(existingStartIso) : NaN;

  // Never allow resetting an already-started trial's start date
  const effectiveStartMs =
    alreadyActivated && Number.isFinite(existingStartMs) && existingStartMs > 0
      ? existingStartMs
      : nowMs;

  const daysElapsed = Math.floor(
    Math.max(0, clockIntegrity.effectiveNowMs - effectiveStartMs) / 86400000
  );
  if (alreadyActivated && daysElapsed >= MAX_TRIAL_DAYS) {
    return {
      success: false,
      message: 'The 7-Day Free Trial has already expired on this machine. Please activate a commercial license.',
    };
  }

  const trialStartDate = new Date(effectiveStartMs).toISOString();
  const expiresAtIso = new Date(effectiveStartMs + MAX_TRIAL_DAYS * 86400000).toISOString();

  const license: LicenseInfo = {
    trialStartDate,
    trialActivated: true,
    trialMobile: rawMobile,
    isLicensed: false,
    licenseKey: params.existingLicense?.licenseKey || '',
    registeredOwner: cleanName,
    machineId: normalizedMachineId,
    expiryDate: expiresAtIso.split('T')[0],
    expiresAtIso,
    validityDays: MAX_TRIAL_DAYS,
    licenseType: 'TRIAL',
    lastKnownTimestamp: new Date(nowMs).toISOString(),
    clockTamperDetected: false,
    vaultTampered: false,
    ...(params.existingLicense?.issuedLicenses
      ? { issuedLicenses: params.existingLicense.issuedLicenses }
      : {}),
  };

  sealLicenseCacheEnvelope(
    {
      maxObservedTimeMs: Math.max(nowMs, clockIntegrity.highWaterMs),
      lastVerifiedServerTimeMs: getLastVerifiedServerTimeMs(),
      trialStartDate,
      trialActivated: true,
      trialBusinessName: cleanName,
      trialMobile: rawMobile,
      license,
    },
    normalizedMachineId
  );

  const daysLeft = Math.max(1, MAX_TRIAL_DAYS - daysElapsed);
  return {
    success: true,
    message: `7-Day Free Trial activated (${daysLeft} days left, up to ${MAX_TRIAL_VOUCHERS} vouchers).`,
    license,
  };
}

// Cryptographic SHA-256 data integrity token
export function computeDataIntegrityHash(data: AppData): string {
  const jsonStr = JSON.stringify({
    co: data.company.name,
    invoicesCount: data.invoices?.length || 0,
    vouchersCount: data.vouchers?.length || 0,
  });
  return `SHA256-HV-${sha256HexSync(jsonStr).slice(0, 16)}`;
}

// ---------------------------------------------------------------------------
// Multi-Layer License Persistence & Origin-Switch Recovery Helpers
// ---------------------------------------------------------------------------

export function saveVerifiedLicenseBackupToLocalStorage(
  license?: LicenseInfo | null,
  machineId: string = getOrGenerateMachineId(),
  publicKeyB64?: string
): boolean {
  if (!license || !license.isLicensed || !license.licenseKey) return false;
  const normId = machineId.trim().toUpperCase();
  const sigCheck = parseAndVerifySignedLicense(license.licenseKey, normId, Date.now(), {
    skipMachineCheck: true,
    skipExpiryCheck: true,
    publicKeyB64,
  });
  if (!sigCheck.isValid || !sigCheck.payload) return false;

  const signedPayload = sigCheck.payload;
  const resolvedEdition = resolveEditionFromPayload(signedPayload);
  const activatedMs =
    typeof license.activatedAt === 'number' && license.activatedAt > 0
      ? license.activatedAt
      : signedPayload.issuedAtMs || Date.now();
  const amcExpiresAt =
    typeof license.amcExpiresAt === 'number' && license.amcExpiresAt > 0
      ? license.amcExpiresAt
      : activatedMs + ONE_YEAR_AMC_MS;
  const boundHwid = signedPayload.hwid === 'ANY_HARDWARE_ID' ? normId : signedPayload.hwid.trim().toUpperCase();
  const normalized: LicenseInfo = {
    ...license,
    isLicensed: true,
    licenseKey: license.licenseKey.trim(),
    licenseSerial: license.licenseSerial || signedPayload.licenseId,
    registeredOwner: signedPayload.clientName || license.registeredOwner,
    machineId: boundHwid,
    licenseType: signedPayload.plan,
    licenseEdition: resolvedEdition,
    planTier: toPlanTier(resolvedEdition, license.planTier),
    licenseValidity: resolveValidityFromPayload(signedPayload),
    activatedAt: activatedMs,
    amcExpiresAt,
    licenseMode: signedPayload.mode,
    maxSeats: signedPayload.maxSeats,
    expiresAtIso: new Date(signedPayload.expiresAtMs).toISOString(),
    expiryDate: new Date(signedPayload.expiresAtMs).toISOString().split('T')[0],
    trialActivated: true,
    vaultTampered: false,
  };
  safeWriteLocalStorage(
    LICENSE_BACKUP_STORAGE_KEY,
    JSON.stringify({ ...normalized, savedAtIso: new Date().toISOString() })
  );
  return true;
}

export function readVerifiedLicenseBackupFromLocalStorage(
  machineId: string = getOrGenerateMachineId(),
  publicKeyB64?: string
): LicenseInfo | null {
  const normId = machineId.trim().toUpperCase();
  const candidates: LicenseInfo[] = [];

  const rawBackup = safeReadLocalStorage(LICENSE_BACKUP_STORAGE_KEY);
  if (rawBackup) {
    try {
      const parsed = JSON.parse(rawBackup) as LicenseInfo;
      if (parsed && parsed.isLicensed && parsed.licenseKey) {
        candidates.push(parsed);
      }
    } catch {
      // ignore malformed backup JSON
    }
  }

  // Scan user-scoped workspace keys on the current origin (e.g. apex_accounting_data_v2_*)
  try {
    const ls = typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : (globalThis as any)?.localStorage;
    if (ls && typeof ls.length === 'number' && typeof ls.key === 'function') {
      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (!key || !key.startsWith('apex_accounting_data_v2')) continue;
        if (key.endsWith('_pre_import_snapshot')) continue;
        try {
          const parsedWs = JSON.parse(ls.getItem(key) || 'null');
          if (parsedWs?.license?.isLicensed && parsedWs.license.licenseKey) {
            candidates.push(parsedWs.license as LicenseInfo);
          }
        } catch {
          // ignore malformed workspace entry
        }
      }
    }
  } catch {
    // ignore storage iteration failures
  }

  for (const cand of candidates) {
    if (isLicenseKilledForMachine(cand, normId)) continue;
    const check = parseAndVerifySignedLicense(cand.licenseKey, normId, Date.now(), {
      skipMachineCheck: true,
      skipExpiryCheck: true,
      publicKeyB64,
    });
    if (check.isValid && check.payload) {
      return cand;
    }
  }
  return null;
}

export async function saveLicenseToDesktopPersistence(license: LicenseInfo): Promise<boolean> {
  if (typeof window === 'undefined' || !window.hisabvedaDesktop) return false;
  const bridge = window.hisabvedaDesktop;
  let saved = false;
  if (typeof bridge.saveLicense === 'function') {
    const ok = await bridge.saveLicense(license).catch(() => false);
    if (ok) saved = true;
  }
  if (typeof bridge.saveLicenseState === 'function') {
    const ok = await bridge.saveLicenseState(license).catch(() => false);
    if (ok) saved = true;
  }
  return saved;
}

export function persistLicenseToAllLocalLayers(
  license: LicenseInfo,
  machineId: string = getOrGenerateMachineId(),
  publicKeyB64?: string
): void {
  const normId = machineId.trim().toUpperCase();
  const isVerifiedSigned = Boolean(
    license.isLicensed &&
    license.licenseKey &&
    parseAndVerifySignedLicense(license.licenseKey, normId, Date.now(), {
      skipMachineCheck: true,
      skipExpiryCheck: true,
      publicKeyB64,
    }).isValid
  );
  if (license.isLicensed) {
    saveVerifiedLicenseBackupToLocalStorage(license, normId, publicKeyB64);
  }
  const existingEnv = readSealedLicenseCacheEnvelope(normId);
  if (!existingEnv.tampered || isVerifiedSigned) {
    const nowMs = Date.now();
    sealLicenseCacheEnvelope(
      {
        maxObservedTimeMs: Math.max(nowMs, existingEnv.envelope?.maxObservedTimeMs || 0),
        lastVerifiedServerTimeMs: Math.max(
          getLastVerifiedServerTimeMs(),
          existingEnv.envelope?.lastVerifiedServerTimeMs || 0
        ),
        trialStartDate: existingEnv.envelope?.trialStartDate || license.trialStartDate || new Date(nowMs).toISOString(),
        trialActivated: Boolean(existingEnv.envelope?.trialActivated || license.trialActivated || license.isLicensed),
        trialBusinessName: license.registeredOwner || existingEnv.envelope?.trialBusinessName,
        trialMobile: license.trialMobile || existingEnv.envelope?.trialMobile,
        license: isVerifiedSigned ? { ...license, vaultTampered: false } : license,
      },
      normId
    );
  }
  if (typeof window !== 'undefined' && window.hisabvedaDesktop) {
    saveLicenseToDesktopPersistence(license).catch(() => false);
  }
}

export function readPersistedLicenseMultiLayer(
  candidateLicense?: LicenseInfo | null,
  options?: { publicKeyB64?: string }
): { license: LicenseInfo | null; source: string | null } {
  const liveHwid = getOrGenerateMachineId().trim().toUpperCase();
  const boot = typeof window !== 'undefined' ? window.hisabvedaDesktop?.getBootstrapState?.() : null;
  const diskLicenseSync =
    typeof window !== 'undefined' && typeof window.hisabvedaDesktop?.loadLicenseSync === 'function'
      ? (window.hisabvedaDesktop.loadLicenseSync() as LicenseInfo | null)
      : null;
  const sealedCheck = readSealedLicenseCacheEnvelope(liveHwid);
  const localBackup = readVerifiedLicenseBackupFromLocalStorage(liveHwid, options?.publicKeyB64);
  const bootWorkspaceLicense = boot?.db?.workspaces
    ? Object.values(boot.db.workspaces as Record<string, { data?: AppData }>)
        .map((w) => w?.data?.license)
        .find((lic) => Boolean(lic?.isLicensed && lic?.licenseKey)) || null
    : null;

  const sources: Array<{ source: string; lic?: LicenseInfo | null }> = [
    { source: 'electron-license-file', lic: diskLicenseSync },
    { source: 'electron-vault', lic: boot?.vault?.license as LicenseInfo | undefined },
    { source: 'electron-db', lic: boot?.db?.license as LicenseInfo | undefined },
    { source: 'electron-workspace', lic: bootWorkspaceLicense },
    { source: 'sealed-envelope', lic: !sealedCheck.tampered ? sealedCheck.envelope?.license : null },
    { source: 'local-backup', lic: localBackup },
    { source: 'candidate', lic: candidateLicense },
  ];

  let bestVerified: { license: LicenseInfo; source: string } | null = null;
  let fallbackLicensed: { license: LicenseInfo; source: string } | null = null;

  for (const entry of sources) {
    const lic = entry.lic;
    if (!lic || !lic.isLicensed || !lic.licenseKey) continue;
    if (isLicenseKilledForMachine(lic, liveHwid)) continue;
    const check = parseAndVerifySignedLicense(lic.licenseKey, liveHwid, Date.now(), {
      skipMachineCheck: true,
      skipExpiryCheck: true,
      publicKeyB64: options?.publicKeyB64,
    });
    if (!check.isValid || !check.payload) continue;

    const signedHwid = check.payload.hwid.trim().toUpperCase();
    const resolvedMaxDevices = resolveLicenseMaxDevices(lic, check.payload);
    const mergedDevices = mergeRegisteredDevices(lic, check.payload);
    const deviceIndex = mergedDevices.findIndex((d) => d.machineId === liveHwid);
    const machineMatches =
      signedHwid === 'ANY_HARDWARE_ID' ||
      signedHwid === liveHwid ||
      (deviceIndex >= 0 && deviceIndex < resolvedMaxDevices) ||
      (resolvedMaxDevices > 1 && mergedDevices.length < resolvedMaxDevices);
    const notExpired = check.payload.expiresAtMs > Date.now();
    const canonical: LicenseInfo = {
      ...lic,
      isLicensed: true,
      licenseKey: lic.licenseKey.trim(),
      licenseSerial: lic.licenseSerial || check.payload.licenseId,
      registeredOwner: check.payload.clientName || lic.registeredOwner,
      machineId: signedHwid === 'ANY_HARDWARE_ID' ? liveHwid : signedHwid,
      licenseType: check.payload.plan,
      licenseEdition: resolveEditionFromPayload(check.payload),
      licenseValidity: resolveValidityFromPayload(check.payload),
      licenseMode: check.payload.mode,
      maxSeats: check.payload.maxSeats,
      maxDevices: resolvedMaxDevices,
      registeredDevices: mergedDevices,
      expiresAtIso: new Date(check.payload.expiresAtMs).toISOString(),
      expiryDate: new Date(check.payload.expiresAtMs).toISOString().split('T')[0],
      trialActivated: true,
      vaultTampered: false,
    };

    if (machineMatches && notExpired) {
      bestVerified = { license: canonical, source: entry.source };
      break;
    }
    if (!fallbackLicensed) {
      fallbackLicensed = { license: canonical, source: entry.source };
    }
  }

  if (bestVerified) return bestVerified;
  if (fallbackLicensed) return fallbackLicensed;
  return { license: null, source: null };
}

function isLicenseAuthorizedForMachine(
  license: LicenseInfo | null | undefined,
  liveHwid: string,
  publicKeyB64?: string,
  activeEmail?: string
): boolean {
  if (!license?.isLicensed || !license.licenseKey) return false;
  if (isLicenseKilledForMachine(license, liveHwid)) return false;
  const check = parseAndVerifySignedLicense(license.licenseKey, liveHwid, Date.now(), {
    skipMachineCheck: true,
    publicKeyB64,
  });
  if (!check.isValid || !check.payload) return false;
  const signedHwid = check.payload.hwid.trim().toUpperCase();
  if (signedHwid === 'ANY_HARDWARE_ID' || signedHwid === liveHwid) return true;
  const maxDevices = resolveLicenseMaxDevices(license, check.payload);
  const devices = mergeRegisteredDevices(license, check.payload);
  const idx = devices.findIndex((d) => d.machineId === liveHwid);
  if (idx >= 0) return idx < maxDevices;
  const activeEmailNorm = String(activeEmail || '').trim().toLowerCase();
  const ownerEmailNorm = String((license as { ownerEmail?: string }).ownerEmail || check.payload.ownerEmail || '').trim().toLowerCase();
  const ownerEmailMatches = Boolean(activeEmailNorm && ownerEmailNorm && activeEmailNorm === ownerEmailNorm);
  return (maxDevices > 1 || ownerEmailMatches) && devices.length < maxDevices;
}

export async function syncLicenseAcrossAllLayers(
  candidateLicense?: LicenseInfo | null,
  options?: {
    publicKeyB64?: string;
    activeMobile?: string;
    activeEmail?: string;
    fetchCloudLicense?: () => Promise<LicenseInfo | null>;
    onSyncDeviceToCloud?: (license: LicenseInfo) => Promise<void>;
    forceCloudCheck?: boolean;
  }
): Promise<{ license: LicenseInfo | null; restoredFrom: string | null; revoked?: boolean; reason?: string }> {
  const liveHwid = getOrGenerateMachineId().trim().toUpperCase();
  const desktopFileLicense =
    typeof window !== 'undefined' && typeof window.hisabvedaDesktop?.loadLicense === 'function'
      ? ((await window.hisabvedaDesktop.loadLicense().catch(() => null)) as LicenseInfo | null)
      : null;

  const localResult = readPersistedLicenseMultiLayer(desktopFileLicense || candidateLicense, {
    publicKeyB64: options?.publicKeyB64,
  });

  let chosen = localResult.license;
  let restoredFrom = localResult.source;
  let needsCloudWriteBack = false;

  const hasValidDesktopLicense = Boolean(
    desktopFileLicense?.isLicensed &&
    desktopFileLicense?.licenseKey &&
    !isLicenseKilledForMachine(desktopFileLicense, liveHwid) &&
    parseAndVerifySignedLicense(desktopFileLicense.licenseKey, liveHwid, Date.now(), {
      publicKeyB64: options?.publicKeyB64,
    }).isValid
  );

  const chosenAuthorized = isLicenseAuthorizedForMachine(chosen, liveHwid, options?.publicKeyB64);

  // Query Firebase cloud license whenever local license is missing, unauthorized on this machine,
  // or a cloud check is requested (e.g. mobile login syncing multi-device license or Kill Switch verification).
  if ((!chosen || !chosenAuthorized || options?.forceCloudCheck) && options?.fetchCloudLicense) {
    const cloudLic = await options.fetchCloudLicense().catch(() => null);

    // KILL SWITCH ENFORCEMENT: Check whether cloud record invalidated or superseded the current device/version
    if (cloudLic) {
      const cloudRevokedList = Array.isArray(cloudLic.revokedMachineIds)
        ? cloudLic.revokedMachineIds.map((m) => String(m || '').trim().toUpperCase())
        : [];
      const cloudVer = Number(cloudLic.licenseVersion || 1);
      const localVer = Number(chosen?.licenseVersion || candidateLicense?.licenseVersion || 1);
      const isSameSerial = Boolean(
        chosen?.licenseSerial && cloudLic.licenseSerial && chosen.licenseSerial === cloudLic.licenseSerial
      );
      const killedByCloud =
        cloudLic.licenseType === 'REVOKED' ||
        cloudRevokedList.includes(liveHwid) ||
        (isSameSerial && cloudVer > localVer);

      if (killedByCloud) {
        const killReason =
          cloudLic.lastResetReason || 'Your device was deactivated via an official Admin Device Reset.';
        clearLocalLicenseCachesForKillSwitch(chosen || cloudLic, {
          machineId: liveHwid,
          minVersion: cloudVer,
          revokedMachineIds: [...cloudRevokedList, liveHwid],
          reason: killReason,
        });
        const lockedState: LicenseInfo = {
          trialStartDate: chosen?.trialStartDate || cloudLic.trialStartDate || new Date().toISOString(),
          trialActivated: true,
          isLicensed: false,
          licenseKey: '',
          licenseSerial: cloudLic.licenseSerial || chosen?.licenseSerial,
          machineId: liveHwid,
          licenseType: 'REVOKED',
          licenseVersion: cloudVer,
          revokedMachineIds: Array.from(new Set([...cloudRevokedList, liveHwid])),
          lastResetReason: killReason,
          lastKnownTimestamp: new Date().toISOString(),
        };
        return { license: lockedState, restoredFrom: 'kill-switch', revoked: true, reason: killReason };
      }
    }

    if (cloudLic?.isLicensed && cloudLic.licenseKey) {
      const cloudCheck = parseAndVerifySignedLicense(cloudLic.licenseKey, liveHwid, Date.now(), {
        skipMachineCheck: true,
        publicKeyB64: options?.publicKeyB64,
      });
      if (cloudCheck.isValid && cloudCheck.payload) {
        const cloudSignedHwid = cloudCheck.payload.hwid.trim().toUpperCase();
        const resolvedMaxDevices = resolveLicenseMaxDevices(cloudLic, cloudCheck.payload);
        const activeEmailNorm = String(options?.activeEmail || '').trim().toLowerCase();
        const cloudOwnerEmailNorm = String((cloudLic as { ownerEmail?: string }).ownerEmail || cloudCheck.payload.ownerEmail || '').trim().toLowerCase();
        const ownerEmailMatchesCloud = Boolean(activeEmailNorm && cloudOwnerEmailNorm && activeEmailNorm === cloudOwnerEmailNorm);
        const canBindCloudDevice =
          cloudSignedHwid === 'ANY_HARDWARE_ID' ||
          cloudSignedHwid === liveHwid ||
          resolvedMaxDevices > 1 ||
          ownerEmailMatchesCloud;
        if (canBindCloudDevice) {
          const baseChosen: LicenseInfo = {
            ...cloudLic,
            isLicensed: true,
            licenseSerial: cloudLic.licenseSerial || cloudCheck.payload.licenseId,
            registeredOwner: cloudCheck.payload.clientName || cloudLic.registeredOwner,
            machineId: cloudSignedHwid === 'ANY_HARDWARE_ID' ? liveHwid : cloudSignedHwid,
            licenseType: cloudCheck.payload.plan,
            licenseEdition: resolveEditionFromPayload(cloudCheck.payload),
            licenseValidity: resolveValidityFromPayload(cloudCheck.payload),
            licenseMode: cloudCheck.payload.mode,
            maxSeats: cloudCheck.payload.maxSeats,
            maxDevices: resolvedMaxDevices,
            licenseVersion: cloudLic.licenseVersion || 1,
            revokedMachineIds: cloudLic.revokedMachineIds || [],
            ...(cloudLic.boundMobile ? { boundMobile: cloudLic.boundMobile } : {}),
            expiresAtIso: new Date(cloudCheck.payload.expiresAtMs).toISOString(),
            expiryDate: new Date(cloudCheck.payload.expiresAtMs).toISOString().split('T')[0],
            trialActivated: true,
            vaultTampered: false,
          };
          const prevDevicesCount = mergeRegisteredDevices(baseChosen, cloudCheck.payload).length;
          const prevHadCurrent = mergeRegisteredDevices(baseChosen, cloudCheck.payload).some(
            (d) => d.machineId === liveHwid
          );
          const regResult = registerDeviceOnLicense(baseChosen, liveHwid, undefined, Date.now(), {
            activeMobile: options?.activeMobile,
          });
          chosen = regResult.license;
          restoredFrom = 'firebase-cloud';
          if (
            !regResult.exceeded &&
            (!prevHadCurrent ||
              regResult.activeDeviceCount > prevDevicesCount ||
              (!cloudLic.boundMobile && Boolean(regResult.license.boundMobile)))
          ) {
            needsCloudWriteBack = true;
          }
        }
      }
    }
  }

  // If a local multi-device license was loaded on a newly opened device (within quota), auto-register this device
  if (chosen && chosen.isLicensed && restoredFrom !== 'firebase-cloud') {
    const localCheck = parseAndVerifySignedLicense(chosen.licenseKey, liveHwid, Date.now(), {
      skipMachineCheck: true,
      publicKeyB64: options?.publicKeyB64,
    });
    if (localCheck.isValid && localCheck.payload) {
      const maxDev = resolveLicenseMaxDevices(chosen, localCheck.payload);
      const signedHwid = localCheck.payload.hwid.trim().toUpperCase();
      if (maxDev > 1 || signedHwid === 'ANY_HARDWARE_ID') {
        const regRes = registerDeviceOnLicense(chosen, liveHwid, undefined, Date.now(), {
          activeMobile: options?.activeMobile,
        });
        if (!regRes.exceeded) {
          chosen = regRes.license;
          needsCloudWriteBack = true;
        }
      }
    }
  }

  if (chosen && chosen.isLicensed) {
    saveVerifiedLicenseBackupToLocalStorage(chosen, liveHwid, options?.publicKeyB64);
    const chosenSigOk = parseAndVerifySignedLicense(chosen.licenseKey, liveHwid, Date.now(), {
      skipMachineCheck: true,
      skipExpiryCheck: true,
      publicKeyB64: options?.publicKeyB64,
    }).isValid;
    const sealed = readSealedLicenseCacheEnvelope(liveHwid);
    if (chosenSigOk && (sealed.tampered || !sealed.envelope?.license?.isLicensed || sealed.envelope?.license?.licenseKey !== chosen.licenseKey)) {
      sealLicenseCacheEnvelope(
        {
          maxObservedTimeMs: Math.max(Date.now(), sealed.envelope?.maxObservedTimeMs || 0),
          lastVerifiedServerTimeMs: Math.max(
            getLastVerifiedServerTimeMs(),
            sealed.envelope?.lastVerifiedServerTimeMs || 0
          ),
          trialStartDate: sealed.envelope?.trialStartDate || chosen.trialStartDate || new Date().toISOString(),
          trialActivated: true,
          trialBusinessName: chosen.registeredOwner || sealed.envelope?.trialBusinessName,
          trialMobile: chosen.trialMobile || sealed.envelope?.trialMobile,
          license: { ...chosen, vaultTampered: false },
        },
        liveHwid
      );
    }
    if (!hasValidDesktopLicense && typeof window !== 'undefined' && window.hisabvedaDesktop) {
      await saveLicenseToDesktopPersistence(chosen).catch(() => false);
    }
    if (needsCloudWriteBack && options?.onSyncDeviceToCloud) {
      await options.onSyncDeviceToCloud(chosen).catch(() => {});
    }
    return { license: chosen, restoredFrom };
  }

  // Sync non-commercial trial metadata from Electron userData file if current browser origin lacks it
  if (desktopFileLicense && (desktopFileLicense.trialActivated || desktopFileLicense.trialStartDate)) {
    const sealed = readSealedLicenseCacheEnvelope(liveHwid);
    if (!sealed.tampered && !sealed.envelope?.trialActivated && desktopFileLicense.trialActivated) {
      sealLicenseCacheEnvelope(
        {
          maxObservedTimeMs: Math.max(Date.now(), sealed.envelope?.maxObservedTimeMs || 0),
          lastVerifiedServerTimeMs: Math.max(
            getLastVerifiedServerTimeMs(),
            sealed.envelope?.lastVerifiedServerTimeMs || 0
          ),
          trialStartDate: desktopFileLicense.trialStartDate || new Date().toISOString(),
          trialActivated: true,
          trialBusinessName: desktopFileLicense.registeredOwner,
          trialMobile: desktopFileLicense.trialMobile,
          license: sealed.envelope?.license || null,
        },
        liveHwid
      );
    }
    return { license: desktopFileLicense, restoredFrom: 'electron-license-file' };
  }

  return { license: null, restoredFrom: null };
}

