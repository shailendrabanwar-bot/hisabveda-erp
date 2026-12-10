import React, { ReactNode } from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';
import { clearUserLocalData, getActiveStorageUserId } from '../../utils/storage';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  componentStack: string;
  confirmReset: boolean;
}

const isDynamicImportError = (err: Error | null): boolean => {
  const msg = String(err?.message || err || '');
  return /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|chunkloaderror|loading chunk/i.test(
    msg
  );
};

export class ErrorBoundary extends (React.Component as any) {
  constructor(props: Props) {
    super(props);
    (this as any).state = {
      hasError: false,
      error: null,
      componentStack: '',
      confirmReset: false
    };
  }

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error, confirmReset: false };
  }

  public componentDidCatch(error: Error, errorInfo: any) {
    console.error('Uncaught error in React Component Tree:', error, errorInfo);
    try {
      (this as any).setState({
        componentStack: errorInfo?.componentStack || ''
      });
    } catch {
      // ignore
    }
    if (isDynamicImportError(error) && typeof window !== 'undefined') {
      try {
        const lastReload = Number(sessionStorage.getItem('hv_eb_chunk_reload_at') || '0');
        if (Date.now() - lastReload > 15_000) {
          sessionStorage.setItem('hv_eb_chunk_reload_at', String(Date.now()));
          const waitAndReload = async () => {
            if (import.meta.env?.DEV && window.location.protocol !== 'file:' && !(window as any).hisabvedaDesktop) {
              const deadline = Date.now() + 12_000;
              while (Date.now() < deadline) {
                try {
                  const res = await fetch('/api/health', { cache: 'no-store' });
                  const ct = res.headers.get('content-type') || '';
                  if (res.ok && ct.includes('application/json')) break;
                  if (ct.includes('text/html')) break;
                } catch {
                  // still booting
                }
                await new Promise((r) => setTimeout(r, 1000));
              }
            }
            window.location.reload();
          };
          void waitAndReload();
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleRequestReset = () => {
    (this as any).setState({ confirmReset: true });
  };

  private handleConfirmResetCache = () => {
    try {
      const uid = getActiveStorageUserId();
      if (uid) clearUserLocalData(uid);
      localStorage.removeItem('apex_accounting_data_v2');
    } catch (e) {
      console.error(e);
    }
    window.location.reload();
  };

  public render() {
    const state = (this as any).state as State;
    if (state.hasError) {
      const chunkError = isDynamicImportError(state.error);
      return (
        <div className="min-h-screen hv-canvas flex items-center justify-center p-4 text-[var(--text-primary)] font-sans">
          <div className="max-w-md w-full hv-surface border rounded-2xl p-6 shadow-2xl text-center space-y-4">
            <div className="w-14 h-14 hv-pill-rose border rounded-2xl flex items-center justify-center mx-auto">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                {chunkError ? 'ऐप मॉड्यूल रीफ़्रेश आवश्यक (Module Update / Refresh)' : 'सिस्टम सुरक्षा पुनर्प्राप्ति (Recovery Mode)'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {chunkError
                  ? 'सर्वर रीस्टार्ट या नए अपडेट के कारण स्क्रीन को पुनः लोड किया जा रहा है। यदि स्वतः रीलोड न हो तो नीचे क्लिक करें।'
                  : 'एक अप्रत्याशित समस्या के कारण स्क्रीन क्रैश होने से रोक दी गई है।'}
              </p>
            </div>

            {state.error && (
              <div className="text-left hv-canvas p-3 rounded-lg border text-[11px] font-mono text-rose-500 max-h-48 overflow-y-auto break-all space-y-1.5">
                <div className="font-bold">{state.error.toString()}</div>
                {state.error.stack && (
                  <div className="text-[10px] text-[var(--text-muted)] whitespace-pre-wrap border-t border-[var(--border-subtle)] pt-1">
                    <span className="font-bold text-[10px] text-rose-600">Error Stack:</span>
                    {'\n' + state.error.stack.split('\n').slice(0, 5).join('\n')}
                  </div>
                )}
                {state.componentStack && (
                  <div className="text-[10px] text-amber-600 dark:text-amber-400 whitespace-pre-wrap border-t border-[var(--border-subtle)] pt-1">
                    <span className="font-bold text-[10px] text-amber-700 dark:text-amber-300">React Component Stack:</span>
                    {'\n' + state.componentStack.split('\n').slice(0, 8).join('\n')}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={this.handleReload}
                className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold py-2.5 px-4 rounded-xl text-xs transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>पुनः लोड करें (Reload Application)</span>
              </button>

              {!state.confirmReset ? (
                <button
                  onClick={this.handleRequestReset}
                  className="w-full flex items-center justify-center gap-2 hv-elevated hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] font-semibold py-2 px-4 rounded-xl text-xs transition cursor-pointer border"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                  <span>कैश साफ़ करें व पुनः लोड करें (Reset & Reload)</span>
                </button>
              ) : (
                <div className="hv-pill-rose border rounded-xl p-3 space-y-2 text-xs">
                  <p className="font-semibold">
                    क्या आप वाकई लोकल कैश साफ़ करके डिफ़ॉल्ट डेटा पर रीलोड करना चाहते हैं?
                  </p>
                  <div className="flex gap-2 justify-center">
                    <button
                      onClick={() => (this as any).setState({ confirmReset: false })}
                      className="px-3 py-1.5 hv-elevated hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border rounded-lg font-semibold cursor-pointer"
                    >
                      रद्द करें
                    </button>
                    <button
                      onClick={this.handleConfirmResetCache}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white hv-keep-white rounded-lg font-bold cursor-pointer"
                    >
                      हाँ, रीसेट व रीलोड करें
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (this as any).props.children;
  }
}
