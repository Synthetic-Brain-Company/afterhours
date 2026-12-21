const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const URL_RE = /\bhttps?:\/\/[^\s)]+/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g;
const HANDLE_RE = /(^|\s)@[a-zA-Z0-9_]{2,30}\b/g;

/**
 * Strips common personal identifiers (emails, phone numbers, URLs, social handles)
 * before storing consented prompts or exporting comments for analysis.
 */
export function redactPii(raw: string): { text: string; redacted: boolean } {
  let out = raw;
  out = out.replace(EMAIL_RE, '[redacted-email]');
  out = out.replace(URL_RE, '[redacted-url]');
  out = out.replace(PHONE_RE, (match) => {
    const digits = match.replace(/\D/g, '');
    return digits.length >= 7 ? '[redacted-phone]' : match;
  });
  out = out.replace(HANDLE_RE, '$1[redacted-handle]');
  const trimmed = out.trim();
  return { text: trimmed, redacted: trimmed !== raw.trim() };
}
