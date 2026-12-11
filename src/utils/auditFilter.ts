import { AuditLog } from '../types';

const INTERNAL_LICENSING_ACTION_REGEX =
  /^\s*(sub[\s_-]*licen[cs]e|licen[cs]e\s*(activated|updated|revoked|synced|verified|expired|check|key|number|serial|issued|generated|bound|reset)|free\s+trial\s+started|trial\s*(started|activated|expired)|device\s+lock|hardware\s+lock|hardware\s+id\s+bound|machine\s+id\s+bound|kill\s+switch)\b/i;

const INTERNAL_LICENSING_DETAIL_REGEX =
  /(commercial software license registered|7-day free trial started|hv-lic-|hv-sub-|\bsub[\s_-]*licen[cs]e\b|\blicen[cs]e\s*(?:key|number|no\.?|serial|certificate)\b)/i;

/**
 * Identifies internal software licensing, sub-license, trial activation, or license key/number
 * audit entries that should be excluded from the business accounting Audit Trail.
 */
export function isLicensingAuditLog(entry: { action?: string; details?: string } | null | undefined): boolean {
  if (!entry) return false;
  const action = String(entry.action || '').trim();
  const details = String(entry.details || '').trim();

  if (INTERNAL_LICENSING_ACTION_REGEX.test(action)) {
    return true;
  }

  if (/\b(sub[\s_-]*licen[cs]e|licen[cs]e\s*(key|number|serial))\b/i.test(action)) {
    return true;
  }

  if (INTERNAL_LICENSING_DETAIL_REGEX.test(details)) {
    return true;
  }

  return false;
}

/**
 * Strips any accidental license key, license number, or sub-license tokens from remaining audit narratives.
 */
export function sanitizeAuditDetails(details: string): string {
  if (!details) return '';
  return details
    .replace(/\((?:HV-(?:LIC|SUB)[^)]*|Sub[\s-]*License[^)]*|License\s*(?:No\.?|Number|Key|Serial)[^)]*)\)/gi, '')
    .replace(/\bHV-(?:LIC|SUB)-[A-Za-z0-9:_-]+\b/gi, '[REDACTED]')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Filters audit logs so only genuine business accounting activities (invoices, payments,
 * vouchers, stock, masters, and user logins) are displayed or exported.
 */
export function filterBusinessAuditLogs(logs: AuditLog[] | null | undefined): AuditLog[] {
  if (!Array.isArray(logs)) return [];
  return logs
    .filter((log) => !isLicensingAuditLog(log))
    .map((log) => {
      const cleanedDetails = sanitizeAuditDetails(log.details || '');
      return cleanedDetails === log.details ? log : { ...log, details: cleanedDetails };
    });
}
