import React, { useEffect, useRef, useState } from 'react';
import {
  Mail,
  Key,
  LogIn,
  UserPlus,
  CheckCircle2,
  KeyRound,
  Eye,
  EyeOff,
  User,
  X,
  Send,
  Loader2,
  AlertTriangle,
  Smartphone,
  Building2,
  ShieldCheck,
  RefreshCw,
  WifiOff,
  HardDrive
} from 'lucide-react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  GoogleAuthProvider,
  signInWithPopup,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult
} from 'firebase/auth';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { sanitizeUserErrorMessage } from '../../utils/errorSanitizer';
import {
  auth,
  db,
  firebaseConfigStatus,
  getFirebaseConfigErrorMessage,
  isFirestoreQuotaError,
  pauseFirestoreForQuota,
} from '../../lib/firebase';
import { UserProfile, UserRole } from '../../types';
import { SnaLogo } from '../SnaLogo';
import { ALL_USER_ROLES, ROLE_METADATA } from '../../utils/rbac';
import { resolveApiUrl } from '../../utils/apiBase';
import { getBrowserDeviceType, getOrGenerateMachineId } from '../../utils/license';
import { loadAppConfig } from '../../utils/appConfig';
import { sendEmailJsLeadAlert } from '../../utils/emailjsAlerts';
import {
  detectVerificationDeviceType,
  formatFirebasePhoneAuthError,
  getActiveVerificationMachineId,
  isValidIndianMobile,
  normalizeIndianMobile,
  saveVerifiedMobileState,
  verifyMobileOtpAndTrackLead,
} from '../../utils/mobileVerification';
import { isElectronDesktopRuntime } from '../../utils/storage';
import {
  hasOfflineDesktopSessionData,
  isNetworkAuthError,
  markExplicitLogout,
  markOfflineSessionActive,
  saveOfflineAuthProfile,
  verifyOfflineCredentials,
} from '../../utils/offlineAuth';

interface AuthScreenProps {
  isHindi: boolean;
  portalMode?: boolean;
  onLoginSuccess: (user: UserProfile) => void;
  registeredUsers: UserProfile[];
  onRegisterUser: (user: UserProfile) => void;
  masterPin?: string | null;
  onResetPassword?: (userEmail: string, newPass: string) => void;
  onBackToWebsite?: () => void;
  onOpenCaAuditorMode?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  isHindi,
  portalMode = false,
  onLoginSuccess,
  onRegisterUser,
  onBackToWebsite,
  onOpenCaAuditorMode
}) => {
  const [activeTab, setActiveTab] = useState<'LOGIN' | 'SIGNUP' | 'MOBILE_OTP'>('LOGIN');
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [providerDisabledNotice, setProviderDisabledNotice] = useState<false | 'EMAIL' | 'PHONE'>(false);
  const [successMsg, setSuccessMsg] = useState('');

  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupRole, setSignupRole] = useState<UserRole>('ADMIN');

  // Mobile OTP Auth state
  const [otpFullName, setOtpFullName] = useState('');
  const [otpBusinessName, setOtpBusinessName] = useState('');
  const [otpPhone, setOtpPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpStep, setOtpStep] = useState<'enter' | 'verify'>('enter');
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const otpConfirmationRef = useRef<ConfirmationResult | null>(null);
  const otpRecaptchaRef = useRef<RecaptchaVerifier | null>(null);

  const [showForgot, setShowForgot] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const isDesktopRuntime = isElectronDesktopRuntime();
  const [offlineCandidate, setOfflineCandidate] = useState(() => hasOfflineDesktopSessionData());

  useEffect(() => {
    const syncOnlineState = () => {
      setIsOnline(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
      setOfflineCandidate(hasOfflineDesktopSessionData());
    };
    window.addEventListener('online', syncOnlineState);
    window.addEventListener('offline', syncOnlineState);
    return () => {
      window.removeEventListener('online', syncOnlineState);
      window.removeEventListener('offline', syncOnlineState);
    };
  }, []);

  const enterOfflineDesktopMode = (user: UserProfile) => {
    markExplicitLogout(false);
    markOfflineSessionActive(true);
    onLoginSuccess(user);
  };

  const attemptOfflineCredentialLogin = async (): Promise<boolean> => {
    const trimmedEmail = email.trim();
    const res = await verifyOfflineCredentials(trimmedEmail, password);
    if (res.ok && res.user) {
      setSuccessMsg(
        isHindi
          ? 'ऑफ़लाइन डेस्कटॉप मोड में स्थानीय डेटा के साथ लॉगिन हो रहा है...'
          : 'Signed in locally using cached Offline Desktop credentials.'
      );
      enterOfflineDesktopMode(res.user);
      return true;
    }

    if (res.reason === 'NO_PASSWORD_HASH') {
      setErrorMsg(
        isHindi
          ? 'इंटरनेट बंद है और यह अकाउंट पहले Google या OTP से लॉगिन हुआ था। कृपया नीचे "Continue in Offline Desktop Mode" बटन दबाएँ।'
          : 'You are offline and this account previously signed in via Google or OTP. Click "Continue in Offline Desktop Mode" below to access your local data.'
      );
      return false;
    }

    if (res.reason === 'WRONG_PASSWORD') {
      setErrorMsg(
        isHindi
          ? 'ऑफ़लाइन कैश्ड पासवर्ड मेल नहीं खा रहा है। सही पासवर्ड दर्ज करें या नीचे "Continue in Offline Desktop Mode" चुनें।'
          : 'Incorrect password for the cached offline account. Please check your password or use "Continue in Offline Desktop Mode" below.'
      );
      return false;
    }

    const latestOffline = hasOfflineDesktopSessionData();
    setOfflineCandidate(latestOffline);
    if (latestOffline.available) {
      setErrorMsg(
        isHindi
          ? 'इंटरनेट उपलब्ध नहीं है और इस ईमेल का ऑफ़लाइन लॉगिन कैश नहीं मिला। स्थानीय कंपनी डेटा खोलने के लिए नीचे "Continue in Offline Desktop Mode" बटन दबाएँ।'
          : 'No internet connection and no offline login cache found for this email. Click "Continue in Offline Desktop Mode" below to open your local data.'
      );
    } else {
      setErrorMsg(
        isHindi
          ? 'इंटरनेट कनेक्शन नहीं है। पहली बार लॉगिन करने के लिए कृपया इंटरनेट से कनेक्ट करें।'
          : 'No internet connection detected. Please connect to the internet once for your initial sign-in on this device.'
      );
    }
    return false;
  };

  const clearAuthRecaptcha = () => {
    if (otpRecaptchaRef.current) {
      try {
        otpRecaptchaRef.current.clear();
      } catch {
        // ignore recaptcha cleanup error
      }
      otpRecaptchaRef.current = null;
    }
    if (typeof document !== 'undefined') {
      const container = document.getElementById('auth-recaptcha-container');
      if (container) container.innerHTML = '';
    }
  };

  useEffect(() => {
    return () => {
      clearAuthRecaptcha();
    };
  }, []);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  const notifyNewUserSignup = (params: {
    uid: string;
    name: string;
    email: string;
    phone?: string;
    provider: 'Google Account' | 'Email & Password';
  }) => {
    try {
      const dedupeKey = `hv_signup_alert_sent_${params.uid}`;
      if (localStorage.getItem(dedupeKey)) return;
      localStorage.setItem(dedupeKey, new Date().toISOString());

      const cfg = loadAppConfig();
      const customWebhookUrl = (cfg.signupAlertWebhookUrl || '').trim();
      const deviceType = getBrowserDeviceType();
      const machineId = getOrGenerateMachineId();
      const nowMs = Date.now();
      const payload = {
        name: params.name,
        email: params.email,
        phone: params.phone || '',
        provider: params.provider,
        deviceType,
        machineId,
        timestamp: new Date(nowMs).toISOString(),
        ...(customWebhookUrl ? { webhookUrl: customWebhookUrl } : {}),
      };

      void sendEmailJsLeadAlert({
        user_name: params.name,
        business_name: `${params.provider} Signup (${params.email})`,
        mobile: params.phone || 'Not provided',
        device_type: deviceType,
        machine_id: machineId,
        timestampMs: nowMs,
      });

      void fetch(resolveApiUrl('/api/auth/signup-alert'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {
        if (customWebhookUrl && /^https:\/\//i.test(customWebhookUrl)) {
          void fetch(customWebhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ event: 'USER_SIGNUP_ALERT', ...payload }),
          }).catch(() => {});
        }
      });
    } catch {
      // Non-blocking alert failure must never block login/signup
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setProviderDisabledNotice(false);
    setIsGoogleLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const userCredential = await signInWithPopup(auth, provider);
      const fbUser = userCredential.user;

      let userData: any = null;
      let userExists = false;
      try {
        const userDocRef = doc(db, 'users', fbUser.uid);
        const userDoc = await getDoc(userDocRef);
        userExists = userDoc.exists();
        userData = userExists ? userDoc.data() : null;
      } catch (profileErr) {
        if (isFirestoreQuotaError(profileErr)) {
          void pauseFirestoreForQuota();
        }
      }

      const loggedInUser: UserProfile = {
        id: fbUser.uid,
        name: (userData?.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'Admin User').slice(0, 120),
        role: (userData?.role as UserRole) || 'ADMIN',
        email: (fbUser.email || '').slice(0, 200),
        phone: (userData?.phone || fbUser.phoneNumber || '').slice(0, 30),
        companyId: userData?.companyId || `cmp_${fbUser.uid}`,
        pin: String(userData?.pin || '').slice(0, 10)
      };

      if (!userExists) {
        notifyNewUserSignup({
          uid: fbUser.uid,
          name: loggedInUser.name,
          email: loggedInUser.email,
          phone: loggedInUser.phone || fbUser.phoneNumber || undefined,
          provider: 'Google Account',
        });
      }

      if (fbUser.emailVerified && !userExists) {
        try {
          await setDoc(doc(db, 'users', fbUser.uid), loggedInUser);
        } catch (writeErr) {
          if (isFirestoreQuotaError(writeErr)) {
            void pauseFirestoreForQuota();
          }
        }
        onRegisterUser(loggedInUser);
      }

      await saveOfflineAuthProfile(loggedInUser);
      markExplicitLogout(false);
      markOfflineSessionActive(false);
      onLoginSuccess(loggedInUser);
    } catch (err: any) {
      console.error('Google Sign-In Error:', err);
      if (err?.code === 'auth/popup-closed-by-user') {
        setErrorMsg(isHindi ? 'Google लॉगिन विंडो बंद कर दी गई। कृपया पुनः प्रयास करें।' : 'Google Sign-In popup was closed. Please try again.');
      } else if (isNetworkAuthError(err)) {
        const latestOffline = hasOfflineDesktopSessionData();
        setOfflineCandidate(latestOffline);
        setErrorMsg(
          latestOffline.available
            ? (isHindi
                ? 'इंटरनेट उपलब्ध नहीं है। Google लॉगिन के लिए इंटरनेट चाहिए — स्थानीय डेटा खोलने के लिए नीचे "Continue in Offline Desktop Mode" बटन दबाएँ।'
                : 'No internet connection. Google Sign-In requires internet — click "Continue in Offline Desktop Mode" below to access your local data.')
            : (isHindi
                ? 'इंटरनेट कनेक्शन नहीं है। कृपया नेटवर्क जाँचें और पुनः प्रयास करें।'
                : 'No internet connection. Please check your network and try again.')
        );
      } else if (err?.code === 'auth/operation-not-allowed') {
        setErrorMsg(
          isHindi
            ? 'Google साइन-इन अभी HisabVeda Secure Cloud पर सक्षम नहीं है। कृपया ईमेल या मोबाइल OTP आज़माएँ।'
            : 'Google Sign-In is currently unavailable in HisabVeda Secure Cloud. Please try Email or Mobile OTP.'
        );
      } else if (err?.code === 'auth/api-key-not-valid') {
        setErrorMsg(
          getFirebaseConfigErrorMessage(isHindi) ||
            (isHindi
              ? 'HisabVeda Secure Cloud सेवा अस्थायी रूप से अनुपलब्ध है। कृपया थोड़ी देर बाद पुनः प्रयास करें।'
              : 'HisabVeda Secure Cloud authentication is temporarily unavailable. Please try again shortly.')
        );
      } else {
        setErrorMsg(
          sanitizeUserErrorMessage(err, isHindi ? 'Google लॉगिन असफल रहा।' : 'Google Sign-In failed. Please try again.')
        );
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setProviderDisabledNotice(false);

    if (!email.trim() || !password) {
      setErrorMsg(isHindi ? 'Email और Password दोनों दर्ज करें।' : 'Please enter both Email and Password.');
      return;
    }

    setIsLoading(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        await attemptOfflineCredentialLogin();
        return;
      }

      const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
      const fbUser = userCredential.user;

      let userData: any = null;
      let userExists = false;
      try {
        const userDocRef = doc(db, 'users', fbUser.uid);
        const userDoc = await getDoc(userDocRef);
        userExists = userDoc.exists();
        userData = userExists ? userDoc.data() : null;
      } catch (profileErr) {
        if (isFirestoreQuotaError(profileErr)) {
          void pauseFirestoreForQuota();
        }
      }

      const loggedInUser: UserProfile = {
        id: fbUser.uid,
        name: (userData?.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'Admin User').slice(0, 120),
        role: (userData?.role as UserRole) || 'ADMIN',
        email: (fbUser.email || email.trim()).slice(0, 200),
        companyId: userData?.companyId || `cmp_${fbUser.uid}`,
        pin: String(userData?.pin || '').slice(0, 10)
      };

      if (fbUser.emailVerified && !userExists) {
        try {
          await setDoc(doc(db, 'users', fbUser.uid), loggedInUser);
        } catch (writeErr) {
          if (isFirestoreQuotaError(writeErr)) {
            void pauseFirestoreForQuota();
          }
        }
        onRegisterUser(loggedInUser);
      }

      await saveOfflineAuthProfile(loggedInUser, password);
      markExplicitLogout(false);
      markOfflineSessionActive(false);
      onLoginSuccess(loggedInUser);
    } catch (err: any) {
      console.error('Login Error:', err);
      if (isNetworkAuthError(err)) {
        await attemptOfflineCredentialLogin();
      } else if (err?.code === 'auth/operation-not-allowed') {
        setProviderDisabledNotice('EMAIL');
        setErrorMsg(
          isHindi
            ? 'Email/Password साइन-इन अभी सक्रिय नहीं है। तुरंत लॉगिन करने के लिए ऊपर दिए "Continue with Google" बटन पर क्लिक करें।'
            : 'Email/Password sign-in is currently unavailable. Click "Continue with Google" above to sign in immediately.'
        );
      } else if (err?.code === 'auth/user-not-found' || err?.code === 'auth/invalid-credential' || err?.code === 'auth/wrong-password') {
        setErrorMsg(
          isHindi
            ? 'गलत ईमेल या पासवर्ड! यदि आपका पासवर्ड याद नहीं है या नया अकाउंट है, तो "Continue with Google" चुनें या पासवर्ड रीसेट करें।'
            : 'Invalid Email or Password. Use "Forgot Password?" to reset, or click "Continue with Google" / Sign Up.'
        );
      } else if (err?.code === 'auth/api-key-not-valid') {
        setErrorMsg(
          getFirebaseConfigErrorMessage(isHindi) ||
            (isHindi
              ? 'HisabVeda Secure Cloud सेवा अस्थायी रूप से अनुपलब्ध है। कृपया थोड़ी देर बाद पुनः प्रयास करें।'
              : 'HisabVeda Secure Cloud authentication is temporarily unavailable. Please try again shortly.')
        );
      } else {
        setErrorMsg(
          sanitizeUserErrorMessage(err, isHindi ? 'लॉगिन असफल रहा। कृपया पुनः प्रयास करें।' : 'Sign-in failed. Please try again.')
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setProviderDisabledNotice(false);

    if (!signupName.trim() || !signupEmail.trim() || signupPassword.length < 6) {
      setErrorMsg(
        isHindi
          ? 'नाम, ईमेल और कम से कम 6 अक्षरों का पासवर्ड दर्ज करें।'
          : 'Please enter Name, Email, and a Password of at least 6 characters.'
      );
      return;
    }

    setIsLoading(true);
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, signupEmail.trim(), signupPassword);
      const fbUser = userCredential.user;
      const uniqueCompanyId = `cmp_${fbUser.uid}`;

      const newUser: UserProfile = {
        id: fbUser.uid,
        name: signupName.trim().slice(0, 120),
        role: signupRole,
        email: signupEmail.trim().slice(0, 200),
        ...(signupPhone.trim() ? { phone: signupPhone.trim().slice(0, 30) } : {}),
        companyId: uniqueCompanyId,
        pin: ''
      };

      notifyNewUserSignup({
        uid: fbUser.uid,
        name: newUser.name,
        email: newUser.email,
        phone: newUser.phone,
        provider: 'Email & Password',
      });

      if (fbUser.emailVerified) {
        try {
          await setDoc(doc(db, 'users', fbUser.uid), newUser);
        } catch (writeErr) {
          if (isFirestoreQuotaError(writeErr)) {
            void pauseFirestoreForQuota();
          }
        }
      } else {
        await sendEmailVerification(fbUser).catch(() => {});
      }

      await saveOfflineAuthProfile(newUser, signupPassword);
      markExplicitLogout(false);
      markOfflineSessionActive(false);
      onRegisterUser(newUser);
      onLoginSuccess(newUser);
    } catch (err: any) {
      console.error('Signup Error:', err);
      if (err?.code === 'auth/operation-not-allowed') {
        setProviderDisabledNotice('EMAIL');
        setErrorMsg(
          isHindi
            ? 'Email/Password साइन-अप अभी सक्रिय नहीं है। आप "Continue with Google" से सीधे नया खाता बना सकते हैं।'
            : 'Email/Password sign-up is currently unavailable. Use "Continue with Google" to register immediately.'
        );
      } else if (err?.code === 'auth/email-already-in-use') {
        setErrorMsg(isHindi ? 'यह ईमेल पहले से पंजीकृत है। कृपया लॉगिन करें।' : 'This email is already registered. Please sign in.');
      } else {
        setErrorMsg(
          sanitizeUserErrorMessage(err, isHindi ? 'पंजीकरण असफल रहा। कृपया पुनः प्रयास करें।' : 'Registration failed. Please try again.')
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendEmailReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim() || !resetEmail.includes('@')) {
      setErrorMsg(isHindi ? 'कृपया मान्य ईमेल आईडी दर्ज करें।' : 'Please enter a valid email address.');
      return;
    }

    setIsSendingEmail(true);
    setErrorMsg('');
    setProviderDisabledNotice(false);
    try {
      await sendPasswordResetEmail(auth, resetEmail.trim());
      setSuccessMsg(
        isHindi
          ? `पासवर्ड रीसेट लिंक "${resetEmail}" पर भेज दिया गया है। अपना इनबॉक्स/स्पैम फोल्डर चेक करें।`
          : `Password reset link sent to "${resetEmail}". Please check your Inbox or Spam folder.`
      );
      setShowForgot(false);
    } catch (err: any) {
      if (err?.code === 'auth/operation-not-allowed') {
        setProviderDisabledNotice('EMAIL');
        setErrorMsg(
          isHindi
            ? 'Email/Password प्रदाता बंद होने के कारण रीसेट ईमेल नहीं भेजा जा सका। कृपया "Continue with Google" से लॉगिन करें।'
            : 'Password reset email is currently unavailable. Please sign in using "Continue with Google".'
        );
        setShowForgot(false);
      } else {
        setErrorMsg(
          isHindi
            ? 'ईमेल भेजने में समस्या आई। सुनिश्चित करें कि यह ईमेल पंजीकृत है या "Continue with Google" आज़माएँ।'
            : 'Failed to send reset email. Verify this email is registered with Email/Password or sign in with Google.'
        );
      }
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleSendMobileOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setProviderDisabledNotice(false);

    const cleanPhone = normalizeIndianMobile(otpPhone);
    if (!isValidIndianMobile(cleanPhone)) {
      setErrorMsg(
        isHindi
          ? 'कृपया 10 अंकों का मान्य भारतीय मोबाइल नंबर (+91) दर्ज करें।'
          : 'Please enter a valid 10-digit Indian mobile number (+91).'
      );
      return;
    }

    const containerEl = typeof document !== 'undefined' ? document.getElementById('auth-recaptcha-container') : null;
    if (!containerEl) {
      setErrorMsg(
        isHindi
          ? 'reCAPTCHA सत्यापन लोड नहीं हो सका। कृपया पुनः प्रयास करें।'
          : 'reCAPTCHA verifier container is not ready. Please try again.'
      );
      return;
    }

    setIsSendingOtp(true);
    try {
      clearAuthRecaptcha();
      const formattedPhone = `+91${cleanPhone}`;

      const primaryVerifier = new RecaptchaVerifier(auth, containerEl, { size: 'invisible' });
      otpRecaptchaRef.current = primaryVerifier;
      const result = await signInWithPhoneNumber(auth, formattedPhone, primaryVerifier);
      otpConfirmationRef.current = result;

      setOtpStep('verify');
      setOtpCode('');
      setResendCooldownSec(30);
      setSuccessMsg(
        isHindi
          ? `+91 ${cleanPhone} पर 6-अंकों का SMS OTP भेजा गया है। कृपया अपना SMS इनबॉक्स देखें।`
          : `6-digit SMS OTP sent to +91 ${cleanPhone}. Please check your messages.`
      );
    } catch (err: any) {
      clearAuthRecaptcha();
      otpConfirmationRef.current = null;
      const errCode = String(err?.code || '').toLowerCase();
      if (errCode === 'auth/operation-not-allowed') {
        setProviderDisabledNotice('PHONE');
      }
      setErrorMsg(formatFirebasePhoneAuthError(err, isHindi));
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyMobileOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setProviderDisabledNotice(false);

    const cleanPhone = normalizeIndianMobile(otpPhone);
    const cleanOtp = otpCode.replace(/\D+/g, '');

    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorMsg(
        isHindi
          ? 'कृपया 6-अंकों का मान्य OTP दर्ज करें।'
          : 'Please enter the valid 6-digit SMS OTP code.'
      );
      return;
    }

    if (!otpConfirmationRef.current) {
      setErrorMsg(
        isHindi
          ? 'OTP सत्र समाप्त हो गया है। कृपया पहले "OTP भेजें" पर क्लिक करें।'
          : 'OTP session expired. Please click "Send OTP" first.'
      );
      setOtpStep('enter');
      return;
    }

    setIsVerifyingOtp(true);
    try {
      const credential = await otpConfirmationRef.current.confirm(cleanOtp);
      const fbUser = credential.user;
      const firebasePhoneIdToken = await fbUser.getIdToken();
      clearAuthRecaptcha();

      // Hydrate or create Firestore `/users/{uid}` on the primary Firebase project
      let userData: any = null;
      let userExists = false;
      try {
        const userDocRef = doc(db, 'users', fbUser.uid);
        const userDoc = await getDoc(userDocRef);
        userExists = userDoc.exists();
        userData = userExists ? userDoc.data() : null;
      } catch (profileErr) {
        if (isFirestoreQuotaError(profileErr)) {
          void pauseFirestoreForQuota();
        }
      }

      const enteredFullName = otpFullName.trim();
      const enteredBizName = otpBusinessName.trim();
      const resolvedName = (
        userData?.name ||
        enteredFullName ||
        enteredBizName ||
        fbUser.displayName ||
        `Mobile User (${cleanPhone.slice(-4)})`
      ).slice(0, 120);
      const resolvedBiz = (userData?.businessName || enteredBizName || '').slice(0, 160);
      const resolvedEmail = (
        userData?.email ||
        fbUser.email ||
        `${cleanPhone}@mobile.hisabveda.local`
      ).slice(0, 200);

      const loggedInUser: UserProfile = {
        id: fbUser.uid,
        name: resolvedName,
        role: (userData?.role as UserRole) || 'ADMIN',
        email: resolvedEmail,
        phone: (userData?.phone || fbUser.phoneNumber || `+91 ${cleanPhone}`).slice(0, 30),
        companyId: userData?.companyId || `cmp_${fbUser.uid}`,
        pin: String(userData?.pin || '').slice(0, 10),
        ...(resolvedBiz ? { businessName: resolvedBiz } : {}),
        ...(userData?.address ? { address: String(userData.address).slice(0, 400) } : {}),
        ...(userData?.gstin ? { gstin: String(userData.gstin).slice(0, 20) } : {}),
      };

      if (!userExists) {
        try {
          await setDoc(doc(db, 'users', fbUser.uid), loggedInUser);
        } catch (writeErr) {
          if (isFirestoreQuotaError(writeErr)) {
            void pauseFirestoreForQuota();
          }
        }
      }

      // Sync verified mobile state + EmailJS admin lead alert so MobileOtpGateModal never re-prompts
      const deviceType = detectVerificationDeviceType();
      const machineId = getActiveVerificationMachineId();
      const leadFullName = resolvedName.length >= 2 ? resolvedName : `Mobile User ${cleanPhone}`;
      const leadBusinessName = resolvedBiz.length >= 2 ? resolvedBiz : leadFullName;

      const leadResult = await verifyMobileOtpAndTrackLead({
        fullName: leadFullName,
        businessName: leadBusinessName,
        phone: cleanPhone,
        firebasePhoneIdToken,
        deviceType,
        machineId,
      });

      if (!leadResult.success) {
        const nowMs = Date.now();
        saveVerifiedMobileState({
          id: `lead_${nowMs}_${fbUser.uid.slice(0, 6)}`,
          fullName: leadFullName,
          businessName: leadBusinessName,
          phone: cleanPhone,
          countryCode: '+91',
          deviceType,
          machineId,
          provider: 'FIREBASE_PHONE_AUTH',
          verifiedAtMs: nowMs,
          verifiedAtIso: new Date(nowMs).toISOString(),
          ownerUid: fbUser.uid,
        });
        void sendEmailJsLeadAlert({
          user_name: leadFullName,
          business_name: leadBusinessName,
          mobile: cleanPhone,
          device_type: deviceType,
          machine_id: machineId,
          timestampMs: nowMs,
        });
      }

      try {
        localStorage.setItem(`hv_signup_alert_sent_${fbUser.uid}`, new Date().toISOString());
      } catch {
        // ignore storage quota errors
      }

      if (!userExists) {
        onRegisterUser(loggedInUser);
      }
      await saveOfflineAuthProfile(loggedInUser);
      markExplicitLogout(false);
      markOfflineSessionActive(false);
      onLoginSuccess(loggedInUser);
    } catch (err: any) {
      setErrorMsg(formatFirebasePhoneAuthError(err, isHindi));
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  return (
    <div className="hv-app-shell hv-canvas min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 font-sans relative overflow-x-hidden overflow-y-auto">
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-indigo-600/20 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-amber-600/20 rounded-full blur-3xl pointer-events-none"></div>

      <div className="w-full max-w-md box-border bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl space-y-5 relative z-10 backdrop-blur-xl my-4">
        {onBackToWebsite && (
          <div className="flex justify-start">
            <button
              type="button"
              onClick={onBackToWebsite}
              className="text-xs font-semibold text-indigo-500 hover:underline transition cursor-pointer"
            >
              ← {isHindi ? 'hisabveda.com वेबसाइट पर वापस जाएं' : 'Back to hisabveda.com'}
            </button>
          </div>
        )}
        <div className="text-center space-y-2.5">
          <div className="flex justify-center mb-1">
            <SnaLogo size="xl" variant="full" showText={false} />
          </div>
          <h1 className="text-xl font-black text-[var(--text-primary)] tracking-tight">
            {portalMode ? 'HisabVeda Customer Portal' : 'HisabVeda ERP'}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            {portalMode
              ? isHindi
                ? 'लाइसेंस, HWID ट्रांसफर, रसीदें एवं सपोर्ट पोर्टल'
                : 'Manage Licenses, HWID Resets, Downloads & Official Receipts'
              : isHindi
                ? 'सुरक्षित मल्टी-यूजर क्लाउड अकाउंटिंग पोर्टल'
                : 'Secure Multi-Tenant Cloud Accounting Portal'}
          </p>
        </div>

        {!isOnline && (
          <div className="hv-pill-amber border p-3 rounded-xl text-xs font-semibold flex items-start gap-2">
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">
                {isHindi ? 'ऑफ़लाइन मोड सक्रिय (इंटरनेट उपलब्ध नहीं)' : 'Offline Mode Detected (No Internet)'}
              </p>
              <p className="text-[11px] font-medium">
                {offlineCandidate.available
                  ? (isHindi
                      ? 'आप बिना इंटरनेट के भी अपने स्थानीय कंपनी डेटा और लाइसेंस के साथ काम जारी रख सकते हैं।'
                      : 'You can continue working with your local company data and active license without internet.')
                  : (isHindi
                      ? 'कृपया कैश्ड ईमेल पासवर्ड से साइन इन करें या एक बार इंटरनेट से जुड़ें।'
                      : 'Sign in with a previously cached email password, or reconnect once to sync your account.')}
              </p>
            </div>
          </div>
        )}

        {(isDesktopRuntime || !isOnline) && offlineCandidate.available && offlineCandidate.user && (
          <button
            type="button"
            onClick={() => enterOfflineDesktopMode(offlineCandidate.user!)}
            disabled={isLoading || isGoogleLoading}
            className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-bold py-3 px-4 rounded-xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2.5 transition text-sm cursor-pointer border border-emerald-400/40"
          >
            <HardDrive className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {isHindi
                ? 'ऑफ़लाइन डेस्कटॉप मोड में जारी रखें'
                : 'Continue in Offline Desktop Mode'}
            </span>
          </button>
        )}
        {(isDesktopRuntime || !isOnline) && offlineCandidate.available && offlineCandidate.companyLabel && (
          <p className="text-[10px] text-center text-[var(--text-muted)] -mt-3 truncate">
            {isHindi ? 'स्थानीय खाता: ' : 'Local account: '}
            <span className="font-semibold text-[var(--text-secondary)]">{offlineCandidate.companyLabel}</span>
            {offlineCandidate.hasLicense ? (isHindi ? ' · सक्रिय लाइसेंस' : ' · Licensed') : ''}
          </p>
        )}

        {/* One-Click Google Sign-In (Works directly with Firebase Auth) */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isGoogleLoading || isLoading}
          className="w-full bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 font-bold py-3 px-4 rounded-xl shadow-lg flex items-center justify-center gap-2.5 transition text-sm cursor-pointer border border-slate-300"
        >
          {isGoogleLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span className="text-slate-900">{isHindi ? 'Google से जुड़ रहा है...' : 'Connecting with Google...'}</span>
            </>
          ) : (
            <>
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              <span className="text-slate-900">{isHindi ? 'Google से तुरंत लॉगिन करें (Gmail)' : 'Continue with Google'}</span>
            </>
          )}
        </button>

        <div className="relative flex items-center py-0.5">
          <div className="flex-grow border-t border-[var(--border-primary)]"></div>
          <span className="flex-shrink mx-3 text-[11px] font-semibold uppercase text-[var(--text-muted)]">
            {isHindi ? 'या ईमेल / मोबाइल OTP से लॉगिन करें' : 'or sign in with'}
          </span>
          <div className="flex-grow border-t border-[var(--border-primary)]"></div>
        </div>

        <div className="grid grid-cols-3 gap-1 bg-[var(--bg-elevated)] p-1 rounded-2xl border border-[var(--border-primary)] text-[11px] sm:text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setActiveTab('LOGIN');
              setErrorMsg('');
              setSuccessMsg('');
              setProviderDisabledNotice(false);
              clearAuthRecaptcha();
            }}
            className={`py-2 px-1.5 rounded-xl transition flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              activeTab === 'LOGIN' ? 'bg-indigo-600 text-white hv-keep-white shadow-md' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" />
            <span>{isHindi ? 'लॉगिन' : 'Sign In'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('SIGNUP');
              setErrorMsg('');
              setSuccessMsg('');
              setProviderDisabledNotice(false);
              clearAuthRecaptcha();
            }}
            className={`py-2 px-1.5 rounded-xl transition flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              activeTab === 'SIGNUP' ? 'bg-amber-600 text-white hv-keep-white shadow-md' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>{isHindi ? 'नया खाता' : 'Sign Up'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('MOBILE_OTP');
              setErrorMsg('');
              setSuccessMsg('');
              setProviderDisabledNotice(false);
            }}
            className={`py-2 px-1.5 rounded-xl transition flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
              activeTab === 'MOBILE_OTP' ? 'bg-emerald-600 text-white hv-keep-white shadow-md' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span>{isHindi ? 'मोबाइल OTP' : 'Mobile OTP'}</span>
          </button>
        </div>

        {!firebaseConfigStatus.isValid && (
          <div className="hv-pill-amber border p-3 rounded-xl text-xs font-semibold flex items-start gap-2">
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
          <div className="hv-pill-rose border p-3 rounded-xl text-xs font-semibold space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {providerDisabledNotice && (
              <div className="text-[11px] bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-lg p-2.5 text-[var(--text-secondary)] space-y-1">
                <p className="font-bold text-amber-500">
                  {providerDisabledNotice === 'PHONE'
                    ? (isHindi ? 'मोबाइल OTP विकल्प सूचना:' : 'Alternative Sign-In Options:')
                    : (isHindi ? 'त्वरित साइन-इन विकल्प:' : 'Recommended Sign-In Method:')}
                </p>
                <p>
                  {providerDisabledNotice === 'PHONE'
                    ? (isHindi ? 'कृपया ऊपर "Continue with Google" या ईमेल साइन-इन उपयोग करें।' : 'Please use "Continue with Google" or Email Sign-In while SMS gateway is offline.')
                    : (isHindi ? 'तुरंत प्रवेश के लिए "Continue with Google" का उपयोग करें।' : 'Please use "Continue with Google" above for instant access.')}
                </p>
              </div>
            )}
          </div>
        )}

        {successMsg && (
          <div className="hv-pill-emerald border p-3 rounded-xl text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* LOGIN FORM */}
        {activeTab === 'LOGIN' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1.5 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-indigo-500" />
                <span>{isHindi ? 'ईमेल आईडी *' : 'Email Address *'}</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-medium focus:border-indigo-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-indigo-500" />
                  <span>{isHindi ? 'पासवर्ड *' : 'Password *'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{showPassword ? (isHindi ? 'छुपाएं' : 'Hide') : (isHindi ? 'दिखाएं' : 'Show')}</span>
                </button>
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-mono focus:border-indigo-500 focus:outline-none"
                required
              />
              <div className="flex justify-between items-center mt-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setResetEmail(email || '');
                    setShowForgot(true);
                  }}
                  className="text-amber-500 hover:underline font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'पासवर्ड भूल गए? (Reset)' : 'Forgot Password?'}</span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || isGoogleLoading}
              className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white hv-keep-white font-bold py-3 rounded-xl shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 transition text-sm cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isHindi ? 'लॉगिन हो रहा है...' : 'Signing in...'}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>{isHindi ? 'लॉग इन करें' : 'Sign In'}</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* SIGNUP FORM */}
        {activeTab === 'SIGNUP' && (
          <form onSubmit={handleSignupSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-amber-500" />
                <span>{isHindi ? 'पूरा नाम *' : 'Full Name *'}</span>
              </label>
              <input
                type="text"
                value={signupName}
                onChange={(e) => setSignupName(e.target.value)}
                placeholder="e.g. Ramesh Kumar"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-medium focus:border-amber-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-amber-500" />
                <span>{isHindi ? 'ईमेल आईडी *' : 'Email Address *'}</span>
              </label>
              <input
                type="email"
                value={signupEmail}
                onChange={(e) => setSignupEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-medium focus:border-amber-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-amber-500" />
                <span>{isHindi ? 'मोबाइल / व्हाट्सऐप नंबर (वैकल्पिक)' : 'Phone / WhatsApp Number (Optional)'}</span>
              </label>
              <input
                type="tel"
                value={signupPhone}
                onChange={(e) => setSignupPhone(e.target.value)}
                placeholder="+91 9876543210"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-mono focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-amber-500" />
                <span>{isHindi ? 'पासवर्ड (कम से कम 6 अक्षर) *' : 'Password (min 6 chars) *'}</span>
              </label>
              <input
                type="password"
                value={signupPassword}
                onChange={(e) => setSignupPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-mono focus:border-amber-500 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isHindi ? 'यूजर भूमिका (User Role) *' : 'Account Privilege Role *'}
              </label>
              <select
                value={signupRole}
                onChange={(e) => setSignupRole(e.target.value as UserRole)}
                className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-medium focus:border-amber-500 focus:outline-none"
              >
                {ALL_USER_ROLES.map((roleOpt) => {
                  const meta = ROLE_METADATA[roleOpt];
                  return (
                    <option key={roleOpt} value={roleOpt}>
                      {isHindi ? meta.labelHi : meta.labelEn}
                    </option>
                  );
                })}
              </select>
              <p className="text-[10px] text-[var(--text-muted)] mt-1">
                {isHindi ? ROLE_METADATA[signupRole].summaryHi : ROLE_METADATA[signupRole].summaryEn}
              </p>
            </div>

            <button
              type="submit"
              disabled={isLoading || isGoogleLoading}
              className="w-full bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white hv-keep-white font-bold py-3 rounded-xl shadow-lg shadow-amber-600/30 flex items-center justify-center gap-2 transition text-sm cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isHindi ? 'खाता बनाया जा रहा है...' : 'Creating Account...'}</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>{isHindi ? 'खाता बनाएँ एवं लॉगिन करें' : 'Register & Sign In'}</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* MOBILE OTP AUTHENTICATION FORM */}
        {activeTab === 'MOBILE_OTP' && (
          otpStep === 'enter' ? (
            <form onSubmit={handleSendMobileOtp} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isHindi ? 'पूरा नाम (नए यूजर के लिए)' : 'Full Name (For first-time users)'}</span>
                </label>
                <input
                  type="text"
                  value={otpFullName}
                  onChange={(e) => setOtpFullName(e.target.value)}
                  placeholder={isHindi ? 'जैसे: रमेश कुमार' : 'e.g. Ramesh Kumar'}
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-medium focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isHindi ? 'बिज़नेस / फर्म का नाम (वैकल्पिक)' : 'Business / Firm Name (Optional)'}</span>
                </label>
                <input
                  type="text"
                  value={otpBusinessName}
                  onChange={(e) => setOtpBusinessName(e.target.value)}
                  placeholder={isHindi ? 'जैसे: श्री गणेश ट्रेडर्स' : 'e.g. Shree Ganesh Traders'}
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-medium focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{isHindi ? '10-अंकों का मोबाइल नंबर (+91) *' : '10-Digit Indian Mobile (+91) *'}</span>
                  </span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                    {normalizeIndianMobile(otpPhone).length}/10
                  </span>
                </label>
                <div className="flex items-stretch">
                  <span className="inline-flex items-center px-3 rounded-l-xl bg-[var(--bg-elevated)] border border-r-0 border-[var(--border-subtle)] text-[var(--text-primary)] font-bold font-mono text-xs select-none">
                    🇮🇳 +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={otpPhone}
                    onChange={(e) => setOtpPhone(normalizeIndianMobile(e.target.value))}
                    placeholder="9876543210"
                    className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-r-xl p-3 text-[var(--text-primary)] font-mono font-bold tracking-wide focus:border-emerald-500 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSendingOtp || isGoogleLoading}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white hv-keep-white font-bold py-3 rounded-xl shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 transition text-sm cursor-pointer"
              >
                {isSendingOtp ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isHindi ? 'OTP भेजा जा रहा है...' : 'Sending SMS OTP...'}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>{isHindi ? 'OTP भेजें' : 'Send OTP'}</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyMobileOtp} className="space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2 bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-xl px-3 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="font-mono font-bold text-[var(--text-primary)] truncate">
                    +91 {normalizeIndianMobile(otpPhone)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep('enter');
                    setOtpCode('');
                    setErrorMsg('');
                    setSuccessMsg('');
                    setProviderDisabledNotice(false);
                    clearAuthRecaptcha();
                  }}
                  className="text-[11px] font-bold text-indigo-500 hover:underline shrink-0 cursor-pointer"
                >
                  {isHindi ? 'नंबर बदलें' : 'Change Number'}
                </button>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{isHindi ? '6-अंकों का SMS OTP दर्ज करें *' : 'Enter 6-Digit SMS OTP *'}</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                  placeholder="• • • • • •"
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-center text-base sm:text-lg tracking-[0.45em] font-mono font-black text-[var(--text-primary)] focus:border-emerald-500 focus:outline-none"
                  required
                  autoFocus
                />
              </div>

              <button
                type="submit"
                disabled={isVerifyingOtp || isSendingOtp}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white hv-keep-white font-bold py-3 rounded-xl shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 transition text-sm cursor-pointer"
              >
                {isVerifyingOtp ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isHindi ? 'सत्यापन हो रहा है...' : 'Verifying OTP...'}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{isHindi ? 'सत्यापित करें और लॉगिन करें' : 'Verify & Login'}</span>
                  </>
                )}
              </button>

              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] pt-0.5">
                <span>{isHindi ? 'OTP नहीं मिला?' : "Didn't receive SMS OTP?"}</span>
                <button
                  type="button"
                  disabled={resendCooldownSec > 0 || isSendingOtp}
                  onClick={() => void handleSendMobileOtp()}
                  className="font-bold text-emerald-500 hover:underline disabled:opacity-50 disabled:no-underline flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${isSendingOtp ? 'animate-spin' : ''}`} />
                  <span>
                    {resendCooldownSec > 0
                      ? (isHindi ? `पुनः भेजें (${resendCooldownSec}s)` : `Resend OTP (${resendCooldownSec}s)`)
                      : (isHindi ? 'OTP पुनः भेजें' : 'Resend OTP')}
                  </span>
                </button>
              </div>
            </form>
          )
        )}

        {/* Always-mounted compact verification host for HisabVeda Cloud Phone Authentication */}
        <div className={activeTab === 'MOBILE_OTP' ? 'space-y-1.5' : ''}>
          <div id="auth-recaptcha-container" className="min-h-[1px] flex justify-center" />
          {activeTab === 'MOBILE_OTP' && (
            <p className="text-[10px] text-center text-[var(--text-muted)] flex items-center justify-center gap-1">
              <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
              <span>
                {isHindi
                  ? 'HisabVeda Secure Cloud द्वारा सुरक्षित मोबाइल OTP लॉगिन'
                  : 'Secured by HisabVeda Secure Cloud Mobile Verification'}
              </span>
            </p>
          )}
        </div>

        {onOpenCaAuditorMode && !portalMode && (
          <div className="pt-3 border-t border-[var(--border-primary)] space-y-2">
            <button
              type="button"
              onClick={onOpenCaAuditorMode}
              className="w-full py-2.5 px-4 rounded-xl hv-pill-emerald border font-extrabold text-xs flex items-center justify-center gap-2 transition hover:brightness-95 cursor-pointer shadow-sm whitespace-normal text-center leading-snug break-words"
            >
              <Eye className="w-4 h-4 shrink-0" />
              <span>Open as CA / Auditor (Free Read-Only Viewer)</span>
            </button>
            <p className="text-[11px] text-center text-[var(--text-muted)] break-words">
              {isHindi
                ? 'बिना किसी लाइसेंस कुंजी के क्लाइंट .hvbackup / डेटाबेस देखें और Tally XML या Excel में एक्सपोर्ट करें'
                : 'No license key required · Load client .hvbackup / database files & export Tally XML or Excel'}
            </p>
          </div>
        )}
      </div>

      {/* Forgot Password Modal */}
      {showForgot && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl sm:rounded-3xl p-4 sm:p-6 w-[95vw] sm:w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto shadow-2xl space-y-4 text-[var(--text-primary)] relative box-border">
            <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-3">
              <h3 className="text-sm font-bold flex items-center gap-2 text-[var(--text-primary)]">
                <KeyRound className="w-4 h-4 text-amber-500" />
                <span>{isHindi ? 'पासवर्ड रीसेट लिंक भेजें' : 'Send Password Reset Link'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowForgot(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 rounded-lg hover:bg-[var(--hover-surface)] text-xs cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendEmailReset} className="space-y-4 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'पंजीकृत ईमेल आईडी दर्ज करें:' : 'Registered Email Address:'}
                </label>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3 text-[var(--text-primary)] font-medium focus:border-amber-500 focus:outline-none"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForgot(false)}
                  className="px-4 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] rounded-xl text-xs font-semibold cursor-pointer"
                >
                  {isHindi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSendingEmail}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white hv-keep-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow"
                >
                  {isSendingEmail ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{isHindi ? 'भेजा जा रहा है...' : 'Sending...'}</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'रीसेट लिंक भेजें' : 'Send Reset Link'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
