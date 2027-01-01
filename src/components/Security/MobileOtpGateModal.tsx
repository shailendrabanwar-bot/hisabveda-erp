import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Smartphone,
  Building2,
  User,
  Send,
  CheckCircle2,
  KeyRound,
  AlertTriangle,
  Loader2,
  Sparkles,
  Laptop,
  LogOut,
  Eye,
  ArrowRight,
} from 'lucide-react';
import { ConfirmationResult } from 'firebase/auth';
import {
  clearFirebaseRecaptchaVerifier,
  completeTrialWithoutOtp,
  detectVerificationDeviceType,
  formatFirebasePhoneAuthError,
  getActiveVerificationMachineId,
  isValidIndianMobile,
  normalizeIndianMobile,
  requestMobileOtp,
  startFirebasePhoneOtp,
  VerifiedMobileLocalState,
  verifyMobileOtpAndTrackLead,
} from '../../utils/mobileVerification';
import { isDesktopAppRuntime } from '../../utils/license';
import { firebaseConfigStatus, getFirebaseConfigErrorMessage } from '../../lib/firebase';
import { sanitizeUserErrorMessage } from '../../utils/errorSanitizer';

interface MobileOtpGateModalProps {
  isHindi?: boolean;
  defaultFullName?: string;
  defaultBusinessName?: string;
  defaultPhone?: string;
  onVerified: (record: VerifiedMobileLocalState, whatsappFallbackUrl?: string) => void;
  onLogout?: () => void;
  onOpenCaAuditorMode?: () => void;
}

export const MobileOtpGateModal: React.FC<MobileOtpGateModalProps> = ({
  isHindi = false,
  defaultFullName = '',
  defaultBusinessName = '',
  defaultPhone = '',
  onVerified,
  onLogout,
  onOpenCaAuditorMode,
}) => {
  const [fullName, setFullName] = useState(() => defaultFullName.trim());
  const [businessName, setBusinessName] = useState(() =>
    defaultBusinessName.trim() === 'My Business' ? '' : defaultBusinessName.trim()
  );
  const [phone, setPhone] = useState(() => normalizeIndianMobile(defaultPhone));
  const [otpInput, setOtpInput] = useState('');

  const [step, setStep] = useState<'enter' | 'verify'>('enter');
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [demoOtpBanner, setDemoOtpBanner] = useState('');
  const [resendCooldownSec, setResendCooldownSec] = useState(0);

  const firebaseConfirmationRef = useRef<ConfirmationResult | null>(null);
  const deviceType = detectVerificationDeviceType();
  const machineId = getActiveVerificationMachineId();
  const isDesktop = isDesktopAppRuntime();

  useEffect(() => {
    return () => {
      clearFirebaseRecaptchaVerifier('hv-otp-recaptcha-container');
    };
  }, []);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  const [isSkippingOtp, setIsSkippingOtp] = useState(false);

  const validateOnboardingInputs = (): { cleanName: string; cleanBiz: string; cleanPhone: string } | null => {
    const cleanName = fullName.trim();
    const cleanBiz = businessName.trim();
    const cleanPhone = normalizeIndianMobile(phone);

    if (cleanName.length < 2) {
      setErrorMsg(isHindi ? 'कृपया अपना पूरा नाम दर्ज करें।' : 'Please enter your Full Name.');
      return null;
    }
    if (cleanBiz.length < 2) {
      setErrorMsg(isHindi ? 'कृपया अपनी फर्म / बिज़नेस का नाम दर्ज करें।' : 'Please enter your Business / Firm Name.');
      return null;
    }
    if (!isValidIndianMobile(cleanPhone)) {
      setErrorMsg(
        isHindi
          ? 'कृपया 10 अंकों का मान्य भारतीय मोबाइल नंबर (+91) दर्ज करें।'
          : 'Please enter a valid 10-digit Indian mobile number (+91).'
      );
      return null;
    }
    return { cleanName, cleanBiz, cleanPhone };
  };

  const unlockDirectTrial = async (
    cleanName: string,
    cleanBiz: string,
    cleanPhone: string,
    sourceLabel: string
  ) => {
    clearFirebaseRecaptchaVerifier('hv-otp-recaptcha-container');
    const saved = await completeTrialWithoutOtp({
      fullName: cleanName,
      businessName: cleanBiz,
      phone: cleanPhone,
      source: sourceLabel,
      deviceType,
      machineId,
    });
    onVerified(saved);
  };

  const handleContinueWithoutOtp = async () => {
    if (isSending || isVerifying || isSkippingOtp) return;
    setErrorMsg('');
    setInfoMsg('');
    const valid = validateOnboardingInputs();
    if (!valid) return;

    setIsSkippingOtp(true);
    try {
      await unlockDirectTrial(
        valid.cleanName,
        valid.cleanBiz,
        valid.cleanPhone,
        'Direct 15-Day Trial (Skipped SMS OTP)'
      );
    } finally {
      setIsSkippingOtp(false);
    }
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setDemoOtpBanner('');

    const valid = validateOnboardingInputs();
    if (!valid) return;
    const { cleanName, cleanBiz, cleanPhone } = valid;

    setIsSending(true);
    try {
      clearFirebaseRecaptchaVerifier('hv-otp-recaptcha-container');
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const isPackagedExeFileOrigin =
        isDesktop && typeof window !== 'undefined' && window.location?.protocol === 'file:';

      if (!isOffline && !isPackagedExeFileOrigin) {
        try {
          const { confirmationResult } = await startFirebasePhoneOtp({
            phone: cleanPhone,
            recaptchaContainerId: 'hv-otp-recaptcha-container',
          });
          firebaseConfirmationRef.current = confirmationResult;
          setStep('verify');
          setResendCooldownSec(30);
          setInfoMsg(
            isHindi
              ? `+91 ${cleanPhone} पर SMS OTP भेजा गया है। कृपया अपना SMS इनबॉक्स चेक करें।`
              : `SMS OTP sent to +91 ${cleanPhone} via HisabVeda Secure Cloud.`
          );
          return;
        } catch (fbErr: any) {
          firebaseConfirmationRef.current = null;
          clearFirebaseRecaptchaVerifier('hv-otp-recaptcha-container');
          const errCode = String(fbErr?.code || '').toLowerCase();
          if (errCode === 'auth/invalid-phone-number') {
            setErrorMsg(formatFirebasePhoneAuthError(fbErr, isHindi));
            return;
          }
          // SMS quota / reCAPTCHA / network / domain errors: seamlessly unlock 15-day Free Trial instead of blocking!
          await unlockDirectTrial(
            cleanName,
            cleanBiz,
            cleanPhone,
            `15-Day Trial Auto-Unlocked (SMS Fallback: ${errCode || 'recaptcha/network'})`
          );
          return;
        }
      }

      const res = await requestMobileOtp({
        fullName: cleanName,
        businessName: cleanBiz,
        phone: cleanPhone,
        deviceType,
        machineId,
      });

      if (!res.success) {
        await unlockDirectTrial(
          cleanName,
          cleanBiz,
          cleanPhone,
          '15-Day Trial Auto-Unlocked (OTP Gateway Unavailable)'
        );
        return;
      }

      firebaseConfirmationRef.current = null;
      setStep('verify');
      setResendCooldownSec(30);
      if (res.demoMode && res.demoOtp) {
        setDemoOtpBanner(res.demoOtp);
        setInfoMsg(
          isHindi
            ? 'ऑफ़लाइन / Desktop EXE मोड — टेस्ट/डेमो OTP नीचे दिखाया गया है।'
            : 'Offline / Desktop EXE fallback active — Demo OTP generated below.'
        );
      } else {
        setInfoMsg(
          isHindi
            ? `${res.maskedPhone || `+91 ${cleanPhone}`} पर 6-अंकों का OTP भेजा गया है।`
            : `6-digit verification OTP sent to ${res.maskedPhone || `+91 ${cleanPhone}`}.`
        );
      }
    } catch {
      await unlockDirectTrial(
        cleanName,
        cleanBiz,
        cleanPhone,
        '15-Day Trial Auto-Unlocked (OTP Fallback)'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanName = fullName.trim();
    const cleanBiz = businessName.trim();
    const cleanPhone = normalizeIndianMobile(phone);
    const cleanOtp = otpInput.replace(/\D+/g, '');

    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorMsg(isHindi ? 'कृपया 6-अंकों का मान्य OTP दर्ज करें।' : 'Please enter the 6-digit OTP code.');
      return;
    }

    setIsVerifying(true);
    try {
      let firebasePhoneIdToken: string | undefined;
      if (firebaseConfirmationRef.current) {
        const cred = await firebaseConfirmationRef.current.confirm(cleanOtp);
        firebasePhoneIdToken = await cred.user.getIdToken();
      }

      const result = await verifyMobileOtpAndTrackLead({
        fullName: cleanName,
        businessName: cleanBiz,
        phone: cleanPhone,
        otp: cleanOtp,
        firebasePhoneIdToken,
        deviceType,
        machineId,
      });

      if (!result.success || !result.lead) {
        setErrorMsg(
          sanitizeUserErrorMessage(result.error, isHindi ? 'गलत या समय-सीमा समाप्त OTP।' : 'Invalid or expired OTP.')
        );
        return;
      }

      onVerified(
        {
          ...result.lead,
          rememberedOnDevice: true,
        },
        result.whatsappFallbackUrl
      );
    } catch (err: any) {
      setErrorMsg(formatFirebasePhoneAuthError(err, isHindi));
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[95] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-3xl w-full max-w-lg my-auto shadow-2xl overflow-hidden text-[var(--text-primary)]">
        {/* Header Banner */}
        <div className="bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 px-6 py-5 text-white">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/25 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6 text-white" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold tracking-tight leading-snug">
                  {isHindi ? 'मोबाइल नंबर सत्यापित करें' : 'Verify Your Mobile Number to Continue'}
                </h2>
                <p className="text-xs text-blue-100 mt-0.5">
                  {isHindi
                    ? 'सुरक्षित व्यावसायिक सेटअप के लिए एक बार OTP सत्यापन आवश्यक है'
                    : 'One-time mobile OTP verification for secure ERP onboarding'}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 border border-white/20">
              {deviceType === 'Mobile' ? <Smartphone className="w-3.5 h-3.5" /> : <Laptop className="w-3.5 h-3.5" />}
              <span>{deviceType} Device</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/15 border border-white/20 font-mono">
              <span>ID: {machineId}</span>
            </span>
          </div>
        </div>

        {/* Body Form */}
        <div className="p-4 sm:p-6 space-y-3 sm:space-y-4">
          {!firebaseConfigStatus.isValid && (
            <div className="hv-pill-amber border rounded-xl px-3 py-2.5 text-xs font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">
                  {isHindi ? 'HisabVeda Secure Cloud सूचना' : 'HisabVeda Secure Cloud Notice'}
                </p>
                <p className="text-[11px]">{getFirebaseConfigErrorMessage(isHindi)}</p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="hv-pill-rose border rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="hv-pill-emerald border rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {demoOtpBanner && step === 'verify' && (
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-extrabold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'डेमो / टेस्ट OTP मोड' : 'Test / Demo OTP Mode'}</span>
                </div>
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                  OTP: <strong className="font-mono text-base tracking-widest text-[var(--text-primary)]">{demoOtpBanner}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOtpInput(demoOtpBanner)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow cursor-pointer shrink-0"
              >
                {isHindi ? 'OTP भरें' : 'Fill OTP'}
              </button>
            </div>
          )}

          <form onSubmit={step === 'enter' ? handleSendOtp : handleVerifyOtp} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                {isHindi ? 'पूरा नाम (Full Name)' : 'Full Name'} *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  disabled={step === 'verify'}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Rajesh Sharma"
                  className="w-full hv-input border rounded-xl pl-10 pr-3.5 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 disabled:opacity-70"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                {isHindi ? 'व्यापार / कंपनी का नाम (Business Name)' : 'Business Name'} *
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  disabled={step === 'verify'}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g., Bharat Industrial Traders Pvt Ltd"
                  className="w-full hv-input border rounded-xl pl-10 pr-3.5 py-2.5 text-sm font-medium outline-none focus:border-indigo-500 disabled:opacity-70"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1">
                {isHindi ? '10-अंकों का भारतीय मोबाइल नंबर (+91)' : '10-Digit Indian Mobile Number (+91)'} *
              </label>
              <div className="flex items-stretch gap-2">
                <div className="px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-extrabold text-[var(--text-primary)] flex items-center shrink-0">
                  +91
                </div>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  required
                  disabled={step === 'verify'}
                  value={phone}
                  onChange={(e) => setPhone(normalizeIndianMobile(e.target.value))}
                  placeholder="98XXXXXXXX"
                  className="flex-1 hv-input border rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold tracking-wider outline-none focus:border-indigo-500 disabled:opacity-70"
                />
              </div>
            </div>

            {step === 'enter' ? (
              <div className="space-y-2.5 pt-1">
                <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>
                    {isHindi
                      ? 'SMS OTP वैकल्पिक है — OTP न मिलने पर नीचे से सीधे 15-दिन का फ्री ट्रायल शुरू करें।'
                      : 'Optional SMS OTP check — or click below to enter your 15-Day Free Trial immediately.'}
                  </span>
                </p>
                <button
                  type="submit"
                  disabled={isSending || isSkippingOtp}
                  className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white hv-keep-white font-extrabold text-sm shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{isSending ? (isHindi ? 'OTP भेजा जा रहा है...' : 'Sending OTP...') : (isHindi ? 'OTP भेजें (Send OTP)' : 'Send OTP')}</span>
                </button>
                <button
                  type="button"
                  disabled={isSending || isSkippingOtp}
                  onClick={() => void handleContinueWithoutOtp()}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-extrabold text-sm shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {isSkippingOtp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 shrink-0" />}
                  <span>
                    {isHindi
                      ? '15-दिन के फ्री ट्रायल में जाएँ (SMS OTP छोड़ें) →'
                      : 'Continue to 15-Day Free Trial (Skip SMS OTP) →'}
                  </span>
                  {!isSkippingOtp && <ArrowRight className="w-4 h-4 shrink-0" />}
                </button>
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-[var(--text-secondary)]">
                      {isHindi ? '6-अंकों का OTP दर्ज करें' : 'Enter 6-Digit OTP'} *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        firebaseConfirmationRef.current = null;
                        clearFirebaseRecaptchaVerifier('hv-otp-recaptcha-container');
                        setStep('enter');
                        setOtpInput('');
                        setDemoOtpBanner('');
                        setErrorMsg('');
                        setInfoMsg('');
                      }}
                      className="text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
                    >
                      {isHindi ? 'नंबर बदलें' : 'Change Number'}
                    </button>
                  </div>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      autoFocus
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full hv-input border rounded-xl pl-10 pr-3.5 py-2.5 text-lg font-mono font-black tracking-[0.45em] outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>{isHindi ? 'OTP नहीं मिला?' : "Didn't receive OTP?"}</span>
                  <button
                    type="button"
                    disabled={resendCooldownSec > 0 || isSending}
                    onClick={() => void handleSendOtp()}
                    className="font-bold text-indigo-500 hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
                  >
                    {resendCooldownSec > 0 ? `Resend in ${resendCooldownSec}s` : 'Resend OTP'}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isVerifying || isSkippingOtp || otpInput.length !== 6}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-extrabold text-sm shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {isVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>
                    {isVerifying
                      ? isHindi
                        ? 'सत्यापित हो रहा है...'
                        : 'Verifying...'
                      : isHindi
                        ? 'सत्यापित करें और आगे बढ़ें'
                        : 'Verify & Continue'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isVerifying || isSkippingOtp}
                  onClick={() => void handleContinueWithoutOtp()}
                  className="w-full py-2.5 px-4 rounded-xl hv-elevated hover:bg-[var(--hover-surface)] border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <span>
                    {isHindi
                      ? 'OTP में देरी? सीधे 15-दिन फ्री ट्रायल में जाएँ →'
                      : 'Continue to 15-Day Free Trial (Skip SMS OTP) →'}
                  </span>
                </button>
              </div>
            )}
          </form>

          <div id="hv-otp-recaptcha-container" />

          {(onLogout || onOpenCaAuditorMode) && (
            <div className="pt-3 border-t border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {onOpenCaAuditorMode && (
                <button
                  type="button"
                  onClick={onOpenCaAuditorMode}
                  className="inline-flex items-center gap-1.5 text-indigo-500 hover:underline font-bold cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'CA रीड-ओनली ऑडिटर खोलें' : 'Open CA Read-Only Viewer'}</span>
                </button>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 text-[var(--text-muted)] hover:text-rose-500 font-semibold cursor-pointer ml-auto"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'साइन आउट' : 'Sign Out'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
