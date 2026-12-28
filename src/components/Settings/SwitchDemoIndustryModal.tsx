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
  UtensilsCrossed,
  Building2,
  GraduationCap,
  Briefcase,
  ClipboardCheck,
  ShieldCheck,
  Scale,
} from 'lucide-react';
import { AppData } from '../../types';
import {
  ALL_INDUSTRY_DEMO_PACKAGES,
  switchIndustryDemoData,
  clearDemoData,
} from '../../utils/demoDataEngine';
import { saveAppConfig, loadAppConfig, IndustryPreset, AppConfiguration } from '../../utils/appConfig';

export type InPlaceIndustryModeKey =
  | 'GENERAL_RETAIL'
  | 'MEDICAL_PHARMACY'
  | 'ELECTRONICS_MOBILE'
  | 'GARMENTS_FOOTWEAR'
  | 'RESTAURANT_CAFE'
  | 'JEWELLERY_SHOWROOM'
  | 'SCHOOL_COACHING'
  | 'MANUFACTURING_PRODUCTION'
  | 'HOUSING_SOCIETY'
  | 'CA_AUDIT_PRACTICE'
  | 'CONSTRUCTION_CONTRACTOR'
  | 'SERVICES_AGENCIES';

export interface InPlaceIndustryModeMeta {
  key: InPlaceIndustryModeKey;
  preset: IndustryPreset;
  titleEn: string;
  titleHi: string;
  summaryEn: string;
  summaryHi: string;
  badges: string[];
  accentClass: string;
  configOverrides?: Partial<AppConfiguration>;
}

export const TWELVE_INDUSTRY_MODES: InPlaceIndustryModeMeta[] = [
  {
    key: 'GENERAL_RETAIL',
    preset: 'GENERAL_RETAIL',
    titleEn: '1. General Retail & Wholesale',
    titleHi: '1. जनरल रिटेल और थोक व्यापार',
    summaryEn: 'Supermarket Barcode POS, MRP/Wholesale slabs, multi-godown & fast Kirana billing.',
    summaryHi: 'सुपरमार्केट बारकोड POS, MRP/थोक दरें, मल्टी-गोडाउन और तेज़ किराना बिलिंग।',
    badges: ['Barcode POS', 'MRP & Wholesale', 'Multi-Godown', 'e-Way JSON'],
    accentClass: 'text-emerald-500',
    configOverrides: {
      enableBarcodePos: true,
      enableRetailBarcodePos: true,
      enableMrpAndWholesale: true,
      enableMultiGodown: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'MEDICAL_PHARMACY',
    preset: 'MEDICAL_PHARMACY',
    titleEn: '2. Medical & Pharmacy',
    titleHi: '2. मेडिकल स्टोर एवं फार्मेसी',
    summaryEn: 'Batch/Expiry alerts, Doctor/Patient fields, HSN 3004 medicines & Pharmacy POS.',
    summaryHi: 'बैच/एक्सपायरी अलर्ट, डॉक्टर/मरीज़ फ़ील्ड, HSN 3004 दवाइयाँ व फार्मेसी POS।',
    badges: ['Batch & Expiry', 'Doctor / Patient', 'Barcode POS', 'HSN 3004'],
    accentClass: 'text-cyan-500',
    configOverrides: {
      enableBatchExpiry: true,
      maintainBatches: true,
      enableDoctorPatientFields: true,
      enableBarcodePos: true,
      enableRetailBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'ELECTRONICS_MOBILE',
    preset: 'ELECTRONICS_MOBILE',
    titleEn: '3. Mobile & Electronics',
    titleHi: '3. मोबाइल एवं इलेक्ट्रॉनिक्स',
    summaryEn: 'IMEI / Serial Number warranty tracking, wholesale rates & e-Way Bill readiness.',
    summaryHi: 'IMEI / सीरियल नंबर वारंटी ट्रैकिंग, थोक दरें और ई-वे बिल सपोर्ट।',
    badges: ['IMEI / Serial', 'Warranty', 'Barcode POS', 'e-Way JSON'],
    accentClass: 'text-violet-500',
    configOverrides: {
      enableSerialImei: true,
      enableMrpAndWholesale: true,
      enableBarcodePos: true,
      enableRetailBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'GARMENTS_FOOTWEAR',
    preset: 'GARMENTS_FOOTWEAR',
    titleEn: '4. Garments & Footwear',
    titleHi: '4. गारमेंट्स एवं फुटवियर',
    summaryEn: 'Size (S/M/L/XL) & Color matrix, barcode sticker printing & seasonal discounts.',
    summaryHi: 'साइज़ (S/M/L/XL) व कलर मैट्रिक्स, बारकोड लेबल प्रिंटिंग और फेस्टिवल डिस्काउंट।',
    badges: ['Size / Color Matrix', 'Barcode Labels', 'MRP Discounts', 'Barcode POS'],
    accentClass: 'text-pink-500',
    configOverrides: {
      enableSizeColorVariants: true,
      enableBarcodePrinting: true,
      enableBarcodePos: true,
      enableRetailBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'RESTAURANT_CAFE',
    preset: 'RESTAURANT_CAFE',
    titleEn: '5. Hotel & Restaurant KOT',
    titleHi: '5. होटल एवं रेस्तरां KOT',
    summaryEn: 'Dine-in tables, live Kitchen KOT slips, Room Booking & 5% GST F&B menu billing.',
    summaryHi: 'डाइन-इन टेबल, लाइव KOT स्लिप, रूम बुकिंग व 5% GST मेन्यू बिलिंग।',
    badges: ['Table KOT POS', 'Room Booking', 'Kitchen Slips', 'Barcode POS'],
    accentClass: 'text-orange-500',
    configOverrides: {
      enableRestaurantKotPos: true,
      enableHotelRoomBooking: true,
      enableBarcodePos: true,
      enableRetailBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'JEWELLERY_SHOWROOM',
    preset: 'JEWELLERY_SHOWROOM',
    titleEn: '6. Jewellery & Gold/Silver',
    titleHi: '6. ज्वेलरी एवं गोल्ड/सिल्वर',
    summaryEn: 'Gross/Net Weight, 22K/18K/925 Purity, HUID Hallmark, Making Charges & 3% GST.',
    summaryHi: 'ग्रॉस/नेट वज़न, 22K/18K/925 शुद्धता, HUID हॉलमार्क, मेकिंग चार्ज व 3% GST।',
    badges: ['HUID Hallmark', 'Gross / Net Wt', 'Making Charges', '3% GST'],
    accentClass: 'text-amber-500',
    configOverrides: {
      enableJewelleryFields: true,
      enableBarcodePos: true,
      enableRetailBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'SCHOOL_COACHING',
    preset: 'SCHOOL_COACHING',
    titleEn: '7. School & Coaching',
    titleHi: '7. स्कूल एवं कोचिंग संस्थान',
    summaryEn: 'Classes, student directory, fee demands, dual-copy fee receipts & staff payroll.',
    summaryHi: 'कक्षाएँ, छात्र रिकॉर्ड, फीस डिमांड, डुअल फीस रसीद और स्टाफ पेरोल।',
    badges: ['School ERP', 'Fee Demands', 'Student Receipts', 'Payroll'],
    accentClass: 'text-rose-500',
    configOverrides: {
      enableSchoolErp: true,
      schoolModuleManualOverride: true,
      accountingWithoutInventory: false,
      enableBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
      enablePayroll: true,
    },
  },
  {
    key: 'MANUFACTURING_PRODUCTION',
    preset: 'MANUFACTURING_PRODUCTION',
    titleEn: '8. Manufacturing & Production',
    titleHi: '8. मैन्युफैक्चरिंग एवं प्रोडक्शन',
    summaryEn: 'BOM recipes, raw-to-finished production batches, multi-godown & e-Way JSON.',
    summaryHi: 'BOM रेसिपी, रॉ-टू-फिनिश्ड प्रोडक्शन बैच, मल्टी-गोडाउन और ई-वे बिल।',
    badges: ['BOM Recipes', 'Production Batch', 'Multi-Godown', 'e-Way JSON'],
    accentClass: 'text-lime-500',
    configOverrides: {
      enableManufacturing: true,
      enableMultiGodown: true,
      enableBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'HOUSING_SOCIETY',
    preset: 'HOUSING_SOCIETY',
    titleEn: '9. Housing Society RWA',
    titleHi: '9. हाउसिंग सोसाइटी RWA',
    summaryEn: 'Wings, flats/units, maintenance heads, monthly RWA bills & bank reconciliation.',
    summaryHi: 'विंग, फ्लैट/यूनिट, मेंटेनेंस हेड्स, मासिक बिल और बैंक मिलान।',
    badges: ['Wings & Flats', 'RWA Maintenance', 'Member Receipts', 'Bank Rec'],
    accentClass: 'text-teal-500',
    configOverrides: {
      enableHousingSociety: true,
      societyModuleManualOverride: true,
      accountingWithoutInventory: false,
      enableBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'CA_AUDIT_PRACTICE',
    preset: 'SERVICE_AGENCY',
    titleEn: '10. Chartered Accountants & Audit',
    titleHi: '10. चार्टर्ड अकाउंटेंट एवं ऑडिट',
    summaryEn: 'SAC 9982 Audit/Tax billing, MCA Audit Trail, TDS 194J automation & GSTR filings.',
    summaryHi: 'SAC 9982 ऑडिट/टैक्स बिलिंग, MCA ऑडिट ट्रेल, TDS 194J और GSTR टूल्स।',
    badges: ['Audit Trail', 'TDS 194J', 'SAC 9982', 'GSTR Reports'],
    accentClass: 'text-indigo-500',
    configOverrides: {
      mcaAuditTrailMandatory: true,
      enableTds: true,
      enableTdsTcsAutomation: true,
      defaultTdsSection: '194J',
      enableBudgetingCostCenters: true,
      enableRecurringInvoices: true,
      accountingWithoutInventory: false,
      enableBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'CONSTRUCTION_CONTRACTOR',
    preset: 'SERVICE_AGENCY',
    titleEn: '11. Construction & Contractors',
    titleHi: '11. कंस्ट्रक्शन एवं कॉन्ट्रैक्टर',
    summaryEn: 'Works Contract SAC 9954, site project cost centers, TDS 194C & material e-Way.',
    summaryHi: 'वर्क्स कॉन्ट्रैक्ट SAC 9954, साइट कॉस्ट सेंटर, TDS 194C व मटेरियल ई-वे बिल।',
    badges: ['Site Cost Centers', 'TDS 194C', 'SAC 9954 / BOQ', 'e-Way JSON'],
    accentClass: 'text-sky-500',
    configOverrides: {
      enableTds: true,
      enableTdsTcsAutomation: true,
      defaultTdsSection: '194C',
      enableBudgetingCostCenters: true,
      enableTransporterVehicleDetails: true,
      enableMultiGodown: true,
      accountingWithoutInventory: false,
      enableBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
  {
    key: 'SERVICES_AGENCIES',
    preset: 'SERVICE_AGENCY',
    titleEn: '12. Services & Agencies',
    titleHi: '12. सर्विस एवं एजेंसियाँ',
    summaryEn: 'IT/Marketing SAC 9983 retainers, recurring client billing & receivable tracking.',
    summaryHi: 'IT/मार्केटिंग SAC 9983 रिटेनर, रिकरिंग क्लाइंट बिलिंग और बकाया ट्रैकिंग।',
    badges: ['SAC 9983', 'Recurring Bills', 'Retainers', 'TDS / GST'],
    accentClass: 'text-purple-500',
    configOverrides: {
      enableRecurringInvoices: true,
      enableTds: true,
      enableTdsTcsAutomation: true,
      defaultTdsSection: '194J',
      accountingWithoutInventory: false,
      enableBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
    },
  },
];

interface SwitchDemoIndustryModalProps {
  isOpen: boolean;
  onClose: () => void;
  isHindi: boolean;
  data: AppData;
  onUpdateAppData: (nextData: AppData) => void;
  onConfigSaved?: () => void;
  onApplyIndustryMode?: (modeKey: InPlaceIndustryModeKey, options?: { includeSampleData?: boolean }) => void;
  onResetToCleanMasterProfile?: () => void;
}

export const SwitchDemoIndustryModal: React.FC<SwitchDemoIndustryModalProps> = ({
  isOpen,
  onClose,
  isHindi,
  data,
  onUpdateAppData,
  onConfigSaved,
  onApplyIndustryMode,
  onResetToCleanMasterProfile,
}) => {
  const [selectedMode, setSelectedMode] = useState<InPlaceIndustryModeKey>(() => {
    const cfg = loadAppConfig();
    const matched = TWELVE_INDUSTRY_MODES.find((m) => m.preset === cfg.industryPreset);
    return matched?.key || 'GENERAL_RETAIL';
  });
  const [includeSampleData, setIncludeSampleData] = useState<boolean>(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const getModeIcon = (key: InPlaceIndustryModeKey) => {
    switch (key) {
      case 'GENERAL_RETAIL':
        return <ShoppingBag className="w-5 h-5 text-emerald-500" />;
      case 'MEDICAL_PHARMACY':
        return <Activity className="w-5 h-5 text-cyan-500" />;
      case 'ELECTRONICS_MOBILE':
        return <Smartphone className="w-5 h-5 text-violet-500" />;
      case 'GARMENTS_FOOTWEAR':
        return <Shirt className="w-5 h-5 text-pink-500" />;
      case 'RESTAURANT_CAFE':
        return <UtensilsCrossed className="w-5 h-5 text-orange-500" />;
      case 'JEWELLERY_SHOWROOM':
        return <Gem className="w-5 h-5 text-amber-500" />;
      case 'SCHOOL_COACHING':
        return <GraduationCap className="w-5 h-5 text-rose-500" />;
      case 'MANUFACTURING_PRODUCTION':
        return <Factory className="w-5 h-5 text-lime-500" />;
      case 'HOUSING_SOCIETY':
        return <Building2 className="w-5 h-5 text-teal-500" />;
      case 'CA_AUDIT_PRACTICE':
        return <Scale className="w-5 h-5 text-indigo-500" />;
      case 'CONSTRUCTION_CONTRACTOR':
        return <ClipboardCheck className="w-5 h-5 text-sky-500" />;
      case 'SERVICES_AGENCIES':
      default:
        return <Briefcase className="w-5 h-5 text-purple-500" />;
    }
  };

  const handleApplyMode = (modeKey: InPlaceIndustryModeKey) => {
    setSelectedMode(modeKey);
    const meta = TWELVE_INDUSTRY_MODES.find((m) => m.key === modeKey) || TWELVE_INDUSTRY_MODES[0];

    if (onApplyIndustryMode) {
      onApplyIndustryMode(modeKey, { includeSampleData });
      setToastMessage(
        isHindi
          ? `✅ "${meta.titleHi}" मोड इन-प्लेस सक्रिय हो गया (${includeSampleData ? 'सैंपल प्रीव्यू सहित' : 'केवल फ़ीचर्स/बैज'})!`
          : `✅ Switched HisabVeda Infotech in-place to "${meta.titleEn}"${includeSampleData ? ' with sample preview!' : ' (badges & fields only)!'}`
      );
      if (onConfigSaved) onConfigSaved();
      setTimeout(() => {
        setToastMessage(null);
        onClose();
      }, 1000);
      return;
    }

    // Fallback self-contained in-place switch if handler prop isn't passed
    const { nextData, nextConfig } = switchIndustryDemoData(data, meta.preset);
    const mergedConfig: AppConfiguration = {
      ...nextConfig,
      ...(meta.configOverrides || {}),
      enableBarcodePos: true,
      enableRetailBarcodePos: true,
      enableGstCompliance: true,
      enableEwayBillEinvoice: true,
      accountingWithoutInventory: false,
    };
    const finalData = includeSampleData
      ? nextData
      : {
          ...clearDemoData(data),
          company: nextData.company,
          companiesList: nextData.companiesList,
        };
    saveAppConfig(mergedConfig);
    onUpdateAppData(finalData);
    setToastMessage(
      isHindi
        ? `✅ "${meta.titleHi}" मोड सफलतापूर्वक लागू हो गया!`
        : `✅ Applied "${meta.titleEn}" in-place!`
    );
    if (onConfigSaved) onConfigSaved();
    setTimeout(() => {
      setToastMessage(null);
      onClose();
    }, 1000);
  };

  const handleClearDemo = () => {
    const cleaned = clearDemoData(data);
    onUpdateAppData(cleaned);
    setToastMessage(
      isHindi
        ? '🧹 सभी डेमो प्रीव्यू रिकॉर्ड साफ़ हो गए — आपकी कंपनी व लाइव डेटा सुरक्षित है।'
        : '🧹 All sample demo preview records cleared while keeping HisabVeda Infotech intact.'
    );
    setTimeout(() => {
      setToastMessage(null);
      onClose();
    }, 1100);
  };

  const currentCompanyName = data.company?.name || 'HisabVeda Infotech';
  const duplicateCount = Math.max(0, (data.companiesList?.length || 1) - 1);

  return (
    <div className="fixed inset-0 z-[140] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto animate-fadeIn">
      <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl sm:rounded-3xl w-full max-w-5xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden my-auto text-[var(--text-primary)]">
        {/* Modal Header */}
        <div className="hv-elevated px-4 py-3.5 sm:px-6 sm:py-4 border-b border-[var(--border-primary)] flex items-start sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-gradient-to-br from-indigo-600 to-emerald-600 text-white flex items-center justify-center shadow-lg shrink-0">
              <Sparkles className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-black text-sm sm:text-base md:text-lg text-[var(--text-primary)] tracking-tight leading-snug">
                  {isHindi
                    ? '12-इंडस्ट्री इन-प्लेस डेमो मोड स्विचर'
                    : '12-Industry In-Place Demo Mode Switcher'}
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 text-[10px] font-black uppercase tracking-wide">
                  Zero Extra Companies
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug">
                {isHindi
                  ? `सक्रिय कंपनी "${currentCompanyName}" के भीतर ही उद्योग बैज, फ़ील्ड और सैंपल प्रीव्यू बदलें।`
                  : `Switch industry badges, fields & optional sample preview directly inside "${currentCompanyName}" without creating duplicate companies.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hv-surface border border-[var(--border-primary)] hover:bg-[var(--hover-surface)] rounded-xl transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toast Notification */}
        {toastMessage && (
          <div className="bg-emerald-600 text-white hv-keep-white px-4 sm:px-6 py-2.5 text-xs font-bold flex items-center gap-2 animate-fadeIn shrink-0 shadow-md">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="min-w-0">{toastMessage}</span>
          </div>
        )}

        {/* Controls & Master Profile Guardrail Bar */}
        <div className="bg-[var(--bg-elevated)] px-4 py-2.5 sm:px-6 sm:py-3 border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0">
          <label className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeSampleData}
              onChange={(e) => setIncludeSampleData(e.target.checked)}
              className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
            />
            <span className="font-bold text-[var(--text-primary)]">
              {isHindi
                ? 'सैंपल डेमो प्रीव्यू डेटा लोड करें (ऐच्छिक)'
                : 'Load Sample Demo Preview Data (Optional)'}
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {onResetToCleanMasterProfile && (
              <button
                type="button"
                onClick={() => {
                  onResetToCleanMasterProfile();
                  onClose();
                }}
                className="px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-500 font-extrabold flex items-center gap-1.5 cursor-pointer transition shrink-0"
                title={
                  isHindi
                    ? 'अतिरिक्त/डुप्लिकेट कंपनियाँ हटाकर साफ़ HisabVeda Infotech पर रीसेट करें'
                    : 'Remove extra test companies and restore single clean HisabVeda Infotech profile'
                }
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isHindi
                    ? 'क्लीन मास्टर प्रोफाइल रीसेट'
                    : duplicateCount > 0
                    ? `Reset to Clean Master Profile (-${duplicateCount} Extra)`
                    : 'Reset to Clean Master Profile'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleClearDemo}
              className="px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 font-bold flex items-center gap-1.5 cursor-pointer transition shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'डेमो डेटा साफ़ करें' : 'Clear Demo Preview'}</span>
            </button>
          </div>
        </div>

        {/* 12-Industry Cards Grid */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 content-start auto-rows-max">
          {TWELVE_INDUSTRY_MODES.map((mode) => {
            const isSelected = selectedMode === mode.key;
            const pkg = ALL_INDUSTRY_DEMO_PACKAGES[mode.preset];
            return (
              <div
                key={mode.key}
                onClick={() => setSelectedMode(mode.key)}
                className={`hv-surface border rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 cursor-pointer transition duration-150 ${
                  isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-500/30 shadow-lg bg-indigo-500/5'
                    : 'border-[var(--border-primary)] hover:border-[var(--border-subtle)] hover:shadow-md'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl hv-elevated border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                        {getModeIcon(mode.key)}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-black text-xs sm:text-[13px] text-[var(--text-primary)] leading-snug">
                          {isHindi ? mode.titleHi : mode.titleEn}
                        </h4>
                        <span className={`block text-[10px] font-mono font-bold ${mode.accentClass}`}>
                          In-Place Mode
                        </span>
                      </div>
                    </div>
                    {isSelected && (
                      <span className="bg-indigo-600 text-white hv-keep-white font-black text-[9.5px] px-2 py-0.5 rounded-full shrink-0">
                        Selected
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                    {isHindi ? mode.summaryHi : mode.summaryEn}
                  </p>

                  <div className="flex flex-wrap gap-1">
                    {mode.badges.map((b) => (
                      <span
                        key={b}
                        className="px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-primary)] text-[10px] font-semibold text-[var(--text-secondary)]"
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-[var(--border-primary)] flex items-center justify-between gap-2">
                  <span className="text-[10px] text-[var(--text-muted)] font-mono truncate">
                    {includeSampleData
                      ? `${pkg?.items?.length || 2}+ Items • Vouchers`
                      : 'Badges & Fields Only'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleApplyMode(mode.key);
                    }}
                    className={`shrink-0 px-2.5 py-1.5 rounded-xl font-bold text-[11px] flex items-center gap-1 cursor-pointer transition shadow-sm ${
                      isSelected
                        ? 'bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white'
                        : 'bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 text-amber-400 shrink-0" />
                    <span>{isHindi ? 'लागू करें' : 'Switch Mode'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Modal Footer */}
        <div className="hv-elevated px-4 py-3 sm:px-6 border-t border-[var(--border-primary)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <span className="text-[11px] text-[var(--text-muted)]">
            {isHindi
              ? 'टैक्स इनवॉइस, बारकोड POS व e-Way JSON टूल्स सभी मोड में टेस्टिंग हेतु सक्रिय रहते हैं।'
              : 'Tax Invoice, Barcode POS & e-Way JSON tools stay enabled across all modes for full testing.'}
          </span>
          <button
            type="button"
            onClick={() => handleApplyMode(selectedMode)}
            className="w-full sm:w-auto justify-center px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 text-white hv-keep-white font-bold text-xs shadow-lg cursor-pointer flex items-center gap-2 shrink-0"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              {isHindi
                ? 'चयनित इंडस्ट्री मोड लागू करें'
                : 'Apply Selected Mode In-Place'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
