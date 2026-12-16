import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageSquare,
  Sparkles,
  X,
} from 'lucide-react';
import { LicenseEdition, LicenseValidity, PortalOrder } from '../../types';
import {
  CheckoutPaymentConfig,
  fetchPublicPaymentConfig,
  formatInrAmount,
  getPlanPriceInr,
  loadCachedPaymentConfig,
  OFFICIAL_RECEIPT_ISSUER,
  PORTAL_PLAN_CATALOG,
} from '../../utils/customerPortal';
import { sanitizeUserErrorMessage } from '../../utils/errorSanitizer';

interface UpgradePlanModalProps {
  isOpen: boolean;
  currentEdition: LicenseEdition;
  currentValidity: LicenseValidity;
  defaultCustomerName: string;
  defaultBusinessName: string;
  defaultPhone: string;
  defaultEmail: string;
  defaultGstin?: string;
  onClose: () => void;
  onSubmitUpgradeOrder: (params: {
    edition: LicenseEdition;
    validity: LicenseValidity;
    paymentMethod: PortalOrder['paymentMethod'];
    paymentReference: string;
  }) => Promise<PortalOrder>;
}

export const UpgradePlanModal: React.FC<UpgradePlanModalProps> = ({
  isOpen,
  currentEdition,
  currentValidity,
  defaultCustomerName,
  defaultBusinessName,
  defaultPhone,
  defaultEmail,
  onClose,
  onSubmitUpgradeOrder,
}) => {
  const [selectedEdition, setSelectedEdition] = useState<LicenseEdition>(() =>
    currentEdition === 'STARTER' ? 'BUSINESS' : currentEdition
  );
  const [selectedValidity, setSelectedValidity] = useState<LicenseValidity>('LIFETIME');
  const [paymentMethod, setPaymentMethod] = useState<PortalOrder['paymentMethod']>('UPI');
  const [paymentRef, setPaymentRef] = useState('');
  const [upiCopied, setUpiCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdOrder, setCreatedOrder] = useState<PortalOrder | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<CheckoutPaymentConfig>(() =>
    loadCachedPaymentConfig()
  );

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    void fetchPublicPaymentConfig().then((cfg) => {
      if (active) setPaymentConfig(cfg);
    });
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<CheckoutPaymentConfig>).detail;
      if (detail) setPaymentConfig(detail);
    };
    window.addEventListener('hv_payment_config_updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('hv_payment_config_updated', onUpdated);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const amountInr = getPlanPriceInr(selectedEdition, selectedValidity);
  const planMeta = PORTAL_PLAN_CATALOG[selectedEdition];
  const configuredUpiId = paymentConfig.upiId.trim();
  const configuredQrDataUrl = paymentConfig.upiQrImageDataUrl.trim();
  const hasConfiguredUpi = Boolean(configuredUpiId || configuredQrDataUrl);
  const payeeDisplayName = paymentConfig.upiPayeeName.trim() || OFFICIAL_RECEIPT_ISSUER.issuerName;
  const rzpKey =
    paymentConfig.razorpayKeyId.trim() ||
    ((import.meta as any).env?.VITE_RAZORPAY_KEY_ID || '').trim();
  const upiUri = configuredUpiId
    ? `upi://pay?pa=${encodeURIComponent(configuredUpiId)}&pn=${encodeURIComponent(
        payeeDisplayName
      )}&am=${amountInr}&cu=INR&tn=${encodeURIComponent(
        `HisabVeda ${planMeta.title} ${selectedValidity}`
      )}`
    : '';

  const handleCopyUpi = async () => {
    if (!configuredUpiId) return;
    try {
      await navigator.clipboard.writeText(configuredUpiId);
      setUpiCopied(true);
      setTimeout(() => setUpiCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (paymentMethod === 'UPI' && hasConfiguredUpi && paymentRef.trim().length < 4) {
      setErrorMsg('Please enter your UPI UTR / Transaction Reference ID or choose Request Callback.');
      return;
    }
    setSubmitting(true);
    try {
      const order = await onSubmitUpgradeOrder({
        edition: selectedEdition,
        validity: selectedValidity,
        paymentMethod,
        paymentReference: paymentRef.trim() || 'UPGRADE-INQUIRY',
      });
      setCreatedOrder(order);
    } catch (err: any) {
      setErrorMsg(sanitizeUserErrorMessage(err, 'Unable to submit upgrade order. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappUpgradeHref = createdOrder
    ? `https://wa.me/${OFFICIAL_RECEIPT_ISSUER.whatsappNumber}?text=${encodeURIComponent(
        `Hello HisabVeda Team,\nI submitted an upgrade order from the Customer Portal.\nReceipt Ref: ${createdOrder.receiptNumber}\nPlan: ${planMeta.title} (${selectedValidity})\nAmount: ${formatInrAmount(amountInr)}\nAccount Email: ${defaultEmail}\nBusiness: ${defaultBusinessName || defaultCustomerName}\nPayment Ref: ${createdOrder.paymentReference || 'Pending'}\nPhone: ${defaultPhone || 'N/A'}`
      )}`
    : '#';

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl my-auto shadow-2xl overflow-hidden text-slate-800">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Upgrade Plan or Switch to Lifetime
              </h3>
              <p className="text-xs text-slate-500">
                Current Plan: {PORTAL_PLAN_CATALOG[currentEdition]?.title || currentEdition} ({currentValidity})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[82vh] overflow-y-auto space-y-5">
          {createdOrder ? (
            <div className="space-y-4 text-center py-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-lg font-extrabold text-slate-900">
                  Upgrade Request Recorded
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Order Reference <span className="font-mono font-bold text-slate-900">{createdOrder.receiptNumber}</span> has been saved to your Billing History for verification.
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left text-xs space-y-1.5 max-w-md mx-auto">
                <div className="flex justify-between">
                  <span className="text-slate-500">Selected Edition</span>
                  <span className="font-bold text-slate-900">{planMeta.title}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Validity</span>
                  <span className="font-bold text-slate-900">
                    {selectedValidity === 'LIFETIME' ? 'Lifetime (Never Expires)' : 'Annual (1 Year)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Order Total</span>
                  <span className="font-bold font-mono tabular-nums text-indigo-700">
                    {formatInrAmount(amountInr)}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <a
                  href={whatsappUpgradeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Confirm on WhatsApp ({OFFICIAL_RECEIPT_ISSUER.phone})</span>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Return to Billing History
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Edition Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  1. Choose Edition
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(['STARTER', 'BUSINESS', 'ENTERPRISE'] as const).map((ed) => {
                    const item = PORTAL_PLAN_CATALOG[ed];
                    const selected = selectedEdition === ed;
                    const displayPrice =
                      selectedValidity === 'LIFETIME' ? item.lifetimePriceInr : item.annualPriceInr;
                    return (
                      <button
                        key={ed}
                        type="button"
                        onClick={() => setSelectedEdition(ed)}
                        className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                          selected
                            ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-extrabold text-slate-900">{item.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{item.maxSeatsLabel}</div>
                        <div className="text-base font-extrabold text-indigo-700 font-mono tabular-nums mt-2">
                          {formatInrAmount(displayPrice)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Validity Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  2. Billing Validity
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      { id: 'LIFETIME', title: 'Lifetime License (One-Time)', sub: 'Never expires · No yearly renewal' },
                      { id: 'ANNUAL', title: 'Annual License (1 Year)', sub: '365 days full access & updates' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedValidity(opt.id)}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        selectedValidity === opt.id
                          ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900">{opt.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Method & UPI QR */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">3. Payment Details</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      [
                        { id: 'UPI', label: 'Instant UPI QR' },
                        { id: 'RAZORPAY', label: 'Razorpay Online' },
                        { id: 'BANK_TRANSFER', label: 'Bank / NEFT' },
                        { id: 'UPGRADE_REQUEST', label: 'Request Callback' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          paymentMethod === m.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-600'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentMethod === 'RAZORPAY' && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                    <div className="font-extrabold text-slate-900 flex items-center gap-1.5 text-indigo-700">
                      <Sparkles className="w-4 h-4 text-indigo-600" />
                      <span>Instant Online Upgrade via Razorpay</span>
                    </div>
                    {rzpKey ? (
                      <>
                        <p className="text-slate-600 leading-relaxed">
                          Pay securely with UPI, Card, NetBanking, or Wallet. Your portal upgrade order and license certificate will be recorded automatically.
                        </p>
                        <button
                          type="button"
                          onClick={async () => {
                            setSubmitting(true);
                            try {
                              const loaded = await new Promise((res) => {
                                if ((window as any).Razorpay) return res(true);
                                const s = document.createElement('script');
                                s.src = 'https://checkout.razorpay.com/v1/checkout.js';
                                s.onload = () => res(true);
                                s.onerror = () => res(false);
                                document.body.appendChild(s);
                              });
                              if (!loaded) {
                                setErrorMsg('Unable to load Razorpay SDK. Please use WhatsApp payment link or Request Callback.');
                                setSubmitting(false);
                                return;
                              }
                              const rzp = new (window as any).Razorpay({
                                key: rzpKey,
                                amount: amountInr * 100,
                                currency: 'INR',
                                name: 'HisabVeda Infotech',
                                description: `HisabVeda ERP - ${planMeta.title} (${selectedValidity})`,
                                handler: async (response: any) => {
                                  const refId = response.razorpay_payment_id || 'RZP-PAID';
                                  const order = await onSubmitUpgradeOrder({
                                    edition: selectedEdition,
                                    validity: selectedValidity,
                                    paymentMethod: 'RAZORPAY',
                                    paymentReference: refId,
                                  });
                                  setCreatedOrder(order);
                                  setSubmitting(false);
                                },
                                prefill: {
                                  name: defaultCustomerName,
                                  email: defaultEmail,
                                  contact: defaultPhone,
                                },
                                theme: { color: '#4f46e5' },
                              });
                              rzp.open();
                            } catch (err: any) {
                              setErrorMsg(sanitizeUserErrorMessage(err, 'Payment processing error. Please try again.'));
                              setSubmitting(false);
                            }
                          }}
                          className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                          <span>Pay {formatInrAmount(amountInr)} Securely Now</span>
                        </button>
                      </>
                    ) : (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2 text-amber-950">
                        <p className="font-semibold">
                          Contact +91 8109955303 on WhatsApp for instant payment link.
                        </p>
                        <a
                          href={`https://wa.me/${OFFICIAL_RECEIPT_ISSUER.whatsappNumber}?text=${encodeURIComponent(
                            `Hello HisabVeda Team, please share an instant payment link for ${planMeta.title} (${selectedValidity} - ${formatInrAmount(amountInr)}). Account: ${defaultEmail}`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Message on WhatsApp (+91 8109955303)</span>
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {paymentMethod === 'UPI' && (
                  hasConfiguredUpi ? (
                    <div className="flex flex-col sm:flex-row items-center gap-4 bg-white border border-slate-200 rounded-xl p-4">
                      <div className="p-2 bg-white border border-slate-200 rounded-xl shrink-0">
                        {configuredQrDataUrl ? (
                          <img
                            src={configuredQrDataUrl}
                            alt="HisabVeda Bank UPI QR Code"
                            className="w-28 h-28 object-contain rounded-lg"
                          />
                        ) : (
                          <QRCodeSVG value={upiUri} size={112} level="M" />
                        )}
                      </div>
                      <div className="space-y-2 text-xs flex-1">
                        <div className="font-bold text-slate-900">
                          Scan &amp; Pay {formatInrAmount(amountInr)} via GPay / PhonePe / Paytm
                        </div>
                        {configuredUpiId && (
                          <div className="flex items-center gap-2 flex-wrap">
                            <code className="px-2.5 py-1 rounded bg-slate-100 border border-slate-200 font-mono text-slate-900 font-semibold">
                              {configuredUpiId}
                            </code>
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              className="px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              {upiCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              <span>{upiCopied ? 'Copied' : 'Copy UPI'}</span>
                            </button>
                          </div>
                        )}
                        <p className="text-[11px] text-slate-500">
                          Payee: {payeeDisplayName} ({OFFICIAL_RECEIPT_ISSUER.issuerName})
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5 text-xs text-amber-950">
                      <div className="font-extrabold text-slate-900">
                        Instant UPI Payment Link via Official Desk
                      </div>
                      <p className="font-semibold text-amber-900">
                        Contact +91 8109955303 on WhatsApp for instant payment link.
                      </p>
                      <a
                        href={`https://wa.me/${OFFICIAL_RECEIPT_ISSUER.whatsappNumber}?text=${encodeURIComponent(
                          `Hello HisabVeda Team, please send the UPI QR / instant payment link for ${planMeta.title} (${selectedValidity} - ${formatInrAmount(amountInr)}). Email: ${defaultEmail}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Get Instant Payment Link on WhatsApp (+91 8109955303)</span>
                      </a>
                    </div>
                  )
                )}

                {paymentMethod === 'BANK_TRANSFER' && (
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs text-slate-600 space-y-1">
                    <p className="font-bold text-slate-900">NEFT / IMPS / RTGS Transfer</p>
                    <p>
                      Message or call <span className="font-mono font-bold text-slate-900">{OFFICIAL_RECEIPT_ISSUER.phone}</span> for current account &amp; IFSC details, then enter your UTR reference below.
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {paymentMethod === 'UPGRADE_REQUEST'
                      ? 'Optional Note / Preferred Call Time'
                      : 'UPI UTR / Bank Transaction Reference Number'}
                  </label>
                  <input
                    type="text"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder={
                      paymentMethod === 'UPGRADE_REQUEST'
                        ? 'e.g., Call me after 3 PM to upgrade from Starter to Business Pro'
                        : 'e.g., 431209876543 (12-digit UTR)'
                    }
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-mono text-slate-900 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="text-xs text-slate-500">
                  Payable Total:{' '}
                  <span className="text-base font-extrabold text-slate-900 font-mono tabular-nums">
                    {formatInrAmount(amountInr)}
                  </span>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <span>Submit Upgrade Order</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
