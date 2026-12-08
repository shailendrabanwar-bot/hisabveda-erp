import React, { useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  FileCode2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Store,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { AppData, BusinessType, CompanyDetails } from '../../types';
import { INDIAN_STATE_CODES, validateGSTIN } from '../../utils/gstin';
import { TallyXmlImporter } from './TallyXmlImporter';
import { TallyImportCommitPayload } from '../../utils/tallyXmlImporter';

interface FirstTimeCompanyWizardProps {
  data: AppData;
  isHindi: boolean;
  prefillBusinessName?: string;
  prefillPhone?: string;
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
  onCompleteCreateCompany,
  onImportTallyData,
}) => {
  const [name, setName] = useState(
    data.company?.name && data.company.name !== 'My Business'
      ? data.company.name
      : prefillBusinessName.trim()
  );
  const [gstin, setGstin] = useState(data.company?.gstin || '');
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
  const [formError, setFormError] = useState<string | null>(null);
  const [showTallyModal, setShowTallyModal] = useState(false);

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
    }
  };

  const handleStateSelect = (code: string) => {
    setStateCode(code);
    setStateName(INDIAN_STATE_CODES[code] || '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length < 2) {
      setFormError(
        isHindi
          ? 'कृपया अपनी कंपनी या व्यवसाय का नाम दर्ज करें।'
          : 'Please enter your Company or Business Name.'
      );
      return;
    }

    const cleanGstin = gstin.trim().toUpperCase();
    if (cleanGstin) {
      const check = validateGSTIN(cleanGstin, stateCode);
      if (!check.isValid) {
        setFormError((isHindi ? check.errorHindi : check.error) || 'Invalid GSTIN format.');
        return;
      }
    }

    const effectivePan =
      cleanGstin.length >= 12 ? cleanGstin.slice(2, 12) : data.company?.pan || '';

    const configuredCompany: CompanyDetails = {
      ...data.company,
      id: data.company?.id || `cmp_${Date.now()}`,
      name: trimmedName,
      gstin: cleanGstin,
      pan: effectivePan,
      phone: phone.trim(),
      alternatePhone: alternatePhone.trim(),
      whatsappNumber: whatsappNumber.trim() || alternatePhone.trim(),
      email: email.trim(),
      website: website.trim(),
      address: address.trim(),
      city: city.trim(),
      pincode: pincode.trim(),
      state: stateName.trim() || INDIAN_STATE_CODES[stateCode] || 'Madhya Pradesh',
      stateCode: stateCode.trim() || '23',
      financialYearStart: financialYearStart || '2026-04-01',
      booksBeginningFrom: financialYearStart || '2026-04-01',
      businessType,
      gstEnabled: true,
      gstRegistrationType: cleanGstin ? 'REGULAR' : data.company?.gstRegistrationType || 'REGULAR',
      currency: data.company?.currency || 'INR',
      country: data.company?.country || 'India',
      numberFormat: data.company?.numberFormat || 'INDIAN',
      isConfigured: true,
    };

    onCompleteCreateCompany(configuredCompany);
  };

  const handleTallyCommitted = (payload: TallyImportCommitPayload) => {
    onImportTallyData({
      ...payload,
      companyInfo: {
        ...(payload.companyInfo || {}),
        name: payload.companyInfo?.name || name.trim() || 'Imported Company',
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
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-3xl shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600/15 via-violet-600/10 to-emerald-600/15 border-b border-[var(--border-primary)] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white hv-keep-white flex items-center justify-center shadow-lg shadow-indigo-600/30 shrink-0">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-[var(--text-primary)] tracking-tight">
                {isHindi ? 'अपनी कंपनी बनाएं (Create Your Company)' : 'Create Your Company'}
              </h1>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isHindi
                  ? 'HisabVeda ERP डैशबोर्ड शुरू करने के लिए अपना व्यवसाय विवरण सेट करें या Tally XML इम्पोर्ट करें।'
                  : 'Set up your business profile in 30 seconds or import directly from Tally Prime XML.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowTallyModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl hv-pill-emerald border font-bold text-xs shadow-sm hover:opacity-90 transition cursor-pointer"
          >
            <FileCode2 className="w-4 h-4 shrink-0" />
            <span>{isHindi ? 'Tally XML इम्पोर्ट करें' : 'Import Tally XML'}</span>
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
          {formError && (
            <div className="hv-pill-rose border rounded-xl px-4 py-3 text-xs font-semibold">
              {formError}
            </div>
          )}

          {/* Company Name */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
              {isHindi ? 'कंपनी / व्यवसाय का नाम *' : 'Company / Business Name *'}
            </label>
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
                isHindi ? 'उदा. भारत इंडस्ट्रियल ट्रेडर्स प्रा. लि.' : 'e.g., Bharat Industrial Traders Pvt Ltd'
              }
              className="w-full hv-input border focus:border-indigo-500 rounded-xl px-4 py-3 text-sm font-semibold outline-none"
            />
          </div>

          {/* GSTIN + State */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                {isHindi ? 'GSTIN (वैकल्पिक)' : 'GSTIN (Optional)'}
              </label>
              <input
                type="text"
                value={gstin}
                onChange={(e) => handleGstinChange(e.target.value)}
                placeholder="23AABCU9603R1ZM"
                maxLength={15}
                className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-mono uppercase outline-none"
              />
              <p className="text-[10px] text-[var(--text-muted)] mt-1">
                {isHindi
                  ? '15-अंक का GSTIN डालने पर राज्य स्वतः चुना जाएगा।'
                  : 'State & PAN auto-fill when you enter a 15-char GSTIN.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-indigo-500" />
                <span>{isHindi ? 'राज्य एवं कोड (State) *' : 'State & Code *'}</span>
              </label>
              <select
                value={stateCode}
                onChange={(e) => handleStateSelect(e.target.value)}
                className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold outline-none cursor-pointer"
              >
                {Object.entries(INDIAN_STATE_CODES).map(([code, label]) => (
                  <option key={code} value={code}>
                    {code} - {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Contact & Address Details */}
          <div className="space-y-3.5 p-4 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-primary)]">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              {isHindi ? 'संपर्क एवं पता विवरण (इनवॉइस व रिपोर्ट हेडर के लिए)' : 'Contact & Registered Address (For Invoices & Print Headers)'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'मोबाइल नंबर (Primary Phone)' : 'Mobile Number (Primary Phone)'}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 9876543210"
                  className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs font-mono outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'वैकल्पिक फोन / WhatsApp नंबर' : 'Alternate Phone / WhatsApp Number'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    value={alternatePhone}
                    onChange={(e) => setAlternatePhone(e.target.value)}
                    placeholder={isHindi ? 'वैकल्पिक फोन' : 'Alt. Phone'}
                    className="w-full hv-input border focus:border-indigo-500 rounded-xl px-2.5 py-2 text-xs font-mono outline-none"
                  />
                  <input
                    type="tel"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder={isHindi ? 'WhatsApp नं.' : 'WhatsApp No.'}
                    className="w-full hv-input border focus:border-indigo-500 rounded-xl px-2.5 py-2 text-xs font-mono outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'ईमेल आईडी (Email ID)' : 'Email ID'}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="billing@yourcompany.com"
                  className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'वेबसाइट (Website)' : 'Website'}
                </label>
                <input
                  type="text"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://www.yourcompany.com"
                  className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'पूरा पता (Full Address)' : 'Full Address'}
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={isHindi ? 'दुकान / ऑफिस / बिल्डिंग का पता' : 'Shop, building, street, industrial area...'}
                  className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'शहर (City)' : 'City'}
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Bhopal"
                  className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {isHindi ? 'पिन कोड (Pincode)' : 'Pincode'}
                </label>
                <input
                  type="text"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="462047"
                  maxLength={10}
                  className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3 py-2 text-xs font-mono outline-none"
                />
              </div>
            </div>
          </div>

          {/* Financial Year */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-amber-500" />
              <span>{isHindi ? 'वित्तीय वर्ष प्रारंभ (Financial Year) *' : 'Financial Year *'}</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={FY_PRESET_OPTIONS.some((o) => o.value === financialYearStart) ? financialYearStart : 'CUSTOM'}
                onChange={(e) => {
                  if (e.target.value !== 'CUSTOM') setFinancialYearStart(e.target.value);
                }}
                className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold outline-none cursor-pointer"
              >
                {FY_PRESET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
                <option value="CUSTOM">Custom Books Start Date</option>
              </select>

              <input
                type="date"
                value={financialYearStart}
                onChange={(e) => setFinancialYearStart(e.target.value)}
                required
                className="w-full hv-input border focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-mono font-bold outline-none"
              />
            </div>
          </div>

          {/* Business Type Selector */}
          <div>
            <label className="block text-xs font-bold text-[var(--text-secondary)] mb-2">
              {isHindi ? 'व्यवसाय का प्रकार चुनें (Business Type) *' : 'Select Business Type *'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setBusinessType('GENERAL')}
                className={`text-left p-4 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3 ${
                  businessType === 'GENERAL'
                    ? 'border-indigo-500 bg-indigo-500/10 shadow-md'
                    : 'border-[var(--border-primary)] bg-[var(--bg-elevated)] hover:border-[var(--border-subtle)]'
                }`}
              >
                <div className="p-2.5 rounded-xl bg-indigo-600/15 text-indigo-500 shrink-0">
                  <Store className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)]">
                      {isHindi ? 'जनरल ट्रेडिंग / सेवाएँ' : 'General Trading'}
                    </span>
                    {businessType === 'GENERAL' && <CheckCircle2 className="w-4 h-4 text-indigo-500 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                    {isHindi
                      ? 'थोक/खुदरा GST बिलिंग, इन्वेंटरी, ई-वे बिल, लेजर और टैली सिंक।'
                      : 'Wholesale/Retail GST Billing, Stock, E-Way Bill, Ledgers & Accounting.'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setBusinessType('RESTAURANT')}
                className={`text-left p-4 rounded-2xl border-2 transition cursor-pointer flex items-start gap-3 ${
                  businessType === 'RESTAURANT'
                    ? 'border-emerald-500 bg-emerald-500/10 shadow-md'
                    : 'border-[var(--border-primary)] bg-[var(--bg-elevated)] hover:border-[var(--border-subtle)]'
                }`}
              >
                <div className="p-2.5 rounded-xl bg-emerald-600/15 text-emerald-500 shrink-0">
                  <UtensilsCrossed className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)]">
                      {isHindi ? 'होटल एवं रेस्टोरेंट (POS & KOT)' : 'Hotel & Restaurant'}
                    </span>
                    {businessType === 'RESTAURANT' && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                    {isHindi
                      ? 'टेबल-वाइज़ ऑर्डर ट्रैकिंग, KOT प्रिंट, 5% रेस्टोरेंट GST और 80mm थर्मल रसीद।'
                      : 'Table Tracking, KOT Kitchen Ticket Print, 5% Restaurant GST & 80mm Receipts.'}
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 border-t border-[var(--border-primary)] flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                {isHindi
                  ? 'बाद में सेटिंग्स से कभी भी संपादित किया जा सकता है।'
                  : 'You can edit details or switch business mode anytime in Settings.'}
              </span>
            </div>

            <button
              type="submit"
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-extrabold text-xs sm:text-sm shadow-lg shadow-indigo-600/30 transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {isHindi ? 'कंपनी बनाएं और डैशबोर्ड खोलें' : 'Create Company & Open Dashboard'}
              </span>
            </button>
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
