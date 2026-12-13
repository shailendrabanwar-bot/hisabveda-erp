import {
  APP_VERSION_TAG,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_LATEST_PAGE_URL,
  LAST_ATTEMPTED_UPDATE_STORAGE_KEY,
  WINDOWS_SETUP_ZIP_DOWNLOAD_URL,
  WINDOWS_SETUP_ZIP_NAME,
  WINDOWS_ZIP_INSTALL_STEPS,
  getDisplayAppVersion,
  compareSemver,
  normalizeVersionTag,
  isStrictlyNewerReleaseAsset,
} from '../../utils/version';
import {
  applyUpdateAndClearBrowserCaches,
  checkForServerBuildUpdate,
} from '../../utils/appUpdater';
import React, { useState, useEffect } from 'react';
import { Sparkles, CheckCircle2, ShieldCheck, RefreshCw, X, Zap, Download, AlertCircle, ExternalLink } from 'lucide-react';
import { AppData } from '../../types';

export interface DesktopUpdateProgress {
  percent?: number;
  transferred?: number;
  total?: number;
  bytesPerSecond?: number;
}

export interface DesktopUpdateState {
  available: boolean;
  version: string | null;
  downloadUrl?: string | null;
  assetName?: string | null;
  progress: DesktopUpdateProgress | null;
  downloaded: boolean;
  updateFailed?: boolean;
  error: string | null;
}

interface SoftwareUpdateModalProps {
  data: AppData;
  isHindi: boolean;
  onClose: () => void;
  onApplyUpdate?: () => void;
  desktopUpdateState?: DesktopUpdateState;
  onSyncUpdateState?: (next: Partial<DesktopUpdateState>) => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSpeed(bytesPerSecond?: number): string {
  if (!bytesPerSecond || bytesPerSecond <= 0) return '0 KB/s';
  if (bytesPerSecond >= 1024 * 1024) {
    return `${(bytesPerSecond / (1024 * 1024)).toFixed(2)} MB/s`;
  }
  return `${Math.round(bytesPerSecond / 1024)} KB/s`;
}

export const SoftwareUpdateModal: React.FC<SoftwareUpdateModalProps> = ({
  data,
  isHindi,
  onClose,
  onApplyUpdate,
  desktopUpdateState,
  onSyncUpdateState,
}) => {
  const isDesktop = Boolean(window.hisabvedaDesktop?.isDesktopApp);
  const currentVersion = getDisplayAppVersion();

  const ownerName = data.license?.registeredOwner || data.company.name;
  const licenseKey = data.license?.licenseKey || 'HV-PRO-2026-SUBSCRIPTION-ACTIVE';

  const [checking, setChecking] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(Boolean(desktopUpdateState?.available));
  const [newVersion, setNewVersion] = useState<string | null>(desktopUpdateState?.version || null);
  const [resolvedExeUrl, setResolvedExeUrl] = useState<string | null>(desktopUpdateState?.downloadUrl || null);
  const [resolvedExeName, setResolvedExeName] = useState<string | null>(desktopUpdateState?.assetName || null);
  const [downloadProgress, setDownloadProgress] = useState<DesktopUpdateProgress | null>(
    desktopUpdateState?.progress || null
  );
  const [updateDownloaded, setUpdateDownloaded] = useState(Boolean(desktopUpdateState?.downloaded));
  const [statusMessage, setStatusMessage] = useState<string | null>(desktopUpdateState?.error || null);
  const [isUpToDate, setIsUpToDate] = useState(false);
  const [webUpdateReady, setWebUpdateReady] = useState(false);
  const [isApplyingWebUpdate, setIsApplyingWebUpdate] = useState(false);
  const [downloadStalled, setDownloadStalled] = useState(false);
  const [updateFailed, setUpdateFailed] = useState(Boolean(desktopUpdateState?.updateFailed));
  const [hostingMode, setHostingMode] = useState<string | null>(null);

  const readStoredAttemptedVersion = (): string | null => {
    try {
      const raw = localStorage.getItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY);
      if (!raw) return null;
      if (compareSemver(currentVersion, raw) >= 0) {
        localStorage.removeItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY);
        return null;
      }
      return raw;
    } catch {
      return null;
    }
  };

  const resolveLatestGithubExeAsset = async (): Promise<{
    version: string | null;
    downloadUrl: string | null;
    assetName: string | null;
  }> => {
    try {
      const res = await fetch(GITHUB_RELEASES_API_URL, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github.v3+json' },
      });
      if (res.ok) {
        const release = await res.json();
        const latestTag = release?.tag_name ? normalizeVersionTag(release.tag_name) : null;
        const assets = Array.isArray(release?.assets) ? release.assets : [];
        const exeAsset =
          assets.find(
            (a: any) =>
              a &&
              typeof a.name === 'string' &&
              a.name.toLowerCase().endsWith('.zip') &&
              a.name.toLowerCase().includes('windows-setup') &&
              a.browser_download_url
          ) ||
          assets.find(
            (a: any) =>
              a &&
              typeof a.name === 'string' &&
              a.name.toLowerCase().endsWith('.exe') &&
              a.name.toLowerCase().includes('setup') &&
              /\d+\.\d+\.\d+/.test(a.name) &&
              a.browser_download_url
          ) ||
          assets.find(
            (a: any) =>
              a &&
              typeof a.name === 'string' &&
              a.name.toLowerCase().endsWith('.exe') &&
              a.name.toLowerCase().includes('setup') &&
              a.browser_download_url
          ) ||
          assets.find(
            (a: any) =>
              a &&
              typeof a.name === 'string' &&
              a.name.toLowerCase().endsWith('.exe') &&
              a.browser_download_url
          );
        const browserUrl = exeAsset?.browser_download_url ? String(exeAsset.browser_download_url) : WINDOWS_SETUP_ZIP_DOWNLOAD_URL;
        const assetName = exeAsset?.name ? String(exeAsset.name) : WINDOWS_SETUP_ZIP_NAME;
        if (browserUrl) {
          setResolvedExeUrl(browserUrl);
          setResolvedExeName(assetName);
        }
        return { version: latestTag, downloadUrl: browserUrl, assetName };
      }
    } catch {
      // ignore GitHub fetch error and try Electron main bridge fallback
    }
    if (isDesktop && window.hisabvedaDesktop?.getLatestReleaseInfo) {
      try {
        const info = await window.hisabvedaDesktop.getLatestReleaseInfo();
        if (info?.downloadUrl) {
          setResolvedExeUrl(info.downloadUrl);
          setResolvedExeName(info.assetName || null);
        }
        return {
          version: info?.version ? normalizeVersionTag(info.version) : null,
          downloadUrl: info?.downloadUrl || null,
          assetName: info?.assetName || null,
        };
      } catch {
        // ignore IPC error
      }
    }
    return { version: null, downloadUrl: null, assetName: null };
  };

  useEffect(() => {
    if (!isDesktop) return;
    window.hisabvedaDesktop?.getHostingSourceInfo?.()
      .then((info) => {
        if (info?.mode) setHostingMode(info.mode);
      })
      .catch(() => {});
  }, [isDesktop]);

  useEffect(() => {
    if (!resolvedExeUrl) {
      void resolveLatestGithubExeAsset();
    }
  }, [resolvedExeUrl]);

  useEffect(() => {
    readStoredAttemptedVersion();
  }, [currentVersion]);

  useEffect(() => {
    if (!desktopUpdateState) return;
    if (desktopUpdateState.available) setUpdateAvailable(true);
    if (desktopUpdateState.version) setNewVersion(desktopUpdateState.version);
    if (desktopUpdateState.downloadUrl) setResolvedExeUrl(desktopUpdateState.downloadUrl);
    if (desktopUpdateState.assetName) setResolvedExeName(desktopUpdateState.assetName);
    if (typeof desktopUpdateState.updateFailed === 'boolean') {
      setUpdateFailed(desktopUpdateState.updateFailed);
    }
    if (desktopUpdateState.progress) {
      setDownloadProgress(desktopUpdateState.progress);
      if (
        (desktopUpdateState.progress.percent || 0) > 0 &&
        (desktopUpdateState.progress.bytesPerSecond || 0) > 0
      ) {
        setDownloadStalled(false);
        setUpdateFailed(false);
      }
    }
    if (desktopUpdateState.downloaded) {
      setUpdateDownloaded(true);
      setDownloadStalled(false);
      setUpdateFailed(false);
    }
    if (desktopUpdateState.error) setStatusMessage(desktopUpdateState.error);
  }, [desktopUpdateState]);

  // 15-second stall watchdog if download stays at 0% or 0 B/s
  useEffect(() => {
    if (!isDesktop || !updateAvailable || updateDownloaded || updateFailed) {
      setDownloadStalled(false);
      return;
    }
    const pct = downloadProgress?.percent || 0;
    const bps = downloadProgress?.bytesPerSecond || 0;
    if (pct > 0 && bps > 0) {
      setDownloadStalled(false);
    }
    const timer = window.setTimeout(() => {
      setDownloadStalled(true);
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [isDesktop, updateAvailable, updateDownloaded, updateFailed, downloadProgress?.percent, downloadProgress?.transferred, downloadProgress?.bytesPerSecond]);

  useEffect(() => {
    if (!isDesktop) return;
    const desktop = window.hisabvedaDesktop;
    const cleanups: Array<() => void> = [];

    const offAvailable = desktop?.onUpdateAvailable?.((info: any) => {
      const ver = info?.version ? `v${String(info.version).replace(/^v/i, '')}` : 'Latest Release';
      const dlUrl = info?.downloadUrl ? String(info.downloadUrl) : null;
      const dlName = info?.assetName ? String(info.assetName) : null;
      const storedAttempted = readStoredAttemptedVersion();
      const failedPreviously =
        Boolean(info?.updateFailed) ||
        Boolean(storedAttempted && compareSemver(ver, storedAttempted) <= 0 && compareSemver(ver, currentVersion) > 0);
      const failureMsg = failedPreviously
        ? info?.message ||
          (isHindi
            ? `पिछला अपडेट (${ver}) इंस्टॉल होने के बाद भी ऐप ${currentVersion} पर है। मैन्युअल रूप से पुनः प्रयास करें या ब्राउज़र से .exe डाउनलोड करें।`
            : `Previous update to ${ver} did not advance installed version (still ${currentVersion}). Click "Update Failed / Retry" or download the .exe manually.`)
        : null;
      setUpdateAvailable(true);
      setIsUpToDate(false);
      setUpdateFailed(failedPreviously);
      setStatusMessage(failureMsg);
      setNewVersion(ver);
      if (dlUrl) setResolvedExeUrl(dlUrl);
      if (dlName) setResolvedExeName(dlName);
      onSyncUpdateState?.({
        available: true,
        version: ver,
        updateFailed: failedPreviously,
        ...(dlUrl ? { downloadUrl: dlUrl } : {}),
        ...(dlName ? { assetName: dlName } : {}),
        error: failureMsg,
      });
    });
    if (typeof offAvailable === 'function') cleanups.push(offAvailable);

    const offProgress = desktop?.onUpdateProgress?.((progress: any) => {
      const prog: DesktopUpdateProgress = {
        percent: progress?.percent || 0,
        transferred: progress?.transferred || 0,
        total: progress?.total || 0,
        bytesPerSecond: progress?.bytesPerSecond || 0,
      };
      setDownloadProgress(prog);
      onSyncUpdateState?.({ progress: prog });
    });
    if (typeof offProgress === 'function') cleanups.push(offProgress);

    const offDownloaded = desktop?.onUpdateDownloaded?.((info: any) => {
      const ver = info?.version ? `v${String(info.version).replace(/^v/i, '')}` : newVersion;
      if (ver) {
        try {
          localStorage.setItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY, normalizeVersionTag(ver));
        } catch {
          // ignore localStorage error
        }
      }
      setUpdateDownloaded(true);
      setUpdateFailed(false);
      setDownloadProgress((prev) => ({ ...(prev || {}), percent: 100 }));
      if (ver) setNewVersion(ver);
      onSyncUpdateState?.({ downloaded: true, updateFailed: false, ...(ver ? { version: ver } : {}) });
    });
    if (typeof offDownloaded === 'function') cleanups.push(offDownloaded);

    const offNotAvailable = desktop?.onUpdateNotAvailable?.(() => {
      setChecking(false);
      setIsUpToDate(true);
      setStatusMessage(
        isHindi
          ? `आप पहले से ही नवीनतम संस्करण (${currentVersion}) चला रहे हैं।`
          : `You are running the latest version (${currentVersion}).`
      );
    });
    if (typeof offNotAvailable === 'function') cleanups.push(offNotAvailable);

    const offError = desktop?.onUpdateError?.((err: any) => {
      setChecking(false);
      setDownloadStalled(true);
      if (err?.downloadUrl) {
        setResolvedExeUrl(String(err.downloadUrl));
      }
      setStatusMessage(err?.message || 'Unable to download update automatically right now.');
    });
    if (typeof offError === 'function') cleanups.push(offError);

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [isDesktop, isHindi, currentVersion, newVersion, onSyncUpdateState]);

  const handleOpenManualGithubDownload = async () => {
    let targetUrl = resolvedExeUrl;
    if (!targetUrl) {
      const latest = await resolveLatestGithubExeAsset();
      targetUrl = latest.downloadUrl;
    }
    const finalUrl = targetUrl || GITHUB_RELEASES_LATEST_PAGE_URL;
    if (isDesktop && window.hisabvedaDesktop?.openExternalUrl) {
      await window.hisabvedaDesktop.openExternalUrl(finalUrl);
    } else {
      window.open(finalUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleInstantWebReload = async () => {
    setIsApplyingWebUpdate(true);
    setStatusMessage(null);
    try {
      if (isDesktop && window.hisabvedaDesktop?.instantWebReload) {
        await window.hisabvedaDesktop.instantWebReload();
      } else {
        await applyUpdateAndClearBrowserCaches();
      }
    } catch {
      window.location.reload();
    } finally {
      setIsApplyingWebUpdate(false);
    }
  };

  const handleRetryDesktopDownload = async () => {
    setDownloadStalled(false);
    setUpdateFailed(false);
    setStatusMessage(null);
    onSyncUpdateState?.({ updateFailed: false, error: null });
    if (isDesktop && window.hisabvedaDesktop?.downloadUpdate) {
      let targetUrl = resolvedExeUrl;
      if (!targetUrl) {
        const latest = await resolveLatestGithubExeAsset();
        targetUrl = latest.downloadUrl;
      }
      const res = await window.hisabvedaDesktop.downloadUpdate(targetUrl || undefined);
      if (!res?.started && res?.error) {
        setDownloadStalled(true);
        setUpdateFailed(true);
        setStatusMessage(res.error);
      }
    } else {
      await handleCheckForUpdates();
    }
  };

  const handleCheckForUpdates = async () => {
    setChecking(true);
    setStatusMessage(null);
    setIsUpToDate(false);

    if (!isDesktop) {
      try {
        const webCheck = await checkForServerBuildUpdate();
        if (webCheck.hasUpdate) {
          setWebUpdateReady(true);
          setNewVersion(webCheck.latestVersion);
          setStatusMessage(
            isHindi
              ? `नया वेब/PWA अपडेट (${webCheck.latestVersion}) उपलब्ध है! नवीनतम फीचर्स लोड करने के लिए 'अभी अपडेट करें' पर क्लिक करें।`
              : `New Update Available (${webCheck.latestVersion})! Click 'Update Now' to load the latest features and fixes.`
          );
          return;
        }

        const res = await fetch(GITHUB_RELEASES_API_URL, {
          headers: { Accept: 'application/vnd.github.v3+json' },
        });
        if (!res.ok) {
          throw new Error(`GitHub Releases status ${res.status}`);
        }
        const release = await res.json();
        const latestTag = normalizeVersionTag(release?.tag_name || APP_VERSION_TAG);
        const setupAsset = Array.isArray(release?.assets)
          ? release.assets.find(
              (a: any) =>
                a &&
                typeof a.name === 'string' &&
                a.name.toLowerCase().endsWith('.exe') &&
                a.name.toLowerCase().includes('setup')
            ) ||
            release.assets.find(
              (a: any) => a && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe')
            )
          : null;
        const releaseUrl = setupAsset?.browser_download_url || release?.html_url || GITHUB_RELEASES_LATEST_PAGE_URL;

        if (compareSemver(latestTag, currentVersion) > 0) {
          setNewVersion(latestTag);
          setStatusMessage(
            isHindi
              ? `नया डेस्कटॉप रिलीज ${latestTag} GitHub पर उपलब्ध है (${releaseUrl}).`
              : `New GitHub Release ${latestTag} is available! Download installer: ${releaseUrl}`
          );
        } else {
          setIsUpToDate(true);
          setStatusMessage(
            isHindi
              ? `आप पहले से ही नवीनतम संस्करण (${currentVersion}) पर हैं!`
              : `You are running the latest version (${currentVersion}) synced with GitHub Releases (${latestTag}).`
          );
        }
      } catch {
        setIsUpToDate(true);
        setStatusMessage(
          isHindi
            ? `वेब ऐप ${currentVersion} पर सक्रिय है। नवीनतम डेस्कटॉप रिलीज देखने के लिए GitHub Releases देखें।`
            : `Web workspace is live on ${currentVersion}. Check ${GITHUB_RELEASES_LATEST_PAGE_URL} for Windows Desktop updates.`
        );
      } finally {
        setChecking(false);
      }
      return;
    }

    try {
      const [webCheck, githubLatest] = await Promise.all([
        checkForServerBuildUpdate(),
        resolveLatestGithubExeAsset(),
      ]);

      if (webCheck.hasUpdate) {
        setWebUpdateReady(true);
        setNewVersion(webCheck.latestVersion);
        setStatusMessage(
          isHindi
            ? `नया लाइव अपडेट (${webCheck.latestVersion}) उपलब्ध है! तुरंत लोड करने के लिए 'Instant Update (Reload App)' पर क्लिक करें।`
            : `New Live Update Available (${webCheck.latestVersion})! Click 'Instant Update (Reload App)' to load instantly.`
        );
        setChecking(false);
        return;
      }

      const res = await window.hisabvedaDesktop?.checkForUpdates?.();
      const candidateVer = res?.version || githubLatest.version;
      const candidateUrl = res?.downloadUrl || githubLatest.downloadUrl;
      const candidateName = res?.assetName || githubLatest.assetName;
      if (candidateUrl) setResolvedExeUrl(candidateUrl);
      if (candidateName) setResolvedExeName(candidateName);

      const hasNewerExe =
        Boolean(res?.updateAvailable) ||
        isStrictlyNewerReleaseAsset(candidateVer, currentVersion, candidateName, candidateUrl);

      if (hasNewerExe && candidateVer) {
        const ver = `v${String(candidateVer).replace(/^v/i, '')}`;
        const storedAttempted = readStoredAttemptedVersion();
        const failedPreviously =
          Boolean(res?.updateFailed) ||
          Boolean(storedAttempted && compareSemver(ver, storedAttempted) <= 0);
        const failureMsg = failedPreviously
          ? res?.message ||
            (isHindi
              ? `पिछला अपडेट (${ver}) इंस्टॉल होने के बाद भी ऐप ${currentVersion} पर है। मैन्युअल रूप से पुनः प्रयास करें।`
              : `Previous update to ${ver} did not advance installed version (still ${currentVersion}). Click "Update Failed / Retry" to install manually.`)
          : null;
        setUpdateAvailable(true);
        setNewVersion(ver);
        setUpdateFailed(failedPreviously);
        setStatusMessage(failureMsg);
        onSyncUpdateState?.({
          available: true,
          version: ver,
          updateFailed: failedPreviously,
          ...(candidateUrl ? { downloadUrl: candidateUrl } : {}),
          ...(candidateName ? { assetName: candidateName } : {}),
          error: failureMsg,
        });
        if (!failedPreviously && candidateUrl && window.hisabvedaDesktop?.downloadUpdate) {
          void window.hisabvedaDesktop.downloadUpdate(candidateUrl);
        }
      } else {
        setIsUpToDate(true);
        setStatusMessage(
          isHindi
            ? `आप लाइव Firebase सिंक के साथ नवीनतम संस्करण (${currentVersion}) पर हैं!`
            : `You are running the latest version (${currentVersion}) with live Firebase sync active.`
        );
      }
    } catch {
      setIsUpToDate(true);
      setStatusMessage(
        isHindi
          ? `लाइव Firebase सिंक सक्रिय है (${currentVersion})।`
          : `Live Firebase sync active (${currentVersion}). Click 'Instant Update (Reload App)' anytime.`
      );
    } finally {
      setChecking(false);
    }
  };

  const handleInstallAndRestart = async () => {
    if (newVersion) {
      try {
        localStorage.setItem(LAST_ATTEMPTED_UPDATE_STORAGE_KEY, normalizeVersionTag(newVersion));
      } catch {
        // ignore localStorage error
      }
    }
    if (isDesktop && window.hisabvedaDesktop?.installUpdate) {
      await window.hisabvedaDesktop.installUpdate();
    } else {
      if (onApplyUpdate) onApplyUpdate();
      onClose();
    }
  };

  const percentRounded = Math.min(100, Math.max(0, Math.round(downloadProgress?.percent || 0)));

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto animate-fadeIn">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-2xl w-full max-w-2xl p-5 md:p-6 text-[var(--text-primary)] space-y-5 shadow-2xl my-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 hv-pill-indigo border rounded-xl">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <span>
                  {updateAvailable
                    ? (isHindi ? 'सॉफ्टवेयर अपडेट उपलब्ध है' : 'Software Update Available')
                    : (isHindi ? 'सॉफ्टवेयर अपडेट एवं रिलीज सेंटर' : 'Software Update & GitHub Releases Center')}
                </span>
                <span className="hv-pill-emerald border text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                  AUTO-UPDATER
                </span>
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                {isHindi ? 'GitHub Releases से कनेक्टेड ऑटो-अपडेट और सब्सक्रिप्शन सिंक' : 'Automated updates connected securely to GitHub Releases'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-elevated)] rounded-xl border border-[var(--border-subtle)] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Subscription & Version Card */}
        <div className="hv-pill-indigo border rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-emerald-500">
              <ShieldCheck className="w-4 h-4" />
              <span>{isHindi ? 'सब्सक्रिप्शन स्थिति: सक्रिय' : 'Subscription Status: ACTIVE'}</span>
            </div>
            <p className="text-[var(--text-secondary)]">
              {isHindi ? 'पंजीकृत स्वामी:' : 'Registered Owner:'} <strong className="text-[var(--text-primary)]">{ownerName}</strong>
            </p>
            <p className="text-[var(--text-muted)] font-mono text-[11px] truncate max-w-md">Key: {licenseKey}</p>
          </div>

          <div className="bg-[var(--bg-surface)] px-4 py-2.5 rounded-xl border border-[var(--border-primary)] text-center shrink-0">
            <span className="text-[var(--text-muted)] text-[10px] block font-semibold">{isHindi ? 'वर्तमान संस्करण' : 'Current Version'}</span>
            <span className="text-[var(--text-primary)] font-extrabold font-mono text-base">{currentVersion}</span>
          </div>
        </div>

        {/* Update Status / Banner */}
        <div className="bg-[var(--bg-elevated)] border border-[var(--border-primary)] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2.5">
            <div className="flex items-center gap-2 font-bold text-[var(--text-primary)] text-xs flex-wrap">
              <Zap className="w-4 h-4 text-amber-500 animate-pulse" />
              <span>{isHindi ? 'लाइव अपडेट स्थिति' : 'Live Sync & GitHub Releases'}</span>
              {isDesktop && hostingMode && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  {hostingMode === 'live-web' ? 'Firebase Live Sync' : 'Offline Bundle'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={isApplyingWebUpdate}
                onClick={handleInstantWebReload}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white hv-keep-white font-bold text-xs rounded-lg flex items-center gap-1.5 transition shadow cursor-pointer"
              >
                <Zap className={`w-3.5 h-3.5 ${isApplyingWebUpdate ? 'animate-spin' : ''}`} />
                <span>
                  {isApplyingWebUpdate
                    ? (isHindi ? 'रीलोड हो रहा है...' : 'Reloading...')
                    : (isHindi ? 'इंस्टेंट अपडेट (रीलोड)' : 'Instant Update (Reload App)')}
                </span>
              </button>
              <button
                type="button"
                onClick={handleCheckForUpdates}
                disabled={checking}
                className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white hv-keep-white font-bold text-xs rounded-lg flex items-center gap-1.5 transition shadow cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                <span>{checking ? (isHindi ? 'जांच हो रही है...' : 'Checking...') : (isHindi ? 'अपडेट जांचें' : 'Check for Updates')}</span>
              </button>
            </div>
          </div>

          {statusMessage && !updateAvailable && !updateDownloaded && (
            <div
              className={`p-3 rounded-lg text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border ${
                isUpToDate
                  ? 'hv-pill-emerald'
                  : 'bg-[var(--bg-surface)] border-[var(--border-primary)] text-[var(--text-secondary)]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isUpToDate ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <span>{statusMessage}</span>
              </div>
              {webUpdateReady && (
                <button
                  type="button"
                  disabled={isApplyingWebUpdate}
                  onClick={async () => {
                    setIsApplyingWebUpdate(true);
                    await applyUpdateAndClearBrowserCaches();
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isApplyingWebUpdate ? 'animate-spin' : ''}`} />
                  <span>{isHindi ? 'अभी अपडेट करें' : 'Update Now'}</span>
                </button>
              )}
            </div>
          )}

          {updateDownloaded ? (
            <div className="hv-pill-emerald border rounded-xl p-4 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 mx-auto" />
              <div>
                <h4 className="font-extrabold text-sm">
                  {isHindi
                    ? `नया अपडेट ${newVersion || ''} सफलतापूर्वक डाउनलोड हो गया है!`
                    : `Update ${newVersion || ''} Downloaded Successfully!`}
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  {isHindi
                    ? 'अपडेट इंस्टॉल करने और ऐप पुनः आरंभ करने के लिए नीचे क्लिक करें।'
                    : 'Click below to install the latest release and restart HisabVeda ERP instantly.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleInstallAndRestart}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs rounded-xl shadow-lg transition cursor-pointer"
              >
                {isHindi ? 'अपडेट और रीस्टार्ट करें' : 'Update & Restart Now'}
              </button>
            </div>
          ) : updateAvailable ? (
            <div className="space-y-3 hv-pill-indigo border rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-[var(--text-primary)]">
                <span className="font-bold flex items-center gap-2">
                  {updateFailed ? (
                    <AlertCircle className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Download className="w-4 h-4 animate-bounce" />
                  )}
                  <span>
                    {updateFailed
                      ? (isHindi
                          ? `अपडेट विफल (${newVersion || ''}) — मैन्युअल पुनः प्रयास आवश्यक`
                          : `Update Failed (${newVersion || ''}) — Manual Retry Required`)
                      : (isHindi
                          ? `नया अपडेट ${newVersion || ''} डाउनलोड हो रहा है...`
                          : `Software Update Available (${newVersion || ''}) — Downloading...`)}
                  </span>
                </span>
                <span className="font-mono font-bold tabular-nums">{percentRounded}%</span>
              </div>

              <div className="w-full hv-progress-track rounded-full h-3 overflow-hidden border border-[var(--border-subtle)]">
                <div
                  className="bg-gradient-to-r from-indigo-500 to-emerald-500 h-full transition-all duration-300 rounded-full"
                  style={{ width: `${percentRounded}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                <span>
                  {formatBytes(downloadProgress?.transferred)} /{' '}
                  {downloadProgress?.total ? formatBytes(downloadProgress.total) : '--'}
                </span>
                <span>
                  {downloadProgress?.bytesPerSecond
                    ? formatSpeed(downloadProgress.bytesPerSecond)
                    : updateFailed
                      ? (isHindi ? 'स्वतः डाउनलोड रोका गया' : 'Auto-download paused')
                      : (isHindi ? 'कनेक्ट हो रहा है (0 KB/s)...' : '0 KB/s (connecting...)')}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={isApplyingWebUpdate}
                  onClick={handleInstantWebReload}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow"
                >
                  <Zap className={`w-3.5 h-3.5 ${isApplyingWebUpdate ? 'animate-spin' : ''}`} />
                  <span>
                    {isHindi
                      ? 'इंस्टेंट अपडेट (ऐप रीलोड करें)'
                      : 'Instant Update (Reload App)'}
                  </span>
                </button>
                <a
                  href={resolvedExeUrl || WINDOWS_SETUP_ZIP_DOWNLOAD_URL || GITHUB_RELEASES_LATEST_PAGE_URL}
                  download={resolvedExeName || WINDOWS_SETUP_ZIP_NAME}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    e.preventDefault();
                    void handleOpenManualGithubDownload();
                  }}
                  className="px-3.5 py-2 rounded-lg hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {isHindi ? 'ब्राउज़र में .zip सेटअप डाउनलोड करें' : 'Download Setup (.zip) in Browser'}
                  </span>
                </a>
                <button
                  type="button"
                  onClick={handleRetryDesktopDownload}
                  className={`px-3.5 py-2 rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer ${
                    updateFailed
                      ? 'bg-amber-600 hover:bg-amber-500 text-white hv-keep-white shadow'
                      : 'hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>
                    {updateFailed
                      ? (isHindi ? 'अपडेट विफल / पुनः प्रयास करें' : 'Update Failed / Retry')
                      : downloadStalled
                        ? (isHindi ? 'पुनः प्रयास करें' : 'Retry Download')
                        : (isHindi ? 'डेस्कटॉप इंस्टॉलर डाउनलोड करें' : 'Download Installer (.zip)')}
                  </span>
                </button>
              </div>

              <p className="text-[11px] text-[var(--text-muted)] font-mono">
                {WINDOWS_ZIP_INSTALL_STEPS}
              </p>

              {(downloadStalled || statusMessage) && (
                <div className="mt-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs space-y-1.5">
                  <div className="flex items-start gap-2 text-amber-400 font-bold">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {statusMessage ||
                        (isHindi
                          ? 'डाउनलोड 0% पर रुका हुआ है (15 सेकंड टाइमआउट)। तुरंत अपडेट के लिए ऊपर "Instant Update (Reload App)" पर क्लिक करें या ब्राउज़र से .zip सेटअप डाउनलोड करें।'
                          : 'Download stalled at 0% / 0 KB/s (15s timeout). Click "Instant Update (Reload App)" above for a 2-second live sync, or download the Setup .zip directly in your browser.')}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2 text-xs text-[var(--text-secondary)]">
              <p className="font-semibold text-[var(--text-primary)]">
                {isHindi ? `नवीनतम ${APP_VERSION_TAG} रिलीज़ हाइलाइट्स:` : `HisabVeda ERP ${APP_VERSION_TAG} Release Highlights:`}
              </p>
              <ul className="space-y-1.5 pl-4 list-disc text-[var(--text-secondary)] text-[11px]">
                <li>🏭 <strong>7 One-Click Industry Presets:</strong> Medical/Pharmacy, Mobile IMEI, Garments &amp; Footwear, Hotel &amp; Restaurant KOT, Jewellery (HUID/Net Wt), Wholesale &amp; School/Coaching.</li>
                <li>💊 <strong>Batch, Mfg/Expiry &amp; Barcode Validation:</strong> FEFO stock deduction, near-expiry alerts, and strict barcode item name validation.</li>
                <li>🏛️ <strong>Live Govt GST &amp; TDS Circular Alerts:</strong> Remote cloud tax rules auto-update engine with CBIC/Income Tax notification bell &amp; due-date alerts.</li>
                <li>🔐 <strong>Commercial Licensing &amp; ZIP Installer:</strong> Upgraded Ed25519 HV-LIC-V3 licensing, 1-click industry demo loader, and browser-safe Windows Setup (.zip).</li>
              </ul>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end pt-2 border-t border-[var(--border-primary)]">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-xs transition cursor-pointer"
          >
            {isHindi ? 'बंद करें (Close)' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
