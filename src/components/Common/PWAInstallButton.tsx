import React, { useState } from 'react';
import {
  Download,
  ExternalLink,
  Monitor,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { isElectronDesktopRuntime } from '../../utils/storage';
import { isRunningInIframe, resolvePublicAppUrl } from '../../utils/desktopShortcut';
import {
  WINDOWS_SETUP_ZIP_DOWNLOAD_URL,
  WINDOWS_SETUP_ZIP_NAME,
  WINDOWS_ZIP_INSTALL_STEPS,
} from '../../utils/version';

interface PWAInstallButtonProps {
  variant?: 'header-compact' | 'desktop-header' | 'menu-item' | 'banner' | 'pill' | 'hero-mobile';
  isHindi?: boolean;
  darkSurface?: boolean;
  onBeforeAction?: () => void;
  onOpenFullSetup?: () => void;
  onDownloadWindowsZip?: () => void;
}

const BANNER_DISMISS_STORAGE_KEY = 'hv_pwa_install_banner_dismissed_v1';

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'pill',
  isHindi = false,
  darkSurface = false,
  onBeforeAction,
  onOpenFullSetup,
  onDownloadWindowsZip,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        window.sessionStorage?.getItem(BANNER_DISMISS_STORAGE_KEY) === '1'
      );
    } catch {
      return false;
    }
  });

  if (isInstalled || isElectronDesktopRuntime()) {
    return null;
  }

  if (variant === 'banner' && bannerDismissed) {
    return null;
  }

  const inIframe = isRunningInIframe();
  const standaloneUrl = resolvePublicAppUrl();

  const handleInstallClick = async () => {
    onBeforeAction?.();
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  const handleDismissBanner = () => {
    setBannerDismissed(true);
    try {
      window.sessionStorage?.setItem(BANNER_DISMISS_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  const guideModal = showGuideModal ? (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 animate-fadeIn"
      onClick={() => setShowGuideModal(false)}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 sm:p-5 shadow-2xl space-y-3.5 text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="HisabVeda"
              className="w-10 h-10 rounded-xl bg-white p-0.5 border border-[var(--border-subtle)] shrink-0 shadow-sm"
            />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-[var(--text-primary)] truncate">
                {isIOS
                  ? isHindi
                    ? 'iPhone / iPad पर ऐप इंस्टॉल करें'
                    : 'Install on iPhone / iPad'
                  : isHindi
                    ? 'HisabVeda मोबाइल ऐप इंस्टॉल करें'
                    : 'Install HisabVeda App'}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                {isHindi
                  ? 'होम स्क्रीन से 1-टैप फुल-स्क्रीन एवं ऑफ़लाइन एक्सेस'
                  : '1-tap home screen launch with offline support'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowGuideModal(false)}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <div className="space-y-2 text-xs text-[var(--text-secondary)] hv-elevated rounded-xl p-3 border border-[var(--border-primary)]">
            <div className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-indigo-600 text-white hv-keep-white text-[11px] font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <p className="leading-snug">
                {isHindi ? (
                  <>
                    Safari टूलबार में नीचे <strong>Share</strong>{' '}
                    <Share className="inline w-3.5 h-3.5 text-sky-500 mx-0.5" /> बटन दबाएँ।
                  </>
                ) : (
                  <>
                    Tap the <strong>Share</strong>{' '}
                    <Share className="inline w-3.5 h-3.5 text-sky-500 mx-0.5" /> button in the Safari toolbar.
                  </>
                )}
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-indigo-600 text-white hv-keep-white text-[11px] font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <p className="leading-snug">
                {isHindi ? (
                  <>
                    नीचे स्क्रॉल करके <strong>Add to Home Screen</strong>{' '}
                    <PlusSquare className="inline w-3.5 h-3.5 text-emerald-500 mx-0.5" /> चुनें।
                  </>
                ) : (
                  <>
                    Scroll down and tap <strong>Add to Home Screen</strong>{' '}
                    <PlusSquare className="inline w-3.5 h-3.5 text-emerald-500 mx-0.5" />.
                  </>
                )}
              </p>
            </div>
            <div className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-indigo-600 text-white hv-keep-white text-[11px] font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <p className="leading-snug">
                {isHindi ? (
                  <>ऊपर दाएँ <strong>Add</strong> दबाएँ — ऐप तुरंत इंस्टॉल हो जाएगा।</>
                ) : (
                  <>Tap <strong>Add</strong> at the top right to install.</>
                )}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="space-y-2 text-xs text-[var(--text-secondary)] hv-elevated rounded-xl p-3 border border-[var(--border-primary)]">
              <p className="font-bold text-emerald-500">
                {isHindi ? 'Android (Chrome / Edge)' : 'Android (Chrome / Edge)'}
              </p>
              <p className="leading-snug">
                {isHindi
                  ? 'ब्राउज़र के ऊपर दाएँ 3 डॉट्स (⋮) दबाएँ → "Install App" या "Add to Home screen" चुनें।'
                  : 'Tap the browser 3-dots menu (⋮) → select "Install App" or "Add to Home screen".'}
              </p>
            </div>
            <div className="space-y-1.5 text-xs text-[var(--text-secondary)] hv-elevated rounded-xl p-3 border border-[var(--border-primary)]">
              <p className="font-bold text-sky-500">
                {isHindi ? 'iPhone / iPad (Safari)' : 'iPhone / iPad (Safari)'}
              </p>
              <p className="leading-snug">
                {isHindi
                  ? 'Share बटन (⎋) दबाएँ → "Add to Home Screen" (+) चुनें → "Add" दबाएँ।'
                  : 'Tap Share (⎋) → scroll to "Add to Home Screen" (+) → tap "Add".'}
              </p>
            </div>
            <div className="space-y-1.5 text-xs text-[var(--text-secondary)] hv-elevated rounded-xl p-3 border border-[var(--border-primary)]">
              <p className="font-bold text-indigo-500 flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5 shrink-0" />
                <span>{isHindi ? 'Windows Desktop सेटअप (.ZIP)' : 'Windows Desktop Installer (.ZIP)'}</span>
              </p>
              <p className="leading-snug text-[11px]">{WINDOWS_ZIP_INSTALL_STEPS}</p>
              {onDownloadWindowsZip ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowGuideModal(false);
                    onDownloadWindowsZip();
                  }}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[11px] px-2.5 py-1.5 transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHindi ? 'Windows Setup (.zip) डाउनलोड करें' : 'Download Windows Setup (.zip)'}</span>
                </button>
              ) : (
                <a
                  href={WINDOWS_SETUP_ZIP_DOWNLOAD_URL}
                  download={WINDOWS_SETUP_ZIP_NAME}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[11px] px-2.5 py-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHindi ? 'Windows Setup (.zip) डाउनलोड करें' : 'Download Windows Setup (.zip)'}</span>
                </a>
              )}
            </div>
          </div>
        )}

        {inIframe && (
          <a
            href={standaloneUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs py-2.5 px-3 shadow transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>
              {isHindi
                ? '1-टैप इंस्टॉल के लिए नई टैब में खोलें'
                : 'Open Standalone Tab for 1-Tap Install'}
            </span>
          </a>
        )}

        <div className="flex items-center gap-2 pt-0.5">
          {onOpenFullSetup && (
            <button
              type="button"
              onClick={() => {
                setShowGuideModal(false);
                onOpenFullSetup();
              }}
              className="flex-1 py-2 px-3 rounded-xl hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-primary)] cursor-pointer"
            >
              {isHindi ? 'डेस्कटॉप / APK विकल्प' : 'Desktop / APK Hub'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowGuideModal(false)}
            className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold cursor-pointer"
          >
            {isHindi ? 'ठीक है' : 'Got it'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (variant === 'banner') {
    return (
      <>
        <div className="md:hidden hv-surface border-b border-emerald-500/35 bg-gradient-to-r from-emerald-600/12 via-teal-600/10 to-indigo-600/10 px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0 no-print">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="HisabVeda"
              className="w-7 h-7 rounded-lg bg-white p-0.5 border border-emerald-400/40 shrink-0 shadow-xs"
            />
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold text-[var(--text-primary)] truncate leading-tight">
                {isHindi ? 'HisabVeda ऐप इंस्टॉल करें' : 'Install HisabVeda App'}
              </p>
              <p className="text-[10px] text-[var(--text-muted)] truncate leading-tight">
                {isIOS
                  ? isHindi
                    ? 'iPhone होम स्क्रीन पर जोड़ें'
                    : 'Add to iPhone Home Screen'
                  : isHindi
                    ? 'ऑफ़लाइन व 1-टैप एक्सेस'
                    : '1-tap mobile & offline access'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-[11px] font-extrabold shadow-sm transition cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3 h-3 shrink-0" />
              <span>{isHindi ? 'इंस्टॉल' : 'Install'}</span>
            </button>
            <button
              type="button"
              onClick={handleDismissBanner}
              className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] cursor-pointer"
              aria-label="Dismiss install banner"
              title={isHindi ? 'बंद करें' : 'Dismiss'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {guideModal}
      </>
    );
  }

  if (variant === 'desktop-header') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-[11px] sm:text-xs shadow-sm border border-emerald-400/50 transition cursor-pointer whitespace-nowrap shrink-0"
          title={
            isHindi
              ? 'डेस्कटॉप ऐप इंस्टॉल करें (PWA / Windows Setup)'
              : 'Install Desktop App (Standalone PWA / Windows Setup)'
          }
        >
          <Monitor className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">
            {isHindi ? 'डेस्कटॉप ऐप इंस्टॉल करें' : 'Install Desktop App'}
          </span>
          <span className="sm:hidden">
            {isHindi ? 'इंस्टॉल' : 'Install'}
          </span>
        </button>
        {guideModal}
      </>
    );
  }

  if (variant === 'header-compact') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-[10.5px] sm:text-[11px] shadow-sm border border-emerald-400/40 transition cursor-pointer whitespace-nowrap shrink-0"
          title={
            isIOS
              ? isHindi
                ? 'iPhone पर ऐप इंस्टॉल करें'
                : 'Install on iPhone'
              : isHindi
                ? 'मोबाइल ऐप इंस्टॉल करें'
                : 'Install Mobile App'
          }
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden min-[380px]:inline">
            {isHindi ? 'इंस्टॉल' : 'Install'}
          </span>
        </button>
        {guideModal}
      </>
    );
  }

  if (variant === 'menu-item') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
            darkSurface
              ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-100'
              : 'hv-pill-emerald hover:brightness-95'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Smartphone className={`w-4 h-4 shrink-0 ${darkSurface ? 'text-emerald-300' : ''}`} />
            <span className="truncate">
              {isIOS
                ? isHindi
                  ? 'iPhone पर ऐप इंस्टॉल करें'
                  : 'Install App on iPhone'
                : isHindi
                  ? 'मोबाइल ऐप इंस्टॉल करें (1-Tap)'
                  : 'Install App (Android / iOS)'}
            </span>
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white hv-keep-white text-[10px] font-bold shrink-0">
            {isHindi ? 'इंस्टॉल' : 'Install'}
          </span>
        </button>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-white hv-keep-white shadow-sm transition cursor-pointer whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>
          {isIOS
            ? isHindi
              ? 'iPhone पर इंस्टॉल करें'
              : 'Install on iOS'
            : isHindi
              ? 'ऐप इंस्टॉल करें'
              : 'Install App'}
        </span>
      </button>
      {guideModal}
    </>
  );
};
