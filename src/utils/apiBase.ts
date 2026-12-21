export const DEFAULT_LIVE_BACKEND_URL = 'https://hisabveda-api.onrender.com';

function isNonNodeDesktopOrStaticHost(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const proto = String(window.location?.protocol || '').toLowerCase();
    const host = String(window.location?.hostname || '').toLowerCase();
    const port = String(window.location?.port || '');
    const ua = String(navigator?.userAgent || '');
    const winAny = window as any;
    const isElectron =
      proto === 'file:' ||
      proto === 'app:' ||
      Boolean(winAny.hisabvedaDesktop || winAny.electronAPI || winAny.process?.versions?.electron) ||
      /Electron/i.test(ua);
    const isCapacitor =
      proto === 'capacitor:' ||
      Boolean(winAny.Capacitor?.isNativePlatform?.() || winAny.Capacitor) ||
      (host === 'localhost' && !port && /Android|iPhone|iPad|Mobile/i.test(ua));
    const isStaticFirebaseHosting =
      host === 'hisabveda.com' ||
      host.endsWith('.hisabveda.com') ||
      host === 'hisabveda.in' ||
      host.endsWith('.hisabveda.in') ||
      host.endsWith('.web.app') ||
      host.endsWith('.firebaseapp.com');
    return isElectron || isCapacitor || isStaticFirebaseHosting;
  } catch {
    return false;
  }
}

/**
 * Resolves the external Node.js API base URL (e.g. Render backend) when running inside
 * packaged Electron Desktop (.exe), Capacitor mobile, or static Firebase Hosting.
 * Falls back to '' (same-origin /api/*) for single-server Node/Cloud Run/local dev builds.
 */
export function getBackendApiBaseUrl(): string {
  try {
    const raw = String((import.meta as any)?.env?.VITE_API_BASE_URL || '').trim();
    if (raw) {
      return raw.replace(/\/+$/, '');
    }
    if (isNonNodeDesktopOrStaticHost()) {
      return DEFAULT_LIVE_BACKEND_URL;
    }
    return '';
  } catch {
    return isNonNodeDesktopOrStaticHost() ? DEFAULT_LIVE_BACKEND_URL : '';
  }
}

export function resolveApiUrl(apiPath: string): string {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base = getBackendApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}
