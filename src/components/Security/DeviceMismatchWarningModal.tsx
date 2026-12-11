import React from 'react';
import {
  AlertTriangle,
  MessageCircle,
  Mail,
  RefreshCw,
  LogOut,
  Smartphone,
  ShieldAlert,
  Lock,
} from 'lucide-react';
import {
  ADMIN_SUPPORT_EMAIL,
  ADMIN_WHATSAPP_NUMBER_10,
  ADMIN_WHATSAPP_NUMBER_INTL,
  DeviceLockMismatchInfo,
} from '../../utils/deviceLock';

interface DeviceMismatchWarningModalProps {
  mismatch: DeviceLockMismatchInfo;
  isHindi?: boolean;
  isRefreshing?: boolean;
  onRefreshCheck: () => void;
  onLogout: () => void;
}

export const DeviceMismatchWarningModal: React.FC<DeviceMismatchWarningModalProps> = ({
  mismatch,
  isHindi = false,
  isRefreshing = false,
  onRefreshCheck,
  onLogout,
}) => {
  const customerLabel =
    mismatch.businessName && mismatch.customerName && mismatch.businessName !== mismatch.customerName
      ? `${mismatch.businessName} (${mismatch.customerName})`
      : mismatch.businessName || mismatch.customerName || 'HisabVeda Customer';

  const contactSummary = [
    mismatch.customerPhone ? `Mobile: ${mismatch.customerPhone}` : null,
    mismatch.customerEmail ? `Email: ${mismatch.customerEmail}` : null,
  ]
    .filter(Boolean)
    .join(' | ');

  const supportBodyText = [
    'Namaste HisabVeda Super Admin,',
    'Please reset my HisabVeda ERP device lock for my new device:',
    '',
    `Customer / Business: ${customerLabel}`,
    `Registered Mobile: ${mismatch.customerPhone || 'Not provided'}`,
    `Registered Email: ${mismatch.customerEmail || 'Not provided'}`,
    `Old Registered Device ID: ${mismatch.registeredHardwareId} (${mismatch.registeredDeviceModel || 'Registered Device'})`,
    `Current New Device ID: ${mismatch.currentHardwareId} (${mismatch.currentDeviceModel || 'New Device'})`,
    `Detected At: ${mismatch.detectedAt || new Date().toLocaleString('en-IN')}`,
    '',
    'Kindly approve and reset my old device lock. Thank you!',
  ].join('\n');

  const whatsAppHref = `https://wa.me/${ADMIN_WHATSAPP_NUMBER_INTL}?text=${encodeURIComponent(
    supportBodyText
  )}`;

  const emailSubject = `HisabVeda Device Lock Reset Request - ${customerLabel} (${mismatch.currentHardwareId})`;
  const emailHref = `mailto:${ADMIN_SUPPORT_EMAIL}?subject=${encodeURIComponent(
    emailSubject
  )}&body=${encodeURIComponent(supportBodyText)}`;

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-xl bg-slate-900 border border-rose-500/40 rounded-3xl shadow-2xl overflow-hidden my-auto">
        {/* Top Warning Banner */}
        <div className="bg-gradient-to-r from-rose-950 via-rose-900/90 to-amber-950/90 px-5 py-4 sm:px-6 sm:py-5 border-b border-rose-500/30 flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6 text-rose-300" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-base sm:text-lg font-extrabold text-white tracking-tight leading-snug">
              ⚠️ डिवाइस चेतावनी (Device Lock Warning)
            </h1>
            <p className="text-[11px] sm:text-xs text-rose-200/90 mt-0.5 font-medium">
              {isHindi
                ? 'एंटी-पायरेसी और 1-डिवाइस हार्डवेयर सुरक्षा लॉक सक्रिय'
                : 'Anti-Piracy & Hardware Device Binding Lock Active'}
            </p>
          </div>
        </div>

        {/* Main Body */}
        <div className="p-5 sm:p-6 space-y-4">
          {/* Mandatory Bilingual Warning Text */}
          <div className="rounded-2xl bg-rose-950/40 border border-rose-500/30 p-4 space-y-2">
            <p className="text-xs sm:text-sm font-bold text-rose-100 leading-relaxed">
              आपका लाइसेंस पहले से किसी दूसरे मोबाइल/कंप्यूटर (
              <span className="font-mono text-amber-300">{mismatch.registeredHardwareId}</span>) पर
              रजिस्टर्ड है। सुरक्षा कारणों से एक समय में केवल एक ही डिवाइस पर सॉफ्टवेयर चलाया जा सकता है।
              यदि आपने नया फ़ोन लिया है, तो डिवाइस रीसेट करवाने के लिए एडमिन को सूचना भेजें:
            </p>
            <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">
              Your license is already registered on another mobile/computer (
              <span className="font-mono text-amber-300">{mismatch.registeredHardwareId}</span>). For
              security reasons, HisabVeda ERP can only run on one authorized device at a time. Please
              notify Super Admin to reset your device lock.
            </p>
          </div>

          {/* Device IDs Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl bg-slate-950/80 border border-slate-700/80 p-3.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Registered ID (बाउंड डिवाइस)</span>
              </div>
              <div className="font-mono text-xs sm:text-sm font-extrabold text-amber-300 break-all">
                {mismatch.registeredHardwareId}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {mismatch.registeredDeviceModel || 'Registered Primary Device'}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/80 border border-rose-500/40 p-3.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>Current New Device ID (नया डिवाइस)</span>
              </div>
              <div className="font-mono text-xs sm:text-sm font-extrabold text-rose-300 break-all">
                {mismatch.currentHardwareId}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {mismatch.currentDeviceModel || 'Current Browser / Phone'}
              </div>
            </div>
          </div>

          {/* Account Details & Admin Auto-Alert Confirmation */}
          <div className="rounded-2xl bg-slate-800/60 border border-slate-700 p-3.5 text-[11px] sm:text-xs text-slate-300 space-y-1">
            <div className="font-bold text-white truncate">
              Account: {customerLabel}
            </div>
            {contactSummary && (
              <div className="font-mono text-[11px] text-slate-400 break-all">
                {contactSummary}
              </div>
            )}
            <div className="flex items-center gap-1.5 text-[11px] text-amber-300 pt-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isHindi
                  ? 'एडमिन डैशबोर्ड पर इस नए डिवाइस प्रयास की सूचना (Alert) स्वतः दर्ज कर दी गई है।'
                  : 'An alert for this unrecognized device attempt has been logged on the Super Admin dashboard.'}
              </span>
            </div>
          </div>

          {/* Dual Notification Buttons (WhatsApp + Email) - Admin-Only Reset */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <a
              href={whatsAppHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition text-center"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Send WhatsApp Message ({ADMIN_WHATSAPP_NUMBER_10})</span>
            </a>

            <a
              href={emailHref}
              className="w-full min-h-[46px] px-4 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-950/50 transition text-center"
            >
              <Mail className="w-4 h-4 shrink-0" />
              <span className="truncate">Send Email ({ADMIN_SUPPORT_EMAIL})</span>
            </a>
          </div>

          {/* Recheck & Logout Footer Actions */}
          <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={isRefreshing}
              onClick={onRefreshCheck}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-600 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>
                {isHindi
                  ? 'रीसेट स्थिति पुनः जाँचें (Refresh)'
                  : 'Refresh / Recheck Lock Status'}
              </span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-transparent hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isHindi ? 'साइन आउट (Sign Out)' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
