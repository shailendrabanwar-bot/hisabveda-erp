import React, { useEffect, useState } from 'react';
import { 
  Sliders, 
  X, 
  Save, 
  CheckCircle2, 
  AlertTriangle, 
  FileText, 
  Package, 
  Printer, 
  Keyboard, 
  RotateCcw, 
  Volume2, 
  VolumeX, 
  Scale, 
  ShieldCheck, 
  Sparkles,
  QrCode,
  Coins,
  Building,
  Calculator,
  Landmark,
  Lock,
  MessageCircle,
  Barcode,
  Calendar,
  Receipt,
  ToggleRight,
  ScanBarcode,
  ShoppingBag,
  Users,
  PiggyBank,
  FileCheck2,
  Layers,
  Mail,
  Loader2,
  Factory,
  History
} from 'lucide-react';
import {
  AppConfiguration,
  DEFAULT_APP_CONFIG,
  ErpFeaturePreset,
  INDUSTRY_PROFILE_OPTIONS,
  IndustryPreset,
  applyErpFeaturePreset,
  applyIndustryPreset,
  loadAppConfig,
  saveAppConfig,
  playAudioBeep
} from '../../utils/appConfig';
import {
  EMAILJS_ADMIN_TO_EMAIL,
  EMAILJS_SERVICE_ID,
  EMAILJS_TEMPLATE_ID,
  sendTestEmailJsAlert
} from '../../utils/emailjsAlerts';
import {
  PayrollShortcutAction,
  SmartControlCenterModal,
  SmartControlCenterSettings,
  SmartControlTabId,
} from '../Common/SmartControlCenterModal';

export type ConfigureSection = 'features' | 'general' | 'voucher' | 'inventory' | 'gst' | 'tds' | 'special' | 'reports';

interface ConfigureSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isHindi: boolean;
  initialSection?: ConfigureSection;
  onConfigSaved?: (config: AppConfiguration) => void;
  allowAllIndustryPresets?: boolean;
  onUpgradePlan?: () => void;
  onOpenSwitchDemoModal?: () => void;
  isSuperAdmin?: boolean;
  companyIndustryPreset?: IndustryPreset | string;
  companyIndustryType?: IndustryPreset | string;
  barcodePosEnabled?: boolean;
  onToggleBarcodePos?: (nextEnabled?: boolean) => void;
  onOpenAuditTrailViewer?: () => void;
  onLaunchPayrollShortcut?: (action: PayrollShortcutAction, settings: SmartControlCenterSettings) => void;
}

export const ConfigureSettingsModal: React.FC<ConfigureSettingsModalProps> = ({
  isOpen,
  onClose,
  isHindi,
  initialSection,
  onConfigSaved,
  allowAllIndustryPresets = true,
  onUpgradePlan,
  onOpenSwitchDemoModal,
  isSuperAdmin = false,
  companyIndustryPreset,
  companyIndustryType,
  barcodePosEnabled,
  onToggleBarcodePos,
  onOpenAuditTrailViewer,
  onLaunchPayrollShortcut,
}) => {
  const [config, setConfig] = useState<AppConfiguration>(() => loadAppConfig());
  const [activeSection, setActiveSection] = useState<ConfigureSection>(initialSection || 'features');
  const [showLegacyAdvanced, setShowLegacyAdvanced] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [presetUpgradeMsg, setPresetUpgradeMsg] = useState<string | null>(null);
  const [isTestingEmailJs, setIsTestingEmailJs] = useState(false);
  const [emailJsTestFeedback, setEmailJsTestFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setConfig(loadAppConfig());
      setShowLegacyAdvanced(false);
      if (initialSection) {
        setActiveSection(initialSection);
      }
    }
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (activeSection === 'inventory' && config.accountingWithoutInventory) {
      setActiveSection('features');
    }
  }, [activeSection, config.accountingWithoutInventory]);

  if (!isOpen) return null;

  const mapSectionToSmartTab = (section?: ConfigureSection): SmartControlTabId => {
    if (section === 'general' || section === 'tds') return 'accounting';
    if (section === 'reports') return 'reports';
    return 'billing';
  };

  if (!showLegacyAdvanced) {
    return (
      <SmartControlCenterModal
        isOpen={isOpen}
        onClose={onClose}
        isHindi={isHindi}
        initialTab={mapSectionToSmartTab(initialSection)}
        barcodePosEnabled={barcodePosEnabled}
        onToggleBarcodePos={onToggleBarcodePos}
        onLaunchPayrollShortcut={onLaunchPayrollShortcut}
        onOpenLegacyAdvanced={() => setShowLegacyAdvanced(true)}
      />
    );
  }

  const isSocietyActive =
    companyIndustryType === 'HOUSING_SOCIETY' ||
    companyIndustryPreset === 'HOUSING_SOCIETY' ||
    config.industryPreset === 'HOUSING_SOCIETY' ||
    Boolean(config.enableHousingSociety);

  const handleToggle = (key: keyof AppConfiguration) => {
    setConfig(prev => {
      const nextVal = !prev[key];
      if (prev.soundEffects) {
        playAudioBeep('click');
      }
      if (key === 'enableBatchExpiry') {
        return { ...prev, enableBatchExpiry: nextVal, maintainBatches: nextVal };
      }
      if (key === 'maintainBatches') {
        return { ...prev, maintainBatches: nextVal, enableBatchExpiry: nextVal };
      }
      if (key === 'enableRetailBarcodePos' || key === 'enableBarcodePos') {
        return { ...prev, enableRetailBarcodePos: nextVal, enableBarcodePos: nextVal };
      }
      if (key === 'enablePayrollAttendance' || key === 'enablePayroll') {
        return { ...prev, enablePayrollAttendance: nextVal, enablePayroll: nextVal };
      }
      if (key === 'enableBudgetingCostCenters' || key === 'enableBudgeting') {
        return { ...prev, enableBudgetingCostCenters: nextVal, enableBudgeting: nextVal };
      }
      if (key === 'enableHousingSociety') {
        return { ...prev, enableHousingSociety: nextVal, societyModuleManualOverride: true };
      }
      return { ...prev, [key]: nextVal };
    });
  };

  const handleApplyPreset = (preset: ErpFeaturePreset) => {
    setConfig(prev => {
      const next = applyErpFeaturePreset(prev, preset);
      if (prev.soundEffects) playAudioBeep('click');
      return next;
    });
  };

  const handleUpdate = <K extends keyof AppConfiguration>(key: K, value: AppConfiguration[K]) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    saveAppConfig(config);
    if (config.soundEffects) {
      playAudioBeep('success');
    }
    setSavedToast(true);
    if (onConfigSaved) onConfigSaved(config);
    setTimeout(() => {
      setSavedToast(false);
      onClose();
    }, 900);
  };

  const handleReset = () => {
    setConfig(DEFAULT_APP_CONFIG);
    saveAppConfig(DEFAULT_APP_CONFIG);
    if (DEFAULT_APP_CONFIG.soundEffects) {
      playAudioBeep('warning');
    }
    setSavedToast(true);
    if (onConfigSaved) onConfigSaved(DEFAULT_APP_CONFIG);
    setTimeout(() => setSavedToast(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto text-slate-900 dark:text-slate-100">
        
        {/* Header */}
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60 rounded-xl shrink-0">
              <Sliders className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-black text-sm md:text-base text-slate-900 dark:text-white tracking-tight truncate">
                  {isHindi ? '⚙️ F12: मास्टर कॉन्फ़िगरेशन एवं वरीयता केंद्र' : '⚙️ F12: Master Configuration & Advanced Preferences'}
                </h3>
                <span className="text-[10px] font-mono bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60 px-1.5 py-0.5 rounded font-bold shrink-0">
                  F12 Quick Key
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isHindi 
                  ? 'अकाउंटिंग, बिलिंग, इन्वेंट्री, वाउचर और वित्तीय रिपोर्ट की सभी असाधारण सेटिंग्स' 
                  : 'Enterprise control over Accounting rules, Fast-track Vouchers, Inventory, Tax, and Reporting'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowLegacyAdvanced(false)}
              className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/60 text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition cursor-pointer"
            >
              {isHindi ? '← स्मार्ट कंट्रोल सेंटर' : '← Smart Control Center'}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Saved Toast Notification */}
        {savedToast && (
          <div className="bg-emerald-600 text-white hv-keep-white px-4 py-2 text-xs font-bold flex items-center gap-2 animate-fadeIn shrink-0">
            <CheckCircle2 className="w-4 h-4" />
            <span>{isHindi ? '✓ कॉन्फ़िगरेशन सेटिंग्स सफलतापूर्वक सुरक्षित कर ली गई हैं!' : '✓ Master Configuration Settings Successfully Saved!'}</span>
          </div>
        )}

        {/* Section Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 py-2 shrink-0 text-xs">
          <button
            type="button"
            onClick={() => setActiveSection('features')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
              activeSection === 'features' 
                ? 'bg-cyan-600 text-white hv-keep-white shadow' 
                : 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-700/60'
            }`}
          >
            <ToggleRight className="w-3.5 h-3.5" />
            <span>{isHindi ? '0. फीचर्स ऑन/ऑफ (Modules)' : '0. Features & Modules'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('general')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
              activeSection === 'general' 
                ? 'bg-indigo-600 text-white hv-keep-white shadow' 
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>{isHindi ? '1. सामान्य अकाउंटिंग' : '1. General'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('voucher')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
              activeSection === 'voucher' 
                ? 'bg-indigo-600 text-white hv-keep-white shadow' 
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>{isHindi ? '2. फास्ट वाउचर' : '2. Fast Voucher'}</span>
          </button>

          {!config.accountingWithoutInventory && (
            <button
              type="button"
              onClick={() => setActiveSection('inventory')}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
                activeSection === 'inventory' 
                  ? 'bg-indigo-600 text-white hv-keep-white shadow' 
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>{isHindi ? '3. इन्वेंट्री व बारकोड' : '3. Inventory & Stock'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveSection('gst')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
              activeSection === 'gst' 
                ? 'bg-indigo-600 text-white hv-keep-white shadow' 
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>
              {config.enableEwayBillEinvoice && !config.accountingWithoutInventory
                ? (isHindi ? '4. इनवॉइस व ई-वे' : '4. Invoicing & e-Way')
                : (isHindi ? '4. इनवॉइस व प्रिंट' : '4. Invoicing & Print')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('tds')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
              activeSection === 'tds' 
                ? 'bg-indigo-600 text-white hv-keep-white shadow' 
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Landmark className="w-3.5 h-3.5 text-amber-500" />
            <span>{isHindi ? '5. टीडीएस एवं वैधानिक टैक्स' : '5. TDS & Statutory'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('special')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
              activeSection === 'special' 
                ? 'bg-indigo-600 text-white hv-keep-white shadow' 
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
            <span>{isHindi ? '6. स्पेशल टूल्स व MCA सुरक्षा' : '6. Special ERP Tools'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('reports')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer ${
              activeSection === 'reports' 
                ? 'bg-indigo-600 text-white hv-keep-white shadow' 
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isHindi ? '7. वित्तीय रिपोर्ट प्रारूप' : '7. Reports Format'}</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 md:p-6 overflow-y-auto space-y-6 flex-1 text-xs">

          {/* SECTION 0: SOFTWARE MODULES & FEATURES ENABLE / DISABLE */}
          {activeSection === 'features' && (
            <div className="space-y-5">
              {/* 1-Click Demo Data Engine Banner inside F12 Features (Super Admin / Seller Exclusive) */}
              {isSuperAdmin && onOpenSwitchDemoModal && (
                <div className="bg-gradient-to-r from-indigo-600/15 via-emerald-600/15 to-cyan-600/15 p-4 rounded-2xl border border-indigo-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md">
                      <Sparkles className="w-5 h-5 text-amber-300" />
                    </div>
                    <div>
                      <h5 className="font-black text-sm text-[var(--text-primary)]">
                        {isHindi ? '🎯 1-क्लिक ऑल-इंडस्ट्रीज डेमो डेटा इंजन' : '🎯 1-Click All-Industries Demo Data Engine'}
                      </h5>
                      <p className="text-xs text-[var(--text-muted)]">
                        {isHindi
                          ? 'किसी भी व्यापार (ज्वेलरी, मेडिकल, गारमेंट्स, मैन्युफैक्चरिंग आदि) का सटीक GST डेटा और F12 सेटिंग्स एक क्लिक में लोड करें।'
                          : 'Instantly load complete Indian GST items, parties, and vouchers for any of the industry profiles.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSwitchDemoModal();
                    }}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-black text-xs shadow-lg cursor-pointer transition shrink-0 flex items-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>{isHindi ? 'डेमो प्रोफाइल चुनें' : 'Open Demo Engine'}</span>
                  </button>
                </div>
              )}

              <div className="border-b border-[var(--border-primary)] pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <ToggleRight className="w-4 h-4 text-cyan-500" />
                    <span>
                      {isHindi
                        ? 'सॉफ्टवेयर मॉड्यूल और फीचर्स नियंत्रण (Enable / Disable Modules)'
                        : 'Software Modules & Feature Control Center (Enable / Disable)'}
                    </span>
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {isHindi
                      ? 'अपनी आवश्यकता के अनुसार Barcode POS, बिना इन्वेंटरी के अकाउंटिंग (Accounts Only), पेरोल, बजट आदि को ऑन या ऑफ करें।'
                      : 'Tailor the ERP workspace by turning Barcode POS, Accounting Without Inventory (Accounts-Only), Payroll, and other modules ON or OFF.'}
                  </p>
                </div>
                <span className={`px-2.5 py-1 rounded-lg font-bold text-[11px] border shrink-0 ${
                  config.accountingWithoutInventory
                    ? 'hv-pill-amber'
                    : 'hv-pill-emerald'
                }`}>
                  {config.accountingWithoutInventory
                    ? (isHindi ? 'मोड: केवल अकाउंटिंग (No Inventory)' : 'Mode: Accounts Only (No Inventory)')
                    : (isHindi ? 'मोड: पूर्ण ERP (Accounts + Inventory)' : 'Mode: Full ERP (Accounts + Inventory)')}
                </span>
              </div>

              {/* Business Type / Industry Profile Presets */}
              <div className="hv-elevated p-4 rounded-2xl border border-[var(--border-subtle)] space-y-3">
                <div className="flex items-center justify-between">
                  <h5 className="font-bold text-xs text-[var(--text-primary)] flex items-center gap-2">
                    <Building className="w-4 h-4 text-cyan-500" />
                    <span>{isHindi ? 'व्यवसाय प्रकार / इंडस्ट्री प्रोफाइल प्रसेट (Business Type & Industry Profile)' : 'Business Type & Industry Profile Presets'}</span>
                  </h5>
                  <span className="text-[10px] font-mono hv-pill-cyan border px-2 py-0.5 rounded font-bold">
                    {config.industryPreset || 'GENERAL_RETAIL'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isHindi
                    ? 'सही इंडस्ट्री प्रसेट चुनने से आपके व्यवसाय की जरूरत के अनुसार सभी मॉड्यूल, इन्वेंट्री फील्ड्स और बिलिंग मोड स्वतः सेट हो जाते हैं।'
                    : 'Selecting an industry profile automatically configures relevant inventory fields, item tracking, and POS modes tailored to your exact business.'}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
                  {[
                    ...INDUSTRY_PROFILE_OPTIONS.map((opt) => ({
                      id: opt.id,
                      labelEn: opt.labelEn,
                      labelHi: opt.labelHi,
                    })),
                    { id: 'CUSTOM', labelEn: 'Custom (Manual)', labelHi: 'कस्टम (मैनुअल नियंत्रण)' },
                  ].map((p) => {
                    const isSelected = (config.industryPreset || 'GENERAL_RETAIL') === p.id;
                    const isLockedOnStarter =
                      !allowAllIndustryPresets &&
                      p.id !== 'GENERAL_RETAIL' &&
                      p.id !== 'CUSTOM';
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          if (isLockedOnStarter) {
                            setPresetUpgradeMsg(
                              isHindi
                                ? `"${p.labelHi}" और सभी 7 इंडस्ट्री प्रसेट अनलॉक करने के लिए Business Pro प्लान में अपग्रेड करें।`
                                : `"${p.labelEn}" requires Business Pro Edition (unlocks all 7 industry presets & AI Scanner).`
                            );
                            return;
                          }
                          setPresetUpgradeMsg(null);
                          const nextCfg = applyIndustryPreset(config, p.id as IndustryPreset);
                          setConfig(nextCfg);
                          if (config.soundEffects) playAudioBeep('click');
                        }}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between ${
                          isSelected
                            ? 'bg-cyan-600 text-white hv-keep-white border-cyan-500 shadow-md font-bold'
                            : isLockedOnStarter
                              ? 'hv-surface border-amber-500/35 text-[var(--text-muted)] font-semibold opacity-85'
                              : 'hv-surface border-[var(--border-primary)] hover:border-cyan-500/40 text-[var(--text-secondary)] font-semibold'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1.5">
                          {p.id === 'MANUFACTURING_PRODUCTION' && <Factory className="w-3.5 h-3.5 shrink-0 text-amber-400" />}
                          {isHindi ? p.labelHi : p.labelEn}
                        </span>
                        {isSelected ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 ml-1" />
                        ) : isLockedOnStarter ? (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 shrink-0 ml-1">
                            PRO
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                {presetUpgradeMsg && (
                  <div className="hv-pill-amber border rounded-xl p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{presetUpgradeMsg}</span>
                    {onUpgradePlan && (
                      <button
                        type="button"
                        onClick={onUpgradePlan}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] cursor-pointer"
                      >
                        {isHindi ? 'Business Pro में अपग्रेड करें' : 'Upgrade to Business Pro'}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Granular Feature Toggles Grouped Under 4 Categories */}
              <div className="space-y-4 pt-2">
                <h5 className="font-bold text-xs text-[var(--text-primary)] uppercase tracking-wider border-b border-[var(--border-primary)] pb-1.5 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{isHindi ? 'विस्तृत ग्रैनुलर फीचर्स नियंत्रण (Granular Feature Toggles)' : 'Granular Feature & Module Toggles'}</span>
                </h5>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Category 1: Inventory & Item Fields */}
                  <div className="hv-elevated p-4 rounded-2xl border border-[var(--border-primary)] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h6 className="font-bold text-xs text-indigo-500 flex items-center gap-1.5">
                        <Package className="w-4 h-4" />
                        <span>{isHindi ? '1. इन्वेंट्री और आइटम फील्ड्स' : '1. Inventory & Item Fields'}</span>
                      </h6>
                      {config.accountingWithoutInventory && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded hv-pill-amber border">
                          {isHindi ? 'अकाउंट्स-ओनली (छुपा है)' : 'Accounts-Only (Hidden)'}
                        </span>
                      )}
                    </div>
                    <div className={`space-y-2.5 text-[11px] ${config.accountingWithoutInventory ? 'opacity-60' : ''}`}>
                      {[
                        { key: 'enableBatchExpiry', labelEn: 'Batch No. & Mfg/Expiry Tracking (FEFO)', labelHi: 'बैच नंबर व निर्माण/एक्सपायरी डेट (FEFO)' },
                        { key: 'enableManufacturing', labelEn: 'Manufacturing & Bill of Materials (BOM)', labelHi: 'मैन्युफैक्चरिंग एवं बिल ऑफ मटेरियल्स (BOM)' },
                        { key: 'enableSerialImei', labelEn: 'Serial Number / IMEI Tracking', labelHi: 'सीरियल नंबर / IMEI ट्रैकिंग' },
                        { key: 'enableSizeColorVariants', labelEn: 'Size & Color Variants / Attributes', labelHi: 'साइज व कलर वेरिएंट / एट्रीब्यूट' },
                        { key: 'enableJewelleryFields', labelEn: 'Jewellery Weight & Purity Fields (Gross/Net Wt, HUID, Making)', labelHi: 'ज्वेलरी वजन व शुद्धता (Gross/Net Wt, HUID, मेकिंग)' },
                        { key: 'enableMrpAndWholesale', labelEn: 'MRP & Wholesale Price Tiers', labelHi: 'MRP व थोक मूल्य टियर' },
                        { key: 'enableMultiGodown', labelEn: 'Multi-Godown / Warehouse Rack Racks', labelHi: 'मल्टी-गोडाउन / गोदाम और रैक स्थान' },
                        { key: 'enableBarcodePrinting', labelEn: 'Barcode & Sticker Printing Module', labelHi: 'बारकोड व स्टिकर प्रिंटिंग मॉड्यूल' },
                      ].map((item) => {
                        const val = Boolean((config as any)[item.key]);
                        return (
                          <div key={item.key} className="flex items-center justify-between p-2 rounded-xl hv-surface border border-[var(--border-subtle)]">
                            <span className="font-semibold text-[var(--text-primary)]">{isHindi ? item.labelHi : item.labelEn}</span>
                            <button
                              type="button"
                              onClick={() => handleToggle(item.key as any)}
                              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                                val ? 'bg-indigo-600' : 'hv-progress-track'
                              }`}
                            >
                              <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                val ? 'translate-x-4' : 'translate-x-0'
                              }`} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category 2: Billing, Purchases & POS Modes */}
                  <div className="hv-elevated p-4 rounded-2xl border border-[var(--border-primary)] space-y-3">
                    <h6 className="font-bold text-xs text-cyan-500 flex items-center gap-1.5">
                      <ScanBarcode className="w-4 h-4" />
                      <span>{isHindi ? '2. बिलिंग, खरीद और POS मोड' : '2. Billing, Purchases & POS Modes'}</span>
                    </h6>
                    <div className="space-y-2.5 text-[11px]">
                      {[
                        { key: 'enableRetailBarcodePos', labelEn: 'Retail Barcode Counter POS', labelHi: 'रिटेल बारकोड काउंटर POS' },
                        { key: 'enableRestaurantKotPos', labelEn: 'Restaurant & Cafe KOT POS', labelHi: 'रेस्तरां और कैफे KOT POS' },
                        { key: 'enableHotelRoomBooking', labelEn: 'Hotel Room Booking & Check-In', labelHi: 'होटल रूम बुकिंग व चेक-इन' },
                        { key: 'enableDoctorPatientFields', labelEn: 'Doctor / Patient Prescription Fields', labelHi: 'डॉक्टर / मरीज प्रिस्क्रिप्शन फील्ड्स' },
                        { key: 'enableTransporterVehicleDetails', labelEn: 'Transporter & Vehicle Details (e-Way)', labelHi: 'ट्रांसपोर्टर व वाहन विवरण (ई-वे बिल)' },
                        { key: 'enablePurchases', labelEn: 'Purchases & Supplier Bills Module', labelHi: 'खरीद और सप्लायर बिल मॉड्यूल' },
                        { key: 'enableBankReconciliation', labelEn: 'Bank Reconciliation & Auto-Match', labelHi: 'बैंक समाधान एवं मिलान मॉड्यूल' },
                      ].map((item) => {
                        const val = Boolean((config as any)[item.key]);
                        return (
                          <div key={item.key} className="flex items-center justify-between p-2 rounded-xl hv-surface border border-[var(--border-subtle)]">
                            <span className="font-semibold text-[var(--text-primary)]">{isHindi ? item.labelHi : item.labelEn}</span>
                            <button
                              type="button"
                              onClick={() => handleToggle(item.key as any)}
                              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                                val ? 'bg-cyan-600' : 'hv-progress-track'
                              }`}
                            >
                              <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                val ? 'translate-x-4' : 'translate-x-0'
                              }`} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category 3: Tax & Accounting */}
                  <div className="hv-elevated p-4 rounded-2xl border border-[var(--border-primary)] space-y-3">
                    <h6 className="font-bold text-xs text-emerald-500 flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4" />
                      <span>{isHindi ? '3. टैक्स और अकाउंटिंग' : '3. Tax & Accounting'}</span>
                    </h6>
                    <div className="space-y-2.5 text-[11px]">
                      {[
                        { key: 'enableTaxCompliance', labelEn: 'Tax & GST Returns Module (Sidebar)', labelHi: 'टैक्स व GST रिटर्न मॉड्यूल (साइडबार)' },
                        { key: 'enableGstCompliance', labelEn: 'GST Compliance (GSTR-1 / 3B / 9)', labelHi: 'GST अनुपालन (GSTR-1 / 3B / 9)' },
                        { key: 'enableEwayBillEinvoice', labelEn: 'E-Way Bill & E-Invoice Integration', labelHi: 'ई-वे बिल और ई-इनवॉइस एकीकरण' },
                        { key: 'enableTdsTcsAutomation', labelEn: 'TDS & TCS Tax Automation', labelHi: 'TDS और TCS टैक्स ऑटोमेशन' },
                        { key: 'enableBudgetingCostCenters', labelEn: 'Budgeting & Cost Centers', labelHi: 'बजट व कॉस्ट सेंटर' },
                        { key: 'enableRecurringInvoices', labelEn: 'Recurring Invoices / Subscription', labelHi: 'बार-बार आने वाले इनवॉइस / सब्सक्रिप्शन' },
                      ].map((item) => {
                        const val = Boolean((config as any)[item.key]);
                        return (
                          <div key={item.key} className="flex items-center justify-between p-2 rounded-xl hv-surface border border-[var(--border-subtle)]">
                            <span className="font-semibold text-[var(--text-primary)]">{isHindi ? item.labelHi : item.labelEn}</span>
                            <button
                              type="button"
                              onClick={() => handleToggle(item.key as any)}
                              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                                val ? 'bg-emerald-600' : 'hv-progress-track'
                              }`}
                            >
                              <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                val ? 'translate-x-4' : 'translate-x-0'
                              }`} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category 4: HR, Society & Extra Modules */}
                  <div className="hv-elevated p-4 rounded-2xl border border-[var(--border-primary)] space-y-3">
                    <h6 className="font-bold text-xs text-purple-500 flex items-center gap-1.5">
                      <Users className="w-4 h-4" />
                      <span>{isHindi ? '4. HR, सोसायटी और एआई मॉड्यूल' : '4. HR, Portal, Society & AI Modules'}</span>
                    </h6>
                    <div className="space-y-2.5 text-[11px]">
                      {[
                        { key: 'enablePayrollAttendance', labelEn: 'Payroll, Salary Slips & Attendance', labelHi: 'पेरोल, वेतन पर्ची और अटेंडेंस' },
                        { key: 'enableHousingSociety', labelEn: 'Society Management (RWA Flats & Maintenance)', labelHi: 'सोसायटी प्रबंधन (RWA फ्लैट्स व मेंटेनेंस)' },
                        { key: 'enableAuditLog', labelEn: 'Audit Log & MCA History', labelHi: 'ऑडिट लॉग व MCA इतिहास' },
                        { key: 'enableCustomerPortalModule', labelEn: 'Customer Portal & Ledger Link', labelHi: 'कस्टमर पोर्टल और लेजर लिंक' },
                        { key: 'enableAiComplianceCopilotModule', labelEn: 'AI Compliance Copilot & Tax Advisor', labelHi: 'एआई कम्प्लायंस कोपायलट व टैक्स एडवाइजर' },
                      ].map((item) => {
                        const val = Boolean((config as any)[item.key]);
                        return (
                          <div key={item.key} className="flex items-center justify-between p-2 rounded-xl hv-surface border border-[var(--border-subtle)]">
                            <span className="font-semibold text-[var(--text-primary)]">{isHindi ? item.labelHi : item.labelEn}</span>
                            <button
                              type="button"
                              onClick={() => handleToggle(item.key as any)}
                              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                                val ? 'bg-purple-600' : 'hv-progress-track'
                              }`}
                            >
                              <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                val ? 'translate-x-4' : 'translate-x-0'
                              }`} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
                {isSocietyActive && (
                  <div className="hv-pill-cyan border rounded-xl p-3 text-[11px] flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {isHindi
                        ? '🏢 सोसायटी प्रबंधन (RWA) सक्रिय है: कमर्शियल स्टॉक और ई-वे बिल विकल्प स्वतः छुपे रहेंगे।'
                        : '🏢 Society Management (RWA) Active: Commercial Inventory & e-Way Bill clutter is hidden automatically.'}
                    </span>
                  </div>
                )}
              </div>

              {/* Primary Mode Switch: Accounting Without Inventory */}
              <div className={`p-4 rounded-xl border flex items-start justify-between gap-4 transition ${
                config.accountingWithoutInventory
                  ? 'hv-pill-amber'
                  : 'hv-elevated border-[var(--border-primary)] hover:border-[var(--border-subtle)]'
              }`}>
                <div className="space-y-1">
                  <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-2 flex-wrap">
                    <Calculator className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>
                      {isHindi
                        ? 'बिना इन्वेंटरी के अकाउंटिंग मोड (Accounting Without Inventory / Accounts Only)'
                        : 'Accounting Without Inventory (Accounts-Only Mode)'}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold border ${
                      config.accountingWithoutInventory ? 'bg-amber-500 text-slate-950 border-amber-600' : 'hv-pill-slate'
                    }`}>
                      {config.accountingWithoutInventory ? 'ENABLED' : 'DISABLED'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi
                      ? 'चालू करने पर इन्वेंटरी स्टॉक और बारकोड POS मेनू छुप जाएंगे, तथा इनवॉइस/परचेज में सीधे सेवा या विवरण (Particulars) दर्ज होंगे — बिना स्टॉक कटौती के।'
                      : 'When enabled, hides Inventory & Barcode POS menus and switches Sales/Purchase entry to direct particulars/service descriptions without stock movement.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggle('accountingWithoutInventory')}
                  aria-label="Toggle Accounting Without Inventory"
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    config.accountingWithoutInventory ? 'bg-amber-500' : 'hv-progress-track'
                  }`}
                >
                  <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    config.accountingWithoutInventory ? 'translate-x-5' : 'translate-x-0'
                  }`} />
                </button>
              </div>

              <div className="hv-pill-indigo border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-[11px]">
                  {isHindi
                    ? '💡 टिप: बदलाव तुरंत लागू करने के लिए नीचे "सेटिंग्स सुरक्षित करें (Save F12)" पर क्लिक करें।'
                    : '💡 Tip: Click "Save Configuration (F12)" below to immediately update the sidebar, billing forms, and shortcuts.'}
                </span>
                <button
                  type="button"
                  onClick={handleSave}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[11px] transition shrink-0 cursor-pointer"
                >
                  {isHindi ? '✓ अभी लागू करें (Apply Live)' : '✓ Apply Live Now'}
                </button>
              </div>
            </div>
          )}
          
          {/* SECTION 1: GENERAL ACCOUNTING */}
          {activeSection === 'general' && (
            <div className="space-y-4">
              <div className="border-b border-[var(--border-primary)] pb-2">
                <h4 className="font-bold text-sm text-[var(--text-primary)]">
                  {isHindi ? 'खाता बही एवं अकाउंटिंग नियंत्रण नियम' : 'General Accounting & Ledger Governance Rules'}
                </h4>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isHindi ? 'व्यापार के वित्तीय नियमों और चेतावनियों को अपनी आवश्यकतानुसार नियंत्रित करें।' : 'Configure warning triggers, round-off automation and party credit tracking.'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* 1. Negative Cash Warning */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{isHindi ? 'नेगेटिव कैश बैलेंस चेतावनी (Negative Cash Warning)' : 'Warn on Negative Cash Balance'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'रोकड़ (Cash) शून्य से नीचे जाने पर वाउचर बनाते समय तुरंत चेतावनी दें।' 
                        : 'Alert immediately if cash balance falls below zero during payment or invoice.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('negativeCashWarning')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.negativeCashWarning ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.negativeCashWarning ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 2. Negative Stock Policy (Allow / Warn / Block) */}
                {!config.accountingWithoutInventory && (
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>{isHindi ? 'नेगेटिव स्टॉक नियंत्रण (Allow / Warn / Block)' : 'Negative Stock Policy on Billing'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'स्टॉक कम होने पर अनुमति दें, चेतावनी दिखाएं या बिल पूरी तरह रोकें (Allow / Warn / Block)।' 
                        : 'Allow out-of-stock billing, prompt warning, or strictly block Sales & POS checkout.'}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-1 hv-surface p-1 rounded-xl border border-[var(--border-subtle)] shrink-0">
                    {(
                      [
                        { id: 'ALLOW', label: isHindi ? 'अनुमति' : 'Allow' },
                        { id: 'WARN', label: isHindi ? 'चेतावनी' : 'Warn' },
                        { id: 'BLOCK', label: isHindi ? 'रोकें' : 'Block' },
                      ] as const
                    ).map((opt) => {
                      const activeMode = config.negativeStockMode || (config.negativeStockWarning ? 'WARN' : 'ALLOW');
                      const isSel = activeMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              negativeStockMode: opt.id,
                              negativeStockWarning: opt.id !== 'ALLOW',
                            }))
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                            isSel
                              ? opt.id === 'BLOCK'
                                ? 'bg-rose-600 text-white hv-keep-white'
                                : opt.id === 'WARN'
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-emerald-600 text-white hv-keep-white'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                )}

                {/* 3. Auto Round Off */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Coins className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span>{isHindi ? 'स्वचालित राउंड ऑफ (Auto Round-Off to ₹1)' : 'Auto Round-Off Invoices'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'बिल की कुल राशि को स्वतः निकटतम रुपये में राउंड ऑफ करें (उदा. ₹524.40 ➔ ₹524.00)।' 
                        : 'Automatically round grand total to nearest integer rupee with Round Off ledger.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('autoRoundOff')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.autoRoundOff ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.autoRoundOff ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 4. Bill-by-Bill Tracking */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>{isHindi ? 'बिल-वाइज़ संदर्भ ट्रैकिंग (Bill-by-Bill Details)' : 'Maintain Bill-by-Bill Details'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'पेमेंट और रसीद वाउचर में इनवॉइस नंबर के अनुसार बकाया मिलान सक्षम करें।' 
                        : 'Track party debits and credits against specific invoice reference numbers.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('billByBillTracking')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.billByBillTracking ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.billByBillTracking ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 5. Customer Credit Limit Check */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-cyan-500 shrink-0" />
                      <span>{isHindi ? 'पार्टी क्रेडिट सीमा चेतावनी (Credit Limit Enforcement)' : 'Credit Limit Check on Customer Billing'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'यदि किसी ग्राहक का बकाया बिल उसकी क्रेडिट लिमिट से अधिक हो जाए तो चेतावनी दें।' 
                        : 'Prompt a high-priority warning when customer outstanding balance exceeds authorized credit limit.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <input
                      type="number"
                      value={config.creditLimitAmount}
                      onChange={(e) => handleUpdate('creditLimitAmount', Number(e.target.value) || 0)}
                      className="w-28 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-right font-mono text-xs font-bold"
                      placeholder="₹500000"
                    />
                    <button
                      type="button"
                      onClick={() => handleToggle('showCreditLimitWarning')}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        config.showCreditLimitWarning ? 'bg-emerald-600' : 'hv-progress-track'
                      }`}
                    >
                      <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        config.showCreditLimitWarning ? 'translate-x-5' : 'translate-x-0'
                      }`} />
                    </button>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* SECTION 2: FAST VOUCHER ENTRY */}
          {activeSection === 'voucher' && (
            <div className="space-y-4">
              <div className="border-b border-[var(--border-primary)] pb-2">
                <h4 className="font-bold text-sm text-[var(--text-primary)]">
                  {isHindi ? 'तीव्र डेटा प्रविष्टि एवं कीबोर्ड शॉर्टकट वरीयताएं' : 'Fast Voucher Entry & Keyboard Velocity Preferences'}
                </h4>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isHindi ? 'अकाउंटेंट के लिए बिना माउस छुए तेज गति से इनवॉइस और वाउचर दर्ज करने की सुविधा।' : 'Optimized for high-speed accountant keystrokes and rapid entry workflows.'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* 1. Enter Key as Tab */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Keyboard className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span>{isHindi ? 'Enter की को Tab की तरह इस्तेमाल करें' : 'Press Enter as Tab in Forms'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'फॉर्म में एंटर दबाते ही सीधे अगले इनपुट बॉक्स पर पहुंचें।' 
                        : 'Navigate immediately to next input field on pressing Enter key (rapid keyboard entry).'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('enterToTab')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.enterToTab ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.enterToTab ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 2. Skip Date Field */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{isHindi ? 'तारीख फ़ील्ड छोड़ें (Skip Date - आज की तारीख लें)' : 'Skip Date Field (Auto Today)'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'वाउचर बनाते समय कर्सर सीधे पार्टी या लेजर नाम पर जाएगा, तारीख खुद आज की रहेगी।' 
                        : 'Focus cursor directly on Ledger selection, skipping date for ultra-fast creation.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('quickDateSkip')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.quickDateSkip ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.quickDateSkip ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 3. Audio Beep Feedback */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      {config.soundEffects ? <Volume2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <VolumeX className="w-4 h-4 text-[var(--text-muted)] shrink-0" />}
                      <span>{isHindi ? 'वाउचर सुरक्षित होने पर ऑडियो बीप' : 'Audio Beep Confirmation on Save'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'इनवॉइस या पेमेंट सेव होने पर ध्वनि संकेत (Audio Beep) बजेगा।' 
                        : 'Auditory feedback confirming successful posting and voucher storage.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('soundEffects')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.soundEffects ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.soundEffects ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 4. Auto Print Invoice immediately */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Printer className="w-4 h-4 text-cyan-500 shrink-0" />
                      <span>{isHindi ? 'सेव करते ही तुरंत प्रिंट डायलॉग खोलें' : 'Auto-Open Print Preview After Save'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'बिल सुरक्षित होते ही बिना किसी अतिरिक्त क्लिक के तुरंत प्रिंट विंडो खुल जाएगी।' 
                        : 'Instantly launch thermal or A4 print modal right after invoice is created.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('autoPrintInvoice')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.autoPrintInvoice ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.autoPrintInvoice ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

              </div>
            </div>
          )}

          {/* SECTION 3: INVENTORY & STOCK */}
          {activeSection === 'inventory' && (
            <div className="space-y-4">
              <div className="border-b border-[var(--border-primary)] pb-2">
                <h4 className="font-bold text-sm text-[var(--text-primary)]">
                  {isHindi ? 'इन्वेंट्री, सामग्री लेजर एवं स्टॉक सेटिंग्स' : 'Inventory Management & Item Ledger Preferences'}
                </h4>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isHindi ? 'बैच नंबर, एक्सपायरी, छूट कॉलम एवं मानक मापक इकाइयों का प्रबंधन।' : 'Configure item discount columns, batch/lot tracking and scheme quantities.'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* 1. Item Discount Column */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Coins className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{isHindi ? 'प्रत्येक आइटम पर अलग छूट कॉलम (Item Discount %)' : 'Separate Item Discount % Column'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'इनवॉइस में हर उत्पाद के लिए अलग से डिस्काउंट (%) दर्ज करने का कॉलम दिखाएं।' 
                        : 'Display dedicated Trade Discount percentage column per item row in bills.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('itemDiscountColumn')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.itemDiscountColumn ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.itemDiscountColumn ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 2. Free Scheme Qty */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>{isHindi ? 'वास्तविक बनाम बिल मात्रा (Free Qty Scheme)' : 'Actual vs Billed Quantity (Free Qty)'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'व्यापारिक स्कीम जैसे 10+1 फ्री (BOGO) के लिए दोहरी मात्रा कॉलम सक्षम करें।' 
                        : 'Enable dual quantity columns for dispatch vs billing quantity (Free Samples).'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('maintainFreeQty')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.maintainFreeQty ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.maintainFreeQty ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 3. Batch and Expiry Date Tracking */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span>{isHindi ? 'बैच नंबर व एक्सपायरी तिथि (Batch & Expiry)' : 'Batch No. & Expiry Date Management'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'फार्मा, किराना व खाद्य पदार्थों के लिए बैच नंबर व एक्सपायरी ट्रैकिंग।' 
                        : 'Maintain Batch Numbers and Expiry tracking for pharmaceutical or FMCG trades.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('maintainBatches')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.maintainBatches ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.maintainBatches ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 4. Default Unit */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'डिफ़ॉल्ट मापक इकाई (Default Unit)' : 'Default Item Unit'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'नया स्टॉक जोड़ते समय स्वतः चुनी जाने वाली यूनिट।' : 'Default UOM pre-selected during quick item creation.'}
                    </p>
                  </div>
                  <select
                    value={config.defaultUnit}
                    onChange={(e) => handleUpdate('defaultUnit', e.target.value)}
                    className="hv-input font-bold border border-[var(--border-subtle)] rounded-lg p-2 text-xs"
                  >
                    <option value="PCS">PCS (नग / पीस)</option>
                    <option value="NOS">NOS (संख्या)</option>
                    <option value="BOX">BOX (पेटी / बॉक्स)</option>
                    <option value="PKT">PKT (पैकेट)</option>
                    <option value="GMS">GMS (ग्राम / सोना-चाँदी)</option>
                    <option value="KGS">KGS (किलोग्राम)</option>
                    <option value="MTR">MTR (मीटर)</option>
                    <option value="LTR">LTR (लीटर)</option>
                    <option value="SET">SET (सेट)</option>
                    <option value="PAIR">PAIR (जोड़ी)</option>
                    <option value="SERVICE">SERVICE (सेवा / RWA)</option>
                  </select>
                </div>

                {/* 5. Flexible Item Code / SKU Generation */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] space-y-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                        <Barcode className="w-4 h-4 text-cyan-500 shrink-0" />
                        <span>{isHindi ? 'आइटम कोड / SKU जनरेशन मोड' : 'Item Code / SKU Generation Mode'}</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {isHindi
                          ? 'ऑटो-इंक्रीमेंट (जैसे ITM-1001) या पूरी तरह कस्टम मैन्युअल आइटम कोड चुनें।'
                          : 'Choose Auto-Increment sequential codes (e.g. ITM-1001) or Manual SKU entry when creating items.'}
                      </p>
                    </div>
                    <div className="inline-flex rounded-xl border border-[var(--border-subtle)] p-0.5 hv-surface shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUpdate('itemCodeMode', 'AUTO')}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          (config.itemCodeMode || 'AUTO') === 'AUTO'
                            ? 'bg-cyan-600 text-white hv-keep-white shadow-sm'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {isHindi ? 'ऑटो-इंक्रीमेंट' : 'Auto-Increment'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdate('itemCodeMode', 'MANUAL')}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          config.itemCodeMode === 'MANUAL'
                            ? 'bg-cyan-600 text-white hv-keep-white shadow-sm'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {isHindi ? 'मैन्युअल एंट्री' : 'Manual Mode'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-primary)]">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        {isHindi ? 'कोड प्रीफ़िक्स (Prefix)' : 'Item Code Prefix'}
                      </label>
                      <input
                        type="text"
                        value={config.itemCodePrefix ?? 'ITM-'}
                        onChange={(e) => handleUpdate('itemCodePrefix', e.target.value.toUpperCase())}
                        placeholder="ITM-"
                        disabled={config.itemCodeMode === 'MANUAL'}
                        className="w-full hv-input font-mono font-bold border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        {isHindi ? 'शुरुआती / अगला नंबर' : 'Starting / Next Number'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={config.itemCodeNextNumber ?? 1001}
                        onChange={(e) => handleUpdate('itemCodeNextNumber', Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                        disabled={config.itemCodeMode === 'MANUAL'}
                        className="w-full hv-input font-mono font-bold border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs tabular-nums disabled:opacity-50"
                      />
                    </div>
                    <div className="flex flex-col justify-end">
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                        {isHindi ? 'लाइव प्रीव्यू' : 'Code Preview'}
                      </span>
                      <div className="px-3 py-1.5 rounded-lg hv-pill-cyan border font-mono font-bold text-xs tabular-nums truncate">
                        {config.itemCodeMode === 'MANUAL'
                          ? (isHindi ? 'मैन्युअल SKU दर्ज करें' : 'User enters SKU manually')
                          : `${config.itemCodePrefix || 'ITM-'}${Math.max(1, Math.floor(Number(config.itemCodeNextNumber) || 1001))}`}
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* SECTION 4: INVOICING, PRINT & E-WAY */}
          {activeSection === 'gst' && (
            <div className="space-y-4">
              <div className="border-b border-[var(--border-primary)] pb-2">
                <h4 className="font-bold text-sm text-[var(--text-primary)]">
                  {isHindi ? 'यूनिवर्सल प्रिंट कॉन्फ़िगरेशन, इनवॉइस डिज़ाइन एवं ई-वे बिल' : 'Universal Print Configuration, Invoicing Layout & e-Way Limit'}
                </h4>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isHindi ? 'सभी इनवॉइस, वाउचर, सैलरी स्लिप व रिपोर्ट के लिए कागज़, मार्जिन, फ़ॉन्ट, लोगो, QR कोड व हस्ताक्षर सेट करें।' : 'Configure default paper size, orientation, margins, copy label, logo, QR and signatory for all prints & PDFs.'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* 1. Default Paper Size */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Printer className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>{isHindi ? 'डिफ़ॉल्ट प्रिंट पेपर साइज़ (Paper Size)' : 'Default Print Paper Size'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'A4 फुल शीट, A5 हाफ शीट या थर्मल POS प्रिंटर (80mm/58mm)।' : 'Standard A4 sheet, A5 half page or Thermal POS slip.'}
                    </p>
                  </div>
                  <select
                    value={config.defaultPaperSize}
                    onChange={(e) => handleUpdate('defaultPaperSize', e.target.value as any)}
                    className="hv-input font-bold border border-[var(--border-subtle)] rounded-lg p-2 text-xs"
                  >
                    <option value="A4">A4 Full Sheet (210 × 297 mm)</option>
                    <option value="A5">A5 Half Sheet (148 × 210 mm)</option>
                    <option value="Letter">US Letter (8.5 × 11 in)</option>
                    <option value="Thermal-3inch">Thermal POS (80mm / 3 inch)</option>
                    <option value="Thermal-58mm">Thermal POS (58mm / 2 inch)</option>
                  </select>
                </div>

                {/* 1b. Print Orientation */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'प्रिंट पेज दिशा (Page Orientation)' : 'Default Page Orientation'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'इनवॉइस, वाउचर व रिपोर्ट के लिए Portrait या Landscape चुनें।' : 'Choose Portrait (vertical) or Landscape (horizontal) sheet layout.'}
                    </p>
                  </div>
                  <select
                    value={config.printOrientation}
                    onChange={(e) => handleUpdate('printOrientation', e.target.value as any)}
                    className="hv-input font-bold border border-[var(--border-subtle)] rounded-lg p-2 text-xs"
                  >
                    <option value="portrait">Portrait (सीधा पेज)</option>
                    <option value="landscape">Landscape (चौड़ा पेज)</option>
                  </select>
                </div>

                {/* 1c. Print Margins */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'प्रिंट पेज मार्जिन (Page Margins)' : 'Print Margins'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'प्रिंट व PDF के चारों ओर की खाली जगह नियंत्रित करें।' : 'Control outer whitespace padding on printed sheets & PDFs.'}
                    </p>
                  </div>
                  <select
                    value={config.printMargins}
                    onChange={(e) => handleUpdate('printMargins', e.target.value as any)}
                    className="hv-input font-bold border border-[var(--border-subtle)] rounded-lg p-2 text-xs"
                  >
                    <option value="compact">Compact / Narrow (6mm)</option>
                    <option value="standard">Standard (10mm)</option>
                    <option value="wide">Wide (16mm)</option>
                  </select>
                </div>

                {/* 1d. Print Font Scale & Copy Label */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'प्रिंट फ़ॉन्ट व कॉपी लेबल (Scale & Copy)' : 'Font Scale & Copy Label'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'प्रिंट अक्षर का आकार व Original/Duplicate लेबल सेट करें।' : 'Configure print text density and Original/Duplicate stamp.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <select
                      value={config.printFontScale}
                      onChange={(e) => handleUpdate('printFontScale', e.target.value as any)}
                      className="hv-input font-bold border border-[var(--border-subtle)] rounded-lg p-1.5 text-xs"
                    >
                      <option value="compact">Font: Compact (92%)</option>
                      <option value="standard">Font: Standard (100%)</option>
                      <option value="large">Font: Large (108%)</option>
                    </select>
                    <select
                      value={config.printCopyLabel}
                      onChange={(e) => handleUpdate('printCopyLabel', e.target.value as any)}
                      className="hv-input font-bold border border-[var(--border-subtle)] rounded-lg p-1.5 text-xs"
                    >
                      <option value="ORIGINAL">ORIGINAL FOR RECIPIENT</option>
                      <option value="DUPLICATE">DUPLICATE FOR TRANSPORTER</option>
                      <option value="TRIPLICATE">TRIPLICATE FOR SUPPLIER</option>
                      <option value="OFFICE">OFFICE / AUDIT COPY</option>
                      <option value="NONE">Hide Copy Label</option>
                    </select>
                  </div>
                </div>

                {/* 1e. Show Company Logo on Print */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'प्रिंट पर कंपनी लोगो दिखाएं' : 'Show Company Logo on Prints'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'बिल, वाउचर, सैलरी स्लिप व रिपोर्ट पर कंपनी लोगो छापें।' : 'Include company brand logo across all printed documents and PDFs.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('showCompanyLogoOnPrint')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.showCompanyLogoOnPrint ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.showCompanyLogoOnPrint ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 1f. Show HSN & Terms on Print */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'HSN / GST कॉलम एवं नियम-शर्तें दिखाएं' : 'Show HSN/GST Columns & Terms'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'इनवॉइस में HSN, Tax % और नीचे Terms & Conditions दिखाएं।' : 'Include HSN/SAC, tax breakdown columns and invoice terms block.'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 items-end">
                    <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                      <span>HSN/Tax</span>
                      <input
                        type="checkbox"
                        checked={config.showHsnTaxBreakdown}
                        onChange={() => handleToggle('showHsnTaxBreakdown')}
                        className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                      <span>Terms</span>
                      <input
                        type="checkbox"
                        checked={config.showTermsOnPrint}
                        onChange={() => handleToggle('showTermsOnPrint')}
                        className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
                      />
                    </label>
                  </div>
                </div>

                {/* 2. Bank UPI QR Code on Bill */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <QrCode className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{isHindi ? 'बिल पर बैंक UPI QR कोड छापें' : 'Print Dynamic UPI / Bank QR Code'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'ग्राहक द्वारा मोबाइल से तुरंत स्कैन करके भुगतान करने हेतु बिल पर क्यूआर कोड।' 
                        : 'Print instant scan-and-pay UPI QR code with exact invoice payable amount.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('showBankQrCode')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.showBankQrCode ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.showBankQrCode ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 3. Authorized Signatory Line */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-cyan-500 shrink-0" />
                      <span>{isHindi ? 'अधिकृत हस्ताक्षरकर्ता एवं मुहर' : 'Print Authorized Signatory & Digital Stamp'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'इनवॉइस, वाउचर व रिपोर्ट के अंत में कानूनी हस्ताक्षर बॉक्स दिखाएं।' 
                        : 'Include legal signature endorsement block across all printed reports & bills.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('showAuthorizedSignatory')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.showAuthorizedSignatory ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.showAuthorizedSignatory ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 4. e-Way Bill Threshold */}
                {config.enableEwayBillEinvoice && !config.accountingWithoutInventory && (
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'ई-वे बिल ऑटो-प्रॉम्प्ट सीमा (e-Way Bill Limit)' : 'e-Way Bill Auto Threshold (GST Law)'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'जीएसटी नियम अनुसार इस राशि से अधिक के बिल पर ई-वे बिल बनेगा।' : 'Statutory e-Way generation trigger amount (standard: ₹50,000).'}
                    </p>
                  </div>
                  <input
                    type="number"
                    value={config.ewayBillThreshold}
                    onChange={(e) => handleUpdate('ewayBillThreshold', Number(e.target.value) || 50000)}
                    className="w-28 hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-right font-mono text-xs font-bold"
                  />
                </div>
                )}

              </div>
            </div>
          )}

          {/* SECTION 5: TDS & STATUTORY TAX CONFIGURATION */}
          {activeSection === 'tds' && (
            <div className="space-y-4 animate-fadeIn">
              <div className="border-b border-[var(--border-primary)] pb-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <Landmark className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                      <span>{isHindi ? 'आयकर टीडीएस एवं वैधानिक कर सेटिंग्स (TDS / TCS Compliance)' : 'Income Tax TDS & Statutory Rules (TDS / TCS Compliance)'}</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isHindi 
                        ? 'खरीद, सप्लायर बिलों, ठेकेदारों (194C), पेशेवर फीस (194J), किराए (194I) एवं टीसीएस पर स्वचालित कर कटौती व नियम।' 
                        : 'Configure Tax Deducted at Source (TDS Sections 194C, 194J, 194I, 194H, 194Q) & TCS rules.'}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60 px-2 py-0.5 rounded-lg font-bold">
                    IT Act 1961
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* 1. Enable TDS Module */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Calculator className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{isHindi ? 'टीडीएस (TDS) कटौती एवं वैधानिक बहीखाता सक्रिय करें' : 'Enable TDS Statutory Accounting & Deductions'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'सप्लायर वाउचर व खर्च एंट्री करते समय टीडीएस काटने व टीडीएस लेजर में स्वतः पोस्ट करने की सुविधा।' 
                        : 'Enables automatic TDS deduction during purchase bills and expense voucher postings.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('enableTds')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.enableTds ? 'bg-amber-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.enableTds ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 2. Company TAN Number */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'कंपनी टैन नंबर (TAN Number)' : 'Company TAN Number (10-Digit)'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'आयकर विभाग द्वारा आवंटित टैक्स डिडक्शन अकाउंट नंबर।' : 'Tax Deduction and Collection Account Number (e.g. DELB12345F).'}
                    </p>
                  </div>
                  <input
                    type="text"
                    maxLength={10}
                    value={config.companyTanNumber}
                    onChange={(e) => handleUpdate('companyTanNumber', e.target.value.toUpperCase())}
                    placeholder="DELB12345F"
                    className="w-32 hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-center font-mono text-xs text-amber-500 font-bold uppercase tracking-wider"
                  />
                </div>

                {/* 3. Deductor Type */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'कटौतीकर्ता की श्रेणी (Deductor Type)' : 'Deductor Entity Category'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'धारा 194C अनुसार कंपनी (2%) व व्यक्ति/फर्म (1%) दर।' : 'Statutory classification for 194C rate determination.'}
                    </p>
                  </div>
                  <select
                    value={config.tdsDeductorType}
                    onChange={(e) => handleUpdate('tdsDeductorType', e.target.value as any)}
                    className="hv-input border border-[var(--border-subtle)] rounded-lg px-2 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <option value="Company">🏢 Company / कॉर्पोरेट</option>
                    <option value="Individual_HUF">👤 Individual / HUF</option>
                    <option value="Firm">👥 Partnership Firm</option>
                  </select>
                </div>

                {/* 4. Threshold Limit Auto-Check */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'वार्षिक टीडीएस थ्रेशोल्ड सीमा पार चेतावनी' : 'Statutory Threshold Limits Alert'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? '194C (₹30K एकल/₹1L कुल), 194J (₹30K), 194I किराया (₹2.4L) सीमा पार होने पर स्वतः चेतावनी।' 
                        : 'Alerts when vendor payment exceeds statutory exemption limit.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('autoTdsThresholdWarning')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.autoTdsThresholdWarning ? 'bg-amber-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.autoTdsThresholdWarning ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 5. Section 206AA - 20% TDS if No PAN */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'पैन (PAN) न होने पर 20% उच्च टीडीएस (Sec 206AA)' : 'Higher TDS @ 20% if No PAN (Sec 206AA)'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'यदि वेंडर का पैन नंबर उपलब्ध नहीं है, तो कानूनन 20% की उच्च दर से टीडीएस काटें।' 
                        : 'Statutory mandate to apply 20% withholding rate when PAN is not furnished.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('tdsHigherRateNoPan')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.tdsHigherRateNoPan ? 'bg-amber-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.tdsHigherRateNoPan ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 6. Section 288B - Round to nearest rupee */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'टीडीएस राशि निकटतम ₹1 में पूर्णांकित (Sec 288B)' : 'Round TDS to Nearest Rupee (Sec 288B)'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'दशमलव के पैसे हटाकर टीडीएस को पूर्ण रुपये में राउंड ऑफ करें।' : 'Rounds withholding tax to nearest whole integer as per IT rules.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('roundOffTdsToRupee')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.roundOffTdsToRupee ? 'bg-amber-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.roundOffTdsToRupee ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 7. Auto Create TDS Payable Journal Voucher */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'ऑटो टीडीएस देयता वाउचर (Auto TDS Payable A/c)' : 'Auto TDS Payable Journal Voucher'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'बिल सेव होते ही "TDS Payable A/c" के क्रेडिट में स्वतः वाउचर पोस्ट करें।' : 'Automatically generates matching credit voucher for TDS liability.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('autoCreateTdsVoucher')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.autoCreateTdsVoucher ? 'bg-amber-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.autoCreateTdsVoucher ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 8. Enable TCS on Sales over 50 Lakhs */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Receipt className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{isHindi ? 'धारा 206C(1H) - ₹50 लाख से अधिक बिक्री पर टीसीएस (TCS) लागू करें' : 'TCS on Sales exceeding ₹50 Lakhs (Sec 206C(1H))'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'किसी वित्तीय वर्ष में ग्राहक को कुल बिक्री ₹50 लाख पार होने पर 0.1% टीसीएस संग्रह।' 
                        : 'Collects 0.1% TCS on receipt from buyers exceeding ₹50 Lakhs aggregate turnover threshold.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('enableTcs')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.enableTcs ? 'bg-amber-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.enableTcs ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

              </div>
            </div>
          )}

          {/* SECTION 6: SPECIAL ENTERPRISE FEATURES & MCA SECURITY */}
          {activeSection === 'special' && (
            <div className="space-y-4 animate-fadeIn">
              <div className="border-b border-[var(--border-primary)] pb-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-emerald-500 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-emerald-500" />
                      <span>{isHindi ? 'विशेष एंटरप्राइज ऑटोमेशन व MCA सुरक्षा नियम' : 'Exclusive Enterprise Automation & MCA Governance'}</span>
                    </h4>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {isHindi 
                        ? 'व्हाट्सएप क्लाउड बिलिंग, थर्मल POS रसीद, MCA 2023 ऑडिट ट्रेल, बुक्स लॉक एवं बैंक ऑटो-मैचिंग सुविधाएं।' 
                        : 'Cutting-edge WhatsApp billing, Thermal POS slip mode, MCA audit locks, period freezing, and barcode automation.'}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono hv-pill-emerald border px-2 py-0.5 rounded-lg font-bold">
                    PRO Suite
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* 1. WhatsApp Cloud Invoicing Auto-Dispatcher */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <MessageCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>{isHindi ? 'व्हाट्सएप (WhatsApp) पर 1-क्लिक इनवॉइस व भुगतान लिंक भेजें' : 'WhatsApp Instant Cloud Invoice & Payment Dispatcher'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'बिल सेव करते ही ग्राहक के व्हाट्सएप पर सीधे पीडीएफ बिल व यूपीआई भुगतान का संदेश तैयार करने की सुविधा।' 
                        : 'Generates direct WhatsApp shareable dispatch payload with bill total and instant payment link.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('enableWhatsAppInvoice')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.enableWhatsAppInvoice ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.enableWhatsAppInvoice ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 2. WhatsApp Sender Signature */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'व्हाट्सएप संदेश प्रेषक नाम (Sender Signature)' : 'WhatsApp Dispatch Signature'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'व्हाट्सएप मैसेज के अंत में दिखाई देने वाला व्यावसायिक नाम।' : 'Closing brand signature appended to invoice dispatch messages.'}
                    </p>
                  </div>
                  <input
                    type="text"
                    value={config.whatsAppSenderName}
                    onChange={(e) => handleUpdate('whatsAppSenderName', e.target.value)}
                    placeholder="Hisab Veda ERP"
                    className="w-36 hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs text-emerald-500 font-bold"
                  />
                </div>

                {/* 3. Thermal POS Printer Mode */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                      <Printer className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                      <span>{isHindi ? 'थर्मल POS रोल रसीद प्रिंटर मोड (Retail Roll)' : 'Thermal POS Roll Printer Support'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'काउंटर बिक्री हेतु A4 की जगह 58mm/80mm रोल पर त्वरित रसीद प्रिंटिंग।' : 'Enables compact thermal slip receipts formatted for retail cash counters.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('enableThermalPosPrinter')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.enableThermalPosPrinter ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.enableThermalPosPrinter ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* 4. Thermal Paper Width */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs">
                      {isHindi ? 'थर्मल पेपर चौड़ाई (Roll Width)' : 'Thermal Receipt Width'}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? '2-इंच (58mm) या 3-इंच (80mm) POS प्रिंटर साइज।' : 'Select 58mm (2-inch standard) or 80mm (3-inch wide).'}
                    </p>
                  </div>
                  <select
                    value={config.thermalPaperWidth}
                    onChange={(e) => handleUpdate('thermalPaperWidth', e.target.value as any)}
                    className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    <option value="80mm">3-इंच (80mm Wide Roll)</option>
                    <option value="58mm">2-इंच (58mm Compact Roll)</option>
                  </select>
                </div>

                {/* 5. MCA 2023 Audit Trail Lock */}
                <div className="bg-slate-50 dark:bg-slate-800/70 p-4 rounded-xl border border-slate-200 dark:border-slate-700 flex items-start justify-between gap-3 hover:border-indigo-400 dark:hover:border-indigo-500 transition">
                  <div className="space-y-1">
                    <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                      <span>{isHindi ? 'MCA 2023 अपरिवर्तनीय ऑडिट ट्रेल (Audit Lock)' : 'MCA 2023 Mandatory Audit Trail Lock'}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'कंपनी मामलों के मंत्रालय (MCA) अनुसार किसी भी वाउचर के संपादन का इतिहास कभी न मिटने वाला रिकॉर्ड।' : 'Complies with Indian Companies Act requirement for unalterable audit trail logging.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('mcaAuditTrailMandatory')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.mcaAuditTrailMandatory ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.mcaAuditTrailMandatory ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {onOpenAuditTrailViewer && (
                  <div className="bg-indigo-50/70 dark:bg-indigo-950/30 p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-700/60 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="font-extrabold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                        <History className="w-4 h-4 text-indigo-700 dark:text-indigo-300 shrink-0" />
                        <span>{isHindi ? 'ऑडिट ट्रेल व वर्ज़न डिफ इंस्पेक्टर' : 'Audit Trail & Version Diff Inspector'}</span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {isHindi 
                          ? 'अपरिवर्तनीय रिवीज़न टाइमलाइन, साइड-बाय-साइड अंतर तुलना एवं डिलीटेड एंट्री रीसायकल वॉल्ट खोलें।'
                          : 'Inspect immutable transaction revisions, before vs after diffs, and restore soft-deleted vouchers.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAuditTrailViewer();
                      }}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs rounded-lg transition shadow cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 shrink-0"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'ऑडिट ट्रेल खोलें' : 'Open Audit Trail'}</span>
                    </button>
                  </div>
                )}

                {/* 6. Period Books Lock Date */}
                <div className="bg-slate-50 dark:bg-slate-800/70 p-4 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 hover:border-rose-400 dark:hover:border-rose-500 transition">
                  <div className="space-y-1">
                    <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0" />
                      <span>{isHindi ? 'लेखा पुस्तकें फ्रीज / लॉक तिथि' : 'Freeze & Lock Books Prior To Date'}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isHindi ? 'इस तिथि से पहले के किसी भी वाउचर में बदलाव या नई एंट्री पर पूर्ण रोक।' : 'Disallows editing, creation, or deletion of transactions before this freeze date.'}
                    </p>
                  </div>
                  <input
                    type="date"
                    value={config.booksLockDate}
                    onChange={(e) => handleUpdate('booksLockDate', e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-600/60 rounded-lg px-2 py-1.5 text-xs text-rose-700 dark:text-rose-300 font-bold cursor-pointer"
                  />
                </div>

                {/* 7. Barcode Auto-Increment Quantity */}
                {!config.accountingWithoutInventory && (config.enableBarcodePos || config.enableRetailBarcodePos) && (
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Barcode className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{isHindi ? 'बारकोड दोबारा स्कैन पर मात्रा +1 स्वतः बढ़ाएं' : 'Barcode Auto-Increment Quantity (+1)'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'एक ही उत्पाद को दोबारा स्कैन करने पर बिना रुके मात्रा में 1 जोड़ें।' : 'Repeated scans of the same item automatically increments quantity without popups.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('barcodeAutoIncrementQty')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.barcodeAutoIncrementQty ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.barcodeAutoIncrementQty ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>
                )}

                {/* 8. Bank Reconciliation Clearance Tolerance */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Building className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{isHindi ? 'बैंक चेक क्लीयरेंस विंडो (Tolerance)' : 'Bank Clearance Date Tolerance'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi ? 'बैंक स्टेटमेंट में चेक पास होने की तिथि में ± दिनों की छूट।' : 'Smart AI matching tolerance for cheque deposit vs clearance delay.'}
                    </p>
                  </div>
                  <select
                    value={config.bankMatchToleranceDays}
                    onChange={(e) => handleUpdate('bankMatchToleranceDays', Number(e.target.value) || 3)}
                    className="hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs text-emerald-400 font-bold cursor-pointer"
                  >
                    <option value={1}>± 1 दिन (Strict 24h)</option>
                    <option value={2}>± 2 दिन</option>
                    <option value={3}>± 3 दिन (Standard 72h)</option>
                    <option value={5}>± 5 दिन (Lenient 5-Day)</option>
                  </select>
                </div>

                {/* 9. New User Signup / Google Sign-In Alert Webhook URL */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span>{isHindi ? 'नया यूज़र साइनअप / Google लॉगिन अलर्ट Webhook URL' : 'New Signup / Google Sign-In Alert Webhook URL'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi
                        ? 'पहली बार साइनअप या Google Sign-In होने पर इस HTTPS Webhook URL पर एडमिन अलर्ट भेजें।'
                        : 'Optional HTTPS webhook endpoint to receive instant notifications on new signups or first-time Google Sign-In.'}
                    </p>
                  </div>
                  <input
                    type="url"
                    value={config.signupAlertWebhookUrl || ''}
                    onChange={(e) => handleUpdate('signupAlertWebhookUrl', e.target.value)}
                    placeholder="https://hooks.example.com/signup-alert"
                    className="w-full sm:w-72 hv-input border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>

                {/* 10. Live EmailJS Lead & Signup Notification API */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] space-y-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                        <Mail className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{isHindi ? 'लाइव EmailJS OTP एवं साइनअप अलर्ट API' : 'Live EmailJS Lead & Signup Alert API'}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono hv-pill-emerald border">
                          ACTIVE
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Service: <code className="font-mono font-bold">{EMAILJS_SERVICE_ID}</code> · Template:{' '}
                        <code className="font-mono font-bold">{EMAILJS_TEMPLATE_ID}</code> · To:{' '}
                        <span className="font-mono">{EMAILJS_ADMIN_TO_EMAIL}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isTestingEmailJs}
                      onClick={async () => {
                        setIsTestingEmailJs(true);
                        setEmailJsTestFeedback(null);
                        try {
                          const res = await sendTestEmailJsAlert();
                          if (res.success) {
                            setEmailJsTestFeedback({
                              type: 'success',
                              text: `Test Email Alert delivered successfully (${res.timestamp || 'IST'}).`,
                            });
                          } else {
                            setEmailJsTestFeedback({
                              type: 'error',
                              text: `Test Email Alert failed: ${res.error || 'Unknown error'}`,
                            });
                          }
                        } finally {
                          setIsTestingEmailJs(false);
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white hv-keep-white text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer shrink-0"
                    >
                      {isTestingEmailJs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                      <span>{isTestingEmailJs ? 'Sending Test...' : 'Test Email Alert'}</span>
                    </button>
                  </div>
                  {emailJsTestFeedback && (
                    <div
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
                        emailJsTestFeedback.type === 'success' ? 'hv-pill-emerald' : 'hv-pill-rose'
                      }`}
                    >
                      {emailJsTestFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{emailJsTestFeedback.text}</span>
                    </div>
                  )}
                </div>

              </div>
            </div>
          )}

          {/* SECTION 7: FINANCIAL REPORTS VIEW FORMAT */}
          {activeSection === 'reports' && (
            <div className="space-y-4">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="font-bold text-sm text-amber-800 dark:text-amber-300">
                  {isHindi ? 'वित्तीय रिपोर्ट प्रारूप (Detailed All-Ledgers vs Condensed View)' : 'Financial Reports View Preferences (Condensed vs Detailed)'}
                </h4>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {isHindi 
                    ? 'बैलेंस शीट, लाभ-हानि व ट्रायल बैलेंस को संक्षिप्त (ग्रुप-वाइज़) या विस्तृत (सभी लेजर सहित) रूप में देखने का डिफ़ॉल्ट विकल्प।' 
                    : 'Set default viewing mode for Balance Sheet, Profit & Loss and Trial Balance across the system.'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* 1. Default Report View Mode: Condensed vs Detailed */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-center justify-between gap-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span>{isHindi ? 'डिफ़ॉल्ट वित्तीय रिपोर्ट दृश्य (Default Report Mode)' : 'Default Financial Statement View'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'Condensed: मुख्य ग्रुपों का सारांश | Detailed: सभी सब-लेजर खातों की पूरी सूची व व्यक्तिगत शेष।' 
                        : 'Condensed shows clean group heads; Detailed explodes every individual sub-ledger account.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 p-1 bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-xl">
                    <button
                      type="button"
                      onClick={() => handleUpdate('defaultFinancialReportMode', 'condensed')}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs transition cursor-pointer ${
                        config.defaultFinancialReportMode === 'condensed'
                          ? 'bg-indigo-600 text-white hv-keep-white shadow'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
                      }`}
                    >
                      {isHindi ? 'संक्षिप्त (Condensed)' : 'Condensed'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdate('defaultFinancialReportMode', 'detailed')}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs transition cursor-pointer ${
                        config.defaultFinancialReportMode === 'detailed'
                          ? 'bg-indigo-600 text-white hv-keep-white shadow'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
                      }`}
                    >
                      {isHindi ? 'विस्तृत (Detailed All Ledgers)' : 'Detailed (All Ledgers)'}
                    </button>
                  </div>
                </div>

                {/* 2. Show Zero Balance Ledgers */}
                <div className="hv-elevated p-4 rounded-xl border border-[var(--border-primary)] flex items-start justify-between gap-3 hover:border-[var(--border-subtle)] transition md:col-span-2">
                  <div className="space-y-1">
                    <div className="font-bold text-[var(--text-primary)] text-xs flex items-center gap-1.5">
                      <Scale className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{isHindi ? 'शून्य बैलेंस वाले लेजर भी रिपोर्ट में दिखाएं' : 'Include Zero-Balance Accounts in Reports'}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi 
                        ? 'जिन खातों में वर्तमान में शून्य (₹0.00) शेष है उन्हें भी ट्रायल बैलेंस व विवरण में शामिल करें।' 
                        : 'Display accounts with nil balance in full audit listings.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggle('showZeroBalanceLedgers')}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      config.showZeroBalanceLedgers ? 'bg-emerald-600' : 'hv-progress-track'
                    }`}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      config.showZeroBalanceLedgers ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

              </div>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 font-semibold px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-rose-400 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isHindi ? 'डिफ़ॉल्ट सेटिंग्स रीसेट करें' : 'Reset Factory Defaults'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl transition cursor-pointer"
            >
              {isHindi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-2 px-5 py-2 text-xs font-extrabold text-white hv-keep-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-lg transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{isHindi ? 'सेटिंग्स सुरक्षित करें (Save F12)' : 'Save Configuration (F12)'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
