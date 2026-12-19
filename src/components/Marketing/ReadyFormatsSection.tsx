import React, { useRef } from 'react';
import {
  ArrowRight,
  Building2,
  ClipboardList,
  Download,
  Eye,
  FileBarChart2,
  FileCheck2,
  FileDiff,
  FileSpreadsheet,
  FileText,
  Printer,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { convertAmountToIndianWords } from './barcodeEncoder';
import { safePrintElement } from './safePrint';

export type ReadyFormatId =
  | 'TAX_INVOICE_FORMAT'
  | 'QUOTATION_FORMAT'
  | 'DELIVERY_CHALLAN_FORMAT'
  | 'PURCHASE_ORDER_FORMAT'
  | 'CREDIT_DEBIT_NOTE_FORMAT'
  | 'SALARY_SLIP_FORMAT'
  | 'FINANCIAL_STATEMENT_FORMAT'
  | 'SOCIETY_MAINTENANCE_FORMAT';

interface ReadyFormatCardMeta {
  id: ReadyFormatId;
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
  tagEn: string;
  tagHi: string;
  icon: React.ComponentType<{ className?: string }>;
  accentLight: string;
  accentDark: string;
}

export const READY_FORMATS: ReadyFormatCardMeta[] = [
  {
    id: 'TAX_INVOICE_FORMAT',
    titleEn: 'Tax Invoice Format',
    titleHi: 'टैक्स इनवॉइस फ़ॉर्मेट',
    descEn: 'GST-compliant A4 layout with HSN summary, CGST/SGST/IGST split, bank details & UPI QR.',
    descHi: 'HSN समरी, CGST/SGST/IGST विभाजन, बैंक विवरण व UPI QR सहित GST टैक्स इनवॉइस।',
    tagEn: 'GST A4 · Printable',
    tagHi: 'GST A4 · प्रिंटेबल',
    icon: FileText,
    accentLight: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    accentDark: 'bg-indigo-950/70 text-indigo-300 border-indigo-800',
  },
  {
    id: 'QUOTATION_FORMAT',
    titleEn: 'Quotation Format',
    titleHi: 'कोटेशन / एस्टिमेट फ़ॉर्मेट',
    descEn: 'Professional estimate sheet with validity date, tax breakdown, and commercial terms.',
    descHi: 'वैधता तिथि, टैक्स विवरण और व्यावसायिक शर्तों के साथ प्रोफेशनल एस्टिमेट।',
    tagEn: 'Sales Estimate',
    tagHi: 'सेल्स एस्टिमेट',
    icon: FileCheck2,
    accentLight: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    accentDark: 'bg-emerald-950/70 text-emerald-300 border-emerald-800',
  },
  {
    id: 'DELIVERY_CHALLAN_FORMAT',
    titleEn: 'Delivery Challan Format',
    titleHi: 'डिलीवरी चालान फ़ॉर्मेट',
    descEn: 'Dispatch note with vehicle/LR number, transport details, and receiver signature block.',
    descHi: 'वाहन/LR नंबर, ट्रांसपोर्ट विवरण और प्राप्तकर्ता हस्ताक्षर बॉक्स सहित डिलीवरी चालान।',
    tagEn: 'Dispatch & LR',
    tagHi: 'डिस्पैच व LR',
    icon: Truck,
    accentLight: 'bg-sky-50 text-sky-700 border-sky-200',
    accentDark: 'bg-sky-950/70 text-sky-300 border-sky-800',
  },
  {
    id: 'PURCHASE_ORDER_FORMAT',
    titleEn: 'Purchase Order Format',
    titleHi: 'परचेज़ ऑर्डर (PO) फ़ॉर्मेट',
    descEn: 'Structured vendor PO with expected delivery date, HSN codes, rate, and approval sign.',
    descHi: 'डिलीवरी तिथि, HSN कोड, दर और स्वीकृति हस्ताक्षर के साथ सप्लायर PO।',
    tagEn: 'Procurement PO',
    tagHi: 'खरीद ऑर्डर',
    icon: ClipboardList,
    accentLight: 'bg-violet-50 text-violet-700 border-violet-200',
    accentDark: 'bg-violet-950/70 text-violet-300 border-violet-800',
  },
  {
    id: 'CREDIT_DEBIT_NOTE_FORMAT',
    titleEn: 'Credit / Debit Note Format',
    titleHi: 'क्रेडिट / डेबिट नोट फ़ॉर्मेट',
    descEn: 'GST sales return & rate adjustment note linked to original invoice number and date.',
    descHi: 'मूल इनवॉइस नंबर व तिथि से जुड़ा GST रिटर्न व दर समायोजन नोट।',
    tagEn: 'GSTR Adjustment',
    tagHi: 'GSTR समायोजन',
    icon: FileDiff,
    accentLight: 'bg-amber-50 text-amber-700 border-amber-200',
    accentDark: 'bg-amber-950/70 text-amber-300 border-amber-800',
  },
  {
    id: 'SALARY_SLIP_FORMAT',
    titleEn: 'Salary Pay Slip Format',
    titleHi: 'सैलरी पे-स्लिप फ़ॉर्मेट',
    descEn: 'Clean monthly payslip showing Basic, HRA, allowances, PF/ESI/PT deductions & net pay.',
    descHi: 'बेसिक, HRA, भत्ते, PF/ESI/PT कटौती और शुद्ध वेतन दर्शाती मासिक पे-स्लिप।',
    tagEn: 'HR & Payroll',
    tagHi: 'HR व पेरोल',
    icon: Users,
    accentLight: 'bg-teal-50 text-teal-700 border-teal-200',
    accentDark: 'bg-teal-950/70 text-teal-300 border-teal-800',
  },
  {
    id: 'FINANCIAL_STATEMENT_FORMAT',
    titleEn: 'Balance Sheet & P&L Format',
    titleHi: 'बैलेंस शीट व P&L फ़ॉर्मेट',
    descEn: 'Schedule-style Profit & Loss Account and Balance Sheet ready for bank & CA audit review.',
    descHi: 'बैंक व CA ऑडिट समीक्षा के लिए तैयार लाभ-हानि खाता और बैलेंस शीट।',
    tagEn: 'Final Accounts',
    tagHi: 'अंतिम खाते',
    icon: FileBarChart2,
    accentLight: 'bg-slate-100 text-slate-800 border-slate-300',
    accentDark: 'bg-slate-800 text-slate-200 border-slate-700',
  },
  {
    id: 'SOCIETY_MAINTENANCE_FORMAT',
    titleEn: 'Housing Society Maintenance Bill Format',
    titleHi: 'हाउसिंग सोसायटी मेंटेनेंस बिल फ़ॉर्मेट',
    descEn: 'Flat-wise RWA demand bill with sinking/repair funds, water charge, arrears & UPI QR.',
    descHi: 'सिंकिंग/रिपेयर फंड, वॉटर चार्ज, बकाया व UPI QR सहित फ्लैट-वार RWA बिल।',
    tagEn: 'RWA & Apartment',
    tagHi: 'RWA व अपार्टमेंट',
    icon: Building2,
    accentLight: 'bg-rose-50 text-rose-700 border-rose-200',
    accentDark: 'bg-rose-950/70 text-rose-300 border-rose-800',
  },
];

interface BrandedExcelTemplate {
  id: string;
  labelEn: string;
  labelHi: string;
  filename: string;
  href: string;
}

export const BRANDED_EXCEL_TEMPLATES: BrandedExcelTemplate[] = [
  {
    id: 'gst-invoice',
    labelEn: 'GST Tax Invoice Format',
    labelHi: 'GST टैक्स इनवॉइस फ़ॉर्मेट',
    filename: 'HisabVeda-GST-Tax-Invoice-Template.xlsx',
    href: '/templates/HisabVeda-GST-Tax-Invoice-Template.xlsx',
  },
  {
    id: 'po-quotation',
    labelEn: 'Purchase Order (PO) & Quotation Format',
    labelHi: 'परचेज़ ऑर्डर (PO) व कोटेशन फ़ॉर्मेट',
    filename: 'HisabVeda-Purchase-Order-Template.xlsx',
    href: '/templates/HisabVeda-Purchase-Order-Template.xlsx',
  },
  {
    id: 'import-master',
    labelEn: 'Stock Items & Parties Bulk Import Master',
    labelHi: 'स्टॉक आइटम व पार्टी बल्क इम्पोर्ट मास्टर',
    filename: 'HisabVeda-Stock-And-Parties-Import-Master.xlsx',
    href: '/templates/HisabVeda-Stock-And-Parties-Import-Master.xlsx',
  },
  {
    id: 'salary-payroll',
    labelEn: 'Salary Pay Slip & Monthly Payroll Register',
    labelHi: 'सैलरी पे-स्लिप व मासिक पेरोल रजिस्टर',
    filename: 'HisabVeda-Salary-Slip-And-Payroll-Template.xlsx',
    href: '/templates/HisabVeda-Salary-Slip-And-Payroll-Template.xlsx',
  },
  {
    id: 'society-bill',
    labelEn: 'Housing Society Maintenance Bill Format',
    labelHi: 'हाउसिंग सोसायटी मेंटेनेंस बिल फ़ॉर्मेट',
    filename: 'HisabVeda-Housing-Society-Maintenance-Template.xlsx',
    href: '/templates/HisabVeda-Housing-Society-Maintenance-Template.xlsx',
  },
  {
    id: 'balance-pnl',
    labelEn: 'Balance Sheet & Profit & Loss Format',
    labelHi: 'बैलेंस शीट व लाभ-हानि (P&L) फ़ॉर्मेट',
    filename: 'HisabVeda-Balance-Sheet-And-PnL-Template.xlsx',
    href: '/templates/HisabVeda-Balance-Sheet-And-PnL-Template.xlsx',
  },
];

const FORMAT_EXCEL_MAP: Partial<Record<ReadyFormatId, BrandedExcelTemplate>> = {
  TAX_INVOICE_FORMAT: BRANDED_EXCEL_TEMPLATES[0],
  PURCHASE_ORDER_FORMAT: BRANDED_EXCEL_TEMPLATES[1],
  QUOTATION_FORMAT: BRANDED_EXCEL_TEMPLATES[1],
  SALARY_SLIP_FORMAT: BRANDED_EXCEL_TEMPLATES[3],
  SOCIETY_MAINTENANCE_FORMAT: BRANDED_EXCEL_TEMPLATES[4],
  FINANCIAL_STATEMENT_FORMAT: BRANDED_EXCEL_TEMPLATES[5],
};

interface FormatPreviewDocumentProps {
  formatId: ReadyFormatId;
}

const FormatHeader: React.FC<{ title: string; subtitle: string; docNo: string; date: string }> = ({
  title,
  subtitle,
  docNo,
  date,
}) => (
  <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-indigo-700 pb-3 mb-4">
    <div>
      <div className="text-lg font-extrabold text-indigo-800 tracking-tight">HisabVeda Sample Traders Pvt. Ltd.</div>
      <div className="text-[11px] text-slate-600">Plot 14, MP Nagar Zone II, Bhopal - 462011, Madhya Pradesh</div>
      <div className="text-[11px] text-slate-700 font-mono">GSTIN: 23AABCH1234F1Z5 · Phone: +91 8109955303</div>
    </div>
    <div className="text-left sm:text-right">
      <div className="inline-block px-2.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-extrabold uppercase tracking-wider">
        {subtitle}
      </div>
      <div className="text-base font-extrabold text-slate-900 mt-1">{title}</div>
      <div className="text-[11px] text-slate-600 font-mono">No: {docNo} · Date: {date}</div>
    </div>
  </div>
);

const FormatPreviewDocument: React.FC<FormatPreviewDocumentProps> = ({ formatId }) => {
  if (formatId === 'TAX_INVOICE_FORMAT') {
    return (
      <div className="bg-white text-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 text-xs leading-relaxed">
        <FormatHeader title="TAX INVOICE" subtitle="Original for Recipient" docNo="INV-2026-0412" date="19-12-2026" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500">Bill To</div>
            <div className="font-bold text-slate-900">Narmada Hardware & Electricals</div>
            <div className="text-[11px] text-slate-600">Main Market Road, Bhopal (MP - 23)</div>
            <div className="text-[11px] font-mono text-slate-700">GSTIN: 23AAECN9988K1Z2</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500">Supply & Payment Info</div>
            <div className="text-[11px] text-slate-700">Place of Supply: <strong>23 - Madhya Pradesh</strong></div>
            <div className="text-[11px] text-slate-700">Terms: Net 15 Days · Due: 03-01-2027</div>
            <div className="text-[11px] text-slate-700">Reverse Charge: No</div>
          </div>
        </div>
        <table className="w-full border-collapse border border-slate-300 text-[11px] mb-4">
          <thead className="bg-slate-100 text-slate-800">
            <tr>
              <th className="border border-slate-300 px-2 py-1.5 text-left">#</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">Item Description</th>
              <th className="border border-slate-300 px-2 py-1.5">HSN</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Qty</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Rate (₹)</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">GST</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-slate-300 px-2 py-1.5">1</td>
              <td className="border border-slate-300 px-2 py-1.5 font-medium">LED Panel Light 18W (Warm White)</td>
              <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">9405</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">20 PCS</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">450.00</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">18%</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">10,620.00</td>
            </tr>
            <tr>
              <td className="border border-slate-300 px-2 py-1.5">2</td>
              <td className="border border-slate-300 px-2 py-1.5 font-medium">Copper Wire 2.5 sqmm (90m Coil)</td>
              <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">8544</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">5 COIL</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">2,200.00</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">18%</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">12,980.00</td>
            </tr>
          </tbody>
        </table>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-7 flex items-center gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="bg-white p-1.5 rounded border border-slate-200 shrink-0">
              <QRCodeSVG value="upi://pay?pa=hisabveda@upi&pn=HisabVedaSample&am=23600&cu=INR" size={58} />
            </div>
            <div className="text-[11px] space-y-0.5">
              <div className="font-bold text-slate-900">Scan to Pay via UPI (₹23,600.00)</div>
              <div className="text-slate-600">Bank: HDFC Bank · A/C: 50200012345678</div>
              <div className="text-slate-600 font-mono">IFSC: HDFC0000123 · UPI: hisabveda@upi</div>
            </div>
          </div>
          <div className="sm:col-span-5 space-y-1 text-[11px]">
            <div className="flex justify-between"><span>Taxable Value</span><span className="font-mono">₹20,000.00</span></div>
            <div className="flex justify-between"><span>CGST (9%)</span><span className="font-mono">₹1,800.00</span></div>
            <div className="flex justify-between"><span>SGST (9%)</span><span className="font-mono">₹1,800.00</span></div>
            <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-extrabold text-indigo-800">
              <span>Grand Total</span>
              <span className="font-mono">₹23,600.00</span>
            </div>
          </div>
        </div>
        <div className="mt-3 pt-2 border-t border-slate-200 flex flex-wrap justify-between gap-2 text-[11px] text-slate-600">
          <span><strong>In Words:</strong> {convertAmountToIndianWords(23600)}</span>
          <span className="font-bold text-slate-800">For HisabVeda Sample Traders · Authorised Signatory</span>
        </div>
      </div>
    );
  }

  if (formatId === 'QUOTATION_FORMAT') {
    return (
      <div className="bg-white text-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 text-xs">
        <FormatHeader title="QUOTATION / ESTIMATE" subtitle="Valid for 15 Days" docNo="QTN-2026-089" date="19-12-2026" />
        <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 mb-4 flex flex-wrap justify-between gap-2 text-[11px]">
          <div><strong>Prepared For:</strong> Malwa Interiors & Solutions · GSTIN: 23AABCM4567P1Z9</div>
          <div><strong>Valid Until:</strong> 03-01-2027</div>
        </div>
        <table className="w-full border-collapse border border-slate-300 text-[11px] mb-4">
          <thead className="bg-slate-100">
            <tr>
              <th className="border border-slate-300 px-2 py-1.5 text-left">Scope / Item</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Qty</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Unit Price (₹)</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">GST %</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Total (₹)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-slate-300 px-2 py-1.5">Commercial Split AC 1.5 Ton (5-Star)</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">3</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">34,000.00</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">28%</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">1,30,560.00</td>
            </tr>
            <tr>
              <td className="border border-slate-300 px-2 py-1.5">Standard Copper Installation Kit</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">3</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">2,500.00</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">18%</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">8,850.00</td>
            </tr>
          </tbody>
        </table>
        <div className="flex flex-wrap justify-between gap-4 items-end">
          <div className="text-[11px] text-slate-600 max-w-sm space-y-0.5">
            <div className="font-bold text-slate-800">Commercial Terms:</div>
            <div>• 50% advance along with Purchase Order, balance on delivery.</div>
            <div>• Delivery within 5 working days from confirmation.</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-slate-600">Estimated Total (Incl. GST)</div>
            <div className="text-lg font-extrabold text-emerald-700 font-mono">₹1,39,410.00</div>
          </div>
        </div>
      </div>
    );
  }

  if (formatId === 'DELIVERY_CHALLAN_FORMAT') {
    return (
      <div className="bg-white text-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 text-xs">
        <FormatHeader title="DELIVERY CHALLAN" subtitle="Not a Tax Invoice" docNo="DC-2026-118" date="19-12-2026" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-[11px]">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500">Consignee / Ship To</div>
            <div className="font-bold">Satpura Pharma Distributors</div>
            <div>Bairagarh Wholesale Market, Bhopal</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500">Transport Details</div>
            <div>Vehicle No: <strong className="font-mono">MP-04-GH-4821</strong></div>
            <div>LR / Bilty No: <strong className="font-mono">LR-77412</strong> · Bundles: 6 Boxes</div>
          </div>
        </div>
        <table className="w-full border-collapse border border-slate-300 text-[11px] mb-5">
          <thead className="bg-slate-100">
            <tr>
              <th className="border border-slate-300 px-2 py-1.5 text-left">Item Description</th>
              <th className="border border-slate-300 px-2 py-1.5">Batch / HSN</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Dispatched Qty</th>
              <th className="border border-slate-300 px-2 py-1.5 text-left">Remarks</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-slate-300 px-2 py-1.5">Corrugated Master Cartons (5-Ply)</td>
              <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">4819</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">150 PCS</td>
              <td className="border border-slate-300 px-2 py-1.5">Sealed & Intact</td>
            </tr>
            <tr>
              <td className="border border-slate-300 px-2 py-1.5">BOPP Packaging Tape 48mm</td>
              <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">3919</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">48 ROLLS</td>
              <td className="border border-slate-300 px-2 py-1.5">Packed in Box #6</td>
            </tr>
          </tbody>
        </table>
        <div className="grid grid-cols-2 gap-6 pt-6 text-[11px] font-semibold text-slate-700">
          <div className="border-t border-slate-400 pt-1">Receiver&apos;s Signature & Stamp (Goods received in good condition)</div>
          <div className="border-t border-slate-400 pt-1 text-right">Authorized Dispatch Officer</div>
        </div>
      </div>
    );
  }

  if (formatId === 'PURCHASE_ORDER_FORMAT') {
    return (
      <div className="bg-white text-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 text-xs">
        <FormatHeader title="PURCHASE ORDER" subtitle="Vendor Copy" docNo="PO-2026-0219" date="19-12-2026" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-[11px]">
          <div className="p-2.5 rounded-lg bg-violet-50/60 border border-violet-200">
            <div className="text-[10px] font-bold uppercase text-violet-700">Vendor / Supplier</div>
            <div className="font-bold">Bharat Steel & Fasteners Ltd.</div>
            <div className="font-mono">GSTIN: 27AAACB1122M1Z4 · Pune (MH)</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div><strong>Expected Delivery:</strong> 28-12-2026</div>
            <div><strong>Delivery Location:</strong> Bhopal Main Warehouse</div>
            <div><strong>Payment Terms:</strong> 30 Days from Invoice</div>
          </div>
        </div>
        <table className="w-full border-collapse border border-slate-300 text-[11px] mb-4">
          <thead className="bg-slate-100">
            <tr>
              <th className="border border-slate-300 px-2 py-1.5 text-left">Material / SKU</th>
              <th className="border border-slate-300 px-2 py-1.5">HSN</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Order Qty</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Rate (₹)</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">IGST 18%</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Line Total (₹)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-slate-300 px-2 py-1.5">MS Hex Bolt M10 x 40mm</td>
              <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">7318</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">500 KG</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">120.00</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">10,800.00</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">70,800.00</td>
            </tr>
          </tbody>
        </table>
        <div className="flex flex-wrap justify-between items-center text-[11px] text-slate-600">
          <span>Please quote <strong>PO-2026-0219</strong> on your Tax Invoice & E-Way Bill.</span>
          <span className="text-base font-extrabold text-violet-800 font-mono">PO Value: ₹70,800.00</span>
        </div>
      </div>
    );
  }

  if (formatId === 'CREDIT_DEBIT_NOTE_FORMAT') {
    return (
      <div className="bg-white text-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 text-xs">
        <FormatHeader title="CREDIT NOTE" subtitle="GST Adjustment Note" docNo="CN-2026-0042" date="19-12-2026" />
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 mb-4 flex flex-wrap justify-between gap-2 text-[11px]">
          <div><strong>Original Invoice Ref:</strong> INV-2026-0398 (dt. 12-12-2026)</div>
          <div><strong>Reason:</strong> Sales Return / Damaged Quantity</div>
        </div>
        <table className="w-full border-collapse border border-slate-300 text-[11px] mb-4">
          <thead className="bg-slate-100">
            <tr>
              <th className="border border-slate-300 px-2 py-1.5 text-left">Returned Item</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Qty</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Taxable Value (₹)</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">CGST + SGST</th>
              <th className="border border-slate-300 px-2 py-1.5 text-right">Credit Total (₹)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-slate-300 px-2 py-1.5">LED Panel Light 18W (Transit Crack)</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">4 PCS</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">1,800.00</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">324.00</td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">2,124.00</td>
            </tr>
          </tbody>
        </table>
        <div className="text-[11px] text-slate-600 flex justify-between items-center">
          <span><strong>Note:</strong> Reflected automatically in GSTR-1 Table 9B (CDNR).</span>
          <span className="font-extrabold text-amber-800 text-sm font-mono">Adjusted: ₹2,124.00</span>
        </div>
      </div>
    );
  }

  if (formatId === 'SALARY_SLIP_FORMAT') {
    return (
      <div className="bg-white text-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 text-xs">
        <FormatHeader title="SALARY PAY SLIP" subtitle="November 2026" docNo="EMP-014" date="01-12-2026" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
          <div><span className="text-slate-500 block text-[10px]">Employee</span><strong>Amit Verma</strong></div>
          <div><span className="text-slate-500 block text-[10px]">Designation</span><strong>Senior Accountant</strong></div>
          <div><span className="text-slate-500 block text-[10px]">Paid Days</span><strong className="font-mono">30 / 30</strong></div>
          <div><span className="text-slate-500 block text-[10px]">Bank Mode</span><strong className="font-mono">NEFT · XXXX4190</strong></div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 text-[11px]">
          <table className="w-full border-collapse border border-slate-300">
            <thead className="bg-emerald-50 text-emerald-900">
              <tr><th className="border border-slate-300 px-2 py-1 text-left">Earnings</th><th className="border border-slate-300 px-2 py-1 text-right">Amount (₹)</th></tr>
            </thead>
            <tbody>
              <tr><td className="border border-slate-300 px-2 py-1">Basic Salary</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">24,000.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">HRA (House Rent)</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">9,600.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">Conveyance & Special</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">6,400.00</td></tr>
              <tr className="bg-slate-50 font-bold"><td className="border border-slate-300 px-2 py-1">Gross Earnings</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">40,000.00</td></tr>
            </tbody>
          </table>
          <table className="w-full border-collapse border border-slate-300">
            <thead className="bg-rose-50 text-rose-900">
              <tr><th className="border border-slate-300 px-2 py-1 text-left">Deductions</th><th className="border border-slate-300 px-2 py-1 text-right">Amount (₹)</th></tr>
            </thead>
            <tbody>
              <tr><td className="border border-slate-300 px-2 py-1">EPF (Employee Share)</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">1,800.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">Professional Tax (PT)</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">208.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">TDS / Income Tax</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">0.00</td></tr>
              <tr className="bg-slate-50 font-bold"><td className="border border-slate-300 px-2 py-1">Total Deductions</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">2,008.00</td></tr>
            </tbody>
          </table>
        </div>
        <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 flex flex-wrap justify-between items-center">
          <div className="text-[11px] text-teal-900"><strong>Net Pay In Words:</strong> {convertAmountToIndianWords(37992)}</div>
          <div className="text-lg font-extrabold text-teal-800 font-mono">Net Pay: ₹37,992.00</div>
        </div>
      </div>
    );
  }

  if (formatId === 'FINANCIAL_STATEMENT_FORMAT') {
    return (
      <div className="bg-white text-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 text-xs">
        <FormatHeader title="BALANCE SHEET & P&L" subtitle="FY 2026-27 (Provisional)" docNo="CA-AUDIT-PACK" date="19-12-2026" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
          <table className="w-full border-collapse border border-slate-300">
            <thead className="bg-slate-100">
              <tr><th className="border border-slate-300 px-2 py-1.5 text-left">Liabilities & Equity</th><th className="border border-slate-300 px-2 py-1.5 text-right">Amount (₹)</th></tr>
            </thead>
            <tbody>
              <tr><td className="border border-slate-300 px-2 py-1">Capital Account</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">12,50,000.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">Current Year Net Profit (P&L)</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">4,85,400.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">Sundry Creditors</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">3,20,600.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">GST Output Payable</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">44,000.00</td></tr>
              <tr className="bg-indigo-50 font-extrabold"><td className="border border-slate-300 px-2 py-1.5">Total Liabilities</td><td className="border border-slate-300 px-2 py-1.5 text-right font-mono">21,00,000.00</td></tr>
            </tbody>
          </table>
          <table className="w-full border-collapse border border-slate-300">
            <thead className="bg-slate-100">
              <tr><th className="border border-slate-300 px-2 py-1.5 text-left">Assets</th><th className="border border-slate-300 px-2 py-1.5 text-right">Amount (₹)</th></tr>
            </thead>
            <tbody>
              <tr><td className="border border-slate-300 px-2 py-1">Fixed Assets (Net)</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">6,40,000.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">Closing Stock Inventory</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">7,10,000.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">Sundry Debtors</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">4,90,000.00</td></tr>
              <tr><td className="border border-slate-300 px-2 py-1">Bank & Cash Balances</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">2,60,000.00</td></tr>
              <tr className="bg-indigo-50 font-extrabold"><td className="border border-slate-300 px-2 py-1.5">Total Assets</td><td className="border border-slate-300 px-2 py-1.5 text-right font-mono">21,00,000.00</td></tr>
            </tbody>
          </table>
        </div>
        <div className="mt-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap justify-between text-[11px] font-semibold">
          <span>Gross Sales: <strong className="font-mono">₹38,40,000</strong></span>
          <span>Gross Profit: <strong className="font-mono text-emerald-700">₹9,12,000</strong></span>
          <span>Net Profit: <strong className="font-mono text-indigo-700">₹4,85,400</strong></span>
          <span className="text-emerald-700">Difference: ₹0.00 (Matched)</span>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white text-slate-900 p-5 sm:p-6 rounded-xl border border-slate-200 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-rose-700 pb-3 mb-4">
        <div>
          <div className="text-lg font-extrabold text-rose-800">Shree Heritage Heights Co-op Housing Society</div>
          <div className="text-[11px] text-slate-600">Reg. No: RWA/MP/2021/488 · Bhopal - 462047</div>
        </div>
        <div className="text-right">
          <div className="inline-block px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-extrabold uppercase">Monthly Maintenance Bill</div>
          <div className="text-[11px] font-mono text-slate-600 mt-1">Flat: B-402 (1,450 Sq.ft) · Dec 2026</div>
        </div>
      </div>
      <table className="w-full border-collapse border border-slate-300 text-[11px] mb-4">
        <thead className="bg-slate-100">
          <tr>
            <th className="border border-slate-300 px-2 py-1.5 text-left">Particulars</th>
            <th className="border border-slate-300 px-2 py-1.5 text-right">Amount (₹)</th>
          </tr>
        </thead>
        <tbody>
          <tr><td className="border border-slate-300 px-2 py-1">General Maintenance Charges</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">2,200.00</td></tr>
          <tr><td className="border border-slate-300 px-2 py-1">Sinking Fund Contribution</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">350.00</td></tr>
          <tr><td className="border border-slate-300 px-2 py-1">Repair & Lift Maintenance Fund</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">450.00</td></tr>
          <tr><td className="border border-slate-300 px-2 py-1">Water & Common Electricity</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">500.00</td></tr>
          <tr><td className="border border-slate-300 px-2 py-1 text-slate-500">GST (Exempt — below ₹7,500/month threshold)</td><td className="border border-slate-300 px-2 py-1 text-right font-mono">0.00</td></tr>
          <tr className="bg-rose-50 font-extrabold"><td className="border border-slate-300 px-2 py-1.5">Total Payable by 10-01-2027</td><td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-rose-800">₹3,500.00</td></tr>
        </tbody>
      </table>
      <div className="flex items-center gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
        <div className="bg-white p-1.5 rounded border border-slate-200 shrink-0">
          <QRCodeSVG value="upi://pay?pa=society@upi&pn=HeritageHeightsRWA&am=3500&tn=Flat-B402-Dec26&cu=INR" size={52} />
        </div>
        <div className="text-[11px] text-slate-600">
          <div className="font-bold text-slate-900">Instant Flat UPI Payment QR</div>
          <div>Auto-reconciled with Flat Ledger & receipt issued via WhatsApp.</div>
        </div>
      </div>
    </div>
  );
};

interface ReadyFormatsSectionProps {
  isHindi: boolean;
  isSiteDark: boolean;
  activeFormat: ReadyFormatId | null;
  onChangeFormat: (id: ReadyFormatId | null) => void;
  onStartFreeTrial: () => void;
}

export const ReadyFormatsSection: React.FC<ReadyFormatsSectionProps> = ({
  isHindi,
  isSiteDark,
  activeFormat,
  onChangeFormat,
  onStartFreeTrial,
}) => {
  const printRef = useRef<HTMLDivElement>(null);
  const selectedMeta = READY_FORMATS.find((f) => f.id === activeFormat) || null;

  return (
    <div id="ready-formats" className="scroll-mt-24 pt-12 space-y-6">
      <div className="text-center max-w-3xl mx-auto space-y-2.5">
        <div className={`text-xs font-bold tracking-wider uppercase ${isSiteDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
          {isHindi ? 'प्रिंट के लिए तैयार टेम्पलेट्स' : 'Printable Accounting Templates'}
        </div>
        <h3 className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
          {isHindi ? 'HisabVeda रेडी बिज़नेस फ़ॉर्मेट्स' : 'HisabVeda Ready Formats'}
        </h3>
        <p className={`text-sm sm:text-base leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
          {isHindi
            ? 'किसी भी फ़ॉर्मेट पर क्लिक करें, साफ़ प्रिंटेबल प्रीव्यू देखें और फ्री ट्रायल में सीधे लाइव उपयोग करें।'
            : 'Click any accounting format to preview a clean printable HisabVeda template and launch it live in your free trial.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {READY_FORMATS.map((fmt) => {
          const Icon = fmt.icon;
          return (
            <button
              key={fmt.id}
              type="button"
              onClick={() => onChangeFormat(fmt.id)}
              className={`group text-left rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all cursor-pointer hover:-translate-y-0.5 hover:shadow-md ${
                isSiteDark
                  ? 'bg-slate-900 border-slate-800 hover:border-indigo-500/60'
                  : 'bg-white border-slate-200/90 hover:border-indigo-300'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${isSiteDark ? fmt.accentDark : fmt.accentLight}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-md border ${
                    isSiteDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}>
                    {isHindi ? fmt.tagHi : fmt.tagEn}
                  </span>
                </div>
                <div>
                  <div className={`text-sm font-extrabold leading-snug ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                    {isHindi ? fmt.titleHi : fmt.titleEn}
                  </div>
                  <p className={`text-xs mt-1 leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {isHindi ? fmt.descHi : fmt.descEn}
                  </p>
                </div>
              </div>
              <div className={`pt-2 border-t flex items-center justify-between text-xs font-bold ${
                isSiteDark ? 'border-slate-800 text-indigo-300' : 'border-slate-100 text-indigo-600'
              }`}>
                <span className="inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" />
                  {isHindi ? 'प्रीव्यू देखें' : 'Preview Format'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Direct Branded Excel (.xlsx) Template Downloads */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 ${
          isSiteDark
            ? 'bg-slate-900 border-slate-800'
            : 'bg-white border-slate-200/90'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h4 className={`text-sm sm:text-base font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                {isHindi ? 'ब्रांडेड Excel (.xlsx) टेम्पलेट्स सीधे डाउनलोड करें' : 'Download Ready Excel (.xlsx) Templates'}
              </h4>
              <p className={`text-xs ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'फ़ॉर्मूला-युक्त 6 मुफ्त Excel फ़ॉर्मेट्स — Excel, Google Sheets व HisabVeda ERP के साथ तुरंत उपयोग करें।'
                  : 'Six formula-ready branded spreadsheets compatible with Microsoft Excel, Google Sheets & HisabVeda ERP.'}
              </p>
            </div>
          </div>
          <span className={`text-[10px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-md border ${
            isSiteDark
              ? 'bg-emerald-950/70 border-emerald-800 text-emerald-300'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}>
            {isHindi ? '6 निःशुल्क .xlsx फ़ाइलें' : '6 Free .xlsx Files'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {BRANDED_EXCEL_TEMPLATES.map((tpl) => (
            <a
              key={tpl.id}
              href={tpl.href}
              download={tpl.filename}
              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-xs font-bold transition ${
                isSiteDark
                  ? 'bg-slate-950/70 hover:bg-slate-800 border-slate-700 text-slate-100 hover:border-emerald-500/60'
                  : 'bg-slate-50/80 hover:bg-emerald-50 border-slate-200 text-slate-800 hover:border-emerald-300'
              }`}
            >
              <span className="truncate">{isHindi ? tpl.labelHi : tpl.labelEn}</span>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                <Download className="w-3.5 h-3.5" />
                <span>.xlsx</span>
              </span>
            </a>
          ))}
        </div>
      </div>

      {/* Format Preview Modal */}
      {selectedMeta && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={selectedMeta.titleEn}
          onClick={(e) => {
            if (e.target === e.currentTarget) onChangeFormat(null);
          }}
        >
          <div className={`w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border shadow-2xl p-4 sm:p-6 space-y-4 ${
            isSiteDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
          }`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="w-5 h-5 text-indigo-500 shrink-0" />
                <div>
                  <h4 className={`text-base sm:text-lg font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                    {isHindi ? selectedMeta.titleHi : selectedMeta.titleEn}
                  </h4>
                  <p className={`text-xs ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {isHindi ? 'साफ़ प्रिंटेबल HisabVeda टेम्पलेट प्रीव्यू' : 'Clean printable HisabVeda ERP template preview'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {FORMAT_EXCEL_MAP[selectedMeta.id] && (
                  <a
                    href={FORMAT_EXCEL_MAP[selectedMeta.id]!.href}
                    download={FORMAT_EXCEL_MAP[selectedMeta.id]!.filename}
                    className="px-3 py-1.5 rounded-lg border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white hv-keep-white text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'Excel (.xlsx) डाउनलोड' : 'Download Excel (.xlsx)'}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => safePrintElement(printRef.current, selectedMeta.titleEn)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                    isSiteDark
                      ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-white'
                      : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                  }`}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'प्रिंट / PDF' : 'Print / PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeFormat(null)}
                  className={`p-2 rounded-lg border cursor-pointer transition ${
                    isSiteDark
                      ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                      : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
                  }`}
                  aria-label="Close format preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div ref={printRef} className="overflow-x-auto">
              <FormatPreviewDocument formatId={selectedMeta.id} />
            </div>

            <div className={`pt-3 border-t flex flex-wrap items-center justify-between gap-3 ${
              isSiteDark ? 'border-slate-800' : 'border-slate-200'
            }`}>
              <p className={`text-xs ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'अपनी कंपनी के लोगो, GSTIN और डिजिटल हस्ताक्षर के साथ यह फ़ॉर्मेट स्वचालित रूप से तैयार करें।'
                  : 'Auto-populate this format with your own company logo, GSTIN, live ledger totals & UPI QR.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onChangeFormat(null);
                  onStartFreeTrial();
                }}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white hv-keep-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
              >
                <span>{isHindi ? 'फ्री ट्रायल में लाइव उपयोग करें →' : 'Use Live in Free Trial →'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
