import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Mail,
  MessageCircle,
  MessageSquareHeart,
  Monitor,
  Smartphone,
  Star,
  X,
} from 'lucide-react';
import { isElectronDesktopRuntime } from '../../utils/storage';

export type FeedbackCategory =
  | 'App Design & UI'
  | 'Billing / Reports'
  | 'Bug / Issue'
  | 'Feature Request';

const FEEDBACK_CATEGORIES: FeedbackCategory[] = [
  'App Design & UI',
  'Billing / Reports',
  'Bug / Issue',
  'Feature Request',
];

const WHATSAPP_NUMBER = '917489655303';
const FEEDBACK_EMAIL = 'shailendrabanwar@gmail.com';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  isHindi?: boolean;
  userName?: string;
  userEmail?: string;
  companyName?: string;
  appVersion?: string;
}

interface CapturedDeviceContext {
  deviceType: 'Mobile' | 'Desktop';
  viewportWidth: number;
  viewportHeight: number;
  screenWidth: number;
  screenHeight: number;
  runtimeLabel: string;
}

function captureDeviceContext(): CapturedDeviceContext {
  if (typeof window === 'undefined') {
    return {
      deviceType: 'Desktop',
      viewportWidth: 1280,
      viewportHeight: 800,
      screenWidth: 1280,
      screenHeight: 800,
      runtimeLabel: 'Web',
    };
  }

  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  const sw = window.screen?.width || vw;
  const sh = window.screen?.height || vh;
  const ua = (window.navigator?.userAgent || '').toLowerCase();
  const isMobileUa = /android|iphone|ipad|ipod|mobile|opera mini|iemobile/i.test(ua);
  const deviceType: 'Mobile' | 'Desktop' = vw < 768 || isMobileUa ? 'Mobile' : 'Desktop';

  const isStandalonePwa =
    Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches) ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  const runtimeLabel = isElectronDesktopRuntime()
    ? 'Desktop App'
    : isStandalonePwa
      ? 'PWA Standalone'
      : 'Web Browser';

  return {
    deviceType,
    viewportWidth: vw,
    viewportHeight: vh,
    screenWidth: sw,
    screenHeight: sh,
    runtimeLabel,
  };
}

export const FeedbackModal: React.FC<FeedbackModalProps> = ({
  isOpen,
  onClose,
  isHindi = false,
  userName,
  userEmail,
  companyName,
  appVersion,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [hoveredRating, setHoveredRating] = useState<number | null>(null);
  const [category, setCategory] = useState<FeedbackCategory>('App Design & UI');
  const [message, setMessage] = useState<string>('');
  const [submittedVia, setSubmittedVia] = useState<'whatsapp' | 'email' | null>(null);
  const [copiedText, setCopiedText] = useState<boolean>(false);
  const [deviceInfo, setDeviceInfo] = useState<CapturedDeviceContext>(() => captureDeviceContext());

  useEffect(() => {
    if (!isOpen) return;
    setDeviceInfo(captureDeviceContext());
    setSubmittedVia(null);
    setCopiedText(false);

    const handleResize = () => setDeviceInfo(captureDeviceContext());
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen]);

  const effectiveRating = hoveredRating ?? rating;
  const ratingLabels: Record<number, string> = {
    1: isHindi ? 'बहुत खराब (1/5)' : 'Needs Urgent Work (1/5)',
    2: isHindi ? 'सुधार आवश्यक (2/5)' : 'Fair (2/5)',
    3: isHindi ? 'ठीक है (3/5)' : 'Good (3/5)',
    4: isHindi ? 'बहुत अच्छा (4/5)' : 'Very Good (4/5)',
    5: isHindi ? 'शानदार अनुभव! (5/5)' : 'Excellent! (5/5)',
  };

  const formattedFeedbackText = useMemo(() => {
    const stars = '★'.repeat(rating) + '☆'.repeat(Math.max(0, 5 - rating));
    const trimmedMsg = message.trim() || '(No detailed message entered)';
    const deviceSummary = `${deviceInfo.deviceType} (${deviceInfo.viewportWidth}x${deviceInfo.viewportHeight}, Screen ${deviceInfo.screenWidth}x${deviceInfo.screenHeight}, ${deviceInfo.runtimeLabel}${appVersion ? `, v${appVersion.replace(/^v/i, '')}` : ''})`;

    const lines = [
      '*HisabVeda ERP — Early-Access Feedback*',
      `Rating: ${stars} (${rating}/5)`,
      `Category: ${category}`,
      ...(companyName ? [`Company: ${companyName}`] : []),
      ...(userName || userEmail
        ? [`User: ${[userName, userEmail].filter(Boolean).join(' • ')}`]
        : []),
      '',
      `Message: ${trimmedMsg}`,
      '',
      `Device Info: ${deviceSummary}`,
    ];
    return lines.join('\n');
  }, [rating, category, message, deviceInfo, companyName, userName, userEmail, appVersion]);

  if (!isOpen) return null;

  const whatsappHref = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
    formattedFeedbackText
  )}`;

  const emailSubject = `[HisabVeda Feedback] ${category} (${rating}/5 Stars)`;
  const emailHref = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
    emailSubject
  )}&body=${encodeURIComponent(formattedFeedbackText.replace(/\*/g, ''))}`;

  const handleCopyFeedback = async () => {
    try {
      await navigator.clipboard.writeText(formattedFeedbackText.replace(/\*/g, ''));
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="hv-surface border border-[var(--border-subtle)] rounded-2xl sm:rounded-3xl w-full max-w-md mx-auto max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden text-[var(--text-primary)] box-border"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hv-feedback-title"
      >
        {/* Header */}
        <div className="px-4 py-3.5 sm:px-5 sm:py-4 hv-elevated border-b border-[var(--border-primary)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl hv-pill-indigo border shrink-0">
              <MessageSquareHeart className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="hv-feedback-title"
                className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] truncate"
              >
                {isHindi ? 'फीडबैक और समीक्षा (Feedback & Review)' : 'Feedback & Review'}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {isHindi
                  ? 'अर्ली-एक्सेस सुझाव, बग रिपोर्ट या नई सुविधा बताएं'
                  : 'Share your experience, bug reports, or feature ideas'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--hover-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-primary)] transition cursor-pointer shrink-0"
            aria-label={isHindi ? 'बंद करें' : 'Close feedback modal'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
          {/* 1. Star Rating */}
          <div className="hv-elevated rounded-2xl p-3.5 border border-[var(--border-primary)] space-y-2 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              {isHindi ? 'आपका अनुभव कैसा रहा?' : 'Rate Your Experience'}
            </div>
            <div className="flex items-center justify-center gap-1.5 sm:gap-2">
              {[1, 2, 3, 4, 5].map((star) => {
                const isActive = star <= effectiveRating;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    onMouseEnter={() => setHoveredRating(star)}
                    onMouseLeave={() => setHoveredRating(null)}
                    aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                    className="p-1.5 rounded-xl hover:bg-[var(--hover-surface)] transition-transform active:scale-95 cursor-pointer"
                  >
                    <Star
                      className={`w-7 h-7 sm:w-8 sm:h-8 transition-colors ${
                        isActive
                          ? 'fill-amber-400 text-amber-400 drop-shadow-xs'
                          : 'text-[var(--text-muted)] opacity-45'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <div className="text-xs font-extrabold text-amber-500">
              {ratingLabels[effectiveRating]}
            </div>
          </div>

          {/* 2. Category Selector */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              {isHindi ? 'विषय चुनें (Category)' : 'Feedback Category'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {FEEDBACK_CATEGORIES.map((cat) => {
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold text-left transition cursor-pointer flex items-center justify-between gap-1.5 ${
                      selected
                        ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500 shadow-sm'
                        : 'hv-elevated text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-[var(--border-subtle)] hover:bg-[var(--hover-surface)]'
                    }`}
                  >
                    <span className="truncate">{cat}</span>
                    {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Message Textarea */}
          <div className="space-y-1.5">
            <label
              htmlFor="hv-feedback-message"
              className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"
            >
              {isHindi ? 'आपका संदेश (Message)' : 'Your Feedback'}
            </label>
            <textarea
              id="hv-feedback-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tell us what you liked or what we should improve..."
              className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-indigo-500 resize-y min-h-[96px]"
            />
          </div>

          {/* 4. Auto-attached Device Info */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-primary)] text-[11px] text-[var(--text-muted)]">
            <div className="flex items-center gap-1.5 min-w-0">
              {deviceInfo.deviceType === 'Mobile' ? (
                <Smartphone className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              ) : (
                <Monitor className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              )}
              <span className="truncate">
                Auto-attached: <strong className="text-[var(--text-secondary)]">{deviceInfo.deviceType}</strong> •{' '}
                {deviceInfo.viewportWidth}×{deviceInfo.viewportHeight} ({deviceInfo.runtimeLabel})
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyFeedback}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] font-semibold shrink-0 cursor-pointer"
              title="Copy formatted feedback"
            >
              {copiedText ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copiedText ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {submittedVia && (
            <div className="p-2.5 rounded-xl hv-pill-emerald border text-xs font-bold flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {submittedVia === 'whatsapp'
                  ? isHindi
                    ? 'WhatsApp खुल रहा है — आपका फीडबैक पहले से भर दिया गया है!'
                    : 'Opening WhatsApp with your feedback pre-filled. Thank you!'
                  : isHindi
                    ? 'ईमेल ऐप खुल रहा है — आपके बहुमूल्य सुझाव के लिए धन्यवाद!'
                    : 'Opening your email app with feedback pre-filled. Thank you!'}
              </span>
            </div>
          )}

          {/* 5. One-Click WhatsApp & Email Actions */}
          <div className="space-y-2 pt-1">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                setSubmittedVia('whatsapp');
                if (window.hisabvedaDesktop?.openExternalUrl) {
                  e.preventDefault();
                  void window.hisabvedaDesktop.openExternalUrl(whatsappHref);
                }
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white font-extrabold text-xs sm:text-sm shadow-lg shadow-emerald-600/25 transition cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>
                {isHindi ? 'WhatsApp पर फीडबैक भेजें' : 'Send Feedback on WhatsApp'}
              </span>
            </a>

            <a
              href={emailHref}
              onClick={() => setSubmittedVia('email')}
              className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-xl hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-xs transition cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span>
                {isHindi
                  ? `ईमेल द्वारा भेजें (${FEEDBACK_EMAIL})`
                  : `Send via Email (${FEEDBACK_EMAIL})`}
              </span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
