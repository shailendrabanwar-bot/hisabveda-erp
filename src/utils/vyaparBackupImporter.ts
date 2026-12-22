import JSZip from 'jszip';
import initSqlJs, { Database, SqlValue } from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import {
  AppData,
  InvoiceItem,
  InvoiceStatus,
  ItemMaster,
  PartyMaster,
  PartyType,
  PurchaseInvoice,
  SalesInvoice,
  Voucher,
} from '../types';
import { INDIAN_STATE_CODES } from './gstin';
import { normalizeDateISO } from './fiscalYear';

const MAX_VYP_BYTES = 200 * 1024 * 1024; // 200 MB safety guard
const SQLITE_MAGIC = 'SQLite format 3\0';

export type VyaparBinaryFormat = 'ZIP' | 'SQLITE' | 'ARCHIVE_RAR_7Z' | 'UNKNOWN';

export interface VyaparProgressInfo {
  stage: 'OPENING_ZIP' | 'UNZIPPING' | 'PARSING_SQLITE';
  percent: number;
  detail?: string;
}

export interface VyaparCompanyProfile {
  name?: string;
  gstin?: string;
  address?: string;
  phone?: string;
  email?: string;
  state?: string;
  stateCode?: string;
}

export interface VyaparParsedBackup {
  success: boolean;
  sourceFileName: string;
  extractedVypName?: string;
  error?: string;
  tallyArchiveDetected?: boolean;
  isExcelSpreadsheetZip?: boolean;
  warnings: string[];
  companyProfile: VyaparCompanyProfile;
  tablesFound: string[];
  counts: {
    partiesTotal: number;
    partiesNew: number;
    partiesSkipped: number;
    itemsTotal: number;
    itemsNew: number;
    itemsSkipped: number;
    salesTotal: number;
    salesNew: number;
    salesSkipped: number;
    purchasesTotal: number;
    purchasesNew: number;
    purchasesSkipped: number;
    paymentsTotal: number;
    paymentsNew: number;
    paymentsSkipped: number;
  };
  parties: PartyMaster[];
  items: ItemMaster[];
  invoices: SalesInvoice[];
  purchaseInvoices: PurchaseInvoice[];
  vouchers: Voucher[];
  minDate?: string;
  maxDate?: string;
}

let cachedSqlModulePromise: ReturnType<typeof initSqlJs> | null = null;

function getSqlModule() {
  if (!cachedSqlModulePromise) {
    cachedSqlModulePromise = initSqlJs({
      locateFile: () => sqlWasmUrl,
    });
  }
  return cachedSqlModulePromise;
}

/**
 * Inspect first 4 bytes for standard PKZIP signatures:
 * - PK\x03\x04 (0x50 0x4B 0x03 0x04) Local file header
 * - PK\x05\x06 (0x50 0x4B 0x05 0x06) Empty archive EOCD
 * - PK\x07\x08 (0x50 0x4B 0x07 0x08) Spanned archive
 */
export function isZipMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  );
}

export function isSqliteBuffer(bytes: Uint8Array): boolean {
  if (bytes.byteLength < SQLITE_MAGIC.length) return false;
  for (let i = 0; i < SQLITE_MAGIC.length; i++) {
    if (bytes[i] !== SQLITE_MAGIC.charCodeAt(i)) return false;
  }
  return true;
}

export function isRarOr7zMagicBytes(bytes: Uint8Array): boolean {
  // RAR4/5: "Rar!\x1A\x07"
  if (
    bytes.byteLength >= 6 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x61 &&
    bytes[2] === 0x72 &&
    bytes[3] === 0x21 &&
    bytes[4] === 0x1a &&
    bytes[5] === 0x07
  ) {
    return true;
  }
  // 7z: 37 7A BC AF 27 1C
  if (
    bytes.byteLength >= 6 &&
    bytes[0] === 0x37 &&
    bytes[1] === 0x7a &&
    bytes[2] === 0xbc &&
    bytes[3] === 0xaf &&
    bytes[4] === 0x27 &&
    bytes[5] === 0x1c
  ) {
    return true;
  }
  return false;
}

export function detectVyaparBinaryFormat(bytes: Uint8Array): VyaparBinaryFormat {
  if (isSqliteBuffer(bytes)) return 'SQLITE';
  if (isZipMagicBytes(bytes)) return 'ZIP';
  if (isRarOr7zMagicBytes(bytes)) return 'ARCHIVE_RAR_7Z';
  return 'UNKNOWN';
}

function normKey(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function cleanStr(val: SqlValue | undefined | null): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function cleanNum(val: SqlValue | undefined | null): number {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const parsed = Number(String(val).replace(/[₹,\s]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function resolveStateInfo(rawState: string, gstin: string): { state: string; stateCode: string } {
  const cleanGstin = gstin.replace(/\s+/g, '').toUpperCase();
  if (/^[0-9]{2}[A-Z0-9]{13}$/.test(cleanGstin)) {
    const code = cleanGstin.slice(0, 2);
    const match = Object.entries(INDIAN_STATE_CODES).find(([, stCode]) => stCode === code);
    if (match) return { state: match[0], stateCode: code };
  }
  const s = normKey(rawState);
  if (s) {
    for (const [name, code] of Object.entries(INDIAN_STATE_CODES)) {
      if (normKey(name) === s || code === s) {
        return { state: name, stateCode: code };
      }
    }
    return { state: rawState.trim(), stateCode: '' };
  }
  return { state: '', stateCode: '' };
}

function parseVyaparDate(val: SqlValue | undefined | null): string {
  if (val === null || val === undefined || val === '') {
    return new Date().toISOString().slice(0, 10);
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    // Vyapar typically stores milliseconds since epoch, occasionally seconds
    const ms = val > 1e11 ? val : val * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 1990 && d.getUTCFullYear() <= 2100) {
      return d.toISOString().slice(0, 10);
    }
  }
  const s = String(val).trim();
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    const ms = n > 1e11 ? n : n * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 1990 && d.getUTCFullYear() <= 2100) {
      return d.toISOString().slice(0, 10);
    }
  }
  const normalized = normalizeDateISO(s);
  if (normalized && /^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    return normalized;
  }
  return new Date().toISOString().slice(0, 10);
}

function queryTableRows(db: Database, tableName: string, tableColumns: Map<string, string[]>): Array<Record<string, SqlValue>> {
  if (!tableColumns.has(tableName)) return [];
  // Safe: tableName is verified against sqlite_master allowlist returned by SQLite itself
  const safeTable = tableName.replace(/"/g, '""');
  const stmt = db.prepare(`SELECT * FROM "${safeTable}"`);
  const rows: Array<Record<string, SqlValue>> = [];
  try {
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as Record<string, SqlValue>);
    }
  } finally {
    stmt.free();
  }
  return rows;
}

function pickField(row: Record<string, SqlValue>, candidates: string[]): SqlValue {
  const lowerMap = new Map<string, SqlValue>();
  for (const [k, v] of Object.entries(row)) {
    lowerMap.set(k.toLowerCase(), v);
  }
  for (const cand of candidates) {
    const key = cand.toLowerCase();
    if (lowerMap.has(key)) {
      const val = lowerMap.get(key);
      if (val !== null && val !== undefined && val !== '') {
        return val;
      }
    }
  }
  return null;
}

function pickStr(row: Record<string, SqlValue>, candidates: string[]): string {
  return cleanStr(pickField(row, candidates));
}

function pickNum(row: Record<string, SqlValue>, candidates: string[]): number {
  return cleanNum(pickField(row, candidates));
}

function mapVyaparPaymentMode(raw: string): { label: string; voucherMode: 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'UPI' | 'CARD' } {
  const s = normKey(raw);
  if (s.includes('upi') || s.includes('gpay') || s.includes('phonepe') || s.includes('paytm') || s.includes('qr')) {
    return { label: 'UPI', voucherMode: 'UPI' };
  }
  if (s.includes('cheque') || s.includes('check') || s.includes('chq')) {
    return { label: 'Cheque', voucherMode: 'CHEQUE' };
  }
  if (s.includes('card') || s.includes('pos') || s.includes('credit') || s.includes('debit')) {
    return { label: 'Card', voucherMode: 'CARD' };
  }
  if (s.includes('bank') || s.includes('neft') || s.includes('rtgs') || s.includes('imps') || s.includes('online')) {
    return { label: 'Bank Transfer', voucherMode: 'BANK_TRANSFER' };
  }
  return { label: raw.trim() || 'Cash', voucherMode: 'CASH' };
}

function makeShortId(prefix: string, seed: string | number, idx: number): string {
  const cleanSeed = String(seed || idx)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 16);
  return `${prefix}_${cleanSeed}_${idx}_${Date.now().toString(36).slice(-4)}`;
}

function emptyFailure(
  sourceFileName: string,
  error: string,
  tallyArchiveDetected = false,
  isExcelSpreadsheetZip = false
): VyaparParsedBackup {
  return {
    success: false,
    sourceFileName,
    error,
    tallyArchiveDetected,
    isExcelSpreadsheetZip,
    warnings: [],
    companyProfile: {},
    tablesFound: [],
    counts: {
      partiesTotal: 0,
      partiesNew: 0,
      partiesSkipped: 0,
      itemsTotal: 0,
      itemsNew: 0,
      itemsSkipped: 0,
      salesTotal: 0,
      salesNew: 0,
      salesSkipped: 0,
      purchasesTotal: 0,
      purchasesNew: 0,
      purchasesSkipped: 0,
      paymentsTotal: 0,
      paymentsNew: 0,
      paymentsSkipped: 0,
    },
    parties: [],
    items: [],
    invoices: [],
    purchaseInvoices: [],
    vouchers: [],
  };
}

export async function extractVyaparSqliteBytes(
  fileBuffer: ArrayBuffer,
  fileName: string,
  onProgress?: (info: VyaparProgressInfo) => void,
  depth = 0
): Promise<{
  bytes?: Uint8Array;
  extractedVypName?: string;
  error?: string;
  tallyArchiveDetected?: boolean;
  isExcelSpreadsheetZip?: boolean;
}> {
  const lowerName = (fileName || '').toLowerCase();

  if (fileBuffer.byteLength > MAX_VYP_BYTES) {
    return { error: 'Backup file exceeds the 200 MB in-browser safety limit.' };
  }

  const rawBytes = new Uint8Array(fileBuffer);

  // 1. Direct uncompressed SQLite check FIRST (works even if extensionless on Android/iOS)
  if (isSqliteBuffer(rawBytes)) {
    return { bytes: rawBytes, extractedVypName: fileName || 'vyapar-backup.vyp' };
  }

  // 2. Magic-byte ZIP detection (PK\x03\x04 / PK\x05\x06 / PK\x07\x08) OR .zip extension
  // Crucial for Android/mobile file pickers where .vyp files are ZIP-compressed or sent as
  // application/octet-stream / blank MIME / content:// URI without a .zip extension.
  const isZipArchive = isZipMagicBytes(rawBytes) || lowerName.endsWith('.zip');
  if (isZipArchive) {
    onProgress?.({
      stage: 'OPENING_ZIP',
      percent: 15,
      detail: 'Inspecting ZIP archive structure...',
    });

    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(fileBuffer);
    } catch {
      return { error: 'Could not open ZIP archive. Please ensure it is a valid Vyapar backup ZIP or .vyp file.' };
    }

    const entries = Object.values(zip.files).filter(
      (f) => !f.dir && !f.name.startsWith('__MACOSX/')
    );

    const hasTallyBinary = entries.some((f) => /\.(1800|900|tbk)$/i.test(f.name));
    const looksLikeExcelXlsx =
      entries.some((f) => f.name === '[Content_Types].xml') &&
      entries.some((f) => /^xl\/(workbook\.xml|worksheets\/)/i.test(f.name));

    const vypCandidates = entries
      .filter((f) => /\.vyp$/i.test(f.name) || /\.(sqlite|db)$/i.test(f.name))
      .sort((a, b) => {
        const aIsVyp = /\.vyp$/i.test(a.name) ? 1 : 0;
        const bIsVyp = /\.vyp$/i.test(b.name) ? 1 : 0;
        return bIsVyp - aIsVyp;
      });

    if (vypCandidates.length > 0) {
      const chosen = vypCandidates[0];
      onProgress?.({
        stage: 'UNZIPPING',
        percent: 25,
        detail: `Unzipping ${chosen.name}...`,
      });
      const extractedBytes = await chosen.async('uint8array', (meta) => {
        const pct = Math.min(82, 25 + Math.round((meta.percent || 0) * 0.55));
        onProgress?.({
          stage: 'UNZIPPING',
          percent: pct,
          detail: `Unzipping ${chosen.name} (${Math.round(meta.percent || 0)}%)...`,
        });
      });
      if (extractedBytes.byteLength > MAX_VYP_BYTES) {
        return { error: 'Extracted .vyp file exceeds the 200 MB in-browser safety limit.' };
      }
      if (isSqliteBuffer(extractedBytes)) {
        return {
          bytes: extractedBytes,
          extractedVypName: chosen.name,
        };
      }
      // Handle rare case where an inner .vyp file inside a .zip is itself ZIP-compressed
      if (isZipMagicBytes(extractedBytes) && depth < 1) {
        const nestedBuffer = extractedBytes.buffer.slice(
          extractedBytes.byteOffset,
          extractedBytes.byteOffset + extractedBytes.byteLength
        ) as ArrayBuffer;
        return extractVyaparSqliteBytes(nestedBuffer, chosen.name, onProgress, depth + 1);
      }
      return {
        error: `Extracted file "${chosen.name}" is not a valid unencrypted SQLite database.`,
      };
    }

    if (looksLikeExcelXlsx) {
      return {
        isExcelSpreadsheetZip: true,
        error: 'This ZIP archive is an Excel (.xlsx) workbook rather than a Vyapar SQLite backup.',
      };
    }

    // Fallback magic-byte probe inside ZIP: Android backups sometimes store extensionless SQLite files
    const probeCandidates = entries
      .filter((f) => !/\.(xml|json|txt|csv|html|rels|png|jpe?g|gif|pdf|webp|svg|css|js)$/i.test(f.name))
      .slice(0, 15);

    for (let i = 0; i < probeCandidates.length; i++) {
      const entry = probeCandidates[i];
      onProgress?.({
        stage: 'UNZIPPING',
        percent: 30 + Math.round(((i + 1) / Math.max(1, probeCandidates.length)) * 45),
        detail: `Scanning archive entry ${entry.name}...`,
      });
      try {
        const entryBytes = await entry.async('uint8array');
        if (entryBytes.byteLength > MAX_VYP_BYTES) continue;
        if (isSqliteBuffer(entryBytes)) {
          return {
            bytes: entryBytes,
            extractedVypName: entry.name,
          };
        }
        if (isZipMagicBytes(entryBytes) && depth < 1) {
          const nestedBuffer = entryBytes.buffer.slice(
            entryBytes.byteOffset,
            entryBytes.byteOffset + entryBytes.byteLength
          ) as ArrayBuffer;
          const nestedResult = await extractVyaparSqliteBytes(nestedBuffer, entry.name, onProgress, depth + 1);
          if (nestedResult.bytes) return nestedResult;
        }
      } catch {
        // Ignore unreadable entry and continue scanning
      }
    }

    if (hasTallyBinary) {
      return {
        tallyArchiveDetected: true,
        error:
          "This ZIP contains Tally binary files (.1800 / .900 / .TBK), not a Vyapar .vyp backup. Please use the Tally XML Importer tab and export Masters & Day Book in XML format.",
      };
    }
    return {
      error: 'No valid Vyapar SQLite (.vyp) database was found inside this ZIP archive.',
    };
  }

  if (isRarOr7zMagicBytes(rawBytes) || /\.(1800|900|tbk|rar|7z)$/i.test(lowerName)) {
    return {
      tallyArchiveDetected: true,
      error:
        "This looks like a Tally binary or RAR/7z archive (.1800 / .900 / .TBK / .rar). Please upload a Vyapar .vyp / .zip backup, or use the Tally XML Importer tab.",
    };
  }

  return {
    error:
      'This file is not a valid Vyapar SQLite (.vyp) or ZIP backup. Please upload a .vyp file or a .zip backup containing a .vyp file.',
  };
}

export async function parseVyaparBackupFile(
  fileBuffer: ArrayBuffer,
  fileName: string,
  activeData: AppData,
  onProgress?: (info: VyaparProgressInfo) => void
): Promise<VyaparParsedBackup> {
  const extracted = await extractVyaparSqliteBytes(fileBuffer, fileName, onProgress);
  if (!extracted.bytes) {
    return emptyFailure(
      fileName,
      extracted.error || 'Unable to read Vyapar backup.',
      Boolean(extracted.tallyArchiveDetected),
      Boolean(extracted.isExcelSpreadsheetZip)
    );
  }

  let db: Database | null = null;
  const warnings: string[] = [];

  try {
    onProgress?.({
      stage: 'PARSING_SQLITE',
      percent: 88,
      detail: 'Reading Vyapar SQLite tables...',
    });
    const SQL = await getSqlModule();
    db = new SQL.Database(extracted.bytes);

    // Discover all tables & columns safely
    const tableListStmt = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    );
    const tableNames: string[] = [];
    try {
      while (tableListStmt.step()) {
        const row = tableListStmt.getAsObject();
        const tbl = cleanStr(row.name);
        if (tbl) tableNames.push(tbl);
      }
    } finally {
      tableListStmt.free();
    }

    const tableColumns = new Map<string, string[]>();
    const findTable = (candidates: string[]): string | undefined => {
      const lowerMap = new Map(tableNames.map((t) => [t.toLowerCase(), t]));
      for (const c of candidates) {
        const hit = lowerMap.get(c.toLowerCase());
        if (hit) return hit;
      }
      return undefined;
    };

    for (const tbl of tableNames) {
      const safe = tbl.replace(/"/g, '""');
      const infoStmt = db.prepare(`PRAGMA table_info("${safe}")`);
      const cols: string[] = [];
      try {
        while (infoStmt.step()) {
          const r = infoStmt.getAsObject();
          const colName = cleanStr(r.name);
          if (colName) cols.push(colName);
        }
      } finally {
        infoStmt.free();
      }
      tableColumns.set(tbl, cols);
    }

    // 1. Company Profile (kb_firm / kb_settings)
    const companyProfile: VyaparCompanyProfile = {};
    const firmTable = findTable(['kb_firm', 'firm', 'kb_firms']);
    if (firmTable) {
      const firmRows = queryTableRows(db, firmTable, tableColumns);
      const firm = firmRows[0];
      if (firm) {
        companyProfile.name = pickStr(firm, ['firm_name', 'name', 'business_name', 'company_name']) || undefined;
        companyProfile.gstin = pickStr(firm, ['firm_gstin_number', 'gstin', 'firm_gstin', 'gst_no']).toUpperCase() || undefined;
        companyProfile.address = pickStr(firm, ['firm_address', 'address', 'billing_address']) || undefined;
        companyProfile.phone = pickStr(firm, ['firm_phone_number', 'phone', 'mobile', 'firm_phone']) || undefined;
        companyProfile.email = pickStr(firm, ['firm_email_id', 'email', 'firm_email']) || undefined;
        const stRaw = pickStr(firm, ['firm_state', 'state', 'firm_state_name']);
        const stInfo = resolveStateInfo(stRaw, companyProfile.gstin || '');
        companyProfile.state = stInfo.state || undefined;
        companyProfile.stateCode = stInfo.stateCode || undefined;
      }
    }

    const settingsTable = findTable(['kb_settings', 'settings']);
    if (settingsTable) {
      const settingRows = queryTableRows(db, settingsTable, tableColumns);
      for (const s of settingRows) {
        const key = normKey(pickStr(s, ['setting_key', 'key', 'name']));
        const val = pickStr(s, ['setting_value', 'value']);
        if (!val) continue;
        if (!companyProfile.name && (key.includes('firm_name') || key.includes('business_name') || key === 'company_name')) {
          companyProfile.name = val;
        }
        if (!companyProfile.gstin && key.includes('gstin')) {
          companyProfile.gstin = val.toUpperCase();
        }
        if (!companyProfile.phone && (key.includes('phone') || key.includes('mobile'))) {
          companyProfile.phone = val;
        }
        if (!companyProfile.email && key.includes('email')) {
          companyProfile.email = val;
        }
        if (!companyProfile.address && key.includes('address')) {
          companyProfile.address = val;
        }
        if (!companyProfile.state && key === 'state') {
          const stInfo = resolveStateInfo(val, companyProfile.gstin || '');
          companyProfile.state = stInfo.state || val;
          companyProfile.stateCode = stInfo.stateCode || undefined;
        }
      }
    }

    const companyState = companyProfile.state || activeData.company.state || '';
    const companyStateCode = companyProfile.stateCode || activeData.company.stateCode || '';

    // Helper lookup tables: tax codes, units, payment types
    const taxRateById = new Map<string, number>();
    const taxTable = findTable(['kb_tax_code', 'kb_tax_codes', 'tax_code', 'kb_tax']);
    if (taxTable) {
      for (const row of queryTableRows(db, taxTable, tableColumns)) {
        const id = pickStr(row, ['tax_code_id', 'id', 'tax_id']);
        const rate = pickNum(row, ['tax_rate', 'rate', 'tax_code_rate', 'percent']);
        if (id && rate >= 0) taxRateById.set(id, rate);
      }
    }

    const unitNameById = new Map<string, string>();
    const unitTable = findTable(['kb_item_units', 'kb_units', 'item_units']);
    if (unitTable) {
      for (const row of queryTableRows(db, unitTable, tableColumns)) {
        const id = pickStr(row, ['unit_id', 'id', 'base_unit_id']);
        const shortName = pickStr(row, ['unit_short_name', 'unit_name', 'short_name', 'name']);
        if (id && shortName) unitNameById.set(id, shortName);
      }
    }

    const paymentTypeById = new Map<string, string>();
    const payTypeTable = findTable(['kb_paymentTypes', 'kb_payment_types', 'payment_types']);
    if (payTypeTable) {
      for (const row of queryTableRows(db, payTypeTable, tableColumns)) {
        const id = pickStr(row, ['paymentType_id', 'payment_type_id', 'id']);
        const name = pickStr(row, ['paymentType_name', 'payment_type_name', 'name']);
        if (id && name) paymentTypeById.set(id, name);
      }
    }

    // 2. Parties (kb_names)
    const namesTable = findTable(['kb_names', 'names', 'kb_parties']);
    const existingPartyByName = new Map<string, PartyMaster>();
    const existingPartyByGstin = new Map<string, PartyMaster>();
    for (const p of activeData.parties || []) {
      existingPartyByName.set(normKey(p.name), p);
      if (p.gstin && p.gstin !== 'URP' && p.gstin.length >= 10) {
        existingPartyByGstin.set(p.gstin.trim().toUpperCase(), p);
      }
    }

    const partyByVyaparId = new Map<string, PartyMaster>();
    const newParties: PartyMaster[] = [];
    let partiesTotal = 0;
    let partiesSkipped = 0;

    // Pre-scan transaction types per party ID to infer Customer vs Vendor accurately
    const txnTable = findTable(['kb_transactions', 'transactions']);
    const txnRows = txnTable ? queryTableRows(db, txnTable, tableColumns) : [];
    const partyTxnRoles = new Map<string, { sale: boolean; purchase: boolean }>();
    for (const tr of txnRows) {
      const pId = pickStr(tr, ['txn_name_id', 'name_id', 'party_id']);
      if (!pId) continue;
      const tType = Math.round(pickNum(tr, ['txn_type', 'type']));
      const entry = partyTxnRoles.get(pId) || { sale: false, purchase: false };
      if (tType === 1 || tType === 3 || tType === 6) entry.sale = true;
      if (tType === 2 || tType === 4 || tType === 7) entry.purchase = true;
      partyTxnRoles.set(pId, entry);
    }

    if (namesTable) {
      const nameRows = queryTableRows(db, namesTable, tableColumns);
      nameRows.forEach((row, idx) => {
        const name = pickStr(row, ['name_name', 'full_name', 'name', 'party_name', 'contact_name']);
        if (!name) return;
        const rawVyaparId = pickStr(row, ['name_id', 'id', 'party_id']);
        const nameTypeRaw = Math.round(pickNum(row, ['name_type', 'type']));
        // Skip internal/expense categories when name_type indicates non-party (e.g. 2 = expense category in some versions)
        const nameTypeText = normKey(pickStr(row, ['name_type', 'party_type']));
        if (nameTypeText === 'expense' || nameTypeText === 'expense_category') return;

        partiesTotal++;
        const gstin = pickStr(row, ['name_gstin_number', 'gstin', 'gst_no', 'tax_number']).toUpperCase();
        const phone = pickStr(row, ['name_phone_number', 'phone_number', 'phone', 'mobile']);
        const email = pickStr(row, ['name_email_id', 'email_id', 'email']);
        const address = pickStr(row, ['name_billing_address', 'billing_address', 'address', 'name_address']);
        const stateRaw = pickStr(row, ['name_state', 'state', 'billing_state']);
        const stInfo = resolveStateInfo(stateRaw, gstin);
        const rawBalance = pickNum(row, ['name_opening_balance', 'opening_balance', 'name_amount', 'balance']);
        const balTypeRaw = normKey(pickStr(row, ['name_opening_balance_type', 'balance_type', 'opening_balance_type']));
        const balanceType: 'DR' | 'CR' =
          balTypeRaw === 'cr' || balTypeRaw === 'payable' || balTypeRaw === 'credit' || rawBalance < 0
            ? 'CR'
            : 'DR';

        const roleFlags = rawVyaparId ? partyTxnRoles.get(rawVyaparId) : undefined;
        let pType: PartyType = 'CUSTOMER';
        if (roleFlags?.sale && roleFlags?.purchase) pType = 'BOTH';
        else if (roleFlags?.purchase && !roleFlags?.sale) pType = 'VENDOR';
        else if (nameTypeRaw === 2 || balanceType === 'CR') pType = 'VENDOR';

        const existingMatch =
          (gstin && gstin.length >= 10 ? existingPartyByGstin.get(gstin) : undefined) ||
          existingPartyByName.get(normKey(name));

        if (existingMatch) {
          partiesSkipped++;
          if (rawVyaparId) partyByVyaparId.set(rawVyaparId, existingMatch);
          return;
        }

        const party: PartyMaster = {
          id: makeShortId('vyp_pty', rawVyaparId || name, idx),
          code: `VYP-P${String(idx + 1).padStart(4, '0')}`,
          name,
          type: pType,
          gstin: gstin || '',
          pan: gstin.length >= 12 ? gstin.slice(2, 12) : '',
          email,
          phone,
          address,
          state: stInfo.state || companyState,
          stateCode: stInfo.stateCode || companyStateCode,
          creditLimit: 0,
          openingBalance: round2(Math.abs(rawBalance)),
          balanceType,
          openingBalanceType: balanceType,
          gstCategory: gstin ? 'REGULAR' : 'UNREGISTERED',
          externalGuid: `vyapar_party_${rawVyaparId || normKey(name)}`,
        };

        newParties.push(party);
        existingPartyByName.set(normKey(name), party);
        if (gstin && gstin.length >= 10) existingPartyByGstin.set(gstin, party);
        if (rawVyaparId) partyByVyaparId.set(rawVyaparId, party);
      });
    } else {
      warnings.push('No kb_names (Parties) table found in this backup.');
    }

    // 3. Stock Items (kb_items)
    const itemsTable = findTable(['kb_items', 'items', 'kb_item']);
    const existingItemByName = new Map<string, ItemMaster>();
    for (const it of activeData.items || []) {
      existingItemByName.set(normKey(it.name), it);
    }

    const itemByVyaparId = new Map<string, ItemMaster>();
    const newItems: ItemMaster[] = [];
    let itemsTotal = 0;
    let itemsSkipped = 0;

    if (itemsTable) {
      const itemRows = queryTableRows(db, itemsTable, tableColumns);
      itemRows.forEach((row, idx) => {
        const name = pickStr(row, ['item_name', 'name', 'product_name']);
        if (!name) return;
        itemsTotal++;

        const rawItemId = pickStr(row, ['item_id', 'id']);
        const existingMatch = existingItemByName.get(normKey(name));
        if (existingMatch) {
          itemsSkipped++;
          if (rawItemId) itemByVyaparId.set(rawItemId, existingMatch);
          return;
        }

        const hsn = pickStr(row, ['item_hsn_sac_code', 'item_hsn_code', 'hsn_code', 'hsn', 'sac_code']);
        const unitId = pickStr(row, ['item_unit_id', 'base_unit_id', 'unit_id']);
        const unitStr =
          pickStr(row, ['item_unit', 'unit', 'unit_name']) ||
          (unitId ? unitNameById.get(unitId) || '' : '') ||
          'Pcs';

        const salePrice = round2(pickNum(row, ['item_sale_unit_price', 'sale_price', 'selling_price', 'sales_price', 'item_sale_price']));
        const purchasePrice = round2(pickNum(row, ['item_purchase_unit_price', 'purchase_price', 'cost_price', 'item_purchase_price']));
        const openingStock = pickNum(row, ['item_opening_stock', 'opening_stock', 'item_stock_quantity', 'stock_quantity', 'current_stock']);
        const currentStock = pickNum(row, ['item_stock_quantity', 'current_stock', 'item_opening_stock', 'opening_stock']);
        const minStock = pickNum(row, ['item_min_stock_quantity', 'min_stock_level', 'min_stock']);
        const itemCode = pickStr(row, ['item_code', 'code', 'sku']) || `VYP-I${String(idx + 1).padStart(4, '0')}`;
        const taxId = pickStr(row, ['item_tax_id', 'tax_id', 'tax_code_id']);
        const directTax = pickNum(row, ['item_tax_rate', 'tax_rate', 'gst_rate']);
        const taxRate = directTax > 0 ? directTax : (taxId ? taxRateById.get(taxId) || 0 : 0);
        const rawType = Math.round(pickNum(row, ['item_type', 'type']));
        const itemType: 'GOODS' | 'SERVICE' = rawType === 2 ? 'SERVICE' : 'GOODS';

        const item: ItemMaster = {
          id: makeShortId('vyp_itm', rawItemId || name, idx),
          code: itemCode,
          name,
          itemType,
          description: pickStr(row, ['item_description', 'description']),
          hsnSacCode: hsn,
          unit: unitStr,
          purchasePrice,
          salesPrice: salePrice,
          sellingPrice: salePrice,
          taxRate,
          gstRate: taxRate,
          currentStock: round2(currentStock),
          openingStock: round2(openingStock),
          minStockLevel: round2(minStock),
          category: pickStr(row, ['item_category', 'category']) || 'General',
          barcode: pickStr(row, ['item_barcode', 'barcode']) || undefined,
          externalGuid: `vyapar_item_${rawItemId || normKey(name)}`,
        };

        newItems.push(item);
        existingItemByName.set(normKey(name), item);
        if (rawItemId) itemByVyaparId.set(rawItemId, item);
      });
    } else {
      warnings.push('No kb_items (Stock Items) table found in this backup.');
    }

    // 4. Line Items map (kb_lineitems)
    const lineItemsTable = findTable(['kb_lineitems', 'kb_line_items', 'lineitems', 'line_items']);
    const lineItemsByTxnId = new Map<string, Array<Record<string, SqlValue>>>();
    if (lineItemsTable) {
      for (const li of queryTableRows(db, lineItemsTable, tableColumns)) {
        const txnId = pickStr(li, ['lineitem_txn_id', 'txn_id', 'transaction_id']);
        if (!txnId) continue;
        const list = lineItemsByTxnId.get(txnId) || [];
        list.push(li);
        lineItemsByTxnId.set(txnId, list);
      }
    }

    // 5. Transactions (kb_transactions + kb_lineitems)
    const existingSaleKeys = new Set(
      (activeData.invoices || []).map((inv) => `${normKey(inv.invoiceNumber)}|${inv.date}`)
    );
    const existingPurchaseKeys = new Set(
      (activeData.purchaseInvoices || []).map((p) => `${normKey(p.supplierInvoiceNo || p.billNumber)}|${p.date}`)
    );
    const existingVoucherKeys = new Set(
      (activeData.vouchers || []).map((v) => `${normKey(v.voucherNumber)}|${v.date}`)
    );

    const newInvoices: SalesInvoice[] = [];
    const newPurchases: PurchaseInvoice[] = [];
    const newVouchers: Voucher[] = [];

    let salesTotal = 0;
    let salesSkipped = 0;
    let purchasesTotal = 0;
    let purchasesSkipped = 0;
    let paymentsTotal = 0;
    let paymentsSkipped = 0;

    let minDate: string | undefined;
    let maxDate: string | undefined;
    const trackDate = (d: string) => {
      if (!minDate || d < minDate) minDate = d;
      if (!maxDate || d > maxDate) maxDate = d;
    };

    const findAccount = (predicate: (name: string, id: string, category: string) => boolean) =>
      (activeData.accounts || []).find((a) => predicate(normKey(a.name), a.id, a.category));

    const cashAccount =
      findAccount((n, id) => id === 'acc_cash' || n.includes('cash')) || activeData.accounts?.[0];
    const bankAccount =
      findAccount((n, id) => id === 'acc_hdfc' || id === 'acc_icici' || n.includes('bank')) || cashAccount;
    const debtorsAccount =
      findAccount((n, id) => id === 'acc_debtors' || n.includes('debtor') || n.includes('receivable')) || cashAccount;
    const creditorsAccount =
      findAccount((n, id) => id === 'acc_creditors' || n.includes('creditor') || n.includes('payable')) || cashAccount;

    if (txnTable) {
      txnRows.forEach((tr, idx) => {
        const rawTxnId = pickStr(tr, ['txn_id', 'id', 'transaction_id']);
        const rawType = Math.round(pickNum(tr, ['txn_type', 'type']));
        const typeStr = normKey(pickStr(tr, ['txn_type', 'type']));

        const isSale = rawType === 1 || typeStr === 'sale' || typeStr === 'sales';
        const isPurchase = rawType === 2 || typeStr === 'purchase';
        const isPaymentIn = rawType === 3 || typeStr === 'payment_in' || typeStr === 'receipt';
        const isPaymentOut = rawType === 4 || rawType === 5 || rawType === 8 || typeStr === 'payment_out' || typeStr === 'expense' || typeStr === 'payment';

        if (!isSale && !isPurchase && !isPaymentIn && !isPaymentOut) return;

        const date = parseVyaparDate(pickField(tr, ['txn_date', 'date', 'invoice_date', 'bill_date']));
        const refNo =
          pickStr(tr, ['txn_ref_number_char', 'txn_ref_no', 'invoice_no', 'bill_no', 'ref_no']) ||
          `${isSale ? 'VYP-INV' : isPurchase ? 'VYP-PB' : 'VYP-VCH'}-${idx + 1}`;
        const rawPartyId = pickStr(tr, ['txn_name_id', 'name_id', 'party_id']);
        const linkedParty = rawPartyId ? partyByVyaparId.get(rawPartyId) : undefined;
        const partyName =
          linkedParty?.name ||
          pickStr(tr, ['txn_display_name', 'party_name', 'name']) ||
          (isSale ? 'Cash Customer' : isPurchase ? 'Cash Supplier' : 'General Party');

        const cashPaid = round2(pickNum(tr, ['txn_cash_amount', 'cash_amount', 'paid_amount', 'amount_paid']));
        const balanceAmt = round2(pickNum(tr, ['txn_balance_amount', 'balance_amount', 'due_amount']));
        const rawGrandTotal = round2(
          pickNum(tr, ['txn_total_amount', 'total_amount', 'grand_total', 'txn_amount'])
        );
        const billDiscount = round2(pickNum(tr, ['txn_discount_amount', 'discount_amount', 'discount']));
        const billTax = round2(pickNum(tr, ['txn_tax_amount', 'tax_amount', 'total_tax']));
        const roundOff = round2(pickNum(tr, ['txn_round_off_amount', 'round_off']));
        const payTypeId = pickStr(tr, ['txn_payment_type_id', 'payment_type_id']);
        const rawPayMode =
          pickStr(tr, ['txn_payment_mode', 'payment_mode']) ||
          (payTypeId ? paymentTypeById.get(payTypeId) || '' : '');
        const payMode = mapVyaparPaymentMode(rawPayMode);
        const notes = pickStr(tr, ['txn_description', 'description', 'notes']);

        const partyState = linkedParty?.state || companyState;
        const partyStateCode = linkedParty?.stateCode || companyStateCode;
        const isInterState = Boolean(
          companyStateCode && partyStateCode && companyStateCode !== partyStateCode
        );

        // Build line items
        const rawLines = rawTxnId ? lineItemsByTxnId.get(rawTxnId) || [] : [];
        const lineItems: InvoiceItem[] = rawLines.map((li, liIdx) => {
          const liItemId = pickStr(li, ['item_id', 'lineitem_item_id']);
          const linkedItem = liItemId ? itemByVyaparId.get(liItemId) : undefined;
          const qty = pickNum(li, ['quantity', 'lineitem_qty', 'qty']) || 1;
          const rate = round2(pickNum(li, ['priceperunit', 'lineitem_rate', 'rate', 'unit_price']));
          const lineDiscPct = pickNum(li, ['lineitem_discount_percent', 'discount_percent']);
          const lineDiscAmt = round2(pickNum(li, ['lineitem_discount_amount', 'discount_amount']));
          const liTaxId = pickStr(li, ['lineitem_tax_id', 'tax_id']);
          const liTaxRateRaw = pickNum(li, ['lineitem_tax_percent', 'tax_percent', 'tax_rate']);
          const taxRate = liTaxRateRaw > 0 ? liTaxRateRaw : (liTaxId ? taxRateById.get(liTaxId) || linkedItem?.taxRate || 0 : linkedItem?.taxRate || 0);
          const taxable = Math.max(0, round2(qty * rate - (lineDiscAmt || (qty * rate * lineDiscPct) / 100)));
          const liTaxAmt = round2(
            pickNum(li, ['lineitem_tax_amount', 'tax_amount']) || (taxable * taxRate) / 100
          );
          const liTotal = round2(
            pickNum(li, ['lineitem_total_amount', 'total_amount']) || taxable + liTaxAmt
          );

          return {
            id: makeShortId('vyp_li', rawTxnId || idx, liIdx),
            itemId: linkedItem?.id || '',
            itemName: linkedItem?.name || pickStr(li, ['lineitem_item_name', 'item_name', 'name']) || 'Imported Item',
            hsnSacCode: linkedItem?.hsnSacCode || pickStr(li, ['lineitem_hsn', 'hsn_code']),
            quantity: round2(qty),
            unit: linkedItem?.unit || 'Pcs',
            rate,
            discountPercent: round2(lineDiscPct),
            taxRate: round2(taxRate),
            taxAmount: liTaxAmt,
            totalAmount: liTotal,
          };
        });

        const computedGrandTotal =
          rawGrandTotal > 0
            ? rawGrandTotal
            : round2(cashPaid + balanceAmt) ||
              round2(lineItems.reduce((s, x) => s + x.totalAmount, 0) - billDiscount + roundOff);

        const computedTax =
          billTax > 0
            ? billTax
            : round2(lineItems.reduce((s, x) => s + x.taxAmount, 0));

        const computedSubtotal =
          lineItems.length > 0
            ? round2(lineItems.reduce((s, x) => s + x.quantity * x.rate, 0))
            : round2(Math.max(0, computedGrandTotal - computedTax + billDiscount - roundOff));

        const paidAmt = Math.min(computedGrandTotal, Math.max(0, cashPaid));
        const status: InvoiceStatus =
          paidAmt >= computedGrandTotal && computedGrandTotal > 0
            ? 'PAID'
            : paidAmt > 0
              ? 'PARTIAL'
              : 'UNPAID';

        const cgstAmount = isInterState ? 0 : round2(computedTax / 2);
        const sgstAmount = isInterState ? 0 : round2(computedTax - cgstAmount);
        const igstAmount = isInterState ? computedTax : 0;

        if (isSale) {
          salesTotal++;
          const key = `${normKey(refNo)}|${date}`;
          if (existingSaleKeys.has(key)) {
            salesSkipped++;
            return;
          }
          existingSaleKeys.add(key);
          trackDate(date);

          newInvoices.push({
            id: makeShortId('vyp_inv', rawTxnId || refNo, idx),
            invoiceNumber: refNo,
            date,
            dueDate: date,
            invoiceType: 'TAX_INVOICE',
            partyId: linkedParty?.id || '',
            partyName,
            partyGstin: linkedParty?.gstin || '',
            partyGstCategory: linkedParty?.gstin ? 'REGULAR' : 'UNREGISTERED',
            partyAddress: linkedParty?.address || '',
            partyState,
            placeOfSupply: partyState || companyState,
            isInterState,
            items:
              lineItems.length > 0
                ? lineItems
                : [
                    {
                      id: makeShortId('vyp_li_sum', rawTxnId || refNo, 0),
                      itemId: '',
                      itemName: `Vyapar Sales Summary (${refNo})`,
                      hsnSacCode: '',
                      quantity: 1,
                      unit: 'Nos',
                      rate: computedSubtotal,
                      discountPercent: 0,
                      taxRate: computedSubtotal > 0 ? round2((computedTax / computedSubtotal) * 100) : 0,
                      taxAmount: computedTax,
                      totalAmount: computedGrandTotal,
                    },
                  ],
            subtotal: computedSubtotal,
            totalDiscount: billDiscount,
            cgstAmount,
            sgstAmount,
            igstAmount,
            totalTax: computedTax,
            roundOff,
            grandTotal: computedGrandTotal,
            amountPaid: paidAmt,
            status,
            paymentMode: payMode.label,
            notes,
            externalGuid: `vyapar_sale_${rawTxnId || key}`,
          });
          return;
        }

        if (isPurchase) {
          purchasesTotal++;
          const key = `${normKey(refNo)}|${date}`;
          if (existingPurchaseKeys.has(key)) {
            purchasesSkipped++;
            return;
          }
          existingPurchaseKeys.add(key);
          trackDate(date);

          newPurchases.push({
            id: makeShortId('vyp_pb', rawTxnId || refNo, idx),
            billNumber: refNo,
            supplierInvoiceNo: refNo,
            date,
            dueDate: date,
            partyId: linkedParty?.id || '',
            partyName,
            partyGstin: linkedParty?.gstin || '',
            partyState,
            isInterState,
            items:
              lineItems.length > 0
                ? lineItems
                : [
                    {
                      id: makeShortId('vyp_pli_sum', rawTxnId || refNo, 0),
                      itemId: '',
                      itemName: `Vyapar Purchase Summary (${refNo})`,
                      hsnSacCode: '',
                      quantity: 1,
                      unit: 'Nos',
                      rate: computedSubtotal,
                      discountPercent: 0,
                      taxRate: computedSubtotal > 0 ? round2((computedTax / computedSubtotal) * 100) : 0,
                      taxAmount: computedTax,
                      totalAmount: computedGrandTotal,
                    },
                  ],
            subtotal: computedSubtotal,
            cgstAmount,
            sgstAmount,
            igstAmount,
            totalTax: computedTax,
            totalDiscount: billDiscount,
            roundOff,
            grandTotal: computedGrandTotal,
            amountPaid: paidAmt,
            status,
            paymentMode: payMode.label,
            notes,
            externalGuid: `vyapar_pur_${rawTxnId || key}`,
          });
          return;
        }

        // Payment-In / Payment-Out / Expense Voucher
        paymentsTotal++;
        const key = `${normKey(refNo)}|${date}`;
        if (existingVoucherKeys.has(key)) {
          paymentsSkipped++;
          return;
        }
        existingVoucherKeys.add(key);
        const amount = round2(cashPaid > 0 ? cashPaid : computedGrandTotal);
        if (amount <= 0) return;
        trackDate(date);

        const targetCashOrBank = payMode.voucherMode === 'CASH' ? cashAccount : bankAccount;
        const counterAcc = isPaymentIn ? debtorsAccount : creditorsAccount;

        newVouchers.push({
          id: makeShortId('vyp_vch', rawTxnId || refNo, idx),
          voucherNumber: refNo,
          type: isPaymentIn ? 'RECEIPT' : 'PAYMENT',
          date,
          partyId: linkedParty?.id || undefined,
          partyName,
          paymentMode: payMode.voucherMode,
          bankAccountId: targetCashOrBank?.id,
          entries: isPaymentIn
            ? [
                {
                  id: makeShortId('vyp_ve_dr', idx, 1),
                  accountId: targetCashOrBank?.id || 'acc_cash',
                  accountName: targetCashOrBank?.name || 'Cash in Hand',
                  accountCode: targetCashOrBank?.code || '1010',
                  debit: amount,
                  credit: 0,
                },
                {
                  id: makeShortId('vyp_ve_cr', idx, 2),
                  accountId: counterAcc?.id || 'acc_debtors',
                  accountName: counterAcc?.name || 'Sundry Debtors',
                  accountCode: counterAcc?.code || '1100',
                  debit: 0,
                  credit: amount,
                },
              ]
            : [
                {
                  id: makeShortId('vyp_ve_dr', idx, 1),
                  accountId: counterAcc?.id || 'acc_creditors',
                  accountName: counterAcc?.name || 'Sundry Creditors',
                  accountCode: counterAcc?.code || '2010',
                  debit: amount,
                  credit: 0,
                },
                {
                  id: makeShortId('vyp_ve_cr', idx, 2),
                  accountId: targetCashOrBank?.id || 'acc_cash',
                  accountName: targetCashOrBank?.name || 'Cash in Hand',
                  accountCode: targetCashOrBank?.code || '1010',
                  debit: 0,
                  credit: amount,
                },
              ],
          totalAmount: amount,
          narration: notes || `Migrated from Vyapar (${isPaymentIn ? 'Payment-In' : 'Payment-Out'}): ${partyName}`,
          externalGuid: `vyapar_vch_${rawTxnId || key}`,
        });
      });
    } else {
      warnings.push('No kb_transactions table found in this backup.');
    }

    return {
      success: true,
      sourceFileName: fileName,
      extractedVypName: extracted.extractedVypName,
      warnings,
      companyProfile,
      tablesFound: tableNames,
      counts: {
        partiesTotal,
        partiesNew: newParties.length,
        partiesSkipped,
        itemsTotal,
        itemsNew: newItems.length,
        itemsSkipped,
        salesTotal,
        salesNew: newInvoices.length,
        salesSkipped,
        purchasesTotal,
        purchasesNew: newPurchases.length,
        purchasesSkipped,
        paymentsTotal,
        paymentsNew: newVouchers.length,
        paymentsSkipped,
      },
      parties: newParties,
      items: newItems,
      invoices: newInvoices,
      purchaseInvoices: newPurchases,
      vouchers: newVouchers,
      minDate,
      maxDate,
    };
  } catch (err: any) {
    return emptyFailure(
      fileName,
      err?.message
        ? `Failed to read Vyapar SQLite database: ${err.message}`
        : 'Failed to parse Vyapar .vyp SQLite database.'
    );
  } finally {
    if (db) {
      try {
        db.close();
      } catch {
        // ignore close errors
      }
    }
  }
}
