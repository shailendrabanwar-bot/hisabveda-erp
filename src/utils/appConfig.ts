import {
  APP_VERSION,
  GITHUB_RELEASES_LATEST_PAGE_URL,
  WINDOWS_SETUP_ZIP_DOWNLOAD_URL,
} from './version';
export interface AppConfiguration {
  // General & Accounting
  negativeCashWarning: boolean;
  negativeStockWarning: boolean;
  negativeStockMode: 'ALLOW' | 'WARN' | 'BLOCK';
  billByBillTracking: boolean;
  autoRoundOff: boolean;
  showCreditLimitWarning: boolean;
  creditLimitAmount: number;
  dualEntryMode: boolean; // Dr/Cr vs Single Entry

  // Voucher & Data Entry Fast Track
  quickDateSkip: boolean;
  enterToTab: boolean;
  soundEffects: boolean;
  autoPrintInvoice: boolean;
  defaultVoucherType: 'invoice' | 'receipt' | 'payment' | 'journal' | 'contra';

  // Inventory & Stock
  maintainBatches: boolean;
  maintainFreeQty: boolean;
  itemDiscountColumn: boolean;
  hsnMandatory: boolean;
  defaultUnit: string;
  itemCodeMode: 'AUTO' | 'MANUAL';
  itemCodePrefix: string;
  itemCodeNextNumber: number;

  // Invoicing, GST & Universal Print Configuration
  ewayBillThreshold: number;
  showBankQrCode: boolean;
  showAuthorizedSignatory: boolean;
  invoiceCopies: number;
  defaultPaperSize: 'A4' | 'A5' | 'Letter' | 'Legal' | 'Thermal-3inch' | 'Thermal-58mm';
  invoicePrefix: string;
  printOrientation: 'portrait' | 'landscape';
  printMargins: 'compact' | 'standard' | 'wide';
  printFontScale: 'compact' | 'standard' | 'large';
  showCompanyLogoOnPrint: boolean;
  showTermsOnPrint: boolean;
  showHsnTaxBreakdown: boolean;
  showPreparedByCheckedBy: boolean;
  printCopyLabel: 'ORIGINAL' | 'DUPLICATE' | 'TRIPLICATE' | 'OFFICE' | 'NONE';
  printWatermarkText: string;
  invoicePrintTheme: 'GST_STANDARD' | 'MODERN';

  // Financial Statements & Reports
  defaultFinancialReportMode: 'condensed' | 'detailed';
  showZeroBalanceLedgers: boolean;

  // Responsive Display & Regional Format Preferences
  mobileDensity: 'compact' | 'comfortable';
  desktopDensity: 'compact' | 'comfortable';
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY';

  // TDS & Statutory Tax Configuration (आयकर टीडीएस एवं वैधानिक नियम)
  enableTds: boolean;
  enableTcs: boolean;
  companyTanNumber: string;
  tdsDeductorType: 'Company' | 'Individual_HUF' | 'Firm';
  autoTdsThresholdWarning: boolean;
  tdsHigherRateNoPan: boolean; // Sec 206AA: 20% if no PAN
  roundOffTdsToRupee: boolean; // Sec 288B: Round to nearest whole Rupee
  defaultTdsSection: '194C' | '194J' | '194I_Rent' | '194H' | '194Q';
  autoCreateTdsVoucher: boolean;

  // Special Enterprise Features & Security (असाधारण सुविधाएं)
  enableWhatsAppInvoice: boolean;
  whatsAppSenderName: string;
  enableThermalPosPrinter: boolean;
  thermalPaperWidth: '58mm' | '80mm';
  mcaAuditTrailMandatory: boolean; // MCA 2023 Audit Trail compliance
  booksLockDate: string; // Freeze transactions prior to date
  barcodeAutoIncrementQty: boolean; // Increment qty automatically on repeated scan
  bankMatchToleranceDays: number; // Cheque clearance tolerance days (± 1 to 5)

  // Software Modules & Feature Visibility Switches (मॉड्यूल और फीचर्स ऑन/ऑफ)
  accountingWithoutInventory: boolean; // Accounts-Only Mode: hide Inventory & Barcode POS, service/ledger billing only
  enableBarcodePos: boolean;
  enablePurchases: boolean;
  enableBankReconciliation: boolean;
  enableTaxCompliance: boolean;
  enablePayroll: boolean;
  enableBudgeting: boolean;
  enableAuditLog: boolean;
  posAutoPromptNewBarcode: boolean; // Open Quick Item + Stock dialog automatically when an unknown barcode is scanned in POS

  // Industry Profile & Granular Feature Toggles
  industryPreset: IndustryPreset;
  enableBatchExpiry: boolean;
  enableSerialImei: boolean;
  enableSizeColorVariants: boolean;
  enableJewelleryFields: boolean;
  enableMrpAndWholesale: boolean;
  enableMultiGodown: boolean;
  enableBarcodePrinting: boolean;
  enableRetailBarcodePos: boolean;
  enableRestaurantKotPos: boolean;
  enableHotelRoomBooking: boolean;
  enableDoctorPatientFields: boolean;
  enableTransporterVehicleDetails: boolean;
  enableGstCompliance: boolean;
  enableEwayBillEinvoice: boolean;
  enableTdsTcsAutomation: boolean;
  enableBudgetingCostCenters: boolean;
  enableRecurringInvoices: boolean;
  enablePayrollAttendance: boolean;
  enableCustomerPortalModule: boolean;
  enableAiComplianceCopilotModule: boolean;
  enableManufacturing: boolean;
  enableHousingSociety: boolean;

  // Windows Desktop (.exe) Installer Distribution
  windowsExeDownloadUrl: string; // Google Drive, GitHub Releases, or direct HTTPS URL to .exe installer
  windowsExeVersion: string;

  // Admin Webhook Notification on First-Time User Signup / Google Sign-In
  signupAlertWebhookUrl?: string;
}

export type IndustryPreset =
  | 'MEDICAL_PHARMACY'
  | 'GENERAL_RETAIL'
  | 'ELECTRONICS_MOBILE'
  | 'GARMENTS_FOOTWEAR'
  | 'JEWELLERY_SHOWROOM'
  | 'RESTAURANT_CAFE'
  | 'HOTEL_RESORT'
  | 'SCHOOL_COACHING'
  | 'WHOLESALE_DISTRIBUTOR'
  | 'MANUFACTURING_PRODUCTION'
  | 'SERVICE_AGENCY'
  | 'HOUSING_SOCIETY'
  | 'CUSTOM';

export const DEFAULT_WINDOWS_INSTALLER_URL = WINDOWS_SETUP_ZIP_DOWNLOAD_URL || GITHUB_RELEASES_LATEST_PAGE_URL;

function getEnvWindowsInstallerUrl(): string {
  if (typeof import.meta === 'undefined') return '';
  const env = (import.meta as any).env;
  const raw = env?.VITE_WINDOWS_INSTALLER_URL || env?.VITE_WINDOWS_EXE_URL || '';
  return String(raw).trim();
}

export const DEFAULT_APP_CONFIG: AppConfiguration = {
  negativeCashWarning: true,
  negativeStockWarning: true,
  negativeStockMode: 'WARN',
  billByBillTracking: true,
  autoRoundOff: true,
  showCreditLimitWarning: true,
  creditLimitAmount: 500000,
  dualEntryMode: true,

  quickDateSkip: false,
  enterToTab: true,
  soundEffects: true,
  autoPrintInvoice: false,
  defaultVoucherType: 'invoice',

  maintainBatches: false,
  maintainFreeQty: false,
  itemDiscountColumn: true,
  hsnMandatory: false,
  defaultUnit: 'PCS',
  itemCodeMode: 'AUTO',
  itemCodePrefix: 'ITM-',
  itemCodeNextNumber: 1001,

  ewayBillThreshold: 50000,
  showBankQrCode: true,
  showAuthorizedSignatory: true,
  invoiceCopies: 1,
  defaultPaperSize: 'A4',
  invoicePrefix: 'INV/2026-27/',
  printOrientation: 'portrait',
  printMargins: 'standard',
  printFontScale: 'standard',
  showCompanyLogoOnPrint: true,
  showTermsOnPrint: true,
  showHsnTaxBreakdown: true,
  showPreparedByCheckedBy: true,
  printCopyLabel: 'ORIGINAL',
  printWatermarkText: '',
  invoicePrintTheme: 'GST_STANDARD',

  defaultFinancialReportMode: 'condensed',
  showZeroBalanceLedgers: false,

  mobileDensity: 'compact',
  desktopDensity: 'comfortable',
  dateFormat: 'DD/MM/YYYY',

  // TDS Defaults
  enableTds: true,
  enableTcs: false,
  companyTanNumber: 'DELB12345F',
  tdsDeductorType: 'Company',
  autoTdsThresholdWarning: true,
  tdsHigherRateNoPan: true,
  roundOffTdsToRupee: true,
  defaultTdsSection: '194C',
  autoCreateTdsVoucher: true,

  // Special Enterprise Defaults
  enableWhatsAppInvoice: true,
  whatsAppSenderName: 'Hisab Veda ERP',
  enableThermalPosPrinter: false,
  thermalPaperWidth: '80mm',
  mcaAuditTrailMandatory: true,
  booksLockDate: '',
  barcodeAutoIncrementQty: true,
  bankMatchToleranceDays: 3,

  // Modules & Feature Visibility Defaults (All core ERP modules enabled by default)
  accountingWithoutInventory: false,
  enableBarcodePos: true,
  enablePurchases: true,
  enableBankReconciliation: true,
  enableTaxCompliance: true,
  enablePayroll: true,
  enableBudgeting: true,
  enableAuditLog: true,
  posAutoPromptNewBarcode: true,

  // Industry Profile & Granular Defaults
  industryPreset: 'GENERAL_RETAIL',
  enableBatchExpiry: true,
  enableSerialImei: false,
  enableSizeColorVariants: false,
  enableJewelleryFields: false,
  enableMrpAndWholesale: true,
  enableMultiGodown: true,
  enableBarcodePrinting: true,
  enableRetailBarcodePos: true,
  enableRestaurantKotPos: false,
  enableHotelRoomBooking: false,
  enableDoctorPatientFields: false,
  enableTransporterVehicleDetails: true,
  enableGstCompliance: true,
  enableEwayBillEinvoice: true,
  enableTdsTcsAutomation: true,
  enableBudgetingCostCenters: true,
  enableRecurringInvoices: false,
  enablePayrollAttendance: true,
  enableCustomerPortalModule: true,
  enableAiComplianceCopilotModule: true,
  enableManufacturing: false,
  enableHousingSociety: true,

  windowsExeDownloadUrl: getEnvWindowsInstallerUrl(),
  windowsExeVersion: APP_VERSION,
  signupAlertWebhookUrl: '',
};

export function applyIndustryPreset(
  current: AppConfiguration,
  preset: IndustryPreset
): AppConfiguration {
  const base = { ...current, industryPreset: preset };
  switch (preset) {
    case 'MEDICAL_PHARMACY':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: true,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: true,
        enableMultiGodown: true,
        enableBarcodePrinting: true,
        enableRetailBarcodePos: true,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: true,
        enableTransporterVehicleDetails: true,
        enableGstCompliance: true,
        enableEwayBillEinvoice: true,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: false,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: true,
        enableManufacturing: false,
      };
    case 'GENERAL_RETAIL':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: true,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: true,
        enableMultiGodown: true,
        enableBarcodePrinting: true,
        enableRetailBarcodePos: true,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: true,
        enableGstCompliance: true,
        enableEwayBillEinvoice: true,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: false,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: true,
        enableManufacturing: false,
      };
    case 'ELECTRONICS_MOBILE':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: false,
        enableSerialImei: true,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: true,
        enableMultiGodown: true,
        enableBarcodePrinting: true,
        enableRetailBarcodePos: true,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: true,
        enableGstCompliance: true,
        enableEwayBillEinvoice: true,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: false,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: false,
        enableManufacturing: false,
      };
    case 'GARMENTS_FOOTWEAR':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: false,
        enableSerialImei: false,
        enableSizeColorVariants: true,
        enableJewelleryFields: false,
        enableMrpAndWholesale: true,
        enableMultiGodown: true,
        enableBarcodePrinting: true,
        enableRetailBarcodePos: true,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: true,
        enableGstCompliance: true,
        enableEwayBillEinvoice: true,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: false,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: false,
        enableManufacturing: false,
      };
    case 'JEWELLERY_SHOWROOM':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: false,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: true,
        enableMrpAndWholesale: false,
        enableMultiGodown: true,
        enableBarcodePrinting: true,
        enableRetailBarcodePos: true,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: true,
        enableGstCompliance: true,
        enableEwayBillEinvoice: true,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: false,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: false,
        enableManufacturing: false,
        defaultUnit: 'GMS',
      };
    case 'RESTAURANT_CAFE':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: true,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: false,
        enableMultiGodown: false,
        enableBarcodePrinting: false,
        enableRetailBarcodePos: false,
        enableRestaurantKotPos: true,
        enableHotelRoomBooking: Boolean(current.enableHotelRoomBooking),
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: false,
        enableGstCompliance: true,
        enableEwayBillEinvoice: false,
        enableTdsTcsAutomation: false,
        enableBudgetingCostCenters: false,
        enableRecurringInvoices: false,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: true,
        enableManufacturing: false,
      };
    case 'HOTEL_RESORT':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: false,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: false,
        enableMultiGodown: false,
        enableBarcodePrinting: false,
        enableRetailBarcodePos: false,
        enableRestaurantKotPos: true,
        enableHotelRoomBooking: true,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: false,
        enableGstCompliance: true,
        enableEwayBillEinvoice: false,
        enableTdsTcsAutomation: false,
        enableBudgetingCostCenters: false,
        enableRecurringInvoices: false,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: false,
        enableManufacturing: false,
      };
    case 'SCHOOL_COACHING':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: false,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: false,
        enableMultiGodown: false,
        enableBarcodePrinting: false,
        enableRetailBarcodePos: false,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: false,
        enableGstCompliance: true,
        enableEwayBillEinvoice: false,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: true,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        enableWhatsAppInvoice: true,
        maintainBatches: false,
        enableManufacturing: false,
      };
    case 'WHOLESALE_DISTRIBUTOR':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: true,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: true,
        enableMultiGodown: true,
        enableBarcodePrinting: true,
        enableRetailBarcodePos: true,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: true,
        enableGstCompliance: true,
        enableEwayBillEinvoice: true,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: true,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: true,
        enableManufacturing: false,
      };
    case 'MANUFACTURING_PRODUCTION':
      return {
        ...base,
        accountingWithoutInventory: false,
        enableBatchExpiry: false,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: true,
        enableMultiGodown: true,
        enableBarcodePrinting: true,
        enableRetailBarcodePos: true,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: true,
        enableGstCompliance: true,
        enableEwayBillEinvoice: true,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: false,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: false,
        enableManufacturing: true,
      };
    case 'SERVICE_AGENCY':
      return {
        ...base,
        accountingWithoutInventory: true,
        enableBatchExpiry: false,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: false,
        enableMultiGodown: false,
        enableBarcodePrinting: false,
        enableRetailBarcodePos: false,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: false,
        enableGstCompliance: true,
        enableEwayBillEinvoice: false,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: true,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: false,
        enableManufacturing: false,
      };
    case 'HOUSING_SOCIETY':
      return {
        ...base,
        accountingWithoutInventory: true,
        enableHousingSociety: true,
        enableBarcodePos: false,
        enablePurchases: true,
        enableBankReconciliation: true,
        enableTaxCompliance: true,
        enablePayroll: true,
        enableBudgeting: true,
        enableAuditLog: true,
        enableBatchExpiry: false,
        enableSerialImei: false,
        enableSizeColorVariants: false,
        enableJewelleryFields: false,
        enableMrpAndWholesale: false,
        enableMultiGodown: false,
        enableBarcodePrinting: false,
        enableRetailBarcodePos: false,
        enableRestaurantKotPos: false,
        enableHotelRoomBooking: false,
        enableDoctorPatientFields: false,
        enableTransporterVehicleDetails: false,
        enableGstCompliance: true,
        enableEwayBillEinvoice: false,
        enableTdsTcsAutomation: true,
        enableBudgetingCostCenters: true,
        enableRecurringInvoices: true,
        enablePayrollAttendance: true,
        enableCustomerPortalModule: true,
        enableAiComplianceCopilotModule: true,
        maintainBatches: false,
        enableManufacturing: false,
      };
    case 'CUSTOM':
    default:
      return base;
  }
};

const CONFIG_STORAGE_KEY = 'sna_app_configuration_v1';

export function loadAppConfig(): AppConfiguration {
  if (typeof window === 'undefined') return DEFAULT_APP_CONFIG;
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_CONFIG;
    const parsed = JSON.parse(raw);
    const merged: AppConfiguration = { ...DEFAULT_APP_CONFIG, ...parsed };
    const staleVersions = new Set(['2.0.0', '2.4.2', '2.4.5', '2.4.6']);
    if (!merged.windowsExeVersion || staleVersions.has(merged.windowsExeVersion.replace(/^v/i, '').trim())) {
      merged.windowsExeVersion = APP_VERSION;
    }
    if (merged.windowsExeDownloadUrl && merged.windowsExeDownloadUrl.includes('/shailendrabanwar-bot/hisabveda-erp/releases/')) {
      merged.windowsExeDownloadUrl = DEFAULT_WINDOWS_INSTALLER_URL;
    }
    if (!parsed.negativeStockMode) {
      merged.negativeStockMode = merged.negativeStockWarning === false ? 'ALLOW' : 'WARN';
    } else {
      merged.negativeStockWarning = merged.negativeStockMode !== 'ALLOW';
    }
    merged.itemCodeMode = parsed.itemCodeMode === 'MANUAL' ? 'MANUAL' : 'AUTO';
    merged.itemCodePrefix =
      typeof parsed.itemCodePrefix === 'string' ? parsed.itemCodePrefix : DEFAULT_APP_CONFIG.itemCodePrefix;
    merged.itemCodeNextNumber =
      Number.isFinite(Number(parsed.itemCodeNextNumber)) && Number(parsed.itemCodeNextNumber) >= 1
        ? Math.floor(Number(parsed.itemCodeNextNumber))
        : DEFAULT_APP_CONFIG.itemCodeNextNumber;
    return merged;
  } catch (e) {
    console.error('Failed to parse app config:', e);
    return DEFAULT_APP_CONFIG;
  }
}

export function generateNextItemCode(
  items: Array<{ code?: string }>,
  prefix: string = DEFAULT_APP_CONFIG.itemCodePrefix,
  startNumber: number = DEFAULT_APP_CONFIG.itemCodeNextNumber
): string {
  const cleanPrefix = typeof prefix === 'string' ? prefix : 'ITM-';
  const baseStart = Number.isFinite(Number(startNumber)) && Number(startNumber) >= 1
    ? Math.floor(Number(startNumber))
    : 1001;
  const escapedPrefix = cleanPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escapedPrefix}(\\d+)$`, 'i');
  const existingCodes = new Set(
    (items || [])
      .map((it) => String(it?.code || '').trim().toUpperCase())
      .filter(Boolean)
  );

  let maxNum = baseStart - 1;
  for (const it of items || []) {
    const raw = String(it?.code || '').trim();
    const match = raw.match(pattern);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }

  let candidateNum = Math.max(baseStart, maxNum + 1);
  const minWidth = Math.max(3, String(baseStart).length);
  let candidate = `${cleanPrefix}${String(candidateNum).padStart(minWidth, '0')}`;
  while (existingCodes.has(candidate.toUpperCase())) {
    candidateNum += 1;
    candidate = `${cleanPrefix}${String(candidateNum).padStart(minWidth, '0')}`;
  }
  return candidate;
}

export function saveAppConfig(config: AppConfiguration): void {
  if (typeof window === 'undefined') return;
  try {
    const normalizedMode: AppConfiguration['negativeStockMode'] =
      config.negativeStockMode || (config.negativeStockWarning === false ? 'ALLOW' : 'WARN');
    const normalized: AppConfiguration = {
      ...config,
      negativeStockMode: normalizedMode,
      negativeStockWarning: normalizedMode !== 'ALLOW',
      itemCodeMode: config.itemCodeMode === 'MANUAL' ? 'MANUAL' : 'AUTO',
      itemCodePrefix: typeof config.itemCodePrefix === 'string' ? config.itemCodePrefix : 'ITM-',
      itemCodeNextNumber:
        Number.isFinite(Number(config.itemCodeNextNumber)) && Number(config.itemCodeNextNumber) >= 1
          ? Math.floor(Number(config.itemCodeNextNumber))
          : 1001,
    };
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    if (window.hisabvedaDesktop?.saveSettings) {
      window.hisabvedaDesktop.saveSettings(normalized).catch((err) => {
        console.warn('Desktop settings mirror failed:', err);
      });
    }
    window.dispatchEvent(new CustomEvent('sna_config_updated', { detail: normalized }));
  } catch (e) {
    console.error('Failed to save app config:', e);
  }
}

/**
 * Resolves a configured Windows Desktop (.exe) installer URL (supporting direct HTTPS links,
 * GitHub Releases asset links, and standard Google Drive share links -> direct download URL).
 */
export function resolveWindowsInstallerUrl(rawUrl?: string): string {
  const envFallback = getEnvWindowsInstallerUrl();
  const trimmed = (rawUrl || envFallback || '').trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    // Automatically convert Google Drive /file/d/<ID>/view or /open?id=<ID> to direct download URL
    if (parsed.hostname.includes('drive.google.com')) {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/i);
      const fileId = fileMatch?.[1] || parsed.searchParams.get('id');
      if (fileId) {
        return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
      }
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

/**
 * Pure module visibility check used by Sidebar, Header, Shortcuts, and App router.
 * - Accounting Without Inventory ("Accounts Only"): hides Inventory (`items`) & Barcode POS (`pos`).
 * - Individual module toggles hide their corresponding tabs even when Inventory is active.
 */
export function isNavTabEnabled(tab: string, config: AppConfiguration): boolean {
  if (config.accountingWithoutInventory) {
    if (tab === 'items' || tab === 'pos' || tab === 'manufacturing') return false;
  }
  switch (tab) {
    case 'pos':
      return Boolean(config.enableBarcodePos);
    case 'restaurant-pos':
      return Boolean(config.enableRestaurantKotPos || config.enableHotelRoomBooking);
    case 'manufacturing':
      return Boolean(config.enableManufacturing);
    case 'society':
      return Boolean(config.enableHousingSociety ?? true);
    case 'purchases':
      return Boolean(config.enablePurchases);
    case 'reconciliation':
      return Boolean(config.enableBankReconciliation);
    case 'tax':
      return Boolean(config.enableTaxCompliance);
    case 'payroll':
      return Boolean(config.enablePayroll);
    case 'budgeting':
      return Boolean(config.enableBudgeting);
    case 'audit':
      return Boolean(config.enableAuditLog);
    default:
      return true;
  }
}

export type ErpFeaturePreset = 'FULL_ERP' | 'ACCOUNTS_ONLY' | 'POS_RETAIL';

export function applyErpFeaturePreset(
  current: AppConfiguration,
  preset: ErpFeaturePreset
): AppConfiguration {
  if (preset === 'ACCOUNTS_ONLY') {
    return {
      ...current,
      accountingWithoutInventory: true,
      enableBarcodePos: false,
      enablePurchases: true,
      enableBankReconciliation: true,
      enableTaxCompliance: true,
      enablePayroll: true,
      enableBudgeting: true,
      enableAuditLog: true,
    };
  }
  if (preset === 'POS_RETAIL') {
    return {
      ...current,
      accountingWithoutInventory: false,
      enableBarcodePos: true,
      posAutoPromptNewBarcode: true,
      barcodeAutoIncrementQty: true,
      enablePurchases: true,
      enableBankReconciliation: true,
      enableTaxCompliance: true,
    };
  }
  // FULL_ERP
  return {
    ...current,
    accountingWithoutInventory: false,
    enableBarcodePos: true,
    enablePurchases: true,
    enableBankReconciliation: true,
    enableTaxCompliance: true,
    enablePayroll: true,
    enableBudgeting: true,
    enableAuditLog: true,
    posAutoPromptNewBarcode: true,
  };
}

import { safeCreateAudioContext } from './safeBrowserApis';

export function playAudioBeep(type: 'success' | 'warning' | 'click' = 'success'): void {
  try {
    if (typeof window === 'undefined') return;
    const ctx = safeCreateAudioContext();
    if (!ctx || typeof ctx.createOscillator !== 'function' || typeof ctx.createGain !== 'function') {
      try {
        void ctx?.close?.();
      } catch {
        // ignore close failure
      }
      return;
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        void ctx.close?.();
      } catch {
        // ignore close failure
      }
    };

    if (type === 'success') {
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08); // A5
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } else if (type === 'warning') {
      osc.frequency.setValueAtTime(320, ctx.currentTime);
      osc.frequency.setValueAtTime(240, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } else {
      osc.frequency.setValueAtTime(800, ctx.currentTime);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
      osc.start();
      osc.stop(ctx.currentTime + 0.06);
    }
  } catch {
    // Audio context may be blocked or unavailable in desktop/restricted environments
  }
}
