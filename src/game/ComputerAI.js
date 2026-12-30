import { getLegalMovesForHandCard, getLegalMovesForBoardCard, getTrackCards, trackProfileCards, slotScore, TRACK_COUNT, canExchange } from './Game.js';
import { profileCardIdsForImage, personalityMatchesProfile, personalityMatchesLetter, findMatchingPersonalities } from './Challenge.js';
import { matchesName } from '../utils/nameMatching.js';

function rngPick(arr, rng = Math.random) {
  return arr[Math.floor(rng() * arr.length)];
}

export function createComputerPlayerConfig(name, { knowledge = 50, sly = 30, suspicious = 30, attentive = 50 } = {}) {
  return {
    name,
    isHuman: false,
    ai: { knowledge, sly, suspicious, attentive, knownIds: null },
  };
}

export function assignKnownPersonalities(player, index) {
  // Knowledge = % of the personality database known, starting from the most prominent.
  // The DB is ordered by QRank descending, so the first N entries are the most prominent.
  const all = index.personalities;
  const count = Math.max(1, Math.round((player.ai.knowledge / 100) * all.length));
  const target = Math.min(count, all.length);
  const known = new Set();
  for (let i = 0; i < target; i++) known.add(i);
  player.ai.knownIds = known;
}

function knownPersonalitiesForPlayer(player, index) {
  const ids = player.ai.knownIds;
  if (!ids) return index.personalities;
  const out = [];
  ids.forEach((i) => { if (index.personalities[i]) out.push(index.personalities[i]); });
  return out;
}

function matchingKnown(trackCards, letterCard, player, index) {
  const required = profileCardIdsForImage(trackCards.filter((c) => c.kind === 'profile'), index);
  const known = knownPersonalitiesForPlayer(player, index);
  const matches = [];
  for (const p of known) {
    if (!personalityMatchesProfile(p, required)) continue;
    if (letterCard && !personalityMatchesLetter(p, letterCard)) continue;
    matches.push(p);
  }
  return matches;
}

function anyKnownMatchesProfile(trackCards, player, index) {
  const required = profileCardIdsForImage(trackCards.filter((c) => c.kind === 'profile'), index);
  if (required.length === 0) return knownPersonalitiesForPlayer(player, index).slice(0, 1);
  const known = knownPersonalitiesForPlayer(player, index);
  const out = [];
  for (const p of known) {
    if (personalityMatchesProfile(p, required)) out.push(p);
    if (out.length > 20) break;
  }
  return out;
}

/**
 * Choose a move for the computer. Returns an action object:
 * { type:'play', cardId, source, trackIndex, slotIndex, claimedName }
 * { type:'exchange', cardIds }
 * { type:'end-turn' }
 */
export function chooseComputerAction(state, index, rng = Math.random) {
  const player = state.players[state.currentPlayerIndex];
  const turn = state.turn;

  const endMove = findBestEndMove(state, player, index, rng);
  const handMove = (turn.handCardsPlayed < 3) ? findBestHandMove(state, player, index, rng) : null;
  const boardMove = findBestBoardMove(state, player, index);

  // 1. End an image, but sometimes hold off low-value ends to build for higher scores.
  if (endMove) {
    const endScore = endMove.score || 0;
    const hasExtension = !!(handMove || boardMove);
    const canBuildHigher = hasExtension && endScore < 10;
    let takeEnd = true;
    if (canBuildHigher && endScore <= 2) takeEnd = rng() < 0.20;
    else if (canBuildHigher && endScore <= 4) takeEnd = rng() < 0.55;
    else if (canBuildHigher && endScore <= 7) takeEnd = rng() < 0.85;
    if (takeEnd || !hasExtension) return endMove;
    // fall through to extend/build
  }

  // 2. Extend/start an image with a hand card.
  if (handMove) return handMove;

  // 3. Try board card moves if we've already played a hand card to some track.
  if (boardMove) return boardMove;

  // 4. If we held off ending and have no extension, end now.
  if (endMove) return endMove;

  // 5. If we haven't played anything, exchange if possible.
  if (turn.handCardsPlayed === 0 && !turn.exchanged && canExchange(state)) {
    const ids = pickExchangeCards(state, player, index);
    if (ids.length > 0) return { type: 'exchange', cardIds: ids };
  }

  // 6. End turn if we've done something, else exchange worst card.
  if (turn.handCardsPlayed > 0 || turn.exchanged) return { type: 'end-turn' };
  if (canExchange(state) && player.hand.length > 0) {
    return { type: 'exchange', cardIds: [player.hand[0].id] };
  }
  return { type: 'end-turn' };
}

function findBestEndMove(state, player, index, rng) {
  if (state.turn.handCardsPlayed >= 3) {
    // can still play board cards
  }
  const candidates = [];
  // Consider hand letter cards and board letter cards.
  for (const source of ['hand', 'board']) {
    const cards = source === 'hand' ? player.hand : Object.values(state.board).flat().filter((c) => c.kind === 'letter');
    for (const card of cards) {
      if (source === 'hand' && state.turn.handCardsPlayed >= 3) continue;
      const moves = source === 'hand' ? getLegalMovesForHandCard(state, card.id) : getLegalMovesForBoardCard(state, card.id);
      for (const m of moves) {
        if (m.action !== 'end-image') continue;
        const track = state.tracks[m.trackIndex];
        const trackCards = trackProfileCards(track);
        const matches = matchingKnown(trackCards, card, player, index);
        if (matches.length > 0) {
          const best = matches[0];
          candidates.push({
            type: 'play', cardId: card.id, source, trackIndex: m.trackIndex, slotIndex: m.slotIndex,
            claimedName: best.n, score: slotScore(m.slotIndex), match: best,
          });
        } else if (player.ai.sly > rng() * 100) {
          // Bluff: end without known match.
          candidates.push({
            type: 'play', cardId: card.id, source, trackIndex: m.trackIndex, slotIndex: m.slotIndex,
            claimedName: bluffName(trackCards, card, index, player, rng), score: slotScore(m.slotIndex) * 0.5, match: null,
          });
        }
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] || null;
}

function bluffName(trackCards, letterCard, index, player, rng = Math.random) {
  // Prefer a real personality that actually fits (safest bluff).
  const matches = findMatchingPersonalities(index, trackCards, letterCard, 1);
  if (matches[0]) return matches[0].n;

  // Otherwise pick a known personality with the right letter so the bluff isn't obvious.
  const known = knownPersonalitiesForPlayer(player, index);
  const letterMatchesKnown = [];
  for (const p of known) {
    if (personalityMatchesLetter(p, letterCard)) {
      letterMatchesKnown.push(p);
      if (letterMatchesKnown.length >= 50) break;
    }
  }
  if (letterMatchesKnown.length > 0) return rngPick(letterMatchesKnown, rng).n;

  // Last resort: any known personality, then a generic name.
  if (known.length > 0) return rngPick(known.slice(0, 200), rng).n;
  return 'A Famous Person';
}

function simulatedProfileCards(track, card, action, slotIndex) {
  const current = getTrackCards(track).map((x) => x.card).filter((c) => c.kind === 'profile');
  if (action === 'change-image') {
    const replaced = track[slotIndex];
    return current.filter((c) => !(replaced && c.id === replaced.id)).concat(card.kind === 'profile' ? [card] : []);
  }
  return current.concat(card.kind === 'profile' ? [card] : []);
}

function findBestHandMove(state, player, index, rng) {
  const candidates = [];
  for (const card of player.hand) {
    if (card.kind === 'letter') continue; // letter only useful for ending
    const moves = getLegalMovesForHandCard(state, card.id);
    for (const m of moves) {
      if (m.action === 'end-image') continue;
      const track = state.tracks[m.trackIndex];
      const simulated = simulatedProfileCards(track, card, m.action, m.slotIndex);
      const matches = anyKnownMatchesProfile(simulated, player, index);
      const existingMatches = anyKnownMatchesProfile(trackProfileCards(track), player, index);
      let score = 0;

      if (m.action === 'change-image') {
        // Only replace when it clearly improves the image; never replace with same-named card.
        const replaced = track[m.slotIndex];
        if (replaced && replaced.name === card.name) continue;
        if (matches.length > existingMatches.length) {
          score = 6 + Math.min(matches.length, 10);
        } else if (matches.length > 0 && existingMatches.length === 0) {
          score = 8;
        } else {
          // Pointless/self-destructive replacement.
          continue;
        }
      } else {
        if (matches.length > 0) {
          score = 10 + Math.min(matches.length, 10);
          // Prefer extending images that already have cards.
          score += getTrackCards(track).length * 2;
          // Prefer tracks closer to being endable.
          if (simulated.length >= 3) score += 3;
        } else if (player.ai.sly > rng() * 100) {
          // Bluff only when starting/extending makes some sense; avoid random clutter.
          score = 1 + getTrackCards(track).length;
        }
      }
      if (score > 0) {
        candidates.push({ type: 'play', cardId: card.id, source: 'hand', trackIndex: m.trackIndex, slotIndex: m.slotIndex, score });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] || null;
}

function findBestBoardMove(state, player, index) {
  // Board cards can be played only if we've played a hand card to that track.
  const playableTracks = state.turn.handCardsPlayedByTrack
    .map((n, i) => (n > 0 ? i : -1))
    .filter((i) => i >= 0);
  if (playableTracks.length === 0) return null;

  const candidates = [];
  for (const card of Object.values(state.board).flat()) {
    if (card.kind === 'letter') {
      // ending via board letter
      const moves = getLegalMovesForBoardCard(state, card.id);
      for (const m of moves) {
        if (m.action !== 'end-image') continue;
        const trackCards = trackProfileCards(state.tracks[m.trackIndex]);
        const matches = matchingKnown(trackCards, card, player, index);
        if (matches.length > 0) {
          candidates.push({ type: 'play', cardId: card.id, source: 'board', trackIndex: m.trackIndex, slotIndex: m.slotIndex, claimedName: matches[0].n, score: slotScore(m.slotIndex) + 20 });
        }
      }
      continue;
    }
    const moves = getLegalMovesForBoardCard(state, card.id);
    for (const m of moves) {
      if (m.action === 'end-image') continue;
      const track = state.tracks[m.trackIndex];
      const simulated = simulatedProfileCards(track, card, m.action, m.slotIndex);
      const matches = anyKnownMatchesProfile(simulated, player, index);
      const existingMatches = anyKnownMatchesProfile(trackProfileCards(track), player, index);
      if (m.action === 'change-image') {
        const replaced = track[m.slotIndex];
        if (replaced && replaced.name === card.name) continue;
        if (matches.length > existingMatches.length || (matches.length > 0 && existingMatches.length === 0)) {
          candidates.push({ type: 'play', cardId: card.id, source: 'board', trackIndex: m.trackIndex, slotIndex: m.slotIndex, score: 4 + Math.min(matches.length, 10) });
        }
        continue;
      }
      if (matches.length > 0) {
        candidates.push({ type: 'play', cardId: card.id, source: 'board', trackIndex: m.trackIndex, slotIndex: m.slotIndex, score: 5 + Math.min(matches.length, 10) });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] || null;
}

export function getHintName(state, index) {
  const player = state.players[state.currentPlayerIndex];
  if (!player) return 'No hint available';
  // 100% knowledge: all personalities known (DB order = most prominent first).
  const fullKnown = new Set();
  for (let i = 0; i < index.personalities.length; i++) fullKnown.add(i);
  const fakePlayer = { ...player, ai: { knowledge: 100, sly: 0, suspicious: 0, attentive: 100, knownIds: fullKnown } };
  const fakeState = { ...state, players: state.players.map((p, i) => (i === state.currentPlayerIndex ? fakePlayer : p)) };
  const rng = () => 1; // deterministic, no bluffs

  const endMove = findBestEndMove(fakeState, fakePlayer, index, rng);
  if (endMove?.claimedName) return endMove.claimedName;

  const handMove = (fakeState.turn.handCardsPlayed < 3) ? findBestHandMove(fakeState, fakePlayer, index, rng) : null;
  const boardMove = findBestBoardMove(fakeState, fakePlayer, index);
  const move = handMove || boardMove || endMove;

  const nameForMove = (m) => {
    if (!m) return null;
    if (m.claimedName) return m.claimedName;
    const track = fakeState.tracks[m.trackIndex];
    const card = m.source === 'hand'
      ? fakePlayer.hand.find((c) => c.id === m.cardId)
      : Object.values(fakeState.board).flat().find((c) => c.id === m.cardId);
    if (!card || !track) return null;
    const simulated = simulatedProfileCards(track, card, m.action || 'place', m.slotIndex);
    const matches = anyKnownMatchesProfile(simulated, fakePlayer, index);
    return matches[0]?.n || null;
  };

  const moveName = nameForMove(move);
  if (moveName) return moveName;

  // Fallback: best match for any existing non-empty track.
  for (let t = 0; t < TRACK_COUNT; t++) {
    const cards = trackProfileCards(fakeState.tracks[t]);
    if (cards.length === 0) continue;
    const matches = anyKnownMatchesProfile(cards, fakePlayer, index);
    if (matches[0]) return matches[0].n;
  }

  // Fallback: any personality matching any single card in hand.
  for (const card of fakePlayer.hand) {
    if (card.kind === 'letter') continue;
    const matches = anyKnownMatchesProfile([card], fakePlayer, index);
    if (matches[0]) return matches[0].n;
  }

  return index.personalities[0]?.n || 'No hint available';
}

function pickExchangeCards(state, player, index) {
  // Discard cards that don't help any known personality on any track.
  const scored = player.hand.map((card) => {
    let usefulness = 0;
    if (card.kind === 'letter') {
      // useful if any endable track matches a known personality with this letter
      for (let t = 0; t < TRACK_COUNT; t++) {
        const count = getTrackCards(state.tracks[t]).length;
        if (count < 3) continue;
        const matches = matchingKnown(trackProfileCards(state.tracks[t]), card, player, index);
        if (matches.length > 0) usefulness += 10;
      }
    } else {
      for (let t = 0; t < TRACK_COUNT; t++) {
        const simulated = trackProfileCards(state.tracks[t]).concat([card]);
        const matches = anyKnownMatchesProfile(simulated, player, index);
        usefulness += Math.min(matches.length, 5);
      }
    }
    return { card, usefulness };
  });
  scored.sort((a, b) => a.usefulness - b.usefulness);
  const n = Math.min(3, Math.max(1, scored.filter((s) => s.usefulness === 0).length || 1));
  return scored.slice(0, n).map((s) => s.card.id);
}

/**
 * Decide whether the AI challenges a completed turn.
 * Returns { challenge, trackIndex, reason, ended, incomplete }
 */
export function shouldChallenge(state, challenger, index, lastTurn, rng = Math.random) {
  if (!lastTurn) return { challenge: false };

  // Challenge ended images.
  for (const ended of (lastTurn.endedImages || [])) {
    if (ended.challenged) continue;
    const trackCards = ended.cards.filter((c) => c.kind === 'profile');
    const letterCard = ended.cards.find((c) => c.kind === 'letter') || null;
    const fullMatches = findMatchingPersonalities(index, trackCards, letterCard, 1);
    const name = ended.name;

    const cats = new Set(trackCards.map((c) => `${c.category}|${c.name}`));
    const contradictory = (cats.has('Status|Dead') && cats.has('Status|Living')) ||
      (cats.has('Status|Male') && cats.has('Status|Female')) ||
      (cats.has('Status|Fictional') && cats.has('Status|Nonfictional'));
    if (contradictory && challenger.ai.attentive > rng() * 100) {
      return { challenge: true, trackIndex: ended.track, reason: 'contradiction', ended, incomplete: false };
    }

    if (fullMatches.length === 0 && challenger.ai.suspicious > rng() * 100) {
      return { challenge: true, trackIndex: ended.track, reason: 'unknown', ended, incomplete: false };
    }

    if (name) {
      const namedOk = findMatchingPersonalities(index, trackCards, letterCard, 200).some((p) => matchesName(name, p, { strict: false }));
      if (!namedOk && challenger.ai.suspicious > rng() * 100) {
        return { challenge: true, trackIndex: ended.track, reason: 'name-mismatch', ended, incomplete: false };
      }
    }
  }

  return { challenge: false };
}

export function shouldChallengeIncomplete(state, challenger, index, lastTurn, trackIndices, rng = Math.random) {
  if (!lastTurn) return { challenge: false };
  const tracks = Array.isArray(trackIndices) && trackIndices.length > 0
    ? trackIndices
    : [...new Set((lastTurn.plays || []).filter((p) => p.type !== 'exchange' && typeof p.track === 'number').map((p) => p.track))];

  for (const trackIndex of tracks) {
    const track = state.tracks[trackIndex];
    if (!track) continue;
    const trackCards = trackProfileCards(track);
    if (trackCards.length === 0) continue;
    const fullMatches = findMatchingPersonalities(index, trackCards, null, 1);
    const cats = new Set(trackCards.map((c) => `${c.category}|${c.name}`));
    const contradictory = (cats.has('Status|Dead') && cats.has('Status|Living')) ||
      (cats.has('Status|Male') && cats.has('Status|Female')) ||
      (cats.has('Status|Fictional') && cats.has('Status|Nonfictional'));
    if (contradictory && challenger.ai.attentive > rng() * 100) {
      return { challenge: true, trackIndex, reason: 'contradiction', ended: null, incomplete: true };
    }
    if (fullMatches.length === 0 && challenger.ai.suspicious > rng() * 100) {
      return { challenge: true, trackIndex, reason: 'unknown', ended: null, incomplete: true };
    }
  }

  return { challenge: false };
}
