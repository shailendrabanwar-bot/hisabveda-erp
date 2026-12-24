const { contextBridge, ipcRenderer } = require('electron');

let cachedBootstrap = null;

function invalidateBootstrapCache() {
  cachedBootstrap = null;
}

function readBootstrapState(forceRefresh = false) {
  if (!cachedBootstrap || forceRefresh) {
    cachedBootstrap = ipcRenderer.sendSync('hv:bootstrap-sync');
  }
  return cachedBootstrap;
}

const desktopBridge = {
  isDesktopApp: true,
  platform: process.platform,
  onNavigate: (callback) => ipcRenderer.on('nav', (_event, tab) => callback(tab)),
  getBootstrapState: (forceRefresh = false) => readBootstrapState(Boolean(forceRefresh)),
  getMachineId: () => ipcRenderer.sendSync('hv:get-machine-id'),
  getHardwareSummary: () => ipcRenderer.sendSync('hv:get-hardware-summary'),
  checkClockSync: (nowMs) => ipcRenderer.sendSync('hv:clock-check', nowMs),
  saveWorkspace: (storageKey, data) => {
    invalidateBootstrapCache();
    return ipcRenderer.invoke('hv:save-workspace', storageKey, data);
  },
  saveSettings: (config) => {
    invalidateBootstrapCache();
    return ipcRenderer.invoke('hv:save-settings', config);
  },
  saveSnapshot: (snapshotKey, snapshot) => {
    invalidateBootstrapCache();
    return ipcRenderer.invoke('hv:save-snapshot', snapshotKey, snapshot);
  },
  saveLicenseState: (license) => {
    invalidateBootstrapCache();
    return ipcRenderer.invoke('hv:save-license', license);
  },
  saveLicense: (license) => {
    invalidateBootstrapCache();
    return ipcRenderer.invoke('save-license', license);
  },
  loadLicense: () => ipcRenderer.invoke('load-license'),
  loadLicenseSync: () => ipcRenderer.sendSync('hv:load-license-sync'),
  createBackupNow: () => ipcRenderer.invoke('hv:create-backup-now'),
  getStorageInfo: () => ipcRenderer.invoke('hv:get-storage-info'),
  openExternalUrl: (url) => ipcRenderer.invoke('hv:open-external', url),
  flushSync: (payload) => {
    invalidateBootstrapCache();
    return ipcRenderer.sendSync('hv:flush-sync', payload);
  },
  getAppVersion: () => ipcRenderer.sendSync('hv:get-app-version'),
  checkForUpdates: () => ipcRenderer.invoke('hv:check-for-updates'),
  getLatestReleaseInfo: () => ipcRenderer.invoke('hv:get-latest-release'),
  downloadUpdate: (downloadUrl) => ipcRenderer.invoke('update:confirm-download', downloadUrl),
  confirmDownloadUpdate: (downloadUrl) => ipcRenderer.invoke('update:confirm-download', downloadUrl),
  cancelUpdateDownload: () => ipcRenderer.invoke('hv:cancel-update-download'),
  instantWebReload: () => ipcRenderer.invoke('hv:instant-web-reload'),
  getHostingSourceInfo: () => ipcRenderer.invoke('hv:get-hosting-source-info'),
  installUpdate: () => ipcRenderer.invoke('update:install-and-restart'),
  installAndRestartUpdate: () => ipcRenderer.invoke('update:install-and-restart'),
  onUpdateAvailable: (callback) => {
    const listener = (_e, info) => callback(info);
    ipcRenderer.on('hv:update-available', listener);
    return () => ipcRenderer.removeListener('hv:update-available', listener);
  },
  onSafeUpdateAvailable: (callback) => {
    const listener = (_e, info) => callback(info);
    ipcRenderer.on('update:available', listener);
    return () => ipcRenderer.removeListener('update:available', listener);
  },
  onUpdateProgress: (callback) => {
    const listener = (_e, prog) => callback(prog);
    ipcRenderer.on('hv:update-progress', listener);
    return () => ipcRenderer.removeListener('hv:update-progress', listener);
  },
  onSafeUpdateProgress: (callback) => {
    const listener = (_e, prog) => callback(prog);
    ipcRenderer.on('update:progress', listener);
    return () => ipcRenderer.removeListener('update:progress', listener);
  },
  onUpdateDownloaded: (callback) => {
    const listener = (_e, info) => callback(info);
    ipcRenderer.on('hv:update-downloaded', listener);
    return () => ipcRenderer.removeListener('hv:update-downloaded', listener);
  },
  onSafeUpdateDownloaded: (callback) => {
    const listener = (_e, info) => callback(info);
    ipcRenderer.on('update:downloaded', listener);
    return () => ipcRenderer.removeListener('update:downloaded', listener);
  },
  onUpdateNotAvailable: (callback) => {
    const listener = (_e, info) => callback(info);
    ipcRenderer.on('hv:update-not-available', listener);
    return () => ipcRenderer.removeListener('hv:update-not-available', listener);
  },
  onUpdateError: (callback) => {
    const listener = (_e, err) => callback(err);
    ipcRenderer.on('hv:update-error', listener);
    return () => ipcRenderer.removeListener('hv:update-error', listener);
  },
  onSafeUpdateError: (callback) => {
    const listener = (_e, err) => callback(err);
    ipcRenderer.on('update:error', listener);
    return () => ipcRenderer.removeListener('update:error', listener);
  },
};

contextBridge.exposeInMainWorld('hisabvedaDesktop', Object.freeze(desktopBridge));

// Preserve backward-compatible read-only bridge namespace
contextBridge.exposeInMainWorld('snaNativeAPI', Object.freeze({
  onNavigate: desktopBridge.onNavigate,
  platform: process.platform,
  isDesktopApp: true,
}));
