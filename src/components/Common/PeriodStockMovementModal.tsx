import React, { useEffect } from 'react';
import { ArrowDownLeft, ArrowUpRight, Layers, Printer, X } from 'lucide-react';
import { Currency } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { printHtmlDocument } from '../../utils/printReport';
import { escapePrintHtml } from '../../utils/invoicePrintHelpers';
import {
  PeriodStockItemRow,
  PeriodMovementType,
  ResolvedStockPeriod,
} from '../../utils/stockPeriodSummary';

interface PeriodStockMovementModalProps {
  row: PeriodStockItemRow;
  period: ResolvedStockPeriod;
  currency: Currency;
  companyName?: string;
  isHindi?: boolean;
  onClose: () => void;
}

const MOVEMENT_BADGE_MAP: Record<PeriodMovementType, { label: string; labelHi: string; cls: string }> = {
  OPENING: { label: 'OPENING', labelHi: 'प्रारंभिक', cls: 'hv-pill-slate border' },
  PURCHASE: { label: 'PURCHASE', labelHi: 'खरीद', cls: 'hv-pill-emerald border' },
  PRODUCTION: { label: 'PRODUCTION', labelHi: 'उत्पादन', cls: 'hv-pill-indigo border' },
  SALES_RETURN: { label: 'SALES RET', labelHi: 'बिक्री वापसी', cls: 'hv-pill-emerald border' },
  SALE: { label: 'SALE', labelHi: 'बिक्री', cls: 'hv-pill-amber border' },
  CHALLAN: { label: 'CHALLAN', labelHi: 'चालान', cls: 'hv-pill-amber border' },
  CONSUMPTION: { label: 'CONSUMPTION', labelHi: 'खपत (BOM)', cls: 'hv-pill-rose border' },
  PURCHASE_RETURN: { label: 'PURCH RET', labelHi: 'खरीद वापसी', cls: 'hv-pill-rose border' },
  ADJUSTMENT: { label: 'ADJUST', labelHi: 'समायोजन', cls: 'hv-pill-indigo border' },
};

const fmtQty = (n: number): string =>
  (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });

export const PeriodStockMovementModal: React.FC<PeriodStockMovementModalProps> = ({
  row,
  period,
  currency,
  companyName = 'Company',
  isHindi = false,
  onClose,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handlePrintMovement = () => {
    const rowsHtml = row.movements
      .map(
        (m) => `
      <tr>
        <td>${escapePrintHtml(m.date)}</td>
        <td><b>${escapePrintHtml(MOVEMENT_BADGE_MAP[m.type].label)}</b></td>
        <td class="mono">${escapePrintHtml(m.refNumber)}</td>
        <td>${escapePrintHtml(m.partyName)}</td>
        <td class="text-right mono">${m.inflow > 0 ? `+${fmtQty(m.inflow)}` : '-'}</td>
        <td class="text-right mono">${m.outflow > 0 ? `-${fmtQty(m.outflow)}` : '-'}</td>
        <td class="text-right mono">${formatCurrency(m.rate, currency)}</td>
        <td class="text-right mono">${formatCurrency(m.value, currency)}</td>
        <td class="text-right mono"><b>${fmtQty(m.runningBalance)} ${escapePrintHtml(row.unit)}</b></td>
      </tr>
    `
      )
      .join('');

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Period Stock Movement - ${escapePrintHtml(row.item.name)}</title>
          <style>
            @page { size: A4 landscape; margin: 12mm; }
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; font-size: 11px; color: #0f172a; }
            .head { border-bottom: 2px solid #4f46e5; padding-bottom: 10px; margin-bottom: 12px; display: flex; justify-content: space-between; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; }
            th { background: #0f172a; color: #fff; padding: 6px 8px; text-align: left; font-size: 10px; text-transform: uppercase; }
            td { padding: 6px 8px; border: 1px solid #cbd5e1; }
            .text-right { text-align: right; }
            .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
            .strip { display: flex; gap: 16px; background: #f8fafc; border: 1px solid #cbd5e1; padding: 8px 12px; border-radius: 6px; margin-bottom: 10px; }
          </style>
        </head>
        <body>
          <div class="head">
            <div>
              <div style="font-size:17px;font-weight:800;">${escapePrintHtml(companyName)}</div>
              <div style="font-size:13px;font-weight:700;color:#4338ca;margin-top:3px;">Period Stock Movement Register: ${escapePrintHtml(row.item.name)} (${escapePrintHtml(row.item.code || '-')})</div>
            </div>
            <div style="text-align:right;font-size:11px;">
              <div><b>Period:</b> ${escapePrintHtml(period.label)}</div>
              <div>${escapePrintHtml(period.fromDate)} to ${escapePrintHtml(period.toDate)}</div>
            </div>
          </div>
          <div class="strip">
            <div><b>Opening:</b> ${fmtQty(row.openingQty)} ${escapePrintHtml(row.unit)} (${formatCurrency(row.openingValue, currency)})</div>
            <div><b>Inward:</b> +${fmtQty(row.inwardQty)} ${escapePrintHtml(row.unit)} (${formatCurrency(row.inwardValue, currency)})</div>
            <div><b>Outward:</b> -${fmtQty(row.outwardQty)} ${escapePrintHtml(row.unit)} (${formatCurrency(row.outwardValue, currency)})</div>
            <div><b>Closing:</b> ${fmtQty(row.closingQty)} ${escapePrintHtml(row.unit)} (${formatCurrency(row.closingValue, currency)})</div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Date</th><th>Type</th><th>Voucher / Ref</th><th>Particulars / Party</th>
                <th class="text-right">Inward (+)</th><th class="text-right">Outward (-)</th>
                <th class="text-right">Rate</th><th class="text-right">Value</th><th class="text-right">Balance</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </body>
      </html>
    `;
    printHtmlDocument(html, { title: `Stock Movement - ${row.item.name} (${period.label})` });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hv-surface border border-[var(--border-primary)] rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 hv-elevated border-b border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400 shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                {row.item.name}
              </h3>
              {row.item.code && (
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-lg hv-surface border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  {row.item.code}
                </span>
              )}
              <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                {period.label} ({period.fromDate} → {period.toDate})
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {isHindi
                ? `श्रेणी: ${row.category} · HSN: ${row.item.hsnSacCode || '—'} · यूनिट: ${row.unit}`
                : `Group: ${row.category} · HSN/SAC: ${row.item.hsnSacCode || '—'} · Unit: ${row.unit}`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintMovement}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isHindi ? 'प्रिंट लेजर' : 'Print Period Movement'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-2 rounded-xl hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 4-Metric Period Reconciliation Strip */}
        <div className="p-4 border-b border-[var(--border-primary)] grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0 tabular-nums">
          <div className="hv-elevated border border-[var(--border-subtle)] rounded-xl p-3">
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
              {isHindi ? 'प्रारंभिक स्टॉक (Opening)' : 'Opening Stock'}
            </p>
            <p className="text-base font-extrabold font-mono text-[var(--text-primary)] mt-1">
              {fmtQty(row.openingQty)} {row.unit}
            </p>
            <p className="text-xs font-mono text-[var(--text-muted)]">
              {formatCurrency(row.openingValue, currency)}
            </p>
          </div>

          <div className="hv-elevated border border-[var(--border-subtle)] rounded-xl p-3">
            <p className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>{isHindi ? 'आवक (Purchase / Prod)' : 'Inward (Pur / Prod)'}</span>
            </p>
            <p className="text-base font-extrabold font-mono text-emerald-400 mt-1">
              +{fmtQty(row.inwardQty)} {row.unit}
            </p>
            <p className="text-xs font-mono text-[var(--text-muted)]">
              {formatCurrency(row.inwardValue, currency)}
              {row.productionQty > 0 ? ` · Prod +${fmtQty(row.productionQty)}` : ''}
            </p>
          </div>

          <div className="hv-elevated border border-[var(--border-subtle)] rounded-xl p-3">
            <p className="text-[11px] font-semibold text-sky-400 flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{isHindi ? 'जावक (Sales / Consump)' : 'Outward (Sales / Consump)'}</span>
            </p>
            <p className="text-base font-extrabold font-mono text-sky-400 mt-1">
              -{fmtQty(row.outwardQty)} {row.unit}
            </p>
            <p className="text-xs font-mono text-[var(--text-muted)]">
              {formatCurrency(row.outwardValue, currency)}
              {row.consumptionQty > 0 ? ` · Consump -${fmtQty(row.consumptionQty)}` : ''}
            </p>
          </div>

          <div className="hv-elevated border border-[var(--border-subtle)] rounded-xl p-3">
            <p className="text-[11px] font-semibold text-indigo-400">
              {isHindi ? 'अंतिम स्टॉक (Closing)' : 'Closing Stock'}
            </p>
            <p
              className={`text-base font-extrabold font-mono mt-1 ${
                row.closingQty < 0 ? 'text-rose-400' : 'text-indigo-400'
              }`}
            >
              {fmtQty(row.closingQty)} {row.unit}
            </p>
            <p className="text-xs font-mono text-[var(--text-muted)]">
              {formatCurrency(row.closingValue, currency)} (@ {formatCurrency(row.effectiveRate, currency)})
            </p>
          </div>
        </div>

        {/* Chronological Period Movements Table */}
        <div className="flex-1 min-h-0 overflow-auto p-4">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead className="sticky top-0 z-10 hv-elevated text-[var(--text-secondary)] border-b border-[var(--border-primary)]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">Date</th>
                <th className="py-2.5 px-3 font-semibold">Type</th>
                <th className="py-2.5 px-3 font-semibold">Ref / Voucher</th>
                <th className="py-2.5 px-3 font-semibold">Party / Particulars</th>
                <th className="py-2.5 px-3 font-semibold text-right">Inward (+)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Outward (-)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Rate</th>
                <th className="py-2.5 px-3 font-semibold text-right">Value</th>
                <th className="py-2.5 px-3 font-semibold text-right">Running Bal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-primary)] font-mono">
              {row.movements.map((mov) => {
                const badge = MOVEMENT_BADGE_MAP[mov.type];
                return (
                  <tr key={mov.id} className="hover:bg-[var(--hover-surface)] transition">
                    <td className="py-2.5 px-3 text-[var(--text-secondary)]">{mov.date || '—'}</td>
                    <td className="py-2.5 px-3 font-sans">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap ${badge.cls}`}>
                        {isHindi ? badge.labelHi : badge.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-[var(--text-primary)]">{mov.refNumber}</td>
                    <td className="py-2.5 px-3 font-sans text-[var(--text-secondary)]">
                      <div>{mov.partyName}</div>
                      {mov.notes && mov.notes !== mov.partyName && (
                        <div className="text-[10px] text-[var(--text-muted)]">{mov.notes}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-400 font-bold">
                      {mov.inflow > 0 ? `+${fmtQty(mov.inflow)}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-sky-400 font-bold">
                      {mov.outflow > 0 ? `-${fmtQty(mov.outflow)}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[var(--text-secondary)]">
                      {formatCurrency(mov.rate, currency)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[var(--text-primary)]">
                      {formatCurrency(mov.value, currency)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold ${
                        mov.runningBalance < 0 ? 'text-rose-400' : 'text-indigo-400'
                      }`}
                    >
                      {fmtQty(mov.runningBalance)} {row.unit}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {row.movements.length <= 1 && (
            <p className="text-center text-xs text-[var(--text-muted)] py-6">
              {isHindi
                ? `${period.label} अवधि के दौरान इस आइटम में कोई स्टॉक लेनदेन नहीं हुआ।`
                : `No stock inward or outward transactions recorded for this item during ${period.label}.`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
