import React from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
  MessageSquare,
  PhoneCall,
  Pill,
  ShieldCheck,
  Truck,
} from 'lucide-react';

interface IndianUserStoriesProps {
  isHindi: boolean;
  isSiteDark: boolean;
  onTryLiveDemo: () => void;
  onOpenCaAuditorMode?: () => void;
}

interface IndustryWorkflow {
  id: string;
  titleEn: string;
  titleHi: string;
  subtitleEn: string;
  subtitleHi: string;
  tagEn: string;
  tagHi: string;
  descriptionEn: string;
  descriptionHi: string;
  outcomeEn: string;
  outcomeHi: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBoxLight: string;
  iconBoxDark: string;
  isCa?: boolean;
}

const WORKFLOWS: IndustryWorkflow[] = [
  {
    id: 'distributor',
    titleEn: 'FMCG & Hardware Wholesale Distribution',
    titleHi: 'FMCG व हार्डवेयर थोक वितरण',
    subtitleEn: 'Bulk Billing, Dispatch & Party Ledgers',
    subtitleHi: 'थोक बिलिंग, डिस्पैच व पार्टी लेज़र',
    tagEn: 'Wholesale Distribution',
    tagHi: 'थोक वितरण',
    descriptionEn:
      'Process multi-page supplier bills with AI PDF import, maintain bill-by-bill party ledgers, track aging dues, and finish evening dispatch closing accurately without missing GST rates.',
    descriptionHi:
      'AI PDF इम्पोर्ट के साथ मल्टी-पेज सप्लायर बिल दर्ज करें, बिल-बाय-बिल पार्टी लेज़र व बकाया ट्रैक करें और बिना GST दर छूटे समय पर डिस्पैच व शाम का हिसाब पूरा करें।',
    outcomeEn: 'Multi-page purchase bills entered in under 2 minutes',
    outcomeHi: 'मल्टी-पेज परचेज़ बिल 2 मिनट से कम में दर्ज',
    icon: Truck,
    iconBoxLight: 'bg-indigo-50 border-indigo-200 text-indigo-700',
    iconBoxDark: 'bg-indigo-950/70 border-indigo-800 text-indigo-300',
  },
  {
    id: 'pharmacy',
    titleEn: 'Retail Pharmacy & Chemist Store',
    titleHi: 'रिटेल फ़ार्मेसी व केमिस्ट स्टोर',
    subtitleEn: 'Batch Tracking, Expiry & Counter Billing',
    subtitleHi: 'बैच ट्रैकिंग, एक्सपायरी व काउंटर बिलिंग',
    tagEn: 'Retail Pharmacy',
    tagHi: 'रिटेल फ़ार्मेसी',
    descriptionEn:
      'Run fast medicine counter checkout with barcode billing, batch & expiry tracking, and low-stock reorder alerts. Share clean GST invoices with scannable UPI QR codes directly on WhatsApp.',
    descriptionHi:
      'बारकोड बिलिंग, बैच व एक्सपायरी ट्रैकिंग और रीऑर्डर अलर्ट के साथ तेज़ मेडिकल काउंटर बिलिंग करें। ग्राहकों को WhatsApp पर UPI QR वाला GST बिल तुरंत भेजें।',
    outcomeEn: 'Faster counter billing with batch & reorder alerts',
    outcomeHi: 'बैच व रीऑर्डर अलर्ट के साथ तेज़ काउंटर बिलिंग',
    icon: Pill,
    iconBoxLight: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    iconBoxDark: 'bg-emerald-950/70 border-emerald-800 text-emerald-300',
  },
  {
    id: 'ca',
    titleEn: 'Chartered Accountant & Tax Audit Workflow',
    titleHi: 'चार्टर्ड अकाउंटेंट व टैक्स ऑडिट कार्यप्रणाली',
    subtitleEn: 'Read-Only Audit Review & Statutory Checks',
    subtitleHi: 'रीड-ऑनली ऑडिट समीक्षा व वैधानिक जाँच',
    tagEn: 'Audit & Compliance',
    tagHi: 'ऑडिट व अनुपालन',
    descriptionEn:
      'Inspect client books in a dedicated read-only CA Auditor Portal without endless spreadsheet back-and-forth. Every edited voucher preserves a clear Before vs. After diff for MCA Rule 11(g) review alongside GSTR-2B matching.',
    descriptionHi:
      'एक्सेल फाइलों के झंझट के बिना समर्पित रीड-ऑनली CA ऑडिटर पोर्टल में क्लाइंट खातों की जाँच करें। हर बदले गए वाउचर का स्पष्ट Before vs. After अंतर MCA Rule 11(g) और GSTR-2B मिलान के साथ उपलब्ध रहता है।',
    outcomeEn: 'Read-only audit review & Rule 11(g) diff trail',
    outcomeHi: 'रीड-ऑनली ऑडिट समीक्षा व Rule 11(g) अंतर लॉग',
    icon: Briefcase,
    iconBoxLight: 'bg-amber-50 border-amber-200 text-amber-700',
    iconBoxDark: 'bg-amber-950/70 border-amber-800 text-amber-300',
    isCa: true,
  },
  {
    id: 'rwa',
    titleEn: 'Housing Society & RWA Committee',
    titleHi: 'हाउसिंग सोसायटी व RWA कमिटी',
    subtitleEn: 'Flat Maintenance, Funds & Transparent Accounts',
    subtitleHi: 'फ्लैट मेंटेनेंस, फंड व पारदर्शी हिसाब',
    tagEn: 'Housing Society & RWA',
    tagHi: 'हाउसिंग सोसायटी (RWA)',
    descriptionEn:
      'Generate monthly maintenance bills for every flat, track sinking and repair funds with optional RWA GST threshold controls, and share UPI payment receipts so resident dues and committee accounts stay transparent.',
    descriptionHi:
      'हर फ्लैट का मासिक मेंटेनेंस बिल बनाएं, सिंकिंग व रिपेयर फंड और वैकल्पिक RWA GST नियम ट्रैक करें, और UPI पेमेंट रसीदें साझा कर कमिटी खातों में पूर्ण पारदर्शिता रखें।',
    outcomeEn: 'Monthly flat billing & receipt distribution in minutes',
    outcomeHi: 'मिनटों में फ्लैट बिलिंग व रसीद वितरण',
    icon: Building2,
    iconBoxLight: 'bg-sky-50 border-sky-200 text-sky-700',
    iconBoxDark: 'bg-sky-950/70 border-sky-800 text-sky-300',
  },
];

export const IndianUserStories: React.FC<IndianUserStoriesProps> = ({
  isHindi,
  isSiteDark,
  onTryLiveDemo,
  onOpenCaAuditorMode,
}) => {
  return (
    <section
      id="stories"
      className={`scroll-mt-24 py-16 border-b transition-colors duration-200 ${
        isSiteDark
          ? 'bg-slate-950 border-slate-800 text-slate-100'
          : 'bg-white border-slate-200/70 text-slate-900'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <div className={`text-xs font-bold tracking-wider uppercase ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
            {isHindi ? 'उद्योग-आधारित कार्यप्रणालियाँ' : 'Practical Indian Workflows'}
          </div>
          <h2 className={`text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
            {isHindi
              ? 'भारतीय व्यापारियों, वितरकों और चार्टर्ड अकाउंटेंट्स के लिए निर्मित'
              : 'Built for Indian Businesses, Distributors & Chartered Accountants'}
          </h2>
          <p className={`text-sm sm:text-base leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
            {isHindi
              ? 'देखें कि थोक व्यापारी, मेडिकल स्टोर, CA प्रैक्टिस और हाउसिंग सोसायटी रोज़ाना के GST और हिसाब-किताब में HisabVeda का उपयोग कैसे करते हैं।'
              : 'See how wholesale distributors, retail chemists, practicing CAs, and housing society committees streamline daily GST, billing, and audit workflows.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6">
          {WORKFLOWS.map((workflow) => {
            const Icon = workflow.icon;
            return (
              <article
                key={workflow.id}
                className={`rounded-2xl border p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all hover:shadow-md ${
                  isSiteDark
                    ? 'bg-slate-900 border-slate-800 hover:border-slate-700'
                    : 'bg-slate-50/60 border-slate-200/80 hover:border-indigo-200'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`w-14 h-14 rounded-2xl border flex items-center justify-center shrink-0 shadow-xs ${
                          isSiteDark ? workflow.iconBoxDark : workflow.iconBoxLight
                        }`}
                        aria-hidden="true"
                      >
                        <Icon className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <h3 className={`text-sm sm:text-base font-extrabold leading-snug ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                          {isHindi ? workflow.titleHi : workflow.titleEn}
                        </h3>
                        <p className={`text-xs font-medium mt-0.5 ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          {isHindi ? workflow.subtitleHi : workflow.subtitleEn}
                        </p>
                        <p className={`text-[11px] font-semibold mt-0.5 ${isSiteDark ? 'text-indigo-300' : 'text-indigo-600'}`}>
                          {isHindi ? workflow.tagHi : workflow.tagEn}
                        </p>
                      </div>
                    </div>
                  </div>

                  <p className={`text-sm leading-relaxed ${isSiteDark ? 'text-slate-200' : 'text-slate-700'}`}>
                    {isHindi ? workflow.descriptionHi : workflow.descriptionEn}
                  </p>
                </div>

                <div
                  className={`pt-3.5 border-t flex flex-wrap items-center justify-between gap-2.5 ${
                    isSiteDark ? 'border-slate-800' : 'border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <BadgeCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className={isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}>
                      {isHindi ? workflow.outcomeHi : workflow.outcomeEn}
                    </span>
                  </div>

                  {workflow.isCa && (
                    <button
                      type="button"
                      onClick={onOpenCaAuditorMode || onTryLiveDemo}
                      className={`px-3 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isSiteDark
                          ? 'bg-indigo-950/60 hover:bg-indigo-900 border-indigo-800 text-indigo-300'
                          : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>{isHindi ? 'CA ऑडिटर पोर्टल देखें' : 'Preview CA Portal'}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Live Walkthrough Invitation */}
        <div
          className={`rounded-2xl border p-5 sm:p-7 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5 ${
            isSiteDark
              ? 'bg-slate-900 border-slate-800'
              : 'bg-indigo-50/70 border-indigo-100'
          }`}
        >
          <div className="space-y-1.5 max-w-2xl">
            <h3 className={`text-base sm:text-lg font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
              {isHindi
                ? 'अपने व्यापार या CA फर्म के लिए लाइव वॉकथ्रू बुक करें'
                : 'Want to see HisabVeda with your own billing workflow?'}
            </h3>
            <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
              {isHindi
                ? 'सीधे भोपाल स्थित हमारी टीम से 15-मिनट का निःशुल्क WhatsApp/AnyDesk डेमो लें — कोई सेल्स प्रेशर नहीं।'
                : 'Book a practical 15-minute live walkthrough directly with our Bhopal team via WhatsApp or screen-share — no sales pressure, just real billing and GST workflows.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={`https://wa.me/918109955303?text=${encodeURIComponent('Namaste, I would like to book a 15-minute live walkthrough of HisabVeda ERP.')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white hv-keep-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs transition-colors whitespace-nowrap"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span>{isHindi ? 'WhatsApp डेमो बुक करें' : 'Book Live Walkthrough'}</span>
            </a>
            <a
              href="tel:+918109955303"
              className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap ${
                isSiteDark
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
                  : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
              }`}
            >
              <PhoneCall className="w-4 h-4 text-indigo-500 shrink-0" />
              <span>+91 8109955303</span>
            </a>
            <button
              type="button"
              onClick={onTryLiveDemo}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white hv-keep-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{isHindi ? 'डेमो चलाएँ' : 'Try Live Demo'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
