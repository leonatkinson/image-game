import { soundex } from './soundex.js';

function normalizeName(name) {
  return (name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

/**
 * Returns a confidence score 0..1 for how well `input` matches a personality.
 * personality: { n, s, l1, l2 } (compact DB format)
 */
export function nameMatchScore(input, personality) {
  const a = normalizeName(input);
  const b = normalizeName(personality.n);
  if (!a || !b) return 0;
  if (a === b) return 1;

  // Also accept "last name" / "first name" alone for mononyms & famous names.
  const aParts = a.split(' ').filter(Boolean);
  const bParts = b.split(' ').filter(Boolean);
  if (aParts.length === 1 && bParts.includes(aParts[0])) return 0.95;

  // Soundex match on full name.
  const sxA = soundex(a);
  const sxB = personality.s || soundex(b);
  const soundexMatch = sxA && sxB && sxA === sxB;

  // Levenshtein distance on normalized strings.
  const dist = levenshtein(a, b);
  const maxLen = Math.max(a.length, b.length);
  const levScore = 1 - dist / maxLen;

  if (soundexMatch && levScore >= 0.6) return Math.max(0.9, levScore);
  if (soundexMatch) return 0.8;
  if (levScore >= 0.85) return levScore;
  if (dist <= 2 && maxLen >= 6) return 0.75;
  return levScore * 0.6; // weak
}

export function matchesName(input, personality, { strict = false } = {}) {
  const score = nameMatchScore(input, personality);
  return strict ? score >= 0.98 : score >= 0.8;
}
