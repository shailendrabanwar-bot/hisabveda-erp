declare const __HISABVEDA_PKG_VERSION__: string | undefined;
declare const __HISABVEDA_BUILD_TIMESTAMP__: string | undefined;

export const APP_VERSION = '3.0.0';
export const APP_VERSION_TAG = `v${APP_VERSION}`;
export const APP_RELEASE_DATE = '02 Jan 2027';
export const APP_BUILD_ID =
  typeof __HISABVEDA_BUILD_TIMESTAMP__ !== 'undefined' && String(__HISABVEDA_BUILD_TIMESTAMP__).trim()
    ? String(__HISABVEDA_BUILD_TIMESTAMP__).trim()
    : '20270102';

export const GITHUB_RELEASES_REPO = 'shailendrabanwar-bot/hisabveda-erp';
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_RELEASES_REPO}/releases/latest`;
export const GITHUB_RELEASES_LATEST_PAGE_URL = `https://github.com/${GITHUB_RELEASES_REPO}/releases/latest`;
export const WINDOWS_SETUP_EXE_NAME = `HisabVeda-ERP-Setup-${APP_VERSION}.exe`;
export const WINDOWS_SETUP_ZIP_NAME = `HisabVeda-ERP-Setup-${APP_VERSION}-win.zip`;
export const WINDOWS_SETUP_ZIP_DOWNLOAD_URL = `https://github.com/${GITHUB_RELEASES_REPO}/releases/download/v${APP_VERSION}/${WINDOWS_SETUP_ZIP_NAME}`;
export const WINDOWS_ZIP_INSTALL_STEPS = 'Download ZIP → Right-click & Extract All → Run HisabVeda Setup.exe';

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
    const rawDesktop =
      (window as any).hisabvedaDesktop?.getAppVersion?.() ??
      (window as any).electronAPI?.getAppVersion?.();
    if (rawDesktop && String(rawDesktop).trim()) {
      const normalizedDesktop = normalizeVersionTag(String(rawDesktop));
      if (compareSemver(normalizedDesktop, APP_VERSION) > 0) {
        return normalizedDesktop;
      }
    }
  }
  return APP_VERSION_TAG;
}

export const LAST_ATTEMPTED_UPDATE_STORAGE_KEY = 'hv_last_attempted_update_version';

export function extractSemverFromText(raw?: string | null): string | null {
  const match = String(raw || '').match(/(\d+\.\d+\.\d+(?:\.\d+)?)/);
  return match ? match[1] : null;
}

export function isStrictlyNewerReleaseAsset(
  releaseVersion: string | null | undefined,
  currentVersion: string,
  assetName?: string | null,
  downloadUrl?: string | null
): boolean {
  if (!releaseVersion || compareSemver(releaseVersion, currentVersion) <= 0) {
    return false;
  }
  const assetVer = extractSemverFromText(assetName);
  if (assetVer && compareSemver(assetVer, currentVersion) <= 0) {
    return false;
  }
  if (!assetVer && downloadUrl) {
    const urlTagMatch = String(downloadUrl).match(/\/download\/v?(\d+\.\d+\.\d+(?:\.\d+)?)\//i);
    if (urlTagMatch && compareSemver(urlTagMatch[1], currentVersion) <= 0) {
      return false;
    }
  }
  return true;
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
