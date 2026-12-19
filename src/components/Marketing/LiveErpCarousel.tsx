import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  FileText,
  History,
  Layers,
  Package,
  Pause,
  Play,
  Receipt,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { initialSampleData } from '../../data/sampleData';
import { formatCurrency } from '../../utils/storage';

interface LiveErpCarouselProps {
  isHindi: boolean;
  isSiteDark: boolean;
  onTryLiveDemo: () => void;
}

type SlideId = 'dashboard' | 'scanner' | 'inventory' | 'gst_audit' | 'society';

interface SlideMeta {
  id: SlideId;
  urlPath: string;
  labelEn: string;
  labelHi: string;
  shortEn: string;
  shortHi: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SLIDE_DURATION_MS = 4000;

const SLIDES: SlideMeta[] = [
  {
    id: 'dashboard',
    urlPath: 'app.hisabveda.com/dashboard',
    labelEn: '1. Executive Dashboard',
    labelHi: '1. मुख्य डैशबोर्ड',
    shortEn: 'Dashboard',
    shortHi: 'डैशबोर्ड',
    icon: BarChart3,
  },
  {
    id: 'scanner',
    urlPath: 'app.hisabveda.com/purchases/ai-scanner',
    labelEn: '2. AI Tally PDF Scanner',
    labelHi: '2. AI PDF बिल स्कैनर',
    shortEn: 'AI Scanner',
    shortHi: 'AI स्कैनर',
    icon: ScanLine,
  },
  {
    id: 'inventory',
    urlPath: 'app.hisabveda.com/inventory',
    labelEn: '3. Inventory & Barcode',
    labelHi: '3. इन्वेंटरी व बारकोड',
    shortEn: 'Inventory',
    shortHi: 'इन्वेंटरी',
    icon: Package,
  },
  {
    id: 'gst_audit',
    urlPath: 'app.hisabveda.com/gst-audit-trail',
    labelEn: '4. GSTR-1/2B/3B & MCA Audit',
    labelHi: '4. GST व MCA ऑडिट ट्रेल',
    shortEn: 'GST & Audit',
    shortHi: 'GST व ऑडिट',
    icon: ShieldCheck,
  },
  {
    id: 'society',
    urlPath: 'app.hisabveda.com/society-rwa',
    labelEn: '5. Housing Society & RWA',
    labelHi: '5. हाउसिंग सोसायटी (RWA)',
    shortEn: 'Society RWA',
    shortHi: 'सोसायटी',
    icon: Building2,
  },
];

const MONTHLY_TREND = [
  { month: 'Oct', sales: 185000, purchase: 112000 },
  { month: 'Nov', sales: 224000, purchase: 138000 },
  { month: 'Dec', sales: 268000, purchase: 149000 },
  { month: 'Jan', sales: 241000, purchase: 131000 },
  { month: 'Feb', sales: 294000, purchase: 162000 },
  { month: 'Mar', sales: 326000, purchase: 174000 },
];

const PDF_PAGES = [
  {
    page: 1,
    billNo: 'CHW/2025/482',
    date: '14 Mar 2025',
    vendor: 'Cybernet Hardware Wholesalers',
    gstin: '07AABCC1122D1ZI',
    taxable: 68500,
    cgst: 6165,
    sgst: 6165,
    total: 80830,
    items: [
      { desc: 'Smart POS Thermal Printer 80mm', hsn: '844332', qty: '10 Pcs', rate: 4200, gst: '18%' },
      { desc: 'Wireless 2D Barcode Scanner', hsn: '847190', qty: '8 Pcs', rate: 3312.5, gst: '18%' },
    ],
  },
  {
    page: 2,
    billNo: 'CHW/2025/483',
    date: '14 Mar 2025',
    vendor: 'Apex Medicos Pharma Distributors',
    gstin: '23AAACA4412M1Z7',
    taxable: 42000,
    cgst: 2520,
    sgst: 2520,
    total: 47040,
    items: [
      { desc: 'Paracetamol 650mg (Dolo 650)', hsn: '300490', qty: '800 Strip', rate: 25, gst: '12%' },
      { desc: 'Vitamin C Chewable Tablets', hsn: '300450', qty: '220 Strip', rate: 100, gst: '12%' },
    ],
  },
  {
    page: 3,
    billNo: 'CHW/2025/484',
    date: '15 Mar 2025',
    vendor: 'Narmada Packaging & Paper Co.',
    gstin: '23AABCN9104F1Z2',
    taxable: 18400,
    cgst: 1656,
    sgst: 1656,
    total: 21712,
    items: [
      { desc: 'Thermal Paper Roll 80mm × 50m', hsn: '481190', qty: '200 Roll', rate: 62, gst: '18%' },
      { desc: 'Adhesive Barcode Label Roll', hsn: '482110', qty: '60 Roll', rate: 100, gst: '18%' },
    ],
  },
];

const SOCIETY_FLATS = [
  { flat: 'A-101', member: 'Ramesh Tiwari', area: '1,250 sq.ft', maintenance: 2800, sinking: 400, water: 300, total: 3500, status: 'PAID' as const },
  { flat: 'A-102', member: 'Sunita Jain', area: '1,250 sq.ft', maintenance: 2800, sinking: 400, water: 300, total: 3500, status: 'DUE' as const },
  { flat: 'B-201', member: 'Dr. Anand Verma', area: '1,650 sq.ft', maintenance: 3600, sinking: 500, water: 350, total: 4450, status: 'PAID' as const },
  { flat: 'B-202', member: 'Meenakshi Rao', area: '1,650 sq.ft', maintenance: 3600, sinking: 500, water: 350, total: 4450, status: 'PAID' as const },
];

export const LiveErpCarousel: React.FC<LiveErpCarouselProps> = ({
  isHindi,
  isSiteDark,
  onTryLiveDemo,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [progressKey, setProgressKey] = useState(0);
  const [pdfPageIdx, setPdfPageIdx] = useState(0);
  const [openActionRowId, setOpenActionRowId] = useState<string | null>(null);
  const [selectedFlat, setSelectedFlat] = useState(SOCIETY_FLATS[0]);
  const [reducedMotion, setReducedMotion] = useState(false);
  const progressRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      setReducedMotion(mq.matches);
      const listener = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mq.addEventListener?.('change', listener);
      return () => mq.removeEventListener?.('change', listener);
    } catch {
      return undefined;
    }
  }, []);

  const isPaused = userPaused || isHovered || reducedMotion;

  useEffect(() => {
    if (isPaused) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDES.length);
      setProgressKey((k) => k + 1);
      setOpenActionRowId(null);
    }, SLIDE_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const handleSelectSlide = (idx: number) => {
    setActiveIndex(idx);
    setProgressKey((k) => k + 1);
    setUserPaused(true);
    setOpenActionRowId(null);
  };

  const handleTogglePause = () => {
    setUserPaused((prev) => {
      const next = !prev;
      if (!next) {
        setProgressKey((k) => k + 1);
      }
      return next;
    });
  };

  const sampleMetrics = useMemo(() => {
    const totalSales = initialSampleData.invoices.reduce((sum, inv) => sum + inv.grandTotal, 0);
    const totalReceivables = initialSampleData.invoices
      .filter((inv) => inv.status !== 'PAID')
      .reduce((sum, inv) => sum + (inv.grandTotal - (inv.amountPaid || 0)), 0);
    const bankAndCash = initialSampleData.accounts
      .filter((acc) => ['acc_cash', 'acc_hdfc', 'acc_icici'].includes(acc.id))
      .reduce((sum, acc) => sum + acc.openingBalance, 0);
    const stockValue = initialSampleData.items.reduce(
      (sum, item) => sum + item.purchasePrice * item.currentStock,
      0
    );
    return { totalSales, totalReceivables, bankAndCash, stockValue };
  }, []);

  const previewItems = useMemo(() => initialSampleData.items.slice(0, 5), []);
  const activeSlide = SLIDES[activeIndex];
  const currentPdf = PDF_PAGES[pdfPageIdx];
  const maxTrendValue = 340000;

  return (
    <div
      className={`mt-10 rounded-2xl border shadow-2xl overflow-hidden transition-colors duration-200 ${
        isSiteDark
          ? 'bg-slate-900 border-slate-800 text-slate-100'
          : 'bg-white border-slate-200/80 text-slate-900'
      }`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      aria-label={isHindi ? 'HisabVeda ERP लाइव स्क्रीन प्रीव्यू कैरोसेल' : 'HisabVeda ERP Live Screen Showcase Carousel'}
    >
      {/* DESKTOP APPLICATION WINDOW BAR */}
      <div
        className={`px-3 sm:px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2.5 ${
          isSiteDark
            ? 'bg-slate-950/90 border-slate-800'
            : 'bg-slate-50 border-slate-200/80'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
          </div>
          <div
            className={`hidden sm:flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-mono truncate max-w-[300px] md:max-w-none ${
              isSiteDark
                ? 'bg-slate-900 border-slate-800 text-slate-300'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">{activeSlide.urlPath}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleTogglePause}
            aria-label={userPaused ? 'Resume auto-play' : 'Pause auto-play'}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isSiteDark
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
            }`}
          >
            {userPaused ? (
              <>
                <Play className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>{isHindi ? 'चलाएँ' : 'Play'}</span>
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span>{isHindi ? 'रोकें' : 'Pause'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onTryLiveDemo}
            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white hv-keep-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isHindi ? 'इस स्क्रीन का लाइव डेमो →' : 'Try This Screen in Live Demo →'}</span>
          </button>
        </div>
      </div>

      {/* ANIMATED 4-SECOND PROGRESS BAR */}
      <div
        className={`h-1 w-full overflow-hidden ${
          isSiteDark ? 'bg-slate-800' : 'bg-slate-100'
        }`}
        aria-hidden="true"
      >
        <div
          ref={progressRef}
          key={`${activeIndex}-${progressKey}-${isPaused ? 'p' : 'r'}`}
          className="h-full bg-indigo-600 origin-left"
          style={{
            width: isPaused ? `${((activeIndex + 1) / SLIDES.length) * 100}%` : '100%',
            animation: isPaused ? 'none' : `hv-carousel-progress ${SLIDE_DURATION_MS}ms linear forwards`,
          }}
        />
      </div>
      <style>{`
        @keyframes hv-carousel-progress {
          from { transform: scaleX(0); }
          to { transform: scaleX(1); }
        }
      `}</style>

      {/* CLICKABLE MODULE PILLS STRIP */}
      <div
        className={`px-3 sm:px-5 py-2.5 border-b flex items-center gap-1.5 sm:gap-2 overflow-x-auto ${
          isSiteDark
            ? 'bg-slate-900 border-slate-800'
            : 'bg-white border-slate-200/80'
        }`}
        role="tablist"
        aria-label={isHindi ? 'ERP मॉड्यूल स्लाइड चुनें' : 'Select ERP module preview slide'}
      >
        {SLIDES.map((slide, idx) => {
          const Icon = slide.icon;
          const isActive = idx === activeIndex;
          return (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectSlide(idx)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                isActive
                  ? 'bg-indigo-600 text-white hv-keep-white border-indigo-600 shadow-xs'
                  : isSiteDark
                    ? 'bg-slate-800/70 hover:bg-slate-800 text-slate-300 border-slate-700'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white hv-keep-white' : 'text-indigo-500'}`} />
              <span className="hidden md:inline">{isHindi ? slide.labelHi : slide.labelEn}</span>
              <span className="md:hidden">{isHindi ? slide.shortHi : slide.shortEn}</span>
            </button>
          );
        })}
        <span
          className={`ml-auto pl-2 text-[11px] font-medium whitespace-nowrap shrink-0 hidden lg:inline ${
            isSiteDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {isHovered && !userPaused
            ? isHindi
              ? 'माउस हटाने पर फिर चलेगा'
              : 'Paused on hover'
            : `${activeIndex + 1} / ${SLIDES.length} · ${userPaused ? (isHindi ? 'रुका हुआ' : 'Paused') : '4s auto-play'}`}
        </span>
      </div>

      {/* SLIDE STAGE */}
      <div
        className={`p-4 sm:p-6 min-h-[370px] sm:min-h-[395px] transition-colors ${
          isSiteDark ? 'bg-slate-950/60' : 'bg-slate-50/70'
        }`}
      >
        {/* SLIDE 1: EXECUTIVE DASHBOARD */}
        {activeSlide.id === 'dashboard' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className={`text-sm sm:text-base font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {initialSampleData.company.name} · {isHindi ? 'कार्यकारी डैशबोर्ड' : 'Executive Dashboard'}
                </h3>
                <p className={`text-xs ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  GSTIN: {initialSampleData.company.gstin} · FY 2025-26 · {isHindi ? 'सैंपल डेटा प्रीव्यू' : 'Live sample ledger snapshot'}
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                  isSiteDark
                    ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                {isHindi ? 'बैलेंस शीट मिलान: सही' : 'Books Balanced · Multi-Counter Ready'}
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: isHindi ? 'सैंपल बिक्री (GST सहित)' : 'Sample Sales (Incl. GST)',
                  value: formatCurrency(sampleMetrics.totalSales),
                  sub: `${initialSampleData.invoices.length} invoices · GSTR-1`,
                  accent: 'text-emerald-600 dark:text-emerald-400',
                  icon: Receipt,
                },
                {
                  label: isHindi ? 'बैंक व नकद शेष' : 'Bank & Cash Balance',
                  value: formatCurrency(sampleMetrics.bankAndCash),
                  sub: 'HDFC · ICICI · Cash',
                  accent: 'text-sky-600 dark:text-sky-400',
                  icon: Wallet,
                },
                {
                  label: isHindi ? 'ग्राहक उधारी शेष' : 'Party Receivables',
                  value: formatCurrency(sampleMetrics.totalReceivables),
                  sub: 'Bill-by-bill aging',
                  accent: 'text-amber-600 dark:text-amber-400',
                  icon: Layers,
                },
                {
                  label: isHindi ? 'स्टॉक मूल्यांकन' : 'Closing Stock Value',
                  value: formatCurrency(sampleMetrics.stockValue),
                  sub: `${initialSampleData.items.length} active SKUs`,
                  accent: 'text-indigo-600 dark:text-indigo-400',
                  icon: Package,
                },
              ].map((kpi) => {
                const KIcon = kpi.icon;
                return (
                  <div
                    key={kpi.label}
                    className={`p-3.5 rounded-xl border ${
                      isSiteDark
                        ? 'bg-slate-900 border-slate-800'
                        : 'bg-white border-slate-200/80 shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className={`text-[11px] font-semibold truncate ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {kpi.label}
                      </span>
                      <KIcon className={`w-3.5 h-3.5 shrink-0 ${kpi.accent}`} />
                    </div>
                    <div className={`text-lg sm:text-xl font-extrabold font-mono tabular-nums ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                      {kpi.value}
                    </div>
                    <div className={`text-[11px] mt-0.5 font-medium ${kpi.accent}`}>{kpi.sub}</div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Bar Chart */}
              <div
                className={`lg:col-span-7 p-4 rounded-xl border ${
                  isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80 shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className={`text-xs font-bold ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    {isHindi ? 'मासिक बिक्री बनाम खरीद' : 'Monthly Sales vs Purchases'}
                  </span>
                  <div className="flex items-center gap-3 text-[11px] font-medium">
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600 inline-block" />
                      <span className={isSiteDark ? 'text-slate-300' : 'text-slate-600'}>{isHindi ? 'बिक्री' : 'Sales'}</span>
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                      <span className={isSiteDark ? 'text-slate-300' : 'text-slate-600'}>{isHindi ? 'खरीद' : 'Purchases'}</span>
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-6 gap-2 sm:gap-3 items-end h-36 pt-2">
                  {MONTHLY_TREND.map((m) => (
                    <div key={m.month} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <div className="flex items-end gap-1 w-full justify-center h-28">
                        <div
                          className="w-3 sm:w-4 rounded-t bg-indigo-600 transition-all"
                          style={{ height: `${Math.round((m.sales / maxTrendValue) * 100)}%` }}
                          title={`Sales: ${formatCurrency(m.sales)}`}
                        />
                        <div
                          className="w-3 sm:w-4 rounded-t bg-emerald-500 transition-all"
                          style={{ height: `${Math.round((m.purchase / maxTrendValue) * 100)}%` }}
                          title={`Purchases: ${formatCurrency(m.purchase)}`}
                        />
                      </div>
                      <span className={`text-[11px] font-medium ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {m.month}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Invoices */}
              <div
                className={`lg:col-span-5 p-4 rounded-xl border ${
                  isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80 shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className={`text-xs font-bold ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    {isHindi ? 'हाल के GST इनवॉइस' : 'Recent GST Invoices'}
                  </span>
                  <span className={`text-[11px] font-semibold ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
                    {isHindi ? 'लेज़र लिंक' : 'Drilldown Ready'}
                  </span>
                </div>
                <div className="space-y-2">
                  {initialSampleData.invoices.slice(0, 3).map((inv) => (
                    <div
                      key={inv.id}
                      className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                        isSiteDark
                          ? 'bg-slate-950/60 border-slate-800'
                          : 'bg-slate-50 border-slate-200/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className={`text-xs font-bold font-mono ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                          {inv.invoiceNumber}
                        </div>
                        <div className={`text-[11px] truncate ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {inv.partyName}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className={`text-xs font-bold font-mono tabular-nums ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                          {formatCurrency(inv.grandTotal)}
                        </div>
                        <span
                          className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            inv.status === 'PAID'
                              ? isSiteDark
                                ? 'bg-emerald-950 text-emerald-300'
                                : 'bg-emerald-50 text-emerald-700'
                              : isSiteDark
                                ? 'bg-amber-950 text-amber-300'
                                : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 2: AI TALLY PDF BILL SCANNER */}
        {activeSlide.id === 'scanner' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Multi-page supplier PDF sheet */}
            <div
              className={`lg:col-span-5 rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80 shadow-xs'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                    <span className={`text-xs font-bold truncate ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}>
                      Supplier_Bills_Mar2025.pdf
                    </span>
                  </div>
                  <span className={`text-[11px] font-mono shrink-0 ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Page {currentPdf.page} of {PDF_PAGES.length}
                  </span>
                </div>

                {/* Mocked paper bill */}
                <div
                  className={`rounded-lg border p-3.5 space-y-2.5 text-xs ${
                    isSiteDark
                      ? 'bg-slate-950 border-slate-700 text-slate-200'
                      : 'bg-slate-50 border-slate-300/80 text-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-dashed border-slate-300 dark:border-slate-700">
                    <div>
                      <div className="font-extrabold">{currentPdf.vendor}</div>
                      <div className={`text-[11px] font-mono ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        GSTIN: {currentPdf.gstin}
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px]">
                      <div className="font-bold">{currentPdf.billNo}</div>
                      <div className={isSiteDark ? 'text-slate-400' : 'text-slate-500'}>{currentPdf.date}</div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {currentPdf.items.map((it) => (
                      <div key={it.hsn} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium">{it.desc}</span>
                        <span className="font-mono tabular-nums shrink-0">{it.qty} · ₹{it.rate.toLocaleString('en-IN')}</span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-between font-bold font-mono tabular-nums">
                    <span>Tax Invoice Total</span>
                    <span className="text-indigo-600 dark:text-indigo-400">{formatCurrency(currentPdf.total)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {PDF_PAGES.map((p, idx) => (
                  <button
                    key={p.billNo}
                    type="button"
                    onClick={() => {
                      setPdfPageIdx(idx);
                      setUserPaused(true);
                    }}
                    className={`flex-1 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                      pdfPageIdx === idx
                        ? 'bg-indigo-600 text-white hv-keep-white border-indigo-600'
                        : isSiteDark
                          ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Page {p.page}
                  </button>
                ))}
              </div>
            </div>

            {/* Structured OCR extraction result */}
            <div
              className={`lg:col-span-7 rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80 shadow-xs'
              }`}
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                      {isHindi ? 'AI OCR ऑटो-एक्सट्रैक्शन परिणाम' : 'AI Multi-Page GST OCR Extraction'}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                      isSiteDark
                        ? 'bg-emerald-950/70 border-emerald-800 text-emerald-300'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}
                  >
                    GSTIN Valid · 99.2% Match
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className={`p-2.5 rounded-lg border ${isSiteDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <div className={`text-[10px] font-semibold uppercase ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>Bill No.</div>
                    <div className="font-mono font-bold mt-0.5">{currentPdf.billNo}</div>
                  </div>
                  <div className={`p-2.5 rounded-lg border ${isSiteDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <div className={`text-[10px] font-semibold uppercase ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>Taxable</div>
                    <div className="font-mono font-bold tabular-nums mt-0.5">{formatCurrency(currentPdf.taxable)}</div>
                  </div>
                  <div className={`p-2.5 rounded-lg border col-span-2 sm:col-span-1 ${isSiteDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <div className={`text-[10px] font-semibold uppercase ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>CGST + SGST</div>
                    <div className="font-mono font-bold tabular-nums mt-0.5 text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(currentPdf.cgst + currentPdf.sgst)}
                    </div>
                  </div>
                </div>

                <div className={`rounded-lg border overflow-hidden ${isSiteDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <table className="w-full text-left text-xs">
                    <thead className={isSiteDark ? 'bg-slate-800/80 text-slate-300' : 'bg-slate-50 text-slate-600'}>
                      <tr>
                        <th className="px-3 py-2 font-semibold">Extracted Item</th>
                        <th className="px-2 py-2 font-semibold">HSN</th>
                        <th className="px-2 py-2 font-semibold">Qty</th>
                        <th className="px-2 py-2 font-semibold text-right">Rate</th>
                        <th className="px-3 py-2 font-semibold text-right">GST</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isSiteDark ? 'divide-slate-800' : 'divide-slate-200/70'}`}>
                      {currentPdf.items.map((it) => (
                        <tr key={it.hsn}>
                          <td className="px-3 py-2 font-medium">{it.desc}</td>
                          <td className="px-2 py-2 font-mono">{it.hsn}</td>
                          <td className="px-2 py-2 font-mono tabular-nums">{it.qty}</td>
                          <td className="px-2 py-2 font-mono tabular-nums text-right">₹{it.rate.toLocaleString('en-IN')}</td>
                          <td className="px-3 py-2 font-mono text-right">{it.gst}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className={`text-[11px] flex items-center gap-1.5 ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>{isHindi ? 'ऑटो-मैप्ड: खरीद वाउचर + स्टॉक इन्वेंटरी + ITC' : 'Auto-maps Purchase Voucher + Stock Qty + GSTR-2B ITC'}</span>
                </span>
                <button
                  type="button"
                  onClick={onTryLiveDemo}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white hv-keep-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <span>{isHindi ? 'लाइव स्कैनर खोलें' : 'Post to Purchase & Stock'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 3: MULTI-COLUMN INVENTORY & BARCODE */}
        {activeSlide.id === 'inventory' && (
          <div
            className={`rounded-xl border overflow-hidden ${
              isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80 shadow-xs'
            }`}
          >
            <div
              className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                isSiteDark ? 'border-slate-800' : 'border-slate-200/80'
              }`}
            >
              <div>
                <h3 className={`text-xs sm:text-sm font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? 'मल्टी-कॉलम इन्वेंटरी व बारकोड मास्टर' : 'Multi-Column Inventory & Barcode Master'}
                </h3>
                <p className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {isHindi ? 'Actions ▾ मेन्यू पर क्लिक करके देखें' : 'Click any Actions ▾ dropdown to preview quick row operations'}
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <span className={`px-2 py-1 rounded-md border ${isSiteDark ? 'bg-amber-950/50 border-amber-800 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
                  Reorder Alerts: 2 SKUs
                </span>
                <span className={`px-2 py-1 rounded-md border ${isSiteDark ? 'bg-indigo-950/50 border-indigo-800 text-indigo-300' : 'bg-indigo-50 border-indigo-200 text-indigo-700'}`}>
                  Valuation: {formatCurrency(sampleMetrics.stockValue)}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className={isSiteDark ? 'bg-slate-800/80 text-slate-300' : 'bg-slate-50 text-slate-600'}>
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">#</th>
                    <th className="px-3 py-2.5 font-semibold">Item Name</th>
                    <th className="px-3 py-2.5 font-semibold">SKU / Barcode</th>
                    <th className="px-3 py-2.5 font-semibold">HSN</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Cost</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Selling</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Stock</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isSiteDark ? 'divide-slate-800' : 'divide-slate-200/70'}`}>
                  {previewItems.map((item, idx) => {
                    const isOpen = openActionRowId === item.id;
                    return (
                      <tr
                        key={item.id}
                        className={isSiteDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/80'}
                      >
                        <td className="px-3 py-2.5 font-mono text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2.5 font-semibold">{item.name}</td>
                        <td className="px-3 py-2.5 font-mono text-[11px]">
                          <div>{item.code}</div>
                          {item.barcode && (
                            <div className={isSiteDark ? 'text-slate-400' : 'text-slate-500'}>{item.barcode}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono">{item.hsnSacCode}</td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-right">{formatCurrency(item.purchasePrice)}</td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-right font-semibold">{formatCurrency(item.salesPrice)}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              item.currentStock <= 15
                                ? isSiteDark
                                  ? 'bg-amber-950 text-amber-300'
                                  : 'bg-amber-50 text-amber-700'
                                : isSiteDark
                                  ? 'bg-emerald-950 text-emerald-300'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {item.currentStock} {item.unit}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right relative">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenActionRowId(isOpen ? null : item.id);
                              setUserPaused(true);
                            }}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              isSiteDark
                                ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span>Actions</span>
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          {isOpen && (
                            <div
                              className={`absolute right-3 top-10 z-20 w-40 rounded-lg border shadow-lg py-1 text-left ${
                                isSiteDark
                                  ? 'bg-slate-800 border-slate-700 text-slate-100'
                                  : 'bg-white border-slate-200 text-slate-800'
                              }`}
                            >
                              {['Print Barcode Label', 'Adjust Stock Qty', 'View Item Ledger', 'Edit Item Rate'].map((act) => (
                                <button
                                  key={act}
                                  type="button"
                                  onClick={onTryLiveDemo}
                                  className={`w-full text-left px-3 py-1.5 text-[11px] font-medium cursor-pointer ${
                                    isSiteDark ? 'hover:bg-slate-700' : 'hover:bg-indigo-50 hover:text-indigo-700'
                                  }`}
                                >
                                  {act}
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SLIDE 4: GSTR-1/2B/3B & MCA AUDIT TRAIL */}
        {activeSlide.id === 'gst_audit' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { label: 'GSTR-1 Output Tax', value: '₹ 27,270', status: 'JSON Ready', tone: 'indigo' },
                { label: 'GSTR-2B ITC Matched', value: '₹ 53,000', status: '98.4% Auto-Matched', tone: 'emerald' },
                { label: 'GSTR-3B Net Payable', value: '₹ 0 (ITC Carry)', status: 'Reconciled', tone: 'sky' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className={`p-3.5 rounded-xl border ${
                    isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80 shadow-xs'
                  }`}
                >
                  <div className={`text-[11px] font-semibold ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {stat.label}
                  </div>
                  <div className={`text-lg font-extrabold font-mono tabular-nums mt-0.5 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                    {stat.value}
                  </div>
                  <div
                    className={`text-[11px] font-semibold mt-0.5 ${
                      stat.tone === 'emerald'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : stat.tone === 'sky'
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-indigo-600 dark:text-indigo-400'
                    }`}
                  >
                    {stat.status}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-500 shrink-0" />
                <span className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  MCA Rule 11(g) Audit Trail · Side-by-Side Diff on <span className="font-mono">INV/2025/002</span>
                </span>
              </div>
              <span className={`text-[11px] font-mono ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Edited by Admin · 15 Mar 2025, 04:18 PM IST
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* BEFORE */}
              <div
                className={`rounded-xl border p-4 space-y-2.5 ${
                  isSiteDark ? 'bg-rose-950/25 border-rose-900/60' : 'bg-rose-50/70 border-rose-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-extrabold uppercase tracking-wide ${isSiteDark ? 'text-rose-300' : 'text-rose-700'}`}>
                    Before Revision (v1)
                  </span>
                  <span className={`text-[11px] font-mono ${isSiteDark ? 'text-rose-300/80' : 'text-rose-600'}`}>Immutable Snapshot</span>
                </div>
                <div className={`space-y-1.5 text-xs font-mono ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}>
                  <div className="flex justify-between"><span>Party:</span><span>Global InfoTech Systems</span></div>
                  <div className="flex justify-between"><span>Taxable Value:</span><span className="line-through opacity-75">₹ 28,000.00</span></div>
                  <div className="flex justify-between"><span>IGST (18%):</span><span className="line-through opacity-75">₹ 5,040.00</span></div>
                  <div className="flex justify-between font-bold pt-1 border-t border-rose-200 dark:border-rose-900/60">
                    <span>Grand Total:</span><span className="line-through opacity-75">₹ 33,040.00</span>
                  </div>
                </div>
              </div>

              {/* AFTER */}
              <div
                className={`rounded-xl border p-4 space-y-2.5 ${
                  isSiteDark ? 'bg-emerald-950/25 border-emerald-900/60' : 'bg-emerald-50/70 border-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-extrabold uppercase tracking-wide ${isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                    After Revision (v2 · Active)
                  </span>
                  <span className={`text-[11px] font-mono flex items-center gap-1 ${isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                    <FileCheck2 className="w-3.5 h-3.5" />
                    SHA-256 Logged
                  </span>
                </div>
                <div className={`space-y-1.5 text-xs font-mono ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}>
                  <div className="flex justify-between"><span>Party:</span><span>Global InfoTech Systems</span></div>
                  <div className="flex justify-between"><span>Taxable Value:</span><span className="font-bold text-emerald-700 dark:text-emerald-300">₹ 31,000.00</span></div>
                  <div className="flex justify-between"><span>IGST (18%):</span><span className="font-bold text-emerald-700 dark:text-emerald-300">₹ 5,580.00</span></div>
                  <div className="flex justify-between font-bold pt-1 border-t border-emerald-200 dark:border-emerald-900/60">
                    <span>Grand Total:</span><span className="text-emerald-700 dark:text-emerald-300">₹ 36,580.00</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SLIDE 5: HOUSING SOCIETY & RWA BILLING */}
        {activeSlide.id === 'society' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div
              className={`lg:col-span-7 rounded-xl border overflow-hidden ${
                isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80 shadow-xs'
              }`}
            >
              <div
                className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                  isSiteDark ? 'border-slate-800' : 'border-slate-200/80'
                }`}
              >
                <div>
                  <h3 className={`text-xs sm:text-sm font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                    Fortune Heritage CHS · {isHindi ? 'फ्लैट मेंटेनेंस लेज़र' : 'Flat Maintenance Ledger'}
                  </h3>
                  <p className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isHindi ? 'रसीद प्रीव्यू देखने के लिए किसी फ्लैट पर क्लिक करें' : 'Click any flat row to preview its maintenance receipt'}
                  </p>
                </div>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${isSiteDark ? 'bg-indigo-950 text-indigo-300' : 'bg-indigo-50 text-indigo-700'}`}>
                  March 2025 Cycle
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className={isSiteDark ? 'bg-slate-800/80 text-slate-300' : 'bg-slate-50 text-slate-600'}>
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Flat</th>
                      <th className="px-3 py-2.5 font-semibold">Member</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Area</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Amount</th>
                      <th className="px-3 py-2.5 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isSiteDark ? 'divide-slate-800' : 'divide-slate-200/70'}`}>
                    {SOCIETY_FLATS.map((row) => {
                      const active = row.flat === selectedFlat.flat;
                      return (
                        <tr
                          key={row.flat}
                          onClick={() => {
                            setSelectedFlat(row);
                            setUserPaused(true);
                          }}
                          className={`cursor-pointer transition-colors ${
                            active
                              ? isSiteDark
                                ? 'bg-indigo-950/50'
                                : 'bg-indigo-50/70'
                              : isSiteDark
                                ? 'hover:bg-slate-800/40'
                                : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2.5 font-mono font-bold">{row.flat}</td>
                          <td className="px-3 py-2.5 font-medium">{row.member}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-[11px]">{row.area}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{formatCurrency(row.total)}</td>
                          <td className="px-3 py-2.5 text-right">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                row.status === 'PAID'
                                  ? isSiteDark
                                    ? 'bg-emerald-950 text-emerald-300'
                                    : 'bg-emerald-50 text-emerald-700'
                                  : isSiteDark
                                    ? 'bg-amber-950 text-amber-300'
                                    : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Maintenance Receipt Preview */}
            <div
              className={`lg:col-span-5 rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80 shadow-xs'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className={`text-xs font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                      Maintenance Receipt Preview
                    </div>
                    <div className={`text-[11px] font-mono ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Flat {selectedFlat.flat} · {selectedFlat.member}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    #SOC-2025-03
                  </span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className={isSiteDark ? 'text-slate-400' : 'text-slate-600'}>Monthly Maintenance</span>
                    <span className="font-mono tabular-nums">{formatCurrency(selectedFlat.maintenance)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={isSiteDark ? 'text-slate-400' : 'text-slate-600'}>Sinking Fund</span>
                    <span className="font-mono tabular-nums">{formatCurrency(selectedFlat.sinking)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className={isSiteDark ? 'text-slate-400' : 'text-slate-600'}>Water & Common Electricity</span>
                    <span className="font-mono tabular-nums">{formatCurrency(selectedFlat.water)}</span>
                  </div>
                  <div className="flex justify-between font-extrabold pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
                    <span>Total Payable</span>
                    <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                      {formatCurrency(selectedFlat.total)}
                    </span>
                  </div>
                </div>
              </div>

              <div
                className={`p-3 rounded-lg border flex items-center gap-3 ${
                  isSiteDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="bg-white p-1.5 rounded-md border border-slate-200 shrink-0">
                  <QRCodeSVG value={`upi://pay?pa=society@upi&pn=FortuneHeritageCHS&am=${selectedFlat.total}&cu=INR`} size={52} />
                </div>
                <div className="text-[11px] leading-snug">
                  <div className={`font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                    UPI QR + WhatsApp Reminder
                  </div>
                  <div className={isSiteDark ? 'text-slate-400' : 'text-slate-500'}>
                    Share PDF receipt or auto-record bank UTR in one click.
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
