export const TRACK_SCORES = [0, 0, 0, 2, 4, 7, 10, 12]; // index = slot (0-based)

export function scoreForSlot(slotIndex) {
  return TRACK_SCORES[slotIndex] ?? 0;
}

export function handPenalty(card) {
  return card.kind === 'letter' ? 2 : 1;
}

export function totalHandPenalty(hand) {
  return hand.reduce((sum, c) => sum + handPenalty(c), 0);
}
