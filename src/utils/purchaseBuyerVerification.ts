import { CompanyDetails } from '../types';

export interface ExtractedInvoiceEntities {
  supplierName: string;
  supplierGstin: string;
  buyerName: string;
  buyerGstin: string;
}

export type BuyerVerificationStatus = 'VERIFIED_MATCH' | 'MISMATCH' | 'UNSPECIFIED';

export interface PurchaseBuyerVerificationResult {
  status: BuyerVerificationStatus;
  activeCompanyName: string;
  activeCompanyGstin: string;
  activeCompanyIsUnregistered: boolean;
  buyerName: string;
  buyerGstin: string;
  gstinMismatch: boolean;
  nameMismatch: boolean;
  reasons: string[];
  reasonsHindi: string[];
  allowPreviewBypass?: boolean;
  previewBypassMode?: 'SUPER_ADMIN' | 'DEMO_MODE' | 'STRICT_CUSTOMER';
  previewBypassReason?: string;
  previewBypassReasonHindi?: string;
}

export const PREVIEW_SUPER_ADMIN_EMAILS = new Set([
  'banwarshailendra@gmail.com',
  'shailendrabanwar@gmail.com',
]);

export function isPreviewAllowedAccount(params: {
  userEmail?: string | null;
  isDemoMode?: boolean;
  activeCompany?: (Partial<CompanyDetails> & { isDemoMode?: boolean }) | null;
}): { allowed: boolean; mode: 'SUPER_ADMIN' | 'DEMO_MODE' | 'STRICT_CUSTOMER' } {
  const cleanEmail = String(params.userEmail || '').trim().toLowerCase();
  if (cleanEmail && PREVIEW_SUPER_ADMIN_EMAILS.has(cleanEmail)) {
    return { allowed: true, mode: 'SUPER_ADMIN' };
  }
  const isDemo = Boolean(
    params.isDemoMode ||
      params.activeCompany?.isDemoMode ||
      normalizeGstinValue(params.activeCompany?.gstin) === '07AAAAA0000A1Z4'
  );
  if (isDemo) {
    return { allowed: true, mode: 'DEMO_MODE' };
  }
  return { allowed: false, mode: 'STRICT_CUSTOMER' };
}

const GSTIN_STRICT_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[0-9A-Z]{3}$/;
const GSTIN_INLINE_REGEX = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[0-9A-Z]{3})\b/gi;

export function normalizeGstinValue(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .trim();
}

export function isValidGstinFormat(raw?: string | null): boolean {
  const clean = normalizeGstinValue(raw);
  return clean.length === 15 && GSTIN_STRICT_REGEX.test(clean);
}

const LEGAL_SUFFIX_REGEX =
  /\b(private\s+limited|pvt\.?\s*ltd\.?|limited|ltd\.?|l\.?l\.?p\.?|llp|inc\.?|corp\.?|o\.?p\.?c\.?)\b/gi;
const TITLE_PREFIX_REGEX = /^(?:m\/s\.?|ms\.?|shri|smt)\s+/i;
const STOP_WORDS = new Set(['and', 'the', 'of', 'for', 'in', 'india', 'co']);

export function normalizeCompanyNameForCompare(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .toLowerCase()
    .replace(TITLE_PREFIX_REGEX, '')
    .replace(/&/g, ' and ')
    .replace(LEGAL_SUFFIX_REGEX, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function doCompanyNamesMatch(buyerName?: string | null, companyName?: string | null): boolean {
  const normBuyer = normalizeCompanyNameForCompare(buyerName);
  const normCompany = normalizeCompanyNameForCompare(companyName);
  if (!normBuyer || !normCompany) return false;
  if (normBuyer === normCompany) return true;

  // Collapsed comparison (e.g., "R K Traders" vs "RK Traders")
  const collapsedBuyer = normBuyer.replace(/\s+/g, '');
  const collapsedCompany = normCompany.replace(/\s+/g, '');
  if (collapsedBuyer === collapsedCompany) return true;

  // Containment check when meaningful length exists (handles branch/division suffixes)
  if (
    Math.min(collapsedBuyer.length, collapsedCompany.length) >= 5 &&
    (collapsedBuyer.includes(collapsedCompany) || collapsedCompany.includes(collapsedBuyer))
  ) {
    return true;
  }

  const buyerTokens = normBuyer.split(' ').filter((t) => t.length > 0 && !STOP_WORDS.has(t));
  const companyTokens = normCompany.split(' ').filter((t) => t.length > 0 && !STOP_WORDS.has(t));
  if (buyerTokens.length === 0 || companyTokens.length === 0) return false;

  const companySet = new Set(companyTokens);
  const common = buyerTokens.filter((t) => companySet.has(t));
  const unionSize = new Set([...buyerTokens, ...companyTokens]).size;
  const jaccard = unionSize > 0 ? common.length / unionSize : 0;

  return jaccard >= 0.75;
}

export function verifyPurchaseInvoiceBuyer(params: {
  buyerName?: string | null;
  buyerGstin?: string | null;
  activeCompany?: (Partial<CompanyDetails> & { isDemoMode?: boolean }) | null;
  userEmail?: string | null;
  isDemoMode?: boolean;
}): PurchaseBuyerVerificationResult {
  const activeCompanyName = String(params.activeCompany?.name || '').trim() || 'Active Company';
  const activeCompanyGstin = normalizeGstinValue(params.activeCompany?.gstin);
  const activeHasGstin = isValidGstinFormat(activeCompanyGstin);
  const activeCompanyIsUnregistered =
    params.activeCompany?.gstEnabled === false ||
    params.activeCompany?.gstRegistrationType === 'UNREGISTERED' ||
    !activeHasGstin;

  const buyerName = String(params.buyerName || '').trim();
  const buyerGstin = normalizeGstinValue(params.buyerGstin);
  const buyerHasGstin = isValidGstinFormat(buyerGstin);

  const reasons: string[] = [];
  const reasonsHindi: string[] = [];
  let gstinMismatch = false;
  let nameMismatch = false;

  if (buyerHasGstin) {
    if (activeHasGstin) {
      if (buyerGstin !== activeCompanyGstin) {
        gstinMismatch = true;
        reasons.push(
          `Invoice Buyer GSTIN (${buyerGstin}) does not match active company GSTIN (${activeCompanyGstin}).`
        );
        reasonsHindi.push(
          `बिल पर दर्ज खरीदार GSTIN (${buyerGstin}) सक्रिय कंपनी के GSTIN (${activeCompanyGstin}) से मेल नहीं खाता।`
        );
      }
    } else {
      gstinMismatch = true;
      reasons.push(
        `Invoice is billed to GSTIN ${buyerGstin}, whereas active company "${activeCompanyName}" is an Unregistered Dealer (no GSTIN).`
      );
      reasonsHindi.push(
        `यह बिल GSTIN ${buyerGstin} के नाम जारी है, जबकि सक्रिय कंपनी "${activeCompanyName}" अपंजीकृत डीलर (Unregistered Dealer) है।`
      );
    }
  }

  const exactGstinMatch = buyerHasGstin && activeHasGstin && buyerGstin === activeCompanyGstin;

  if (buyerName.length >= 2 && !exactGstinMatch) {
    if (!doCompanyNamesMatch(buyerName, activeCompanyName)) {
      nameMismatch = true;
      reasons.push(
        `Invoice Billed-To / Buyer Name ("${buyerName}") does not match active company "${activeCompanyName}".`
      );
      reasonsHindi.push(
        `बिल पर दर्ज खरीदार का नाम ("${buyerName}") सक्रिय कंपनी "${activeCompanyName}" से मेल नहीं खाता।`
      );
    }
  }

  let status: BuyerVerificationStatus = 'UNSPECIFIED';
  if (gstinMismatch || nameMismatch) {
    status = 'MISMATCH';
  } else if (exactGstinMatch || (buyerName.length >= 2 && doCompanyNamesMatch(buyerName, activeCompanyName))) {
    status = 'VERIFIED_MATCH';
  }

  const previewPolicy = isPreviewAllowedAccount({
    userEmail: params.userEmail,
    isDemoMode: params.isDemoMode,
    activeCompany: params.activeCompany,
  });
  const allowPreviewBypass = status === 'MISMATCH' && previewPolicy.allowed;
  const previewBypassReason = allowPreviewBypass
    ? previewPolicy.mode === 'SUPER_ADMIN'
      ? 'Non-blocking preview import enabled for Super Admin evaluation.'
      : 'Non-blocking preview import enabled in Demo mode.'
    : undefined;
  const previewBypassReasonHindi = allowPreviewBypass
    ? previewPolicy.mode === 'SUPER_ADMIN'
      ? 'सुपर एडमिन (Super Admin) मूल्यांकन हेतु नॉन-ब्लॉकिंग प्रीव्यू इम्पोर्ट सक्रिय है।'
      : 'डेमो मोड (Demo Mode) में नॉन-ब्लॉकिंग प्रीव्यू इम्पोर्ट सक्रिय है।'
    : undefined;

  return {
    status,
    activeCompanyName,
    activeCompanyGstin,
    activeCompanyIsUnregistered,
    buyerName,
    buyerGstin,
    gstinMismatch,
    nameMismatch,
    reasons,
    reasonsHindi,
    allowPreviewBypass,
    previewBypassMode: previewPolicy.mode,
    previewBypassReason,
    previewBypassReasonHindi,
  };
}

export interface ExternalCompanyVerificationResult {
  status: BuyerVerificationStatus;
  sourceLabel: string;
  activeCompanyName: string;
  activeCompanyGstin: string;
  activeCompanyIsUnregistered: boolean;
  sourceCompanyName: string;
  sourceCompanyGstin: string;
  gstinMismatch: boolean;
  nameMismatch: boolean;
  reasons: string[];
  reasonsHindi: string[];
}

export function verifyExternalCompanyMatch(params: {
  sourceCompanyName?: string | null;
  sourceCompanyGstin?: string | null;
  activeCompany?: Partial<CompanyDetails> | null;
  sourceLabel?: string;
}): ExternalCompanyVerificationResult {
  const sourceLabel = params.sourceLabel || 'External File';
  const activeCompanyName = String(params.activeCompany?.name || '').trim() || 'Active Company';
  const activeCompanyGstin = normalizeGstinValue(params.activeCompany?.gstin);
  const activeHasGstin = isValidGstinFormat(activeCompanyGstin);
  const activeCompanyIsUnregistered =
    params.activeCompany?.gstEnabled === false ||
    params.activeCompany?.gstRegistrationType === 'UNREGISTERED' ||
    !activeHasGstin;

  const sourceCompanyName = String(params.sourceCompanyName || '').trim();
  const sourceCompanyGstin = normalizeGstinValue(params.sourceCompanyGstin);
  const sourceHasGstin = isValidGstinFormat(sourceCompanyGstin);

  // Skip mismatch blocking during first-time unconfigured workspace setup
  const isUnconfiguredDefault =
    params.activeCompany?.isConfigured === false ||
    (params.activeCompany?.isConfigured === undefined &&
      (!params.activeCompany?.name || params.activeCompany.name.trim() === 'My Business') &&
      !activeHasGstin);

  if (isUnconfiguredDefault || (!sourceHasGstin && sourceCompanyName.length < 2)) {
    return {
      status: 'UNSPECIFIED',
      sourceLabel,
      activeCompanyName,
      activeCompanyGstin,
      activeCompanyIsUnregistered,
      sourceCompanyName,
      sourceCompanyGstin,
      gstinMismatch: false,
      nameMismatch: false,
      reasons: [],
      reasonsHindi: [],
    };
  }

  const reasons: string[] = [];
  const reasonsHindi: string[] = [];
  let gstinMismatch = false;
  let nameMismatch = false;

  if (sourceHasGstin) {
    if (activeHasGstin) {
      if (sourceCompanyGstin !== activeCompanyGstin) {
        gstinMismatch = true;
        reasons.push(
          `${sourceLabel} Company GSTIN (${sourceCompanyGstin}) does not match active ERP company GSTIN (${activeCompanyGstin}).`
        );
        reasonsHindi.push(
          `${sourceLabel} फ़ाइल का कंपनी GSTIN (${sourceCompanyGstin}) सक्रिय ERP कंपनी के GSTIN (${activeCompanyGstin}) से मेल नहीं खाता।`
        );
      }
    } else {
      gstinMismatch = true;
      reasons.push(
        `${sourceLabel} belongs to GST-registered entity (${sourceCompanyGstin}), whereas active ERP company "${activeCompanyName}" is an Unregistered Dealer.`
      );
      reasonsHindi.push(
        `${sourceLabel} फ़ाइल GSTIN ${sourceCompanyGstin} की कंपनी का डेटा है, जबकि सक्रिय ERP कंपनी "${activeCompanyName}" अपंजीकृत डीलर (Unregistered Dealer) है।`
      );
    }
  }

  const exactGstinMatch = sourceHasGstin && activeHasGstin && sourceCompanyGstin === activeCompanyGstin;

  if (sourceCompanyName.length >= 2 && !exactGstinMatch) {
    if (!doCompanyNamesMatch(sourceCompanyName, activeCompanyName)) {
      nameMismatch = true;
      reasons.push(
        `${sourceLabel} Company Name ("${sourceCompanyName}") does not match active ERP company "${activeCompanyName}".`
      );
      reasonsHindi.push(
        `${sourceLabel} फ़ाइल की कंपनी का नाम ("${sourceCompanyName}") सक्रिय ERP कंपनी "${activeCompanyName}" से मेल नहीं खाता।`
      );
    }
  }

  let status: BuyerVerificationStatus = 'UNSPECIFIED';
  if (gstinMismatch || nameMismatch) {
    status = 'MISMATCH';
  } else if (exactGstinMatch || (sourceCompanyName.length >= 2 && doCompanyNamesMatch(sourceCompanyName, activeCompanyName))) {
    status = 'VERIFIED_MATCH';
  }

  return {
    status,
    sourceLabel,
    activeCompanyName,
    activeCompanyGstin,
    activeCompanyIsUnregistered,
    sourceCompanyName,
    sourceCompanyGstin,
    gstinMismatch,
    nameMismatch,
    reasons,
    reasonsHindi,
  };
}

function cleanCandidatePartyName(raw: string): string {
  return raw
    .replace(/^(?:m\/s\.?|ms\.?)\s+/i, '')
    .replace(/\b(?:gstin|gst\s*no|pan|phone|mob|mobile|email|state\s*code)\b.*$/i, '')
    .replace(/^[\s:\-|]+|[\s:\-|,]+$/g, '')
    .trim();
}

function isNoiseNameLine(line: string): boolean {
  if (!line || line.length < 2) return true;
  if (/^(?:tax\s*invoice|invoice|bill\s*of\s*supply|original\s*for|duplicate\s*for|triplicate|page\s*\d+)/i.test(line)) {
    return true;
  }
  if (/^(?:gstin|pan|cin|state\s*code|state|address|place\s*of\s*supply|invoice\s*no|bill\s*no|date|due\s*date|phone|mobile|email|bank|ifsc|hsn|sac|qty|quantity|rate|total|grand\s*total|cgst|sgst|igst)/i.test(line)) {
    return true;
  }
  if (/^\d+$/.test(line) || GSTIN_STRICT_REGEX.test(normalizeGstinValue(line))) {
    return true;
  }
  return false;
}

export function extractSupplierAndBuyerFromInvoiceText(text: string): ExtractedInvoiceEntities {
  if (!text || !text.trim()) {
    return { supplierName: '', supplierGstin: '', buyerName: '', buyerGstin: '' };
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const allGstins: string[] = [];
  for (const match of text.matchAll(GSTIN_INLINE_REGEX)) {
    const g = match[1].toUpperCase();
    if (!allGstins.includes(g)) allGstins.push(g);
  }

  let supplierName = '';
  let supplierGstin = '';
  let buyerName = '';
  let buyerGstin = '';

  const buyerLabelRegex =
    /^(?:billed?\s*to|buyer(?:\s*\(?bill\s*to\)?)?|customer(?:\s*name)?|recipient(?:\s*name)?|party\s*name|consignee|sold\s*to|details?\s*of\s*receiver|receiver)\b/i;
  const supplierLabelRegex =
    /^(?:billed?\s*from|seller(?:\s*name)?|supplier(?:\s*name)?|vendor(?:\s*name)?|sold\s*by|details?\s*of\s*supplier|consignor)\b/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check Buyer section
    if (buyerLabelRegex.test(line)) {
      const remainder = line
        .replace(
          /^(?:billed?\s*to|buyer(?:\s*\(?bill\s*to\)?)?|customer(?:\s*name)?|recipient(?:\s*name)?|party\s*name|consignee|sold\s*to|details?\s*of\s*receiver|receiver)\s*(?:\([^)]*\))?\s*[:.\-]?\s*/i,
          ''
        )
        .trim();

      if (!buyerName && remainder && !isNoiseNameLine(remainder)) {
        const cleaned = cleanCandidatePartyName(remainder);
        if (cleaned.length >= 2) buyerName = cleaned;
      }

      // Scan this line + next 6 lines for buyer name and buyer GSTIN
      for (let j = i; j < Math.min(lines.length, i + 7); j++) {
        const sub = lines[j];
        if (j > i && (supplierLabelRegex.test(sub) || /^(?:sl\.?\s*no|s\.?\s*no|description\s*of\s*goods|item\s*name|particulars|hsn)/i.test(sub))) {
          break;
        }
        if (!buyerName && j > i && !isNoiseNameLine(sub)) {
          const cleaned = cleanCandidatePartyName(sub);
          if (cleaned.length >= 2) buyerName = cleaned;
        }
        const gMatches = sub.match(GSTIN_INLINE_REGEX);
        if (gMatches && gMatches.length > 0 && !buyerGstin) {
          buyerGstin = gMatches[0].toUpperCase();
        }
      }
    }

    // Check explicit Supplier section
    if (supplierLabelRegex.test(line)) {
      const remainder = line
        .replace(
          /^(?:billed?\s*from|seller(?:\s*name)?|supplier(?:\s*name)?|vendor(?:\s*name)?|sold\s*by|details?\s*of\s*supplier|consignor)\s*(?:\([^)]*\))?\s*[:.\-]?\s*/i,
          ''
        )
        .trim();

      if (!supplierName && remainder && !isNoiseNameLine(remainder)) {
        const cleaned = cleanCandidatePartyName(remainder);
        if (cleaned.length >= 2) supplierName = cleaned;
      }

      for (let j = i; j < Math.min(lines.length, i + 7); j++) {
        const sub = lines[j];
        if (j > i && (buyerLabelRegex.test(sub) || /^(?:sl\.?\s*no|s\.?\s*no|description\s*of\s*goods|item\s*name|particulars|hsn)/i.test(sub))) {
          break;
        }
        if (!supplierName && j > i && !isNoiseNameLine(sub)) {
          const cleaned = cleanCandidatePartyName(sub);
          if (cleaned.length >= 2) supplierName = cleaned;
        }
        const gMatches = sub.match(GSTIN_INLINE_REGEX);
        if (gMatches && gMatches.length > 0 && !supplierGstin) {
          supplierGstin = gMatches[0].toUpperCase();
        }
      }
    }
  }

  // Fallback supplier name from top header lines if not explicitly labeled
  if (!supplierName) {
    for (const line of lines) {
      if (buyerLabelRegex.test(line)) break;
      if (!isNoiseNameLine(line) && line.length > 2 && line.length < 75) {
        if (!/^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(line) && !/^INV/i.test(line)) {
          const candidate = cleanCandidatePartyName(line);
          if (candidate && candidate.toLowerCase() !== buyerName.toLowerCase()) {
            supplierName = candidate;
            break;
          }
        }
      }
    }
  }

  // Explicit inline Buyer GSTIN label check (e.g. "Buyer GSTIN: 27...")
  if (!buyerGstin) {
    const explicitBuyerGstin = text.match(
      /(?:Buyer\s*GSTIN|Customer\s*GSTIN|Recipient\s*GSTIN|Billed\s*To\s*GSTIN|Consignee\s*GSTIN|GSTIN\s*of\s*Recipient)\s*[:.\-]?\s*([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[0-9A-Z]{3})/i
    );
    if (explicitBuyerGstin) {
      buyerGstin = explicitBuyerGstin[1].toUpperCase();
    }
  }

  // Explicit inline Supplier GSTIN label check
  if (!supplierGstin) {
    const explicitSupplierGstin = text.match(
      /(?:Supplier\s*GSTIN|Seller\s*GSTIN|Vendor\s*GSTIN|GSTIN\s*\/\s*UIN|GSTIN)\s*[:.\-]?\s*([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[0-9A-Z]{3})/i
    );
    if (explicitSupplierGstin) {
      const candidate = explicitSupplierGstin[1].toUpperCase();
      if (candidate !== buyerGstin) {
        supplierGstin = candidate;
      }
    }
  }

  // Fallback GSTIN assignment from discovered GSTINs
  if (!supplierGstin) {
    const firstNonBuyer = allGstins.find((g) => g !== buyerGstin);
    if (firstNonBuyer) supplierGstin = firstNonBuyer;
  }

  // Avoid claiming supplier's GSTIN as buyer's GSTIN unless it actually appeared in buyer block
  if (buyerGstin && buyerGstin === supplierGstin && allGstins.length >= 2) {
    const alt = allGstins.find((g) => g !== supplierGstin);
    if (alt) buyerGstin = alt;
  }

  return {
    supplierName,
    supplierGstin,
    buyerName,
    buyerGstin,
  };
}
