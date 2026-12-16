import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyUpdateAndClearBrowserCaches,
  checkForServerBuildUpdate,
  formatBrandedVersionLabel,
  isWebPwaRuntimeSupported,
  registerPwaUpdaterServiceWorker,
} from '../utils/appUpdater';
import { isElectronDesktopRuntime } from '../utils/storage';

const UPDATE_POLL_INTERVAL_MS = 5 * 60 * 1000; // Every 5 minutes
const FOCUS_THROTTLE_MS = 30 * 1000; // Prevent burst checks on rapid tab switching

export function useAppUpdater(isAuthenticated = true) {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [releaseDate, setReleaseDate] = useState<string | null>(null);
  const [latestBuildKey, setLatestBuildKey] = useState<string | null>(null);
  const [dismissedBuildKey, setDismissedBuildKey] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastCheckAtRef = useRef<number>(0);
  const checkInFlightRef = useRef<Promise<boolean> | null>(null);

  const runCheck = useCallback(async (force = false): Promise<boolean> => {
    if (isElectronDesktopRuntime() || !isWebPwaRuntimeSupported()) return false;
    const now = Date.now();
    if (!force && now - lastCheckAtRef.current < FOCUS_THROTTLE_MS) {
      return false;
    }
    if (checkInFlightRef.current) {
      return checkInFlightRef.current;
    }

    lastCheckAtRef.current = now;
    const promise = (async () => {
      const result = await checkForServerBuildUpdate(swRegRef.current);
      if (result.releaseDate) {
        setReleaseDate(result.releaseDate);
      }
      if (result.hasUpdate) {
        const key = `${result.latestVersion}::${result.serverBuildId || result.reason}`;
        setLatestVersion(result.latestVersion);
        setLatestBuildKey(key);
        setUpdateAvailable(true);
        return true;
      }
      return false;
    })().finally(() => {
      checkInFlightRef.current = null;
    });

    checkInFlightRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    if (isElectronDesktopRuntime() || !isWebPwaRuntimeSupported()) return;

    let isMounted = true;

    void registerPwaUpdaterServiceWorker((reg) => {
      if (!isMounted) return;
      swRegRef.current = reg;
      setLatestBuildKey((prev) => prev || 'sw-waiting');
      setUpdateAvailable(true);
    }).then((reg) => {
      if (isMounted && reg) {
        swRegRef.current = reg;
      }
    });

    // Startup check immediately after initial mount (single-shot on landing page)
    const startupTimer = window.setTimeout(() => {
      void runCheck(true);
    }, 600);

    if (!isAuthenticated) {
      return () => {
        isMounted = false;
        window.clearTimeout(startupTimer);
      };
    }

    // Periodic background check every 5 minutes (authenticated only)
    const intervalId = window.setInterval(() => {
      void runCheck(true);
    }, UPDATE_POLL_INTERVAL_MS);

    // Check when user focuses window or returns to the installed PWA/tab
    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return;
      void runCheck(false);
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    return () => {
      isMounted = false;
      window.clearTimeout(startupTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [runCheck, isAuthenticated]);

  const dismissUpdate = useCallback(() => {
    setDismissedBuildKey(latestBuildKey || 'dismissed');
  }, [latestBuildKey]);

  const applyUpdateNow = useCallback(async () => {
    setIsUpdating(true);
    await applyUpdateAndClearBrowserCaches();
  }, []);

  const showBanner = updateAvailable && dismissedBuildKey !== (latestBuildKey || 'dismissed');

  return {
    updateAvailable,
    showBanner,
    latestVersion,
    brandedVersion: latestVersion ? formatBrandedVersionLabel(latestVersion) : null,
    releaseDate,
    isUpdating,
    dismissUpdate,
    checkNow: () => runCheck(true),
    applyUpdateNow,
  };
}
