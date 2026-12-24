/**
 * Deck definition from the spec "Deck of Cards" table.
 * Each entry defines a card template; `quantity` is how many copies go in the deck.
 *
 * Letter cards have `letters`: the set of letters they match (Wild Card matches any).
 * Profile cards have a `name` that matches a cardName in personalities.json.
 */

export const CATEGORIES = {
  ACTIVITY: 'Activity',
  LETTER: 'Letter',
  PLACE: 'Place',
  STATUS: 'Status',
  TIME: 'Time',
};

export const CATEGORY_COLORS = {
  [CATEGORIES.ACTIVITY]: '#3b82c4', // blue
  [CATEGORIES.LETTER]: '#d9534f',   // red
  [CATEGORIES.PLACE]: '#e89a3c',    // orange
  [CATEGORIES.STATUS]: '#5a9a5a',   // green
  [CATEGORIES.TIME]: '#8b5a2b',     // brown
};

export const CATEGORY_ORDER = [
  CATEGORIES.LETTER,
  CATEGORIES.PLACE,
  CATEGORIES.TIME,
  CATEGORIES.ACTIVITY,
  CATEGORIES.STATUS,
];

// Profile (non-letter) card templates.
export const PROFILE_CARDS = [
  // Activity
  { category: CATEGORIES.ACTIVITY, name: 'Army', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Aviation', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Baseball', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Biblical', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Boxing', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Business', quantity: 2 },
  { category: CATEGORIES.ACTIVITY, name: 'Classical Music', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Composer', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Explorer', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Finance', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Football', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Golf', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Government', quantity: 2 },
  { category: CATEGORIES.ACTIVITY, name: 'Head of State', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Inventor', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Law', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Literature', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Medicine', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Military', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Modern Science', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Motion Pictures', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Music', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Navy', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Outlaw-Criminal', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Painter', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Philosopher', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Poetry', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Politics', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Popular Music', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Racing', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Religion', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Show Business', quantity: 2 },
  { category: CATEGORIES.ACTIVITY, name: 'Singer', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'Sports', quantity: 1 },
  { category: CATEGORIES.ACTIVITY, name: 'TV', quantity: 2 },
  { category: CATEGORIES.ACTIVITY, name: 'Writer', quantity: 1 },
  // Place
  { category: CATEGORIES.PLACE, name: 'Africa', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'Asia', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'England', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'Europe', quantity: 2 },
  { category: CATEGORIES.PLACE, name: 'Far East', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'France', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'Germany', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'Italy', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'Latin America', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'Middle East', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'North America', quantity: 2 },
  { category: CATEGORIES.PLACE, name: 'Russia', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'South America', quantity: 1 },
  { category: CATEGORIES.PLACE, name: 'United States', quantity: 3 },
  // Status
  { category: CATEGORIES.STATUS, name: 'Dead', quantity: 3 },
  { category: CATEGORIES.STATUS, name: 'Female', quantity: 3 },
  { category: CATEGORIES.STATUS, name: 'Fictional', quantity: 2 },
  { category: CATEGORIES.STATUS, name: 'Living', quantity: 3 },
  { category: CATEGORIES.STATUS, name: 'Male', quantity: 3 },
  { category: CATEGORIES.STATUS, name: 'Nonfictional', quantity: 2 },
  // Time
  { category: CATEGORIES.TIME, name: 'Pre 17th Century', quantity: 2 },
  { category: CATEGORIES.TIME, name: '17th Century', quantity: 1 },
  { category: CATEGORIES.TIME, name: '18th Century', quantity: 1 },
  { category: CATEGORIES.TIME, name: '19th Century', quantity: 3 },
  { category: CATEGORIES.TIME, name: '20th Century', quantity: 5 },
];

// Letter cards. `display` is what's printed; `letters` are the letters it matches.
export const LETTER_CARDS = [
  { display: 'A', letters: ['A'], quantity: 1 },
  { display: 'B', letters: ['B'], quantity: 2 },
  { display: 'C', letters: ['C'], quantity: 2 },
  { display: 'D', letters: ['D'], quantity: 1 },
  { display: 'E', letters: ['E'], quantity: 1 },
  { display: 'F', letters: ['F'], quantity: 1 },
  { display: 'G', letters: ['G'], quantity: 1 },
  { display: 'H', letters: ['H'], quantity: 1 },
  { display: 'I', letters: ['I'], quantity: 1 },
  { display: 'J', letters: ['J'], quantity: 1 },
  { display: 'K', letters: ['K'], quantity: 1 },
  { display: 'M', letters: ['M'], quantity: 2 },
  { display: 'N,O', letters: ['N', 'O'], quantity: 1 },
  { display: 'P,Q', letters: ['P', 'Q'], quantity: 1 },
  { display: 'R', letters: ['R'], quantity: 1 },
  { display: 'S', letters: ['S'], quantity: 2 },
  { display: 'T', letters: ['T'], quantity: 1 },
  { display: 'U,V,W', letters: ['U', 'V', 'W'], quantity: 1 },
  { display: 'X,Y,Z', letters: ['X', 'Y', 'Z'], quantity: 1 },
  { display: 'Wild Card', letters: null, quantity: 2 }, // null = any letter
];

let nextId = 1;
export function resetCardIds() { nextId = 1; }

export function createDeck() {
  resetCardIds();
  const deck = [];
  for (const t of PROFILE_CARDS) {
    for (let i = 0; i < t.quantity; i++) {
      deck.push({ id: nextId++, kind: 'profile', category: t.category, name: t.name });
    }
  }
  for (const t of LETTER_CARDS) {
    for (let i = 0; i < t.quantity; i++) {
      deck.push({
        id: nextId++,
        kind: 'letter',
        category: CATEGORIES.LETTER,
        name: t.display,
        letters: t.letters, // null = wild
      });
    }
  }
  return deck;
}

export function letterMatches(card, letter) {
  if (card.kind !== 'letter') return false;
  if (card.letters === null) return true; // wild
  return card.letters.includes(letter.toUpperCase());
}

export function isWildLetter(card) {
  return card.kind === 'letter' && card.letters === null;
}
