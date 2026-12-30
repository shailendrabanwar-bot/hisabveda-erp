import React from 'react';
import { Building2, Landmark, Smartphone, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { CompanyDetails, Currency, SalesInvoice } from '../../types';
import { formatCurrency } from '../../utils/storage';
import { AppConfiguration } from '../../utils/appConfig';
import {
  getPaperPaddingClass,
  getPaperWidthClass,
  getPrintCopyBadgeText,
} from '../Common/PrintConfigPanel';
import { getInvoicePrintHeaderInfo, getSafeCompanyDisplayName, resolveCompanyTaxProfile } from '../../utils/companyProfile';
import { buildUpiPaymentUri } from '../../utils/erpSmartHelpers';
import { numberToIndianWords } from '../../utils/numberToWords';
import {
  buildDispatchMetadataItems,
  buildHsnTaxSummary,
  formatCompanyContactLine,
  formatCompanyContactParts,
  formatCompanyFullAddress,
  formatCompanyStateLabel,
  formatQuantitySummary,
  resolveBankRemittanceInfo,
  resolvePartyStateDisplay,
} from '../../utils/invoicePrintHelpers';

export interface InvoicePrintTemplateProps {
  invoice: SalesInvoice;
  company: CompanyDetails;
  printConfig: AppConfiguration;
  showAdvanceDetails: boolean;
  qrMode: 'UPI' | 'DATA';
  onChangeQrMode?: (mode: 'UPI' | 'DATA') => void;
  isHindi?: boolean;
}

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export const InvoicePrintTemplate: React.FC<InvoicePrintTemplateProps> = ({
  invoice,
  company,
  printConfig,
  showAdvanceDetails,
  qrMode,
  onChangeQrMode,
}) => {
  const currency: Currency = company.currency || 'INR';
  const taxProfile = resolveCompanyTaxProfile(company);
  const printHeader = getInvoicePrintHeaderInfo(company, invoice);
  const bankInfo = resolveBankRemittanceInfo(company);

  const grandTotal = Number(invoice?.grandTotal) || 0;
  const amountPaid = Number(invoice?.amountPaid) || 0;
  const balancePayable = Math.max(0, r2(grandTotal - amountPaid));
  const qrPayableAmount = showAdvanceDetails && amountPaid > 0 ? balancePayable : grandTotal;
  const invoiceNumber = invoice?.invoiceNumber || 'INV-000';
  const companyDisplayName = getSafeCompanyDisplayName(company, 'Company');

  const upiPaymentUrl = bankInfo.hasUpiId
    ? buildUpiPaymentUri({
        upiId: bankInfo.upiId,
        payeeName: companyDisplayName,
        amount: qrPayableAmount,
        note: `Invoice ${invoiceNumber}`,
      })
    : '';

  const invoiceDataPayload = `GSTIN:${company.gstin || 'URP'}|INV:${invoiceNumber}|DATE:${invoice?.date || ''}|AMT:${grandTotal}|BUYER:${invoice?.partyGstin || invoice?.partyName || ''}`;

  const effectiveQrMode: 'UPI' | 'DATA' =
    qrMode === 'UPI' && bankInfo.hasUpiId && Boolean(upiPaymentUrl) ? 'UPI' : 'DATA';
  const showVerificationDataQr = !bankInfo.hasUpiId && Boolean(company.gstin) && !printHeader.hideTaxColumns;
  const showQrWidget = (bankInfo.hasUpiId && Boolean(upiPaymentUrl)) || showVerificationDataQr;
  const qrValue = effectiveQrMode === 'UPI' ? upiPaymentUrl : invoiceDataPayload;

  const isThermal =
    printConfig.defaultPaperSize === 'Thermal-3inch' ||
    printConfig.defaultPaperSize === 'Thermal-58mm';
  const isA5 = printConfig.defaultPaperSize === 'A5';
  const isModernTheme = !isThermal && printConfig.invoicePrintTheme === 'MODERN';
  const copyBadge = getPrintCopyBadgeText(printConfig.printCopyLabel);

  const items = invoice.items || [];
  const isMedicalMode =
    printConfig.industryPreset === 'MEDICAL_PHARMACY' ||
    Boolean(printConfig.enableDoctorPatientFields) ||
    Boolean(company.drugLicenseNo) ||
    Boolean(invoice.patientName || invoice.doctorName);
  const hasPharmacyColumns =
    isMedicalMode ||
    Boolean(printConfig.enableBatchExpiry) ||
    Boolean(taxProfile.batchGodownEnabled) ||
    items.some((it) => Boolean(it.batchNumber || it.mfgDate || it.expiryDate || it.packSize || it.mrp));
  const hasJewelleryColumns =
    printConfig.industryPreset === 'JEWELLERY_SHOWROOM' ||
    Boolean(printConfig.enableJewelleryFields) ||
    Boolean(invoice.oldGoldExchange?.enabled) ||
    items.some((it) =>
      Boolean(
        it.metalType ||
          it.purity ||
          it.huidNumber ||
          (Number(it.grossWeightGrams) || 0) > 0 ||
          (Number(it.netWeightGrams) || 0) > 0 ||
          (Number(it.makingChargesAmount) || 0) > 0
      )
    );
  const oldGoldExchangeValue =
    invoice.oldGoldExchange?.enabled && (Number(invoice.oldGoldExchange.exchangeValue) || 0) > 0
      ? r2(Number(invoice.oldGoldExchange.exchangeValue) || 0)
      : 0;
  const totalNetWeightGrams = items.reduce((sum, it) => sum + (Number(it.netWeightGrams) || 0), 0);
  const totalMakingCharges = r2(items.reduce((sum, it) => sum + (Number(it.makingChargesAmount) || 0), 0));
  const hasPatientPrescription = Boolean(
    invoice.patientName || invoice.patientAgeGender || invoice.doctorName
  );
  const showHsnCol = (printConfig.showHsnTaxBreakdown || hasPharmacyColumns || hasJewelleryColumns) && !printHeader.hideTaxColumns;
  const showFullTaxBreakdownCols = printConfig.showHsnTaxBreakdown && !printHeader.hideTaxColumns;
  const showPharmacyGstPctOnly = !showFullTaxBreakdownCols && hasPharmacyColumns && !printHeader.hideTaxColumns;
  const hasLineDiscounts = items.some((it) => (Number(it.discountPercent) || 0) > 0);
  const lineDiscountFallback = items.reduce(
    (sum, it) =>
      sum +
      (Number(it.quantity) || 0) * (Number(it.rate) || 0) * ((Number(it.discountPercent) || 0) / 100),
    0
  );
  const effectiveTotalDiscount =
    Number(invoice.totalDiscount) > 0
      ? Number(invoice.totalDiscount)
      : r2(lineDiscountFallback);

  const totalQtySummary = formatQuantitySummary(items);
  const roundOffAmount = r2(Number(invoice.roundOff) || 0);
  const totalTaxAmount = r2(
    (Number(invoice.cgstAmount) || 0) +
      (Number(invoice.sgstAmount) || 0) +
      (Number(invoice.igstAmount) || 0) +
      (Number(invoice.cessAmount) || 0)
  );
  const netSubtotal = r2((Number(invoice.subtotal) || 0) - effectiveTotalDiscount);

  const amountChargeableWords =
    currency === 'INR'
      ? numberToIndianWords(grandTotal)
      : `${currency} ${grandTotal.toFixed(2)} Only`;
  const taxAmountWords =
    currency === 'INR'
      ? numberToIndianWords(totalTaxAmount)
      : `${currency} ${totalTaxAmount.toFixed(2)} Only`;

  const declarationText =
    (company.declaration || '').trim() ||
    'We declare that this invoice shows the actual price of the goods/services described and that all particulars are true and correct.';

  const fullAddress = formatCompanyFullAddress(company);
  const contactLineCompact = formatCompanyContactLine(company, ' · ', { compact: true });
  const contactParts = formatCompanyContactParts(company);
  const companyStateLabel = formatCompanyStateLabel(company);
  const dispatchItems = buildDispatchMetadataItems(invoice);
  const hsnSummary = buildHsnTaxSummary(invoice);

  const buyerStateDisplay = resolvePartyStateDisplay(invoice.partyGstin, invoice.partyState);
  const buyerGstinDisplay =
    !invoice.partyGstin || invoice.partyGstin === 'URP' || invoice.partyGstCategory === 'UNREGISTERED'
      ? 'Unregistered / Consumer'
      : invoice.partyGstin;
  const buyerAddressDisplay = [invoice.partyAddress, invoice.partyCity, invoice.partyPincode]
    .filter((v, idx, arr) => Boolean(v && v.trim()) && arr.indexOf(v) === idx)
    .join(', ');

  const consigneeName = (invoice.shippingName || '').trim() || invoice.partyName;
  const consigneeAddress = (invoice.shippingAddress || '').trim() || buyerAddressDisplay;
  const consigneeRawGstin = (invoice.shippingGstin || '').trim() || invoice.partyGstin;
  const consigneeGstinDisplay =
    !consigneeRawGstin || consigneeRawGstin === 'URP' || (!invoice.shippingGstin && invoice.partyGstCategory === 'UNREGISTERED')
      ? 'Unregistered / Consumer'
      : consigneeRawGstin;
  const consigneeStateDisplay = resolvePartyStateDisplay(
    consigneeRawGstin,
    invoice.shippingState || invoice.partyState
  );
  const placeOfSupplyDisplay =
    (invoice.placeOfSupply || '').trim() ||
    invoice.shippingState ||
    invoice.partyState ||
    company.state ||
    taxProfile.country;

  const fontScaleStyle =
    printConfig.printFontScale === 'compact'
      ? { fontSize: '92%' }
      : printConfig.printFontScale === 'large'
      ? { fontSize: '108%' }
      : undefined;

  return (
    <div
      className={`bg-white text-slate-900 font-sans print:p-0 print:m-0 print:shadow-none print:bg-white mx-auto tabular-nums ${
        !isThermal ? 'hv-executive-invoice' : ''
      } ${
        isThermal
          ? 'p-3'
          : isA5
          ? 'p-4 sm:p-5'
          : getPaperPaddingClass(printConfig.printMargins)
      } ${getPaperWidthClass(printConfig.defaultPaperSize, printConfig.printOrientation)}`}
      style={fontScaleStyle}
      id="printable-invoice"
    >
      {/* Thermal Receipt Layout (80mm / 58mm POS) */}
      {isThermal ? (
        <div className="space-y-2.5 text-xs">
          <div className="flex flex-col items-center text-center border-b border-dashed border-slate-400 pb-2.5 gap-1">
            {printConfig.showCompanyLogoOnPrint && company.logoUrl && (
              <img
                src={company.logoUrl}
                alt={companyDisplayName}
                className="max-h-12 max-w-[140px] object-contain rounded"
              />
            )}
            <h1 className="text-base font-extrabold tracking-tight text-slate-900">
              {companyDisplayName}
            </h1>
            {fullAddress && (
              <p className="text-[11px] leading-snug text-slate-700">{fullAddress}</p>
            )}
            {(company.gstin || companyStateLabel) && (
              <p className="text-[11px] font-semibold text-slate-800">
                {company.gstin ? `GSTIN: ${company.gstin}` : ''}
                {company.gstin && companyStateLabel ? ' · ' : ''}
                {companyStateLabel}
              </p>
            )}
            {(company.drugLicenseNo || company.pharmacistDetails) && (
              <p className="text-[10px] font-semibold text-slate-700">
                {company.drugLicenseNo ? `DL No: ${company.drugLicenseNo}` : ''}
                {company.drugLicenseNo && company.pharmacistDetails ? ' · ' : ''}
                {company.pharmacistDetails ? `Pharmacist: ${company.pharmacistDetails}` : ''}
              </p>
            )}
            {company.fssaiNo && (
              <p className="text-[10px] font-mono font-bold text-slate-800">
                FSSAI Lic. No: {company.fssaiNo}
              </p>
            )}
            {contactLineCompact && (
              <p className="text-[11px] text-slate-600">
                {contactLineCompact}
              </p>
            )}
            <div className="mt-1 px-2.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider">
              {printHeader.title}
            </div>
            <p className="font-mono font-bold text-slate-900 text-xs">{invoiceNumber}</p>
            <p className="text-[11px] text-slate-700">Date: {invoice.date}</p>
            {(invoice.posCounterName || invoice.hotelFolio?.roomNumber) && (
              <p className="text-[10.5px] font-bold text-slate-900">
                {invoice.hotelFolio?.roomNumber
                  ? `Room ${invoice.hotelFolio.roomNumber} (${invoice.hotelFolio.roomType})`
                  : invoice.posCounterName}
              </p>
            )}
          </div>

          <div className="border-b border-dashed border-slate-400 pb-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Billed To</p>
            <p className="font-bold text-slate-900">{invoice.partyName}</p>
            {buyerAddressDisplay && <p className="text-[11px] text-slate-700">{buyerAddressDisplay}</p>}
            {(taxProfile.gstEnabled || (invoice.partyGstin && invoice.partyGstin !== 'URP')) && (
              <p className="text-[11px] font-mono text-slate-800">GSTIN: {buyerGstinDisplay}</p>
            )}
            {hasPatientPrescription && (
              <div className="mt-1 pt-1 border-t border-dashed border-slate-300 text-[10px] text-slate-800 space-y-0.5">
                {invoice.patientName && (
                  <p>
                    <span className="font-semibold">Patient:</span> {invoice.patientName}
                    {invoice.patientAgeGender ? ` (${invoice.patientAgeGender})` : ''}
                  </p>
                )}
                {invoice.doctorName && (
                  <p>
                    <span className="font-semibold">Prescribed By:</span> {invoice.doctorName}
                  </p>
                )}
              </div>
            )}
            {invoice.hotelFolio && (
              <div className="mt-1 pt-1 border-t border-dashed border-slate-300 text-[10px] text-slate-800 space-y-0.5">
                <p>
                  <span className="font-semibold">Check-In:</span>{' '}
                  <span className="font-mono">{invoice.hotelFolio.checkInAt.replace('T', ' ')}</span>
                </p>
                <p>
                  <span className="font-semibold">Check-Out:</span>{' '}
                  <span className="font-mono">{invoice.hotelFolio.checkOutAt.replace('T', ' ')}</span>
                </p>
                <p>
                  <span className="font-semibold">Stay:</span> {invoice.hotelFolio.nights} Night(s)
                  {invoice.hotelFolio.idProofNumber
                    ? ` · ${invoice.hotelFolio.idProofType || 'ID'}: ${invoice.hotelFolio.idProofNumber}`
                    : ''}
                </p>
              </div>
            )}
          </div>

          <table className="w-full text-left border-collapse text-[10px] border-b border-dashed border-slate-400">
            <thead>
              <tr className="border-y border-dashed border-slate-400 text-slate-700 font-bold">
                <th className="py-1 pr-1">Item</th>
                <th className="py-1 px-1 text-center">Qty</th>
                <th className="py-1 px-1 text-right">Rate</th>
                <th className="py-1 pl-1 text-right">Amt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="py-1 pr-1 font-medium text-slate-900">
                    <div>
                      {item.foodType && (
                        <span className="font-bold mr-1">
                          [{item.foodType === 'NON_VEG' ? 'NV' : item.foodType === 'EGG' ? 'EGG' : 'V'}]
                        </span>
                      )}
                      {item.itemName}
                      {item.portionLabel ? ` (${item.portionLabel})` : ''}
                    </div>
                    {(item.variantSize || item.variantColor || item.articleStyleNo || item.fabricMaterial) && (
                      <div className="text-[8.5px] font-semibold text-slate-800 leading-tight">
                        {[
                          item.variantSize ? `Size: ${item.variantSize}` : '',
                          item.variantColor ? `Color: ${item.variantColor}` : '',
                          item.articleStyleNo ? `Style: ${item.articleStyleNo}` : '',
                          item.fabricMaterial || '',
                        ].filter(Boolean).join(' · ')}
                      </div>
                    )}
                    {(item.brand || item.modelVariant) && (
                      <div className="text-[8.5px] text-slate-600">
                        {[item.brand, item.modelVariant].filter(Boolean).join(' • ')}
                      </div>
                    )}
                    {item.serialEntries && item.serialEntries.length > 0 && (
                      <div className="text-[8.5px] font-mono text-slate-800 leading-tight mt-0.5">
                        IMEI/SN: {item.serialEntries.map(se => se.imei2 ? `${se.imei1}/${se.imei2}` : se.imei1).join(', ')}
                      </div>
                    )}
                    {((item.warrantyMonths && item.warrantyMonths > 0) || item.warrantyExpiryDate) && (
                      <div className="text-[8.5px] font-semibold text-slate-700 leading-tight">
                        Warranty: {item.warrantyMonths ? `${item.warrantyMonths}M` : ''}
                        {item.warrantyExpiryDate ? ` (Till ${item.warrantyExpiryDate})` : ''}
                      </div>
                    )}
                    {(item.packSize || item.batchNumber || item.mfgDate || item.expiryDate || item.mrp) && (
                      <div className="text-[8.5px] font-mono text-slate-600">
                        {[
                          item.packSize ? item.packSize : '',
                          item.batchNumber ? `B:${item.batchNumber}` : '',
                          item.mfgDate ? `M:${item.mfgDate.slice(0, 7)}` : '',
                          item.expiryDate ? `E:${item.expiryDate.slice(0, 7)}` : '',
                          item.mrp ? `MRP:${formatCurrency(item.mrp, currency)}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                    {(item.metalType || item.purity || item.huidNumber || (Number(item.grossWeightGrams) || 0) > 0 || (Number(item.netWeightGrams) || 0) > 0) && (
                      <div className="text-[8.5px] font-mono text-slate-800 leading-tight">
                        {[
                          [item.metalType, item.purity].filter(Boolean).join(' '),
                          item.huidNumber ? `HUID:${item.huidNumber}` : '',
                          (Number(item.grossWeightGrams) || 0) > 0 ? `G.Wt:${Number(item.grossWeightGrams).toFixed(3)}g` : '',
                          (Number(item.netWeightGrams) || 0) > 0 ? `N.Wt:${Number(item.netWeightGrams).toFixed(3)}g` : '',
                          (Number(item.makingChargesAmount) || 0) > 0 ? `Mkg:${formatCurrency(item.makingChargesAmount || 0, currency)}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                    {item.description && (
                      <div className="text-[9px] text-slate-500">{item.description}</div>
                    )}
                  </td>
                  <td className="py-1 px-1 text-center whitespace-nowrap">
                    {item.quantity} {item.unit}
                  </td>
                  <td className="py-1 px-1 text-right font-mono">{formatCurrency(item.rate, currency)}</td>
                  <td className="py-1 pl-1 text-right font-mono font-bold">
                    {formatCurrency(item.totalAmount, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="space-y-1 text-[11px] pt-1">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal ({totalQtySummary}):</span>
              <span className="font-mono font-semibold">{formatCurrency(invoice.subtotal, currency)}</span>
            </div>
            {effectiveTotalDiscount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount:</span>
                <span className="font-mono">-{formatCurrency(effectiveTotalDiscount, currency)}</span>
              </div>
            )}
            {!printHeader.hideTaxColumns && totalTaxAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">{invoice.isInterState ? 'IGST:' : 'CGST + SGST:'}</span>
                <span className="font-mono">{formatCurrency(totalTaxAmount, currency)}</span>
              </div>
            )}
            {oldGoldExchangeValue > 0 && (
              <div className="flex justify-between text-amber-800 font-semibold">
                <span>
                  Less: Old {invoice.oldGoldExchange?.metalType || 'Gold'} ({(Number(invoice.oldGoldExchange?.weightGrams) || 0).toFixed(3)}g):
                </span>
                <span className="font-mono">-{formatCurrency(oldGoldExchangeValue, currency)}</span>
              </div>
            )}
            {Math.abs(roundOffAmount) > 0.001 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Round Off:</span>
                <span className="font-mono">
                  {roundOffAmount < 0 ? `-${formatCurrency(Math.abs(roundOffAmount), currency)}` : `+${formatCurrency(roundOffAmount, currency)}`}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-dashed border-slate-400 pt-1.5 text-sm font-extrabold text-slate-900">
              <span>Grand Total:</span>
              <span className="font-mono">{formatCurrency(grandTotal, currency)}</span>
            </div>
          </div>

          {printConfig.showBankQrCode && bankInfo.hasUpiId && upiPaymentUrl && (
            <div className="flex flex-col items-center text-center pt-2 border-t border-dashed border-slate-400 gap-1">
              <QRCodeSVG value={upiPaymentUrl} size={76} level="H" includeMargin={false} />
              <p className="text-[10px] font-bold text-slate-900">Scan to Pay via UPI</p>
              <p className="text-[10px] font-mono text-slate-600">{bankInfo.upiId}</p>
            </div>
          )}

          {printConfig.showTermsOnPrint && company.terms && (
            <p className="text-[9.5px] text-slate-600 text-center border-t border-dashed border-slate-300 pt-2 whitespace-pre-line">
              {company.terms}
            </p>
          )}
        </div>
      ) : (
        /* ==============================================================
           EXECUTIVE B2B GST TAX INVOICE (A4 / A5 / Letter / Legal)
           ============================================================== */
        <div className="space-y-4">
          {/* 1. Executive Header Card */}
          <div
            className={`rounded-2xl overflow-hidden border ${
              isModernTheme
                ? 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white border-indigo-900'
                : 'bg-slate-50/75 text-slate-900 border-slate-200'
            }`}
          >
            {/* Subtle top accent stripe */}
            <div
              className={`h-1.5 w-full ${
                isModernTheme
                  ? 'bg-gradient-to-r from-indigo-400 via-emerald-400 to-cyan-400'
                  : 'bg-gradient-to-r from-indigo-700 via-indigo-600 to-slate-800'
              }`}
            />

            <div className={`${isA5 ? 'p-4' : 'p-5'} flex flex-col sm:flex-row justify-between items-start gap-5`}>
              {/* Left: Dynamic Company Identity & Registered Address */}
              <div className="flex items-start gap-3.5 max-w-xl">
                {printConfig.showCompanyLogoOnPrint && (
                  company.logoUrl ? (
                    <div
                      className={`shrink-0 rounded-xl p-1.5 border ${
                        isModernTheme
                          ? 'bg-white/95 border-white/20'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <img
                        src={company.logoUrl}
                        alt={companyDisplayName}
                        className="max-h-14 max-w-[140px] object-contain"
                      />
                    </div>
                  ) : (
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                        isModernTheme
                          ? 'bg-white/10 border-white/15 text-indigo-200'
                          : 'bg-indigo-50 border-indigo-200 text-indigo-700'
                      }`}
                    >
                      <Building2 className="w-5 h-5" />
                    </div>
                  )
                )}

                <div className="space-y-1">
                  <h1
                    className={`${
                      isA5 ? 'text-lg' : 'text-xl'
                    } font-extrabold tracking-tight leading-snug ${
                      isModernTheme ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {companyDisplayName}
                  </h1>

                  {company.tagline && (
                    <p
                      className={`text-[11px] font-medium ${
                        isModernTheme ? 'text-indigo-200' : 'text-slate-600'
                      }`}
                    >
                      {company.tagline}
                    </p>
                  )}

                  {fullAddress && (
                    <p
                      className={`text-[11.5px] leading-relaxed ${
                        isModernTheme ? 'text-slate-200' : 'text-slate-700'
                      }`}
                    >
                      {fullAddress}
                    </p>
                  )}

                  <div
                    className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] pt-0.5 ${
                      isModernTheme ? 'text-slate-200' : 'text-slate-700'
                    }`}
                  >
                    {(taxProfile.gstEnabled || company.gstin) && (
                      <span>
                        <span className={isModernTheme ? 'text-indigo-300 font-semibold' : 'text-slate-500 font-semibold'}>
                          GSTIN:{' '}
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            isModernTheme ? 'text-emerald-300' : 'text-indigo-900'
                          }`}
                        >
                          {company.gstin || 'Unregistered'}
                        </span>
                      </span>
                    )}

                    {companyStateLabel && (
                      <>
                        {(taxProfile.gstEnabled || company.gstin) && (
                          <span aria-hidden="true" className="opacity-40">·</span>
                        )}
                        <span>
                          <span className={isModernTheme ? 'text-indigo-300 font-semibold' : 'text-slate-500 font-semibold'}>
                            State:{' '}
                          </span>
                          <span className="font-semibold">{companyStateLabel}</span>
                        </span>
                      </>
                    )}

                    {company.pan && (
                      <>
                        <span aria-hidden="true" className="opacity-40">·</span>
                        <span>
                          <span className={isModernTheme ? 'text-indigo-300 font-semibold' : 'text-slate-500 font-semibold'}>
                            PAN:{' '}
                          </span>
                          <span className="font-mono font-semibold">{company.pan}</span>
                        </span>
                      </>
                    )}

                    {company.drugLicenseNo && (
                      <>
                        <span aria-hidden="true" className="opacity-40">·</span>
                        <span>
                          <span className={isModernTheme ? 'text-indigo-300 font-semibold' : 'text-slate-500 font-semibold'}>
                            DL No:{' '}
                          </span>
                          <span className="font-mono font-bold">{company.drugLicenseNo}</span>
                        </span>
                      </>
                    )}

                    {company.pharmacistDetails && (
                      <>
                        <span aria-hidden="true" className="opacity-40">·</span>
                        <span>
                          <span className={isModernTheme ? 'text-indigo-300 font-semibold' : 'text-slate-500 font-semibold'}>
                            Pharmacist:{' '}
                          </span>
                          <span className="font-semibold">{company.pharmacistDetails}</span>
                        </span>
                      </>
                    )}

                    {company.fssaiNo && (
                      <>
                        <span aria-hidden="true" className="opacity-40">·</span>
                        <span>
                          <span className={isModernTheme ? 'text-indigo-300 font-semibold' : 'text-slate-500 font-semibold'}>
                            FSSAI:{' '}
                          </span>
                          <span className="font-mono font-bold">{company.fssaiNo}</span>
                        </span>
                      </>
                    )}
                  </div>

                  {contactParts.length > 0 && (
                    <div
                      className={`flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] ${
                        isModernTheme ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {contactParts.map((part, idx) => (
                        <React.Fragment key={part}>
                          {idx > 0 && (
                            <span aria-hidden="true" className="opacity-40">·</span>
                          )}
                          <span>{part}</span>
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Document Title, Copy Label & Core Invoice Identity */}
              <div className="w-full sm:w-auto sm:text-right flex flex-col sm:items-end gap-1.5 shrink-0">
                {copyBadge && (
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider ${
                      isModernTheme ? 'text-indigo-200' : 'text-slate-500'
                    }`}
                  >
                    {copyBadge}
                  </span>
                )}

                <div
                  className={`inline-flex items-center px-3 py-1 rounded-lg text-xs font-extrabold uppercase tracking-wider ${
                    isModernTheme
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-indigo-900 text-white'
                  }`}
                >
                  {printHeader.title}
                </div>

                {printHeader.subtitleHindi && (
                  <p
                    className={`text-[10.5px] font-semibold ${
                      isModernTheme ? 'text-indigo-200' : 'text-slate-500'
                    }`}
                  >
                    {printHeader.subtitleHindi}
                  </p>
                )}

                {printHeader.compositionDeclaration && (
                  <p className="text-[10.5px] font-bold text-amber-900 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg max-w-xs sm:text-right">
                    {printHeader.compositionDeclaration}
                  </p>
                )}

                <div
                  className={`mt-1 pt-2 border-t space-y-0.5 text-xs ${
                    isModernTheme ? 'border-white/15' : 'border-slate-200'
                  }`}
                >
                  <p
                    className={`text-sm font-extrabold font-mono ${
                      isModernTheme ? 'text-white' : 'text-indigo-950'
                    }`}
                  >
                    {invoiceNumber}
                  </p>
                  <p className={`text-[11px] ${isModernTheme ? 'text-slate-200' : 'text-slate-700'}`}>
                    <span className="opacity-75">Invoice Date:</span>{' '}
                    <span className="font-mono font-semibold">{invoice.date}</span>
                    {invoice.dueDate && (
                      <>
                        <span aria-hidden="true" className="mx-1.5 opacity-40">·</span>
                        <span className="opacity-75">Due:</span>{' '}
                        <span className="font-mono font-semibold">{invoice.dueDate}</span>
                      </>
                    )}
                  </p>
                  {(taxProfile.gstEnabled || invoice.placeOfSupply) && (
                    <p className={`text-[11px] ${isModernTheme ? 'text-slate-200' : 'text-slate-700'}`}>
                      <span className="opacity-75">Place of Supply:</span>{' '}
                      <span className="font-semibold">{placeOfSupplyDisplay}</span>
                    </p>
                  )}
                  {invoice.godownName && (
                    <p className={`text-[10.5px] ${isModernTheme ? 'text-indigo-200' : 'text-slate-500'}`}>
                      Dispatch Warehouse: <span className="font-semibold">{invoice.godownName}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Smart B2B Order & Dispatch Metadata Strip (Automatically Hidden if Empty) */}
          {dispatchItems.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/85 px-4 py-2.5">
              <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
                {dispatchItems.map((meta) => (
                  <div key={meta.id} className="min-w-[115px]">
                    <span className="block text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                      {meta.label}
                    </span>
                    <span
                      className={`block text-[11.5px] font-semibold text-slate-900 mt-0.5 ${
                        meta.mono ? 'font-mono' : ''
                      }`}
                    >
                      {meta.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2B. Patient & Doctor Prescription Header (Medical / Pharmacy Mode) */}
          {hasPatientPrescription && (
            <div className="rounded-xl border border-cyan-200 bg-cyan-50/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
              {invoice.patientName && (
                <div>
                  <span className="block text-[9.5px] font-bold uppercase tracking-wider text-cyan-800">
                    Patient Name
                  </span>
                  <span className="font-extrabold text-slate-900">{invoice.patientName}</span>
                </div>
              )}
              {invoice.patientAgeGender && (
                <div>
                  <span className="block text-[9.5px] font-bold uppercase tracking-wider text-cyan-800">
                    Age / Gender
                  </span>
                  <span className="font-semibold text-slate-900">{invoice.patientAgeGender}</span>
                </div>
              )}
              {invoice.doctorName && (
                <div>
                  <span className="block text-[9.5px] font-bold uppercase tracking-wider text-cyan-800">
                    Prescribed By (Doctor)
                  </span>
                  <span className="font-extrabold text-slate-900">{invoice.doctorName}</span>
                </div>
              )}
            </div>
          )}

          {/* 2C. Hotel Room Stay & Guest Folio Summary (Hotel Check-Out Invoice) */}
          {invoice.hotelFolio && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="block text-[9.5px] font-bold uppercase tracking-wider text-indigo-800">
                  Room &amp; Category
                </span>
                <span className="font-extrabold text-slate-900 font-mono">
                  Room {invoice.hotelFolio.roomNumber} · {invoice.hotelFolio.roomType}
                </span>
              </div>
              <div>
                <span className="block text-[9.5px] font-bold uppercase tracking-wider text-indigo-800">
                  Guest Name &amp; ID
                </span>
                <span className="font-bold text-slate-900 block">{invoice.hotelFolio.guestName}</span>
                {invoice.hotelFolio.idProofNumber && (
                  <span className="text-[10px] font-mono text-slate-600">
                    {invoice.hotelFolio.idProofType}: {invoice.hotelFolio.idProofNumber}
                  </span>
                )}
              </div>
              <div>
                <span className="block text-[9.5px] font-bold uppercase tracking-wider text-indigo-800">
                  Check-In / Check-Out
                </span>
                <span className="font-mono text-[11px] font-semibold text-slate-900 block">
                  In: {invoice.hotelFolio.checkInAt.replace('T', ' ')}
                </span>
                <span className="font-mono text-[11px] font-semibold text-slate-900 block">
                  Out: {invoice.hotelFolio.checkOutAt.replace('T', ' ')}
                </span>
              </div>
              <div>
                <span className="block text-[9.5px] font-bold uppercase tracking-wider text-indigo-800">
                  Stay Duration &amp; Tariff
                </span>
                <span className="font-mono font-extrabold text-slate-900 block">
                  {invoice.hotelFolio.nights} Night(s) @ {formatCurrency(invoice.hotelFolio.tariffPerNight, currency)}
                </span>
                {typeof invoice.hotelFolio.orderCount === 'number' && invoice.hotelFolio.orderCount > 0 && (
                  <span className="text-[10px] text-indigo-900 font-semibold">
                    Includes {invoice.hotelFolio.orderCount} Room/KOT Folio Order(s)
                  </span>
                )}
              </div>
            </div>
          )}

          {/* 3. Billed To & Shipped To Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            {/* Billed To Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-800">
                  Billed To (Buyer)
                </span>
                <span className="text-[10px] text-slate-400 font-medium">ग्राहक विवरण</span>
              </div>

              <h2 className="text-sm font-extrabold text-slate-900 leading-snug">
                {invoice.partyName}
              </h2>

              {buyerAddressDisplay && (
                <p className="text-[11px] text-slate-600 leading-relaxed">{buyerAddressDisplay}</p>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-slate-700">
                {(taxProfile.gstEnabled || (invoice.partyGstin && invoice.partyGstin !== 'URP')) && (
                  <span>
                    <span className="text-slate-500 font-semibold">GSTIN/UIN: </span>
                    <span className="font-mono font-bold text-slate-900">{buyerGstinDisplay}</span>
                  </span>
                )}
                {buyerStateDisplay && (
                  <span>
                    <span className="text-slate-500 font-semibold">State: </span>
                    <span className="font-semibold text-slate-900">{buyerStateDisplay}</span>
                  </span>
                )}
              </div>

              {(taxProfile.gstEnabled || invoice.placeOfSupply) && (
                <p className="text-[11px] text-slate-600">
                  <span className="text-slate-500 font-semibold">Place of Supply: </span>
                  <span className="font-semibold text-slate-800">{placeOfSupplyDisplay}</span>
                </p>
              )}
            </div>

            {/* Shipped To Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                  Shipped To (Consignee)
                </span>
                <span className="text-[10px] text-slate-400 font-medium">माल भेजने का पता</span>
              </div>

              <h2 className="text-sm font-bold text-slate-900 leading-snug">
                {consigneeName}
              </h2>

              {consigneeAddress && (
                <p className="text-[11px] text-slate-600 leading-relaxed">{consigneeAddress}</p>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-slate-700">
                {(taxProfile.gstEnabled || (consigneeRawGstin && consigneeRawGstin !== 'URP')) && (
                  <span>
                    <span className="text-slate-500 font-semibold">GSTIN/UIN: </span>
                    <span className="font-mono font-bold text-slate-900">{consigneeGstinDisplay}</span>
                  </span>
                )}
                {consigneeStateDisplay && (
                  <span>
                    <span className="text-slate-500 font-semibold">State: </span>
                    <span className="font-semibold text-slate-900">{consigneeStateDisplay}</span>
                  </span>
                )}
              </div>

              {(taxProfile.gstEnabled || invoice.placeOfSupply) && (
                <p className="text-[11px] text-slate-600">
                  <span className="text-slate-500 font-semibold">Delivery Place of Supply: </span>
                  <span className="font-semibold text-slate-800">{placeOfSupplyDisplay}</span>
                </p>
              )}
            </div>
          </div>

          {/* 4. Modern Executive Item & Technical Specs Table */}
          <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr
                    className={`${
                      isModernTheme ? 'bg-indigo-950 text-white' : 'bg-slate-900 text-white'
                    } text-[10.5px] font-bold uppercase tracking-wider`}
                  >
                    <th className="py-2.5 px-2 w-8 text-center">#</th>
                    <th className="py-2.5 px-2.5">
                      {hasPharmacyColumns ? 'Item Name' : 'Item & Specifications'}
                    </th>
                    {hasPharmacyColumns && (
                      <>
                        <th className="py-2.5 px-2 text-center">Pack</th>
                        <th className="py-2.5 px-2 text-center">Batch No.</th>
                        <th className="py-2.5 px-2 text-center">Mfg. Date</th>
                        <th className="py-2.5 px-2 text-center">Exp. Date</th>
                      </>
                    )}
                    {hasJewelleryColumns && (
                      <>
                        <th className="py-2.5 px-2 text-center">Purity</th>
                        <th className="py-2.5 px-2 text-center">HUID</th>
                        <th className="py-2.5 px-2 text-right">Gross Wt</th>
                        <th className="py-2.5 px-2 text-right">Net Wt</th>
                        <th className="py-2.5 px-2 text-right">Making</th>
                      </>
                    )}
                    {showHsnCol && (
                      <th className="py-2.5 px-2 text-center">HSN</th>
                    )}
                    {hasPharmacyColumns && (
                      <th className="py-2.5 px-2 text-right">MRP</th>
                    )}
                    <th className="py-2.5 px-2 text-center">Qty</th>
                    <th className="py-2.5 px-2 text-right">Rate</th>
                    {hasLineDiscounts && (
                      <th className="py-2.5 px-2 text-center">Disc. %</th>
                    )}
                    {showFullTaxBreakdownCols ? (
                      <>
                        <th className="py-2.5 px-2 text-center">GST %</th>
                        {printHeader.showCessColumn && (
                          <th className="py-2.5 px-2 text-right">Cess</th>
                        )}
                        <th className="py-2.5 px-2 text-right">Tax Amt</th>
                      </>
                    ) : showPharmacyGstPctOnly ? (
                      <th className="py-2.5 px-2 text-center">GST %</th>
                    ) : null}
                    <th className="py-2.5 px-2.5 text-right">Amount ({currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((item, idx) => (
                    <tr
                      key={item.id}
                      className="text-slate-800 even:bg-slate-50/50 align-top"
                    >
                      <td className="py-2.5 px-2 text-center text-slate-500 font-medium">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <div className="font-semibold text-slate-900 leading-snug flex items-center gap-1.5 flex-wrap">
                          {item.foodType && (
                            <span
                              className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-sm border shrink-0 ${
                                item.foodType === 'NON_VEG'
                                  ? 'border-rose-700'
                                  : item.foodType === 'EGG'
                                  ? 'border-amber-700'
                                  : 'border-emerald-700'
                              }`}
                              title={item.foodType}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  item.foodType === 'NON_VEG'
                                    ? 'bg-rose-700'
                                    : item.foodType === 'EGG'
                                    ? 'bg-amber-600'
                                    : 'bg-emerald-700'
                                }`}
                              />
                            </span>
                          )}
                          <span>{item.itemName}</span>
                          {item.portionLabel && (
                            <span className="text-[9.5px] border border-emerald-400 bg-emerald-50 text-emerald-900 px-1.5 py-0.2 rounded font-semibold">
                              {item.portionLabel}
                            </span>
                          )}
                          {item.variantSize && (
                            <span className="text-[9.5px] border border-slate-400 bg-slate-100 text-slate-900 px-1.5 py-0.2 rounded font-mono font-bold">
                              Size: {item.variantSize}
                            </span>
                          )}
                          {item.variantColor && (
                            <span className="text-[9.5px] border border-slate-300 bg-slate-50 text-slate-800 px-1.5 py-0.2 rounded font-semibold">
                              Color: {item.variantColor}
                            </span>
                          )}
                          {item.drugScheduleTag && item.drugScheduleTag !== 'NORMAL' && (
                            <span className="text-[9px] bg-rose-600 text-white px-1 py-0.2 rounded font-bold uppercase">
                              {item.drugScheduleTag === 'SCHEDULE_H1'
                                ? 'H1'
                                : item.drugScheduleTag === 'NARCOTIC'
                                ? 'NARC'
                                : 'H'}
                            </span>
                          )}
                        </div>
                        {(item.brand || item.articleStyleNo || item.fabricMaterial || item.modelVariant) && (
                          <div className="text-[10px] text-slate-600 font-medium mt-0.5 leading-snug">
                            {[
                              item.brand,
                              item.articleStyleNo ? `Style: ${item.articleStyleNo}` : '',
                              item.fabricMaterial,
                              item.modelVariant,
                            ].filter(Boolean).join(' • ')}
                          </div>
                        )}
                        {item.saltComposition && (
                          <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                            {item.saltComposition}
                          </div>
                        )}
                        {item.serialEntries && item.serialEntries.length > 0 && (
                          <div className="mt-1 text-[10px] font-mono text-slate-800 bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 leading-snug">
                            <span className="font-bold">IMEI / S.No:</span>{' '}
                            {item.serialEntries
                              .map((se) => (se.imei2 ? `${se.imei1} (IMEI2: ${se.imei2})` : se.imei1))
                              .join(', ')}
                          </div>
                        )}
                        {((item.warrantyMonths && item.warrantyMonths > 0) || item.warrantyExpiryDate) && (
                          <div className="text-[10px] font-semibold text-emerald-800 mt-0.5 leading-snug">
                            Warranty: {item.warrantyMonths ? `${item.warrantyMonths} Months` : 'Covered'}
                            {item.warrantyExpiryDate ? ` • Valid till ${item.warrantyExpiryDate}` : ''}
                          </div>
                        )}
                        {((Number(item.metalRatePerGram) || 0) > 0 || (Number(item.stoneWeightGrams) || 0) > 0) && (
                          <div className="text-[10px] font-mono text-slate-600 mt-0.5 leading-snug">
                            {[
                              (Number(item.metalRatePerGram) || 0) > 0 ? `Rate: ${formatCurrency(item.metalRatePerGram || 0, currency)}/g` : '',
                              (Number(item.stoneWeightGrams) || 0) > 0 ? `Less Wt: ${Number(item.stoneWeightGrams).toFixed(3)}g` : '',
                            ].filter(Boolean).join(' • ')}
                          </div>
                        )}
                        {item.description && (
                          <div className="text-[10.5px] text-slate-600 whitespace-pre-line mt-0.5 leading-snug">
                            {item.description}
                          </div>
                        )}
                      </td>
                      {hasPharmacyColumns && (
                        <>
                          <td className="py-2.5 px-2 text-center text-[11px] text-slate-700 whitespace-nowrap">
                            {item.packSize || item.unit || '-'}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-800 whitespace-nowrap">
                            {item.batchNumber || '-'}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {item.mfgDate ? item.mfgDate.slice(0, 7) : '-'}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-[11px] text-rose-700 font-semibold whitespace-nowrap">
                            {item.expiryDate ? item.expiryDate.slice(0, 7) : '-'}
                          </td>
                        </>
                      )}
                      {hasJewelleryColumns && (
                        <>
                          <td className="py-2.5 px-2 text-center text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                            {[item.metalType, item.purity].filter(Boolean).join(' ') || '-'}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-800 whitespace-nowrap uppercase">
                            {item.huidNumber || '-'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {(Number(item.grossWeightGrams) || 0) > 0 ? `${Number(item.grossWeightGrams).toFixed(3)}g` : '-'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                            {(Number(item.netWeightGrams) || 0) > 0 ? `${Number(item.netWeightGrams).toFixed(3)}g` : '-'}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {(Number(item.makingChargesAmount) || 0) > 0 ? formatCurrency(item.makingChargesAmount || 0, currency) : '-'}
                          </td>
                        </>
                      )}
                      {showHsnCol && (
                        <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-700">
                          {item.hsnSacCode || '-'}
                        </td>
                      )}
                      {hasPharmacyColumns && (
                        <td className="py-2.5 px-2 text-right font-mono text-[11px] text-slate-700">
                          {item.mrp ? formatCurrency(item.mrp, currency) : '-'}
                        </td>
                      )}
                      <td className="py-2.5 px-2 text-center whitespace-nowrap font-medium text-slate-800">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-800">
                        {formatCurrency(item.rate, currency)}
                      </td>
                      {hasLineDiscounts && (
                        <td className="py-2.5 px-2 text-center font-mono font-semibold text-emerald-700">
                          {(item.discountPercent || 0) > 0 ? `${item.discountPercent}%` : '-'}
                        </td>
                      )}
                      {showFullTaxBreakdownCols ? (
                        <>
                          <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                            {item.taxRate}%
                          </td>
                          {printHeader.showCessColumn && (
                            <td className="py-2.5 px-2 text-right font-mono text-slate-700">
                              {formatCurrency(item.cessAmount || 0, currency)}
                            </td>
                          )}
                          <td className="py-2.5 px-2 text-right font-mono text-slate-700">
                            {formatCurrency(item.taxAmount, currency)}
                          </td>
                        </>
                      ) : showPharmacyGstPctOnly ? (
                        <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                          {item.taxRate}%
                        </td>
                      ) : null}
                      <td className="py-2.5 px-2.5 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(item.totalAmount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100/90 border-t border-slate-300 font-bold text-slate-900 text-[11.5px]">
                    <td className="py-2 px-2"></td>
                    <td className="py-2 px-2.5 text-right uppercase tracking-wider text-[10.5px] text-slate-600">
                      Summary Total
                    </td>
                    {hasPharmacyColumns && (
                      <>
                        <td className="py-2 px-2"></td>
                        <td className="py-2 px-2"></td>
                        <td className="py-2 px-2"></td>
                        <td className="py-2 px-2"></td>
                      </>
                    )}
                    {hasJewelleryColumns && (
                      <>
                        <td className="py-2 px-2"></td>
                        <td className="py-2 px-2"></td>
                        <td className="py-2 px-2"></td>
                        <td className="py-2 px-2 text-right font-mono whitespace-nowrap text-slate-800">
                          {totalNetWeightGrams > 0 ? `${totalNetWeightGrams.toFixed(3)}g` : ''}
                        </td>
                        <td className="py-2 px-2 text-right font-mono whitespace-nowrap text-slate-800">
                          {totalMakingCharges > 0 ? formatCurrency(totalMakingCharges, currency) : ''}
                        </td>
                      </>
                    )}
                    {showHsnCol && <td className="py-2 px-2"></td>}
                    {hasPharmacyColumns && <td className="py-2 px-2"></td>}
                    <td className="py-2 px-2 text-center font-mono whitespace-nowrap text-indigo-950">
                      {totalQtySummary}
                    </td>
                    <td className="py-2 px-2"></td>
                    {hasLineDiscounts && <td className="py-2 px-2"></td>}
                    {showFullTaxBreakdownCols ? (
                      <>
                        <td className="py-2 px-2"></td>
                        {printHeader.showCessColumn && (
                          <td className="py-2 px-2 text-right font-mono">
                            {formatCurrency(invoice.cessAmount || 0, currency)}
                          </td>
                        )}
                        <td className="py-2 px-2 text-right font-mono">
                          {formatCurrency(totalTaxAmount - (invoice.cessAmount || 0), currency)}
                        </td>
                      </>
                    ) : showPharmacyGstPctOnly ? (
                      <td className="py-2 px-2"></td>
                    ) : null}
                    <td className="py-2 px-2.5 text-right font-mono text-indigo-950">
                      {oldGoldExchangeValue > 0
                        ? formatCurrency(r2(netSubtotal + totalTaxAmount), currency)
                        : formatCurrency(grandTotal, currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* 5. Totals Breakdown + Dynamic Bank & UPI Remittance Split */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch">
            {/* Left (7 cols): Dynamic Bank & UPI Remittance Card */}
            <div className="sm:col-span-7">
              {printConfig.showBankQrCode ? (
                <div className="h-full rounded-xl border border-slate-200 bg-slate-50/75 p-4 flex flex-col justify-between gap-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                      <span className="font-extrabold uppercase text-indigo-900 text-[10.5px] tracking-wider flex items-center gap-1.5">
                        <Landmark className="w-3.5 h-3.5 text-indigo-700" />
                        <span>Bank &amp; Remittance Details</span>
                      </span>
                      <span className="text-[10px] text-slate-500">बैंक विवरण</span>
                    </div>

                    {bankInfo.hasBankDetails ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-800 pt-0.5">
                        <div>
                          <span className="text-slate-500 block text-[9.5px] uppercase font-semibold">
                            Account Holder Name
                          </span>
                          <span className="font-bold text-slate-900">
                            {bankInfo.accountHolderName || companyDisplayName}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[9.5px] uppercase font-semibold">
                            Bank Name
                          </span>
                          <span className="font-semibold text-slate-900">
                            {bankInfo.bankName || '-'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[9.5px] uppercase font-semibold">
                            Account Number
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {bankInfo.accountNumber || '-'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[9.5px] uppercase font-semibold">
                            IFSC &amp; Branch
                          </span>
                          <span className="font-mono font-semibold text-slate-900">
                            {bankInfo.ifscAndBranch || '-'}
                          </span>
                        </div>
                        {bankInfo.hasUpiId && (
                          <div className="sm:col-span-2 pt-0.5">
                            <span className="text-slate-500 text-[9.5px] uppercase font-semibold mr-1.5">
                              UPI ID:
                            </span>
                            <span className="font-mono font-bold text-indigo-700">
                              {bankInfo.upiId}
                            </span>
                          </div>
                        )}
                      </div>
                    ) : bankInfo.hasUpiId ? (
                      <div className="text-[11px] text-slate-800 pt-0.5">
                        <span className="text-slate-500 font-semibold">UPI ID: </span>
                        <span className="font-mono font-bold text-indigo-700">{bankInfo.upiId}</span>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 pt-1">
                        Bank remittance details can be updated under Company Settings.
                      </p>
                    )}
                  </div>

                  {/* Conditional UPI Payment QR (ONLY when company.upiId configured) OR Verified GST Metadata QR */}
                  {showQrWidget && (
                    <div className="bg-white p-2.5 rounded-xl border border-slate-200 flex items-center gap-3">
                      <div className="bg-white p-1 rounded border border-slate-200 shrink-0">
                        <QRCodeSVG
                          value={qrValue}
                          size={82}
                          level="H"
                          includeMargin={false}
                        />
                      </div>

                      <div className="space-y-1 text-[11px] leading-tight min-w-0">
                        <div className="flex items-center gap-1.5">
                          {effectiveQrMode === 'UPI' ? (
                            <Smartphone className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          )}
                          <span className="font-extrabold text-slate-900 uppercase text-[10.5px]">
                            {effectiveQrMode === 'UPI'
                              ? 'Scan to Pay via UPI'
                              : 'GST Invoice Digital QR'}
                          </span>
                        </div>

                        <p className="text-slate-700 font-mono text-[10.5px] truncate">
                          {effectiveQrMode === 'UPI'
                            ? `${showAdvanceDetails && amountPaid > 0 ? 'Balance Due' : 'Payable'}: ${formatCurrency(qrPayableAmount, currency)}`
                            : `Inv ${invoiceNumber} · ${formatCurrency(grandTotal, currency)}`}
                        </p>

                        <p className="text-[10px] text-slate-500">
                          {effectiveQrMode === 'UPI'
                            ? `Payee: ${bankInfo.upiId} (GPay, PhonePe, Paytm, BHIM)`
                            : 'Verified GST Invoice Metadata Payload'}
                        </p>

                        {bankInfo.hasUpiId && onChangeQrMode && (
                          <div className="flex items-center gap-1.5 pt-0.5 print:hidden no-print">
                            <button
                              type="button"
                              onClick={() => onChangeQrMode('UPI')}
                              className={`text-[9px] font-bold px-2 py-0.5 rounded border transition cursor-pointer ${
                                effectiveQrMode === 'UPI'
                                  ? 'bg-indigo-900 text-white border-indigo-900'
                                  : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                              }`}
                            >
                              UPI QR
                            </button>
                            <button
                              type="button"
                              onClick={() => onChangeQrMode('DATA')}
                              className={`text-[9px] font-bold px-2 py-0.5 rounded border transition cursor-pointer ${
                                effectiveQrMode === 'DATA'
                                  ? 'bg-indigo-900 text-white border-indigo-900'
                                  : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                              }`}
                            >
                              GST Data QR
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div />
              )}
            </div>

            {/* Right (5 cols): Calculations & Grand Total Card */}
            <div className="sm:col-span-5">
              <div className="h-full rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between space-y-2 text-xs text-slate-800">
                <div className="space-y-1.5">
                  <div className="flex justify-between py-1 border-b border-slate-100">
                    <span className="text-slate-600">Subtotal Amount</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatCurrency(invoice.subtotal, currency)}
                    </span>
                  </div>

                  {effectiveTotalDiscount > 0 && (
                    <div className="flex justify-between py-1 border-b border-slate-100 text-emerald-700">
                      <span>Less: Trade Discount</span>
                      <span className="font-mono font-semibold">
                        -{formatCurrency(effectiveTotalDiscount, currency)}
                      </span>
                    </div>
                  )}

                  {effectiveTotalDiscount > 0 && (
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-600">Taxable Value</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatCurrency(netSubtotal, currency)}
                      </span>
                    </div>
                  )}

                  {!printHeader.hideTaxColumns && (
                    !invoice.isInterState ? (
                      <>
                        <div className="flex justify-between py-1 border-b border-slate-100">
                          <span className="text-slate-600">CGST (Intra-state)</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {formatCurrency(invoice.cgstAmount, currency)}
                          </span>
                        </div>
                        <div className="flex justify-between py-1 border-b border-slate-100">
                          <span className="text-slate-600">SGST (Intra-state)</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {formatCurrency(invoice.sgstAmount, currency)}
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between py-1 border-b border-slate-100">
                        <span className="text-slate-600">IGST (Inter-state)</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatCurrency(invoice.igstAmount, currency)}
                        </span>
                      </div>
                    )
                  )}

                  {(invoice.cessAmount || 0) > 0 && !printHeader.hideTaxColumns && (
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-600">GST Cess</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatCurrency(invoice.cessAmount || 0, currency)}
                      </span>
                    </div>
                  )}

                  {oldGoldExchangeValue > 0 && (
                    <div className="flex justify-between py-1 border-b border-slate-100 text-amber-800 font-semibold">
                      <span>
                        Less: Old {invoice.oldGoldExchange?.metalType || 'Gold'} Exchange
                        {(Number(invoice.oldGoldExchange?.weightGrams) || 0) > 0
                          ? ` (${Number(invoice.oldGoldExchange?.weightGrams).toFixed(3)}g${
                              Number(invoice.oldGoldExchange?.purityPercent) > 0
                                ? ` @ ${Number(invoice.oldGoldExchange?.purityPercent)}%`
                                : ''
                            })`
                          : ''}
                      </span>
                      <span className="font-mono font-bold">
                        -{formatCurrency(oldGoldExchangeValue, currency)}
                      </span>
                    </div>
                  )}

                  {Math.abs(roundOffAmount) > 0.001 && (
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-600">
                        {roundOffAmount < 0 ? 'Less: Round Off' : 'Add: Round Off'}
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {roundOffAmount < 0
                          ? `-${formatCurrency(Math.abs(roundOffAmount), currency)}`
                          : `+${formatCurrency(roundOffAmount, currency)}`}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-1">
                  <div
                    className={`flex justify-between items-center py-2.5 px-3 rounded-xl text-sm font-extrabold ${
                      isModernTheme
                        ? 'bg-indigo-950 text-white'
                        : 'bg-slate-900 text-white'
                    }`}
                  >
                    <span>Grand Total</span>
                    <span className="font-mono text-emerald-300">
                      {formatCurrency(grandTotal, currency)}
                    </span>
                  </div>

                  {showAdvanceDetails && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex justify-between items-start py-1.5 px-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px]">
                        <div>
                          <span className="font-bold block">Less: Advance / Paid</span>
                          {invoice.advanceNote && (
                            <span className="text-[10px] text-emerald-700 block">
                              {invoice.advanceNote}
                            </span>
                          )}
                        </div>
                        <span className="font-mono font-bold">
                          -{formatCurrency(amountPaid, currency)}
                        </span>
                      </div>

                      <div
                        className={`flex justify-between items-center py-2 px-2.5 rounded-lg border text-xs font-extrabold ${
                          balancePayable <= 0
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                            : 'bg-amber-50 border-amber-400 text-slate-900'
                        }`}
                      >
                        <span>
                          {balancePayable <= 0 ? 'Net Balance (PAID)' : 'Balance Payable'}
                        </span>
                        <span className="font-mono">
                          {balancePayable <= 0
                            ? formatCurrency(0, currency)
                            : formatCurrency(balancePayable, currency)}
                        </span>
                      </div>
                    </div>
                  )}

                  {invoice.isPosSale && invoice.tenderedAmount && invoice.tenderedAmount > 0 && (
                    <div className="pt-1.5 border-t border-dashed border-slate-200 space-y-0.5 text-[11px] text-slate-700">
                      <div className="flex justify-between">
                        <span>Tendered ({invoice.paymentMode || 'CASH'})</span>
                        <span className="font-mono font-bold">
                          {formatCurrency(invoice.tenderedAmount, currency)}
                        </span>
                      </div>
                      {invoice.changeAmount && invoice.changeAmount > 0 ? (
                        <div className="flex justify-between text-emerald-700 font-bold">
                          <span>Change Returned</span>
                          <span className="font-mono">
                            {formatCurrency(invoice.changeAmount, currency)}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 6. Amount in Words & Sleek HSN/SAC Tax Summary Strip */}
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 block">
                  Amount Chargeable (in words)
                </span>
                <span className="font-bold text-slate-900 block">
                  {currency === 'INR' ? 'INR ' : ''}
                  {amountChargeableWords}
                </span>
                {!printHeader.hideTaxColumns && totalTaxAmount > 0 && (
                  <span className="text-[11px] text-slate-600 block">
                    <strong className="font-semibold text-slate-700">Tax in Words: </strong>
                    {currency === 'INR' ? 'INR ' : ''}
                    {taxAmountWords}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider shrink-0">
                E. &amp; O.E
              </span>
            </div>

            {printConfig.showHsnTaxBreakdown &&
              !printHeader.hideTaxColumns &&
              hsnSummary.rows.length > 0 && (
                <div className="rounded-xl border border-slate-200 md:overflow-hidden print:overflow-hidden bg-white">
                  <div className="rounded-t-xl px-2.5 md:px-3.5 print:px-3.5 py-1.5 bg-slate-100/90 border-b border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                      HSN / SAC Tax Summary
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono whitespace-nowrap">
                      {invoice.isInterState ? 'IGST Supply' : 'CGST + SGST Supply'}
                    </span>
                  </div>
                  <div className="w-full overflow-x-auto touch-pan-x print:overflow-visible">
                    <table className="w-full text-[10px] md:text-[11px] print:text-[11px] border-collapse">
                      <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="py-1 px-1.5 md:py-1.5 md:px-3 print:py-1.5 print:px-3 text-left whitespace-nowrap">HSN/SAC</th>
                          <th className="py-1 px-1.5 md:py-1.5 md:px-3 print:py-1.5 print:px-3 text-right whitespace-nowrap">Taxable Value</th>
                          {!invoice.isInterState ? (
                            <>
                              <th className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right whitespace-nowrap">CGST</th>
                              <th className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right whitespace-nowrap">SGST / UTGST</th>
                            </>
                          ) : (
                            <th className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right whitespace-nowrap">IGST</th>
                          )}
                          {hsnSummary.totalCessAmount > 0 && (
                            <th className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right whitespace-nowrap">Cess</th>
                          )}
                          <th className="py-1 px-1.5 md:py-1.5 md:px-3 print:py-1.5 print:px-3 text-right whitespace-nowrap">Total Tax</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {hsnSummary.rows.map((row) => (
                          <tr key={`${row.hsn}-${row.taxRate}`} className="text-slate-800">
                            <td className="py-1 px-1.5 md:py-1.5 md:px-3 print:py-1.5 print:px-3 font-mono font-semibold whitespace-nowrap">{row.hsn}</td>
                            <td className="py-1 px-1.5 md:py-1.5 md:px-3 print:py-1.5 print:px-3 text-right font-mono whitespace-nowrap">
                              {formatCurrency(row.taxableValue, currency)}
                            </td>
                            {!invoice.isInterState ? (
                              <>
                                <td className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right font-mono whitespace-nowrap">
                                  <span className="text-slate-500 text-[9px] md:text-[10px] print:text-[10px] mr-1">
                                    ({row.cgstRate}%)
                                  </span>
                                  {formatCurrency(row.cgstAmount, currency)}
                                </td>
                                <td className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right font-mono whitespace-nowrap">
                                  <span className="text-slate-500 text-[9px] md:text-[10px] print:text-[10px] mr-1">
                                    ({row.sgstRate}%)
                                  </span>
                                  {formatCurrency(row.sgstAmount, currency)}
                                </td>
                              </>
                            ) : (
                              <td className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right font-mono whitespace-nowrap">
                                <span className="text-slate-500 text-[9px] md:text-[10px] print:text-[10px] mr-1">
                                  ({row.igstRate}%)
                                </span>
                                {formatCurrency(row.igstAmount, currency)}
                              </td>
                            )}
                            {hsnSummary.totalCessAmount > 0 && (
                              <td className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right font-mono whitespace-nowrap">
                                {formatCurrency(row.cessAmount, currency)}
                              </td>
                            )}
                            <td className="py-1 px-1.5 md:py-1.5 md:px-3 print:py-1.5 print:px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                              {formatCurrency(row.totalTax, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-slate-50 font-bold text-slate-900 border-t border-slate-200">
                        <tr>
                          <td className="py-1 px-1.5 md:py-1.5 md:px-3 print:py-1.5 print:px-3 text-left uppercase text-[9.5px] md:text-[10px] print:text-[10px] text-slate-600 whitespace-nowrap">
                            Total
                          </td>
                          <td className="py-1 px-1.5 md:py-1.5 md:px-3 print:py-1.5 print:px-3 text-right font-mono whitespace-nowrap">
                            {formatCurrency(hsnSummary.totalTaxableValue, currency)}
                          </td>
                          {!invoice.isInterState ? (
                            <>
                              <td className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right font-mono whitespace-nowrap">
                                {formatCurrency(invoice.cgstAmount || hsnSummary.totalCgstAmount, currency)}
                              </td>
                              <td className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right font-mono whitespace-nowrap">
                                {formatCurrency(invoice.sgstAmount || hsnSummary.totalSgstAmount, currency)}
                              </td>
                            </>
                          ) : (
                            <td className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right font-mono whitespace-nowrap">
                              {formatCurrency(invoice.igstAmount || hsnSummary.totalIgstAmount, currency)}
                            </td>
                          )}
                          {hsnSummary.totalCessAmount > 0 && (
                            <td className="py-1 px-1.5 md:py-1.5 md:px-2.5 print:py-1.5 print:px-2.5 text-right font-mono whitespace-nowrap">
                              {formatCurrency(invoice.cessAmount || hsnSummary.totalCessAmount, currency)}
                            </td>
                          )}
                          <td className="py-1 px-1.5 md:py-1.5 md:px-3 print:py-1.5 print:px-3 text-right font-mono text-indigo-950 whitespace-nowrap">
                            {formatCurrency(totalTaxAmount, currency)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
          </div>

          {/* 7. GST Declaration, Terms & Authorised Signatory Block */}
          <div className="border-t border-slate-200 pt-4 mt-2 grid grid-cols-1 sm:grid-cols-12 gap-6 text-xs text-slate-700 footer">
            <div className="sm:col-span-7 space-y-2.5">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-0.5">
                  Declaration
                </span>
                <p className="leading-relaxed text-[11px] text-slate-600">{declarationText}</p>
              </div>

              {printConfig.showTermsOnPrint && company.terms && (
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block mb-0.5">
                    Terms &amp; Conditions / नियम व शर्तें
                  </span>
                  <p className="whitespace-pre-line leading-relaxed text-[11px] text-slate-600">
                    {company.terms}
                  </p>
                </div>
              )}
            </div>

            {printConfig.showAuthorizedSignatory && (
              <div className="sm:col-span-5 flex flex-col items-end justify-end text-right pt-2">
                {company.signatureUrl ? (
                  <img
                    src={company.signatureUrl}
                    alt="Authorized Signature"
                    className="max-h-14 max-w-[160px] object-contain mb-1"
                  />
                ) : (
                  <div className="h-10" />
                )}
                <div className="w-48 border-b border-slate-400 mb-1.5" />
                <p className="font-bold text-slate-900 text-xs">For {companyDisplayName}</p>
                <p className="text-[11px] text-slate-500">
                  {company.authorizedSignatory || 'Authorised Signatory'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
