import {
  CompanyDetails,
  CompanyGstRegistrationType,
  Currency,
  NumberFormatMode,
  SalesInvoice,
} from '../types';
import { INDIAN_STATE_CODES, validateGSTIN } from './gstin';

export const COMPANY_UUID_GUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEFAULT_GUID_FALLBACK_COMPANY_NAME = 'My Business (Update Name in Settings)';

export function isUuidOrGuidCompanyName(value?: string | null): boolean {
  if (!value) return false;
  const trimmed = String(value).trim();
  if (!trimmed) return false;
  const unwrapped =
    trimmed.startsWith('{') && trimmed.endsWith('}')
      ? trimmed.slice(1, -1).trim()
      : trimmed;
  return COMPANY_UUID_GUID_REGEX.test(unwrapped);
}

export function sanitizeCompanyNameCandidate(value?: string | null): string {
  const cleaned = String(value || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || isUuidOrGuidCompanyName(cleaned)) return '';
  return cleaned;
}

export function hasConfiguredCompanyProfile(company?: Partial<CompanyDetails> | null): boolean {
  if (!company) return false;
  const cleanName = sanitizeCompanyNameCandidate(company.name);
  if (!cleanName) return false;
  const lowName = cleanName.toLowerCase();
  if (
    lowName === 'my business' ||
    lowName === 'my business (update name in settings)' ||
    lowName === 'company' ||
    lowName === 'setup company'
  ) {
    return false;
  }
  if (company.isConfigured === true) return true;
  if (
    Boolean((company.gstin || '').trim()) ||
    Boolean((company.address || '').trim()) ||
    Boolean((company.phone || '').trim()) ||
    Boolean((company.pan || '').trim()) ||
    Boolean((company.tradeName || '').trim())
  ) {
    return true;
  }
  return cleanName.length >= 2;
}

export function getSafeCompanyDisplayName(
  company?: Partial<CompanyDetails> | null,
  emptyFallback = DEFAULT_GUID_FALLBACK_COMPANY_NAME
): string {
  const rawName = String(company?.name || '').trim();
  const rawTradeName = String(company?.tradeName || '').trim();
  const safeTradeName = rawTradeName && !isUuidOrGuidCompanyName(rawTradeName) ? rawTradeName : '';

  if (rawName) {
    if (!isUuidOrGuidCompanyName(rawName)) {
      return rawName;
    }
    return safeTradeName || DEFAULT_GUID_FALLBACK_COMPANY_NAME;
  }

  return safeTradeName || emptyFallback;
}

export interface CountryPreset {
  country: string;
  currency: Currency;
  numberFormat: NumberFormatMode;
  defaultGstEnabled: boolean;
  defaultGstType: CompanyGstRegistrationType;
  taxLabel: string;
}

export const COUNTRY_PRESETS: CountryPreset[] = [
  {
    country: 'India',
    currency: 'INR',
    numberFormat: 'INDIAN',
    defaultGstEnabled: true,
    defaultGstType: 'REGULAR',
    taxLabel: 'GST (CGST / SGST / IGST)',
  },
  {
    country: 'United Arab Emirates (UAE)',
    currency: 'AED',
    numberFormat: 'INTERNATIONAL',
    defaultGstEnabled: false,
    defaultGstType: 'UNREGISTERED',
    taxLabel: 'VAT / Non-GST',
  },
  {
    country: 'United States',
    currency: 'USD',
    numberFormat: 'INTERNATIONAL',
    defaultGstEnabled: false,
    defaultGstType: 'UNREGISTERED',
    taxLabel: 'Sales Tax / Exempt',
  },
  {
    country: 'United Kingdom',
    currency: 'GBP',
    numberFormat: 'INTERNATIONAL',
    defaultGstEnabled: false,
    defaultGstType: 'UNREGISTERED',
    taxLabel: 'VAT / Standard',
  },
  {
    country: 'European Union',
    currency: 'EUR',
    numberFormat: 'INTERNATIONAL',
    defaultGstEnabled: false,
    defaultGstType: 'UNREGISTERED',
    taxLabel: 'VAT / Standard',
  },
  {
    country: 'Singapore',
    currency: 'USD',
    numberFormat: 'INTERNATIONAL',
    defaultGstEnabled: false,
    defaultGstType: 'UNREGISTERED',
    taxLabel: 'GST / Exempt',
  },
  {
    country: 'Other / International',
    currency: 'USD',
    numberFormat: 'INTERNATIONAL',
    defaultGstEnabled: false,
    defaultGstType: 'UNREGISTERED',
    taxLabel: 'Non-GST / International',
  },
];

export const CURRENCY_OPTIONS: { code: Currency; symbol: string; label: string }[] = [
  { code: 'INR', symbol: '₹', label: 'INR (₹) — Indian Rupee' },
  { code: 'USD', symbol: '$', label: 'USD ($) — US Dollar' },
  { code: 'AED', symbol: 'د.إ', label: 'AED (د.إ) — UAE Dirham' },
  { code: 'EUR', symbol: '€', label: 'EUR (€) — Euro' },
  { code: 'GBP', symbol: '£', label: 'GBP (£) — British Pound' },
];

export function getCurrencySymbol(currency?: Currency | string): string {
  switch (currency) {
    case 'USD':
      return '$';
    case 'AED':
      return 'د.إ';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'INR':
    default:
      return '₹';
  }
}

export interface ResolvedCompanyTaxProfile {
  country: string;
  currency: Currency;
  numberFormat: NumberFormatMode;
  gstEnabled: boolean;
  gstRegistrationType: CompanyGstRegistrationType;
  isRegularGst: boolean;
  isComposition: boolean;
  isNonGst: boolean;
  shouldChargeGstOnSales: boolean;
  compositionTaxRate: number;
  cessEnabled: boolean;
  ewayBillEnabled: boolean;
  tdsTcsEnabled: boolean;
  batchGodownEnabled: boolean;
}

export function resolveCompanyTaxProfile(company?: Partial<CompanyDetails> | null): ResolvedCompanyTaxProfile {
  const country = (company?.country || 'India').trim() || 'India';
  const currency: Currency = (company?.currency as Currency) || 'INR';
  const numberFormat: NumberFormatMode =
    company?.numberFormat ||
    (currency === 'INR' && country.toLowerCase() === 'india' ? 'INDIAN' : currency === 'INR' ? 'INDIAN' : 'INTERNATIONAL');

  let gstRegistrationType: CompanyGstRegistrationType;
  if (company?.gstRegistrationType) {
    gstRegistrationType = company.gstRegistrationType;
  } else if (company?.gstEnabled === false) {
    gstRegistrationType = 'UNREGISTERED';
  } else {
    gstRegistrationType = 'REGULAR';
  }

  const gstEnabled =
    typeof company?.gstEnabled === 'boolean'
      ? company.gstEnabled
      : gstRegistrationType !== 'UNREGISTERED';

  const effectiveRegType: CompanyGstRegistrationType = gstEnabled ? gstRegistrationType : 'UNREGISTERED';
  const isComposition = gstEnabled && effectiveRegType === 'COMPOSITION';
  const isNonGst = !gstEnabled || effectiveRegType === 'UNREGISTERED';
  const isRegularGst = gstEnabled && (effectiveRegType === 'REGULAR' || effectiveRegType === 'SEZ_EXPORT');
  const shouldChargeGstOnSales = isRegularGst;

  const rawCompRate = Number(company?.compositionTaxRate);
  const compositionTaxRate = Number.isFinite(rawCompRate) && rawCompRate >= 0 ? rawCompRate : 1;

  const cessEnabled = Boolean(company?.cessEnabled);
  const ewayBillEnabled =
    typeof company?.ewayBillEnabled === 'boolean'
      ? company.ewayBillEnabled
      : country.toLowerCase() === 'india' && gstEnabled;
  const tdsTcsEnabled =
    typeof company?.tdsTcsEnabled === 'boolean' ? company.tdsTcsEnabled : country.toLowerCase() === 'india';
  const batchGodownEnabled =
    typeof company?.batchGodownEnabled === 'boolean' ? company.batchGodownEnabled : false;

  return {
    country,
    currency,
    numberFormat,
    gstEnabled,
    gstRegistrationType: effectiveRegType,
    isRegularGst,
    isComposition,
    isNonGst,
    shouldChargeGstOnSales,
    compositionTaxRate,
    cessEnabled,
    ewayBillEnabled,
    tdsTcsEnabled,
    batchGodownEnabled,
  };
}

export interface InvoicePrintHeaderInfo {
  title: string;
  subtitleHindi: string;
  compositionDeclaration: string | null;
  hideTaxColumns: boolean;
  showCessColumn: boolean;
  isNonGstOrComposition: boolean;
}

export function getInvoicePrintHeaderInfo(
  company: Partial<CompanyDetails> | null | undefined,
  invoice: Partial<SalesInvoice>
): InvoicePrintHeaderInfo {
  const profile = resolveCompanyTaxProfile(company);
  const effectiveSupplyType = invoice.registrationTypeAtSupply || profile.gstRegistrationType;
  const isCompositionSupply = profile.isComposition || effectiveSupplyType === 'COMPOSITION';
  const isNonGstSupply = !profile.gstEnabled || effectiveSupplyType === 'UNREGISTERED';
  const hasRecordedTax = (Number(invoice.totalTax) || 0) > 0;
  const hasRecordedCess = (Number(invoice.cessAmount) || 0) > 0;

  if (invoice.invoiceType === 'DELIVERY_CHALLAN') {
    return {
      title: 'DELIVERY CHALLAN',
      subtitleHindi: 'डिलीवरी चालान (सप्लाई चालान)',
      compositionDeclaration: null,
      hideTaxColumns: false,
      showCessColumn: hasRecordedCess,
      isNonGstOrComposition: isNonGstSupply || isCompositionSupply,
    };
  }

  if (invoice.invoiceType === 'PROFORMA') {
    return {
      title: 'PROFORMA INVOICE',
      subtitleHindi: 'प्रोफोर्मा इनवॉइस (अनुमानित बिल)',
      compositionDeclaration: null,
      hideTaxColumns: isNonGstSupply || (isCompositionSupply && !hasRecordedTax),
      showCessColumn: hasRecordedCess || (profile.cessEnabled && !isNonGstSupply && !isCompositionSupply),
      isNonGstOrComposition: isNonGstSupply || isCompositionSupply,
    };
  }

  if (isCompositionSupply) {
    return {
      title: 'BILL OF SUPPLY',
      subtitleHindi: 'बिल ऑफ सप्लाई (कंपोज़िशन डीलर)',
      compositionDeclaration: 'Composition Taxable Person, not eligible to collect tax on supplies',
      hideTaxColumns: true,
      showCessColumn: false,
      isNonGstOrComposition: true,
    };
  }

  if (isNonGstSupply) {
    const isRetail = invoice.invoiceType === 'RETAIL_BILL';
    return {
      title: isRetail ? 'RETAIL INVOICE / BILL OF SUPPLY' : 'BILL OF SUPPLY',
      subtitleHindi: isRetail ? 'खुदरा बिल / बिल ऑफ सप्लाई' : 'बिल ऑफ सप्लाई (गैर-जीएसटी)',
      compositionDeclaration: null,
      hideTaxColumns: !hasRecordedTax,
      showCessColumn: hasRecordedCess,
      isNonGstOrComposition: true,
    };
  }

  if (invoice.invoiceType === 'NIL_RATED' || invoice.invoiceType === 'EXEMPT') {
    return {
      title: 'BILL OF SUPPLY',
      subtitleHindi: 'बिल ऑफ सप्लाई (कर-मुक्त)',
      compositionDeclaration: null,
      hideTaxColumns: !hasRecordedTax,
      showCessColumn: hasRecordedCess,
      isNonGstOrComposition: false,
    };
  }

  if (invoice.invoiceType === 'RETAIL_BILL' && !hasRecordedTax) {
    return {
      title: 'RETAIL INVOICE / BILL OF SUPPLY',
      subtitleHindi: 'खुदरा इनवॉइस',
      compositionDeclaration: null,
      hideTaxColumns: true,
      showCessColumn: false,
      isNonGstOrComposition: true,
    };
  }

  return {
    title: 'TAX INVOICE',
    subtitleHindi: 'टैक्स इनवॉइस',
    compositionDeclaration: null,
    hideTaxColumns: false,
    showCessColumn: hasRecordedCess || profile.cessEnabled,
    isNonGstOrComposition: false,
  };
}

export interface CompositionTurnoverSummary {
  invoiceCount: number;
  taxableTurnover: number;
  compositionTaxRate: number;
  compositionTaxPayable: number;
}

export function computeCompositionTurnoverSummary(
  invoices: SalesInvoice[],
  company?: Partial<CompanyDetails> | null
): CompositionTurnoverSummary {
  const profile = resolveCompanyTaxProfile(company);
  const activeSales = (invoices || []).filter(
    (inv) => inv.status !== 'CANCELLED' && inv.invoiceType !== 'PROFORMA' && inv.invoiceType !== 'DELIVERY_CHALLAN'
  );
  const taxableTurnover = activeSales.reduce((sum, inv) => {
    const net = Math.max(0, (Number(inv.subtotal) || 0) - (Number(inv.totalDiscount) || 0));
    return sum + (net > 0 ? net : Number(inv.grandTotal) || 0);
  }, 0);
  const compositionTaxPayable =
    Math.round(taxableTurnover * (profile.compositionTaxRate / 100) * 100) / 100;

  return {
    invoiceCount: activeSales.length,
    taxableTurnover: Math.round(taxableTurnover * 100) / 100,
    compositionTaxRate: profile.compositionTaxRate,
    compositionTaxPayable,
  };
}

export interface MandatoryCompanyValidationResult {
  isValid: boolean;
  error?: string;
  errorHindi?: string;
  isUnregistered: boolean;
  registrationLabel: string;
  cleanGstin: string;
  normalizedStateCode: string;
  normalizedStateName: string;
}

export function getCompanyRegistrationLabel(
  company?: Partial<CompanyDetails> | null,
  isHindi = false
): string {
  const profile = resolveCompanyTaxProfile(company);
  if (profile.isNonGst) {
    return isHindi ? 'अपंजीकृत डीलर (Unregistered Dealer)' : 'Unregistered Dealer';
  }
  if (profile.isComposition) {
    return isHindi ? 'रजिस्टर्ड - कंपोज़िशन डीलर' : 'Registered (Composition)';
  }
  if (profile.gstRegistrationType === 'SEZ_EXPORT') {
    return isHindi ? 'रजिस्टर्ड - SEZ / एक्सपोर्ट' : 'Registered (SEZ / Export)';
  }
  return isHindi ? 'रजिस्टर्ड (GST Regular)' : 'Registered (GST Regular)';
}

export function validateMandatoryCompanyProfile(
  company: Partial<CompanyDetails> | null | undefined,
  isHindi = false
): MandatoryCompanyValidationResult {
  const country = String(company?.country || 'India').trim() || 'India';
  const isIndia = country.toLowerCase() === 'india';
  const isUnregistered =
    company?.gstEnabled === false || company?.gstRegistrationType === 'UNREGISTERED';
  const registrationLabel = isUnregistered
    ? 'Unregistered Dealer'
    : company?.gstRegistrationType === 'COMPOSITION'
    ? 'Registered (Composition)'
    : company?.gstRegistrationType === 'SEZ_EXPORT'
    ? 'Registered (SEZ / Export)'
    : 'Registered (GST Regular)';

  const cleanName = String(company?.name || '').trim();
  const cleanAddress = String(company?.address || '').trim();
  const cleanPhone = String(company?.phone || '').trim();
  const phoneDigits = cleanPhone.replace(/\D/g, '');
  const cleanStateCode = String(company?.stateCode || '').trim().padStart(2, '0').slice(0, 2);
  const rawStateCode = String(company?.stateCode || '').trim();
  const rawState = String(company?.state || '').trim();
  const cleanGstin = String(company?.gstin || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '');

  const fail = (en: string, hi: string): MandatoryCompanyValidationResult => ({
    isValid: false,
    error: isHindi ? hi : en,
    errorHindi: hi,
    isUnregistered,
    registrationLabel,
    cleanGstin,
    normalizedStateCode: isIndia ? (INDIAN_STATE_CODES[rawStateCode] ? rawStateCode : cleanStateCode) : '',
    normalizedStateName: isIndia ? INDIAN_STATE_CODES[rawStateCode] || rawState : rawState,
  });

  if (cleanName.length < 2) {
    return fail(
      'Company Legal Name is mandatory (minimum 2 characters).',
      'कंपनी का कानूनी नाम (Company Legal Name) अनिवार्य है (कम से कम 2 अक्षर)।'
    );
  }

  if (isUuidOrGuidCompanyName(cleanName)) {
    return fail(
      'Company Legal Name cannot be a Tally GUID / UUID code. Please enter your actual business name.',
      'कंपनी का कानूनी नाम कोई GUID / UUID कोड नहीं हो सकता। कृपया अपना वास्तविक व्यापार नाम दर्ज करें।'
    );
  }

  if (isIndia) {
    if (!rawStateCode || !INDIAN_STATE_CODES[rawStateCode]) {
      return fail(
        'State & 2-digit State Code are mandatory for GST & Place of Supply calculation (CGST/SGST vs IGST).',
        'CGST/SGST बनाम IGST की सही गणना के लिए राज्य एवं 2-अंक का राज्य कोड चुनना अनिवार्य है।'
      );
    }
  } else if (rawState.length < 2) {
    return fail(
      'State / Province / Region is mandatory.',
      'राज्य / प्रांत / क्षेत्र (State / Region) दर्ज करना अनिवार्य है।'
    );
  }

  const normalizedStateCode = isIndia ? rawStateCode : '';
  const normalizedStateName = isIndia ? INDIAN_STATE_CODES[rawStateCode] || rawState : rawState;

  if (!isUnregistered) {
    if (isIndia) {
      if (!cleanGstin) {
        return fail(
          '15-character GSTIN is mandatory for a Registered company. Switch Registration Type to "Unregistered Dealer" if not GST-registered.',
          'रजिस्टर्ड कंपनी के लिए 15-अंक का GSTIN अनिवार्य है। यदि GST लागू नहीं है तो "Unregistered Dealer" चुनें।'
        );
      }

      const gstCheck = validateGSTIN(cleanGstin, normalizedStateCode);
      if (!gstCheck.isValid) {
        return fail(
          gstCheck.error || 'Invalid 15-character GSTIN format.',
          gstCheck.errorHindi || 'अमान्य 15-अंक GSTIN प्रारूप।'
        );
      }

      if (gstCheck.checksumValid === false) {
        return fail(
          `Invalid GSTIN checksum digit '${gstCheck.actualChecksum}' (expected '${gstCheck.expectedChecksum}'). Please verify the 15-character GSTIN.`,
          `GSTIN का चेकसम अंक '${gstCheck.actualChecksum}' अमान्य है (अपेक्षित '${gstCheck.expectedChecksum}')। कृपया सही 15-अंक GSTIN जाँचें।`
        );
      }

      if (gstCheck.stateMismatch || cleanGstin.slice(0, 2) !== normalizedStateCode) {
        return fail(
          `GSTIN State Code mismatch: GSTIN starts with '${cleanGstin.slice(0, 2)}' (${INDIAN_STATE_CODES[cleanGstin.slice(0, 2)] || 'Unknown'}), which does not match selected State Code '${normalizedStateCode}' (${normalizedStateName}).`,
          `GSTIN राज्य कोड असंगति: GSTIN '${cleanGstin.slice(0, 2)}' से शुरू होता है, जो चुने गए राज्य कोड '${normalizedStateCode}' (${normalizedStateName}) से मेल नहीं खाता।`
        );
      }
    } else if (cleanGstin.length < 3) {
      return fail(
        'Tax Registration ID is mandatory for a Registered company.',
        'रजिस्टर्ड कंपनी के लिए Tax Registration ID अनिवार्य है।'
      );
    }
  }

  const minPhoneDigits = isIndia ? 10 : 7;
  if (!cleanPhone || phoneDigits.length < minPhoneDigits) {
    return fail(
      `Valid Phone / Mobile Number is mandatory (minimum ${minPhoneDigits} digits).`,
      `मान्य मोबाइल / फोन नंबर अनिवार्य है (कम से कम ${minPhoneDigits} अंक)।`
    );
  }

  if (cleanAddress.length < 5) {
    return fail(
      'Complete Registered Address is mandatory (minimum 5 characters).',
      'कंपनी का पूरा पता (Complete Address) दर्ज करना अनिवार्य है।'
    );
  }

  return {
    isValid: true,
    isUnregistered,
    registrationLabel,
    cleanGstin: isUnregistered ? '' : cleanGstin,
    normalizedStateCode,
    normalizedStateName,
  };
}

