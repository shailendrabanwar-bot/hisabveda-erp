import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react';

export interface ModuleHeaderTab {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  shortcutTitle?: string;
}

interface ModuleHeaderBarProps {
  title: string;
  badge?: string | React.ReactNode;
  tabs?: ModuleHeaderTab[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  primaryActions?: React.ReactNode;
  viewOptionsContent?: React.ReactNode;
  viewOptionsLabel?: string;
  activeFilterCount?: number;
  isHindi?: boolean;
  isViewOptionsOpen?: boolean;
  onViewOptionsOpenChange?: (open: boolean) => void;
  headerRightExtra?: React.ReactNode;
}

export const ModuleHeaderBar: React.FC<ModuleHeaderBarProps> = ({
  title,
  badge,
  tabs,
  activeTab,
  onTabChange,
  primaryActions,
  viewOptionsContent,
  viewOptionsLabel,
  activeFilterCount = 0,
  isHindi = false,
  isViewOptionsOpen,
  onViewOptionsOpenChange,
  headerRightExtra,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = typeof isViewOptionsOpen === 'boolean';
  const open = isControlled ? isViewOptionsOpen : internalOpen;

  const setOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next);
    onViewOptionsOpenChange?.(next);
  };

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const buttonLabel = viewOptionsLabel || (isHindi ? 'व्यू व विकल्प' : 'View & Options');

  return (
    <div
      ref={containerRef}
      className="sticky top-11 z-20 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-xl py-2 px-3 sm:px-4 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5 shadow-sm"
    >
      {/* Left: Title + Active FY/Date Badge */}
      <div className="flex items-center gap-2 min-w-0 shrink-0 max-w-full">
        <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] whitespace-nowrap truncate">
          {title}
        </h2>
        {badge && (
          <span className="text-[11px] font-mono font-semibold hv-pill-slate border px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
            {badge}
          </span>
        )}
      </div>

      {/* Center: Clean Horizontal Scrollable Tab Pills */}
      {tabs && tabs.length > 0 && onTabChange && (
        <div
          role="tablist"
          className="w-full lg:w-auto lg:flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap py-0.5 order-3 lg:order-2"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                title={tab.shortcutTitle}
                onClick={() => onTabChange(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500 shadow-sm'
                    : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] border-[var(--border-subtle)]'
                }`}
              >
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                      isActive ? 'bg-white/20 text-white' : 'hv-pill-slate border'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Right: Primary CTA + View & Options Dropdown Trigger */}
      <div className="flex flex-wrap items-center gap-2 max-w-full min-w-0 lg:shrink-0 order-2 lg:order-3 ml-auto">
        {headerRightExtra}
        {primaryActions}

        {viewOptionsContent && (
          <div className="md:relative">
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-haspopup="dialog"
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                open || activeFilterCount > 0
                  ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500 shadow-sm'
                  : 'hv-elevated text-[var(--text-primary)] hover:bg-[var(--hover-surface)] border-[var(--border-subtle)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>
                {buttonLabel}
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
              />
            </button>

            {open && (
              <div
                role="dialog"
                aria-label={buttonLabel}
                className="absolute left-0 right-0 md:left-auto md:right-0 top-full mt-1.5 w-full md:w-[min(92vw,420px)] max-w-full max-h-[80vh] overflow-y-auto overflow-x-hidden box-border hv-surface border border-[var(--border-primary)] rounded-xl shadow-2xl p-3 sm:p-3.5 space-y-3 z-50"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-primary)] pb-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{buttonLabel}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="p-1 rounded-lg hover:bg-[var(--hover-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    aria-label={isHindi ? 'बंद करें' : 'Close options'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {viewOptionsContent}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
