import React, { useEffect, useRef, useState } from 'react';
import { 
  LayoutDashboard, 
  Receipt, 
  ShoppingBag,
  BookOpen, 
  Landmark, 
  FileCheck2, 
  Package, 
  Users, 
  Settings, 
  FileSpreadsheet,
  ArrowRightLeft,
  PieChart,
  PiggyBank,
  ShieldCheck,
  Database,
  X,
  Check,
  Sparkles,
  ScanBarcode,
  ToggleRight,
  KeyRound,
  FolderArchive,
  UtensilsCrossed,
  Globe2,
  ArrowUpRight,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquareHeart,
  Factory,
  Building2,
  GraduationCap,
  BarChart3
} from 'lucide-react';
import { SnaLogo } from './SnaLogo';
import { PWAInstallButton } from './Common/PWAInstallButton';
import { BusinessType, IndustryPreset, UserRole } from '../types';
import { canAccessTab, normalizeUserRole, ROLE_METADATA } from '../utils/rbac';
import { AppConfiguration, isNavTabEnabled, loadAppConfig } from '../utils/appConfig';
import { getDisplayAppVersion } from '../utils/version';

export type NavTab = 
  | 'dashboard'
  | 'pos'
  | 'restaurant-pos'
  | 'society'
  | 'school'
  | 'invoices'
  | 'purchases'
  | 'vouchers'
  | 'reconciliation'
  | 'payroll'
  | 'tax'
  | 'ledger'
  | 'statements'
  | 'mis-reports'
  | 'analytics'
  | 'ca-audit'
  | 'budgeting'
  | 'audit'
  | 'items'
  | 'manufacturing'
  | 'parties'
  | 'utilities'
  | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isHindi: boolean;
  unreconciledCount: number;
  pendingInvoicesCount: number;
  lowStockCount?: number;
  isCustomerView?: boolean;
  activeUserRole?: UserRole;
  mobileMenuOpen?: boolean;
  onToggleMobileMenu?: (open: boolean) => void;
  appConfig?: AppConfiguration;
  barcodePosEnabled?: boolean;
  onToggleBarcodePos?: (nextEnabled?: boolean) => void;
  onOpenFeaturesModal?: () => void;
  softwareVersion?: string;
  onOpenAdminLicenseGenerator?: () => void;
  isOwner?: boolean;
  allowPayroll?: boolean;
  businessType?: BusinessType;
  industryPreset?: IndustryPreset | string;
  industryType?: IndustryPreset | string;
  onOpenWebsite?: () => void;
  onOpenFeedback?: () => void;
}

interface MenuItem {
  id: NavTab;
  label: string;
  category: 'core' | 'masters' | 'reports' | 'tools';
  categoryLabelHindi: string;
  categoryLabelEng: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  shortcut?: string | null;
  countAlert?: number;
  countColor?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  isHindi,
  unreconciledCount,
  pendingInvoicesCount,
  lowStockCount = 0,
  isCustomerView = false,
  activeUserRole = 'ADMIN',
  mobileMenuOpen: controlledOpen,
  onToggleMobileMenu,
  appConfig,
  barcodePosEnabled,
  onToggleBarcodePos,
  onOpenFeaturesModal,
  softwareVersion,
  onOpenAdminLicenseGenerator,
  isOwner = false,
  allowPayroll = true,
  businessType = 'GENERAL',
  industryPreset,
  industryType,
  onOpenWebsite,
  onOpenFeedback
}) => {
  const effectiveConfig = appConfig || loadAppConfig();
  const isPosActive =
    typeof barcodePosEnabled === 'boolean'
      ? barcodePosEnabled
      : Boolean(effectiveConfig.enableBarcodePos && !effectiveConfig.accountingWithoutInventory);
  const [internalOpen, setInternalOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && localStorage.getItem('hv_sidebar_collapsed_v1') === '1';
    } catch {
      return false;
    }
  });
  const toggleDesktopCollapse = () => {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('hv_sidebar_collapsed_v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const versionClickCountRef = useRef(0);
  const versionClickTimerRef = useRef<number | null>(null);

  const handleVersionBadgeClick = () => {
    if (!onOpenAdminLicenseGenerator) return;
    versionClickCountRef.current += 1;
    if (versionClickTimerRef.current) {
      window.clearTimeout(versionClickTimerRef.current);
    }
    if (versionClickCountRef.current >= 5) {
      versionClickCountRef.current = 0;
      versionClickTimerRef.current = null;
      onOpenAdminLicenseGenerator();
      return;
    }
    versionClickTimerRef.current = window.setTimeout(() => {
      versionClickCountRef.current = 0;
      versionClickTimerRef.current = null;
    }, 3000);
  };

  const isMenuOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setMenuOpen = (open: boolean) => {
    if (onToggleMobileMenu) {
      onToggleMobileMenu(open);
    } else {
      setInternalOpen(open);
    }
  };

  // Fallback mobile back-button history sync when Sidebar is rendered standalone (uncontrolled).
  // When controlled by App.tsx, App.tsx coordinates the unified modal -> drawer -> tab -> exit priority stack.
  const prevStandaloneOpenRef = useRef(false);
  useEffect(() => {
    if (controlledOpen !== undefined || typeof window === 'undefined') return;
    if (internalOpen && !prevStandaloneOpenRef.current) {
      try {
        if (window.history?.pushState && window.location.protocol !== 'file:') {
          window.history.pushState({ hvSidebarOpen: true }, '', window.location.href);
        }
      } catch {
        // ignore history push errors
      }
    }
    prevStandaloneOpenRef.current = internalOpen;
  }, [controlledOpen, internalOpen]);

  useEffect(() => {
    if (controlledOpen !== undefined || typeof window === 'undefined') return;
    const handleStandalonePopState = () => {
      if (prevStandaloneOpenRef.current) {
        setInternalOpen(false);
        prevStandaloneOpenRef.current = false;
      }
    };
    window.addEventListener('popstate', handleStandalonePopState);
    return () => window.removeEventListener('popstate', handleStandalonePopState);
  }, [controlledOpen]);

  const rawMenuItems: MenuItem[] = [
    // 1. CORE TRANSACTIONS
    {
      id: 'dashboard',
      label: isHindi ? 'डैशबोर्ड' : 'Dashboard',
      category: 'core',
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: LayoutDashboard,
      iconColor: 'text-indigo-400',
      shortcut: 'Alt+D'
    },
    {
      id: 'pos',
      label: isHindi ? 'बारकोड POS बिलिंग' : 'Barcode POS Billing',
      category: 'core',
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: ScanBarcode,
      iconColor: 'text-cyan-400',
      shortcut: 'Alt+R'
    },
    {
      id: 'restaurant-pos' as NavTab,
      label: isHindi ? 'रेस्टोरेंट व होटल POS' : 'Restaurant & Hotel POS',
      category: 'core' as const,
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: UtensilsCrossed,
      iconColor: 'text-emerald-400',
      shortcut: 'Alt+J'
    },
    {
      id: 'invoices',
      label: isHindi ? 'सेल एवं इनवॉइस' : 'Sales & Invoices',
      category: 'core',
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: Receipt,
      iconColor: 'text-emerald-400',
      shortcut: 'Alt+S',
      countAlert: pendingInvoicesCount > 0 ? pendingInvoicesCount : undefined,
      countColor: 'bg-amber-500/30 text-amber-200 border-amber-400/50'
    },
    {
      id: 'purchases',
      label: isHindi ? 'खरीद एवं परचेज ऑर्डर' : 'Purchases & Orders',
      category: 'core',
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: ShoppingBag,
      iconColor: 'text-amber-400',
      shortcut: 'Alt+P'
    },
    {
      id: 'vouchers',
      label: isHindi ? 'वाउचर एंट्रीज़' : 'Vouchers & Journals',
      category: 'core',
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: ArrowRightLeft,
      iconColor: 'text-rose-400',
      shortcut: 'Alt+V'
    },
    {
      id: 'items',
      label: isHindi ? 'इन्वेंटरी एवं स्टॉक' : 'Inventory & Stock',
      category: 'core',
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: Package,
      iconColor: 'text-cyan-400',
      shortcut: 'Alt+I',
      countAlert: lowStockCount > 0 ? lowStockCount : undefined,
      countColor: 'bg-rose-500/30 text-rose-200 border-rose-400/50'
    },
    {
      id: 'manufacturing',
      label: isHindi ? 'मैन्युफैक्चरिंग व BOM' : 'Manufacturing & BOM',
      category: 'core',
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: Factory,
      iconColor: 'text-emerald-400',
      shortcut: 'Alt+E'
    },
    {
      id: 'society',
      label: isHindi ? 'सोसायटी प्रबंधन (RWA)' : 'Society Management',
      category: 'core',
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: Building2,
      iconColor: 'text-sky-400',
      shortcut: 'Alt+W'
    },
    {
      id: 'school',
      label: isHindi ? 'स्कूल / कॉलेज / कोचिंग' : 'School & Coaching ERP',
      category: 'core',
      categoryLabelHindi: 'कोर लेखांकन (Core Accounting)',
      categoryLabelEng: 'Core Accounting',
      icon: GraduationCap,
      iconColor: 'text-indigo-400',
      shortcut: 'Alt+S'
    },

    // 2. MASTERS & LEDGERS
    {
      id: 'parties',
      label: isHindi ? 'पार्टियां (ग्राहक व विक्रेता)' : 'Parties & Contacts',
      category: 'masters',
      categoryLabelHindi: 'मास्टर्स एवं खाते (Masters & Ledgers)',
      categoryLabelEng: 'Masters & Ledgers',
      icon: Users,
      iconColor: 'text-sky-400',
      shortcut: 'Alt+C'
    },
    {
      id: 'ledger',
      label: isHindi ? 'खाता बही (Ledger)' : 'Chart of Accounts',
      category: 'masters',
      categoryLabelHindi: 'मास्टर्स एवं खाते (Masters & Ledgers)',
      categoryLabelEng: 'Masters & Ledgers',
      icon: BookOpen,
      iconColor: 'text-violet-400',
      shortcut: 'Alt+L'
    },
    {
      id: 'reconciliation',
      label: isHindi ? 'बैंक समाधान' : 'Bank Reconciliation',
      category: 'masters',
      categoryLabelHindi: 'मास्टर्स एवं खाते (Masters & Ledgers)',
      categoryLabelEng: 'Masters & Ledgers',
      icon: Landmark,
      iconColor: 'text-teal-400',
      shortcut: 'Alt+B',
      countAlert: unreconciledCount > 0 ? unreconciledCount : undefined,
      countColor: 'bg-rose-500/30 text-rose-200 border-rose-400/50'
    },

    // 3. TAX & REPORTS
    {
      id: 'tax',
      label: isHindi ? 'जीएसटी एवं टैक्स' : 'Tax & GST Returns',
      category: 'reports',
      categoryLabelHindi: 'टैक्स, पेरोल व रिपोर्ट्स (Tax & Reports)',
      categoryLabelEng: 'Tax, Payroll & Reports',
      icon: FileCheck2,
      iconColor: 'text-emerald-400',
      shortcut: 'Alt+G'
    },
    {
      id: 'statements',
      label: isHindi ? 'फाइनेंशियल रिपोर्ट्स' : 'Financial Reports',
      category: 'reports',
      categoryLabelHindi: 'टैक्स, पेरोल व रिपोर्ट्स (Tax & Reports)',
      categoryLabelEng: 'Tax, Payroll & Reports',
      icon: PieChart,
      iconColor: 'text-indigo-400',
      shortcut: 'Alt+F'
    },
    {
      id: 'mis-reports',
      label: isHindi ? 'एमआईएस रिपोर्ट्स' : 'MIS & Export',
      category: 'reports',
      categoryLabelHindi: 'टैक्स, पेरोल व रिपोर्ट्स (Tax & Reports)',
      categoryLabelEng: 'Tax, Payroll & Reports',
      icon: FileSpreadsheet,
      iconColor: 'text-cyan-400',
      shortcut: 'Alt+M'
    },
    {
      id: 'analytics',
      label: isHindi ? 'सेल्स व एजिंग एनालिटिक्स' : 'Sales & Aging Hub',
      category: 'reports',
      categoryLabelHindi: 'टैक्स, पेरोल व रिपोर्ट्स (Tax & Reports)',
      categoryLabelEng: 'Tax, Payroll & Reports',
      icon: BarChart3,
      iconColor: 'text-violet-400'
    },
    {
      id: 'ca-audit',
      label: isHindi ? 'CA एवं ऑडिट एक्सपोर्ट' : 'CA & Audit Center',
      category: 'reports',
      categoryLabelHindi: 'टैक्स, पेरोल व रिपोर्ट्स (Tax & Reports)',
      categoryLabelEng: 'Tax, Payroll & Reports',
      icon: FolderArchive,
      iconColor: 'text-emerald-400',
      shortcut: 'Alt+A'
    },
    {
      id: 'payroll',
      label: isHindi ? 'पेरोल एवं वेतन पर्ची' : 'Payroll & Salary',
      category: 'reports',
      categoryLabelHindi: 'टैक्स, पेरोल व रिपोर्ट्स (Tax & Reports)',
      categoryLabelEng: 'Tax, Payroll & Reports',
      icon: Users,
      iconColor: 'text-purple-400',
      shortcut: 'Alt+Y'
    },
    {
      id: 'budgeting',
      label: isHindi ? 'बजट एवं खर्च नियंत्रण' : 'Budgeting & Limits',
      category: 'reports',
      categoryLabelHindi: 'टैक्स, पेरोल व रिपोर्ट्स (Tax & Reports)',
      categoryLabelEng: 'Tax, Payroll & Reports',
      icon: PiggyBank,
      iconColor: 'text-amber-400',
      shortcut: 'Alt+U'
    },

    // 4. TOOLS & SETTINGS
    {
      id: 'audit',
      label: isHindi ? 'ऑडिट लॉग एवं इतिहास' : 'Audit Log & History',
      category: 'tools',
      categoryLabelHindi: 'टूल्स व सेटिंग्स (Tools & Settings)',
      categoryLabelEng: 'Tools & Settings',
      icon: ShieldCheck,
      iconColor: 'text-emerald-400',
      shortcut: 'Alt+H'
    },
    {
      id: 'utilities',
      label: isHindi ? 'बैकअप व इंपोर्ट टूल्स' : 'Utilities & Backup',
      category: 'tools',
      categoryLabelHindi: 'टूल्स व सेटिंग्स (Tools & Settings)',
      categoryLabelEng: 'Tools & Settings',
      icon: Database,
      iconColor: 'text-blue-400',
      shortcut: 'Alt+X'
    },
    {
      id: 'settings',
      label: isHindi ? 'कंपनी सेटिंग्स' : 'Company Settings',
      category: 'tools',
      categoryLabelHindi: 'टूल्स व सेटिंग्स (Tools & Settings)',
      categoryLabelEng: 'Tools & Settings',
      icon: Settings,
      iconColor: 'text-slate-200',
      shortcut: 'Alt+O'
    }
  ];

  const normalizedRole = normalizeUserRole(activeUserRole);
  const roleMeta = ROLE_METADATA[normalizedRole];

  const isSocietyCompany =
    industryType === 'HOUSING_SOCIETY' || industryPreset === 'HOUSING_SOCIETY';
  const isSchoolCompany =
    industryType === 'SCHOOL_COACHING' || industryPreset === 'SCHOOL_COACHING';

  // Enforce strict role-based navigation, customer-view restrictions, and industry/module visibility switches
  const menuItems = rawMenuItems.filter((item) => {
    if (!canAccessTab(normalizedRole, item.id, isCustomerView)) return false;
    if (item.id === 'society') {
      return isSocietyCompany || Boolean(effectiveConfig.enableHousingSociety);
    }
    if (item.id === 'school') {
      return isSchoolCompany || Boolean(effectiveConfig.enableSchoolErp);
    }
    return isNavTabEnabled(item.id, effectiveConfig);
  });

  const handleTabClick = (tabId: NavTab) => {
    onSelectTab(tabId);
    setMenuOpen(false);
  };

  return (
    <>
      {/* 1. MOBILE SLIDE-OVER NAVIGATION DRAWER (Triggered from Top Header Hamburger) */}
      {isMenuOpen && (
        <div
          data-hv-sidebar-backdrop="true"
          className="md:hidden fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex animate-fadeIn"
          onClick={() => setMenuOpen(false)}
        >
          <div
            data-hv-sidebar-drawer="true"
            className="hv-sidebar w-[82vw] max-w-[300px] h-full flex flex-col shadow-2xl border-r border-[var(--border-sidebar)] overflow-hidden overflow-x-hidden box-border"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="hv-sidebar-card flex items-center justify-between gap-2 p-2.5 border-b shrink-0 min-w-0">
              <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                {onOpenWebsite ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenWebsite();
                    }}
                    className="cursor-pointer hover:opacity-90 transition rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 min-w-0 max-w-full overflow-hidden"
                    title={isHindi ? 'आधिकारिक वेबसाइट खोलें (hisabveda.com)' : 'Visit Official Website (hisabveda.com)'}
                  >
                    <SnaLogo size="sm" showText={true} softwareVersion={softwareVersion} />
                  </button>
                ) : (
                  <div className="min-w-0 max-w-full overflow-hidden">
                    <SnaLogo size="sm" showText={true} softwareVersion={softwareVersion} />
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] bg-[var(--bg-sidebar-btn)] hover:bg-[var(--bg-sidebar-btn-hover)] text-white rounded-xl text-xs font-bold border border-[var(--border-sidebar)] transition cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5 text-rose-400" />
                <span>{isHindi ? 'बंद' : 'Close'}</span>
              </button>
            </div>

          {/* Scrollable List with Smooth Native Touch Scrolling & Compact Mirror Buttons */}
          <div 
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-2.5 py-2 space-y-0.5 pb-24 touch-pan-y box-border"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-sidebar-muted)] px-1.5 py-0.5 flex items-center justify-between gap-2 min-w-0">
              <span className="truncate">{isHindi ? 'सभी सॉफ्टवेयर मॉड्यूल' : 'All ERP Modules'}</span>
              <span className="text-indigo-300 font-mono shrink-0">({menuItems.length})</span>
            </div>

            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const showPosPill = item.id === 'pos' && Boolean(onToggleBarcodePos);
              if (showPosPill) {
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleTabClick(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleTabClick(item.id);
                      }
                    }}
                    className={`w-full min-w-0 flex items-center justify-between gap-2 py-2 px-2.5 rounded-lg text-xs font-medium leading-normal transition-all cursor-pointer overflow-hidden box-border ${
                      isActive ? 'mirror-btn-active' : 'mirror-btn text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-white/25 text-white shadow-inner'
                          : 'bg-white/10 border border-white/15 ' + item.iconColor
                      }`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span className="truncate text-xs font-medium leading-normal text-white text-left">{item.label}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleBarcodePos?.(!isPosActive);
                        }}
                        className={`px-1.5 py-0.5 rounded-md text-[9px] font-black border transition cursor-pointer ${
                          isPosActive
                            ? 'bg-emerald-500/30 text-emerald-100 border-emerald-400/60 hover:bg-rose-500/35 hover:text-rose-100 hover:border-rose-400/60'
                            : 'bg-slate-700/70 text-slate-300 border-white/20 hover:bg-emerald-500/30 hover:text-emerald-100'
                        }`}
                        title={isHindi ? '1-क्लिक में Barcode POS चालू / बंद करें' : 'Turn Barcode POS ON / OFF in 1 click'}
                      >
                        {isPosActive ? 'ON' : 'OFF'}
                      </button>
                      {isActive && <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />}
                    </div>
                  </div>
                );
              }
              return (
                <button
                  key={item.id}
                  onClick={() => handleTabClick(item.id)}
                  className={`w-full min-w-0 flex items-center justify-between gap-2 py-2 px-2.5 rounded-lg text-xs font-medium leading-normal transition-all cursor-pointer overflow-hidden box-border ${
                    isActive
                      ? 'mirror-btn-active'
                      : 'mirror-btn text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <div className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                      isActive 
                        ? 'bg-white/25 text-white shadow-inner' 
                        : 'bg-white/10 border border-white/15 ' + item.iconColor
                    }`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <span className="truncate text-xs font-medium leading-normal text-white text-left">{item.label}</span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {item.countAlert !== undefined && (
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap tabular-nums ${item.countColor || 'bg-amber-500/30 text-amber-200 border-amber-400/50'}`}>
                        {item.countAlert}
                      </span>
                    )}
                    {item.shortcut && (
                      <kbd className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap tracking-tight ${
                        isActive
                          ? 'bg-white/20 text-white border-white/30'
                          : 'bg-white/10 text-slate-200 border-white/15'
                      }`}>
                        {item.shortcut}
                      </kbd>
                    )}
                    {isActive && <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />}
                  </div>
                </button>
              );
            })}

            {/* Naturally Scrollable Drawer Footer (unfixed so module list uses full viewport height) */}
            <div className="hv-sidebar-card mt-3 p-3 rounded-xl border border-[var(--border-sidebar)] text-xs text-center space-y-2 overflow-hidden">
              {(onToggleBarcodePos || onOpenFeaturesModal) && (
                <div className="flex items-center gap-1.5">
                  {onToggleBarcodePos && (
                    <button
                      type="button"
                      onClick={() => onToggleBarcodePos(!isPosActive)}
                      className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-extrabold transition cursor-pointer ${
                        isPosActive
                          ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200'
                          : 'bg-slate-800/70 hover:bg-slate-700/80 border-white/20 text-slate-200'
                      }`}
                      title={isHindi ? 'बारकोड POS बिलिंग 1-क्लिक में ऑन/ऑफ करें' : 'Toggle Barcode POS Billing ON/OFF in 1 click'}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <ScanBarcode className="w-3.5 h-3.5 shrink-0" />
                        <span>POS:</span>
                      </span>
                      <span className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-black ${
                        isPosActive ? 'bg-emerald-500 text-slate-950' : 'bg-rose-500/35 text-rose-100'
                      }`}>
                        {isPosActive ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  )}
                  {onOpenFeaturesModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenFeaturesModal();
                      }}
                      className="flex-1 min-w-0 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 font-bold text-[11px] transition cursor-pointer"
                    >
                      <ToggleRight className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                      <span className="truncate">{isHindi ? 'फीचर्स' : 'Modules'}</span>
                    </button>
                  )}
                </div>
              )}
              <PWAInstallButton
                variant="menu-item"
                darkSurface={true}
                isHindi={isHindi}
                onBeforeAction={() => setMenuOpen(false)}
              />
              {onOpenFeedback && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenFeedback();
                  }}
                  className="w-full min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-bold text-xs transition cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <MessageSquareHeart className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="truncate">{isHindi ? 'फीडबैक व समीक्षा' : 'Feedback & Review'}</span>
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                </button>
              )}
              {onOpenWebsite && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenWebsite();
                  }}
                  className="w-full min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 font-bold text-xs transition cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Globe2 className="w-4 h-4 text-sky-300 shrink-0" />
                    <span className="truncate">{isHindi ? 'आधिकारिक वेबसाइट' : 'Official Website'}</span>
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                </button>
              )}
              {(isOwner || normalizedRole === 'ADMIN') && onOpenAdminLicenseGenerator && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAdminLicenseGenerator();
                  }}
                  className="w-full min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-gradient-to-r from-amber-500/25 to-emerald-500/25 hover:from-amber-500/35 hover:to-emerald-500/35 border border-amber-400/50 text-amber-200 font-extrabold text-xs transition cursor-pointer shadow-sm"
                  title={isHindi ? 'सुपर एडमिन लाइसेंस जनरेटर खोलें' : 'Open Super Admin License Generator'}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <KeyRound className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="truncate">{isHindi ? 'लाइसेंस जनरेटर (एडमिन)' : 'Admin License Generator'}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/35 text-amber-100 text-[10px] font-mono font-bold shrink-0">
                    WEB ADMIN
                  </span>
                </button>
              )}
              <p className="font-bold text-amber-300 flex items-center justify-center gap-1.5 pt-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="truncate">Hisabveda Enterprise ERP</span>
              </p>
              <p className="text-emerald-300 text-[11px] font-medium truncate">
                {isHindi ? '● मल्टी-सिस्टम क्लाउड लाइव सिंक सक्रिय' : '● Multi-System Cloud Live Sync Active'}
              </p>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* 3. DESKTOP PERMANENT COLLAPSIBLE SIDEBAR (Visible on md+ screens) */}
      <aside
        className={`hv-sidebar hidden md:flex backdrop-blur-xl border-r flex-col shrink-0 h-full min-h-0 overflow-hidden shadow-2xl transition-all duration-200 ${
          desktopCollapsed ? 'md:w-[68px]' : 'md:w-56 lg:w-60 xl:w-64'
        }`}
      >
        {/* Collapse Toggle on Desktop */}
        <div className={`hv-sidebar-card px-2 py-2 border-b shrink-0 flex items-center ${desktopCollapsed ? 'justify-center' : 'justify-end'}`}>
          <button
            type="button"
            onClick={toggleDesktopCollapse}
            className="p-1.5 rounded-lg bg-[var(--bg-sidebar-btn)] hover:bg-[var(--bg-sidebar-btn-hover)] text-slate-200 hover:text-white border border-[var(--border-sidebar)] transition cursor-pointer shrink-0"
            title={desktopCollapsed ? (isHindi ? 'साइडबार खोलें' : 'Expand Sidebar') : (isHindi ? 'साइडबार छोटा करें' : 'Collapse Sidebar')}
            aria-label={desktopCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {desktopCollapsed ? <PanelLeftOpen className="w-4 h-4 text-indigo-300" /> : <PanelLeftClose className="w-4 h-4 text-indigo-300" />}
          </button>
        </div>

        {/* Desktop Navigation List with Premium Mirror Buttons */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <nav className={`py-2 space-y-0.5 overflow-y-auto overscroll-contain flex-1 scrollbar-thin scrollbar-thumb-slate-700 ${desktopCollapsed ? 'px-1.5' : 'px-2'}`}>
            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const showPosPill = item.id === 'pos' && !desktopCollapsed && Boolean(onToggleBarcodePos);
              if (showPosPill) {
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleTabClick(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleTabClick(item.id);
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl text-[12.5px] font-semibold leading-normal transition-all cursor-pointer ${
                      isActive
                        ? 'mirror-btn-active font-bold'
                        : 'mirror-btn text-white hover:text-white'
                    }`}
                    title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
                  >
                    <div className="flex items-center min-w-0 gap-2">
                      <div className={`p-1.5 rounded-lg shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-white/10 border border-white/15 ' + item.iconColor
                      }`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span className="truncate leading-normal text-white">{item.label}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleBarcodePos?.(!isPosActive);
                        }}
                        className={`px-1.5 py-0.5 rounded-md text-[9px] font-black border transition cursor-pointer ${
                          isPosActive
                            ? 'bg-emerald-500/30 text-emerald-100 border-emerald-400/60 hover:bg-rose-500/35 hover:text-rose-100 hover:border-rose-400/60'
                            : 'bg-slate-700/70 text-slate-300 border-white/20 hover:bg-emerald-500/30 hover:text-emerald-100'
                        }`}
                        title={isHindi ? '1-क्लिक में Barcode POS चालू / बंद करें' : 'Turn Barcode POS ON / OFF in 1 click'}
                      >
                        {isPosActive ? 'ON' : 'OFF'}
                      </button>
                      {item.shortcut && (
                        <kbd className={`text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap tracking-tight ${
                          isActive
                            ? 'bg-white/20 text-white border-white/30'
                            : 'bg-white/10 text-slate-200 border-white/20'
                        }`}>
                          {item.shortcut}
                        </kbd>
                      )}
                    </div>
                  </div>
                );
              }
              return (
                <button
                  key={item.id}
                  onClick={() => handleTabClick(item.id)}
                  className={`w-full flex items-center rounded-xl text-[12.5px] font-semibold leading-normal transition-all cursor-pointer ${
                    desktopCollapsed ? 'justify-center px-1.5 py-2' : 'justify-between gap-1.5 px-2.5 py-2'
                  } ${
                    isActive
                      ? 'mirror-btn-active font-bold'
                      : 'mirror-btn text-white hover:text-white'
                  }`}
                  title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
                >
                  <div className={`flex items-center min-w-0 ${desktopCollapsed ? 'justify-center' : 'gap-2'}`}>
                    <div className={`p-1.5 rounded-lg shrink-0 ${
                      isActive 
                        ? 'bg-white/20 text-white' 
                        : 'bg-white/10 border border-white/15 ' + item.iconColor
                    }`}>
                      <Icon className={desktopCollapsed ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
                    </div>
                    {!desktopCollapsed && <span className="truncate leading-normal text-white">{item.label}</span>}
                  </div>

                  {!desktopCollapsed && (
                    <div className="flex items-center gap-1 shrink-0">
                      {item.countAlert !== undefined && (
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap tabular-nums ${item.countColor || 'bg-amber-500/30 text-amber-200 border-amber-400/50'}`}>
                          {item.countAlert}
                        </span>
                      )}
                      {item.shortcut && (
                        <kbd className={`text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap tracking-tight ${
                          isActive
                            ? 'bg-white/20 text-white border-white/30'
                            : 'bg-white/10 text-slate-200 border-white/20'
                        }`}>
                          {item.shortcut}
                        </kbd>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Desktop Footer Badge + Quick Modules Switcher */}
          <div className={`hv-sidebar-card border-t text-[11px] text-center shrink-0 space-y-1 ${desktopCollapsed ? 'p-1.5' : 'p-2.5'}`}>
            {desktopCollapsed ? (
              <div className="flex flex-col items-center gap-1.5">
                {onOpenFeedback && (
                  <button
                    type="button"
                    onClick={onOpenFeedback}
                    className="p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 cursor-pointer"
                    title={isHindi ? 'फीडबैक व समीक्षा' : 'Feedback & Review'}
                  >
                    <MessageSquareHeart className="w-4 h-4 text-amber-300" />
                  </button>
                )}
                {onOpenWebsite && (
                  <button
                    type="button"
                    onClick={onOpenWebsite}
                    className="p-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 cursor-pointer"
                    title={isHindi ? 'आधिकारिक वेबसाइट (hisabveda.com)' : 'Official Website (hisabveda.com)'}
                  >
                    <Globe2 className="w-4 h-4 text-sky-300" />
                  </button>
                )}
                {onOpenFeaturesModal && (
                  <button
                    type="button"
                    onClick={onOpenFeaturesModal}
                    className="p-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 cursor-pointer"
                    title={isHindi ? 'फीचर्स ऑन/ऑफ' : 'Modules On/Off'}
                  >
                    <ToggleRight className="w-4 h-4 text-cyan-300" />
                  </button>
                )}
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border bg-indigo-500/25 text-indigo-100 border-indigo-400/45">
                  {normalizedRole.slice(0, 3)}
                </span>
              </div>
            ) : (
              <>
                {onOpenFeedback && (
                  <button
                    type="button"
                    onClick={onOpenFeedback}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-bold text-[11px] transition cursor-pointer mb-1"
                    title={isHindi ? 'फीडबैक व समीक्षा भेजें' : 'Send Feedback & Review'}
                  >
                    <span className="flex items-center gap-1.5">
                      <MessageSquareHeart className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>{isHindi ? 'फीडबैक व समीक्षा' : 'Feedback & Review'}</span>
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-amber-300 shrink-0" />
                  </button>
                )}
                {onOpenWebsite && (
                  <button
                    type="button"
                    onClick={onOpenWebsite}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 font-bold text-[11px] transition cursor-pointer mb-1"
                    title={isHindi ? 'आधिकारिक वेबसाइट खोलें (hisabveda.com)' : 'Visit Official Website (hisabveda.com)'}
                  >
                    <span className="flex items-center gap-1.5">
                      <Globe2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                      <span>{isHindi ? 'आधिकारिक वेबसाइट' : 'Official Website'}</span>
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-sky-300 shrink-0" />
                  </button>
                )}
                {(isOwner || normalizedRole === 'ADMIN') && onOpenAdminLicenseGenerator && (
                  <button
                    type="button"
                    onClick={onOpenAdminLicenseGenerator}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl bg-gradient-to-r from-amber-500/25 to-emerald-500/25 hover:from-amber-500/35 hover:to-emerald-500/35 border border-amber-400/50 text-amber-200 font-extrabold text-[11px] transition cursor-pointer shadow-sm mb-1"
                    title={isHindi ? 'सुपर एडमिन लाइसेंस जनरेटर खोलें' : 'Open Super Admin License Generator'}
                  >
                    <span className="flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>{isHindi ? 'लाइसेंस जनरेटर (एडमिन)' : 'Admin License Generator'}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/35 text-amber-100 text-[9px] font-mono font-bold">
                      ADMIN
                    </span>
                  </button>
                )}
                {(onOpenFeaturesModal || onToggleBarcodePos) && (
                  <div className="flex items-center gap-1.5">
                    {onToggleBarcodePos && (
                      <button
                        type="button"
                        onClick={() => onToggleBarcodePos(!isPosActive)}
                        className={`px-2 py-1.5 rounded-xl border font-extrabold text-[10px] transition cursor-pointer flex items-center gap-1 shrink-0 ${
                          isPosActive
                            ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200'
                            : 'bg-slate-800/70 hover:bg-slate-700/80 border-white/20 text-slate-300'
                        }`}
                        title={isHindi ? 'बारकोड POS बिलिंग 1-क्लिक में ऑन/ऑफ करें' : 'Turn Barcode POS Billing ON or OFF in 1 click'}
                      >
                        <ScanBarcode className="w-3 h-3 shrink-0" />
                        <span>POS:</span>
                        <span className={`px-1 py-0.2 rounded text-[9px] font-mono font-black ${
                          isPosActive ? 'bg-emerald-500 text-slate-950' : 'bg-rose-500/40 text-rose-100'
                        }`}>
                          {isPosActive ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    )}
                    {onOpenFeaturesModal && (
                      <button
                        type="button"
                        onClick={onOpenFeaturesModal}
                        className="flex-1 min-w-0 flex items-center justify-between px-2 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 font-bold text-[11px] transition cursor-pointer"
                        title={isHindi ? 'POS, बिना इन्वेंटरी अकाउंटिंग व अन्य मॉड्यूल ऑन/ऑफ करें' : 'Enable / Disable POS, Accounts-Only & ERP Modules'}
                      >
                        <span className="flex items-center gap-1 truncate">
                          <ToggleRight className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                          <span className="truncate">{isHindi ? 'मॉड्यूल्स' : 'Modules On/Off'}</span>
                        </span>
                        <span className={`px-1 py-0.2 rounded text-[8.5px] font-mono font-extrabold shrink-0 ${
                          effectiveConfig.accountingWithoutInventory
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'bg-emerald-500/25 text-emerald-200'
                        }`}>
                          {effectiveConfig.accountingWithoutInventory ? 'ACC' : 'ERP'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
                <p className="font-bold text-amber-300 flex items-center justify-center gap-1.5">
                  <span>Hisabveda ERP Software</span>
                  <span
                    onClick={handleVersionBadgeClick}
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/10 border border-white/20 text-white ${
                      onOpenAdminLicenseGenerator ? 'cursor-pointer select-none hover:border-indigo-400' : ''
                    }`}
                  >
                    {softwareVersion || getDisplayAppVersion()}
                  </span>
                </p>
                <div className="flex items-center justify-center">
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded border bg-indigo-500/25 text-indigo-100 border-indigo-400/45">
                    {normalizedRole}
                  </span>
                </div>
                <p className="text-emerald-300 flex items-center justify-center gap-1 font-medium text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  <span>{isHindi ? 'मल्टी-सिस्टम क्लाउड सिंक ऑन' : 'Multi-System Cloud Sync Active'}</span>
                </p>
              </>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};
