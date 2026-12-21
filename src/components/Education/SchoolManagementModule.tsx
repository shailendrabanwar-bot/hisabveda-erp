import React, { useMemo, useState } from 'react';
import {
  GraduationCap,
  Users,
  BookOpen,
  Receipt,
  MessageCircle,
  FileCheck2,
  Plus,
  Trash2,
  Edit3,
  Printer,
  Search,
  CheckCircle2,
  AlertTriangle,
  IndianRupee,
  X,
  Calendar,
  Award,
  Sparkles,
} from 'lucide-react';
import {
  AppData,
  SchoolCertificate,
  SchoolClassSection,
  SchoolFeeDemand,
  SchoolFeeReceipt,
  SchoolSettings,
  SchoolStudent,
  Voucher,
} from '../../types';
import { RolePermissions } from '../../utils/rbac';
import { formatCurrency } from '../../utils/storage';

interface SchoolManagementModuleProps {
  data: AppData;
  isHindi: boolean;
  permissions: RolePermissions;
  onUpdateData: (nextData: AppData, auditSummary?: string) => void;
}

type SchoolTab = 'overview' | 'classes' | 'students' | 'fees' | 'defaulters' | 'certificates';

const getTodayIso = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const getCurrentPeriodLabel = (): string =>
  new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

const getDefaultSession = (): string => {
  const y = new Date().getFullYear();
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
};

const buildWhatsAppLink = (phone: string, text: string): string | null => {
  const digits = String(phone || '').replace(/\D+/g, '');
  const clean10 = digits.length >= 10 ? digits.slice(-10) : '';
  if (clean10.length !== 10) return null;
  return `https://wa.me/91${clean10}?text=${encodeURIComponent(text)}`;
};

const makePrintSafeReceiptHtml = (
  receipt: SchoolFeeReceipt,
  settings: SchoolSettings,
  company: AppData['company']
) => {
  const copyCard = (copyLabel: string) => (
    <div className="border-2 border-slate-800 rounded-lg p-4 bg-white text-slate-900 text-xs space-y-3">
      <div className="flex items-start justify-between border-b-2 border-slate-800 pb-2 gap-2">
        <div>
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-900">
            {settings.instituteName || company.name || 'Institute Name'}
          </h3>
          {settings.affiliationBoard && (
            <p className="text-[10px] font-semibold text-slate-600">
              {settings.affiliationBoard}
              {settings.affiliationNumber ? ` · Aff. No: ${settings.affiliationNumber}` : ''}
            </p>
          )}
          <p className="text-[10px] text-slate-600">{company.address || ''}</p>
          {company.phone && <p className="text-[10px] text-slate-600">Ph: {company.phone}</p>}
        </div>
        <span className="shrink-0 px-2 py-0.5 rounded bg-slate-900 text-white text-[9px] font-black uppercase tracking-wider">
          {copyLabel}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] bg-slate-50 border border-slate-300 rounded p-2">
        <div>
          <span className="text-slate-500">Receipt No: </span>
          <strong className="font-mono">{receipt.receiptNo}</strong>
        </div>
        <div className="text-right">
          <span className="text-slate-500">Date: </span>
          <strong className="font-mono">{receipt.paymentDate}</strong>
        </div>
        <div>
          <span className="text-slate-500">Student: </span>
          <strong>{receipt.studentName}</strong>
        </div>
        <div className="text-right">
          <span className="text-slate-500">Adm. No: </span>
          <strong className="font-mono">{receipt.admissionNo}</strong>
        </div>
        <div>
          <span className="text-slate-500">Parent: </span>
          <strong>{receipt.parentName}</strong>
        </div>
        <div className="text-right">
          <span className="text-slate-500">Class: </span>
          <strong>
            {receipt.className} {receipt.section ? `(${receipt.section})` : ''}
          </strong>
        </div>
      </div>

      <table className="w-full border border-slate-400 text-[11px]">
        <thead className="bg-slate-200">
          <tr>
            <th className="text-left p-1.5 border border-slate-400">Particulars</th>
            <th className="text-right p-1.5 border border-slate-400 w-28">Amount (₹)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="p-1.5 border border-slate-400">
              Fee Collection — {receipt.periodLabel}
              {receipt.remarks ? <div className="text-[10px] text-slate-600">{receipt.remarks}</div> : null}
            </td>
            <td className="p-1.5 border border-slate-400 text-right font-mono font-bold">
              {Number(receipt.amount || 0).toFixed(2)}
            </td>
          </tr>
          <tr className="bg-slate-100 font-black">
            <td className="p-1.5 border border-slate-400 text-right">Total Received</td>
            <td className="p-1.5 border border-slate-400 text-right font-mono">
              ₹ {Number(receipt.amount || 0).toFixed(2)}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="flex items-center justify-between text-[10px] text-slate-700 pt-1">
        <div>
          <div>
            <strong>Mode:</strong> {receipt.paymentMode}
            {receipt.referenceNo ? ` · Ref: ${receipt.referenceNo}` : ''}
          </div>
          {receipt.depositAccountName && (
            <div>
              <strong>Account:</strong> {receipt.depositAccountName}
            </div>
          )}
        </div>
        <div className="text-right pt-5">
          <div className="border-t border-slate-700 px-3 pt-0.5 font-bold">Authorized Cashier</div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {copyCard('OFFICE COPY')}
      {copyCard('STUDENT / PARENT COPY')}
    </div>
  );
};

export const SchoolManagementModule: React.FC<SchoolManagementModuleProps> = ({
  data,
  isHindi,
  permissions,
  onUpdateData,
}) => {
  const [activeTab, setActiveTab] = useState<SchoolTab>('overview');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterClassId, setFilterClassId] = useState<string>('ALL');
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);

  const showNotice = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type });
    window.setTimeout(() => setToast(null), 3800);
  };

  const settings: SchoolSettings = useMemo(
    () => ({
      instituteName: data.schoolSettings?.instituteName || data.company.name || 'Institute Name',
      affiliationBoard: data.schoolSettings?.affiliationBoard || '',
      affiliationNumber: data.schoolSettings?.affiliationNumber || '',
      academicSession: data.schoolSettings?.academicSession || getDefaultSession(),
      principalName: data.schoolSettings?.principalName || data.company.authorizedSignatory || 'Principal',
      receiptPrefix: data.schoolSettings?.receiptPrefix || 'FEE',
      bonafidePrefix: data.schoolSettings?.bonafidePrefix || 'BF',
      tcPrefix: data.schoolSettings?.tcPrefix || 'TC',
      feeDueDay: data.schoolSettings?.feeDueDay || 10,
    }),
    [data.schoolSettings, data.company]
  );

  const classes = data.schoolClasses || [];
  const students = data.schoolStudents || [];
  const demands = data.schoolFeeDemands || [];
  const receipts = data.schoolFeeReceipts || [];
  const certificates = data.schoolCertificates || [];

  const cashBankAccounts = useMemo(
    () =>
      (data.accounts || []).filter(
        (a) => a.category === 'Asset' && /cash|bank|upi|hdfc|sbi|icici|axis|kotak/i.test(`${a.name} ${a.group || ''}`)
      ),
    [data.accounts]
  );
  const incomeAccounts = useMemo(
    () => (data.accounts || []).filter((a) => a.category === 'Income'),
    [data.accounts]
  );

  // KPI Metrics
  const stats = useMemo(() => {
    const activeStudents = students.filter((s) => s.status === 'ACTIVE').length;
    const totalDemanded = demands.reduce((sum, d) => sum + Number(d.totalAmount || 0), 0);
    const totalCollected = demands.reduce((sum, d) => sum + Number(d.paidAmount || 0), 0);
    const pendingDues = Math.max(0, totalDemanded - totalCollected);
    const defaulterCount = new Set(
      demands.filter((d) => Number(d.totalAmount || 0) > Number(d.paidAmount || 0)).map((d) => d.studentId)
    ).size;
    return { activeStudents, totalClasses: classes.length, totalDemanded, totalCollected, pendingDues, defaulterCount };
  }, [students, classes, demands]);

  // Class Modal / Form State
  const [showClassForm, setShowClassForm] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [classForm, setClassForm] = useState({
    className: '',
    section: 'A',
    academicSession: settings.academicSession,
    monthlyTuitionFee: '2000',
    admissionFee: '3000',
    examFee: '500',
    transportFee: '0',
    capacity: '40',
    classTeacher: '',
  });

  // Student Form State
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [studentForm, setStudentForm] = useState({
    admissionNo: '',
    rollNo: '',
    studentName: '',
    parentName: '',
    motherName: '',
    phone: '',
    whatsapp: '',
    address: '',
    dob: '',
    gender: 'MALE' as 'MALE' | 'FEMALE' | 'OTHER',
    classId: '',
    admissionDate: getTodayIso(),
    monthlyFeeOverride: '',
    scholarshipDiscount: '0',
    transportOpted: false,
    status: 'ACTIVE' as SchoolStudent['status'],
  });

  // Fee Demand Generator Form
  const [demandPeriod, setDemandPeriod] = useState(getCurrentPeriodLabel());
  const [demandClassId, setDemandClassId] = useState('ALL');
  const [demandDueDate, setDemandDueDate] = useState(getTodayIso());
  const [includeAdmissionFee, setIncludeAdmissionFee] = useState(false);
  const [includeExamFee, setIncludeExamFee] = useState(false);
  const [includeTransportFee, setIncludeTransportFee] = useState(true);

  // Fee Collection Modal State
  const [collectingDemand, setCollectingDemand] = useState<SchoolFeeDemand | null>(null);
  const [collectForm, setCollectForm] = useState({
    amount: '',
    paymentDate: getTodayIso(),
    paymentMode: 'UPI' as SchoolFeeReceipt['paymentMode'],
    referenceNo: '',
    depositAccountId: '',
    remarks: '',
  });

  // Dual-Copy Receipt Print Preview Modal
  const [previewReceipt, setPreviewReceipt] = useState<SchoolFeeReceipt | null>(null);

  // Certificate Generator State
  const [certType, setCertType] = useState<'BONAFIDE' | 'TC'>('BONAFIDE');
  const [certStudentId, setCertStudentId] = useState('');
  const [certPurpose, setCertPurpose] = useState('Scholarship / Bank Account / ID Verification');
  const [certConduct, setCertConduct] = useState('Good');
  const [certReason, setCertReason] = useState('Parent Transfer / Higher Studies');
  const [certLastDate, setCertLastDate] = useState(getTodayIso());
  const [certPromoted, setCertPromoted] = useState(true);
  const [previewCert, setPreviewCert] = useState<SchoolCertificate | null>(null);

  // Settings Modal inline state
  const [showSettings, setShowSettings] = useState(false);
  const [settingsForm, setSettingsForm] = useState<SchoolSettings>(settings);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateData(
      {
        ...data,
        schoolSettings: { ...settingsForm },
      },
      `Updated institute settings for ${settingsForm.instituteName}`
    );
    setShowSettings(false);
    showNotice(isHindi ? 'संस्थान सेटिंग्स सेव हो गईं।' : 'Institute settings saved.');
  };

  // Class CRUD
  const openNewClass = () => {
    setEditingClassId(null);
    setClassForm({
      className: '',
      section: 'A',
      academicSession: settings.academicSession,
      monthlyTuitionFee: '2000',
      admissionFee: '3000',
      examFee: '500',
      transportFee: '0',
      capacity: '40',
      classTeacher: '',
    });
    setShowClassForm(true);
  };

  const openEditClass = (cls: SchoolClassSection) => {
    setEditingClassId(cls.id);
    setClassForm({
      className: cls.className,
      section: cls.section,
      academicSession: cls.academicSession,
      monthlyTuitionFee: String(cls.monthlyTuitionFee || 0),
      admissionFee: String(cls.admissionFee || 0),
      examFee: String(cls.examFee || 0),
      transportFee: String(cls.transportFee || 0),
      capacity: String(cls.capacity || 40),
      classTeacher: cls.classTeacher || '',
    });
    setShowClassForm(true);
  };

  const handleSaveClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!classForm.className.trim()) {
      showNotice(isHindi ? 'कक्षा का नाम दर्ज करें।' : 'Please enter class/batch name.', 'err');
      return;
    }
    const record: SchoolClassSection = {
      id: editingClassId || `cls_${Date.now()}`,
      className: classForm.className.trim(),
      section: classForm.section.trim() || 'A',
      academicSession: classForm.academicSession.trim() || settings.academicSession,
      monthlyTuitionFee: Math.max(0, Number(classForm.monthlyTuitionFee) || 0),
      admissionFee: Math.max(0, Number(classForm.admissionFee) || 0),
      examFee: Math.max(0, Number(classForm.examFee) || 0),
      transportFee: Math.max(0, Number(classForm.transportFee) || 0),
      capacity: Math.max(1, Number(classForm.capacity) || 40),
      classTeacher: classForm.classTeacher.trim() || undefined,
    };
    const nextClasses = editingClassId
      ? classes.map((c) => (c.id === editingClassId ? record : c))
      : [...classes, record];
    onUpdateData(
      { ...data, schoolClasses: nextClasses },
      `${editingClassId ? 'Updated' : 'Added'} Class ${record.className} (${record.section})`
    );
    setShowClassForm(false);
    showNotice(isHindi ? 'कक्षा सुरक्षित की गई।' : 'Class/Section saved.');
  };

  const handleDeleteClass = (cls: SchoolClassSection) => {
    const usedCount = students.filter((s) => s.classId === cls.id).length;
    if (usedCount > 0) {
      showNotice(
        isHindi
          ? `इस कक्षा में ${usedCount} छात्र हैं, पहले उन्हें दूसरी कक्षा में बदलें।`
          : `Cannot delete: ${usedCount} student(s) are assigned to this class.`,
        'err'
      );
      return;
    }
    onUpdateData(
      { ...data, schoolClasses: classes.filter((c) => c.id !== cls.id) },
      `Deleted Class ${cls.className} (${cls.section})`
    );
    showNotice(isHindi ? 'कक्षा हटाई गई।' : 'Class removed.');
  };

  // Student CRUD
  const openNewStudent = () => {
    const defaultClass = classes[0];
    setEditingStudentId(null);
    setStudentForm({
      admissionNo: `ADM-${new Date().getFullYear()}-${String(students.length + 1).padStart(3, '0')}`,
      rollNo: String(students.length + 101),
      studentName: '',
      parentName: '',
      motherName: '',
      phone: '',
      whatsapp: '',
      address: '',
      dob: '',
      gender: 'MALE',
      classId: defaultClass?.id || '',
      admissionDate: getTodayIso(),
      monthlyFeeOverride: '',
      scholarshipDiscount: '0',
      transportOpted: false,
      status: 'ACTIVE',
    });
    setShowStudentForm(true);
  };

  const openEditStudent = (s: SchoolStudent) => {
    setEditingStudentId(s.id);
    setStudentForm({
      admissionNo: s.admissionNo,
      rollNo: s.rollNo,
      studentName: s.studentName,
      parentName: s.parentName,
      motherName: s.motherName || '',
      phone: s.phone,
      whatsapp: s.whatsapp || s.phone,
      address: s.address || '',
      dob: s.dob || '',
      gender: s.gender || 'MALE',
      classId: s.classId,
      admissionDate: s.admissionDate,
      monthlyFeeOverride: s.monthlyFeeOverride !== undefined ? String(s.monthlyFeeOverride) : '',
      scholarshipDiscount: String(s.scholarshipDiscount || 0),
      transportOpted: Boolean(s.transportOpted),
      status: s.status,
    });
    setShowStudentForm(true);
  };

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentForm.studentName.trim() || !studentForm.parentName.trim()) {
      showNotice(isHindi ? 'छात्र और अभिभावक का नाम आवश्यक है।' : 'Student and Parent names are required.', 'err');
      return;
    }
    const cls = classes.find((c) => c.id === studentForm.classId);
    if (!cls) {
      showNotice(isHindi ? 'कृपया पहले एक कक्षा चुनें/बनाएँ।' : 'Please create and select a Class/Section first.', 'err');
      return;
    }
    const record: SchoolStudent = {
      id: editingStudentId || `stu_${Date.now()}`,
      admissionNo: studentForm.admissionNo.trim() || `ADM-${Date.now().toString().slice(-4)}`,
      rollNo: studentForm.rollNo.trim() || '1',
      studentName: studentForm.studentName.trim(),
      parentName: studentForm.parentName.trim(),
      motherName: studentForm.motherName.trim() || undefined,
      phone: studentForm.phone.trim(),
      whatsapp: (studentForm.whatsapp || studentForm.phone).trim(),
      address: studentForm.address.trim() || undefined,
      dob: studentForm.dob || undefined,
      gender: studentForm.gender,
      classId: cls.id,
      className: cls.className,
      section: cls.section,
      admissionDate: studentForm.admissionDate || getTodayIso(),
      ...(studentForm.monthlyFeeOverride !== ''
        ? { monthlyFeeOverride: Math.max(0, Number(studentForm.monthlyFeeOverride) || 0) }
        : {}),
      scholarshipDiscount: Math.max(0, Number(studentForm.scholarshipDiscount) || 0),
      transportOpted: studentForm.transportOpted,
      status: studentForm.status,
    };
    const nextStudents = editingStudentId
      ? students.map((s) => (s.id === editingStudentId ? record : s))
      : [record, ...students];
    onUpdateData(
      { ...data, schoolStudents: nextStudents },
      `${editingStudentId ? 'Updated' : 'Admitted'} student ${record.studentName} (${record.className} ${record.section})`
    );
    setShowStudentForm(false);
    showNotice(isHindi ? 'छात्र रिकॉर्ड सेव हुआ।' : 'Student saved successfully.');
  };

  // Auto Fee Demand Generator
  const handleGenerateFeeDemands = () => {
    const cleanPeriod = demandPeriod.trim();
    if (!cleanPeriod) {
      showNotice(isHindi ? 'कृपया माह/अवधि लिखें।' : 'Enter a billing period label (e.g., January 2027).', 'err');
      return;
    }
    const targets = students.filter(
      (s) => s.status === 'ACTIVE' && (demandClassId === 'ALL' || s.classId === demandClassId)
    );
    if (targets.length === 0) {
      showNotice(isHindi ? 'कोई सक्रिय छात्र नहीं मिला।' : 'No active students found for selected class.', 'err');
      return;
    }

    const existingKeys = new Set(demands.map((d) => `${d.studentId}__${d.periodLabel.toLowerCase()}`));
    const created: SchoolFeeDemand[] = [];
    const today = getTodayIso();
    const yr = new Date().getFullYear();

    targets.forEach((stu) => {
      const dedupeKey = `${stu.id}__${cleanPeriod.toLowerCase()}`;
      if (existingKeys.has(dedupeKey)) return;
      const cls = classes.find((c) => c.id === stu.classId);
      const tuitionFee =
        stu.monthlyFeeOverride !== undefined ? stu.monthlyFeeOverride : Number(cls?.monthlyTuitionFee || 0);
      const admissionFee = includeAdmissionFee ? Number(cls?.admissionFee || 0) : 0;
      const examFee = includeExamFee ? Number(cls?.examFee || 0) : 0;
      const transportFee = includeTransportFee && stu.transportOpted ? Number(cls?.transportFee || 0) : 0;
      const discount = Math.min(Number(stu.scholarshipDiscount || 0), tuitionFee + admissionFee + examFee + transportFee);
      const totalAmount = Math.max(0, tuitionFee + admissionFee + examFee + transportFee - discount);

      created.push({
        id: `dem_${Date.now()}_${created.length}_${stu.id.slice(-4)}`,
        demandNo: `FD-${yr}-${String(demands.length + created.length + 1).padStart(3, '0')}`,
        studentId: stu.id,
        studentName: stu.studentName,
        admissionNo: stu.admissionNo,
        classId: stu.classId,
        className: stu.className,
        section: stu.section,
        parentPhone: stu.whatsapp || stu.phone,
        periodLabel: cleanPeriod,
        issueDate: today,
        dueDate: demandDueDate || today,
        tuitionFee,
        admissionFee,
        examFee,
        transportFee,
        discount,
        lateFine: 0,
        totalAmount,
        paidAmount: 0,
        status: totalAmount === 0 ? 'PAID' : 'UNPAID',
      });
    });

    if (created.length === 0) {
      showNotice(
        isHindi
          ? `"${cleanPeriod}" की फीस डिमांड पहले ही बन चुकी है।`
          : `Fee demands for "${cleanPeriod}" already exist for all selected students.`,
        'err'
      );
      return;
    }

    onUpdateData(
      { ...data, schoolFeeDemands: [...created, ...demands] },
      `Generated ${created.length} fee demand(s) for ${cleanPeriod}`
    );
    showNotice(
      isHindi
        ? `${created.length} छात्रों की फीस डिमांड तैयार हुई।`
        : `Generated ${created.length} fee demand(s) for ${cleanPeriod}.`
    );
  };

  // Collect Fee -> Synced with Real Receipt Voucher in data.vouchers!
  const openCollectModal = (d: SchoolFeeDemand) => {
    const due = Math.max(0, Number(d.totalAmount || 0) - Number(d.paidAmount || 0));
    const defaultAcc =
      cashBankAccounts.find((a) => /bank|upi/i.test(a.name)) || cashBankAccounts[0] || data.accounts[0];
    setCollectingDemand(d);
    setCollectForm({
      amount: String(due),
      paymentDate: getTodayIso(),
      paymentMode: 'UPI',
      referenceNo: '',
      depositAccountId: defaultAcc?.id || '',
      remarks: `Fee paid for ${d.periodLabel}`,
    });
  };

  const handleConfirmFeeCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectingDemand) return;
    const due = Math.max(0, Number(collectingDemand.totalAmount || 0) - Number(collectingDemand.paidAmount || 0));
    const payAmt = Number(collectForm.amount) || 0;
    if (payAmt <= 0 || payAmt > due + 0.01) {
      showNotice(
        isHindi
          ? `कृपया ₹1 से ₹${due.toFixed(2)} के बीच राशि दर्ज करें।`
          : `Enter a valid amount between ₹1 and ₹${due.toFixed(2)}.`,
        'err'
      );
      return;
    }

    const stu = students.find((s) => s.id === collectingDemand.studentId);
    const depositAcc =
      cashBankAccounts.find((a) => a.id === collectForm.depositAccountId) ||
      data.accounts.find((a) => a.id === collectForm.depositAccountId) ||
      cashBankAccounts[0] ||
      data.accounts[0];
    const incomeAcc =
      incomeAccounts.find((a) => /fee|tuition|school|service|sales/i.test(a.name)) ||
      incomeAccounts[0] ||
      data.accounts[0];

    const yr = new Date().getFullYear();
    const receiptNo = `${settings.receiptPrefix}/${yr}/${String(receipts.length + 1).padStart(3, '0')}`;
    const voucherId = `vch_fee_${Date.now()}`;
    const voucherNumber = `RCPT-${settings.receiptPrefix}-${yr}-${String(receipts.length + 1).padStart(3, '0')}`;

    const debitAccountId = depositAcc?.id || 'acc_cash';
    const debitAccountName = depositAcc?.name || (collectForm.paymentMode === 'CASH' ? 'Cash in Hand' : 'Bank Account');
    const debitAccountCode = depositAcc?.code || '1001';
    const creditAccountId = incomeAcc?.id || 'acc_income';
    const creditAccountName = incomeAcc?.name || 'Tuition & Fee Income';
    const creditAccountCode = incomeAcc?.code || '4001';
    const voucherNarration = `Fee Receipt ${receiptNo} — ${collectingDemand.studentName} (${collectingDemand.className} ${collectingDemand.section}, ${collectingDemand.periodLabel}) [${collectForm.paymentMode}${collectForm.referenceNo ? ` Ref:${collectForm.referenceNo}` : ''}]`;
    const voucherPaymentMode: Voucher['paymentMode'] =
      collectForm.paymentMode === 'BANK' ? 'BANK_TRANSFER' : collectForm.paymentMode;

    const newVoucher: Voucher = {
      id: voucherId,
      voucherNumber,
      type: 'RECEIPT',
      date: collectForm.paymentDate || getTodayIso(),
      referenceNo: collectForm.referenceNo.trim() || receiptNo,
      paymentMode: voucherPaymentMode,
      bankAccountId: collectForm.paymentMode === 'CASH' ? undefined : debitAccountId,
      entries: [
        {
          id: `${voucherId}_dr`,
          accountId: debitAccountId,
          accountName: debitAccountName,
          accountCode: debitAccountCode,
          debit: payAmt,
          credit: 0,
          narration: voucherNarration,
        },
        {
          id: `${voucherId}_cr`,
          accountId: creditAccountId,
          accountName: creditAccountName,
          accountCode: creditAccountCode,
          debit: 0,
          credit: payAmt,
          narration: voucherNarration,
        },
      ],
      totalAmount: payAmt,
      narration: voucherNarration,
    };

    const newReceipt: SchoolFeeReceipt = {
      id: `rcpt_${Date.now()}`,
      receiptNo,
      demandId: collectingDemand.id,
      studentId: collectingDemand.studentId,
      studentName: collectingDemand.studentName,
      admissionNo: collectingDemand.admissionNo,
      className: collectingDemand.className,
      section: collectingDemand.section,
      parentName: stu?.parentName || 'Parent / Guardian',
      periodLabel: collectingDemand.periodLabel,
      paymentDate: collectForm.paymentDate || getTodayIso(),
      amount: payAmt,
      paymentMode: collectForm.paymentMode,
      referenceNo: collectForm.referenceNo.trim() || undefined,
      depositAccountId: depositAcc?.id,
      depositAccountName: depositAcc?.name,
      remarks: collectForm.remarks.trim() || undefined,
      linkedVoucherId: voucherId,
    };

    const nextPaid = Math.min(Number(collectingDemand.totalAmount || 0), Number(collectingDemand.paidAmount || 0) + payAmt);
    const nextStatus: SchoolFeeDemand['status'] =
      nextPaid >= Number(collectingDemand.totalAmount || 0) - 0.01 ? 'PAID' : 'PARTIAL';

    const nextDemands = demands.map((d) =>
      d.id === collectingDemand.id ? { ...d, paidAmount: nextPaid, status: nextStatus } : d
    );

    onUpdateData(
      {
        ...data,
        schoolFeeDemands: nextDemands,
        schoolFeeReceipts: [newReceipt, ...receipts],
        vouchers: [newVoucher, ...(data.vouchers || [])],
      },
      `Collected fee ₹${payAmt.toFixed(2)} (${receiptNo}) & synced Receipt Voucher ${voucherNumber}`
    );

    setCollectingDemand(null);
    setPreviewReceipt(newReceipt);
    showNotice(
      isHindi
        ? `फीस रसीद ${receiptNo} बनी और अकाउंट्स Receipt Voucher सिंक हो गया!`
        : `Fee Receipt ${receiptNo} created & synced with Receipt Voucher ${voucherNumber}!`
    );
  };

  // Certificate Generator (Bonafide & TC)
  const handleIssueCertificate = (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === certStudentId);
    if (!stu) {
      showNotice(isHindi ? 'कृपया छात्र चुनें।' : 'Please select a student.', 'err');
      return;
    }
    const yr = new Date().getFullYear();
    const sameTypeCount = certificates.filter((c) => c.type === certType).length;
    const prefix = certType === 'BONAFIDE' ? settings.bonafidePrefix : settings.tcPrefix;
    const certificateNo = `${prefix}/${yr}/${String(sameTypeCount + 1).padStart(3, '0')}`;
    const issueDate = getTodayIso();

    const newCert: SchoolCertificate = {
      id: `cert_${Date.now()}`,
      certificateNo,
      type: certType,
      studentId: stu.id,
      studentName: stu.studentName,
      parentName: stu.parentName,
      motherName: stu.motherName,
      admissionNo: stu.admissionNo,
      className: stu.className,
      section: stu.section,
      dob: stu.dob,
      academicSession: settings.academicSession,
      issueDate,
      ...(certType === 'BONAFIDE'
        ? { purpose: certPurpose.trim() || 'Official Verification' }
        : {
            conduct: certConduct.trim() || 'Good',
            reasonForLeaving: certReason.trim() || 'Higher Studies',
            lastAttendanceDate: certLastDate || issueDate,
            isPromoted: certPromoted,
          }),
    };

    const nextStudents =
      certType === 'TC'
        ? students.map((s) =>
            s.id === stu.id ? { ...s, status: 'TC_ISSUED' as const, tcIssuedDate: issueDate, tcNumber: certificateNo } : s
          )
        : students;

    onUpdateData(
      {
        ...data,
        schoolStudents: nextStudents,
        schoolCertificates: [newCert, ...certificates],
      },
      `Issued ${certType} Certificate ${certificateNo} for ${stu.studentName}`
    );

    setPreviewCert(newCert);
    showNotice(
      isHindi
        ? `${certType === 'BONAFIDE' ? 'बोनाफाइड' : 'TC'} प्रमाणपत्र ${certificateNo} जारी किया गया।`
        : `${certType === 'BONAFIDE' ? 'Bonafide' : 'Transfer'} Certificate ${certificateNo} issued.`
    );
  };

  // Filtered lists
  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students.filter((s) => {
      if (filterClassId !== 'ALL' && s.classId !== filterClassId) return false;
      if (!q) return true;
      return (
        s.studentName.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        s.parentName.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
      );
    });
  }, [students, searchTerm, filterClassId]);

  const defaultersList = useMemo(() => {
    const map = new Map<
      string,
      {
        studentId: string;
        studentName: string;
        admissionNo: string;
        className: string;
        section: string;
        phone: string;
        periods: string[];
        totalDue: number;
      }
    >();
    demands.forEach((d) => {
      const due = Math.max(0, Number(d.totalAmount || 0) - Number(d.paidAmount || 0));
      if (due <= 0.01) return;
      if (filterClassId !== 'ALL' && d.classId !== filterClassId) return;
      const existing = map.get(d.studentId);
      if (existing) {
        existing.periods.push(d.periodLabel);
        existing.totalDue += due;
      } else {
        map.set(d.studentId, {
          studentId: d.studentId,
          studentName: d.studentName,
          admissionNo: d.admissionNo,
          className: d.className,
          section: d.section,
          phone: d.parentPhone,
          periods: [d.periodLabel],
          totalDue: due,
        });
      }
    });
    const q = searchTerm.trim().toLowerCase();
    return Array.from(map.values())
      .filter((r) => !q || r.studentName.toLowerCase().includes(q) || r.admissionNo.toLowerCase().includes(q) || r.phone.includes(q))
      .sort((a, b) => b.totalDue - a.totalDue);
  }, [demands, filterClassId, searchTerm]);

  const navTabs: Array<{ id: SchoolTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: isHindi ? 'डैशबोर्ड' : 'Overview', icon: <GraduationCap className="w-3.5 h-3.5" /> },
    { id: 'classes', label: isHindi ? 'कक्षा / सेक्शन' : 'Classes & Fees', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'students', label: isHindi ? 'छात्र रजिस्ट्री' : 'Students', icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'fees', label: isHindi ? 'फीस व रसीद' : 'Fees & Receipts', icon: <Receipt className="w-3.5 h-3.5" /> },
    { id: 'defaulters', label: isHindi ? 'बकाया व WhatsApp' : 'Defaulters', icon: <MessageCircle className="w-3.5 h-3.5" /> },
    { id: 'certificates', label: isHindi ? 'बोनाफाइड / TC' : 'Bonafide & TC', icon: <FileCheck2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="p-3 sm:p-4 md:p-5 space-y-4 max-w-7xl mx-auto w-full">
      {/* Header Banner */}
      <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 sm:p-5 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white flex items-center justify-center shrink-0 shadow-lg">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-[var(--text-primary)]">
                {isHindi ? 'स्कूल, कॉलेज एवं कोचिंग ERP' : 'School, College & Coaching ERP'}
              </h2>
              <span className="hv-pill-indigo border text-[10px] font-bold px-2 py-0.5 rounded-full">
                {isHindi ? 'सत्र' : 'Session'} {settings.academicSession}
              </span>
              {data.company.isDemoCompany && (
                <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-md">
                  [DEMO]
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {settings.instituteName}
              {settings.affiliationBoard ? ` · ${settings.affiliationBoard}` : ''} ·{' '}
              {isHindi
                ? 'डुअल-कॉपी रसीद सीधे Receipt Voucher से सिंक होती है'
                : 'Dual-copy fee receipts sync directly with Accounting Receipt Vouchers'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setSettingsForm(settings);
            setShowSettings(true);
          }}
          className="px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-xs font-bold text-[var(--text-primary)] cursor-pointer shrink-0"
        >
          {isHindi ? 'संस्थान सेटिंग्स' : 'Institute Settings'}
        </button>
      </div>

      {toast && (
        <div
          className={`border rounded-xl px-4 py-2.5 text-xs font-bold flex items-center gap-2 ${
            toast.type === 'err' ? 'hv-pill-rose' : 'hv-pill-emerald'
          }`}
        >
          {toast.type === 'err' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Module Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl p-1.5">
        {navTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              activeTab === t.id
                ? 'bg-indigo-600 text-white hv-keep-white shadow-md'
                : 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3.5">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">{isHindi ? 'सक्रिय छात्र' : 'Active Students'}</div>
          <div className="text-xl font-black text-[var(--text-primary)] mt-1">{stats.activeStudents}</div>
        </div>
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3.5">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">{isHindi ? 'कक्षा / बैच' : 'Classes / Batches'}</div>
          <div className="text-xl font-black text-indigo-500 mt-1">{stats.totalClasses}</div>
        </div>
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3.5">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">{isHindi ? 'कुल फीस डिमांड' : 'Fee Demanded'}</div>
          <div className="text-lg font-black text-[var(--text-primary)] mt-1">{formatCurrency(stats.totalDemanded, data.company.currency)}</div>
        </div>
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3.5">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">{isHindi ? 'वसूली गई फीस' : 'Fee Collected'}</div>
          <div className="text-lg font-black text-emerald-500 mt-1">{formatCurrency(stats.totalCollected, data.company.currency)}</div>
        </div>
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-3.5 col-span-2 lg:col-span-1">
          <div className="text-[11px] font-semibold text-[var(--text-muted)]">
            {isHindi ? 'बकाया फीस' : 'Pending Dues'} ({stats.defaulterCount})
          </div>
          <div className="text-lg font-black text-rose-500 mt-1">{formatCurrency(stats.pendingDues, data.company.currency)}</div>
        </div>
      </div>

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            {
              tab: 'classes' as SchoolTab,
              title: isHindi ? 'कक्षा व फीस संरचना' : 'Class / Section Master',
              desc: isHindi ? 'ट्यूशन, एडमिशन, परीक्षा व ट्रांसपोर्ट फीस तय करें।' : 'Configure classes, sections, batches, and monthly/annual fee heads.',
              action: isHindi ? 'कक्षाएँ देखें' : 'Manage Classes',
            },
            {
              tab: 'students' as SchoolTab,
              title: isHindi ? 'छात्र प्रवेश रजिस्ट्री' : 'Student Admission Registry',
              desc: isHindi ? 'प्रवेश संख्या, अभिभावक, मोबाइल, छात्रवृत्ति व ट्रांसपोर्ट।' : 'Track admission numbers, guardians, WhatsApp contacts, and scholarships.',
              action: isHindi ? 'छात्र जोड़ें / देखें' : 'Open Registry',
            },
            {
              tab: 'fees' as SchoolTab,
              title: isHindi ? 'ऑटो फीस डिमांड व डुअल रसीद' : 'Auto Fee Demand & Dual Receipt',
              desc: isHindi ? '1-क्लिक बिलिंग व Receipt Voucher सिंक।' : 'Generate batch fee demands and print Office + Parent copy receipts.',
              action: isHindi ? 'फीस संग्रह खोलें' : 'Collect Fees',
            },
            {
              tab: 'defaulters' as SchoolTab,
              title: isHindi ? 'बकाया सूची व WhatsApp रिमाइंडर' : 'Defaulters & WhatsApp Reminders',
              desc: isHindi ? 'बकाया अभिभावकों को एक क्लिक में WhatsApp संदेश भेजें।' : 'Send instant polite bilingual fee reminders directly on WhatsApp.',
              action: isHindi ? 'बकाया सूची देखें' : 'View Defaulters',
            },
            {
              tab: 'certificates' as SchoolTab,
              title: isHindi ? 'बोनाफाइड व TC जनरेटर' : 'Bonafide & TC Generator',
              desc: isHindi ? 'A4 प्रिंटेबल प्रमाणपत्र जारी करें।' : 'Issue numbered official Bonafide and Transfer Certificates (TC).',
              action: isHindi ? 'प्रमाणपत्र जारी करें' : 'Issue Certificate',
            },
          ].map((card) => (
            <div
              key={card.tab}
              className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <h4 className="font-black text-sm text-[var(--text-primary)]">{card.title}</h4>
                <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">{card.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab(card.tab)}
                className="self-start px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold cursor-pointer"
              >
                {card.action} →
              </button>
            </div>
          ))}
        </div>
      )}

      {/* CLASSES & FEE STRUCTURE */}
      {activeTab === 'classes' && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-black text-sm text-[var(--text-primary)]">
              {isHindi ? 'कक्षा / सेक्शन / बैच मास्टर' : 'Class / Section / Batch Master'}
            </h3>
            {permissions.canCreateEditMasters && (
              <button
                type="button"
                onClick={openNewClass}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isHindi ? 'नई कक्षा जोड़ें' : 'Add Class / Section'}</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)] text-left">
                  <th className="py-2.5 px-2">{isHindi ? 'कक्षा / बैच' : 'Class / Batch'}</th>
                  <th className="py-2.5 px-2">{isHindi ? 'सेक्शन' : 'Section'}</th>
                  <th className="py-2.5 px-2 text-right">{isHindi ? 'मासिक ट्यूशन' : 'Tuition / Mo'}</th>
                  <th className="py-2.5 px-2 text-right">{isHindi ? 'एडमिशन' : 'Admission'}</th>
                  <th className="py-2.5 px-2 text-right">{isHindi ? 'परीक्षा' : 'Exam Fee'}</th>
                  <th className="py-2.5 px-2 text-right">{isHindi ? 'ट्रांसपोर्ट' : 'Transport'}</th>
                  <th className="py-2.5 px-2 text-center">{isHindi ? 'छात्र' : 'Students'}</th>
                  <th className="py-2.5 px-2 text-right">{isHindi ? 'कार्य' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {classes.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-[var(--text-muted)]">
                      {isHindi ? 'अभी कोई कक्षा नहीं बनी है। ऊपर "नई कक्षा जोड़ें" दबाएँ।' : 'No classes configured yet. Click "Add Class / Section" to start.'}
                    </td>
                  </tr>
                ) : (
                  classes.map((cls) => (
                    <tr key={cls.id} className="border-b border-[var(--border-primary)]/60 hover:bg-[var(--hover-surface)]">
                      <td className="py-2.5 px-2 font-bold text-[var(--text-primary)]">
                        {cls.className}
                        {cls.classTeacher && <div className="text-[10px] text-[var(--text-muted)] font-normal">{cls.classTeacher}</div>}
                      </td>
                      <td className="py-2.5 px-2">{cls.section}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(cls.monthlyTuitionFee, data.company.currency)}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(cls.admissionFee, data.company.currency)}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(cls.examFee, data.company.currency)}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{formatCurrency(cls.transportFee || 0, data.company.currency)}</td>
                      <td className="py-2.5 px-2 text-center font-bold">
                        {students.filter((s) => s.classId === cls.id && s.status === 'ACTIVE').length}
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditClass(cls)}
                          className="p-1.5 rounded-lg hover:bg-indigo-500/15 text-indigo-500 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {permissions.canDeleteRecords && (
                          <button
                            type="button"
                            onClick={() => handleDeleteClass(cls)}
                            className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-500 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* STUDENTS */}
      {activeTab === 'students' && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={isHindi ? 'नाम / प्रवेश नं / मोबाइल खोजें...' : 'Search name, adm no, phone...'}
                  className="w-full hv-input border rounded-xl pl-8 pr-3 py-2 text-xs"
                />
              </div>
              <select
                value={filterClassId}
                onChange={(e) => setFilterClassId(e.target.value)}
                className="hv-input border rounded-xl px-3 py-2 text-xs font-semibold"
              >
                <option value="ALL">{isHindi ? 'सभी कक्षाएँ' : 'All Classes'}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.className} ({c.section})
                  </option>
                ))}
              </select>
            </div>
            {permissions.canCreateEditMasters && (
              <button
                type="button"
                onClick={openNewStudent}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{isHindi ? 'नया छात्र प्रवेश' : 'New Admission'}</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)] text-left">
                  <th className="py-2.5 px-2">{isHindi ? 'प्रवेश नं' : 'Adm. No'}</th>
                  <th className="py-2.5 px-2">{isHindi ? 'छात्र का नाम' : 'Student Name'}</th>
                  <th className="py-2.5 px-2">{isHindi ? 'कक्षा' : 'Class'}</th>
                  <th className="py-2.5 px-2">{isHindi ? 'अभिभावक' : 'Parent / Guardian'}</th>
                  <th className="py-2.5 px-2">{isHindi ? 'मोबाइल' : 'Mobile'}</th>
                  <th className="py-2.5 px-2">{isHindi ? 'स्थिति' : 'Status'}</th>
                  <th className="py-2.5 px-2 text-right">{isHindi ? 'कार्य' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-[var(--text-muted)]">
                      {isHindi ? 'कोई छात्र रिकॉर्ड नहीं मिला।' : 'No students found.'}
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => (
                    <tr key={s.id} className="border-b border-[var(--border-primary)]/60 hover:bg-[var(--hover-surface)]">
                      <td className="py-2.5 px-2 font-mono font-bold text-indigo-500">{s.admissionNo}</td>
                      <td className="py-2.5 px-2 font-bold text-[var(--text-primary)]">
                        {s.studentName}
                        <div className="text-[10px] font-normal text-[var(--text-muted)]">
                          Roll #{s.rollNo}
                          {s.transportOpted ? ' · 🚌 Transport' : ''}
                          {s.scholarshipDiscount ? ` · Scholarship ₹${s.scholarshipDiscount}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        {s.className} ({s.section})
                      </td>
                      <td className="py-2.5 px-2">{s.parentName}</td>
                      <td className="py-2.5 px-2 font-mono">{s.phone || '-'}</td>
                      <td className="py-2.5 px-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            s.status === 'ACTIVE'
                              ? 'hv-pill-emerald'
                              : s.status === 'TC_ISSUED'
                                ? 'hv-pill-rose'
                                : 'hv-pill-amber'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditStudent(s)}
                          className="p-1.5 rounded-lg hover:bg-indigo-500/15 text-indigo-500 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FEES & RECEIPTS */}
      {activeTab === 'fees' && (
        <div className="space-y-4">
          {/* Auto Fee Demand Generator */}
          <div className="hv-surface border border-indigo-500/35 rounded-2xl p-4 space-y-3">
            <h3 className="font-black text-sm text-[var(--text-primary)] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>{isHindi ? 'ऑटो फीस डिमांड जनरेटर (1-क्लिक बिलिंग)' : 'Auto Fee Demand Generator (1-Click Batch Billing)'}</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'माह / अवधि' : 'Fee Period / Month'}
                </label>
                <input
                  value={demandPeriod}
                  onChange={(e) => setDemandPeriod(e.target.value)}
                  placeholder="e.g. January 2027"
                  className="w-full hv-input border rounded-xl p-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'कक्षा चुनें' : 'Target Class'}
                </label>
                <select
                  value={demandClassId}
                  onChange={(e) => setDemandClassId(e.target.value)}
                  className="w-full hv-input border rounded-xl p-2 font-semibold"
                >
                  <option value="ALL">{isHindi ? 'सभी सक्रिय कक्षाएँ' : 'All Active Classes'}</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.className} ({c.section})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'देय तिथि (Due Date)' : 'Due Date'}
                </label>
                <input
                  type="date"
                  value={demandDueDate}
                  onChange={(e) => setDemandDueDate(e.target.value)}
                  className="w-full hv-input border rounded-xl p-2"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={handleGenerateFeeDemands}
                  className="w-full px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-black cursor-pointer"
                >
                  {isHindi ? 'डिमांड जनरेट करें' : 'Generate Fee Demands'}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-[11px] font-semibold text-[var(--text-secondary)]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={includeTransportFee} onChange={(e) => setIncludeTransportFee(e.target.checked)} className="accent-indigo-600" />
                <span>{isHindi ? 'ट्रांसपोर्ट फीस जोड़ें (यदि लागू हो)' : 'Include Transport Fee (if opted)'}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={includeExamFee} onChange={(e) => setIncludeExamFee(e.target.checked)} className="accent-indigo-600" />
                <span>{isHindi ? 'परीक्षा फीस जोड़ें' : 'Include Exam Fee'}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={includeAdmissionFee} onChange={(e) => setIncludeAdmissionFee(e.target.checked)} className="accent-indigo-600" />
                <span>{isHindi ? 'एडमिशन फीस जोड़ें' : 'Include Admission Fee'}</span>
              </label>
            </div>
          </div>

          {/* Fee Demands Table */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 space-y-3">
            <h3 className="font-black text-sm text-[var(--text-primary)]">
              {isHindi ? 'फीस डिमांड रजिस्टर' : 'Fee Demands Register'} ({demands.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)] text-left">
                    <th className="py-2 px-2">No.</th>
                    <th className="py-2 px-2">{isHindi ? 'छात्र' : 'Student'}</th>
                    <th className="py-2 px-2">{isHindi ? 'अवधि' : 'Period'}</th>
                    <th className="py-2 px-2 text-right">{isHindi ? 'कुल' : 'Total'}</th>
                    <th className="py-2 px-2 text-right">{isHindi ? 'प्राप्त' : 'Paid'}</th>
                    <th className="py-2 px-2 text-right">{isHindi ? 'बकाया' : 'Balance'}</th>
                    <th className="py-2 px-2">{isHindi ? 'स्थिति' : 'Status'}</th>
                    <th className="py-2 px-2 text-right">{isHindi ? 'कार्य' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody>
                  {demands.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-6 text-[var(--text-muted)]">
                        {isHindi ? 'अभी कोई फीस डिमांड नहीं है।' : 'No fee demands generated yet.'}
                      </td>
                    </tr>
                  ) : (
                    demands.map((d) => {
                      const due = Math.max(0, Number(d.totalAmount || 0) - Number(d.paidAmount || 0));
                      return (
                        <tr key={d.id} className="border-b border-[var(--border-primary)]/60">
                          <td className="py-2 px-2 font-mono">{d.demandNo}</td>
                          <td className="py-2 px-2 font-bold text-[var(--text-primary)]">
                            {d.studentName}
                            <div className="text-[10px] font-normal text-[var(--text-muted)]">
                              {d.className} ({d.section})
                            </div>
                          </td>
                          <td className="py-2 px-2">{d.periodLabel}</td>
                          <td className="py-2 px-2 text-right font-mono">{formatCurrency(d.totalAmount, data.company.currency)}</td>
                          <td className="py-2 px-2 text-right font-mono text-emerald-500">{formatCurrency(d.paidAmount, data.company.currency)}</td>
                          <td className="py-2 px-2 text-right font-mono text-rose-500 font-bold">{formatCurrency(due, data.company.currency)}</td>
                          <td className="py-2 px-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                d.status === 'PAID'
                                  ? 'hv-pill-emerald'
                                  : d.status === 'PARTIAL'
                                    ? 'hv-pill-amber'
                                    : 'hv-pill-rose'
                              }`}
                            >
                              {d.status}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">
                            {due > 0.01 && (
                              <button
                                type="button"
                                onClick={() => openCollectModal(d)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-[11px] font-bold cursor-pointer"
                              >
                                <IndianRupee className="w-3 h-3 inline mr-0.5" />
                                {isHindi ? 'फीस लें' : 'Collect'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Dual-Copy Receipts History */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 space-y-3">
            <h3 className="font-black text-sm text-[var(--text-primary)]">
              {isHindi ? 'जारी डुअल-कॉपी फीस रसीदें' : 'Issued Dual-Copy Fee Receipts'} ({receipts.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)] text-left">
                    <th className="py-2 px-2">{isHindi ? 'रसीद नं' : 'Receipt No'}</th>
                    <th className="py-2 px-2">{isHindi ? 'तारीख' : 'Date'}</th>
                    <th className="py-2 px-2">{isHindi ? 'छात्र' : 'Student'}</th>
                    <th className="py-2 px-2">{isHindi ? 'अवधि' : 'Period'}</th>
                    <th className="py-2 px-2">{isHindi ? 'माध्यम' : 'Mode'}</th>
                    <th className="py-2 px-2 text-right">{isHindi ? 'राशि' : 'Amount'}</th>
                    <th className="py-2 px-2 text-right">{isHindi ? 'प्रिंट' : 'Print'}</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-6 text-[var(--text-muted)]">
                        {isHindi ? 'अभी कोई रसीद जारी नहीं हुई।' : 'No fee receipts recorded yet.'}
                      </td>
                    </tr>
                  ) : (
                    receipts.map((r) => (
                      <tr key={r.id} className="border-b border-[var(--border-primary)]/60">
                        <td className="py-2 px-2 font-mono font-bold text-indigo-500">{r.receiptNo}</td>
                        <td className="py-2 px-2 font-mono">{r.paymentDate}</td>
                        <td className="py-2 px-2 font-bold text-[var(--text-primary)]">
                          {r.studentName}
                          <div className="text-[10px] font-normal text-[var(--text-muted)]">
                            {r.className} ({r.section})
                          </div>
                        </td>
                        <td className="py-2 px-2">{r.periodLabel}</td>
                        <td className="py-2 px-2">{r.paymentMode}</td>
                        <td className="py-2 px-2 text-right font-mono font-bold text-emerald-500">
                          {formatCurrency(r.amount, data.company.currency)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => setPreviewReceipt(r)}
                            className="px-2.5 py-1 rounded-lg border border-indigo-500/40 hv-pill-indigo text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>{isHindi ? 'डुअल प्रिंट' : 'Dual Copy'}</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DEFAULTERS + 1-CLICK WHATSAPP */}
      {activeTab === 'defaulters' && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-black text-sm text-[var(--text-primary)]">
                {isHindi ? 'बकाया फीस सूची (1-क्लिक WhatsApp रिमाइंडर)' : 'Pending Fee Defaulters (1-Click WhatsApp Reminder)'}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi
                  ? `${defaultersList.length} छात्रों की फीस बकाया है।`
                  : `${defaultersList.length} student(s) currently have pending fees.`}
              </p>
            </div>
            <select
              value={filterClassId}
              onChange={(e) => setFilterClassId(e.target.value)}
              className="hv-input border rounded-xl px-3 py-2 text-xs font-semibold"
            >
              <option value="ALL">{isHindi ? 'सभी कक्षाएँ' : 'All Classes'}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.className} ({c.section})
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)] text-left">
                  <th className="py-2.5 px-2">{isHindi ? 'छात्र' : 'Student'}</th>
                  <th className="py-2.5 px-2">{isHindi ? 'कक्षा' : 'Class'}</th>
                  <th className="py-2.5 px-2">{isHindi ? 'बकाया माह' : 'Pending Period(s)'}</th>
                  <th className="py-2.5 px-2">{isHindi ? 'मोबाइल' : 'Parent Mobile'}</th>
                  <th className="py-2.5 px-2 text-right">{isHindi ? 'कुल बकाया' : 'Total Due'}</th>
                  <th className="py-2.5 px-2 text-right">{isHindi ? 'रिमाइंडर' : 'WhatsApp'}</th>
                </tr>
              </thead>
              <tbody>
                {defaultersList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-emerald-500 font-bold">
                      {isHindi ? '🎉 किसी भी छात्र पर कोई फीस बकाया नहीं है!' : 'All fees are cleared — zero defaulters!'}
                    </td>
                  </tr>
                ) : (
                  defaultersList.map((row) => {
                    const msg = isHindi
                      ? `नमस्ते अभिभावक जी,\n${settings.instituteName} की ओर से विनम्र स्मरण: ${row.studentName} (${row.className} ${row.section}, Adm: ${row.admissionNo}) की फीस (${row.periods.join(', ')}) हेतु ₹${row.totalDue.toFixed(2)} बकाया है। कृपया शीघ्र भुगतान करें। धन्यवाद।`
                      : `Dear Parent,\nGentle reminder from ${settings.instituteName}: Fee of Rs. ${row.totalDue.toFixed(2)} is pending for ${row.studentName} (${row.className} ${row.section}, Adm: ${row.admissionNo}) for ${row.periods.join(', ')}. Kindly clear at the earliest. Thank you.`;
                    const waUrl = buildWhatsAppLink(row.phone, msg);
                    return (
                      <tr key={row.studentId} className="border-b border-[var(--border-primary)]/60">
                        <td className="py-2.5 px-2 font-bold text-[var(--text-primary)]">
                          {row.studentName}
                          <div className="text-[10px] font-mono text-[var(--text-muted)]">{row.admissionNo}</div>
                        </td>
                        <td className="py-2.5 px-2">
                          {row.className} ({row.section})
                        </td>
                        <td className="py-2.5 px-2">{row.periods.join(', ')}</td>
                        <td className="py-2.5 px-2 font-mono">{row.phone || '-'}</td>
                        <td className="py-2.5 px-2 text-right font-mono font-black text-rose-500">
                          {formatCurrency(row.totalDue, data.company.currency)}
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          {waUrl ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-[11px] font-bold"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>{isHindi ? 'WhatsApp भेजें' : 'Send Reminder'}</span>
                            </a>
                          ) : (
                            <span className="text-[10px] text-[var(--text-muted)]">No valid phone</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BONAFIDE & TC GENERATOR */}
      {activeTab === 'certificates' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <form
            onSubmit={handleIssueCertificate}
            className="lg:col-span-2 hv-surface border border-[var(--border-primary)] rounded-2xl p-4 space-y-3 text-xs h-fit"
          >
            <h3 className="font-black text-sm text-[var(--text-primary)] flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500" />
              <span>{isHindi ? 'बोनाफाइड / TC जारी करें' : 'Issue Bonafide / TC'}</span>
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCertType('BONAFIDE')}
                className={`py-2 rounded-xl border font-bold cursor-pointer ${
                  certType === 'BONAFIDE' ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500' : 'hv-input'
                }`}
              >
                {isHindi ? 'बोनाफाइड' : 'Bonafide'}
              </button>
              <button
                type="button"
                onClick={() => setCertType('TC')}
                className={`py-2 rounded-xl border font-bold cursor-pointer ${
                  certType === 'TC' ? 'bg-rose-600 text-white hv-keep-white border-rose-500' : 'hv-input'
                }`}
              >
                {isHindi ? 'ट्रांसफर (TC)' : 'Transfer (TC)'}
              </button>
            </div>
            <div>
              <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                {isHindi ? 'छात्र चुनें *' : 'Select Student *'}
              </label>
              <select
                value={certStudentId}
                onChange={(e) => setCertStudentId(e.target.value)}
                className="w-full hv-input border rounded-xl p-2 font-semibold"
                required
              >
                <option value="">{isHindi ? '-- छात्र चुनें --' : '-- Choose Student --'}</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.studentName} ({s.admissionNo} · {s.className})
                  </option>
                ))}
              </select>
            </div>
            {certType === 'BONAFIDE' ? (
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'उद्देश्य (Purpose)' : 'Purpose'}
                </label>
                <input
                  value={certPurpose}
                  onChange={(e) => setCertPurpose(e.target.value)}
                  className="w-full hv-input border rounded-xl p-2"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'आचरण (Conduct)' : 'Conduct & Character'}
                  </label>
                  <input value={certConduct} onChange={(e) => setCertConduct(e.target.value)} className="w-full hv-input border rounded-xl p-2" />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'छोड़ने का कारण' : 'Reason for Leaving'}
                  </label>
                  <input value={certReason} onChange={(e) => setCertReason(e.target.value)} className="w-full hv-input border rounded-xl p-2" />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'अंतिम उपस्थिति तिथि' : 'Last Date of Attendance'}
                  </label>
                  <input type="date" value={certLastDate} onChange={(e) => setCertLastDate(e.target.value)} className="w-full hv-input border rounded-xl p-2" />
                </div>
                <label className="flex items-center gap-2 cursor-pointer font-semibold">
                  <input type="checkbox" checked={certPromoted} onChange={(e) => setCertPromoted(e.target.checked)} className="accent-indigo-600" />
                  <span>{isHindi ? 'अगली कक्षा में उत्तीर्ण (Promoted)' : 'Qualified for Promotion'}</span>
                </label>
              </>
            )}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-black cursor-pointer"
            >
              {certType === 'BONAFIDE'
                ? isHindi ? 'बोनाफाइड जारी व प्रिंट करें' : 'Issue & Print Bonafide'
                : isHindi ? 'TC जारी व प्रिंट करें' : 'Issue & Print Transfer Certificate'}
            </button>
          </form>

          <div className="lg:col-span-3 hv-surface border border-[var(--border-primary)] rounded-2xl p-4 space-y-3">
            <h3 className="font-black text-sm text-[var(--text-primary)]">
              {isHindi ? 'जारी प्रमाणपत्र इतिहास' : 'Issued Certificates History'} ({certificates.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-primary)] text-[var(--text-muted)] text-left">
                    <th className="py-2 px-2">No.</th>
                    <th className="py-2 px-2">Type</th>
                    <th className="py-2 px-2">{isHindi ? 'छात्र' : 'Student'}</th>
                    <th className="py-2 px-2">{isHindi ? 'तारीख' : 'Issue Date'}</th>
                    <th className="py-2 px-2 text-right">{isHindi ? 'प्रिंट' : 'Print'}</th>
                  </tr>
                </thead>
                <tbody>
                  {certificates.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-6 text-[var(--text-muted)]">
                        {isHindi ? 'अभी कोई प्रमाणपत्र जारी नहीं हुआ।' : 'No certificates issued yet.'}
                      </td>
                    </tr>
                  ) : (
                    certificates.map((c) => (
                      <tr key={c.id} className="border-b border-[var(--border-primary)]/60">
                        <td className="py-2 px-2 font-mono font-bold text-indigo-500">{c.certificateNo}</td>
                        <td className="py-2 px-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${c.type === 'TC' ? 'hv-pill-rose' : 'hv-pill-emerald'}`}>
                            {c.type}
                          </span>
                        </td>
                        <td className="py-2 px-2 font-bold text-[var(--text-primary)]">{c.studentName}</td>
                        <td className="py-2 px-2 font-mono">{c.issueDate}</td>
                        <td className="py-2 px-2 text-right">
                          <button
                            type="button"
                            onClick={() => setPreviewCert(c)}
                            className="px-2.5 py-1 rounded-lg border hv-pill-indigo text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>{isHindi ? 'प्रिंट' : 'View / Print'}</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Add/Edit Class */}
      {showClassForm && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveClass}
            className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 w-full max-w-md space-y-3 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-2">
              <h4 className="font-black text-sm text-[var(--text-primary)]">
                {editingClassId ? (isHindi ? 'कक्षा संपादित करें' : 'Edit Class') : (isHindi ? 'नई कक्षा जोड़ें' : 'Add Class / Section')}
              </h4>
              <button type="button" onClick={() => setShowClassForm(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'कक्षा / बैच नाम *' : 'Class / Batch Name *'}</label>
                <input value={classForm.className} onChange={(e) => setClassForm({ ...classForm, className: e.target.value })} placeholder="Class 10" className="w-full hv-input border rounded-xl p-2" required />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'सेक्शन' : 'Section'}</label>
                <input value={classForm.section} onChange={(e) => setClassForm({ ...classForm, section: e.target.value })} placeholder="A" className="w-full hv-input border rounded-xl p-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'मासिक ट्यूशन फीस (₹)' : 'Monthly Tuition (₹)'}</label>
                <input type="number" min="0" value={classForm.monthlyTuitionFee} onChange={(e) => setClassForm({ ...classForm, monthlyTuitionFee: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'एडमिशन फीस (₹)' : 'Admission Fee (₹)'}</label>
                <input type="number" min="0" value={classForm.admissionFee} onChange={(e) => setClassForm({ ...classForm, admissionFee: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'परीक्षा फीस (₹)' : 'Exam Fee (₹)'}</label>
                <input type="number" min="0" value={classForm.examFee} onChange={(e) => setClassForm({ ...classForm, examFee: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'ट्रांसपोर्ट फीस (₹)' : 'Transport Fee (₹)'}</label>
                <input type="number" min="0" value={classForm.transportFee} onChange={(e) => setClassForm({ ...classForm, transportFee: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-mono" />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">{isHindi ? 'क्लास टीचर / फैकल्टी' : 'Class Teacher / Faculty'}</label>
              <input value={classForm.classTeacher} onChange={(e) => setClassForm({ ...classForm, classTeacher: e.target.value })} className="w-full hv-input border rounded-xl p-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowClassForm(false)} className="px-4 py-2 rounded-xl border hv-input cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white hv-keep-white font-bold cursor-pointer">Save Class</button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Add/Edit Student */}
      {showStudentForm && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveStudent}
            className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 w-full max-w-lg space-y-3 text-xs shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-2">
              <h4 className="font-black text-sm text-[var(--text-primary)]">
                {editingStudentId ? (isHindi ? 'छात्र विवरण संपादित करें' : 'Edit Student') : (isHindi ? 'नया छात्र प्रवेश' : 'New Student Admission')}
              </h4>
              <button type="button" onClick={() => setShowStudentForm(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'छात्र का नाम *' : 'Student Name *'}</label>
                <input value={studentForm.studentName} onChange={(e) => setStudentForm({ ...studentForm, studentName: e.target.value })} className="w-full hv-input border rounded-xl p-2" required />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'कक्षा / बैच *' : 'Class / Section *'}</label>
                <select value={studentForm.classId} onChange={(e) => setStudentForm({ ...studentForm, classId: e.target.value })} className="w-full hv-input border rounded-xl p-2" required>
                  <option value="">-- Select Class --</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.className} ({c.section})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'प्रवेश संख्या' : 'Admission No'}</label>
                <input value={studentForm.admissionNo} onChange={(e) => setStudentForm({ ...studentForm, admissionNo: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'रोल नंबर' : 'Roll No'}</label>
                <input value={studentForm.rollNo} onChange={(e) => setStudentForm({ ...studentForm, rollNo: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'पिता / अभिभावक नाम *' : 'Father / Guardian Name *'}</label>
                <input value={studentForm.parentName} onChange={(e) => setStudentForm({ ...studentForm, parentName: e.target.value })} className="w-full hv-input border rounded-xl p-2" required />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'माता का नाम' : 'Mother Name'}</label>
                <input value={studentForm.motherName} onChange={(e) => setStudentForm({ ...studentForm, motherName: e.target.value })} className="w-full hv-input border rounded-xl p-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'मोबाइल / WhatsApp' : 'Mobile / WhatsApp'}</label>
                <input value={studentForm.phone} onChange={(e) => setStudentForm({ ...studentForm, phone: e.target.value, whatsapp: e.target.value })} placeholder="9876543210" className="w-full hv-input border rounded-xl p-2 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'जन्म तिथि (DOB)' : 'Date of Birth'}</label>
                <input type="date" value={studentForm.dob} onChange={(e) => setStudentForm({ ...studentForm, dob: e.target.value })} className="w-full hv-input border rounded-xl p-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'छात्रवृत्ति छूट (₹)' : 'Scholarship Discount (₹)'}</label>
                <input type="number" min="0" value={studentForm.scholarshipDiscount} onChange={(e) => setStudentForm({ ...studentForm, scholarshipDiscount: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-mono" />
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 p-2 rounded-xl border hv-input w-full cursor-pointer font-semibold">
                  <input type="checkbox" checked={studentForm.transportOpted} onChange={(e) => setStudentForm({ ...studentForm, transportOpted: e.target.checked })} className="accent-indigo-600" />
                  <span>{isHindi ? 'बस / ट्रांसपोर्ट सुविधा' : 'Transport Opted'}</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowStudentForm(false)} className="px-4 py-2 rounded-xl border hv-input cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white hv-keep-white font-bold cursor-pointer">Save Student</button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Collect Fee */}
      {collectingDemand && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmFeeCollection}
            className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 w-full max-w-md space-y-3 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-2">
              <h4 className="font-black text-sm text-[var(--text-primary)]">
                {isHindi ? 'फीस संग्रह व रसीद' : 'Collect Fee & Generate Receipt'}
              </h4>
              <button type="button" onClick={() => setCollectingDemand(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-3 rounded-xl hv-pill-indigo border">
              <div className="font-black">{collectingDemand.studentName}</div>
              <div className="text-[11px]">{collectingDemand.className} ({collectingDemand.section}) · {collectingDemand.periodLabel}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'प्राप्त राशि (₹) *' : 'Amount Received (₹) *'}</label>
                <input type="number" step="0.01" min="1" value={collectForm.amount} onChange={(e) => setCollectForm({ ...collectForm, amount: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-mono font-bold" required />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'तारीख' : 'Payment Date'}</label>
                <input type="date" value={collectForm.paymentDate} onChange={(e) => setCollectForm({ ...collectForm, paymentDate: e.target.value })} className="w-full hv-input border rounded-xl p-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'भुगतान माध्यम' : 'Payment Mode'}</label>
                <select value={collectForm.paymentMode} onChange={(e) => setCollectForm({ ...collectForm, paymentMode: e.target.value as SchoolFeeReceipt['paymentMode'] })} className="w-full hv-input border rounded-xl p-2 font-semibold">
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="BANK">Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'रिफरेंस / UTR' : 'Reference / UTR'}</label>
                <input value={collectForm.referenceNo} onChange={(e) => setCollectForm({ ...collectForm, referenceNo: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-mono" />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">{isHindi ? 'खाता (Receipt Voucher लेजर)' : 'Deposit Ledger (Synced Receipt Voucher)'}</label>
              <select value={collectForm.depositAccountId} onChange={(e) => setCollectForm({ ...collectForm, depositAccountId: e.target.value })} className="w-full hv-input border rounded-xl p-2 font-semibold">
                {(cashBankAccounts.length > 0 ? cashBankAccounts : data.accounts).map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCollectingDemand(null)} className="px-4 py-2 rounded-xl border hv-input cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white hv-keep-white font-black cursor-pointer">
                {isHindi ? 'जमा करें व डुअल रसीद देखें' : 'Save & Print Dual Receipt'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Institute Settings */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveSettings} className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 w-full max-w-md space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-2">
              <h4 className="font-black text-sm text-[var(--text-primary)]">{isHindi ? 'संस्थान सेटिंग्स' : 'Institute Settings'}</h4>
              <button type="button" onClick={() => setShowSettings(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="block font-semibold mb-1">{isHindi ? 'संस्थान का नाम' : 'Institute Name'}</label>
              <input value={settingsForm.instituteName} onChange={(e) => setSettingsForm({ ...settingsForm, instituteName: e.target.value })} className="w-full hv-input border rounded-xl p-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'बोर्ड / विश्वविद्यालय' : 'Board / University'}</label>
                <input value={settingsForm.affiliationBoard || ''} onChange={(e) => setSettingsForm({ ...settingsForm, affiliationBoard: e.target.value })} className="w-full hv-input border rounded-xl p-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'एफीलिएशन नंबर' : 'Affiliation No'}</label>
                <input value={settingsForm.affiliationNumber || ''} onChange={(e) => setSettingsForm({ ...settingsForm, affiliationNumber: e.target.value })} className="w-full hv-input border rounded-xl p-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'सत्र (Session)' : 'Academic Session'}</label>
                <input value={settingsForm.academicSession} onChange={(e) => setSettingsForm({ ...settingsForm, academicSession: e.target.value })} className="w-full hv-input border rounded-xl p-2" />
              </div>
              <div>
                <label className="block font-semibold mb-1">{isHindi ? 'प्रिंसिपल / डायरेक्टर' : 'Principal / Director'}</label>
                <input value={settingsForm.principalName || ''} onChange={(e) => setSettingsForm({ ...settingsForm, principalName: e.target.value })} className="w-full hv-input border rounded-xl p-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSettings(false)} className="px-4 py-2 rounded-xl border hv-input cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white hv-keep-white font-bold cursor-pointer">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Dual-Copy Fee Receipt Print Preview */}
      {previewReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-2xl p-5 w-full max-w-5xl space-y-4 shadow-2xl my-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 print:hidden">
              <h4 className="font-black text-sm flex items-center gap-2">
                <Receipt className="w-4 h-4 text-indigo-600" />
                <span>Dual-Copy Fee Receipt — {previewReceipt.receiptNo}</span>
              </h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Dual Copy</span>
                </button>
                <button type="button" onClick={() => setPreviewReceipt(null)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {makePrintSafeReceiptHtml(previewReceipt, settings, data.company)}
          </div>
        </div>
      )}

      {/* MODAL: Bonafide / TC Official Certificate Print Preview */}
      {previewCert && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-2xl p-6 w-full max-w-3xl space-y-4 shadow-2xl my-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 print:hidden">
              <h4 className="font-black text-sm">
                {previewCert.type === 'BONAFIDE' ? 'Bonafide Certificate' : 'Transfer Certificate (TC)'} — {previewCert.certificateNo}
              </h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Certificate</span>
                </button>
                <button type="button" onClick={() => setPreviewCert(null)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="border-4 border-double border-slate-800 p-6 sm:p-8 space-y-6 bg-white text-slate-900">
              <div className="text-center border-b-2 border-slate-800 pb-4 space-y-1">
                <h2 className="text-2xl font-black uppercase tracking-wider">{settings.instituteName}</h2>
                {settings.affiliationBoard && (
                  <p className="text-xs font-bold text-slate-700">
                    {settings.affiliationBoard}
                    {settings.affiliationNumber ? ` · Affiliation No: ${settings.affiliationNumber}` : ''}
                  </p>
                )}
                <p className="text-xs text-slate-600">{data.company.address}</p>
                <div className="pt-3">
                  <span className="inline-block px-5 py-1.5 border-2 border-slate-900 bg-slate-100 font-black uppercase tracking-widest text-sm">
                    {previewCert.type === 'BONAFIDE' ? 'BONAFIDE CERTIFICATE' : 'TRANSFER CERTIFICATE (TC)'}
                  </span>
                </div>
              </div>

              <div className="flex justify-between text-xs font-mono font-bold">
                <span>Certificate No: {previewCert.certificateNo}</span>
                <span>Date: {previewCert.issueDate}</span>
              </div>

              {previewCert.type === 'BONAFIDE' ? (
                <p className="text-sm leading-8 text-justify font-serif">
                  This is to certify that <strong>{previewCert.studentName}</strong>, son/daughter of{' '}
                  <strong>{previewCert.parentName}</strong>
                  {previewCert.motherName ? ` and ${previewCert.motherName}` : ''}, bearing Admission No.{' '}
                  <strong className="font-mono">{previewCert.admissionNo}</strong>, is a bonafide student of this institution
                  studying in <strong>{previewCert.className} ({previewCert.section})</strong> during the academic session{' '}
                  <strong>{previewCert.academicSession}</strong>.
                  {previewCert.dob && (
                    <> As per institutional records, his/her date of birth is <strong>{previewCert.dob}</strong>.</>
                  )}{' '}
                  This certificate is issued on request for <strong>{previewCert.purpose || 'official purposes'}</strong>.
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {[
                    ['1. Admission Number', previewCert.admissionNo],
                    ['2. Name of the Student', previewCert.studentName],
                    ['3. Father / Guardian Name', previewCert.parentName],
                    ['4. Mother Name', previewCert.motherName || '-'],
                    ['5. Date of Birth', previewCert.dob || '-'],
                    ['6. Class & Section Last Studied', `${previewCert.className} (${previewCert.section})`],
                    ['7. Academic Session', previewCert.academicSession],
                    ['8. Qualified for Promotion', previewCert.isPromoted ? 'Yes' : 'No'],
                    ['9. Date of Last Attendance', previewCert.lastAttendanceDate || previewCert.issueDate],
                    ['10. General Conduct & Character', previewCert.conduct || 'Good'],
                    ['11. Reason for Leaving', previewCert.reasonForLeaving || 'Parent Request'],
                  ].map(([label, val]) => (
                    <div key={label} className="grid grid-cols-2 border-b border-slate-300 pb-1.5">
                      <span className="font-semibold text-slate-700">{label}</span>
                      <span className="font-bold text-slate-900">{val}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-end justify-between pt-14 text-xs font-bold">
                <div className="border-t border-slate-800 px-6 pt-1">Institute Seal</div>
                <div className="text-center">
                  <div className="border-t border-slate-800 px-8 pt-1">
                    {settings.principalName || 'Principal'}
                  </div>
                  <div className="text-[10px] text-slate-600 font-normal">Authorized Signatory</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
