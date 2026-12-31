import { APP_VERSION, APP_VERSION_TAG, getDisplayAppVersion } from '../../utils/version';
import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  Building2, 
  Landmark, 
  QrCode, 
  Save, 
  CheckCircle2, 
  Package, 
  Download, 
  UploadCloud, 
  FileSpreadsheet, 
  FolderArchive, 
  Check, 
  Loader2, 
  Calendar, 
  Image, 
  Upload, 
  Trash2, 
  ShieldCheck, 
  KeyRound,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  RotateCcw,
  AlertTriangle,
  Sparkles,
  Plus,
  ArrowRightLeft,
  ToggleRight,
  SlidersHorizontal,
  PenTool,
  Clock,
  Cpu,
  Copy,
  MessageCircle,
  RefreshCw,
  Smartphone,
  Printer,
  Palette,
  Monitor,
  Sun,
  Moon,
  Rocket,
  FileText,
  Factory
} from 'lucide-react';
import JSZip from 'jszip';
import {
  AppData,
  CompanyDetails,
  CompanyGstRegistrationType,
  Currency,
  ItemMaster,
  NumberFormatMode,
  PartyMaster,
  UserRole,
} from '../../types';
import { exportBackupJSON, formatCurrency, PreImportSnapshot } from '../../utils/storage';
import { INDIAN_STATE_CODES } from '../../utils/gstin';
import {
  AppConfiguration,
  INDUSTRY_PROFILE_OPTIONS,
  IndustryPreset,
  getIndustryProfileOption,
  loadAppConfig,
  saveAppConfig,
} from '../../utils/appConfig';
import type { AppTheme } from '../Header';
import {
  COUNTRY_PRESETS,
  CURRENCY_OPTIONS,
  getCompanyRegistrationLabel,
  getSafeCompanyDisplayName,
  resolveCompanyTaxProfile,
  validateMandatoryCompanyProfile,
} from '../../utils/companyProfile';
import { RolePermissions, getRolePermissions, normalizeUserRole } from '../../utils/rbac';
import {
  getEditionEntitlements,
  getHardwareBindingInfo,
  getOrGenerateMachineId,
  getTrialStatus,
} from '../../utils/license';
import { BulkImportUtility } from './BulkImportUtility';
import { TallyXmlImporter } from './TallyXmlImporter';
import { TallyImportCommitPayload, TallyLastImportBatch } from '../../utils/tallyXmlImporter';
import { UniversalSoftwareImporter } from './UniversalSoftwareImporter';
import { ExternalImportCommitPayload, ExternalLastImportBatch } from '../../utils/multiSoftwareImporter';
import {
  downloadWindowsDesktopShortcutZip,
  downloadWindowsExeBuilderZip,
  downloadAndroidApkBuilderZip,
  buildWindowsDesktopShortcutBat,
  buildWindowsExeBuilderBat,
  buildDesktopLauncherBat,
  buildElectronMainCjs,
  resolvePublicAppUrl,
} from '../../utils/desktopShortcut';

interface CompanySettingsProps {
  data: AppData;
  isHindi: boolean;
  onUpdateCompany: (company: CompanyDetails) => void;
  onBulkImportItems: (items: ItemMaster[], mode: 'merge' | 'append') => void;
  onBulkImportParties: (parties: PartyMaster[], mode: 'merge' | 'append') => void;
  onUpdateSecurityPinAndPass?: (newPin: string, pinRequired: boolean, newAdminPass?: string) => void;
  onOpenSecurityModal?: () => void;
  onLoadSampleDemoData?: () => void;
  onResetToCleanWorkspace?: () => void;
  onImportTallyData?: (payload: TallyImportCommitPayload) => void;
  lastTallyImportBatch?: TallyLastImportBatch | null;
  onUndoLastTallyImport?: () => void;
  onRemoveAllTallyData?: () => void;
  onMergeDuplicateLedgers?: (selectedClusterIds?: string[], balanceStrategy?: 'KEEP_PRIMARY_OR_NONZERO' | 'SUM') => void;
  onImportExternalData?: (payload: ExternalImportCommitPayload) => void;
  lastExternalImportBatch?: ExternalLastImportBatch | null;
  onUndoLastExternalImport?: () => void;
  onRemoveAllExternalData?: () => void;
  preImportSnapshot?: PreImportSnapshot | null;
  onRestorePreImportSnapshot?: () => void;
  onSwitchCompany?: (company: CompanyDetails) => void;
  onCreateNewCompany?: (newCompany: CompanyDetails) => void;
  onDeleteCompany?: (companyId: string) => void;
  onResetSoleCompany?: () => void;
  onOpenCompanyManagerModal?: () => void;
  onOpenFeaturesModal?: () => void;
  onOpenLicenseModal?: () => void;
  onOpenAdminLicenseGenerator?: () => void;
  onOpenQuickIndustryDemo?: () => void;
  onResetDemoCompany?: (company: CompanyDetails) => void;
  onResetAllDemoAndReinitClean?: () => void;
  onOpenSoftwareUpdateModal?: () => void;
  onOpenMobileModal?: () => void;
  onOpenMasterPinModal?: () => void;
  activeUserRole?: UserRole;
  permissions?: RolePermissions;
  isSuperAdmin?: boolean;
  onRecordAuditLog?: (action: string, details: string) => void;
  appConfig?: AppConfiguration;
  onUpdateAppConfig?: (cfg: AppConfiguration) => void;
  theme?: AppTheme;
  onUpdateTheme?: (t: AppTheme) => void;
  zoomLevel?: number;
  onUpdateZoom?: (z: number) => void;
}

export const CompanySettings: React.FC<CompanySettingsProps> = ({
  data,
  isHindi,
  onUpdateCompany,
  onBulkImportItems,
  onBulkImportParties,
  onUpdateSecurityPinAndPass,
  onOpenSecurityModal,
  onOpenMasterPinModal,
  onOpenMobileModal,
  onLoadSampleDemoData,
  onResetToCleanWorkspace,
  onImportTallyData,
  lastTallyImportBatch,
  onUndoLastTallyImport,
  onRemoveAllTallyData,
  onMergeDuplicateLedgers,
  onImportExternalData,
  lastExternalImportBatch,
  onUndoLastExternalImport,
  onRemoveAllExternalData,
  preImportSnapshot,
  onRestorePreImportSnapshot,
  onSwitchCompany,
  onCreateNewCompany,
  onDeleteCompany,
  onResetSoleCompany,
  onOpenCompanyManagerModal,
  onOpenFeaturesModal,
  onOpenLicenseModal,
  onOpenAdminLicenseGenerator,
  onOpenQuickIndustryDemo,
  onResetDemoCompany,
  onResetAllDemoAndReinitClean,
  onOpenSoftwareUpdateModal,
  activeUserRole = 'ADMIN',
  permissions,
  isSuperAdmin = false,
  onRecordAuditLog,
  appConfig: appConfigProp,
  onUpdateAppConfig,
  theme = 'slate',
  onUpdateTheme,
  zoomLevel = 100,
  onUpdateZoom,
}) => {
  const rbac = permissions || getRolePermissions(normalizeUserRole(activeUserRole));
  const editionEntitlements = getEditionEntitlements(data.license, data, Date.now(), { isHindi });
  const [activeTab, setActiveTab] = useState<'profile' | 'invoicing' | 'preferences' | 'security' | 'license' | 'import' | 'downloads'>('profile');
  const [localAppConfig, setLocalAppConfig] = useState<AppConfiguration>(() => appConfigProp || loadAppConfig());
  const [prefSavedMsg, setPrefSavedMsg] = useState<string | null>(null);
  const [copiedMachineId, setCopiedMachineId] = useState(false);
  const [importSubMode, setImportSubMode] = useState<'TALLY_XML' | 'OTHER_SOFTWARE' | 'CSV'>('TALLY_XML');
  const [form, setForm] = useState<CompanyDetails>(data.company);
  const [saved, setSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [quickCreateError, setQuickCreateError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [zipSuccess, setZipSuccess] = useState(false);
  const [isDownloadingTool, setIsDownloadingTool] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState<{
    title: string;
    detail: string;
    tone: 'emerald' | 'sky' | 'amber';
  } | null>(null);
  const [confirmLoadDemo, setConfirmLoadDemo] = useState(false);
  const [confirmResetAllDemos, setConfirmResetAllDemos] = useState(false);
  const [confirmDeleteCompanyId, setConfirmDeleteCompanyId] = useState<string | null>(null);
  const [showQuickCreateCompany, setShowQuickCreateCompany] = useState(false);
  const [newCmpName, setNewCmpName] = useState('');
  const [newCmpIndustryPreset, setNewCmpIndustryPreset] = useState<IndustryPreset | ''>('');
  const [newCmpBusinessType, setNewCmpBusinessType] = useState<'GENERAL' | 'RESTAURANT'>('GENERAL');
  const [newCmpBatchGodown, setNewCmpBatchGodown] = useState(false);
  const [newCmpCountry, setNewCmpCountry] = useState('India');
  const [newCmpCurrency, setNewCmpCurrency] = useState<Currency>('INR');
  const [newCmpNumberFormat, setNewCmpNumberFormat] = useState<NumberFormatMode>('INDIAN');
  const [newCmpGstEnabled, setNewCmpGstEnabled] = useState(true);
  const [newCmpRegType, setNewCmpRegType] = useState<CompanyGstRegistrationType>('REGULAR');
  const [newCmpGstin, setNewCmpGstin] = useState('');
  const [newCmpStateCode, setNewCmpStateCode] = useState('23');
  const [newCmpStateText, setNewCmpStateText] = useState('');
  const [newCmpFyStart, setNewCmpFyStart] = useState('2026-04-01');
  const [newCmpPhone, setNewCmpPhone] = useState('');
  const [newCmpAltPhone, setNewCmpAltPhone] = useState('');
  const [newCmpWhatsapp, setNewCmpWhatsapp] = useState('');
  const [newCmpEmail, setNewCmpEmail] = useState('');
  const [newCmpWebsite, setNewCmpWebsite] = useState('');
  const [newCmpAddress, setNewCmpAddress] = useState('');
  const [newCmpCity, setNewCmpCity] = useState('');
  const [newCmpPincode, setNewCmpPincode] = useState('');

  const companiesList: CompanyDetails[] =
    data.companiesList && data.companiesList.length > 0
      ? data.companiesList
      : [{ ...data.company, id: data.company.id || 'cmp_1' }];

  const normalizeCompanyForm = (cmp: CompanyDetails): CompanyDetails => {
    const p = resolveCompanyTaxProfile(cmp);
    const cfg = loadAppConfig();
    return {
      ...cmp,
      country: p.country,
      currency: p.currency,
      numberFormat: p.numberFormat,
      gstEnabled: p.gstEnabled,
      gstRegistrationType: p.gstEnabled
        ? (p.gstRegistrationType === 'COMPOSITION' || p.gstRegistrationType === 'SEZ_EXPORT'
            ? p.gstRegistrationType
            : 'REGULAR')
        : 'UNREGISTERED',
      compositionTaxRate: p.compositionTaxRate,
      cessEnabled: p.cessEnabled,
      ewayBillEnabled: p.ewayBillEnabled,
      tdsTcsEnabled: p.tdsTcsEnabled,
      batchGodownEnabled: p.batchGodownEnabled,
      negativeStockMode: cmp.negativeStockMode || cfg.negativeStockMode || 'WARN',
    };
  };

  useEffect(() => {
    setForm(normalizeCompanyForm(data.company));
    setProfileError(null);
  }, [data.company]);

  useEffect(() => {
    if (appConfigProp) {
      setLocalAppConfig(appConfigProp);
    }
  }, [appConfigProp]);

  const updateConfigSetting = (patch: Partial<AppConfiguration>, feedbackLabel?: string) => {
    const nextConfig: AppConfiguration = { ...localAppConfig, ...patch };
    setLocalAppConfig(nextConfig);
    if (onUpdateAppConfig) {
      onUpdateAppConfig(nextConfig);
    } else {
      saveAppConfig(nextConfig);
    }
    setPrefSavedMsg(feedbackLabel || (isHindi ? 'सेटिंग तुरंत लागू हो गई!' : 'Setting applied live!'));
    setTimeout(() => setPrefSavedMsg(null), 2200);
  };

  // Security & Master PIN State
  const [securityPinInput, setSecurityPinInput] = useState(data.securityPin || '');
  const [confirmPinInput, setConfirmPinInput] = useState(data.securityPin || '');
  const [pinEnabled, setPinEnabled] = useState(data.pinRequired);
  const [showPin, setShowPin] = useState(false);
  const [securityStatusMsg, setSecurityStatusMsg] = useState<string | null>(null);
  const [securityErrorMsg, setSecurityErrorMsg] = useState<string | null>(null);

  const trialStatus = getTrialStatus(data.license, data);
  const hwInfo = getHardwareBindingInfo();
  const machineId = hwInfo.machineId || getOrGenerateMachineId();
  const appVersionLabel = getDisplayAppVersion();
  const whatsappLicenseHref = `https://wa.me/918109955303?text=${encodeURIComponent(
    `Hello HisabVeda Team, please issue my Signed License Certificate (HV-LIC-V3) & Unique Activation Code.\n\nHardware Machine ID: ${machineId}`
  )}`;

  const handleChange = (field: keyof CompanyDetails, val: any) => {
    setProfileError(null);
    if (field === 'gstin' && (form.country || 'India').toLowerCase() === 'india') {
      const cleanGstin = String(val || '')
        .toUpperCase()
        .replace(/[^0-9A-Z]/g, '')
        .slice(0, 15);
      const code = cleanGstin.slice(0, 2);
      const matchedState = cleanGstin.length >= 2 ? INDIAN_STATE_CODES[code] : undefined;
      setForm((prev) => ({
        ...prev,
        gstin: cleanGstin,
        ...(matchedState ? { stateCode: code, state: matchedState } : {}),
        ...(cleanGstin.length >= 12 && !prev.pan ? { pan: cleanGstin.slice(2, 12) } : {}),
      }));
      return;
    }
    setForm(prev => ({ ...prev, [field]: val }));
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!rbac.canEditCompanySettings) return;
    setLogoError(null);
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        setLogoError(isHindi ? 'लोगो फ़ाइल का आकार 2MB से कम होना चाहिए!' : 'Logo file size must be under 2MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          handleChange('logoUrl', reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!rbac.canEditCompanySettings) return;
    setLogoError(null);
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 1 * 1024 * 1024) {
        setLogoError(isHindi ? 'हस्ताक्षर फ़ाइल 1MB से कम होनी चाहिए!' : 'Signature image size must be under 1MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          handleChange('signatureUrl', reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rbac.canEditCompanySettings) return;
    setProfileError(null);

    const validation = validateMandatoryCompanyProfile(form, isHindi);
    if (!validation.isValid) {
      setProfileError(validation.error || 'Please complete all mandatory company fields.');
      return;
    }

    const sanitizedForm: CompanyDetails = {
      ...form,
      name: form.name.trim(),
      gstEnabled: !validation.isUnregistered,
      gstRegistrationType: validation.isUnregistered ? 'UNREGISTERED' : form.gstRegistrationType || 'REGULAR',
      gstin: validation.cleanGstin,
      pan:
        form.pan?.trim().toUpperCase() ||
        (validation.cleanGstin.length >= 12 ? validation.cleanGstin.slice(2, 12) : ''),
      stateCode: validation.normalizedStateCode,
      state: validation.normalizedStateName,
      phone: form.phone.trim(),
      address: form.address.trim(),
      isConfigured: true,
    };

    setForm(sanitizedForm);
    onUpdateCompany(sanitizedForm);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  // Generate and Download All Setup Files in One ZIP Folder
  const handleDownloadAllInOneZip = async () => {
    setIsZipping(true);
    setZipSuccess(false);

    try {
      const zip = new JSZip();
      const setupFolder = zip.folder("HisabVeda_ERP_Setup_Package");

      // 1. README Setup Instructions
      const targetAppUrl = resolvePublicAppUrl();
      const readmeText = `================================================================================
           HISABVEDA ERP SOFTWARE ${APP_VERSION_TAG} - COMPLETE SETUP & INSTALLATION PACKAGE
================================================================================

This ZIP folder contains all required setup scripts, desktop shortcut creator
with the official HisabVeda icon, templates, and database masters.

FOLDER CONTENTS:
----------------
1. README_SETUP_GUIDE.txt                   - Setup instructions & system specs.
2. Install_HisabVeda_Desktop_Shortcut.bat - 1-Click Windows Desktop Icon Installer.
3. HisabVeda.ico                            - Official HisabVeda ERP Windows Icon.
4. Build_Hisabveda_Windows_EXE.bat          - Batch script to build offline Windows .EXE installer.
5. Launch_Hisabveda_Desktop_App.bat         - 1-Click launcher script to run application window.
6. Hisabveda_ERP_Setup_Bundle.json          - Full configuration bundle.
7. Hisabveda_Database_Backup.json           - Complete JSON database backup.
8. Hisabveda_Items_Import_Template.csv      - Sample CSV template for bulk inventory items.
9. Hisabveda_Parties_Import_Template.csv    - Sample CSV template for bulk party masters.
10. electron_main.cjs                       - Electron main process script.
================================================================================
`;
      setupFolder?.file("README_SETUP_GUIDE.txt", readmeText);

      // Include official .ico logo if reachable
      try {
        const icoResp = await fetch('/hv-icon.ico', { cache: 'no-store' });
        if (icoResp.ok) {
          setupFolder?.file("HisabVeda.ico", new Uint8Array(await icoResp.arrayBuffer()));
        }
      } catch {
        // Ignore if icon fetch fails offline
      }

      // 2. Desktop Shortcut Installer + Windows EXE Builder + Launcher
      setupFolder?.file("Install_HisabVeda_Desktop_Shortcut.bat", buildWindowsDesktopShortcutBat(targetAppUrl));
      setupFolder?.file("Build_Hisabveda_Windows_EXE.bat", buildWindowsExeBuilderBat());
      setupFolder?.file("Launch_Hisabveda_Desktop_App.bat", buildDesktopLauncherBat(targetAppUrl));

      // 4. Setup Bundle JSON
      const setupBundle = {
        softwareName: "Hisabveda ERP Software",
        version: APP_VERSION,
        releaseDate: new Date().toISOString(),
        company: data.company,
        accountsMaster: data.accounts,
        itemsMaster: data.items,
        partiesMaster: data.parties,
        budgetsMaster: data.budgets,
        initialInvoices: data.invoices,
        initialVouchers: data.vouchers
      };
      setupFolder?.file("Hisabveda_ERP_Setup_Bundle.json", JSON.stringify(setupBundle, null, 2));

      // 5. Full Database Backup JSON (Safeguarded: always reset to 7-day trial for setup distributions)
      const sanitizedBackup = {
        ...data,
        license: {
          ...data.license,
          isLicensed: false,
          licenseType: 'TRIAL',
          trialStartDate: new Date().toISOString(),
          licenseKey: ''
        }
      };
      setupFolder?.file("Hisabveda_Database_Backup.json", JSON.stringify(sanitizedBackup, null, 2));

      // 6. CSV Items Template
      const itemsCsv = `code,name,description,hsnSacCode,unit,purchasePrice,salesPrice,taxRate,currentStock,minStockLevel,category\nITM-101,Office Laptop i7,16GB RAM 512GB SSD,8471,Pcs,45000,58000,18,12,3,Electronics\nITM-102,Ergonomic Executive Chair,High Back Mesh Chair,9401,Pcs,4200,6500,18,25,5,Furniture\nITM-103,Wireless Optical Mouse,2.4GHz High Precision,8471,Pcs,350,650,18,50,10,Accessories`;
      setupFolder?.file("Hisabveda_Items_Import_Template.csv", itemsCsv);

      // 7. CSV Parties Template
      const partiesCsv = `code,name,type,gstin,pan,email,phone,address,state,stateCode,creditLimit,openingBalance,balanceType\nCUST-101,Apex Global Solutions,CUSTOMER,07AAAAA0000A1Z5,AAAAA0000A,info@apexglobal.com,9876543210,123 Corporate Tower,Delhi,07,500000,15000,DR\nVEND-201,Supreme Tech Suppliers,VENDOR,27BBBBB1111B2Z3,BBBBB1111B,sales@supremetech.com,9123456789,45 Industrial Estate,Maharashtra,27,1000000,0,CR`;
      setupFolder?.file("Hisabveda_Parties_Import_Template.csv", partiesCsv);

      // 8. Electron Main CJS
      setupFolder?.file("electron_main.cjs", buildElectronMainCjs(targetAppUrl));

      // Generate Zip Content
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Hisabveda_ERP_Setup_Package_${new Date().toISOString().split('T')[0]}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setZipSuccess(true);
      setTimeout(() => setZipSuccess(false), 5000);
    } catch (err) {
      console.error("Failed to generate ZIP", err);
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <div className="md:flex-1 md:min-h-0 flex flex-col p-2.5 sm:p-4 md:p-5 gap-2.5 sm:gap-3.5 max-w-5xl mx-auto w-full md:overflow-hidden text-[var(--text-primary)] text-xs">
      {/* Top Banner */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between hv-surface p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-[var(--border-primary)] shadow-lg gap-2.5 sm:gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Settings className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-500 shrink-0" />
            <span>{isHindi ? 'सेटिंग्स एवं कॉन्फ़िगरेशन केंद्र' : 'Settings & Configuration'}</span>
          </h2>
          <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-0.5">
            {isHindi
              ? 'व्यापार प्रोफ़ाइल, प्रिंट/थर्मल सेटिंग्स, डिस्प्ले घनत्व, सुरक्षा और डेटा इंपोर्ट'
              : 'Business profile, thermal/A4 print layout, display preferences, security & data import'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {onOpenSoftwareUpdateModal && (
            <button
              type="button"
              onClick={onOpenSoftwareUpdateModal}
              className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl hv-pill-indigo border hover:opacity-90 font-bold text-[11px] sm:text-xs transition cursor-pointer shadow"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isHindi ? 'अपडेट' : 'Updates'}</span>
              <span className="font-mono text-[10px] hv-surface px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[var(--text-primary)]">
                {appVersionLabel}
              </span>
            </button>
          )}
          {onOpenFeaturesModal && rbac.canEditCompanySettings && (
            <button
              type="button"
              onClick={onOpenFeaturesModal}
              className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl hv-pill-cyan border hover:opacity-90 font-bold text-[11px] sm:text-xs transition cursor-pointer shadow"
            >
              <ToggleRight className="w-4 h-4" />
              <span>{isHindi ? 'मॉड्यूल ऑन/ऑफ (F12)' : 'Modules On/Off (F12)'}</span>
            </button>
          )}
          {(saved || prefSavedMsg) && (
            <span className="hv-pill-emerald border text-[11px] sm:text-xs px-2.5 py-1.5 rounded-xl font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{prefSavedMsg || (isHindi ? 'सेटिंग्स सेव हो गईं!' : 'Settings Saved!')}</span>
            </span>
          )}
        </div>
      </div>

      {/* Sub-Navigation Tabs — Horizontal scrollable on mobile */}
      <div className="shrink-0 flex items-center gap-1.5 sm:gap-2 border-b border-[var(--border-primary)] pb-2 overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'profile'
              ? 'bg-indigo-600 text-white hv-keep-white shadow-md'
              : 'hv-surface border border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>{isHindi ? 'बिज़नेस प्रोफ़ाइल' : 'Business Profile'}</span>
        </button>

        {rbac.canEditCompanySettings && (
          <button
            type="button"
            onClick={() => setActiveTab('invoicing')}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'invoicing'
                ? 'bg-indigo-600 text-white hv-keep-white shadow-md'
                : 'hv-surface border border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Printer className={`w-3.5 h-3.5 ${activeTab === 'invoicing' ? '' : 'text-cyan-500'}`} />
            <span>{isHindi ? 'इनवॉइस व प्रिंट' : 'Invoice & Print'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('preferences')}
          className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'preferences'
              ? 'bg-indigo-600 text-white hv-keep-white shadow-md'
              : 'hv-surface border border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
          }`}
        >
          <Palette className={`w-3.5 h-3.5 ${activeTab === 'preferences' ? '' : 'text-indigo-400'}`} />
          <span>{isHindi ? 'ऐप व डिस्प्ले' : 'App & Display'}</span>
        </button>

        {rbac.canManageUsersAndPin && (
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'security'
                ? 'bg-amber-500 text-slate-950 font-extrabold shadow-md'
                : 'hv-surface border border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <KeyRound className={`w-3.5 h-3.5 ${activeTab === 'security' ? 'text-slate-950' : 'text-amber-500'}`} />
            <span>{isHindi ? 'सुरक्षा व डिवाइस' : 'Security & Device'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('license')}
          className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'license'
              ? 'bg-emerald-600 text-white hv-keep-white shadow-md'
              : 'hv-surface border border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
          }`}
        >
          <ShieldCheck className={`w-3.5 h-3.5 ${activeTab === 'license' ? '' : 'text-emerald-500'}`} />
          <span>{isHindi ? 'लाइसेंस' : 'License'}</span>
          {!trialStatus.isLicensed && (
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
              activeTab === 'license' ? 'bg-white/20 text-white' : 'hv-pill-amber border'
            }`}>
              {trialStatus.isTrialExpired ? (isHindi ? 'समाप्त' : 'Exp') : `${trialStatus.daysRemaining}d`}
            </span>
          )}
        </button>

        {rbac.canImportData && (
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'import'
                ? 'bg-indigo-600 text-white hv-keep-white shadow-md'
                : 'hv-surface border border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <UploadCloud className={`w-3.5 h-3.5 ${activeTab === 'import' ? '' : 'text-emerald-500'}`} />
            <span>{isHindi ? 'डेटा इम्पोर्ट' : 'Import Data'}</span>
          </button>
        )}

        {rbac.canManageUsersAndPin && (
          <button
            type="button"
            onClick={() => setActiveTab('downloads')}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'downloads'
                ? 'bg-indigo-600 text-white hv-keep-white shadow-md'
                : 'hv-surface border border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-surface)]'
            }`}
          >
            <Download className={`w-3.5 h-3.5 ${activeTab === 'downloads' ? '' : 'text-amber-500'}`} />
            <span>{isHindi ? 'डाउनलोड' : 'Downloads'}</span>
          </button>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 sm:pr-1 space-y-4 sm:space-y-6">
      {/* Tab 1: Company & Bank Profile */}
      {(activeTab === 'profile' || (!rbac.canManageUsersAndPin && (activeTab === 'security' || activeTab === 'downloads')) || (!rbac.canImportData && activeTab === 'import') || (!rbac.canEditCompanySettings && activeTab === 'invoicing')) && (
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {!rbac.canEditCompanySettings && (
            <div className="hv-pill-amber border rounded-xl px-4 py-3 text-xs flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                {isHindi
                  ? 'केवल एडमिन या मैनेजर ही कंपनी प्रोफ़ाइल, GST विवरण या बैंक सेटिंग्स बदल सकते हैं (केवल देखने मोड)।'
                  : 'Read-only view: Only Administrator or Manager roles can edit Company Profile, GST, or Bank settings.'}
              </span>
            </div>
          )}

          {/* Multi-Company List, Quick Create, Switch & Delete Manager */}
          {rbac.canManageCompanies && (onCreateNewCompany || onSwitchCompany || onDeleteCompany) && (
            <div className="hv-surface border border-indigo-500/30 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-primary)] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-indigo-500" />
                    <span>
                      {isHindi
                        ? `मल्टी-कंपनी प्रबंधन (${companiesList.length} ${companiesList.length === 1 ? 'कंपनी' : 'कंपनियाँ'})`
                        : `Multi-Company Management (${companiesList.length})`}
                    </span>
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {isHindi
                      ? 'एक से अधिक कंपनियाँ बनाएं, कंपनी स्विच करें, या अतिरिक्त कंपनी को यहाँ से डिलीट करें।'
                      : 'Create additional blank companies, switch active company, or delete unused companies cleanly.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onCreateNewCompany && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!editionEntitlements.allowMultiCompany && companiesList.length >= editionEntitlements.maxCompanies) {
                          if (onOpenLicenseModal) onOpenLicenseModal();
                          return;
                        }
                        setShowQuickCreateCompany(v => !v);
                      }}
                      className="flex items-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs px-3.5 py-2 rounded-xl shadow transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>
                        {!editionEntitlements.allowMultiCompany && companiesList.length >= editionEntitlements.maxCompanies
                          ? (isHindi ? 'मल्टी-कंपनी अपग्रेड (Business Pro)' : 'Upgrade for Multi-Company')
                          : (isHindi ? '+ नई खाली कंपनी बनाएं' : '+ New Blank Company')}
                      </span>
                    </button>
                  )}
                  {onOpenCompanyManagerModal && (
                    <button
                      type="button"
                      onClick={onOpenCompanyManagerModal}
                      className="flex items-center gap-1.5 hv-elevated hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold text-xs px-3 py-2 rounded-xl transition cursor-pointer"
                    >
                      <span>{isHindi ? 'पूर्ण कंपनी मैनेजर' : 'Full Manager'}</span>
                    </button>
                  )}
                </div>
              </div>

              {showQuickCreateCompany && onCreateNewCompany && (
                <div className="hv-elevated border border-amber-500/30 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-amber-500">
                      {isHindi
                        ? 'नई खाली कंपनी जोड़ें (सभी अनिवार्य विवरण भरें *)'
                        : 'Create New Clean Company (All Mandatory Compliance Fields Required *)'}
                    </p>
                    <span
                      className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                        !newCmpGstEnabled || newCmpRegType === 'UNREGISTERED' ? 'hv-pill-amber' : 'hv-pill-emerald'
                      }`}
                    >
                      {!newCmpGstEnabled || newCmpRegType === 'UNREGISTERED'
                        ? 'Unregistered Dealer'
                        : newCmpRegType === 'COMPOSITION'
                        ? 'Registered (Composition)'
                        : newCmpRegType === 'SEZ_EXPORT'
                        ? 'Registered (SEZ / Export)'
                        : 'Registered (GST Regular)'}
                    </span>
                  </div>
                  {quickCreateError && (
                    <div className="hv-pill-rose border rounded-xl px-3 py-2 text-xs font-bold flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{quickCreateError}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <input
                      type="text"
                      value={newCmpName}
                      onChange={(e) => {
                        setNewCmpName(e.target.value);
                        setQuickCreateError(null);
                      }}
                      placeholder={isHindi ? 'कंपनी का कानूनी नाम *' : 'Company Legal Name *'}
                      className="hv-input border rounded-xl px-3 py-2 text-xs font-semibold"
                    />
                    <select
                      required
                      value={newCmpIndustryPreset}
                      onChange={(e) => {
                        const preset = e.target.value as IndustryPreset | '';
                        setNewCmpIndustryPreset(preset);
                        setQuickCreateError(null);
                        const opt = getIndustryProfileOption(preset);
                        if (opt) {
                          setNewCmpBusinessType(opt.defaultBusinessType);
                          setNewCmpBatchGodown(opt.defaultBatchGodown);
                          if (newCmpCountry.toLowerCase() === 'india') {
                            if (!opt.defaultGstEnabled) {
                              setNewCmpGstEnabled(false);
                              setNewCmpRegType('UNREGISTERED');
                              setNewCmpGstin('');
                            } else {
                              setNewCmpGstEnabled(true);
                              setNewCmpRegType((prev) => (prev === 'UNREGISTERED' ? 'REGULAR' : prev));
                            }
                          }
                        }
                      }}
                      className={`hv-input border rounded-xl px-3 py-2 text-xs font-bold ${
                        !newCmpIndustryPreset ? 'border-amber-500/60' : ''
                      }`}
                    >
                      <option value="">{isHindi ? '-- Industry Type चुनें * --' : '-- Select Industry Type * --'}</option>
                      {INDUSTRY_PROFILE_OPTIONS.map((opt, idx) => (
                        <option key={opt.id} value={opt.id}>
                          {idx + 1}. {isHindi ? opt.labelHi : opt.labelEn}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newCmpCountry}
                      onChange={(e) => {
                        const c = e.target.value;
                        setNewCmpCountry(c);
                        setQuickCreateError(null);
                        const preset = COUNTRY_PRESETS.find((p) => p.country === c);
                        if (preset) {
                          setNewCmpCurrency(preset.currency);
                          setNewCmpNumberFormat(preset.numberFormat);
                          setNewCmpGstEnabled(preset.defaultGstEnabled);
                          setNewCmpRegType(preset.defaultGstType);
                          if (!preset.defaultGstEnabled) setNewCmpGstin('');
                        }
                      }}
                      className="hv-input border rounded-xl px-3 py-2 text-xs font-semibold"
                    >
                      {COUNTRY_PRESETS.map((p) => (
                        <option key={p.country} value={p.country}>{p.country}</option>
                      ))}
                    </select>
                    <select
                      value={newCmpCurrency}
                      onChange={(e) => setNewCmpCurrency(e.target.value as Currency)}
                      className="hv-input border rounded-xl px-3 py-2 text-xs text-amber-500 font-bold"
                    >
                      {CURRENCY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>{c.code} ({c.symbol})</option>
                      ))}
                    </select>
                    <select
                      value={newCmpRegType}
                      onChange={(e) => {
                        const reg = e.target.value as CompanyGstRegistrationType;
                        setNewCmpRegType(reg);
                        const enabled = reg !== 'UNREGISTERED';
                        setNewCmpGstEnabled(enabled);
                        if (!enabled) setNewCmpGstin('');
                        setQuickCreateError(null);
                      }}
                      className="hv-input border rounded-xl px-3 py-2 text-xs font-semibold"
                    >
                      <option value="REGULAR">Registered - GST Regular</option>
                      <option value="COMPOSITION">Registered - Composition</option>
                      <option value="SEZ_EXPORT">Registered - SEZ / Export</option>
                      <option value="UNREGISTERED">Unregistered Dealer (Non-GST)</option>
                    </select>
                    <input
                      type="text"
                      value={!newCmpGstEnabled || newCmpRegType === 'UNREGISTERED' ? '' : newCmpGstin}
                      disabled={!newCmpGstEnabled || newCmpRegType === 'UNREGISTERED'}
                      maxLength={newCmpCountry.toLowerCase() === 'india' ? 15 : 30}
                      onChange={(e) => {
                        const clean = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '');
                        setNewCmpGstin(clean);
                        setQuickCreateError(null);
                        if (newCmpCountry.toLowerCase() === 'india' && clean.length >= 2) {
                          const code = clean.slice(0, 2);
                          if (INDIAN_STATE_CODES[code]) {
                            setNewCmpStateCode(code);
                          }
                        }
                      }}
                      placeholder={
                        !newCmpGstEnabled || newCmpRegType === 'UNREGISTERED'
                          ? 'Unregistered Dealer (No GSTIN)'
                          : newCmpCountry.toLowerCase() === 'india'
                          ? '15-Char GSTIN *'
                          : 'Tax Registration ID *'
                      }
                      className="hv-input border rounded-xl px-3 py-2 text-xs font-mono text-indigo-500 uppercase disabled:opacity-50"
                    />
                    {newCmpCountry.toLowerCase() === 'india' ? (
                      <select
                        value={newCmpStateCode}
                        onChange={(e) => {
                          setNewCmpStateCode(e.target.value);
                          setQuickCreateError(null);
                        }}
                        className="hv-input border rounded-xl px-3 py-2 text-xs font-semibold"
                      >
                        <option value="">{isHindi ? '-- राज्य एवं कोड चुनें * --' : '-- State & Code * --'}</option>
                        {Object.entries(INDIAN_STATE_CODES).map(([code, stName]) => (
                          <option key={code} value={code}>
                            {code} - {stName}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={newCmpStateText}
                        onChange={(e) => {
                          setNewCmpStateText(e.target.value);
                          setQuickCreateError(null);
                        }}
                        placeholder="State / Emirate / Region *"
                        className="hv-input border rounded-xl px-3 py-2 text-xs"
                      />
                    )}
                    <select
                      value={newCmpNumberFormat}
                      onChange={(e) => setNewCmpNumberFormat(e.target.value as NumberFormatMode)}
                      className="hv-input border rounded-xl px-3 py-2 text-xs"
                    >
                      <option value="INDIAN">Lakhs / Crores (en-IN)</option>
                      <option value="INTERNATIONAL">Millions (en-US)</option>
                    </select>
                    <input
                      type="date"
                      value={newCmpFyStart}
                      onChange={(e) => setNewCmpFyStart(e.target.value)}
                      className="hv-input border rounded-xl px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="tel"
                      value={newCmpPhone}
                      onChange={(e) => {
                        setNewCmpPhone(e.target.value);
                        setQuickCreateError(null);
                      }}
                      placeholder={isHindi ? 'मोबाइल नं. (Phone) *' : 'Phone / Mobile Number *'}
                      className="hv-input border rounded-xl px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="tel"
                      value={newCmpAltPhone}
                      onChange={(e) => setNewCmpAltPhone(e.target.value)}
                      placeholder={isHindi ? 'वैकल्पिक फोन' : 'Alternate Phone'}
                      className="hv-input border rounded-xl px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="tel"
                      value={newCmpWhatsapp}
                      onChange={(e) => setNewCmpWhatsapp(e.target.value)}
                      placeholder={isHindi ? 'WhatsApp नंबर' : 'WhatsApp Number'}
                      className="hv-input border rounded-xl px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="email"
                      value={newCmpEmail}
                      onChange={(e) => setNewCmpEmail(e.target.value)}
                      placeholder={isHindi ? 'ईमेल आईडी' : 'Email ID'}
                      className="hv-input border rounded-xl px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={newCmpWebsite}
                      onChange={(e) => setNewCmpWebsite(e.target.value)}
                      placeholder={isHindi ? 'वेबसाइट' : 'Website (e.g. hisabveda.com)'}
                      className="hv-input border rounded-xl px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={newCmpAddress}
                      onChange={(e) => {
                        setNewCmpAddress(e.target.value);
                        setQuickCreateError(null);
                      }}
                      placeholder={isHindi ? 'पूरा पता (Complete Address) *' : 'Complete Registered Address *'}
                      className="hv-input border rounded-xl px-3 py-2 text-xs sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={newCmpCity}
                      onChange={(e) => setNewCmpCity(e.target.value)}
                      placeholder={isHindi ? 'शहर (City)' : 'City'}
                      className="hv-input border rounded-xl px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={newCmpPincode}
                      onChange={(e) => setNewCmpPincode(e.target.value)}
                      placeholder={isHindi ? 'पिन कोड (Pincode)' : 'Pincode'}
                      className="hv-input border rounded-xl px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickCreateCompany(false);
                        setQuickCreateError(null);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--hover-surface)] text-xs font-semibold cursor-pointer"
                    >
                      {isHindi ? 'रद्द करें' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCreateError(null);
                        if (!newCmpIndustryPreset) {
                          setQuickCreateError(
                            isHindi
                              ? 'मॉड्यूल और डिफ़ॉल्ट सेटिंग्स ऑटो-सेट करने के लिए कृपया Industry Type * चुनें।'
                              : 'Please select an Industry Type * to auto-configure modules, units, and F12 settings.'
                          );
                          return;
                        }
                        const isInd = newCmpCountry.toLowerCase() === 'india';
                        const stName = isInd
                          ? newCmpStateCode
                            ? INDIAN_STATE_CODES[newCmpStateCode] || ''
                            : ''
                          : newCmpStateText.trim();
                        const candidate: CompanyDetails = {
                          id: 'cmp_' + Date.now(),
                          name: newCmpName.trim(),
                          tagline: '',
                          country: newCmpCountry,
                          currency: newCmpCurrency,
                          numberFormat: newCmpNumberFormat,
                          businessType: newCmpBusinessType,
                          industryPreset: newCmpIndustryPreset,
                          industryType: newCmpIndustryPreset,
                          gstEnabled: newCmpGstEnabled,
                          gstRegistrationType: newCmpGstEnabled ? newCmpRegType : 'UNREGISTERED',
                          compositionTaxRate: 1,
                          cessEnabled: false,
                          ewayBillEnabled: isInd && newCmpGstEnabled,
                          tdsTcsEnabled: isInd,
                          batchGodownEnabled: newCmpBatchGodown,
                          gstin: newCmpGstEnabled ? newCmpGstin.trim().toUpperCase() : '',
                          pan:
                            newCmpGstEnabled && newCmpGstin.trim().length >= 12
                              ? newCmpGstin.trim().toUpperCase().slice(2, 12)
                              : '',
                          email: newCmpEmail.trim(),
                          phone: newCmpPhone.trim(),
                          alternatePhone: newCmpAltPhone.trim(),
                          whatsappNumber: newCmpWhatsapp.trim() || newCmpAltPhone.trim(),
                          website: newCmpWebsite.trim(),
                          address: newCmpAddress.trim(),
                          city: newCmpCity.trim(),
                          pincode: newCmpPincode.trim(),
                          state: stName,
                          stateCode: isInd ? newCmpStateCode : '',
                          bankName: '',
                          accountNumber: '',
                          ifscCode: '',
                          branch: '',
                          upiId: '',
                          terms: '',
                          financialYearStart: newCmpFyStart || '2026-04-01',
                          booksBeginningFrom: newCmpFyStart || '2026-04-01',
                          isConfigured: true,
                        };
                        const validation = validateMandatoryCompanyProfile(candidate, isHindi);
                        if (!validation.isValid) {
                          setQuickCreateError(validation.error || 'Please complete all mandatory company fields.');
                          return;
                        }
                        onCreateNewCompany({
                          ...candidate,
                          gstin: validation.cleanGstin,
                          state: validation.normalizedStateName,
                          stateCode: validation.normalizedStateCode,
                        });
                        setNewCmpName('');
                        setNewCmpIndustryPreset('');
                        setNewCmpBusinessType('GENERAL');
                        setNewCmpBatchGodown(false);
                        setNewCmpGstin('');
                        setNewCmpStateCode('23');
                        setNewCmpStateText('');
                        setNewCmpPhone('');
                        setNewCmpAltPhone('');
                        setNewCmpWhatsapp('');
                        setNewCmpEmail('');
                        setNewCmpWebsite('');
                        setNewCmpAddress('');
                        setNewCmpCity('');
                        setNewCmpPincode('');
                        setQuickCreateError(null);
                        setShowQuickCreateCompany(false);
                      }}
                      className="px-4 py-1.5 rounded-lg text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white cursor-pointer"
                    >
                      {isHindi ? 'कंपनी बनाएं व सक्रिय करें' : 'Create & Activate'}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {companiesList.map((cmp) => {
                  const cmpKey = cmp.id || cmp.name;
                  const isActive =
                    (cmp.id && data.company.id && cmp.id === data.company.id) ||
                    (!cmp.id && cmp.name === data.company.name);
                  const isConfirmingDel = confirmDeleteCompanyId === cmpKey;

                  return (
                    <div
                      key={cmpKey}
                      className={`p-3.5 rounded-xl border space-y-2 ${
                        isActive
                          ? 'hv-pill-indigo'
                          : 'hv-elevated border-[var(--border-primary)]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[var(--text-primary)] text-xs">
                              {getSafeCompanyDisplayName(cmp, isHindi ? 'नाम रहित कंपनी' : 'Unnamed Company')}
                            </span>
                            {isActive && (
                              <span className="px-2 py-0.5 rounded-full hv-pill-emerald border text-[10px] font-bold">
                                {isHindi ? 'सक्रिय (Active)' : 'Active'}
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                                cmp.gstEnabled === false || cmp.gstRegistrationType === 'UNREGISTERED'
                                  ? 'hv-pill-amber'
                                  : 'hv-pill-indigo'
                              }`}
                            >
                              {getCompanyRegistrationLabel(cmp, isHindi)}
                            </span>
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] font-mono flex flex-wrap gap-3 mt-0.5">
                            <span>
                              GSTIN:{' '}
                              {cmp.gstEnabled === false || cmp.gstRegistrationType === 'UNREGISTERED'
                                ? 'Unregistered Dealer'
                                : cmp.gstin || 'Pending'}
                            </span>
                            <span>
                              State: {cmp.state || 'N/A'}
                              {cmp.stateCode ? ` (${cmp.stateCode})` : ''}
                            </span>
                            <span>FY: {cmp.financialYearStart || '2026-04-01'}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!isActive && onSwitchCompany && (
                            <button
                              type="button"
                              onClick={() => onSwitchCompany(cmp)}
                              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-[11px] px-3 py-1.5 rounded-lg cursor-pointer transition"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              <span>{isHindi ? 'स्विच करें' : 'Switch'}</span>
                            </button>
                          )}

                          {(onDeleteCompany || onResetSoleCompany) && !isConfirmingDel && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCompanyId(cmpKey)}
                              className="flex items-center gap-1.5 hv-pill-rose border hover:opacity-90 font-bold text-[11px] px-3 py-1.5 rounded-lg cursor-pointer transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>
                                {companiesList.length > 1
                                  ? (isHindi ? 'कंपनी डिलीट करें' : 'Delete Company')
                                  : (isHindi ? 'कंपनी डिलीट / साफ़ करें' : 'Delete / Clear Company')}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {isConfirmingDel && (onDeleteCompany || onResetSoleCompany) && (
                        <div className="hv-pill-rose border rounded-lg p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                          <span>
                            {companiesList.length > 1
                              ? isHindi
                                ? `क्या आप "${cmp.name}" और इसका पूरा डेटा हटाना चाहते हैं?`
                                : `Permanently delete "${cmp.name}" and its entire accounting store?`
                              : isHindi
                              ? `यह एकमात्र कंपनी "${cmp.name}" है। डिलीट करने पर इसके सभी बिल/वाउचर/पार्टी हट जाएँगे और साफ़ नई कंपनी तैयार होगी।`
                              : `This is your only company "${cmp.name}". Deleting it clears all transactions/masters and resets to a fresh empty company.`}
                          </span>
                          <div className="flex items-center gap-2 justify-end shrink-0">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCompanyId(null)}
                              className="px-2.5 py-1 rounded hv-surface border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--hover-surface)] cursor-pointer"
                            >
                              {isHindi ? 'रद्द करें' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteCompanyId(null);
                                if (companiesList.length > 1 && onDeleteCompany) {
                                  onDeleteCompany(cmpKey);
                                } else if (onResetSoleCompany) {
                                  onResetSoleCompany();
                                }
                              }}
                              className="px-3 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white hv-keep-white font-extrabold cursor-pointer"
                            >
                              {isHindi ? 'हाँ, डिलीट करें' : 'Confirm Delete'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Financial Year & Books Starting Date Settings */}
          <div className="hv-surface border border-amber-500/35 rounded-2xl p-5 shadow-xl space-y-3">
            <h3 className="text-sm font-bold text-amber-500 flex items-center gap-2 border-b border-[var(--border-primary)] pb-2">
              <Calendar className="w-4 h-4 text-amber-500" />
              <span>{isHindi ? 'वित्तीय वर्ष एवं खाता प्रारंभ तिथि (Financial Year & Books Start)' : 'Financial Year & Books Beginning From Date'}</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'वित्तीय वर्ष प्रारंभ तिथि (FY Start) *' : 'Financial Year Start Date *'}
                </label>
                <input
                  type="date"
                  value={form.financialYearStart || '2026-04-01'}
                  onChange={(e) => handleChange('financialYearStart', e.target.value)}
                  className="w-full hv-input border rounded-xl p-2.5 font-mono font-bold"
                  required
                />
                <p className="text-[10px] text-[var(--text-muted)] mt-1">e.g. 2026-04-01 (1st April 2026)</p>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'खाते प्रारंभ तिथि (Books Beginning From) *' : 'Books Beginning From Date *'}
                </label>
                <input
                  type="date"
                  value={form.booksBeginningFrom || '2026-04-01'}
                  onChange={(e) => handleChange('booksBeginningFrom', e.target.value)}
                  className="w-full hv-input border rounded-xl p-2.5 font-mono font-bold"
                  required
                />
                <p className="text-[10px] text-[var(--text-muted)] mt-1">e.g. 2026-04-01 (Date transactions commence)</p>
              </div>
            </div>
          </div>

          {/* Country, Currency, Tax Registration & Statutory Feature Switches */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-500" />
                <span>
                  {isHindi
                    ? 'देश, मुद्रा, GST प्रकार एवं वैधानिक विकल्प (Country, Currency & Statutory Switches)'
                    : 'Country, Currency, Tax Registration & Statutory Switches'}
                </span>
              </h3>
              <span className="text-xs font-mono text-emerald-500 font-bold tabular-nums">
                {formatCurrency(1234567.5, form.currency || 'INR', form.numberFormat || 'INDIAN')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'देश (Country)' : 'Country'}
                </label>
                <select
                  value={form.country || 'India'}
                  onChange={(e) => {
                    const nextCountry = e.target.value;
                    const preset = COUNTRY_PRESETS.find((p) => p.country === nextCountry);
                    setForm((prev) => ({
                      ...prev,
                      country: nextCountry,
                      ...(preset
                        ? {
                            currency: preset.currency,
                            numberFormat: preset.numberFormat,
                          }
                        : {}),
                    }));
                  }}
                  className="w-full hv-input border rounded-xl p-2.5 font-semibold outline-none"
                >
                  {COUNTRY_PRESETS.map((p) => (
                    <option key={p.country} value={p.country}>{p.country}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'मुद्रा (Currency)' : 'Currency'}
                </label>
                <select
                  value={form.currency || 'INR'}
                  onChange={(e) => handleChange('currency', e.target.value as Currency)}
                  className="w-full hv-input border rounded-xl p-2.5 text-amber-500 font-bold outline-none"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'नंबर फॉर्मेट (Number Format)' : 'Number Formatting'}
                </label>
                <select
                  value={form.numberFormat || 'INDIAN'}
                  onChange={(e) => handleChange('numberFormat', e.target.value as NumberFormatMode)}
                  className="w-full hv-input border rounded-xl p-2.5 font-semibold outline-none"
                >
                  <option value="INDIAN">Indian Lakhs / Crores (12,34,567.50)</option>
                  <option value="INTERNATIONAL">International Millions (1,234,567.50)</option>
                </select>
              </div>
            </div>

            <div className="pt-1">
              <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                {isHindi ? 'व्यवसाय का प्रकार (Business Mode — Hotel / Restaurant POS & KOT)' : 'Business Type (Enable Hotel / Restaurant POS & KOT Mode)'}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({
                      ...prev,
                      businessType: 'GENERAL',
                      industryPreset:
                        prev.industryPreset === 'RESTAURANT_CAFE' ||
                        prev.industryPreset === 'HOTEL_RESORT' ||
                        prev.industryPreset === 'MANUFACTURING_PRODUCTION'
                          ? 'GENERAL_RETAIL'
                          : prev.industryPreset || 'GENERAL_RETAIL',
                      industryType:
                        prev.industryPreset === 'RESTAURANT_CAFE' ||
                        prev.industryPreset === 'HOTEL_RESORT' ||
                        prev.industryPreset === 'MANUFACTURING_PRODUCTION'
                          ? 'GENERAL_RETAIL'
                          : prev.industryType || prev.industryPreset || 'GENERAL_RETAIL',
                    }));
                    updateConfigSetting(
                      {
                        enableRestaurantKotPos: false,
                        enableHotelRoomBooking: false,
                        enableManufacturing: false,
                        enableHousingSociety: false,
                        societyModuleManualOverride: false,
                        industryPreset:
                          localAppConfig.industryPreset === 'RESTAURANT_CAFE' ||
                          localAppConfig.industryPreset === 'HOTEL_RESORT' ||
                          localAppConfig.industryPreset === 'MANUFACTURING_PRODUCTION' ||
                          localAppConfig.industryPreset === 'HOUSING_SOCIETY'
                            ? 'GENERAL_RETAIL'
                            : localAppConfig.industryPreset,
                      },
                      isHindi ? 'जनरल ट्रेडिंग मोड सक्रिय हो गया' : 'General Trading mode active!'
                    );
                  }}
                  className={`py-2.5 px-3.5 rounded-xl border text-left text-xs font-bold transition cursor-pointer ${
                    (form.businessType || 'GENERAL') === 'GENERAL' && localAppConfig.industryPreset !== 'MANUFACTURING_PRODUCTION'
                      ? 'hv-pill-indigo border-indigo-500'
                      : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)]'
                  }`}
                >
                  {isHindi ? 'जनरल ट्रेडिंग / रिटेल / सेवाएँ' : 'General Trading / Wholesale'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({
                      ...prev,
                      businessType: 'RESTAURANT',
                      industryPreset: 'RESTAURANT_CAFE',
                      industryType: 'RESTAURANT_CAFE',
                    }));
                    updateConfigSetting(
                      {
                        enableRestaurantKotPos: true,
                        enableManufacturing: false,
                        enableHousingSociety: false,
                        societyModuleManualOverride: false,
                        industryPreset: 'RESTAURANT_CAFE',
                      },
                      isHindi ? 'रेस्टोरेंट व होटल POS सक्षम हो गया' : 'Restaurant & Hotel POS enabled!'
                    );
                  }}
                  className={`py-2.5 px-3.5 rounded-xl border text-left text-xs font-bold transition cursor-pointer ${
                    form.businessType === 'RESTAURANT'
                      ? 'hv-pill-emerald border-emerald-500'
                      : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)]'
                  }`}
                >
                  {isHindi ? 'होटल एवं रेस्टोरेंट मोड (KOT)' : 'Hotel & Restaurant Mode (KOT)'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({
                      ...prev,
                      businessType: 'GENERAL',
                      industryPreset: 'MANUFACTURING_PRODUCTION',
                      industryType: 'MANUFACTURING_PRODUCTION',
                    }));
                    updateConfigSetting(
                      {
                        enableManufacturing: true,
                        enableRestaurantKotPos: false,
                        enableHotelRoomBooking: false,
                        enableHousingSociety: false,
                        societyModuleManualOverride: false,
                        maintainBatches: true,
                        enableMultiGodown: true,
                        industryPreset: 'MANUFACTURING_PRODUCTION',
                      },
                      isHindi ? 'मैन्युफैक्चरिंग एवं BOM मोड सक्षम हो गया' : 'Manufacturing & BOM Mode enabled!'
                    );
                  }}
                  className={`py-2.5 px-3.5 rounded-xl border text-left text-xs font-bold transition cursor-pointer flex items-center justify-between ${
                    localAppConfig.industryPreset === 'MANUFACTURING_PRODUCTION' || localAppConfig.enableManufacturing
                      ? 'hv-pill-amber border-amber-500'
                      : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span>{isHindi ? 'मैन्युफैक्चरिंग & BOM' : 'Manufacturing & BOM'}</span>
                  <Factory className="w-4 h-4 shrink-0 text-amber-500 ml-1" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'पंजीकरण प्रकार (Registration Type) *' : 'Registration Type *'}
                </label>
                <div className="grid grid-cols-2 gap-1 hv-elevated p-1 rounded-xl border border-[var(--border-primary)]">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileError(null);
                      setForm((prev) => ({
                        ...prev,
                        gstEnabled: true,
                        gstRegistrationType: 'REGULAR',
                      }));
                    }}
                    className={`py-2 rounded-lg font-bold transition cursor-pointer ${
                      form.gstEnabled !== false ? 'bg-emerald-600 text-white hv-keep-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isHindi ? 'रजिस्टर्ड (GST)' : 'Registered (GST)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileError(null);
                      setForm((prev) => ({
                        ...prev,
                        gstEnabled: false,
                        gstRegistrationType: 'UNREGISTERED',
                        gstin: '',
                        cessEnabled: false,
                        ewayBillEnabled: false,
                      }));
                    }}
                    className={`py-2 rounded-lg font-bold transition cursor-pointer ${
                      form.gstEnabled === false ? 'bg-amber-500 text-slate-950' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isHindi ? 'अपंजीकृत (Unregistered)' : 'Unregistered Dealer'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'जीएसटी श्रेणी (GST Category) *' : 'GST Category *'}
                </label>
                <select
                  value={
                    form.gstEnabled === false
                      ? 'UNREGISTERED'
                      : (!form.gstRegistrationType || form.gstRegistrationType === 'UNREGISTERED'
                          ? 'REGULAR'
                          : form.gstRegistrationType)
                  }
                  onChange={(e) => {
                    const reg = e.target.value as CompanyGstRegistrationType;
                    setProfileError(null);
                    setForm((prev) => ({
                      ...prev,
                      gstRegistrationType: reg,
                      gstEnabled: reg !== 'UNREGISTERED',
                      ...(reg === 'UNREGISTERED' ? { gstin: '' } : {}),
                      ...(reg === 'UNREGISTERED' || reg === 'COMPOSITION' ? { cessEnabled: false } : {}),
                      ...(reg === 'UNREGISTERED' ? { ewayBillEnabled: false } : {}),
                    }));
                  }}
                  className="w-full hv-input border rounded-xl p-2.5 font-semibold outline-none"
                >
                  <option value="REGULAR">Registered - Regular (Tax Invoice)</option>
                  <option value="COMPOSITION">Registered - Composition Dealer (Bill of Supply)</option>
                  <option value="SEZ_EXPORT">Registered - SEZ / Export</option>
                  {form.gstEnabled === false && (
                    <option value="UNREGISTERED">Unregistered Dealer (Non-GST)</option>
                  )}
                </select>
              </div>

              {form.gstEnabled !== false && form.gstRegistrationType === 'COMPOSITION' && (
                <div>
                  <label className="block text-amber-500 font-semibold mb-1">
                    {isHindi ? 'कंपोज़िशन टैक्स दर (%)' : 'Composition Turnover Tax Rate (%)'}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={form.compositionTaxRate ?? 1}
                    onChange={(e) => handleChange('compositionTaxRate', parseFloat(e.target.value) || 0)}
                    className="w-full hv-input border border-amber-500/40 rounded-xl p-2.5 text-amber-500 font-mono font-bold outline-none"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              {[
                {
                  key: 'cessEnabled' as const,
                  checked: Boolean(form.cessEnabled),
                  disabled: form.gstEnabled === false || form.gstRegistrationType === 'COMPOSITION',
                  title: isHindi ? 'सेस्स सक्षम करें (Enable Cess)' : 'Enable Cess',
                  desc: isHindi ? 'इनवॉइस, खरीद और आइटम में Cess कॉलम दिखाएं' : 'Show Cess columns on Invoices, Purchases & Items',
                },
                {
                  key: 'ewayBillEnabled' as const,
                  checked: Boolean(form.ewayBillEnabled),
                  disabled: form.gstEnabled === false,
                  title: isHindi ? 'ई-वे बिल (Enable E-Way Bill)' : 'Enable E-Way Bill',
                  desc: isHindi ? 'ई-वे बिल फ़ील्ड व चेतावनी दिखाएं' : 'Show E-Way Bill actions & transport details',
                },
                {
                  key: 'tdsTcsEnabled' as const,
                  checked: Boolean(form.tdsTcsEnabled),
                  disabled: false,
                  title: isHindi ? 'TDS / TCS सक्षम करें' : 'Enable TDS / TCS',
                  desc: isHindi ? 'TDS / TCS कटौती व कर रिपोर्ट दिखाएं' : 'Enable TDS / TCS deductions & compliance',
                },
                {
                  key: 'batchGodownEnabled' as const,
                  checked: Boolean(form.batchGodownEnabled),
                  disabled: false,
                  title: isHindi ? 'बैच / एक्सपायरी व गोदाम' : 'Batch/Expiry & Multi-Godown',
                  desc: isHindi ? 'इनवॉइस व स्टॉक में बैच व गोदाम चुनें' : 'Show Batch/Expiry & Multi-Godown inventory fields',
                },
              ].map((sw) => (
                <label
                  key={sw.key}
                  className={`flex items-start justify-between gap-2.5 p-3 rounded-xl border transition ${
                    sw.disabled
                      ? 'hv-elevated border-[var(--border-primary)] opacity-50 cursor-not-allowed'
                      : sw.checked
                      ? 'hv-pill-indigo cursor-pointer'
                      : 'hv-elevated border-[var(--border-primary)] hover:border-[var(--border-subtle)] cursor-pointer'
                  }`}
                >
                  <div>
                    <div className="font-bold text-[var(--text-primary)] text-xs">{sw.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">{sw.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={sw.checked}
                    disabled={sw.disabled}
                    onChange={(e) => handleChange(sw.key, e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-indigo-500 rounded shrink-0 cursor-pointer"
                  />
                </label>
              ))}
            </div>

            {/* Allow Negative Stock Billing (Tally Mode) Toggle */}
            <div className="pt-2 border-t border-[var(--border-primary)] flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[var(--text-primary)] text-xs">
                  {isHindi ? 'नेगेटिव स्टॉक बिलिंग अनुमति (Tally Mode)' : 'Allow Negative Stock Billing (Tally Mode)'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {isHindi ? 'शून्य या नेगेटिव स्टॉक होने पर भी बिना रुकावट बिल बनाएं' : 'Create Sales & POS invoices freely even when stock goes negative'}
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allowNegativeStock ?? true}
                  onChange={(e) => {
                    handleChange('allowNegativeStock', e.target.checked);
                    if (e.target.checked) handleChange('negativeStockMode', 'ALLOW');
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            {/* Negative Stock Control Mode */}
            <div className="pt-2 border-t border-[var(--border-primary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[var(--text-primary)] text-xs">
                  {isHindi ? 'नेगेटिव स्टॉक नियंत्रण (Negative Stock Billing Policy)' : 'Negative Stock Billing Policy'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {isHindi
                    ? 'बिलिंग या POS पर कम/शून्य स्टॉक होने पर अनुमति, चेतावनी या सख्त रोक चुनें'
                    : 'Choose whether Sales & POS allow, warn, or strictly block out-of-stock billing'}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1 hv-elevated p-1 rounded-xl border border-[var(--border-primary)] shrink-0">
                {(
                  [
                    { id: 'ALLOW', label: isHindi ? 'अनुमति (Allow)' : 'Allow' },
                    { id: 'WARN', label: isHindi ? 'चेतावनी (Warn)' : 'Warn' },
                    { id: 'BLOCK', label: isHindi ? 'रोकें (Block)' : 'Block' },
                  ] as const
                ).map((opt) => {
                  const currentMode = form.negativeStockMode || 'WARN';
                  const active = currentMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChange('negativeStockMode', opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        active
                          ? opt.id === 'BLOCK'
                            ? 'bg-rose-600 text-white hv-keep-white'
                            : opt.id === 'WARN'
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-emerald-600 text-white hv-keep-white'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Company Info */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-500" />
                <span>{isHindi ? 'कंपनी व्यावसायिक विवरण, लोगो एवं हस्ताक्षर' : 'Company Registration, Logo & Signature'}</span>
              </h3>
              <span
                className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                  form.gstEnabled === false || form.gstRegistrationType === 'UNREGISTERED'
                    ? 'hv-pill-amber'
                    : 'hv-pill-emerald'
                }`}
              >
                {getCompanyRegistrationLabel(form, isHindi)}
              </span>
            </div>

            {profileError && (
              <div className="hv-pill-rose border rounded-xl px-4 py-3 text-xs font-bold flex items-start gap-2 shadow-sm">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{profileError}</span>
              </div>
            )}

            {/* Company Logo & Digital Signature Attach Options */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="hv-elevated border border-[var(--border-primary)] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-2">
                    <Image className="w-4 h-4 text-indigo-500" />
                    <span>{isHindi ? 'कंपनी लोगो (Company Logo)' : 'Company Logo'}</span>
                  </label>
                  {form.logoUrl && rbac.canEditCompanySettings && (
                    <button
                      type="button"
                      onClick={() => handleChange('logoUrl', '')}
                      className="text-xs text-rose-500 hover:text-rose-600 font-bold flex items-center gap-1 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'हटाएं' : 'Remove'}</span>
                    </button>
                  )}
                </div>

                {logoError && (
                  <div className="hv-pill-rose border px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{logoError}</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {form.logoUrl ? (
                    <div className="w-32 h-18 bg-white rounded-xl border border-[var(--border-subtle)] p-2 flex items-center justify-center shrink-0 overflow-hidden shadow-md">
                      <img src={form.logoUrl} alt="Company Logo" className="max-h-full max-w-full object-contain" />
                    </div>
                  ) : (
                    <div className="w-32 h-18 hv-surface rounded-xl border border-dashed border-[var(--border-subtle)] flex flex-col items-center justify-center text-[var(--text-muted)] text-[11px] shrink-0">
                      <Image className="w-5 h-5 mb-1 text-[var(--text-muted)]" />
                      <span>No Logo</span>
                    </div>
                  )}

                  <div className="flex-1 space-y-2 w-full">
                    {rbac.canEditCompanySettings && (
                      <label className="inline-flex cursor-pointer bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold px-3.5 py-2 rounded-xl text-xs items-center gap-1.5 transition shadow-sm">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'लोगो अपलोड करें' : 'Upload Logo (PNG/JPG)'}</span>
                        <input type="file" accept="image/png, image/jpeg, image/webp" onChange={handleLogoUpload} className="hidden" />
                      </label>
                    )}
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi
                        ? 'सभी प्रिंटेड बिल, रसीद और लेजर पर दिखाई देगा।'
                        : 'Renders automatically on Invoices, Receipts, and Statements.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="hv-elevated border border-[var(--border-primary)] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-2">
                    <PenTool className="w-4 h-4 text-amber-500" />
                    <span>{isHindi ? 'डिजिटल हस्ताक्षर (Authorized Signature)' : 'Digital Signature & Signatory'}</span>
                  </label>
                  {form.signatureUrl && rbac.canEditCompanySettings && (
                    <button
                      type="button"
                      onClick={() => handleChange('signatureUrl', '')}
                      className="text-xs text-rose-500 hover:text-rose-600 font-bold flex items-center gap-1 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'हटाएं' : 'Remove'}</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {form.signatureUrl ? (
                    <div className="w-32 h-18 bg-white rounded-xl border border-[var(--border-subtle)] p-2 flex items-center justify-center shrink-0 overflow-hidden shadow-md">
                      <img src={form.signatureUrl} alt="Authorized Signature" className="max-h-full max-w-full object-contain" />
                    </div>
                  ) : (
                    <div className="w-32 h-18 hv-surface rounded-xl border border-dashed border-[var(--border-subtle)] flex flex-col items-center justify-center text-[var(--text-muted)] text-[11px] shrink-0">
                      <PenTool className="w-5 h-5 mb-1 text-[var(--text-muted)]" />
                      <span>No Signature</span>
                    </div>
                  )}

                  <div className="flex-1 space-y-2 w-full">
                    {rbac.canEditCompanySettings && (
                      <label className="inline-flex cursor-pointer hv-surface hover:bg-[var(--hover-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-bold px-3.5 py-2 rounded-xl text-xs items-center gap-1.5 transition">
                        <Upload className="w-3.5 h-3.5 text-amber-500" />
                        <span>{isHindi ? 'हस्ताक्षर अपलोड करें' : 'Upload Signature'}</span>
                        <input type="file" accept="image/png, image/jpeg, image/webp" onChange={handleSignatureUpload} className="hidden" />
                      </label>
                    )}
                    <input
                      type="text"
                      value={form.authorizedSignatory || ''}
                      onChange={(e) => handleChange('authorizedSignatory', e.target.value)}
                      placeholder={isHindi ? 'अधिकृत हस्ताक्षरकर्ता नाम (e.g. Director)' : 'Signatory Name (e.g. Proprietor / Director)'}
                      className="w-full hv-input border rounded-xl px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>

            {isSuperAdmin && (
              <div className="p-4 rounded-xl border border-amber-500/45 bg-amber-500/10 space-y-2">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isDemoCompany)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setForm((prev) => ({
                        ...prev,
                        isDemoCompany: checked,
                        ...(checked && !prev.name?.trim()
                          ? {
                              name: 'HisabVeda Infotech',
                              address: 'A3/401 Fortune Soumya Heritage, 11 Mile Misrod, Huzur, Bhopal, Madhya Pradesh',
                              city: 'Bhopal',
                              pincode: '462047',
                              state: 'Madhya Pradesh',
                              stateCode: '23',
                              gstEnabled: false,
                              gstRegistrationType: 'UNREGISTERED',
                              gstin: '',
                            }
                          : {}),
                      }));
                    }}
                    className="mt-0.5 w-4 h-4 accent-amber-500 rounded cursor-pointer"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-[var(--text-primary)]">
                        {isHindi
                          ? 'डेमो कंपनी के रूप में चिह्नित करें (Seller Demo Mode)'
                          : 'Mark as Demo Company (Seller Demo Mode)'}
                      </span>
                      <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded">
                        [DEMO]
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      {isHindi
                        ? 'यह कंपनी अलग सैंडबॉक्स (hv_demo_sandbox_) में सेव होगी और असली ग्राहक खातों या क्लाउड से पूरी तरह अलग रहेगी।'
                        : 'Keeps this company inside an isolated demo sandbox (hv_demo_sandbox_), completely separate from live production books and cloud sync.'}
                    </p>
                  </div>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'कंपनी का कानूनी नाम (Company Legal Name) *' : 'Company Legal Name *'}
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  className="w-full hv-input border rounded-xl p-2.5 font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Tagline / Business Nature</label>
                <input
                  type="text"
                  value={form.tagline}
                  onChange={(e) => handleChange('tagline', e.target.value)}
                  className="w-full hv-input border rounded-xl p-2.5"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {form.gstEnabled === false || form.gstRegistrationType === 'UNREGISTERED'
                    ? (isHindi ? 'पंजीकरण स्थिति (Unregistered Dealer)' : 'Registration Status (Unregistered Dealer)')
                    : (form.country || 'India').toLowerCase() === 'india'
                    ? (isHindi ? '15-अंक GSTIN नंबर *' : '15-Character GSTIN *')
                    : (isHindi ? 'Tax Registration ID *' : 'Tax Registration ID *')}
                </label>
                {form.gstEnabled === false || form.gstRegistrationType === 'UNREGISTERED' ? (
                  <div className="w-full hv-pill-amber border rounded-xl p-2.5 text-xs font-bold">
                    {isHindi
                      ? 'अपंजीकृत डीलर (Unregistered Dealer — GSTIN लागू नहीं)'
                      : 'Unregistered Dealer — No GSTIN Required'}
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      value={form.gstin}
                      maxLength={(form.country || 'India').toLowerCase() === 'india' ? 15 : 30}
                      onChange={(e) => handleChange('gstin', e.target.value.toUpperCase())}
                      placeholder={(form.country || 'India').toLowerCase() === 'india' ? 'Enter 15-digit GSTIN *' : 'Enter Tax Registration ID *'}
                      className="w-full hv-input border rounded-xl p-2.5 font-mono font-bold text-indigo-500 uppercase"
                      style={{ textTransform: 'uppercase' }}
                      required
                    />
                    {(form.country || 'India').toLowerCase() === 'india' && (
                      <p className="text-[10px] text-[var(--text-muted)] mt-1">
                        {isHindi
                          ? 'GSTIN के पहले 2 अंक चुने गए राज्य कोड से मेल खाने चाहिए।'
                          : 'First 2 digits must match the selected State Code.'}
                      </p>
                    )}
                  </>
                )}
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">PAN / Tax ID Number</label>
                <input
                  type="text"
                  value={form.pan}
                  onChange={(e) => handleChange('pan', e.target.value.toUpperCase())}
                  className="w-full hv-input border rounded-xl p-2.5 font-mono uppercase"
                  style={{ textTransform: 'uppercase' }}
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {(form.country || 'India').toLowerCase() === 'india'
                    ? (isHindi ? 'राज्य एवं राज्य कोड (CGST/SGST बनाम IGST) *' : 'State & State Code (CGST/SGST vs IGST) *')
                    : (isHindi ? 'राज्य / प्रांत / क्षेत्र (State / Region) *' : 'State / Province / Emirate *')}
                </label>
                {(form.country || 'India').toLowerCase() === 'india' ? (
                  <select
                    value={form.stateCode || ''}
                    onChange={(e) => {
                      const code = e.target.value;
                      const stName = code ? INDIAN_STATE_CODES[code] || '' : '';
                      setProfileError(null);
                      setForm((prev) => ({ ...prev, stateCode: code, state: stName }));
                    }}
                    className="w-full hv-input border rounded-xl p-2.5 font-semibold outline-none focus:border-indigo-500"
                    required
                  >
                    <option value="">{isHindi ? '-- राज्य एवं कोड चुनें * --' : '-- Select State & Code * --'}</option>
                    {Object.entries(INDIAN_STATE_CODES).map(([code, name]) => (
                      <option key={code} value={code}>
                        {code} - {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={form.state || ''}
                    onChange={(e) => handleChange('state', e.target.value)}
                    placeholder="e.g. Dubai, London, California"
                    className="w-full hv-input border rounded-xl p-2.5"
                    required
                  />
                )}
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'मोबाइल नंबर * एवं ईमेल' : 'Phone Number * & Email ID'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => handleChange('phone', e.target.value)}
                    placeholder={isHindi ? 'प्राथमिक मोबाइल नं. *' : '+91 9876543210 *'}
                    className="hv-input border rounded-xl p-2.5 font-mono"
                    required
                  />
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    placeholder="billing@company.com"
                    className="hv-input border rounded-xl p-2.5"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'वैकल्पिक फोन / WhatsApp नंबर' : 'Alternate Phone & WhatsApp Number'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="tel"
                    value={form.alternatePhone || ''}
                    onChange={(e) => handleChange('alternatePhone', e.target.value)}
                    placeholder={isHindi ? 'वैकल्पिक फोन नं.' : 'Alternate Phone'}
                    className="hv-input border rounded-xl p-2.5 font-mono"
                  />
                  <input
                    type="tel"
                    value={form.whatsappNumber || ''}
                    onChange={(e) => handleChange('whatsappNumber', e.target.value)}
                    placeholder={isHindi ? 'WhatsApp नंबर' : 'WhatsApp Number'}
                    className="hv-input border rounded-xl p-2.5 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'वेबसाइट (Website URL)' : 'Website'}
                </label>
                <input
                  type="text"
                  value={form.website || ''}
                  onChange={(e) => handleChange('website', e.target.value)}
                  placeholder="https://www.yourcompany.com"
                  className="w-full hv-input border rounded-xl p-2.5"
                />
              </div>

              {(localAppConfig.industryPreset === 'MEDICAL_PHARMACY' ||
                localAppConfig.enableDoctorPatientFields ||
                Boolean(form.drugLicenseNo) ||
                Boolean(form.pharmacistDetails)) && (
                <>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi
                        ? 'ड्रग लाइसेंस नंबर (Drug License No. DL 20B / 21B)'
                        : 'Drug License No. (DL 20B / 21B)'}
                    </label>
                    <input
                      type="text"
                      value={form.drugLicenseNo || ''}
                      onChange={(e) => handleChange('drugLicenseNo', e.target.value.toUpperCase())}
                      placeholder="e.g. DL-20B-12345 / DL-21B-67890"
                      className="w-full hv-input border rounded-xl p-2.5 font-mono uppercase"
                      style={{ textTransform: 'uppercase' }}
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                      {isHindi
                        ? 'फार्मासिस्ट नाम / पंजीकरण नंबर (Pharmacist Reg. No.)'
                        : 'Pharmacist Name / Reg. No.'}
                    </label>
                    <input
                      type="text"
                      value={form.pharmacistDetails || ''}
                      onChange={(e) => handleChange('pharmacistDetails', e.target.value)}
                      placeholder="e.g. R. Sharma (Reg. No. MP-45821)"
                      className="w-full hv-input border rounded-xl p-2.5"
                    />
                  </div>
                </>
              )}

              {(localAppConfig.industryPreset === 'RESTAURANT_CAFE' ||
                Boolean(localAppConfig.enableRestaurantKotPos) ||
                Boolean(localAppConfig.enableHotelRoomBooking) ||
                form.businessType === 'RESTAURANT' ||
                Boolean(form.fssaiNo)) && (
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                    {isHindi
                      ? 'एफएसएसएआई लाइसेंस नंबर (FSSAI License No. - वैकल्पिक)'
                      : 'FSSAI License No. (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={form.fssaiNo || ''}
                    onChange={(e) => handleChange('fssaiNo', e.target.value.toUpperCase())}
                    placeholder="e.g. 11425890000123"
                    maxLength={20}
                    className="w-full hv-input border rounded-xl p-2.5 font-mono uppercase"
                    style={{ textTransform: 'uppercase' }}
                  />
                  <p className="text-[10px] text-[var(--text-muted)] mt-1">
                    {isHindi
                      ? 'थर्मल रसीद और होटल फोलियो इनवॉइस पर स्वतः प्रिंट होता है।'
                      : 'Automatically prints on Restaurant Thermal Receipts & Hotel Folio Invoices.'}
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-6">
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'पूरा कार्यालय / दुकान पता (Complete Address) *' : 'Complete Registered Office / Shop Address *'}
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => handleChange('address', e.target.value)}
                  placeholder="Complete street, building, industrial area..."
                  className="w-full hv-input border rounded-xl p-2.5"
                  required
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'शहर (City)' : 'City'}
                </label>
                <input
                  type="text"
                  value={form.city || ''}
                  onChange={(e) => handleChange('city', e.target.value)}
                  placeholder="e.g. Indore"
                  className="w-full hv-input border rounded-xl p-2.5"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'पिन कोड (PIN Code)' : 'PIN / Postal Code'}
                </label>
                <input
                  type="text"
                  value={form.pincode || ''}
                  onChange={(e) => handleChange('pincode', e.target.value)}
                  placeholder="e.g. 452001"
                  className="w-full hv-input border rounded-xl p-2.5 font-mono"
                />
              </div>
            </div>
          </div>

          {/* Bank & Payment Details */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2 border-b border-[var(--border-primary)] pb-2">
              <Landmark className="w-4 h-4 text-emerald-500" />
              <span>{isHindi ? 'बैंक खाता विवरण (Remittance Bank & UPI Details)' : 'Bank Remittance Details For Invoices'}</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'खाताधारक का नाम (A/c Holder Name)' : 'Account Holder Name'}
                </label>
                <input
                  type="text"
                  value={form.accountHolderName || ''}
                  onChange={(e) => handleChange('accountHolderName', e.target.value)}
                  placeholder={form.name || 'e.g. Company Legal Name'}
                  className="w-full hv-input border rounded-xl p-2.5"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Bank Name</label>
                <input
                  type="text"
                  value={form.bankName}
                  onChange={(e) => handleChange('bankName', e.target.value)}
                  className="w-full hv-input border rounded-xl p-2.5"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">Account Number</label>
                <input
                  type="text"
                  value={form.accountNumber}
                  onChange={(e) => handleChange('accountNumber', e.target.value)}
                  className="w-full hv-input border rounded-xl p-2.5 font-mono"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">IFSC Code</label>
                <input
                  type="text"
                  value={form.ifscCode}
                  onChange={(e) => handleChange('ifscCode', e.target.value)}
                  className="w-full hv-input border rounded-xl p-2.5 font-mono"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'बैंक शाखा (Branch)' : 'Branch Name / City'}
                </label>
                <input
                  type="text"
                  value={form.branch}
                  onChange={(e) => handleChange('branch', e.target.value)}
                  className="w-full hv-input border rounded-xl p-2.5"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'UPI ID (वैकल्पिक — यदि बैंक से लिंक हो)' : 'UPI ID for Quick Payment QR (Optional)'}
                </label>
                <input
                  type="text"
                  value={form.upiId}
                  onChange={(e) => handleChange('upiId', e.target.value)}
                  placeholder="Optional (leave blank if not linked)"
                  className="w-full hv-input border rounded-xl p-2.5 font-mono text-emerald-500"
                />
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  {isHindi
                    ? 'इनवॉइस पर UPI पेमेंट QR तभी दिखेगा जब आप अपनी बैंक से लिंक UPI ID यहाँ दर्ज करेंगे।'
                    : 'Invoice UPI Payment QR is shown only when your own bank-linked UPI ID is entered here.'}
                </p>
              </div>
            </div>
          </div>

          {/* Terms & Declaration */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 shadow-xl space-y-4">
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">Standard Invoice Terms & Conditions</label>
              <textarea
                value={form.terms}
                onChange={(e) => handleChange('terms', e.target.value)}
                rows={4}
                className="w-full hv-input border rounded-xl p-3"
              />
            </div>
            <div>
              <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                {isHindi ? 'GST इनवॉइस घोषणा (Declaration)' : 'GST Invoice Declaration (Printed on A4 Tax Invoice)'}
              </label>
              <textarea
                value={form.declaration || ''}
                onChange={(e) => handleChange('declaration', e.target.value)}
                placeholder="We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct."
                rows={2}
                className="w-full hv-input border rounded-xl p-3 text-xs"
              />
            </div>
          </div>

          {rbac.canEditCompanySettings && (
            <div className="space-y-3 pt-2">
              {profileError && (
                <div className="hv-pill-rose border rounded-xl px-4 py-3 text-xs font-bold flex items-start gap-2 shadow-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{profileError}</span>
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-6 py-3 rounded-xl shadow-lg shadow-indigo-600/30 transition transform active:scale-95 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{isHindi ? 'कंपनी सेटिंग्स सेव करें' : 'Save Company Profile'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Practice & Demo Data Sandbox Section (Super Admin / Software Seller Exclusive) */}
          {isSuperAdmin && rbac.canResetWorkspace && (onLoadSampleDemoData || onResetToCleanWorkspace) && (
            <div className="hv-surface border border-indigo-500/35 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <span>
                      {isHindi
                        ? 'प्रैक्टिस व ट्रेनिंग मोड (Load Sample Demo Data)'
                        : 'Practice & Training Mode (Sample Demo Data)'}
                    </span>
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-2xl">
                    {isHindi
                      ? 'यदि आप पहली बार सॉफ़्टवेयर चला रहे हैं और प्रैक्टिस करना चाहते हैं, तो सैंपल इनवॉइस, वाउचर, पार्टी व स्टॉक आइटम लोड करें। बाद में कभी भी एक क्लिक में वापस साफ़ कार्यक्षेत्र पा सकते हैं।'
                      : 'Want to explore features before entering your real business accounts? Load realistic sample invoices, GST vouchers, parties, and stock items to practice, then reset back to a clean workspace anytime.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {onLoadSampleDemoData && !confirmLoadDemo && (
                    <button
                      type="button"
                      onClick={() => setConfirmLoadDemo(true)}
                      className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs px-4 py-2.5 rounded-xl shadow-lg shadow-amber-500/20 transition cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{isHindi ? 'सैंपल डेमो डेटा लोड करें' : 'Load Sample Demo Data'}</span>
                    </button>
                  )}

                  {onResetToCleanWorkspace && (
                    <button
                      type="button"
                      onClick={onResetToCleanWorkspace}
                      className="flex items-center gap-2 hv-elevated hover:bg-[var(--hover-surface)] hover:border-rose-500/40 text-[var(--text-primary)] hover:text-rose-500 border border-[var(--border-subtle)] font-bold text-xs px-4 py-2.5 rounded-xl transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'साफ़ खाली डेटा पर रीसेट करें' : 'Reset to Clean Workspace'}</span>
                    </button>
                  )}
                </div>
              </div>

              {onLoadSampleDemoData && confirmLoadDemo && (
                <div className="hv-pill-amber border rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {isHindi
                        ? 'क्या आप सैंपल डेमो डेटा लोड करना चाहते हैं? इससे वर्तमान डमी/मौजूदा डेटा की जगह प्रैक्टिस डेटा आ जाएगा।'
                        : 'Load sample demo dataset now? This will replace your current workspace records with sample practice data.'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 justify-end">
                    <button
                      type="button"
                      onClick={() => setConfirmLoadDemo(false)}
                      className="px-3 py-1.5 rounded-lg hv-surface border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--hover-surface)] text-xs font-semibold cursor-pointer"
                    >
                      {isHindi ? 'रद्द करें' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmLoadDemo(false);
                        onLoadSampleDemoData();
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold cursor-pointer"
                    >
                      {isHindi ? 'हाँ, सैंपल डेटा लोड करें' : 'Yes, Load Sample Data'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </form>
      )}

          {/* Tab 1B: Invoice & Print Settings */}
      {activeTab === 'invoicing' && rbac.canEditCompanySettings && (
        <div className="space-y-4 sm:space-y-5">
          {/* Paper Format & Thermal Printer Layout */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl sm:rounded-2xl p-3.5 sm:p-5 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Printer className="w-4 h-4 text-cyan-500" />
                  <span>{isHindi ? 'इनवॉइस पेपर साइज व थर्मल प्रिंटर लेआउट' : 'Invoice Print Layout & Thermal Printer Preset'}</span>
                </h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {isHindi
                    ? 'A4/A5 ऑफिस प्रिंट या 58mm/80mm थर्मल POS रसीद चुनें — सभी बिल तुरंत अपडेट होंगे'
                    : 'Choose standard A4/A5 sheet or 58mm/80mm POS thermal receipt layout'}
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg hv-pill-cyan border">
                {localAppConfig.enableThermalPosPrinter
                  ? `Thermal ${localAppConfig.thermalPaperWidth}`
                  : localAppConfig.defaultPaperSize}
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(
                [
                  {
                    id: 'A4',
                    title: 'A4 Tax Invoice',
                    sub: isHindi ? 'मानक पूरा पेज (GST)' : 'Full Standard Sheet',
                    paper: 'A4' as const,
                    thermal: false,
                    width: '80mm' as const,
                  },
                  {
                    id: 'A5',
                    title: 'A5 Compact',
                    sub: isHindi ? 'हाफ पेज बिल' : 'Compact Half-Sheet',
                    paper: 'A5' as const,
                    thermal: false,
                    width: '80mm' as const,
                  },
                  {
                    id: 'Thermal-3inch',
                    title: 'Thermal 80mm',
                    sub: isHindi ? '3-इंच POS प्रिंटर' : '3-inch Retail POS',
                    paper: 'Thermal-3inch' as const,
                    thermal: true,
                    width: '80mm' as const,
                  },
                  {
                    id: 'Thermal-58mm',
                    title: 'Thermal 58mm',
                    sub: isHindi ? '2-इंच मिनी प्रिंटर' : '2-inch Mini Receipt',
                    paper: 'Thermal-58mm' as const,
                    thermal: true,
                    width: '58mm' as const,
                  },
                ]
              ).map((preset) => {
                const isSelected = localAppConfig.defaultPaperSize === preset.paper;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      updateConfigSetting(
                        {
                          defaultPaperSize: preset.paper,
                          enableThermalPosPrinter: preset.thermal,
                          thermalPaperWidth: preset.width,
                        },
                        isHindi ? `${preset.title} लेआउट लागू हुआ` : `${preset.title} layout selected`
                      )
                    }
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      isSelected
                        ? 'hv-pill-indigo border-indigo-500 shadow-md'
                        : 'hv-elevated border-[var(--border-primary)] hover:border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="font-extrabold text-xs text-[var(--text-primary)]">{preset.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{preset.sub}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'इनवॉइस प्रीफ़िक्स (Prefix)' : 'Custom Invoice Prefix'}
                </label>
                <input
                  type="text"
                  value={localAppConfig.invoicePrefix}
                  onChange={(e) => updateConfigSetting({ invoicePrefix: e.target.value })}
                  placeholder="INV/2026-27/"
                  className="w-full hv-input border rounded-xl px-3 py-2 font-mono font-semibold text-xs"
                />
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'इनवॉइस थीम (Print Style)' : 'Print Design Theme'}
                </label>
                <select
                  value={localAppConfig.invoicePrintTheme}
                  onChange={(e) =>
                    updateConfigSetting({ invoicePrintTheme: e.target.value as 'GST_STANDARD' | 'MODERN' })
                  }
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  <option value="GST_STANDARD">GST Tax Standard (Classic Tally/Vyapar)</option>
                  <option value="MODERN">Modern Clean Corporate (Zoho Style)</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'डिफ़ॉल्ट कॉपी लेबल' : 'Print Copy Label'}
                </label>
                <select
                  value={localAppConfig.printCopyLabel}
                  onChange={(e) =>
                    updateConfigSetting({
                      printCopyLabel: e.target.value as AppConfiguration['printCopyLabel'],
                    })
                  }
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  <option value="ORIGINAL">ORIGINAL FOR RECIPIENT</option>
                  <option value="DUPLICATE">DUPLICATE FOR TRANSPORTER</option>
                  <option value="TRIPLICATE">TRIPLICATE FOR SUPPLIER</option>
                  <option value="OFFICE">OFFICE COPY</option>
                  <option value="NONE">No Label</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              {(
                [
                  {
                    key: 'autoRoundOff' as const,
                    title: isHindi ? 'ऑटो राउंड-ऑफ (₹1)' : 'Auto Round-Off Total',
                    desc: isHindi ? 'बिल की राशि निकटतम ₹1 में राउंड करें' : 'Round grand total to nearest whole unit',
                  },
                  {
                    key: 'showHsnTaxBreakdown' as const,
                    title: isHindi ? 'HSN व GST टैक्स टेबल' : 'Show HSN Tax Summary',
                    desc: isHindi ? 'प्रिंट पर CGST/SGST/IGST अलग दिखाएं' : 'Print HSN-wise CGST/SGST/IGST table',
                  },
                  {
                    key: 'showBankQrCode' as const,
                    title: isHindi ? 'UPI पेमेंट QR कोड' : 'Show UPI Payment QR',
                    desc: isHindi ? 'इनवॉइस पर स्कैन-टू-पे QR प्रिंट करें' : 'Display UPI QR on printed bills',
                  },
                  {
                    key: 'showAuthorizedSignatory' as const,
                    title: isHindi ? 'हस्ताक्षर बॉक्स' : 'Authorized Signatory Box',
                    desc: isHindi ? 'अधिकृत हस्ताक्षर व मुहर स्थान दिखाएं' : 'Show signature & stamp box on print',
                  },
                  {
                    key: 'showCompanyLogoOnPrint' as const,
                    title: isHindi ? 'प्रिंट पर कंपनी लोगो' : 'Show Company Logo',
                    desc: isHindi ? 'इनवॉइस हेडर में लोगो दिखाएं' : 'Include logo in invoice header',
                  },
                  {
                    key: 'autoPrintInvoice' as const,
                    title: isHindi ? 'सेव करते ही प्रिंट (Auto-Print)' : 'Auto-Print on Save',
                    desc: isHindi ? 'बिल सेव होने पर तुरंत प्रिंट डायलॉग खोलें' : 'Launch print dialog after saving POS/Bill',
                  },
                ]
              ).map((item) => {
                const checked = Boolean(localAppConfig[item.key]);
                return (
                  <label
                    key={item.key}
                    className={`flex items-start justify-between gap-2.5 p-3 rounded-xl border transition cursor-pointer ${
                      checked
                        ? 'hv-pill-indigo'
                        : 'hv-elevated border-[var(--border-primary)] hover:border-[var(--border-subtle)]'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs text-[var(--text-primary)]">{item.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => updateConfigSetting({ [item.key]: e.target.checked })}
                      className="mt-0.5 w-4 h-4 accent-indigo-500 rounded shrink-0 cursor-pointer"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* GST Mode Quick Control & Terms/Declaration */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl sm:rounded-2xl p-3.5 sm:p-5 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2.5">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-500" />
                <span>{isHindi ? 'टैक्स (GST) एवं नियम-शर्तें (Terms & Conditions)' : 'GST Mode & Invoice Terms / Declaration'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
              >
                {isHindi ? 'पूर्ण GST प्रोफ़ाइल संपादित करें →' : 'Edit Full GSTIN / Bank Profile →'}
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 hv-elevated border border-[var(--border-primary)] rounded-xl p-3">
              <div>
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  {isHindi ? 'इनवॉइस में GST लागू करें (Enable Tax Billing)' : 'GST Tax Billing Status'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {form.gstEnabled !== false
                    ? `${getCompanyRegistrationLabel(form, isHindi)} · GSTIN: ${form.gstin || 'Pending'}`
                    : isHindi
                    ? 'अपंजीकृत डीलर मोड (बिना GST के बिल ऑफ़ सप्लाई)'
                    : 'Unregistered / Non-GST Billing Mode (Bill of Supply)'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full border ${
                    form.gstEnabled === false ? 'hv-pill-amber' : 'hv-pill-emerald'
                  }`}
                >
                  {form.gstEnabled === false ? 'Non-GST' : 'GST Active'}
                </span>
                <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(localAppConfig.showTermsOnPrint)}
                    onChange={(e) => updateConfigSetting({ showTermsOnPrint: e.target.checked })}
                    className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
                  />
                  <span>{isHindi ? 'नियम प्रिंट करें' : 'Print Terms'}</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'इनवॉइस नियम एवं शर्तें (Terms & Conditions)' : 'Standard Invoice Terms & Conditions'}
                </label>
                <textarea
                  value={form.terms}
                  onChange={(e) => handleChange('terms', e.target.value)}
                  rows={3}
                  className="w-full hv-input border rounded-xl p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'GST इनवॉइस घोषणा (Declaration)' : 'GST Invoice Declaration'}
                </label>
                <textarea
                  value={form.declaration || ''}
                  onChange={(e) => handleChange('declaration', e.target.value)}
                  placeholder="We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct."
                  rows={3}
                  className="w-full hv-input border rounded-xl p-2.5 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  const updated = { ...form, terms: form.terms, declaration: form.declaration };
                  onUpdateCompany(updated);
                  setSaved(true);
                  setTimeout(() => setSaved(false), 2500);
                }}
                className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs px-4 py-2.5 rounded-xl shadow transition cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isHindi ? 'नियम व घोषणा सेव करें' : 'Save Terms & Declaration'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 1C: App & Display Preferences */}
      {activeTab === 'preferences' && (
        <div className="space-y-4 sm:space-y-5">
          {/* Separate Mobile vs Desktop View Density */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl sm:rounded-2xl p-3.5 sm:p-5 shadow-xl space-y-4">
            <div className="border-b border-[var(--border-primary)] pb-2.5">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Monitor className="w-4 h-4 text-indigo-500" />
                <span>{isHindi ? 'मोबाइल बनाम डेस्कटॉप व्यू घनत्व (View Density)' : 'Responsive View Density (Mobile vs Desktop)'}</span>
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {isHindi
                  ? 'मोबाइल (<768px) और डेस्कटॉप/लैपटॉप (>=768px) के लिए अलग-अलग लेआउट सघनता सेट करें'
                  : 'Configure independent UI compactness for phone screens (<768px) and desktop monitors (>=768px)'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-[var(--text-primary)] flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-emerald-500" />
                    <span>{isHindi ? 'मोबाइल व्यू (< 768px)' : 'Mobile Layout Density (< 768px)'}</span>
                  </span>
                  <span className="text-[10px] font-mono hv-pill-emerald border px-2 py-0.5 rounded uppercase font-bold">
                    {localAppConfig.mobileDensity}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['compact', 'comfortable'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateConfigSetting({ mobileDensity: mode })}
                      className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                        localAppConfig.mobileDensity === mode
                          ? 'hv-pill-indigo border-indigo-500 shadow-sm'
                          : 'hv-surface border-[var(--border-primary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="font-bold text-xs capitalize">{mode}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {mode === 'compact'
                          ? (isHindi ? 'छोटी स्क्रीन, क्रिस्प कार्ड' : 'Crisp Zoho/Vyapar style')
                          : (isHindi ? 'अधिक पैडिंग व बड़ा टेक्स्ट' : 'Relaxed touch spacing')}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-[var(--text-primary)] flex items-center gap-1.5">
                    <Monitor className="w-4 h-4 text-indigo-500" />
                    <span>{isHindi ? 'डेस्कटॉप व्यू (>= 768px)' : 'Desktop Table Density (>= 768px)'}</span>
                  </span>
                  <span className="text-[10px] font-mono hv-pill-indigo border px-2 py-0.5 rounded uppercase font-bold">
                    {localAppConfig.desktopDensity}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['compact', 'comfortable'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateConfigSetting({ desktopDensity: mode })}
                      className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                        localAppConfig.desktopDensity === mode
                          ? 'hv-pill-indigo border-indigo-500 shadow-sm'
                          : 'hv-surface border-[var(--border-primary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="font-bold text-xs capitalize">{mode}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {mode === 'compact'
                          ? (isHindi ? 'टैली जैसी सघन तालिका' : 'Data-dense Tally grid')
                          : (isHindi ? 'संतुलित कार्यक्षेत्र' : 'Balanced workspace rows')}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Theme Switcher & Zoom Scale */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl sm:rounded-2xl p-3.5 sm:p-5 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2.5">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Palette className="w-4 h-4 text-amber-500" />
                <span>{isHindi ? 'थीम (Dark / Light) और ज़ूम स्केल' : 'Color Theme (Light / Dark) & Workspace Scale'}</span>
              </h3>
              {onUpdateTheme && (
                <button
                  type="button"
                  onClick={() => onUpdateTheme(theme === 'light' ? 'slate' : 'light')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl hv-elevated border border-[var(--border-subtle)] text-xs font-bold cursor-pointer hover:bg-[var(--hover-surface)]"
                >
                  {theme === 'light' ? <Moon className="w-3.5 h-3.5 text-indigo-500" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
                  <span>{theme === 'light' ? (isHindi ? 'डार्क मोड चालू करें' : 'Switch to Dark') : (isHindi ? 'लाइट मोड चालू करें' : 'Switch to Light')}</span>
                </button>
              )}
            </div>

            {onUpdateTheme && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    { id: 'light' as const, label: 'Daylight White', dot: 'bg-white border border-slate-300' },
                    { id: 'slate' as const, label: 'Classic Slate', dot: 'bg-slate-800' },
                    { id: 'navy' as const, label: 'Executive Navy', dot: 'bg-blue-900' },
                    { id: 'emerald' as const, label: 'Forest Emerald', dot: 'bg-emerald-900' },
                    { id: 'purple' as const, label: 'Royal Indigo', dot: 'bg-purple-900' },
                  ]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onUpdateTheme(t.id)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      theme === t.id
                        ? 'hv-pill-indigo border-indigo-500 shadow'
                        : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${t.dot}`} />
                    <span className="truncate">{t.label}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'दिनांक प्रारूप (Date Format)' : 'Date Display Format'}
                </label>
                <select
                  value={localAppConfig.dateFormat}
                  onChange={(e) =>
                    updateConfigSetting({
                      dateFormat: e.target.value as AppConfiguration['dateFormat'],
                    })
                  }
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs font-mono font-semibold"
                >
                  <option value="DD/MM/YYYY">DD/MM/YYYY (31/03/2027 - India)</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD (2027-03-31 - ISO)</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY (03/31/2027 - US)</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'मुद्रा (Currency)' : 'Currency'}
                </label>
                <select
                  value={form.currency || 'INR'}
                  onChange={(e) => {
                    const nextCur = e.target.value as Currency;
                    handleChange('currency', nextCur);
                    onUpdateCompany({ ...form, currency: nextCur });
                    setPrefSavedMsg(isHindi ? 'मुद्रा अपडेट हो गई!' : 'Currency updated!');
                    setTimeout(() => setPrefSavedMsg(null), 2000);
                  }}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs font-bold text-amber-500"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1">
                  {isHindi ? 'नंबर फॉर्मेट (Number Scale)' : 'Number Format Scale'}
                </label>
                <select
                  value={form.numberFormat || 'INDIAN'}
                  onChange={(e) => {
                    const nextFmt = e.target.value as NumberFormatMode;
                    handleChange('numberFormat', nextFmt);
                    onUpdateCompany({ ...form, numberFormat: nextFmt });
                    setPrefSavedMsg(isHindi ? 'फॉर्मेट अपडेट हो गया!' : 'Number format updated!');
                    setTimeout(() => setPrefSavedMsg(null), 2000);
                  }}
                  className="w-full hv-input border rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  <option value="INDIAN">Lakhs / Crores (12,34,567.50)</option>
                  <option value="INTERNATIONAL">Millions (1,234,567.50)</option>
                </select>
              </div>
            </div>

            {onUpdateZoom && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-primary)]">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  {isHindi ? 'डेस्कटॉप ज़ूम स्केल (UI Scale):' : 'Workspace Display Scale:'}
                </span>
                <div className="flex items-center gap-1.5">
                  {[90, 100, 110, 120].map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => onUpdateZoom(z)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition cursor-pointer ${
                        zoomLevel === z
                          ? 'bg-indigo-600 text-white hv-keep-white border-indigo-500'
                          : 'hv-elevated border-[var(--border-primary)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {z}%
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Accounting XML, Other Software & Excel/CSV Data Import */}
      {activeTab === 'import' && rbac.canImportData && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 hv-surface border border-[var(--border-primary)] p-2 rounded-2xl">
            <button
              type="button"
              onClick={() => setImportSubMode('TALLY_XML')}
              className={`flex-1 min-w-[180px] px-4 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                importSubMode === 'TALLY_XML'
                  ? 'bg-amber-500 text-slate-950 shadow-lg'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? '⚡ Accounting ERP XML इम्पोर्टर' : '⚡ Accounting ERP XML Importer'}
            </button>
            <button
              type="button"
              onClick={() => setImportSubMode('OTHER_SOFTWARE')}
              className={`flex-1 min-w-[200px] px-4 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                importSubMode === 'OTHER_SOFTWARE'
                  ? 'bg-indigo-600 text-white hv-keep-white shadow-lg'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? '🌐 अन्य सॉफ़्टवेयर / Excel (Busy, Vyapar, Marg, Zoho)' : '🌐 Other Software & Excel (Busy, Vyapar, Marg, Zoho)'}
            </button>
            <button
              type="button"
              onClick={() => setImportSubMode('CSV')}
              className={`px-4 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                importSubMode === 'CSV'
                  ? 'bg-emerald-600 text-white hv-keep-white shadow-lg'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isHindi ? '📄 त्वरित CSV इम्पोर्ट' : '📄 Quick CSV Import'}
            </button>
          </div>

          {importSubMode === 'TALLY_XML' && onImportTallyData && (
            <TallyXmlImporter
              data={data}
              isHindi={isHindi}
              onImportTallyData={onImportTallyData}
              lastTallyImportBatch={lastTallyImportBatch}
              onUndoLastTallyImport={onUndoLastTallyImport}
              onRemoveAllTallyData={onRemoveAllTallyData}
              preImportSnapshot={preImportSnapshot}
              onRestorePreImportSnapshot={onRestorePreImportSnapshot}
              onMergeDuplicateLedgers={onMergeDuplicateLedgers}
              activeUserRole={normalizeUserRole(activeUserRole)}
              onRecordAuditLog={onRecordAuditLog}
            />
          )}

          {importSubMode === 'OTHER_SOFTWARE' && onImportExternalData && (
            <UniversalSoftwareImporter
              data={data}
              isHindi={isHindi}
              onImportExternalData={onImportExternalData}
              lastExternalImportBatch={lastExternalImportBatch}
              onUndoLastExternalImport={onUndoLastExternalImport}
              onRemoveAllExternalData={onRemoveAllExternalData}
              preImportSnapshot={preImportSnapshot}
              onRestorePreImportSnapshot={onRestorePreImportSnapshot}
              activeUserRole={normalizeUserRole(activeUserRole)}
              onRecordAuditLog={onRecordAuditLog}
            />
          )}

          {importSubMode === 'CSV' && (
            <BulkImportUtility
              isHindi={isHindi}
              onImportItems={onBulkImportItems}
              onImportParties={onBulkImportParties}
              existingItemCodes={data.items.map(i => i.code)}
              existingPartyCodes={data.parties.map(p => p.code)}
            />
          )}
        </div>
      )}

      {/* Tab 3: Setup Files & Downloads */}
      {activeTab === 'downloads' && rbac.canManageUsersAndPin && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[var(--border-primary)] pb-3 gap-3">
            <div>
              <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-500" />
                <span>{isHindi ? 'सॉफ़्टवेयर सेटअप फ़ाइलें एवं डाउनलोड सेंटर' : 'Software Setup Files & Download Center'}</span>
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isHindi ? 'Hisabveda ERP Software के सभी सेटअप, मास्टर डेटाबेस एवं सोर्स फ़ाइलें डाउनलोड करें' : 'Download all setup configuration bundles, default database schemas, and source code packages'}
              </p>
            </div>
            <span className="text-[10px] font-mono hv-pill-amber border px-2.5 py-1 rounded-full font-bold shrink-0 self-start sm:self-center">
              Hisabveda ERP {APP_VERSION_TAG}
            </span>
          </div>

          {/* ALL IN ONE ZIP DOWNLOAD BANNER */}
          <div className="hv-elevated border-2 border-emerald-500/40 p-5 rounded-2xl shadow-lg space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-2xl hv-pill-emerald border flex items-center justify-center shrink-0">
                  <FolderArchive className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-[var(--text-primary)] flex items-center gap-2 flex-wrap">
                    <span>{isHindi ? 'सभी सेटअप फ़ाइलें 1-फ़ोल्डर ZIP में डाउनलोड करें' : 'Download All Setup Files in One ZIP Folder'}</span>
                    <span className="hv-pill-emerald border text-[10px] px-2 py-0.5 rounded-full font-mono font-bold">
                      .ZIP Archive
                    </span>
                  </h4>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    {isHindi 
                      ? 'एक ही क्लिक में सभी सेटअप स्क्रिप्ट (.bat), CSV टेम्पलेट्स, JSON कॉन्फ़िगरेशन बंडल और गाइड प्राप्त करें।' 
                      : 'Includes README instructions, Build_EXE.bat, Launch_App.bat, Setup Config JSON, Backup JSON, and CSV Templates in a single folder.'}
                  </p>
                </div>
              </div>

              <button
                onClick={handleDownloadAllInOneZip}
                disabled={isZipping}
                className={`flex items-center gap-2 font-extrabold text-xs px-6 py-3.5 rounded-xl shadow-xl transition transform active:scale-95 shrink-0 justify-center cursor-pointer ${
                  zipSuccess 
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white'
                }`}
              >
                {isZipping ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isHindi ? 'ज़िप फ़ोल्डर बन रहा है...' : 'Compressing ZIP Package...'}</span>
                  </>
                ) : zipSuccess ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{isHindi ? 'ZIP डाउनलोड हो गया!' : 'ZIP Download Complete!'}</span>
                  </>
                ) : (
                  <>
                    <FolderArchive className="w-4 h-4" />
                    <span>{isHindi ? '1-क्लिक में ZIP डाउनलोड करें' : 'Download Complete Setup ZIP'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {downloadFeedback && (
            <div
              className={`p-4 rounded-2xl border text-xs space-y-1 animate-fadeIn ${
                downloadFeedback.tone === 'emerald'
                  ? 'hv-pill-emerald'
                  : downloadFeedback.tone === 'sky'
                    ? 'hv-pill-sky'
                    : 'hv-pill-amber'
              }`}
            >
              <p className="font-extrabold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{downloadFeedback.title}</span>
              </p>
              <p className="text-[11px] leading-relaxed">{downloadFeedback.detail}</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 1-Click Windows Desktop App Shortcut with Official Logo */}
            <button
              type="button"
              disabled={isDownloadingTool}
              onClick={async () => {
                setIsDownloadingTool(true);
                try {
                  const res = await downloadWindowsDesktopShortcutZip();
                  setDownloadFeedback({
                    tone: 'sky',
                    title: isHindi
                      ? `✅ ${res.fileName} डाउनलोड हो गया!`
                      : `✅ Downloaded ${res.fileName}`,
                    detail: isHindi
                      ? 'डाउनलोड हुई ZIP को Extract करें और "Install_HisabVeda_Desktop_Shortcut.bat" पर डबल-क्लिक करें। तुरंत आपके Windows Desktop पर ऑफ़िशियल HisabVeda लोगो वाला ऐप आइकन बन जाएगा (Node.js की ज़रूरत नहीं)!'
                      : 'Extract the ZIP and double-click "Install_HisabVeda_Desktop_Shortcut.bat" to place the official HisabVeda logo app icon directly on your Windows Desktop (no Node.js needed).',
                  });
                } finally {
                  setIsDownloadingTool(false);
                }
              }}
              className="flex items-center justify-between bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white hv-keep-white font-bold p-3.5 rounded-xl shadow transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4" />
                <div className="text-left">
                  <p className="text-xs">
                    {isHindi
                      ? 'डेस्कटॉप लोगो शॉर्टकट इंस्टॉलर'
                      : 'Desktop App Shortcut (with Logo)'}
                  </p>
                  <p className="text-[10px] text-white/85 font-normal">HisabVeda_Desktop_App_Shortcut.zip</p>
                </div>
              </div>
              <span className="text-[10px] bg-white/20 text-white px-2 py-1 rounded font-mono font-bold">ICON</span>
            </button>

            {/* Windows EXE Builder Script Package (.ZIP) */}
            <button
              type="button"
              disabled={isDownloadingTool}
              onClick={async () => {
                setIsDownloadingTool(true);
                try {
                  const res = await downloadWindowsExeBuilderZip();
                  setDownloadFeedback({
                    tone: 'emerald',
                    title: isHindi
                      ? `✅ ${res.fileName} डाउनलोड हो गया!`
                      : `✅ Downloaded ${res.fileName}`,
                    detail: isHindi
                      ? 'ऑफलाइन .EXE बनाने के लिए: पहले अपना प्रोजेक्ट सोर्स पैकेज (.ZIP) डाउनलोड करें, फिर इस ZIP की फ़ाइलें उस मुख्य फ़ोल्डर (जहाँ package.json है) में डालकर "Build_Hisabveda_Windows_EXE.bat" चलाएँ। तुरंत डेस्कटॉप आइकन के लिए ऊपर वाला नीला बटन ("Desktop App Shortcut") उपयोग करें!'
                      : 'For an offline .EXE installer: extract the full project source ZIP (with package.json), copy these files into that root folder, and run Build_Hisabveda_Windows_EXE.bat. Want the Desktop icon right now without compiling? Use the blue Desktop App Shortcut button!',
                  });
                } finally {
                  setIsDownloadingTool(false);
                }
              }}
              className="flex items-center justify-between bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white hv-keep-white font-bold p-3.5 rounded-xl shadow transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4" />
                <div className="text-left">
                  <p className="text-xs">{isHindi ? 'Windows EXE बिल्डर पैकेज' : 'Build Windows EXE Installer'}</p>
                  <p className="text-[10px] text-white/85 font-normal">HisabVeda_Windows_EXE_Builder.zip</p>
                </div>
              </div>
              <span className="text-[10px] bg-white/20 text-white px-2 py-1 rounded font-mono font-bold">.EXE</span>
            </button>

            {/* Android APK Builder Script Button */}
            <button
              type="button"
              disabled={isDownloadingTool}
              onClick={async () => {
                setIsDownloadingTool(true);
                try {
                  const res = await downloadAndroidApkBuilderZip();
                  setDownloadFeedback({
                    tone: 'amber',
                    title: isHindi
                      ? `✅ ${res.fileName} डाउनलोड हो गया!`
                      : `✅ Downloaded ${res.fileName}`,
                    detail: isHindi
                      ? 'इस ZIP को पूरे प्रोजेक्ट सोर्स फ़ोल्डर (package.json सहित) में Extract करके Build_Hisabveda_Android_APK.bat चलाएँ।'
                      : 'Extract into your full project root folder (containing package.json) and run Build_Hisabveda_Android_APK.bat.',
                  });
                } finally {
                  setIsDownloadingTool(false);
                }
              }}
              className="flex items-center justify-between bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white hv-keep-white font-bold p-3.5 rounded-xl shadow transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4" />
                <div className="text-left">
                  <p className="text-xs">{isHindi ? 'Android APK बिल्डर टूल' : 'Build Android APK Package'}</p>
                  <p className="text-[10px] text-white/85 font-normal">HisabVeda_Android_APK_Builder.zip</p>
                </div>
              </div>
              <span className="text-[10px] bg-white/20 text-white px-2 py-1 rounded font-mono font-bold">.APK</span>
            </button>

            <button
              onClick={() => {
                const setupBundle = {
                  softwareName: "Hisabveda ERP Software",
                  version: APP_VERSION,
                  releaseDate: new Date().toISOString(),
                  company: data.company,
                  accountsMaster: data.accounts,
                  itemsMaster: data.items,
                  partiesMaster: data.parties,
                  budgetsMaster: data.budgets,
                  initialInvoices: data.invoices,
                  initialVouchers: data.vouchers
                };
                const jsonStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(setupBundle, null, 2));
                const a = document.createElement('a');
                a.setAttribute("href", jsonStr);
                a.setAttribute("download", `Hisabveda_ERP_Setup_Bundle_${new Date().toISOString().split('T')[0]}.json`);
                document.body.appendChild(a);
                a.click();
                a.remove();
              }}
              className="flex items-center justify-between bg-amber-600 hover:bg-amber-500 text-white hv-keep-white font-bold p-3.5 rounded-xl shadow transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4" />
                <div className="text-left">
                  <p className="text-xs">{isHindi ? 'संपूर्ण सेटअप बंडल फ़ाइल' : 'Full Setup Config Bundle'}</p>
                  <p className="text-[10px] text-white/85 font-normal">Hisabveda_ERP_Setup_Bundle.json</p>
                </div>
              </div>
              <span className="text-[10px] bg-white/20 text-white px-2 py-1 rounded font-mono font-bold">.JSON</span>
            </button>

            <button
              onClick={() => exportBackupJSON(data)}
              className="flex items-center justify-between bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold p-3.5 rounded-xl shadow transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4" />
                <div className="text-left">
                  <p className="text-xs">{isHindi ? 'मास्टर डेटाबेस सेटअप' : 'Master Database Backup'}</p>
                  <p className="text-[10px] text-white/85 font-normal">Hisabveda_Database_Backup.json</p>
                </div>
              </div>
              <span className="text-[10px] bg-white/20 text-white px-2 py-1 rounded font-mono font-bold">.JSON</span>
            </button>
          </div>

          <div className="hv-elevated border border-[var(--border-primary)] p-3.5 rounded-xl space-y-1.5 text-xs">
            <p className="font-bold text-[var(--text-primary)] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              <span>{isHindi ? 'सॉफ़्टवेयर बैकअप और डेस्कटॉप बंडल (Setup Archive) कैसे प्राप्त करें:' : 'How to Download Desktop Installer & Backup Archive:'}</span>
            </p>
            <p className="text-[var(--text-secondary)] text-[11px] leading-relaxed">
              {isHindi 
                ? 'आप ऊपर दिए गए बटनों से कभी भी अपना पूरा Master Database Backup (.JSON), Setup Config Bundle और Desktop App Shortcut डाउनलोड कर सकते हैं।' 
                : 'Use the export buttons above anytime to download your Master Database Backup (.JSON), Setup Config Bundle, or Desktop App Shortcut package.'}
            </p>
          </div>
        </div>
      )}

      {/* Tab: Software License & 7-Day Free Trial */}
      {activeTab === 'license' && (
        <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 shadow-xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-primary)] pb-4">
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-xl border ${
                trialStatus.isLicensed
                  ? 'hv-pill-emerald'
                  : trialStatus.isTrialExpired
                    ? 'hv-pill-rose'
                    : 'hv-pill-amber'
              }`}>
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  {isHindi ? 'सॉफ़्टवेयर लाइसेंस और 7-दिवसीय ट्रायल' : 'Software License & Commercial Activation'}
                </h3>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {isHindi
                    ? 'हार्डवेयर-लॉक्ड Ed25519 सर्टिफिकेट (HV-LIC-V3) एवं सिंगल-यूज़ एक्टिवेशन कोड प्रबंधन'
                    : 'Manage your 7-Day Free Trial, Hardware Machine ID, and dual-layer Ed25519 commercial license.'}
                </p>
              </div>
            </div>

            {onOpenLicenseModal && (
              <button
                type="button"
                onClick={onOpenLicenseModal}
                className={`px-4 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-2 transition shadow-lg cursor-pointer ${
                  trialStatus.isLicensed
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {trialStatus.isLicensed
                    ? (isHindi ? 'लाइसेंस विवरण / नवीनीकरण देखें' : 'View / Upgrade Commercial License')
                    : trialStatus.isTrialExpired
                      ? (isHindi ? 'ट्रायल समाप्त — लाइसेंस एक्टिवेट करें' : 'Free Trial Expired — Activate License')
                      : (isHindi
                          ? `फ्री ट्रायल: ${trialStatus.daysRemaining} दिन शेष — लाइसेंस एक्टिवेट करें`
                          : `Free Trial: ${trialStatus.daysRemaining} ${trialStatus.daysRemaining === 1 ? 'Day' : 'Days'} Left — Activate License`)}
                </span>
              </button>
            )}
          </div>

          <div className={`p-4 rounded-xl border space-y-2 ${
            trialStatus.isLicensed
              ? 'hv-pill-emerald'
              : trialStatus.isTrialExpired
                ? 'hv-pill-rose'
                : 'hv-pill-amber'
          }`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-xs flex items-center gap-2">
                <Clock className="w-4 h-4" />
                <span>
                  {trialStatus.isLicensed
                    ? (editionEntitlements.badgeText || `${isHindi ? 'सक्रिय कमर्शियल लाइसेंस' : 'Active Commercial License'} (${data.license?.licenseType || 'PRO'})`)
                    : trialStatus.isTrialExpired
                      ? (isHindi ? '7-दिवसीय नि:शुल्क ट्रायल समाप्त हो गया है' : '7-Day Free Trial Expired — Activation Required')
                      : (isHindi
                          ? `नि:शुल्क ट्रायल सक्रिय: ${trialStatus.daysRemaining} दिन और ${trialStatus.vouchersRemaining}/${trialStatus.maxTrialVouchers} वाउचर शेष`
                          : `Free Trial Active: ${trialStatus.daysRemaining} ${trialStatus.daysRemaining === 1 ? 'Day' : 'Days'} Left · ${trialStatus.vouchersRemaining}/${trialStatus.maxTrialVouchers} Vouchers Left`)}
                </span>
              </span>
              <span className="font-mono text-[11px] hv-elevated px-2.5 py-1 rounded-lg border border-[var(--border-primary)] text-[var(--text-primary)]">
                {trialStatus.isLicensed
                  ? (trialStatus.daysRemaining >= 9000 ? 'Lifetime Perpetual' : `Valid Until ${data.license?.expiryDate || 'Active'}`)
                  : `Day ${Math.min(7, trialStatus.daysElapsed + 1)} of ${trialStatus.maxTrialDays}`}
              </span>
            </div>
            {trialStatus.isLicensed && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
                <span>
                  {isHindi ? 'सक्रिय प्लान सुविधाएँ:' : 'Edition Benefits:'}{' '}
                  <strong>{editionEntitlements.editionSummary}</strong>
                </span>
                {data.license?.registeredOwner && (
                  <span>
                    {isHindi ? 'पंजीकृत स्वामी:' : 'Registered Owner:'} <strong>{data.license.registeredOwner}</strong>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="w-full max-w-full overflow-hidden hv-elevated border border-[var(--border-primary)] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5 min-w-0">
                <Cpu className="w-4 h-4 text-indigo-500 shrink-0" />
                <span className="break-words">{isHindi ? 'आपका हार्डवेयर मशीन आईडी (Machine ID):' : 'Hardware Machine ID:'}</span>
              </span>
              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(machineId);
                    setCopiedMachineId(true);
                    setTimeout(() => setCopiedMachineId(false), 2200);
                  }}
                  className="text-[11px] hv-surface hover:bg-[var(--hover-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-semibold cursor-pointer whitespace-normal text-center"
                >
                  {copiedMachineId ? <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
                  <span>{copiedMachineId ? (isHindi ? 'कॉपी हो गया' : 'Copied Machine ID') : (isHindi ? 'Machine ID कॉपी करें' : 'Copy Machine ID')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.open(whatsappLicenseHref, '_blank', 'noopener,noreferrer')}
                  className="text-[11px] bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-bold cursor-pointer whitespace-normal text-center"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{isHindi ? 'WhatsApp पर Machine ID भेजें' : 'Send Machine ID on WhatsApp'}</span>
                </button>
              </div>
            </div>
            <div className="w-full max-w-full overflow-hidden hv-input border border-[var(--border-subtle)] rounded-lg px-3.5 py-2.5 font-mono text-xs font-extrabold text-[var(--text-primary)] select-all">
              <span className="block break-all whitespace-normal max-w-full overflow-hidden">{machineId}</span>
            </div>
          </div>

          {/* Software Updates & GitHub Releases */}
          <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="p-2 hv-pill-indigo border rounded-xl">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-[var(--text-primary)]">
                    {isHindi ? 'सॉफ्टवेयर ऑटो-अपडेट एवं रिलीज़ केंद्र' : 'HisabVeda Auto-Updates & Release Center'}
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi ? `वर्तमान ऐप संस्करण: ${appVersionLabel}` : `Current App Version: ${appVersionLabel}`}
                  </p>
                </div>
              </div>
              {onOpenSoftwareUpdateModal && (
                <button
                  type="button"
                  onClick={onOpenSoftwareUpdateModal}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white hv-keep-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'अपडेट जांचें / केंद्र खोलें' : 'Check for Updates'}</span>
                  <span className="font-mono text-[10px] bg-white/20 px-1.5 py-0.5 rounded">
                    {appVersionLabel}
                  </span>
                </button>
              )}
            </div>
          </div>

          {onOpenAdminLicenseGenerator && rbac.canManageUsersAndPin && (
            <div className="hv-elevated border border-amber-500/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 hv-pill-amber border rounded-xl">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                    <span>{isHindi ? 'सुपर एडमिन लाइसेंस जनरेटर (HV-LIC-V3)' : 'Super Admin License Generator (HV-LIC-V3)'}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full hv-pill-emerald border">
                      Web Admin Only
                    </span>
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi
                      ? 'ग्राहक की Machine ID (HV-HWID-...) के लिए Ed25519 सर्टिफिकेट व ACT-XXXX-XXXX कोड जनरेट करें (मास्टर प्राइवेट कुंजी आवश्यक)।'
                      : 'Issue signed HV-LIC-V3 certificates & single-use ACT-XXXX-XXXX codes for any customer HWID (requires Master Private Key).'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAdminLicenseGenerator}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs rounded-xl flex items-center gap-1.5 shadow transition cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{isHindi ? 'लाइसेंस जनरेटर खोलें' : 'Open License Generator'}</span>
              </button>
            </div>
          )}

          {isSuperAdmin && (onOpenQuickIndustryDemo || onResetAllDemoAndReinitClean) && (
            <div className="hv-elevated border border-indigo-500/40 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-500">
                    <Rocket className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                      <span>{isHindi ? '1-क्लिक इंडस्ट्री डेमो कंपनी लॉन्चर' : 'Quick Industry Demo Launcher'}</span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 font-black">
                        SUPER ADMIN
                      </span>
                    </h4>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi
                        ? 'स्कूल, मेडिकल, रिटेल, इलेक्ट्रॉनिक्स, हाउसिंग सोसाइटी या CA प्रैक्टिस का 100% आइसोलेटेड [DEMO] सैंडबॉक्स 1-क्लिक में बनाएं।'
                        : 'Launch isolated [DEMO] sandboxes for School, Medical, Retail, Electronics, Housing Society, or CA Practice with matching sidebar menus.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {data.company?.isDemoCompany && onResetDemoCompany && (
                    <button
                      type="button"
                      onClick={() => onResetDemoCompany(data.company)}
                      className="px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'रीसेट डेमो' : 'Reset Demo'}</span>
                    </button>
                  )}
                  {onOpenQuickIndustryDemo && (
                    <button
                      type="button"
                      onClick={onOpenQuickIndustryDemo}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs rounded-xl flex items-center gap-1.5 shadow transition cursor-pointer"
                    >
                      <Rocket className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'Launch Industry Demo' : 'Launch Industry Demo'}</span>
                    </button>
                  )}
                </div>
              </div>

              {onResetAllDemoAndReinitClean && (
                <div className="pt-3 border-t border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {isHindi
                        ? 'सभी [DEMO] सैंडबॉक्स साफ़ करें और HisabVeda Infotech (भोपाल, मध्य प्रदेश - 23, Unregistered) को 100% खाली मूल स्थिति में रीसेट करें।'
                        : 'Clear all [DEMO] sandboxes and restore the clean HisabVeda Infotech (Bhopal, Madhya Pradesh - 23, Unregistered) baseline with zero items.'}
                    </p>
                  </div>
                  {confirmResetAllDemos ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          onResetAllDemoAndReinitClean();
                          setConfirmResetAllDemos(false);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs flex items-center gap-1.5 shadow transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isHindi ? 'हाँ, सभी डेमो हटाएं व रीसेट करें' : 'Confirm Reset & Re-initialize'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetAllDemos(false)}
                        className="px-3 py-2 rounded-xl border border-[var(--border-primary)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] font-bold text-xs transition cursor-pointer"
                      >
                        {isHindi ? 'रद्द करें' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmResetAllDemos(true)}
                      className="px-3.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'Reset & Re-initialize Clean MP Company' : 'Reset & Re-initialize Clean MP Company'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab: Security & Device Management */}
      {activeTab === 'security' && rbac.canManageUsersAndPin && (
        <div className="space-y-4 sm:space-y-6">
          {/* Active Hardware Device & Lock Status Card */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl sm:rounded-2xl p-3.5 sm:p-5 shadow-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-primary)] pb-2.5">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl hv-pill-indigo border">
                  <Cpu className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    {isHindi ? 'सक्रिय डिवाइस व हार्डवेयर लॉक स्थिति' : 'Active Device & Hardware Lock Status'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {hwInfo.deviceModel} ({hwInfo.platform})
                  </p>
                </div>
              </div>
              <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full border ${
                trialStatus.isLicensed ? 'hv-pill-emerald' : 'hv-pill-amber'
              }`}>
                {trialStatus.isLicensed
                  ? (isHindi ? 'हार्डवेयर लॉक सत्यापित' : 'Device Bound · Active')
                  : (isHindi ? 'ट्रायल / अनबाउंड डिवाइस' : 'Trial Mode Device')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">
                    {isHindi ? 'डिवाइस हार्डवेयर ID' : 'Hardware Machine ID'}
                  </div>
                  <div className="font-mono text-xs font-extrabold text-[var(--text-primary)] truncate select-all">
                    {machineId}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(machineId);
                    setCopiedMachineId(true);
                    setTimeout(() => setCopiedMachineId(false), 2000);
                  }}
                  className="px-2.5 py-1.5 rounded-lg hv-surface border border-[var(--border-subtle)] text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedMachineId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedMachineId ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="hv-elevated border border-[var(--border-primary)] rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">
                    {isHindi ? 'तुरंत JSON बैकअप डाउनलोड' : 'Instant Workspace Backup'}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isHindi ? 'स्थानीय JSON स्नैपशॉट सुरक्षित करें' : 'Save complete JSON backup file'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => exportBackupJSON(data)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white hv-keep-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'बैकअप' : 'Backup'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Status Banner */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-xl sm:rounded-2xl p-3.5 sm:p-5 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-primary)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className={`p-2 rounded-xl border ${pinEnabled ? 'hv-pill-amber' : 'hv-pill-slate'}`}>
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    {isHindi ? 'मास्टर सिक्योरिटी पिन प्रबंधन (Master Security PIN)' : 'Master Security PIN & Screen Lock'}
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi ? 'सॉफ्टवेयर स्क्रीन लॉक सुरक्षा पिन सेट या परिवर्तित करें' : 'Configure 4-6 digit startup screen lock PIN security'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onOpenAdminLicenseGenerator && (
                  <button
                    type="button"
                    onClick={onOpenAdminLicenseGenerator}
                    className="hv-pill-amber border px-3 py-1.5 rounded-xl font-extrabold text-xs flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{isHindi ? 'एडमिन लाइसेंस जनरेटर' : 'Admin License Generator'}</span>
                  </button>
                )}

                {onOpenLicenseModal && (
                  <button
                    type="button"
                    onClick={onOpenLicenseModal}
                    className="hv-pill-emerald border px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{isHindi ? 'सॉफ़्टवेयर लाइसेंस' : 'Software License'}</span>
                  </button>
                )}

                {onOpenSecurityModal && (
                  <button
                    type="button"
                    onClick={onOpenSecurityModal}
                    className="hv-pill-indigo border px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{isHindi ? 'पूर्ण बैकअप व सुरक्षा केंद्र' : 'Backup & Security Center'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Notifications */}
            {securityStatusMsg && (
              <div className="p-3 rounded-xl hv-pill-emerald border text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{securityStatusMsg}</span>
              </div>
            )}

            {securityErrorMsg && (
              <div className="p-3 rounded-xl hv-pill-rose border text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{securityErrorMsg}</span>
              </div>
            )}

            {/* PIN Settings Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSecurityErrorMsg(null);
                setSecurityStatusMsg(null);

                if (pinEnabled && (securityPinInput.trim() || data.securityPin || '').length < 4) {
                  setSecurityErrorMsg(isHindi ? 'मास्टर पिन कम से कम 4 अंकों का होना चाहिए।' : 'Master PIN must be at least 4 digits.');
                  return;
                }

                if (securityPinInput !== confirmPinInput) {
                  setSecurityErrorMsg(isHindi ? 'नया पिन और पुष्टि पिन मेल नहीं खाते!' : 'New PIN and Confirm PIN do not match!');
                  return;
                }

                const targetPin = securityPinInput.trim() || data.securityPin || '';
                if (pinEnabled && targetPin.length < 4) {
                  setSecurityErrorMsg(isHindi ? 'कृपया कम से कम 4 अंकों का कस्टम पिन दर्ज करें।' : 'Please enter a custom Master PIN of 4-6 digits.');
                  return;
                }
                if (onUpdateSecurityPinAndPass) {
                  onUpdateSecurityPinAndPass(targetPin, pinEnabled);
                }

                setSecurityStatusMsg(
                  isHindi 
                    ? '✅ मास्टर पिन और सुरक्षा सेटिंग्स सफलतापूर्वक सहेजी गईं!' 
                    : '✅ Master Security PIN and security settings updated successfully!'
                );
              }}
              className="space-y-4"
            >
              {/* Toggle PIN Protection */}
              <div className="flex items-center justify-between p-3.5 hv-elevated rounded-xl border border-[var(--border-primary)]">
                <label htmlFor="compPinCheck" className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    id="compPinCheck"
                    checked={pinEnabled}
                    onChange={(e) => setPinEnabled(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                  />
                  <span>{isHindi ? 'सॉफ़्टवेयर शुरू होते समय मास्टर पिन लॉक अनिवार्य करें' : 'Require Master PIN Lock upon starting the application'}</span>
                </label>

                <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded border ${
                  pinEnabled ? 'hv-pill-emerald' : 'hv-pill-slate'
                }`}>
                  {pinEnabled ? (isHindi ? 'सुरक्षा चालू (ACTIVE)' : 'ENABLED') : (isHindi ? 'सुरक्षा बंद (OFF)' : 'DISABLED')}
                </span>
              </div>

              {/* PIN Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      {isHindi ? 'नया मास्टर पिन (4-6 अंक) *' : 'New Master PIN (4-6 digits) *'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPin(!showPin)}
                      className="text-[10px] text-amber-500 font-bold hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      {showPin ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {showPin ? (isHindi ? 'छिपाएं' : 'Hide') : (isHindi ? 'पिन देखें' : 'Show')}
                    </button>
                  </div>
                  <input
                    type={showPin ? 'text' : 'password'}
                    maxLength={6}
                    value={securityPinInput}
                    onChange={(e) => setSecurityPinInput(e.target.value)}
                    placeholder="••••••"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 font-mono tracking-widest text-center text-sm focus:border-amber-500 focus:outline-none"
                    required={pinEnabled && !data.securityPin}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    {isHindi ? 'नए पिन की पुष्टि करें (Confirm PIN) *' : 'Confirm New PIN *'}
                  </label>
                  <input
                    type={showPin ? 'text' : 'password'}
                    maxLength={6}
                    value={confirmPinInput}
                    onChange={(e) => setConfirmPinInput(e.target.value)}
                    placeholder="••••••"
                    className="w-full hv-input border border-[var(--border-subtle)] rounded-xl px-3 py-2.5 font-mono tracking-widest text-center text-sm focus:border-amber-500 focus:outline-none"
                    required={pinEnabled && !data.securityPin}
                  />
                </div>
              </div>

              {/* CSPRNG Random PIN Generator */}
              <div className="hv-elevated p-3 rounded-xl border border-[var(--border-primary)] flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--text-muted)] font-medium">
                  {isHindi ? 'सुरक्षित पिन जनरेटर (6-अंक):' : 'Secure 6-Digit PIN Generator:'}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      const arr = new Uint32Array(1);
                      crypto.getRandomValues(arr);
                      const rand = (100000 + (arr[0] % 900000)).toString();
                      setSecurityPinInput(rand);
                      setConfirmPinInput(rand);
                      setShowPin(true);
                    }}
                    className="px-2.5 py-1 hv-pill-amber text-[10px] font-bold rounded-lg border flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{isHindi ? 'सुरक्षित रैंडम पिन बनाएं' : 'Generate Strong Random PIN'}</span>
                  </button>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSecurityPinInput('');
                    setConfirmPinInput('');
                    setPinEnabled(false);
                    if (onUpdateSecurityPinAndPass) {
                      onUpdateSecurityPinAndPass('', false);
                    }
                    setSecurityStatusMsg(isHindi ? '✅ मास्टर पिन लॉक हटा दिया गया! नया कस्टम PIN सेट करें।' : '✅ Master PIN cleared! Set a new custom PIN to re-enable lock.');
                  }}
                  className="text-xs hv-elevated hover:bg-[var(--hover-surface)] text-[var(--text-secondary)] hover:text-amber-500 border border-[var(--border-subtle)] px-3 py-2 rounded-xl flex items-center gap-1.5 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isHindi ? 'मास्टर पिन लॉक हटाएं' : 'Clear & Disable PIN'}</span>
                </button>

                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs px-6 py-2.5 rounded-xl shadow-lg shadow-amber-500/20 transition flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{isHindi ? 'मास्टर पिन व सुरक्षा सेटिंग्स सहेजें' : 'Save Master PIN & Security'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Advanced Security & Technical Utilities Hub */}
          <div className="hv-surface border border-[var(--border-primary)] rounded-2xl p-5 shadow-xl space-y-4">
            <div className="border-b border-[var(--border-primary)] pb-3">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-500" />
                <span>{isHindi ? 'उन्नत सुरक्षा एवं तकनीकी उपकरण (Advanced Security & Tech Utilities)' : 'Advanced Security, Vault & Technical Utilities'}</span>
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                {isHindi
                  ? 'AES-256 वॉल्ट बैकअप, LAN लाइव व्यू, सॉफ्टवेयर अपडेट एवं मास्टर सुरक्षा'
                  : 'Consolidated AES-256 Vault, local LAN device sync, and automatic software updates.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* AES Vault & Backup */}
              {onOpenSecurityModal && (
                <div
                  onClick={onOpenSecurityModal}
                  className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] transition cursor-pointer flex flex-col justify-between gap-2 group"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[var(--text-primary)] flex items-center gap-2">
                      <Lock className="w-4 h-4 text-emerald-500" />
                      <span>{isHindi ? 'AES-256 सुरक्षा वॉल्ट' : 'AES-256 Vault & Backup'}</span>
                    </span>
                    <span className="hv-pill-emerald border text-[10px] font-mono px-1.5 py-0.5 rounded">
                      AES-GCM
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi ? 'सैन्य-स्तर का 256-बिट पासवर्ड एनक्रिप्टेड डेटा बैकअप व रिस्टोर।' : 'Military-grade password encrypted snapshot backup & zero-knowledge restore.'}
                  </p>
                </div>
              )}

              {/* LAN Live View & Mobile Pairing */}
              {onOpenMobileModal && (
                <div
                  onClick={onOpenMobileModal}
                  className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] transition cursor-pointer flex flex-col justify-between gap-2 group"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[var(--text-primary)] flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-sky-500" />
                      <span>{isHindi ? 'LAN लाइव व्यू / मोबाइल सिंक' : 'LAN Live View & Mobile Sync'}</span>
                    </span>
                    <span className="hv-pill-sky border text-[10px] font-mono px-1.5 py-0.5 rounded">
                      WiFi / LAN
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi ? 'लोकल वाईफाई नेटवर्क पर मोबाइल/टैबलेट से लाइव बिलिंग व रिपोर्ट देखें।' : 'Connect mobile or tablet over local WiFi to view live billing & ledgers.'}
                  </p>
                </div>
              )}

              {/* Software Updates Check */}
              {onOpenSoftwareUpdateModal && (
                <div
                  onClick={onOpenSoftwareUpdateModal}
                  className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--hover-surface)] transition cursor-pointer flex flex-col justify-between gap-2 group"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[var(--text-primary)] flex items-center gap-2">
                      <RotateCcw className="w-4 h-4 text-indigo-500" />
                      <span>{isHindi ? 'सॉफ्टवेयर अपडेट जांच' : 'Software Update Check'}</span>
                    </span>
                    <span className="hv-pill-indigo border text-[10px] font-mono px-1.5 py-0.5 rounded">
                      Latest
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {isHindi ? 'नवीनतम फीचर्स, जीएसटी अनुपालन सुधार और सुरक्षा पैच चेक करें।' : 'Check for new releases, GST compliance updates, and security patches.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
