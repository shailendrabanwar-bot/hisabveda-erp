import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Clock,
  IndianRupee,
  ScanLine,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { formatCurrency } from '../../utils/storage';

interface SavingsCalculatorProps {
  isHindi: boolean;
  isSiteDark: boolean;
  onTryLiveDemo: () => void;
  onBuyLicense: () => void;
}

const PRESETS = [150, 400, 1000, 2000];

export const SavingsCalculator: React.FC<SavingsCalculatorProps> = ({
  isHindi,
  isSiteDark,
  onTryLiveDemo,
  onBuyLicense,
}) => {
  const [monthlyInvoices, setMonthlyInvoices] = useState(400);

  const calc = useMemo(() => {
    // Assumptions clearly disclosed below the calculator:
    // ~40% of monthly vouchers are supplier/purchase bills eligible for AI PDF OCR import.
    // Manual bill entry ~3.5 min vs AI OCR review ~0.4 min => 3.1 min saved per supplier bill.
    // Manual GSTR-2B Excel matching ~1.4 min vs 1-click auto-reconcile ~0.15 min => 1.25 min per invoice.
    const supplierBills = Math.round(monthlyInvoices * 0.4);
    const ocrHoursSaved = (supplierBills * 3.1) / 60;
    const gstReconHoursSaved = (monthlyInvoices * 1.25) / 60;
    const totalMonthlyHours = ocrHoursSaved + gstReconHoursSaved;
    const totalAnnualHours = totalMonthlyHours * 12;

    // Conservative blended ₹220/hr value of accounts staff & CA rework time.
    const monthlyRupeeSavings = Math.round(totalMonthlyHours * 220);
    const annualRupeeSavings = monthlyRupeeSavings * 12;

    const ocrSharePct =
      totalMonthlyHours > 0 ? Math.round((ocrHoursSaved / totalMonthlyHours) * 100) : 50;

    return {
      supplierBills,
      ocrHoursSaved: Math.round(ocrHoursSaved * 10) / 10,
      gstReconHoursSaved: Math.round(gstReconHoursSaved * 10) / 10,
      totalMonthlyHours: Math.round(totalMonthlyHours * 10) / 10,
      totalAnnualHours: Math.round(totalAnnualHours),
      monthlyRupeeSavings,
      annualRupeeSavings,
      ocrSharePct,
    };
  }, [monthlyInvoices]);

  const sliderLabel = monthlyInvoices >= 2000 ? '2,000+' : monthlyInvoices.toLocaleString('en-IN');

  return (
    <section
      id="savings-calculator"
      className={`scroll-mt-24 py-16 border-b transition-colors duration-200 ${
        isSiteDark
          ? 'bg-slate-900 border-slate-800 text-slate-100'
          : 'bg-slate-50 border-slate-200/70 text-slate-900'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <div className={`text-xs font-bold tracking-wider uppercase ${isSiteDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
            {isHindi ? 'इंटरैक्टिव ROI कैलकुलेटर' : 'Interactive Savings Estimator'}
          </div>
          <h2 className={`text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
            {isHindi
              ? 'अपना मासिक समय व अनुपालन बचत अनुमानित करें'
              : 'Estimate Your Monthly Time & Compliance Savings'}
          </h2>
          <p className={`text-sm sm:text-base ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
            {isHindi
              ? 'स्लाइडर घुमाएँ और देखें कि AI PDF बिल इम्पोर्ट व 1-क्लिक GSTR-2B मिलान से हर महीने कितने घंटे और कितनी लागत बचती है।'
              : 'Adjust your monthly invoice volume to estimate hours saved via AI PDF Bill Import and 1-Click GSTR-2B Reconciliation.'}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-5 sm:p-8 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-8 items-center ${
            isSiteDark
              ? 'bg-slate-950 border-slate-800'
              : 'bg-white border-slate-200/80'
          }`}
        >
          {/* Left: Slider Controls */}
          <div className="lg:col-span-6 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <label
                htmlFor="hv-invoice-volume-slider"
                className={`text-sm font-bold flex items-center gap-2 ${isSiteDark ? 'text-slate-200' : 'text-slate-800'}`}
              >
                <Calculator className="w-4 h-4 text-indigo-500 shrink-0" />
                <span>{isHindi ? 'मासिक कुल इनवॉइस व बिल' : 'Monthly Invoices & Bills'}</span>
              </label>
              <div className={`text-3xl sm:text-4xl font-extrabold font-mono tabular-nums ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
                {sliderLabel}
              </div>
            </div>

            <div className="space-y-2.5">
              <input
                id="hv-invoice-volume-slider"
                type="range"
                min={50}
                max={2000}
                step={25}
                value={monthlyInvoices}
                onChange={(e) => setMonthlyInvoices(Number(e.target.value))}
                className="w-full h-2.5 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-600"
              />
              <div className={`flex justify-between text-[11px] font-mono tabular-nums ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                <span>50</span>
                <span>500</span>
                <span>1,000</span>
                <span>1,500</span>
                <span>2,000+</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs font-medium mr-1 ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {isHindi ? 'त्वरित चुनें:' : 'Quick presets:'}
              </span>
              {PRESETS.map((val) => {
                const active = monthlyInvoices === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setMonthlyInvoices(val)}
                    className={`px-3 py-1 rounded-lg border text-xs font-bold font-mono tabular-nums transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white hv-keep-white border-indigo-600'
                        : isSiteDark
                          ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {val >= 2000 ? '2,000+' : val.toLocaleString('en-IN')}
                  </button>
                );
              })}
            </div>

            {/* Split Bar */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <ScanLine className="w-3.5 h-3.5 text-indigo-500" />
                  <span className={isSiteDark ? 'text-slate-200' : 'text-slate-700'}>
                    AI PDF Bill Import (~{calc.supplierBills} bills/mo)
                  </span>
                </span>
                <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                  {calc.ocrHoursSaved} hrs
                </span>
              </div>
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span className={isSiteDark ? 'text-slate-200' : 'text-slate-700'}>
                    1-Click GSTR-2B Reconciliation
                  </span>
                </span>
                <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {calc.gstReconHoursSaved} hrs
                </span>
              </div>
              <div className={`h-2.5 w-full rounded-full overflow-hidden flex ${isSiteDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                <div className="h-full bg-indigo-600 transition-all duration-200" style={{ width: `${calc.ocrSharePct}%` }} />
                <div className="h-full bg-emerald-500 transition-all duration-200" style={{ width: `${100 - calc.ocrSharePct}%` }} />
              </div>
            </div>

            <p className={`text-[11px] leading-relaxed ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {isHindi
                ? '*अनुमान मानता है ~40% सप्लायर बिल (AI OCR: 3.1 मिनट/बिल बचत), GSTR-2B मिलान (1.25 मिनट/इनवॉइस बचत), और ₹220/घंटा औसत स्टाफ/CA समय मूल्य।'
                : '*Estimate assumes ~40% supplier bills (3.1 min saved per bill via AI PDF OCR), 1.25 min saved per invoice on GSTR-2B matching, and ₹220/hr blended staff & CA rework cost.'}
            </p>
          </div>

          {/* Right: Dynamic Outputs */}
          <div className="lg:col-span-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div
                className={`p-4 rounded-xl border ${
                  isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-indigo-50/70 border-indigo-100'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 mb-1">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{isHindi ? 'मासिक बचत (घंटे)' : 'Monthly Hours Saved'}</span>
                </div>
                <div className={`text-3xl font-extrabold font-mono tabular-nums ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {calc.totalMonthlyHours} <span className="text-sm font-bold">hrs</span>
                </div>
                <div className={`text-xs mt-1 font-medium ${isSiteDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  ~{calc.totalAnnualHours.toLocaleString('en-IN')} {isHindi ? 'घंटे प्रति वर्ष' : 'hours saved / year'}
                </div>
              </div>

              <div
                className={`p-4 rounded-xl border ${
                  isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-emerald-50/70 border-emerald-100'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-1">
                  <IndianRupee className="w-4 h-4 shrink-0" />
                  <span>{isHindi ? 'अनुमानित मासिक बचत' : 'Est. Monthly Savings'}</span>
                </div>
                <div className={`text-3xl font-extrabold font-mono tabular-nums ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {formatCurrency(calc.monthlyRupeeSavings)}
                </div>
                <div className={`text-xs mt-1 font-semibold text-emerald-600 dark:text-emerald-400`}>
                  ~{formatCurrency(calc.annualRupeeSavings)} / {isHindi ? 'वर्ष' : 'year'}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                onClick={onBuyLicense}
                className="flex-1 px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white hv-keep-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <Zap className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{isHindi ? 'लाइसेंस प्लान देखें' : 'Get Software License'}</span>
              </button>
              <button
                type="button"
                onClick={onTryLiveDemo}
                className={`flex-1 px-5 py-3 rounded-xl border text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  isSiteDark
                    ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-white'
                    : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
                }`}
              >
                <span>{isHindi ? 'लाइव डेमो आज़माएँ' : 'Try Live Demo'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
