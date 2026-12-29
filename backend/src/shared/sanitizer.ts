const SENSITIVE_KEY_PATTERN =
  /^(password|passwd|secret|token|access_?token|refresh_?token|authorization|cookie|otp|api_?key|webhook_?secret|signature|x-razorpay-signature)$/i;

const MAX_DEPTH = 6;

/**
 * Recursively redacts sensitive fields before writing objects to structured logs.
 */
export function sanitizeForLog(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }

  if (depth >= MAX_DEPTH) {
    return '[TRUNCATED]';
  }

  if (seen.has(value)) {
    return '[CIRCULAR]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForLog(item, depth + 1, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    output[key] = SENSITIVE_KEY_PATTERN.test(key)
      ? '[REDACTED]'
      : sanitizeForLog(entry, depth + 1, seen);
  }
  return output;
}

/**
 * Strips ASCII control characters from untrusted text while preserving newlines/tabs if desired.
 */
export function stripControlChars(input: string): string {
  let result = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if ((code >= 0 && code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127) {
      continue;
    }
    result += input[i];
  }
  return result.trim();
}
