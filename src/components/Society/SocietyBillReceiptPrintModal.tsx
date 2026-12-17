import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Download,
  Landmark,
  Loader2,
  MessageCircle,
  Printer,
  Sliders,
  Smartphone,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CompanyDetails,
  SocietyMaintenanceBill,
  SocietyReceipt,
  SocietySettings,
} from '../../types';
import { formatCurrency } from '../../utils/storage';
import { AppConfiguration, loadAppConfig, saveAppConfig } from '../../utils/appConfig';
import { printDomElement } from '../../utils/printReport';
import { exportElementToPdf } from '../../utils/pdfExport';
import { buildUpiPaymentUri } from '../../utils/erpSmartHelpers';
import { numberToIndianWords } from '../../utils/numberToWords';
import { resolveBankRemittanceInfo } from '../../utils/invoicePrintHelpers';
import { getSafeCompanyDisplayName } from '../../utils/companyProfile';
import {
  buildSocietyWhatsAppReminderUrl,
  formatBillingMonthLabel,
  getBillingFrequencyMonths,
  normalizeSocietySettings,
} from '../../utils/societyManagement';
import { PrintConfigPanel, getPaperPaddingClass, getPaperWidthClass } from '../Common/PrintConfigPanel';
import { PrintFormatSelectorModal, PrintPaperSize } from '../Common/PrintFormatSelectorModal';

export interface SocietyBillReceiptPrintModalProps {
  mode: 'BILL' | 'RECEIPT';
  bill: SocietyMaintenanceBill;
  receipt?: SocietyReceipt;
  settings?: SocietySettings;
  company: CompanyDetails;
  isHindi: boolean;
  onClose: () => void;
}

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export const SocietyBillReceiptPrintModal: React.FC<SocietyBillReceiptPrintModalProps> = ({
  mode,
  bill,
  receipt,
  settings: rawSettings,
  company,
  isHindi,
  onClose,
}) => {
  const settings = normalizeSocietySettings(rawSettings);
  const currency = company.currency || 'INR';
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

  const societyTitle =
    (settings.societyName || '').trim() || getSafeCompanyDisplayName(company, 'Housing Society');
  const bankInfo = resolveBankRemittanceInfo({
    ...company,
    upiId: settings.upiId || company.upiId,
  });

  // Strict Society GST visibility rule:
  // When society GST is OFF (or bill was generated GST-free), hide all GST fields/columns completely.
  const showGstFields = Boolean(settings.gstApplicable && bill.gstApplied && (bill.totalTax || 0) > 0);

  const billingMonths = bill.billingMonths || getBillingFrequencyMonths(bill.billingFrequency);
  const monthLabel = formatBillingMonthLabel(bill.billingMonth, bill.billingFrequency, bill.billingPeriodLabel);
  const cycleShortLabel =
    billingMonths === 3
      ? 'Quarterly (3 Months)'
      : billingMonths === 6
        ? 'Half-Yearly (6 Months)'
        : billingMonths === 12
          ? 'Yearly (12 Months)'
          : 'Monthly';
  const previousArrears = Math.max(0, r2(bill.previousArrears || 0));
  const lateFee =
    mode === 'RECEIPT'
      ? Math.max(0, r2(receipt?.lateFeeCollected || 0))
      : Math.max(0, r2(bill.lateFeeApplied || 0));
  const currentTotalWithArrears = r2((bill.grandTotal || 0) + previousArrears + (mode === 'BILL' ? lateFee : 0));
  const amountPaid = Math.max(0, r2(bill.amountPaid || 0));
  const balanceDue = Math.max(
    0,
    r2((bill.grandTotal || 0) + previousArrears + (mode === 'BILL' ? lateFee : 0) - amountPaid)
  );

  const qrAmount = mode === 'RECEIPT' ? r2(receipt?.totalReceived || 0) : Math.max(balanceDue, 0);
  const upiUri =
    bankInfo.hasUpiId && (qrAmount > 0 || mode === 'BILL')
      ? buildUpiPaymentUri({
          upiId: bankInfo.upiId,
          payeeName: societyTitle,
          amount: mode === 'BILL' ? qrAmount : 0,
          note: `${bill.unitNumber} ${monthLabel} Maint`,
        })
      : '';

  const addressParts = [company.address, company.city, company.state, company.pincode]
    .map((s) => (s || '').trim())
    .filter(Boolean);
  const fullAddress = addressParts.join(', ');

  const isThermal =
    printConfig.defaultPaperSize === 'Thermal-3inch' ||
    printConfig.defaultPaperSize === 'Thermal-58mm';
  const paperWidthClass = getPaperWidthClass(printConfig.defaultPaperSize, printConfig.printOrientation);
  const paperPaddingClass = getPaperPaddingClass(printConfig.printMargins);

  const docElementId = 'printable-society-document';
  const docCode = mode === 'RECEIPT' && receipt ? receipt.receiptNumber : bill.billNumber;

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
        printDomElement(docElementId, {
          paperSize: nextPaperSize,
          orientation: nextOrientation,
          marginMode: updated.printMargins,
          title: `${mode === 'RECEIPT' ? 'Receipt' : 'Maintenance_Bill'}_${docCode}`,
        });
      }, 60);
    });
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    setPdfNotice(null);
    const filename = `${mode === 'RECEIPT' ? 'Society_Receipt' : 'Maintenance_Bill'}_${bill.unitNumber}_${bill.billingMonth}_${docCode}`;
    const ok = await exportElementToPdf(docElementId, {
      filename,
      paperSize: printConfig.defaultPaperSize,
      orientation: printConfig.printOrientation,
      marginMode: printConfig.printMargins,
      scale: 2,
    });
    setIsDownloadingPdf(false);
    if (ok) {
      setPdfNotice({
        type: 'success',
        text: isHindi ? 'PDF सफलतापूर्वक डाउनलोड हो गया!' : 'PDF downloaded successfully!',
      });
      setTimeout(() => setPdfNotice(null), 3500);
    } else {
      setPdfNotice({
        type: 'error',
        text: isHindi
          ? 'PDF डाउनलोड करने में समस्या आई। कृपया पुनः प्रयास करें।'
          : 'Failed to export PDF. Please try Print -> Save as PDF.',
      });
      setTimeout(() => setPdfNotice(null), 4500);
    }
  };

  const whatsappUrl = buildSocietyWhatsAppReminderUrl({
    societyName: societyTitle,
    memberName: bill.memberName,
    mobile: bill.mobile || '',
    unitLabel: `${bill.wingName} - ${bill.unitNumber}`,
    totalDue: mode === 'RECEIPT' && receipt ? receipt.totalReceived : balanceDue,
    dueDate: bill.dueDate,
    billNumber: bill.billNumber,
    billingPeriodLabel: monthLabel,
    upiId: bankInfo.hasUpiId ? bankInfo.upiId : undefined,
    isHindi,
  });

  const amountWordsSource =
    mode === 'RECEIPT' && receipt ? receipt.totalReceived : currentTotalWithArrears;
  const amountWords =
    currency === 'INR'
      ? numberToIndianWords(amountWordsSource)
      : `${currency} ${amountWordsSource.toFixed(2)} Only`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="print-preview-dialog hv-surface border rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Controls */}
        <div className="p-4 hv-elevated border-b flex flex-wrap items-center justify-between gap-2 shrink-0 no-print">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {mode === 'RECEIPT'
                ? isHindi
                  ? 'सोसाइटी मेंटेनेंस रसीद'
                  : 'Society Maintenance Receipt Preview'
                : isHindi
                  ? 'सोसाइटी मेंटेनेंस बिल'
                  : 'Society Maintenance Bill Preview'}
            </h3>
            <span className="text-xs font-mono font-semibold text-[var(--text-secondary)]">
              {docCode}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowConfigPanel((p) => !p)}
              className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border transition cursor-pointer ${
                showConfigPanel
                  ? 'hv-pill-amber'
                  : 'hv-surface hover:bg-[var(--hover-surface)] text-[var(--text-primary)]'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{isHindi ? 'प्रिंट सेटिंग्स' : 'Print Config'}</span>
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{isHindi ? 'WhatsApp भेजें' : 'WhatsApp'}</span>
            </a>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition cursor-pointer disabled:opacity-60"
            >
              {isDownloadingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>{isHindi ? 'PDF डाउनलोड' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPrintFormatSelector(true)}
              className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl hv-surface hover:bg-[var(--hover-surface)] border text-[var(--text-primary)] transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isHindi ? 'प्रिंट करें' : 'Print'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hv-surface hover:bg-[var(--hover-surface)] border text-[var(--text-secondary)] cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {pdfNotice && (
          <div
            className={`px-4 py-2 text-xs font-semibold flex items-center gap-2 border-b ${
              pdfNotice.type === 'success' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{pdfNotice.text}</span>
          </div>
        )}

        {showConfigPanel && (
          <div className="p-4 border-b hv-elevated shrink-0">
            <PrintConfigPanel isHindi={isHindi} />
          </div>
        )}

        {/* Printable Document Canvas */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-900/50 flex justify-center">
          <div
            id={docElementId}
            className={`bg-white text-slate-900 shadow-xl border border-slate-300 ${paperWidthClass} ${paperPaddingClass} mx-auto`}
            style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
          >
            {/* Society Header */}
            <div className="border-b-2 border-slate-800 pb-4 mb-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-700 shrink-0" />
                  <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 uppercase">
                    {societyTitle}
                  </h1>
                </div>
                {settings.registrationNumber && (
                  <p className="text-xs font-semibold text-slate-700">
                    Reg. No.: <span className="font-mono">{settings.registrationNumber}</span>
                  </p>
                )}
                {fullAddress && <p className="text-xs text-slate-600">{fullAddress}</p>}
                <p className="text-xs text-slate-600">
                  {[
                    company.phone ? `Ph: ${company.phone}` : '',
                    company.email ? `Email: ${company.email}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {showGstFields && company.gstin && (
                  <p className="text-xs font-semibold text-slate-800">
                    GSTIN: <span className="font-mono">{company.gstin}</span>
                  </p>
                )}
              </div>

              <div className="sm:text-right shrink-0">
                <div className="inline-block border border-slate-800 px-3 py-1.5 bg-slate-50">
                  <p className="text-xs font-extrabold tracking-wider uppercase text-slate-900">
                    {mode === 'RECEIPT'
                      ? 'MAINTENANCE RECEIPT'
                      : showGstFields
                        ? 'TAX INVOICE (MAINTENANCE)'
                        : 'MAINTENANCE BILL (NON-GST)'}
                  </p>
                </div>
                <div className="mt-2 text-xs text-slate-700 space-y-0.5 tabular-nums">
                  {mode === 'RECEIPT' && receipt ? (
                    <>
                      <p>
                        Receipt No: <strong className="font-mono text-slate-900">{receipt.receiptNumber}</strong>
                      </p>
                      <p>
                        Receipt Date: <strong>{receipt.date}</strong>
                      </p>
                      <p>
                        Against Bill: <strong className="font-mono">{bill.billNumber}</strong>
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        Bill No: <strong className="font-mono text-slate-900">{bill.billNumber}</strong>
                      </p>
                      <p>
                        Billing Period: <strong>{monthLabel}</strong>
                      </p>
                      <p>
                        Billing Cycle: <strong>{cycleShortLabel}</strong>
                      </p>
                      <p>
                        Bill Date: <strong>{bill.billDate}</strong>
                      </p>
                      <p>
                        Due Date: <strong className="text-rose-700">{bill.dueDate}</strong>
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Member & Unit Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4 border border-slate-300 bg-slate-50/70 p-3 text-xs">
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Member & Flat / Unit Details
                </p>
                <p className="font-bold text-sm text-slate-900">{bill.memberName}</p>
                <p className="text-slate-700">
                  Unit: <strong>{bill.wingName} · {bill.unitNumber}</strong> ·{' '}
                  {bill.ownershipType === 'TENANT' ? 'Tenant / Rented' : 'Owner Occupied'}
                </p>
                <p className="text-slate-700">
                  Area: <strong className="tabular-nums">{bill.areaSqFt} Sq.Ft.</strong> · Parking Slots:{' '}
                  <strong className="tabular-nums">{bill.parkingSlots}</strong>
                </p>
                {(bill.mobile || bill.email) && (
                  <p className="text-slate-600">
                    {[bill.mobile, bill.email].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>

              <div className="space-y-1 sm:text-right">
                {mode === 'RECEIPT' && receipt ? (
                  <>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Collection Details
                    </p>
                    <p className="text-slate-800">
                      Payment Mode: <strong>{receipt.paymentMode.replace('_', ' ')}</strong>
                    </p>
                    <p className="text-slate-700">
                      Deposited Into: <strong>{receipt.depositAccountName}</strong>
                    </p>
                    {receipt.referenceNo && (
                      <p className="text-slate-700">
                        Ref / Cheque / UTR: <strong className="font-mono">{receipt.referenceNo}</strong>
                      </p>
                    )}
                    <p className="text-slate-700">
                      Billing Period: <strong>{monthLabel}</strong>
                      {billingMonths > 1 ? ` (${cycleShortLabel})` : ''}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Dues & Status Summary
                    </p>
                    <p className="text-slate-700">
                      Bill Status:{' '}
                      <strong
                        className={
                          bill.status === 'PAID'
                            ? 'text-emerald-700'
                            : bill.status === 'PARTIAL'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                        }
                      >
                        {bill.status}
                      </strong>
                    </p>
                    <p className="text-slate-700 tabular-nums">
                      Current Bill: <strong>{formatCurrency(bill.grandTotal, currency)}</strong>
                    </p>
                    <p className="text-slate-700 tabular-nums">
                      Previous Arrears: <strong>{formatCurrency(previousArrears, currency)}</strong>
                    </p>
                    <p className="text-sm font-extrabold text-slate-900 tabular-nums">
                      Net Payable: {formatCurrency(balanceDue, currency)}
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Particulars Table */}
            {mode === 'BILL' ? (
              <div className="mb-4 overflow-x-auto">
                <table className="w-full border-collapse border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-800">
                      <th className="border border-slate-300 px-2.5 py-2 text-left w-10">#</th>
                      <th className="border border-slate-300 px-2.5 py-2 text-left">Maintenance Particulars</th>
                      <th className="border border-slate-300 px-2.5 py-2 text-right">Qty / Basis</th>
                      <th className="border border-slate-300 px-2.5 py-2 text-right">Rate</th>
                      <th className="border border-slate-300 px-2.5 py-2 text-right">Amount</th>
                      {showGstFields && (
                        <>
                          <th className="border border-slate-300 px-2 py-2 text-center">SAC</th>
                          <th className="border border-slate-300 px-2 py-2 text-right">CGST</th>
                          <th className="border border-slate-300 px-2 py-2 text-right">SGST</th>
                        </>
                      )}
                      <th className="border border-slate-300 px-2.5 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {bill.lines.map((line, idx) => (
                      <tr key={line.id}>
                        <td className="border border-slate-300 px-2.5 py-1.5 text-slate-600">{idx + 1}</td>
                        <td className="border border-slate-300 px-2.5 py-1.5 font-medium text-slate-900">
                          {line.headName}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5 text-right text-slate-700">
                          {line.calculationType === 'PER_SQ_FT'
                            ? `${line.quantity} SqFt${(line.billingMonths || billingMonths) > 1 ? ` × ${line.billingMonths || billingMonths}M` : ''}`
                            : line.calculationType === 'PER_PARKING_SLOT'
                              ? `${line.quantity} Slot${(line.billingMonths || billingMonths) > 1 ? ` × ${line.billingMonths || billingMonths}M` : ''}`
                              : (line.billingMonths || billingMonths) > 1
                                ? `${line.billingMonths || billingMonths} Mos`
                                : 'Fixed'}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5 text-right text-slate-700">
                          {formatCurrency(line.rate, currency)}
                          {(line.billingMonths || billingMonths) > 1 ? '/mo' : ''}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5 text-right font-medium">
                          {formatCurrency(line.amount, currency)}
                        </td>
                        {showGstFields && (
                          <>
                            <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-slate-600">
                              {line.hsnSacCode || '999598'}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-right text-slate-700">
                              {line.cgstAmount > 0 ? formatCurrency(line.cgstAmount, currency) : '—'}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-right text-slate-700">
                              {line.sgstAmount > 0 ? formatCurrency(line.sgstAmount, currency) : '—'}
                            </td>
                          </>
                        )}
                        <td className="border border-slate-300 px-2.5 py-1.5 text-right font-semibold text-slate-900">
                          {formatCurrency(showGstFields ? line.totalAmount : line.amount, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              receipt && (
                <div className="mb-4">
                  <table className="w-full border-collapse border border-slate-300 text-xs">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800">
                        <th className="border border-slate-300 px-3 py-2 text-left">Receipt Particulars</th>
                        <th className="border border-slate-300 px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      <tr>
                        <td className="border border-slate-300 px-3 py-2">
                          Maintenance Charges Received against Bill <strong>{bill.billNumber}</strong> ({monthLabel})
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-semibold">
                          {formatCurrency(receipt.amount, currency)}
                        </td>
                      </tr>
                      {receipt.lateFeeCollected > 0 && (
                        <tr>
                          <td className="border border-slate-300 px-3 py-2">Late Payment Penalty / Interest</td>
                          <td className="border border-slate-300 px-3 py-2 text-right font-semibold">
                            {formatCurrency(receipt.lateFeeCollected, currency)}
                          </td>
                        </tr>
                      )}
                      <tr className="bg-slate-100 font-bold text-sm">
                        <td className="border border-slate-300 px-3 py-2 text-slate-900">Total Amount Received</td>
                        <td className="border border-slate-300 px-3 py-2 text-right text-slate-900">
                          {formatCurrency(receipt.totalReceived, currency)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )
            )}

            {/* Totals + UPI QR + Bank Block */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start border-t border-slate-300 pt-4">
              {/* Left: Bank & UPI QR */}
              <div className="sm:col-span-7 space-y-2 text-xs">
                <p className="font-bold uppercase tracking-wider text-slate-600 text-[11px]">
                  Amount in Words
                </p>
                <p className="font-semibold text-slate-800 bg-slate-50 border border-slate-200 px-2.5 py-1.5">
                  {amountWords}
                </p>

                <div className="flex flex-wrap items-start gap-4 pt-1">
                  {upiUri && !isThermal && (
                    <div className="border border-slate-300 p-2 bg-white text-center shrink-0">
                      <QRCodeSVG value={upiUri} size={86} level="M" />
                      <p className="text-[10px] font-bold text-slate-700 mt-1 flex items-center justify-center gap-1">
                        <Smartphone className="w-3 h-3" /> Scan & Pay UPI
                      </p>
                    </div>
                  )}

                  <div className="space-y-0.5 text-xs text-slate-700">
                    <p className="font-bold text-slate-900 flex items-center gap-1">
                      <Landmark className="w-3.5 h-3.5" /> Society Bank / UPI Remittance
                    </p>
                    <p>
                      A/c Name: <strong>{company.accountHolderName || societyTitle}</strong>
                    </p>
                    {company.bankName && (
                      <p>
                        Bank: <strong>{company.bankName}</strong>
                        {company.branch ? ` (${company.branch})` : ''}
                      </p>
                    )}
                    {company.accountNumber && (
                      <p className="font-mono">
                        A/c No: <strong>{company.accountNumber}</strong> · IFSC: <strong>{company.ifscCode}</strong>
                      </p>
                    )}
                    {bankInfo.hasUpiId && (
                      <p className="font-mono">
                        UPI ID: <strong>{bankInfo.upiId}</strong>
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Numeric Totals */}
              <div className="sm:col-span-5 border border-slate-300 bg-slate-50 p-3 text-xs space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    {billingMonths === 3
                      ? 'Current Quarter Charges (3M)'
                      : billingMonths === 6
                        ? 'Current Half-Year Charges (6M)'
                        : billingMonths === 12
                          ? 'Current Annual Charges (12M)'
                          : 'Current Month Charges'}
                  </span>
                  <span className="font-semibold">{formatCurrency(bill.currentChargesTotal, currency)}</span>
                </div>
                {showGstFields && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-600">CGST ({bill.gstRate / 2}%)</span>
                      <span>{formatCurrency(bill.cgstAmount, currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">SGST ({bill.gstRate / 2}%)</span>
                      <span>{formatCurrency(bill.sgstAmount, currency)}</span>
                    </div>
                  </>
                )}
                {Math.abs(bill.roundOff || 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Round Off</span>
                    <span>{formatCurrency(bill.roundOff, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-300 pt-1.5 font-semibold text-slate-900">
                  <span>Current Bill Total</span>
                  <span>{formatCurrency(bill.grandTotal, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Previous Arrears</span>
                  <span>{formatCurrency(previousArrears, currency)}</span>
                </div>
                {lateFee > 0 && (
                  <div className="flex justify-between text-amber-800">
                    <span>Late Payment Fee</span>
                    <span>{formatCurrency(lateFee, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-emerald-700">
                  <span>Paid Against Bill</span>
                  <span>- {formatCurrency(amountPaid, currency)}</span>
                </div>
                <div className="flex justify-between border-t-2 border-slate-800 pt-1.5 text-sm font-extrabold text-slate-900">
                  <span>{mode === 'RECEIPT' ? 'Remaining Balance' : 'Net Payable'}</span>
                  <span>{formatCurrency(balanceDue, currency)}</span>
                </div>
              </div>
            </div>

            {/* Footer / Signature */}
            <div className="mt-6 pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-[11px] text-slate-600">
              <div className="max-w-md">
                <p className="font-bold text-slate-800 mb-0.5">Society Notes & Instructions</p>
                <p>{settings.termsAndNotes || bill.notes}</p>
              </div>
              <div className="sm:text-right shrink-0 pt-4 sm:pt-0">
                <p className="font-bold text-slate-900">For {societyTitle}</p>
                <p className="mt-6 text-[11px] font-semibold border-t border-slate-400 pt-1 inline-block">
                  Authorised Signatory / Hon. Secretary
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showPrintFormatSelector && (
        <PrintFormatSelectorModal
          isOpen={showPrintFormatSelector}
          isHindi={isHindi}
          currentPaperSize={printConfig.defaultPaperSize}
          currentOrientation={printConfig.printOrientation}
          onConfirm={handleConfirmPrintFormat}
          onClose={() => setShowPrintFormatSelector(false)}
        />
      )}
    </div>
  );
};
