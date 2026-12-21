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
  | 'SERVICE_AGENCY';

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
  defaultTab: 'school' | 'society' | 'pos' | 'items' | 'dashboard';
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

  return {
    id: companyId,
    name: `${DEFAULT_DEMO_COMPANY_DETAILS.name} - ${opt.shortName} [DEMO]`,
    tagline: opt.summaryEn,
    country: 'India',
    currency: 'INR',
    numberFormat: 'INDIAN',
    businessType: 'GENERAL',
    industryPreset: industry,
    industryType: industry,
    isConfigured: true,
    isDemoCompany: true,
    demoIndustryPreset: industry,
    demoSandboxKey: sandboxKey,
    gstEnabled: includeMpGstin,
    gstRegistrationType: includeMpGstin ? 'REGULAR' : 'UNREGISTERED',
    compositionTaxRate: 1,
    cessEnabled: false,
    ewayBillEnabled: includeMpGstin && (industry === 'ELECTRONICS_MOBILE' || industry === 'MEDICAL_PHARMACY' || industry === 'GENERAL_RETAIL'),
    tdsTcsEnabled: industry === 'SERVICE_AGENCY' || industry === 'SCHOOL_COACHING' || industry === 'HOUSING_SOCIETY',
    batchGodownEnabled: industry === 'MEDICAL_PHARMACY',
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
    parties: [],
    invoices: [],
    purchaseBills: [],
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
