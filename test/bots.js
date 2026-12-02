'use strict';
/*
 * Simple heuristic bots for simulations. Each bot only uses information its player
 * legitimately has (own role, known teammates, own private results, public events).
 *  mode 'smart'  – team-aware play with a trust model
 *  mode 'random' – random legal moves (robustness / dead-lock testing)
 */
const E = require('../engine');

const VALUE = {
  liberal:     { L: 2, F: -2, K: -1, A: 0.3 },
  fascist:     { L: -1, F: 2, K: -1.5, A: 0.5 },
  komunista:   { L: -1, F: -2, K: 2, A: 1 },
  anarchista:  { L: 0, F: 0, K: 1, A: 3 },
  kapitalista: { L: 1, F: 1, K: -2, A: -2 }
};
const TRACK_PREF = { liberal: 'L', fascist: 'F', komunista: 'K', anarchista: 'K', kapitalista: 'L' };

function pick(a, rnd) { return a[Math.floor(rnd() * a.length)]; }

class Brain {
  constructor(room, p, rnd, mode) { this.room = room; this.p = p; this.rnd = rnd; this.mode = mode; this.trust = {}; this.seenResults = 0; this.seenLog = 0; }
  t(id) { return this.trust[id] || 0; }
  add(id, d) { this.trust[id] = this.t(id) + d; }
  refresh() {
    const g = this.room.game; const me = this.p;
    const known = E.knownFor(this.room, me);
    for (const [id, lab] of Object.entries(known)) {
      const allied = (me.team === 'fascist' && ['fascist', 'hitler'].includes(lab)) || (me.team === 'komunista' && ['komunista', 'rote_kapelle'].includes(lab)) ||
        (me.role === 'rote_kapelle' && lab === 'komunista') || (lab === 'otto' && me.team !== 'fascist');
      this.trust[id] = allied ? 20 : (me.role === 'rote_kapelle' && ['fascist', 'hitler'].includes(lab) ? -6 : this.t(id));
    }
    const res = g.priv[me.id] || [];
    for (; this.seenResults < res.length; this.seenResults++) {
      const r = res[this.seenResults];
      if (r.type === 'investigate') this.add(r.target, r.party === ({ liberal: 'L', fascist: 'F', komunista: 'K' }[me.team]) ? 4 : -5);
      if (r.type === 'kitten') { if (!r.same) { this.add(r.a, -1); this.add(r.b, -1); } }
    }
    for (const [id, role] of Object.entries(g.revealed)) {
      const team = E.TEAM[role]; this.trust[id] = team === me.team ? 15 : -15;
    }
    // learn from enacted policies (public)
    const log = g.policyLog;
    for (; this.seenLog < log.length; this.seenLog++) {
      const e = log[this.seenLog];
      if (!e.gov) continue;
      const v = (VALUE[me.team] || VALUE.liberal)[e.card];
      const L = +(process.env.LEARN || 0.5); this.add(e.gov[1], v * 0.9 * L); this.add(e.gov[0], v * 0.5 * L);
    }
  }
}

function brainOf(room, p, rnd, mode) {
  room._brains = room._brains || {};
  if (!room._brains[p.id]) room._brains[p.id] = new Brain(room, p, rnd, mode);
  const b = room._brains[p.id]; b.refresh(); return b;
}

// returns list of [player, action] that are pending right now
function nextMoves(room, rnd, mode) {
  const g = room.game; const moves = [];
  const al = room.players.filter((p) => p.alive);
  const B = (p) => brainOf(room, p, rnd, mode);
  const smart = mode === 'smart';
  const BLUFF = +(process.env.BLUFF || 0.3), BLUFF_K = +(process.env.BLUFF_K || 0.35), NOISE = +(process.env.NOISE || 3);
  // team whose interests a legislator pursues right now (fascists/communists sometimes play "liberal" for cover)
  const effTeam = (p) => {
    if (!smart || !['legPres', 'legChanc', 'veto'].includes(g.phase)) return p.team;
    const partner = p.id === g.president ? g.chancellor : g.president;
    const ally = B(p).t(partner) >= 20;
    if (ally) return p.team;
    if (p.role === 'hitler' && g.tracks.F < (g.boards.hitlerZone || 3)) return 'liberal';
    if (p.team === 'fascist' && rnd() < BLUFF) return 'liberal';
    if (p.team === 'komunista' && rnd() < BLUFF_K) return 'liberal';
    return p.team;
  };
  const val = (p, c) => (VALUE[effTeam(p)] || VALUE.liberal)[c] + (smart ? 0 : rnd() * 10);
  const leastTrusted = (b, ids) => ids.slice().sort((x, y) => b.t(x) - b.t(y) + (rnd() - 0.5) * (smart ? 1.5 : 50))[0];
  const mostTrusted = (b, ids) => ids.slice().sort((x, y) => b.t(y) - b.t(x) + (rnd() - 0.5) * (smart ? 1.5 : 50))[0];

  switch (g.phase) {
    case 'roles':
      for (const p of room.players) {
        if (g.ready[p.id]) continue;
        if (p.role === 'kitten' && !g.kittens[p.id]) {
          const o = room.players.filter((x) => x !== p);
          const a = pick(o, rnd); let b2 = pick(o, rnd); while (b2 === a) b2 = pick(o, rnd);
          moves.push([p, { type: 'kitten', a: a.id, b: b2.id }]);
        } else moves.push([p, { type: 'ackRole' }]);
      }
      break;
    case 'nominate': {
      const p = E.P(room, g.presidentId); const b = B(p); const el = E.eligibleChancellors(room);
      let target = mostTrusted(b, el);
      if (smart && b.t(target) >= 20 && rnd() < +(process.env.COVER || 0.4)) target = mostTrusted(b, el.filter((id) => b.t(id) < 20)) || target;
      if (smart && p.team === 'fascist' && g.tracks.F >= (g.boards.hitlerZone || 3)) {
        const hitler = el.find((id) => E.knownFor(room, p)[id] === 'hitler');
        if (hitler) target = hitler;
      }
      moves.push([p, { type: 'nominate', target }]);
      break;
    }
    case 'vote':
      for (const p of al) {
        if (p.id in g.votes) continue;
        const b = B(p); let ja;
        if (!smart) ja = rnd() < 0.6;
        else {
          const k = E.knownFor(room, p);
          const nomHitler = k[g.nominee] === 'hitler';
          if (p.team === 'fascist' && g.tracks.F >= (g.boards.hitlerZone || 3) && nomHitler) ja = true;
          else if (p.id === g.presidentId || p.id === g.nominee) ja = true;
          else if ((p.team === 'fascist' || p.team === 'komunista') && rnd() < +(process.env.TEAMVOTE || 1)) {
            ja = b.t(g.presidentId) >= 20 || b.t(g.nominee) >= 20 || g.tracker >= 2;
          }
          else {
            const score = b.t(g.presidentId) * 0.4 + b.t(g.nominee) * (g.tracks.F >= (g.boards.hitlerZone || 3) ? 1.2 : 0.8);
            const need = g.tracker >= 2 ? -3 : (g.tracks.F >= (g.boards.hitlerZone || 3) && p.team !== 'fascist' ? 0.6 : -0.4);
            ja = score + (rnd() - 0.5) * NOISE > need;
          }
        }
        moves.push([p, { type: 'vote', ja }]);
      }
      break;
    case 'legPres': {
      const p = E.P(room, g.president);
      const worst = g.hand.map((c, i) => [val(p, c), i]).sort((a, b) => a[0] - b[0])[0][1];
      moves.push([p, { type: 'presDiscard', index: worst }]);
      break;
    }
    case 'legChanc': {
      const p = E.P(room, g.chancellor);
      const scored = g.hand.map((c, i) => [val(p, c), i]).sort((a, b) => b[0] - a[0]);
      if (g.tracks.F >= g.boards.vetoAt && !g.vetoRefused && scored[0][0] < 0 && rnd() < 0.7) moves.push([p, { type: 'vetoRequest' }]);
      else if (g.subMode === 'expansion' && g.emergency.EA > 0 && g.presDiscarded && val(p, g.presDiscarded) > scored[0][0] && rnd() < 0.5) moves.push([p, { type: 'emergency', card: 'EA', power: 'takeDiscard' }]);
      else moves.push([p, { type: 'chancEnact', index: scored[0][1] }]);
      break;
    }
    case 'veto': {
      const p = E.P(room, g.president);
      const bad = g.hand.every((c) => val(p, c) < 0);
      moves.push([p, { type: 'vetoAnswer', agree: bad || rnd() < 0.2 }]);
      break;
    }
    case 'act': {
      const pd = g.pending; const ts = E.pendingTargets(room);
      if (pd.kind === 'fistVote') {
        for (const p of al) if (!(p.id in pd.data.votes)) moves.push([p, { type: 'resolve', target: leastTrusted(B(p), pd.data.pair) }]);
        break;
      }
      const p = E.P(room, pd.actor); const b = B(p);
      const R = (x) => moves.push([p, { type: 'resolve', ...x }]);
      switch (pd.kind) {
        case 'investigate': R({ target: ts.slice().sort((x, y) => Math.abs(b.t(x)) - Math.abs(b.t(y)) + (rnd() - 0.5))[0] }); break;
        case 'showParty': R({ value: p.party === 'LF' ? 'L' : p.party === 'any' ? pick(['L', 'F', 'K'], rnd) : p.party }); break;
        case 'seeResult': case 'peek': case 'viewDiscard': R({}); break;
        case 'special': R({ target: mostTrusted(b, ts) }); break;
        case 'kill': case 'smuggler': {
          const tgt = leastTrusted(b, ts);
          if (!tgt || (pd.kind === 'smuggler' || pd.data.optional) && b.t(tgt) > -1.5 && smart) R({ skip: true }); else R({ target: tgt });
          break;
        }
        case 'grandma': R({ target: leastTrusted(b, ts) }); break;
        case 'lib1': R({ value: rnd() < 0.3 ? 'yes' : 'no' }); break;
        case 'lib2': { const c = pd.data.cards; R({ value: val(p, c[0]) >= val(p, c[1]) ? 0 : 1 }); break; }
        case 'anTrack': R({ value: smart ? TRACK_PREF[p.team] : pick(['L', 'F', 'K'], rnd) }); break;
        case 'lib3': R({ target: leastTrusted(b, ts) }); break;
        case 'lib3answer': R({ value: smart ? (p.team === 'fascist' || p.team === 'anarchista' ? 'deny' : 'reveal') : pick(['reveal', 'deny'], rnd) }); break;
        case 'lib4': R({ target: leastTrusted(b, ts) }); break;
        case 'lib4kill': R({ value: !smart ? pick(['yes', 'no'], rnd) : (b.t(pd.data.target) < -1 ? 'yes' : 'no') }); break;
        case 'kom2': {
          const order = pd.data.cards.map((c, i) => [val(p, c), i]).sort((a, b2) => b2[0] - a[0]).map((x) => x[1]);
          const v = []; v[order[0]] = 'top'; v[order[1]] = 'shuffle'; v[order[2]] = 'bottom'; R({ value: v }); break;
        }
        case 'kom3': if (!ts.length) R({ target: null }); else R({ target: leastTrusted(b, ts) }); break;
        case 'kom4': R({ target: mostTrusted(b, ts) }); break;
        case 'kom4exec': R({ target: leastTrusted(b, ts) }); break;
        case 'anBonus': R({ value: smart ? (rnd() < 0.25 ? 'fist' : rnd() < 0.2 ? 'roshambo' : 'none') : pick(['none', 'fist', 'roshambo'], rnd) }); break;
        case 'roshambo': { const a = pick(ts, rnd); let c = pick(ts, rnd); while (c === a) c = pick(ts, rnd); R({ a, b: c }); break; }
        case 'fistPick': {
          const ring = room.players.filter((x) => x.alive).map((x) => x.id);
          const i = Math.floor(rnd() * ring.length); R({ a: ring[i], b: ring[(i + 1) % ring.length] }); break;
        }
        default: throw new Error('bot cannot handle ' + pd.kind);
      }
      break;
    }
  }
  // occasionally exercise emergency powers (14+ players)
  if (g.subMode === 'expansion' && ['legPres', 'legChanc'].includes(g.phase) && rnd() < (smart ? 0.05 : 0.15)) {
    const pres = E.P(room, g.president);
    if (g.emTop1 && g.emTop1.actor === pres.id) moves.unshift([pres, { type: 'emergency', card: 'A48', power: 'top1Decide', discard: rnd() < 0.5 }]);
    else if (g.emergency.A48 > 0) {
      const power = pick(['top1', 'top3', 'mark', 'pardon'], rnd);
      const marked = Object.keys(g.marks);
      const tgt = power === 'pardon' ? marked[0] : pick(al.filter((x) => x !== pres), rnd).id;
      if (power !== 'pardon' || tgt) moves.unshift([pres, { type: 'emergency', card: 'A48', power, target: tgt }]);
    }
  }
  return moves;
}

module.exports = { nextMoves, VALUE };
