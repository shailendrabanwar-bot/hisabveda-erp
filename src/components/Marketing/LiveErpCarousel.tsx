import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  FileText,
  FolderArchive,
  History,
  Landmark,
  Layers,
  LayoutDashboard,
  Package,
  Pause,
  Play,
  Plus,
  Receipt,
  ScanLine,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { initialSampleData } from '../../data/sampleData';
import { formatCurrency } from '../../utils/storage';
import { SnaLogo } from '../SnaLogo';

interface LiveErpCarouselProps {
  isHindi: boolean;
  isSiteDark: boolean;
  onTryLiveDemo: () => void;
}

type SlideId = 'dashboard' | 'scanner' | 'inventory' | 'gst_audit' | 'society';

interface SlideMeta {
  id: SlideId;
  activeNavId: string;
  urlPath: string;
  labelEn: string;
  labelHi: string;
  shortEn: string;
  shortHi: string;
  toolbarTitleEn: string;
  toolbarTitleHi: string;
  ctaEn: string;
  ctaHi: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SLIDE_DURATION_MS = 4000;

const SLIDES: SlideMeta[] = [
  {
    id: 'dashboard',
    activeNavId: 'dashboard',
    urlPath: 'app.hisabveda.com/dashboard',
    labelEn: '1. Executive Dashboard',
    labelHi: '1. मुख्य डैशबोर्ड',
    shortEn: 'Dashboard',
    shortHi: 'डैशबोर्ड',
    toolbarTitleEn: 'Executive Dashboard',
    toolbarTitleHi: 'कार्यकारी डैशबोर्ड',
    ctaEn: '+ New Invoice',
    ctaHi: '+ नया बिल',
    icon: BarChart3,
  },
  {
    id: 'scanner',
    activeNavId: 'purchases',
    urlPath: 'app.hisabveda.com/purchases/ai-scanner',
    labelEn: '2. AI Tally PDF Scanner',
    labelHi: '2. AI PDF बिल स्कैनर',
    shortEn: 'AI Scanner',
    shortHi: 'AI स्कैनर',
    toolbarTitleEn: 'Purchases & AI Bill OCR',
    toolbarTitleHi: 'खरीद एवं AI बिल स्कैनर',
    ctaEn: 'Upload Tally PDF',
    ctaHi: 'PDF अपलोड करें',
    icon: ScanLine,
  },
  {
    id: 'inventory',
    activeNavId: 'items',
    urlPath: 'app.hisabveda.com/inventory',
    labelEn: '3. Inventory & Barcode',
    labelHi: '3. इन्वेंटरी व बारकोड',
    shortEn: 'Inventory',
    shortHi: 'इन्वेंटरी',
    toolbarTitleEn: 'Inventory & Stock Master',
    toolbarTitleHi: 'इन्वेंटरी व स्टॉक मास्टर',
    ctaEn: '+ Add Stock Item',
    ctaHi: '+ आइटम जोड़ें',
    icon: Package,
  },
  {
    id: 'gst_audit',
    activeNavId: 'tax',
    urlPath: 'app.hisabveda.com/gst-audit-trail',
    labelEn: '4. GSTR-1/2B/3B & MCA Audit',
    labelHi: '4. GST व MCA ऑडिट ट्रेल',
    shortEn: 'GST & Audit',
    shortHi: 'GST व ऑडिट',
    toolbarTitleEn: 'Tax, GST & MCA Rule 11(g) Audit',
    toolbarTitleHi: 'GST रिटर्न व MCA ऑडिट ट्रेल',
    ctaEn: 'Export GSTR-1 JSON',
    ctaHi: 'JSON डाउनलोड',
    icon: ShieldCheck,
  },
  {
    id: 'society',
    activeNavId: 'society',
    urlPath: 'app.hisabveda.com/society-rwa',
    labelEn: '5. Housing Society & RWA',
    labelHi: '5. हाउसिंग सोसायटी (RWA)',
    shortEn: 'Society RWA',
    shortHi: 'सोसायटी',
    toolbarTitleEn: 'Housing Society & RWA Billing',
    toolbarTitleHi: 'हाउसिंग सोसायटी (RWA) बिलिंग',
    ctaEn: '+ Generate Bills',
    ctaHi: '+ बिल जनरेट करें',
    icon: Building2,
  },
];

const MINI_SIDEBAR_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', shortcut: 'Alt+D', icon: LayoutDashboard, slideIdx: 0 },
  { id: 'invoices', label: 'Sales & Invoices', shortcut: 'Alt+S', icon: Receipt, slideIdx: 0 },
  { id: 'purchases', label: 'Purchases & AI', shortcut: 'Alt+P', icon: ShoppingBag, slideIdx: 1 },
  { id: 'vouchers', label: 'Vouchers', shortcut: 'Alt+V', icon: ArrowRightLeft, slideIdx: 0 },
  { id: 'items', label: 'Inventory', shortcut: 'Alt+I', icon: Package, slideIdx: 2 },
  { id: 'society', label: 'Society RWA', shortcut: 'Alt+W', icon: Building2, slideIdx: 4 },
  { id: 'parties', label: 'Parties', shortcut: 'Alt+C', icon: Users, slideIdx: 0 },
  { id: 'ledger', label: 'Chart of Accts', shortcut: 'Alt+L', icon: BookOpen, slideIdx: 3 },
  { id: 'reconciliation', label: 'Bank Recon', shortcut: 'Alt+B', icon: Landmark, slideIdx: 0 },
  { id: 'tax', label: 'Tax & GST', shortcut: 'Alt+G', icon: FileCheck2, slideIdx: 3 },
  { id: 'ca-audit', label: 'CA Audit Trail', shortcut: 'Alt+A', icon: FolderArchive, slideIdx: 3 },
];

const PDF_PAGES = [
  {
    page: 1,
    billNo: 'CHW/2025/482',
    date: '14 Jun 2025',
    vendor: 'Cybernet Hardware Wholesalers',
    gstin: '07AABCC1122D1ZI',
    taxable: 68500,
    cgst: 6165,
    sgst: 6165,
    total: 80830,
    items: [
      { desc: 'Smart POS Thermal Invoice Printer', hsn: '844332', qty: '10 Pcs', rate: 4200, gst: '18%' },
      { desc: 'Barcode Scanner Handheld 2D', hsn: '847160', qty: '8 Pcs', rate: 3312.5, gst: '18%' },
    ],
  },
  {
    page: 2,
    billNo: 'APX/2025/119',
    date: '15 Jun 2025',
    vendor: 'Apex Medicos Pharma Distributors',
    gstin: '23AAACA4412M1Z7',
    taxable: 42000,
    cgst: 2520,
    sgst: 2520,
    total: 47040,
    items: [
      { desc: 'Paracetamol 650mg Tablets (Dolo 650)', hsn: '300490', qty: '800 Strip', rate: 25, gst: '12%' },
      { desc: 'Vitamin C Chewable Tablets', hsn: '300450', qty: '220 Strip', rate: 100, gst: '12%' },
    ],
  },
  {
    page: 3,
    billNo: 'NRM/2025/204',
    date: '16 Jun 2025',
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
  const [viewOptionsOpen, setViewOptionsOpen] = useState(false);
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
      setViewOptionsOpen(false);
    }, SLIDE_DURATION_MS);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const handleSelectSlide = (idx: number) => {
    setActiveIndex(idx);
    setProgressKey((k) => k + 1);
    setUserPaused(true);
    setOpenActionRowId(null);
    setViewOptionsOpen(false);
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
    const totalTax = initialSampleData.invoices.reduce((sum, inv) => sum + inv.totalTax, 0);
    const totalReceivables = initialSampleData.invoices
      .filter((inv) => inv.status !== 'PAID')
      .reduce((sum, inv) => sum + (inv.grandTotal - (inv.amountPaid || 0)), 0);
    const bankAndCash = initialSampleData.accounts
      .filter((acc) => ['acc_cash', 'acc_hdfc', 'acc_icici'].includes(acc.id))
      .reduce((sum, acc) => sum + acc.openingBalance, 0);
    const itcBalance = initialSampleData.accounts
      .filter((acc) => ['acc_itc_cgst', 'acc_itc_sgst', 'acc_itc_igst'].includes(acc.id))
      .reduce((sum, acc) => sum + acc.openingBalance, 0);
    const stockValue = initialSampleData.items.reduce(
      (sum, item) => sum + item.purchasePrice * item.currentStock,
      0
    );
    const hdfcBalance = initialSampleData.accounts.find((a) => a.id === 'acc_hdfc')?.openingBalance || 450000;
    const iciciBalance = initialSampleData.accounts.find((a) => a.id === 'acc_icici')?.openingBalance || 185000;
    const cashBalance = initialSampleData.accounts.find((a) => a.id === 'acc_cash')?.openingBalance || 25000;
    return {
      totalSales,
      totalTax,
      totalReceivables,
      bankAndCash,
      itcBalance,
      stockValue,
      hdfcBalance,
      iciciBalance,
      cashBalance,
    };
  }, []);

  const previewItems = useMemo(() => initialSampleData.items.slice(0, 5), []);
  const activeSlide = SLIDES[activeIndex];
  const currentPdf = PDF_PAGES[pdfPageIdx];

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
      {/* DESKTOP BROWSER CHROME BAR */}
      <div
        className={`px-3 sm:px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2.5 ${
          isSiteDark
            ? 'bg-slate-950/90 border-slate-800'
            : 'bg-slate-100/90 border-slate-200'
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
                : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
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
        className={`h-1 w-full overflow-hidden ${isSiteDark ? 'bg-slate-800' : 'bg-slate-200'}`}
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

      {/* CLICKABLE MODULE TABS */}
      <div
        className={`px-3 sm:px-5 py-2.5 border-b flex items-center gap-1.5 sm:gap-2 overflow-x-auto ${
          isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80'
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

      {/* AUTHENTIC MINIATURE HISABVEDA ERP WORKSPACE SHELL */}
      <div className={`flex min-h-[430px] text-left ${isSiteDark ? 'bg-slate-950' : 'bg-slate-50'}`}>
        {/* LEFT SIDEBAR (Matches real Sidebar.tsx with Alt+* Keyboard Shortcut Badges) */}
        <aside className="hidden md:flex flex-col w-[196px] shrink-0 bg-[#0f172a] border-r border-slate-800 text-[#e2e8f0] select-none">
          <div className="px-3 py-2.5 border-b border-slate-800 flex items-center gap-2">
            <SnaLogo size="sm" showText={false} />
            <div className="min-w-0 leading-tight">
              <div className="text-[11px] font-extrabold text-[#ffffff] truncate">HisabVeda Infotech</div>
              <div className="text-[9px] font-mono text-[#94a3b8] truncate">FY 2025-26 · GSTIN Active</div>
            </div>
          </div>
          <nav className="p-2 space-y-0.5 flex-1 overflow-hidden">
            {MINI_SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const isNavActive = activeSlide.activeNavId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSlide(item.slideIdx)}
                  className={`w-full flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    isNavActive
                      ? 'bg-indigo-600 text-[#ffffff] font-semibold'
                      : 'text-[#cbd5e1] hover:bg-slate-800/80 hover:text-[#ffffff]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isNavActive ? 'text-[#ffffff]' : 'text-[#94a3b8]'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span
                    className={`text-[9px] font-mono px-1 py-0.5 rounded shrink-0 ${
                      isNavActive
                        ? 'bg-indigo-500/70 text-[#ffffff]'
                        : 'bg-slate-800 text-[#cbd5e1] border border-slate-700'
                    }`}
                  >
                    {item.shortcut}
                  </span>
                </button>
              );
            })}
          </nav>
          <div className="px-3 py-2 border-t border-slate-800 text-[10px] text-[#cbd5e1] flex items-center justify-between font-mono">
            <span>Cloud Sync</span>
            <span className="text-[#6ee7b7] font-semibold">AES-256</span>
          </div>
        </aside>

        {/* RIGHT ERP WORKSPACE */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* SLIM MODULE HEADER BAR (Matches real ModuleHeaderBar.tsx with View & Options ▾) */}
          <div
            className={`px-3.5 sm:px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 relative z-10 ${
              isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className={`text-xs sm:text-sm font-extrabold truncate ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? activeSlide.toolbarTitleHi : activeSlide.toolbarTitleEn}
                </h3>
                <span className={`hidden sm:inline text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  · {initialSampleData.company.name} · FY 2025-26
                </span>
              </div>
              <div className={`text-[10px] font-mono ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                GSTIN: {initialSampleData.company.gstin} · {isHindi ? 'सैंपल लेज़र डेटा' : 'Live sample ledger snapshot'}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 relative">
              <button
                type="button"
                onClick={onTryLiveDemo}
                className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white hv-keep-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isHindi ? activeSlide.ctaHi.replace(/^\+\s*/, '') : activeSlide.ctaEn.replace(/^\+\s*/, '')}</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setViewOptionsOpen((v) => !v);
                    setUserPaused(true);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    isSiteDark
                      ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{isHindi ? 'व्यू व विकल्प' : 'View & Options'}</span>
                  <ChevronDown className="w-3 h-3" />
                </button>
                {viewOptionsOpen && (
                  <div
                    className={`absolute right-0 top-9 z-30 w-48 rounded-lg border shadow-xl p-1.5 text-[11px] ${
                      isSiteDark
                        ? 'bg-slate-800 border-slate-700 text-slate-100'
                        : 'bg-white border-slate-200 text-slate-800'
                    }`}
                  >
                    {[
                      'Switch Financial Year (FY)',
                      'Export Excel / CSV Report',
                      'Toggle Compact Table Density',
                      'Print A4 / Thermal Summary',
                    ].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setViewOptionsOpen(false);
                          onTryLiveDemo();
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-700' : 'hover:bg-indigo-50 hover:text-indigo-700'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* SLIDE CONTENT STAGE */}
          <div className="p-3.5 sm:p-5 flex-1">
            {/* SLIDE 1: EXECUTIVE DASHBOARD */}
            {activeSlide.id === 'dashboard' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                  {[
                    {
                      label: isHindi ? 'कुल बिक्री (GST सहित)' : 'Sales Revenue (Incl. GST)',
                      value: formatCurrency(sampleMetrics.totalSales),
                      sub: `${initialSampleData.invoices.length} Invoices · GSTR-1`,
                      tone: isSiteDark ? 'text-emerald-400' : 'text-emerald-700',
                      icon: Receipt,
                    },
                    {
                      label: isHindi ? 'बैंक व नकद शेष' : 'Bank & Cash Liquidity',
                      value: formatCurrency(sampleMetrics.bankAndCash),
                      sub: `HDFC · ICICI · Cash`,
                      tone: isSiteDark ? 'text-sky-400' : 'text-sky-700',
                      icon: Wallet,
                    },
                    {
                      label: isHindi ? 'ग्राहक उधारी शेष' : 'Receivables (Unpaid)',
                      value: formatCurrency(sampleMetrics.totalReceivables),
                      sub: '1 bill pending · Aging',
                      tone: isSiteDark ? 'text-amber-400' : 'text-amber-700',
                      icon: Layers,
                    },
                    {
                      label: isHindi ? 'क्लोजिंग स्टॉक वैल्यू' : 'Closing Stock Value',
                      value: formatCurrency(sampleMetrics.stockValue),
                      sub: `${initialSampleData.items.length} active SKUs`,
                      tone: isSiteDark ? 'text-indigo-400' : 'text-indigo-700',
                      icon: Package,
                    },
                  ].map((kpi) => {
                    const KIcon = kpi.icon;
                    return (
                      <div
                        key={kpi.label}
                        className={`p-3 rounded-xl border ${
                          isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5 mb-1">
                          <span className={`text-[10px] font-semibold truncate ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {kpi.label}
                          </span>
                          <KIcon className={`w-3.5 h-3.5 shrink-0 ${kpi.tone}`} />
                        </div>
                        <div className={`text-sm sm:text-base font-extrabold font-mono tabular-nums ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                          {kpi.value}
                        </div>
                        <div className={`text-[10px] mt-0.5 font-medium ${kpi.tone}`}>{kpi.sub}</div>
                      </div>
                    );
                  })}
                </div>

                {/* Recent Sales Table + Bank Balances */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
                  <div
                    className={`lg:col-span-8 rounded-xl border overflow-hidden ${
                      isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div
                      className={`px-3.5 py-2.5 border-b flex items-center justify-between text-xs font-bold ${
                        isSiteDark ? 'border-slate-800 text-white' : 'border-slate-200 text-slate-900'
                      }`}
                    >
                      <span>{isHindi ? 'ताज़ा GST बिक्री इनवॉइस (sampleData.ts)' : 'Recent GST Sales Invoices'}</span>
                      <span className={`text-[10px] font-mono ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
                        Tax: {formatCurrency(sampleMetrics.totalTax)}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className={isSiteDark ? 'bg-slate-800/70 text-slate-300' : 'bg-slate-50 text-slate-600'}>
                          <tr>
                            <th className="px-3 py-2 font-semibold">Invoice #</th>
                            <th className="px-3 py-2 font-semibold">Customer</th>
                            <th className="px-2 py-2 font-semibold">Date</th>
                            <th className="px-2 py-2 font-semibold text-right">Total</th>
                            <th className="px-3 py-2 font-semibold text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${isSiteDark ? 'divide-slate-800' : 'divide-slate-200/70'}`}>
                          {initialSampleData.invoices.map((inv) => (
                            <tr key={inv.id} className={isSiteDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                              <td className={`px-3 py-2 font-mono font-bold ${isSiteDark ? 'text-indigo-300' : 'text-indigo-700'}`}>
                                {inv.invoiceNumber}
                              </td>
                              <td className="px-3 py-2 font-medium truncate max-w-[160px]">{inv.partyName}</td>
                              <td className={`px-2 py-2 font-mono ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {inv.date}
                              </td>
                              <td className="px-2 py-2 font-mono font-bold tabular-nums text-right">
                                {formatCurrency(inv.grandTotal)}
                              </td>
                              <td className="px-3 py-2 text-right">
                                <span
                                  className={`font-bold text-[10px] ${
                                    inv.status === 'PAID'
                                      ? isSiteDark
                                        ? 'text-emerald-400'
                                        : 'text-emerald-700'
                                      : isSiteDark
                                        ? 'text-amber-400'
                                        : 'text-amber-700'
                                  }`}
                                >
                                  {inv.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Cash & Bank Ledger Summary */}
                  <div
                    className={`lg:col-span-4 rounded-xl border p-3.5 space-y-2.5 ${
                      isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                      {isHindi ? 'खाता बही शेष (Cash & Bank)' : 'Cash & Bank Ledgers'}
                    </div>
                    <div className="space-y-2 text-[11px]">
                      {[
                        { label: 'HDFC Bank A/c - 5020', amt: sampleMetrics.hdfcBalance, code: '1020' },
                        { label: 'ICICI Current A/c - 0011', amt: sampleMetrics.iciciBalance, code: '1030' },
                        { label: 'Cash in Hand', amt: sampleMetrics.cashBalance, code: '1010' },
                        { label: 'Input Tax Credit (GST)', amt: sampleMetrics.itcBalance, code: '1310-30' },
                      ].map((acc) => (
                        <div
                          key={acc.code}
                          className={`pb-2 border-b last:border-b-0 last:pb-0 flex items-center justify-between gap-2 ${
                            isSiteDark ? 'border-slate-800' : 'border-slate-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className={`font-semibold truncate ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}>
                              {acc.label}
                            </div>
                            <div className={`text-[10px] font-mono ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                              Code {acc.code} · Dr
                            </div>
                          </div>
                          <div className={`font-mono font-bold tabular-nums shrink-0 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {formatCurrency(acc.amt)}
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
                <div
                  className={`lg:col-span-5 rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                    isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                        <span className={`text-[11px] font-bold truncate ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}>
                          Supplier_Bills_Jun2025.pdf
                        </span>
                      </div>
                      <span className={`text-[10px] font-mono shrink-0 ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        Page {currentPdf.page}/{PDF_PAGES.length}
                      </span>
                    </div>

                    <div className="rounded-lg border border-slate-300 bg-white text-slate-900 p-3 space-y-2 text-[11px]">
                      <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-dashed border-slate-300">
                        <div>
                          <div className="font-extrabold text-slate-900">{currentPdf.vendor}</div>
                          <div className="text-[10px] font-mono text-slate-600">GSTIN: {currentPdf.gstin}</div>
                        </div>
                        <div className="text-right font-mono text-[10px]">
                          <div className="font-bold text-indigo-700">{currentPdf.billNo}</div>
                          <div className="text-slate-500">{currentPdf.date}</div>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        {currentPdf.items.map((it) => (
                          <div key={it.hsn} className="flex items-center justify-between gap-2 text-[10px] bg-amber-50/70 border border-amber-200/80 rounded px-2 py-1">
                            <span className="truncate font-semibold text-slate-800">{it.desc}</span>
                            <span className="font-mono tabular-nums shrink-0 text-slate-700">
                              {it.qty} · ₹{it.rate.toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="pt-1.5 border-t border-dashed border-slate-300 flex items-center justify-between font-bold font-mono tabular-nums">
                        <span className="text-slate-700">Tax Invoice Total</span>
                        <span className="text-indigo-700">{formatCurrency(currentPdf.total)}</span>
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

                <div
                  className={`lg:col-span-7 rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${
                    isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
                        <span className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                          {isHindi ? 'AI OCR एक्सट्रैक्शन व स्टॉक मैपिंग' : 'Multi-Page Tally PDF OCR Extraction'}
                        </span>
                      </div>
                      <span className={`text-[10px] font-semibold ${isSiteDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                        GSTIN Verified · Ready to Post
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div className={`p-2 rounded-lg border ${isSiteDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                        <div className={`text-[10px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>Bill No.</div>
                        <div className="font-mono font-bold mt-0.5 truncate">{currentPdf.billNo}</div>
                      </div>
                      <div className={`p-2 rounded-lg border ${isSiteDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                        <div className={`text-[10px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>Taxable</div>
                        <div className="font-mono font-bold tabular-nums mt-0.5">{formatCurrency(currentPdf.taxable)}</div>
                      </div>
                      <div className={`p-2 rounded-lg border ${isSiteDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                        <div className={`text-[10px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>CGST + SGST</div>
                        <div className={`font-mono font-bold tabular-nums mt-0.5 ${isSiteDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                          {formatCurrency(currentPdf.cgst + currentPdf.sgst)}
                        </div>
                      </div>
                    </div>

                    <div className={`rounded-lg border overflow-hidden ${isSiteDark ? 'border-slate-800' : 'border-slate-200'}`}>
                      <table className="w-full text-left text-[11px]">
                        <thead className={isSiteDark ? 'bg-slate-800/80 text-slate-300' : 'bg-slate-50 text-slate-600'}>
                          <tr>
                            <th className="px-2.5 py-2 font-semibold">Extracted Item</th>
                            <th className="px-2 py-2 font-semibold">HSN</th>
                            <th className="px-2 py-2 font-semibold">Qty</th>
                            <th className="px-2 py-2 font-semibold text-right">Rate</th>
                            <th className="px-2.5 py-2 font-semibold text-right">GST</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${isSiteDark ? 'divide-slate-800' : 'divide-slate-200/70'}`}>
                          {currentPdf.items.map((it) => (
                            <tr key={it.hsn}>
                              <td className="px-2.5 py-2 font-medium">{it.desc}</td>
                              <td className="px-2 py-2 font-mono">{it.hsn}</td>
                              <td className="px-2 py-2 font-mono tabular-nums">{it.qty}</td>
                              <td className="px-2 py-2 font-mono tabular-nums text-right">₹{it.rate.toLocaleString('en-IN')}</td>
                              <td className="px-2.5 py-2 font-mono text-right">{it.gst}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className={`text-[11px] flex items-center gap-1.5 ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Purchase Voucher + Stock Qty + GSTR-2B ITC</span>
                    </span>
                    <button
                      type="button"
                      onClick={onTryLiveDemo}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white hv-keep-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <span>Post to Purchase & Stock</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* SLIDE 3: INVENTORY & BARCODE TABLE */}
            {activeSlide.id === 'inventory' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5 text-[11px]">
                  <div className={`p-2.5 rounded-xl border ${isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
                    <div className={isSiteDark ? 'text-slate-400' : 'text-slate-500'}>Active SKUs</div>
                    <div className="text-sm font-extrabold font-mono tabular-nums mt-0.5">{initialSampleData.items.length} Items</div>
                  </div>
                  <div className={`p-2.5 rounded-xl border ${isSiteDark ? 'bg-amber-950/40 border-amber-800' : 'bg-amber-50 border-amber-200'}`}>
                    <div className={isSiteDark ? 'text-amber-300' : 'text-amber-800'}>Reorder Alerts</div>
                    <div className={`text-sm font-extrabold font-mono tabular-nums mt-0.5 ${isSiteDark ? 'text-amber-200' : 'text-amber-900'}`}>1 Low Stock</div>
                  </div>
                  <div className={`p-2.5 rounded-xl border ${isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
                    <div className={isSiteDark ? 'text-slate-400' : 'text-slate-500'}>Stock Valuation</div>
                    <div className={`text-sm font-extrabold font-mono tabular-nums mt-0.5 ${isSiteDark ? 'text-indigo-400' : 'text-indigo-700'}`}>
                      {formatCurrency(sampleMetrics.stockValue)}
                    </div>
                  </div>
                </div>

                <div className={`rounded-xl border overflow-hidden ${isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px] min-w-[600px]">
                      <thead className={isSiteDark ? 'bg-slate-800/80 text-slate-300' : 'bg-slate-50 text-slate-600'}>
                        <tr>
                          <th className="px-3 py-2 font-semibold">Item Name</th>
                          <th className="px-2 py-2 font-semibold">SKU / Barcode</th>
                          <th className="px-2 py-2 font-semibold">HSN</th>
                          <th className="px-2 py-2 font-semibold text-right">Purchase</th>
                          <th className="px-2 py-2 font-semibold text-right">Sale Rate</th>
                          <th className="px-2 py-2 font-semibold text-right">Stock</th>
                          <th className="px-3 py-2 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${isSiteDark ? 'divide-slate-800' : 'divide-slate-200/70'}`}>
                        {previewItems.map((item) => {
                          const isOpen = openActionRowId === item.id;
                          return (
                            <tr key={item.id} className={isSiteDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                              <td className="px-3 py-2 font-semibold">{item.name}</td>
                              <td className="px-2 py-2 font-mono text-[10px]">
                                <div>{item.code}</div>
                                {item.barcode && <div className={isSiteDark ? 'text-slate-400' : 'text-slate-500'}>{item.barcode}</div>}
                              </td>
                              <td className="px-2 py-2 font-mono">{item.hsnSacCode}</td>
                              <td className="px-2 py-2 font-mono tabular-nums text-right">{formatCurrency(item.purchasePrice)}</td>
                              <td className="px-2 py-2 font-mono tabular-nums text-right font-semibold">{formatCurrency(item.salesPrice)}</td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums font-bold">
                                <span
                                  className={
                                    item.currentStock <= 15
                                      ? isSiteDark
                                        ? 'text-amber-400'
                                        : 'text-amber-700'
                                      : isSiteDark
                                        ? 'text-emerald-400'
                                        : 'text-emerald-700'
                                  }
                                >
                                  {item.currentStock} {item.unit}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right relative">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenActionRowId(isOpen ? null : item.id);
                                    setUserPaused(true);
                                  }}
                                  className={`px-2 py-1 rounded-md border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                    isSiteDark
                                      ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <span>Actions</span>
                                  <ChevronDown className="w-3 h-3" />
                                </button>
                                {isOpen && (
                                  <div
                                    className={`absolute right-3 top-8 z-20 w-40 rounded-lg border shadow-lg py-1 text-left ${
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
              </div>
            )}

            {/* SLIDE 4: GSTR-1/2B/3B & MCA AUDIT DIFF */}
            {activeSlide.id === 'gst_audit' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {[
                    { label: 'GSTR-1 Output Tax', value: formatCurrency(sampleMetrics.totalTax), sub: '3 Invoices · JSON Ready', tone: isSiteDark ? 'text-indigo-400' : 'text-indigo-700' },
                    { label: 'GSTR-2B ITC Available', value: formatCurrency(sampleMetrics.itcBalance), sub: 'CGST + SGST + IGST Matched', tone: isSiteDark ? 'text-emerald-400' : 'text-emerald-700' },
                    { label: 'GSTR-3B Net Payable', value: '₹ 0.00 (ITC Carry)', sub: 'Reconciled · CA Audit Ready', tone: isSiteDark ? 'text-sky-400' : 'text-sky-700' },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className={`p-3 rounded-xl border ${
                        isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className={`text-[10px] font-semibold ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {stat.label}
                      </div>
                      <div className={`text-sm sm:text-base font-extrabold font-mono tabular-nums mt-0.5 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                        {stat.value}
                      </div>
                      <div className={`text-[10px] font-semibold mt-0.5 ${stat.tone}`}>{stat.sub}</div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] px-0.5">
                  <div className="flex items-center gap-1.5 font-bold">
                    <History className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    <span>MCA Rule 11(g) Audit Trail · Side-by-Side Diff on INV/2025/002</span>
                  </div>
                  <span className={`font-mono text-[10px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Admin · 18 Jun 2025 · 04:18 PM IST
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      isSiteDark ? 'bg-rose-950/30 border-rose-900/70' : 'bg-rose-50/80 border-rose-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-extrabold ${isSiteDark ? 'text-rose-300' : 'text-rose-700'}`}>Before Revision (v1)</span>
                      <span className={`font-mono text-[10px] ${isSiteDark ? 'text-rose-300' : 'text-rose-600'}`}>Immutable Snapshot</span>
                    </div>
                    <div className={`space-y-1.5 text-[11px] font-mono ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}>
                      <div className="flex justify-between"><span>Party:</span><span>Global InfoTech Systems</span></div>
                      <div className="flex justify-between"><span>Taxable Value:</span><span className="line-through opacity-75">₹ 28,000.00</span></div>
                      <div className="flex justify-between"><span>IGST (18%):</span><span className="line-through opacity-75">₹ 5,040.00</span></div>
                      <div className={`flex justify-between font-bold pt-1.5 border-t ${isSiteDark ? 'border-rose-900/70' : 'border-rose-200'}`}>
                        <span>Grand Total:</span><span className="line-through opacity-75">₹ 33,040.00</span>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      isSiteDark ? 'bg-emerald-950/30 border-emerald-900/70' : 'bg-emerald-50/80 border-emerald-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={`font-extrabold ${isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}`}>After Revision (v2 · Active)</span>
                      <span className={`font-mono text-[10px] flex items-center gap-1 ${isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                        <FileCheck2 className="w-3 h-3" />
                        SHA-256 Logged
                      </span>
                    </div>
                    <div className={`space-y-1.5 text-[11px] font-mono ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}>
                      <div className="flex justify-between"><span>Party:</span><span>Global InfoTech Systems</span></div>
                      <div className="flex justify-between"><span>Taxable Value:</span><span className={`font-bold ${isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}`}>₹ 31,000.00</span></div>
                      <div className="flex justify-between"><span>IGST (18%):</span><span className={`font-bold ${isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}`}>₹ 5,580.00</span></div>
                      <div className={`flex justify-between font-bold pt-1.5 border-t ${isSiteDark ? 'border-emerald-900/70' : 'border-emerald-200'}`}>
                        <span>Grand Total:</span><span className={isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}>₹ 36,580.00</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SLIDE 5: HOUSING SOCIETY & RWA */}
            {activeSlide.id === 'society' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <div className={`lg:col-span-7 rounded-xl border overflow-hidden ${isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
                  <div className={`px-3.5 py-2.5 border-b flex items-center justify-between text-xs font-bold ${isSiteDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    <span>Fortune Heritage CHS · Flat Maintenance Ledger</span>
                    <span className={`text-[10px] font-mono ${isSiteDark ? 'text-indigo-400' : 'text-indigo-700'}`}>Jun 2025 Cycle</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className={isSiteDark ? 'bg-slate-800/80 text-slate-300' : 'bg-slate-50 text-slate-600'}>
                        <tr>
                          <th className="px-3 py-2 font-semibold">Flat</th>
                          <th className="px-3 py-2 font-semibold">Member</th>
                          <th className="px-2 py-2 font-semibold text-right">Area</th>
                          <th className="px-2 py-2 font-semibold text-right">Total</th>
                          <th className="px-3 py-2 font-semibold text-right">Status</th>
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
                                    ? 'bg-indigo-950/60'
                                    : 'bg-indigo-50/80'
                                  : isSiteDark
                                    ? 'hover:bg-slate-800/40'
                                    : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="px-3 py-2 font-mono font-bold">{row.flat}</td>
                              <td className="px-3 py-2 font-medium">{row.member}</td>
                              <td className="px-2 py-2 text-right font-mono text-[10px]">{row.area}</td>
                              <td className="px-2 py-2 text-right font-mono font-bold tabular-nums">{formatCurrency(row.total)}</td>
                              <td className="px-3 py-2 text-right font-bold text-[10px]">
                                <span
                                  className={
                                    row.status === 'PAID'
                                      ? isSiteDark
                                        ? 'text-emerald-400'
                                        : 'text-emerald-700'
                                      : isSiteDark
                                        ? 'text-amber-400'
                                        : 'text-amber-700'
                                  }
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

                <div className="lg:col-span-5 rounded-xl border border-slate-300 bg-white text-slate-900 p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200">
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">Maintenance Receipt</div>
                        <div className="text-[11px] font-mono text-slate-600">
                          Flat {selectedFlat.flat} · {selectedFlat.member}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono font-bold text-indigo-700">#SOC-2025-06</span>
                    </div>

                    <div className="space-y-1.5 text-[11px] text-slate-800">
                      <div className="flex justify-between">
                        <span>Monthly Maintenance</span>
                        <span className="font-mono tabular-nums">{formatCurrency(selectedFlat.maintenance)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Sinking Fund</span>
                        <span className="font-mono tabular-nums">{formatCurrency(selectedFlat.sinking)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Water & Common Electricity</span>
                        <span className="font-mono tabular-nums">{formatCurrency(selectedFlat.water)}</span>
                      </div>
                      <div className="flex justify-between font-extrabold pt-2 border-t border-slate-200 text-xs">
                        <span>Total Payable</span>
                        <span className="font-mono tabular-nums text-indigo-700">{formatCurrency(selectedFlat.total)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center gap-3">
                    <div className="bg-white p-1 rounded border border-slate-200 shrink-0">
                      <QRCodeSVG value={`upi://pay?pa=society@upi&pn=FortuneHeritageCHS&am=${selectedFlat.total}&cu=INR`} size={48} />
                    </div>
                    <div className="text-[10px] leading-snug text-slate-700">
                      <div className="font-bold text-slate-900">UPI QR + WhatsApp Reminder</div>
                      <div>Share PDF receipt or auto-post bank UTR in one click.</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
