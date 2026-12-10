import React, { useState, useEffect } from 'react';
import { Printer, X, Building2, CheckCircle2, AlertCircle, Download, Sliders, Loader2 } from 'lucide-react';
import { AppData, DebitCreditNote } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { AppConfiguration, loadAppConfig, saveAppConfig } from '../../utils/appConfig';
import { printDomElement } from '../../utils/printReport';
import { exportElementToPdf } from '../../utils/pdfExport';
import { formatCompanyContactLine, formatCompanyFullAddress } from '../../utils/invoicePrintHelpers';
import {
  PrintConfigPanel,
  getPaperPaddingClass,
  getPaperWidthClass,
  getPrintCopyBadgeText
} from '../Common/PrintConfigPanel';
import { PrintFormatSelectorModal, PrintPaperSize } from '../Common/PrintFormatSelectorModal';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';

interface DebitCreditNotePrintModalProps {
  note: DebitCreditNote;
  data: AppData;
  isHindi: boolean;
  onClose: () => void;
}

export const DebitCreditNotePrintModal: React.FC<DebitCreditNotePrintModalProps> = ({
  note,
  data,
  isHindi,
  onClose
}) => {
  const currency = data.company.currency || 'INR';
  const [printConfig, setPrintConfig] = useState<AppConfiguration>(() => loadAppConfig());
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [showPrintFormatSelector, setShowPrintFormatSelector] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const syncConfig = () => setPrintConfig(loadAppConfig());
    window.addEventListener('sna_config_updated', syncConfig);
    return () => window.removeEventListener('sna_config_updated', syncConfig);
  }, []);

  const isDebit = note.type === 'DEBIT_NOTE';
  const isThermal =
    printConfig.defaultPaperSize === 'Thermal-3inch' ||
    printConfig.defaultPaperSize === 'Thermal-58mm';
  const copyBadge = getPrintCopyBadgeText(printConfig.printCopyLabel);
  const fontScaleStyle =
    printConfig.printFontScale === 'compact'
      ? { fontSize: '92%' }
      : printConfig.printFontScale === 'large'
      ? { fontSize: '108%' }
      : undefined;

  const matchedParty = (data.parties || []).find(
    (p) =>
      (note.partyId && p.id === note.partyId) ||
      p.name.trim().toLowerCase() === (note.partyName || '').trim().toLowerCase()
  );
  const partyGstin = note.partyGstin || matchedParty?.gstin || '';
  const partyAddress = matchedParty?.address || '';
  const partyState = matchedParty?.state || '';

  const subtotal = Number(note.subtotal) || 0;
  const totalDiscount = Number(note.totalDiscount) || 0;
  const taxableValue = Math.max(0, subtotal - totalDiscount);
  const cgstAmount = Number(note.cgstAmount) || 0;
  const sgstAmount = Number(note.sgstAmount) || 0;
  const igstAmount = Number(note.igstAmount) || 0;
  const roundOff = Number(note.roundOff) || 0;
  const grandTotal = Number(note.grandTotal) || 0;

  const handlePaperSizeQuickChange = (nextPaperSize: AppConfiguration['defaultPaperSize']) => {
    const updated = { ...printConfig, defaultPaperSize: nextPaperSize };
    saveAppConfig(updated);
    setPrintConfig(updated);
  };

  const handlePrint = () => {
    setShowPrintFormatSelector(true);
  };

  const handleConfirmPrintFormat = (nextPaperSize: PrintPaperSize, nextOrientation: 'portrait' | 'landscape') => {
    const updated: AppConfiguration = {
      ...printConfig,
      defaultPaperSize: nextPaperSize,
      printOrientation: nextOrientation,
    };
    saveAppConfig(updated);
    setPrintConfig(updated);
    setShowPrintFormatSelector(false);
    requestAnimationFrame(() => {
      setTimeout(() => {
        printDomElement('printable-debit-credit-note', {
          paperSize: nextPaperSize,
          orientation: nextOrientation,
          marginMode: updated.printMargins,
          title: `${isDebit ? 'DebitNote' : 'CreditNote'}_${note.noteNumber}`,
        });
      }, 60);
    });
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    setPdfNotice(null);
    const prefix = isDebit ? 'DebitNote' : 'CreditNote';
    const ok = await exportElementToPdf('printable-debit-credit-note', {
      filename: `${prefix}_${note.noteNumber}_${note.partyName || 'Party'}`,
      paperSize: printConfig.defaultPaperSize,
      orientation: printConfig.printOrientation,
      marginMode: printConfig.printMargins,
      scale: 2
    });
    setIsDownloadingPdf(false);
    if (ok) {
      setPdfNotice({
        type: 'success',
        text: isHindi ? 'PDF सफलतापूर्वक डाउनलोड हो गया!' : 'PDF downloaded successfully!'
      });
      setTimeout(() => setPdfNotice(null), 3500);
    } else {
      setPdfNotice({
        type: 'error',
        text: isHindi
          ? 'PDF डाउनलोड करने में समस्या आई। कृपया पुनः प्रयास करें।'
          : 'Could not generate PDF file. Please try again.'
      });
      setTimeout(() => setPdfNotice(null), 4500);
    }
  };

  const dialogMaxWidthClass =
    printConfig.printOrientation === 'landscape' && !isThermal ? 'max-w-5xl' : 'max-w-4xl';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className={`print-preview-dialog hv-surface border rounded-2xl w-full ${dialogMaxWidthClass} max-h-[92vh] flex flex-col overflow-hidden shadow-2xl`}>
        {/* Modal Top Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4 hv-elevated border-b shrink-0 no-print">
          <div className="flex items-center gap-2 text-[var(--text-primary)] font-bold text-sm flex-wrap">
            <span>
              {isDebit
                ? (isHindi ? 'डेबिट नोट प्रिंट / PDF' : 'Debit Note (Purchase Return) Preview')
                : (isHindi ? 'क्रेडिट नोट प्रिंट / PDF' : 'Credit Note (Sales Return) Preview')}
            </span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-semibold border ${isDebit ? 'hv-pill-rose' : 'hv-pill-emerald'}`}>
              {note.noteNumber}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {/* Quick Paper Size Switcher */}
            <div className="flex items-center gap-1 bg-[var(--bg-surface)] p-1 rounded-xl border border-[var(--border-primary)]">
              {(
                [
                  { id: 'A4', label: 'A4' },
                  { id: 'A5', label: 'A5' },
                  { id: 'Letter', label: 'Letter' },
                  { id: 'Legal', label: 'Legal' },
                  { id: 'Thermal-3inch', label: 'POS 80mm' },
                  { id: 'Thermal-58mm', label: 'POS 58mm' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => handlePaperSizeQuickChange(fmt.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                    printConfig.defaultPaperSize === fmt.id
                      ? 'bg-indigo-600 text-white hv-keep-white shadow'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--hover-surface)]'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowConfigPanel((prev) => !prev)}
              className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border transition cursor-pointer ${
                showConfigPanel
                  ? 'hv-pill-amber'
                  : 'hv-surface hover:bg-[var(--hover-surface)] text-[var(--text-primary)]'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{isHindi ? 'प्रिंट सेटिंग्स' : 'Print Config'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-bold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isDownloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>{isDownloadingPdf ? (isHindi ? 'PDF बन रहा है...' : 'Saving PDF...') : (isHindi ? 'PDF डाउनलोड' : 'Download PDF')}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-4 py-2 rounded-xl transition cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>{isHindi ? 'प्रिंट करें' : 'Print'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hv-surface hover:bg-[var(--hover-surface)] rounded-xl border transition cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {showConfigPanel && (
          <PrintConfigPanel
            config={printConfig}
            onChange={setPrintConfig}
            isHindi={isHindi}
            docKind="invoice"
          />
        )}

        {pdfNotice && (
          <div className={`${pdfNotice.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'} text-white hv-keep-white px-4 py-2 text-xs font-bold flex items-center gap-2 shrink-0 no-print`}>
            {pdfNotice.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{pdfNotice.text}</span>
          </div>
        )}

        {/* Printable Paper Canvas */}
        <div className="overflow-y-auto overflow-x-auto flex-1 bg-[var(--bg-canvas)] py-3 px-2 sm:px-4">
          <div
            id="printable-debit-credit-note"
            style={fontScaleStyle}
            className={`mx-auto bg-white text-slate-900 font-sans print:p-0 print:m-0 ${
              isThermal
                ? 'p-3 text-xs'
                : getPaperPaddingClass(printConfig.printMargins)
            } ${getPaperWidthClass(printConfig.defaultPaperSize, printConfig.printOrientation)}`}
          >
            {copyBadge && (
              <div className="flex justify-end mb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 border border-slate-300 px-2 py-0.5 rounded">
                  {copyBadge}
                </span>
              </div>
            )}

            {/* Header */}
            {isThermal ? (
              <div className="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
                <h1 className="text-sm font-black uppercase text-slate-900">{getSafeCompanyDisplayName(data.company)}</h1>
                {formatCompanyFullAddress(data.company) && (
                  <p className="text-[10px] text-slate-700">{formatCompanyFullAddress(data.company)}</p>
                )}
                {formatCompanyContactLine(data.company, ' · ', { compact: true }) && (
                  <p className="text-[10px] text-slate-700">
                    {formatCompanyContactLine(data.company, ' · ', { compact: true })}
                  </p>
                )}
                {data.company.gstin && <p className="text-[10px] font-mono text-slate-700">GSTIN: {data.company.gstin}</p>}
                <div className="mt-1.5 inline-block px-2 py-0.5 bg-slate-900 text-white font-bold text-[10px] rounded uppercase">
                  {isDebit ? 'DEBIT NOTE (DR. NOTE)' : 'CREDIT NOTE (CR. NOTE)'}
                </div>
                <div className="mt-1 text-[11px] font-mono font-bold">
                  #{note.noteNumber} | {note.date}
                </div>
              </div>
            ) : (
              <div className="flex justify-between items-start border-b-2 border-slate-800 pb-4 mb-5 gap-4">
                <div className="flex items-start gap-3">
                  {printConfig.showCompanyLogoOnPrint && (
                    data.company.logoUrl ? (
                      <img
                        src={data.company.logoUrl}
                        alt={getSafeCompanyDisplayName(data.company)}
                        className="max-h-14 max-w-[140px] object-contain rounded"
                      />
                    ) : (
                      <Building2 className="w-8 h-8 text-indigo-700 shrink-0 mt-0.5" />
                    )
                  )}
                  <div>
                    <h1 className="text-xl font-extrabold text-slate-900">{getSafeCompanyDisplayName(data.company)}</h1>
                    {formatCompanyFullAddress(data.company) && (
                      <p className="text-xs text-slate-600 mt-1 max-w-md">{formatCompanyFullAddress(data.company)}</p>
                    )}
                    <p className="text-xs text-slate-600 mt-0.5">
                      {data.company.gstin ? <>GSTIN: <span className="font-semibold font-mono">{data.company.gstin}</span>{formatCompanyContactLine(data.company) ? ' | ' : ''}</> : null}
                      {formatCompanyContactLine(data.company, ' | ')}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`inline-block text-white font-black text-xs px-3 py-1 rounded tracking-wider uppercase ${
                      isDebit ? 'bg-rose-700' : 'bg-emerald-700'
                    }`}
                  >
                    {isDebit ? 'DEBIT NOTE (PURCHASE RETURN)' : 'CREDIT NOTE (SALES RETURN)'}
                  </span>
                  <p className="text-xs font-bold text-slate-800 mt-2">
                    Note No: <span className="font-mono text-indigo-700">{note.noteNumber}</span>
                  </p>
                  <p className="text-xs text-slate-600">Date: {note.date}</p>
                </div>
              </div>
            )}

            {/* Party & Original Document Details */}
            <div className={`grid ${isThermal ? 'grid-cols-1 gap-1.5 p-2 mb-3' : 'grid-cols-2 gap-4 p-3.5 mb-5'} bg-slate-50 rounded-xl border border-slate-200 text-xs`}>
              <div>
                <p className="text-slate-500 uppercase text-[10px] font-bold">
                  {isDebit ? 'Vendor / Supplier Details:' : 'Customer / Party Details:'}
                </p>
                <p className="text-sm font-extrabold text-slate-900">{note.partyName}</p>
                {partyGstin && (
                  <p className="font-mono text-[11px] text-slate-700 mt-0.5">GSTIN: {partyGstin}</p>
                )}
                {partyAddress && !isThermal && (
                  <p className="text-[11px] text-slate-600 mt-0.5">{partyAddress}{partyState ? `, ${partyState}` : ''}</p>
                )}
              </div>
              <div className={isThermal ? 'text-left border-t border-dashed border-slate-300 pt-1.5' : 'text-right'}>
                <p className="text-slate-500 uppercase text-[10px] font-bold">Original Document Reference:</p>
                <p className="text-xs font-mono font-bold text-slate-800">
                  {note.originalInvoiceNo || 'Direct Adjustment'}
                  {note.originalInvoiceDate ? ` (${note.originalInvoiceDate})` : ''}
                </p>
                {note.reason && (
                  <p className="text-[11px] text-slate-700 mt-1">
                    <span className="font-semibold">Reason:</span> {note.reason}
                  </p>
                )}
              </div>
            </div>

            {/* Line Items Table */}
            <table className={`w-full text-left border-collapse border border-slate-300 mb-4 ${isThermal ? 'text-[10px]' : 'text-xs'}`}>
              <thead>
                <tr className="bg-slate-800 text-white font-bold text-[10px] uppercase">
                  <th className="border border-slate-300 p-2">#</th>
                  <th className="border border-slate-300 p-2">Item / Particulars</th>
                  {!isThermal && <th className="border border-slate-300 p-2">HSN/SAC</th>}
                  <th className="border border-slate-300 p-2 text-right">Qty</th>
                  <th className="border border-slate-300 p-2 text-right">Rate</th>
                  {!isThermal && <th className="border border-slate-300 p-2 text-right">GST %</th>}
                  <th className="border border-slate-300 p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(note.items || []).map((item, idx) => (
                  <tr key={item.id || idx} className="border-b border-slate-200">
                    <td className="border border-slate-300 p-2 font-mono text-slate-600">{idx + 1}</td>
                    <td className="border border-slate-300 p-2 font-semibold text-slate-800">
                      {item.itemName}
                      {item.discountPercent > 0 && (
                        <span className="text-[10px] text-emerald-700 ml-1">(-{item.discountPercent}%)</span>
                      )}
                    </td>
                    {!isThermal && (
                      <td className="border border-slate-300 p-2 font-mono text-slate-600">{item.hsnSacCode || '-'}</td>
                    )}
                    <td className="border border-slate-300 p-2 text-right font-mono">
                      {item.quantity} {item.unit || ''}
                    </td>
                    <td className="border border-slate-300 p-2 text-right font-mono">
                      {formatCurrency(item.rate, currency)}
                    </td>
                    {!isThermal && (
                      <td className="border border-slate-300 p-2 text-right font-mono">
                        {item.taxRate}%
                      </td>
                    )}
                    <td className="border border-slate-300 p-2 text-right font-mono font-bold text-slate-900">
                      {formatCurrency(item.totalAmount, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Tax Summary & Totals */}
            <div className={`flex ${isThermal ? 'flex-col gap-2' : 'justify-between items-start gap-6'} mb-6`}>
              <div className="flex-1 text-xs">
                {note.remarks && (
                  <div className="border border-slate-200 p-3 rounded-lg bg-slate-50">
                    <span className="font-bold text-slate-700 uppercase text-[10px] block">Remarks / Narration:</span>
                    <p className="text-slate-800 italic mt-0.5">{note.remarks}</p>
                  </div>
                )}
              </div>

              <div className={`${isThermal ? 'w-full' : 'w-72'} border border-slate-300 rounded-xl p-3 bg-slate-50 text-xs space-y-1.5 tabular-nums`}>
                <div className="flex justify-between text-slate-600">
                  <span>Taxable Value:</span>
                  <span className="font-mono font-semibold">{formatCurrency(taxableValue, currency)}</span>
                </div>
                {totalDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount:</span>
                    <span className="font-mono">-{formatCurrency(totalDiscount, currency)}</span>
                  </div>
                )}
                {igstAmount > 0 ? (
                  <div className="flex justify-between text-slate-700">
                    <span>IGST:</span>
                    <span className="font-mono">{formatCurrency(igstAmount, currency)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-slate-700">
                      <span>CGST:</span>
                      <span className="font-mono">{formatCurrency(cgstAmount, currency)}</span>
                    </div>
                    <div className="flex justify-between text-slate-700">
                      <span>SGST:</span>
                      <span className="font-mono">{formatCurrency(sgstAmount, currency)}</span>
                    </div>
                  </>
                )}
                {Math.abs(roundOff) > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Round Off:</span>
                    <span className="font-mono">{roundOff >= 0 ? '+' : ''}{roundOff.toFixed(2)}</span>
                  </div>
                )}
                <div className="border-t border-slate-300 pt-1.5 flex justify-between font-black text-sm text-slate-900">
                  <span>Grand Total:</span>
                  <span className={`font-mono ${isDebit ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {formatCurrency(grandTotal, currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Signatory */}
            {printConfig.showAuthorizedSignatory && !isThermal && (
              <div className="flex justify-between items-end pt-8 border-t border-slate-300 text-xs text-slate-700">
                <div>
                  <p className="text-[10px] text-slate-500">Receiver&apos;s Signature</p>
                  <div className="h-8" />
                  <p className="border-t border-dashed border-slate-400 pt-1 font-semibold">Accepted By Party</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-slate-900 mb-6">For {getSafeCompanyDisplayName(data.company)}</p>
                  {data.company.signatureUrl && (
                    <img
                      src={data.company.signatureUrl}
                      alt="Authorized Signatory"
                      className="max-h-12 ml-auto mb-1 object-contain"
                    />
                  )}
                  <p className="border-t border-dashed border-slate-400 pt-1 font-bold">
                    {data.company.authorizedSignatory || 'Authorised Signatory'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <PrintFormatSelectorModal
        isOpen={showPrintFormatSelector}
        isHindi={isHindi}
        currentPaperSize={printConfig.defaultPaperSize}
        currentOrientation={printConfig.printOrientation}
        documentLabel={`${isDebit ? 'Debit Note' : 'Credit Note'} #${note.noteNumber}`}
        onConfirmPrint={handleConfirmPrintFormat}
        onClose={() => setShowPrintFormatSelector(false)}
      />
    </div>
  );
};
