declare const __HISABVEDA_PKG_VERSION__: string | undefined;
declare const __HISABVEDA_BUILD_TIMESTAMP__: string | undefined;

export const APP_VERSION =
  typeof __HISABVEDA_PKG_VERSION__ !== 'undefined' && String(__HISABVEDA_PKG_VERSION__).trim()
    ? String(__HISABVEDA_PKG_VERSION__).trim()
    : '2.4.7';
export const APP_VERSION_TAG = `v${APP_VERSION}`;
export const APP_BUILD_ID =
  typeof __HISABVEDA_BUILD_TIMESTAMP__ !== 'undefined' && String(__HISABVEDA_BUILD_TIMESTAMP__).trim()
    ? String(__HISABVEDA_BUILD_TIMESTAMP__).trim()
    : 'dev';

export const GITHUB_RELEASES_REPO = 'shailendrabanwar-bot/hisabveda-erp-releases';
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_RELEASES_REPO}/releases/latest`;
export const GITHUB_RELEASES_LATEST_PAGE_URL = `https://github.com/${GITHUB_RELEASES_REPO}/releases/latest`;

export function normalizeVersionTag(raw?: string | null): string {
  const clean = String(raw || '')
    .trim()
    .replace(/^v+/i, '')
    .replace(/\.+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return clean ? `v${clean}` : APP_VERSION_TAG;
}

export function getDisplayAppVersion(): string {
  if (typeof window !== 'undefined') {
    const rawDesktop = (window as any).hisabvedaDesktop?.getAppVersion?.();
    if (rawDesktop && String(rawDesktop).trim()) {
      return normalizeVersionTag(String(rawDesktop));
    }
  }
  return APP_VERSION_TAG;
}

export function compareSemver(a: string, b: string): number {
  const pa = String(a || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}
