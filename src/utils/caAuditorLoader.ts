import { AppData } from '../types';
import { createDefaultMainGodown, ensureGodowns, ensureUniqueItemBarcodes } from './inventoryBatches';
import {
  createBlankCompanyDetails,
  createDefaultAccountGroups,
  createDefaultChartOfAccounts,
  mergeStandardChartOfAccounts,
  sanitizeLegacyBrandName,
} from './storage';
import {
  BackupPasswordRequiredError,
  decryptHvBackupEnvelope,
  inspectHvBackupRawText,
  isEncryptedHvBackupEnvelope,
} from './backupCrypto';

export { BackupPasswordRequiredError, inspectHvBackupRawText };

export interface CaLoadedWorkspace {
  id: string;
  label: string;
  companyName: string;
  gstin?: string;
  financialYearStart?: string;
  invoiceCount: number;
  voucherCount: number;
  purchaseCount: number;
  accountCount: number;
  partyCount: number;
  itemCount: number;
  data: AppData;
}

export interface CaParsedClientFile {
  fileName: string;
  formatLabel: string;
  exportedAt?: string;
  workspaces: CaLoadedWorkspace[];
}

function isLikelyAppDataObject(candidate: unknown): candidate is Partial<AppData> {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
  const obj = candidate as Record<string, any>;
  if (!obj.company || typeof obj.company !== 'object') return false;
  return (
    Array.isArray(obj.invoices) ||
    Array.isArray(obj.vouchers) ||
    Array.isArray(obj.accounts) ||
    Array.isArray(obj.purchaseInvoices) ||
    Array.isArray(obj.parties) ||
    Array.isArray(obj.items)
  );
}

function sanitizeVouchersForReadOnly(rawVouchers: any[]): any[] {
  return rawVouchers.map((vch: any) => {
    if (!vch || !Array.isArray(vch.entries) || vch.entries.length < 2) return vch;
    let nextVch = vch;
    if (nextVch.type === 'RECEIPT' || nextVch.type === 'PAYMENT') {
      const hasPartyIdEntry = nextVch.entries.some(
        (e: any) => typeof e.accountId === 'string' && e.accountId.startsWith('pty_')
      );
      if (hasPartyIdEntry) {
        const isReceipt = nextVch.type === 'RECEIPT';
        nextVch = {
          ...nextVch,
          entries: nextVch.entries.map((e: any) =>
            typeof e.accountId === 'string' && e.accountId.startsWith('pty_')
              ? {
                  ...e,
                  accountId: isReceipt ? 'acc_debtors' : 'acc_creditors',
                  accountName: isReceipt ? 'Sundry Debtors (Receivables)' : 'Sundry Creditors (Payables)',
                  accountCode: isReceipt ? '1100' : '2010',
                }
              : e
          ),
        };
      }
    }
    return nextVch;
  });
}

/**
 * Purely normalizes a parsed client AppData object into memory for Read-Only CA Audit inspection.
 * NEVER reads or writes the local host machine's localStorage, disk DB, or license vault.
 */
export function normalizeClientAppDataForReadOnly(raw: Partial<AppData>): AppData {
  const blankCompany = createBlankCompanyDetails(
    raw.company?.id || 'cmp_audit_client',
    sanitizeLegacyBrandName(raw.company?.name) || 'Client Company',
    raw.company?.email || ''
  );

  const normalizedCompany = {
    ...blankCompany,
    ...(raw.company || {}),
    name: sanitizeLegacyBrandName(raw.company?.name) || blankCompany.name,
  };

  const logs = Array.isArray(raw.auditTrail)
    ? raw.auditTrail
    : Array.isArray(raw.auditLogs)
      ? raw.auditLogs
      : [];

  const sanitizedInvoices = Array.isArray(raw.invoices)
    ? raw.invoices.map((inv: any) => ({ ...inv, isRecurring: false, frequency: 'NONE' }))
    : [];

  const sanitizedVouchers = sanitizeVouchersForReadOnly(Array.isArray(raw.vouchers) ? raw.vouchers : []);

  const baseAppData: AppData = {
    company: normalizedCompany,
    companiesList: Array.isArray(raw.companiesList) && raw.companiesList.length > 0
      ? raw.companiesList
      : [normalizedCompany],
    companiesStores: raw.companiesStores && typeof raw.companiesStores === 'object' ? raw.companiesStores : {},
    accountGroups: Array.isArray(raw.accountGroups) && raw.accountGroups.length > 0
      ? raw.accountGroups
      : createDefaultAccountGroups(),
    accounts: Array.isArray(raw.accounts) && raw.accounts.length > 0
      ? raw.accounts
      : createDefaultChartOfAccounts(),
    items: ensureUniqueItemBarcodes(Array.isArray(raw.items) ? raw.items : []),
    parties: Array.isArray(raw.parties) ? raw.parties : [],
    invoices: sanitizedInvoices,
    purchaseOrders: Array.isArray(raw.purchaseOrders) ? raw.purchaseOrders : [],
    purchaseInvoices: Array.isArray(raw.purchaseInvoices) ? raw.purchaseInvoices : [],
    vouchers: sanitizedVouchers,
    debitCreditNotes: Array.isArray(raw.debitCreditNotes) ? raw.debitCreditNotes : [],
    stockAdjustments: Array.isArray(raw.stockAdjustments) ? raw.stockAdjustments : [],
    godowns: ensureGodowns(Array.isArray(raw.godowns) ? raw.godowns : [createDefaultMainGodown()]),
    itemBatches: Array.isArray(raw.itemBatches) ? raw.itemBatches : [],
    stockTransfers: Array.isArray(raw.stockTransfers) ? raw.stockTransfers : [],
    bankStatements: Array.isArray(raw.bankStatements) ? raw.bankStatements : [],
    budgets: Array.isArray(raw.budgets) ? raw.budgets : [],
    employees: Array.isArray(raw.employees) ? raw.employees : [],
    payrolls: Array.isArray(raw.payrolls) ? raw.payrolls : [],
    auditLogs: logs,
    auditTrail: logs,
    securityPin: null,
    pinRequired: false,
    license: raw.license
      ? { ...raw.license, vaultTampered: false, clockTamperDetected: false }
      : {
          trialStartDate: new Date().toISOString(),
          isLicensed: false,
          licenseKey: '',
          registeredOwner: normalizedCompany.name,
          machineId: 'CA-AUDITOR-READONLY',
          licenseType: 'TRIAL',
        },
    standardLedgersSeeded: Boolean(raw.standardLedgersSeeded),
    gstPortalData: raw.gstPortalData || {
      gstr2aEntries: [],
      gstr2bEntries: [],
      filedReturns: [],
      gstr9Adjustments: {},
    },
  };

  return mergeStandardChartOfAccounts(baseAppData);
}

function toWorkspaceSummary(id: string, data: AppData): CaLoadedWorkspace {
  const companyName = data.company?.name?.trim() || 'Untitled Client Company';
  const gstin = data.company?.gstin?.trim() || undefined;
  return {
    id,
    label: gstin ? `${companyName} (${gstin})` : companyName,
    companyName,
    gstin,
    financialYearStart: data.company?.financialYearStart,
    invoiceCount: Array.isArray(data.invoices) ? data.invoices.length : 0,
    voucherCount: Array.isArray(data.vouchers) ? data.vouchers.length : 0,
    purchaseCount: Array.isArray(data.purchaseInvoices) ? data.purchaseInvoices.length : 0,
    accountCount: Array.isArray(data.accounts) ? data.accounts.length : 0,
    partyCount: Array.isArray(data.parties) ? data.parties.length : 0,
    itemCount: Array.isArray(data.items) ? data.items.length : 0,
    data,
  };
}

/**
 * Parses any HisabVeda client backup or database export:
 * - `.hvbackup` wrapped envelope (`{ format: 'HISABVEDA_HVBACKUP', data: AppData }`)
 * - Raw `AppData` JSON/hvbackup (`Accounting_Software_Backup_*.json`, `Hisabveda_Database_Backup.json`)
 * - Pre-import snapshot JSON (`{ id, label, software, createdAt, data }`)
 * - Electron desktop multi-workspace database (`hisabveda-db.json`, `hisabveda-backup-*.json`)
 */
export function parseClientBackupOrDatabaseFile(rawText: string, fileName: string): CaParsedClientFile {
  const cleanText = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    throw new Error('Selected file is empty.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(cleanText);
  } catch {
    throw new Error(
      `Unable to parse "${fileName}". Please select a valid HisabVeda .hvbackup or .json database file.`
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid HisabVeda file structure in "${fileName}".`);
  }

  if (isEncryptedHvBackupEnvelope(parsed)) {
    throw new BackupPasswordRequiredError(
      parsed.passwordProtected
        ? 'Encrypted .hvbackup file is password-protected. Please enter the password to decrypt.'
        : 'Encrypted .hvbackup file requires async decryption loader.'
    );
  }

  // 1. Electron multi-workspace DB (`hisabveda-db.json` or `hisabveda-backup-*.json`)
  if (parsed.workspaces && typeof parsed.workspaces === 'object' && !Array.isArray(parsed.workspaces)) {
    const workspaces: CaLoadedWorkspace[] = [];
    for (const [key, entry] of Object.entries<any>(parsed.workspaces)) {
      const candidate = entry?.data && isLikelyAppDataObject(entry.data)
        ? entry.data
        : isLikelyAppDataObject(entry)
          ? entry
          : null;
      if (!candidate) continue;
      const normalized = normalizeClientAppDataForReadOnly(candidate);
      workspaces.push(toWorkspaceSummary(key, normalized));
    }

    if (workspaces.length === 0) {
      throw new Error(`No readable company workspaces were found inside database file "${fileName}".`);
    }

    workspaces.sort(
      (a, b) =>
        b.invoiceCount + b.voucherCount + b.purchaseCount -
        (a.invoiceCount + a.voucherCount + a.purchaseCount)
    );

    return {
      fileName,
      formatLabel: 'HisabVeda Desktop Database (.json)',
      exportedAt: parsed.updatedAt || undefined,
      workspaces,
    };
  }

  // 2. Wrapped `.hvbackup` or pre-import snapshot container (`{ format, data }`)
  if (parsed.data && isLikelyAppDataObject(parsed.data)) {
    const normalized = normalizeClientAppDataForReadOnly(parsed.data);
    const isHvBackup =
      parsed.format === 'HISABVEDA_HVBACKUP' || fileName.toLowerCase().endsWith('.hvbackup');
    return {
      fileName,
      formatLabel: isHvBackup ? 'HisabVeda Client Backup (.hvbackup)' : 'HisabVeda Backup Archive (.json)',
      exportedAt: parsed.exportedAt || parsed.createdAt || undefined,
      workspaces: [toWorkspaceSummary(normalized.company.id || 'ws_1', normalized)],
    };
  }

  // 3. Direct AppData JSON or raw `.hvbackup`
  if (isLikelyAppDataObject(parsed)) {
    const normalized = normalizeClientAppDataForReadOnly(parsed);
    const isHvBackup = fileName.toLowerCase().endsWith('.hvbackup');
    return {
      fileName,
      formatLabel: isHvBackup ? 'HisabVeda Client Backup (.hvbackup)' : 'HisabVeda Company Backup (.json)',
      workspaces: [toWorkspaceSummary(normalized.company.id || 'ws_1', normalized)],
    };
  }

  throw new Error(
    `Unsupported file schema in "${fileName}". Expected a valid HisabVeda .hvbackup, JSON backup, or hisabveda-db.json file.`
  );
}

/**
 * Async parser that seamlessly decrypts AES-256-GCM `.hvbackup` envelopes
 * (`HISABVEDA_ENCRYPTED_BACKUP_V1`) while maintaining 100% backward compatibility
 * with legacy unencrypted `.hvbackup` and `.json` backup/database files.
 */
export async function parseClientBackupOrDatabaseFileAsync(
  rawText: string,
  fileName: string,
  password?: string
): Promise<CaParsedClientFile> {
  const inspection = inspectHvBackupRawText(rawText);
  if (inspection.isEncryptedV1 && inspection.envelope) {
    const decryptedText = await decryptHvBackupEnvelope(inspection.envelope, password);
    const parsed = parseClientBackupOrDatabaseFile(decryptedText, fileName);
    return {
      ...parsed,
      formatLabel: inspection.passwordProtected
        ? 'HisabVeda AES-256 Encrypted Backup (Password Protected)'
        : 'HisabVeda AES-256 Encrypted Backup (.hvbackup)',
    };
  }
  return parseClientBackupOrDatabaseFile(rawText, fileName);
}

/**
 * Discovers any existing local PC workspaces strictly in memory (read-only) so a CA can also
 * inspect data already stored on the machine if needed without mutating anything.
 */
export function discoverLocalWorkspacesReadOnly(): CaLoadedWorkspace[] {
  const discovered: CaLoadedWorkspace[] = [];
  const seenKeys = new Set<string>();

  try {
    const boot = typeof window !== 'undefined' ? window.hisabvedaDesktop?.getBootstrapState?.() : null;
    if (boot?.db?.workspaces && typeof boot.db.workspaces === 'object') {
      for (const [key, entry] of Object.entries<any>(boot.db.workspaces)) {
        if (entry?.data && isLikelyAppDataObject(entry.data)) {
          seenKeys.add(key);
          discovered.push(toWorkspaceSummary(key, normalizeClientAppDataForReadOnly(entry.data)));
        }
      }
    }
  } catch {
    // ignore desktop bridge read errors
  }

  try {
    if (typeof localStorage !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith('apex_accounting_data_v2') || key.endsWith('_pre_import_snapshot')) {
          continue;
        }
        if (seenKeys.has(key)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (isLikelyAppDataObject(parsed)) {
          seenKeys.add(key);
          discovered.push(toWorkspaceSummary(key, normalizeClientAppDataForReadOnly(parsed)));
        }
      }
    }
  } catch {
    // ignore localStorage read errors
  }

  return discovered.sort(
    (a, b) =>
      b.invoiceCount + b.voucherCount + b.purchaseCount -
      (a.invoiceCount + a.voucherCount + a.purchaseCount)
  );
}
