import React, { useMemo } from 'react';
import { Calendar } from 'lucide-react';
import { AppData } from '../../types';
import {
  getAvailableStockPeriodOptions,
  ResolvedStockPeriod,
  StockPeriodGranularity,
  StockPeriodSelection,
  switchStockPeriodGranularity,
} from '../../utils/stockPeriodSummary';

interface StockPeriodFilterBarProps {
  data: AppData;
  selection: StockPeriodSelection;
  resolvedPeriod: ResolvedStockPeriod;
  onChange: (next: StockPeriodSelection) => void;
  isHindi?: boolean;
  compact?: boolean;
}

const GRANULARITY_TABS: Array<{ id: StockPeriodGranularity; labelEn: string; labelHi: string }> = [
  { id: 'DAILY', labelEn: 'Daily', labelHi: 'दैनिक' },
  { id: 'MONTHLY', labelEn: 'Monthly', labelHi: 'मासिक' },
  { id: 'QUARTERLY', labelEn: 'Quarterly', labelHi: 'त्रैमासिक' },
  { id: 'HALF_YEARLY', labelEn: 'Half-Yearly', labelHi: 'अर्धवार्षिक' },
  { id: 'YEARLY', labelEn: 'Yearly', labelHi: 'वार्षिक' },
  { id: 'CUSTOM', labelEn: 'Custom', labelHi: 'कस्टम' },
];

export const StockPeriodFilterBar: React.FC<StockPeriodFilterBarProps> = ({
  data,
  selection,
  resolvedPeriod,
  onChange,
  isHindi = false,
  compact = false,
}) => {
  const fyStart = data.company?.financialYearStart;

  const periodOptions = useMemo(
    () => getAvailableStockPeriodOptions(data, selection.granularity),
    [data, selection.granularity]
  );

  // Ensure current selection exists in dropdown list even if user picked an unusual date
  const dropdownOptions = useMemo(() => {
    if (selection.granularity === 'CUSTOM') return [];
    const exists = periodOptions.some((o) => o.key === resolvedPeriod.periodKey);
    if (exists) return periodOptions;
    return [
      {
        key: resolvedPeriod.periodKey,
        label: resolvedPeriod.label,
        fromDate: resolvedPeriod.fromDate,
        toDate: resolvedPeriod.toDate,
        txCount: 0,
      },
      ...periodOptions,
    ];
  }, [periodOptions, resolvedPeriod, selection.granularity]);

  return (
    <div
      className={`hv-surface border border-[var(--border-primary)] rounded-2xl ${
        compact ? 'px-3 py-2.5' : 'px-4 py-3'
      } flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 shrink-0`}
    >
      {/* Left: Granularity Segmented Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-secondary)] mr-1 whitespace-nowrap shrink-0">
          <Calendar className="w-3.5 h-3.5 text-indigo-500" />
          <span>{isHindi ? 'स्टॉक अवधि:' : 'Stock Period:'}</span>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 hv-elevated p-1 rounded-xl border border-[var(--border-subtle)]">
          {GRANULARITY_TABS.map((tab) => {
            const active = selection.granularity === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  onChange(switchStockPeriodGranularity(selection, tab.id, fyStart))
                }
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-indigo-600 text-white hv-keep-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
                }`}
              >
                {isHindi ? tab.labelHi : tab.labelEn}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Period Selector Dropdown / Date Input + Resolved Range Badge */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {selection.granularity === 'DAILY' && (
          <>
            <input
              type="date"
              value={resolvedPeriod.fromDate}
              onChange={(e) => {
                if (e.target.value) {
                  onChange({ granularity: 'DAILY', periodKey: e.target.value });
                }
              }}
              aria-label={isHindi ? 'दैनिक तारीख चुनें' : 'Select Daily Date'}
              className="hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:border-indigo-500 cursor-pointer"
            />
            {dropdownOptions.length > 0 && (
              <select
                value={resolvedPeriod.periodKey}
                onChange={(e) => onChange({ granularity: 'DAILY', periodKey: e.target.value })}
                aria-label={isHindi ? 'सक्रिय दिन चुनें' : 'Jump to Active Day'}
                className="hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:border-indigo-500"
              >
                {dropdownOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </>
        )}

        {(selection.granularity === 'MONTHLY' ||
          selection.granularity === 'QUARTERLY' ||
          selection.granularity === 'HALF_YEARLY' ||
          selection.granularity === 'YEARLY') && (
          <select
            value={resolvedPeriod.periodKey}
            onChange={(e) =>
              onChange({ granularity: selection.granularity, periodKey: e.target.value })
            }
            aria-label={isHindi ? 'अवधि चुनें' : 'Select Period'}
            className="hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:border-indigo-500 min-w-[190px]"
          >
            {dropdownOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        {selection.granularity === 'CUSTOM' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={resolvedPeriod.fromDate}
              onChange={(e) =>
                onChange({
                  granularity: 'CUSTOM',
                  periodKey: '',
                  customFrom: e.target.value,
                  customTo: resolvedPeriod.toDate,
                })
              }
              aria-label="Custom From Date"
              className="hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
            />
            <span className="text-[var(--text-muted)] font-bold">→</span>
            <input
              type="date"
              value={resolvedPeriod.toDate}
              onChange={(e) =>
                onChange({
                  granularity: 'CUSTOM',
                  periodKey: '',
                  customFrom: resolvedPeriod.fromDate,
                  customTo: e.target.value,
                })
              }
              aria-label="Custom To Date"
              className="hv-input border border-[var(--border-subtle)] rounded-xl px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
            />
          </div>
        )}

        <span className="px-2.5 py-1 rounded-xl hv-elevated border border-[var(--border-subtle)] font-mono tabular-nums text-[11px] font-semibold text-indigo-400 whitespace-nowrap shrink-0">
          {resolvedPeriod.label} · {resolvedPeriod.fromDate} → {resolvedPeriod.toDate}
        </span>
      </div>
    </div>
  );
};
