import React, { useState } from 'react';
import {
  Briefcase,
  Building2,
  ClipboardCheck,
  Factory,
  GraduationCap,
  Pill,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  Smartphone,
  Stethoscope,
  Trash2,
  Truck,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { CompanyDetails } from '../../types';
import {
  DEFAULT_DEMO_COMPANY_DETAILS,
  SELLER_DEMO_INDUSTRY_OPTIONS,
  SellerDemoIndustry,
  SellerDemoIndustryOption,
  getDemoSandboxStorageKey,
  isDemoCompany,
} from '../../utils/demoSandbox';

interface QuickIndustryDemoModalProps {
  isOpen: boolean;
  isHindi: boolean;
  existingCompanies: CompanyDetails[];
  activeCompanyId?: string;
  onLaunchDemo: (industry: SellerDemoIndustry, includeMpGstin: boolean) => void;
  onResetDemoCompany?: (company: CompanyDetails) => void;
  onDeleteDemoCompany?: (companyId: string) => void;
  onSwitchToCompany?: (company: CompanyDetails) => void;
  onClose: () => void;
}

const INDUSTRY_ICONS: Record<SellerDemoIndustry, React.ComponentType<{ className?: string }>> = {
  SCHOOL_COACHING: GraduationCap,
  MEDICAL_PHARMACY: Pill,
  GENERAL_RETAIL: ShoppingCart,
  ELECTRONICS_MOBILE: Smartphone,
  HOUSING_SOCIETY: Building2,
  SERVICE_AGENCY: Briefcase,
  RESTAURANT_CAFE: UtensilsCrossed,
  HOSPITAL_CLINIC: Stethoscope,
  GARMENTS_FOOTWEAR: Shirt,
  WHOLESALE_DISTRIBUTOR: Truck,
  CONTRACTOR_SERVICES: ClipboardCheck,
  MANUFACTURING_PRODUCTION: Factory,
};

const INDUSTRY_ACCENTS: Record<SellerDemoIndustry, { ring: string; badge: string; iconBg: string; btn: string }> = {
  SCHOOL_COACHING: {
    ring: 'hover:border-indigo-500/70',
    badge: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
    iconBg: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
    btn: 'bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white',
  },
  MEDICAL_PHARMACY: {
    ring: 'hover:border-emerald-500/70',
    badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    iconBg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    btn: 'bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white',
  },
  GENERAL_RETAIL: {
    ring: 'hover:border-amber-500/70',
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    iconBg: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    btn: 'bg-amber-600 hover:bg-amber-500 text-white hv-keep-white',
  },
  ELECTRONICS_MOBILE: {
    ring: 'hover:border-sky-500/70',
    badge: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    iconBg: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    btn: 'bg-sky-600 hover:bg-sky-500 text-white hv-keep-white',
  },
  HOUSING_SOCIETY: {
    ring: 'hover:border-teal-500/70',
    badge: 'bg-teal-500/15 text-teal-400 border-teal-500/30',
    iconBg: 'bg-teal-500/15 text-teal-400 border-teal-500/30',
    btn: 'bg-teal-600 hover:bg-teal-500 text-white hv-keep-white',
  },
  SERVICE_AGENCY: {
    ring: 'hover:border-purple-500/70',
    badge: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    iconBg: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    btn: 'bg-purple-600 hover:bg-purple-500 text-white hv-keep-white',
  },
  RESTAURANT_CAFE: {
    ring: 'hover:border-orange-500/70',
    badge: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
    iconBg: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
    btn: 'bg-orange-600 hover:bg-orange-500 text-white hv-keep-white',
  },
  HOSPITAL_CLINIC: {
    ring: 'hover:border-rose-500/70',
    badge: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    iconBg: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    btn: 'bg-rose-600 hover:bg-rose-500 text-white hv-keep-white',
  },
  GARMENTS_FOOTWEAR: {
    ring: 'hover:border-pink-500/70',
    badge: 'bg-pink-500/15 text-pink-400 border-pink-500/30',
    iconBg: 'bg-pink-500/15 text-pink-400 border-pink-500/30',
    btn: 'bg-pink-600 hover:bg-pink-500 text-white hv-keep-white',
  },
  WHOLESALE_DISTRIBUTOR: {
    ring: 'hover:border-cyan-500/70',
    badge: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
    iconBg: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
    btn: 'bg-cyan-600 hover:bg-cyan-500 text-white hv-keep-white',
  },
  CONTRACTOR_SERVICES: {
    ring: 'hover:border-violet-500/70',
    badge: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
    iconBg: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
    btn: 'bg-violet-600 hover:bg-violet-500 text-white hv-keep-white',
  },
  MANUFACTURING_PRODUCTION: {
    ring: 'hover:border-lime-500/70',
    badge: 'bg-lime-500/15 text-lime-400 border-lime-500/30',
    iconBg: 'bg-lime-500/15 text-lime-400 border-lime-500/30',
    btn: 'bg-lime-600 hover:bg-lime-500 text-white hv-keep-white',
  },
};

export const QuickIndustryDemoModal: React.FC<QuickIndustryDemoModalProps> = ({
  isOpen,
  isHindi,
  existingCompanies,
  activeCompanyId,
  onLaunchDemo,
  onResetDemoCompany,
  onDeleteDemoCompany,
  onSwitchToCompany,
  onClose,
}) => {
  // OFF by default so demos start cleanly as Unregistered / Without GST
  const [includeMpGstin, setIncludeMpGstin] = useState(false);

  if (!isOpen) return null;

  const existingDemos = (existingCompanies || []).filter((c) => isDemoCompany(c));

  const handleSelectIndustry = (opt: SellerDemoIndustryOption) => {
    onLaunchDemo(opt.id, includeMpGstin);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto animate-fadeIn">
      <div className="bg-[var(--bg-surface)] border border-amber-500/40 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-5 md:p-6 text-[var(--text-primary)] space-y-5 shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-primary)] pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-500 shrink-0">
              <Rocket className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base md:text-lg font-extrabold text-[var(--text-primary)]">
                  {isHindi
                    ? '1-क्लिक इंडस्ट्री डेमो कंपनी लॉन्चर'
                    : 'Quick Industry Demo Launcher'}
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-black tracking-wide uppercase">
                  Super Admin Only
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {isHindi
                  ? 'हर क्लिक पर 100% आइसोलेटेड [DEMO] कंपनी (hv_demo_sandbox_) बनती है — ग्राहक डेटा से पूर्णतः अलग।'
                  : 'Each click spins up a brand-new 100% isolated [DEMO] sandbox with matching menus & clean sample records — never touches real customer data or cloud sync.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl transition cursor-pointer shrink-0"
            aria-label={isHindi ? 'बंद करें' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Standardized Default Profile + MP GSTIN Toggle */}
        <div className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-1 text-xs min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-bold text-[var(--text-primary)]">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{DEFAULT_DEMO_COMPANY_DETAILS.name} - &lt;Industry&gt;</span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black">
                [DEMO]
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] font-mono flex flex-wrap gap-x-3 gap-y-0.5">
              <span>{DEFAULT_DEMO_COMPANY_DETAILS.address} (State Code: 23)</span>
              <span>•</span>
              <span>
                {includeMpGstin
                  ? `GST Regular: ${DEFAULT_DEMO_COMPANY_DETAILS.sampleMpGstin}`
                  : isHindi
                  ? 'डिफ़ॉल्ट: Unregistered (बिना GST)'
                  : 'Default: Unregistered (Without GST)'}
              </span>
            </div>
          </div>

          <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 cursor-pointer shrink-0 select-none">
            <input
              type="checkbox"
              checked={includeMpGstin}
              onChange={(e) => setIncludeMpGstin(e.target.checked)}
              className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
            />
            <div className="text-left leading-tight">
              <div className="text-xs font-extrabold text-[var(--text-primary)]">
                Include Sample MP GSTIN (23)
              </div>
              <div className="text-[10px] text-[var(--text-muted)] font-mono">
                {includeMpGstin ? DEFAULT_DEMO_COMPANY_DETAILS.sampleMpGstin : 'OFF (Unregistered)'}
              </div>
            </div>
          </label>
        </div>

        {/* 12 Industry Presets Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SELLER_DEMO_INDUSTRY_OPTIONS.map((opt, idx) => {
            const Icon = INDUSTRY_ICONS[opt.id];
            const accent = INDUSTRY_ACCENTS[opt.id];
            return (
              <div
                key={opt.id}
                className={`p-4 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-elevated)] transition flex flex-col justify-between gap-3 ${accent.ring}`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`p-2 rounded-xl border shrink-0 ${accent.iconBg}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[var(--text-primary)] leading-snug">
                          {idx + 1}. {isHindi ? opt.labelHi : opt.labelEn}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)] font-mono">
                          hv_demo_sandbox_{opt.slug}_&lt;id&gt;
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11.5px] text-[var(--text-secondary)] leading-snug">
                    {isHindi ? opt.summaryHi : opt.summaryEn}
                  </p>

                  <div className="flex flex-wrap gap-1.5">
                    {opt.activeModulesEn.map((mod) => (
                      <span
                        key={mod}
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${accent.badge}`}
                      >
                        {mod}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-primary)]">
                  <span className="text-[10.5px] text-[var(--text-muted)] truncate">
                    {opt.sampleSummaryEn}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectIndustry(opt)}
                    className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 shadow cursor-pointer whitespace-nowrap ${accent.btn}`}
                  >
                    <Rocket className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'डेमो लॉन्च करें' : 'Launch Demo'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Existing Isolated Demo Sandboxes Manager */}
        {existingDemos.length > 0 && (
          <div className="space-y-2.5 pt-3 border-t border-[var(--border-primary)]">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold text-[var(--text-primary)] uppercase tracking-wide">
                {isHindi
                  ? `सक्रिय [DEMO] सैंडबॉक्स (${existingDemos.length})`
                  : `Active [DEMO] Sandboxes (${existingDemos.length})`}
              </h4>
              <span className="text-[10.5px] text-[var(--text-muted)]">
                {isHindi
                  ? '1-क्लिक में रीसेट या डिलीट करें'
                  : 'Reset or delete any demo anytime'}
              </span>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {existingDemos.map((cmp) => {
                const isActive = Boolean(activeCompanyId && cmp.id === activeCompanyId);
                const bucketKey = getDemoSandboxStorageKey(
                  cmp.id || 'demo',
                  cmp.demoIndustryPreset || cmp.industryPreset,
                  cmp.demoSandboxKey
                );
                return (
                  <div
                    key={cmp.id || cmp.name}
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      isActive
                        ? 'hv-pill-indigo'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-primary)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {cmp.name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-black">
                          [DEMO]
                        </span>
                        {isActive && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[9px] font-bold">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                        {bucketKey} • {cmp.gstEnabled ? `GST: ${cmp.gstin}` : 'Unregistered'}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {!isActive && onSwitchToCompany && (
                        <button
                          type="button"
                          onClick={() => {
                            onSwitchToCompany(cmp);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-[11px] font-bold cursor-pointer"
                        >
                          {isHindi ? 'खोलें' : 'Open'}
                        </button>
                      )}
                      {onResetDemoCompany && (
                        <button
                          type="button"
                          onClick={() => onResetDemoCompany(cmp)}
                          className="px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          title={isHindi ? 'डेमो डेटा साफ़ व रीसेट करें' : 'Reset Demo Company to Fresh Sample Data'}
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{isHindi ? 'रीसेट डेमो' : 'Reset Demo'}</span>
                        </button>
                      )}
                      {onDeleteDemoCompany && existingCompanies.length > 1 && cmp.id && (
                        <button
                          type="button"
                          onClick={() => onDeleteDemoCompany(cmp.id!)}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          title={isHindi ? 'डेमो कंपनी हटाएं' : 'Delete Demo Company'}
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isHindi ? 'डिलीट' : 'Delete'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
