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
import { DEFAULT_LIVE_BACKEND_URL, resolveApiUrl } from '../../utils/apiBase';
import {
  APP_VERSION,
  LAST_ATTEMPTED_UPDATE_STORAGE_KEY,
  compareSemver,
  getDisplayAppVersion,
} from '../../utils/version';

interface SafeDesktopBridge {
  isDesktopApp?: boolean;
  confirmDownloadUpdate?: (downloadUrl?: string) => Promise<{ started?: boolean; error?: string }>;
  downloadUpdate?: (downloadUrl?: string) => Promise<{ started?: boolean; error?: string }>;
  installAndRestartUpdate?: () => Promise<void>;
  installUpdate?: () => Promise<void>;
  checkForUpdates?: () => Promise<void>;
  onSafeUpdateAvailable?: (cb: (info: any) => void) => (() => void) | void;
  onSafeUpdateProgress?: (cb: (prog: any) => void) => (() => void) | void;
  onSafeUpdateDownloaded?: (cb: (info: any) => void) => (() => void) | void;
  onSafeUpdateError?: (cb: (err: any) => void) => (() => void) | void;
}

interface LiveVersionPayload {
  version?: string;
  buildTime?: string;
  builtAt?: string;
  buildId?: string;
}

interface SystemStatusPayload {
  maintenance?: boolean;
  message?: string;
}

type DesktopUpdateStage = 'idle' | 'available' | 'downloading' | 'downloaded' | 'error';

interface DesktopProgress {
  percent: number;
  transferred: number;
  total: number;
  bytesPerSecond: number;
}

const WEB_POLL_INTERVAL_MS = 2 * 60 * 1000;
const MAINTENANCE_POLL_INTERVAL_MS = 60 * 1000;
const WEB_EVENT_DEBOUNCE_MS = 2000;
const DESKTOP_STALL_TIMEOUT_MS = 45 * 1000;

const UPDATE_TITLE = 'नया सॉफ्टवेयर अपडेट उपलब्ध है (New Update Available)';
const UPDATE_MESSAGE =
  'नया अपडेट उपलब्ध है — कृपया वर्तमान कार्य सेव करके Confirm & Update दबाएं।';
const PRESERVE_OPERATOR_UNLOCK_KEY = 'hv_preserve_operator_unlock';
const PRESERVE_OPERATOR_UNLOCK_TS_KEY = 'hv_preserve_operator_unlock_at';
const PRESERVE_OPERATOR_UNLOCK_TTL_MS = 2 * 60 * 1000;
const DEFAULT_MAINTENANCE_HEADLINE =
  '⚠️ Site Under Maintenance for Some Time — सिस्टम अपडेट चल रहा है, कृपया अपना डेटा सेव रखें (ऑफ़लाइन बिलिंग सामान्य रूप से चालू है)।';

function formatBytesMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return '';
  if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  return `${Math.round(bps / 1024)} KB/s`;
}

function isNewerVersion(
  remoteVersion?: string | null,
  currentVersion: string = APP_VERSION
): boolean {
  if (!remoteVersion || !String(remoteVersion).trim()) return false;
  return compareSemver(String(remoteVersion).trim(), String(currentVersion).trim()) > 0;
}

function getRunningAppVersion(isDesktopRuntime: boolean): string {
  if (isDesktopRuntime) {
    const clean = getDisplayAppVersion().replace(/^v/i, '').trim();
    if (clean) return clean;
  }
  return APP_VERSION;
}

function clearStaleUpdatePromptFlags(runningVersion: string): void {
  if (typeof window === 'undefined') return;
  try {
    const storedAttempted = localStorage.getItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY);
    if (storedAttempted && !isNewerVersion(storedAttempted, runningVersion)) {
      localStorage.removeItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

async function fetchLiveVersionManifest(): Promise<LiveVersionPayload | null> {
  const urls = [`/version.json?t=${Date.now()}`, `./version.json?t=${Date.now()}`];
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.toLowerCase().includes('application/json')) {
        continue;
      }
      const data = (await res.json()) as LiveVersionPayload | null;
      if (data && (data.buildTime || data.builtAt || data.buildId || data.version)) {
        return data;
      }
    } catch {
      // try fallback url
    }
  }
  return null;
}

function getDesktopBridge(): SafeDesktopBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    ((window as any).electronAPI as SafeDesktopBridge | undefined) ||
    ((window as any).hisabvedaDesktop as SafeDesktopBridge | undefined)
  );
}

export const UpdateNotificationModal: React.FC = () => {
  const isDesktop = isElectronDesktopRuntime();
  const runningVersion = getRunningAppVersion(isDesktop);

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
  const lastProgressAtRef = useRef<number>(0);

  // Web / PWA live version polling + SW prompt-mode state
  const [webUpdateVisible, setWebUpdateVisible] = useState(false);
  const [chunkPreloadDetected, setChunkPreloadDetected] = useState(false);
  const [webVersion, setWebVersion] = useState<string | null>(null);
  const [webUpdating, setWebUpdating] = useState(false);
  const waitingSwRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const initialBuildTimeRef = useRef<string | null>(null);
  const lastWebCheckAtRef = useRef<number>(0);
  const dismissedWebKeyRef = useRef<string | null>(null);
  const currentWebKeyRef = useRef<string>('pending-sw');

  // Centralized Backend Maintenance Mode Notification state (Web + Desktop)
  const [maintenanceActive, setMaintenanceActive] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState<string>('');
  const [maintenanceDismissed, setMaintenanceDismissed] = useState(false);
  const wasMaintenanceActiveRef = useRef(false);
  const lastMaintenanceMessageRef = useRef<string>('');
  const lastMaintenanceCheckAtRef = useRef<number>(0);

  // Restore & expire short-lived operator unlock flag after a user-confirmed update reload
  useEffect(() => {
    if (typeof window === 'undefined') return;
    clearStaleUpdatePromptFlags(runningVersion);
    let cleanupTimer: number | null = null;
    try {
      const flag = sessionStorage.getItem(PRESERVE_OPERATOR_UNLOCK_KEY);
      if (flag === '1') {
        const ts = Number(sessionStorage.getItem(PRESERVE_OPERATOR_UNLOCK_TS_KEY) || '0');
        const isFresh = !ts || Date.now() - ts <= PRESERVE_OPERATOR_UNLOCK_TTL_MS;
        if (isFresh) {
          window.dispatchEvent(
            new CustomEvent('hv:restore-operator-unlock', { detail: { preserved: true } })
          );
          cleanupTimer = window.setTimeout(() => {
            try {
              sessionStorage.removeItem(PRESERVE_OPERATOR_UNLOCK_KEY);
              sessionStorage.removeItem(PRESERVE_OPERATOR_UNLOCK_TS_KEY);
            } catch {
              // ignore sessionStorage cleanup error
            }
          }, 15000);
        } else {
          sessionStorage.removeItem(PRESERVE_OPERATOR_UNLOCK_KEY);
          sessionStorage.removeItem(PRESERVE_OPERATOR_UNLOCK_TS_KEY);
        }
      }
    } catch {
      // ignore sessionStorage errors
    }
    return () => {
      if (cleanupTimer !== null) {
        window.clearTimeout(cleanupTimer);
      }
    };
  }, []);

  // 1. Electron Desktop Safe Update Listeners (Never auto-downloads or auto-restarts)
  useEffect(() => {
    if (!isDesktop || typeof window === 'undefined') return;
    const bridge =
      ((window as any).hisabvedaDesktop as SafeDesktopBridge | undefined) ||
      ((window as any).electronAPI as SafeDesktopBridge | undefined);
    if (!bridge) return;

    const cleanups: Array<() => void> = [];

    const offAvailable = bridge.onSafeUpdateAvailable?.((info: any) => {
      if (info?.version && !isNewerVersion(String(info.version), runningVersion)) {
        clearStaleUpdatePromptFlags(runningVersion);
        setDesktopStage('idle');
        setDesktopHidden(true);
        return;
      }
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
      const transferred = Number(prog?.transferred || 0);
      const percent = Number(prog?.percent || 0);
      const total = Number(prog?.total || 0);
      const bytesPerSecond = Number(prog?.bytesPerSecond || 0);
      if (transferred > 0 || percent > 0 || bytesPerSecond > 0) {
        lastProgressAtRef.current = Date.now();
        setDesktopError('');
      }
      setDesktopHidden(false);
      setDesktopStage('downloading');
      setDesktopProgress({
        percent,
        transferred,
        total,
        bytesPerSecond,
      });
    });
    if (typeof offProgress === 'function') cleanups.push(offProgress);

    const offDownloaded = bridge.onSafeUpdateDownloaded?.((info: any) => {
      if (info?.version && !isNewerVersion(String(info.version), runningVersion)) {
        clearStaleUpdatePromptFlags(runningVersion);
        setDesktopStage('idle');
        setDesktopHidden(true);
        return;
      }
      if (info?.version) {
        setDesktopVersion(`v${String(info.version).replace(/^v/i, '')}`);
      }
      if (typeof info?.releaseNotes === 'string' && info.releaseNotes.trim()) {
        setDesktopNotes(info.releaseNotes.trim());
      }
      lastProgressAtRef.current = Date.now();
      setDesktopProgress((prev) => ({ ...prev, percent: 100 }));
      setDesktopError('');
      setDesktopHidden(false);
      setDesktopStage('downloaded');
    });
    if (typeof offDownloaded === 'function') cleanups.push(offDownloaded);

    const offError = bridge.onSafeUpdateError?.((err: any) => {
      // Allow up to 45 seconds of 0 B/s inactivity (slow broadband) before surfacing a stall error
      if (
        err?.stalled &&
        lastProgressAtRef.current > 0 &&
        Date.now() - lastProgressAtRef.current < DESKTOP_STALL_TIMEOUT_MS
      ) {
        return;
      }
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
  }, [isDesktop, runningVersion]);

  // 2. Global Lazy-Chunk Preload Error Guard (Both Web & Desktop — never abruptly reload or crash)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePreloadError = (event: Event) => {
      event.preventDefault();
      dismissedWebKeyRef.current = null;
      currentWebKeyRef.current = `preload-${Date.now()}`;
      setChunkPreloadDetected(true);
      setWebUpdateVisible(true);
    };
    window.addEventListener('vite:preloadError', handlePreloadError);
    return () => {
      window.removeEventListener('vite:preloadError', handlePreloadError);
    };
  }, []);

  // 3. Web / Cloud & Desktop Live-Web `/version.json` Polling + PWA Waiting SW Detection (Never force-reloads)
  const isHttpWebSession =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:');

  const checkWebWaitingUpdate = useCallback(
    async (isInitialMount = false) => {
      if (!isHttpWebSession) return;
      if (!isDesktop && !isWebPwaRuntimeSupported()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const now = Date.now();
      if (!isInitialMount && lastWebCheckAtRef.current && now - lastWebCheckAtRef.current < WEB_EVENT_DEBOUNCE_MS) {
        return;
      }
      lastWebCheckAtRef.current = now;

      try {
        // Direct /version.json?t=${Date.now()} comparison against runningVersion and initialBuildTime
        const liveManifest = await fetchLiveVersionManifest();
        if (liveManifest) {
          const fetchedBuildTime = String(
            liveManifest.buildTime || liveManifest.builtAt || liveManifest.buildId || ''
          ).trim();
          const remoteVersion = liveManifest.version ? String(liveManifest.version).trim() : '';

          if (remoteVersion && !isNewerVersion(remoteVersion, runningVersion)) {
            clearStaleUpdatePromptFlags(runningVersion);
            if (fetchedBuildTime) {
              initialBuildTimeRef.current = fetchedBuildTime;
            }
            if (!chunkPreloadDetected) {
              setWebVersion(null);
              setWebUpdateVisible(false);
            }
            return;
          }

          if (remoteVersion && isNewerVersion(remoteVersion, runningVersion)) {
            const verTag = `v${remoteVersion.replace(/^v/i, '')}`;
            const key = `${verTag}::${fetchedBuildTime || 'latest'}`;
            currentWebKeyRef.current = key;
            setWebVersion(verTag);
            if (dismissedWebKeyRef.current !== key) {
              setWebUpdateVisible(true);
            }
            return;
          }

          if (isInitialMount && !initialBuildTimeRef.current && fetchedBuildTime) {
            initialBuildTimeRef.current = fetchedBuildTime;
          } else if (
            initialBuildTimeRef.current &&
            fetchedBuildTime &&
            fetchedBuildTime !== initialBuildTimeRef.current
          ) {
            const key = `update::${fetchedBuildTime}`;
            currentWebKeyRef.current = key;
            if (dismissedWebKeyRef.current !== key) {
              setWebUpdateVisible(true);
            }
            return;
          } else if (!initialBuildTimeRef.current && fetchedBuildTime) {
            initialBuildTimeRef.current = fetchedBuildTime;
          }
        }

        if (isDesktop || !isWebPwaRuntimeSupported()) return;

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
        if (result.latestVersion && !isNewerVersion(result.latestVersion, runningVersion)) {
          clearStaleUpdatePromptFlags(runningVersion);
          if (!chunkPreloadDetected) {
            setWebVersion(null);
            setWebUpdateVisible(false);
          }
          return;
        }

        if (result.hasUpdate && isNewerVersion(result.latestVersion, runningVersion)) {
          const key = `${result.latestVersion}::${result.serverBuildId || result.reason}`;
          currentWebKeyRef.current = key;
          setWebVersion(result.latestVersion);
          if (dismissedWebKeyRef.current !== key) {
            setWebUpdateVisible(true);
          }
        }
      } catch {
        // Non-fatal; never disrupt active customer session
      }
    },
    [isDesktop, isHttpWebSession, runningVersion, chunkPreloadDetected]
  );

  useEffect(() => {
    if (!isHttpWebSession) return;

    let mounted = true;

    const verifyAndShowSwUpdate = (reg: ServiceWorkerRegistration) => {
      if (!mounted) return;
      waitingSwRegRef.current = reg;
      void fetchLiveVersionManifest().then((liveManifest) => {
        if (!mounted) return;
        const remoteVer = liveManifest?.version ? String(liveManifest.version).trim() : '';
        if (!remoteVer || !isNewerVersion(remoteVer, runningVersion)) {
          clearStaleUpdatePromptFlags(runningVersion);
          return;
        }
        const verTag = `v${remoteVer.replace(/^v/i, '')}`;
        const key = `${verTag}::sw-waiting`;
        currentWebKeyRef.current = key;
        setWebVersion(verTag);
        if (dismissedWebKeyRef.current !== key) {
          setWebUpdateVisible(true);
        }
      });
    };

    if (!isDesktop && isWebPwaRuntimeSupported()) {
      void registerPwaUpdaterServiceWorker((reg) => {
        verifyAndShowSwUpdate(reg);
      }).then((reg) => {
        if (mounted && reg) {
          waitingSwRegRef.current = reg;
          if (reg.waiting) {
            verifyAndShowSwUpdate(reg);
          }
        }
      });
    }

    // Fetch /version.json?t=${Date.now()} once on initial mount to record initialBuildTime
    void checkWebWaitingUpdate(true);

    // Poll every 2 minutes
    const intervalId = window.setInterval(() => {
      void checkWebWaitingUpdate(false);
    }, WEB_POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkWebWaitingUpdate(false);
      }
    };

    const handleWindowFocus = () => {
      void checkWebWaitingUpdate(false);
    };

    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mounted = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isDesktop, isHttpWebSession, checkWebWaitingUpdate]);

  // 3. Centralized Maintenance Mode Status Polling (Every 60s + Load + Focus) across Web & Desktop
  const checkMaintenanceStatus = useCallback(
    async (force = false) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const now = Date.now();
      if (
        !force &&
        lastMaintenanceCheckAtRef.current &&
        now - lastMaintenanceCheckAtRef.current < WEB_EVENT_DEBOUNCE_MS
      ) {
        return;
      }
      lastMaintenanceCheckAtRef.current = now;

      const primaryUrl = `${resolveApiUrl('/api/system/status')}?t=${now}`;
      const fallbackUrl = `${DEFAULT_LIVE_BACKEND_URL}/api/system/status?t=${now}`;
      const candidateUrls = primaryUrl === fallbackUrl ? [primaryUrl] : [primaryUrl, fallbackUrl];

      let payload: SystemStatusPayload | null = null;
      for (const url of candidateUrls) {
        try {
          const res = await fetch(url, {
            cache: 'no-store',
            headers: {
              'Cache-Control': 'no-cache, no-store, must-revalidate',
              Pragma: 'no-cache',
            },
          });
          const contentType = res.headers.get('content-type') || '';
          if (!res.ok || !contentType.toLowerCase().includes('application/json')) {
            continue;
          }
          const json = (await res.json()) as SystemStatusPayload | null;
          if (json && typeof json.maintenance === 'boolean') {
            payload = json;
            break;
          }
        } catch {
          // Offline or backend unreachable: never block local offline work
        }
      }

      if (!payload) return;

      if (payload.maintenance) {
        const nextMsg = String(payload.message || '').trim();
        const turnedOnOrChanged =
          !wasMaintenanceActiveRef.current || nextMsg !== lastMaintenanceMessageRef.current;
        wasMaintenanceActiveRef.current = true;
        lastMaintenanceMessageRef.current = nextMsg;
        setMaintenanceActive(true);
        setMaintenanceMessage(nextMsg);
        if (turnedOnOrChanged) {
          setMaintenanceDismissed(false);
        }
      } else {
        const justRecovered = wasMaintenanceActiveRef.current;
        wasMaintenanceActiveRef.current = false;
        lastMaintenanceMessageRef.current = '';
        setMaintenanceActive(false);
        setMaintenanceMessage('');
        setMaintenanceDismissed(false);

        if (justRecovered) {
          if (isDesktop) {
            setDesktopHidden(false);
            void getDesktopBridge()?.checkForUpdates?.();
          } else {
            void checkWebWaitingUpdate(false);
          }
        }
      }
    },
    [isDesktop, checkWebWaitingUpdate]
  );

  useEffect(() => {
    void checkMaintenanceStatus(true);

    const intervalId = window.setInterval(() => {
      void checkMaintenanceStatus(false);
    }, MAINTENANCE_POLL_INTERVAL_MS);

    const handleFocus = () => {
      void checkMaintenanceStatus(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkMaintenanceStatus(false);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [checkMaintenanceStatus]);

  const handleConfirmDesktopDownload = async () => {
    const bridge = getDesktopBridge();
    const fn =
      (window as any).electronAPI?.confirmDownloadUpdate ||
      (window as any).hisabvedaDesktop?.confirmDownloadUpdate ||
      bridge?.downloadUpdate;
    if (!fn) return;
    lastProgressAtRef.current = 0;
    setDesktopError('');
    setDesktopStage('downloading');
    try {
      const res = await fn(desktopDownloadUrl || undefined);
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
    try {
      sessionStorage.setItem(PRESERVE_OPERATOR_UNLOCK_KEY, '1');
      sessionStorage.setItem(PRESERVE_OPERATOR_UNLOCK_TS_KEY, String(Date.now()));
    } catch {
      // ignore sessionStorage error
    }
    const bridge = getDesktopBridge();
    const fn =
      (window as any).electronAPI?.installAndRestartUpdate ||
      (window as any).hisabvedaDesktop?.installAndRestartUpdate ||
      bridge?.installUpdate;
    await fn?.();
  };

  const handleConfirmWebUpdate = async () => {
    setWebUpdating(true);
    try {
      sessionStorage.setItem(PRESERVE_OPERATOR_UNLOCK_KEY, '1');
      sessionStorage.setItem(PRESERVE_OPERATOR_UNLOCK_TS_KEY, String(Date.now()));
    } catch {
      // ignore sessionStorage error
    }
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

  const maintenanceBanner =
    maintenanceActive && !maintenanceDismissed ? (
      <div
        role="status"
        aria-live="polite"
        aria-label="System Maintenance Notice"
        className="fixed bottom-20 md:bottom-4 left-3 right-3 sm:right-auto sm:left-4 sm:w-[460px] z-[96] no-print animate-fadeIn"
      >
        <div className="hv-surface border-2 border-amber-500/80 bg-amber-50 dark:bg-amber-950/90 rounded-2xl shadow-2xl p-3.5 sm:p-4 text-[var(--text-primary)]">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-extrabold text-amber-950 dark:text-amber-100 leading-snug">
                  {DEFAULT_MAINTENANCE_HEADLINE}
                </p>
                {maintenanceMessage && (
                  <p className="text-[11px] text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                    {maintenanceMessage}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMaintenanceDismissed(true)}
              className="p-1 rounded-lg text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 transition cursor-pointer shrink-0"
              title="Dismiss"
              aria-label="Dismiss maintenance notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    ) : null;

  const desktopVersionAllowed =
    !desktopVersion || desktopVersion === 'New Version' || isNewerVersion(desktopVersion, runningVersion);

  // Render Desktop Confirmation Modal / Card (unless a live chunk preload error needs immediate Confirm & Update)
  if (isDesktop && desktopStage !== 'idle' && !desktopHidden && !chunkPreloadDetected && desktopVersionAllowed) {
    const pct = Math.min(100, Math.max(0, Math.round(desktopProgress.percent || 0)));
    const speedLabel = formatSpeed(desktopProgress.bytesPerSecond);

    return (
      <>
        {maintenanceBanner}
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Software Update"
          className="fixed bottom-4 right-4 z-[95] w-[calc(100vw-2rem)] sm:w-[430px] no-print animate-fadeIn"
        >
          <div className="hv-surface border-2 border-emerald-500/70 rounded-2xl shadow-2xl p-4 space-y-3 text-[var(--text-primary)]">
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
                        : UPDATE_TITLE}
                    </h4>
                    {desktopVersion && (
                      <span className="hv-pill-emerald border text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md">
                        {desktopVersion}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-1 flex items-start gap-1.5 leading-relaxed">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>
                      {desktopStage === 'downloaded'
                        ? 'कृपया अपना वर्तमान बिल/एंट्री सेव करें और Install & Restart Now दबाएं।'
                        : UPDATE_MESSAGE}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDesktopHidden(true)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] transition cursor-pointer shrink-0"
                title="Later"
                aria-label="Later"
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
                className="px-3.5 py-1.5 rounded-xl hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-secondary)] transition cursor-pointer"
              >
                Later
              </button>

              {desktopStage === 'available' && (
                <button
                  type="button"
                  onClick={handleConfirmDesktopDownload}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs shadow-lg transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Confirm &amp; Update</span>
                </button>
              )}

              {desktopStage === 'error' && (
                <button
                  type="button"
                  onClick={handleConfirmDesktopDownload}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-extrabold text-xs shadow-lg transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Confirm &amp; Update</span>
                </button>
              )}

              {desktopStage === 'downloaded' && (
                <button
                  type="button"
                  onClick={handleInstallAndRestart}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs shadow-lg transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Install &amp; Restart Now</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }

  const webVersionAllowed = chunkPreloadDetected || !webVersion || isNewerVersion(webVersion, runningVersion);

  // Render Web / Cloud / Desktop Live-Web Safe Prompt-Mode Card
  if (webUpdateVisible && webVersionAllowed) {
    return (
      <>
        {maintenanceBanner}
        <div
          role="dialog"
          aria-modal="false"
          aria-live="polite"
          aria-label="Software Update"
          className="fixed bottom-20 md:bottom-4 right-3 left-3 sm:left-auto sm:right-4 sm:w-[430px] z-[95] no-print animate-fadeIn"
        >
          <div className="hv-surface border-2 border-emerald-500/70 rounded-2xl shadow-2xl p-4 space-y-3 text-[var(--text-primary)]">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="p-2 rounded-xl hv-pill-emerald border shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs sm:text-sm font-extrabold leading-snug">
                      {UPDATE_TITLE}
                    </p>
                    {webVersion && (
                      <span className="hv-pill-emerald border text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md">
                        {webVersion}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                    {UPDATE_MESSAGE}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={webUpdating}
                onClick={() => {
                  dismissedWebKeyRef.current = currentWebKeyRef.current;
                  setChunkPreloadDetected(false);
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
                  setChunkPreloadDetected(false);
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
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-extrabold text-xs shadow-lg transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${webUpdating ? 'animate-spin' : ''}`} />
                <span>{webUpdating ? 'Updating...' : 'Confirm & Update'}</span>
              </button>
            </div>
          </div>
        </div>
      </>
    );
  }

  return maintenanceBanner;
};
