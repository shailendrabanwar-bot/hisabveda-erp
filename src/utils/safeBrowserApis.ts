export function isBrowserSupported(): boolean {
  return typeof window !== 'undefined';
}

export async function safeShowNotification(title: string, options?: NotificationOptions): Promise<boolean> {
  if (!isBrowserSupported()) return false;
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return true;
        }
      } catch {
        // Fallback to direct Notification constructor if serviceWorker registration is unavailable
      }
    }

    const NotifCtor = (window as any).Notification;
    if (typeof NotifCtor === 'function') {
      if (NotifCtor.permission === 'granted') {
        try {
          new NotifCtor(title, options);
          return true;
        } catch {
          // Illegal constructor or restricted context in desktop PWA / Electron
        }
      } else if (NotifCtor.permission !== 'denied' && typeof NotifCtor.requestPermission === 'function') {
        try {
          const perm = await NotifCtor.requestPermission();
          if (perm === 'granted') {
            new NotifCtor(title, options);
            return true;
          }
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // Non-fatal notification failure
  }
  return false;
}

export function safeCreateAudioContext(): AudioContext | null {
  if (!isBrowserSupported()) return null;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (typeof AudioCtx === 'function') {
      return new AudioCtx();
    }
  } catch {
    // AudioContext blocked or restricted in desktop PWA / Electron
  }
  return null;
}

export function safeCreateBarcodeDetector(options?: any): any | null {
  if (!isBrowserSupported()) return null;
  try {
    const BarcodeDetectorCtor = (window as any).BarcodeDetector;
    if (typeof BarcodeDetectorCtor === 'function') {
      return new BarcodeDetectorCtor(options);
    }
  } catch {
    // BarcodeDetector not supported or illegal constructor in webview
  }
  return null;
}

export function safeSpeechSynthesis(text: string, lang = 'en-IN'): boolean {
  if (!isBrowserSupported()) return false;
  try {
    const synth = (window as any).speechSynthesis;
    const SpeechUtteranceCtor = (window as any).SpeechSynthesisUtterance;
    if (synth && typeof SpeechUtteranceCtor === 'function') {
      const utter = new SpeechUtteranceCtor(text);
      utter.lang = lang;
      synth.speak(utter);
      return true;
    }
  } catch {
    // TTS restricted
  }
  return false;
}

export function safeExecuteInitHook(initFn: () => void, hookName = 'DashboardInit'): void {
  try {
    initFn();
  } catch (err) {
    console.warn(`[HisabVeda SafeInit] Hook "${hookName}" caught non-fatal runtime error:`, err);
  }
}
