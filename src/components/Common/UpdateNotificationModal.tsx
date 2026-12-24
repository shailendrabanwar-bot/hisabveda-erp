import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  applyUpdateAndClearBrowserCaches,
  checkForServerBuildUpdate,
  isWebPwaRuntimeSupported,
  registerPwaUpdaterServiceWorker,
} from '../../utils/appUpdater';
import { isElectronDesktopRuntime } from '../../utils/storage';

interface SafeDesktopBridge {
  isDesktopApp?: boolean;
  confirmDownloadUpdate?: (downloadUrl?: string) => Promise<{ started?: boolean; error?: string }>;
  downloadUpdate?: (downloadUrl?: string) => Promise<{ started?: boolean; error?: string }>;
  installAndRestartUpdate?: () => Promise<void>;
  installUpdate?: () => Promise<void>;
  onSafeUpdateAvailable?: (cb: (info: any) => void) => (() => void) | void;
  onSafeUpdateProgress?: (cb: (prog: any) => void) => (() => void) | void;
  onSafeUpdateDownloaded?: (cb: (info: any) => void) => (() => void) | void;
  onSafeUpdateError?: (cb: (err: any) => void) => (() => void) | void;
}

type DesktopUpdateStage = 'idle' | 'available' | 'downloading' | 'downloaded' | 'error';

interface DesktopProgress {
  percent: number;
  transferred: number;
  total: number;
  bytesPerSecond: number;
}

const WEB_POLL_INTERVAL_MS = 5 * 60 * 1000;
const WEB_FOCUS_THROTTLE_MS = 30 * 1000;

function formatBytesMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return '';
  if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  return `${Math.round(bps / 1024)} KB/s`;
}

export const UpdateNotificationModal: React.FC = () => {
  const isDesktop = isElectronDesktopRuntime();

  // Desktop Electron .exe user-confirmed state
  const [desktopStage, setDesktopStage] = useState<DesktopUpdateStage>('idle');
  const [desktopVersion, setDesktopVersion] = useState<string>('');
  const [desktopNotes, setDesktopNotes] = useState<string>('');
  const [desktopDownloadUrl, setDesktopDownloadUrl] = useState<string>('');
  const [desktopProgress, setDesktopProgress] = useState<DesktopProgress>({
    percent: 0,
    transferred: 0,
    total: 0,
    bytesPerSecond: 0,
  });
  const [desktopError, setDesktopError] = useState<string>('');
  const [desktopHidden, setDesktopHidden] = useState(false);

  // Web / PWA prompt-mode state
  const [webUpdateVisible, setWebUpdateVisible] = useState(false);
  const [webVersion, setWebVersion] = useState<string | null>(null);
  const [webUpdating, setWebUpdating] = useState(false);
  const waitingSwRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastWebCheckAtRef = useRef<number>(0);
  const dismissedWebKeyRef = useRef<string | null>(null);
  const currentWebKeyRef = useRef<string>('pending-sw');

  // 1. Electron Desktop Safe Update Listeners (Never auto-downloads or auto-restarts)
  useEffect(() => {
    if (!isDesktop || typeof window === 'undefined') return;
    const bridge = (window as any).hisabvedaDesktop as SafeDesktopBridge | undefined;
    if (!bridge?.isDesktopApp) return;

    const cleanups: Array<() => void> = [];

    const offAvailable = bridge.onSafeUpdateAvailable?.((info: any) => {
      const ver = info?.version ? `v${String(info.version).replace(/^v/i, '')}` : 'New Version';
      setDesktopVersion(ver);
      setDesktopNotes(typeof info?.releaseNotes === 'string' ? info.releaseNotes.trim() : '');
      setDesktopDownloadUrl(typeof info?.downloadUrl === 'string' ? info.downloadUrl : '');
      setDesktopError('');
      setDesktopHidden(false);
      setDesktopStage((prev) => (prev === 'downloading' || prev === 'downloaded' ? prev : 'available'));
    });
    if (typeof offAvailable === 'function') cleanups.push(offAvailable);

    const offProgress = bridge.onSafeUpdateProgress?.((prog: any) => {
      setDesktopStage('downloading');
      setDesktopProgress({
        percent: Number(prog?.percent || 0),
        transferred: Number(prog?.transferred || 0),
        total: Number(prog?.total || 0),
        bytesPerSecond: Number(prog?.bytesPerSecond || 0),
      });
    });
    if (typeof offProgress === 'function') cleanups.push(offProgress);

    const offDownloaded = bridge.onSafeUpdateDownloaded?.((info: any) => {
      if (info?.version) {
        setDesktopVersion(`v${String(info.version).replace(/^v/i, '')}`);
      }
      if (typeof info?.releaseNotes === 'string' && info.releaseNotes.trim()) {
        setDesktopNotes(info.releaseNotes.trim());
      }
      setDesktopProgress((prev) => ({ ...prev, percent: 100 }));
      setDesktopError('');
      setDesktopHidden(false);
      setDesktopStage('downloaded');
    });
    if (typeof offDownloaded === 'function') cleanups.push(offDownloaded);

    const offError = bridge.onSafeUpdateError?.((err: any) => {
      setDesktopError(
        String(err?.message || 'Update check or download failed. Your workspace is safe.')
      );
      setDesktopHidden(false);
      setDesktopStage('error');
    });
    if (typeof offError === 'function') cleanups.push(offError);

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [isDesktop]);

  // 2. Web / Cloud App Safe Prompt-Mode Service Worker Detection (Never force-reloads)
  const checkWebWaitingUpdate = useCallback(async (force = false) => {
    if (isDesktop || !isWebPwaRuntimeSupported()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const now = Date.now();
    if (!force && lastWebCheckAtRef.current && now - lastWebCheckAtRef.current < WEB_FOCUS_THROTTLE_MS) {
      return;
    }
    lastWebCheckAtRef.current = now;

    try {
      const reg =
        waitingSwRegRef.current ||
        (typeof navigator !== 'undefined' &&
        'serviceWorker' in navigator &&
        typeof navigator.serviceWorker?.getRegistration === 'function'
          ? await navigator.serviceWorker.getRegistration().catch(() => null)
          : null);

      if (reg) {
        waitingSwRegRef.current = reg;
      }

      const result = await checkForServerBuildUpdate(reg);
      if (result.hasUpdate || reg?.waiting) {
        const key = `${result.latestVersion}::${result.serverBuildId || result.reason}`;
        currentWebKeyRef.current = key;
        if (result.latestVersion) {
          setWebVersion(result.latestVersion);
        }
        if (dismissedWebKeyRef.current !== key) {
          setWebUpdateVisible(true);
        }
      }
    } catch {
      // Non-fatal; never disrupt active customer session
    }
  }, [isDesktop]);

  useEffect(() => {
    if (isDesktop || !isWebPwaRuntimeSupported()) return;

    let mounted = true;

    void registerPwaUpdaterServiceWorker((reg) => {
      if (!mounted) return;
      waitingSwRegRef.current = reg;
      const key = currentWebKeyRef.current || 'sw-waiting';
      if (dismissedWebKeyRef.current !== key) {
        setWebUpdateVisible(true);
      }
    }).then((reg) => {
      if (mounted && reg) {
        waitingSwRegRef.current = reg;
        if (reg.waiting && dismissedWebKeyRef.current !== currentWebKeyRef.current) {
          setWebUpdateVisible(true);
        }
      }
    });

    const startupTimer = window.setTimeout(() => {
      void checkWebWaitingUpdate(true);
    }, 1500);

    const intervalId = window.setInterval(() => {
      void checkWebWaitingUpdate(true);
    }, WEB_POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkWebWaitingUpdate(false);
      }
    };

    const handlePreloadError = () => {
      if (mounted) {
        setWebUpdateVisible(true);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('vite:preloadError', handlePreloadError);

    return () => {
      mounted = false;
      window.clearTimeout(startupTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('vite:preloadError', handlePreloadError);
    };
  }, [isDesktop, checkWebWaitingUpdate]);

  const handleConfirmDesktopDownload = async () => {
    const bridge = (window as any).hisabvedaDesktop as SafeDesktopBridge | undefined;
    if (!bridge) return;
    setDesktopError('');
    setDesktopStage('downloading');
    try {
      const fn = bridge.confirmDownloadUpdate || bridge.downloadUpdate;
      const res = await fn?.(desktopDownloadUrl || undefined);
      if (res && res.started === false && res.error) {
        setDesktopError(res.error);
        setDesktopStage('error');
      }
    } catch (err: any) {
      setDesktopError(err?.message || 'Unable to start update download.');
      setDesktopStage('error');
    }
  };

  const handleInstallAndRestart = async () => {
    const bridge = (window as any).hisabvedaDesktop as SafeDesktopBridge | undefined;
    if (!bridge) return;
    const fn = bridge.installAndRestartUpdate || bridge.installUpdate;
    await fn?.();
  };

  const handleConfirmWebUpdate = async () => {
    setWebUpdating(true);
    try {
      const reg = waitingSwRegRef.current;
      if (reg?.waiting && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (!settled) {
              settled = true;
              resolve();
            }
          };
          const onControllerChange = () => {
            navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
            finish();
          };
          navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
          try {
            reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
          } catch {
            // fallback below
          }
          window.setTimeout(finish, 900);
        });
      }
    } catch {
      // proceed to safe cache cleanup & reload
    }
    await applyUpdateAndClearBrowserCaches();
  };

  // Render Desktop Confirmation Modal / Card
  if (isDesktop && desktopStage !== 'idle' && !desktopHidden) {
    const pct = Math.min(100, Math.max(0, Math.round(desktopProgress.percent || 0)));
    const speedLabel = formatSpeed(desktopProgress.bytesPerSecond);

    return (
      <div
        role="dialog"
        aria-modal="false"
        aria-label="Software Update"
        className="fixed bottom-4 right-4 z-[95] w-[calc(100vw-2rem)] sm:w-[420px] no-print animate-fadeIn"
      >
        <div className="hv-surface border-2 border-indigo-500/60 rounded-2xl shadow-2xl p-4 space-y-3 text-[var(--text-primary)]">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`p-2 rounded-xl border shrink-0 mt-0.5 ${
                  desktopStage === 'downloaded'
                    ? 'hv-pill-emerald'
                    : desktopStage === 'error'
                    ? 'hv-pill-rose'
                    : 'hv-pill-indigo'
                }`}
              >
                {desktopStage === 'downloaded' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : desktopStage === 'error' ? (
                  <AlertTriangle className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h4 className="text-xs sm:text-sm font-extrabold leading-snug">
                    {desktopStage === 'downloaded'
                      ? 'Update Ready to Install'
                      : desktopStage === 'downloading'
                      ? 'Downloading Update...'
                      : desktopStage === 'error'
                      ? 'Update Download Failed'
                      : 'नया सॉफ्टवेयर अपडेट उपलब्ध है (Update Available)'}
                  </h4>
                  {desktopVersion && (
                    <span className="hv-pill-emerald border text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md">
                      {desktopVersion}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>
                    {desktopStage === 'downloaded'
                      ? 'कृपया वर्तमान बिल/एंट्री सेव करके Install & Restart Now दबाएं।'
                      : 'आपकी अनुमति के बिना कोई डाउनलोड या रीस्टार्ट नहीं होगा।'}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDesktopHidden(true)}
              className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] transition cursor-pointer shrink-0"
              title="Later"
              aria-label="Dismiss update notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {desktopNotes && desktopStage === 'available' && (
            <div className="hv-elevated border border-[var(--border-subtle)] rounded-xl p-2.5 max-h-28 overflow-y-auto text-[11px] text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">
              {desktopNotes}
            </div>
          )}

          {desktopStage === 'downloading' && (
            <div className="space-y-1.5">
              <div className="w-full hv-progress-track rounded-full h-2.5 overflow-hidden border border-[var(--border-subtle)]">
                <div
                  className="bg-emerald-500 h-full transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                <span>
                  {pct}%{' '}
                  {desktopProgress.total > 0
                    ? `(${formatBytesMb(desktopProgress.transferred)} / ${formatBytesMb(desktopProgress.total)})`
                    : ''}
                </span>
                {speedLabel && <span>{speedLabel}</span>}
              </div>
            </div>
          )}

          {desktopStage === 'error' && desktopError && (
            <div className="hv-pill-rose border rounded-xl px-3 py-2 text-[11px] font-medium">
              {desktopError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDesktopHidden(true)}
              className="px-3 py-1.5 rounded-xl hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-secondary)] transition cursor-pointer"
            >
              Later
            </button>

            {desktopStage === 'available' && (
              <button
                type="button"
                onClick={handleConfirmDesktopDownload}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-extrabold text-xs shadow-lg transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Confirm &amp; Download Update</span>
              </button>
            )}

            {desktopStage === 'error' && (
              <button
                type="button"
                onClick={handleConfirmDesktopDownload}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-extrabold text-xs shadow-lg transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Confirm &amp; Download Update</span>
              </button>
            )}

            {desktopStage === 'downloaded' && (
              <button
                type="button"
                onClick={handleInstallAndRestart}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs shadow-lg transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Install &amp; Restart Now</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Render Web / Cloud App Safe Prompt-Mode Banner
  if (!isDesktop && webUpdateVisible) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-20 md:bottom-4 right-3 left-3 sm:left-auto sm:right-4 sm:max-w-md z-[95] no-print animate-fadeIn"
      >
        <div className="hv-surface border-2 border-indigo-500/60 rounded-2xl shadow-2xl p-4 space-y-3 text-[var(--text-primary)]">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="p-2 rounded-xl hv-pill-indigo border shrink-0 mt-0.5">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs sm:text-sm font-extrabold leading-snug">
                    नया अपडेट उपलब्ध है (New Update Available)
                  </p>
                  {webVersion && (
                    <span className="hv-pill-emerald border text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md">
                      {webVersion}
                    </span>
                  )}
                </div>
                <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                  नया अपडेट उपलब्ध है (New Update Available) — कृपया वर्तमान बिल सेव करके Confirm दबाएं
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={webUpdating}
              onClick={() => {
                dismissedWebKeyRef.current = currentWebKeyRef.current;
                setWebUpdateVisible(false);
              }}
              className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] transition cursor-pointer shrink-0 disabled:opacity-50"
              title="Later"
              aria-label="Later"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={webUpdating}
              onClick={() => {
                dismissedWebKeyRef.current = currentWebKeyRef.current;
                setWebUpdateVisible(false);
              }}
              className="px-3.5 py-1.5 rounded-xl hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-secondary)] transition cursor-pointer disabled:opacity-50"
            >
              Later
            </button>

            <button
              type="button"
              disabled={webUpdating}
              onClick={handleConfirmWebUpdate}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-extrabold text-xs shadow-lg transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${webUpdating ? 'animate-spin' : ''}`} />
              <span>{webUpdating ? 'Updating...' : 'Confirm Update'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
