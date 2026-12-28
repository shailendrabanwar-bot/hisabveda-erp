const { app, BrowserWindow, Menu, ipcMain, dialog, shell, protocol, net, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const nacl = require('tweetnacl');
const { autoUpdater, CancellationToken } = require('electron-updater');

autoUpdater.logger = console;
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;
autoUpdater.disableDifferentialDownload = true;
autoUpdater.allowDowngrade = false;
try {
  autoUpdater.setFeedURL({
    provider: 'github',
    owner: 'shailendrabanwar-bot',
    repo: 'hisabveda-erp',
  });
} catch {
  // ignore feed url setup error
}

function formatReleaseNotesText(rawNotes) {
  if (!rawNotes) return '';
  let combined = '';
  if (typeof rawNotes === 'string') {
    combined = rawNotes;
  } else if (Array.isArray(rawNotes)) {
    combined = rawNotes
      .map((entry) => {
        const ver = entry && entry.version ? `v${String(entry.version).replace(/^v/i, '')}: ` : '';
        const note = entry && entry.note ? String(entry.note) : '';
        return `${ver}${note}`;
      })
      .filter(Boolean)
      .join('\n');
  }
  const cleaned = combined
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/https?:\/\/[^\s)\]]+/gi, '')
    .replace(/\bshailendrabanwar-bot\/hisabveda-erp\b/gi, 'HisabVeda')
    .replace(/\b[0-9a-f]{7,40}\b/g, '')
    .replace(/\bGitHub(?:\s+Releases?)?\b/gi, 'HisabVeda Update Center')
    .replace(/\b(Firebase|Firestore)\b/gi, 'HisabVeda Secure Cloud')
    .replace(/\b(Google\s+AI\s+Studio|Gemini\s+AI)\b/gi, 'HisabVeda Intelligent Engine')
    .replace(/\bRender\.com\b/gi, 'HisabVeda Cloud')
    .replace(/\(\s*\)/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned;
}

function sanitizeDesktopUpdateError(errOrMsg, fallback = 'Update service temporarily unavailable. Please try again.') {
  const raw = typeof errOrMsg === 'string' ? errOrMsg : String(errOrMsg?.message || '');
  if (!raw.trim()) return fallback;
  const cleaned = raw
    .replace(/https?:\/\/[^\s)'"`]+/gi, '')
    .replace(/[A-Za-z]:\\[^\s)'"`]+/g, '')
    .replace(/\b(GitHub|Firebase|Firestore|electron-updater|Google\s+AI\s+Studio|Gemini|Render\.com)\b/gi, 'HisabVeda Update Server')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length > 220 || /Error:\s*at\s+/i.test(raw)) {
    return fallback;
  }
  return cleaned;
}

const UPDATE_TIMEOUT_MS = 45000;
const MIN_INSTALLER_SIZE_BYTES = 50 * 1024 * 1024;
const LIVE_WEB_PROBE_TIMEOUT_MS = 2500;
const OFFICIAL_LATEST_RELEASE_PAGE_URL = 'https://github.com/shailendrabanwar-bot/hisabveda-erp-releases/releases/latest';
const GITHUB_RELEASES_API_URL = 'https://api.github.com/repos/shailendrabanwar-bot/hisabveda-erp/releases/latest';
const GITHUB_RELEASES_FALLBACK_URL = OFFICIAL_LATEST_RELEASE_PAGE_URL;
const DEFAULT_FIREBASE_PROJECT_ID = 'gen-lang-client-0326325577';
const PRIMARY_LIVE_WEB_URL = 'https://hisabveda.com';

let downloadStallWatchdog = null;
let currentDownloadCancellationToken = null;
let currentDownloadItem = null;
let pendingNativeDownload = null;
let isNativeDownloadManagerRegistered = false;
let isBinaryDownloadActive = false;
let hasAutoUpdaterUpdateAvailable = false;
let lastObservedPercent = 0;
let lastObservedTransferred = 0;
let latestResolvedReleaseInfo = null;
let downloadedInstallerPath = null;
let activeWindowLoadMode = 'local-bundle';
let activeLoadedUrl = '';
let hasFallenBackToLocal = false;
let isTryingLocalRecovery = false;
let hasRetriedLocalOrLiveFallback = false;
let hasCompletedInitialLoad = false;

function compareSemverSimple(a, b) {
  const pa = String(a || '')
    .replace(/^v+/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '')
    .replace(/^v+/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function extractSemverFromText(raw) {
  const match = String(raw || '').match(/(\d+\.\d+\.\d+(?:\.\d+)?)/);
  return match ? match[1] : null;
}

function isStrictlyNewerReleaseAsset(releaseInfo, currentVersion) {
  if (!releaseInfo || !releaseInfo.version) return false;
  if (compareSemverSimple(releaseInfo.version, currentVersion) <= 0) {
    return false;
  }
  const assetVer = extractSemverFromText(releaseInfo.assetName);
  if (assetVer && compareSemverSimple(assetVer, currentVersion) <= 0) {
    return false;
  }
  if (!assetVer && releaseInfo.downloadUrl) {
    const urlMatch = String(releaseInfo.downloadUrl).match(/\/download\/v?(\d+\.\d+\.\d+(?:\.\d+)?)\//i);
    if (urlMatch && compareSemverSimple(urlMatch[1], currentVersion) <= 0) {
      return false;
    }
  }
  return true;
}

function isAllowedGithubDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      (host === 'github.com' &&
        (parsed.pathname.toLowerCase().startsWith('/shailendrabanwar-bot/hisabveda-erp/') ||
          parsed.pathname.toLowerCase().startsWith('/shailendrabanwar-bot/hisabveda-erp-releases/'))) ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

async function fetchLatestGithubReleaseExe() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(GITHUB_RELEASES_API_URL, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github.v3+json',
        'User-Agent': 'HisabVeda-ERP-Desktop',
      },
    });
    if (!res.ok) {
      return latestResolvedReleaseInfo;
    }
    const release = await res.json();
    if (!release || typeof release !== 'object') {
      return latestResolvedReleaseInfo;
    }
    const rawTag = String(release.tag_name || '').trim();
    const cleanVersion = rawTag.replace(/^v+/i, '').replace(/\.+/g, '.').replace(/^\.+|\.+$/g, '');
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const exeAsset =
      assets.find(
        (a) =>
          a &&
          typeof a.name === 'string' &&
          a.name.toLowerCase().endsWith('.exe') &&
          !a.name.toLowerCase().includes('portable') &&
          a.name.toLowerCase().includes('setup') &&
          /\d+\.\d+\.\d+/.test(a.name) &&
          a.browser_download_url
      ) ||
      assets.find(
        (a) =>
          a &&
          typeof a.name === 'string' &&
          a.name.toLowerCase().endsWith('.exe') &&
          !a.name.toLowerCase().includes('portable') &&
          a.name.toLowerCase().includes('setup') &&
          a.browser_download_url
      ) ||
      assets.find(
        (a) =>
          a &&
          typeof a.name === 'string' &&
          a.name.toLowerCase().endsWith('.exe') &&
          !a.name.toLowerCase().includes('portable') &&
          a.browser_download_url
      ) ||
      assets.find(
        (a) =>
          a &&
          typeof a.name === 'string' &&
          a.name.toLowerCase().endsWith('.exe') &&
          a.browser_download_url
      );

    const resolved = {
      version: cleanVersion || '',
      tagName: cleanVersion ? `v${cleanVersion}` : rawTag,
      downloadUrl: exeAsset?.browser_download_url ? String(exeAsset.browser_download_url) : '',
      assetName: exeAsset?.name ? String(exeAsset.name) : '',
      size: Number(exeAsset?.size || 0),
      releasePageUrl: release.html_url ? String(release.html_url) : GITHUB_RELEASES_FALLBACK_URL,
      releaseNotes: formatReleaseNotesText(release.body || ''),
    };
    latestResolvedReleaseInfo = resolved;
    return resolved;
  } catch {
    return latestResolvedReleaseInfo;
  } finally {
    clearTimeout(timer);
  }
}

function readFirebaseProjectId() {
  const candidates = [
    path.join(app.getAppPath(), '.firebaserc'),
    path.join(__dirname, '../.firebaserc'),
    path.join(app.getAppPath(), 'firebase-applet-config.json'),
    path.join(__dirname, '../firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed?.projects?.default) return String(parsed.projects.default).trim();
      if (parsed?.projectId) return String(parsed.projectId).trim();
    } catch {
      // ignore parse errors
    }
  }
  return DEFAULT_FIREBASE_PROJECT_ID;
}

function getLiveWebCandidates() {
  const projectId = readFirebaseProjectId();
  const candidates = [
    process.env.HISABVEDA_LIVE_WEB_URL,
    PRIMARY_LIVE_WEB_URL,
    projectId ? `https://${projectId}.web.app` : '',
    'https://hisabveda-erp.web.app',
  ]
    .map((u) => String(u || '').trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return Array.from(new Set(candidates));
}

function getAllowedLiveOrigins() {
  const origins = new Set();
  for (const rawUrl of getLiveWebCandidates()) {
    try {
      origins.add(new URL(rawUrl).origin);
    } catch {
      // ignore invalid candidate
    }
  }
  return origins;
}

async function probeSingleLiveOrigin(origin) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIVE_WEB_PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${origin}/version.json?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const manifest = await res.json().catch(() => null);
      if (manifest && (manifest.version || manifest.buildId)) {
        return origin;
      }
    }
    const htmlRes = await fetch(`${origin}/?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (htmlRes.ok) {
      const text = await htmlRes.text().catch(() => '');
      if (text.includes('id="root"') && /hisabveda/i.test(text)) {
        return origin;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveReachableLiveWebUrl() {
  if (net && typeof net.isOnline === 'function' && !net.isOnline()) {
    return null;
  }
  const candidates = getLiveWebCandidates();
  for (const origin of candidates) {
    const matched = await probeSingleLiveOrigin(origin);
    if (matched) return matched;
  }
  return null;
}

function resolveLocalIndexHtmlCandidates() {
  let appPath = '';
  try {
    appPath = app.getAppPath();
  } catch {
    appPath = '';
  }
  const resourcesPath = typeof process.resourcesPath === 'string' ? process.resourcesPath : '';
  const candidates = [
    path.join(__dirname, '../dist/index.html'),
    appPath ? path.join(appPath, 'dist', 'index.html') : '',
    resourcesPath ? path.join(resourcesPath, 'app.asar', 'dist', 'index.html') : '',
    resourcesPath ? path.join(resourcesPath, 'app.asar.unpacked', 'dist', 'index.html') : '',
    resourcesPath ? path.join(resourcesPath, 'app', 'dist', 'index.html') : '',
    resourcesPath ? path.join(resourcesPath, 'dist', 'index.html') : '',
    path.resolve(process.cwd(), 'dist', 'index.html'),
  ]
    .map((p) => String(p || '').trim())
    .filter(Boolean);
  return Array.from(new Set(candidates));
}

function resolveLocalDistDir() {
  for (const indexCandidate of resolveLocalIndexHtmlCandidates()) {
    try {
      if (fs.existsSync(indexCandidate)) {
        return path.dirname(indexCandidate);
      }
    } catch {
      // ignore fs probe error
    }
  }
  const resourcesPath = typeof process.resourcesPath === 'string' ? process.resourcesPath : '';
  let appPath = '';
  try {
    appPath = app.getAppPath();
  } catch {
    appPath = '';
  }
  const dirCandidates = [
    path.resolve(__dirname, '../dist'),
    appPath ? path.join(appPath, 'dist') : '',
    resourcesPath ? path.join(resourcesPath, 'app.asar', 'dist') : '',
    resourcesPath ? path.join(resourcesPath, 'app', 'dist') : '',
    resourcesPath ? path.join(resourcesPath, 'dist') : '',
  ].filter(Boolean);
  for (const dirPath of dirCandidates) {
    try {
      if (fs.existsSync(dirPath)) return dirPath;
    } catch {
      // ignore fs probe error
    }
  }
  return path.resolve(__dirname, '../dist');
}

async function loadLocalBundle(options = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const allowRemoteFallback = options.allowRemoteFallback !== false;
  const candidates = resolveLocalIndexHtmlCandidates();
  const existingCandidates = candidates.filter((candidatePath) => {
    try {
      return fs.existsSync(candidatePath);
    } catch {
      return false;
    }
  });

  isTryingLocalRecovery = true;
  try {
    for (const localPath of existingCandidates) {
      try {
        activeWindowLoadMode = 'local-bundle';
        activeLoadedUrl = localPath;
        await mainWindow.loadFile(localPath, { hash: '/' });
        return true;
      } catch (err) {
        console.warn('loadFile fallback failed for candidate:', localPath, err?.message || err);
      }
    }

    const distDir = resolveLocalDistDir();
    if (fs.existsSync(path.join(distDir, 'index.html'))) {
      try {
        activeWindowLoadMode = 'local-bundle';
        activeLoadedUrl = 'app://hisabveda/index.html#/';
        await mainWindow.loadURL('app://hisabveda/index.html#/');
        return true;
      } catch (err) {
        console.warn('app://hisabveda/index.html#/ fallback failed:', err?.message || err);
      }
    }

    if (allowRemoteFallback) {
      const liveOrigin = (await resolveReachableLiveWebUrl()) || PRIMARY_LIVE_WEB_URL;
      if (liveOrigin && mainWindow && !mainWindow.isDestroyed()) {
        try {
          activeWindowLoadMode = 'live-web';
          activeLoadedUrl = liveOrigin;
          await mainWindow.loadURL(liveOrigin, {
            extraHeaders:
              'Cache-Control: no-cache, no-store, must-revalidate\nPragma: no-cache\nExpires: 0\n',
          });
          return true;
        } catch (err) {
          console.warn('Live web fallback failed:', liveOrigin, err?.message || err);
        }
      }
    }

    return false;
  } finally {
    isTryingLocalRecovery = false;
  }
}

async function loadLiveWebOrFallback(forceClearCache = false) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { mode: 'local-bundle', url: '' };
  }
  hasFallenBackToLocal = false;
  hasRetriedLocalOrLiveFallback = false;
  hasCompletedInitialLoad = false;

  if (process.env.ELECTRON_START_URL) {
    activeWindowLoadMode = 'dev-server';
    activeLoadedUrl = process.env.ELECTRON_START_URL;
    try {
      await mainWindow.loadURL(process.env.ELECTRON_START_URL);
      return { mode: 'dev-server', url: process.env.ELECTRON_START_URL };
    } catch {
      // fall through to local bundle fallback
    }
  }
  if (forceClearCache) {
    try {
      await mainWindow.webContents.session.clearCache();
      await mainWindow.webContents.session.clearStorageData({
        storages: ['serviceworkers', 'cachestorage'],
      });
    } catch {
      // ignore session cache cleanup errors
    }
  }
  const liveOrigin = await resolveReachableLiveWebUrl();
  if (liveOrigin && mainWindow && !mainWindow.isDestroyed()) {
    activeWindowLoadMode = 'live-web';
    activeLoadedUrl = liveOrigin;
    try {
      await mainWindow.loadURL(liveOrigin, {
        extraHeaders:
          'Cache-Control: no-cache, no-store, must-revalidate\nPragma: no-cache\nExpires: 0\n',
      });
      return { mode: 'live-web', url: liveOrigin };
    } catch {
      // fall through to local bundle
    }
  }
  await loadLocalBundle({ allowRemoteFallback: false });
  return { mode: activeWindowLoadMode, url: activeLoadedUrl };
}

async function performInstantWebReload() {
  cancelActiveBinaryDownload();
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { reloaded: false, mode: activeWindowLoadMode, url: activeLoadedUrl };
  }
  try {
    await mainWindow.webContents.session.clearCache();
    await mainWindow.webContents.session.clearStorageData({
      storages: ['serviceworkers', 'cachestorage'],
    });
  } catch {
    // ignore cache cleanup error
  }
  const currentHref = mainWindow.webContents.getURL() || '';
  const isOnRecoveryPage = currentHref.startsWith('data:');
  if (!isOnRecoveryPage && (activeWindowLoadMode === 'live-web' || activeWindowLoadMode === 'dev-server')) {
    hasCompletedInitialLoad = false;
    mainWindow.webContents.reloadIgnoringCache();
    return { reloaded: true, mode: activeWindowLoadMode, url: activeLoadedUrl };
  }
  const res = await loadLiveWebOrFallback(false);
  if (!isOnRecoveryPage && res.mode !== 'live-web' && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.reloadIgnoringCache();
  }
  return { reloaded: true, mode: res.mode, url: res.url };
}

function clearDownloadStallWatchdog() {
  if (downloadStallWatchdog) {
    clearTimeout(downloadStallWatchdog);
    downloadStallWatchdog = null;
  }
}

function cancelActiveBinaryDownload() {
  clearDownloadStallWatchdog();
  isBinaryDownloadActive = false;
  pendingNativeDownload = null;
  if (currentDownloadItem) {
    try {
      currentDownloadItem.cancel();
    } catch {
      // ignore cancellation error
    }
    currentDownloadItem = null;
  }
  if (currentDownloadCancellationToken) {
    try {
      currentDownloadCancellationToken.cancel();
    } catch {
      // ignore cancellation error
    }
    currentDownloadCancellationToken = null;
  }
}

function resetDownloadStallWatchdog(reasonLabel) {
  clearDownloadStallWatchdog();
  downloadStallWatchdog = setTimeout(() => {
    downloadStallWatchdog = null;
    if (!isBinaryDownloadActive) return;
    cancelActiveBinaryDownload();
    const resolvedFallback =
      latestResolvedReleaseInfo?.downloadUrl ||
      latestResolvedReleaseInfo?.releasePageUrl ||
      GITHUB_RELEASES_FALLBACK_URL;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      const errorPayload = {
        stalled: true,
        autoReloaded: false,
        version: latestResolvedReleaseInfo?.version || '',
        fallbackUrl: resolvedFallback,
        downloadUrl: latestResolvedReleaseInfo?.downloadUrl || '',
        message:
          reasonLabel ||
          'Update download stopped receiving data for 45 seconds. Active workspace preserved — please retry or download the setup manually.',
      };
      mainWindow.webContents.send('hv:update-error', errorPayload);
      mainWindow.webContents.send('update:error', errorPayload);
    }
  }, UPDATE_TIMEOUT_MS);
}

function registerNativeDownloadManager() {
  if (isNativeDownloadManagerRegistered) return;
  isNativeDownloadManagerRegistered = true;

  session.defaultSession.on('will-download', (_event, item) => {
    const urlChain = typeof item.getURLChain === 'function' ? item.getURLChain() : [];
    const itemUrl = typeof item.getURL === 'function' ? item.getURL() : '';
    const isTrackedUpdateDownload =
      Boolean(pendingNativeDownload) ||
      (isBinaryDownloadActive &&
        (isAllowedGithubDownloadUrl(itemUrl) || urlChain.some((u) => isAllowedGithubDownloadUrl(u))));

    if (!isTrackedUpdateDownload) {
      return;
    }

    const activeMeta = pendingNativeDownload || {
      url: itemUrl,
      releaseInfo: latestResolvedReleaseInfo,
    };
    pendingNativeDownload = null;
    currentDownloadItem = item;

    const rawFileName =
      activeMeta?.releaseInfo?.assetName ||
      (typeof item.getFilename === 'function' ? item.getFilename() : '') ||
      'HisabVeda-ERP-Setup.exe';
    const safeFileName = String(rawFileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const finalFileName = safeFileName.toLowerCase().endsWith('.exe')
      ? safeFileName
      : `${safeFileName}.exe`;

    const tempDir = app.getPath('temp');
    let savePath = path.join(tempDir, finalFileName);
    try {
      if (fs.existsSync(savePath)) {
        fs.unlinkSync(savePath);
      }
    } catch {
      savePath = path.join(tempDir, `${Date.now()}-${finalFileName}`);
    }
    item.setSavePath(savePath);

    let windowStartMs = Date.now();
    let windowStartBytes = 0;

    item.on('updated', (_updateEvent, state) => {
      if (state !== 'progressing') return;

      const receivedBytes = Number(item.getReceivedBytes() || 0);
      const itemTotalBytes = Number(item.getTotalBytes() || 0);
      const totalBytes = itemTotalBytes > 0 ? itemTotalBytes : Number(activeMeta?.releaseInfo?.size || 0);
      const now = Date.now();
      const elapsedSec = Math.max(0.25, (now - windowStartMs) / 1000);
      const bytesPerSecond = Math.max(0, Math.round((receivedBytes - windowStartBytes) / elapsedSec));

      if (now - windowStartMs >= 1000) {
        windowStartMs = now;
        windowStartBytes = receivedBytes;
      }

      const percent = totalBytes > 0 ? Math.min(99, (receivedBytes / totalBytes) * 100) : 0;

      if (receivedBytes > lastObservedTransferred || bytesPerSecond > 0) {
        lastObservedPercent = Math.max(lastObservedPercent, percent);
        lastObservedTransferred = Math.max(lastObservedTransferred, receivedBytes);
        resetDownloadStallWatchdog(
          'Installer download stopped receiving data for 45 seconds. Active workspace preserved — please retry or download the setup manually.'
        );
      }

      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
        const progressPayload = {
          percent,
          transferred: receivedBytes,
          total: totalBytes,
          bytesPerSecond,
        };
        mainWindow.webContents.send('hv:update-progress', progressPayload);
        mainWindow.webContents.send('update:progress', progressPayload);
      }
    });

    item.once('done', (_doneEvent, state) => {
      clearDownloadStallWatchdog();
      isBinaryDownloadActive = false;
      pendingNativeDownload = null;
      if (currentDownloadItem === item) {
        currentDownloadItem = null;
      }

      if (state === 'completed') {
        const finalPath = (typeof item.getSavePath === 'function' && item.getSavePath()) || savePath;
        let diskSize = 0;
        try {
          diskSize = fs.existsSync(finalPath) ? fs.statSync(finalPath).size : 0;
        } catch {
          diskSize = 0;
        }
        const finalTotal = Number(
          diskSize || item.getTotalBytes() || item.getReceivedBytes() || activeMeta?.releaseInfo?.size || 0
        );

        if (finalTotal <= MIN_INSTALLER_SIZE_BYTES) {
          downloadedInstallerPath = null;
          try {
            if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
          } catch {
            // ignore invalid installer cleanup error
          }
          const fallbackUrl =
            activeMeta?.url ||
            activeMeta?.releaseInfo?.releasePageUrl ||
            GITHUB_RELEASES_FALLBACK_URL;
          if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
            const errPayload = {
              stalled: true,
              fallbackUrl,
              downloadUrl: activeMeta?.url || '',
              message: `Downloaded installer failed size verification (${(finalTotal / (1024 * 1024)).toFixed(1)} MB; expected > 50 MB). Click "Retry" or download manually.`,
            };
            mainWindow.webContents.send('hv:update-error', errPayload);
            mainWindow.webContents.send('update:error', errPayload);
          }
          return;
        }

        downloadedInstallerPath = finalPath;

        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
          const completedProgress = {
            percent: 100,
            transferred: finalTotal,
            total: finalTotal,
            bytesPerSecond: 0,
          };
          const downloadedPayload = {
            version: activeMeta?.releaseInfo?.version || '',
            releaseNotes: activeMeta?.releaseInfo?.releaseNotes || '',
            installerPath: finalPath,
          };
          mainWindow.webContents.send('hv:update-progress', completedProgress);
          mainWindow.webContents.send('update:progress', completedProgress);
          mainWindow.webContents.send('hv:update-downloaded', downloadedPayload);
          mainWindow.webContents.send('update:downloaded', downloadedPayload);
        }

        // Wait for explicit user confirmation ("Install & Restart Now") — never auto-quit active sessions!
        return;
      }

      if (state === 'cancelled') {
        return;
      }

      const fallbackUrl =
        activeMeta?.url ||
        activeMeta?.releaseInfo?.releasePageUrl ||
        GITHUB_RELEASES_FALLBACK_URL;
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
        const errPayload = {
          stalled: true,
          fallbackUrl,
          downloadUrl: activeMeta?.url || '',
          message: `Installer download ${state || 'failed'}. Please retry when ready.`,
        };
        mainWindow.webContents.send('hv:update-error', errPayload);
        mainWindow.webContents.send('update:error', errPayload);
      }
    });
  });
}

async function startStallGuardedBinaryDownload(explicitDownloadUrl) {
  if (!app.isPackaged) {
    return {
      started: false,
      error: 'Download is only available in packaged desktop builds.',
    };
  }
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.webContents) {
    return {
      started: false,
      error: 'Desktop application window is not ready.',
    };
  }
  if (isBinaryDownloadActive) {
    return {
      started: true,
      downloadUrl: latestResolvedReleaseInfo?.downloadUrl || explicitDownloadUrl || '',
    };
  }

  let releaseInfo = latestResolvedReleaseInfo;
  if (!releaseInfo?.downloadUrl || !explicitDownloadUrl || !isAllowedGithubDownloadUrl(explicitDownloadUrl)) {
    releaseInfo = (await fetchLatestGithubReleaseExe()) || releaseInfo;
  }

  const targetDownloadUrl =
    (explicitDownloadUrl && isAllowedGithubDownloadUrl(explicitDownloadUrl) ? explicitDownloadUrl : '') ||
    (releaseInfo?.downloadUrl && isAllowedGithubDownloadUrl(releaseInfo.downloadUrl) ? releaseInfo.downloadUrl : '');

  if (!targetDownloadUrl) {
    return {
      started: false,
      fallbackUrl: releaseInfo?.releasePageUrl || GITHUB_RELEASES_FALLBACK_URL,
      error: 'No .exe installer asset was found on the HisabVeda Update Server. Use "Download .exe in Browser" or "Instant Update".',
    };
  }

  const currentVersion = app.getVersion();
  const effectiveReleaseInfo = releaseInfo || {
    version: extractSemverFromText(targetDownloadUrl),
    assetName: path.basename(targetDownloadUrl.split('?')[0] || ''),
    downloadUrl: targetDownloadUrl,
  };
  if (
    effectiveReleaseInfo?.version &&
    !isStrictlyNewerReleaseAsset(effectiveReleaseInfo, currentVersion)
  ) {
    return {
      started: false,
      fallbackUrl: releaseInfo?.releasePageUrl || GITHUB_RELEASES_FALLBACK_URL,
      error: `Installer version (${effectiveReleaseInfo.version}) is not newer than installed v${currentVersion}.`,
    };
  }

  registerNativeDownloadManager();
  isBinaryDownloadActive = true;
  lastObservedPercent = 0;
  lastObservedTransferred = 0;
  downloadedInstallerPath = null;
  pendingNativeDownload = {
    url: targetDownloadUrl,
    releaseInfo,
    startedAt: Date.now(),
  };
  resetDownloadStallWatchdog(
    'Installer download timed out while connecting (45s). Active workspace preserved — please retry or download the setup manually.'
  );

  mainWindow.webContents.downloadURL(targetDownloadUrl);

  return {
    started: true,
    downloadUrl: targetDownloadUrl,
    fallbackUrl: targetDownloadUrl,
  };
}

function withUpdateTimeout(promise, timeoutMs, timeoutMessage) {
  let timer = null;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

autoUpdater.on('update-available', (info) => {
  hasAutoUpdaterUpdateAvailable = true;
  const fallbackUrl =
    latestResolvedReleaseInfo?.downloadUrl ||
    latestResolvedReleaseInfo?.releasePageUrl ||
    GITHUB_RELEASES_FALLBACK_URL;
  const payload = {
    version: info?.version || latestResolvedReleaseInfo?.version || '',
    releaseDate: info?.releaseDate || null,
    releaseNotes: formatReleaseNotesText(info?.releaseNotes) || latestResolvedReleaseInfo?.releaseNotes || '',
    downloadUrl: latestResolvedReleaseInfo?.downloadUrl || '',
    assetName: latestResolvedReleaseInfo?.assetName || '',
    fallbackUrl,
  };
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    // Strictly notify renderer without downloading automatically
    mainWindow.webContents.send('update:available', payload);
  }
});

autoUpdater.on('download-progress', (progressObj) => {
  const percent = Number(progressObj?.percent || 0);
  const transferred = Number(progressObj?.transferred || 0);
  const total = Number(progressObj?.total || 0);
  const bytesPerSecond = Number(progressObj?.bytesPerSecond || 0);

  if (bytesPerSecond > 0 || transferred > lastObservedTransferred || percent > lastObservedPercent) {
    lastObservedPercent = Math.max(lastObservedPercent, percent);
    lastObservedTransferred = Math.max(lastObservedTransferred, transferred);
    resetDownloadStallWatchdog(
      'Installer download stopped receiving data for 45 seconds. Active workspace preserved — please retry or download the setup manually.'
    );
  }

  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    const progressPayload = {
      percent,
      transferred,
      total,
      bytesPerSecond,
    };
    mainWindow.webContents.send('hv:update-progress', progressPayload);
    mainWindow.webContents.send('update:progress', progressPayload);
  }
});

autoUpdater.on('update-downloaded', (info) => {
  clearDownloadStallWatchdog();
  isBinaryDownloadActive = false;
  currentDownloadCancellationToken = null;
  const downloadedPayload = {
    version: info?.version || latestResolvedReleaseInfo?.version || '',
    releaseDate: info?.releaseDate || null,
    releaseNotes: formatReleaseNotesText(info?.releaseNotes) || latestResolvedReleaseInfo?.releaseNotes || '',
  };
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('hv:update-downloaded', downloadedPayload);
    mainWindow.webContents.send('update:downloaded', downloadedPayload);
  }
});

autoUpdater.on('update-not-available', (info) => {
  clearDownloadStallWatchdog();
  hasAutoUpdaterUpdateAvailable = false;
  isBinaryDownloadActive = false;
  currentDownloadCancellationToken = null;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('hv:update-not-available', info);
    mainWindow.webContents.send('update:not-available', info);
  }
});

autoUpdater.on('error', (err) => {
  clearDownloadStallWatchdog();
  isBinaryDownloadActive = false;
  currentDownloadCancellationToken = null;
  if (/cancel/i.test(String(err?.message || ''))) return;
  const resolvedFallback =
    latestResolvedReleaseInfo?.downloadUrl ||
    latestResolvedReleaseInfo?.releasePageUrl ||
    GITHUB_RELEASES_FALLBACK_URL;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    const errPayload = {
      fallbackUrl: resolvedFallback,
      downloadUrl: latestResolvedReleaseInfo?.downloadUrl || '',
      message: sanitizeDesktopUpdateError(err, 'Auto-update check failed. Please try again shortly.'),
    };
    mainWindow.webContents.send('hv:update-error', errPayload);
    mainWindow.webContents.send('update:error', errPayload);
  }
});

// Register secure custom protocol so ESM modules, Firebase IndexedDB, and localStorage work cleanly without file:// CORS blocks
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

// Reject Chromium / Node remote debugging switches immediately in packaged desktop builds
if (app.isPackaged) {
  const blockedDebugFlags = [
    '--remote-debugging-port',
    '--remote-debugging-pipe',
    '--inspect',
    '--inspect-brk',
  ];
  const hasDebugSwitch = process.argv.some((arg) =>
    blockedDebugFlags.some((flag) => String(arg || '').toLowerCase().startsWith(flag))
  );
  if (hasDebugSwitch) {
    app.exit(1);
  }
  app.commandLine.appendSwitch('disable-features', 'DevTools');
}

const MAX_DAILY_BACKUPS = 30;
const CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000; // 5 minutes tolerance for NTP/DST drift
const BACKUP_DEBOUNCE_MS = 5 * 60 * 1000;
const VAULT_KDF_SALT = 'HISABVEDA_AES256_VAULT_SALT_V3';
const VAULT_AAD = Buffer.from('hisabveda-vault-v3', 'utf8');

// Ed25519 Public Key ONLY (zero private key inside Electron binary or ASAR)
const VENDOR_ED25519_PUBLIC_KEY_B64 =
  (process.env.VITE_LICENSE_PUBLIC_KEY || 'k9ux0kyzL0C1lOC7QkRHxkY2ILtxX8j0FDb9NL4/VWs=').trim();

let mainWindow = null;
let cachedDb = null;
let cachedVault = null;
let cachedLiveHardwareSummary = null;
let cachedHardwareVaultKey = null;
let lastBackupWrittenAtMs = 0;

// Enforce single desktop instance so concurrent processes never race disk writes
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function fromBase64Url(b64u) {
  const normalized = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/').trim();
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

function verifySignedLicenseInMain(licenseKey, liveMachineId, nowMs = Date.now()) {
  const trimmed = String(licenseKey || '').trim();
  if (!trimmed.startsWith('HV-LIC-V3.')) {
    return { valid: false, reason: 'MALFORMED', error: 'Expected Ed25519 HV-LIC-V3 certificate.' };
  }
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'MALFORMED', error: 'Malformed license certificate.' };
  }
  try {
    const unsignedToken = `${parts[0]}.${parts[1]}`;
    const sigBytes = new Uint8Array(fromBase64Url(parts[2]));
    const pubBytes = new Uint8Array(fromBase64Url(VENDOR_ED25519_PUBLIC_KEY_B64));
    if (
      sigBytes.length !== nacl.sign.signatureLength ||
      pubBytes.length !== nacl.sign.publicKeyLength
    ) {
      return { valid: false, reason: 'INVALID_SIGNATURE', error: 'Malformed Ed25519 key or signature length.' };
    }
    const sigOk = nacl.sign.detached.verify(
      new Uint8Array(Buffer.from(unsignedToken, 'utf8')),
      sigBytes,
      pubBytes
    );
    if (!sigOk) {
      return { valid: false, reason: 'INVALID_SIGNATURE', error: 'Invalid Ed25519 certificate signature.' };
    }

    const payload = JSON.parse(fromBase64Url(parts[1]).toString('utf8'));
    if (!payload || payload.v !== 3 || payload.app !== 'HISABVEDA_ERP' || !Number.isFinite(payload.expiresAtMs)) {
      return { valid: false, reason: 'MALFORMED', error: 'Invalid certificate payload claims.' };
    }

    const signedHwid = String(payload.hwid || '').trim().toUpperCase();
    const targetHwid = String(liveMachineId || '').trim().toUpperCase();
    if (signedHwid !== 'ANY_HARDWARE_ID' && signedHwid !== targetHwid) {
      return { valid: false, reason: 'MACHINE_MISMATCH', error: 'Certificate is bound to another PC.', payload };
    }

    if (payload.expiresAtMs < nowMs) {
      return { valid: false, reason: 'EXPIRED', error: 'Certificate has expired.', payload };
    }

    return { valid: true, payload };
  } catch {
    return { valid: false, reason: 'MALFORMED', error: 'Failed to parse certificate.' };
  }
}

function getStoragePaths() {
  const userDataDir = app.getPath('userData');
  const dataDir = path.join(userDataDir, 'HisabVedaData');
  const backupsDir = path.join(dataDir, 'backups');
  return {
    userDataDir,
    dataDir,
    backupsDir,
    dbFile: path.join(dataDir, 'hisabveda-db.json'),
    vaultFile: path.join(dataDir, '.hv-security-vault.json'),
    licenseFile: path.join(dataDir, 'hisabveda-license.json'),
    updateStateFile: path.join(dataDir, 'update-state.json'),
  };
}

function readUpdateState() {
  try {
    const { updateStateFile } = getStoragePaths();
    if (!fs.existsSync(updateStateFile)) return {};
    const parsed = JSON.parse(fs.readFileSync(updateStateFile, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeUpdateState(patch) {
  try {
    const { updateStateFile } = getStoragePaths();
    const prev = readUpdateState();
    const next = { ...prev, ...patch };
    writeJsonAtomic(updateStateFile, next);
    return next;
  } catch {
    return {};
  }
}

function recordAttemptedUpdateVersion(versionStr, installerPath) {
  const cleanVer = String(versionStr || '')
    .trim()
    .replace(/^v+/i, '');
  if (!cleanVer) return;
  writeUpdateState({
    lastAttemptedUpdateVersion: cleanVer,
    lastAttemptedAt: new Date().toISOString(),
    lastInstallerPath: installerPath || '',
  });
}

function hasUpdateAlreadyBeenAttempted(targetVersion, currentVersion) {
  const state = readUpdateState();
  const attempted = String(state?.lastAttemptedUpdateVersion || '')
    .trim()
    .replace(/^v+/i, '');
  if (!attempted) return null;
  if (compareSemverSimple(currentVersion, attempted) >= 0) {
    writeUpdateState({ lastAttemptedUpdateVersion: '' });
    return null;
  }
  const cleanTarget = String(targetVersion || '')
    .trim()
    .replace(/^v+/i, '');
  if (cleanTarget && compareSemverSimple(cleanTarget, attempted) <= 0) {
    return attempted;
  }
  return null;
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function getAppIconPath() {
  const candidates = [
    path.join(__dirname, '../public/hv-icon.ico'),
    path.join(__dirname, '../public/icon.ico'),
    path.join(__dirname, '../public/hv-app-512.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function writeJsonAtomic(targetPath, dataObj) {
  ensureDir(path.dirname(targetPath));
  const payload = JSON.stringify(dataObj, null, 2);
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, payload, 'utf8');
  try {
    fs.renameSync(tmpPath, targetPath);
  } catch {
    fs.writeFileSync(targetPath, payload, 'utf8');
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup failure
    }
  }
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || !raw.trim()) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readWindowsMachineGuid() {
  if (process.platform !== 'win32') return '';
  try {
    const out = execFileSync(
      'reg',
      ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
      { encoding: 'utf8', timeout: 1500, windowsHide: true }
    );
    const match = out.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
    return match ? match[1].trim() : '';
  } catch {
    return '';
  }
}

function readWindowsRegValue(keyPath, valueName) {
  if (process.platform !== 'win32') return '';
  try {
    const out = execFileSync(
      'reg',
      ['query', keyPath, '/v', valueName],
      { encoding: 'utf8', timeout: 800, windowsHide: true }
    );
    const escapedName = valueName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = out.match(new RegExp(`${escapedName}\\s+REG_\\w+\\s+([^\\r\\n]+)`, 'i'));
    return match ? match[1].trim() : '';
  } catch {
    return '';
  }
}

function readCpuProcessorId() {
  try {
    if (process.platform === 'win32') {
      const procId = readWindowsRegValue('HKLM\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0', 'Identifier');
      const procName = readWindowsRegValue('HKLM\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0', 'ProcessorNameString');
      const vendorId = readWindowsRegValue('HKLM\\HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0', 'VendorIdentifier');
      const cpuFallback = (os.cpus()?.[0]?.model || '').trim();
      const combined = [procId, procName || cpuFallback, vendorId].filter(Boolean).join('|');
      if (combined) return combined;
      return cpuFallback;
    } else if (process.platform === 'linux') {
      if (fs.existsSync('/proc/cpuinfo')) {
        const cpuInfo = fs.readFileSync('/proc/cpuinfo', 'utf8');
        const m = cpuInfo.match(/^(?:Serial|Hardware|model name)\s*:\s*(.+)$/im);
        if (m) return m[1].trim();
      }
    } else if (process.platform === 'darwin') {
      const cpuBrand = execFileSync('sysctl', ['-n', 'machdep.cpu.brand_string'], { encoding: 'utf8', timeout: 1500 }).trim();
      if (cpuBrand) return cpuBrand;
    }
  } catch {
    // ignore
  }
  return (os.cpus()?.[0]?.model || '').trim();
}

function readPrimaryDiskSerial() {
  try {
    if (process.platform === 'win32') {
      const diskEnum = readWindowsRegValue('HKLM\\SYSTEM\\CurrentControlSet\\Services\\disk\\Enum', '0');
      const scsiId = readWindowsRegValue(
        'HKLM\\HARDWARE\\DEVICEMAP\\Scsi\\Scsi Port 0\\Scsi Bus 0\\Target Id 0\\Logical Unit Id 0',
        'Identifier'
      );
      const mountedVol = readWindowsRegValue('HKLM\\SYSTEM\\MountedDevices', '\\DosDevices\\C:');
      const fallbackVol = mountedVol
        ? crypto.createHash('sha256').update(mountedVol).digest('hex').slice(0, 24)
        : '';
      const diskVal = diskEnum || scsiId || fallbackVol;
      if (diskVal) return diskVal;
      return readWindowsMachineGuid();
    } else if (process.platform === 'linux') {
      const byIdDir = '/dev/disk/by-id';
      if (fs.existsSync(byIdDir)) {
        const entries = fs.readdirSync(byIdDir).filter((e) => !e.includes('-part')).sort();
        if (entries[0]) return entries[0].trim();
      }
    } else if (process.platform === 'darwin') {
      const ioOut = execFileSync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8', timeout: 1500 });
      const m = ioOut.match(/"IOPlatformSerialNumber"\s*=\s*"([^"]+)"/i);
      if (m) return m[1].trim();
    }
  } catch {
    // ignore
  }
  return '';
}

function readSystemBoardUuid() {
  try {
    if (process.platform === 'win32') {
      const hwProfileGuid = readWindowsRegValue(
        'HKLM\\SYSTEM\\CurrentControlSet\\Control\\IDConfigDB\\Hardware Profiles\\0001',
        'HwProfileGuid'
      );
      const biosProduct = readWindowsRegValue('HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS', 'SystemProductName');
      const biosBoard = readWindowsRegValue('HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS', 'BaseBoardProduct');
      const combined = [hwProfileGuid, biosProduct, biosBoard].filter(Boolean).join('|');
      if (combined) return combined;
      return readWindowsMachineGuid();
    }

    if (process.platform === 'linux') {
      for (const p of ['/sys/class/dmi/id/product_uuid', '/etc/machine-id']) {
        try {
          if (fs.existsSync(p)) {
            const val = fs.readFileSync(p, 'utf8').trim();
            if (val) return val;
          }
        } catch {
          // ignore permission error on product_uuid
        }
      }
    }

    if (process.platform === 'darwin') {
      try {
        const ioOut = execFileSync(
          'ioreg',
          ['-rd1', '-c', 'IOPlatformExpertDevice'],
          { encoding: 'utf8', timeout: 1500 }
        );
        const match = ioOut.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/i);
        if (match) return match[1].trim();
      } catch {
        // ignore ioreg error
      }
    }
  } catch {
    // ignore hardware UUID lookup failure
  }
  return '';
}

function getLiveHardwareSummary() {
  if (cachedLiveHardwareSummary) return cachedLiveHardwareSummary;

  const cpus = os.cpus() || [];
  const cpuModel = (cpus[0]?.model || 'GENERIC_CPU').trim();
  const cpuCores = cpus.length || 1;
  const hostname = os.hostname();
  const platform = os.platform();
  const arch = os.arch();
  const winGuid = readWindowsMachineGuid();
  const systemUuid = readSystemBoardUuid();
  const cpuId = readCpuProcessorId();
  const diskSerial = readPrimaryDiskSerial();

  const seed = [
    'HISABVEDA-HWID-V3',
    cpuId || 'NO_CPU_ID',
    systemUuid || 'NO_SYS_UUID',
    diskSerial || 'NO_DISK_SERIAL',
    winGuid || 'NO_OS_GUID',
    hostname,
    platform,
    arch,
    cpuModel,
    String(cpuCores),
    String(os.totalmem()),
  ].join('|');

  const digest = crypto.createHash('sha256').update(seed).digest('hex').toUpperCase();
  const machineId = `HV-HWID-${digest}`;

  cachedLiveHardwareSummary = {
    machineId,
    hostname,
    platform,
    arch,
    cpuModel,
    cpuCores,
    hasCpuId: Boolean(cpuId),
    hasSystemUuid: Boolean(systemUuid),
    hasDiskSerial: Boolean(diskSerial),
    hasMachineGuid: Boolean(winGuid),
    source: 'ELECTRON_HARDWARE',
  };
  return cachedLiveHardwareSummary;
}

function computeHardwareMachineId() {
  return getLiveHardwareSummary().machineId;
}

function deriveHardwareVaultKey() {
  if (cachedHardwareVaultKey) return cachedHardwareVaultKey;
  const liveHwid = computeHardwareMachineId();
  cachedHardwareVaultKey = crypto.scryptSync(liveHwid, VAULT_KDF_SALT, 32);
  return cachedHardwareVaultKey;
}

function encryptVaultPayload(vaultObj) {
  const keyBuf = deriveHardwareVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
  cipher.setAAD(VAULT_AAD);
  const plaintext = JSON.stringify(vaultObj);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    v: 3,
    alg: 'aes-256-gcm',
    iv: iv.toString('hex'),
    tag: authTag.toString('hex'),
    data: encrypted.toString('base64'),
  };
}

function readEncryptedVaultFile(vaultFilePath) {
  try {
    if (!fs.existsSync(vaultFilePath)) return { vault: null, tampered: false };
    const rawText = fs.readFileSync(vaultFilePath, 'utf8');
    if (!rawText || !rawText.trim()) return { vault: null, tampered: false };

    let parsedEnvelope;
    try {
      parsedEnvelope = JSON.parse(rawText);
    } catch {
      return { vault: null, tampered: true };
    }

    // Strict AES-256-GCM v3 hardware-bound envelope ONLY (legacy plain JSON v1 & static-key v2 rejected)
    if (parsedEnvelope && parsedEnvelope.v === 3 && parsedEnvelope.alg === 'aes-256-gcm') {
      try {
        const keyBuf = deriveHardwareVaultKey();
        const iv = Buffer.from(String(parsedEnvelope.iv || ''), 'hex');
        const tag = Buffer.from(String(parsedEnvelope.tag || ''), 'hex');
        const ciphertext = Buffer.from(String(parsedEnvelope.data || ''), 'base64');
        const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv);
        decipher.setAAD(VAULT_AAD);
        decipher.setAuthTag(tag);
        const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
        const vaultObj = JSON.parse(decrypted);
        return { vault: vaultObj, tampered: false };
      } catch {
        // Decryption fails automatically if copied onto another PC or modified on disk
        return { vault: null, tampered: true };
      }
    }

    return { vault: null, tampered: true };
  } catch {
    return { vault: null, tampered: true };
  }
}

function resolveEditionAndValidityFromPayload(signedPayload) {
  if (!signedPayload) {
    return { licenseEdition: 'BUSINESS', licenseValidity: 'ANNUAL' };
  }
  const rawEd = String(signedPayload.edition || '').toUpperCase();
  const licenseEdition =
    rawEd === 'STARTER' || rawEd === 'BUSINESS' || rawEd === 'ENTERPRISE'
      ? rawEd
      : signedPayload.plan === 'ENTERPRISE'
        ? 'ENTERPRISE'
        : signedPayload.mode === 'SINGLE_USER' && signedPayload.plan === 'STANDARD_ANNUAL'
          ? 'STARTER'
          : 'BUSINESS';
  const rawVal = String(signedPayload.validity || '').toUpperCase();
  const spanDays =
    Number.isFinite(signedPayload.expiresAtMs) && Number.isFinite(signedPayload.issuedAtMs)
      ? (signedPayload.expiresAtMs - signedPayload.issuedAtMs) / 86400000
      : 0;
  const licenseValidity =
    rawVal === 'TRIAL' || rawVal === 'ANNUAL' || rawVal === 'LIFETIME'
      ? rawVal
      : signedPayload.plan === 'TRIAL'
        ? 'TRIAL'
        : signedPayload.plan === 'PRO_PERPETUAL' || spanDays >= 3650
          ? 'LIFETIME'
          : 'ANNUAL';
  return { licenseEdition, licenseValidity };
}

function readPermanentLicenseFile() {
  try {
    const { licenseFile } = getStoragePaths();
    const record = readJsonSafe(licenseFile);
    if (!record || typeof record !== 'object') return null;

    const liveMachineId = computeHardwareMachineId();
    const nowMs = Date.now();
    if (record.isLicensed && record.licenseKey) {
      const check = verifySignedLicenseInMain(record.licenseKey, liveMachineId, nowMs);
      if (!check.valid && check.reason !== 'EXPIRED' && check.reason !== 'MACHINE_MISMATCH') {
        return null;
      }
      if (check.payload) {
        const signedPayload = check.payload;
        const boundHwid = signedPayload.hwid === 'ANY_HARDWARE_ID' ? liveMachineId : signedPayload.hwid;
        const { licenseEdition, licenseValidity } = resolveEditionAndValidityFromPayload(signedPayload);
        return {
          ...record,
          isLicensed: true,
          licenseKey: String(record.licenseKey).trim(),
          licenseSerial: record.licenseSerial || signedPayload.licenseId,
          machineId: boundHwid,
          registeredOwner: signedPayload.clientName,
          licenseType: signedPayload.plan,
          licenseEdition,
          licenseValidity,
          licenseMode: signedPayload.mode,
          maxSeats: signedPayload.maxSeats,
          expiresAtIso: new Date(signedPayload.expiresAtMs).toISOString(),
          expiryDate: new Date(signedPayload.expiresAtMs).toISOString().split('T')[0],
          trialActivated: true,
          vaultTampered: false,
        };
      }
    }

    if (record.trialActivated || record.trialStartDate) {
      return {
        ...record,
        isLicensed: false,
        machineId: record.machineId || liveMachineId,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writePermanentLicenseFile(license) {
  if (!license || typeof license !== 'object') return false;
  try {
    const { licenseFile } = getStoragePaths();
    const liveMachineId = computeHardwareMachineId();
    const existing = readPermanentLicenseFile();

    if (license.isLicensed && license.licenseKey) {
      const verified = verifySignedLicenseInMain(license.licenseKey, liveMachineId, Date.now());
      if (!verified.valid && verified.reason !== 'EXPIRED') {
        return false;
      }
      const signedPayload = verified.payload;
      const boundHwid = signedPayload
        ? (signedPayload.hwid === 'ANY_HARDWARE_ID' ? liveMachineId : signedPayload.hwid)
        : liveMachineId;
      const { licenseEdition, licenseValidity } = resolveEditionAndValidityFromPayload(signedPayload);
      const payloadToWrite = {
        version: 1,
        ...license,
        isLicensed: true,
        licenseKey: String(license.licenseKey).trim(),
        licenseSerial: license.licenseSerial || signedPayload?.licenseId || '',
        machineId: boundHwid,
        registeredOwner: signedPayload?.clientName || license.registeredOwner || 'CLIENT',
        licenseType: signedPayload?.plan || license.licenseType || 'STANDARD_ANNUAL',
        licenseEdition: signedPayload ? licenseEdition : (license.licenseEdition || 'BUSINESS'),
        licenseValidity: signedPayload ? licenseValidity : (license.licenseValidity || 'ANNUAL'),
        licenseMode: signedPayload?.mode || license.licenseMode || 'SINGLE_USER',
        maxSeats: signedPayload?.maxSeats || license.maxSeats || 1,
        expiresAtIso: signedPayload ? new Date(signedPayload.expiresAtMs).toISOString() : license.expiresAtIso,
        expiryDate: signedPayload ? new Date(signedPayload.expiresAtMs).toISOString().split('T')[0] : license.expiryDate,
        trialActivated: true,
        vaultTampered: false,
        savedAtIso: new Date().toISOString(),
      };
      writeJsonAtomic(licenseFile, payloadToWrite);
      return true;
    }

    // Never downgrade an already commercially licensed hisabveda-license.json back to trial
    if (existing?.isLicensed) {
      return true;
    }

    const trialPayload = {
      version: 1,
      ...license,
      isLicensed: false,
      trialActivated: Boolean(existing?.trialActivated || license.trialActivated),
      trialStartDate: existing?.trialStartDate || license.trialStartDate || new Date().toISOString(),
      registeredOwner: license.registeredOwner || existing?.registeredOwner || '',
      trialMobile: license.trialMobile || existing?.trialMobile || '',
      machineId: liveMachineId,
      savedAtIso: new Date().toISOString(),
    };
    writeJsonAtomic(licenseFile, trialPayload);
    return true;
  } catch (err) {
    console.error('Failed to persist permanent license file:', err);
    return false;
  }
}

function loadOrInitVault() {
  if (cachedVault) return cachedVault;
  const { vaultFile } = getStoragePaths();
  const { vault: existing, tampered } = readEncryptedVaultFile(vaultFile);
  const nowMs = Date.now();
  const liveMachineId = computeHardwareMachineId();
  const permanentLicense = readPermanentLicenseFile();
  const existingBoundId = (existing && (existing.boundMachineId || existing.machineId || existing.license?.machineId))
    ? String(existing.boundMachineId || existing.machineId || existing.license?.machineId).trim().toUpperCase()
    : (permanentLicense?.machineId ? String(permanentLicense.machineId).trim().toUpperCase() : liveMachineId);

  let storedLicense = existing?.license || null;
  let signatureTampered = false;
  if (storedLicense?.isLicensed) {
    const sigCheck = verifySignedLicenseInMain(storedLicense.licenseKey, liveMachineId, nowMs);
    if (!sigCheck.valid && sigCheck.reason !== 'EXPIRED' && sigCheck.reason !== 'MACHINE_MISMATCH') {
      signatureTampered = true;
      storedLicense = null;
    }
  }

  // Self-heal vault license from permanent hisabveda-license.json (survives .exe updates & cache clears)
  if (!storedLicense?.isLicensed && permanentLicense?.isLicensed) {
    storedLicense = permanentLicense;
    signatureTampered = false;
  } else if (storedLicense?.isLicensed && !permanentLicense?.isLicensed) {
    writePermanentLicenseFile(storedLicense);
  }

  const vault = {
    version: 3,
    machineId: liveMachineId,
    boundMachineId: storedLicense?.machineId || existingBoundId,
    trialStartDate:
      (existing && existing.trialStartDate) ||
      permanentLicense?.trialStartDate ||
      storedLicense?.trialStartDate ||
      new Date(nowMs).toISOString(),
    trialActivated: Boolean(
      existing?.trialActivated ||
      permanentLicense?.trialActivated ||
      storedLicense?.isLicensed ||
      storedLicense?.trialActivated ||
      !existing
    ),
    trialBusinessName: String(
      existing?.trialBusinessName ||
      storedLicense?.registeredOwner ||
      permanentLicense?.registeredOwner ||
      ''
    ),
    trialMobile: String(
      existing?.trialMobile ||
      storedLicense?.trialMobile ||
      permanentLicense?.trialMobile ||
      ''
    ),
    maxObservedTimeMs: Math.max(Number(existing?.maxObservedTimeMs || 0), 0),
    lastCheckTimeMs: Number(existing?.lastCheckTimeMs || nowMs),
    clockTamperLocked: Boolean(existing?.clockTamperLocked),
    clockTamperDetectedAt: existing?.clockTamperDetectedAt || null,
    vaultTampered: storedLicense?.isLicensed ? false : Boolean(tampered || existing?.vaultTampered || signatureTampered),
    consumedSerials: Array.isArray(existing?.consumedSerials) ? existing.consumedSerials : [],
    license: storedLicense,
  };

  if (!vault.maxObservedTimeMs) {
    vault.maxObservedTimeMs = nowMs;
  }

  cachedVault = vault;
  try {
    writeJsonAtomic(vaultFile, encryptVaultPayload(vault));
  } catch (err) {
    console.error('Failed to persist initial encrypted vault:', err);
  }
  return cachedVault;
}

function saveVault(vault) {
  vault.machineId = computeHardwareMachineId();
  cachedVault = vault;
  const { vaultFile } = getStoragePaths();
  try {
    writeJsonAtomic(vaultFile, encryptVaultPayload(vault));
  } catch (err) {
    console.error('Failed to persist encrypted vault:', err);
  }
}

function evaluateAndUpdateClock(nowMs = Date.now()) {
  const vault = loadOrInitVault();
  const trialStartMs = vault.trialStartDate ? Date.parse(vault.trialStartDate) : 0;
  const highWaterMs = Math.max(Number(vault.maxObservedTimeMs || 0), Number.isFinite(trialStartMs) ? trialStartMs : 0);

  const rolledBackAgainstHighWater = highWaterMs > 0 && (nowMs + CLOCK_SKEW_TOLERANCE_MS < highWaterMs);
  const rolledBackBeforeTrial = Number.isFinite(trialStartMs) && trialStartMs > 0 && (nowMs + CLOCK_SKEW_TOLERANCE_MS < trialStartMs);

  if (rolledBackAgainstHighWater || rolledBackBeforeTrial) {
    vault.clockTamperLocked = true;
    vault.clockTamperDetectedAt = new Date(nowMs).toISOString();
    vault.lastCheckTimeMs = nowMs;
    saveVault(vault);
    return {
      clockTampered: true,
      maxObservedTimeMs: highWaterMs,
      lastCheckTimeMs: nowMs,
      clockTamperDetectedAt: vault.clockTamperDetectedAt,
    };
  }

  vault.clockTamperLocked = false;
  vault.clockTamperDetectedAt = null;
  vault.maxObservedTimeMs = Math.max(highWaterMs, nowMs);
  vault.lastCheckTimeMs = nowMs;
  saveVault(vault);
  return {
    clockTampered: false,
    maxObservedTimeMs: vault.maxObservedTimeMs,
    lastCheckTimeMs: nowMs,
    clockTamperDetectedAt: null,
  };
}

function listBackups() {
  const { backupsDir } = getStoragePaths();
  if (!fs.existsSync(backupsDir)) return [];
  return fs
    .readdirSync(backupsDir)
    .filter((f) => /^hisabveda-backup-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .reverse();
}

function loadOrRecoverDb() {
  if (cachedDb) return cachedDb;
  const { dbFile, backupsDir } = getStoragePaths();

  let db = readJsonSafe(dbFile);
  if (!db || typeof db !== 'object') {
    const backups = listBackups();
    for (const fileName of backups) {
      const recovered = readJsonSafe(path.join(backupsDir, fileName));
      if (recovered && typeof recovered === 'object' && recovered.workspaces) {
        db = recovered;
        try {
          writeJsonAtomic(dbFile, db);
        } catch {
          // ignore write error during recovery
        }
        break;
      }
    }
  }

  if (!db || typeof db !== 'object') {
    db = {
      version: 1,
      updatedAt: new Date().toISOString(),
      updatedAtMs: Date.now(),
      workspaces: {},
      settings: null,
      snapshots: {},
      license: null,
    };
  }

  db.workspaces = db.workspaces && typeof db.workspaces === 'object' ? db.workspaces : {};
  db.snapshots = db.snapshots && typeof db.snapshots === 'object' ? db.snapshots : {};

  // Cross-heal license state across permanent license file, encrypted vault, and JSON DB
  const vault = loadOrInitVault();
  const permanent = readPermanentLicenseFile();
  if (permanent?.isLicensed) {
    if (!vault.license?.isLicensed) {
      syncLicenseToVault(permanent);
    }
    db.license = loadOrInitVault().license || permanent;
  } else if (vault.license?.isLicensed) {
    db.license = vault.license;
    writePermanentLicenseFile(vault.license);
  } else if (db.license?.isLicensed) {
    if (syncLicenseToVault(db.license)) {
      db.license = loadOrInitVault().license;
    }
  }

  cachedDb = db;
  return cachedDb;
}

function rotateDailyBackup(force = false) {
  const db = loadOrRecoverDb();
  const { backupsDir } = getStoragePaths();
  ensureDir(backupsDir);

  const today = new Date().toISOString().split('T')[0];
  const todayFile = path.join(backupsDir, `hisabveda-backup-${today}.json`);
  const nowMs = Date.now();

  const shouldWrite =
    force ||
    !fs.existsSync(todayFile) ||
    nowMs - lastBackupWrittenAtMs >= BACKUP_DEBOUNCE_MS;

  if (shouldWrite) {
    writeJsonAtomic(todayFile, {
      ...db,
      backupCreatedAt: new Date(nowMs).toISOString(),
    });
    lastBackupWrittenAtMs = nowMs;
  }

  const allBackups = listBackups();
  if (allBackups.length > MAX_DAILY_BACKUPS) {
    for (const obsolete of allBackups.slice(MAX_DAILY_BACKUPS)) {
      try {
        fs.unlinkSync(path.join(backupsDir, obsolete));
      } catch {
        // ignore prune error
      }
    }
  }

  return {
    backupCount: Math.min(allBackups.length, MAX_DAILY_BACKUPS),
    latestBackupFile: todayFile,
  };
}

function saveDb(forceBackup = false) {
  const db = loadOrRecoverDb();
  const { dbFile } = getStoragePaths();
  const nowMs = Date.now();
  db.updatedAt = new Date(nowMs).toISOString();
  db.updatedAtMs = nowMs;
  writeJsonAtomic(dbFile, db);
  return rotateDailyBackup(forceBackup);
}

function syncLicenseToVault(license) {
  if (!license || typeof license !== 'object') return false;
  const vault = loadOrInitVault();
  const liveMachineId = computeHardwareMachineId();

  // Never allow resetting trialStartDate once trialActivated is true; allow setting it on first trial activation
  const existingStartMs = vault.trialStartDate ? Date.parse(vault.trialStartDate) : 0;
  const incomingStartMs = license.trialStartDate ? Date.parse(license.trialStartDate) : 0;
  if (!vault.trialActivated && license.trialActivated && !license.isLicensed) {
    const safeStartMs =
      Number.isFinite(incomingStartMs) && incomingStartMs > 0 && incomingStartMs <= Date.now() + CLOCK_SKEW_TOLERANCE_MS
        ? incomingStartMs
        : Date.now();
    vault.trialStartDate = new Date(safeStartMs).toISOString();
    vault.trialActivated = true;
    vault.trialBusinessName = String(license.registeredOwner || vault.trialBusinessName || '');
    vault.trialMobile = String(license.trialMobile || vault.trialMobile || '');
  } else if (
    Number.isFinite(incomingStartMs) &&
    incomingStartMs > 0 &&
    (!existingStartMs || incomingStartMs < existingStartMs)
  ) {
    vault.trialStartDate = license.trialStartDate;
  }

  // Strictly enforce Ed25519 signature verification in main process before saving any licensed state
  if (license.isLicensed) {
    const verified = verifySignedLicenseInMain(license.licenseKey, liveMachineId, Date.now());
    if (!verified.valid) {
      if (verified.reason === 'INVALID_SIGNATURE' || verified.reason === 'MALFORMED') {
        vault.vaultTampered = true;
        saveVault(vault);
      }
      return false;
    }
    const signedPayload = verified.payload;
    const boundHwid = signedPayload.hwid === 'ANY_HARDWARE_ID' ? liveMachineId : signedPayload.hwid;
    const nonceHash = crypto
      .createHash('sha256')
      .update(`${signedPayload.licenseId}|${signedPayload.nonce || ''}|${signedPayload.hwid}`)
      .digest('hex')
      .toUpperCase();
    const existingConsumed = Array.isArray(vault.consumedSerials) ? vault.consumedSerials : [];
    const alreadyRecorded = existingConsumed.some((c) => c && c.licenseId === signedPayload.licenseId);
    const nextConsumed = alreadyRecorded
      ? existingConsumed
      : [
          ...existingConsumed,
          {
            licenseId: signedPayload.licenseId,
            nonceHash,
            activationCodeHash: String(license.activationCodeHash || ''),
            hwid: boundHwid,
            consumedAtIso: license.activatedAtIso || new Date().toISOString(),
          },
        ];

    const { licenseEdition, licenseValidity } = resolveEditionAndValidityFromPayload(signedPayload);
    vault.boundMachineId = boundHwid;
    vault.vaultTampered = false;
    vault.consumedSerials = nextConsumed;
    vault.license = {
      ...license,
      isLicensed: true,
      machineId: boundHwid,
      registeredOwner: signedPayload.clientName,
      licenseType: signedPayload.plan,
      licenseEdition,
      licenseValidity,
      licenseMode: signedPayload.mode,
      maxSeats: signedPayload.maxSeats,
      expiresAtIso: new Date(signedPayload.expiresAtMs).toISOString(),
      expiryDate: new Date(signedPayload.expiresAtMs).toISOString().split('T')[0],
      trialStartDate: vault.trialStartDate,
    };
    saveVault(vault);
    writePermanentLicenseFile(vault.license);
    return true;
  }

  if (!vault.license?.isLicensed) {
    vault.boundMachineId = liveMachineId;
    if (license.trialActivated) {
      vault.trialActivated = true;
      if (license.registeredOwner) vault.trialBusinessName = String(license.registeredOwner);
      if (license.trialMobile) vault.trialMobile = String(license.trialMobile);
    }
    vault.license = {
      ...license,
      isLicensed: false,
      trialActivated: Boolean(vault.trialActivated || license.trialActivated),
      registeredOwner: license.registeredOwner || vault.trialBusinessName || '',
      trialMobile: license.trialMobile || vault.trialMobile || '',
      machineId: liveMachineId,
      trialStartDate: vault.trialStartDate,
    };
  } else if (vault.license && license.issuedLicenses) {
    vault.license = {
      ...vault.license,
      issuedLicenses: license.issuedLicenses,
    };
  }
  saveVault(vault);
  writePermanentLicenseFile(vault.license);
  return true;
}

function loadAuthoritativeLicenseFromMain() {
  const permanent = readPermanentLicenseFile();
  const vault = loadOrInitVault();
  const db = loadOrRecoverDb();
  const workspaceLic = Object.values(db.workspaces || {})
    .map((w) => w && w.data && w.data.license)
    .find((lic) => lic && lic.isLicensed) || null;

  const candidates = [permanent, vault.license, db.license, workspaceLic].filter(Boolean);
  const liveMachineId = computeHardwareMachineId();
  const nowMs = Date.now();

  let bestValid = null;
  let bestFallback = null;
  for (const cand of candidates) {
    if (!cand || !cand.isLicensed || !cand.licenseKey) continue;
    const check = verifySignedLicenseInMain(cand.licenseKey, liveMachineId, nowMs);
    if (check.valid) {
      bestValid = cand;
      break;
    }
    if ((check.reason === 'EXPIRED' || check.reason === 'MACHINE_MISMATCH') && !bestFallback) {
      bestFallback = cand;
    }
  }

  const chosen = bestValid || bestFallback;
  if (chosen) {
    if (!vault.license?.isLicensed) {
      syncLicenseToVault(chosen);
    }
    if (!permanent?.isLicensed) {
      writePermanentLicenseFile(chosen);
    }
    return loadOrInitVault().license || chosen;
  }

  return permanent || vault.license || db.license || null;
}

function persistLicenseEverywhere(license) {
  if (!license || typeof license !== 'object') return false;
  const accepted = syncLicenseToVault(license);
  if (!accepted) return false;
  const db = loadOrRecoverDb();
  const verifiedVaultLicense = loadOrInitVault().license;
  if (verifiedVaultLicense) {
    writePermanentLicenseFile(verifiedVaultLicense);
  }
  db.license = verifiedVaultLicense;
  // Propagate verified commercial license across every persisted workspace in hisabveda-db.json
  if (verifiedVaultLicense?.isLicensed && db.workspaces && typeof db.workspaces === 'object') {
    for (const key of Object.keys(db.workspaces)) {
      const entry = db.workspaces[key];
      if (entry && entry.data && typeof entry.data === 'object') {
        entry.data = {
          ...entry.data,
          license: verifiedVaultLicense,
        };
        entry.savedAtMs = Date.now();
        entry.savedAt = new Date().toISOString();
      }
    }
  }
  saveDb(true);
  return true;
}

function buildBootstrapPayload() {
  const paths = getStoragePaths();
  const vault = loadOrInitVault();
  const clockState = evaluateAndUpdateClock(Date.now());
  const db = loadOrRecoverDb();
  const backups = listBackups();
  const hardwareSummary = getLiveHardwareSummary();
  const liveMachineId = hardwareSummary.machineId;

  // Recover licensed state from permanent license file, db.license, or workspace copies if vault was not yet updated
  if (!vault.license?.isLicensed) {
    const permanent = readPermanentLicenseFile();
    const candidateLicense =
      (permanent?.isLicensed ? permanent : null) ||
      (db.license?.isLicensed ? db.license : null) ||
      Object.values(db.workspaces || {})
        .map((w) => w && w.data && w.data.license)
        .find((lic) => lic && lic.isLicensed) ||
      null;
    if (candidateLicense) {
      syncLicenseToVault(candidateLicense);
    }
  }

  const boundId = String(vault.license?.machineId || vault.boundMachineId || liveMachineId).trim().toUpperCase();
  const machineMismatch = Boolean(
    vault.license?.isLicensed &&
    boundId &&
    boundId !== 'ANY_HARDWARE_ID' &&
    boundId !== liveMachineId
  );

  let sanitizedVaultLicense = vault.license;
  if (sanitizedVaultLicense?.isLicensed) {
    const recheck = verifySignedLicenseInMain(
      sanitizedVaultLicense.licenseKey,
      liveMachineId,
      Math.max(Date.now(), clockState.maxObservedTimeMs || 0)
    );
    if (!recheck.valid && recheck.reason !== 'EXPIRED' && recheck.reason !== 'MACHINE_MISMATCH') {
      sanitizedVaultLicense = null;
      vault.vaultTampered = true;
    } else {
      db.license = sanitizedVaultLicense;
    }
  }

  return {
    machineId: liveMachineId,
    hardwareSummary,
    dataDir: paths.dataDir,
    backupsDir: paths.backupsDir,
    backupCount: backups.length,
    latestBackupDate: backups[0] ? backups[0].replace('hisabveda-backup-', '').replace('.json', '') : null,
    clockState,
    vault: {
      machineId: liveMachineId,
      boundMachineId: boundId,
      trialStartDate: vault.trialStartDate,
      trialActivated: Boolean(vault.trialActivated),
      trialBusinessName: vault.trialBusinessName || '',
      trialMobile: vault.trialMobile || '',
      maxObservedTimeMs: vault.maxObservedTimeMs,
      clockTamperLocked: vault.clockTamperLocked,
      vaultTampered: Boolean(vault.vaultTampered),
      machineMismatch,
      consumedSerials: Array.isArray(vault.consumedSerials) ? vault.consumedSerials : [],
      license: sanitizedVaultLicense,
    },
    db,
  };
}

function registerIpcHandlers() {
  ipcMain.on('hv:bootstrap-sync', (event) => {
    try {
      event.returnValue = buildBootstrapPayload();
    } catch (err) {
      console.error('hv:bootstrap-sync failed:', err);
      event.returnValue = null;
    }
  });

  ipcMain.on('hv:get-machine-id', (event) => {
    try {
      event.returnValue = computeHardwareMachineId();
    } catch {
      const emergencySeed = `${os.hostname()}|${os.platform()}|${os.arch()}|${os.cpus()?.length || 1}`;
      event.returnValue = `HV-HWID-${crypto.createHash('sha256').update(emergencySeed).digest('hex').toUpperCase()}`;
    }
  });

  ipcMain.on('hv:get-hardware-summary', (event) => {
    try {
      event.returnValue = getLiveHardwareSummary();
    } catch {
      event.returnValue = null;
    }
  });

  ipcMain.on('hv:clock-check', (event, clientNowMs) => {
    try {
      const targetNow = typeof clientNowMs === 'number' && Number.isFinite(clientNowMs) ? clientNowMs : Date.now();
      event.returnValue = evaluateAndUpdateClock(targetNow);
    } catch {
      event.returnValue = { clockTampered: false, maxObservedTimeMs: Date.now(), lastCheckTimeMs: Date.now() };
    }
  });

  ipcMain.on('hv:flush-sync', (event, payload) => {
    try {
      const db = loadOrRecoverDb();
      const vault = loadOrInitVault();
      if (payload && typeof payload === 'object') {
        if (payload.storageKey && payload.data) {
          if (payload.data.license?.isLicensed) {
            syncLicenseToVault(payload.data.license);
          } else if (payload.data.license && !vault.license?.isLicensed) {
            syncLicenseToVault(payload.data.license);
          }
          const latestVault = loadOrInitVault();
          const authoritativeLicense = latestVault.license?.isLicensed
            ? latestVault.license
            : (db.license?.isLicensed ? db.license : latestVault.license);
          if (authoritativeLicense?.isLicensed) {
            db.license = authoritativeLicense;
          }
          db.workspaces[payload.storageKey] = {
            data: {
              ...payload.data,
              ...(authoritativeLicense ? { license: authoritativeLicense } : {}),
            },
            savedAtMs: Date.now(),
            savedAt: new Date().toISOString(),
          };
        }
        if (payload.settings) {
          db.settings = {
            data: payload.settings,
            savedAtMs: Date.now(),
            savedAt: new Date().toISOString(),
          };
        }
      }
      saveDb(false);
      event.returnValue = true;
    } catch (err) {
      console.error('hv:flush-sync failed:', err);
      event.returnValue = false;
    }
  });

  ipcMain.handle('hv:save-workspace', async (_event, storageKey, data) => {
    if (!storageKey || !data) return false;
    const db = loadOrRecoverDb();
    const vault = loadOrInitVault();
    const nowMs = Date.now();
    if (data.license?.isLicensed) {
      syncLicenseToVault(data.license);
    } else if (data.license && !vault.license?.isLicensed) {
      syncLicenseToVault(data.license);
    }
    const latestVault = loadOrInitVault();
    const authoritativeLicense = latestVault.license?.isLicensed
      ? latestVault.license
      : (db.license?.isLicensed ? db.license : latestVault.license);
    if (authoritativeLicense?.isLicensed) {
      db.license = authoritativeLicense;
    }
    db.workspaces[storageKey] = {
      data: {
        ...data,
        ...(authoritativeLicense ? { license: authoritativeLicense } : {}),
      },
      savedAtMs: nowMs,
      savedAt: new Date(nowMs).toISOString(),
    };
    evaluateAndUpdateClock(nowMs);
    saveDb(false);
    return true;
  });

  ipcMain.handle('hv:save-settings', async (_event, config) => {
    if (!config) return false;
    const db = loadOrRecoverDb();
    const nowMs = Date.now();
    db.settings = {
      data: config,
      savedAtMs: nowMs,
      savedAt: new Date(nowMs).toISOString(),
    };
    saveDb(false);
    return true;
  });

  ipcMain.handle('hv:save-snapshot', async (_event, snapshotKey, snapshot) => {
    if (!snapshotKey) return false;
    const db = loadOrRecoverDb();
    if (snapshot === null) {
      delete db.snapshots[snapshotKey];
    } else {
      db.snapshots[snapshotKey] = snapshot;
    }
    saveDb(false);
    return true;
  });

  ipcMain.handle('hv:save-license', async (_event, license) => {
    return persistLicenseEverywhere(license);
  });

  ipcMain.handle('save-license', async (_event, license) => {
    return persistLicenseEverywhere(license);
  });

  ipcMain.handle('hv:load-license', async () => {
    return loadAuthoritativeLicenseFromMain();
  });

  ipcMain.handle('load-license', async () => {
    return loadAuthoritativeLicenseFromMain();
  });

  ipcMain.on('hv:load-license-sync', (event) => {
    try {
      event.returnValue = loadAuthoritativeLicenseFromMain();
    } catch {
      event.returnValue = null;
    }
  });

  ipcMain.handle('hv:create-backup-now', async () => {
    return saveDb(true);
  });

  ipcMain.handle('hv:get-storage-info', async () => {
    const paths = getStoragePaths();
    const backups = listBackups();
    return {
      dataDir: paths.dataDir,
      dbFile: paths.dbFile,
      backupsDir: paths.backupsDir,
      backupCount: backups.length,
      backups,
    };
  });

  ipcMain.on('hv:get-app-version', (event) => {
    try {
      event.returnValue = app.getVersion();
    } catch {
      event.returnValue = '2.5.0';
    }
  });

  ipcMain.handle('hv:get-latest-release', async () => {
    return fetchLatestGithubReleaseExe();
  });

  ipcMain.handle('hv:check-for-updates', async () => {
    const currentVersion = app.getVersion();
    const latest = await fetchLatestGithubReleaseExe();
    if (app.isPackaged) {
      try {
        await autoUpdater.checkForUpdates();
      } catch {
        // Fallback to GitHub Releases metadata below if latest.yml is not present
      }
    }
    if (latest && latest.version) {
      const updateAvailable = isStrictlyNewerReleaseAsset(latest, currentVersion);
      const attemptedVer = updateAvailable ? hasUpdateAlreadyBeenAttempted(latest.version, currentVersion) : null;
      const updateFailed = Boolean(attemptedVer);
      const resolvedUrl = latest.downloadUrl || latest.releasePageUrl || GITHUB_RELEASES_FALLBACK_URL;
      const failureMsg = updateFailed
        ? `Previous update to v${attemptedVer} did not advance installed version (still v${currentVersion}). Use "Retry" or download manually.`
        : null;
      if (updateAvailable && mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
        const availablePayload = {
          version: latest.version,
          releaseNotes: latest.releaseNotes,
          downloadUrl: latest.downloadUrl,
          assetName: latest.assetName,
          fallbackUrl: resolvedUrl,
          updateFailed,
          lastAttemptedUpdateVersion: attemptedVer,
          ...(failureMsg ? { message: failureMsg } : {}),
        };
        mainWindow.webContents.send('update:available', availablePayload);
        mainWindow.webContents.send('hv:update-available', availablePayload);
      }
      return {
        updateAvailable,
        updateFailed,
        lastAttemptedUpdateVersion: attemptedVer,
        currentVersion,
        version: latest.version,
        downloadUrl: latest.downloadUrl,
        assetName: latest.assetName,
        releaseNotes: latest.releaseNotes,
        fallbackUrl: resolvedUrl,
        ...(failureMsg ? { message: failureMsg } : {}),
      };
    }

    return {
      updateAvailable: false,
      currentVersion,
      fallbackUrl: GITHUB_RELEASES_FALLBACK_URL,
      message: 'HisabVeda Secure Cloud sync active.',
      error: null,
    };
  });

  const handleConfirmDownload = async (_event, explicitDownloadUrl) => {
    if (!app.isPackaged) {
      return {
        started: false,
        error: 'Download is only available in packaged desktop builds.',
      };
    }
    if (isBinaryDownloadActive) {
      return {
        started: true,
        downloadUrl: latestResolvedReleaseInfo?.downloadUrl || explicitDownloadUrl || '',
      };
    }

    try {
      if (!hasAutoUpdaterUpdateAvailable) {
        try {
          await autoUpdater.checkForUpdates();
        } catch {
          // Proceed to fallback installer download if latest.yml is absent
        }
      }
      if (hasAutoUpdaterUpdateAvailable) {
        isBinaryDownloadActive = true;
        lastObservedPercent = 0;
        lastObservedTransferred = 0;
        currentDownloadCancellationToken = new CancellationToken();
        resetDownloadStallWatchdog(
          'Installer download timed out while connecting (45s). Active workspace preserved — please retry or download the setup manually.'
        );
        void autoUpdater
          .downloadUpdate(currentDownloadCancellationToken)
          .catch((err) => {
            clearDownloadStallWatchdog();
            isBinaryDownloadActive = false;
            currentDownloadCancellationToken = null;
            if (!/cancel/i.test(String(err?.message || ''))) {
              if (latestResolvedReleaseInfo?.downloadUrl) {
                void startStallGuardedBinaryDownload(latestResolvedReleaseInfo.downloadUrl);
              } else if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
                const errPayload = {
                  message: sanitizeDesktopUpdateError(err, 'Update download failed. Please retry.'),
                };
                mainWindow.webContents.send('hv:update-error', errPayload);
                mainWindow.webContents.send('update:error', errPayload);
              }
            }
          });
        return {
          started: true,
          via: 'autoUpdater',
          downloadUrl: latestResolvedReleaseInfo?.downloadUrl || '',
        };
      }
    } catch {
      // Fall back to explicit binary download if autoUpdater cannot resolve release
    }

    return startStallGuardedBinaryDownload(explicitDownloadUrl || latestResolvedReleaseInfo?.downloadUrl);
  };

  ipcMain.handle('update:confirm-download', handleConfirmDownload);
  ipcMain.handle('hv:download-update', handleConfirmDownload);

  ipcMain.handle('hv:cancel-update-download', async () => {
    cancelActiveBinaryDownload();
    return { cancelled: true };
  });

  ipcMain.handle('hv:instant-web-reload', async () => {
    return performInstantWebReload();
  });

  ipcMain.handle('hv:get-hosting-source-info', async () => {
    return {
      mode: activeWindowLoadMode,
      activeUrl: activeLoadedUrl,
      liveUrlCandidates: getLiveWebCandidates(),
    };
  });

  const handleInstallAndRestart = () => {
    const isExplicitUserInstall = true;
    if (!isExplicitUserInstall) return;

    if (downloadedInstallerPath && fs.existsSync(downloadedInstallerPath)) {
      const installerToRun = downloadedInstallerPath;
      const attemptedVer =
        latestResolvedReleaseInfo?.version ||
        extractSemverFromText(installerToRun);
      recordAttemptedUpdateVersion(attemptedVer, installerToRun);
      setImmediate(() => {
        shell
          .openPath(installerToRun)
          .then((openErr) => {
            if (!openErr) {
              setTimeout(() => app.quit(), 300);
            }
          })
          .catch(() => {});
      });
      return;
    }
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
  };

  ipcMain.on('update:install-now', handleInstallAndRestart);
  ipcMain.handle('update:install-and-restart', handleInstallAndRestart);
  ipcMain.handle('hv:install-update', handleInstallAndRestart);

  const openOfficialReleasePage = async () => {
    try {
      await shell.openExternal(OFFICIAL_LATEST_RELEASE_PAGE_URL);
      return true;
    } catch {
      return false;
    }
  };

  ipcMain.handle('update:open-release-page', openOfficialReleasePage);
  ipcMain.handle('update:download-in-browser', openOfficialReleasePage);
  ipcMain.handle('update:open-browser-download', openOfficialReleasePage);
  ipcMain.handle('hv:open-release-page', openOfficialReleasePage);

  ipcMain.handle('hv:open-external', async (_event, url) => {
    try {
      const rawUrl = String(url || '').trim();
      if (!rawUrl) {
        return openOfficialReleasePage();
      }
      const parsed = new URL(rawUrl);
      const isGithubReleasePageOrAsset =
        parsed.hostname.toLowerCase() === 'github.com' &&
        /^\/shailendrabanwar-bot\/hisabveda-erp(?:-releases)?\/releases\//i.test(parsed.pathname);
      if (isGithubReleasePageOrAsset) {
        await shell.openExternal(OFFICIAL_LATEST_RELEASE_PAGE_URL);
        return true;
      }
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
        await shell.openExternal(parsed.toString());
        return true;
      }
      return false;
    } catch {
      return false;
    }
  });
}

function createWindow() {
  const iconPath = getAppIconPath();
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    title: 'HisabVeda ERP - Enterprise Accounting Software',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      devTools: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      preload: path.join(__dirname, 'preload.js'),
    },
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.maximize();

  const allowedOrigin = process.env.ELECTRON_START_URL
    ? (() => {
        try {
          return new URL(process.env.ELECTRON_START_URL).origin;
        } catch {
          return null;
        }
      })()
    : null;

  const applyWindowZoom = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.setZoomFactor(0.9);
    }
  };

  mainWindow.webContents.on('dom-ready', applyWindowZoom);
  mainWindow.webContents.on('did-finish-load', () => {
    applyWindowZoom();
    if (mainWindow && !mainWindow.isDestroyed()) {
      const loadedUrl = String(mainWindow.webContents.getURL() || '');
      if (loadedUrl && !loadedUrl.startsWith('data:') && loadedUrl !== 'about:blank') {
        hasCompletedInitialLoad = true;
      }
    }
  });

  const allowedLiveOrigins = getAllowedLiveOrigins();

  mainWindow.webContents.on('did-fail-load', async (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    console.error('Renderer failed to load:', errorCode, errorDescription, validatedURL, { isMainFrame });
    if (errorCode === -3) return; // Ignore intentional ERR_ABORTED navigations
    if (isMainFrame !== true) return; // Never replace app UI or reload on sub-resource / iframe load errors
    const failedUrl = String(validatedURL || '');
    if (/\/assets\/|\.(m?js|css|json|png|jpe?g|svg|ico|woff2?|wasm|map)(?:$|\?)/i.test(failedUrl)) {
      return; // Never trigger reload or recovery on lazy JS chunk or sub-resource fetch failures
    }
    if (hasCompletedInitialLoad) {
      const currentUrl =
        mainWindow && !mainWindow.isDestroyed() ? String(mainWindow.webContents.getURL() || '') : '';
      if (currentUrl && !currentUrl.startsWith('data:') && currentUrl !== 'about:blank') {
        return; // Keep active desktop workspace intact once initial load succeeded
      }
    }
    if (isTryingLocalRecovery) return;

    const isRemoteHttp = /^https?:\/\//i.test(failedUrl);
    if (isRemoteHttp && !hasFallenBackToLocal) {
      hasFallenBackToLocal = true;
      const loadedLocal = await loadLocalBundle({ allowRemoteFallback: false });
      if (loadedLocal) return;
    }

    if (!isRemoteHttp && !hasRetriedLocalOrLiveFallback) {
      hasRetriedLocalOrLiveFallback = true;
      const recovered = await loadLocalBundle({ allowRemoteFallback: true });
      if (recovered) return;
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
      const safeErr = String(errorDescription || 'Load failed').replace(/[<>&"]/g, '');
      const fallbackHtml = `<!doctype html><html><body style="margin:0;background:#0f172a;color:#e2e8f0;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;"><div style="max-width:460px;padding:28px;border:1px solid #334155;border-radius:16px;background:#1e293b;text-align:center;"><h2 style="margin:0 0 10px;color:#fff;">HisabVeda ERP Startup Recovery</h2><p style="font-size:13px;color:#94a3b8;margin:0 0 16px;">Unable to load desktop interface (${errorCode}: ${safeErr}).</p><div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;"><button onclick="if(window.hisabvedaDesktop&&window.hisabvedaDesktop.instantWebReload){window.hisabvedaDesktop.instantWebReload();}else{location.href='app://hisabveda/index.html#/';}" style="background:#4f46e5;color:#fff;border:none;padding:10px 18px;border-radius:10px;font-weight:700;cursor:pointer;">Reload App</button><button onclick="location.href='https://hisabveda.com'" style="background:#059669;color:#fff;border:none;padding:10px 18px;border-radius:10px;font-weight:700;cursor:pointer;">Open Live Web App</button></div></div></body></html>`;
      mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fallbackHtml)}`).catch(() => {});
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('Renderer process crashed:', details?.reason);
    if (mainWindow && !mainWindow.isDestroyed()) {
      const reason = String(details?.reason || 'unknown').replace(/[<>&"]/g, '');
      const fallbackHtml = `<!doctype html><html><body style="margin:0;background:#0f172a;color:#e2e8f0;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;"><div style="max-width:460px;padding:28px;border:1px solid #334155;border-radius:16px;background:#1e293b;text-align:center;"><h2 style="margin:0 0 10px;color:#fff;">HisabVeda ERP Recovery</h2><p style="font-size:13px;color:#94a3b8;margin:0 0 16px;">Display process stopped (${reason}). Click below to restart.</p><button onclick="location.href='app://hisabveda/index.html#/'" style="background:#4f46e5;color:#fff;border:none;padding:10px 18px;border-radius:10px;font-weight:700;cursor:pointer;">Restart Workspace</button></div></body></html>`;
      mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fallbackHtml)}`).catch(() => {});
    }
  });

  loadLiveWebOrFallback(false).catch(() => {
    loadLocalBundle({ allowRemoteFallback: true });
  });

  // Runtime DevTools, Inspect-Element, Navigation Lockdown & Zoom Shortcuts
  if (app.isPackaged) {
    mainWindow.webContents.on('devtools-opened', () => {
      mainWindow?.webContents.closeDevTools();
    });
  }

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '').toUpperCase();
    const code = String(input.code || '');
    if (app.isPackaged) {
      const isDevToolsShortcut =
        key === 'F12' ||
        ((input.control || input.meta) && (key === 'U' || key === 'I' || key === 'J' || key === 'C' || key === 'R')) ||
        ((input.control || input.meta) && input.shift && (key === 'I' || key === 'J' || key === 'C')) ||
        (process.platform === 'darwin' && input.meta && input.alt && (key === 'I' || key === 'J' || key === 'C'));
      if (isDevToolsShortcut) {
        event.preventDefault();
        return;
      }
    }

    if ((input.control || input.meta) && !input.alt && mainWindow && !mainWindow.isDestroyed()) {
      if (input.key === '+' || input.key === '=' || code === 'Equal' || code === 'NumpadAdd') {
        event.preventDefault();
        const nextZoom = Math.min(2.0, Number((mainWindow.webContents.getZoomFactor() + 0.1).toFixed(2)));
        mainWindow.webContents.setZoomFactor(nextZoom);
      } else if (input.key === '-' || input.key === '_' || code === 'Minus' || code === 'NumpadSubtract') {
        event.preventDefault();
        const nextZoom = Math.max(0.5, Number((mainWindow.webContents.getZoomFactor() - 0.1).toFixed(2)));
        mainWindow.webContents.setZoomFactor(nextZoom);
      } else if (input.key === '0' || code === 'Digit0' || code === 'Numpad0') {
        event.preventDefault();
        mainWindow.webContents.setZoomFactor(0.9);
      }
    }
  });

  mainWindow.webContents.on('context-menu', (event) => {
    if (app.isPackaged) {
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
    try {
      const parsed = new URL(navigationUrl);
      if (parsed.protocol === 'app:' || parsed.protocol === 'file:' || parsed.protocol === 'data:') return;
      if (allowedOrigin && parsed.origin === allowedOrigin) return;
      if (allowedLiveOrigins.has(parsed.origin)) return;
      event.preventDefault();
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
        shell.openExternal(parsed.toString()).catch(() => {});
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    try {
      const parsed = new URL(String(details?.url || ''));
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
        shell.openExternal(parsed.toString()).catch(() => {});
      }
    } catch {
      // ignore invalid external URL
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function getMimeTypeForExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html': return 'text/html; charset=utf-8';
    case '.js':
    case '.mjs': return 'application/javascript; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.json':
    case '.webmanifest': return 'application/json; charset=utf-8';
    case '.svg': return 'image/svg+xml';
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.ico': return 'image/x-icon';
    case '.woff2': return 'font/woff2';
    case '.woff': return 'font/woff';
    case '.ttf': return 'font/ttf';
    default: return 'application/octet-stream';
  }
}

function registerDistProtocol() {
  protocol.handle('app', async (request) => {
    try {
      const distDir = resolveLocalDistDir();
      const reqUrl = new URL(request.url);
      let relPath = decodeURIComponent(reqUrl.pathname || '/');
      relPath = relPath.replace(/^\/+/, '');
      if (!relPath || relPath === '' || relPath === '/') {
        relPath = 'index.html';
      }

      let targetFile = path.resolve(distDir, relPath);
      const relFromDist = path.relative(distDir, targetFile);
      if (relFromDist.startsWith('..') || path.isAbsolute(relFromDist)) {
        return new Response('Forbidden', { status: 403 });
      }

      if (!fs.existsSync(targetFile)) {
        targetFile = path.join(distDir, 'index.html');
      }

      if (fs.existsSync(targetFile) && fs.statSync(targetFile).isDirectory()) {
        targetFile = path.join(targetFile, 'index.html');
      }

      if (!fs.existsSync(targetFile)) {
        return new Response('Not Found', { status: 404 });
      }

      const data = await fs.promises.readFile(targetFile);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': getMimeTypeForExt(targetFile),
          'Cache-Control': 'no-cache',
        },
      });
    } catch (err) {
      console.error('app:// protocol error:', err);
      return new Response('Internal Desktop Asset Error', { status: 500 });
    }
  });
}

async function runDesktopUpdateCheck() {
  if (!app.isPackaged || isBinaryDownloadActive) return;

  // Check silently (autoDownload = false) — notify renderer ONLY, never download automatically
  let emittedFromAutoUpdater = false;
  try {
    const res = await autoUpdater.checkForUpdates();
    if (res && res.updateInfo && compareSemverSimple(res.updateInfo.version, app.getVersion()) > 0) {
      emittedFromAutoUpdater = true;
    }
  } catch {
    emittedFromAutoUpdater = false;
  }

  try {
    const latest = await fetchLatestGithubReleaseExe();
    const currentVersion = app.getVersion();
    if (
      !emittedFromAutoUpdater &&
      latest &&
      isStrictlyNewerReleaseAsset(latest, currentVersion) &&
      mainWindow &&
      !mainWindow.isDestroyed() &&
      mainWindow.webContents
    ) {
      const attemptedVer = hasUpdateAlreadyBeenAttempted(latest.version, currentVersion);
      const fallbackUrl = latest.downloadUrl || latest.releasePageUrl || GITHUB_RELEASES_FALLBACK_URL;
      if (attemptedVer) {
        mainWindow.webContents.send('update:available', {
          version: latest.version,
          releaseNotes: latest.releaseNotes,
          downloadUrl: latest.downloadUrl,
          assetName: latest.assetName,
          fallbackUrl,
          updateFailed: true,
          lastAttemptedUpdateVersion: attemptedVer,
          message: `Update to v${attemptedVer} was previously attempted, but the app is still running v${currentVersion}.`,
        });
        return;
      }
      mainWindow.webContents.send('update:available', {
        version: latest.version,
        releaseNotes: latest.releaseNotes,
        downloadUrl: latest.downloadUrl,
        assetName: latest.assetName,
        fallbackUrl,
      });
    }
  } catch {
    // non-fatal check error
  }
}

app.whenReady().then(() => {
  registerDistProtocol();
  registerNativeDownloadManager();
  loadOrInitVault();
  evaluateAndUpdateClock(Date.now());
  loadOrRecoverDb();
  registerIpcHandlers();
  createWindow();

  if (app.isPackaged) {
    setTimeout(() => {
      void runDesktopUpdateCheck();
    }, 10000);

    setInterval(() => {
      void runDesktopUpdateCheck();
    }, 30 * 60 * 1000);
  }
});

app.on('before-quit', () => {
  try {
    saveDb(false);
  } catch {
    // ignore quit save error
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});
