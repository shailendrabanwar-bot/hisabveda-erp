import React, { useState } from 'react';
import { Printer, X, Tag, Copy, Check } from 'lucide-react';
import { encodeCode39Bars, generateEan13Barcode, LEGACY_COLLIDED_EAN13 } from '../../utils/inventoryBatches';
import { printDomElement } from '../../utils/printReport';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  className?: string;
  showText?: boolean;
  darkText?: boolean;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  height = 42,
  className = '',
  showText = true,
  darkText = true,
}) => {
  const { bars, totalWidth, normalizedText } = encodeCode39Bars(value || '000000');

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <svg
        viewBox={`0 0 ${totalWidth} ${height}`}
        className="w-full h-auto max-w-full"
        style={{ minHeight: `${Math.max(24, height - 8)}px` }}
        role="img"
        aria-label={`Barcode ${normalizedText}`}
      >
        <rect x={0} y={0} width={totalWidth} height={height} fill="#ffffff" />
        {bars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y={2}
            width={bar.width}
            height={height - 4}
            fill="#0f172a"
          />
        ))}
      </svg>
      {showText && (
        <span
          className={`font-mono font-bold tracking-[0.22em] text-[10px] leading-tight mt-0.5 ${
            darkText ? 'text-slate-900' : 'text-white'
          }`}
        >
          {normalizedText}
        </span>
      )}
    </div>
  );
};

export interface BarcodeLabelTarget {
  itemId?: string;
  itemName: string;
  itemCode?: string;
  barcode: string;
  price?: number;
  wholesalePrice?: number;
  mrp?: number;
  unit?: string;
  batchNumber?: string;
  expiryDate?: string;
  godownName?: string;
  brand?: string;
  articleStyleNo?: string;
  variantSize?: string;
  variantColor?: string;
  fabricMaterial?: string;
  metalType?: string;
  purity?: string;
  grossWeightGrams?: number;
  netWeightGrams?: number;
  huidNumber?: string;
}

interface BarcodePrintModalProps {
  target: BarcodeLabelTarget;
  batchTargets?: BarcodeLabelTarget[];
  companyName: string;
  currencySymbol?: string;
  isHindi: boolean;
  onClose: () => void;
}

export type BarcodeSheetLayout = 'ONE_UP' | 'TWO_UP' | 'A4_SHEET';

export const BarcodePrintModal: React.FC<BarcodePrintModalProps> = ({
  target,
  batchTargets,
  companyName,
  currencySymbol = '₹',
  isHindi,
  onClose,
}) => {
  const hasBatch = Boolean(batchTargets && batchTargets.length > 1);
  const [sheetLayout, setSheetLayout] = useState<BarcodeSheetLayout>('A4_SHEET');
  const [labelCount, setLabelCount] = useState<number>(hasBatch ? 2 : 12);
  const [copied, setCopied] = useState(false);

  const resolveCode = (t: BarcodeLabelTarget) => {
    const clean = (t.barcode || '').trim();
    if (clean && clean !== LEGACY_COLLIDED_EAN13) return clean;
    return generateEan13Barcode(
      [t.itemId, t.itemCode, t.itemName, t.variantSize, t.variantColor, t.batchNumber].filter(Boolean).join('::')
    );
  };

  const effectiveCode = resolveCode(target);
  const activeBatchList = hasBatch ? batchTargets! : [target];
  const stickers: BarcodeLabelTarget[] = [];
  const copies = hasBatch ? Math.min(20, Math.max(1, labelCount)) : Math.min(60, Math.max(1, labelCount));
  for (const itemTarget of activeBatchList) {
    for (let c = 0; c < copies; c++) {
      if (stickers.length < 120) {
        stickers.push(itemTarget);
      }
    }
  }

  const isAnyGarmentTag = activeBatchList.some(
    (t) => Boolean(t.variantSize || t.variantColor || t.articleStyleNo || t.fabricMaterial)
  );
  const isAnyJewelleryTag = activeBatchList.some(
    (t) => Boolean(t.metalType || t.purity || t.huidNumber || (t.netWeightGrams && t.netWeightGrams > 0) || (t.grossWeightGrams && t.grossWeightGrams > 0))
  );

  const handleCopy = () => {
    navigator.clipboard?.writeText(effectiveCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleLayoutSwitch = (nextLayout: BarcodeSheetLayout) => {
    setSheetLayout(nextLayout);
    if (!hasBatch) {
      if (nextLayout === 'ONE_UP' && labelCount > 4) setLabelCount(2);
      else if (nextLayout === 'TWO_UP' && labelCount < 2) setLabelCount(6);
      else if (nextLayout === 'A4_SHEET' && labelCount < 6) setLabelCount(12);
    }
  };

  const gridClass =
    sheetLayout === 'ONE_UP'
      ? 'grid-cols-1 max-w-[260px] mx-auto'
      : sheetLayout === 'TWO_UP'
      ? 'grid-cols-2 max-w-[460px] mx-auto'
      : 'grid-cols-2 sm:grid-cols-3';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-fadeIn">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Tag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {isAnyJewelleryTag
                  ? (isHindi ? 'ज्वेलरी HUID व वजन हैंग-टैग प्रिंट' : 'Print Jewellery HUID & Barcode Hang-Tags')
                  : isAnyGarmentTag
                  ? (isHindi ? 'गारमेंट हैंग-टैग एवं बारकोड स्टिकर प्रिंट' : 'Print Garment Hang-Tag & Barcode Stickers')
                  : (isHindi ? 'बारकोड स्टिकर लेबल प्रिंट (Print Barcode Stickers)' : 'Print Barcode Stickers')}
              </h3>
              <p className="text-[11px] text-slate-400 font-mono">
                {hasBatch
                  ? `${activeBatchList.length} Variants × ${copies} copies = ${stickers.length} Tags`
                  : `${target.itemName}${target.purity ? ` • ${target.purity}` : ''}${target.netWeightGrams ? ` • Net: ${Number(target.netWeightGrams).toFixed(3)}g` : ''}${target.huidNumber ? ` • HUID: ${target.huidNumber}` : ''}${target.variantSize ? ` • Size: ${target.variantSize}` : ''}${target.variantColor ? ` • Color: ${target.variantColor}` : ''} • ${effectiveCode}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls */}
        <div className="px-5 py-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <label className="text-slate-400 font-semibold">
                {hasBatch
                  ? (isHindi ? 'प्रति वैरिएंट स्टिकर:' : 'Per Variant:')
                  : (isHindi ? 'स्टिकर:' : 'Labels:')}
              </label>
              <input
                type="number"
                min={1}
                max={hasBatch ? 20 : 60}
                value={labelCount}
                onChange={(e) => setLabelCount(Math.min(hasBatch ? 20 : 60, Math.max(1, parseInt(e.target.value || '1', 10))))}
                className="w-16 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-center font-bold"
              />
            </div>

            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 font-bold">
              {(
                [
                  { id: 'ONE_UP', label: '1-Up Roll' },
                  { id: 'TWO_UP', label: '2-Up Twin' },
                  { id: 'A4_SHEET', label: 'A4 Sheet' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleLayoutSwitch(opt.id)}
                  className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                    sheetLayout === opt.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {!hasBatch && (
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-mono text-[11px] cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-cyan-400" />}
                <span>{copied ? (isHindi ? 'कॉपी हुआ' : 'Copied') : effectiveCode}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              printDomElement('barcode-print-area', {
                paperSize: sheetLayout === 'A4_SHEET' ? 'A4' : 'Thermal-3inch',
                orientation: 'portrait',
                marginMode: sheetLayout === 'A4_SHEET' ? 'standard' : 'compact',
                title: `Barcode-${effectiveCode}`,
              })
            }
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-xl flex items-center gap-2 transition shadow-lg shadow-emerald-600/20 min-h-[40px] cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>
              {isAnyJewelleryTag || isAnyGarmentTag
                ? (isHindi ? 'हैंग-टैग प्रिंट करें' : 'Print Hang-Tags')
                : (isHindi ? 'स्टिकर प्रिंट करें' : 'Print Stickers')}
            </span>
          </button>
        </div>

        {/* Preview Sheet */}
        <div className="p-5 overflow-y-auto bg-slate-950/60">
          <div
            id="barcode-print-area"
            data-barcode-layout={sheetLayout}
            className={`bg-white text-slate-900 p-4 rounded-2xl grid gap-2.5 ${gridClass}`}
          >
            {stickers.map((card, idx) => {
              const cardCode = resolveCode(card);
              const isGarmentTag = Boolean(card.variantSize || card.variantColor || card.articleStyleNo || card.fabricMaterial);
              const isJewelleryTag = Boolean(
                card.metalType || card.purity || card.huidNumber || (card.netWeightGrams && card.netWeightGrams > 0) || (card.grossWeightGrams && card.grossWeightGrams > 0)
              );
              const topBrand = card.brand?.trim() || companyName || 'Hisabveda Store';
              const displayMrp = card.mrp && card.mrp > 0 ? card.mrp : card.price;
              return (
                <div
                  key={`${cardCode}-${idx}`}
                  className="border border-dashed border-slate-400 rounded-lg p-2.5 flex flex-col justify-between bg-white text-slate-900"
                >
                  <div className="border-b border-slate-200 pb-1 mb-1.5 space-y-0.5 text-center">
                    <div className="text-[9px] font-black uppercase tracking-wider text-slate-600 truncate">
                      {topBrand}
                      {card.articleStyleNo ? ` · ${card.articleStyleNo}` : ''}
                    </div>
                    <div className="text-[11px] font-extrabold text-slate-950 truncate leading-tight">
                      {card.itemName}
                    </div>
                    {isJewelleryTag && (
                      <div className="flex items-center justify-center gap-1.5 pt-0.5 text-[9.5px] font-bold text-slate-900 flex-wrap font-mono tabular-nums">
                        {(card.metalType || card.purity) && (
                          <span className="border border-slate-900 px-1.5 py-0.2 rounded font-black uppercase">
                            {[card.metalType, card.purity].filter(Boolean).join(' · ')}
                          </span>
                        )}
                        {card.netWeightGrams !== undefined && card.netWeightGrams > 0 && (
                          <span className="text-slate-950 font-black">
                            N.Wt: {Number(card.netWeightGrams).toFixed(3)}g
                          </span>
                        )}
                        {card.huidNumber && (
                          <span className="text-slate-800 uppercase font-bold">
                            HUID: {card.huidNumber}
                          </span>
                        )}
                      </div>
                    )}
                    {isGarmentTag && (card.variantSize || card.variantColor || card.fabricMaterial) && (
                      <div className="flex items-center justify-center gap-1.5 pt-0.5 text-[10px] font-bold text-slate-900 flex-wrap">
                        {card.variantSize && (
                          <span className="border border-slate-900 px-1.5 py-0.2 rounded font-mono font-black uppercase">
                            SIZE: {card.variantSize}
                          </span>
                        )}
                        {card.variantColor && (
                          <span className="text-slate-800 uppercase tracking-wide">
                            COL: {card.variantColor}
                          </span>
                        )}
                        {card.fabricMaterial && (
                          <span className="text-[9px] text-slate-600 font-medium">
                            {card.fabricMaterial}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="px-1">
                    <BarcodeSvg value={cardCode} height={sheetLayout === 'TWO_UP' ? 32 : 36} />
                  </div>

                  <div className="mt-1.5 pt-1 border-t border-slate-200 space-y-0.5">
                    {isJewelleryTag && card.grossWeightGrams && card.grossWeightGrams > 0 ? (
                      <div className="flex items-center justify-between gap-2 text-[9.5px] font-mono tabular-nums text-slate-800">
                        <span className="font-bold">G.Wt: {Number(card.grossWeightGrams).toFixed(3)}g</span>
                        {displayMrp && displayMrp > 0 ? (
                          <span className="font-black text-slate-950">
                            {currencySymbol}{Number(displayMrp).toFixed(2)}
                          </span>
                        ) : (
                          <span className="font-bold">{card.huidNumber ? `HUID:${card.huidNumber}` : ''}</span>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
                        {displayMrp && displayMrp > 0 ? (
                          <span className="text-slate-950 font-black text-[11px]">
                            MRP {currencySymbol}{Number(displayMrp).toFixed(2)}
                          </span>
                        ) : (
                          <span />
                        )}
                        {card.price !== undefined && card.price > 0 && (!card.mrp || card.price !== card.mrp) && (
                          <span className="font-bold text-slate-800 text-[10px]">
                            Sale {currencySymbol}{Number(card.price).toFixed(2)}
                          </span>
                        )}
                      </div>
                    )}
                    {(card.batchNumber || card.expiryDate || card.itemCode || card.unit) && (
                      <div className="flex items-center justify-between text-[9px] font-mono text-slate-600 gap-1">
                        <span className="truncate">
                          {card.batchNumber ? `B:${card.batchNumber}` : (card.itemCode || 'SKU')}
                        </span>
                        <span className="shrink-0 font-bold">
                          {card.expiryDate ? `EXP:${card.expiryDate.slice(0, 7)}` : (card.unit || 'PCS')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
