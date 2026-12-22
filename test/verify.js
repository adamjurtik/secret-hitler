'use strict';
// Deterministic rule checks: node test/verify.js
const E = require('../engine');
let pass = 0, failN = 0;
const ok = (cond, msg) => { if (cond) pass++; else { failN++; console.error('FAIL:', msg); } };

function room(sub, roles) {
  const r = E.createRoomState('T', 'personal', sub);
  roles.forEach((_, i) => r.players.push({ id: 'p' + (i + 1), token: 't' + i, name: 'P' + (i + 1), alive: true }));
  r.hostId = 'p1';
  E.act(r, { player: r.players[0], isHost: true }, { type: 'start' });
  // force roles
  r.players.forEach((p, i) => { const ro = roles[i]; Object.assign(p, { role: ro, origRole: ro, team: E.TEAM[ro], party: { liberal: 'L', fascist: 'F', komunista: 'K', anarchista: 'any', kapitalista: 'LF' }[E.TEAM[ro]], otto: ro === 'otto' }); });
  r.game.kittens = {};
  E.beginElection(r, true);
  return r;
}
const A = (r, id, a) => E.act(r, { player: E.P(r, id), isHost: id === 'p1' }, a);
const throws = (f) => { try { f(); return false; } catch (e) { return e instanceof E.GameError; } };

/* role tables */
for (let n = 5; n <= 10; n++) { const [l, f] = E.BASE_ROLES[n]; ok(l + f + 1 === n, 'classic roles sum ' + n); }
for (let n = 6; n <= 20; n++) {
  const c = E.expansionRoleCounts(n); ok(Object.values(c).reduce((a, b) => a + b, 0) === n, 'expansion roles sum ' + n);
  ok(c.hitler === 1 && c.handler === 1, 'one hitler/handler ' + n);
}
ok(JSON.stringify(E.policyCounts(7, 'expansion')) === '{"L":5,"F":9,"K":7,"A":0}', 'deck 6-8');
ok(JSON.stringify(E.policyCounts(12, 'expansion')) === '{"L":5,"F":10,"K":7,"A":0}', 'deck 9-15');
ok(JSON.stringify(E.policyCounts(18, 'expansion')) === '{"L":4,"F":9,"K":6,"A":4}', 'deck 16-20');
ok(E.boards(6, 'expansion').F.length === 6 && E.boards(9, 'expansion').F.length === 7, 'fascist board length');
ok(E.boards(7, 'classic').F.join() === ',investigate,special,presKill,presKill,win', 'classic 7-8 board');

/* classic: Hitler knowledge & party cards */
{
  const r6 = room('classic', ['liberal', 'liberal', 'liberal', 'liberal', 'fascist', 'hitler']);
  ok(E.knownFor(r6, E.P(r6, 'p6')).p5 === 'fascist', 'hitler knows fascist in 6p');
  const r7 = room('classic', ['liberal', 'liberal', 'liberal', 'liberal', 'fascist', 'fascist', 'hitler']);
  ok(Object.keys(E.knownFor(r7, E.P(r7, 'p7'))).length === 0, 'hitler does not know fascists in 7p');
  ok(E.knownFor(r7, E.P(r7, 'p5')).p7 === 'hitler' && E.knownFor(r7, E.P(r7, 'p5')).p6 === 'fascist', 'fascist knows team');
  ok(E.view(r7, 't6').private.party === 'F' && E.view(r7, 't0').private.party === 'L' && E.view(r7, 't6').private.role === 'hitler', 'party card matches role');
}

/* classic investigation shows result to the president */
{
  const r = room('classic', ['liberal', 'liberal', 'liberal', 'liberal', 'fascist', 'fascist', 'hitler', 'liberal', 'liberal']);
  const g = r.game; g.president = 'p1'; g.chancellor = 'p2';
  g.phase = 'act'; g.pending = { kind: 'investigate', actor: 'p1', data: {}, pub: {} };
  A(r, 'p1', { type: 'resolve', target: 'p5' });
  const v = E.view(r, 't0');
  ok(v.private.task && v.private.task.kind === 'seeResult' && v.private.task.data.party === 'F' && v.private.task.data.target === 'p5', 'investigation result visible');
  ok(v.private.results.some((x) => x.type === 'investigate' && x.target === 'p5'), 'investigation stored in notes');
  ok(r.chat.some((m) => m.sys === 'sysInvestigate'), 'investigation in chat log');
  A(r, 'p1', { type: 'resolve' });
  ok(g.phase === 'nominate', 'continues after investigation');
}

/* lobby reorder */
{
  const r = E.createRoomState('T', 'personal', 'classic');
  ['a', 'b', 'c'].forEach((x, i) => r.players.push({ id: x, token: x, name: x }));
  r.hostId = 'a';
  E.act(r, { player: r.players[0], isHost: true }, { type: 'movePlayer', target: 'c', dir: -1 });
  ok(r.players.map((p) => p.id).join('') === 'acb', 'host moves player up');
  ok(throws(() => E.act(r, { player: r.players[1], isHost: false }, { type: 'movePlayer', target: 'a', dir: 1 })), 'non-host cannot move');
}

/* expansion knowledge */
const X10 = ['liberal', 'otto', 'kitten', 'fascist', 'hitler', 'grandma', 'handler', 'smuggler', 'liberal', 'liberal'];
{
  const r = room('expansion', X10);
  const k = (id) => E.knownFor(r, E.P(r, id));
  ok(k('p4').p5 === 'hitler' && k('p4').p6 === 'fascist', 'fascist sees hitler + grandma as fascist');
  ok(Object.keys(k('p6')).join() === 'p5', 'grandma knows only hitler');
  ok(Object.keys(k('p5')).length === 0, 'hitler knows nobody at 10p');
  ok(k('p7').p8 === 'komunista' && k('p8').p7 === 'komunista', 'communists see each other as plain communist');
  ok(k('p1').p2 === 'otto' && k('p7').p2 === 'otto' && !k('p4').p2, 'libs+comms know otto, fascists do not');
  ok(E.view(r, 't7').private.party === 'K', 'smuggler party K');
}

/* grandma redirects a kill; otto death = fascist win */
{
  const r = room('expansion', X10); const g = r.game;
  g.president = 'p1'; g.chancellor = 'p9'; g.phase = 'act'; g.pending = { kind: 'kill', actor: 'p1', data: { optional: true }, pub: { by: 'president' } };
  A(r, 'p1', { type: 'resolve', target: 'p6' });
  ok(g.pending && g.pending.kind === 'grandma' && E.P(r, 'p6').alive, 'grandma survives and chooses');
  A(r, 'p6', { type: 'resolve', target: 'p2' });
  ok(r.status === 'ended' && g.winner === 'fascist' && g.reason === 'ottoKilled', 'otto death -> fascists win');
}

/* hitler death with monarchist -> dictator, auto liberal, RK dies, dictator skipped */
{
  const roles = ['liberal', 'otto', 'kitten', 'fascist', 'hitler', 'grandma', 'handler', 'smuggler', 'liberal', 'liberal', 'liberal', 'monarchista'];
  const r = room('expansion', roles); const g = r.game;
  // convert p4 (fascist) by handler
  g.phase = 'act'; g.pending = { kind: 'kom3', actor: 'p7', data: { tried: [] }, pub: {} };
  A(r, 'p7', { type: 'resolve', target: 'p5' }); // fake success on hitler
  ok(!g.pending || g.pending.kind !== 'kom3', 'hitler pick spends the power');
  ok(E.P(r, 'p5').role === 'hitler' && E.P(r, 'p5').party !== 'K', 'hitler unchanged');
  ok(E.knownFor(r, E.P(r, 'p7')).p5 === 'komunista', 'communists think hitler converted');
  ok(g.priv.p5.some((x) => x.type === 'convertTried'), 'hitler is told');
  g.phase = 'act'; g.pending = { kind: 'kom3', actor: 'p7', data: { tried: [] }, pub: {} };
  A(r, 'p7', { type: 'resolve', target: 'p4' });
  ok(E.P(r, 'p4').role === 'rote_kapelle' && E.P(r, 'p4').party === 'K', 'fascist becomes rote kapelle');
  ok(E.knownFor(r, E.P(r, 'p7')).p4 === 'rote_kapelle' && !E.knownFor(r, E.P(r, 'p8')).p4, 'only handler knows RK');
  ok(E.knownFor(r, E.P(r, 'p4')).p8 === 'komunista' && E.knownFor(r, E.P(r, 'p4')).p5 === 'hitler', 'RK knows comms + hitler');
  ok(E.knownFor(r, E.P(r, 'p6')).p5 === 'hitler', 'still fine');
  g.president = 'p1'; g.chancellor = 'p9'; g.phase = 'act'; g.pending = { kind: 'kill', actor: 'p1', data: { optional: true }, pub: { by: 'president' } };
  const L0 = g.tracks.L;
  A(r, 'p1', { type: 'resolve', target: 'p5' });
  ok(r.status === 'playing' && g.dictator === 'p12', 'monarchist becomes dictator');
  ok(g.tracks.L === L0 + 1, 'liberal policy auto-enacted');
  ok(!E.P(r, 'p4').alive, 'rote kapelle dies with hitler');
  ok(!E.eligibleChancellors(r).includes('p12'), 'dictator not eligible');
  for (let i = 0; i < 15; i++) { ok(g.presidentId !== 'p12', 'dictator never president'); E.beginElection(r); }
  g.pending = { kind: 'kill', actor: 'p1', data: { optional: true }, pub: {} }; g.phase = 'act'; g.president = 'p1'; g.chancellor = 'p9';
  A(r, 'p1', { type: 'resolve', target: 'p12' });
  ok(g.winner === 'libkom' && g.winners.includes('p1') && g.winners.includes('p7') && !g.winners.includes('p12'), 'dictator death -> lib+kom');
}

/* communist power 1 blocks government executions */
{
  const r = room('expansion', X10); const g = r.game;
  g.noGovKill = true; g.president = 'p1'; g.chancellor = 'p9';
  g.phase = 'act'; g.pending = { kind: 'kill', actor: 'p9', data: { optional: true }, pub: {} };
  ok(!E.pendingTargets(r).includes('p1'), 'chancellor cannot kill president');
  ok(throws(() => A(r, 'p9', { type: 'resolve', target: 'p1' })), 'rejected');
}

/* anarchist policy chosen by chancellor; chaos anarchist wins */
{
  const roles = ['liberal', 'otto', 'kitten', 'fascist', 'hitler', 'grandma', 'handler', 'smuggler', 'liberal', 'liberal', 'liberal', 'monarchista', 'komunista', 'liberal', 'komunista', 'anarchista'];
  const r = room('expansion', roles); const g = r.game;
  g.president = 'p1'; g.chancellor = 'p9'; g.phase = 'legChanc'; g.hand = ['A', 'F'];
  A(r, 'p9', { type: 'chancEnact', index: 0 });
  ok(g.pending && g.pending.kind === 'anTrack' && g.pending.actor === 'p9', 'chancellor picks track');
  A(r, 'p9', { type: 'resolve', value: 'L' });
  ok(g.tracks.L === 1 && g.anElected === 1, 'A on liberal track');
  ok(g.pending && g.pending.kind === 'lib1', 'track power triggers');
  g.pending = null; E.beginElection(r);
  g.deck.unshift('A'); g.tracker = 2; g.nominee = E.eligibleChancellors(r)[0]; g.phase = 'vote';
  r.players.filter((p) => p.alive).forEach((p) => A(r, p.id, { type: 'vote', ja: false }));
  ok(g.winner === 'anarchista' && g.winners.join() === 'p16', 'chaos anarchist -> anarchist wins');
}

/* roshambo swaps seats */
{
  const r = room('expansion', X10); const g = r.game;
  g.president = 'p1'; g.phase = 'act'; g.pending = { kind: 'roshambo', actor: 'p1', data: {}, pub: {} };
  A(r, 'p1', { type: 'resolve', a: 'p2', b: 'p5' });
  ok(r.players[1].id === 'p5' && r.players[4].id === 'p2', 'seats swapped');
}

/* emergency powers count and mark */
{
  const roles = Object.entries(E.expansionRoleCounts(16)).flatMap(([k, c]) => Array(c).fill(k));
  const r = room('expansion', roles); const g = r.game;
  ok(g.emergency.A48 === 3 && g.emergency.EA === 3, '16p -> 3+3 emergency powers');
  g.president = 'p1'; g.chancellor = 'p2'; g.phase = 'legPres';
  A(r, 'p1', { type: 'emergency', card: 'A48', power: 'mark', target: 'p3' });
  ok(g.marks.p3 && g.emergency.A48 === 2, 'mark placed');
  A(r, 'p1', { type: 'emergency', card: 'A48', power: 'pardon', target: 'p3' });
  ok(!g.marks.p3, 'pardon clears');
  ok(throws(() => A(r, 'p2', { type: 'emergency', card: 'A48', power: 'top3' })), 'chancellor cannot use Article 48');
}

/* investigation of capitalist: target chooses card */
{
  const roles = Object.entries(E.expansionRoleCounts(19)).flatMap(([k, c]) => Array(c).fill(k));
  const r = room('expansion', roles); const g = r.game;
  const cap = r.players.find((p) => p.role === 'kapitalista').id; const pres = r.players.find((p) => p.id !== cap).id;
  g.president = pres; g.phase = 'act'; g.pending = { kind: 'investigate', actor: pres, data: {}, pub: {} };
  A(r, pres, { type: 'resolve', target: cap });
  ok(g.pending.kind === 'showParty' && g.pending.actor === cap && g.pending.data.options.join() === 'L,F', 'capitalist picks L/F');
  A(r, cap, { type: 'resolve', value: 'F' });
  ok(g.pending.kind === 'seeResult' && g.pending.data.party === 'F', 'president sees chosen card');
}

/* v4.1 balance + kitten */
{
  const r = room('expansion', X10); const g = r.game;
  g.phase = 'roles'; g.kittens = { p3: false }; g.ready = {};
  A(r, 'p3', { type: 'kitten', a: 'p4', b: 'p5' });
  const n = E.view(r, 't3').private.results.find((x) => x.type === 'kittenAsked');
  ok(n && !('kitten' in n), 'kitten target does not learn who the kitten is');
  ok(E.view(r, 't2').private.results[0].same === true, 'kitten learns same team');
  E.beginElection(r, true);
  g.tracks.F = 2; g.nominee = E.eligibleChancellors(r).includes('p5') ? 'p5' : null;
  if (g.nominee) { g.phase = 'vote'; r.players.forEach((p) => A(r, p.id, { type: 'vote', ja: true })); ok(g.winner === 'fascist' && g.reason === 'hitlerElected', 'hitler zone after 2nd fascist policy'); }
}
{
  const roles = Object.entries(E.expansionRoleCounts(19)).flatMap(([k, c]) => Array(c).fill(k));
  const r = room('expansion', roles); const g = r.game;
  const an = r.players.find((p) => p.role === 'anarchista').id, cap = r.players.find((p) => p.role === 'kapitalista').id;
  g.anElected = 3; g.tracks.L = 4; g.president = 'p1'; g.chancellor = 'p2';
  g.steps = []; g.pending = null;
  g.phase = 'legChanc'; g.hand = ['L', 'F']; g.chancellor = r.players.find((p) => p.alive && p.id !== an && p.id !== g.president).id;
  A(r, g.chancellor, { type: 'chancEnact', index: 0 });
  ok(g.winner === 'liberal' && g.winners.includes(an) && !g.winners.includes(cap), 'anarchist co-wins after 3 elected A; capitalist then loses');
}
console.log(`verify: ${pass} passed, ${failN} failed`);
if (failN) process.exitCode = 1;
