import React, { useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowRight,
  Barcode,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  DatabaseZap,
  FileCheck2,
  FileText,
  Plus,
  Printer,
  QrCode,
  ReceiptIndianRupee,
  Trash2,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  convertAmountToIndianWords,
  encodeCode128B,
  encodeEan13,
  EncodedBarcode,
} from './barcodeEncoder';
import { ReadyFormatId, ReadyFormatsSection } from './ReadyFormatsSection';
import { safePrintElement } from './safePrint';

export type { ReadyFormatId };

export type FreeToolId =
  | 'GST_CALC'
  | 'GST_INVOICE'
  | 'QUOTATION'
  | 'UPI_QR'
  | 'BARCODE'
  | 'PURCHASE_ORDER'
  | 'PAYMENT_RECEIPT'
  | 'MIGRATION_CHECKER';

interface ToolCardMeta {
  id: FreeToolId;
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
  badgeEn: string;
  badgeHi: string;
  icon: React.ComponentType<{ className?: string }>;
  accentLight: string;
  accentDark: string;
}

const FREE_TOOLS: ToolCardMeta[] = [
  {
    id: 'GST_CALC',
    titleEn: 'GST Calculator',
    titleHi: 'GST कैलकुलेटर',
    descEn: 'Instant Inclusive / Exclusive GST calculator with CGST, SGST & IGST split.',
    descHi: 'Inclusive / Exclusive GST और CGST, SGST व IGST का तुरंत विभाजन।',
    badgeEn: 'Instant Math',
    badgeHi: 'तुरंत गणना',
    icon: Calculator,
    accentLight: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    accentDark: 'bg-indigo-950/70 text-indigo-300 border-indigo-800',
  },
  {
    id: 'GST_INVOICE',
    titleEn: 'Instant GST Invoice Generator',
    titleHi: 'इंस्टेंट GST इनवॉइस जेनरेटर',
    descEn: 'Create a quick printable / PDF GST tax invoice with live HSN & tax totals.',
    descHi: 'HSN व लाइव टैक्स टोटल के साथ तुरंत प्रिंटेबल / PDF टैक्स इनवॉइस बनाएं।',
    badgeEn: 'Print / PDF',
    badgeHi: 'प्रिंट / PDF',
    icon: FileText,
    accentLight: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    accentDark: 'bg-emerald-950/70 text-emerald-300 border-emerald-800',
  },
  {
    id: 'QUOTATION',
    titleEn: 'Quotation & Estimate Maker',
    titleHi: 'कोटेशन व एस्टिमेट मेकर',
    descEn: 'Draft clean customer estimates with validity dates, items, GST & print ready.',
    descHi: 'वैधता तिथि, आइटम, GST व प्रिंट के साथ प्रोफेशनल कोटेशन तैयार करें।',
    badgeEn: 'Sales Tool',
    badgeHi: 'सेल्स टूल',
    icon: FileCheck2,
    accentLight: 'bg-sky-50 text-sky-700 border-sky-200',
    accentDark: 'bg-sky-950/70 text-sky-300 border-sky-800',
  },
  {
    id: 'UPI_QR',
    titleEn: 'UPI Payment QR Code Generator',
    titleHi: 'UPI पेमेंट QR कोड जेनरेटर',
    descEn: 'Enter UPI ID & amount to generate a scannable payment QR standee card.',
    descHi: 'UPI ID और राशि डालकर तुरंत स्कैन योग्य पेमेंट QR कार्ड बनाएं।',
    badgeEn: 'Live QR',
    badgeHi: 'लाइव QR',
    icon: QrCode,
    accentLight: 'bg-violet-50 text-violet-700 border-violet-200',
    accentDark: 'bg-violet-950/70 text-violet-300 border-violet-800',
  },
  {
    id: 'BARCODE',
    titleEn: 'Online Barcode Label Generator',
    titleHi: 'ऑनलाइन बारकोड लेबल जेनरेटर',
    descEn: 'Generate printable Code-128 & EAN-13 product barcode sticker sheets.',
    descHi: 'प्रिंटेबल Code-128 व EAN-13 प्रोडक्ट बारकोड स्टिकर शीट तैयार करें।',
    badgeEn: 'Code-128 / EAN',
    badgeHi: 'Code-128 / EAN',
    icon: Barcode,
    accentLight: 'bg-amber-50 text-amber-700 border-amber-200',
    accentDark: 'bg-amber-950/70 text-amber-300 border-amber-800',
  },
  {
    id: 'PURCHASE_ORDER',
    titleEn: 'Purchase Order (PO) Generator',
    titleHi: 'परचेज़ ऑर्डर (PO) जेनरेटर',
    descEn: 'Generate structured vendor POs with expected delivery dates & GST summary.',
    descHi: 'डिलीवरी तिथि और GST समरी के साथ सप्लायर के लिए PO तुरंत बनाएं।',
    badgeEn: 'Procurement',
    badgeHi: 'खरीद टूल',
    icon: ClipboardList,
    accentLight: 'bg-teal-50 text-teal-700 border-teal-200',
    accentDark: 'bg-teal-950/70 text-teal-300 border-teal-800',
  },
  {
    id: 'PAYMENT_RECEIPT',
    titleEn: 'Payment Receipt Maker',
    titleHi: 'पेमेंट रसीद मेकर',
    descEn: 'Issue instant printable receipts with auto Indian amount-in-words & UTR ref.',
    descHi: 'भारतीय शब्दों में राशि व UTR रेफरेंस के साथ तुरंत रसीद प्रिंट करें।',
    badgeEn: 'Voucher',
    badgeHi: 'वाउचर',
    icon: ReceiptIndianRupee,
    accentLight: 'bg-rose-50 text-rose-700 border-rose-200',
    accentDark: 'bg-rose-950/70 text-rose-300 border-rose-800',
  },
  {
    id: 'MIGRATION_CHECKER',
    titleEn: 'Vyapar (.vyp) & Tally Migration Checker',
    titleHi: 'Vyapar (.vyp) व Tally माइग्रेशन चेकर',
    descEn: 'Check any .vyp, .zip, or Tally .xml backup locally right in your browser.',
    descHi: 'अपने ब्राउज़र में सुरक्षित रूप से .vyp, .zip या Tally .xml बैकअप जांचें।',
    badgeEn: '100% Local Check',
    badgeHi: 'लोकल जाँच',
    icon: DatabaseZap,
    accentLight: 'bg-slate-100 text-slate-800 border-slate-300',
    accentDark: 'bg-slate-800 text-slate-200 border-slate-700',
  },
];

interface LineItem {
  id: string;
  desc: string;
  hsn: string;
  qty: number;
  rate: number;
  gst: number;
}

const fmtINR = (val: number) =>
  new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(val) ? val : 0);

const BarcodeSvgGraphic: React.FC<{ encoded: EncodedBarcode; height?: number }> = ({
  encoded,
  height = 54,
}) => {
  if (encoded.error || encoded.bars.length === 0) {
    return (
      <div className="text-[11px] text-rose-600 font-medium py-3 text-center">
        {encoded.error || 'Enter a valid code'}
      </div>
    );
  }

  let cursorX = encoded.quietZone;
  const rects: React.ReactElement[] = [];
  encoded.bars.forEach((w, idx) => {
    if (idx % 2 === 0) {
      rects.push(<rect key={idx} x={cursorX} y={0} width={w} height={height} fill="#0f172a" />);
    }
    cursorX += w;
  });

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${encoded.totalModules} ${height}`}
        className="w-full max-w-[260px] h-auto"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${encoded.format} barcode ${encoded.humanReadable}`}
      >
        <rect x={0} y={0} width={encoded.totalModules} height={height} fill="#ffffff" />
        {rects}
      </svg>
      <span className="font-mono text-[11px] font-bold tracking-[0.16em] text-slate-900 mt-1">
        {encoded.humanReadable}
      </span>
    </div>
  );
};

interface MigrationReport {
  fileName: string;
  fileSizeKB: string;
  detectedType: string;
  ready: boolean;
  details: { label: string; value: string }[];
  note: string;
}

/* ---------------- INDIVIDUAL TOOL WORKSPACES ---------------- */

const GstCalculatorTool: React.FC<{ isHindi: boolean }> = ({ isHindi }) => {
  const [amount, setAmount] = useState<string>('10000');
  const [rate, setRate] = useState<number>(18);
  const [mode, setMode] = useState<'EXCLUSIVE' | 'INCLUSIVE'>('EXCLUSIVE');
  const [supplyType, setSupplyType] = useState<'INTRA' | 'INTER'>('INTRA');
  const [copied, setCopied] = useState(false);

  const calc = useMemo(() => {
    const raw = Math.max(0, Number(amount) || 0);
    const taxable = mode === 'EXCLUSIVE' ? raw : raw / (1 + rate / 100);
    const totalTax = mode === 'EXCLUSIVE' ? raw * (rate / 100) : raw - taxable;
    const total = taxable + totalTax;
    return {
      taxable,
      totalTax,
      cgst: supplyType === 'INTRA' ? totalTax / 2 : 0,
      sgst: supplyType === 'INTRA' ? totalTax / 2 : 0,
      igst: supplyType === 'INTER' ? totalTax : 0,
      total,
    };
  }, [amount, rate, mode, supplyType]);

  const handleCopy = () => {
    const text = `HisabVeda GST Summary (${mode})\nTaxable Value: ₹${fmtINR(calc.taxable)}\nGST (${rate}%): ₹${fmtINR(calc.totalTax)}${
      supplyType === 'INTRA'
        ? ` (CGST ₹${fmtINR(calc.cgst)} + SGST ₹${fmtINR(calc.sgst)})`
        : ` (IGST ₹${fmtINR(calc.igst)})`
    }\nGrand Total: ₹${fmtINR(calc.total)}`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
      <div className="md:col-span-6 space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(['EXCLUSIVE', 'INCLUSIVE'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                mode === m
                  ? 'bg-indigo-600 border-indigo-600 text-white hv-keep-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {m === 'EXCLUSIVE'
                ? isHindi ? 'GST अलग (Exclusive)' : 'GST Exclusive (+GST)'
                : isHindi ? 'GST सहित (Inclusive)' : 'GST Inclusive (Remove)'}
            </button>
          ))}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            {mode === 'EXCLUSIVE'
              ? isHindi ? 'मूल राशि (₹ Taxable Amount)' : 'Base Amount (₹ Before GST)'
              : isHindi ? 'कुल राशि (₹ Incl. GST)' : 'Gross Amount (₹ Including GST)'}
          </label>
          <input
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono text-base font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">
            {isHindi ? 'GST दर चुनें (%)' : 'GST Rate (%)'}
          </label>
          <div className="grid grid-cols-5 gap-2">
            {[0, 5, 12, 18, 28].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRate(r)}
                className={`py-2 rounded-lg border text-xs font-bold cursor-pointer transition ${
                  rate === r
                    ? 'bg-indigo-600 border-indigo-600 text-white hv-keep-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {r}%
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSupplyType('INTRA')}
            className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
              supplyType === 'INTRA'
                ? 'bg-emerald-600 border-emerald-600 text-white hv-keep-white'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Intra-State (CGST + SGST)
          </button>
          <button
            type="button"
            onClick={() => setSupplyType('INTER')}
            className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
              supplyType === 'INTER'
                ? 'bg-emerald-600 border-emerald-600 text-white hv-keep-white'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            Inter-State (IGST)
          </button>
        </div>
      </div>

      <div className="md:col-span-6 rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
        <div className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
          {isHindi ? 'लाइव GST विभाजन' : 'Live GST Breakdown'}
        </div>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between p-2.5 rounded-xl bg-white border border-slate-200">
            <span className="text-slate-600 font-medium">Taxable Value</span>
            <span className="font-mono font-bold text-slate-900">₹{fmtINR(calc.taxable)}</span>
          </div>
          {supplyType === 'INTRA' ? (
            <>
              <div className="flex justify-between px-2.5 py-2 rounded-xl bg-white border border-slate-200">
                <span className="text-slate-600">CGST ({rate / 2}%)</span>
                <span className="font-mono font-bold text-indigo-700">₹{fmtINR(calc.cgst)}</span>
              </div>
              <div className="flex justify-between px-2.5 py-2 rounded-xl bg-white border border-slate-200">
                <span className="text-slate-600">SGST ({rate / 2}%)</span>
                <span className="font-mono font-bold text-indigo-700">₹{fmtINR(calc.sgst)}</span>
              </div>
            </>
          ) : (
            <div className="flex justify-between px-2.5 py-2 rounded-xl bg-white border border-slate-200">
              <span className="text-slate-600">IGST ({rate}%)</span>
              <span className="font-mono font-bold text-indigo-700">₹{fmtINR(calc.igst)}</span>
            </div>
          )}
          <div className="flex justify-between p-3 rounded-xl bg-indigo-600 text-white hv-keep-white">
            <span className="font-bold">Grand Total</span>
            <span className="font-mono text-lg font-extrabold">₹{fmtINR(calc.total)}</span>
          </div>
        </div>
        <div className="text-[11px] text-slate-600">
          <strong>In Words:</strong> {convertAmountToIndianWords(calc.total)}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="w-full py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied!' : isHindi ? 'सारांश कॉपी करें' : 'Copy Breakdown Summary'}</span>
        </button>
      </div>
    </div>
  );
};

interface DocumentMakerProps {
  docType: 'INVOICE' | 'QUOTATION' | 'PO';
  isHindi: boolean;
}

const DocumentMakerTool: React.FC<DocumentMakerProps> = ({ docType, isHindi }) => {
  const printRef = useRef<HTMLDivElement>(null);
  const today = new Date().toISOString().slice(0, 10);
  const [seller, setSeller] = useState('My Business Enterprises');
  const [sellerGstin, setSellerGstin] = useState('23AABCM1234F1Z5');
  const [partyLabel, setPartyLabel] = useState(
    docType === 'PO' ? 'Bharat Distributors Pvt. Ltd.' : 'Sharma Retail Store'
  );
  const [partyGstin, setPartyGstin] = useState('23AAECS9876K1Z2');
  const [docNo, setDocNo] = useState(
    docType === 'INVOICE' ? 'INV-001' : docType === 'QUOTATION' ? 'QTN-001' : 'PO-001'
  );
  const [docDate, setDocDate] = useState(today);
  const [extraDate, setExtraDate] = useState(today);
  const [supplyType, setSupplyType] = useState<'INTRA' | 'INTER'>('INTRA');
  const [items, setItems] = useState<LineItem[]>([
    { id: '1', desc: 'Standard Product Item A', hsn: '8471', qty: 2, rate: 1500, gst: 18 },
  ]);

  const title =
    docType === 'INVOICE' ? 'TAX INVOICE' : docType === 'QUOTATION' ? 'QUOTATION / ESTIMATE' : 'PURCHASE ORDER';

  const totals = useMemo(() => {
    let taxable = 0;
    let tax = 0;
    items.forEach((it) => {
      const base = Math.max(0, it.qty) * Math.max(0, it.rate);
      taxable += base;
      tax += base * (Math.max(0, it.gst) / 100);
    });
    return { taxable, tax, total: taxable + tax };
  }, [items]);

  const updateItem = (id: string, patch: Partial<LineItem>) =>
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <input value={seller} onChange={(e) => setSeller(e.target.value)} placeholder="Your Business Name" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900" />
        <input value={sellerGstin} onChange={(e) => setSellerGstin(e.target.value)} placeholder="Your GSTIN" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono" />
        <input value={partyLabel} onChange={(e) => setPartyLabel(e.target.value)} placeholder={docType === 'PO' ? 'Vendor Name' : 'Customer Name'} className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900" />
        <input value={partyGstin} onChange={(e) => setPartyGstin(e.target.value)} placeholder="Party GSTIN" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono" />
        <input value={docNo} onChange={(e) => setDocNo(e.target.value)} placeholder="Doc No." className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono" />
        <input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900" />
        <input
          type="date"
          value={extraDate}
          onChange={(e) => setExtraDate(e.target.value)}
          title={docType === 'QUOTATION' ? 'Valid Until' : docType === 'PO' ? 'Delivery Date' : 'Due Date'}
          className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900"
        />
        <select
          value={supplyType}
          onChange={(e) => setSupplyType(e.target.value as 'INTRA' | 'INTER')}
          className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold"
        >
          <option value="INTRA">Intra-State (CGST+SGST)</option>
          <option value="INTER">Inter-State (IGST)</option>
        </select>
      </div>

      {/* Line Item Editor */}
      <div className="space-y-2">
        {items.map((it) => (
          <div key={it.id} className="grid grid-cols-12 gap-2 items-center text-xs">
            <input
              value={it.desc}
              onChange={(e) => updateItem(it.id, { desc: e.target.value })}
              placeholder="Description"
              className="col-span-12 sm:col-span-4 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
            />
            <input
              value={it.hsn}
              onChange={(e) => updateItem(it.id, { hsn: e.target.value })}
              placeholder="HSN"
              className="col-span-3 sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono"
            />
            <input
              type="number"
              min="1"
              value={it.qty}
              onChange={(e) => updateItem(it.id, { qty: Number(e.target.value) || 0 })}
              placeholder="Qty"
              className="col-span-3 sm:col-span-1 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono"
            />
            <input
              type="number"
              min="0"
              value={it.rate}
              onChange={(e) => updateItem(it.id, { rate: Number(e.target.value) || 0 })}
              placeholder="Rate"
              className="col-span-3 sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono"
            />
            <select
              value={it.gst}
              onChange={(e) => updateItem(it.id, { gst: Number(e.target.value) })}
              className="col-span-2 sm:col-span-2 px-1.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono"
            >
              {[0, 5, 12, 18, 28].map((r) => (
                <option key={r} value={r}>{r}% GST</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => items.length > 1 && setItems((prev) => prev.filter((x) => x.id !== it.id))}
              className="col-span-1 flex items-center justify-center p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
              aria-label="Remove line item"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <div className="flex flex-wrap justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setItems((prev) => [
                ...prev,
                { id: String(Date.now()), desc: 'New Item', hsn: '', qty: 1, rate: 500, gst: 18 },
              ])
            }
            className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isHindi ? 'आइटम जोड़ें' : 'Add Line Item'}</span>
          </button>
          <button
            type="button"
            onClick={() => safePrintElement(printRef.current, `${title}-${docNo}`)}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white hv-keep-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isHindi ? 'प्रिंट / Save PDF' : 'Print / Save PDF'}</span>
          </button>
        </div>
      </div>

      {/* Live Printable Preview */}
      <div ref={printRef} className="bg-white text-slate-900 rounded-xl border border-slate-300 p-4 sm:p-5 text-xs overflow-x-auto">
        <div className="flex flex-wrap justify-between gap-3 border-b-2 border-indigo-700 pb-2.5 mb-3">
          <div>
            <div className="text-base font-extrabold text-indigo-800">{seller || 'Your Business'}</div>
            <div className="font-mono text-[11px] text-slate-600">GSTIN: {sellerGstin || 'N/A'}</div>
          </div>
          <div className="sm:text-right">
            <div className="text-sm font-extrabold text-slate-900">{title}</div>
            <div className="font-mono text-[11px] text-slate-600">#{docNo} · Date: {docDate}</div>
            <div className="font-mono text-[10px] text-slate-500">
              {docType === 'QUOTATION' ? 'Valid Until' : docType === 'PO' ? 'Expected Delivery' : 'Due Date'}: {extraDate}
            </div>
          </div>
        </div>
        <div className="mb-3 text-[11px]">
          <span className="font-bold text-slate-500 uppercase">{docType === 'PO' ? 'Vendor: ' : 'Bill To: '}</span>
          <strong className="text-slate-900">{partyLabel}</strong>
          {partyGstin && <span className="font-mono text-slate-600"> · GSTIN: {partyGstin}</span>}
        </div>
        <table className="w-full border-collapse border border-slate-300 text-[11px] mb-3">
          <thead className="bg-slate-100">
            <tr>
              <th className="border border-slate-300 px-2 py-1 text-left">Description</th>
              <th className="border border-slate-300 px-2 py-1">HSN</th>
              <th className="border border-slate-300 px-2 py-1 text-right">Qty</th>
              <th className="border border-slate-300 px-2 py-1 text-right">Rate</th>
              <th className="border border-slate-300 px-2 py-1 text-right">GST</th>
              <th className="border border-slate-300 px-2 py-1 text-right">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => {
              const base = Math.max(0, it.qty) * Math.max(0, it.rate);
              const lineTotal = base * (1 + Math.max(0, it.gst) / 100);
              return (
                <tr key={it.id}>
                  <td className="border border-slate-300 px-2 py-1">{it.desc}</td>
                  <td className="border border-slate-300 px-2 py-1 text-center font-mono">{it.hsn || '—'}</td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">{it.qty}</td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">{fmtINR(it.rate)}</td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">{it.gst}%</td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono font-semibold">{fmtINR(lineTotal)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex flex-wrap justify-between gap-3 items-end">
          <div className="text-[10px] text-slate-600 max-w-xs">
            <strong>In Words:</strong> {convertAmountToIndianWords(totals.total)}
          </div>
          <div className="text-[11px] min-w-[200px] space-y-0.5">
            <div className="flex justify-between"><span>Taxable Value</span><span className="font-mono">₹{fmtINR(totals.taxable)}</span></div>
            {supplyType === 'INTRA' ? (
              <>
                <div className="flex justify-between"><span>CGST</span><span className="font-mono">₹{fmtINR(totals.tax / 2)}</span></div>
                <div className="flex justify-between"><span>SGST</span><span className="font-mono">₹{fmtINR(totals.tax / 2)}</span></div>
              </>
            ) : (
              <div className="flex justify-between"><span>IGST</span><span className="font-mono">₹{fmtINR(totals.tax)}</span></div>
            )}
            <div className="flex justify-between font-extrabold text-sm text-indigo-800 border-t border-slate-300 pt-1">
              <span>Total</span>
              <span className="font-mono">₹{fmtINR(totals.total)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const UpiQrTool: React.FC<{ isHindi: boolean }> = ({ isHindi }) => {
  const printRef = useRef<HTMLDivElement>(null);
  const [payeeName, setPayeeName] = useState('HisabVeda Demo Store');
  const [upiId, setUpiId] = useState('merchant@upi');
  const [amount, setAmount] = useState('500');
  const [note, setNote] = useState('Invoice Payment');
  const [copied, setCopied] = useState(false);

  const upiUri = useMemo(() => {
    const params = new URLSearchParams({
      pa: upiId.trim() || 'merchant@upi',
      pn: payeeName.trim() || 'Merchant',
      cu: 'INR',
    });
    const amtNum = Number(amount);
    if (amtNum > 0) params.set('am', amtNum.toFixed(2));
    if (note.trim()) params.set('tn', note.trim());
    return `upi://pay?${params.toString()}`;
  }, [payeeName, upiId, amount, note]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
      <div className="md:col-span-6 space-y-3 text-xs">
        <div>
          <label className="block font-bold text-slate-700 mb-1">Payee / Business Name</label>
          <input value={payeeName} onChange={(e) => setPayeeName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900" />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">UPI ID (VPA)</label>
          <input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="name@okhdfcbank" className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono" />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Amount (₹ — optional)</label>
          <input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono" />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Note / Bill Reference</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900" />
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(upiUri).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              });
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Link Copied' : 'Copy UPI Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => safePrintElement(printRef.current, `UPI-QR-${payeeName}`)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white hv-keep-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isHindi ? 'QR कार्ड प्रिंट करें' : 'Print QR Standee'}</span>
          </button>
        </div>
      </div>

      <div className="md:col-span-6 flex justify-center">
        <div ref={printRef} className="w-full max-w-[280px] rounded-2xl border-2 border-indigo-600 bg-white p-5 text-center shadow-sm space-y-2.5 text-slate-900">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">Scan & Pay via Any UPI App</div>
          <div className="text-sm font-extrabold">{payeeName || 'Merchant'}</div>
          <div className="inline-block p-2.5 rounded-xl border border-slate-200 bg-white">
            <QRCodeSVG value={upiUri} size={156} level="M" />
          </div>
          {Number(amount) > 0 && (
            <div className="text-lg font-extrabold font-mono text-emerald-700">₹{fmtINR(Number(amount))}</div>
          )}
          <div className="text-[11px] font-mono text-slate-600 break-all">{upiId || 'merchant@upi'}</div>
          <div className="text-[10px] text-slate-500">GPay · PhonePe · Paytm · BHIM</div>
        </div>
      </div>
    </div>
  );
};

const BarcodeGeneratorTool: React.FC<{ isHindi: boolean }> = ({ isHindi }) => {
  const printRef = useRef<HTMLDivElement>(null);
  const [format, setFormat] = useState<'CODE128' | 'EAN13'>('CODE128');
  const [code, setCode] = useState('HV-ITEM-1042');
  const [productName, setProductName] = useState('Cotton Polo Shirt (L)');
  const [price, setPrice] = useState('699');
  const [copies, setCopies] = useState(6);

  const encoded = useMemo(
    () => (format === 'CODE128' ? encodeCode128B(code) : encodeEan13(code)),
    [format, code]
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
        <select
          value={format}
          onChange={(e) => {
            const next = e.target.value as 'CODE128' | 'EAN13';
            setFormat(next);
            setCode(next === 'EAN13' ? '890123456789' : 'HV-ITEM-1042');
          }}
          className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-bold"
        >
          <option value="CODE128">Code-128 (SKU / Alpha)</option>
          <option value="EAN13">EAN-13 (12/13 Digits)</option>
        </select>
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code / SKU" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono" />
        <input value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="Product Name" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900" />
        <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="MRP (₹)" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono" />
        <select value={copies} onChange={(e) => setCopies(Number(e.target.value))} className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold">
          {[1, 4, 6, 9, 12, 18].map((n) => (
            <option key={n} value={n}>{n} Labels</option>
          ))}
        </select>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => safePrintElement(printRef.current, `Barcode-Labels-${code}`)}
          disabled={Boolean(encoded.error)}
          className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white hv-keep-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{isHindi ? 'बारकोड शीट प्रिंट करें' : 'Print Label Sheet'}</span>
        </button>
      </div>

      <div ref={printRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
        {Array.from({ length: copies }).map((_, idx) => (
          <div key={idx} className="bg-white border border-dashed border-slate-400 rounded-lg p-3 text-center space-y-1 text-slate-900">
            <div className="text-[11px] font-extrabold truncate">{productName || 'Product'}</div>
            <BarcodeSvgGraphic encoded={encoded} height={46} />
            {price && (
              <div className="text-[11px] font-bold font-mono text-slate-800">MRP: ₹{price}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

const PaymentReceiptTool: React.FC<{ isHindi: boolean }> = ({ isHindi }) => {
  const printRef = useRef<HTMLDivElement>(null);
  const [bizName, setBizName] = useState('My Business Enterprises');
  const [receiptNo, setReceiptNo] = useState('RCPT-001');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [receivedFrom, setReceivedFrom] = useState('Patel Traders');
  const [amount, setAmount] = useState('12500');
  const [mode, setMode] = useState('UPI');
  const [refNo, setRefNo] = useState('UTR435412890123');
  const [againstBill, setAgainstBill] = useState('INV-2026-0401');

  const amtNum = Math.max(0, Number(amount) || 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <input value={bizName} onChange={(e) => setBizName(e.target.value)} placeholder="Company Name" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900" />
        <input value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} placeholder="Receipt No." className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono" />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900" />
        <input value={receivedFrom} onChange={(e) => setReceivedFrom(e.target.value)} placeholder="Received From" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900" />
        <input type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount (₹)" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono" />
        <select value={mode} onChange={(e) => setMode(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold">
          <option value="UPI">UPI</option>
          <option value="NEFT / RTGS / IMPS">NEFT / RTGS / IMPS</option>
          <option value="Cash">Cash</option>
          <option value="Cheque">Cheque</option>
        </select>
        <input value={refNo} onChange={(e) => setRefNo(e.target.value)} placeholder="UTR / Cheque Ref" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono" />
        <input value={againstBill} onChange={(e) => setAgainstBill(e.target.value)} placeholder="Against Invoice" className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono" />
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => safePrintElement(printRef.current, `Receipt-${receiptNo}`)}
          className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white hv-keep-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{isHindi ? 'रसीद प्रिंट / PDF' : 'Print Receipt / PDF'}</span>
        </button>
      </div>

      <div ref={printRef} className="bg-white text-slate-900 rounded-xl border-2 border-emerald-600 p-5 space-y-3 text-xs">
        <div className="flex flex-wrap justify-between gap-2 border-b border-slate-200 pb-2.5">
          <div>
            <div className="text-base font-extrabold text-emerald-800">{bizName || 'Business'}</div>
            <div className="text-[11px] uppercase tracking-wider font-bold text-slate-500">Payment Receipt Voucher</div>
          </div>
          <div className="text-right font-mono text-[11px]">
            <div className="font-bold text-slate-900">#{receiptNo}</div>
            <div className="text-slate-600">Date: {date}</div>
          </div>
        </div>
        <div className="space-y-2 leading-relaxed">
          <div>Received with thanks from <strong className="underline decoration-dotted">{receivedFrom || '________'}</strong></div>
          <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 flex flex-wrap justify-between items-center gap-2">
            <span className="text-emerald-900 font-semibold">{convertAmountToIndianWords(amtNum)}</span>
            <span className="text-lg font-extrabold font-mono text-emerald-800">₹{fmtINR(amtNum)}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
            <div className="p-2 rounded bg-slate-50 border border-slate-200"><strong>Mode:</strong> {mode}</div>
            <div className="p-2 rounded bg-slate-50 border border-slate-200"><strong>Ref / UTR:</strong> <span className="font-mono">{refNo || '—'}</span></div>
            <div className="p-2 rounded bg-slate-50 border border-slate-200"><strong>Against:</strong> <span className="font-mono">{againstBill || 'On Account'}</span></div>
          </div>
        </div>
        <div className="pt-5 text-right text-[11px] font-bold text-slate-700">Authorised Signatory · {bizName}</div>
      </div>
    </div>
  );
};

const MigrationCheckerTool: React.FC<{ isHindi: boolean }> = ({ isHindi }) => {
  const [report, setReport] = useState<MigrationReport | null>(null);
  const [checking, setChecking] = useState(false);

  const inspectFile = async (file: File) => {
    setChecking(true);
    try {
      const lower = file.name.toLowerCase();
      const sizeKB = (file.size / 1024).toFixed(1);

      if (lower.endsWith('.vyp')) {
        const header = new TextDecoder().decode(await file.slice(0, 16).arrayBuffer());
        const isSqlite = header.startsWith('SQLite format 3');
        setReport({
          fileName: file.name,
          fileSizeKB: `${sizeKB} KB`,
          detectedType: isSqlite ? 'Vyapar Backup (.vyp SQLite)' : 'Vyapar File (.vyp)',
          ready: isSqlite,
          details: [
            { label: 'Database Engine', value: isSqlite ? 'Valid SQLite 3 Header' : 'Unrecognized header' },
            { label: 'Expected Tables', value: 'Parties, Items, Sales, Purchases, Payments' },
            { label: 'Import Cost in HisabVeda', value: 'Free (1-Click Browser Import)' },
          ],
          note: isSqlite
            ? 'Ready! Open HisabVeda ERP → Settings → Import from Vyapar to import parties, stock & bills in one click.'
            : 'This file does not appear to be an unencrypted SQLite .vyp backup. Try exporting a fresh backup from Vyapar.',
        });
      } else if (lower.endsWith('.zip')) {
        const zip = await JSZip.loadAsync(file);
        const entries = Object.keys(zip.files);
        const vypEntries = entries.filter((e) => e.toLowerCase().endsWith('.vyp'));
        const xmlEntries = entries.filter((e) => e.toLowerCase().endsWith('.xml'));
        setReport({
          fileName: file.name,
          fileSizeKB: `${sizeKB} KB`,
          detectedType: vypEntries.length > 0 ? 'Vyapar ZIP Backup (contains .vyp)' : 'ZIP Archive',
          ready: vypEntries.length > 0 || xmlEntries.length > 0,
          details: [
            { label: 'Files Inside ZIP', value: String(entries.length) },
            { label: '.vyp Backups Found', value: String(vypEntries.length) },
            { label: '.xml Files Found', value: String(xmlEntries.length) },
          ],
          note:
            vypEntries.length > 0
              ? `Found ${vypEntries[0]} — ready for 1-click Vyapar migration inside HisabVeda ERP.`
              : xmlEntries.length > 0
              ? 'XML files detected inside ZIP. Extract or upload Tally XML inside HisabVeda ERP.'
              : 'No .vyp or .xml file found inside this ZIP archive.',
        });
      } else if (lower.endsWith('.xml')) {
        const text = await file.text();
        const vouchers = (text.match(/<VOUCHER[\s>]/gi) || []).length;
        const ledgers = (text.match(/<LEDGER[\s>]/gi) || []).length;
        const stockItems = (text.match(/<STOCKITEM[\s>]/gi) || []).length;
        const companies = (text.match(/<COMPANY[\s>]/gi) || []).length;
        const isTally = vouchers > 0 || ledgers > 0 || stockItems > 0 || /TALLYMESSAGE|ENVELOPE/i.test(text);
        setReport({
          fileName: file.name,
          fileSizeKB: `${sizeKB} KB`,
          detectedType: isTally ? 'Tally Prime / ERP 9 XML' : 'Generic XML',
          ready: isTally,
          details: [
            { label: 'Ledgers Detected', value: String(ledgers) },
            { label: 'Stock Items Detected', value: String(stockItems) },
            { label: 'Vouchers Detected', value: String(vouchers) },
            { label: 'Company Blocks', value: String(companies) },
          ],
          note: isTally
            ? 'Valid Tally XML detected! Import directly via HisabVeda ERP → Settings → Tally XML Import.'
            : 'No Tally <LEDGER>, <STOCKITEM>, or <VOUCHER> tags found. Export Masters/Day Book as XML from Tally.',
        });
      } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv') || lower.endsWith('.json')) {
        setReport({
          fileName: file.name,
          fileSizeKB: `${sizeKB} KB`,
          detectedType: `Spreadsheet / Data (${lower.replace('.', '').toUpperCase()})`,
          ready: true,
          details: [
            { label: 'Format Status', value: 'Supported by Universal Importer' },
            { label: 'Privacy Check', value: 'Scanned 100% locally in browser' },
          ],
          note: 'Supported! Use HisabVeda ERP → Universal Importer to map columns safely with duplicate checks.',
        });
      } else {
        setReport({
          fileName: file.name,
          fileSizeKB: `${sizeKB} KB`,
          detectedType: 'Unsupported Format',
          ready: false,
          details: [{ label: 'Supported Formats', value: '.vyp, .zip, .xml, .xlsx, .xls, .csv, .json' }],
          note: 'Please select a Vyapar (.vyp/.zip), Tally (.xml), or Excel/CSV export file.',
        });
      }
    } catch {
      setReport({
        fileName: file.name,
        fileSizeKB: `${(file.size / 1024).toFixed(1)} KB`,
        detectedType: 'Read Error',
        ready: false,
        details: [],
        note: 'Could not read this file. Make sure it is not password-protected or corrupted.',
      });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 hover:bg-indigo-50 text-center cursor-pointer transition">
        <Upload className="w-7 h-7 text-indigo-600" />
        <div className="font-extrabold text-sm text-slate-900">
          {isHindi ? 'Vyapar (.vyp / .zip) या Tally (.xml) फ़ाइल चुनें' : 'Drop or select Vyapar (.vyp / .zip), Tally (.xml) or Excel'}
        </div>
        <div className="text-slate-600">
          {isHindi
            ? '100% सुरक्षित — आपकी फ़ाइल किसी सर्वर पर अपलोड नहीं होती, सीधे ब्राउज़र में जाँची जाती है।'
            : '100% private — inspected locally in your browser. Zero bytes uploaded to any server.'}
        </div>
        <input
          type="file"
          accept=".vyp,.zip,.xml,.xlsx,.xls,.csv,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) inspectFile(f);
            e.target.value = '';
          }}
        />
      </label>

      {checking && (
        <div className="text-center text-slate-600 font-semibold py-2">Analyzing file locally…</div>
      )}

      {report && (
        <div className={`rounded-2xl border p-4 space-y-3 ${
          report.ready ? 'bg-emerald-50/70 border-emerald-200' : 'bg-amber-50/70 border-amber-200'
        }`}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              {report.ready ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
              )}
              <div>
                <div className="font-extrabold text-slate-900">{report.fileName} ({report.fileSizeKB})</div>
                <div className="text-[11px] font-semibold text-slate-700">{report.detectedType}</div>
              </div>
            </div>
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
              report.ready ? 'bg-emerald-600 text-white hv-keep-white' : 'bg-amber-600 text-white hv-keep-white'
            }`}>
              {report.ready ? 'Migration Ready' : 'Needs Check'}
            </span>
          </div>
          {report.details.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {report.details.map((d) => (
                <div key={d.label} className="p-2 rounded-lg bg-white border border-slate-200">
                  <div className="text-[10px] text-slate-500 font-semibold">{d.label}</div>
                  <div className="font-bold text-slate-900 font-mono mt-0.5">{d.value}</div>
                </div>
              ))}
            </div>
          )}
          <p className="text-slate-700 leading-relaxed">{report.note}</p>
        </div>
      )}
    </div>
  );
};

/* ---------------- MAIN HUB COMPONENT ---------------- */

interface FreeToolsAndFormatsHubProps {
  isHindi: boolean;
  isSiteDark: boolean;
  activeTool: FreeToolId | null;
  onChangeTool: (id: FreeToolId | null) => void;
  activeFormat: ReadyFormatId | null;
  onChangeFormat: (id: ReadyFormatId | null) => void;
  onLaunchDemo: () => void;
  onStartFreeTrial: () => void;
}

export const FreeToolsAndFormatsHub: React.FC<FreeToolsAndFormatsHubProps> = ({
  isHindi,
  isSiteDark,
  activeTool,
  onChangeTool,
  activeFormat,
  onChangeFormat,
  onLaunchDemo,
  onStartFreeTrial,
}) => {
  const selectedToolMeta = FREE_TOOLS.find((t) => t.id === activeTool) || null;

  return (
    <section
      id="free-tools"
      className={`scroll-mt-24 py-16 border-b transition-colors duration-200 ${
        isSiteDark
          ? 'bg-slate-950 border-slate-800 text-slate-100'
          : 'bg-slate-50/70 border-slate-200/80 text-slate-900'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Section Heading */}
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <div className={`text-xs font-bold tracking-wider uppercase ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
            {isHindi ? 'बिना लॉगिन · तुरंत उपयोग करें' : 'No Login Required · Instant In-Browser Tools'}
          </div>
          <h2 className={`text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
            {isHindi
              ? 'HisabVeda निःशुल्क बिज़नेस टूल्स'
              : 'HisabVeda Free Business Tools'}
          </h2>
          <p className={`text-sm sm:text-base leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
            {isHindi
              ? 'GST गणना, इनवॉइस, कोटेशन, UPI QR, बारकोड लेबल और Vyapar/Tally बैकअप जाँचने के लिए 8 तैयार ऑनलाइन टूल्स।'
              : 'Eight fast, practical mini-calculators and printable generators built for Indian business owners—ready to use right here with zero signup.'}
          </p>
        </div>

        {/* 8 Interactive Tool Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {FREE_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onChangeTool(tool.id)}
                className={`group text-left rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all cursor-pointer hover:-translate-y-0.5 hover:shadow-md ${
                  isSiteDark
                    ? 'bg-slate-900 border-slate-800 hover:border-indigo-500/60'
                    : 'bg-white border-slate-200/90 hover:border-indigo-300'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${isSiteDark ? tool.accentDark : tool.accentLight}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-md border ${
                      isSiteDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}>
                      {isHindi ? tool.badgeHi : tool.badgeEn}
                    </span>
                  </div>
                  <div>
                    <h3 className={`text-sm font-extrabold leading-snug ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                      {isHindi ? tool.titleHi : tool.titleEn}
                    </h3>
                    <p className={`text-xs mt-1 leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {isHindi ? tool.descHi : tool.descEn}
                    </p>
                  </div>
                </div>
                <div className={`pt-2.5 border-t flex items-center justify-between text-xs font-bold ${
                  isSiteDark ? 'border-slate-800 text-indigo-300' : 'border-slate-100 text-indigo-600'
                }`}>
                  <span>{isHindi ? 'टूल खोलें' : 'Open Free Tool'}</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>

        {/* Ready-to-Use Business & Accounting Formats Grid */}
        <ReadyFormatsSection
          isHindi={isHindi}
          isSiteDark={isSiteDark}
          activeFormat={activeFormat}
          onChangeFormat={onChangeFormat}
          onStartFreeTrial={onStartFreeTrial}
        />
      </div>

      {/* Instant Tool Modal */}
      {selectedToolMeta && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={selectedToolMeta.titleEn}
          onClick={(e) => {
            if (e.target === e.currentTarget) onChangeTool(null);
          }}
        >
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl p-4 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${selectedToolMeta.accentLight}`}>
                  <selectedToolMeta.icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                    {isHindi ? selectedToolMeta.titleHi : selectedToolMeta.titleEn}
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {isHindi ? 'बिना लॉगिन तुरंत उपयोग करें · 100% निःशुल्क' : 'Free instant tool — runs locally in your browser with no signup required'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onChangeTool(null)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0"
                aria-label="Close tool"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              {selectedToolMeta.id === 'GST_CALC' && <GstCalculatorTool isHindi={isHindi} />}
              {selectedToolMeta.id === 'GST_INVOICE' && <DocumentMakerTool docType="INVOICE" isHindi={isHindi} />}
              {selectedToolMeta.id === 'QUOTATION' && <DocumentMakerTool docType="QUOTATION" isHindi={isHindi} />}
              {selectedToolMeta.id === 'PURCHASE_ORDER' && <DocumentMakerTool docType="PO" isHindi={isHindi} />}
              {selectedToolMeta.id === 'UPI_QR' && <UpiQrTool isHindi={isHindi} />}
              {selectedToolMeta.id === 'BARCODE' && <BarcodeGeneratorTool isHindi={isHindi} />}
              {selectedToolMeta.id === 'PAYMENT_RECEIPT' && <PaymentReceiptTool isHindi={isHindi} />}
              {selectedToolMeta.id === 'MIGRATION_CHECKER' && <MigrationCheckerTool isHindi={isHindi} />}
            </div>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-600">
                {isHindi
                  ? 'ऑटोमैटिक लेज़र, GSTR रिपोर्ट, स्टॉक अपडेट और क्लाउड बैकअप चाहिए?'
                  : 'Want auto-saved ledgers, GSTR-1/2B/3B reports, stock sync & WhatsApp sharing?'}
              </span>
              <button
                type="button"
                onClick={() => {
                  onChangeTool(null);
                  onLaunchDemo();
                }}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white hv-keep-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
              >
                <span>{isHindi ? 'HisabVeda ERP में सेव व ऑटोमेट करें →' : 'Save & Automate in HisabVeda ERP →'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
