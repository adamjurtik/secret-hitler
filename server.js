'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const E = require('./engine');

const PORT = process.env.PORT || 3000;
const PUBLIC = fs.existsSync(path.join(__dirname, 'public', 'index.html')) ? path.join(__dirname, 'public') : __dirname;
const ROOM_TTL = 6 * 60 * 60 * 1000;
const rooms = new Map();
const fail = (code) => { throw new E.GameError(code); };

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf'
};
// never serve server-side source or tests
const PRIVATE_FILES = new Set(['/server.js', '/engine.js', '/package.json', '/package-lock.json']);

const token = () => crypto.randomBytes(18).toString('base64url');
function genCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = ''; for (let i = 0; i < 4; i++) c += A[crypto.randomInt(A.length)]; } while (rooms.has(c));
  return c;
}
function cleanName(n) {
  n = String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 18);
  if (!n) fail('nameRequired');
  return n;
}
function createRoom(mode, subMode) {
  const room = E.createRoomState(genCode(), mode, subMode);
  room.onClose = (tok, reason) => closeClients(room, tok, reason);
  rooms.set(room.code, room);
  return room;
}
function addPlayer(room, name) {
  if (room.status !== 'lobby') fail('gameRunning');
  if (room.players.length >= 20) fail('roomFull');
  name = cleanName(name);
  if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail('nameTaken');
  const p = { id: 'p' + room.nextPid++, token: token(), name, alive: true, role: null, party: null };
  room.players.push(p);
  return p;
}

const isOnline = (room) => (tok) => (room.clients.get(tok) || new Set()).size > 0;
function send(res, obj) { res.write('data: ' + JSON.stringify(obj) + '\n\n'); }
function broadcast(room) {
  room.lastActive = Date.now();
  for (const [tok, set] of room.clients) {
    if (!E.who(room, tok)) continue;
    const v = E.view(room, tok, isOnline(room));
    for (const res of set) send(res, v);
  }
}
function closeClients(room, tok, reason) {
  const set = room.clients.get(tok);
  if (set) for (const res of set) { send(res, { closed: reason }); res.end(); }
  room.clients.delete(tok);
}

function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 8192) { reject(new E.GameError('tooLarge')); req.destroy(); } });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch { reject(new E.GameError('badJson')); } });
  });
}
function getRoom(code) {
  const room = rooms.get(String(code || '').toUpperCase().trim());
  if (!room) fail('noRoom');
  return room;
}

async function api(req, res, url) {
  const route = url.pathname;
  if (req.method === 'POST' && route === '/api/create') {
    const b = await readBody(req);
    const mode = b.mode === 'board' ? 'board' : 'personal';
    if (mode === 'personal') cleanName(b.name);
    const room = createRoom(mode, b.subMode);
    let tok;
    if (mode === 'board') { room.boardToken = tok = token(); room.hostId = 'board'; }
    else { const p = addPlayer(room, b.name); room.hostId = p.id; tok = p.token; }
    return json(res, 200, { code: room.code, token: tok });
  }
  if (req.method === 'POST' && route === '/api/join') {
    const b = await readBody(req);
    const room = getRoom(b.code);
    const p = addPlayer(room, b.name);
    room.chat.push({ id: ++room.chatSeq, sys: 'sysJoined', params: { name: p.name }, t: Date.now() });
    broadcast(room);
    return json(res, 200, { code: room.code, token: p.token });
  }
  if (req.method === 'GET' && route === '/api/check') {
    const room = rooms.get(String(url.searchParams.get('code') || '').toUpperCase());
    return json(res, 200, { ok: !!(room && E.who(room, url.searchParams.get('token'))) });
  }
  if (req.method === 'GET' && route === '/api/stream') {
    const room = getRoom(url.searchParams.get('code'));
    const tok = url.searchParams.get('token');
    if (!E.who(room, tok)) fail('badToken');
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    if (!room.clients.has(tok)) room.clients.set(tok, new Set());
    const set = room.clients.get(tok);
    const wasOffline = set.size === 0;
    set.add(res);
    if (wasOffline) broadcast(room); else send(res, E.view(room, tok, isOnline(room)));
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* closed */ } }, 25000);
    req.on('close', () => {
      clearInterval(ping);
      set.delete(res);
      if (set.size === 0) { room.clients.delete(tok); if (rooms.has(room.code)) broadcast(room); }
    });
    return;
  }
  if (req.method === 'POST' && route === '/api/action') {
    const b = await readBody(req);
    const room = getRoom(b.code);
    const w = E.who(room, b.token);
    if (!w) fail('badToken');
    const a = b.action || {};
    if (a.type === 'closeRoom') {
      if (!w.isHost) fail('hostOnly');
      for (const tok of [...room.clients.keys()]) closeClients(room, tok, 'roomClosed');
      rooms.delete(room.code);
      return json(res, 200, { ok: true });
    }
    E.act(room, w, a);
    broadcast(room);
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: 'notFound' });
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/' || !path.extname(p)) p = '/index.html';
  if (PRIVATE_FILES.has(p) || p.startsWith('/test')) { res.writeHead(404); return res.end('Not found'); }
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) {
    try { await api(req, res, url); }
    catch (e) {
      if (e instanceof E.GameError) json(res, 400, { error: e.message });
      else { console.error(e); json(res, 500, { error: 'server' }); }
    }
    return;
  }
  serveStatic(req, res, url);
});

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) if (now - room.lastActive > ROOM_TTL && room.clients.size === 0) rooms.delete(code);
}, 10 * 60 * 1000).unref();

if (require.main === module) {
  server.listen(PORT, () => console.log('Secret Hitler server on http://localhost:' + PORT));
}
module.exports = { server, rooms };
