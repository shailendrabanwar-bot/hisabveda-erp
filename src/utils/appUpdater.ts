import { APP_BUILD_ID, APP_VERSION, APP_VERSION_TAG, compareSemver, normalizeVersionTag } from './version';
import { isElectronDesktopRuntime } from './storage';
import { sanitizeUserErrorMessage } from './errorSanitizer';

export interface ServerVersionManifest {
  version: string;
  buildId: string;
  builtAt?: string;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  reason: 'none' | 'service_worker' | 'version_mismatch' | 'build_mismatch';
  latestVersion: string;
  brandedVersion: string;
  releaseDate: string | null;
  serverBuildId: string | null;
}

export function formatBrandedReleaseDate(rawDate?: string | null): string | null {
  if (!rawDate) return null;
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatBrandedVersionLabel(version?: string | null): string {
  const tag = normalizeVersionTag(version || APP_VERSION_TAG);
  return `HisabVeda ${tag}`;
}

export function getSanitizedUpdateError(error: unknown, isHindi = false): string {
  const fallback = isHindi
    ? 'अभी अपडेट जानकारी प्राप्त नहीं हो सकी। कृपया कुछ समय बाद पुनः प्रयास करें।'
    : 'Unable to check or download the software update right now. Please try again shortly.';
  return sanitizeUserErrorMessage(error, fallback);
}

export function isWebPwaRuntimeSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (isElectronDesktopRuntime()) return false;
  if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return false;
  return true;
}

export function isServiceWorkerSupported(): boolean {
  return (
    isWebPwaRuntimeSupported() &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof navigator.serviceWorker?.register === 'function' &&
    typeof navigator.serviceWorker?.getRegistrations === 'function'
  );
}

/**
 * Registers the PWA Service Worker in production with prompt-mode update detection
 * and unregisters stale dev service workers when running in Vite dev mode.
 */
export async function registerPwaUpdaterServiceWorker(
  onWaitingUpdate: (reg: ServiceWorkerRegistration) => void
): Promise<ServiceWorkerRegistration | null> {
  if (!isServiceWorkerSupported()) return null;

  const isProd = Boolean((import.meta as any)?.env?.PROD);
  if (!isProd) {
    try {
      const existingReg = await navigator.serviceWorker.getRegistration();
      return existingReg || null;
    } catch {
      return null;
    }
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });

    if (registration.waiting) {
      onWaitingUpdate(registration);
    }

    registration.addEventListener('updatefound', () => {
      const installingWorker = registration.installing;
      if (!installingWorker) return;
      installingWorker.addEventListener('statechange', () => {
        if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
          onWaitingUpdate(registration);
        }
      });
    });

    return registration;
  } catch {
    return null;
  }
}

/**
 * Fetches live `/version.json` bypassing browser & service-worker caches and triggers `swRegistration.update()`.
 */
export async function checkForServerBuildUpdate(
  swRegistration?: ServiceWorkerRegistration | null
): Promise<UpdateCheckResult> {
  const defaultResult: UpdateCheckResult = {
    hasUpdate: false,
    reason: 'none',
    latestVersion: APP_VERSION_TAG,
    brandedVersion: formatBrandedVersionLabel(APP_VERSION_TAG),
    releaseDate: null,
    serverBuildId: APP_BUILD_ID,
  };

  if (!isWebPwaRuntimeSupported()) return defaultResult;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return defaultResult;

  // 1. Trigger browser service worker script check if registered
  if (swRegistration) {
    try {
      await swRegistration.update();
      if (swRegistration.waiting) {
        return {
          hasUpdate: true,
          reason: 'service_worker',
          latestVersion: APP_VERSION_TAG,
          brandedVersion: formatBrandedVersionLabel(APP_VERSION_TAG),
          releaseDate: null,
          serverBuildId: APP_BUILD_ID,
        };
      }
    } catch {
      // Non-fatal if offline or transient proxy error
    }
  }

  // 2. Poll uncached ./version.json?t=... to compare server version and build timestamp
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return defaultResult;
    }

    const payload = (await res.json()) as Partial<ServerVersionManifest>;
    if (!payload || (!payload.version && !payload.buildId)) {
      return defaultResult;
    }

    const latestVersionTag = payload.version ? normalizeVersionTag(payload.version) : APP_VERSION_TAG;
    const serverBuildId = payload.buildId ? String(payload.buildId).trim() : null;
    const releaseDate = formatBrandedReleaseDate(payload.builtAt);

    const versionOlder =
      Boolean(payload.version) && compareSemver(payload.version!, APP_VERSION) < 0;
    const versionNewer =
      Boolean(payload.version) && compareSemver(payload.version!, APP_VERSION) > 0;

    const buildChanged =
      !versionOlder &&
      Boolean(serverBuildId) &&
      APP_BUILD_ID !== 'dev' &&
      serverBuildId !== APP_BUILD_ID;

    if (versionNewer) {
      return {
        hasUpdate: true,
        reason: 'version_mismatch',
        latestVersion: latestVersionTag,
        brandedVersion: formatBrandedVersionLabel(latestVersionTag),
        releaseDate,
        serverBuildId,
      };
    }

    if (buildChanged) {
      return {
        hasUpdate: true,
        reason: 'build_mismatch',
        latestVersion: latestVersionTag,
        brandedVersion: formatBrandedVersionLabel(latestVersionTag),
        releaseDate,
        serverBuildId,
      };
    }

    return {
      hasUpdate: false,
      reason: 'none',
      latestVersion: latestVersionTag,
      brandedVersion: formatBrandedVersionLabel(latestVersionTag),
      releaseDate,
      serverBuildId,
    };
  } catch {
    return defaultResult;
  }
}

/**
 * Safely unregisters old service workers and deletes HTTP asset caches (CacheStorage),
 * strictly preserving all LocalStorage and IndexedDB user accounting data, then reloads cleanly within ~1s.
 */
export async function applyUpdateAndClearBrowserCaches(): Promise<void> {
  if (isElectronDesktopRuntime()) {
    if (typeof window !== 'undefined') {
      if (window.hisabvedaDesktop?.instantWebReload) {
        try {
          await window.hisabvedaDesktop.instantWebReload();
          return;
        } catch {
          // fallback to reload
        }
      }
      window.location.reload();
    }
    return;
  }

  const clearCachesAndSw = async () => {
    try {
      if (
        typeof navigator !== 'undefined' &&
        'serviceWorker' in navigator &&
        typeof navigator.serviceWorker?.getRegistrations === 'function'
      ) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          regs.map(async (reg) => {
            try {
              if (reg.waiting) {
                reg.waiting.postMessage({ type: 'SKIP_WAITING' });
              }
            } catch {
              // ignore
            }
            try {
              await reg.unregister();
            } catch {
              // ignore
            }
          })
        );
      }
    } catch {
      // ignore service worker cleanup errors
    }

    try {
      if (typeof window !== 'undefined' && 'caches' in window && typeof window.caches?.keys === 'function') {
        const cacheKeys = await window.caches.keys();
        await Promise.all(cacheKeys.map((key) => window.caches.delete(key).catch(() => false)));
      }
    } catch {
      // ignore CacheStorage cleanup errors
    }
  };

  await Promise.race([
    clearCachesAndSw(),
    new Promise<void>((resolve) => setTimeout(resolve, 800)),
  ]);

  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}
