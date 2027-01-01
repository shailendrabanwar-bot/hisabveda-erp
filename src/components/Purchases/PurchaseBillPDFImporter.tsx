import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { UploadCloud, FileText, Sparkles, CheckCircle2, AlertCircle, X, Loader2, Building2, PackageCheck, Plus, Trash2, ArrowLeft, RefreshCw, ShieldAlert, ShieldCheck, Lock, Download, Clock, Info, Eye, EyeOff, Layers, Zap, FileSpreadsheet, Image as ImageIcon } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AppData, PartyMaster, ItemMaster, InvoiceItem, UserRole, TempScanVaultRecord } from '../../types';
import { INDIAN_STATE_CODES } from '../../utils/gstin';
import {
  getFinancialYearRange,
  isDateInFinancialYear,
  isOptionalGstinValid,
  normalizeDateISO
} from '../../utils/fiscalYear';
import { DEFAULT_LIVE_BACKEND_URL, resolveApiUrl } from '../../utils/apiBase';
import { sanitizeUserErrorMessage } from '../../utils/errorSanitizer';
import { normalizeUserRole } from '../../utils/rbac';
import { auth } from '../../lib/firebase';
import {
  extractSupplierAndBuyerFromInvoiceText,
  isInvalidSupplierName,
  isPreviewAllowedAccount,
  normalizeGstinValue,
  PurchaseBuyerVerificationResult,
  verifyPurchaseInvoiceBuyer
} from '../../utils/purchaseBuyerVerification';
import {
  TEMP_SCAN_AUTO_DELETE_WARNING,
  TEMP_SCAN_AUTO_DELETE_WARNING_HI,
  storeTempScanFile,
  deleteTempScanById,
  purgeTempScansBySource,
  downloadTempScanCopy,
  formatRemainingTimeShort,
} from '../../utils/tempScanVault';

// Configure PDF.js worker reliably for Vite and offline/online environments (matches BankStatementImportUtility)
if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;
}

export interface ImportedBillPayload {
  partyId: string;
  supplierInvoiceNo: string;
  date: string;
  dueDate: string;
  items: InvoiceItem[];
  roundOff?: number;
  notes: string;
  createdVendorName?: string;
  createdItemsCount?: number;
  newParty?: PartyMaster;
  newItems?: ItemMaster[];
  partyName?: string;
  partyGstin?: string;
  isInterState?: boolean;
  subtotal?: number;
  totalTax?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  grandTotal?: number;
}

interface PurchaseBillPDFImporterProps {
  data: AppData;
  isHindi: boolean;
  mode?: 'PURCHASE' | 'SALES';
  allowBatchAndRapidGrid?: boolean;
  activeUserRole?: UserRole;
  allowAiScanner?: boolean;
  aiScannerLockReason?: 'NONE' | 'PLAN_UPGRADE' | 'AMC_EXPIRED' | 'TRIAL_EXPIRED';
  onUpgradePlan?: () => void;
  onScanVaultUpdated?: () => void;
  onRecordAuditLog?: (action: string, details: string) => void;
  onAddParty: (party: PartyMaster) => void;
  onAddItem: (item: ItemMaster) => void;
  onImportComplete: (importedBill: ImportedBillPayload) => void;
  onBatchImportComplete?: (importedBills: ImportedBillPayload[]) => Promise<void> | void;
  onClose: () => void;
}

export interface ReviewItem {
  id: string;
  itemName: string;
  hsnSacCode: string;
  quantity: number;
  unit: string;
  rate: number;
  discountPercent: number;
  taxRate: number;
}

export interface ReviewAdditionalCharge {
  id: string;
  description: string;
  amount: number;
  gstPercent: number;
}

export interface ReviewBillData {
  supplierName: string;
  supplierGstin: string;
  supplierAddress: string;
  buyerName: string;
  buyerGstin: string;
  supplierInvoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  items: ReviewItem[];
  additionalCharges: ReviewAdditionalCharge[];
  roundOff: number;
  notes: string;
  detectedTaxable?: number;
  detectedGstPercent?: number;
  detectedGrandTotal?: number;
}

export interface BatchQueuedBill {
  id: string;
  fileName: string;
  isPdf: boolean;
  previewUrl?: string;
  status: 'QUEUED' | 'SCANNING' | 'READY' | 'NEEDS_REVIEW';
  parseSource: 'LOCAL_PDF' | 'LOCAL_OCR' | 'AI_VISION' | 'MANUAL_FALLBACK';
  invoiceNo: string;
  date: string;
  partyName: string;
  gstin: string;
  taxableAmount: number;
  gstPercent: number;
  roundOff: number;
  notes: string;
  detailedReview?: ReviewBillData;
  detailedSignature?: string;
  ocrRawText?: string;
  statusHint?: string;
}

export interface RapidGridRow {
  id: string;
  date: string;
  billNo: string;
  partyName: string;
  gstin: string;
  taxableAmount: string;
  gstPercent: number;
}

const MAX_BATCH_FILES = 25;

const VALID_GST_SLABS = [0, 5, 12, 18, 28] as const;

export function sanitizeGstRate(rawRate: unknown, defaultRate = 18): number {
  const cleaned = typeof rawRate === 'string' ? rawRate.replace(/[%\s]/g, '').trim() : rawRate;
  if (cleaned === '' || cleaned === null || cleaned === undefined) return defaultRate;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 28) {
    return defaultRate;
  }
  let closest: number = VALID_GST_SLABS[0];
  let minDiff = Math.abs(num - closest);
  for (const slab of VALID_GST_SLABS) {
    const diff = Math.abs(num - slab);
    if (diff < minDiff || (diff === minDiff && slab > closest)) {
      closest = slab;
      minDiff = diff;
    }
  }
  return closest;
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12'
};

function isValidCalendarDateParts(year: number, month: number, day: number): boolean {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= 1990 &&
    year <= 2099 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= 31
  );
}

function parseFlexibleInvoiceDate(rawDate?: string): string {
  if (!rawDate) return '';
  const clean = String(rawDate).trim();
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return isValidCalendarDateParts(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3])) ? clean : '';
  }

  // DD-MMM-YY or DD-MMM-YYYY (e.g. 15-Dec-26, 15 Dec 2026, 15/Dec/26)
  const dMonY = clean.match(/(?:^|[^A-Za-z0-9\/\-])(\d{1,2})[\/\-\.\s]+([A-Za-z]{3,9})[\/\-\.\s]+(\d{2,4})(?:$|[^A-Za-z0-9\/\-])/);
  if (dMonY) {
    const dayNum = Number(dMonY[1]);
    const mon = MONTH_NAME_MAP[dMonY[2].toLowerCase()];
    let year = dMonY[3];
    if (year.length === 2) year = `20${year}`;
    const yearNum = Number(year);
    if (mon && year.length === 4 && isValidCalendarDateParts(yearNum, Number(mon), dayNum)) {
      return `${year}-${mon}-${String(dayNum).padStart(2, '0')}`;
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const ymd = clean.match(/(?:^|[^A-Za-z0-9\/\-])(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})(?:$|[^A-Za-z0-9\/\-])/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (isValidCalendarDateParts(y, m, d)) {
      return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
    }
  }

  // DD-MM-YYYY or DD-MM-YY
  const dmy = clean.match(/(?:^|[^A-Za-z0-9\/\-])(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})(?:$|[^A-Za-z0-9\/\-])/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    let year = dmy[3];
    if (year.length === 2) year = `20${year}`;
    const y = Number(year);
    if (year.length === 4 && isValidCalendarDateParts(y, m, d)) {
      return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return '';
  }

  const normalized = normalizeDateISO(clean);
  const normMatch = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (normMatch && isValidCalendarDateParts(Number(normMatch[1]), Number(normMatch[2]), Number(normMatch[3]))) {
    return normalized;
  }
  return '';
}

function isInvalidInvoiceNoToken(token: string, supplierName: string): boolean {
  const clean = (token || '').trim();
  if (!clean || clean.length < 2) return true;
  if (/^(?:irn|ack|acknowledg(?:e)?ment|e-?way|eway|bill|no|num|number|date|dated|gstin|uin|pan|cin|state|code|ref|reference|order|buyer|seller|supplier|vendor|delivery|note|terms|mode|dispatch|destination|sl|s\.no|hsn|sac|particulars|qty|quantity|rate|per|amount|tax|total|igst|cgst|sgst|page|original|duplicate|triplicate|invoice|for|of|the|and|nil|na|n\/a)$/i.test(clean)) {
    return true;
  }
  if (/^(?:vendor|supplier|traders|company|limited|pvt|ltd|enterprises|corporation|india)$/i.test(clean)) {
    return true;
  }
  // Reject address prefixes (e.g. "H.O.:6/334/7,NAVEEN", "B.O.:", "Plot", "Sector", "Shop") and comma-joined address fragments
  if (clean.includes(',')) return true;
  if (/^(?:H\.?O\.?|B\.?O\.?|R\.?O\.?|C\/O|S\/O|W\/O|P\.?O\.?|REGD|HEAD|BRANCH|PLOT|SHOP|FLAT|ROOM|BLOCK|BLK|SECTOR|SEC|FLOOR|GALI|ROAD|RD|MARG|NEAR|OPP|DIST|PIN|TEL|PH|MOB|FAX|EMAIL|WWW|HTTP)/i.test(clean)) {
    return true;
  }
  if (supplierName && clean.toLowerCase() === supplierName.toLowerCase()) return true;
  // Reject 24+ char hex IRN hashes & 15-char GSTINs & pure date strings
  if (/^[0-9a-f]{24,}$/i.test(clean)) return true;
  if (/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}$/i.test(clean)) return true;
  if (/^\d{1,2}[\/\-\.](?:[A-Za-z]{3,9}|\d{1,2})[\/\-\.]\d{2,4}$/i.test(clean)) return true;
  // Real invoice numbers contain at least one digit
  if (!/\d/.test(clean)) return true;
  return false;
}

const LIVE_RENDER_BACKEND_URL = DEFAULT_LIVE_BACKEND_URL || 'https://hisabveda-api.onrender.com';

export function resolvePurchaseParseEndpoint(): string {
  const configured = resolveApiUrl('/api/parse-purchase-bill').replace(
    /\/api\/parse-invoice(?=\?|$)/,
    '/api/parse-purchase-bill'
  );
  const isElectronOrCapacitorOrStaticHost =
    typeof window !== 'undefined' &&
    (() => {
      const proto = String(window.location?.protocol || '').toLowerCase();
      const host = String(window.location?.hostname || '').toLowerCase();
      const port = String(window.location?.port || '');
      const ua = String(navigator?.userAgent || '');
      const winAny = window as any;
      const isElectron =
        proto === 'file:' ||
        proto === 'app:' ||
        Boolean(winAny.hisabvedaDesktop || winAny.electronAPI || winAny.process?.versions?.electron) ||
        /Electron/i.test(ua);
      const isCapacitor =
        proto === 'capacitor:' ||
        Boolean(winAny.Capacitor?.isNativePlatform?.() || winAny.Capacitor) ||
        (host === 'localhost' && !port && /Android|iPhone|iPad|Mobile/i.test(ua));
      const isStaticFirebaseHosting =
        host === 'hisabveda.com' ||
        host.endsWith('.hisabveda.com') ||
        host === 'hisabveda.in' ||
        host.endsWith('.hisabveda.in') ||
        host.endsWith('.web.app') ||
        host.endsWith('.firebaseapp.com');
      return isElectron || isCapacitor || isStaticFirebaseHosting;
    })();

  if (isElectronOrCapacitorOrStaticHost || !/^https?:\/\//i.test(configured)) {
    return `${LIVE_RENDER_BACKEND_URL}/api/parse-purchase-bill`;
  }
  return configured;
}

// Auto-detect IGST (inter-state) vs CGST+SGST (intra-state) from 2-digit GST state codes
export function detectPurchaseGstSupplyType(
  supplierGstin: string,
  buyerGstin: string,
  activeCompanyGstin: string = ''
): { isInterState: boolean; supplierStateCode: string; buyerStateCode: string; label: string } {
  const supClean = String(supplierGstin || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const buyClean = String(buyerGstin || activeCompanyGstin || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const supState = /^\d{2}/.test(supClean) ? supClean.slice(0, 2) : '';
  const buyState = /^\d{2}/.test(buyClean) ? buyClean.slice(0, 2) : '';
  if (supState && buyState) {
    const isInterState = supState !== buyState;
    return {
      isInterState,
      supplierStateCode: supState,
      buyerStateCode: buyState,
      label: isInterState ? `IGST (${supState} → ${buyState})` : `CGST + SGST (${supState} → ${buyState})`,
    };
  }
  return {
    isInterState: false,
    supplierStateCode: supState,
    buyerStateCode: buyState,
    label: 'CGST + SGST',
  };
}

interface ScanDiagnosticError {
  code: string;
  label: string;
  labelHi: string;
  message: string;
  status?: number;
  retryable: boolean;
}

function classifyScanFailure(params: {
  code?: string;
  status?: number;
  rawMessage?: string;
  isOffline?: boolean;
  isTimeout?: boolean;
  endpoint?: string;
  isHindi: boolean;
}): ScanDiagnosticError {
  const code = String(params.code || '').toUpperCase();
  const msg = String(params.rawMessage || '').trim();
  const lower = msg.toLowerCase();
  const status = Number(params.status || 0);

  if (params.isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return {
      code: 'OFFLINE',
      label: 'Network / Offline',
      labelHi: 'नेटवर्क / ऑफ़लाइन',
      message: params.isHindi
        ? 'इंटरनेट कनेक्शन उपलब्ध नहीं है। AI बिल स्कैनिंग के लिए इंटरनेट से जुड़ें या मैन्युअल परचेज एंट्री जारी रखें।'
        : 'No internet connection detected. Connect to the internet for AI bill scanning or continue manually.',
      retryable: true,
    };
  }
  if (params.isTimeout) {
    return {
      code: 'TIMEOUT',
      label: 'Request Timeout',
      labelHi: 'अनुरोध टाइमआउट',
      message: params.isHindi
        ? 'AI स्कैनर सर्वर ने 60 सेकंड में जवाब नहीं दिया। कृपया पुनः स्कैन करें या मैन्युअल परचेज एंट्री जारी रखें।'
        : 'AI scanner server timed out after 60 seconds. Please retry scan or continue with manual purchase entry.',
      retryable: true,
    };
  }
  if (code === 'API_KEY_MISSING' || /api key missing|gemini_api_key is not configured/i.test(msg)) {
    return {
      code: 'API_KEY_MISSING',
      label: 'API Key Missing',
      labelHi: 'API कुंजी उपलब्ध नहीं',
      message: params.isHindi
        ? 'सर्वर पर AI स्कैनर API कुंजी सेट नहीं है। वेब/क्लाउड सेटिंग्स (Settings > Secrets) में कुंजी जाँचें या मैन्युअल एंट्री जारी रखें।'
        : msg || 'API Key Missing: The server AI key is not configured. Check Settings > Secrets or continue manually.',
      status: status || 500,
      retryable: false,
    };
  }
  if (code === 'API_KEY_INVALID' || status === 401 || status === 403 || /api_key_invalid|permission_denied|unauthorized/i.test(lower)) {
    return {
      code: 'API_KEY_INVALID',
      label: 'API Key / Auth Error',
      labelHi: 'API कुंजी / अनुमति त्रुटि',
      message: msg || `API Key or permission rejected by server (HTTP ${status || 403}). Verify Settings > Secrets or continue manually.`,
      status: status || 403,
      retryable: false,
    };
  }
  if (code === 'QUOTA_EXCEEDED' || status === 429 || /quota|resource_exhausted|rate limit/i.test(lower)) {
    return {
      code: 'QUOTA_EXCEEDED',
      label: 'Quota Exceeded',
      labelHi: 'कोटा समाप्त (HTTP 429)',
      message: msg || 'API quota or rate limit reached (HTTP 429). Wait a moment and retry, or continue manually.',
      status: 429,
      retryable: true,
    };
  }
  if (code === 'MODEL_ERROR' || /model.*not found|not_found|unsupported model/i.test(lower)) {
    return {
      code: 'MODEL_ERROR',
      label: 'Model Error',
      labelHi: 'AI मॉडल त्रुटि',
      message: msg || 'AI vision model returned an error or is unavailable on the server. Continue manually or retry later.',
      status: status || 502,
      retryable: false,
    };
  }
  if (code === 'PAYLOAD_TOO_LARGE' || status === 413 || /payload too large|entity too large/i.test(lower)) {
    return {
      code: 'PAYLOAD_TOO_LARGE',
      label: 'File Too Large',
      labelHi: 'फ़ाइल बहुत बड़ी है',
      message: msg || 'Uploaded invoice is too large (HTTP 413). Compress the PDF/image or continue manually.',
      status: 413,
      retryable: false,
    };
  }
  if (code === 'INVALID_RESPONSE' || /malformed json|invalid response|empty response|unexpected token/i.test(lower)) {
    return {
      code: 'INVALID_RESPONSE',
      label: 'Invalid Response',
      labelHi: 'अमान्य सर्वर प्रतिक्रिया',
      message: msg || 'The scanner returned an unreadable response. Try a clearer image/PDF or continue manually.',
      status: status || 502,
      retryable: true,
    };
  }
  if (status === 404) {
    return {
      code: 'ENDPOINT_NOT_FOUND',
      label: 'Scanner Service Unavailable',
      labelHi: 'स्कैनर एंडपॉइंट उपलब्ध नहीं',
      message: msg || 'AI scanner endpoint was not found (HTTP 404). Please retry or continue with manual entry.',
      status: 404,
      retryable: true,
    };
  }
  if (
    code === 'NETWORK_ERROR' ||
    /failed to fetch|networkerror|load failed|err_connection|econnrefused|enotfound/i.test(lower)
  ) {
    const endpointHint = params.endpoint ? ` (${params.endpoint.replace(/^https?:\/\//i, '').split('/')[0]})` : '';
    return {
      code: 'NETWORK_ERROR',
      label: 'Network / Connection Error',
      labelHi: 'नेटवर्क / कनेक्शन त्रुटि',
      message: params.isHindi
        ? `AI स्कैनर सर्वर${endpointHint} से संपर्क नहीं हो सका। इंटरनेट, फ़ायरवॉल या सर्वर स्थिति जाँचें या मैन्युअल एंट्री जारी रखें।`
        : `Unable to reach the AI scanner server${endpointHint}. Check your internet/firewall or continue with manual purchase entry.`,
      retryable: true,
    };
  }
  if (code === 'EMPTY_EXTRACTION') {
    return {
      code: 'EMPTY_EXTRACTION',
      label: 'No Line Items Found',
      labelHi: 'कोई आइटम नहीं मिला',
      message: params.isHindi
        ? 'स्कैन पूरा हुआ, लेकिन इस बिल से कोई मान्य आइटम लाइन नहीं पढ़ी जा सकी (0 आइटम)। साफ़ फोटो/PDF से पुनः प्रयास करें या मैन्युअल एंट्री करें।'
        : 'Scan completed, but 0 valid line items were detected on this invoice. Try a clearer photo/PDF or continue manually.',
      retryable: true,
    };
  }
  return {
    code: code || 'SERVER_ERROR',
    label: status ? `Server Error (HTTP ${status})` : 'Extraction Error',
    labelHi: status ? `सर्वर त्रुटि (HTTP ${status})` : 'एक्सट्रैक्शन त्रुटि',
    message: msg || (params.isHindi ? 'बिल स्कैन नहीं हो सका। कृपया पुनः प्रयास करें या मैन्युअल एंट्री करें।' : 'Unable to parse purchase bill. Please retry or continue manually.'),
    status: status || undefined,
    retryable: true,
  };
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return window.btoa(binary);
}

async function compressImageDataUrlIfLarge(
  file: File,
  fallbackBase64: string,
  fallbackMime: string
): Promise<{ base64: string; mimeType: string; dataUrl: string }> {
  const defaultResult = {
    base64: fallbackBase64,
    mimeType: fallbackMime,
    dataUrl: `data:${fallbackMime};base64,${fallbackBase64}`,
  };
  if (typeof document === 'undefined' || file.size <= 2.2 * 1024 * 1024) {
    return defaultResult;
  }
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = (e) => reject(e);
        el.src = objectUrl;
      });
      const maxDim = 2200;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return defaultResult;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const compressedUrl = canvas.toDataURL('image/jpeg', 0.88);
      const commaIdx = compressedUrl.indexOf(',');
      if (commaIdx < 0) return defaultResult;
      const compressedBase64 = compressedUrl.slice(commaIdx + 1);
      if (compressedBase64.length < fallbackBase64.length) {
        return { base64: compressedBase64, mimeType: 'image/jpeg', dataUrl: compressedUrl };
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // keep original image if canvas compression is unavailable
  }
  return defaultResult;
}

function extractPdfPageTextWithLines(items: any[]): string {
  const tokens: Array<{ str: string; x: number; y: number }> = [];
  let hasCoords = true;

  for (const it of items || []) {
    const str = String(it?.str || '');
    if (!str.trim()) continue;
    if (Array.isArray(it?.transform) && it.transform.length >= 6) {
      tokens.push({
        str: str.trim(),
        x: Number(it.transform[4]) || 0,
        y: Number(it.transform[5]) || 0,
      });
    } else {
      hasCoords = false;
      break;
    }
  }

  if (hasCoords && tokens.length > 0) {
    // Sort top-to-bottom (higher PDF Y first), then group into horizontal table rows
    tokens.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: Array<{ y: number; items: Array<{ str: string; x: number; y: number }> }> = [];
    for (const tok of tokens) {
      const existingRow = rows.find((r) => Math.abs(r.y - tok.y) <= 3.0);
      if (existingRow) {
        existingRow.items.push(tok);
      } else {
        rows.push({ y: tok.y, items: [tok] });
      }
    }
    return rows
      .map((row) => {
        row.items.sort((a, b) => a.x - b.x);
        return row.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
      })
      .filter(Boolean)
      .join('\n');
  }

  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;
  for (const it of items || []) {
    const str = String(it?.str || '');
    const y = Array.isArray(it?.transform) ? Number(it.transform[5]) : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 3.0) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = str;
    } else {
      currentLine = currentLine ? `${currentLine} ${str}` : str;
    }
    if (it?.hasEOL && currentLine.trim()) {
      lines.push(currentLine.trim());
      currentLine = '';
      lastY = null;
    } else if (y !== null) {
      lastY = y;
    }
  }
  if (currentLine.trim()) lines.push(currentLine.trim());
  return lines.join('\n');
}

// Normalize common Tesseract OCR artifacts on Indian GST tax invoices while preserving table column alignment
export function normalizeOcrInvoiceText(rawOcrText: string): string {
  if (!rawOcrText) return '';
  let text = rawOcrText
    .replace(/\r\n/g, '\n')
    // Replace vertical table border pipes/brackets often emitted by Tesseract with spaces
    .replace(/[|¦│┃]/g, ' ')
    // Normalize repeated decorative table divider lines
    .replace(/^[\s_\-=~*·.]{4,}$/gm, '')
    // Common OCR misreads for rupee symbol and labels
    .replace(/[€¥£](?=\s*[\d,]{2,})/g, '₹')
    .replace(/\bGST[1lI]N\b/gi, 'GSTIN')
    .replace(/\bT[aA][xX]\s*[1lI]NV(?:O[1lI]CE)?\b/gi, 'Tax Invoice')
    .replace(/\b[1l]NV(?:O[1lI]CE)?\b/gi, (m) => (m.length <= 3 ? 'INV' : 'INVOICE'))
    .replace(/\bN0S\b/g, 'NOS')
    .replace(/\bPC5\b/g, 'PCS')
    .replace(/\bK6\b/g, 'KG');

  // Fix common O->0 / I,l->1 swaps inside labeled 15-character Indian GSTIN tokens
  text = text.replace(
    /(GSTIN\s*(?:\/\s*UIN)?\s*[:.\-]?\s*)([0-9A-Za-z]{15})\b/gi,
    (_full, prefix: string, rawCode: string) => {
      const upper = rawCode.toUpperCase();
      // GSTIN structure: DD LLLLL DDDD L D Z D (positions 0,1,7,8,9,10,12,14 are digits/alnum)
      const chars = upper.split('');
      const toDigitPos = [0, 1, 7, 8, 9, 10];
      for (const idx of toDigitPos) {
        if (chars[idx] === 'O' || chars[idx] === 'Q' || chars[idx] === 'D') chars[idx] = '0';
        else if (chars[idx] === 'I' || chars[idx] === 'L') chars[idx] = '1';
        else if (chars[idx] === 'S') chars[idx] = '5';
        else if (chars[idx] === 'Z') chars[idx] = '2';
      }
      return `${prefix}${chars.join('')}`;
    }
  );

  // Trim trailing spaces per line while preserving internal column spacing
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, '').trimStart())
    .filter((line) => line.length > 0)
    .join('\n');
}

// Preprocess a bill image/page for crisp Tesseract OCR on compressed WhatsApp photos & scanned PDFs:
// 2.5x upscale (capped for memory safety) -> grayscale -> 3x3 sharpening -> adaptive high-contrast thresholding
export function applyGrayscaleSharpenThreshold(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const total = width * height;
  const gray = new Uint8Array(total);

  // 1. Luminance grayscale conversion
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    gray[i] = Math.min(255, Math.max(0, Math.round(rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114)));
  }

  // 2. 3x3 sharpening kernel ([0,-1,0,-1,5,-1,0,-1,0]) to sharpen compressed JPEG edges & thin decimals
  const sharp = new Uint8Array(total);
  sharp.set(gray);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const v =
        gray[idx] * 5 -
        gray[idx - 1] -
        gray[idx + 1] -
        gray[idx - width] -
        gray[idx + width];
      sharp[idx] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }

  // 3. Fast O(W*H) integral-image adaptive thresholding (handles uneven shadows/creases on WhatsApp photos)
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const sharpRow = y * width;
    const prevIntRow = y * stride;
    const curIntRow = (y + 1) * stride;
    for (let x = 0; x < width; x++) {
      rowSum += sharp[sharpRow + x];
      integral[curIntRow + x + 1] = integral[prevIntRow + x + 1] + rowSum;
    }
  }

  const radius = Math.max(10, Math.min(28, Math.round(Math.min(width, height) / 48)));
  const bias = 13; // pixels darker than local mean - bias snap to crisp black ink
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    const intY0 = y0 * stride;
    const intY1 = (y1 + 1) * stride;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[intY1 + x1 + 1] -
        integral[intY0 + x1 + 1] -
        integral[intY1 + x0] +
        integral[intY0 + x0];
      const mean = sum / count;
      const val = sharp[row + x];
      // High-contrast threshold: sharp black text on clean white background with soft anti-alias guard
      let outVal: number;
      if (val < mean - bias) {
        outVal = 0;
      } else if (val > mean - bias * 0.35) {
        outVal = 255;
      } else {
        // Gentle transition prevents jagged glyph breaks on small HSN/GSTIN digits
        outVal = Math.round(((val - (mean - bias)) / (bias * 0.65)) * 255);
      }
      const p = (row + x) * 4;
      out[p] = outVal;
      out[p + 1] = outVal;
      out[p + 2] = outVal;
      out[p + 3] = 255;
    }
  }
  return out;
}

// Soft grayscale + 3x3 sharpening + percentile autocontrast (preferred by Tesseract 5 LSTM on WhatsApp JPEG photos)
function applyGrayscaleSharpenSoft(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8ClampedArray {
  const total = width * height;
  const gray = new Uint8Array(total);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const g = Math.min(255, Math.max(0, Math.round(rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114)));
    gray[i] = g;
    hist[g]++;
  }

  // Percentile stretch (2% low, 96% high) so white paper brightens and dark ink deepens without breaking thin strokes
  let low = 0;
  let high = 255;
  let acc = 0;
  const lowCut = Math.floor(total * 0.02);
  const highCut = Math.floor(total * 0.96);
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= lowCut) {
      low = i;
      break;
    }
  }
  acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= highCut) {
      high = Math.max(low + 40, i);
      break;
    }
  }
  const span = Math.max(1, high - low);
  const stretched = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const v = Math.round(((gray[i] - low) / span) * 255);
    stretched[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }

  // Mild unsharp kernel ([0,-0.5,0,-0.5,3,-0.5,0,-0.5,0]) keeps small 1.00 / 84241000 glyphs sharp
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      let v = stretched[idx];
      if (y > 0 && y < height - 1 && x > 0 && x < width - 1) {
        v = Math.round(
          stretched[idx] * 3 -
            (stretched[idx - 1] + stretched[idx + 1] + stretched[idx - width] + stretched[idx + width]) * 0.5
        );
      }
      const c = v < 0 ? 0 : v > 255 ? 255 : v;
      const p = idx * 4;
      out[p] = c;
      out[p + 1] = c;
      out[p + 2] = c;
      out[p + 3] = 255;
    }
  }
  return out;
}

async function preprocessImageForOcr(
  dataUrl: string,
  mode: 'grayscale' | 'threshold' = 'grayscale'
): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return dataUrl;
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width || 1200;
        const srcH = img.naturalHeight || img.height || 1600;
        // Upscale compressed WhatsApp photos & scans by 2.5x, capped to avoid excessive canvas memory
        const maxDimCap = 3000;
        const scale = Math.max(1, Math.min(2.5, maxDimCap / Math.max(srcW, srcH)));
        const w = Math.max(1, Math.round(srcW * scale));
        const h = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);

        try {
          const imgData = ctx.getImageData(0, 0, w, h);
          const processed =
            mode === 'threshold'
              ? applyGrayscaleSharpenThreshold(imgData.data, w, h)
              : applyGrayscaleSharpenSoft(imgData.data, w, h);
          imgData.data.set(processed);
          ctx.putImageData(imgData, 0, 0);
        } catch {
          ctx.filter = mode === 'threshold' ? 'grayscale(1) contrast(1.8) brightness(1.05)' : 'grayscale(1) contrast(1.35) brightness(1.05)';
          ctx.drawImage(img, 0, 0, w, h);
        }

        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// 100% offline browser/desktop OCR via tesseract.js (lazy-loaded; dual-pass grayscale + threshold; zero Gemini quota required)
async function runLocalOfflineOcr(
  images: string[],
  onProgress?: (pageIdx: number, totalPages: number, pct: number, mode?: string) => void,
  mode: 'grayscale' | 'threshold' = 'grayscale'
): Promise<{ text: string; ok: boolean; error?: string }> {
  const usable = images.filter((u) => typeof u === 'string' && u.startsWith('data:image/')).slice(0, 4);
  if (usable.length === 0) {
    return { text: '', ok: false, error: 'No image pages available for offline OCR.' };
  }
  let worker: any = null;
  let activePageIdx = 0;
  try {
    const tesseractMod = await import('tesseract.js');
    const createWorker =
      tesseractMod.createWorker || (tesseractMod as any).default?.createWorker;
    if (typeof createWorker !== 'function') {
      return { text: '', ok: false, error: 'Offline OCR worker unavailable in this environment.' };
    }
    worker = await createWorker('eng', 1, {
      logger: (msg: any) => {
        if (msg?.status === 'recognizing text' && typeof msg.progress === 'number') {
          onProgress?.(activePageIdx, usable.length, Math.round(msg.progress * 100), mode);
        }
      }
    });
    if (typeof worker.setParameters === 'function') {
      try {
        await worker.setParameters({
          preserve_interword_spaces: '1',
        });
      } catch {
        // Optional parameter; ignore if unsupported by worker build
      }
    }
    const pageTexts: string[] = [];
    for (let i = 0; i < usable.length; i++) {
      activePageIdx = i;
      onProgress?.(i, usable.length, 0, mode);
      const prepared = await preprocessImageForOcr(usable[i], mode);
      const result = await worker.recognize(prepared);
      const raw = String(result?.data?.text || '').trim();
      if (raw) pageTexts.push(normalizeOcrInvoiceText(raw));
    }
    return { text: pageTexts.join('\n'), ok: true };
  } catch (err: any) {
    return {
      text: '',
      ok: false,
      error: err?.message || 'Offline OCR could not initialize (first run needs cached English language pack).'
    };
  } finally {
    if (worker && typeof worker.terminate === 'function') {
      try {
        await worker.terminate();
      } catch {
        // ignore termination error
      }
    }
  }
}

// Local smart regex fallback parser for multi-page PDF text (Tally / e-Invoice / GST Invoice aware; never creates dummy items)
export function parseInvoiceTextLocally(pdfText: string, _fileName: string): ReviewBillData {
  const entities = extractSupplierAndBuyerFromInvoiceText(pdfText);
  let supplierName = (entities.supplierName || '').replace(/\b(\w+)\s+\1\b/gi, '$1').trim();
  const supplierGstin = entities.supplierGstin || '';

  // Clean noisy address-line supplier names (e.g. "Centre Point Building, Jinsi SYSTEM SYSTEM")
  const addressNoiseRegex = /\b(?:building|chamber|complex|floor|market|jinsi|colony|nagar|road|street|lane|marg|plot|shop\s*no|sector|block|near|opp|pin|bhopal|indore|mumbai|delhi)\b/i;
  if (!supplierName || addressNoiseRegex.test(supplierName) || supplierName.includes(',')) {
    const topLines = pdfText
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 18);
    const businessKeyword = /\b(?:sales|service|services|agency|agencies|enterprises|traders|trading|store|stores|systems?|solutions?|industries|hardware|medical|pharma|company|pvt|ltd|llp|motors|electronics|corporation|distributors?|suppliers?)\b/i;
    const betterName = topLines.find(
      (l) =>
        l.length >= 4 &&
        l.length <= 55 &&
        businessKeyword.test(l) &&
        !addressNoiseRegex.test(l) &&
        !/\b(?:tax\s*invoice|original\s*for|recipient|bill\s*to|ship\s*to|buyer|consignee|gstin|phone|email|place\s*of\s*supply|invoice\s*no)\b/i.test(l) &&
        !l.includes('@')
    );
    if (betterName) {
      supplierName = betterName.replace(/\b(\w+)\s+\1\b/gi, '$1').trim();
    }
  }

  // Strip IRN hash & Ack No. blocks before searching for Invoice No.
  const sanitizedHeaderText = pdfText
    .replace(/\bIRN\s*[:.\-]?\s*[0-9A-Za-z]{16,}/gi, ' ')
    .replace(/\bAck\.?\s*No\.?\s*[:.\-]?\s*\d{6,}/gi, ' ');

  const headerLines = sanitizedHeaderText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 60);

  // 1. Invoice Number (Supports same-line & two-line headers; never pick IRN/ACK/e-Way/Dated/vendor name)
  let supplierInvoiceNo = '';
  const pickBestInvoiceTokenFromText = (segment: string): string => {
    const cleanedSeg = String(segment || '')
      .replace(/\b(?:e-?way\s*bill\s*no\.?|dated?|date|buyer\s*['’]?\s*s\s*order\s*no\.?|delivery\s*note|ack\.?\s*no\.?|irn)\b/gi, ' ')
      .trim();
    const tokens = cleanedSeg.split(/\s+/).map((t) => t.replace(/^[:.\-]+|[,;:.]+$/g, '').trim()).filter(Boolean);
    const valid = tokens.filter(
      (t) =>
        t.length <= 32 &&
        !isInvalidInvoiceNoToken(t, supplierName) &&
        !/^\d{1,2}[\/\-\.](?:[A-Za-z]{3,9}|\d{1,2})[\/\-\.]\d{2,4}$/.test(t)
    );
    if (valid.length === 0) return '';
    // Prefer structured slash/dash invoice code (e.g. RE/26-27/1727) over plain numeric e-Way bill numbers
    const structured = valid.find((t) => /[\/\-]/.test(t) && /[A-Za-z]/.test(t));
    if (structured) return structured;
    const nonTwelveDigit = valid.find((t) => !/^\d{12}$/.test(t));
    return nonTwelveDigit || valid[0];
  };

  const isAddressHeaderLine = (l: string) =>
    /^(?:H\.?O\.?|B\.?O\.?|R\.?O\.?|Regd\.?\s*Off|Head\s*Off|Branch\s*Off|Factory|Works|Address|Plot\s*No|Shop\s*No)\b/i.test(l.trim());

  for (let i = 0; i < headerLines.length; i++) {
    const line = headerLines[i];
    if (/^(?:sl\.?\s*no|s\.?\s*no|description\s*of\s*goods|particulars|hsn\s*\/?\s*sac)\b/i.test(line)) break;
    const invLabelMatch = line.match(/(?:Tax\s*)?(?:Invoice|Bill)\s*(?:No\.?|Num\.?|Number|#|Ref\.?)\b/i);
    if (invLabelMatch && !/e-?way\s*bill\s*no/i.test(line.slice(Math.max(0, (invLabelMatch.index || 0) - 8), (invLabelMatch.index || 0) + 15))) {
      const afterLabel = line.slice((invLabelMatch.index || 0) + invLabelMatch[0].length);
      const sameLineTok = pickBestInvoiceTokenFromText(afterLabel);
      if (sameLineTok) {
        supplierInvoiceNo = sameLineTok;
        break;
      }
      // Two-line header fallback: Invoice No. on line i, value on line i+1 or i+2
      for (let look = 1; look <= 2 && i + look < headerLines.length; look++) {
        const nextLine = headerLines[i + look];
        if (/^(?:buyer|consignee|gstin|state\s*name|sl\.?\s*no|description\s*of\s*goods)\b/i.test(nextLine)) break;
        if (isAddressHeaderLine(nextLine)) continue;
        const nextTok = pickBestInvoiceTokenFromText(nextLine);
        if (nextTok) {
          supplierInvoiceNo = nextTok;
          break;
        }
      }
      if (supplierInvoiceNo) break;
    }
  }

  if (!supplierInvoiceNo) {
    const strictInvMatches = [
      ...sanitizedHeaderText.matchAll(/(?:Tax\s*)?(?:Invoice|Bill)\s*(?:No\.?|Num\.?|Number|#|Ref\.?)[ \t]*[:.\-]?[ \t]*([A-Z0-9][A-Z0-9\/\-_]{1,30})/gi)
    ];
    for (const m of strictInvMatches) {
      const candidate = (m[1] || '').trim().replace(/[,;:.]+$/, '');
      if (!isInvalidInvoiceNoToken(candidate, supplierName)) {
        supplierInvoiceNo = candidate;
        break;
      }
    }
  }

  // Tally side-by-side column header fallback (e.g. "Invoice No. e-Way Bill No. RE/26-27/1727 Dated 15-Dec-26")
  if (!supplierInvoiceNo) {
    const tallyLookaheadMatches = [
      ...sanitizedHeaderText.matchAll(/(?:Invoice|Bill)\s*(?:No\.?|Num\.?|#)\b[\s\S]{0,90}?\b([A-Z0-9]{1,12}[\/\-][A-Z0-9\/\-]*\d[A-Z0-9\/\-]*)/gi)
    ];
    for (const m of tallyLookaheadMatches) {
      const candidate = (m[1] || '').trim().replace(/[,;:.]+$/, '');
      if (!isInvalidInvoiceNoToken(candidate, supplierName)) {
        supplierInvoiceNo = candidate;
        break;
      }
    }
  }

  // Standalone structured invoice code in header (e.g. RE/26-27/1727 or INV-2026-01)
  if (!supplierInvoiceNo) {
    const headerSlice = sanitizedHeaderText.slice(0, 1800);
    const codeMatch = headerSlice.match(/\b([A-Z]{1,6}\/\d{2}(?:-\d{2})?\/\d{1,7}|(?:INV|BILL|TI|TAX|GST)[\/\-][A-Z0-9\/\-]*\d[A-Z0-9\/\-]*)\b/i);
    if (codeMatch && !isInvalidInvoiceNoToken(codeMatch[1], supplierName)) {
      supplierInvoiceNo = codeMatch[1].trim();
    }
  }

  // WhatsApp / Vyapar / myBillBook format without "No." label: e.g. "INVOICE 2431" or "TAX INVOICE #2431"
  if (!supplierInvoiceNo) {
    const bareInvMatch = sanitizedHeaderText.slice(0, 1400).match(/\b(?:TAX\s+)?INVOICE\s*[:.\-#]?\s*(\d{1,10}(?:[\/\-][A-Z0-9]+)*)\b/i);
    if (bareInvMatch && bareInvMatch[1] && !isInvalidInvoiceNoToken(bareInvMatch[1], supplierName)) {
      supplierInvoiceNo = bareInvMatch[1].trim();
    }
  }

  if (!supplierInvoiceNo) {
    supplierInvoiceNo = `BILL-${Date.now().toString().slice(-6)}`;
  }

  // 2. Invoice Date (Supports same-line & two-line Invoice No. / Dated headers and DD-MMM-YY like 15-Dec-26; avoid Ack Date)
  const dateTokenPattern = '(\\d{1,2}[\\/\\-\\.\\s]+(?:[A-Za-z]{3,9}|\\d{1,2})[\\/\\-\\.\\s]+\\d{2,4}|\\d{4}[\\/\\-\\.]\\d{1,2}[\\/\\-\\.]\\d{1,2})';
  const textWithoutAckDate = pdfText
    .replace(new RegExp(`\\bAck(?:nowledg(?:e)?ment)?\\s*Date\\s*[:.\\-]?\\s*${dateTokenPattern}`, 'gi'), ' ')
    .replace(/\bAck(?:nowledg(?:e)?ment)?\s*Date\s*[:.\-]?\s*\S+/gi, ' ')
    .replace(new RegExp(`\\bDelivery\\s*Note\\s*Date\\s*[:.\\-]?\\s*${dateTokenPattern}`, 'gi'), ' ');

  const dateHeaderLines = textWithoutAckDate
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 70);

  const dateGlobalRegex = new RegExp(`(?:^|[^A-Za-z0-9\\/\\-])${dateTokenPattern}(?=$|[^A-Za-z0-9\\/\\-])`, 'gi');
  const extractValidDateFromText = (segment: string): string => {
    for (const m of segment.matchAll(dateGlobalRegex)) {
      const parsedDate = parseFlexibleInvoiceDate(m[1]);
      if (parsedDate) return parsedDate;
    }
    return '';
  };
  let invoiceDate = '';

  // Priority A: Explicit "Invoice Date" / "Bill Date" (same line or next line)
  for (let i = 0; i < dateHeaderLines.length; i++) {
    const line = dateHeaderLines[i];
    if (/^(?:sl\.?\s*no|s\.?\s*no|description\s*of\s*goods|particulars|hsn\s*\/?\s*sac)\b/i.test(line)) break;
    const explicitMatch = line.match(new RegExp(`(?:Invoice\\s*Date|Bill\\s*Date)\\s*[:.\\-]?\\s*${dateTokenPattern}`, 'i'));
    if (explicitMatch) {
      invoiceDate = parseFlexibleInvoiceDate(explicitMatch[1]);
      if (invoiceDate) break;
    }
    if (/\b(?:Invoice\s*Date|Bill\s*Date)\b/i.test(line) && i + 1 < dateHeaderLines.length) {
      const nextDate = extractValidDateFromText(dateHeaderLines[i + 1]);
      if (nextDate) {
        invoiceDate = nextDate;
        break;
      }
    }
  }

  // Priority B: Two-line or single-line "Dated" paired with Invoice header (prioritize before Buyer's Order No.)
  if (!invoiceDate) {
    let fallbackOrderDated = '';
    for (let i = 0; i < dateHeaderLines.length; i++) {
      const line = dateHeaderLines[i];
      if (/^(?:sl\.?\s*no|s\.?\s*no|description\s*of\s*goods|particulars|hsn\s*\/?\s*sac)\b/i.test(line)) break;
      const datedIdx = line.search(/\bDated\b/i);
      if (datedIdx >= 0) {
        const isOrderDateLine = /buyer\s*['’]?\s*s\s*order\s*no|delivery\s*note|other\s*references/i.test(line);
        const afterDated = line.slice(datedIdx);
        let candidateDate = extractValidDateFromText(afterDated);
        if (!candidateDate) {
          for (let look = 1; look <= 2 && i + look < dateHeaderLines.length; look++) {
            const sub = dateHeaderLines[i + look];
            if (/^(?:sl\.?\s*no|s\.?\s*no|description\s*of\s*goods|particulars|hsn\s*\/?\s*sac)\b/i.test(sub)) break;
            candidateDate = extractValidDateFromText(sub);
            if (candidateDate) break;
          }
        }
        if (candidateDate) {
          if (!isOrderDateLine) {
            invoiceDate = candidateDate;
            break;
          } else if (!fallbackOrderDated) {
            fallbackOrderDated = candidateDate;
          }
        }
      }
    }
    if (!invoiceDate && fallbackOrderDated) {
      invoiceDate = fallbackOrderDated;
    }
  }

  // Priority C: Generic Date fallback across header/document
  if (!invoiceDate) {
    const primaryDateMatch =
      textWithoutAckDate.match(new RegExp(`(?:Invoice\\s*Date|Bill\\s*Date)\\s*[:.\\-]?\\s*${dateTokenPattern}`, 'i')) ||
      textWithoutAckDate.match(new RegExp(`\\bDated\\b\\s*[:.\\-]?\\s*${dateTokenPattern}`, 'i')) ||
      textWithoutAckDate.match(new RegExp(`\\bDate\\b\\s*[:.\\-]?\\s*${dateTokenPattern}`, 'i'));
    invoiceDate = parseFlexibleInvoiceDate(primaryDateMatch?.[1]) || extractValidDateFromText(textWithoutAckDate) || new Date().toISOString().split('T')[0];
  }

  // 3. Parse Tally / GST HSN Summary rows:
  //    (a) CGST+SGST: 847989 1,000.00 9% 90.00 9% 90.00 180.00
  //    (b) IGST:      847989 1,000.00 18% 180.00 [180.00]
  interface HsnSummaryRow {
    hsn: string;
    taxableValue: number;
    gstRate: number;
    taxAmount: number;
  }
  const hsnSummaryList: HsnSummaryRow[] = [];
  const hsnSummaryMap = new Map<string, HsnSummaryRow>();

  const dualHsnMatches = [
    ...pdfText.matchAll(/\b(\d{4,8})\s+([\d,]+(?:\.\d{1,2})?)\s+(\d{1,2}(?:\.\d{1,2})?)\s*%\s+([\d,]+(?:\.\d{1,2})?)\s+(\d{1,2}(?:\.\d{1,2})?)\s*%\s+([\d,]+(?:\.\d{1,2})?)/g)
  ];
  for (const m of dualHsnMatches) {
    const hsn = m[1];
    const taxableValue = parseFloat(m[2].replace(/,/g, '')) || 0;
    const cgstPct = parseFloat(m[3]) || 0;
    const cgstAmt = parseFloat(m[4].replace(/,/g, '')) || 0;
    const sgstPct = parseFloat(m[5]) || 0;
    const sgstAmt = parseFloat(m[6].replace(/,/g, '')) || 0;
    const combinedPct = cgstPct + sgstPct;
    const combinedTax = cgstAmt + sgstAmt;
    if (taxableValue > 0 && combinedPct <= 28 && Math.abs(taxableValue * (combinedPct / 100) - combinedTax) <= Math.max(5, taxableValue * 0.03)) {
      const row: HsnSummaryRow = {
        hsn,
        taxableValue,
        gstRate: sanitizeGstRate(combinedPct),
        taxAmount: combinedTax
      };
      hsnSummaryList.push(row);
      if (!hsnSummaryMap.has(hsn)) hsnSummaryMap.set(hsn, row);
    }
  }

  const singleHsnMatches = [
    ...pdfText.matchAll(/\b(\d{4,8})\s+([\d,]+(?:\.\d{1,2})?)\s+(\d{1,2}(?:\.\d{1,2})?)\s*%\s+([\d,]+(?:\.\d{1,2})?)/g)
  ];
  for (const m of singleHsnMatches) {
    const hsn = m[1];
    if (hsnSummaryMap.has(hsn)) continue;
    const taxableValue = parseFloat(m[2].replace(/,/g, '')) || 0;
    const pct = parseFloat(m[3]) || 0;
    const taxAmt = parseFloat(m[4].replace(/,/g, '')) || 0;
    if (taxableValue > 0 && pct <= 28 && Math.abs(taxableValue * (pct / 100) - taxAmt) <= Math.max(5, taxableValue * 0.03)) {
      const row: HsnSummaryRow = {
        hsn,
        taxableValue,
        gstRate: sanitizeGstRate(pct),
        taxAmount: taxAmt
      };
      hsnSummaryList.push(row);
      hsnSummaryMap.set(hsn, row);
    }
  }

  const totalHsnTaxable = hsnSummaryList.reduce((sum, r) => sum + r.taxableValue, 0);
  const totalHsnTax = hsnSummaryList.reduce((sum, r) => sum + r.taxAmount, 0);

  // 4. Extract explicit CGST / SGST / IGST lines (ensuring % is never captured as amount)
  const extractTaxLine = (label: 'CGST' | 'SGST' | 'IGST') => {
    const matches = [
      ...pdfText.matchAll(
        new RegExp(`\\b${label}\\b(?:\\s*(?:@\\s*)?\\(?(\\d{1,2}(?:\\.\\d{1,2})?)\\s*%\\)?)?\\s*[:.\\-]?\\s*(?:₹|Rs\\.?|INR)?\\s*([\\d,]+(?:\\.\\d{1,2})?)(?!\\s*%)`, 'gi')
      )
    ];
    let amount = 0;
    let pct: number | null = null;
    for (const m of matches) {
      const parsedAmt = parseFloat((m[2] || '').replace(/,/g, ''));
      if (Number.isFinite(parsedAmt) && parsedAmt > 0) {
        amount = parsedAmt;
      }
      if (m[1]) {
        const parsedPct = parseFloat(m[1]);
        if (Number.isFinite(parsedPct) && parsedPct >= 0 && parsedPct <= 28) {
          pct = parsedPct;
        }
      }
    }
    return { amount, pct };
  };

  const cgstInfo = extractTaxLine('CGST');
  const sgstInfo = extractTaxLine('SGST');
  const igstInfo = extractTaxLine('IGST');
  const rawLineTax = cgstInfo.amount + sgstInfo.amount + igstInfo.amount;
  const totalTax = totalHsnTax > 0 ? totalHsnTax : rawLineTax;
  const explicitTaxPct =
    igstInfo.pct !== null
      ? sanitizeGstRate(igstInfo.pct)
      : cgstInfo.pct !== null || sgstInfo.pct !== null
        ? sanitizeGstRate((cgstInfo.pct || 0) + (sgstInfo.pct || 0))
        : null;

  // 5. Round Off & Grand Total (never capture "Total Tax Amount 180.00" as Grand Total)
  const roundOffMatch = pdfText.match(/(?:Round\s*Off|R\/O|Rounding|Roundoff)\s*[:.\-]?\s*([+-]?\s*[\d,]+(?:\.\d{1,2})?)/i);
  let roundOff = 0;
  if (roundOffMatch) {
    const cleanR = roundOffMatch[1].replace(/\s/g, '').replace(/,/g, '');
    roundOff = parseFloat(cleanR) || 0;
  }

  let grandTotal = 0;
  const grandTotalMatches = [
    ...pdfText.matchAll(/(?:Grand\s*Total|Invoice\s*Total|Net\s*(?:Amount\s*)?Payable|Amount\s*Payable|Total\s*Invoice\s*Value|Bill\s*Amount)\s*[:.\-]?\s*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)(?!\s*%)/gi)
  ];
  if (grandTotalMatches.length > 0) {
    grandTotal = parseFloat(grandTotalMatches[grandTotalMatches.length - 1][1].replace(/,/g, '')) || 0;
  }
  if (!grandTotal) {
    const tallyTotalMatches = [
      ...pdfText.matchAll(/\bTotal\b(?!\s*(?:Tax|Taxable|GST|CGST|SGST|IGST|Central|State|Integrated|Discount|Qty|Quantity|Value|Amount\s+of\s+Tax))(?:\s+\d+(?:\.\d+)?\s*[A-Za-z]{1,6})?\s*[:.\-]?\s*(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)(?!\s*%)/gi)
    ];
    if (tallyTotalMatches.length > 0) {
      grandTotal = parseFloat(tallyTotalMatches[tallyTotalMatches.length - 1][1].replace(/,/g, '')) || 0;
    }
  }
  if (!grandTotal) {
    const totalAmtMatches = [
      ...pdfText.matchAll(/\bTotal\s+Amount\b(?!\s*(?:in\s+words|tax))\s*[:.\-]?\s*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)(?!\s*%)/gi)
    ];
    if (totalAmtMatches.length > 0) {
      grandTotal = parseFloat(totalAmtMatches[totalAmtMatches.length - 1][1].replace(/,/g, '')) || 0;
    }
  }

  // 6. Parse Multi-Page Tally / GST Line Items across ALL pages:
  //    Never drops Item #1 (Sl No. 1) when attached to or immediately below table headers;
  //    supports single-line, 2-line wrapped rows, with/without HSN or unit tokens.
  const UNIT_PATTERN = '(?:PCS|NOS|NO|BOX|BOXES|KG|KGS|GM|GMS|LTR|LTRS|MTR|MTRS|SET|SETS|PKT|PKTS|BAG|BAGS|BTL|BTLS|QTL|SQFT|SQM|UNIT|UNITS|EA|PAIR|PAIRS|DOZ|ROLL|ROLLS|BOTTLE|PACK|STRIP|TUBE|JAR|CAN|CYL|CYLINDER)\\.?';
  const lineItemRegex = new RegExp(
    `(?:^|\\s)(\\d{1,3})[.)]?\\s+([A-Z0-9][A-Z0-9 \\t\\(\\)\\-\\/\\.,&+:#'"*%]{1,110}?)\\s+(\\d{4,8})(?:\\s+(\\d{1,2}(?:\\.\\d{1,2})?)\\s*%)?(?:\\s+\\d+(?:\\.\\d{1,3})?\\s*${UNIT_PATTERN})??\\s+(\\d+(?:\\.\\d{1,3})?)\\s*(${UNIT_PATTERN})\\s+([\\d,]+(?:\\.\\d{1,2})?)(?:\\s*(?:\\/|per)?\\s*${UNIT_PATTERN})?(?:\\s+(\\d{1,2}(?:\\.\\d{1,2})?)\\s*%)?(?:\\s+([\\d,]+(?:\\.\\d{1,2})?))?\\s*$`,
    'gi'
  );

  const parsedItems: ReviewItem[] = [];
  const seenItemKeys = new Set<string>();
  const isNoiseItemName = (desc: string) =>
    !desc ||
    /^(?:total|sub\s*total|grand\s*total|round\s*off|cgst|sgst|igst)$/i.test(desc.trim()) ||
    /(?:description\s+of\s+goods|taxable\s+value|total\s+tax|hsn\/sac|rate\s+per|invoice\s+no|e-way\s+bill|amount\s+chargeable|cgst|sgst|igst|grand\s+total|round\s+off|bank\s+details|authorized\s+signatory|terms\s*&\s*conditions|page\s+\d+\s+of)/i.test(desc);

  const pushUniqueParsedItem = (item: Omit<ReviewItem, 'id'>) => {
    const cleanName = item.itemName.replace(/\s+/g, ' ').trim();
    if (isNoiseItemName(cleanName) || item.quantity <= 0 || item.rate < 0) return;
    const dedupeKey = `${cleanName.toLowerCase()}|${item.hsnSacCode}|${item.quantity}|${item.rate}`;
    if (seenItemKeys.has(dedupeKey)) return;
    seenItemKeys.add(dedupeKey);
    parsedItems.push({
      ...item,
      itemName: cleanName,
      id: `item_${parsedItems.length + 1}`,
    });
  };

  // Pre-process lines: split any inline table header attached directly before Row #1 ("1 ...")
  const rawLines = pdfText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const tableHeaderTermsRegex = /\b(?:sl\.?\s*no\.?|s\.?\s*no\.?|description(?:\s+of\s+goods)?|particulars|hsn\s*\/?\s*sac|quantity|qty|rate|per|amount|taxable\s*value)\b/gi;
  const preprocessedLines: string[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const cur = rawLines[i];
    const headerTermMatches = cur.match(tableHeaderTermsRegex) || [];
    if (headerTermMatches.length >= 2) {
      // Case A: Table header + "1 ITEM_NAME ..." on the same line
      const inlineRow1Match = cur.match(/^(.*?\b(?:amount|rate|per|qty|quantity|hsn\s*\/?\s*sac|goods|particulars|value|disc\.?%?|taxable)\b[^0-9\n]*?)\s+(1[.)]?\s+[A-Za-z0-9].+)$/i);
      if (inlineRow1Match && inlineRow1Match[2]) {
        preprocessedLines.push(inlineRow1Match[1].trim());
        preprocessedLines.push(inlineRow1Match[2].trim());
        continue;
      }
      // Case B: Table header ended with lone " 1" and item description starts on next line
      const trailingSl1Match = cur.match(/^(.*?\b(?:amount|rate|per|qty|quantity|hsn\s*\/?\s*sac|goods|particulars)\b.*?)\s+(1[.)]?)$/i);
      if (trailingSl1Match && i + 1 < rawLines.length && /^[A-Za-z]/.test(rawLines[i + 1])) {
        preprocessedLines.push(trailingSl1Match[1].trim());
        preprocessedLines.push(`1 ${rawLines[i + 1]}`);
        i++;
        continue;
      }
    }
    preprocessedLines.push(cur);
  }

  // Combine multi-line wrapped Tally/Busy rows (2-line, 3-line & 4-line):
  // e.g. Line 1: "1" or "1 HYDRANT VALVE (ARMOR)", Line 2: "(extra spec)", Line 3: "84818020 15.00 NOS 2,440.00 NOS 36,600.00"
  const isSectionOrFooterLine = (s: string) =>
    /^(?:total|sub\s*total|grand\s*total|round\s*off|cgst|sgst|igst|tax\s*amount|amount\s*chargeable|buyer|consignee|gstin|state\s*name|invoice\s*no|dated|e-?way|bank\s*details|declaration|authorized|continued\s*to|page\s+\d)/i.test(s) ||
    (s.match(tableHeaderTermsRegex) || []).length >= 3;
  const isChargeRowLabel = (s: string) =>
    /^(?:\d{1,3}[.)]?\s+)?(?:freight|cartage|carriage|hamali|loading|unloading|pack(?:ag)?ing|forwarding|delivery\s*charges?|transport(?:ation)?|handling\s*charges?|insurance)\b/i.test(s.trim());
  const isMetricsOnlyLine = (s: string) =>
    Boolean(s) &&
    !isSectionOrFooterLine(s) &&
    !/^\d{1,3}[.)]?\s+[A-Za-z]/.test(s) &&
    (/^(?:HSN\s*[:.\-]?\s*)?\d{4,8}\s+(?:\d{1,2}(?:\.\d{1,2})?%\s+)?\d/i.test(s) ||
      new RegExp(`^\\d+(?:\\.\\d{1,3})?\\s*${UNIT_PATTERN}\\s+[\\d,]+(?:\\.\\d{1,2})?`, 'i').test(s) ||
      /^\d+(?:\.\d{1,3})?\s+[\d,]+\.\d{2}\s+[\d,]+\.\d{2}/.test(s));
  const slWithMetricsOnlyMatch = (s: string) =>
    s.match(new RegExp(`^(\\d{1,3})[.)]?\\s+((?:HSN\\s*[:.\\-]?\\s*)?\\d{4,8}\\s+.*)$`, 'i'));

  const normalizedLines: string[] = [];
  for (let i = 0; i < preprocessedLines.length; i++) {
    const cur = preprocessedLines[i];
    const next = preprocessedLines[i + 1] || '';
    const isLoneSlNo = /^\d{1,3}[.)]?$/.test(cur);
    const startsWithSlOnlyDesc =
      /^\d{1,3}[.)]?\s+[A-Za-z]/.test(cur) &&
      !isSectionOrFooterLine(cur) &&
      !isChargeRowLabel(cur) &&
      !/[\d,]+\.\d{2}\s*$/.test(cur);

    // Look ahead up to 3 continuation description lines until a metrics-only row is reached
    if (isLoneSlNo || startsWithSlOnlyDesc) {
      let combinedDesc = cur;
      let mergedMetrics = false;
      let consumed = 0;
      for (let ahead = 1; ahead <= 3 && i + ahead < preprocessedLines.length; ahead++) {
        const cand = preprocessedLines[i + ahead];
        if (!cand || isSectionOrFooterLine(cand) || isChargeRowLabel(cand)) break;
        if (ahead > 1 && (/^\d{1,3}[.)]?$/.test(cand) || /^\d{1,3}[.)]?\s+[A-Za-z]/.test(cand))) break;
        if (isMetricsOnlyLine(cand)) {
          normalizedLines.push(`${combinedDesc} ${cand.replace(/^HSN\s*[:.\-]?\s*/i, '')}`);
          consumed = ahead;
          mergedMetrics = true;
          break;
        }
        // Only buffer intermediate text line if it doesn't already finish with a currency amount
        if (/[\d,]+\.\d{2}\s*$/.test(cand) || !/[A-Za-z0-9]/.test(cand)) break;
        combinedDesc = `${combinedDesc} ${cand}`;
        consumed = ahead;
      }
      if (mergedMetrics) {
        i += consumed;
        continue;
      }
      // Fallback: lone SlNo + single description line (without metrics on next line)
      if (isLoneSlNo && next && !isSectionOrFooterLine(next) && /^[A-Za-z0-9]/.test(next)) {
        normalizedLines.push(`${cur} ${next}`);
        i++;
        continue;
      }
    }

    // Handle Tally row where SlNo + Metrics are on one line (e.g. "1 84818020 15.00 NOS 2,440.00 NOS 36,600.00")
    // and the item description sits immediately before or after
    const mSlMetrics = slWithMetricsOnlyMatch(cur);
    if (mSlMetrics && !isSectionOrFooterLine(cur)) {
      const prevNorm = normalizedLines.length > 0 ? normalizedLines[normalizedLines.length - 1] : '';
      const prevIsPlainDesc =
        Boolean(prevNorm) &&
        /^[A-Za-z]/.test(prevNorm) &&
        !isSectionOrFooterLine(prevNorm) &&
        !isChargeRowLabel(prevNorm) &&
        !isMetricsOnlyLine(prevNorm) &&
        !/[\d,]+\.\d{2}\s*$/.test(prevNorm);
      if (prevIsPlainDesc) {
        normalizedLines[normalizedLines.length - 1] = `${mSlMetrics[1]} ${prevNorm} ${mSlMetrics[2].replace(/^HSN\s*[:.\-]?\s*/i, '')}`;
        continue;
      }
      const nextIsPlainDesc =
        Boolean(next) &&
        /^[A-Za-z]/.test(next) &&
        !isSectionOrFooterLine(next) &&
        !isChargeRowLabel(next) &&
        !isMetricsOnlyLine(next) &&
        !/[\d,]+\.\d{2}\s*$/.test(next);
      if (nextIsPlainDesc) {
        normalizedLines.push(`${mSlMetrics[1]} ${next} ${mSlMetrics[2].replace(/^HSN\s*[:.\-]?\s*/i, '')}`);
        i++;
        continue;
      }
    }

    normalizedLines.push(cur);
  }

  // 5b. Extract Freight / Cartage / Hamali / Packaging / Loading / Insurance extra charges
  //     Supports Tally/Busy rows like: "FREIGHT @18% INTERSTATE 996511 400.00" or "CARTAGE CHARGES 996511 250.00"
  const additionalCharges: ReviewAdditionalCharge[] = [];
  const seenChargeKeys = new Set<string>();
  const extraChargeLineRegex =
    /\b(Freight(?:\s*(?:&|and)\s*Forwarding)?|Cartage|Carriage(?:\s*Inward)?|Hamali|Loading(?:\s*(?:&|and)\s*Unloading)?|Unloading|Pack(?:ag)?ing(?:\s*(?:&|and)\s*Forwarding)?|Forwarding(?:\s*Charges?)?|Delivery\s*Charges?|Transport(?:ation)?(?:\s*Charges?)?|Handling\s*Charges?|Insurance(?:\s*Charges?)?)\b(?:\s*Charges?)?(?:\s*@\s*(\d{1,2}(?:\.\d{1,2})?)\s*%)?(?:\s*(?:INTERSTATE|INTRASTATE|LOCAL|IGST|CGST\/?SGST|OUTWARD|INWARD|GST|CHARGES?))*\s*(?:\b(?:99\d{2,6}|\d{4,8})\b\s+)?(?:[:.\-]\s*)?(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)(?!\s*%)/gi;
  for (const m of pdfText.matchAll(extraChargeLineRegex)) {
    const desc = m[1].replace(/\s+/g, ' ').trim();
    const rawAmtStr = (m[3] || '').replace(/,/g, '');
    const amt = parseFloat(rawAmtStr) || 0;
    // Skip accidental 4-8 digit HSN/SAC codes captured without decimal (e.g. 996511)
    if (/^99\d{2,6}$/.test(rawAmtStr) && !rawAmtStr.includes('.')) continue;
    const inlineGst = m[2] ? sanitizeGstRate(parseFloat(m[2])) : (explicitTaxPct !== null ? explicitTaxPct : 18);
    if (amt > 0 && amt < 500000 && !/total|taxable|gst/i.test(desc)) {
      const key = `${desc.toLowerCase()}|${amt}`;
      if (!seenChargeKeys.has(key)) {
        seenChargeKeys.add(key);
        additionalCharges.push({
          id: `chg_${additionalCharges.length + 1}`,
          description: desc,
          amount: amt,
          gstPercent: inlineGst,
        });
      }
    }
  }

  const noUnitWithHsnRegex =
    /^(\d{1,3})[.)]?\s+([A-Z0-9][A-Z0-9\s\(\)\-\/\.,&+]{1,90}?)\s+(\d{4,8})(?:\s+(\d{1,2}(?:\.\d{1,2})?)\s*%)?\s+(\d+(?:\.\d{1,3})?)\s+([\d,]+(?:\.\d{1,2})?)(?:\s+(\d{1,2}(?:\.\d{1,2})?)\s*%)?\s+([\d,]+(?:\.\d{1,2})?)(?:\s+(\d{1,2}(?:\.\d{1,2})?)\s*%)?$/i;
  const noHsnWithUnitRegex = new RegExp(
    `^(\\d{1,3})[.)]?\\s+([A-Z0-9][A-Z0-9\\s\\(\\)\\-\\/\\.,&+]{1,90}?)\\s+(\\d+(?:\\.\\d{1,3})?)\\s+(${UNIT_PATTERN})\\s+([\\d,]+(?:\\.\\d{1,2})?)(?:\\s*(?:\\/|per)?\\s*${UNIT_PATTERN})?\\s+([\\d,]+(?:\\.\\d{1,2})?)(?:\\s+(\\d{1,2}(?:\\.\\d{1,2})?)\\s*%)?$`,
    'i'
  );
  // No Sl.No rows: "ITEM DESCRIPTION  8471  2 NOS  500.00  1,000.00"
  const noSlWithHsnRegex = new RegExp(
    `^([A-Za-z][A-Za-z0-9\\s\\(\\)\\-\\/\\.,&+]{2,85}?)\\s+(\\d{4,8})\\s+(\\d+(?:\\.\\d{1,3})?)\\s+(${UNIT_PATTERN})\\s+([\\d,]+(?:\\.\\d{1,2})?)(?:\\s+(\\d{1,2}(?:\\.\\d{1,2})?)\\s*%)?\\s+([\\d,]+(?:\\.\\d{1,2})?)(?:\\s+(\\d{1,2}(?:\\.\\d{1,2})?)\\s*%)?$`,
    'i'
  );
  const noSlNoUnitWithHsnRegex =
    /^([A-Za-z][A-Za-z0-9\s\(\)\-\/\.,&+]{2,85}?)\s+(\d{4,8})\s+(\d+(?:\.\d{1,3})?)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})$/i;

  const isContinuationDescLine = (s: string) =>
    Boolean(s) &&
    s.length <= 72 &&
    /[A-Za-z]{2,}/.test(s) &&
    !isSectionOrFooterLine(s) &&
    !isChargeRowLabel(s) &&
    !isMetricsOnlyLine(s) &&
    !isNoiseItemName(s) &&
    !/^\d{1,3}[.)]?\s+[A-Za-z]/.test(s) &&
    !/^\d{4,8}\b/.test(s) &&
    !/[\d,]+\.\d{2}\s*$/.test(s) &&
    !/^(?:less|add|output|input|total|sub|net|gross|hsn|sac|gst|tax|round|page|continued)\b/i.test(s.trim());

  for (let lineIdx = 0; lineIdx < normalizedLines.length; lineIdx++) {
    const rawLine = normalizedLines[lineIdx];
    // Strip currency markers so Indian ₹/Rs. prefixes don't break numeric column matching
    const line = rawLine.replace(/(?:₹|Rs\.?|INR)\s*/gi, '').replace(/\s+/g, ' ').trim();
    if (isSectionOrFooterLine(line) || isChargeRowLabel(line)) continue;

    let matchedOnLine = false;
    lineItemRegex.lastIndex = 0;
    for (const m of line.matchAll(lineItemRegex)) {
      const rawDesc = (m[2] || '').replace(/\s+/g, ' ').trim();
      if (isNoiseItemName(rawDesc)) {
        continue;
      }
      const hsn = m[3];
      const inlinePct = m[4] ? parseFloat(m[4]) : null;
      const qty = parseFloat(m[5]) || 1;
      const unit = (m[6] || 'PCS').replace(/\.$/, '').toUpperCase();
      let rate = parseFloat((m[7] || '').replace(/,/g, '')) || 0;
      const discPct = m[8] ? parseFloat(m[8]) || 0 : 0;
      const lineAmt = m[9] ? parseFloat(m[9].replace(/,/g, '')) || 0 : 0;

      if (rate === 0 && lineAmt > 0 && qty > 0) {
        const factor = qty * (1 - discPct / 100);
        if (factor > 0) rate = Math.round((lineAmt / factor) * 100) / 100;
      } else if (lineAmt > 0 && qty > 0) {
        const factor = qty * (1 - discPct / 100);
        if (Math.abs(factor * rate - lineAmt) > Math.max(2, lineAmt * 0.03) && Math.abs(rate - lineAmt) < 1 && qty !== 1 && factor > 0) {
          rate = Math.round((lineAmt / factor) * 100) / 100;
        }
      } else if (!m[9] && qty > 1 && totalHsnTaxable > 0 && Math.abs(rate - totalHsnTaxable) < 1) {
        rate = Math.round((rate / qty) * 100) / 100;
      }

      const hsnMatch = hsnSummaryMap.get(hsn);
      const taxRate =
        inlinePct !== null
          ? sanitizeGstRate(inlinePct)
          : hsnMatch
            ? sanitizeGstRate(hsnMatch.gstRate)
            : explicitTaxPct !== null
              ? explicitTaxPct
              : 18;

      const beforeCount = parsedItems.length;
      pushUniqueParsedItem({
        itemName: rawDesc,
        hsnSacCode: hsn,
        quantity: qty,
        unit,
        rate,
        discountPercent: discPct,
        taxRate
      });
      if (parsedItems.length > beforeCount) {
        matchedOnLine = true;
      }
    }

    if (matchedOnLine) {
      // Append wrapped Tally continuation description lines (e.g. "LITE COUPLING 1.8 KG)" or "ARMOR") below the matched row
      const targetItem = parsedItems[parsedItems.length - 1];
      let look = 1;
      while (targetItem && look <= 2 && lineIdx + look < normalizedLines.length) {
        const nextLine = normalizedLines[lineIdx + look];
        if (!isContinuationDescLine(nextLine)) break;
        targetItem.itemName = `${targetItem.itemName} ${nextLine.replace(/\s+/g, ' ').trim()}`.trim();
        look++;
      }
      if (look > 1) {
        lineIdx += look - 1;
      }
      continue;
    }

    const mHsn = line.match(noUnitWithHsnRegex);
    if (mHsn) {
      const rawDesc = mHsn[2].trim();
      const hsn = mHsn[3];
      const prePct = mHsn[4] ? parseFloat(mHsn[4]) : null;
      const qty = parseFloat(mHsn[5]) || 0;
      const rate = parseFloat(mHsn[6].replace(/,/g, '')) || 0;
      const discPct = mHsn[7] ? parseFloat(mHsn[7]) || 0 : 0;
      const taxableAmt = parseFloat(mHsn[8].replace(/,/g, '')) || 0;
      const postPct = mHsn[9] ? parseFloat(mHsn[9]) : null;
      const factor = qty * (1 - discPct / 100);
      if (!isNoiseItemName(rawDesc) && qty > 0 && rate > 0 && Math.abs(factor * rate - taxableAmt) <= Math.max(2, taxableAmt * 0.05)) {
        const inlinePct = postPct ?? prePct;
        const hsnMatch = hsnSummaryMap.get(hsn);
        const taxRate =
          inlinePct !== null
            ? sanitizeGstRate(inlinePct)
            : hsnMatch
              ? sanitizeGstRate(hsnMatch.gstRate)
              : explicitTaxPct !== null
                ? explicitTaxPct
                : 18;
        pushUniqueParsedItem({
          itemName: rawDesc,
          hsnSacCode: hsn,
          quantity: qty,
          unit: 'PCS',
          rate,
          discountPercent: discPct,
          taxRate
        });
        continue;
      }
    }

    const mNoHsn = line.match(noHsnWithUnitRegex);
    if (mNoHsn) {
      const rawDesc = mNoHsn[2].trim();
      const qty = parseFloat(mNoHsn[3]) || 0;
      const unit = (mNoHsn[4] || 'PCS').replace(/\.$/, '').toUpperCase();
      const rate = parseFloat(mNoHsn[5].replace(/,/g, '')) || 0;
      const taxableAmt = parseFloat(mNoHsn[6].replace(/,/g, '')) || 0;
      const inlinePct = mNoHsn[7] ? parseFloat(mNoHsn[7]) : null;
      if (!isNoiseItemName(rawDesc) && qty > 0 && rate > 0 && Math.abs(qty * rate - taxableAmt) <= Math.max(2, taxableAmt * 0.05)) {
        const taxRate =
          inlinePct !== null
            ? sanitizeGstRate(inlinePct)
            : explicitTaxPct !== null
              ? explicitTaxPct
              : 18;
        pushUniqueParsedItem({
          itemName: rawDesc,
          hsnSacCode: hsnSummaryList[0]?.hsn || '',
          quantity: qty,
          unit,
          rate,
          discountPercent: 0,
          taxRate
        });
        continue;
      }
    }

    const mNoSl = line.match(noSlWithHsnRegex);
    if (mNoSl) {
      const rawDesc = mNoSl[1].trim();
      const hsn = mNoSl[2];
      const qty = parseFloat(mNoSl[3]) || 0;
      const unit = (mNoSl[4] || 'PCS').replace(/\.$/, '').toUpperCase();
      const rate = parseFloat(mNoSl[5].replace(/,/g, '')) || 0;
      const discPct = mNoSl[6] ? parseFloat(mNoSl[6]) || 0 : 0;
      const taxableAmt = parseFloat(mNoSl[7].replace(/,/g, '')) || 0;
      const inlinePct = mNoSl[8] ? parseFloat(mNoSl[8]) : null;
      const factor = qty * (1 - discPct / 100);
      if (!isNoiseItemName(rawDesc) && qty > 0 && rate > 0 && Math.abs(factor * rate - taxableAmt) <= Math.max(2, taxableAmt * 0.05)) {
        const hsnMatch = hsnSummaryMap.get(hsn);
        const taxRate =
          inlinePct !== null
            ? sanitizeGstRate(inlinePct)
            : hsnMatch
              ? sanitizeGstRate(hsnMatch.gstRate)
              : explicitTaxPct !== null
                ? explicitTaxPct
                : 18;
        pushUniqueParsedItem({
          itemName: rawDesc,
          hsnSacCode: hsn,
          quantity: qty,
          unit,
          rate,
          discountPercent: discPct,
          taxRate
        });
        continue;
      }
    }

    const mNoSlNoUnit = line.match(noSlNoUnitWithHsnRegex);
    if (mNoSlNoUnit) {
      const rawDesc = mNoSlNoUnit[1].trim();
      const hsn = mNoSlNoUnit[2];
      const qty = parseFloat(mNoSlNoUnit[3]) || 0;
      const rate = parseFloat(mNoSlNoUnit[4].replace(/,/g, '')) || 0;
      const taxableAmt = parseFloat(mNoSlNoUnit[5].replace(/,/g, '')) || 0;
      if (!isNoiseItemName(rawDesc) && qty > 0 && rate > 0 && Math.abs(qty * rate - taxableAmt) <= Math.max(2, taxableAmt * 0.05)) {
        const hsnMatch = hsnSummaryMap.get(hsn);
        const taxRate = hsnMatch ? sanitizeGstRate(hsnMatch.gstRate) : (explicitTaxPct !== null ? explicitTaxPct : 18);
        pushUniqueParsedItem({
          itemName: rawDesc,
          hsnSacCode: hsn,
          quantity: qty,
          unit: 'PCS',
          rate,
          discountPercent: 0,
          taxRate
        });
        continue;
      }
    }

    // Vyapar / Metro / myBillBook / Zoho tax-amount column rows (NO unit column):
    // (a) SlNo  Desc  HSN  Qty  Rate  CGST_Amt  SGST_Amt  TotalAmt  (e.g. 1 Fire Hose Reel 84241000 1.00 7,900.00 711.00 711.00 9,322.00)
    // (b) SlNo  Desc  HSN  Qty  Rate  IGST_Amt  TotalAmt
    const dualTaxRowMatch = line.match(
      /^(\d{1,3})?[.)]?\s*([A-Za-z][A-Za-z0-9\s\(\)\-\/\.,&+:#]{2,90}?)\s+(\d{4,8})\s+(\d+(?:\.\d{1,3})?)\s+([\d,]+(?:\.\d{1,2})?)\s+([\d,]+(?:\.\d{1,2})?)\s+([\d,]+(?:\.\d{1,2})?)\s+([\d,]+(?:\.\d{1,2})?)$/i
    );
    if (dualTaxRowMatch) {
      const rawDesc = dualTaxRowMatch[2].trim();
      const hsn = dualTaxRowMatch[3];
      const qty = parseFloat(dualTaxRowMatch[4]) || 0;
      const rate = parseFloat(dualTaxRowMatch[5].replace(/,/g, '')) || 0;
      const cgstAmt = parseFloat(dualTaxRowMatch[6].replace(/,/g, '')) || 0;
      const sgstAmt = parseFloat(dualTaxRowMatch[7].replace(/,/g, '')) || 0;
      const totalAmt = parseFloat(dualTaxRowMatch[8].replace(/,/g, '')) || 0;
      const taxable = qty * rate;
      if (
        !isNoiseItemName(rawDesc) &&
        qty > 0 &&
        rate > 0 &&
        totalAmt > taxable * 0.95 &&
        Math.abs(taxable + cgstAmt + sgstAmt - totalAmt) <= Math.max(5, totalAmt * 0.03)
      ) {
        const inferredGst = taxable > 0 ? sanitizeGstRate(((cgstAmt + sgstAmt) / taxable) * 100) : 18;
        pushUniqueParsedItem({
          itemName: rawDesc,
          hsnSacCode: hsn,
          quantity: qty,
          unit: 'PCS',
          rate,
          discountPercent: 0,
          taxRate: inferredGst,
        });
        continue;
      }
    }

    const singleTaxRowMatch = line.match(
      /^(\d{1,3})?[.)]?\s*([A-Za-z][A-Za-z0-9\s\(\)\-\/\.,&+:#]{2,90}?)\s+(\d{4,8})\s+(\d+(?:\.\d{1,3})?)\s+([\d,]+(?:\.\d{1,2})?)\s+([\d,]+(?:\.\d{1,2})?)\s+([\d,]+(?:\.\d{1,2})?)$/i
    );
    if (singleTaxRowMatch) {
      const rawDesc = singleTaxRowMatch[2].trim();
      const hsn = singleTaxRowMatch[3];
      const qty = parseFloat(singleTaxRowMatch[4]) || 0;
      const rate = parseFloat(singleTaxRowMatch[5].replace(/,/g, '')) || 0;
      const taxAmt = parseFloat(singleTaxRowMatch[6].replace(/,/g, '')) || 0;
      const totalAmt = parseFloat(singleTaxRowMatch[7].replace(/,/g, '')) || 0;
      const taxable = qty * rate;
      if (
        !isNoiseItemName(rawDesc) &&
        qty > 0 &&
        rate > 0 &&
        totalAmt > taxable * 0.95 &&
        Math.abs(taxable + taxAmt - totalAmt) <= Math.max(5, totalAmt * 0.03)
      ) {
        const inferredGst = taxable > 0 && taxAmt > 0 ? sanitizeGstRate((taxAmt / taxable) * 100) : (explicitTaxPct ?? 18);
        pushUniqueParsedItem({
          itemName: rawDesc,
          hsnSacCode: hsn,
          quantity: qty,
          unit: 'PCS',
          rate,
          discountPercent: 0,
          taxRate: inferredGst,
        });
        continue;
      }
    }
  }

  let itemsTaxable = 0;
  let itemsTax = 0;
  parsedItems.forEach((it) => {
    const gross = (Number(it.quantity) || 0) * (Number(it.rate) || 0);
    const net = gross * (1 - (Number(it.discountPercent) || 0) / 100);
    itemsTaxable += net;
    itemsTax += net * ((Number(it.taxRate) || 0) / 100);
  });
  additionalCharges.forEach((ch) => {
    const amt = Number(ch.amount) || 0;
    itemsTaxable += amt;
    itemsTax += amt * ((Number(ch.gstPercent) || 0) / 100);
  });

  let detectedTaxable = Math.round(itemsTaxable * 100) / 100;
  let detectedGstPercent = explicitTaxPct !== null ? explicitTaxPct : 18;
  if (itemsTaxable > 0) {
    detectedGstPercent = sanitizeGstRate((itemsTax / itemsTaxable) * 100, explicitTaxPct ?? 18);
  } else if (totalHsnTaxable > 0) {
    detectedTaxable = Math.round(totalHsnTaxable * 100) / 100;
    detectedGstPercent = totalTax > 0 ? sanitizeGstRate((totalTax / totalHsnTaxable) * 100, explicitTaxPct ?? 18) : (explicitTaxPct ?? 18);
  } else if (grandTotal > 0) {
    if (totalTax > 0 && grandTotal > totalTax) {
      detectedTaxable = Math.round((grandTotal - totalTax - roundOff) * 100) / 100;
      detectedGstPercent = sanitizeGstRate((totalTax / Math.max(1, detectedTaxable)) * 100, explicitTaxPct ?? 18);
    } else {
      detectedGstPercent = explicitTaxPct ?? 18;
      detectedTaxable = Math.round(((grandTotal - roundOff) / (1 + detectedGstPercent / 100)) * 100) / 100;
    }
  }

  return {
    supplierName,
    supplierGstin,
    supplierAddress: '',
    buyerName: entities.buyerName,
    buyerGstin: entities.buyerGstin,
    supplierInvoiceNo,
    invoiceDate,
    dueDate: invoiceDate,
    items: parsedItems,
    additionalCharges,
    roundOff,
    detectedTaxable: Math.max(0, detectedTaxable),
    detectedGstPercent,
    detectedGrandTotal: grandTotal > 0 ? grandTotal : Math.round((Math.max(0, detectedTaxable) * (1 + detectedGstPercent / 100) + roundOff) * 100) / 100,
    notes: grandTotal > 0
      ? `Imported locally from PDF (Detected Grand Total: ₹${grandTotal.toLocaleString('en-IN')})`
      : 'Imported locally from Purchase Bill PDF'
  };
}

export const PurchaseBillPDFImporter: React.FC<PurchaseBillPDFImporterProps> = ({
  data,
  isHindi,
  mode = 'PURCHASE',
  allowBatchAndRapidGrid = true,
  activeUserRole = 'ADMIN',
  allowAiScanner = true,
  aiScannerLockReason = 'NONE',
  onUpgradePlan,
  onScanVaultUpdated,
  onRecordAuditLog,
  onAddParty,
  onAddItem,
  onImportComplete,
  onBatchImportComplete,
  onClose
}) => {
  const isSalesMode = mode === 'SALES';
  const partyLabel = isSalesMode ? (isHindi ? 'ग्राहक (Customer)' : 'Customer') : (isHindi ? 'सप्लायर / वेंडर (Vendor)' : 'Supplier / Vendor');
  const docLabel = isSalesMode ? (isHindi ? 'सेल इनवॉइस' : 'Sales Invoice') : (isHindi ? 'परचेज बिल' : 'Purchase Bill');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const batchAddInputRef = useRef<HTMLInputElement>(null);
  const lastUploadedFileRef = useRef<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorMeta, setErrorMeta] = useState<ScanDiagnosticError | null>(null);
  const [extractionFailed, setExtractionFailed] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const activeScanIdRef = useRef<string | null>(null);
  const [localScans, setLocalScans] = useState<TempScanVaultRecord[]>([]);

  const fyRangeForDefaults = getFinancialYearRange(data.company.financialYearStart);
  const todayIsoDefault = new Date().toISOString().split('T')[0];
  const activeDefaultDate = isDateInFinancialYear(todayIsoDefault, fyRangeForDefaults.fyStart)
    ? todayIsoDefault
    : fyRangeForDefaults.fyEnd;

  // Multi-Tab + Batch Queue (Up to 25 PDFs/Photos) + Rapid Month-End Entry Grid States
  const [importerTab, setImporterTab] = useState<'BULK_SCAN' | 'RAPID_GRID'>('BULK_SCAN');
  const [isDragOver, setIsDragOver] = useState(false);
  const [batchRows, setBatchRows] = useState<BatchQueuedBill[]>([]);
  const [batchScanning, setBatchScanning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; fileName: string } | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchSaving, setBatchSaving] = useState(false);
  const [previewBatchRow, setPreviewBatchRow] = useState<BatchQueuedBill | null>(null);
  const [editingBatchRowId, setEditingBatchRowId] = useState<string | null>(null);
  const batchPreviewUrlsRef = useRef<string[]>([]);

  const createBlankRapidRow = useCallback((dateVal: string, gstVal: number): RapidGridRow => ({
    id: `rapid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    date: dateVal,
    billNo: '',
    partyName: '',
    gstin: '',
    taxableAmount: '',
    gstPercent: gstVal,
  }), []);

  const [rapidDefaultDate, setRapidDefaultDate] = useState<string>(activeDefaultDate);
  const [rapidDefaultGst, setRapidDefaultGst] = useState<number>(18);
  const [rapidRows, setRapidRows] = useState<RapidGridRow[]>(() =>
    Array.from({ length: 6 }, () => ({
      id: `rapid_init_${Math.random().toString(36).slice(2, 9)}`,
      date: activeDefaultDate,
      billNo: '',
      partyName: '',
      gstin: '',
      taxableAmount: '',
      gstPercent: 18,
    }))
  );
  const [rapidError, setRapidError] = useState<string | null>(null);
  const [rapidSaving, setRapidSaving] = useState(false);
  const rapidBillNoInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const modeFilteredParties = useMemo(
    () =>
      (data.parties || []).filter((p) =>
        isSalesMode ? p.type !== 'VENDOR' : p.type === 'VENDOR' || p.type === 'BOTH'
      ),
    [data.parties, isSalesMode]
  );

  useEffect(() => {
    return () => {
      batchPreviewUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
      batchPreviewUrlsRef.current = [];
    };
  }, []);

  const purgeCurrentPurchaseScan = useCallback(async () => {
    const currentId = activeScanIdRef.current;
    activeScanIdRef.current = null;
    setActiveScanId(null);
    setLocalScans([]);
    if (currentId) {
      await deleteTempScanById(currentId);
    }
    await purgeTempScansBySource('PURCHASE_SCAN');
    onScanVaultUpdated?.();
  }, [onScanVaultUpdated]);

  useEffect(() => {
    void purgeTempScansBySource('PURCHASE_SCAN').then((purgedCount) => {
      if (purgedCount > 0) {
        onScanVaultUpdated?.();
      }
    });
    return () => {
      const leftoverId = activeScanIdRef.current;
      if (leftoverId) {
        activeScanIdRef.current = null;
        void deleteTempScanById(leftoverId);
        void purgeTempScansBySource('PURCHASE_SCAN');
        onScanVaultUpdated?.();
      }
    };
  }, [onScanVaultUpdated]);

  // Verification & Edit State
  const [reviewData, setReviewData] = useState<ReviewBillData | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [parseSource, setParseSource] = useState<'LOCAL_PDF' | 'LOCAL_OCR' | 'AI_VISION' | 'MANUAL_FALLBACK' | null>(null);
  const [aiFallbackNotice, setAiFallbackNotice] = useState<string | null>(null);
  const [ocrRawText, setOcrRawText] = useState<string>('');
  const [showOcrText, setShowOcrText] = useState(false);
  const [attachedPreviewUrl, setAttachedPreviewUrl] = useState<string | null>(null);
  const [attachedPreviewIsPdf, setAttachedPreviewIsPdf] = useState(false);
  const [showBillPreview, setShowBillPreview] = useState(false);
  const previewUrlRef = useRef<string | null>(null);

  const setNewPreviewFile = useCallback((file: File | null, isPdfFile: boolean) => {
    if (previewUrlRef.current) {
      try {
        URL.revokeObjectURL(previewUrlRef.current);
      } catch {
        // ignore
      }
      previewUrlRef.current = null;
    }
    if (file && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const nextUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextUrl;
      setAttachedPreviewUrl(nextUrl);
      setAttachedPreviewIsPdf(isPdfFile);
    } else {
      setAttachedPreviewUrl(null);
      setAttachedPreviewIsPdf(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        try {
          URL.revokeObjectURL(previewUrlRef.current);
        } catch {
          // ignore
        }
        previewUrlRef.current = null;
      }
    };
  }, []);

  // Buyer-Company Mismatch Guard & Admin / Preview Override State
  const isAdminUser = normalizeUserRole(activeUserRole) === 'ADMIN';
  const activeUserEmail = auth.currentUser?.email || '';
  const isWorkspaceDemoMode = Boolean(
    data.company?.isDemoMode ||
      normalizeGstinValue(data.company?.gstin) === '07AAAAA0000A1Z4' ||
      (data.items || []).some((it: any) => it?.isDemoData === true)
  );
  const previewAccountPolicy = isPreviewAllowedAccount({
    userEmail: activeUserEmail,
    isDemoMode: isWorkspaceDemoMode,
    activeCompany: data.company
  });
  const [mismatchDialogVerification, setMismatchDialogVerification] =
    useState<PurchaseBuyerVerificationResult | null>(null);
  const [pendingMismatchReview, setPendingMismatchReview] = useState<ReviewBillData | null>(null);
  const [overrideConfirmed, setOverrideConfirmed] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [adminOverrideRecord, setAdminOverrideRecord] = useState<{
    overriddenByRole: string;
    reason: string;
    verifiedAtIso: string;
  } | null>(null);

  const fyRange = getFinancialYearRange(data.company.financialYearStart);
  const isReviewDateInFY = reviewData ? isDateInFinancialYear(reviewData.invoiceDate, fyRange.fyStart) : true;
  const liveBuyerVerification = !isSalesMode && reviewData
    ? verifyPurchaseInvoiceBuyer({
        buyerName: reviewData.buyerName,
        buyerGstin: reviewData.buyerGstin,
        activeCompany: data.company,
        userEmail: activeUserEmail,
        isDemoMode: isWorkspaceDemoMode
      })
    : null;

  const adaptReviewForMode = useCallback(
    (raw: ReviewBillData): ReviewBillData => {
      if (!isSalesMode) return raw;
      const compNameNorm = String(data.company?.name || '').trim().toLowerCase();
      const suppNorm = String(raw.supplierName || '').trim().toLowerCase();
      const fallbackPartyName =
        raw.buyerName && raw.buyerName.trim()
          ? raw.buyerName.trim()
          : suppNorm && compNameNorm && !suppNorm.includes(compNameNorm) && !compNameNorm.includes(suppNorm)
            ? raw.supplierName.trim()
            : '';
      const compGstinNorm = normalizeGstinValue(data.company?.gstin);
      const rawSuppGstin = normalizeGstinValue(raw.supplierGstin);
      const fallbackPartyGstin =
        raw.buyerGstin && normalizeGstinValue(raw.buyerGstin) !== compGstinNorm
          ? normalizeGstinValue(raw.buyerGstin)
          : rawSuppGstin && rawSuppGstin !== compGstinNorm
            ? rawSuppGstin
            : '';
      return {
        ...raw,
        supplierName: fallbackPartyName,
        supplierGstin: fallbackPartyGstin,
        buyerName: data.company?.name || raw.buyerName || '',
        buyerGstin: compGstinNorm || raw.buyerGstin || '',
        notes: raw.notes
          ? raw.notes.replace(/Purchase Bill/gi, 'Sales Invoice')
          : 'Imported via AI Sales Bill Scanner',
      };
    },
    [isSalesMode, data.company?.name, data.company?.gstin]
  );

  const processPurchaseFile = async (file: File, options?: { forceAi?: boolean; forceOcr?: boolean }) => {
    const forceAi = Boolean(options?.forceAi);
    const forceOcr = Boolean(options?.forceOcr);
    const previousReview = reviewData;
    const previousSource = parseSource;
    lastUploadedFileRef.current = file;
    setFileName(file.name);
    setLoading(true);
    setErrorMsg(null);
    setErrorMeta(null);
    setExtractionFailed(false);
    setAiFallbackNotice(null);
    if (!forceAi) {
      setOcrRawText('');
      setShowOcrText(false);
    }
    setStatusMsg(
      forceAi
        ? (isHindi ? 'वैकल्पिक AI एन्हांसमेंट चल रहा है...' : 'Enhancing bill fields with optional server AI...')
        : forceOcr
          ? (isHindi ? 'ऑफ़लाइन OCR (tesseract.js) से बिल पढ़ा जा रहा है...' : 'Running 100% offline OCR (tesseract.js)...')
          : (isHindi ? 'फ़ाइल स्थानीय रूप से पढ़ी जा रही है (0 AI कोटा)...' : 'Extracting PDF text & table layout locally (0 AI quota)...')
    );

    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type.includes('pdf');
      const mimeType = file.type || (isPdf ? 'application/pdf' : 'image/png');
      setNewPreviewFile(file, isPdf);

      // Replace any previous unsaved scan so temporary PDFs never accumulate in browser storage
      await purgeCurrentPurchaseScan();

      // Store raw file strictly locally in IndexedDB/memory (zero cloud upload)
      const stored = await storeTempScanFile({
        fileName: file.name,
        mimeType,
        sizeBytes: file.size,
        source: 'PURCHASE_SCAN',
        blob: file,
      });
      activeScanIdRef.current = stored.id;
      setActiveScanId(stored.id);
      setLocalScans([stored]);
      onScanVaultUpdated?.();

      const arrayBuffer = await file.arrayBuffer();

      // Convert arrayBuffer to Base64 safely in chunks
      const base64 = uint8ToBase64(new Uint8Array(arrayBuffer));

      let pdfText = '';
      const pageTexts: string[] = [];
      const pageImages: string[] = [];
      let sendBase64 = base64;
      let sendMimeType = mimeType;
      let localPdfDoc: any = null;

      // Helper to render PDF pages on demand for offline OCR or large-file AI scan
      const ensurePdfPagesRendered = async (maxPages: number, scaleOverride?: number) => {
        if (!localPdfDoc || pageImages.length > 0) return;
        const count = Math.min(localPdfDoc.numPages || 0, maxPages);
        const renderScale = scaleOverride ?? (count > 2 ? 1.6 : 2.0);
        const jpegQuality = 0.86;
        if (count > 0) {
          setStatusMsg(
            isHindi
              ? `${count} स्कैन पेज तैयार हो रहे हैं...`
              : `Rendering ${count} scanned PDF page(s) locally...`
          );
        }
        for (let p = 1; p <= count; p++) {
          try {
            const page = await localPdfDoc.getPage(p);
            const viewport = page.getViewport({ scale: renderScale });
            const rawCanvas = document.createElement('canvas');
            const rawCtx = rawCanvas.getContext('2d');
            if (!rawCtx) continue;
            rawCanvas.width = viewport.width;
            rawCanvas.height = viewport.height;
            rawCtx.fillStyle = '#ffffff';
            rawCtx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
            await page.render({ canvasContext: rawCtx, viewport, canvas: rawCanvas }).promise;
            const renderedDataUrl = rawCanvas.toDataURL('image/jpeg', jpegQuality);
            if (renderedDataUrl && renderedDataUrl.includes(',')) {
              pageImages.push(renderedDataUrl);
            }
          } catch (renderErr) {
            console.warn(`PDF page ${p} canvas rendering warning:`, renderErr);
          }
        }
      };

      // Extract raw text with X/Y layout across ALL pages locally first (pdfjs-dist)
      if (isPdf) {
        sendMimeType = 'application/pdf';
        const sendRawPdf = base64.length <= 14_000_000;
        sendBase64 = sendRawPdf ? base64 : '';

        try {
          if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions.workerSrc !== pdfjsWorker) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;
          }
          let pdfDoc: any;
          try {
            const loadingTask = pdfjsLib.getDocument({
              data: arrayBuffer.slice(0),
              standardFontDataUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/standard_fonts/'
            });
            pdfDoc = await loadingTask.promise;
          } catch {
            // Safe offline fallback if standardFontDataUrl cannot be fetched
            const fallbackTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer.slice(0)) });
            pdfDoc = await fallbackTask.promise;
          }
          localPdfDoc = pdfDoc;

          for (let p = 1; p <= pdfDoc.numPages; p++) {
            const page = await pdfDoc.getPage(p);
            const textContent = await page.getTextContent();
            const pageText = extractPdfPageTextWithLines(textContent.items as any[]);
            pageTexts.push(pageText);
            pdfText += pageText + '\n';
          }
        } catch (pdfErr) {
          console.warn('PDF text/canvas extraction warning:', pdfErr);
        }
      } else {
        const lowName = file.name.toLowerCase();
        if (lowName.endsWith('.jpg') || lowName.endsWith('.jpeg')) sendMimeType = 'image/jpeg';
        else if (lowName.endsWith('.png')) sendMimeType = 'image/png';
        else if (lowName.endsWith('.webp')) sendMimeType = 'image/webp';
        else if (lowName.endsWith('.heic') || lowName.endsWith('.heif')) sendMimeType = 'image/jpeg';
        else sendMimeType = mimeType || 'image/jpeg';
        const optimized = await compressImageDataUrlIfLarge(file, base64, sendMimeType);
        sendBase64 = optimized.base64;
        sendMimeType = optimized.mimeType;
        pageImages.push(optimized.dataUrl);
      }

      let parsed: ReviewBillData | null = null;
      let resolvedSource: 'LOCAL_PDF' | 'LOCAL_OCR' | 'AI_VISION' | 'MANUAL_FALLBACK' = 'LOCAL_PDF';
      const primaryEndpointUrl = resolvePurchaseParseEndpoint();
      const hasSelectablePdfText = isPdf && pdfText.trim().length > 40;
      const localPdfParsed = pdfText.trim() ? parseInvoiceTextLocally(pdfText, file.name) : null;
      let localFallback: ReviewBillData | null = localPdfParsed;
      let lastScanError: ScanDiagnosticError | null = null;
      let ocrNoticeNote = '';

      // 1. LOCAL-FIRST DETERMINISTIC PDF PARSE (ZERO Gemini API Calls & ZERO HTTP 429 on Digital PDFs!)
      if (hasSelectablePdfText && !forceAi && !forceOcr && localPdfParsed && localPdfParsed.items.length > 0) {
        parsed = localPdfParsed;
        resolvedSource = 'LOCAL_PDF';
        setStatusMsg(
          isHindi
            ? `लोकल PDF पार्सर से ${localPdfParsed.items.length} आइटम तुरंत निकाले गए (0 AI कोटा खर्च)!`
            : `Extracted ${localPdfParsed.items.length} line item(s) locally — 0 AI quota used!`
        );
      }

      // 2. 100% OFFLINE LOCAL OCR (tesseract.js) FOR JPG/PNG/WEBP & SCANNED/IMAGE-ONLY PDFs
      //    Dual-pass: Pass 1 soft grayscale autocontrast (best for WhatsApp JPEGs), Pass 2 adaptive threshold (best for faded scans)
      const shouldRunOfflineOcr = !parsed && !forceAi && (!isPdf || forceOcr || pdfText.trim().length <= 180);
      if (shouldRunOfflineOcr) {
        if (isPdf && pageImages.length === 0) {
          await ensurePdfPagesRendered(4);
        }
        if (pageImages.length > 0) {
          setStatusMsg(
            isHindi
              ? 'ऑफ़लाइन OCR (tesseract.js) शुरू हो रहा है — कोई API कोटा नहीं लगेगा...'
              : 'Starting 100% offline OCR (tesseract.js) — zero API quota used...'
          );
          const buildMergedDraft = (ocrText: string): ReviewBillData => {
            const ocrParsed = parseInvoiceTextLocally(ocrText, file.name);
            return {
              ...ocrParsed,
              supplierName: ocrParsed.supplierName || localPdfParsed?.supplierName || '',
              supplierGstin: ocrParsed.supplierGstin || localPdfParsed?.supplierGstin || '',
              buyerName: ocrParsed.buyerName || localPdfParsed?.buyerName || '',
              buyerGstin: ocrParsed.buyerGstin || localPdfParsed?.buyerGstin || '',
              supplierInvoiceNo:
                ocrParsed.supplierInvoiceNo && !ocrParsed.supplierInvoiceNo.startsWith('BILL-')
                  ? ocrParsed.supplierInvoiceNo
                  : (localPdfParsed?.supplierInvoiceNo || ocrParsed.supplierInvoiceNo),
              invoiceDate: ocrParsed.invoiceDate || localPdfParsed?.invoiceDate || '',
              dueDate: ocrParsed.dueDate || localPdfParsed?.dueDate || '',
              additionalCharges:
                ocrParsed.additionalCharges.length > 0
                  ? ocrParsed.additionalCharges
                  : (localPdfParsed?.additionalCharges || []),
              roundOff: ocrParsed.roundOff || localPdfParsed?.roundOff || 0,
              notes: ocrParsed.notes
                ? ocrParsed.notes.replace('Imported locally from PDF', 'Extracted via Offline OCR')
                : 'Extracted locally via Offline OCR (tesseract.js)',
            };
          };

          const ocrPass1 = await runLocalOfflineOcr(
            pageImages,
            (pIdx, total, pct) => {
              setStatusMsg(
                isHindi
                  ? `ऑफ़लाइन OCR पास 1/2 (पेज ${pIdx + 1}/${total} — ${pct}%) • 0 AI कोटा`
                  : `Offline OCR pass 1/2 (page ${pIdx + 1}/${total} — ${pct}%) • 0 AI quota`
              );
            },
            'grayscale'
          );

          let bestOcrResult = ocrPass1;
          let bestDraft: ReviewBillData | null =
            ocrPass1.ok && ocrPass1.text.trim() ? buildMergedDraft(ocrPass1.text) : null;

          // Automatically retry with high-contrast adaptive threshold if pass 1 missed line items
          if (!bestDraft || bestDraft.items.length === 0) {
            const ocrPass2 = await runLocalOfflineOcr(
              pageImages,
              (pIdx, total, pct) => {
                setStatusMsg(
                  isHindi
                    ? `ऑफ़लाइन OCR पास 2/2 (हाई-कंट्रास्ट, पेज ${pIdx + 1}/${total} — ${pct}%)`
                    : `Offline OCR pass 2/2 (high-contrast, page ${pIdx + 1}/${total} — ${pct}%)`
                );
              },
              'threshold'
            );
            if (ocrPass2.ok && ocrPass2.text.trim()) {
              const draft2 = buildMergedDraft(ocrPass2.text);
              if (
                !bestDraft ||
                draft2.items.length > bestDraft.items.length ||
                (draft2.items.length === bestDraft.items.length &&
                  (draft2.supplierGstin && !bestDraft.supplierGstin ||
                    (draft2.supplierInvoiceNo && !draft2.supplierInvoiceNo.startsWith('BILL-') && bestDraft.supplierInvoiceNo.startsWith('BILL-'))))
              ) {
                bestOcrResult = ocrPass2;
                bestDraft = draft2;
              }
            }
          }

          if (bestOcrResult.ok && bestOcrResult.text.trim() && bestDraft) {
            setOcrRawText(bestOcrResult.text);
            localFallback = bestDraft;
            if (bestDraft.items.length > 0) {
              parsed = bestDraft;
              resolvedSource = 'LOCAL_OCR';
              setStatusMsg(
                isHindi
                  ? `ऑफ़लाइन OCR से ${bestDraft.items.length} आइटम निकाले गए (0 AI कोटा खर्च)!`
                  : `Offline OCR extracted ${bestDraft.items.length} item(s) — 0 AI quota used!`
              );
            } else {
              ocrNoticeNote = isHindi
                ? 'ऑफ़लाइन OCR ने टेक्स्ट पढ़ लिया (ऊपर "OCR टेक्स्ट देखें" पर क्लिक करें), पर साफ़ आइटम पंक्तियाँ नहीं मिलीं — कृपया संलग्न बिल देखकर आइटम जोड़ें।'
                : 'Offline OCR read the bill text (click "View OCR Text" above), though table rows were unclear on this photo — review pre-filled headers alongside the attached image.';
            }
          } else if (!bestOcrResult.ok && bestOcrResult.error) {
            ocrNoticeNote = bestOcrResult.error;
          }
        }
      }

      // 3. OPTIONAL Server-Side AI Enhancement ONLY when explicitly clicked ("Enhance with AI")
      //    OR as a silent bonus rescue when OCR/PDF extracted 0 items and device is online
      const shouldCallServerAi = !parsed && (forceAi || (!forceOcr && typeof navigator !== 'undefined' && navigator.onLine !== false));
      if (shouldCallServerAi) {
        if (isPdf && !sendBase64 && pageImages.length === 0) {
          await ensurePdfPagesRendered(8, localPdfDoc?.numPages > 4 ? 1.4 : 1.75);
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          lastScanError = classifyScanFailure({ isOffline: true, isHindi });
        } else {
          let tries = 0;
          const maxTries = 2;
          let shouldFallbackToRender = false;

          while (tries < maxTries && !parsed) {
            tries++;
            setStatusMsg(
              tries > 1
                ? (isHindi ? 'AI एक्सट्रैक्शन पुनः प्रयास (Retry 2/2)...' : 'Retrying AI invoice extraction (Attempt 2/2)...')
                : (isHindi ? 'AI द्वारा स्कैन छवि से आइटम और गणित सत्यापित हो रहे हैं...' : 'Extracting scanned bill items & verifying math with AI...')
            );

          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), 60000);
          const targetEndpoint =
            tries === 2 && shouldFallbackToRender
              ? `${LIVE_RENDER_BACKEND_URL}/api/parse-purchase-bill`
              : primaryEndpointUrl;

          try {
            const apiRes = await fetch(targetEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                fileBase64: sendBase64,
                mimeType: sendMimeType,
                pageImages,
                text: pdfText,
                pageTexts
              })
            });

            if (!apiRes.ok) {
              let errJson: any = null;
              let errText = '';
              try {
                errText = await apiRes.text();
                errJson = errText ? JSON.parse(errText) : null;
              } catch {
                // non-JSON proxy/server error body
              }

              lastScanError = classifyScanFailure({
                code: errJson?.errorCode,
                status: apiRes.status,
                rawMessage: errJson?.error || errJson?.message || (errText && errText.length < 220 && !errText.trim().startsWith('<') ? errText.trim() : `HTTP ${apiRes.status} ${apiRes.statusText}`),
                endpoint: targetEndpoint,
                isHindi,
              });

              if (apiRes.status === 404 || apiRes.status === 405 || apiRes.status >= 502) {
                shouldFallbackToRender = true;
              }
              if (!lastScanError.retryable && !shouldFallbackToRender) {
                break;
              }
              continue;
            }

            let apiJson: any = null;
            try {
              apiJson = await apiRes.json();
            } catch {
              lastScanError = classifyScanFailure({
                code: 'INVALID_RESPONSE',
                status: apiRes.status,
                rawMessage: 'Invalid Response: Server returned non-JSON data.',
                endpoint: targetEndpoint,
                isHindi,
              });
              continue;
            }

            if (!apiJson?.success || !apiJson?.data) {
              lastScanError = classifyScanFailure({
                code: apiJson?.errorCode || 'INVALID_RESPONSE',
                status: apiRes.status,
                rawMessage: apiJson?.error || 'Server returned an unsuccessful extraction response.',
                endpoint: targetEndpoint,
                isHindi,
              });
              if (!lastScanError.retryable) break;
              continue;
            }

            if (apiJson.success && apiJson.data) {
              const serverData = apiJson.data;
              const textEntities = pdfText.trim()
                ? extractSupplierAndBuyerFromInvoiceText(pdfText)
                : { supplierName: '', supplierGstin: '', buyerName: '', buyerGstin: '' };

              // Vendor Name (strictly reject IRN / Ack No / Ack Date / Tax Invoice / e-Invoice / fake placeholders)
              let supplierName = String(serverData.vendorName || serverData.supplierName || '').trim();
              if (!supplierName || isInvalidSupplierName(supplierName)) {
                supplierName = textEntities.supplierName || '';
              }

              // Supplier Invoice No
              let supplierInvoiceNo = String(serverData.invoiceNumber || serverData.supplierInvoiceNo || '').trim();
              if (!supplierInvoiceNo || isInvalidInvoiceNoToken(supplierInvoiceNo, supplierName)) {
                supplierInvoiceNo = localFallback?.supplierInvoiceNo || `INV-${Date.now().toString().slice(-6)}`;
              }

              const parsedItems: ReviewItem[] = [];
              const parsedCharges: ReviewAdditionalCharge[] = [];

              if (Array.isArray(serverData.additionalCharges)) {
                serverData.additionalCharges.forEach((ch: any, idx: number) => {
                  const desc = String(ch.description || '').trim();
                  const amt = Number(ch.amount) || 0;
                  if (desc && amt > 0) {
                    const rawChargeGst =
                      ch.gstPercent !== undefined && ch.gstPercent !== null && String(ch.gstPercent).trim() !== ''
                        ? ch.gstPercent
                        : ch.taxRate;
                    parsedCharges.push({
                      id: 'charge_' + Date.now() + '_' + idx,
                      description: desc,
                      amount: amt,
                      gstPercent: sanitizeGstRate(rawChargeGst, 18)
                    });
                  }
                });
              }

              (serverData.items || []).forEach((it: any, idx: number) => {
                let qty = Number(it.quantity);
                let rate = Number(it.rate);
                const disc = Math.min(99.9, Math.max(0, Number(it.discountPercent) || 0));
                const taxableAmount = Number(it.taxableAmount);

                if (!Number.isFinite(qty) || qty <= 0) qty = 1;
                if (!Number.isFinite(rate) || rate < 0) rate = 0;

                // Client safeguard verifying Qty * Rate = Taxable
                if (Number.isFinite(taxableAmount) && taxableAmount > 0 && qty > 0) {
                  const factor = qty * (1 - disc / 100);
                  const expected = factor * rate;
                  if ((rate === 0 || Math.abs(expected - taxableAmount) > Math.max(1.5, taxableAmount * 0.02)) && factor > 0) {
                    rate = Math.round((taxableAmount / factor) * 100) / 100;
                  }
                }

                const itemName = String(it.description || it.itemName || '').trim();
                if (!itemName || /^(?:goods purchase item|tax_invoice)$/i.test(itemName)) {
                  return;
                }

                const rawItemGst =
                  it.gstPercent !== undefined && it.gstPercent !== null && String(it.gstPercent).trim() !== ''
                    ? it.gstPercent
                    : it.taxRate;
                const cleanGst = sanitizeGstRate(rawItemGst, 18);

                const isExtraCharge = /freight|cartage|transport|hamali|loading|unloading|packaging|insurance|handling charges/i.test(itemName);
                if (isExtraCharge) {
                  parsedCharges.push({
                    id: 'charge_' + Date.now() + '_' + idx,
                    description: itemName,
                    amount: Math.round(rate * qty * 100) / 100,
                    gstPercent: cleanGst
                  });
                } else {
                  parsedItems.push({
                    id: 'item_' + (parsedItems.length + 1),
                    itemName,
                    hsnSacCode: String(it.hsn || it.hsnSacCode || '').trim(),
                    quantity: qty,
                    unit: String(it.unit || 'PCS').toUpperCase(),
                    rate,
                    discountPercent: disc,
                    taxRate: cleanGst
                  });
                }
              });

              // Require at least 1 real item (never inject fake ₹1,000 item!)
              if (parsedItems.length > 0) {
                let extractedRoundOff = Number(serverData.roundOff) || 0;
                const extractedGrandTotal = Number(serverData.grandTotal) || 0;

                if (!extractedRoundOff && extractedGrandTotal > 0) {
                  let subSum = 0;
                  let taxSum = 0;
                  parsedItems.forEach((it) => {
                    const gross = it.quantity * it.rate;
                    const net = gross - gross * (it.discountPercent / 100);
                    subSum += net;
                    taxSum += net * (it.taxRate / 100);
                  });
                  parsedCharges.forEach((ch) => {
                    subSum += ch.amount;
                    taxSum += ch.amount * (ch.gstPercent / 100);
                  });
                  const calcTotal = subSum + taxSum;
                  const diff = Math.round((extractedGrandTotal - calcTotal) * 100) / 100;
                  if (Math.abs(diff) > 0.001 && Math.abs(diff) < 25) {
                    extractedRoundOff = diff;
                  }
                }

                const extractedSupplierGstin = String(serverData.gstin || serverData.supplierGstin || textEntities.supplierGstin || '').toUpperCase().trim();
                const rawBuyerGstin = String(serverData.buyerGstin || serverData.billedToGstin || serverData.customerGstin || textEntities.buyerGstin || '').toUpperCase().trim();
                let extractedBuyerName = String(serverData.buyerName || serverData.billedToName || serverData.customerName || '').trim();
                if (
                  !extractedBuyerName ||
                  /^(?:buyer\s*['’]?\s*s\s*order\s*no|['’]s\s*order\s*no|dated?|delivery\s*note|dispatched?|destination|terms\s*of\s*delivery)/i.test(extractedBuyerName)
                ) {
                  extractedBuyerName = textEntities.buyerName || '';
                }

                const resolvedInvoiceDate =
                  parseFlexibleInvoiceDate(serverData.invoiceDate) ||
                  localFallback?.invoiceDate ||
                  new Date().toISOString().split('T')[0];
                const resolvedDueDate =
                  parseFlexibleInvoiceDate(serverData.dueDate || serverData.invoiceDate) ||
                  resolvedInvoiceDate;

                parsed = {
                  supplierName,
                  supplierGstin: extractedSupplierGstin,
                  supplierAddress: String(serverData.supplierAddress || '').trim(),
                  buyerName: extractedBuyerName,
                  buyerGstin: rawBuyerGstin && rawBuyerGstin !== extractedSupplierGstin ? rawBuyerGstin : '',
                  supplierInvoiceNo,
                  invoiceDate: resolvedInvoiceDate,
                  dueDate: resolvedDueDate,
                  items: parsedItems,
                  additionalCharges: parsedCharges,
                  roundOff: extractedRoundOff,
                  notes: 'Extracted from Invoice via HisabVeda Intelligent OCR Engine'
                };
              } else {
                lastScanError = classifyScanFailure({
                  code: 'EMPTY_EXTRACTION',
                  isHindi,
                });
              }
            }
          } catch (srvErr: any) {
            shouldFallbackToRender = true;
            const isAbort = srvErr?.name === 'AbortError';
            lastScanError = classifyScanFailure({
              code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
              isTimeout: isAbort,
              rawMessage: srvErr?.message || String(srvErr || ''),
              endpoint: targetEndpoint,
              isHindi,
            });
            console.warn(`Server side purchase bill parse try ${tries} warning:`, srvErr);
          } finally {
            window.clearTimeout(timeoutId);
          }
        }
        }
        if (parsed) {
          resolvedSource = 'AI_VISION';
        }
      }

      // 4. Non-destructive restore if user clicked "Enhance with AI" and AI returned HTTP 429 / offline
      if (!parsed && forceAi && previousReview && previousReview.items.length > 0) {
        const errHint = lastScanError ? ` (${lastScanError.label})` : '';
        setParseSource(previousSource || 'LOCAL_PDF');
        setAiFallbackNotice(
          isHindi
            ? `AI एन्हांसमेंट अस्थायी रूप से उपलब्ध नहीं${errHint} — आपका ऑफ़लाइन निकाला गया बिल डेटा पूरी तरह सुरक्षित है।`
            : `AI enhancement unavailable${errHint} — your offline-extracted bill fields are kept intact.`
        );
        setErrorMeta(null);
        setErrorMsg(null);
        setExtractionFailed(false);
        return;
      }

      // 5. Local Multi-Page PDF Text Fallback if AI failed and local text had items
      if (!parsed && localFallback && localFallback.items.length > 0) {
        parsed = localFallback;
        resolvedSource = isPdf && localPdfParsed && localPdfParsed.items.length > 0 ? 'LOCAL_PDF' : 'LOCAL_OCR';
        if (lastScanError) {
          setAiFallbackNotice(
            isHindi
              ? `AI उपलब्ध नहीं (${lastScanError.labelHi}) — ऑफ़लाइन लोकल पार्सर से डेटा तैयार किया गया (0 कोटा खर्च)।`
              : `AI unavailable (${lastScanError.label}) — offline local extraction kept (0 quota used).`
          );
        }
      }

      // 6. GRACEFUL NON-BLOCKING FALLBACK (Never trap user on a dead-end red error for 429/Offline/Image-only PDF!)
      if (!parsed || parsed.items.length === 0) {
        const finalErr =
          lastScanError ||
          classifyScanFailure({ code: 'EMPTY_EXTRACTION', isHindi });
        const todayIso = new Date().toISOString().split('T')[0];
        const starterBill: ReviewBillData = {
          supplierName: localFallback?.supplierName || '',
          supplierGstin: localFallback?.supplierGstin || '',
          supplierAddress: localFallback?.supplierAddress || '',
          buyerName: localFallback?.buyerName || '',
          buyerGstin: localFallback?.buyerGstin || '',
          supplierInvoiceNo: localFallback?.supplierInvoiceNo || `BILL-${Date.now().toString().slice(-6)}`,
          invoiceDate: localFallback?.invoiceDate || todayIso,
          dueDate: localFallback?.dueDate || todayIso,
          items: [
            {
              id: 'item_manual_1',
              itemName: '',
              hsnSacCode: '',
              quantity: 1,
              unit: 'PCS',
              rate: 0,
              discountPercent: 0,
              taxRate: 18,
            },
          ],
          additionalCharges: localFallback?.additionalCharges || [],
          roundOff: localFallback?.roundOff || 0,
          notes: localFallback?.notes || 'Entered manually alongside attached bill preview',
        };
        setParseSource('MANUAL_FALLBACK');
        setAiFallbackNotice(
          ocrNoticeNote
            ? `${ocrNoticeNote}${lastScanError ? ` (${lastScanError.label})` : ''}`
            : isHindi
              ? `${finalErr.labelHi}: ${finalErr.message} — नीचे संलग्न बिल देखकर तुरंत प्रविष्टि पूरी करें।`
              : `${finalErr.label}: ${finalErr.message} — editable entry grid opened with your attached bill preview so you are never blocked.`
        );
        setShowBillPreview(true);
        setErrorMeta(null);
        setErrorMsg(null);
        setExtractionFailed(false);
        setReviewData(starterBill);
        return;
      }

      setParseSource(resolvedSource);
      if (resolvedSource === 'LOCAL_PDF') {
        setShowBillPreview(false);
      } else if (resolvedSource === 'LOCAL_OCR') {
        // Show original photo/scan preview so user can quickly double-check OCR digits
        setShowBillPreview(true);
      }

      // Normalize extracted dates & inspect Financial Year immediately
      if (parsed.invoiceDate) {
        const normInv = parseFlexibleInvoiceDate(parsed.invoiceDate) || normalizeDateISO(parsed.invoiceDate);
        if (normInv) parsed.invoiceDate = normInv;
      }
      if (parsed.dueDate) {
        const normDue = parseFlexibleInvoiceDate(parsed.dueDate) || normalizeDateISO(parsed.dueDate);
        if (normDue) parsed.dueDate = normDue;
      }
      setValidationError(null);
      setAdminOverrideRecord(null);
      setOverrideConfirmed(false);
      setOverrideReason('');

      const adaptedParsed = adaptReviewForMode(parsed);

      // Check Buyer-Company Verification Guard before allowing import review (PURCHASE mode only)
      if (!isSalesMode) {
        const buyerCheck = verifyPurchaseInvoiceBuyer({
          buyerName: adaptedParsed.buyerName,
          buyerGstin: adaptedParsed.buyerGstin,
          activeCompany: data.company,
          userEmail: activeUserEmail,
          isDemoMode: isWorkspaceDemoMode
        });

        if (buyerCheck.status === 'MISMATCH') {
          if (buyerCheck.allowPreviewBypass) {
            setAdminOverrideRecord({
              overriddenByRole: buyerCheck.previewBypassMode || 'SUPER_ADMIN',
              reason: buyerCheck.previewBypassReason || 'Non-blocking preview import enabled for Super Admin / Demo mode',
              verifiedAtIso: new Date().toISOString()
            });
          } else {
            setReviewData(null);
            setPendingMismatchReview(adaptedParsed);
            setMismatchDialogVerification(buyerCheck);
            return;
          }
        }
      }

      // Transition to Review Screen
      setPendingMismatchReview(null);
      setMismatchDialogVerification(null);
      setExtractionFailed(false);
      setReviewData(adaptedParsed);

    } catch (err: any) {
      console.error('Purchase Bill AI Import Error:', err);
      const classified = classifyScanFailure({
        code: err?.errorCode,
        status: err?.status,
        isTimeout: err?.name === 'AbortError',
        rawMessage:
          err instanceof Error && err.message
            ? err.message
            : sanitizeUserErrorMessage(
                err,
                isHindi ? 'बिल पार्स नहीं हो सका। कृपया पुनः स्कैन करें या मैन्युअल एंट्री करें।' : 'Unable to parse bill. Please retry scan or enter manually.'
              ),
        isHindi,
      });
      setExtractionFailed(true);
      setErrorMeta(classified);
      setErrorMsg(classified.message);
    } finally {
      setLoading(false);
    }
  };

  // Extract a single file for Multi-File Batch Queue (uses PDF.js + 100% Offline Tesseract OCR + optional AI fallback)
  const extractBatchRowFromFile = async (file: File, rowId: string): Promise<Partial<BatchQueuedBill>> => {
    const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type.includes('pdf');
    const mimeType = file.type || (isPdf ? 'application/pdf' : 'image/jpeg');
    const arrayBuffer = await file.arrayBuffer();
    const base64 = uint8ToBase64(new Uint8Array(arrayBuffer));

    let pdfText = '';
    const pageTexts: string[] = [];
    const pageImages: string[] = [];
    let sendBase64 = base64;
    let sendMimeType = mimeType;
    let localPdfDoc: any = null;

    const ensurePdfRendered = async (maxPages: number) => {
      if (!localPdfDoc || pageImages.length > 0) return;
      const count = Math.min(localPdfDoc.numPages || 0, maxPages);
      for (let p = 1; p <= count; p++) {
        try {
          const page = await localPdfDoc.getPage(p);
          const viewport = page.getViewport({ scale: count > 2 ? 1.5 : 1.9 });
          const rawCanvas = document.createElement('canvas');
          const rawCtx = rawCanvas.getContext('2d');
          if (!rawCtx) continue;
          rawCanvas.width = viewport.width;
          rawCanvas.height = viewport.height;
          rawCtx.fillStyle = '#ffffff';
          rawCtx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
          await page.render({ canvasContext: rawCtx, viewport, canvas: rawCanvas }).promise;
          const renderedDataUrl = rawCanvas.toDataURL('image/jpeg', 0.85);
          if (renderedDataUrl && renderedDataUrl.includes(',')) {
            pageImages.push(renderedDataUrl);
          }
        } catch {
          // ignore render warning in batch mode
        }
      }
    };

    if (isPdf) {
      sendMimeType = 'application/pdf';
      sendBase64 = base64.length <= 14_000_000 ? base64 : '';
      try {
        if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions.workerSrc !== pdfjsWorker) {
          pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;
        }
        let pdfDoc: any;
        try {
          pdfDoc = await pdfjsLib.getDocument({
            data: arrayBuffer.slice(0),
            standardFontDataUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/standard_fonts/'
          }).promise;
        } catch {
          pdfDoc = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer.slice(0)) }).promise;
        }
        localPdfDoc = pdfDoc;
        for (let p = 1; p <= pdfDoc.numPages; p++) {
          const page = await pdfDoc.getPage(p);
          const textContent = await page.getTextContent();
          const pt = extractPdfPageTextWithLines(textContent.items as any[]);
          pageTexts.push(pt);
          pdfText += pt + '\n';
        }
      } catch {
        // ignore pdf parse error
      }
    } else {
      const optimized = await compressImageDataUrlIfLarge(file, base64, sendMimeType);
      sendBase64 = optimized.base64;
      sendMimeType = optimized.mimeType;
      pageImages.push(optimized.dataUrl);
    }

    const localPdfParsed = pdfText.trim() ? parseInvoiceTextLocally(pdfText, file.name) : null;
    let bestDraft: ReviewBillData | null = localPdfParsed;
    let resolvedSource: BatchQueuedBill['parseSource'] = 'LOCAL_PDF';
    let ocrText = '';

    const needsOcr = !isPdf || pdfText.trim().length <= 180 || !(localPdfParsed && localPdfParsed.items.length > 0 && (localPdfParsed.detectedTaxable || 0) > 0);
    if (needsOcr) {
      if (isPdf && pageImages.length === 0) {
        await ensurePdfRendered(3);
      }
      if (pageImages.length > 0) {
        const ocrPass1 = await runLocalOfflineOcr(
          pageImages,
          (_pIdx, _total, pct) => {
            setBatchProgress((prev) => prev ? { ...prev, fileName: `${file.name} (OCR ${pct}%)` } : prev);
          },
          'grayscale'
        );
        let bestOcr = ocrPass1;
        let ocrDraft = ocrPass1.ok && ocrPass1.text.trim() ? parseInvoiceTextLocally(ocrPass1.text, file.name) : null;
        if (!ocrDraft || (ocrDraft.items.length === 0 && !(ocrDraft.detectedTaxable && ocrDraft.detectedTaxable > 0))) {
          const ocrPass2 = await runLocalOfflineOcr(pageImages, undefined, 'threshold');
          if (ocrPass2.ok && ocrPass2.text.trim()) {
            const draft2 = parseInvoiceTextLocally(ocrPass2.text, file.name);
            if (!ocrDraft || draft2.items.length > ocrDraft.items.length || (draft2.detectedTaxable || 0) > (ocrDraft.detectedTaxable || 0)) {
              bestOcr = ocrPass2;
              ocrDraft = draft2;
            }
          }
        }
        if (bestOcr.ok && bestOcr.text.trim() && ocrDraft) {
          ocrText = bestOcr.text;
          bestDraft = {
            ...ocrDraft,
            supplierName: ocrDraft.supplierName || localPdfParsed?.supplierName || '',
            supplierGstin: ocrDraft.supplierGstin || localPdfParsed?.supplierGstin || '',
            buyerName: ocrDraft.buyerName || localPdfParsed?.buyerName || '',
            buyerGstin: ocrDraft.buyerGstin || localPdfParsed?.buyerGstin || '',
            supplierInvoiceNo:
              ocrDraft.supplierInvoiceNo && !ocrDraft.supplierInvoiceNo.startsWith('BILL-')
                ? ocrDraft.supplierInvoiceNo
                : (localPdfParsed?.supplierInvoiceNo || ocrDraft.supplierInvoiceNo),
            invoiceDate: ocrDraft.invoiceDate || localPdfParsed?.invoiceDate || activeDefaultDate,
          };
          resolvedSource = 'LOCAL_OCR';
        }
      }
    }

    // Silent server AI fallback ONLY if local PDF + Offline OCR extracted neither line items nor detected taxable amount
    const hasMeaningfulAmount = Boolean(bestDraft && (bestDraft.items.length > 0 || (bestDraft.detectedTaxable || 0) > 0));
    if (!hasMeaningfulAmount && typeof navigator !== 'undefined' && navigator.onLine !== false) {
      if (isPdf && !sendBase64 && pageImages.length === 0) {
        await ensurePdfRendered(4);
      }
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 35000);
      try {
        const res = await fetch(resolvePurchaseParseEndpoint(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ fileBase64: sendBase64, mimeType: sendMimeType, pageImages, text: pdfText, pageTexts })
        });
        if (res.ok) {
          const json = await res.json();
          if (json?.success && json?.data) {
            const sd = json.data;
            const srvItems: ReviewItem[] = (Array.isArray(sd.items) ? sd.items : [])
              .filter((it: any) => String(it.description || it.itemName || '').trim())
              .map((it: any, idx: number) => ({
                id: `bitem_${rowId}_${idx}`,
                itemName: String(it.description || it.itemName).trim(),
                hsnSacCode: String(it.hsn || it.hsnSacCode || '').trim(),
                quantity: Math.max(1, Number(it.quantity) || 1),
                unit: String(it.unit || 'PCS').toUpperCase(),
                rate: Number(it.rate) || Number(it.taxableAmount) || 0,
                discountPercent: Math.max(0, Number(it.discountPercent) || 0),
                taxRate: sanitizeGstRate(it.gstPercent ?? it.taxRate, 18),
              }));
            const srvTotal = Number(sd.grandTotal) || 0;
            const srvTaxable = srvItems.reduce((s, it) => s + it.quantity * it.rate * (1 - it.discountPercent / 100), 0) || (srvTotal > 0 ? Math.round((srvTotal / 1.18) * 100) / 100 : 0);
            const srvGst = srvItems[0]?.taxRate ?? 18;
            bestDraft = {
              supplierName: String(sd.vendorName || sd.supplierName || bestDraft?.supplierName || '').trim(),
              supplierGstin: String(sd.gstin || sd.supplierGstin || bestDraft?.supplierGstin || '').toUpperCase().trim(),
              supplierAddress: String(sd.supplierAddress || '').trim(),
              buyerName: String(sd.buyerName || sd.billedToName || sd.customerName || bestDraft?.buyerName || '').trim(),
              buyerGstin: String(sd.buyerGstin || sd.customerGstin || bestDraft?.buyerGstin || '').toUpperCase().trim(),
              supplierInvoiceNo: String(sd.invoiceNumber || sd.supplierInvoiceNo || bestDraft?.supplierInvoiceNo || '').trim(),
              invoiceDate: parseFlexibleInvoiceDate(sd.invoiceDate) || bestDraft?.invoiceDate || activeDefaultDate,
              dueDate: parseFlexibleInvoiceDate(sd.dueDate || sd.invoiceDate) || bestDraft?.invoiceDate || activeDefaultDate,
              items: srvItems,
              additionalCharges: [],
              roundOff: Number(sd.roundOff) || 0,
              detectedTaxable: Math.round(srvTaxable * 100) / 100,
              detectedGstPercent: srvGst,
              detectedGrandTotal: srvTotal || Math.round(srvTaxable * (1 + srvGst / 100) * 100) / 100,
              notes: 'Extracted via AI Vision Scanner',
            };
            resolvedSource = 'AI_VISION';
          }
        }
      } catch {
        // Silent non-blocking fallback to offline draft
      } finally {
        window.clearTimeout(timeoutId);
      }
    }

    const baseDraft: ReviewBillData = bestDraft || {
      supplierName: '',
      supplierGstin: '',
      supplierAddress: '',
      buyerName: '',
      buyerGstin: '',
      supplierInvoiceNo: `BILL-${Date.now().toString().slice(-5)}`,
      invoiceDate: activeDefaultDate,
      dueDate: activeDefaultDate,
      items: [],
      additionalCharges: [],
      roundOff: 0,
      detectedTaxable: 0,
      detectedGstPercent: 18,
      detectedGrandTotal: 0,
      notes: 'Manual review alongside attached bill image',
    };

    const adapted = adaptReviewForMode(baseDraft);
    const calcTotals = calculateTotals(adapted.items, adapted.additionalCharges, adapted.roundOff || 0);
    const finalTaxable =
      calcTotals.totalTaxable > 0
        ? calcTotals.totalTaxable
        : Math.max(0, Number(adapted.detectedTaxable) || 0);
    const finalGstPct =
      adapted.items.length > 0 && calcTotals.totalTaxable > 0
        ? sanitizeGstRate((calcTotals.totalTax / calcTotals.totalTaxable) * 100, adapted.detectedGstPercent ?? 18)
        : sanitizeGstRate(adapted.detectedGstPercent ?? 18, 18);
    const normDate = parseFlexibleInvoiceDate(adapted.invoiceDate) || normalizeDateISO(adapted.invoiceDate) || activeDefaultDate;
    const cleanInvNo = adapted.supplierInvoiceNo || `BILL-${Date.now().toString().slice(-5)}`;
    const cleanPartyName = adapted.supplierName || '';
    const isReady = Boolean(cleanPartyName.trim() && cleanInvNo.trim() && finalTaxable > 0 && isDateInFinancialYear(normDate, fyRange.fyStart));

    return {
      status: isReady ? 'READY' : 'NEEDS_REVIEW',
      parseSource: finalTaxable === 0 && !adapted.items.length ? 'MANUAL_FALLBACK' : resolvedSource,
      invoiceNo: cleanInvNo,
      date: normDate,
      partyName: cleanPartyName,
      gstin: adapted.supplierGstin || '',
      taxableAmount: Math.round(finalTaxable * 100) / 100,
      gstPercent: finalGstPct,
      roundOff: adapted.roundOff || 0,
      notes: adapted.notes || '',
      detailedReview: { ...adapted, invoiceDate: normDate, dueDate: normDate },
      detailedSignature: `${Math.round(finalTaxable * 100) / 100}|${finalGstPct}`,
      ocrRawText: ocrText,
      statusHint: !isDateInFinancialYear(normDate, fyRange.fyStart)
        ? (isHindi ? `दिनांक ${fyRange.label} से बाहर` : `Date outside ${fyRange.label}`)
        : undefined,
    };
  };

  const processBatchFiles = async (selectedFiles: File[]) => {
    const validFiles = selectedFiles.filter((f) => {
      const low = f.name.toLowerCase();
      return low.endsWith('.pdf') || f.type.includes('pdf') || f.type.startsWith('image/') || /\.(png|jpe?g|webp|heic|heif)$/i.test(low);
    });
    if (validFiles.length === 0) {
      setBatchError(isHindi ? 'कृपया केवल PDF या इमेज (JPG/PNG) फ़ाइलें चुनें।' : 'Please select valid PDF or image (JPG/PNG/WEBP) files.');
      return;
    }

    const remainingSlots = Math.max(0, MAX_BATCH_FILES - batchRows.length);
    if (remainingSlots === 0) {
      setBatchError(isHindi ? `एक बैच में अधिकतम ${MAX_BATCH_FILES} फ़ाइलें समर्थित हैं।` : `Maximum ${MAX_BATCH_FILES} files per batch reached.`);
      return;
    }
    const accepted = validFiles.slice(0, remainingSlots);
    if (validFiles.length > remainingSlots) {
      setBatchError(
        isHindi
          ? `एक बार में अधिकतम ${MAX_BATCH_FILES} फ़ाइलें स्कैन होती हैं — पहली ${accepted.length} फ़ाइलें जोड़ी गई हैं।`
          : `Limit is ${MAX_BATCH_FILES} files per batch — added the first ${accepted.length} file(s).`
      );
    } else {
      setBatchError(null);
    }

    const initialEntries: Array<{ file: File; row: BatchQueuedBill }> = accepted.map((file, idx) => {
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type.includes('pdf');
      let previewUrl: string | undefined;
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        previewUrl = URL.createObjectURL(file);
        batchPreviewUrlsRef.current.push(previewUrl);
      }
      return {
        file,
        row: {
          id: `batch_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          fileName: file.name,
          isPdf,
          previewUrl,
          status: 'QUEUED',
          parseSource: isPdf ? 'LOCAL_PDF' : 'LOCAL_OCR',
          invoiceNo: '',
          date: activeDefaultDate,
          partyName: '',
          gstin: '',
          taxableAmount: 0,
          gstPercent: 18,
          roundOff: 0,
          notes: '',
        },
      };
    });

    setBatchRows((prev) => [...prev, ...initialEntries.map((e) => e.row)]);
    setBatchScanning(true);

    try {
      for (let i = 0; i < initialEntries.length; i++) {
        const { file, row } = initialEntries[i];
        setBatchProgress({ current: i + 1, total: initialEntries.length, fileName: file.name });
        setBatchRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: 'SCANNING' } : r)));

        try {
          const extracted = await extractBatchRowFromFile(file, row.id);
          setBatchRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, ...extracted } : r)));
        } catch {
          setBatchRows((prev) =>
            prev.map((r) =>
              r.id === row.id
                ? {
                    ...r,
                    status: 'NEEDS_REVIEW',
                    parseSource: 'MANUAL_FALLBACK',
                    invoiceNo: r.invoiceNo || `BILL-${Date.now().toString().slice(-5)}`,
                    statusHint: isHindi ? 'मैन्युअल जांच करें' : 'Check details manually',
                  }
                : r
            )
          );
        }
      }
    } finally {
      setBatchScanning(false);
      setBatchProgress(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList: File[] = e.target.files ? (Array.from(e.target.files) as File[]) : [];
    e.target.value = '';
    if (fileList.length === 0) return;
    if (allowBatchAndRapidGrid && (fileList.length > 1 || batchRows.length > 0)) {
      setImporterTab('BULK_SCAN');
      await processBatchFiles(fileList);
      return;
    }
    await processPurchaseFile(fileList[0]);
  };

  const handleDropFiles = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (!allowAiScanner || loading || batchScanning) return;
    const dropped: File[] = e.dataTransfer?.files ? (Array.from(e.dataTransfer.files) as File[]) : [];
    if (dropped.length === 0) return;
    if (allowBatchAndRapidGrid && (dropped.length > 1 || batchRows.length > 0)) {
      setImporterTab('BULK_SCAN');
      await processBatchFiles(dropped);
      return;
    }
    await processPurchaseFile(dropped[0]);
  };

  const handleRetryScan = async () => {
    if (loading) return;
    if (lastUploadedFileRef.current) {
      await processPurchaseFile(lastUploadedFileRef.current, { forceAi: true });
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleCancelMismatchImport = () => {
    void purgeCurrentPurchaseScan();
    setMismatchDialogVerification(null);
    setPendingMismatchReview(null);
    setOverrideConfirmed(false);
    setOverrideReason('');
    setAdminOverrideRecord(null);
    setReviewData(null);
    setFileName('');
    setStatusMsg(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setErrorMeta(null);
    setErrorMsg(
      isHindi
        ? 'सुरक्षा गार्ड: खरीदार-कंपनी असंगति के कारण यह परचेज PDF इम्पोर्ट रद्द कर दिया गया है।'
        : 'Import Cancelled: Purchase PDF blocked due to Buyer-Company mismatch to protect GST ITC & books.'
    );
  };

  const handleConfirmAdminOverride = () => {
    if (!isAdminUser || !overrideConfirmed || !mismatchDialogVerification || !pendingMismatchReview) return;
    const cleanReason = overrideReason.trim() || 'Confirmed by Admin after GST ITC risk review';
    const overrideMeta = {
      overriddenByRole: normalizeUserRole(activeUserRole),
      reason: cleanReason,
      verifiedAtIso: new Date().toISOString()
    };

    onRecordAuditLog?.(
      'Purchase PDF Buyer Mismatch Override',
      `Admin bypassed Buyer mismatch on ${fileName || pendingMismatchReview.supplierInvoiceNo}: Active Company "${mismatchDialogVerification.activeCompanyName}" (${mismatchDialogVerification.activeCompanyGstin || 'Unregistered Dealer'}) vs Invoice Buyer "${mismatchDialogVerification.buyerName || 'Not Printed'}" (${mismatchDialogVerification.buyerGstin || 'Unregistered'}). Reason: ${cleanReason}`
    );

    setAdminOverrideRecord(overrideMeta);
    setReviewData(pendingMismatchReview);
    setPendingMismatchReview(null);
    setMismatchDialogVerification(null);
    setOverrideConfirmed(false);
  };

  // Helper calculations for review screen
  const calculateTotals = (items: ReviewItem[], charges: ReviewAdditionalCharge[], roundOff: number = 0) => {
    let itemsSubtotal = 0;
    let itemsTax = 0;
    items.forEach(it => {
      const gross = (Number(it.quantity) || 0) * (Number(it.rate) || 0);
      const lineDisc = gross * ((Number(it.discountPercent) || 0) / 100);
      const taxable = gross - lineDisc;
      const tax = taxable * ((Number(it.taxRate) || 0) / 100);
      itemsSubtotal += taxable;
      itemsTax += tax;
    });

    let chargesSubtotal = 0;
    let chargesTax = 0;
    charges.forEach(ch => {
      const amt = Number(ch.amount) || 0;
      const tax = amt * ((Number(ch.gstPercent) || 0) / 100);
      chargesSubtotal += amt;
      chargesTax += tax;
    });

    const totalTaxable = itemsSubtotal + chargesSubtotal;
    const totalTax = itemsTax + chargesTax;
    const computedTotal = totalTaxable + totalTax;
    const finalGrandTotal = Math.max(0, Math.round((computedTotal + roundOff) * 100) / 100);

    return {
      itemsSubtotal: Math.round(itemsSubtotal * 100) / 100,
      chargesSubtotal: Math.round(chargesSubtotal * 100) / 100,
      totalTaxable: Math.round(totalTaxable * 100) / 100,
      totalTax: Math.round(totalTax * 100) / 100,
      computedTotal: Math.round(computedTotal * 100) / 100,
      roundOff: Math.round(roundOff * 100) / 100,
      grandTotal: finalGrandTotal
    };
  };

  // Handler for item edits in Review Screen
  const handleItemChange = (id: string, field: keyof ReviewItem, value: any) => {
    if (!reviewData) return;
    setReviewData({
      ...reviewData,
      items: reviewData.items.map(it => {
        if (it.id === id) {
          return { ...it, [field]: value };
        }
        return it;
      })
    });
  };

  const handleRoundOffChange = (val: number) => {
    if (!reviewData) return;
    setReviewData({
      ...reviewData,
      roundOff: val
    });
  };

  const handleAutoRoundOff = () => {
    if (!reviewData) return;
    const curTotals = calculateTotals(reviewData.items, reviewData.additionalCharges, 0);
    const rounded = Math.round(curTotals.computedTotal);
    const autoDiff = Math.round((rounded - curTotals.computedTotal) * 100) / 100;
    setReviewData({
      ...reviewData,
      roundOff: autoDiff
    });
  };

  const handleAddItemRow = () => {
    if (!reviewData) return;
    const newItem: ReviewItem = {
      id: 'item_' + Date.now(),
      itemName: 'New Item',
      hsnSacCode: '8471',
      quantity: 1,
      unit: 'PCS',
      rate: 0,
      discountPercent: 0,
      taxRate: 18
    };
    setReviewData({
      ...reviewData,
      items: [...reviewData.items, newItem]
    });
  };

  const handleRemoveItemRow = (id: string) => {
    if (!reviewData || reviewData.items.length <= 1) return;
    setReviewData({
      ...reviewData,
      items: reviewData.items.filter(it => it.id !== id)
    });
  };

  // Handlers for Additional Charges edits
  const handleChargeChange = (id: string, field: keyof ReviewAdditionalCharge, value: any) => {
    if (!reviewData) return;
    setReviewData({
      ...reviewData,
      additionalCharges: reviewData.additionalCharges.map(ch => {
        if (ch.id === id) {
          return { ...ch, [field]: value };
        }
        return ch;
      })
    });
  };

  const handleAddChargeRow = (presetDesc?: string) => {
    if (!reviewData) return;
    const newCharge: ReviewAdditionalCharge = {
      id: 'charge_' + Date.now(),
      description: presetDesc || 'Freight / Cartage Charges',
      amount: 0,
      gstPercent: 18
    };
    setReviewData({
      ...reviewData,
      additionalCharges: [...reviewData.additionalCharges, newCharge]
    });
  };

  const handleRemoveChargeRow = (id: string) => {
    if (!reviewData) return;
    setReviewData({
      ...reviewData,
      additionalCharges: reviewData.additionalCharges.filter(ch => ch.id !== id)
    });
  };

  // Shared builder for Batch Queue & Rapid Month-End Entry Grid (auto-creates missing Parties & Stock/Supply items)
  const buildBatchPayloadsFromSummaries = (
    entries: Array<{
      id: string;
      invoiceNo: string;
      date: string;
      partyName: string;
      gstin: string;
      taxableAmount: number;
      gstPercent: number;
      roundOff?: number;
      notes?: string;
      detailedReview?: ReviewBillData;
      detailedSignature?: string;
    }>
  ): { ok: true; payloads: ImportedBillPayload[] } | { ok: false; error: string } => {
    if (entries.length === 0) {
      return {
        ok: false,
        error: isHindi ? 'कम से कम 1 वैध बिल प्रविष्टि जोड़ें।' : 'Please add at least 1 valid bill entry before saving.',
      };
    }

    const partyCache = new Map<string, PartyMaster>();
    const newlyCreatedParties: PartyMaster[] = [];
    const runningItems: ItemMaster[] = [...(data.items || [])];
    const batchSeenKeys = new Set<string>();
    const payloads: ImportedBillPayload[] = [];

    const existingInvSet = new Set<string>(
      isSalesMode
        ? (data.invoices || []).map((i) => i.invoiceNumber.trim().toLowerCase())
        : (data.purchaseInvoices || []).map((b) => `${b.partyId}|${b.supplierInvoiceNo.trim().toLowerCase()}`)
    );

    for (let idx = 0; idx < entries.length; idx++) {
      const entry = entries[idx];
      const rowNum = idx + 1;
      const cleanInvNo = String(entry.invoiceNo || '').trim();
      const cleanPartyName = String(entry.partyName || '').trim();
      const cleanGstin = String(entry.gstin || '').toUpperCase().replace(/[^0-9A-Z]/g, '').trim();
      const cleanDate = normalizeDateISO(entry.date) || entry.date;
      const taxable = Math.round((Number(entry.taxableAmount) || 0) * 100) / 100;
      const gstPct = sanitizeGstRate(entry.gstPercent, 18);
      const rOff = Math.round((Number(entry.roundOff) || 0) * 100) / 100;

      if (!cleanPartyName) {
        return {
          ok: false,
          error: isHindi
            ? `पंक्ति #${rowNum}: ${partyLabel} का नाम आवश्यक है।`
            : `Row #${rowNum}: ${partyLabel} Name is required.`,
        };
      }
      if (!cleanInvNo) {
        return {
          ok: false,
          error: isHindi
            ? `पंक्ति #${rowNum} (${cleanPartyName}): बिल / इनवॉइस नंबर आवश्यक है।`
            : `Row #${rowNum} (${cleanPartyName}): Bill / Invoice Number is required.`,
        };
      }
      if (!cleanDate || !isDateInFinancialYear(cleanDate, fyRange.fyStart)) {
        return {
          ok: false,
          error: isHindi
            ? `पंक्ति #${rowNum} (${cleanInvNo}): दिनांक "${entry.date}" सक्रिय वित्तीय वर्ष ${fyRange.label} (${fyRange.displayRange}) के बाहर है।`
            : `Row #${rowNum} (${cleanInvNo}): Date "${entry.date}" is outside active ${fyRange.label} (${fyRange.displayRange}).`,
        };
      }
      const gstCheck = isOptionalGstinValid(cleanGstin);
      if (!gstCheck.valid) {
        return {
          ok: false,
          error: isHindi
            ? `पंक्ति #${rowNum} (${cleanPartyName}): ${gstCheck.errorHindi || 'अमान्य GSTIN'}`
            : `Row #${rowNum} (${cleanPartyName}): ${gstCheck.error || 'Invalid GSTIN'}`,
        };
      }
      if (taxable <= 0) {
        return {
          ok: false,
          error: isHindi
            ? `पंक्ति #${rowNum} (${cleanInvNo}): कर योग्य राशि (Taxable ₹) > 0 होनी चाहिए।`
            : `Row #${rowNum} (${cleanInvNo}): Taxable Amount must be greater than ₹0.`,
        };
      }

      // Match or create Party
      const cacheKey = (cleanGstin && cleanGstin !== 'URP' ? cleanGstin : cleanPartyName).toLowerCase();
      let matchedParty: PartyMaster | undefined =
        partyCache.get(cacheKey) ||
        modeFilteredParties.find((p) => {
          if (cleanGstin && cleanGstin !== 'URP' && p.gstin && p.gstin.trim().toUpperCase() === cleanGstin) return true;
          return p.name.trim().toLowerCase() === cleanPartyName.toLowerCase();
        }) ||
        (data.parties || []).find((p) => {
          if (cleanGstin && cleanGstin !== 'URP' && p.gstin && p.gstin.trim().toUpperCase() === cleanGstin) return true;
          return p.name.trim().toLowerCase() === cleanPartyName.toLowerCase();
        });

      let createdPartyName: string | undefined;
      if (!matchedParty) {
        let derivedStateCode = data.company.stateCode || '07';
        let derivedStateName = data.company.state || 'Delhi';
        if (cleanGstin.length >= 2 && INDIAN_STATE_CODES[cleanGstin.slice(0, 2)]) {
          derivedStateCode = cleanGstin.slice(0, 2);
          derivedStateName = INDIAN_STATE_CODES[derivedStateCode];
        }
        const newParty: PartyMaster = {
          id: `${isSalesMode ? 'party_cus_' : 'party_ven_'}${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          code: (isSalesMode ? 'CUS-' : 'VEN-') + String(Math.floor(Math.random() * 9000) + 1000),
          name: cleanPartyName,
          type: isSalesMode ? 'CUSTOMER' : 'VENDOR',
          gstin: cleanGstin || 'URP',
          pan: cleanGstin.length >= 12 ? cleanGstin.substring(2, 12) : '',
          email: '',
          phone: '',
          address: '',
          state: derivedStateName,
          stateCode: derivedStateCode,
          creditLimit: 100000,
          openingBalance: 0,
          balanceType: isSalesMode ? 'DR' : 'CR',
          gstCategory: cleanGstin && cleanGstin !== 'URP' ? 'REGULAR' : 'UNREGISTERED',
        };
        partyCache.set(cacheKey, newParty);
        partyCache.set(cleanPartyName.toLowerCase(), newParty);
        newlyCreatedParties.push(newParty);
        matchedParty = newParty;
        createdPartyName = newParty.name;
      } else {
        partyCache.set(cacheKey, matchedParty);
        partyCache.set(cleanPartyName.toLowerCase(), matchedParty);
      }

      const dedupeKey = isSalesMode
        ? cleanInvNo.toLowerCase()
        : `${matchedParty.id}|${cleanInvNo.toLowerCase()}`;
      if (existingInvSet.has(dedupeKey) || batchSeenKeys.has(dedupeKey)) {
        return {
          ok: false,
          error: isHindi
            ? `पंक्ति #${rowNum}: डुप्लीकेट इनवॉइस/बिल नंबर "${cleanInvNo}" पहले से मौजूद या बैच में दोहराया गया है।`
            : `Row #${rowNum}: Duplicate Invoice/Bill # "${cleanInvNo}" already exists or is repeated in this batch.`,
        };
      }
      batchSeenKeys.add(dedupeKey);

      const supplyInfo = detectPurchaseGstSupplyType(
        isSalesMode ? (data.company?.gstin || '') : (cleanGstin || matchedParty.gstin || ''),
        isSalesMode ? (cleanGstin || matchedParty.gstin || '') : (data.company?.gstin || ''),
        data.company?.gstin || ''
      );

      // Use detailed line items if intact from scanner and user didn't edit summary Taxable/GST%, else build clean GST summary line
      const currentSig = `${taxable}|${gstPct}`;
      const canUseDetailed =
        entry.detailedReview &&
        entry.detailedReview.items.length > 0 &&
        entry.detailedSignature === currentSig;

      const mappedItems: InvoiceItem[] = [];
      let createdItemsCount = 0;

      if (canUseDetailed && entry.detailedReview) {
        entry.detailedReview.items.forEach((rawItem, itemIdx) => {
          const itemName = String(rawItem.itemName || `Item ${itemIdx + 1}`).trim();
          const rate = Number(rawItem.rate) || 0;
          const qty = Number(rawItem.quantity) || 1;
          const disc = Number(rawItem.discountPercent) || 0;
          const tRate = Number.isFinite(Number(rawItem.taxRate)) ? Number(rawItem.taxRate) : gstPct;
          let matchedItem = runningItems.find((i) => i.name.trim().toLowerCase() === itemName.toLowerCase());
          if (!matchedItem) {
            matchedItem = {
              id: `itm_batch_${Date.now()}_${idx}_${itemIdx}_${Math.random().toString(36).slice(2, 6)}`,
              code: 'ITEM-' + String(Math.floor(Math.random() * 9000) + 1000),
              name: itemName,
              description: itemName,
              hsnSacCode: rawItem.hsnSacCode || '8471',
              unit: rawItem.unit || 'PCS',
              purchasePrice: rate,
              salesPrice: isSalesMode ? rate : Math.round(rate * 1.2),
              sellingPrice: isSalesMode ? rate : Math.round(rate * 1.2),
              taxRate: tRate,
              gstRate: tRate,
              currentStock: 0,
              minStockLevel: 5,
              category: 'General',
            };
            runningItems.push(matchedItem);
            createdItemsCount++;
          }
          const lineNet = qty * rate * (1 - disc / 100);
          const lineTax = lineNet * (tRate / 100);
          mappedItems.push({
            id: `line_${Date.now()}_${idx}_${itemIdx}`,
            itemId: matchedItem.id,
            itemName: matchedItem.name,
            hsnSacCode: matchedItem.hsnSacCode || rawItem.hsnSacCode || '8471',
            quantity: qty,
            unit: rawItem.unit || matchedItem.unit || 'PCS',
            rate,
            discountPercent: disc,
            taxRate: tRate,
            taxAmount: Math.round(lineTax * 100) / 100,
            totalAmount: Math.round((lineNet + lineTax) * 100) / 100,
          });
        });
        entry.detailedReview.additionalCharges.forEach((ch, cIdx) => {
          const amt = Number(ch.amount) || 0;
          if (amt <= 0) return;
          const cGst = sanitizeGstRate(ch.gstPercent, gstPct);
          const cTax = amt * (cGst / 100);
          let chItem = runningItems.find((i) => i.name.trim().toLowerCase() === ch.description.trim().toLowerCase());
          if (!chItem) {
            chItem = {
              id: `itm_chg_${Date.now()}_${idx}_${cIdx}`,
              code: 'SRV-' + String(Math.floor(Math.random() * 9000) + 1000),
              name: ch.description.trim(),
              description: ch.description.trim(),
              itemType: 'SERVICE',
              hsnSacCode: '9965',
              unit: 'NOS',
              purchasePrice: amt,
              salesPrice: amt,
              taxRate: cGst,
              currentStock: 0,
              minStockLevel: 0,
              category: 'Additional Charges',
            };
            runningItems.push(chItem);
          }
          mappedItems.push({
            id: `line_chg_${Date.now()}_${idx}_${cIdx}`,
            itemId: chItem.id,
            itemName: chItem.name,
            hsnSacCode: '9965',
            quantity: 1,
            unit: 'NOS',
            rate: amt,
            discountPercent: 0,
            taxRate: cGst,
            taxAmount: Math.round(cTax * 100) / 100,
            totalAmount: Math.round((amt + cTax) * 100) / 100,
          });
        });
      } else {
        const supplyItemName = `${isSalesMode ? 'Sales Supply' : 'Purchase Supply'} @ ${gstPct}% GST`;
        let supplyItem = runningItems.find((i) => i.name.trim().toLowerCase() === supplyItemName.toLowerCase());
        if (!supplyItem) {
          supplyItem = {
            id: `itm_sup_${Date.now()}_${gstPct}_${Math.random().toString(36).slice(2, 6)}`,
            code: `SUP-${gstPct}`,
            name: supplyItemName,
            description: supplyItemName,
            itemType: 'SERVICE',
            hsnSacCode: '9997',
            unit: 'NOS',
            purchasePrice: taxable,
            salesPrice: taxable,
            sellingPrice: taxable,
            taxRate: gstPct,
            gstRate: gstPct,
            currentStock: 0,
            minStockLevel: 0,
            category: 'Bulk Entry',
          };
          runningItems.push(supplyItem);
          createdItemsCount++;
        }
        const lineTax = Math.round((taxable * (gstPct / 100)) * 100) / 100;
        mappedItems.push({
          id: `line_sum_${Date.now()}_${idx}`,
          itemId: supplyItem.id,
          itemName: supplyItem.name,
          hsnSacCode: supplyItem.hsnSacCode || '9997',
          quantity: 1,
          unit: 'NOS',
          rate: taxable,
          discountPercent: 0,
          taxRate: gstPct,
          taxAmount: lineTax,
          totalAmount: Math.round((taxable + lineTax) * 100) / 100,
        });
      }

      const subtotalVal = Math.round(
        mappedItems.reduce((s, it) => s + it.quantity * it.rate * (1 - (it.discountPercent || 0) / 100), 0) * 100
      ) / 100;
      const totalTaxVal = Math.round(mappedItems.reduce((s, it) => s + (it.taxAmount || 0), 0) * 100) / 100;
      const cgstAmt = supplyInfo.isInterState ? 0 : Math.round((totalTaxVal / 2) * 100) / 100;
      const sgstAmt = supplyInfo.isInterState ? 0 : Math.round((totalTaxVal - cgstAmt) * 100) / 100;
      const igstAmt = supplyInfo.isInterState ? totalTaxVal : 0;
      const grandTotalVal = Math.max(0, Math.round((subtotalVal + totalTaxVal + rOff) * 100) / 100);

      payloads.push({
        partyId: matchedParty.id,
        partyName: matchedParty.name,
        partyGstin: matchedParty.gstin,
        supplierInvoiceNo: cleanInvNo,
        date: cleanDate,
        dueDate: cleanDate,
        items: mappedItems,
        roundOff: rOff,
        notes: entry.notes || `Batch ${isSalesMode ? 'Sales' : 'Purchase'} Import [${supplyInfo.label}]`,
        createdVendorName: createdPartyName,
        createdItemsCount,
        newParty: matchedParty,
        newItems: runningItems,
        isInterState: supplyInfo.isInterState,
        subtotal: subtotalVal,
        totalTax: totalTaxVal,
        cgstAmount: cgstAmt,
        sgstAmount: sgstAmt,
        igstAmount: igstAmt,
        grandTotal: grandTotalVal,
      });
    }

    newlyCreatedParties.forEach((np) => onAddParty(np));
    const newlyCreatedItems = runningItems.filter((it) => !(data.items || []).some((orig) => orig.id === it.id));
    newlyCreatedItems.forEach((ni) => onAddItem(ni));

    return { ok: true, payloads };
  };

  const handleSaveBatchRows = async () => {
    if (batchScanning || batchSaving) return;
    setBatchError(null);
    const activeRows = batchRows.filter((r) => r.status !== 'SCANNING' && r.status !== 'QUEUED');
    if (activeRows.length === 0) {
      setBatchError(isHindi ? 'कोई तैयार बिल पंक्ति नहीं है।' : 'No scanned or entered bills ready to save.');
      return;
    }
    const res = buildBatchPayloadsFromSummaries(activeRows);
    if ('error' in res) {
      setBatchError(res.error);
      return;
    }
    setBatchSaving(true);
    try {
      if (onBatchImportComplete) {
        await onBatchImportComplete(res.payloads);
      } else {
        for (const p of res.payloads) {
          onImportComplete(p);
        }
      }
      void purgeCurrentPurchaseScan();
      onClose();
    } catch (err: any) {
      setBatchError(err?.message || (isHindi ? 'बैच सेव करने में त्रुटि हुई।' : 'Failed to save batch bills.'));
    } finally {
      setBatchSaving(false);
    }
  };

  const handleSaveRapidGridRows = async () => {
    if (rapidSaving) return;
    setRapidError(null);
    const filled = rapidRows.filter(
      (r) => r.billNo.trim() !== '' || r.partyName.trim() !== '' || Number(r.taxableAmount) > 0
    );
    if (filled.length === 0) {
      setRapidError(isHindi ? 'सेव करने के लिए कम से कम 1 बिल पंक्ति भरें।' : 'Fill at least 1 bill row before clicking Save All Bills.');
      return;
    }
    const res = buildBatchPayloadsFromSummaries(
      filled.map((r) => ({
        id: r.id,
        invoiceNo: r.billNo,
        date: r.date,
        partyName: r.partyName,
        gstin: r.gstin,
        taxableAmount: parseFloat(r.taxableAmount) || 0,
        gstPercent: r.gstPercent,
        roundOff: 0,
        notes: `Rapid Month-End Grid Entry (${isSalesMode ? 'Sales' : 'Purchase'})`,
      }))
    );
    if ('error' in res) {
      setRapidError(res.error);
      return;
    }
    setRapidSaving(true);
    try {
      if (onBatchImportComplete) {
        await onBatchImportComplete(res.payloads);
      } else {
        for (const p of res.payloads) {
          onImportComplete(p);
        }
      }
      void purgeCurrentPurchaseScan();
      onClose();
    } catch (err: any) {
      setRapidError(err?.message || (isHindi ? 'एंट्री सेव करने में त्रुटि हुई।' : 'Failed to save rapid entry bills.'));
    } finally {
      setRapidSaving(false);
    }
  };

  const handleRapidRowChange = (rowId: string, field: keyof RapidGridRow, val: any) => {
    setRapidRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const nextRow: RapidGridRow = { ...row, [field]: val };
        if (field === 'partyName') {
          const cleanName = String(val || '').trim().toLowerCase();
          const matched = modeFilteredParties.find((p) => p.name.trim().toLowerCase() === cleanName);
          if (matched && matched.gstin && matched.gstin !== 'URP' && !nextRow.gstin) {
            nextRow.gstin = matched.gstin.toUpperCase();
          }
        }
        return nextRow;
      })
    );
  };

  const handleRapidCellEnter = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    rowIndex: number,
    colName: 'date' | 'billNo' | 'partyName' | 'gstin' | 'taxableAmount' | 'gstPercent'
  ) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const form = e.currentTarget.closest('table');
    if (!form) return;

    const currentRow = rapidRows[rowIndex];
    const isRowLastCol = colName === 'gstPercent' || colName === 'taxableAmount';

    if (colName !== 'gstPercent') {
      const colOrder = ['date', 'billNo', 'partyName', 'gstin', 'taxableAmount', 'gstPercent'];
      const nextCol = colOrder[colOrder.indexOf(colName) + 1];
      if (nextCol && colName !== 'taxableAmount') {
        const nextEl = form.querySelector<HTMLElement>(`[data-rapid="${rowIndex}-${nextCol}"]`);
        if (nextEl) {
          nextEl.focus();
          return;
        }
      }
    }

    if (isRowLastCol) {
      if (rowIndex === rapidRows.length - 1) {
        const nextRow = createBlankRapidRow(currentRow?.date || rapidDefaultDate, currentRow?.gstPercent ?? rapidDefaultGst);
        setRapidRows((prev) => [...prev, nextRow]);
        setTimeout(() => {
          rapidBillNoInputRefs.current[nextRow.id]?.focus();
        }, 20);
      } else {
        const nextTargetRow = rapidRows[rowIndex + 1];
        if (nextTargetRow) {
          rapidBillNoInputRefs.current[nextTargetRow.id]?.focus();
        }
      }
    }
  };

  const handleMoveSingleReviewToBatch = () => {
    if (!reviewData) return;
    const t = calculateTotals(reviewData.items, reviewData.additionalCharges, reviewData.roundOff || 0);
    const sigTaxable = t.totalTaxable > 0 ? t.totalTaxable : (reviewData.detectedTaxable || 0);
    const sigGst = reviewData.items.length > 0 && t.totalTaxable > 0
      ? sanitizeGstRate((t.totalTax / t.totalTaxable) * 100, 18)
      : (reviewData.detectedGstPercent ?? 18);

    const newBatchRow: BatchQueuedBill = {
      id: editingBatchRowId || `batch_${Date.now()}`,
      fileName: fileName || 'Scanned Bill',
      isPdf: attachedPreviewIsPdf,
      previewUrl: attachedPreviewUrl || undefined,
      status: reviewData.supplierName.trim() && reviewData.supplierInvoiceNo.trim() && sigTaxable > 0 ? 'READY' : 'NEEDS_REVIEW',
      parseSource: parseSource || 'LOCAL_PDF',
      invoiceNo: reviewData.supplierInvoiceNo,
      date: reviewData.invoiceDate,
      partyName: reviewData.supplierName,
      gstin: reviewData.supplierGstin,
      taxableAmount: Math.round(sigTaxable * 100) / 100,
      gstPercent: sigGst,
      roundOff: reviewData.roundOff || 0,
      notes: reviewData.notes,
      detailedReview: reviewData,
      detailedSignature: `${Math.round(sigTaxable * 100) / 100}|${sigGst}`,
      ocrRawText: ocrRawText || undefined,
    };

    if (editingBatchRowId) {
      setBatchRows((prev) => prev.map((r) => (r.id === editingBatchRowId ? newBatchRow : r)));
    } else {
      if (attachedPreviewUrl) batchPreviewUrlsRef.current.push(attachedPreviewUrl);
      previewUrlRef.current = null;
      setBatchRows((prev) => [...prev, newBatchRow]);
    }
    setEditingBatchRowId(null);
    setReviewData(null);
    setImporterTab('BULK_SCAN');
  };

  // Final confirmation action with strict Financial Year & Data Integrity validation
  const handleConfirmAndSave = () => {
    if (!reviewData) return;
    setValidationError(null);

    if (!isSalesMode && !editingBatchRowId) {
      const buyerCheckOnSave = verifyPurchaseInvoiceBuyer({
        buyerName: reviewData.buyerName,
        buyerGstin: reviewData.buyerGstin,
        activeCompany: data.company,
        userEmail: activeUserEmail,
        isDemoMode: isWorkspaceDemoMode
      });
      if (buyerCheckOnSave.status === 'MISMATCH' && !buyerCheckOnSave.allowPreviewBypass && !adminOverrideRecord) {
        setPendingMismatchReview(reviewData);
        setMismatchDialogVerification(buyerCheckOnSave);
        setValidationError(
          isHindi
            ? 'खरीदार-कंपनी असंगति पाई गई! बिना एडमिन ओवरराइड के परचेज बिल सेव नहीं किया जा सकता।'
            : 'Buyer-Company mismatch detected! Resolve mismatch or confirm Admin Override before importing.'
        );
        return;
      }
    }

    if (!reviewData.supplierName.trim()) {
      setValidationError(isHindi ? `कृपया ${partyLabel} का नाम दर्ज करें।` : `${partyLabel} Name is required.`);
      return;
    }
    if (!reviewData.supplierInvoiceNo.trim()) {
      setValidationError(isHindi ? 'कृपया इनवॉइस / बिल नंबर दर्ज करें।' : 'Invoice / Bill Reference Number is required.');
      return;
    }

    const gstCheck = isOptionalGstinValid(reviewData.supplierGstin);
    if (!gstCheck.valid) {
      setValidationError(isHindi ? (gstCheck.errorHindi || `${partyLabel} GSTIN मान्य नहीं है।`) : (gstCheck.error || `Invalid ${partyLabel} GSTIN.`));
      return;
    }

    const cleanInvDate = normalizeDateISO(reviewData.invoiceDate) || reviewData.invoiceDate;
    if (!cleanInvDate || !isDateInFinancialYear(cleanInvDate, fyRange.fyStart)) {
      setValidationError(
        isHindi
          ? `पुराना या अमान्य बिल दिनांक (${reviewData.invoiceDate}): यह बिल सक्रिय वित्तीय वर्ष ${fyRange.label} (${fyRange.displayRange}) के बाहर है! इस बिल को दर्ज नहीं किया जा सकता (या पहले हेडर से संबंधित वित्तीय वर्ष चुनें)।`
          : `Out-of-Financial-Year Bill Date (${reviewData.invoiceDate}): This bill falls outside active ${fyRange.label} (${fyRange.displayRange}) and cannot be posted into the current year.`
      );
      return;
    }

    const cleanDueDate = normalizeDateISO(reviewData.dueDate) || reviewData.dueDate;
    if (cleanDueDate && cleanDueDate < cleanInvDate) {
      setValidationError(isHindi ? 'भुगतान देय तिथि (Due Date) बिल दिनांक से पहले की नहीं हो सकती।' : 'Payment Due Date cannot be earlier than Invoice Date.');
      return;
    }

    if (!reviewData.items || reviewData.items.length === 0) {
      setValidationError(isHindi ? 'कम से कम एक आइटम होना आवश्यक है।' : 'At least one line item is required.');
      return;
    }

    const badItem = reviewData.items.find(it => !it.itemName.trim() || Number(it.quantity) <= 0 || Number(it.rate) < 0);
    if (badItem) {
      setValidationError(
        isHindi
          ? `आइटम "${badItem.itemName || 'Blank'}" की मात्रा > 0 और दर >= 0 होनी चाहिए।`
          : `Item "${badItem.itemName || 'Blank'}" must have valid name, Quantity > 0, and Rate >= 0.`
      );
      return;
    }

    const currentTotals = calculateTotals(reviewData.items, reviewData.additionalCharges, reviewData.roundOff || 0);
    if (currentTotals.grandTotal <= 0) {
      setValidationError(isHindi ? 'कुल बिल राशि ₹0 से अधिक होनी चाहिए।' : 'Grand Total Invoice Value must be greater than zero.');
      return;
    }

    // If editing a row inside the Batch Review Table, update that row and return cleanly to Batch Table
    if (editingBatchRowId) {
      handleMoveSingleReviewToBatch();
      return;
    }

    // 1. Resolve or Auto-Create Party (Vendor in PURCHASE mode, Customer in SALES mode)
    let matchedParty = modeFilteredParties.find(p => {
      if (reviewData.supplierGstin && p.gstin && p.gstin.trim().toLowerCase() === reviewData.supplierGstin.trim().toLowerCase()) {
        return true;
      }
      if (reviewData.supplierName && p.name.trim().toLowerCase() === reviewData.supplierName.trim().toLowerCase()) {
        return true;
      }
      return false;
    });

    if (isSalesMode) {
      const duplicateSalesInv = (data.invoices || []).some(
        inv => inv.invoiceNumber.trim().toLowerCase() === reviewData.supplierInvoiceNo.trim().toLowerCase()
      );
      if (duplicateSalesInv) {
        setValidationError(
          isHindi
            ? `डुप्लीकेट इनवॉइस चेतावनी: इनवॉइस नंबर "${reviewData.supplierInvoiceNo}" पहले से सॉफ्टवेयर में दर्ज है।`
            : `Duplicate Invoice Blocked: Sales Invoice "${reviewData.supplierInvoiceNo}" already exists.`
        );
        return;
      }
    } else if (matchedParty) {
      const duplicateBill = (data.purchaseInvoices || []).some(
        b =>
          b.partyId === matchedParty!.id &&
          b.supplierInvoiceNo.trim().toLowerCase() === reviewData.supplierInvoiceNo.trim().toLowerCase()
      );
      if (duplicateBill) {
        setValidationError(
          isHindi
            ? `डुप्लीकेट बिल चेतावनी: इस सप्लायर का बिल नंबर "${reviewData.supplierInvoiceNo}" पहले से सॉफ्टवेयर में दर्ज है।`
            : `Duplicate Bill Blocked: Supplier Invoice "${reviewData.supplierInvoiceNo}" already exists for ${matchedParty.name}.`
        );
        return;
      }
    }

    let createdVendorName: string | undefined = undefined;

    if (!matchedParty && reviewData.supplierName.trim()) {
      const partyGstin = (reviewData.supplierGstin || '').toUpperCase().trim();
      let derivedStateCode = data.company.stateCode || '07';
      let derivedStateName = data.company.state || 'Delhi';

      if (partyGstin.length >= 2) {
        const scPrefix = partyGstin.substring(0, 2);
        if (INDIAN_STATE_CODES[scPrefix]) {
          derivedStateCode = scPrefix;
          derivedStateName = INDIAN_STATE_CODES[scPrefix];
        }
      }

      const newParty: PartyMaster = {
        id: (isSalesMode ? 'party_cus_' : 'party_ven_') + Date.now(),
        code: (isSalesMode ? 'CUS-' : 'VEN-') + String(Math.floor(Math.random() * 9000) + 1000),
        name: reviewData.supplierName.trim(),
        type: isSalesMode ? 'CUSTOMER' : 'VENDOR',
        gstin: partyGstin || 'URP',
        pan: partyGstin.length >= 12 ? partyGstin.substring(2, 12) : '',
        email: '',
        phone: '',
        address: reviewData.supplierAddress || '',
        state: derivedStateName,
        stateCode: derivedStateCode,
        creditLimit: 100000,
        openingBalance: 0,
        balanceType: isSalesMode ? 'DR' : 'CR',
        gstCategory: partyGstin && partyGstin !== 'URP' ? 'REGULAR' : 'UNREGISTERED'
      };

      onAddParty(newParty);
      matchedParty = newParty;
      createdVendorName = newParty.name;
    }

    const selectedPartyId = matchedParty?.id || modeFilteredParties[0]?.id || data.parties[0]?.id || '';

    // 2. Resolve or Auto-Create Stock Items
    let createdItemsCount = 0;
    const mappedItems: InvoiceItem[] = [];
    const runningItems: ItemMaster[] = [...data.items];

    for (let idx = 0; idx < reviewData.items.length; idx++) {
      const rawItem = reviewData.items[idx];
      const rawName = String(rawItem.itemName || `Item ${idx + 1}`).trim();
      const rawHsn = String(rawItem.hsnSacCode || '8471').trim();
      const rate = Number(rawItem.rate) || 0;
      const qty = Number(rawItem.quantity) || 1;
      const disc = Number(rawItem.discountPercent) || 0;
      const taxRate = Number.isFinite(Number(rawItem.taxRate)) ? Number(rawItem.taxRate) : 18;

      let matchedItem = runningItems.find(i =>
        i.name.trim().toLowerCase() === rawName.toLowerCase()
      );

      if (!matchedItem) {
        const newItem: ItemMaster = {
          id: 'itm_auto_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).substring(2, 7),
          code: 'ITEM-' + String(Math.floor(Math.random() * 9000) + 1000),
          name: rawName,
          description: rawName,
          hsnSacCode: rawHsn,
          unit: rawItem.unit || 'PCS',
          purchasePrice: rate,
          salesPrice: isSalesMode ? rate : Math.round(rate * 1.2),
          sellingPrice: isSalesMode ? rate : Math.round(rate * 1.2),
          taxRate: taxRate,
          gstRate: taxRate,
          currentStock: 0,
          minStockLevel: 5,
          category: 'General'
        };

        runningItems.push(newItem);
        onAddItem(newItem);
        matchedItem = newItem;
        createdItemsCount++;
      }

      const lineGross = qty * rate;
      const lineNetBase = lineGross - (lineGross * (disc / 100));
      const lineTax = lineNetBase * (taxRate / 100);

      mappedItems.push({
        id: 'line_' + Date.now() + '_' + idx,
        itemId: matchedItem.id,
        itemName: matchedItem.name,
        hsnSacCode: matchedItem.hsnSacCode || rawHsn,
        quantity: qty,
        unit: rawItem.unit || matchedItem.unit || 'PCS',
        rate: rate,
        discountPercent: disc,
        taxRate: taxRate,
        taxAmount: Math.round(lineTax * 100) / 100,
        totalAmount: Math.round((lineNetBase + lineTax) * 100) / 100
      });
    }

    // 3. Map Additional Charges as service line items
    reviewData.additionalCharges.forEach((ch, cIdx) => {
      const chargeAmt = Number(ch.amount) || 0;
      if (chargeAmt > 0) {
        const cGst = Number.isFinite(Number(ch.gstPercent)) ? Number(ch.gstPercent) : 18;
        const cTax = chargeAmt * (cGst / 100);

        let matchedChargeItem = runningItems.find(i => i.name.trim().toLowerCase() === ch.description.trim().toLowerCase());
        if (!matchedChargeItem) {
          const newChargeItem: ItemMaster = {
            id: 'itm_charge_' + Date.now() + '_' + cIdx + '_' + Math.random().toString(36).substring(2, 7),
            code: 'SRV-' + String(Math.floor(Math.random() * 9000) + 1000),
            name: ch.description.trim(),
            description: ch.description.trim(),
            hsnSacCode: '9965',
            unit: 'NOS',
            purchasePrice: chargeAmt,
            salesPrice: chargeAmt,
            taxRate: cGst,
            currentStock: 0,
            minStockLevel: 0,
            category: 'Additional Charges'
          };
          runningItems.push(newChargeItem);
          onAddItem(newChargeItem);
          matchedChargeItem = newChargeItem;
        }

        mappedItems.push({
          id: 'line_chg_' + Date.now() + '_' + cIdx,
          itemId: matchedChargeItem.id,
          itemName: ch.description.trim(),
          hsnSacCode: '9965',
          quantity: 1,
          unit: 'NOS',
          rate: chargeAmt,
          discountPercent: 0,
          taxRate: cGst,
          taxAmount: Math.round(cTax * 100) / 100,
          totalAmount: Math.round((chargeAmt + cTax) * 100) / 100
        });
      }
    });

    const overrideSuffix = !isSalesMode && adminOverrideRecord
      ? ` [ADMIN BUYER OVERRIDE (${adminOverrideRecord.overriddenByRole}): Buyer "${reviewData.buyerName || 'N/A'}" / ${reviewData.buyerGstin || 'URP'} — ${adminOverrideRecord.reason}]`
      : '';

    if (activeScanIdRef.current || activeScanId) {
      void purgeCurrentPurchaseScan();
    }

    const supplyPair = isSalesMode
      ? detectPurchaseGstSupplyType(data.company?.gstin || '', reviewData.supplierGstin, data.company?.gstin || '')
      : detectPurchaseGstSupplyType(reviewData.supplierGstin, reviewData.buyerGstin, data.company?.gstin || '');

    const cgstAmt = supplyPair.isInterState ? 0 : Math.round((currentTotals.totalTax / 2) * 100) / 100;
    const sgstAmt = supplyPair.isInterState ? 0 : Math.round((currentTotals.totalTax - cgstAmt) * 100) / 100;
    const igstAmt = supplyPair.isInterState ? currentTotals.totalTax : 0;

    onImportComplete({
      partyId: selectedPartyId,
      partyName: matchedParty?.name || reviewData.supplierName.trim(),
      partyGstin: matchedParty?.gstin || reviewData.supplierGstin,
      supplierInvoiceNo: reviewData.supplierInvoiceNo || `INV-${Date.now().toString().slice(-5)}`,
      date: cleanInvDate || new Date().toISOString().split('T')[0],
      dueDate: cleanDueDate || cleanInvDate || new Date().toISOString().split('T')[0],
      items: mappedItems,
      roundOff: reviewData.roundOff || 0,
      notes: `${reviewData.notes || `Imported from ${docLabel}`}${supplyPair.label ? ` [${supplyPair.label}]` : ''}${overrideSuffix}`,
      createdVendorName,
      createdItemsCount,
      newParty: matchedParty,
      newItems: runningItems,
      isInterState: supplyPair.isInterState,
      subtotal: currentTotals.totalTaxable,
      totalTax: currentTotals.totalTax,
      cgstAmount: cgstAmt,
      sgstAmount: sgstAmt,
      igstAmount: igstAmt,
      grandTotal: currentTotals.grandTotal,
    });
  };

  const totals = reviewData 
    ? calculateTotals(reviewData.items, reviewData.additionalCharges, reviewData.roundOff || 0) 
    : { itemsSubtotal: 0, chargesSubtotal: 0, totalTaxable: 0, totalTax: 0, computedTotal: 0, roundOff: 0, grandTotal: 0 };
  const gstSupplyInfo = reviewData
    ? (isSalesMode
        ? detectPurchaseGstSupplyType(data.company?.gstin || '', reviewData.supplierGstin, data.company?.gstin || '')
        : detectPurchaseGstSupplyType(reviewData.supplierGstin, reviewData.buyerGstin, data.company?.gstin || ''))
    : { isInterState: false, supplierStateCode: '', buyerStateCode: '', label: 'CGST + SGST' };

  const batchSummary = useMemo(() => {
    let taxable = 0;
    let tax = 0;
    let total = 0;
    batchRows.forEach((r) => {
      const tx = Math.max(0, Number(r.taxableAmount) || 0);
      const tAmt = tx * ((Number(r.gstPercent) || 0) / 100);
      taxable += tx;
      tax += tAmt;
      total += tx + tAmt + (Number(r.roundOff) || 0);
    });
    return {
      taxable: Math.round(taxable * 100) / 100,
      tax: Math.round(tax * 100) / 100,
      total: Math.round(total * 100) / 100,
    };
  }, [batchRows]);

  const rapidSummary = useMemo(() => {
    let activeCount = 0;
    let taxable = 0;
    let tax = 0;
    let total = 0;
    rapidRows.forEach((r) => {
      const tx = parseFloat(r.taxableAmount) || 0;
      if (r.billNo.trim() || r.partyName.trim() || tx > 0) activeCount++;
      if (tx > 0) {
        const tAmt = tx * ((Number(r.gstPercent) || 0) / 100);
        taxable += tx;
        tax += tAmt;
        total += tx + tAmt;
      }
    });
    return {
      activeCount,
      taxable: Math.round(taxable * 100) / 100,
      tax: Math.round(tax * 100) / 100,
      total: Math.round(total * 100) / 100,
    };
  }, [rapidRows]);

  const wideModalActive = Boolean(!reviewData && allowBatchAndRapidGrid && (batchRows.length > 0 || importerTab === 'RAPID_GRID'));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2 sm:p-4 md:p-5 animate-fadeIn overflow-y-auto">
      <div className={`hv-surface border border-[var(--border-subtle)] rounded-3xl w-full ${wideModalActive ? 'max-w-6xl' : 'max-w-4xl'} overflow-hidden shadow-2xl max-h-[94vh] flex flex-col my-auto transition-all`}>
        
        {/* Modal Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[var(--border-primary)] hv-elevated shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 hv-pill-amber rounded-xl border shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] flex items-center gap-2 flex-wrap">
                {reviewData ? (
                  <>
                    <span>
                      {isHindi
                        ? `समीक्षा एवं पुष्टि (${isSalesMode ? 'सेल इनवॉइस' : 'परचेज बिल'})`
                        : `Review & Confirm ${docLabel} Details`}
                    </span>
                    <span className="text-xs hv-pill-emerald border px-2 py-0.5 rounded-full font-medium">
                      {isHindi ? 'सत्यापन आवश्यक' : 'Verification Mode'}
                    </span>
                  </>
                ) : isSalesMode ? (
                  isHindi ? 'AI सेल्स बिल स्कैनर एवं तेज़ बल्क एंट्री' : 'AI Sales Bill Scanner & Bulk Entry'
                ) : (
                  isHindi ? 'AI परचेज बिल स्कैनर एवं तेज़ बल्क एंट्री' : 'AI Purchase Bill Scanner & Bulk Entry'
                )}
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                {reviewData
                  ? (isHindi
                      ? `कृपया ${partyLabel}, आइटम एवं GST योग की जाँच करें`
                      : `Verify ${partyLabel.toLowerCase()}, line items & GST totals before saving`)
                  : isSalesMode
                    ? (isHindi
                        ? 'एक साथ 25 PDF/हस्तलिखित फ़ोटो स्कैन करें या Rapid Grid से ग्राहक इनवॉइस दर्ज करें'
                        : 'Scan up to 25 PDFs / handwritten bill photos at once or type 30–50 bills/min in Rapid Grid')
                    : (isHindi
                        ? 'एक साथ 25 PDF/हस्तलिखित फ़ोटो स्कैन करें या Rapid Grid से परचेज बिल दर्ज करें'
                        : 'Scan up to 25 PDFs / handwritten bill photos at once or type 30–50 bills/min in Rapid Grid')}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              void purgeCurrentPurchaseScan();
              onClose();
            }}
            className="p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] rounded-xl transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Party Datalist for Batch & Rapid Autocomplete */}
        <datalist id="hv-importer-party-list">
          {modeFilteredParties.map((p) => (
            <option key={p.id} value={p.name}>
              {p.gstin && p.gstin !== 'URP' ? `${p.name} (${p.gstin})` : p.name}
            </option>
          ))}
        </datalist>

        {/* Top Tab Switcher: Tab 1 Bulk PDF & Photo Scanner | Tab 2 Rapid Month-End Entry Grid */}
        {!reviewData && !mismatchDialogVerification && allowBatchAndRapidGrid && (
          <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-[var(--border-primary)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setImporterTab('BULK_SCAN')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer whitespace-nowrap ${
                  importerTab === 'BULK_SCAN'
                    ? 'bg-amber-600 text-white hv-keep-white border-amber-600 shadow-sm'
                    : 'hv-elevated text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isHindi ? '1. बल्क PDF व फ़ोटो स्कैनर (25 तक)' : '1. Bulk PDF & Photo Scanner (Up to 25)'}</span>
                {batchRows.length > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${importerTab === 'BULK_SCAN' ? 'bg-black/25 text-white' : 'bg-amber-500/20 text-amber-600 dark:text-amber-300'}`}>
                    {batchRows.length}/{MAX_BATCH_FILES}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setImporterTab('RAPID_GRID')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer whitespace-nowrap ${
                  importerTab === 'RAPID_GRID'
                    ? 'bg-indigo-600 text-white hv-keep-white border-indigo-600 shadow-sm'
                    : 'hv-elevated text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{isHindi ? '2. तेज़ माह-अंत एंट्री ग्रिड (Rapid Grid)' : '2. Rapid Month-End Entry Grid'}</span>
                {rapidSummary.activeCount > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${importerTab === 'RAPID_GRID' ? 'bg-black/25 text-white' : 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300'}`}>
                    {rapidSummary.activeCount}
                  </span>
                )}
              </button>
            </div>

            <div className="text-[11px] font-semibold text-[var(--text-muted)] flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md hv-elevated border border-[var(--border-subtle)] font-mono">
                {fyRange.label}
              </span>
              <span className={`px-2 py-0.5 rounded-md border font-bold ${isSalesMode ? 'hv-pill-indigo' : 'hv-pill-amber'}`}>
                {isSalesMode ? (isHindi ? 'सेल्स मोड (Customer)' : 'SALES MODE') : (isHindi ? 'परचेज मोड (Vendor)' : 'PURCHASE MODE')}
              </span>
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-5 md:p-6 overflow-y-auto flex-1 space-y-5">

          {/* BUYER-COMPANY MISMATCH BLOCK DIALOG */}
          {mismatchDialogVerification && (
            <div className="border-2 border-rose-500/70 bg-rose-500/5 rounded-2xl p-5 space-y-4 shadow-xl animate-fadeIn">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-rose-600 text-white hv-keep-white shrink-0 shadow">
                    <ShieldAlert className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-sm sm:text-base font-extrabold text-rose-500">
                      {isHindi
                        ? 'खरीदार-कंपनी असंगति — इम्पोर्ट रोका गया (Buyer Mismatch Blocked)'
                        : 'Buyer-Company Mismatch — Import Blocked'}
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {isHindi
                        ? 'यह परचेज इनवॉइस किसी दूसरी कंपनी या GSTIN के नाम पर प्रतीत होता है। गलत कंपनी में इसे पोस्ट करना स्वचालित रूप से रोक दिया गया है।'
                        : 'This purchase invoice appears to belong to a different company or GSTIN. Automatic import has been blocked.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Active Company vs Invoice Buyer Side-by-Side Comparison */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-3.5 space-y-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-500">
                    {isHindi ? 'सक्रिय ERP कंपनी (Active Company)' : 'Active Company in ERP'}
                  </div>
                  <div className="font-bold text-sm text-[var(--text-primary)]">
                    {mismatchDialogVerification.activeCompanyName}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                    GSTIN:{' '}
                    <span className="font-bold text-[var(--text-primary)]">
                      {mismatchDialogVerification.activeCompanyIsUnregistered
                        ? 'Unregistered Dealer'
                        : mismatchDialogVerification.activeCompanyGstin}
                    </span>
                  </div>
                </div>

                <div className="hv-surface border border-rose-500/50 rounded-xl p-3.5 space-y-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-500">
                    {isHindi ? 'बिल पर खरीदार (Invoice Billed To)' : 'Invoice Buyer (Billed To)'}
                  </div>
                  <div className="font-bold text-sm text-[var(--text-primary)]">
                    {mismatchDialogVerification.buyerName || (isHindi ? 'नाम मुद्रित नहीं' : 'Not Printed on Bill')}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                    Buyer GSTIN:{' '}
                    <span className="font-bold text-rose-500">
                      {mismatchDialogVerification.buyerGstin || (isHindi ? 'अनुपलब्ध / Unregistered' : 'Not Printed / Unregistered')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Specific Mismatch Reasons */}
              <div className="hv-pill-rose border rounded-xl p-3 text-xs space-y-1">
                {(isHindi ? mismatchDialogVerification.reasonsHindi : mismatchDialogVerification.reasons).map((r, i) => (
                  <div key={i} className="flex items-start gap-2 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{r}</span>
                  </div>
                ))}
              </div>

              {/* GST ITC & Accounting Compliance Risk */}
              <div className="hv-pill-amber border rounded-xl p-3.5 text-xs space-y-1">
                <div className="font-extrabold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    {isHindi
                      ? 'GST इनपुट टैक्स क्रेडिट (ITC) एवं लेखांकन जोखिम चेतावनी'
                      : 'GST Input Tax Credit (ITC) & Accounting Compliance Risk'}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed opacity-95">
                  {isHindi
                    ? 'CGST अधिनियम की धारा 16(2) के तहत, किसी अन्य व्यक्ति/कंपनी या गलत GSTIN पर जारी बिल का GST ITC क्लेम करना अवैध है। इससे GSTR-2B मिसमैच, ITC अस्वीकृति, ब्याज/जुर्माना एवं P&L तथा बैलेंस शीट में गलत खर्च जुड़ने का जोखिम होता है।'
                    : 'Under CGST Act Section 16(2), claiming Input Tax Credit (ITC) on an invoice billed to another GSTIN/entity triggers GSTR-2B mismatches, ITC disallowance with interest & penalty during GST audit, and distorts company expense & stock books.'}
                </p>
              </div>

              {/* Admin Override Gate */}
              <div className="hv-surface border border-[var(--border-primary)] rounded-xl p-3.5 space-y-3">
                {isAdminUser ? (
                  <>
                    <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-500" />
                      <span>{isHindi ? 'एडमिन ओवरराइड (Admin Override Only)' : 'Admin Override Confirmation (Logged in Audit Trail)'}</span>
                    </div>
                    <label className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={overrideConfirmed}
                        onChange={(e) => setOverrideConfirmed(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-amber-500 rounded cursor-pointer"
                      />
                      <span>
                        {isHindi
                          ? 'मैं पुष्टि करता हूँ कि यह असंगति जानबूझकर जाँची गई है और मैं GST ITC व ऑडिट जोखिम की जिम्मेदारी स्वीकार करता हूँ।'
                          : 'I explicitly confirm this override despite Buyer-Company mismatch and accept GST ITC & compliance audit responsibility.'}
                      </span>
                    </label>
                    <input
                      type="text"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder={
                        isHindi
                          ? 'ओवरराइड कारण दर्ज करें (उदा. ब्रांच/हेड ऑफिस बिल या सप्लायर टाइपो)...'
                          : 'Optional override reason for Audit Trail (e.g. Head office invoice / supplier typo)...'
                      }
                      className="w-full hv-input border rounded-xl px-3 py-2 text-xs outline-none focus:border-amber-500"
                    />
                  </>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-rose-500 font-semibold">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      {isHindi
                        ? 'केवल Administrator (ADMIN) भूमिका ही खरीदार असंगति को ओवरराइड कर सकती है। कृपया सही कंपनी चुनें या इम्पोर्ट रद्द करें।'
                        : 'Only an Administrator (ADMIN) role can override a Buyer-Company mismatch. Please cancel and switch to the matching company.'}
                    </span>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleCancelMismatchImport}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-extrabold text-xs shadow cursor-pointer"
                >
                  {isHindi ? 'इम्पोर्ट रद्द करें (अनुशंसित)' : 'Cancel Import (Recommended)'}
                </button>
                {isAdminUser && (
                  <button
                    type="button"
                    disabled={!overrideConfirmed}
                    onClick={handleConfirmAdminOverride}
                    className={`px-4 py-2.5 rounded-xl font-extrabold text-xs transition ${
                      overrideConfirmed
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow cursor-pointer'
                        : 'hv-elevated border border-[var(--border-primary)] text-[var(--text-muted)] cursor-not-allowed opacity-60'
                    }`}
                  >
                    {isHindi ? 'एडमिन ओवरराइड से आगे बढ़ें' : 'Confirm Admin Override & Proceed'}
                  </button>
                )}
              </div>
            </div>
          )}
          
          {/* ACTIVE UNSAVED TEMP SCAN NOTICE + LOCAL COPY DOWNLOAD (Hidden unless an active unsaved scan is currently open) */}
          {!mismatchDialogVerification && activeScanId && localScans.length > 0 && (
            <div className="hv-pill-amber border rounded-2xl p-3.5 text-xs space-y-2.5">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <div className="space-y-1 flex-1 min-w-0">
                  <p className="font-bold text-[var(--text-primary)] leading-relaxed">
                    {isHindi ? TEMP_SCAN_AUTO_DELETE_WARNING_HI : TEMP_SCAN_AUTO_DELETE_WARNING}
                  </p>
                </div>
              </div>
              <div className="pl-6 space-y-1.5 pt-1 border-t border-amber-500/25">
                {localScans.slice(0, 1).map((scan) => (
                  <div
                    key={scan.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-[var(--bg-surface)]/80 border border-[var(--border-primary)] rounded-xl px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="font-semibold text-[var(--text-primary)] truncate max-w-[200px]">
                        {scan.fileName}
                      </span>
                      <span className="font-mono text-[10px] text-amber-500 font-bold">
                        {formatRemainingTimeShort(scan.expiresAtMs, Date.now(), isHindi)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadTempScanCopy(scan.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[10px] transition cursor-pointer shrink-0"
                    >
                      <Download className="w-3 h-3" />
                      <span>{isHindi ? 'लोकल कॉपी सेव करें' : 'Save Local Copy'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEP 1A: TAB 1 — BULK PDF & PHOTO SCANNER (UP TO 25 FILES + BATCH REVIEW TABLE) */}
          {!reviewData && !mismatchDialogVerification && (!allowBatchAndRapidGrid || importerTab === 'BULK_SCAN') && !allowAiScanner && (
            <div className="hv-elevated border border-amber-500/40 rounded-2xl p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto border border-amber-500/30">
                <Lock className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-black text-[var(--text-primary)]">
                {aiScannerLockReason === 'AMC_EXPIRED'
                  ? (isHindi ? 'वैकल्पिक वार्षिक AMC नवीनीकरण आवश्यक (Optional Annual AMC Renewal)' : 'Optional Annual AMC Renewal Required for AI Scanner')
                  : (isHindi ? 'AI बिल स्कैनर — Business Pro फीचर' : 'AI Bill Scanner Requires Business Pro')}
              </h4>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                {aiScannerLockReason === 'AMC_EXPIRED'
                  ? (isHindi
                      ? 'आपकी डेस्कटॉप ऑफ़लाइन बिलिंग हमेशा 100% चालू रहेगी। केवल AI स्कैनर व मोबाइल सिंक के लिए वैकल्पिक वार्षिक AMC नवीनीकरण उपलब्ध है।'
                      : 'Your Desktop Offline Billing remains 100% active forever. Renew your Optional Annual AMC to unlock AI Bill Scanning & Mobile Sync.')
                  : (isHindi
                      ? 'AI PDF/इमेज बिल स्कैनर अनलॉक करने के लिए Business Pro या Enterprise & CA में अपग्रेड करें। मैन्युअल व Rapid Grid एंट्री चालू है।'
                      : 'Upgrade to Business Pro or Enterprise & CA to unlock AI PDF/Image scanning. You can still use Rapid Month-End Entry Grid.')}
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {allowBatchAndRapidGrid && (
                  <button
                    type="button"
                    onClick={() => setImporterTab('RAPID_GRID')}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs transition cursor-pointer"
                  >
                    {isHindi ? 'Rapid Entry Grid खोलें' : 'Use Rapid Month-End Grid'}
                  </button>
                )}
                {onUpgradePlan && (
                  <button
                    type="button"
                    onClick={onUpgradePlan}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition cursor-pointer"
                  >
                    {aiScannerLockReason === 'AMC_EXPIRED'
                      ? (isHindi ? 'AMC नवीनीकरण विकल्प देखें' : 'View Optional AMC Renewal')
                      : (isHindi ? 'Business Pro में अपग्रेड करें' : 'Upgrade to Business Pro')}
                  </button>
                )}
              </div>
            </div>
          )}

          {!reviewData && !mismatchDialogVerification && (!allowBatchAndRapidGrid || importerTab === 'BULK_SCAN') && allowAiScanner && (
            <div className="space-y-4">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                accept=".pdf,image/*"
                multiple={allowBatchAndRapidGrid}
                className="hidden"
              />
              <input
                type="file"
                ref={batchAddInputRef}
                onChange={async (e) => {
                  const files: File[] = e.target.files ? (Array.from(e.target.files) as File[]) : [];
                  e.target.value = '';
                  if (files.length > 0) await processBatchFiles(files);
                }}
                accept=".pdf,image/*"
                multiple
                className="hidden"
              />

              {batchRows.length === 0 ? (
                <>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={handleDropFiles}
                    className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition group ${
                      isDragOver
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-[var(--border-subtle)] hover:border-amber-500/60 hv-elevated hover:bg-[var(--hover-surface)]'
                    }`}
                  >
                    {loading || batchScanning ? (
                      <div className="flex flex-col items-center gap-3">
                        <Loader2 className="w-10 h-10 text-amber-500 animate-spin" />
                        <p className="text-xs font-semibold text-amber-500">
                          {batchProgress
                            ? (isHindi
                                ? `स्कैन हो रहा है ${batchProgress.current}/${batchProgress.total}: ${batchProgress.fileName}`
                                : `Scanning ${batchProgress.current}/${batchProgress.total}: ${batchProgress.fileName}`)
                            : statusMsg}
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-3">
                        <div className="p-4 hv-pill-amber rounded-2xl border transition transform group-hover:scale-110">
                          <UploadCloud className="w-8 h-8" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-[var(--text-primary)]">
                            {allowBatchAndRapidGrid
                              ? (isHindi
                                  ? `1 से 25 ${docLabel} PDF या हस्तलिखित फ़ोटो अपलोड / ड्रॉप करें`
                                  : `Select or Drop 1–${MAX_BATCH_FILES} ${docLabel} PDFs or Handwritten Photos`)
                              : (isHindi
                                  ? `${docLabel} PDF या इमेज अपलोड करें`
                                  : `Upload ${docLabel} PDF or Image`)}
                          </p>
                          <p className="text-xs text-[var(--text-muted)] mt-1">
                            {allowBatchAndRapidGrid
                              ? (isHindi
                                  ? '1 फ़ाइल = विस्तृत आइटम जांच • 2–25 फ़ाइलें = बैच रिव्यू टेबल (1-क्लिक Save All Bills)'
                                  : '1 file = detailed line-item review • 2–25 files = editable Batch Queue Table (1-click Save All Bills)')
                              : (isHindi ? 'PDF, PNG, JPG, JPEG फ़ाइलें समर्थित हैं' : 'Supports PDF bills, scanned receipts, JPG, PNG')}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Highlights */}
                  <div className="space-y-2 hv-elevated p-4 rounded-2xl border border-[var(--border-primary)] text-xs">
                    <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>
                        {isHindi
                          ? '100% ऑफ़लाइन PDF एवं लोकल OCR (tesseract.js) — बिना AI कोटा या इंटरनेट के JPG/PNG और स्कैन बिल पढ़ें'
                          : '100% Offline PDF & Local OCR (tesseract.js) — extracts PDFs & handwritten bill photos with zero HTTP 429 quota'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>
                        {isSalesMode
                          ? (isHindi ? 'ग्राहक (Customer) लेज़र एवं आइटम मास्टर का स्वतः निर्माण' : 'Customer Ledgers & Supply Items auto-created if missing')
                          : (isHindi ? 'सप्लायर/वेन्डर लेज़र एवं स्टॉक आइटम का स्वतः निर्माण (Auto-Create)' : 'Vendor Ledger & Stock Items auto-created if missing')}
                      </span>
                    </div>
                    {!isSalesMode && (
                      <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                        <ShieldCheck className="w-4 h-4 text-indigo-500 shrink-0" />
                        <span>{isHindi ? 'खरीदार कंपनी एवं GSTIN सत्यापन गार्ड (गलत कंपनी का बिल इम्पोर्ट रोकता है)' : 'Buyer-Company & GSTIN Verification Guard (blocks invoices billed to other companies)'}</span>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* BATCH QUEUE REVIEW TABLE (UP TO 25 PDFS / HANDWRITTEN BILL PHOTOS) */
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDropFiles}
                  className="space-y-3"
                >
                  {/* Batch Queue Header Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 hv-elevated p-3 rounded-2xl border border-[var(--border-primary)]">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-extrabold text-[var(--text-primary)]">
                        {isHindi ? `बैच बिल कतार (${batchRows.length}/${MAX_BATCH_FILES})` : `Batch Scan Queue (${batchRows.length}/${MAX_BATCH_FILES} Bills)`}
                      </span>
                      {batchScanning && batchProgress ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full hv-pill-amber border text-[11px] font-bold">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>
                            {isHindi
                              ? `स्कैन ${batchProgress.current}/${batchProgress.total}: ${batchProgress.fileName}`
                              : `Scanning ${batchProgress.current}/${batchProgress.total}: ${batchProgress.fileName}`}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full hv-pill-emerald border text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{isHindi ? 'संपादन के लिए तैयार' : 'Ready for Review & 1-Click Post'}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {batchRows.length < MAX_BATCH_FILES && (
                        <button
                          type="button"
                          disabled={batchScanning}
                          onClick={() => batchAddInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-600 dark:text-amber-300 font-bold text-xs transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'और PDF/फ़ोटो जोड़ें' : `Add More Files (${MAX_BATCH_FILES - batchRows.length} left)`}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={batchScanning}
                        onClick={() => {
                          batchPreviewUrlsRef.current.forEach((u) => {
                            try { URL.revokeObjectURL(u); } catch {}
                          });
                          batchPreviewUrlsRef.current = [];
                          setBatchRows([]);
                          setBatchError(null);
                          setPreviewBatchRow(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--border-subtle)] hv-surface hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] font-semibold text-xs transition cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'कतार साफ़ करें' : 'Clear Queue'}</span>
                      </button>
                    </div>
                  </div>

                  {batchError && (
                    <div className="p-3 hv-pill-rose border rounded-xl text-xs font-bold flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{batchError}</span>
                      </div>
                      <button type="button" onClick={() => setBatchError(null)}>
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Inline Quick Preview Drawer for Selected Batch Row */}
                  {previewBatchRow && previewBatchRow.previewUrl && (
                    <div className="hv-surface border border-amber-500/40 rounded-2xl overflow-hidden shadow-md">
                      <div className="px-3.5 py-2 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between text-xs font-bold">
                        <span className="truncate">
                          {isHindi ? `बिल प्रीव्यू: ${previewBatchRow.fileName}` : `Bill Preview: ${previewBatchRow.fileName}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPreviewBatchRow(null)}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      {previewBatchRow.isPdf ? (
                        <iframe src={previewBatchRow.previewUrl} title={previewBatchRow.fileName} className="w-full h-64 bg-white" />
                      ) : (
                        <div className="p-2 bg-slate-950/70 flex justify-center max-h-72 overflow-auto">
                          <img src={previewBatchRow.previewUrl} alt={previewBatchRow.fileName} className="max-h-64 object-contain rounded-lg" />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Editable Batch Review Table */}
                  <div className="border border-[var(--border-primary)] rounded-2xl overflow-x-auto hv-surface shadow-sm">
                    <table className="w-full text-xs text-left min-w-[920px]">
                      <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-primary)]">
                        <tr>
                          <th className="p-2.5 w-8 text-center">#</th>
                          <th className="p-2.5 w-36">{isHindi ? 'फ़ाइल / प्रीव्यू' : 'File & Status'}</th>
                          <th className="p-2.5 w-32">{isHindi ? 'बिल / इनवॉइस नं.' : 'Invoice No *'}</th>
                          <th className="p-2.5 w-32">{isHindi ? 'दिनांक' : 'Date *'}</th>
                          <th className="p-2.5 min-w-[180px]">{partyLabel} *</th>
                          <th className="p-2.5 w-36">{isHindi ? 'GSTIN (वैकल्पिक)' : 'GSTIN'}</th>
                          <th className="p-2.5 w-28 text-right">{isHindi ? 'कर योग्य ₹' : 'Taxable ₹ *'}</th>
                          <th className="p-2.5 w-20 text-right">{isHindi ? 'GST %' : 'GST %'}</th>
                          <th className="p-2.5 w-28 text-right">{isHindi ? 'कुल ₹' : 'Total ₹'}</th>
                          <th className="p-2.5 w-20 text-center">{isHindi ? 'क्रिया' : 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-primary)]">
                        {batchRows.map((row, idx) => {
                          const rowTaxable = Math.max(0, Number(row.taxableAmount) || 0);
                          const rowTotal = Math.round((rowTaxable * (1 + (Number(row.gstPercent) || 0) / 100) + (Number(row.roundOff) || 0)) * 100) / 100;
                          const matchedParty = row.partyName.trim()
                            ? modeFilteredParties.some(
                                (p) =>
                                  p.name.trim().toLowerCase() === row.partyName.trim().toLowerCase() ||
                                  (row.gstin && p.gstin && p.gstin.toUpperCase() === row.gstin.toUpperCase())
                              )
                            : false;
                          const dateOk = Boolean(row.date && isDateInFinancialYear(normalizeDateISO(row.date) || row.date, fyRange.fyStart));

                          return (
                            <tr key={row.id} className="hover:bg-[var(--hover-surface)] transition align-top">
                              <td className="p-2 text-center font-mono text-[var(--text-muted)] pt-3">{idx + 1}</td>
                              <td className="p-2">
                                <div className="flex items-center gap-1.5">
                                  {row.isPdf ? (
                                    <FileText className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                  ) : (
                                    <ImageIcon className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                  )}
                                  <span className="truncate max-w-[95px] font-semibold text-[var(--text-primary)]" title={row.fileName}>
                                    {row.fileName}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 mt-1">
                                  {row.status === 'SCANNING' || row.status === 'QUEUED' ? (
                                    <span className="text-[10px] font-bold text-amber-500 inline-flex items-center gap-1">
                                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                      {row.status === 'SCANNING' ? 'Scanning...' : 'Queued'}
                                    </span>
                                  ) : (
                                    <span className={`text-[10px] font-bold ${row.parseSource === 'MANUAL_FALLBACK' ? 'text-amber-500' : 'text-emerald-500'}`}>
                                      {row.parseSource === 'LOCAL_PDF'
                                        ? 'PDF'
                                        : row.parseSource === 'LOCAL_OCR'
                                          ? 'OCR'
                                          : row.parseSource === 'AI_VISION'
                                            ? 'AI'
                                            : 'Manual'}
                                    </span>
                                  )}
                                  {row.previewUrl && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewBatchRow(previewBatchRow?.id === row.id ? null : row)}
                                      className="text-[10px] text-indigo-500 hover:underline font-bold inline-flex items-center gap-0.5 cursor-pointer"
                                    >
                                      <Eye className="w-2.5 h-2.5" />
                                      <span>View</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  value={row.invoiceNo}
                                  onChange={(e) =>
                                    setBatchRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, invoiceNo: e.target.value } : r)))
                                  }
                                  placeholder="INV-001"
                                  className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-amber-500"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="date"
                                  value={row.date}
                                  onChange={(e) =>
                                    setBatchRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, date: e.target.value } : r)))
                                  }
                                  className={`w-full hv-input border rounded-lg px-1.5 py-1.5 text-xs font-mono focus:outline-none ${
                                    dateOk ? 'border-[var(--border-subtle)] focus:border-amber-500' : 'border-rose-500 text-rose-500'
                                  }`}
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  list="hv-importer-party-list"
                                  value={row.partyName}
                                  onChange={(e) => {
                                    const nextName = e.target.value;
                                    const found = modeFilteredParties.find((p) => p.name.trim().toLowerCase() === nextName.trim().toLowerCase());
                                    setBatchRows((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id
                                          ? {
                                              ...r,
                                              partyName: nextName,
                                              gstin: !r.gstin && found?.gstin && found.gstin !== 'URP' ? found.gstin.toUpperCase() : r.gstin,
                                            }
                                          : r
                                      )
                                    );
                                  }}
                                  placeholder={isSalesMode ? 'Customer Name' : 'Vendor Name'}
                                  className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-amber-500"
                                />
                                {row.partyName.trim() && (
                                  <span className={`block text-[10px] font-semibold mt-0.5 ${matchedParty ? 'text-emerald-500' : 'text-amber-500'}`}>
                                    {matchedParty ? '✓ Existing Ledger' : '+ Auto-Create Party'}
                                  </span>
                                )}
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  maxLength={15}
                                  value={row.gstin}
                                  onChange={(e) =>
                                    setBatchRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, gstin: e.target.value.toUpperCase() } : r)))
                                  }
                                  placeholder="Optional 15-char"
                                  className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs font-mono uppercase focus:outline-none focus:border-amber-500"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={row.taxableAmount || ''}
                                  onChange={(e) =>
                                    setBatchRows((prev) =>
                                      prev.map((r) => (r.id === row.id ? { ...r, taxableAmount: parseFloat(e.target.value) || 0 } : r))
                                    )
                                  }
                                  placeholder="0.00"
                                  className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-right font-bold focus:outline-none focus:border-amber-500"
                                />
                              </td>
                              <td className="p-2">
                                <select
                                  value={row.gstPercent}
                                  onChange={(e) =>
                                    setBatchRows((prev) =>
                                      prev.map((r) => (r.id === row.id ? { ...r, gstPercent: parseFloat(e.target.value) || 0 } : r))
                                    )
                                  }
                                  className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-1 py-1.5 text-xs font-mono text-right focus:outline-none focus:border-amber-500"
                                >
                                  <option value={0}>0%</option>
                                  <option value={5}>5%</option>
                                  <option value={12}>12%</option>
                                  <option value={18}>18%</option>
                                  <option value={28}>28%</option>
                                </select>
                              </td>
                              <td className="p-2.5 text-right font-mono tabular-nums font-extrabold text-[var(--text-primary)] pt-3">
                                ₹{rowTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="p-2 text-center pt-2.5">
                                <div className="inline-flex items-center gap-1">
                                  {row.detailedReview && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingBatchRowId(row.id);
                                        setFileName(row.fileName);
                                        setParseSource(row.parseSource);
                                        setOcrRawText(row.ocrRawText || '');
                                        if (row.previewUrl) {
                                          setAttachedPreviewUrl(row.previewUrl);
                                          setAttachedPreviewIsPdf(row.isPdf);
                                        }
                                        setReviewData({
                                          ...row.detailedReview!,
                                          supplierName: row.partyName,
                                          supplierGstin: row.gstin,
                                          supplierInvoiceNo: row.invoiceNo,
                                          invoiceDate: row.date,
                                          dueDate: row.date,
                                          items:
                                            row.detailedReview!.items.length > 0
                                              ? row.detailedReview!.items
                                              : [
                                                  {
                                                    id: `itm_${row.id}`,
                                                    itemName: `${isSalesMode ? 'Sales Supply' : 'Purchase Supply'} @ ${row.gstPercent}%`,
                                                    hsnSacCode: '9997',
                                                    quantity: 1,
                                                    unit: 'NOS',
                                                    rate: row.taxableAmount,
                                                    discountPercent: 0,
                                                    taxRate: row.gstPercent,
                                                  },
                                                ],
                                        });
                                      }}
                                      title={isHindi ? 'लाइन आइटम एडिट करें' : 'Edit Line Items'}
                                      className="px-1.5 py-1 rounded-lg text-[10px] font-bold hv-pill-indigo border cursor-pointer"
                                    >
                                      Items
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={batchScanning}
                                    onClick={() => setBatchRows((prev) => prev.filter((r) => r.id !== row.id))}
                                    className="p-1 text-rose-500 hover:bg-rose-500/15 rounded-lg transition cursor-pointer disabled:opacity-40"
                                    title={isHindi ? 'हटाएँ' : 'Remove row'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Sticky Batch Save Footer */}
                  <div className="hv-elevated p-4 rounded-2xl border border-[var(--border-primary)] flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="grid grid-cols-3 gap-4 text-xs w-full sm:w-auto">
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)]">{isHindi ? 'कुल कर योग्य' : 'Total Taxable'}</span>
                        <span className="font-mono tabular-nums font-bold text-[var(--text-primary)]">
                          ₹{batchSummary.taxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)]">{isHindi ? 'कुल GST कर' : 'Total GST'}</span>
                        <span className="font-mono tabular-nums font-bold text-emerald-500">
                          ₹{batchSummary.tax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)]">{isHindi ? 'कुल बिल योग' : 'Batch Grand Total'}</span>
                        <span className="font-mono tabular-nums font-extrabold text-amber-500 text-sm">
                          ₹{batchSummary.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={batchScanning || batchSaving || batchRows.length === 0}
                      onClick={handleSaveBatchRows}
                      className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 disabled:opacity-50 text-white hv-keep-white font-extrabold rounded-xl shadow-lg shadow-amber-500/20 text-xs transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      {batchSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      <span>
                        {batchSaving
                          ? (isHindi ? 'बिल सेव हो रहे हैं...' : 'Posting Bills...')
                          : (isHindi ? `सभी ${batchRows.length} बिल सेव करें (Save All Bills)` : `Save All Bills (${batchRows.length})`)}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {(extractionFailed || errorMsg) && batchRows.length === 0 && (
                <div className="p-4 hv-pill-rose border rounded-2xl text-xs space-y-3 shadow-sm">
                  <div className="flex items-start gap-2.5 font-bold">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-extrabold">
                          {isHindi ? 'AI एक्सट्रैक्शन विफल' : 'AI Extraction Failed'}
                        </p>
                        {errorMeta && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600/15 border border-rose-500/40 text-rose-700 dark:text-rose-200 uppercase tracking-wide">
                            {isHindi ? errorMeta.labelHi : errorMeta.label}
                          </span>
                        )}
                      </div>
                      {errorMsg && (
                        <p className="text-[11px] font-medium opacity-95 leading-relaxed break-words">{errorMsg}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        void purgeCurrentPurchaseScan();
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] hv-surface hover:bg-[var(--hover-surface)] text-[var(--text-primary)] font-bold text-xs shadow-sm transition cursor-pointer shrink-0"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>
                        {isHindi ? 'मैन्युअल एंट्री जारी रखें' : 'Continue Manually'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleRetryScan}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-extrabold text-xs shadow transition cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                      <span>{isHindi ? 'पुनः स्कैन करें (Retry Scan)' : 'Retry Scan'}</span>
                    </button>
                  </div>
                </div>
              )}

              {batchRows.length === 0 && (
                <div className="flex items-center justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      void purgeCurrentPurchaseScan();
                      onClose();
                    }}
                    className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] underline underline-offset-2 transition cursor-pointer"
                  >
                    {isHindi ? `या बिना स्कैन के मैन्युअल ${docLabel} एंट्री जारी रखें →` : `Or skip scanning and continue to ${docLabel} manually →`}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STEP 1B: TAB 2 — RAPID MONTH-END ENTRY GRID (KEYBOARD SPREADSHEET) */}
          {!reviewData && !mismatchDialogVerification && allowBatchAndRapidGrid && importerTab === 'RAPID_GRID' && (
            <div className="space-y-4 animate-fadeIn">
              {/* Quick Fill Toolbar */}
              <div className="hv-elevated p-3.5 rounded-2xl border border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="font-extrabold text-[var(--text-primary)]">
                      {isHindi ? 'त्वरित स्प्रेडशीट प्रविष्टि' : 'Rapid Keyboard Grid'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--text-muted)] font-semibold">{isHindi ? 'डिफ़ॉल्ट दिनांक:' : 'Default Date:'}</span>
                    <input
                      type="date"
                      value={rapidDefaultDate}
                      onChange={(e) => setRapidDefaultDate(e.target.value)}
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--text-muted)] font-semibold">{isHindi ? 'डिफ़ॉल्ट GST:' : 'Default GST:'}</span>
                    <select
                      value={rapidDefaultGst}
                      onChange={(e) => setRapidDefaultGst(parseFloat(e.target.value) || 0)}
                      className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs font-mono"
                    >
                      <option value={0}>0%</option>
                      <option value={5}>5%</option>
                      <option value={12}>12%</option>
                      <option value={18}>18%</option>
                      <option value={28}>28%</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] text-indigo-500 font-bold hidden sm:inline">
                    {isHindi ? '↵ Enter दबाएँ: अगला सेल / नई पंक्ति' : 'Press ↵ Enter in Taxable/GST to jump to next row'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setRapidRows((prev) => [
                        ...prev,
                        ...Array.from({ length: 5 }, () => createBlankRapidRow(rapidDefaultDate, rapidDefaultGst)),
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl hv-pill-indigo border font-bold text-xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+5 Rows</span>
                  </button>
                </div>
              </div>

              {rapidError && (
                <div className="p-3 hv-pill-rose border rounded-xl text-xs font-bold flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{rapidError}</span>
                  </div>
                  <button type="button" onClick={() => setRapidError(null)}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Spreadsheet Table */}
              <div className="border border-[var(--border-primary)] rounded-2xl overflow-x-auto hv-surface shadow-sm">
                <table className="w-full text-xs text-left min-w-[840px]">
                  <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)] font-bold border-b border-[var(--border-primary)]">
                    <tr>
                      <th className="p-2.5 w-10 text-center">#</th>
                      <th className="p-2.5 w-32">{isHindi ? 'दिनांक *' : 'Date *'}</th>
                      <th className="p-2.5 w-32">{isHindi ? 'बिल / इनवॉइस नं. *' : 'Bill No *'}</th>
                      <th className="p-2.5 min-w-[190px]">{partyLabel} *</th>
                      <th className="p-2.5 w-36">{isHindi ? 'GSTIN (वैकल्पिक)' : 'GSTIN (Optional)'}</th>
                      <th className="p-2.5 w-28 text-right">{isHindi ? 'कर योग्य ₹ *' : 'Taxable ₹ *'}</th>
                      <th className="p-2.5 w-20 text-right">{isHindi ? 'GST %' : 'GST %'}</th>
                      <th className="p-2.5 w-28 text-right">{isHindi ? 'स्वतः योग ₹' : 'Auto Total ₹'}</th>
                      <th className="p-2.5 w-10 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-primary)]">
                    {rapidRows.map((row, idx) => {
                      const txNum = parseFloat(row.taxableAmount) || 0;
                      const autoTotal = Math.round(txNum * (1 + (Number(row.gstPercent) || 0) / 100) * 100) / 100;
                      const dateOk = Boolean(row.date && isDateInFinancialYear(normalizeDateISO(row.date) || row.date, fyRange.fyStart));
                      const hasContent = Boolean(row.billNo.trim() || row.partyName.trim() || txNum > 0);
                      const partyMatched = row.partyName.trim()
                        ? modeFilteredParties.some((p) => p.name.trim().toLowerCase() === row.partyName.trim().toLowerCase())
                        : false;

                      return (
                        <tr key={row.id} className="hover:bg-[var(--hover-surface)] transition">
                          <td className="p-1.5 text-center font-mono text-[var(--text-muted)]">{idx + 1}</td>
                          <td className="p-1.5">
                            <input
                              type="date"
                              data-rapid={`${idx}-date`}
                              value={row.date}
                              onChange={(e) => handleRapidRowChange(row.id, 'date', e.target.value)}
                              onKeyDown={(e) => handleRapidCellEnter(e, idx, 'date')}
                              className={`w-full hv-input border rounded-lg px-2 py-1.5 text-xs font-mono focus:outline-none ${
                                !hasContent || dateOk ? 'border-[var(--border-subtle)] focus:border-indigo-500' : 'border-rose-500 text-rose-500'
                              }`}
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              ref={(el) => {
                                rapidBillNoInputRefs.current[row.id] = el;
                              }}
                              type="text"
                              data-rapid={`${idx}-billNo`}
                              value={row.billNo}
                              onChange={(e) => handleRapidRowChange(row.id, 'billNo', e.target.value)}
                              onKeyDown={(e) => handleRapidCellEnter(e, idx, 'billNo')}
                              placeholder={isSalesMode ? 'INV-101' : 'BILL-101'}
                              className="w-full hv-input border border-[var(--border-subtle)] focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              list="hv-importer-party-list"
                              data-rapid={`${idx}-partyName`}
                              value={row.partyName}
                              onChange={(e) => handleRapidRowChange(row.id, 'partyName', e.target.value)}
                              onKeyDown={(e) => handleRapidCellEnter(e, idx, 'partyName')}
                              placeholder={isSalesMode ? 'Customer Name (type to search/add)' : 'Supplier Name (type to search/add)'}
                              className="w-full hv-input border border-[var(--border-subtle)] focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                            />
                            {row.partyName.trim() && (
                              <span className={`block text-[9px] font-semibold mt-0.5 px-1 ${partyMatched ? 'text-emerald-500' : 'text-amber-500'}`}>
                                {partyMatched ? '✓ Existing Party' : '+ New Party Ledger'}
                              </span>
                            )}
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              maxLength={15}
                              data-rapid={`${idx}-gstin`}
                              value={row.gstin}
                              onChange={(e) => handleRapidRowChange(row.id, 'gstin', e.target.value.toUpperCase())}
                              onKeyDown={(e) => handleRapidCellEnter(e, idx, 'gstin')}
                              placeholder="Optional GSTIN"
                              className="w-full hv-input border border-[var(--border-subtle)] focus:border-indigo-500 rounded-lg px-2 py-1.5 text-xs font-mono uppercase focus:outline-none"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              data-rapid={`${idx}-taxableAmount`}
                              value={row.taxableAmount}
                              onChange={(e) => handleRapidRowChange(row.id, 'taxableAmount', e.target.value)}
                              onKeyDown={(e) => handleRapidCellEnter(e, idx, 'taxableAmount')}
                              placeholder="0.00"
                              className="w-full hv-input border border-[var(--border-subtle)] focus:border-indigo-500 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-right font-bold focus:outline-none"
                            />
                          </td>
                          <td className="p-1.5">
                            <select
                              data-rapid={`${idx}-gstPercent`}
                              value={row.gstPercent}
                              onChange={(e) => handleRapidRowChange(row.id, 'gstPercent', parseFloat(e.target.value) || 0)}
                              onKeyDown={(e) => handleRapidCellEnter(e, idx, 'gstPercent')}
                              className="w-full hv-input border border-[var(--border-subtle)] focus:border-indigo-500 rounded-lg px-1.5 py-1.5 text-xs font-mono text-right focus:outline-none"
                            >
                              <option value={0}>0%</option>
                              <option value={5}>5%</option>
                              <option value={12}>12%</option>
                              <option value={18}>18%</option>
                              <option value={28}>28%</option>
                            </select>
                          </td>
                          <td className="p-2 text-right font-mono tabular-nums font-extrabold text-[var(--text-primary)]">
                            ₹{autoTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="p-1.5 text-center">
                            {rapidRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setRapidRows((prev) => prev.filter((r) => r.id !== row.id))}
                                className="p-1 text-rose-500 hover:bg-rose-500/15 rounded-lg transition cursor-pointer"
                                title="Delete row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Sticky Rapid Grid Footer */}
              <div className="hv-elevated p-4 rounded-2xl border border-[var(--border-primary)] flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="grid grid-cols-3 gap-4 text-xs w-full sm:w-auto">
                  <div>
                    <span className="block text-[10px] text-[var(--text-muted)]">{isHindi ? 'सक्रिय बिल' : 'Bills Ready'}</span>
                    <span className="font-mono tabular-nums font-bold text-[var(--text-primary)]">{rapidSummary.activeCount}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[var(--text-muted)]">{isHindi ? 'कर योग्य + GST' : 'Taxable + GST'}</span>
                    <span className="font-mono tabular-nums font-bold text-emerald-500">
                      ₹{rapidSummary.taxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })} + ₹{rapidSummary.tax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[var(--text-muted)]">{isHindi ? 'कुल योग' : 'Grand Total'}</span>
                    <span className="font-mono tabular-nums font-extrabold text-indigo-500 text-sm">
                      ₹{rapidSummary.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={rapidSaving || rapidSummary.activeCount === 0}
                  onClick={handleSaveRapidGridRows}
                  className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-500 hover:to-indigo-600 disabled:opacity-50 text-white hv-keep-white font-extrabold rounded-xl shadow-lg shadow-indigo-500/20 text-xs transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {rapidSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>
                    {rapidSaving
                      ? (isHindi ? 'बिल सेव हो रहे हैं...' : 'Posting Bills...')
                      : (isHindi ? `सभी ${rapidSummary.activeCount} बिल सेव करें (Save All Bills)` : `Save All Bills (${rapidSummary.activeCount})`)}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: REVIEW & CONFIRMATION SCREEN */}
          {reviewData && !mismatchDialogVerification && (
            <div className="space-y-5 animate-fadeIn">

              {/* Top Non-Blocking Preview Info Banner on Buyer Mismatch (Super Admin / Demo Mode Only) */}
              {liveBuyerVerification?.status === 'MISMATCH' && previewAccountPolicy.allowed && (
                <div
                  role="status"
                  className="rounded-2xl border border-sky-500/40 bg-sky-500/10 text-sky-900 dark:text-sky-200 p-3.5 text-xs flex items-start gap-2.5 shadow-sm"
                >
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
                  <div className="space-y-1 flex-1">
                    <p className="font-extrabold text-sky-950 dark:text-sky-100">
                      {isHindi
                        ? `खरीदार असंगति प्रीव्यू सूचना (${previewAccountPolicy.mode === 'SUPER_ADMIN' ? 'Super Admin' : 'Demo Mode'}) — नॉन-ब्लॉकिंग प्रीव्यू इम्पोर्ट सक्रिय`
                        : `Buyer Mismatch Preview Info (${previewAccountPolicy.mode === 'SUPER_ADMIN' ? 'Super Admin' : 'Demo Mode'}) — Non-Blocking Preview Import Allowed`}
                    </p>
                    <p className="text-[11px] leading-relaxed opacity-90">
                      {isHindi
                        ? `बिल पर खरीदार "${liveBuyerVerification.buyerName || liveBuyerVerification.buyerGstin || 'अन्य कंपनी'}" सक्रिय कंपनी "${liveBuyerVerification.activeCompanyName}" से अलग है। मूल्यांकन/सुपर एडमिन के लिए प्रीव्यू इम्पोर्ट खुला है (नियमित ग्राहक खातों में यह सख्त रूप से रोका जाता है)।`
                        : `Invoice buyer "${liveBuyerVerification.buyerName || liveBuyerVerification.buyerGstin || 'Different Company'}" differs from active company "${liveBuyerVerification.activeCompanyName}". Non-blocking preview import is enabled here, while regular customer accounts strictly block buyer mismatches.`}
                    </p>
                  </div>
                </div>
              )}

              {/* Non-Blocking AI Fallback Banner (HTTP 429 / Offline / Scanned Image) */}
              {aiFallbackNotice && (
                <div
                  role="status"
                  className="rounded-2xl border border-amber-500/45 bg-amber-500/10 text-amber-900 dark:text-amber-100 p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-extrabold">
                        {parseSource === 'LOCAL_PDF'
                          ? (isHindi ? 'लोकल PDF एक्सट्रैक्शन सक्रिय (0 AI कोटा खर्च)' : 'Local PDF Extraction Active (0 AI Quota Used)')
                          : parseSource === 'LOCAL_OCR'
                            ? (isHindi ? 'ऑफ़लाइन OCR एक्सट्रैक्शन सक्रिय (0 AI कोटा खर्च)' : 'Offline OCR Extraction Active (0 AI Quota Used)')
                            : (isHindi ? 'AI अस्थायी रूप से अनुपलब्ध — संपादन योग्य बिल ग्रिड खुला है' : 'AI Unavailable — Editable Bill Grid Ready')}
                      </p>
                      <p className="text-[11px] opacity-90 leading-relaxed break-words">{aiFallbackNotice}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleRetryScan}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[11px] shadow-sm transition cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>{isHindi ? 'AI पुनः प्रयास' : 'Retry AI Scan'}</span>
                  </button>
                </div>
              )}

              {/* Top Banner with File Info */}
              <div className="flex flex-wrap items-center justify-between gap-2 hv-pill-amber border rounded-2xl p-3.5 px-4 text-xs">
                <div className="flex items-center gap-2 font-medium flex-wrap">
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>{isHindi ? `फ़ाइल: ${fileName}` : `Parsed File: ${fileName}`}</span>
                  <span className="hv-elevated border border-[var(--border-subtle)] text-indigo-500 px-2 py-0.5 rounded-full text-[10px] font-bold">
                    {fyRange.label}
                  </span>
                  {parseSource === 'LOCAL_PDF' && (
                    <span className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full text-[10px] font-extrabold">
                      {isHindi ? 'लोकल PDF • 0 AI कोटा' : 'Parsed Locally • 0 AI Quota'}
                    </span>
                  )}
                  {parseSource === 'LOCAL_OCR' && (
                    <span className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full text-[10px] font-extrabold">
                      {isHindi ? 'ऑफ़लाइन OCR • 0 AI कोटा' : 'Offline OCR • 0 AI Quota'}
                    </span>
                  )}
                  {parseSource === 'AI_VISION' && (
                    <span className="bg-indigo-500/15 border border-indigo-500/40 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-full text-[10px] font-extrabold">
                      {isHindi ? 'AI विज़न से निकाला गया' : 'AI Vision Extracted'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {attachedPreviewUrl && (
                    <button
                      type="button"
                      onClick={() => setShowBillPreview((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] hv-surface hover:bg-[var(--hover-surface)] text-[11px] font-bold text-[var(--text-primary)] transition cursor-pointer"
                    >
                      {showBillPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{showBillPreview ? (isHindi ? 'बिल छिपाएँ' : 'Hide Bill') : (isHindi ? 'बिल देखें' : 'View Bill')}</span>
                    </button>
                  )}
                  {ocrRawText && (
                    <button
                      type="button"
                      onClick={() => setShowOcrText((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 transition cursor-pointer"
                    >
                      <FileText className="w-3 h-3" />
                      <span>{showOcrText ? (isHindi ? 'OCR टेक्स्ट छिपाएँ' : 'Hide OCR Text') : (isHindi ? 'OCR टेक्स्ट देखें' : 'View OCR Text')}</span>
                    </button>
                  )}
                  {(parseSource === 'LOCAL_PDF' || parseSource === 'LOCAL_OCR') && lastUploadedFileRef.current && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => lastUploadedFileRef.current && void processPurchaseFile(lastUploadedFileRef.current, { forceAi: true })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-[11px] font-bold text-indigo-600 dark:text-indigo-300 transition cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                      <span>{isHindi ? 'AI से बेहतर करें' : 'Enhance with AI'}</span>
                    </button>
                  )}
                  {allowBatchAndRapidGrid && (
                    <button
                      type="button"
                      onClick={handleMoveSingleReviewToBatch}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-bold text-amber-700 dark:text-amber-300 transition cursor-pointer"
                    >
                      <Layers className="w-3 h-3" />
                      <span>{editingBatchRowId ? (isHindi ? 'बैच कतार पर लौटें' : 'Back to Batch Table') : (isHindi ? 'बैच में जोड़ें (+ और बिल)' : 'Move to Batch Queue')}</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      void purgeCurrentPurchaseScan();
                      lastUploadedFileRef.current = null;
                      setNewPreviewFile(null, false);
                      setParseSource(null);
                      setAiFallbackNotice(null);
                      setOcrRawText('');
                      setShowOcrText(false);
                      setShowBillPreview(false);
                      setEditingBatchRowId(null);
                      setReviewData(null);
                      setValidationError(null);
                      setAdminOverrideRecord(null);
                      setExtractionFailed(false);
                      setFileName('');
                      setErrorMeta(null);
                      setErrorMsg(null);
                      if (fileInputRef.current) {
                        fileInputRef.current.value = '';
                      }
                    }}
                    className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition underline underline-offset-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'दूसरी फ़ाइल चुनें' : 'Upload another file'}</span>
                  </button>
                </div>
              </div>

              {/* Optional Collapsible Raw OCR Text Panel */}
              {showOcrText && ocrRawText && (
                <div className="hv-surface border border-emerald-500/35 rounded-2xl overflow-hidden shadow-sm">
                  <div className="px-3.5 py-2 hv-elevated border-b border-emerald-500/25 flex items-center justify-between text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    <span>{isHindi ? 'ऑफ़लाइन OCR द्वारा निकाला गया टेक्स्ट (tesseract.js)' : 'Raw Text Extracted by Offline OCR (tesseract.js)'}</span>
                    <button
                      type="button"
                      onClick={() => setShowOcrText(false)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <pre className="p-3 text-[11px] font-mono whitespace-pre-wrap break-words max-h-56 overflow-auto text-[var(--text-primary)] bg-[var(--bg-surface)]">
                    {ocrRawText}
                  </pre>
                </div>
              )}

              {/* Inline Attached Bill Preview (auto-shown on 429/offline/OCR fallback) */}
              {showBillPreview && attachedPreviewUrl && (
                <div className="hv-surface border border-[var(--border-primary)] rounded-2xl overflow-hidden shadow-sm">
                  <div className="px-3.5 py-2 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between text-[11px] font-bold text-[var(--text-secondary)]">
                    <span>{isHindi ? `संलग्न बिल प्रीव्यू: ${fileName}` : `Attached Bill Preview: ${fileName}`}</span>
                    <button
                      type="button"
                      onClick={() => setShowBillPreview(false)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {attachedPreviewIsPdf ? (
                    <iframe
                      src={attachedPreviewUrl}
                      title="Attached Purchase Invoice PDF Preview"
                      className="w-full h-72 bg-white"
                    />
                  ) : (
                    <div className="p-2 bg-slate-950/60 flex justify-center max-h-80 overflow-auto">
                      <img
                        src={attachedPreviewUrl}
                        alt="Attached Purchase Invoice Preview"
                        className="max-h-72 object-contain rounded-lg"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Buyer (Billed To) Verification Strip */}
              {liveBuyerVerification && (
                <div
                  className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                    liveBuyerVerification.status === 'MISMATCH' && !liveBuyerVerification.allowPreviewBypass && !adminOverrideRecord
                      ? 'hv-pill-rose'
                      : liveBuyerVerification.status === 'MISMATCH' && previewAccountPolicy.allowed
                      ? 'border-sky-500/40 bg-sky-500/5 text-[var(--text-primary)]'
                      : adminOverrideRecord
                      ? 'hv-pill-amber'
                      : liveBuyerVerification.status === 'VERIFIED_MATCH'
                      ? 'hv-pill-emerald'
                      : 'hv-elevated border-[var(--border-primary)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-extrabold">
                      {liveBuyerVerification.status === 'MISMATCH' && !liveBuyerVerification.allowPreviewBypass && !adminOverrideRecord ? (
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {isHindi
                          ? 'खरीदार कंपनी सत्यापन (Invoice Buyer Verification)'
                          : 'Invoice Buyer (Billed To) Verification'}
                      </span>
                    </div>
                    <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full hv-surface border border-[var(--border-subtle)]">
                      {liveBuyerVerification.status === 'MISMATCH' && previewAccountPolicy.allowed
                        ? isHindi
                          ? 'प्रीव्यू असंगति अनुमत (Non-Blocking)'
                          : 'PREVIEW IMPORT ALLOWED'
                        : adminOverrideRecord
                        ? isHindi
                          ? 'एडमिन ओवरराइड सक्रिय (Audit Logged)'
                          : 'ADMIN OVERRIDE ACTIVE (Audit Logged)'
                        : liveBuyerVerification.status === 'VERIFIED_MATCH'
                        ? isHindi
                          ? 'सत्यापित मिलान (Verified Match)'
                          : 'VERIFIED MATCH'
                        : liveBuyerVerification.status === 'MISMATCH'
                        ? isHindi
                          ? 'असंगति — रोका गया'
                          : 'MISMATCH — BLOCKED'
                        : isHindi
                        ? 'बिल पर खरीदार विवरण नहीं मिला'
                        : 'BUYER DETAILS NOT PRINTED'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-[var(--text-muted)] mb-1">
                        {isHindi ? 'बिल पर खरीदार का नाम (Billed To Name)' : 'Extracted Buyer / Billed To Name'}
                      </label>
                      <input
                        type="text"
                        value={reviewData.buyerName}
                        onChange={(e) => {
                          if (!previewAccountPolicy.allowed) setAdminOverrideRecord(null);
                          setReviewData({ ...reviewData, buyerName: e.target.value });
                        }}
                        placeholder={isHindi ? 'इनवॉइस खरीदार का नाम' : 'Billed To company name'}
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[var(--text-muted)] mb-1">
                        {isHindi ? 'बिल पर खरीदार GSTIN (Buyer GSTIN)' : 'Extracted Buyer GSTIN'}
                      </label>
                      <input
                        type="text"
                        maxLength={15}
                        value={reviewData.buyerGstin}
                        onChange={(e) => {
                          if (!previewAccountPolicy.allowed) setAdminOverrideRecord(null);
                          setReviewData({ ...reviewData, buyerGstin: e.target.value.toUpperCase() });
                        }}
                        placeholder="15-digit Buyer GSTIN (if printed)"
                        className="w-full hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs font-mono uppercase focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Out-of-Financial-Year Guard Warning */}
              {!isReviewDateInFY && (
                <div className="p-3.5 hv-pill-rose border rounded-2xl text-xs flex items-start gap-2.5 shadow-lg">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold">
                      {isHindi
                        ? `⚠️ पुरानी / बाहरी वित्तीय वर्ष तिथि पकड़ी गई (${reviewData.invoiceDate})`
                        : `⚠️ Out-of-Financial-Year Bill Date Detected (${reviewData.invoiceDate})`}
                    </p>
                    <p className="text-[11px] opacity-90 mt-0.5">
                      {isHindi
                        ? `सक्रिय वित्तीय वर्ष ${fyRange.label} (${fyRange.displayRange}) है। यह बिल इस वित्तीय वर्ष का नहीं है — सेव करने से पहले बिल दिनांक की जाँच करें या सही वित्तीय वर्ष में जाएं।`
                        : `Active Financial Year is ${fyRange.label} (${fyRange.displayRange}). Bills outside this period are blocked from posting to keep P&L and GST accurate.`}
                    </p>
                  </div>
                </div>
              )}

              {/* Validation Error Banner */}
              {validationError && (
                <div className="p-3.5 hv-pill-rose border rounded-2xl text-xs font-bold flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{validationError}</span>
                  </div>
                  <button type="button" onClick={() => setValidationError(null)} className="opacity-80 hover:opacity-100 cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Party & Invoice Meta Controls */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 hv-elevated p-4 md:p-5 rounded-2xl border border-[var(--border-primary)]">
                {/* Party Name */}
                <div className="space-y-1.5 md:col-span-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-amber-500" />
                      <span>
                        {isSalesMode
                          ? (isHindi ? 'ग्राहक का नाम (Customer Name)' : 'Customer / Party Name')
                          : (isHindi ? 'सप्लायर / वेन्डर का नाम (Supplier Name)' : 'Supplier / Vendor Name')}
                      </span>
                    </label>
                    {modeFilteredParties.some(p => p.name.trim().toLowerCase() === reviewData.supplierName.trim().toLowerCase() || (reviewData.supplierGstin && p.gstin === reviewData.supplierGstin)) ? (
                      <span className="text-[11px] hv-pill-emerald font-medium flex items-center gap-1 px-2 py-0.5 rounded-full border">
                        <CheckCircle2 className="w-3 h-3" /> {isSalesMode ? (isHindi ? 'मौजूदा ग्राहक मिला' : 'Existing Customer Matched') : (isHindi ? 'मौजूदा वेन्डर मिला' : 'Existing Vendor Matched')}
                      </span>
                    ) : (
                      <span className="text-[11px] hv-pill-amber font-medium flex items-center gap-1 px-2 py-0.5 rounded-full border">
                        <Plus className="w-3 h-3" /> {isSalesMode ? (isHindi ? 'नया ग्राहक लेज़र बनेगा' : 'New Customer Ledger Will Be Created') : (isHindi ? 'नया वेन्डर लेज़र बनेगा' : 'New Vendor Ledger Will Be Created')}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    list="hv-importer-party-list"
                    value={reviewData.supplierName}
                    onChange={(e) => setReviewData({ ...reviewData, supplierName: e.target.value })}
                    placeholder={isSalesMode ? 'Enter Customer Name' : 'Enter Supplier Vendor Name'}
                    className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-xl px-3.5 py-2 text-sm focus:outline-none"
                  />
                </div>

                {/* GSTIN */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">
                    {isSalesMode ? (isHindi ? 'ग्राहक GSTIN' : 'Customer GSTIN') : (isHindi ? 'सप्लायर GSTIN' : 'Supplier GSTIN')}
                  </label>
                  <input
                    type="text"
                    value={reviewData.supplierGstin}
                    onChange={(e) => setReviewData({ ...reviewData, supplierGstin: e.target.value.toUpperCase() })}
                    placeholder="15-digit GSTIN (Optional)"
                    className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-xl px-3.5 py-2 text-sm font-mono focus:outline-none"
                  />
                </div>

                {/* Invoice Ref Number */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">
                    {isHindi ? 'इनवॉइस / बिल नंबर (Supplier Bill No)' : 'Invoice / Bill Reference No'}
                  </label>
                  <input
                    type="text"
                    value={reviewData.supplierInvoiceNo}
                    onChange={(e) => setReviewData({ ...reviewData, supplierInvoiceNo: e.target.value })}
                    placeholder="e.g. INV-2024-001"
                    className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-xl px-3.5 py-2 text-sm font-mono focus:outline-none"
                  />
                </div>

                {/* Invoice Date */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">
                    {isHindi ? 'बिल दिनांक (Bill Date)' : 'Invoice Date'}
                  </label>
                  <input
                    type="date"
                    value={reviewData.invoiceDate}
                    onChange={(e) => setReviewData({ ...reviewData, invoiceDate: e.target.value })}
                    className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-xl px-3.5 py-2 text-sm focus:outline-none"
                  />
                </div>

                {/* Due Date */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">
                    {isHindi ? 'भुगतान देय तिथि (Due Date)' : 'Payment Due Date'}
                  </label>
                  <input
                    type="date"
                    value={reviewData.dueDate}
                    onChange={(e) => setReviewData({ ...reviewData, dueDate: e.target.value })}
                    className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-xl px-3.5 py-2 text-sm focus:outline-none"
                  />
                </div>
              </div>

              {/* SECTION 1: Stock Items Table */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                    <PackageCheck className="w-4 h-4 text-amber-500" />
                    <span>{isHindi ? '1. सामान / उत्पाद सूची (Stock Items)' : '1. Purchased Stock Items'}</span>
                  </h4>
                  <button
                    onClick={handleAddItemRow}
                    className="flex items-center gap-1 px-3 py-1.5 hv-pill-amber border hover:opacity-90 rounded-xl text-xs font-semibold transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHindi ? '+ आइटम जोड़ें' : '+ Add Item Row'}</span>
                  </button>
                </div>

                <div className="border border-[var(--border-primary)] rounded-2xl overflow-x-auto hv-surface">
                  <table className="w-full text-xs text-left min-w-[650px]">
                    <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)] font-semibold border-b border-[var(--border-primary)]">
                      <tr>
                        <th className="p-3 w-1/3">{isHindi ? 'आइटम का नाम (Item Name)' : 'Item Description'}</th>
                        <th className="p-3 w-20">{isHindi ? 'HSN' : 'HSN Code'}</th>
                        <th className="p-3 w-20 text-right">{isHindi ? 'मात्रा (Qty)' : 'Quantity'}</th>
                        <th className="p-3 w-20">{isHindi ? 'इकाई (Unit)' : 'Unit'}</th>
                        <th className="p-3 w-28 text-right">{isHindi ? 'दर (Rate ₹)' : 'Rate (₹)'}</th>
                        <th className="p-3 w-20 text-right">{isHindi ? 'GST %' : 'GST %'}</th>
                        <th className="p-3 w-28 text-right">{isHindi ? 'कुल राशि (Total)' : 'Total (₹)'}</th>
                        <th className="p-3 w-10 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-primary)]">
                      {reviewData.items.map((it) => {
                        const isExistingItem = data.items.some(i => i.name.trim().toLowerCase() === it.itemName.trim().toLowerCase());
                        const lineGross = (Number(it.quantity) || 0) * (Number(it.rate) || 0);
                        const lineDisc = lineGross * ((Number(it.discountPercent) || 0) / 100);
                        const taxable = lineGross - lineDisc;
                        const lineTax = taxable * ((Number(it.taxRate) || 0) / 100);
                        const lineTotal = taxable + lineTax;

                        return (
                          <tr key={it.id} className="hover:bg-[var(--hover-surface)] transition">
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={it.itemName}
                                onChange={(e) => handleItemChange(it.id, 'itemName', e.target.value)}
                                className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                              />
                              <div className="mt-1">
                                {isExistingItem ? (
                                  <span className="text-[10px] text-emerald-500 font-semibold">✓ {isHindi ? 'मौजूदा स्टॉक आइटम' : 'Matched Item Master'}</span>
                                ) : (
                                  <span className="text-[10px] text-amber-500 font-semibold">+ {isHindi ? 'नया स्टॉक आइटम बनेगा' : 'Will Auto-Create New Item'}</span>
                                )}
                              </div>
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={it.hsnSacCode}
                                onChange={(e) => handleItemChange(it.id, 'hsnSacCode', e.target.value)}
                                className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-lg px-2 py-1.5 text-xs font-mono focus:outline-none"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                value={it.quantity}
                                onChange={(e) => handleItemChange(it.id, 'quantity', parseFloat(e.target.value) || 0)}
                                className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-lg px-2 py-1.5 text-xs text-right font-semibold focus:outline-none"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="text"
                                value={it.unit}
                                onChange={(e) => handleItemChange(it.id, 'unit', e.target.value.toUpperCase())}
                                className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-lg px-2 py-1.5 text-xs uppercase focus:outline-none"
                              />
                            </td>
                            <td className="p-2.5">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={it.rate}
                                onChange={(e) => handleItemChange(it.id, 'rate', parseFloat(e.target.value) || 0)}
                                className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-lg px-2 py-1.5 text-xs text-right font-semibold focus:outline-none"
                              />
                            </td>
                            <td className="p-2.5">
                              <select
                                value={it.taxRate}
                                onChange={(e) => handleItemChange(it.id, 'taxRate', parseFloat(e.target.value) || 0)}
                                className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-lg px-1.5 py-1.5 text-xs text-right focus:outline-none"
                              >
                                <option value={0}>0%</option>
                                <option value={5}>5%</option>
                                <option value={12}>12%</option>
                                <option value={18}>18%</option>
                                <option value={28}>28%</option>
                              </select>
                            </td>
                            <td className="p-2.5 text-right font-bold text-[var(--text-primary)]">
                              ₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="p-2.5 text-center">
                              {reviewData.items.length > 1 && (
                                <button
                                  onClick={() => handleRemoveItemRow(it.id)}
                                  className="p-1 text-rose-500 hover:bg-rose-500/15 rounded-lg transition"
                                  title="Remove item"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* SECTION 2: Additional Charges & Extra Expenses */}
              <div className="space-y-3 hv-elevated p-4 rounded-2xl border border-[var(--border-primary)]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-amber-500 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>{isHindi ? '2. अतिरिक्त प्रभार (Freight, Carriage, Hamali & Extra Charges)' : '2. Additional Charges & Extra Expenses'}</span>
                    </h4>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {isHindi ? 'भाड़ा, गाड़ी भाड़ा, हम्माली/लोडिंग, पैकिंग प्रभार आदि अलग से दर्ज करें' : 'Log transport freight, cartage, hamali/loading, packaging charges with custom description'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => handleAddChargeRow('Freight Charges (भाड़ा)')}
                      className="px-2.5 py-1 hv-pill-amber border rounded-lg text-[11px] font-semibold transition"
                    >
                      + {isHindi ? 'भाड़ा (Freight)' : 'Freight'}
                    </button>
                    <button
                      onClick={() => handleAddChargeRow('Carriage Inward (गाड़ी भाड़ा)')}
                      className="px-2.5 py-1 hv-pill-amber border rounded-lg text-[11px] font-semibold transition"
                    >
                      + {isHindi ? 'गाड़ी भाड़ा (Cartage)' : 'Cartage'}
                    </button>
                    <button
                      onClick={() => handleAddChargeRow('Hamali / Loading Charges (हम्माली)')}
                      className="px-2.5 py-1 hv-pill-amber border rounded-lg text-[11px] font-semibold transition"
                    >
                      + {isHindi ? 'हम्माली (Hamali)' : 'Hamali'}
                    </button>
                    <button
                      onClick={() => handleAddChargeRow('Packaging Charges (पैकिंग)')}
                      className="px-2.5 py-1 hv-pill-amber border rounded-lg text-[11px] font-semibold transition"
                    >
                      + {isHindi ? 'पैकिंग (Packaging)' : 'Packaging'}
                    </button>
                  </div>
                </div>

                {reviewData.additionalCharges.length === 0 ? (
                  <div className="p-3 hv-surface border border-[var(--border-primary)] rounded-xl text-center text-xs text-[var(--text-muted)]">
                    <span>{isHindi ? 'कोई अतिरिक्त प्रभार नहीं है। जोड़ने के लिए ऊपर बटन पर क्लिक करें।' : 'No additional charges added. Click above to add Freight, Hamali, Packaging, etc.'}</span>
                  </div>
                ) : (
                  <div className="border border-[var(--border-primary)] rounded-xl overflow-x-auto hv-surface">
                    <table className="w-full text-xs text-left min-w-[550px]">
                      <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)] font-semibold border-b border-[var(--border-primary)]">
                        <tr>
                          <th className="p-2.5 w-1/2">{isHindi ? 'शुल्क का प्रकार / विवरण (Charge Description)' : 'Charge Description'}</th>
                          <th className="p-2.5 w-28 text-right">{isHindi ? 'कर योग्य मूल्य (₹)' : 'Taxable Amount (₹)'}</th>
                          <th className="p-2.5 w-20 text-right">{isHindi ? 'GST %' : 'GST %'}</th>
                          <th className="p-2.5 w-28 text-right">{isHindi ? 'कर (GST ₹)' : 'GST Tax (₹)'}</th>
                          <th className="p-2.5 w-28 text-right">{isHindi ? 'कुल मूल्य (Total ₹)' : 'Total (₹)'}</th>
                          <th className="p-2.5 w-10 text-center"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-primary)]">
                        {reviewData.additionalCharges.map((ch) => {
                          const amt = Number(ch.amount) || 0;
                          const gstP = Number(ch.gstPercent) || 0;
                          const taxAmt = amt * (gstP / 100);
                          const chTotal = amt + taxAmt;

                          return (
                            <tr key={ch.id} className="hover:bg-[var(--hover-surface)] transition">
                              <td className="p-2">
                                <input
                                  type="text"
                                  value={ch.description}
                                  onChange={(e) => handleChargeChange(ch.id, 'description', e.target.value)}
                                  placeholder="e.g. Freight / Loading / Packaging"
                                  className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-lg px-2.5 py-1 text-xs focus:outline-none"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={ch.amount}
                                  onChange={(e) => handleChargeChange(ch.id, 'amount', parseFloat(e.target.value) || 0)}
                                  className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-lg px-2 py-1 text-xs text-right font-semibold focus:outline-none"
                                />
                              </td>
                              <td className="p-2">
                                <select
                                  value={ch.gstPercent}
                                  onChange={(e) => handleChargeChange(ch.id, 'gstPercent', parseFloat(e.target.value) || 0)}
                                  className="w-full hv-input border border-[var(--border-subtle)] focus:border-amber-500 rounded-lg px-1.5 py-1 text-xs text-right focus:outline-none"
                                >
                                  <option value={0}>0%</option>
                                  <option value={5}>5%</option>
                                  <option value={12}>12%</option>
                                  <option value={18}>18%</option>
                                  <option value={28}>28%</option>
                                </select>
                              </td>
                              <td className="p-2 text-right font-medium text-emerald-500">
                                ₹{taxAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="p-2 text-right font-bold text-amber-500">
                                ₹{chTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="p-2 text-center">
                                <button
                                  onClick={() => handleRemoveChargeRow(ch.id)}
                                  className="p-1 text-rose-500 hover:bg-rose-500/15 rounded-lg transition"
                                  title="Remove charge"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* SECTION 3: ROUND OFF ADJUSTMENT */}
              <div className="hv-elevated p-4 rounded-2xl border border-[var(--border-subtle)] flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 hv-pill-indigo border rounded-xl">
                    <RefreshCw className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <span>3. {isHindi ? 'राउंड ऑफ समायोजन (Round Off Adjustment)' : 'Round Off Adjustment (Invoice Value Match)'}</span>
                      {reviewData.roundOff !== 0 && (
                        <span className="text-[10px] hv-pill-indigo border px-1.5 py-0.5 rounded font-mono font-bold">
                          {reviewData.roundOff > 0 ? `+₹${reviewData.roundOff.toFixed(2)}` : `-₹${Math.abs(reviewData.roundOff).toFixed(2)}`}
                        </span>
                      )}
                    </h4>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'यदि इनवॉइस में कुछ पैसे का अंतर है तो यहाँ राउंड ऑफ जोड़ें/घटाएं ताकि इनवॉइस वैल्यू बिल्कुल मैच हो जाए।' 
                        : 'Adjust rounding fraction (+/-) so the grand total matches the physical supplier invoice exactly.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                  <div className="relative">
                    <span className="absolute left-2.5 top-1.5 text-xs text-[var(--text-muted)] font-mono">₹</span>
                    <input
                      type="number"
                      step="0.01"
                      value={reviewData.roundOff || 0}
                      onChange={(e) => handleRoundOffChange(parseFloat(e.target.value) || 0)}
                      placeholder="0.00"
                      className="w-28 hv-input border border-[var(--border-subtle)] focus:border-indigo-500 rounded-xl pl-6 pr-2.5 py-1.5 text-xs font-mono font-bold text-indigo-500 text-right focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoRoundOff}
                    className="px-2.5 py-1.5 hv-pill-indigo border rounded-xl text-xs font-semibold flex items-center gap-1 transition"
                    title="Auto-calculate round off to nearest rupee"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{isHindi ? 'ऑटो राउंड' : 'Auto Round'}</span>
                  </button>
                  {reviewData.roundOff !== 0 && (
                    <button
                      type="button"
                      onClick={() => handleRoundOffChange(0)}
                      className="px-2 py-1.5 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-xl text-xs transition"
                      title="Reset to 0"
                    >
                      {isHindi ? 'रीसेट' : 'Zero'}
                    </button>
                  )}
                </div>
              </div>

              {/* Summary Calculations Footer */}
              <div className="hv-elevated p-4.5 rounded-2xl border border-[var(--border-primary)] flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs text-[var(--text-secondary)] w-full md:w-auto">
                  <div>
                    <span className="text-[var(--text-muted)] block text-[10px]">{isHindi ? 'सामान का कर योग्य मूल्य' : 'Items Taxable'}</span>
                    <span className="font-semibold text-[var(--text-primary)]">₹{totals.itemsSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] block text-[10px]">{isHindi ? 'अतिरिक्त प्रभार कर योग्य' : 'Charges Taxable'}</span>
                    <span className="font-semibold text-amber-500">₹{totals.chargesSubtotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] block text-[10px]">
                      {gstSupplyInfo.isInterState
                        ? (isHindi ? `IGST कर (${gstSupplyInfo.supplierStateCode} → ${gstSupplyInfo.buyerStateCode})` : `IGST Tax (${gstSupplyInfo.supplierStateCode} → ${gstSupplyInfo.buyerStateCode})`)
                        : (isHindi ? 'CGST + SGST कर' : 'CGST + SGST Tax')}
                    </span>
                    <span className="font-semibold text-emerald-500">
                      ₹{totals.totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                    <span className="block text-[9px] text-[var(--text-muted)] font-mono">
                      {gstSupplyInfo.isInterState
                        ? `IGST: ₹${totals.totalTax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : `CGST ₹${(totals.totalTax / 2).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} + SGST ₹${(totals.totalTax / 2).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] block text-[10px]">{isHindi ? 'कुल कर योग्य राशि' : 'Total Taxable Value'}</span>
                    <span className="font-bold text-[var(--text-primary)]">₹{totals.totalTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0 w-full md:w-auto justify-between md:justify-end border-t md:border-t-0 border-[var(--border-primary)] pt-3 md:pt-0">
                  <div className="text-right">
                    <span className="text-xs text-[var(--text-muted)] block">{isHindi ? 'अंतिम इनवॉइस मूल्य' : 'Grand Total Invoice Value'}</span>
                    <span className="text-lg font-extrabold text-amber-500">₹{totals.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <button
                    onClick={handleConfirmAndSave}
                    className="px-6 py-2.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white hv-keep-white font-bold rounded-xl shadow-lg shadow-amber-500/20 text-xs transition transform active:scale-95 flex items-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {editingBatchRowId
                        ? (isHindi ? 'बैच पंक्ति अपडेट करें' : 'Update Batch Row')
                        : isSalesMode
                          ? (isHindi ? 'सहमत होकर सेल इनवॉइस सहेजें' : 'Confirm & Post Sales Invoice')
                          : (isHindi ? 'सहमत होकर परचेज बिल सहेजें' : 'Confirm & Post Purchase Bill')}
                    </span>
                  </button>
                </div>
              </div>

            </div>
          )}

        </div>
      </div>
    </div>
  );
};