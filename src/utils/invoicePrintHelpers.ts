import { CompanyDetails, InvoiceItem, SalesInvoice } from '../types';
import { INDIAN_STATE_CODES } from './gstin';

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export interface DispatchMetadataItem {
  id: string;
  label: string;
  value: string;
  mono?: boolean;
}

export interface HsnTaxSummaryRow {
  hsn: string;
  taxRate: number;
  taxableValue: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  cessAmount: number;
  totalTax: number;
}

export interface HsnTaxSummaryResult {
  rows: HsnTaxSummaryRow[];
  totalTaxableValue: number;
  totalCgstAmount: number;
  totalSgstAmount: number;
  totalIgstAmount: number;
  totalCessAmount: number;
  totalTaxAmount: number;
}

export interface BankRemittanceInfo {
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  branch: string;
  ifscAndBranch: string;
  upiId: string;
  hasBankDetails: boolean;
  hasUpiId: boolean;
}

export function escapePrintHtml(val?: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatCompanyFullAddress(company?: Partial<CompanyDetails> | null): string {
  if (!company) return '';
  const base = (company.address || '').trim();
  const baseLower = base.toLowerCase();
  const parts: string[] = [];
  if (base) parts.push(base);

  const city = (company.city || '').trim();
  if (city && !baseLower.includes(city.toLowerCase())) {
    parts.push(city);
  }

  const state = (company.state || '').trim();
  if (state && !baseLower.includes(state.toLowerCase())) {
    parts.push(state);
  }

  const pincode = (company.pincode || '').trim();
  if (pincode && !baseLower.includes(pincode.toLowerCase())) {
    if (parts.length > 0) {
      parts[parts.length - 1] = `${parts[parts.length - 1]} - ${pincode}`;
    } else {
      parts.push(pincode);
    }
  }

  return parts.join(', ');
}

export function formatCompanyContactParts(
  company?: Partial<CompanyDetails> | null,
  options?: { compact?: boolean }
): string[] {
  if (!company) return [];
  const compact = Boolean(options?.compact);
  const parts: string[] = [];

  const phone = (company.phone || '').trim();
  const alt = (company.alternatePhone || '').trim();
  const wa = (company.whatsappNumber || '').trim();
  const email = (company.email || '').trim();
  const website = (company.website || '').trim();

  if (phone) {
    parts.push(`${compact ? 'Ph' : 'Mobile'}: ${phone}`);
  }

  if (alt && alt !== phone && wa && wa !== phone && wa === alt) {
    parts.push(`${compact ? 'Alt/WA' : 'Alt / WhatsApp'}: ${alt}`);
  } else {
    if (alt && alt !== phone) {
      parts.push(`${compact ? 'Alt' : 'Alt. Phone'}: ${alt}`);
    }
    if (wa && wa !== phone && wa !== alt) {
      parts.push(`${compact ? 'WA' : 'WhatsApp'}: ${wa}`);
    }
  }

  if (email) {
    parts.push(`${compact ? 'Email' : 'Email'}: ${email}`);
  }
  if (website) {
    parts.push(`${compact ? 'Web' : 'Website'}: ${website}`);
  }

  return parts;
}

export function formatCompanyContactLine(
  company?: Partial<CompanyDetails> | null,
  separator = ' · ',
  options?: { compact?: boolean }
): string {
  return formatCompanyContactParts(company, options).join(separator);
}

export function formatCompanyStateLabel(company?: Partial<CompanyDetails> | null): string {
  if (!company) return '';
  const gstin = (company.gstin || '').trim().toUpperCase();
  const rawCode = (company.stateCode || '').trim() || (/^\d{2}/.test(gstin) ? gstin.slice(0, 2) : '');
  const stateName = (company.state || '').trim() || (rawCode ? INDIAN_STATE_CODES[rawCode] || '' : '');

  if (stateName && rawCode) return `${stateName} (Code: ${rawCode})`;
  if (stateName) return stateName;
  if (rawCode) return `Code: ${rawCode}`;
  return (company.country || '').trim();
}

export function resolvePartyStateDisplay(gstin?: string, state?: string): string {
  const cleanGstin = (gstin || '').trim().toUpperCase();
  const codeFromGstin =
    cleanGstin && cleanGstin !== 'URP' && /^\d{2}/.test(cleanGstin) ? cleanGstin.slice(0, 2) : '';
  const resolvedState = (state || '').trim() || (codeFromGstin ? INDIAN_STATE_CODES[codeFromGstin] || '' : '');

  if (resolvedState && codeFromGstin) return `${resolvedState} (${codeFromGstin})`;
  if (resolvedState) return resolvedState;
  if (codeFromGstin) return `State Code ${codeFromGstin}`;
  return '';
}

export function buildDispatchMetadataItems(invoice: Partial<SalesInvoice>): DispatchMetadataItem[] {
  const items: DispatchMetadataItem[] = [];

  const orderNo = (invoice.orderReferenceNo || '').trim();
  const orderDate = (invoice.orderDate || '').trim();
  if (orderNo || orderDate) {
    items.push({
      id: 'order',
      label: "PO / Buyer's Order",
      value: [orderNo, orderDate ? `dt. ${orderDate}` : ''].filter(Boolean).join(' · '),
      mono: true,
    });
  }

  const refNo = (invoice.referenceNo || '').trim();
  const refDate = (invoice.referenceDate || '').trim();
  if (refNo || refDate) {
    items.push({
      id: 'reference',
      label: 'Reference / PI No.',
      value: [refNo, refDate ? `dt. ${refDate}` : ''].filter(Boolean).join(' · '),
      mono: true,
    });
  }

  const termsOfPayment = (invoice.termsOfPayment || '').trim();
  const paymentMode =
    invoice.paymentMode && invoice.paymentMode !== 'CREDIT' ? invoice.paymentMode.replace(/_/g, ' ') : '';
  if (termsOfPayment || paymentMode) {
    items.push({
      id: 'paymentTerms',
      label: 'Payment Terms',
      value: termsOfPayment || paymentMode,
    });
  }

  const ewayNo = (invoice.ewayBillNumber || '').trim();
  const ewayDate = (invoice.ewayBillDate || '').trim();
  const dnNo = (invoice.deliveryNoteNo || '').trim();
  const dnDate = (invoice.deliveryNoteDate || '').trim();
  const ewayPart = ewayNo ? `EWB ${ewayNo}${ewayDate ? ` (${ewayDate})` : ''}` : '';
  const dnPart = dnNo ? `Challan ${dnNo}${dnDate ? ` (${dnDate})` : ''}` : '';
  const dispatchDocValue = [ewayPart, dnPart].filter(Boolean).join(' · ');
  if (dispatchDocValue) {
    items.push({
      id: 'dispatchDoc',
      label: ewayNo && dnNo ? 'E-Way Bill / Dispatch Doc' : ewayNo ? 'E-Way Bill No.' : 'Dispatch Doc / Challan',
      value: dispatchDocValue,
      mono: true,
    });
  }

  const shippedVia = (invoice.shippedVia || '').trim();
  const vehicleNo = (invoice.vehicleNo || '').trim();
  const transporterId = (invoice.transporterId || '').trim();
  const vehiclePart = vehicleNo && !shippedVia.toLowerCase().includes(vehicleNo.toLowerCase()) ? vehicleNo : '';
  const transporterValue = [shippedVia, vehiclePart, transporterId ? `ID: ${transporterId}` : '']
    .filter(Boolean)
    .join(' · ');
  if (transporterValue) {
    items.push({
      id: 'transporter',
      label: 'Dispatched Through',
      value: transporterValue,
    });
  }

  const destination = (invoice.destination || '').trim();
  if (destination) {
    items.push({
      id: 'destination',
      label: 'Destination',
      value: destination,
    });
  }

  const termsOfDelivery = (invoice.termsOfDelivery || '').trim();
  if (termsOfDelivery) {
    items.push({
      id: 'deliveryTerms',
      label: 'Delivery Terms',
      value: termsOfDelivery,
    });
  }

  return items;
}

export function buildHsnTaxSummary(invoice: Partial<SalesInvoice>): HsnTaxSummaryResult {
  const isInterState = Boolean(invoice.isInterState);
  const map = new Map<string, HsnTaxSummaryRow>();

  for (const item of invoice.items || []) {
    const hsn = (item.hsnSacCode || '').trim() || '-';
    const ratePct = Number(item.taxRate) || 0;
    const key = `${hsn}__${ratePct}`;
    const taxable = round2(
      (Number(item.quantity) || 0) *
        (Number(item.rate) || 0) *
        (1 - (Number(item.discountPercent) || 0) / 100)
    );
    const lineTax = round2(Number(item.taxAmount) || 0);
    const lineCess = round2(Number(item.cessAmount) || 0);
    const cgst = isInterState ? 0 : round2(lineTax / 2);
    const sgst = isInterState ? 0 : round2(lineTax - cgst);
    const igst = isInterState ? lineTax : 0;

    if (!map.has(key)) {
      map.set(key, {
        hsn,
        taxRate: ratePct,
        taxableValue: 0,
        cgstRate: isInterState ? 0 : ratePct / 2,
        cgstAmount: 0,
        sgstRate: isInterState ? 0 : ratePct / 2,
        sgstAmount: 0,
        igstRate: isInterState ? ratePct : 0,
        igstAmount: 0,
        cessAmount: 0,
        totalTax: 0,
      });
    }

    const row = map.get(key)!;
    row.taxableValue = round2(row.taxableValue + taxable);
    row.cgstAmount = round2(row.cgstAmount + cgst);
    row.sgstAmount = round2(row.sgstAmount + sgst);
    row.igstAmount = round2(row.igstAmount + igst);
    row.cessAmount = round2(row.cessAmount + lineCess);
    row.totalTax = round2(row.totalTax + lineTax + lineCess);
  }

  const rows = Array.from(map.values());
  const totalTaxableValue = round2(rows.reduce((s, r) => s + r.taxableValue, 0));
  const totalCgstAmount = round2(rows.reduce((s, r) => s + r.cgstAmount, 0));
  const totalSgstAmount = round2(rows.reduce((s, r) => s + r.sgstAmount, 0));
  const totalIgstAmount = round2(rows.reduce((s, r) => s + r.igstAmount, 0));
  const totalCessAmount = round2(rows.reduce((s, r) => s + r.cessAmount, 0));
  const totalTaxAmount = round2(rows.reduce((s, r) => s + r.totalTax, 0));

  return {
    rows,
    totalTaxableValue,
    totalCgstAmount,
    totalSgstAmount,
    totalIgstAmount,
    totalCessAmount,
    totalTaxAmount,
  };
}

export function formatQuantitySummary(items: InvoiceItem[] = []): string {
  const totalQty = Math.round(items.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0) * 1000) / 1000;
  const distinctUnits = Array.from(
    new Set(items.map((it) => (it.unit || '').trim()).filter(Boolean))
  );
  if (distinctUnits.length === 1) {
    return `${totalQty} ${distinctUnits[0]}`;
  }
  return `${totalQty} Qty`;
}

export function resolveBankRemittanceInfo(company?: Partial<CompanyDetails> | null): BankRemittanceInfo {
  const bankName = (company?.bankName || '').trim();
  const accountNumber = (company?.accountNumber || '').trim();
  const ifscCode = (company?.ifscCode || '').trim().toUpperCase();
  const branch = (company?.branch || '').trim();
  const currency = company?.currency || 'INR';
  const rawUpi = (company?.upiId || '').trim();
  const upiId = currency === 'INR' ? rawUpi : '';

  const hasBankDetails = Boolean(bankName || accountNumber || ifscCode || branch);
  const explicitHolder = (company?.accountHolderName || '').trim();
  const accountHolderName = explicitHolder || (hasBankDetails ? (company?.name || '').trim() : '');
  const ifscAndBranch = [ifscCode, branch].filter(Boolean).join(' · ');

  return {
    accountHolderName,
    bankName,
    accountNumber,
    ifscCode,
    branch,
    ifscAndBranch,
    upiId,
    hasBankDetails,
    hasUpiId: Boolean(upiId),
  };
}
