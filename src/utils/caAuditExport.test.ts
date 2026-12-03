import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import {
  buildCaAuditPackZip,
  buildTallyXmlExport,
  mapAccountToTallyParentGroup,
  resolveCaAuditPeriodData,
} from './caAuditExport';
import { parseTallyXmlString } from './tallyXmlImporter';
import { initialSampleData } from '../data/sampleData';
import { createDefaultChartOfAccounts } from './storage';
import { AppData } from '../types';

// Minimal DOMParser shim matching tallyXmlImporter expectations for round-trip XML verification
class XmlNode {
  tagName: string;
  children: XmlNode[] = [];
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
    for (const c of this.children) out += c.textContent;
    return out;
  }

  getElementsByTagName(tag: string): XmlNode[] {
    const upper = tag.toUpperCase();
    const res: XmlNode[] = [];
    const walk = (n: XmlNode) => {
      for (const ch of n.children) {
        if (upper === '*' || ch.tagName.toUpperCase() === upper) res.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return res;
  }
}

function unescapeXml(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function installDomParser(): void {
  if ((globalThis as any).DOMParser) return;
  (globalThis as any).DOMParser = class {
    parseFromString(xmlStr: string) {
      const cleaned = xmlStr.replace(/<\?[\s\S]*?\?>/g, '');
      const rootWrapper = new XmlNode('__ROOT__');
      const stack: XmlNode[] = [rootWrapper];
      const tagRe = /<\/?([A-Za-z0-9_.:-]+)([^>]*)>/g;
      let lastIdx = 0;
      let m: RegExpExecArray | null;
      while ((m = tagRe.exec(cleaned)) !== null) {
        if (m.index > lastIdx) {
          const t = cleaned.slice(lastIdx, m.index);
          if (t) stack[stack.length - 1].textParts.push(unescapeXml(t));
        }
        lastIdx = tagRe.lastIndex;
        const full = m[0];
        const tag = m[1];
        const attrStr = m[2] || '';
        if (full.startsWith('</')) {
          if (stack.length > 1 && stack[stack.length - 1].tagName.toUpperCase() === tag.toUpperCase()) {
            stack.pop();
          }
          continue;
        }
        const el = new XmlNode(tag);
        const attrRe = /([A-Za-z0-9_.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let am: RegExpExecArray | null;
        while ((am = attrRe.exec(attrStr)) !== null) {
          el.attrs.set(am[1], unescapeXml(am[2] ?? am[3] ?? ''));
        }
        stack[stack.length - 1].children.push(el);
        if (!attrStr.trimEnd().endsWith('/')) stack.push(el);
      }
      const docEl = rootWrapper.children[0] || null;
      return {
        documentElement: docEl,
        getElementsByTagName: (tag: string) => (docEl ? docEl.getElementsByTagName(tag) : []),
      };
    }
  };
}

installDomParser();

function createAuditFixtureData(): AppData {
  const base: AppData = JSON.parse(JSON.stringify(initialSampleData));
  base.company.name = 'A & B Enterprises <India> Pvt Ltd';
  base.company.gstin = '23AABCU9603R1ZM';
  base.company.state = 'Madhya Pradesh';
  base.company.stateCode = '23';
  base.company.financialYearStart = '2026-04-01';

  const accounts = createDefaultChartOfAccounts();
  // Keep clean balanced opening balances: Cash 1,00,000 Dr & Capital 1,00,000 Cr
  accounts.forEach((a) => {
    a.openingBalance = 0;
    if (a.id === 'acc_cash') {
      a.openingBalance = 100000;
      a.balanceType = 'DR';
    } else if (a.id === 'acc_capital') {
      a.openingBalance = 100000;
      a.balanceType = 'CR';
    }
  });
  base.accounts = accounts;

  base.parties = [
    {
      id: 'pty_cust_1',
      code: 'C001',
      name: 'Ramesh & Sons Traders',
      type: 'CUSTOMER',
      gstin: '23AAACT2727Q1ZW',
      pan: 'AAACT2727Q',
      email: 'ramesh@example.com',
      phone: '9826012345',
      address: 'MP Nagar, Bhopal',
      state: 'Madhya Pradesh',
      stateCode: '23',
      creditLimit: 500000,
      openingBalance: 0,
      balanceType: 'DR',
      gstCategory: 'REGULAR',
    },
    {
      id: 'pty_vend_1',
      code: 'V001',
      name: 'Bharat Wholesale Suppliers',
      type: 'VENDOR',
      gstin: '27AAACB1234F1Z5',
      pan: 'AAACB1234F',
      email: 'vendor@example.com',
      phone: '9811122233',
      address: 'Andheri East, Mumbai',
      state: 'Maharashtra',
      stateCode: '27',
      creditLimit: 500000,
      openingBalance: 0,
      balanceType: 'CR',
      gstCategory: 'REGULAR',
    },
  ];

  base.invoices = [
    {
      id: 'inv_1',
      invoiceNumber: 'INV/26-27/001',
      date: '2026-05-10',
      dueDate: '2026-06-10',
      invoiceType: 'TAX_INVOICE',
      partyId: 'pty_cust_1',
      partyName: 'Ramesh & Sons Traders',
      partyGstin: '23AAACT2727Q1ZW',
      partyGstCategory: 'REGULAR',
      partyAddress: 'MP Nagar, Bhopal',
      partyState: 'Madhya Pradesh',
      placeOfSupply: 'Madhya Pradesh',
      isInterState: false,
      items: [
        {
          id: 'l1',
          itemId: 'itm_1',
          itemName: 'LED Monitor 24"',
          hsnSacCode: '8528',
          quantity: 2,
          unit: 'PCS',
          rate: 10000,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 3600,
          totalAmount: 23600,
        },
      ],
      subtotal: 20000,
      totalDiscount: 0,
      cgstAmount: 1800,
      sgstAmount: 1800,
      igstAmount: 0,
      totalTax: 3600,
      roundOff: 0,
      grandTotal: 23600,
      amountPaid: 0,
      status: 'UNPAID',
      notes: 'Supply of LED Monitors <Priority>',
    },
  ];

  base.purchaseInvoices = [
    {
      id: 'pur_1',
      billNumber: 'PUR/26-27/001',
      supplierInvoiceNo: 'BWS/881',
      date: '2026-05-05',
      dueDate: '2026-06-05',
      partyId: 'pty_vend_1',
      partyName: 'Bharat Wholesale Suppliers',
      partyGstin: '27AAACB1234F1Z5',
      partyState: 'Maharashtra',
      isInterState: true,
      items: [
        {
          id: 'pl1',
          itemId: 'itm_1',
          itemName: 'LED Monitor 24"',
          hsnSacCode: '8528',
          quantity: 5,
          unit: 'PCS',
          rate: 7000,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 6300,
          totalAmount: 41300,
        },
      ],
      subtotal: 35000,
      totalDiscount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 6300,
      totalTax: 6300,
      roundOff: 0,
      grandTotal: 41300,
      amountPaid: 0,
      status: 'UNPAID',
      notes: 'Inter-state monitor procurement',
    },
  ];

  base.debitCreditNotes = [
    {
      id: 'cn_1',
      noteNumber: 'CN/26-27/001',
      type: 'CREDIT_NOTE',
      date: '2026-05-15',
      partyId: 'pty_cust_1',
      partyName: 'Ramesh & Sons Traders',
      partyGstin: '23AAACT2727Q1ZW',
      originalInvoiceNo: 'INV/26-27/001',
      reason: 'Rate difference discount',
      items: [
        {
          id: 'cnl1',
          itemId: 'itm_1',
          itemName: 'LED Monitor 24"',
          hsnSacCode: '8528',
          quantity: 1,
          unit: 'PCS',
          rate: 1000,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 180,
          totalAmount: 1180,
        },
      ],
      subtotal: 1000,
      cgstAmount: 90,
      sgstAmount: 90,
      igstAmount: 0,
      totalTax: 180,
      grandTotal: 1180,
      remarks: 'Price adjustment credit note',
    },
    {
      id: 'dn_1',
      noteNumber: 'DN/26-27/001',
      type: 'DEBIT_NOTE',
      date: '2026-05-16',
      partyId: 'pty_vend_1',
      partyName: 'Bharat Wholesale Suppliers',
      partyGstin: '27AAACB1234F1Z5',
      originalInvoiceNo: 'BWS/881',
      reason: 'Damaged unit return',
      items: [
        {
          id: 'dnl1',
          itemId: 'itm_1',
          itemName: 'LED Monitor 24"',
          hsnSacCode: '8528',
          quantity: 1,
          unit: 'PCS',
          rate: 2000,
          discountPercent: 0,
          taxRate: 18,
          taxAmount: 360,
          totalAmount: 2360,
        },
      ],
      subtotal: 2000,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 360,
      totalTax: 360,
      grandTotal: 2360,
      remarks: 'Debit note raised against BWS/881',
    },
  ];

  base.vouchers = [
    {
      id: 'vch_rcp_1',
      voucherNumber: 'RCP/26-27/001',
      type: 'RECEIPT',
      date: '2026-05-20',
      partyId: 'pty_cust_1',
      partyName: 'Ramesh & Sons Traders',
      paymentMode: 'BANK_TRANSFER',
      bankReferenceNo: 'UTR9988776655',
      referenceNo: 'INV/26-27/001',
      narration: 'Part receipt against INV/26-27/001',
      totalAmount: 15000,
      entries: [
        { id: 'e1', accountId: 'acc_bank', accountCode: '1020', accountName: 'Primary Bank Account', debit: 15000, credit: 0 },
        { id: 'e2', accountId: 'acc_debtors', accountCode: '1100', accountName: 'Sundry Debtors (Receivables)', debit: 0, credit: 15000 },
      ],
    },
    {
      id: 'vch_pay_1',
      voucherNumber: 'PAY/26-27/001',
      type: 'PAYMENT',
      date: '2026-05-22',
      partyId: 'pty_vend_1',
      partyName: 'Bharat Wholesale Suppliers',
      paymentMode: 'BANK_TRANSFER',
      bankReferenceNo: 'UTR1122334455',
      referenceNo: 'BWS/881',
      narration: 'Advance paid against BWS/881',
      totalAmount: 10000,
      entries: [
        { id: 'e3', accountId: 'acc_creditors', accountCode: '2010', accountName: 'Sundry Creditors (Payables)', debit: 10000, credit: 0 },
        { id: 'e4', accountId: 'acc_bank', accountCode: '1020', accountName: 'Primary Bank Account', debit: 0, credit: 10000 },
      ],
    },
    {
      id: 'vch_cnt_1',
      voucherNumber: 'CNT/26-27/001',
      type: 'CONTRA',
      date: '2026-05-02',
      paymentMode: 'CASH',
      narration: 'Cash deposited into Bank',
      totalAmount: 25000,
      entries: [
        { id: 'e5', accountId: 'acc_bank', accountCode: '1020', accountName: 'Primary Bank Account', debit: 25000, credit: 0 },
        { id: 'e6', accountId: 'acc_cash', accountCode: '1010', accountName: 'Cash in Hand', debit: 0, credit: 25000 },
      ],
    },
    {
      id: 'vch_jrn_1',
      voucherNumber: 'JRN/26-27/001',
      type: 'JOURNAL',
      date: '2026-05-25',
      narration: 'Office Rent Provision',
      totalAmount: 5000,
      entries: [
        { id: 'e7', accountId: 'acc_rent', accountCode: '5110', accountName: 'Rent Expense', debit: 5000, credit: 0 },
        { id: 'e8', accountId: 'acc_cash', accountCode: '1010', accountName: 'Cash in Hand', debit: 0, credit: 5000 },
      ],
    },
  ];

  return base;
}

test('mapAccountToTallyParentGroup maps core chart-of-accounts to official Tally groups', () => {
  const accounts = createDefaultChartOfAccounts();
  const byId = new Map(accounts.map((a) => [a.id, a]));
  assert.equal(mapAccountToTallyParentGroup(byId.get('acc_cash')!), 'Cash-in-Hand');
  assert.equal(mapAccountToTallyParentGroup(byId.get('acc_bank')!), 'Bank Accounts');
  assert.equal(mapAccountToTallyParentGroup(byId.get('acc_sales')!), 'Sales Accounts');
  assert.equal(mapAccountToTallyParentGroup(byId.get('acc_cogs')!), 'Purchase Accounts');
  assert.equal(mapAccountToTallyParentGroup(byId.get('acc_gst_cgst')!), 'Duties & Taxes');
  assert.equal(mapAccountToTallyParentGroup(byId.get('acc_itc_igst')!), 'Duties & Taxes');
  assert.equal(mapAccountToTallyParentGroup(byId.get('acc_capital')!), 'Capital Account');
});

test('buildTallyXmlExport generates valid TallyPrime/ERP9 XML covering all 8 voucher types, escaped entities, and balanced lines', () => {
  const data = createAuditFixtureData();
  const res = buildTallyXmlExport(data, { fyLabel: 'FY_2026-27' });

  assert.equal(res.filename, 'HisabVeda_Tally_Export_FY_2026-27.xml');
  assert.equal(res.stats.salesCount, 1);
  assert.equal(res.stats.purchaseCount, 1);
  assert.equal(res.stats.receiptCount, 1);
  assert.equal(res.stats.paymentCount, 1);
  assert.equal(res.stats.contraCount, 1);
  assert.equal(res.stats.journalCount, 1);
  assert.equal(res.stats.creditNoteCount, 1);
  assert.equal(res.stats.debitNoteCount, 1);
  assert.equal(res.stats.vouchersCount, 8);

  // Envelope structure & special-character XML escaping
  assert.ok(res.xml.includes('<ENVELOPE>'));
  assert.ok(res.xml.includes('<TALLYREQUEST>Import Data</TALLYREQUEST>'));
  assert.ok(res.xml.includes('<REPORTNAME>All Masters</REPORTNAME>'));
  assert.ok(res.xml.includes('<REPORTNAME>Vouchers</REPORTNAME>'));
  assert.ok(res.xml.includes('A &amp; B Enterprises &lt;India&gt; Pvt Ltd'));
  assert.ok(res.xml.includes('Ramesh &amp; Sons Traders'));
  assert.ok(res.xml.includes('<PARTYGSTIN>23AAACT2727Q1ZW</PARTYGSTIN>'));
  assert.ok(res.xml.includes('<DATE>20260510</DATE>'));

  // Every <VOUCHER> must balance sum(AMOUNT) === 0.00
  const doc = new DOMParser().parseFromString(res.xml, 'text/xml');
  const voucherNodes = doc.getElementsByTagName('VOUCHER');
  assert.equal(voucherNodes.length, 8);

  for (const vNode of voucherNodes) {
    const entryNodes = vNode.getElementsByTagName('ALLLEDGERENTRIES.LIST');
    assert.ok(entryNodes.length >= 2, 'Voucher must have >= 2 ledger entries');
    let sum = 0;
    for (const eNode of entryNodes) {
      const amtEl = eNode.getElementsByTagName('AMOUNT')[0];
      const deemedEl = eNode.getElementsByTagName('ISDEEMEDPOSITIVE')[0];
      const val = parseFloat(amtEl.textContent || '0');
      sum += val;
      if (val < 0) assert.equal(deemedEl.textContent, 'Yes');
      else if (val > 0) assert.equal(deemedEl.textContent, 'No');
    }
    assert.ok(Math.abs(sum) < 0.005, `Unbalanced voucher in Tally XML: sum=${sum}`);
  }

  // Round-trip parse through tallyXmlImporter into an empty company
  const emptyTarget: AppData = {
    ...data,
    accounts: createDefaultChartOfAccounts(),
    parties: [],
    items: [],
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
    debitCreditNotes: [],
  };
  const parsed = parseTallyXmlString(res.xml, emptyTarget, {
    skipDuplicates: true,
    updateCompanyInfo: true,
    includeAccounts: true,
    includeParties: true,
    includeItems: false,
    includeSales: true,
    includePurchases: true,
    includeVouchers: true,
    includeNotes: true,
  });

  assert.equal(parsed.success, true, parsed.error);
  assert.equal(parsed.invoices.length, 1);
  assert.equal(parsed.purchaseInvoices.length, 1);
  assert.equal(parsed.vouchers.length, 4);
  assert.equal(parsed.debitCreditNotes.length, 2);
  assert.ok(parsed.parties.some((p) => p.name === 'Ramesh & Sons Traders' && p.gstin === '23AAACT2727Q1ZW'));
});

test('buildCaAuditPackZip bundles 7 structured Excel workbooks with headers and pure numeric cells', async () => {
  const data = createAuditFixtureData();
  const resolved = resolveCaAuditPeriodData(data, {
    mode: 'SPECIFIC_FY',
    fyStart: '2026-04-01',
  });

  const pack = await buildCaAuditPackZip(resolved.filteredData, {
    periodLabel: resolved.periodLabel,
    fyShortLabel: resolved.fyShortLabel,
    fyFileToken: resolved.fyFileToken,
    generatedAt: '2026-05-30 14:00:00',
  });

  assert.equal(pack.filename, 'HisabVeda_CA_Audit_Pack_FY_2026-27.zip');
  assert.equal(pack.workbooks.length, 7);

  const zipBuffer = await pack.blob.arrayBuffer();
  const loadedZip = await JSZip.loadAsync(zipBuffer);
  const expectedFiles = [
    '01_Trial_Balance.xlsx',
    '02_Profit_and_Loss.xlsx',
    '03_Balance_Sheet.xlsx',
    '04_GSTR1_Sales_Register.xlsx',
    '05_GSTR2_Purchase_Register.xlsx',
    '06_DayBook_All_Vouchers.xlsx',
    '07_Cash_and_Bank_Book.xlsx',
  ];

  for (const fileName of expectedFiles) {
    const fileObj = loadedZip.file(fileName);
    assert.ok(fileObj, `Missing workbook in zip: ${fileName}`);
    const bytes = await fileObj.async('uint8array');
    const wb = XLSX.read(bytes, { type: 'array' });
    assert.ok(wb.SheetNames.length >= 1, `${fileName} must contain at least 1 sheet`);

    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json(firstSheet, { header: 1 }) as any[][];
    assert.equal(aoa[0]?.[0], 'A & B Enterprises <India> Pvt Ltd');
    assert.ok(String(aoa[1]?.[0] || '').includes('23AABCU9603R1ZM'));
    assert.ok(String(aoa[2]?.[0] || '').includes('FY 2026-27'));
    assert.ok(String(aoa[3]?.[0] || '').includes('2026-05-30 14:00:00'));

    // Verify numeric columns contain pure JS numbers without currency symbols
    const dataRows = aoa.slice(6);
    for (const r of dataRows) {
      for (const cell of r) {
        if (typeof cell === 'string' && /^₹/.test(cell.trim())) {
          assert.fail(`Found formatted currency symbol in ${fileName}: ${cell}`);
        }
      }
    }
  }

  // Verify Trial Balance Grand Total Dr === Cr
  const tbBytes = await loadedZip.file('01_Trial_Balance.xlsx')!.async('uint8array');
  const tbWb = XLSX.read(tbBytes, { type: 'array' });
  const tbAoa = XLSX.utils.sheet_to_json(tbWb.Sheets['Trial_Balance'], { header: 1 }) as any[][];
  const tbTotalRow = tbAoa[tbAoa.length - 1];
  assert.equal(tbTotalRow[1], 'GRAND TOTAL');
  assert.equal(typeof tbTotalRow[8], 'number');
  assert.equal(typeof tbTotalRow[9], 'number');
  assert.ok(Math.abs(tbTotalRow[8] - tbTotalRow[9]) < 0.01, 'Trial Balance closing Dr must equal Cr');

  // Verify Balance Sheet Liabilities === Assets
  const bsBytes = await loadedZip.file('03_Balance_Sheet.xlsx')!.async('uint8array');
  const bsWb = XLSX.read(bsBytes, { type: 'array' });
  const bsAoa = XLSX.utils.sheet_to_json(bsWb.Sheets['Balance_Sheet'], { header: 1 }) as any[][];
  const bsTotalRow = bsAoa[bsAoa.length - 1];
  assert.equal(bsTotalRow[0], 'TOTAL');
  assert.ok(Math.abs(bsTotalRow[5] - bsTotalRow[6]) < 0.01, 'Balance Sheet Liabilities must equal Assets');

  // Verify Custom Date Range filtering excludes entries outside range
  const customRange = resolveCaAuditPeriodData(data, {
    mode: 'CUSTOM_RANGE',
    fromDate: '2026-05-15',
    toDate: '2026-05-31',
  });
  assert.equal(customRange.filteredData.invoices.length, 0);
  assert.equal(customRange.filteredData.debitCreditNotes.length, 2);
});
