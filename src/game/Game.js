import { CATEGORIES, createDeck } from '../data/cards.js';
import { shuffle } from '../utils/shuffle.js';
import { totalHandPenalty } from './Scoring.js';

export const TRACK_COUNT = 4;
export const TRACK_SLOTS = 8; // 0..7
export const DOT_SLOT = 0;
export const SCORE_SLOTS = { 3: 2, 4: 4, 5: 7, 6: 10, 7: 12 };

export function slotScore(slot) {
  return SCORE_SLOTS[slot] || 0;
}

export function emptyTracks() {
  return Array.from({ length: TRACK_COUNT }, () => Array.from({ length: TRACK_SLOTS }, () => null));
}

export function createInitialState(playerConfigs, { rng = Math.random } = {}) {
  let deck = shuffle(createDeck(), rng);
  const players = playerConfigs.map((cfg, i) => ({
    id: i,
    name: cfg.name,
    isHuman: !!cfg.isHuman,
    ai: cfg.ai || null, // { knowledge, sly, suspicious, attentive, knownIds:Set }
    hand: [],
    score: 0,
    captured: [], // arrays of cards scored
  }));

  // Deal 5 to each player.
  for (let r = 0; r < 5; r++) {
    for (const p of players) {
      if (deck.length) p.hand.push(deck.pop());
    }
  }

  // Deal 10 face up to board by matching category.
  const board = {
    [CATEGORIES.LETTER]: [],
    [CATEGORIES.PLACE]: [],
    [CATEGORIES.TIME]: [],
    [CATEGORIES.ACTIVITY]: [],
    [CATEGORIES.STATUS]: [],
  };
  let placed = 0;
  // Draw from top of deck until 10 placed on board.
  const remainder = [];
  while (deck.length && placed < 10) {
    const card = deck.pop();
    if (board[card.category]) {
      board[card.category].push(card);
      placed++;
    } else {
      remainder.push(card);
    }
  }
  deck = deck.concat(remainder);

  const state = {
    players,
    currentPlayerIndex: Math.floor(rng() * players.length),
    deck,
    board,
    tracks: emptyTracks(),
    phase: 'play', // 'play' | 'challenge' | 'gameover'
    turn: {
      handCardsPlayed: 0, // max 3
      handCardsPlayedByTrack: [0, 0, 0, 0],
      boardCardsPlayedByTrack: [0, 0, 0, 0],
      plays: [], // { type, track, slot, card, source, replacedCard }
      endedImages: [], // { track, cards, letterCard, letterSlot, score, name }
      exchanged: false,
    },
    turnHistory: [], // last completed turn summary for challenge
    lastAction: null,
    winner: null,
    log: [],
    rngSeeded: false,
  };
  state.log.push(`${state.players[state.currentPlayerIndex].name} goes first.`);
  return state;
}

export function currentPlayer(state) {
  return state.players[state.currentPlayerIndex];
}

export function isHumanTurn(state) {
  return state.phase === 'play' && currentPlayer(state).isHuman;
}

export function cloneState(state) {
  return structuredClone(state);
}

function cardById(list, cardId) {
  return list.findIndex((c) => c.id === cardId);
}

export function getTrackCards(track) {
  // returns [{slot, card}] for occupied slots in order
  const out = [];
  for (let i = 0; i < track.length; i++) {
    if (track[i]) out.push({ slot: i, card: track[i] });
  }
  return out;
}

export function trackProfileCards(track) {
  return getTrackCards(track).filter((x) => x.card.kind === 'profile').map((x) => x.card);
}

export function trackHasLetter(track) {
  return getTrackCards(track).some((x) => x.card.kind === 'letter');
}

export function imageCardCount(track) {
  return getTrackCards(track).length;
}

export function isTrackEmpty(track) {
  return track.every((c) => !c);
}

export function firstEmptySlot(track) {
  for (let i = 0; i < track.length; i++) if (!track[i]) return i;
  return -1;
}

function canPlaceOnSlot(state, trackIndex, slotIndex, card, source) {
  const track = state.tracks[trackIndex];
  if (!track) return { ok: false, reason: 'bad-track' };
  if (slotIndex < 0 || slotIndex >= TRACK_SLOTS) return { ok: false, reason: 'bad-slot' };
  const existing = track[slotIndex];
  const turn = state.turn;

  if (turn.exchanged) return { ok: false, reason: 'already-exchanged' };

  // Letter card ending an image.
  if (card.kind === 'letter') {
    // Must end an image of 3+ cards. Letter goes on next open slot or replaces? Spec:
    // "end any image of three or more cards if you can play a letter card..." 
    // "number of points in space in which your letter card was played"
    // So letter occupies a scoring slot.
    const count = imageCardCount(track);
    if (count < 3) return { ok: false, reason: 'image-too-small' };
    if (existing) return { ok: false, reason: 'slot-occupied' }; // letter ends, doesn't change
    // Letter should be placed on an empty slot (typically next). Must be a scoring slot to be meaningful
    // but spec says "end image... score = number of points in space in which your letter card was played"
    // and "A player may not end an image if it would score no points."
    if (slotScore(slotIndex) <= 0) return { ok: false, reason: 'no-points-slot' };
    // Must be contiguous-ish? Usually next open slot.
    const next = firstEmptySlot(track);
    if (slotIndex !== next) return { ok: false, reason: 'not-next-slot' };
    // If from board, must have played a hand card to that image this turn.
    if (source === 'board' && turn.handCardsPlayedByTrack[trackIndex] < 1) {
      return { ok: false, reason: 'board-card-needs-hand-card' };
    }
    // Must come from hand or board. If from hand counts toward hand limit.
    if (source === 'hand' && turn.handCardsPlayed >= 3) return { ok: false, reason: 'hand-limit' };
    return { ok: true, action: 'end-image' };
  }

  // Profile card.
  const duplicate = track.some((c, i) => c && c.kind === 'profile' && c.category === card.category && c.name === card.name && i !== slotIndex);
  if (duplicate) return { ok: false, reason: 'duplicate-card' };
  if (existing && existing.kind === 'profile' && existing.category === card.category && existing.name === card.name) {
    return { ok: false, reason: 'duplicate-card' };
  }
  if (existing) {
    // Change existing image: new card must be of same category.
    if (existing.category !== card.category) return { ok: false, reason: 'category-mismatch' };
    // Can't change a letter slot (letters aren't profile) and can't change after image ended (image would be gone).
    // Changing is allowed on any image.
  } else {
    // Placing on empty slot.
    if (isTrackEmpty(track)) {
      if (slotIndex !== DOT_SLOT) return { ok: false, reason: 'must-start-at-dot' };
    } else {
      const next = firstEmptySlot(track);
      if (slotIndex !== next) return { ok: false, reason: 'not-next-slot' };
    }
  }

  if (source === 'hand') {
    if (turn.handCardsPlayed >= 3) return { ok: false, reason: 'hand-limit' };
  } else if (source === 'board') {
    // Must have played at least one card from hand to this image, or be playing one now.
    // We enforce: board card allowed only if hand card already played to this track this turn.
    if (turn.handCardsPlayedByTrack[trackIndex] < 1) {
      return { ok: false, reason: 'board-card-needs-hand-card' };
    }
  } else {
    return { ok: false, reason: 'bad-source' };
  }

  return { ok: true, action: existing ? 'change-image' : (isTrackEmpty(track) ? 'start-image' : 'extend-image') };
}

export function validateMove(state, { cardId, source, trackIndex, slotIndex }) {
  const player = currentPlayer(state);
  let card;
  if (source === 'hand') {
    card = player.hand.find((c) => c.id === cardId);
  } else if (source === 'board') {
    card = state.board[CATEGORIES.LETTER].concat(state.board[CATEGORIES.PLACE], state.board[CATEGORIES.TIME], state.board[CATEGORIES.ACTIVITY], state.board[CATEGORIES.STATUS]).find((c) => c.id === cardId);
  }
  if (!card) return { ok: false, reason: 'card-not-found' };
  return { ...canPlaceOnSlot(state, trackIndex, slotIndex, card, source), card };
}

export function applyMove(state, { cardId, source, trackIndex, slotIndex, claimedName = null }) {
  const v = validateMove(state, { cardId, source, trackIndex, slotIndex });
  if (!v.ok) return { ok: false, reason: v.reason, state };
  const s = cloneState(state);
  const player = currentPlayer(s);
  const card = v.card;
  const track = s.tracks[trackIndex];

  // Remove card from source.
  if (source === 'hand') {
    const idx = cardById(player.hand, cardId);
    player.hand.splice(idx, 1);
    s.turn.handCardsPlayed += 1;
    s.turn.handCardsPlayedByTrack[trackIndex] += 1;
  } else {
    const arr = s.board[card.category];
    const idx = cardById(arr, cardId);
    arr.splice(idx, 1);
    s.turn.boardCardsPlayedByTrack[trackIndex] += 1;
  }

  const replacedCard = track[slotIndex] || null;
  track[slotIndex] = card;
  if (replacedCard) {
    // "Change an existing image": the new card replaces the old card and the old card is discarded.
    s.log.push(`Replaced ${replacedCard.name} (discarded).`);
  }

  const play = { type: v.action, track: trackIndex, slot: slotIndex, card, source, replacedCard, playerId: player.id };
  s.turn.plays.push(play);

  // If this ended an image (letter card placed), score it immediately.
  if (v.action === 'end-image') {
    const imageCards = getTrackCards(track).map((x) => x.card);
    const score = slotScore(slotIndex);
    const ended = {
      track: trackIndex,
      cards: imageCards,
      letterCard: card,
      letterSlot: slotIndex,
      score,
      name: claimedName || null,
      playerId: player.id,
    };
    s.turn.endedImages.push(ended);
    player.score += score;
    player.captured.push(ended);
    // Clear track for reuse; reset per-track turn counters for the new image.
    s.tracks[trackIndex] = Array.from({ length: TRACK_SLOTS }, () => null);
    s.turn.handCardsPlayedByTrack[trackIndex] = 0;
    s.turn.boardCardsPlayedByTrack[trackIndex] = 0;
    s.log.push(`${player.name} ended an image for ${score} points${claimedName ? `: ${claimedName}` : ''}.`);
  } else {
    s.log.push(`${player.name} ${v.action.replace(/-/g, ' ')} on track ${trackIndex + 1}.`);
  }

  s.lastAction = play;
  return { ok: true, reason: null, state: s, action: v.action, ended: v.action === 'end-image' };
}

export function canExchange(state) {
  const t = state.turn;
  return t.handCardsPlayed === 0 && t.plays.length === 0 && !t.exchanged;
}

export function applyExchange(state, cardIds) {
  if (!canExchange(state)) return { ok: false, reason: 'cannot-exchange', state };
  if (!cardIds || cardIds.length < 1 || cardIds.length > 3) return { ok: false, reason: 'bad-count', state };
  const s = cloneState(state);
  const player = currentPlayer(s);
  const unique = [...new Set(cardIds)];
  if (unique.length !== cardIds.length) return { ok: false, reason: 'duplicate', state };
  const cards = [];
  for (const id of unique) {
    const idx = cardById(player.hand, id);
    if (idx < 0) return { ok: false, reason: 'card-not-found', state };
    cards.push(player.hand[idx]);
  }
  // Remove from hand and place on board.
  for (const card of cards) {
    const idx = cardById(player.hand, card.id);
    player.hand.splice(idx, 1);
    s.board[card.category].push(card);
  }
  // Draw replacements.
  for (let i = 0; i < cards.length; i++) {
    if (s.deck.length) player.hand.push(s.deck.pop());
  }
  s.turn.exchanged = true;
  s.turn.plays.push({ type: 'exchange', cards, playerId: player.id });
  s.log.push(`${player.name} exchanged ${cards.length} card(s).`);
  return { ok: true, state: s };
}

export function applyDiscardToBoard(state, cardIds) {
  // Alternative to exchange if no deck? The spec says "exchange cards" as action 5.
  // We keep exchange as the normal path.
  return applyExchange(state, cardIds);
}

export function endTurn(state) {
  const s = cloneState(state);
  const player = currentPlayer(s);
  const t = s.turn;

  // Must have done something (played >=1 hand card or exchanged).
  const didSomething = t.handCardsPlayed > 0 || t.exchanged;
  if (!didSomething) return { ok: false, reason: 'must-play-or-exchange', state };

  // Replenish hand to 5 (exchange already drew replacements).
  if (!t.exchanged) {
    while (player.hand.length < 5 && s.deck.length > 0) {
      player.hand.push(s.deck.pop());
    }
    // Replenish board to 10.
    const boardCount = () => Object.values(s.board).reduce((n, arr) => n + arr.length, 0);
    while (boardCount() < 10 && s.deck.length > 0) {
      const card = s.deck.pop();
      s.board[card.category].push(card);
    }
  }

  s.turnHistory.push({
    playerId: player.id,
    playerName: player.name,
    plays: t.plays,
    endedImages: t.endedImages,
    handCardsPlayedByTrack: t.handCardsPlayedByTrack.slice(),
  });

  // Next player / endgame.
  advanceAfterTurn(s);
  return { ok: true, state: s };
}

function advanceAfterTurn(s) {
  const deckEmpty = s.deck.length === 0;
  if (deckEmpty) {
    // When deck is exhausted, each player is allowed one more turn.
    // The player who picked up the last card will be the last player.
    // We mark the round: once everyone has had a turn with empty deck, game ends.
    if (!s.finalRound) {
      s.finalRound = { turnsRemaining: s.players.length, startedBy: s.currentPlayerIndex };
    }
    s.finalRound.turnsRemaining -= 1;
    if (s.finalRound.turnsRemaining <= 0) {
      finishGame(s);
      return;
    }
  }

  s.currentPlayerIndex = (s.currentPlayerIndex + 1) % s.players.length;
  s.turn = {
    handCardsPlayed: 0,
    handCardsPlayedByTrack: [0, 0, 0, 0],
    boardCardsPlayedByTrack: [0, 0, 0, 0],
    plays: [],
    endedImages: [],
    exchanged: false,
  };
}

function finishGame(s) {
  s.phase = 'gameover';
  for (const p of s.players) {
    p.penalty = totalHandPenalty(p.hand);
    p.finalScore = p.score - p.penalty;
  }
  const max = Math.max(...s.players.map((p) => p.finalScore));
  s.winner = s.players.find((p) => p.finalScore === max) || null;
  s.log.push(`Game over. Winner: ${s.winner ? s.winner.name : 'none'}.`);
}

export function forceEndGame(state) {
  const s = cloneState(state);
  finishGame(s);
  return s;
}

export function getLegalMovesForHandCard(state, cardId) {
  // Returns list of {trackIndex, slotIndex, action} for a hand card.
  const player = currentPlayer(state);
  const card = player.hand.find((c) => c.id === cardId);
  if (!card) return [];
  const moves = [];
  for (let t = 0; t < TRACK_COUNT; t++) {
    for (let slot = 0; slot < TRACK_SLOTS; slot++) {
      const v = canPlaceOnSlot(state, t, slot, card, 'hand');
      if (v.ok) moves.push({ trackIndex: t, slotIndex: slot, action: v.action });
    }
  }
  return moves;
}

export function getLegalMovesForBoardCard(state, cardId) {
  let card = null;
  for (const arr of Object.values(state.board)) {
    card = arr.find((c) => c.id === cardId);
    if (card) break;
  }
  if (!card) return [];
  const moves = [];
  for (let t = 0; t < TRACK_COUNT; t++) {
    for (let slot = 0; slot < TRACK_SLOTS; slot++) {
      const v = canPlaceOnSlot(state, t, slot, card, 'board');
      if (v.ok) moves.push({ trackIndex: t, slotIndex: slot, action: v.action });
    }
  }
  return moves;
}

export function hasAnyLegalHandMove(state) {
  const player = currentPlayer(state);
  for (const card of player.hand) {
    if (getLegalMovesForHandCard(state, card.id).length > 0) return true;
  }
  return false;
}

export function applyChallengeOutcome(state, { trackIndex, upheld, imageSnapshot = null }) {
  // imageSnapshot: for non-ended images, snapshot { cards:[{slot,card}], name, playerId } from the turn.
  // For ended images, we handle the last ended image on that track/player turn.
  const s = cloneState(state);
  const last = s.turnHistory[s.turnHistory.length - 1];
  if (!last) return { ok: false, reason: 'no-turn', state };
  const challenged = s.players.find((p) => p.id === last.playerId);
  if (!challenged) return { ok: false, reason: 'no-player', state };

  if (upheld) {
    // Challenged player places all cards he played on that image during his last turn face up
    // in matching areas of the board and 6 points are deducted from his score.
    const playedToTrack = last.plays.filter((p) => p.track === trackIndex && p.type !== 'exchange');
    for (const play of playedToTrack) {
      // Remove the card from the track if it's still there.
      const slotCard = s.tracks[trackIndex][play.slot];
      if (slotCard && slotCard.id === play.card.id) {
        s.tracks[trackIndex][play.slot] = null;
        s.board[slotCard.category].push(slotCard);
      }
      // If it replaced a card, the replaced card was already moved to board during play - leave it.
    }
    challenged.score -= 6;
    s.log.push(`Challenge upheld against ${challenged.name}: -6 points, cards returned to board.`);
  } else {
    // Not upheld: challenged player picks up all cards in the image and scores a full 12 points.
    const track = s.tracks[trackIndex];
    const cards = getTrackCards(track).map((x) => x.card);
    if (cards.length === 0) {
      // Image may have been ended already - award 12 as bonus.
      challenged.score += 12;
      s.log.push(`Challenge failed: ${challenged.name} awarded 12 bonus points.`);
    } else {
      challenged.score += 12;
      challenged.captured.push({ track: trackIndex, cards, score: 12, name: imageSnapshot?.name || null, bonus: true });
      s.tracks[trackIndex] = Array.from({ length: TRACK_SLOTS }, () => null);
      s.log.push(`Challenge failed: ${challenged.name} scores 12 points for the image.`);
    }
  }
  return { ok: true, state: s };
}
