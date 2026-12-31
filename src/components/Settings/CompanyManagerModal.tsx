import React, { useState } from 'react';
import {
  Building2,
  Plus,
  CheckCircle2,
  X,
  Calendar,
  Landmark,
  ArrowRightLeft,
  ShieldCheck,
  Trash2,
  Repeat,
  Globe,
  SlidersHorizontal,
  Upload,
  PenTool,
  Image as ImageIcon,
  AlertTriangle,
  Rocket,
  RefreshCw,
} from 'lucide-react';
import {
  BusinessType,
  CompanyDetails,
  CompanyGstRegistrationType,
  Currency,
  NumberFormatMode,
  AppData,
  UserRole,
} from '../../types';
import { INDIAN_STATE_CODES } from '../../utils/gstin';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import {
  COUNTRY_PRESETS,
  CURRENCY_OPTIONS,
  getCompanyRegistrationLabel,
  getSafeCompanyDisplayName,
  resolveCompanyTaxProfile,
  validateMandatoryCompanyProfile,
} from '../../utils/companyProfile';
import { formatCurrency } from '../../utils/storage';
import {
  DEFAULT_APP_CONFIG,
  INDUSTRY_PROFILE_OPTIONS,
  IndustryPreset,
  applyIndustryPreset,
  getIndustryProfileOption,
} from '../../utils/appConfig';
import {
  DEFAULT_DEMO_COMPANY_DETAILS,
  SELLER_DEMO_INDUSTRY_OPTIONS,
  SellerDemoIndustry,
} from '../../utils/demoSandbox';

interface CompanyManagerModalProps {
  data: AppData;
  isHindi: boolean;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  onSwitchCompany: (company: CompanyDetails) => void;
  onCreateNewCompany: (newCompany: CompanyDetails) => void;
  onDeleteCompany?: (companyId: string) => void;
  onResetSoleCompany?: () => void;
  onResetToCleanMasterProfile?: () => void;
  onResetDemoCompany?: (company: CompanyDetails) => void;
  onOpenQuickIndustryDemo?: () => void;
  onShiftFinancialYear?: (newFYStart: string) => void;
  allowMultiCompany?: boolean;
  maxCompanies?: number;
  isSuperAdmin?: boolean;
  onUpgradePlan?: () => void;
  onClose: () => void;
}

export const CompanyManagerModal: React.FC<CompanyManagerModalProps> = ({
  data,
  isHindi,
  activeUserRole = 'ADMIN',
  permissions,
  onSwitchCompany,
  onCreateNewCompany,
  onDeleteCompany,
  onResetSoleCompany,
  onResetToCleanMasterProfile,
  onResetDemoCompany,
  onOpenQuickIndustryDemo,
  onShiftFinancialYear,
  allowMultiCompany = true,
  maxCompanies = Infinity,
  isSuperAdmin = false,
  onUpgradePlan,
  onClose,
}) => {
  const rbac = permissions || getRolePermissions(normalizeUserRole(activeUserRole));
  const [activeTab, setActiveTab] = useState<'LIST' | 'CREATE' | 'SHIFT_FY'>('LIST');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmMasterReset, setConfirmMasterReset] = useState(false);

  // Next FY default calculation (e.g. 2027-04-01)
  const currentFYYear = Number((data.company.financialYearStart || '2026-04-01').split('-')[0]) || 2026;
  const nextFYStartDefault = `${currentFYYear + 1}-04-01`;
  const [shiftFyStart, setShiftFyStart] = useState(nextFYStartDefault);

  // Existing Companies List or Default (normalized with stable IDs)
  const currentCompanies: CompanyDetails[] = (
    data.companiesList && data.companiesList.length > 0
      ? data.companiesList
      : [{ ...data.company, id: data.company.id || 'cmp_1' }]
  ).map((c, idx) => ({
    ...c,
    id: c.id && String(c.id).trim() ? String(c.id).trim() : (idx === 0 ? (data.company.id || 'cmp_1') : `cmp_${idx + 1}`),
  }));

  // New Company Form State
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [country, setCountry] = useState('India');
  const [currency, setCurrency] = useState<Currency>('INR');
  const [numberFormat, setNumberFormat] = useState<NumberFormatMode>('INDIAN');
  const [businessType, setBusinessType] = useState<BusinessType>('GENERAL');
  const [industryPreset, setIndustryPreset] = useState<IndustryPreset | ''>('');

  // Statutory & Feature Toggles
  const [gstEnabled, setGstEnabled] = useState<boolean>(true);
  const [gstRegistrationType, setGstRegistrationType] = useState<CompanyGstRegistrationType>('REGULAR');
  const [compositionTaxRate, setCompositionTaxRate] = useState<number>(1);
  const [cessEnabled, setCessEnabled] = useState<boolean>(false);
  const [ewayBillEnabled, setEwayBillEnabled] = useState<boolean>(true);
  const [tdsTcsEnabled, setTdsTcsEnabled] = useState<boolean>(true);
  const [batchGodownEnabled, setBatchGodownEnabled] = useState<boolean>(false);
  const [isDemoCompany, setIsDemoCompany] = useState<boolean>(false);
  const [demoWithGst, setDemoWithGst] = useState<boolean>(false);
  const [demoIndustryPreset, setDemoIndustryPreset] = useState<SellerDemoIndustry>('GENERAL_RETAIL');

  const applyDemoDefaults = (
    enabled: boolean,
    withGst: boolean,
    preset: SellerDemoIndustry
  ) => {
    setIsDemoCompany(enabled);
    setDemoWithGst(withGst);
    setDemoIndustryPreset(preset);
    if (!enabled) return;
    setName('HisabVeda Infotech');
    setTagline(DEFAULT_DEMO_COMPANY_DETAILS.tagline);
    setCountry('India');
    setCurrency('INR');
    setNumberFormat('INDIAN');
    setBusinessType('GENERAL');
    setIndustryPreset(preset);
    setAddress('A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh');
    setCity('Bhopal');
    setPincode('462047');
    setState('Madhya Pradesh');
    setStateCode('23');
    setPhone('+91 81099 55303');
    setEmail('support@hisabveda.com');
    setGstEnabled(withGst);
    setGstRegistrationType(withGst ? 'REGULAR' : 'UNREGISTERED');
    setGstin(withGst ? DEFAULT_DEMO_COMPANY_DETAILS.sampleMpGstin : '');
    setPan(withGst ? DEFAULT_DEMO_COMPANY_DETAILS.sampleMpPan : '');
    setEwayBillEnabled(true);
    setBatchGodownEnabled(preset === 'MEDICAL_PHARMACY' || preset === 'GENERAL_RETAIL');
  };

  const [financialYearStart, setFinancialYearStart] = useState('2026-04-01');
  const [booksBeginningFrom, setBooksBeginningFrom] = useState('2026-04-01');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [alternatePhone, setAlternatePhone] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [state, setState] = useState('');
  const [stateCode, setStateCode] = useState('');

  // Bank & UPI
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [branch, setBranch] = useState('');
  const [upiId, setUpiId] = useState('');

  // Branding: Logo & Signature
  const [logoUrl, setLogoUrl] = useState('');
  const [signatureUrl, setSignatureUrl] = useState('');
  const [authorizedSignatory, setAuthorizedSignatory] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  const isIndia = country.trim().toLowerCase() === 'india';

  const handleCountryChange = (nextCountry: string) => {
    setCountry(nextCountry);
    setCreateError(null);
    const preset = COUNTRY_PRESETS.find((p) => p.country === nextCountry);
    if (preset) {
      setCurrency(preset.currency);
      setNumberFormat(preset.numberFormat);
      setGstEnabled(preset.defaultGstEnabled);
      setGstRegistrationType(preset.defaultGstType);
      const indiaSelected = nextCountry.toLowerCase() === 'india';
      setEwayBillEnabled(indiaSelected && preset.defaultGstEnabled);
      setTdsTcsEnabled(indiaSelected);
      if (!preset.defaultGstEnabled) setGstin('');
      if (!indiaSelected) {
        setState('');
        setStateCode('');
        setCessEnabled(false);
      }
    }
  };

  const handleToggleGst = (enabled: boolean) => {
    setGstEnabled(enabled);
    setCreateError(null);
    if (!enabled) {
      setGstRegistrationType('UNREGISTERED');
      setGstin('');
      setCessEnabled(false);
      setEwayBillEnabled(false);
    } else {
      setGstRegistrationType((prev) => (prev === 'UNREGISTERED' ? 'REGULAR' : prev));
      if (isIndia) setEwayBillEnabled(true);
    }
  };

  const handleRegTypeChange = (nextType: CompanyGstRegistrationType) => {
    setGstRegistrationType(nextType);
    setCreateError(null);
    if (nextType === 'UNREGISTERED') {
      setGstEnabled(false);
      setGstin('');
      setCessEnabled(false);
      setEwayBillEnabled(false);
    } else {
      setGstEnabled(true);
      if (nextType === 'COMPOSITION') {
        setCessEnabled(false);
      }
    }
  };

  const handleIndustryPresetChange = (rawPreset: string) => {
    const nextPreset = rawPreset as IndustryPreset | '';
    setIndustryPreset(nextPreset);
    setCreateError(null);
    if (!nextPreset || nextPreset === 'CUSTOM') {
      if (nextPreset === 'CUSTOM') {
        setBusinessType('GENERAL');
      }
      return;
    }

    const opt = getIndustryProfileOption(nextPreset);
    if (!opt) return;

    const resolvedBusinessType: BusinessType =
      nextPreset === 'RESTAURANT_CAFE' ||
      nextPreset === 'HOTEL_RESORT' ||
      opt.defaultBusinessType === 'RESTAURANT'
        ? 'RESTAURANT'
        : 'GENERAL';
    setBusinessType(resolvedBusinessType);
    setBatchGodownEnabled(opt.defaultBatchGodown);

    if (isIndia) {
      if (!opt.defaultGstEnabled) {
        setGstEnabled(false);
        setGstRegistrationType('UNREGISTERED');
        setGstin('');
        setCessEnabled(false);
        setEwayBillEnabled(false);
      } else {
        setGstEnabled(true);
        setGstRegistrationType((prev) => (prev === 'UNREGISTERED' ? 'REGULAR' : prev));
        setEwayBillEnabled(applyIndustryPreset(DEFAULT_APP_CONFIG, nextPreset).enableEwayBillEinvoice);
      }
    }
  };

  const handleImageFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void,
    maxMb = 2
  ) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > maxMb * 1024 * 1024) {
      setUploadError(
        isHindi
          ? `फ़ाइल का आकार ${maxMb}MB से कम होना चाहिए।`
          : `Image file size must be under ${maxMb}MB.`
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setter(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const resetForm = () => {
    setName('');
    setTagline('');
    setCountry('India');
    setCurrency('INR');
    setNumberFormat('INDIAN');
    setBusinessType('GENERAL');
    setIndustryPreset('');
    setGstEnabled(true);
    setGstRegistrationType('REGULAR');
    setCompositionTaxRate(1);
    setCessEnabled(false);
    setEwayBillEnabled(true);
    setTdsTcsEnabled(true);
    setBatchGodownEnabled(false);
    setFinancialYearStart('2026-04-01');
    setBooksBeginningFrom('2026-04-01');
    setGstin('');
    setPan('');
    setEmail('');
    setPhone('');
    setAlternatePhone('');
    setWhatsappNumber('');
    setWebsite('');
    setAddress('');
    setCity('');
    setPincode('');
    setState('');
    setStateCode('');
    setAccountHolderName('');
    setBankName('');
    setAccountNumber('');
    setIfscCode('');
    setBranch('');
    setUpiId('');
    setLogoUrl('');
    setSignatureUrl('');
    setAuthorizedSignatory('');
    setUploadError(null);
    setCreateError(null);
    setIsDemoCompany(false);
    setDemoWithGst(false);
    setDemoIndustryPreset('GENERAL_RETAIL');
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rbac.canManageCompanies) return;
    setCreateError(null);

    if (!industryPreset) {
      setCreateError(
        isHindi
          ? 'मॉड्यूल और डिफ़ॉल्ट सेटिंग्स ऑटो-कॉन्फ़िगर करने के लिए कृपया Industry Type * चुनें।'
          : 'Please select an Industry Type * to auto-configure active modules, units, and F12 settings.'
      );
      return;
    }

    if (!financialYearStart || !booksBeginningFrom) {
      setCreateError(
        isHindi
          ? 'वित्तीय वर्ष और खाता प्रारंभ तिथि आवश्यक है।'
          : 'Financial Year Start and Books Beginning dates are required.'
      );
      return;
    }

    const effectiveRegType: CompanyGstRegistrationType = gstEnabled
      ? gstRegistrationType
      : 'UNREGISTERED';
    const isUnregistered = !gstEnabled || effectiveRegType === 'UNREGISTERED';
    const cleanGstin = isUnregistered ? '' : gstin.trim().toUpperCase();

    const candidateCompany: CompanyDetails = {
      id: 'cmp_' + Date.now(),
      name: name.trim(),
      tagline: tagline.trim(),
      country,
      currency,
      numberFormat,
      businessType,
      industryPreset,
      industryType: industryPreset,
      isConfigured: true,
      gstEnabled: !isUnregistered,
      gstRegistrationType: effectiveRegType,
      compositionTaxRate: effectiveRegType === 'COMPOSITION' ? Number(compositionTaxRate) || 1 : 1,
      cessEnabled: !isUnregistered && (effectiveRegType === 'REGULAR' || effectiveRegType === 'SEZ_EXPORT') ? cessEnabled : false,
      ewayBillEnabled: !isUnregistered ? ewayBillEnabled : false,
      tdsTcsEnabled,
      batchGodownEnabled,
      gstin: cleanGstin,
      pan: pan.trim().toUpperCase(),
      email: email.trim(),
      phone: phone.trim(),
      alternatePhone: alternatePhone.trim(),
      whatsappNumber: whatsappNumber.trim() || alternatePhone.trim(),
      website: website.trim(),
      address: address.trim(),
      city: city.trim() || undefined,
      pincode: pincode.trim() || undefined,
      state: isIndia ? (INDIAN_STATE_CODES[stateCode] || state.trim()) : state.trim(),
      stateCode: isIndia ? stateCode : '',
      accountHolderName: accountHolderName.trim() || undefined,
      bankName: bankName.trim(),
      accountNumber: accountNumber.trim(),
      ifscCode: ifscCode.trim().toUpperCase(),
      branch: branch.trim(),
      upiId: upiId.trim(),
      logoUrl: logoUrl || undefined,
      signatureUrl: signatureUrl || undefined,
      authorizedSignatory: authorizedSignatory.trim() || undefined,
      terms: 'Thank you for your business.',
      financialYearStart,
      booksBeginningFrom,
      ...(isSuperAdmin && isDemoCompany
        ? {
            isDemoCompany: true,
            demoIndustryPreset,
          }
        : {}),
    };

    const validation = validateMandatoryCompanyProfile(candidateCompany, isHindi);
    if (!validation.isValid) {
      setCreateError(validation.error || 'Please fill in all mandatory company details.');
      return;
    }

    const effectivePan =
      pan.trim().toUpperCase() ||
      (validation.cleanGstin.length >= 12 ? validation.cleanGstin.slice(2, 12) : '');

    onCreateNewCompany({
      ...candidateCompany,
      gstin: validation.cleanGstin,
      pan: effectivePan,
      state: validation.normalizedStateName,
      stateCode: validation.normalizedStateCode,
    });
    resetForm();
    onClose();
  };

  const renderToggleRow = (
    checked: boolean,
    onChange: (next: boolean) => void,
    title: string,
    desc: string,
    disabled = false
  ) => (
    <label
      className={`flex items-start justify-between gap-3 p-3 rounded-xl border transition ${
        disabled
          ? 'bg-[var(--bg-elevated)] border-[var(--border-primary)] opacity-55 cursor-not-allowed'
          : checked
          ? 'hv-pill-indigo cursor-pointer'
          : 'bg-[var(--bg-elevated)] border-[var(--border-primary)] hover:border-[var(--border-subtle)] cursor-pointer'
      }`}
    >
      <div className="min-w-0">
        <div className="font-bold text-[var(--text-primary)] text-xs">{title}</div>
        <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">{desc}</div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 w-4 h-4 accent-indigo-500 rounded shrink-0 cursor-pointer"
      />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto animate-fadeIn">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-5 md:p-6 text-[var(--text-primary)] space-y-5 shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 hv-pill-indigo border rounded-xl">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {isHindi ? 'कंपनी एवं वित्तीय वर्ष प्रबंधन (Multi-Company & FY)' : 'Company & Financial Year Management'}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi
                  ? 'GST Regular, Composition, Non-GST या International कंपनियाँ अलग-अलग मुद्रा व नियमों के साथ बनाएं'
                  : 'Create GST Regular, Composition, Non-GST, or International companies with custom currency & features'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 overflow-x-auto flex-nowrap w-full max-w-full bg-[var(--bg-elevated)] p-1.5 rounded-2xl border border-[var(--border-primary)] text-xs font-bold shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('LIST')}
            className={`shrink-0 flex-1 min-w-max px-3.5 py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'LIST'
                ? 'bg-indigo-600 text-white hv-keep-white shadow-md shadow-indigo-600/30'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>{isHindi ? 'कंपनियाँ' : 'Companies'} ({currentCompanies.length})</span>
          </button>

          {rbac.canManageCompanies && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('CREATE')}
                className={`shrink-0 flex-1 min-w-max px-3.5 py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'CREATE'
                    ? 'bg-amber-600 text-white hv-keep-white shadow-md shadow-amber-600/30'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>{isHindi ? 'नई कंपनी बनाएं' : 'Create Company'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('SHIFT_FY')}
                className={`shrink-0 flex-1 min-w-max px-3.5 py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  activeTab === 'SHIFT_FY'
                    ? 'bg-emerald-600 text-white hv-keep-white shadow-md shadow-emerald-600/30'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Repeat className="w-3.5 h-3.5 shrink-0" />
                <span>{isHindi ? 'नया वित्तीय वर्ष (Shift FY)' : 'Shift FY / Carry Forward'}</span>
              </button>
            </>
          )}
        </div>

        {/* TAB 1: Existing Companies */}
        {activeTab === 'LIST' && (
          <div className="space-y-3">
            {/* 1-Click Clean Master Profile Consolidation Banner */}
            {(onResetToCleanMasterProfile || onResetSoleCompany) && rbac.canManageCompanies && (
              <div className="p-3.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 flex flex-col gap-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="font-extrabold text-xs text-[var(--text-primary)]">
                        {isHindi
                          ? 'सिंगल क्लीन मास्टर प्रोफाइल (HisabVeda Infotech)'
                          : 'Master Profile Consolidation (HisabVeda Infotech)'}
                      </span>
                      {currentCompanies.length > 1 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-500 border border-amber-500/30 text-[10px] font-bold">
                          {currentCompanies.length - 1} Extra Profile(s)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                      {isHindi
                        ? 'सभी डुप्लिकेट टेस्ट कंपनियाँ हटाएँ और केवल एक साफ़ HisabVeda Infotech (भोपाल, MP-23, Unregistered) रखें।'
                        : 'Remove extra/duplicate test companies & keep only ONE clean HisabVeda Infotech (Bhopal, MP-23, Unregistered) with Tax Invoice, POS & e-Way tools enabled.'}
                    </p>
                  </div>

                  {!confirmMasterReset && (
                    <button
                      type="button"
                      onClick={() => setConfirmMasterReset(true)}
                      className="shrink-0 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-md transition cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {isHindi
                          ? 'क्लीन मास्टर प्रोफाइल रीसेट'
                          : 'Reset to Clean Master Profile'}
                      </span>
                    </button>
                  )}
                </div>

                {confirmMasterReset && (
                  <div className="pt-2 border-t border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--text-primary)] font-semibold">
                      {isHindi
                        ? 'सभी डुप्लिकेट कंपनियाँ/डेमो डेटा हटाकर एक साफ़ HisabVeda Infotech (भोपाल, MP-23) सेट करें?'
                        : 'Consolidate all duplicate/test companies into one clean HisabVeda Infotech (Bhopal, MP-23, Unregistered) profile?'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0 justify-end">
                      <button
                        type="button"
                        onClick={() => setConfirmMasterReset(false)}
                        className="px-3 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold cursor-pointer"
                      >
                        {isHindi ? 'रद्द करें' : 'Cancel'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmMasterReset(false);
                          if (onResetToCleanMasterProfile) {
                            onResetToCleanMasterProfile();
                          } else if (onResetSoleCompany) {
                            onResetSoleCompany();
                          }
                          onClose();
                        }}
                        className="px-3.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold cursor-pointer"
                      >
                        {isHindi ? 'हाँ, मास्टर प्रोफाइल लागू करें' : 'Yes, Reset to Master Profile'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs text-[var(--text-muted)]">
                {isHindi
                  ? 'जिस कंपनी में कार्य करना चाहते हैं, उसे चुनें या पुरानी कंपनी हटाएं:'
                  : 'Select active company profile to work on or delete unused old profiles:'}
              </div>

              {isSuperAdmin && onOpenQuickIndustryDemo && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenQuickIndustryDemo();
                  }}
                  className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition cursor-pointer whitespace-nowrap"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  <span>{isHindi ? '12-इंडस्ट्री डेमो मोड स्विच' : 'Switch 12-Industry Demo Mode'}</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {currentCompanies.map((cmp) => {
                const normalizedCmpId = cmp.id && String(cmp.id).trim() ? String(cmp.id).trim() : '';
                const cmpKey = normalizedCmpId || cmp.name;
                const cmpProfile = resolveCompanyTaxProfile(cmp);
                const isActive =
                  normalizedCmpId && data.company.id
                    ? normalizedCmpId === String(data.company.id).trim()
                    : cmp.name === data.company.name;
                const isConfirming = confirmDeleteId === cmpKey;
                return (
                  <div
                    key={cmpKey}
                    className={`p-4 rounded-xl border transition space-y-3 ${
                      isActive
                        ? 'hv-pill-indigo shadow-md'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-primary)] hover:bg-[var(--hover-surface)]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-bold text-[var(--text-primary)] text-sm">
                            {getSafeCompanyDisplayName(cmp, isHindi ? 'नाम रहित कंपनी' : 'Unnamed Company')}
                          </h4>
                          {cmp.isDemoCompany && (
                            <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-2 py-0.5 rounded-md tracking-wide shadow-sm">
                              [DEMO]
                            </span>
                          )}
                          {isActive && (
                            <span className="hv-pill-emerald border text-[11px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Active</span>
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md border ${
                              cmpProfile.isNonGst ? 'hv-pill-amber' : 'hv-pill-indigo'
                            }`}
                          >
                            {cmpProfile.country} • {cmpProfile.currency} • {getCompanyRegistrationLabel(cmp, isHindi)}
                          </span>
                        </div>

                        <div className="text-xs text-[var(--text-muted)] flex flex-wrap gap-x-4 gap-y-1 font-mono">
                          <span>
                            Tax ID / GSTIN:{' '}
                            <span className="text-[var(--text-primary)]">
                              {cmpProfile.isNonGst ? 'Unregistered Dealer' : cmp.gstin || 'Pending'}
                            </span>
                          </span>
                          <span>
                            State / Region:{' '}
                            <span className="text-[var(--text-primary)]">
                              {cmp.state || 'N/A'}
                              {cmp.stateCode ? ` (${cmp.stateCode})` : ''}
                            </span>
                          </span>
                        </div>

                        <div className="text-[11px] text-amber-500 font-mono flex items-center gap-3 pt-1">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            FY Start: <strong className="text-[var(--text-primary)]">{cmp.financialYearStart || '2026-04-01'}</strong>
                          </span>
                          <span className="flex items-center gap-1">
                            Books Start: <strong className="text-[var(--text-primary)]">{cmp.booksBeginningFrom || '2026-04-01'}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchCompany({ ...cmp, id: normalizedCmpId || cmpKey });
                              onClose();
                            }}
                            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 shadow cursor-pointer whitespace-nowrap"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>{isHindi ? 'स्विच करें' : 'Switch Active'}</span>
                          </button>
                        )}

                        {isSuperAdmin && cmp.isDemoCompany && onResetDemoCompany && !isConfirming && (
                          <button
                            type="button"
                            onClick={() => onResetDemoCompany({ ...cmp, id: normalizedCmpId || cmpKey })}
                            className="px-3 py-2 border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 rounded-xl transition text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            title={isHindi ? 'डेमो डेटा रीसेट करें' : 'Reset Demo Company to fresh sample data'}
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>{isHindi ? 'रीसेट डेमो' : 'Reset Demo'}</span>
                          </button>
                        )}

                        {rbac.canManageCompanies && (onDeleteCompany || onResetSoleCompany) && !isConfirming && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(cmpKey)}
                            className="px-3 py-2 hv-pill-rose border rounded-xl transition text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            title={isHindi ? 'कंपनी डिलीट करें' : 'Delete Company Profile'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>
                              {cmp.isDemoCompany
                                ? (isHindi ? 'डिलीट डेमो' : 'Delete Demo')
                                : currentCompanies.length > 1
                                ? (isHindi ? 'कंपनी डिलीट' : 'Delete')
                                : (isHindi ? 'डिलीट / साफ़ करें' : 'Delete / Clear')}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {rbac.canManageCompanies && isConfirming && (onDeleteCompany || onResetSoleCompany) && (
                      <div className="hv-pill-rose border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <span>
                          {currentCompanies.length > 1
                            ? isHindi
                              ? `क्या आप "${cmp.name}" और इसका सारा डेटा स्थायी रूप से हटाना चाहते हैं?`
                              : `Permanently delete "${cmp.name}" and its company data?`
                            : isHindi
                            ? `यह एकमात्र सक्रिय कंपनी "${cmp.name}" है। डिलीट करने पर इसके सभी बिल/वाउचर/पार्टी हट जाएँगे और एक साफ़ खाली कंपनी बन जाएगी। जारी रखें?`
                            : `This is your only company "${cmp.name}". Deleting it wipes all bills, vouchers & parties and resets to a fresh empty company. Proceed?`}
                        </span>
                        <div className="flex items-center gap-2 shrink-0 justify-end">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-3 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold cursor-pointer"
                          >
                            {isHindi ? 'रद्द करें' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              if (currentCompanies.length > 1 && onDeleteCompany) {
                                onDeleteCompany(normalizedCmpId || cmpKey);
                              } else if (onResetSoleCompany) {
                                onResetSoleCompany();
                                onClose();
                              }
                            }}
                            className="px-3.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-extrabold cursor-pointer"
                          >
                            {currentCompanies.length > 1
                              ? (isHindi ? 'हाँ, कंपनी डिलीट करें' : 'Yes, Delete Company')
                              : (isHindi ? 'हाँ, डिलीट व साफ़ करें' : 'Yes, Delete & Clear')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: Create New Company */}
        {activeTab === 'CREATE' && rbac.canManageCompanies && !allowMultiCompany && currentCompanies.length >= maxCompanies && (
          <div className="hv-pill-amber border rounded-2xl p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl hv-surface border border-amber-500/40 flex items-center justify-center mx-auto text-amber-500">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h4 className="text-sm font-extrabold text-[var(--text-primary)]">
              {isHindi
                ? 'स्टार्टर एडिशन में केवल 1 कंपनी प्रोफ़ाइल अनुमत है'
                : 'Starter Edition Limit: 1 Company Profile'}
            </h4>
            <p className="text-xs text-[var(--text-secondary)] max-w-lg mx-auto leading-relaxed">
              {isHindi
                ? 'असीमित कंपनियाँ एवं मल्टी-ब्रांच अकाउंटिंग के लिए Business Pro Edition या CA & Enterprise Suite में अपग्रेड करें।'
                : 'Upgrade to Business Pro Edition or CA & Enterprise Suite to create Unlimited Companies & Client Books.'}
            </p>
            {onUpgradePlan && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onUpgradePlan();
                }}
                className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs px-5 py-2.5 rounded-xl shadow transition cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isHindi ? 'लाइसेंस अपग्रेड / एक्टिवेट करें' : 'Upgrade / Activate License'}</span>
              </button>
            )}
          </div>
        )}

        {activeTab === 'CREATE' && rbac.canManageCompanies && (allowMultiCompany || currentCompanies.length < maxCompanies) && (
          <form onSubmit={handleCreateSubmit} noValidate className="space-y-4 text-xs animate-fadeIn">
            {createError && (
              <div className="hv-pill-rose border rounded-xl px-4 py-3 text-xs font-bold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{createError}</span>
              </div>
            )}

            {/* Super-Admin / Software Seller Exclusive Isolated [DEMO] Sandbox Toggle */}
            {isSuperAdmin && (
              <div className="p-4 rounded-xl border border-amber-500/45 bg-amber-500/10 space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDemoCompany}
                    onChange={(e) => applyDemoDefaults(e.target.checked, demoWithGst, demoIndustryPreset)}
                    className="mt-0.5 w-4 h-4 accent-amber-500 rounded cursor-pointer"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-xs text-[var(--text-primary)]">
                        {isHindi
                          ? 'डेमो कंपनी के रूप में चिह्नित करें (Seller Demo Mode)'
                          : 'Mark as Demo Company (Seller Demo Mode)'}
                      </span>
                      <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded">
                        [DEMO]
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                      {isHindi
                        ? 'डेटा 100% अलग सैंडबॉक्स (hv_demo_sandbox_) में सेव होगा। असली ग्राहक डेटा या क्लाउड में मिक्स नहीं होगा।'
                        : 'Stores all data in an isolated sandbox (hv_demo_sandbox_) so real production books and cloud data are never touched.'}
                    </p>
                  </div>
                </label>

                {isDemoCompany && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-amber-500/30">
                    <div>
                      <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                        {isHindi ? 'डेमो उद्योग डेटासेट चुनें' : 'Demo Industry Sample Data'}
                      </label>
                      <select
                        value={demoIndustryPreset}
                        onChange={(e) => applyDemoDefaults(true, demoWithGst, e.target.value as SellerDemoIndustry)}
                        className="w-full hv-input border rounded-xl p-2 text-xs font-bold"
                      >
                        {SELLER_DEMO_INDUSTRY_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {isHindi ? opt.labelHi : opt.labelEn}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-end">
                      <label className="w-full flex items-center gap-2 p-2.5 rounded-xl border border-amber-500/35 bg-[var(--bg-surface)] cursor-pointer text-[11px] font-bold text-[var(--text-primary)]">
                        <input
                          type="checkbox"
                          checked={demoWithGst}
                          onChange={(e) => applyDemoDefaults(true, e.target.checked, demoIndustryPreset)}
                          className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                        />
                        <span>
                          {isHindi
                            ? 'MP (23) सैंपल GSTIN चालू करें'
                            : 'Enable Sample MP (23) GSTIN'}
                        </span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 1. Country, Currency & Number Formatting */}
            <div className="p-4 hv-pill-indigo border rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold flex items-center gap-2 text-xs uppercase tracking-wider">
                  <Globe className="w-4 h-4" />
                  <span>
                    {isHindi
                      ? 'देश, मुद्रा एवं संख्या प्रारूप (Country, Currency & Formatting)'
                      : 'Country, Currency & Number Format'}
                  </span>
                </h4>
                <span className="font-mono text-xs text-emerald-500 tabular-nums">
                  {isHindi ? 'प्रीव्यू: ' : 'Preview: '}
                  <strong>{formatCurrency(1234567.5, currency, numberFormat)}</strong>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'देश (Country)' : 'Country'}
                  </label>
                  <select
                    value={country}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    className="w-full hv-input border rounded-xl p-2.5 font-semibold focus:border-indigo-500 outline-none"
                  >
                    {COUNTRY_PRESETS.map((p) => (
                      <option key={p.country} value={p.country}>
                        {p.country}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'मुद्रा (Currency)' : 'Currency'}
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as Currency)}
                    className="w-full hv-input border rounded-xl p-2.5 text-amber-500 font-bold focus:border-indigo-500 outline-none"
                  >
                    {CURRENCY_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'नंबर फॉर्मेट (Number System)' : 'Number Format System'}
                  </label>
                  <select
                    value={numberFormat}
                    onChange={(e) => setNumberFormat(e.target.value as NumberFormatMode)}
                    className="w-full hv-input border rounded-xl p-2.5 font-semibold focus:border-indigo-500 outline-none"
                  >
                    <option value="INDIAN">Indian Lakhs / Crores (12,34,567.50)</option>
                    <option value="INTERNATIONAL">International Millions (1,234,567.50)</option>
                  </select>
                </div>
              </div>

              <div className="pt-1 space-y-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi
                      ? 'उद्योग का प्रकार / इंडस्ट्री प्रोफ़ाइल (Industry Type) *'
                      : 'Industry Type (Auto-Configures Modules, Units & F12 Settings) *'}
                  </label>
                  <select
                    required
                    value={industryPreset}
                    onChange={(e) => handleIndustryPresetChange(e.target.value)}
                    className={`w-full hv-input border rounded-xl p-2.5 font-bold focus:border-indigo-500 outline-none cursor-pointer ${
                      !industryPreset ? 'border-amber-500/60' : ''
                    }`}
                  >
                    <option value="">
                      {isHindi ? '-- उद्योग चुनें (Industry Type चुनना अनिवार्य है) * --' : '-- Select Industry Type * --'}
                    </option>
                    {INDUSTRY_PROFILE_OPTIONS.map((opt, idx) => (
                      <option key={opt.id} value={opt.id}>
                        {idx + 1}. {isHindi ? `${opt.labelHi} (${opt.labelEn})` : opt.labelEn}
                      </option>
                    ))}
                  </select>
                  {industryPreset && getIndustryProfileOption(industryPreset) && (
                    <p className="mt-1.5 text-[11px] font-semibold text-emerald-500 flex flex-wrap items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isHindi
                          ? `ऑटो-सेटअप: ${getIndustryProfileOption(industryPreset)?.summaryHi} • डिफ़ॉल्ट यूनिट: ${getIndustryProfileOption(industryPreset)?.defaultUnit}`
                          : `Auto-Setup: ${getIndustryProfileOption(industryPreset)?.summaryEn} • Default Unit: ${getIndustryProfileOption(industryPreset)?.defaultUnit}`}
                      </span>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'व्यवसाय का प्रकार (Business Type / Mode)' : 'Business Type / Mode'}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setBusinessType('GENERAL')}
                      className={`py-2.5 px-3 rounded-xl border text-left font-bold transition cursor-pointer ${
                        businessType === 'GENERAL'
                          ? 'hv-pill-indigo border-indigo-500'
                          : 'hv-surface border-[var(--border-primary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {isHindi ? 'जनरल ट्रेडिंग / सेवाएँ (General Trading)' : 'General Trading / Wholesale / Services'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBusinessType('RESTAURANT')}
                      className={`py-2.5 px-3 rounded-xl border text-left font-bold transition cursor-pointer ${
                        businessType === 'RESTAURANT'
                          ? 'hv-pill-emerald border-emerald-500'
                          : 'hv-surface border-[var(--border-primary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {isHindi ? 'होटल एवं रेस्टोरेंट (Restaurant POS & KOT)' : 'Hotel & Restaurant (Table POS & KOT Mode)'}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Tax Registration Type & Statutory Toggles */}
            <div className="p-4 bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-[var(--text-primary)] flex items-center gap-2 text-xs uppercase tracking-wider">
                  <SlidersHorizontal className="w-4 h-4 text-amber-500" />
                  <span>
                    {isHindi
                      ? 'GST पंजीकरण प्रकार एवं वैधानिक विकल्प (Statutory & Feature Toggles)'
                      : 'Tax Registration Type & Feature Switches'}
                  </span>
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'जीएसटी सक्षम करें (Enable GST)' : 'Enable GST'}
                  </label>
                  <div className="grid grid-cols-2 gap-1 bg-[var(--bg-surface)] p-1 rounded-xl border border-[var(--border-primary)]">
                    <button
                      type="button"
                      onClick={() => handleToggleGst(true)}
                      className={`py-2 rounded-lg font-bold transition cursor-pointer ${
                        gstEnabled ? 'bg-emerald-600 text-white hv-keep-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {isHindi ? 'हाँ (Yes)' : 'Yes (GST On)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleGst(false)}
                      className={`py-2 rounded-lg font-bold transition cursor-pointer ${
                        !gstEnabled ? 'bg-amber-600 text-white hv-keep-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {isHindi ? 'नहीं (Non-GST)' : 'No (Non-GST)'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'पंजीकरण प्रकार (Registration Type)' : 'Registration Type'}
                  </label>
                  <select
                    value={gstEnabled ? (gstRegistrationType === 'UNREGISTERED' ? 'REGULAR' : gstRegistrationType) : 'UNREGISTERED'}
                    onChange={(e) => handleRegTypeChange(e.target.value as CompanyGstRegistrationType)}
                    className="w-full hv-input border rounded-xl p-2.5 font-semibold focus:border-indigo-500 outline-none"
                  >
                    <option value="REGULAR">Registered - Regular (Tax Invoice)</option>
                    <option value="COMPOSITION">Registered - Composition Dealer (Bill of Supply)</option>
                    <option value="SEZ_EXPORT">Registered - SEZ / Export</option>
                    {!gstEnabled && <option value="UNREGISTERED">Unregistered Dealer (Non-GST)</option>}
                  </select>
                </div>

                {gstEnabled && gstRegistrationType === 'COMPOSITION' ? (
                  <div>
                    <label className="block text-amber-500 font-semibold mb-1">
                      {isHindi ? 'कंपोज़िशन टैक्स दर (%)' : 'Composition Turnover Tax Rate (%)'}
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="10"
                      value={compositionTaxRate}
                      onChange={(e) => setCompositionTaxRate(parseFloat(e.target.value) || 0)}
                      className="w-full hv-input border border-amber-500/50 rounded-xl p-2.5 font-mono font-bold focus:border-amber-400 outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {gstEnabled
                        ? isIndia
                          ? (isHindi ? '15-अंक GSTIN *' : '15-Character GSTIN *')
                          : (isHindi ? 'Tax Registration ID *' : 'Tax Registration ID *')
                        : (isHindi ? 'पंजीकरण स्थिति (Unregistered Dealer)' : 'Registration Status (Unregistered Dealer)')}
                    </label>
                    {gstEnabled ? (
                      <input
                        type="text"
                        value={gstin}
                        maxLength={isIndia ? 15 : 30}
                        onChange={(e) => {
                          const clean = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '');
                          setGstin(clean);
                          setCreateError(null);
                          if (isIndia && clean.length >= 2) {
                            const code = clean.slice(0, 2);
                            if (INDIAN_STATE_CODES[code]) {
                              setStateCode(code);
                              setState(INDIAN_STATE_CODES[code]);
                            }
                          }
                        }}
                        placeholder={isIndia ? 'e.g. 07AAAAA0000A1Z5 *' : 'Tax Registration ID *'}
                        className="w-full hv-input border rounded-xl p-2.5 font-mono uppercase"
                      />
                    ) : (
                      <div className="w-full hv-pill-amber border rounded-xl p-2.5 text-xs font-bold">
                        {isHindi ? 'अपंजीकृत डीलर (Unregistered Dealer)' : 'Unregistered Dealer — No GSTIN Required'}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {gstEnabled && gstRegistrationType === 'COMPOSITION' && (
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'कंपोज़िशन GSTIN (15-अंक) *' : 'Composition 15-Char GSTIN *'}
                  </label>
                  <input
                    type="text"
                    value={gstin}
                    maxLength={isIndia ? 15 : 30}
                    onChange={(e) => {
                      const clean = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '');
                      setGstin(clean);
                      setCreateError(null);
                      if (isIndia && clean.length >= 2) {
                        const code = clean.slice(0, 2);
                        if (INDIAN_STATE_CODES[code]) {
                          setStateCode(code);
                          setState(INDIAN_STATE_CODES[code]);
                        }
                      }
                    }}
                    placeholder="e.g. 07AAAAA0000A1Z5 *"
                    className="w-full sm:w-1/2 hv-input border rounded-xl p-2.5 font-mono uppercase"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                {renderToggleRow(
                  cessEnabled,
                  setCessEnabled,
                  isHindi ? 'सेस्स सक्षम करें (Enable Cess)' : 'Enable Cess',
                  isHindi ? 'बिल, खरीद व आइटम में Cess कॉलम दिखाएं' : 'Show Cess columns on Invoices, Purchases & Items',
                  !gstEnabled || gstRegistrationType === 'COMPOSITION'
                )}
                {renderToggleRow(
                  ewayBillEnabled,
                  setEwayBillEnabled,
                  isHindi ? 'ई-वे बिल (E-Way Bill)' : 'Enable E-Way Bill',
                  isHindi ? 'ई-वे बिल फ़ील्ड्स व जनरेटर सक्षम करें' : 'Show E-Way Bill prompts & transport fields',
                  !gstEnabled
                )}
                {renderToggleRow(
                  tdsTcsEnabled,
                  setTdsTcsEnabled,
                  isHindi ? 'TDS / TCS सक्षम करें' : 'Enable TDS / TCS',
                  isHindi ? 'स्रोत कर कटौती एवं संग्रहण कार्यप्रवाह' : 'Withholding tax tracking in vouchers & compliance'
                )}
                {renderToggleRow(
                  batchGodownEnabled,
                  setBatchGodownEnabled,
                  isHindi ? 'बैच / एक्सपायरी व गोदाम' : 'Enable Batch & Multi-Godown',
                  isHindi ? 'FEFO बैच, एक्सपायरी और मल्टी-गोदाम स्टॉक' : 'Track Batch/Expiry dates & Multi-Godown stock'
                )}
              </div>
            </div>

            {/* 3. Financial Year & Books Start Dates */}
            <div className="p-4 hv-pill-amber border rounded-xl space-y-3">
              <h4 className="font-bold flex items-center gap-2 text-xs uppercase tracking-wider">
                <Calendar className="w-4 h-4" />
                <span>
                  {isHindi
                    ? 'वित्तीय वर्ष एवं खाता प्रारंभ तिथि (FY & Books Beginning)'
                    : 'Financial Year & Books Beginning Dates'}
                </span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'वित्तीय वर्ष प्रारंभ तिथि (FY From) *' : 'Financial Year From *'}
                  </label>
                  <input
                    type="date"
                    value={financialYearStart}
                    onChange={(e) => setFinancialYearStart(e.target.value)}
                    className="w-full hv-input border rounded-xl p-2.5 font-mono font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'खाते प्रारंभ तिथि (Books Beginning From) *' : 'Books Beginning From *'}
                  </label>
                  <input
                    type="date"
                    value={booksBeginningFrom}
                    onChange={(e) => setBooksBeginningFrom(e.target.value)}
                    className="w-full hv-input border rounded-xl p-2.5 font-mono font-bold"
                    required
                  />
                </div>
              </div>
            </div>

            {/* 4. Basic Company Profile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'कंपनी का कानूनी नाम (Company Legal Name) *' : 'Company Legal Name *'}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setCreateError(null);
                  }}
                  placeholder="e.g. Acme Global Traders Pvt Ltd"
                  className="w-full hv-input border rounded-xl p-2.5 font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Business Tagline</label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="e.g. Wholesale & Retail Distribution"
                  className="w-full hv-input border rounded-xl p-2.5"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isIndia
                    ? isHindi
                      ? 'राज्य एवं राज्य कोड (CGST/SGST बनाम IGST) *'
                      : 'State & State Code (CGST/SGST vs IGST) *'
                    : isHindi
                    ? 'राज्य / प्रांत / अमीरात (State / Emirate) *'
                    : 'State / Province / Emirate *'}
                </label>
                {isIndia ? (
                  <select
                    value={stateCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      const stName = code ? INDIAN_STATE_CODES[code] || '' : '';
                      setStateCode(code);
                      setState(stName);
                      setCreateError(null);
                    }}
                    className="w-full hv-input border rounded-xl p-2.5 font-semibold outline-none focus:border-indigo-500"
                    required
                  >
                    <option value="">{isHindi ? '-- राज्य एवं कोड चुनें * --' : '-- Select State & Code * --'}</option>
                    {Object.entries(INDIAN_STATE_CODES).map(([code, stName]) => (
                      <option key={code} value={code}>
                        {code} - {stName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={state}
                    onChange={(e) => {
                      setState(e.target.value);
                      setCreateError(null);
                    }}
                    placeholder="e.g. Dubai, California, London"
                    className="w-full hv-input border rounded-xl p-2.5"
                    required
                  />
                )}
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isIndia ? 'PAN Number (Optional)' : 'Tax / Company Reg. No. (Optional)'}
                </label>
                <input
                  type="text"
                  value={pan}
                  onChange={(e) => setPan(e.target.value.toUpperCase())}
                  placeholder={isIndia ? 'e.g. AAAAA0000A' : 'Registration / License Ref'}
                  className="w-full hv-input border rounded-xl p-2.5 font-mono uppercase"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'फोन / मोबाइल नंबर * एवं ईमेल' : 'Phone Number * & Email'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setCreateError(null);
                    }}
                    placeholder="+91 9876543210 *"
                    className="hv-input border rounded-xl p-2.5 font-mono"
                    required
                  />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="info@company.com"
                    className="hv-input border rounded-xl p-2.5"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Alternate Phone / WhatsApp &amp; Website</label>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="tel"
                    value={alternatePhone}
                    onChange={(e) => setAlternatePhone(e.target.value)}
                    placeholder="Alt. Phone"
                    className="hv-input border rounded-xl p-2.5 font-mono"
                  />
                  <input
                    type="tel"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="WhatsApp No."
                    className="hv-input border rounded-xl p-2.5 font-mono"
                  />
                  <input
                    type="text"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="Website URL"
                    className="hv-input border rounded-xl p-2.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-6">
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi ? 'पूरा पता (Complete Address) *' : 'Complete Registered Address *'}
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value);
                      setCreateError(null);
                    }}
                    placeholder="Complete business street address..."
                    className="w-full hv-input border rounded-xl p-2.5"
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Indore"
                    className="w-full hv-input border rounded-xl p-2.5"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">PIN Code</label>
                  <input
                    type="text"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="e.g. 452001"
                    className="w-full hv-input border rounded-xl p-2.5 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* 5. Default Bank / UPI & Branding (Logo + Digital Signature) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-xl space-y-3">
                <h4 className="font-bold text-emerald-500 flex items-center gap-2 text-xs uppercase tracking-wider">
                  <Landmark className="w-4 h-4" />
                  <span>{isHindi ? 'बैंक एवं UPI विवरण (वैकल्पिक)' : 'Default Bank & UPI Details (Optional)'}</span>
                </h4>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={accountHolderName}
                    onChange={(e) => setAccountHolderName(e.target.value)}
                    placeholder="Account Holder Name"
                    className="col-span-2 hv-input border rounded-xl p-2"
                  />
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="Bank Name"
                    className="hv-input border rounded-xl p-2"
                  />
                  <input
                    type="text"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="Account Number"
                    className="hv-input border rounded-xl p-2 font-mono"
                  />
                  <input
                    type="text"
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                    placeholder={isIndia ? 'IFSC Code' : 'SWIFT / IBAN / Routing'}
                    className="hv-input border rounded-xl p-2 font-mono uppercase"
                  />
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="Branch"
                    className="hv-input border rounded-xl p-2"
                  />
                </div>
                {currency === 'INR' && (
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="Optional UPI ID (leave blank if not linked)"
                    className="w-full hv-input border rounded-xl p-2 font-mono text-emerald-500"
                  />
                )}
              </div>

              <div className="p-4 bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-xl space-y-3">
                <h4 className="font-bold text-indigo-500 flex items-center gap-2 text-xs uppercase tracking-wider">
                  <ImageIcon className="w-4 h-4" />
                  <span>{isHindi ? 'लोगो एवं डिजिटल हस्ताक्षर (Branding & Signature)' : 'Logo & Authorized Signature (Optional)'}</span>
                </h4>

                {uploadError && (
                  <div className="hv-pill-rose border rounded-lg px-2.5 py-1.5 text-[11px]">
                    {uploadError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                      {isHindi ? 'कंपनी लोगो (Logo)' : 'Company Logo'}
                    </label>
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold rounded-lg flex items-center gap-1.5 text-[11px]">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{logoUrl ? 'Change Logo' : 'Upload Logo'}</span>
                        <input
                          type="file"
                          accept="image/png, image/jpeg, image/webp"
                          onChange={(e) => handleImageFileUpload(e, setLogoUrl, 2)}
                          className="hidden"
                        />
                      </label>
                      {logoUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoUrl('')}
                          className="text-rose-500 text-[11px] font-bold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    {logoUrl && (
                      <img src={logoUrl} alt="Logo Preview" className="h-10 rounded bg-white p-1 object-contain border border-[var(--border-subtle)]" />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                      {isHindi ? 'हस्ताक्षर छवि (Signature)' : 'Digital Signature Image'}
                    </label>
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer px-3 py-1.5 bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] font-bold rounded-lg flex items-center gap-1.5 text-[11px]">
                        <PenTool className="w-3.5 h-3.5 text-amber-500" />
                        <span>{signatureUrl ? 'Change Sign' : 'Upload Sign'}</span>
                        <input
                          type="file"
                          accept="image/png, image/jpeg, image/webp"
                          onChange={(e) => handleImageFileUpload(e, setSignatureUrl, 1)}
                          className="hidden"
                        />
                      </label>
                      {signatureUrl && (
                        <button
                          type="button"
                          onClick={() => setSignatureUrl('')}
                          className="text-rose-500 text-[11px] font-bold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    {signatureUrl && (
                      <img src={signatureUrl} alt="Signature Preview" className="h-10 rounded bg-white p-1 object-contain border border-[var(--border-subtle)]" />
                    )}
                  </div>
                </div>

                <input
                  type="text"
                  value={authorizedSignatory}
                  onChange={(e) => setAuthorizedSignatory(e.target.value)}
                  placeholder={isHindi ? 'अधिकृत हस्ताक्षरकर्ता का नाम (e.g. Proprietor / Director)' : 'Authorized Signatory Name (e.g. Proprietor / Director)'}
                  className="w-full hv-input border rounded-xl p-2"
                />
              </div>
            </div>

            {createError && (
              <div className="hv-pill-rose border rounded-xl px-4 py-3 text-xs font-bold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{createError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-primary)]">
              <button
                type="button"
                onClick={() => setActiveTab('LIST')}
                className="px-4 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 text-white hv-keep-white font-bold rounded-xl shadow-lg shadow-amber-600/30 flex items-center gap-2 transition cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isHindi ? 'नई कंपनी बनाएं एवं स्विच करें' : 'Create Company & Start Accounting'}</span>
              </button>
            </div>
          </form>
        )}

        {/* TAB 3: Shift Financial Year (Carry Forward Balances) */}
        {activeTab === 'SHIFT_FY' && rbac.canManageCompanies && (
          <div className="space-y-4 text-xs animate-fadeIn">
            <div className="p-4 hv-pill-emerald border rounded-xl space-y-3">
              <h4 className="font-bold flex items-center gap-2 text-sm">
                <Repeat className="w-5 h-5" />
                <span>
                  {isHindi
                    ? 'नया वित्तीय वर्ष रोल-ओवर एवं ओपनिंग बैलेंस कैरी-फॉरवर्ड'
                    : 'Shift Financial Year & Carry Forward Closing Balances'}
                </span>
              </h4>

              <p className="text-[var(--text-secondary)] leading-relaxed">
                {isHindi
                  ? 'वर्तमान कंपनी के सभी खाता बही (Parties, Sundry Debtors/Creditors, Accounts) एवं स्टॉक आइटम्स को नए वित्तीय वर्ष में स्वचालित रूप से ट्रांसफर किया जाएगा। वर्तमान वर्ष का अंतिम शेष (Closing Balance) नए वर्ष का प्रारंभिक शेष (Opening Balance) बन जाएगा। पुरानी कंपनी डेटा सुरक्षित रहेगी और आप कभी भी पिछले वर्ष के लेजर देख व प्रिंट कर सकते हैं।'
                  : 'All Parties, Ledgers, Accounts, and Stock Items will be carried forward. Current closing balances will automatically become opening balances for the new year. Your previous financial year data remains fully preserved and accessible anytime.'}
              </p>

              <div className="pt-2">
                <label className="block text-[var(--text-primary)] font-bold mb-1.5">
                  {isHindi ? 'नया वित्तीय वर्ष प्रारंभ तिथि (New FY Start Date) *' : 'New Financial Year Start Date *'}
                </label>
                <input
                  type="date"
                  value={shiftFyStart}
                  onChange={(e) => setShiftFyStart(e.target.value)}
                  className="w-full sm:w-64 hv-input border rounded-xl p-2.5 font-mono font-bold text-sm focus:border-emerald-500"
                  required
                />
              </div>

              <div className="bg-[var(--bg-surface)] p-3 rounded-lg border border-[var(--border-primary)] space-y-1 text-[var(--text-secondary)] text-[11px] font-mono">
                <div className="flex items-center gap-2 text-emerald-500 font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'स्वचालित क्लोजिंग → ओपनिंग बैलेंस ट्रांसफर' : 'Automatic Closing → Opening Balance Carry Forward'}</span>
                </div>
                <div className="flex items-center gap-2 text-indigo-500">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'पुराना वित्तीय वर्ष डेटा सुरक्षित रहेगा' : 'Previous Year Company Data Retained & Retrievable'}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-primary)]">
              <button
                type="button"
                onClick={() => setActiveTab('LIST')}
                className="px-4 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl transition cursor-pointer"
              >
                {isHindi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onShiftFinancialYear) {
                    onShiftFinancialYear(shiftFyStart);
                    onClose();
                  }
                }}
                className="px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white hv-keep-white font-bold rounded-xl shadow-lg shadow-emerald-600/30 flex items-center gap-2 transition cursor-pointer"
              >
                <Repeat className="w-4 h-4" />
                <span>{isHindi ? 'ओपनिंग बैलेंस कैरी-फॉरवर्ड करें एवं नया FY शुरू करें' : 'Carry Forward Balances & Shift FY'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
