import { useEffect, useState } from 'react';
import { isElectronDesktopRuntime } from '../utils/storage';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let cachedIsInstalled = false;
let captureInitialized = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore subscriber callback error
    }
  });
}

function detectStandaloneInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  if (isElectronDesktopRuntime()) return true;
  try {
    return (
      Boolean(typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

/**
 * Registers global `beforeinstallprompt` & `appinstalled` listeners immediately on app boot
 * so lazy-loaded modals never miss the browser install event.
 */
export function initEarlyPWAInstallCapture(): void {
  if (typeof window === 'undefined' || captureInitialized || isElectronDesktopRuntime()) return;
  captureInitialized = true;
  cachedIsInstalled = detectStandaloneInstalled();

  try {
    window.addEventListener('beforeinstallprompt', (e: Event) => {
      e.preventDefault();
      cachedDeferredPrompt = e as BeforeInstallPromptEvent;
      notifyListeners();
    });

    window.addEventListener('appinstalled', () => {
      cachedIsInstalled = true;
      cachedDeferredPrompt = null;
      notifyListeners();
    });
  } catch {
    // ignore listener errors in restricted runtimes
  }
}

initEarlyPWAInstallCapture();

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => (isElectronDesktopRuntime() ? null : cachedDeferredPrompt)
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(
    () => cachedIsInstalled || detectStandaloneInstalled()
  );
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    if (isElectronDesktopRuntime()) return;
    initEarlyPWAInstallCapture();

    const userAgent = (window.navigator?.userAgent || '').toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsInstalled(cachedIsInstalled || detectStandaloneInstalled());
    setDeferredPrompt(cachedDeferredPrompt);

    const syncFromGlobal = () => {
      setDeferredPrompt(cachedDeferredPrompt);
      setIsInstalled(cachedIsInstalled || detectStandaloneInstalled());
    };

    listeners.add(syncFromGlobal);
    return () => {
      listeners.delete(syncFromGlobal);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    const promptEvent = deferredPrompt || cachedDeferredPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        cachedIsInstalled = true;
        cachedDeferredPrompt = null;
        setIsInstalled(true);
        setDeferredPrompt(null);
        notifyListeners();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt || cachedDeferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}
