import db from '../data/personalities.json';
import coverUrl from '../assets/cover.jpg';
import { CATEGORIES, CATEGORY_COLORS } from '../data/cards.js';
import {
  createInitialState, currentPlayer, isHumanTurn, applyMove, endTurn, applyExchange, canExchange,
  getLegalMovesForHandCard, getLegalMovesForBoardCard, forceEndGame,
  getTrackCards, slotScore, TRACK_SLOTS,
} from '../game/Game.js';
import { buildPersonalityIndex, findMatchingPersonalities, adjudicateNamedChallenge } from '../game/Challenge.js';
import { chooseComputerAction, assignKnownPersonalities, createComputerPlayerConfig, shouldChallenge, shouldChallengeIncomplete, getHintName } from '../game/ComputerAI.js';
import { startDrag, endDrag, allowDrop, markOver } from './DragDrop.js';

const index = buildPersonalityIndex(db);

const NONFICTIONAL_ID = (() => {
  for (const [id, entry] of Object.entries(db.cardName || {})) {
    if (entry.n === 'Nonfictional') return Number(id);
  }
  return null;
})();
const NONFICTIONAL_PEOPLE = (db.personalities || []).filter((p) => NONFICTIONAL_ID && Array.isArray(p.c) && p.c.includes(NONFICTIONAL_ID));

function randomOpponentNames(count, rng = Math.random) {
  const used = new Set();
  const out = [];
  let tries = 0;
  while (out.length < count && tries < 10000) {
    tries++;
    const p = NONFICTIONAL_PEOPLE[Math.floor(rng() * NONFICTIONAL_PEOPLE.length)];
    if (!p || !p.n) continue;
    const first = String(p.n).trim().split(/\s+/)[0].replace(/[^A-Za-z'-]/g, '');
    if (!first || first.length < 2) continue;
    const key = first.toLowerCase();
    if (used.has(key)) continue;
    used.add(key);
    out.push(first);
  }
  while (out.length < count) out.push(`Opponent ${out.length + 1}`);
  return out;
}

const SLOT_LABELS = ['●', '', '', '2', '4', '7', '10', '12'];
const TRACK_NAMES = ['Top', 'Right', 'Bottom', 'Left'];

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') node.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
  }
  for (const ch of children.flat()) {
    if (ch == null || ch === false) continue;
    node.append(ch.nodeType ? ch : document.createTextNode(String(ch)));
  }
  return node;
}

function clear(node) { node.innerHTML = ''; }

function cardEl(card, { source, small = false, draggable = false, onDragStartCb = null } = {}) {
  const cls = ['card', small ? 'small' : '', card.kind === 'letter' ? 'letter letter-card' : `profile profile-${card.category}`].filter(Boolean).join(' ');
  const node = el('div', { class: cls, title: card.kind === 'letter' ? `Letter: ${card.name}` : `${card.category}: ${card.name}` }, card.name);
  if (draggable) {
    node.draggable = true;
    node.addEventListener('dragstart', (e) => {
      startDrag(e, { cardId: card.id, source, category: card.category, kind: card.kind });
      onDragStartCb?.(card);
    });
    node.addEventListener('dragend', endDrag);
  }
  return node;
}

function modal(root, { title, body, actions }) {
  const overlay = el('div', { class: 'modal-overlay' });
  const m = el('div', { class: 'modal' },
    el('h3', {}, title),
    el('div', { class: 'modal-body' }, body),
    el('div', { class: 'modal-actions' }, ...actions.map((a) =>
      el('button', { class: `ig-btn ${a.class || ''}`, onClick: () => { overlay.remove(); a.onClick?.(); }, ...(a.disabled ? { disabled: true } : {}) }, a.label)
    )),
  );
  overlay.append(m);
  overlay.addEventListener('click', (e) => { if (e.target === overlay && actions.some(a => a.dismiss)) { overlay.remove(); actions.find(a=>a.dismiss).onClick?.(); } });
  root.append(overlay);
  return { close: () => overlay.remove(), overlay };
}

function cardsUsedList(cards) {
  return el('div', { style: { margin: '8px 0' } },
    el('div', { class: 'small muted', style: { marginBottom: '6px', fontWeight: 'bold' } }, 'Cards used:'),
    el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
      ...cards.map((c) => cardEl(c, { small: true, draggable: false })),
    ),
  );
}

function defaultOpponents(n) {
  const presets = [
    { knowledge: 1, sly: 20, suspicious: 20, attentive: 35 },
    { knowledge: 1, sly: 35, suspicious: 35, attentive: 50 },
    { knowledge: 1, sly: 45, suspicious: 45, attentive: 65 },
    { knowledge: 1, sly: 55, suspicious: 55, attentive: 80 },
    { knowledge: 1, sly: 65, suspicious: 70, attentive: 90 },
  ];
  return Array.from({ length: n }, (_, i) => ({ name: `Opponent ${i + 1}`, ...presets[Math.min(i, presets.length - 1)] }));
}

export function mountGame(root) {
  const app = {
    root,
    state: null,
    config: { playerName: 'You', opponentCount: 5, opponents: defaultOpponents(5) },
    screen: 'setup',
    exchangeMode: false,
    exchangeSelected: new Set(),
    pendingChallenge: null,
    hintUsedTurn: null,
  };
  render(app);
}

function render(app) {
  clear(app.root);
  app.root.className = 'ig-wrap';
  if (app.screen === 'setup') return renderSetup(app);
  if (app.screen === 'game') return renderGame(app);
  if (app.screen === 'results') return renderResults(app);
}

function renderSetup(app) {
  const cfg = app.config;
  const panel = el('div', { class: 'ig-panel setup-layout' },
    el('div', { class: 'setup-hero' },
      el('img', { class: 'setup-hero-img', src: coverUrl, alt: 'Image game cover' }),
      el('div', { class: 'setup-hero-overlay' },
        el('h1', { class: 'ig-title setup-hero-title' }, 'IMAGE'),
        el('p', { class: 'ig-subtitle setup-hero-subtitle' }, 'The Game of Personality Profiles'),
      ),
    ),
    el('h2', {}, 'New Game'),
    el('div', { class: 'ig-field' },
      el('label', {}, 'Your name'),
      el('input', { type: 'text', value: cfg.playerName, onInput: (e) => { cfg.playerName = e.target.value; } }),
    ),
    el('div', { class: 'ig-field' },
      el('label', {}, 'Number of computer opponents (1-5)'),
      (() => {
        const sel = el('select', { onChange: (e) => { cfg.opponentCount = Number(e.target.value); cfg.opponents = defaultOpponents(cfg.opponentCount); render(app); } });
        for (let i = 1; i <= 5; i++) sel.append(el('option', { value: String(i), ...(i === cfg.opponentCount ? { selected: true } : {}) }, String(i)));
        return sel;
      })(),
    ),
    el('div', { class: 'ig-field' },
      el('label', {}, 'Computer opponents'),
      el('div', { class: 'help' }, 'Knowledge = % of the personality database known (most prominent personalities first). Sly = willingness to bluff. Suspicious = likelihood of challenging. Attentive = likelihood of spotting contradictions.'),
      el('div', { class: 'opponent-list' }, ...cfg.opponents.map((o, i) =>
        el('div', { class: 'opponent-row' },
          el('div', { class: 'name' }, `Opponent ${i + 1}`),
          fieldNum('Knowledge %', o.knowledge, (v) => o.knowledge = v, { min: 0.1, max: 100, step: 0.1, float: true }),
          fieldNum('Sly %', o.sly, (v) => o.sly = v),
          fieldNum('Suspicious %', o.suspicious, (v) => o.suspicious = v),
          fieldNum('Attentive %', o.attentive, (v) => o.attentive = v),
        )
      )),
    ),
    el('div', { class: 'ig-row', style: { marginTop: '18px' } },
      el('button', { class: 'ig-btn', onClick: () => startGame(app) }, 'Start Game'),
    ),
  );
  app.root.append(panel);
}

function fieldNum(label, value, onChange, { min = 0, max = 100, step = 1, float = false } = {}) {
  return el('div', {},
    el('label', {}, label),
    el('input', { type: 'number', min: String(min), max: String(max), step: String(step), value: String(value), onInput: (e) => onChange(float ? clampFloat(e.target.value, min, max) : clampInt(e.target.value, min, max)) }),
  );
}
function clampInt(v, lo, hi) { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : lo; }
function clampFloat(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  const clamped = Math.max(lo, Math.min(hi, n));
  return Math.round(clamped * 10) / 10;
}

function startGame(app) {
  const cfg = app.config;
  const names = randomOpponentNames(cfg.opponents.length, Math.random);
  const playerConfigs = [
    { name: cfg.playerName?.trim() || 'You', isHuman: true },
    ...cfg.opponents.map((o, i) => createComputerPlayerConfig(names[i] || `Opponent ${i + 1}`, o)),
  ];
  const state = createInitialState(playerConfigs);
  // Assign known personalities to AI players.
  for (const p of state.players) {
    if (!p.isHuman) assignKnownPersonalities(p, index, Math.random);
  }
  app.state = state;
  app.screen = 'game';
  app.exchangeMode = false;
  app.exchangeSelected = new Set();
  app.pendingChallenge = null;
  render(app);
  maybeRunComputerTurn(app);
}

function renderGame(app) {
  const header = el('div', { class: 'ig-row', style: { justifyContent: 'space-between', marginBottom: '12px' } },
    el('div', {},
      el('h1', { class: 'ig-title', style: { fontSize: '32px' } }, 'IMAGE'),
      el('div', { class: 'muted small' }, 'The Game of Personality Profiles'),
    ),
    el('div', { class: 'ig-row' },
      el('button', { class: 'ig-btn secondary', onClick: () => { app.state = forceEndGame(app.state); app.screen = 'results'; render(app); } }, 'Concede / End Game'),
    ),
  );

  const layout = el('div', { class: 'game-layout' },
    el('div', { class: 'game-main' }, renderBoardPanel(app)),
    el('div', { class: 'game-side' },
      renderStatusPanel(app),
      renderScorePanel(app),
      renderLogPanel(app),
    ),
  );

  app.root.append(header, layout);
}

function showHint(app) {
  if (!app.state || app.hintUsedTurn === app.state.turn) return;
  app.hintUsedTurn = app.state.turn;
  const name = getHintName(app.state, index);
  modal(app.root, {
    title: 'Hint',
    body: el('div', {}, el('p', { style: { fontSize: '20px', fontWeight: 'bold', margin: '8px 0' } }, name)),
    actions: [{ label: 'OK', onClick: () => { render(app); } }],
  });
}

function renderStatusPanel(app) {
  const state = app.state;
  const player = currentPlayer(state);
  const turn = state.turn;
  const canEnd = (turn.handCardsPlayed > 0 || turn.exchanged);
  const banner = el('div', { class: 'ig-panel' },
    el('div', { class: 'status-banner' },
      el('strong', {}, player.isHuman ? 'Your turn' : `${player.name}'s turn`),
      el('div', { class: 'small muted' }, `Cards played from hand this turn: ${turn.handCardsPlayed}/3`),
    ),
    player.isHuman ? el('div', { class: 'ig-row', style: { flexWrap: 'nowrap', gap: '8px' } },
      el('button', { class: 'ig-btn', disabled: !canEnd, onClick: () => humanEndTurn(app) }, 'End Turn'),
      el('button', { class: 'ig-btn secondary', disabled: !canExchange(state) || app.exchangeMode, onClick: () => { app.exchangeMode = true; app.exchangeSelected = new Set(); render(app); } }, 'Exchange Cards'),
      el('button', { class: 'ig-btn secondary', disabled: app.hintUsedTurn === state.turn, onClick: () => showHint(app) }, 'Give Hint'),
      app.exchangeMode ? el('button', { class: 'ig-btn secondary', onClick: () => { app.exchangeMode = false; app.exchangeSelected = new Set(); render(app); } }, 'Cancel Exchange') : null,
      app.exchangeMode ? el('button', { class: 'ig-btn', disabled: app.exchangeSelected.size < 1, onClick: () => confirmExchange(app) }, `Confirm Exchange (${app.exchangeSelected.size})`) : null,
    ) : el('div', { class: 'muted small' }, 'Waiting for computer player...'),
    el('div', { class: 'help', style: { marginTop: '10px' } },
      'Drag a card from your hand or the board onto a track. Start on ●, extend to the next open slot, or drop a same-category card on an occupied slot to change it. End an image with a matching letter card on a numbered scoring slot. Board cards may only be played to an image where you already played a hand card this turn.'
    ),
  );
  return banner;
}

function renderScorePanel(app) {
  const state = app.state;
  const panel = el('div', { class: 'ig-panel' },
    el('h3', { style: { marginTop: 0 } }, 'Scores'),
    el('table', { class: 'score-table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Player'), el('th', { class: 'score' }, 'Score'), el('th', { class: 'score' }, 'Hand'))),
      el('tbody', {}, ...state.players.map((p, i) =>
        el('tr', { class: i === state.currentPlayerIndex ? 'active' : '' },
          el('td', {}, p.name + (p.isHuman ? ' (You)' : '')),
          el('td', { class: 'score' }, String(p.score)),
          el('td', { class: 'score' }, String(p.hand.length)),
        )
      )),
    ),
    el('div', { class: 'small muted', style: { marginTop: '8px' } }, `Draw pile: ${state.deck.length} cards`),
  );
  return panel;
}

function renderLogPanel(app) {
  const entries = (app.state.log || []).slice(-40).reverse();
  return el('div', { class: 'ig-panel' },
    el('h3', { style: { marginTop: 0 } }, 'Game Log'),
    el('div', { class: 'log-box' }, ...(entries.length ? entries.map((e) => el('div', { class: 'log-entry' }, e)) : [el('div', { class: 'muted' }, 'No plays yet.')])),
  );
}

function renderBoardPanel(app) {
  const state = app.state;
  const panel = el('div', { class: 'ig-panel board-panel' });
  const grid = el('div', { class: 'board-grid' });

  // Tracks: 0 top, 1 right, 2 bottom, 3 left
  grid.append(renderTrack(app, 0, 'top'));
  grid.append(renderTrack(app, 1, 'right'));
  grid.append(renderTrack(app, 2, 'bottom'));
  grid.append(renderTrack(app, 3, 'left'));

  // Center
  const center = el('div', { class: 'board-center' });
  const cats = [CATEGORIES.LETTER, CATEGORIES.PLACE, CATEGORIES.TIME, CATEGORIES.ACTIVITY, CATEGORIES.STATUS];
  for (const cat of cats) {
    const area = el('div', { class: 'board-area' },
      el('div', { class: 'board-area-title', style: { background: CATEGORY_COLORS[cat] } }, cat),
      el('div', { class: 'board-area-cards' }, ...state.board[cat].map((card) => renderBoardCard(app, card))),
    );
    center.append(area);
  }
  center.append(el('div', { class: 'deck-area', style: { gridColumn: '1 / -1' } },
    el('div', { class: 'deck-label' }, 'PROFILE DECK'),
    el('div', { class: 'deck-count' }, String(state.deck.length)),
    el('div', { class: 'deck-label' }, 'cards remaining'),
  ));
  grid.append(center);
  panel.append(grid);

  // Human hand
  panel.append(renderHand(app));
  return panel;
}

function renderTrack(app, trackIndex, position) {
  const state = app.state;
  const track = state.tracks[trackIndex];
  const slots = [];
  for (let slot = 0; slot < TRACK_SLOTS; slot++) {
    slots.push(renderSlot(app, trackIndex, slot, track[slot]));
  }
  // Visual order: top/left show dot->end left-to-right/top-to-bottom; bottom/right feel natural same order.
  return el('div', { class: `track-${position}` },
    el('div', { class: 'small muted', style: { textAlign: 'center', marginBottom: '2px' } }, TRACK_NAMES[trackIndex]),
    el('div', { class: `track ${position === 'left' || position === 'right' ? 'track-v' : 'track-h'}` }, ...slots),
  );
}

function renderSlot(app, trackIndex, slotIndex, card) {
  const label = SLOT_LABELS[slotIndex];
  const score = slotScore(slotIndex);
  const slot = el('div', { class: `slot ${slotIndex === 0 ? 'slot-dot' : ''}`, dataset: { track: String(trackIndex), slot: String(slotIndex) } },
    label ? el('span', { class: 'slot-label' }, label) : null,
    score ? el('span', { class: 'slot-score' }, String(score)) : null,
  );
  if (card) {
    slot.append(cardEl(card, { small: true, draggable: false }));
  }

  slot.addEventListener('dragover', (e) => {
    if (!isHumanTurn(app.state)) return;
    allowDrop(e);
    markOver(slot, true);
  });
  slot.addEventListener('dragleave', () => markOver(slot, false));
  slot.addEventListener('drop', (e) => {
    e.preventDefault();
    markOver(slot, false);
    onDropOnSlot(app, trackIndex, slotIndex, e);
  });
  return slot;
}

function renderBoardCard(app, card) {
  const draggable = isHumanTurn(app.state) && !app.exchangeMode;
  return cardEl(card, { source: 'board', small: true, draggable });
}

function renderHand(app) {
  const state = app.state;
  const human = state.players.find((p) => p.isHuman);
  const hand = human ? human.hand : [];
  const area = el('div', { class: 'hand-area' },
    el('div', { class: 'hand-title' }, app.exchangeMode ? 'Your Hand (click cards to exchange, then Confirm Exchange)' : 'Your Hand'),
    el('div', { class: 'hand-cards' }, ...hand.map((card) => {
      const node = cardEl(card, { source: 'hand', draggable: isHumanTurn(state) && !app.exchangeMode });
      if (app.exchangeMode) {
        node.style.outline = app.exchangeSelected.has(card.id) ? '3px solid #b89a3a' : 'none';
        node.style.cursor = 'pointer';
        node.draggable = false;
        node.addEventListener('click', () => {
          if (app.exchangeSelected.has(card.id)) app.exchangeSelected.delete(card.id);
          else if (app.exchangeSelected.size < 3) app.exchangeSelected.add(card.id);
          render(app);
        });
      }
      return node;
    })),
  );
  return area;
}

function onDropOnSlot(app, trackIndex, slotIndex, e) {
  if (!isHumanTurn(app.state)) return;
  const raw = e.dataTransfer?.getData('text/plain');
  const cardId = Number(raw);
  if (!cardId) return;
  const human = app.state.players.find((p) => p.isHuman);
  let source = null;
  let card = human.hand.find((c) => c.id === cardId);
  if (card) source = 'hand';
  else {
    for (const arr of Object.values(app.state.board)) {
      const found = arr.find((c) => c.id === cardId);
      if (found) { card = found; source = 'board'; break; }
    }
  }
  if (!card || !source) return;

  const legal = source === 'hand' ? getLegalMovesForHandCard(app.state, cardId) : getLegalMovesForBoardCard(app.state, cardId);
  const match = legal.find((m) => m.trackIndex === trackIndex && m.slotIndex === slotIndex);
  if (!match) {
    const reason = explainIllegal(app.state, card, source, trackIndex, slotIndex);
    modal(app.root, { title: 'Illegal Move', body: el('p', {}, reason), actions: [{ label: 'OK', class: 'secondary', dismiss: true }] });
    return;
  }

  if (match.action === 'end-image') {
    promptForName(app, card, source, trackIndex, slotIndex);
  } else {
    const result = applyMove(app.state, { cardId, source, trackIndex, slotIndex });
    if (!result.ok) {
      modal(app.root, { title: 'Illegal Move', body: el('p', {}, result.reason), actions: [{ label: 'OK', class: 'secondary', dismiss: true }] });
      return;
    }
    app.state = result.state;
    render(app);
  }
}

function explainIllegal(state, card, source, trackIndex, slotIndex) {
  const turn = state.turn;
  if (turn.exchanged) return 'You already exchanged cards this turn.';
  if (source === 'hand' && turn.handCardsPlayed >= 3) return 'You can play at most 3 cards from your hand in a turn.';
  if (source === 'board' && turn.handCardsPlayedByTrack[trackIndex] < 1) return 'You must play a card from your hand to this image before playing board cards to it.';
  const track = state.tracks[trackIndex];
  const occupied = track.filter(Boolean).length;
  if (card.kind === 'letter') {
    if (occupied < 3) return 'An image must have at least 3 cards before it can be ended with a letter.';
    if (slotScore(slotIndex) <= 0) return 'A letter card must be placed on a scoring slot (2, 4, 7, 10, or 12).';
    return 'That letter card cannot be placed there. The letter must go on the next open scoring slot.';
  }
  const duplicate = track.some((c) => c && c.kind === 'profile' && c.category === card.category && c.name === card.name);
  if (duplicate) return `This image already contains ${card.name}. Duplicate cards are not allowed in the same profile.`;
  if (occupied === 0 && slotIndex !== 0) return 'Start a new image by placing the first card on the dot (●) space.';
  const existing = track[slotIndex];
  if (existing) {
    if (existing.category !== card.category) return `You can only change a card with the same category (${existing.category}).`;
  } else {
    const next = track.findIndex((c) => !c);
    if (slotIndex !== next) return 'Cards must be placed on the next open space in the image.';
  }
  return 'That move is not allowed by the game rules.';
}

function promptForName(app, card, source, trackIndex, slotIndex) {
  const input = el('input', { type: 'text', placeholder: 'e.g. Albert Einstein' });
  modal(app.root, {
    title: 'End the Image',
    body: el('div', {},
      el('p', {}, 'Name the personality this image represents:'),
      input,
      el('p', { class: 'small muted', style: { marginTop: '8px' } }, 'You can be challenged after your turn. The name is matched against the personality database.'),
    ),
    actions: [
      { label: 'Cancel', class: 'secondary', dismiss: true },
      { label: 'End Image', onClick: () => {
        const name = input.value.trim();
        if (!name) { promptForName(app, card, source, trackIndex, slotIndex); return; }
        const result = applyMove(app.state, { cardId: card.id, source, trackIndex, slotIndex, claimedName: name });
        if (!result.ok) {
          modal(app.root, { title: 'Illegal Move', body: el('p', {}, result.reason), actions: [{ label: 'OK', class: 'secondary', dismiss: true }] });
          return;
        }
        app.state = result.state;
        render(app);
      } },
    ],
  });
  setTimeout(() => input.focus(), 50);
}

function confirmExchange(app) {
  const ids = [...app.exchangeSelected];
  const res = applyExchange(app.state, ids);
  if (!res.ok) {
    modal(app.root, { title: 'Exchange Failed', body: el('p', {}, res.reason), actions: [{ label: 'OK', class: 'secondary', dismiss: true }] });
    return;
  }
  app.state = res.state;
  app.exchangeMode = false;
  app.exchangeSelected = new Set();
  // Exchange constitutes turn; end it.
  const ended = endTurn(app.state);
  if (ended.ok) app.state = ended.state;
  render(app);
  maybeRunComputerTurn(app);
}

function humanEndTurn(app) {
  const res = endTurn(app.state);
  if (!res.ok) {
    modal(app.root, { title: 'Cannot End Turn', body: el('p', {}, humanEndTurnReason(res.reason)), actions: [{ label: 'OK', class: 'secondary', dismiss: true }] });
    return;
  }
  app.state = res.state;
  render(app);
  // Computer players may challenge the human's turn.
  const last = app.state.turnHistory[app.state.turnHistory.length - 1];
  runChallengeRound(app, last, () => {
    if (app.state.phase === 'gameover') { app.screen = 'results'; render(app); return; }
    maybeRunComputerTurn(app);
  });
}

function humanEndTurnReason(reason) {
  if (reason === 'must-play-or-exchange') return 'You must play at least one card from your hand, or exchange cards.';
  return reason;
}

function promptHumanChallengeForEndedImage(app, ended, onDecline, onResolved) {
  const playerName = app.state.players.find((p) => p.id === ended.playerId)?.name || 'Opponent';
  const claim = ended.name || '';
  const body = el('div', {},
    el('p', {}, `${playerName} completed an image${claim ? ` claiming "${claim}"` : ''}.`),
    cardsUsedList(ended.cards || []),
    el('p', { class: 'small muted' }, 'You may challenge now. If you do not challenge, the next player gets a chance.'),
  );
  modal(app.root, {
    title: 'Challenge?',
    body,
    actions: [
      { label: 'Do Not Challenge', class: 'secondary', onClick: () => { render(app); onDecline(); } },
      { label: 'Challenge', class: 'danger', onClick: () => {
        resolveHumanChallengeForEndedImage(app, ended, onResolved);
      } },
    ],
  });
}

function runChallengeRoundForEndedImage(app, ended, done) {
  if (!ended || ended.challenged || ended.challengeOffered) return done();
  if (app.state.phase === 'gameover') { app.screen = 'results'; render(app); return; }
  const finish = () => { ended.challengeOffered = true; done(); };
  const players = app.state.players;
  const start = (players.findIndex((p) => p.id === ended.playerId) + 1) % players.length;
  const order = [];
  for (let i = 0; i < players.length; i++) {
    const p = players[(start + i) % players.length];
    if (p.id !== ended.playerId) order.push(p);
  }

  const tryNext = (idx) => {
    if (ended.challenged) return finish();
    if (idx >= order.length) return finish(); // everyone passed
    if (app.state.phase === 'gameover') { app.screen = 'results'; render(app); return; }
    const challenger = order[idx];
    if (challenger.isHuman) {
      return promptHumanChallengeForEndedImage(app, ended, () => tryNext(idx + 1), () => { ended.challenged = true; finish(); });
    }

    const lastTurnLike = { playerId: ended.playerId, playerName: players.find(p=>p.id===ended.playerId)?.name || '', endedImages: [ended], plays: [] };
    const decision = shouldChallenge(app.state, challenger, index, lastTurnLike, Math.random);
    if (decision && decision.challenge) {
      ended.challenged = true;
      return resolveComputerChallengeEnded(app, { challenger, lastTurn: lastTurnLike, ended, reason: decision.reason }, finish);
    }
    return tryNext(idx + 1);
  };

  tryNext(0);
}

function runChallengeRound(app, lastTurn, done) {
  if (!lastTurn) return done();
  if (app.state.phase === 'gameover') { app.screen = 'results'; render(app); return; }
  const hasPlays = (lastTurn.plays || []).some((p) => p.type !== 'exchange');
  if (!hasPlays) return done();

  // End-of-turn challenge round is only for incomplete images.
  // Completed images are challenged immediately at completion time.
  const incompleteTracks = [...new Set((lastTurn.plays || [])
    .filter((p) => p.type !== 'exchange' && typeof p.track === 'number')
    .map((p) => p.track))]
    .filter((ti) => {
      const track = app.state.tracks[ti];
      if (!track) return false;
      const cards = getTrackCards(track);
      return cards.length > 0 && !cards.some((x) => x.card.kind === 'letter'); // incomplete (no ending letter)
    });
  if (incompleteTracks.length === 0) return done();

  const players = app.state.players;
  const start = (players.findIndex((p) => p.id === lastTurn.playerId) + 1) % players.length;
  const order = [];
  for (let i = 0; i < players.length; i++) {
    const p = players[(start + i) % players.length];
    if (p.id !== lastTurn.playerId) order.push(p);
  }

  const tryNext = (idx) => {
    if (idx >= order.length) return done();
    if (app.state.phase === 'gameover') { app.screen = 'results'; render(app); return; }
    const challenger = order[idx];

    if (challenger.isHuman) {
      return promptHumanChallengeOpportunity(app, lastTurn, incompleteTracks, () => tryNext(idx + 1), done);
    }

    const decision = shouldChallengeIncomplete(app.state, challenger, index, lastTurn, incompleteTracks, Math.random);
    if (decision && decision.challenge) {
      return resolveComputerChallengeIncomplete(app, { challenger, lastTurn, trackIndex: decision.trackIndex, reason: decision.reason }, done);
    }
    return tryNext(idx + 1);
  };

  tryNext(0);
}

function challengeReasonText(reason) {
  if (reason === 'contradiction') return 'The image contains contradictory cards.';
  if (reason === 'unknown') return 'No matching personality was found for this image.';
  if (reason === 'name-mismatch') return 'The name does not match a personality that fits this image.';
  if (reason === 'profile-mismatch') return 'The named personality does not match the cards on this image.';
  if (reason === 'letter-mismatch') return 'The named personality does not match the ending letter.';
  if (reason === 'not-found') return 'No matching personality was found in the database.';
  return 'The name does not match the image.';
}

function resolveComputerChallengeEnded(app, { challenger, lastTurn, ended, reason }, done) {
  const trackCards = ended.cards.filter((c) => c.kind === 'profile');
  const letterCard = ended.cards.find((c) => c.kind === 'letter') || null;
  const claim = ended.name || '';
  const adjudication = adjudicateNamedChallenge(index, claim, trackCards, letterCard, { strict: false });
  const upheld = !adjudication.valid;
  applyEndedImageChallengeOutcome(app, ended, upheld);

  const body = el('div', {},
    el('p', {}, `${challenger.name} challenges ${lastTurn.playerName}'s image${claim ? ` ("${claim}")` : ''}!`),
    cardsUsedList(ended.cards || []),
    el('p', {}, `Reason: ${challengeReasonText(adjudication.reason || reason)}`),
    el('p', { style: { fontWeight: 'bold', color: upheld ? 'var(--bad)' : 'var(--good)' } },
      upheld ? 'Challenge upheld. The play is invalid (-6 points; cards returned to board).' : 'Challenge fails. The image stands (12 points).'),
    adjudication.personality ? el('p', { class: 'small muted' }, `Closest DB match: ${adjudication.personality.n} (${adjudication.personality.d || 'no description'})`) : null,
  );
  modal(app.root, {
    title: 'Challenge!',
    body,
    actions: [{ label: 'Continue', onClick: () => { render(app); done(); } }],
  });
}

function resolveComputerChallengeIncomplete(app, { challenger, lastTurn, trackIndex, reason }, done) {
  const track = app.state.tracks[trackIndex];
  const trackCards = getTrackCards(track).map((x) => x.card);
  const profileCards = trackCards.filter((c) => c.kind === 'profile');
  if (trackCards.length === 0) { done(); return; }

  const challengedPlayer = app.state.players.find((p) => p.id === lastTurn.playerId);

  // Computer-vs-computer: challenged computer must offer a name (auto), then adjudicate.
  if (!challengedPlayer || !challengedPlayer.isHuman) {
    const matches = findMatchingPersonalities(index, profileCards, null, 1);
    const offer = matches[0] || null;
    const upheld = !offer;
    applyIncompleteChallengeOutcome(app, { trackIndex, lastTurn, upheld, named: offer?.n || '' });
    modal(app.root, {
      title: 'Challenge (Incomplete Image)',
      body: el('div', {},
        el('p', {}, `${challenger.name} challenges ${lastTurn.playerName}'s incomplete image.`),
        cardsUsedList(trackCards),
        el('p', {}, reason === 'contradiction' ? 'Reason: the image contains contradictory cards.' : 'Reason: no matching personality was found.'),
        el('p', {}, upheld
          ? `${lastTurn.playerName} could not name a matching personality.`
          : `${lastTurn.playerName} names "${offer.n}".`),
        offer ? el('p', { class: 'small muted' }, `DB match: ${offer.n}${offer.d ? ` — ${offer.d}` : ''}`) : null,
        el('p', { style: { fontWeight: 'bold', color: upheld ? 'var(--bad)' : 'var(--good)' } },
          upheld ? `Challenge upheld: ${lastTurn.playerName} loses 6 points; cards returned to board.` : `Challenge fails: ${lastTurn.playerName} scores 12 points and picks up the image.`),
      ),
      actions: [{ label: 'Continue', onClick: () => { render(app); done(); } }],
    });
    return;
  }

  // Human was challenged: human must name a matching personality.
  const input = el('input', { type: 'text', placeholder: 'Name a matching personality' });
  const body = el('div', {},
    el('p', {}, `${challenger.name} challenges your incomplete image!`),
    cardsUsedList(trackCards),
    el('p', {}, reason === 'contradiction' ? 'Reason: the image contains contradictory cards.' : 'Reason: no matching personality was found.'),
    el('p', {}, 'Name a personality that matches this incomplete set of categories:'),
    input,
  );
  modal(app.root, {
    title: 'Challenge (Incomplete Image)',
    body,
    actions: [
      { label: 'Concede Challenge', class: 'danger', onClick: () => {
        applyIncompleteChallengeOutcome(app, { trackIndex, lastTurn, upheld: true, named: '' });
        modal(app.root, {
          title: 'Challenge Upheld',
          body: el('div', {}, el('p', {}, 'You conceded the challenge. -6 points; cards you played to that image return to the board.')),
          actions: [{ label: 'Continue', onClick: () => { render(app); done(); } }],
        });
      } },
      { label: 'Submit Name', onClick: () => {
        const name = input.value.trim();
        if (!name) { input.focus(); return; }
        const adjudication = adjudicateNamedChallenge(index, name, profileCards, null, { strict: false });
        const upheld = !adjudication.valid;
        applyIncompleteChallengeOutcome(app, { trackIndex, lastTurn, upheld, named: name });
        modal(app.root, {
          title: upheld ? 'Challenge Upheld' : 'Challenge Failed',
          body: el('div', {},
            el('p', {}, upheld ? `"${name}" does not match this image.` : `"${name}" matches this image.`),
            cardsUsedList(trackCards),
            adjudication.personality ? el('p', {}, `DB match: ${adjudication.personality.n}${adjudication.personality.d ? ` — ${adjudication.personality.d}` : ''}`) : null,
            el('p', { class: 'small muted' }, `Reason: ${challengeReasonText(adjudication.reason)}`),
            el('p', { style: { fontWeight: 'bold' } }, upheld ? 'You lose 6 points and the cards you played to that image return to the board.' : 'You score 12 points and pick up the image cards.'),
          ),
          actions: [{ label: 'Continue', onClick: () => { render(app); done(); } }],
        });
      } },
    ],
  });
  setTimeout(() => input.focus(), 50);
}



function maybeRunComputerTurn(app) {
  if (app.state.phase === 'gameover') { app.screen = 'results'; render(app); return; }
  if (isHumanTurn(app.state)) { render(app); return; }
  render(app);
  setTimeout(() => runComputerStep(app), 450);
}

function runComputerStep(app) {
  const state = app.state;
  if (state.phase === 'gameover') { app.screen = 'results'; render(app); return; }
  const player = currentPlayer(state);
  if (player.isHuman) { render(app); return; }

  const action = chooseComputerAction(state, index, Math.random);
  if (!action || action.type === 'end-turn') {
    const res = endTurn(state);
    if (res.ok) {
      app.state = res.state;
      render(app);
      runChallengeRound(app, app.state.turnHistory[app.state.turnHistory.length - 1], () => { maybeRunComputerTurn(app); });
      return;
    }
    // If cannot end turn (no play), try exchange.
    if (canExchange(state) && player.hand.length > 0) {
      const ex = applyExchange(state, [player.hand[0].id]);
      if (ex.ok) {
        app.state = ex.state;
        const ended = endTurn(app.state);
        if (ended.ok) app.state = ended.state;
        render(app);
        runChallengeRound(app, app.state.turnHistory[app.state.turnHistory.length - 1], () => { maybeRunComputerTurn(app); });
        return;
      }
    }
    // Force end game as safety.
    app.state = forceEndGame(state);
    app.screen = 'results';
    render(app);
    return;
  }

  if (action.type === 'exchange') {
    const ex = applyExchange(state, action.cardIds);
    if (ex.ok) {
      app.state = ex.state;
      const ended = endTurn(app.state);
      if (ended.ok) app.state = ended.state;
      render(app);
      runChallengeRound(app, app.state.turnHistory[app.state.turnHistory.length - 1], () => { maybeRunComputerTurn(app); });
      return;
    }
    // fallback
    const ended = endTurn(app.state);
    if (ended.ok) app.state = ended.state;
    render(app);
    runChallengeRound(app, app.state.turnHistory[app.state.turnHistory.length - 1], () => { maybeRunComputerTurn(app); });
    return;
  }

  if (action.type === 'play') {
    const res = applyMove(state, { cardId: action.cardId, source: action.source, trackIndex: action.trackIndex, slotIndex: action.slotIndex, claimedName: action.claimedName || null });
    if (res.ok) {
      app.state = res.state;
      render(app);
      if (res.ended) {
        const ended = app.state.turn.endedImages[app.state.turn.endedImages.length - 1];
        if (ended) {
          runChallengeRoundForEndedImage(app, ended, () => {
            if (app.state.phase === 'gameover') { app.screen = 'results'; render(app); return; }
            // After challenge round, let the computer continue its turn.
            setTimeout(() => runComputerStep(app), 400);
          });
          return;
        }
      }
      setTimeout(() => runComputerStep(app), 400);
      return;
    }
    // move failed; try to end turn or force.
    if (state.turn.handCardsPlayed > 0 || state.turn.exchanged) {
      const ended = endTurn(state);
      if (ended.ok) { app.state = ended.state; render(app); runChallengeRound(app, app.state.turnHistory[app.state.turnHistory.length - 1], () => { maybeRunComputerTurn(app); }); return; }
    }
    if (canExchange(state) && player.hand.length > 0) {
      const ex = applyExchange(state, [player.hand[0].id]);
      if (ex.ok) { app.state = ex.state; const ended = endTurn(app.state); if (ended.ok) app.state = ended.state; render(app); runChallengeRound(app, app.state.turnHistory[app.state.turnHistory.length - 1], () => { maybeRunComputerTurn(app); }); return; }
    }
    app.state = forceEndGame(state);
    app.screen = 'results';
    render(app);
  }
}

function resolveHumanChallengeForEndedImage(app, ended, done) {
  const trackCards = (ended.cards || []).filter((c) => c.kind === 'profile');
  const letterCard = (ended.cards || []).find((c) => c.kind === 'letter') || null;
  const claim = ended.name || '';
  const adjudication = adjudicateNamedChallenge(index, claim, trackCards, letterCard, { strict: false });
  const upheld = !adjudication.valid;
  applyEndedImageChallengeOutcome(app, ended, upheld);
  ended.challenged = true;
  modal(app.root, {
    title: upheld ? 'Challenge Upheld' : 'Challenge Failed',
    body: el('div', {},
      el('p', {}, upheld ? `The image${claim ? ` "${claim}"` : ''} was not valid.` : `The image${claim ? ` "${claim}"` : ''} is valid.`),
      cardsUsedList(ended.cards || []),
      adjudication.personality ? el('p', {}, `DB match: ${adjudication.personality.n}${adjudication.personality.d ? ` — ${adjudication.personality.d}` : ''}`) : el('p', {}, 'No matching personality found in the database.'),
      el('p', { class: 'small muted' }, `Reason: ${challengeReasonText(adjudication.reason)}`),
      el('p', { style: { fontWeight: 'bold' } }, upheld ? 'Challenge upheld: -6 points; cards returned to board.' : 'Challenge failed: image stands (12 points).'),
    ),
    actions: [{ label: 'Continue', onClick: () => { render(app); done(); } }],
  });
}

function applyEndedImageChallengeOutcome(app, ended, upheld) {
  const state = app.state;
  const challenged = state.players.find((p) => p.id === ended.playerId);
  if (!challenged) return;
  if (upheld) {
    challenged.score -= ended.score;
    challenged.score -= 6;
    for (const card of (ended.cards || [])) {
      state.board[card.category].push(card);
    }
    challenged.captured = challenged.captured.filter((c) => c !== ended);
    state.turn.endedImages = (state.turn.endedImages || []).filter((c) => c !== ended);
    state.log.push(`Challenge upheld: ${challenged.name} loses ${ended.score + 6} points total; cards returned to board.`);
  } else {
    const bonus = 12 - ended.score;
    challenged.score += bonus;
    ended.score = 12;
    ended.bonus = true;
    state.log.push(`Challenge failed: ${challenged.name} receives 12 points for the image.`);
  }
}

function applyIncompleteChallengeOutcome(app, { trackIndex, lastTurn, upheld, named }) {
  const state = app.state;
  const challenged = state.players.find((p) => p.id === lastTurn.playerId);
  if (!challenged) return;
  const track = state.tracks[trackIndex];
  if (!track) return;

  if (upheld) {
    // Return all cards played by the challenged player on that image during their last turn to the board.
    const playedToTrack = (lastTurn.plays || []).filter((p) => p.track === trackIndex && p.type !== 'exchange' && p.playerId === lastTurn.playerId);
    for (const play of playedToTrack) {
      const slotCard = track[play.slot];
      if (slotCard && slotCard.id === play.card.id) {
        track[play.slot] = null;
        state.board[slotCard.category].push(slotCard);
      }
    }
    challenged.score -= 6;
    state.log.push(`Challenge upheld: ${challenged.name} loses 6 points${named ? ` (claimed "${named}")` : ''}; played cards returned to board.`);
  } else {
    // Challenged player picks up all cards in the image and scores a full 12 points.
    const cards = track.filter(Boolean);
    if (cards.length > 0) {
      challenged.score += 12;
      challenged.captured.push({ track: trackIndex, cards, score: 12, name: named || null, bonus: true, incomplete: true });
      state.tracks[trackIndex] = Array.from({ length: TRACK_SLOTS }, () => null);
    } else {
      challenged.score += 12;
    }
    state.log.push(`Challenge failed: ${challenged.name} names "${named}" and scores 12 points for the image.`);
  }
}

function promptHumanChallengeOpportunity(app, lastTurn, incompleteTracks, onDecline, onResolved) {
  const hasPlays = (lastTurn.plays || []).some((p) => p.type !== 'exchange');
  if (!hasPlays || !incompleteTracks || incompleteTracks.length === 0) return onDecline();

  const body = el('div', {},
    el('p', {}, `${lastTurn.playerName} completed their turn.`),
    el('p', {}, incompleteTracks.length === 1
      ? 'They left an incomplete image on the board.'
      : `They placed cards on ${incompleteTracks.length} incomplete images.`),
    el('p', { class: 'small muted' }, 'You may challenge an incomplete image now. If you do not challenge, the next player gets a chance.'),
  );
  modal(app.root, {
    title: 'Challenge?',
    body,
    actions: [
      { label: 'Do Not Challenge', class: 'secondary', onClick: () => { render(app); onDecline(); } },
      { label: 'Challenge', class: 'danger', onClick: () => {
        offerHumanChallengeIncomplete(app, lastTurn, incompleteTracks, onDecline, onResolved);
      } },
    ],
  });
}

function offerHumanChallengeIncomplete(app, lastTurn, incompleteTracks, onDecline, onResolved) {
  const playedTracks = (Array.isArray(incompleteTracks) ? incompleteTracks : [...new Set((lastTurn.plays || []).filter((p) => p.type !== 'exchange' && typeof p.track === 'number').map((p) => p.track))])
    .filter((ti) => getTrackCards(app.state.tracks[ti]).length > 0);
  if (playedTracks.length === 0) {
    modal(app.root, { title: 'Challenge', body: el('p', {}, 'No incomplete image is available to challenge.'), actions: [{ label: 'OK', class: 'secondary', onClick: () => { render(app); onDecline(); } }] });
    return;
  }

  const body = el('div', {},
    el('p', {}, playedTracks.length === 1
      ? `Challenge this incomplete image from ${lastTurn.playerName}'s turn?`
      : `Select which incomplete image from ${lastTurn.playerName}'s turn to challenge:`),
    ...playedTracks.map((ti) => {
      const cards = getTrackCards(app.state.tracks[ti]).map((x) => x.card);
      return el('div', { style: { border: '1px solid var(--line)', borderRadius: '8px', padding: '8px', margin: '8px 0' } },
        el('div', { style: { fontWeight: 'bold', marginBottom: '6px' } }, `Track ${ti + 1} (${TRACK_NAMES[ti]})`),
        cardsUsedList(cards),
        el('button', { class: 'ig-btn danger', onClick: () => {
          // close this modal by removing its overlay
          const overlay = app.root.querySelector('.modal-overlay:last-child');
          if (overlay) overlay.remove();
          resolveHumanChallengeIncomplete(app, lastTurn, ti, onResolved);
        } }, `Challenge ${TRACK_NAMES[ti]}`),
      );
    }),
  );

  modal(app.root, {
    title: 'Challenge Incomplete Image',
    body,
    actions: [{ label: 'Cancel', class: 'secondary', onClick: () => { render(app); onDecline(); } }],
  });
}

function resolveHumanChallengeIncomplete(app, lastTurn, trackIndex, onResolved) {
  const track = app.state.tracks[trackIndex];
  const trackCards = getTrackCards(track).map((x) => x.card);
  const profileCards = trackCards.filter((c) => c.kind === 'profile');

  // Challenged player (computer) must offer a personality that matches the incomplete set.
  const matches = findMatchingPersonalities(index, profileCards, null, 1);
  const computerOffer = matches[0] || null;
  const upheld = !computerOffer;

  applyIncompleteChallengeOutcome(app, { trackIndex, lastTurn, upheld, named: computerOffer?.n || '' });

  modal(app.root, {
    title: upheld ? 'Challenge Upheld' : 'Challenge Failed',
    body: el('div', {},
      el('p', {}, upheld
        ? `${lastTurn.playerName} could not name a matching personality for this image.`
        : `${lastTurn.playerName} names "${computerOffer.n}" — a valid match.`),
      cardsUsedList(trackCards),
      computerOffer ? el('p', {}, `DB match: ${computerOffer.n}${computerOffer.d ? ` — ${computerOffer.d}` : ''}`) : el('p', {}, 'No matching personality found in the database.'),
      el('p', { style: { fontWeight: 'bold' } }, upheld ? `${lastTurn.playerName} loses 6 points; cards played to that image this turn return to the board.` : `${lastTurn.playerName} scores 12 points and picks up the image cards.`),
    ),
    actions: [{ label: 'Continue', onClick: () => { render(app); onResolved(); } }],
  });
}

function resolveHumanChallenge(app, lastTurn, ended, onResolved) {
  const trackCards = (ended.cards || []).filter((c) => c.kind === 'profile');
  const letterCard = (ended.cards || []).find((c) => c.kind === 'letter') || null;
  const claim = ended.name || '';
  const adjudication = adjudicateNamedChallenge(index, claim, trackCards, letterCard, { strict: false });
  const upheld = !adjudication.valid;
  applyEndedImageChallengeOutcome(app, ended, upheld);
  ended.challenged = true;
  modal(app.root, {
    title: upheld ? 'Challenge Upheld' : 'Challenge Failed',
    body: el('div', {},
      el('p', {}, upheld ? `The image${claim ? ` "${claim}"` : ''} was not valid.` : `The image${claim ? ` "${claim}"` : ''} is valid.`),
      cardsUsedList(ended.cards || []),
      adjudication.personality ? el('p', {}, `DB match: ${adjudication.personality.n}${adjudication.personality.d ? ` — ${adjudication.personality.d}` : ''}`) : el('p', {}, 'No matching personality found in the database.'),
      el('p', { class: 'small muted' }, `Reason: ${challengeReasonText(adjudication.reason)}`),
      el('p', { style: { fontWeight: 'bold' } }, upheld ? 'Challenge upheld: -6 points; cards returned to board.' : 'Challenge failed: image stands (12 points).'),
    ),
    actions: [{ label: 'Continue', onClick: () => { render(app); (onResolved || (() => maybeRunComputerTurn(app)))(); } }],
  });
}

function renderResults(app) {
  const state = app.state;
  const players = [...state.players].sort((a, b) => (b.finalScore ?? b.score) - (a.finalScore ?? a.score));
  const panel = el('div', { class: 'ig-panel setup-layout' },
    el('h1', { class: 'ig-title' }, 'IMAGE'),
    el('h2', {}, 'Game Over'),
    el('p', {}, state.winner ? `Winner: ${state.winner.name}` : 'No winner.'),
    el('table', { class: 'score-table' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Player'), el('th', { class: 'score' }, 'Score'), el('th', { class: 'score' }, 'Hand Penalty'), el('th', { class: 'score' }, 'Final'))),
      el('tbody', {}, ...players.map((p) =>
        el('tr', {},
          el('td', {}, p.name + (p.isHuman ? ' (You)' : '')),
          el('td', { class: 'score' }, String(p.score)),
          el('td', { class: 'score' }, String(p.penalty || 0)),
          el('td', { class: 'score' }, String(p.finalScore ?? p.score)),
        )
      )),
    ),
    el('div', { class: 'ig-row', style: { marginTop: '18px' } },
      el('button', { class: 'ig-btn', onClick: () => { app.screen = 'setup'; render(app); } }, 'Play Again'),
    ),
  );
  app.root.append(panel);
}
