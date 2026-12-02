'use strict';
/*
 * Usage: node test/simulate.js [games=5000] [mode=smart|random] [seed=1]
 * Plays full games with bots across all player counts of both rule sets and prints win rates.
 */
const E = require('../engine');
const { nextMoves } = require('./bots');

const GAMES = +(process.argv[2] || 5000);
const MODE = process.argv[3] || 'smart';
let seed = +(process.argv[4] || 1);
function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
E.setRandom((n) => Math.floor(rnd() * n));

function play(sub, n) {
  const room = E.createRoomState('SIM', 'personal', sub);
  if (VARIANTS[process.env.VARIANT]) room.variant = VARIANTS[process.env.VARIANT];
  for (let i = 0; i < n; i++) room.players.push({ id: 'p' + (i + 1), token: 't' + i, name: 'P' + (i + 1), alive: true });
  room.hostId = 'p1';
  E.act(room, { player: room.players[0], isHost: true }, { type: 'start' });
  let steps = 0;
  while (room.status === 'playing') {
    if (++steps > 4000) throw new Error('stuck in phase ' + room.game.phase + ' ' + JSON.stringify(room.game.pending && room.game.pending.kind));
    const moves = nextMoves(room, rnd, MODE);
    if (!moves.length) throw new Error('no moves in phase ' + room.game.phase + ' ' + JSON.stringify(room.game.pending));
    let did = false;
    for (const [p, a] of moves) {
      try { E.act(room, { player: p, isHost: p.id === room.hostId }, a); did = true; }
      catch (e) { if (!(e instanceof E.GameError)) throw e; continue; }
      if (room.status !== 'playing') break;
      checkInvariants(room);
      if (a.type !== 'vote' && a.type !== 'ackRole' && a.type !== 'resolve') break; // state changed – recompute
      if (a.type === 'resolve' && room.game.pending && room.game.pending.kind !== 'fistVote') break;
    }
    if (!did) throw new Error('all moves rejected in ' + room.game.phase + ' ' + JSON.stringify(moves.map((m) => m[1])));
  }
  return room;
}

// balance experiments (test-only); see README
const VARIANTS = {
  lib6: { boards: (b) => { if (b.K) b.L = ['lib1', 'lib2', 'lib3', 'lib4', null, 'win']; } },
  libMinus1: { deck: (pc) => { if (pc.K) pc.L -= 1; } },
  fasPlus1: { deck: (pc) => { if (pc.K) pc.F += 1; } },
  fas6: { boards: (b) => { if (b.K && b.F.length === 7) { b.F = ['investigate', 'investigate', 'special', 'chancKill', 'presKill', 'win']; b.vetoAt = 5; } } },
  libMinus1hz2: { deck: (pc) => { if (pc.K) pc.L -= 1; }, boards: (b) => { if (b.K) b.hitlerZone = 2; } },
  libMinus1fasKnowOtto: { deck: (pc) => { if (pc.K) pc.L -= 1; } },
  combo: {
    deck: (pc) => { if (pc.K) { pc.L -= 1; pc.F += 1; } },
    boards: (b) => { if (b.K && b.F.length === 7) { b.F = ['investigate', 'investigate', 'special', 'chancKill', 'presKill', 'win']; b.vetoAt = 5; } }
  }
};
function checkInvariants(room) {
  const g = room.game;
  const cards = g.deck.length + g.discard.length + g.hand.length + Object.values(g.enacted).reduce((a, b) => a + b, 0)
    + (g.pending && g.pending.data && Array.isArray(g.pending.data.cards) && ['lib2', 'kom2'].includes(g.pending.kind) ? g.pending.data.cards.length : 0)
    + (g.pending && g.pending.kind === 'anTrack' ? 1 : 0);
  const total = Object.values(g.totals).reduce((a, b) => a + b, 0);
  if (cards !== total && !(cards === total - 1 && g.dictator)) throw new Error(`card count ${cards} != ${total} in ${g.phase}`);
  if (g.phase === 'nominate' && E.P(room, g.presidentId).alive === false) throw new Error('dead president');
  if (g.phase === 'nominate' && g.presidentId === g.dictator) throw new Error('dictator president');
}

const stats = {};
const t0 = Date.now();
const plan = [];
// ~30 % classic (5–10), ~70 % expansion (6–20)
const classicGames = Math.round(GAMES * 0.3), expGames = GAMES - classicGames;
for (let i = 0; i < classicGames; i++) plan.push(['classic', 5 + (i % 6)]);
for (let i = 0; i < expGames; i++) plan.push(['expansion', 6 + (i % 15)]);

let errors = 0;
for (const [sub, n] of plan) {
  let room;
  try { room = play(sub, n); }
  catch (e) { errors++; if (errors < 6) console.error(sub, n, e.message); continue; }
  const g = room.game;
  const key = sub + ':' + n;
  const s = stats[key] = stats[key] || { games: 0, win: {}, reason: {}, rounds: 0 };
  s.games++; s.rounds += g.round;
  s.win[g.winner] = (s.win[g.winner] || 0) + 1;
  const anP = room.players.find((p) => p.team === 'anarchista');
  if (anP) { s.anGames = (s.anGames || 0) + 1; if (g.winners.includes(anP.id)) s.anWins = (s.anWins || 0) + 1; }
  s.reason[g.winner + '/' + g.reason] = (s.reason[g.winner + '/' + g.reason] || 0) + 1;
}

const pct = (a, b) => (b ? (100 * a / b).toFixed(0).padStart(3) + '%' : '  - ');
console.log(`\n${GAMES} games, bots=${MODE}, ${((Date.now() - t0) / 1000).toFixed(1)} s, errors=${errors}\n`);
console.log('rules      n  games  liberal fascist komun. lib+kom anarch.  avgRounds');
const tot = {};
for (const [key, s] of Object.entries(stats).sort((a, b) => (a[0] > b[0] ? 1 : -1) * 0 + (a[0].split(':')[0] === b[0].split(':')[0] ? +a[0].split(':')[1] - +b[0].split(':')[1] : a[0] < b[0] ? -1 : 1))) {
  const [sub, n] = key.split(':');
  console.log(`${sub.padEnd(10)} ${n.padStart(2)} ${String(s.games).padStart(6)}   ${pct(s.win.liberal || 0, s.games)}    ${pct(s.win.fascist || 0, s.games)}    ${pct(s.win.komunista || 0, s.games)}    ${pct(s.win.libkom || 0, s.games)}    ${pct(s.win.anarchista || 0, s.games)}    ${(s.rounds / s.games).toFixed(1)}`);
  const T = tot[sub] = tot[sub] || { games: 0, win: {}, reason: {} };
  T.games += s.games;
  for (const [w, c] of Object.entries(s.win)) T.win[w] = (T.win[w] || 0) + c;
  for (const [w, c] of Object.entries(s.reason)) T.reason[w] = (T.reason[w] || 0) + c;
}
for (const [sub, T] of Object.entries(tot)) {
  console.log(`\n${sub} total ${T.games}: ` + Object.entries(T.win).map(([w, c]) => `${w} ${pct(c, T.games).trim()}`).join(', '));
  console.log('  reasons: ' + Object.entries(T.reason).sort((a, b) => b[1] - a[1]).map(([w, c]) => `${w} ${pct(c, T.games).trim()}`).join(', '));
}
const anG = Object.values(stats).reduce((a, s) => a + (s.anGames || 0), 0), anW = Object.values(stats).reduce((a, s) => a + (s.anWins || 0), 0);
if (anG) console.log(`\nanarchist among winners (16–20 players): ${pct(anW, anG).trim()} of ${anG} games`);
if (process.env.JSON_OUT) require('fs').writeFileSync(process.env.JSON_OUT, JSON.stringify(stats));
if (errors) process.exitCode = 1;
