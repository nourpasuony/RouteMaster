// lib/utils.js

/** ---------------------------
 *  Date/Time Utilities
 * --------------------------- */

/**
 * Pads a number to two digits.
 */
function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

/**
 * Parses a date-time string in local time.
 * Accepts formats like:
 *   "YYYY-MM-DD HH:MM[:SS]"
 *   "YYYY/MM/DD HH:MM"
 * @param {string} input
 * @returns {Date|null}
 */
export function parseDateTimeLocal(input) {
  if (!input || typeof input !== 'string') return null;
  const s = input.trim();

  // Primary strict match: YYYY-MM-DD HH:MM[:SS] or with /
  const m = s.match(
    /^(\d{4})[-\/]?(\d{2})[-\/]?(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (m) {
    const year = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    const day = parseInt(m[3], 10);
    const hour = parseInt(m[4], 10);
    const minute = parseInt(m[5], 10);
    const second = m[6] ? parseInt(m[6], 10) : 0;
    return new Date(year, month - 1, day, hour, minute, second, 0);
  }

  // Fallback: split on space, detect date separator
  const parts = s.split(/\s+/);
  if (parts.length >= 2) {
    const d = parts[0];
    const t = parts[1];
    const dateSep = d.includes('/') ? '/' : '-';
    const [yy, mm, dd] = d.split(dateSep).map(Number);
    const [HH, MM] = t.split(':').map(Number);
    if (yy && mm >= 1 && dd >= 1) {
      return new Date(yy, mm - 1, dd, HH || 0, MM || 0, 0, 0);
    }
  }

  return null;
}

/**
 * Formats a Date into "YYYY-MM-DD HH:MM" (local time).
 */
export function formatDateTimeLocal(date) {
  if (!(date instanceof Date)) return '';
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

/** ---------------------------
 *  Normalization Helpers
 * --------------------------- */

/**
 * Normalizes an order ID by:
 *   - trimming
 *   - uppercasing
 *   - stripping non-alphanumerics at ends
 *   - inserting dash between letters and digits
 */
export function normalizeOrderId(raw) {
  if (!raw) return '';
  let s = String(raw).trim().toUpperCase();
  s = s.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, '');
  const m = s.match(/^([A-Z]+)[\s._-]*([0-9]+)$/);
  return m ? `${m[1]}-${m[2]}` : s;
}

/**
 * Normalizes courier ID (trim + uppercase).
 */
export function normalizeCourierId(raw) {
  if (!raw) return '';
  return String(raw).trim().toUpperCase();
}

/**
 * Collapses multiple whitespace into single space and trims.
 */
export function normalizeWhitespace(s) {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Removes punctuation from a string, replacing it with spaces.
 */
export function stripPunctuation(s) {
  return s.replace(/[\.,/#!$%\^&\*;:{}=\-_`~()\[\]"]+/g, ' ');
}

/**
 * Lowercases, strips punctuation, and replaces common abbreviations for comparison.
 */
export function normalizeAddressForCompare(s) {
  if (!s) return '';
  let n = String(s).toLowerCase();
  n = n.replace(/\b(el|al)\b/g, '');
  n = n.replace(/\bst\.?\b/g, 'street');
  n = stripPunctuation(n);
  n = normalizeWhitespace(n);
  return n;
}

/** ---------------------------
 *  Fuzzy Matching
 * --------------------------- */

/**
 * Levenshtein edit distance between two strings.
 */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const dp = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0)
  );

  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }

  return dp[a.length][b.length];
}

/**
 * Similarity ratio between two strings based on normalized addresses.
 * Returns 1.0 for identical, 0.0 for completely different.
 */
export function similarityRatio(a, b) {
  const x = normalizeAddressForCompare(a);
  const y = normalizeAddressForCompare(b);
  if (x === y) return 1;
  const maxLen = Math.max(x.length, y.length) || 1;
  const dist = levenshtein(x, y);
  return 1 - dist / maxLen;
}

/** ---------------------------
 *  Tokenization
 * --------------------------- */

/**
 * Splits zone hints by '-', ',', or '|'.
 */
export function tokenizeZoneHint(s) {
  if (!s) return [];
  return String(s)
    .split(/[-,|]/)
    .map(x => x.trim())
    .filter(Boolean);
}

/**
 * Returns canonical lowercase alphanumeric tokens.
 */
export function canonicalToken(s) {
  if (!s) return '';
  return String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** ---------------------------
 *  Object Helpers
 * --------------------------- */

/**
 * Deep clones an object using JSON serialization.
 */
export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}
