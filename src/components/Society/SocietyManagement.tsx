import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Landmark,
  MessageCircle,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  AppData,
  SocietyBillingFrequency,
  SocietyHeadApplyTo,
  SocietyHeadCalculationType,
  SocietyLateFeeType,
  SocietyMaintenanceBill,
  SocietyMaintenanceHead,
  SocietyPaymentMode,
  SocietyReceipt,
  SocietySettings,
  SocietyUnit,
  SocietyWing,
} from '../../types';
import { formatCurrency } from '../../utils/storage';
import { RolePermissions } from '../../utils/rbac';
import { isBankLedger } from '../../utils/accounting';
import { printDomElement } from '../../utils/printReport';
import { sanitizeUserErrorMessage } from '../../utils/errorSanitizer';
import {
  SOCIETY_ACCOUNT_IDS,
  buildSocietyDefaulterAgeingReport,
  buildSocietyIncomeExpenditureReport,
  buildSocietyWhatsAppReminderUrl,
  calculateLateFeeForBill,
  computeUnitMaintenanceCharges,
  createDefaultSocietyMaintenanceHeads,
  downloadSocietyMembersSampleCsv,
  ensureSocietyAccounts,
  formatBillingMonthLabel,
  generateBulkMonthlySocietyBills,
  getBillingFrequencyLabel,
  getBillingFrequencyMonths,
  getSocietyBillCoveredMonths,
  getSocietyBillingPeriodOptions,
  normalizeSocietyBillingFrequency,
  normalizeSocietySettings,
  parseSocietyMembersImportFile,
  recordSocietyMaintenanceReceipt,
  resolveSocietyBillingPeriod,
  upsertPartyForSocietyUnit,
} from '../../utils/societyManagement';
import { SocietyBillReceiptPrintModal } from './SocietyBillReceiptPrintModal';
import { RowActionsMenu, RowActionItem } from '../Common/RowActionsMenu';
import { ModuleHeaderBar, ModuleHeaderTab } from '../Common/ModuleHeaderBar';

type SocietySubTab = 'wings_members' | 'billing' | 'receipts' | 'reports' | 'settings';

export interface SocietyManagementProps {
  data: AppData;
  onUpdateData: (newData: AppData, auditSummary?: string) => void;
  isHindi: boolean;
  permissions: RolePermissions;
}

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

function computeDueDateForMonth(billingMonth: string, defaultDueDay: number): string {
  const match = billingMonth.match(/^(\d{4})-(\d{2})$/);
  if (!match) return new Date().toISOString().slice(0, 10);
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const maxDay = new Date(year, month, 0).getDate();
  const safeDay = Math.min(Math.max(1, defaultDueDay || 10), maxDay);
  return `${match[1]}-${match[2]}-${String(safeDay).padStart(2, '0')}`;
}

export const SocietyManagement: React.FC<SocietyManagementProps> = ({
  data,
  onUpdateData,
  isHindi,
  permissions,
}) => {
  const currency = data.company?.currency || 'INR';
  const settings = useMemo(() => normalizeSocietySettings(data.societySettings), [data.societySettings]);
  const wings = useMemo(() => data.societyWings || [], [data.societyWings]);
  const units = useMemo(() => data.societyUnits || [], [data.societyUnits]);
  const heads = useMemo(
    () =>
      data.societyMaintenanceHeads && data.societyMaintenanceHeads.length > 0
        ? data.societyMaintenanceHeads
        : createDefaultSocietyMaintenanceHeads(),
    [data.societyMaintenanceHeads]
  );
  const bills = useMemo(() => data.societyBills || [], [data.societyBills]);
  const receipts = useMemo(() => data.societyReceipts || [], [data.societyReceipts]);

  const [activeSubTab, setActiveSubTab] = useState<SocietySubTab>('billing');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4500);
  };

  // Global Cash/Bank Deposit Accounts
  const cashAndBankAccounts = useMemo(() => {
    const accs = data.accounts || [];
    const list = accs.filter(
      (a) => a.id === 'acc_cash' || isBankLedger(a) || a.subCategory?.toLowerCase().includes('cash')
    );
    return list.length > 0
      ? list
      : accs.filter((a) => a.category === 'ASSET').slice(0, 5);
  }, [data.accounts]);

  // ── KPI & Reports Computations ───────────────────────────────────────────────
  const todayIso = new Date().toISOString().slice(0, 10);
  const [defaulterAsOfDate, setDefaulterAsOfDate] = useState<string>(todayIso);
  const [reportFromDate, setReportFromDate] = useState<string>('');
  const [reportToDate, setReportToDate] = useState<string>('');

  const defaulterRows = useMemo(
    () => buildSocietyDefaulterAgeingReport(data, defaulterAsOfDate),
    [data, defaulterAsOfDate]
  );

  const incomeExpenseReport = useMemo(
    () => buildSocietyIncomeExpenditureReport(data, reportFromDate || undefined, reportToDate || undefined),
    [data, reportFromDate, reportToDate]
  );

  const activeUnitsCount = useMemo(() => units.filter((u) => u.status === 'ACTIVE').length, [units]);
  const currentMonthDefault = useMemo(() => new Date().toISOString().slice(0, 7), []);

  // ── Tab 1: Wings & Members State ──────────────────────────────────────────────
  const [memberSearch, setMemberSearch] = useState('');
  const [wingFilter, setWingFilter] = useState<string>('ALL');
  const [ownershipFilter, setOwnershipFilter] = useState<'ALL' | 'OWNER' | 'TENANT'>('ALL');

  const [showWingModal, setShowWingModal] = useState(false);
  const [editingWing, setEditingWing] = useState<SocietyWing | null>(null);
  const [wingForm, setWingForm] = useState({ name: '', code: '', totalFloors: 10, description: '' });

  const [showUnitModal, setShowUnitModal] = useState(false);
  const [editingUnit, setEditingUnit] = useState<SocietyUnit | null>(null);
  const [unitForm, setUnitForm] = useState<Omit<SocietyUnit, 'id' | 'linkedPartyId' | 'wingName'>>({
    wingId: '',
    unitNumber: '',
    unitType: 'FLAT',
    floor: '1',
    areaSqFt: 1000,
    ownershipType: 'OWNER',
    memberName: '',
    mobile: '',
    email: '',
    parkingSlots: 1,
    vehicleNumbers: '',
    vehicles: [],
    openingArrears: 0,
    status: 'ACTIVE',
  });

  const [showImportModal, setShowImportModal] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    units: SocietyUnit[];
    wingsToCreate: SocietyWing[];
    errors: string[];
    fileName: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const filteredUnits = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return units.filter((u) => {
      if (wingFilter !== 'ALL' && u.wingId !== wingFilter) return false;
      if (ownershipFilter !== 'ALL' && u.ownershipType !== ownershipFilter) return false;
      if (!q) return true;
      return (
        u.unitNumber.toLowerCase().includes(q) ||
        u.memberName.toLowerCase().includes(q) ||
        u.wingName.toLowerCase().includes(q) ||
        (u.mobile || '').toLowerCase().includes(q) ||
        (u.vehicleNumbers || '').toLowerCase().includes(q) ||
        (u.vehicles || []).some(
          (v) => (v.vehicleNumber || '').toLowerCase().includes(q) || (v.parkingSlot || '').toLowerCase().includes(q)
        )
      );
    });
  }, [units, wingFilter, ownershipFilter, memberSearch]);

  // ── Tab 2: Maintenance Billing & Bulk Generator State ─────────────────────────
  const [bulkBillingFrequency, setBulkBillingFrequency] = useState<SocietyBillingFrequency>(() =>
    normalizeSocietyBillingFrequency(settings.billingFrequency)
  );
  const [billingMonth, setBillingMonth] = useState<string>(() =>
    resolveSocietyBillingPeriod(currentMonthDefault, settings.billingFrequency).key
  );
  const activePeriodInfo = useMemo(
    () => resolveSocietyBillingPeriod(billingMonth, bulkBillingFrequency),
    [billingMonth, bulkBillingFrequency]
  );
  const [billDate, setBillDate] = useState<string>(
    () => resolveSocietyBillingPeriod(currentMonthDefault, settings.billingFrequency).startDate
  );
  const [dueDate, setDueDate] = useState<string>(() =>
    computeDueDateForMonth(
      resolveSocietyBillingPeriod(currentMonthDefault, settings.billingFrequency).startMonth,
      settings.defaultDueDay
    )
  );
  const [bulkWingId, setBulkWingId] = useState<string>('ALL');
  const [showBulkPreview, setShowBulkPreview] = useState<boolean>(false);

  const [billMonthFilter, setBillMonthFilter] = useState<string>('ALL');
  const [billStatusFilter, setBillStatusFilter] = useState<string>('ALL');
  const [billSearch, setBillSearch] = useState<string>('');

  const bulkPeriodOptions = useMemo(
    () => getSocietyBillingPeriodOptions(bulkBillingFrequency),
    [bulkBillingFrequency]
  );

  React.useEffect(() => {
    const nextFreq = normalizeSocietyBillingFrequency(settings.billingFrequency);
    setBulkBillingFrequency(nextFreq);
    const resolved = resolveSocietyBillingPeriod(currentMonthDefault, nextFreq);
    setBillingMonth(resolved.key);
    setBillDate(resolved.startDate);
    setDueDate(computeDueDateForMonth(resolved.startMonth, settings.defaultDueDay));
  }, [settings.billingFrequency, settings.defaultDueDay, currentMonthDefault]);

  const availableBillMonths = useMemo(() => {
    const set = new Set<string>(bills.map((b) => b.billingMonth).filter(Boolean));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [bills]);

  const bulkCandidateUnits = useMemo(() => {
    const targetCovered = new Set(activePeriodInfo.coveredMonths);
    const billedUnitSet = new Set(
      bills
        .filter((b) => {
          if (b.status === 'CANCELLED') return false;
          if (b.billingMonth === activePeriodInfo.key) return true;
          return getSocietyBillCoveredMonths(b).some((m) => targetCovered.has(m));
        })
        .map((b) => b.unitId)
    );
    return units.filter(
      (u) =>
        u.status === 'ACTIVE' &&
        (bulkWingId === 'ALL' || u.wingId === bulkWingId) &&
        !billedUnitSet.has(u.id)
    );
  }, [units, bills, activePeriodInfo, bulkWingId]);

  const bulkPreviewRows = useMemo(() => {
    return bulkCandidateUnits.map((unit) => {
      const breakdown = computeUnitMaintenanceCharges(unit, heads, settings, bulkBillingFrequency);
      return { unit, breakdown };
    });
  }, [bulkCandidateUnits, heads, settings, bulkBillingFrequency]);

  const bulkTotals = useMemo(() => {
    let totalCharges = 0;
    let totalTax = 0;
    let grandTotal = 0;
    let gstTriggeredUnits = 0;
    for (const r of bulkPreviewRows) {
      totalCharges = r2(totalCharges + r.breakdown.currentChargesTotal);
      totalTax = r2(totalTax + r.breakdown.totalTax);
      grandTotal = r2(grandTotal + r.breakdown.grandTotal);
      if (r.breakdown.gstApplied) gstTriggeredUnits += 1;
    }
    return { totalCharges, totalTax, grandTotal, gstTriggeredUnits };
  }, [bulkPreviewRows]);

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return bills.filter((b) => {
      if (billMonthFilter !== 'ALL' && b.billingMonth !== billMonthFilter) return false;
      if (billStatusFilter !== 'ALL' && b.status !== billStatusFilter) return false;
      if (!q) return true;
      return (
        b.billNumber.toLowerCase().includes(q) ||
        b.unitNumber.toLowerCase().includes(q) ||
        b.memberName.toLowerCase().includes(q) ||
        b.wingName.toLowerCase().includes(q)
      );
    });
  }, [bills, billMonthFilter, billStatusFilter, billSearch]);

  const showBillGstColumn = useMemo(
    () => Boolean(settings.gstApplicable || bills.some((b) => b.gstApplied && (b.totalTax || 0) > 0)),
    [settings.gstApplicable, bills]
  );

  // ── Tab 3: Receipts & Print State ─────────────────────────────────────────────
  const [receiptSearch, setReceiptSearch] = useState('');
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [receiptForm, setReceiptForm] = useState<{
    billId: string;
    amount: string;
    lateFeeCollected: string;
    date: string;
    paymentMode: SocietyPaymentMode;
    depositAccountId: string;
    referenceNo: string;
    narration: string;
  }>({
    billId: '',
    amount: '',
    lateFeeCollected: '0',
    date: todayIso,
    paymentMode: 'UPI',
    depositAccountId: settings.defaultBankAccountId || 'acc_bank',
    referenceNo: '',
    narration: '',
  });

  const unpaidOrPartialBills = useMemo(
    () =>
      bills.filter(
        (b) => b.status !== 'CANCELLED' && b.status !== 'PAID' && r2((b.grandTotal || 0) - (b.amountPaid || 0)) > 0.01
      ),
    [bills]
  );

  const filteredReceipts = useMemo(() => {
    const q = receiptSearch.trim().toLowerCase();
    return receipts.filter((rc) => {
      if (!q) return true;
      return (
        rc.receiptNumber.toLowerCase().includes(q) ||
        rc.billNumber.toLowerCase().includes(q) ||
        rc.unitNumber.toLowerCase().includes(q) ||
        rc.memberName.toLowerCase().includes(q) ||
        (rc.referenceNo || '').toLowerCase().includes(q)
      );
    });
  }, [receipts, receiptSearch]);

  const [printPreviewState, setPrintPreviewState] = useState<{
    mode: 'BILL' | 'RECEIPT';
    bill: SocietyMaintenanceBill;
    receipt?: SocietyReceipt;
  } | null>(null);
  const [detailUnit, setDetailUnit] = useState<SocietyUnit | null>(null);

  // ── Tab 4: Defaulters State ───────────────────────────────────────────────────
  const [defaulterSearch, setDefaulterSearch] = useState('');
  const [defaulterWingFilter, setDefaulterWingFilter] = useState('ALL');

  const filteredDefaulters = useMemo(() => {
    const q = defaulterSearch.trim().toLowerCase();
    return defaulterRows.filter((r) => {
      if (defaulterWingFilter !== 'ALL' && r.wingName !== defaulterWingFilter) return false;
      if (!q) return true;
      return (
        r.unitNumber.toLowerCase().includes(q) ||
        r.memberName.toLowerCase().includes(q) ||
        r.wingName.toLowerCase().includes(q)
      );
    });
  }, [defaulterRows, defaulterWingFilter, defaulterSearch]);

  const defaulterTotals = useMemo(() => {
    return filteredDefaulters.reduce(
      (acc, r) => ({
        totalDue: r2(acc.totalDue + r.totalDue),
        b0_30: r2(acc.b0_30 + r.bucket0to30),
        b31_60: r2(acc.b31_60 + r.bucket31to60),
        b61_90: r2(acc.b61_90 + r.bucket61to90),
        b90Plus: r2(acc.b90Plus + r.bucket90Plus),
        lateFee: r2(acc.lateFee + r.accruedLateFee),
      }),
      { totalDue: 0, b0_30: 0, b31_60: 0, b61_90: 0, b90Plus: 0, lateFee: 0 }
    );
  }, [filteredDefaulters]);

  // ── Tab 5: Settings & Maintenance Heads State ─────────────────────────────────
  const [settingsDraft, setSettingsDraft] = useState<SocietySettings>(() => settings);
  const [showHeadModal, setShowHeadModal] = useState(false);
  const [editingHead, setEditingHead] = useState<SocietyMaintenanceHead | null>(null);
  const [headForm, setHeadForm] = useState<{
    name: string;
    code: string;
    calculationType: SocietyHeadCalculationType;
    rate: number;
    applyTo: SocietyHeadApplyTo;
    gstApplicable: boolean;
    hsnSacCode: string;
    linkedAccountId: string;
    isActive: boolean;
  }>({
    name: '',
    code: '',
    calculationType: 'FIXED',
    rate: 0,
    applyTo: 'ALL',
    gstApplicable: false,
    hsnSacCode: '999598',
    linkedAccountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
    isActive: true,
  });

  const societyLedgerOptions = useMemo(() => {
    const ensured = ensureSocietyAccounts(data.accounts || []);
    return ensured.filter(
      (a) =>
        a.id === SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME ||
        a.id === SOCIETY_ACCOUNT_IDS.SINKING_FUND ||
        a.id === SOCIETY_ACCOUNT_IDS.REPAIR_FUND ||
        a.category === 'REVENUE' ||
        a.category === 'EQUITY'
    );
  }, [data.accounts]);

  // Keep draft synced when profile switches
  React.useEffect(() => {
    setSettingsDraft(normalizeSocietySettings(data.societySettings));
  }, [data.societySettings]);

  // ── Handlers: Wings & Units ───────────────────────────────────────────────────
  const openAddWing = () => {
    setEditingWing(null);
    setWingForm({ name: '', code: '', totalFloors: 10, description: '' });
    setShowWingModal(true);
  };

  const openEditWing = (w: SocietyWing) => {
    setEditingWing(w);
    setWingForm({
      name: w.name,
      code: w.code,
      totalFloors: w.totalFloors || 10,
      description: w.description || '',
    });
    setShowWingModal(true);
  };

  const handleSaveWing = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canCreateEditMasters) {
      showToast('error', isHindi ? 'अनुमति नहीं है।' : 'Permission denied to edit masters.');
      return;
    }
    const cleanName = wingForm.name.trim();
    if (!cleanName) return;

    const cleanCode =
      wingForm.code.trim().toUpperCase() ||
      cleanName.replace(/wing\s*/i, '').slice(0, 4).toUpperCase() ||
      'W';

    let nextWings: SocietyWing[];
    let nextUnits = units;

    if (editingWing) {
      nextWings = wings.map((w) =>
        w.id === editingWing.id
          ? { ...w, name: cleanName, code: cleanCode, totalFloors: Number(wingForm.totalFloors) || 1, description: wingForm.description.trim() }
          : w
      );
      nextUnits = units.map((u) => (u.wingId === editingWing.id ? { ...u, wingName: cleanName } : u));
    } else {
      const newWing: SocietyWing = {
        id: `wing_${Date.now()}`,
        name: cleanName,
        code: cleanCode,
        totalFloors: Number(wingForm.totalFloors) || 1,
        description: wingForm.description.trim(),
      };
      nextWings = [...wings, newWing];
    }

    onUpdateData(
      { ...data, societyWings: nextWings, societyUnits: nextUnits },
      editingWing ? `Updated Society Wing: ${cleanName}` : `Added Society Wing: ${cleanName}`
    );
    setShowWingModal(false);
    showToast('success', editingWing ? `Wing "${cleanName}" updated.` : `Wing "${cleanName}" created.`);
  };

  const handleDeleteWing = (w: SocietyWing) => {
    if (!permissions.canDeleteRecords) return;
    const assigned = units.filter((u) => u.wingId === w.id);
    if (assigned.length > 0) {
      showToast('error', `Cannot delete ${w.name}: ${assigned.length} units are still linked to it.`);
      return;
    }
    onUpdateData(
      { ...data, societyWings: wings.filter((x) => x.id !== w.id) },
      `Deleted Society Wing: ${w.name}`
    );
    showToast('success', `Wing "${w.name}" removed.`);
  };

  const openAddUnit = () => {
    setEditingUnit(null);
    setUnitForm({
      wingId: wings[0]?.id || '',
      unitNumber: '',
      unitType: 'FLAT',
      floor: '1',
      areaSqFt: 1000,
      ownershipType: 'OWNER',
      memberName: '',
      mobile: '',
      email: '',
      parkingSlots: 1,
      vehicleNumbers: '',
      vehicles: [],
      openingArrears: 0,
      status: 'ACTIVE',
    });
    setShowUnitModal(true);
  };

  const openEditUnit = (u: SocietyUnit) => {
    setEditingUnit(u);
    setUnitForm({
      wingId: u.wingId,
      unitNumber: u.unitNumber,
      unitType: u.unitType,
      floor: u.floor,
      areaSqFt: u.areaSqFt,
      ownershipType: u.ownershipType,
      memberName: u.memberName,
      mobile: u.mobile,
      email: u.email,
      parkingSlots: u.parkingSlots,
      vehicleNumbers: u.vehicleNumbers || '',
      vehicles: Array.isArray(u.vehicles) ? u.vehicles : [],
      openingArrears: u.openingArrears,
      status: u.status,
    });
    setShowUnitModal(true);
  };

  const handleSaveUnit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canCreateEditMasters) {
      showToast('error', 'Permission denied.');
      return;
    }
    const unitNum = unitForm.unitNumber.trim();
    const member = unitForm.memberName.trim();
    if (!unitNum || !member) {
      showToast('error', 'Flat/Unit No. and Member Name are required.');
      return;
    }

    let nextWings = [...wings];
    let targetWing = nextWings.find((w) => w.id === unitForm.wingId);
    if (!targetWing) {
      targetWing = nextWings[0] || { id: `wing_${Date.now()}`, name: 'Wing A', code: 'A', totalFloors: 10 };
      if (!nextWings.some((w) => w.id === targetWing!.id)) {
        nextWings.push(targetWing);
      }
    }

    const unitId = editingUnit ? editingUnit.id : `unit_${Date.now()}`;
    const partyId = editingUnit?.linkedPartyId || `pty_soc_${unitId}`;
    const savedUnit: SocietyUnit = {
      ...unitForm,
      id: unitId,
      wingId: targetWing.id,
      wingName: targetWing.name,
      unitNumber: unitNum,
      memberName: member,
      areaSqFt: Math.max(0, Number(unitForm.areaSqFt) || 0),
      parkingSlots: Math.max(0, Math.floor(Number(unitForm.parkingSlots) || 0)),
      openingArrears: Math.max(0, r2(Number(unitForm.openingArrears) || 0)),
      linkedPartyId: partyId,
    };

    const { parties: updatedParties } = upsertPartyForSocietyUnit(
      savedUnit,
      data.parties || [],
      data.company?.state || 'Maharashtra',
      data.company?.stateCode || '27',
      Boolean(editingUnit?.isDemoData)
    );

    const nextUnits = editingUnit
      ? units.map((u) => (u.id === editingUnit.id ? savedUnit : u))
      : [savedUnit, ...units];

    const updatedData: AppData = {
      ...data,
      accounts: ensureSocietyAccounts(data.accounts || []),
      societyWings: nextWings,
      societyUnits: nextUnits,
      parties: updatedParties,
      societyMaintenanceHeads:
        data.societyMaintenanceHeads && data.societyMaintenanceHeads.length > 0
          ? data.societyMaintenanceHeads
          : heads,
    };

    onUpdateData(
      updatedData,
      `${editingUnit ? 'Updated' : 'Added'} Society Unit ${targetWing.name} ${unitNum} (${member})`
    );
    setShowUnitModal(false);
    showToast('success', `Saved unit ${targetWing.name} - ${unitNum} and synced Member Ledger.`);
  };

  const handleDeleteUnit = (u: SocietyUnit) => {
    if (!permissions.canDeleteRecords) return;
    const hasBills = bills.some((b) => b.unitId === u.id && b.status !== 'CANCELLED');
    if (hasBills) {
      showToast('error', `Unit ${u.unitNumber} has active maintenance bills. Mark it Inactive instead.`);
      return;
    }
    onUpdateData(
      { ...data, societyUnits: units.filter((x) => x.id !== u.id) },
      `Deleted Society Unit ${u.wingName} ${u.unitNumber}`
    );
    showToast('success', `Unit ${u.unitNumber} deleted.`);
  };

  const handleImportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseSocietyMembersImportFile(file, wings, units);
      setImportPreview({ ...parsed, fileName: file.name });
    } catch (err: any) {
      showToast('error', sanitizeUserErrorMessage(err, 'Failed to read CSV/Excel file.'));
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!importPreview || importPreview.units.length === 0) return;
    let nextParties = [...(data.parties || [])];
    for (const u of importPreview.units) {
      nextParties = upsertPartyForSocietyUnit(
        u,
        nextParties,
        data.company?.state || 'Maharashtra',
        data.company?.stateCode || '27'
      ).parties;
    }

    const updatedData: AppData = {
      ...data,
      accounts: ensureSocietyAccounts(data.accounts || []),
      societyWings: [...wings, ...importPreview.wingsToCreate],
      societyUnits: [...importPreview.units, ...units],
      parties: nextParties,
      societyMaintenanceHeads:
        data.societyMaintenanceHeads && data.societyMaintenanceHeads.length > 0
          ? data.societyMaintenanceHeads
          : heads,
    };

    onUpdateData(updatedData, `Imported ${importPreview.units.length} Society Units from ${importPreview.fileName}`);
    showToast('success', `Imported ${importPreview.units.length} units & linked member ledgers.`);
    setImportPreview(null);
    setShowImportModal(false);
  };

  const handleExportMembersCsv = () => {
    const headers = [
      'Wing',
      'Unit No',
      'Unit Type',
      'Floor',
      'Area SqFt',
      'Ownership',
      'Member Name',
      'Mobile',
      'Email',
      'Parking Slots',
      'Opening Arrears',
      'Status',
    ];
    const rows = filteredUnits.map((u) => [
      u.wingName,
      u.unitNumber,
      u.unitType,
      u.floor,
      u.areaSqFt,
      u.ownershipType,
      u.memberName,
      u.mobile,
      u.email,
      u.parkingSlots,
      u.openingArrears,
      u.status,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Society_Members_Export_${todayIso}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ── Handlers: Bulk Billing & Delete Bill ──────────────────────────────────────
  const handleFrequencyChange = (nextFreq: SocietyBillingFrequency) => {
    const normalizedFreq = normalizeSocietyBillingFrequency(nextFreq);
    setBulkBillingFrequency(normalizedFreq);
    const resolved = resolveSocietyBillingPeriod(activePeriodInfo.startMonth || currentMonthDefault, normalizedFreq);
    setBillingMonth(resolved.key);
    setBillDate(resolved.startDate);
    setDueDate(computeDueDateForMonth(resolved.startMonth, settings.defaultDueDay));
  };

  const handleMonthChange = (nextPeriodKey: string) => {
    if (!nextPeriodKey) return;
    const resolved = resolveSocietyBillingPeriod(nextPeriodKey, bulkBillingFrequency);
    setBillingMonth(resolved.key);
    setBillDate(resolved.startDate);
    setDueDate(computeDueDateForMonth(resolved.startMonth, settings.defaultDueDay));
  };

  const handleBulkGenerateBills = () => {
    if (!permissions.canCreateEditTransactions) {
      showToast('error', 'Your role does not permit generating bills.');
      return;
    }
    if (bulkCandidateUnits.length === 0) {
      showToast('error', `All active units in selection are already billed for ${activePeriodInfo.label}.`);
      return;
    }
    const res = generateBulkMonthlySocietyBills(data, {
      billingMonth: activePeriodInfo.key,
      billingFrequency: bulkBillingFrequency,
      billDate,
      dueDate,
      unitIds: bulkCandidateUnits.map((u) => u.id),
    });

    if (res.generatedBills.length === 0) {
      showToast('error', 'No bills were generated (check active maintenance heads & unit areas).');
      return;
    }

    onUpdateData(
      res.updatedData,
      `Bulk generated ${res.generatedBills.length} Society Maintenance Bills (${getBillingFrequencyLabel(bulkBillingFrequency)}) for ${activePeriodInfo.label}`
    );
    showToast(
      'success',
      `Generated ${res.generatedBills.length} maintenance bills for ${activePeriodInfo.label}.${
        res.skippedAlreadyBilledCount > 0 ? ` (${res.skippedAlreadyBilledCount} already billed skipped)` : ''
      }`
    );
  };

  const handleDeleteBill = (bill: SocietyMaintenanceBill) => {
    if (!permissions.canDeleteRecords) return;
    const billReceipts = receipts.filter((rc) => rc.billId === bill.id);
    const removedVoucherIds = new Set<string>();
    billReceipts.forEach((rc) => {
      if (rc.linkedVoucherId) removedVoucherIds.add(rc.linkedVoucherId);
      if (rc.linkedLateFeeVoucherId) removedVoucherIds.add(rc.linkedLateFeeVoucherId);
    });

    const updatedData: AppData = {
      ...data,
      societyBills: bills.filter((b) => b.id !== bill.id),
      societyReceipts: receipts.filter((rc) => rc.billId !== bill.id),
      invoices: (data.invoices || []).filter((inv) => inv.id !== bill.linkedInvoiceId),
      vouchers: (data.vouchers || []).filter((v) => !removedVoucherIds.has(v.id)),
    };
    onUpdateData(updatedData, `Deleted Society Bill ${bill.billNumber} (${bill.unitNumber})`);
    showToast('success', `Deleted bill ${bill.billNumber} and reversed its ledger entries.`);
  };

  // ── Handlers: Quick Maintenance Receipt ───────────────────────────────────────
  const openCollectModalForBill = (bill?: SocietyMaintenanceBill) => {
    const target = bill || unpaidOrPartialBills[0];
    if (!target) {
      showToast('error', 'No unpaid or partial maintenance bills available for collection.');
      return;
    }
    const balance = Math.max(0, r2((target.grandTotal || 0) - (target.amountPaid || 0)));
    const lfInfo = calculateLateFeeForBill(target, settings, todayIso);
    const defaultDeposit =
      cashAndBankAccounts.find((a) => a.id === settings.defaultBankAccountId)?.id ||
      cashAndBankAccounts[0]?.id ||
      'acc_bank';

    setReceiptForm({
      billId: target.id,
      amount: String(balance),
      lateFeeCollected: String(lfInfo.lateFeeAmount || 0),
      date: todayIso,
      paymentMode: 'UPI',
      depositAccountId: defaultDeposit,
      referenceNo: '',
      narration: '',
    });
    setShowReceiptModal(true);
  };

  const handleSelectReceiptBill = (billId: string) => {
    const target = bills.find((b) => b.id === billId);
    if (!target) return;
    const balance = Math.max(0, r2((target.grandTotal || 0) - (target.amountPaid || 0)));
    const lfInfo = calculateLateFeeForBill(target, settings, receiptForm.date || todayIso);
    setReceiptForm((prev) => ({
      ...prev,
      billId,
      amount: String(balance),
      lateFeeCollected: String(lfInfo.lateFeeAmount || 0),
    }));
  };

  const handleSaveReceipt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canCreateEditTransactions) {
      showToast('error', 'Permission denied to record receipts.');
      return;
    }
    try {
      const { receipt, updatedData } = recordSocietyMaintenanceReceipt(data, {
        billId: receiptForm.billId,
        amount: Number(receiptForm.amount) || 0,
        lateFeeCollected: Number(receiptForm.lateFeeCollected) || 0,
        date: receiptForm.date || todayIso,
        paymentMode: receiptForm.paymentMode,
        depositAccountId: receiptForm.depositAccountId,
        referenceNo: receiptForm.referenceNo.trim() || undefined,
        narration: receiptForm.narration.trim() || undefined,
      });

      onUpdateData(
        updatedData,
        `Collected Society Receipt ${receipt.receiptNumber} (${formatCurrency(receipt.totalReceived, currency)}) from ${receipt.unitNumber}`
      );
      setShowReceiptModal(false);
      showToast('success', `Receipt ${receipt.receiptNumber} posted to Cash/Bank Ledger & Party Outstandings.`);
    } catch (err: any) {
      showToast('error', sanitizeUserErrorMessage(err, 'Could not save receipt.'));
    }
  };

  const handleDeleteReceipt = (rc: SocietyReceipt) => {
    if (!permissions.canDeleteRecords) return;
    const voucherIds = new Set(
      [rc.linkedVoucherId, rc.linkedLateFeeVoucherId].filter((x): x is string => Boolean(x))
    );

    const nextBills = bills.map((b) => {
      if (b.id !== rc.billId) return b;
      const nextPaid = Math.max(0, r2((b.amountPaid || 0) - (rc.amount || 0)));
      const nextLfPaid = Math.max(0, r2((b.lateFeePaid || 0) - (rc.lateFeeCollected || 0)));
      const nextStatus: SocietyMaintenanceBill['status'] =
        nextPaid >= b.grandTotal - 0.01 ? 'PAID' : nextPaid > 0 ? 'PARTIAL' : 'UNPAID';
      return { ...b, amountPaid: nextPaid, lateFeePaid: nextLfPaid, status: nextStatus };
    });

    const targetBill = bills.find((b) => b.id === rc.billId);
    const nextInvoices = (data.invoices || []).map((inv) => {
      if (!targetBill || inv.id !== targetBill.linkedInvoiceId) return inv;
      const updatedBill = nextBills.find((b) => b.id === targetBill.id);
      return updatedBill ? { ...inv, status: updatedBill.status } : inv;
    });

    onUpdateData(
      {
        ...data,
        societyReceipts: receipts.filter((x) => x.id !== rc.id),
        societyBills: nextBills,
        invoices: nextInvoices,
        vouchers: (data.vouchers || []).filter((v) => !voucherIds.has(v.id)),
      },
      `Reversed Society Receipt ${rc.receiptNumber}`
    );
    showToast('success', `Receipt ${rc.receiptNumber} reversed and bank/bill balances updated.`);
  };

  // ── Handlers: Defaulter & IE CSV Exports ──────────────────────────────────────
  const handleExportDefaultersCsv = () => {
    const headers = [
      'Wing',
      'Unit No',
      'Member Name',
      'Mobile',
      'Ownership',
      'Opening Arrears',
      'Pending Bills',
      '0-30 Days',
      '31-60 Days',
      '61-90 Days',
      '90+ Days',
      'Accrued Late Fee',
      'Total Due',
      'Oldest Due Date',
    ];
    const rows = filteredDefaulters.map((r) => [
      r.wingName,
      r.unitNumber,
      r.memberName,
      r.mobile,
      r.ownershipType,
      r.openingArrears,
      r.currentPendingBills,
      r.bucket0to30,
      r.bucket31to60,
      r.bucket61to90,
      r.bucket90Plus,
      r.accruedLateFee,
      r.totalDue,
      r.oldestDueDate,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Society_Defaulter_Ageing_${defaulterAsOfDate}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ── Handlers: Settings & Maintenance Heads ────────────────────────────────────
  const canEditSocietySettings = permissions.canEditCompanySettings || permissions.canCreateEditVouchers;

  const handleSaveSocietySettings = (overrideSettings?: SocietySettings) => {
    if (!canEditSocietySettings) {
      showToast('error', 'Permission denied to modify Society Settings.');
      return;
    }
    const normalized = normalizeSocietySettings(overrideSettings || settingsDraft);
    const cycleMonths = getBillingFrequencyMonths(normalized.billingFrequency);
    const cycleThreshold = r2(normalized.gstThresholdMonthly * cycleMonths);
    setSettingsDraft(normalized);
    onUpdateData(
      {
        ...data,
        accounts: ensureSocietyAccounts(data.accounts || []),
        societySettings: normalized,
      },
      `Updated Society Settings (Billing: ${getBillingFrequencyLabel(normalized.billingFrequency)}, GST Applicable: ${normalized.gstApplicable ? 'Yes' : 'No'})`
    );
    showToast(
      'success',
      `Society Settings saved · Cycle: ${getBillingFrequencyLabel(normalized.billingFrequency)} · GST: ${
        normalized.gstApplicable
          ? `Yes (> ₹${cycleThreshold.toLocaleString('en-IN')} @ ${normalized.gstRate}%)`
          : 'No (0% Non-GST)'
      }`
    );
  };

  const handleQuickToggleGst = (gstEnabled: boolean) => {
    const next = { ...settingsDraft, gstApplicable: gstEnabled };
    setSettingsDraft(next);
    handleSaveSocietySettings(next);
  };

  const openAddHead = () => {
    setEditingHead(null);
    setHeadForm({
      name: '',
      code: '',
      calculationType: 'FIXED',
      rate: 0,
      applyTo: 'ALL',
      gstApplicable: false,
      hsnSacCode: '999598',
      linkedAccountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      isActive: true,
    });
    setShowHeadModal(true);
  };

  const openEditHead = (h: SocietyMaintenanceHead) => {
    setEditingHead(h);
    setHeadForm({
      name: h.name,
      code: h.code,
      calculationType: h.calculationType,
      rate: h.rate,
      applyTo: h.applyTo,
      gstApplicable: h.gstApplicable,
      hsnSacCode: h.hsnSacCode || '999598',
      linkedAccountId: h.linkedAccountId || SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      isActive: h.isActive,
    });
    setShowHeadModal(true);
  };

  const handleSaveHead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSocietySettings) return;
    const cleanName = headForm.name.trim();
    if (!cleanName) return;

    const matchedAcc = societyLedgerOptions.find((a) => a.id === headForm.linkedAccountId);
    const nextHead: SocietyMaintenanceHead = {
      id: editingHead ? editingHead.id : `soc_head_${Date.now()}`,
      name: cleanName,
      code: headForm.code.trim().toUpperCase() || cleanName.slice(0, 6).toUpperCase().replace(/\s+/g, '_'),
      calculationType: headForm.calculationType,
      rate: Math.max(0, Number(headForm.rate) || 0),
      applyTo: headForm.applyTo,
      gstApplicable: Boolean(headForm.gstApplicable),
      hsnSacCode: headForm.hsnSacCode.trim() || '999598',
      linkedAccountId: headForm.linkedAccountId,
      linkedAccountName: matchedAcc?.name || 'Society Maintenance Charges Income',
      isActive: headForm.isActive,
      sortOrder: editingHead ? editingHead.sortOrder : heads.length + 1,
    };

    const nextHeads = editingHead
      ? heads.map((h) => (h.id === editingHead.id ? nextHead : h))
      : [...heads, nextHead];

    onUpdateData(
      {
        ...data,
        accounts: ensureSocietyAccounts(data.accounts || []),
        societyMaintenanceHeads: nextHeads,
      },
      `${editingHead ? 'Updated' : 'Added'} Maintenance Head: ${cleanName}`
    );
    setShowHeadModal(false);
    showToast('success', `Maintenance Head "${cleanName}" saved.`);
  };

  const handleToggleHeadActive = (head: SocietyMaintenanceHead) => {
    if (!canEditSocietySettings) return;
    const nextHeads = heads.map((h) => (h.id === head.id ? { ...h, isActive: !h.isActive } : h));
    onUpdateData(
      { ...data, societyMaintenanceHeads: nextHeads },
      `${head.isActive ? 'Disabled' : 'Enabled'} Maintenance Head: ${head.name}`
    );
  };

  const handleDeleteHead = (head: SocietyMaintenanceHead) => {
    if (!permissions.canDeleteRecords) return;
    onUpdateData(
      { ...data, societyMaintenanceHeads: heads.filter((h) => h.id !== head.id) },
      `Deleted Maintenance Head: ${head.name}`
    );
    showToast('success', `Deleted Maintenance Head "${head.name}".`);
  };

  const handleRestoreDefaultHeads = () => {
    if (!canEditSocietySettings) return;
    const defaults = createDefaultSocietyMaintenanceHeads();
    onUpdateData(
      {
        ...data,
        accounts: ensureSocietyAccounts(data.accounts || []),
        societyMaintenanceHeads: defaults,
      },
      'Restored default Society Maintenance Heads'
    );
    showToast('success', 'Default Society Maintenance Heads loaded.');
  };

  const societyDisplayName = (settings.societyName || '').trim() || data.company?.name || 'Housing Society';

  const societyTabs: ModuleHeaderTab[] = [
    { id: 'billing', label: isHindi ? 'मेंटेनेंस बिलिंग' : 'Maintenance Billing', icon: FileText, badge: bills.length },
    { id: 'wings_members', label: isHindi ? 'विंग व सदस्य' : 'Wings & Members', icon: Users, badge: units.length },
    { id: 'receipts', label: isHindi ? 'रसीदें' : 'Receipts', icon: Receipt, badge: receipts.length },
    { id: 'reports', label: isHindi ? 'बकाया व ऑडिट' : 'Defaulters & Audit', icon: Landmark, badge: defaulterRows.length > 0 ? defaulterRows.length : undefined },
    { id: 'settings', label: isHindi ? 'सेटिंग्स व हेड्स' : 'Settings & Heads', icon: Settings },
  ];

  const societyActiveFilterCount =
    (memberSearch ? 1 : 0) +
    (wingFilter !== 'ALL' ? 1 : 0) +
    (ownershipFilter !== 'ALL' ? 1 : 0) +
    (billSearch ? 1 : 0) +
    (billMonthFilter !== 'ALL' ? 1 : 0) +
    (billStatusFilter !== 'ALL' ? 1 : 0) +
    (receiptSearch ? 1 : 0) +
    (defaulterWingFilter !== 'ALL' ? 1 : 0) +
    (defaulterSearch ? 1 : 0);

  return (
    <div className="w-full space-y-3 pb-8">
      <ModuleHeaderBar
        title={isHindi ? 'सोसाइटी प्रबंधन (RWA)' : 'Housing Society (RWA)'}
        badge={`${societyDisplayName} · ${settings.gstApplicable ? `GST ${settings.gstRate}%` : 'Non-GST'}`}
        tabs={societyTabs}
        activeTab={activeSubTab}
        onTabChange={(tabId) => setActiveSubTab(tabId as SocietySubTab)}
        isHindi={isHindi}
        activeFilterCount={societyActiveFilterCount}
        primaryActions={
          <div className="flex items-center gap-1.5">
            {permissions.canCreateEditTransactions && (
              <button
                type="button"
                onClick={() => openCollectModalForBill()}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>{isHindi ? 'रसीद' : 'Collect'}</span>
              </button>
            )}
            {permissions.canCreateEditMasters && (
              <button
                type="button"
                onClick={openAddUnit}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHindi ? 'फ्लैट' : 'Add Flat'}</span>
              </button>
            )}
          </div>
        }
        viewOptionsContent={
          <div className="space-y-3 text-xs">
            <div className="hv-elevated border border-[var(--border-subtle)] rounded-lg p-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-[var(--text-primary)] truncate">{societyDisplayName}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {getBillingFrequencyLabel(settings.billingFrequency, isHindi)} ·{' '}
                  {settings.gstApplicable ? `GST ${settings.gstRate}% (>₹${settings.gstThresholdMonthly})` : '0% Non-GST'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveSubTab('settings')}
                className="px-2 py-1 rounded bg-indigo-600/15 text-indigo-500 font-bold text-[11px] hover:bg-indigo-600/25 cursor-pointer shrink-0"
              >
                {isHindi ? 'सेटिंग्स' : 'Settings'}
              </button>
            </div>

            {activeSubTab === 'wings_members' && (
              <div className="space-y-2">
                <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">Search Flats & Members</label>
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search Flat, Member, Mobile..."
                  className="w-full hv-input border rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={wingFilter}
                    onChange={(e) => setWingFilter(e.target.value)}
                    className="hv-input border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="ALL">All Wings</option>
                    {wings.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                  <select
                    value={ownershipFilter}
                    onChange={(e) => setOwnershipFilter(e.target.value as 'ALL' | 'OWNER' | 'TENANT')}
                    className="hv-input border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="ALL">Owner & Tenant</option>
                    <option value="OWNER">Owner Only</option>
                    <option value="TENANT">Tenant Only</option>
                  </select>
                </div>
              </div>
            )}

            {activeSubTab === 'billing' && (
              <div className="space-y-2">
                <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">Filter Maintenance Bills</label>
                <input
                  type="text"
                  value={billSearch}
                  onChange={(e) => setBillSearch(e.target.value)}
                  placeholder="Bill No / Flat / Member..."
                  className="w-full hv-input border rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={billMonthFilter}
                    onChange={(e) => setBillMonthFilter(e.target.value)}
                    className="hv-input border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="ALL">All Periods</option>
                    {availableBillMonths.map((m) => (
                      <option key={m} value={m}>{formatBillingMonthLabel(m)}</option>
                    ))}
                  </select>
                  <select
                    value={billStatusFilter}
                    onChange={(e) => setBillStatusFilter(e.target.value)}
                    className="hv-input border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="ALL">All Status</option>
                    <option value="UNPAID">Unpaid</option>
                    <option value="PARTIAL">Partial</option>
                    <option value="PAID">Paid</option>
                  </select>
                </div>
              </div>
            )}

            {activeSubTab === 'receipts' && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">Search Receipts</label>
                <input
                  type="text"
                  value={receiptSearch}
                  onChange={(e) => setReceiptSearch(e.target.value)}
                  placeholder="Receipt No / Flat / Ref..."
                  className="w-full hv-input border rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </div>
            )}

            {activeSubTab === 'reports' && (
              <div className="space-y-2">
                <label className="block text-[11px] font-bold uppercase text-[var(--text-muted)]">Defaulters & Audit Scope</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="date"
                    value={defaulterAsOfDate}
                    onChange={(e) => setDefaulterAsOfDate(e.target.value)}
                    className="hv-input border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)]"
                  />
                  <select
                    value={defaulterWingFilter}
                    onChange={(e) => setDefaulterWingFilter(e.target.value)}
                    className="hv-input border rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    <option value="ALL">All Wings</option>
                    {wings.map((w) => (
                      <option key={w.id} value={w.name}>{w.name}</option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={defaulterSearch}
                  onChange={(e) => setDefaulterSearch(e.target.value)}
                  placeholder="Search Unit / Member..."
                  className="w-full hv-input border rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </div>
            )}

            <div className="pt-2 border-t border-[var(--border-primary)] flex flex-wrap gap-1.5">
              {permissions.canImportData && (
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="flex-1 px-2.5 py-1.5 rounded-lg hv-elevated border text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Import CSV</span>
                </button>
              )}
              {permissions.canExportData && (
                <button
                  type="button"
                  onClick={activeSubTab === 'reports' ? handleExportDefaultersCsv : handleExportMembersCsv}
                  className="flex-1 px-2.5 py-1.5 rounded-lg hv-elevated border text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{activeSubTab === 'reports' ? 'Ageing CSV' : 'Members CSV'}</span>
                </button>
              )}
              {societyActiveFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMemberSearch('');
                    setWingFilter('ALL');
                    setOwnershipFilter('ALL');
                    setBillSearch('');
                    setBillMonthFilter('ALL');
                    setBillStatusFilter('ALL');
                    setReceiptSearch('');
                    setDefaulterWingFilter('ALL');
                    setDefaulterSearch('');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg hv-pill-rose border text-xs font-bold cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        }
      />

      {/* Toast Notice */}
      {notice && (
        <div
          className={`px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer opacity-75 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Slim 1-Row KPI Summary Strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setActiveSubTab('wings_members')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-600 dark:text-slate-300 font-medium">
            <span className="truncate">{isHindi ? 'विंग व सक्रिय फ्लैट्स' : 'Wings & Active Flats'}</span>
            <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          </div>
          <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-0.5 font-mono tabular-nums truncate">
            {activeUnitsCount} <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">({wings.length}W · {units.filter((u) => u.ownershipType === 'TENANT').length}R)</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('reports')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-600 dark:text-slate-300 font-medium">
            <span className="truncate">{isHindi ? 'बकाया मेंटेनेंस (Dues)' : 'Pending Member Dues'}</span>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>
          <p className="text-sm sm:text-base font-bold text-amber-800 dark:text-amber-300 mt-0.5 font-mono tabular-nums truncate">
            {formatCurrency(incomeExpenseReport.totalPendingReceivables, currency)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('reports')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-600 dark:text-slate-300 font-medium">
            <span className="truncate">{isHindi ? 'सिंकिंग व रिपेयर रिजर्व' : 'Sinking & Repair Reserve'}</span>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <p className="text-sm sm:text-base font-bold text-emerald-700 dark:text-emerald-300 mt-0.5 font-mono tabular-nums truncate">
            {formatCurrency(incomeExpenseReport.totalSocietyReserves, currency)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('receipts')}
          className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-500 shadow-xs py-2 px-3 min-w-0 overflow-hidden text-left transition cursor-pointer"
        >
          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-600 dark:text-slate-300 font-medium">
            <span className="truncate">{isHindi ? 'कुल संग्रह बनाम बिलिंग' : 'Collected vs Billed'}</span>
            <IndianRupee className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
          </div>
          <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-0.5 font-mono tabular-nums truncate">
            {formatCurrency(incomeExpenseReport.totalCollectedInPeriod, currency)}
          </p>
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: WINGS & MEMBERS MASTER                                              */}
      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'wings_members' && (
        <div className="space-y-5">
          {/* Wings Strip */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {isHindi ? 'विंग / ब्लॉक / टावर मास्टर' : 'Wings / Blocks Master'}
              </h2>
              {permissions.canCreateEditMasters && (
                <button
                  type="button"
                  onClick={openAddWing}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'नया विंग जोड़ें' : 'Add Wing / Block'}</span>
                </button>
              )}
            </div>

            {wings.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                No wings created yet. Add a Wing (e.g., Wing A, Tower B) or import members via CSV/Excel.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2.5">
                {wings.map((w) => {
                  const unitCount = units.filter((u) => u.wingId === w.id).length;
                  return (
                    <div
                      key={w.id}
                      className="hv-elevated border rounded-xl px-3.5 py-2 flex items-center gap-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[var(--text-primary)]">
                          {w.name} <span className="font-mono text-[var(--text-muted)]">({w.code})</span>
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {unitCount} Units · {w.totalFloors} Floors
                        </p>
                      </div>
                      {permissions.canCreateEditMasters && (
                        <button
                          type="button"
                          onClick={() => openEditWing(w)}
                          className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          title="Edit Wing"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {permissions.canDeleteRecords && (
                        <button
                          type="button"
                          onClick={() => handleDeleteWing(w)}
                          className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                          title="Delete Wing"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Members Filter & Bulk Import Controls */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder={isHindi ? 'फ्लैट नं., नाम या मोबाइल खोजें...' : 'Search Flat, Member, Mobile...'}
                    className="w-full hv-input border rounded-xl pl-9 pr-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                </div>

                <select
                  value={wingFilter}
                  onChange={(e) => setWingFilter(e.target.value)}
                  className="hv-input border rounded-xl px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="ALL">All Wings</option>
                  {wings.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>

                <select
                  value={ownershipFilter}
                  onChange={(e) => setOwnershipFilter(e.target.value as 'ALL' | 'OWNER' | 'TENANT')}
                  className="hv-input border rounded-xl px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="ALL">Owner & Tenant</option>
                  <option value="OWNER">Owner Only</option>
                  <option value="TENANT">Tenant / Rented</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {permissions.canImportData && (
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl hv-elevated border hover:bg-[var(--hover-surface)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{isHindi ? 'CSV/Excel इम्पोर्ट' : 'Import CSV / Excel'}</span>
                  </button>
                )}
                {permissions.canExportData && (
                  <button
                    type="button"
                    onClick={handleExportMembersCsv}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl hv-elevated border hover:bg-[var(--hover-surface)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Export CSV</span>
                  </button>
                )}
                {permissions.canCreateEditMasters && (
                  <button
                    type="button"
                    onClick={openAddUnit}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'नया फ्लैट/सदस्य' : 'Add Member Unit'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Members Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto max-h-[65vh]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <tr className="text-slate-700 dark:text-slate-300">
                    <th className="py-2.5 px-3 font-semibold">Wing & Unit</th>
                    <th className="py-2.5 px-3 font-semibold">Member Details</th>
                    <th className="py-2.5 px-3 font-semibold">Occupancy</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Area / Parking</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Opening Arrears</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      {settings.billingFrequency === 'MONTHLY'
                        ? 'Est. Monthly Bill'
                        : `Est. ${getBillingFrequencyMonths(settings.billingFrequency)}M Cycle Bill`}
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                  {filteredUnits.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                        No flat/unit members found. Add units manually or bulk import from CSV/Excel.
                      </td>
                    </tr>
                  ) : (
                    filteredUnits.map((u) => {
                      const est = computeUnitMaintenanceCharges(u, heads, settings);
                      return (
                        <tr
                          key={u.id}
                          onClick={() => setDetailUnit(u)}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer"
                        >
                          <td className="py-3 px-3">
                            <p className="font-bold text-indigo-700 dark:text-indigo-300 hover:underline">{u.unitNumber}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {u.wingName} · Fl {u.floor} · {u.unitType}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-slate-900 dark:text-white">{u.memberName}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {[u.mobile, u.email].filter(Boolean).join(' · ') || 'No contact'}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`text-[11px] font-semibold ${
                                u.ownershipType === 'TENANT' ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {u.ownershipType === 'TENANT' ? 'Tenant (Non-Occ.)' : 'Owner'}
                            </span>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {u.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300">
                            <p>{u.areaSqFt} Sq.Ft.</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {u.parkingSlots} Slot{u.parkingSlots === 1 ? '' : 's'}
                              {u.vehicleNumbers ? ` · ${u.vehicleNumbers}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right font-medium text-slate-900 dark:text-white">
                            {formatCurrency(u.openingArrears || 0, currency)}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {formatCurrency(est.grandTotal, currency)}
                            </p>
                            {settings.gstApplicable && est.gstApplied && (
                              <p className="text-[10px] text-indigo-700 dark:text-indigo-300">Incl. {est.gstRate}% GST</p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <RowActionsMenu
                              label={isHindi ? 'एक्शन' : 'Actions'}
                              items={[
                                {
                                  id: 'view-unit',
                                  label: isHindi ? 'सदस्य लेजर देखें' : 'View Member Details',
                                  icon: <Users className="w-3.5 h-3.5" />,
                                  variant: 'primary',
                                  onClick: () => setDetailUnit(u),
                                },
                                {
                                  id: 'edit-unit',
                                  label: isHindi ? 'यूनिट संपादित करें' : 'Edit Member Unit',
                                  icon: <Edit3 className="w-3.5 h-3.5" />,
                                  hidden: !permissions.canCreateEditMasters,
                                  onClick: () => openEditUnit(u),
                                },
                                {
                                  id: 'delete-unit',
                                  label: isHindi ? 'यूनिट हटाएँ' : 'Delete Member Unit',
                                  icon: <Trash2 className="w-3.5 h-3.5" />,
                                  variant: 'danger',
                                  dividerBefore: true,
                                  hidden: !permissions.canDeleteRecords,
                                  onClick: () => handleDeleteUnit(u),
                                },
                              ] as RowActionItem[]}
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: MONTHLY BILLING & ONE-CLICK BULK GENERATOR                          */}
      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'billing' && (
        <div className="space-y-5">
          {/* Bulk Generator Card */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-indigo-400" />
                  <span>
                    {isHindi
                      ? 'एक-क्लिक मेंटेनेंस बिल जेनरेटर (मासिक / त्रैमासिक / वार्षिक)'
                      : 'One-Click Bulk Maintenance Bill Generator'}
                  </span>
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
                  {settings.gstApplicable
                    ? `Society GST ON: 18% GST applies when ${activePeriodInfo.months}M charges exceed ₹${r2(settings.gstThresholdMonthly * activePeriodInfo.months).toLocaleString('en-IN')} (₹${settings.gstThresholdMonthly.toLocaleString('en-IN')}/mo × ${activePeriodInfo.months}).`
                    : 'Society GST OFF: All maintenance bills generate strictly 0% Non-GST regardless of amount.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowBulkPreview((p) => !p)}
                className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 cursor-pointer self-start lg:self-auto"
              >
                {showBulkPreview ? 'Hide Calculation Preview' : `Preview ${bulkCandidateUnits.length} Unbilled Units`}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'बिलिंग चक्र (Cycle)' : 'Billing Frequency'}
                </label>
                <select
                  value={bulkBillingFrequency}
                  onChange={(e) => handleFrequencyChange(e.target.value as SocietyBillingFrequency)}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="MONTHLY">Monthly (1×)</option>
                  <option value="QUARTERLY">Quarterly (3×)</option>
                  <option value="HALF_YEARLY">Half-Yearly (6×)</option>
                  <option value="YEARLY">Yearly (12×)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  {bulkBillingFrequency === 'MONTHLY'
                    ? 'Billing Month'
                    : bulkBillingFrequency === 'QUARTERLY'
                      ? 'Billing Quarter'
                      : bulkBillingFrequency === 'HALF_YEARLY'
                        ? 'Half-Year Period'
                        : 'Financial Year'}
                </label>
                {bulkBillingFrequency === 'MONTHLY' ? (
                  <input
                    type="month"
                    value={activePeriodInfo.startMonth}
                    onChange={(e) => handleMonthChange(e.target.value)}
                    className="w-full hv-input border rounded-xl px-3 py-2 text-xs text-[var(--text-primary)]"
                  />
                ) : (
                  <select
                    value={activePeriodInfo.key}
                    onChange={(e) => handleMonthChange(e.target.value)}
                    className="w-full hv-input border rounded-xl px-3 py-2 text-xs text-[var(--text-primary)]"
                  >
                    {bulkPeriodOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  Bill Date
                </label>
                <input
                  type="date"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                  Target Wing
                </label>
                <select
                  value={bulkWingId}
                  onChange={(e) => setBulkWingId(e.target.value)}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="ALL">All Active Wings ({units.filter((u) => u.status === 'ACTIVE').length})</option>
                  {wings.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!permissions.canCreateEditTransactions || bulkCandidateUnits.length === 0}
                onClick={handleBulkGenerateBills}
                className="w-full px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
              >
                {isHindi
                  ? `बिल बनाएं (${bulkCandidateUnits.length})`
                  : `Generate ${bulkCandidateUnits.length} ${
                      bulkBillingFrequency === 'QUARTERLY'
                        ? 'Quarterly'
                        : bulkBillingFrequency === 'HALF_YEARLY'
                          ? 'Half-Yearly'
                          : bulkBillingFrequency === 'YEARLY'
                            ? 'Yearly'
                            : 'Monthly'
                    } Bills`}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs text-[var(--text-secondary)] tabular-nums">
              <span>
                Pending for <strong>{activePeriodInfo.label}</strong> ({activePeriodInfo.months}× cycle):{' '}
                <strong className="text-[var(--text-primary)]">{bulkCandidateUnits.length}</strong> units · Estimated
                Total: <strong className="text-[var(--text-primary)]">{formatCurrency(bulkTotals.grandTotal, currency)}</strong>
                {settings.gstApplicable
                  ? ` · GST Applied Units (> ₹${r2(settings.gstThresholdMonthly * activePeriodInfo.months).toLocaleString('en-IN')}): ${bulkTotals.gstTriggeredUnits}`
                  : ' · Non-GST Mode (0% Tax)'}
              </span>
            </div>

            {showBulkPreview && bulkPreviewRows.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto max-h-[55vh] mt-3">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                    <tr className="text-[var(--text-secondary)]">
                      <th className="py-2 px-2">Unit</th>
                      <th className="py-2 px-2">Member</th>
                      <th className="py-2 px-2 text-right">Charges</th>
                      {settings.gstApplicable && <th className="py-2 px-2 text-right">GST</th>}
                      <th className="py-2 px-2 text-right">Bill Total</th>
                      <th className="py-2 px-2">Tax Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                    {bulkPreviewRows.map(({ unit, breakdown }) => (
                      <tr key={unit.id}>
                        <td className="py-2 px-2 font-semibold text-[var(--text-primary)]">
                          {unit.wingName} · {unit.unitNumber}
                        </td>
                        <td className="py-2 px-2 text-[var(--text-secondary)]">
                          {unit.memberName} ({unit.ownershipType})
                        </td>
                        <td className="py-2 px-2 text-right">{formatCurrency(breakdown.currentChargesTotal, currency)}</td>
                        {settings.gstApplicable && (
                          <td className="py-2 px-2 text-right">{formatCurrency(breakdown.totalTax, currency)}</td>
                        )}
                        <td className="py-2 px-2 text-right font-bold text-[var(--text-primary)]">
                          {formatCurrency(breakdown.grandTotal, currency)}
                        </td>
                        <td className="py-2 px-2 text-[11px] text-[var(--text-muted)]">{breakdown.gstReason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Bills Register */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {isHindi ? 'मेंटेनेंस बिल रजिस्टर' : 'Maintenance Bills Register'}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={billSearch}
                    onChange={(e) => setBillSearch(e.target.value)}
                    placeholder="Bill No / Flat / Member..."
                    className="hv-input border rounded-xl pl-8 pr-3 py-1.5 text-xs text-[var(--text-primary)]"
                  />
                </div>
                <select
                  value={billMonthFilter}
                  onChange={(e) => setBillMonthFilter(e.target.value)}
                  className="hv-input border rounded-xl px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="ALL">All Billing Periods</option>
                  {availableBillMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatBillingMonthLabel(m)}
                    </option>
                  ))}
                </select>
                <select
                  value={billStatusFilter}
                  onChange={(e) => setBillStatusFilter(e.target.value)}
                  className="hv-input border rounded-xl px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="ALL">All Status</option>
                  <option value="UNPAID">Unpaid</option>
                  <option value="PARTIAL">Partial</option>
                  <option value="PAID">Paid</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto max-h-[65vh]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <tr className="text-slate-700 dark:text-slate-300">
                    <th className="py-2.5 px-3 font-semibold">Bill No. &amp; Period</th>
                    <th className="py-2.5 px-3 font-semibold">Flat &amp; Member</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Charges</th>
                    {showBillGstColumn && <th className="py-2.5 px-3 font-semibold text-right">GST</th>}
                    <th className="py-2.5 px-3 font-semibold text-right">Bill Total</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Paid / Due</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                  {filteredBills.length === 0 ? (
                    <tr>
                      <td colSpan={showBillGstColumn ? 8 : 7} className="py-10 text-center text-slate-500 dark:text-slate-400">
                        No maintenance bills match your filter. Use the Bulk Generator above to create bills.
                      </td>
                    </tr>
                  ) : (
                    filteredBills.map((bill) => {
                      const due = Math.max(0, r2((bill.grandTotal || 0) - (bill.amountPaid || 0)));
                      const lfInfo = calculateLateFeeForBill(bill, settings, todayIso);
                      const periodLabel = formatBillingMonthLabel(
                        bill.billingMonth,
                        bill.billingFrequency,
                        bill.billingPeriodLabel
                      );
                      const cycleMonths = bill.billingMonths || getBillingFrequencyMonths(bill.billingFrequency);
                      const whatsappUrl = buildSocietyWhatsAppReminderUrl({
                        societyName: societyDisplayName,
                        memberName: bill.memberName,
                        mobile: bill.mobile,
                        unitLabel: `${bill.wingName} - ${bill.unitNumber}`,
                        totalDue: r2(due + lfInfo.lateFeeAmount + (bill.previousArrears || 0)),
                        dueDate: bill.dueDate,
                        billNumber: bill.billNumber,
                        billingPeriodLabel: periodLabel,
                        upiId: settings.upiId || data.company?.upiId,
                        isHindi,
                      });
                      const matchedUnit = units.find((u) => u.id === bill.unitId);

                      return (
                        <tr
                          key={bill.id}
                          onClick={() => setPrintPreviewState({ mode: 'BILL', bill })}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer"
                        >
                          <td className="py-3 px-3">
                            <p className="font-mono font-bold text-indigo-700 dark:text-indigo-300 hover:underline">{bill.billNumber}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {periodLabel}
                              {cycleMonths > 1 ? ` (${cycleMonths}M)` : ''} · Due {bill.dueDate}
                            </p>
                          </td>
                          <td className="py-3 px-3" onClick={(e) => { if (matchedUnit) { e.stopPropagation(); setDetailUnit(matchedUnit); } }}>
                            <p className="font-semibold text-slate-900 dark:text-white hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline">
                              {bill.wingName} · {bill.unitNumber}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{bill.memberName}</p>
                          </td>
                          <td className="py-3 px-3 text-right text-slate-900 dark:text-slate-100">
                            {formatCurrency(bill.currentChargesTotal, currency)}
                          </td>
                          {showBillGstColumn && (
                            <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-300">
                              {bill.gstApplied ? formatCurrency(bill.totalTax, currency) : '0 (Exempt)'}
                            </td>
                          )}
                          <td className="py-3 px-3 text-right">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {formatCurrency(bill.grandTotal, currency)}
                            </p>
                            {bill.previousArrears > 0 && (
                              <p className="text-[10px] text-amber-800 dark:text-amber-300">
                                +Arrears {formatCurrency(bill.previousArrears, currency)}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <p className="text-emerald-700 dark:text-emerald-300">Paid: {formatCurrency(bill.amountPaid, currency)}</p>
                            {due > 0 && (
                              <p className="font-semibold text-amber-800 dark:text-amber-300">Due: {formatCurrency(due, currency)}</p>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`text-[11px] font-bold ${
                                bill.status === 'PAID'
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : bill.status === 'PARTIAL'
                                    ? 'text-amber-800 dark:text-amber-300'
                                    : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {bill.status}
                            </span>
                            {lfInfo.lateFeeAmount > 0 && (
                              <p className="text-[10px] text-rose-700 dark:text-rose-300">
                                +{formatCurrency(lfInfo.lateFeeAmount, currency)} Late Fee
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <RowActionsMenu
                              label={isHindi ? 'एक्शन' : 'Actions'}
                              items={[
                                {
                                  id: 'collect',
                                  label: isHindi ? 'भुगतान लें (Collect)' : 'Collect Payment',
                                  icon: <IndianRupee className="w-3.5 h-3.5" />,
                                  variant: 'success',
                                  hidden: !(due > 0.01 && permissions.canCreateEditTransactions),
                                  onClick: () => openCollectModalForBill(bill),
                                },
                                {
                                  id: 'print-bill',
                                  label: isHindi ? 'देखें / प्रिंट PDF बिल' : 'View / Print PDF Bill',
                                  icon: <Printer className="w-3.5 h-3.5" />,
                                  variant: 'primary',
                                  onClick: () => setPrintPreviewState({ mode: 'BILL', bill }),
                                },
                                {
                                  id: 'whatsapp',
                                  label: isHindi ? 'व्हाट्सऐप रिमाइंडर भेजें' : 'Send WhatsApp Reminder',
                                  icon: <MessageCircle className="w-3.5 h-3.5" />,
                                  variant: 'success',
                                  hidden: !(due > 0.01),
                                  onClick: () => {
                                    const link = document.createElement('a');
                                    link.href = whatsappUrl;
                                    link.target = '_blank';
                                    link.rel = 'noopener noreferrer';
                                    document.body.appendChild(link);
                                    link.click();
                                    document.body.removeChild(link);
                                  },
                                },
                                {
                                  id: 'delete-bill',
                                  label: isHindi ? 'बिल हटाएँ' : 'Delete Bill',
                                  icon: <Trash2 className="w-3.5 h-3.5" />,
                                  variant: 'danger',
                                  dividerBefore: true,
                                  hidden: !permissions.canDeleteRecords,
                                  onClick: () => handleDeleteBill(bill),
                                },
                              ] as RowActionItem[]}
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: RECEIPTS & COLLECTION                                               */}
      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'receipts' && (
        <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {isHindi ? 'मेंटेनेंस संग्रह व रसीद रजिस्टर' : 'Maintenance Receipts & Bank Collection Register'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Every receipt posts to Cash/Bank Ledgers and is automatically synced with Bank Reconciliation (BRS).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={receiptSearch}
                  onChange={(e) => setReceiptSearch(e.target.value)}
                  placeholder="Receipt No / Flat / Ref..."
                  className="hv-input border rounded-xl pl-8 pr-3 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </div>
              {permissions.canCreateEditTransactions && (
                <button
                  type="button"
                  onClick={() => openCollectModalForBill()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'नई रसीद बनाएं' : 'Record Receipt'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto max-h-[65vh]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                <tr className="text-slate-700 dark:text-slate-300">
                  <th className="py-2.5 px-3 font-semibold">Receipt No & Date</th>
                  <th className="py-2.5 px-3 font-semibold">Unit & Member</th>
                  <th className="py-2.5 px-3 font-semibold">Bill & Month</th>
                  <th className="py-2.5 px-3 font-semibold">Mode & Deposit Ledger</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Principal</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Late Fee</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Total Received</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                {filteredReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500 dark:text-slate-400">
                      No maintenance receipts recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredReceipts.map((rc) => {
                    const matchedBill = bills.find((b) => b.id === rc.billId);
                    const matchedUnit = units.find((u) => u.id === rc.unitId);
                    return (
                      <tr
                        key={rc.id}
                        onClick={() => { if (matchedBill) setPrintPreviewState({ mode: 'RECEIPT', bill: matchedBill, receipt: rc }); }}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/60 transition ${matchedBill ? 'cursor-pointer' : ''}`}
                      >
                        <td className="py-3 px-3">
                          <p className="font-mono font-bold text-indigo-700 dark:text-indigo-300 hover:underline">{rc.receiptNumber}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{rc.date}</p>
                        </td>
                        <td className="py-3 px-3" onClick={(e) => { if (matchedUnit) { e.stopPropagation(); setDetailUnit(matchedUnit); } }}>
                          <p className="font-semibold text-slate-900 dark:text-white hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline">
                            {rc.wingName} · {rc.unitNumber}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{rc.memberName}</p>
                        </td>
                        <td className="py-3 px-3" onClick={(e) => { if (matchedBill) { e.stopPropagation(); setPrintPreviewState({ mode: 'BILL', bill: matchedBill }); } }}>
                          <p className="font-mono text-indigo-700 dark:text-indigo-300 hover:underline">{rc.billNumber}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatBillingMonthLabel(
                              rc.billingMonth,
                              rc.billingFrequency || matchedBill?.billingFrequency,
                              rc.billingPeriodLabel || matchedBill?.billingPeriodLabel
                            )}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {rc.paymentMode.replace('_', ' ')} · {rc.depositAccountName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {rc.referenceNo ? `Ref: ${rc.referenceNo}` : 'BRS Synced Voucher'}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right text-slate-900 dark:text-slate-100">{formatCurrency(rc.amount, currency)}</td>
                        <td className="py-3 px-3 text-right text-amber-800 dark:text-amber-300">
                          {rc.lateFeeCollected > 0 ? formatCurrency(rc.lateFeeCollected, currency) : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-emerald-700 dark:text-emerald-300">
                          {formatCurrency(rc.totalReceived, currency)}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <RowActionsMenu
                            label={isHindi ? 'एक्शन' : 'Actions'}
                            items={[
                              {
                                id: 'print-receipt',
                                label: isHindi ? 'रसीद देखें / प्रिंट PDF' : 'View / Download PDF Receipt',
                                icon: <Printer className="w-3.5 h-3.5" />,
                                variant: 'primary',
                                hidden: !matchedBill,
                                onClick: () => {
                                  if (matchedBill) {
                                    setPrintPreviewState({ mode: 'RECEIPT', bill: matchedBill, receipt: rc });
                                  }
                                },
                              },
                              {
                                id: 'reverse-receipt',
                                label: isHindi ? 'रसीद रद्द करें (Reverse)' : 'Reverse Receipt',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                variant: 'danger',
                                dividerBefore: true,
                                hidden: !permissions.canDeleteRecords,
                                onClick: () => handleDeleteReceipt(rc),
                              },
                            ] as RowActionItem[]}
                          />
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

      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {/* TAB 4: DEFAULTERS AGEING & SINKING FUND / INCOME-EXPENDITURE REPORTS       */}
      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'reports' && (
        <div className="space-y-6">
          {/* Member Dues & Defaulter Ageing Report */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  {isHindi ? 'बकाया व डिफॉल्टर एजिंग रिपोर्ट (WhatsApp रिमाइंडर सहित)' : 'Member Dues & Defaulter Ageing Report'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Tracks opening arrears, pending bills by overdue buckets (0–30, 31–60, 61–90, 90+ days), and accrued late fees.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={defaulterAsOfDate}
                  onChange={(e) => setDefaulterAsOfDate(e.target.value)}
                  className="hv-input border rounded-xl px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <select
                  value={defaulterWingFilter}
                  onChange={(e) => setDefaulterWingFilter(e.target.value)}
                  className="hv-input border rounded-xl px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="ALL">All Wings</option>
                  {wings.map((w) => (
                    <option key={w.id} value={w.name}>
                      {w.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={defaulterSearch}
                  onChange={(e) => setDefaulterSearch(e.target.value)}
                  placeholder="Search Unit / Member..."
                  className="hv-input border rounded-xl px-3 py-1.5 text-xs text-[var(--text-primary)]"
                />
                {permissions.canExportData && (
                  <button
                    type="button"
                    onClick={handleExportDefaultersCsv}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl hv-elevated border hover:bg-[var(--hover-surface)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Export Ageing CSV</span>
                  </button>
                )}
              </div>
            </div>

            {/* Ageing Buckets Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs tabular-nums">
              {[
                { label: '0–30 Days', val: defaulterTotals.b0_30, cls: 'text-slate-900 dark:text-white' },
                { label: '31–60 Days', val: defaulterTotals.b31_60, cls: 'text-amber-800 dark:text-amber-300' },
                { label: '61–90 Days', val: defaulterTotals.b61_90, cls: 'text-orange-700 dark:text-orange-300' },
                { label: '90+ / Opening', val: defaulterTotals.b90Plus, cls: 'text-rose-700 dark:text-rose-300' },
                { label: 'Accrued Late Fee', val: defaulterTotals.lateFee, cls: 'text-rose-700 dark:text-rose-300' },
                { label: 'Total Recoverable', val: defaulterTotals.totalDue, cls: 'text-emerald-700 dark:text-emerald-300 font-bold' },
              ].map((b) => (
                <div key={b.label} className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{b.label}</p>
                  <p className={`text-sm font-bold mt-0.5 truncate ${b.cls}`}>{formatCurrency(b.val, currency)}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto max-h-[65vh]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <tr className="text-slate-700 dark:text-slate-300">
                    <th className="py-2.5 px-3 font-semibold">Unit & Member</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Opening</th>
                    <th className="py-2.5 px-3 font-semibold text-right">0–30d</th>
                    <th className="py-2.5 px-3 font-semibold text-right">31–60d</th>
                    <th className="py-2.5 px-3 font-semibold text-right">61–90d</th>
                    <th className="py-2.5 px-3 font-semibold text-right">90+d</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Late Fee</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total Due</th>
                    <th className="py-2.5 px-3 font-semibold text-right">WhatsApp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                  {filteredDefaulters.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-emerald-700 dark:text-emerald-300 font-medium">
                        Zero pending member dues as of {defaulterAsOfDate}. All units are clear!
                      </td>
                    </tr>
                  ) : (
                    filteredDefaulters.map((row) => {
                      const waUrl = buildSocietyWhatsAppReminderUrl({
                        societyName: societyDisplayName,
                        memberName: row.memberName,
                        mobile: row.mobile,
                        unitLabel: `${row.wingName} - ${row.unitNumber}`,
                        totalDue: row.totalDue,
                        dueDate: row.oldestDueDate,
                        upiId: settings.upiId || data.company?.upiId,
                        isHindi,
                      });
                      const firstUnpaidBill = bills.find(
                        (b) => b.unitId === row.unitId && b.status !== 'CANCELLED' && b.status !== 'PAID'
                      );
                      const matchedUnit = units.find((u) => u.id === row.unitId);
                      return (
                        <tr
                          key={row.unitId}
                          onClick={() => { if (matchedUnit) setDetailUnit(matchedUnit); }}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/60 transition ${matchedUnit ? 'cursor-pointer' : ''}`}
                        >
                          <td className="py-2.5 px-3">
                            <p className="font-bold text-indigo-700 dark:text-indigo-300 hover:underline">
                              {row.wingName} · {row.unitNumber}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {row.memberName} {row.mobile ? `· ${row.mobile}` : ''}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 text-right">{formatCurrency(row.openingArrears, currency)}</td>
                          <td className="py-2.5 px-3 text-right">{formatCurrency(row.bucket0to30, currency)}</td>
                          <td className="py-2.5 px-3 text-right">{formatCurrency(row.bucket31to60, currency)}</td>
                          <td className="py-2.5 px-3 text-right">{formatCurrency(row.bucket61to90, currency)}</td>
                          <td className="py-2.5 px-3 text-right text-rose-700 dark:text-rose-300">
                            {formatCurrency(row.bucket90Plus - row.openingArrears, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-amber-800 dark:text-amber-300">
                            {formatCurrency(row.accruedLateFee, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-rose-700 dark:text-rose-300">
                            {formatCurrency(row.totalDue, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-1.5">
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold whitespace-nowrap"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>Remind</span>
                              </a>
                              {firstUnpaidBill && permissions.canCreateEditTransactions && (
                                <button
                                  type="button"
                                  onClick={() => openCollectModalForBill(firstUnpaidBill)}
                                  className="px-2 py-1 rounded-lg hv-elevated border text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer"
                                >
                                  Pay
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Sinking Fund & Income-Expenditure Statement */}
          <div id="society-income-expenditure-sheet" className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  {isHindi
                    ? 'सिंकिंग फंड और आय-व्यय विवरण (Income & Expenditure Statement)'
                    : 'Sinking Fund & Income-Expenditure Statement'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Society Audit Statement per Co-operative Housing Society accounting standards (Reserves separated from Revenue).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 no-print">
                <input
                  type="date"
                  value={reportFromDate}
                  onChange={(e) => setReportFromDate(e.target.value)}
                  className="hv-input border rounded-xl px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <span className="text-xs text-[var(--text-muted)]">to</span>
                <input
                  type="date"
                  value={reportToDate}
                  onChange={(e) => setReportToDate(e.target.value)}
                  className="hv-input border rounded-xl px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() =>
                    printDomElement('society-income-expenditure-sheet', {
                      paperSize: 'A4',
                      orientation: 'portrait',
                      title: `${societyDisplayName}_Income_Expenditure`,
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Audit Statement</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 tabular-nums">
              {/* Expenditure Column */}
              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2 min-w-0 overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">Expenditure</h3>
                  <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                    {formatCurrency(incomeExpenseReport.totalExpense, currency)}
                  </span>
                </div>
                {incomeExpenseReport.expenseLines.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No expense vouchers recorded in this period.</p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {incomeExpenseReport.expenseLines.map((line) => (
                      <div key={line.accountId} className="flex justify-between gap-2">
                        <span className="text-slate-900 dark:text-slate-100 truncate">
                          {line.accountName} <span className="text-slate-500 dark:text-slate-400 font-mono">({line.code})</span>
                        </span>
                        <span className="font-semibold shrink-0">{formatCurrency(line.amount, currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Income Column */}
              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2 min-w-0 overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Income</h3>
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {formatCurrency(incomeExpenseReport.totalIncome, currency)}
                  </span>
                </div>
                {incomeExpenseReport.incomeLines.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">No revenue posted in this period.</p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {incomeExpenseReport.incomeLines.map((line) => (
                      <div key={line.accountId} className="flex justify-between gap-2">
                        <span className="text-slate-900 dark:text-slate-100 truncate">
                          {line.accountName} <span className="text-slate-500 dark:text-slate-400 font-mono">({line.code})</span>
                        </span>
                        <span className="font-semibold shrink-0">{formatCurrency(line.amount, currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Net Surplus + Sinking & Repair Fund Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 min-w-0 overflow-hidden">
                <p className="text-slate-600 dark:text-slate-300 truncate">Net Surplus / (Deficit)</p>
                <p
                  className={`text-base font-bold mt-1 truncate ${
                    incomeExpenseReport.netSurplusDeficit >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {formatCurrency(incomeExpenseReport.netSurplusDeficit, currency)}
                </p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 min-w-0 overflow-hidden">
                <p className="text-slate-600 dark:text-slate-300 truncate">Sinking Fund Balance (Reserve)</p>
                <p className="text-base font-bold text-indigo-700 dark:text-indigo-300 mt-1 truncate">
                  {formatCurrency(incomeExpenseReport.sinkingFundBalance, currency)}
                </p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3 min-w-0 overflow-hidden">
                <p className="text-slate-600 dark:text-slate-300 truncate">Repair & Maintenance Fund (Reserve)</p>
                <p className="text-base font-bold text-sky-700 dark:text-sky-300 mt-1 truncate">
                  {formatCurrency(incomeExpenseReport.repairFundBalance, currency)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {/* TAB 5: SOCIETY SETTINGS (GST YES/NO TOGGLE) & MAINTENANCE HEADS            */}
      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'settings' && (
        <div className="space-y-6">
          {/* Society GST Applicability Card (Yes / No Toggle) */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  {isHindi
                    ? 'सोसाइटी GST लागू स्थिति (GST Applicable: Yes / No)'
                    : 'Society GST Applicability (GST Applicable: Yes / No)'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-2xl">
                  Small or unregistered Housing Societies collect 0% Non-GST bills regardless of amount. Registered RWAs
                  (turnover &gt; ₹20 Lakh) charge 18% GST only when a member&apos;s monthly maintenance exceeds ₹7,500.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!canEditSocietySettings}
                  onClick={() => handleQuickToggleGst(false)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    !settingsDraft.gstApplicable
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  No (0% Non-GST Bills)
                </button>
                <button
                  type="button"
                  disabled={!canEditSocietySettings}
                  onClick={() => handleQuickToggleGst(true)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    settingsDraft.gstApplicable
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Yes (18% GST &gt; ₹7,500)
                </button>
              </div>
            </div>

            {/* General & Late Fee Settings Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t text-xs">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Society Official Name</label>
                <input
                  type="text"
                  disabled={!canEditSocietySettings}
                  value={settingsDraft.societyName}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, societyName: e.target.value }))}
                  placeholder={data.company?.name || 'e.g. Gokul Dham CHS Ltd.'}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Registration No.</label>
                <input
                  type="text"
                  disabled={!canEditSocietySettings}
                  value={settingsDraft.registrationNumber}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, registrationNumber: e.target.value }))}
                  placeholder="e.g. MUM/HSG/TC/1245/2018"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Society UPI ID (for QR)</label>
                <input
                  type="text"
                  disabled={!canEditSocietySettings}
                  value={settingsDraft.upiId}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, upiId: e.target.value }))}
                  placeholder="e.g. society@sbi"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Default Collection Bank</label>
                <select
                  disabled={!canEditSocietySettings}
                  value={settingsDraft.defaultBankAccountId}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, defaultBankAccountId: e.target.value }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  {cashAndBankAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Default Billing Frequency</label>
                <select
                  disabled={!canEditSocietySettings}
                  value={settingsDraft.billingFrequency}
                  onChange={(e) =>
                    setSettingsDraft((p) => ({
                      ...p,
                      billingFrequency: normalizeSocietyBillingFrequency(e.target.value),
                    }))
                  }
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="MONTHLY">Monthly (1× heads · ₹7,500 GST cap)</option>
                  <option value="QUARTERLY">Quarterly (3× heads · ₹22,500 GST cap)</option>
                  <option value="HALF_YEARLY">Half-Yearly (6× heads · ₹45,000 GST cap)</option>
                  <option value="YEARLY">Yearly (12× heads · ₹90,000 GST cap)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Default Due Day (1–28)</label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  disabled={!canEditSocietySettings}
                  value={settingsDraft.defaultDueDay}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, defaultDueDay: Number(e.target.value) || 10 }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  Monthly GST Threshold (₹)
                  {getBillingFrequencyMonths(settingsDraft.billingFrequency) > 1 && (
                    <span className="ml-1 text-[10px] font-normal text-indigo-400 tabular-nums">
                      ({getBillingFrequencyMonths(settingsDraft.billingFrequency)}M: ₹
                      {r2(
                        (settingsDraft.gstThresholdMonthly || 0) *
                          getBillingFrequencyMonths(settingsDraft.billingFrequency)
                      ).toLocaleString('en-IN')}
                      )
                    </span>
                  )}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!canEditSocietySettings || !settingsDraft.gstApplicable}
                  value={settingsDraft.gstThresholdMonthly}
                  onChange={(e) =>
                    setSettingsDraft((p) => ({ ...p, gstThresholdMonthly: Number(e.target.value) || 0 }))
                  }
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Bill Prefix</label>
                <input
                  type="text"
                  disabled={!canEditSocietySettings}
                  value={settingsDraft.billPrefix}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, billPrefix: e.target.value }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Receipt Prefix</label>
                <input
                  type="text"
                  disabled={!canEditSocietySettings}
                  value={settingsDraft.receiptPrefix}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, receiptPrefix: e.target.value }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>

              {/* Late Fee Config */}
              <div className="flex items-center gap-2 pt-4">
                <input
                  id="soc-late-fee-toggle"
                  type="checkbox"
                  disabled={!canEditSocietySettings}
                  checked={settingsDraft.lateFeeEnabled}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, lateFeeEnabled: e.target.checked }))}
                  className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
                />
                <label htmlFor="soc-late-fee-toggle" className="font-semibold text-[var(--text-primary)] cursor-pointer">
                  Charge Late Payment Interest / Penalty
                </label>
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Late Fee Rule</label>
                <select
                  disabled={!canEditSocietySettings || !settingsDraft.lateFeeEnabled}
                  value={settingsDraft.lateFeeType}
                  onChange={(e) =>
                    setSettingsDraft((p) => ({ ...p, lateFeeType: e.target.value as SocietyLateFeeType }))
                  }
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                >
                  <option value="PERCENT_PA">% Interest Per Annum</option>
                  <option value="PERCENT_MONTHLY">% Per Month</option>
                  <option value="FIXED_PER_MONTH">Fixed ₹ Per Month</option>
                  <option value="FIXED_PER_DAY">Fixed ₹ Per Day</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Late Fee Rate / Amount</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={!canEditSocietySettings || !settingsDraft.lateFeeEnabled}
                  value={settingsDraft.lateFeeValue}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, lateFeeValue: Number(e.target.value) || 0 }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Grace Days After Due Date</label>
                <input
                  type="number"
                  min={0}
                  disabled={!canEditSocietySettings || !settingsDraft.lateFeeEnabled}
                  value={settingsDraft.lateFeeGraceDays}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, lateFeeGraceDays: Number(e.target.value) || 0 }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)] disabled:opacity-50"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-2">
              <div className="flex-1">
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Bill / Receipt Footer Notes
                </label>
                <input
                  type="text"
                  disabled={!canEditSocietySettings}
                  value={settingsDraft.termsAndNotes}
                  onChange={(e) => setSettingsDraft((p) => ({ ...p, termsAndNotes: e.target.value }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs text-[var(--text-primary)]"
                />
              </div>
              {canEditSocietySettings && (
                <button
                  type="button"
                  onClick={() => handleSaveSocietySettings()}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Save Society Settings
                </button>
              )}
            </div>
          </div>

          {/* Maintenance Heads Master */}
          <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  {isHindi ? 'मेंटेनेंस चार्ज हेड्स (Maintenance Heads)' : 'Configurable Maintenance Heads'}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Configure fixed, per Sq.Ft., parking slot, Sinking Fund, Repair Fund & Tenant Non-Occupancy charges.
                </p>
              </div>
              {canEditSocietySettings && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRestoreDefaultHeads}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl hv-elevated border text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reset Default Heads</span>
                  </button>
                  <button
                    type="button"
                    onClick={openAddHead}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Maintenance Head</span>
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-auto max-h-[65vh]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                  <tr className="text-slate-700 dark:text-slate-300">
                    <th className="py-2.5 px-3 font-semibold">Head Name & Code</th>
                    <th className="py-2.5 px-3 font-semibold">Basis</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Rate</th>
                    <th className="py-2.5 px-3 font-semibold">Applies To</th>
                    <th className="py-2.5 px-3 font-semibold">Posted Ledger</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Head GST</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Active</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                  {heads.map((h) => (
                    <tr key={h.id} className="hover:bg-[var(--hover-surface)] transition">
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-[var(--text-primary)]">{h.name}</p>
                        <p className="text-[11px] font-mono text-[var(--text-muted)]">{h.code}</p>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {h.calculationType === 'PER_SQ_FT'
                          ? 'Per Sq. Ft.'
                          : h.calculationType === 'PER_PARKING_SLOT'
                            ? 'Per Parking Slot'
                            : 'Fixed Monthly'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[var(--text-primary)]">
                        {formatCurrency(h.rate, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {h.applyTo === 'TENANT_ONLY' ? 'Tenants Only' : h.applyTo === 'OWNER_ONLY' ? 'Owners Only' : 'All Units'}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">{h.linkedAccountName || h.linkedAccountId}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={h.gstApplicable ? 'text-indigo-400 font-semibold' : 'text-[var(--text-muted)]'}>
                          {h.gstApplicable ? 'Taxable' : 'Exempt'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          disabled={!canEditSocietySettings}
                          onClick={() => handleToggleHeadActive(h)}
                          className={`text-[11px] font-bold cursor-pointer ${
                            h.isActive ? 'text-emerald-400' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {h.isActive ? 'Active' : 'Disabled'}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <RowActionsMenu
                          label={isHindi ? 'एक्शन' : 'Actions'}
                          items={[
                            {
                              id: 'edit-head',
                              label: isHindi ? 'हेड संपादित करें' : 'Edit Maintenance Head',
                              icon: <Edit3 className="w-3.5 h-3.5" />,
                              hidden: !canEditSocietySettings,
                              onClick: () => openEditHead(h),
                            },
                            {
                              id: 'delete-head',
                              label: isHindi ? 'हेड हटाएँ' : 'Delete Head',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              variant: 'danger',
                              dividerBefore: true,
                              hidden: !permissions.canDeleteRecords,
                              onClick: () => handleDeleteHead(h),
                            },
                          ] as RowActionItem[]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════════ */}
      {/* MODALS                                                                     */}
      {/* ═══════════════════════════════════════════════════════════════════════════ */}

      {/* Add/Edit Wing Modal */}
      {showWingModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveWing} className="hv-surface border rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {editingWing ? 'Edit Wing / Block' : 'Add Wing / Block'}
              </h3>
              <button type="button" onClick={() => setShowWingModal(false)} className="text-[var(--text-muted)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Wing / Block Name *</label>
                <input
                  type="text"
                  required
                  value={wingForm.name}
                  onChange={(e) => setWingForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Wing A"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">Short Code</label>
                  <input
                    type="text"
                    value={wingForm.code}
                    onChange={(e) => setWingForm((p) => ({ ...p, code: e.target.value }))}
                    placeholder="e.g. A"
                    className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">Total Floors</label>
                  <input
                    type="number"
                    min={1}
                    value={wingForm.totalFloors}
                    onChange={(e) => setWingForm((p) => ({ ...p, totalFloors: Number(e.target.value) || 1 }))}
                    className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Description</label>
                <input
                  type="text"
                  value={wingForm.description}
                  onChange={(e) => setWingForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Optional tower notes"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowWingModal(false)}
                className="px-3.5 py-2 rounded-xl hv-elevated border text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
              >
                Save Wing
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add/Edit Unit Modal */}
      {showUnitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveUnit} className="hv-surface border rounded-2xl w-full max-w-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {editingUnit ? `Edit Unit ${editingUnit.unitNumber}` : 'Add Flat / Unit & Member'}
              </h3>
              <button type="button" onClick={() => setShowUnitModal(false)} className="text-[var(--text-muted)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Wing / Block *</label>
                <select
                  value={unitForm.wingId}
                  onChange={(e) => setUnitForm((p) => ({ ...p, wingId: e.target.value }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  {wings.length === 0 && <option value="">Wing A (Auto-created)</option>}
                  {wings.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Flat / Shop / Plot No. *</label>
                <input
                  type="text"
                  required
                  value={unitForm.unitNumber}
                  onChange={(e) => setUnitForm((p) => ({ ...p, unitNumber: e.target.value }))}
                  placeholder="e.g. A-101"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Unit Type</label>
                <select
                  value={unitForm.unitType}
                  onChange={(e) => setUnitForm((p) => ({ ...p, unitType: e.target.value as SocietyUnit['unitType'] }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="FLAT">Flat / Apartment</option>
                  <option value="SHOP">Commercial Shop</option>
                  <option value="PENTHOUSE">Penthouse</option>
                  <option value="VILLA">Villa / Row House</option>
                  <option value="PLOT">Plot</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Member / Owner Name *</label>
                <input
                  type="text"
                  required
                  value={unitForm.memberName}
                  onChange={(e) => setUnitForm((p) => ({ ...p, memberName: e.target.value }))}
                  placeholder="Full name for ledger & billing"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Occupancy Type</label>
                <select
                  value={unitForm.ownershipType}
                  onChange={(e) =>
                    setUnitForm((p) => ({ ...p, ownershipType: e.target.value as 'OWNER' | 'TENANT' }))
                  }
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="OWNER">Owner Occupied</option>
                  <option value="TENANT">Tenant / Rented (Non-Occupancy)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Mobile / WhatsApp</label>
                <input
                  type="text"
                  value={unitForm.mobile}
                  onChange={(e) => setUnitForm((p) => ({ ...p, mobile: e.target.value }))}
                  placeholder="10-digit number"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Email</label>
                <input
                  type="email"
                  value={unitForm.email}
                  onChange={(e) => setUnitForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="member@example.com"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Floor</label>
                <input
                  type="text"
                  value={unitForm.floor}
                  onChange={(e) => setUnitForm((p) => ({ ...p, floor: e.target.value }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Area (Sq. Ft.)</label>
                <input
                  type="number"
                  min={0}
                  value={unitForm.areaSqFt}
                  onChange={(e) => setUnitForm((p) => ({ ...p, areaSqFt: Number(e.target.value) || 0 }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Parking Slots</label>
                <input
                  type="number"
                  min={0}
                  value={unitForm.parkingSlots}
                  onChange={(e) => setUnitForm((p) => ({ ...p, parkingSlots: Number(e.target.value) || 0 }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Opening Arrears (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={unitForm.openingArrears}
                  onChange={(e) => setUnitForm((p) => ({ ...p, openingArrears: Number(e.target.value) || 0 }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>

              <div className="sm:col-span-3 space-y-2 border border-[var(--border-subtle)] rounded-xl p-3 bg-[var(--bg-elevated)]">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-[var(--text-primary)] text-xs">
                    🚗 Multi-Vehicle Registry (Two-Wheeler & Four-Wheeler)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setUnitForm((p) => ({
                        ...p,
                        vehicles: [
                          ...(p.vehicles || []),
                          {
                            id: `veh_${Date.now()}_${Math.random()}`,
                            vehicleType: 'TWO_WHEELER',
                            vehicleNumber: '',
                            parkingSlot: '',
                          },
                        ],
                      }));
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] cursor-pointer"
                  >
                    + Add Vehicle
                  </button>
                </div>
                {(!unitForm.vehicles || unitForm.vehicles.length === 0) ? (
                  <p className="text-[11px] text-[var(--text-muted)] italic">
                    No vehicles registered for this unit yet. Click Add Vehicle above.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {unitForm.vehicles.map((veh, vIdx) => (
                      <div key={veh.id || vIdx} className="flex items-center gap-2 bg-[var(--bg-surface)] p-2 rounded-xl border">
                        <select
                          value={veh.vehicleType}
                          onChange={(e) => {
                            const val = e.target.value as 'TWO_WHEELER' | 'FOUR_WHEELER';
                            setUnitForm((p) => {
                              const nextV = [...(p.vehicles || [])];
                              nextV[vIdx] = { ...nextV[vIdx], vehicleType: val };
                              return { ...p, vehicles: nextV };
                            });
                          }}
                          className="hv-input border rounded-lg px-2 py-1 text-xs"
                        >
                          <option value="TWO_WHEELER">🏍️ Two-Wheeler</option>
                          <option value="FOUR_WHEELER">🚗 Four-Wheeler</option>
                        </select>
                        <input
                          type="text"
                          value={veh.vehicleNumber}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase();
                            setUnitForm((p) => {
                              const nextV = [...(p.vehicles || [])];
                              nextV[vIdx] = { ...nextV[vIdx], vehicleNumber: val };
                              return { ...p, vehicles: nextV };
                            });
                          }}
                          placeholder="Vehicle No (e.g. MP04AB1234)"
                          className="flex-1 hv-input border rounded-lg px-2.5 py-1 text-xs font-mono uppercase"
                        />
                        <input
                          type="text"
                          value={veh.parkingSlot || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setUnitForm((p) => {
                              const nextV = [...(p.vehicles || [])];
                              nextV[vIdx] = { ...nextV[vIdx], parkingSlot: val };
                              return { ...p, vehicles: nextV };
                            });
                          }}
                          placeholder="Slot / Sticker No."
                          className="w-32 hv-input border rounded-lg px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setUnitForm((p) => ({
                              ...p,
                              vehicles: (p.vehicles || []).filter((_, i) => i !== vIdx),
                            }));
                          }}
                          className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                          title="Remove Vehicle"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Unit Status</label>
                <select
                  value={unitForm.status}
                  onChange={(e) => setUnitForm((p) => ({ ...p, status: e.target.value as 'ACTIVE' | 'INACTIVE' }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="ACTIVE">Active (Billed Monthly)</option>
                  <option value="INACTIVE">Inactive (Paused)</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setShowUnitModal(false)}
                className="px-3.5 py-2 rounded-xl hv-elevated border text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
              >
                Save Unit & Sync Ledger
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk CSV/Excel Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="hv-surface border rounded-2xl w-full max-w-2xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Bulk Import Society Members (CSV / Excel)</h3>
              </div>
              <button type="button" onClick={() => setShowImportModal(false)} className="text-[var(--text-muted)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 hv-elevated border rounded-xl p-4 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-[var(--text-primary)]">Step 1: Download Sample Template or Upload File</p>
                <p className="text-[var(--text-secondary)]">
                  Supports .csv, .xlsx, .xls with Wing, Unit No, Area SqFt, Ownership (OWNER/TENANT), Member Name, Mobile & Opening Arrears.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={downloadSocietyMembersSampleCsv}
                  className="px-3 py-2 rounded-lg hv-surface border text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                >
                  Download Sample CSV
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                >
                  Choose CSV / Excel
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleImportFileSelect}
                  className="hidden"
                />
              </div>
            </div>

            {importPreview && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-emerald-400">
                    Ready to import {importPreview.units.length} units from {importPreview.fileName}
                    {importPreview.wingsToCreate.length > 0
                      ? ` (+${importPreview.wingsToCreate.length} new wings)`
                      : ''}
                  </p>
                </div>
                {importPreview.errors.length > 0 && (
                  <div className="hv-elevated border border-amber-500/30 rounded-xl p-3 max-h-28 overflow-y-auto text-amber-400 space-y-1">
                    {importPreview.errors.map((err, i) => (
                      <p key={i}>{err}</p>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => {
                  setImportPreview(null);
                  setShowImportModal(false);
                }}
                className="px-3.5 py-2 rounded-xl hv-elevated border text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={!importPreview || importPreview.units.length === 0}
                onClick={handleConfirmImport}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                Confirm Import ({importPreview?.units.length || 0} Units)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Maintenance Receipt Modal */}
      {showReceiptModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveReceipt} className="hv-surface border rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Record Society Maintenance Receipt</h3>
              <button type="button" onClick={() => setShowReceiptModal(false)} className="text-[var(--text-muted)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Select Pending Bill *</label>
                <select
                  required
                  value={receiptForm.billId}
                  onChange={(e) => handleSelectReceiptBill(e.target.value)}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  {unpaidOrPartialBills.map((b) => {
                    const due = Math.max(0, r2((b.grandTotal || 0) - (b.amountPaid || 0)));
                    return (
                      <option key={b.id} value={b.id}>
                        {b.unitNumber} - {b.memberName} (
                        {formatBillingMonthLabel(b.billingMonth, b.billingFrequency, b.billingPeriodLabel)} · Due{' '}
                        {formatCurrency(due, currency)})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">Principal Amount (₹) *</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={receiptForm.amount}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, amount: e.target.value }))}
                    className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">Late Fee Penalty (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={receiptForm.lateFeeCollected}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, lateFeeCollected: e.target.value }))}
                    className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">Receipt Date *</label>
                  <input
                    type="date"
                    required
                    value={receiptForm.date}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">Payment Mode *</label>
                  <select
                    value={receiptForm.paymentMode}
                    onChange={(e) =>
                      setReceiptForm((p) => ({
                        ...p,
                        paymentMode: e.target.value as SocietyPaymentMode,
                        depositAccountId:
                          e.target.value === 'CASH'
                            ? cashAndBankAccounts.find((a) => a.id === 'acc_cash')?.id || p.depositAccountId
                            : cashAndBankAccounts.find((a) => a.id === settings.defaultBankAccountId)?.id ||
                              cashAndBankAccounts.find((a) => isBankLedger(a))?.id ||
                              p.depositAccountId,
                      }))
                    }
                    className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                  >
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer (NEFT/IMPS)</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="CASH">Cash</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">Deposit Cash / Bank Account *</label>
                  <select
                    required
                    value={receiptForm.depositAccountId}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, depositAccountId: e.target.value }))}
                    className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                  >
                    {cashAndBankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">UPI UTR / Cheque No.</label>
                  <input
                    type="text"
                    value={receiptForm.referenceNo}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, referenceNo: e.target.value }))}
                    placeholder="Optional ref for BRS matching"
                    className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Narration / Remarks</label>
                <input
                  type="text"
                  value={receiptForm.narration}
                  onChange={(e) => setReceiptForm((p) => ({ ...p, narration: e.target.value }))}
                  placeholder="Optional receipt notes"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t text-xs">
              <span className="font-bold text-[var(--text-primary)] tabular-nums">
                Total Received:{' '}
                {formatCurrency((Number(receiptForm.amount) || 0) + (Number(receiptForm.lateFeeCollected) || 0), currency)}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowReceiptModal(false)}
                  className="px-3.5 py-2 rounded-xl hv-elevated border font-semibold text-[var(--text-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  Post Receipt
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add/Edit Maintenance Head Modal */}
      {showHeadModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleSaveHead} className="hv-surface border rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {editingHead ? 'Edit Maintenance Head' : 'Add Maintenance Head'}
              </h3>
              <button type="button" onClick={() => setShowHeadModal(false)} className="text-[var(--text-muted)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Head Name *</label>
                <input
                  type="text"
                  required
                  value={headForm.name}
                  onChange={(e) => setHeadForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Cultural / Festival Fund"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Code</label>
                <input
                  type="text"
                  value={headForm.code}
                  onChange={(e) => setHeadForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="e.g. FEST"
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Calculation Type</label>
                <select
                  value={headForm.calculationType}
                  onChange={(e) =>
                    setHeadForm((p) => ({ ...p, calculationType: e.target.value as SocietyHeadCalculationType }))
                  }
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="FIXED">Fixed Monthly Amount</option>
                  <option value="PER_SQ_FT">Rate Per Sq. Ft.</option>
                  <option value="PER_PARKING_SLOT">Rate Per Parking Slot</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Rate (₹) *</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={headForm.rate}
                  onChange={(e) => setHeadForm((p) => ({ ...p, rate: Number(e.target.value) || 0 }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Apply To</label>
                <select
                  value={headForm.applyTo}
                  onChange={(e) => setHeadForm((p) => ({ ...p, applyTo: e.target.value as SocietyHeadApplyTo }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  <option value="ALL">All Units</option>
                  <option value="OWNER_ONLY">Owners Only</option>
                  <option value="TENANT_ONLY">Tenants Only (Non-Occupancy)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Linked Accounting Ledger</label>
                <select
                  value={headForm.linkedAccountId}
                  onChange={(e) => setHeadForm((p) => ({ ...p, linkedAccountId: e.target.value }))}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-[var(--text-primary)]"
                >
                  {societyLedgerOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex items-center gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={headForm.gstApplicable}
                    onChange={(e) => setHeadForm((p) => ({ ...p, gstApplicable: e.target.checked }))}
                    className="w-4 h-4 accent-indigo-500 rounded"
                  />
                  <span>Subject to 18% GST (when Society GST is Yes &amp; bill &gt; ₹7,500)</span>
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setShowHeadModal(false)}
                className="px-3.5 py-2 rounded-xl hv-elevated border text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
              >
                Save Maintenance Head
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Bill / Receipt Preview Modal */}
      {printPreviewState && (
        <SocietyBillReceiptPrintModal
          mode={printPreviewState.mode}
          bill={printPreviewState.bill}
          receipt={printPreviewState.receipt}
          settings={settings}
          company={data.company}
          isHindi={isHindi}
          onClose={() => setPrintPreviewState(null)}
        />
      )}

      {/* Member / Flat Ledger & History Drilldown Modal */}
      {detailUnit && (() => {
        const unitBills = bills
          .filter((b) => b.unitId === detailUnit.id)
          .sort((a, b) => b.billDate.localeCompare(a.billDate));
        const unitReceipts = receipts
          .filter((r) => r.unitId === detailUnit.id)
          .sort((a, b) => b.date.localeCompare(a.date));
        const totalBilled = r2(unitBills.reduce((s, b) => s + (b.grandTotal || 0), 0));
        const totalPaid = r2(unitReceipts.reduce((s, r) => s + (r.totalReceived || 0), 0));
        const totalDue = r2(
          (detailUnit.openingArrears || 0) +
            unitBills
              .filter((b) => b.status !== 'CANCELLED')
              .reduce((s, b) => s + Math.max(0, (b.grandTotal || 0) - (b.amountPaid || 0)), 0)
        );
        const firstUnpaid = unitBills.find((b) => b.status !== 'CANCELLED' && b.status !== 'PAID');
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden my-auto">
              <div className="bg-slate-50 dark:bg-slate-900 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {detailUnit.wingName} · {detailUnit.unitNumber} — {detailUnit.memberName}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {detailUnit.unitType} · {detailUnit.areaSqFt} Sq.Ft. · {detailUnit.ownershipType === 'TENANT' ? 'Tenant (Non-Occ.)' : 'Owner'}
                    {detailUnit.mobile ? ` · ${detailUnit.mobile}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {firstUnpaid && permissions.canCreateEditTransactions && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailUnit(null);
                        openCollectModalForBill(firstUnpaid);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Collect Due
                    </button>
                  )}
                  {permissions.canCreateEditMasters && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailUnit;
                        setDetailUnit(null);
                        openEditUnit(target);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailUnit(null)}
                    className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block truncate">Opening Arrears</span>
                    <strong className="text-slate-900 dark:text-white font-mono truncate block">{formatCurrency(detailUnit.openingArrears || 0, currency)}</strong>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block truncate">Total Billed</span>
                    <strong className="text-indigo-700 dark:text-indigo-300 font-mono truncate block">{formatCurrency(totalBilled, currency)}</strong>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block truncate">Total Received</span>
                    <strong className="text-emerald-700 dark:text-emerald-300 font-mono truncate block">{formatCurrency(totalPaid, currency)}</strong>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 min-w-0 overflow-hidden">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block truncate">Net Outstanding</span>
                    <strong className="text-rose-700 dark:text-rose-300 font-mono truncate block">{formatCurrency(totalDue, currency)}</strong>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">Maintenance Bills ({unitBills.length})</h4>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-auto max-h-48">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                        <tr className="text-slate-700 dark:text-slate-300">
                          <th className="py-2 px-3 font-semibold">Bill No.</th>
                          <th className="py-2 px-3 font-semibold">Period</th>
                          <th className="py-2 px-3 font-semibold text-right">Total</th>
                          <th className="py-2 px-3 font-semibold text-right">Paid</th>
                          <th className="py-2 px-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                        {unitBills.length === 0 ? (
                          <tr><td colSpan={5} className="py-5 text-center text-slate-500 dark:text-slate-400">No bills generated for this unit yet.</td></tr>
                        ) : (
                          unitBills.map((b) => (
                            <tr
                              key={b.id}
                              onClick={() => setPrintPreviewState({ mode: 'BILL', bill: b })}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                            >
                              <td className="py-2 px-3 font-mono font-bold text-indigo-700 dark:text-indigo-300 hover:underline">{b.billNumber}</td>
                              <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{formatBillingMonthLabel(b.billingMonth, b.billingFrequency, b.billingPeriodLabel)}</td>
                              <td className="py-2 px-3 text-right font-semibold text-slate-900 dark:text-white">{formatCurrency(b.grandTotal, currency)}</td>
                              <td className="py-2 px-3 text-right text-emerald-700 dark:text-emerald-300">{formatCurrency(b.amountPaid, currency)}</td>
                              <td className="py-2 px-3 font-bold">
                                <span className={b.status === 'PAID' ? 'text-emerald-700 dark:text-emerald-300' : b.status === 'PARTIAL' ? 'text-amber-800 dark:text-amber-300' : 'text-rose-700 dark:text-rose-300'}>
                                  {b.status}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">Receipts / Payments ({unitReceipts.length})</h4>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-auto max-h-48">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                        <tr className="text-slate-700 dark:text-slate-300">
                          <th className="py-2 px-3 font-semibold">Receipt No.</th>
                          <th className="py-2 px-3 font-semibold">Date</th>
                          <th className="py-2 px-3 font-semibold">Mode</th>
                          <th className="py-2 px-3 font-semibold text-right">Received</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 tabular-nums">
                        {unitReceipts.length === 0 ? (
                          <tr><td colSpan={4} className="py-5 text-center text-slate-500 dark:text-slate-400">No payments received for this unit yet.</td></tr>
                        ) : (
                          unitReceipts.map((rc) => {
                            const matchedBill = bills.find((b) => b.id === rc.billId);
                            return (
                              <tr
                                key={rc.id}
                                onClick={() => { if (matchedBill) setPrintPreviewState({ mode: 'RECEIPT', bill: matchedBill, receipt: rc }); }}
                                className={`hover:bg-slate-50 dark:hover:bg-slate-800/60 ${matchedBill ? 'cursor-pointer' : ''}`}
                              >
                                <td className="py-2 px-3 font-mono font-bold text-indigo-700 dark:text-indigo-300 hover:underline">{rc.receiptNumber}</td>
                                <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{rc.date}</td>
                                <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{rc.paymentMode.replace('_', ' ')}</td>
                                <td className="py-2 px-3 text-right font-bold text-emerald-700 dark:text-emerald-300">{formatCurrency(rc.totalReceived, currency)}</td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
