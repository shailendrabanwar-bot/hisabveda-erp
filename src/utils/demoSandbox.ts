import {
  Account,
  AppData,
  CompanyDetails,
  SchoolCertificate,
  SchoolClassSection,
  SchoolFeeDemand,
  SchoolFeeReceipt,
  SchoolSettings,
  SchoolStudent,
  Voucher,
} from '../types';
import {
  createDefaultSocietyMaintenanceHeads,
  ensureSocietyAccounts,
  normalizeSocietySettings,
} from './societyManagement';

export const DEMO_SANDBOX_PREFIX = 'hv_demo_sandbox_';

export type SellerDemoIndustry =
  | 'SCHOOL_COACHING'
  | 'MEDICAL_PHARMACY'
  | 'GENERAL_RETAIL'
  | 'ELECTRONICS_MOBILE'
  | 'HOUSING_SOCIETY'
  | 'SERVICE_AGENCY'
  | 'RESTAURANT_CAFE'
  | 'HOSPITAL_CLINIC'
  | 'GARMENTS_FOOTWEAR'
  | 'WHOLESALE_DISTRIBUTOR'
  | 'CONTRACTOR_SERVICES'
  | 'MANUFACTURING_PRODUCTION';

export interface SellerDemoIndustryOption {
  id: SellerDemoIndustry;
  slug: string;
  shortName: string;
  labelEn: string;
  labelHi: string;
  summaryEn: string;
  summaryHi: string;
  activeModulesEn: string[];
  sampleSummaryEn: string;
  defaultTab: 'school' | 'society' | 'pos' | 'restaurant-pos' | 'items' | 'dashboard';
}

export const SELLER_DEMO_INDUSTRY_OPTIONS: SellerDemoIndustryOption[] = [
  {
    id: 'SCHOOL_COACHING',
    slug: 'school',
    shortName: 'School & Coaching',
    labelEn: 'School, College & Coaching Institute',
    labelHi: 'स्कूल, कॉलेज एवं कोचिंग संस्थान',
    summaryEn: 'Classes, students, fee demands, dual-copy receipts, Payroll & Bonafide/TC',
    summaryHi: 'कक्षाएँ, छात्र, फीस डिमांड, डुअल रसीद, पेरोल व TC/बोनाफाइड',
    activeModulesEn: ['School / Institute ERP', 'Fees & Receipts', 'Payroll', 'Accounts & Reports'],
    sampleSummaryEn: '4 classes, 5 students, 5 fee demands & 2 receipt vouchers',
    defaultTab: 'school',
  },
  {
    id: 'MEDICAL_PHARMACY',
    slug: 'medical',
    shortName: 'Medical & Pharmacy',
    labelEn: 'Medical Store & Pharmacy',
    labelHi: 'मेडिकल स्टोर एवं फार्मेसी',
    summaryEn: 'Medicines with Batch/Expiry tracking, HSN 3004, Doctor/Patient fields & Retail POS',
    summaryHi: 'बैच/एक्सपायरी दवाइयाँ, HSN 3004, डॉक्टर/मरीज़ विवरण व रिटेल POS',
    activeModulesEn: ['Batch & Expiry', 'Doctor/Patient Fields', 'POS & Billing', 'GST / Stock'],
    sampleSummaryEn: '4 medicines, 2 batches, 2 parties & 2 sample vouchers',
    defaultTab: 'items',
  },
  {
    id: 'GENERAL_RETAIL',
    slug: 'retail',
    shortName: 'Retail & Kirana',
    labelEn: 'Retail, Kirana & Supermarket',
    labelHi: 'रिटेल, किराना एवं सुपरमार्केट',
    summaryEn: 'Fast Barcode POS, MRP billing, cash/UPI sales & everyday grocery stock',
    summaryHi: 'फास्ट बारकोड POS, MRP बिलिंग, कैश/UPI बिक्री व किराना स्टॉक',
    activeModulesEn: ['Barcode POS', 'MRP & Discounts', 'Inventory & Parties', 'Accounts'],
    sampleSummaryEn: '4 retail items, 2 parties & 2 sample vouchers',
    defaultTab: 'pos',
  },
  {
    id: 'ELECTRONICS_MOBILE',
    slug: 'electronics',
    shortName: 'Electronics & Wholesale',
    labelEn: 'Electronics, Mobile & Wholesale Distributor',
    labelHi: 'इलेक्ट्रॉनिक्स, मोबाइल एवं थोक डिस्ट्रीब्यूटर',
    summaryEn: 'IMEI / Serial Number warranty tracking, wholesale rates & B2B E-Way Bill ready',
    summaryHi: 'IMEI / सीरियल वारंटी ट्रैकिंग, थोक दरें व B2B ई-वे बिल तैयार',
    activeModulesEn: ['Serial / IMEI Warranty', 'Wholesale Pricing', 'E-Way Bill Ready', 'POS & Stock'],
    sampleSummaryEn: '4 electronics SKUs, 2 IMEI records, 2 parties & 2 vouchers',
    defaultTab: 'items',
  },
  {
    id: 'HOUSING_SOCIETY',
    slug: 'society',
    shortName: 'Housing Society',
    labelEn: 'Housing Society & Apartment Management',
    labelHi: 'हाउसिंग सोसाइटी एवं अपार्टमेंट प्रबंधन',
    summaryEn: 'Wings, flats/units, maintenance heads, society bills, receipts & RWA accounts',
    summaryHi: 'विंग, फ्लैट, मेंटेनेंस हेड्स, बिल, रसीदें व RWA खाते',
    activeModulesEn: ['Society Management', 'Maintenance Bills & Receipts', 'Bank Rec', 'Accounts'],
    sampleSummaryEn: '2 wings, 3 flats, 2 bills, 1 receipt & 2 vouchers',
    defaultTab: 'society',
  },
  {
    id: 'SERVICE_AGENCY',
    slug: 'ca_practice',
    shortName: 'CA & Tax Practice',
    labelEn: 'CA, Accountant & Tax Practice',
    labelHi: 'CA, अकाउंटेंट एवं टैक्स प्रैक्टिस',
    summaryEn: 'Accounts-only SAC service billing, TDS/TCS automation, Bank Rec & Audit Trail',
    summaryHi: 'बिना स्टॉक SAC सेवा बिलिंग, TDS/TCS, बैंक मिलान व ऑडिट ट्रेल',
    activeModulesEn: ['Accounts-Only Mode', 'TDS / TCS & Tax', 'Bank Rec & Audit', 'Budgeting'],
    sampleSummaryEn: '4 client/vendor parties & 3 accounting vouchers',
    defaultTab: 'dashboard',
  },
  {
    id: 'RESTAURANT_CAFE',
    slug: 'restaurant',
    shortName: 'Hotel & Restaurant',
    labelEn: 'Hotels, Restaurants, Cafes & Cloud Kitchens',
    labelHi: 'होटल, रेस्टोरेंट, कैफे एवं क्लाउड किचन',
    summaryEn: 'Dine-in & parcel tables, live KOT kitchen slips, 5% GST food billing & raw-material stock',
    summaryHi: 'डाइन-इन/पार्सल टेबल, KOT स्लिप, 5% GST बिलिंग व रॉ-मटेरियल स्टॉक',
    activeModulesEn: ['Restaurant KOT POS', 'Table Management', 'POS & Billing', 'Inventory (Raw Materials)', 'Accounts'],
    sampleSummaryEn: '6 tables, 6 menu items, 2 suppliers & 2 KOT bills',
    defaultTab: 'restaurant-pos',
  },
  {
    id: 'HOSPITAL_CLINIC',
    slug: 'hospital',
    shortName: 'Hospital & Pathology',
    labelEn: 'Hospitals, Clinics, Pathology Labs & Nursing Homes',
    labelHi: 'अस्पताल, क्लिनिक, पैथोलॉजी लैब एवं नर्सिंग होम',
    summaryEn: 'OPD & lab SAC billing, pharmacy batch/expiry consumables, doctor TDS 194J & payroll',
    summaryHi: 'OPD व लैब SAC बिलिंग, बैच/एक्सपायरी स्टॉक, डॉक्टर TDS 194J व पेरोल',
    activeModulesEn: ['Service & Lab Billing (SAC)', 'Pharmacy Batch/Expiry Stock', 'Payroll', 'TDS Automation', 'Bank Rec & Accounts'],
    sampleSummaryEn: 'OPD & lab packs, 3 batch items, 2 doctors (194J) & 2 receipts',
    defaultTab: 'items',
  },
  {
    id: 'GARMENTS_FOOTWEAR',
    slug: 'garments',
    shortName: 'Garments & Showroom',
    labelEn: 'Garments, Footwear & Retail Showrooms',
    labelHi: 'गारमेंट्स, फुटवियर एवं रिटेल शोरूम',
    summaryEn: 'Size S/M/L/XL barcode POS, label printing, MRP/festival discounts & customer credit/udhaar',
    summaryHi: 'S/M/L/XL बारकोड POS, लेबल, MRP/फेस्टिवल छूट व उधार खाता',
    activeModulesEn: ['Barcode POS & Label Generator', 'MRP & Festival Discounts', 'Customer Credit / Udhaar', 'Accounts'],
    sampleSummaryEn: '5 apparel/footwear SKUs, 2 credit customers & 2 invoices',
    defaultTab: 'pos',
  },
  {
    id: 'WHOLESALE_DISTRIBUTOR',
    slug: 'distributor',
    shortName: 'FMCG & Distributor',
    labelEn: 'FMCG, Electrical & Multi-Godown Distributors',
    labelHi: 'FMCG, इलेक्ट्रिकल एवं मल्टी-गोडाउन डिस्ट्रीब्यूटर',
    summaryEn: 'Multi-godown stock transfers, party ageing/credit limits, GSTR-1/2B & >₹50k e-Way Bill ready',
    summaryHi: 'मल्टी-गोडाउन ट्रांसफर, एजिंग/क्रेडिट कंट्रोल, GSTR-1/2B व ई-वे बिल तैयार',
    activeModulesEn: ['Multi-Godown & Stock Transfer', 'e-Way Bill Generator', 'Party Ageing & Credit Control', 'GSTR-1/2B & Accounts'],
    sampleSummaryEn: '2 godowns, 5 items, 2 B2B dealers, 1 transfer & 1 >₹50k bill',
    defaultTab: 'items',
  },
  {
    id: 'CONTRACTOR_SERVICES',
    slug: 'services',
    shortName: 'Services & Agency',
    labelEn: 'Service Providers, Contractors & Agencies',
    labelHi: 'सर्विस प्रोवाइडर, कॉन्ट्रैक्टर एवं एजेंसी',
    summaryEn: 'Accounts-only SAC 9983/9954 invoicing, recurring retainers, project budgets, TDS & Bank Rec',
    summaryHi: 'अकाउंट्स-ओनली SAC 9983/9954 बिलिंग, रिकरिंग इनवॉइस, TDS व बैंक मिलान',
    activeModulesEn: ['Accounts-Only Mode (No Inventory)', 'SAC Service Invoicing', 'Recurring Invoices', 'Project Budgets & TDS', 'Bank Rec'],
    sampleSummaryEn: '4 SAC services, 2 clients, 1 recurring bill & 2 TDS vouchers',
    defaultTab: 'dashboard',
  },
  {
    id: 'MANUFACTURING_PRODUCTION',
    slug: 'manufacturing',
    shortName: 'Manufacturing & Job-Work',
    labelEn: 'Small Manufacturing & Job-Work Units',
    labelHi: 'लघु मैन्युफैक्चरिंग एवं जॉब-वर्क यूनिट',
    summaryEn: 'Raw-to-finished stock adjustments, multi-godown stores, e-Way Bill, payroll & GST accounts',
    summaryHi: 'रॉ-टू-फिनिश्ड स्टॉक, मल्टी-गोडाउन, ई-वे बिल, पेरोल व GST खाते',
    activeModulesEn: ['Raw-to-Finished Stock & Adjustments', 'Multi-Godown', 'e-Way Bill Generator', 'Payroll', 'Accounts & GST'],
    sampleSummaryEn: '3 raw materials, 2 finished goods, 1 purchase & 1 B2B sale',
    defaultTab: 'items',
  },
];

export function getSellerDemoIndustryOption(
  preset?: string | null
): SellerDemoIndustryOption {
  return (
    SELLER_DEMO_INDUSTRY_OPTIONS.find((opt) => opt.id === preset) ||
    SELLER_DEMO_INDUSTRY_OPTIONS[2] // GENERAL_RETAIL fallback
  );
}

export const DEFAULT_DEMO_COMPANY_DETAILS = {
  name: 'HisabVeda Infotech',
  tagline: 'Smart GST & Business Accounting Demo Sandbox',
  address: 'Bhopal, Madhya Pradesh, India',
  city: 'Bhopal',
  pincode: '462047',
  state: 'Madhya Pradesh',
  stateCode: '23',
  phone: '+91 8109955303',
  email: 'hisabvedainfotech@gmail.com',
  sampleMpGstin: '23AABCH1234F1Z5',
  sampleMpPan: 'AABCH1234F',
} as const;

export function sanitizeDemoSandboxId(raw: string): string {
  return (
    String(raw || 'demo_1')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 140) || 'demo_1'
  );
}

export function getDemoSandboxStorageKey(
  companyId: string,
  industryPreset?: string | null,
  explicitSandboxKey?: string | null
): string {
  if (explicitSandboxKey && String(explicitSandboxKey).trim().startsWith(DEMO_SANDBOX_PREFIX)) {
    return String(explicitSandboxKey).trim();
  }
  const cleanId = sanitizeDemoSandboxId(companyId);
  if (industryPreset) {
    const slug = sanitizeDemoSandboxId(getSellerDemoIndustryOption(industryPreset).slug).toLowerCase();
    return `${DEMO_SANDBOX_PREFIX}${slug}_${cleanId}`;
  }
  return `${DEMO_SANDBOX_PREFIX}${cleanId}`;
}

export function isDemoCompany(company?: Partial<CompanyDetails> | null): boolean {
  return Boolean(company?.isDemoCompany);
}

export function formatDemoCompanyBadgeLabel(company?: Partial<CompanyDetails> | null): string {
  const baseName = String(company?.name || '').trim() || 'Company';
  if (!isDemoCompany(company)) return baseName;
  return /\[\s*DEMO\s*\]/i.test(baseName) ? baseName : `${baseName} [DEMO]`;
}

export function buildDemoCompanyProfile(
  industry: SellerDemoIndustry,
  includeMpGstin = false
): CompanyDetails {
  const opt = getSellerDemoIndustryOption(industry);
  const uniqueNum = `${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;
  const companyId = `demo_${opt.slug}_${uniqueNum}`;
  const sandboxKey = `${DEMO_SANDBOX_PREFIX}${opt.slug}_${uniqueNum}`;
  const nowYear = new Date().getFullYear();
  const fyStartYear = new Date().getMonth() >= 3 ? nowYear : nowYear - 1;
  const fyStart = `${fyStartYear}-04-01`;

  const resolvedCompanyPreset =
    industry === 'HOSPITAL_CLINIC'
      ? 'MEDICAL_PHARMACY'
      : industry === 'CONTRACTOR_SERVICES'
      ? 'SERVICE_AGENCY'
      : industry;

  return {
    id: companyId,
    name: `${DEFAULT_DEMO_COMPANY_DETAILS.name} - ${opt.shortName} [DEMO]`,
    tagline: opt.summaryEn,
    country: 'India',
    currency: 'INR',
    numberFormat: 'INDIAN',
    businessType: industry === 'RESTAURANT_CAFE' ? 'RESTAURANT' : 'GENERAL',
    industryPreset: resolvedCompanyPreset,
    industryType: resolvedCompanyPreset,
    isConfigured: true,
    isDemoCompany: true,
    demoIndustryPreset: industry as any,
    demoSandboxKey: sandboxKey,
    gstEnabled: includeMpGstin,
    gstRegistrationType: includeMpGstin ? 'REGULAR' : 'UNREGISTERED',
    compositionTaxRate: 1,
    cessEnabled: false,
    ewayBillEnabled:
      includeMpGstin &&
      (industry === 'ELECTRONICS_MOBILE' ||
        industry === 'MEDICAL_PHARMACY' ||
        industry === 'GENERAL_RETAIL' ||
        industry === 'WHOLESALE_DISTRIBUTOR' ||
        industry === 'MANUFACTURING_PRODUCTION'),
    tdsTcsEnabled:
      industry === 'SERVICE_AGENCY' ||
      industry === 'SCHOOL_COACHING' ||
      industry === 'HOUSING_SOCIETY' ||
      industry === 'HOSPITAL_CLINIC' ||
      industry === 'CONTRACTOR_SERVICES',
    batchGodownEnabled:
      industry === 'MEDICAL_PHARMACY' ||
      industry === 'HOSPITAL_CLINIC' ||
      industry === 'WHOLESALE_DISTRIBUTOR' ||
      industry === 'MANUFACTURING_PRODUCTION',
    ...(industry === 'HOUSING_SOCIETY' ? { societyGstApplicable: includeMpGstin } : {}),
    gstin: includeMpGstin ? DEFAULT_DEMO_COMPANY_DETAILS.sampleMpGstin : '',
    pan: includeMpGstin ? DEFAULT_DEMO_COMPANY_DETAILS.sampleMpPan : '',
    email: DEFAULT_DEMO_COMPANY_DETAILS.email,
    phone: DEFAULT_DEMO_COMPANY_DETAILS.phone,
    alternatePhone: '',
    whatsappNumber: DEFAULT_DEMO_COMPANY_DETAILS.phone,
    website: 'https://hisabveda.com',
    address: DEFAULT_DEMO_COMPANY_DETAILS.address,
    city: DEFAULT_DEMO_COMPANY_DETAILS.city,
    pincode: DEFAULT_DEMO_COMPANY_DETAILS.pincode,
    state: DEFAULT_DEMO_COMPANY_DETAILS.state,
    stateCode: DEFAULT_DEMO_COMPANY_DETAILS.stateCode,
    bankName: 'HDFC Bank (Demo)',
    accountNumber: '',
    ifscCode: '',
    branch: 'Misrod Branch, Bhopal',
    upiId: 'hisabveda@upi',
    terms: 'DEMO SANDBOX — For illustration and live software demonstration only.',
    financialYearStart: fyStart,
    booksBeginningFrom: fyStart,
  };
}

export function saveDemoSandboxStore(
  companyId: string,
  snapshot: Partial<AppData>,
  companyMeta?: Partial<Pick<CompanyDetails, 'demoIndustryPreset' | 'industryPreset' | 'demoSandboxKey'>>
): void {
  if (!companyId || !snapshot) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const cleanId = String(companyId).trim();
    const key = getDemoSandboxStorageKey(
      cleanId,
      companyMeta?.demoIndustryPreset || companyMeta?.industryPreset,
      companyMeta?.demoSandboxKey
    );
    const envelope = {
      companyId: cleanId,
      sandboxKey: key,
      isDemoSandbox: true,
      savedAtMs: Date.now(),
      store: snapshot,
    };
    localStorage.setItem(key, JSON.stringify(envelope));
  } catch (err) {
    console.warn(`Demo sandbox save skipped for ${companyId}:`, err);
  }
}

export function loadDemoSandboxStore(
  companyId: string,
  companyMeta?: Partial<Pick<CompanyDetails, 'demoIndustryPreset' | 'industryPreset' | 'demoSandboxKey'>>
): Partial<AppData> | null {
  if (!companyId) return null;
  try {
    if (typeof localStorage === 'undefined') return null;
    const cleanId = String(companyId).trim();
    const primaryKey = getDemoSandboxStorageKey(
      cleanId,
      companyMeta?.demoIndustryPreset || companyMeta?.industryPreset,
      companyMeta?.demoSandboxKey
    );
    const fallbackLegacyKey = getDemoSandboxStorageKey(cleanId);
    const raw =
      localStorage.getItem(primaryKey) ||
      (primaryKey !== fallbackLegacyKey ? localStorage.getItem(fallbackLegacyKey) : null);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      if (parsed.companyId && String(parsed.companyId).trim() !== cleanId) {
        return null;
      }
      if (parsed.store && typeof parsed.store === 'object') {
        return parsed.store as Partial<AppData>;
      }
      return parsed as Partial<AppData>;
    }
  } catch (err) {
    console.warn(`Demo sandbox read skipped for ${companyId}:`, err);
  }
  return null;
}

export function removeDemoSandboxStore(
  companyId: string,
  companyMeta?: Partial<Pick<CompanyDetails, 'demoIndustryPreset' | 'industryPreset' | 'demoSandboxKey'>>
): void {
  if (!companyId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const primaryKey = getDemoSandboxStorageKey(
      companyId,
      companyMeta?.demoIndustryPreset || companyMeta?.industryPreset,
      companyMeta?.demoSandboxKey
    );
    const fallbackLegacyKey = getDemoSandboxStorageKey(companyId);
    localStorage.removeItem(primaryKey);
    if (fallbackLegacyKey !== primaryKey) {
      localStorage.removeItem(fallbackLegacyKey);
    }
  } catch {
    // ignore storage access errors
  }
}

export function clearAllDemoSandboxStores(): number {
  let removedCount = 0;
  try {
    if (typeof localStorage === 'undefined') return 0;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(DEMO_SANDBOX_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
      removedCount += 1;
    }
  } catch {
    // ignore storage access errors
  }
  return removedCount;
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCurrentMonthLabel(): string {
  return new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export function createDemoSchoolData(instituteName: string): {
  schoolSettings: SchoolSettings;
  schoolClasses: SchoolClassSection[];
  schoolStudents: SchoolStudent[];
  schoolFeeDemands: SchoolFeeDemand[];
  schoolFeeReceipts: SchoolFeeReceipt[];
  schoolCertificates: SchoolCertificate[];
  vouchers: Voucher[];
} {
  const today = getTodayIso();
  const periodLabel = getCurrentMonthLabel();
  const year = new Date().getFullYear();
  const session = `${year}-${String((year + 1) % 100).padStart(2, '0')}`;
  const dueDate = `${year}-${String(new Date().getMonth() + 1).padStart(2, '0')}-10`;

  const schoolSettings: SchoolSettings = {
    instituteName: instituteName || DEFAULT_DEMO_COMPANY_DETAILS.name,
    affiliationBoard: 'CBSE / MP State Board',
    affiliationNumber: 'DEMO-MP-10428',
    academicSession: session,
    principalName: 'Dr. Ananya Sharma',
    receiptPrefix: 'FEE',
    bonafidePrefix: 'BF',
    tcPrefix: 'TC',
    feeDueDay: 10,
  };

  const schoolClasses: SchoolClassSection[] = [
    {
      id: 'demo_cls_10a',
      className: 'Class 10',
      section: 'A',
      academicSession: session,
      monthlyTuitionFee: 2500,
      admissionFee: 5000,
      examFee: 800,
      transportFee: 900,
      capacity: 40,
      classTeacher: 'Mrs. Priya Verma',
      isDemoData: true,
    },
    {
      id: 'demo_cls_12sci',
      className: 'Class 12 Science',
      section: 'A',
      academicSession: session,
      monthlyTuitionFee: 3500,
      admissionFee: 6000,
      examFee: 1200,
      transportFee: 900,
      capacity: 35,
      classTeacher: 'Mr. Rajesh Tiwari',
      isDemoData: true,
    },
    {
      id: 'demo_cls_neet',
      className: 'NEET Foundation Batch',
      section: 'Morning',
      academicSession: session,
      monthlyTuitionFee: 4500,
      admissionFee: 3000,
      examFee: 1000,
      transportFee: 0,
      capacity: 50,
      classTeacher: 'Dr. Vivek Joshi',
      isDemoData: true,
    },
    {
      id: 'demo_cls_bcom',
      className: 'B.Com (Honours)',
      section: 'Sem 1',
      academicSession: session,
      monthlyTuitionFee: 3200,
      admissionFee: 4000,
      examFee: 1500,
      transportFee: 700,
      capacity: 45,
      classTeacher: 'Prof. Sunita Patel',
      isDemoData: true,
    },
  ];

  const schoolStudents: SchoolStudent[] = [
    {
      id: 'demo_stu_1',
      admissionNo: 'HV-2026-001',
      rollNo: '101',
      studentName: 'Aarav Dubey',
      parentName: 'Mr. Manoj Dubey',
      motherName: 'Mrs. Kavita Dubey',
      phone: '9826011223',
      whatsapp: '9826011223',
      address: 'Arera Colony, Bhopal, MP',
      dob: '2010-05-14',
      gender: 'MALE',
      classId: 'demo_cls_10a',
      className: 'Class 10',
      section: 'A',
      admissionDate: `${year}-04-05`,
      transportOpted: true,
      status: 'ACTIVE',
      isDemoData: true,
    },
    {
      id: 'demo_stu_2',
      admissionNo: 'HV-2026-002',
      rollNo: '102',
      studentName: 'Ananya Mishra',
      parentName: 'Mr. Deepak Mishra',
      motherName: 'Mrs. Pooja Mishra',
      phone: '9826022334',
      whatsapp: '9826022334',
      address: 'Kolar Road, Bhopal, MP',
      dob: '2010-08-22',
      gender: 'FEMALE',
      classId: 'demo_cls_10a',
      className: 'Class 10',
      section: 'A',
      admissionDate: `${year}-04-06`,
      scholarshipDiscount: 500,
      transportOpted: false,
      status: 'ACTIVE',
      isDemoData: true,
    },
    {
      id: 'demo_stu_3',
      admissionNo: 'HV-2026-003',
      rollNo: '201',
      studentName: 'Rohan Saxena',
      parentName: 'Mr. Alok Saxena',
      motherName: 'Mrs. Meena Saxena',
      phone: '9826033445',
      whatsapp: '9826033445',
      address: 'Hoshangabad Road, Bhopal, MP',
      dob: '2008-11-03',
      gender: 'MALE',
      classId: 'demo_cls_12sci',
      className: 'Class 12 Science',
      section: 'A',
      admissionDate: `${year}-04-07`,
      transportOpted: true,
      status: 'ACTIVE',
      isDemoData: true,
    },
    {
      id: 'demo_stu_4',
      admissionNo: 'HV-2026-004',
      rollNo: '202',
      studentName: 'Sneha Chouhan',
      parentName: 'Mr. Sanjay Chouhan',
      motherName: 'Mrs. Rekha Chouhan',
      phone: '9826044556',
      whatsapp: '9826044556',
      address: 'MP Nagar Zone-2, Bhopal, MP',
      dob: '2008-03-19',
      gender: 'FEMALE',
      classId: 'demo_cls_12sci',
      className: 'Class 12 Science',
      section: 'A',
      admissionDate: `${year}-04-08`,
      transportOpted: false,
      status: 'ACTIVE',
      isDemoData: true,
    },
    {
      id: 'demo_stu_5',
      admissionNo: 'HV-2026-005',
      rollNo: '301',
      studentName: 'Kabir Rajput',
      parentName: 'Mr. Vikram Rajput',
      motherName: 'Mrs. Seema Rajput',
      phone: '9826055667',
      whatsapp: '9826055667',
      address: 'Misrod, Bhopal, MP',
      dob: '2009-01-27',
      gender: 'MALE',
      classId: 'demo_cls_neet',
      className: 'NEET Foundation Batch',
      section: 'Morning',
      admissionDate: `${year}-04-10`,
      transportOpted: false,
      status: 'ACTIVE',
      isDemoData: true,
    },
  ];

  const schoolFeeDemands: SchoolFeeDemand[] = [
    {
      id: 'demo_dem_1',
      demandNo: `FD-${year}-001`,
      studentId: 'demo_stu_1',
      studentName: 'Aarav Dubey',
      admissionNo: 'HV-2026-001',
      classId: 'demo_cls_10a',
      className: 'Class 10',
      section: 'A',
      parentPhone: '9826011223',
      periodLabel,
      issueDate: today,
      dueDate,
      tuitionFee: 2500,
      admissionFee: 0,
      examFee: 0,
      transportFee: 900,
      discount: 0,
      lateFine: 0,
      totalAmount: 3400,
      paidAmount: 3400,
      status: 'PAID',
      isDemoData: true,
    },
    {
      id: 'demo_dem_2',
      demandNo: `FD-${year}-002`,
      studentId: 'demo_stu_2',
      studentName: 'Ananya Mishra',
      admissionNo: 'HV-2026-002',
      classId: 'demo_cls_10a',
      className: 'Class 10',
      section: 'A',
      parentPhone: '9826022334',
      periodLabel,
      issueDate: today,
      dueDate,
      tuitionFee: 2500,
      admissionFee: 0,
      examFee: 0,
      transportFee: 0,
      discount: 500,
      lateFine: 0,
      totalAmount: 2000,
      paidAmount: 0,
      status: 'UNPAID',
      isDemoData: true,
    },
    {
      id: 'demo_dem_3',
      demandNo: `FD-${year}-003`,
      studentId: 'demo_stu_3',
      studentName: 'Rohan Saxena',
      admissionNo: 'HV-2026-003',
      classId: 'demo_cls_12sci',
      className: 'Class 12 Science',
      section: 'A',
      parentPhone: '9826033445',
      periodLabel,
      issueDate: today,
      dueDate,
      tuitionFee: 3500,
      admissionFee: 0,
      examFee: 0,
      transportFee: 900,
      discount: 0,
      lateFine: 0,
      totalAmount: 4400,
      paidAmount: 2000,
      status: 'PARTIAL',
      isDemoData: true,
    },
    {
      id: 'demo_dem_4',
      demandNo: `FD-${year}-004`,
      studentId: 'demo_stu_4',
      studentName: 'Sneha Chouhan',
      admissionNo: 'HV-2026-004',
      classId: 'demo_cls_12sci',
      className: 'Class 12 Science',
      section: 'A',
      parentPhone: '9826044556',
      periodLabel,
      issueDate: today,
      dueDate,
      tuitionFee: 3500,
      admissionFee: 0,
      examFee: 0,
      transportFee: 0,
      discount: 0,
      lateFine: 0,
      totalAmount: 3500,
      paidAmount: 0,
      status: 'UNPAID',
      isDemoData: true,
    },
    {
      id: 'demo_dem_5',
      demandNo: `FD-${year}-005`,
      studentId: 'demo_stu_5',
      studentName: 'Kabir Rajput',
      admissionNo: 'HV-2026-005',
      classId: 'demo_cls_neet',
      className: 'NEET Foundation Batch',
      section: 'Morning',
      parentPhone: '9826055667',
      periodLabel,
      issueDate: today,
      dueDate,
      tuitionFee: 4500,
      admissionFee: 0,
      examFee: 0,
      transportFee: 0,
      discount: 0,
      lateFine: 0,
      totalAmount: 4500,
      paidAmount: 4500,
      status: 'PAID',
      isDemoData: true,
    },
  ];

  const schoolFeeReceipts: SchoolFeeReceipt[] = [
    {
      id: 'demo_rcpt_1',
      receiptNo: `FEE/${year}/001`,
      demandId: 'demo_dem_1',
      studentId: 'demo_stu_1',
      studentName: 'Aarav Dubey',
      admissionNo: 'HV-2026-001',
      className: 'Class 10',
      section: 'A',
      parentName: 'Mr. Manoj Dubey',
      periodLabel,
      paymentDate: today,
      amount: 3400,
      paymentMode: 'UPI',
      referenceNo: 'UPI409822101',
      remarks: 'Tuition + Transport Fee Paid',
      linkedVoucherId: 'demo_vch_fee_1',
      isDemoData: true,
    },
    {
      id: 'demo_rcpt_2',
      receiptNo: `FEE/${year}/002`,
      demandId: 'demo_dem_5',
      studentId: 'demo_stu_5',
      studentName: 'Kabir Rajput',
      admissionNo: 'HV-2026-005',
      className: 'NEET Foundation Batch',
      section: 'Morning',
      parentName: 'Mr. Vikram Rajput',
      periodLabel,
      paymentDate: today,
      amount: 4500,
      paymentMode: 'CASH',
      remarks: 'Monthly Coaching Fee Received',
      linkedVoucherId: 'demo_vch_fee_2',
      isDemoData: true,
    },
  ];

  const vouchers: Voucher[] = [
    {
      id: 'demo_vch_fee_1',
      voucherNumber: `RCPT-FEE-${year}-001`,
      type: 'RECEIPT',
      date: today,
      referenceNo: `FEE/${year}/001`,
      paymentMode: 'UPI',
      bankAccountId: 'acc_bank',
      entries: [
        {
          id: 'demo_vch_fee_1_dr',
          accountId: 'acc_bank',
          accountName: 'HDFC Bank Account',
          accountCode: '1002',
          debit: 3400,
          credit: 0,
          narration: `Fee Receipt FEE/${year}/001 — Aarav Dubey (Class 10 A, ${periodLabel}) [UPI]`,
        },
        {
          id: 'demo_vch_fee_1_cr',
          accountId: 'acc_sales',
          accountName: 'Tuition & Fee Income',
          accountCode: '4001',
          debit: 0,
          credit: 3400,
          narration: `Fee Receipt FEE/${year}/001 — Aarav Dubey (Class 10 A, ${periodLabel}) [UPI]`,
        },
      ],
      totalAmount: 3400,
      narration: `Fee Receipt FEE/${year}/001 — Aarav Dubey (Class 10 A, ${periodLabel}) [UPI]`,
    },
    {
      id: 'demo_vch_fee_2',
      voucherNumber: `RCPT-FEE-${year}-002`,
      type: 'RECEIPT',
      date: today,
      referenceNo: `FEE/${year}/002`,
      paymentMode: 'CASH',
      entries: [
        {
          id: 'demo_vch_fee_2_dr',
          accountId: 'acc_cash',
          accountName: 'Cash in Hand',
          accountCode: '1001',
          debit: 4500,
          credit: 0,
          narration: `Fee Receipt FEE/${year}/002 — Kabir Rajput (NEET Foundation Batch, ${periodLabel}) [CASH]`,
        },
        {
          id: 'demo_vch_fee_2_cr',
          accountId: 'acc_sales',
          accountName: 'Tuition & Fee Income',
          accountCode: '4001',
          debit: 0,
          credit: 4500,
          narration: `Fee Receipt FEE/${year}/002 — Kabir Rajput (NEET Foundation Batch, ${periodLabel}) [CASH]`,
        },
      ],
      totalAmount: 4500,
      narration: `Fee Receipt FEE/${year}/002 — Kabir Rajput (NEET Foundation Batch, ${periodLabel}) [CASH]`,
    },
  ];

  const schoolCertificates: SchoolCertificate[] = [
    {
      id: 'demo_cert_1',
      certificateNo: `BF/${year}/001`,
      type: 'BONAFIDE',
      studentId: 'demo_stu_1',
      studentName: 'Aarav Dubey',
      parentName: 'Mr. Manoj Dubey',
      motherName: 'Mrs. Kavita Dubey',
      admissionNo: 'HV-2026-001',
      className: 'Class 10',
      section: 'A',
      dob: '2010-05-14',
      academicSession: session,
      issueDate: today,
      purpose: 'Scholarship / Bank Account Opening',
      isDemoData: true,
    },
  ];

  return {
    schoolSettings,
    schoolClasses,
    schoolStudents,
    schoolFeeDemands,
    schoolFeeReceipts,
    schoolCertificates,
    vouchers,
  };
}

export function buildDemoIndustrySeedPatch(
  industry: SellerDemoIndustry,
  company: CompanyDetails,
  baseAccounts: Account[]
): Partial<AppData> {
  const today = getTodayIso();
  const isGst = Boolean(company.gstEnabled && company.gstRegistrationType !== 'UNREGISTERED');
  const rate = (pct: number) => (isGst ? pct : 0);

  const pickAccounts = () => {
    const cashAcc = baseAccounts.find((a) => a.category === 'ASSET' && /cash/i.test(a.name)) || baseAccounts[0];
    const bankAcc = baseAccounts.find((a) => a.category === 'ASSET' && /bank/i.test(a.name)) || cashAcc;
    const incomeAcc = baseAccounts.find((a) => a.category === 'REVENUE') || baseAccounts[0];
    const expenseAcc = baseAccounts.find((a) => a.category === 'EXPENSE') || baseAccounts[0];
    return { cashAcc, bankAcc, incomeAcc, expenseAcc };
  };

  const makeSimpleVoucher = (
    id: string,
    voucherNumber: string,
    type: Voucher['type'],
    amount: number,
    drAcc: Account | undefined,
    crAcc: Account | undefined,
    narration: string,
    paymentMode: Voucher['paymentMode'] = 'UPI'
  ): Voucher => ({
    id,
    voucherNumber,
    type,
    date: today,
    referenceNo: voucherNumber,
    paymentMode,
    bankAccountId: paymentMode === 'CASH' ? undefined : drAcc?.id,
    entries: [
      {
        id: `${id}_dr`,
        accountId: drAcc?.id || 'acc_cash',
        accountName: drAcc?.name || 'Cash in Hand',
        accountCode: drAcc?.code || '1001',
        debit: amount,
        credit: 0,
        narration,
      },
      {
        id: `${id}_cr`,
        accountId: crAcc?.id || 'acc_sales',
        accountName: crAcc?.name || 'General Income',
        accountCode: crAcc?.code || '4001',
        debit: 0,
        credit: amount,
        narration,
      },
    ],
    totalAmount: amount,
    narration,
  });

  const cleanOtherModules = {
    items: [],
    itemBatches: [],
    serialNumbers: [],
    godowns: [],
    stockTransfers: [],
    parties: [],
    invoices: [],
    purchaseInvoices: [],
    employees: [],
    vouchers: [],
    schoolSettings: undefined,
    schoolClasses: [],
    schoolStudents: [],
    schoolFeeDemands: [],
    schoolFeeReceipts: [],
    schoolCertificates: [],
    societySettings: undefined,
    societyWings: [],
    societyUnits: [],
    societyMaintenanceHeads: [],
    societyHeads: [],
    societyBills: [],
    societyReceipts: [],
  };

  const { cashAcc, bankAcc, incomeAcc, expenseAcc } = pickAccounts();

  if (industry === 'SCHOOL_COACHING') {
    const school = createDemoSchoolData(company.name || DEFAULT_DEMO_COMPANY_DETAILS.name);
    const linkedVouchers: Voucher[] = school.vouchers.map((v, idx) => {
      const drAcc = idx === 0 ? bankAcc : cashAcc;
      return {
        ...v,
        bankAccountId: idx === 0 ? drAcc?.id || v.bankAccountId : undefined,
        entries: v.entries.map((entry) =>
          entry.debit > 0
            ? {
                ...entry,
                accountId: drAcc?.id || entry.accountId,
                accountName: drAcc?.name || entry.accountName,
                accountCode: drAcc?.code || entry.accountCode,
              }
            : {
                ...entry,
                accountId: incomeAcc?.id || entry.accountId,
                accountName: incomeAcc?.name || entry.accountName,
                accountCode: incomeAcc?.code || entry.accountCode,
              }
        ),
      };
    });

    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      schoolSettings: school.schoolSettings,
      schoolClasses: school.schoolClasses,
      schoolStudents: school.schoolStudents,
      schoolFeeDemands: school.schoolFeeDemands,
      schoolFeeReceipts: school.schoolFeeReceipts,
      schoolCertificates: school.schoolCertificates,
      vouchers: linkedVouchers,
    };
  }

  if (industry === 'HOUSING_SOCIETY') {
    const socAccounts = ensureSocietyAccounts(baseAccounts);
    const heads = createDefaultSocietyMaintenanceHeads(true);
    const settings = normalizeSocietySettings({
      societyName: company.name || DEFAULT_DEMO_COMPANY_DETAILS.name,
      gstApplicable: isGst,
    });
    const periodLabel = getCurrentMonthLabel();
    const wingA = {
      id: 'demo_wing_a',
      name: 'Wing A - Gulmohar',
      code: 'A',
      totalFloors: 4,
      isDemoData: true,
    };
    const wingB = {
      id: 'demo_wing_b',
      name: 'Wing B - Palash',
      code: 'B',
      totalFloors: 4,
      isDemoData: true,
    };
    const units = [
      {
        id: 'demo_unit_a101',
        wingId: wingA.id,
        wingName: wingA.name,
        unitNumber: 'A-101',
        unitType: 'FLAT' as const,
        floor: '1',
        areaSqFt: 1450,
        ownershipType: 'OWNER' as const,
        memberName: 'Mr. Rajesh Kulkarni',
        mobile: '9826011101',
        parkingSlots: 1,
        openingArrears: 0,
        linkedPartyId: 'demo_soc_pty_a101',
        status: 'ACTIVE' as const,
        isDemoData: true,
      },
      {
        id: 'demo_unit_a102',
        wingId: wingA.id,
        wingName: wingA.name,
        unitNumber: 'A-102',
        unitType: 'FLAT' as const,
        floor: '1',
        areaSqFt: 1150,
        ownershipType: 'TENANT' as const,
        memberName: 'Mrs. Sunita Verma',
        mobile: '9826011102',
        parkingSlots: 1,
        openingArrears: 0,
        linkedPartyId: 'demo_soc_pty_a102',
        status: 'ACTIVE' as const,
        isDemoData: true,
      },
      {
        id: 'demo_unit_b201',
        wingId: wingB.id,
        wingName: wingB.name,
        unitNumber: 'B-201',
        unitType: 'FLAT' as const,
        floor: '2',
        areaSqFt: 1500,
        ownershipType: 'OWNER' as const,
        memberName: 'Dr. Pankaj Jain',
        mobile: '9826011201',
        parkingSlots: 2,
        openingArrears: 0,
        linkedPartyId: 'demo_soc_pty_b201',
        status: 'ACTIVE' as const,
        isDemoData: true,
      },
    ];
    const head0 = heads[0];
    const socBank = socAccounts.find((a) => a.category === 'ASSET' && /bank/i.test(a.name)) || bankAcc;
    const socInc = socAccounts.find((a) => a.category === 'REVENUE') || incomeAcc;
    const socExp = socAccounts.find((a) => a.category === 'EXPENSE') || expenseAcc;
    return {
      ...cleanOtherModules,
      accounts: socAccounts,
      societySettings: settings,
      societyWings: [wingA, wingB],
      societyUnits: units,
      societyMaintenanceHeads: heads,
      societyHeads: heads,
      societyBills: [
        {
          id: 'demo_soc_bill_1',
          billNumber: 'SOC-DEMO-001',
          billingMonth: today.slice(0, 7),
          billingPeriodLabel: periodLabel,
          billDate: today,
          dueDate: today,
          unitId: units[0].id,
          wingId: wingA.id,
          wingName: units[0].wingName,
          unitNumber: units[0].unitNumber,
          memberName: units[0].memberName,
          mobile: units[0].mobile,
          ownershipType: units[0].ownershipType,
          areaSqFt: units[0].areaSqFt,
          parkingSlots: units[0].parkingSlots,
          partyId: units[0].linkedPartyId,
          lines: [
            {
              id: 'demo_soc_bill_line_1',
              headId: head0.id,
              headName: head0.name,
              calculationType: head0.calculationType,
              quantity: 1,
              rate: 2500,
              amount: 2500,
              gstApplicable: false,
              gstRate: 0,
              cgstAmount: 0,
              sgstAmount: 0,
              totalTax: 0,
              totalAmount: 2500,
              linkedAccountId: head0.linkedAccountId,
            },
          ],
          currentChargesTotal: 2500,
          gstApplied: false,
          gstRate: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          totalTax: 0,
          roundOff: 0,
          grandTotal: 2500,
          previousArrears: 0,
          lateFeeApplied: 0,
          lateFeePaid: 0,
          totalPayableWithArrears: 2500,
          amountPaid: 2500,
          status: 'PAID',
          isDemoData: true,
        },
        {
          id: 'demo_soc_bill_2',
          billNumber: 'SOC-DEMO-002',
          billingMonth: today.slice(0, 7),
          billingPeriodLabel: periodLabel,
          billDate: today,
          dueDate: today,
          unitId: units[1].id,
          wingId: wingA.id,
          wingName: units[1].wingName,
          unitNumber: units[1].unitNumber,
          memberName: units[1].memberName,
          mobile: units[1].mobile,
          ownershipType: units[1].ownershipType,
          areaSqFt: units[1].areaSqFt,
          parkingSlots: units[1].parkingSlots,
          partyId: units[1].linkedPartyId,
          lines: [
            {
              id: 'demo_soc_bill_line_2',
              headId: head0.id,
              headName: head0.name,
              calculationType: head0.calculationType,
              quantity: 1,
              rate: 2200,
              amount: 2200,
              gstApplicable: false,
              gstRate: 0,
              cgstAmount: 0,
              sgstAmount: 0,
              totalTax: 0,
              totalAmount: 2200,
              linkedAccountId: head0.linkedAccountId,
            },
          ],
          currentChargesTotal: 2200,
          gstApplied: false,
          gstRate: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          totalTax: 0,
          roundOff: 0,
          grandTotal: 2200,
          previousArrears: 0,
          lateFeeApplied: 0,
          lateFeePaid: 0,
          totalPayableWithArrears: 2200,
          amountPaid: 0,
          status: 'UNPAID',
          isDemoData: true,
        },
      ],
      societyReceipts: [
        {
          id: 'demo_soc_rcpt_1',
          receiptNumber: 'SR-DEMO-001',
          date: today,
          billId: 'demo_soc_bill_1',
          billNumber: 'SOC-DEMO-001',
          billingMonth: today.slice(0, 7),
          billingPeriodLabel: periodLabel,
          unitId: units[0].id,
          wingName: units[0].wingName,
          unitNumber: units[0].unitNumber,
          memberName: units[0].memberName,
          partyId: units[0].linkedPartyId,
          amount: 2500,
          lateFeeCollected: 0,
          totalReceived: 2500,
          paymentMode: 'UPI',
          depositAccountId: socBank?.id || 'acc_bank',
          depositAccountName: socBank?.name || 'HDFC Bank',
          referenceNo: 'UPI-SOC-101',
          isDemoData: true,
        },
      ],
      vouchers: [
        makeSimpleVoucher(
          'demo_soc_vch_1',
          'RCPT-SOC-001',
          'RECEIPT',
          2500,
          socBank,
          socInc,
          `Maintenance Receipt SR-DEMO-001 — A-101 Mr. Rajesh Kulkarni (${periodLabel})`,
          'UPI'
        ),
        makeSimpleVoucher(
          'demo_soc_vch_2',
          'PAY-SOC-001',
          'PAYMENT',
          1200,
          socExp,
          socBank,
          `Common Area Electricity & Guard Expense (${periodLabel})`,
          'BANK_TRANSFER'
        ),
      ],
    };
  }

  if (industry === 'MEDICAL_PHARMACY') {
    const items = [
      {
        id: 'demo_med_1',
        name: 'Paracetamol 650mg Strip (15 Tabs)',
        code: 'MED-650',
        description: 'Antipyretic tablet strip',
        hsnSacCode: '3004',
        unit: 'STRIP',
        category: 'Tablets',
        purchasePrice: 22,
        salesPrice: 34,
        sellingPrice: 34,
        mrp: 35,
        taxRate: rate(12),
        gstRate: rate(12),
        openingStock: 120,
        currentStock: 120,
        minStockLevel: 20,
        trackBatchExpiry: true,
      },
      {
        id: 'demo_med_2',
        name: 'Amoxycillin 500mg Capsule (10 Caps)',
        code: 'MED-AMX',
        description: 'Antibiotic capsule strip',
        hsnSacCode: '3004',
        unit: 'STRIP',
        category: 'Antibiotics',
        purchasePrice: 62,
        salesPrice: 92,
        sellingPrice: 92,
        mrp: 98,
        taxRate: rate(12),
        gstRate: rate(12),
        openingStock: 60,
        currentStock: 60,
        minStockLevel: 15,
        trackBatchExpiry: true,
      },
      {
        id: 'demo_med_3',
        name: 'ORS Electrolyte Sachet 21.8g',
        code: 'MED-ORS',
        description: 'Oral rehydration salts',
        hsnSacCode: '3004',
        unit: 'PCS',
        category: 'Wellness',
        purchasePrice: 14,
        salesPrice: 21,
        sellingPrice: 21,
        mrp: 22,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 150,
        currentStock: 150,
        minStockLevel: 30,
        trackBatchExpiry: true,
      },
      {
        id: 'demo_med_4',
        name: 'Cough Relief Syrup 100ml',
        code: 'MED-SYR100',
        description: 'Herbal cough relief syrup bottle',
        hsnSacCode: '3004',
        unit: 'BTL',
        category: 'Syrups',
        purchasePrice: 54,
        salesPrice: 82,
        sellingPrice: 82,
        mrp: 90,
        taxRate: rate(12),
        gstRate: rate(12),
        openingStock: 45,
        currentStock: 45,
        minStockLevel: 10,
        trackBatchExpiry: true,
      },
    ];
    const itemBatches = [
      {
        id: 'demo_batch_1',
        itemId: 'demo_med_1',
        itemName: 'Paracetamol 650mg Strip (15 Tabs)',
        itemCode: 'MED-650',
        godownId: 'main',
        godownName: 'Main Pharmacy Rack',
        batchNumber: 'BCH-2601',
        expiryDate: '2028-04-30',
        mrp: 35,
        purchaseRate: 22,
        salesRate: 34,
        initialQty: 120,
        availableQty: 120,
        status: 'ACTIVE' as const,
      },
      {
        id: 'demo_batch_2',
        itemId: 'demo_med_2',
        itemName: 'Amoxycillin 500mg Capsule (10 Caps)',
        itemCode: 'MED-AMX',
        godownId: 'main',
        godownName: 'Main Pharmacy Rack',
        batchNumber: 'AMX-2608',
        expiryDate: '2027-11-30',
        mrp: 98,
        purchaseRate: 62,
        salesRate: 92,
        initialQty: 60,
        availableQty: 60,
        status: 'ACTIVE' as const,
      },
    ];
    const parties = [
      {
        id: 'demo_med_pty_1',
        code: 'PTY-MED-01',
        name: 'Apollo Pharma Distributors Bhopal',
        type: 'VENDOR' as const,
        gstin: isGst ? '23AABCA9876E1Z2' : '',
        pan: isGst ? 'AABCA9876E' : '',
        email: '',
        phone: '9826010101',
        address: 'MP Nagar, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 50000,
        openingBalance: 0,
        balanceType: 'CR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
      {
        id: 'demo_med_pty_2',
        code: 'PTY-MED-02',
        name: 'City Care Clinic (Patient Billing)',
        type: 'CUSTOMER' as const,
        gstin: '',
        pan: '',
        email: '',
        phone: '9826020202',
        address: 'Kolar Road, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 10000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: 'UNREGISTERED' as const,
      },
    ];
    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      items,
      itemBatches,
      parties,
      vouchers: [
        makeSimpleVoucher('demo_med_vch_1', 'RCPT-MED-001', 'RECEIPT', 1420, bankAcc, incomeAcc, 'Medicine Counter Collection — City Care Clinic', 'UPI'),
        makeSimpleVoucher('demo_med_vch_2', 'PAY-MED-001', 'PAYMENT', 6500, expenseAcc, bankAcc, 'Medicine Stock Purchase — Apollo Pharma Distributors', 'BANK_TRANSFER'),
      ],
    };
  }

  if (industry === 'ELECTRONICS_MOBILE') {
    const items = [
      {
        id: 'demo_elec_1',
        name: 'Samsung Galaxy A55 5G (8GB/128GB)',
        code: 'ELC-A55',
        description: '5G Smartphone with 1-Year Brand Warranty',
        hsnSacCode: '8517',
        unit: 'PCS',
        category: 'Smartphones',
        purchasePrice: 31500,
        salesPrice: 36999,
        sellingPrice: 36999,
        wholesalePrice: 34900,
        mrp: 39999,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 10,
        currentStock: 10,
        minStockLevel: 2,
        trackSerialImei: true,
        warrantyMonths: 12,
      },
      {
        id: 'demo_elec_2',
        name: 'HP 15s Core i5 Laptop (16GB/512GB SSD)',
        code: 'ELC-HP15',
        description: 'Business Laptop with Win 11',
        hsnSacCode: '8471',
        unit: 'PCS',
        category: 'Laptops',
        purchasePrice: 44500,
        salesPrice: 51990,
        sellingPrice: 51990,
        wholesalePrice: 48900,
        mrp: 56990,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 6,
        currentStock: 6,
        minStockLevel: 2,
        trackSerialImei: true,
        warrantyMonths: 12,
      },
      {
        id: 'demo_elec_3',
        name: 'LG 43" 4K Smart LED TV',
        code: 'ELC-LG43',
        description: 'Ultra HD Smart Television',
        hsnSacCode: '8528',
        unit: 'PCS',
        category: 'Televisions',
        purchasePrice: 24500,
        salesPrice: 29490,
        sellingPrice: 29490,
        wholesalePrice: 27800,
        mrp: 34990,
        taxRate: rate(28),
        gstRate: rate(28),
        openingStock: 5,
        currentStock: 5,
        minStockLevel: 1,
        trackSerialImei: true,
        warrantyMonths: 24,
      },
      {
        id: 'demo_elec_4',
        name: 'Fast Charger 65W GaN Adapter',
        code: 'ELC-CHG65',
        description: 'USB-C PD Fast Charger',
        hsnSacCode: '8504',
        unit: 'PCS',
        category: 'Accessories',
        purchasePrice: 950,
        salesPrice: 1499,
        sellingPrice: 1499,
        wholesalePrice: 1250,
        mrp: 1999,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 35,
        currentStock: 35,
        minStockLevel: 8,
      },
    ];
    const serialNumbers = [
      {
        id: 'demo_imei_1',
        itemId: 'demo_elec_1',
        itemName: 'Samsung Galaxy A55 5G (8GB/128GB)',
        itemCode: 'ELC-A55',
        imei1: '356938035643809',
        imei2: '356938035643817',
        godownId: 'main',
        godownName: 'Main Showroom',
        status: 'IN_STOCK' as const,
        sourceType: 'OPENING_STOCK' as const,
        purchaseRate: 31500,
        warrantyMonths: 12,
        isDemoData: true,
      },
      {
        id: 'demo_imei_2',
        itemId: 'demo_elec_2',
        itemName: 'HP 15s Core i5 Laptop (16GB/512GB SSD)',
        itemCode: 'ELC-HP15',
        imei1: '5CD4219HVX',
        serialNumber: '5CD4219HVX',
        godownId: 'main',
        godownName: 'Main Showroom',
        status: 'IN_STOCK' as const,
        sourceType: 'OPENING_STOCK' as const,
        purchaseRate: 44500,
        warrantyMonths: 12,
        isDemoData: true,
      },
    ];
    const parties = [
      {
        id: 'demo_elc_pty_1',
        code: 'PTY-ELC-01',
        name: 'Bhopal Tech Distributors Pvt Ltd',
        type: 'VENDOR' as const,
        gstin: isGst ? '23AABCB4567G1Z3' : '',
        pan: isGst ? 'AABCB4567G' : '',
        email: '',
        phone: '9826030301',
        address: 'Habibganj, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 250000,
        openingBalance: 0,
        balanceType: 'CR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
      {
        id: 'demo_elc_pty_2',
        code: 'PTY-ELC-02',
        name: 'Prime Mobile Gallery (B2B Dealer)',
        type: 'CUSTOMER' as const,
        gstin: isGst ? '23AABCP7890K1Z8' : '',
        pan: isGst ? 'AABCP7890K' : '',
        email: '',
        phone: '9826030302',
        address: 'New Market, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 150000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
    ];
    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      items,
      serialNumbers,
      parties,
      vouchers: [
        makeSimpleVoucher('demo_elc_vch_1', 'RCPT-ELC-001', 'RECEIPT', 36999, bankAcc, incomeAcc, 'Retail Sale Receipt — Samsung Galaxy A55 5G (UPI)', 'UPI'),
        makeSimpleVoucher('demo_elc_vch_2', 'PAY-ELC-001', 'PAYMENT', 62000, expenseAcc, bankAcc, 'Dealer Settlement — Bhopal Tech Distributors', 'BANK_TRANSFER'),
      ],
    };
  }

  if (industry === 'SERVICE_AGENCY') {
    const parties = [
      {
        id: 'demo_ca_pty_1',
        code: 'CLI-001',
        name: 'Narmada Infra Consultants LLP',
        type: 'CUSTOMER' as const,
        gstin: isGst ? '23AABCN3344H1Z1' : '',
        pan: isGst ? 'AABCN3344H' : '',
        email: 'accounts@narmadainfra.example',
        phone: '9826040401',
        address: 'Arera Colony, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 100000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
      {
        id: 'demo_ca_pty_2',
        code: 'CLI-002',
        name: 'Sharma Agro Exports',
        type: 'CUSTOMER' as const,
        gstin: isGst ? '23AABCS8877J1Z5' : '',
        pan: isGst ? 'AABCS8877J' : '',
        email: '',
        phone: '9826040402',
        address: 'Mandideep, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 75000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
      {
        id: 'demo_ca_pty_3',
        code: 'CLI-003',
        name: 'Dr. Kavita Mehta (ITR Client)',
        type: 'CUSTOMER' as const,
        gstin: '',
        pan: '',
        email: '',
        phone: '9826040403',
        address: 'Kolar Road, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 25000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: 'UNREGISTERED' as const,
      },
      {
        id: 'demo_ca_pty_4',
        code: 'VND-001',
        name: 'Cloud Office Software Services',
        type: 'VENDOR' as const,
        gstin: isGst ? '23AABCC1122M1Z4' : '',
        pan: isGst ? 'AABCC1122M' : '',
        email: '',
        phone: '9826040404',
        address: 'MP Nagar Zone II, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 50000,
        openingBalance: 0,
        balanceType: 'CR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
    ];
    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      parties,
      vouchers: [
        makeSimpleVoucher('demo_ca_vch_1', 'RCPT-CA-001', 'RECEIPT', 18000, bankAcc, incomeAcc, 'GST Return & Quarterly Accounting Retainer — Narmada Infra', 'BANK_TRANSFER'),
        makeSimpleVoucher('demo_ca_vch_2', 'RCPT-CA-002', 'RECEIPT', 4500, bankAcc, incomeAcc, 'ITR-3 Filing & Tax Audit Consultation — Dr. Kavita Mehta', 'UPI'),
        makeSimpleVoucher('demo_ca_vch_3', 'PAY-CA-001', 'PAYMENT', 3200, expenseAcc, bankAcc, 'Office Internet & Software Subscription — Cloud Office', 'BANK_TRANSFER'),
      ],
    };
  }

  // Shared clean builders for Industry Presets 7–12
  const makeInvoiceLine = (
    id: string,
    itemId: string,
    itemName: string,
    hsnSacCode: string,
    unit: string,
    quantity: number,
    rateVal: number,
    gstPct: number,
    discountPercent = 0,
    extra: Record<string, any> = {}
  ) => {
    const gross = quantity * rateVal;
    const net = Math.round(gross * (1 - discountPercent / 100) * 100) / 100;
    const effTax = rate(gstPct);
    const taxAmount = Math.round(net * (effTax / 100) * 100) / 100;
    return {
      id,
      itemId,
      itemName,
      hsnSacCode,
      quantity,
      unit,
      rate: rateVal,
      discountPercent,
      taxRate: effTax,
      taxAmount,
      totalAmount: Math.round((net + taxAmount) * 100) / 100,
      ...extra,
    };
  };

  const makeSalesInvoice = (
    id: string,
    invoiceNumber: string,
    party: { id: string; name: string; gstin?: string; address?: string; state?: string; gstCategory?: any },
    lines: ReturnType<typeof makeInvoiceLine>[],
    opts: {
      invoiceType?: 'TAX_INVOICE' | 'RETAIL_BILL';
      paymentMode?: string;
      status?: 'PAID' | 'PARTIAL' | 'UNPAID';
      paidRatio?: number;
      notes?: string;
      isPosSale?: boolean;
      isRecurring?: boolean;
      frequency?: 'NONE' | 'MONTHLY';
      nextRecurringDate?: string;
      patientName?: string;
      doctorName?: string;
      godownId?: string;
      godownName?: string;
      vehicleNo?: string;
      partyPincode?: string;
    } = {}
  ) => {
    const subtotal = Math.round(lines.reduce((s, l) => s + l.quantity * l.rate, 0) * 100) / 100;
    const totalDiscount =
      Math.round(lines.reduce((s, l) => s + l.quantity * l.rate * (l.discountPercent / 100), 0) * 100) / 100;
    const totalTax = Math.round(lines.reduce((s, l) => s + l.taxAmount, 0) * 100) / 100;
    const halfTax = Math.round((totalTax / 2) * 100) / 100;
    const grandTotal = Math.round((subtotal - totalDiscount + totalTax) * 100) / 100;
    const paidRatio = opts.paidRatio ?? (opts.status === 'UNPAID' ? 0 : opts.status === 'PARTIAL' ? 0.5 : 1);
    const amountPaid = Math.round(grandTotal * paidRatio * 100) / 100;
    return {
      id,
      invoiceNumber,
      date: today,
      dueDate: today,
      invoiceType: opts.invoiceType || 'TAX_INVOICE',
      partyId: party.id,
      partyName: party.name,
      partyGstin: party.gstin || '',
      partyGstCategory: party.gstCategory || 'UNREGISTERED',
      partyAddress: party.address || 'Bhopal, Madhya Pradesh',
      partyState: party.state || 'Madhya Pradesh',
      partyCity: 'Bhopal',
      partyPincode: opts.partyPincode || '462001',
      placeOfSupply: 'Madhya Pradesh',
      isInterState: false,
      items: lines,
      subtotal,
      totalDiscount,
      cgstAmount: halfTax,
      sgstAmount: Math.round((totalTax - halfTax) * 100) / 100,
      igstAmount: 0,
      totalTax,
      roundOff: 0,
      registrationTypeAtSupply: (isGst ? 'REGULAR' : 'UNREGISTERED') as 'REGULAR' | 'UNREGISTERED',
      grandTotal,
      amountPaid,
      status: opts.status || (amountPaid >= grandTotal ? 'PAID' : amountPaid > 0 ? 'PARTIAL' : 'UNPAID'),
      paymentMode: opts.paymentMode || 'UPI',
      notes: opts.notes,
      isPosSale: opts.isPosSale,
      isRecurring: opts.isRecurring,
      frequency: opts.frequency,
      nextRecurringDate: opts.nextRecurringDate,
      patientName: opts.patientName,
      doctorName: opts.doctorName,
      godownId: opts.godownId,
      godownName: opts.godownName,
      vehicleNo: opts.vehicleNo,
    };
  };

  // 7. Hotels, Restaurants, Cafes & Cloud Kitchens
  if (industry === 'RESTAURANT_CAFE') {
    const menuItems = [
      {
        id: 'demo_rst_1',
        name: 'Paneer Butter Masala',
        code: 'RST-PBM',
        description: 'Rich tomato gravy cottage cheese curry',
        hsnSacCode: '996331',
        unit: 'PLT',
        category: 'Main Course',
        purchasePrice: 120,
        salesPrice: 280,
        sellingPrice: 280,
        mrp: 280,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 40,
        currentStock: 40,
        minStockLevel: 8,
        foodType: 'VEG' as const,
        portionPrices: { half: 170, full: 280 },
      },
      {
        id: 'demo_rst_2',
        name: 'Butter Naan',
        code: 'RST-NAN',
        description: 'Tandoor-baked flatbread brushed with butter',
        hsnSacCode: '996331',
        unit: 'PCS',
        category: 'Breads',
        purchasePrice: 15,
        salesPrice: 55,
        sellingPrice: 55,
        mrp: 55,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 120,
        currentStock: 120,
        minStockLevel: 25,
        foodType: 'VEG' as const,
      },
      {
        id: 'demo_rst_3',
        name: 'Veg Dum Biryani',
        code: 'RST-BIR',
        description: 'Aromatic basmati rice biryani served with raita',
        hsnSacCode: '996331',
        unit: 'PLT',
        category: 'Rice & Biryani',
        purchasePrice: 95,
        salesPrice: 240,
        sellingPrice: 240,
        mrp: 240,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 50,
        currentStock: 50,
        minStockLevel: 10,
        foodType: 'VEG' as const,
        portionPrices: { half: 150, full: 240 },
      },
      {
        id: 'demo_rst_4',
        name: 'Masala Dosa',
        code: 'RST-DOS',
        description: 'Crisp crepe with spiced potato, sambhar & chutney',
        hsnSacCode: '996331',
        unit: 'PLT',
        category: 'South Indian',
        purchasePrice: 45,
        salesPrice: 140,
        sellingPrice: 140,
        mrp: 140,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 60,
        currentStock: 60,
        minStockLevel: 10,
        foodType: 'VEG' as const,
      },
      {
        id: 'demo_rst_5',
        name: 'Cold Coffee with Ice Cream',
        code: 'RST-CCF',
        description: 'Chilled espresso shake topped with vanilla scoop',
        hsnSacCode: '996331',
        unit: 'GLS',
        category: 'Beverages',
        purchasePrice: 40,
        salesPrice: 130,
        sellingPrice: 130,
        mrp: 130,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 80,
        currentStock: 80,
        minStockLevel: 15,
        foodType: 'VEG' as const,
      },
      {
        id: 'demo_rst_6',
        name: 'Masala Chai Kulhad',
        code: 'RST-CHA',
        description: 'Ginger cardamom tea served in earthen cup',
        hsnSacCode: '996331',
        unit: 'CUP',
        category: 'Beverages',
        purchasePrice: 10,
        salesPrice: 35,
        sellingPrice: 35,
        mrp: 35,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 200,
        currentStock: 200,
        minStockLevel: 40,
        foodType: 'VEG' as const,
      },
    ];
    const parties = [
      {
        id: 'demo_rst_pty_1',
        code: 'SUP-RST-01',
        name: 'Narmada Dairy & Agro Foods (Raw Materials)',
        type: 'VENDOR' as const,
        gstin: isGst ? '23AABCN4455F1Z6' : '',
        pan: isGst ? 'AABCN4455F' : '',
        email: '',
        phone: '9826070101',
        address: 'Kolar Road, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 60000,
        openingBalance: 0,
        balanceType: 'CR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
      {
        id: 'demo_rst_pty_2',
        code: 'SUP-RST-02',
        name: 'MP Fresh Spices & Grocery Mart',
        type: 'VENDOR' as const,
        gstin: isGst ? '23AABCM6677K1Z2' : '',
        pan: isGst ? 'AABCM6677K' : '',
        email: '',
        phone: '9826070102',
        address: 'Jumerati Bazar, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 40000,
        openingBalance: 0,
        balanceType: 'CR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
      {
        id: 'demo_rst_pty_3',
        code: 'GST-RST-01',
        name: 'Walk-in Dine-In Guest',
        type: 'CUSTOMER' as const,
        gstin: '',
        pan: '',
        email: '',
        phone: '9826070199',
        address: 'Bhopal, Madhya Pradesh',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 5000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: 'UNREGISTERED' as const,
      },
    ];

    // Seed 6 isolated restaurant tables for RestaurantPOSModule (keyed strictly by demo company.id)
    try {
      if (typeof localStorage !== 'undefined' && company.id && company.id.startsWith('demo_')) {
        const nowIso = new Date().toISOString();
        const emptyTable = (
          id: string,
          label: string,
          zone: 'DINE_IN' | 'PARCEL',
          orderMode: 'DINE_IN' | 'TAKEAWAY' = zone === 'PARCEL' ? 'TAKEAWAY' : 'DINE_IN'
        ) => ({
          id,
          label,
          zone,
          orderMode,
          tableStatus: 'AVAILABLE',
          roomId: '',
          roomNumber: '',
          deliveryPhone: '',
          deliveryAddress: '',
          guestCount: zone === 'PARCEL' ? 1 : 4,
          captainName: '',
          selectedPartyId: '',
          guestName: '',
          discountPercent: 0,
          taxPreset: isGst ? 'RESTAURANT_5' : 'NON_GST',
          paymentMethod: 'UPI',
          startedAt: null,
          lines: [],
          kotLogs: [],
        });
        const demoTables = [
          emptyTable('tbl_1', 'T-01', 'DINE_IN'),
          {
            ...emptyTable('tbl_2', 'T-02', 'DINE_IN'),
            tableStatus: 'OCCUPIED',
            guestCount: 3,
            captainName: 'Vikram',
            guestName: 'Mr. Sharma Family',
            startedAt: nowIso,
            lines: [
              {
                lineId: 'ln_demo_1',
                itemId: 'demo_rst_1',
                itemName: 'Paneer Butter Masala',
                portionLabel: 'Full',
                foodType: 'VEG',
                hsnSacCode: '996331',
                unit: 'PLT',
                rate: 280,
                taxRate: rate(5),
                qty: 2,
                kotSentQty: 2,
                kitchenNote: 'Less spicy',
              },
              {
                lineId: 'ln_demo_2',
                itemId: 'demo_rst_2',
                itemName: 'Butter Naan',
                foodType: 'VEG',
                hsnSacCode: '996331',
                unit: 'PCS',
                rate: 55,
                taxRate: rate(5),
                qty: 4,
                kotSentQty: 4,
                kitchenNote: '',
              },
            ],
            kotLogs: [
              {
                kotNumber: 'KOT-0001',
                createdAt: nowIso,
                tableLabel: 'T-02',
                orderMode: 'DINE_IN',
                captainName: 'Vikram',
                items: [
                  { itemName: 'Paneer Butter Masala', portionLabel: 'Full', qty: 2, kitchenNote: 'Less spicy' },
                  { itemName: 'Butter Naan', qty: 4 },
                ],
              },
            ],
          },
          {
            ...emptyTable('tbl_3', 'T-03', 'DINE_IN'),
            tableStatus: 'BILL_PRINTED',
            guestCount: 2,
            captainName: 'Rohit',
            guestName: 'Ms. Verma',
            startedAt: nowIso,
            lines: [
              {
                lineId: 'ln_demo_3',
                itemId: 'demo_rst_3',
                itemName: 'Veg Dum Biryani',
                portionLabel: 'Full',
                foodType: 'VEG',
                hsnSacCode: '996331',
                unit: 'PLT',
                rate: 240,
                taxRate: rate(5),
                qty: 2,
                kotSentQty: 2,
                kitchenNote: '',
              },
              {
                lineId: 'ln_demo_4',
                itemId: 'demo_rst_5',
                itemName: 'Cold Coffee with Ice Cream',
                foodType: 'VEG',
                hsnSacCode: '996331',
                unit: 'GLS',
                rate: 130,
                taxRate: rate(5),
                qty: 2,
                kotSentQty: 2,
                kitchenNote: '',
              },
            ],
            kotLogs: [
              {
                kotNumber: 'KOT-0002',
                createdAt: nowIso,
                tableLabel: 'T-03',
                orderMode: 'DINE_IN',
                captainName: 'Rohit',
                items: [
                  { itemName: 'Veg Dum Biryani', portionLabel: 'Full', qty: 2 },
                  { itemName: 'Cold Coffee with Ice Cream', qty: 2 },
                ],
              },
            ],
          },
          emptyTable('tbl_4', 'T-04', 'DINE_IN'),
          {
            ...emptyTable('tbl_5', 'T-05', 'DINE_IN'),
            tableStatus: 'OCCUPIED',
            guestCount: 4,
            captainName: 'Vikram',
            startedAt: nowIso,
            lines: [
              {
                lineId: 'ln_demo_5',
                itemId: 'demo_rst_4',
                itemName: 'Masala Dosa',
                foodType: 'VEG',
                hsnSacCode: '996331',
                unit: 'PLT',
                rate: 140,
                taxRate: rate(5),
                qty: 2,
                kotSentQty: 2,
                kitchenNote: 'Crisp',
              },
            ],
            kotLogs: [
              {
                kotNumber: 'KOT-0003',
                createdAt: nowIso,
                tableLabel: 'T-05',
                orderMode: 'DINE_IN',
                captainName: 'Vikram',
                items: [{ itemName: 'Masala Dosa', qty: 2, kitchenNote: 'Crisp' }],
              },
            ],
          },
          emptyTable('tbl_6', 'Parcel-1', 'PARCEL', 'TAKEAWAY'),
        ];
        localStorage.setItem(`hv_restaurant_tables_${company.id}`, JSON.stringify(demoTables));
        localStorage.setItem(`hv_restaurant_kot_seq_${company.id}`, '4');
      }
    } catch {
      // ignore storage access issues in non-browser contexts
    }

    const inv1 = makeSalesInvoice(
      'demo_rst_inv_1',
      'KOT-BILL-001',
      parties[2],
      [
        makeInvoiceLine('demo_rst_il_1', 'demo_rst_1', 'Paneer Butter Masala', '996331', 'PLT', 2, 280, 5, 0, { foodType: 'VEG', portionLabel: 'Full' }),
        makeInvoiceLine('demo_rst_il_2', 'demo_rst_2', 'Butter Naan', '996331', 'PCS', 6, 55, 5, 0, { foodType: 'VEG' }),
        makeInvoiceLine('demo_rst_il_3', 'demo_rst_6', 'Masala Chai Kulhad', '996331', 'CUP', 4, 35, 5, 0, { foodType: 'VEG' }),
      ],
      { invoiceType: 'RETAIL_BILL', paymentMode: 'UPI', isPosSale: true, notes: 'Dine-In Table T-01 • KOT-0001' }
    );
    const inv2 = makeSalesInvoice(
      'demo_rst_inv_2',
      'KOT-BILL-002',
      parties[2],
      [
        makeInvoiceLine('demo_rst_il_4', 'demo_rst_3', 'Veg Dum Biryani', '996331', 'PLT', 2, 240, 5, 0, { foodType: 'VEG', portionLabel: 'Full' }),
        makeInvoiceLine('demo_rst_il_5', 'demo_rst_5', 'Cold Coffee with Ice Cream', '996331', 'GLS', 2, 130, 5, 0, { foodType: 'VEG' }),
      ],
      { invoiceType: 'RETAIL_BILL', paymentMode: 'CASH', isPosSale: true, notes: 'Dine-In Table T-04 • KOT-0002' }
    );
    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      items: menuItems,
      parties,
      invoices: [inv1, inv2],
      vouchers: [
        makeSimpleVoucher('demo_rst_vch_1', 'RCPT-RST-001', 'RECEIPT', inv1.grandTotal, bankAcc, incomeAcc, 'Dine-In Settlement KOT-BILL-001 (UPI)', 'UPI'),
        makeSimpleVoucher('demo_rst_vch_2', 'RCPT-RST-002', 'RECEIPT', inv2.grandTotal, cashAcc, incomeAcc, 'Dine-In Settlement KOT-BILL-002 (CASH)', 'CASH'),
      ],
    };
  }

  // 8. Hospitals, Clinics, Pathology Labs & Nursing Homes
  if (industry === 'HOSPITAL_CLINIC') {
    const items = [
      {
        id: 'demo_hosp_1',
        name: 'OPD Specialist Consultation',
        code: 'HSP-OPD',
        description: 'General & specialist OPD doctor consultation',
        hsnSacCode: '999312',
        unit: 'VIS',
        category: 'OPD Services',
        purchasePrice: 0,
        salesPrice: 600,
        sellingPrice: 600,
        mrp: 600,
        taxRate: 0,
        gstRate: 0,
        openingStock: 0,
        currentStock: 0,
        minStockLevel: 0,
        isService: true,
        itemType: 'SERVICE' as const,
      },
      {
        id: 'demo_hosp_2',
        name: 'CBC Complete Blood Count & ESR Panel',
        code: 'HSP-LAB-CBC',
        description: 'Pathology blood investigation package',
        hsnSacCode: '999315',
        unit: 'TST',
        category: 'Pathology Lab',
        purchasePrice: 0,
        salesPrice: 550,
        sellingPrice: 550,
        mrp: 550,
        taxRate: 0,
        gstRate: 0,
        openingStock: 0,
        currentStock: 0,
        minStockLevel: 0,
        isService: true,
        itemType: 'SERVICE' as const,
      },
      {
        id: 'demo_hosp_3',
        name: 'Full Health Checkup (Lipid + HbA1c + Thyroid)',
        code: 'HSP-LAB-PKG',
        description: 'Comprehensive diagnostic pathology package',
        hsnSacCode: '999315',
        unit: 'PKG',
        category: 'Pathology Lab',
        purchasePrice: 0,
        salesPrice: 1850,
        sellingPrice: 1850,
        mrp: 1850,
        taxRate: 0,
        gstRate: 0,
        openingStock: 0,
        currentStock: 0,
        minStockLevel: 0,
        isService: true,
        itemType: 'SERVICE' as const,
      },
      {
        id: 'demo_hosp_4',
        name: 'Disposable Syringe 5ml (Box of 100)',
        code: 'HSP-SYR5',
        description: 'Sterile single-use clinical syringe pack',
        hsnSacCode: '9018',
        unit: 'BOX',
        category: 'Pharmacy Consumables',
        purchasePrice: 320,
        salesPrice: 460,
        sellingPrice: 460,
        mrp: 500,
        taxRate: rate(12),
        gstRate: rate(12),
        openingStock: 40,
        currentStock: 40,
        minStockLevel: 10,
        trackBatchExpiry: true,
      },
      {
        id: 'demo_hosp_5',
        name: 'IV Cannula & Infusion Drip Set',
        code: 'HSP-IVSET',
        description: 'Hospital sterile IV administration set',
        hsnSacCode: '9018',
        unit: 'PCS',
        category: 'Pharmacy Consumables',
        purchasePrice: 42,
        salesPrice: 75,
        sellingPrice: 75,
        mrp: 85,
        taxRate: rate(12),
        gstRate: rate(12),
        openingStock: 150,
        currentStock: 150,
        minStockLevel: 30,
        trackBatchExpiry: true,
      },
      {
        id: 'demo_hosp_6',
        name: 'Sterile Surgical Gloves (Pair Pack)',
        code: 'HSP-GLV',
        description: 'Powder-free latex surgical gloves',
        hsnSacCode: '4015',
        unit: 'BOX',
        category: 'Pharmacy Consumables',
        purchasePrice: 280,
        salesPrice: 410,
        sellingPrice: 410,
        mrp: 450,
        taxRate: rate(12),
        gstRate: rate(12),
        openingStock: 60,
        currentStock: 60,
        minStockLevel: 15,
        trackBatchExpiry: true,
      },
    ];
    const itemBatches = [
      {
        id: 'demo_hosp_b1',
        itemId: 'demo_hosp_4',
        itemName: 'Disposable Syringe 5ml (Box of 100)',
        itemCode: 'HSP-SYR5',
        godownId: 'main',
        godownName: 'Hospital Pharmacy Store',
        batchNumber: 'SYR-2604A',
        expiryDate: '2029-03-31',
        mrp: 500,
        purchaseRate: 320,
        salesRate: 460,
        initialQty: 40,
        availableQty: 40,
        status: 'ACTIVE' as const,
      },
      {
        id: 'demo_hosp_b2',
        itemId: 'demo_hosp_5',
        itemName: 'IV Cannula & Infusion Drip Set',
        itemCode: 'HSP-IVSET',
        godownId: 'main',
        godownName: 'Hospital Pharmacy Store',
        batchNumber: 'IVC-2609B',
        expiryDate: '2028-08-31',
        mrp: 85,
        purchaseRate: 42,
        salesRate: 75,
        initialQty: 150,
        availableQty: 150,
        status: 'ACTIVE' as const,
      },
      {
        id: 'demo_hosp_b3',
        itemId: 'demo_hosp_6',
        itemName: 'Sterile Surgical Gloves (Pair Pack)',
        itemCode: 'HSP-GLV',
        godownId: 'main',
        godownName: 'Hospital Pharmacy Store',
        batchNumber: 'GLV-2611C',
        expiryDate: '2028-12-31',
        mrp: 450,
        purchaseRate: 280,
        salesRate: 410,
        initialQty: 60,
        availableQty: 60,
        status: 'ACTIVE' as const,
      },
    ];
    const parties = [
      {
        id: 'demo_hosp_dr_1',
        code: 'DOC-194J-01',
        name: 'Dr. Arvind Deshmukh (Visiting Physician • TDS 194J)',
        type: 'VENDOR' as const,
        gstin: '',
        pan: 'AABCD1234K',
        email: '',
        phone: '9826080101',
        address: 'Arera Colony, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 100000,
        openingBalance: 0,
        balanceType: 'CR' as const,
        gstCategory: 'UNREGISTERED' as const,
      },
      {
        id: 'demo_hosp_dr_2',
        code: 'DOC-194J-02',
        name: 'Dr. Meenakshi Joshi (Pathologist • TDS 194J)',
        type: 'VENDOR' as const,
        gstin: '',
        pan: 'AABCJ5678L',
        email: '',
        phone: '9826080102',
        address: 'MP Nagar, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 100000,
        openingBalance: 0,
        balanceType: 'CR' as const,
        gstCategory: 'UNREGISTERED' as const,
      },
      {
        id: 'demo_hosp_pt_1',
        code: 'PAT-001',
        name: 'Mr. Suresh Tiwari (Patient)',
        type: 'CUSTOMER' as const,
        gstin: '',
        pan: '',
        email: '',
        phone: '9826080201',
        address: 'Kolar Road, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 10000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: 'UNREGISTERED' as const,
      },
    ];
    const employees = [
      {
        id: 'demo_hosp_emp_1',
        employeeCode: 'NUR-01',
        name: 'Sister Priya Nair',
        designation: 'Senior Staff Nurse',
        department: 'IPD Nursing',
        joiningDate: `${today.slice(0, 4)}-04-01`,
        phone: '9826080301',
        email: '',
        pan: 'AABPN4411D',
        bankAccountNo: '000000123456',
        bankName: 'HDFC Bank',
        ifscCode: 'HDFC0001058',
        basicSalary: 18000,
        hra: 6000,
        conveyanceAllowance: 1500,
        specialAllowance: 2500,
        pfDeduction: 1800,
        esiDeduction: 0,
        tdsDeduction: 0,
        status: 'ACTIVE' as const,
      },
    ];
    const rcp1 = makeSalesInvoice(
      'demo_hosp_inv_1',
      'OPD-RCPT-001',
      parties[2],
      [
        makeInvoiceLine('demo_hosp_il_1', 'demo_hosp_1', 'OPD Specialist Consultation', '999312', 'VIS', 1, 600, 0),
        makeInvoiceLine('demo_hosp_il_2', 'demo_hosp_2', 'CBC Complete Blood Count & ESR Panel', '999315', 'TST', 1, 550, 0),
      ],
      {
        invoiceType: 'RETAIL_BILL',
        paymentMode: 'UPI',
        patientName: 'Mr. Suresh Tiwari',
        doctorName: 'Dr. Arvind Deshmukh',
        notes: 'OPD Consultation + CBC Lab Receipt',
      }
    );
    const rcp2 = makeSalesInvoice(
      'demo_hosp_inv_2',
      'LAB-RCPT-002',
      parties[2],
      [
        makeInvoiceLine('demo_hosp_il_3', 'demo_hosp_3', 'Full Health Checkup (Lipid + HbA1c + Thyroid)', '999315', 'PKG', 1, 1850, 0),
        makeInvoiceLine('demo_hosp_il_4', 'demo_hosp_5', 'IV Cannula & Infusion Drip Set', '9018', 'PCS', 2, 75, 12, 0, { batchNumber: 'IVC-2609B', expiryDate: '2028-08-31' }),
      ],
      {
        invoiceType: 'RETAIL_BILL',
        paymentMode: 'CASH',
        patientName: 'Mrs. Radha Tiwari',
        doctorName: 'Dr. Meenakshi Joshi',
        notes: 'Pathology Package + Consumable Receipt',
      }
    );
    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      items,
      itemBatches,
      parties,
      employees,
      invoices: [rcp1, rcp2],
      vouchers: [
        makeSimpleVoucher('demo_hosp_vch_1', 'RCPT-HSP-001', 'RECEIPT', rcp1.grandTotal, bankAcc, incomeAcc, 'Patient OPD & Lab Collection (UPI) — Suresh Tiwari', 'UPI'),
        makeSimpleVoucher('demo_hosp_vch_2', 'PAY-TDS-194J', 'PAYMENT', 45000, expenseAcc, bankAcc, 'Consultant Fee — Dr. Arvind Deshmukh (Gross ₹50,000 less TDS 194J @10% ₹5,000)', 'BANK_TRANSFER'),
      ],
    };
  }

  // 9. Garments, Footwear & Retail Showrooms
  if (industry === 'GARMENTS_FOOTWEAR') {
    const items = [
      {
        id: 'demo_grm_1',
        name: 'Pure Cotton Casual Shirt (Size M)',
        code: 'GRM-SHT-M',
        barcode: '8901122000101',
        description: 'Slim fit breathable cotton shirt',
        hsnSacCode: '6205',
        unit: 'PCS',
        category: 'Menswear',
        purchasePrice: 520,
        salesPrice: 999,
        sellingPrice: 999,
        mrp: 1299,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 35,
        currentStock: 35,
        minStockLevel: 8,
        variantSize: 'M',
        variantColor: 'Sky Blue',
      },
      {
        id: 'demo_grm_2',
        name: 'Stretch Denim Jeans (Size L / 34)',
        code: 'GRM-JNS-L',
        barcode: '8901122000102',
        description: 'Dark indigo slim stretch jeans',
        hsnSacCode: '6203',
        unit: 'PCS',
        category: 'Menswear',
        purchasePrice: 880,
        salesPrice: 1699,
        sellingPrice: 1699,
        mrp: 2199,
        taxRate: rate(12),
        gstRate: rate(12),
        openingStock: 28,
        currentStock: 28,
        minStockLevel: 6,
        variantSize: 'L',
        variantColor: 'Indigo',
      },
      {
        id: 'demo_grm_3',
        name: 'Festive Kurta Pyjama Set (Size XL)',
        code: 'GRM-KRT-XL',
        barcode: '8901122000103',
        description: 'Embroidered cotton-silk festive ethnic set',
        hsnSacCode: '6205',
        unit: 'SET',
        category: 'Ethnic Wear',
        purchasePrice: 640,
        salesPrice: 980,
        sellingPrice: 980,
        mrp: 1499,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 20,
        currentStock: 20,
        minStockLevel: 5,
        variantSize: 'XL',
        variantColor: 'Maroon',
      },
      {
        id: 'demo_grm_4',
        name: 'Ladies Anarkali Printed Kurti (Size S)',
        code: 'GRM-LKR-S',
        barcode: '8901122000104',
        description: 'Rayon printed ethnic kurti',
        hsnSacCode: '6206',
        unit: 'PCS',
        category: 'Womenswear',
        purchasePrice: 410,
        salesPrice: 799,
        sellingPrice: 799,
        mrp: 1099,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 30,
        currentStock: 30,
        minStockLevel: 6,
        variantSize: 'S',
        variantColor: 'Mustard',
      },
      {
        id: 'demo_grm_5',
        name: 'Cushion Sports Running Shoes (Size 9)',
        code: 'FTW-SHO-9',
        barcode: '8901122000105',
        description: 'Lightweight mesh running footwear',
        hsnSacCode: '6404',
        unit: 'PRS',
        category: 'Footwear',
        purchasePrice: 1120,
        salesPrice: 1999,
        sellingPrice: 1999,
        mrp: 2499,
        taxRate: rate(12),
        gstRate: rate(12),
        openingStock: 22,
        currentStock: 22,
        minStockLevel: 5,
        variantSize: '9',
        variantColor: 'Black/Grey',
      },
    ];
    const parties = [
      {
        id: 'demo_grm_pty_1',
        code: 'CUS-GRM-01',
        name: 'Mr. Rahul Jain (Regular Udhaar)',
        type: 'CUSTOMER' as const,
        gstin: '',
        pan: '',
        email: '',
        phone: '9826090101',
        address: 'New Market, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 25000,
        openingBalance: 2400,
        balanceType: 'DR' as const,
        gstCategory: 'UNREGISTERED' as const,
      },
      {
        id: 'demo_grm_pty_2',
        code: 'CUS-GRM-02',
        name: 'Mrs. Neha Agarwal (Loyalty Member)',
        type: 'CUSTOMER' as const,
        gstin: '',
        pan: '',
        email: '',
        phone: '9826090102',
        address: 'Arera Colony, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 15000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: 'UNREGISTERED' as const,
      },
    ];
    const inv1 = makeSalesInvoice(
      'demo_grm_inv_1',
      'POS-GRM-001',
      parties[1],
      [
        makeInvoiceLine('demo_grm_il_1', 'demo_grm_1', 'Pure Cotton Casual Shirt (Size M)', '6205', 'PCS', 2, 999, 5, 10, { barcode: '8901122000101', mrp: 1299, variantSize: 'M' }),
        makeInvoiceLine('demo_grm_il_2', 'demo_grm_4', 'Ladies Anarkali Printed Kurti (Size S)', '6206', 'PCS', 1, 799, 5, 10, { barcode: '8901122000104', mrp: 1099, variantSize: 'S' }),
      ],
      { invoiceType: 'RETAIL_BILL', paymentMode: 'UPI', isPosSale: true, notes: 'Thermal POS Receipt • 10% Festival Discount' }
    );
    const inv2 = makeSalesInvoice(
      'demo_grm_inv_2',
      'INV-GRM-002',
      parties[0],
      [
        makeInvoiceLine('demo_grm_il_3', 'demo_grm_2', 'Stretch Denim Jeans (Size L / 34)', '6203', 'PCS', 2, 1699, 12, 5, { barcode: '8901122000102', mrp: 2199, variantSize: 'L' }),
        makeInvoiceLine('demo_grm_il_4', 'demo_grm_5', 'Cushion Sports Running Shoes (Size 9)', '6404', 'PRS', 1, 1999, 12, 5, { barcode: '8901122000105', mrp: 2499, variantSize: '9' }),
      ],
      { invoiceType: 'TAX_INVOICE', paymentMode: 'CREDIT', status: 'PARTIAL', paidRatio: 0.4, notes: 'A4 Credit / Udhaar Invoice' }
    );
    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      items,
      parties,
      invoices: [inv1, inv2],
      vouchers: [
        makeSimpleVoucher('demo_grm_vch_1', 'RCPT-GRM-001', 'RECEIPT', inv1.grandTotal, bankAcc, incomeAcc, 'Showroom POS Collection — Mrs. Neha Agarwal', 'UPI'),
        makeSimpleVoucher('demo_grm_vch_2', 'RCPT-GRM-002', 'RECEIPT', inv2.amountPaid, cashAcc, incomeAcc, 'Part Payment on Credit Bill — Mr. Rahul Jain', 'CASH'),
      ],
    };
  }

  // 10. FMCG, Electrical & Multi-Godown Distributors
  if (industry === 'WHOLESALE_DISTRIBUTOR') {
    const godowns = [
      {
        id: 'demo_gdn_main',
        name: 'Main Warehouse (Govindpura)',
        code: 'GDN-MAIN',
        address: 'Industrial Area, Govindpura, Bhopal, MP',
        managerName: 'Mr. Prakash Verma',
        phone: '9826100101',
        godownType: 'MAIN_WAREHOUSE' as const,
        isDefault: true,
        isActive: true,
      },
      {
        id: 'demo_gdn_city',
        name: 'City Dispatch Center (MP Nagar)',
        code: 'GDN-CITY',
        address: 'Zone II, MP Nagar, Bhopal, MP',
        managerName: 'Mr. Ajay Thakur',
        phone: '9826100102',
        godownType: 'BRANCH' as const,
        isPosCounter: true,
        isActive: true,
      },
    ];
    const items = [
      {
        id: 'demo_dst_1',
        name: 'LED Bulb 9W B22 (Box of 50)',
        code: 'DST-LED9',
        description: 'Energy-saving 9W cool daylight LED carton',
        hsnSacCode: '8539',
        unit: 'BOX',
        category: 'Electrical',
        purchasePrice: 2350,
        salesPrice: 2950,
        sellingPrice: 2950,
        wholesalePrice: 2950,
        mrp: 4500,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 45,
        currentStock: 45,
        minStockLevel: 10,
      },
      {
        id: 'demo_dst_2',
        name: 'High-Speed Ceiling Fan 1200mm',
        code: 'DST-FAN12',
        description: 'BEE 3-Star decorative ceiling fan',
        hsnSacCode: '8414',
        unit: 'PCS',
        category: 'Electrical',
        purchasePrice: 1280,
        salesPrice: 1650,
        sellingPrice: 1650,
        wholesalePrice: 1650,
        mrp: 2299,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 60,
        currentStock: 60,
        minStockLevel: 12,
      },
      {
        id: 'demo_dst_3',
        name: 'Copper House Wire 1.5sqmm Coil (90m)',
        code: 'DST-WIR15',
        description: 'FR PVC insulated copper wire coil',
        hsnSacCode: '8544',
        unit: 'COIL',
        category: 'Cables',
        purchasePrice: 1420,
        salesPrice: 1780,
        sellingPrice: 1780,
        wholesalePrice: 1780,
        mrp: 2150,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 80,
        currentStock: 80,
        minStockLevel: 15,
      },
      {
        id: 'demo_dst_4',
        name: 'Refined Soyabean Oil Carton (15L Tin)',
        code: 'DST-OIL15',
        description: 'Wholesale edible oil 15 litre tin',
        hsnSacCode: '1507',
        unit: 'TIN',
        category: 'FMCG',
        purchasePrice: 1760,
        salesPrice: 1980,
        sellingPrice: 1980,
        wholesalePrice: 1980,
        mrp: 2250,
        taxRate: rate(5),
        gstRate: rate(5),
        openingStock: 50,
        currentStock: 50,
        minStockLevel: 10,
      },
      {
        id: 'demo_dst_5',
        name: 'Bath Soap Master Case (72 Pcs)',
        code: 'DST-SOP72',
        description: 'FMCG distributor master carton',
        hsnSacCode: '3401',
        unit: 'CASE',
        category: 'FMCG',
        purchasePrice: 1850,
        salesPrice: 2240,
        sellingPrice: 2240,
        wholesalePrice: 2240,
        mrp: 2880,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 40,
        currentStock: 40,
        minStockLevel: 8,
      },
    ];
    const parties = [
      {
        id: 'demo_dst_pty_1',
        code: 'DLR-001',
        name: 'Malwa Electricals & Hardware (B2B Dealer)',
        type: 'CUSTOMER' as const,
        gstin: isGst ? '23AABCM1122E1Z9' : '',
        pan: isGst ? 'AABCM1122E' : '',
        email: '',
        phone: '9826100201',
        address: 'Indore Road, Sehore, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 300000,
        openingBalance: 18500,
        balanceType: 'DR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
      {
        id: 'demo_dst_pty_2',
        code: 'DLR-002',
        name: 'Bhopal Mart Wholesale Agencies',
        type: 'CUSTOMER' as const,
        gstin: isGst ? '23AABCB8899F1Z4' : '',
        pan: isGst ? 'AABCB8899F' : '',
        email: '',
        phone: '9826100202',
        address: 'Bairagarh, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 200000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
    ];
    const stockTransfers = [
      {
        id: 'demo_dst_trf_1',
        transferNumber: 'TRF-2026-001',
        date: today,
        fromGodownId: godowns[0].id,
        fromGodownName: godowns[0].name,
        toGodownId: godowns[1].id,
        toGodownName: godowns[1].name,
        items: [
          {
            id: 'demo_dst_trfl_1',
            itemId: 'demo_dst_1',
            itemName: 'LED Bulb 9W B22 (Box of 50)',
            unit: 'BOX',
            quantity: 10,
            rate: 2350,
          },
          {
            id: 'demo_dst_trfl_2',
            itemId: 'demo_dst_2',
            itemName: 'High-Speed Ceiling Fan 1200mm',
            unit: 'PCS',
            quantity: 15,
            rate: 1280,
          },
        ],
        totalQuantity: 25,
        notes: 'Inter-Godown stock replenishment for City Dispatch Center',
        transferredBy: 'Prakash Verma',
        status: 'COMPLETED' as const,
      },
    ];
    // Taxable subtotal = 58,500 (> ₹50,000 even in Unregistered mode so e-Way Bill ready!)
    const bigB2BInv = makeSalesInvoice(
      'demo_dst_inv_1',
      'B2B-DST-001',
      parties[0],
      [
        makeInvoiceLine('demo_dst_il_1', 'demo_dst_2', 'High-Speed Ceiling Fan 1200mm', '8414', 'PCS', 20, 1650, 18),
        makeInvoiceLine('demo_dst_il_2', 'demo_dst_3', 'Copper House Wire 1.5sqmm Coil (90m)', '8544', 'COIL', 10, 1780, 18),
        makeInvoiceLine('demo_dst_il_3', 'demo_dst_1', 'LED Bulb 9W B22 (Box of 50)', '8539', 'BOX', 4, 2950, 18),
      ],
      {
        invoiceType: 'TAX_INVOICE',
        paymentMode: 'CREDIT',
        status: 'UNPAID',
        paidRatio: 0,
        godownId: godowns[0].id,
        godownName: godowns[0].name,
        vehicleNo: 'MP04HE4521',
        partyPincode: '466001',
        notes: 'B2B Wholesale Supply (> ₹50,000 — Ready for e-Way Bill generation)',
      }
    );
    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      godowns,
      items,
      parties,
      stockTransfers,
      invoices: [bigB2BInv],
      vouchers: [
        makeSimpleVoucher('demo_dst_vch_1', 'RCPT-DST-001', 'RECEIPT', 18500, bankAcc, incomeAcc, 'Ageing Balance Collection — Malwa Electricals', 'BANK_TRANSFER'),
      ],
    };
  }

  // 11. Service Providers, Contractors & Agencies
  if (industry === 'CONTRACTOR_SERVICES') {
    const items = [
      {
        id: 'demo_srv_1',
        name: 'Digital Marketing & IT Retainer',
        code: 'SAC-998314',
        description: 'Monthly IT consulting & digital growth retainer',
        hsnSacCode: '998314',
        unit: 'MON',
        category: 'Agency Retainers',
        purchasePrice: 0,
        salesPrice: 25000,
        sellingPrice: 25000,
        mrp: 25000,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 0,
        currentStock: 0,
        minStockLevel: 0,
        isService: true,
        itemType: 'SERVICE' as const,
      },
      {
        id: 'demo_srv_2',
        name: 'Civil Contracting & Turnkey Site Work',
        code: 'SAC-995411',
        description: 'Construction, renovation & project execution',
        hsnSacCode: '995411',
        unit: 'JOB',
        category: 'Contracting',
        purchasePrice: 0,
        salesPrice: 85000,
        sellingPrice: 85000,
        mrp: 85000,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 0,
        currentStock: 0,
        minStockLevel: 0,
        isService: true,
        itemType: 'SERVICE' as const,
      },
      {
        id: 'demo_srv_3',
        name: 'Annual Maintenance Contract (AMC) Support',
        code: 'SAC-998313',
        description: 'SLA-backed technical maintenance service',
        hsnSacCode: '998313',
        unit: 'QTR',
        category: 'Maintenance',
        purchasePrice: 0,
        salesPrice: 18000,
        sellingPrice: 18000,
        mrp: 18000,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 0,
        currentStock: 0,
        minStockLevel: 0,
        isService: true,
        itemType: 'SERVICE' as const,
      },
      {
        id: 'demo_srv_4',
        name: 'Architectural & Interior Design Consultancy',
        code: 'SAC-998322',
        description: 'Project layout planning & site supervision',
        hsnSacCode: '998322',
        unit: 'JOB',
        category: 'Consultancy',
        purchasePrice: 0,
        salesPrice: 32000,
        sellingPrice: 32000,
        mrp: 32000,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 0,
        currentStock: 0,
        minStockLevel: 0,
        isService: true,
        itemType: 'SERVICE' as const,
      },
    ];
    const parties = [
      {
        id: 'demo_srv_pty_1',
        code: 'CORP-001',
        name: 'Vindhya Infra Developers Pvt Ltd',
        type: 'CUSTOMER' as const,
        gstin: isGst ? '23AABCV5566L1Z3' : '',
        pan: isGst ? 'AABCV5566L' : '',
        email: 'billing@vindhyainfra.example',
        phone: '9826110101',
        address: 'Hoshangabad Road, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 250000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
      {
        id: 'demo_srv_pty_2',
        code: 'CORP-002',
        name: 'Sagar Hospitality Ventures LLP',
        type: 'CUSTOMER' as const,
        gstin: isGst ? '23AABCS7788M1Z7' : '',
        pan: isGst ? 'AABCS7788M' : '',
        email: 'accounts@sagarhospitality.example',
        phone: '9826110102',
        address: 'Arera Colony, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 150000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
    ];
    const nextMonthDate = new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];
    const recInv = makeSalesInvoice(
      'demo_srv_inv_1',
      'REC-SRV-001',
      parties[0],
      [
        makeInvoiceLine('demo_srv_il_1', 'demo_srv_1', 'Digital Marketing & IT Retainer', '998314', 'MON', 1, 25000, 18),
      ],
      {
        invoiceType: 'TAX_INVOICE',
        paymentMode: 'BANK_TRANSFER',
        status: 'UNPAID',
        paidRatio: 0,
        isRecurring: true,
        frequency: 'MONTHLY',
        nextRecurringDate: nextMonthDate,
        notes: 'Recurring Monthly Retainer Invoice — Auto-generates every month',
      }
    );
    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      items,
      parties,
      invoices: [recInv],
      vouchers: [
        makeSimpleVoucher('demo_srv_vch_1', 'PAY-TDS-194C', 'PAYMENT', 39200, expenseAcc, bankAcc, 'Sub-Contractor Site Work — Net paid ₹39,200 (Gross ₹40,000 less TDS 194C @2% ₹800)', 'BANK_TRANSFER'),
        makeSimpleVoucher('demo_srv_vch_2', 'PAY-TDS-194J', 'PAYMENT', 13500, expenseAcc, bankAcc, 'Project Design Consultancy — Net paid ₹13,500 (Gross ₹15,000 less TDS 194J @10% ₹1,500)', 'BANK_TRANSFER'),
      ],
    };
  }

  // 12. Small Manufacturing & Job-Work Units
  if (industry === 'MANUFACTURING_PRODUCTION') {
    const godowns = [
      {
        id: 'demo_mfg_gdn_rm',
        name: 'Raw Material Store',
        code: 'GDN-RM',
        address: 'Mandideep Industrial Estate, Bhopal, MP',
        managerName: 'Mr. Harish Patel',
        phone: '9826120101',
        godownType: 'MAIN_WAREHOUSE' as const,
        isDefault: true,
        isActive: true,
      },
      {
        id: 'demo_mfg_gdn_fg',
        name: 'Finished Goods Godown',
        code: 'GDN-FG',
        address: 'Mandideep Unit-2 Dispatch Bay, Bhopal, MP',
        managerName: 'Mr. Deepak Yadav',
        phone: '9826120102',
        godownType: 'BRANCH' as const,
        isActive: true,
      },
    ];
    const items = [
      {
        id: 'demo_mfg_rm1',
        name: 'MS Steel Sheet 2mm (Raw Material)',
        code: 'RM-MS2',
        description: 'Mild steel sheet for fabrication',
        hsnSacCode: '7208',
        unit: 'KG',
        category: 'Raw Materials',
        purchasePrice: 68,
        salesPrice: 0,
        sellingPrice: 0,
        mrp: 0,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 1200,
        currentStock: 1200,
        minStockLevel: 250,
      },
      {
        id: 'demo_mfg_rm2',
        name: 'Epoxy Powder Coating Paint (Raw Material)',
        code: 'RM-PWD',
        description: 'Industrial grey powder coat drum',
        hsnSacCode: '3907',
        unit: 'KG',
        category: 'Raw Materials',
        purchasePrice: 240,
        salesPrice: 0,
        sellingPrice: 0,
        mrp: 0,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 150,
        currentStock: 150,
        minStockLevel: 30,
      },
      {
        id: 'demo_mfg_rm3',
        name: 'Industrial Fasteners & Bolt Kit (Raw Material)',
        code: 'RM-FST',
        description: 'High-tensile nut-bolt assembly kit',
        hsnSacCode: '7318',
        unit: 'SET',
        category: 'Raw Materials',
        purchasePrice: 85,
        salesPrice: 0,
        sellingPrice: 0,
        mrp: 0,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 300,
        currentStock: 300,
        minStockLevel: 60,
      },
      {
        id: 'demo_mfg_fg1',
        name: 'Heavy Duty Slotted Storage Rack (Finished Good)',
        code: 'FG-RCK',
        description: 'Powder-coated 5-shelf industrial storage rack',
        hsnSacCode: '9403',
        unit: 'PCS',
        category: 'Finished Goods',
        purchasePrice: 3100,
        salesPrice: 4800,
        sellingPrice: 4800,
        wholesalePrice: 4500,
        mrp: 5600,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 25,
        currentStock: 25,
        minStockLevel: 5,
      },
      {
        id: 'demo_mfg_fg2',
        name: 'Electrical Control Panel Box (Finished Good)',
        code: 'FG-PNL',
        description: 'Fabricated IP54 MS panel enclosure',
        hsnSacCode: '8537',
        unit: 'PCS',
        category: 'Finished Goods',
        purchasePrice: 2650,
        salesPrice: 3950,
        sellingPrice: 3950,
        wholesalePrice: 3750,
        mrp: 4600,
        taxRate: rate(18),
        gstRate: rate(18),
        openingStock: 18,
        currentStock: 18,
        minStockLevel: 4,
      },
    ];
    const parties = [
      {
        id: 'demo_mfg_vnd_1',
        code: 'VND-MFG-01',
        name: 'Central India Steel Rolling Mills',
        type: 'VENDOR' as const,
        gstin: isGst ? '23AABCC4433R1Z1' : '',
        pan: isGst ? 'AABCC4433R' : '',
        email: '',
        phone: '9826120201',
        address: 'Govindpura, Bhopal, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 500000,
        openingBalance: 0,
        balanceType: 'CR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
      {
        id: 'demo_mfg_buy_1',
        code: 'BUY-MFG-01',
        name: 'Betul Logistics & Warehousing Pvt Ltd',
        type: 'CUSTOMER' as const,
        gstin: isGst ? '23AABCB6655N1Z8' : '',
        pan: isGst ? 'AABCB6655N' : '',
        email: '',
        phone: '9826120202',
        address: 'Mandideep Industrial Area, MP',
        state: 'Madhya Pradesh',
        stateCode: '23',
        creditLimit: 400000,
        openingBalance: 0,
        balanceType: 'DR' as const,
        gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
      },
    ];
    const employees = [
      {
        id: 'demo_mfg_emp_1',
        employeeCode: 'PRD-01',
        name: 'Ramesh Kushwaha',
        designation: 'Fabrication Foreman',
        department: 'Production Floor',
        joiningDate: `${today.slice(0, 4)}-04-01`,
        phone: '9826120301',
        email: '',
        pan: 'AABRK9922P',
        bankAccountNo: '000000654321',
        bankName: 'State Bank of India',
        ifscCode: 'SBIN0001234',
        basicSalary: 16500,
        hra: 4500,
        conveyanceAllowance: 1200,
        specialAllowance: 1800,
        pfDeduction: 1800,
        esiDeduction: 180,
        tdsDeduction: 0,
        status: 'ACTIVE' as const,
      },
    ];
    const pbLines = [
      makeInvoiceLine('demo_mfg_pbl_1', 'demo_mfg_rm1', 'MS Steel Sheet 2mm (Raw Material)', '7208', 'KG', 500, 68, 18),
      makeInvoiceLine('demo_mfg_pbl_2', 'demo_mfg_rm2', 'Epoxy Powder Coating Paint (Raw Material)', '3907', 'KG', 40, 240, 18),
    ];
    const pbSub = Math.round(pbLines.reduce((s, l) => s + l.quantity * l.rate, 0) * 100) / 100;
    const pbTax = Math.round(pbLines.reduce((s, l) => s + l.taxAmount, 0) * 100) / 100;
    const pbHalf = Math.round((pbTax / 2) * 100) / 100;
    const purchaseInvoices = [
      {
        id: 'demo_mfg_pb_1',
        billNumber: 'PB-MFG-001',
        supplierInvoiceNo: 'CISRM/26-27/114',
        date: today,
        dueDate: today,
        partyId: parties[0].id,
        partyName: parties[0].name,
        partyGstin: parties[0].gstin,
        partyState: 'Madhya Pradesh',
        isInterState: false,
        items: pbLines,
        subtotal: pbSub,
        cgstAmount: pbHalf,
        sgstAmount: Math.round((pbTax - pbHalf) * 100) / 100,
        igstAmount: 0,
        totalTax: pbTax,
        totalDiscount: 0,
        roundOff: 0,
        grandTotal: Math.round((pbSub + pbTax) * 100) / 100,
        amountPaid: 0,
        status: 'UNPAID' as const,
        godownId: godowns[0].id,
        godownName: godowns[0].name,
        notes: 'Raw material purchase into Raw Material Store',
      },
    ];
    const salesInv = makeSalesInvoice(
      'demo_mfg_inv_1',
      'B2B-MFG-001',
      parties[1],
      [
        makeInvoiceLine('demo_mfg_il_1', 'demo_mfg_fg1', 'Heavy Duty Slotted Storage Rack (Finished Good)', '9403', 'PCS', 10, 4800, 18),
        makeInvoiceLine('demo_mfg_il_2', 'demo_mfg_fg2', 'Electrical Control Panel Box (Finished Good)', '8537', 'PCS', 4, 3950, 18),
      ],
      {
        invoiceType: 'TAX_INVOICE',
        paymentMode: 'CREDIT',
        status: 'UNPAID',
        paidRatio: 0,
        godownId: godowns[1].id,
        godownName: godowns[1].name,
        vehicleNo: 'MP04GB8890',
        partyPincode: '462046',
        notes: 'Finished goods B2B dispatch (> ₹50,000 — e-Way Bill ready)',
      }
    );
    return {
      ...cleanOtherModules,
      accounts: baseAccounts,
      godowns,
      items,
      parties,
      employees,
      purchaseInvoices,
      invoices: [salesInv],
      vouchers: [
        makeSimpleVoucher('demo_mfg_vch_1', 'PAY-MFG-001', 'PAYMENT', 12500, expenseAcc, bankAcc, 'Job-Work Surface Finishing & Freight Charges', 'BANK_TRANSFER'),
      ],
    };
  }

  // GENERAL_RETAIL default
  const retailItems = [
    {
      id: 'demo_ret_1',
      name: 'Basmati Rice Premium 5kg Bag',
      code: 'RET-RICE5',
      description: 'Premium aged basmati rice',
      hsnSacCode: '1006',
      unit: 'BAG',
      category: 'Grocery',
      purchasePrice: 440,
      salesPrice: 520,
      sellingPrice: 520,
      mrp: 560,
      taxRate: rate(5),
      gstRate: rate(5),
      openingStock: 80,
      currentStock: 80,
      minStockLevel: 15,
    },
    {
      id: 'demo_ret_2',
      name: 'Refined Sunflower Oil 1L Pouch',
      code: 'RET-OIL1',
      description: 'Refined cooking oil pouch',
      hsnSacCode: '1512',
      unit: 'PCS',
      category: 'Edible Oils',
      purchasePrice: 118,
      salesPrice: 138,
      sellingPrice: 138,
      mrp: 150,
      taxRate: rate(5),
      gstRate: rate(5),
      openingStock: 100,
      currentStock: 100,
      minStockLevel: 20,
    },
    {
      id: 'demo_ret_3',
      name: 'Assam Gold Tea Pack 500g',
      code: 'RET-TEA500',
      description: 'CTC Assam tea pack',
      hsnSacCode: '0902',
      unit: 'PKT',
      category: 'Beverages',
      purchasePrice: 210,
      salesPrice: 255,
      sellingPrice: 255,
      mrp: 280,
      taxRate: rate(5),
      gstRate: rate(5),
      openingStock: 60,
      currentStock: 60,
      minStockLevel: 10,
    },
    {
      id: 'demo_ret_4',
      name: 'Chakki Fresh Atta 10kg Bag',
      code: 'RET-ATTA10',
      description: 'Whole wheat flour bag',
      hsnSacCode: '1101',
      unit: 'BAG',
      category: 'Grocery',
      purchasePrice: 360,
      salesPrice: 415,
      sellingPrice: 415,
      mrp: 450,
      taxRate: rate(5),
      gstRate: rate(5),
      openingStock: 50,
      currentStock: 50,
      minStockLevel: 12,
    },
  ];
  const retailParties = [
    {
      id: 'demo_ret_pty_1',
      code: 'PTY-RET-01',
      name: 'Shree Ganesh Wholesale Traders',
      type: 'VENDOR' as const,
      gstin: isGst ? '23AABCS1234D1Z9' : '',
      pan: isGst ? 'AABCS1234D' : '',
      email: '',
      phone: '9826050501',
      address: 'Jumerati Bazar, Bhopal, MP',
      state: 'Madhya Pradesh',
      stateCode: '23',
      creditLimit: 50000,
      openingBalance: 0,
      balanceType: 'CR' as const,
      gstCategory: isGst ? ('REGULAR' as const) : ('UNREGISTERED' as const),
    },
    {
      id: 'demo_ret_pty_2',
      code: 'PTY-RET-02',
      name: 'Walk-in Retail Customer',
      type: 'CUSTOMER' as const,
      gstin: '',
      pan: '',
      email: '',
      phone: '9826050502',
      address: 'Bhopal, Madhya Pradesh',
      state: 'Madhya Pradesh',
      stateCode: '23',
      creditLimit: 5000,
      openingBalance: 0,
      balanceType: 'DR' as const,
      gstCategory: 'UNREGISTERED' as const,
    },
  ];
  return {
    ...cleanOtherModules,
    accounts: baseAccounts,
    items: retailItems,
    parties: retailParties,
    vouchers: [
      makeSimpleVoucher('demo_ret_vch_1', 'RCPT-RET-001', 'RECEIPT', 2480, cashAcc, incomeAcc, 'Daily POS Counter Cash Sales Summary', 'CASH'),
      makeSimpleVoucher('demo_ret_vch_2', 'PAY-RET-001', 'PAYMENT', 8500, expenseAcc, bankAcc, 'Kirana Restock Payment — Shree Ganesh Wholesale', 'UPI'),
    ],
  };
}
