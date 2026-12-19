import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/Common/ErrorBoundary';
import { initEarlyPWAInstallCapture } from './hooks/usePWAInstall';
import {
  applyUpdateAndClearBrowserCaches,
  checkForServerBuildUpdate,
  isWebPwaRuntimeSupported,
} from './utils/appUpdater';
import './index.css';

initEarlyPWAInstallCapture();

const AUTO_REFRESH_THROTTLE_MS = 5 * 60 * 1000;
let lastVersionCheckAt = 0;
let versionCheckInFlight = false;

async function runLiveDeploymentCacheCheck(force = false): Promise<void> {
  if (!import.meta.env.PROD || !isWebPwaRuntimeSupported()) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const now = Date.now();
  if (versionCheckInFlight) return;
  if (!force && lastVersionCheckAt && now - lastVersionCheckAt < AUTO_REFRESH_THROTTLE_MS) {
    return;
  }

  versionCheckInFlight = true;
  lastVersionCheckAt = now;
  try {
    const swRegistration =
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      typeof navigator.serviceWorker?.getRegistration === 'function'
        ? await navigator.serviceWorker.getRegistration().catch(() => null)
        : null;

    const result = await checkForServerBuildUpdate(swRegistration);
    if (!result.hasUpdate) return;

    const targetKey = result.serverBuildId || result.latestVersion || result.reason;
    const guardKey = `hv_auto_reloaded_${targetKey}`;
    try {
      if (sessionStorage.getItem(guardKey) === '1') {
        return;
      }
      sessionStorage.setItem(guardKey, '1');
    } catch {
      // Proceed even if sessionStorage is unavailable
    }

    await applyUpdateAndClearBrowserCaches();
  } catch {
    // Non-fatal; app remains usable offline or during transient network errors
  } finally {
    versionCheckInFlight = false;
  }
}

if (import.meta.env.PROD && isWebPwaRuntimeSupported()) {
  void runLiveDeploymentCacheCheck(true);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void runLiveDeploymentCacheCheck(false);
    }
  });

  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void runLiveDeploymentCacheCheck(true);
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
