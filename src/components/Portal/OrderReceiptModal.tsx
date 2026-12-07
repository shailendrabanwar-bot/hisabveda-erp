import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Printer,
  Settings2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { PortalOrder } from '../../types';
import {
  computeReceiptTaxSummary,
  formatInrAmount,
  formatReceiptDate,
  generateOrderReceiptPdf,
  loadIssuerGstinSetting,
  OFFICIAL_RECEIPT_ISSUER,
  PORTAL_PLAN_CATALOG,
  saveIssuerGstinSetting,
} from '../../utils/customerPortal';

interface OrderReceiptModalProps {
  order: PortalOrder | null;
  canEditIssuerSettings?: boolean;
  onClose: () => void;
}

export const OrderReceiptModal: React.FC<OrderReceiptModalProps> = ({
  order,
  canEditIssuerSettings = false,
  onClose,
}) => {
  const [issuerGstin, setIssuerGstin] = useState<string>(() => loadIssuerGstinSetting());
  const [gstinDraft, setGstinDraft] = useState<string>(() => loadIssuerGstinSetting());
  const [showGstinSettings, setShowGstinSettings] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  if (!order) return null;

  const editionTitle = PORTAL_PLAN_CATALOG[order.edition]?.title || order.edition;
  const validityLabel =
    order.validity === 'LIFETIME'
      ? 'Lifetime License (One-Time)'
      : order.validity === 'ANNUAL'
        ? 'Annual License (1 Year)'
        : '7-Day Trial';
  const tax = computeReceiptTaxSummary(order.amountInr, issuerGstin);

  const handleSaveGstin = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveIssuerGstinSetting(gstinDraft);
    setIssuerGstin(saved);
    setGstinDraft(saved);
    setSavedNotice(true);
    setShowGstinSettings(false);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:bg-white print:p-0">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl my-auto shadow-2xl overflow-hidden text-slate-800 print:border-none print:shadow-none print:max-w-none">
        {/* Action Bar (hidden when printing) */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {OFFICIAL_RECEIPT_ISSUER.documentTitle}
              </h3>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {order.receiptNumber}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEditIssuerSettings && (
              <button
                type="button"
                onClick={() => setShowGstinSettings((prev) => !prev)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                <span>{issuerGstin ? 'Issuer GSTIN' : 'Add Issuer GSTIN'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => generateOrderReceiptPdf(order, issuerGstin)}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-900 cursor-pointer"
              aria-label="Close receipt modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional Issuer GSTIN Settings Drawer */}
        {canEditIssuerSettings && showGstinSettings && (
          <form
            onSubmit={handleSaveGstin}
            className="bg-amber-50 border-b border-amber-200 px-5 py-3 flex flex-wrap items-end justify-between gap-3 text-xs print:hidden"
          >
            <div className="flex-1 min-w-[220px]">
              <label className="block font-bold text-amber-900 mb-1">
                Optional Issuer GSTIN (Leave blank for Non-GST Official Receipt)
              </label>
              <input
                type="text"
                value={gstinDraft}
                onChange={(e) => setGstinDraft(e.target.value.toUpperCase())}
                maxLength={20}
                placeholder="e.g., 23AABCH1234F1Z5 (or leave blank)"
                className="w-full bg-white border border-amber-300 rounded-lg px-3 py-1.5 font-mono text-slate-900 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
              >
                Save Setting
              </button>
              <button
                type="button"
                onClick={() => setShowGstinSettings(false)}
                className="px-3 py-1.5 rounded-lg bg-white border border-amber-200 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {savedNotice && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-5 py-2 text-xs font-semibold text-emerald-800 flex items-center gap-1.5 print:hidden">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Receipt issuer configuration updated.</span>
          </div>
        )}

        {/* Printable Official Receipt Document */}
        <div className="p-6 sm:p-8 space-y-6 bg-white">
          {/* Official Issuer Header */}
          <div className="bg-slate-900 text-white rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 print:bg-slate-900 print:text-white">
            <div className="space-y-1.5 max-w-md">
              <div className="text-lg sm:text-xl font-extrabold tracking-tight">
                {OFFICIAL_RECEIPT_ISSUER.issuerName}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {OFFICIAL_RECEIPT_ISSUER.address}
              </p>
              <p className="text-xs text-slate-200 font-medium">
                {OFFICIAL_RECEIPT_ISSUER.contactLine}
              </p>
              {tax.hasIssuerGstin && (
                <p className="text-xs text-amber-300 font-mono">
                  Issuer GSTIN: {tax.issuerGstin}
                </p>
              )}
            </div>

            <div className="sm:text-right space-y-1 shrink-0">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                {OFFICIAL_RECEIPT_ISSUER.documentTitle}
              </div>
              <div className="text-sm font-bold font-mono tabular-nums">
                {order.receiptNumber}
              </div>
              <div className="text-xs text-slate-300 tabular-nums">
                Date: {formatReceiptDate(order.createdAtMs)}
              </div>
              <div className="pt-1">
                <span
                  className={`inline-block px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                    order.status === 'PAID'
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                      : order.status === 'PENDING_VERIFICATION'
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                        : 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                  }`}
                >
                  {order.status === 'PAID'
                    ? 'Paid'
                    : order.status === 'PENDING_VERIFICATION'
                      ? 'Pending Verification'
                      : 'Cancelled'}
                </span>
              </div>
            </div>
          </div>

          {/* Customer / Licensee Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border border-slate-200 rounded-xl p-4 bg-slate-50/70 text-xs">
            <div className="space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Issued To / Licensee
              </div>
              <div className="text-sm font-bold text-slate-900">
                {order.businessName || order.customerName || order.ownerEmail}
              </div>
              {order.customerName && (
                <div className="text-slate-700">Contact: {order.customerName}</div>
              )}
              <div className="text-slate-600">{order.ownerEmail}</div>
              {order.phone && (
                <div className="text-slate-600 font-mono tabular-nums">
                  Mobile: {order.phone}
                </div>
              )}
              {order.address && (
                <div className="text-slate-600 leading-relaxed">{order.address}</div>
              )}
              {order.customerGstin && (
                <div className="text-slate-800 font-mono pt-0.5">
                  Customer GSTIN: {order.customerGstin}
                </div>
              )}
            </div>

            <div className="space-y-1.5 sm:text-right">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Payment &amp; License Metadata
              </div>
              <div className="text-slate-700">
                Method: <span className="font-semibold text-slate-900">{order.paymentMethod}</span>
              </div>
              {order.paymentReference && (
                <div className="text-slate-700 font-mono tabular-nums">
                  Reference: <span className="font-semibold text-slate-900">{order.paymentReference}</span>
                </div>
              )}
              {order.licenseId && (
                <div className="text-slate-700 font-mono tabular-nums">
                  License ID: <span className="font-semibold text-slate-900">{order.licenseId}</span>
                </div>
              )}
            </div>
          </div>

          {/* Line Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-x-auto w-full">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Software Edition &amp; Plan</th>
                  <th className="py-3 px-4">Validity</th>
                  <th className="py-3 px-4 text-right">Amount (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="py-3.5 px-4">
                    <div className="font-bold text-slate-900">
                      HisabVeda ERP — {editionTitle}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      Commercial Desktop &amp; Web ERP Software License
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-slate-700 font-medium">
                    {validityLabel}
                  </td>
                  <td className="py-3.5 px-4 text-right font-bold text-slate-900 font-mono tabular-nums">
                    {formatInrAmount(tax.totalAmountInr)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Totals Summary */}
          <div className="flex justify-end">
            <div className="w-full sm:w-72 space-y-2 text-xs">
              {tax.hasIssuerGstin ? (
                <>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Taxable Value</span>
                    <span className="font-mono tabular-nums">
                      ₹{tax.baseAmountInr.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>GST (18% Included)</span>
                    <span className="font-mono tabular-nums">
                      ₹{tax.gstAmountInr.toFixed(2)}
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-slate-500 text-[11px] text-right">
                  Non-GST Official Receipt (No separate GST charged)
                </div>
              )}

              <div className="flex items-center justify-between bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3 font-extrabold text-sm text-indigo-950">
                <span>Total Paid</span>
                <span className="font-mono tabular-nums">
                  {formatInrAmount(tax.totalAmountInr)}
                </span>
              </div>
            </div>
          </div>

          {/* Footer Disclaimer */}
          <div className="border-t border-slate-200 pt-4 text-[11px] text-slate-500 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Computer-generated {OFFICIAL_RECEIPT_ISSUER.documentTitle}. Valid without physical signature.
            </span>
            <span className="font-medium text-slate-600">
              {OFFICIAL_RECEIPT_ISSUER.issuerName} · {OFFICIAL_RECEIPT_ISSUER.phone}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
