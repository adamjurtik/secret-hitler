'use strict';
/*
 * Secret Hitler – game engine (no HTTP).
 *  - 'classic'   : official base rules (5–10 players)
 *  - 'expansion' : Rote Kapelle expansion ("Dokument 4"), 6–20 players
 * All secret information stays on the server; view() filters what each client may see.
 */
const crypto = require('crypto');

let randInt = (n) => crypto.randomInt(n);
function setRandom(fn) { randInt = fn; }
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

class GameError extends Error {}
const fail = (code) => { throw new GameError(code); };

/* ------------------------------------------------------------------ tables */

// classic: [liberals, ordinary fascists] (+ Hitler)
const BASE_ROLES = { 5: [3, 1], 6: [4, 1], 7: [4, 2], 8: [5, 2], 9: [5, 3], 10: [6, 3] };

// expansion (Dokument 4), columns = 6..20 players
const EXP_ROLE_TABLE = {
  hitler:      [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  fascist:     [1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2],
  grandma:     [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  liberal:     [3, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6],
  otto:        [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  kitten:      [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
  komunista:   [0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 2, 2, 2, 2],
  handler:     [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  smuggler:    [0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  monarchista: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  anarchista:  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1],
  kapitalista: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1]
};
function expansionRoleCounts(n) {
  const o = {};
  for (const [r, arr] of Object.entries(EXP_ROLE_TABLE)) o[r] = arr[n - 6] || 0;
  return o;
}
function policyCounts(n, sub) {
  if (sub !== 'expansion') return { L: 6, F: 11, K: 0, A: 0 };
  // balance v4.1: one Liberal policy fewer than in the original expansion table
  if (n <= 8) return { L: 5, F: 9, K: 7, A: 0 };
  if (n <= 15) return { L: 5, F: 10, K: 7, A: 0 };
  return { L: 4, F: 9, K: 6, A: 4 };
}

// board power layouts; the last slot of every track is the win slot (null)
function boards(n, sub) {
  if (sub !== 'expansion') {
    let F;
    if (n <= 6) F = [null, null, 'peek', 'presKill', 'presKill', 'win'];
    else if (n <= 8) F = [null, 'investigate', 'special', 'presKill', 'presKill', 'win'];
    else F = ['investigate', 'investigate', 'special', 'presKill', 'presKill', 'win'];
    return { L: [null, null, null, null, 'win'], F, K: null, vetoAt: 5 };
  }
  let F, vetoAt;
  if (n <= 6) { F = ['viewDiscard', 'viewDiscard', 'peek', 'chancKill', 'presKill', 'win']; vetoAt = 5; }
  else if (n <= 8) { F = ['viewDiscard', 'investigate', 'special', 'chancKill', 'presKill', 'win']; vetoAt = 5; }
  else { F = ['investigate', 'investigate', 'special', 'special', 'chancKill', 'presKill', 'win']; vetoAt = 6; }
  // balance v4.1: Hitler elected Chancellor wins already after the 2nd Fascist policy
  return { L: ['lib1', 'lib2', 'lib3', 'lib4', 'win'], F, K: ['kom1', 'kom2', 'kom3', 'kom4', 'win'], vetoAt, hitlerZone: 2 };
}

const TEAM = {
  liberal: 'liberal', kitten: 'liberal', otto: 'liberal',
  hitler: 'fascist', fascist: 'fascist', grandma: 'fascist', monarchista: 'fascist',
  komunista: 'komunista', handler: 'komunista', smuggler: 'komunista', rote_kapelle: 'komunista',
  anarchista: 'anarchista', kapitalista: 'kapitalista'
};
const PARTY = { liberal: 'L', fascist: 'F', komunista: 'K', anarchista: 'any', kapitalista: 'LF' };
const SECRET_KINDS = new Set(['kom3', 'smuggler']);

/* ------------------------------------------------------------------ helpers */

const P = (room, id) => room.players.find((p) => p.id === id);
const alive = (room) => room.players.filter((p) => p.alive);
const isExp = (g) => g.subMode === 'expansion';

function sysChat(room, key, params, cls) {
  room.chat.push({ id: ++room.chatSeq, sys: key, params: params || {}, cls: cls || '', t: Date.now() });
  if (room.chat.length > 400) room.chat.shift();
}
function pushEvent(g, e) {
  g.events.push({ ...e, seq: ++g.eventSeq });
  if (g.events.length > 16) g.events.shift();
}
// public log entry: chat line (+ optional overlay event)
function log(room, key, params, cls, ev) {
  sysChat(room, key, params, cls);
  if (ev) pushEvent(room.game, ev);
}
const name = (room, id) => { const p = P(room, id); return p ? p.name : '?'; };

function nextAliveAfter(room, id, skip) {
  const ps = room.players; const i = ps.findIndex((p) => p.id === id);
  for (let k = 1; k <= ps.length; k++) {
    const p = ps[(i + k) % ps.length];
    if (p.alive && !(skip && skip(p))) return p.id;
  }
  return null;
}

function ensureDeck(room, min) {
  const g = room.game;
  if (g.deck.length < (min || 3)) {
    g.deck = shuffle(g.deck.concat(g.discard)); g.discard = []; g.presDiscarded = null;
    g.reshuffles++; g.lastReshuffleRound = g.round;
    log(room, 'sysReshuffle', { n: g.deck.length }, 'deck', { type: 'reshuffle', n: g.deck.length });
  }
}

/* ------------------------------------------------------------------ setup */

function createRoomState(code, mode, subMode) {
  return {
    code, mode, subMode: subMode === 'expansion' ? 'expansion' : 'classic', players: [], hostId: null, boardToken: null,
    status: 'lobby', game: null, chat: [], chatSeq: 0, clients: new Map(), lastActive: Date.now(), nextPid: 1, gameNo: 0
  };
}
function limits(sub) { return sub === 'expansion' ? [6, 20] : [5, 10]; }

function startGame(room) {
  const n = room.players.length;
  const [minP, maxP] = limits(room.subMode);
  if (n < minP) fail('notEnoughPlayers');
  if (n > maxP) fail('roomFull');
  const exp = room.subMode === 'expansion';

  let roles = [];
  if (exp) {
    for (const [r, c] of Object.entries(expansionRoleCounts(n))) for (let i = 0; i < c; i++) roles.push(r);
  } else {
    const [L, F] = BASE_ROLES[n];
    roles = [...Array(L).fill('liberal'), ...Array(F).fill('fascist'), 'hitler'];
  }
  shuffle(roles);
  room.players.forEach((p, i) => {
    const r = roles[i];
    Object.assign(p, { role: r, origRole: r, team: TEAM[r], party: PARTY[TEAM[r]], otto: r === 'otto', fakeKom: false, alive: true });
  });

  const pc = policyCounts(n, room.subMode);
  if (room.variant && room.variant.deck) room.variant.deck(pc, n); // test-only hook
  const deck = [];
  for (const [c, k] of Object.entries(pc)) for (let i = 0; i < k; i++) deck.push(c);
  const b = boards(n, room.subMode);
  if (room.variant && room.variant.boards) room.variant.boards(b, n); // test-only hook
  const first = room.players[randInt(n)].id;
  room.gameNo++;
  const kittens = {};
  room.players.filter((p) => p.role === 'kitten').forEach((p) => { kittens[p.id] = false; });
  const em = exp && n >= 14 ? n - 13 : 0;

  room.game = {
    phase: 'roles', n, subMode: room.subMode, deck: shuffle(deck), discard: [], totals: pc,
    enacted: { L: 0, F: 0, K: 0, A: 0 }, tracks: { L: 0, F: 0, K: 0 }, boards: b,
    anElected: 0, tracker: 0, round: 1, reshuffles: 0, lastReshuffleRound: null,
    rotationBase: first, presidentId: first, specialNext: null, nominee: null,
    president: null, chancellor: null, lastPres: null, lastChanc: null, presDiscarded: null,
    votes: {}, hand: [], vetoRefused: false, investigated: [], ready: {}, priv: {}, notHitler: [],
    steps: [], pending: null, marks: {}, noGovKill: false, dictator: null, revealed: {},
    emergency: { A48: em, EA: em }, emTop1: null, smugglerUsed: false, kittens,
    events: [], eventSeq: 0, winner: null, winners: [], reason: null, policyLog: []
  };
  room.status = 'playing';
  log(room, 'sysStart', { n, mode: exp ? 'Expansion' : 'Classic' }, 'start');
}

/* ------------------------------------------------------------------ flow */

function privPush(g, id, entry) { (g.priv[id] = g.priv[id] || []).push({ ...entry, round: g.round }); }

const TARGET_KINDS = new Set(['investigate', 'special', 'kill', 'smuggler', 'grandma', 'lib3', 'lib4', 'kom3', 'kom4']);
function setPending(room, kind, actor, data, pub) {
  const g = room.game;
  g.phase = 'act';
  g.pending = { kind, actor, data: data || {}, pub: pub || {} };
  // a power with nobody to target simply lapses (only reachable from inside runSteps)
  if (TARGET_KINDS.has(kind) && !pendingTargets(room).length) { g.pending = null; log(room, 'sysNoTarget', {}, 'pow'); }
}
function resolvePending(room) {
  room.game.pending = null;
  runSteps(room);
}
function runSteps(room) {
  const g = room.game;
  while (room.status === 'playing') {
    if (g.pending) return;
    const s = g.steps.shift();
    if (!s) { beginElection(room); return; }
    execStep(room, s);
  }
}

function beginElection(room, first) {
  const g = room.game;
  const skip = (p) => p.id === g.dictator;
  if (first) {
    if (!P(room, g.presidentId).alive || g.presidentId === g.dictator) g.presidentId = g.rotationBase = nextAliveAfter(room, g.presidentId, skip);
  } else {
    if (g.specialNext && P(room, g.specialNext).alive && g.specialNext !== g.dictator) { g.presidentId = g.specialNext; }
    else { g.rotationBase = nextAliveAfter(room, g.rotationBase, skip); g.presidentId = g.rotationBase; }
    g.specialNext = null;
    g.round++;
  }
  Object.assign(g, { phase: 'nominate', nominee: null, votes: {}, president: null, chancellor: null,
    hand: [], vetoRefused: false, pending: null, steps: [], presDiscarded: null, emTop1: null });
  // nobody left who could be Chancellor: the government fails automatically (tracker → chaos)
  if (!eligibleChancellors(room).length) { log(room, 'sysNoTarget', {}, 'fail'); failedGovernment(room); }
}

function eligibleChancellors(room) {
  const g = room.game; const al = alive(room);
  let list = al.filter((p) => p.id !== g.presidentId && p.id !== g.dictator && p.id !== g.lastChanc && !(al.length > 5 && p.id === g.lastPres));
  if (!list.length) list = al.filter((p) => p.id !== g.presidentId && p.id !== g.dictator);
  return list.map((p) => p.id);
}

function computeWinners(room, winner) {
  const g = room.game; const ps = room.players;
  const ids = (f) => ps.filter(f).map((p) => p.id);
  if (!isExp(g)) {
    return winner === 'liberal' ? ids((p) => p.team === 'liberal') : ids((p) => p.team === 'fascist');
  }
  // balance v4.1: the Anarchist also wins (with any winning team) once 3 Anarchist policies were elected
  const anWins = g.anElected >= 3;
  const an = (p) => p.team === 'anarchista' && anWins;
  // Capitalist wins if neither the Communists nor the Anarchist win
  const cap = (p) => p.team === 'kapitalista' && !anWins;
  switch (winner) {
    case 'liberal': return ids((p) => p.team === 'liberal' || cap(p) || an(p));
    case 'fascist': return ids((p) => (p.team === 'fascist' && (p.role !== 'monarchista' || g.dictator === p.id)) || cap(p) || an(p));
    case 'komunista': return ids((p) => p.team === 'komunista' || an(p));
    case 'libkom': return ids((p) => p.team === 'liberal' || p.team === 'komunista' || an(p));
    case 'anarchista': return ids((p) => p.team === 'anarchista');
  }
  return [];
}
function endGame(room, winner, reason) {
  const g = room.game;
  Object.assign(g, { phase: 'ended', winner, reason, hand: [], pending: null, steps: [], winners: computeWinners(room, winner) });
  room.status = 'ended';
  log(room, 'sysEnd_' + winner, { reason }, 'end', { type: 'end', winner, reason });
}

function trackOf(card) { return card === 'A' ? null : card; }

// place a policy on a track and queue consequences
function placePolicy(room, card, track, opts) {
  const g = room.game; opts = opts || {};
  g.tracks[track]++; g.enacted[card]++;
  g.tracker = 0;
  if (card === 'A' && opts.elected) g.anElected++;
  g.policyLog.push({ card, track, round: g.round, gov: opts.chaos || opts.auto ? null : [g.president, g.chancellor] });
  const key = opts.chaos ? 'sysChaos' : opts.auto ? 'sysAutoLib' : 'sysPolicy';
  log(room, key, { card, track }, 'pol' + card, { type: 'policy', card, track, chaos: !!opts.chaos, auto: !!opts.auto });

  if (g.tracks.L >= g.boards.L.length) return endGame(room, 'liberal', 'policies');
  if (g.tracks.F >= g.boards.F.length) return endGame(room, 'fascist', 'policies');
  if (g.boards.K && g.tracks.K >= g.boards.K.length) return endGame(room, 'komunista', 'policies');

  const front = [];
  if (track === 'F') {
    for (const [id, ms] of Object.entries(g.marks)) {
      const dies = ms.includes('denied') || (ms.includes('emergency') && g.tracks.F === 3);
      if (dies && P(room, id).alive) { front.push({ k: 'kill', target: id, cause: 'mark' }); delete g.marks[id]; }
    }
  }
  if (!opts.chaos && !opts.auto) {
    const pw = g.boards[track][g.tracks[track] - 1];
    if (pw && pw !== 'win') front.push({ k: 'power', power: pw, track });
    if (card === 'A' && isExp(g)) front.push({ k: 'anBonus' });
  }
  g.steps = front.concat(g.steps);
  ensureDeck(room);
}

function chaos(room) {
  const g = room.game;
  ensureDeck(room);
  const card = g.deck.shift();
  g.lastPres = null; g.lastChanc = null;
  if (card === 'A') {
    g.enacted.A++;
    log(room, 'sysChaos', { card, track: '' }, 'polA', { type: 'policy', card, track: null, chaos: true });
    if (room.players.some((p) => p.team === 'anarchista')) return endGame(room, 'anarchista', 'chaosAnarchy');
    g.enacted.A--; return placePolicy(room, 'A', 'L', { chaos: true });
  }
  placePolicy(room, card, trackOf(card), { chaos: true });
}

function failedGovernment(room) {
  const g = room.game;
  g.tracker++;
  if (isExp(g) && g.tracker === 2 && g.tracks.K >= 2 && !g.smugglerUsed && room.players.some((p) => p.alive && p.role === 'smuggler')) g.steps.push({ k: 'smuggler' });
  if (g.tracker >= 3) { log(room, 'sysTracker3', {}, 'fail'); chaos(room); }
  runSteps(room);
}

/* ------------------------------------------------------------------ deaths */

function die(room, t, cause) {
  const g = room.game;
  t.alive = false;
  delete g.marks[t.id];
  log(room, 'sysDied_' + cause, { name: t.name }, 'ex', { type: 'execute', target: t.id, cause });
  if (!isExp(g)) { if (t.role === 'hitler') endGame(room, 'liberal', 'hitlerKilled'); return; }

  if (t.otto) return endGame(room, 'fascist', 'ottoKilled');
  if (g.dictator === t.id) return endGame(room, 'libkom', 'dictatorKilled');
  if (t.role === 'hitler' || t.role === 'monarchista') {
    room.players.filter((p) => p.alive && p.role === 'rote_kapelle').forEach((rk) => {
      rk.alive = false; delete g.marks[rk.id];
      log(room, 'sysDied_rk', { name: rk.name }, 'ex', { type: 'execute', target: rk.id, cause: 'rk' });
    });
  }
  if (t.role === 'hitler') {
    const mon = room.players.find((p) => p.alive && p.role === 'monarchista');
    if (!mon) return endGame(room, 'libkom', 'hitlerKilled');
    g.dictator = mon.id;
    log(room, 'sysDictator', { name: mon.name }, 'dict', { type: 'dictator', target: mon.id });
    // "When Hitler is killed, a Liberal Policy is automatically enacted."
    let i = g.discard.lastIndexOf('L');
    if (i >= 0) g.discard.splice(i, 1);
    else { i = g.deck.indexOf('L'); if (i >= 0) g.deck.splice(i, 1); }
    placePolicy(room, 'L', 'L', { auto: true });
  }
}

/* ------------------------------------------------------------------ steps & powers */

function execStep(room, s) {
  const g = room.game;
  if (s.k === 'kill') {
    const t = P(room, s.target);
    if (!t || !t.alive) return;
    if (isExp(g) && t.role === 'grandma' && alive(room).length > 1) {
      log(room, 'sysGrandma', { name: t.name }, 'grandma');
      return setPending(room, 'grandma', t.id, {}, { target: t.id });
    }
    return die(room, t, s.cause || 'kill');
  }
  if (s.k === 'power') return startPower(room, s.power);
  if (s.k === 'anBonus') {
    if (P(room, g.president) && P(room, g.president).alive) setPending(room, 'anBonus', g.president);
    return;
  }
  if (s.k === 'smuggler') {
    const sm = room.players.find((p) => p.alive && p.role === 'smuggler');
    if (sm && !g.smugglerUsed) setPending(room, 'smuggler', sm.id);
  }
}

function startPower(room, pw) {
  const g = room.game;
  const pres = P(room, g.president), ch = P(room, g.chancellor);
  const presOk = pres && pres.alive, chOk = ch && ch.alive;
  switch (pw) {
    case 'investigate': if (presOk) setPending(room, 'investigate', pres.id); return;
    case 'special': if (presOk) setPending(room, 'special', pres.id); return;
    case 'peek': ensureDeck(room); if (presOk) setPending(room, 'peek', pres.id, { cards: g.deck.slice(0, 3) }); return;
    case 'presKill': if (presOk) setPending(room, 'kill', pres.id, { optional: isExp(g) }, { by: 'president' }); return;
    case 'chancKill': if (chOk) setPending(room, 'kill', ch.id, { optional: true }, { by: 'chancellor' }); return;
    case 'viewDiscard': {
      const card = g.discard.length ? g.discard[g.discard.length - 1] : null;
      [pres, ch].forEach((p) => { if (p && p.alive) privPush(g, p.id, { type: 'viewDiscard', card }); });
      log(room, 'sysViewDiscard', {}, 'pow');
      if (presOk) setPending(room, 'viewDiscard', pres.id, { card }); return;
    }
    case 'lib1': if (chOk) setPending(room, 'lib1', ch.id); return;
    case 'lib2': {
      if (!presOk) return;
      ensureDeck(room, 2);
      const cards = g.deck.splice(-2, 2);
      setPending(room, 'lib2', pres.id, { cards }); return;
    }
    case 'lib3': if (presOk) setPending(room, 'lib3', pres.id); return;
    case 'lib4': if (chOk && presOk) setPending(room, 'lib4', ch.id); return;
    case 'kom1': g.noGovKill = true; log(room, 'sysKom1', {}, 'polK'); return;
    case 'kom2': {
      if (!chOk) return;
      ensureDeck(room, 3);
      setPending(room, 'kom2', ch.id, { cards: g.deck.splice(0, 3) }); return;
    }
    case 'kom3': {
      const h = room.players.find((p) => p.alive && p.role === 'handler');
      if (!h) { log(room, 'sysKom3NoHandler', {}, 'polK'); return; }
      setPending(room, 'kom3', h.id, { tried: [] }); return;
    }
    case 'kom4': if (presOk && chOk) setPending(room, 'kom4', pres.id); return;
  }
}

// which targets the current pending actor may choose
function pendingTargets(room) {
  const g = room.game, pd = g.pending; if (!pd) return [];
  const al = alive(room); const me = pd.actor;
  const gov = [g.president, g.chancellor];
  const killable = (p) => p.id !== me && !(g.noGovKill && gov.includes(me) && gov.includes(p.id));
  switch (pd.kind) {
    case 'investigate': return al.filter((p) => p.id !== me && !g.investigated.includes(p.id)).map((p) => p.id);
    case 'special': return al.filter((p) => p.id !== me && p.id !== g.dictator).map((p) => p.id);
    case 'kill': case 'smuggler': return al.filter(killable).map((p) => p.id);
    case 'grandma': return al.filter((p) => p.id !== me).map((p) => p.id);
    case 'lib3': return al.filter((p) => p.id !== me).map((p) => p.id);
    case 'lib4': {
      const ring = al.map((p) => p.id); const out = new Set();
      [g.chancellor, g.president].forEach((id) => {
        const i = ring.indexOf(id); if (i < 0) return;
        out.add(ring[(i + 1) % ring.length]); out.add(ring[(i - 1 + ring.length) % ring.length]);
      });
      gov.forEach((id) => out.delete(id));
      return [...out];
    }
    case 'kom3': return al.filter((p) => p.id !== me && p.team !== 'komunista' && !pd.data.tried.includes(p.id)).map((p) => p.id);
    case 'kom4': return al.filter((p) => !gov.includes(p.id)).map((p) => p.id);
    case 'kom4exec': return gov.filter((id) => P(room, id).alive);
    case 'roshambo': return al.map((p) => p.id);
    case 'fistPick': return al.map((p) => p.id);
    case 'fistVote': return pd.data.pair;
  }
  return [];
}

function partyOptions(p) {
  if (p.party === 'any') return ['L', 'F', 'K'];
  if (p.party === 'LF') return ['L', 'F'];
  return [p.party];
}

function resolve(room, me, a) {
  const g = room.game, pd = g.pending;
  if (!pd) fail('notAllowed');
  if (pd.kind === 'fistVote') {
    if (!me.alive || !pd.data.pair.includes(a.target)) fail('badTarget');
    pd.data.votes[me.id] = a.target;
    if (alive(room).every((p) => p.id in pd.data.votes)) {
      const [x, y] = pd.data.pair;
      const cx = Object.values(pd.data.votes).filter((v) => v === x).length, cy = Object.values(pd.data.votes).filter((v) => v === y).length;
      const loser = cx > cy ? x : cy > cx ? y : null;
      log(room, loser ? 'sysFistResult' : 'sysFistTie', { a: name(room, x), b: name(room, y), ca: cx, cb: cy, name: loser ? name(room, loser) : '' }, 'an', { type: 'fist', pair: pd.data.pair, loser, ca: cx, cb: cy });
      if (loser) g.steps.unshift({ k: 'kill', target: loser, cause: 'fist' });
      resolvePending(room);
    }
    return;
  }
  if (pd.actor !== me.id) fail('notAllowed');
  const T = () => { const ts = pendingTargets(room); if (!ts.includes(a.target)) fail('badTarget'); return P(room, a.target); };
  const pres = () => P(room, g.president), ch = () => P(room, g.chancellor);

  switch (pd.kind) {
    case 'investigate': {
      const t = T();
      g.investigated.push(t.id);
      log(room, 'sysInvestigate', { p: me.name, t: t.name }, 'pow', { type: 'investigate', president: me.id, target: t.id });
      if (isExp(g)) return setPending(room, 'showParty', t.id, { investigator: me.id, options: partyOptions(t) }, { investigator: me.id });
      privPush(g, me.id, { type: 'investigate', target: t.id, party: t.party });
      return setPending(room, 'seeResult', me.id, { target: t.id, party: t.party });
    }
    case 'showParty': {
      const opts = pd.data.options; const party = opts.includes(a.value) ? a.value : opts[0];
      privPush(g, pd.data.investigator, { type: 'investigate', target: me.id, party });
      return setPending(room, 'seeResult', pd.data.investigator, { target: me.id, party });
    }
    case 'seeResult': case 'peek': case 'viewDiscard':
      if (pd.kind === 'peek') { privPush(g, me.id, { type: 'peek', cards: pd.data.cards }); log(room, 'sysPeek', { p: me.name }, 'pow'); }
      return resolvePending(room);
    case 'special': {
      const t = T(); g.specialNext = t.id;
      log(room, 'sysSpecial', { p: me.name, t: t.name }, 'pow', { type: 'special', target: t.id });
      return resolvePending(room);
    }
    case 'kill': case 'smuggler': {
      if (a.skip) {
        if (pd.kind === 'kill' && !pd.data.optional) fail('notAllowed');
        if (pd.kind !== 'smuggler') log(room, 'sysKillSkip', { p: me.name }, 'pow');
        return resolvePending(room);
      }
      const t = T();
      if (pd.kind === 'smuggler') { g.smugglerUsed = true; log(room, 'sysSmuggler', {}, 'ex'); }
      g.steps.unshift({ k: 'kill', target: t.id, cause: pd.kind === 'smuggler' ? 'smuggler' : 'kill' });
      return resolvePending(room);
    }
    case 'grandma': {
      const t = T();
      log(room, 'sysGrandmaChose', { name: me.name, t: t.name }, 'grandma');
      g.steps.unshift({ k: 'kill', target: t.id, cause: 'grandma' });
      return resolvePending(room);
    }
    case 'lib1': {
      if (a.value === 'yes') {
        ensureDeck(room, 3); g.discard.push(...g.deck.splice(0, 3));
        log(room, 'sysLib1', { c: me.name }, 'polL');
        ensureDeck(room);
      } else log(room, 'sysLib1No', { c: me.name }, 'polL');
      return resolvePending(room);
    }
    case 'lib2': {
      const i = a.value | 0; const cards = pd.data.cards; if (i < 0 || i >= cards.length) fail('badTarget');
      const card = cards[i]; g.discard.push(...cards.filter((_, k) => k !== i));
      log(room, 'sysLib2', { p: me.name }, 'polL');
      g.pending = null;
      if (card === 'A') return setPending(room, 'anTrack', me.id, { card, elected: true });
      placePolicy(room, card, card, { elected: true });
      return runSteps(room);
    }
    case 'anTrack': {
      const tr = ['L', 'F', 'K'].includes(a.value) ? a.value : fail('badTarget');
      g.pending = null;
      placePolicy(room, 'A', tr, { elected: pd.data.elected });
      return runSteps(room);
    }
    case 'lib3': {
      const t = T();
      log(room, 'sysLib3', { p: me.name, t: t.name }, 'polL');
      return setPending(room, 'lib3answer', t.id, {}, { president: me.id });
    }
    case 'lib3answer': {
      if (a.value === 'reveal') {
        g.revealed[me.id] = me.role;
        log(room, 'sysRevealed', { name: me.name, role: me.role }, 'polL', { type: 'reveal', target: me.id, role: me.role });
      } else {
        (g.marks[me.id] = g.marks[me.id] || []).push('denied');
        log(room, 'sysDenied', { name: me.name }, 'ex', { type: 'mark', target: me.id, how: 'denied' });
      }
      return resolvePending(room);
    }
    case 'lib4': {
      const t = T();
      log(room, 'sysLib4', { c: me.name, t: t.name }, 'polL');
      return setPending(room, 'lib4kill', g.president, { target: t.id }, { target: t.id });
    }
    case 'lib4kill': {
      if (a.value === 'yes') g.steps.unshift({ k: 'kill', target: pd.data.target, cause: 'kill' });
      else log(room, 'sysKillSkip', { p: me.name }, 'pow');
      return resolvePending(room);
    }
    case 'kom2': {
      // a.value = ['top'|'bottom'|'shuffle', ...] for each card
      const arr = Array.isArray(a.value) ? a.value : [];
      if (arr.length !== 3 || ['top', 'bottom', 'shuffle'].some((x) => arr.filter((y) => y === x).length !== 1)) fail('badTarget');
      const cards = pd.data.cards;
      const top = cards[arr.indexOf('top')], bottom = cards[arr.indexOf('bottom')], mid = cards[arr.indexOf('shuffle')];
      g.deck.splice(randInt(g.deck.length + 1), 0, mid);
      g.deck.unshift(top); g.deck.push(bottom);
      log(room, 'sysKom2', { c: me.name }, 'polK');
      return resolvePending(room);
    }
    case 'kom3': {
      const t = T();
      // looks like a success to the Communists, but nothing changes and the power is spent
      if (['hitler', 'monarchista', 'kapitalista'].includes(t.role)) {
        t.fakeKom = true;
        privPush(g, me.id, { type: 'converted', target: t.id, rk: false });
        privPush(g, t.id, { type: 'convertTried' });
        log(room, 'sysKom3', {}, 'polK', { type: 'converted' });
        return resolvePending(room);
      }
      const rk = t.team === 'fascist';
      t.role = rk ? 'rote_kapelle' : 'komunista'; t.team = 'komunista'; t.party = 'K';
      privPush(g, me.id, { type: 'converted', target: t.id, rk });
      privPush(g, t.id, { type: 'youConverted', rk });
      log(room, 'sysKom3', {}, 'polK', { type: 'converted' });
      return resolvePending(room);
    }
    case 'kom4': {
      const t = T();
      log(room, 'sysKom4', { p: me.name, t: t.name }, 'polK');
      return setPending(room, 'kom4exec', t.id, {}, { president: me.id });
    }
    case 'kom4exec': {
      const t = T();
      g.steps.unshift({ k: 'kill', target: t.id, cause: 'kill' });
      return resolvePending(room);
    }
    case 'anBonus': {
      if (a.value === 'roshambo') return setPending(room, 'roshambo', me.id);
      if (a.value === 'fist') return setPending(room, 'fistPick', me.id);
      return resolvePending(room);
    }
    case 'roshambo': {
      const x = P(room, a.a), y = P(room, a.b);
      if (!x || !y || x === y || !x.alive || !y.alive) fail('badTarget');
      const i = room.players.indexOf(x), j = room.players.indexOf(y);
      room.players[i] = y; room.players[j] = x;
      log(room, 'sysRoshambo', { p: me.name, a: x.name, b: y.name }, 'an', { type: 'roshambo', a: x.id, b: y.id });
      return resolvePending(room);
    }
    case 'fistPick': {
      const ring = alive(room).map((p) => p.id);
      const i = ring.indexOf(a.a), j = ring.indexOf(a.b);
      if (i < 0 || j < 0 || i === j || !((i + 1) % ring.length === j || (j + 1) % ring.length === i)) fail('badTarget');
      log(room, 'sysFist', { p: me.name, a: name(room, a.a), b: name(room, a.b) }, 'an');
      return setPending(room, 'fistVote', null, { pair: [a.a, a.b], votes: {} }, { pair: [a.a, a.b] });
    }
  }
  fail('notAllowed');
}

/* ------------------------------------------------------------------ emergency powers (14+ players) */

function emergency(room, me, a) {
  const g = room.game;
  const card = a.card === 'EA' ? 'EA' : 'A48';
  const holder = card === 'EA' ? g.chancellor : g.president;
  if (!['legPres', 'legChanc', 'veto', 'act'].includes(g.phase) || holder !== me.id) fail('notAllowed');
  if (a.power === 'top1Decide') {
    if (!g.emTop1 || g.emTop1.actor !== me.id) fail('notAllowed');
    if (a.discard && g.deck[0] === g.emTop1.card) g.discard.push(g.deck.shift());
    log(room, a.discard ? 'sysEmTop1Out' : 'sysEmTop1Keep', {}, 'em');
    g.emTop1 = null; ensureDeck(room); return;
  }
  if (g.emergency[card] <= 0) fail('notAllowed');
  const label = { p: me.name, card };
  switch (a.power) {
    case 'top1':
      ensureDeck(room); g.emTop1 = { actor: me.id, card: g.deck[0] };
      privPush(g, me.id, { type: 'peek', cards: [g.deck[0]] });
      break;
    case 'top3':
      ensureDeck(room); privPush(g, me.id, { type: 'peek', cards: g.deck.slice(0, 3) });
      break;
    case 'mark': {
      const t = P(room, a.target);
      if (g.tracks.F >= 3 || !t || !t.alive || t.id === me.id) fail('badTarget');
      (g.marks[t.id] = g.marks[t.id] || []).push('emergency');
      label.t = t.name; break;
    }
    case 'pardon': {
      const t = P(room, a.target);
      if (card !== 'A48' || !t || !g.marks[t.id]) fail('badTarget');
      delete g.marks[t.id]; label.t = t.name; break;
    }
    case 'takeDiscard': {
      if (card !== 'EA' || g.phase !== 'legChanc' || g.presDiscarded == null) fail('notAllowed');
      const c = g.presDiscarded; const i = g.discard.lastIndexOf(c); if (i < 0) fail('notAllowed'); g.discard.splice(i, 1);
      g.discard.push(...g.hand); g.hand = []; g.presDiscarded = null;
      g.emergency[card]--;
      log(room, 'sysEm_takeDiscard', label, 'em', { type: 'emergency', card, power: 'takeDiscard' });
      return enactByChancellor(room, me, c);
    }
    default: fail('notAllowed');
  }
  g.emergency[card]--;
  log(room, 'sysEm_' + a.power, label, 'em', { type: 'emergency', card, power: a.power });
}

function enactByChancellor(room, me, card) {
  const g = room.game;
  if (card === 'A' && isExp(g)) return setPending(room, 'anTrack', me.id, { card, elected: true });
  placePolicy(room, card, card, { elected: true });
  runSteps(room);
}

/* ------------------------------------------------------------------ actions */

function tally(room) {
  const g = room.game; const al = alive(room);
  if (al.some((p) => !(p.id in g.votes))) return;
  const ja = al.filter((p) => g.votes[p.id]).length;
  const passed = ja > al.length / 2;
  const votes = { ...g.votes };
  const jaNames = al.filter((p) => votes[p.id]).map((p) => p.name).join(', ') || '—';
  const neinNames = al.filter((p) => !votes[p.id]).map((p) => p.name).join(', ') || '—';
  log(room, passed ? 'sysVotePass' : 'sysVoteFail', { p: name(room, g.presidentId), c: name(room, g.nominee), ja, nein: al.length - ja, jaNames, neinNames },
    passed ? 'vote' : 'fail', { type: 'vote', president: g.presidentId, chancellor: g.nominee, votes, passed, ja, nein: al.length - ja });
  if (!passed) return failedGovernment(room);
  g.president = g.presidentId; g.chancellor = g.nominee;
  g.lastPres = g.president; g.lastChanc = g.chancellor;
  const ch = P(room, g.chancellor);
  if (g.tracks.F >= (g.boards.hitlerZone || 3)) {
    if (ch.role === 'hitler') return endGame(room, 'fascist', 'hitlerElected');
    if (!g.notHitler.includes(ch.id)) g.notHitler.push(ch.id);
  }
  ensureDeck(room);
  g.hand = g.deck.splice(0, 3);
  g.phase = 'legPres';
}

function act(room, actor, a) {
  const g = room.game;
  const me = actor.player;
  const host = actor.isHost;
  const type = a.type;

  if (type === 'chat') {
    if (!me) fail('notAllowed');
    if (room.status === 'playing' && !me.alive) fail('deadNoSpeak');
    const text = String(a.text || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 300);
    if (!text) return;
    room.chat.push({ id: ++room.chatSeq, pid: me.id, text, t: Date.now() });
    if (room.chat.length > 400) room.chat.shift();
    return;
  }
  if (type === 'start') {
    if (!host) fail('hostOnly');
    if (room.status === 'playing') fail('gameRunning');
    startGame(room); return;
  }
  if (type === 'setSubMode') {
    if (!host || room.status !== 'lobby') fail('hostOnly');
    room.subMode = a.subMode === 'expansion' ? 'expansion' : 'classic'; return;
  }
  if (type === 'movePlayer' || type === 'shuffleSeats') {
    if (!host) fail('hostOnly');
    if (room.status !== 'lobby') fail('gameRunning');
    if (type === 'shuffleSeats') { shuffle(room.players); sysChat(room, 'sysSeatsShuffled', {}); return; }
    const i = room.players.findIndex((p) => p.id === a.target);
    const j = i + (a.dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= room.players.length) fail('badTarget');
    [room.players[i], room.players[j]] = [room.players[j], room.players[i]];
    return;
  }
  if (type === 'kick') {
    if (!host) fail('hostOnly');
    if (room.status === 'playing') fail('gameRunning');
    const t = P(room, a.target); if (!t || t.id === room.hostId) fail('badTarget');
    room.players = room.players.filter((p) => p !== t);
    if (room.onClose) room.onClose(t.token, 'kicked');
    sysChat(room, 'sysKicked', { name: t.name });
    return;
  }
  if (type === 'leave') {
    if (!me) fail('notAllowed');
    if (room.status === 'playing') fail('gameRunning');
    room.players = room.players.filter((p) => p !== me);
    if (room.hostId === me.id) room.hostId = room.players[0] ? room.players[0].id : null;
    if (room.onClose) room.onClose(me.token, 'left');
    sysChat(room, 'sysLeft', { name: me.name });
    return;
  }
  if (type === 'newGame') {
    if (!host) fail('hostOnly');
    if (room.status !== 'ended') fail('notAllowed');
    room.status = 'lobby'; room.game = null;
    room.players.forEach((p) => { p.alive = true; p.role = null; p.party = null; p.team = null; });
    return;
  }

  if (room.status !== 'playing' || !g) fail('notAllowed');

  if (type === 'forceContinue') {
    if (!host || g.phase !== 'roles') fail('notAllowed');
    beginElection(room, true); return;
  }
  if (!me) fail('notAllowed');
  if (type === 'resolve' && g.pending && g.pending.kind === 'fistVote') return resolve(room, me, a);
  if (!me.alive) fail('dead');
  const isPres = me.id === g.presidentId;

  switch (type) {
    case 'kitten': {
      if (g.phase !== 'roles' || me.role !== 'kitten' || g.kittens[me.id]) fail('notAllowed');
      const x = P(room, a.a), y = P(room, a.b);
      if (!x || !y || x === y || x === me || y === me) fail('badTarget');
      g.kittens[me.id] = true;
      privPush(g, me.id, { type: 'kitten', a: x.id, b: y.id, same: x.team === y.team });
      [x, y].forEach((p) => privPush(g, p.id, { type: 'kittenAsked' })); // they do not learn who the Kitten is
      return;
    }
    case 'ackRole': {
      if (g.phase !== 'roles') fail('notAllowed');
      if (me.role === 'kitten' && !g.kittens[me.id]) fail('kittenFirst');
      g.ready[me.id] = true;
      if (room.players.every((p) => g.ready[p.id])) beginElection(room, true);
      return;
    }
    case 'nominate': {
      if (g.phase !== 'nominate' || !isPres) fail('notAllowed');
      if (!eligibleChancellors(room).includes(a.target)) fail('ineligible');
      g.nominee = a.target; g.votes = {}; g.phase = 'vote';
      return;
    }
    case 'vote': {
      if (g.phase !== 'vote') fail('notAllowed');
      g.votes[me.id] = !!a.ja;
      tally(room); return;
    }
    case 'presDiscard': {
      if (g.phase !== 'legPres' || me.id !== g.president) fail('notAllowed');
      const i = a.index | 0; if (i < 0 || i >= g.hand.length) fail('badTarget');
      const c = g.hand.splice(i, 1)[0];
      g.discard.push(c); g.presDiscarded = c;
      g.phase = 'legChanc'; return;
    }
    case 'chancEnact': {
      if (g.phase !== 'legChanc' || me.id !== g.chancellor) fail('notAllowed');
      const i = a.index | 0; if (i < 0 || i >= g.hand.length) fail('badTarget');
      const card = g.hand.splice(i, 1)[0];
      g.discard.push(...g.hand); g.hand = []; g.presDiscarded = null;
      return enactByChancellor(room, me, card);
    }
    case 'vetoRequest': {
      if (g.phase !== 'legChanc' || me.id !== g.chancellor || g.tracks.F < g.boards.vetoAt || g.vetoRefused) fail('notAllowed');
      g.phase = 'veto'; return;
    }
    case 'vetoAnswer': {
      if (g.phase !== 'veto' || me.id !== g.president) fail('notAllowed');
      if (a.agree) {
        g.discard.push(...g.hand); g.hand = [];
        log(room, 'sysVeto', { p: me.name, c: name(room, g.chancellor) }, 'fail', { type: 'veto' });
        ensureDeck(room);
        failedGovernment(room);
      } else {
        g.vetoRefused = true; g.phase = 'legChanc';
        log(room, 'sysVetoRefused', { p: me.name }, 'fail');
      }
      return;
    }
    case 'resolve': return resolve(room, me, a);
    case 'emergency': if (!isExp(g)) fail('notAllowed'); return emergency(room, me, a);
  }
  fail('unknownAction');
}

/* ------------------------------------------------------------------ views */

function knownFor(room, me) {
  const g = room.game; const res = {};
  const exp = isExp(g);
  for (const p of room.players) {
    if (p.id === me.id) continue;
    let lab = null;
    if (!exp) {
      if (me.role === 'fascist' && (p.role === 'fascist' || p.role === 'hitler')) lab = p.role;
      if (me.role === 'hitler' && g.n <= 6 && p.role === 'fascist') lab = 'fascist';
    } else {
      const fasEye = me.role === 'fascist' || me.role === 'rote_kapelle';
      if (fasEye) {
        if (p.role === 'hitler') lab = 'hitler';
        else if (p.origRole === 'fascist' || p.origRole === 'grandma') lab = 'fascist';
      }
      if (me.role === 'hitler' && g.n <= 6 && p.origRole === 'fascist') lab = 'fascist';
      if (me.role === 'grandma' && p.role === 'hitler') lab = 'hitler';
      if (me.team === 'komunista' && p.team === 'komunista') {
        if (p.role === 'rote_kapelle') { if (me.role === 'handler') lab = 'rote_kapelle'; }
        else lab = 'komunista';
      }
      if (me.team === 'komunista' && p.fakeKom && !lab) lab = 'komunista';
      if ((me.team === 'liberal' || me.team === 'komunista') && p.otto) lab = 'otto';
    }
    if (lab) res[p.id] = lab;
  }
  return res;
}

function who(room, tok) {
  if (!tok) return null;
  if (room.boardToken && tok === room.boardToken) return { board: true, isHost: room.hostId === 'board' };
  const p = room.players.find((x) => x.token === tok);
  return p ? { player: p, isHost: room.hostId === p.id } : null;
}

function view(room, tok, online) {
  const w = who(room, tok);
  const g = room.game;
  const me = w && w.player;
  const v = {
    code: room.code, mode: room.mode, subMode: room.subMode, status: room.status, gameNo: room.gameNo,
    isBoard: !!(w && w.board), isHost: !!(w && w.isHost), hostId: room.hostId,
    me: me ? { id: me.id, name: me.name } : null,
    players: room.players.map((p) => ({ id: p.id, name: p.name, alive: p.alive, online: online ? online(p.token) : true })),
    boardOnline: room.boardToken && online ? online(room.boardToken) : null,
    chat: room.chat.slice(-200), limits: limits(room.subMode),
    roleTable: room.subMode === 'expansion' ? Object.fromEntries([...Array(15)].map((_, i) => [i + 6, expansionRoleCounts(i + 6)])) : null
  };
  if (!g) return v;
  const ended = g.phase === 'ended';
  const pd = g.pending;
  const remaining = {};
  for (const c of ['L', 'F', 'K', 'A']) remaining[c] = Math.max(0, (g.totals[c] || 0) - g.enacted[c]);
  v.game = {
    phase: g.phase, n: g.n, subMode: g.subMode, boards: g.boards, tracks: g.tracks, enactedCards: g.policyLog,
    tracker: g.tracker, round: g.round, deckCount: g.deck.length, discardCount: g.discard.length,
    reshuffles: g.reshuffles, lastReshuffleRound: g.lastReshuffleRound, totals: g.totals, remaining,
    presidentId: g.presidentId, nominee: g.nominee, president: g.president, chancellor: g.chancellor,
    lastPres: g.lastPres, lastChanc: g.lastChanc, voted: Object.keys(g.votes),
    vetoUnlocked: g.tracks.F >= g.boards.vetoAt, vetoRefused: g.vetoRefused, investigated: g.investigated,
    notHitler: g.notHitler, ready: Object.keys(g.ready), events: g.events, eventSeq: g.eventSeq,
    winner: g.winner, winners: g.winners, reason: g.reason,
    eligible: g.phase === 'nominate' ? eligibleChancellors(room) : [],
    pending: pd ? { kind: pd.kind, actor: SECRET_KINDS.has(pd.kind) ? null : pd.actor, pub: pd.pub,
      fistVoted: pd.kind === 'fistVote' ? Object.keys(pd.data.votes) : undefined } : null,
    marks: Object.keys(g.marks), noGovKill: g.noGovKill, dictator: g.dictator, revealed: g.revealed,
    emergency: g.emergency, anElected: g.anElected,
    kittensPending: Object.entries(g.kittens).filter(([, d]) => !d).length
  };
  if (ended) v.game.roles = Object.fromEntries(room.players.map((p) => [p.id, { role: p.role, orig: p.origRole }]));
  if (me) {
    const priv = { role: me.role, origRole: me.origRole, team: me.team, party: me.party, otto: me.otto,
      known: knownFor(room, me), results: g.priv[me.id] || [] };
    if (!ended) {
      priv.myVote = g.phase === 'vote' && me.id in g.votes ? g.votes[me.id] : null;
      if ((g.phase === 'legPres' && me.id === g.president) || ((g.phase === 'legChanc' || g.phase === 'veto') && (me.id === g.chancellor || me.id === g.president))) priv.hand = g.hand;
      if (g.phase === 'legChanc' && me.id === g.chancellor) priv.presDiscarded = g.presDiscarded;
      if (pd && (pd.actor === me.id || pd.kind === 'fistVote')) {
        priv.task = { kind: pd.kind, data: pd.data, targets: pendingTargets(room) };
        if (pd.kind === 'fistVote') priv.task.myVote = pd.data.votes[me.id] || null;
      }
      if (g.emTop1 && g.emTop1.actor === me.id) priv.emTop1 = g.emTop1.card;
      if (g.phase === 'roles' && me.role === 'kitten') priv.kittenDone = !!g.kittens[me.id];
    }
    v.private = priv;
  }
  return v;
}

module.exports = {
  GameError, setRandom, createRoomState, startGame, act, view, who, knownFor, beginElection, eligibleChancellors,
  pendingTargets, boards, policyCounts, expansionRoleCounts, limits, BASE_ROLES, EXP_ROLE_TABLE, TEAM, P, alive
};
