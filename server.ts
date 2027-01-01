import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import nacl from 'tweetnacl';
import { GoogleGenAI } from '@google/genai';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { handleLicenseRequest } from './server/auto-license-mailer.js';

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const DEFAULT_LICENSE_PUBLIC_KEY_B64 = 'k9ux0kyzL0C1lOC7QkRHxkY2ILtxX8j0FDb9NL4/VWs=';
const OWNER_ADMIN_EMAILS = Array.from(
  new Set(
    [
      'shailendrabanwar@gmail.com',
      ...(String(process.env.OWNER_ADMIN_EMAIL || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)),
    ]
  )
);
const SUPER_ADMIN_PHONES = new Set(['+917489655303', '+918109955303', '7489655303', '8109955303']);
const ACTIVATION_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const LEADS_ARCHIVE_FILE = path.resolve(process.cwd(), '.hisabveda-leads.json');
const TAX_RULES_ARCHIVE_FILE = path.resolve(process.cwd(), '.hisabveda-tax-rules.json');

// ---------------------------------------------------------------------------
// Firebase Admin Initialization (Token Verification)
// ---------------------------------------------------------------------------

function resolveFirebaseProjectId(): string {
  const fromEnv = String(
    process.env.VITE_FIREBASE_PROJECT_ID ||
      process.env.FIREBASE_PROJECT_ID ||
      process.env.GOOGLE_CLOUD_PROJECT ||
      ''
  ).trim();
  if (fromEnv) return fromEnv;

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (parsed?.projectId) return String(parsed.projectId).trim();
    }
  } catch {
    // ignore config read error
  }
  return 'effective-record-wdrm3';
}

function getFirebaseAdminAuth() {
  if (getApps().length === 0) {
    initializeApp({ projectId: resolveFirebaseProjectId() });
  }
  return getAuth();
}

async function verifyBearerToken(req: Request): Promise<DecodedIdToken | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;
  try {
    return await getFirebaseAdminAuth().verifyIdToken(idToken);
  } catch {
    return null;
  }
}

function isVerifiedSuperAdminToken(decoded: DecodedIdToken | null): boolean {
  if (!decoded) return false;
  const email = String(decoded.email || '').trim().toLowerCase();
  const phone = String(decoded.phone_number || '').trim();
  const emailVerified = Boolean(decoded.email_verified);
  if (email && emailVerified && OWNER_ADMIN_EMAILS.includes(email)) {
    return true;
  }
  if (phone && SUPER_ADMIN_PHONES.has(phone)) {
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Gemini Client Helper (@google/genai Interactions API)
// ---------------------------------------------------------------------------

function getGeminiClient(): GoogleGenAI {
  const apiKey = String(process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (!apiKey || /^MY_GEMINI_API_KEY$/i.test(apiKey)) {
    const missingErr: any = new Error('API Key Missing: Server GEMINI_API_KEY is not configured. Add it in Settings > Secrets.');
    missingErr.errorCode = 'API_KEY_MISSING';
    missingErr.status = 500;
    throw missingErr;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Ordered free-tier active multimodal models (never include retired models like 1.5/2.0/2.5).
const DEFAULT_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-helium',
  'gemini-4-hydrogen',
] as const;

const KNOWN_RETIRED_GEMINI_MODELS = new Set<string>([
  'gemini-pro',
  'gemini-pro-vision',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash-thinking',
  'gemini-2.0-pro',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.5-flash-lite',
]);

const GEMINI_MODEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let cachedWorkingGeminiModel: { model: string; expiresAtMs: number } | null = null;
const skippedGeminiModels = new Map<string, number>();

function normalizeGeminiModelId(raw: string): string {
  return String(raw || '').trim().replace(/^models\//i, '').toLowerCase();
}

function isModelRetiredOrUnavailableError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  return (
    status === 404 ||
    /not_found|no longer available|model.*not found|deprecated|retired|unsupported model|is not supported|does not exist/i.test(msg)
  );
}

function isTransientModelError(err: unknown): boolean {
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  const msg = String((err as any)?.message || err || '');
  return (
    isQuotaError(err) ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /overloaded|temporarily unavailable|internal error|service unavailable/i.test(msg)
  );
}

function isAuthKeyError(err: unknown): boolean {
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  const msg = String((err as any)?.message || err || '');
  return (
    status === 401 ||
    status === 403 ||
    /api_key_invalid|permission_denied|invalid api key|unauthorized/i.test(msg)
  );
}

function extractSuggestedModelFromError(err: unknown): string | null {
  const msg = String((err as any)?.message || err || '');
  const match = msg.match(/(?:use|try|switch to|migrate to)\s+(?:models\/)?(gemini-[a-z0-9][a-z0-9._-]{2,60})/i);
  if (!match?.[1]) return null;
  const candidate = normalizeGeminiModelId(match[1].replace(/[.,;:!?)\]]+$/, ''));
  if (!candidate || KNOWN_RETIRED_GEMINI_MODELS.has(candidate)) return null;
  return candidate;
}

function getGeminiModelCandidates(): string[] {
  const now = Date.now();
  const seen = new Set<string>();
  const ordered: string[] = [];

  const pushIfUsable = (raw: string) => {
    const id = normalizeGeminiModelId(raw);
    if (!id || seen.has(id) || KNOWN_RETIRED_GEMINI_MODELS.has(id)) return;
    const skipUntil = skippedGeminiModels.get(id);
    if (skipUntil && skipUntil > now) return;
    seen.add(id);
    ordered.push(id);
  };

  if (cachedWorkingGeminiModel && cachedWorkingGeminiModel.expiresAtMs > now) {
    pushIfUsable(cachedWorkingGeminiModel.model);
  }

  const envPrimary = String(process.env.GEMINI_MODEL || '').trim();
  if (envPrimary) {
    pushIfUsable(envPrimary);
  }

  const envFallbacks = String(process.env.GEMINI_FALLBACK_MODELS || '').trim();
  if (envFallbacks) {
    for (const part of envFallbacks.split(',')) {
      pushIfUsable(part);
    }
  }

  for (const model of DEFAULT_GEMINI_MODELS) {
    pushIfUsable(model);
  }

  return ordered.length > 0 ? ordered : [...DEFAULT_GEMINI_MODELS];
}

function getPrimaryGeminiModel(): string {
  return getGeminiModelCandidates()[0];
}

async function runGeminiInteractionWithFallback(
  ai: GoogleGenAI,
  params: Record<string, any>
): Promise<{ interaction: any; modelUsed: string }> {
  const queue = getGeminiModelCandidates();
  const attempted = new Set<string>();
  const triedList: string[] = [];
  let lastError: unknown = null;

  while (queue.length > 0 && triedList.length < 6) {
    const model = queue.shift()!;
    if (attempted.has(model)) continue;
    attempted.add(model);
    triedList.push(model);

    try {
      const interaction = await ai.interactions.create({
        ...params,
        model,
      } as any);
      cachedWorkingGeminiModel = {
        model,
        expiresAtMs: Date.now() + GEMINI_MODEL_CACHE_TTL_MS,
      };
      skippedGeminiModels.delete(model);
      return { interaction, modelUsed: model };
    } catch (err: any) {
      lastError = err;

      if (isAuthKeyError(err)) {
        throw err;
      }

      if (isModelRetiredOrUnavailableError(err)) {
        skippedGeminiModels.set(model, Date.now() + GEMINI_MODEL_CACHE_TTL_MS);
        if (cachedWorkingGeminiModel?.model === model) {
          cachedWorkingGeminiModel = null;
        }
        const suggested = extractSuggestedModelFromError(err);
        if (suggested && !attempted.has(suggested)) {
          queue.unshift(suggested);
        }
        console.warn(`[Gemini] Model "${model}" unavailable (404/deprecated); trying fallback...`);
        continue;
      }

      if (isTransientModelError(err)) {
        console.warn(`[Gemini] Model "${model}" hit transient/quota error; trying fallback...`);
        continue;
      }

      throw err;
    }
  }

  const finalErr: any =
    lastError instanceof Error ? lastError : new Error(String(lastError || 'All Gemini models failed.'));
  finalErr.attemptedModels = triedList;
  throw finalErr;
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function extractInteractionText(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text;
  }
  const parts: string[] = [];
  if (Array.isArray(interaction?.steps)) {
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step?.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block?.text === 'string') {
            parts.push(block.text);
          }
        }
      }
    }
  }
  return parts.join('\n').trim();
}

function isQuotaError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  return status === 429 || /resource_exhausted|quota|rate limit/i.test(msg);
}

function classifyGeminiServerError(err: unknown): {
  status: number;
  errorCode: string;
  message: string;
  attemptedModels?: string[];
} {
  const rawMsg = String((err as any)?.message || err || '').trim();
  const explicitCode = String((err as any)?.errorCode || '').trim();
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  const attemptedModels = Array.isArray((err as any)?.attemptedModels)
    ? (err as any).attemptedModels.map((m: unknown) => String(m))
    : undefined;
  const triedSuffix =
    attemptedModels && attemptedModels.length > 0 ? ` (tried: ${attemptedModels.join(', ')})` : '';

  if (explicitCode === 'API_KEY_MISSING' || /api key missing|gemini_api_key is not configured/i.test(rawMsg)) {
    return {
      status: 500,
      errorCode: 'API_KEY_MISSING',
      message: rawMsg || 'API Key Missing: Server GEMINI_API_KEY is not configured. Check Settings > Secrets.',
    };
  }
  if (isQuotaError(err)) {
    return {
      status: 429,
      errorCode: 'QUOTA_EXCEEDED',
      message: `Quota Exceeded (HTTP 429): The attached API key has hit its rate or billing limit. Try again shortly or upgrade quota in Settings > Secrets.${triedSuffix}`,
      attemptedModels,
    };
  }
  if (isAuthKeyError(err)) {
    return {
      status: status === 401 ? 401 : 403,
      errorCode: 'API_KEY_INVALID',
      message: `API Key / Permission Error (HTTP ${status || 403}): ${rawMsg || 'Verify the attached API key in Settings > Secrets.'}`,
    };
  }
  if (isModelRetiredOrUnavailableError(err)) {
    return {
      status: 502,
      errorCode: 'MODEL_ERROR',
      message: `Model Error (HTTP ${status || 404}): ${rawMsg || 'Requested vision model is unavailable for this API endpoint.'}${triedSuffix}`,
      attemptedModels,
    };
  }
  if (status === 413 || /payload too large|request entity too large|exceeds.*size/i.test(rawMsg)) {
    return {
      status: 413,
      errorCode: 'PAYLOAD_TOO_LARGE',
      message: 'File Too Large: Reduce image resolution or split multi-page PDF and retry.',
    };
  }
  if (/econnrefused|enotfound|etimedout|fetch failed|network/i.test(rawMsg)) {
    return {
      status: 503,
      errorCode: 'NETWORK_ERROR',
      message: `Network Error: Unable to reach the AI vision service (${rawMsg || 'connection failed'}).`,
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    errorCode: 'SERVER_ERROR',
    message: (rawMsg || 'Failed to parse purchase bill on server.') + triedSuffix,
    attemptedModels,
  };
}

// ---------------------------------------------------------------------------
// Ed25519 License Signing & Verification Helpers
// ---------------------------------------------------------------------------

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(b64u: string): Uint8Array {
  const normalized = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/').trim();
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

function parsePrivateKeyInput(rawInput: string): nacl.SignKeyPair {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    throw new Error('Server LICENSE_PRIVATE_KEY is not configured.');
  }

  if (trimmed.includes('BEGIN PRIVATE KEY')) {
    const keyObj = crypto.createPrivateKey(trimmed);
    const jwk = keyObj.export({ format: 'jwk' }) as { d?: string };
    if (!jwk?.d) throw new Error('Invalid PKCS8 Ed25519 private key.');
    return nacl.sign.keyPair.fromSeed(fromBase64Url(jwk.d));
  }

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return nacl.sign.keyPair.fromSeed(new Uint8Array(Buffer.from(trimmed, 'hex')));
  }
  if (/^[0-9a-fA-F]{128}$/.test(trimmed)) {
    return nacl.sign.keyPair.fromSecretKey(new Uint8Array(Buffer.from(trimmed, 'hex')));
  }

  const bytes = fromBase64Url(trimmed);
  if (bytes.length === 32) {
    return nacl.sign.keyPair.fromSeed(bytes);
  }
  if (bytes.length === 64) {
    return nacl.sign.keyPair.fromSecretKey(bytes);
  }
  throw new Error('Unsupported Ed25519 private key format.');
}

function normalizeActivationCode(rawCode: string): string {
  const clean = String(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (clean.length === 11 && clean.startsWith('ACT')) {
    return `ACT-${clean.slice(3, 7)}-${clean.slice(7, 11)}`;
  }
  if (clean.length === 8) {
    return `ACT-${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
  }
  return String(rawCode || '').trim().toUpperCase();
}

function deriveActivationCode(certificate: string): string {
  try {
    const parts = String(certificate || '').trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'HV-LIC-V3') return '';
    const payload = JSON.parse(Buffer.from(fromBase64Url(parts[1])).toString('utf8'));
    if (!payload?.licenseId || !payload?.hwid) return '';
    const hwid = String(payload.hwid).trim().toUpperCase();
    const seed = `HV-ACT-V1|${parts[2]}|${hwid}|${String(payload.licenseId).trim()}|${String(payload.nonce || '').trim()}`;
    const digest = crypto.createHash('sha256').update(seed, 'utf8').digest();
    let chars = '';
    for (let i = 0; i < 8; i++) {
      chars += ACTIVATION_CODE_ALPHABET[digest[i] & 31];
    }
    return `ACT-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
  } catch {
    return '';
  }
}

function verifyLicenseCertificateServer(params: {
  certificate: string;
  activationCode?: string;
  machineId?: string;
}): { valid: boolean; error?: string; payload?: Record<string, any>; activationCode?: string } {
  const pubKeyB64 = String(process.env.VITE_LICENSE_PUBLIC_KEY || DEFAULT_LICENSE_PUBLIC_KEY_B64).trim();
  const cert = String(params.certificate || '').trim();
  const parts = cert.split('.');
  if (parts.length !== 3 || parts[0] !== 'HV-LIC-V3') {
    return { valid: false, error: 'Invalid license certificate format (expected HV-LIC-V3).' };
  }

  try {
    const unsignedToken = `${parts[0]}.${parts[1]}`;
    const sigBytes = fromBase64Url(parts[2]);
    const pubBytes = fromBase64Url(pubKeyB64);
    if (sigBytes.length !== nacl.sign.signatureLength || pubBytes.length !== nacl.sign.publicKeyLength) {
      return { valid: false, error: 'Malformed Ed25519 signature or public key.' };
    }
    const ok = nacl.sign.detached.verify(
      new TextEncoder().encode(unsignedToken),
      sigBytes,
      pubBytes
    );
    if (!ok) {
      return { valid: false, error: 'Ed25519 license signature verification failed.' };
    }

    const payload = JSON.parse(Buffer.from(fromBase64Url(parts[1])).toString('utf8')) as Record<string, any>;
    if (payload.app !== 'HISABVEDA_ERP' || payload.v !== 3) {
      return { valid: false, error: 'Unsupported license application payload.' };
    }

    if (params.machineId) {
      const targetHwid = String(params.machineId).trim().toUpperCase();
      const boundHwid = String(payload.hwid || '').trim().toUpperCase();
      if (boundHwid && boundHwid !== 'ANY_HARDWARE_ID' && boundHwid !== targetHwid) {
        return {
          valid: false,
          error: `Hardware Machine ID mismatch: certificate is bound to ${boundHwid}, current PC is ${targetHwid}.`,
        };
      }
    }

    const expectedCode = deriveActivationCode(cert);
    if (params.activationCode !== undefined) {
      const cleanInputCode = normalizeActivationCode(params.activationCode);
      if (!cleanInputCode || cleanInputCode !== expectedCode) {
        return {
          valid: false,
          error: 'Activation Code mismatch for this HV-LIC-V3 certificate and Machine ID.',
        };
      }
    }

    if (Number(payload.expiresAtMs || 0) < Date.now()) {
      return { valid: false, error: 'Signed license certificate has expired.' };
    }

    return { valid: true, payload, activationCode: expectedCode };
  } catch (err: any) {
    return { valid: false, error: err?.message || 'Unable to decode license certificate.' };
  }
}

// ---------------------------------------------------------------------------
// Local JSON Persistence Helpers (Leads & Tax Rules)
// ---------------------------------------------------------------------------

function readJsonArrayFile(filePath: string): any[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function appendLeadRecord(lead: Record<string, any>): void {
  try {
    const existing = readJsonArrayFile(LEADS_ARCHIVE_FILE).filter((r) => r?.id !== lead.id);
    const next = [lead, ...existing].slice(0, 1000);
    fs.writeFileSync(LEADS_ARCHIVE_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // non-fatal disk write error in read-only containers
  }
}

const DEFAULT_TAX_RULES_CONFIG = {
  version: '2026.04',
  lastUpdated: '2026-04-01',
  gstSlabs: [0, 5, 12, 18, 28],
  tdsRates: {
    section194C: { individual: 1, company: 2, threshold: 30000 },
    section194H: { rate: 2, threshold: 15000 },
    section194I: { landBuilding: 10, plantMachinery: 2, threshold: 240000 },
    section194J: { professional: 10, royalty: 10, threshold: 30000 },
    section194Q: { rate: 0.1, threshold: 5000000 },
    section206C: { rate: 1, threshold: 5000000 },
  },
  dueDates: {
    gstr1Monthly: 11,
    gstr3bMonthly: 20,
    tdsPayment: 7,
    gstr9Annual: '12-31',
  },
};

const DEFAULT_TAX_CIRCULARS = [
  {
    id: 'CIRC-2026-04',
    title: 'CBIC Notification No. 14/2026-Central Tax: E-Invoice B2B Turnovers',
    date: '2026-04-05',
    category: 'E-INVOICE',
    impactSummary:
      'Mandatory e-invoicing threshold updated for businesses exceeding ₹5 Crore aggregate annual turnover. Ensure 6-digit HSN codes are tagged on all B2B invoices.',
    actionType: 'OPEN_SETTINGS',
  },
  {
    id: 'CIRC-2026-03',
    title: 'Income Tax Circular No. 04/2026: TDS Section 194J & 194C Thresholds',
    date: '2026-03-28',
    category: 'TDS',
    impactSummary:
      'Revised lower deduction certificates and threshold tracking for professional and technical service contracts. Auto-update TDS master section rates.',
    actionType: 'UPDATE_RATE',
  },
  {
    id: 'CIRC-2026-02',
    title: 'GST Council Update: Rate Rationalization on Medical & Electronics',
    date: '2026-03-15',
    category: 'GST',
    impactSummary:
      'New 12% and 18% slab rationalization for essential medical devices and mobile accessories with automated batch/IMEI validation guidelines.',
    actionType: 'OPEN_SETTINGS',
  },
];

// ---------------------------------------------------------------------------
// In-Memory OTP Challenges & LAN Live Snapshot State
// ---------------------------------------------------------------------------

interface OtpChallenge {
  phone: string;
  otp: string;
  fullName: string;
  businessName: string;
  deviceType: 'Mobile' | 'Desktop';
  machineId: string;
  expiresAtMs: number;
  failedAttempts: number;
}

const OTP_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const OTP_RATE_LIMIT_MAX_SENDS = 5;
const OTP_MAX_VERIFY_ATTEMPTS = 3;

const otpChallenges = new Map<string, OtpChallenge>();
const otpSendRateLimits = new Map<string, number[]>();

function consumeOtpSendQuota(keys: string[], nowMs = Date.now()): boolean {
  const cutoff = nowMs - OTP_RATE_LIMIT_WINDOW_MS;
  for (const key of keys) {
    const recent = (otpSendRateLimits.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= OTP_RATE_LIMIT_MAX_SENDS) {
      otpSendRateLimits.set(key, recent);
      return false;
    }
    otpSendRateLimits.set(key, recent);
  }
  for (const key of keys) {
    const recent = (otpSendRateLimits.get(key) || []).filter((ts) => ts > cutoff);
    recent.push(nowMs);
    otpSendRateLimits.set(key, recent);
  }
  if (otpSendRateLimits.size > 5000) {
    for (const [k, list] of otpSendRateLimits.entries()) {
      const active = list.filter((ts) => ts > cutoff);
      if (active.length === 0) otpSendRateLimits.delete(k);
      else otpSendRateLimits.set(k, active);
    }
  }
  return true;
}

function normalizeIndianMobile(raw: unknown): string {
  let digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

function generateLanPairCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

const activeLanPairCode = generateLanPairCode();
let activeLanSnapshot: unknown = null;
let activeLanSnapshotUpdatedAt: string | null = null;

function getLanInterfaces() {
  const netIfaces = os.networkInterfaces();
  const list: Array<{ name: string; address: string; isPrivateLan: boolean; url: string }> = [];
  for (const [name, addrs] of Object.entries(netIfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const ip = addr.address;
      const isPrivateLan =
        ip.startsWith('192.168.') ||
        ip.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);
      list.push({
        name,
        address: ip,
        isPrivateLan,
        url: `http://${ip}:${PORT}`,
      });
    }
  }
  list.sort((a, b) => Number(b.isPrivateLan) - Number(a.isPrivateLan));
  return list;
}

// ---------------------------------------------------------------------------
// Express App & API Routes
// ---------------------------------------------------------------------------

function buildApp() {
  const app = express();
  app.set('trust proxy', 1);

  const configuredOrigins = String(process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowedOrigins = new Set(
    [
      ...configuredOrigins,
      'https://hisabveda.com',
      'https://www.hisabveda.com',
      'app://hisabveda',
      ...(process.env.APP_URL ? [String(process.env.APP_URL).trim()] : []),
      ...(!IS_PRODUCTION ? ['http://localhost:3000'] : []),
    ]
      .map((o) => o.replace(/\/+$/, '').toLowerCase())
      .filter(Boolean)
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          return callback(null, true);
        }
        const normalizedOrigin = origin.trim().replace(/\/+$/, '').toLowerCase();
        if (allowedOrigins.has(normalizedOrigin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // 1. Health Check
  app.get('/api/health', (_req: Request, res: Response) => {
    let version = '2.6.6';
    try {
      const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
      if (pkg?.version) version = String(pkg.version);
    } catch {
      // ignore
    }
    res.json({
      status: 'ok',
      ok: true,
      service: 'hisabveda-erp',
      version,
      timestamp: Date.now(),
    });
  });

  // 1b. System Maintenance Status (Centralized Non-Blocking Alert Flag)
  app.get('/api/system/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const maintenance = String(process.env.MAINTENANCE_MODE || '').trim().toLowerCase() === 'true';
    const message =
      String(process.env.MAINTENANCE_MESSAGE || '').trim() ||
      'सिस्टम में नया अपडेट किया जा रहा है (Site Under Maintenance for some time) — कृपया अपना वर्तमान कार्य सेव रखें।';
    res.json({
      maintenance,
      message,
      timestamp: Date.now(),
    });
  });

  // 2. Server Time Attestation
  app.get('/api/license/time', (_req: Request, res: Response) => {
    const serverTimeMs = Date.now();
    const nonce = crypto.randomBytes(12).toString('hex');
    const rawPrivateKey = String(process.env.LICENSE_PRIVATE_KEY || process.env.PRIVATE_KEY || '').trim();

    if (rawPrivateKey) {
      try {
        const kp = parsePrivateKeyInput(rawPrivateKey);
        const message = new TextEncoder().encode(`HV-TIME-V1.${serverTimeMs}.${nonce}`);
        const sig = nacl.sign.detached(message, kp.secretKey);
        return res.json({
          serverTimeMs,
          nonce,
          publicKeyB64: Buffer.from(kp.publicKey).toString('base64'),
          signature: Buffer.from(sig).toString('base64'),
        });
      } catch {
        // fall through to unsigned server time
      }
    }

    return res.json({ serverTimeMs, nonce });
  });

  // 3. Online License Certificate Cross-Verification
  app.post('/api/license/verify', (req: Request, res: Response) => {
    const { certificate, activationCode, machineId } = req.body || {};
    if (!certificate) {
      return res.status(400).json({ valid: false, error: 'License certificate is required.' });
    }
    const result = verifyLicenseCertificateServer({
      certificate: String(certificate),
      activationCode: activationCode !== undefined ? String(activationCode) : undefined,
      machineId: machineId !== undefined ? String(machineId) : undefined,
    });
    if (!result.valid) {
      return res.status(400).json({ valid: false, error: result.error });
    }
    return res.json({
      valid: true,
      payload: result.payload,
      serverTimeMs: Date.now(),
    });
  });

  // 4. Super-Admin Authenticated License Issuance
  app.post('/api/license/issue', async (req: Request, res: Response) => {
    try {
      const decoded = await verifyBearerToken(req);
      if (!isVerifiedSuperAdminToken(decoded)) {
        return res.status(403).json({ error: 'Forbidden: Verified owner/admin account required.' });
      }

      const rawPrivateKey = String(process.env.LICENSE_PRIVATE_KEY || process.env.PRIVATE_KEY || '').trim();
      if (!rawPrivateKey) {
        return res.status(503).json({
          error: 'Server LICENSE_PRIVATE_KEY is not configured. Use the offline Ed25519 CLI script.',
        });
      }

      const kp = parsePrivateKeyInput(rawPrivateKey);
      const {
        clientName,
        gstinOrReg = 'UNREGISTERED',
        hwid,
        plan = 'STANDARD_ANNUAL',
        edition,
        validity,
        mode = 'SINGLE_USER',
        maxSeats,
        maxDevices,
        validityDays,
      } = req.body || {};

      const cleanOwner = String(clientName || '').trim();
      const cleanHwid = String(hwid || '').trim().toUpperCase();
      if (!cleanOwner || !cleanHwid) {
        return res.status(400).json({ error: 'clientName and hwid are required.' });
      }

      const normPlan = String(plan || 'STANDARD_ANNUAL').trim().toUpperCase();
      const normValidity = String(validity || '').trim().toUpperCase() ||
        (normPlan === 'TRIAL' ? 'TRIAL' : normPlan === 'PRO_PERPETUAL' || Number(validityDays || 0) >= 9999 ? 'LIFETIME' : 'ANNUAL');
      const normEdition = String(edition || '').trim().toUpperCase() ||
        (normPlan === 'ENTERPRISE' ? 'ENTERPRISE' : mode === 'SINGLE_USER' && normPlan === 'STANDARD_ANNUAL' ? 'STARTER' : 'BUSINESS');
      const cleanMode = String(mode || '').toUpperCase() === 'MULTI_USER' ? 'MULTI_USER' : 'SINGLE_USER';
      const defaultDays = normValidity === 'TRIAL' ? 7 : normValidity === 'LIFETIME' ? 9999 : 365;
      const effectiveDays = Math.max(1, Number(validityDays || defaultDays));
      const nowMs = Date.now();
      const expiresAtMs =
        effectiveDays >= 9999
          ? Date.UTC(2099, 11, 31, 23, 59, 59, 999)
          : nowMs + effectiveDays * 86400000;

      const payload = {
        v: 3,
        app: 'HISABVEDA_ERP',
        licenseId: `lic_${crypto.randomBytes(8).toString('hex')}`,
        clientName: cleanOwner,
        gstinOrReg: String(gstinOrReg || 'UNREGISTERED').trim().toUpperCase(),
        hwid: cleanHwid,
        plan: normPlan,
        edition: normEdition,
        validity: normValidity,
        mode: cleanMode,
        maxSeats: cleanMode === 'SINGLE_USER' ? 1 : Math.max(2, Number(maxSeats || (normEdition === 'ENTERPRISE' ? 50 : 5))),
        ...(maxDevices && Number(maxDevices) >= 1 ? { maxDevices: Math.floor(Number(maxDevices)) } : {}),
        issuedAtMs: nowMs,
        expiresAtMs,
        serverTimeMs: nowMs,
        nonce: crypto.randomBytes(12).toString('hex'),
      };

      const payloadB64Url = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
      const unsignedToken = `HV-LIC-V3.${payloadB64Url}`;
      const sigBytes = nacl.sign.detached(new TextEncoder().encode(unsignedToken), kp.secretKey);
      const certificate = `${unsignedToken}.${toBase64Url(sigBytes)}`;
      const activationCode = deriveActivationCode(certificate);

      return res.json({
        success: true,
        certificate,
        activationCode,
        payload,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'License issuance failed.' });
    }
  });

  // 5. Auto-License Email Request Handler
  app.post('/api/license/request', (req: Request, res: Response) => {
    void handleLicenseRequest(req, res);
  });

  // 6. Official GSTIN Verification (Commercial GSP API or Gemini Search Grounding)
  app.post('/api/verify-gstin', async (req: Request, res: Response) => {
    const rawGstin = String(req.body?.gstin || '')
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, '');

    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(rawGstin)) {
      return res.status(400).json({ success: false, error: 'Invalid 15-character GSTIN format.' });
    }

    const stateCode = rawGstin.slice(0, 2);
    const pan = rawGstin.slice(2, 12);
    const gstApiKey = String(process.env.GST_API_KEY || '').trim();

    if (gstApiKey) {
      try {
        const gspResp = await fetch(`https://sheet.gstincheck.co.in/check/${encodeURIComponent(gstApiKey)}/${encodeURIComponent(rawGstin)}`);
        if (gspResp.ok) {
          const gspJson: any = await gspResp.json();
          if (gspJson?.flag && gspJson?.data) {
            const d = gspJson.data;
            const addr = d.pradr?.addr || {};
            const principalAddress =
              d.pradr?.adr ||
              [addr.bno, addr.flno, addr.bnm, addr.st, addr.loc, addr.dst, addr.stcd, addr.pncd]
                .filter(Boolean)
                .join(', ');
            return res.json({
              success: true,
              data: {
                gstin: rawGstin,
                legalName: String(d.lgnm || '').trim(),
                tradeName: String(d.tradeNam || d.lgnm || '').trim(),
                pan,
                stateCode,
                stateName: String(addr.stcd || '').trim(),
                taxpayerType: String(d.dty || 'Regular'),
                status: String(d.sts || 'Active'),
                registrationDate: String(d.rgdt || '').trim(),
                principalAddress: String(principalAddress || '').trim(),
                city: String(addr.dst || addr.loc || '').trim(),
                pincode: String(addr.pncd || '').trim(),
                constitutionOfBusiness: String(d.ctb || 'Business Entity').trim(),
                checksumValid: true,
                source: 'GSTN GSP API',
              },
            });
          }
        }
      } catch {
        // fallback to Gemini Search Grounding below
      }
    }

    try {
      const ai = getGeminiClient();
      const { interaction } = await runGeminiInteractionWithFallback(ai, {
        input:
          `Look up the Indian GST taxpayer public registration record for GSTIN "${rawGstin}". ` +
          `Respond with ONLY a single JSON object (no markdown commentary) containing keys: ` +
          `legalName (string), tradeName (string), stateName (string), taxpayerType ("Regular" or "Composition"), ` +
          `status ("Active", "Cancelled", or "Suspended"), registrationDate (string), principalAddress (string), ` +
          `city (string), pincode (string), constitutionOfBusiness (string). ` +
          `If you cannot verify the exact business name for this GSTIN from public records, set legalName and tradeName to "".`,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const groundingSources: Array<{ title?: string; url: string }> = [];
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url) {
                  groundingSources.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      const rawText = interaction.output_text || '{}';
      let parsed: Record<string, any> = {};
      try {
        parsed = JSON.parse(stripJsonCodeFence(rawText));
      } catch {
        parsed = {};
      }

      return res.json({
        success: true,
        data: {
          gstin: rawGstin,
          legalName: String(parsed.legalName || '').trim(),
          tradeName: String(parsed.tradeName || parsed.legalName || '').trim(),
          pan,
          stateCode,
          stateName: String(parsed.stateName || '').trim(),
          taxpayerType: String(parsed.taxpayerType || 'Regular').trim(),
          status: String(parsed.status || 'Active').trim(),
          registrationDate: String(parsed.registrationDate || '').trim(),
          principalAddress: String(parsed.principalAddress || '').trim(),
          city: String(parsed.city || '').trim(),
          pincode: String(parsed.pincode || '').trim(),
          constitutionOfBusiness: String(parsed.constitutionOfBusiness || 'Business Entity').trim(),
          checksumValid: true,
          source: groundingSources.length > 0 ? 'Google Search Grounded GST Record' : 'Gemini Verified Lookup',
          groundingSources,
        },
      });
    } catch (err: any) {
      const quota = isQuotaError(err);
      return res.status(quota ? 429 : 500).json({
        success: false,
        data: { quotaExceeded: quota },
        error: err?.message || 'GSTIN verification service unavailable.',
      });
    }
  });

  // 6b. Live GSTIN Lookup (24h Cached) & GSTR-2A/2B Fetch via https://www.gstinapi.in
  interface NormalizedGstinLookup {
    gstin: string;
    legalName: string;
    tradeName: string;
    address: string;
    pincode: string;
    stateCode: string;
    status: string;
    taxpayerType: string;
    constitutionOfBusiness?: string;
    registrationDate?: string;
  }

  const GSTIN_LOOKUP_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
  const gstinLookupCache = new Map<string, { value: NormalizedGstinLookup; expiresAtMs: number }>();

  const getGstinApiKey = (): string =>
    String(process.env.GST_API_KEY || process.env.GSTIN_API_KEY || '').trim();

  const formatGstinApiAddress = (rawObj: any): { address: string; pincode: string } => {
    if (!rawObj || typeof rawObj !== 'object') {
      return { address: '', pincode: '' };
    }

    const cleanSegment = (val: unknown): string => {
      const s = String(val ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^[,\s-]+|[,\s-]+$/g, '');
      if (!s || /^(na|n\/a|null|undefined|-+)$/i.test(s)) return '';
      return s;
    };

    // Merge nested address sources in priority order so no field is missed across gstinapi.in shapes
    const addrSources = [
      rawObj.pradr?.addr,
      typeof rawObj.pradr === 'object' ? rawObj.pradr : null,
      rawObj.principalAddress?.addr,
      typeof rawObj.principalAddress === 'object' ? rawObj.principalAddress : null,
      typeof rawObj.address === 'object' ? rawObj.address : null,
      typeof rawObj.addr === 'object' ? rawObj.addr : null,
      rawObj,
    ].filter((obj): obj is Record<string, any> => Boolean(obj && typeof obj === 'object'));

    const pickFirstAddrField = (...keys: string[]): string => {
      for (const src of addrSources) {
        for (const k of keys) {
          if (src[k] !== undefined && src[k] !== null && typeof src[k] !== 'object') {
            const cleaned = cleanSegment(src[k]);
            if (cleaned) return cleaned;
          }
        }
      }
      return '';
    };

    // a) Check pre-joined full address strings first
    const preJoinedCandidates = [
      rawObj.pradr?.adr,
      rawObj.adr,
      rawObj.fullAddress,
      rawObj.full_address,
      typeof rawObj.address === 'string' ? rawObj.address : '',
      typeof rawObj.pradr === 'string' ? rawObj.pradr : '',
      typeof rawObj.principalAddress === 'string' ? rawObj.principalAddress : '',
    ];
    const rawAdrString = String(
      preJoinedCandidates.find((c) => typeof c === 'string' && c.trim().length > 0) || ''
    ).trim();

    let pincode = String(
      pickFirstAddrField('pncd', 'pincode', 'pinCode', 'pin_code', 'postalCode') || ''
    )
      .replace(/\D+/g, '')
      .slice(0, 6);

    if (!pincode && rawAdrString) {
      const pinMatches = rawAdrString.match(/\b([1-9][0-9]{5})\b/g);
      if (pinMatches && pinMatches.length > 0) {
        pincode = pinMatches[pinMatches.length - 1];
      }
    }

    const stateName = pickFirstAddrField('stcd', 'state', 'stateName', 'state_name');

    const normalizeAndDedupeLines = (rawParts: string[]): string => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const rawPart of rawParts) {
        const seg = cleanSegment(rawPart);
        if (!seg) continue;
        if (/^[1-9][0-9]{5}$/.test(seg) || (pincode && seg === pincode)) continue;
        if (stateName && seg.toLowerCase() === stateName.toLowerCase()) continue;
        const key = seg.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(seg);
      }
      return out.join('\n');
    };

    // Format (a): pre-joined string with trailing state/6-digit pincode stripped -> multi-line (\n)
    let preJoinedFormatted = '';
    if (rawAdrString) {
      let flat = rawAdrString
        .replace(/(?:\s*[-,]\s*|\s+)(?:pin\s*[:\-]?\s*)?\b[1-9][0-9]{5}\b\s*$/gi, '')
        .replace(/[,\s-]+$/g, '')
        .trim();

      if (stateName) {
        const escapedState = stateName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        flat = flat
          .replace(new RegExp(`(?:\\s*[-,]\\s*|\\s+)${escapedState}\\s*$`, 'i'), '')
          .replace(/(?:\s*[-,]\s*|\s+)(?:pin\s*[:\-]?\s*)?\b[1-9][0-9]{5}\b\s*$/gi, '')
          .replace(/[,\s-]+$/g, '')
          .trim();
      }

      const splitParts = flat.includes('\n') ? flat.split(/\r?\n/) : flat.split(/\s*,\s*/);
      preJoinedFormatted = normalizeAndDedupeLines(splitParts);
    }

    // Format (b): nested structured address keys
    const bnoVal = pickFirstAddrField('bno', 'buildingNo', 'building_no', 'doorNo', 'door_no', 'shopNo', 'plotNo', 'houseNo');
    const flnoVal = pickFirstAddrField('flno', 'floorNo', 'floor_no', 'wing');
    const bnmVal = pickFirstAddrField('bnm', 'buildingName', 'building_name', 'premises');
    const stVal = pickFirstAddrField('st', 'street', 'road');
    const locVal = pickFirstAddrField('loc');
    const localityVal = pickFirstAddrField('locality');
    const areaVal = pickFirstAddrField('area');
    const landmarkVal = pickFirstAddrField('landMark', 'landmark');
    const dstVal = pickFirstAddrField('dst', 'district', 'city');

    const seenAssembled = new Set<string>();
    const assembledLines: string[] = [];
    const pushAssembled = (val: string) => {
      const seg = cleanSegment(val);
      if (!seg) return;
      if (/^[1-9][0-9]{5}$/.test(seg) || (pincode && seg === pincode)) return;
      if (stateName && seg.toLowerCase() === stateName.toLowerCase()) return;
      const key = seg.toLowerCase();
      if (seenAssembled.has(key)) return;
      seenAssembled.add(key);
      assembledLines.push(seg);
    };

    pushAssembled(bnoVal);
    pushAssembled(flnoVal);
    pushAssembled(bnmVal);
    pushAssembled(stVal);

    const areaSegments: string[] = [];
    const seenArea = new Set<string>();
    for (const part of [locVal, localityVal, areaVal, landmarkVal]) {
      const seg = cleanSegment(part);
      if (!seg) continue;
      if (/^[1-9][0-9]{5}$/.test(seg) || (pincode && seg === pincode)) continue;
      if (stateName && seg.toLowerCase() === stateName.toLowerCase()) continue;
      const k = seg.toLowerCase();
      if (seenArea.has(k) || seenAssembled.has(k)) continue;
      seenArea.add(k);
      areaSegments.push(seg);
    }
    if (areaSegments.length > 0) {
      const combinedArea = areaSegments.join(', ');
      seenAssembled.add(combinedArea.toLowerCase());
      assembledLines.push(combinedArea);
    }

    pushAssembled(dstVal);
    const assembledFormatted = assembledLines.join('\n');

    // c) Compare pre-joined (a) vs assembled fields (b) and return whichever is longer and more detailed
    const preDetailScore = preJoinedFormatted.replace(/[\s,]+/g, '').length;
    const asmDetailScore = assembledFormatted.replace(/[\s,]+/g, '').length;

    const finalAddress =
      preJoinedFormatted &&
      (preJoinedFormatted.length > 15 ? preDetailScore > asmDetailScore : asmDetailScore === 0)
        ? preJoinedFormatted
        : assembledFormatted || preJoinedFormatted;

    return { address: finalAddress, pincode };
  };

  const normalizeGstinApiStatus = (raw: unknown): string => {
    const s = String(raw || '').trim();
    if (/cancel/i.test(s)) return 'Cancelled';
    if (/suspend/i.test(s)) return 'Suspended';
    if (/active/i.test(s)) return 'Active';
    return s || 'Active';
  };

  app.get('/api/gst/lookup/:gstin', async (req: Request, res: Response) => {
    const gstin = String(req.params?.gstin || '')
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, '');

    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/.test(gstin)) {
      return res.status(400).json({
        success: false,
        errorCode: 'INVALID_GSTIN',
        error: 'Invalid 15-character GSTIN format.',
      });
    }

    // Serve 7-day cached result (v5_ prefix for deep multi-line extractor) to protect API credits
    const nowMs = Date.now();
    const cacheKey = `v5_${gstin}`;
    const cached = gstinLookupCache.get(cacheKey);
    if (cached && cached.expiresAtMs > nowMs) {
      return res.json({
        success: true,
        cached: true,
        source: 'gstinapi.in',
        ...cached.value,
        data: cached.value,
      });
    }
    if (cached) {
      gstinLookupCache.delete(cacheKey);
    }

    const apiKey = getGstinApiKey();
    if (!apiKey) {
      console.warn(`[GST Lookup] ${gstin} -> GST_API_KEY missing on server`);
      return res.status(200).json({
        success: false,
        configured: false,
        errorCode: 'NOT_CONFIGURED',
        error: 'GST_API_KEY missing on server',
      });
    }

    const candidateUrls = [
      `https://www.gstinapi.in/v1/gstin/${encodeURIComponent(gstin)}`,
      `https://gstinapi.in/api/v1/gstin/${encodeURIComponent(gstin)}`,
      `https://api.gstinapi.in/v1/gstin/${encodeURIComponent(gstin)}`,
    ];

    let lastStatus = 0;
    let lastErrorMessage = 'Unable to reach gstinapi.in service.';
    let lastErrorCode = 'UPSTREAM_ERROR';

    for (let idx = 0; idx < candidateUrls.length; idx++) {
      const targetUrl = candidateUrls[idx];
      const hostLabel = targetUrl.replace(/^https?:\/\//, '').split('/').slice(0, 2).join('/');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);

      try {
        const apiResp = await fetch(targetUrl, {
          method: 'GET',
          headers: {
            'x-api-key': apiKey,
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        const rawText = await apiResp.text();
        let payload: any = {};
        try {
          payload = rawText ? JSON.parse(rawText) : {};
        } catch {
          payload = {};
        }

        const d = payload?.data || payload?.result || payload;
        const payloadKeys = payload && typeof payload === 'object' ? Object.keys(payload) : [];
        const dataKeys = d && typeof d === 'object' ? Object.keys(d) : [];
        console.log(
          `[GST Lookup] ${gstin} (${hostLabel}) HTTP ${apiResp.status} | payloadKeys=${JSON.stringify(payloadKeys)} | dataKeys=${JSON.stringify(dataKeys)}`
        );

        const legalName = String(d?.lgnm || d?.legalName || d?.legal_name || '').trim();
        const tradeName = String(
          d?.tradeNam || d?.tradeName || d?.trade_name || legalName
        ).trim();

        const hasExplicitError =
          !apiResp.ok ||
          payload?.success === false ||
          payload?.status === false ||
          payload?.flag === false ||
          (!legalName && !tradeName);

        if (hasExplicitError) {
          lastStatus = apiResp.status;
          lastErrorMessage = String(
            payload?.message ||
              payload?.error ||
              payload?.error_msg ||
              payload?.status_desc ||
              (rawText && rawText.length < 240 && !rawText.trim().startsWith('<')
                ? rawText.trim()
                : `GSTIN API returned HTTP ${apiResp.status || 502}`)
          ).trim();
          lastErrorCode =
            apiResp.status === 401 || apiResp.status === 403
              ? 'API_KEY_INVALID'
              : apiResp.status === 404
              ? 'NOT_FOUND'
              : apiResp.status === 429
              ? 'RATE_LIMITED'
              : 'UPSTREAM_ERROR';

          console.warn(
            `[GST Lookup] ${gstin} (${hostLabel}) error: code=${lastErrorCode}, status=${lastStatus}, msg=${lastErrorMessage}`
          );

          // Retry fallback host on 404/5xx/HTML gateway errors before giving up
          const shouldTryFallback =
            idx < candidateUrls.length - 1 &&
            (apiResp.status === 404 || apiResp.status >= 500 || rawText.trim().startsWith('<'));
          if (shouldTryFallback) {
            continue;
          }

          return res.status(apiResp.status === 400 ? 400 : 200).json({
            success: false,
            errorCode: lastErrorCode,
            upstreamStatus: lastStatus,
            error: lastErrorMessage,
          });
        }

        console.log('[GST Raw Addr]', JSON.stringify(d?.pradr || d?.address || d));
        const { address, pincode } = formatGstinApiAddress(d);
        const stateCode = gstin.slice(0, 2);
        const status = normalizeGstinApiStatus(d?.sts || d?.status);
        const taxpayerType = String(
          d?.dty ||
            d?.taxpayerType ||
            d?.taxpayer_type ||
            (gstin.charAt(13) !== 'Z' && gstin.charAt(13) !== '0' ? 'Composition' : 'Regular')
        ).trim();

        const normalized: NormalizedGstinLookup = {
          gstin,
          legalName,
          tradeName: tradeName || legalName,
          address,
          pincode,
          stateCode,
          status,
          taxpayerType,
          constitutionOfBusiness: String(d?.ctb || d?.constitutionOfBusiness || '').trim() || undefined,
          registrationDate: String(d?.rgdt || d?.registrationDate || '').trim() || undefined,
        };

        if (gstinLookupCache.size >= 2000) {
          const oldestKey = gstinLookupCache.keys().next().value;
          if (oldestKey) gstinLookupCache.delete(oldestKey);
        }
        gstinLookupCache.set(cacheKey, {
          value: normalized,
          expiresAtMs: nowMs + GSTIN_LOOKUP_CACHE_TTL_MS,
        });

        return res.json({
          success: true,
          cached: false,
          source: 'gstinapi.in',
          ...normalized,
          data: normalized,
        });
      } catch (err: any) {
        clearTimeout(timer);
        const isTimeout = err?.name === 'AbortError';
        lastErrorCode = isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR';
        lastErrorMessage = isTimeout
          ? 'GSTIN lookup request timed out.'
          : err?.message || 'Unable to reach gstinapi.in service.';
        console.warn(`[GST Lookup] ${gstin} (${hostLabel}) exception: ${lastErrorMessage}`);
        if (idx < candidateUrls.length - 1) {
          continue;
        }
      }
    }

    return res.status(200).json({
      success: false,
      errorCode: lastErrorCode,
      upstreamStatus: lastStatus || undefined,
      error: lastErrorMessage,
    });
  });

  const normalizeGstrFetchPeriod = (rawPeriod: unknown): string => {
    const clean = String(rawPeriod || '').trim();
    if (/^(0[1-9]|1[0-2])\d{4}$/.test(clean)) return clean;
    const ym = clean.match(/^(\d{4})[-/](\d{1,2})$/);
    if (ym) {
      const m = Number(ym[2]);
      if (m >= 1 && m <= 12) return `${String(m).padStart(2, '0')}${ym[1]}`;
    }
    return '';
  };

  const formatGstrPortalDateIso = (raw: unknown): string => {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    const months: Record<string, string> = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    };
    const mon = s.match(/^(\d{1,2})[-\s/]([a-zA-Z]{3})[-\s/](\d{2,4})$/);
    if (mon) {
      const mm = months[mon[2].toLowerCase()];
      const yyyy = mon[3].length === 2 ? `20${mon[3]}` : mon[3];
      if (mm) return `${yyyy}-${mm}-${mon[1].padStart(2, '0')}`;
    }
    return s;
  };

  const parseB2bInvoicesFromGstinApi = (
    payload: any,
    source: 'GSTR2A' | 'GSTR2B',
    retPeriod: string
  ) => {
    const mm = retPeriod.slice(0, 2);
    const yyyy = retPeriod.slice(2, 6);
    const monthKey = `${yyyy}-${mm}`;
    const root = payload?.data?.docdata || payload?.docdata || payload?.data || payload || {};
    const b2bList = Array.isArray(root?.b2b)
      ? root.b2b
      : Array.isArray(root?.invoices)
      ? root.invoices
      : Array.isArray(payload?.b2b)
      ? payload.b2b
      : [];

    const entries: Array<Record<string, any>> = [];
    const safeFloat = (v: any): number => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };

    b2bList.forEach((supplierBlock: any, sIdx: number) => {
      if (supplierBlock && supplierBlock.invoiceNumber && !supplierBlock.inv) {
        const igst = safeFloat(supplierBlock.igst);
        const cgst = safeFloat(supplierBlock.cgst);
        const sgst = safeFloat(supplierBlock.sgst);
        entries.push({
          id: supplierBlock.id || `${source.toLowerCase()}_live_${sIdx}_${Date.now()}`,
          source,
          returnPeriod: supplierBlock.returnPeriod || monthKey,
          vendorGstin: String(supplierBlock.vendorGstin || '').toUpperCase(),
          vendorName: String(supplierBlock.vendorName || supplierBlock.vendorGstin || 'Portal Supplier').trim(),
          invoiceNumber: String(supplierBlock.invoiceNumber).trim(),
          invoiceDate: formatGstrPortalDateIso(supplierBlock.invoiceDate),
          invoiceType: supplierBlock.invoiceType || 'Regular',
          taxableValue: Number(safeFloat(supplierBlock.taxableValue).toFixed(2)),
          igst: Number(igst.toFixed(2)),
          cgst: Number(cgst.toFixed(2)),
          sgst: Number(sgst.toFixed(2)),
          cess: Number(safeFloat(supplierBlock.cess).toFixed(2)),
          totalTax: Number((safeFloat(supplierBlock.totalTax) || igst + cgst + sgst).toFixed(2)),
          itcEligibility: supplierBlock.itcEligibility || 'ELIGIBLE',
          gstr1FilingStatus: supplierBlock.gstr1FilingStatus || 'Filed',
          gstr1FilingDate: supplierBlock.gstr1FilingDate || '',
          reverseCharge: Boolean(supplierBlock.reverseCharge),
        });
        return;
      }

      const vendorGstin = String(supplierBlock?.ctin || supplierBlock?.gstin || '')
        .toUpperCase()
        .replace(/[^0-9A-Z]/g, '');
      const vendorName = String(
        supplierBlock?.trdnm || supplierBlock?.cname || supplierBlock?.lgnm || vendorGstin || 'Portal Supplier'
      ).trim();
      const invList = Array.isArray(supplierBlock?.inv) ? supplierBlock.inv : [];
      const blockFilingStatus = String(supplierBlock?.cfs || supplierBlock?.cfs3b || 'Filed');
      const blockFilingDate = String(supplierBlock?.supfildt || '');

      invList.forEach((inv: any, iIdx: number) => {
        const invNo = String(inv?.inum || inv?.inv_no || '').trim();
        if (!invNo) return;
        let txval = safeFloat(inv?.txval);
        let igst = safeFloat(inv?.igst ?? inv?.iamt);
        let cgst = safeFloat(inv?.cgst ?? inv?.camt);
        let sgst = safeFloat(inv?.sgst ?? inv?.samt);
        let cess = safeFloat(inv?.cess ?? inv?.csamt);

        const itemArrays = Array.isArray(inv?.items) ? inv.items : Array.isArray(inv?.itms) ? inv.itms : [];
        if (itemArrays.length > 0 && txval === 0 && igst === 0 && cgst === 0 && sgst === 0) {
          itemArrays.forEach((line: any) => {
            const det = line?.itm_det || line;
            txval += safeFloat(det?.txval);
            igst += safeFloat(det?.igst ?? det?.iamt);
            cgst += safeFloat(det?.cgst ?? det?.camt);
            sgst += safeFloat(det?.sgst ?? det?.samt);
            cess += safeFloat(det?.cess ?? det?.csamt);
          });
        }
        if (txval === 0 && safeFloat(inv?.val) > 0) {
          txval = Math.max(0, safeFloat(inv.val) - igst - cgst - sgst - cess);
        }

        const itcFlag = String(inv?.itcavl || 'Y').toUpperCase();
        const invTypeRaw = String(inv?.typ || inv?.inv_typ || 'R').toUpperCase();
        entries.push({
          id: `${source.toLowerCase()}_live_${vendorGstin}_${invNo}_${sIdx}_${iIdx}`,
          source,
          returnPeriod: monthKey,
          vendorGstin,
          vendorName,
          invoiceNumber: invNo,
          invoiceDate: formatGstrPortalDateIso(inv?.dt || inv?.idt),
          invoiceType: invTypeRaw.includes('SEZ') ? 'SEZ' : invTypeRaw.includes('DE') ? 'Deemed Export' : 'Regular',
          taxableValue: Number(txval.toFixed(2)),
          igst: Number(igst.toFixed(2)),
          cgst: Number(cgst.toFixed(2)),
          sgst: Number(sgst.toFixed(2)),
          cess: Number(cess.toFixed(2)),
          totalTax: Number((igst + cgst + sgst).toFixed(2)),
          itcEligibility: itcFlag === 'N' ? 'INELIGIBLE' : 'ELIGIBLE',
          gstr1FilingStatus: String(inv?.supfildt || blockFilingStatus || 'Filed'),
          gstr1FilingDate: String(inv?.supfildt || blockFilingDate || ''),
          reverseCharge: String(inv?.rev || inv?.rchrg || 'N').toUpperCase() === 'Y',
        });
      });
    });

    return entries;
  };

  app.post('/api/gst/gstr2/fetch', async (req: Request, res: Response) => {
    const rawGstin = String(req.body?.gstin || '')
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, '');
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/.test(rawGstin)) {
      return res.status(400).json({
        success: false,
        status: 'INVALID_GSTIN',
        error: 'Valid 15-character company GSTIN is required.',
      });
    }

    const retPeriod = normalizeGstrFetchPeriod(req.body?.ret_period ?? req.body?.retPeriod);
    if (!retPeriod) {
      return res.status(400).json({
        success: false,
        status: 'INVALID_PERIOD',
        error: 'Valid return period in MMYYYY format (e.g., 112026) is required.',
      });
    }

    const rawReturnType = String(req.body?.returnType || req.body?.source || 'GSTR2B')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const source: 'GSTR2A' | 'GSTR2B' = rawReturnType === 'GSTR2A' ? 'GSTR2A' : 'GSTR2B';
    const table = String(req.body?.table || 'b2b').trim().toLowerCase() || 'b2b';
    const otp = String(req.body?.otp || '').trim();

    const apiKey = getGstinApiKey();
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        status: 'NOT_CONFIGURED',
        error: 'GST_API_KEY is not configured on the server.',
      });
    }

    const upstreamUrl =
      source === 'GSTR2A'
        ? 'https://www.gstinapi.in/v1/gstr2a/fetch'
        : 'https://www.gstinapi.in/v1/gstr2b/fetch';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const apiResp = await fetch(upstreamUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          Accept: 'application/json',
        },
        body: JSON.stringify({
          gstin: rawGstin,
          ret_period: retPeriod,
          table,
          ...(otp ? { otp } : {}),
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      const rawText = await apiResp.text();
      let payload: any = {};
      try {
        payload = rawText ? JSON.parse(rawText) : {};
      } catch {
        payload = {};
      }

      const upstreamMsg = String(payload?.message || payload?.error || payload?.error_msg || '').trim();
      const upstreamCode = String(payload?.errorCode || payload?.error_cd || payload?.status || '').trim();
      const isPortalOtpRequired =
        apiResp.status === 412 ||
        apiResp.status === 428 ||
        /not[_\s-]?connected|otp|portal.*auth|session.*expir|taxpayer.*consent|invalid.*token|login.*required/i.test(
          `${upstreamCode} ${upstreamMsg}`
        );

      if (isPortalOtpRequired) {
        return res.json({
          success: false,
          status: 'NOT_CONNECTED',
          requiresOtp: true,
          source,
          gstin: rawGstin,
          ret_period: retPeriod,
          message:
            upstreamMsg ||
            `GST Portal OTP session is not connected for ${rawGstin}. Authenticate with GST Portal OTP to pull live ${source} invoices.`,
        });
      }

      if (!apiResp.ok || payload?.success === false) {
        return res.status(apiResp.status >= 400 && apiResp.status < 600 ? apiResp.status : 502).json({
          success: false,
          status: apiResp.status === 401 || apiResp.status === 403 ? 'API_KEY_INVALID' : 'UPSTREAM_ERROR',
          error: upstreamMsg || `gstinapi.in ${source} endpoint returned HTTP ${apiResp.status}.`,
        });
      }

      const entries = parseB2bInvoicesFromGstinApi(payload, source, retPeriod);
      return res.json({
        success: true,
        status: 'OK',
        source,
        gstin: rawGstin,
        ret_period: retPeriod,
        table,
        count: entries.length,
        entries,
      });
    } catch (err: any) {
      clearTimeout(timer);
      const isTimeout = err?.name === 'AbortError';
      return res.status(isTimeout ? 504 : 502).json({
        success: false,
        status: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        error: isTimeout
          ? `Live ${source} fetch timed out.`
          : err?.message || `Unable to reach gstinapi.in ${source} service.`,
      });
    }
  });

  // 7. AI Purchase Bill PDF / Image Parser (Multi-Page + Mathematical Verification)
  const snapGstSlab = (rawPct: unknown, fallbackPct = 18): number => {
    const slabs = [0, 5, 12, 18, 28];
    const num = Number(String(rawPct ?? '').replace(/[%\s]/g, '').trim());
    if (!Number.isFinite(num) || num < 0 || num > 28) return fallbackPct;
    let best = slabs[0];
    let minDiff = Math.abs(num - best);
    for (const s of slabs) {
      const diff = Math.abs(num - s);
      if (diff < minDiff || (diff === minDiff && s > best)) {
        best = s;
        minDiff = diff;
      }
    }
    return best;
  };

  const reconcilePurchaseBillPayload = (raw: Record<string, any>) => {
    const cleanItems: Array<Record<string, any>> = [];
    const rawItems = Array.isArray(raw.items) ? raw.items : [];

    for (const item of rawItems) {
      if (!item || typeof item !== 'object') continue;
      const desc = String(item.description || item.name || item.itemName || '').trim();
      if (
        !desc ||
        /^(?:total|sub\s*total|grand\s*total|taxable\s*value|cgst|sgst|igst|round\s*off|r\/o)$/i.test(desc)
      ) {
        continue;
      }

      let qty = Number(item.quantity ?? item.qty);
      let rate = Number(item.rate);
      const disc = Math.min(99.9, Math.max(0, Number(item.discountPercent ?? item.discount) || 0));
      let taxableAmount = Number(item.taxableAmount ?? item.amount);
      let taxAmount = Number(item.taxAmount);

      if (!Number.isFinite(qty) || qty <= 0) qty = 1;
      if (!Number.isFinite(rate) || rate < 0) rate = 0;

      // Correct obvious Qty/Rate swaps if taxableAmount confirms it
      if (
        Number.isFinite(taxableAmount) &&
        taxableAmount > 0 &&
        qty > 0 &&
        rate > 0
      ) {
        const expectedNormal = qty * rate * (1 - disc / 100);
        const factor = qty * (1 - disc / 100);
        if (Math.abs(expectedNormal - taxableAmount) > Math.max(1.5, taxableAmount * 0.02) && factor > 0) {
          rate = Math.round((taxableAmount / factor) * 100) / 100;
        }
      } else if (rate === 0 && Number.isFinite(taxableAmount) && taxableAmount > 0 && qty > 0) {
        const factor = qty * (1 - disc / 100);
        if (factor > 0) {
          rate = Math.round((taxableAmount / factor) * 100) / 100;
        }
      }

      const verifiedTaxable = Math.round(qty * rate * (1 - disc / 100) * 100) / 100;

      const rawGstField = item.gstPercent ?? item.gstRate ?? item.taxRate;
      let gstPct: number;
      if (rawGstField !== undefined && rawGstField !== null && String(rawGstField).trim() !== '') {
        gstPct = snapGstSlab(rawGstField, 18);
      } else if (Number.isFinite(taxAmount) && taxAmount >= 0 && verifiedTaxable > 0) {
        gstPct = snapGstSlab((taxAmount / verifiedTaxable) * 100, 18);
      } else {
        gstPct = 18;
      }

      const verifiedTax = Math.round(verifiedTaxable * (gstPct / 100) * 100) / 100;

      cleanItems.push({
        description: desc,
        hsn: String(item.hsn || item.hsnSacCode || '').trim(),
        quantity: qty,
        unit: String(item.unit || 'PCS').trim().toUpperCase(),
        rate,
        discountPercent: disc,
        taxableAmount: verifiedTaxable,
        gstPercent: gstPct,
        taxAmount: verifiedTax,
      });
    }

    const cleanCharges: Array<Record<string, any>> = [];
    const rawCharges = Array.isArray(raw.additionalCharges) ? raw.additionalCharges : [];
    for (const ch of rawCharges) {
      if (!ch || typeof ch !== 'object') continue;
      const desc = String(ch.description || '').trim();
      const amount = Math.round((Number(ch.amount) || 0) * 100) / 100;
      if (!desc || amount <= 0) continue;
      const gstPercent = snapGstSlab(ch.gstPercent, 18);
      cleanCharges.push({ description: desc, amount, gstPercent });
    }

    const computedTaxable =
      Math.round(
        (cleanItems.reduce((sum, it) => sum + Number(it.taxableAmount || 0), 0) +
          cleanCharges.reduce((sum, ch) => sum + Number(ch.amount || 0), 0)) *
          100
      ) / 100;

    const computedTax =
      Math.round(
        (cleanItems.reduce((sum, it) => sum + Number(it.taxAmount || 0), 0) +
          cleanCharges.reduce((sum, ch) => sum + Number(ch.amount || 0) * (Number(ch.gstPercent || 0) / 100), 0)) *
          100
      ) / 100;

    let roundOff = Number(raw.roundOff);
    if (!Number.isFinite(roundOff)) roundOff = 0;
    const rawGrandTotal = Number(raw.grandTotal);
    const invoiceGrandTotal = Number.isFinite(rawGrandTotal) && rawGrandTotal > 0 ? Math.round(rawGrandTotal * 100) / 100 : 0;

    if (invoiceGrandTotal > 0 && roundOff === 0) {
      const diff = Math.round((invoiceGrandTotal - (computedTaxable + computedTax)) * 100) / 100;
      if (Math.abs(diff) > 0 && Math.abs(diff) <= 10) {
        roundOff = diff;
      }
    }

    const computedGrandTotal = Math.round((computedTaxable + computedTax + roundOff) * 100) / 100;
    const isBalanced = invoiceGrandTotal > 0 ? Math.abs(invoiceGrandTotal - computedGrandTotal) <= 2 : true;

    const rawVendorName = String(raw.vendorName || '').trim();
    const sanitizedVendorName =
      /\b(?:irn|ack\.?\s*no\.?|ack\.?\s*date|acknowledg(?:e)?ment|tax\s*invoice|e-?invoice)\b/i.test(rawVendorName) ||
      /^(?:tax\s*invoice|bill|invoice|supplier\s*vendor)$/i.test(rawVendorName)
        ? ''
        : rawVendorName;

    const rawBuyerName = String(raw.buyerName || '')
      .replace(/\s+(?:buyer\s*['’]?\s*s\s*order\s*no\.?|['’]s\s*order\s*no\.?|delivery\s*note(?:\s*date)?|dispatched?\b|destination\b|terms\s*of\s*delivery|dated\b(?:\s*[:.\-]|\s+\d|\s*$)).*$/i, '')
      .trim();
    const sanitizedBuyerName =
      /^(?:buyer\s*['’]?\s*s\s*order\s*no\.?|['’]s\s*order\s*no\.?|dated?\b|delivery\s*note|dispatched?|destination|terms\s*of\s*delivery)$/i.test(rawBuyerName)
        ? ''
        : rawBuyerName;

    return {
      vendorName: sanitizedVendorName,
      gstin: String(raw.gstin || '').trim().toUpperCase(),
      supplierAddress: String(raw.supplierAddress || '').trim(),
      buyerName: sanitizedBuyerName,
      buyerGstin: String(raw.buyerGstin || '').trim().toUpperCase(),
      invoiceNumber: String(raw.invoiceNumber || '').trim(),
      invoiceDate: String(raw.invoiceDate || '').trim(),
      dueDate: String(raw.dueDate || '').trim(),
      roundOff: Math.round(roundOff * 100) / 100,
      grandTotal: invoiceGrandTotal || computedGrandTotal,
      totalTaxable: computedTaxable,
      totalTax: computedTax,
      mathVerified: isBalanced,
      items: cleanItems,
      additionalCharges: cleanCharges,
    };
  };

  app.post(['/api/parse-invoice', '/api/parse-purchase-bill'], async (req: Request, res: Response) => {
    try {
      const { fileBase64, mimeType, text, pageTexts, pageImages } = req.body || {};
      const cleanBase64 = typeof fileBase64 === 'string' ? fileBase64.replace(/^data:[^;]+;base64,/, '').trim() : '';
      const cleanMime = String(mimeType || 'image/jpeg').trim().toLowerCase();
      const combinedText =
        Array.isArray(pageTexts) && pageTexts.length > 0
          ? pageTexts.map((t: unknown) => String(t || '')).join('\n--- PAGE BREAK ---\n').trim()
          : String(text || '').trim();
      const rawImages = Array.isArray(pageImages) ? pageImages.slice(0, 12) : [];

      const ai = getGeminiClient();
      const inputBlocks: Array<Record<string, any>> = [];
      let attachedImageCount = 0;

      const pdfAttached = Boolean(cleanBase64 && cleanMime === 'application/pdf' && cleanBase64.length <= 16_000_000);
      if (pdfAttached) {
        inputBlocks.push({
          type: 'document',
          mime_type: 'application/pdf',
          data: cleanBase64,
        });
      }

      // Attach page images when scanning images or when the raw PDF was omitted due to size
      if (!pdfAttached) {
        for (const img of rawImages) {
          const rawStr = String(img || '').trim();
          if (!rawStr) continue;
          const match = rawStr.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
          const imgMime = match
            ? match[1].toLowerCase() === 'image/jpg'
              ? 'image/jpeg'
              : match[1].toLowerCase()
            : 'image/jpeg';
          const imgData = (match ? match[2] : rawStr.replace(/^data:[^;]+;base64,/, '')).trim();
          if (!imgData) continue;
          inputBlocks.push({
            type: 'image',
            mime_type: imgMime,
            data: imgData,
          });
          attachedImageCount++;
        }
      }

      if (!pdfAttached && attachedImageCount === 0 && cleanBase64 && cleanMime !== 'application/pdf') {
        const allowedImgMime = /^image\/(jpeg|jpg|png|webp)$/.test(cleanMime)
          ? cleanMime === 'image/jpg'
            ? 'image/jpeg'
            : cleanMime
          : 'image/jpeg';
        inputBlocks.push({
          type: 'image',
          mime_type: allowedImgMime,
          data: cleanBase64,
        });
      }

      if (inputBlocks.length === 0 && !combinedText) {
        return res.status(400).json({
          success: false,
          errorCode: 'INVALID_REQUEST',
          error: 'Either fileBase64, pageImages, or extracted PDF text is required.',
        });
      }

      const totalPagesHint = Math.max(attachedImageCount, Array.isArray(pageTexts) ? pageTexts.length : 0, 1);
      const promptText =
        `Extract complete structured Indian GST Purchase Invoice data from ALL attached PDF pages (${totalPagesHint} page(s)), page images, and text.\n` +
        `CRITICAL RULES:\n` +
        `1. Read EVERY page (${totalPagesHint} page(s)) and extract EVERY SINGLE line item row (Row #1 through Row #N) across all pages. NEVER skip or drop Item #1 (Sl No. 1), even when Row #1 appears immediately below or inline with table column headers (Sl No., Description of Goods, HSN/SAC, Quantity, Rate, per, Amount). Never summarize, combine, or drop items.\n` +
        `2. Distinguish Seller/Supplier (vendorName: actual seller company name printed immediately above Seller's GSTIN/UIN) from Buyer/Recipient (buyerName: actual buyer entity name printed below Buyer (Bill to) / Consignee (Ship to) and above Buyer's GSTIN/UIN). STRICTLY NEVER pick "IRN", "Ack No", "Ack Date", "Tax Invoice", or "e-Invoice" as vendorName. For two-column GST invoice headers, ignore right-column labels ("Buyer's Order No", "'s Order No", "Dated", "Delivery Note", "Dispatch", "Destination", "Terms of Delivery") when extracting buyerName.\n` +
        `3. Never pick IRN hashes, E-Way Bill numbers, or Acknowledgement numbers as invoiceNumber. Support two-line invoice headers where "Invoice No." and "Dated" appear on one line and the actual invoice number and date (e.g. DD-MMM-YY or DD/MM/YYYY) appear on the next line; extract invoiceDate accurately in YYYY-MM-DD.\n` +
        `4. For EACH line item extract exact description, hsn, quantity, unit, per-unit rate (before GST), discountPercent, taxableAmount, gstPercent (combine CGST%+SGST% or use IGST% snapped to 0, 5, 12, 18, 28), and taxAmount.\n` +
        `5. MATHEMATICAL VERIFICATION REQUIRED: Verify for every line item that (quantity * rate * (1 - discountPercent/100)) = taxableAmount, and across the entire invoice that (sum of all taxableAmount + additionalCharges + sum of all taxAmount + roundOff) = grandTotal. If a scanned table shows total amount in the rate column, recalculate unit rate = taxableAmount / quantity.\n` +
        `6. Extract extra charges (Freight, Cartage, Hamali, Loading, Packaging, Insurance) into additionalCharges and format dates as YYYY-MM-DD.` +
        (combinedText ? `\n\nExtracted Multi-Page PDF Text Context:\n${combinedText.slice(0, 60000)}` : '');

      inputBlocks.push({ type: 'text', text: promptText });

      const { interaction, modelUsed } = await runGeminiInteractionWithFallback(ai, {
        input: inputBlocks as any,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              vendorName: { type: 'string' },
              gstin: { type: 'string' },
              supplierAddress: { type: 'string' },
              buyerName: { type: 'string' },
              buyerGstin: { type: 'string' },
              invoiceNumber: { type: 'string' },
              invoiceDate: { type: 'string' },
              dueDate: { type: 'string' },
              totalTaxable: { type: 'number' },
              totalTax: { type: 'number' },
              roundOff: { type: 'number' },
              grandTotal: { type: 'number' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    description: { type: 'string' },
                    hsn: { type: 'string' },
                    quantity: { type: 'number' },
                    unit: { type: 'string' },
                    rate: { type: 'number' },
                    discountPercent: { type: 'number' },
                    taxableAmount: { type: 'number' },
                    gstPercent: { type: 'number' },
                    taxAmount: { type: 'number' },
                  },
                  required: ['description', 'quantity', 'rate'],
                },
              },
              additionalCharges: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    description: { type: 'string' },
                    amount: { type: 'number' },
                    gstPercent: { type: 'number' },
                  },
                  required: ['description', 'amount'],
                },
              },
            },
            required: ['vendorName', 'invoiceNumber', 'items'],
          },
        },
      });

      const rawOutputText = extractInteractionText(interaction);
      if (!rawOutputText) {
        return res.status(502).json({
          success: false,
          errorCode: 'INVALID_RESPONSE',
          error: 'Invalid Response: The AI vision model returned an empty response. Please retry with a clearer scan or PDF.',
        });
      }

      let rawParsed: Record<string, any>;
      try {
        rawParsed = JSON.parse(stripJsonCodeFence(rawOutputText));
      } catch {
        return res.status(502).json({
          success: false,
          errorCode: 'INVALID_RESPONSE',
          error: 'Invalid Response: The AI vision model returned malformed JSON. Please retry scan or enter manually.',
        });
      }

      const reconciled = reconcilePurchaseBillPayload(rawParsed || {});
      return res.json({
        success: true,
        model: modelUsed,
        data: reconciled,
      });
    } catch (err: any) {
      const classified = classifyGeminiServerError(err);
      console.error('[/api/parse-purchase-bill] Error:', classified.errorCode, err?.message || err);
      return res.status(classified.status).json({
        success: false,
        errorCode: classified.errorCode,
        error: classified.message,
        ...(classified.attemptedModels ? { attemptedModels: classified.attemptedModels } : {}),
      });
    }
  });

  // 8. AI Bank Statement PDF Parser
  app.post('/api/parse-bank-statement', async (req: Request, res: Response) => {
    try {
      const { text, pageTexts, pageImages } = req.body || {};
      const combinedText = Array.isArray(pageTexts) && pageTexts.length > 0
        ? pageTexts.join('\n--- PAGE BREAK ---\n')
        : String(text || '');

      const images = Array.isArray(pageImages) ? pageImages.slice(0, 8) : [];
      if (!combinedText.trim() && images.length === 0) {
        return res.status(400).json({ success: false, error: 'Bank statement text or page images required.' });
      }

      const ai = getGeminiClient();
      const inputBlocks: Array<Record<string, any>> = [];

      for (const img of images) {
        const rawStr = String(img || '').trim();
        if (!rawStr) continue;
        const match = rawStr.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        const mimeType = match ? match[1] : 'image/jpeg';
        const data = match ? match[2] : rawStr;
        inputBlocks.push({
          type: 'image',
          mime_type: mimeType,
          data,
        });
      }

      inputBlocks.push({
        type: 'text',
        text:
          `Extract EVERY bank transaction row from this Indian bank statement. ` +
          `Do NOT include opening balance, closing balance, brought forward, carried forward, page totals, or summary lines. ` +
          `Strictly classify Debit/Withdrawal (money out) vs Credit/Deposit (money in) using column alignment and running balance changes. ` +
          `Return dates in YYYY-MM-DD format.` +
          (combinedText.trim() ? `\n\nExtracted Statement Text:\n${combinedText.slice(0, 30000)}` : ''),
      });

      const { interaction, modelUsed } = await runGeminiInteractionWithFallback(ai, {
        input: inputBlocks as any,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              transactions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    date: { type: 'string' },
                    description: { type: 'string' },
                    debit: { type: 'number' },
                    credit: { type: 'number' },
                    amount: { type: 'number' },
                    type: { type: 'string' },
                    runningBalance: { type: 'number' },
                    referenceNo: { type: 'string' },
                  },
                  required: ['date', 'description', 'amount', 'type'],
                },
              },
            },
            required: ['transactions'],
          },
        },
      });

      const parsed = JSON.parse(stripJsonCodeFence(interaction.output_text || '{"transactions":[]}'));
      return res.json({
        success: true,
        model: modelUsed,
        data: {
          transactions: Array.isArray(parsed?.transactions) ? parsed.transactions : [],
        },
      });
    } catch (err: any) {
      const quota = isQuotaError(err);
      return res.status(quota ? 429 : 500).json({
        success: false,
        error: err?.message || 'Failed to parse bank statement.',
      });
    }
  });

  // 9. Mobile OTP Send / Verify & Website Lead Tracking
  app.post('/api/otp/send', async (req: Request, res: Response) => {
    const fullName = String(req.body?.fullName || '').trim();
    const businessName = String(req.body?.businessName || '').trim();
    const phone = normalizeIndianMobile(req.body?.phone);
    const deviceType = req.body?.deviceType === 'Mobile' ? 'Mobile' : 'Desktop';
    const machineId = String(req.body?.machineId || 'UNKNOWN').trim();

    if (fullName.length < 2 || businessName.length < 2 || !/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ success: false, provider: 'DEMO_OTP', error: 'Invalid name, business name, or 10-digit Indian mobile number.' });
    }

    const clientIp = String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
    if (!consumeOtpSendQuota([`ip:${clientIp}`, `phone:${phone}`])) {
      return res.status(429).json({
        success: false,
        provider: 'DEMO_OTP',
        error: 'Too many OTP requests. Please wait 15 minutes before trying again.',
      });
    }

    const otp = String(crypto.randomInt(100000, 999999));
    otpChallenges.set(phone, {
      phone,
      otp,
      fullName,
      businessName,
      deviceType,
      machineId,
      expiresAtMs: Date.now() + 5 * 60_000,
      failedAttempts: 0,
    });

    const msg91Key = String(process.env.MSG91_AUTH_KEY || '').trim();
    const msg91TemplateId = String(process.env.MSG91_TEMPLATE_ID || '').trim();
    if (msg91Key && msg91TemplateId) {
      try {
        const resp = await fetch('https://control.msg91.com/api/v5/otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', authkey: msg91Key },
          body: JSON.stringify({
            template_id: msg91TemplateId,
            mobile: `91${phone}`,
            otp,
          }),
        });
        if (resp.ok) {
          return res.json({
            success: true,
            provider: 'MSG91',
            maskedPhone: `+91 ******${phone.slice(-4)}`,
            expiresInSeconds: 300,
          });
        }
      } catch {
        // fallback below
      }
    }

    const fast2smsKey = String(process.env.FAST2SMS_API_KEY || '').trim();
    if (fast2smsKey) {
      try {
        const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
          method: 'POST',
          headers: { authorization: fast2smsKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            route: 'otp',
            variables_values: otp,
            numbers: phone,
          }),
        });
        if (resp.ok) {
          return res.json({
            success: true,
            provider: 'FAST2SMS',
            maskedPhone: `+91 ******${phone.slice(-4)}`,
            expiresInSeconds: 300,
          });
        }
      } catch {
        // fallback below
      }
    }

    const callerToken = IS_PRODUCTION ? await verifyBearerToken(req) : null;
    const callerEmail = String(callerToken?.email || '').trim().toLowerCase();
    const isCallerSuperAdmin = Boolean(
      callerToken &&
        callerToken.email_verified === true &&
        callerEmail === 'shailendrabanwar@gmail.com'
    );
    const allowDemoOtp = !IS_PRODUCTION || isCallerSuperAdmin;

    if (!allowDemoOtp) {
      otpChallenges.delete(phone);
      return res.status(503).json({
        success: false,
        provider: 'DEMO_OTP',
        demoMode: false,
        maskedPhone: `+91 ******${phone.slice(-4)}`,
        error: 'SMS OTP delivery is currently unavailable. Please continue with Google Sign-In or try again later.',
      });
    }

    return res.json({
      success: true,
      provider: 'DEMO_OTP',
      demoMode: true,
      demoOtp: otp,
      maskedPhone: `+91 ******${phone.slice(-4)}`,
      expiresInSeconds: 300,
    });
  });

  app.post('/api/otp/verify', async (req: Request, res: Response) => {
    const fullName = String(req.body?.fullName || '').trim();
    const businessName = String(req.body?.businessName || '').trim();
    const phone = normalizeIndianMobile(req.body?.phone);
    const otp = String(req.body?.otp || '').replace(/\D+/g, '');
    const firebasePhoneIdToken = String(req.body?.firebasePhoneIdToken || '').trim();
    const deviceType = req.body?.deviceType === 'Mobile' ? 'Mobile' : 'Desktop';
    const machineId = String(req.body?.machineId || 'UNKNOWN').trim();

    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ success: false, error: 'Valid 10-digit Indian mobile number is required.' });
    }

    let provider: 'FIREBASE_PHONE_AUTH' | 'DEMO_OTP' = 'DEMO_OTP';
    if (firebasePhoneIdToken) {
      try {
        const decoded = await getFirebaseAdminAuth().verifyIdToken(firebasePhoneIdToken);
        const tokenPhone = normalizeIndianMobile(decoded.phone_number || '');
        if (tokenPhone && tokenPhone !== phone) {
          return res.status(400).json({ success: false, error: 'Verified phone token does not match entered mobile number.' });
        }
        provider = 'FIREBASE_PHONE_AUTH';
      } catch {
        return res.status(401).json({ success: false, error: 'Invalid Firebase Phone Auth token.' });
      }
    } else {
      const challenge = otpChallenges.get(phone);
      if (!challenge || Date.now() > challenge.expiresAtMs) {
        if (challenge) otpChallenges.delete(phone);
        return res.status(400).json({ success: false, error: 'OTP expired or not requested. Please resend OTP.' });
      }
      const expectedBuf = Buffer.from(challenge.otp, 'utf8');
      const providedBuf = Buffer.from(otp, 'utf8');
      const isMatch =
        expectedBuf.length === providedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, providedBuf);
      if (!isMatch) {
        challenge.failedAttempts = (challenge.failedAttempts || 0) + 1;
        if (challenge.failedAttempts >= OTP_MAX_VERIFY_ATTEMPTS) {
          otpChallenges.delete(phone);
          return res.status(429).json({
            success: false,
            error: 'Too many failed attempts. OTP has been invalidated. Please request a new OTP.',
          });
        }
        otpChallenges.set(phone, challenge);
        return res.status(400).json({
          success: false,
          error: `Incorrect 6-digit OTP entered. ${OTP_MAX_VERIFY_ATTEMPTS - challenge.failedAttempts} attempt(s) remaining.`,
        });
      }
      otpChallenges.delete(phone);
    }

    const nowMs = Date.now();
    const lead = {
      id: `lead_${nowMs}_${crypto.randomBytes(4).toString('hex')}`,
      fullName: fullName || 'Verified User',
      businessName: businessName || 'HisabVeda Business',
      phone,
      countryCode: '+91',
      deviceType,
      machineId,
      provider,
      source: 'App OTP Verification',
      verifiedAtMs: nowMs,
      verifiedAtIso: new Date(nowMs).toISOString(),
    };
    appendLeadRecord(lead);

    return res.json({
      success: true,
      lead,
      channelsNotified: ['server_archive'],
    });
  });

  app.post('/api/leads/website', (req: Request, res: Response) => {
    const body = req.body || {};
    const nowMs = Date.now();
    const phone = normalizeIndianMobile(body.mobile || body.phone);
    const lead = {
      id: String(body.id || `lead_dl_${nowMs}_${crypto.randomBytes(3).toString('hex')}`),
      fullName: String(body.fullName || body.name || '').trim(),
      businessName: String(body.businessName || body.fullName || '').trim(),
      name: String(body.name || body.fullName || '').trim(),
      phone,
      mobile: phone,
      email: String(body.email || '').trim(),
      businessType: String(body.businessType || 'Other').trim(),
      city: String(body.city || '').trim(),
      countryCode: '+91',
      deviceType: body.deviceType === 'Mobile' ? 'Mobile' : 'Desktop',
      machineId: String(body.machineId || 'UNKNOWN').trim(),
      provider: 'DEMO_OTP',
      source: String(body.source || 'Website Download').trim(),
      createdAt: String(body.createdAt || new Date(nowMs).toISOString()),
      verifiedAtMs: nowMs,
      verifiedAtIso: new Date(nowMs).toISOString(),
    };
    appendLeadRecord(lead);
    return res.json({ success: true, lead });
  });

  app.get('/api/admin/leads', async (req: Request, res: Response) => {
    const decoded = await verifyBearerToken(req);
    if (!isVerifiedSuperAdminToken(decoded)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Super Admin authentication required.' });
    }
    const leads = readJsonArrayFile(LEADS_ARCHIVE_FILE);
    return res.json({ success: true, leads });
  });

  // 10. New User Signup Alert
  app.post('/api/auth/signup-alert', async (req: Request, res: Response) => {
    const rawBody = req.body && typeof req.body === 'object' ? { ...req.body } : {};
    delete rawBody.webhookUrl;
    const webhookUrl = String(process.env.SIGNUP_ALERT_WEBHOOK_URL || '').trim();
    if (webhookUrl && /^https:\/\//i.test(webhookUrl)) {
      void fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'USER_SIGNUP_ALERT', ...rawBody }),
      }).catch(() => {});
    }
    return res.json({ success: true });
  });

  // 11. Remote Tax Rules & Circulars Engine
  app.get('/api/tax-rules', (_req: Request, res: Response) => {
    try {
      if (fs.existsSync(TAX_RULES_ARCHIVE_FILE)) {
        const saved = JSON.parse(fs.readFileSync(TAX_RULES_ARCHIVE_FILE, 'utf8'));
        return res.json({ success: true, config: { ...DEFAULT_TAX_RULES_CONFIG, ...saved } });
      }
    } catch {
      // fallback to default
    }
    return res.json({ success: true, config: DEFAULT_TAX_RULES_CONFIG });
  });

  app.post('/api/tax-rules', async (req: Request, res: Response) => {
    const decoded = await verifyBearerToken(req);
    if (!isVerifiedSuperAdminToken(decoded)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Super Admin authentication required.' });
    }
    const config = req.body?.config;
    if (!config || typeof config !== 'object') {
      return res.status(400).json({ success: false, error: 'Invalid tax rules config payload.' });
    }
    try {
      fs.writeFileSync(TAX_RULES_ARCHIVE_FILE, JSON.stringify(config, null, 2), 'utf8');
    } catch {
      // ignore read-only disk
    }
    return res.json({ success: true, config });
  });

  app.get('/api/tax-circulars', (_req: Request, res: Response) => {
    return res.json({ success: true, circulars: DEFAULT_TAX_CIRCULARS });
  });

  // 12. Local Wi-Fi / LAN Multi-PC & Mobile Live Snapshot
  app.get('/api/lan/info', (_req: Request, res: Response) => {
    const interfaces = getLanInterfaces();
    const primary = interfaces[0]?.url || null;
    res.json({
      port: PORT,
      pairCode: activeLanPairCode,
      hasSnapshot: Boolean(activeLanSnapshot),
      lastSyncedAt: activeLanSnapshotUpdatedAt,
      snapshotUpdatedAt: activeLanSnapshotUpdatedAt,
      recommendedLanUrl: primary,
      primaryLanUrl: primary,
      interfaces,
    });
  });

  app.get('/api/lan/snapshot', (req: Request, res: Response) => {
    const code = String(req.headers['x-lan-code'] || req.query.code || '')
      .trim()
      .toUpperCase();
    if (!code || code !== activeLanPairCode) {
      return res.status(401).json({ error: 'Invalid or expired LAN pairing code.' });
    }
    return res.json({
      success: true,
      waiting: !activeLanSnapshot,
      snapshot: activeLanSnapshot,
      updatedAt: activeLanSnapshotUpdatedAt,
    });
  });

  app.post('/api/lan/snapshot', (req: Request, res: Response) => {
    const code = String(req.headers['x-lan-code'] || req.body?.pairCode || req.body?.code || '')
      .trim()
      .toUpperCase();
    if (!code || code !== activeLanPairCode) {
      return res.status(401).json({ error: 'Invalid LAN pairing code.' });
    }
    if (!req.body?.snapshot || typeof req.body.snapshot !== 'object') {
      return res.status(400).json({ error: 'Snapshot payload is required.' });
    }
    activeLanSnapshot = req.body.snapshot;
    activeLanSnapshotUpdatedAt = new Date().toISOString();
    return res.json({
      success: true,
      updatedAt: activeLanSnapshotUpdatedAt,
    });
  });

  // Reject unmatched /api/* routes with clean JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // JSON error handler for CORS rejections, oversized, or malformed request bodies
  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (err && err.message === 'Not allowed by CORS') {
      return res.status(403).json({
        success: false,
        errorCode: 'CORS_FORBIDDEN',
        error: 'Not allowed by CORS',
      });
    }
    if (err && (err.type === 'entity.too.large' || err.status === 413)) {
      return res.status(413).json({
        success: false,
        errorCode: 'PAYLOAD_TOO_LARGE',
        error: 'File Too Large: Uploaded invoice exceeds the 50MB request limit. Compress the file or upload clearer JPG images.',
      });
    }
    if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
      return res.status(400).json({
        success: false,
        errorCode: 'INVALID_REQUEST',
        error: 'Malformed JSON request body.',
      });
    }
    return next(err);
  });

  return app;
}

async function startServer() {
  const app = buildApp();

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API endpoint not found.' });
      }
      if (fs.existsSync(indexHtmlPath)) {
        return res.sendFile(indexHtmlPath);
      }
      return res.status(404).send('Application build not found.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HisabVeda ERP server running on http://0.0.0.0:${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
