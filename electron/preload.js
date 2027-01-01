const { contextBridge, ipcRenderer } = require('electron');

const TRUSTED_EXACT_ORIGINS = new Set([
  'https://hisabveda.com',
  'https://www.hisabveda.com',
  'app://hisabveda',
]);

function isTrustedOrigin() {
  try {
    const origin = String(
      (typeof window !== 'undefined' && window.location && window.location.origin) || ''
    )
      .trim()
      .toLowerCase();
    if (!origin || origin === 'null') {
      return false;
    }
    if (TRUSTED_EXACT_ORIGINS.has(origin)) {
      return true;
    }
    return /^http:\/\/localhost(?::\d+)?$/.test(origin);
  } catch {
    return false;
  }
}

function assertTrustedOrigin(channel) {
  if (!isTrustedOrigin()) {
    throw new Error(`Blocked untrusted IPC access (${channel}) from disallowed origin.`);
  }
}

function safeInvoke(channel, ...args) {
  assertTrustedOrigin(channel);
  return ipcRenderer.invoke(channel, ...args);
}

function safeSendSync(channel, ...args) {
  assertTrustedOrigin(channel);
  return ipcRenderer.sendSync(channel, ...args);
}

function safeOn(channel, listener) {
  assertTrustedOrigin(channel);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

let cachedBootstrap = null;

function invalidateBootstrapCache() {
  cachedBootstrap = null;
}

function readBootstrapState(forceRefresh = false) {
  assertTrustedOrigin('hv:bootstrap-sync');
  if (!cachedBootstrap || forceRefresh) {
    cachedBootstrap = safeSendSync('hv:bootstrap-sync');
  }
  return cachedBootstrap;
}

if (isTrustedOrigin()) {
  const desktopBridge = {
    isDesktopApp: true,
    platform: process.platform,
    onNavigate: (callback) => safeOn('nav', (_event, tab) => callback(tab)),
    getBootstrapState: (forceRefresh = false) => readBootstrapState(Boolean(forceRefresh)),
    getMachineId: () => safeSendSync('hv:get-machine-id'),
    getHardwareSummary: () => safeSendSync('hv:get-hardware-summary'),
    checkClockSync: (nowMs) => safeSendSync('hv:clock-check', nowMs),
    saveWorkspace: (storageKey, data) => {
      invalidateBootstrapCache();
      return safeInvoke('hv:save-workspace', storageKey, data);
    },
    saveSettings: (config) => {
      invalidateBootstrapCache();
      return safeInvoke('hv:save-settings', config);
    },
    saveSnapshot: (snapshotKey, snapshot) => {
      invalidateBootstrapCache();
      return safeInvoke('hv:save-snapshot', snapshotKey, snapshot);
    },
    saveLicenseState: (license) => {
      invalidateBootstrapCache();
      return safeInvoke('hv:save-license', license);
    },
    saveLicense: (license) => {
      invalidateBootstrapCache();
      return safeInvoke('save-license', license);
    },
    loadLicense: () => safeInvoke('load-license'),
    loadLicenseSync: () => safeSendSync('hv:load-license-sync'),
    createBackupNow: () => safeInvoke('hv:create-backup-now'),
    getStorageInfo: () => safeInvoke('hv:get-storage-info'),
    openExternalUrl: (url) => safeInvoke('hv:open-external', url),
    flushSync: (payload) => {
      invalidateBootstrapCache();
      return safeSendSync('hv:flush-sync', payload);
    },
    getAppVersion: () => safeSendSync('hv:get-app-version'),
    checkForUpdates: () => safeInvoke('hv:check-for-updates'),
    getLatestReleaseInfo: () => safeInvoke('hv:get-latest-release'),
    downloadUpdate: (downloadUrl) => safeInvoke('update:confirm-download', downloadUrl),
    confirmDownloadUpdate: (downloadUrl) => safeInvoke('update:confirm-download', downloadUrl),
    cancelUpdateDownload: () => safeInvoke('hv:cancel-update-download'),
    instantWebReload: () => safeInvoke('hv:instant-web-reload'),
    getHostingSourceInfo: () => safeInvoke('hv:get-hosting-source-info'),
    installUpdate: () => safeInvoke('update:install-and-restart'),
    installAndRestartUpdate: () => safeInvoke('update:install-and-restart'),
    onUpdateAvailable: (callback) => safeOn('hv:update-available', (_e, info) => callback(info)),
    onSafeUpdateAvailable: (callback) => safeOn('update:available', (_e, info) => callback(info)),
    onUpdateProgress: (callback) => safeOn('hv:update-progress', (_e, prog) => callback(prog)),
    onSafeUpdateProgress: (callback) => safeOn('update:progress', (_e, prog) => callback(prog)),
    onUpdateDownloaded: (callback) => safeOn('hv:update-downloaded', (_e, info) => callback(info)),
    onSafeUpdateDownloaded: (callback) => safeOn('update:downloaded', (_e, info) => callback(info)),
    onUpdateNotAvailable: (callback) => safeOn('hv:update-not-available', (_e, info) => callback(info)),
    onUpdateError: (callback) => safeOn('hv:update-error', (_e, err) => callback(err)),
    onSafeUpdateError: (callback) => safeOn('update:error', (_e, err) => callback(err)),
  };

  contextBridge.exposeInMainWorld('hisabvedaDesktop', Object.freeze(desktopBridge));

  // Preserve backward-compatible read-only bridge namespace
  contextBridge.exposeInMainWorld('snaNativeAPI', Object.freeze({
    onNavigate: desktopBridge.onNavigate,
    platform: process.platform,
    isDesktopApp: true,
  }));
}
