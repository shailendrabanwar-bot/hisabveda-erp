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
  | 'GENERAL_RETAIL'
  | 'MEDICAL_PHARMACY'
  | 'HOUSING_SOCIETY'
  | 'SCHOOL_COACHING';

export const SELLER_DEMO_INDUSTRY_OPTIONS: Array<{
  id: SellerDemoIndustry;
  labelEn: string;
  labelHi: string;
  summaryEn: string;
  summaryHi: string;
}> = [
  {
    id: 'GENERAL_RETAIL',
    labelEn: 'Retail / Supermarket / General Store',
    labelHi: 'रिटेल / सुपरमार्केट / जनरल स्टोर',
    summaryEn: 'Retail items, MRP billing, cash/UPI sales & customers',
    summaryHi: 'रिटेल आइटम, MRP बिलिंग, कैश/UPI बिक्री व ग्राहक',
  },
  {
    id: 'MEDICAL_PHARMACY',
    labelEn: 'Medical / Pharmacy & Chemist',
    labelHi: 'मेडिकल / फार्मेसी एवं केमिस्ट',
    summaryEn: 'Medicines with batch/expiry, HSN 3004 & patient bills',
    summaryHi: 'बैच/एक्सपायरी सहित दवाइयाँ, HSN 3004 व मरीज़ बिल',
  },
  {
    id: 'HOUSING_SOCIETY',
    labelEn: 'Housing Society & Apartment (RWA)',
    labelHi: 'हाउसिंग सोसाइटी एवं अपार्टमेंट (RWA)',
    summaryEn: 'Wings, flats, maintenance heads, bills & receipts',
    summaryHi: 'विंग, फ्लैट, मेंटेनेंस हेड्स, बिल एवं रसीदें',
  },
  {
    id: 'SCHOOL_COACHING',
    labelEn: 'School, College & Coaching Institute',
    labelHi: 'स्कूल, कॉलेज एवं कोचिंग संस्थान',
    summaryEn: 'Classes, students, fee demands, dual receipts & TC/Bonafide',
    summaryHi: 'कक्षाएँ, छात्र, फीस डिमांड, डुअल रसीद व TC/बोनाफाइड',
  },
];

export const DEFAULT_DEMO_COMPANY_DETAILS = {
  name: 'HisabVeda Infotech',
  tagline: 'Smart GST & Business Accounting Demo Sandbox',
  address: 'A3/401 Fortune Soumya Heritage, 11 Mile Misrod, Huzur, Bhopal, Madhya Pradesh',
  city: 'Bhopal',
  pincode: '462047',
  state: 'Madhya Pradesh',
  stateCode: '23',
  phone: '+91 8109955303',
  email: 'hisabvedainfotech@gmail.com',
  sampleMpGstin: '23AABCH1234F1Z5',
  sampleMpPan: 'AABCH1234F',
} as const;

export function sanitizeDemoSandboxId(companyId: string): string {
  return (
    String(companyId || 'demo_1')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 128) || 'demo_1'
  );
}

export function getDemoSandboxStorageKey(companyId: string): string {
  return `${DEMO_SANDBOX_PREFIX}${sanitizeDemoSandboxId(companyId)}`;
}

export function isDemoCompany(company?: Partial<CompanyDetails> | null): boolean {
  return Boolean(company?.isDemoCompany);
}

export function formatDemoCompanyBadgeLabel(company?: Partial<CompanyDetails> | null): string {
  const baseName = String(company?.name || '').trim() || 'Company';
  if (!isDemoCompany(company)) return baseName;
  return /\[\s*DEMO\s*\]/i.test(baseName) ? baseName : `${baseName} [DEMO]`;
}

export function saveDemoSandboxStore(companyId: string, snapshot: Partial<AppData>): void {
  if (!companyId || !snapshot) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const cleanId = String(companyId).trim();
    const key = getDemoSandboxStorageKey(cleanId);
    const envelope = {
      companyId: cleanId,
      isDemoSandbox: true,
      savedAtMs: Date.now(),
      store: snapshot,
    };
    localStorage.setItem(key, JSON.stringify(envelope));
  } catch (err) {
    console.warn(`Demo sandbox save skipped for ${companyId}:`, err);
  }
}

export function loadDemoSandboxStore(companyId: string): Partial<AppData> | null {
  if (!companyId) return null;
  try {
    if (typeof localStorage === 'undefined') return null;
    const cleanId = String(companyId).trim();
    const key = getDemoSandboxStorageKey(cleanId);
    const raw = localStorage.getItem(key);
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

export function removeDemoSandboxStore(companyId: string): void {
  if (!companyId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(getDemoSandboxStorageKey(companyId));
  } catch {
    // ignore storage access errors
  }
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

  if (industry === 'SCHOOL_COACHING') {
    const school = createDemoSchoolData(company.name || DEFAULT_DEMO_COMPANY_DETAILS.name);
    const cashAcc = baseAccounts.find((a) => a.category === 'ASSET' && /cash/i.test(a.name)) || baseAccounts[0];
    const bankAcc = baseAccounts.find((a) => a.category === 'ASSET' && /bank/i.test(a.name)) || cashAcc;
    const incomeAcc = baseAccounts.find((a) => a.category === 'REVENUE') || baseAccounts[0];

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
      accounts: baseAccounts,
      schoolSettings: school.schoolSettings,
      schoolClasses: school.schoolClasses,
      schoolStudents: school.schoolStudents,
      schoolFeeDemands: school.schoolFeeDemands,
      schoolFeeReceipts: school.schoolFeeReceipts,
      schoolCertificates: school.schoolCertificates,
      vouchers: linkedVouchers,
      items: [],
      parties: [],
      invoices: [],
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
    return {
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
          amountPaid: 0,
          status: 'UNPAID',
          isDemoData: true,
        },
      ],
      societyReceipts: [],
      items: [],
      parties: [],
      invoices: [],
    };
  }

  if (industry === 'MEDICAL_PHARMACY') {
    const items = [
      {
        id: 'demo_med_1',
        name: 'Paracetamol 650mg Strip (15 Tabs)',
        code: 'MED-650',
        description: 'Demo pharmacy tablet strip',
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
        description: 'Demo antibiotic capsule strip',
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
        description: 'Demo oral rehydration sachet',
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
        name: 'City Care Clinic (Walk-in)',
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
      accounts: baseAccounts,
      items,
      parties,
      invoices: [],
      vouchers: [],
    };
  }

  // GENERAL_RETAIL default
  const retailItems = [
    {
      id: 'demo_ret_1',
      name: 'Basmati Rice Premium 5kg Bag',
      code: 'RET-RICE5',
      description: 'Demo retail grocery item',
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
      description: 'Demo edible oil pouch',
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
      description: 'Demo beverage pack',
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
    accounts: baseAccounts,
    items: retailItems,
    parties: retailParties,
    invoices: [],
    vouchers: [],
  };
}
