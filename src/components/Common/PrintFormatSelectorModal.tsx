import React, { useState } from 'react';
import { Printer, X, FileText, Receipt, CheckCircle2 } from 'lucide-react';
import { AppConfiguration } from '../../utils/appConfig';

export type PrintPaperSize = AppConfiguration['defaultPaperSize'];

interface PrintFormatOption {
  id: PrintPaperSize;
  titleEn: string;
  titleHi: string;
  dimensions: string;
  badgeEn: string;
  isThermal?: boolean;
}

const PRINT_FORMAT_OPTIONS: PrintFormatOption[] = [
  {
    id: 'A4',
    titleEn: 'A4 (Standard)',
    titleHi: 'A4 (स्टैंडर्ड)',
    dimensions: '210 × 297 mm',
    badgeEn: 'Office / GST Full Page',
  },
  {
    id: 'A5',
    titleEn: 'A5 (Half Page)',
    titleHi: 'A5 (हाफ पेज)',
    dimensions: '148 × 210 mm',
    badgeEn: 'Compact Half Sheet',
  },
  {
    id: 'Letter',
    titleEn: 'US Letter',
    titleHi: 'US Letter',
    dimensions: '8.5 × 11 in',
    badgeEn: 'North America Standard',
  },
  {
    id: 'Legal',
    titleEn: 'Legal',
    titleHi: 'लीगल (Legal)',
    dimensions: '8.5 × 14 in',
    badgeEn: 'Long Statement / Deed',
  },
  {
    id: 'Thermal-3inch',
    titleEn: 'Thermal Receipt 80mm',
    titleHi: 'थर्मल रसीद 80mm',
    dimensions: '3-inch POS Roll',
    badgeEn: 'Retail / GST POS',
    isThermal: true,
  },
  {
    id: 'Thermal-58mm',
    titleEn: 'Thermal Receipt 58mm',
    titleHi: 'थर्मल रसीद 58mm',
    dimensions: '2-inch POS Roll',
    badgeEn: 'Portable Mini POS',
    isThermal: true,
  },
];

interface PrintFormatSelectorModalProps {
  isOpen: boolean;
  isHindi: boolean;
  currentPaperSize: PrintPaperSize;
  currentOrientation: 'portrait' | 'landscape';
  documentLabel?: string;
  onConfirmPrint: (paperSize: PrintPaperSize, orientation: 'portrait' | 'landscape') => void;
  onClose: () => void;
}

export const PrintFormatSelectorModal: React.FC<PrintFormatSelectorModalProps> = ({
  isOpen,
  isHindi,
  currentPaperSize,
  currentOrientation,
  documentLabel,
  onConfirmPrint,
  onClose,
}) => {
  const [selectedSize, setSelectedSize] = useState<PrintPaperSize>(currentPaperSize);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(currentOrientation);

  if (!isOpen) return null;

  const isSelectedThermal = selectedSize.startsWith('Thermal');

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto no-print"
      role="dialog"
      aria-modal="true"
      aria-label={isHindi ? 'प्रिंट पेपर साइज़ चुनें' : 'Select Print Page Size'}
    >
      <div className="hv-surface border border-[var(--border-subtle)] rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden my-auto animate-fadeIn">
        {/* Header */}
        <div className="px-4 py-3.5 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/15 border border-indigo-500/30 flex items-center justify-center text-indigo-500 shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                {isHindi ? 'प्रिंट फॉर्मेट और पेपर साइज़ चुनें' : 'Choose Print Page Size & Format'}
              </h3>
              {documentLabel && (
                <p className="text-[11px] text-[var(--text-muted)] truncate font-mono">{documentLabel}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PRINT_FORMAT_OPTIONS.map((opt) => {
              const active = selectedSize === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedSize(opt.id)}
                  className={`text-left p-3 rounded-xl border transition cursor-pointer flex items-start justify-between gap-2 ${
                    active
                      ? opt.isThermal
                        ? 'bg-cyan-600/15 border-cyan-500 ring-1 ring-cyan-500/50'
                        : 'bg-indigo-600/15 border-indigo-500 ring-1 ring-indigo-500/50'
                      : 'hv-elevated border-[var(--border-primary)] hover:bg-[var(--hover-surface)]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {opt.isThermal ? (
                      <Receipt className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-cyan-400' : 'text-[var(--text-muted)]'}`} />
                    ) : (
                      <FileText className={`w-4 h-4 mt-0.5 shrink-0 ${active ? 'text-indigo-400' : 'text-[var(--text-muted)]'}`} />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[var(--text-primary)] leading-tight">
                        {isHindi ? opt.titleHi : opt.titleEn}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-secondary)] mt-0.5">
                        {opt.dimensions}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
                        {opt.badgeEn}
                      </div>
                    </div>
                  </div>

                  {active && (
                    <CheckCircle2 className={`w-4 h-4 shrink-0 ${opt.isThermal ? 'text-cyan-500' : 'text-indigo-500'}`} />
                  )}
                </button>
              );
            })}
          </div>

          {!isSelectedThermal && (
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-primary)] text-xs">
              <span className="font-semibold text-[var(--text-secondary)]">
                {isHindi ? 'पेज ओरिएंटेशन:' : 'Page Orientation:'}
              </span>
              <div className="inline-flex hv-elevated border border-[var(--border-primary)] rounded-xl p-1 gap-1">
                {(['portrait', 'landscape'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setOrientation(dir)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      orientation === dir
                        ? 'bg-indigo-600 text-white hv-keep-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {dir === 'portrait'
                      ? (isHindi ? 'पोर्ट्रेट (Portrait)' : 'Portrait')
                      : (isHindi ? 'लैंडस्केप (Landscape)' : 'Landscape')}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 hv-elevated border-t border-[var(--border-primary)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold hv-surface border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {isHindi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={() => onConfirmPrint(selectedSize, isSelectedThermal ? 'portrait' : orientation)}
            className="px-4 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white flex items-center gap-1.5 shadow-lg shadow-indigo-600/25 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isHindi ? 'अब प्रिंट करें' : 'Print Now'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
