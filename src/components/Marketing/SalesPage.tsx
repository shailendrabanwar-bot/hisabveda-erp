import {
  APP_VERSION,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_LATEST_PAGE_URL,
  WINDOWS_SETUP_ZIP_DOWNLOAD_URL,
  WINDOWS_SETUP_ZIP_NAME,
  WINDOWS_ZIP_INSTALL_STEPS,
} from '../../utils/version';
import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  ShieldCheck,
  Zap,
  ArrowRight,
  PhoneCall,
  Building2,
  Receipt,
  BarChart3,
  Users,
  Landmark,
  HelpCircle,
  MessageSquare,
  Check,
  Send,
  Laptop,
  X,
  Copy,
  ShoppingCart,
  Play,
  Pause,
  Video,
  Lock,
  ScanLine,
  Cloud,
  HardDrive,
  AlertTriangle,
  Scale,
  Layers,
  FileSpreadsheet,
  Smartphone,
  QrCode,
  Keyboard,
  Palette,
  CalendarClock,
  UploadCloud,
  Search,
  PiggyBank,
  Download,
  Monitor,
  Cpu,
  Globe,
  Eye,
  FileArchive,
  FileCode2,
  Coins,
  Sparkles,
  GraduationCap,
  Menu,
  ChevronUp,
  Home,
  Factory,
  History,
  RotateCcw,
  BadgeCheck,
  Sun,
  Moon,
  Briefcase,
  ChevronDown,
  FileCheck2,
  FileText,
  HardHat,
  Package,
  Truck,
  ArrowLeft,
  ChevronRight,
  Wallet,
  Calculator,
  ExternalLink,
  MoreVertical,
  PlusCircle
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { SnaLogo } from '../SnaLogo';
import { PWAInstallButton } from '../Common/PWAInstallButton';
import { usePWAInstall, type BeforeInstallPromptEvent } from '../../hooks/usePWAInstall';
import { initialSampleData } from '../../data/sampleData';
import { formatCurrency } from '../../utils/storage';
import {
  DEFAULT_WINDOWS_INSTALLER_URL,
  loadAppConfig,
  resolveWindowsInstallerUrl,
} from '../../utils/appConfig';
import {
  CheckoutPaymentConfig,
  fetchPublicPaymentConfig,
  loadCachedPaymentConfig,
  OFFICIAL_RECEIPT_ISSUER,
} from '../../utils/customerPortal';
import {
  hasCapturedWebsiteLead,
  logRepeatWebsiteDownloadIfOnline,
  submitWebsiteDownloadLead,
  validateWebsiteDownloadLead,
  WEBSITE_LEAD_BUSINESS_TYPES,
} from '../../utils/mobileVerification';
import { LiveErpCarousel } from './LiveErpCarousel';
import { IndianUserStories } from './IndianUserStories';
import { SavingsCalculator } from './SavingsCalculator';
import {
  FreeToolId,
  FreeToolsAndFormatsHub,
  ReadyFormatId,
} from './FreeToolsAndFormatsHub';

interface SalesPageProps {
  isHindi: boolean;
  onLaunchDemo: () => void;
  onOpenCustomerPortal?: () => void;
  isSignedInPortal?: boolean;
  showBackToErp?: boolean;
  onBackToErp?: () => void;
  onOpenInstallerSettings?: () => void;
  onToggleLanguage?: () => void;
  onOpenCaAuditorMode?: () => void;
}

type PlanKey = 'SOLO' | 'BUSINESS' | 'ENTERPRISE' | 'CUSTOM';
type BusinessFinderId = 'RETAIL' | 'MANUFACTURING' | 'DISTRIBUTOR' | 'MEDICAL_SERVICES' | 'SOCIETY_CA';
type VideoTab = 'BILLING' | 'AI_SCAN' | 'INVENTORY' | 'BANK' | 'GSTR' | 'PAYROLL';
type LegalDocType = 'TERMS' | 'PRIVACY' | 'REFUND' | 'DISCLAIMER' | 'CONTACT' | 'ABOUT' | null;
type PageSection = 'HOME' | 'FEATURES' | 'INDUSTRIES' | 'MODULES' | 'DOWNLOAD' | 'TOOLS' | 'PRICING' | 'CONTACT';
type HeaderDropdownKey = 'FEATURES' | 'INDUSTRIES' | 'MODULES' | null;

const LEGAL_PATH_MAP: Record<string, Exclude<LegalDocType, null>> = {
  '/terms': 'TERMS',
  '/terms-and-conditions': 'TERMS',
  '/privacy': 'PRIVACY',
  '/privacy-policy': 'PRIVACY',
  '/refund': 'REFUND',
  '/refund-policy': 'REFUND',
  '/cancellation-refund': 'REFUND',
  '/disclaimer': 'DISCLAIMER',
  '/contact': 'CONTACT',
  '/contact-us': 'CONTACT',
  '/about': 'ABOUT',
  '/about-us': 'ABOUT',
};

const LEGAL_DOC_PATHS: Record<Exclude<LegalDocType, null>, string> = {
  TERMS: '/terms',
  PRIVACY: '/privacy-policy',
  REFUND: '/refund-policy',
  DISCLAIMER: '/disclaimer',
  CONTACT: '/contact',
  ABOUT: '/about',
};

function resolveNormalizedLocationPath(): string {
  if (typeof window === 'undefined') return '/';
  const rawHash = window.location.hash || '';
  if (rawHash.startsWith('#/')) {
    return rawHash.slice(1).split('?')[0].replace(/\/+$/, '').toLowerCase() || '/';
  }
  if (window.location.protocol === 'file:') {
    return '/';
  }
  return window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
}

function resolveLegalDocFromLocation(): LegalDocType {
  if (typeof window === 'undefined') return null;
  const normalizedPath = resolveNormalizedLocationPath();
  return LEGAL_PATH_MAP[normalizedPath] || null;
}

export const SalesPage: React.FC<SalesPageProps> = ({
  isHindi,
  onLaunchDemo,
  onOpenCustomerPortal,
  isSignedInPortal = false,
  showBackToErp = false,
  onBackToErp,
  onOpenInstallerSettings,
  onToggleLanguage,
  onOpenCaAuditorMode,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<PlanKey>('BUSINESS');
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [inquirySuccess, setInquirySuccess] = useState(false);
  const [upiCopied, setUpiCopied] = useState(false);
  const [orderRefCode, setOrderRefCode] = useState('');
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocType>(() => resolveLegalDocFromLocation());
  const [activePageSection, setActivePageSection] = useState<PageSection>(() =>
    resolveNormalizedLocationPath() === '/pricing' ? 'PRICING' : 'HOME'
  );
  const [openHeaderDropdown, setOpenHeaderDropdown] = useState<HeaderDropdownKey>(null);
  const [mobileOpenMenuGroup, setMobileOpenMenuGroup] = useState<HeaderDropdownKey | 'TOOLS'>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [heroPreviewTab, setHeroPreviewTab] = useState<'GSTIN' | 'OCR' | 'INVOICE'>('GSTIN');
  const [activeAccordionIdx, setActiveAccordionIdx] = useState<number>(0);
  const [openHomeFaqIdx, setOpenHomeFaqIdx] = useState<number>(0);
  const [quickHelpOpen, setQuickHelpOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const megaMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const megaMenuPanelRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const [siteTheme, setSiteTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('hv_website_theme_v1') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const toggleSiteTheme = () => {
    setSiteTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem('hv_website_theme_v1', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const isSiteDark = siteTheme === 'dark';

  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 350);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const openLegalDoc = (docType: LegalDocType) => {
    setOpenHeaderDropdown(null);
    setMobileMenuOpen(false);
    setActiveLegalDoc(docType);
    if (typeof window === 'undefined') return;
    const targetUrl = docType ? LEGAL_DOC_PATHS[docType] : '/';
    if (window.location.protocol === 'file:' || window.location.protocol === 'app:') {
      window.location.hash = `#${targetUrl}`;
      return;
    }
    if (window.history?.pushState && window.location.pathname !== targetUrl) {
      window.history.pushState({ legalDoc: docType }, '', targetUrl);
    }
  };

  useEffect(() => {
    const normalizedPath = resolveNormalizedLocationPath();
    if (normalizedPath === '/pricing') {
      setActivePageSection('PRICING');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    const onPopState = () => {
      setOpenHeaderDropdown(null);
      setMobileMenuOpen(false);
      setActiveLegalDoc(resolveLegalDocFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  useEffect(() => {
    if (!openHeaderDropdown) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const clickedHeader = headerRef.current?.contains(target) ?? false;
      const clickedMegaBackdrop =
        Boolean(megaMenuContainerRef.current?.contains(target)) &&
        !(megaMenuPanelRef.current?.contains(target) ?? false);
      if (!clickedHeader || clickedMegaBackdrop) {
        setOpenHeaderDropdown(null);
      }
    };
    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenHeaderDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    document.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, [openHeaderDropdown]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const clickedHeader = headerRef.current?.contains(target) ?? false;
      const clickedDrawer = mobileMenuRef.current?.contains(target) ?? false;
      if (!clickedHeader && !clickedDrawer) {
        setMobileMenuOpen(false);
      }
    };
    const handleEscapeKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    document.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    setOpenHeaderDropdown(null);
    setMobileMenuOpen(false);
  }, [activePageSection, activeLegalDoc]);

  // Configurable Windows Desktop (.exe) installer state
  const [appConfig, setAppConfig] = useState(() => loadAppConfig());
  const [paymentConfig, setPaymentConfig] = useState<CheckoutPaymentConfig>(() =>
    loadCachedPaymentConfig()
  );
  const [downloadSuccessNotice, setDownloadSuccessNotice] = useState<string | null>(null);
  const [latestReleaseVersion, setLatestReleaseVersion] = useState<string>(APP_VERSION);
  const [latestExeUrl, setLatestExeUrl] = useState<string>('');
  const [latestAssetName, setLatestAssetName] = useState<string>(WINDOWS_SETUP_ZIP_NAME);

  useEffect(() => {
    let active = true;
    void fetchPublicPaymentConfig().then((cfg) => {
      if (active) setPaymentConfig(cfg);
    });
    const onPaymentUpdated = (e: Event) => {
      const detail = (e as CustomEvent<CheckoutPaymentConfig>).detail;
      if (detail) setPaymentConfig(detail);
    };
    window.addEventListener('hv_payment_config_updated', onPaymentUpdated);
    return () => {
      active = false;
      window.removeEventListener('hv_payment_config_updated', onPaymentUpdated);
    };
  }, []);

  useEffect(() => {
    fetch(GITHUB_RELEASES_API_URL, {
      headers: { Accept: 'application/vnd.github.v3+json' }
    })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (data && data.tag_name) {
          const cleanTag = String(data.tag_name).replace(/^v/i, '').trim();
          if (cleanTag) setLatestReleaseVersion(cleanTag);
          if (Array.isArray(data.assets)) {
            const setupAsset =
              data.assets.find((a: any) =>
                a && typeof a.name === 'string' &&
                !a.name.toLowerCase().includes('portable') &&
                a.name.toLowerCase().includes('setup') &&
                a.name.toLowerCase().endsWith('.zip') &&
                a.browser_download_url
              ) ||
              data.assets.find((a: any) =>
                a && typeof a.name === 'string' &&
                !a.name.toLowerCase().includes('portable') &&
                a.name.toLowerCase().endsWith('.zip') &&
                a.browser_download_url
              ) ||
              data.assets.find((a: any) =>
                a && typeof a.name === 'string' &&
                !a.name.toLowerCase().includes('portable') &&
                a.name.toLowerCase().includes('setup') &&
                a.name.toLowerCase().endsWith('.exe') &&
                a.browser_download_url
              ) ||
              data.assets.find((a: any) =>
                a && typeof a.name === 'string' &&
                !a.name.toLowerCase().includes('portable') &&
                a.name.toLowerCase().endsWith('.exe') &&
                a.browser_download_url
              );
            if (setupAsset && setupAsset.browser_download_url) {
              setLatestExeUrl(setupAsset.browser_download_url);
              setLatestAssetName(setupAsset.name || WINDOWS_SETUP_ZIP_NAME);
            }
          }
        }
      })
      .catch(() => {
        // Fallback to default setup archive if offline
      });
  }, []);

  const whatsappHelpUrl =
    'https://wa.me/918109955303?text=Hello%20HisabVeda%20Team%2C%20I%20would%20like%20help%20with%20HisabVeda%20ERP.';

  useEffect(() => {
    const onConfigUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      setAppConfig(detail || loadAppConfig());
      setDownloadSuccessNotice(null);
    };
    window.addEventListener('sna_config_updated', onConfigUpdated);
    return () => window.removeEventListener('sna_config_updated', onConfigUpdated);
  }, []);

  const envInstallerUrl =
    typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_WINDOWS_INSTALLER_URL
      ? String((import.meta as any).env.VITE_WINDOWS_INSTALLER_URL).trim()
      : '';
  const resolvedExeUrl = resolveWindowsInstallerUrl(appConfig.windowsExeDownloadUrl || envInstallerUrl);
  const hasDirectExe = Boolean(
    latestExeUrl ||
      (resolvedExeUrl && /\.(zip|exe)(\?|$)/i.test(resolvedExeUrl)) ||
      WINDOWS_SETUP_ZIP_DOWNLOAD_URL
  );
  const windowsExeVersion = latestReleaseVersion || APP_VERSION;
  const directInstallerDownloadUrl =
    latestExeUrl || resolvedExeUrl || WINDOWS_SETUP_ZIP_DOWNLOAD_URL || GITHUB_RELEASES_LATEST_PAGE_URL;

  // Form states for sales inquiry / checkout
  const [buyerName, setBuyerName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [buyerGstin, setBuyerGstin] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'RAZORPAY' | 'BANK' | 'CONTACT'>('UPI');
  const [upiRef, setUpiRef] = useState('');
  const [formError, setFormError] = useState('');

  // Mandatory Lead Capture Modal States ("Download HisabVeda Free Trial")
  const [showDownloadRegModal, setShowDownloadRegModal] = useState(false);
  const [dlFullOrBusinessName, setDlFullOrBusinessName] = useState('');
  const [dlMobile, setDlMobile] = useState('');
  const [dlEmail, setDlEmail] = useState('');
  const [dlBusinessType, setDlBusinessType] = useState('');
  const [dlCity, setDlCity] = useState('');
  const [dlError, setDlError] = useState('');
  const [dlSubmitting, setDlSubmitting] = useState(false);
  const [dlSubmittedThankYou, setDlSubmittedThankYou] = useState(false);

  // Native Browser PWA Install Capture (avoids unsigned .exe Windows SmartScreen block)
  const pwaInstall = usePWAInstall();
  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [deferredPromptEvent, setDeferredPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [isAppAlreadyInstalled, setIsAppAlreadyInstalled] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return false;
      return (
        Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true
      );
    } catch {
      return false;
    }
  });
  const [showVisualInstallModal, setShowVisualInstallModal] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEv = e as BeforeInstallPromptEvent;
      deferredPromptRef.current = promptEv;
      setDeferredPromptEvent(promptEv);
    };
    const handleAppInstalled = () => {
      deferredPromptRef.current = null;
      setDeferredPromptEvent(null);
      setIsAppAlreadyInstalled(true);
      setShowVisualInstallModal(false);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const isStandaloneOrInstalled = isAppAlreadyInstalled || pwaInstall.isInstalled;

  const isInsidePreviewIframe = (() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  })();

  const openWebAppUrl = (() => {
    try {
      if (typeof window === 'undefined') return '/?mode=app';
      const u = new URL(window.location.href);
      u.searchParams.set('mode', 'app');
      return u.toString();
    } catch {
      return '/?mode=app';
    }
  })();

  const openErpWorkspaceDirectly = () => {
    setShowVisualInstallModal(false);
    setShowDownloadRegModal(false);
    if (onBackToErp) {
      onBackToErp();
      return;
    }
    try {
      if (window.history?.pushState) {
        window.history.pushState({ mode: 'app' }, '', '/?mode=app');
      }
    } catch {
      // ignore history errors
    }
    if (onLaunchDemo) {
      onLaunchDemo();
      return;
    }
    try {
      window.location.assign('/?mode=app');
    } catch {
      // ignore navigation errors
    }
  };

  const executeExeDownload = () => {
    setDownloadSuccessNotice(
      isHindi
        ? 'HisabVeda ERP सीधे खुल रहा है (/?mode=app) — 1-क्लिक इंस्टॉल के लिए ब्राउज़र के Install (⊕) आइकन पर क्लिक करें।'
        : 'Opening HisabVeda ERP workspace (/?mode=app) — click Install (⊕) in your browser address bar to pin the app in 1 click.'
    );
    openErpWorkspaceDirectly();
  };

  const handleTriggerDownloadClick = async (e?: React.MouseEvent) => {
    if (e) e.preventDefault();

    // 1. Trigger native browser 1-click "Install HisabVeda ERP?" dialog directly (zero .exe links)
    const directPrompt = deferredPromptRef.current || deferredPromptEvent;
    if (directPrompt) {
      try {
        await directPrompt.prompt();
        const choice = await directPrompt.userChoice;
        deferredPromptRef.current = null;
        setDeferredPromptEvent(null);
        if (choice?.outcome === 'accepted') {
          setIsAppAlreadyInstalled(true);
          setDownloadSuccessNotice(
            isHindi
              ? 'बधाई हो! HisabVeda ERP आपके डिवाइस पर 1-क्लिक में इंस्टॉल हो रहा है — अब आप इसे सीधे डेस्कटॉप/होम स्क्रीन से खोल सकते हैं।'
              : 'Success! HisabVeda ERP is installing in 1 click — launch it anytime from your Desktop or Home Screen icon.'
          );
          return;
        }
        setShowVisualInstallModal(true);
        return;
      } catch {
        deferredPromptRef.current = null;
        setDeferredPromptEvent(null);
      }
    }

    // 2. Also check early globally-captured prompt from usePWAInstall
    if (pwaInstall.isInstallable) {
      const accepted = await pwaInstall.install();
      if (accepted) {
        setIsAppAlreadyInstalled(true);
        setDownloadSuccessNotice(
          isHindi
            ? 'बधाई हो! HisabVeda ERP आपके डिवाइस पर 1-क्लिक में इंस्टॉल हो रहा है।'
            : 'Success! HisabVeda ERP is being installed directly on your device.'
        );
        return;
      }
    }

    // 3. If already installed as standalone app, open the ERP workspace directly (/?mode=app)
    if (isStandaloneOrInstalled) {
      setDownloadSuccessNotice(
        isHindi
          ? 'HisabVeda ERP पहले से इंस्टॉल है — सीधे ERP वर्कस्पेस (/?mode=app) खुल रहा है।'
          : 'HisabVeda ERP is already installed — opening ERP workspace (/?mode=app) directly.'
      );
      openErpWorkspaceDirectly();
      return;
    }

    // 4. Browser prompt unavailable (already installed in browser or Safari/iframe): show 1-step instruction + direct ERP launch
    setDownloadSuccessNotice(
      isHindi
        ? '1-स्टेप इंस्टॉल: ब्राउज़र एड्रेस बार में Install (⊕) या मेनू (⋮ → Install App) दबाएँ, या सीधे नीचे से ERP खोलें (/?mode=app)।'
        : '1-Step Install: Click Install (⊕) in your browser address bar (or ⋮ → Install App), or launch the ERP workspace (/?mode=app) directly below.'
    );
    setShowVisualInstallModal(true);
  };

  const handleCloseDownloadModal = () => {
    if (dlSubmitting) return;
    setShowDownloadRegModal(false);
    setDlError('');
    setDlSubmittedThankYou(false);
  };

  const handleDownloadRegSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dlSubmitting) return;
    setDlError('');

    const validation = validateWebsiteDownloadLead(
      {
        fullOrBusinessName: dlFullOrBusinessName,
        mobile: dlMobile,
        email: dlEmail,
        businessType: dlBusinessType,
        city: dlCity,
      },
      isHindi
    );
    if (!validation.valid) {
      setDlError(
        validation.error ||
          (isHindi ? 'कृपया सभी आवश्यक फ़ील्ड सही भरें।' : 'Please fill in all required fields accurately.')
      );
      return;
    }

    setDlSubmitting(true);
    try {
      const result = await submitWebsiteDownloadLead({
        fullOrBusinessName: dlFullOrBusinessName,
        mobile: dlMobile,
        email: dlEmail,
        businessType: dlBusinessType,
        city: dlCity,
      });
      if (!result.success) {
        setDlError(
          result.error ||
            (isHindi ? 'लीड विवरण सहेजने में समस्या आई।' : 'Unable to save details. Please try again.')
        );
        return;
      }

      setDlSubmittedThankYou(true);
      executeExeDownload();
    } finally {
      setDlSubmitting(false);
    }
  };

  // Interactive Walkthrough Player States
  const [activeVideoTab, setActiveVideoTab] = useState<VideoTab>('BILLING');
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);
  const [videoStep, setVideoStep] = useState(0);
  const [videoSpeed, setVideoSpeed] = useState<1 | 1.5 | 2>(1);
  const [customVideoEmbedUrl, setCustomVideoEmbedUrl] = useState('');
  const [embedInputUrl, setEmbedInputUrl] = useState('');
  const [showEmbedVideoModal, setShowEmbedVideoModal] = useState(false);
  const [walkthroughActionRow, setWalkthroughActionRow] = useState<string | null>(null);
  const [selectedBusinessFinder, setSelectedBusinessFinder] = useState<BusinessFinderId>('RETAIL');
  const [activeFreeTool, setActiveFreeTool] = useState<FreeToolId | null>(null);
  const [activeReadyFormat, setActiveReadyFormat] = useState<ReadyFormatId | null>(null);

  const navigateToPageSection = (
    section: PageSection,
    options?: {
      industryTab?: typeof activeIndustryTab;
      moduleGroup?: number;
      freeTool?: FreeToolId | null;
      scrollTargetId?: string;
    }
  ) => {
    if (options?.industryTab) setActiveIndustryTab(options.industryTab);
    if (typeof options?.moduleGroup === 'number') setActiveModuleGroup(options.moduleGroup);
    if (options?.freeTool !== undefined) setActiveFreeTool(options.freeTool);
    setOpenHeaderDropdown(null);
    setMobileMenuOpen(false);
    setActivePageSection(section);

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (options?.scrollTargetId) {
        setTimeout(() => {
          const el = document.getElementById(options.scrollTargetId!);
          if (el) {
            const headerH = document.querySelector('header')?.offsetHeight || 80;
            const topPos = el.getBoundingClientRect().top + window.scrollY - headerH - 16;
            window.scrollTo({ top: Math.max(0, topPos), behavior: 'smooth' });
          }
        }, 120);
      }
    }
  };

  const scrollToMarketingSection = (sectionId: string) => {
    if (sectionId === 'features') {
      navigateToPageSection('FEATURES');
    } else if (sectionId === 'video-demo') {
      navigateToPageSection('FEATURES', { scrollTargetId: 'video-demo' });
    } else if (sectionId === 'advantages') {
      navigateToPageSection('FEATURES', { scrollTargetId: 'advantages' });
    } else if (sectionId === 'faq') {
      navigateToPageSection('FEATURES', { scrollTargetId: 'faq' });
    } else if (sectionId === 'modules') {
      navigateToPageSection('MODULES');
    } else if (sectionId === 'mobile') {
      navigateToPageSection('MODULES', { moduleGroup: 4, scrollTargetId: 'mobile' });
    } else if (sectionId === 'industries') {
      navigateToPageSection('INDUSTRIES');
    } else if (sectionId === 'download') {
      navigateToPageSection('DOWNLOAD');
    } else if (sectionId === 'free-tools') {
      navigateToPageSection('TOOLS');
    } else if (sectionId === 'ready-formats') {
      navigateToPageSection('TOOLS', { scrollTargetId: 'ready-formats' });
    } else if (sectionId === 'savings-calculator') {
      navigateToPageSection('TOOLS', { scrollTargetId: 'savings-calculator' });
    } else if (sectionId === 'pricing') {
      navigateToPageSection('PRICING');
    } else if (sectionId === 'contact') {
      navigateToPageSection('CONTACT');
    } else {
      navigateToPageSection('HOME');
    }
  };

  // Modules directory tab
  const [activeModuleGroup, setActiveModuleGroup] = useState<number>(0);
  const [activeIndustryTab, setActiveIndustryTab] = useState<
    | 'MEDICAL'
    | 'MOBILE'
    | 'GARMENTS'
    | 'HOTEL'
    | 'JEWELLERY'
    | 'SCHOOL'
    | 'MANUFACTURING'
    | 'GENERAL'
    | 'SOCIETY'
    | 'CA_TAX'
    | 'CONSTRUCTION'
    | 'SERVICES'
    | 'TRANSPORT'
  >('MEDICAL');

  const industryShowcaseTabs = [
    {
      id: 'MEDICAL' as const,
      title: isHindi ? 'मेडिकल & फार्मेसी' : 'Medical & Pharmacy',
      subtitle: isHindi ? 'बैच, एक्सपायरी, साल्ट & ड्रग लाइसेंस' : 'Batch, Expiry, Salt & Drug License',
      icon: Layers,
      items: [
        isHindi ? 'ड्रग लाइसेंस (DL 20B / 21B), डॉक्टर/मरीज विवरण व फार्मासिस्ट प्रोफाइल' : 'Drug License (DL 20B/21B), Doctor/Patient Fields & Pharmacist Profile',
        isHindi ? 'साल्ट / जेनेरिक कम्पोजीशन (Paracetamol 650mg) द्वारा त्वरित सब्स्टिट्यूट सर्च' : 'Salt / Generic Composition Search & Quick Substitute Finder',
        isHindi ? 'स्ट्रिप-टू-लूज टैबलेट कन्वर्जन (1 Strip = 10 Tabs) सटीक POS स्टॉक कटौती' : 'Strip-to-Tablet Secondary Unit Conversion & Loose POS Deduction',
        isHindi ? 'Schedule H/H1 टैग व 30/60/90 दिनों की FEFO नियर-एक्सपायरी अलर्ट सूची' : 'Schedule H/H1 Tags & 30/60/90-Day FEFO Near-Expiry Alerts',
      ],
    },
    {
      id: 'MOBILE' as const,
      title: isHindi ? 'मोबाइल & इलेक्ट्रॉनिक्स' : 'Mobile & Electronics',
      subtitle: isHindi ? 'IMEI / सीरियल नंबर & वारंटी ट्रैकिंग' : 'IMEI / Serial Number & Warranty Management',
      icon: Smartphone,
      items: [
        isHindi ? 'परचेज बिल और ओपनिंग स्टॉक में बल्क IMEI-1 / IMEI-2 स्कैन व एंट्री' : 'Bulk IMEI-1 / IMEI-2 Serial Entry on Purchase & Opening Stock',
        isHindi ? 'ब्रांड, मॉडल वेरिएंट (8GB/128GB) और वारंटी अवधि (महीने) ट्रैकिंग' : 'Brand, Model Variant & Warranty Duration Tracking in Item Master',
        isHindi ? 'बिक्री और POS पर केवल In-Stock IMEI की चयन सूची व ऑटो "Sold" स्टेटस' : 'In-Stock IMEI Selection on Invoices with Automatic "Sold" Tracking',
        isHindi ? 'इनवॉइस व थर्मल रसीद पर आइटम के नीचे IMEI और वारंटी का क्लीन प्रिंट' : 'Clean Printed IMEI & Warranty Details Directly on Tax Invoices',
      ],
    },
    {
      id: 'GARMENTS' as const,
      title: isHindi ? 'गारमेंट्स & फुटवियर' : 'Garments & Footwear',
      subtitle: isHindi ? 'साइज, कलर & बारकोड हैंग-टैग मैट्रिक्स' : 'Size, Color & Style Variant Matrix',
      icon: QrCode,
      items: [
        isHindi ? 'साइज (XS–XXL, शू साइज 6–11) और कलर वेरिएंट क्विक-सिलेक्ट मैट्रिक्स' : 'Size & Color Variant Matrix (Apparel XS–XXL, Footwear 6–11)',
        isHindi ? 'ब्रांड, आर्टिकल / स्टाइल नंबर और फैब्रिक / मटेरियल विवरण' : 'Brand, Article / Style Number & Fabric / Material Master Fields',
        isHindi ? 'प्रत्येक साइज-कलर वेरिएंट के लिए अलग बारकोड हैंग-टैग स्टिकर प्रिंटिंग' : 'Individual Variant Barcode Hang-Tag Sticker Printing',
        isHindi ? 'साइज-कलर स्टॉक सारांश और इनवॉइस पर साइज, कलर व MRP मुद्रण' : 'Size & Color Stock Matrix with MRP on Invoices & POS Receipts',
      ],
    },
    {
      id: 'HOTEL' as const,
      title: isHindi ? 'होटल रूम & रेस्टोरेंट KOT' : 'Hotel Rooms & Restaurant KOT',
      subtitle: isHindi ? 'टेबल KOT POS & रूम बुकिंग मैनेजमेंट' : 'Table KOT POS & Room Check-In/Check-Out',
      icon: Users,
      items: [
        isHindi ? 'रेस्टोरेंट/कैफे टेबल POS और किचन KOT टिकट प्रिंटिंग (FSSAI सपोर्ट)' : 'Restaurant Table POS & Instant Kitchen KOT Ticket Printing',
        isHindi ? 'इंटरेक्टिव रूम स्टेटस कार्ड (उपलब्ध, ऑक्यूपाइड, हाउसकीपिंग सफाई)' : 'Interactive Room Status Board (Available, Occupied, Cleaning)',
        isHindi ? 'एक-क्लिक गेस्ट चेक-इन (ID प्रूफ, एडवांस) व चेक-आउट GST बिलिंग' : 'One-Click Guest Check-In, ID Proof, Advance & Check-Out Billing',
        isHindi ? 'प्रति रात्रि टैरिफ की ऑटो गणना और रूम सर्विस/मेन्यू बिल का एकीकरण' : 'Nightly Tariff Calculation & Combined Room + Restaurant Folio Billing',
      ],
    },
    {
      id: 'JEWELLERY' as const,
      title: isHindi ? 'ज्वेलरी & गोल्ड/सिल्वर' : 'Jewellery & Gold/Silver',
      subtitle: isHindi ? 'हॉलमार्क HUID, शुद्धता & मेकिंग चार्ज' : 'Hallmark HUID, Metal Purity & Making Charges',
      icon: Coins,
      items: [
        isHindi ? 'मेटल प्रकार (Gold/Silver/Diamond) और शुद्धता (24K, 22K 916, 18K)' : 'Metal Type (Gold, Silver, Diamond) & Purity (24K, 22K 916, 18K)',
        isHindi ? 'ग्रॉस वेट, स्टोन/लेस वेट और ऑटो-कैलकुलेटेड नेट वेट (ग्राम में)' : 'Gross Weight, Stone/Less Weight & Auto-Calculated Net Weight (g)',
        isHindi ? '6-अंकीय HUID हॉलमार्क कोड टैग और आज का लाइव मेटल रेट प्रति ग्राम' : '6-Character HUID Hallmark Tags & Daily Metal Rate / Gram Billing',
        isHindi ? 'मेकिंग चार्ज (₹/ग्राम या %), पुराना सोना एक्सचेंज व 3% GST बिलिंग' : 'Making Charges, Old Gold Trade-In Deduction & 3% Jewellery GST',
      ],
    },
    {
      id: 'SCHOOL' as const,
      title: isHindi ? 'स्कूल, कॉलेज & कोचिंग' : 'School, College & Coaching',
      subtitle: isHindi ? 'फीस रसीद, किश्तें & बैच लेजर' : 'Fee Receipts, Installments & Class Ledger',
      icon: GraduationCap,
      items: [
        isHindi ? 'छात्र फीस रसीद, मासिक आवर्ती बिलिंग और किश्त (Installment) ट्रैकिंग' : 'Student Fee Receipts, Recurring Billing & Installment Tracking',
        isHindi ? 'बैच / कक्षा-वार फीस लेजर और बकाया शुल्क सारांश रिपोर्ट' : 'Batch / Class-Wise Fee Ledger & Pending Dues Summary',
        isHindi ? 'ऑटोमैटिक WhatsApp फीस रसीद व देय रिमाइंडर संदेश' : 'Automated WhatsApp Fee Receipts & Due Date Reminders',
        isHindi ? 'ट्रांसपोर्ट, हॉस्टल, परीक्षा शुल्क हेड और स्कॉलरशिप/छूट प्रबंधन' : 'Transport, Hostel & Exam Fee Heads with Scholarship/Discount Control',
      ],
    },
    {
      id: 'MANUFACTURING' as const,
      title: isHindi ? 'मैन्युफैक्चरिंग & प्रोडक्शन' : 'Manufacturing & Production',
      subtitle: isHindi ? 'BOM रेसिपी, रॉ-टू-फिनिश्ड कन्वर्जन & बैच कॉस्टिंग' : 'BOM Recipes, Raw-to-Finished Conversion & Costing',
      icon: Factory,
      items: [
        isHindi ? 'बिल ऑफ मटेरियल्स (BOM) रेसिपी और 1-क्लिक प्रोडक्शन एंट्री' : 'Bill of Materials (BOM) Recipes & 1-Click Stock Production Entry',
        isHindi ? 'ऑटोमैटिक रॉ मटेरियल कटौती, वेस्टेज एवं प्रति यूनिट प्रोडक्शन कॉस्टिंग' : 'Automatic Raw Material Deduction, Wastage & Unit Production Costing',
        isHindi ? 'मल्टी-गोदाम स्टॉक ट्रांसफर, बैच ट्रैकिंग व जॉब वर्क चालान' : 'Multi-Godown Stock Transfers, Batch Tracking & Job Work Challans',
        isHindi ? 'B2B होलसेल GST इनवॉइसिंग एवं डायरेक्ट E-Way Bill JSON एक्सपोर्ट' : 'B2B Wholesale GST Invoicing & Direct E-Way Bill JSON Export',
      ],
    },
    {
      id: 'GENERAL' as const,
      title: isHindi ? 'जनरल रिटेल & होलसेल' : 'General Retail & Wholesale',
      subtitle: isHindi ? 'तेज़ GST बिलिंग, बारकोड POS & एकाउंटिंग' : 'Fast GST Billing, Barcode POS & Accounting',
      icon: Zap,
      items: [
        isHindi ? 'A4, हाफ-पेज और थर्मल 80mm POS प्रिंटिंग एवं डायनामिक UPI QR कोड' : 'A4, Half-Page & Thermal 80mm POS Printing with Dynamic UPI QR',
        isHindi ? 'AI मल्टी-पेज परचेज बिल स्कैनर और AI बैंक स्टेटमेंट पार्सर (BRS)' : 'AI Multi-Page Purchase Bill Scanner & Auto Bank Statement BRS',
        isHindi ? 'होलसेल व MRP प्राइसिंग, पार्टी उधारी एजिंग एवं WhatsApp बिल शेयरिंग' : 'Wholesale & MRP Pricing, Party Aging Dues & WhatsApp Dispatch',
        isHindi ? 'GSTR-1, GSTR-2B ITC मिलान, GSTR-3B एवं E-Way Bill JSON एक्सपोर्ट' : 'GSTR-1, GSTR-2B ITC Matching, GSTR-3B & E-Way Bill JSON Export',
      ],
    },
    {
      id: 'SOCIETY' as const,
      title: isHindi ? 'हाउसिंग सोसायटी & अपार्टमेंट (RWA)' : 'Housing Society & Apartment (RWA)',
      subtitle: isHindi ? 'विंग/फ्लैट मेंटेनेंस, सिंकिंग फंड & रसीदें' : 'Wing/Flat Maintenance, Sinking Fund & Receipts',
      icon: Building2,
      items: [
        isHindi ? 'विंग/फ्लैट सदस्य डायरेक्टरी, क्षेत्रफल-वार दरें व पार्किंग शुल्क हेड्स' : 'Wing/Flat Member Directory, Sq.Ft Maintenance Rates & Parking Heads',
        isHindi ? '1-क्लिक मासिक बल्क मेंटेनेंस बिल जनरेशन एवं ऑटो लेट-फीस गणना' : '1-Click Monthly Bulk Maintenance Billing & Late-Fee Calculation',
        isHindi ? 'सिंकिंग फंड, रिपेयर फंड, वॉटर चार्ज एवं RWA GST टॉगल (₹7,500 नियम)' : 'Sinking Fund, Repair Fund & Optional RWA GST Threshold Toggle',
        isHindi ? 'UPI QR सहित मेंटेनेंस रसीद PDF, WhatsApp रिमाइंडर व फंड बही-खाता' : 'UPI QR Maintenance Receipts, WhatsApp Reminders & Society Ledger',
      ],
    },
    {
      id: 'CA_TAX' as const,
      title: isHindi ? 'चार्टर्ड अकाउंटेंट & टैक्स फर्म' : 'Chartered Accountants & Tax Firms',
      subtitle: isHindi ? 'CA ऑडिट सेंटर, MCA ट्रेल & मल्टी-कंपनी' : 'CA Audit Center, MCA Trail & Multi-Company',
      icon: ShieldCheck,
      items: [
        isHindi ? 'असीमित क्लाइंट कंपनियों का पृथक डेटा और 1-क्लिक स्विचिंग' : 'Isolated Multi-Company Client Workspaces with Instant Switching',
        isHindi ? 'MCA नियम 11(g) ऑडिट ट्रेल — हर बदलाव का Before vs After विज़ुअल डिफ़' : 'MCA Rule 11(g) Audit Trail with Before vs After Visual Diff Logs',
        isHindi ? 'रीड-ओनली CA ऑडिटर मोड, Tally XML इम्पोर्ट/एक्सपोर्ट एवं ट्रायल बैलेंस' : 'Read-Only CA Auditor Mode, Tally XML Migration & Trial Balance Drilldown',
        isHindi ? 'GSTR-1/2B/3B मिलान, TDS/TCS रजिस्टर एवं ऑडिट-रेडी ZIP पैकेज' : 'GSTR-1/2B/3B Reconciliation, TDS/TCS Register & Audit-Ready ZIP Export',
      ],
    },
    {
      id: 'CONSTRUCTION' as const,
      title: isHindi ? 'कंस्ट्रक्शन & कॉन्ट्रैक्टर्स' : 'Construction & Contractors',
      subtitle: isHindi ? 'साइट बजट, बिलिंग & लेबर/मटेरियल कॉस्ट' : 'Site Budgets, RA Bills & Vendor Payables',
      icon: HardHat,
      items: [
        isHindi ? 'साइट/प्रोजेक्ट कॉस्ट सेंटर बजटिंग एवं वास्तविक खर्च बनाम बजट तुलना' : 'Project / Site Cost-Center Budgeting vs Actual Expense Variance',
        isHindi ? 'मटेरियल परचेज बिल, ट्रांसपोर्टर/वाहन विवरण और E-Way Bill JSON' : 'Material Purchase Entries, Transporter/Vehicle Details & E-Way Bills',
        isHindi ? 'सब-कॉन्ट्रैक्टर भुगतान वाउचर्स व स्वतः TDS (194C) कटौती रजिस्टर' : 'Sub-Contractor Payment Vouchers with Auto TDS (Sec 194C) Register',
        isHindi ? 'साइट वर्कर हाज़िरी, एडवांस कटौती, पेरोल एवं मशीनरी किराया खाते' : 'Site Worker Attendance, Advances, Payroll & Equipment Hire Ledgers',
      ],
    },
    {
      id: 'SERVICES' as const,
      title: isHindi ? 'सर्विसेज & एजेंसियाँ' : 'Services & Agencies',
      subtitle: isHindi ? 'SAC सेवा बिलिंग, TDS & आवर्ती चालान' : 'SAC Service Billing, TDS & Recurring Invoices',
      icon: Briefcase,
      items: [
        isHindi ? 'बिना स्टॉक वाला क्लीन अकाउंट्स-ओनली मोड एवं SAC कोड GST बिलिंग' : 'Clean Accounts-Only Mode (No Stock Clutter) with SAC Service Billing',
        isHindi ? 'क्लाइंट रिटेनर के लिए आवर्ती इनवॉइस (मासिक/त्रैमासिक ऑटो शेड्यूल)' : 'Recurring Retainer Invoices with Monthly/Quarterly Scheduling',
        isHindi ? 'TDS (194J/194H) ट्रैकिंग, पार्टी स्टेटमेंट और भुगतान फॉलो-अप' : 'TDS (Sec 194J/194H) Tracking, Client Statements & Dues Follow-Up',
        isHindi ? 'स्टाफ पेरोल, प्रोजेक्ट एक्सपेंस रिम्बर्समेंट और P&L प्रॉफिटेबिलिटी रिपोर्ट' : 'Staff Payroll Slips, Expense Reimbursements & Profit & Loss Reports',
      ],
    },
    {
      id: 'TRANSPORT' as const,
      title: isHindi ? 'ट्रांसपोर्ट & लॉजिस्टिक्स' : 'Transport & Logistics',
      subtitle: isHindi ? 'बिल्टी/LR, ई-वे बिल & फ्लीट किराया लेजर' : 'Transporter LR, E-Way Bill & Fleet Expense Ledger',
      icon: Truck,
      items: [
        isHindi ? 'इनवॉइस में ट्रांसपोर्टर नाम, वाहन नंबर, LR/GR और दूरी (km) विवरण' : 'Transporter Name, Vehicle No., LR/GR & Distance Fields on Invoices',
        isHindi ? '₹50,000+ बिलों हेतु 1-क्लिक सरकारी E-Way Bill JSON जनरेशन' : 'One-Click Government Portal E-Way Bill JSON Export for Shipments',
        isHindi ? 'भाड़ा (Freight), हमाली/लोडिंग चार्ज एवं TDS (Sec 194C) ऑटो कटौती' : 'Freight, Loading/Unloading Charges & Auto TDS (Sec 194C) Tracking',
        isHindi ? 'पार्टी/ट्रिप अनुसार बकाया भाड़ा लेजर, डीजल/मेंटेनेंस खर्च व P&L' : 'Trip & Vehicle Expense Ledgers, Freight Receivables & Fleet P&L',
      ],
    },
  ];

  const getEmbedUrl = (rawUrl: string) => {
    if (!rawUrl) return '';
    try {
      if (rawUrl.includes('youtube.com/watch?v=')) {
        const id = rawUrl.split('v=')[1]?.split('&')[0];
        return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0`;
      }
      if (rawUrl.includes('youtu.be/')) {
        const id = rawUrl.split('youtu.be/')[1]?.split('?')[0];
        return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0`;
      }
      if (rawUrl.includes('youtube.com/shorts/')) {
        const id = rawUrl.split('shorts/')[1]?.split('?')[0];
        return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0`;
      }
      return rawUrl;
    } catch {
      return rawUrl;
    }
  };

  useEffect(() => {
    if (!isPlayingVideo || customVideoEmbedUrl) return;
    const interval = setInterval(() => {
      setVideoStep((prev) => (prev + 1) % 5);
    }, 2600 / videoSpeed);
    return () => clearInterval(interval);
  }, [isPlayingVideo, customVideoEmbedUrl, videoSpeed]);

  const businessFinderOptions: Array<{
    id: BusinessFinderId;
    labelEn: string;
    labelHi: string;
    icon: React.ComponentType<{ className?: string }>;
    recommendedPlan: PlanKey;
    editionEn: string;
    editionHi: string;
    discountBadgeEn: string;
    discountBadgeHi: string;
    priceNoteEn: string;
    priceNoteHi: string;
    summaryEn: string;
    summaryHi: string;
    highlightsEn: string[];
    highlightsHi: string[];
    industryTarget: typeof activeIndustryTab;
  }> = [
    {
      id: 'RETAIL',
      labelEn: 'Retail / Wholesale',
      labelHi: 'रिटेल / होलसेल',
      icon: ShoppingCart,
      recommendedPlan: 'SOLO',
      editionEn: 'Starter Solo Billing',
      editionHi: 'स्टार्टर सोलो बिलिंग',
      discountBadgeEn: 'Launch Offer · Save ₹1,500/Yr',
      discountBadgeHi: 'लॉन्च ऑफर · ₹1,500/वर्ष बचत',
      priceNoteEn: '₹999 /Year + GST',
      priceNoteHi: '₹999 /वर्ष + GST',
      summaryEn: 'Fast counter billing with A4/Thermal print, barcode POS, UPI QR receipts, and free 1-click Vyapar (.vyp) data migration.',
      summaryHi: 'तेज़ काउंटर बिलिंग, A4/थर्मल प्रिंट, बारकोड POS, UPI QR रसीद और फ्री 1-क्लिक Vyapar (.vyp) डेटा इम्पोर्ट।',
      highlightsEn: ['Thermal 80mm & A4 GST Billing', 'Barcode Stock & Low-Stock Alerts', 'Free Vyapar .vyp / Excel Import'],
      highlightsHi: ['थर्मल 80mm व A4 GST बिलिंग', 'बारकोड स्टॉक व लो-स्टॉक अलर्ट', 'फ्री Vyapar .vyp / Excel इम्पोर्ट'],
      industryTarget: 'GENERAL',
    },
    {
      id: 'MANUFACTURING',
      labelEn: 'Manufacturing',
      labelHi: 'मैन्युफैक्चरिंग',
      icon: Factory,
      recommendedPlan: 'ENTERPRISE',
      editionEn: 'Enterprise Multi-User',
      editionHi: 'एंटरप्राइज मल्टी-यूज़र',
      discountBadgeEn: 'Lifetime License · Save ₹4,000',
      discountBadgeHi: 'लाइफटाइम लाइसेंस · ₹4,000 बचत',
      priceNoteEn: '₹5,999 One-Time + GST',
      priceNoteHi: '₹5,999 वन-टाइम + GST',
      summaryEn: 'Complete BOM recipes, raw-to-finished stock production, multi-godown tracking, job work challans, and E-Way Bill JSON exports.',
      summaryHi: 'BOM रेसिपी, रॉ-टू-फिनिश्ड प्रोडक्शन, मल्टी-गोदाम, जॉब वर्क चालान और E-Way Bill JSON एक्सपोर्ट।',
      highlightsEn: ['BOM & Wastage Costing Engine', 'Multi-Godown & Batch Tracking', '1 PC + 4 Staff/Mobile Sync Views'],
      highlightsHi: ['BOM व वेस्टेज कॉस्टिंग', 'मल्टी-गोदाम व बैच ट्रैकिंग', '1 PC + 4 स्टाफ/मोबाइल सिंक'],
      industryTarget: 'MANUFACTURING',
    },
    {
      id: 'DISTRIBUTOR',
      labelEn: 'Distributor / Agency',
      labelHi: 'डिस्ट्रीब्यूटर / एजेंसी',
      icon: Truck,
      recommendedPlan: 'BUSINESS',
      editionEn: 'Business Pro',
      editionHi: 'बिजनेस प्रो',
      discountBadgeEn: 'Most Popular · Save ₹3,500',
      discountBadgeHi: 'सबसे लोकप्रिय · ₹3,500 बचत',
      priceNoteEn: '₹3,499 One-Time + GST',
      priceNoteHi: '₹3,499 वन-टाइम + GST',
      summaryEn: 'Built for B2B distributors & agencies with AI multi-page Tally PDF OCR, party aging dues, E-Way bills, and bank BRS reconciliation.',
      summaryHi: 'B2B डिस्ट्रीब्यूटर्स व एजेंसियों के लिए AI Tally PDF स्कैनर, उधारी एजिंग, E-Way बिल और ऑटो बैंक BRS।',
      highlightsEn: ['AI Multi-Page Tally PDF Scanner', 'E-Way Bill JSON & Transporter LR', 'Auto Bank Statement BRS Match'],
      highlightsHi: ['AI मल्टी-पेज Tally PDF स्कैनर', 'E-Way बिल JSON व ट्रांसपोर्ट LR', 'ऑटो बैंक स्टेटमेंट BRS मिलान'],
      industryTarget: 'TRANSPORT',
    },
    {
      id: 'MEDICAL_SERVICES',
      labelEn: 'Medical / Services',
      labelHi: 'मेडिकल / सर्विसेज',
      icon: Layers,
      recommendedPlan: 'BUSINESS',
      editionEn: 'Business Pro',
      editionHi: 'बिजनेस प्रो',
      discountBadgeEn: 'Most Popular · Save ₹3,500',
      discountBadgeHi: 'सबसे लोकप्रिय · ₹3,500 बचत',
      priceNoteEn: '₹3,499 One-Time + GST',
      priceNoteHi: '₹3,499 वन-टाइम + GST',
      summaryEn: 'Toggle Pharmacy mode (Batch/Expiry/Salt/DL 20B) or clean Accounts-Only SAC service billing with recurring retainer invoices & TDS.',
      summaryHi: 'फार्मेसी मोड (बैच/एक्सपायरी/साल्ट/DL 20B) या बिना स्टॉक SAC सेवा बिलिंग, आवर्ती इनवॉइस व TDS के साथ।',
      highlightsEn: ['FEFO Batch, Expiry & Salt Search', 'Recurring SAC Billing & TDS', 'WhatsApp PDF Bills & UPI QR'],
      highlightsHi: ['FEFO बैच, एक्सपायरी व साल्ट सर्च', 'आवर्ती SAC बिलिंग व TDS', 'WhatsApp PDF बिल व UPI QR'],
      industryTarget: 'MEDICAL',
    },
    {
      id: 'SOCIETY_CA',
      labelEn: 'Housing Society & CA',
      labelHi: 'हाउसिंग सोसायटी & CA',
      icon: Building2,
      recommendedPlan: 'CUSTOM',
      editionEn: 'CA / Society / Custom Edition',
      editionHi: 'CA / सोसायटी / कस्टम एडिशन',
      discountBadgeEn: 'Lifetime License · Save ₹6,000',
      discountBadgeHi: 'लाइफटाइम लाइसेंस · ₹6,000 बचत',
      priceNoteEn: '₹9,999 One-Time + GST',
      priceNoteHi: '₹9,999 वन-टाइम + GST',
      summaryEn: 'Unlimited isolated client workspaces, MCA Rule 11(g) Before/After Audit Trail, Tally XML import, and bulk RWA flat maintenance billing.',
      summaryHi: 'असीमित अलग-अलग क्लाइंट डेटा, MCA Rule 11(g) Before/After ऑडिट ट्रेल, Tally XML और बल्क RWA मेंटेनेंस बिलिंग।',
      highlightsEn: ['Unlimited Isolated Companies', 'MCA 11(g) Before/After Audit Diff', 'Bulk RWA Flat Bills & UPI QR'],
      highlightsHi: ['असीमित आइसोलेटेड कंपनियाँ', 'MCA 11(g) Before/After ऑडिट', 'बल्क RWA फ्लैट बिल व UPI QR'],
      industryTarget: 'SOCIETY',
    },
  ];

  const plans = {
    SOLO: {
      name: isHindi ? 'स्टार्टर सोलो बिलिंग' : 'Starter Solo Billing',
      lifetimePrice: 999,
      regularPrice: 2499,
      amcPrice: 999,
      isLifetime: false,
      tag: isHindi ? 'सोलो दुकान व छोटे व्यापार हेतु' : 'For Solo Shops & Billing Counters',
      popular: false,
      badge: isHindi ? 'लॉन्च ऑफर' : 'Launch Offer',
      freeBonus: isHindi ? 'फ्री Vyapar .vyp / Excel इम्पोर्ट शामिल' : 'Free Vyapar .vyp / Excel Import',
      subtext: isHindi
        ? '15-दिन का फ्री ट्रायल • 1 डेस्कटॉप PC + 1 मोबाइल व्यू • A4 और थर्मल बिलिंग, स्टॉक, GSTR-1 & 3B'
        : '15-Day Free Trial • 1 Desktop PC + 1 Mobile View • A4 & Thermal Billing, Stock, GSTR-1 & 3B',
      features: [
        isHindi ? '1 डेस्कटॉप PC + 1 मोबाइल व्यू (1 कंपनी)' : '1 Desktop PC + 1 Mobile View (1 Company)',
        isHindi ? 'A4, हाफ-पेज व थर्मल 80mm GST बिलिंग' : 'A4, Half-Page & Thermal 80mm Billing',
        isHindi ? 'स्टॉक इन्वेंटरी, बारकोड व UPI QR कोड' : 'Stock Inventory, Barcode & UPI QR',
        isHindi ? 'GSTR-1 & GSTR-3B समरी + JSON एक्सपोर्ट' : 'GSTR-1 & 3B Summary + JSON Export',
        isHindi ? 'WhatsApp बिल शेयरिंग व लोकल बैकअप' : 'WhatsApp PDF Share & Local Backup',
      ],
    },
    BUSINESS: {
      name: isHindi ? 'बिजनेस प्रो' : 'Business Pro',
      lifetimePrice: 3499,
      regularPrice: 6999,
      amcPrice: 499,
      isLifetime: true,
      tag: isHindi ? 'सबसे लोकप्रिय (MOST POPULAR)' : 'MOST POPULAR',
      popular: true,
      badge: isHindi ? 'लाइफटाइम लाइसेंस + 1 वर्ष क्लाउड फ्री' : 'LIFETIME LICENSE + 1 YR CLOUD FREE',
      freeBonus: isHindi ? 'लाइफटाइम लाइसेंस + 1 वर्ष क्लाउड सिंक फ्री' : 'Lifetime License + 1 Yr Cloud Sync Free',
      subtext: isHindi
        ? 'ऑफ़लाइन डेस्कटॉप लाइफटाइम फ्री चलता है; दूसरे वर्ष से वैकल्पिक ₹499/वर्ष क्लाउड सिंक व GST अपडेट'
        : 'Offline Desktop works Lifetime free; optional ₹499/yr Cloud Sync & GST updates from Year 2',
      features: [
        isHindi ? '1 डेस्कटॉप PC + 2 मोबाइल व्यू (2 कंपनियाँ)' : '1 Desktop PC + 2 Mobile Views (2 Companies)',
        isHindi ? 'AI मल्टी-पेज Tally PDF बिल OCR स्कैनर' : 'AI Multi-Page Tally PDF Bill Scanner',
        isHindi ? 'AI बैंक स्टेटमेंट पार्सर & ऑटो BRS' : 'AI Bank Statement Parser & Auto BRS',
        isHindi ? 'मेडिकल, मोबाइल, गारमेंट, होटल & ज्वेलरी' : 'All Retail Presets (Med, Mob, Garment, Jew)',
        isHindi ? 'E-Way Bill JSON, TDS & WhatsApp रिमाइंडर' : 'E-Way Bill JSON, TDS & Due Reminders',
      ],
    },
    ENTERPRISE: {
      name: isHindi ? 'एंटरप्राइज मल्टी-यूज़र' : 'Enterprise Multi-User',
      lifetimePrice: 5999,
      regularPrice: 9999,
      amcPrice: 799,
      isLifetime: true,
      tag: isHindi ? 'मल्टी-यूज़र (MULTI-USER)' : 'MULTI-USER',
      popular: false,
      badge: isHindi ? 'लाइफटाइम लाइसेंस + 1 वर्ष क्लाउड फ्री' : 'LIFETIME LICENSE + 1 YR CLOUD FREE',
      freeBonus: isHindi ? 'BOM मैन्युफैक्चरिंग + पेरोल शामिल' : 'Includes BOM, Multi-Godown & Payroll',
      subtext: isHindi
        ? '1 PC + 4 स्टाफ के लिए लाइफटाइम लाइसेंस; दूसरे वर्ष से वैकल्पिक ₹799/वर्ष क्लाउड सर्वर'
        : 'Lifetime License for 1 PC + 4 Staff; optional ₹799/yr Cloud Server from Year 2',
      features: [
        isHindi ? '1 डेस्कटॉप PC + 4 स्टाफ/मोबाइल व्यू (5 कंपनियाँ)' : '1 Desktop PC + 4 Staff/Mobile Views (5 Co.)',
        isHindi ? 'मैन्युफैक्चरिंग BOM, वेस्टेज व मल्टी-गोदाम' : 'Manufacturing BOM, Wastage & Godowns',
        isHindi ? 'कर्मचारी उपस्थिति, पेरोल & सैलरी स्लिप PDF' : 'Staff Attendance, Payroll & Pay Slips',
        isHindi ? 'बजटिंग, कॉस्ट सेंटर & भूमिका आधारित एक्सेस' : 'Budgeting, Cost Centers & RBAC Roles',
        isHindi ? 'फ्री Vyapar .vyp & Tally XML डेटा माइग्रेशन' : 'Free Vyapar .vyp & Tally XML Migration',
      ],
    },
    CUSTOM: {
      name: isHindi ? 'CA / सोसायटी / कस्टम एडिशन' : 'CA / Society / Custom Edition',
      lifetimePrice: 9999,
      regularPrice: 15999,
      amcPrice: 999,
      isLifetime: true,
      tag: isHindi ? 'अनलिमिटेड (UNLIMITED)' : 'UNLIMITED',
      popular: false,
      badge: isHindi ? 'लाइफटाइम लाइसेंस + 1 वर्ष क्लाउड फ्री' : 'LIFETIME LICENSE + 1 YR CLOUD FREE',
      freeBonus: isHindi ? 'प्राथमिकता सेटअप व माइग्रेशन सहायता' : 'Priority Onboarding & Migration Help',
      subtext: isHindi
        ? 'लाइफटाइम लाइसेंस; दूसरे वर्ष से वैकल्पिक ₹999/वर्ष क्लाउड व प्राथमिकता सपोर्ट'
        : 'Lifetime License; optional ₹999/yr Cloud & Priority Support from Year 2',
      features: [
        isHindi ? '1 PC + 6 स्टाफ/ऑनलाइन व्यू (असीमित कंपनियाँ)' : '1 PC + 6 User Views (Unlimited Companies)',
        isHindi ? 'हाउसिंग सोसायटी (RWA) बल्क फ्लैट बिलिंग' : 'Housing Society (RWA) Bulk Flat Billing',
        isHindi ? 'CA ऑडिट सेंटर & MCA Rule 11(g) ट्रेल' : 'CA Audit Center & MCA Rule 11(g) Diffs',
        isHindi ? 'Tally XML इम्पोर्ट/एक्सपोर्ट & GSTR-2B मिलान' : 'Tally XML Sync & GSTR-2B ITC Match',
        isHindi ? 'प्राथमिकता फ़ोन, WhatsApp & AnyDesk सपोर्ट' : 'Priority Phone, WhatsApp & AnyDesk',
      ],
    },
  };

  const featureCards = [
    {
      num: '01.',
      icon: Receipt,
      accent: 'text-indigo-600 bg-indigo-50 border-indigo-100',
      title: isHindi ? 'त्वरित GST बिलिंग & UPI QR' : 'Fast GST Billing & Dynamic UPI QR',
      desc: isHindi
        ? 'A4, थर्मल और कस्टम GST इनवॉइस, कोटेशन व क्रेडिट/डेबिट नोट सेकंडों में बनाएँ। प्रत्येक बिल पर स्वतः भुगतान UPI QR कोड प्रिंट करें।'
        : 'Create A4/Thermal GST tax invoices, quotations, and debit/credit notes in seconds with dynamic UPI QR codes and direct WhatsApp PDF share.'
    },
    {
      num: '02.',
      icon: ScanLine,
      accent: 'text-emerald-600 bg-emerald-50 border-emerald-100',
      title: isHindi ? 'AI मल्टी-पेज Tally PDF OCR & बिल स्कैनर' : 'AI Multi-Page Tally PDF OCR & Bill Scanner',
      desc: isHindi
        ? 'सप्लायर का मल्टी-पेज Tally PDF, बिल या फोटो अपलोड करें — स्मार्ट OCR स्वतः हर पृष्ठ से GSTIN, आइटम, HSN, मात्रा, टैक्स और भाड़ा पढ़कर स्टॉक में जोड़ता है।'
        : 'Upload multi-page Tally PDFs, supplier invoices, or photos—AI OCR extracts vendor GSTIN, items, HSN codes, taxes, and freight across every page automatically.'
    },
    {
      num: '03.',
      icon: Landmark,
      accent: 'text-sky-600 bg-sky-50 border-sky-100',
      title: isHindi ? 'AI बैंक स्टेटमेंट पार्सर & BRS' : 'AI Bank Statement Parser & BRS',
      desc: isHindi
        ? 'HDFC, SBI, ICICI या किसी भी बैंक की PDF/CSV स्टेटमेंट अपलोड करें। एंट्री का तुरंत मिलान करें और पेंडिंग चेक/UPI ट्रैक करें।'
        : 'Upload bank statement CSV or PDF from any Indian bank. Match receipts/payments with recorded books and spot uncleared entries fast.'
    },
    {
      num: '04.',
      icon: Cloud,
      accent: 'text-indigo-600 bg-indigo-50 border-indigo-100',
      title: isHindi ? 'क्लाउड सिंक या 100% प्राइवेट लोकल मोड' : 'Cloud Sync or 100% Private Local Mode',
      desc: isHindi
        ? 'Counter 1 और Counter 2 पर लाइव क्लाउड सिंक चलाएँ, या पूर्ण गोपनीयता के लिए डेटा केवल अपने कंप्यूटर/डिवाइस पर सुरक्षित रखें।'
        : 'Choose real-time Cloud Sync across counters & devices, or switch to Personal Device Local Mode so financial data never leaves your system.'
    },
    {
      num: '05.',
      icon: ShieldCheck,
      accent: 'text-amber-600 bg-amber-50 border-amber-100',
      title: isHindi ? 'लाइव GSTIN जाँच & PIN लॉक सुरक्षा' : 'Live GSTIN Check & Re-Auth PIN Lock',
      desc: isHindi
        ? 'पार्टी जोड़ते समय GSTIN की असली जाँच (या Govt Portal Paste), टेनेंट-आइसोलेटेड डेटाबेस और HisabVeda पासवर्ड-प्रोटेक्टेड PIN लॉक।'
        : 'Verify supplier/buyer GSTIN via live lookup or Govt Portal Paste with strict company isolation and HisabVeda Secure Cloud PIN lock protection.'
    },
    {
      num: '06.',
      icon: BarChart3,
      accent: 'text-emerald-600 bg-emerald-50 border-emerald-100',
      title: isHindi ? 'GSTR-1/2B/3B, MIS & FY रोल-ओवर' : 'GSTR Reports, Balance Sheet & FY Roll-Over',
      desc: isHindi
        ? 'प्रॉफिट & लॉस, बैलेंस शीट, ट्रायल बैलेंस, पार्टी लेजर ड्रिलडाउन, E-Way Bill JSON और नए वित्तीय वर्ष में ऑटो ओपनिंग बैलेंस शिफ्ट।'
        : 'Full Profit & Loss, Balance Sheet, Trial Balance, Party Drilldown Ledger, E-Way Bill JSON, TDS tracking, and 1-click year-end balance shift.'
    }
  ];

  const moduleGroups = [
    {
      title: isHindi ? 'बिलिंग एवं विक्रय (Sales & E-Way)' : 'GST Billing & Sales Suite',
      icon: Receipt,
      summary: isHindi
        ? 'रिटेल काउंटर से लेकर थोक B2B बिलिंग तक हर प्रारूप के लिए तैयार।'
        : 'Built for retail counters, B2B wholesalers, distributors, and service agencies.',
      items: [
        isHindi ? 'A4, हाफ-पेज और थर्मल (3-इंच) GST टैक्स इनवॉइस प्रिंट' : 'A4, Half-Page & Thermal (80mm) Tax Invoice Printing',
        isHindi ? 'प्रत्येक बिल पर स्वतः अमाउंट-लॉक्ड UPI भुगतान QR कोड' : 'Amount-Locked Dynamic UPI QR Code on Every Invoice',
        isHindi ? 'E-Way Bill JSON जनरेशन & कोटेशन-टू-बिल कन्वर्जन' : 'Direct E-Way Bill JSON Export & Quote-to-Bill Flow',
        isHindi ? 'क्रेडिट नोट, डेबिट नोट और सेल्स रिटर्न एडजस्टमेंट' : 'Credit Notes, Debit Notes & Sales Return Adjustments',
        isHindi ? '1-क्लिक PDF डाउनलोड एवं WhatsApp ग्राहक शेयरिंग' : 'One-Click PDF Export & Direct WhatsApp Dispatch'
      ]
    },
    {
      title: isHindi ? 'AI परचेज एवं स्टॉक इन्वेंटरी' : 'AI Purchase & Stock Inventory',
      icon: ScanLine,
      summary: isHindi
        ? 'मैनुअल बिल एंट्री का समय 80% तक कम करें और स्टॉक हमेशा सटीक रखें।'
        : 'Cut manual supplier bill typing by up to 80% while keeping stock real-time.',
      items: [
        isHindi ? 'AI परचेज बिल स्कैनर (PDF / फोटो से आइटम, HSN & टैक्स रीड)' : 'AI Purchase Bill PDF/Photo Reader with Freight & Round-Off',
        isHindi ? 'वेंडर पेएबल्स डैशबोर्ड & देय बिल अलर्ट' : 'Supplier Payables Tracking & Overdue Bill Reminders',
        isHindi ? 'आइटम मास्टर, यूनिट्स, बारकोड एवं HSN कोड मैपिंग' : 'Item Master, Multi-Units, Barcode & HSN Mapping',
        isHindi ? 'लो-स्टॉक रीऑर्डर अलर्ट & क्लोजिंग स्टॉक वैल्यूएशन रिपोर्ट' : 'Low-Stock Reorder Warnings & Stock Valuation Report',
        isHindi ? 'सप्लायर वाइज परचेज हिस्ट्री और आइटम रेट तुलना' : 'Supplier Purchase History & Last Purchase Rate Recall'
      ]
    },
    {
      title: isHindi ? 'संपूर्ण एकाउंटिंग, बैंक BRS & वाउचर्स' : 'Core Accounting, Bank BRS & Vouchers',
      icon: Landmark,
      summary: isHindi
        ? 'डबल-एंट्री एकाउंटिंग नियमों के साथ पक्के बही-खाते और स्वचालित बैंक मिलान।'
        : 'True double-entry books with instant bank passbook matching and drilldowns.',
      items: [
        isHindi ? 'AI बैंक स्टेटमेंट अपलोडर (PDF/CSV) & ऑटो BRS मिलान' : 'AI Bank Statement PDF/CSV Parser & Auto Reconciliation',
        isHindi ? 'रिसीट, पेमेंट, कॉन्ट्रा (कैश⇄बैंक) & जर्नल वाउचर्स' : 'Receipt, Payment, Contra (Cash/Bank) & Journal Vouchers',
        isHindi ? 'पार्टी वाइज स्टेटमेंट ड्रिलडाउन (बिल, भुगतान व शेष)' : 'Interactive Party Ledger Drilldown & Outstanding Aging',
        isHindi ? 'प्रॉफिट एंड लॉस अकाउंट, बैलेंस शीट & ट्रायल बैलेंस' : 'Profit & Loss, Balance Sheet, Day Book & Trial Balance',
        isHindi ? 'वित्तीय वर्ष क्लोज़िंग और नए साल में ओपनिंग बैलेंस शिफ्ट' : 'Financial Year Roll-Over with Automated Opening Balances'
      ]
    },
    {
      title: isHindi ? 'GST फाइलिंग, TDS, पेरोल & सुरक्षा' : 'Tax, Payroll, Budgeting & Security',
      icon: Layers,
      summary: isHindi
        ? 'अकाउंटेंट्स, CAs और व्यापारियों के लिए टैक्स, स्टाफ वेतन एवं डेटा सुरक्षा टूल्स।'
        : 'Everything required by practicing accountants, CAs, and compliance-focused firms.',
      items: [
        isHindi ? 'GSTR-1 B2B/B2C समरी, GSTR-2B तुलना & GSTR-3B रिपोर्ट' : 'GSTR-1, GSTR-2B ITC Comparison & GSTR-3B Tax Summary',
        isHindi ? 'TDS डिडक्शन रजिस्टर और एक्सपेंस बजट बनाम वास्तविक तुलना' : 'TDS Register & Monthly Expense Budgeting vs Actuals',
        isHindi ? 'कर्मचारी उपस्थिति, एडवांस कटौती & मासिक सैलरी स्लिप PDF' : 'Staff Attendance, Advance Deduction & Monthly Salary Slips',
        isHindi ? 'मल्टी-काउंटर रियल-टाइम क्लाउड सिंक (या पर्सनल लोकल मोड)' : 'Multi-Counter Cloud Sync or Personal Device Local Storage',
        isHindi ? 'PIN लॉक, एक्टिविटी ऑडिट ट्रेल & 1-क्लिक पूर्ण JSON बैकअप' : 'PIN Lock Protection, Audit Logs & 1-Click JSON Backup'
      ]
    },
    {
      title: isHindi ? 'मोबाइल ऐप (PWA), शॉर्टकट्स & डेटा माइग्रेशन' : 'Mobile App (PWA), Shortcuts & Bulk Import',
      icon: Smartphone,
      summary: isHindi
        ? 'फोन पर 1-क्लिक इंस्टॉल, तेज़ डेटा इम्पोर्ट और उत्पादकता टूल्स।'
        : 'Install on Android/iOS in 1 click, migrate ERP/Excel CSVs, and work faster.',
      items: [
        isHindi ? 'Android & iOS पर बिना Play Store के 1-क्लिक PWA मोबाइल ऐप' : '1-Click PWA Mobile App Install for Android & iPhone (No Play Store)',
        isHindi ? 'डेस्कटॉप से QR कोड स्कैन कर तुरंत फोन पर खोलें + APK बिल्डर टूल' : 'Instant Mobile QR Launch Link + Built-in Android APK Builder Script',
        isHindi ? 'Excel / CSV से हजारों आइटम व पार्टियों का 1-क्लिक बल्क इम्पोर्ट' : '1-Click Bulk CSV/Excel Import for Items & Parties (Merge / Append)',
        isHindi ? 'त्वरित F5-F7 वाउचर शॉर्टकट्स, ग्लोबल सर्च & स्क्रीन ज़ूम (80–125%)' : 'Fast F5-F7 Voucher Shortcuts, Global Search & Screen Zoom (80-125%)',
        isHindi ? '5 प्रीमियम कलर थीम (Dark/Light/Navy/Emerald) & 1-क्लिक हिंदी⇄अंग्रेजी' : '5 Color Themes (Dark/Light/Navy/Emerald) & Instant Hindi/English UI'
      ]
    }
  ];

  const handleCheckoutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const digitsOnly = buyerPhone.replace(/\D/g, '');
    if (digitsOnly.length < 10) {
      setFormError(isHindi ? 'कृपया सही 10 अंकों का मोबाइल नंबर दर्ज करें।' : 'Please enter a valid 10-digit mobile number.');
      return;
    }
    setOrderRefCode(`HV-ORD-${Math.floor(100000 + Math.random() * 900000)}`);
    setInquirySuccess(true);
  };

  const currentPlanObj = plans[selectedPlan];
  const finalPrice = currentPlanObj.lifetimePrice;
  const configuredUpiId = paymentConfig.upiId.trim();
  const configuredQrDataUrl = paymentConfig.upiQrImageDataUrl.trim();
  const hasConfiguredUpi = Boolean(configuredUpiId || configuredQrDataUrl);
  const payeeDisplayName = paymentConfig.upiPayeeName.trim() || OFFICIAL_RECEIPT_ISSUER.issuerName;
  const rzpKey =
    paymentConfig.razorpayKeyId.trim() ||
    ((import.meta as any).env?.VITE_RAZORPAY_KEY_ID || '').trim();
  const upiPayUri = configuredUpiId
    ? `upi://pay?pa=${encodeURIComponent(configuredUpiId)}&pn=${encodeURIComponent(
        payeeDisplayName
      )}&am=${finalPrice}&cu=INR&tn=${encodeURIComponent(`HisabVeda ${currentPlanObj.name}`)}`
    : '';

  const navFeaturesSubItems: Array<{ label: string; scrollTargetId?: string }> = [
    { label: isHindi ? 'मुख्य विशेषताएँ (Core Capabilities)' : 'Core Capabilities' },
    { label: isHindi ? 'लाइव वॉकथ्रू डेमो (Walkthrough)' : 'Live Walkthrough Demo', scrollTargetId: 'video-demo' },
    { label: isHindi ? 'MCA ऑडिट & 3-Way CA रेडी' : 'MCA Audit & 3-Way CA Ready', scrollTargetId: 'mca-audit' },
    { label: isHindi ? 'स्टोरेज व सुरक्षा (Storage & Security)' : 'Storage & Security', scrollTargetId: 'advantages' },
    { label: isHindi ? 'सामान्य प्रश्न (FAQ)' : 'FAQ', scrollTargetId: 'faq' },
  ];

  const navIndustriesSubItems: Array<{ id: typeof activeIndustryTab; label: string }> = [
    { id: 'MEDICAL', label: isHindi ? 'मेडिकल & फार्मेसी' : 'Medical & Pharmacy' },
    { id: 'MOBILE', label: isHindi ? 'मोबाइल & इलेक्ट्रॉनिक्स' : 'Mobile & Electronics' },
    { id: 'GARMENTS', label: isHindi ? 'गारमेंट्स & फुटवियर' : 'Garments & Footwear' },
    { id: 'HOTEL', label: isHindi ? 'होटल व रेस्टोरेंट KOT' : 'Hotel & Restaurant KOT' },
    { id: 'JEWELLERY', label: isHindi ? 'ज्वेलरी & हॉलमार्क' : 'Jewellery' },
    { id: 'SCHOOL', label: isHindi ? 'स्कूल / कोचिंग' : 'School/Coaching' },
    { id: 'MANUFACTURING', label: isHindi ? 'मैन्युफैक्चरिंग (BOM)' : 'Manufacturing' },
    { id: 'SOCIETY', label: isHindi ? 'हाउसिंग सोसायटी (RWA)' : 'Housing Society (RWA)' },
    { id: 'CA_TAX', label: isHindi ? 'CA & टैक्स फर्म' : 'CA & Tax' },
    { id: 'CONSTRUCTION', label: isHindi ? 'कंस्ट्रक्शन व कॉन्ट्रैक्टर' : 'Construction' },
    { id: 'SERVICES', label: isHindi ? 'सर्विसेज व एजेंसी' : 'Services' },
    { id: 'TRANSPORT', label: isHindi ? 'ट्रांसपोर्ट & लॉजिस्टिक्स' : 'Transport' },
    { id: 'GENERAL', label: isHindi ? 'जनरल रिटेल & होलसेल' : 'General Retail & Wholesale' },
  ];

  const navModulesSubItems: Array<{ groupIndex: number; label: string }> = [
    { groupIndex: 0, label: isHindi ? 'GST बिलिंग & E-Way' : 'GST Billing & E-Way' },
    { groupIndex: 1, label: isHindi ? 'AI परचेज & इन्वेंटरी' : 'AI Purchase & Inventory' },
    { groupIndex: 2, label: isHindi ? 'कोर एकाउंटिंग & बैंक BRS' : 'Core Accounting & Bank BRS' },
    { groupIndex: 3, label: isHindi ? 'टैक्स / TDS / पेरोल' : 'Tax/TDS/Payroll' },
    { groupIndex: 4, label: isHindi ? 'मोबाइल PWA & बल्क इम्पोर्ट' : 'Mobile PWA & Bulk Import' },
  ];

  const navToolsSubItems: Array<{ label: string; section: PageSection; scrollTargetId?: string }> = [
    { label: isHindi ? 'Windows डेस्कटॉप (.zip) इंस्टॉलर' : 'Windows Desktop (.zip) Installer', section: 'DOWNLOAD' },
    { label: isHindi ? 'फ्री GST व इनवॉइस टूल्स' : 'Free GST & Invoice Tools', section: 'TOOLS', scrollTargetId: 'free-tools' },
    { label: isHindi ? 'रेडी Excel / Word फ़ॉर्मेट्स' : 'Ready Excel/Word Formats', section: 'TOOLS', scrollTargetId: 'ready-formats' },
    { label: isHindi ? 'समय व CA बचत कैलकुलेटर' : 'Time & CA Savings Calculator', section: 'TOOLS', scrollTargetId: 'savings-calculator' },
  ];

  const pageSectionBreadcrumbMeta: Record<Exclude<PageSection, 'HOME'>, { titleEn: string; titleHi: string }> = {
    FEATURES: { titleEn: 'Features & Audit Capabilities', titleHi: 'विशेषताएँ एवं ऑडिट क्षमताएँ' },
    INDUSTRIES: { titleEn: 'Industry Solutions', titleHi: 'इंडस्ट्री समाधान' },
    MODULES: { titleEn: 'ERP Modules & Mobile App', titleHi: 'ERP मॉड्यूल्स व मोबाइल ऐप' },
    DOWNLOAD: { titleEn: 'Windows Desktop Download', titleHi: 'Windows डेस्कटॉप डाउनलोड' },
    TOOLS: { titleEn: 'Free Business Tools & Formats', titleHi: 'निःशुल्क बिज़नेस टूल्स व फ़ॉर्मेट्स' },
    PRICING: { titleEn: 'Annual Plans & Comparison', titleHi: 'वार्षिक प्लान्स व तुलना' },
    CONTACT: { titleEn: 'Contact & Legal Information', titleHi: 'संपर्क व वैधानिक जानकारी' },
  };

  return (
    <div
      data-theme={isSiteDark ? 'slate' : 'light'}
      data-sales-theme={siteTheme}
      className={`hv-marketing-font scroll-smooth min-h-[100dvh] w-full max-w-full overflow-x-clip box-border selection:bg-indigo-600 selection:text-white pt-[96px] sm:pt-[102px] transition-colors duration-200 ${
        isSiteDark ? 'bg-slate-950 text-slate-100' : 'bg-white text-slate-800'
      }`}
    >
      {/* ADAPTIVE TWO-TIER FIT-TO-SCREEN HEADER + 4-COLUMN MEGA MENU */}
      <header
        ref={headerRef}
        onMouseLeave={() => setOpenHeaderDropdown(null)}
        className={`fixed top-0 left-0 right-0 z-50 w-full backdrop-blur-md border-b shadow-sm transition-colors duration-200 ${
          isSiteDark
            ? 'bg-slate-950/95 border-slate-800 text-slate-100'
            : 'bg-white/95 border-slate-200 text-slate-800'
        }`}
      >
        {/* Tier 1: Top Slim Utility Strip */}
        <div
          className={`border-b text-[11px] sm:text-xs transition-colors ${
            isSiteDark
              ? 'bg-gradient-to-r from-slate-950 via-indigo-950/60 to-slate-950 border-slate-800 text-slate-300'
              : 'bg-gradient-to-r from-indigo-50/80 via-purple-50/50 to-emerald-50/70 border-indigo-100/80 text-slate-700'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-8 sm:h-9 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 truncate font-semibold">
              <span className={`truncate font-bold ${isSiteDark ? 'text-indigo-300' : 'text-indigo-700'}`}>
                HisabVeda Infotech
              </span>
              <span className="hidden sm:inline text-slate-400">•</span>
              <span className="hidden sm:inline truncate">
                {isHindi ? 'GST एवं एकाउंटिंग सूट' : 'GST & Accounting Suite'}
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <a
                href="tel:+918109955303"
                className={`inline-flex items-center gap-1 font-mono font-bold whitespace-nowrap shrink-0 transition-colors ${
                  isSiteDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-700 hover:text-emerald-800'
                }`}
              >
                <PhoneCall className="w-3 h-3 shrink-0" />
                <span>+91 81099 55303</span>
              </a>

              {onOpenCustomerPortal && (
                <button
                  type="button"
                  onClick={() => {
                    setOpenHeaderDropdown(null);
                    onOpenCustomerPortal();
                  }}
                  className={`hidden md:inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isSiteDark ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-indigo-700'
                  }`}
                >
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>{isSignedInPortal ? (isHindi ? 'पोर्टल' : 'Portal') : (isHindi ? 'लॉगिन' : 'Customer Login')}</span>
                </button>
              )}

              {onToggleLanguage && (
                <button
                  type="button"
                  onClick={onToggleLanguage}
                  aria-label={isHindi ? 'Switch language to English' : 'भाषा हिंदी में बदलें'}
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                    isSiteDark
                      ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100'
                      : 'bg-white hover:bg-indigo-50 border-indigo-200/80 text-slate-700'
                  }`}
                >
                  <Globe className={`w-3 h-3 shrink-0 ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`} />
                  <span>{isHindi ? 'EN' : 'हिंदी'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleSiteTheme}
                aria-label={isSiteDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                title={isSiteDark ? (isHindi ? 'लाइट मोड' : 'Light Mode') : (isHindi ? 'डार्क मोड' : 'Dark Mode')}
                className={`p-1 rounded-md border transition-colors cursor-pointer shrink-0 ${
                  isSiteDark
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-amber-300'
                    : 'bg-white hover:bg-amber-50 border-indigo-200/80 text-amber-600'
                }`}
              >
                {isSiteDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Tier 2: Main Navigation Bar (Strictly 6 Concise Items + 2 Crisp Right-Side CTAs) */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              navigateToPageSection('HOME');
            }}
            className="flex items-center gap-2 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg cursor-pointer"
          >
            <SnaLogo size="sm" showText={false} />
            <span className={`text-sm sm:text-base font-extrabold tracking-tight whitespace-nowrap ${
              isSiteDark ? 'text-white hv-keep-white' : 'text-slate-900'
            }`}>
              HisabVeda ERP
            </span>
          </a>

          {/* Center Navigation: Strictly 6 Concise Items (No Wrap / No Clipping) */}
          <nav
            aria-label="Main website navigation"
            className={`hidden lg:flex items-center flex-nowrap gap-1 lg:gap-1.5 xl:gap-3 text-xs lg:text-sm font-semibold ${
              isSiteDark ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            <button
              type="button"
              onMouseEnter={() => setOpenHeaderDropdown(null)}
              onClick={() => navigateToPageSection('HOME')}
              className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer border-none ${
                activePageSection === 'HOME'
                  ? isSiteDark
                    ? 'bg-indigo-950/80 text-indigo-300 font-bold'
                    : 'bg-indigo-50 text-indigo-700 font-bold'
                  : 'bg-transparent hover:text-indigo-600 dark:hover:text-indigo-400'
              }`}
            >
              {isHindi ? 'होम' : 'Home'}
            </button>

            <button
              type="button"
              aria-expanded={openHeaderDropdown === 'FEATURES'}
              onMouseEnter={() => setOpenHeaderDropdown('FEATURES')}
              onClick={() => setOpenHeaderDropdown((prev) => (prev === 'FEATURES' ? null : 'FEATURES'))}
              className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer border-none ${
                activePageSection === 'FEATURES' || openHeaderDropdown === 'FEATURES'
                  ? isSiteDark
                    ? 'bg-indigo-950/80 text-indigo-300 font-bold'
                    : 'bg-indigo-50 text-indigo-700 font-bold'
                  : 'bg-transparent hover:text-indigo-600 dark:hover:text-indigo-400'
              }`}
            >
              <span>{isHindi ? 'विशेषताएँ' : 'Features'}</span>
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${openHeaderDropdown === 'FEATURES' ? 'rotate-180' : ''}`} />
            </button>

            <button
              type="button"
              aria-expanded={openHeaderDropdown === 'INDUSTRIES'}
              onMouseEnter={() => setOpenHeaderDropdown('INDUSTRIES')}
              onClick={() => setOpenHeaderDropdown((prev) => (prev === 'INDUSTRIES' ? null : 'INDUSTRIES'))}
              className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer border-none ${
                activePageSection === 'INDUSTRIES' || openHeaderDropdown === 'INDUSTRIES'
                  ? isSiteDark
                    ? 'bg-purple-950/80 text-purple-300 font-bold'
                    : 'bg-purple-50 text-purple-700 font-bold'
                  : 'bg-transparent hover:text-purple-600 dark:hover:text-purple-400'
              }`}
            >
              <span>{isHindi ? 'इंडस्ट्रीज' : 'Industries'}</span>
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${openHeaderDropdown === 'INDUSTRIES' ? 'rotate-180' : ''}`} />
            </button>

            <button
              type="button"
              aria-expanded={openHeaderDropdown === 'MODULES'}
              onMouseEnter={() => setOpenHeaderDropdown('MODULES')}
              onClick={() => setOpenHeaderDropdown((prev) => (prev === 'MODULES' ? null : 'MODULES'))}
              className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer border-none ${
                activePageSection === 'MODULES' || openHeaderDropdown === 'MODULES'
                  ? isSiteDark
                    ? 'bg-emerald-950/80 text-emerald-300 font-bold'
                    : 'bg-emerald-50 text-emerald-700 font-bold'
                  : 'bg-transparent hover:text-emerald-600 dark:hover:text-emerald-400'
              }`}
            >
              <span>{isHindi ? 'मॉड्यूल्स' : 'Modules'}</span>
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${openHeaderDropdown === 'MODULES' ? 'rotate-180' : ''}`} />
            </button>

            <button
              type="button"
              onMouseEnter={() => setOpenHeaderDropdown(null)}
              onClick={() => navigateToPageSection('PRICING')}
              className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer border-none ${
                activePageSection === 'PRICING'
                  ? isSiteDark
                    ? 'bg-indigo-950/80 text-indigo-300 font-bold'
                    : 'bg-indigo-50 text-indigo-700 font-bold'
                  : 'bg-transparent hover:text-indigo-600 dark:hover:text-indigo-400'
              }`}
            >
              {isHindi ? 'प्राइसिंग' : 'Pricing'}
            </button>

            <button
              type="button"
              onMouseEnter={() => setOpenHeaderDropdown(null)}
              onClick={() => navigateToPageSection('CONTACT')}
              className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer border-none ${
                activePageSection === 'CONTACT'
                  ? isSiteDark
                    ? 'bg-sky-950/80 text-sky-300 font-bold'
                    : 'bg-sky-50 text-sky-700 font-bold'
                  : 'bg-transparent hover:text-sky-600 dark:hover:text-sky-400'
              }`}
            >
              {isHindi ? 'संपर्क' : 'Contact'}
            </button>
          </nav>

          {/* Right: 2 Crisp CTAs + Mobile Hamburger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setOpenHeaderDropdown(null);
                if ((showBackToErp || isSignedInPortal) && onBackToErp) {
                  onBackToErp();
                } else {
                  onLaunchDemo();
                }
              }}
              className={`hidden sm:inline-flex px-3 lg:px-3.5 py-2 rounded-xl border text-xs font-bold transition-all items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                isSiteDark
                  ? 'bg-slate-900 hover:bg-slate-800 border-indigo-500/40 text-slate-100'
                  : 'bg-white hover:bg-indigo-50/60 border-indigo-200 text-indigo-700 shadow-xs'
              }`}
            >
              <Laptop className={`w-3.5 h-3.5 shrink-0 ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`} />
              <span>
                {(showBackToErp || isSignedInPortal) && onBackToErp
                  ? (isHindi ? 'ERP डैशबोर्ड' : 'Back to ERP')
                  : (isHindi ? '15-दिन फ्री ट्रायल' : '15-Day Free Trial')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenHeaderDropdown(null);
                handleTriggerDownloadClick();
              }}
              className="hidden sm:inline-flex px-3.5 lg:px-4 py-2 bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 hover:from-indigo-700 hover:via-violet-700 hover:to-purple-700 text-white hv-keep-white rounded-xl text-xs font-bold shadow-md shadow-indigo-500/20 hover:shadow-lg transition-all items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'ऐप डाउनलोड करें' : 'Download App'}</span>
            </button>

            {/* Mobile Hamburger Toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className={`lg:hidden p-2 rounded-lg transition focus:outline-none cursor-pointer shrink-0 ${
                isSiteDark
                  ? 'text-slate-200 hover:text-indigo-400 hover:bg-slate-800'
                  : 'text-slate-700 hover:text-indigo-600 hover:bg-slate-100'
              }`}
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* FULL-WIDTH 4-COLUMN MEGA MENU PANEL (Desktop lg+) */}
        {openHeaderDropdown && (
          <div
            ref={megaMenuContainerRef}
            className="hidden lg:block absolute left-0 right-0 top-full pt-2 px-4 sm:px-6 z-50"
          >
            <div
              ref={megaMenuPanelRef}
              className={`max-w-6xl mx-auto rounded-2xl shadow-2xl border p-6 grid grid-cols-12 gap-6 ${
                isSiteDark
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-indigo-100 text-slate-800'
              }`}
            >
              {/* Column 1: Vibrant Gradient Spotlight Card */}
              <div
                className="col-span-4 rounded-xl p-5 flex flex-col justify-between space-y-4 bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 text-white hv-keep-white shadow-lg shadow-indigo-600/20 border border-indigo-400/30"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-100">
                      {`HisabVeda ERP v${windowsExeVersion}`}
                    </span>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-300/40 text-emerald-100">
                      {isHindi ? 'डेस्कटॉप + वेब' : 'Desktop + Web'}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold leading-snug text-white hv-keep-white">
                    {isHindi
                      ? 'संपूर्ण GST बिलिंग, AI OCR और CA-रेडी एकाउंटिंग'
                      : 'Complete GST Billing, AI OCR & CA-Ready Accounting'}
                  </h3>
                  <p className="text-xs leading-relaxed text-indigo-100/95">
                    {isHindi
                      ? 'A4/थर्मल इनवॉइस, 89-पेज बैंक BRS, Tally XML/Vyapar .vyp इम्पोर्ट और MCA Rule 11(g) ऑडिट ट्रेल एक ही प्लेटफ़ॉर्म पर।'
                      : 'Run A4/Thermal GST billing, AI supplier bill OCR, bank reconciliation, and MCA Rule 11(g) audit trails seamlessly.'}
                  </p>
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenHeaderDropdown(null);
                      onLaunchDemo();
                    }}
                    className="w-full py-2.5 px-3.5 bg-white hover:bg-indigo-50 text-indigo-700 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>{isHindi ? '15-दिन का फ्री ट्रायल शुरू करें' : 'Start 15-Day Trial'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToMarketingSection('video-demo')}
                    className="w-full py-2 px-3.5 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 text-white hv-keep-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>{isHindi ? 'लाइव डेमो देखें' : 'Watch Live Demo'}</span>
                  </button>
                </div>
              </div>

              {/* Columns 2–4: Categorized, Icon-Badged Links */}
              {openHeaderDropdown === 'FEATURES' && (
                <div className="col-span-8 grid grid-cols-3 gap-5">
                  <div className="space-y-2.5">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider px-2 ${isSiteDark ? 'text-indigo-300' : 'text-indigo-600'}`}>
                      {isHindi ? 'बिलिंग एवं AI ऑटोमेशन' : 'Billing & AI Automation'}
                    </div>
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => navigateToPageSection('FEATURES')}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-indigo-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-indigo-950 text-indigo-300' : 'bg-indigo-100 text-indigo-600'}`}>
                          <Receipt className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'GST व E-Way Bill' : 'GST & E-Way Bill'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'A4/थर्मल बिल + UPI QR' : 'A4/Thermal + UPI QR'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => scrollToMarketingSection('video-demo')}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-emerald-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-emerald-950 text-emerald-300' : 'bg-emerald-100 text-emerald-600'}`}>
                          <ScanLine className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'AI PDF बिल स्कैनर' : 'AI PDF Bill Scanner'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'मल्टी-पेज Tally OCR' : 'Multi-page Tally OCR'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPageSection('MODULES', { moduleGroup: 2 })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-sky-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-sky-950 text-sky-300' : 'bg-sky-100 text-sky-600'}`}>
                          <Landmark className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? '89-पेज बैंक BRS' : '89-Page Bank BRS'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'ऑटो पासबुक मिलान' : 'Auto passbook matching'}
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider px-2 ${isSiteDark ? 'text-purple-300' : 'text-purple-600'}`}>
                      {isHindi ? 'माइग्रेशन व ऑडिट सुरक्षा' : 'Migration & Audit'}
                    </div>
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => navigateToPageSection('MODULES', { moduleGroup: 4 })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-purple-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-purple-950 text-purple-300' : 'bg-purple-100 text-purple-600'}`}>
                          <FileCode2 className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'Tally XML & Vyapar इम्पोर्ट' : 'Tally XML & Vyapar Import'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? '1-क्लिक डेटा माइग्रेशन' : 'Zero-loss .vyp & XML'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPageSection('FEATURES', { scrollTargetId: 'mca-audit' })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-amber-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-amber-950 text-amber-300' : 'bg-amber-100 text-amber-600'}`}>
                          <ShieldCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'MCA ऑडिट & CA पोर्टल' : 'MCA Audit & CA Portal'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'Rule 11(g) Diff लॉग' : 'Rule 11(g) visual diffs'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPageSection('FEATURES', { scrollTargetId: 'advantages' })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-emerald-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-emerald-950 text-emerald-300' : 'bg-emerald-100 text-emerald-600'}`}>
                          <Cloud className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'क्लाउड सिंक व लोकल मोड' : 'Cloud Sync & Local Mode'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'मल्टी-काउंटर या प्राइवेट PC' : 'Multi-counter or offline'}
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider px-2 ${isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {isHindi ? 'इंडस्ट्री व फ्री टूल्स' : 'Industry & Free Tools'}
                    </div>
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => navigateToPageSection('INDUSTRIES')}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-indigo-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-indigo-950 text-indigo-300' : 'bg-indigo-100 text-indigo-600'}`}>
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? '12+ इंडस्ट्री प्रीसेट' : '12+ Industry Presets'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'मेडिकल, मोबाइल, होटल, RWA' : 'Pharma, IMEI, RWA, BOM'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPageSection('TOOLS', { freeTool: 'GST_CALC', scrollTargetId: 'free-tools' })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-emerald-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-emerald-950 text-emerald-300' : 'bg-emerald-100 text-emerald-600'}`}>
                          <Calculator className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'फ्री GST कैलकुलेटर' : 'Free GST Calculators'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'इनवॉइस, QR व 8 फ़ॉर्मेट' : 'Invoice, QR & 8 formats'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPageSection('DOWNLOAD')}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-sky-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-sky-950 text-sky-300' : 'bg-sky-100 text-sky-600'}`}>
                          <Download className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'Windows डेस्कटॉप (.zip)' : 'Windows Desktop (.zip)'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? `वर्ज़न v${windowsExeVersion} इंस्टॉलर` : `v${windowsExeVersion} offline vault`}
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {openHeaderDropdown === 'INDUSTRIES' && (
                <div className="col-span-8 grid grid-cols-3 gap-5">
                  <div className="space-y-2">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider px-2 ${isSiteDark ? 'text-indigo-300' : 'text-indigo-600'}`}>
                      {isHindi ? 'रिटेल एवं डिस्ट्रीब्यूशन' : 'Retail & Distribution'}
                    </div>
                    <div className="space-y-1">
                      {(['MEDICAL', 'MOBILE', 'GARMENTS', 'GENERAL'] as const).map((indId) => {
                        const tab = industryShowcaseTabs.find((i) => i.id === indId);
                        if (!tab) return null;
                        const Icon = tab.icon;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => navigateToPageSection('INDUSTRIES', { industryTab: tab.id })}
                            className={`w-full text-left p-2 rounded-xl flex items-center gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                              isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-indigo-50/80'
                            }`}
                          >
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-indigo-950 text-indigo-300' : 'bg-indigo-100 text-indigo-600'}`}>
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <span className={`text-xs font-bold truncate ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>{tab.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider px-2 ${isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {isHindi ? 'उत्पादन, होटल व ट्रेड' : 'Trade & Manufacturing'}
                    </div>
                    <div className="space-y-1">
                      {(['MANUFACTURING', 'HOTEL', 'JEWELLERY', 'TRANSPORT'] as const).map((indId) => {
                        const tab = industryShowcaseTabs.find((i) => i.id === indId);
                        if (!tab) return null;
                        const Icon = tab.icon;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => navigateToPageSection('INDUSTRIES', { industryTab: tab.id })}
                            className={`w-full text-left p-2 rounded-xl flex items-center gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                              isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-emerald-50/80'
                            }`}
                          >
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-emerald-950 text-emerald-300' : 'bg-emerald-100 text-emerald-600'}`}>
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <span className={`text-xs font-bold truncate ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>{tab.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider px-2 ${isSiteDark ? 'text-amber-300' : 'text-amber-700'}`}>
                      {isHindi ? 'संस्थान, सोसायटी व CA' : 'Institutions & Services'}
                    </div>
                    <div className="space-y-1">
                      {(['SOCIETY', 'CA_TAX', 'SCHOOL', 'CONSTRUCTION', 'SERVICES'] as const).map((indId) => {
                        const tab = industryShowcaseTabs.find((i) => i.id === indId);
                        if (!tab) return null;
                        const Icon = tab.icon;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => navigateToPageSection('INDUSTRIES', { industryTab: tab.id })}
                            className={`w-full text-left p-2 rounded-xl flex items-center gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                              isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-amber-50/80'
                            }`}
                          >
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-amber-950 text-amber-300' : 'bg-amber-100 text-amber-600'}`}>
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <span className={`text-xs font-bold truncate ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>{tab.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {openHeaderDropdown === 'MODULES' && (
                <div className="col-span-8 grid grid-cols-3 gap-5">
                  <div className="space-y-2.5">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider px-2 ${isSiteDark ? 'text-indigo-300' : 'text-indigo-600'}`}>
                      {isHindi ? 'बिक्री, AI & स्टॉक' : 'Sales, AI & Stock'}
                    </div>
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => navigateToPageSection('MODULES', { moduleGroup: 0 })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-indigo-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-indigo-950 text-indigo-300' : 'bg-indigo-100 text-indigo-600'}`}>
                          <Receipt className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'GST व E-Way Bill' : 'GST & E-Way Bill'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'इनवॉइस, कोटेशन, रिटर्न' : 'Sales, quotes, JSON export'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPageSection('MODULES', { moduleGroup: 1 })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-emerald-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-emerald-950 text-emerald-300' : 'bg-emerald-100 text-emerald-600'}`}>
                          <ScanLine className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'AI PDF बिल स्कैनर' : 'AI PDF Bill Scanner'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'परचेज OCR व इन्वेंटरी' : 'Purchase OCR & stock'}
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider px-2 ${isSiteDark ? 'text-sky-300' : 'text-sky-700'}`}>
                      {isHindi ? 'बैंक BRS, TDS व पेरोल' : 'Books, BRS & Compliance'}
                    </div>
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => navigateToPageSection('MODULES', { moduleGroup: 2 })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-sky-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-sky-950 text-sky-300' : 'bg-sky-100 text-sky-600'}`}>
                          <Landmark className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? '89-पेज बैंक BRS' : '89-Page Bank BRS'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'डबल-एंट्री व P&L/BS' : 'Passbook match & P&L/BS'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPageSection('MODULES', { moduleGroup: 3 })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-amber-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-amber-950 text-amber-300' : 'bg-amber-100 text-amber-600'}`}>
                          <Layers className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'GSTR-1/2B/3B, TDS व पेरोल' : 'GSTR, TDS & Payroll'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'वेतन स्लिप व बजट कंट्रोल' : 'Tax filing, payslips, RBAC'}
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className={`text-[11px] font-extrabold uppercase tracking-wider px-2 ${isSiteDark ? 'text-purple-300' : 'text-purple-600'}`}>
                      {isHindi ? 'माइग्रेशन, PWA & टूल्स' : 'Migration & Utilities'}
                    </div>
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => navigateToPageSection('MODULES', { moduleGroup: 4 })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-purple-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-purple-950 text-purple-300' : 'bg-purple-100 text-purple-600'}`}>
                          <FileCode2 className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'Tally XML & Vyapar इम्पोर्ट' : 'Tally XML & Vyapar Import'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'बल्क CSV व मोबाइल PWA' : 'Bulk CSV & mobile PWA'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPageSection('TOOLS', { freeTool: 'GST_CALC', scrollTargetId: 'free-tools' })}
                        className={`w-full text-left p-2 rounded-xl flex items-start gap-2.5 transition-all hover:-translate-y-0.5 cursor-pointer ${
                          isSiteDark ? 'hover:bg-slate-800/90' : 'hover:bg-emerald-50/80 hover:shadow-xs'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isSiteDark ? 'bg-emerald-950 text-emerald-300' : 'bg-emerald-100 text-emerald-600'}`}>
                          <Calculator className="w-4 h-4" />
                        </div>
                        <div>
                          <div className={`text-xs font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {isHindi ? 'फ्री GST कैलकुलेटर' : 'Free GST Calculators'}
                          </div>
                          <div className={`text-[11px] ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isHindi ? 'QR, बारकोड व बचत टूल' : 'QR, barcode & savings tool'}
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Mobile & Tablet Navigation Drawer (< lg) */}
      {mobileMenuOpen && (
        <div
          ref={mobileMenuRef}
          className={`lg:hidden fixed inset-x-0 top-[88px] sm:top-[100px] max-h-[calc(100dvh-5.75rem)] overflow-y-auto backdrop-blur-md border-b shadow-2xl z-40 px-5 py-5 space-y-4 animate-in slide-in-from-top-2 duration-200 ${
            isSiteDark
              ? 'bg-slate-950/98 border-slate-800 text-slate-100'
              : 'bg-white/98 border-slate-200 text-slate-700'
          }`}
        >
          <nav className={`flex flex-col space-y-1.5 font-semibold text-sm ${isSiteDark ? 'text-slate-200' : 'text-slate-700'}`}>
            <button
              type="button"
              onClick={() => navigateToPageSection('HOME')}
              className="w-full text-left flex items-center gap-3 py-2.5 px-3 rounded-lg hover:bg-indigo-50 dark:hover:bg-slate-800 hover:text-indigo-600 transition cursor-pointer bg-transparent border-none"
            >
              <Home className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>{isHindi ? 'होम (Home)' : 'Home'}</span>
            </button>

            {/* Mobile Features Collapsible */}
            <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setMobileOpenMenuGroup((prev) => (prev === 'FEATURES' ? null : 'FEATURES'))}
                className="w-full flex items-center justify-between py-2.5 px-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>{isHindi ? 'विशेषताएँ (Features)' : 'Features'}</span>
                </span>
                <ChevronDown className={`w-4 h-4 transition-transform ${mobileOpenMenuGroup === 'FEATURES' ? 'rotate-180' : ''}`} />
              </button>
              {mobileOpenMenuGroup === 'FEATURES' && (
                <div className="px-3 pb-2.5 pt-1 space-y-1 bg-slate-50/70 dark:bg-slate-900/60">
                  {navFeaturesSubItems.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => navigateToPageSection('FEATURES', { scrollTargetId: item.scrollTargetId })}
                      className="w-full text-left py-2 px-3 rounded-lg text-xs font-semibold hover:bg-indigo-50 dark:hover:bg-slate-800 hover:text-indigo-600 transition cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Mobile Industries Collapsible */}
            <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setMobileOpenMenuGroup((prev) => (prev === 'INDUSTRIES' ? null : 'INDUSTRIES'))}
                className="w-full flex items-center justify-between py-2.5 px-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Building2 className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>{isHindi ? 'इंडस्ट्रीज (Industries)' : 'Industries'}</span>
                </span>
                <ChevronDown className={`w-4 h-4 transition-transform ${mobileOpenMenuGroup === 'INDUSTRIES' ? 'rotate-180' : ''}`} />
              </button>
              {mobileOpenMenuGroup === 'INDUSTRIES' && (
                <div className="px-3 pb-2.5 pt-1 grid grid-cols-2 gap-1 bg-slate-50/70 dark:bg-slate-900/60">
                  {navIndustriesSubItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateToPageSection('INDUSTRIES', { industryTab: item.id })}
                      className="w-full text-left py-2 px-2.5 rounded-lg text-xs font-semibold hover:bg-indigo-50 dark:hover:bg-slate-800 hover:text-indigo-600 transition truncate cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Mobile Modules Collapsible */}
            <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setMobileOpenMenuGroup((prev) => (prev === 'MODULES' ? null : 'MODULES'))}
                className="w-full flex items-center justify-between py-2.5 px-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>{isHindi ? 'मॉड्यूल्स (Modules)' : 'Modules'}</span>
                </span>
                <ChevronDown className={`w-4 h-4 transition-transform ${mobileOpenMenuGroup === 'MODULES' ? 'rotate-180' : ''}`} />
              </button>
              {mobileOpenMenuGroup === 'MODULES' && (
                <div className="px-3 pb-2.5 pt-1 space-y-1 bg-slate-50/70 dark:bg-slate-900/60">
                  {navModulesSubItems.map((item) => (
                    <button
                      key={item.groupIndex}
                      type="button"
                      onClick={() => navigateToPageSection('MODULES', { moduleGroup: item.groupIndex })}
                      className="w-full text-left py-2 px-3 rounded-lg text-xs font-semibold hover:bg-indigo-50 dark:hover:bg-slate-800 hover:text-indigo-600 transition cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Mobile Tools & Download Collapsible */}
            <div className="rounded-xl border border-slate-200/70 dark:border-slate-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setMobileOpenMenuGroup((prev) => (prev === 'TOOLS' ? null : 'TOOLS'))}
                className="w-full flex items-center justify-between py-2.5 px-3 text-left hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <Download className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>{isHindi ? 'टूल्स व डाउनलोड (Tools & Download)' : 'Tools & Download'}</span>
                </span>
                <ChevronDown className={`w-4 h-4 transition-transform ${mobileOpenMenuGroup === 'TOOLS' ? 'rotate-180' : ''}`} />
              </button>
              {mobileOpenMenuGroup === 'TOOLS' && (
                <div className="px-3 pb-2.5 pt-1 space-y-1 bg-slate-50/70 dark:bg-slate-900/60">
                  {navToolsSubItems.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => navigateToPageSection(item.section, { scrollTargetId: item.scrollTargetId })}
                      className="w-full text-left py-2 px-3 rounded-lg text-xs font-semibold hover:bg-indigo-50 dark:hover:bg-slate-800 hover:text-indigo-600 transition cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigateToPageSection('PRICING')}
              className="w-full text-left flex items-center gap-3 py-2.5 px-3 rounded-lg hover:bg-indigo-50 dark:hover:bg-slate-800 hover:text-indigo-600 transition cursor-pointer bg-transparent border-none"
            >
              <Coins className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>{isHindi ? 'प्लान्स व प्राइसिंग (Pricing)' : 'Pricing'}</span>
            </button>
            <button
              type="button"
              onClick={() => navigateToPageSection('CONTACT')}
              className="w-full text-left flex items-center gap-3 py-2.5 px-3 rounded-lg hover:bg-indigo-50 dark:hover:bg-slate-800 hover:text-indigo-600 transition cursor-pointer bg-transparent border-none"
            >
              <PhoneCall className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>{isHindi ? 'संपर्क (Contact Us)' : 'Contact Us'}</span>
            </button>
          </nav>
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => { setMobileMenuOpen(false); handleTriggerDownloadClick(); }}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isHindi ? 'ऐप इंस्टॉल करें' : 'Install App'}</span>
            </button>
            {onOpenCustomerPortal && (
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onOpenCustomerPortal(); }}
                className={`w-full py-2.5 border rounded-xl text-sm font-bold shadow-xs transition flex items-center justify-center gap-2 cursor-pointer ${
                  isSiteDark
                    ? 'bg-slate-900 hover:bg-slate-800 text-slate-100 border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                }`}
              >
                <Lock className="w-4 h-4 text-indigo-600" />
                <span>{isSignedInPortal ? (isHindi ? 'कस्टमर पोर्टल' : 'Customer Portal') : (isHindi ? 'कस्टमर लॉगिन' : 'Customer Login')}</span>
              </button>
            )}
            {(showBackToErp || isSignedInPortal) && onBackToErp ? (
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onBackToErp(); }}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Laptop className="w-4 h-4" />
                <span>{isHindi ? 'ERP डैशबोर्ड पर वापस जाएँ' : 'Back to ERP Dashboard'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); onLaunchDemo(); }}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Laptop className="w-4 h-4" />
                <span>{isHindi ? '15-दिन फ्री ट्रायल शुरू करें' : 'Start 15-Day Free Trial'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* DEDICATED PAGE VIEW BREADCRUMB BAR */}
      {activePageSection !== 'HOME' && (
        <div
          className={`border-b transition-colors ${
            isSiteDark
              ? 'bg-slate-900/95 border-slate-800 text-slate-200'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
              <button
                type="button"
                onClick={() => navigateToPageSection('HOME')}
                className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <Home className="w-3.5 h-3.5 shrink-0" />
                <span>{isHindi ? 'होम' : 'Home'}</span>
              </button>
              <span className="text-slate-400">/</span>
              <span className={`font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                {isHindi
                  ? pageSectionBreadcrumbMeta[activePageSection].titleHi
                  : pageSectionBreadcrumbMeta[activePageSection].titleEn}
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigateToPageSection('HOME')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                isSiteDark
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
                  : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? 'पूर्ण अवलोकन पर वापस जाएँ' : 'Back to Full Overview'}</span>
            </button>
          </div>
        </div>
      )}

      {/* DEDICATED PAGE VIEW FLOW CONTAINER (Supports clean visual ordering per dedicated section) */}
      <div className="flex flex-col">

      {/* SECTION 1 OF 5 (HOME): COLORFUL GRADIENT HERO + INTERACTIVE LIVE PREVIEW */}
      {activePageSection === 'HOME' && (
      <section
        id="top"
        className={`relative overflow-hidden scroll-mt-24 pt-8 sm:pt-12 pb-14 border-b transition-colors ${
          isSiteDark
            ? 'bg-gradient-to-br from-slate-950 via-indigo-950/50 to-slate-950 border-slate-800'
            : 'bg-gradient-to-br from-indigo-50/90 via-white to-emerald-50/75 border-indigo-100/80'
        }`}
      >
        {/* Soft Mesh Ambient Glows */}
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full bg-indigo-500/15 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute top-16 -right-24 w-80 h-80 rounded-full bg-purple-500/15 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left Column: Value Proposition & Primary Actions */}
            <div className="lg:col-span-6 space-y-5 text-left min-w-0">
              <div
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-extrabold tracking-wide ${
                  isSiteDark
                    ? 'bg-indigo-950/70 border-indigo-700/70 text-indigo-300'
                    : 'bg-white/90 border-indigo-200 text-indigo-700 shadow-xs'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>
                  {isHindi
                    ? `HisabVeda ERP v${windowsExeVersion} · भारतीय GST, AI & क्लाउड/लोकल मोड`
                    : `HisabVeda ERP v${windowsExeVersion} · GST Compliant · AI Bill & Bank Automation`}
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[2.85rem] xl:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12] [text-wrap:balance]">
                {isHindi ? (
                  <>
                    भारतीय व्यापार हेतु संपूर्ण{' '}
                    <span className="bg-gradient-to-r from-indigo-600 via-purple-600 to-emerald-600 dark:from-indigo-400 dark:via-purple-400 dark:to-emerald-400 bg-clip-text text-transparent">
                      GST बिलिंग, एकाउंटिंग & AI ERP
                    </span>{' '}
                    सॉफ़्टवेयर
                  </>
                ) : (
                  <>
                    Complete{' '}
                    <span className="bg-gradient-to-r from-indigo-600 via-purple-600 to-emerald-600 dark:from-indigo-400 dark:via-purple-400 dark:to-emerald-400 bg-clip-text text-transparent">
                      GST Billing, Accounting & AI ERP
                    </span>{' '}
                    for Indian Business
                  </>
                )}
              </h1>

              <p className={`text-sm sm:text-base lg:text-lg font-normal leading-relaxed max-w-2xl ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'सेकंडों में GST इनवॉइस बनाएँ, AI से मल्टी-पेज परचेज बिल व बैंक स्टेटमेंट स्कैन करें, स्टॉक इन्वेंटरी संभालें, GSTR रिपोर्ट एक्सपोर्ट करें और क्लाउड सिंक या 100% प्राइवेट लोकल मोड चलाएँ।'
                  : 'Create GST invoices with UPI QR in seconds, auto-scan multi-page supplier bills & bank statements with AI, manage inventory & payroll, export GSTR JSON, and run Cloud Sync or Private Local Mode.'}
              </p>

              {/* Primary CTA Row */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                {(showBackToErp || isSignedInPortal) && onBackToErp ? (
                  <button
                    type="button"
                    onClick={onBackToErp}
                    className="px-6 py-3.5 bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 hover:from-indigo-700 hover:via-violet-700 hover:to-purple-700 text-white hv-keep-white font-bold text-sm sm:text-base rounded-xl shadow-lg shadow-indigo-500/25 hover:shadow-xl hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Laptop className="w-4 h-4 shrink-0" />
                    <span>{isHindi ? 'ERP डैशबोर्ड पर जाएँ' : 'Back to ERP Dashboard'}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onLaunchDemo}
                    className="px-6 py-3.5 bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 hover:from-indigo-700 hover:via-violet-700 hover:to-purple-700 text-white hv-keep-white font-bold text-sm sm:text-base rounded-xl shadow-lg shadow-indigo-500/25 hover:shadow-xl hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Zap className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>{isHindi ? '15-दिन का फ्री ट्रायल शुरू करें' : 'Start 15-Day Free Trial'}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleTriggerDownloadClick}
                  className={`px-5 py-3.5 border rounded-xl font-bold text-sm sm:text-base shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
                    isSiteDark
                      ? 'bg-slate-900 hover:bg-slate-800 text-emerald-300 border-emerald-700/70'
                      : 'bg-white hover:bg-emerald-50 text-emerald-800 border-emerald-300'
                  }`}
                >
                  <Download className={`w-4 h-4 shrink-0 ${isSiteDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                  <span>{isHindi ? 'डेस्कटॉप ऐप इंस्टॉल करें' : 'Install Desktop App'}</span>
                </button>

                <PWAInstallButton
                  variant="hero-mobile"
                  isHindi={isHindi}
                  onDownloadWindowsZip={() => handleTriggerDownloadClick()}
                />
              </div>

              {/* Clean Trust Signals + Quick Pricing Link */}
              <div className={`pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="tabular-nums">{isHindi ? '₹999/वर्ष + GST से शुरू' : 'Starts ₹999/Year + GST'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span>{isHindi ? 'हिंदी व अंग्रेजी (Bilingual)' : 'Hindi & English UI'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCheckoutModal(true)}
                  className={`font-bold underline underline-offset-4 cursor-pointer ${
                    isSiteDark ? 'text-indigo-400 hover:text-indigo-300' : 'text-indigo-600 hover:text-purple-700'
                  }`}
                >
                  {isHindi ? 'लाइसेंस खरीदें →' : 'Buy License Now →'}
                </button>
              </div>
            </div>

            {/* Right Column: Interactive Colorful ERP Live Preview Card */}
            <div className="lg:col-span-6 min-w-0">
              <div
                className={`rounded-2xl border p-[1.5px] shadow-2xl transition-colors ${
                  isSiteDark
                    ? 'bg-gradient-to-br from-indigo-500/40 via-purple-500/30 to-emerald-500/40 border-slate-700'
                    : 'bg-gradient-to-br from-indigo-200 via-purple-200 to-emerald-200 border-indigo-200/60 shadow-indigo-500/15'
                }`}
              >
                <div
                  className={`rounded-[15px] overflow-hidden ${
                    isSiteDark ? 'bg-slate-900 text-slate-100' : 'bg-white text-slate-900'
                  }`}
                >
                  {/* Preview Card Top Bar */}
                  <div
                    className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
                      isSiteDark
                        ? 'bg-gradient-to-r from-slate-950 via-indigo-950/60 to-slate-950 border-slate-800'
                        : 'bg-gradient-to-r from-indigo-50/80 via-purple-50/50 to-emerald-50/60 border-indigo-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center shrink-0">
                        <Monitor className="w-3.5 h-3.5" />
                      </div>
                      <span className={`text-xs font-extrabold truncate ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                        {isHindi ? 'HisabVeda ERP लाइव वर्कस्पेस' : 'HisabVeda ERP Live Preview'}
                      </span>
                    </div>

                    {/* Interactive Feature Badges: GSTIN | OCR | INVOICE */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setHeroPreviewTab('GSTIN')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                          heroPreviewTab === 'GSTIN'
                            ? 'bg-gradient-to-r from-indigo-600 to-violet-600 border-indigo-600 text-white hv-keep-white shadow-sm'
                            : isSiteDark
                              ? 'bg-slate-900 border-slate-700 text-slate-300 hover:border-indigo-500'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-300'
                        }`}
                      >
                        <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>1-Click GSTIN Auto-Fill</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setHeroPreviewTab('OCR')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                          heroPreviewTab === 'OCR'
                            ? 'bg-gradient-to-r from-emerald-600 to-teal-600 border-emerald-600 text-white hv-keep-white shadow-sm'
                            : isSiteDark
                              ? 'bg-slate-900 border-slate-700 text-slate-300 hover:border-emerald-500'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        <ScanLine className="w-3.5 h-3.5 shrink-0" />
                        <span>AI Bill OCR</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setHeroPreviewTab('INVOICE')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                          heroPreviewTab === 'INVOICE'
                            ? 'bg-gradient-to-r from-amber-500 to-orange-600 border-amber-500 text-white hv-keep-white shadow-sm'
                            : isSiteDark
                              ? 'bg-slate-900 border-slate-700 text-slate-300 hover:border-amber-500'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-amber-300'
                        }`}
                      >
                        <Receipt className="w-3.5 h-3.5 shrink-0" />
                        <span>UPI QR Bill</span>
                      </button>
                    </div>
                  </div>

                  {/* Preview Card Body */}
                  <div className="p-4 sm:p-5 space-y-4">
                    {/* Colorful ERP Financial Metrics Strip */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className={`p-3 rounded-xl border ${isSiteDark ? 'bg-indigo-950/40 border-indigo-800/70' : 'bg-indigo-50/70 border-indigo-100'}`}>
                        <div className={`text-[11px] font-semibold ${isSiteDark ? 'text-indigo-300' : 'text-indigo-700'}`}>
                          {isHindi ? 'मासिक GST बिक्री' : 'Monthly Sales'}
                        </div>
                        <div className={`text-sm sm:text-base font-extrabold font-mono tabular-nums mt-0.5 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                          ₹ 4,82,450
                        </div>
                      </div>
                      <div className={`p-3 rounded-xl border ${isSiteDark ? 'bg-emerald-950/40 border-emerald-800/70' : 'bg-emerald-50/70 border-emerald-100'}`}>
                        <div className={`text-[11px] font-semibold ${isSiteDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                          {isHindi ? 'GSTR-2B ITC' : 'Eligible ITC'}
                        </div>
                        <div className={`text-sm sm:text-base font-extrabold font-mono tabular-nums mt-0.5 ${isSiteDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                          ₹ 68,920
                        </div>
                      </div>
                      <div className={`p-3 rounded-xl border ${isSiteDark ? 'bg-purple-950/40 border-purple-800/70' : 'bg-purple-50/70 border-purple-100'}`}>
                        <div className={`text-[11px] font-semibold ${isSiteDark ? 'text-purple-300' : 'text-purple-700'}`}>
                          {isHindi ? 'बैंक मिलान' : 'Bank BRS'}
                        </div>
                        <div className={`text-sm sm:text-base font-extrabold font-mono tabular-nums mt-0.5 ${isSiteDark ? 'text-purple-300' : 'text-purple-800'}`}>
                          100% Sync
                        </div>
                      </div>
                    </div>

                    {/* Interactive Stage Content */}
                    {heroPreviewTab === 'GSTIN' && (
                      <div className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${isSiteDark ? 'bg-slate-950/90 border-indigo-800/60' : 'bg-indigo-50/60 border-indigo-200/80'}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-extrabold flex items-center gap-1.5 ${isSiteDark ? 'text-indigo-300' : 'text-indigo-800'}`}>
                            <BadgeCheck className="w-4 h-4 shrink-0" />
                            <span>{isHindi ? 'लाइव GSTIN ऑटो-फिल सत्यापित' : '1-Click GSTIN Auto-Fill Verified'}</span>
                          </span>
                          <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                            23AABCU9603R1ZM
                          </span>
                        </div>
                        <div className={`grid grid-cols-2 gap-2 text-[11px] pt-1 border-t ${isSiteDark ? 'border-slate-800' : 'border-indigo-100'}`}>
                          <div>
                            <span className={isSiteDark ? 'text-slate-400' : 'text-slate-500'}>Legal Name:</span>
                            <div className={`font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>Mahaveer Agencies Pvt Ltd</div>
                          </div>
                          <div>
                            <span className={isSiteDark ? 'text-slate-400' : 'text-slate-500'}>Place of Supply:</span>
                            <div className={`font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>23 - Madhya Pradesh (CGST+SGST)</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {heroPreviewTab === 'OCR' && (
                      <div className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${isSiteDark ? 'bg-slate-950/90 border-emerald-800/60' : 'bg-emerald-50/60 border-emerald-200/80'}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-extrabold flex items-center gap-1.5 ${isSiteDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                            <ScanLine className="w-4 h-4 shrink-0" />
                            <span>{isHindi ? 'AI परचेज PDF स्कैन परिणाम' : 'AI Bill OCR Extracted 12 Line Items'}</span>
                          </span>
                          <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                            99.4% Match
                          </span>
                        </div>
                        <div className={`grid grid-cols-3 gap-2 text-[11px] pt-1 border-t font-mono tabular-nums ${isSiteDark ? 'border-slate-800' : 'border-emerald-100'}`}>
                          <div>
                            <span className={`font-sans ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>HSN Codes</span>
                            <div className={`font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>8471 · 8504</div>
                          </div>
                          <div>
                            <span className={`font-sans ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>Tax Split</span>
                            <div className={`font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>9% + 9% GST</div>
                          </div>
                          <div>
                            <span className={`font-sans ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>Bill Total</span>
                            <div className="font-bold text-emerald-600 dark:text-emerald-400">₹ 1,24,600.00</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {heroPreviewTab === 'INVOICE' && (
                      <div className={`rounded-xl border p-3.5 space-y-2 text-xs ${isSiteDark ? 'bg-slate-950/90 border-amber-800/60' : 'bg-amber-50/60 border-amber-200/80'}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-extrabold flex items-center gap-1.5 ${isSiteDark ? 'text-amber-300' : 'text-amber-800'}`}>
                            <QrCode className="w-4 h-4 shrink-0" />
                            <span>{isHindi ? 'A4 / थर्मल इनवॉइस + डायनामिक UPI QR' : 'A4 / Thermal Invoice + Dynamic UPI QR'}</span>
                          </span>
                          <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                            INV/2025/042
                          </span>
                        </div>
                        <div className={`flex items-center justify-between gap-3 pt-1 border-t text-[11px] ${isSiteDark ? 'border-slate-800' : 'border-amber-100'}`}>
                          <div>
                            <div className={`font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>Amount-Locked UPI QR + WhatsApp PDF</div>
                            <div className={isSiteDark ? 'text-slate-400' : 'text-slate-500'}>E-Way Bill JSON ready in 1 click</div>
                          </div>
                          <span className="font-mono font-extrabold text-sm tabular-nums text-emerald-600 dark:text-emerald-400">
                            ₹ 37,170.00
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Quick Footer Strip inside Preview Card */}
                    <div className={`flex flex-wrap items-center justify-between gap-2 pt-1 text-xs ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      <span>{isHindi ? 'Tally XML व Vyapar .vyp इम्पोर्ट तैयार' : 'Tally XML & Vyapar (.vyp) Ready'}</span>
                      <button
                        type="button"
                        onClick={onLaunchDemo}
                        className={`font-bold inline-flex items-center gap-1 cursor-pointer ${
                          isSiteDark ? 'text-indigo-400 hover:text-indigo-300' : 'text-indigo-600 hover:text-purple-700'
                        }`}
                      >
                        <span>{isHindi ? 'लाइव ऐप में आज़माएँ' : 'Open Interactive Demo'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* SECTION 2 OF 5 (HOME): 4-CARD COLORFUL SUPERPOWER GRID */}
      {activePageSection === 'HOME' && (
      <section
        className={`py-14 border-b transition-colors ${
          isSiteDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200/70'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-8">
            <div className="space-y-1.5">
              <div className={`text-xs font-extrabold uppercase tracking-wider ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
                {isHindi ? '4 प्रमुख स्मार्ट सुपरपावर्स' : '4 Flagship Automation Superpowers'}
              </div>
              <h2 className={`text-2xl sm:text-3xl font-extrabold [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                {isHindi ? 'मैनुअल काम घटाएँ, तेज़ बिलिंग और सटीक मिलान पाएँ' : 'Built to Eliminate Manual Entry & Speed Up Your Counter'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigateToPageSection('FEATURES')}
              className={`text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 self-start md:self-auto cursor-pointer ${
                isSiteDark ? 'text-indigo-400 hover:text-indigo-300' : 'text-indigo-600 hover:text-purple-700'
              }`}
            >
              <span>{isHindi ? 'सभी विशेषताएँ देखें' : 'View All Features & Live Walkthrough'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                key: 'gstin',
                icon: BadgeCheck,
                title: isHindi ? '1-क्लिक GSTIN ऑटो-फिल' : '1-Click GSTIN Auto-Fill',
                desc: isHindi
                  ? '15-अंकीय GSTIN डालते ही पार्टी का कानूनी नाम, राज्य कोड और CGST/SGST बनाम IGST स्वतः भरें।'
                  : 'Enter any 15-digit GSTIN to auto-populate party legal name, state code, and CGST/SGST vs IGST split.',
                lightBg: 'bg-indigo-50/75 border-indigo-200 hover:border-indigo-400',
                darkBg: 'bg-indigo-950/30 border-indigo-800/70 hover:border-indigo-500',
                iconBg: 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25',
                linkColor: isSiteDark ? 'text-indigo-300 hover:text-indigo-200' : 'text-indigo-700 hover:text-indigo-900',
                onExplore: () => navigateToPageSection('FEATURES'),
              },
              {
                key: 'ocr',
                icon: ScanLine,
                title: isHindi ? 'AI मल्टी-पेज PDF स्कैनर' : 'AI Multi-Page PDF Scanner',
                desc: isHindi
                  ? 'मल्टी-पेज Tally PDF या सप्लायर बिल अपलोड करें — सभी आइटम, HSN, रेट व GST तुरंत स्टॉक में जुड़ते हैं।'
                  : 'Drop multi-page Tally PDFs or supplier invoices to auto-extract items, HSN codes, freight & GST breakup.',
                lightBg: 'bg-emerald-50/75 border-emerald-200 hover:border-emerald-400',
                darkBg: 'bg-emerald-950/30 border-emerald-800/70 hover:border-emerald-500',
                iconBg: 'bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-500/25',
                linkColor: isSiteDark ? 'text-emerald-300 hover:text-emerald-200' : 'text-emerald-700 hover:text-emerald-900',
                onExplore: () => {
                  setActiveVideoTab('AI_SCAN');
                  navigateToPageSection('FEATURES', { scrollTargetId: 'video-demo' });
                },
              },
              {
                key: 'brs',
                icon: Landmark,
                title: isHindi ? '89-पेज बैंक स्टेटमेंट BRS' : '89-Page Bank Statement BRS',
                desc: isHindi
                  ? 'HDFC, SBI, ICICI की बड़ी PDF/CSV पासबुक अपलोड कर सेकंडों में NEFT/UPI व Contra मिलान करें।'
                  : 'Parse large Indian bank CSV/PDF passbooks, match NEFT/UPI receipts, and post missing vouchers in 1 click.',
                lightBg: 'bg-amber-50/75 border-amber-200 hover:border-amber-400',
                darkBg: 'bg-amber-950/30 border-amber-800/70 hover:border-amber-500',
                iconBg: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/25',
                linkColor: isSiteDark ? 'text-amber-300 hover:text-amber-200' : 'text-amber-700 hover:text-amber-900',
                onExplore: () => navigateToPageSection('MODULES', { moduleGroup: 2 }),
              },
              {
                key: 'import',
                icon: UploadCloud,
                title: isHindi ? '100% Tally/Vyapar इम्पोर्ट' : '100% Tally/Vyapar Import',
                desc: isHindi
                  ? 'Vyapar (.vyp), Tally XML और Excel से पार्टियाँ, आइटम, बिल व ओपनिंग बैलेंस बिना डुप्लीकेट के ट्रांसफर करें।'
                  : 'Migrate parties, stock items, vouchers, and opening balances cleanly from Vyapar (.vyp), Tally XML & Excel.',
                lightBg: 'bg-sky-50/75 border-sky-200 hover:border-sky-400',
                darkBg: 'bg-sky-950/30 border-sky-800/70 hover:border-sky-500',
                iconBg: 'bg-gradient-to-br from-sky-500 to-cyan-600 text-white shadow-md shadow-sky-500/25',
                linkColor: isSiteDark ? 'text-sky-300 hover:text-sky-200' : 'text-sky-700 hover:text-sky-900',
                onExplore: () => navigateToPageSection('MODULES', { moduleGroup: 4 }),
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.key}
                  onClick={card.onExplore}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      card.onExplore();
                    }
                  }}
                  className={`group rounded-2xl border p-5 flex flex-col justify-between space-y-4 transition-all duration-200 hover:-translate-y-1 hover:shadow-xl cursor-pointer ${
                    isSiteDark ? card.darkBg : card.lightBg
                  }`}
                >
                  <div className="space-y-3">
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className={`text-base font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                      {card.title}
                    </h3>
                    <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {card.desc}
                    </p>
                  </div>
                  <div className={`inline-flex items-center gap-1 text-xs font-extrabold transition-transform group-hover:translate-x-0.5 ${card.linkColor}`}>
                    <span>{isHindi ? 'विस्तार से देखें →' : 'Explore →'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
      )}

      {/* SECTION 3 OF 5 (HOME): INTERACTIVE 12-INDUSTRY QUICK SELECTOR */}
      {activePageSection === 'HOME' && (
      <section
        className={`py-14 border-b transition-colors ${
          isSiteDark
            ? 'bg-slate-900 border-slate-800 text-slate-100'
            : 'bg-gradient-to-br from-indigo-50/70 via-white to-purple-50/60 border-indigo-100/80'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="text-center max-w-3xl mx-auto space-y-2.5">
            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold ${
              isSiteDark
                ? 'bg-purple-950/60 border-purple-800 text-purple-300'
                : 'bg-purple-50 border-purple-200 text-purple-700'
            }`}>
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? '12+ विशेष इंडस्ट्री प्रीसेट्स' : '12+ Tailor-Made Industry Presets'}</span>
            </div>
            <h2 className={`text-2xl sm:text-3xl font-extrabold [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
              {isHindi ? 'अपना व्यवसाय चुनें — विशेष ERP मॉड्यूल्स देखें' : 'Pick Your Business Category to Unlock Custom Modules'}
            </h2>
            <p className={`text-xs sm:text-sm ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
              {isHindi
                ? 'किसी भी इंडस्ट्री कार्ड पर क्लिक करें और सीधे उसके समर्पित बिलिंग, स्टॉक एवं कम्प्लायंस वर्कफ़्लो पर जाएँ।'
                : 'Click any business category below to jump straight to its pre-configured billing, stock, and compliance showcase.'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {industryShowcaseTabs.map((ind, idx) => {
              const Icon = ind.icon;
              const palette = [
                { badge: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/80 dark:text-indigo-300', border: 'hover:border-indigo-400 dark:hover:border-indigo-500' },
                { badge: 'bg-purple-100 text-purple-600 dark:bg-purple-950/80 dark:text-purple-300', border: 'hover:border-purple-400 dark:hover:border-purple-500' },
                { badge: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/80 dark:text-emerald-300', border: 'hover:border-emerald-400 dark:hover:border-emerald-500' },
                { badge: 'bg-amber-100 text-amber-600 dark:bg-amber-950/80 dark:text-amber-300', border: 'hover:border-amber-400 dark:hover:border-amber-500' },
                { badge: 'bg-sky-100 text-sky-600 dark:bg-sky-950/80 dark:text-sky-300', border: 'hover:border-sky-400 dark:hover:border-sky-500' },
              ][idx % 5];

              return (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => navigateToPageSection('INDUSTRIES', { industryTab: ind.id })}
                  className={`group p-3.5 rounded-2xl border text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg flex items-center gap-3 cursor-pointer ${
                    isSiteDark
                      ? `bg-slate-950/90 border-slate-800 ${palette.border}`
                      : `bg-white border-slate-200/90 shadow-xs ${palette.border}`
                  }`}
                >
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${palette.badge}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-extrabold truncate ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                      {ind.title}
                    </div>
                    <div className={`text-[11px] truncate ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {ind.subtitle}
                    </div>
                  </div>
                  <ChevronRight className={`w-3.5 h-3.5 shrink-0 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all ${isSiteDark ? 'text-slate-300' : 'text-slate-500'}`} />
                </button>
              );
            })}
          </div>
        </div>
      </section>
      )}

      {/* DEDICATED FEATURES VIEW: BUSINESS FINDER + LIVE ERP SCREEN CAROUSEL + INTERACTIVE WALKTHROUGH DEMO */}
      {activePageSection === 'FEATURES' && (
      <section
        className={`order-2 py-14 border-b transition-colors space-y-10 ${
          isSiteDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200/70'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          {/* Interactive Business Finder */}
          <div
            className={`text-left rounded-2xl border p-4 sm:p-6 shadow-md transition-colors ${
              isSiteDark
                ? 'bg-slate-900/95 border-slate-800 text-slate-100'
                : 'bg-white border-indigo-100 text-slate-900'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
              <div>
                <h2 className={`text-sm sm:text-base font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi
                    ? 'आप किस प्रकार का व्यवसाय चलाते हैं?'
                    : 'What Type of Business Do You Run?'}
                </h2>
                <p className={`text-xs ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {isHindi
                    ? 'अपना व्यवसाय चुनें — हम आपके लिए सही एडिशन और लॉन्च ऑफर सुझाएँगे।'
                    : 'Select your business type to unlock a tailored ERP edition, launch discount, and instant demo.'}
                </p>
              </div>
              <span className={`text-[11px] font-bold ${isSiteDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                {isHindi ? '1-क्लिक Vyapar (.vyp) व Tally XML इम्पोर्ट फ्री' : 'Free 1-Click Vyapar .vyp & Tally XML Import'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 mb-4" role="tablist" aria-label="Business type selector">
              {businessFinderOptions.map((opt) => {
                const Icon = opt.icon;
                const active = selectedBusinessFinder === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedBusinessFinder(opt.id)}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-gradient-to-r from-indigo-600 to-purple-600 border-indigo-600 text-white hv-keep-white shadow-sm'
                        : isSiteDark
                          ? 'bg-slate-950 border-slate-700 text-slate-200 hover:border-indigo-500'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/40'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white hv-keep-white' : 'text-indigo-500'}`} />
                    <span className="truncate">{isHindi ? opt.labelHi : opt.labelEn}</span>
                  </button>
                );
              })}
            </div>

            {(() => {
              const picked = businessFinderOptions.find((b) => b.id === selectedBusinessFinder) || businessFinderOptions[0];
              const highlights = isHindi ? picked.highlightsHi : picked.highlightsEn;
              return (
                <div
                  className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    isSiteDark
                      ? 'bg-slate-950/80 border-slate-800'
                      : 'bg-indigo-50/50 border-indigo-100'
                  }`}
                >
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`font-extrabold text-sm sm:text-base ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                        {isHindi ? picked.editionHi : picked.editionEn}
                      </span>
                      <span className={`text-xs font-mono font-bold tabular-nums ${isSiteDark ? 'text-indigo-300' : 'text-indigo-700'}`}>
                        · {isHindi ? picked.priceNoteHi : picked.priceNoteEn}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                        isSiteDark
                          ? 'bg-emerald-950/70 border-emerald-800 text-emerald-300'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      }`}>
                        {isHindi ? picked.discountBadgeHi : picked.discountBadgeEn}
                      </span>
                    </div>
                    <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {isHindi ? picked.summaryHi : picked.summaryEn}
                    </p>
                    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold ${isSiteDark ? 'text-slate-200' : 'text-slate-700'}`}>
                      {highlights.map((hl) => (
                        <span key={hl} className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${isSiteDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                          <span>{hl}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row lg:flex-col gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPlan(picked.recommendedPlan);
                        setShowCheckoutModal(true);
                      }}
                      className="px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white hv-keep-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer whitespace-nowrap"
                    >
                      <span>{isHindi ? 'ऑफर क्लेम करें →' : 'Claim Launch Offer →'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveIndustryTab(picked.industryTarget);
                        onLaunchDemo();
                      }}
                      className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                        isSiteDark
                          ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100'
                          : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
                      }`}
                    >
                      <Laptop className="w-3.5 h-3.5 text-indigo-500" />
                      <span>{isHindi ? 'टेलर्ड डेमो खोलें' : 'Launch Tailored Demo'}</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          <LiveErpCarousel
            isHindi={isHindi}
            isSiteDark={isSiteDark}
            onTryLiveDemo={onBackToErp || onLaunchDemo}
          />

          <div id="video-demo" className={`scroll-mt-24 border rounded-2xl p-5 sm:p-8 space-y-6 shadow-sm ${isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-indigo-100'}`}>
            <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-5 ${isSiteDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div>
                <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400 tracking-wide mb-1">
                  {isHindi ? 'इंटरैक्टिव प्रोडक्ट वॉकथ्रू' : 'Interactive Product Walkthrough'}
                </div>
                <h2 className={`text-xl sm:text-2xl font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? 'देखें Hisabveda ERP रोज़मर्रा के काम कैसे आसान बनाता है' : 'See How Hisabveda ERP Automates Daily Accounting'}
                </h2>
                <p className={`text-xs sm:text-sm mt-1 ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {isHindi
                    ? 'प्रत्येक प्रमुख मॉड्यूल के 5-चरणीय लाइव स्क्रीन प्रीव्यू को क्लिक करके देखें या कस्टम YouTube डेमो लिंक जोड़ें।'
                    : 'Click any module below to explore live HisabVeda ERP screen previews, or press Play to step through automatically.'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => {
                    setEmbedInputUrl(customVideoEmbedUrl);
                    setShowEmbedVideoModal(true);
                  }}
                  className={`text-xs font-bold px-3.5 py-2 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-sm border ${
                    isSiteDark
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  <Video className="w-4 h-4 text-indigo-500" />
                  <span>{customVideoEmbedUrl ? (isHindi ? 'YouTube वीडियो बदलें' : 'Change Video URL') : (isHindi ? '+ YouTube डेमो जोड़ें' : '+ Attach YouTube Video')}</span>
                </button>
              </div>
            </div>

            {/* Walkthrough Module Selector Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs font-bold">
              {(
                [
                  { id: 'BILLING', icon: Receipt, label: isHindi ? '1. GST इनवॉइस + UPI QR' : '1. GST Invoice + UPI QR' },
                  { id: 'AI_SCAN', icon: ScanLine, label: isHindi ? '2. मल्टी-पेज Tally PDF स्कैन' : '2. Tally PDF OCR Scanner' },
                  { id: 'INVENTORY', icon: Package, label: isHindi ? '3. स्टॉक व Actions ▾ टेबल' : '3. Stock & Actions ▾ Table' },
                  { id: 'BANK', icon: Landmark, label: isHindi ? '4. AI बैंक BRS मिलान' : '4. AI Bank Reconciliation' },
                  { id: 'GSTR', icon: ShieldCheck, label: isHindi ? '5. GSTR & ऑडिट डिफ़' : '5. GSTR & Audit Diff' },
                  { id: 'PAYROLL', icon: Users, label: isHindi ? '6. सैलरी पे स्लिप' : '6. Employee Pay Slip' }
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeVideoTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveVideoTab(tab.id);
                      setVideoStep(0);
                      setWalkthroughActionRow(null);
                      setIsPlayingVideo(true);
                    }}
                    className={`px-3.5 py-2 rounded-xl whitespace-nowrap shrink-0 transition-all flex items-center gap-2 cursor-pointer border ${
                      active
                        ? 'bg-indigo-600 text-white hv-keep-white border-indigo-600 shadow-sm'
                        : isSiteDark
                          ? 'bg-slate-800/80 text-slate-200 border-slate-700 hover:bg-slate-800'
                          : 'bg-white text-slate-700 hover:text-indigo-600 border-slate-200'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-white hv-keep-white' : 'text-indigo-500'}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* REAL ERP SCREEN PREVIEW FRAME (Always shows live realistic ERP screen — never an empty black box) */}
            <div className="relative rounded-2xl bg-[#0f172a] border border-slate-800 overflow-hidden min-h-[420px] flex flex-col justify-between p-4 sm:p-6 text-[#f1f5f9] shadow-xl">
              {customVideoEmbedUrl ? (
                <div className="w-full space-y-3">
                  <div className="flex items-center justify-between text-xs border-b border-slate-800 pb-3">
                    <span className="font-bold text-[#ffffff] flex items-center gap-2">
                      <Video className="w-4 h-4 text-[#a5b4fc]" />
                      {isHindi ? 'कस्टम YouTube वीडियो डेमो' : 'Official YouTube Demo Video'}
                    </span>
                    <button
                      onClick={() => setCustomVideoEmbedUrl('')}
                      className="text-[#f1f5f9] hover:text-[#ffffff] px-3 py-1 rounded-lg bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      {isHindi ? 'इंटरैक्टिव डेमो पर लौटें' : 'Switch to Interactive Walkthrough'}
                    </button>
                  </div>
                  <iframe
                    src={getEmbedUrl(customVideoEmbedUrl)}
                    title="Hisabveda ERP Video Demo"
                    className="w-full h-[360px] sm:h-[420px] rounded-xl border-0 bg-black"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <>
                  {/* Top Header Strip */}
                  <div className="flex flex-wrap items-center justify-between text-xs border-b border-slate-800 pb-3 gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[#a5b4fc] font-bold truncate">
                        {activeVideoTab === 'BILLING' && (isHindi ? 'स्क्रीन 1: A4 GST टैक्स इनवॉइस + डायनामिक UPI QR प्रिंट शीट' : 'Screen 1: GST Tax Invoice + Dynamic UPI QR Print Sheet')}
                        {activeVideoTab === 'AI_SCAN' && (isHindi ? 'स्क्रीन 2: AI मल्टी-पेज Tally PDF बिल OCR स्कैनर' : 'Screen 2: Multi-Page Tally PDF Bill OCR Scanner')}
                        {activeVideoTab === 'INVENTORY' && (isHindi ? 'स्क्रीन 3: मल्टी-कॉलम स्टॉक व Actions ▾ टेबल' : 'Screen 3: Multi-Column Stock & Actions ▾ Table')}
                        {activeVideoTab === 'BANK' && (isHindi ? 'स्क्रीन 4: AI बैंक स्टेटमेंट मिलान (BRS)' : 'Screen 4: AI Bank Statement Reconciliation (BRS)')}
                        {activeVideoTab === 'GSTR' && (isHindi ? 'स्क्रीन 5: GSTR-1/2B/3B व Before/After ऑडिट डिफ़' : 'Screen 5: GSTR-1/2B/3B & Before/After Audit Diff')}
                        {activeVideoTab === 'PAYROLL' && (isHindi ? 'स्क्रीन 6: कर्मचारी सैलरी पे स्लिप PDF प्रीव्यू' : 'Screen 6: Employee Salary Pay Slip Print Sheet')}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono tabular-nums text-[#6ee7b7] font-bold">
                        Step {videoStep + 1} / 5
                      </span>
                      <span className="hidden sm:flex items-center gap-1.5 text-[#cbd5e1]">
                        <Lock className="w-3.5 h-3.5 text-[#6ee7b7]" />
                        <span>{isHindi ? 'सैंपल डेटा' : 'Sample Data Preview'}</span>
                      </span>
                    </div>
                  </div>

                  {/* Active Walkthrough Step Caption Bar */}
                  <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-[#f8fafc] font-semibold">
                      {activeVideoTab === 'BILLING' && (
                        [
                          'Step 1: Customer & GSTIN auto-selected — CGST/SGST chosen by place of supply.',
                          'Step 2: ERP items & HSN codes added with automatic stock deduction.',
                          'Step 3: Taxable subtotal, discounts, CGST/SGST & round-off computed live.',
                          'Step 4: Amount-locked dynamic UPI QR printed right on the GST invoice.',
                          'Step 5: Share A4/Thermal PDF via WhatsApp & sync live across counters.'
                        ][videoStep]
                      )}
                      {activeVideoTab === 'AI_SCAN' && (
                        [
                          'Step 1: Upload multi-page Tally PDF or supplier invoice photo.',
                          'Step 2: AI reads Vendor Name, GSTIN, Invoice No & Invoice Date.',
                          'Step 3: Every line item, HSN code, qty, rate & GST % is mapped.',
                          'Step 4: Freight, packing charges & round-off matched to bill total.',
                          'Step 5: Click Post — Purchase Voucher, Stock Qty & ITC update instantly.'
                        ][videoStep]
                      )}
                      {activeVideoTab === 'INVENTORY' && (
                        [
                          'Step 1: Search any SKU, HSN code, salt composition, IMEI, or barcode.',
                          'Step 2: Low-stock reorder alerts highlight items needing restock.',
                          'Step 3: Real-time closing valuation tracks cost vs selling margins.',
                          'Step 4: Click Actions ▾ on any row for barcode print, adjust stock, or ledger.',
                          'Step 5: Changes reflect immediately in Sales Invoices, POS & Balance Sheet.'
                        ][videoStep]
                      )}
                      {activeVideoTab === 'BANK' && (
                        [
                          'Step 1: Upload HDFC/SBI/ICICI passbook statement (PDF or CSV).',
                          'Step 2: AI auto-matches NEFT/IMPS/UPI refs with recorded vouchers.',
                          'Step 3: Unmatched bank charges or receipts stand out for review.',
                          'Step 4: Post a 1-click Receipt/Payment voucher directly from bank line.',
                          'Step 5: Book Balance equals Bank Balance — audit-ready BRS report.'
                        ][videoStep]
                      )}
                      {activeVideoTab === 'GSTR' && (
                        [
                          'Step 1: GSTR-1 output liability compiled live from sales invoices.',
                          'Step 2: GSTR-2B purchase ITC matched supplier-by-supplier.',
                          'Step 3: Net GSTR-3B payable calculated with carried-forward ITC.',
                          'Step 4: MCA Rule 11(g) logs immutable Before (v1) vs After (v2) snapshots.',
                          'Step 5: Export portal-ready JSON & CA Audit Trail ZIP package.'
                        ][videoStep]
                      )}
                      {activeVideoTab === 'PAYROLL' && (
                        [
                          'Step 1: Mark daily employee attendance, paid leaves & overtime hours.',
                          'Step 2: Basic, HRA, conveyance & special allowances auto-calculated.',
                          'Step 3: Statutory PF, ESI, PT & salary advance deductions applied.',
                          'Step 4: Printable A4 Employee Salary Pay Slip generated in 1 click.',
                          'Step 5: Net Salary Payable & expense vouchers posted automatically.'
                        ][videoStep]
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setVideoStep((prev) => (prev > 0 ? prev - 1 : 4))}
                        className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-700 text-[#f1f5f9] border border-slate-700 text-[11px] font-bold cursor-pointer"
                      >
                        ← Prev
                      </button>
                      <button
                        type="button"
                        onClick={() => setVideoStep((prev) => (prev + 1) % 5)}
                        className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-[#ffffff] text-[11px] font-bold cursor-pointer"
                      >
                        Next →
                      </button>
                    </div>
                  </div>

                  {/* LIVE VISUAL ERP SCREEN STAGE */}
                  <div className="my-4 w-full">
                    {/* 1. GST INVOICE + UPI QR PRINT SHEET */}
                    {activeVideoTab === 'BILLING' && (() => {
                      const sampleInv = initialSampleData.invoices[0];
                      return (
                        <div className="bg-white text-slate-900 rounded-xl border border-slate-300 shadow-lg p-4 sm:p-5 space-y-3 max-w-4xl mx-auto">
                          <div className={`flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 rounded-lg px-2 py-1 transition-all ${videoStep === 0 ? 'ring-2 ring-indigo-500 bg-indigo-50/40' : ''}`}>
                            <div>
                              <div className="text-sm sm:text-base font-extrabold text-slate-900">{initialSampleData.company.name}</div>
                              <div className="text-[11px] text-slate-600 font-mono">GSTIN: {initialSampleData.company.gstin} · Bhopal, MP</div>
                              <div className="text-[11px] text-slate-700 mt-1">
                                <span className="font-bold">Bill To:</span> {sampleInv.partyName} · <span className="font-mono">{sampleInv.partyGstin}</span>
                              </div>
                            </div>
                            <div className="text-right font-mono text-[11px]">
                              <div className="text-xs font-extrabold text-indigo-700">TAX INVOICE · ORIGINAL</div>
                              <div className="font-bold text-slate-900 mt-0.5">{sampleInv.invoiceNumber}</div>
                              <div className="text-slate-600">Date: {sampleInv.date} · {sampleInv.status}</div>
                            </div>
                          </div>

                          <div className={`overflow-x-auto rounded-lg border border-slate-200 transition-all ${videoStep === 1 ? 'ring-2 ring-indigo-500' : ''}`}>
                            <table className="w-full text-left text-[11px]">
                              <thead className="bg-slate-100 text-slate-700">
                                <tr>
                                  <th className="px-2.5 py-2 font-bold">Item Description</th>
                                  <th className="px-2 py-2 font-bold">HSN/SAC</th>
                                  <th className="px-2 py-2 font-bold text-right">Qty</th>
                                  <th className="px-2 py-2 font-bold text-right">Rate</th>
                                  <th className="px-2 py-2 font-bold text-right">GST</th>
                                  <th className="px-2.5 py-2 font-bold text-right">Amount</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 text-slate-800">
                                {sampleInv.items.map((line) => (
                                  <tr key={line.id}>
                                    <td className="px-2.5 py-2 font-semibold">{line.itemName}</td>
                                    <td className="px-2 py-2 font-mono">{line.hsnSacCode}</td>
                                    <td className="px-2 py-2 font-mono tabular-nums text-right">{line.quantity} {line.unit}</td>
                                    <td className="px-2 py-2 font-mono tabular-nums text-right">{formatCurrency(line.rate)}</td>
                                    <td className="px-2 py-2 font-mono text-right">{line.taxRate}%</td>
                                    <td className="px-2.5 py-2 font-mono tabular-nums font-bold text-right">{formatCurrency(line.totalAmount)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1 items-center">
                            <div className={`sm:col-span-7 flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 bg-slate-50 transition-all ${videoStep === 3 ? 'ring-2 ring-emerald-500 bg-emerald-50/50' : ''}`}>
                              <div className="bg-white p-1.5 rounded border border-slate-200 shrink-0">
                                <QRCodeSVG value={`upi://pay?pa=hisabveda@upi&pn=HisabVedaInfotech&am=${sampleInv.grandTotal}&cu=INR`} size={58} />
                              </div>
                              <div className="text-[11px] leading-snug text-slate-700">
                                <div className="font-extrabold text-slate-900">Scan & Pay via Any UPI App</div>
                                <div>Amount locked to <span className="font-mono font-bold text-slate-900">{formatCurrency(sampleInv.grandTotal)}</span></div>
                                <div className="text-slate-600 font-mono text-[10px]">HDFC Bank · A/c {initialSampleData.company.accountNumber} · {initialSampleData.company.ifscCode}</div>
                              </div>
                            </div>
                            <div className={`sm:col-span-5 text-[11px] space-y-1 p-2.5 rounded-lg border border-slate-200 bg-slate-50 font-mono transition-all ${videoStep === 2 || videoStep === 4 ? 'ring-2 ring-indigo-500 bg-indigo-50/40' : ''}`}>
                              <div className="flex justify-between text-slate-700"><span>Taxable Subtotal</span><span className="tabular-nums">{formatCurrency(sampleInv.subtotal - sampleInv.totalDiscount)}</span></div>
                              <div className="flex justify-between text-slate-700"><span>CGST (9%)</span><span className="tabular-nums">{formatCurrency(sampleInv.cgstAmount)}</span></div>
                              <div className="flex justify-between text-slate-700"><span>SGST (9%)</span><span className="tabular-nums">{formatCurrency(sampleInv.sgstAmount)}</span></div>
                              <div className="flex justify-between font-extrabold text-xs text-slate-900 pt-1.5 border-t border-slate-300">
                                <span>Grand Total</span>
                                <span className="tabular-nums text-indigo-700">{formatCurrency(sampleInv.grandTotal)}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 2. MULTI-PAGE TALLY PDF BILL OCR SCANNER */}
                    {activeVideoTab === 'AI_SCAN' && (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 max-w-4xl mx-auto">
                        <div className="lg:col-span-5 bg-white text-slate-900 rounded-xl border border-slate-300 p-3.5 space-y-2.5 shadow-lg">
                          <div className="flex items-center justify-between text-[11px] border-b border-slate-200 pb-2">
                            <span className="font-bold flex items-center gap-1.5"><FileText className="w-3.5 h-3.5 text-rose-600" /> Tally_Purchase_Batch.pdf</span>
                            <span className="font-mono text-slate-600">Page {(videoStep % 3) + 1}/3</span>
                          </div>
                          <div className={`p-2 rounded border text-[11px] transition-all ${videoStep === 1 ? 'border-indigo-500 bg-indigo-50' : 'border-dashed border-slate-300 bg-slate-50'}`}>
                            <div className="font-extrabold">Cybernet Hardware Wholesalers</div>
                            <div className="font-mono text-[10px] text-slate-600">GSTIN: 07AABCC1122D1ZI · Bill #CHW/2025/482</div>
                          </div>
                          <div className={`space-y-1.5 text-[10px] p-2 rounded border transition-all ${videoStep === 2 ? 'border-emerald-500 bg-emerald-50' : 'border-dashed border-slate-300'}`}>
                            <div className="flex justify-between font-medium"><span>Smart POS Thermal Printer (844332)</span><span className="font-mono">10 × ₹4,200</span></div>
                            <div className="flex justify-between font-medium"><span>Barcode Scanner 2D (847160)</span><span className="font-mono">8 × ₹3,312</span></div>
                          </div>
                          <div className={`p-2 rounded border flex justify-between text-[11px] font-bold font-mono transition-all ${videoStep === 3 ? 'border-amber-500 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
                            <span>Total (Incl. 18% GST)</span><span className="text-indigo-700">₹ 80,830.00</span>
                          </div>
                        </div>

                        <div className="lg:col-span-7 bg-slate-900/90 border border-slate-700 rounded-xl p-4 space-y-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[#ffffff] flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-[#a5b4fc]" /> Extracted Purchase Draft</span>
                            <span className="text-[#6ee7b7] font-mono text-[11px] font-bold">GSTIN Valid · Matched</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                            <div className="bg-slate-950 border border-slate-700 rounded-lg p-2"><div className="text-[#cbd5e1] text-[10px]">Taxable</div><div className="font-bold text-[#ffffff]">₹ 68,500</div></div>
                            <div className="bg-slate-950 border border-slate-700 rounded-lg p-2"><div className="text-[#cbd5e1] text-[10px]">CGST + SGST</div><div className="font-bold text-[#6ee7b7]">₹ 12,330</div></div>
                            <div className="bg-slate-950 border border-slate-700 rounded-lg p-2"><div className="text-[#cbd5e1] text-[10px]">ITC Claim</div><div className="font-bold text-[#a5b4fc]">Eligible</div></div>
                          </div>
                          <div className="rounded-lg border border-slate-700 overflow-hidden text-[11px]">
                            <table className="w-full text-left">
                              <thead className="bg-slate-800 text-[#e2e8f0]">
                                <tr><th className="px-2.5 py-1.5">Item</th><th className="px-2 py-1.5">HSN</th><th className="px-2 py-1.5 text-right">Qty</th><th className="px-2.5 py-1.5 text-right">GST</th></tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800 text-[#f1f5f9]">
                                <tr><td className="px-2.5 py-1.5">Smart POS Thermal Printer</td><td className="px-2 py-1.5 font-mono">844332</td><td className="px-2 py-1.5 text-right font-mono">10 Pcs</td><td className="px-2.5 py-1.5 text-right font-mono">18%</td></tr>
                                <tr><td className="px-2.5 py-1.5">Barcode Scanner 2D Handheld</td><td className="px-2 py-1.5 font-mono">847160</td><td className="px-2 py-1.5 text-right font-mono">8 Pcs</td><td className="px-2.5 py-1.5 text-right font-mono">18%</td></tr>
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 3. MULTI-COLUMN STOCK & ACTIONS ▾ TABLE */}
                    {activeVideoTab === 'INVENTORY' && (
                      <div className="bg-white text-slate-900 rounded-xl border border-slate-300 overflow-hidden shadow-lg max-w-4xl mx-auto">
                        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-extrabold text-slate-900">Inventory & Stock Master · Actions ▾</span>
                          <div className="flex items-center gap-2 text-[11px] font-semibold">
                            <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">Reorder Alert: 1 SKU</span>
                            <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono">{initialSampleData.items.length} Active SKUs</span>
                          </div>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[11px] min-w-[580px]">
                            <thead className="bg-slate-100 text-slate-700">
                              <tr>
                                <th className="px-3 py-2 font-bold">Item Name</th>
                                <th className="px-2 py-2 font-bold">SKU / HSN</th>
                                <th className="px-2 py-2 font-bold text-right">Purchase</th>
                                <th className="px-2 py-2 font-bold text-right">Sale Price</th>
                                <th className="px-2 py-2 font-bold text-right">Stock</th>
                                <th className="px-3 py-2 font-bold text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {initialSampleData.items.slice(0, 4).map((item, idx) => {
                                const open = walkthroughActionRow === item.id || (walkthroughActionRow === null && videoStep === 3 && idx === 1);
                                return (
                                  <tr key={item.id} className={open ? 'bg-indigo-50/60' : 'hover:bg-slate-50'}>
                                    <td className="px-3 py-2 font-semibold text-slate-900">{item.name}</td>
                                    <td className="px-2 py-2 font-mono text-[10px] text-slate-600">{item.code} · {item.hsnSacCode}</td>
                                    <td className="px-2 py-2 font-mono tabular-nums text-right text-slate-700">{formatCurrency(item.purchasePrice)}</td>
                                    <td className="px-2 py-2 font-mono tabular-nums text-right font-bold text-slate-900">{formatCurrency(item.salesPrice)}</td>
                                    <td className={`px-2 py-2 font-mono tabular-nums text-right font-bold ${item.currentStock <= 15 ? 'text-amber-700' : 'text-emerald-700'}`}>
                                      {item.currentStock} {item.unit}
                                    </td>
                                    <td className="px-3 py-2 text-right relative">
                                      <button
                                        type="button"
                                        onClick={() => setWalkthroughActionRow(open ? '__none__' : item.id)}
                                        className="px-2 py-1 rounded border border-slate-300 bg-white text-[10px] font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <span>Actions</span>
                                        <ChevronDown className="w-3 h-3" />
                                      </button>
                                      {open && (
                                        <div className="absolute right-3 top-8 z-20 w-36 bg-white border border-slate-200 rounded-lg shadow-xl py-1 text-left text-[10px] text-slate-800">
                                          <div className="px-2.5 py-1 hover:bg-indigo-50 font-semibold">Print Barcode Label</div>
                                          <div className="px-2.5 py-1 hover:bg-indigo-50">Adjust Stock Qty</div>
                                          <div className="px-2.5 py-1 hover:bg-indigo-50">View Stock Ledger</div>
                                        </div>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* 4. AI BANK STATEMENT RECONCILIATION */}
                    {activeVideoTab === 'BANK' && (
                      <div className="space-y-3 max-w-4xl mx-auto">
                        <div className="grid grid-cols-3 gap-2.5 text-xs">
                          <div className="bg-slate-900 border border-slate-700 rounded-xl p-3">
                            <div className="text-[10px] text-[#cbd5e1]">Book Balance (HDFC)</div>
                            <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#ffffff]">₹ 4,85,020.00</div>
                          </div>
                          <div className="bg-slate-900 border border-slate-700 rounded-xl p-3">
                            <div className="text-[10px] text-[#cbd5e1]">Bank Statement Balance</div>
                            <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#6ee7b7]">₹ 4,85,020.00</div>
                          </div>
                          <div className="bg-emerald-950/60 border border-emerald-700 rounded-xl p-3">
                            <div className="text-[10px] text-[#6ee7b7]">Reconciliation Diff</div>
                            <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#ffffff]">₹ 0.00 · Matched</div>
                          </div>
                        </div>

                        <div className="bg-white text-slate-900 rounded-xl border border-slate-300 overflow-hidden shadow-lg">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-slate-100 text-slate-700">
                              <tr>
                                <th className="px-3 py-2 font-bold">Date</th>
                                <th className="px-3 py-2 font-bold">Bank Narration / UTR</th>
                                <th className="px-2 py-2 font-bold text-right">Amount</th>
                                <th className="px-3 py-2 font-bold text-right">BRS Match</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              <tr className={videoStep === 1 ? 'bg-emerald-50' : ''}>
                                <td className="px-3 py-2 font-mono">12 Jul 2026</td>
                                <td className="px-3 py-2 font-semibold">IMPS/HDFC998877 · Metro Retail Mart</td>
                                <td className="px-2 py-2 font-mono tabular-nums text-right text-emerald-700 font-bold">+ ₹1,05,020</td>
                                <td className="px-3 py-2 text-right font-bold text-emerald-700">Matched · RCT/001</td>
                              </tr>
                              <tr className={videoStep === 2 ? 'bg-emerald-50' : ''}>
                                <td className="px-3 py-2 font-mono">15 Jul 2026</td>
                                <td className="px-3 py-2 font-semibold">UPI/9988776655 · Cybernet Hardware</td>
                                <td className="px-2 py-2 font-mono tabular-nums text-right text-rose-700 font-bold">- ₹25,000</td>
                                <td className="px-3 py-2 text-right font-bold text-emerald-700">Matched · PAY/001</td>
                              </tr>
                              <tr className={videoStep === 3 ? 'bg-amber-50' : ''}>
                                <td className="px-3 py-2 font-mono">20 Jul 2026</td>
                                <td className="px-3 py-2 font-semibold">NETB-RENT-JUL · Office Rent Expense</td>
                                <td className="px-2 py-2 font-mono tabular-nums text-right text-rose-700 font-bold">- ₹45,000</td>
                                <td className="px-3 py-2 text-right font-bold text-amber-700">1-Click Post Voucher</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* 5. GSTR-1/2B/3B & BEFORE/AFTER AUDIT DIFF */}
                    {activeVideoTab === 'GSTR' && (
                      <div className="space-y-3 max-w-4xl mx-auto">
                        <div className="grid grid-cols-3 gap-2.5 text-xs">
                          <div className="bg-slate-900 border border-slate-700 rounded-xl p-3">
                            <div className="text-[10px] text-[#cbd5e1]">GSTR-1 Output Tax</div>
                            <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#ffffff]">₹ 27,270.00</div>
                          </div>
                          <div className="bg-slate-900 border border-slate-700 rounded-xl p-3">
                            <div className="text-[10px] text-[#cbd5e1]">GSTR-2B ITC Matched</div>
                            <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#6ee7b7]">₹ 53,000.00</div>
                          </div>
                          <div className="bg-slate-900 border border-slate-700 rounded-xl p-3">
                            <div className="text-[10px] text-[#cbd5e1]">GSTR-3B Net Payable</div>
                            <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-[#7dd3fc]">₹ 0.00 (ITC)</div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="rounded-xl bg-rose-950/50 border border-rose-800 p-3.5 space-y-1.5 text-[11px] font-mono">
                            <div className="flex justify-between text-[#fda4af] font-extrabold">
                              <span>Before Revision (v1)</span><span>INV/2025/002</span>
                            </div>
                            <div className="flex justify-between text-[#f1f5f9]"><span>Taxable Value:</span><span className="line-through">₹ 28,000.00</span></div>
                            <div className="flex justify-between text-[#f1f5f9]"><span>IGST (18%):</span><span className="line-through">₹ 5,040.00</span></div>
                            <div className="flex justify-between font-bold text-[#ffffff] pt-1 border-t border-rose-800"><span>Grand Total:</span><span className="line-through">₹ 33,040.00</span></div>
                          </div>
                          <div className="rounded-xl bg-emerald-950/50 border border-emerald-800 p-3.5 space-y-1.5 text-[11px] font-mono">
                            <div className="flex justify-between text-[#6ee7b7] font-extrabold">
                              <span>After Revision (v2 · Active)</span><span>MCA 11(g) Logged</span>
                            </div>
                            <div className="flex justify-between text-[#f1f5f9]"><span>Taxable Value:</span><span className="font-bold text-[#6ee7b7]">₹ 31,000.00</span></div>
                            <div className="flex justify-between text-[#f1f5f9]"><span>IGST (18%):</span><span className="font-bold text-[#6ee7b7]">₹ 5,580.00</span></div>
                            <div className="flex justify-between font-bold text-[#ffffff] pt-1 border-t border-emerald-800"><span>Grand Total:</span><span className="text-[#6ee7b7]">₹ 36,580.00</span></div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 6. EMPLOYEE SALARY PAY SLIP */}
                    {activeVideoTab === 'PAYROLL' && (
                      <div className="bg-white text-slate-900 rounded-xl border border-slate-300 shadow-lg p-4 sm:p-5 max-w-3xl mx-auto space-y-3 text-[11px]">
                        <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-200">
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">{initialSampleData.company.name}</div>
                            <div className="text-[10px] text-slate-600">Salary Pay Slip · June 2025</div>
                          </div>
                          <div className="text-right font-mono text-[10px] text-slate-700">
                            <div className="font-bold text-slate-900">Rajesh Kumar · EMP-004</div>
                            <div>Senior Accountant · 26 / 26 Days Present</div>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="rounded-lg border border-slate-200 p-2.5 space-y-1">
                            <div className="font-extrabold text-emerald-700 border-b border-slate-100 pb-1">Earnings</div>
                            <div className="flex justify-between"><span>Basic Salary</span><span className="font-mono tabular-nums">₹ 25,000</span></div>
                            <div className="flex justify-between"><span>House Rent (HRA)</span><span className="font-mono tabular-nums">₹ 8,000</span></div>
                            <div className="flex justify-between"><span>Overtime Pay</span><span className="font-mono tabular-nums">₹ 3,500</span></div>
                            <div className="flex justify-between font-bold pt-1 border-t border-slate-200"><span>Gross Earnings</span><span className="font-mono tabular-nums">₹ 36,500</span></div>
                          </div>
                          <div className="rounded-lg border border-slate-200 p-2.5 space-y-1">
                            <div className="font-extrabold text-rose-700 border-b border-slate-100 pb-1">Deductions</div>
                            <div className="flex justify-between"><span>Employee PF (12%)</span><span className="font-mono tabular-nums">₹ 1,800</span></div>
                            <div className="flex justify-between"><span>Professional Tax (PT)</span><span className="font-mono tabular-nums">₹ 200</span></div>
                            <div className="flex justify-between"><span>Advance Adjusted</span><span className="font-mono tabular-nums">₹ 1,000</span></div>
                            <div className="flex justify-between font-bold pt-1 border-t border-slate-200"><span>Total Deductions</span><span className="font-mono tabular-nums">₹ 3,000</span></div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between bg-indigo-50 border border-indigo-200 rounded-lg px-3.5 py-2.5">
                          <span className="font-bold text-slate-800">Net Take-Home Pay (HDFC NEFT)</span>
                          <span className="text-base font-extrabold font-mono tabular-nums text-indigo-700">₹ 33,500.00</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Controls Bar */}
                  <div className="flex flex-wrap items-center justify-between text-xs border-t border-slate-800 pt-3 gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setIsPlayingVideo(!isPlayingVideo)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-[#f1f5f9] hover:bg-slate-700 cursor-pointer flex items-center gap-1.5 font-semibold"
                        aria-label={isPlayingVideo ? 'Pause walkthrough' : 'Play walkthrough'}
                      >
                        {isPlayingVideo ? <Pause className="w-3.5 h-3.5 text-[#fcd34d]" /> : <Play className="w-3.5 h-3.5 text-[#a5b4fc]" />}
                        <span>{isPlayingVideo ? 'Pause' : 'Auto-Play'}</span>
                      </button>
                      <div className="flex items-center gap-1.5">
                        {[0, 1, 2, 3, 4].map((step) => (
                          <button
                            key={step}
                            type="button"
                            onClick={() => setVideoStep(step)}
                            aria-label={`Step ${step + 1}`}
                            className={`w-2.5 h-2.5 rounded-full transition cursor-pointer ${
                              videoStep === step ? 'bg-indigo-400 scale-125' : 'bg-slate-600'
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex-1 max-w-xs bg-slate-800 h-1.5 rounded-full overflow-hidden hidden sm:block">
                      <div
                        className="h-full bg-indigo-500 transition-all duration-300"
                        style={{ width: `${((videoStep + 1) / 5) * 100}%` }}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setVideoSpeed((prev) => (prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1))}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-[#f1f5f9] rounded-lg border border-slate-700 text-xs font-mono cursor-pointer"
                      >
                        {videoSpeed}x
                      </button>
                      <button
                        type="button"
                        onClick={onLaunchDemo}
                        className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-[#ffffff] font-bold rounded-xl text-xs transition cursor-pointer whitespace-nowrap"
                      >
                        {isHindi ? 'असली सॉफ़्टवेयर खोलें →' : 'Launch Live App →'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
      )}

      {/* CORE FEATURES SECTION (Dedicated FEATURES view) */}
      {activePageSection === 'FEATURES' && (
      <section id="features" className={`order-1 scroll-mt-24 py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-gradient-to-br from-indigo-50/40 via-white to-purple-50/30 border-slate-200/70'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto space-y-2 mb-12">
            <div className="text-xs font-bold tracking-wider text-indigo-600 dark:text-indigo-400 uppercase">
              {isHindi ? 'मुख्य विशेषताएँ' : 'Core Capabilities'}
            </div>
            <h2 className={`text-2xl sm:text-4xl font-extrabold [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
              {isHindi ? 'हर वह आधुनिक सुविधा जो आपके व्यापार व एकाउंटिंग को तेज़ बनाए' : 'Built With Real Automation, GST Accuracy & Data Privacy'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featureCards.map((ft) => {
              const Icon = ft.icon;
              return (
                <div
                  key={ft.num}
                  className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
                >
                  <div className="flex items-center justify-between">
                    <div className={`w-11 h-11 rounded-xl border flex items-center justify-center ${ft.accent}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-400 tabular-nums">{ft.num}</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">{ft.title}</h3>
                  <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed">{ft.desc}</p>
                </div>
              );
            })}
          </div>

          {/* INTERACTIVE EXPANDABLE FEATURE ACCORDION ("Built for Indian Businesses & CAs") */}
          <div className="mt-12 pt-10 border-t border-slate-200/80 dark:border-slate-800 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
              <div>
                <div className={`text-xs font-bold tracking-wider uppercase ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
                  {isHindi ? 'इंटरैक्टिव वर्कफ़्लो एक्सप्लोरर' : 'Interactive Workflow Explorer'}
                </div>
                <h3 className={`text-xl sm:text-3xl font-extrabold mt-0.5 [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? 'भारतीय व्यापारियों व CAs के लिए निर्मित' : 'Built for Indian Businesses & CAs'}
                </h3>
              </div>
              <p className={`text-xs sm:text-sm max-w-md ${isSiteDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {isHindi
                  ? 'प्रत्येक मुख्य स्तंभ पर क्लिक करें और देखें कि HisabVeda ERP दैनिक कार्यप्रवाह को कैसे सरल बनाता है।'
                  : 'Click any capability pillar below to expand step-by-step live workflow details.'}
              </p>
            </div>

            <div className="space-y-3">
              {[
                {
                  num: '01.',
                  icon: Receipt,
                  title: isHindi ? '1-क्लिक GSTIN ऑटो-फिल, GST बिलिंग & E-Way Bill' : '1-Click GSTIN Auto-Fill, GST Billing & E-Way Bill',
                  summary: isHindi ? 'सेकंडों में A4, हाफ-पेज और थर्मल 80mm इनवॉइस बनाएँ' : 'Create compliant B2B/B2C invoices with automatic place-of-supply tax split',
                  steps: isHindi
                    ? ['ग्राहक का 15-अंकीय GSTIN दर्ज करते ही व्यापार का नाम, राज्य और पिनकोड स्वतः भरें।', 'B2B (Regular), B2C (Unregistered), Composition या SEZ टैक्स टाइप एक क्लिक में चुनें।', 'डायनामिक अमाउंट-लॉक्ड UPI QR कोड प्रिंट करें और ₹50,000+ बिलों का E-Way JSON एक्सपोर्ट करें।']
                    : ['Enter a 15-digit GSTIN to auto-populate party legal name, state code, and CGST/SGST vs IGST split.', 'Switch seamlessly between Regular (B2B), Unregistered (B2C), Composition, or SEZ registration types.', 'Print A4, Half-Page, or 80mm Thermal receipts with amount-locked UPI QR and export 1-click E-Way Bill JSON.'],
                  actionLabel: isHindi ? 'इनवॉइस डेमो चलाएँ' : 'Try Billing in Live App',
                  onAction: onLaunchDemo,
                },
                {
                  num: '02.',
                  icon: ScanLine,
                  title: isHindi ? 'AI मल्टी-पेज Tally PDF बिल OCR स्कैनर' : 'AI Multi-Page Tally PDF OCR & Purchase Scanner',
                  summary: isHindi ? 'सप्लायर बिल की PDF या फोटो से सभी आइटम, HSN व टैक्स ऑटो-रीड करें' : 'Extract every line item, HSN code, rate, freight & GST breakup across all PDF pages',
                  steps: isHindi
                    ? ['मल्टी-पेज Tally PDF या सप्लायर बिल की फोटो सीधे Purchase स्क्रीन में अपलोड करें।', 'AI स्वतः वेंडर GSTIN, आइटम नाम, HSN, 0%/5%/12%/18%/28% GST और राउंड-ऑफ पढ़ता है।', 'सेव करते ही स्टॉक इन्वेंटरी, सप्लायर लेजर और GSTR-2B परचेज रजिस्टर अपडेट हो जाते हैं।']
                    : ['Upload dense multi-page Tally PDFs or supplier invoice photos straight into Purchase Import.', 'Smart OCR extracts vendor GSTIN, HSN codes, 0%–28% GST slabs, freight/hamali charges, and round-off.', 'Posting updates stock inventory, supplier payables, and GSTR-2B input credit automatically.'],
                  actionLabel: isHindi ? 'AI स्कैन प्रीव्यू देखें' : 'Watch AI Scanner Demo',
                  onAction: () => {
                    setActiveVideoTab('AI_SCAN');
                    scrollToMarketingSection('video-demo');
                  },
                },
                {
                  num: '03.',
                  icon: Landmark,
                  title: isHindi ? '89-पेज बैंक स्टेटमेंट पार्सर & ऑटो BRS मिलान' : '89-Page Bank Statement Parser & Auto BRS Matching',
                  summary: isHindi ? 'HDFC, SBI, ICICI या किसी भी बैंक PDF/CSV का तुरंत मिलान' : 'Parse large PDF/CSV passbooks and reconcile NEFT/UPI/IMPS entries cleanly',
                  steps: isHindi
                    ? ['बड़ी से बड़ी बैंक PDF/CSV स्टेटमेंट अपलोड करें — सभी डेबिट/क्रेडिट लाइनें साफ़ पार्स होती हैं।', 'एक ही कंपनी के कैश/बैंक इंटर-अकाउंट ट्रांसफर (Contra) को अलग से हाइलाइट करता है।', 'मिलान न हुई एंट्री से 1-क्लिक में Receipt, Payment या Contra वाउचर पोस्ट करें।']
                    : ['Upload multi-page HDFC, SBI, ICICI, or PSU bank CSV/PDF statements without manual typing.', 'Clearly flags Cash/Bank inter-account transfers (Contra) alongside party receipts and vendor payouts.', 'Post missing Receipt/Payment vouchers in 1 click so Book Balance matches Bank Balance to the rupee.'],
                  actionLabel: isHindi ? 'बैंक BRS मॉड्यूल देखें' : 'Explore Bank BRS Module',
                  onAction: () => navigateToPageSection('MODULES', { moduleGroup: 2 }),
                },
                {
                  num: '04.',
                  icon: ShieldCheck,
                  title: isHindi ? 'Tally XML, Vyapar (.vyp) इम्पोर्ट & MCA Rule 11(g) ऑडिट' : 'Tally XML, Vyapar (.vyp) Import & MCA Rule 11(g) Audit',
                  summary: isHindi ? 'ज़ीरो डेटा लॉक-इन के साथ 3-Way CA ऑडिट तैयारी' : 'Migrate effortlessly from legacy apps and stay 100% compliant for statutory audits',
                  steps: isHindi
                    ? ['Vyapar (.vyp) बैकअप या TallyPrime XML से पार्टियाँ, आइटम व ओपनिंग बैलेंस बिना डुप्लीकेट के इम्पोर्ट करें।', 'MCA Rule 11(g) के अनुसार हर वाउचर एडिट का Before (v1) vs After (v2) Diff लॉग सुरक्षित रहता है।', 'CA को रीड-ओनली ऑडिटर पोर्टल, 7-शीट Excel Audit ZIP या Tally XML तुरंत साझा करें।']
                    : ['Import parties, stock items, Cess/ITC ledgers, and opening balances cleanly from Vyapar (.vyp) or Tally XML.', 'Every voucher revision stores immutable Before (v1) vs After (v2) diffs aligned with MCA Rule 11(g).', 'Deliver clean Tally XML, 7-workbook Excel Audit Packs, or Read-Only CA Viewer access in seconds.'],
                  actionLabel: isHindi ? 'CA ऑडिटर मोड खोलें' : 'Open CA Auditor Mode',
                  onAction: onOpenCaAuditorMode || onLaunchDemo,
                },
                {
                  num: '05.',
                  icon: Cloud,
                  title: isHindi ? 'क्लाउड मल्टी-काउंटर सिंक या 100% प्राइवेट लोकल मोड' : 'Cloud Multi-Counter Sync or 100% Private Local Mode',
                  summary: isHindi ? 'अपनी सुविधा के अनुसार ऑनलाइन टीम सिंक या ऑफ़लाइन PC स्टोरेज चुनें' : 'Switch anytime between real-time multi-counter sync and zero-cloud device storage',
                  steps: isHindi
                    ? ['काउंटर 1, काउंटर 2 और मोबाइल PWA (Android/iOS) पर लाइव बिलिंग व स्टॉक सिंक चलाएँ।', 'पसंद न होने पर 1-क्लिक में Personal Device Local Mode चुनें — डेटा केवल आपके PC पर रहेगा।', 'Windows Desktop (.zip) में 30-दिन का ऑटो बैकअप रोटेशन और AES-256 लाइसेंस सुरक्षा शामिल है।']
                    : ['Sync Counter 1, Counter 2, and owner Mobile PWA live with strict tenant-isolated security.', 'Switch anytime to Personal Device Local Mode so accounting data never leaves your local PC.', 'Windows Desktop (.zip) adds permanent disk storage and automatic 30-day daily backup rotation.'],
                  actionLabel: isHindi ? 'डेस्कटॉप ऐप इंस्टॉल करें' : 'Install Desktop App',
                  onAction: () => handleTriggerDownloadClick(),
                },
              ].map((pillar, idx) => {
                const Icon = pillar.icon;
                const isOpen = activeAccordionIdx === idx;
                return (
                  <div
                    key={pillar.num}
                    className={`rounded-2xl border transition-all overflow-hidden ${
                      isOpen
                        ? isSiteDark
                          ? 'bg-slate-900 border-indigo-500/70 shadow-md'
                          : 'bg-white border-indigo-300 shadow-md'
                        : isSiteDark
                          ? 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                          : 'bg-slate-50 border-slate-200 hover:border-indigo-200'
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setActiveAccordionIdx(isOpen ? -1 : idx)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                            isOpen
                              ? 'bg-indigo-600 border-indigo-600 text-white hv-keep-white'
                              : isSiteDark
                                ? 'bg-slate-950 border-slate-800 text-indigo-400'
                                : 'bg-white border-slate-200 text-indigo-600'
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold text-indigo-500 tabular-nums">{pillar.num}</span>
                            <h4 className={`text-sm sm:text-base font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                              {pillar.title}
                            </h4>
                          </div>
                          <p className={`text-xs mt-0.5 truncate ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {pillar.summary}
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-5 h-5 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-indigo-500' : isSiteDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      />
                    </button>

                    {isOpen && (
                      <div className={`px-5 pb-5 pt-2 border-t space-y-3 ${isSiteDark ? 'border-slate-800' : 'border-slate-100'}`}>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {pillar.steps.map((stepText, sIdx) => (
                            <div
                              key={sIdx}
                              className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2.5 ${
                                isSiteDark
                                  ? 'bg-slate-950 border-slate-800 text-slate-200'
                                  : 'bg-slate-50 border-slate-200/80 text-slate-700'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                              <span>{stepText}</span>
                            </div>
                          ))}
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={pillar.onAction}
                            className={`text-xs font-bold inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border transition cursor-pointer ${
                              isSiteDark
                                ? 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-indigo-300'
                                : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700'
                            }`}
                          >
                            <span>{pillar.actionLabel}</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* NEW ENTERPRISE COMPLIANCE & AI HIGHLIGHTS */}
          <div id="mca-audit" className="scroll-mt-24 mt-10 pt-10 border-t border-slate-200/80">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
              <div>
                <div className="text-xs font-bold tracking-wider text-emerald-700 uppercase">
                  {isHindi ? 'नए एंटरप्राइज़ एवं ऑडिट फ़ीचर्स' : 'New Enterprise & Audit Highlights'}
                </div>
                <h3 className="text-lg sm:text-2xl font-extrabold text-slate-900 mt-0.5 [text-wrap:balance]">
                  {isHindi
                    ? 'MCA ऑडिट अनुपालन, डेटा रिकवरी और AI ऑटोमेशन के लिए तैयार'
                    : 'Built for MCA Audit Compliance, Zero-Loss Recovery & Smart Automation'}
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 hover:border-indigo-300 hover:shadow-sm transition-all space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-white border border-indigo-200 text-indigo-600 flex items-center justify-center">
                  <History className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  {isHindi ? 'MCA ऑडिट ट्रेल & Diff इंस्पेक्टर' : 'MCA Audit Trail & Before/After Diff Inspector'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'हर बिक्री, खरीद व वाउचर के हर बदलाव का अपरिवर्तनीय वर्ज़न इतिहास (v1, v2...) और साइड-बाय-साइड Before vs After तुलना देखें।'
                    : 'Immutable version history (v1, v2...) for every invoice, bill, and voucher with side-by-side Before vs. After field-level diff highlights.'}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 hover:border-rose-300 hover:shadow-sm transition-all space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-white border border-rose-200 text-rose-600 flex items-center justify-center">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  {isHindi ? 'सॉफ्ट-डिलीट रिस्टोर वॉल्ट' : 'Soft-Delete Restore Vault'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'गलती से डिलीट हुआ कोई भी बिल या वाउचर हमेशा सुरक्षित रहता है — क्लाउड सिंक के साथ रिसाइकिल वॉल्ट से एडमिन 1-क्लिक में रिस्टोर करें।'
                    : 'Deleted entries never vanish. Every soft-deleted record stays protected in an Admin Recycle Vault synced across Cloud for 1-click audit & restore.'}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 hover:border-emerald-300 hover:shadow-sm transition-all space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-white border border-emerald-200 text-emerald-600 flex items-center justify-center">
                  <ScanLine className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  {isHindi ? 'AI मल्टी-पेज Tally PDF OCR' : 'AI Multi-Page Tally PDF OCR'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'मल्टी-पेज Tally एक्सपोर्ट PDF या लंबे सप्लायर बिल अपलोड करें — इंटेलिजेंट OCR हर पृष्ठ से आइटम, HSN, GST और राउंड-ऑफ स्वतः पढ़ता है।'
                    : 'Drop multi-page Tally export PDFs or dense supplier bills to extract every line item, HSN code, GST breakup, and party detail across all pages.'}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 hover:border-amber-300 hover:shadow-sm transition-all space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-white border border-amber-200 text-amber-600 flex items-center justify-center">
                  <BadgeCheck className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  {isHindi ? 'सत्यापित CA ऑडिटर रीड-ओनली पोर्टल' : 'Verified CA Auditor Read-Only Portal'}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'अनिवार्य CA/ऑडिटर पहचान सत्यापन के साथ सुरक्षित रीड-ओनली पोर्टल — हर सेशन लॉग में ऑडिटर नाम, फ़र्म और ICAI विवरण दर्ज होता है।'
                    : 'Mandatory auditor identity verification gates client .hvbackup access—every session log and export carries verified auditor & firm credentials.'}
                </p>
              </div>
            </div>
          </div>

          {/* 3-WAY CA AUDIT READY ARCHITECTURE */}
          <div className="mt-14 pt-12 border-t border-slate-200/80 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <div className="text-xs font-bold tracking-wider text-indigo-600 uppercase">
                  {isHindi ? 'चार्टर्ड अकाउंटेंट (CA) एवं ऑडिट सिस्टम' : '3-Way CA Audit Ready'}
                </div>
                <h3 className="text-xl sm:text-3xl font-extrabold text-slate-900 [text-wrap:balance]">
                  {isHindi
                    ? 'हमारे "3-Way CA Audit Ready" सिस्टम के साथ हर ऑडिट 100% तैयार'
                    : 'Every Book Ready for Your Chartered Accountant in Three Clean Workflows'}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'अपनी अकाउंटिंग बुक्स बिना डेटा कॉपी या मैनुअल टाइपिंग के सीधे Tally XML, पूरा Excel Audit Pack (.zip) या फ्री CA Auditor Read-Only Viewer में साझा करें।'
                    : 'Share clean client books with zero manual re-entry using standard TallyPrime XML, structured Excel audit packs, or our zero-license Read-Only Viewer.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenCaAuditorMode || onLaunchDemo}
                className="w-full sm:w-auto px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-2 whitespace-normal text-center leading-snug break-words self-start lg:self-auto cursor-pointer"
              >
                <Eye className="w-4 h-4 shrink-0" />
                <span>
                  {isHindi ? 'फ्री CA Auditor Viewer खोलें' : 'Open Free CA Auditor Viewer'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="p-4 sm:p-6 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-indigo-600 flex items-center justify-center">
                    <FileCode2 className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-400 tabular-nums">01.</span>
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    {isHindi ? 'वन-क्लिक Tally XML एक्सपोर्ट' : 'One-Click Tally XML Export'}
                  </h4>
                  <div className="text-xs font-medium text-indigo-700 mt-0.5">
                    {isHindi ? 'TallyPrime एवं Tally.ERP 9 के साथ 100% संगत' : 'Compatible with TallyPrime & Tally.ERP 9'}
                  </div>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'मानक ENVELOPE XML प्रारूप में सभी लेजर मास्टर, GSTIN विवरण, टैक्स लेजर और संतुलित वाउचर (Sales, Purchase, Receipt, Payment, Contra, Journal) तुरंत एक्सपोर्ट करें।'
                    : 'Generates valid standard XML Masters and balanced Vouchers (Sales, Purchase, Receipt, Payment, Contra, Journal, Notes) with party GSTIN and CGST/SGST/IGST ledgers.'}
                </p>
              </div>

              <div className="p-4 sm:p-6 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-emerald-600 flex items-center justify-center">
                    <FileArchive className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-400 tabular-nums">02.</span>
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    {isHindi ? 'संपूर्ण CA Audit Excel Pack (.zip)' : 'Complete CA Audit Excel Pack (.zip)'}
                  </h4>
                  <div className="text-xs font-medium text-emerald-700 mt-0.5">
                    {isHindi ? 'Trial Balance, P&L, Balance Sheet व GST रजिस्टर' : 'Trial Balance, P&L, Balance Sheet & GST Registers'}
                  </div>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'एक क्लिक में 7 साफ़ टैबुलर .xlsx वर्कबुक (Trial Balance, Trading & P&L, Balance Sheet, GSTR-1, GSTR-2 Purchase, Day Book और Cash/Bank Book) की .zip फ़ाइल प्राप्त करें।'
                    : 'Downloads a single .zip archive containing 7 pure-numeric .xlsx workbooks: Trial Balance, P&L, Balance Sheet, GSTR-1, GSTR-2 Purchase, Day Book, and Cash & Bank Book.'}
                </p>
              </div>

              <div className="p-4 sm:p-6 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-amber-600 flex items-center justify-center">
                    <Eye className="w-5 h-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-400 tabular-nums">03.</span>
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900">
                    {isHindi ? 'सत्यापित CA ऑडिटर रीड-ओनली पोर्टल' : 'Verified CA Auditor Read-Only Portal'}
                  </h4>
                  <div className="text-xs font-medium text-amber-700 mt-0.5">
                    {isHindi ? 'पहचान सत्यापन के साथ रीड-ओनली व्यूअर — बिना लाइसेंस' : 'Identity-Verified Read-Only Viewer — No License Required'}
                  </div>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'CA अनिवार्य पहचान सत्यापन पूरा कर बिना लाइसेंस किसी भी क्लाइंट की .hvbackup फ़ाइल सुरक्षित रीड-ओनली मोड में खोल सकते हैं और पूर्ण ऑडिट ट्रेल के साथ Tally XML या Excel एक्सपोर्ट कर सकते हैं।'
                    : 'Chartered Accountants verify their identity once to open any client .hvbackup or database file with zero license key, inspect books & MCA Audit Trail read-only, and export Tally XML or Excel.'}
                </p>
              </div>
            </div>
          </div>

          {/* EXTRA BUILT-IN SPECIALTIES */}
          <div className="mt-14 pt-12 border-t border-slate-200/80 space-y-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <div className="text-xs font-bold tracking-wider text-emerald-700 uppercase">
                  {isHindi ? 'सॉफ़्टवेयर की अन्य प्रमुख खासियतें' : 'Built-In Productivity Tools'}
                </div>
                <h3 className="text-xl sm:text-3xl font-extrabold text-slate-900 mt-1 [text-wrap:balance]">
                  {isHindi ? 'तेज़ एकाउंटिंग व आसान माइग्रेशन के लिए खास स्मार्ट टूल्स' : 'Included Workflow Accelerators at Zero Extra Cost'}
                </h3>
              </div>
              <p className="text-sm text-slate-600 max-w-md">
                {isHindi
                  ? 'अन्य सॉफ़्टवेयर में जिनके लिए अलग से ऐड-ऑन या पैसे देने पड़ते हैं, वे सभी सुविधाएँ पहले से ही Hisabveda ERP में शामिल हैं।'
                  : 'Capabilities that legacy tools charge extra add-ons for come pre-built inside every Hisabveda ERP workspace.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 hover:shadow-sm transition-all">
                <div className="flex items-center gap-2.5 text-slate-900 font-bold text-sm">
                  <Keyboard className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>{isHindi ? 'तेज़ F5–F7 शॉर्टकट्स & ग्लोबल सर्च' : 'Fast F5–F7 Keys & Global Search'}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'अकाउंटेंट्स की रफ़्तार के लिए F5 (Payment), F6 (Receipt), F7 (Journal) शॉर्टकट और हेडर में इंस्टेंट ग्लोबल सर्च — कोई भी बिल या पार्टी तुरंत खोलें।'
                    : 'Speed through daily entries using classic F5/F6/F7 voucher keys and a global instant search bar to jump to any invoice, party, or ledger.'}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 hover:shadow-sm transition-all">
                <div className="flex items-center gap-2.5 text-slate-900 font-bold text-sm">
                  <UploadCloud className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isHindi ? '1-क्लिक Bulk CSV / Excel डेटा इम्पोर्ट' : '1-Click Bulk CSV/Excel Migration'}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'पुराने सॉफ़्टवेयर या Excel से सैकड़ों/हज़ारों स्टॉक आइटम्स, HSN कोड, रेट और पार्टी बैलेंस एक साथ CSV के ज़रिए Merge या Append करें — नई शुरुआत मिनटों में।'
                    : 'Import thousands of existing items, HSN codes, rates, and party opening balances via CSV/Excel with smart Merge or Append duplicate safety.'}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 hover:shadow-sm transition-all">
                <div className="flex items-center gap-2.5 text-slate-900 font-bold text-sm">
                  <CalendarClock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{isHindi ? 'GSTR-2B मिलान & टैक्स ड्यू-डेट अलर्ट' : 'GSTR-2B Matching & Due-Date Alerts'}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'खरीद पर मिलने वाले ITC का GSTR-2B मिलान करें, TDS रजिस्टर देखें और GST/TDS रिटर्न जमा करने की अंतिम तारीखों का रिमाइंडर पाएँ।'
                    : 'Reconcile supplier purchase ITC with GSTR-2B, maintain a clean TDS register, and track upcoming statutory GST/TDS filing due dates.'}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 hover:shadow-sm transition-all">
                <div className="flex items-center gap-2.5 text-slate-900 font-bold text-sm">
                  <Palette className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>{isHindi ? '5 कलर थीम, ज़ूम (80–125%) & Bilingual' : '5 Custom Themes, Zoom & Bilingual UI'}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'आँखों के आराम के लिए Dark, Light, Navy, Emerald या Purple थीम चुनें, स्क्रीन ज़ूम सेट करें और 1-क्लिक में पूरा ऐप हिंदी या अंग्रेजी में बदलें।'
                    : 'Pick Slate Dark, Light, Navy, Emerald, or Purple themes, adjust screen zoom (80%–125%) for any monitor, and toggle Hindi ⇄ English anytime.'}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 hover:shadow-sm transition-all">
                <div className="flex items-center gap-2.5 text-slate-900 font-bold text-sm">
                  <PiggyBank className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>{isHindi ? 'बजट कंट्रोल, Audit Diff & रिस्टोर वॉल्ट' : 'Expense Budgeting, Audit Diff & Restore Vault'}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'मासिक बजट सीमा तय करें, Before/After वर्ज़न तुलना देखें और डिलीट हुए वाउचर सॉफ्ट-डिलीट रिस्टोर वॉल्ट से कभी भी सुरक्षित पुनः प्राप्त करें।'
                    : 'Set monthly category expense limits, inspect side-by-side Before/After voucher diffs, and recover entries safely from the Soft-Delete Restore Vault.'}
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 hover:shadow-sm transition-all">
                <div className="flex items-center gap-2.5 text-slate-900 font-bold text-sm">
                  <Search className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isHindi ? 'पार्टी ड्रिलडाउन लेजर & मल्टी-करेंसी' : 'Interactive Ledger Drilldown & Multi-Currency'}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'किसी भी ग्राहक/सप्लायर पर क्लिक कर सीधे उसके सभी बिल, रसीद और बकाया देख सकते हैं, साथ ही INR व अंतर्राष्ट्रीय करेंसी सपोर्ट भी उपलब्ध है।'
                    : 'Click any party or ledger account to drill straight down to source bills and vouchers, with support for INR as well as international currencies.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* COMPLETE MODULES DIRECTORY (Dedicated MODULES view) */}
      {activePageSection === 'MODULES' && (
      <section id="modules" className={`scroll-mt-24 py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-gradient-to-br from-indigo-50/50 via-slate-50 to-emerald-50/40 border-slate-200/70'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-10">
            <div className="space-y-2 max-w-2xl">
              <div className="text-xs font-bold tracking-wider text-emerald-700 dark:text-emerald-400 uppercase">
                {isHindi ? 'संपूर्ण ERP मॉड्यूल्स' : 'Complete ERP Modules'}
              </div>
              <h2 className={`text-2xl sm:text-4xl font-extrabold [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                {isHindi ? 'एक ही प्लेटफ़ॉर्म में 20+ एकाउंटिंग व बिज़नेस मॉड्यूल्स' : 'Everything Your Counter, Store & Accountant Need in One System'}
              </h2>
            </div>
            <button
              onClick={onLaunchDemo}
              className="w-full sm:w-auto px-4 py-2.5 bg-white hover:bg-slate-100 border border-slate-300 text-indigo-700 font-bold text-xs sm:text-sm rounded-xl shadow-sm transition-all whitespace-normal text-center leading-snug break-words self-start lg:self-auto cursor-pointer"
            >
              {isHindi ? 'सॉफ़्टवेयर के भीतर सभी मॉड्यूल देखें →' : 'Explore Modules Inside Demo →'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Module Category Selector */}
            <div className="lg:col-span-5 space-y-2.5">
              {moduleGroups.map((group, idx) => {
                const Icon = group.icon;
                const isSelected = activeModuleGroup === idx;
                return (
                  <button
                    key={group.title}
                    onClick={() => setActiveModuleGroup(idx)}
                    className={`w-full text-left p-4 rounded-2xl border transition-all flex items-start gap-3.5 cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-md'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-300 shadow-sm'
                    }`}
                  >
                    <div className={`p-2.5 rounded-xl shrink-0 ${isSelected ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-indigo-600'}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className={`font-bold text-sm ${isSelected ? 'text-white' : 'text-slate-900'}`}>{group.title}</div>
                      <p className={`text-xs mt-0.5 leading-relaxed ${isSelected ? 'text-indigo-100' : 'text-slate-500'}`}>{group.summary}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Selected Module Details */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <div className="text-xs font-bold text-indigo-600 uppercase tracking-wider">
                    {isHindi ? 'मॉड्यूल विवरण' : 'Included Capabilities'}
                  </div>
                  <h3 className="text-xl font-extrabold text-slate-900 mt-1">{moduleGroups[activeModuleGroup].title}</h3>
                </div>
                <FileSpreadsheet className="w-6 h-6 text-indigo-600 shrink-0" />
              </div>

              <div className="space-y-3">
                {moduleGroups[activeModuleGroup].items.map((item) => (
                  <div key={item} className="flex items-start gap-3 text-sm text-slate-700 py-2 border-b border-slate-100 last:border-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                <span>{isHindi ? 'Desktop Browser, Windows PWA & Mobile पर उपलब्ध' : 'Runs smoothly on Windows PC, Laptop & Mobile PWA'}</span>
                <button
                  onClick={() => setShowCheckoutModal(true)}
                  className="text-indigo-600 hover:text-indigo-700 font-bold underline underline-offset-4 cursor-pointer"
                >
                  {isHindi ? 'लाइसेंस ऑर्डर करें' : 'Order License Now'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* INDUSTRY SHOWCASE SECTION (Dedicated INDUSTRIES view) */}
      {activePageSection === 'INDUSTRIES' && (
      <>
      <section id="industries" className={`scroll-mt-24 py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-gradient-to-br from-indigo-50/50 via-slate-50 to-purple-50/50 border-slate-200/70'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-extrabold ${isSiteDark ? 'bg-indigo-950/60 border-indigo-800 text-indigo-300' : 'bg-indigo-50 border-indigo-100 text-indigo-700'}`}>
              <Building2 className="w-3.5 h-3.5" />
              <span>{isHindi ? 'विशेष व्यापार समाधान' : 'Industry-Specific Retail Solutions'}</span>
            </div>
            <h2 className={`text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
              {isHindi ? 'हर व्यवसाय और उद्योग के लिए अनुकूलित विशेष फीचर्स' : 'Tailor-Made Features for Every Business & Industry'}
            </h2>
            <p className={`text-sm sm:text-base ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
              {isHindi
                ? 'सभी 12 उद्योग प्रसेट में से अपना व्यवसाय चुनें और देखें कि HisabVeda ERP आपके दैनिक बिलिंग, स्टॉक व खातों को कैसे आसान बनाता है।'
                : 'Choose from 12+ built-in ERP industry presets to explore the exact 4 specialized modules tailored for your business.'}
            </p>
          </div>

          {/* Industry Tabs Bar (All 12+ ERP Presets) */}
          <div className="flex flex-wrap items-center justify-center gap-2 max-w-6xl mx-auto">
            {industryShowcaseTabs.map((ind) => {
              const Icon = ind.icon;
              const isSelected = activeIndustryTab === ind.id;
              return (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => setActiveIndustryTab(ind.id)}
                  className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600 border-indigo-600 text-white hv-keep-white shadow-md'
                      : isSiteDark
                        ? 'bg-slate-950 border-slate-700 text-slate-200 hover:border-indigo-500'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-300 shadow-xs'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-white hv-keep-white' : 'text-indigo-500'}`} />
                  <span className="whitespace-nowrap">{ind.title}</span>
                </button>
              );
            })}
          </div>

          {/* Industry Details Card */}
          {(() => {
            const currentInd = industryShowcaseTabs.find((i) => i.id === activeIndustryTab) || industryShowcaseTabs[0];
            const Icon = currentInd.icon;
            return (
              <div
                className={`max-w-4xl mx-auto border rounded-3xl p-6 sm:p-10 shadow-lg space-y-6 ${
                  isSiteDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
                }`}
              >
                <div className={`flex flex-wrap items-center justify-between gap-4 border-b pb-5 ${isSiteDark ? 'border-slate-800' : 'border-slate-100'}`}>
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                        isSiteDark
                          ? 'bg-indigo-950/60 border-indigo-800 text-indigo-300'
                          : 'bg-indigo-50 border-indigo-100 text-indigo-600'
                      }`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className={`text-xl sm:text-2xl font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                        {currentInd.title}
                      </h3>
                      <p className={`text-xs sm:text-sm font-semibold mt-0.5 ${isSiteDark ? 'text-indigo-300' : 'text-indigo-600'}`}>
                        {currentInd.subtitle}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCheckoutModal(true)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white hv-keep-white rounded-xl text-xs sm:text-sm font-bold shadow-sm transition cursor-pointer"
                  >
                    {isHindi ? 'यह ट्रेड एडिशन लें →' : 'Get This Edition →'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {currentInd.items.map((featureText, fIdx) => (
                    <div
                      key={fIdx}
                      className={`flex items-start gap-3 p-4 rounded-2xl border ${
                        isSiteDark
                          ? 'bg-slate-900 border-slate-800'
                          : 'bg-slate-50 border-slate-200/80'
                      }`}
                    >
                      <CheckCircle2 className={`w-5 h-5 shrink-0 mt-0.5 ${isSiteDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                      <span className={`text-xs sm:text-sm font-medium leading-relaxed ${isSiteDark ? 'text-slate-200' : 'text-slate-700'}`}>
                        {featureText}
                      </span>
                    </div>
                  ))}
                </div>

                <div
                  className={`border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm ${
                    isSiteDark
                      ? 'bg-amber-950/40 border-amber-800/80 text-amber-100'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    <Sparkles className={`w-4 h-4 shrink-0 ${isSiteDark ? 'text-amber-300' : 'text-amber-600'}`} />
                    <span>
                      {isHindi
                        ? '1-क्लिक डेमो डेटा लोडर से तुरंत सभी ट्रेड-स्पेसिफिक आइटम व इनवॉइस लोड करें।'
                        : 'Instantly load realistic trade-specific sample items & invoices with 1-Click Demo Loader.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onLaunchDemo}
                    className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white hv-keep-white rounded-xl font-bold shadow-xs transition whitespace-nowrap cursor-pointer"
                  >
                    {isHindi ? 'लाइव डेमो खोलें' : 'Open Demo'}
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      </section>

      {/* PRACTICAL INDIAN INDUSTRY WORKFLOW CARDS */}
      <IndianUserStories
        isHindi={isHindi}
        isSiteDark={isSiteDark}
        onTryLiveDemo={onBackToErp || onLaunchDemo}
        onOpenCaAuditorMode={onOpenCaAuditorMode}
      />
      </>
      )}

      {/* MOBILE APP & SMARTPHONE CAPABILITIES SECTION (Dedicated MODULES view) */}
      {activePageSection === 'MODULES' && (
      <section id="mobile" className={`scroll-mt-24 py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200/70'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left: Smartphone Screen Mockup */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-full max-w-[332px] rounded-[2.25rem] border-[5px] border-slate-700 bg-[#0f172a] p-4 shadow-2xl space-y-3 text-[#f8fafc]">
              {/* Top Phone Status Row */}
              <div className="flex items-center justify-between text-xs px-1 border-b border-slate-800 pb-2.5">
                <span className="font-bold text-[#ffffff] flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#6ee7b7]" />
                  HisabVeda Mobile
                </span>
                <span className="text-[#6ee7b7] font-semibold">PWA · Cloud Sync</span>
              </div>

              {/* Today's Counter Sales */}
              <div className="p-3.5 rounded-xl bg-[#020617] border border-slate-800 space-y-1">
                <div className="text-xs font-medium text-slate-300 text-[#cbd5e1]">
                  {isHindi ? 'आज की लाइव बिक्री' : "Today's Counter Sales"}
                </div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-[#ffffff]">₹ 48,650.00</div>
                <div className="text-xs text-[#6ee7b7] font-medium">
                  {isHindi ? 'Counter 1 से लाइव सिंक' : 'Synced live from Counter 1'}
                </div>
              </div>

              {/* Mini Mobile Receipt + Scannable UPI QR Preview */}
              <div className="rounded-xl bg-white text-slate-900 border border-slate-200 p-3 shadow-sm space-y-2">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-dashed border-slate-300">
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold text-slate-900 truncate">Mini Receipt · INV/2025/003</div>
                    <div className="text-[10px] text-slate-600 truncate">Metro Retail Mart · Paid via UPI</div>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-emerald-700 shrink-0">GST</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5 text-[10px] text-slate-700 flex-1 min-w-0">
                    <div className="flex justify-between"><span>ERP Suite × 1</span><span className="font-mono tabular-nums">₹31,500</span></div>
                    <div className="flex justify-between"><span>CGST + SGST (18%)</span><span className="font-mono tabular-nums">₹5,670</span></div>
                    <div className="flex justify-between font-extrabold text-[11px] text-slate-900 pt-1 border-t border-slate-200">
                      <span>Total</span>
                      <span className="font-mono tabular-nums text-indigo-700">₹37,170</span>
                    </div>
                  </div>
                  <div className="bg-white p-1 rounded border border-slate-200 shrink-0">
                    <QRCodeSVG value="upi://pay?pa=hisabveda@upi&pn=HisabVedaInfotech&am=37170&cu=INR" size={50} />
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 gap-2 text-[11px] font-bold">
                <div className="p-2.5 rounded-xl bg-indigo-950/80 border border-indigo-700/60 text-[#e0e7ff] flex items-center gap-2">
                  <Receipt className="w-3.5 h-3.5 text-[#a5b4fc] shrink-0" />
                  <span className="truncate">{isHindi ? 'बिल + QR' : 'Bill + QR'}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-950/80 border border-emerald-700/60 text-[#d1fae5] flex items-center gap-2">
                  <ScanLine className="w-3.5 h-3.5 text-[#6ee7b7] shrink-0" />
                  <span className="truncate">{isHindi ? 'AI बिल स्कैन' : 'AI Bill Scan'}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-950/80 border border-amber-700/60 text-[#fef3c7] flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-[#fcd34d] shrink-0" />
                  <span className="truncate">{isHindi ? 'उधारी लेजर' : 'Party Dues'}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-sky-950/80 border border-sky-700/60 text-[#e0f2fe] flex items-center gap-2">
                  <MessageSquare className="w-3.5 h-3.5 text-[#7dd3fc] shrink-0" />
                  <span className="truncate">{isHindi ? 'WhatsApp' : 'WhatsApp'}</span>
                </div>
              </div>

              {/* Android & iOS Ready Strip */}
              <div className="p-3 rounded-xl bg-[#020617] border border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-white text-[#ffffff]">Android & iOS Ready</div>
                  <div className="text-slate-300 text-[#cbd5e1]">
                    {isHindi ? '1-टैप फोन व टैबलेट रेडी' : '1-Tap Phone & Tablet Ready'}
                  </div>
                </div>
                <QrCode className="w-7 h-7 text-[#a5b4fc] shrink-0" />
              </div>
            </div>
          </div>

          {/* Right: Mobile Capabilities Breakdown */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-2">
              <div className={`text-xs font-bold tracking-wider uppercase ${isSiteDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                {isHindi ? 'मोबाइल एवं ऑन-द-गो एकाउंटिंग' : 'Mobile App & On-The-Go Access'}
              </div>
              <h2 className={`text-2xl sm:text-4xl font-extrabold [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                {isHindi ? 'आपकी पूरी दुकान व मुनीम अब सीधे आपकी जेब में — Android व iPhone दोनों पर' : 'Run Your Business From Anywhere on Android & iPhone'}
              </h2>
              <p className={`text-sm sm:text-base leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'Hisabveda ERP सिर्फ कंप्यूटर तक सीमित नहीं है। आप यात्रा में हों या गोदाम में — अपने स्मार्टफोन से लाइव बिक्री, स्टॉक, पार्टी उधारी और बिलिंग तुरंत संभाल सकते हैं।'
                  : 'Hisabveda ERP is not tied to one shop desk. Whether travelling or visiting clients, manage live sales, stock, receivables, and billing right from your smartphone.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className={`p-4 rounded-2xl border space-y-1.5 ${isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                <div className={`font-bold text-sm flex items-center gap-2 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  <Smartphone className={`w-4 h-4 shrink-0 ${isSiteDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                  <span>{isHindi ? '1-क्लिक PWA मोबाइल ऐप' : '1-Click PWA Mobile App'}</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {isHindi
                    ? 'Android (Chrome) या iPhone (Safari) से बिना Play Store झंझट के सीधे होम स्क्रीन पर फुल-स्क्रीन मोबाइल ऐप इंस्टॉल करें।'
                    : 'Install directly onto Android or iPhone home screens via Chrome/Safari as a native-feeling full-screen app without Play Store delays.'}
                </p>
              </div>

              <div className={`p-4 rounded-2xl border space-y-1.5 ${isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                <div className={`font-bold text-sm flex items-center gap-2 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  <QrCode className={`w-4 h-4 shrink-0 ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`} />
                  <span>{isHindi ? 'QR कोड स्कैन से तुरंत मोबाइल लिंक' : 'Instant QR Phone Link'}</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {isHindi
                    ? 'डेस्कटॉप सॉफ्टवेयर के Mobile Setup से QR स्कैन करें और सेकंडों में अपने फोन पर सुरक्षित क्लाइंट/ऑनर व्यू खोलें।'
                    : 'Scan the built-in QR code inside the ERP header to open the mobile-optimized workspace on your phone in seconds.'}
                </p>
              </div>

              <div className={`p-4 rounded-2xl border space-y-1.5 ${isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                <div className={`font-bold text-sm flex items-center gap-2 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  <ScanLine className={`w-4 h-4 shrink-0 ${isSiteDark ? 'text-amber-400' : 'text-amber-600'}`} />
                  <span>{isHindi ? 'मोबाइल कैमरा से AI बिल स्कैन & WhatsApp' : 'Phone Camera AI Scan & WhatsApp'}</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {isHindi
                    ? 'फोन के कैमरे से परचेज बिल की फोटो खींचकर ऑटो एंट्री करें, और ग्राहकों को तुरंत UPI QR वाले PDF बिल WhatsApp पर भेजें।'
                    : 'Snap purchase bill photos straight from your phone camera for AI data entry, and dispatch GST PDF bills with UPI QR over WhatsApp.'}
                </p>
              </div>

              <div className={`p-4 rounded-2xl border space-y-1.5 ${isSiteDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
                <div className={`font-bold text-sm flex items-center gap-2 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  <Layers className={`w-4 h-4 shrink-0 ${isSiteDark ? 'text-sky-400' : 'text-sky-600'}`} />
                  <span>{isHindi ? 'Android APK बिल्डर टूल भी शामिल' : 'Built-In Android APK Builder'}</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {isHindi
                    ? 'यदि आप अलग से Android `.APK` फ़ाइल बनाना चाहते हैं, तो सॉफ़्टवेयर में इन-बिल्ट Capacitor APK बिल्डर स्क्रिप्ट भी दी गई है।'
                    : 'Need a standalone `.APK` installer for Android distribution? Includes a ready-to-run Capacitor Android APK generator script inside the app.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={onLaunchDemo}
                className="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                <span>{isHindi ? 'मोबाइल-रेडी लाइव डेमो खोलें' : 'Open Mobile-Ready Demo'}</span>
              </button>
              <button
                onClick={() => setShowCheckoutModal(true)}
                className="px-5 py-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-bold text-xs sm:text-sm rounded-xl shadow-sm transition-all cursor-pointer"
              >
                {isHindi ? 'मोबाइल + डेस्कटॉप लाइसेंस खरीदें' : 'Get Desktop + Mobile License'}
              </button>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* DATA STORAGE ARCHITECTURE SECTION (Dedicated FEATURES view) */}
      {activePageSection === 'FEATURES' && (
      <section id="advantages" className={`order-3 scroll-mt-24 py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-slate-50 border-slate-200/70'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center max-w-3xl mx-auto space-y-2">
            <div className="text-xs font-bold tracking-wider text-indigo-600 dark:text-indigo-400 uppercase">
              {isHindi ? 'डेटा स्टोरेज एवं सुरक्षा विकल्प' : 'Flexible Data Storage Architecture'}
            </div>
            <h2 className={`text-2xl sm:text-4xl font-extrabold [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
              {isHindi ? 'मल्टी-काउंटर क्लाउड सिंक या 100% प्राइवेट ऑफ़लाइन मोड' : 'Run Real-Time Multi-Counter Sync or 100% Local Offline Storage'}
            </h2>
          </div>

          {/* Storage Modes Advantage Highlight */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className={`p-6 border rounded-2xl space-y-3 shadow-sm hover:shadow-md transition-all ${isSiteDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-xl border ${isSiteDark ? 'bg-indigo-950/60 border-indigo-800 text-indigo-300' : 'bg-indigo-50 border-indigo-100 text-indigo-600'}`}>
                  <Cloud className="w-5 h-5" />
                </div>
                <h3 className={`text-lg font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? 'फायदा 1: मल्टी-काउंटर रियल-टाइम क्लाउड सिंक' : 'Advantage 1: Multi-Counter Real-Time Cloud Sync'}
                </h3>
              </div>
              <p className={`text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'एक ही कंपनी अकाउंट से Counter 1, Counter 2 और मालिक के मोबाइल/लैपटॉप पर लाइव बिल, स्टॉक और डैशबोर्ड तुरंत सिंक होते हैं — हर कंपनी का डेटा सख्त अलग और सुरक्षित रहता है।'
                  : 'Connect Counter 1, Counter 2, and the owner laptop seamlessly. Invoices, stock levels, and recent entries sync automatically with strict tenant-isolated database security.'}
              </p>
            </div>

            <div className={`p-6 border rounded-2xl space-y-3 shadow-sm hover:shadow-md transition-all ${isSiteDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-xl border ${isSiteDark ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300' : 'bg-emerald-50 border-emerald-100 text-emerald-600'}`}>
                  <HardDrive className="w-5 h-5" />
                </div>
                <h3 className={`text-lg font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? 'फायदा 2: पर्सनल डिवाइस प्राइवेट मोड (बिना क्लाउड)' : 'Advantage 2: Personal Device Private Mode (Offline-Safe)'}
                </h3>
              </div>
              <p className={`text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'यदि आप अपना खाता-बही किसी भी ऑनलाइन सर्वर पर नहीं रखना चाहते, तो सेटिंग्स से Personal Device Only मोड चुनें — डेटा केवल आपके अपने कंप्यूटर पर रहेगा और JSON बैकअप से कभी भी रीस्टोर किया जा सकेगा।'
                  : 'Prefer zero cloud exposure? Switch to Personal Device Only storage mode anytime—all books stay exclusively on your local computer with instant offline JSON backup & restore.'}
              </p>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* WINDOWS DESKTOP (.ZIP) DOWNLOAD SECTION (Dedicated DOWNLOAD view) */}
      {activePageSection === 'DOWNLOAD' && (
      <section id="download" className={`scroll-mt-24 py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200/70'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className={`rounded-2xl border p-4 sm:p-10 space-y-6 sm:space-y-8 shadow-sm box-border ${isSiteDark ? 'border-emerald-900/70 bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-950' : 'border-emerald-200 bg-gradient-to-br from-emerald-50/60 via-white to-slate-50'}`}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2.5 max-w-2xl">
                <div className="text-xs font-bold tracking-wider text-emerald-700 font-mono">
                  {`Windows Desktop Installer (.ZIP) · v${windowsExeVersion} · Windows 10 / 11 (64-bit)`}
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 [text-wrap:balance]">
                  {isHindi
                    ? 'Windows कंप्यूटर हेतु Hisabveda ERP (.zip) डाउनलोड करें'
                    : 'Download Windows Desktop (.zip) Offline & Vault Edition'}
                </h2>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'तेज़ व ब्राउज़र-सेफ ZIP पैकेज — आपके PC पर सीधे हार्ड-डिस्क डेटाबेस सेव (AES-256 एन्क्रिप्टेड लाइसेंस वॉल्ट), 30-दिन के ऑटोमैटिक डेली बैकअप और बिना इंटरनेट के तेज़ बिलिंग के लिए आधिकारिक डेस्कटॉप इंस्टॉलर।'
                    : 'Browser-safe ZIP package containing the native Windows desktop installer with permanent disk storage, 30-day daily backup rotation, and hardware-bound AES-256 license protection.'}
                </p>
              </div>

              <div className="flex flex-col items-stretch lg:items-end gap-2.5 w-full lg:w-auto">
                <button
                  type="button"
                  onClick={handleTriggerDownloadClick}
                  className="w-full sm:w-auto px-4 sm:px-6 py-3.5 sm:py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2.5 whitespace-normal text-center leading-snug break-words cursor-pointer"
                >
                  <Download className="w-5 h-5 shrink-0" />
                  <span>{isHindi ? 'डेस्कटॉप ऐप इंस्टॉल करें (1-Click)' : 'Install Desktop App (1-Click)'}</span>
                </button>

                <PWAInstallButton
                  variant="hero-mobile"
                  isHindi={isHindi}
                  onDownloadWindowsZip={() => handleTriggerDownloadClick()}
                />

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center lg:justify-end gap-2 w-full sm:w-auto">
                  <a
                    href={whatsappHelpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto px-4 py-2 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 whitespace-normal text-center leading-snug break-words shadow-sm"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{isHindi ? 'WhatsApp सहायता' : 'Request on WhatsApp'}</span>
                  </a>

                  <button
                    type="button"
                    onClick={onOpenCaAuditorMode || onLaunchDemo}
                    className="w-full sm:w-auto px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 whitespace-normal text-center leading-snug break-words shadow-sm cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>{isHindi ? 'फ्री CA Auditor Viewer' : 'Free CA Auditor Viewer'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onLaunchDemo}
                    className="w-full sm:w-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 whitespace-normal text-center leading-snug break-words shadow-sm cursor-pointer"
                  >
                    <Laptop className="w-3.5 h-3.5 shrink-0" />
                    <span>{isHindi ? 'Open Web ERP चलाएँ' : 'Open Web ERP'}</span>
                  </button>
                </div>

                <div className="mt-1 w-full max-w-md p-3 rounded-xl bg-emerald-50/90 border border-emerald-200/80 text-xs text-slate-700 leading-relaxed flex items-start gap-2.5 text-left">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    {isHindi ? (
                      <>
                        <strong className="text-slate-900">100% सुरक्षित 1-क्लिक ब्राउज़र इंस्टॉल:</strong> कोई SmartScreen चेतावनी नहीं! Chrome या Edge में सीधे <strong>Install Desktop App</strong> दबाएँ और HisabVeda ERP तुरंत अपने डेस्कटॉप पर जोड़ें।
                      </>
                    ) : (
                      <>
                        <strong className="text-slate-900">Safe 1-Click Browser Install:</strong> Zero Windows SmartScreen warnings! Click <strong>Install Desktop App</strong> in Chrome or Edge to add HisabVeda ERP directly to your desktop with automatic updates.
                      </>
                    )}
                  </span>
                </div>
              </div>
            </div>

            {downloadSuccessNotice && (
              <div className="p-4 rounded-xl border text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50 border-emerald-200 text-emerald-900">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{downloadSuccessNotice}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={whatsappHelpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold rounded-lg text-xs whitespace-normal text-center"
                  >
                    {isHindi ? 'WhatsApp सहायता' : 'Request on WhatsApp'}
                  </a>
                  <button
                    type="button"
                    onClick={onLaunchDemo}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs whitespace-normal text-center cursor-pointer"
                  >
                    {isHindi ? 'Web ERP खोलें' : 'Open Web ERP'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* System Requirements */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <Monitor className="w-4 h-4 text-indigo-600" />
                  <span>{isHindi ? 'सिस्टम आवश्यकताएँ (PC Requirements)' : 'Windows System Requirements'}</span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-0.5">
                    <div className="text-slate-500">{isHindi ? 'ऑपरेटिंग सिस्टम' : 'Operating System'}</div>
                    <div className="font-bold text-slate-900">Windows 10 / 11 (64-bit)</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-0.5">
                    <div className="text-slate-500">{isHindi ? 'प्रोसेसर व RAM' : 'Processor & Memory'}</div>
                    <div className="font-bold text-slate-900">Intel/AMD · 4 GB+ RAM</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-0.5">
                    <div className="text-slate-500">{isHindi ? 'डिस्क स्टोरेज' : 'Disk Space'}</div>
                    <div className="font-bold text-slate-900 font-mono tabular-nums">250 MB Free SSD/HDD</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-0.5">
                    <div className="text-slate-500">{isHindi ? 'सुरक्षा एवं डेटा वॉल्ट' : 'Vault & Anti-Tamper'}</div>
                    <div className="font-bold text-emerald-700">AES-256 + HWID Lock</div>
                  </div>
                </div>
              </div>

              {/* 4-Step Installation & Hardware Activation Steps */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <Cpu className="w-4 h-4 text-amber-600" />
                  <span>{isHindi ? 'इंस्टॉलेशन और लाइसेंस एक्टिवेशन प्रक्रिया' : '4-Step Installation & PC Binding Guide'}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="font-bold text-emerald-700">
                      {isHindi ? '1. 1-क्लिक ब्राउज़र इंस्टॉल (Zero SmartScreen)' : '1. 1-Click Browser Install (No SmartScreen)'}
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {isHindi
                        ? 'Chrome/Edge में "Install Desktop App" दबाएँ या एड्रेस बार के Install (⊕) आइकन पर क्लिक करें — तुरंत डेस्कटॉप शॉर्टकट बन जाएगा।'
                        : 'Click "Install Desktop App" in Chrome/Edge or the Install (⊕) icon in the address bar to launch HisabVeda ERP in its own desktop window.'}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="font-bold text-indigo-700">
                      {isHindi ? '2. 15-दिन का फ्री ट्रायल तुरंत शुरू करें' : '2. Start 15-Day Free Trial Immediately'}
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {isHindi
                        ? 'सभी डेटा आपके PC के सुरक्षित UserData फ़ोल्डर में ऑटो-बैकअप के साथ सेव होता है।'
                        : 'Explore GST billing, Tally XML import, and accounts locally with automatic daily disk backup rotation.'}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="font-bold text-amber-700">
                      {isHindi ? '3. अपना Hardware Machine ID भेजें' : '3. Copy Your Hardware Machine ID'}
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {isHindi
                        ? 'एक्टिवेशन स्क्रीन से इस PC का यूनीक HWID कॉपी करें और हमें भेजें — की सीधे इसी कंप्यूटर के लिए बनेगी।'
                        : 'Open Activation Center, copy this computer’s Hardware Fingerprint ID (HWID), and receive your bound license key.'}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="font-bold text-sky-700">
                      {isHindi ? '4. Key डालते ही वैधता तुरंत शुरू' : '4. Instant PC Lock & Countdown'}
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {isHindi
                        ? 'Key एक्टिवेट करते ही लाइसेंस इस मशीन पर लॉक हो जाता है और चुने गए प्लान की वैधता (जैसे 365 दिन) तुरंत शुरू हो जाती है।'
                        : 'Entering the key locks the license strictly to your motherboard/CPU and starts the exact validity countdown immediately.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* 3-Way CA Audit Ready Highlight inside Downloads */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                <div className="min-w-0">
                  <div className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                    {isHindi ? '3-Way CA Audit Ready डाउनलोड एवं उपयोग' : '3-Way CA Audit Ready System'}
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5 leading-snug break-words">
                    {isHindi
                      ? 'डेस्कटॉप इंस्टॉलर व वेब दोनों में चार्टर्ड अकाउंटेंट्स के लिए 3-तरफ़ा ऑडिट सुविधा'
                      : 'Built Into Every Desktop Installer & Web Viewer for Chartered Accountants'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onOpenCaAuditorMode || onLaunchDemo}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition whitespace-normal text-center leading-snug break-words self-start sm:self-auto cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHindi ? 'CA रीड-ओनली व्यूअर अभी खोलें' : 'Open CA Read-Only Viewer'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {isHindi ? '1. वन-क्लिक Tally XML एक्सपोर्ट' : '1. One-Click Tally XML Export'}
                    </span>
                    <FileCode2 className="w-4 h-4 text-indigo-600 shrink-0" />
                  </div>
                  <div className="font-medium text-indigo-700">
                    {isHindi ? 'TallyPrime & Tally.ERP 9 के साथ संगत' : 'Compatible with TallyPrime & Tally.ERP 9'}
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    {isHindi
                      ? 'सभी लेजर मास्टर्स और संतुलित वाउचर्स मानक Tally XML के रूप में एक्सपोर्ट करें।'
                      : 'Export standard XML Ledger Masters and balanced Vouchers directly into TallyPrime or Tally.ERP 9.'}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {isHindi ? '2. पूरा CA Audit Excel Pack (.zip)' : '2. Complete CA Audit Excel Pack (.zip)'}
                    </span>
                    <FileArchive className="w-4 h-4 text-emerald-600 shrink-0" />
                  </div>
                  <div className="font-medium text-emerald-700">
                    {isHindi ? 'Trial Balance, P&L, Balance Sheet व GST रजिस्टर' : 'Trial Balance, P&L, Balance Sheet & GST Registers'}
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    {isHindi
                      ? '7 साफ़ .xlsx शीट्स (TB, P&L, BS, GSTR-1/2, Day Book, Cash/Bank) एक .zip पैक में डाउनलोड करें।'
                      : 'Download Trial Balance, P&L, Balance Sheet, GSTR-1/2 Registers, Day Book, and Cash/Bank Book in one .zip.'}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {isHindi ? '3. सत्यापित CA ऑडिटर रीड-ओनली पोर्टल' : '3. Verified CA Auditor Read-Only Portal'}
                    </span>
                    <Eye className="w-4 h-4 text-amber-600 shrink-0" />
                  </div>
                  <div className="font-medium text-amber-700">
                    {isHindi ? 'पहचान सत्यापन के साथ रीड-ओनली व्यूअर — बिना लाइसेंस' : 'Identity-Verified Read-Only Viewer — No License Required'}
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    {isHindi
                      ? 'Windows ऐप या वेब व्यूअर में अपनी CA पहचान सत्यापित कर बिना लाइसेंस क्लाइंट की .hvbackup फ़ाइल रीड-ओनली मोड में जांचें।'
                      : 'Complete mandatory CA/Auditor identity verification on the Windows app or Web Viewer to inspect .hvbackup files read-only.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* COMPARISON TABLE (Dedicated PRICING view) */}
      {activePageSection === 'PRICING' && (
      <section className={`order-2 py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200/70'}`}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto space-y-3 mb-10">
            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${isSiteDark ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isHindi ? 'लागत व स्वतंत्रता तुलना' : 'Annual Value & Freedom Comparison'}</span>
            </div>
            <h2 className={`text-2xl sm:text-4xl font-extrabold tracking-tight [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
              {isHindi
                ? 'व्यापारी अन्य बिलिंग ऐप्स की जगह HisabVeda क्यों चुनते हैं?'
                : 'Why Businesses Choose HisabVeda Over Other Billing Apps'}
            </h2>
            <p className={`text-sm sm:text-base font-medium ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
              {isHindi
                ? '₹999/वर्ष + GST से शुरू होने वाले पारदर्शी वार्षिक प्लान और पूर्ण डेटा स्वतंत्रता के साथ हर साल बड़ी बचत करें।'
                : 'Save big every year with transparent annual plans starting at ₹999/Year + GST and full multi-device freedom.'}
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-md">
            <table className="w-full text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="py-4 px-4 sm:px-6 bg-slate-50 font-extrabold text-slate-900 w-1/3">
                    {isHindi ? 'सुविधा / पैरामीटर' : 'Feature / Parameter'}
                  </th>
                  <th className="py-4 px-4 sm:px-6 bg-emerald-50/70 border-x border-emerald-200 font-black text-emerald-900 w-1/3 text-center sm:text-left">
                    <div className="flex items-center gap-2">
                      <span className="text-sm sm:text-base font-extrabold text-emerald-800">HisabVeda ERP</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">From ₹999/Yr</span>
                    </div>
                  </th>
                  <th className="py-4 px-4 sm:px-6 bg-slate-50 font-bold text-slate-500 w-1/3 text-center sm:text-left">
                    <span>{isHindi ? 'अन्य सब्सक्रिप्शन ऐप्स' : 'Subscription Billing Apps'}</span>
                    <span className="block text-[11px] font-normal text-slate-400">(Vyapar, myBillBook, Zoho, Marg)</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {/* 1. Annual Plans & Pricing */}
                <tr className="hover:bg-slate-50/60 transition">
                  <td className="py-4 px-4 sm:px-6 font-bold text-slate-900">
                    {isHindi ? 'वार्षिक प्लान व मूल्य (Annual Plans)' : 'Annual Plans & Pricing'}
                  </td>
                  <td className="py-4 px-4 sm:px-6 bg-emerald-50/30 border-x border-emerald-100 font-bold text-emerald-800">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{isHindi ? '₹999/वर्ष से शुरू (Pro ₹3,499 One-Time | Enterprise ₹5,999 One-Time | CA ₹9,999 One-Time)' : 'Starter ₹999/Yr + GST · Lifetime: Pro ₹3,499 | Enterprise ₹5,999 | CA ₹9,999'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-4 sm:px-6 text-slate-600">
                    <div className="flex items-start gap-2">
                      <X className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'महंगे प्लान (₹4,000–₹18,000+/वर्ष)' : 'Expensive Plans (₹4,000–₹18,000+/Year)'}</span>
                    </div>
                  </td>
                </tr>

                {/* 2. Multi-Device Sync */}
                <tr className="hover:bg-slate-50/60 transition">
                  <td className="py-4 px-4 sm:px-6 font-bold text-slate-900">
                    {isHindi ? 'मल्टी-डिवाइस सिंक (PC + Mobile)' : 'Multi-Device Sync'}
                  </td>
                  <td className="py-4 px-4 sm:px-6 bg-emerald-50/30 border-x border-emerald-100 font-bold text-emerald-800">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{isHindi ? '1 PC + 1 से 6 मोबाइल/स्टाफ व्यू प्लान में शामिल (₹999 से ₹9,999/वर्ष)' : '1 PC + 1 to 6 Mobile/Staff Views Included in Annual Plans'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-4 sm:px-6 text-slate-600">
                    <div className="flex items-start gap-2">
                      <X className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'महंगा प्रति-डिवाइस अतिरिक्त शुल्क' : 'Expensive Per-Device Add-On Fees'}</span>
                    </div>
                  </td>
                </tr>

                {/* 3. If You Don't Renew */}
                <tr className="hover:bg-slate-50/60 transition">
                  <td className="py-4 px-4 sm:px-6 font-bold text-slate-900">
                    {isHindi ? 'यदि आप रिन्यू न करें (Data Ownership)' : 'Data Export & Lock-In Freedom'}
                  </td>
                  <td className="py-4 px-4 sm:px-6 bg-emerald-50/30 border-x border-emerald-100 font-bold text-emerald-800">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'पूर्ण ऑफ़लाइन व Tally/Excel/JSON डेटा एक्सपोर्ट स्वतंत्रता (ज़ीरो लॉक-इन)' : 'Full Offline Backup & Tally/Excel/JSON Export Freedom (Zero Lock-In)'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-4 sm:px-6 text-slate-600">
                    <div className="flex items-start gap-2">
                      <X className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'बिलिंग व डेटा लॉक हो जाता है' : 'Billing & Data Locked'}</span>
                    </div>
                  </td>
                </tr>

                {/* 4. Data Privacy */}
                <tr className="hover:bg-slate-50/60 transition">
                  <td className="py-4 px-4 sm:px-6 font-bold text-slate-900">
                    {isHindi ? 'डेटा प्राइवेसी व स्टोरेज (Data Privacy)' : 'Data Privacy'}
                  </td>
                  <td className="py-4 px-4 sm:px-6 bg-emerald-50/30 border-x border-emerald-100 font-bold text-emerald-800">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{isHindi ? '100% लोकल डिवाइस मोड + सुरक्षित एन्क्रिप्टेड क्लाउड' : '100% Local Device Mode + Encrypted Cloud'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-4 sm:px-6 text-slate-600">
                    <div className="flex items-start gap-2">
                      <X className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'अनिवार्य क्लाउड-ओनली (Forced Cloud Only)' : 'Forced Cloud Only'}</span>
                    </div>
                  </td>
                </tr>

                {/* 5. AI Bill & Bank Scan */}
                <tr className="hover:bg-slate-50/60 transition">
                  <td className="py-4 px-4 sm:px-6 font-bold text-slate-900">
                    {isHindi ? 'AI बिल व बैंक स्टेटमेंट स्कैनर' : 'AI Bill & Bank Scan'}
                  </td>
                  <td className="py-4 px-4 sm:px-6 bg-emerald-50/30 border-x border-emerald-100 font-bold text-emerald-800">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'Business Pro में शामिल' : 'Included in Pro'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-4 sm:px-6 text-slate-600">
                    <div className="flex items-start gap-2">
                      <X className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'अतिरिक्त भुगतान वाले ऐड-ऑन' : 'Paid Add-ons'}</span>
                    </div>
                  </td>
                </tr>

                {/* 6. CA Audit & Tally Export */}
                <tr className="hover:bg-slate-50/60 transition">
                  <td className="py-4 px-4 sm:px-6 font-bold text-slate-900">
                    {isHindi ? 'CA ऑडिट व Tally XML एक्सपोर्ट' : 'CA Audit & Tally Export'}
                  </td>
                  <td className="py-4 px-4 sm:px-6 bg-emerald-50/30 border-x border-emerald-100 font-bold text-emerald-800">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'फ्री अनलिमिटेड रीड-ओनली CA व्यूअर + Tally XML' : 'Free Unlimited Read-Only CA Viewer + Tally XML'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-4 sm:px-6 text-slate-600">
                    <div className="flex items-start gap-2">
                      <X className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'अतिरिक्त लाइसेंस की आवश्यकता' : 'Extra License Needed'}</span>
                    </div>
                  </td>
                </tr>

                {/* 7. Support */}
                <tr className="hover:bg-slate-50/60 transition">
                  <td className="py-4 px-4 sm:px-6 font-bold text-slate-900">
                    {isHindi ? 'ग्राहक सहायता (Customer Support)' : 'Customer Support'}
                  </td>
                  <td className="py-4 px-4 sm:px-6 bg-emerald-50/30 border-x border-emerald-100 font-bold text-emerald-800">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'सीधे WhatsApp & AnyDesk सपोर्ट' : 'Direct WhatsApp & AnyDesk'}</span>
                    </div>
                  </td>
                  <td className="py-4 px-4 sm:px-6 text-slate-600">
                    <div className="flex items-start gap-2">
                      <X className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span>{isHindi ? 'धीमी टिकट कतारें' : 'Ticket Queues'}</span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
      )}

      {/* INTERACTIVE TIME & CA-FEE SAVINGS CALCULATOR (PRICING & TOOLS views) */}
      {(activePageSection === 'PRICING' || activePageSection === 'TOOLS') && (
      <div className={activePageSection === 'PRICING' ? 'order-3' : 'order-2'}>
        <SavingsCalculator
          isHindi={isHindi}
          isSiteDark={isSiteDark}
          onTryLiveDemo={onBackToErp || onLaunchDemo}
          onBuyLicense={() => setShowCheckoutModal(true)}
        />
      </div>
      )}

      {/* SECTION 4 OF 5 (HOME) & PRICING VIEW: VIBRANT 4-TIER PRICING + CONCISE FAQ ACCORDION */}
      {(activePageSection === 'HOME' || activePageSection === 'PRICING') && (
      <section id="pricing" className={`${activePageSection === 'PRICING' ? 'order-1' : ''} scroll-mt-24 py-14 sm:py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-gradient-to-b from-slate-50 via-indigo-50/35 to-white border-slate-200/70'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto space-y-2.5 mb-8">
            <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-extrabold uppercase tracking-wider ${
              isSiteDark ? 'bg-indigo-950/70 border-indigo-800 text-indigo-300' : 'bg-indigo-50 border-indigo-200 text-indigo-700'
            }`}>
              <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>{isHindi ? 'पारदर्शी वार्षिक एवं लाइफटाइम लॉन्च प्लान्स' : 'Transparent Annual & Lifetime Launch Plans'}</span>
            </div>
            <h2 className={`text-2xl sm:text-4xl font-extrabold [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
              {isHindi ? 'हर भारतीय व्यापार के लिए सही प्लान चुनें' : 'Simple, Affordable Pricing for Every Indian Business'}
            </h2>
            <p className={`text-xs sm:text-sm font-semibold ${isSiteDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
              {isHindi
                ? 'सभी प्लान्स (+ 18% GST) में 15-दिन का फ्री ट्रायल, डेटा एक्सपोर्ट स्वतंत्रता और हिंदी/अंग्रेजी सपोर्ट शामिल है।'
                : 'Every plan (+ 18% GST) includes a 15-day Free Trial, full data export ownership, and direct WhatsApp/AnyDesk support.'}
            </p>
          </div>

          {/* 4-Tier Vibrant Pricing Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch">
            {(Object.keys(plans) as Array<PlanKey>).map((planKey) => {
              const plan = plans[planKey];
              const tierAccent =
                planKey === 'SOLO'
                  ? {
                      cardBg: isSiteDark ? 'bg-slate-900 border-emerald-700/70' : 'bg-white border-emerald-200 hover:border-emerald-400',
                      badgeCls: 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white hv-keep-white',
                      btnCls: isSiteDark
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white hv-keep-white shadow-sm',
                      bonusCls: isSiteDark
                        ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800',
                    }
                  : planKey === 'BUSINESS'
                    ? {
                        cardBg: isSiteDark ? 'bg-slate-900' : 'bg-white',
                        badgeCls: 'bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 text-white hv-keep-white shadow-sm',
                        btnCls: 'bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 hover:from-indigo-700 hover:via-violet-700 hover:to-purple-700 text-white hv-keep-white shadow-md shadow-indigo-500/25',
                        bonusCls: isSiteDark
                          ? 'bg-indigo-950/70 border-indigo-800 text-indigo-200'
                          : 'bg-indigo-50 border-indigo-200 text-indigo-800',
                      }
                    : planKey === 'ENTERPRISE'
                      ? {
                          cardBg: isSiteDark ? 'bg-slate-900 border-purple-700/70' : 'bg-white border-purple-200 hover:border-purple-400',
                          badgeCls: 'bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white hv-keep-white',
                          btnCls: isSiteDark
                            ? 'bg-purple-600 hover:bg-purple-500 text-white hv-keep-white'
                            : 'bg-purple-700 hover:bg-purple-800 text-white hv-keep-white shadow-sm',
                          bonusCls: isSiteDark
                            ? 'bg-purple-950/60 border-purple-800 text-purple-200'
                            : 'bg-purple-50 border-purple-200 text-purple-800',
                        }
                      : {
                          cardBg: isSiteDark ? 'bg-slate-900 border-amber-700/70' : 'bg-white border-amber-200 hover:border-amber-400',
                          badgeCls: 'bg-gradient-to-r from-amber-500 to-orange-600 text-white hv-keep-white',
                          btnCls: isSiteDark
                            ? 'bg-amber-600 hover:bg-amber-500 text-white hv-keep-white'
                            : 'bg-slate-900 hover:bg-slate-800 text-white hv-keep-white shadow-sm',
                          bonusCls: isSiteDark
                            ? 'bg-amber-950/60 border-amber-800 text-amber-200'
                            : 'bg-amber-50 border-amber-200 text-amber-900',
                        };

              const cardInner = (
                <div
                  className={`relative h-full rounded-2xl p-5 flex flex-col justify-between space-y-5 transition-all duration-200 ${
                    plan.popular
                      ? `${tierAccent.cardBg} rounded-[14px]`
                      : `${tierAccent.cardBg} border shadow-sm hover:-translate-y-1 hover:shadow-xl`
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between text-xs font-bold gap-2">
                      <span className={`leading-snug ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>{plan.tag}</span>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide whitespace-nowrap shrink-0 ${tierAccent.badgeCls}`}
                      >
                        {plan.badge}
                      </span>
                    </div>

                    <h3 className={`text-lg font-extrabold leading-snug ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                      {plan.name}
                    </h3>

                    <div className="space-y-1.5">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className={`text-3xl font-extrabold font-mono tabular-nums ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                          ₹{plan.lifetimePrice.toLocaleString('en-IN')}
                        </span>
                        <span className={`text-xs font-bold ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          {plan.isLifetime
                            ? (isHindi ? 'वन-टाइम + GST' : 'One-Time + GST')
                            : (isHindi ? '/वर्ष + GST' : '/Year + GST')}
                        </span>
                      </div>
                      <div className={`text-xs font-mono tabular-nums line-through ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {plan.isLifetime
                          ? (isHindi ? `नियमित मूल्य ₹${plan.regularPrice.toLocaleString('en-IN')}` : `Regular ₹${plan.regularPrice.toLocaleString('en-IN')}`)
                          : (isHindi ? `नियमित मूल्य ₹${plan.regularPrice.toLocaleString('en-IN')}/वर्ष` : `Regular ₹${plan.regularPrice.toLocaleString('en-IN')}/Year`)}
                      </div>
                      <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${tierAccent.bonusCls}`}>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{plan.freeBonus}</span>
                      </div>
                      {plan.subtext && (
                        <p className={`text-[11px] leading-snug font-medium pt-0.5 ${isSiteDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {plan.subtext}
                        </p>
                      )}
                    </div>

                    <div className={`border-t pt-4 space-y-2.5 ${isSiteDark ? 'border-slate-800' : 'border-slate-100'}`}>
                      {plan.features.map((ft) => (
                        <div key={ft} className={`flex items-start gap-2 text-xs leading-relaxed ${isSiteDark ? 'text-slate-200' : 'text-slate-700'}`}>
                          <Check className={`w-4 h-4 shrink-0 mt-0.5 ${isSiteDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                          <span>{ft}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPlan(planKey);
                        setShowCheckoutModal(true);
                      }}
                      className={`w-full py-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${tierAccent.btnCls}`}
                    >
                      <ShoppingCart className="w-4 h-4" />
                      <span>{isHindi ? 'यह प्लान चुनें' : 'Select This Plan'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleTriggerDownloadClick}
                      className={`w-full py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 border cursor-pointer ${
                        isSiteDark
                          ? 'bg-emerald-950/50 hover:bg-emerald-950/80 text-emerald-300 border-emerald-800'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>{isHindi ? '15-दिन फ्री ट्रायल डाउनलोड करें' : 'Download 15-Day Free Trial'}</span>
                    </button>
                  </div>
                </div>
              );

              if (plan.popular) {
                return (
                  <div
                    key={planKey}
                    className="rounded-2xl p-[2px] bg-gradient-to-br from-indigo-500 via-purple-500 to-emerald-500 shadow-2xl shadow-indigo-500/20 hover:-translate-y-1 transition-all duration-200"
                  >
                    {cardInner}
                  </div>
                );
              }

              return <React.Fragment key={planKey}>{cardInner}</React.Fragment>;
            })}
          </div>

          {/* Concise Interactive FAQ Accordion inside Home Section 4 */}
          {activePageSection === 'HOME' && (
            <div className="mt-12 max-w-4xl mx-auto space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <div className={`text-xs font-extrabold tracking-wider uppercase ${isSiteDark ? 'text-indigo-400' : 'text-indigo-600'}`}>
                    {isHindi ? 'त्वरित उत्तर (FAQ)' : 'Quick Answers'}
                  </div>
                  <h3 className={`text-xl sm:text-2xl font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                    {isHindi ? 'ऑफ़लाइन सुरक्षा, सिंक और माइग्रेशन से जुड़े सवाल' : 'Frequently Asked Questions'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToPageSection('FEATURES', { scrollTargetId: 'faq' })}
                  className={`text-xs font-bold inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto ${
                    isSiteDark ? 'text-indigo-400 hover:text-indigo-300' : 'text-indigo-600 hover:text-purple-700'
                  }`}
                >
                  <span>{isHindi ? 'तुलना तालिका और सभी FAQ देखें →' : 'View Full Comparison & FAQs →'}</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {[
                  {
                    q: isHindi ? 'क्या बिना इंटरनेट या ऑफ़लाइन भी उपयोग हो सकता है?' : 'Can I use HisabVeda offline without internet?',
                    a: isHindi
                      ? 'हाँ! Personal Device Local Mode में पूरा डेटा आपके कंप्यूटर पर रहता है और बिना इंटरनेट बिलिंग/लेजर काम करते हैं। Cloud Sync और AI स्कैनर के लिए इंटरनेट आवश्यक होता है।'
                      : 'Yes! In Personal Device Local Mode your books stay locally on your PC for fast offline billing & ledgers. Internet is only needed for Cloud Sync, live GSTIN lookup, and AI scanning.',
                  },
                  {
                    q: isHindi ? 'क्या मैं Vyapar (.vyp) या Tally XML से पुराना डेटा इम्पोर्ट कर सकता हूँ?' : 'Can I import my existing Vyapar (.vyp) or Tally XML data?',
                    a: isHindi
                      ? 'बिल्कुल! ₹999 के प्लान में भी 1-क्लिक Vyapar (.vyp), Tally XML और Excel इम्पोर्ट बिल्कुल फ्री शामिल है — पार्टियाँ, स्टॉक आइटम व ओपनिंग बैलेंस बिना डुप्लीकेट के ट्रांसफर होते हैं।'
                      : 'Yes! 1-click Vyapar (.vyp), TallyPrime XML, and Excel CSV migration is included free in every plan so all parties, items, invoices, and opening balances move in minutes.',
                  },
                  {
                    q: isHindi ? 'Counter 1 और Counter 2 पर एक साथ डेटा कैसे सिंक होगा?' : 'How does Multi-Counter sync keep my company data private?',
                    a: isHindi
                      ? 'प्रत्येक व्यापार का डेटा उसके सुरक्षित टेनेंट ID में पूरी तरह अलग रहता है। आप अपने दोनों काउंटर और मोबाइल PWA पर एक ही कंपनी अकाउंट से लाइव सिंक चला सकते हैं।'
                      : 'Every company runs inside a strictly tenant-isolated database—no external user can ever access your books. Sign in on Counter 1, Counter 2, and Mobile PWA for real-time sync.',
                  },
                  {
                    q: isHindi ? 'लाइफटाइम लाइसेंस और वैकल्पिक क्लाउड रिन्यूअल कैसे काम करता है?' : 'How do Lifetime Licenses and optional Year 2 Cloud Sync work?',
                    a: isHindi
                      ? 'Business Pro (₹3,499 One-Time + GST), Enterprise (₹5,999 One-Time + GST) और CA / Society (₹9,999 One-Time + GST) में ऑफ़लाइन डेस्कटॉप लाइफटाइम फ्री चलता है और 1 वर्ष का क्लाउड फ्री मिलता है। दूसरे वर्ष से क्लाउड सिंक व अपडेट्स पूरी तरह वैकल्पिक हैं (₹499/yr Pro, ₹799/yr Enterprise, ₹999/yr CA)।'
                      : 'Business Pro (₹3,499 One-Time + GST), Enterprise (₹5,999 One-Time + GST), and CA / Society (₹9,999 One-Time + GST) run Offline Desktop Lifetime free with 1 year of Cloud included. From Year 2, Cloud Sync & updates are completely optional (₹499/yr Pro, ₹799/yr Enterprise, ₹999/yr CA).',
                  },
                  {
                    q: isHindi ? 'क्या मैं कभी भी अपना पूरा डेटा एक्सपोर्ट या बैकअप ले सकता हूँ?' : 'Is there any data lock-in if I want to export backups?',
                    a: isHindi
                      ? 'ज़ीरो लॉक-इन! आप कभी भी 1-क्लिक में Tally XML, 7-शीट CA Audit Excel Pack (.zip) या पूर्ण JSON बैकअप डाउनलोड कर सकते हैं।'
                      : 'Zero lock-in! Export anytime in 1 click to standard Tally XML, a 7-sheet CA Audit Excel Pack (.zip), or a complete JSON backup.',
                  },
                ].map((item, idx) => {
                  const isOpen = openHomeFaqIdx === idx;
                  return (
                    <div
                      key={item.q}
                      className={`rounded-2xl border transition-all overflow-hidden ${
                        isOpen
                          ? isSiteDark
                            ? 'bg-slate-900 border-indigo-500/70 shadow-md'
                            : 'bg-white border-indigo-300 shadow-md'
                          : isSiteDark
                            ? 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                            : 'bg-white border-slate-200 hover:border-indigo-200'
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenHomeFaqIdx(isOpen ? -1 : idx)}
                        className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <HelpCircle className={`w-4 h-4 shrink-0 ${isOpen ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
                          <span className={`text-xs sm:text-sm font-bold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                            {item.q}
                          </span>
                        </div>
                        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
                      </button>
                      {isOpen && (
                        <div className={`px-5 pb-4 pt-1 text-xs sm:text-sm leading-relaxed border-t ${
                          isSiteDark ? 'border-slate-800 text-slate-300' : 'border-slate-100 text-slate-600'
                        }`}>
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Migration & 100% No Lock-In Guarantee Note (Shown inside Dedicated PRICING view) */}
          {activePageSection === 'PRICING' && (
          <div className={`mt-8 rounded-2xl border p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm ${
            isSiteDark ? 'border-emerald-800 bg-slate-900 text-slate-100' : 'border-emerald-200 bg-white text-slate-900'
          }`}>
            <div className="flex items-start sm:items-center gap-4">
              <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                isSiteDark ? 'bg-emerald-950/60 border-emerald-800 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-600'
              }`}>
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className={`text-sm sm:text-base font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? '100% नो लॉक-इन गारंटी & फ्री Vyapar/Tally इम्पोर्ट' : '100% No Lock-In Guarantee & Free Vyapar/Tally Migration'}
                </h3>
                <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {isHindi
                    ? 'आपका वित्तीय डेटा हमेशा आपका ही रहता है — 1-क्लिक Tally XML, Excel (.xlsx) और पूर्ण JSON बैकअप के साथ कभी भी डेटा एक्सपोर्ट करें।'
                    : 'Your financial data always belongs to you. Export anytime in 1 click to Tally XML, Excel (.xlsx), or full JSON backups with a full 15-day Free Trial.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLaunchDemo}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white hv-keep-white rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer shadow-xs shrink-0"
            >
              {isHindi ? 'इम्पोर्टर डेमो खोलें →' : 'Try Free Importer →'}
            </button>
          </div>
          )}
        </div>
      </section>
      )}

      {/* FREQUENTLY ASKED QUESTIONS (Dedicated FEATURES & PRICING views) */}
      {(activePageSection === 'FEATURES' || activePageSection === 'PRICING') && (
      <section id="faq" className={`${activePageSection === 'FEATURES' ? 'order-4' : 'order-4'} scroll-mt-24 py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200/70'}`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="text-center space-y-2">
            <div className="text-xs font-bold tracking-wider text-indigo-600 dark:text-indigo-400 uppercase">
              {isHindi ? 'अक्सर पूछे जाने वाले सवाल' : 'Frequently Asked Questions'}
            </div>
            <h2 className={`text-2xl sm:text-3xl font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
              {isHindi ? 'सॉफ़्टवेयर, सुरक्षा व बिलिंग से जुड़े सवाल' : 'Common Questions Answered Clearly'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className={`p-6 rounded-2xl border space-y-2 ${isSiteDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
              <h3 className={`font-bold text-sm sm:text-base flex items-center gap-2 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                <HelpCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>{isHindi ? 'क्या बिना इंटरनेट या ऑफ़लाइन भी उपयोग हो सकता है?' : 'Can I use it offline without internet?'}</span>
              </h3>
              <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'हाँ! Personal Device Local Mode में पूरा डेटा आपके कंप्यूटर पर रहता है और बिना इंटरनेट बिलिंग/लेजर काम करते हैं। Cloud Sync और AI स्कैनर के लिए इंटरनेट आवश्यक होता है।'
                  : 'Yes! In Personal Device Local Mode your books stay locally on your device for offline billing & ledgers. Internet is needed for Cloud Sync, live GSTIN lookup, and AI scanning.'}
              </p>
            </div>

            <div className={`p-6 rounded-2xl border space-y-2 ${isSiteDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
              <h3 className={`font-bold text-sm sm:text-base flex items-center gap-2 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                <HelpCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>{isHindi ? 'Counter 1 और Counter 2 पर एक साथ डेटा कैसे सिंक होगा?' : 'How does Multi-Counter sync keep data private?'}</span>
              </h3>
              <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'प्रत्येक व्यापार का डेटा उसके सुरक्षित टेनेंट ID में पूरी तरह अलग रहता है — कोई दूसरा ग्राहक आपका डेटा नहीं देख सकता। आप अपने दोनों काउंटर पर एक ही कंपनी ईमेल से लॉगिन कर लाइव सिंक चला सकते हैं।'
                  : 'Each business has strict database isolation so no other customer can ever view your books. Simply sign in on Counter 1 & Counter 2 with your business account for live Cloud Sync.'}
              </p>
            </div>

            <div className={`p-6 rounded-2xl border space-y-2 ${isSiteDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
              <h3 className={`font-bold text-sm sm:text-base flex items-center gap-2 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                <HelpCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>{isHindi ? 'क्या मैं कंप्यूटर बदलने पर पूरा डेटा ट्रांसफर कर सकता हूँ?' : 'Can I export backups or switch computers easily?'}</span>
              </h3>
              <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'बिल्कुल! क्लाउड मोड में ईमेल लॉगिन करते ही डेटा आ जाता है, और 1-क्लिक JSON बैकअप डाउनलोड करके किसी भी नए लैपटॉप पर सेकंडों में इम्पोर्ट किया जा सकता है।'
                  : 'Yes! In Cloud mode simply sign in on your new PC, or download a 1-click full JSON backup file anytime and restore it onto another system.'}
              </p>
            </div>

            <div className={`p-6 rounded-2xl border space-y-2 ${isSiteDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200/80'}`}>
              <h3 className={`font-bold text-sm sm:text-base flex items-center gap-2 ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                <HelpCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>{isHindi ? 'सॉफ़्टवेयर का स्वामित्व व सपोर्ट कौन प्रदान करता है?' : 'Who owns the software & handles customer support?'}</span>
              </h3>
              <p className={`text-xs sm:text-sm leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'HisabVeda का संचालन HisabVeda Infotech (A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh) द्वारा किया जाता है। सेटअप, ट्रेनिंग और सपोर्ट के लिए WhatsApp/फ़ोन (+91 8109955303) एवं support@hisabveda.com उपलब्ध हैं।'
                  : 'HisabVeda is operated and supported by HisabVeda Infotech (A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh) via support@hisabveda.com and WhatsApp/Phone (+91 8109955303), Mon–Sat, 10:00 AM – 6:30 PM IST.'}
              </p>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* SOFTWARE & STATUTORY DISCLAIMER SECTION (Dedicated CONTACT view) */}
      {activePageSection === 'CONTACT' && (
      <section id="disclaimer" className={`order-2 scroll-mt-24 py-12 transition-colors ${isSiteDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className={`rounded-2xl border p-6 sm:p-8 space-y-4 shadow-sm ${isSiteDark ? 'border-amber-900/60 bg-slate-900' : 'border-amber-200 bg-white'}`}>
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-xl border shrink-0 ${isSiteDark ? 'bg-amber-950/60 border-amber-800 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-600'}`}>
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className={`text-base sm:text-lg font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? 'सॉफ़्टवेयर एवं वैधानिक अस्वीकरण (Disclaimer)' : 'Software, Tax & AI Advisory Disclaimer'}
                </h2>
                <p className={`text-xs ${isSiteDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {isHindi ? 'उपयोग एवं लाइसेंस लेने से पहले कृपया महत्वपूर्ण सूचना पढ़ें' : 'Important operational, GST filing, AI accuracy, and data backup notice'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{isHindi ? '1. GST / टैक्स फाइलिंग एवं वैधानिक जिम्मेदारी' : '1. Tax & Statutory Compliance Verification'}</span>
                </div>
                <p>
                  {isHindi
                    ? 'Hisabveda ERP आपके द्वारा दर्ज किए गए बिलों व वाउचर के आधार पर GSTR-1/2B/3B समरी, E-Way Bill JSON, TDS और एकाउंटिंग रिपोर्ट तैयार करने का एक सहायक टूल है। GSTN या इनकम टैक्स पोर्टल पर अंतिम रिटर्न दाखिल करने से पहले सभी आंकड़ों की जाँच स्वयं या अपने चार्टर्ड अकाउंटेंट (CA) से अवश्य कराएँ।'
                    : 'Hisabveda ERP is an accounting productivity tool generating GSTR-1/2B/3B summaries, E-Way Bill JSONs, TDS, and financial statements strictly from user-entered data. Users or their Chartered Accountants must verify final figures before submitting statutory returns on government portals.'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ScanLine className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{isHindi ? '2. AI बिल/बैंक स्कैनर एवं GSTIN लुकअप' : '2. AI Document Extraction & GSTIN Lookup'}</span>
                </div>
                <p>
                  {isHindi
                    ? 'AI PDF/फोटो बिल स्कैनर, बैंक स्टेटमेंट पार्सर और ऑनलाइन GSTIN खोज सुविधाएँ केवल आपकी डेटा एंट्री तेज करने के लिए हैं। धुंधली स्कैन कॉपी या बाहरी पोर्टल बदलाव के कारण मात्रा, दर या टैक्स अंकों में अंतर आ सकता है — वाउचर सेव करने से पहले मिलान अवश्य करें।'
                    : 'AI purchase bill parsing, bank statement extraction, and live GSTIN lookups are assistive automation aids. Scan clarity or external portal changes may affect extracted fields—always review values before saving final vouchers.'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <HardDrive className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{isHindi ? '3. डेटा बैकअप एवं इंटरनेट उपलब्धता' : '3. User Data Backup Responsibility'}</span>
                </div>
                <p>
                  {isHindi
                    ? 'Personal Device Local Mode में डेटा आपके ब्राउज़र/डिवाइस में स्टोर होता है, जो ब्राउज़र डेटा क्लियर करने या सिस्टम खराब होने पर हट सकता है। कृपया नियमित रूप से Settings से JSON पूर्ण बैकअप डाउनलोड कर सुरक्षित रखें।'
                    : 'In Personal Device Local Mode, data resides inside your device browser storage and may be lost if browser storage is cleared or hardware fails. Users are strongly advised to regularly download offline JSON backups.'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{isHindi ? '4. वैधानिक इकाई एवं बिलिंग विवरण' : '4. Legal Entity & Tax Invoice Notice'}</span>
                </div>
                <p>
                  {isHindi
                    ? 'यह सॉफ़्टवेयर HisabVeda Infotech (A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh) द्वारा संचालित है। सभी प्लान मूल्य INR में हैं।'
                    : 'HisabVeda is operated by HisabVeda Infotech (A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh). All prices are in INR.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* DEDICATED CONTACT & SUPPORT PAGE VIEW */}
      {activePageSection === 'CONTACT' && (
        <section className={`order-1 py-16 border-b transition-colors ${isSiteDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200/70'}`}>
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <div className="text-xs font-bold tracking-wider uppercase text-indigo-600 dark:text-indigo-400">
                {isHindi ? 'आधिकारिक सहायता एवं संपर्क' : 'Official Support & Registered Office'}
              </div>
              <h1 className={`text-2xl sm:text-4xl font-extrabold [text-wrap:balance] ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                {isHindi ? 'HisabVeda Infotech से सीधे संपर्क करें' : 'Contact HisabVeda Infotech Directly'}
              </h1>
              <p className={`text-sm sm:text-base ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {isHindi
                  ? 'डेमो, लाइसेंस एक्टिवेशन, Vyapar/Tally डेटा माइग्रेशन या कस्टमर सपोर्ट के लिए सीधे WhatsApp, कॉल या ईमेल करें।'
                  : 'Reach out directly via WhatsApp, Phone, or Email for product demos, license activation, Vyapar/Tally migration help, or support.'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className={`rounded-2xl border p-6 space-y-4 shadow-sm ${isSiteDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <h2 className={`text-lg font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? 'वैधानिक इकाई व पता' : 'Legal Entity & Office Address'}
                </h2>
                <div className={`text-sm space-y-2.5 leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  <p>
                    <strong className={isSiteDark ? 'text-white' : 'text-slate-900'}>Legal Entity:</strong> HisabVeda Infotech
                  </p>
                  <p>
                    <strong className={isSiteDark ? 'text-white' : 'text-slate-900'}>Address:</strong> A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh
                  </p>
                  <p>
                    <strong className={isSiteDark ? 'text-white' : 'text-slate-900'}>Support Hours:</strong> Mon–Sat, 10:00 AM – 6:30 PM IST
                  </p>
                  <p>
                    <strong className={isSiteDark ? 'text-white' : 'text-slate-900'}>Websites:</strong>{' '}
                    <a href="https://hisabveda.com" className="text-indigo-600 dark:text-indigo-400 underline font-semibold">https://hisabveda.com</a>
                    {' · '}
                    <a href="https://hisabveda.in" className="text-indigo-600 dark:text-indigo-400 underline font-semibold">hisabveda.in</a>
                  </p>
                </div>
              </div>

              <div className={`rounded-2xl border p-6 space-y-4 shadow-sm flex flex-col justify-between ${isSiteDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <div className="space-y-3">
                  <h2 className={`text-lg font-extrabold ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                    {isHindi ? 'तुरंत कॉल, WhatsApp या ईमेल' : 'Instant WhatsApp, Call & Email'}
                  </h2>
                  <div className="flex items-center gap-2.5 font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                    <PhoneCall className="w-5 h-5 shrink-0" />
                    <a href="tel:+918109955303" className="hover:underline">+91 81099 55303</a>
                  </div>
                  <div className={`text-sm ${isSiteDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    <strong>Email:</strong>{' '}
                    <a href="mailto:support@hisabveda.com" className="text-indigo-600 dark:text-indigo-400 underline font-semibold">
                      support@hisabveda.com
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-2">
                  <a
                    href={whatsappHelpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white hv-keep-white font-bold text-xs rounded-xl transition inline-flex items-center gap-2"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>{isHindi ? 'WhatsApp सपोर्ट' : 'WhatsApp Support'}</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleTriggerDownloadClick}
                    className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white hv-keep-white font-bold text-xs rounded-xl transition inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>{isHindi ? '15-दिन फ्री ट्रायल' : '15-Day Free Trial'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCheckoutModal(true)}
                    className={`px-4 py-2.5 border font-bold text-xs rounded-xl transition cursor-pointer ${
                      isSiteDark
                        ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-white'
                        : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-900'
                    }`}
                  >
                    {isHindi ? 'लाइसेंस खरीदें (₹999 से)' : 'Buy License (From ₹999/Yr)'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* FREE BUSINESS TOOLS & READY FORMATS HUB (Dedicated TOOLS view) */}
      {activePageSection === 'TOOLS' && (
      <div className="order-1">
        <FreeToolsAndFormatsHub
          isHindi={isHindi}
          isSiteDark={isSiteDark}
          activeTool={activeFreeTool}
          onChangeTool={setActiveFreeTool}
          activeFormat={activeReadyFormat}
          onChangeFormat={setActiveReadyFormat}
          onLaunchDemo={onBackToErp || onLaunchDemo}
          onStartFreeTrial={handleTriggerDownloadClick}
        />
      </div>
      )}

      {/* SECTION 5 OF 5 (HOME): BOLD GRADIENT CONVERSION BANNER RIGHT ABOVE FOOTER */}
      {activePageSection === 'HOME' && (
      <section className={`py-14 transition-colors ${isSiteDark ? 'bg-slate-950' : 'bg-white'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-700 p-7 sm:p-12 shadow-2xl shadow-indigo-600/25 text-white hv-keep-white">
            <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full bg-emerald-400/20 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -left-16 w-72 h-72 rounded-full bg-amber-300/15 blur-3xl" />

            <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-xs font-extrabold text-amber-200">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isHindi ? '15-दिन का फ्री ट्रायल · 100% डेटा स्वतंत्रता' : '15-Day Free Trial · Zero Lock-In Guarantee'}
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white hv-keep-white [text-wrap:balance]">
                  {isHindi
                    ? 'आज ही HisabVeda ERP के साथ अपनी बिलिंग और एकाउंटिंग को सुपरफास्ट बनाएँ'
                    : 'Upgrade to Faster GST Billing, AI OCR & Stress-Free Audits Today'}
                </h2>
                <p className="text-sm sm:text-base text-indigo-100 leading-relaxed">
                  {isHindi
                    ? '₹999/वर्ष + GST से शुरू। 1-क्लिक Vyapar (.vyp) व Tally XML इम्पोर्ट, क्लाउड सिंक या 100% लोकल डेस्कटॉप (.zip) वॉल्ट के साथ।'
                    : 'Starting at ₹999/Year + GST. Includes 1-click Vyapar (.vyp) & Tally XML import, Cloud Sync or 100% Offline Desktop (.zip) storage.'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
                <button
                  type="button"
                  onClick={onLaunchDemo}
                  className="px-6 py-3.5 bg-white hover:bg-indigo-50 text-indigo-700 font-extrabold text-sm rounded-xl shadow-lg hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Zap className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>{isHindi ? '15-दिन फ्री ट्रायल शुरू करें' : 'Start 15-Day Free Trial'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={handleTriggerDownloadClick}
                    className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-white hv-keep-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>{isHindi ? 'डेस्कटॉप ऐप इंस्टॉल करें' : 'Install Desktop App'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCheckoutModal(true)}
                    className="px-4 py-2.5 bg-white/15 hover:bg-white/25 border border-white/30 text-white hv-keep-white font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                    <span>{isHindi ? 'लाइसेंस खरीदें' : 'Buy License'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* ENTERPRISE 4-COLUMN FOOTER & TRUST BADGES (KYC COMPLIANT · High Contrast Guaranteed) */}
      <footer id="contact" className="order-last scroll-mt-24 hv-keep-white bg-slate-950 bg-[#0f172a] text-white text-[#f8fafc] border-t border-slate-800 pt-14 pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10 items-start text-left">
          {/* Column 1: HisabVeda Products */}
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <SnaLogo size="sm" showText={false} />
              <span className="text-base font-extrabold tracking-tight text-white text-[#ffffff] hv-keep-white">
                HisabVeda Products
              </span>
            </div>
            <p className="text-xs text-slate-200 text-[#e2e8f0] hv-keep-white leading-relaxed">
              {isHindi ? 'विश्वसनीय भारतीय GST बिलिंग, AI एवं एकाउंटिंग सॉफ़्टवेयर' : 'Trusted Indian GST Billing, AI & Accounting ERP Software'}
            </p>
            <ul className="space-y-2 text-xs">
              <li>
                <button
                  type="button"
                  onClick={() => scrollToMarketingSection('features')}
                  className="text-slate-200 text-[#e2e8f0] hover:text-white transition cursor-pointer"
                >
                  {isHindi ? 'GST बिलिंग व इनवॉइसिंग' : 'GST Billing & Invoicing'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToMarketingSection('video-demo')}
                  className="text-slate-200 text-[#e2e8f0] hover:text-white transition cursor-pointer"
                >
                  {isHindi ? 'AI बिल स्कैनर व GSTR-2B' : 'AI Bill Scanner & GSTR-2B'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToMarketingSection('mobile')}
                  className="text-slate-200 text-[#e2e8f0] hover:text-white transition cursor-pointer"
                >
                  {isHindi ? 'एंड्रॉइड, iPhone व डेस्कटॉप ऐप' : 'Desktop, Android & iPhone ERP'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenCaAuditorMode || onLaunchDemo}
                  className="text-slate-200 text-[#e2e8f0] hover:text-white transition cursor-pointer"
                >
                  {isHindi ? 'CA ऑडिटर पोर्टल (Read-Only)' : 'CA Auditor Portal (Read-Only)'}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => scrollToMarketingSection('pricing')}
                  className="text-[#a5b4fc] hover:text-white font-semibold transition cursor-pointer"
                >
                  {isHindi ? 'प्लान व लॉन्च ऑफर (₹999 से)' : 'Pricing & Launch Plans (From ₹999)'}
                </button>
              </li>
            </ul>
          </div>

          {/* Column 2: Industry Solutions */}
          <div className="space-y-3">
            <h3 className="text-sm font-extrabold tracking-tight text-white text-[#ffffff] hv-keep-white">
              {isHindi ? 'इंडस्ट्री समाधान' : 'Industry Solutions'}
            </h3>
            <ul className="space-y-2 text-xs">
              {(
                [
                  { id: 'GENERAL', label: isHindi ? 'रिटेल, थोक & डिस्ट्रीब्यूटर' : 'Retail & Wholesale Distribution' },
                  { id: 'MEDICAL', label: isHindi ? 'मेडिकल, फार्मेसी व केमिस्ट' : 'Medical & Pharmacy Stores' },
                  { id: 'MANUFACTURING', label: isHindi ? 'मैन्युफैक्चरिंग व BOM ERP' : 'Manufacturing & BOM ERP' },
                  { id: 'SOCIETY', label: isHindi ? 'हाउसिंग सोसायटी व RWA' : 'Housing Society & RWA Billing' },
                  { id: 'TRANSPORT', label: isHindi ? 'ट्रांसपोर्ट व लॉजिस्टिक्स' : 'Transport & Logistics' },
                  { id: 'CA_TAX', label: isHindi ? 'चार्टर्ड अकाउंटेंट & टैक्स' : 'Chartered Accountants & Tax' },
                ] as const
              ).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveIndustryTab(item.id);
                      scrollToMarketingSection('industries');
                    }}
                    className="text-slate-200 text-[#e2e8f0] hover:text-white transition cursor-pointer text-left"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Free Tools & Formats */}
          <div className="space-y-3">
            <h3 className="text-sm font-extrabold tracking-tight text-white text-[#ffffff] hv-keep-white">
              {isHindi ? 'फ्री टूल्स & फ़ॉर्मेट्स' : 'Free Tools & Formats'}
            </h3>
            <ul className="space-y-2 text-xs">
              {(
                [
                  { id: 'GST_CALC', label: isHindi ? 'GST कैलकुलेटर' : 'GST Calculator' },
                  { id: 'GST_INVOICE', label: isHindi ? 'GST इनवॉइस जेनरेटर' : 'Instant GST Invoice Maker' },
                  { id: 'UPI_QR', label: isHindi ? 'UPI पेमेंट QR जेनरेटर' : 'UPI Payment QR Generator' },
                  { id: 'BARCODE', label: isHindi ? 'बारकोड लेबल जेनरेटर' : 'Barcode Label Generator' },
                  { id: 'MIGRATION_CHECKER', label: isHindi ? 'Vyapar (.vyp) व Tally चेकर' : 'Vyapar (.vyp) & Tally Checker' },
                ] as { id: FreeToolId; label: string }[]
              ).map((tool) => (
                <li key={tool.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFreeTool(tool.id);
                      scrollToMarketingSection('free-tools');
                    }}
                    className="text-slate-200 text-[#e2e8f0] hover:text-white transition cursor-pointer text-left"
                  >
                    {tool.label}
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => scrollToMarketingSection('ready-formats')}
                  className="text-[#6ee7b7] hover:text-white font-semibold transition cursor-pointer text-left"
                >
                  {isHindi ? 'सभी 8 रेडी फ़ॉर्मेट्स देखें →' : 'Browse All 8 Ready Formats →'}
                </button>
              </li>
            </ul>
          </div>

          {/* Column 4: Legal Entity, Address & Support */}
          <div className="space-y-2.5 text-xs text-slate-200 text-[#e2e8f0] hv-keep-white">
            <h3 className="text-sm font-extrabold tracking-tight text-white text-[#ffffff] hv-keep-white">
              {isHindi ? 'वैधानिक पता व सहायता' : 'Legal Entity, Address & Support'}
            </h3>
            <div className="leading-relaxed space-y-1">
              <div>
                <span className="text-white text-[#ffffff] hv-keep-white font-semibold">Legal Entity:</span>{' '}
                <span className="text-slate-200 text-[#e2e8f0] hv-keep-white">HisabVeda Infotech</span>
              </div>
              <div>
                <span className="text-white text-[#ffffff] hv-keep-white font-semibold">Address:</span>{' '}
                <span className="text-slate-200 text-[#e2e8f0] hv-keep-white">A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh</span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-white text-[#ffffff] hv-keep-white font-mono font-bold text-xs pt-0.5">
              <PhoneCall className="w-3.5 h-3.5 text-[#6ee7b7] shrink-0" />
              <a href="tel:+918109955303" className="text-white text-[#ffffff] hv-keep-white hover:underline">+91 81099 55303</a>
            </div>
            <div className="text-slate-200 text-[#e2e8f0]">
              Email:{' '}
              <a href="mailto:support@hisabveda.com" className="text-[#6ee7b7] hover:underline font-semibold">
                support@hisabveda.com
              </a>
            </div>
            <div className="text-slate-200 text-[#e2e8f0]">
              Mon–Sat, 10:00 AM – 6:30 PM IST
            </div>
            <div className="text-slate-200 text-[#e2e8f0]">
              <a href="https://hisabveda.com" className="text-[#a5b4fc] hover:underline">
                hisabveda.com
              </a>
              {' · '}
              <a href="https://hisabveda.in" className="text-[#a5b4fc] hover:underline">
                hisabveda.in
              </a>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={handleTriggerDownloadClick}
                className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white text-[#ffffff] hv-keep-white border border-slate-600 font-bold text-[11px] rounded-lg transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#6ee7b7]" />
                <span>{isHindi ? 'फ्री ट्रायल' : 'Free Trial'}</span>
              </button>
              <a
                href={`https://wa.me/918109955303?text=${encodeURIComponent('Namaste, I want to know more / purchase HisabVeda-ERP Accounting Solution.')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-[#ffffff] hv-keep-white font-bold text-[11px] rounded-lg transition inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(true)}
                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-[#ffffff] hv-keep-white font-bold text-[11px] rounded-lg transition cursor-pointer whitespace-nowrap"
              >
                {isHindi ? 'खरीदें' : 'Buy License'}
              </button>
            </div>
          </div>
        </div>

        {/* Trust Badges Strip */}
        <div className="mt-8 pt-6 border-t border-slate-800 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white text-[#ffffff] hv-keep-white text-xs font-bold">
              <span aria-hidden="true" className="text-sm leading-none">🇮🇳</span>
              <span>Made in India</span>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white text-[#ffffff] hv-keep-white text-xs font-bold">
              <Lock className="w-3.5 h-3.5 text-[#6ee7b7] shrink-0" />
              <span>256-Bit SSL Encryption</span>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white text-[#ffffff] hv-keep-white text-xs font-bold">
              <ShieldCheck className="w-3.5 h-3.5 text-[#a5b4fc] shrink-0" />
              <span>MCA Audit Trail Ready</span>
            </div>
          </div>
          <div className="text-[11px] text-slate-300 text-[#cbd5e1] hv-keep-white">
            Rule 11(g) Edit Log · Tenant-Isolated Cloud & Local Storage
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-xs text-slate-200 text-[#e2e8f0] hv-keep-white">
          <div className="text-slate-200 text-[#e2e8f0] hv-keep-white">
            © {new Date().getFullYear()} HisabVeda Infotech. All Rights Reserved.
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <a
              href="/privacy-policy"
              onClick={(e) => {
                e.preventDefault();
                openLegalDoc('PRIVACY');
              }}
              className="text-slate-200 text-[#e2e8f0] hover:text-white transition underline cursor-pointer"
            >
              {isHindi ? 'गोपनीयता नीति' : 'Privacy Policy'}
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                openLegalDoc('TERMS');
              }}
              className="text-slate-200 text-[#e2e8f0] hover:text-white transition underline cursor-pointer"
            >
              {isHindi ? 'नियम व शर्तें' : 'Terms & Conditions'}
            </a>
            <a
              href="/refund-policy"
              onClick={(e) => {
                e.preventDefault();
                openLegalDoc('REFUND');
              }}
              className="text-slate-200 text-[#e2e8f0] hover:text-white transition underline cursor-pointer"
            >
              {isHindi ? 'रिफंड एवं रद्दीकरण नीति' : 'Refund & Cancellation Policy'}
            </a>
            <a
              href="/contact"
              onClick={(e) => {
                e.preventDefault();
                openLegalDoc('CONTACT');
              }}
              className="text-slate-200 text-[#e2e8f0] hover:text-white transition underline cursor-pointer"
            >
              {isHindi ? 'संपर्क करें' : 'Contact Us'}
            </a>
            <a
              href="/about"
              onClick={(e) => {
                e.preventDefault();
                openLegalDoc('ABOUT');
              }}
              className="text-slate-200 text-[#e2e8f0] hover:text-white transition underline cursor-pointer"
            >
              {isHindi ? 'हमारे बारे में' : 'About Us'}
            </a>
            <a
              href="/disclaimer"
              onClick={(e) => {
                e.preventDefault();
                openLegalDoc('DISCLAIMER');
              }}
              className="text-slate-200 text-[#e2e8f0] hover:text-[#fcd34d] transition underline cursor-pointer"
            >
              {isHindi ? 'डिस्क्लेमर' : 'Disclaimer'}
            </a>
          </div>
        </div>
      </footer>
      </div>

      {/* BUY LICENSE / CHECKOUT MODAL (Clean Light Fintech Surface) */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-[95vw] sm:w-full max-w-xl mx-auto max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-5 shadow-2xl relative my-auto text-slate-800 box-border">
            <button
              onClick={() => {
                setShowCheckoutModal(false);
                setInquirySuccess(false);
                setFormError('');
              }}
              className="absolute top-4 right-4 text-slate-500 hover:text-slate-900 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer"
              aria-label="Close checkout"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-lg text-slate-900">
                  {isHindi ? 'Hisabveda ERP लाइसेंस खरीदें' : 'Purchase Software License'}
                </h3>
                <span className="text-xs text-indigo-600 font-bold tabular-nums">
                  {plans[selectedPlan].name} ({formatCurrency(finalPrice, 'INR')})
                </span>
              </div>
            </div>

            {inquirySuccess ? (
              <div className="bg-emerald-50 border border-emerald-200 p-6 rounded-2xl text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-600 mx-auto flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h4 className="text-lg font-extrabold text-emerald-900">
                  {isHindi ? 'धन्यवाद! आपका ऑर्डर अनुरोध तैयार है।' : 'Order Request Created Successfully!'}
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isHindi
                    ? 'कृपया नीचे दिए WhatsApp बटन से अपना ऑर्डर विवरण (+ पेमेंट स्क्रीनशॉट यदि किया हो) भेजें ताकि आपका लाइसेंस तुरंत एक्टिवेट किया जा सके।'
                    : 'Click below to send your order confirmation via WhatsApp (+91 8109955303) for rapid license activation.'}
                </p>
                <div className="p-3 bg-white rounded-xl text-xs font-mono text-indigo-700 border border-slate-200">
                  {isHindi ? 'ऑर्डर रेफ़रेंस संख्या:' : 'Order Reference:'}{' '}
                  <span className="font-bold text-slate-900">{orderRefCode || 'HV-ORD-NEW'}</span>
                </div>
                <a
                  href={`https://wa.me/918109955303?text=${encodeURIComponent(
                    `Namaste Shailendra ji, I ordered Hisabveda ERP (${plans[selectedPlan].name} - ₹${finalPrice}).\nOrder Ref: ${orderRefCode}\nName: ${buyerName}\nBusiness: ${businessName}${buyerGstin ? `\nBuyer GSTIN: ${buyerGstin}` : ''}\nPhone: ${buyerPhone}\nPayment Mode: ${paymentMethod}${upiRef ? `\nUTR/Ref: ${upiRef}` : ''}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-xl transition flex items-center justify-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{isHindi ? 'WhatsApp पर पेमेंट/ऑर्डर भेजें (+91 8109955303)' : 'Send Order on WhatsApp (+91 8109955303)'}</span>
                </a>
                <button
                  onClick={() => {
                    setShowCheckoutModal(false);
                    setInquirySuccess(false);
                    onLaunchDemo();
                  }}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm rounded-xl transition cursor-pointer"
                >
                  {isHindi ? 'लाइव सॉफ़्टवेयर डेमो खोलें' : 'Open Live Software Demo'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleCheckoutSubmit} className="space-y-4 text-xs">
                <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">{plans[selectedPlan].name}</div>
                    <div className="text-xs text-slate-500">
                      {plans[selectedPlan].isLifetime
                        ? (isHindi
                            ? 'लाइफटाइम लाइसेंस + 1 वर्ष क्लाउड फ्री · फ्री Vyapar .vyp व Tally XML इम्पोर्ट'
                            : 'Lifetime License + 1 Yr Cloud Free · Free Vyapar .vyp & Tally XML Import')
                        : (isHindi
                            ? 'वार्षिक लॉन्च प्लान · फ्री Vyapar .vyp व Tally XML डेटा इम्पोर्ट'
                            : 'Annual Launch Plan · Free Vyapar .vyp & Tally XML Import')}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold font-mono tabular-nums text-emerald-700">
                      {formatCurrency(finalPrice, 'INR')}
                    </div>
                    <div className="text-[11px] text-emerald-700 font-semibold">
                      {plans[selectedPlan].isLifetime
                        ? (isHindi ? 'वन-टाइम + 18% GST' : 'One-Time + 18% GST')
                        : (isHindi ? '/वर्ष + 18% GST' : '/Year + 18% GST')}
                    </div>
                  </div>
                </div>

                {formError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">{isHindi ? 'आपका नाम *' : 'Full Name *'}</label>
                    <input
                      type="text"
                      required
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 font-bold mb-1">{isHindi ? 'व्यापार / दुकान का नाम *' : 'Business / Shop Name *'}</label>
                    <input
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Sharma Enterprises"
                      className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 font-bold mb-1">{isHindi ? 'मोबाइल नंबर (WhatsApp) *' : 'WhatsApp Mobile No *'}</label>
                    <input
                      type="tel"
                      required
                      value={buyerPhone}
                      onChange={(e) => setBuyerPhone(e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 font-bold mb-1">{isHindi ? 'ईमेल आईडी' : 'Email Address'}</label>
                    <input
                      type="email"
                      value={buyerEmail}
                      onChange={(e) => setBuyerEmail(e.target.value)}
                      placeholder="rahul@example.com"
                      className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isHindi ? 'आपका GSTIN (वैकल्पिक — केवल रिकॉर्ड हेतु)' : 'Your Business GSTIN (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={buyerGstin}
                    onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
                    placeholder="23AABCU9603R1ZM"
                    className="w-full bg-white border border-slate-300 rounded-xl p-2.5 text-slate-900 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1.5">{isHindi ? 'भुगतान विकल्प चुनें *' : 'Select Payment Mode *'}</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('UPI')}
                      className={`p-2.5 rounded-xl border text-center font-bold transition cursor-pointer ${
                        paymentMethod === 'UPI' ? 'bg-indigo-50 border-indigo-500 text-indigo-700' : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      UPI QR Code
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('RAZORPAY')}
                      className={`p-2.5 rounded-xl border text-center font-bold transition cursor-pointer ${
                        paymentMethod === 'RAZORPAY' ? 'bg-indigo-50 border-indigo-500 text-indigo-700' : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      Razorpay Online
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('BANK')}
                      className={`p-2.5 rounded-xl border text-center font-bold transition cursor-pointer ${
                        paymentMethod === 'BANK' ? 'bg-indigo-50 border-indigo-500 text-indigo-700' : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      Bank NEFT
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('CONTACT')}
                      className={`p-2.5 rounded-xl border text-center font-bold transition cursor-pointer ${
                        paymentMethod === 'CONTACT' ? 'bg-indigo-50 border-indigo-500 text-indigo-700' : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      Call Me Back
                    </button>
                  </div>
                </div>

                {paymentMethod === 'UPI' && (
                  hasConfiguredUpi ? (
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-center gap-4">
                      <div className="bg-white p-2 rounded-xl shrink-0 border border-slate-200 shadow-sm">
                        {configuredQrDataUrl ? (
                          <img
                            src={configuredQrDataUrl}
                            alt="HisabVeda Bank UPI QR Code"
                            className="w-28 h-28 object-contain rounded-lg"
                          />
                        ) : (
                          <QRCodeSVG value={upiPayUri} size={104} level="M" includeMargin={false} />
                        )}
                      </div>
                      <div className="space-y-1.5 flex-1 w-full">
                        <div className="font-bold text-slate-900 text-xs">
                          {isHindi ? 'Google Pay / PhonePe / Paytm से स्कैन करें' : 'Scan & Pay via Google Pay / PhonePe / Paytm'}
                        </div>
                        <div className="text-xs text-slate-600">
                          Payee: <span className="text-slate-900 font-semibold">{payeeDisplayName}</span> · Amount:{' '}
                          <span className="text-indigo-700 font-bold tabular-nums">{formatCurrency(finalPrice, 'INR')}</span>
                        </div>
                        {configuredUpiId && (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs text-emerald-700 font-mono font-bold">UPI: {configuredUpiId}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(configuredUpiId);
                                setUpiCopied(true);
                                setTimeout(() => setUpiCopied(false), 2000);
                              }}
                              className="text-[11px] bg-white hover:bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-300 flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{upiCopied ? 'Copied!' : 'Copy UPI'}</span>
                            </button>
                          </div>
                        )}
                        <input
                          type="text"
                          value={upiRef}
                          onChange={(e) => setUpiRef(e.target.value)}
                          placeholder={isHindi ? 'भुगतान के बाद 12-digit UTR नंबर लिखें (वैकल्पिक)' : 'Enter 12-digit UTR / Ref No (Optional)'}
                          className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-900 font-mono text-xs"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 space-y-2.5 text-xs text-amber-950">
                      <div className="font-bold text-slate-900">
                        {isHindi ? 'तुरंत UPI / पेमेंट लिंक प्राप्त करें' : 'Instant UPI Payment Link via Official Support'}
                      </div>
                      <p className="font-semibold text-amber-900">
                        Contact +91 8109955303 on WhatsApp for instant payment link.
                      </p>
                      <a
                        href={`https://wa.me/918109955303?text=${encodeURIComponent(
                          `Hello HisabVeda Team, please share an instant payment link for ${currentPlanObj.name} (${currentPlanObj.isLifetime ? `Lifetime License - ₹${finalPrice} One-Time + 18% GST` : `Annual Plan - ₹${finalPrice}/Year + 18% GST`}). Name: ${buyerName || 'Customer'}, Business: ${businessName || 'N/A'}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'WhatsApp पर पेमेंट लिंक माँगें (+91 8109955303)' : 'WhatsApp +91 8109955303 for Payment Link'}</span>
                      </a>
                    </div>
                  )
                )}

                {paymentMethod === 'RAZORPAY' && (
                  <div className="p-4 bg-indigo-50/70 rounded-xl border border-indigo-200 space-y-3 text-xs text-indigo-950">
                    <div className="font-extrabold flex items-center gap-2 text-indigo-900">
                      <Zap className="w-4 h-4 text-indigo-600" />
                      <span>Instant Online Checkout via Razorpay Gateway</span>
                    </div>
                    {rzpKey ? (
                      <>
                        <p className="text-slate-600 leading-relaxed">
                          Pay securely with UPI, Credit/Debit Card, NetBanking, or Wallet. Your license key and official order receipt will be generated after payment verification.
                        </p>
                        <button
                          type="button"
                          onClick={async () => {
                            const digits = buyerPhone.replace(/\D/g, '');
                            if (digits.length < 10 || !buyerName.trim()) {
                              setFormError('Please fill Full Name and WhatsApp Mobile No before paying via Razorpay.');
                              return;
                            }
                            const loaded = await new Promise((res) => {
                              if ((window as any).Razorpay) return res(true);
                              const s = document.createElement('script');
                              s.src = 'https://checkout.razorpay.com/v1/checkout.js';
                              s.onload = () => res(true);
                              s.onerror = () => res(false);
                              document.body.appendChild(s);
                            });
                            if (!loaded) {
                              setFormError('Unable to load Razorpay SDK. Please contact +91 8109955303 on WhatsApp for instant payment link.');
                              return;
                            }
                            const rzp = new (window as any).Razorpay({
                              key: rzpKey,
                              amount: finalPrice * 100,
                              currency: 'INR',
                              name: 'HisabVeda Infotech',
                              description: `${plans[selectedPlan].name} (Annual Launch Plan)`,
                              handler: (response: any) => {
                                setUpiRef(response.razorpay_payment_id || 'RZP-PAID');
                                setInquirySuccess(true);
                              },
                              prefill: {
                                name: buyerName,
                                email: buyerEmail || 'support@hisabveda.com',
                                contact: buyerPhone,
                              },
                              theme: { color: '#4f46e5' },
                            });
                            rzp.open();
                          }}
                          className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Zap className="w-4 h-4" />
                          <span>Pay {formatCurrency(finalPrice, 'INR')} Securely Now</span>
                        </button>
                      </>
                    ) : (
                      <div className="p-3 bg-white rounded-xl border border-amber-200 space-y-2 text-amber-950">
                        <p className="font-semibold">
                          Contact +91 8109955303 on WhatsApp for instant payment link.
                        </p>
                        <a
                          href={`https://wa.me/918109955303?text=${encodeURIComponent(
                            `Hello HisabVeda Team, please send an instant payment link for ${currentPlanObj.name} (${currentPlanObj.isLifetime ? `Lifetime License - ₹${finalPrice} One-Time + 18% GST` : `Annual Plan - ₹${finalPrice}/Year + 18% GST`}).`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>WhatsApp +91 8109955303</span>
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {paymentMethod === 'BANK' && (
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 text-xs text-slate-600">
                    <div className="font-bold text-indigo-700">
                      {isHindi ? 'बैंक ट्रांसफर / IMPS / NEFT विवरण:' : 'Direct Bank Transfer / NEFT / IMPS:'}
                    </div>
                    <div>
                      Account Holder: <span className="text-slate-900 font-semibold">Shailendra Banwar</span>
                    </div>
                    <div>
                      {isHindi
                        ? 'बैंक खाता नंबर व IFSC के लिए ऑर्डर सबमिट करें या WhatsApp करें: '
                        : 'Submit inquiry or WhatsApp/Call for Account No & IFSC: '}
                      <span className="font-mono text-emerald-700 font-bold">+91 8109955303</span>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{isHindi ? 'ऑर्डर एवं एक्टिवेशन अनुरोध भेजें' : 'Submit Order & Request License Key'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* CUSTOM YOUTUBE VIDEO EMBED MODAL */}
      {showEmbedVideoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-[95vw] sm:w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4 shadow-2xl relative text-slate-800 box-border">
            <button
              onClick={() => setShowEmbedVideoModal(false)}
              className="absolute top-4 right-4 text-slate-500 hover:text-slate-900 p-2 rounded-xl bg-slate-100 cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
                <Video className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-slate-900">
                  {isHindi ? 'अपना YouTube डेमो लिंक जोड़ें' : 'Attach Official YouTube Demo'}
                </h3>
                <span className="text-xs text-slate-500">
                  {isHindi ? 'यूट्यूब वीडियो का लिंक पेस्ट करें' : 'Paste a YouTube watch or embed link'}
                </span>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">YouTube Video URL:</label>
                <input
                  type="url"
                  value={embedInputUrl}
                  onChange={(e) => setEmbedInputUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full bg-white border border-slate-300 rounded-xl p-3 text-slate-900 font-mono"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCustomVideoEmbedUrl(embedInputUrl.trim());
                    setShowEmbedVideoModal(false);
                  }}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition cursor-pointer"
                >
                  {isHindi ? 'वीडियो चलाएँ' : 'Save & Show Video'}
                </button>
                {(customVideoEmbedUrl || embedInputUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomVideoEmbedUrl('');
                      setEmbedInputUrl('');
                      setShowEmbedVideoModal(false);
                    }}
                    className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition cursor-pointer"
                  >
                    {isHindi ? 'हटाएँ' : 'Reset'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LEGAL, CONTACT & POLICY MODAL (URL-Addressable for Payment Gateway KYC) */}
      {activeLegalDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl w-[95vw] sm:w-full max-w-2xl mx-auto max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4 shadow-2xl relative text-xs sm:text-sm text-slate-600 box-border">
            <button
              onClick={() => openLegalDoc(null)}
              className="absolute top-4 right-4 text-slate-500 hover:text-slate-900 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer"
              aria-label="Close legal notice"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex flex-wrap gap-1.5 pr-10">
              {(['ABOUT', 'CONTACT', 'TERMS', 'PRIVACY', 'REFUND', 'DISCLAIMER'] as const).map((docKey) => (
                <button
                  key={docKey}
                  type="button"
                  onClick={() => openLegalDoc(docKey)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    activeLegalDoc === docKey
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {docKey === 'ABOUT'
                    ? 'About Us'
                    : docKey === 'CONTACT'
                    ? 'Contact Us'
                    : docKey === 'TERMS'
                    ? 'Terms & Conditions'
                    : docKey === 'PRIVACY'
                    ? 'Privacy Policy'
                    : docKey === 'REFUND'
                    ? 'Refund & Cancellation'
                    : 'Disclaimer'}
                </button>
              ))}
            </div>

            <h3 className="text-lg font-extrabold text-slate-900">
              {activeLegalDoc === 'TERMS'
                ? 'Terms & Conditions'
                : activeLegalDoc === 'PRIVACY'
                ? 'Privacy Policy'
                : activeLegalDoc === 'REFUND'
                ? 'Refund & Cancellation Policy'
                : activeLegalDoc === 'CONTACT'
                ? 'Contact Us'
                : activeLegalDoc === 'ABOUT'
                ? 'About HisabVeda Infotech'
                : 'Software & Statutory Disclaimer'}
            </h3>

            <div className="space-y-3 leading-relaxed max-h-[60vh] overflow-y-auto pr-1 text-slate-700">
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-900 font-medium">
                Legal Entity: <strong className="font-bold">HisabVeda Infotech</strong> · Address: A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh · Website: https://hisabveda.com · Phone/WhatsApp: +91 8109955303
              </div>

              {activeLegalDoc === 'ABOUT' && (
                <>
                  <p>1. <strong className="text-slate-900">HisabVeda Infotech</strong> (<a href="https://hisabveda.com" className="text-indigo-600 underline">https://hisabveda.com</a>) develops HisabVeda ERP, providing GST Billing, Inventory, Accounting, Payroll, E-Invoicing, and AI Document Automation software built for Indian businesses.</p>
                  <p>2. We serve retail shops, wholesalers, distributors, schools &amp; coaching institutes, service providers, and Chartered Accountants with Hindi &amp; English bilingual ERP accessible on Windows Desktop (.zip Setup), Web Browser, and Mobile PWA.</p>
                  <p>3. Transparent Pricing (INR + 18% GST, all plans include a 15-Day Free Trial): Starter Solo Billing (₹999/Year, Regular ₹2,499/Year), Business Pro (₹3,499 One-Time, Regular ₹6,999 — Lifetime License + 1 Yr Cloud Free; optional ₹499/yr from Year 2), Enterprise Multi-User (₹5,999 One-Time, Regular ₹9,999 — Lifetime License + 1 Yr Cloud Free; optional ₹799/yr from Year 2), and CA / Society / Custom Edition (₹9,999 One-Time, Regular ₹15,999 — Lifetime License + 1 Yr Cloud Free; optional ₹999/yr from Year 2).</p>
                </>
              )}

              {activeLegalDoc === 'CONTACT' && (
                <div className="space-y-2.5 p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="font-extrabold text-slate-900 text-sm">HisabVeda Infotech</p>
                  <p><strong className="text-slate-900">Address:</strong> A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh</p>
                  <p><strong className="text-slate-900">Website:</strong> <a href="https://hisabveda.com" className="text-indigo-600 underline font-semibold">https://hisabveda.com</a></p>
                  <p><strong className="text-slate-900">Email:</strong> <a href="mailto:support@hisabveda.com" className="text-indigo-600 underline font-semibold">support@hisabveda.com</a></p>
                  <p><strong className="text-slate-900">Phone / WhatsApp:</strong> <a href="tel:+918109955303" className="font-mono font-semibold text-slate-900 hover:underline">+91 81099 55303</a></p>
                  <p><strong className="text-slate-900">Support Hours:</strong> Mon–Sat, 10:00 AM – 6:30 PM IST.</p>
                </div>
              )}

              {activeLegalDoc === 'TERMS' && (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Last Updated: November 26, 2026</p>
                  <p>
                    Welcome to HisabVeda (<a href="https://hisabveda.com" className="text-indigo-600 underline">https://hisabveda.com</a>), a product of HisabVeda Infotech. Upon payment, we grant a non-exclusive, non-transferable software license for your business account. Reselling or unauthorized sharing of license keys is prohibited. Users must verify GSTIN, HSN/SAC codes, and tax filings on the official GST portal. All prices are in INR. These terms are governed by the laws of India, with exclusive jurisdiction in Bhopal, Madhya Pradesh, India.
                  </p>
                </div>
              )}

              {activeLegalDoc === 'PRIVACY' && (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Effective Date: November 26, 2026</p>
                  <p>
                    HisabVeda (operated by HisabVeda Infotech, located at A3/401 Fortune Soumya Heritage, Behind IPS School, 11 Mile Misrod, Huzur, Bhopal - 462047, Madhya Pradesh) respects your privacy. We collect account, GSTIN, billing, and device activation details solely to provide GST accounting, E-Invoicing, and license verification services. Payments are securely processed via authorized gateways (Razorpay/Cashfree); we never store card/UPI credentials. We do not sell user data. For privacy or data deletion requests, contact <a href="mailto:support@hisabveda.com" className="text-indigo-600 underline font-semibold">support@hisabveda.com</a>.
                  </p>
                </div>
              )}

              {activeLegalDoc === 'REFUND' && (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Last Updated: November 26, 2026</p>
                  <p>
                    Customers are encouraged to test the free trial/demo before purchasing. Full refunds are eligible within 7 calendar days of initial purchase only if a verified critical technical defect cannot be resolved by our support team within 72 business hours. No refunds apply after 7 days, on license renewals, or after commercial billing usage. Recurring subscriptions may be cancelled anytime before the next billing cycle via <a href="mailto:support@hisabveda.com" className="text-indigo-600 underline font-semibold">support@hisabveda.com</a>. Approved refunds are credited within 5 to 7 business days to the original payment method.
                  </p>
                </div>
              )}

              {activeLegalDoc === 'DISCLAIMER' && (
                <>
                  <p>1. HisabVeda Infotech provides accounting productivity software. GSTR-1/2B/3B summaries, TDS reports, and E-Way Bill JSONs are prepared solely from user-entered data—users and their Chartered Accountants must verify statutory filings before submission on GST/Income Tax portals.</p>
                  <p>2. AI bill scanning, bank statement parsing, and GSTIN lookups are assistive automation aids; users must verify extracted values prior to final voucher saving.</p>
                  <p>3. Users operating in Personal Device Local Mode are responsible for maintaining periodic offline JSON backups prior to OS resets or clearing browser storage.</p>
                </>
              )}
            </div>

            <button
              onClick={() => openLegalDoc(null)}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition cursor-pointer"
            >
              {isHindi ? 'बंद करें / वेबसाइट पर वापस जाएँ' : 'Close & Return to Website'}
            </button>
          </div>
        </div>
      )}

      {/* Mandatory Lead Capture Modal ("Download HisabVeda Free Trial") */}
      {showDownloadRegModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={handleCloseDownloadModal}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-[95vw] sm:w-full max-w-md mx-auto max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl relative text-slate-800 box-border"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleCloseDownloadModal}
              disabled={dlSubmitting}
              aria-label="Close modal"
              className="absolute top-4 right-4 text-slate-500 hover:text-slate-900 p-2 rounded-xl bg-slate-100 cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 pr-8">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-slate-900">
                  {isHindi ? 'HisabVeda फ्री ट्रायल डाउनलोड करें' : 'Download HisabVeda Free Trial'}
                </h3>
                <span className="text-xs text-emerald-700 font-semibold">
                  {isHindi
                    ? '15-दिन का पूर्ण फ्री ट्रायल • Windows Desktop (.zip)'
                    : '15-Day Full Free Trial • Windows Desktop (.zip)'}
                </span>
              </div>
            </div>

            {dlSubmittedThankYou ? (
              <div className="space-y-4 py-2 text-xs">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-emerald-900">
                  <div className="flex items-center gap-2 font-extrabold text-sm text-emerald-800">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span>
                      {isHindi
                        ? 'धन्यवाद! आपका HisabVeda ERP ऐप तैयार है...'
                        : 'Thank You! Your HisabVeda ERP workspace is ready...'}
                    </span>
                  </div>
                  <p className="leading-relaxed text-emerald-800">
                    {isHindi
                      ? 'सीधे 15-दिन का फ्री ट्रायल शुरू करने के लिए नीचे Open ERP Workspace दबाएँ या ब्राउज़र के Install (⊕) आइकन से पिन करें।'
                      : 'Click Open ERP Workspace (/?mode=app) below to launch your 15-day Free Trial immediately, or click Install (⊕) in your browser address bar.'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    onClick={openErpWorkspaceDirectly}
                    className="flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl transition shadow cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Laptop className="w-4 h-4 shrink-0" />
                    <span>{isHindi ? 'ERP वर्कस्पेस खोलें (/?mode=app)' : 'Open ERP Workspace (/?mode=app)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseDownloadModal}
                    className="py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition cursor-pointer font-bold"
                  >
                    {isHindi ? 'बंद करें' : 'Close'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleDownloadRegSubmit} className="space-y-3 text-xs">
                <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-100 text-[11px] text-indigo-900 font-medium">
                  {isHindi
                    ? '15-दिन का फ्री ट्रायल व Windows इंस्टॉलर (.zip) डाउनलोड अनलॉक करने के लिए नीचे अपना विवरण भरें।'
                    : 'Enter your details below to unlock your 15-day Free Trial & start the Windows installer (.zip) download.'}
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isHindi ? 'पूरा नाम / व्यवसाय का नाम (Full Name / Business Name) *' : 'Full Name / Business Name *'}
                  </label>
                  <input
                    type="text"
                    value={dlFullOrBusinessName}
                    onChange={(e) => setDlFullOrBusinessName(e.target.value)}
                    placeholder={isHindi ? 'जैसे: राहुल शर्मा / शर्मा ट्रेडर्स' : 'e.g. Rahul Sharma / Sharma Traders'}
                    required
                    minLength={2}
                    maxLength={160}
                    className="w-full bg-white border border-slate-300 focus:border-emerald-600 rounded-xl px-3 py-2.5 text-slate-900 text-xs outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isHindi ? 'मोबाइल / WhatsApp नंबर (+91) *' : 'Mobile / WhatsApp Number (+91) *'}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-slate-500 font-mono font-semibold">+91</span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={dlMobile}
                      onChange={(e) => setDlMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="9876543210"
                      required
                      pattern="[6-9][0-9]{9}"
                      className="w-full bg-white border border-slate-300 focus:border-emerald-600 rounded-xl pl-12 pr-3 py-2.5 text-slate-900 font-mono text-xs outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">
                    {isHindi ? 'ईमेल आईडी (Email ID) *' : 'Email ID *'}
                  </label>
                  <input
                    type="email"
                    value={dlEmail}
                    onChange={(e) => setDlEmail(e.target.value)}
                    placeholder="owner@business.com"
                    required
                    maxLength={200}
                    className="w-full bg-white border border-slate-300 focus:border-emerald-600 rounded-xl px-3 py-2.5 text-slate-900 text-xs outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">
                      {isHindi ? 'व्यवसाय का प्रकार (Business Type) *' : 'Business Type *'}
                    </label>
                    <select
                      value={dlBusinessType}
                      onChange={(e) => setDlBusinessType(e.target.value)}
                      required
                      className="w-full bg-white border border-slate-300 focus:border-emerald-600 rounded-xl px-3 py-2.5 text-slate-900 text-xs outline-none"
                    >
                      <option value="">{isHindi ? 'व्यापार चुनें...' : 'Select Business Type...'}</option>
                      {WEBSITE_LEAD_BUSINESS_TYPES.map((bt) => (
                        <option key={bt} value={bt}>
                          {bt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-700 font-bold mb-1">
                      {isHindi ? 'शहर (City - वैकल्पिक)' : 'City (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={dlCity}
                      onChange={(e) => setDlCity(e.target.value)}
                      placeholder={isHindi ? 'जैसे: भोपाल / इंदौर' : 'e.g. Bhopal / Delhi'}
                      maxLength={100}
                      className="w-full bg-white border border-slate-300 focus:border-emerald-600 rounded-xl px-3 py-2.5 text-slate-900 text-xs outline-none"
                    />
                  </div>
                </div>

                {dlError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                    {dlError}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={dlSubmitting}
                    className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold rounded-xl transition shadow cursor-pointer text-xs flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>
                      {dlSubmitting
                        ? isHindi
                          ? 'डाउनलोड तैयार हो रहा है...'
                          : 'Preparing Download...'
                        : isHindi
                        ? 'फ्री ट्रायल डाउनलोड करें (.zip)'
                        : 'Start 15-Day Free Trial Download'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseDownloadModal}
                    disabled={dlSubmitting}
                    className="py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition cursor-pointer text-xs font-bold disabled:opacity-50"
                  >
                    {isHindi ? 'रद्द करें' : 'Cancel'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Visual Browser Install Fallback Guide Modal (No Unsigned .exe SmartScreen Warnings) */}
      {showVisualInstallModal && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={() => setShowVisualInstallModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-[95vw] sm:w-full max-w-md mx-auto max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl relative text-slate-800 box-border"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowVisualInstallModal(false)}
              aria-label="Close install guide"
              className="absolute top-4 right-4 text-slate-500 hover:text-slate-900 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 pr-8">
              <img
                src="/pwa-192x192.png"
                alt="HisabVeda ERP"
                className="w-11 h-11 rounded-xl bg-white border border-slate-200 p-0.5 shadow-sm shrink-0"
              />
              <div className="min-w-0">
                <h3 className="font-extrabold text-base text-slate-900 leading-tight">
                  {isStandaloneOrInstalled
                    ? isHindi
                      ? 'HisabVeda ERP पहले से इंस्टॉल है!'
                      : 'HisabVeda ERP Is Ready to Launch!'
                    : isHindi
                      ? '1-क्लिक में HisabVeda ERP इंस्टॉल करें'
                      : 'Install HisabVeda ERP in 1 Click'}
                </h3>
                <p className="text-xs text-emerald-700 font-semibold mt-0.5">
                  {isHindi
                    ? 'सुरक्षित ब्राउज़र इंस्टॉल • कोई SmartScreen चेतावनी नहीं'
                    : 'Safe browser install • Zero Windows SmartScreen warnings'}
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-2">
              <div className="flex items-start gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  {isStandaloneOrInstalled
                    ? isHindi
                      ? 'ऐप पहले से इंस्टॉल है! नीचे क्लिक करके सीधे ERP वर्कस्पेस खोलें।'
                      : 'Already installed! Click below to launch the ERP workspace (/?mode=app) immediately.'
                    : isHindi
                      ? '1-स्टेप निर्देश: यदि ऐप पहले से इंस्टॉल है तो नीचे से सीधे ERP खोलें, या ब्राउज़र एड्रेस बार में Install (⊕) दबाएँ।'
                      : '1-Step Guide: Already installed? Open the ERP workspace directly below — or click Install (⊕) in Chrome/Edge address bar to pin it in 1 click.'}
                </span>
              </div>
              <a
                href="/?mode=app"
                onClick={(e) => {
                  e.preventDefault();
                  openErpWorkspaceDirectly();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Laptop className="w-4 h-4 shrink-0" />
                <span>{isHindi ? 'अभी ERP वर्कस्पेस खोलें (/?mode=app)' : 'Open ERP Workspace Now (/?mode=app)'}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>

            {/* Screenshot-Style Browser Address Bar Visual Guide */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                {isHindi ? 'तरीका 1: एड्रेस बार में Install (⊕) आइकन दबाएँ' : 'Option 1: Click Install (⊕) in Address Bar'}
              </div>

              <div className="rounded-lg border border-slate-300 bg-white shadow-sm overflow-hidden">
                {/* Browser Top Bar Dots */}
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 border-b border-slate-200">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <span className="ml-2 text-[10px] font-semibold text-slate-500 truncate">Chrome / Edge</span>
                </div>
                {/* Address Bar Mockup */}
                <div className="p-2 flex items-center gap-2">
                  <div className="flex-1 flex items-center justify-between gap-2 rounded-full bg-slate-100 border border-slate-200 px-3 py-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Lock className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span className="text-[11px] font-mono text-slate-700 truncate">hisabveda.in</span>
                    </div>
                    <span
                      className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-600 text-white shadow ring-4 ring-emerald-200 animate-pulse shrink-0"
                      aria-hidden="true"
                    >
                      <PlusCircle className="w-4 h-4" />
                    </span>
                  </div>
                  <span className="p-1 text-slate-500 shrink-0" aria-hidden="true">
                    <MoreVertical className="w-4 h-4" />
                  </span>
                </div>
              </div>

              {/* Arrow pointing directly to the Install (⊕) icon */}
              <div className="flex items-start justify-end pr-6 -mt-1.5">
                <div className="flex flex-col items-center">
                  <svg
                    viewBox="0 0 28 24"
                    className="w-6 h-5 text-emerald-600 drop-shadow-sm"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M14 22V4M14 4L6 12M14 4L22 12"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className="mt-0.5 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10.5px] font-extrabold shadow-sm whitespace-nowrap">
                    {isHindi ? 'यहाँ Install (⊕) दबाएँ!' : 'Click Install (⊕) here!'}
                  </span>
                </div>
              </div>
            </div>

            {/* Option 2: Browser Menu Guide */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs text-slate-700">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                {isHindi ? 'तरीका 2: ब्राउज़र मेनू (⋮) से इंस्टॉल करें' : 'Option 2: Install via Browser Menu (⋮)'}
              </div>
              <div className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <p className="leading-snug">
                  {isHindi ? (
                    <>ऊपर दाईं ओर <strong>3 डॉट्स (⋮)</strong> मेनू खोलें → <strong>Save &amp; Share / Apps</strong> → <strong>&quot;Install HisabVeda ERP&quot;</strong> चुनें।</>
                  ) : (
                    <>Click the <strong>3-dots menu (⋮)</strong> at the top right → <strong>Save &amp; Share / Apps</strong> → <strong>&quot;Install HisabVeda ERP&quot;</strong>.</>
                  )}
                </p>
              </div>
              <div className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <p className="leading-snug">
                  {isHindi ? (
                    <><strong>Safari (iPhone / Mac):</strong> <strong>Share</strong> बटन दबाएँ → <strong>Add to Home Screen / Dock</strong> चुनें।</>
                  ) : (
                    <><strong>Safari (iPhone / Mac):</strong> Tap <strong>Share</strong> → <strong>Add to Home Screen / Dock</strong>.</>
                  )}
                </p>
              </div>
            </div>

            {isInsidePreviewIframe && (
              <a
                href={openWebAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isHindi
                    ? '1-क्लिक इंस्टॉल के लिए नई टैब में खोलें'
                    : 'Open in New Tab for 1-Click Install'}
                </span>
              </a>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              <button
                type="button"
                onClick={openErpWorkspaceDirectly}
                className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Laptop className="w-4 h-4 shrink-0" />
                <span>{isHindi ? 'अभी वेब ऐप खोलें' : 'Open Web App Now'}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => setShowVisualInstallModal(false)}
                className="py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                {isHindi ? 'बंद करें' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COMPACT COLLAPSIBLE BOTTOM-RIGHT QUICK SUPPORT WIDGET & BACK-TO-TOP */}
      <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2.5 max-w-[calc(100vw-2rem)]">
        {quickHelpOpen && (
          <div
            className={`w-72 rounded-2xl border shadow-2xl p-4 space-y-3 transition-all ${
              isSiteDark
                ? 'bg-slate-900 border-slate-700 text-slate-100'
                : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className={`text-xs font-extrabold truncate ${isSiteDark ? 'text-white' : 'text-slate-900'}`}>
                  {isHindi ? 'HisabVeda सेल्स व सहायता' : 'HisabVeda Quick Support'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setQuickHelpOpen(false)}
                aria-label="Close quick support"
                className={`p-1 rounded-lg cursor-pointer ${
                  isSiteDark ? 'text-slate-400 hover:bg-slate-800 hover:text-white' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className={`text-[11px] leading-relaxed ${isSiteDark ? 'text-slate-300' : 'text-slate-600'}`}>
              {isHindi
                ? 'लाइव डेमो, Vyapar/Tally डेटा ट्रांसफर या लाइसेंस सहायता के लिए तुरंत जुड़ें।'
                : 'Connect with our team for a guided demo, Vyapar/Tally migration, or licensing help.'}
            </p>

            <div className="flex flex-col gap-2">
              <a
                href={whatsappHelpUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setQuickHelpOpen(false)}
                className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white hv-keep-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span>WhatsApp Sales (+91 81099 55303)</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setQuickHelpOpen(false);
                  navigateToPageSection('CONTACT');
                }}
                className={`w-full py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                  isSiteDark
                    ? 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-indigo-300'
                    : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                <span>{isHindi ? 'लाइव डेमो शेड्यूल करें' : 'Schedule Live Demo'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          {showBackToTop && (
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Back to Top"
              className={`px-3 py-2 rounded-full border shadow-lg transition-all flex items-center gap-1 text-xs font-bold cursor-pointer ${
                isSiteDark
                  ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100'
                  : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
              }`}
            >
              <ChevronUp className="w-4 h-4 shrink-0" />
              <span>Top</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setQuickHelpOpen((prev) => !prev)}
            aria-expanded={quickHelpOpen}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white hv-keep-white rounded-full shadow-xl transition-all flex items-center gap-1.5 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span>{isHindi ? 'मदद चाहिए?' : 'Need Help?'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
