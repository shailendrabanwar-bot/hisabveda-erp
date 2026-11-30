import React from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';

interface AppUpdateBannerProps {
  visible: boolean;
  latestVersion: string | null;
  isUpdating: boolean;
  onUpdateNow: () => void;
  onDismiss: () => void;
}

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({
  visible,
  latestVersion,
  isUpdating,
  onUpdateNow,
  onDismiss,
}) => {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-xl z-[70] no-print animate-fadeIn"
    >
      <div className="hv-surface border-2 border-indigo-500/60 rounded-2xl shadow-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="p-2 rounded-xl hv-pill-indigo border shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)] leading-snug">
                New Update Available! (नया अपडेट उपलब्ध है)
              </p>
              {latestVersion && (
                <span className="hv-pill-emerald border text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md shrink-0">
                  {latestVersion}
                </span>
              )}
            </div>
            <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
              Click &apos;Update Now&apos; to load the latest features and fixes.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onUpdateNow}
            disabled={isUpdating}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-extrabold text-xs shadow-lg transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isUpdating ? 'animate-spin' : ''}`} />
            <span>
              {isUpdating ? 'Updating... / अपडेट हो रहा है...' : 'Update Now (अभी अपडेट करें)'}
            </span>
          </button>

          <button
            type="button"
            onClick={onDismiss}
            disabled={isUpdating}
            className="p-1.5 rounded-xl hv-elevated hover:bg-[var(--hover-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition cursor-pointer shrink-0"
            title="Dismiss"
            aria-label="Dismiss update notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
