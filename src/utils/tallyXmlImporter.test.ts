import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeTallyCompanyInfoSafely, parseTallyXmlString, TallyImportOptions } from './tallyXmlImporter';
import {
  DEFAULT_GUID_FALLBACK_COMPANY_NAME,
  getSafeCompanyDisplayName,
  isUuidOrGuidCompanyName,
} from './companyProfile';
import {
  auditBooksZeroDifference,
  calculateAccountBalances,
  calculateClosingStock,
  getEffectiveAccountCategory,
  getEffectiveOpeningStock,
  getFinancialSummary,
  getItemClosingStockValue,
  getSignedLedgerAmount,
  isDirectExpenseLedger,
  isDirectRevenueLedger,
  isNonCurrentLiabilityLedger,
} from './accounting';
import { filterAppDataByFinancialYear } from './fiscalYear';
import { calculateInventoryValuationReport } from './inventoryValuation';
import { buildPeriodicFinancialBreakdown } from './periodicReports';
import { createDefaultChartOfAccounts } from './storage';
import { initialSampleData } from '../data/sampleData';
import { AppData } from '../types';

/**
 * Minimal Node-compatible XML DOMParser shim covering the exact Element API used by tallyXmlImporter.
 */
class MiniXmlElement {
  tagName: string;
  children: MiniXmlElement[] = [];
  attrs: Map<string, string> = new Map();
  textParts: string[] = [];

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? this.attrs.get(name.toUpperCase()) ?? this.attrs.get(name.toLowerCase()) ?? null;
  }

  get textContent(): string {
    if (this.children.length === 0) return this.textParts.join('');
    let out = this.textParts.join('');
    for (const c of this.children) {
      out += c.textContent;
    }
    return out;
  }

  getElementsByTagName(tag: string): MiniXmlElement[] {
    const upper = tag.toUpperCase();
    const res: MiniXmlElement[] = [];
    const walk = (node: MiniXmlElement) => {
      for (const child of node.children) {
        if (upper === '*' || child.tagName.toUpperCase() === upper) {
          res.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return res;
  }
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function installMiniDomParser() {
  if ((globalThis as any).DOMParser) return;
  (globalThis as any).DOMParser = class {
    parseFromString(xmlStr: string) {
      const cleaned = xmlStr
        .replace(/<\?[\s\S]*?\?>/g, '')
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner) =>
          inner.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        );
      const rootWrapper = new MiniXmlElement('__ROOT__');
      const stack: MiniXmlElement[] = [rootWrapper];
      const tagRe = /<\/?([A-Za-z0-9_.:-]+)([^>]*)>/g;
      let lastIdx = 0;
      let match: RegExpExecArray | null;

      while ((match = tagRe.exec(cleaned)) !== null) {
        if (match.index > lastIdx) {
          const textSlice = cleaned.slice(lastIdx, match.index);
          if (textSlice) {
            stack[stack.length - 1].textParts.push(decodeXmlEntities(textSlice));
          }
        }
        lastIdx = tagRe.lastIndex;
        const fullTag = match[0];
        const tagName = match[1];
        const attrRaw = match[2] || '';

        if (fullTag.startsWith('</')) {
          if (stack.length > 1 && stack[stack.length - 1].tagName.toUpperCase() === tagName.toUpperCase()) {
            stack.pop();
          }
          continue;
        }

        const el = new MiniXmlElement(tagName);
        const attrRe = /([A-Za-z0-9_.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let am: RegExpExecArray | null;
        while ((am = attrRe.exec(attrRaw)) !== null) {
          el.attrs.set(am[1], decodeXmlEntities(am[2] ?? am[3] ?? ''));
        }

        stack[stack.length - 1].children.push(el);
        const selfClosing = attrRaw.trimEnd().endsWith('/');
        if (!selfClosing) {
          stack.push(el);
        }
      }

      const documentElement = rootWrapper.children[0] || null;
      return {
        documentElement,
        getElementsByTagName: (tag: string) =>
          documentElement ? documentElement.getElementsByTagName(tag) : [],
      };
    }
  };
}

installMiniDomParser();

const FULL_IMPORT_OPTS: TallyImportOptions = {
  skipDuplicates: true,
  updateCompanyInfo: true,
  includeAccounts: true,
  includeParties: true,
  includeItems: true,
  includeSales: true,
  includePurchases: true,
  includeVouchers: true,
  includeNotes: true,
};

function makeEmptyBaseData(): AppData {
  return {
    ...initialSampleData,
    company: {
      ...initialSampleData.company,
      financialYearStart: '2025-04-01',
      booksBeginningFrom: '2025-04-01',
    },
    accounts: createDefaultChartOfAccounts().map((a) => ({ ...a, openingBalance: 0 })),
    parties: [],
    items: [],
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
    bankStatements: [],
  };
}

function applyResultToAppData(base: AppData, res: ReturnType<typeof parseTallyXmlString>): AppData {
  let accounts = [...base.accounts, ...res.accounts];
  if (res.accountOpeningUpdates && res.accountOpeningUpdates.length > 0) {
    const updMap = new Map(res.accountOpeningUpdates.map((u) => [u.id, u]));
    accounts = accounts.map((a) => {
      const u = updMap.get(a.id);
      return u ? { ...a, openingBalance: u.openingBalance, balanceType: u.balanceType } : a;
    });
  }
  if (res.accountMetaUpdates && res.accountMetaUpdates.length > 0) {
    const metaMap = new Map(res.accountMetaUpdates.map((u) => [u.id, u]));
    accounts = accounts.map((a) => {
      const m = metaMap.get(a.id);
      return m ? { ...a, category: m.category, subCategory: m.subCategory, mainGroup: m.mainGroup, parentGroupId: m.parentGroupId } : a;
    });
  }
  let items = [...base.items, ...res.items];
  if (res.itemStockUpdates && res.itemStockUpdates.length > 0) {
    const itemUpdMap = new Map(res.itemStockUpdates.map((u) => [u.itemId, u]));
    items = items.map((i) => {
      const upd = itemUpdMap.get(i.id);
      if (!upd) return i;
      const delta = Number(upd.qtyDelta) || 0;
      const nextStock =
        upd.importedClosingQty !== undefined && delta === 0
          ? upd.importedClosingQty
          : Math.round(((Number(i.currentStock) || 0) + delta) * 1000) / 1000;
      const hasNewPur = upd.purchasePrice !== undefined && upd.purchasePrice > 0;
      const nextPurchase = hasNewPur ? upd.purchasePrice! : i.purchasePrice;
      const updatedItem = {
        ...i,
        currentStock: nextStock,
        purchasePrice: nextPurchase,
        ...(hasNewPur ? { importedPurchasePrice: nextPurchase } : {}),
        ...(upd.openingStock !== undefined ? { openingStock: upd.openingStock } : {}),
        ...(upd.openingStockValue !== undefined ? { openingStockValue: upd.openingStockValue } : {}),
        ...(upd.closingStockValue !== undefined ? { closingStockValue: upd.closingStockValue } : {}),
        ...(upd.importedClosingQty !== undefined ? { importedClosingQty: upd.importedClosingQty } : {}),
      };
      if (upd.clearClosingStockValue && upd.closingStockValue === undefined) {
        delete updatedItem.closingStockValue;
        delete updatedItem.importedClosingQty;
      }
      return updatedItem;
    });
  }
  return {
    ...base,
    company: { ...base.company, ...(res.companyInfo || {}) },
    accountGroups: [...(base.accountGroups || []), ...(res.accountGroups || [])],
    accounts,
    parties: [...base.parties, ...res.parties],
    items,
    invoices: [...base.invoices, ...res.invoices],
    purchaseInvoices: [...base.purchaseInvoices, ...res.purchaseInvoices],
    vouchers: [...base.vouchers, ...res.vouchers],
    debitCreditNotes: [...base.debitCreditNotes, ...res.debitCreditNotes],
  };
}

test('preserves exact StockItem Opening/Closing stock value and avoids double-counting vouchers', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDESC><STATICVARIABLES><SVCURRENTCOMPANY>Apex Traders</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <STOCKITEM NAME="Premium Widget">
                <NAME>Premium Widget</NAME>
                <BASEUNITS>Pcs</BASEUNITS>
                <OPENINGBALANCE>100 Pcs</OPENINGBALANCE>
                <OPENINGVALUE>-50000.00</OPENINGVALUE>
                <CLOSINGBALANCE>80 Pcs</CLOSINGBALANCE>
                <CLOSINGVALUE>-44000.00</CLOSINGVALUE>
              </STOCKITEM>
              <STOCKITEM NAME="Spare Part">
                <NAME>Spare Part</NAME>
                <BASEUNITS>Nos</BASEUNITS>
                <BATCHALLOCATIONS.LIST>
                  <CLOSINGBALANCE>25 Nos</CLOSINGBALANCE>
                  <CLOSINGVALUE>-12500.50</CLOSINGVALUE>
                </BATCHALLOCATIONS.LIST>
              </STOCKITEM>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].openingStock, 100);
  assert.equal(res.items[0].currentStock, 80);
  assert.equal(res.items[0].closingStockValue, 44000);
  assert.equal(res.items[1].currentStock, 25);
  assert.equal(res.items[1].closingStockValue, 12500.5);

  const updated = applyResultToAppData(base, res);
  assert.equal(getEffectiveOpeningStock(updated), 50000);
  assert.equal(calculateClosingStock(updated), 56500.5);
});

test('imports Sales, Purchase with Freight Inward, Trade Discount, and Contra with balanced Trial Balance Dr === Cr', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <LEDGER NAME="HDFC Bank">
                <NAME>HDFC Bank</NAME>
                <PARENT>Bank Accounts</PARENT>
                <OPENINGBALANCE>-250000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Capital Account">
                <NAME>Capital Account</NAME>
                <PARENT>Capital Account</PARENT>
                <OPENINGBALANCE>350000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Freight Inward">
                <NAME>Freight Inward</NAME>
                <PARENT>Direct Expenses</PARENT>
              </LEDGER>
              <LEDGER NAME="Discount Allowed">
                <NAME>Discount Allowed</NAME>
                <PARENT>Indirect Expenses</PARENT>
              </LEDGER>
              <STOCKITEM NAME="Steel Coil">
                <NAME>Steel Coil</NAME>
                <BASEUNITS>Kg</BASEUNITS>
                <OPENINGBALANCE>500 Kg</OPENINGBALANCE>
                <OPENINGVALUE>-100000.00</OPENINGVALUE>
                <CLOSINGBALANCE>200 Kg</CLOSINGBALANCE>
                <CLOSINGVALUE>-60000.00</CLOSINGVALUE>
              </STOCKITEM>
              <VOUCHER VCHTYPE="Purchase" ACTION="Create">
                <DATE>20250610</DATE>
                <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
                <VOUCHERNUMBER>PUR-001</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Global Steels</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Global Steels</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>118000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Purchase Account</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <AMOUNT>-95000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Freight Inward</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <AMOUNT>-5000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>CGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <AMOUNT>-9000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>SGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <AMOUNT>-9000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
              <VOUCHER VCHTYPE="Sales" ACTION="Create">
                <DATE>20250715</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>INV-101</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Metro Infra</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Metro Infra</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-177000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Account</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>150000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>CGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>13500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>SGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>13500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
              <VOUCHER VCHTYPE="Contra" ACTION="Create">
                <DATE>20250720</DATE>
                <VOUCHERTYPENAME>Contra</VOUCHERTYPENAME>
                <VOUCHERNUMBER>CNT-01</VOUCHERNUMBER>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Cash</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <AMOUNT>-10000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>HDFC Bank</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>10000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
              <VOUCHER VCHTYPE="Delivery Note" ACTION="Create">
                <DATE>20250714</DATE>
                <VOUCHERTYPENAME>Delivery Note</VOUCHERTYPENAME>
                <VOUCHERNUMBER>DN-99</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Metro Infra</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Metro Infra</LEDGERNAME>
                  <AMOUNT>-50000</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Account</LEDGERNAME>
                  <AMOUNT>50000</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.stats.skippedCancelledOrOptional, 1); // Delivery Note skipped
  assert.equal(res.purchaseInvoices.length, 1);
  assert.equal(res.invoices.length, 1);
  assert.equal(res.vouchers.length, 1);

  // Verify Freight Inward captured in purchase extraLedgerLines & base subtotal is 95000
  const pur = res.purchaseInvoices[0];
  assert.equal(pur.subtotal, 95000);
  assert.equal(pur.extraLedgerLines?.length, 1);
  assert.equal(pur.extraLedgerLines?.[0].debit, 5000);
  assert.equal(pur.grandTotal, 118000);

  // Verify Contra lines mapped cleanly without double inversion
  const contra = res.vouchers[0];
  assert.equal(contra.type, 'CONTRA');
  const cashLine = contra.entries.find((e) => e.accountId === 'acc_cash');
  assert.equal(cashLine?.debit, 10000);
  assert.equal(cashLine?.credit, 0);

  const appData = applyResultToAppData(base, res);
  const balances = calculateAccountBalances(appData);

  // Check Trial Balance Equality (Dr === Cr)
  let totalDr = 0;
  let totalCr = 0;
  for (const b of balances.values()) {
    if (b.account.id === 'acc_diff_opening_bal') continue;
    totalDr += b.balanceType === 'DR' ? b.netBalance : 0;
    totalCr += b.balanceType === 'CR' ? b.netBalance : 0;
  }
  assert.equal(Math.round((totalDr - totalCr) * 100) / 100, 0);

  // Check Direct Sales & Direct Expenses (Purchases 95k + Freight Inward 5k = 100k)
  let directRev = 0;
  let directExp = 0;
  for (const b of balances.values()) {
    if (isDirectRevenueLedger(b.account)) {
      directRev += getSignedLedgerAmount(b, b.account.category);
    }
    if (isDirectExpenseLedger(b.account)) {
      directExp += getSignedLedgerAmount(b, b.account.category);
    }
  }
  assert.equal(directRev, 150000);
  assert.equal(directExp, 100000);

  // Opening Stock = 100,000; Closing Stock = 60,000; Profit = (150k + 60k) - (100k + 100k) = 10,000
  const summary = getFinancialSummary(appData);
  assert.equal(summary.netProfit, 10000);

  // FY slicing & Periodic breakdown consistency
  const fyData = filterAppDataByFinancialYear(appData, '2025-04-01');
  assert.equal(fyData.invoices.length, 1);
  assert.equal(fyData.purchaseInvoices.length, 1);
  const periodic = buildPeriodicFinancialBreakdown(fyData, 'MONTHLY');
  const totalPeriodSales = periodic.reduce((s, r) => s + r.salesRevenue, 0);
  assert.equal(totalPeriodSales, 150000);
});

test('DayBook-only export without LEDGER block classifies direct vs indirect ledgers properly', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <DATA>
          <TALLYMESSAGE>
            <VOUCHER VCHTYPE="Sales Return" ACTION="Create">
              <DATE>20250801</DATE>
              <VOUCHERTYPENAME>Sales Return</VOUCHERTYPENAME>
              <VOUCHERNUMBER>CN-01</VOUCHERNUMBER>
              <PARTYLEDGERNAME>Walkin Buyer</PARTYLEDGERNAME>
              <ALLLEDGERENTRIES.LIST>
                <LEDGERNAME>Walkin Buyer</LEDGERNAME>
                <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                <AMOUNT>11800.00</AMOUNT>
              </ALLLEDGERENTRIES.LIST>
              <ALLLEDGERENTRIES.LIST>
                <LEDGERNAME>Sales @ 18%</LEDGERNAME>
                <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                <AMOUNT>-10000.00</AMOUNT>
              </ALLLEDGERENTRIES.LIST>
              <ALLLEDGERENTRIES.LIST>
                <LEDGERNAME>IGST</LEDGERNAME>
                <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                <AMOUNT>-1800.00</AMOUNT>
              </ALLLEDGERENTRIES.LIST>
            </VOUCHER>
          </TALLYMESSAGE>
        </DATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.debitCreditNotes.length, 1);
  assert.equal(res.debitCreditNotes[0].type, 'CREDIT_NOTE');
  assert.equal(res.debitCreditNotes[0].subtotal, 10000);
  assert.equal(res.debitCreditNotes[0].igstAmount, 1800);
});

test('inherits HSN & GST rate recursively from parent STOCKGROUP and updates 3-decimal stock from Material Out without financial posting', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <STOCKGROUP NAME="Electricals">
                <NAME>Electricals</NAME>
                <HSNDETAILS.LIST><HSNCODE>8544</HSNCODE></HSNDETAILS.LIST>
                <GSTDETAILS.LIST>
                  <STATEWISEDETAILS.LIST>
                    <RATEDETAILS.LIST><GSTRATEDUTYHEAD>Integrated Tax</GSTRATEDUTYHEAD><GSTRATE>18</GSTRATE></RATEDETAILS.LIST>
                  </STATEWISEDETAILS.LIST>
                </GSTDETAILS.LIST>
              </STOCKGROUP>
              <STOCKGROUP NAME="Copper Cables">
                <NAME>Copper Cables</NAME>
                <PARENT>Electricals</PARENT>
              </STOCKGROUP>
              <STOCKITEM NAME="1.5mm Wire Roll">
                <NAME>1.5mm Wire Roll</NAME>
                <GUID>item-guid-001</GUID>
                <PARENT>Copper Cables</PARENT>
                <BASEUNITS>Mtr</BASEUNITS>
                <OPENINGBALANCE>100.000 Mtr</OPENINGBALANCE>
                <OPENINGVALUE>-5000.00</OPENINGVALUE>
              </STOCKITEM>
              <VOUCHER VCHTYPE="Material Out" ACTION="Create">
                <DATE>20250810</DATE>
                <VOUCHERTYPENAME>Material Out</VOUCHERTYPENAME>
                <VOUCHERNUMBER>MO-001</VOUCHERNUMBER>
                <ALLINVENTORYENTRIES.LIST>
                  <STOCKITEMNAME>1.5mm Wire Roll</STOCKITEMNAME>
                  <ACTUALQTY>12.345 Mtr</ACTUALQTY>
                </ALLINVENTORYENTRIES.LIST>
              </VOUCHER>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].hsnSacCode, '8544');
  assert.equal(res.items[0].taxRate, 18);
  assert.equal(res.items[0].externalGuid, 'item-guid-001');
  assert.equal(res.items[0].currentStock, 87.655);
  assert.equal(res.invoices.length, 0);
  assert.equal(res.vouchers.length, 0);
  assert.equal(res.stats.skippedCancelledOrOptional, 1);
});

test('matches separate Masters and Transactions XML via GUID and extracts BANKERSDATE, INSTRUMENTNUMBER & EWAYBILLDETAILS', () => {
  const base = makeEmptyBaseData();
  base.accounts.push({
    id: 'acc_sbi_guid',
    code: '1015',
    name: 'SBI Current Account',
    category: 'ASSET',
    subCategory: 'Bank',
    mainGroup: 'Bank Accounts',
    openingBalance: 120000,
    balanceType: 'DR',
    externalGuid: 'guid-sbi-999',
  });
  base.parties.push({
    id: 'party_cust_guid',
    code: 'CUS-901',
    name: 'Shakti Traders',
    type: 'CUSTOMER',
    gstin: '07AAACS1234A1Z5',
    pan: 'AAACS1234A',
    email: '',
    phone: '',
    address: '',
    state: 'Delhi',
    stateCode: '07',
    creditLimit: 0,
    openingBalance: 0,
    balanceType: 'DR',
    externalGuid: 'guid-party-901',
  });

  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <LEDGER NAME="SBI Renamed Main" GUID="guid-sbi-999">
                <NAME>SBI Renamed Main</NAME>
                <GUID>guid-sbi-999</GUID>
                <PARENT>Bank Accounts</PARENT>
                <OPENINGBALANCE>-120000.00</OPENINGBALANCE>
              </LEDGER>
              <VOUCHER VCHTYPE="Sales" ACTION="Create">
                <DATE>20250901</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>INV-EWB-01</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Shakti Traders</PARTYLEDGERNAME>
                <EWAYBILLDETAILS.LIST>
                  <BILLNUMBER>341009876543</BILLNUMBER>
                  <VEHICLENUMBER>DL01AB1234</VEHICLENUMBER>
                  <TRANSPORTERID>07AAACT1234C1Z2</TRANSPORTERID>
                </EWAYBILLDETAILS.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Shakti Traders</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-59000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Account</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>50000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>CGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>4500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>SGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>4500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
              <VOUCHER VCHTYPE="Receipt" ACTION="Create">
                <DATE>20250902</DATE>
                <VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>
                <VOUCHERNUMBER>REC-55</VOUCHERNUMBER>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>SBI Current Account</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <AMOUNT>-59000.00</AMOUNT>
                  <BANKALLOCATIONS.LIST>
                    <INSTRUMENTNUMBER>UTR88442211</INSTRUMENTNUMBER>
                    <BANKERSDATE>20250904</BANKERSDATE>
                  </BANKALLOCATIONS.LIST>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Shakti Traders</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>59000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.accounts.length, 0); // Matched existing SBI account via GUID
  assert.equal(res.stats.duplicateAccounts, 1);
  assert.equal(res.invoices.length, 1);
  assert.equal(res.invoices[0].ewayBillNumber, '341009876543');
  assert.equal(res.invoices[0].vehicleNo, 'DL01AB1234');
  assert.equal(res.invoices[0].transporterId, '07AAACT1234C1Z2');

  assert.equal(res.vouchers.length, 1);
  assert.equal(res.vouchers[0].isReconciled, true);
  assert.equal(res.vouchers[0].bankersDate, '2025-09-04');
  assert.equal(res.vouchers[0].instrumentNumber, 'UTR88442211');
});

test('extracts GSTIN from LEDGSTREGDETAILS.LIST, PARTYGSTIN, and CONSIGNEEGSTIN in Masters & Vouchers and attaches to Party + Invoices/Purchases', () => {
  const base = makeEmptyBaseData();
  // Pre-existing party with missing GSTIN (simulating prior Master-only import without GSTIN)
  base.parties.push({
    id: 'pty_existing_nogst',
    code: 'VEND-01',
    name: 'Prime Distributors',
    type: 'VENDOR',
    gstin: '',
    pan: '',
    email: '',
    phone: '',
    address: '',
    state: 'Delhi',
    stateCode: '07',
    creditLimit: 0,
    openingBalance: 0,
    balanceType: 'CR',
    gstCategory: 'UNREGISTERED',
  });

  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <!-- Tally Prime 3.x Master Ledger with nested LEDGSTREGDETAILS.LIST -->
              <LEDGER NAME="Sunrise Retail Co">
                <NAME>Sunrise Retail Co</NAME>
                <PARENT>Sundry Debtors</PARENT>
                <LEDGSTREGDETAILS.LIST>
                  <APPLICABLEFROM>20250401</APPLICABLEFROM>
                  <GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>
                  <STATENAME>Maharashtra</STATENAME>
                  <GSTIN>27AABCS5678K1Z2</GSTIN>
                </LEDGSTREGDETAILS.LIST>
              </LEDGER>

              <!-- Sales voucher referencing Sunrise Retail Co without repeating PARTYGSTIN -->
              <VOUCHER VCHTYPE="Sales" ACTION="Create">
                <DATE>20251005</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>INV-B2B-01</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Sunrise Retail Co</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sunrise Retail Co</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-11800.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Account</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>10000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>IGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>1800.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>

              <!-- Voucher with CONSIGNEEGSTIN only for pre-existing party lacking GSTIN -->
              <VOUCHER VCHTYPE="Purchase" ACTION="Create">
                <DATE>20251008</DATE>
                <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
                <VOUCHERNUMBER>PB-B2B-02</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Prime Distributors</PARTYLEDGERNAME>
                <CONSIGNEEGSTIN>24AABCP9988L1Z9</CONSIGNEEGSTIN>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Prime Distributors</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>23600.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Purchase Account</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <AMOUNT>-20000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>IGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <AMOUNT>-3600.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>

              <!-- Voucher with nested LEDGSTREGDETAILS.LIST GSTIN for new cash/credit buyer -->
              <VOUCHER VCHTYPE="Sales" ACTION="Create">
                <DATE>20251010</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>INV-B2B-03</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Apex Electronics</PARTYLEDGERNAME>
                <LEDGSTREGDETAILS.LIST>
                  <GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>
                  <GSTIN>07AABCA4455M1Z4</GSTIN>
                </LEDGSTREGDETAILS.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Apex Electronics</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-5900.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Account</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>5000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>CGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>450.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>SGST</LEDGERNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <AMOUNT>450.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);

  const sunrise = res.parties.find((p) => p.name === 'Sunrise Retail Co')!;
  assert.ok(sunrise);
  assert.equal(sunrise.gstin, '27AABCS5678K1Z2');
  assert.equal(sunrise.gstCategory, 'REGULAR');
  assert.equal(sunrise.state, 'Maharashtra');

  const apex = res.parties.find((p) => p.name === 'Apex Electronics')!;
  assert.ok(apex);
  assert.equal(apex.gstin, '07AABCA4455M1Z4');
  assert.equal(apex.gstCategory, 'REGULAR');

  // Existing party Prime Distributors received partyUpdate with CONSIGNEEGSTIN
  assert.ok(res.partyUpdates && res.partyUpdates.length === 1);
  assert.equal(res.partyUpdates[0].partyId, 'pty_existing_nogst');
  assert.equal(res.partyUpdates[0].gstin, '24AABCP9988L1Z9');
  assert.equal(res.partyUpdates[0].gstCategory, 'REGULAR');
  assert.equal(res.partyUpdates[0].state, 'Gujarat');

  // Attached onto every Sales & Purchase invoice
  const inv1 = res.invoices.find((i) => i.invoiceNumber === 'INV-B2B-01')!;
  assert.equal(inv1.partyGstin, '27AABCS5678K1Z2');
  assert.equal(inv1.partyGstCategory, 'REGULAR');

  const inv3 = res.invoices.find((i) => i.invoiceNumber === 'INV-B2B-03')!;
  assert.equal(inv3.partyGstin, '07AABCA4455M1Z4');
  assert.equal(inv3.partyGstCategory, 'REGULAR');

  const pur2 = res.purchaseInvoices.find((p) => p.billNumber === 'PB-B2B-02')!;
  assert.equal(pur2.partyGstin, '24AABCP9988L1Z9');
  assert.equal(pur2.partyState, 'Gujarat');
});

test('recursively resolves nested Tally sub-groups, reconciles balanced Opening Balances (Debtors/Creditors/P&L/OD/Stock), and aggregates all voucher series with zero Suspense & zero diff', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDESC><STATICVARIABLES><SVCURRENTCOMPANY>Inferno Fire Protection System</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <!-- Nested Custom Sub-Groups -->
              <GROUP NAME="Administrative Expenses">
                <NAME>Administrative Expenses</NAME>
                <PARENT>Indirect Expenses</PARENT>
              </GROUP>
              <GROUP NAME="Office Utilities">
                <NAME>Office Utilities</NAME>
                <PARENT>Administrative Expenses</PARENT>
              </GROUP>
              <GROUP NAME="Financial Expenses">
                <NAME>Financial Expenses</NAME>
                <PARENT>Primary</PARENT>
                <NATUREOFGROUP>Expenses</NATUREOFGROUP>
                <AFFECTSGROSSPROFIT>No</AFFECTSGROSSPROFIT>
              </GROUP>
              <GROUP NAME="Other Operating Income">
                <NAME>Other Operating Income</NAME>
                <PARENT>Indirect Incomes</PARENT>
              </GROUP>
              <GROUP NAME="Short Term OD">
                <NAME>Short Term OD</NAME>
                <PARENT>Bank OD A/c</PARENT>
              </GROUP>

              <!-- Ledgers with balanced Opening Balances:
                   DR: Cash 10,000 + Debtor A 40,000 + Stock 50,000 = 1,00,000
                   CR: Capital 30,000 + Profit & Loss A/c 25,000 + Unsecured Loan 15,000 + Bank OD 10,000 + Creditor X 20,000 = 1,00,000 -->
              <LEDGER NAME="Cash">
                <NAME>Cash</NAME>
                <PARENT>Cash-in-Hand</PARENT>
                <OPENINGBALANCE>-10000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Debtor A">
                <NAME>Debtor A</NAME>
                <PARENT>Sundry Debtors</PARENT>
                <OPENINGBALANCE>-40000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Stock-in-Hand">
                <NAME>Stock-in-Hand</NAME>
                <PARENT>Stock-in-Hand</PARENT>
                <OPENINGBALANCE>-50000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Proprietor Capital">
                <NAME>Proprietor Capital</NAME>
                <PARENT>Capital Account</PARENT>
                <OPENINGBALANCE>30000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Profit &amp; Loss A/c">
                <NAME>Profit &amp; Loss A/c</NAME>
                <PARENT>Primary</PARENT>
                <OPENINGBALANCE>25000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Director Unsecured Loan">
                <NAME>Director Unsecured Loan</NAME>
                <PARENT>Unsecured Loans</PARENT>
                <OPENINGBALANCE>15000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="HDFC OD A/c">
                <NAME>HDFC OD A/c</NAME>
                <PARENT>Short Term OD</PARENT>
                <OPENINGBALANCE>10000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Creditor X">
                <NAME>Creditor X</NAME>
                <PARENT>Sundry Creditors</PARENT>
                <OPENINGBALANCE>20000.00</OPENINGBALANCE>
              </LEDGER>

              <!-- Expense & Income ledgers mapped to nested custom groups -->
              <LEDGER NAME="Office Electricity">
                <NAME>Office Electricity</NAME>
                <PARENT>Office Utilities</PARENT>
              </LEDGER>
              <LEDGER NAME="Bank Charges">
                <NAME>Bank Charges</NAME>
                <PARENT>Financial Expenses</PARENT>
              </LEDGER>
              <LEDGER NAME="Scrap &amp; Misc Income">
                <NAME>Scrap &amp; Misc Income</NAME>
                <PARENT>Other Operating Income</PARENT>
              </LEDGER>

              <!-- Stock Item with Opening & Closing (30k) -->
              <STOCKITEM NAME="Fire Extinguisher">
                <NAME>Fire Extinguisher</NAME>
                <BASEUNITS>Pcs</BASEUNITS>
                <OPENINGBALANCE>100 Pcs</OPENINGBALANCE>
                <OPENINGVALUE>-50000.00</OPENINGVALUE>
                <CLOSINGBALANCE>60 Pcs</CLOSINGBALANCE>
                <CLOSINGVALUE>-30000.00</CLOSINGVALUE>
              </STOCKITEM>

              <!-- Voucher 1: Custom Sales Invoice Series on same date/number with GUID -->
              <VOUCHER VCHTYPE="Tax Invoice - Branch" ACTION="Create">
                <GUID>vch-guid-1</GUID>
                <DATE>20250601</DATE>
                <VOUCHERTYPENAME>Tax Invoice - Branch</VOUCHERTYPENAME>
                <PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>
                <VOUCHERNUMBER>001</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Debtor A</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Debtor A</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-59000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Account</LEDGERNAME>
                  <AMOUNT>50000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>IGST</LEDGERNAME>
                  <AMOUNT>9000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>

              <!-- Voucher 2: Cash Sale on SAME date & SAME voucher number 001 but different series & GUID -->
              <VOUCHER VCHTYPE="Cash Sales" ACTION="Create">
                <GUID>vch-guid-2</GUID>
                <DATE>20250601</DATE>
                <VOUCHERTYPENAME>Cash Sales</VOUCHERTYPENAME>
                <ISINVOICE>Yes</ISINVOICE>
                <VOUCHERNUMBER>001</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Cash</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Cash</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-11800.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Account</LEDGERNAME>
                  <AMOUNT>10000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>IGST</LEDGERNAME>
                  <AMOUNT>1800.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>

              <!-- Voucher 3: Journal Voucher posting Indirect Expenses & Indirect Income -->
              <VOUCHER VCHTYPE="Journal" ACTION="Create">
                <GUID>vch-guid-3</GUID>
                <DATE>20250605</DATE>
                <VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>
                <VOUCHERNUMBER>JV-01</VOUCHERNUMBER>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Office Electricity</LEDGERNAME>
                  <AMOUNT>-4500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Creditor X</LEDGERNAME>
                  <AMOUNT>4500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>

              <!-- Voucher 4: Payment Voucher for Bank Charges paid from Cash -->
              <VOUCHER VCHTYPE="Payment" ACTION="Create">
                <GUID>vch-guid-4</GUID>
                <DATE>20250606</DATE>
                <VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>
                <VOUCHERNUMBER>PMT-01</VOUCHERNUMBER>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Bank Charges</LEDGERNAME>
                  <AMOUNT>-500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Cash</LEDGERNAME>
                  <AMOUNT>500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>

              <!-- Voucher 5: Receipt Voucher for Scrap & Misc Income -->
              <VOUCHER VCHTYPE="Receipt" ACTION="Create">
                <GUID>vch-guid-5</GUID>
                <DATE>20250607</DATE>
                <VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>
                <VOUCHERNUMBER>REC-01</VOUCHERNUMBER>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Cash</LEDGERNAME>
                  <AMOUNT>-1418.62</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Scrap &amp; Misc Income</LEDGERNAME>
                  <AMOUNT>1418.62</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.invoices.length, 2); // Both Branch Tax Invoice #001 & Cash Sales #001 preserved!
  assert.equal(res.vouchers.length, 3); // Journal + Payment + Receipt
  const cashSaleInv = res.invoices.find((i) => i.invoiceNumber === '001' && i.status === 'PAID');
  assert.ok(cashSaleInv);
  assert.equal(cashSaleInv.paymentMode, 'CASH');
  assert.equal(cashSaleInv.paymentAccountId, 'acc_cash');

  const appData = applyResultToAppData(base, res);
  const audit = auditBooksZeroDifference(appData);
  assert.equal(audit.openingDiff, 0);
  assert.equal(audit.trialBalanceDiff, 0);
  assert.equal(audit.balanceSheetDiff, 0);
  assert.equal(audit.suspenseBalance, 0);

  // Verify nested group resolution
  const elecAcc = appData.accounts.find((a) => a.name === 'Office Electricity')!;
  const bankChgAcc = appData.accounts.find((a) => a.name === 'Bank Charges')!;
  const miscIncAcc = appData.accounts.find((a) => a.name === 'Scrap & Misc Income')!;
  const odAcc = appData.accounts.find((a) => a.name === 'HDFC OD A/c')!;
  assert.equal(getEffectiveAccountCategory(elecAcc, appData.accountGroups), 'EXPENSE');
  assert.equal(isDirectExpenseLedger(elecAcc, appData.accountGroups), false);
  assert.equal(getEffectiveAccountCategory(bankChgAcc, appData.accountGroups), 'EXPENSE');
  assert.equal(isDirectExpenseLedger(bankChgAcc, appData.accountGroups), false);
  assert.equal(getEffectiveAccountCategory(miscIncAcc, appData.accountGroups), 'REVENUE');
  assert.equal(isDirectRevenueLedger(miscIncAcc, appData.accountGroups), false);
  assert.equal(isNonCurrentLiabilityLedger(odAcc, appData.accountGroups), true);

  // Sales = 50k + 10k = 60,000; Closing Stock = 30k; Opening Stock = 50k -> Gross Profit = 40,000
  // Indirect Income = 1,418.62; Indirect Expenses = 4,500 + 500 = 5,000 -> Net Profit = 36,418.62
  const summary = getFinancialSummary(appData);
  assert.equal(summary.totalSales, 60000);
  assert.equal(Math.round(summary.netProfit * 100) / 100, 36418.62);
});

test('preserves negative/credit Tally Closing Stock and applies live Manual Closing Stock override with Zero BS Difference', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <STOCKITEM NAME="Over-Issued Wire">
                <NAME>Over-Issued Wire</NAME>
                <BASEUNITS>Mtr</BASEUNITS>
                <CLOSINGBALANCE>(-)10 Mtr</CLOSINGBALANCE>
                <CLOSINGVALUE>2500.00</CLOSINGVALUE>
              </STOCKITEM>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  base.accounts = base.accounts.map((a) =>
    a.id === 'acc_capital' ? { ...a, openingBalance: 10000, balanceType: 'CR' } :
    a.id === 'acc_cash' ? { ...a, openingBalance: 10000, balanceType: 'DR' } : a
  );
  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].currentStock, -10);
  assert.equal(res.items[0].closingStockValue, -2500);

  const appData = applyResultToAppData(base, res);
  assert.equal(calculateClosingStock(appData), -2500);
  assert.equal(auditBooksZeroDifference(appData).balanceSheetDiff, 0);

  // Manual Closing Stock Override updates Closing Stock, Net Profit, and Balance Sheet seamlessly
  const manualData: AppData = {
    ...appData,
    company: {
      ...appData.company,
      closingStockValuationMode: 'MANUAL',
      manualClosingStock: 75000,
    },
  };
  assert.equal(calculateClosingStock(manualData), 75000);
  assert.equal(getFinancialSummary(manualData).netProfit, 75000);
  const manualAudit = auditBooksZeroDifference(manualData);
  assert.equal(manualAudit.balanceSheetAssets, 85000);
  assert.equal(manualAudit.balanceSheetLiabilitiesAndEquity, 85000);
  assert.equal(manualAudit.balanceSheetDiff, 0);
});

test('preserves Gross Sales & Gross Purchase and books Discount Paid / Discount Received separately in P&L with zero diff', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <LEDGER NAME="GST-Sales">
                <NAME>GST-Sales</NAME>
                <PARENT>Sales Accounts</PARENT>
              </LEDGER>
              <LEDGER NAME="GST-Purchase">
                <NAME>GST-Purchase</NAME>
                <PARENT>Purchase Accounts</PARENT>
              </LEDGER>
              <LEDGER NAME="Discount Paid">
                <NAME>Discount Paid</NAME>
                <PARENT>Indirect Expenses</PARENT>
              </LEDGER>
              <LEDGER NAME="Discount Received">
                <NAME>Discount Received</NAME>
                <PARENT>Indirect Incomes</PARENT>
              </LEDGER>
              <LEDGER NAME="Customer Alpha">
                <NAME>Customer Alpha</NAME>
                <PARENT>Sundry Debtors</PARENT>
              </LEDGER>
              <LEDGER NAME="Supplier Beta">
                <NAME>Supplier Beta</NAME>
                <PARENT>Sundry Creditors</PARENT>
              </LEDGER>
              <STOCKITEM NAME="Safety Valve">
                <NAME>Safety Valve</NAME>
                <BASEUNITS>Pcs</BASEUNITS>
                <OPENINGBALANCE>100 Pcs</OPENINGBALANCE>
                <OPENINGVALUE>-50000.00</OPENINGVALUE>
                <CLOSINGBALANCE>100 Pcs</CLOSINGBALANCE>
                <CLOSINGVALUE>-50000.00</CLOSINGVALUE>
              </STOCKITEM>
              <LEDGER NAME="Opening Capital">
                <NAME>Opening Capital</NAME>
                <PARENT>Capital Account</PARENT>
                <OPENINGBALANCE>50000.00</OPENINGBALANCE>
              </LEDGER>

              <VOUCHER VCHTYPE="Sales" ACTION="Create">
                <DATE>20250615</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>S-100</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Customer Alpha</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Customer Alpha</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-11300.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>GST-Sales</LEDGERNAME>
                  <AMOUNT>10000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Discount Paid</LEDGERNAME>
                  <AMOUNT>-500.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>CGST</LEDGERNAME>
                  <AMOUNT>900.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>SGST</LEDGERNAME>
                  <AMOUNT>900.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLINVENTORYENTRIES.LIST>
                  <STOCKITEMNAME>Safety Valve</STOCKITEMNAME>
                  <RATE>1000.00/Pcs</RATE>
                  <BILLEDQTY>10 Pcs</BILLEDQTY>
                  <AMOUNT>10000.00</AMOUNT>
                </ALLINVENTORYENTRIES.LIST>
              </VOUCHER>

              <VOUCHER VCHTYPE="Purchase" ACTION="Create">
                <DATE>20250616</DATE>
                <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
                <VOUCHERNUMBER>P-200</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Supplier Beta</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Supplier Beta</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>9040.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>GST-Purchase</LEDGERNAME>
                  <AMOUNT>-8000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Discount Received</LEDGERNAME>
                  <AMOUNT>400.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>CGST</LEDGERNAME>
                  <AMOUNT>-720.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>SGST</LEDGERNAME>
                  <AMOUNT>-720.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.invoices.length, 1);
  assert.equal(res.purchaseInvoices.length, 1);

  const inv = res.invoices[0];
  assert.equal(inv.subtotal, 10000);
  assert.equal(inv.totalDiscount, 0);
  assert.equal(inv.grandTotal, 11300);
  assert.equal(inv.extraLedgerLines?.length, 1);
  assert.equal(inv.extraLedgerLines?.[0].accountName, 'Discount Paid');
  assert.equal(inv.extraLedgerLines?.[0].debit, 500);

  const pur = res.purchaseInvoices[0];
  assert.equal(pur.subtotal, 8000);
  assert.equal(pur.totalDiscount, 0);
  assert.equal(pur.grandTotal, 9040);
  assert.equal(pur.extraLedgerLines?.length, 1);
  assert.equal(pur.extraLedgerLines?.[0].accountName, 'Discount Received');
  assert.equal(pur.extraLedgerLines?.[0].credit, 400);

  const appData = applyResultToAppData(base, res);
  const audit = auditBooksZeroDifference(appData);
  assert.equal(audit.openingDiff, 0);
  assert.equal(audit.trialBalanceDiff, 0);
  assert.equal(audit.balanceSheetDiff, 0);

  const balances = calculateAccountBalances(appData);
  const gstSalesAcc = appData.accounts.find((a) => a.name === 'GST-Sales')!;
  const gstPurAcc = appData.accounts.find((a) => a.name === 'GST-Purchase')!;
  const discPaidAcc = appData.accounts.find((a) => a.name === 'Discount Paid')!;
  const discRecAcc = appData.accounts.find((a) => a.name === 'Discount Received')!;
  assert.equal(balances.get(gstSalesAcc.id)?.credit, 10000);
  assert.equal(balances.get(gstPurAcc.id)?.debit, 8000);
  assert.equal(balances.get(discPaidAcc.id)?.debit, 500);
  assert.equal(balances.get(discRecAcc.id)?.credit, 400);

  // Net Profit = (10000 + 400) - (8000 + 500) = 1900 (Opening Stock == Closing Stock = 50000)
  const summary = getFinancialSummary(appData);
  assert.equal(summary.totalSales, 10000);
  assert.equal(summary.totalPurchases, 8000);
  assert.equal(summary.netProfit, 1900);

  const periodic = buildPeriodicFinancialBreakdown(appData, 'MONTHLY');
  assert.equal(periodic[0].salesRevenue, 10000);
  assert.equal(periodic[0].directExpenses, 8000);
  assert.equal(periodic[0].indirectExpenses, 500);
  assert.equal(periodic[0].indirectIncome, 400);
});

test('imports accounting-only bills, nested ACCOUNTINGALLOCATIONS.LIST, Freight Inwards splits, and Sales Bills to Make adjustments with zero diff', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <LEDGER NAME="GST-Sales">
                <NAME>GST-Sales</NAME>
                <PARENT>Sales Accounts</PARENT>
              </LEDGER>
              <LEDGER NAME="Repairing &amp; Maintenance">
                <NAME>Repairing &amp; Maintenance</NAME>
                <PARENT>Indirect Expenses</PARENT>
              </LEDGER>
              <LEDGER NAME="Freight Inwards">
                <NAME>Freight Inwards</NAME>
                <PARENT>Direct Expenses</PARENT>
              </LEDGER>
              <LEDGER NAME="Sales Bills to Make">
                <NAME>Sales Bills to Make</NAME>
                <PARENT>Current Assets</PARENT>
              </LEDGER>
              <LEDGER NAME="Vendor Service">
                <NAME>Vendor Service</NAME>
                <PARENT>Sundry Creditors</PARENT>
              </LEDGER>
              <LEDGER NAME="Client Corp">
                <NAME>Client Corp</NAME>
                <PARENT>Sundry Debtors</PARENT>
              </LEDGER>

              <!-- Accounting-only Purchase without ALLINVENTORYENTRIES.LIST -->
              <VOUCHER VCHTYPE="Purchase" ACTION="Create">
                <DATE>20250705</DATE>
                <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
                <VOUCHERNUMBER>SRV-01</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Vendor Service</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Vendor Service</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>6900.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Repairing &amp; Maintenance</LEDGERNAME>
                  <AMOUNT>-5000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Freight Inwards</LEDGERNAME>
                  <AMOUNT>-1000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>CGST</LEDGERNAME>
                  <AMOUNT>-450.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>SGST</LEDGERNAME>
                  <AMOUNT>-450.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>

              <!-- Inventory Sales using LEDGERENTRIES.LIST + ACCOUNTINGALLOCATIONS.LIST and negative Sales Bills to Make split -->
              <VOUCHER VCHTYPE="Sales" ACTION="Create">
                <DATE>20250710</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>INV-900</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Client Corp</PARTYLEDGERNAME>
                <LEDGERENTRIES.LIST>
                  <LEDGERNAME>Client Corp</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-8500.00</AMOUNT>
                </LEDGERENTRIES.LIST>
                <LEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Bills to Make</LEDGERNAME>
                  <AMOUNT>-1500.00</AMOUNT>
                </LEDGERENTRIES.LIST>
                <ALLINVENTORYENTRIES.LIST>
                  <STOCKITEMNAME>Hose Reel</STOCKITEMNAME>
                  <RATE>1200.00/Pcs</RATE>
                  <BILLEDQTY>5 Pcs</BILLEDQTY>
                  <AMOUNT>6000.00</AMOUNT>
                  <ACCOUNTINGALLOCATIONS.LIST>
                    <LEDGERNAME>GST-Sales</LEDGERNAME>
                    <AMOUNT>6000.00</AMOUNT>
                  </ACCOUNTINGALLOCATIONS.LIST>
                </ALLINVENTORYENTRIES.LIST>
                <ALLINVENTORYENTRIES.LIST>
                  <STOCKITEMNAME>Branch Pipe</STOCKITEMNAME>
                  <RATE>1000.00/Pcs</RATE>
                  <BILLEDQTY>4 Pcs</BILLEDQTY>
                  <AMOUNT>4000.00</AMOUNT>
                  <ACCOUNTINGALLOCATIONS.LIST>
                    <LEDGERNAME>GST-Sales</LEDGERNAME>
                    <AMOUNT>4000.00</AMOUNT>
                  </ACCOUNTINGALLOCATIONS.LIST>
                </ALLINVENTORYENTRIES.LIST>
              </VOUCHER>

              <!-- Opposite-side Sales accrual reversal voucher (Party Cr, Sales Bills to Make Dr) -> routed to JOURNAL -->
              <VOUCHER VCHTYPE="Sales" ACTION="Create">
                <DATE>20250712</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>REV-01</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Client Corp</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Client Corp</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>2000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Bills to Make</LEDGERNAME>
                  <AMOUNT>-2000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  const res = parseTallyXmlString(xml, base, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.purchaseInvoices.length, 1);
  assert.equal(res.invoices.length, 1);
  assert.equal(res.vouchers.length, 1); // Reverse-sign Sales accrual adjustment preserved as Journal

  const pur = res.purchaseInvoices[0];
  assert.equal(pur.subtotal, 5000);
  assert.equal(pur.extraLedgerLines?.length, 1);
  assert.equal(pur.extraLedgerLines?.[0].accountName, 'Freight Inwards');
  assert.equal(pur.extraLedgerLines?.[0].debit, 1000);

  const inv = res.invoices[0];
  assert.equal(inv.subtotal, 10000);
  assert.equal(inv.grandTotal, 8500);
  assert.equal(inv.extraLedgerLines?.[0].accountName, 'Sales Bills to Make');
  assert.equal(inv.extraLedgerLines?.[0].debit, 1500);

  const appData = applyResultToAppData(base, res);
  const audit = auditBooksZeroDifference(appData);
  assert.equal(audit.trialBalanceDiff, 0);
  assert.equal(audit.balanceSheetDiff, 0);

  const balances = calculateAccountBalances(appData);
  const billsToMakeAcc = appData.accounts.find((a) => a.name === 'Sales Bills to Make')!;
  assert.equal(balances.get(billsToMakeAcc.id)?.debit, 3500);

  const periodic = buildPeriodicFinancialBreakdown(appData, 'MONTHLY');
  assert.equal(periodic[0].salesRevenue, 10000);
  assert.equal(periodic[0].directExpenses, 1000); // Freight Inwards
  assert.equal(periodic[0].indirectExpenses, 5000); // Repairing & Maintenance
});

test('handles Tally opening balance signs, LANGUAGENAME.LIST Profit & Loss A/c, Branch/Divisions, StockItem opening valuation, and 2-step import with ₹0.00 diff', () => {
  const mastersXml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <LEDGER RESERVEDNAME="Profit &amp; Loss A/c">
                <LANGUAGENAME.LIST><NAME.LIST><NAME>Profit &amp; Loss A/c</NAME></NAME.LIST></LANGUAGENAME.LIST>
                <PARENT>Primary</PARENT>
                <OPENINGBALANCE>40000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Main Branch/Divisions">
                <NAME>Main Branch/Divisions</NAME>
                <PARENT>Branch/Divisions</PARENT>
                <OPENINGBALANCE>-25000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="HO Branch / Divisions">
                <NAME>HO Branch / Divisions</NAME>
                <PARENT>Branch / Divisions</PARENT>
                <OPENINGBALANCE>Cr 15000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Proprietor Capital">
                <NAME>Proprietor Capital</NAME>
                <PARENT>Capital Account</PARENT>
                <OPENINGBALANCE>30000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="HDFC Bank">
                <NAME>HDFC Bank</NAME>
                <PARENT>Bank Accounts</PARENT>
                <OPENINGBALANCE>Dr 20000.00</OPENINGBALANCE>
              </LEDGER>
              <STOCKITEM NAME="Sprinkler Head">
                <NAME>Sprinkler Head</NAME>
                <BASEUNITS>Pcs</BASEUNITS>
                <OPENINGBALANCE>10 Pcs</OPENINGBALANCE>
                <OPENINGRATE>1000.55/Pcs</OPENINGRATE>
              </STOCKITEM>
              <STOCKITEM NAME="Alarm Panel">
                <NAME>Alarm Panel</NAME>
                <BASEUNITS>Pcs</BASEUNITS>
                <OPENINGBALANCE>5 Pcs</OPENINGBALANCE>
                <OPENINGRATE>5998.90/Pcs</OPENINGRATE>
              </STOCKITEM>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const vouchersXml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <LEDGER NAME="Stock-in-Hand">
                <NAME>Stock-in-Hand</NAME>
                <PARENT>Stock-in-Hand</PARENT>
                <OPENINGBALANCE>-40000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="GST-Sales">
                <NAME>GST-Sales</NAME>
                <PARENT>Sales Accounts</PARENT>
              </LEDGER>
              <VOUCHER VCHTYPE="Sales" ACTION="Create">
                <DATE>20250801</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>INV-S2-01</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Cash</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Cash</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-5900.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>GST-Sales</LEDGERNAME>
                  <AMOUNT>5000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>IGST</LEDGERNAME>
                  <AMOUNT>900.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  const res1 = parseTallyXmlString(mastersXml, base, FULL_IMPORT_OPTS);
  assert.equal(res1.success, true);

  const pnlAcc = res1.accounts.find((a) => a.name === 'Profit & Loss A/c');
  assert.ok(pnlAcc);
  assert.equal(pnlAcc.category, 'EQUITY');
  assert.equal(pnlAcc.openingBalance, 40000);
  assert.equal(pnlAcc.balanceType, 'CR');

  const mainBr = res1.accounts.find((a) => a.name === 'Main Branch/Divisions');
  const hoBr = res1.accounts.find((a) => a.name === 'HO Branch / Divisions');
  assert.equal(mainBr?.openingBalance, 25000);
  assert.equal(mainBr?.balanceType, 'DR');
  assert.equal(hoBr?.openingBalance, 15000);
  assert.equal(hoBr?.balanceType, 'CR');

  const afterStep1 = applyResultToAppData(base, res1);
  assert.equal(getEffectiveOpeningStock(afterStep1), 40000);
  const audit1 = auditBooksZeroDifference(afterStep1);
  assert.equal(audit1.openingDiff, 0);
  assert.equal(audit1.trialBalanceDiff, 0);
  assert.equal(audit1.balanceSheetDiff, 0);

  // Step 2: Import Vouchers XML that also carries Stock-in-Hand ledger -> must NOT double-count acc_inventory
  const res2 = parseTallyXmlString(vouchersXml, afterStep1, FULL_IMPORT_OPTS);
  assert.equal(res2.success, true);
  const afterStep2 = applyResultToAppData(afterStep1, res2);
  assert.equal(getEffectiveOpeningStock(afterStep2), 40000);
  const audit2 = auditBooksZeroDifference(afterStep2);
  assert.equal(audit2.openingDiff, 0);
  assert.equal(audit2.trialBalanceDiff, 0);
  assert.equal(audit2.balanceSheetDiff, 0);
});

test('reconciles exact Opening Stock (zero-qty + Stock-in-Hand sub-groups), MS item distinctness, Tally WAC Closing Stock, and Sales Bills to Make Net Sales', () => {
  const mastersXml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <GROUP NAME="Fixed Assests">
                <PARENT>Stock-in-Hand</PARENT>
              </GROUP>
              <STOCKGROUP NAME="Fixed Assests">
                <PARENT>Stock-in-Hand</PARENT>
              </STOCKGROUP>
              <LEDGER NAME="Proprietor Capital">
                <NAME>Proprietor Capital</NAME>
                <PARENT>Capital Account</PARENT>
                <OPENINGBALANCE>40589.91</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="HDFC Bank">
                <NAME>HDFC Bank</NAME>
                <PARENT>Bank Accounts</PARENT>
                <OPENINGBALANCE>-100000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Proprietor Capital Extra">
                <NAME>Proprietor Capital Extra</NAME>
                <PARENT>Capital Account</PARENT>
                <OPENINGBALANCE>100000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="Stock-in-Hand">
                <NAME>Stock-in-Hand</NAME>
                <PARENT>Stock-in-Hand</PARENT>
                <OPENINGBALANCE>-40000.00</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="GST-Sales">
                <NAME>GST-Sales</NAME>
                <PARENT>Sales Accounts</PARENT>
              </LEDGER>
              <LEDGER NAME="Sales Bills to Make">
                <NAME>Sales Bills to Make</NAME>
                <PARENT>Sales Accounts</PARENT>
                <OPENINGBALANCE>0</OPENINGBALANCE>
              </LEDGER>
              <LEDGER NAME="GST-Purchase">
                <NAME>GST-Purchase</NAME>
                <PARENT>Purchase Accounts</PARENT>
              </LEDGER>
              <LEDGER NAME="Vendor A">
                <NAME>Vendor A</NAME>
                <PARENT>Sundry Creditors</PARENT>
              </LEDGER>
              <LEDGER NAME="Buyer B">
                <NAME>Buyer B</NAME>
                <PARENT>Sundry Debtors</PARENT>
              </LEDGER>
              <STOCKITEM NAME="MS 25mm Pipe">
                <NAME>MS 25mm Pipe</NAME>
                <BASEUNITS>Pcs</BASEUNITS>
                <OPENINGBALANCE>10 Pcs</OPENINGBALANCE>
                <OPENINGVALUE>-5000.00</OPENINGVALUE>
                <OPENINGRATE>500.00/Pcs</OPENINGRATE>
              </STOCKITEM>
              <STOCKITEM NAME="25mm Pipe">
                <NAME>25mm Pipe</NAME>
                <BASEUNITS>Pcs</BASEUNITS>
                <OPENINGBALANCE>4 Pcs</OPENINGBALANCE>
                <OPENINGVALUE>-1600.00</OPENINGVALUE>
                <OPENINGRATE>400.00/Pcs</OPENINGRATE>
              </STOCKITEM>
              <STOCKITEM NAME="Fire Hose Reel Drum Asset">
                <NAME>Fire Hose Reel Drum Asset</NAME>
                <PARENT>Fixed Assests</PARENT>
                <BASEUNITS>Nos</BASEUNITS>
                <OPENINGBALANCE>0 Nos</OPENINGBALANCE>
                <OPENINGVALUE>-33989.91</OPENINGVALUE>
              </STOCKITEM>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const vouchersXml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <VOUCHER VCHTYPE="Purchase" ACTION="Create">
                <DATE>20250605</DATE>
                <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
                <VOUCHERNUMBER>PUR-WAC-1</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Vendor A</PARTYLEDGERNAME>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Vendor A</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>7000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>GST-Purchase</LEDGERNAME>
                  <AMOUNT>-7000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLINVENTORYENTRIES.LIST>
                  <STOCKITEMNAME>MS 25mm Pipe</STOCKITEMNAME>
                  <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
                  <RATE>700.00/Pcs</RATE>
                  <ACTUALQTY>10 Pcs</ACTUALQTY>
                  <BILLEDQTY>10 Pcs</BILLEDQTY>
                  <AMOUNT>-7000.00</AMOUNT>
                </ALLINVENTORYENTRIES.LIST>
              </VOUCHER>

              <VOUCHER VCHTYPE="Sales" ACTION="Create">
                <DATE>20250610</DATE>
                <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
                <VOUCHERNUMBER>INV-WAC-1</VOUCHERNUMBER>
                <PARTYLEDGERNAME>Buyer B</PARTYLEDGERNAME>
                <REFERENCE>REF/2025/09</REFERENCE>
                <REFERENCEDATE>20250610</REFERENCEDATE>
                <BASICFINALDESTINATION>Bhopal Site</BASICFINALDESTINATION>
                <BASICDUEDATEOFPYMT>30 Days</BASICDUEDATEOFPYMT>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Buyer B</LEDGERNAME>
                  <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
                  <AMOUNT>-50000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>GST-Sales</LEDGERNAME>
                  <AMOUNT>50000.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLINVENTORYENTRIES.LIST>
                  <STOCKITEMNAME>MS 25mm Pipe</STOCKITEMNAME>
                  <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
                  <RATE>10000.00/Pcs</RATE>
                  <ACTUALQTY>5 Pcs</ACTUALQTY>
                  <BILLEDQTY>5 Pcs</BILLEDQTY>
                  <AMOUNT>50000.00</AMOUNT>
                  <BASICUSERDESCRIPTION.LIST>
                    <BASICUSERDESCRIPTION>Heavy Duty Galvanized Fire Pipe</BASICUSERDESCRIPTION>
                  </BASICUSERDESCRIPTION.LIST>
                </ALLINVENTORYENTRIES.LIST>
              </VOUCHER>

              <VOUCHER VCHTYPE="Journal" ACTION="Create">
                <DATE>20250630</DATE>
                <VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>
                <VOUCHERNUMBER>JRN-UNBILLED-1</VOUCHERNUMBER>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Sales Bills to Make</LEDGERNAME>
                  <AMOUNT>-14900.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
                <ALLLEDGERENTRIES.LIST>
                  <LEDGERNAME>Buyer B</LEDGERNAME>
                  <AMOUNT>14900.00</AMOUNT>
                </ALLLEDGERENTRIES.LIST>
              </VOUCHER>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const base = makeEmptyBaseData();
  const resMasters = parseTallyXmlString(mastersXml, base, FULL_IMPORT_OPTS);
  assert.equal(resMasters.success, true);

  // MS 25mm Pipe and 25mm Pipe must both exist separately
  const msPipe = resMasters.items.find((i) => i.name === 'MS 25mm Pipe');
  const plainPipe = resMasters.items.find((i) => i.name === '25mm Pipe');
  const zeroQtyItem = resMasters.items.find((i) => i.name === 'Fire Hose Reel Drum Asset');
  assert.ok(msPipe);
  assert.ok(plainPipe);
  assert.ok(zeroQtyItem);
  assert.equal(msPipe.openingStockValue, 5000);
  assert.equal(plainPipe.openingStockValue, 1600);
  assert.equal(zeroQtyItem.openingStock, 0);
  assert.equal(zeroQtyItem.openingStockValue, 33989.91);

  const afterMasters = applyResultToAppData(base, resMasters);
  // Exact item-level Opening Stock total overrides partial 40,000 ledger balance
  assert.equal(getEffectiveOpeningStock(afterMasters), 40589.91);
  assert.equal(auditBooksZeroDifference(afterMasters).openingDiff, 0);

  // Step 2: Import Vouchers XML
  const resVouchers = parseTallyXmlString(vouchersXml, afterMasters, FULL_IMPORT_OPTS);
  assert.equal(resVouchers.success, true);
  const afterVouchers = applyResultToAppData(afterMasters, resVouchers);

  // Check dispatch metadata & item sub-description extraction
  const inv = afterVouchers.invoices.find((i) => i.invoiceNumber === 'INV-WAC-1');
  assert.ok(inv);
  assert.equal(inv.referenceNo, 'REF/2025/09');
  assert.equal(inv.referenceDate, '2025-06-10');
  assert.equal(inv.destination, 'Bhopal Site');
  assert.equal(inv.termsOfPayment, '30 Days');
  assert.equal(inv.items[0].description, 'Heavy Duty Galvanized Fire Pipe');

  // Check Weighted Average Cost Closing Stock:
  // MS 25mm Pipe: (5000 + 7000) / (10 + 10) = 600/Pc * 15 closing = 9,000
  // 25mm Pipe: 1600 / 4 = 400/Pc * 4 closing = 1,600
  // Zero qty item: 0 closing qty -> 0 closing value
  const msPipeAfter = afterVouchers.items.find((i) => i.name === 'MS 25mm Pipe')!;
  const plainPipeAfter = afterVouchers.items.find((i) => i.name === '25mm Pipe')!;
  assert.equal(msPipeAfter.currentStock, 15);
  assert.equal(getItemClosingStockValue(msPipeAfter, afterVouchers), 9000);
  assert.equal(getItemClosingStockValue(plainPipeAfter, afterVouchers), 1600);
  assert.equal(calculateClosingStock(afterVouchers), 10600);

  // Check Net Sales deducts Sales Bills to Make (-14,900 from 50,000 = 35,100)
  const periodic = buildPeriodicFinancialBreakdown(afterVouchers, 'YEARLY');
  assert.equal(periodic[0].salesRevenue, 35100);
  assert.equal(periodic[0].directExpenses, 7000); // GST-Purchase on Debit side

  const auditFinal = auditBooksZeroDifference(afterVouchers);
  assert.equal(auditFinal.trialBalanceDiff, 0);
  assert.equal(auditFinal.balanceSheetDiff, 0);
  assert.equal(auditFinal.isZeroDifference, true);
});

test('Tally XML negative stock item without CLOSINGVALUE computes signed negative WAC instead of 0', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <STOCKITEM NAME="MS Pipe 25mm">
                <PARENT>MS PIPES</PARENT>
                <BASEUNITS>MTR</BASEUNITS>
                <OPENINGBALANCE>10 MTR</OPENINGBALANCE>
                <OPENINGVALUE>-3000.00</OPENINGVALUE>
                <CLOSINGBALANCE>-4 MTR</CLOSINGBALANCE>
              </STOCKITEM>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;
  const baseData = makeEmptyBaseData();
  const res = parseTallyXmlString(xml, baseData, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  const importedData = applyResultToAppData(baseData, res);
  const pipe = importedData.items.find((i) => i.name === 'MS Pipe 25mm')!;
  assert.ok(pipe);
  assert.equal(pipe.openingStock, 10);
  assert.equal(pipe.openingStockValue, 3000);
  assert.equal(pipe.currentStock, -4);
  assert.equal(pipe.closingStockValue, undefined);
  // Weighted avg cost = 3000 / 10 = 300, closing = -4 * 300 = -1200
  assert.equal(calculateClosingStock(importedData), -1200);
  assert.equal(calculateInventoryValuationReport(importedData, 'WAC').totalCostValuation, -1200);
});

test('Tally XML importer extracts real <COMPANY><NAME> instead of GUID attribute or <SVCURRENTCOMPANY> GUID', () => {
  const xml = `
    <ENVELOPE>
      <HEADER>
        <TALLYREQUEST>Import Data</TALLYREQUEST>
      </HEADER>
      <BODY>
        <IMPORTDATA>
          <REQUESTDESC>
            <STATICVARIABLES>
              <SVCURRENTCOMPANY>e29c7052-b1a9-431f-acb3-14548b62880f</SVCURRENTCOMPANY>
            </STATICVARIABLES>
          </REQUESTDESC>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <COMPANY NAME="e29c7052-b1a9-431f-acb3-14548b62880f" RESERVEDNAME="">
                <NAME>Bharat Steel Traders</NAME>
                <GUID>e29c7052-b1a9-431f-acb3-14548b62880f</GUID>
                <GSTREGISTRATIONNUMBER>07AABCB1234D1Z5</GSTREGISTRATIONNUMBER>
              </COMPANY>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const baseData = makeEmptyBaseData();
  const res = parseTallyXmlString(xml, baseData, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.companyInfo.name, 'Bharat Steel Traders');
  assert.equal(res.companyInfo.gstin, '07AABCB1234D1Z5');
});

test('Tally XML importer rejects GUID-only company identifiers, emits warning, and preserves active company name', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <IMPORTDATA>
          <REQUESTDESC>
            <STATICVARIABLES>
              <SVCURRENTCOMPANY>{e29c7052-b1a9-431f-acb3-14548b62880f}</SVCURRENTCOMPANY>
            </STATICVARIABLES>
          </REQUESTDESC>
          <REQUESTDATA>
            <TALLYMESSAGE>
              <COMPANY NAME="e29c7052-b1a9-431f-acb3-14548b62880f">
                <NAME>e29c7052-b1a9-431f-acb3-14548b62880f</NAME>
                <GUID>e29c7052-b1a9-431f-acb3-14548b62880f</GUID>
              </COMPANY>
            </TALLYMESSAGE>
          </REQUESTDATA>
        </IMPORTDATA>
      </BODY>
    </ENVELOPE>
  `;

  const baseData = makeEmptyBaseData();
  baseData.company.name = 'Shree Ganesh Enterprises';
  baseData.company.isConfigured = true;

  const res = parseTallyXmlString(xml, baseData, FULL_IMPORT_OPTS);
  assert.equal(res.success, true);
  assert.equal(res.companyInfo?.name, undefined);
  assert.ok(res.warnings.some((w) => w.toLowerCase().includes('guid')));

  const merged = mergeTallyCompanyInfoSafely(baseData.company, {
    ...res.companyInfo,
    name: 'e29c7052-b1a9-431f-acb3-14548b62880f',
  });
  assert.equal(merged.name, 'Shree Ganesh Enterprises');
});

test('mergeTallyCompanyInfoSafely preserves already-configured active company name unless explicitly confirmed', () => {
  const baseData = makeEmptyBaseData();
  baseData.company.name = 'Apex Traders';
  baseData.company.isConfigured = true;

  const withoutConfirm = mergeTallyCompanyInfoSafely(
    baseData.company,
    { name: 'Other Enterprise', city: 'Indore' },
    false
  );
  assert.equal(withoutConfirm.name, 'Apex Traders');
  assert.equal(withoutConfirm.city, 'Indore');

  const withConfirm = mergeTallyCompanyInfoSafely(
    baseData.company,
    { name: 'Other Enterprise', city: 'Indore' },
    true
  );
  assert.equal(withConfirm.name, 'Other Enterprise');
});

test('getSafeCompanyDisplayName hides UUID/GUID strings in UI and print headers', () => {
  assert.equal(isUuidOrGuidCompanyName('e29c7052-b1a9-431f-acb3-14548b62880f'), true);
  assert.equal(isUuidOrGuidCompanyName('{e29c7052-b1a9-431f-acb3-14548b62880f}'), true);
  assert.equal(isUuidOrGuidCompanyName('Bharat Steel Traders'), false);

  assert.equal(
    getSafeCompanyDisplayName({
      name: 'e29c7052-b1a9-431f-acb3-14548b62880f',
      tradeName: 'Bharat Steel',
    }),
    'Bharat Steel'
  );

  assert.equal(
    getSafeCompanyDisplayName({
      name: 'e29c7052-b1a9-431f-acb3-14548b62880f',
      tradeName: '',
    }),
    DEFAULT_GUID_FALLBACK_COMPANY_NAME
  );

  assert.equal(
    getSafeCompanyDisplayName(
      {
        name: 'e29c7052-b1a9-431f-acb3-14548b62880f',
        tradeName: '9f8e7d6c-5b4a-3210-fedc-ba9876543210',
      },
      'Setup Company'
    ),
    DEFAULT_GUID_FALLBACK_COMPANY_NAME
  );
});





