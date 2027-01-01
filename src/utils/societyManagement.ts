import * as XLSX from 'xlsx';
import {
  Account,
  AppData,
  ExtraInvoiceLedgerLine,
  InvoiceItem,
  PartyMaster,
  SalesInvoice,
  SocietyBillingFrequency,
  SocietyBillLineItem,
  SocietyDefaulterAgeingRow,
  SocietyIncomeExpenditureReport,
  SocietyMaintenanceBill,
  SocietyMaintenanceHead,
  SocietyPaymentMode,
  SocietyReceipt,
  SocietySettings,
  SocietyUnit,
  SocietyWing,
  Voucher,
} from '../types';
import { calculateAccountBalances, isBankLedger } from './accounting';
import { normalizeDateISO } from './fiscalYear';

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export const SOCIETY_ACCOUNT_IDS = {
  MAINTENANCE_INCOME: 'acc_society_maintenance',
  LATE_FEE_INCOME: 'acc_society_other_income',
  SINKING_FUND: 'acc_society_sinking_fund',
  REPAIR_FUND: 'acc_society_repair_fund',
  CULTURAL_FUND: 'acc_society_cultural_fund',
  OTHER_CHARGES: 'acc_society_other_charges',
} as const;

export const DEFAULT_SOCIETY_SETTINGS: SocietySettings = {
  societyName: '',
  registrationNumber: '',
  billingFrequency: 'MONTHLY',
  gstApplicable: false, // Default No for unregistered / small societies
  gstThresholdMonthly: 7500, // Indian GST RWA threshold: > ₹7,500 per member per month
  gstRate: 18,
  defaultDueDay: 10,
  lateFeeEnabled: true,
  lateFeeType: 'PERCENT_PA',
  lateFeeValue: 18,
  lateFeeGraceDays: 5,
  billPrefix: 'MAINT/',
  receiptPrefix: 'SRCP/',
  defaultBankAccountId: 'acc_bank',
  upiId: '',
  termsAndNotes:
    'Please pay society maintenance on or before the due date to avoid late payment interest. Quote Flat/Unit No. on NEFT/IMPS/UPI remarks.',
};

export function normalizeSocietyBillingFrequency(raw?: string | null): SocietyBillingFrequency {
  const clean = String(raw || '').trim().toUpperCase();
  if (clean === 'QUARTERLY') return 'QUARTERLY';
  if (clean === 'HALF_YEARLY' || clean === 'HALF-YEARLY' || clean === 'HALFYEARLY') return 'HALF_YEARLY';
  if (clean === 'YEARLY' || clean === 'ANNUAL' || clean === 'ANNUALLY') return 'YEARLY';
  return 'MONTHLY';
}

export function getBillingFrequencyMonths(frequency?: SocietyBillingFrequency | null): 1 | 3 | 6 | 12 {
  const norm = normalizeSocietyBillingFrequency(frequency);
  if (norm === 'QUARTERLY') return 3;
  if (norm === 'HALF_YEARLY') return 6;
  if (norm === 'YEARLY') return 12;
  return 1;
}

export function getBillingFrequencyLabel(frequency?: SocietyBillingFrequency | null, isHindi = false): string {
  const norm = normalizeSocietyBillingFrequency(frequency);
  if (norm === 'QUARTERLY') return isHindi ? 'त्रैमासिक (Quarterly · 3x)' : 'Quarterly (3x)';
  if (norm === 'HALF_YEARLY') return isHindi ? 'अर्धवार्षिक (Half-Yearly · 6x)' : 'Half-Yearly (6x)';
  if (norm === 'YEARLY') return isHindi ? 'वार्षिक (Yearly · 12x)' : 'Yearly (12x)';
  return isHindi ? 'मासिक (Monthly · 1x)' : 'Monthly (1x)';
}

export function normalizeSocietySettings(settings?: Partial<SocietySettings> | null): SocietySettings {
  return {
    ...DEFAULT_SOCIETY_SETTINGS,
    ...(settings || {}),
    billingFrequency: normalizeSocietyBillingFrequency(
      settings?.billingFrequency ?? DEFAULT_SOCIETY_SETTINGS.billingFrequency
    ),
    gstApplicable: Boolean(settings?.gstApplicable ?? DEFAULT_SOCIETY_SETTINGS.gstApplicable),
    gstThresholdMonthly:
      Number.isFinite(Number(settings?.gstThresholdMonthly)) && Number(settings?.gstThresholdMonthly) >= 0
        ? Number(settings?.gstThresholdMonthly)
        : DEFAULT_SOCIETY_SETTINGS.gstThresholdMonthly,
    gstRate:
      Number.isFinite(Number(settings?.gstRate)) && Number(settings?.gstRate) >= 0
        ? Number(settings?.gstRate)
        : DEFAULT_SOCIETY_SETTINGS.gstRate,
    defaultDueDay:
      Number.isFinite(Number(settings?.defaultDueDay)) && Number(settings?.defaultDueDay) >= 1 && Number(settings?.defaultDueDay) <= 28
        ? Math.floor(Number(settings?.defaultDueDay))
        : DEFAULT_SOCIETY_SETTINGS.defaultDueDay,
    lateFeeEnabled: Boolean(settings?.lateFeeEnabled ?? DEFAULT_SOCIETY_SETTINGS.lateFeeEnabled),
    lateFeeType: settings?.lateFeeType || DEFAULT_SOCIETY_SETTINGS.lateFeeType,
    lateFeeValue:
      Number.isFinite(Number(settings?.lateFeeValue)) && Number(settings?.lateFeeValue) >= 0
        ? Number(settings?.lateFeeValue)
        : DEFAULT_SOCIETY_SETTINGS.lateFeeValue,
    lateFeeGraceDays:
      Number.isFinite(Number(settings?.lateFeeGraceDays)) && Number(settings?.lateFeeGraceDays) >= 0
        ? Math.floor(Number(settings?.lateFeeGraceDays))
        : DEFAULT_SOCIETY_SETTINGS.lateFeeGraceDays,
    billPrefix: (settings?.billPrefix || DEFAULT_SOCIETY_SETTINGS.billPrefix).trim() || 'MAINT/',
    receiptPrefix: (settings?.receiptPrefix || DEFAULT_SOCIETY_SETTINGS.receiptPrefix).trim() || 'SRCP/',
  };
}

export function ensureSocietyAccounts(existingAccounts: Account[] = []): Account[] {
  const next = [...existingAccounts];
  const usedCodes = new Set(next.map((a) => (a.code || '').trim()));

  const requiredAccounts: Account[] = [
    {
      id: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      code: '4030',
      name: 'Society Maintenance Charges Income',
      category: 'REVENUE',
      subCategory: 'Direct Revenue',
      mainGroup: 'Direct Incomes',
      openingBalance: 0,
      balanceType: 'CR',
      isSystem: true,
    },
    {
      id: SOCIETY_ACCOUNT_IDS.LATE_FEE_INCOME,
      code: '4135',
      name: 'Society Late Fee & Penalty Income',
      category: 'REVENUE',
      subCategory: 'Indirect Revenue',
      mainGroup: 'Indirect Incomes',
      openingBalance: 0,
      balanceType: 'CR',
      isSystem: true,
    },
    {
      id: SOCIETY_ACCOUNT_IDS.SINKING_FUND,
      code: '3032',
      name: 'Society Sinking Fund Reserve',
      category: 'EQUITY',
      subCategory: 'Reserve & Surplus',
      mainGroup: 'Reserves & Surplus',
      openingBalance: 0,
      balanceType: 'CR',
      isSystem: true,
    },
    {
      id: SOCIETY_ACCOUNT_IDS.REPAIR_FUND,
      code: '3035',
      name: 'Society Repair & Maintenance Fund',
      category: 'EQUITY',
      subCategory: 'Reserve & Surplus',
      mainGroup: 'Reserves & Surplus',
      openingBalance: 0,
      balanceType: 'CR',
      isSystem: true,
    },
    {
      id: SOCIETY_ACCOUNT_IDS.CULTURAL_FUND,
      code: '4140',
      name: 'Society Cultural & Festival Fund',
      category: 'REVENUE',
      subCategory: 'Indirect Revenue',
      mainGroup: 'Indirect Incomes',
      openingBalance: 0,
      balanceType: 'CR',
      isSystem: true,
    },
    {
      id: SOCIETY_ACCOUNT_IDS.OTHER_CHARGES,
      code: '4145',
      name: 'Society Other Charges & Recoveries',
      category: 'REVENUE',
      subCategory: 'Indirect Revenue',
      mainGroup: 'Indirect Incomes',
      openingBalance: 0,
      balanceType: 'CR',
      isSystem: true,
    },
  ];

  for (const req of requiredAccounts) {
    const exists = next.some((a) => a.id === req.id);
    if (!exists) {
      let code = req.code;
      while (usedCodes.has(code)) {
        code = String((parseInt(code, 10) || 4500) + 1);
      }
      usedCodes.add(code);
      next.push({ ...req, code });
    }
  }

  return next;
}

export function createDefaultSocietyMaintenanceHeads(isDemoData = false): SocietyMaintenanceHead[] {
  return [
    {
      id: isDemoData ? 'demo_soc_head_general' : 'soc_head_general',
      name: 'General Maintenance Charges',
      code: 'MAINT',
      calculationType: 'PER_SQ_FT',
      rate: 3.5,
      applyTo: 'ALL',
      gstApplicable: true,
      hsnSacCode: '999598',
      linkedAccountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      linkedAccountName: 'Society Maintenance Charges Income',
      isActive: true,
      sortOrder: 1,
      ...(isDemoData ? { isDemoData: true } : {}),
    },
    {
      id: isDemoData ? 'demo_soc_head_water' : 'soc_head_water',
      name: 'Water Charges',
      code: 'WATER',
      calculationType: 'FIXED',
      rate: 450,
      applyTo: 'ALL',
      gstApplicable: false,
      hsnSacCode: '999598',
      linkedAccountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      linkedAccountName: 'Society Maintenance Charges Income',
      isActive: true,
      sortOrder: 2,
      ...(isDemoData ? { isDemoData: true } : {}),
    },
    {
      id: isDemoData ? 'demo_soc_head_sinking' : 'soc_head_sinking',
      name: 'Sinking Fund',
      code: 'SINKING',
      calculationType: 'FIXED',
      rate: 500,
      applyTo: 'ALL',
      gstApplicable: false,
      hsnSacCode: '999598',
      linkedAccountId: SOCIETY_ACCOUNT_IDS.SINKING_FUND,
      linkedAccountName: 'Society Sinking Fund Reserve',
      isActive: true,
      sortOrder: 3,
      ...(isDemoData ? { isDemoData: true } : {}),
    },
    {
      id: isDemoData ? 'demo_soc_head_repair' : 'soc_head_repair',
      name: 'Repair & Maintenance Fund',
      code: 'REPAIR',
      calculationType: 'FIXED',
      rate: 400,
      applyTo: 'ALL',
      gstApplicable: false,
      hsnSacCode: '999598',
      linkedAccountId: SOCIETY_ACCOUNT_IDS.REPAIR_FUND,
      linkedAccountName: 'Society Repair & Maintenance Fund',
      isActive: true,
      sortOrder: 4,
      ...(isDemoData ? { isDemoData: true } : {}),
    },
    {
      id: isDemoData ? 'demo_soc_head_parking' : 'soc_head_parking',
      name: 'Parking Charges',
      code: 'PARKING',
      calculationType: 'PER_PARKING_SLOT',
      rate: 500,
      applyTo: 'ALL',
      gstApplicable: true,
      hsnSacCode: '999598',
      linkedAccountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      linkedAccountName: 'Society Maintenance Charges Income',
      isActive: true,
      sortOrder: 5,
      ...(isDemoData ? { isDemoData: true } : {}),
    },
    {
      id: isDemoData ? 'demo_soc_head_lift' : 'soc_head_lift',
      name: 'Lift & Generator Backup',
      code: 'LIFT_DG',
      calculationType: 'FIXED',
      rate: 400,
      applyTo: 'ALL',
      gstApplicable: true,
      hsnSacCode: '999598',
      linkedAccountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      linkedAccountName: 'Society Maintenance Charges Income',
      isActive: true,
      sortOrder: 6,
      ...(isDemoData ? { isDemoData: true } : {}),
    },
    {
      id: isDemoData ? 'demo_soc_head_municipal' : 'soc_head_municipal',
      name: 'Municipal Property / Water Tax',
      code: 'MUNI_TAX',
      calculationType: 'FIXED',
      rate: 300,
      applyTo: 'ALL',
      gstApplicable: false,
      hsnSacCode: '999598',
      linkedAccountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      linkedAccountName: 'Society Maintenance Charges Income',
      isActive: true,
      sortOrder: 7,
      ...(isDemoData ? { isDemoData: true } : {}),
    },
    {
      id: isDemoData ? 'demo_soc_head_nonocc' : 'soc_head_nonocc',
      name: 'Non-Occupancy Charges',
      code: 'NON_OCC',
      calculationType: 'FIXED',
      rate: 1000,
      applyTo: 'TENANT_ONLY',
      gstApplicable: true,
      hsnSacCode: '999598',
      linkedAccountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      linkedAccountName: 'Society Maintenance Charges Income',
      isActive: true,
      sortOrder: 8,
      ...(isDemoData ? { isDemoData: true } : {}),
    },
  ];
}

export function buildPartyCodeForUnit(unit: Pick<SocietyUnit, 'wingName' | 'unitNumber'>): string {
  const cleanUnit = `${unit.wingName || ''}-${unit.unitNumber || ''}`
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 12);
  return `SOC-${cleanUnit || 'UNIT'}`;
}

export function buildPartyDisplayNameForUnit(unit: Pick<SocietyUnit, 'unitNumber' | 'memberName'>): string {
  return `${(unit.unitNumber || '').trim()} - ${(unit.memberName || '').trim()}`;
}

export function upsertPartyForSocietyUnit(
  unit: SocietyUnit,
  existingParties: PartyMaster[],
  companyState = 'Maharashtra',
  companyStateCode = '27',
  isDemoData = false
): { parties: PartyMaster[]; party: PartyMaster } {
  const next = [...existingParties];
  const targetPartyId = unit.linkedPartyId || `${isDemoData ? 'demo_' : ''}pty_soc_${unit.id}`;
  const existingIdx = next.findIndex((p) => p.id === targetPartyId);
  const displayName = buildPartyDisplayNameForUnit(unit);
  const baseOpening = Math.max(0, round2(unit.openingArrears || 0));

  const partyRecord: PartyMaster = {
    ...(existingIdx >= 0 ? next[existingIdx] : {}),
    id: targetPartyId,
    code: existingIdx >= 0 && next[existingIdx].code ? next[existingIdx].code : buildPartyCodeForUnit(unit),
    name: displayName,
    contactPerson: unit.memberName,
    type: 'CUSTOMER',
    gstin: existingIdx >= 0 ? next[existingIdx].gstin || '' : '',
    pan: existingIdx >= 0 ? next[existingIdx].pan || '' : '',
    email: (unit.email || '').trim(),
    phone: (unit.mobile || '').trim(),
    address: `${unit.wingName}, Flat/Unit ${unit.unitNumber}${unit.floor ? `, Floor ${unit.floor}` : ''}`,
    state: existingIdx >= 0 && next[existingIdx].state ? next[existingIdx].state : companyState || 'Maharashtra',
    stateCode: existingIdx >= 0 && next[existingIdx].stateCode ? next[existingIdx].stateCode : companyStateCode || '27',
    creditLimit: existingIdx >= 0 ? next[existingIdx].creditLimit || 0 : 0,
    openingBalance: baseOpening,
    balanceType: 'DR',
    openingBalanceType: 'DR',
    gstCategory: 'UNREGISTERED',
  };

  if (existingIdx >= 0) {
    next[existingIdx] = partyRecord;
  } else {
    next.push(partyRecord);
  }

  return { parties: next, party: partyRecord };
}

export function syncUnitsWithParties(
  units: SocietyUnit[],
  parties: PartyMaster[],
  companyState = 'Maharashtra',
  companyStateCode = '27'
): { units: SocietyUnit[]; parties: PartyMaster[] } {
  let nextParties = [...parties];
  const nextUnits = units.map((u) => {
    const linkedId = u.linkedPartyId || `${u.isDemoData ? 'demo_' : ''}pty_soc_${u.id}`;
    const updatedUnit: SocietyUnit = { ...u, linkedPartyId: linkedId };
    const res = upsertPartyForSocietyUnit(updatedUnit, nextParties, companyState, companyStateCode, Boolean(u.isDemoData));
    nextParties = res.parties;
    return updatedUnit;
  });
  return { units: nextUnits, parties: nextParties };
}

export interface ComputedSocietyBillBreakdown {
  billingFrequency: SocietyBillingFrequency;
  billingMonths: 1 | 3 | 6 | 12;
  effectiveGstThreshold: number;
  lines: SocietyBillLineItem[];
  currentChargesTotal: number;
  gstApplied: boolean;
  gstReason: string;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  totalTax: number;
  roundOff: number;
  grandTotal: number;
}

/**
 * Evaluates all active maintenance heads for a unit and applies Society Billing Cycle & GST Rules:
 * 1) Multiplies monthly heads by period multiplier (1x Monthly, 3x Quarterly, 6x Half-Yearly, 12x Yearly).
 * 2) If settings.gstApplicable === false -> 0% GST regardless of bill amount.
 * 3) If settings.gstApplicable === true -> GST applies ONLY when gross period charges > (gstThresholdMonthly × months),
 *    and ONLY on heads with head.gstApplicable === true.
 */
export function computeUnitMaintenanceCharges(
  unit: SocietyUnit,
  heads: SocietyMaintenanceHead[],
  rawSettings?: Partial<SocietySettings> | null,
  overrideFrequency?: SocietyBillingFrequency | null
): ComputedSocietyBillBreakdown {
  const settings = normalizeSocietySettings(rawSettings);
  const billingFrequency = normalizeSocietyBillingFrequency(overrideFrequency || settings.billingFrequency);
  const billingMonths = getBillingFrequencyMonths(billingFrequency);
  const activeHeads = [...(heads || [])]
    .filter((h) => h && h.isActive)
    .sort((a, b) => (a.sortOrder || 99) - (b.sortOrder || 99));

  const baseLines: Array<{
    head: SocietyMaintenanceHead;
    quantity: number;
    rate: number;
    amount: number;
  }> = [];

  for (const head of activeHeads) {
    if (head.applyTo === 'TENANT_ONLY' && unit.ownershipType !== 'TENANT') continue;
    if (head.applyTo === 'OWNER_ONLY' && unit.ownershipType !== 'OWNER') continue;

    let qty = 1;
    if (head.calculationType === 'PER_SQ_FT') {
      qty = Math.max(0, Number(unit.areaSqFt) || 0);
    } else if (head.calculationType === 'PER_PARKING_SLOT') {
      qty = Math.max(0, Number(unit.parkingSlots) || 0);
    }

    const rate = Math.max(0, Number(head.rate) || 0);
    const amount = round2(qty * rate * billingMonths);
    if (amount <= 0) continue;

    baseLines.push({ head, quantity: qty, rate, amount });
  }

  const currentChargesTotal = round2(baseLines.reduce((sum, l) => sum + l.amount, 0));
  const monthlyThreshold = settings.gstThresholdMonthly ?? 7500;
  const effectiveGstThreshold = round2(monthlyThreshold * billingMonths);
  const gstRate = settings.gstRate ?? 18;

  const exceedsThreshold = currentChargesTotal > effectiveGstThreshold;
  const gstApplied = Boolean(settings.gstApplicable && exceedsThreshold && gstRate > 0);
  const cycleTag =
    billingFrequency === 'QUARTERLY'
      ? 'Quarterly (3M)'
      : billingFrequency === 'HALF_YEARLY'
        ? 'Half-Yearly (6M)'
        : billingFrequency === 'YEARLY'
          ? 'Yearly (12M)'
          : 'Monthly';
  const thresholdNote =
    billingMonths > 1
      ? `₹${effectiveGstThreshold.toLocaleString('en-IN')} [₹${monthlyThreshold.toLocaleString('en-IN')} × ${billingMonths}]`
      : `₹${effectiveGstThreshold.toLocaleString('en-IN')}`;

  let gstReason = 'Non-GST Society (GST Applicable: No)';
  if (settings.gstApplicable) {
    gstReason = exceedsThreshold
      ? `GST ${gstRate}% applied (${cycleTag} maintenance ₹${currentChargesTotal.toFixed(2)} exceeds ${thresholdNote})`
      : `0% GST Exempt (${cycleTag} maintenance ₹${currentChargesTotal.toFixed(2)} does not exceed ${thresholdNote})`;
  }

  const lines: SocietyBillLineItem[] = baseLines.map((l, idx) => {
    const lineTaxRate = gstApplied && l.head.gstApplicable ? gstRate : 0;
    const totalTax = lineTaxRate > 0 ? round2((l.amount * lineTaxRate) / 100) : 0;
    const cgstAmount = totalTax > 0 ? round2(totalTax / 2) : 0;
    const sgstAmount = totalTax > 0 ? round2(totalTax - cgstAmount) : 0;
    return {
      id: `sline_${unit.id}_${l.head.id}_${idx}`,
      headId: l.head.id,
      headName: l.head.name,
      calculationType: l.head.calculationType,
      quantity: l.quantity,
      rate: l.rate,
      billingMonths,
      amount: l.amount,
      gstApplicable: Boolean(l.head.gstApplicable),
      gstRate: lineTaxRate,
      cgstAmount,
      sgstAmount,
      totalTax,
      totalAmount: round2(l.amount + totalTax),
      linkedAccountId: l.head.linkedAccountId || SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      hsnSacCode: l.head.hsnSacCode || '999598',
    };
  });

  const cgstAmount = round2(lines.reduce((s, l) => s + l.cgstAmount, 0));
  const sgstAmount = round2(lines.reduce((s, l) => s + l.sgstAmount, 0));
  const totalTax = round2(cgstAmount + sgstAmount);
  const rawTotal = round2(currentChargesTotal + totalTax);
  const grandTotal = Math.round(rawTotal);
  const roundOff = round2(grandTotal - rawTotal);

  return {
    billingFrequency,
    billingMonths,
    effectiveGstThreshold,
    lines,
    currentChargesTotal,
    gstApplied,
    gstReason,
    gstRate: gstApplied ? gstRate : 0,
    cgstAmount,
    sgstAmount,
    totalTax,
    roundOff,
    grandTotal,
  };
}

export function calculateDaysBetweenDates(fromIso?: string, toIso?: string): number {
  const fromNorm = normalizeDateISO(fromIso);
  const toNorm = normalizeDateISO(toIso);
  if (!fromNorm || !toNorm) return 0;
  const fromMs = Date.parse(`${fromNorm}T00:00:00Z`);
  const toMs = Date.parse(`${toNorm}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.floor((toMs - fromMs) / (1000 * 60 * 60 * 24));
}

export function calculateLateFeeForBill(
  bill: Pick<SocietyMaintenanceBill, 'dueDate' | 'grandTotal' | 'amountPaid' | 'status' | 'lateFeePaid'>,
  rawSettings?: Partial<SocietySettings> | null,
  asOfDate: string = new Date().toISOString().slice(0, 10)
): { overdueDays: number; lateFeeAmount: number; unpaidPrincipal: number } {
  const settings = normalizeSocietySettings(rawSettings);
  const unpaidPrincipal = Math.max(0, round2((bill.grandTotal || 0) - (bill.amountPaid || 0)));
  if (bill.status === 'CANCELLED' || bill.status === 'PAID' || unpaidPrincipal <= 0.01) {
    return { overdueDays: 0, lateFeeAmount: 0, unpaidPrincipal: 0 };
  }

  const overdueDays = calculateDaysBetweenDates(bill.dueDate, asOfDate);
  if (!settings.lateFeeEnabled || overdueDays <= settings.lateFeeGraceDays || settings.lateFeeValue <= 0) {
    return { overdueDays: Math.max(0, overdueDays), lateFeeAmount: 0, unpaidPrincipal };
  }

  let calculated = 0;
  if (settings.lateFeeType === 'PERCENT_PA') {
    calculated = (unpaidPrincipal * (settings.lateFeeValue / 100) * overdueDays) / 365;
  } else if (settings.lateFeeType === 'PERCENT_MONTHLY') {
    const months = Math.max(1, Math.ceil(overdueDays / 30));
    calculated = unpaidPrincipal * (settings.lateFeeValue / 100) * months;
  } else if (settings.lateFeeType === 'FIXED_PER_MONTH') {
    const months = Math.max(1, Math.ceil(overdueDays / 30));
    calculated = settings.lateFeeValue * months;
  } else if (settings.lateFeeType === 'FIXED_PER_DAY') {
    calculated = settings.lateFeeValue * overdueDays;
  }

  const remainingLateFee = Math.max(0, round2(calculated - (bill.lateFeePaid || 0)));
  return {
    overdueDays,
    lateFeeAmount: remainingLateFee,
    unpaidPrincipal,
  };
}

export function getUnitPreviousArrears(
  unit: SocietyUnit,
  bills: SocietyMaintenanceBill[],
  excludeBillingMonth?: string
): number {
  const opening = Math.max(0, round2(unit.openingArrears || 0));
  const priorUnpaidBills = (bills || [])
    .filter((b) => b.unitId === unit.id && b.status !== 'CANCELLED' && b.billingMonth !== excludeBillingMonth)
    .reduce((sum, b) => sum + Math.max(0, round2((b.grandTotal || 0) - (b.amountPaid || 0))), 0);
  return round2(opening + priorUnpaidBills);
}

export interface SocietyBillingPeriodInfo {
  key: string; // e.g., '2026-12', '2026-Q1', '2026-H1', 'FY2026-27'
  frequency: SocietyBillingFrequency;
  months: 1 | 3 | 6 | 12;
  label: string; // e.g., 'Dec 2026', 'Q1 (Apr–Jun 2026)', 'H1 (Apr–Sep 2026)', 'FY 2026-27'
  startMonth: string; // YYYY-MM
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  coveredMonths: string[]; // ['2026-04', ...]
}

const SHORT_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function buildMonthSpanList(startYear: number, startMonth1to12: number, count: number): string[] {
  const list: string[] = [];
  for (let i = 0; i < count; i++) {
    const abs = (startYear * 12 + (startMonth1to12 - 1)) + i;
    const yr = Math.floor(abs / 12);
    const mo = (abs % 12) + 1;
    list.push(`${yr}-${String(mo).padStart(2, '0')}`);
  }
  return list;
}

function lastDayOfMonthIso(year: number, month1to12: number): string {
  const d = new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
  return `${year}-${String(month1to12).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function resolveSocietyBillingPeriod(
  periodOrMonth: string,
  frequencyHint?: SocietyBillingFrequency | null
): SocietyBillingPeriodInfo {
  const raw = String(periodOrMonth || '').trim();

  // 1. Quarter token: 2026-Q1 .. 2026-Q4 (Indian FY: Q1=Apr-Jun 2026, Q2=Jul-Sep 2026, Q3=Oct-Dec 2026, Q4=Jan-Mar 2027)
  const qMatch = raw.match(/^(\d{4})-Q([1-4])$/i);
  if (qMatch) {
    const fyStartYr = parseInt(qMatch[1], 10);
    const q = parseInt(qMatch[2], 10) as 1 | 2 | 3 | 4;
    if (q === 1) {
      return {
        key: `${fyStartYr}-Q1`,
        frequency: 'QUARTERLY',
        months: 3,
        label: `Q1 (Apr–Jun ${fyStartYr})`,
        startMonth: `${fyStartYr}-04`,
        startDate: `${fyStartYr}-04-01`,
        endDate: `${fyStartYr}-06-30`,
        coveredMonths: buildMonthSpanList(fyStartYr, 4, 3),
      };
    }
    if (q === 2) {
      return {
        key: `${fyStartYr}-Q2`,
        frequency: 'QUARTERLY',
        months: 3,
        label: `Q2 (Jul–Sep ${fyStartYr})`,
        startMonth: `${fyStartYr}-07`,
        startDate: `${fyStartYr}-07-01`,
        endDate: `${fyStartYr}-09-30`,
        coveredMonths: buildMonthSpanList(fyStartYr, 7, 3),
      };
    }
    if (q === 3) {
      return {
        key: `${fyStartYr}-Q3`,
        frequency: 'QUARTERLY',
        months: 3,
        label: `Q3 (Oct–Dec ${fyStartYr})`,
        startMonth: `${fyStartYr}-10`,
        startDate: `${fyStartYr}-10-01`,
        endDate: `${fyStartYr}-12-31`,
        coveredMonths: buildMonthSpanList(fyStartYr, 10, 3),
      };
    }
    const calYr = fyStartYr + 1;
    return {
      key: `${fyStartYr}-Q4`,
      frequency: 'QUARTERLY',
      months: 3,
      label: `Q4 (Jan–Mar ${calYr})`,
      startMonth: `${calYr}-01`,
      startDate: `${calYr}-01-01`,
      endDate: `${calYr}-03-31`,
      coveredMonths: buildMonthSpanList(calYr, 1, 3),
    };
  }

  // 2. Half-Year token: 2026-H1 (Apr–Sep 2026) or 2026-H2 (Oct 2026–Mar 2027)
  const hMatch = raw.match(/^(\d{4})-H([12])$/i);
  if (hMatch) {
    const fyStartYr = parseInt(hMatch[1], 10);
    const h = parseInt(hMatch[2], 10) as 1 | 2;
    if (h === 1) {
      return {
        key: `${fyStartYr}-H1`,
        frequency: 'HALF_YEARLY',
        months: 6,
        label: `H1 (Apr–Sep ${fyStartYr})`,
        startMonth: `${fyStartYr}-04`,
        startDate: `${fyStartYr}-04-01`,
        endDate: `${fyStartYr}-09-30`,
        coveredMonths: buildMonthSpanList(fyStartYr, 4, 6),
      };
    }
    const nextYr = fyStartYr + 1;
    return {
      key: `${fyStartYr}-H2`,
      frequency: 'HALF_YEARLY',
      months: 6,
      label: `H2 (Oct ${fyStartYr}–Mar ${nextYr})`,
      startMonth: `${fyStartYr}-10`,
      startDate: `${fyStartYr}-10-01`,
      endDate: `${nextYr}-03-31`,
      coveredMonths: buildMonthSpanList(fyStartYr, 10, 6),
    };
  }

  // 3. Yearly FY token: FY2026-27 or FY 2026-27 or 2026-FY
  const fyMatch = raw.match(/^FY\s*(\d{4})(?:-\d{2,4})?$/i) || raw.match(/^(\d{4})-FY$/i);
  if (fyMatch) {
    const fyStartYr = parseInt(fyMatch[1], 10);
    const nextYr = fyStartYr + 1;
    const shortNext = String(nextYr).slice(-2);
    return {
      key: `FY${fyStartYr}-${shortNext}`,
      frequency: 'YEARLY',
      months: 12,
      label: `FY ${fyStartYr}-${shortNext}`,
      startMonth: `${fyStartYr}-04`,
      startDate: `${fyStartYr}-04-01`,
      endDate: `${nextYr}-03-31`,
      coveredMonths: buildMonthSpanList(fyStartYr, 4, 12),
    };
  }

  // 4. YYYY-MM (paired with optional frequencyHint)
  const ymMatch = raw.match(/^(\d{4})-(\d{2})$/);
  if (ymMatch) {
    const yr = parseInt(ymMatch[1], 10);
    const mo = parseInt(ymMatch[2], 10);
    const freq = frequencyHint ? normalizeSocietyBillingFrequency(frequencyHint) : 'MONTHLY';
    if (freq === 'QUARTERLY') {
      const fyYr = mo >= 4 ? yr : yr - 1;
      const q = mo >= 4 && mo <= 6 ? 1 : mo >= 7 && mo <= 9 ? 2 : mo >= 10 && mo <= 12 ? 3 : 4;
      return resolveSocietyBillingPeriod(`${fyYr}-Q${q}`, 'QUARTERLY');
    }
    if (freq === 'HALF_YEARLY') {
      const fyYr = mo >= 4 ? yr : yr - 1;
      const h = mo >= 4 && mo <= 9 ? 1 : 2;
      return resolveSocietyBillingPeriod(`${fyYr}-H${h}`, 'HALF_YEARLY');
    }
    if (freq === 'YEARLY') {
      const fyYr = mo >= 4 ? yr : yr - 1;
      return resolveSocietyBillingPeriod(`FY${fyYr}-${String(fyYr + 1).slice(-2)}`, 'YEARLY');
    }
    return {
      key: `${yr}-${String(mo).padStart(2, '0')}`,
      frequency: 'MONTHLY',
      months: 1,
      label: `${SHORT_MONTH_NAMES[mo - 1] || ymMatch[2]} ${yr}`,
      startMonth: `${yr}-${String(mo).padStart(2, '0')}`,
      startDate: `${yr}-${String(mo).padStart(2, '0')}-01`,
      endDate: lastDayOfMonthIso(yr, mo),
      coveredMonths: [`${yr}-${String(mo).padStart(2, '0')}`],
    };
  }

  const fallbackYm = new Date().toISOString().slice(0, 7);
  return {
    key: raw || fallbackYm,
    frequency: frequencyHint ? normalizeSocietyBillingFrequency(frequencyHint) : 'MONTHLY',
    months: getBillingFrequencyMonths(frequencyHint),
    label: raw || fallbackYm,
    startMonth: fallbackYm,
    startDate: `${fallbackYm}-01`,
    endDate: `${fallbackYm}-28`,
    coveredMonths: [fallbackYm],
  };
}

export function getSocietyBillingPeriodOptions(
  frequency: SocietyBillingFrequency,
  refDate: Date = new Date()
): SocietyBillingPeriodInfo[] {
  const norm = normalizeSocietyBillingFrequency(frequency);
  const y = refDate.getFullYear();
  const m = refDate.getMonth() + 1;
  const curFyStartYear = m >= 4 ? y : y - 1;
  const fyYears = [curFyStartYear - 1, curFyStartYear, curFyStartYear + 1];

  if (norm === 'QUARTERLY') {
    const out: SocietyBillingPeriodInfo[] = [];
    for (const fy of fyYears) {
      for (const q of [1, 2, 3, 4]) {
        out.push(resolveSocietyBillingPeriod(`${fy}-Q${q}`, 'QUARTERLY'));
      }
    }
    return out;
  }
  if (norm === 'HALF_YEARLY') {
    const out: SocietyBillingPeriodInfo[] = [];
    for (const fy of fyYears) {
      for (const h of [1, 2]) {
        out.push(resolveSocietyBillingPeriod(`${fy}-H${h}`, 'HALF_YEARLY'));
      }
    }
    return out;
  }
  if (norm === 'YEARLY') {
    return [curFyStartYear - 2, curFyStartYear - 1, curFyStartYear, curFyStartYear + 1].map((fy) =>
      resolveSocietyBillingPeriod(`FY${fy}-${String(fy + 1).slice(-2)}`, 'YEARLY')
    );
  }

  // Monthly: all 12 months of current & adjacent months around curFyStartYear
  const out: SocietyBillingPeriodInfo[] = [];
  for (const fy of [curFyStartYear - 1, curFyStartYear]) {
    for (const ym of buildMonthSpanList(fy, 4, 12)) {
      out.push(resolveSocietyBillingPeriod(ym, 'MONTHLY'));
    }
  }
  return out;
}

export function getSocietyBillCoveredMonths(
  bill: Pick<SocietyMaintenanceBill, 'billingMonth' | 'billingFrequency' | 'billingStartDate'>
): string[] {
  return resolveSocietyBillingPeriod(bill.billingMonth, bill.billingFrequency).coveredMonths;
}

export function formatBillingMonthLabel(
  billingMonth: string,
  billingFrequency?: SocietyBillingFrequency | null,
  customPeriodLabel?: string | null
): string {
  if (customPeriodLabel && customPeriodLabel.trim()) return customPeriodLabel.trim();
  const raw = String(billingMonth || '').trim();
  if (!raw) return '';
  if (/^\d{4}-Q[1-4]$/i.test(raw) || /^\d{4}-H[12]$/i.test(raw) || /^FY\s*\d{4}/i.test(raw)) {
    return resolveSocietyBillingPeriod(raw).label;
  }
  if (billingFrequency && normalizeSocietyBillingFrequency(billingFrequency) !== 'MONTHLY') {
    return resolveSocietyBillingPeriod(raw, billingFrequency).label;
  }
  const match = raw.match(/^(\d{4})-(\d{2})$/);
  if (!match) return raw;
  const monthIdx = parseInt(match[2], 10) - 1;
  return `${SHORT_MONTH_NAMES[monthIdx] || match[2]} ${match[1]}`;
}

export function buildSocietySalesInvoiceFromBill(
  bill: SocietyMaintenanceBill,
  unit: SocietyUnit,
  data: Pick<AppData, 'accounts' | 'company'>,
  settings: SocietySettings
): SalesInvoice {
  const periodLabel = formatBillingMonthLabel(bill.billingMonth, bill.billingFrequency, bill.billingPeriodLabel);
  const companyState = data.company?.state || 'Maharashtra';

  const items: InvoiceItem[] = bill.lines.map((line, idx) => {
    const months = Math.max(1, Number(line.billingMonths || bill.billingMonths || 1));
    const itemUnit =
      line.calculationType === 'PER_SQ_FT'
        ? 'SqFt'
        : line.calculationType === 'PER_PARKING_SLOT'
          ? 'Slot'
          : months > 1
            ? 'Months'
            : 'Month';
    const invQty = line.calculationType === 'FIXED' ? months : line.quantity;
    const invRate =
      line.calculationType === 'FIXED'
        ? line.rate
        : invQty > 0
          ? round2(line.amount / invQty)
          : line.rate;
    const cycleSuffix =
      months > 1 ? ` · ${months} Mos @ ₹${line.rate}/mo` : '';

    return {
      id: `${bill.id}_inv_item_${idx}`,
      itemId: line.headId,
      itemName: `${line.headName} (${periodLabel})`,
      description: `Flat/Unit ${unit.unitNumber} (${unit.wingName})${cycleSuffix}`,
      hsnSacCode: line.hsnSacCode || '999598',
      quantity: invQty,
      unit: itemUnit,
      rate: invRate,
      discountPercent: 0,
      taxRate: bill.gstApplied ? line.gstRate : 0,
      taxAmount: bill.gstApplied ? line.totalTax : 0,
      totalAmount: line.totalAmount,
    };
  });

  // Split any Sinking Fund / Repair Fund credits cleanly out of primary Maintenance Income
  const fundMap = new Map<string, number>();
  for (const line of bill.lines) {
    const accId = line.linkedAccountId || SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME;
    if (accId !== SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME && line.amount > 0) {
      fundMap.set(accId, round2((fundMap.get(accId) || 0) + line.amount));
    }
  }

  const extraLedgerLines: ExtraInvoiceLedgerLine[] = [];
  const fundReclassTotal = round2(Array.from(fundMap.values()).reduce((s, v) => s + v, 0));
  if (fundReclassTotal > 0) {
    extraLedgerLines.push({
      accountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
      accountName: 'Society Maintenance Charges Income',
      debit: fundReclassTotal,
      credit: 0,
    });
    for (const [accId, amt] of fundMap.entries()) {
      const matchedAcc = (data.accounts || []).find((a) => a.id === accId);
      extraLedgerLines.push({
        accountId: accId,
        accountName: matchedAcc?.name || accId,
        debit: 0,
        credit: amt,
      });
    }
  }

  return {
    id: bill.linkedInvoiceId || `inv_soc_${bill.id}`,
    invoiceNumber: bill.billNumber,
    date: bill.billDate,
    dueDate: bill.dueDate,
    invoiceType: bill.gstApplied ? 'TAX_INVOICE' : 'EXEMPT',
    partyId: bill.partyId,
    partyName: buildPartyDisplayNameForUnit(unit),
    partyGstin: 'URP',
    partyGstCategory: 'UNREGISTERED',
    partyAddress: `${unit.wingName}, Flat/Unit ${unit.unitNumber}`,
    partyState: companyState,
    placeOfSupply: companyState,
    isInterState: false,
    items,
    subtotal: bill.currentChargesTotal,
    totalDiscount: 0,
    cgstAmount: bill.gstApplied ? bill.cgstAmount : 0,
    sgstAmount: bill.gstApplied ? bill.sgstAmount : 0,
    igstAmount: 0,
    totalTax: bill.gstApplied ? bill.totalTax : 0,
    roundOff: bill.roundOff,
    registrationTypeAtSupply: settings.gstApplicable ? 'REGULAR' : 'UNREGISTERED',
    grandTotal: bill.grandTotal,
    amountPaid: 0, // Receipts are posted via balanced RECEIPT vouchers so Party Outstandings & Debtors stay reconciled
    status: 'UNPAID',
    notes: `Housing Society Maintenance Bill — ${periodLabel} | Unit: ${unit.wingName} ${unit.unitNumber}`,
    primaryAccountId: SOCIETY_ACCOUNT_IDS.MAINTENANCE_INCOME,
    ...(extraLedgerLines.length > 0 ? { extraLedgerLines } : {}),
    skipStockDeduction: true,
    ...(bill.isDemoData ? { isDemoData: true } as any : {}),
  };
}

export interface BulkBillGenerationResult {
  generatedBills: SocietyMaintenanceBill[];
  generatedInvoices: SalesInvoice[];
  skippedAlreadyBilledCount: number;
  skippedZeroAmountCount: number;
  updatedData: AppData;
}

export function generateBulkMonthlySocietyBills(
  data: AppData,
  params: {
    billingMonth: string; // YYYY-MM or canonical period key (YYYY-Q1, YYYY-H1, FYYYYY-YY)
    billingFrequency?: SocietyBillingFrequency;
    billDate: string; // YYYY-MM-DD
    dueDate: string; // YYYY-MM-DD
    unitIds?: string[]; // Optional subset of units; defaults to all active units
    isDemoData?: boolean;
  }
): BulkBillGenerationResult {
  const settings = normalizeSocietySettings(data.societySettings);
  const frequency = normalizeSocietyBillingFrequency(params.billingFrequency || settings.billingFrequency);
  const periodInfo = resolveSocietyBillingPeriod(params.billingMonth, frequency);
  const accountsWithSociety = ensureSocietyAccounts(data.accounts || []);
  const units = data.societyUnits || [];
  const heads = (data.societyMaintenanceHeads && data.societyMaintenanceHeads.length > 0)
    ? data.societyMaintenanceHeads
    : createDefaultSocietyMaintenanceHeads();
  const existingBills = data.societyBills || [];
  const existingInvoices = data.invoices || [];

  const { units: syncedUnits, parties: syncedParties } = syncUnitsWithParties(
    units,
    data.parties || [],
    data.company?.state || 'Maharashtra',
    data.company?.stateCode || '27'
  );

  const selectedSet = params.unitIds && params.unitIds.length > 0 ? new Set(params.unitIds) : null;
  const targetUnits = syncedUnits.filter(
    (u) => u.status === 'ACTIVE' && (!selectedSet || selectedSet.has(u.id))
  );

  const periodCompact = periodInfo.key.replace(/[^a-zA-Z0-9]/g, '');
  const targetMonthsSet = new Set(periodInfo.coveredMonths);
  const existingPeriodUnitIds = new Set(
    existingBills
      .filter((b) => {
        if (b.status === 'CANCELLED') return false;
        if (b.billingMonth === periodInfo.key) return true;
        const bMonths = getSocietyBillCoveredMonths(b);
        return bMonths.some((m) => targetMonthsSet.has(m));
      })
      .map((b) => b.unitId)
  );

  let sequence = existingBills.filter((b) => b.billingMonth === periodInfo.key).length;
  let skippedAlreadyBilledCount = 0;
  let skippedZeroAmountCount = 0;

  const generatedBills: SocietyMaintenanceBill[] = [];
  const generatedInvoices: SalesInvoice[] = [];

  for (const unit of targetUnits) {
    if (existingPeriodUnitIds.has(unit.id)) {
      skippedAlreadyBilledCount += 1;
      continue;
    }

    const breakdown = computeUnitMaintenanceCharges(unit, heads, settings, periodInfo.frequency);
    if (breakdown.grandTotal <= 0 || breakdown.lines.length === 0) {
      skippedZeroAmountCount += 1;
      continue;
    }

    sequence += 1;
    const billId = `${params.isDemoData ? 'demo_' : ''}soc_bill_${periodCompact}_${unit.id}_${Date.now()}_${sequence}`;
    const cleanUnitSlug = unit.unitNumber.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
    const billNumber = `${settings.billPrefix}${periodCompact}/${cleanUnitSlug}-${String(sequence).padStart(3, '0')}`;

    const previousArrears = getUnitPreviousArrears(unit, existingBills, periodInfo.key);
    const linkedInvoiceId = `${params.isDemoData ? 'demo_' : ''}inv_soc_${periodCompact}_${unit.id}_${sequence}`;

    const bill: SocietyMaintenanceBill = {
      id: billId,
      billNumber,
      billingMonth: periodInfo.key,
      billingFrequency: periodInfo.frequency,
      billingMonths: periodInfo.months,
      billingPeriodLabel: periodInfo.label,
      billingStartDate: periodInfo.startDate,
      billingEndDate: periodInfo.endDate,
      billDate: params.billDate,
      dueDate: params.dueDate,
      unitId: unit.id,
      wingId: unit.wingId,
      wingName: unit.wingName,
      unitNumber: unit.unitNumber,
      memberName: unit.memberName,
      mobile: unit.mobile,
      email: unit.email,
      ownershipType: unit.ownershipType,
      areaSqFt: unit.areaSqFt,
      parkingSlots: unit.parkingSlots,
      partyId: unit.linkedPartyId,
      lines: breakdown.lines,
      currentChargesTotal: breakdown.currentChargesTotal,
      gstApplied: breakdown.gstApplied,
      gstRate: breakdown.gstRate,
      cgstAmount: breakdown.cgstAmount,
      sgstAmount: breakdown.sgstAmount,
      totalTax: breakdown.totalTax,
      roundOff: breakdown.roundOff,
      grandTotal: breakdown.grandTotal,
      previousArrears,
      lateFeeApplied: 0,
      lateFeePaid: 0,
      totalPayableWithArrears: round2(breakdown.grandTotal + previousArrears),
      amountPaid: 0,
      status: 'UNPAID',
      linkedInvoiceId,
      notes: settings.termsAndNotes || '',
      createdAt: new Date().toISOString(),
      ...(params.isDemoData || unit.isDemoData ? { isDemoData: true } : {}),
    };

    const salesInv = buildSocietySalesInvoiceFromBill(
      bill,
      unit,
      { accounts: accountsWithSociety, company: data.company },
      settings
    );

    generatedBills.push(bill);
    generatedInvoices.push(salesInv);
  }

  const updatedData: AppData = {
    ...data,
    accounts: accountsWithSociety,
    parties: syncedParties,
    societySettings: settings,
    societyUnits: syncedUnits,
    societyMaintenanceHeads: heads,
    societyBills: [...generatedBills, ...existingBills],
    invoices: [...generatedInvoices, ...existingInvoices],
  };

  return {
    generatedBills,
    generatedInvoices,
    skippedAlreadyBilledCount,
    skippedZeroAmountCount,
    updatedData,
  };
}

export interface RecordSocietyReceiptParams {
  billId: string;
  amount: number; // Principal amount collected against the maintenance bill
  lateFeeCollected?: number;
  date: string;
  paymentMode: SocietyPaymentMode;
  depositAccountId: string;
  referenceNo?: string;
  chequeDate?: string;
  bankName?: string;
  narration?: string;
  isDemoData?: boolean;
}

function getNextReceiptSequence(existingVouchers: Voucher[], prefix: string): number {
  let maxSeq = 0;
  for (const v of existingVouchers || []) {
    const vNo = String(v?.voucherNumber || '').trim();
    if (!vNo.startsWith(prefix)) continue;
    const parsed = parseInt(vNo.slice(prefix.length), 10);
    if (Number.isFinite(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }
  return maxSeq + 1;
}

export function recordSocietyMaintenanceReceipt(
  data: AppData,
  params: RecordSocietyReceiptParams
): { receipt: SocietyReceipt; updatedData: AppData } {
  const settings = normalizeSocietySettings(data.societySettings);
  const accountsWithSociety = ensureSocietyAccounts(data.accounts || []);
  const bills = data.societyBills || [];
  const bill = bills.find((b) => b.id === params.billId);
  if (!bill) {
    throw new Error('Selected maintenance bill not found.');
  }

  const principalAmount = Math.max(0, round2(params.amount));
  const lateFeeAmount = Math.max(0, round2(params.lateFeeCollected || 0));
  const totalReceived = round2(principalAmount + lateFeeAmount);
  if (totalReceived <= 0) {
    throw new Error('Receipt amount must be greater than zero.');
  }

  const depositAcc =
    accountsWithSociety.find((a) => a.id === params.depositAccountId) ||
    accountsWithSociety.find((a) => (params.paymentMode === 'CASH' ? a.id === 'acc_cash' : isBankLedger(a))) ||
    accountsWithSociety.find((a) => a.id === 'acc_bank') || {
      id: params.paymentMode === 'CASH' ? 'acc_cash' : 'acc_bank',
      code: params.paymentMode === 'CASH' ? '1010' : '1020',
      name: params.paymentMode === 'CASH' ? 'Cash in Hand' : 'Bank Account',
    };

  const existingReceipts = data.societyReceipts || [];
  const existingVouchers = data.vouchers || [];
  const nextReceiptSeq = existingReceipts.length + 1;
  const receiptId = `${params.isDemoData ? 'demo_' : ''}soc_rcpt_${Date.now()}_${nextReceiptSeq}`;
  const receiptNumber = `${settings.receiptPrefix}${new Date().getFullYear()}/${String(nextReceiptSeq).padStart(4, '0')}`;

  const createdVouchers: Voucher[] = [];
  let linkedVoucherId: string | undefined;
  let linkedLateFeeVoucherId: string | undefined;

  if (principalAmount > 0) {
    const vchSeq = getNextReceiptSequence(existingVouchers, 'RCP/SOC/');
    const vchId = `${params.isDemoData ? 'demo_' : ''}vch_soc_${Date.now()}_${vchSeq}`;
    const vchNum = `RCP/SOC/${String(vchSeq).padStart(4, '0')}`;
    const voucherPaymentMode: Voucher['paymentMode'] =
      params.paymentMode === 'CASH'
        ? 'CASH'
        : params.paymentMode === 'UPI'
          ? 'UPI'
          : params.paymentMode === 'CHEQUE'
            ? 'CHEQUE'
            : 'BANK_TRANSFER';

    const partyName = `${bill.unitNumber} - ${bill.memberName}`;
    const voucher: Voucher = {
      id: vchId,
      voucherNumber: vchNum,
      type: 'RECEIPT',
      date: params.date,
      paymentMode: voucherPaymentMode,
      bankAccountId: depositAcc.id,
      linkedInvoiceId: bill.linkedInvoiceId,
      partyId: bill.partyId,
      partyName,
      referenceNo: params.referenceNo || bill.billNumber,
      instrumentNumber: params.referenceNo || undefined,
      narration:
        params.narration ||
        `Society Maintenance Receipt ${receiptNumber} for ${bill.wingName} ${bill.unitNumber} (${formatBillingMonthLabel(bill.billingMonth, bill.billingFrequency, bill.billingPeriodLabel)})`,
      totalAmount: principalAmount,
      entries: [
        {
          id: `${vchId}_dr`,
          accountId: depositAcc.id,
          accountName: depositAcc.name,
          accountCode: depositAcc.code || '1020',
          debit: principalAmount,
          credit: 0,
        },
        {
          id: `${vchId}_cr`,
          accountId: 'acc_debtors',
          accountName: 'Sundry Debtors (Receivables)',
          accountCode: '1100',
          debit: 0,
          credit: principalAmount,
        },
      ],
      ...(params.isDemoData ? { isDemoData: true } as any : {}),
    };
    createdVouchers.push(voucher);
    linkedVoucherId = vchId;
  }

  if (lateFeeAmount > 0) {
    const lfSeq = getNextReceiptSequence(existingVouchers, 'RCP/LF/');
    const lfVchId = `${params.isDemoData ? 'demo_' : ''}vch_soc_lf_${Date.now()}_${lfSeq}`;
    const lfAcc = accountsWithSociety.find((a) => a.id === SOCIETY_ACCOUNT_IDS.LATE_FEE_INCOME);
    const lfVoucher: Voucher = {
      id: lfVchId,
      voucherNumber: `RCP/LF/${String(lfSeq).padStart(4, '0')}`,
      type: 'RECEIPT',
      date: params.date,
      paymentMode:
        params.paymentMode === 'CASH'
          ? 'CASH'
          : params.paymentMode === 'UPI'
            ? 'UPI'
            : params.paymentMode === 'CHEQUE'
              ? 'CHEQUE'
              : 'BANK_TRANSFER',
      bankAccountId: depositAcc.id,
      referenceNo: params.referenceNo || bill.billNumber,
      instrumentNumber: params.referenceNo || undefined,
      narration: `Late Fee / Penalty collected on ${bill.billNumber} (${bill.unitNumber} - ${bill.memberName})`,
      totalAmount: lateFeeAmount,
      entries: [
        {
          id: `${lfVchId}_dr`,
          accountId: depositAcc.id,
          accountName: depositAcc.name,
          accountCode: depositAcc.code || '1020',
          debit: lateFeeAmount,
          credit: 0,
        },
        {
          id: `${lfVchId}_cr`,
          accountId: SOCIETY_ACCOUNT_IDS.LATE_FEE_INCOME,
          accountName: lfAcc?.name || 'Society Late Fee & Penalty Income',
          accountCode: lfAcc?.code || '4135',
          debit: 0,
          credit: lateFeeAmount,
        },
      ],
      ...(params.isDemoData ? { isDemoData: true } as any : {}),
    };
    createdVouchers.push(lfVoucher);
    linkedLateFeeVoucherId = lfVchId;
  }

  const nextAmountPaid = round2((bill.amountPaid || 0) + principalAmount);
  const nextLateFeePaid = round2((bill.lateFeePaid || 0) + lateFeeAmount);
  const nextStatus: SocietyMaintenanceBill['status'] =
    nextAmountPaid >= bill.grandTotal - 0.01 ? 'PAID' : nextAmountPaid > 0 ? 'PARTIAL' : 'UNPAID';

  const updatedBills = bills.map((b) =>
    b.id === bill.id
      ? {
          ...b,
          amountPaid: nextAmountPaid,
          lateFeePaid: nextLateFeePaid,
          lateFeeApplied: Math.max(b.lateFeeApplied || 0, nextLateFeePaid),
          status: nextStatus,
        }
      : b
  );

  // Sync status label on the corresponding SalesInvoice while keeping amountPaid = 0 to prevent Debtors/Outstandings double-subtraction
  const updatedInvoices = (data.invoices || []).map((inv) =>
    inv.id === bill.linkedInvoiceId
      ? {
          ...inv,
          status: nextStatus,
        }
      : inv
  );

  const receipt: SocietyReceipt = {
    id: receiptId,
    receiptNumber,
    date: params.date,
    billId: bill.id,
    billNumber: bill.billNumber,
    billingMonth: bill.billingMonth,
    billingFrequency: bill.billingFrequency,
    billingMonths: bill.billingMonths,
    billingPeriodLabel: bill.billingPeriodLabel || formatBillingMonthLabel(bill.billingMonth, bill.billingFrequency),
    unitId: bill.unitId,
    wingName: bill.wingName,
    unitNumber: bill.unitNumber,
    memberName: bill.memberName,
    partyId: bill.partyId,
    amount: principalAmount,
    lateFeeCollected: lateFeeAmount,
    totalReceived,
    paymentMode: params.paymentMode,
    depositAccountId: depositAcc.id,
    depositAccountName: depositAcc.name,
    referenceNo: params.referenceNo,
    chequeDate: params.chequeDate,
    bankName: params.bankName,
    narration: params.narration,
    linkedVoucherId,
    linkedLateFeeVoucherId,
    createdAt: new Date().toISOString(),
    ...(params.isDemoData || bill.isDemoData ? { isDemoData: true } : {}),
  };

  return {
    receipt,
    updatedData: {
      ...data,
      accounts: accountsWithSociety,
      societySettings: settings,
      societyBills: updatedBills,
      societyReceipts: [receipt, ...existingReceipts],
      vouchers: [...createdVouchers, ...existingVouchers],
      invoices: updatedInvoices,
    },
  };
}

export function buildSocietyDefaulterAgeingReport(
  data: Pick<AppData, 'societyUnits' | 'societyBills' | 'societySettings'>,
  asOfDate: string = new Date().toISOString().slice(0, 10)
): SocietyDefaulterAgeingRow[] {
  const units = data.societyUnits || [];
  const bills = data.societyBills || [];
  const settings = normalizeSocietySettings(data.societySettings);

  const rows: SocietyDefaulterAgeingRow[] = [];

  for (const unit of units) {
    const unitBills = bills.filter(
      (b) => b.unitId === unit.id && b.status !== 'CANCELLED' && round2((b.grandTotal || 0) - (b.amountPaid || 0)) > 0.01
    );
    const openingArrears = Math.max(0, round2(unit.openingArrears || 0));

    let currentPendingBills = 0;
    let accruedLateFee = 0;
    let culturalFundDue = 0;
    let otherChargesDue = 0;
    let bucket0to30 = 0;
    let bucket31to60 = 0;
    let bucket61to90 = 0;
    let bucket90Plus = openingArrears;
    let oldestDueDate = '';
    let maxOverdueDays = 0;

    for (const bill of unitBills) {
      const pending = Math.max(0, round2((bill.grandTotal || 0) - (bill.amountPaid || 0)));
      if (pending <= 0.01) continue;

      currentPendingBills = round2(currentPendingBills + pending);
      const lf = calculateLateFeeForBill(bill, settings, asOfDate);
      accruedLateFee = round2(accruedLateFee + lf.lateFeeAmount);

      for (const line of bill.lines || []) {
        if (line.linkedAccountId === SOCIETY_ACCOUNT_IDS.CULTURAL_FUND || /cultural|ganesh|navratri|festival/i.test(line.headName)) {
          culturalFundDue = round2(culturalFundDue + pending);
        } else if (line.linkedAccountId === SOCIETY_ACCOUNT_IDS.OTHER_CHARGES || /other/i.test(line.headName)) {
          otherChargesDue = round2(otherChargesDue + pending);
        }
      }

      const ageDays = Math.max(0, calculateDaysBetweenDates(bill.dueDate || bill.billDate, asOfDate));
      if (ageDays > maxOverdueDays) maxOverdueDays = ageDays;
      if (!oldestDueDate || (bill.dueDate && bill.dueDate < oldestDueDate)) {
        oldestDueDate = bill.dueDate;
      }

      if (ageDays <= 30) {
        bucket0to30 = round2(bucket0to30 + pending);
      } else if (ageDays <= 60) {
        bucket31to60 = round2(bucket31to60 + pending);
      } else if (ageDays <= 90) {
        bucket61to90 = round2(bucket61to90 + pending);
      } else {
        bucket90Plus = round2(bucket90Plus + pending);
      }
    }

    const totalDue = round2(openingArrears + currentPendingBills + accruedLateFee);
    if (totalDue <= 0.01) continue;

    const vehicles = Array.isArray(unit.vehicles) ? unit.vehicles : [];
    const twoWheelers = vehicles.filter((v) => v.vehicleType === 'TWO_WHEELER').length;
    const fourWheelers = vehicles.filter((v) => v.vehicleType === 'FOUR_WHEELER').length;
    const vehicleSummary =
      vehicles.length > 0
        ? `${vehicles.length} Total (${twoWheelers} 2W, ${fourWheelers} 4W) — ${vehicles.map((v) => v.vehicleNumber).filter(Boolean).join(', ')}`
        : unit.vehicleNumbers || 'No Vehicles Registered';

    rows.push({
      unitId: unit.id,
      wingName: unit.wingName,
      unitNumber: unit.unitNumber,
      memberName: unit.memberName,
      mobile: unit.mobile || '',
      ownershipType: unit.ownershipType,
      vehicles,
      vehicleSummary,
      openingArrears,
      currentPendingBills,
      accruedLateFee,
      culturalFundDue,
      otherChargesDue,
      totalDue,
      bucket0to30,
      bucket31to60,
      bucket61to90,
      bucket90Plus,
      oldestDueDate: oldestDueDate || '-',
      unpaidBillsCount: unitBills.length,
      overdueDays: maxOverdueDays,
    });
  }

  return rows.sort((a, b) => b.totalDue - a.totalDue);
}

export function buildSocietyWhatsAppReminderUrl(params: {
  societyName: string;
  memberName: string;
  mobile: string;
  unitLabel: string;
  totalDue: number;
  dueDate?: string;
  billNumber?: string;
  billingPeriodLabel?: string;
  upiId?: string;
  isHindi?: boolean;
}): string {
  const digits = String(params.mobile || '').replace(/\D+/g, '');
  const phone10 = digits.length >= 10 ? digits.slice(-10) : digits;
  const intlPhone = phone10.length === 10 ? `91${phone10}` : digits;

  const amountStr = `₹${round2(params.totalDue).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const periodSegmentHi = params.billingPeriodLabel ? ` (${params.billingPeriodLabel})` : '';
  const periodSegmentEn = params.billingPeriodLabel ? ` (${params.billingPeriodLabel})` : '';
  const lines = params.isHindi
    ? [
        `नमस्ते ${params.memberName} जी,`,
        `*${params.societyName}* की ओर से मेंटेनेंस रिमाइंडर${periodSegmentHi}:`,
        `फ्लैट/यूनिट: *${params.unitLabel}*`,
        ...(params.billNumber ? [`बिल नं.: ${params.billNumber}`] : []),
        `कुल बकाया राशि: *${amountStr}*`,
        ...(params.dueDate && params.dueDate !== '-' ? [`देय तिथि: ${params.dueDate}`] : []),
        ...(params.upiId ? [`UPI से तुरंत भुगतान करें: ${params.upiId}`] : []),
        `कृपया समय पर भुगतान कर रसीद प्राप्त करें। धन्यवाद।`,
      ]
    : [
        `Dear ${params.memberName},`,
        `Maintenance Payment Reminder from *${params.societyName}*${periodSegmentEn}:`,
        `Unit: *${params.unitLabel}*`,
        ...(params.billNumber ? [`Bill No: ${params.billNumber}`] : []),
        `Total Pending Dues: *${amountStr}*`,
        ...(params.dueDate && params.dueDate !== '-' ? [`Due Date: ${params.dueDate}`] : []),
        ...(params.upiId ? [`Pay instantly via UPI ID: ${params.upiId}`] : []),
        `Kindly clear the dues at your earliest convenience. Thank you!`,
      ];

  const encoded = encodeURIComponent(lines.join('\n'));
  return intlPhone ? `https://wa.me/${intlPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSocietyIncomeExpenditureReport(
  data: AppData,
  fromDate?: string,
  toDate?: string
): SocietyIncomeExpenditureReport {
  const accountsWithSociety = ensureSocietyAccounts(data.accounts || []);
  const normFrom = normalizeDateISO(fromDate);
  const normTo = normalizeDateISO(toDate);

  const inRange = (d?: string) => {
    if (!normFrom && !normTo) return true;
    const iso = normalizeDateISO(d);
    if (!iso) return false;
    if (normFrom && iso < normFrom) return false;
    if (normTo && iso > normTo) return false;
    return true;
  };

  const scopedData: AppData = {
    ...data,
    accounts: accountsWithSociety,
    invoices: (data.invoices || []).filter((i) => inRange(i.date)),
    purchaseInvoices: (data.purchaseInvoices || []).filter((p) => inRange(p.date)),
    vouchers: (data.vouchers || []).filter((v) => inRange(v.date)),
    debitCreditNotes: (data.debitCreditNotes || []).filter((n) => inRange(n.date)),
  };

  const balancesMap = calculateAccountBalances(scopedData);

  const incomeLines: SocietyIncomeExpenditureReport['incomeLines'] = [];
  const expenseLines: SocietyIncomeExpenditureReport['expenseLines'] = [];

  for (const bal of balancesMap.values()) {
    if (!bal || bal.account.id === 'acc_diff_opening_bal') continue;
    if (bal.account.category === 'REVENUE') {
      const amt = round2(bal.balanceType === 'CR' ? bal.netBalance : -bal.netBalance);
      if (Math.abs(amt) > 0.01) {
        incomeLines.push({
          accountId: bal.account.id,
          accountName: bal.account.name,
          code: bal.account.code,
          amount: amt,
        });
      }
    } else if (bal.account.category === 'EXPENSE') {
      const amt = round2(bal.balanceType === 'DR' ? bal.netBalance : -bal.netBalance);
      if (Math.abs(amt) > 0.01) {
        expenseLines.push({
          accountId: bal.account.id,
          accountName: bal.account.name,
          code: bal.account.code,
          amount: amt,
        });
      }
    }
  }

  // Sinking & Repair Fund reserves from cumulative balances so Reserves reflect full society corpus
  const fullBalances = calculateAccountBalances({ ...data, accounts: accountsWithSociety });
  const sinkingBalObj = fullBalances.get(SOCIETY_ACCOUNT_IDS.SINKING_FUND);
  const repairBalObj = fullBalances.get(SOCIETY_ACCOUNT_IDS.REPAIR_FUND);

  const sinkingFundBalance = sinkingBalObj
    ? round2(sinkingBalObj.balanceType === 'CR' ? sinkingBalObj.netBalance : -sinkingBalObj.netBalance)
    : 0;
  const repairFundBalance = repairBalObj
    ? round2(repairBalObj.balanceType === 'CR' ? repairBalObj.netBalance : -repairBalObj.netBalance)
    : 0;

  const totalIncome = round2(incomeLines.reduce((s, r) => s + r.amount, 0));
  const totalExpense = round2(expenseLines.reduce((s, r) => s + r.amount, 0));

  const scopedBills = (data.societyBills || []).filter((b) => b.status !== 'CANCELLED' && inRange(b.billDate));
  const scopedReceipts = (data.societyReceipts || []).filter((r) => inRange(r.date));

  const totalBilledInPeriod = round2(scopedBills.reduce((s, b) => s + (b.grandTotal || 0), 0));
  const totalCollectedInPeriod = round2(scopedReceipts.reduce((s, r) => s + (r.totalReceived || 0), 0));

  const allPendingBills = (data.societyBills || []).filter((b) => b.status !== 'CANCELLED');
  const totalUnitOpeningArrears = (data.societyUnits || []).reduce(
    (s, u) => s + Math.max(0, round2(u.openingArrears || 0)),
    0
  );
  const totalPendingReceivables = round2(
    totalUnitOpeningArrears +
      allPendingBills.reduce((s, b) => s + Math.max(0, round2((b.grandTotal || 0) - (b.amountPaid || 0))), 0)
  );

  return {
    fromDate: normFrom || undefined,
    toDate: normTo || undefined,
    incomeLines: incomeLines.sort((a, b) => b.amount - a.amount),
    expenseLines: expenseLines.sort((a, b) => b.amount - a.amount),
    totalIncome,
    totalExpense,
    netSurplusDeficit: round2(totalIncome - totalExpense),
    sinkingFundBalance,
    repairFundBalance,
    totalSocietyReserves: round2(sinkingFundBalance + repairFundBalance),
    totalBilledInPeriod,
    totalCollectedInPeriod,
    totalPendingReceivables,
  };
}

export interface ParsedSocietyMemberImportResult {
  units: SocietyUnit[];
  wingsToCreate: SocietyWing[];
  errors: string[];
}

export function parseSocietyMemberRows(
  rows: Array<Record<string, unknown>>,
  existingWings: SocietyWing[],
  existingUnits: SocietyUnit[]
): ParsedSocietyMemberImportResult {
  const errors: string[] = [];
  const wingsByName = new Map<string, SocietyWing>();
  existingWings.forEach((w) => wingsByName.set(w.name.trim().toLowerCase(), w));

  const existingUnitKeySet = new Set(
    existingUnits.map((u) => `${u.wingName.trim().toLowerCase()}__${u.unitNumber.trim().toLowerCase()}`)
  );

  const wingsToCreate: SocietyWing[] = [];
  const units: SocietyUnit[] = [];

  rows.forEach((raw, idx) => {
    const rowNo = idx + 2;
    const normMap = new Map<string, string>();
    Object.entries(raw || {}).forEach(([k, v]) => {
      normMap.set(k.toLowerCase().replace(/[^a-z0-9]/g, ''), String(v ?? '').trim());
    });

    const pick = (...keys: string[]) => {
      for (const k of keys) {
        const val = normMap.get(k);
        if (val) return val;
      }
      return '';
    };

    const wingName = pick('wing', 'wingname', 'block', 'tower') || 'Wing A';
    const unitNumber = pick('unitno', 'flatno', 'unitnumber', 'flat', 'shopno', 'plotno', 'unit');
    const memberName = pick('membername', 'ownername', 'name', 'residentname', 'member');

    if (!unitNumber || !memberName) {
      errors.push(`Row ${rowNo}: Missing Flat/Unit No. or Member Name.`);
      return;
    }

    const unitKey = `${wingName.toLowerCase()}__${unitNumber.toLowerCase()}`;
    if (existingUnitKeySet.has(unitKey)) {
      errors.push(`Row ${rowNo}: Duplicate unit "${wingName} - ${unitNumber}" skipped.`);
      return;
    }
    existingUnitKeySet.add(unitKey);

    let wing = wingsByName.get(wingName.toLowerCase());
    if (!wing) {
      const code = wingName.replace(/wing\s*/i, '').trim().slice(0, 4).toUpperCase() || `W${wingsByName.size + 1}`;
      wing = {
        id: `wing_${Date.now()}_${wingsByName.size + 1}`,
        name: wingName,
        code,
        totalFloors: 10,
      };
      wingsByName.set(wingName.toLowerCase(), wing);
      wingsToCreate.push(wing);
    }

    const rawOwnership = pick('ownershiptype', 'ownership', 'status', 'occupancy').toUpperCase();
    const ownershipType: 'OWNER' | 'TENANT' =
      rawOwnership.includes('TENANT') || rawOwnership.includes('RENT') ? 'TENANT' : 'OWNER';

    const rawUnitType = pick('unittype', 'type', 'category').toUpperCase();
    const unitType: SocietyUnit['unitType'] =
      rawUnitType.includes('SHOP')
        ? 'SHOP'
        : rawUnitType.includes('PENT')
          ? 'PENTHOUSE'
          : rawUnitType.includes('VILLA')
            ? 'VILLA'
            : rawUnitType.includes('PLOT')
              ? 'PLOT'
              : 'FLAT';

    const areaSqFt = Math.max(0, Number(pick('areasqft', 'area', 'sqft', 'superarea').replace(/,/g, '')) || 1000);
    const parkingSlots = Math.max(0, Math.floor(Number(pick('parkingslots', 'parking', 'slots')) || 0));
    const openingArrears = Math.max(0, round2(Number(pick('openingarrears', 'arrears', 'openingdue').replace(/,/g, '')) || 0));
    const floor = pick('floor', 'floorno') || '1';
    const mobile = pick('mobile', 'phone', 'contact', 'whatsapp');
    const email = pick('email', 'mail');
    const vehicleNumbers = pick('vehiclenumbers', 'vehicle', 'vehicleno');

    const unitId = `unit_${Date.now()}_${idx + 1}`;
    units.push({
      id: unitId,
      wingId: wing.id,
      wingName: wing.name,
      unitNumber,
      unitType,
      floor,
      areaSqFt,
      ownershipType,
      memberName,
      mobile,
      email,
      parkingSlots,
      vehicleNumbers,
      openingArrears,
      linkedPartyId: `pty_soc_${unitId}`,
      status: 'ACTIVE',
    });
  });

  return { units, wingsToCreate, errors };
}

export async function parseSocietyMembersImportFile(
  file: File,
  existingWings: SocietyWing[],
  existingUnits: SocietyUnit[]
): Promise<ParsedSocietyMemberImportResult> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    return { units: [], wingsToCreate: [], errors: ['Uploaded file does not contain any readable sheet.'] };
  }
  const sheet = workbook.Sheets[firstSheet];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return parseSocietyMemberRows(rows, existingWings, existingUnits);
}

export function downloadSocietyMembersSampleCsv(): void {
  const headers = [
    'Wing',
    'Unit No',
    'Unit Type',
    'Floor',
    'Area SqFt',
    'Ownership Type',
    'Member Name',
    'Mobile',
    'Email',
    'Parking Slots',
    'Vehicle Numbers',
    'Opening Arrears',
  ];
  const sampleRows = [
    ['Wing A', 'A-101', 'FLAT', '1', '1150', 'OWNER', 'Rajesh Kulkarni', '9820112233', 'rajesh@example.com', '1', 'MH12AB1234', '0'],
    ['Wing A', 'A-102', 'FLAT', '1', '1450', 'TENANT', 'Meera Deshmukh', '9820445566', 'meera@example.com', '2', 'MH12CD5678', '3200'],
    ['Wing B', 'B-201', 'FLAT', '2', '1850', 'OWNER', 'Vikramaditya Nair', '9811998877', 'vikram@example.com', '2', 'MH12EF9012', '0'],
  ];
  const csvContent = [headers, ...sampleRows]
    .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'HisabVeda_Society_Members_Template.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
