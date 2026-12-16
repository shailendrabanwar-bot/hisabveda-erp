import React, { useState } from 'react';
import { 
  X, 
  Sparkles, 
  CheckCircle2, 
  RotateCcw, 
  Gem, 
  Activity, 
  Shirt, 
  Smartphone, 
  Factory, 
  ShoppingBag, 
  Truck, 
  UtensilsCrossed, 
  Building2, 
  GraduationCap, 
  Briefcase, 
  Building 
} from 'lucide-react';
import { AppData } from '../../types';
import { ALL_INDUSTRY_DEMO_PACKAGES, switchIndustryDemoData, clearDemoData } from '../../utils/demoDataEngine';
import { saveAppConfig, loadAppConfig, IndustryPreset } from '../../utils/appConfig';

interface SwitchDemoIndustryModalProps {
  isOpen: boolean;
  onClose: () => void;
  isHindi: boolean;
  data: AppData;
  onUpdateAppData: (nextData: AppData) => void;
  onConfigSaved?: () => void;
}

export const SwitchDemoIndustryModal: React.FC<SwitchDemoIndustryModalProps> = ({
  isOpen,
  onClose,
  isHindi,
  data,
  onUpdateAppData,
  onConfigSaved,
}) => {
  const [selectedPreset, setSelectedPreset] = useState<IndustryPreset>(() => {
    const cfg = loadAppConfig();
    return cfg.industryPreset || 'GENERAL_RETAIL';
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const getPresetIcon = (iconName: string) => {
    switch (iconName) {
      case 'Gem': return <Gem className="w-5 h-5 text-amber-500" />;
      case 'Activity': return <Activity className="w-5 h-5 text-cyan-500" />;
      case 'Shirt': return <Shirt className="w-5 h-5 text-indigo-500" />;
      case 'Smartphone': return <Smartphone className="w-5 h-5 text-violet-500" />;
      case 'Factory': return <Factory className="w-5 h-5 text-emerald-500" />;
      case 'ShoppingBag': return <ShoppingBag className="w-5 h-5 text-emerald-600" />;
      case 'Truck': return <Truck className="w-5 h-5 text-blue-500" />;
      case 'UtensilsCrossed': return <UtensilsCrossed className="w-5 h-5 text-orange-500" />;
      case 'Building2': return <Building2 className="w-5 h-5 text-teal-500" />;
      case 'GraduationCap': return <GraduationCap className="w-5 h-5 text-rose-500" />;
      case 'Briefcase': return <Briefcase className="w-5 h-5 text-indigo-600" />;
      default: return <Building className="w-5 h-5 text-indigo-500" />;
    }
  };

  const handleApplyPreset = (presetKey: IndustryPreset) => {
    const { nextData, nextConfig } = switchIndustryDemoData(data, presetKey);
    saveAppConfig(nextConfig);
    onUpdateAppData(nextData);
    const pkg = ALL_INDUSTRY_DEMO_PACKAGES[presetKey];
    setToastMessage(
      isHindi
        ? `✅ "${pkg?.titleHi || presetKey}" डेमो डेटा और F12 सेटिंग्स सफलतापूर्वक लोड हो गईं!`
        : `✅ Loaded complete demo data & F12 profile for "${pkg?.titleEn || presetKey}"!`
    );
    if (onConfigSaved) onConfigSaved();
    setTimeout(() => {
      setToastMessage(null);
      onClose();
    }, 1200);
  };

  const handleClearDemo = () => {
    const cleaned = clearDemoData(data);
    onUpdateAppData(cleaned);
    setToastMessage(
      isHindi
        ? '🧹 सभी डेमो रिकॉर्ड (isDemoData: true) सफलतापूर्वक हटा दिए गए हैं।'
        : '🧹 All demo records successfully cleared while preserving your live workspace.'
    );
    setTimeout(() => {
      setToastMessage(null);
      onClose();
    }, 1200);
  };

  const presetsList = Object.values(ALL_INDUSTRY_DEMO_PACKAGES).filter(
    (p) => p.preset !== ('GENERAL_RETAIL_DUPE' as any) && p.preset !== ('CUSTOM' as any)
  );

  return (
    <div className="fixed inset-0 z-[140] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fadeIn">
      <div className="hv-surface border border-[var(--border-subtle)] rounded-3xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto text-[var(--text-primary)]">
        
        {/* Modal Header */}
        <div className="hv-elevated px-6 py-5 border-b border-[var(--border-primary)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-emerald-600 text-white flex items-center justify-center shadow-lg">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-black text-base md:text-lg text-[var(--text-primary)] tracking-tight">
                {isHindi ? '🎯 1-क्लिक ऑल-इंडस्ट्रीज डेमो डेटा एवं प्रोफाइल इंजन' : '🎯 Universal 1-Click All-Industries Demo Data & Profile Engine'}
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {isHindi 
                  ? 'किसी भी व्यापार प्रोफाइल को चुनें: ऐप F12 सेटिंग्स और सटीक इंडियन GST डेमो डेटा तुरंत लोड कर देगा।' 
                  : 'Instantly configure F12 settings and load accounting-accurate Indian GST demo data for any trade.'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hv-surface border border-[var(--border-primary)] hover:bg-[var(--hover-surface)] rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toast Notification */}
        {toastMessage && (
          <div className="bg-emerald-600 text-white hv-keep-white px-6 py-3 text-xs font-bold flex items-center gap-2 animate-fadeIn shrink-0 shadow-md">
            <CheckCircle2 className="w-4 h-4" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Safety Reset Bar */}
        <div className="bg-[var(--bg-elevated)] px-6 py-3 border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-2 text-[var(--text-muted)]">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>
              {isHindi
                ? 'सुरक्षित डेमो इंजन: केवल (isDemoData: true) रिकॉर्ड प्रभावित होते हैं; आपका लाइव डेटा सुरक्षित रहता है।'
                : 'Demo Safety Guardrail: Only tagged demo entities are affected. Your live client records are never touched.'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleClearDemo}
            className="px-3.5 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1.5 cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isHindi ? '🧹 सभी डेमो डेटा साफ़ करें' : '🧹 Clear Demo Data Only'}</span>
          </button>
        </div>

        {/* Industry Cards Grid */}
        <div className="p-6 overflow-y-auto flex-1 grid grid-cols-1 md:grid-cols-2 gap-4">
          {presetsList.map((pkg) => {
            const isSelected = selectedPreset === pkg.preset;
            return (
              <div
                key={pkg.preset}
                onClick={() => setSelectedPreset(pkg.preset)}
                className={`hv-surface border rounded-2xl p-4 flex flex-col justify-between gap-3 cursor-pointer transition duration-150 relative overflow-hidden ${
                  isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-500/30 shadow-lg bg-indigo-500/5'
                    : 'border-[var(--border-primary)] hover:border-[var(--border-subtle)] hover:shadow-md'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl hv-surface border border-[var(--border-subtle)] flex items-center justify-center shrink-0 shadow-sm">
                      {getPresetIcon(pkg.iconName)}
                    </div>
                    <div>
                      <h4 className="font-black text-sm text-[var(--text-primary)] leading-snug">
                        {isHindi ? pkg.titleHi : pkg.titleEn}
                      </h4>
                      <span className="text-[10px] font-mono text-indigo-500 font-bold">
                        Preset: {pkg.preset}
                      </span>
                    </div>
                  </div>
                  {isSelected && (
                    <span className="bg-indigo-600 text-white hv-keep-white font-black text-[10px] px-2 py-0.5 rounded-full shrink-0">
                      Active
                    </span>
                  )}
                </div>

                <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                  {isHindi ? pkg.descriptionHi : pkg.descriptionEn}
                </p>

                <div className="pt-2 border-t border-[var(--border-primary)] flex items-center justify-between gap-2">
                  <span className="text-[10px] text-[var(--text-muted)] font-mono">
                    {pkg.preset === 'HOUSING_SOCIETY'
                      ? `${pkg.societyUnits?.length || 0} Demo Flats/Units • ${pkg.societyBills?.length || 0} Bills`
                      : `${pkg.items.length} Demo Items • ${pkg.purchaseInvoices.length + pkg.invoices.length} Vouchers`}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleApplyPreset(pkg.preset);
                    }}
                    className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer transition shadow-sm ${
                      isSelected
                        ? 'bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white'
                        : 'bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isHindi ? 'लोड करें' : 'Load Demo Data'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Modal Footer */}
        <div className="hv-elevated px-6 py-4 border-t border-[var(--border-primary)] flex items-center justify-between shrink-0">
          <span className="text-xs text-[var(--text-muted)]">
            {isHindi ? 'प्रत्येक प्रसेट में पूर्ण स्टॉक, पार्टी और जीएसटी बिल शामिल हैं।' : 'Each preset populates complete stock items, parties, and GST bills.'}
          </span>
          <button
            type="button"
            onClick={() => handleApplyPreset(selectedPreset)}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 text-white hv-keep-white font-bold text-xs shadow-lg cursor-pointer flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isHindi ? 'चयनित डेमो लोड करें' : 'Load Selected Industry Demo'}</span>
          </button>
        </div>

      </div>
    </div>
  );
};
