import { matchesName } from '../utils/nameMatching.js';
import { letterMatches, isWildLetter } from '../data/cards.js';

/**
 * A personality record in compact DB format:
 * { n, d, s, l1, l2, c } where c is array of cardName IDs.
 * cardNameLookup: id -> {n, c} and cardCategoryLookup: id -> name.
 */

export function buildPersonalityIndex(db) {
  const { cardCategory, cardName, personalities } = db;
  // Map "Category:Name" -> cardNameId for quick matching.
  const nameToId = new Map();
  for (const [id, entry] of Object.entries(cardName)) {
    const cat = cardCategory[String(entry.c)];
    nameToId.set(`${cat}|${entry.n}`, Number(id));
  }
  return { cardCategory, cardName, personalities, nameToId };
}

export function profileCardIdsForImage(imageCards, index) {
  // imageCards: array of card objects placed on an image (profile cards only, not the letter)
  // Return the set of cardName IDs that this image claims.
  const ids = [];
  for (const card of imageCards) {
    if (card.kind !== 'profile') continue;
    const key = `${card.category}|${card.name}`;
    const id = index.nameToId.get(key);
    if (id != null) ids.push(id);
  }
  return ids;
}

export function personalityMatchesProfile(personality, requiredCardIds) {
  // personality.c is array of cardName IDs
  const set = new Set(personality.c);
  return requiredCardIds.every((id) => set.has(id));
}

export function personalityMatchesLetter(personality, letterCard) {
  // letterCard may be null (no ending letter played / challenge on incomplete image)
  if (!letterCard) return true;
  const l1 = personality.l1;
  if (isWildLetter(letterCard)) return !!l1;
  // Normal rule: letter must match the image's last-name initial (primary letter).
  // l2 (first-name/secondary initial) is not accepted for single-letter endings.
  return letterMatches(letterCard, l1);
}

/**
 * Find personalities matching a profile (and optional letter).
 */
export function findMatchingPersonalities(index, imageProfileCards, letterCard = null, limit = 25) {
  const required = profileCardIdsForImage(imageProfileCards, index);
  const out = [];
  for (const p of index.personalities) {
    if (!personalityMatchesProfile(p, required)) continue;
    if (!personalityMatchesLetter(p, letterCard)) continue;
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Check whether a named personality satisfies the image.
 * Returns { valid, personality, score, reason }
 */
export function adjudicateNamedChallenge(index, claimedName, imageProfileCards, letterCard = null, { strict = false } = {}) {
  const required = profileCardIdsForImage(imageProfileCards, index);
  // Find best name match among personalities that satisfy the profile.
  let best = null;
  let bestScore = 0;
  for (const p of index.personalities) {
    if (!personalityMatchesProfile(p, required)) continue;
    if (!personalityMatchesLetter(p, letterCard)) continue;
    const s = matchesName(claimedName, p, { strict }) ? 1 : 0;
    // compute score even when not a boolean match
    const ms = scoreNameMatch(claimedName, p);
    if (ms > bestScore) { bestScore = ms; best = p; }
    if (s) return { valid: true, personality: p, score: 1, reason: 'ok' };
  }

  // Maybe the name matches a real personality but the profile/letter doesn't fit.
  // Look up by name only.
  let nameOnly = null;
  let nameOnlyScore = 0;
  for (const p of index.personalities) {
    const ms = scoreNameMatch(claimedName, p);
    if (ms > nameOnlyScore) { nameOnlyScore = ms; nameOnly = p; }
  }
  if (nameOnly && nameOnlyScore >= (strict ? 0.98 : 0.8)) {
    const profileOk = personalityMatchesProfile(nameOnly, required);
    const letterOk = personalityMatchesLetter(nameOnly, letterCard);
    if (!profileOk) return { valid: false, personality: nameOnly, score: nameOnlyScore, reason: 'profile-mismatch' };
    if (!letterOk) return { valid: false, personality: nameOnly, score: nameOnlyScore, reason: 'letter-mismatch' };
  }

  // No matching personality found in DB — accept if name sounds plausible? No: DB is authority.
  // But be lenient: if we found a close name-only match above threshold, report mismatch; otherwise unknown.
  if (best && bestScore >= 0.6) {
    return { valid: false, personality: best, score: bestScore, reason: 'name-mismatch' };
  }
  return { valid: false, personality: null, score: 0, reason: 'not-found' };
}

function scoreNameMatch(input, p) {
  // inline simple scoring to avoid circular import issues; mirrors nameMatching
  const norm = (s) => (s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const a = norm(input);
  const b = norm(p.n);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const aParts = a.split(' ').filter(Boolean);
  const bParts = b.split(' ').filter(Boolean);
  if (aParts.length === 1 && bParts.includes(aParts[0])) return 0.95;
  // simple levenshtein
  const dist = lev(a, b);
  const maxLen = Math.max(a.length, b.length);
  const levScore = 1 - dist / maxLen;
  const sxMatch = p.s && p.s === soundex(a);
  if (sxMatch && levScore >= 0.6) return Math.max(0.9, levScore);
  if (sxMatch) return 0.8;
  if (levScore >= 0.85) return levScore;
  if (dist <= 2 && maxLen >= 6) return 0.75;
  return levScore * 0.6;
}

function lev(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

function soundex(name) {
  const letters = (name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
  if (!letters) return '';
  const table = { B:'1',F:'1',P:'1',V:'1',C:'2',G:'2',J:'2',K:'2',Q:'2',S:'2',X:'2',Z:'2',D:'3',T:'3',L:'4',M:'5',N:'5',R:'6' };
  const out = [letters[0]];
  let prev = table[letters[0]] || '';
  for (let i = 1; i < letters.length && out.length < 4; i++) {
    const ch = letters[i];
    if (ch === 'H' || ch === 'W') continue;
    const c = table[ch] || '';
    if (!c) { prev = ''; continue; }
    if (c !== prev) { out.push(c); prev = c; }
  }
  while (out.length < 4) out.push('0');
  return out.join('');
}
