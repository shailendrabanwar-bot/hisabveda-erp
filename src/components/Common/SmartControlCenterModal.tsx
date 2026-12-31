import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BadgePercent,
  Banknote,
  Building2,
  Calculator,
  CalendarCheck2,
  CheckCircle2,
  Compass,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Hash,
  Landmark,
  Layers,
  Percent,
  Receipt,
  RotateCcw,
  Scale,
  ScanBarcode,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';

export const SMART_CONTROL_CENTER_STORAGE_KEY = 'hv_smart_control_center_v1';
export const SMART_CONTROL_CENTER_UPDATED_EVENT = 'hv_smart_control_center_updated';

export type SmartPresetId =
  | 'RETAIL_KIRANA_POS'
  | 'WHOLESALE_B2B'
  | 'SERVICE_CONSULTANCY'
  | 'CA_AUDIT_VIEW';

export type SmartControlTabId = 'billing' | 'accounting' | 'reports' | 'payroll';

export type PayrollShortcutAction =
  | 'PAY_SLIP'
  | 'PAY_SHEET'
  | 'ATTENDANCE_REGISTER'
  | 'BANK_PAYMENT_ADVICE';

export interface SmartControlCenterSettings {
  activePreset: SmartPresetId | 'CUSTOM';
  // Tab 1: Billing & Inventory
  showDiscountColumnInInvoices: boolean;
  taxInclusiveMrpMode: boolean;
  autoSubRupeeRoundOff: boolean;
  warnOnNegativeStock: boolean;
  autoPromptEwayBillAbove50k: boolean;
  showDispatchAndOrderDetails: boolean;
  // Tab 2: Accounting & Cash Guard
  warnOnNegativeCashBalance: boolean;
  billWiseReferenceTracking: boolean;
  showLiveAccountBalanceDuringEntry: boolean;
  useDrCrLabels: boolean;
  tdsAlertsEnabled: boolean;
  // Tab 3: Reports & Audit View
  hideZeroBalanceAccountsByDefault: boolean;
  showPercentShareInBalanceSheet: boolean;
  stripeRowHighlighting: boolean;
  showAccountCodes: boolean;
  // Tab 4: Payroll & HR Shortcuts
  payrollAutoPfCalculation: boolean;
  payrollAutoEsiCalculation: boolean;
  payrollAutoPtCalculation: boolean;
}

export const DEFAULT_SMART_CONTROL_CENTER_SETTINGS: SmartControlCenterSettings = {
  activePreset: 'CUSTOM',
  showDiscountColumnInInvoices: true,
  taxInclusiveMrpMode: false,
  autoSubRupeeRoundOff: true,
  warnOnNegativeStock: true,
  autoPromptEwayBillAbove50k: true,
  showDispatchAndOrderDetails: true,
  warnOnNegativeCashBalance: true,
  billWiseReferenceTracking: true,
  showLiveAccountBalanceDuringEntry: true,
  useDrCrLabels: true,
  tdsAlertsEnabled: true,
  hideZeroBalanceAccountsByDefault: true,
  showPercentShareInBalanceSheet: false,
  stripeRowHighlighting: false,
  showAccountCodes: true,
  payrollAutoPfCalculation: true,
  payrollAutoEsiCalculation: true,
  payrollAutoPtCalculation: true,
};

export function loadSmartControlCenterSettings(): SmartControlCenterSettings {
  if (typeof window === 'undefined') return DEFAULT_SMART_CONTROL_CENTER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SMART_CONTROL_CENTER_STORAGE_KEY);
    if (!raw) return DEFAULT_SMART_CONTROL_CENTER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SmartControlCenterSettings>;
    return {
      ...DEFAULT_SMART_CONTROL_CENTER_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SMART_CONTROL_CENTER_SETTINGS;
  }
}

export function saveSmartControlCenterSettings(settings: SmartControlCenterSettings): SmartControlCenterSettings {
  const normalized: SmartControlCenterSettings = {
    ...DEFAULT_SMART_CONTROL_CENTER_SETTINGS,
    ...settings,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SMART_CONTROL_CENTER_STORAGE_KEY, JSON.stringify(normalized));
      window.dispatchEvent(new CustomEvent(SMART_CONTROL_CENTER_UPDATED_EVENT, { detail: normalized }));
    } catch (err) {
      console.error('Failed to persist Smart Control Center settings:', err);
    }
  }
  return normalized;
}

type SmartBooleanKey = {
  [K in keyof SmartControlCenterSettings]: SmartControlCenterSettings[K] extends boolean ? K : never;
}[keyof SmartControlCenterSettings];

interface ToggleSettingCardDef {
  key: SmartBooleanKey;
  tab: SmartControlTabId;
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

const SMART_TOGGLE_CARDS: ToggleSettingCardDef[] = [
  // 1. Billing & Inventory
  {
    key: 'showDiscountColumnInInvoices',
    tab: 'billing',
    titleEn: 'Show Discount Column in Invoices',
    titleHi: 'इनवॉइस में डिस्काउंट कॉलम दिखाएँ',
    descEn: 'Display line-item Discount (%) input column across sales invoice entry.',
    descHi: 'सेल्स इनवॉइस बनाते समय प्रत्येक आइटम के सामने छूट (%) कॉलम दिखाएँ।',
    keywords: 'discount disc column invoice billing pos retail kirana',
    icon: BadgePercent,
    accentClass: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60',
  },
  {
    key: 'taxInclusiveMrpMode',
    tab: 'billing',
    titleEn: 'Tax-Inclusive MRP Mode',
    titleHi: 'टैक्स-सहित MRP मोड',
    descEn: 'Treat MRP / counter rates as GST-inclusive with reverse tax guidance.',
    descHi: 'MRP और रिटेल दरों में GST पहले से शामिल मानें और रिवर्स टैक्स सहायता दिखाएँ।',
    keywords: 'tax inclusive mrp gst retail kirana pos pricing',
    icon: Receipt,
    accentClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60',
  },
  {
    key: 'autoSubRupeeRoundOff',
    tab: 'billing',
    titleEn: 'Auto Sub-Rupee Round-Off',
    titleHi: 'स्वचालित राउंड-ऑफ (₹)',
    descEn: 'Automatically round invoice grand totals to the nearest whole rupee.',
    descHi: 'इनवॉइस के अंतिम कुल (Grand Total) को स्वतः निकटतम पूरे रुपये में राउंड-ऑफ करें।',
    keywords: 'round off paise rupee decimal total invoice',
    icon: Calculator,
    accentClass: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60',
  },
  {
    key: 'warnOnNegativeStock',
    tab: 'billing',
    titleEn: 'Warn on Negative Stock',
    titleHi: 'कम / नेगेटिव स्टॉक चेतावनी',
    descEn: 'Alert cashiers when billed quantity exceeds available godown stock.',
    descHi: 'गोदाम में उपलब्ध स्टॉक से अधिक मात्रा बिल करने पर तुरंत चेतावनी दिखाएँ।',
    keywords: 'negative stock inventory warning low stock zero qty',
    icon: AlertTriangle,
    accentClass: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60',
  },
  {
    key: 'autoPromptEwayBillAbove50k',
    tab: 'billing',
    titleEn: 'Auto-Prompt e-Way Bill Above ₹50,000',
    titleHi: '₹50,000 से ऊपर ई-वे बिल संकेत',
    descEn: 'Highlight and prompt for an e-Way Bill number whenever invoice exceeds ₹50,000.',
    descHi: '₹50,000 से अधिक के इनवॉइस पर ई-वे बिल नंबर भरने का स्वतः रिमाइंडर दिखाएँ।',
    keywords: 'eway bill e-way 50000 50k gst transport dispatch wholesale',
    icon: Compass,
    accentClass: 'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/60',
  },
  {
    key: 'showDispatchAndOrderDetails',
    tab: 'billing',
    titleEn: 'Show Dispatch & Order Details',
    titleHi: 'डिस्पैच एवं ऑर्डर विवरण दिखाएँ',
    descEn: 'Show Shipping, Consignee, Vehicle No., PO Reference & Transporter section.',
    descHi: 'इनवॉइस फॉर्म में शिपिंग पता, वाहन नंबर, ऑर्डर रेफरेंस व ट्रांसपोर्टर सेक्शन दिखाएँ।',
    keywords: 'dispatch transport vehicle shipping consignee order details b2b wholesale',
    icon: Truck,
    accentClass: 'text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/60',
  },

  // 2. Accounting & Cash Guard
  {
    key: 'warnOnNegativeCashBalance',
    tab: 'accounting',
    titleEn: 'Warn on Negative Cash Balance',
    titleHi: 'नेगेटिव कैश शेष चेतावनी',
    descEn: 'Safeguard Cash-in-Hand ledgers from dropping below zero during payments.',
    descHi: 'भुगतान वाउचर बनाते समय कैश शेष शून्य से नीचे जाने पर सुरक्षा चेतावनी दें।',
    keywords: 'negative cash balance guard payment voucher cashbook',
    icon: ShieldAlert,
    accentClass: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60',
  },
  {
    key: 'billWiseReferenceTracking',
    tab: 'accounting',
    titleEn: 'Bill-Wise Reference Tracking',
    titleHi: 'बिल-वार रेफरेंस ट्रैकिंग',
    descEn: 'Track invoice-by-invoice receivables, due dates & credit term badges.',
    descHi: 'प्रत्येक बिल की देय तिथि, बकाया और पार्टी क्रेडिट अवधि की बिल-वार ट्रैकिंग रखें।',
    keywords: 'bill wise reference tracking receivables payables due date credit',
    icon: FileText,
    accentClass: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60',
  },
  {
    key: 'showLiveAccountBalanceDuringEntry',
    tab: 'accounting',
    titleEn: 'Show Live Account Balance During Voucher Entry',
    titleHi: 'वाउचर एंट्री के समय लाइव बैलेंस दिखाएँ',
    descEn: 'Display current party / ledger closing balance immediately on selection.',
    descHi: 'इनवॉइस या वाउचर में पार्टी चुनते ही उसका ताज़ा बकाया बैलेंस तुरंत दिखाएँ।',
    keywords: 'live account balance party ledger closing entry voucher',
    icon: Wallet,
    accentClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60',
  },
  {
    key: 'useDrCrLabels',
    tab: 'accounting',
    titleEn: 'Use Dr / Cr Labels',
    titleHi: 'Dr / Cr लेबल का उपयोग करें',
    descEn: 'Label debit & credit balances explicitly with Dr and Cr suffixes across views.',
    descHi: 'सभी खातों, इनवॉइस बैलेंस और ट्रायल बैलेंस में स्पष्ट Dr / Cr लेबल दिखाएँ।',
    keywords: 'dr cr debit credit labels accounting audit',
    icon: Scale,
    accentClass: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60',
  },
  {
    key: 'tdsAlertsEnabled',
    tab: 'accounting',
    titleEn: 'Enable TDS Compliance Alerts',
    titleHi: 'TDS नियम व थ्रेशोल्ड अलर्ट',
    descEn: 'Keep TDS threshold prompts active for professional services & contracts.',
    descHi: 'कंसल्टेंसी, प्रोफेशनल फीस व कॉन्ट्रैक्ट बिलिंग में TDS सीमा अलर्ट सक्रिय रखें।',
    keywords: 'tds alerts threshold service consultancy deduction 194j 194c',
    icon: Landmark,
    accentClass: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60',
  },

  // 3. Reports & Audit View
  {
    key: 'hideZeroBalanceAccountsByDefault',
    tab: 'reports',
    titleEn: 'Hide Zero-Balance Accounts by Default',
    titleHi: 'डिफ़ॉल्ट रूप से शून्य शेष खाते छुपाएँ',
    descEn: 'Keep P&L, Balance Sheet and Trial Balance focused by hiding ₹0.00 ledgers.',
    descHi: 'लाभ-हानि, बैलेंस शीट और ट्रायल बैलेंस में बिना गतिविधि वाले ₹0.00 खाते छुपाएँ।',
    keywords: 'zero balance nil accounts hide reports trial balance sheet audit',
    icon: EyeOff,
    accentClass: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60',
  },
  {
    key: 'showPercentShareInBalanceSheet',
    tab: 'reports',
    titleEn: 'Show % Share in Balance Sheet',
    titleHi: 'बैलेंस शीट में % हिस्सा दिखाएँ',
    descEn: 'Display vertical % share of total Assets & Liabilities next to each group.',
    descHi: 'बैलेंस शीट के प्रत्येक समूह व खाते के सामने कुल परिसंपत्ति/दायित्व का % हिस्सा दिखाएँ।',
    keywords: 'percentage share balance sheet ca audit ratio vertical analysis',
    icon: Percent,
    accentClass: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60',
  },
  {
    key: 'stripeRowHighlighting',
    tab: 'reports',
    titleEn: 'Stripe Row Highlighting',
    titleHi: 'रिपोर्ट पंक्तियों में ज़ेब्रा स्ट्राइप हाइलाइट',
    descEn: 'Add subtle alternating row shading in statements for effortless scanning.',
    descHi: 'वित्तीय रिपोर्ट व ट्रायल बैलेंस की पंक्तियों को आसानी से पढ़ने हेतु स्ट्राइप रंग दें।',
    keywords: 'stripe zebra row highlighting readability table audit view',
    icon: Layers,
    accentClass: 'text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/60',
  },
  {
    key: 'showAccountCodes',
    tab: 'reports',
    titleEn: 'Show Account Codes',
    titleHi: 'रिपोर्ट में खाता कोड दिखाएँ',
    descEn: 'Display ledger account codes in Financial Statements and Trial Balance.',
    descHi: 'बैलेंस शीट, लाभ-हानि और ट्रायल बैलेंस में लेज़र कोड संख्या दिखाएँ।',
    keywords: 'account codes ledger number trial balance statements audit',
    icon: Hash,
    accentClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60',
  },

  // 4. Payroll & HR Shortcuts (Statutory Toggles)
  {
    key: 'payrollAutoPfCalculation',
    tab: 'payroll',
    titleEn: 'PF (EPF 12%) Statutory Calculation',
    titleHi: 'PF (EPF 12%) वैधानिक कटौती गणना',
    descEn: 'Enable automatic Employee & Employer Provident Fund calculation in payroll.',
    descHi: 'मासिक वेतन प्रोसेसिंग में कर्मचारी व नियोक्ता PF (12%) गणना स्वतः लागू करें।',
    keywords: 'pf epf provident fund payroll statutory salary calculation',
    icon: ShieldCheck,
    accentClass: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60',
  },
  {
    key: 'payrollAutoEsiCalculation',
    tab: 'payroll',
    titleEn: 'ESI (ESIC) Statutory Calculation',
    titleHi: 'ESI (ESIC) स्वास्थ्य बीमा गणना',
    descEn: 'Apply ESIC 0.75% / 3.25% statutory deductions for eligible salaries.',
    descHi: 'पात्र कर्मचारियों के वेतन पर स्वतः ESIC (0.75% / 3.25%) कटौती गणना करें।',
    keywords: 'esi esic insurance payroll statutory salary deduction',
    icon: Users,
    accentClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60',
  },
  {
    key: 'payrollAutoPtCalculation',
    tab: 'payroll',
    titleEn: 'PT (Professional Tax) Statutory Calculation',
    titleHi: 'प्रोफेशनल टैक्स (PT) गणना',
    descEn: 'Include state slab Professional Tax deduction during monthly salary runs.',
    descHi: 'मासिक वेतन शीट में राज्य स्लैब के अनुसार प्रोफेशनल टैक्स (PT) कटौती लागू करें।',
    keywords: 'pt professional tax payroll statutory salary',
    icon: Banknote,
    accentClass: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60',
  },
];

interface BusinessAutoPresetDef {
  id: SmartPresetId;
  labelEn: string;
  labelHi: string;
  subtitleEn: string;
  subtitleHi: string;
  icon: React.ComponentType<{ className?: string }>;
  patch: Partial<SmartControlCenterSettings>;
}

const BUSINESS_AUTO_PRESETS: BusinessAutoPresetDef[] = [
  {
    id: 'RETAIL_KIRANA_POS',
    labelEn: 'Retail & Kirana POS',
    labelHi: 'रिटेल एवं किराना POS',
    subtitleEn: 'Discount Col · Tax-Inclusive MRP · Round-Off · Stock Guard',
    subtitleHi: 'छूट कॉलम · टैक्स-सहित MRP · राउंड-ऑफ · स्टॉक चेतावनी',
    icon: Store,
    patch: {
      showDiscountColumnInInvoices: true,
      taxInclusiveMrpMode: true,
      autoSubRupeeRoundOff: true,
      warnOnNegativeStock: true,
    },
  },
  {
    id: 'WHOLESALE_B2B',
    labelEn: 'Wholesale & B2B',
    labelHi: 'होलसेल एवं B2B व्यापार',
    subtitleEn: 'Bill-Wise · Dispatch Details · e-Way >₹50k · Live Balance',
    subtitleHi: 'बिल-वार · डिस्पैच विवरण · ई-वे >₹50k · लाइव बैलेंस',
    icon: Building2,
    patch: {
      billWiseReferenceTracking: true,
      showDispatchAndOrderDetails: true,
      autoPromptEwayBillAbove50k: true,
      showLiveAccountBalanceDuringEntry: true,
      taxInclusiveMrpMode: false,
    },
  },
  {
    id: 'SERVICE_CONSULTANCY',
    labelEn: 'Service & Consultancy',
    labelHi: 'सर्विस एवं कंसल्टेंसी',
    subtitleEn: 'No Stock Warnings · Bill-Wise Tracking · TDS Alerts',
    subtitleHi: 'स्टॉक चेतावनी बंद · बिल-वार ट्रैकिंग · TDS अलर्ट',
    icon: Sparkles,
    patch: {
      warnOnNegativeStock: false,
      showDispatchAndOrderDetails: false,
      billWiseReferenceTracking: true,
      tdsAlertsEnabled: true,
    },
  },
  {
    id: 'CA_AUDIT_VIEW',
    labelEn: 'CA Audit View',
    labelHi: 'CA ऑडिट व्यू',
    subtitleEn: 'BS % Share · Hide Zero Accounts · Stripe Rows · Dr/Cr',
    subtitleHi: 'BS % हिस्सा · शून्य खाते छुपें · स्ट्राइप पंक्ति · Dr/Cr',
    icon: ShieldCheck,
    patch: {
      showPercentShareInBalanceSheet: true,
      hideZeroBalanceAccountsByDefault: true,
      stripeRowHighlighting: true,
      useDrCrLabels: true,
      showAccountCodes: true,
    },
  },
];

interface PayrollShortcutDef {
  id: PayrollShortcutAction;
  labelEn: string;
  labelHi: string;
  descEn: string;
  descHi: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PAYROLL_SHORTCUTS: PayrollShortcutDef[] = [
  {
    id: 'PAY_SLIP',
    labelEn: 'Pay Slip',
    labelHi: 'वेतन पर्ची (Pay Slip)',
    descEn: 'Open monthly employee payslips & printable PDF statements',
    descHi: 'मासिक कर्मचारी वेतन पर्ची और प्रिंट करने योग्य विवरण खोलें',
    keywords: 'pay slip payslip salary slip employee',
    icon: FileText,
  },
  {
    id: 'PAY_SHEET',
    labelEn: 'Pay Sheet',
    labelHi: 'पे शीट रजिस्टर (Pay Sheet)',
    descEn: 'Review consolidated salary sheet, gross pay & statutory totals',
    descHi: 'समेकित वेतन शीट, ग्रॉस सैलरी व वैधानिक कटौती तालिका देखें',
    keywords: 'pay sheet salary register monthly processing',
    icon: FileSpreadsheet,
  },
  {
    id: 'ATTENDANCE_REGISTER',
    labelEn: 'Attendance Register',
    labelHi: 'उपस्थिति रजिस्टर (Attendance)',
    descEn: 'Check working days, LOP leave days & staff attendance roster',
    descHi: 'कार्य दिवस, अवकाश (LOP) और स्टाफ उपस्थिति पंजिका प्रबंधित करें',
    keywords: 'attendance register working days lop leave',
    icon: CalendarCheck2,
  },
  {
    id: 'BANK_PAYMENT_ADVICE',
    labelEn: 'Bank Payment Advice',
    labelHi: 'बैंक भुगतान एडवाइस (Bank Advice)',
    descEn: 'Launch salary settlement & NEFT/IMPS bank transfer advice',
    descHi: 'कर्मचारियों के बैंक खाते में वेतन ट्रांसफर हेतु भुगतान एडवाइस खोलें',
    keywords: 'bank payment advice neft transfer settlement salary',
    icon: Landmark,
  },
];

interface SmartControlCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  isHindi: boolean;
  initialTab?: SmartControlTabId;
  barcodePosEnabled?: boolean;
  onToggleBarcodePos?: (nextEnabled?: boolean) => void;
  onSettingsChanged?: (settings: SmartControlCenterSettings) => void;
  onLaunchPayrollShortcut?: (action: PayrollShortcutAction, settings: SmartControlCenterSettings) => void;
  onOpenLegacyAdvanced?: () => void;
}

export const SmartControlCenterModal: React.FC<SmartControlCenterModalProps> = ({
  isOpen,
  onClose,
  isHindi,
  initialTab = 'billing',
  barcodePosEnabled,
  onToggleBarcodePos,
  onSettingsChanged,
  onLaunchPayrollShortcut,
  onOpenLegacyAdvanced,
}) => {
  const [settings, setSettings] = useState<SmartControlCenterSettings>(() => loadSmartControlCenterSettings());
  const [activeTab, setActiveTab] = useState<SmartControlTabId>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSettings(loadSmartControlCenterSettings());
      setActiveTab(initialTab);
      setSearchQuery('');
      setStatusNotice(null);
    }
  }, [isOpen, initialTab]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredCards = useMemo(() => {
    if (!normalizedQuery) {
      return SMART_TOGGLE_CARDS.filter((c) => c.tab === activeTab);
    }
    return SMART_TOGGLE_CARDS.filter((c) => {
      const hay = `${c.titleEn} ${c.titleHi} ${c.descEn} ${c.descHi} ${c.keywords} ${c.tab}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [normalizedQuery, activeTab]);

  const filteredPayrollShortcuts = useMemo(() => {
    if (!normalizedQuery) {
      return activeTab === 'payroll' ? PAYROLL_SHORTCUTS : [];
    }
    return PAYROLL_SHORTCUTS.filter((s) => {
      const hay = `${s.labelEn} ${s.labelHi} ${s.descEn} ${s.descHi} ${s.keywords} payroll hr`.toLowerCase();
      return hay.includes(normalizedQuery);
    });
  }, [normalizedQuery, activeTab]);

  if (!isOpen) return null;

  const commitSettings = (next: SmartControlCenterSettings, notice?: string) => {
    const saved = saveSmartControlCenterSettings(next);
    setSettings(saved);
    onSettingsChanged?.(saved);
    if (notice) {
      setStatusNotice(notice);
    }
  };

  const handleToggle = (key: SmartBooleanKey) => {
    const next: SmartControlCenterSettings = {
      ...settings,
      activePreset: 'CUSTOM',
      [key]: !settings[key],
    };
    commitSettings(
      next,
      isHindi ? 'सेटिंग तुरंत सुरक्षित और लागू की गई।' : 'Setting saved & applied immediately.'
    );
  };

  const handleApplyPreset = (preset: BusinessAutoPresetDef) => {
    const next: SmartControlCenterSettings = {
      ...settings,
      ...preset.patch,
      activePreset: preset.id,
    };
    commitSettings(
      next,
      isHindi
        ? `${preset.labelHi} ऑटो-प्रिसेट लागू किया गया।`
        : `${preset.labelEn} auto-preset applied.`
    );
  };

  const handleResetDefaults = () => {
    const reset = saveSmartControlCenterSettings(DEFAULT_SMART_CONTROL_CENTER_SETTINGS);
    setSettings(reset);
    onSettingsChanged?.(reset);
    setStatusNotice(
      isHindi
        ? 'अनुशंसित डिफ़ॉल्ट सेटिंग्स बहाल की गईं।'
        : 'Recommended defaults restored.'
    );
  };

  const handleSaveAndClose = () => {
    const saved = saveSmartControlCenterSettings(settings);
    onSettingsChanged?.(saved);
    onClose();
  };

  const tabs: Array<{
    id: SmartControlTabId;
    labelEn: string;
    labelHi: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'billing', labelEn: 'Billing & Inventory', labelHi: 'बिलिंग एवं इन्वेंट्री', icon: Store },
    { id: 'accounting', labelEn: 'Accounting & Cash Guard', labelHi: 'अकाउंटिंग एवं कैश सुरक्षा', icon: Scale },
    { id: 'reports', labelEn: 'Reports & Audit View', labelHi: 'रिपोर्ट एवं ऑडिट दृश्य', icon: FileSpreadsheet },
    { id: 'payroll', labelEn: 'Payroll & HR Shortcuts', labelHi: 'पेरोल एवं HR शॉर्टकट्स', icon: Users },
  ];

  const totalMatches = filteredCards.length + filteredPayrollShortcuts.length;

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-control-center-title"
    >
      <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto text-slate-900 dark:text-slate-100">
        {/* Clean Top Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white hv-keep-white flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="smart-control-center-title"
                className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate"
              >
                {isHindi ? 'हिसाबवेद स्मार्ट कंट्रोल सेंटर' : 'HisabVeda Smart Control Center'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isHindi
                  ? 'बिलिंग, अकाउंटिंग गार्ड, ऑडिट रिपोर्ट व पेरोल के लिए त्वरित नियंत्रण केंद्र (F12)'
                  : 'Instant configuration hub for Billing, Cash Guard, Audit Reports & Payroll'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleBarcodePos && (
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(barcodePosEnabled)}
                onClick={() => {
                  onToggleBarcodePos(!barcodePosEnabled);
                  setStatusNotice(
                    isHindi
                      ? !barcodePosEnabled
                        ? 'बारकोड POS बिलिंग चालू (ON) कर दी गई।'
                        : 'बारकोड POS बिलिंग बंद (OFF) कर दी गई।'
                      : !barcodePosEnabled
                        ? 'Barcode POS Billing turned ON.'
                        : 'Barcode POS Billing turned OFF.'
                  );
                }}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                  barcodePosEnabled
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400/70 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
                title={isHindi ? 'इंडस्ट्री मोड बदले बिना 1-क्लिक में Barcode POS चालू / बंद करें' : 'Turn Barcode POS Billing ON or OFF without changing industry mode'}
              >
                <ScanBarcode className="w-3.5 h-3.5 shrink-0" />
                <span>POS:</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-black ${
                    barcodePosEnabled
                      ? 'bg-emerald-600 text-white hv-keep-white'
                      : 'bg-slate-300 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {barcodePosEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            )}
            <span className="hidden sm:inline-block text-xs font-mono text-slate-500 dark:text-slate-400 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
              F12
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={isHindi ? 'बंद करें' : 'Close Control Center'}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Input & 1-Click Business Auto-Preset Pills */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-3 shrink-0">
          {/* Prominent Live Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isHindi
                  ? 'सेटिंग्स खोजें जैसे Negative Stock, Discount, Zero Balance, e-Way Bill...'
                  : 'Search settings e.g. Negative Stock, Discount, Zero Balance, e-Way Bill...'
              }
              className="w-full pl-10 pr-20 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors"
              autoFocus
            />
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {isHindi ? 'साफ़ करें' : 'Clear'}
              </button>
            )}
          </div>

          {/* 1-Click Business Auto-Preset Pills */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {isHindi ? '1-क्लिक बिज़नेस ऑटो-प्रीसेट:' : '1-Click Business Auto-Presets'}
              </span>
              {statusNotice && (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{statusNotice}</span>
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {BUSINESS_AUTO_PRESETS.map((preset) => {
                const Icon = preset.icon;
                const isSelected = settings.activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    className={`group flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600 text-white hv-keep-white border-indigo-600'
                        : 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        isSelected
                          ? 'bg-white/15 text-white hv-keep-white'
                          : 'bg-slate-100 dark:bg-slate-900 text-indigo-600 dark:text-indigo-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-tight truncate">
                        {isHindi ? preset.labelHi : preset.labelEn}
                      </div>
                      <div
                        className={`text-[11px] leading-snug mt-0.5 line-clamp-2 ${
                          isSelected ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isHindi ? preset.subtitleHi : preset.subtitleEn}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 4 Clean Tabs Bar (hidden cleanly while searching across all tabs) */}
        {!normalizedQuery ? (
          <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-indigo-600 text-white hv-keep-white'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHindi ? tab.labelHi : tab.labelEn}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <span>
              {isHindi
                ? `"${searchQuery.trim()}" के लिए ${totalMatches} नियंत्रण मिले`
                : `Showing ${totalMatches} matching setting${totalMatches === 1 ? '' : 's'} for "${searchQuery.trim()}"`}
            </span>
          </div>
        )}

        {/* Main Scrollable Card Area */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5 bg-slate-50/40 dark:bg-slate-950">
          {totalMatches === 0 ? (
            <div className="py-12 px-4 text-center border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900/50 space-y-3">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isHindi
                  ? `"${searchQuery.trim()}" से मेल खाने वाली कोई सेटिंग नहीं मिली`
                  : `No settings found matching "${searchQuery.trim()}"`}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isHindi
                  ? 'Negative Stock, Discount, Zero Balance, e-Way Bill या PF जैसे शब्द खोजकर देखें।'
                  : 'Try searching for terms like Negative Stock, Discount, Zero Balance, e-Way Bill, or PF.'}
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-semibold cursor-pointer"
              >
                {isHindi ? 'खोज साफ़ करें' : 'Reset Search'}
              </button>
            </div>
          ) : (
            <>
              {/* Bilingual Visual Toggle Cards */}
              {filteredCards.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredCards.map((card) => {
                    const Icon = card.icon;
                    const enabled = Boolean(settings[card.key]);
                    return (
                      <div
                        key={card.key}
                        onClick={() => handleToggle(card.key)}
                        className={`p-4 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-3.5 ${
                          enabled
                            ? 'bg-white dark:bg-slate-900 border-indigo-300 dark:border-indigo-700/70'
                            : 'bg-white dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${card.accentClass}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                              {card.titleEn}
                            </div>
                            <div className="text-xs font-medium text-indigo-600 dark:text-indigo-400 leading-snug">
                              {card.titleHi}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                              {isHindi ? card.descHi : card.descEn}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          aria-label={card.titleEn}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggle(card.key);
                          }}
                          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer mt-0.5 ${
                            enabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
                              enabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 1-Click Payroll & HR Launch Buttons */}
              {filteredPayrollShortcuts.length > 0 && (
                <div className="pt-2 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {isHindi ? '1-क्लिक पेरोल एवं HR लॉन्च शॉर्टकट्स' : '1-Click Payroll & HR Launchers'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isHindi
                          ? 'सीधे वेतन पर्ची, पे शीट, उपस्थिति रजिस्टर या बैंक भुगतान एडवाइस खोलें।'
                          : 'Jump directly to Pay Slip, Pay Sheet, Attendance Register, or Bank Payment Advice.'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {filteredPayrollShortcuts.map((shortcut) => {
                      const Icon = shortcut.icon;
                      return (
                        <button
                          key={shortcut.id}
                          type="button"
                          onClick={() => {
                            const saved = saveSmartControlCenterSettings(settings);
                            onSettingsChanged?.(saved);
                            if (onLaunchPayrollShortcut) {
                              onLaunchPayrollShortcut(shortcut.id, saved);
                            } else {
                              onClose();
                            }
                          }}
                          className="group p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-500 dark:hover:border-indigo-500 text-left transition-colors cursor-pointer flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors shrink-0" />
                          </div>
                          <div>
                            <div className="text-xs font-semibold text-slate-900 dark:text-white">
                              {shortcut.labelEn}
                            </div>
                            <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 mt-0.5">
                              {shortcut.labelHi}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                              {isHindi ? shortcut.descHi : shortcut.descEn}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Clean Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isHindi ? 'अनुशंसित डिफ़ॉल्ट पर रीसेट करें' : 'Reset to Recommended Defaults'}</span>
            </button>

            {onOpenLegacyAdvanced && (
              <button
                type="button"
                onClick={onOpenLegacyAdvanced}
                className="px-3 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors cursor-pointer"
              >
                {isHindi ? 'उन्नत ERP / इंडस्ट्री मॉड्यूल' : 'Advanced ERP & Industry Modules'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              {isHindi ? 'रद्द करें' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleSaveAndClose}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isHindi ? 'सुरक्षित करें और लागू करें' : 'Save & Apply'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
