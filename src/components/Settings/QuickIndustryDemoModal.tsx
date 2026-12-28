import React, { useState } from 'react';
import {
  Activity,
  Briefcase,
  Building2,
  ClipboardCheck,
  Factory,
  Gem,
  GraduationCap,
  RefreshCw,
  Rocket,
  Scale,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { CompanyDetails } from '../../types';
import {
  DEFAULT_DEMO_COMPANY_DETAILS,
  getDemoSandboxStorageKey,
  isDemoCompany,
} from '../../utils/demoSandbox';
import { InPlaceIndustryModeKey, TWELVE_INDUSTRY_MODES } from './SwitchDemoIndustryModal';

interface QuickIndustryDemoModalProps {
  isOpen: boolean;
  isHindi: boolean;
  existingCompanies: CompanyDetails[];
  activeCompanyId?: string;
  onLaunchDemo: (industry: string, includeMpGstin: boolean, includeSampleData?: boolean) => void;
  onResetDemoCompany?: (company: CompanyDetails) => void;
  onDeleteDemoCompany?: (companyId: string) => void;
  onSwitchToCompany?: (company: CompanyDetails) => void;
  onResetToCleanMasterProfile?: () => void;
  onClose: () => void;
}

const MODE_ICONS: Record<InPlaceIndustryModeKey, React.ComponentType<{ className?: string }>> = {
  GENERAL_RETAIL: ShoppingBag,
  MEDICAL_PHARMACY: Activity,
  ELECTRONICS_MOBILE: Smartphone,
  GARMENTS_FOOTWEAR: Shirt,
  RESTAURANT_CAFE: UtensilsCrossed,
  JEWELLERY_SHOWROOM: Gem,
  SCHOOL_COACHING: GraduationCap,
  MANUFACTURING_PRODUCTION: Factory,
  HOUSING_SOCIETY: Building2,
  CA_AUDIT_PRACTICE: Scale,
  CONSTRUCTION_CONTRACTOR: ClipboardCheck,
  SERVICES_AGENCIES: Briefcase,
};

const MODE_ACCENTS: Record<InPlaceIndustryModeKey, { ring: string; badge: string; iconBg: string; btn: string }> = {
  GENERAL_RETAIL: {
    ring: 'hover:border-emerald-500/70',
    badge: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    iconBg: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    btn: 'bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white',
  },
  MEDICAL_PHARMACY: {
    ring: 'hover:border-cyan-500/70',
    badge: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/30',
    iconBg: 'bg-cyan-500/15 text-cyan-500 border-cyan-500/30',
    btn: 'bg-cyan-600 hover:bg-cyan-500 text-white hv-keep-white',
  },
  ELECTRONICS_MOBILE: {
    ring: 'hover:border-violet-500/70',
    badge: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
    iconBg: 'bg-violet-500/15 text-violet-500 border-violet-500/30',
    btn: 'bg-violet-600 hover:bg-violet-500 text-white hv-keep-white',
  },
  GARMENTS_FOOTWEAR: {
    ring: 'hover:border-pink-500/70',
    badge: 'bg-pink-500/15 text-pink-500 border-pink-500/30',
    iconBg: 'bg-pink-500/15 text-pink-500 border-pink-500/30',
    btn: 'bg-pink-600 hover:bg-pink-500 text-white hv-keep-white',
  },
  RESTAURANT_CAFE: {
    ring: 'hover:border-orange-500/70',
    badge: 'bg-orange-500/15 text-orange-500 border-orange-500/30',
    iconBg: 'bg-orange-500/15 text-orange-500 border-orange-500/30',
    btn: 'bg-orange-600 hover:bg-orange-500 text-white hv-keep-white',
  },
  JEWELLERY_SHOWROOM: {
    ring: 'hover:border-amber-500/70',
    badge: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    iconBg: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    btn: 'bg-amber-600 hover:bg-amber-500 text-white hv-keep-white',
  },
  SCHOOL_COACHING: {
    ring: 'hover:border-rose-500/70',
    badge: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    iconBg: 'bg-rose-500/15 text-rose-500 border-rose-500/30',
    btn: 'bg-rose-600 hover:bg-rose-500 text-white hv-keep-white',
  },
  MANUFACTURING_PRODUCTION: {
    ring: 'hover:border-lime-500/70',
    badge: 'bg-lime-500/15 text-lime-500 border-lime-500/30',
    iconBg: 'bg-lime-500/15 text-lime-500 border-lime-500/30',
    btn: 'bg-lime-600 hover:bg-lime-500 text-white hv-keep-white',
  },
  HOUSING_SOCIETY: {
    ring: 'hover:border-teal-500/70',
    badge: 'bg-teal-500/15 text-teal-500 border-teal-500/30',
    iconBg: 'bg-teal-500/15 text-teal-500 border-teal-500/30',
    btn: 'bg-teal-600 hover:bg-teal-500 text-white hv-keep-white',
  },
  CA_AUDIT_PRACTICE: {
    ring: 'hover:border-indigo-500/70',
    badge: 'bg-indigo-500/15 text-indigo-500 border-indigo-500/30',
    iconBg: 'bg-indigo-500/15 text-indigo-500 border-indigo-500/30',
    btn: 'bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white',
  },
  CONSTRUCTION_CONTRACTOR: {
    ring: 'hover:border-sky-500/70',
    badge: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
    iconBg: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
    btn: 'bg-sky-600 hover:bg-sky-500 text-white hv-keep-white',
  },
  SERVICES_AGENCIES: {
    ring: 'hover:border-purple-500/70',
    badge: 'bg-purple-500/15 text-purple-500 border-purple-500/30',
    iconBg: 'bg-purple-500/15 text-purple-500 border-purple-500/30',
    btn: 'bg-purple-600 hover:bg-purple-500 text-white hv-keep-white',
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
  onResetToCleanMasterProfile,
  onClose,
}) => {
  // OFF by default so master company stays cleanly Unregistered (Pending GSTIN)
  const [includeMpGstin, setIncludeMpGstin] = useState(false);
  const [includeSampleData, setIncludeSampleData] = useState(true);

  if (!isOpen) return null;

  const existingDemos = (existingCompanies || []).filter((c) => isDemoCompany(c));
  const extraCompanyCount = Math.max(0, (existingCompanies || []).length - 1);

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto animate-fadeIn">
      <div className="bg-[var(--bg-surface)] border border-indigo-500/40 rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto p-5 md:p-6 text-[var(--text-primary)] space-y-5 shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-primary)] pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-500/40 text-indigo-500 shrink-0">
              <Rocket className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base md:text-lg font-extrabold text-[var(--text-primary)]">
                  {isHindi
                    ? '12-इंडस्ट्री इन-प्लेस डेमो मोड स्विचर'
                    : 'In-Place 12-Industry Demo Mode Switcher'}
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 text-[10px] font-black tracking-wide uppercase">
                  Single Master Company
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {isHindi
                  ? 'अतिरिक्त कंपनियाँ बनाए बिना HisabVeda Infotech के भीतर ही किसी भी इंडस्ट्री मोड को तुरंत सक्रिय करें।'
                  : 'Switch active industry badges, specialized fields & optional sample demo records directly inside HisabVeda Infotech — zero duplicate companies created.'}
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

        {/* Master Company Profile Card & Toggles */}
        <div className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 text-xs min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-bold text-[var(--text-primary)]">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>HisabVeda Infotech</span>
              <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 text-[10px] font-black">
                MASTER PROFILE
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 text-[10px] font-bold">
                {includeMpGstin
                  ? `Regular GST: ${DEFAULT_DEMO_COMPANY_DETAILS.sampleMpGstin}`
                  : 'Unregistered (Pending GSTIN)'}
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] leading-snug">
              A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh (23) • +91 81899 55303 • support@hisabveda.com
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-indigo-500/40 bg-indigo-500/10 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSampleData}
                onChange={(e) => setIncludeSampleData(e.target.checked)}
                className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
              />
              <div className="leading-tight">
                <div className="text-[11px] font-extrabold text-[var(--text-primary)]">
                  {isHindi ? 'सैंपल डेमो प्रीव्यू' : 'Sample Demo Data'}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  {includeSampleData ? 'ON (Load Preview)' : 'OFF (Badges Only)'}
                </div>
              </div>
            </label>

            <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeMpGstin}
                onChange={(e) => setIncludeMpGstin(e.target.checked)}
                className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
              />
              <div className="leading-tight">
                <div className="text-[11px] font-extrabold text-[var(--text-primary)]">
                  Sample MP GSTIN (23)
                </div>
                <div className="text-[10px] text-[var(--text-muted)] font-mono">
                  {includeMpGstin ? DEFAULT_DEMO_COMPANY_DETAILS.sampleMpGstin : 'Unregistered'}
                </div>
              </div>
            </label>

            {onResetToCleanMasterProfile && (
              <button
                type="button"
                onClick={() => {
                  onResetToCleanMasterProfile();
                  onClose();
                }}
                className="px-3 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-500 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {isHindi
                    ? 'क्लीन मास्टर प्रोफाइल रीसेट'
                    : extraCompanyCount > 0
                    ? `Reset to Clean Master (-${extraCompanyCount} Extra)`
                    : 'Reset to Clean Master Profile'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* 12 Industry Presets Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {TWELVE_INDUSTRY_MODES.map((mode) => {
            const Icon = MODE_ICONS[mode.key];
            const accent = MODE_ACCENTS[mode.key];
            return (
              <div
                key={mode.key}
                className={`p-3.5 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-elevated)] transition flex flex-col justify-between gap-2.5 ${accent.ring}`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`p-2 rounded-xl border shrink-0 ${accent.iconBg}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[var(--text-primary)] leading-snug">
                          {isHindi ? mode.titleHi : mode.titleEn}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] font-mono">
                          In-Place • HisabVeda Infotech
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                    {isHindi ? mode.summaryHi : mode.summaryEn}
                  </p>

                  <div className="flex flex-wrap gap-1">
                    {mode.badges.map((mod) => (
                      <span
                        key={mod}
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${accent.badge}`}
                      >
                        {mod}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-primary)]">
                  <span className="text-[10px] text-[var(--text-muted)] truncate">
                    {includeSampleData ? 'Badges + Sample Preview' : 'Badges & Fields Only'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onLaunchDemo(mode.key, includeMpGstin, includeSampleData);
                      onClose();
                    }}
                    className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition flex items-center gap-1.5 shadow cursor-pointer whitespace-nowrap ${accent.btn}`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{isHindi ? 'स्विच करें' : 'Switch Mode'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Cleanup section ONLY if legacy duplicate/demo companies currently exist */}
        {(existingDemos.length > 0 || extraCompanyCount > 0) && (
          <div className="space-y-2.5 pt-3 border-t border-[var(--border-primary)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-extrabold text-[var(--text-primary)] uppercase tracking-wide">
                {isHindi
                  ? `अतिरिक्त / पुराने सैंडबॉक्स प्रोफाइल (${existingCompanies.length - 1})`
                  : `Extra / Legacy Profiles Found (${existingCompanies.length - 1})`}
              </h4>
              {onResetToCleanMasterProfile && (
                <button
                  type="button"
                  onClick={() => {
                    onResetToCleanMasterProfile();
                    onClose();
                  }}
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'सभी डुप्लिकेट हटाएं और मास्टर रखें' : 'Remove All Duplicates & Keep Only Master'}</span>
                </button>
              )}
            </div>

            {existingDemos.length > 0 && (
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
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
                      className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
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
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                          {bucketKey}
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
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-[11px] font-bold cursor-pointer"
                          >
                            {isHindi ? 'खोलें' : 'Open'}
                          </button>
                        )}
                        {onResetDemoCompany && (
                          <button
                            type="button"
                            onClick={() => onResetDemoCompany(cmp)}
                            className="px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>{isHindi ? 'रीसेट' : 'Reset'}</span>
                          </button>
                        )}
                        {onDeleteDemoCompany && existingCompanies.length > 1 && cmp.id && (
                          <button
                            type="button"
                            onClick={() => onDeleteDemoCompany(cmp.id!)}
                            className="px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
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
            )}
          </div>
        )}
      </div>
    </div>
  );
};
