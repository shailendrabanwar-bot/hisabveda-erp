import React, { useState } from 'react';
import { Brain, TrendingUp, AlertTriangle, ShieldCheck, ChevronDown, ChevronUp, Sparkles, BarChart3 } from 'lucide-react';

interface AiSmartInsightsBannerProps {
  title?: string;
  findings: string[];
  risks: string[];
  kpiBars?: Array<{ label: string; value: string | number; percentage: number; color?: string }>;
  isHindi?: boolean;
}

export const AiSmartInsightsBanner: React.FC<AiSmartInsightsBannerProps> = ({
  title = 'AI Business Intelligence & Executive Summary',
  findings,
  risks,
  kpiBars = [],
  isHindi = false,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <div className="hv-elevated rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-gradient-to-br dark:from-indigo-950/20 dark:via-slate-900/40 dark:to-slate-950/40 backdrop-blur-md shadow-xl transition-all duration-300">
      <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white shadow-lg shadow-indigo-500/30 animate-pulse">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold tracking-wide text-slate-900 dark:text-white">
                {title}
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                {isHindi ? 'स्थानीय एआई इंजन' : 'Local AI Engine active'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {isHindi
                ? 'वास्तविक समय डेटा और वित्तीय विश्लेषण पर आधारित स्वचालित अंतर्दृष्टि'
                : 'Automated operational intelligence & risk analysis generated instantly from live ledger records'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="p-1.5 rounded-lg bg-[var(--surface)] hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer flex items-center gap-1.5 text-xs font-bold"
          title={isCollapsed ? 'Expand AI Insights' : 'Collapse AI Insights'}
        >
          <span>{isCollapsed ? (isHindi ? 'विस्तार करें (Expand)' : 'Show Insights') : (isHindi ? 'संक्षिप्त करें (Collapse)' : 'Hide')}</span>
          {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>

      {!isCollapsed && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-4">
          {/* 1. Key Findings & Trends */}
          <div className="bg-[var(--surface)]/60 border border-[var(--border-subtle)] rounded-xl p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center gap-2 text-indigo-400 text-xs font-bold uppercase tracking-wider">
              <TrendingUp className="w-4 h-4 text-indigo-400" />
              <span>{isHindi ? 'मुख्य निष्कर्ष और रुझान (Key Trends)' : 'Key Findings & Trends'}</span>
            </div>
            <ul className="space-y-2 text-xs text-[var(--text-primary)]">
              {findings.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 mt-1.5 shrink-0" />
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
              {findings.length === 0 && (
                <li className="text-[var(--text-muted)] italic">
                  {isHindi ? 'कोई महत्वपूर्ण रुझान नहीं मिला।' : 'No anomalies or major trends detected for this period.'}
                </li>
              )}
            </ul>
          </div>

          {/* 2. Risk & Action Alerts */}
          <div className="bg-[var(--surface)]/60 border border-[var(--border-subtle)] rounded-xl p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <span>{isHindi ? 'जोखिम और चेतावनी (Risk Alerts)' : 'Risk & Action Alerts'}</span>
            </div>
            <ul className="space-y-2 text-xs text-[var(--text-primary)]">
              {risks.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
              {risks.length === 0 && (
                <li className="text-emerald-400 flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isHindi ? 'कोई उच्च जोखिम चेतावनी नहीं।' : 'Zero critical risks or overdue threats identified.'}</span>
                </li>
              )}
            </ul>
          </div>

          {/* 3. Smart Visual KPI Bars */}
          <div className="bg-[var(--surface)]/60 border border-[var(--border-subtle)] rounded-xl p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center gap-2 text-violet-400 text-xs font-bold uppercase tracking-wider">
              <BarChart3 className="w-4 h-4 text-violet-400" />
              <span>{isHindi ? 'स्मार्ट निष्पादन मेट्रिक्स (Performance KPIs)' : 'Executive KPI Breakdown'}</span>
            </div>
            <div className="space-y-3 pt-1">
              {kpiBars.map((kpi, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[var(--text-secondary)] font-medium">{kpi.label}</span>
                    <span className="font-mono font-bold text-[var(--text-primary)]">{kpi.value}</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[var(--border-subtle)] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${kpi.color || 'bg-gradient-to-r from-indigo-500 to-violet-500'}`}
                      style={{ width: `${Math.min(100, Math.max(0, kpi.percentage))}%` }}
                    />
                  </div>
                </div>
              ))}
              {kpiBars.length === 0 && (
                <div className="text-[var(--text-muted)] text-xs italic">
                  {isHindi ? 'पर्याप्त डेटा उपलब्ध नहीं है।' : 'Additional metrics loading from ledger summary...'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
