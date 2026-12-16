import * as XLSX from 'xlsx';
import { Account, AppData, CompanyDetails, Currency, Voucher } from '../types';
import {
  AccountBalance,
  buildSettlementLookupContext,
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
  isNonAccountingInvoice,
  isNonCurrentLiabilityLedger,
  mergeAccountsWithBalancesMap,
  resolveAccountClassification,
  resolveBalanceSheetSide,
  resolvePurchaseBillSettlement,
  resolveSalesInvoiceSettlement,
} from './accounting';
import { getSafeCompanyDisplayName } from './companyProfile';
import { escapePrintHtml, formatCompanyContactLine, formatCompanyFullAddress } from './invoicePrintHelpers';
import { formatCurrency } from './storage';

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export interface CashFlowLedgerRow {
  account: Account;
  openingDr: number;
  openingCr: number;
  periodDr: number;
  periodCr: number;
  closingDr: number;
  closingCr: number;
  signedAmount: number;
}

export interface CashFlowLineItem {
  id: string;
  label: string;
  labelHi: string;
  section: 'OPERATING' | 'INVESTING' | 'FINANCING';
  subGroup: string;
  amount: number;
  drilldownKind: 'GROUP_LEDGERS' | 'STOCK_VALUATION';
  drilldownRows: CashFlowLedgerRow[];
  formulaHint: string;
  isSubtotal?: boolean;
  isBold?: boolean;
}

export interface CashBankLedgerReconciliationRow {
  account: Account;
  kind: 'CASH' | 'BANK';
  openingSigned: number;
  periodReceipts: number;
  periodPayments: number;
  closingSigned: number;
}

export interface CashFlowSmartInsights {
  operatingCashHealth: {
    status: 'STRONG' | 'MODERATE' | 'STRAINED' | 'NEGATIVE';
    label: string;
    labelHi: string;
    cashConversionRatio: number | null;
    summary: string;
    summaryHi: string;
  };
  workingCapitalBlockage: {
    netWorkingCapitalChange: number;
    largestBlockerLabel: string;
    largestBlockerLabelHi: string;
    largestBlockerAmount: number;
    summary: string;
    summaryHi: string;
  };
  freeCashFlow: {
    amount: number;
    operatingCash: number;
    capex: number;
    summary: string;
    summaryHi: string;
  };
  narrativeBullets: Array<{
    severity: 'emerald' | 'amber' | 'rose' | 'indigo';
    text: string;
    textHi: string;
  }>;
}

export interface CashFlowStatementResult {
  indirect: {
    netProfitAfterTax: number;
    netProfitBeforeTax: number;
    pnlRows: CashFlowLedgerRow[];
    nonCashAdjustments: CashFlowLineItem[];
    operatingProfitBeforeWC: number;
    workingCapitalChanges: CashFlowLineItem[];
    cashGeneratedFromOperations: number;
    directTaxesPaid: number;
    directTaxesRows: CashFlowLedgerRow[];
    netCashFromOperating: number;
  };
  direct: {
    items: CashFlowLineItem[];
    cashReceiptsFromCustomers: number;
    cashPaidToSuppliersAndExpenses: number;
    directTaxesPaid: number;
    nonCashReclassAdjustment: number;
    netCashFromOperating: number;
  };
  investing: {
    items: CashFlowLineItem[];
    capexOutflow: number;
    assetAndInvestmentSalesInflow: number;
    investmentPurchaseOutflow: number;
    interestDividendInflow: number;
    netCashFromInvesting: number;
  };
  financing: {
    items: CashFlowLineItem[];
    capitalIntroduced: number;
    drawingsAndDividends: number;
    loanProceeds: number;
    loanRepayments: number;
    financeCostsPaid: number;
    netCashFromFinancing: number;
  };
  reconciliation: {
    netChangeInCash: number;
    openingCashInHand: number;
    openingBankBalances: number;
    openingCashAndBank: number;
    expectedClosingCashAndBank: number;
    closingCashInHand: number;
    closingBankBalances: number;
    closingCashAndBank: number;
    balanceSheetCashAndBank: number;
    variance: number;
    bsVariance: number;
    isReconciledWithBalanceSheet: boolean;
    cashAndBankLedgers: CashBankLedgerReconciliationRow[];
    contraVolume: number;
  };
  insights: CashFlowSmartInsights;
  summary: {
    operatingCash: number;
    investingCash: number;
    financingCash: number;
    netCashFlow: number;
    openingStock: number;
    closingStock: number;
  };
}

function buildAccountSearchText(acc: Account, groups?: AppData['accountGroups']): string {
  const cls = resolveAccountClassification(acc, groups);
  return [
    acc.id || '',
    acc.code || '',
    acc.name || '',
    acc.subCategory || '',
    acc.mainGroup || '',
    ...cls.groupChain,
  ]
    .join(' | ')
    .toLowerCase();
}

function toLedgerRow(
  acc: Account,
  balancesMap: Map<string, AccountBalance>,
  groups?: AppData['accountGroups']
): CashFlowLedgerRow {
  const bal = balancesMap.get(acc.id);
  const openingDr = acc.balanceType === 'DR' ? round2(acc.openingBalance || 0) : 0;
  const openingCr = acc.balanceType === 'CR' ? round2(acc.openingBalance || 0) : 0;
  const periodDr = bal ? Math.max(0, round2(bal.debit - openingDr)) : 0;
  const periodCr = bal ? Math.max(0, round2(bal.credit - openingCr)) : 0;
  const closingDr = bal && bal.balanceType === 'DR' ? round2(bal.netBalance) : 0;
  const closingCr = bal && bal.balanceType === 'CR' ? round2(bal.netBalance) : 0;
  const effectiveSide =
    resolveBalanceSheetSide(acc, bal, groups) || getEffectiveAccountCategory(acc, groups);
  const signedAmount = round2(getSignedLedgerAmount(bal, effectiveSide));
  return {
    account: acc,
    openingDr,
    openingCr,
    periodDr,
    periodCr,
    closingDr,
    closingCr,
    signedAmount,
  };
}

function filterActiveRows(rows: CashFlowLedgerRow[]): CashFlowLedgerRow[] {
  return rows.filter(
    (r) =>
      Math.abs(r.openingDr) > 0.005 ||
      Math.abs(r.openingCr) > 0.005 ||
      Math.abs(r.periodDr) > 0.005 ||
      Math.abs(r.periodCr) > 0.005 ||
      Math.abs(r.signedAmount) > 0.005
  );
}

const isDepreciationText = (t: string): boolean =>
  /\bdepreciat|\bamortis|\bamortiz|\bdep\.|accumulated\s+dep|provision\s+for\s+dep/.test(t);

const isFinanceCostText = (t: string): boolean =>
  /(interest\s+(expense|paid|on\s+loan|charges)|loan\s+interest|finance\s+cost|borrowing\s+cost|\binterest\b)/.test(t) &&
  !/(interest\s+received|interest\s+income|fd\s+interest)/.test(t);

const isLossOnSaleText = (t: string): boolean =>
  /(loss\s+on\s+sale|loss\s+on\s+disposal|loss\s+on\s+asset|asset\s+write[\s-]?off)/.test(t);

const isGainOnSaleText = (t: string): boolean =>
  /(profit\s+on\s+sale|gain\s+on\s+sale|profit\s+on\s+disposal|gain\s+on\s+disposal)/.test(t);

const isInvestingIncomeText = (t: string): boolean =>
  /(interest\s+received|interest\s+income|fd\s+interest|dividend\s+received|dividend\s+income|bank\s+interest)/.test(t);

const isDirectTaxText = (t: string): boolean =>
  /(income\s+tax|advance\s+tax|provision\s+for\s+tax|taxation\s+provision|corporate\s+tax|direct\s+tax|self\s+assessment\s+tax|tds\s+receivable)/.test(t) &&
  !/(gst|cgst|sgst|igst|cess|vat|sales\s+tax|input\s+tax)/.test(t);

const isInvestmentAssetText = (t: string): boolean =>
  /(investment|mutual\s+fund|shares|debenture|bonds|fixed\s+deposit|\bfd\s+a\/c|\bppf\b|\bnsc\b|securities)/.test(t) &&
  !/(bank\s+account|current\s+a\/c|savings\s+a\/c)/.test(t);

const isLoanLiabilityText = (t: string): boolean =>
  /(loan|borrowing|secured|unsecured|debenture|mortgage|bank\s+od|bank\s+occ|overdraft|cash\s+credit|cc\s+a\/c|od\s+a\/c|term\s+loan|emi\s+loan)/.test(t);

const isDrawingsEquityText = (t: string): boolean =>
  /(drawing|dividend|personal\s+withdraw|capital\s+withdraw)/.test(t);

const isDutiesAndTaxesText = (t: string): boolean =>
  /(duties\s*&\s*taxes|duties\s+and\s+taxes|\bgst\b|\bcgst\b|\bsgst\b|\bigst\b|\bcess\b|\btds\b|\btcs\b|\bvat\b|\bpf\b|\besi\b|professional\s+tax|statutory|tax\s+payable)/.test(t);

const isAccumulatedDepText = (t: string): boolean =>
  /(accumulated\s+dep|accum\s+dep|provision\s+for\s+dep|depreciation\s+reserve)/.test(t);

/**
 * Computes a complete AS-3 / Ind AS-7 Cash Flow Statement (Indirect + Direct Summary)
 * from live Chart of Accounts, Vouchers, Sales Invoices, Purchases, Notes, and Inventory Valuation.
 */
export function calculateCashFlowStatement(
  data: AppData,
  options?: { closingStockOverride?: number }
): CashFlowStatementResult {
  const groups = data.accountGroups;
  const currency = data.company?.currency || 'INR';
  const balancesMap = calculateAccountBalances(data);
  const allAccounts = mergeAccountsWithBalancesMap(data, balancesMap).filter((a) => !a.isGroup);
  const openingStock = round2(getEffectiveOpeningStock(data));
  const closingStock = round2(calculateClosingStock(data, options?.closingStockOverride));

  const invAcc = (data.accounts || []).find((a) => a.id === 'acc_inventory');
  const hasExplicitInvAccOpening = Boolean(invAcc && (invAcc.openingBalance || 0) !== 0);

  const catOf = (a: Account) => getEffectiveAccountCategory(a, groups);
  const bsSideOf = (a: Account) =>
    resolveBalanceSheetSide(a, balancesMap.get(a.id), groups) || catOf(a);

  const accountById = new Map<string, Account>(allAccounts.map((a) => [a.id, a]));

  // Helper: net period movement Cr - Dr for any account
  const getPeriodCrMinusDr = (acc: Account): number => {
    const bal = balancesMap.get(acc.id);
    if (!bal) return 0;
    const openDr = acc.balanceType === 'DR' ? acc.openingBalance || 0 : 0;
    const openCr = acc.balanceType === 'CR' ? acc.openingBalance || 0 : 0;
    const periodDr = bal.debit - openDr;
    const periodCr = bal.credit - openCr;
    return periodCr - periodDr;
  };

  // =========================================================================
  // 1. P&L COMPONENTS (Net Profit & Special Non-Cash / Non-Operating Items)
  // =========================================================================
  const pnlAccounts: Account[] = [];
  let totalSalesRevenue = 0;
  let totalDirectExpenses = 0;
  let totalIndirectIncome = 0;
  let totalIndirectExpenses = 0;

  let depreciationExpense = 0;
  const depreciationAccs: Account[] = [];
  let financeCostExpense = 0;
  const financeCostAccs: Account[] = [];
  let lossOnSaleExpense = 0;
  const lossOnSaleAccs: Account[] = [];
  let gainOnSaleIncome = 0;
  const gainOnSaleAccs: Account[] = [];
  let investingIncome = 0;
  const investingIncomeAccs: Account[] = [];
  let taxExpenseInPL = 0;
  const taxExpenseAccs: Account[] = [];

  // Track if any REVENUE/EXPENSE ledger accidentally carried a non-zero opening balance
  let pnlOpeningCrMinusDr = 0;

  for (const acc of allAccounts) {
    const cat = catOf(acc);
    if (cat !== 'REVENUE' && cat !== 'EXPENSE') continue;
    pnlAccounts.push(acc);

    const bal = balancesMap.get(acc.id);
    const signedAmt = getSignedLedgerAmount(bal, cat);
    const openDr = acc.balanceType === 'DR' ? acc.openingBalance || 0 : 0;
    const openCr = acc.balanceType === 'CR' ? acc.openingBalance || 0 : 0;
    pnlOpeningCrMinusDr += openCr - openDr;

    if (cat === 'REVENUE') {
      if (isDirectRevenueLedger(acc, groups)) totalSalesRevenue += signedAmt;
      else totalIndirectIncome += signedAmt;
    } else {
      if (isDirectExpenseLedger(acc, groups)) totalDirectExpenses += signedAmt;
      else totalIndirectExpenses += signedAmt;
    }

    const txt = buildAccountSearchText(acc, groups);
    const periodCrMinusDr = getPeriodCrMinusDr(acc);

    if (cat === 'EXPENSE') {
      const periodNetDr = -periodCrMinusDr;
      if (isDepreciationText(txt)) {
        depreciationExpense += periodNetDr;
        depreciationAccs.push(acc);
      } else if (isDirectTaxText(txt)) {
        taxExpenseInPL += periodNetDr;
        taxExpenseAccs.push(acc);
      } else if (isFinanceCostText(txt)) {
        financeCostExpense += periodNetDr;
        financeCostAccs.push(acc);
      } else if (isLossOnSaleText(txt)) {
        lossOnSaleExpense += periodNetDr;
        lossOnSaleAccs.push(acc);
      }
    } else if (cat === 'REVENUE') {
      const periodNetCr = periodCrMinusDr;
      if (isGainOnSaleText(txt)) {
        gainOnSaleIncome += periodNetCr;
        gainOnSaleAccs.push(acc);
      } else if (isInvestingIncomeText(txt)) {
        investingIncome += periodNetCr;
        investingIncomeAccs.push(acc);
      }
    }
  }

  const grossProfit = closingStock - openingStock + totalSalesRevenue - totalDirectExpenses;
  const netProfitAfterTax = round2(grossProfit + totalIndirectIncome - totalIndirectExpenses);
  // Adjust out any stale P&L opening balances so Operating Cash strictly measures current period flows
  const periodNetProfitAfterTax = round2(netProfitAfterTax - pnlOpeningCrMinusDr);
  const netProfitBeforeTax = round2(periodNetProfitAfterTax + taxExpenseInPL);

  // =========================================================================
  // 2. BALANCE SHEET LEDGER BUCKETS
  // =========================================================================
  const cashLedgers: Account[] = [];
  const bankLedgers: Account[] = [];
  const stockOpeningAccs: Account[] = [];
  const fixedAssetAccs: Account[] = [];
  const accumDepAccs: Account[] = [];
  const investmentAccs: Account[] = [];
  const debtorAccs: Account[] = [];
  const directTaxAssetAccs: Account[] = [];
  const otherCurrentAssetAccs: Account[] = [];

  const capitalEquityAccs: Account[] = [];
  const drawingsEquityAccs: Account[] = [];
  const loanLiabAccs: Account[] = [];
  const directTaxLiabAccs: Account[] = [];
  const creditorAccs: Account[] = [];
  const dutiesTaxAccs: Account[] = [];
  const otherCurrentLiabAccs: Account[] = [];

  for (const acc of allAccounts) {
    const cat = catOf(acc);
    if (cat === 'REVENUE' || cat === 'EXPENSE') continue;

    const side = bsSideOf(acc);
    const txt = buildAccountSearchText(acc, groups);

    if (side === 'ASSET') {
      if (isCashLedger(acc)) {
        cashLedgers.push(acc);
      } else if (isBankLedger(acc, groups)) {
        bankLedgers.push(acc);
      } else if (isEffectiveStockOpeningAccount(acc, data, hasExplicitInvAccOpening)) {
        stockOpeningAccs.push(acc);
      } else if (isAccumulatedDepText(txt)) {
        accumDepAccs.push(acc);
      } else if (isFixedAssetLedger(acc, groups)) {
        fixedAssetAccs.push(acc);
      } else if (isInvestmentAssetText(txt)) {
        investmentAccs.push(acc);
      } else if (acc.id === 'acc_debtors' || txt.includes('debtor') || txt.includes('receivable')) {
        if (isDirectTaxText(txt)) {
          directTaxAssetAccs.push(acc);
        } else {
          debtorAccs.push(acc);
        }
      } else if (isDirectTaxText(txt)) {
        directTaxAssetAccs.push(acc);
      } else {
        otherCurrentAssetAccs.push(acc);
      }
    } else if (side === 'EQUITY') {
      if (isDrawingsEquityText(txt)) {
        drawingsEquityAccs.push(acc);
      } else {
        capitalEquityAccs.push(acc);
      }
    } else if (side === 'LIABILITY') {
      if (isAccumulatedDepText(txt)) {
        accumDepAccs.push(acc);
      } else if (isNonCurrentLiabilityLedger(acc, groups) || isLoanLiabilityText(txt)) {
        loanLiabAccs.push(acc);
      } else if (isDirectTaxText(txt)) {
        directTaxLiabAccs.push(acc);
      } else if (acc.id.startsWith('acc_gst_') || isDutiesAndTaxesText(txt)) {
        dutiesTaxAccs.push(acc);
      } else if (acc.id === 'acc_creditors' || txt.includes('creditor') || txt.includes('trade payable')) {
        creditorAccs.push(acc);
      } else {
        otherCurrentLiabAccs.push(acc);
      }
    }
  }

  // =========================================================================
  // 3. CASH & BANK OPENING / CLOSING RECONCILIATION
  // =========================================================================
  const cashBankReconciliationRows: CashBankLedgerReconciliationRow[] = [];
  let openingCashInHand = 0;
  let openingBankBalances = 0;
  let closingCashInHand = 0;
  let closingBankBalances = 0;

  for (const acc of [...cashLedgers, ...bankLedgers]) {
    const kind: 'CASH' | 'BANK' = isCashLedger(acc) ? 'CASH' : 'BANK';
    const bal = balancesMap.get(acc.id);
    const openDr = acc.balanceType === 'DR' ? acc.openingBalance || 0 : 0;
    const openCr = acc.balanceType === 'CR' ? acc.openingBalance || 0 : 0;
    const openSigned = round2(openDr - openCr);
    const periodReceipts = bal ? Math.max(0, round2(bal.debit - openDr)) : 0;
    const periodPayments = bal ? Math.max(0, round2(bal.credit - openCr)) : 0;
    const closingSigned = round2(getSignedLedgerAmount(bal, 'ASSET'));

    if (kind === 'CASH') {
      openingCashInHand += openSigned;
      closingCashInHand += closingSigned;
    } else {
      openingBankBalances += openSigned;
      closingBankBalances += closingSigned;
    }

    if (
      Math.abs(openSigned) > 0.005 ||
      Math.abs(periodReceipts) > 0.005 ||
      Math.abs(periodPayments) > 0.005 ||
      Math.abs(closingSigned) > 0.005
    ) {
      cashBankReconciliationRows.push({
        account: acc,
        kind,
        openingSigned: openSigned,
        periodReceipts,
        periodPayments,
        closingSigned,
      });
    }
  }

  openingCashInHand = round2(openingCashInHand);
  openingBankBalances = round2(openingBankBalances);
  const openingCashAndBank = round2(openingCashInHand + openingBankBalances);
  closingCashInHand = round2(closingCashInHand);
  closingBankBalances = round2(closingBankBalances);
  const closingCashAndBank = round2(closingCashInHand + closingBankBalances);

  // Independently verify against Balance Sheet Asset side Cash & Bank ledgers
  let balanceSheetCashAndBank = 0;
  for (const acc of allAccounts) {
    const side = bsSideOf(acc);
    if (side !== 'ASSET') continue;
    if (isEffectiveStockOpeningAccount(acc, data, hasExplicitInvAccOpening)) continue;
    if (isFixedAssetLedger(acc, groups)) continue;
    if (isCashLedger(acc) || isBankLedger(acc, groups)) {
      balanceSheetCashAndBank += getSignedLedgerAmount(balancesMap.get(acc.id), side);
    }
  }
  balanceSheetCashAndBank = round2(balanceSheetCashAndBank);

  // =========================================================================
  // 4. WORKING CAPITAL CHANGES (INDIRECT OPERATING)
  // =========================================================================
  const sumPeriodCrMinusDr = (accs: Account[]): number =>
    accs.reduce((s, a) => s + getPeriodCrMinusDr(a), 0);

  const deltaDebtors = round2(sumPeriodCrMinusDr(debtorAccs));
  const stockAccMovement = sumPeriodCrMinusDr(stockOpeningAccs);
  const deltaInventory = round2(-(closingStock - openingStock) + stockAccMovement);
  const deltaOtherCurrAssets = round2(sumPeriodCrMinusDr(otherCurrentAssetAccs));
  const deltaCreditors = round2(sumPeriodCrMinusDr(creditorAccs));
  const deltaDutiesTaxes = round2(sumPeriodCrMinusDr(dutiesTaxAccs));
  const deltaOtherCurrLiab = round2(sumPeriodCrMinusDr(otherCurrentLiabAccs));

  const workingCapitalChanges: CashFlowLineItem[] = [
    {
      id: 'wc_debtors',
      label: '(Increase) / Decrease in Sundry Debtors (Trade Receivables)',
      labelHi: 'विविध देनदार (Sundry Debtors) में (वृद्धि) / कमी',
      section: 'OPERATING',
      subGroup: 'Working Capital',
      amount: deltaDebtors,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(debtorAccs.map((a) => toLedgerRow(a, balancesMap, groups))),
      formulaHint:
        'Opening Trade Receivables − Closing Trade Receivables. Increase blocks cash (−); collection releases cash (+).',
    },
    {
      id: 'wc_inventory',
      label: '(Increase) / Decrease in Inventory / Closing Stock',
      labelHi: 'इन्वेंटरी / क्लोज़िंग स्टॉक में (वृद्धि) / कमी',
      section: 'OPERATING',
      subGroup: 'Working Capital',
      amount: deltaInventory,
      drilldownKind: 'STOCK_VALUATION',
      drilldownRows: [],
      formulaHint: `Opening Stock (${formatCurrency(openingStock, currency)}) − Closing Stock (${formatCurrency(closingStock, currency)}). Stock buildup absorbs cash (−).`,
    },
    {
      id: 'wc_other_curr_assets',
      label: '(Increase) / Decrease in Input Tax Credit (ITC) & Other Current Assets',
      labelHi: 'इनपुट टैक्स क्रेडिट (ITC) एवं अन्य चालू संपत्तियों में (वृद्धि) / कमी',
      section: 'OPERATING',
      subGroup: 'Working Capital',
      amount: deltaOtherCurrAssets,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        otherCurrentAssetAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint:
        'Includes Input GST Credit (CGST/SGST/IGST ITC), Deposits, Prepaid Expenses & Advances.',
    },
    {
      id: 'wc_creditors',
      label: 'Increase / (Decrease) in Sundry Creditors (Trade Payables)',
      labelHi: 'विविध लेनदार (Sundry Creditors) में वृद्धि / (कमी)',
      section: 'OPERATING',
      subGroup: 'Working Capital',
      amount: deltaCreditors,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(creditorAccs.map((a) => toLedgerRow(a, balancesMap, groups))),
      formulaHint:
        'Closing Trade Payables − Opening Trade Payables. Credit from suppliers preserves cash (+); paying off reduces cash (−).',
    },
    {
      id: 'wc_duties_taxes',
      label: 'Increase / (Decrease) in Duties & Taxes (GST / TDS / Statutory)',
      labelHi: 'कर एवं वैधानिक दायित्व (Duties & Taxes) में वृद्धि / (कमी)',
      section: 'OPERATING',
      subGroup: 'Working Capital',
      amount: deltaDutiesTaxes,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(dutiesTaxAccs.map((a) => toLedgerRow(a, balancesMap, groups))),
      formulaHint:
        'Net change in Output GST Payable, TDS Payable & Statutory Liabilities.',
    },
    {
      id: 'wc_other_curr_liab',
      label: 'Increase / (Decrease) in Other Current Liabilities & Provisions',
      labelHi: 'अन्य चालू दायित्व एवं प्रावधानों में वृद्धि / (कमी)',
      section: 'OPERATING',
      subGroup: 'Working Capital',
      amount: deltaOtherCurrLiab,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        otherCurrentLiabAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint:
        'Net period movement in Outstanding Expenses, Advances from Customers & Current Provisions.',
    },
  ];

  // =========================================================================
  // 5. DIRECT TAXES PAID & NON-CASH OPERATING ADJUSTMENTS
  // =========================================================================
  const directTaxNetCrMinusDr =
    sumPeriodCrMinusDr(directTaxAssetAccs) + sumPeriodCrMinusDr(directTaxLiabAccs);
  const directTaxesNetEffect = round2(directTaxNetCrMinusDr - taxExpenseInPL);
  const directTaxesPaidOutflow = directTaxesNetEffect; // negative = cash outflow

  const nonCashAdjustments: CashFlowLineItem[] = [
    {
      id: 'adj_depreciation',
      label: 'Add: Depreciation & Amortization (Non-Cash Expense)',
      labelHi: 'जोड़ें: मूल्यह्रास एवं अमूर्त अपलेखन (Depreciation - गैर-नकद व्यय)',
      section: 'OPERATING',
      subGroup: 'Non-Cash Adjustments',
      amount: round2(depreciationExpense),
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        depreciationAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Non-cash depreciation charged to P&L added back to Net Profit per AS-3 Para 20.',
    },
    {
      id: 'adj_finance_cost',
      label: 'Add: Finance & Interest Costs (Reclassified to Financing)',
      labelHi: 'जोड़ें: ब्याज एवं वित्त लागत (वित्तपोषण गतिविधि में वर्गीकृत)',
      section: 'OPERATING',
      subGroup: 'Non-Operating Adjustments',
      amount: round2(financeCostExpense),
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        financeCostAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Interest expense added back in Operating and shown as outflow under Financing Activities.',
    },
  ];

  if (Math.abs(lossOnSaleExpense) > 0.005) {
    nonCashAdjustments.push({
      id: 'adj_loss_sale',
      label: 'Add: Loss on Sale / Disposal of Fixed Assets & Investments',
      labelHi: 'जोड़ें: संपत्ति बिक्री पर हानि (Loss on Sale)',
      section: 'OPERATING',
      subGroup: 'Non-Cash Adjustments',
      amount: round2(lossOnSaleExpense),
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        lossOnSaleAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Non-operating loss on asset disposal added back; cash proceeds reported in Investing.',
    });
  }

  if (Math.abs(gainOnSaleIncome) > 0.005) {
    nonCashAdjustments.push({
      id: 'adj_gain_sale',
      label: 'Less: Profit / Gain on Sale of Fixed Assets & Investments',
      labelHi: 'घटाएँ: संपत्ति बिक्री पर लाभ (Gain on Sale)',
      section: 'OPERATING',
      subGroup: 'Non-Cash Adjustments',
      amount: round2(-gainOnSaleIncome),
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        gainOnSaleAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Non-operating gain deducted from Net Profit; gross cash proceeds shown under Investing.',
    });
  }

  if (Math.abs(investingIncome) > 0.005) {
    nonCashAdjustments.push({
      id: 'adj_inv_income',
      label: 'Less: Interest & Dividend Income (Reclassified to Investing)',
      labelHi: 'घटाएँ: ब्याज एवं लाभांश आय (निवेश गतिविधि में वर्गीकृत)',
      section: 'OPERATING',
      subGroup: 'Non-Operating Adjustments',
      amount: round2(-investingIncome),
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        investingIncomeAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Non-operating interest/dividend received reclassified as Investing cash inflow.',
    });
  }

  const nonCashTotal = round2(nonCashAdjustments.reduce((s, i) => s + i.amount, 0));
  const operatingProfitBeforeWC = round2(netProfitBeforeTax + nonCashTotal);
  const totalWcDelta = round2(workingCapitalChanges.reduce((s, i) => s + i.amount, 0));
  const cashGeneratedFromOperations = round2(operatingProfitBeforeWC + totalWcDelta);
  const netCashFromOperating = round2(cashGeneratedFromOperations + directTaxesPaidOutflow);

  // =========================================================================
  // 6. INVESTING ACTIVITIES (B)
  // =========================================================================
  const allFaGroupAccs = [...fixedAssetAccs, ...accumDepAccs];
  const totalFaAndAccumCrMinusDr = sumPeriodCrMinusDr(allFaGroupAccs);

  let grossFaAdditionsDr = 0;
  for (const acc of fixedAssetAccs) {
    const bal = balancesMap.get(acc.id);
    if (!bal) continue;
    const openDr = acc.balanceType === 'DR' ? acc.openingBalance || 0 : 0;
    grossFaAdditionsDr += Math.max(0, bal.debit - openDr);
  }
  grossFaAdditionsDr = round2(grossFaAdditionsDr);

  // Book value of asset disposals = totalFaAndAccumCrMinusDr + grossFaAdditionsDr - depreciationExpense
  const rawDisposalsBookVal = totalFaAndAccumCrMinusDr + grossFaAdditionsDr - depreciationExpense;
  let assetSaleProceeds = round2(rawDisposalsBookVal + gainOnSaleIncome - lossOnSaleExpense);
  let purchaseOfFixedAssetsOutflow = round2(-grossFaAdditionsDr);

  if (assetSaleProceeds < -0.005) {
    // Reversal / credit adjustment on fixed asset reduces net additions rather than showing negative sale proceeds
    purchaseOfFixedAssetsOutflow = round2(purchaseOfFixedAssetsOutflow + assetSaleProceeds);
    assetSaleProceeds = 0;
  }

  // Investments (FDs, Mutual Funds, Shares)
  let investmentPurchaseOutflow = 0;
  let investmentSaleInflow = 0;
  const invPurchaseAccs: Account[] = [];
  const invSaleAccs: Account[] = [];

  for (const acc of investmentAccs) {
    const crMinusDr = round2(getPeriodCrMinusDr(acc));
    if (crMinusDr < -0.005) {
      investmentPurchaseOutflow += crMinusDr; // negative
      invPurchaseAccs.push(acc);
    } else if (crMinusDr > 0.005) {
      investmentSaleInflow += crMinusDr; // positive
      invSaleAccs.push(acc);
    }
  }
  investmentPurchaseOutflow = round2(investmentPurchaseOutflow);
  investmentSaleInflow = round2(investmentSaleInflow);

  const combinedSaleAssetInvInflow = round2(assetSaleProceeds + investmentSaleInflow);
  const investingItems: CashFlowLineItem[] = [
    {
      id: 'inv_fa_purchase',
      label: 'Purchase of Fixed Assets / Property, Plant & Equipment (CapEx)',
      labelHi: 'अचल संपत्तियां / मशीनरी खरीद (Purchase of Fixed Assets)',
      section: 'INVESTING',
      subGroup: 'Fixed Assets',
      amount: purchaseOfFixedAssetsOutflow,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(allFaGroupAccs.map((a) => toLedgerRow(a, balancesMap, groups))),
      formulaHint:
        'Capital expenditure (Gross additions to Fixed Assets net of non-cash depreciation adjustments).',
    },
    {
      id: 'inv_fa_inv_sale',
      label: 'Proceeds from Sale of Fixed Assets & Investments',
      labelHi: 'अचल संपत्तियों एवं निवेश की बिक्री से प्राप्ति (Sale Proceeds)',
      section: 'INVESTING',
      subGroup: 'Disposals',
      amount: combinedSaleAssetInvInflow,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        [...allFaGroupAccs, ...invSaleAccs].map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint:
        'Gross cash proceeds realized from Fixed Asset disposals (Book Value + Gain − Loss) and Investment redemptions.',
    },
  ];

  if (Math.abs(investmentPurchaseOutflow) > 0.005) {
    investingItems.push({
      id: 'inv_purchase_investments',
      label: 'Purchase of Long-Term & Short-Term Investments / FDs',
      labelHi: 'निवेश एवं फिक्स्ड डिपॉजिट खरीद (Purchase of Investments)',
      section: 'INVESTING',
      subGroup: 'Investments',
      amount: investmentPurchaseOutflow,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(invPurchaseAccs.map((a) => toLedgerRow(a, balancesMap, groups))),
      formulaHint: 'Cash deployed into Mutual Funds, Shares, Bonds, or Non-Cash Fixed Deposits.',
    });
  }

  if (Math.abs(investingIncome) > 0.005) {
    investingItems.push({
      id: 'inv_interest_dividend',
      label: 'Interest & Dividend Received on Investments',
      labelHi: 'निवेश पर प्राप्त ब्याज एवं लाभांश (Interest & Dividend Received)',
      section: 'INVESTING',
      subGroup: 'Investing Income',
      amount: round2(investingIncome),
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        investingIncomeAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Cash inflows from interest and dividends received per AS-3 Para 31.',
    });
  }

  const netCashFromInvesting = round2(investingItems.reduce((s, i) => s + i.amount, 0));

  // =========================================================================
  // 7. FINANCING ACTIVITIES (C)
  // =========================================================================
  let capitalIntroduced = 0;
  let drawingsAndDividends = 0;
  const capIntroducedAccs: Account[] = [];
  const drawingsAccs: Account[] = [];

  for (const acc of capitalEquityAccs) {
    const bal = balancesMap.get(acc.id);
    if (!bal) continue;
    const openDr = acc.balanceType === 'DR' ? acc.openingBalance || 0 : 0;
    const openCr = acc.balanceType === 'CR' ? acc.openingBalance || 0 : 0;
    const perDr = Math.max(0, bal.debit - openDr);
    const perCr = Math.max(0, bal.credit - openCr);
    if (perCr > 0.005) {
      capitalIntroduced += perCr;
      capIntroducedAccs.push(acc);
    }
    if (perDr > 0.005) {
      drawingsAndDividends -= perDr;
      drawingsAccs.push(acc);
    }
  }
  for (const acc of drawingsEquityAccs) {
    const crMinusDr = getPeriodCrMinusDr(acc);
    drawingsAndDividends += crMinusDr;
    drawingsAccs.push(acc);
  }
  capitalIntroduced = round2(capitalIntroduced);
  drawingsAndDividends = round2(drawingsAndDividends);

  let loanProceeds = 0;
  let loanRepayments = 0;
  const loanProceedsAccs: Account[] = [];
  const loanRepaymentAccs: Account[] = [];

  for (const acc of loanLiabAccs) {
    const crMinusDr = round2(getPeriodCrMinusDr(acc));
    if (crMinusDr > 0.005) {
      loanProceeds += crMinusDr;
      loanProceedsAccs.push(acc);
    } else if (crMinusDr < -0.005) {
      loanRepayments += crMinusDr; // negative
      loanRepaymentAccs.push(acc);
    }
  }
  loanProceeds = round2(loanProceeds);
  loanRepayments = round2(loanRepayments);

  const financeCostsPaid = round2(-financeCostExpense);

  const financingItems: CashFlowLineItem[] = [
    {
      id: 'fin_capital_introduced',
      label: 'Proceeds from Issue of Share Capital / Proprietor Capital Introduced',
      labelHi: 'पूंजी निवेश / शेयर पूंजी से प्राप्ति (Capital Introduced)',
      section: 'FINANCING',
      subGroup: 'Equity',
      amount: capitalIntroduced,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        capIntroducedAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Fresh capital / equity funds infused into the business during the period.',
    },
    {
      id: 'fin_drawings_dividends',
      label: 'Drawings / Dividends Paid / Capital Withdrawn',
      labelHi: 'आहरण / लाभांश भुगतान (Drawings & Dividends Paid)',
      section: 'FINANCING',
      subGroup: 'Equity',
      amount: drawingsAndDividends,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(drawingsAccs.map((a) => toLedgerRow(a, balancesMap, groups))),
      formulaHint: 'Proprietor/Partner drawings, dividends distributed, or capital withdrawn.',
    },
    {
      id: 'fin_loan_proceeds',
      label: 'Proceeds from Secured & Unsecured Loans / Bank OD Borrowings',
      labelHi: 'सुरक्षित व असुरक्षित ऋण / बैंक OD से प्राप्ति (Loan Proceeds)',
      section: 'FINANCING',
      subGroup: 'Borrowings',
      amount: loanProceeds,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        loanProceedsAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Net increase in Term Loans, Unsecured Loans, and Bank Overdraft / CC borrowings.',
    },
    {
      id: 'fin_loan_repayments',
      label: 'Repayment of Secured & Unsecured Loans / Borrowings',
      labelHi: 'ऋण / उधारी का पुनर्भुगतान (Repayment of Loans)',
      section: 'FINANCING',
      subGroup: 'Borrowings',
      amount: loanRepayments,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        loanRepaymentAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Net principal repayment reducing Secured, Unsecured, or OD loan liabilities.',
    },
    {
      id: 'fin_interest_paid',
      label: 'Finance & Interest Costs Paid',
      labelHi: 'ब्याज एवं वित्त लागत का भुगतान (Finance Costs Paid)',
      section: 'FINANCING',
      subGroup: 'Finance Cost',
      amount: financeCostsPaid,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        financeCostAccs.map((a) => toLedgerRow(a, balancesMap, groups))
      ),
      formulaHint: 'Interest paid on loans & borrowings classified as Financing outflow per AS-3 Para 33.',
    },
  ];

  const netCashFromFinancing = round2(financingItems.reduce((s, i) => s + i.amount, 0));

  // =========================================================================
  // 8. DIRECT METHOD SUMMARY VIEW (FROM LIVE VOUCHERS, SALES & PURCHASES)
  // =========================================================================
  const settlementCtx = buildSettlementLookupContext(data);
  const cashBankIdSet = new Set([...cashLedgers, ...bankLedgers].map((a) => a.id));
  const fixedOrInvIdSet = new Set([...fixedAssetAccs, ...accumDepAccs, ...investmentAccs].map((a) => a.id));
  const loanOrEqIdSet = new Set([...loanLiabAccs, ...capitalEquityAccs, ...drawingsEquityAccs].map((a) => a.id));
  const financeExpIdSet = new Set(financeCostAccs.map((a) => a.id));
  const invIncomeIdSet = new Set(investingIncomeAccs.map((a) => a.id));
  const taxIdSet = new Set([...taxExpenseAccs, ...directTaxAssetAccs, ...directTaxLiabAccs].map((a) => a.id));

  let directCashReceipts = 0;
  let directCashPaid = 0;
  let directTaxCashPaid = 0;
  let contraVolume = 0;

  // Immediate sales cash/bank settlements
  for (const inv of data.invoices || []) {
    if (isNonAccountingInvoice(inv)) continue;
    const settlement = resolveSalesInvoiceSettlement(data, inv, settlementCtx);
    for (const leg of settlement.legs) {
      if (cashBankIdSet.has(leg.account.id)) {
        directCashReceipts += leg.amount;
      }
    }
  }

  // Immediate purchase cash/bank settlements
  for (const pur of data.purchaseInvoices || []) {
    if (!pur || pur.status === 'CANCELLED') continue;
    const settlement = resolvePurchaseBillSettlement(data, pur, settlementCtx);
    for (const leg of settlement.legs) {
      if (cashBankIdSet.has(leg.account.id)) {
        directCashPaid += leg.amount;
      }
    }
  }

  // Vouchers touching Cash & Bank
  for (const vch of data.vouchers || []) {
    if (!vch || (vch as any).isOptional || (vch as any).isCancelled) continue;
    const entries = Array.isArray(vch.entries) ? vch.entries : [];

    let vchCashDr = 0;
    let vchCashCr = 0;
    const opposingLines: Array<{ accountId: string; dr: number; cr: number }> = [];

    for (const line of entries) {
      if (!line || !line.accountId) continue;
      const dr = Number(line.debit) || 0;
      const cr = Number(line.credit) || 0;
      if (cashBankIdSet.has(line.accountId)) {
        vchCashDr += dr;
        vchCashCr += cr;
      } else {
        opposingLines.push({ accountId: line.accountId, dr, cr });
      }
    }

    if (vch.type === 'CONTRA' || (Math.abs(vchCashDr - vchCashCr) < 0.01 && vchCashDr > 0 && opposingLines.length === 0)) {
      contraVolume += vchCashDr;
      continue;
    }

    const netCashIntoAccount = vchCashDr - vchCashCr;
    if (Math.abs(netCashIntoAccount) < 0.005) continue;

    // Classify proportional share across opposing lines
    const totalOppWeight = opposingLines.reduce((s, o) => s + Math.abs(o.dr - o.cr), 0);
    if (totalOppWeight <= 0.001) {
      if (netCashIntoAccount > 0) directCashReceipts += netCashIntoAccount;
      else directCashPaid += Math.abs(netCashIntoAccount);
      continue;
    }

    for (const opp of opposingLines) {
      const share = (Math.abs(opp.dr - opp.cr) / totalOppWeight) * netCashIntoAccount;
      const isInvestingLine = fixedOrInvIdSet.has(opp.accountId) || invIncomeIdSet.has(opp.accountId);
      const isFinancingLine = loanOrEqIdSet.has(opp.accountId) || financeExpIdSet.has(opp.accountId);
      if (isInvestingLine || isFinancingLine) {
        continue; // Already reported in B or C
      }
      if (taxIdSet.has(opp.accountId)) {
        if (share < 0) directTaxCashPaid += Math.abs(share);
        else directCashReceipts += share;
      } else if (share > 0) {
        directCashReceipts += share;
      } else {
        directCashPaid += Math.abs(share);
      }
    }
  }

  directCashReceipts = round2(directCashReceipts);
  const directCashPaidOutflow = round2(-directCashPaid);
  const directTaxCashOutflow = round2(-directTaxCashPaid);
  const rawDirectOperating = round2(
    directCashReceipts + directCashPaidOutflow + directTaxCashOutflow
  );
  // Ensure Direct Operating reconciles to Indirect Operating (captures any rare cross-activity credit JVs)
  const nonCashReclassAdjustment = round2(netCashFromOperating - rawDirectOperating);

  const directItems: CashFlowLineItem[] = [
    {
      id: 'dir_receipts_customers',
      label: 'Cash Receipts from Customers, Sales & Operating Revenues',
      labelHi: 'ग्राहकों एवं बिक्री से नकद/बैंक प्राप्तियाँ (Operating Receipts)',
      section: 'OPERATING',
      subGroup: 'Direct Operating',
      amount: directCashReceipts,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        [...cashLedgers, ...bankLedgers, ...debtorAccs].map((a) =>
          toLedgerRow(a, balancesMap, groups)
        )
      ),
      formulaHint:
        'Total Cash/UPI/Bank Sales plus Receipt Vouchers from Customers & Operating Income (excludes Loans/Capital/Asset sales).',
    },
    {
      id: 'dir_payments_suppliers',
      label: 'Cash Paid to Suppliers, Purchases & Operating Expenses',
      labelHi: 'आपूर्तिकर्ताओं, खरीद एवं परिचालन व्ययों का भुगतान (Operating Payments)',
      section: 'OPERATING',
      subGroup: 'Direct Operating',
      amount: directCashPaidOutflow,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        [...creditorAccs, ...dutiesTaxAccs, ...otherCurrentLiabAccs].map((a) =>
          toLedgerRow(a, balancesMap, groups)
        )
      ),
      formulaHint:
        'Total Cash/Bank Purchases plus Payment Vouchers for Vendors, GST, Salaries & Indirect Expenses.',
    },
    {
      id: 'dir_direct_taxes',
      label: 'Direct Taxes Paid (Income Tax / Advance Tax)',
      labelHi: 'प्रत्यक्ष कर भुगतान (Direct Taxes Paid)',
      section: 'OPERATING',
      subGroup: 'Direct Operating',
      amount: directTaxCashOutflow !== 0 ? directTaxCashOutflow : directTaxesPaidOutflow,
      drilldownKind: 'GROUP_LEDGERS',
      drilldownRows: filterActiveRows(
        [...taxExpenseAccs, ...directTaxAssetAccs, ...directTaxLiabAccs].map((a) =>
          toLedgerRow(a, balancesMap, groups)
        )
      ),
      formulaHint: 'Cash payments toward Income Tax, Advance Tax & Tax Provisions.',
    },
  ];

  // =========================================================================
  // 9. OPENING & CLOSING RECONCILIATION PROOF
  // =========================================================================
  const netChangeInCash = round2(
    netCashFromOperating + netCashFromInvesting + netCashFromFinancing
  );
  const expectedClosingCashAndBank = round2(openingCashAndBank + netChangeInCash);
  const variance = round2(closingCashAndBank - expectedClosingCashAndBank);
  const bsVariance = round2(closingCashAndBank - balanceSheetCashAndBank);
  const isReconciledWithBalanceSheet =
    Math.abs(variance) < 0.05 && Math.abs(bsVariance) < 0.05;

  // =========================================================================
  // 10. AI SMART CASH FLOW INSIGHTS
  // =========================================================================
  const cashConversionRatio =
    Math.abs(netProfitBeforeTax) > 1
      ? round2((netCashFromOperating / netProfitBeforeTax) * 100)
      : null;

  let healthStatus: CashFlowSmartInsights['operatingCashHealth']['status'] = 'MODERATE';
  let healthLabel = 'Balanced Operating Cash';
  let healthLabelHi = 'संतुलित परिचालन नकद प्रवाह';
  let healthSummary =
    'Operating activities are generating steady liquidity for day-to-day obligations.';
  let healthSummaryHi =
    'परिचालन गतिविधियाँ दैनिक व्यवसाय संचालन के लिए स्थिर तरलता प्रदान कर रही हैं।';

  if (netCashFromOperating < 0) {
    healthStatus = 'NEGATIVE';
    healthLabel = 'Operating Cash Burn';
    healthLabelHi = 'नकारात्मक परिचालन नकद प्रवाह';
    healthSummary =
      netProfitBeforeTax > 0
        ? `Books show ${formatCurrency(netProfitBeforeTax, currency)} profit before tax, yet Operating Cash Flow is ${formatCurrency(netCashFromOperating, currency)} due to working capital absorption.`
        : `Core operations consumed ${formatCurrency(Math.abs(netCashFromOperating), currency)} net cash in this period.`;
    healthSummaryHi =
      netProfitBeforeTax > 0
        ? `खातों में कर-पूर्व लाभ ${formatCurrency(netProfitBeforeTax, currency)} है, लेकिन कार्यशील पूंजी में नकदी फँसने से परिचालन कैश फ्लो ${formatCurrency(netCashFromOperating, currency)} है।`
        : `इस अवधि में मुख्य व्यापारिक संचालन में ${formatCurrency(Math.abs(netCashFromOperating), currency)} नकद खर्च हुआ।`;
  } else if (cashConversionRatio !== null && cashConversionRatio >= 90) {
    healthStatus = 'STRONG';
    healthLabel = 'Strong Cash Conversion';
    healthLabelHi = 'उत्कृष्ट नकद रूपांतरण';
    healthSummary = `${cashConversionRatio.toFixed(1)}% of Pre-Tax Profit converted into real Operating Cash (${formatCurrency(netCashFromOperating, currency)}).`;
    healthSummaryHi = `कर-पूर्व लाभ का ${cashConversionRatio.toFixed(1)}% वास्तविक परिचालन नकद (${formatCurrency(netCashFromOperating, currency)}) में परिवर्तित हुआ।`;
  } else if (cashConversionRatio !== null && cashConversionRatio < 50 && netProfitBeforeTax > 0) {
    healthStatus = 'STRAINED';
    healthLabel = 'Profit-to-Cash Lag';
    healthLabelHi = 'लाभ बनाम नकद अंतर';
    healthSummary = `Only ${cashConversionRatio.toFixed(1)}% of profit turned into cash; review receivables and stock holding.`;
    healthSummaryHi = `लाभ का केवल ${cashConversionRatio.toFixed(1)}% नकद में बदला; बकाया देनदार और स्टॉक की समीक्षा करें।`;
  } else if (netCashFromOperating > 0) {
    healthSummary = `Operations generated ${formatCurrency(netCashFromOperating, currency)} positive cash flow.`;
    healthSummaryHi = `संचालन से ${formatCurrency(netCashFromOperating, currency)} सकारात्मक नकद प्रवाह प्राप्त हुआ।`;
  }

  // Working capital blockage finder
  const wcBlockers = workingCapitalChanges
    .slice()
    .sort((a, b) => a.amount - b.amount); // most negative first (biggest cash drain)
  const topBlocker = wcBlockers[0];
  const largestBlockerAmount = topBlocker ? topBlocker.amount : 0;
  const largestBlockerLabel = topBlocker ? topBlocker.label : 'Working Capital';
  const largestBlockerLabelHi = topBlocker ? topBlocker.labelHi : 'कार्यशील पूंजी';

  let wcSummary = 'Working capital movements are broadly neutral.';
  let wcSummaryHi = 'कार्यशील पूंजी में बदलाव लगभग संतुलित हैं।';
  if (totalWcDelta < -0.05 && topBlocker) {
    wcSummary = `${formatCurrency(Math.abs(totalWcDelta), currency)} blocked in working capital — largest drag: ${topBlocker.label} (${formatCurrency(topBlocker.amount, currency)}).`;
    wcSummaryHi = `कार्यशील पूंजी में ${formatCurrency(Math.abs(totalWcDelta), currency)} अवरुद्ध हैं — मुख्य कारण: ${topBlocker.labelHi} (${formatCurrency(topBlocker.amount, currency)})।`;
  } else if (totalWcDelta > 0.05) {
    const topReleaser = wcBlockers[wcBlockers.length - 1];
    wcSummary = `${formatCurrency(totalWcDelta, currency)} cash released from working capital${topReleaser ? `, led by ${topReleaser.label}` : ''}.`;
    wcSummaryHi = `कार्यशील पूंजी से ${formatCurrency(totalWcDelta, currency)} नकदी मुक्त हुई${topReleaser ? ` (प्रमुख: ${topReleaser.labelHi})` : ''}।`;
  }

  // Free Cash Flow = Operating Cash Flow - CapEx outflow
  const capexAbs = Math.abs(Math.min(0, purchaseOfFixedAssetsOutflow));
  const freeCashFlowAmount = round2(netCashFromOperating - capexAbs);
  const fcfSummary =
    capexAbs > 0.05
      ? `Free Cash Flow is ${formatCurrency(freeCashFlowAmount, currency)} after ${formatCurrency(capexAbs, currency)} CapEx.`
      : `Free Cash Flow equals Operating Cash (${formatCurrency(freeCashFlowAmount, currency)}) with zero CapEx.`;
  const fcfSummaryHi =
    capexAbs > 0.05
      ? `${formatCurrency(capexAbs, currency)} पूंजीगत व्यय (CapEx) के बाद फ्री कैश फ्लो ${formatCurrency(freeCashFlowAmount, currency)} है।`
      : `बिना किसी CapEx के फ्री कैश फ्लो ${formatCurrency(freeCashFlowAmount, currency)} है।`;

  const narrativeBullets: CashFlowSmartInsights['narrativeBullets'] = [
    {
      severity: netCashFromOperating >= 0 ? 'emerald' : 'rose',
      text: healthSummary,
      textHi: healthSummaryHi,
    },
    {
      severity: totalWcDelta >= 0 ? 'indigo' : 'amber',
      text: wcSummary,
      textHi: wcSummaryHi,
    },
    {
      severity: freeCashFlowAmount >= 0 ? 'emerald' : 'amber',
      text: fcfSummary,
      textHi: fcfSummaryHi,
    },
  ];

  return {
    indirect: {
      netProfitAfterTax: periodNetProfitAfterTax,
      netProfitBeforeTax,
      pnlRows: filterActiveRows(pnlAccounts.map((a) => toLedgerRow(a, balancesMap, groups))),
      nonCashAdjustments,
      operatingProfitBeforeWC,
      workingCapitalChanges,
      cashGeneratedFromOperations,
      directTaxesPaid: directTaxesPaidOutflow,
      directTaxesRows: filterActiveRows(
        [...taxExpenseAccs, ...directTaxAssetAccs, ...directTaxLiabAccs].map((a) =>
          toLedgerRow(a, balancesMap, groups)
        )
      ),
      netCashFromOperating,
    },
    direct: {
      items: [
        ...directItems,
        ...(Math.abs(nonCashReclassAdjustment) > 0.05
          ? [
              {
                id: 'dir_reclass_adj',
                label: 'Non-Cash Credit / Inter-Activity Timing Reconciliation',
                labelHi: 'गैर-नकद / अंतर-गतिविधि समय समायोजन',
                section: 'OPERATING' as const,
                subGroup: 'Reconciliation',
                amount: nonCashReclassAdjustment,
                drilldownKind: 'GROUP_LEDGERS' as const,
                drilldownRows: [],
                formulaHint:
                  'Reconciles Direct cash receipts/payments with AS-3 Operating Cash where Fixed Assets or Loans were adjusted via non-cash Journals.',
              },
            ]
          : []),
      ],
      cashReceiptsFromCustomers: directCashReceipts,
      cashPaidToSuppliersAndExpenses: directCashPaidOutflow,
      directTaxesPaid: directTaxCashOutflow !== 0 ? directTaxCashOutflow : directTaxesPaidOutflow,
      nonCashReclassAdjustment,
      netCashFromOperating,
    },
    investing: {
      items: investingItems,
      capexOutflow: purchaseOfFixedAssetsOutflow,
      assetAndInvestmentSalesInflow: combinedSaleAssetInvInflow,
      investmentPurchaseOutflow,
      interestDividendInflow: round2(investingIncome),
      netCashFromInvesting,
    },
    financing: {
      items: financingItems,
      capitalIntroduced,
      drawingsAndDividends,
      loanProceeds,
      loanRepayments,
      financeCostsPaid,
      netCashFromFinancing,
    },
    reconciliation: {
      netChangeInCash,
      openingCashInHand,
      openingBankBalances,
      openingCashAndBank,
      expectedClosingCashAndBank,
      closingCashInHand,
      closingBankBalances,
      closingCashAndBank,
      balanceSheetCashAndBank,
      variance,
      bsVariance,
      isReconciledWithBalanceSheet,
      cashAndBankLedgers: cashBankReconciliationRows,
      contraVolume: round2(contraVolume),
    },
    insights: {
      operatingCashHealth: {
        status: healthStatus,
        label: healthLabel,
        labelHi: healthLabelHi,
        cashConversionRatio,
        summary: healthSummary,
        summaryHi: healthSummaryHi,
      },
      workingCapitalBlockage: {
        netWorkingCapitalChange: totalWcDelta,
        largestBlockerLabel,
        largestBlockerLabelHi,
        largestBlockerAmount,
        summary: wcSummary,
        summaryHi: wcSummaryHi,
      },
      freeCashFlow: {
        amount: freeCashFlowAmount,
        operatingCash: netCashFromOperating,
        capex: capexAbs,
        summary: fcfSummary,
        summaryHi: fcfSummaryHi,
      },
      narrativeBullets,
    },
    summary: {
      operatingCash: netCashFromOperating,
      investingCash: netCashFromInvesting,
      financingCash: netCashFromFinancing,
      netCashFlow: netChangeInCash,
      openingStock,
      closingStock,
    },
  };
}

/**
 * Formats currency per CA / AS-3 presentation: outflows in parentheses `(₹1,25,000.00)`.
 */
export function formatCashFlowAmount(amount: number, currency: Currency = 'INR'): string {
  const val = round2(amount);
  if (val < -0.005) {
    return `(${formatCurrency(Math.abs(val), currency)})`;
  }
  return formatCurrency(Math.abs(val) < 0.005 ? 0 : val, currency);
}

/**
 * Builds a pure-numeric multi-sheet Excel Workbook for the Cash Flow Statement (AS-3 / Ind AS-7).
 */
export function buildCashFlowExcelWorkbook(
  cf: CashFlowStatementResult,
  company: CompanyDetails,
  periodLabel: string,
  generatedAt: string = new Date().toISOString().replace('T', ' ').slice(0, 19)
): XLSX.WorkBook {
  const companyLine = getSafeCompanyDisplayName(company);
  const gstinLine = `GSTIN: ${company?.gstin || 'Unregistered'} | PAN: ${company?.pan || 'N/A'} | Currency: ${company?.currency || 'INR'}`;
  const wb = XLSX.utils.book_new();

  const makeSheet = (reportTitle: string, headers: string[], rows: (string | number)[][]) => {
    const cleanRows = rows.map((r) =>
      r.map((val) => (typeof val === 'number' ? round2(val) : (val ?? '')))
    );
    const aoa: (string | number)[][] = [
      [companyLine],
      [gstinLine],
      [`Report: ${reportTitle} | Period: ${periodLabel}`],
      [`Generated: ${generatedAt}`],
      [],
      headers,
      ...cleanRows,
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = headers.map((h, idx) => {
      const maxLen = Math.max(h.length, ...cleanRows.map((r) => String(r[idx] ?? '').length));
      return { wch: Math.min(Math.max(maxLen + 3, 14), 56) };
    });
    return ws;
  };

  // Sheet 1: AS-3 Indirect Cash Flow Statement
  const indirectHeaders = ['Section', 'Particulars (AS-3 / Ind AS-7 Indirect Method)', 'Sub-Classification', 'Amount'];
  const indirectRows: (string | number)[][] = [
    ['A. OPERATING', 'Cash Flow from Operating Activities (Indirect Method)', 'Section Header', ''],
    ['A. OPERATING', 'Net Profit Before Tax', 'Profit Base', round2(cf.indirect.netProfitBeforeTax)],
    ...cf.indirect.nonCashAdjustments.map((item) => [
      'A. OPERATING',
      item.label,
      item.subGroup,
      round2(item.amount),
    ]),
    ['A. OPERATING', 'Operating Profit before Working Capital Changes', 'Subtotal', round2(cf.indirect.operatingProfitBeforeWC)],
    ...cf.indirect.workingCapitalChanges.map((item) => [
      'A. OPERATING',
      item.label,
      item.subGroup,
      round2(item.amount),
    ]),
    ['A. OPERATING', 'Cash Generated from Operations', 'Subtotal', round2(cf.indirect.cashGeneratedFromOperations)],
    ['A. OPERATING', 'Less: Direct Taxes Paid (Net)', 'Taxes Paid', round2(cf.indirect.directTaxesPaid)],
    ['A. OPERATING', 'Net Cash Flow from Operating Activities (A)', 'Section Total', round2(cf.indirect.netCashFromOperating)],
    ['', '', '', ''],
    ['B. INVESTING', 'Cash Flow from Investing Activities', 'Section Header', ''],
    ...cf.investing.items.map((item) => [
      'B. INVESTING',
      item.label,
      item.subGroup,
      round2(item.amount),
    ]),
    ['B. INVESTING', 'Net Cash Flow from Investing Activities (B)', 'Section Total', round2(cf.investing.netCashFromInvesting)],
    ['', '', '', ''],
    ['C. FINANCING', 'Cash Flow from Financing Activities', 'Section Header', ''],
    ...cf.financing.items.map((item) => [
      'C. FINANCING',
      item.label,
      item.subGroup,
      round2(item.amount),
    ]),
    ['C. FINANCING', 'Net Cash Flow from Financing Activities (C)', 'Section Total', round2(cf.financing.netCashFromFinancing)],
    ['', '', '', ''],
    ['RECONCILIATION', 'Net Increase / (Decrease) in Cash & Cash Equivalents (A + B + C)', 'Summary', round2(cf.reconciliation.netChangeInCash)],
    ['RECONCILIATION', 'Add: Opening Cash & Bank Balances (Cash-in-Hand + Banks)', 'Opening Cash', round2(cf.reconciliation.openingCashAndBank)],
    ['RECONCILIATION', 'Equals: Closing Cash & Bank Balances (As per Cash Flow)', 'Closing Cash', round2(cf.reconciliation.closingCashAndBank)],
    ['RECONCILIATION', 'Balance Sheet Closing Cash & Bank Total (Verification)', 'BS Tie-Out', round2(cf.reconciliation.balanceSheetCashAndBank)],
    ['RECONCILIATION', 'Reconciliation Status', cf.reconciliation.isReconciledWithBalanceSheet ? 'Reconciled with Balance Sheet' : 'Variance Detected', round2(cf.reconciliation.variance)],
  ];
  XLSX.utils.book_append_sheet(
    wb,
    makeSheet('Cash Flow Statement (AS-3 / Ind AS-7 Indirect)', indirectHeaders, indirectRows),
    'Cash_Flow_Indirect_AS3'
  );

  // Sheet 2: Direct Summary Cash Flow Statement
  const directRows: (string | number)[][] = [
    ['A. OPERATING (DIRECT)', 'Cash Flow from Operating Activities (Direct Summary)', 'Section Header', ''],
    ...cf.direct.items.map((item) => [
      'A. OPERATING (DIRECT)',
      item.label,
      item.subGroup,
      round2(item.amount),
    ]),
    ['A. OPERATING (DIRECT)', 'Net Cash Flow from Operating Activities (A)', 'Section Total', round2(cf.direct.netCashFromOperating)],
    ['', '', '', ''],
    ['B. INVESTING', 'Net Cash Flow from Investing Activities (B)', 'Section Total', round2(cf.investing.netCashFromInvesting)],
    ['C. FINANCING', 'Net Cash Flow from Financing Activities (C)', 'Section Total', round2(cf.financing.netCashFromFinancing)],
    ['RECONCILIATION', 'Net Change in Cash & Cash Equivalents (A + B + C)', 'Summary', round2(cf.reconciliation.netChangeInCash)],
    ['RECONCILIATION', 'Add: Opening Cash & Bank Balances', 'Opening Cash', round2(cf.reconciliation.openingCashAndBank)],
    ['RECONCILIATION', 'Equals: Closing Cash & Bank Balances', 'Closing Cash', round2(cf.reconciliation.closingCashAndBank)],
  ];
  XLSX.utils.book_append_sheet(
    wb,
    makeSheet('Cash Flow Statement (Direct Summary)', indirectHeaders, directRows),
    'Cash_Flow_Direct_Summary'
  );

  // Sheet 3: Cash & Bank Reconciliation Schedule
  const cbHeaders = ['Code', 'Cash / Bank Ledger Name', 'Type', 'Opening Balance', 'Total Receipts (Dr)', 'Total Payments (Cr)', 'Closing Balance'];
  const cbRows: (string | number)[][] = cf.reconciliation.cashAndBankLedgers.map((row) => [
    row.account.code || '',
    row.account.name,
    row.kind === 'CASH' ? 'Cash-in-Hand' : 'Bank Account',
    round2(row.openingSigned),
    round2(row.periodReceipts),
    round2(row.periodPayments),
    round2(row.closingSigned),
  ]);
  cbRows.push([
    '',
    'TOTAL CASH & CASH EQUIVALENTS',
    '',
    round2(cf.reconciliation.openingCashAndBank),
    round2(cf.reconciliation.cashAndBankLedgers.reduce((s, r) => s + r.periodReceipts, 0)),
    round2(cf.reconciliation.cashAndBankLedgers.reduce((s, r) => s + r.periodPayments, 0)),
    round2(cf.reconciliation.closingCashAndBank),
  ]);
  XLSX.utils.book_append_sheet(
    wb,
    makeSheet('Opening & Closing Cash & Bank Reconciliation', cbHeaders, cbRows),
    'Cash_Bank_Reconciliation'
  );

  return wb;
}

/**
 * Generates A4 Print-Ready CA Format HTML for Cash Flow Statement (AS-3 / Ind AS-7).
 */
export function buildCashFlowPrintBodyHtml(
  cf: CashFlowStatementResult,
  data: AppData,
  periodLabel: string,
  method: 'INDIRECT' | 'DIRECT' = 'INDIRECT',
  isHindi: boolean = false
): string {
  const currency = data.company?.currency || 'INR';

  const renderSectionRows = (items: CashFlowLineItem[]) =>
    items
      .map(
        (item) => `
        <tr>
          <td style="padding-left: 18px;">${escapePrintHtml(isHindi ? item.labelHi : item.label)}</td>
          <td style="text-align: right; color: ${item.amount < -0.005 ? '#b91c1c' : '#0f172a'};" class="mono">${escapePrintHtml(formatCashFlowAmount(item.amount, currency))}</td>
        </tr>
      `
      )
      .join('');

  const operatingHtml =
    method === 'INDIRECT'
      ? `
      <tr style="font-weight: bold; background: #f8fafc;">
        <td>${isHindi ? 'कर-पूर्व शुद्ध लाभ (Net Profit Before Tax)' : 'Net Profit Before Tax'}</td>
        <td style="text-align: right;" class="mono">${escapePrintHtml(formatCashFlowAmount(cf.indirect.netProfitBeforeTax, currency))}</td>
      </tr>
      <tr>
        <td colspan="2" style="font-weight: bold; color: #334155; background: #f8fafc;">${isHindi ? 'गैर-नकद एवं गैर-परिचालन समायोजन (Adjustments):' : 'Adjustments for Non-Cash & Non-Operating Items:'}</td>
      </tr>
      ${renderSectionRows(cf.indirect.nonCashAdjustments)}
      <tr style="font-weight: bold; background: #f1f5f9;">
        <td>${isHindi ? 'कार्यशील पूंजी परिवर्तन से पूर्व परिचालन लाभ' : 'Operating Profit before Working Capital Changes'}</td>
        <td style="text-align: right;" class="mono">${escapePrintHtml(formatCashFlowAmount(cf.indirect.operatingProfitBeforeWC, currency))}</td>
      </tr>
      <tr>
        <td colspan="2" style="font-weight: bold; color: #334155; background: #f8fafc;">${isHindi ? 'कार्यशील पूंजी में परिवर्तन (Working Capital Changes):' : 'Working Capital Changes:'}</td>
      </tr>
      ${renderSectionRows(cf.indirect.workingCapitalChanges)}
      <tr style="font-weight: bold; background: #f1f5f9;">
        <td>${isHindi ? 'परिचालन से उत्पन्न नकदी (Cash Generated from Operations)' : 'Cash Generated from Operations'}</td>
        <td style="text-align: right;" class="mono">${escapePrintHtml(formatCashFlowAmount(cf.indirect.cashGeneratedFromOperations, currency))}</td>
      </tr>
      <tr>
        <td style="padding-left: 18px;">${isHindi ? 'घटाएँ: प्रत्यक्ष कर भुगतान (Direct Taxes Paid)' : 'Less: Direct Taxes Paid (Net)'}</td>
        <td style="text-align: right; color: ${cf.indirect.directTaxesPaid < -0.005 ? '#b91c1c' : '#0f172a'};" class="mono">${escapePrintHtml(formatCashFlowAmount(cf.indirect.directTaxesPaid, currency))}</td>
      </tr>
    `
      : renderSectionRows(cf.direct.items);

  return `
    <div style="margin-bottom: 10px; font-size: 11px; color: #475569;">
      <b>Method:</b> ${method === 'INDIRECT' ? 'AS-3 / Ind AS-7 Indirect Method' : 'AS-3 Direct Summary Method'} |
      <b>Period:</b> ${escapePrintHtml(periodLabel)}
    </div>

    <table class="grid-table">
      <thead>
        <tr>
          <th style="width: 75%;">${isHindi ? 'विवरण (Particulars — AS-3 / Ind AS-7 प्रारूप)' : 'Particulars (AS-3 / Ind AS-7 Compliant)'}</th>
          <th style="width: 25%; text-align: right;">${isHindi ? `राशि (${escapePrintHtml(currency)})` : `Amount (${escapePrintHtml(currency)})`}</th>
        </tr>
      </thead>
      <tbody>
        <tr style="background: #e0e7ff; font-weight: bold; color: #1e1b4b;">
          <td colspan="2">A. ${isHindi ? 'परिचालन गतिविधियों से नकद प्रवाह (Cash Flow from Operating Activities)' : 'CASH FLOW FROM OPERATING ACTIVITIES'}</td>
        </tr>
        ${operatingHtml}
        <tr class="total-row">
          <td><b>${isHindi ? 'परिचालन से शुद्ध नकद प्रवाह (A)' : 'Net Cash Flow from Operating Activities (A)'}</b></td>
          <td style="text-align: right; color: ${cf.indirect.netCashFromOperating >= 0 ? '#15803d' : '#b91c1c'};" class="mono"><b>${escapePrintHtml(formatCashFlowAmount(cf.indirect.netCashFromOperating, currency))}</b></td>
        </tr>

        <tr style="background: #e0e7ff; font-weight: bold; color: #1e1b4b;">
          <td colspan="2">B. ${isHindi ? 'निवेश गतिविधियों से नकद प्रवाह (Cash Flow from Investing Activities)' : 'CASH FLOW FROM INVESTING ACTIVITIES'}</td>
        </tr>
        ${renderSectionRows(cf.investing.items)}
        <tr class="total-row">
          <td><b>${isHindi ? 'निवेश से शुद्ध नकद प्रवाह (B)' : 'Net Cash Flow from Investing Activities (B)'}</b></td>
          <td style="text-align: right; color: ${cf.investing.netCashFromInvesting >= 0 ? '#15803d' : '#b91c1c'};" class="mono"><b>${escapePrintHtml(formatCashFlowAmount(cf.investing.netCashFromInvesting, currency))}</b></td>
        </tr>

        <tr style="background: #e0e7ff; font-weight: bold; color: #1e1b4b;">
          <td colspan="2">C. ${isHindi ? 'वित्तपोषण गतिविधियों से नकद प्रवाह (Cash Flow from Financing Activities)' : 'CASH FLOW FROM FINANCING ACTIVITIES'}</td>
        </tr>
        ${renderSectionRows(cf.financing.items)}
        <tr class="total-row">
          <td><b>${isHindi ? 'वित्तपोषण से शुद्ध नकद प्रवाह (C)' : 'Net Cash Flow from Financing Activities (C)'}</b></td>
          <td style="text-align: right; color: ${cf.financing.netCashFromFinancing >= 0 ? '#15803d' : '#b91c1c'};" class="mono"><b>${escapePrintHtml(formatCashFlowAmount(cf.financing.netCashFromFinancing, currency))}</b></td>
        </tr>

        <tr style="background: #f1f5f9; font-weight: bold;">
          <td>${isHindi ? 'नकद व नकद समकक्ष में शुद्ध वृद्धि / (कमी) (A + B + C)' : 'Net Increase / (Decrease) in Cash & Cash Equivalents (A + B + C)'}</td>
          <td style="text-align: right;" class="mono">${escapePrintHtml(formatCashFlowAmount(cf.reconciliation.netChangeInCash, currency))}</td>
        </tr>
        <tr>
          <td>${isHindi ? 'जोड़ें: प्रारंभिक नकद एवं बैंक शेष (Cash-in-Hand + All Banks)' : 'Add: Opening Cash & Bank Balances (Cash-in-Hand + All Bank Accounts)'}</td>
          <td style="text-align: right;" class="mono">${escapePrintHtml(formatCashFlowAmount(cf.reconciliation.openingCashAndBank, currency))}</td>
        </tr>
        <tr class="total-row">
          <td><b>${isHindi ? 'बराबर: अंतिम नकद एवं बैंक शेष (Closing Cash & Bank Balances)' : 'Equals: Closing Cash & Bank Balances'}</b></td>
          <td style="text-align: right; color: #15803d;" class="mono"><b>${escapePrintHtml(formatCashFlowAmount(cf.reconciliation.closingCashAndBank, currency))}</b></td>
        </tr>
      </tbody>
    </table>

    <div style="margin-top: 10px; padding: 8px 12px; background: ${cf.reconciliation.isReconciledWithBalanceSheet ? '#f0fdf4' : '#fffbeb'}; border: 1px solid ${cf.reconciliation.isReconciledWithBalanceSheet ? '#bbf7d0' : '#fde68a'}; border-radius: 6px; font-size: 10.5px; color: ${cf.reconciliation.isReconciledWithBalanceSheet ? '#166534' : '#92400e'}; font-weight: bold; display: flex; justify-content: space-between;">
      <span>${
        cf.reconciliation.isReconciledWithBalanceSheet
          ? 'Reconciled with Balance Sheet — Opening Cash & Bank + (A + B + C) matches Balance Sheet Closing Cash & Bank 100%.'
          : `Reconciliation Check Variance: ${escapePrintHtml(formatCurrency(Math.abs(cf.reconciliation.variance), currency))}`
      }</span>
      <span class="mono">BS Closing Cash & Bank: ${escapePrintHtml(formatCurrency(cf.reconciliation.balanceSheetCashAndBank, currency))}</span>
    </div>

    ${
      cf.reconciliation.cashAndBankLedgers.length > 0
        ? `
      <div style="margin-top: 12px; font-size: 10.5px; font-weight: bold; color: #1e3a8a;">
        ${isHindi ? 'नकद व बैंक खाता-वार समाधान विवरण (Cash & Bank Balances Schedule)' : 'Cash & Bank Balances Schedule (Opening vs Closing)'}
      </div>
      <table class="grid-table" style="margin-top: 4px; font-size: 9.5px;">
        <thead>
          <tr>
            <th>Ledger Name</th>
            <th>Type</th>
            <th style="text-align: right;">Opening</th>
            <th style="text-align: right;">Receipts (Dr)</th>
            <th style="text-align: right;">Payments (Cr)</th>
            <th style="text-align: right;">Closing</th>
          </tr>
        </thead>
        <tbody>
          ${cf.reconciliation.cashAndBankLedgers
            .map(
              (r) => `
              <tr>
                <td>${escapePrintHtml(r.account.name)}</td>
                <td>${r.kind === 'CASH' ? 'Cash-in-Hand' : 'Bank Account'}</td>
                <td style="text-align: right;" class="mono">${escapePrintHtml(formatCashFlowAmount(r.openingSigned, currency))}</td>
                <td style="text-align: right;" class="mono">${escapePrintHtml(formatCurrency(r.periodReceipts, currency))}</td>
                <td style="text-align: right;" class="mono">${escapePrintHtml(formatCurrency(r.periodPayments, currency))}</td>
                <td style="text-align: right; font-weight: bold;" class="mono">${escapePrintHtml(formatCashFlowAmount(r.closingSigned, currency))}</td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    `
        : ''
    }
  `;
}

export function buildStandaloneCashFlowHtmlDocument(
  cf: CashFlowStatementResult,
  data: AppData,
  periodLabel: string,
  method: 'INDIRECT' | 'DIRECT' = 'INDIRECT',
  isHindi: boolean = false
): string {
  const company = data.company;
  const currency = company?.currency || 'INR';
  const bodyHtml = buildCashFlowPrintBodyHtml(cf, data, periodLabel, method, isHindi);
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>Cash Flow Statement (AS-3) - ${escapePrintHtml(getSafeCompanyDisplayName(company))}</title>
    <style>
      @page { size: A4 portrait; margin: 12mm 12mm; }
      body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 24px; color: #0f172a; background: #ffffff; line-height: 1.4; font-size: 11px; }
      .header { border-bottom: 2px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
      .company-title { font-size: 18px; font-weight: 800; color: #1e3a8a; margin: 0; text-transform: uppercase; }
      .company-sub { font-size: 10px; color: #475569; margin-top: 2px; }
      .report-title { font-size: 13px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; text-align: right; }
      .grid-table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10.5px; }
      .grid-table th { background-color: #1e293b; color: #ffffff; font-weight: 700; text-align: left; padding: 6px 8px; border: 1px solid #cbd5e1; }
      .grid-table td { padding: 5px 8px; border: 1px solid #cbd5e1; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
      .total-row { background-color: #e2e8f0; font-weight: bold; border-top: 2px solid #475569; }
      .footer { margin-top: 32px; border-top: 1px solid #cbd5e1; padding-top: 12px; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; }
      .sig-box { text-align: center; width: 170px; }
      .sig-line { border-bottom: 1px solid #94a3b8; height: 34px; margin-bottom: 4px; }
      @media print { body { padding: 0; } }
    </style>
  </head>
  <body>
    <div class="header">
      <div>
        <h1 class="company-title">${escapePrintHtml(getSafeCompanyDisplayName(company))}</h1>
        <div class="company-sub">${escapePrintHtml(formatCompanyFullAddress(company) || company?.address || '')}</div>
        <div class="company-sub">GSTIN: ${escapePrintHtml(company?.gstin || 'URP')} | PAN: ${escapePrintHtml(company?.pan || 'N/A')}${formatCompanyContactLine(company, ' | ') ? ` | ${escapePrintHtml(formatCompanyContactLine(company, ' | '))}` : ''}</div>
      </div>
      <div>
        <div class="report-title">${isHindi ? 'नकद प्रवाह विवरण (AS-3 / Ind AS-7)' : 'CASH FLOW STATEMENT (AS-3 / IND AS-7)'}</div>
        <div class="company-sub" style="text-align: right;">Period: <b>${escapePrintHtml(periodLabel)}</b></div>
        <div class="company-sub" style="text-align: right;">Currency: ${escapePrintHtml(currency)}</div>
      </div>
    </div>
    ${bodyHtml}
    <div class="footer">
      <div class="sig-box"><div class="sig-line"></div><span>Prepared By Accountant</span></div>
      <div class="sig-box"><div class="sig-line"></div><span>Statutory Auditor / CA</span></div>
      <div class="sig-box"><div class="sig-line"></div><span><b>For ${escapePrintHtml(getSafeCompanyDisplayName(company))}</b><br/>Authorized Signatory</span></div>
    </div>
  </body>
</html>`;
}
