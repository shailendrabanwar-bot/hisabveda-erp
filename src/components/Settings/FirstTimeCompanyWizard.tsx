import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCode2,
  Gem,
  GraduationCap,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { AppData, BusinessType, CompanyDetails, CompanyGstRegistrationType } from '../../types';
import { INDIAN_STATE_CODES } from '../../utils/gstin';
import { sanitizeCompanyNameCandidate, validateMandatoryCompanyProfile } from '../../utils/companyProfile';
import { TallyXmlImporter } from './TallyXmlImporter';
import { TallyImportCommitPayload } from '../../utils/tallyXmlImporter';
import {
  INDUSTRY_PROFILE_OPTIONS,
  IndustryPreset,
  buildAppConfigForCompany,
  getIndustryProfileOption,
  loadAppConfig,
  saveAppConfig,
} from '../../utils/appConfig';

interface FirstTimeCompanyWizardProps {
  data: AppData;
  isHindi: boolean;
  prefillBusinessName?: string;
  prefillPhone?: string;
  allowAllIndustryPresets?: boolean;
  onUpgradePlan?: () => void;
  onCompleteCreateCompany: (company: CompanyDetails) => void;
  onImportTallyData: (payload: TallyImportCommitPayload) => void;
}

const FY_PRESET_OPTIONS = [
  { value: '2026-04-01', label: 'FY 2026-27 (01-Apr-2026 to 31-Mar-2027)' },
  { value: '2025-04-01', label: 'FY 2025-26 (01-Apr-2025 to 31-Mar-2026)' },
  { value: '2024-04-01', label: 'FY 2024-25 (01-Apr-2024 to 31-Mar-2025)' },
];

export const FirstTimeCompanyWizard: React.FC<FirstTimeCompanyWizardProps> = ({
  data,
  isHindi,
  prefillBusinessName = '',
  prefillPhone = '',
  allowAllIndustryPresets = true,
  onUpgradePlan,
  onCompleteCreateCompany,
  onImportTallyData,
}) => {
  const initialIsUnregistered =
    data.company?.gstEnabled === false || data.company?.gstRegistrationType === 'UNREGISTERED';

  const [name, setName] = useState(
    data.company?.name && data.company.name !== 'My Business'
      ? data.company.name
      : prefillBusinessName.trim()
  );
  const [gstRegistrationType, setGstRegistrationType] = useState<CompanyGstRegistrationType>(
    initialIsUnregistered ? 'UNREGISTERED' : data.company?.gstRegistrationType || 'REGULAR'
  );
  const [gstin, setGstin] = useState(initialIsUnregistered ? '' : data.company?.gstin || '');
  const [phone, setPhone] = useState(data.company?.phone || prefillPhone.trim());
  const [alternatePhone, setAlternatePhone] = useState(data.company?.alternatePhone || '');
  const [whatsappNumber, setWhatsappNumber] = useState(data.company?.whatsappNumber || '');
  const [email, setEmail] = useState(data.company?.email || '');
  const [website, setWebsite] = useState(data.company?.website || '');
  const [address, setAddress] = useState(data.company?.address || '');
  const [city, setCity] = useState(data.company?.city || '');
  const [pincode, setPincode] = useState(data.company?.pincode || '');
  const [stateCode, setStateCode] = useState(data.company?.stateCode || '23');
  const [stateName, setStateName] = useState(
    data.company?.state || INDIAN_STATE_CODES[data.company?.stateCode || '23'] || 'Madhya Pradesh'
  );
  const [financialYearStart, setFinancialYearStart] = useState(
    data.company?.financialYearStart || '2026-04-01'
  );
  const [businessType, setBusinessType] = useState<BusinessType>(
    data.company?.businessType || 'GENERAL'
  );
  const [selectedIndustryPreset, setSelectedIndustryPreset] = useState<IndustryPreset>(() => {
    if (data.company?.industryPreset && data.company.industryPreset !== 'CUSTOM') {
      return data.company.industryPreset;
    }
    if (data.company?.businessType === 'RESTAURANT') return 'RESTAURANT_CAFE';
    const loadedPreset = loadAppConfig().industryPreset;
    return loadedPreset && loadedPreset !== 'CUSTOM' ? loadedPreset : 'GENERAL_RETAIL';
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [showTallyModal, setShowTallyModal] = useState(false);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [enableRestaurantKot, setEnableRestaurantKot] = useState<boolean>(() => loadAppConfig().enableRestaurantKotPos);
  const [enableHotelRooms, setEnableHotelRooms] = useState<boolean>(() => loadAppConfig().enableHotelRoomBooking);

  const handleGstinChange = (rawVal: string) => {
    const clean = rawVal.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15);
    setGstin(clean);
    setFormError(null);
    if (clean.length >= 2) {
      const code = clean.slice(0, 2);
      if (INDIAN_STATE_CODES[code]) {
        setStateCode(code);
        setStateName(INDIAN_STATE_CODES[code]);
      }
      if (gstRegistrationType === 'UNREGISTERED') {
        setGstRegistrationType('REGULAR');
      }
    } else if (clean.length === 0) {
      setGstRegistrationType('UNREGISTERED');
    }
  };

  const handleStateSelect = (code: string) => {
    setStateCode(code);
    setStateName(INDIAN_STATE_CODES[code] || '');
    setFormError(null);
    // If gstin starts with old code, we don't break it unless user enters new GSTIN
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length < 2) {
      setFormError(isHindi ? 'कृपया कंपनी का नाम दर्ज करें (कम से कम 2 अक्षर)' : 'Please enter company name (minimum 2 characters).');
      return;
    }

    const trimmedPhone = phone.trim();
    if (!trimmedPhone || trimmedPhone.replace(/\D/g, '').length < 10) {
      setFormError(isHindi ? 'कृपया 10-अंक का मोबाइल नंबर दर्ज करें' : 'Please enter a valid 10-digit mobile number.');
      return;
    }

    const trimmedGstin = gstin.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
    const isUnregistered = trimmedGstin.length === 0 || gstRegistrationType === 'UNREGISTERED';
    const effectiveGstRegType: CompanyGstRegistrationType = isUnregistered
      ? 'UNREGISTERED'
      : gstRegistrationType;

    // 30-Second Fast Experience: Provide instant address fallback if left blank
    const fallbackAddress = `${stateName.trim() || 'Madhya Pradesh'}, India`;
    const effectiveAddress = address.trim().length >= 5
      ? address.trim()
      : city.trim()
      ? `${city.trim()}, ${stateName.trim() || 'India'}`
      : fallbackAddress;

    const candidateCompany: Partial<CompanyDetails> = {
      ...data.company,
      name: trimmedName,
      country: data.company?.country || 'India',
      gstEnabled: !isUnregistered,
      gstRegistrationType: effectiveGstRegType,
      gstin: isUnregistered ? '' : trimmedGstin,
      stateCode: stateCode.trim() || '23',
      state: stateName.trim() || INDIAN_STATE_CODES[stateCode] || 'Madhya Pradesh',
      phone: trimmedPhone,
      address: effectiveAddress,
    };

    const validation = validateMandatoryCompanyProfile(candidateCompany, isHindi);
    if (!validation.isValid) {
      setFormError(validation.error || 'Please fill in all mandatory company details.');
      return;
    }

    const effectivePan =
      validation.cleanGstin.length >= 12 ? validation.cleanGstin.slice(2, 12) : data.company?.pan || '';

    const selectedOpt = getIndustryProfileOption(selectedIndustryPreset);
    const configuredCompany: CompanyDetails = {
      ...data.company,
      id: data.company?.id || `cmp_${Date.now()}`,
      name: trimmedName,
      gstin: validation.cleanGstin,
      pan: effectivePan,
      phone: trimmedPhone,
      alternatePhone: alternatePhone.trim(),
      whatsappNumber: whatsappNumber.trim() || alternatePhone.trim(),
      email: email.trim(),
      website: website.trim(),
      address: effectiveAddress,
      city: city.trim(),
      pincode: pincode.trim(),
      state: validation.normalizedStateName,
      stateCode: validation.normalizedStateCode,
      financialYearStart: financialYearStart || '2026-04-01',
      booksBeginningFrom: financialYearStart || '2026-04-01',
      businessType,
      industryPreset: selectedIndustryPreset,
      industryType: selectedIndustryPreset,
      gstEnabled: !isUnregistered,
      gstRegistrationType: isUnregistered ? 'UNREGISTERED' : effectiveGstRegType,
      ewayBillEnabled:
        !isUnregistered &&
        !['RESTAURANT_CAFE', 'HOTEL_RESORT', 'SCHOOL_COACHING', 'SERVICE_AGENCY', 'HOUSING_SOCIETY'].includes(
          selectedIndustryPreset
        ),
      batchGodownEnabled: selectedOpt?.defaultBatchGodown ?? false,
      currency: data.company?.currency || 'INR',
      country: data.company?.country || 'India',
      numberFormat: data.company?.numberFormat || 'INDIAN',
      isConfigured: true,
    };

    const currentCfg = loadAppConfig();
    const baseCfg = buildAppConfigForCompany(currentCfg, configuredCompany);
    saveAppConfig({
      ...baseCfg,
      enableRestaurantKotPos:
        selectedIndustryPreset === 'RESTAURANT_CAFE' || selectedIndustryPreset === 'HOTEL_RESORT'
          ? enableRestaurantKot || true
          : false,
      enableHotelRoomBooking:
        selectedIndustryPreset === 'HOTEL_RESORT'
          ? true
          : selectedIndustryPreset === 'RESTAURANT_CAFE'
            ? enableHotelRooms
            : false,
    });

    onCompleteCreateCompany(configuredCompany);
  };

  const handleTallyCommitted = (payload: TallyImportCommitPayload) => {
    const safeXmlCompanyName = sanitizeCompanyNameCandidate(payload.companyInfo?.name);
    const safeTypedName = sanitizeCompanyNameCandidate(name);
    onImportTallyData({
      ...payload,
      companyInfo: {
        ...(payload.companyInfo || {}),
        name: safeXmlCompanyName || safeTypedName || 'Imported Company',
        phone: payload.companyInfo?.phone || phone.trim(),
        alternatePhone: payload.companyInfo?.alternatePhone || alternatePhone.trim(),
        whatsappNumber: payload.companyInfo?.whatsappNumber || whatsappNumber.trim(),
        email: payload.companyInfo?.email || email.trim(),
        website: payload.companyInfo?.website || website.trim(),
        address: payload.companyInfo?.address || address.trim(),
        city: payload.companyInfo?.city || city.trim(),
        pincode: payload.companyInfo?.pincode || pincode.trim(),
        businessType,
        financialYearStart: payload.companyInfo?.financialYearStart || financialYearStart,
        booksBeginningFrom: payload.companyInfo?.booksBeginningFrom || financialYearStart,
        isConfigured: true,
      },
    });
    setShowTallyModal(false);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-xl bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-3xl shadow-2xl overflow-hidden my-auto">
        {/* Header: Clean & Fast */}
        <div className="bg-gradient-to-r from-indigo-600/15 via-violet-600/10 to-emerald-600/15 border-b border-[var(--border-primary)] p-5 sm:p-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-emerald-600 text-white hv-keep-white flex items-center justify-center shadow-lg shadow-indigo-600/20 shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-[var(--text-primary)] tracking-tight">
                  {isHindi ? 'अपनी कंपनी शुरू करें' : 'Set Up Your Business'}
                </h1>
                <span className="hv-pill-emerald border text-[10px] font-bold px-2 py-0.5 rounded-full font-mono">
                  ⚡ 30s Setup
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isHindi
                  ? '30 सेकंड में विवरण भरें और तुरंत बिलिंग शुरू करें।'
                  : 'Enter 4 quick details to launch your dashboard and create your first bill.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowTallyModal(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hv-pill-emerald border font-bold text-xs shadow-sm hover:opacity-90 transition cursor-pointer shrink-0"
            title="Import from Tally Prime XML"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>{isHindi ? 'Tally XML' : 'Tally XML'}</span>
          </button>
        </div>

        {/* 1-Screen Minimal Form */}
        <form onSubmit={handleSubmit} noValidate className="p-5 sm:p-6 space-y-4">
          {formError && (
            <div className="hv-pill-rose border rounded-xl px-4 py-3 text-xs font-bold flex items-start gap-2.5 shadow-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* 1. Company / Business Name */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
              {isHindi ? '1. व्यवसाय या दुकान का नाम (Company / Shop Name) *' : '1. Business / Shop Name *'}
            </label>
            <div className="relative">
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setFormError(null);
                }}
                placeholder={
                  isHindi ? 'उदा. शर्मा जनरल स्टोर्स / भारत ट्रेडर्स' : 'e.g., Sharma General Store / Bharat Traders'
                }
                className="w-full hv-input border focus:border-indigo-500 rounded-xl pl-10 pr-4 py-3 text-sm font-semibold outline-none"
              />
              <Building2 className="w-4 h-4 text-indigo-500 absolute left-3.5 top-3.5" />
            </div>
          </div>

          {/* 1b. Industry Type (All 12 Profiles) */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
              {isHindi ? 'उद्योग का प्रकार (Industry Type) *' : 'Industry Type (Auto-Configures Modules & Defaults) *'}
            </label>
            <select
              required
              value={selectedIndustryPreset}
              onChange={(e) => {
                const nextPreset = e.target.value as IndustryPreset;
                if (!allowAllIndustryPresets && nextPreset !== 'GENERAL_RETAIL') {
                  setFormError(
                    isHindi
                      ? 'विशेष इंडस्ट्री प्रसेट के लिए Business Pro प्लान आवश्यक है।'
                      : 'Specialized industry presets require Business Pro Edition.'
                  );
                  return;
                }
                setSelectedIndustryPreset(nextPreset);
                const opt = getIndustryProfileOption(nextPreset);
                if (opt) {
                  setBusinessType(opt.defaultBusinessType);
                  setEnableRestaurantKot(opt.id === 'RESTAURANT_CAFE' || opt.id === 'HOTEL_RESORT');
                  setEnableHotelRooms(opt.id === 'HOTEL_RESORT');
                }
                setFormError(null);
              }}
              className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold outline-none cursor-pointer"
            >
              {INDUSTRY_PROFILE_OPTIONS.map((opt, idx) => (
                <option
                  key={opt.id}
                  value={opt.id}
                  disabled={!allowAllIndustryPresets && opt.id !== 'GENERAL_RETAIL'}
                >
                  {idx + 1}. {isHindi ? opt.labelHi : opt.labelEn}
                  {!allowAllIndustryPresets && opt.id !== 'GENERAL_RETAIL' ? ' (PRO)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 2. State & State Code (Crucial for CGST/SGST vs IGST) */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-indigo-500" />
                <span>{isHindi ? '2. राज्य (State & Code) *' : '2. Business State (Place of Supply) *'}</span>
              </span>
              <span className="text-[11px] font-mono font-bold text-indigo-500">
                Code: {stateCode || '23'}
              </span>
            </label>
            <select
              value={stateCode}
              required
              onChange={(e) => handleStateSelect(e.target.value)}
              className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold outline-none cursor-pointer"
            >
              <option value="">{isHindi ? '-- राज्य चुनें * --' : '-- Select State * --'}</option>
              {Object.entries(INDIAN_STATE_CODES).map(([code, label]) => (
                <option key={code} value={code}>
                  {code} - {label}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Mobile / Phone Number */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-emerald-500" />
              <span>{isHindi ? '3. मोबाइल नंबर (Phone / WhatsApp) *' : '3. Mobile Number (For Invoices & OTP) *'}</span>
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setFormError(null);
              }}
              placeholder="9876543210"
              maxLength={15}
              className="w-full hv-input border focus:border-indigo-500 rounded-xl px-4 py-2.5 text-sm font-mono outline-none"
            />
          </div>

          {/* 4. GSTIN (Optional) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-[var(--text-secondary)]">
                {isHindi ? '4. GSTIN नंबर (वैकल्पिक / यदि लागू हो)' : '4. GSTIN (Optional — Leave blank if non-GST)'}
              </label>
              <span className="text-[10px] font-medium text-[var(--text-muted)]">
                {gstin.length > 0 ? (
                  <span className="text-emerald-500 font-bold">✓ GST Registered</span>
                ) : (
                  <span>Unregistered / Retail</span>
                )}
              </span>
            </div>
            <input
              type="text"
              value={gstin}
              onChange={(e) => handleGstinChange(e.target.value)}
              placeholder="23AABCU9603R1ZM (15 Digits or leave blank)"
              maxLength={15}
              className="w-full hv-input border focus:border-indigo-500 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-mono uppercase outline-none"
            />
            <p className="text-[10px] text-[var(--text-muted)] mt-1">
              {isHindi
                ? 'यदि GST नहीं है, तो इसे खाली छोड़ दें। यह स्वतः गैर-GST / खुदरा बिलिंग मोड सेट कर देगा।'
                : 'If you do not have GST, leave blank. Bill of supply & retail invoices will be enabled.'}
            </p>
          </div>

          {/* Mobile Tally XML Link */}
          <div className="sm:hidden pt-1 flex justify-end">
            <button
              type="button"
              onClick={() => setShowTallyModal(true)}
              className="text-xs font-bold text-emerald-500 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>{isHindi ? 'Tally Prime XML से इम्पोर्ट करें' : 'Import from Tally XML'}</span>
            </button>
          </div>

          {/* Collapsible Accordion: Additional Optional Details */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowAdvancedOptions((prev) => !prev)}
              className="w-full py-2 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-between transition cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <span>{isHindi ? 'अतिरिक्त वैकल्पिक विवरण (पता, ईमेल, व्यवसाय प्रकार)' : 'Additional Optional Details (Address, Email, Business Type)'}</span>
              </span>
              {showAdvancedOptions ? (
                <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
              )}
            </button>

            {showAdvancedOptions && (
              <div className="mt-3 p-4 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] space-y-3.5 animate-in fade-in slide-in-from-top-2 duration-150">
                {/* Complete Address & City */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)]">
                    {isHindi ? 'दुकान / कार्यालय का पूरा पता' : 'Complete Registered Address'}
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={isHindi ? 'उदा. 12, न्यू मार्केट, एमजी रोड...' : 'e.g. 12, Main Market, MG Road...'}
                    className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder={isHindi ? 'शहर (City)' : 'City (e.g. Indore)'}
                      className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs outline-none"
                    />
                    <input
                      type="text"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder={isHindi ? 'पिन कोड (Pincode)' : 'Pincode (e.g. 452001)'}
                      maxLength={10}
                      className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs font-mono outline-none"
                    />
                  </div>
                </div>

                {/* Email & Website */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'ईमेल आईडी' : 'Email Address'}
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="business@example.com"
                      className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                      {isHindi ? 'वैकल्पिक फोन / WhatsApp' : 'Alternate Phone'}
                    </label>
                    <input
                      type="tel"
                      value={alternatePhone}
                      onChange={(e) => setAlternatePhone(e.target.value)}
                      placeholder="+91..."
                      className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs font-mono outline-none"
                    />
                  </div>
                </div>

                {/* Business Type */}
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1.5">
                    {isHindi ? 'व्यवसाय का प्रकार' : 'Business Mode'}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBusinessType('GENERAL');
                        setSelectedIndustryPreset('GENERAL_RETAIL');
                      }}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                        businessType === 'GENERAL' && selectedIndustryPreset === 'GENERAL_RETAIL'
                          ? 'border-indigo-500 bg-indigo-500/10'
                          : 'border-[var(--border-primary)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      <Store className="w-4 h-4 text-indigo-500 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--text-primary)] leading-tight">General Trading</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">Retail, Wholesale, GST</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!allowAllIndustryPresets) {
                          setFormError(
                            isHindi
                              ? 'ज्वेलरी व विशेष इंडस्ट्री प्रसेट के लिए Business Pro प्लान आवश्यक है।'
                              : 'Jewellery & specialized industry presets require Business Pro Edition.'
                          );
                          return;
                        }
                        setBusinessType('GENERAL');
                        setSelectedIndustryPreset('JEWELLERY_SHOWROOM');
                      }}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                        businessType === 'GENERAL' && selectedIndustryPreset === 'JEWELLERY_SHOWROOM'
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-[var(--border-primary)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Gem className="w-4 h-4 text-amber-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-primary)] leading-tight">Jewellery & Gold/Silver</div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate">HUID, Gross/Net Wt, 3% GST</div>
                        </div>
                      </div>
                      {!allowAllIndustryPresets && (
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 shrink-0">PRO</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!allowAllIndustryPresets) {
                          setFormError(
                            isHindi
                              ? 'होटल, रेस्तरां व विशेष इंडस्ट्री प्रसेट के लिए Business Pro प्लान आवश्यक है।'
                              : 'Restaurant / Hotel & specialized industry presets require Business Pro Edition.'
                          );
                          return;
                        }
                        setBusinessType('RESTAURANT');
                        setSelectedIndustryPreset('RESTAURANT_CAFE');
                        setEnableRestaurantKot(true);
                      }}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                        businessType === 'RESTAURANT'
                          ? 'border-emerald-500 bg-emerald-500/10'
                          : 'border-[var(--border-primary)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <UtensilsCrossed className="w-4 h-4 text-emerald-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-primary)] leading-tight">Restaurant / Hotel / Cafe</div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate">KOT, Tables, Hotel Rooms, 5% GST</div>
                        </div>
                      </div>
                      {!allowAllIndustryPresets && (
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 shrink-0">PRO</span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!allowAllIndustryPresets) {
                          setFormError(
                            isHindi
                              ? 'स्कूल, कॉलेज व कोचिंग प्रसेट के लिए Business Pro प्लान आवश्यक है।'
                              : 'School, College & Coaching preset requires Business Pro Edition.'
                          );
                          return;
                        }
                        setBusinessType('GENERAL');
                        setSelectedIndustryPreset('SCHOOL_COACHING');
                      }}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                        businessType === 'GENERAL' && selectedIndustryPreset === 'SCHOOL_COACHING'
                          ? 'border-sky-500 bg-sky-500/10'
                          : 'border-[var(--border-primary)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <GraduationCap className="w-4 h-4 text-sky-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-primary)] leading-tight">School, College & Coaching</div>
                          <div className="text-[10px] text-[var(--text-muted)] truncate">Fees, Installments, Class Ledger</div>
                        </div>
                      </div>
                      {!allowAllIndustryPresets && (
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 shrink-0">PRO</span>
                      )}
                    </button>
                  </div>
                  {!allowAllIndustryPresets && onUpgradePlan && (
                    <div className="mt-2 text-[11px] text-amber-500 flex items-center justify-between gap-2">
                      <span>{isHindi ? 'सभी 7 ट्रेड प्रसेट Business Pro में उपलब्ध हैं।' : 'All 7 industry presets unlock with Business Pro.'}</span>
                      <button type="button" onClick={onUpgradePlan} className="font-black underline cursor-pointer">
                        {isHindi ? 'अपग्रेड' : 'Upgrade'}
                      </button>
                    </div>
                  )}

                  {businessType === 'RESTAURANT' && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="flex items-center gap-2 p-2 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] cursor-pointer text-[11px] font-semibold">
                        <input
                          type="checkbox"
                          checked={enableRestaurantKot}
                          onChange={(e) => setEnableRestaurantKot(e.target.checked)}
                          className="w-4 h-4 accent-emerald-600 rounded"
                        />
                        <span>{isHindi ? 'रेस्टोरेंट व कैफे KOT POS' : 'Restaurant & Cafe KOT POS'}</span>
                      </label>
                      <label className="flex items-center gap-2 p-2 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] cursor-pointer text-[11px] font-semibold">
                        <input
                          type="checkbox"
                          checked={enableHotelRooms}
                          onChange={(e) => setEnableHotelRooms(e.target.checked)}
                          className="w-4 h-4 accent-indigo-600 rounded"
                        />
                        <span>{isHindi ? 'होटल रूम बुकिंग व चेक-इन' : 'Hotel Room Booking & Check-In'}</span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Financial Year Start */}
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-500" />
                    <span>{isHindi ? 'वित्तीय वर्ष प्रारंभ' : 'Financial Year'}</span>
                  </label>
                  <select
                    value={financialYearStart}
                    onChange={(e) => setFinancialYearStart(e.target.value)}
                    className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs font-semibold outline-none cursor-pointer"
                  >
                    {FY_PRESET_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Primary Submit Action */}
          <div className="pt-3 border-t border-[var(--border-primary)] space-y-2">
            <button
              type="submit"
              className="w-full min-h-[48px] py-3 px-6 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 text-white hv-keep-white font-extrabold text-sm shadow-xl shadow-indigo-600/25 active:scale-[0.98] transition transform flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {isHindi ? '🚀 कंपनी बनाएं और डैशबोर्ड खोलें' : '🚀 Create Company & Open Dashboard'}
              </span>
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>
                {isHindi
                  ? 'सभी विवरण बाद में सेटिंग्स से कभी भी बदले जा सकते हैं।'
                  : 'You can update bank, logo & print terms anytime in Settings.'}
              </span>
            </div>
          </div>
        </form>
      </div>

      {/* Embedded Tally XML Importer Modal */}
      {showTallyModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="w-full max-w-4xl bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-3.5 bg-[var(--bg-elevated)] border-b border-[var(--border-primary)] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <FileCode2 className="w-5 h-5 text-emerald-500" />
                <h2 className="text-sm font-extrabold text-[var(--text-primary)]">
                  {isHindi ? 'Tally Prime / ERP 9 XML से कंपनी इम्पोर्ट करें' : 'Import Company & Vouchers from Tally XML'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowTallyModal(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto flex-1">
              <TallyXmlImporter
                data={data}
                isHindi={isHindi}
                onImportTallyData={handleTallyCommitted}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
