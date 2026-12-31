import React, { useMemo, useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Save,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Account, AppData, GstPortalData, Gstr9ManualAdjustments } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { computeGstr9Summary, getFyLabelFromDateStr } from '../../utils/gstAuditEngine';
import { calculateAccountBalances, getEffectiveAccountCategory } from '../../utils/accounting';
import { filterAppDataByFinancialYear } from '../../utils/fiscalYear';
import { printHtmlDocument } from '../../utils/printReport';

interface Gstr9cAdjustmentState {
  override5A: number | null;
  adj5B: number; // (+) Unbilled revenue at beginning of FY
  adj5C: number; // (+) Unadjusted advances at end of FY
  adj5D: number; // (+) Deemed Supply under Schedule I
  adj5E: number; // (-) Credit Notes issued after end of FY
  adj5F: number; // (+) Trade discounts accounted in books not permissible
  adj5G: number; // (-) Turnover Apr-Jun / Pre-GST adjustment
  adj5H: number; // (-) Unbilled revenue at end of FY
  adj5I: number; // (-) Unadjusted advances at beginning of FY
  adj5J: number; // (+) Credit notes in books not permissible under GST
  adj5K: number; // (-) Supply by SEZ to DTA
  adj5L: number; // (-) Composition turnover
  adj5M: number; // (+/-) Sec 15 valuation adjustment
  adj5N: number; // (+/-) Foreign exchange fluctuation
  adj5O: number; // (+/-) Other turnover adjustments
  reason5R: string;
  override7B: number | null;
  adj7C: number; // (-) Zero rated without payment of tax
  adj7D: number; // (-) Supplies under reverse charge (tax paid by recipient)
  reason7G: string;
  override9Rates: Record<string, { taxable?: number; cgst?: number; sgst?: number; igst?: number }>;
  reason9R: string;
  override12A: number | null;
  adj12B: number; // (+) ITC booked in earlier FY claimed in current FY
  override12C: number | null; // (-) ITC booked in current FY claimed in next FY
  reason12F: string;
  table14Overrides: Record<string, { totalExpense?: number; eligibleItc?: number; claimedItc?: number }>;
  extraLiabilityDrc03: number;
  auditorName: string;
  membershipNo: string;
  certType: 'SELF_CERTIFIED' | 'AUDITOR_CA_CMA';
  partVRemarks: string;
}

const createDefault9cState = (): Gstr9cAdjustmentState => ({
  override5A: null,
  adj5B: 0,
  adj5C: 0,
  adj5D: 0,
  adj5E: 0,
  adj5F: 0,
  adj5G: 0,
  adj5H: 0,
  adj5I: 0,
  adj5J: 0,
  adj5K: 0,
  adj5L: 0,
  adj5M: 0,
  adj5N: 0,
  adj5O: 0,
  reason5R: '',
  override7B: null,
  adj7C: 0,
  adj7D: 0,
  reason7G: '',
  override9Rates: {},
  reason9R: '',
  override12A: null,
  adj12B: 0,
  override12C: null,
  reason12F: '',
  table14Overrides: {},
  extraLiabilityDrc03: 0,
  auditorName: '',
  membershipNo: '',
  certType: 'SELF_CERTIFIED',
  partVRemarks: '',
});

const round2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;

interface Gstr9AnnualReturnProps {
  data: AppData;
  isHindi: boolean;
  onUpdateGstPortalData?: (updater: (prev: GstPortalData) => GstPortalData) => void;
}

export const Gstr9AnnualReturn: React.FC<Gstr9AnnualReturnProps> = ({
  data,
  isHindi,
  onUpdateGstPortalData,
}) => {
  const currency = data.company.currency;
  const defaultFy = getFyLabelFromDateStr(data.company.financialYearStart || new Date().toISOString());
  const [selectedFy, setSelectedFy] = useState<string>(defaultFy);

  const availableFys = useMemo(() => {
    const s = new Set<string>([defaultFy, '2026-27', '2025-26', '2024-25']);
    (data.invoices || []).forEach((i) => s.add(getFyLabelFromDateStr(i.date)));
    (data.purchaseInvoices || []).forEach((p) => s.add(getFyLabelFromDateStr(p.date)));
    return Array.from(s).sort().reverse();
  }, [data.invoices, data.purchaseInvoices, defaultFy]);

  const savedAdj = data.gstPortalData?.gstr9Adjustments?.[selectedFy];
  const [formAdj, setFormAdj] = useState<Gstr9ManualAdjustments>(
    savedAdj || {
      fyLabel: selectedFy,
      outwardZeroRatedTaxable: 0,
      outwardNilExemptNonGst: 0,
      itcReversedRule37: 0,
      itcReversedRule42_43: 0,
      itcBlockedSec17_5: 0,
      previousFyTaxableAdj: 0,
      previousFyTaxAdj: 0,
      previousFyItcClaimedNextFy: 0,
      previousFyItcReversedNextFy: 0,
      lateFeeInterestPaid: 0,
      auditorRemarks: '',
    }
  );
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync adjustment state if FY changes
  React.useEffect(() => {
    const existing = data.gstPortalData?.gstr9Adjustments?.[selectedFy];
    setFormAdj(
      existing || {
        fyLabel: selectedFy,
        outwardZeroRatedTaxable: 0,
        outwardNilExemptNonGst: 0,
        itcReversedRule37: 0,
        itcReversedRule42_43: 0,
        itcBlockedSec17_5: 0,
        previousFyTaxableAdj: 0,
        previousFyTaxAdj: 0,
        previousFyItcClaimedNextFy: 0,
        previousFyItcReversedNextFy: 0,
        lateFeeInterestPaid: 0,
        auditorRemarks: '',
      }
    );
  }, [selectedFy, data.gstPortalData?.gstr9Adjustments]);

  const [activeSubTab, setActiveSubTab] = useState<'GSTR9' | 'GSTR9C'>('GSTR9');

  const gstr9 = useMemo(
    () => computeGstr9Summary(data, selectedFy, formAdj),
    [data, selectedFy, formAdj]
  );

  // ============================================================================
  // GSTR-9C RECONCILIATION STATE & LIVE AUDITED BOOKS LINKAGE
  // ============================================================================
  const gstr9cStorageKey = `hv_gstr9c_reconciliation_v1_${data.company.id || 'default'}_${selectedFy}`;
  const [gstr9cState, setGstr9cState] = useState<Gstr9cAdjustmentState>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(gstr9cStorageKey) : null;
      if (raw) {
        return { ...createDefault9cState(), ...JSON.parse(raw) };
      }
    } catch {
      // ignore storage errors
    }
    return createDefault9cState();
  });
  const [saved9cNotice, setSaved9cNotice] = useState(false);

  useEffect(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(gstr9cStorageKey) : null;
      if (raw) {
        setGstr9cState({ ...createDefault9cState(), ...JSON.parse(raw) });
        return;
      }
    } catch {
      // ignore storage errors
    }
    setGstr9cState(createDefault9cState());
  }, [gstr9cStorageKey]);

  const updateGstr9cField = <K extends keyof Gstr9cAdjustmentState>(key: K, val: Gstr9cAdjustmentState[K]) => {
    setGstr9cState((prev) => {
      const next = { ...prev, [key]: val };
      try {
        window.localStorage.setItem(gstr9cStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleSave9cWorking = () => {
    try {
      window.localStorage.setItem(gstr9cStorageKey, JSON.stringify(gstr9cState));
    } catch {
      // ignore storage errors
    }
    setSaved9cNotice(true);
    setTimeout(() => setSaved9cNotice(false), 3000);
  };

  const handleReset9cWorking = () => {
    const fresh = createDefault9cState();
    setGstr9cState(fresh);
    try {
      window.localStorage.removeItem(gstr9cStorageKey);
    } catch {
      // ignore storage errors
    }
  };

  // Audited Financial Statements (FY-isolated P&L Revenue, Rate-Wise Output Tax, Input GST Ledgers & Expense Heads)
  const gstr9cCalc = useMemo(() => {
    const fyStartYear = parseInt(selectedFy.split('-')[0], 10) || new Date().getFullYear();
    const fyAppData = filterAppDataByFinancialYear(data, `${fyStartYear}-04-01`);
    const fyBalances = calculateAccountBalances(fyAppData);
    const groups = fyAppData.accountGroups;

    // 1. Audited P&L Gross Revenue (all REVENUE category accounts CR - DR)
    let auditedPnlRevenue = 0;
    for (const bal of fyBalances.values()) {
      if (!bal?.account) continue;
      const effCat = getEffectiveAccountCategory(bal.account, groups);
      if (effCat === 'REVENUE') {
        auditedPnlRevenue += bal.balanceType === 'CR' ? bal.netBalance : -bal.netBalance;
      }
    }
    auditedPnlRevenue = round2(auditedPnlRevenue);

    // Part II - Table 5
    const t5A = gstr9cState.override5A !== null ? gstr9cState.override5A : auditedPnlRevenue;
    const t5P = round2(
      t5A +
        gstr9cState.adj5B +
        gstr9cState.adj5C +
        gstr9cState.adj5D -
        gstr9cState.adj5E +
        gstr9cState.adj5F -
        gstr9cState.adj5G -
        gstr9cState.adj5H -
        gstr9cState.adj5I +
        gstr9cState.adj5J -
        gstr9cState.adj5K -
        gstr9cState.adj5L +
        gstr9cState.adj5M +
        gstr9cState.adj5N +
        gstr9cState.adj5O
    );
    const t5Q = round2(gstr9.table5.totalTurnoverIncludingExempt);
    const t5R = round2(t5Q - t5P);

    // Part II - Table 7
    const t7A = t5P;
    const t7B = gstr9cState.override7B !== null ? gstr9cState.override7B : round2(gstr9.table5.nilRatedExemptNonGst);
    const t7C = round2(gstr9cState.adj7C);
    const t7D = round2(gstr9cState.adj7D);
    const t7E = round2(t7A - t7B - t7C - t7D);
    const t7F = round2(gstr9.table4.totalTaxableSuppliesOnWhichTaxPayable);
    const t7G = round2(t7F - t7E);

    // Part III - Table 9 (Rate-Wise Tax Payable as per Audited Books vs GSTR-9 Paid)
    const slabOrder: Array<{ key: string; label: string; rateMatch?: number }> = [
      { key: '5', label: '5% GST Supplies', rateMatch: 5 },
      { key: '12', label: '12% GST Supplies', rateMatch: 12 },
      { key: '18', label: '18% GST Supplies', rateMatch: 18 },
      { key: '28', label: '28% GST Supplies', rateMatch: 28 },
      { key: 'OTHER', label: '0% / 3% / Special Rate Supplies' },
      { key: 'RCM', label: 'Reverse Charge (RCM) Supplies' },
      { key: 'INT_LATE', label: 'Interest, Late Fee & Penalty' },
    ];

    const autoSlabs: Record<string, { taxable: number; cgst: number; sgst: number; igst: number }> = {};
    slabOrder.forEach((s) => {
      autoSlabs[s.key] = { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    });

    const mapRateKey = (rt: number): string => {
      if (Math.abs(rt - 5) < 0.01) return '5';
      if (Math.abs(rt - 12) < 0.01) return '12';
      if (Math.abs(rt - 18) < 0.01) return '18';
      if (Math.abs(rt - 28) < 0.01) return '28';
      return 'OTHER';
    };

    (fyAppData.invoices || []).forEach((inv) => {
      if (inv.status === 'CANCELLED' || inv.invoiceType === 'DELIVERY_CHALLAN') return;
      const items = inv.items || [];
      if (items.length > 0) {
        items.forEach((it) => {
          const rk = mapRateKey(Number(it.taxRate) || 0);
          const lineTx = (Number(it.quantity) || 0) * (Number(it.rate) || 0) * (1 - (Number(it.discountPercent) || 0) / 100);
          const lineTax = Number(it.taxAmount) || (lineTx * (Number(it.taxRate) || 0)) / 100;
          autoSlabs[rk].taxable += lineTx;
          if (inv.isInterState) {
            autoSlabs[rk].igst += lineTax;
          } else {
            autoSlabs[rk].cgst += lineTax / 2;
            autoSlabs[rk].sgst += lineTax / 2;
          }
        });
      } else {
        const taxable = Math.max(0, (inv.subtotal || 0) - (inv.totalDiscount || 0));
        const totalTax = (inv.cgstAmount || 0) + (inv.sgstAmount || 0) + (inv.igstAmount || 0);
        const effRate = taxable > 0 ? Math.round((totalTax / taxable) * 100) : 0;
        const rk = mapRateKey(effRate);
        autoSlabs[rk].taxable += taxable;
        autoSlabs[rk].cgst += inv.cgstAmount || 0;
        autoSlabs[rk].sgst += inv.sgstAmount || 0;
        autoSlabs[rk].igst += inv.igstAmount || 0;
      }
    });

    (fyAppData.debitCreditNotes || []).forEach((n) => {
      const sign = n.type === 'CREDIT_NOTE' ? -1 : 1;
      const taxable = n.subtotal || 0;
      const totalTax = n.totalTax || (n.cgstAmount || 0) + (n.sgstAmount || 0) + (n.igstAmount || 0);
      const effRate = taxable > 0 ? Math.round((totalTax / taxable) * 100) : 0;
      const rk = mapRateKey(effRate);
      autoSlabs[rk].taxable += sign * taxable;
      autoSlabs[rk].cgst += sign * (n.cgstAmount || 0);
      autoSlabs[rk].sgst += sign * (n.sgstAmount || 0);
      autoSlabs[rk].igst += sign * (n.igstAmount || 0);
    });

    (fyAppData.purchaseInvoices || []).forEach((p) => {
      if (p.status === 'CANCELLED') return;
      const isRcm = Boolean((p as { reverseCharge?: boolean }).reverseCharge);
      if (!isRcm) return;
      autoSlabs.RCM.taxable += Math.max(0, (p.subtotal || 0) - (p.totalDiscount || 0));
      autoSlabs.RCM.cgst += p.cgstAmount || 0;
      autoSlabs.RCM.sgst += p.sgstAmount || 0;
      autoSlabs.RCM.igst += p.igstAmount || 0;
    });

    // Include Interest / Late Fee from GSTR-9 Table 9
    autoSlabs.INT_LATE.cgst += round2((gstr9.table9.lateFeeInterest || 0) / 2);
    autoSlabs.INT_LATE.sgst += round2((gstr9.table9.lateFeeInterest || 0) / 2);

    const rateRows = slabOrder.map((s) => {
      const base = autoSlabs[s.key];
      const ov = gstr9cState.override9Rates[s.key] || {};
      const taxable = round2(ov.taxable !== undefined ? ov.taxable : base.taxable);
      const cgst = round2(ov.cgst !== undefined ? ov.cgst : base.cgst);
      const sgst = round2(ov.sgst !== undefined ? ov.sgst : base.sgst);
      const igst = round2(ov.igst !== undefined ? ov.igst : base.igst);
      const total = round2(cgst + sgst + igst);
      return { key: s.key, label: s.label, taxable, cgst, sgst, igst, total };
    });

    const t9PTotalTax = round2(rateRows.reduce((sum, r) => sum + r.total, 0));
    const t9QPaidInGstr9 = round2(
      gstr9.table9.paidThroughItc + gstr9.table9.paidThroughCash + gstr9.table9.lateFeeInterest
    );
    const t9RUnreconciledTax = round2(t9PTotalTax - t9QPaidInGstr9);
    const t11AdditionalPayable = round2(Math.max(0, t9RUnreconciledTax));

    // Part IV - Table 12: ITC as per Audited Financial Statements (Input CGST/SGST/IGST ledgers)
    let inputCgstBooks = 0;
    let inputSgstBooks = 0;
    let inputIgstBooks = 0;
    let inputCessBooks = 0;

    // Debit Notes reduce inward ITC availed in books
    let dnCgst = 0;
    let dnSgst = 0;
    let dnIgst = 0;
    (fyAppData.debitCreditNotes || []).forEach((n) => {
      if (n.type === 'DEBIT_NOTE') {
        dnCgst += n.cgstAmount || 0;
        dnSgst += n.sgstAmount || 0;
        dnIgst += n.igstAmount || 0;
      }
    });

    for (const bal of fyBalances.values()) {
      const acc = bal?.account;
      if (!acc) continue;
      const effCat = getEffectiveAccountCategory(acc, groups);
      const idLow = (acc.id || '').toLowerCase();
      const nameLow = (acc.name || '').toLowerCase();
      const isItcLedger =
        idLow === 'acc_itc_cgst' ||
        idLow === 'acc_itc_sgst' ||
        idLow === 'acc_itc_igst' ||
        idLow === 'acc_itc_cess' ||
        (effCat === 'ASSET' && /\b(input|itc|electronic credit)\b/.test(nameLow) && /\b(cgst|sgst|igst|utgst|cess|gst)\b/.test(nameLow));

      if (!isItcLedger) continue;
      const openingDr = acc.balanceType === 'DR' ? (Number(acc.openingBalance) || 0) : 0;
      const fyAvailedDr = Math.max(0, bal.debit - openingDr);
      if (idLow.includes('cgst') || nameLow.includes('cgst')) {
        inputCgstBooks += fyAvailedDr;
      } else if (idLow.includes('sgst') || nameLow.includes('sgst') || nameLow.includes('utgst')) {
        inputSgstBooks += fyAvailedDr;
      } else if (idLow.includes('igst') || nameLow.includes('igst')) {
        inputIgstBooks += fyAvailedDr;
      } else if (idLow.includes('cess') || nameLow.includes('cess')) {
        inputCessBooks += fyAvailedDr;
      } else {
        inputIgstBooks += fyAvailedDr;
      }
    }

    inputCgstBooks = round2(Math.max(0, inputCgstBooks - dnCgst));
    inputSgstBooks = round2(Math.max(0, inputSgstBooks - dnSgst));
    inputIgstBooks = round2(Math.max(0, inputIgstBooks - dnIgst));
    inputCessBooks = round2(inputCessBooks);

    const ledgerItcTotal = round2(inputCgstBooks + inputSgstBooks + inputIgstBooks + inputCessBooks);
    const autoItc12A = ledgerItcTotal > 0 ? ledgerItcTotal : round2(gstr9.table6.subtotal6O);

    const t12A = gstr9cState.override12A !== null ? gstr9cState.override12A : autoItc12A;
    const t12B = round2(gstr9cState.adj12B);
    const t12C = gstr9cState.override12C !== null ? gstr9cState.override12C : round2(gstr9.table8.previousFyItcClaimedNextFy);
    const t12D = round2(t12A + t12B - t12C);
    const t12E = round2(gstr9.table7.netItcAvailableForUtilisation);
    const t12F = round2(t12E - t12D);

    // Part IV - Table 14: Expense-Head-Wise ITC Reconciliation
    const headDefs = [
      { key: 'PURCHASES', label: 'Purchases (Goods / Stock-in-Trade)' },
      { key: 'FREIGHT', label: 'Freight, Carriage & Transport' },
      { key: 'CAPITAL_GOODS', label: 'Capital Goods / Fixed Assets' },
      { key: 'PROFESSIONAL', label: 'Professional, Legal & Audit Fees' },
      { key: 'REPAIRS', label: 'Repairs & Maintenance' },
      { key: 'OTHER_EXP', label: 'Other Input Services & Overheads' },
    ];
    const autoHeads: Record<string, { expense: number; itc: number }> = {};
    headDefs.forEach((h) => {
      autoHeads[h.key] = { expense: 0, itc: 0 };
    });

    const classifyExpenseHead = (text: string): string => {
      const low = text.toLowerCase();
      if (/\b(freight|carriage|transport|cartage|courier|logistics|shipping)\b/.test(low)) return 'FREIGHT';
      if (/\b(capital|machinery|equipment|computer|laptop|printer|furniture|vehicle|asset|plant)\b/.test(low)) return 'CAPITAL_GOODS';
      if (/\b(professional|consult|audit|legal|advocate|ca fees|retainership|architect)\b/.test(low)) return 'PROFESSIONAL';
      if (/\b(repair|maint|servicing|amc|renovation)\b/.test(low)) return 'REPAIRS';
      if (/\b(purchase|cogs|stock|inventory|raw material|goods)\b/.test(low)) return 'PURCHASES';
      return 'OTHER_EXP';
    };

    (fyAppData.purchaseInvoices || []).forEach((p) => {
      if (p.status === 'CANCELLED') return;
      const taxable = Math.max(0, (p.subtotal || 0) - (p.totalDiscount || 0));
      const itc = (p.cgstAmount || 0) + (p.sgstAmount || 0) + (p.igstAmount || 0) + (p.cessAmount || 0);
      const itemText = `${p.notes || ''} ${(p.items || []).map((i) => i.itemName).join(' ')}`;
      const hk = classifyExpenseHead(itemText.trim() || 'purchase');
      autoHeads[hk].expense += taxable;
      autoHeads[hk].itc += itc;
    });

    // Add direct EXPENSE & Fixed Asset ledger debits not captured by purchase bills (from Expense / Journal vouchers)
    const expDebitFromVouchers: Record<string, number> = {};
    const accountById = new Map<string, Account>((fyAppData.accounts || []).map((a) => [a.id, a]));
    (fyAppData.vouchers || []).forEach((v) => {
      if ((v as { isOptional?: boolean; isCancelled?: boolean }).isOptional || (v as { isCancelled?: boolean }).isCancelled) return;
      (v.entries || []).forEach((line) => {
        const acc = accountById.get(line.accountId);
        if (!acc) return;
        const effCat = getEffectiveAccountCategory(acc, groups);
        if (effCat !== 'EXPENSE') return;
        const net = (line.debit || 0) - (line.credit || 0);
        if (Math.abs(net) <= 0.001) return;
        const hk = classifyExpenseHead(`${acc.name} ${acc.subCategory || ''} ${acc.mainGroup || ''} ${v.narration || ''}`);
        if (hk === 'PURCHASES') return; // Purchase bills already counted above
        expDebitFromVouchers[hk] = (expDebitFromVouchers[hk] || 0) + net;
      });
    });

    Object.entries(expDebitFromVouchers).forEach(([hk, val]) => {
      if (autoHeads[hk]) {
        autoHeads[hk].expense += Math.max(0, val);
      }
    });

    const totalAutoEligibleItc = Object.values(autoHeads).reduce((s, h) => s + h.itc, 0);
    const table14Rows = headDefs.map((hd) => {
      const base = autoHeads[hd.key];
      const ov = gstr9cState.table14Overrides[hd.key] || {};
      const totalExpense = round2(ov.totalExpense !== undefined ? ov.totalExpense : base.expense);
      const eligibleItc = round2(ov.eligibleItc !== undefined ? ov.eligibleItc : base.itc);
      const autoClaimed =
        totalAutoEligibleItc > 0
          ? round2((base.itc / totalAutoEligibleItc) * t12E)
          : hd.key === 'PURCHASES'
          ? t12E
          : 0;
      const claimedItc = round2(ov.claimedItc !== undefined ? ov.claimedItc : autoClaimed);
      const diff = round2(claimedItc - eligibleItc);
      return { key: hd.key, label: hd.label, totalExpense, eligibleItc, claimedItc, diff };
    });

    const t14TotalExpense = round2(table14Rows.reduce((s, r) => s + r.totalExpense, 0));
    const t14TotalEligible = round2(table14Rows.reduce((s, r) => s + r.eligibleItc, 0));
    const t14TotalClaimed = round2(table14Rows.reduce((s, r) => s + r.claimedItc, 0));
    const t14UnreconciledItc = round2(t12E - t14TotalClaimed);

    // Part V - Additional Liability Summary (DRC-03)
    const excessItcReversalDrc03 = round2(Math.max(0, t12F));
    const totalRecommendedDrc03 = round2(
      t11AdditionalPayable + excessItcReversalDrc03 + Math.max(0, gstr9cState.extraLiabilityDrc03)
    );

    return {
      auditedPnlRevenue,
      t5A,
      t5P,
      t5Q,
      t5R,
      t7A,
      t7B,
      t7C,
      t7D,
      t7E,
      t7F,
      t7G,
      rateRows,
      t9PTotalTax,
      t9QPaidInGstr9,
      t9RUnreconciledTax,
      t11AdditionalPayable,
      inputCgstBooks,
      inputSgstBooks,
      inputIgstBooks,
      inputCessBooks,
      autoItc12A,
      t12A,
      t12B,
      t12C,
      t12D,
      t12E,
      t12F,
      table14Rows,
      t14TotalExpense,
      t14TotalEligible,
      t14TotalClaimed,
      t14UnreconciledItc,
      excessItcReversalDrc03,
      totalRecommendedDrc03,
    };
  }, [data, selectedFy, gstr9, gstr9cState]);

  const handleExportGstr9cCsv = () => {
    const csvRows: Array<Array<string | number>> = [
      ['FORM GSTR-9C RECONCILIATION STATEMENT', data.company.name || 'Taxpayer', `GSTIN: ${data.company.gstin || 'N/A'}`, `FY ${selectedFy}`],
      [],
      ['PART II - RECONCILIATION OF GROSS & TAXABLE TURNOVER (TABLE 5 & TABLE 7)', '', 'Amount (INR)', 'Notes / Reference'],
      ['5A', 'Turnover (including exports) as per Audited Financial Statements (P&L Revenue)', gstr9cCalc.t5A.toFixed(2), 'Auto-pulled from P&L'],
      ['5B (+)', 'Unbilled revenue at the beginning of Financial Year', gstr9cState.adj5B.toFixed(2), ''],
      ['5C (+)', 'Unadjusted advances at the end of Financial Year', gstr9cState.adj5C.toFixed(2), ''],
      ['5D (+)', 'Deemed Supply under Schedule I', gstr9cState.adj5D.toFixed(2), ''],
      ['5E (-)', 'Credit Notes issued after end of FY reflected in Annual Return', (-gstr9cState.adj5E).toFixed(2), ''],
      ['5F (+)', 'Trade Discounts accounted in Audited Financials not permissible in GST', gstr9cState.adj5F.toFixed(2), ''],
      ['5G (-)', 'Turnover Apr-Jun / Pre-GST adjustment', (-gstr9cState.adj5G).toFixed(2), ''],
      ['5H (-)', 'Unbilled revenue at the end of Financial Year', (-gstr9cState.adj5H).toFixed(2), ''],
      ['5I (-)', 'Unadjusted advances at the beginning of Financial Year', (-gstr9cState.adj5I).toFixed(2), ''],
      ['5J (+)', 'Credit notes in books not permissible under GST', gstr9cState.adj5J.toFixed(2), ''],
      ['5K (-)', 'Adjustments on account of supply by SEZ units to DTA', (-gstr9cState.adj5K).toFixed(2), ''],
      ['5L (-)', 'Turnover for the period under composition scheme', (-gstr9cState.adj5L).toFixed(2), ''],
      ['5M (+/-)', 'Adjustments in turnover under Sec 15 & Rules', gstr9cState.adj5M.toFixed(2), ''],
      ['5N (+/-)', 'Adjustments in turnover due to Foreign Exchange Fluctuations', gstr9cState.adj5N.toFixed(2), ''],
      ['5O (+/-)', 'Adjustments in turnover due to other reasons', gstr9cState.adj5O.toFixed(2), ''],
      ['5P', 'Annual turnover after adjustments (5A to 5O)', gstr9cCalc.t5P.toFixed(2), ''],
      ['5Q', 'Turnover as declared in Annual Return (GSTR-9 Table 5N)', gstr9cCalc.t5Q.toFixed(2), 'Linked to GSTR-9'],
      ['5R', 'Unreconciled Turnover (5Q - 5P)', gstr9cCalc.t5R.toFixed(2), gstr9cState.reason5R || (Math.abs(gstr9cCalc.t5R) < 1 ? 'Reconciled' : 'Variance Detected')],
      [],
      ['7A', 'Annual turnover after adjustments (from 5P)', gstr9cCalc.t7A.toFixed(2), ''],
      ['7B (-)', 'Value of Exempted, Nil Rated, Non-GST supplies, No-Supply turnover', gstr9cCalc.t7B.toFixed(2), ''],
      ['7C (-)', 'Zero rated supplies without payment of tax', gstr9cCalc.t7C.toFixed(2), ''],
      ['7D (-)', 'Supplies on which tax is payable by recipient under RCM', gstr9cCalc.t7D.toFixed(2), ''],
      ['7E', 'Taxable turnover as per adjustments above (7A - 7B - 7C - 7D)', gstr9cCalc.t7E.toFixed(2), ''],
      ['7F', 'Taxable turnover as per liability declared in Annual Return (GSTR-9 Table 4N)', gstr9cCalc.t7F.toFixed(2), 'Linked to GSTR-9'],
      ['7G', 'Unreconciled Taxable Turnover (7F - 7E)', gstr9cCalc.t7G.toFixed(2), gstr9cState.reason7G || (Math.abs(gstr9cCalc.t7G) < 1 ? 'Reconciled' : 'Variance Detected')],
      [],
      ['PART III - RECONCILIATION OF TAX PAID (TABLE 9 & TABLE 11)', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax Payable'],
      ...gstr9cCalc.rateRows.map((r) => [r.label, r.taxable.toFixed(2), r.cgst.toFixed(2), r.sgst.toFixed(2), r.igst.toFixed(2), r.total.toFixed(2)]),
      ['9P', 'Total Tax Payable as per Audited Books', '', '', '', gstr9cCalc.t9PTotalTax.toFixed(2)],
      ['9Q', 'Total Tax Paid as declared in Annual Return (GSTR-9 Table 9)', '', '', '', gstr9cCalc.t9QPaidInGstr9.toFixed(2)],
      ['9R', 'Unreconciled Payment of Tax (9P - 9Q)', '', '', '', gstr9cCalc.t9RUnreconciledTax.toFixed(2)],
      ['Table 11', 'Additional Tax Liability Payable via DRC-03', '', '', '', gstr9cCalc.t11AdditionalPayable.toFixed(2)],
      [],
      ['PART IV - RECONCILIATION OF INPUT TAX CREDIT (TABLE 12)', '', 'Amount (INR)', 'Notes'],
      ['12A', 'ITC availed as per Audited Financial Statements (Input CGST+SGST+IGST)', gstr9cCalc.t12A.toFixed(2), `CGST ${gstr9cCalc.inputCgstBooks.toFixed(2)} | SGST ${gstr9cCalc.inputSgstBooks.toFixed(2)} | IGST ${gstr9cCalc.inputIgstBooks.toFixed(2)}`],
      ['12B (+)', 'ITC booked in earlier Financial Years claimed in current FY', gstr9cCalc.t12B.toFixed(2), ''],
      ['12C (-)', 'ITC booked in current FY to be claimed in subsequent FYs', gstr9cCalc.t12C.toFixed(2), ''],
      ['12D', 'ITC availed as per Audited Financials (12A + 12B - 12C)', gstr9cCalc.t12D.toFixed(2), ''],
      ['12E', 'ITC claimed in Annual Return (GSTR-9 Table 7J)', gstr9cCalc.t12E.toFixed(2), 'Linked to GSTR-9'],
      ['12F', 'Unreconciled ITC (12E - 12D)', gstr9cCalc.t12F.toFixed(2), gstr9cState.reason12F || ''],
      [],
      ['PART IV - TABLE 14 EXPENSE-HEAD ITC RECONCILIATION', 'Total Expense (Books)', 'Eligible ITC (Books)', 'ITC Claimed (GSTR-9)', 'Difference'],
      ...gstr9cCalc.table14Rows.map((r) => [r.label, r.totalExpense.toFixed(2), r.eligibleItc.toFixed(2), r.claimedItc.toFixed(2), r.diff.toFixed(2)]),
      ['Total Table 14', gstr9cCalc.t14TotalExpense.toFixed(2), gstr9cCalc.t14TotalEligible.toFixed(2), gstr9cCalc.t14TotalClaimed.toFixed(2), gstr9cCalc.t14UnreconciledItc.toFixed(2)],
      [],
      ['PART V - ADDITIONAL LIABILITY PAYABLE VIA FORM GST DRC-03', '', 'Amount (INR)', 'Certification'],
      ['1', 'Additional Tax Payable under Table 11 (9P - 9Q)', gstr9cCalc.t11AdditionalPayable.toFixed(2), ''],
      ['2', 'Excess ITC Claimed Reversal under Table 12F', gstr9cCalc.excessItcReversalDrc03.toFixed(2), ''],
      ['3', 'Other Liability / Interest / Late Fee via DRC-03', Math.max(0, gstr9cState.extraLiabilityDrc03).toFixed(2), ''],
      ['TOTAL', 'Net Additional Liability Payable via FORM DRC-03', gstr9cCalc.totalRecommendedDrc03.toFixed(2), `${gstr9cState.certType} | ${gstr9cState.auditorName || 'Authorized Signatory'}`],
    ];
    const csv = '\uFEFF' + csvRows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GSTR9C_Reconciliation_${(data.company.gstin || 'GSTIN').toUpperCase()}_FY_${selectedFy}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handlePrintGstr9c = () => {
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Form GSTR-9C Reconciliation Statement - FY ${selectedFy}</title>
          <style>
            body { font-family: Arial, sans-serif; color: #0f172a; margin: 20px; font-size: 11px; }
            .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; }
            h1 { margin: 0; font-size: 16px; }
            h2 { font-size: 12px; margin: 14px 0 6px; background: #eef2ff; padding: 6px 10px; border: 1px solid #c7d2fe; color: #1e1b4b; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
            th, td { border: 1px solid #cbd5e1; padding: 5px 8px; text-align: left; }
            th { background: #f8fafc; font-weight: bold; }
            .r { text-align: right; font-variant-numeric: tabular-nums; }
            .tot { font-weight: bold; background: #f0fdf4; }
            .warn { font-weight: bold; background: #fef3c7; }
          </style>
        </head>
        <body>
          <div class="hdr">
            <div>
              <h1>FORM GSTR-9C — RECONCILIATION STATEMENT (${gstr9cState.certType === 'SELF_CERTIFIED' ? 'SELF-CERTIFIED' : 'CA / CMA AUDITED'})</h1>
              <div>${data.company.name || 'Registered Taxpayer'} · GSTIN: ${data.company.gstin || 'N/A'}</div>
            </div>
            <div style="text-align:right">
              <div><strong>Financial Year:</strong> FY ${selectedFy}</div>
              <div>Generated: ${new Date().toLocaleDateString('en-IN')}</div>
            </div>
          </div>

          <h2>Part II: Reconciliation of Gross & Taxable Turnover (Table 5 & Table 7)</h2>
          <table>
            <tbody>
              <tr><td>5A</td><td>Turnover as per Audited Financial Statements (P&amp;L)</td><td class="r">${formatCurrency(gstr9cCalc.t5A, currency)}</td></tr>
              <tr><td>5B–5O</td><td>Net Turnover Adjustments (Unbilled, Advances, Cr. Notes, Discounts, Forex)</td><td class="r">${formatCurrency(gstr9cCalc.t5P - gstr9cCalc.t5A, currency)}</td></tr>
              <tr class="tot"><td>5P</td><td>Annual Turnover after Adjustments</td><td class="r">${formatCurrency(gstr9cCalc.t5P, currency)}</td></tr>
              <tr><td>5Q</td><td>Turnover as declared in Annual Return (GSTR-9 Table 5N)</td><td class="r">${formatCurrency(gstr9cCalc.t5Q, currency)}</td></tr>
              <tr class="${Math.abs(gstr9cCalc.t5R) < 1 ? 'tot' : 'warn'}"><td>5R</td><td>Unreconciled Turnover (5Q - 5P)</td><td class="r">${formatCurrency(gstr9cCalc.t5R, currency)}</td></tr>
              <tr><td>7E</td><td>Taxable Turnover as per Audited Adjustments (7A - 7B - 7C - 7D)</td><td class="r">${formatCurrency(gstr9cCalc.t7E, currency)}</td></tr>
              <tr><td>7F</td><td>Taxable Turnover as per GSTR-9 (Table 4N)</td><td class="r">${formatCurrency(gstr9cCalc.t7F, currency)}</td></tr>
              <tr class="${Math.abs(gstr9cCalc.t7G) < 1 ? 'tot' : 'warn'}"><td>7G</td><td>Unreconciled Taxable Turnover (7F - 7E)</td><td class="r">${formatCurrency(gstr9cCalc.t7G, currency)}</td></tr>
            </tbody>
          </table>

          <h2>Part III: Reconciliation of Tax Paid (Table 9 & Table 11)</h2>
          <table>
            <thead><tr><th>Tax Rate / Head</th><th class="r">Taxable Value</th><th class="r">CGST</th><th class="r">SGST</th><th class="r">IGST</th><th class="r">Total Tax</th></tr></thead>
            <tbody>
              ${gstr9cCalc.rateRows.map((r) => `<tr><td>${r.label}</td><td class="r">${formatCurrency(r.taxable, currency)}</td><td class="r">${formatCurrency(r.cgst, currency)}</td><td class="r">${formatCurrency(r.sgst, currency)}</td><td class="r">${formatCurrency(r.igst, currency)}</td><td class="r">${formatCurrency(r.total, currency)}</td></tr>`).join('')}
              <tr class="tot"><td colspan="5">9P. Total Amount Payable as per Audited Books</td><td class="r">${formatCurrency(gstr9cCalc.t9PTotalTax, currency)}</td></tr>
              <tr><td colspan="5">9Q. Total Tax Paid as declared in GSTR-9 (Table 9)</td><td class="r">${formatCurrency(gstr9cCalc.t9QPaidInGstr9, currency)}</td></tr>
              <tr class="${Math.abs(gstr9cCalc.t9RUnreconciledTax) < 1 ? 'tot' : 'warn'}"><td colspan="5">9R / Table 11. Unreconciled Tax / Additional Liability Payable (DRC-03)</td><td class="r">${formatCurrency(gstr9cCalc.t9RUnreconciledTax, currency)}</td></tr>
            </tbody>
          </table>

          <h2>Part IV: Reconciliation of ITC (Table 12 & Table 14)</h2>
          <table>
            <tbody>
              <tr><td>12A</td><td>ITC Availed as per Audited Financial Statements</td><td class="r">${formatCurrency(gstr9cCalc.t12A, currency)}</td></tr>
              <tr><td>12B / 12C</td><td>Net Timing Adjustments (+Prior FY: ${formatCurrency(gstr9cCalc.t12B, currency)} | -Next FY: ${formatCurrency(gstr9cCalc.t12C, currency)})</td><td class="r">${formatCurrency(gstr9cCalc.t12B - gstr9cCalc.t12C, currency)}</td></tr>
              <tr class="tot"><td>12D</td><td>ITC Availed as per Audited Financials (12A + 12B - 12C)</td><td class="r">${formatCurrency(gstr9cCalc.t12D, currency)}</td></tr>
              <tr><td>12E</td><td>ITC Claimed in GSTR-9 (Table 7J)</td><td class="r">${formatCurrency(gstr9cCalc.t12E, currency)}</td></tr>
              <tr class="${Math.abs(gstr9cCalc.t12F) < 1 ? 'tot' : 'warn'}"><td>12F</td><td>Unreconciled ITC (12E - 12D)</td><td class="r">${formatCurrency(gstr9cCalc.t12F, currency)}</td></tr>
            </tbody>
          </table>
          <table>
            <thead><tr><th>Table 14 Expense Head</th><th class="r">Total Expense</th><th class="r">Eligible ITC</th><th class="r">ITC Claimed (GSTR-9)</th><th class="r">Diff</th></tr></thead>
            <tbody>
              ${gstr9cCalc.table14Rows.map((r) => `<tr><td>${r.label}</td><td class="r">${formatCurrency(r.totalExpense, currency)}</td><td class="r">${formatCurrency(r.eligibleItc, currency)}</td><td class="r">${formatCurrency(r.claimedItc, currency)}</td><td class="r">${formatCurrency(r.diff, currency)}</td></tr>`).join('')}
            </tbody>
          </table>

          <h2>Part V: Additional Liability Recommended (FORM GST DRC-03)</h2>
          <table>
            <tbody>
              <tr><td>Additional Tax Liability (Table 11)</td><td class="r">${formatCurrency(gstr9cCalc.t11AdditionalPayable, currency)}</td></tr>
              <tr><td>Excess ITC Reversal (Table 12F)</td><td class="r">${formatCurrency(gstr9cCalc.excessItcReversalDrc03, currency)}</td></tr>
              <tr><td>Other Interest / Late Fee Payable</td><td class="r">${formatCurrency(Math.max(0, gstr9cState.extraLiabilityDrc03), currency)}</td></tr>
              <tr class="warn"><td><strong>Total Recommended DRC-03 Cash/Credit Discharge</strong></td><td class="r"><strong>${formatCurrency(gstr9cCalc.totalRecommendedDrc03, currency)}</strong></td></tr>
            </tbody>
          </table>
          <p><strong>Signatory / Verifier:</strong> ${gstr9cState.auditorName || (data.company.name || 'Authorized Signatory')} ${gstr9cState.membershipNo ? `(${gstr9cState.membershipNo})` : ''} · ${gstr9cState.partVRemarks || 'Certified that figures match Audited Books & GSTR-9.'}</p>
        </body>
      </html>
    `;
    printHtmlDocument(html, {
      title: `GSTR-9C Reconciliation Statement FY ${selectedFy}`,
      filename: `GSTR9C_Reconciliation_FY_${selectedFy}`,
    });
  };

  const handleSaveAdjustments = () => {
    if (!onUpdateGstPortalData) return;
    onUpdateGstPortalData((prev) => ({
      ...prev,
      gstr9Adjustments: {
        ...(prev.gstr9Adjustments || {}),
        [selectedFy]: { ...formAdj, fyLabel: selectedFy },
      },
    }));
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const handleExportGstr9Json = () => {
    const payload = {
      gstin: (data.company.gstin || 'URP').toUpperCase(),
      fp: `03${2000 + parseInt(selectedFy.split('-')[1] || '27', 10)}`,
      fy: selectedFy,
      version: 'GSTR9_v1.0',
      table4: gstr9.table4,
      table5: gstr9.table5,
      table6: gstr9.table6,
      table7: gstr9.table7,
      table8: gstr9.table8,
      table9: gstr9.table9,
      table10_to_14: gstr9.table10to14,
      table17_hsn_out: gstr9.hsnOutward,
      table18_hsn_in: gstr9.hsnInward,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GSTR9_Annual_Return_${payload.gstin}_FY_${selectedFy}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportGstr9Excel = () => {
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      ['FORM GSTR-9 ANNUAL RETURN WORKING SHEET', data.company.name || 'Company', `GSTIN: ${data.company.gstin || 'N/A'}`, `FY ${selectedFy}`],
      [],
      ['Section / Table', 'Description', 'Taxable Value / Base', 'Total Tax / ITC'],
      ['Table 4A', 'Supplies made to Unregistered Persons (B2C)', gstr9.table4.b2cTaxable, gstr9.table4.b2cIgst + gstr9.table4.b2cCgst + gstr9.table4.b2cSgst],
      ['Table 4B', 'Supplies made to Registered Persons (B2B)', gstr9.table4.b2bTaxable, gstr9.table4.b2bIgst + gstr9.table4.b2bCgst + gstr9.table4.b2bSgst],
      ['Table 4C-4E', 'Zero Rated / Exports / SEZ', gstr9.table4.exportZeroTaxable, gstr9.table4.exportZeroIgst],
      ['Table 4I-4J', 'Net Credit / Debit Notes (+/-)', gstr9.table4.creditDebitNoteNetTaxable, gstr9.table4.creditDebitNoteNetTax],
      ['Table 4N', 'Total Taxable Supplies on which Tax Payable', gstr9.table4.totalTaxableSuppliesOnWhichTaxPayable, gstr9.table4.totalTaxPayable],
      ['Table 5', 'Nil Rated / Exempted / Non-GST Supplies', gstr9.table5.nilRatedExemptNonGst, 0],
      ['Table 5N', 'Total Turnover (Including Advances & Exempt)', gstr9.table5.totalTurnoverIncludingExempt, gstr9.table4.totalTaxPayable],
      [],
      ['Table 6A', 'Total ITC Availed through FORM GSTR-3B', 0, gstr9.table6.itcAsPer3bTotal],
      ['Table 6B', 'Inward Supplies ITC in Books (IGST+CGST+SGST)', 0, gstr9.table6.subtotal6O],
      ['Table 7', 'Total ITC Reversed (Rule 37 / Rule 42-43 / Sec 17(5))', 0, gstr9.table7.totalReversed],
      ['Table 7J', 'Net ITC Available for Utilisation', 0, gstr9.table7.netItcAvailableForUtilisation],
      ['Table 8A', 'ITC as per GSTR-2A / GSTR-2B Portal', 0, gstr9.table8.itcAsPer2BOr2A],
      ['Table 8D', 'Difference (8A - 8B - 8C) [+Lapsed / -Excess Claimed]', 0, gstr9.table8.difference8D],
      [],
      ['Table 9', 'Total Tax Paid through ITC Ledger', 0, gstr9.table9.paidThroughItc],
      ['Table 9', 'Total Tax Paid in Cash', 0, gstr9.table9.paidThroughCash],
      ['Table 9', 'Balance Tax Payable (DRC-03 Liability)', 0, gstr9.table9.balancePayableDRC03],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'GSTR9_Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gstr9.hsnOutward), 'Table17_HSN_Outward');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(gstr9.hsnInward), 'Table18_HSN_Inward');
    XLSX.writeFile(wb, `GSTR9_Annual_FY_${selectedFy}.xlsx`);
  };

  const handlePrintGstr9 = () => {
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Form GSTR-9 Annual Return - FY ${selectedFy}</title>
          <style>
            body { font-family: Arial, sans-serif; color: #0f172a; margin: 20px; font-size: 12px; }
            .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; }
            h1 { margin: 0; font-size: 18px; }
            h2 { font-size: 13px; margin: 16px 0 6px; background: #f1f5f9; padding: 6px 10px; border: 1px solid #cbd5e1; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
            th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
            th { background: #f8fafc; font-weight: bold; }
            .r { text-align: right; font-variant-numeric: tabular-nums; }
            .tot { font-weight: bold; background: #fef3c7; }
          </style>
        </head>
        <body>
          <div class="hdr">
            <div>
              <h1>FORM GSTR-9 — ANNUAL GST RETURN SUMMARY</h1>
              <div>${data.company.name || 'Registered Taxpayer'} · GSTIN: ${data.company.gstin || 'N/A'}</div>
            </div>
            <div style="text-align:right">
              <div><strong>Financial Year:</strong> FY ${selectedFy}</div>
              <div>Generated: ${new Date().toLocaleDateString('en-IN')}</div>
            </div>
          </div>

          <h2>Part II: Outward & Inward Supplies Declared During FY ${selectedFy} (Table 4 & 5)</h2>
          <table>
            <thead><tr><th>Table</th><th>Nature of Supply</th><th class="r">Taxable Value</th><th class="r">IGST</th><th class="r">CGST</th><th class="r">SGST</th></tr></thead>
            <tbody>
              <tr><td>4A</td><td>Supplies to Unregistered (B2C)</td><td class="r">${formatCurrency(gstr9.table4.b2cTaxable, currency)}</td><td class="r">${formatCurrency(gstr9.table4.b2cIgst, currency)}</td><td class="r">${formatCurrency(gstr9.table4.b2cCgst, currency)}</td><td class="r">${formatCurrency(gstr9.table4.b2cSgst, currency)}</td></tr>
              <tr><td>4B</td><td>Supplies to Registered (B2B)</td><td class="r">${formatCurrency(gstr9.table4.b2bTaxable, currency)}</td><td class="r">${formatCurrency(gstr9.table4.b2bIgst, currency)}</td><td class="r">${formatCurrency(gstr9.table4.b2bCgst, currency)}</td><td class="r">${formatCurrency(gstr9.table4.b2bSgst, currency)}</td></tr>
              <tr><td>4C-4E</td><td>Zero Rated / Exports</td><td class="r">${formatCurrency(gstr9.table4.exportZeroTaxable, currency)}</td><td class="r">${formatCurrency(gstr9.table4.exportZeroIgst, currency)}</td><td class="r">-</td><td class="r">-</td></tr>
              <tr><td>4I-4J</td><td>Net Debit / Credit Notes</td><td class="r">${formatCurrency(gstr9.table4.creditDebitNoteNetTaxable, currency)}</td><td class="r" colspan="3">${formatCurrency(gstr9.table4.creditDebitNoteNetTax, currency)}</td></tr>
              <tr class="tot"><td>4N / 5N</td><td>Total Turnover (Taxable + Exempt ${formatCurrency(gstr9.table5.nilRatedExemptNonGst, currency)})</td><td class="r">${formatCurrency(gstr9.table5.totalTurnoverIncludingExempt, currency)}</td><td class="r" colspan="3">Total Output Tax: ${formatCurrency(gstr9.table4.totalTaxPayable, currency)}</td></tr>
            </tbody>
          </table>

          <h2>Part III: Details of ITC Availed, Reversed & Reconciled (Table 6, 7 & 8)</h2>
          <table>
            <tbody>
              <tr><td>6A</td><td>Total ITC Availed via GSTR-3B</td><td class="r">${formatCurrency(gstr9.table6.itcAsPer3bTotal, currency)}</td></tr>
              <tr><td>6B / 6O</td><td>Books Input Tax Credit (IGST: ${formatCurrency(gstr9.table6.itcInputsIgst, currency)} · CGST: ${formatCurrency(gstr9.table6.itcInputsCgst, currency)} · SGST: ${formatCurrency(gstr9.table6.itcInputsSgst, currency)})</td><td class="r">${formatCurrency(gstr9.table6.subtotal6O, currency)}</td></tr>
              <tr><td>7H</td><td>Less: ITC Reversed (Rule 37 / Rule 42-43 / Sec 17(5))</td><td class="r">${formatCurrency(gstr9.table7.totalReversed, currency)}</td></tr>
              <tr class="tot"><td>7J</td><td>Net ITC Available for Utilisation</td><td class="r">${formatCurrency(gstr9.table7.netItcAvailableForUtilisation, currency)}</td></tr>
              <tr><td>8A</td><td>ITC Auto-Populated as per GSTR-2A / GSTR-2B</td><td class="r">${formatCurrency(gstr9.table8.itcAsPer2BOr2A, currency)}</td></tr>
              <tr class="tot"><td>8D</td><td>Difference (8A - 8B - 8C)</td><td class="r">${formatCurrency(gstr9.table8.difference8D, currency)}</td></tr>
            </tbody>
          </table>

          <h2>Part IV: Details of Tax Paid as Declared in Returns (Table 9)</h2>
          <table>
            <tbody>
              <tr><td>Tax Payable (Total FY Output)</td><td class="r">${formatCurrency(gstr9.table9.totalTaxPayable, currency)}</td></tr>
              <tr><td>Paid Through ITC Ledger</td><td class="r">${formatCurrency(gstr9.table9.paidThroughItc, currency)}</td></tr>
              <tr><td>Paid in Cash</td><td class="r">${formatCurrency(gstr9.table9.paidThroughCash, currency)}</td></tr>
              <tr class="tot"><td>Additional Liability / DRC-03 Balance Payable</td><td class="r">${formatCurrency(gstr9.table9.balancePayableDRC03, currency)}</td></tr>
            </tbody>
          </table>

          ${formAdj.auditorRemarks ? `<p><strong>CA / Auditor Remarks:</strong> ${formAdj.auditorRemarks}</p>` : ''}
        </body>
      </html>
    `;
    printHtmlDocument(html, {
      title: `GSTR-9 Annual Return FY ${selectedFy}`,
      filename: `GSTR9_Annual_FY_${selectedFy}`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-indigo-500 font-semibold">
            {isHindi ? 'वार्षिक जीएसटी रिटर्न' : 'Annual GST Return'} · Form GSTR-9
          </div>
          <h2 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2.5">
            <FileCheck2 className="w-6 h-6 text-indigo-500 shrink-0" />
            <span>
              {isHindi
                ? `GSTR-9 वार्षिक रिटर्न तैयारी एवं फाइलिंग (FY ${selectedFy})`
                : `GSTR-9 Annual Return Filing & Preparation (FY ${selectedFy})`}
            </span>
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            {isHindi
              ? 'बिक्री रजिस्टर, परचेज ITC, GSTR-2A/2B, GSTR-3B, HSN (Table 17/18) और DRC-03 अंतर का पूर्ण ऑटो-संकलन।'
              : 'Auto-populated annual tables from Sales Register, Purchase Register, Portal 2A/2B, GSTR-3B, and HSN Summary.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={selectedFy}
            onChange={(e) => setSelectedFy(e.target.value)}
            className="hv-input border text-amber-500 font-mono font-bold text-xs rounded-xl px-3 py-2.5 cursor-pointer outline-none"
          >
            {availableFys.map((fy) => (
              <option key={fy} value={fy}>
                FY {fy}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportGstr9Json}
            className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{isHindi ? 'GSTR-9 JSON' : 'Export GSTR-9 JSON'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportGstr9Excel}
            className="px-3.5 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            <span>{isHindi ? 'Excel' : 'Export Excel'}</span>
          </button>

          <button
            type="button"
            onClick={activeSubTab === 'GSTR9C' ? handlePrintGstr9c : handlePrintGstr9}
            className="px-3.5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>{activeSubTab === 'GSTR9C' ? (isHindi ? 'GSTR-9C प्रिंट' : 'Print GSTR-9C') : (isHindi ? 'प्रिंट / PDF' : 'Print GSTR-9 PDF')}</span>
          </button>
        </div>
      </div>

      {/* Sub-Tab Switcher: GSTR-9 Annual Return vs GSTR-9C Reconciliation Statement */}
      <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveSubTab('GSTR9')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
              activeSubTab === 'GSTR9'
                ? 'bg-indigo-600 text-white hv-keep-white shadow'
                : 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <FileCheck2 className="w-4 h-4" />
            <span>{isHindi ? `GSTR-9 वार्षिक रिटर्न (FY ${selectedFy})` : `GSTR-9 Annual Return (FY ${selectedFy})`}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('GSTR9C')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
              activeSubTab === 'GSTR9C'
                ? 'bg-emerald-600 text-white hv-keep-white shadow'
                : 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Scale className="w-4 h-4" />
            <span>{isHindi ? 'GSTR-9C मिलान विवरण (Auditor / Self-Certified)' : 'GSTR-9C Reconciliation Statement'}</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                Math.abs(gstr9cCalc.t5R) < 1 && Math.abs(gstr9cCalc.t7G) < 1 && Math.abs(gstr9cCalc.t9RUnreconciledTax) < 1 && Math.abs(gstr9cCalc.t12F) < 1
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : 'bg-amber-500/25 text-amber-200'
              }`}
            >
              {gstr9cCalc.totalRecommendedDrc03 > 0.5
                ? `DRC-03: ${formatCurrency(gstr9cCalc.totalRecommendedDrc03, currency)}`
                : 'Reconciled'}
            </span>
          </button>
        </div>

        {activeSubTab === 'GSTR9C' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportGstr9cCsv}
              className="px-3 py-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              <span>Export GSTR-9C CSV</span>
            </button>
            <button
              type="button"
              onClick={handleSave9cWorking}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saved9cNotice ? 'Saved!' : 'Save 9C Working'}</span>
            </button>
            <button
              type="button"
              onClick={handleReset9cWorking}
              className="px-2.5 py-1.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)] text-xs font-semibold rounded-xl flex items-center gap-1 cursor-pointer"
              title="Reset manual GSTR-9C overrides to auto-pulled book figures"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Auto</span>
            </button>
          </div>
        )}
      </div>

      {activeSubTab === 'GSTR9C' ? (
        <div className="space-y-5">
          {/* GSTR-9C KPI Header Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-xs text-[var(--text-muted)]">Table 5R. Unreconciled Turnover</div>
              <div className={`text-base sm:text-lg font-bold font-mono tabular-nums mt-0.5 ${Math.abs(gstr9cCalc.t5R) < 1 ? 'text-emerald-500' : 'text-amber-500'}`}>
                {formatCurrency(gstr9cCalc.t5R, currency)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Books 5P: <span className="font-mono font-semibold text-[var(--text-primary)]">{formatCurrency(gstr9cCalc.t5P, currency)}</span>
              </div>
            </div>

            <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-xs text-[var(--text-muted)]">Table 7G. Unreconciled Taxable</div>
              <div className={`text-base sm:text-lg font-bold font-mono tabular-nums mt-0.5 ${Math.abs(gstr9cCalc.t7G) < 1 ? 'text-emerald-500' : 'text-amber-500'}`}>
                {formatCurrency(gstr9cCalc.t7G, currency)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                GSTR-9 7F: <span className="font-mono font-semibold text-[var(--text-primary)]">{formatCurrency(gstr9cCalc.t7F, currency)}</span>
              </div>
            </div>

            <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="text-xs text-[var(--text-muted)]">Table 12F. Unreconciled ITC</div>
              <div className={`text-base sm:text-lg font-bold font-mono tabular-nums mt-0.5 ${Math.abs(gstr9cCalc.t12F) < 1 ? 'text-emerald-500' : 'text-amber-500'}`}>
                {formatCurrency(gstr9cCalc.t12F, currency)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Books 12D vs 9 (12E): <span className="font-mono font-semibold">{formatCurrency(gstr9cCalc.t12D, currency)}</span>
              </div>
            </div>

            <div className={`border rounded-xl p-3 ${gstr9cCalc.totalRecommendedDrc03 > 0.5 ? 'hv-pill-amber' : 'hv-pill-emerald'}`}>
              <div className="text-xs font-semibold">Part V. Total DRC-03 Liability</div>
              <div className="text-base sm:text-lg font-bold font-mono tabular-nums mt-0.5">
                {formatCurrency(gstr9cCalc.totalRecommendedDrc03, currency)}
              </div>
              <div className="text-[11px] opacity-90 mt-0.5">
                {gstr9cCalc.totalRecommendedDrc03 > 0.5 ? 'Payable via FORM GST DRC-03' : 'Fully Reconciled (₹0.00 Due)'}
              </div>
            </div>
          </div>

          {/* PART II: RECONCILIATION OF GROSS & TAXABLE TURNOVER (TABLE 5 & TABLE 7) */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* Table 5 */}
            <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-[var(--border-primary)] flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Part II — Table 5: Reconciliation of Gross Turnover
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Audited P&amp;L Revenue (5A) adjusted for timing &amp; valuation differences vs GSTR-9 (5Q)
                  </p>
                </div>
                <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${Math.abs(gstr9cCalc.t5R) < 1 ? 'hv-pill-emerald' : 'hv-pill-amber'}`}>
                  {Math.abs(gstr9cCalc.t5R) < 1 ? '5R: Reconciled' : `5R Diff: ${formatCurrency(gstr9cCalc.t5R, currency)}`}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[var(--text-secondary)]">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-[var(--text-muted)] uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-2.5 w-16">Table</th>
                      <th className="p-2.5">Description</th>
                      <th className="p-2.5 text-right w-40">Amount ({currency})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    <tr className="bg-indigo-500/5">
                      <td className="p-2.5 font-mono font-bold text-indigo-500">5A</td>
                      <td className="p-2.5 font-semibold text-[var(--text-primary)]">
                        Turnover as per Audited Financial Statements (P&amp;L Revenue)
                        <div className="text-[10px] font-normal text-[var(--text-muted)]">
                          Auto-pulled P&amp;L Revenue: {formatCurrency(gstr9cCalc.auditedPnlRevenue, currency)}
                        </div>
                      </td>
                      <td className="p-2.5 text-right">
                        <input
                          type="number"
                          value={gstr9cState.override5A !== null ? gstr9cState.override5A : gstr9cCalc.auditedPnlRevenue}
                          onChange={(e) => {
                            const v = e.target.value;
                            updateGstr9cField('override5A', v === '' ? null : Number(v) || 0);
                          }}
                          className="w-36 hv-input border rounded-lg px-2 py-1 text-right font-mono font-bold"
                        />
                      </td>
                    </tr>
                    {(
                      [
                        { code: '5B', sign: '+', key: 'adj5B', label: 'Unbilled revenue at the beginning of FY' },
                        { code: '5C', sign: '+', key: 'adj5C', label: 'Unadjusted advances at the end of FY' },
                        { code: '5D', sign: '+', key: 'adj5D', label: 'Deemed Supply under Schedule I' },
                        { code: '5E', sign: '-', key: 'adj5E', label: 'Credit Notes issued after end of FY reflected in GSTR-9' },
                        { code: '5F', sign: '+', key: 'adj5F', label: 'Trade discounts in books not permissible under GST' },
                        { code: '5G', sign: '-', key: 'adj5G', label: 'Pre-GST / Apr-Jun transitional turnover' },
                        { code: '5H', sign: '-', key: 'adj5H', label: 'Unbilled revenue at the end of FY' },
                        { code: '5I', sign: '-', key: 'adj5I', label: 'Unadjusted advances at the beginning of FY' },
                        { code: '5J', sign: '+', key: 'adj5J', label: 'Credit notes in books not permissible under GST' },
                        { code: '5K', sign: '-', key: 'adj5K', label: 'Supply of goods by SEZ units to DTA units' },
                        { code: '5L', sign: '-', key: 'adj5L', label: 'Turnover under Composition Scheme' },
                        { code: '5M', sign: '+/-', key: 'adj5M', label: 'Adjustments under Sec 15 & Valuation Rules' },
                        { code: '5N', sign: '+/-', key: 'adj5N', label: 'Foreign exchange fluctuation adjustments' },
                        { code: '5O', sign: '+/-', key: 'adj5O', label: 'Other turnover adjustments' },
                      ] as const
                    ).map((row) => (
                      <tr key={row.code}>
                        <td className="p-2 font-mono font-bold text-[var(--text-muted)]">
                          {row.code} <span className="text-[10px]">({row.sign})</span>
                        </td>
                        <td className="p-2">{row.label}</td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            value={(gstr9cState[row.key] as number) || ''}
                            placeholder="0.00"
                            onChange={(e) => updateGstr9cField(row.key, Number(e.target.value) || 0)}
                            className="w-36 hv-input border rounded-lg px-2 py-1 text-right font-mono"
                          />
                        </td>
                      </tr>
                    ))}
                    <tr className="hv-elevated font-bold text-[var(--text-primary)]">
                      <td className="p-2.5 font-mono text-indigo-500">5P</td>
                      <td className="p-2.5">Annual Turnover after Adjustments (5A to 5O)</td>
                      <td className="p-2.5 text-right font-mono tabular-nums">{formatCurrency(gstr9cCalc.t5P, currency)}</td>
                    </tr>
                    <tr className="hv-elevated font-bold text-[var(--text-primary)]">
                      <td className="p-2.5 font-mono text-emerald-500">5Q</td>
                      <td className="p-2.5">Turnover declared in Annual Return (GSTR-9 Table 5N)</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-emerald-500">{formatCurrency(gstr9cCalc.t5Q, currency)}</td>
                    </tr>
                    <tr className={Math.abs(gstr9cCalc.t5R) < 1 ? 'hv-pill-emerald font-bold' : 'hv-pill-amber font-bold'}>
                      <td className="p-3 font-mono">5R</td>
                      <td className="p-3">Unreconciled Turnover (Table 5Q − Table 5P)</td>
                      <td className="p-3 text-right font-mono tabular-nums text-sm">{formatCurrency(gstr9cCalc.t5R, currency)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="p-3 border-t border-[var(--border-primary)]">
                <input
                  type="text"
                  value={gstr9cState.reason5R}
                  onChange={(e) => updateGstr9cField('reason5R', e.target.value)}
                  placeholder="Table 6: Reasons for unreconciled Gross Turnover difference (if any)..."
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* Table 7 */}
            <div className="space-y-5">
              <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-[var(--border-primary)] flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Part II — Table 7: Reconciliation of Taxable Turnover
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Adjusted Taxable Turnover (7E) vs GSTR-9 Taxable Turnover (7F)
                    </p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${Math.abs(gstr9cCalc.t7G) < 1 ? 'hv-pill-emerald' : 'hv-pill-amber'}`}>
                    {Math.abs(gstr9cCalc.t7G) < 1 ? '7G: Reconciled' : `7G Diff: ${formatCurrency(gstr9cCalc.t7G, currency)}`}
                  </span>
                </div>

                <table className="w-full text-left text-xs text-[var(--text-secondary)]">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-[var(--text-muted)] uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-2.5 w-16">Table</th>
                      <th className="p-2.5">Description</th>
                      <th className="p-2.5 text-right w-40">Amount ({currency})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    <tr>
                      <td className="p-2.5 font-mono font-bold text-indigo-500">7A</td>
                      <td className="p-2.5">Annual turnover after adjustments (from Table 5P)</td>
                      <td className="p-2.5 text-right font-mono font-bold text-[var(--text-primary)]">{formatCurrency(gstr9cCalc.t7A, currency)}</td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-mono font-bold text-[var(--text-muted)]">7B (-)</td>
                      <td className="p-2.5">Exempted, Nil Rated, Non-GST &amp; No-Supply Turnover</td>
                      <td className="p-2.5 text-right">
                        <input
                          type="number"
                          value={gstr9cState.override7B !== null ? gstr9cState.override7B : gstr9.table5.nilRatedExemptNonGst}
                          onChange={(e) => {
                            const v = e.target.value;
                            updateGstr9cField('override7B', v === '' ? null : Number(v) || 0);
                          }}
                          className="w-36 hv-input border rounded-lg px-2 py-1 text-right font-mono"
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-mono font-bold text-[var(--text-muted)]">7C (-)</td>
                      <td className="p-2.5">Zero-Rated Supplies without payment of tax (LUT / Bond)</td>
                      <td className="p-2.5 text-right">
                        <input
                          type="number"
                          value={gstr9cState.adj7C || ''}
                          placeholder="0.00"
                          onChange={(e) => updateGstr9cField('adj7C', Number(e.target.value) || 0)}
                          className="w-36 hv-input border rounded-lg px-2 py-1 text-right font-mono"
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-mono font-bold text-[var(--text-muted)]">7D (-)</td>
                      <td className="p-2.5">Outward supplies on which tax is payable by recipient under RCM</td>
                      <td className="p-2.5 text-right">
                        <input
                          type="number"
                          value={gstr9cState.adj7D || ''}
                          placeholder="0.00"
                          onChange={(e) => updateGstr9cField('adj7D', Number(e.target.value) || 0)}
                          className="w-36 hv-input border rounded-lg px-2 py-1 text-right font-mono"
                        />
                      </td>
                    </tr>
                    <tr className="hv-elevated font-bold text-[var(--text-primary)]">
                      <td className="p-2.5 font-mono text-indigo-500">7E</td>
                      <td className="p-2.5">Taxable Turnover as per Audited Adjustments (7A - 7B - 7C - 7D)</td>
                      <td className="p-2.5 text-right font-mono tabular-nums">{formatCurrency(gstr9cCalc.t7E, currency)}</td>
                    </tr>
                    <tr className="hv-elevated font-bold text-[var(--text-primary)]">
                      <td className="p-2.5 font-mono text-emerald-500">7F</td>
                      <td className="p-2.5">Taxable Turnover declared in GSTR-9 (Table 4N)</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-emerald-500">{formatCurrency(gstr9cCalc.t7F, currency)}</td>
                    </tr>
                    <tr className={Math.abs(gstr9cCalc.t7G) < 1 ? 'hv-pill-emerald font-bold' : 'hv-pill-amber font-bold'}>
                      <td className="p-3 font-mono">7G</td>
                      <td className="p-3">Unreconciled Taxable Turnover (Table 7F − Table 7E)</td>
                      <td className="p-3 text-right font-mono tabular-nums text-sm">{formatCurrency(gstr9cCalc.t7G, currency)}</td>
                    </tr>
                  </tbody>
                </table>
                <div className="p-3 border-t border-[var(--border-primary)]">
                  <input
                    type="text"
                    value={gstr9cState.reason7G}
                    onChange={(e) => updateGstr9cField('reason7G', e.target.value)}
                    placeholder="Table 8: Reasons for unreconciled Taxable Turnover difference (if any)..."
                    className="w-full hv-input border rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Part IV - Table 12 quick card */}
              <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-[var(--border-primary)] flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Part IV — Table 12: Reconciliation of Net ITC
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Input CGST ({formatCurrency(gstr9cCalc.inputCgstBooks, currency)}) + SGST ({formatCurrency(gstr9cCalc.inputSgstBooks, currency)}) + IGST ({formatCurrency(gstr9cCalc.inputIgstBooks, currency)})
                    </p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${Math.abs(gstr9cCalc.t12F) < 1 ? 'hv-pill-emerald' : 'hv-pill-amber'}`}>
                    {Math.abs(gstr9cCalc.t12F) < 1 ? '12F: Reconciled' : `12F Diff: ${formatCurrency(gstr9cCalc.t12F, currency)}`}
                  </span>
                </div>
                <table className="w-full text-left text-xs text-[var(--text-secondary)]">
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                    <tr>
                      <td className="p-2.5 font-mono font-bold text-indigo-500 w-16">12A</td>
                      <td className="p-2.5">ITC availed as per Audited Financial Statements (Input GST Ledgers)</td>
                      <td className="p-2.5 text-right w-40">
                        <input
                          type="number"
                          value={gstr9cState.override12A !== null ? gstr9cState.override12A : gstr9cCalc.autoItc12A}
                          onChange={(e) => {
                            const v = e.target.value;
                            updateGstr9cField('override12A', v === '' ? null : Number(v) || 0);
                          }}
                          className="w-36 hv-input border rounded-lg px-2 py-1 text-right font-mono font-bold"
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-mono font-bold text-[var(--text-muted)]">12B (+)</td>
                      <td className="p-2.5">ITC booked in earlier FYs claimed in current FY</td>
                      <td className="p-2.5 text-right">
                        <input
                          type="number"
                          value={gstr9cState.adj12B || ''}
                          placeholder="0.00"
                          onChange={(e) => updateGstr9cField('adj12B', Number(e.target.value) || 0)}
                          className="w-36 hv-input border rounded-lg px-2 py-1 text-right font-mono"
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-mono font-bold text-[var(--text-muted)]">12C (-)</td>
                      <td className="p-2.5">ITC booked in current FY to be claimed in subsequent FYs</td>
                      <td className="p-2.5 text-right">
                        <input
                          type="number"
                          value={gstr9cState.override12C !== null ? gstr9cState.override12C : gstr9.table8.previousFyItcClaimedNextFy}
                          onChange={(e) => {
                            const v = e.target.value;
                            updateGstr9cField('override12C', v === '' ? null : Number(v) || 0);
                          }}
                          className="w-36 hv-input border rounded-lg px-2 py-1 text-right font-mono"
                        />
                      </td>
                    </tr>
                    <tr className="hv-elevated font-bold text-[var(--text-primary)]">
                      <td className="p-2.5 font-mono text-indigo-500">12D</td>
                      <td className="p-2.5">ITC availed as per Audited Financials (12A + 12B - 12C)</td>
                      <td className="p-2.5 text-right font-mono tabular-nums">{formatCurrency(gstr9cCalc.t12D, currency)}</td>
                    </tr>
                    <tr className="hv-elevated font-bold text-[var(--text-primary)]">
                      <td className="p-2.5 font-mono text-emerald-500">12E</td>
                      <td className="p-2.5">ITC claimed in Annual Return (GSTR-9 Table 7J)</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-emerald-500">{formatCurrency(gstr9cCalc.t12E, currency)}</td>
                    </tr>
                    <tr className={Math.abs(gstr9cCalc.t12F) < 1 ? 'hv-pill-emerald font-bold' : 'hv-pill-amber font-bold'}>
                      <td className="p-3 font-mono">12F</td>
                      <td className="p-3">Unreconciled ITC (12E − 12D)</td>
                      <td className="p-3 text-right font-mono tabular-nums text-sm">{formatCurrency(gstr9cCalc.t12F, currency)}</td>
                    </tr>
                  </tbody>
                </table>
                <div className="p-3 border-t border-[var(--border-primary)]">
                  <input
                    type="text"
                    value={gstr9cState.reason12F}
                    onChange={(e) => updateGstr9cField('reason12F', e.target.value)}
                    placeholder="Table 13: Reasons for unreconciled ITC difference (if any)..."
                    className="w-full hv-input border rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* PART III: RECONCILIATION OF TAX PAID (TABLE 9 & TABLE 11) */}
          <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Part III — Table 9 &amp; Table 11: Rate-Wise Reconciliation of Tax Payable vs Tax Paid
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Auto-compiled by GST slab (5%, 12%, 18%, 28%, RCM &amp; Interest/Late Fee) vs GSTR-9 Tax Paid (Table 9)
                </p>
              </div>
              <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${Math.abs(gstr9cCalc.t9RUnreconciledTax) < 1 ? 'hv-pill-emerald' : 'hv-pill-amber'}`}>
                {Math.abs(gstr9cCalc.t9RUnreconciledTax) < 1 ? '9R: Tax Reconciled' : `Table 11 DRC-03 Liability: ${formatCurrency(gstr9cCalc.t11AdditionalPayable, currency)}`}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[var(--text-secondary)]">
                <thead className="bg-slate-50 dark:bg-slate-900 text-[var(--text-muted)] uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-2.5">Tax Rate / Description</th>
                    <th className="p-2.5 text-right">Taxable Value (Books)</th>
                    <th className="p-2.5 text-right">CGST</th>
                    <th className="p-2.5 text-right">SGST</th>
                    <th className="p-2.5 text-right">IGST</th>
                    <th className="p-2.5 text-right">Total Tax Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono tabular-nums">
                  {gstr9cCalc.rateRows.map((r) => {
                    const setSlabField = (field: 'taxable' | 'cgst' | 'sgst' | 'igst', rawVal: string) => {
                      const nextRates = { ...gstr9cState.override9Rates };
                      const prevRow = nextRates[r.key] || {};
                      if (rawVal === '') {
                        const { [field]: _omitted, ...rest } = prevRow;
                        nextRates[r.key] = rest;
                      } else {
                        nextRates[r.key] = { ...prevRow, [field]: Number(rawVal) || 0 };
                      }
                      updateGstr9cField('override9Rates', nextRates);
                    };
                    return (
                      <tr key={r.key}>
                        <td className="p-2.5 font-sans font-semibold text-[var(--text-primary)]">{r.label}</td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            value={gstr9cState.override9Rates[r.key]?.taxable !== undefined ? gstr9cState.override9Rates[r.key]?.taxable : r.taxable}
                            onChange={(e) => setSlabField('taxable', e.target.value)}
                            className="w-28 hv-input border rounded-lg px-2 py-1 text-right"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            value={gstr9cState.override9Rates[r.key]?.cgst !== undefined ? gstr9cState.override9Rates[r.key]?.cgst : r.cgst}
                            onChange={(e) => setSlabField('cgst', e.target.value)}
                            className="w-24 hv-input border rounded-lg px-2 py-1 text-right"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            value={gstr9cState.override9Rates[r.key]?.sgst !== undefined ? gstr9cState.override9Rates[r.key]?.sgst : r.sgst}
                            onChange={(e) => setSlabField('sgst', e.target.value)}
                            className="w-24 hv-input border rounded-lg px-2 py-1 text-right"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            value={gstr9cState.override9Rates[r.key]?.igst !== undefined ? gstr9cState.override9Rates[r.key]?.igst : r.igst}
                            onChange={(e) => setSlabField('igst', e.target.value)}
                            className="w-24 hv-input border rounded-lg px-2 py-1 text-right"
                          />
                        </td>
                        <td className="p-2.5 text-right font-bold text-[var(--text-primary)]">{formatCurrency(r.total, currency)}</td>
                      </tr>
                    );
                  })}
                  <tr className="hv-elevated font-bold text-[var(--text-primary)]">
                    <td colSpan={5} className="p-2.5 font-sans">9P. Total Amount Payable as per Audited Books</td>
                    <td className="p-2.5 text-right">{formatCurrency(gstr9cCalc.t9PTotalTax, currency)}</td>
                  </tr>
                  <tr className="hv-elevated font-bold text-emerald-500">
                    <td colSpan={5} className="p-2.5 font-sans">
                      9Q. Total Amount Paid as declared in GSTR-9 (ITC {formatCurrency(gstr9.table9.paidThroughItc, currency)} + Cash {formatCurrency(gstr9.table9.paidThroughCash, currency)} + Int/Late Fee {formatCurrency(gstr9.table9.lateFeeInterest, currency)})
                    </td>
                    <td className="p-2.5 text-right">{formatCurrency(gstr9cCalc.t9QPaidInGstr9, currency)}</td>
                  </tr>
                  <tr className={Math.abs(gstr9cCalc.t9RUnreconciledTax) < 1 ? 'hv-pill-emerald font-bold' : 'hv-pill-amber font-bold'}>
                    <td colSpan={5} className="p-3 font-sans">9R / Table 11. Unreconciled Payment of Tax (9P − 9Q) → Additional Liability Payable via DRC-03</td>
                    <td className="p-3 text-right text-sm">{formatCurrency(gstr9cCalc.t9RUnreconciledTax, currency)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="p-3 border-t border-[var(--border-primary)]">
              <input
                type="text"
                value={gstr9cState.reason9R}
                onChange={(e) => updateGstr9cField('reason9R', e.target.value)}
                placeholder="Table 10: Reasons for unreconciled payment of tax (RCM, rate mismatch, late fee, DRC-03 challan no)..."
                className="w-full hv-input border rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* PART IV: TABLE 14 EXPENSE-HEAD ITC RECONCILIATION */}
          <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Part IV — Table 14: Expense-Head-Wise ITC Reconciliation (Audited Books vs GSTR-9)
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Purchases, Freight, Capital Goods, Professional Fees &amp; Repairs — Total Expense, Eligible ITC vs ITC Claimed
                </p>
              </div>
              <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${Math.abs(gstr9cCalc.t14UnreconciledItc) < 1 ? 'hv-pill-emerald' : 'hv-pill-amber'}`}>
                14S Unreconciled: {formatCurrency(gstr9cCalc.t14UnreconciledItc, currency)}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[var(--text-secondary)]">
                <thead className="bg-slate-50 dark:bg-slate-900 text-[var(--text-muted)] uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-2.5">Expense Head (Description)</th>
                    <th className="p-2.5 text-right">Total Expense (Books)</th>
                    <th className="p-2.5 text-right">Amount of Eligible ITC</th>
                    <th className="p-2.5 text-right">ITC Claimed (GSTR-9)</th>
                    <th className="p-2.5 text-right">Diff (Claimed − Eligible)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono tabular-nums">
                  {gstr9cCalc.table14Rows.map((row) => {
                    const setHeadField = (field: 'totalExpense' | 'eligibleItc' | 'claimedItc', rawVal: string) => {
                      const nextHeads = { ...gstr9cState.table14Overrides };
                      const prevRow = nextHeads[row.key] || {};
                      if (rawVal === '') {
                        const { [field]: _omitted, ...rest } = prevRow;
                        nextHeads[row.key] = rest;
                      } else {
                        nextHeads[row.key] = { ...prevRow, [field]: Number(rawVal) || 0 };
                      }
                      updateGstr9cField('table14Overrides', nextHeads);
                    };
                    return (
                      <tr key={row.key}>
                        <td className="p-2.5 font-sans font-semibold text-[var(--text-primary)]">{row.label}</td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            value={gstr9cState.table14Overrides[row.key]?.totalExpense !== undefined ? gstr9cState.table14Overrides[row.key]?.totalExpense : row.totalExpense}
                            onChange={(e) => setHeadField('totalExpense', e.target.value)}
                            className="w-32 hv-input border rounded-lg px-2 py-1 text-right"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            value={gstr9cState.table14Overrides[row.key]?.eligibleItc !== undefined ? gstr9cState.table14Overrides[row.key]?.eligibleItc : row.eligibleItc}
                            onChange={(e) => setHeadField('eligibleItc', e.target.value)}
                            className="w-28 hv-input border rounded-lg px-2 py-1 text-right"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            value={gstr9cState.table14Overrides[row.key]?.claimedItc !== undefined ? gstr9cState.table14Overrides[row.key]?.claimedItc : row.claimedItc}
                            onChange={(e) => setHeadField('claimedItc', e.target.value)}
                            className="w-28 hv-input border rounded-lg px-2 py-1 text-right"
                          />
                        </td>
                        <td className={`p-2.5 text-right font-bold ${Math.abs(row.diff) < 1 ? 'text-emerald-500' : 'text-amber-500'}`}>
                          {formatCurrency(row.diff, currency)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="hv-elevated font-bold text-[var(--text-primary)]">
                    <td className="p-2.5 font-sans">14R. Total ITC Availed as per Expense Breakup</td>
                    <td className="p-2.5 text-right">{formatCurrency(gstr9cCalc.t14TotalExpense, currency)}</td>
                    <td className="p-2.5 text-right">{formatCurrency(gstr9cCalc.t14TotalEligible, currency)}</td>
                    <td className="p-2.5 text-right text-emerald-500">{formatCurrency(gstr9cCalc.t14TotalClaimed, currency)}</td>
                    <td className="p-2.5 text-right">{formatCurrency(round2(gstr9cCalc.t14TotalClaimed - gstr9cCalc.t14TotalEligible), currency)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* PART V: ADDITIONAL LIABILITY RECOMMENDATION (DRC-03) & SIGNATORY CERTIFICATION */}
          <div className="hv-surface border border-indigo-500/30 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-500" />
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Part V — Recommendation on Additional Liability Payable via FORM GST DRC-03
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Consolidated tax short-paid (Table 11), excess ITC reversals (Table 12F) &amp; self-certified / CA verification
                  </p>
                </div>
              </div>
              <div className={`px-3 py-1.5 rounded-xl font-mono font-bold text-xs border ${gstr9cCalc.totalRecommendedDrc03 > 0.5 ? 'hv-pill-amber' : 'hv-pill-emerald'}`}>
                Net DRC-03 Payable: {formatCurrency(gstr9cCalc.totalRecommendedDrc03, currency)}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <div className="flex justify-between p-2.5 hv-elevated border border-[var(--border-subtle)] rounded-xl">
                  <span>1. Additional Tax Liability Payable (Table 11: 9P − 9Q)</span>
                  <span className="font-mono font-bold">{formatCurrency(gstr9cCalc.t11AdditionalPayable, currency)}</span>
                </div>
                <div className="flex justify-between p-2.5 hv-elevated border border-[var(--border-subtle)] rounded-xl">
                  <span>2. Excess ITC Claimed Reversal (Table 12F: 12E − 12D)</span>
                  <span className="font-mono font-bold">{formatCurrency(gstr9cCalc.excessItcReversalDrc03, currency)}</span>
                </div>
                <div className="flex items-center justify-between p-2.5 hv-elevated border border-[var(--border-subtle)] rounded-xl gap-2">
                  <span>3. Any Other Liability / Interest / Late Fee via DRC-03</span>
                  <input
                    type="number"
                    value={gstr9cState.extraLiabilityDrc03 || ''}
                    placeholder="0.00"
                    onChange={(e) => updateGstr9cField('extraLiabilityDrc03', Number(e.target.value) || 0)}
                    className="w-32 hv-input border rounded-lg px-2 py-1 text-right font-mono font-bold"
                  />
                </div>
                <div className={`flex justify-between p-3 border rounded-xl font-bold ${gstr9cCalc.totalRecommendedDrc03 > 0.5 ? 'hv-pill-amber' : 'hv-pill-emerald'}`}>
                  <span>Total Additional Liability Payable via DRC-03</span>
                  <span className="font-mono text-sm">{formatCurrency(gstr9cCalc.totalRecommendedDrc03, currency)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-[var(--text-muted)] font-medium mb-1">Certification Mode (Notification 79/2020 &amp; Finance Act 2021)</label>
                  <select
                    value={gstr9cState.certType}
                    onChange={(e) => updateGstr9cField('certType', e.target.value as 'SELF_CERTIFIED' | 'AUDITOR_CA_CMA')}
                    className="w-full hv-input border rounded-xl px-3 py-2 font-semibold"
                  >
                    <option value="SELF_CERTIFIED">Self-Certified by Taxpayer / Authorized Signatory (Sec 44)</option>
                    <option value="AUDITOR_CA_CMA">Verified by Chartered Accountant / Cost Accountant</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">Signatory / Auditor Name</label>
                  <input
                    type="text"
                    value={gstr9cState.auditorName}
                    onChange={(e) => updateGstr9cField('auditorName', e.target.value)}
                    placeholder="e.g. CA / Director Name"
                    className="w-full hv-input border rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">Membership No. / PAN</label>
                  <input
                    type="text"
                    value={gstr9cState.membershipNo}
                    onChange={(e) => updateGstr9cField('membershipNo', e.target.value)}
                    placeholder="Optional for Self-Cert"
                    className="w-full hv-input border rounded-xl px-3 py-2 font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[var(--text-muted)] font-medium mb-1">Part V Observations / DRC-03 ARN Remarks</label>
                  <input
                    type="text"
                    value={gstr9cState.partVRemarks}
                    onChange={(e) => updateGstr9cField('partVRemarks', e.target.value)}
                    placeholder="e.g. Reconciled with Audited Balance Sheet; DRC-03 challan reference..."
                    className="w-full hv-input border rounded-xl px-3 py-2"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-xs text-[var(--text-muted)]">{isHindi ? 'वार्षिक कुल टर्नओवर (Table 5N)' : 'Annual Aggregate Turnover (5N)'}</div>
          <div className="text-base sm:text-lg font-bold text-[var(--text-primary)] font-mono tabular-nums mt-0.5">
            {formatCurrency(gstr9.table5.totalTurnoverIncludingExempt, currency)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            Output Tax: <span className="font-mono font-semibold text-rose-500">{formatCurrency(gstr9.table4.totalTaxPayable, currency)}</span>
          </div>
        </div>

        <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-xs text-[var(--text-muted)]">{isHindi ? 'शुद्ध पात्र ITC (Table 7J)' : 'Net Eligible ITC (Table 7J)'}</div>
          <div className="text-base sm:text-lg font-bold text-emerald-500 font-mono tabular-nums mt-0.5">
            {formatCurrency(gstr9.table7.netItcAvailableForUtilisation, currency)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            Reversed (Table 7): <span className="font-mono font-semibold text-amber-500">{formatCurrency(gstr9.table7.totalReversed, currency)}</span>
          </div>
        </div>

        <div className="hv-surface border border-slate-200 dark:border-slate-800 rounded-xl p-3">
          <div className="text-xs text-[var(--text-muted)]">{isHindi ? 'Table 8D मिलान (2A/2B बनाम 3B)' : 'Table 8D Variance (2A/2B vs 3B)'}</div>
          <div
            className={`text-base sm:text-lg font-bold font-mono tabular-nums mt-0.5 ${
              gstr9.table8.difference8D < -5 ? 'text-rose-500' : 'text-emerald-500'
            }`}
          >
            {formatCurrency(gstr9.table8.difference8D, currency)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {gstr9.table8.difference8D < -5
              ? isHindi ? 'चेतावनी: 3B में 2B से ज्यादा क्लेम!' : 'Alert: Excess ITC Claimed vs Portal'
              : isHindi ? 'पोर्टल 2A/2B सीमा के भीतर' : 'Within 2A/2B ceiling'}
          </div>
        </div>

        <div className="hv-pill-amber border rounded-xl p-3">
          <div className="text-xs font-semibold">
            {isHindi ? 'अतिरिक्त देयता / DRC-03 बकाया' : 'Differential Liability (DRC-03)'}
          </div>
          <div className="text-base sm:text-lg font-bold font-mono tabular-nums mt-0.5">
            {formatCurrency(gstr9.table9.balancePayableDRC03, currency)}
          </div>
          <div className="text-[11px] opacity-90 mt-0.5">
            Paid Cash + ITC: <span className="font-mono font-bold">{formatCurrency(gstr9.table9.paidThroughCash + gstr9.table9.paidThroughItc, currency)}</span>
          </div>
        </div>
      </div>

      {/* Part II: Table 4 & 5 Outward */}
      <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 overflow-hidden">
        <h3 className="text-sm font-bold text-[var(--text-primary)] p-4">
          Part II (Table 4 & Table 5): Outward & Zero-Rated Supplies Declared in FY {selectedFy}
        </h3>
        <div className="max-h-[calc(100vh-260px)] overflow-auto">
          <table className="w-full text-left text-xs text-[var(--text-secondary)]">
            <thead className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-900 text-[var(--text-muted)] uppercase text-[11px] border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3">Table</th>
                <th className="p-3">Nature of Supplies</th>
                <th className="p-3 text-right">Taxable Value</th>
                <th className="p-3 text-right">IGST</th>
                <th className="p-3 text-right">CGST</th>
                <th className="p-3 text-right">SGST</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono tabular-nums">
              <tr>
                <td className="p-3 text-indigo-500 font-bold">4A</td>
                <td className="p-3 font-sans">Supplies to Unregistered Persons (B2C)</td>
                <td className="p-3 text-right text-[var(--text-primary)]">{formatCurrency(gstr9.table4.b2cTaxable, currency)}</td>
                <td className="p-3 text-right">{formatCurrency(gstr9.table4.b2cIgst, currency)}</td>
                <td className="p-3 text-right">{formatCurrency(gstr9.table4.b2cCgst, currency)}</td>
                <td className="p-3 text-right">{formatCurrency(gstr9.table4.b2cSgst, currency)}</td>
              </tr>
              <tr>
                <td className="p-3 text-indigo-500 font-bold">4B</td>
                <td className="p-3 font-sans">Supplies to Registered Persons (B2B)</td>
                <td className="p-3 text-right text-[var(--text-primary)]">{formatCurrency(gstr9.table4.b2bTaxable, currency)}</td>
                <td className="p-3 text-right">{formatCurrency(gstr9.table4.b2bIgst, currency)}</td>
                <td className="p-3 text-right">{formatCurrency(gstr9.table4.b2bCgst, currency)}</td>
                <td className="p-3 text-right">{formatCurrency(gstr9.table4.b2bSgst, currency)}</td>
              </tr>
              <tr>
                <td className="p-3 text-indigo-500 font-bold">4C-4E</td>
                <td className="p-3 font-sans">Zero Rated / Exports / SEZ Supplies</td>
                <td className="p-3 text-right text-[var(--text-primary)]">{formatCurrency(gstr9.table4.exportZeroTaxable, currency)}</td>
                <td className="p-3 text-right">{formatCurrency(gstr9.table4.exportZeroIgst, currency)}</td>
                <td className="p-3 text-right">-</td>
                <td className="p-3 text-right">-</td>
              </tr>
              <tr>
                <td className="p-3 text-indigo-500 font-bold">4I-4J</td>
                <td className="p-3 font-sans">Net Credit / Debit Notes Issued</td>
                <td className="p-3 text-right text-[var(--text-primary)]">{formatCurrency(gstr9.table4.creditDebitNoteNetTaxable, currency)}</td>
                <td className="p-3 text-right" colSpan={3}>{formatCurrency(gstr9.table4.creditDebitNoteNetTax, currency)}</td>
              </tr>
              <tr>
                <td className="p-3 text-indigo-500 font-bold">5A-5F</td>
                <td className="p-3 font-sans">Nil Rated / Exempted / Non-GST Supplies</td>
                <td className="p-3 text-right text-[var(--text-secondary)]">{formatCurrency(gstr9.table5.nilRatedExemptNonGst, currency)}</td>
                <td className="p-3 text-right">-</td>
                <td className="p-3 text-right">-</td>
                <td className="p-3 text-right">-</td>
              </tr>
              <tr className="hv-elevated font-bold text-amber-500">
                <td className="p-3">5N</td>
                <td className="p-3 font-sans">Total Aggregate Turnover & Output Tax (FY {selectedFy})</td>
                <td className="p-3 text-right">{formatCurrency(gstr9.table5.totalTurnoverIncludingExempt, currency)}</td>
                <td className="p-3 text-right" colSpan={3}>{formatCurrency(gstr9.table4.totalTaxPayable, currency)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Part III: Table 6, 7, 8 & Editable Reversals / Amendments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--text-primary)] border-b border-[var(--border-primary)] pb-2">
            Part III (Table 6, 7 & 8): ITC Reconciliation Summary
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between p-2.5 hv-elevated border border-[var(--border-subtle)] rounded-xl">
              <span className="text-[var(--text-secondary)]">6A. ITC Claimed in GSTR-3B Returns</span>
              <span className="font-mono font-bold text-[var(--text-primary)] tabular-nums">{formatCurrency(gstr9.table6.itcAsPer3bTotal, currency)}</span>
            </div>
            <div className="flex justify-between p-2.5 hv-elevated border border-[var(--border-subtle)] rounded-xl">
              <span className="text-[var(--text-secondary)]">6B. Books Purchase ITC (IGST / CGST / SGST)</span>
              <span className="font-mono font-bold text-emerald-500 tabular-nums">{formatCurrency(gstr9.table6.subtotal6O, currency)}</span>
            </div>
            <div className="flex justify-between p-2.5 hv-elevated border border-[var(--border-subtle)] rounded-xl">
              <span className="text-[var(--text-secondary)]">7H. Less: Reversed (Rule 37 + Rule 42/43 + Sec 17(5))</span>
              <span className="font-mono font-bold text-amber-500 tabular-nums">-{formatCurrency(gstr9.table7.totalReversed, currency)}</span>
            </div>
            <div className="flex justify-between p-2.5 hv-pill-emerald border rounded-xl font-bold">
              <span>7J. Net ITC Available for Utilisation</span>
              <span className="font-mono tabular-nums">{formatCurrency(gstr9.table7.netItcAvailableForUtilisation, currency)}</span>
            </div>
            <div className="flex justify-between p-2.5 hv-elevated border border-[var(--border-subtle)] rounded-xl">
              <span className="text-[var(--text-secondary)]">8A. Auto-Populated ITC as per GSTR-2A / 2B Portal</span>
              <span className="font-mono font-bold text-indigo-500 tabular-nums">{formatCurrency(gstr9.table8.itcAsPer2BOr2A, currency)}</span>
            </div>
            <div className="flex justify-between p-2.5 hv-elevated border border-[var(--border-subtle)] rounded-xl font-bold">
              <span className="text-[var(--text-primary)]">8D. Difference (8A - 8B - 8C)</span>
              <span className={`font-mono tabular-nums ${gstr9.table8.difference8D < 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                {formatCurrency(gstr9.table8.difference8D, currency)}
              </span>
            </div>
          </div>

          {gstr9.table8.itcAsPer2BOr2A === 0 && (
            <div className="text-[11px] hv-pill-amber border rounded-xl p-3 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {isHindi
                  ? 'Table 8A में सटीक मिलान देखने के लिए पहले "GSTR-2A & 2B" टैब में पोर्टल फ़ाइल अपलोड करें।'
                  : 'Upload GSTR-2A or GSTR-2B portal files in the 2A & 2B Matcher tab to populate Table 8A accurately.'}
              </span>
            </div>
          )}
        </div>

        {/* Editable GSTR-9 Reversals, Part V (Table 10-14) & Notes */}
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {isHindi ? 'Table 5, 7, 10–14 समायोजन एवं ऑडिट टिप्पणियां' : 'Table 5, 7 & Part V (Table 10–14) Adjustments'}
            </h3>
            <button
              type="button"
              onClick={handleSaveAdjustments}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isHindi ? 'सेव करें' : 'Save Inputs'}</span>
            </button>
          </div>

          {savedNotice && (
            <div className="text-xs hv-pill-emerald border p-2 rounded-lg flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>{isHindi ? 'GSTR-9 समायोजन सफलतापूर्वक सेव हुए!' : 'GSTR-9 adjustments saved to company workspace.'}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Table 7A: Rule 37 (180-Day Unpaid) Reversal</label>
              <input
                type="number"
                value={formAdj.itcReversedRule37 || ''}
                onChange={(e) => setFormAdj({ ...formAdj, itcReversedRule37: Number(e.target.value) || 0 })}
                className="w-full hv-input border rounded-xl px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Table 7E: Sec 17(5) Blocked Credit</label>
              <input
                type="number"
                value={formAdj.itcBlockedSec17_5 || ''}
                onChange={(e) => setFormAdj({ ...formAdj, itcBlockedSec17_5: Number(e.target.value) || 0 })}
                className="w-full hv-input border rounded-xl px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Table 5: Additional Exempt/Nil Sales</label>
              <input
                type="number"
                value={formAdj.outwardNilExemptNonGst || ''}
                onChange={(e) => setFormAdj({ ...formAdj, outwardNilExemptNonGst: Number(e.target.value) || 0 })}
                className="w-full hv-input border rounded-xl px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Table 8C: ITC of FY Claimed Next Year</label>
              <input
                type="number"
                value={formAdj.previousFyItcClaimedNextFy || ''}
                onChange={(e) => setFormAdj({ ...formAdj, previousFyItcClaimedNextFy: Number(e.target.value) || 0 })}
                className="w-full hv-input border rounded-xl px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Table 10/11: Next-FY Amendment Tax (+/-)</label>
              <input
                type="number"
                value={formAdj.previousFyTaxAdj || ''}
                onChange={(e) => setFormAdj({ ...formAdj, previousFyTaxAdj: Number(e.target.value) || 0 })}
                className="w-full hv-input border rounded-xl px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Table 9: Late Fee / Interest Paid</label>
              <input
                type="number"
                value={formAdj.lateFeeInterestPaid || ''}
                onChange={(e) => setFormAdj({ ...formAdj, lateFeeInterestPaid: Number(e.target.value) || 0 })}
                className="w-full hv-input border rounded-xl px-3 py-2 font-mono"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[var(--text-muted)] font-medium mb-1">CA / Annual Reconciliation Remarks</label>
              <input
                type="text"
                value={formAdj.auditorRemarks || ''}
                onChange={(e) => setFormAdj({ ...formAdj, auditorRemarks: e.target.value })}
                placeholder="Notes on spillover ITC, credit notes, or DRC-03 payment..."
                className="w-full hv-input border rounded-xl px-3 py-2"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Part VI: Table 17 & 18 HSN Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 overflow-hidden">
          <h3 className="text-sm font-bold text-[var(--text-primary)] p-4">
            Table 17: HSN Summary of Outward Supplies ({gstr9.hsnOutward.length})
          </h3>
          <div className="max-h-[calc(100vh-260px)] overflow-auto">
            <table className="w-full text-left text-xs text-[var(--text-secondary)]">
              <thead className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-900 text-[var(--text-muted)] uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-2.5">HSN</th>
                  <th className="p-2.5">UQC</th>
                  <th className="p-2.5 text-right">Qty</th>
                  <th className="p-2.5 text-right">Taxable</th>
                  <th className="p-2.5 text-right">Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono tabular-nums">
                {gstr9.hsnOutward.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-[var(--text-muted)] font-sans">No outward HSN data for FY {selectedFy}</td>
                  </tr>
                ) : (
                  gstr9.hsnOutward.map((h, i) => (
                    <tr key={`${h.hsn}_${i}`}>
                      <td className="p-2.5 text-[var(--text-primary)] font-bold">{h.hsn}</td>
                      <td className="p-2.5">{h.uqc} ({h.taxRate}%)</td>
                      <td className="p-2.5 text-right">{h.qty.toFixed(2)}</td>
                      <td className="p-2.5 text-right text-[var(--text-primary)]">{formatCurrency(h.taxable, currency)}</td>
                      <td className="p-2.5 text-right text-indigo-500 font-semibold">{formatCurrency(h.igst + h.cgst + h.sgst, currency)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="hv-surface rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 overflow-hidden">
          <h3 className="text-sm font-bold text-[var(--text-primary)] p-4">
            Table 18: HSN Summary of Inward Supplies ({gstr9.hsnInward.length})
          </h3>
          <div className="max-h-[calc(100vh-260px)] overflow-auto">
            <table className="w-full text-left text-xs text-[var(--text-secondary)]">
              <thead className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-900 text-[var(--text-muted)] uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-2.5">HSN</th>
                  <th className="p-2.5">UQC</th>
                  <th className="p-2.5 text-right">Qty</th>
                  <th className="p-2.5 text-right">Taxable</th>
                  <th className="p-2.5 text-right">ITC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800 font-mono tabular-nums">
                {gstr9.hsnInward.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-4 text-center text-[var(--text-muted)] font-sans">No inward HSN data for FY {selectedFy}</td>
                  </tr>
                ) : (
                  gstr9.hsnInward.map((h, i) => (
                    <tr key={`${h.hsn}_${i}`}>
                      <td className="p-2.5 text-[var(--text-primary)] font-bold">{h.hsn}</td>
                      <td className="p-2.5">{h.uqc} ({h.taxRate}%)</td>
                      <td className="p-2.5 text-right">{h.qty.toFixed(2)}</td>
                      <td className="p-2.5 text-right text-[var(--text-primary)]">{formatCurrency(h.taxable, currency)}</td>
                      <td className="p-2.5 text-right text-emerald-500 font-semibold">{formatCurrency(h.igst + h.cgst + h.sgst, currency)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
