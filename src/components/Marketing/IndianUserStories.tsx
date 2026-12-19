import React, { useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  MessageSquare,
  PhoneCall,
  Quote,
  ShieldCheck,
} from 'lucide-react';
import distributorPortrait from '../../assets/images/portrait_mp_distributor_1797668983398.jpg';
import pharmacyPortrait from '../../assets/images/portrait_pharmacy_owner_1797668983330.jpg';
import caPortrait from '../../assets/images/portrait_chartered_accountant_1797668984574.jpg';
import rwaPortrait from '../../assets/images/portrait_rwa_secretary_1797668984786.jpg';

interface IndianUserStoriesProps {
  isHindi: boolean;
  isSiteDark: boolean;
  onTryLiveDemo: () => void;
  onOpenCaAuditorMode?: () => void;
}

interface UserStory {
  id: string;
  name: string;
  initials: string;
  roleEn: string;
  roleHi: string;
  location: string;
  image: string;
  tagEn: string;
  tagHi: string;
  quoteEn: string;
  quoteHi: string;
  outcomeEn: string;
  outcomeHi: string;
  isCa?: boolean;
}

const STORIES: UserStory[] = [
  {
    id: 'distributor',
    name: 'Rajesh Agrawal',
    initials: 'RA',
    roleEn: 'Wholesale Distributor · FMCG & Hardware',
    roleHi: 'थोक वितरक · FMCG व हार्डवेयर',
    location: 'Bhopal, Madhya Pradesh',
    image: distributorPortrait,
    tagEn: 'Wholesale Distribution',
    tagHi: 'थोक वितरण',
    quoteEn:
      'Earlier our billing staff spent two hours every evening typing multi-page supplier bills. With AI PDF import and bill-by-bill party ledgers, dispatch and evening closing finish on time without missing GST rates.',
    quoteHi:
      'पहले हमारे स्टाफ को हर शाम सप्लायर बिल टाइप करने में दो घंटे लगते थे। अब AI PDF इम्पोर्ट और पार्टी लेज़र से डिस्पैच व हिसाब समय पर पूरा हो जाता है।',
    outcomeEn: 'Multi-page purchase bills entered in under 2 minutes',
    outcomeHi: 'मल्टी-पेज परचेज़ बिल 2 मिनट से कम में दर्ज',
  },
  {
    id: 'pharmacy',
    name: 'Sangeetha Sharma',
    initials: 'SS',
    roleEn: 'Owner, Swathi Pharmacy & Chemist',
    roleHi: 'संचालिका, स्वाति फ़ार्मेसी व केमिस्ट',
    location: 'Indore, Madhya Pradesh',
    image: pharmacyPortrait,
    tagEn: 'Retail Pharmacy',
    tagHi: 'रिटेल फ़ार्मेसी',
    quoteEn:
      'At the medicine counter, barcode billing and quick reorder alerts keep fast-moving strips stocked. Customers love getting clean GST bills with UPI QR directly on WhatsApp.',
    quoteHi:
      'मेडिकल काउंटर पर बारकोड बिलिंग और रीऑर्डर अलर्ट से ज़रूरी दवाइयों का स्टॉक कभी खत्म नहीं होता। ग्राहक WhatsApp पर UPI QR वाला GST बिल तुरंत पा लेते हैं।',
    outcomeEn: 'Faster counter billing with batch & reorder alerts',
    outcomeHi: 'बैच व रीऑर्डर अलर्ट के साथ तेज़ काउंटर बिलिंग',
  },
  {
    id: 'ca',
    name: 'CA Vikramaditya Kulkarni, FCA',
    initials: 'VK',
    roleEn: 'Practicing Chartered Accountant',
    roleHi: 'प्रैक्टिसिंग चार्टर्ड अकाउंटेंट (FCA)',
    location: 'Pune, Maharashtra',
    image: caPortrait,
    tagEn: 'Audit & Compliance',
    tagHi: 'ऑडिट व अनुपालन',
    quoteEn:
      'The read-only CA Auditor Portal saves endless spreadsheet back-and-forth during tax season. Every edited voucher keeps a clear Before vs. After diff for MCA Rule 11(g) verification alongside clean GSTR-2B matching.',
    quoteHi:
      'रीड-ऑनली CA ऑडिटर पोर्टल से टैक्स सीज़न में एक्सेल फाइलों का झंझट खत्म हो गया। हर बदले गए वाउचर का स्पष्ट Before vs. After अंतर और GSTR-2B मिलान एक जगह मिलता है।',
    outcomeEn: 'Verified read-only audit review & Rule 11(g) diff trail',
    outcomeHi: 'रीड-ऑनली ऑडिट समीक्षा व Rule 11(g) अंतर लॉग',
    isCa: true,
  },
  {
    id: 'rwa',
    name: 'Vikram Sharma',
    initials: 'VS',
    roleEn: 'Housing Society RWA Secretary (B-Block)',
    roleHi: 'हाउसिंग सोसायटी RWA सचिव (B-ब्लॉक)',
    location: 'Arera Colony, Bhopal',
    image: rwaPortrait,
    tagEn: 'Housing Society & RWA',
    tagHi: 'हाउसिंग सोसायटी (RWA)',
    quoteEn:
      'Generating monthly maintenance bills for every flat, tracking sinking funds, and sending UPI payment receipts used to take a whole Sunday. Now residents see exact dues and committee accounts stay transparent.',
    quoteHi:
      'हर फ्लैट का मासिक मेंटेनेंस बिल बनाना, सिंकिंग फंड जोड़ना और रसीद भेजना अब एक क्लिक का काम है। सभी सदस्यों को साफ़ हिसाब मिलता है।',
    outcomeEn: 'Monthly flat billing & receipt distribution in minutes',
    outcomeHi: 'मिनटों में फ्लैट बिलिंग व रसीद वितरण',
  },
];

const PortraitAvatar: React.FC<{ src: string; alt: string; initials: string; isSiteDark: boolean }> = ({
  src,
  alt,
  initials,
  isSiteDark,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`w-14 h-14 rounded-2xl border flex items-center justify-center text-base font-extrabold shrink-0 ${
          isSiteDark
            ? 'bg-indigo-950 border-indigo-800 text-indigo-200'
            : 'bg-indigo-50 border-indigo-200 text-indigo-700'
        }`}
        aria-label={alt}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-14 h-14 rounded-2xl object-cover object-top border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
    />
  );
};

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
            {isHindi ? 'वास्तविक कार्यप्रणाली कहानियाँ' : 'Practical Indian Workflows'}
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
          {STORIES.map((story) => (
            <article
              key={story.id}
              className={`rounded-2xl border p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all hover:shadow-md ${
                isSiteDark
                  ? 'bg-slate-900 border-slate-800 hover:border-slate-700'
                  : 'bg-slate-50/60 border-slate-200/80 hover:border-indigo-200'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <PortraitAvatar
                      src={story.image}
                      alt={`${story.name}, ${story.roleEn}`}
                      initials={story.initials}
                      isSiteDark={isSiteDark}
                    />
                    <div className="min-w-0">
                      <h3 className={`text-sm sm:text-base font-extrabold truncate ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                        {story.name}
                      </h3>
                      <p className={`text-xs font-medium ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {isHindi ? story.roleHi : story.roleEn}
                      </p>
                      <p className={`text-[11px] font-medium mt-0.5 ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {story.location}
                      </p>
                    </div>
                  </div>
                  <Quote className={`w-5 h-5 shrink-0 ${isSiteDark ? 'text-indigo-400/60' : 'text-indigo-300'}`} />
                </div>

                <p className={`text-sm leading-relaxed ${isSiteDark ? 'text-slate-200' : 'text-slate-700'}`}>
                  “{isHindi ? story.quoteHi : story.quoteEn}”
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
                    {isHindi ? story.outcomeHi : story.outcomeEn}
                  </span>
                </div>

                {story.isCa && (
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
          ))}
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
