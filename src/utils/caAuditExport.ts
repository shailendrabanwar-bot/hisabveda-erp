import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import {
  Account,
  AccountCategory,
  AppData,
  CompanyDetails,
  DebitCreditNote,
  PartyMaster,
  PurchaseInvoice,
  SalesInvoice,
  Voucher,
} from '../types';
import {
  AccountBalance,
  buildAccountOrPartyLedgerStatement,
  calculateAccountBalances,
  calculateClosingStock,
  getAutoRoundOffAdjustment,
  getEffectiveAccountCategory,
  getEffectiveOpeningStock,
  getSignedLedgerAmount,
  isBankLedger,
  isCashLedger,
  isDirectExpenseLedger,
  isDirectRevenueLedger,
  isEffectiveStockOpeningAccount,
  isFixedAssetLedger,
  isNonCurrentLiabilityLedger,
  mergeAccountsWithBalancesMap,
  resolveBalanceSheetSide,
  resolvePurchaseBillSettlement,
  resolveSalesInvoiceSettlement,
} from './accounting';
import {
  ALL_FINANCIAL_YEARS,
  filterAppDataByDateRange,
  filterAppDataByFinancialYear,
  getCurrentFinancialYearStart,
  getFinancialYearRange,
  normalizeDateISO,
} from './fiscalYear';
import { resolveTransactionGstDetails } from './gstAuditEngine';
import { INDIAN_STATE_CODES, validateGSTIN } from './gstin';
import { buildCashFlowExcelWorkbook, calculateCashFlowStatement } from './cashFlow';

export type CaAuditDateMode = 'CURRENT_FY' | 'SPECIFIC_FY' | 'CUSTOM_RANGE' | 'ALL_YEARS';

export interface CaAuditPeriodOptions {
  mode: CaAuditDateMode;
  fyStart?: string;
  fromDate?: string;
  toDate?: string;
}

export interface CaAuditPeriodResolved {
  filteredData: AppData;
  periodLabel: string;
  fyShortLabel: string;
  fyFileToken: string;
  fromDate: string;
  toDate: string;
}

export interface TallyExportStats {
  ledgerMastersCount: number;
  partyMastersCount: number;
  vouchersCount: number;
  salesCount: number;
  purchaseCount: number;
  receiptCount: number;
  paymentCount: number;
  contraCount: number;
  journalCount: number;
  creditNoteCount: number;
  debitNoteCount: number;
}

export interface TallyXmlExportResult {
  xml: string;
  filename: string;
  stats: TallyExportStats;
}

export interface AuditWorkbookEntry {
  filename: string;
  title: string;
  description: string;
  rowCount: number;
  sheetNames: string[];
  bytes: Uint8Array;
}

export interface CaAuditPackResult {
  blob: Blob;
  filename: string;
  generatedAt: string;
  workbooks: AuditWorkbookEntry[];
}

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

function sanitizeFileToken(raw: string): string {
  return (raw || 'All')
    .replace(/→/g, '_to_')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

function escapeXml(raw?: string | number | null): string {
  const s = String(raw ?? '')
    // Strip control chars disallowed in XML 1.0
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toTallyDate(dateStr?: string): string {
  const iso = normalizeDateISO(dateStr);
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return iso.replace(/-/g, '');
  }
  const today = new Date().toISOString().split('T')[0];
  return today.replace(/-/g, '');
}

function formatTallyAmount(val: number): string {
  const r = round2(val);
  return r.toFixed(2);
}

function cleanNameKey(raw?: string): string {
  return (raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function sanitizeUqc(unitStr?: string): string {
  if (!unitStr) return 'NOS';
  const u = unitStr.trim().toUpperCase();
  const validList = [
    'BAG', 'BTL', 'BOL', 'BOX', 'BKN', 'BTH', 'BDL', 'GMS', 'GGK', 'KGS',
    'KLR', 'KME', 'MLT', 'MTR', 'MTS', 'NOS', 'PAC', 'PCS', 'PRS', 'QTL',
    'SET', 'SQF', 'SQM', 'SQY', 'TBS', 'TUB', 'UGS', 'UNT', 'YDS', 'OTH',
  ];
  if (validList.includes(u)) return u;
  if (u.includes('NO') || u.includes('NUM')) return 'NOS';
  if (u.includes('PC') || u.includes('PIECE')) return 'PCS';
  if (u.includes('KG') || u.includes('KILO')) return 'KGS';
  if (u.includes('MTR') || u.includes('MET')) return 'MTR';
  if (u.includes('BOX')) return 'BOX';
  if (u.includes('SET')) return 'SET';
  if (u.includes('BAG')) return 'BAG';
  if (u.includes('BTL') || u.includes('BOTTLE')) return 'BTL';
  if (u.includes('GM') || u.includes('GRAM')) return 'GMS';
  if (u.includes('PAC') || u.includes('PACK')) return 'PAC';
  if (u.includes('QTL')) return 'QTL';
  if (u.includes('TON')) return 'MTS';
  if (u.includes('UNT') || u.includes('UNIT')) return 'UNT';
  return 'OTH';
}

function sanitizeHsnCode(hsnStr?: string): string {
  if (!hsnStr) return '9983';
  const digits = hsnStr.trim().replace(/[^0-9]/g, '');
  return digits.length >= 2 ? digits : '9983';
}

function resolveStateName(state?: string, stateCode?: string, gstin?: string): string {
  if (state && state.trim()) return state.trim();
  const cleanG = (gstin || '').trim().toUpperCase();
  if (cleanG.length >= 2 && INDIAN_STATE_CODES[cleanG.slice(0, 2)]) {
    return INDIAN_STATE_CODES[cleanG.slice(0, 2)];
  }
  if (stateCode && INDIAN_STATE_CODES[stateCode.trim()]) {
    return INDIAN_STATE_CODES[stateCode.trim()];
  }
  return 'Delhi';
}

export function resolveCaAuditPeriodData(
  masterData: AppData,
  options: CaAuditPeriodOptions
): CaAuditPeriodResolved {
  if (options.mode === 'ALL_YEARS') {
    const r = getFinancialYearRange(ALL_FINANCIAL_YEARS);
    return {
      filteredData: masterData,
      periodLabel: `${r.label} (${r.displayRange})`,
      fyShortLabel: 'All Years',
      fyFileToken: 'All_Years',
      fromDate: '',
      toDate: r.fyEnd,
    };
  }

  if (options.mode === 'CUSTOM_RANGE') {
    const f = normalizeDateISO(options.fromDate) || getCurrentFinancialYearStart();
    const t = normalizeDateISO(options.toDate) || new Date().toISOString().split('T')[0];
    const [start, end] = f <= t ? [f, t] : [t, f];
    const filteredData = filterAppDataByDateRange(masterData, start, end);
    return {
      filteredData,
      periodLabel: `Custom Period (${start} to ${end})`,
      fyShortLabel: `${start} to ${end}`,
      fyFileToken: sanitizeFileToken(`${start}_to_${end}`),
      fromDate: start,
      toDate: end,
    };
  }

  const targetFy =
    options.mode === 'SPECIFIC_FY' && options.fyStart
      ? options.fyStart
      : getCurrentFinancialYearStart();
  const range = getFinancialYearRange(targetFy);
  const filteredData = filterAppDataByFinancialYear(masterData, range.fyStart);
  return {
    filteredData,
    periodLabel: `${range.label} (${range.displayRange})`,
    fyShortLabel: `FY ${range.shortLabel}`,
    fyFileToken: sanitizeFileToken(`FY_${range.shortLabel}`),
    fromDate: range.fyStart,
    toDate: range.fyEnd,
  };
}

/**
 * Maps a HisabVeda Account to an official TallyPrime / Tally.ERP 9 parent group.
 */
export function mapAccountToTallyParentGroup(
  acc: Account,
  groups?: AppData['accountGroups']
): string {
  const effCat = getEffectiveAccountCategory(acc, groups);
  const idLow = (acc.id || '').toLowerCase();
  const mainLow = (acc.mainGroup || '').toLowerCase();
  const subLow = (acc.subCategory || '').toLowerCase();
  const nameLow = (acc.name || '').toLowerCase();
  const combined = `${mainLow} ${subLow} ${nameLow}`;

  if (isCashLedger(acc)) return 'Cash-in-Hand';
  if (isBankLedger(acc)) {
    if (combined.includes('overdraft') || combined.includes('bank od') || combined.includes('cash credit')) {
      return 'Bank OD A/c';
    }
    return 'Bank Accounts';
  }

  if (idLow === 'acc_debtors' || mainLow.includes('sundry debtor') || subLow.includes('debtor')) {
    return 'Sundry Debtors';
  }
  if (idLow === 'acc_creditors' || mainLow.includes('sundry creditor') || subLow.includes('creditor')) {
    return 'Sundry Creditors';
  }

  if (
    idLow.includes('gst') ||
    idLow.includes('itc') ||
    idLow.includes('tds') ||
    subLow.includes('duties') ||
    mainLow.includes('duties') ||
    nameLow.includes('cgst') ||
    nameLow.includes('sgst') ||
    nameLow.includes('utgst') ||
    nameLow.includes('igst') ||
    nameLow.includes('cess') ||
    nameLow.includes('tds')
  ) {
    return 'Duties & Taxes';
  }

  if (effCat === 'REVENUE') {
    if (
      idLow === 'acc_sales' ||
      subLow.includes('direct revenue') ||
      mainLow.includes('sales account') ||
      (nameLow.includes('sales') && !nameLow.includes('commission') && !nameLow.includes('incentive'))
    ) {
      return 'Sales Accounts';
    }
    if (isDirectRevenueLedger(acc, groups)) return 'Direct Incomes';
    return 'Indirect Incomes';
  }

  if (effCat === 'EXPENSE') {
    if (
      idLow === 'acc_cogs' ||
      mainLow.includes('purchase account') ||
      (nameLow.includes('purchase') && !nameLow.includes('return') && !nameLow.includes('asset')) ||
      nameLow.includes('cost of goods')
    ) {
      return 'Purchase Accounts';
    }
    if (isDirectExpenseLedger(acc, groups)) return 'Direct Expenses';
    return 'Indirect Expenses';
  }

  if (effCat === 'EQUITY') {
    if (
      mainLow.includes('reserve') ||
      subLow.includes('reserve') ||
      nameLow.includes('reserve') ||
      nameLow.includes('retained') ||
      nameLow.includes('profit')
    ) {
      return 'Reserves & Surplus';
    }
    return 'Capital Account';
  }

  if (effCat === 'ASSET') {
    if (idLow === 'acc_inventory' || nameLow.includes('stock-in-hand') || nameLow.includes('inventory')) {
      return 'Stock-in-Hand';
    }
    if (isFixedAssetLedger(acc, groups)) return 'Fixed Assets';
    if (mainLow.includes('investment') || subLow.includes('investment')) return 'Investments';
    if (mainLow.includes('deposit') || subLow.includes('deposit')) return 'Deposits (Asset)';
    if (mainLow.includes('loans & advances') || subLow.includes('advance')) return 'Loans & Advances (Asset)';
    return 'Current Assets';
  }

  if (effCat === 'LIABILITY') {
    if (isNonCurrentLiabilityLedger(acc, groups) || combined.includes('loan')) {
      return 'Loans (Liability)';
    }
    if (combined.includes('provision')) return 'Provisions';
    if (combined.includes('suspense')) return 'Suspense A/c';
    return 'Current Liabilities';
  }

  return 'Indirect Expenses';
}

function getTallyGstDutyMeta(ledgerName: string): { isGst: boolean; dutyHead: string } | null {
  const n = ledgerName.toLowerCase();
  if (n.includes('cgst')) return { isGst: true, dutyHead: 'Central Tax' };
  if (n.includes('sgst') || n.includes('utgst')) return { isGst: true, dutyHead: 'State Tax' };
  if (n.includes('igst')) return { isGst: true, dutyHead: 'Integrated Tax' };
  if (n.includes('cess')) return { isGst: true, dutyHead: 'Cess' };
  return null;
}

interface TallyLedgerMasterSpec {
  name: string;
  parent: string;
  openingSignedCreditPositive: number; // Tally convention: Credit > 0, Debit < 0
  isParty?: boolean;
  gstin?: string;
  pan?: string;
  gstRegType?: string;
  state?: string;
  pincode?: string;
  address?: string;
  phone?: string;
  email?: string;
}

interface TallyVoucherLineSpec {
  ledgerName: string;
  debit: number;
  credit: number;
  isPartyLedger?: boolean;
  instrumentNo?: string;
  bankersDate?: string;
  paymentMode?: string;
}

interface TallyVoucherSpec {
  voucherTypeName:
    | 'Sales'
    | 'Purchase'
    | 'Receipt'
    | 'Payment'
    | 'Contra'
    | 'Journal'
    | 'Credit Note'
    | 'Debit Note';
  date: string; // YYYYMMDD
  voucherNumber: string;
  reference?: string;
  narration?: string;
  partyLedgerName: string;
  partyGstin?: string;
  placeOfSupply?: string;
  lines: TallyVoucherLineSpec[];
}

function ensureBalancedLines(
  rawLines: TallyVoucherLineSpec[],
  roundOffLedgerName: string
): TallyVoucherLineSpec[] {
  const cleaned = rawLines
    .map((l) => ({
      ...l,
      debit: round2(Math.max(0, l.debit)),
      credit: round2(Math.max(0, l.credit)),
    }))
    .filter((l) => l.ledgerName.trim() && (l.debit > 0 || l.credit > 0));

  let totalDr = round2(cleaned.reduce((s, l) => s + l.debit, 0));
  let totalCr = round2(cleaned.reduce((s, l) => s + l.credit, 0));
  const diff = round2(totalDr - totalCr);

  if (Math.abs(diff) >= 0.01) {
    // Adjust tiny rounding variance so Tally always imports cleanly without Dr!=Cr errors
    if (diff > 0) {
      cleaned.push({
        ledgerName: roundOffLedgerName,
        debit: 0,
        credit: diff,
      });
    } else {
      cleaned.push({
        ledgerName: roundOffLedgerName,
        debit: Math.abs(diff),
        credit: 0,
      });
    }
  }
  return cleaned;
}

/**
 * Generates a 100% TallyPrime & Tally.ERP 9 compatible XML export containing
 * All Ledger Masters (including Party Ledgers with GSTIN/Opening Balance) and All Vouchers.
 */
export function buildTallyXmlExport(
  filteredData: AppData,
  options?: {
    fyLabel?: string;
    includeMasters?: boolean;
    includeVouchers?: boolean;
  }
): TallyXmlExportResult {
  const includeMasters = options?.includeMasters !== false;
  const includeVouchers = options?.includeVouchers !== false;
  const company = filteredData.company;
  const companyName = (company?.name || 'HisabVeda Company').trim();
  const fyToken = sanitizeFileToken(options?.fyLabel || getFinancialYearRange(company?.financialYearStart).shortLabel);

  const accounts = filteredData.accounts || [];
  const parties = filteredData.parties || [];
  const accountById = new Map<string, Account>(accounts.map((a) => [a.id, a]));
  const partyById = new Map<string, PartyMaster>(parties.map((p) => [p.id, p]));
  const partyByNameKey = new Map<string, PartyMaster>();
  parties.forEach((p) => {
    const k = cleanNameKey(p.name);
    if (k && !partyByNameKey.has(k)) partyByNameKey.set(k, p);
  });

  // Ledger Masters Registry keyed by normalized name so every voucher ledger exists in Masters
  const ledgerMasterMap = new Map<string, TallyLedgerMasterSpec>();

  const registerLedgerMaster = (spec: TallyLedgerMasterSpec): string => {
    const cleanName = (spec.name || '').trim() || 'Miscellaneous Ledger';
    const key = cleanNameKey(cleanName);
    const existing = ledgerMasterMap.get(key);
    if (!existing) {
      ledgerMasterMap.set(key, { ...spec, name: cleanName });
      return cleanName;
    }
    return existing.name;
  };

  // Helper to resolve canonical Account ledger name
  const ensureSystemOrAccountLedger = (
    accId: string | undefined,
    fallbackName: string,
    fallbackParent: string
  ): string => {
    const found = accId ? accountById.get(accId) : undefined;
    if (found) {
      const parent = mapAccountToTallyParentGroup(found, filteredData.accountGroups);
      const signedCr =
        found.balanceType === 'CR'
          ? Math.abs(Number(found.openingBalance) || 0)
          : -Math.abs(Number(found.openingBalance) || 0);
      return registerLedgerMaster({
        name: found.name,
        parent,
        openingSignedCreditPositive: round2(signedCr),
      });
    }
    return registerLedgerMaster({
      name: fallbackName,
      parent: fallbackParent,
      openingSignedCreditPositive: 0,
    });
  };

  // 1. Register non-control Chart of Accounts ledgers
  for (const acc of accounts) {
    if (acc.isGroup) continue;
    // Control accounts acc_debtors and acc_creditors are represented by individual Party ledgers in Tally
    if (acc.id === 'acc_debtors' || acc.id === 'acc_creditors') continue;
    const parent = mapAccountToTallyParentGroup(acc, filteredData.accountGroups);
    const signedCr =
      acc.balanceType === 'CR'
        ? Math.abs(Number(acc.openingBalance) || 0)
        : -Math.abs(Number(acc.openingBalance) || 0);
    registerLedgerMaster({
      name: acc.name,
      parent,
      openingSignedCreditPositive: round2(signedCr),
    });
  }

  // 2. Register all Party Masters as Sundry Debtors / Sundry Creditors
  let partyMastersCount = 0;
  for (const p of parties) {
    const parent = p.type === 'VENDOR' ? 'Sundry Creditors' : 'Sundry Debtors';
    const balType = p.openingBalanceType || p.balanceType || (p.type === 'VENDOR' ? 'CR' : 'DR');
    const opAmt = Math.abs(Number(p.openingBalance) || 0);
    const signedCr = balType === 'CR' ? opAmt : -opAmt;
    const regType =
      p.gstCategory === 'COMPOSITION'
        ? 'Composition'
        : p.gstCategory === 'REGULAR' || (p.gstin && p.gstin.trim().length === 15)
        ? 'Regular'
        : 'Unregistered/Consumer';
    registerLedgerMaster({
      name: p.name,
      parent,
      openingSignedCreditPositive: round2(signedCr),
      isParty: true,
      gstin: (p.gstin || '').trim().toUpperCase(),
      pan: (p.pan || '').trim().toUpperCase(),
      gstRegType: regType,
      state: resolveStateName(p.state, p.stateCode, p.gstin),
      pincode: p.pincode,
      address: p.address,
      phone: p.phone,
      email: p.email,
    });
    partyMastersCount++;
  }

  const roundOffLedgerName = ensureSystemOrAccountLedger(
    'acc_round_off',
    'Round Off Account',
    'Indirect Expenses'
  );
  const cashLedgerNameDefault = ensureSystemOrAccountLedger(
    'acc_cash',
    'Cash-in-Hand',
    'Cash-in-Hand'
  );

  const ensurePartyLedger = (
    partyId: string | undefined,
    partyName: string | undefined,
    defaultParent: 'Sundry Debtors' | 'Sundry Creditors',
    gstin?: string,
    state?: string
  ): string => {
    const p =
      (partyId ? partyById.get(partyId) : undefined) ||
      (partyName ? partyByNameKey.get(cleanNameKey(partyName)) : undefined);
    if (p) {
      return registerLedgerMaster({
        name: p.name,
        parent: p.type === 'VENDOR' ? 'Sundry Creditors' : 'Sundry Debtors',
        openingSignedCreditPositive: 0,
        isParty: true,
        gstin: p.gstin || gstin,
        state: resolveStateName(p.state || state, p.stateCode, p.gstin || gstin),
      });
    }
    const clean = (partyName || '').trim() || (defaultParent === 'Sundry Debtors' ? 'Cash Customer' : 'Cash Supplier');
    return registerLedgerMaster({
      name: clean,
      parent: defaultParent,
      openingSignedCreditPositive: 0,
      isParty: true,
      gstin: gstin || '',
      state: resolveStateName(state, undefined, gstin),
    });
  };

  // 3. Convert Transactions into Tally Vouchers
  const tallyVouchers: TallyVoucherSpec[] = [];
  const stats: TallyExportStats = {
    ledgerMastersCount: 0,
    partyMastersCount,
    vouchersCount: 0,
    salesCount: 0,
    purchaseCount: 0,
    receiptCount: 0,
    paymentCount: 0,
    contraCount: 0,
    journalCount: 0,
    creditNoteCount: 0,
    debitNoteCount: 0,
  };

  // 3a. Sales Invoices
  for (const inv of filteredData.invoices || []) {
    if (!inv || inv.status === 'CANCELLED' || inv.invoiceType === 'DELIVERY_CHALLAN') continue;
    const settlement = resolveSalesInvoiceSettlement(filteredData, inv);
    const partyLedger = ensurePartyLedger(
      inv.partyId,
      inv.partyName,
      'Sundry Debtors',
      inv.partyGstin,
      inv.partyState || inv.placeOfSupply
    );
    const salesLedger = ensureSystemOrAccountLedger(
      inv.primaryAccountId || 'acc_sales',
      'Sales Account - Goods',
      'Sales Accounts'
    );

    const lines: TallyVoucherLineSpec[] = [];
    let primaryHeaderParty = partyLedger;

    for (const leg of settlement.legs) {
      if (leg.amount <= 0.001) continue;
      const legLedger = ensureSystemOrAccountLedger(
        leg.account.id,
        leg.account.name,
        mapAccountToTallyParentGroup(leg.account, filteredData.accountGroups)
      );
      lines.push({
        ledgerName: legLedger,
        debit: leg.amount,
        credit: 0,
        isPartyLedger: settlement.debtorsAmount <= 0.001,
      });
      if (settlement.debtorsAmount <= 0.001) {
        primaryHeaderParty = legLedger;
      }
    }

    if (settlement.debtorsAmount > 0.001) {
      lines.push({
        ledgerName: partyLedger,
        debit: settlement.debtorsAmount,
        credit: 0,
        isPartyLedger: true,
      });
      primaryHeaderParty = partyLedger;
    }

    const netSales = round2((inv.subtotal || 0) - (inv.totalDiscount || 0));
    if (netSales > 0.001) {
      lines.push({ ledgerName: salesLedger, debit: 0, credit: netSales });
    }

    if ((inv.cgstAmount || 0) > 0.001) {
      const l = ensureSystemOrAccountLedger('acc_gst_cgst', 'Output GST Payable - CGST', 'Duties & Taxes');
      lines.push({ ledgerName: l, debit: 0, credit: inv.cgstAmount });
    }
    if ((inv.sgstAmount || 0) > 0.001) {
      const l = ensureSystemOrAccountLedger('acc_gst_sgst', 'Output GST Payable - SGST', 'Duties & Taxes');
      lines.push({ ledgerName: l, debit: 0, credit: inv.sgstAmount });
    }
    if ((inv.igstAmount || 0) > 0.001) {
      const l = ensureSystemOrAccountLedger('acc_gst_igst', 'Output GST Payable - IGST', 'Duties & Taxes');
      lines.push({ ledgerName: l, debit: 0, credit: inv.igstAmount });
    }
    if ((inv.cessAmount || 0) > 0.001) {
      const l = ensureSystemOrAccountLedger('acc_gst_cess', 'Output GST Payable - Cess', 'Duties & Taxes');
      lines.push({ ledgerName: l, debit: 0, credit: inv.cessAmount || 0 });
    }

    if (inv.roundOff && Math.abs(inv.roundOff) > 0.001) {
      lines.push({
        ledgerName: roundOffLedgerName,
        debit: inv.roundOff < 0 ? Math.abs(inv.roundOff) : 0,
        credit: inv.roundOff > 0 ? inv.roundOff : 0,
      });
    }

    if (inv.extraLedgerLines && inv.extraLedgerLines.length > 0) {
      for (const el of inv.extraLedgerLines) {
        const lName = ensureSystemOrAccountLedger(
          el.accountId,
          el.accountName || 'Additional Ledger',
          (el.credit || 0) >= (el.debit || 0) ? 'Indirect Incomes' : 'Indirect Expenses'
        );
        lines.push({
          ledgerName: lName,
          debit: el.debit || 0,
          credit: el.credit || 0,
        });
      }
    }

    const balanced = ensureBalancedLines(lines, roundOffLedgerName);
    if (balanced.length >= 2) {
      tallyVouchers.push({
        voucherTypeName: 'Sales',
        date: toTallyDate(inv.date),
        voucherNumber: inv.invoiceNumber,
        reference: inv.invoiceNumber,
        narration: inv.notes || `Sales Invoice #${inv.invoiceNumber} to ${inv.partyName}`,
        partyLedgerName: primaryHeaderParty,
        partyGstin: inv.partyGstin,
        placeOfSupply: resolveStateName(inv.placeOfSupply || inv.partyState, undefined, inv.partyGstin),
        lines: balanced,
      });
      stats.salesCount++;
    }
  }

  // 3b. Purchase Bills
  for (const pur of filteredData.purchaseInvoices || []) {
    if (!pur || pur.status === 'CANCELLED') continue;
    const purSettlement = resolvePurchaseBillSettlement(filteredData, pur);
    const partyLedger = ensurePartyLedger(
      pur.partyId,
      pur.partyName,
      'Sundry Creditors',
      pur.partyGstin,
      pur.partyState
    );
    const purLedger = ensureSystemOrAccountLedger(
      pur.primaryAccountId || 'acc_cogs',
      'Cost of Goods Sold (Purchase)',
      'Purchase Accounts'
    );

    const lines: TallyVoucherLineSpec[] = [];
    let primaryHeaderParty = partyLedger;

    const netPur = round2((pur.subtotal || 0) - (pur.totalDiscount || 0));
    if (netPur > 0.001) {
      lines.push({ ledgerName: purLedger, debit: netPur, credit: 0 });
    }

    if ((pur.cgstAmount || 0) > 0.001) {
      const l = ensureSystemOrAccountLedger('acc_itc_cgst', 'Input Tax Credit - CGST', 'Duties & Taxes');
      lines.push({ ledgerName: l, debit: pur.cgstAmount, credit: 0 });
    }
    if ((pur.sgstAmount || 0) > 0.001) {
      const l = ensureSystemOrAccountLedger('acc_itc_sgst', 'Input Tax Credit - SGST', 'Duties & Taxes');
      lines.push({ ledgerName: l, debit: pur.sgstAmount, credit: 0 });
    }
    if ((pur.igstAmount || 0) > 0.001) {
      const l = ensureSystemOrAccountLedger('acc_itc_igst', 'Input Tax Credit - IGST', 'Duties & Taxes');
      lines.push({ ledgerName: l, debit: pur.igstAmount, credit: 0 });
    }
    if ((pur.cessAmount || 0) > 0.001) {
      const l = ensureSystemOrAccountLedger('acc_itc_cess', 'Input Tax Credit - Cess', 'Duties & Taxes');
      lines.push({ ledgerName: l, debit: pur.cessAmount || 0, credit: 0 });
    }

    if (pur.roundOff && Math.abs(pur.roundOff) > 0.001) {
      lines.push({
        ledgerName: roundOffLedgerName,
        debit: pur.roundOff > 0 ? pur.roundOff : 0,
        credit: pur.roundOff < 0 ? Math.abs(pur.roundOff) : 0,
      });
    }

    if (pur.extraLedgerLines && pur.extraLedgerLines.length > 0) {
      for (const el of pur.extraLedgerLines) {
        const lName = ensureSystemOrAccountLedger(
          el.accountId,
          el.accountName || 'Expense / Adjustment Ledger',
          (el.credit || 0) > (el.debit || 0) ? 'Indirect Incomes' : 'Direct Expenses'
        );
        lines.push({
          ledgerName: lName,
          debit: el.debit || 0,
          credit: el.credit || 0,
        });
      }
    }

    for (const leg of purSettlement.legs) {
      if (leg.amount <= 0.001) continue;
      const legLedger = ensureSystemOrAccountLedger(
        leg.account.id,
        leg.account.name,
        mapAccountToTallyParentGroup(leg.account, filteredData.accountGroups)
      );
      lines.push({
        ledgerName: legLedger,
        debit: 0,
        credit: leg.amount,
        isPartyLedger: purSettlement.creditorsAmount <= 0.001,
      });
      if (purSettlement.creditorsAmount <= 0.001) {
        primaryHeaderParty = legLedger;
      }
    }

    if (purSettlement.creditorsAmount > 0.001) {
      lines.push({
        ledgerName: partyLedger,
        debit: 0,
        credit: purSettlement.creditorsAmount,
        isPartyLedger: true,
      });
      primaryHeaderParty = partyLedger;
    }

    const balanced = ensureBalancedLines(lines, roundOffLedgerName);
    if (balanced.length >= 2) {
      tallyVouchers.push({
        voucherTypeName: 'Purchase',
        date: toTallyDate(pur.date),
        voucherNumber: pur.billNumber,
        reference: pur.supplierInvoiceNo || pur.billNumber,
        narration: pur.notes || `Purchase Bill #${pur.supplierInvoiceNo || pur.billNumber} from ${pur.partyName}`,
        partyLedgerName: primaryHeaderParty,
        partyGstin: pur.partyGstin,
        placeOfSupply: resolveStateName(pur.partyState, undefined, pur.partyGstin),
        lines: balanced,
      });
      stats.purchaseCount++;
    }
  }

  // 3c. Debit & Credit Notes
  for (const note of filteredData.debitCreditNotes || []) {
    if (!note) continue;
    const isCredit = note.type === 'CREDIT_NOTE';
    const partyLedger = ensurePartyLedger(
      note.partyId,
      note.partyName,
      isCredit ? 'Sundry Debtors' : 'Sundry Creditors',
      note.partyGstin
    );
    const taxableVal = round2((note.subtotal || 0) - (note.totalDiscount || 0));
    const lines: TallyVoucherLineSpec[] = [];

    if (isCredit) {
      const salesLedger = ensureSystemOrAccountLedger(
        note.primaryAccountId || 'acc_sales',
        'Sales Account - Goods',
        'Sales Accounts'
      );
      if (taxableVal > 0.001) lines.push({ ledgerName: salesLedger, debit: taxableVal, credit: 0 });
      if ((note.cgstAmount || 0) > 0.001) {
        lines.push({
          ledgerName: ensureSystemOrAccountLedger('acc_gst_cgst', 'Output GST Payable - CGST', 'Duties & Taxes'),
          debit: note.cgstAmount,
          credit: 0,
        });
      }
      if ((note.sgstAmount || 0) > 0.001) {
        lines.push({
          ledgerName: ensureSystemOrAccountLedger('acc_gst_sgst', 'Output GST Payable - SGST', 'Duties & Taxes'),
          debit: note.sgstAmount,
          credit: 0,
        });
      }
      if ((note.igstAmount || 0) > 0.001) {
        lines.push({
          ledgerName: ensureSystemOrAccountLedger('acc_gst_igst', 'Output GST Payable - IGST', 'Duties & Taxes'),
          debit: note.igstAmount,
          credit: 0,
        });
      }
      if ((note.cessAmount || 0) > 0.001) {
        lines.push({
          ledgerName: ensureSystemOrAccountLedger('acc_gst_cess', 'Output GST Payable - Cess', 'Duties & Taxes'),
          debit: note.cessAmount || 0,
          credit: 0,
        });
      }
      if (note.roundOff && Math.abs(note.roundOff) > 0.001) {
        lines.push({
          ledgerName: roundOffLedgerName,
          debit: note.roundOff > 0 ? note.roundOff : 0,
          credit: note.roundOff < 0 ? Math.abs(note.roundOff) : 0,
        });
      }
      lines.push({
        ledgerName: partyLedger,
        debit: 0,
        credit: note.grandTotal || 0,
        isPartyLedger: true,
      });
    } else {
      lines.push({
        ledgerName: partyLedger,
        debit: note.grandTotal || 0,
        credit: 0,
        isPartyLedger: true,
      });
      const purLedger = ensureSystemOrAccountLedger(
        note.primaryAccountId || 'acc_cogs',
        'Cost of Goods Sold (Purchase)',
        'Purchase Accounts'
      );
      if (taxableVal > 0.001) lines.push({ ledgerName: purLedger, debit: 0, credit: taxableVal });
      if ((note.cgstAmount || 0) > 0.001) {
        lines.push({
          ledgerName: ensureSystemOrAccountLedger('acc_itc_cgst', 'Input Tax Credit - CGST', 'Duties & Taxes'),
          debit: 0,
          credit: note.cgstAmount,
        });
      }
      if ((note.sgstAmount || 0) > 0.001) {
        lines.push({
          ledgerName: ensureSystemOrAccountLedger('acc_itc_sgst', 'Input Tax Credit - SGST', 'Duties & Taxes'),
          debit: 0,
          credit: note.sgstAmount,
        });
      }
      if ((note.igstAmount || 0) > 0.001) {
        lines.push({
          ledgerName: ensureSystemOrAccountLedger('acc_itc_igst', 'Input Tax Credit - IGST', 'Duties & Taxes'),
          debit: 0,
          credit: note.igstAmount,
        });
      }
      if ((note.cessAmount || 0) > 0.001) {
        lines.push({
          ledgerName: ensureSystemOrAccountLedger('acc_itc_cess', 'Input Tax Credit - Cess', 'Duties & Taxes'),
          debit: 0,
          credit: note.cessAmount || 0,
        });
      }
      if (note.roundOff && Math.abs(note.roundOff) > 0.001) {
        lines.push({
          ledgerName: roundOffLedgerName,
          debit: note.roundOff < 0 ? Math.abs(note.roundOff) : 0,
          credit: note.roundOff > 0 ? note.roundOff : 0,
        });
      }
    }

    if (note.extraLedgerLines && note.extraLedgerLines.length > 0) {
      for (const el of note.extraLedgerLines) {
        const lName = ensureSystemOrAccountLedger(
          el.accountId,
          el.accountName || 'Adjustment Ledger',
          (el.credit || 0) >= (el.debit || 0) ? 'Indirect Incomes' : 'Indirect Expenses'
        );
        lines.push({ ledgerName: lName, debit: el.debit || 0, credit: el.credit || 0 });
      }
    }

    const balanced = ensureBalancedLines(lines, roundOffLedgerName);
    if (balanced.length >= 2) {
      tallyVouchers.push({
        voucherTypeName: isCredit ? 'Credit Note' : 'Debit Note',
        date: toTallyDate(note.date),
        voucherNumber: note.noteNumber,
        reference: note.originalInvoiceNo || note.noteNumber,
        narration: note.remarks || note.reason || `${isCredit ? 'Credit' : 'Debit'} Note #${note.noteNumber}`,
        partyLedgerName: partyLedger,
        partyGstin: note.partyGstin,
        lines: balanced,
      });
      if (isCredit) stats.creditNoteCount++;
      else stats.debitNoteCount++;
    }
  }

  // 3d. Accounting Vouchers (Receipt, Payment, Contra, Journal)
  for (const vch of filteredData.vouchers || []) {
    if (!vch || (vch as any).isOptional || (vch as any).isCancelled) continue;
    const tallyVchType: TallyVoucherSpec['voucherTypeName'] =
      vch.type === 'RECEIPT'
        ? 'Receipt'
        : vch.type === 'PAYMENT'
        ? 'Payment'
        : vch.type === 'CONTRA'
        ? 'Contra'
        : 'Journal';

    const instrumentNo = vch.instrumentNumber || vch.bankReferenceNo || '';
    const bankersDate = vch.reconciledDate || vch.bankersDate ? toTallyDate(vch.reconciledDate || vch.bankersDate) : undefined;

    const lines: TallyVoucherLineSpec[] = [];
    let resolvedPartyHeader = vch.partyName || '';

    for (const entry of vch.entries || []) {
      const dr = Number(entry.debit) || 0;
      const cr = Number(entry.credit) || 0;
      if (dr <= 0 && cr <= 0) continue;

      let ledgerName = '';
      let isPartyLine = false;

      const matchedPartyByAcc = entry.accountId ? partyById.get(entry.accountId) : undefined;
      if (matchedPartyByAcc) {
        ledgerName = ensurePartyLedger(
          matchedPartyByAcc.id,
          matchedPartyByAcc.name,
          matchedPartyByAcc.type === 'VENDOR' ? 'Sundry Creditors' : 'Sundry Debtors',
          matchedPartyByAcc.gstin,
          matchedPartyByAcc.state
        );
        isPartyLine = true;
      } else if (
        (entry.accountId === 'acc_debtors' || entry.accountId === 'acc_creditors') &&
        (vch.partyId || vch.partyName)
      ) {
        ledgerName = ensurePartyLedger(
          vch.partyId,
          vch.partyName,
          entry.accountId === 'acc_creditors' ? 'Sundry Creditors' : 'Sundry Debtors'
        );
        isPartyLine = true;
      } else {
        const foundAcc = entry.accountId ? accountById.get(entry.accountId) : undefined;
        if (foundAcc && foundAcc.id !== 'acc_debtors' && foundAcc.id !== 'acc_creditors') {
          ledgerName = ensureSystemOrAccountLedger(
            foundAcc.id,
            foundAcc.name,
            mapAccountToTallyParentGroup(foundAcc, filteredData.accountGroups)
          );
          if (isBankLedger(foundAcc) || isCashLedger(foundAcc)) {
            isPartyLine = tallyVchType === 'Receipt' || tallyVchType === 'Payment' || tallyVchType === 'Contra';
          }
        } else {
          const fallbackParent =
            entry.accountId === 'acc_debtors'
              ? 'Sundry Debtors'
              : entry.accountId === 'acc_creditors'
              ? 'Sundry Creditors'
              : dr > 0
              ? 'Indirect Expenses'
              : 'Indirect Incomes';
          ledgerName = registerLedgerMaster({
            name: entry.accountName || (fallbackParent === 'Sundry Debtors' ? 'Sundry Debtors' : fallbackParent === 'Sundry Creditors' ? 'Sundry Creditors' : 'Adjustment Ledger'),
            parent: fallbackParent,
            openingSignedCreditPositive: 0,
          });
        }
      }

      if (!resolvedPartyHeader && isPartyLine) {
        resolvedPartyHeader = ledgerName;
      }

      const accObj = entry.accountId ? accountById.get(entry.accountId) : undefined;
      const isBankEntry = accObj ? isBankLedger(accObj) : false;

      lines.push({
        ledgerName,
        debit: dr,
        credit: cr,
        isPartyLedger: isPartyLine,
        ...(isBankEntry && (instrumentNo || bankersDate)
          ? { instrumentNo, bankersDate, paymentMode: vch.paymentMode || 'NEFT/RTGS' }
          : {}),
      });
    }

    const vDr = round2(lines.reduce((s, l) => s + l.debit, 0));
    const vCr = round2(lines.reduce((s, l) => s + l.credit, 0));
    if (vch.type !== 'CONTRA') {
      const autoRo = getAutoRoundOffAdjustment(vDr, vCr);
      if (autoRo) {
        lines.push({
          ledgerName: roundOffLedgerName,
          debit: autoRo.debit,
          credit: autoRo.credit,
        });
      }
    }

    const balanced = ensureBalancedLines(lines, roundOffLedgerName);
    if (balanced.length >= 2) {
      if (!resolvedPartyHeader) {
        resolvedPartyHeader =
          balanced.find((l) => l.isPartyLedger)?.ledgerName ||
          balanced[0]?.ledgerName ||
          cashLedgerNameDefault;
      }
      tallyVouchers.push({
        voucherTypeName: tallyVchType,
        date: toTallyDate(vch.date),
        voucherNumber: vch.voucherNumber,
        reference: vch.referenceNo || vch.bankReferenceNo || vch.instrumentNumber,
        narration: vch.narration || `${tallyVchType} Voucher #${vch.voucherNumber}`,
        partyLedgerName: resolvedPartyHeader,
        lines: balanced,
      });
      if (tallyVchType === 'Receipt') stats.receiptCount++;
      else if (tallyVchType === 'Payment') stats.paymentCount++;
      else if (tallyVchType === 'Contra') stats.contraCount++;
      else stats.journalCount++;
    }
  }

  // Sort vouchers chronologically for clean Tally DayBook import
  tallyVouchers.sort((a, b) => a.date.localeCompare(b.date) || a.voucherNumber.localeCompare(b.voucherNumber));
  stats.vouchersCount = tallyVouchers.length;
  stats.ledgerMastersCount = ledgerMasterMap.size;

  // Build XML string
  const xmlLines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<ENVELOPE>',
    '  <HEADER>',
    '    <TALLYREQUEST>Import Data</TALLYREQUEST>',
    '  </HEADER>',
    '  <BODY>',
  ];

  if (includeMasters) {
    xmlLines.push(
      '    <IMPORTDATA>',
      '      <REQUESTDESC>',
      '        <REPORTNAME>All Masters</REPORTNAME>',
      '        <STATICVARIABLES>',
      `          <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>`,
      '        </STATICVARIABLES>',
      '      </REQUESTDESC>',
      '      <REQUESTDATA>'
    );

    for (const master of ledgerMasterMap.values()) {
      const gstDuty = master.parent === 'Duties & Taxes' ? getTallyGstDutyMeta(master.name) : null;
      xmlLines.push(
        '        <TALLYMESSAGE xmlns:UDF="TallyUDF">',
        `          <LEDGER NAME="${escapeXml(master.name)}" ACTION="Create">`,
        '            <NAME.LIST>',
        `              <NAME>${escapeXml(master.name)}</NAME>`,
        '            </NAME.LIST>',
        `            <PARENT>${escapeXml(master.parent)}</PARENT>`,
        `            <ISBILLWISEON>${master.isParty ? 'Yes' : 'No'}</ISBILLWISEON>`,
        '            <ISCOSTCENTRESON>No</ISCOSTCENTRESON>',
        '            <AFFECTSSTOCK>No</AFFECTSSTOCK>'
      );

      if (gstDuty?.isGst) {
        xmlLines.push(
          '            <TAXTYPE>GST</TAXTYPE>',
          `            <GSTDUTYHEAD>${escapeXml(gstDuty.dutyHead)}</GSTDUTYHEAD>`
        );
      }

      if (master.openingSignedCreditPositive !== 0) {
        xmlLines.push(
          `            <OPENINGBALANCE>${formatTallyAmount(master.openingSignedCreditPositive)}</OPENINGBALANCE>`
        );
      } else {
        xmlLines.push('            <OPENINGBALANCE>0.00</OPENINGBALANCE>');
      }

      if (master.address) {
        xmlLines.push(
          '            <ADDRESS.LIST TYPE="String">',
          `              <ADDRESS>${escapeXml(master.address)}</ADDRESS>`,
          '            </ADDRESS.LIST>'
        );
      }

      if (master.isParty) {
        xmlLines.push(
          '            <COUNTRYNAME>India</COUNTRYNAME>',
          `            <LEDSTATENAME>${escapeXml(master.state || 'Delhi')}</LEDSTATENAME>`
        );
        if (master.pincode) {
          xmlLines.push(`            <PINCODE>${escapeXml(master.pincode)}</PINCODE>`);
        }
        if (master.pan) {
          xmlLines.push(`            <INCOMETAXNUMBER>${escapeXml(master.pan)}</INCOMETAXNUMBER>`);
        }
        if (master.phone) {
          xmlLines.push(`            <LEDGERMOBILE>${escapeXml(master.phone)}</LEDGERMOBILE>`);
        }
        if (master.email) {
          xmlLines.push(`            <EMAIL>${escapeXml(master.email)}</EMAIL>`);
        }
        const regType = master.gstRegType || (master.gstin ? 'Regular' : 'Unregistered/Consumer');
        xmlLines.push(`            <GSTREGISTRATIONTYPE>${escapeXml(regType)}</GSTREGISTRATIONTYPE>`);
        if (master.gstin) {
          xmlLines.push(`            <PARTYGSTIN>${escapeXml(master.gstin)}</PARTYGSTIN>`);
          xmlLines.push(
            '            <LEDGSTREGDETAILS.LIST>',
            `              <GSTREGISTRATIONTYPE>${escapeXml(regType)}</GSTREGISTRATIONTYPE>`,
            `              <STATENAME>${escapeXml(master.state || 'Delhi')}</STATENAME>`,
            `              <GSTIN>${escapeXml(master.gstin)}</GSTIN>`,
            '            </LEDGSTREGDETAILS.LIST>'
          );
        }
      }

      xmlLines.push('          </LEDGER>', '        </TALLYMESSAGE>');
    }

    xmlLines.push('      </REQUESTDATA>', '    </IMPORTDATA>');
  }

  if (includeVouchers) {
    xmlLines.push(
      '    <IMPORTDATA>',
      '      <REQUESTDESC>',
      '        <REPORTNAME>Vouchers</REPORTNAME>',
      '        <STATICVARIABLES>',
      `          <SVCURRENTCOMPANY>${escapeXml(companyName)}</SVCURRENTCOMPANY>`,
      '        </STATICVARIABLES>',
      '      </REQUESTDESC>',
      '      <REQUESTDATA>'
    );

    for (const v of tallyVouchers) {
      xmlLines.push(
        '        <TALLYMESSAGE xmlns:UDF="TallyUDF">',
        `          <VOUCHER VCHTYPE="${escapeXml(v.voucherTypeName)}" ACTION="Create" OBJVIEW="Accounting Voucher View">`,
        `            <DATE>${v.date}</DATE>`,
        `            <EFFECTIVEDATE>${v.date}</EFFECTIVEDATE>`,
        `            <VOUCHERTYPENAME>${escapeXml(v.voucherTypeName)}</VOUCHERTYPENAME>`,
        `            <VOUCHERNUMBER>${escapeXml(v.voucherNumber)}</VOUCHERNUMBER>`,
        '            <PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>'
      );

      if (v.reference) {
        xmlLines.push(`            <REFERENCE>${escapeXml(v.reference)}</REFERENCE>`);
      }
      xmlLines.push(`            <PARTYLEDGERNAME>${escapeXml(v.partyLedgerName)}</PARTYLEDGERNAME>`);
      if (v.partyGstin) {
        xmlLines.push(`            <PARTYGSTIN>${escapeXml(v.partyGstin)}</PARTYGSTIN>`);
      }
      if (v.placeOfSupply) {
        xmlLines.push(`            <PLACEOFSUPPLY>${escapeXml(v.placeOfSupply)}</PLACEOFSUPPLY>`);
      }
      if (v.narration) {
        xmlLines.push(`            <NARRATION>${escapeXml(v.narration)}</NARRATION>`);
      }

      for (const line of v.lines) {
        const isDebit = line.debit > 0;
        const signedAmount = isDebit ? -Math.abs(line.debit) : Math.abs(line.credit);
        const deemedPos = isDebit ? 'Yes' : 'No';
        xmlLines.push(
          '            <ALLLEDGERENTRIES.LIST>',
          `              <LEDGERNAME>${escapeXml(line.ledgerName)}</LEDGERNAME>`,
          `              <ISDEEMEDPOSITIVE>${deemedPos}</ISDEEMEDPOSITIVE>`,
          `              <ISPARTYLEDGER>${line.isPartyLedger ? 'Yes' : 'No'}</ISPARTYLEDGER>`,
          `              <AMOUNT>${formatTallyAmount(signedAmount)}</AMOUNT>`
        );
        if (line.instrumentNo || line.bankersDate) {
          xmlLines.push(
            '              <BANKALLOCATIONS.LIST>',
            `                <DATE>${v.date}</DATE>`,
            ...(line.bankersDate ? [`                <BANKERSDATE>${line.bankersDate}</BANKERSDATE>`] : []),
            `                <TRANSACTIONTYPE>${escapeXml(line.paymentMode || 'Inter Bank Transfer')}</TRANSACTIONTYPE>`,
            ...(line.instrumentNo ? [`                <INSTRUMENTNUMBER>${escapeXml(line.instrumentNo)}</INSTRUMENTNUMBER>`] : []),
            `                <AMOUNT>${formatTallyAmount(signedAmount)}</AMOUNT>`,
            '              </BANKALLOCATIONS.LIST>'
          );
        }
        xmlLines.push('            </ALLLEDGERENTRIES.LIST>');
      }

      xmlLines.push('          </VOUCHER>', '        </TALLYMESSAGE>');
    }

    xmlLines.push('      </REQUESTDATA>', '    </IMPORTDATA>');
  }

  xmlLines.push('  </BODY>', '</ENVELOPE>');

  return {
    xml: xmlLines.join('\n'),
    filename: `HisabVeda_Tally_Export_${fyToken}.xml`,
    stats,
  };
}

// ---------------------------------------------------------------------------
// EXCEL CA AUDIT PACK (.ZIP WITH 7 CLEANLY FORMATTED WORKBOOKS)
// ---------------------------------------------------------------------------

function buildAuditSheet(
  company: CompanyDetails,
  reportTitle: string,
  periodLabel: string,
  generatedAt: string,
  headers: string[],
  rows: (string | number)[][]
): XLSX.WorkSheet {
  const companyLine = company?.name || 'HisabVeda Company';
  const gstinLine = `GSTIN: ${company?.gstin || 'Unregistered'} | State: ${resolveStateName(company?.state, company?.stateCode, company?.gstin)}`;
  const periodRow = `Report: ${reportTitle} | Period: ${periodLabel}`;
  const tsRow = `Generated: ${generatedAt}`;

  const cleanRows = rows.map((r) =>
    r.map((val) => (typeof val === 'number' ? round2(val) : (val ?? '')))
  );

  const aoa: (string | number)[][] = [
    [companyLine],
    [gstinLine],
    [periodRow],
    [tsRow],
    [],
    headers,
    ...cleanRows,
  ];

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = headers.map((h, idx) => {
    const maxLen = Math.max(
      h.length,
      ...cleanRows.map((row) => String(row[idx] ?? '').length)
    );
    return { wch: Math.min(Math.max(maxLen + 3, 12), 46) };
  });
  return ws;
}

function workbookToBytes(wb: XLSX.WorkBook): Uint8Array {
  const arr = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return arr instanceof Uint8Array ? arr : new Uint8Array(arr);
}

/**
 * Generates all 8 CA Audit Excel (.xlsx) workbooks and bundles them into a .zip archive.
 */
export async function buildCaAuditPackZip(
  filteredData: AppData,
  options: {
    periodLabel: string;
    fyShortLabel: string;
    fyFileToken?: string;
    generatedAt?: string;
  }
): Promise<CaAuditPackResult> {
  const company = filteredData.company;
  const groups = filteredData.accountGroups || [];
  const generatedAt =
    options.generatedAt || new Date().toISOString().replace('T', ' ').slice(0, 19);
  const fyToken = sanitizeFileToken(options.fyFileToken || options.fyShortLabel);
  const balancesMap = calculateAccountBalances(filteredData);
  const allAccounts = mergeAccountsWithBalancesMap(filteredData, balancesMap);
  const effCat = (acc: Account): AccountCategory => getEffectiveAccountCategory(acc, groups);

  const workbooks: AuditWorkbookEntry[] = [];

  // =========================================================================
  // 1. 01_Trial_Balance.xlsx
  // =========================================================================
  {
    const headers = [
      'Ledger Code',
      'Ledger Name',
      'Primary Group',
      'Category',
      'Opening Debit',
      'Opening Credit',
      'Period Debit',
      'Period Credit',
      'Closing Debit',
      'Closing Credit',
    ];
    const rows: (string | number)[][] = [];
    let totOpDr = 0;
    let totOpCr = 0;
    let totPerDr = 0;
    let totPerCr = 0;
    let totClDr = 0;
    let totClCr = 0;

    for (const bal of balancesMap.values()) {
      const acc = bal.account;
      const opDr = acc.balanceType === 'DR' ? round2(acc.openingBalance || 0) : 0;
      const opCr = acc.balanceType === 'CR' ? round2(acc.openingBalance || 0) : 0;
      const perDr = Math.max(0, round2(bal.debit - opDr));
      const perCr = Math.max(0, round2(bal.credit - opCr));
      const clDr = bal.balanceType === 'DR' ? round2(bal.netBalance) : 0;
      const clCr = bal.balanceType === 'CR' ? round2(bal.netBalance) : 0;
      if (opDr === 0 && opCr === 0 && perDr === 0 && perCr === 0 && clDr === 0 && clCr === 0) {
        continue;
      }
      totOpDr += opDr;
      totOpCr += opCr;
      totPerDr += perDr;
      totPerCr += perCr;
      totClDr += clDr;
      totClCr += clCr;

      rows.push([
        acc.code || '',
        acc.name,
        acc.mainGroup || acc.subCategory || effCat(acc),
        effCat(acc),
        opDr,
        opCr,
        perDr,
        perCr,
        clDr,
        clCr,
      ]);
    }
    rows.push([
      '',
      'GRAND TOTAL',
      '',
      '',
      round2(totOpDr),
      round2(totOpCr),
      round2(totPerDr),
      round2(totPerCr),
      round2(totClDr),
      round2(totClCr),
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'Trial Balance', options.periodLabel, generatedAt, headers, rows),
      'Trial_Balance'
    );
    workbooks.push({
      filename: '01_Trial_Balance.xlsx',
      title: 'Trial Balance',
      description: 'Opening, Period Dr/Cr & Closing Balances of all active ledgers',
      rowCount: Math.max(0, rows.length - 1),
      sheetNames: ['Trial_Balance'],
      bytes: workbookToBytes(wb),
    });
  }

  // Shared P&L & BS computations (100% parity with FinancialStatements.tsx)
  const openingStock = round2(getEffectiveOpeningStock(filteredData));
  const closingStock = round2(calculateClosingStock(filteredData));
  const revenueAccounts = allAccounts.filter((a) => effCat(a) === 'REVENUE');
  const expenseAccounts = allAccounts.filter((a) => effCat(a) === 'EXPENSE');
  const salesAccounts = revenueAccounts.filter((a) => isDirectRevenueLedger(a, groups));
  const indirectRevenueAccounts = revenueAccounts.filter((a) => !salesAccounts.some((s) => s.id === a.id));
  const directExpenseAccounts = expenseAccounts.filter((a) => isDirectExpenseLedger(a, groups));
  const indirectExpenseAccounts = expenseAccounts.filter((a) => !directExpenseAccounts.some((d) => d.id === a.id));

  let totalSalesRevenue = 0;
  for (const a of salesAccounts) totalSalesRevenue += getSignedLedgerAmount(balancesMap.get(a.id), effCat(a));
  let totalDirectExp = 0;
  for (const a of directExpenseAccounts) totalDirectExp += getSignedLedgerAmount(balancesMap.get(a.id), effCat(a));
  let totalIndirectIncome = 0;
  for (const a of indirectRevenueAccounts) totalIndirectIncome += getSignedLedgerAmount(balancesMap.get(a.id), effCat(a));
  let totalIndirectExp = 0;
  for (const a of indirectExpenseAccounts) totalIndirectExp += getSignedLedgerAmount(balancesMap.get(a.id), effCat(a));

  const grossProfit = round2(totalSalesRevenue + closingStock - (openingStock + totalDirectExp));
  const netProfit = round2(grossProfit + totalIndirectIncome - totalIndirectExp);

  // =========================================================================
  // 2. 02_Profit_and_Loss.xlsx
  // =========================================================================
  {
    const headers = [
      'Statement Section',
      'Account Group',
      'Ledger Code',
      'Particulars / Ledger Name',
      'Debit (Dr)',
      'Credit (Cr)',
    ];
    const rows: (string | number)[][] = [];

    // Trading Account
    rows.push(['TRADING ACCOUNT', 'Stock', '', 'Opening Stock', openingStock, 0]);
    for (const acc of directExpenseAccounts) {
      const amt = round2(getSignedLedgerAmount(balancesMap.get(acc.id), effCat(acc)));
      if (Math.abs(amt) < 0.005) continue;
      rows.push([
        'TRADING ACCOUNT',
        acc.mainGroup || acc.subCategory || 'Direct Expenses',
        acc.code || '',
        acc.name,
        amt >= 0 ? amt : 0,
        amt < 0 ? Math.abs(amt) : 0,
      ]);
    }
    for (const acc of salesAccounts) {
      const amt = round2(getSignedLedgerAmount(balancesMap.get(acc.id), effCat(acc)));
      if (Math.abs(amt) < 0.005) continue;
      rows.push([
        'TRADING ACCOUNT',
        acc.mainGroup || acc.subCategory || 'Sales Accounts',
        acc.code || '',
        acc.name,
        amt < 0 ? Math.abs(amt) : 0,
        amt >= 0 ? amt : 0,
      ]);
    }
    rows.push(['TRADING ACCOUNT', 'Stock', '', 'Closing Stock', 0, closingStock]);
    rows.push([
      'TRADING RESULT',
      'Gross Profit / (Loss)',
      '',
      grossProfit >= 0 ? 'Gross Profit c/o' : 'Gross Loss c/o',
      grossProfit >= 0 ? grossProfit : 0,
      grossProfit < 0 ? Math.abs(grossProfit) : 0,
    ]);

    // Profit & Loss Account
    if (grossProfit >= 0) {
      rows.push(['PROFIT & LOSS', 'Gross Profit b/f', '', 'Gross Profit b/f', 0, grossProfit]);
    } else {
      rows.push(['PROFIT & LOSS', 'Gross Loss b/f', '', 'Gross Loss b/f', Math.abs(grossProfit), 0]);
    }
    for (const acc of indirectExpenseAccounts) {
      const amt = round2(getSignedLedgerAmount(balancesMap.get(acc.id), effCat(acc)));
      if (Math.abs(amt) < 0.005) continue;
      rows.push([
        'PROFIT & LOSS',
        acc.mainGroup || acc.subCategory || 'Indirect Expenses',
        acc.code || '',
        acc.name,
        amt >= 0 ? amt : 0,
        amt < 0 ? Math.abs(amt) : 0,
      ]);
    }
    for (const acc of indirectRevenueAccounts) {
      const amt = round2(getSignedLedgerAmount(balancesMap.get(acc.id), effCat(acc)));
      if (Math.abs(amt) < 0.005) continue;
      rows.push([
        'PROFIT & LOSS',
        acc.mainGroup || acc.subCategory || 'Indirect Incomes',
        acc.code || '',
        acc.name,
        amt < 0 ? Math.abs(amt) : 0,
        amt >= 0 ? amt : 0,
      ]);
    }
    rows.push([
      'NET RESULT',
      'Net Profit / (Loss)',
      '',
      netProfit >= 0 ? 'Net Profit (Transferred to Capital/Reserves)' : 'Net Loss (Transferred to Capital/Reserves)',
      netProfit >= 0 ? netProfit : 0,
      netProfit < 0 ? Math.abs(netProfit) : 0,
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'Trading & Profit and Loss Account', options.periodLabel, generatedAt, headers, rows),
      'Trading_and_PnL'
    );
    workbooks.push({
      filename: '02_Profit_and_Loss.xlsx',
      title: 'Trading & Profit and Loss',
      description: 'Trading Account, Gross Profit, Indirect Income/Expense & Net Profit',
      rowCount: rows.length,
      sheetNames: ['Trading_and_PnL'],
      bytes: workbookToBytes(wb),
    });
  }

  // =========================================================================
  // 3. 03_Balance_Sheet.xlsx
  // =========================================================================
  {
    const headers = [
      'Side',
      'Major Group',
      'Sub-Group',
      'Ledger Code',
      'Particulars / Ledger Name',
      'Liabilities & Equity',
      'Assets',
    ];
    const rows: (string | number)[][] = [];

    const bsSideOf = (a: Account) => resolveBalanceSheetSide(a, balancesMap.get(a.id), groups);
    const equityAccounts = allAccounts.filter((a) => bsSideOf(a) === 'EQUITY');
    const liabilityAccounts = allAccounts.filter((a) => bsSideOf(a) === 'LIABILITY');
    const assetAccounts = allAccounts.filter((a) => bsSideOf(a) === 'ASSET');

    let totalLiabilitiesSide = 0;
    let totalAssetsSide = 0;

    for (const acc of equityAccounts) {
      const amt = round2(getSignedLedgerAmount(balancesMap.get(acc.id), 'EQUITY'));
      if (Math.abs(amt) < 0.005) continue;
      totalLiabilitiesSide += amt;
      rows.push([
        'LIABILITIES',
        'Capital & Equity',
        acc.mainGroup || acc.subCategory || 'Capital Account',
        acc.code || '',
        acc.name,
        amt,
        0,
      ]);
    }
    totalLiabilitiesSide += netProfit;
    rows.push([
      'LIABILITIES',
      'Profit & Loss Account',
      'Reserves & Surplus',
      '',
      netProfit >= 0 ? 'Current Period Net Profit' : 'Current Period Net Loss',
      netProfit,
      0,
    ]);

    for (const acc of liabilityAccounts) {
      const amt = round2(getSignedLedgerAmount(balancesMap.get(acc.id), 'LIABILITY'));
      if (Math.abs(amt) < 0.005) continue;
      totalLiabilitiesSide += amt;
      const major = isNonCurrentLiabilityLedger(acc, groups)
        ? 'Non-Current Liabilities / Loans'
        : 'Current Liabilities & Payables';
      rows.push([
        'LIABILITIES',
        major,
        acc.mainGroup || acc.subCategory || major,
        acc.code || '',
        acc.name,
        amt,
        0,
      ]);
    }

    for (const acc of assetAccounts) {
      if (isEffectiveStockOpeningAccount(acc, filteredData)) continue;
      const amt = round2(getSignedLedgerAmount(balancesMap.get(acc.id), 'ASSET'));
      if (Math.abs(amt) < 0.005) continue;
      totalAssetsSide += amt;
      const major = isFixedAssetLedger(acc, groups) ? 'Fixed Assets' : 'Current Assets';
      rows.push([
        'ASSETS',
        major,
        acc.mainGroup || acc.subCategory || major,
        acc.code || '',
        acc.name,
        0,
        amt,
      ]);
    }
    totalAssetsSide += closingStock;
    rows.push(['ASSETS', 'Current Assets', 'Stock-in-Hand', '', 'Closing Stock Valuation', 0, closingStock]);

    rows.push([
      'TOTAL',
      'Balance Sheet Verification',
      '',
      '',
      'Total Liabilities vs Total Assets',
      round2(totalLiabilitiesSide),
      round2(totalAssetsSide),
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'Balance Sheet', options.periodLabel, generatedAt, headers, rows),
      'Balance_Sheet'
    );
    workbooks.push({
      filename: '03_Balance_Sheet.xlsx',
      title: 'Balance Sheet',
      description: 'Capital & Liabilities vs Fixed & Current Assets with Closing Stock',
      rowCount: Math.max(0, rows.length - 1),
      sheetNames: ['Balance_Sheet'],
      bytes: workbookToBytes(wb),
    });
  }

  // =========================================================================
  // 4. 04_GSTR1_Sales_Register.xlsx
  // =========================================================================
  {
    const activeInvoices = (filteredData.invoices || []).filter((i) => i && i.status !== 'CANCELLED' && i.invoiceType !== 'DELIVERY_CHALLAN');
    const allSalesHeaders = [
      'Invoice Date',
      'Invoice No.',
      'GSTR-1 Bucket',
      'Customer Name',
      'Customer GSTIN',
      'Place of Supply',
      'Reverse Charge',
      'Taxable Value',
      'CGST',
      'SGST',
      'IGST',
      'Cess',
      'Total Tax',
      'Round Off',
      'Invoice Total',
      'Status',
    ];

    const allSalesRows: (string | number)[][] = [];
    const b2bRows: (string | number)[][] = [];
    const b2cBucketMap = new Map<
      string,
      { type: string; pos: string; rate: number; taxable: number; cgst: number; sgst: number; igst: number; cess: number; total: number }
    >();
    const hsnMap = new Map<
      string,
      { hsn: string; desc: string; uqc: string; qty: number; rate: number; taxable: number; igst: number; cgst: number; sgst: number; cess: number; total: number }
    >();

    let totTaxable = 0;
    let totCgst = 0;
    let totSgst = 0;
    let totIgst = 0;
    let totCess = 0;
    let totTax = 0;
    let totRo = 0;
    let totGrand = 0;

    for (const inv of activeInvoices) {
      const gstDet = resolveTransactionGstDetails(inv, filteredData.parties, company?.state);
      const isB2b = gstDet.isB2b && validateGSTIN(gstDet.gstin || '').isValid;
      const taxable = round2((inv.subtotal || 0) - (inv.totalDiscount || 0));
      const cgst = round2(inv.cgstAmount || 0);
      const sgst = round2(inv.sgstAmount || 0);
      const igst = round2(inv.igstAmount || 0);
      const cess = round2(inv.cessAmount || 0);
      const totalTax = round2(inv.totalTax || cgst + sgst + igst + cess);
      const ro = round2(inv.roundOff || 0);
      const grand = round2(inv.grandTotal || 0);

      let bucket = 'B2CS';
      if (inv.invoiceType === 'EXPORT') bucket = 'EXP';
      else if (inv.invoiceType === 'NIL_RATED' || inv.invoiceType === 'EXEMPT') bucket = 'NIL/EXEMPT';
      else if (isB2b) bucket = 'B2B';
      else if (inv.isInterState && grand > 250000) bucket = 'B2CL';

      const pos = resolveStateName(inv.placeOfSupply || inv.partyState || gstDet.state, undefined, gstDet.gstin);

      totTaxable += taxable;
      totCgst += cgst;
      totSgst += sgst;
      totIgst += igst;
      totCess += cess;
      totTax += totalTax;
      totRo += ro;
      totGrand += grand;

      const row: (string | number)[] = [
        normalizeDateISO(inv.date) || inv.date,
        inv.invoiceNumber,
        bucket,
        inv.partyName,
        gstDet.gstin || '',
        pos,
        (inv as any).reverseCharge ? 'Y' : 'N',
        taxable,
        cgst,
        sgst,
        igst,
        cess,
        totalTax,
        ro,
        grand,
        inv.status,
      ];
      allSalesRows.push(row);
      if (bucket === 'B2B') {
        b2bRows.push(row);
      }

      // B2C rate-wise summary & HSN summary
      for (const item of inv.items || []) {
        const qty = Number(item.quantity) || 0;
        const rate = Number(item.rate) || 0;
        const disc = Number(item.discountPercent) || 0;
        const taxRate = Number(item.taxRate) || 0;
        const lineTaxable = round2(qty * rate * (1 - disc / 100));
        const lineTax = round2(Number(item.taxAmount) || (lineTaxable * taxRate) / 100);
        const lineCess = round2(Number(item.cessAmount) || 0);
        const lineIgst = inv.isInterState ? lineTax : 0;
        const lineCgst = inv.isInterState ? 0 : round2(lineTax / 2);
        const lineSgst = inv.isInterState ? 0 : round2(lineTax - lineCgst);

        if (bucket === 'B2CS' || bucket === 'B2CL') {
          const bKey = `${bucket}_${pos}_${taxRate}`;
          const cur = b2cBucketMap.get(bKey) || {
            type: bucket,
            pos,
            rate: taxRate,
            taxable: 0,
            cgst: 0,
            sgst: 0,
            igst: 0,
            cess: 0,
            total: 0,
          };
          cur.taxable += lineTaxable;
          cur.cgst += lineCgst;
          cur.sgst += lineSgst;
          cur.igst += lineIgst;
          cur.cess += lineCess;
          cur.total += lineTaxable + lineTax + lineCess;
          b2cBucketMap.set(bKey, cur);
        }

        const hsn = sanitizeHsnCode(item.hsnSacCode);
        const uqc = sanitizeUqc(item.unit);
        const hKey = `${hsn}_${uqc}_${taxRate}`;
        const hCur = hsnMap.get(hKey) || {
          hsn,
          desc: (item.itemName || 'GOODS/SERVICE').slice(0, 40),
          uqc,
          qty: 0,
          rate: taxRate,
          taxable: 0,
          igst: 0,
          cgst: 0,
          sgst: 0,
          cess: 0,
          total: 0,
        };
        hCur.qty += qty;
        hCur.taxable += lineTaxable;
        hCur.igst += lineIgst;
        hCur.cgst += lineCgst;
        hCur.sgst += lineSgst;
        hCur.cess += lineCess;
        hCur.total += lineTaxable + lineTax + lineCess;
        hsnMap.set(hKey, hCur);
      }
    }

    allSalesRows.push([
      '',
      'TOTAL',
      '',
      `${activeInvoices.length} Invoices`,
      '',
      '',
      '',
      round2(totTaxable),
      round2(totCgst),
      round2(totSgst),
      round2(totIgst),
      round2(totCess),
      round2(totTax),
      round2(totRo),
      round2(totGrand),
      '',
    ]);

    const b2cHeaders = ['Supply Type', 'Place of Supply', 'GST Rate (%)', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Cess', 'Total Value'];
    const b2cRows = Array.from(b2cBucketMap.values()).map((r) => [
      r.type,
      r.pos,
      r.rate,
      round2(r.taxable),
      round2(r.cgst),
      round2(r.sgst),
      round2(r.igst),
      round2(r.cess),
      round2(r.total),
    ]);

    const hsnHeaders = ['HSN/SAC', 'Description', 'UQC', 'Total Qty', 'GST Rate (%)', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Cess', 'Total Value'];
    const hsnRows = Array.from(hsnMap.values()).map((h) => [
      h.hsn,
      h.desc,
      h.uqc,
      round2(h.qty),
      h.rate,
      round2(h.taxable),
      round2(h.igst),
      round2(h.cgst),
      round2(h.sgst),
      round2(h.cess),
      round2(h.total),
    ]);

    const noteHeaders = ['Note Date', 'Note No.', 'Note Type', 'Party Name', 'Party GSTIN', 'Original Doc No.', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Note Total'];
    const noteRows = (filteredData.debitCreditNotes || []).map((n) => [
      normalizeDateISO(n.date) || n.date,
      n.noteNumber,
      n.type,
      n.partyName,
      n.partyGstin || '',
      n.originalInvoiceNo || '',
      round2((n.subtotal || 0) - (n.totalDiscount || 0)),
      round2(n.cgstAmount || 0),
      round2(n.sgstAmount || 0),
      round2(n.igstAmount || 0),
      round2(n.totalTax || 0),
      round2(n.grandTotal || 0),
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'GSTR-1 Sales Register (All Outward Supplies)', options.periodLabel, generatedAt, allSalesHeaders, allSalesRows),
      'GSTR1_All_Sales'
    );
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'GSTR-1 B2B Invoices', options.periodLabel, generatedAt, allSalesHeaders, b2bRows),
      'B2B_Invoices'
    );
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'GSTR-1 B2C Rate-Wise Summary', options.periodLabel, generatedAt, b2cHeaders, b2cRows),
      'B2C_Summary'
    );
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'GSTR-1 HSN/SAC Summary', options.periodLabel, generatedAt, hsnHeaders, hsnRows),
      'HSN_Summary'
    );
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'Credit & Debit Notes Register', options.periodLabel, generatedAt, noteHeaders, noteRows),
      'Credit_Debit_Notes'
    );

    workbooks.push({
      filename: '04_GSTR1_Sales_Register.xlsx',
      title: 'GSTR-1 Sales Register',
      description: 'B2B, B2C rate-wise, HSN summary, Credit/Debit Notes & full invoice tax breakup',
      rowCount: activeInvoices.length,
      sheetNames: ['GSTR1_All_Sales', 'B2B_Invoices', 'B2C_Summary', 'HSN_Summary', 'Credit_Debit_Notes'],
      bytes: workbookToBytes(wb),
    });
  }

  // =========================================================================
  // 5. 05_GSTR2_Purchase_Register.xlsx
  // =========================================================================
  {
    const activePurchases = (filteredData.purchaseInvoices || []).filter((p) => p && p.status !== 'CANCELLED');
    const headers = [
      'Bill Date',
      'Internal Bill No.',
      'Supplier Invoice No.',
      'Supplier Name',
      'Supplier GSTIN',
      'Supplier State',
      'ITC Eligibility',
      'Taxable Value',
      'CGST (ITC)',
      'SGST (ITC)',
      'IGST (ITC)',
      'Cess (ITC)',
      'Total ITC Tax',
      'Round Off',
      'Bill Total',
      'Payment Status',
    ];
    const rows: (string | number)[][] = [];
    const supplierSummary = new Map<
      string,
      { name: string; gstin: string; count: number; taxable: number; cgst: number; sgst: number; igst: number; totalItc: number; gross: number }
    >();

    let totTaxable = 0;
    let totCgst = 0;
    let totSgst = 0;
    let totIgst = 0;
    let totCess = 0;
    let totTax = 0;
    let totRo = 0;
    let totGrand = 0;

    for (const pur of activePurchases) {
      const party = (filteredData.parties || []).find((p) => p.id === pur.partyId);
      const gstin = (pur.partyGstin || party?.gstin || '').trim().toUpperCase();
      const itcStatus = gstin && validateGSTIN(gstin).isValid ? 'Eligible (B2B)' : 'Unregistered / Ineligible';
      const taxable = round2((pur.subtotal || 0) - (pur.totalDiscount || 0));
      const cgst = round2(pur.cgstAmount || 0);
      const sgst = round2(pur.sgstAmount || 0);
      const igst = round2(pur.igstAmount || 0);
      const cess = round2(pur.cessAmount || 0);
      const totalTax = round2(pur.totalTax || cgst + sgst + igst + cess);
      const ro = round2(pur.roundOff || 0);
      const grand = round2(pur.grandTotal || 0);

      totTaxable += taxable;
      totCgst += cgst;
      totSgst += sgst;
      totIgst += igst;
      totCess += cess;
      totTax += totalTax;
      totRo += ro;
      totGrand += grand;

      rows.push([
        normalizeDateISO(pur.date) || pur.date,
        pur.billNumber,
        pur.supplierInvoiceNo || pur.billNumber,
        pur.partyName,
        gstin,
        resolveStateName(pur.partyState || party?.state, party?.stateCode, gstin),
        itcStatus,
        taxable,
        cgst,
        sgst,
        igst,
        cess,
        totalTax,
        ro,
        grand,
        pur.status,
      ]);

      const sKey = `${cleanNameKey(pur.partyName)}_${gstin}`;
      const sCur = supplierSummary.get(sKey) || {
        name: pur.partyName,
        gstin,
        count: 0,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalItc: 0,
        gross: 0,
      };
      sCur.count += 1;
      sCur.taxable += taxable;
      sCur.cgst += cgst;
      sCur.sgst += sgst;
      sCur.igst += igst;
      sCur.totalItc += gstin ? totalTax : 0;
      sCur.gross += grand;
      supplierSummary.set(sKey, sCur);
    }

    rows.push([
      '',
      'TOTAL',
      '',
      `${activePurchases.length} Bills`,
      '',
      '',
      '',
      round2(totTaxable),
      round2(totCgst),
      round2(totSgst),
      round2(totIgst),
      round2(totCess),
      round2(totTax),
      round2(totRo),
      round2(totGrand),
      '',
    ]);

    const supHeaders = ['Supplier Name', 'Supplier GSTIN', 'Bills Count', 'Taxable Purchases', 'CGST ITC', 'SGST ITC', 'IGST ITC', 'Eligible Total ITC', 'Gross Bill Value'];
    const supRows = Array.from(supplierSummary.values()).map((s) => [
      s.name,
      s.gstin,
      s.count,
      round2(s.taxable),
      round2(s.cgst),
      round2(s.sgst),
      round2(s.igst),
      round2(s.totalItc),
      round2(s.gross),
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'GSTR-2 Purchase & ITC Register', options.periodLabel, generatedAt, headers, rows),
      'Purchase_Register'
    );
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'Supplier-Wise ITC Summary', options.periodLabel, generatedAt, supHeaders, supRows),
      'Supplier_ITC_Summary'
    );

    workbooks.push({
      filename: '05_GSTR2_Purchase_Register.xlsx',
      title: 'GSTR-2 Purchase Register',
      description: 'Supplier GSTINs, Invoice details & Input Tax Credit (ITC) eligibility breakdown',
      rowCount: activePurchases.length,
      sheetNames: ['Purchase_Register', 'Supplier_ITC_Summary'],
      bytes: workbookToBytes(wb),
    });
  }

  // =========================================================================
  // 6. 06_DayBook_All_Vouchers.xlsx
  // =========================================================================
  {
    interface DayBookTxRow {
      sortDate: string;
      voucherNo: string;
      voucherType: string;
      partyOrPrimary: string;
      counterLedgers: string;
      refNo: string;
      debitTotal: number;
      creditTotal: number;
      narration: string;
    }
    interface DayBookLineRow {
      sortDate: string;
      voucherNo: string;
      voucherType: string;
      ledgerName: string;
      partyName: string;
      debit: number;
      credit: number;
      refNo: string;
      narration: string;
    }

    const txRows: DayBookTxRow[] = [];
    const lineRows: DayBookLineRow[] = [];

    for (const inv of filteredData.invoices || []) {
      if (!inv || inv.status === 'CANCELLED' || inv.invoiceType === 'DELIVERY_CHALLAN') continue;
      const d = normalizeDateISO(inv.date) || inv.date;
      const amt = round2(inv.grandTotal || 0);
      const settlement = resolveSalesInvoiceSettlement(filteredData, inv);
      const debitLabel = [
        ...settlement.legs.map((l) => l.account.name),
        ...(settlement.debtorsAmount > 0.001 ? [inv.partyName || 'Sundry Debtors'] : []),
      ].join(', ');
      txRows.push({
        sortDate: d,
        voucherNo: inv.invoiceNumber,
        voucherType: inv.isPosSale ? 'POS Sales' : 'Sales Invoice',
        partyOrPrimary: inv.partyName,
        counterLedgers: `Dr: ${debitLabel || inv.partyName} | Cr: Sales & GST`,
        refNo: inv.invoiceNumber,
        debitTotal: amt,
        creditTotal: amt,
        narration: inv.notes || `Sales Invoice #${inv.invoiceNumber}`,
      });
      lineRows.push({
        sortDate: d,
        voucherNo: inv.invoiceNumber,
        voucherType: 'Sales',
        ledgerName: inv.partyName,
        partyName: inv.partyName,
        debit: amt,
        credit: 0,
        refNo: inv.invoiceNumber,
        narration: inv.notes || '',
      });
      lineRows.push({
        sortDate: d,
        voucherNo: inv.invoiceNumber,
        voucherType: 'Sales',
        ledgerName: 'Sales & Output Tax Ledgers',
        partyName: inv.partyName,
        debit: 0,
        credit: amt,
        refNo: inv.invoiceNumber,
        narration: `Taxable: ${round2((inv.subtotal || 0) - (inv.totalDiscount || 0))}, Tax: ${round2(inv.totalTax || 0)}`,
      });
    }

    for (const pur of filteredData.purchaseInvoices || []) {
      if (!pur || pur.status === 'CANCELLED') continue;
      const d = normalizeDateISO(pur.date) || pur.date;
      const amt = round2(pur.grandTotal || 0);
      txRows.push({
        sortDate: d,
        voucherNo: pur.billNumber,
        voucherType: 'Purchase Bill',
        partyOrPrimary: pur.partyName,
        counterLedgers: 'Dr: Purchase & Input ITC | Cr: Supplier/Bank',
        refNo: pur.supplierInvoiceNo || pur.billNumber,
        debitTotal: amt,
        creditTotal: amt,
        narration: pur.notes || `Purchase Bill #${pur.supplierInvoiceNo || pur.billNumber}`,
      });
      lineRows.push({
        sortDate: d,
        voucherNo: pur.billNumber,
        voucherType: 'Purchase',
        ledgerName: 'Purchase & Input ITC Ledgers',
        partyName: pur.partyName,
        debit: amt,
        credit: 0,
        refNo: pur.supplierInvoiceNo || pur.billNumber,
        narration: `Taxable: ${round2((pur.subtotal || 0) - (pur.totalDiscount || 0))}, ITC: ${round2(pur.totalTax || 0)}`,
      });
      lineRows.push({
        sortDate: d,
        voucherNo: pur.billNumber,
        voucherType: 'Purchase',
        ledgerName: pur.partyName,
        partyName: pur.partyName,
        debit: 0,
        credit: amt,
        refNo: pur.supplierInvoiceNo || pur.billNumber,
        narration: pur.notes || '',
      });
    }

    for (const note of filteredData.debitCreditNotes || []) {
      if (!note) continue;
      const d = normalizeDateISO(note.date) || note.date;
      const amt = round2(note.grandTotal || 0);
      const isCredit = note.type === 'CREDIT_NOTE';
      txRows.push({
        sortDate: d,
        voucherNo: note.noteNumber,
        voucherType: isCredit ? 'Credit Note' : 'Debit Note',
        partyOrPrimary: note.partyName,
        counterLedgers: isCredit ? 'Dr: Sales Return & Tax | Cr: Customer' : 'Dr: Vendor | Cr: Purchase Return & ITC',
        refNo: note.originalInvoiceNo || note.noteNumber,
        debitTotal: amt,
        creditTotal: amt,
        narration: note.remarks || note.reason || '',
      });
      lineRows.push({
        sortDate: d,
        voucherNo: note.noteNumber,
        voucherType: isCredit ? 'Credit Note' : 'Debit Note',
        ledgerName: note.partyName,
        partyName: note.partyName,
        debit: isCredit ? 0 : amt,
        credit: isCredit ? amt : 0,
        refNo: note.originalInvoiceNo || note.noteNumber,
        narration: note.reason || '',
      });
      lineRows.push({
        sortDate: d,
        voucherNo: note.noteNumber,
        voucherType: isCredit ? 'Credit Note' : 'Debit Note',
        ledgerName: isCredit ? 'Sales Return & GST' : 'Purchase Return & ITC',
        partyName: note.partyName,
        debit: isCredit ? amt : 0,
        credit: isCredit ? 0 : amt,
        refNo: note.originalInvoiceNo || note.noteNumber,
        narration: note.remarks || '',
      });
    }

    for (const vch of filteredData.vouchers || []) {
      if (!vch || (vch as any).isOptional || (vch as any).isCancelled) continue;
      const d = normalizeDateISO(vch.date) || vch.date;
      const drSum = round2((vch.entries || []).reduce((s, e) => s + (Number(e.debit) || 0), 0));
      const crSum = round2((vch.entries || []).reduce((s, e) => s + (Number(e.credit) || 0), 0));
      const ref = vch.bankReferenceNo || vch.instrumentNumber || vch.referenceNo || '';
      const ledgerSummary = (vch.entries || [])
        .map((e) => `${e.accountName || e.accountId} (${(e.debit || 0) > 0 ? 'Dr' : 'Cr'} ${round2(e.debit || e.credit || 0)})`)
        .join(' | ');
      txRows.push({
        sortDate: d,
        voucherNo: vch.voucherNumber,
        voucherType: vch.type,
        partyOrPrimary: vch.partyName || vch.entries?.[0]?.accountName || '-',
        counterLedgers: ledgerSummary,
        refNo: ref,
        debitTotal: drSum,
        creditTotal: crSum,
        narration: vch.narration || '',
      });
      for (const e of vch.entries || []) {
        lineRows.push({
          sortDate: d,
          voucherNo: vch.voucherNumber,
          voucherType: vch.type,
          ledgerName: e.accountName || e.accountId,
          partyName: vch.partyName || '',
          debit: round2(e.debit || 0),
          credit: round2(e.credit || 0),
          refNo: ref,
          narration: e.narration || vch.narration || '',
        });
      }
    }

    txRows.sort((a, b) => a.sortDate.localeCompare(b.sortDate) || a.voucherNo.localeCompare(b.voucherNo));
    lineRows.sort((a, b) => a.sortDate.localeCompare(b.sortDate) || a.voucherNo.localeCompare(b.voucherNo));

    const txHeaders = ['Date', 'Voucher / Doc No.', 'Voucher Type', 'Party / Primary Ledger', 'Ledger Breakdown', 'Ref / UTR / Bill Ref', 'Debit Total', 'Credit Total', 'Narration'];
    const txAoa = txRows.map((r) => [
      r.sortDate,
      r.voucherNo,
      r.voucherType,
      r.partyOrPrimary,
      r.counterLedgers,
      r.refNo,
      r.debitTotal,
      r.creditTotal,
      r.narration,
    ]);
    txAoa.push([
      '',
      'TOTAL',
      '',
      `${txRows.length} Entries`,
      '',
      '',
      round2(txRows.reduce((s, r) => s + r.debitTotal, 0)),
      round2(txRows.reduce((s, r) => s + r.creditTotal, 0)),
      '',
    ]);

    const lineHeaders = ['Date', 'Voucher No.', 'Voucher Type', 'Ledger Name', 'Party Name', 'Debit', 'Credit', 'Ref / UTR', 'Narration'];
    const lineAoa = lineRows.map((r) => [
      r.sortDate,
      r.voucherNo,
      r.voucherType,
      r.ledgerName,
      r.partyName,
      r.debit,
      r.credit,
      r.refNo,
      r.narration,
    ]);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'Day Book (All Vouchers & Invoices)', options.periodLabel, generatedAt, txHeaders, txAoa),
      'DayBook_Transactions'
    );
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'Day Book Double-Entry Ledger Lines', options.periodLabel, generatedAt, lineHeaders, lineAoa),
      'DayBook_Ledger_Lines'
    );

    workbooks.push({
      filename: '06_DayBook_All_Vouchers.xlsx',
      title: 'Day Book (All Vouchers)',
      description: 'Complete chronological register of Sales, Purchases, Notes & Vouchers',
      rowCount: txRows.length,
      sheetNames: ['DayBook_Transactions', 'DayBook_Ledger_Lines'],
      bytes: workbookToBytes(wb),
    });
  }

  // =========================================================================
  // 7. 07_Cash_and_Bank_Book.xlsx
  // =========================================================================
  {
    const cashBankAccounts = allAccounts.filter((a) => isCashLedger(a) || isBankLedger(a));
    const summaryHeaders = [
      'Ledger Code',
      'Account Name',
      'Account Type',
      'Bank Account No.',
      'Opening Balance',
      'Opening Dr/Cr',
      'Total Receipts (Dr)',
      'Total Payments (Cr)',
      'Closing Balance',
      'Closing Dr/Cr',
    ];
    const summaryRows: (string | number)[][] = [];
    const bookHeaders = [
      'Date',
      'Account Name',
      'Account Type',
      'Voucher No.',
      'Voucher Type',
      'Opposing / Counter Ledger',
      'Party Name',
      'Bank Ref / UTR / Cheque',
      'Reconciled',
      'Debit (Receipt)',
      'Credit (Payment)',
      'Running Balance',
      'Dr/Cr',
      'Narration',
    ];
    const bookRows: (string | number)[][] = [];

    for (const acc of cashBankAccounts) {
      const accType = isCashLedger(acc) ? 'Cash-in-Hand' : 'Bank Account';
      const stmt = buildAccountOrPartyLedgerStatement(filteredData, {
        partyOrAccountId: acc.id,
        targetName: acc.name,
        preferredKind: 'ACCOUNT',
      });

      const openSigned = Number(stmt.openingForPeriod || 0);
      summaryRows.push([
        acc.code || '',
        acc.name,
        accType,
        acc.accountNumber || '',
        round2(Math.abs(openSigned)),
        openSigned >= 0 ? 'DR' : 'CR',
        round2(stmt.totalDebit),
        round2(stmt.totalCredit),
        round2(stmt.closingBalance),
        stmt.closingType,
      ]);

      for (const row of stmt.rows) {
        const rawVch = row.sourceType === 'VOUCHER' ? (row.rawObj as Voucher | undefined) : undefined;
        const rowPartyName = String((row.rawObj as any)?.partyName || '');
        const brsFlag = rawVch
          ? rawVch.isReconciled
            ? `Cleared (${rawVch.reconciledDate || rawVch.bankersDate || 'Yes'})`
            : 'Pending BRS'
          : isCashLedger(acc)
          ? 'Cash'
          : 'Book Entry';
        bookRows.push([
          row.date,
          acc.name,
          accType,
          row.voucherNo,
          row.voucherType,
          row.opposingLedger,
          rowPartyName,
          row.bankRef || '',
          brsFlag,
          round2(row.debit),
          round2(row.credit),
          round2(row.runningBalance),
          row.runningType,
          row.narration || '',
        ]);
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'Cash & Bank Accounts Summary', options.periodLabel, generatedAt, summaryHeaders, summaryRows),
      'Cash_Bank_Summary'
    );
    XLSX.utils.book_append_sheet(
      wb,
      buildAuditSheet(company, 'Cash & Bank Book (For BRS Reconciliation)', options.periodLabel, generatedAt, bookHeaders, bookRows),
      'Cash_and_Bank_Book'
    );

    workbooks.push({
      filename: '07_Cash_and_Bank_Book.xlsx',
      title: 'Cash & Bank Book',
      description: 'Account-wise Opening/Closing + Chronological Cash/Bank entries for BRS audit',
      rowCount: bookRows.length,
      sheetNames: ['Cash_Bank_Summary', 'Cash_and_Bank_Book'],
      bytes: workbookToBytes(wb),
    });
  }

  // =========================================================================
  // 8. 08_Cash_Flow_Statement_AS3.xlsx
  // =========================================================================
  {
    const cf = calculateCashFlowStatement(filteredData);
    const cfWb = buildCashFlowExcelWorkbook(cf, company, options.periodLabel, generatedAt);
    const cfRowCount =
      cf.indirect.nonCashAdjustments.length +
      cf.indirect.workingCapitalChanges.length +
      cf.investing.items.length +
      cf.financing.items.length +
      cf.reconciliation.cashAndBankLedgers.length;

    workbooks.push({
      filename: '08_Cash_Flow_Statement_AS3.xlsx',
      title: 'Cash Flow Statement (AS-3 / Ind AS-7)',
      description:
        'Three-Activity Cash Flow (Indirect AS-3 & Direct Summary) + Opening/Closing Cash & Bank Reconciliation Proof',
      rowCount: cfRowCount,
      sheetNames: cfWb.SheetNames,
      bytes: workbookToBytes(cfWb),
    });
  }

  // Bundle all 8 workbooks into one .zip archive
  const zip = new JSZip();
  for (const w of workbooks) {
    zip.file(w.filename, w.bytes);
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });

  return {
    blob,
    filename: `HisabVeda_CA_Audit_Pack_${fyToken}.zip`,
    generatedAt,
    workbooks,
  };
}

export function triggerBinaryDownload(data: Blob | Uint8Array | string, filename: string, mimeType: string): void {
  const blob =
    data instanceof Blob
      ? data
      : typeof data === 'string'
      ? new Blob([data], { type: mimeType })
      : new Blob([new Uint8Array(data)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
