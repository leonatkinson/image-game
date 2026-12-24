import { describe, it, expect } from 'vitest';
import { createInitialState, applyMove, endTurn, canExchange, applyExchange, getLegalMovesForHandCard } from '../src/game/Game.js';

function makeState() {
  return createInitialState([
    { name: 'A', isHuman: true },
    { name: 'B', isHuman: false, ai: { knowledge: 50, sly: 10, suspicious: 10, attentive: 10, knownIds: null } },
  ], { rng: () => 0.42 });
}

describe('game setup', () => {
  it('deals 5 cards each and 10 board cards', () => {
    const s = makeState();
    expect(s.players[0].hand.length).toBe(5);
    expect(s.players[1].hand.length).toBe(5);
    const boardCount = Object.values(s.board).reduce((n, a) => n + a.length, 0);
    expect(boardCount).toBe(10);
    expect(s.deck.length).toBeGreaterThan(0);
  });
});

describe('moves', () => {
  it('allows starting an image on dot with a hand card', () => {
    const s = makeState();
    // find a profile card in hand
    const card = s.players[0].hand.find(c => c.kind === 'profile');
    if (!card) return;
    const moves = getLegalMovesForHandCard(s, card.id);
    const dot = moves.find(m => m.slotIndex === 0);
    expect(dot).toBeTruthy();
    const res = applyMove(s, { cardId: card.id, source: 'hand', trackIndex: dot.trackIndex, slotIndex: 0 });
    expect(res.ok).toBe(true);
    expect(res.state.tracks[dot.trackIndex][0].id).toBe(card.id);
  });

  it('rejects ending turn with no play', () => {
    const s = makeState();
    const res = endTurn(s);
    expect(res.ok).toBe(false);
  });

  it('exchange works', () => {
    const s = makeState();
    const ids = s.players[0].hand.slice(0, 2).map(c => c.id);
    expect(canExchange(s)).toBe(true);
    const res = applyExchange(s, ids);
    expect(res.ok).toBe(true);
    expect(res.state.turn.exchanged).toBe(true);
  });
});
