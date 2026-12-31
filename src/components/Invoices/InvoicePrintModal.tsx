import React, { useState, useEffect } from 'react';
import { Printer, X, Download, Mail, Sliders, Loader2, CheckCircle2, MessageCircle, Minus, Plus } from 'lucide-react';
import { SalesInvoice, CompanyDetails, AppData } from '../../types';
import { createBlankCompanyDetails, formatCurrency } from '../../utils/storage';
import { AppConfiguration, loadAppConfig, saveAppConfig } from '../../utils/appConfig';
import { printDomElement } from '../../utils/printReport';
import { formatCompanyContactLine, formatCompanyFullAddress } from '../../utils/invoicePrintHelpers';
import { exportElementToPdf } from '../../utils/pdfExport';
import { PrintConfigPanel } from '../Common/PrintConfigPanel';
import { PrintFormatSelectorModal, PrintPaperSize } from '../Common/PrintFormatSelectorModal';
import { resolveBankRemittanceInfo } from '../../utils/invoicePrintHelpers';
import { buildWhatsAppInvoiceShareUrl } from '../../utils/enterpriseErpHelpers';
import { InvoicePrintTemplate } from './InvoicePrintTemplate';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';

interface InvoicePrintModalProps {
  invoice: SalesInvoice;
  data?: AppData;
  company?: CompanyDetails;
  isHindi: boolean;
  onClose: () => void;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({
  invoice,
  data,
  company: propCompany,
  isHindi,
  onClose
}) => {
  const company: CompanyDetails = propCompany || data?.company || createBlankCompanyDetails();

  const currency = company.currency || 'INR';
  const bankInfo = resolveBankRemittanceInfo(company);
  const upiId = bankInfo.upiId;
  const hasUpiId = bankInfo.hasUpiId;
  const [qrMode, setQrMode] = useState<'UPI' | 'DATA'>(() =>
    currency === 'INR' && hasUpiId ? 'UPI' : 'DATA'
  );
  const [showAdvanceDetails, setShowAdvanceDetails] = useState<boolean>(() =>
    Boolean(invoice?.showAdvanceOnInvoice ?? ((invoice?.amountPaid || 0) > 0))
  );
  const [printConfig, setPrintConfig] = useState<AppConfiguration>(() => loadAppConfig());
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [showPrintFormatSelector, setShowPrintFormatSelector] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [mobileZoom, setMobileZoom] = useState<number>(1);
  const [pdfNotice, setPdfNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [whatsappPhone, setWhatsappPhone] = useState<string>(() => {
    const matchedParty = (data?.parties || []).find(
      (p) =>
        (invoice.partyId && p.id === invoice.partyId) ||
        p.name.toLowerCase().trim() === (invoice.partyName || '').toLowerCase().trim()
    );
    return matchedParty?.phone || '';
  });

  useEffect(() => {
    const syncConfig = () => setPrintConfig(loadAppConfig());
    window.addEventListener('sna_config_updated', syncConfig);
    return () => window.removeEventListener('sna_config_updated', syncConfig);
  }, []);

  const grandTotal = invoice?.grandTotal || 0;
  const amountPaid = Number(invoice?.amountPaid || 0);
  const balancePayable = Math.max(0, Math.round((grandTotal - amountPaid) * 100) / 100);
  const isThermal = printConfig.defaultPaperSize === 'Thermal-3inch' || printConfig.defaultPaperSize === 'Thermal-58mm';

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
        printDomElement('printable-invoice', {
          paperSize: nextPaperSize,
          orientation: nextOrientation,
          marginMode: updated.printMargins,
          title: `Invoice_${invoice.invoiceNumber}`,
        });
      }, 60);
    });
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    setPdfNotice(null);
    const filename = `Invoice_${invoice.invoiceNumber}_${invoice.partyName || 'Customer'}`;
    const ok = await exportElementToPdf('printable-invoice', {
      filename,
      paperSize: printConfig.defaultPaperSize,
      orientation: printConfig.printOrientation,
      marginMode: printConfig.printMargins,
      scale: 2
    });
    setIsDownloadingPdf(false);
    if (ok) {
      setPdfNotice({ type: 'success', text: isHindi ? 'PDF सफलतापूर्वक डाउनलोड हो गया!' : 'PDF downloaded successfully!' });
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

  const handleShareEmail = () => {
    const safeCompanyName = getSafeCompanyDisplayName(company);
    const subject = encodeURIComponent(`Tax Invoice ${invoice.invoiceNumber} - ${safeCompanyName}`);
    const itemsSummary = invoice.items
      .map((item, i) => `${i + 1}. ${item.itemName} (Qty: ${item.quantity} ${item.unit}) - ${formatCurrency(item.totalAmount, currency)}`)
      .join('\n');

    const bodyText =
      `Dear ${invoice.partyName},\n\n` +
      `Greetings from ${safeCompanyName}.\n\n` +
      `Please find the invoice summary for Tax Invoice ${invoice.invoiceNumber}:\n\n` +
      `--------------------------------------------------\n` +
      `Invoice Number : ${invoice.invoiceNumber}\n` +
      `Invoice Date   : ${invoice.date}\n` +
      `Due Date       : ${invoice.dueDate}\n` +
      `Place of Supply: ${invoice.placeOfSupply}\n` +
      `--------------------------------------------------\n\n` +
      `Item Breakdown:\n${itemsSummary}\n\n` +
      `--------------------------------------------------\n` +
      `Grand Total    : ${formatCurrency(invoice.grandTotal, currency)}\n` +
      (showAdvanceDetails
        ? `Advance / Paid : ${formatCurrency(amountPaid, currency)}${invoice.advanceNote ? ` (${invoice.advanceNote})` : ''}\n` +
          `Balance Due    : ${formatCurrency(balancePayable, currency)}\n`
        : '') +
      `Payment Status : ${invoice.status}\n` +
      `--------------------------------------------------\n\n` +
      `Bank Remittance Details:\n` +
      `A/c Holder: ${company.accountHolderName || safeCompanyName}\n` +
      `Bank Name : ${company.bankName}\n` +
      `Account No: ${company.accountNumber}\n` +
      `IFSC Code : ${company.ifscCode}${company.branch ? ` (${company.branch})` : ''}\n` +
      (hasUpiId ? `UPI ID    : ${upiId}\n` : '') +
      `\nThank you for your business.\n\n` +
      `Best regards,\n` +
      `${safeCompanyName}\n` +
      (formatCompanyFullAddress(company) ? `${formatCompanyFullAddress(company)}\n` : '') +
      (formatCompanyContactLine(company, ' | ') || `Phone: ${company.phone || ''} | Email: ${company.email || ''}`);

    window.location.href = `mailto:?subject=${subject}&body=${encodeURIComponent(bodyText)}`;
  };

  const dialogMaxWidthClass =
    printConfig.printOrientation === 'landscape' && !isThermal ? 'max-w-5xl' : 'max-w-4xl';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className={`print-preview-dialog hv-surface border rounded-2xl w-full ${dialogMaxWidthClass} max-h-[92vh] flex flex-col shadow-2xl md:overflow-hidden print:overflow-hidden`}>
        {/* Modal Top Control Bar */}
        <div className="p-4 hv-elevated border-b flex flex-wrap items-center justify-between gap-2 shrink-0 no-print">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {isHindi ? 'इनवॉइस प्रिंट पूर्वावलोकन' : 'Official Tax Invoice Preview'}
            </h3>
            <span className="text-xs hv-pill-indigo border px-2 py-0.5 rounded-full font-semibold">
              {invoice.invoiceNumber}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <label className="flex items-center gap-1.5 hv-surface hover:bg-[var(--hover-surface)] border text-[var(--text-primary)] text-xs font-semibold px-3 py-2 rounded-xl cursor-pointer transition select-none">
              <input
                type="checkbox"
                checked={showAdvanceDetails}
                onChange={(e) => setShowAdvanceDetails(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
              />
              <span>{isHindi ? 'एडवांस व वास्तविक भुगतान' : 'Show Advance & Balance'}</span>
            </label>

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

            <div className="flex items-center hv-input border border-emerald-600/40 rounded-xl overflow-hidden">
              <input
                type="tel"
                value={whatsappPhone}
                onChange={(e) => setWhatsappPhone(e.target.value)}
                placeholder={isHindi ? 'ग्राहक WhatsApp नं.' : 'Customer Phone'}
                className="w-32 bg-transparent text-[var(--text-primary)] text-xs px-2.5 py-2 outline-none font-mono placeholder:font-sans placeholder:text-[var(--text-muted)]"
              />
              <a
                href={buildWhatsAppInvoiceShareUrl({
                  invoice,
                  company,
                  partyPhone: whatsappPhone,
                  balancePayable: showAdvanceDetails && amountPaid > 0 ? balancePayable : grandTotal,
                  isHindi,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 bg-green-600 hover:bg-green-500 text-white hv-keep-white text-xs font-bold px-3 py-2 shadow-md transition cursor-pointer"
                title={isHindi ? 'WhatsApp पर बिल व UPI लिंक भेजें' : 'Send Bill & UPI Details on WhatsApp'}
              >
                <MessageCircle className="w-4 h-4" />
                <span>{isHindi ? 'WhatsApp भेजें' : 'Send on WhatsApp'}</span>
              </a>
            </div>

            <button
              type="button"
              onClick={handleShareEmail}
              className="flex items-center gap-1.5 bg-sky-600 hover:bg-sky-500 text-white hv-keep-white text-xs font-semibold px-3 py-2 rounded-xl shadow-md transition cursor-pointer"
            >
              <Mail className="w-4 h-4" />
              <span>{isHindi ? 'ईमेल' : 'Email'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-xs font-semibold px-3.5 py-2 rounded-xl shadow-md transition cursor-pointer disabled:opacity-60"
            >
              {isDownloadingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>{isDownloadingPdf ? (isHindi ? 'PDF बन रहा है...' : 'Saving PDF...') : (isHindi ? 'PDF डाउनलोड' : 'Download PDF')}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-semibold px-4 py-2 rounded-xl shadow-md transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{isHindi ? 'प्रिंट करें' : 'Print'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hv-surface rounded-xl hover:bg-[var(--hover-surface)] transition cursor-pointer border"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 1-Click Page Size & Format Switcher */}
        <div className="px-3 sm:px-4 py-2 hv-surface border-b flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 no-print">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1">
              {isHindi ? 'प्रिंट लेआउट:' : 'Page Size / Format:'}
            </span>
            <button
              type="button"
              onClick={() => {
                const updated: AppConfiguration = { ...printConfig, defaultPaperSize: 'A4', invoicePrintTheme: 'GST_STANDARD' };
                saveAppConfig(updated);
                setPrintConfig(updated);
              }}
              className={`px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer whitespace-nowrap ${
                printConfig.defaultPaperSize === 'A4' && (printConfig.invoicePrintTheme || 'GST_STANDARD') === 'GST_STANDARD'
                  ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                  : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? 'A4 GST स्टैंडर्ड' : 'A4 GST Standard'}
            </button>
            <button
              type="button"
              onClick={() => {
                const updated: AppConfiguration = { ...printConfig, defaultPaperSize: 'A4', invoicePrintTheme: 'MODERN' };
                saveAppConfig(updated);
                setPrintConfig(updated);
              }}
              className={`px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer whitespace-nowrap ${
                printConfig.defaultPaperSize === 'A4' && printConfig.invoicePrintTheme === 'MODERN'
                  ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                  : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? 'A4 आधुनिक थीम' : 'A4 Modern Theme'}
            </button>
            <button
              type="button"
              onClick={() => {
                const updated: AppConfiguration = { ...printConfig, defaultPaperSize: 'A5' };
                saveAppConfig(updated);
                setPrintConfig(updated);
              }}
              className={`px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer whitespace-nowrap ${
                printConfig.defaultPaperSize === 'A5'
                  ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                  : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? 'A5 हाफ-पेज' : 'A5 Half-Page'}
            </button>
            <button
              type="button"
              onClick={() => {
                const updated: AppConfiguration = { ...printConfig, defaultPaperSize: 'Letter' };
                saveAppConfig(updated);
                setPrintConfig(updated);
              }}
              className={`px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer whitespace-nowrap ${
                printConfig.defaultPaperSize === 'Letter'
                  ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                  : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? 'Letter (8.5×11)' : 'US Letter'}
            </button>
            <button
              type="button"
              onClick={() => {
                const updated: AppConfiguration = { ...printConfig, defaultPaperSize: 'Legal' };
                saveAppConfig(updated);
                setPrintConfig(updated);
              }}
              className={`px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer whitespace-nowrap ${
                printConfig.defaultPaperSize === 'Legal'
                  ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                  : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? 'Legal (8.5×14)' : 'Legal'}
            </button>
            <button
              type="button"
              onClick={() => {
                const nextSize: AppConfiguration['defaultPaperSize'] =
                  printConfig.defaultPaperSize === 'Thermal-58mm' ? 'Thermal-58mm' : 'Thermal-3inch';
                const updated: AppConfiguration = { ...printConfig, defaultPaperSize: nextSize };
                saveAppConfig(updated);
                setPrintConfig(updated);
              }}
              className={`px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer whitespace-nowrap ${
                isThermal
                  ? 'bg-cyan-600 text-white hv-keep-white border-cyan-500 font-extrabold'
                  : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? 'थर्मल POS रसीद' : 'Thermal POS (80/58mm)'}
            </button>
          </div>

          {isThermal && (
            <div className="inline-flex items-center hv-canvas border rounded-lg p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  const updated: AppConfiguration = { ...printConfig, defaultPaperSize: 'Thermal-3inch' };
                  saveAppConfig(updated);
                  setPrintConfig(updated);
                }}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  printConfig.defaultPaperSize === 'Thermal-3inch'
                    ? 'bg-cyan-600 text-white hv-keep-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                80mm (3&quot;)
              </button>
              <button
                type="button"
                onClick={() => {
                  const updated: AppConfiguration = { ...printConfig, defaultPaperSize: 'Thermal-58mm' };
                  saveAppConfig(updated);
                  setPrintConfig(updated);
                }}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  printConfig.defaultPaperSize === 'Thermal-58mm'
                    ? 'bg-cyan-600 text-white hv-keep-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                58mm (2&quot;)
              </button>
            </div>
          )}
        </div>

        {/* Collapsible Print Configuration Panel */}
        {showConfigPanel && (
          <PrintConfigPanel
            config={printConfig}
            onChange={setPrintConfig}
            isHindi={isHindi}
            docKind="invoice"
            allowThermal={true}
          />
        )}

        {/* PDF Toast Feedback */}
        {pdfNotice && (
          <div className={`${pdfNotice.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'} text-white hv-keep-white px-4 py-2 text-xs font-bold flex items-center gap-2 shrink-0 no-print`}>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{pdfNotice.text}</span>
          </div>
        )}

        {/* Compact Mobile-Only Zoom Controls */}
        <div className="flex md:hidden items-center justify-between gap-2 px-3 py-1.5 hv-surface border-b text-xs shrink-0 no-print">
          <span className="text-[11px] font-semibold text-[var(--text-muted)]">
            {isHindi ? 'ज़ूम (दो उंगलियों से पिंच करें)' : 'Zoom (Pinch or tap)'}
          </span>
          <div className="inline-flex items-center hv-canvas border rounded-lg p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setMobileZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
              disabled={mobileZoom <= 0.5}
              aria-label={isHindi ? 'ज़ूम आउट' : 'Zoom out'}
              className="px-2 py-1 rounded hv-elevated text-[var(--text-primary)] disabled:opacity-40 cursor-pointer active:scale-95 transition"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileZoom(1)}
              aria-label={isHindi ? 'ज़ूम रीसेट करें' : 'Reset zoom to 100%'}
              className="min-w-[52px] px-2 py-1 rounded font-mono font-bold text-[11px] text-[var(--text-primary)] hover:bg-[var(--hover-surface)] cursor-pointer tabular-nums"
            >
              {Math.round(mobileZoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setMobileZoom((z) => Math.min(2, Math.round((z + 0.25) * 100) / 100))}
              disabled={mobileZoom >= 2}
              aria-label={isHindi ? 'ज़ूम इन' : 'Zoom in'}
              className="px-2 py-1 rounded hv-elevated text-[var(--text-primary)] disabled:opacity-40 cursor-pointer active:scale-95 transition"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Sheet Preview Area */}
        <div className="overflow-y-auto overflow-x-auto flex-1 bg-[var(--bg-canvas)] py-3 px-2 sm:px-4 touch-manipulation">
          <div
            className="md:!transform-none md:!w-auto print:!transform-none print:!w-auto"
            style={
              mobileZoom !== 1
                ? {
                    transform: `scale(${mobileZoom})`,
                    transformOrigin: 'top left',
                    width: `${100 / mobileZoom}%`,
                  }
                : undefined
            }
          >
            <InvoicePrintTemplate
              invoice={invoice}
              company={company}
              printConfig={printConfig}
              showAdvanceDetails={showAdvanceDetails}
              qrMode={qrMode}
              onChangeQrMode={setQrMode}
              isHindi={isHindi}
            />
          </div>
        </div>
      </div>

      <PrintFormatSelectorModal
        isOpen={showPrintFormatSelector}
        isHindi={isHindi}
        currentPaperSize={printConfig.defaultPaperSize}
        currentOrientation={printConfig.printOrientation}
        documentLabel={`Invoice #${invoice.invoiceNumber}`}
        onConfirmPrint={handleConfirmPrintFormat}
        onClose={() => setShowPrintFormatSelector(false)}
      />
    </div>
  );
};
