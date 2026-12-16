const URL_PATTERN = /\b(?:https?|wss?|app|file):\/\/[^\s)\]"'<>]+/gi;
const WINDOWS_PATH_PATTERN = /\b[A-Za-z]:\\(?:[^\s"'<>|?*]+\\)*[^\s"'<>|?*]*/g;
const UNIX_PATH_PATTERN = /(?:^|[\s(:])(\/(?:app|Users|home|var|tmp|opt|etc|usr|src|electron|server|dist|node_modules)\/[^\s)"'<>]+)/g;
const STACK_LINE_PATTERN = /\n\s*at\s+[^\n]+/g;
const INLINE_STACK_PATTERN = /\bat\s+[A-Za-z0-9_$.<>]+\s*\([^)]+\)/g;
const ENV_VAR_PATTERN = /\b(?:VITE|GEMINI|FIREBASE|GOOGLE|RAZORPAY|SMTP|JWT|LICENSE)_[A-Z0-9_]+\b/g;
const PROCESS_ENV_PATTERN = /\bprocess\.env(?:\.[A-Za-z0-9_]+)?\b/g;
const CONFIG_FILE_PATTERN = /(?:firebase-applet-config\.json|(?<![a-zA-Z0-9_])\.firebaserc|(?<![a-zA-Z0-9_])\.env(?:\.[a-z0-9_-]+)?)\b/gi;
const COMMIT_HASH_PATTERN = /\b(?:commit\s+)?[0-9a-f]{7,40}\b/gi;
const REPO_SLUG_PATTERN = /\b[a-z0-9_.-]+\/hisabveda(?:-erp)?\b/gi;

const TECHNICAL_ERROR_PATTERN =
  /\b(?:TypeError|ReferenceError|SyntaxError|RangeError|URIError|EvalError|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ERR_[A-Z0-9_]+|Unexpected token|JSON\.parse|Cannot read propert|is not a function|is not defined|status code \d{3})\b/i;

export function scrubThirdPartyBrands(text: string): string {
  return text
    .replace(/Google\s+AI\s+Studio/gi, 'HisabVeda Cloud Platform')
    .replace(/\bAI\s+Studio\b/gi, 'HisabVeda Platform')
    .replace(/\bGemini\s+AI\b/gi, 'HisabVeda Intelligent OCR Engine')
    .replace(/\bGemini\b/gi, 'HisabVeda Intelligent OCR Engine')
    .replace(/\bFirebase\s+Live\s+Sync\b/gi, 'HisabVeda Secure Cloud Sync')
    .replace(/\bFirebase\s+Phone\s+Auth(?:entication)?\b/gi, 'HisabVeda Cloud Mobile Verification')
    .replace(/\bFirebase\s+Console\b/gi, 'HisabVeda Cloud Console')
    .replace(/\bFirestore\s+Cloud\s+Sync\b/gi, 'HisabVeda Secure Cloud Sync')
    .replace(/\bFirebase\b/gi, 'HisabVeda Secure Cloud')
    .replace(/\bFirestore\b/gi, 'HisabVeda Secure Cloud')
    .replace(/\bGitHub\s+Releases?\b/gi, 'HisabVeda Update Server')
    .replace(/\bGitHub\b/gi, 'HisabVeda Update Server')
    .replace(/\bRender\.com\b/gi, 'Cloud Hosting')
    .replace(/\bVercel\s*\/\s*Render\b/gi, 'Managed Cloud Hosting')
    .replace(/\bVercel\b/gi, 'Cloud Hosting')
    .replace(/\bGoogle\s+Spark\s+Free\s+Tier\b/gi, 'HisabVeda Secure Cloud Standard Tier')
    .replace(/\belectron-updater\b/gi, 'HisabVeda Desktop Updater');
}

export function sanitizeUserErrorMessage(error: unknown, fallbackMessage: string): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : typeof (error as any)?.message === 'string'
          ? String((error as any).message)
          : '';

  const trimmed = raw.trim();
  if (!trimmed) return fallbackMessage;

  const lower = trimmed.toLowerCase();
  if (lower.includes('network-request-failed') || lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return fallbackMessage;
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return fallbackMessage;
  }

  let cleaned = trimmed
    .replace(STACK_LINE_PATTERN, '')
    .replace(INLINE_STACK_PATTERN, '')
    .replace(URL_PATTERN, '')
    .replace(WINDOWS_PATH_PATTERN, '')
    .replace(UNIX_PATH_PATTERN, ' ')
    .replace(ENV_VAR_PATTERN, 'system configuration')
    .replace(PROCESS_ENV_PATTERN, 'system configuration')
    .replace(CONFIG_FILE_PATTERN, 'system configuration')
    .replace(/Firebase:\s*Error\s*\([^)]*\)\.?/gi, '')
    .replace(/\((?:auth|firestore|storage|functions)\/[a-z0-9-]+\)/gi, '')
    .replace(/\b(?:auth|firestore|storage|functions)\/[a-z0-9-]+\b/gi, '')
    .replace(/FirebaseError:\s*/gi, '');

  cleaned = scrubThirdPartyBrands(cleaned)
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s:.,-]+|[\s:.,-]+$/g, '')
    .trim();

  if (
    !cleaned ||
    cleaned.length < 4 ||
    cleaned.length > 240 ||
    TECHNICAL_ERROR_PATTERN.test(cleaned) ||
    /^(?:error|failed|unknown)$/i.test(cleaned)
  ) {
    return fallbackMessage;
  }

  return cleaned;
}

export function sanitizeReleaseNotesText(rawNotes: unknown): string {
  if (!rawNotes) return '';
  let combined = '';
  if (typeof rawNotes === 'string') {
    combined = rawNotes;
  } else if (Array.isArray(rawNotes)) {
    combined = rawNotes
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        const ver = entry && (entry as any).version ? `HisabVeda v${String((entry as any).version).replace(/^v/i, '')}: ` : '';
        const note = entry && (entry as any).note ? String((entry as any).note) : '';
        return `${ver}${note}`;
      })
      .filter(Boolean)
      .join('\n');
  }

  let cleaned = combined
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\[([^\]]+)\]\((?:https?:\/\/[^)]+)\)/gi, '$1')
    .replace(URL_PATTERN, '')
    .replace(REPO_SLUG_PATTERN, 'HisabVeda ERP')
    .replace(/\(\s*[0-9a-f]{7,40}\s*\)/gi, '')
    .replace(COMMIT_HASH_PATTERN, '')
    .replace(/\b(?:Full Changelog|Compare|SHA-?256|Commit)\s*:?\s*$/gim, '')
    .replace(/\n{3,}/g, '\n\n');

  cleaned = scrubThirdPartyBrands(cleaned).trim();
  return cleaned;
}

export function sanitizeReleaseNoteLines(lines: string[]): string[] {
  return lines
    .map((line) => sanitizeReleaseNotesText(line).replace(/^[-*#>\s•]+/, '').trim())
    .filter((line) => line.length > 4 && !/^(?:full changelog|assets|checksums)$/i.test(line));
}
