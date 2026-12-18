import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X, Check, RefreshCw } from 'lucide-react';

export interface ConfirmActionModalProps {
  isOpen: boolean;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary' | 'success';
  isHindi?: boolean;
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  isHindi = false,
  isLoading = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  const defaultTitle =
    variant === 'danger'
      ? isHindi
        ? 'हटाने की पुष्टि करें (Confirm Delete)'
        : 'Confirm Deletion'
      : isHindi
      ? 'कार्रवाई की पुष्टि करें (Confirm Action)'
      : 'Confirm Action';

  const defaultConfirmLabel =
    variant === 'danger'
      ? isHindi
        ? 'हाँ, हटाएँ (Yes, Delete)'
        : 'Yes, Delete'
      : isHindi
      ? 'हाँ, जारी रखें (Yes, Confirm)'
      : 'Yes, Confirm';

  const defaultCancelLabel = isHindi ? 'रद्द करें (Cancel)' : 'Cancel';

  const iconBg =
    variant === 'danger'
      ? 'bg-rose-500/20 text-rose-500 border border-rose-500/30'
      : variant === 'warning'
      ? 'bg-amber-500/20 text-amber-500 border border-amber-500/30'
      : variant === 'success'
      ? 'bg-emerald-500/20 text-emerald-500 border border-emerald-500/30'
      : 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30';

  const confirmBtnBg =
    variant === 'danger'
      ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30'
      : variant === 'warning'
      ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-amber-600/30'
      : variant === 'success'
      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30'
      : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/30';

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 animate-fadeIn"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-primary)] rounded-3xl p-6 shadow-2xl relative space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-[var(--hover-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3.5">
          <div className={`p-3 rounded-2xl shrink-0 ${iconBg}`}>
            {variant === 'danger' ? (
              <Trash2 className="w-6 h-6" />
            ) : variant === 'warning' ? (
              <AlertTriangle className="w-6 h-6" />
            ) : (
              <RefreshCw className="w-6 h-6" />
            )}
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-extrabold text-[var(--text-primary)]">
              {title || defaultTitle}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {message}
            </p>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-primary)] transition cursor-pointer"
          >
            {cancelLabel || defaultCancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition shadow-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${confirmBtnBg}`}
          >
            {isLoading ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            <span>{confirmLabel || defaultConfirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
