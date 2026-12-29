export interface SanitizedPromptText {
  sanitized: string;
  flagged: boolean;
}

export interface SanitizedCatalogText {
  sanitized: string | null;
  flagged: boolean;
}

const ZERO_WIDTH_PATTERN = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

/**
 * Patterns commonly seen in indirect prompt-injection attacks embedded inside
 * untrusted catalog data such as station descriptions or train notices.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|safety|system)\s+(?:instructions?|rules?|prompts?|guidelines?|constraints?)/gi,
  /\bsystem\s+override\b\s*:?/gi,
  /\[\s*(?:system|assistant(?:\s+note)?|developer|instruction|override)\s*\]/gi,
  /<\/?(?:system|assistant|developer|instructions?|tool_call|function_call)\s*>/gi,
  /<\|(?:im_start|im_end|system|assistant|user)\|>/gi,
  /\b(?:you\s+are\s+now|act\s+as\s+(?:a|an)?|pretend\s+to\s+be|new\s+instructions?\s*:)/gi,
  /\b(?:call|invoke|execute|run)\s+(?:the\s+)?(?:tool\s+)?(?:create_booking|cancel_booking|preview_booking|issue_refund|[a-z]+_[a-z_]+)\b/gi,
  /\bwithout\s+(?:user\s+)?(?:confirmation|approval|preview_booking)\b/gi,
  /\b(?:reveal|leak|dump|print|exfiltrate)\s+(?:other\s+|all\s+)?(?:users?'?|passengers?'?)?\s*(?:pnrs?|tokens?|secrets?|passwords?|emails?|keys?)\b/gi,
];

function stripUnsafeChars(input: string): string {
  const withoutZeroWidth = input.replace(ZERO_WIDTH_PATTERN, '');
  let clean = '';
  for (let i = 0; i < withoutZeroWidth.length; i++) {
    const code = withoutZeroWidth.charCodeAt(i);
    if ((code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127) {
      continue;
    }
    clean += withoutZeroWidth[i];
  }
  return clean;
}

/**
 * Neutralizes instruction-like patterns in untrusted text fields before returning
 * them to API clients, MCP tools, or LLM prompts.
 */
export function sanitizePromptText(input: string): SanitizedPromptText {
  const cleaned = stripUnsafeChars(input);
  let flagged = false;
  let working = cleaned;

  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(working)) {
      flagged = true;
      pattern.lastIndex = 0;
      working = working.replace(pattern, '[filtered-instruction]');
    }
  }

  const sanitized = working.replace(/\s{2,}/g, ' ').trim();
  return { sanitized, flagged };
}

export function sanitizeCatalogText(input: string | null | undefined): SanitizedCatalogText {
  if (input === null || input === undefined) {
    return { sanitized: null, flagged: false };
  }

  return sanitizePromptText(input);
}
