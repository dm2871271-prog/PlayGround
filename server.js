// FREEFIRE BANGLADESH — authoritative game server
// Zero-dependency Node.js server: static hosting + REST account API + RFC6455 WebSockets.
// All match simulation (movement, damage, zone, vehicles, loot-free survival) runs here.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { generateWorld, heightAt, BOT_NAMES, SKINS, MODES, WORLD_SEED, BOUNDARY } from './map.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

// ------------------------------------------------------------------ accounts
let db = { secret: crypto.randomBytes(32).toString('hex'), accounts: {} };
try {
  if (fs.existsSync(DB_FILE)) db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  if (!db.secret) db.secret = crypto.randomBytes(32).toString('hex');
  if (!db.accounts) db.accounts = {};
} catch { /* start fresh on corrupt data */ }
let saveTimer = null;
function saveDb() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1)); } catch (e) { console.error('db save failed', e.message); }
  }, 400);
}

const DEFAULT_FRIENDS = ['Tisha_Rajshahi', 'Arif_Sylhet', 'Mehedi_Dhaka'];
const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32, { N: 4096, r: 8, p: 1 }).toString('hex');
const levelFor = (xp) => 1 + Math.floor(xp / 300);
const rankFor = (level) => level >= 14 ? 'Delta Legend' : level >= 9 ? 'Sundarban Striker' : level >= 5 ? 'River Raider' : level >= 2 ? 'Tea Country Scout' : 'Delta Rookie';
function signToken(name) {
  const body = Buffer.from(JSON.stringify({ sub: name, iat: Date.now(), exp: Date.now() + 30 * 864e5 })).toString('base64url');
  const sig = crypto.createHmac('sha256', db.secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}
function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const want = crypto.createHmac('sha256', db.secret).update(body).digest('base64url');
  try {
    if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!data.exp || data.exp < Date.now()) return null;
    return db.accounts[data.sub.toLowerCase()] || null;
  } catch { return null; }
}
function newAccount(name, pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const acc = {
    name, salt, hash: pin ? hashPin(pin, salt) : null, guest: !pin, skin: Math.floor(Math.random() * SKINS.length),
    xp: 0, stats: { matches: 0, wins: 0, kills: 0, bestPlacement: 50, top5: 0 },
    friends: DEFAULT_FRIENDS.map((n) => ({ name: n, bot: true })), created: Date.now(),
  };
  db.accounts[name.toLowerCase()] = acc; saveDb(); return acc;
}
function profileOf(acc) {
  const level = levelFor(acc.xp);
  return {
    name: acc.name, guest: !!acc.guest, skin: acc.skin || 0, level, xp: acc.xp, xpNext: level * 300, rank: rankFor(level),
    stats: acc.stats, friends: acc.friends.map((f) => ({ name: f.name, bot: !!f.bot })),
  };
}
function publicNameOk(name) { return typeof name === 'string' && /^[A-Za-z0-9_]{3,16}$/.test(name); }
function randomGuestName() {
  const prefixes = ['Rider', 'Delta', 'Tiger', 'Ranger', 'Falcon', 'Surfer', 'Scout', 'Nawab'];
  for (let i = 0; i < 30; i++) {
    const n = `${prefixes[crypto.randomInt(prefixes.length)]}_${crypto.randomInt(1000, 9999)}`;
    if (!db.accounts[n.toLowerCase()]) return n;
  }
  return 'Rider_' + crypto.randomInt(10000, 99999);
}

// ------------------------------------------------------------------ HTTP API
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };
const BLOCKED = new Set(['server.js', 'package.json', 'package-lock.json', 'start.sh', 'capture.sh', 'startup.sh', 'capacitor.config.json']);
const authAttempts = new Map();
function rateLimited(ip) {
  const now = Date.now(); const rec = authAttempts.get(ip) || { n: 0, reset: now + 300000 };
  if (now > rec.reset) { rec.n = 0; rec.reset = now + 300000; }
  rec.n++; authAttempts.set(ip, rec); return rec.n > 40;
}
function sendJson(res, status, obj, extra = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(body);
}
function readBody(req, limit = 16384) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
}
const ipOf = (req) => (req.socket.remoteAddress || 'unknown').replace('::ffff:', '');

async function handleApi(req, res, url) {
  cors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const ip = ipOf(req);
  try {
    if (url.pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, service: 'FREEFIRE BANGLADESH', online: authedClients().length, matches: matches.size, queued: queue.size, uptime: Math.floor(process.uptime()) });
    }
    if (url.pathname === '/api/auth' && req.method === 'POST') {
      if (rateLimited(ip)) return sendJson(res, 429, { error: 'Too many attempts. Please wait a few minutes.' });
      const body = await readBody(req);
      if (body.guest) {
        const name = randomGuestName(); const acc = newAccount(name, null);
        return sendJson(res, 200, { token: signToken(acc.name), profile: profileOf(acc) });
      }
      const name = String(body.name || '').trim();
      const pin = String(body.pin || '');
      if (!publicNameOk(name)) return sendJson(res, 400, { error: 'Callsign must be 3–16 letters, numbers or underscores.' });
      if (!/^[0-9]{4,8}$/.test(pin)) return sendJson(res, 400, { error: 'Passcode must be 4–8 digits.' });
      let acc = db.accounts[name.toLowerCase()];
      if (acc && !acc.guest) {
        const want = Buffer.from(acc.hash, 'hex'), got = Buffer.from(hashPin(pin, acc.salt), 'hex');
        if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return sendJson(res, 401, { error: 'Wrong callsign or passcode.' });
        if (acc.name !== name) acc.name = name;
      } else if (acc && acc.guest) {
        // upgrading a guest callsign with a passcode
        acc.salt = crypto.randomBytes(16).toString('hex'); acc.hash = hashPin(pin, acc.salt); acc.guest = false;
      } else {
        if (acc) return sendJson(res, 409, { error: 'Choose another callsign.' });
        acc = newAccount(name, pin);
      }
      saveDb();
      return sendJson(res, 200, { token: signToken(acc.name), profile: profileOf(acc) });
    }
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const acc = verifyToken(token);
    if (url.pathname === '/api/me' && req.method === 'GET') {
      if (!acc) return sendJson(res, 401, { error: 'Session expired. Please sign in again.' });
      return sendJson(res, 200, { profile: profileOf(acc), online: authedClients().length });
    }
    if (!acc) return sendJson(res, 401, { error: 'Sign in required.' });
    if (url.pathname === '/api/profile' && req.method === 'POST') {
      const body = await readBody(req);
      if (Number.isInteger(body.skin) && body.skin >= 0 && body.skin < SKINS.length) acc.skin = body.skin;
      if (publicNameOk(body.name) && body.name.toLowerCase() === acc.name.toLowerCase()) acc.name = body.name;
      saveDb();
      return sendJson(res, 200, { profile: profileOf(acc) });
    }
    if (url.pathname === '/api/friends' && req.method === 'GET') {
      const onlineNames = new Map(authedClients().map((c) => [c.name.toLowerCase(), c.inMatch ? 'In match' : 'In lobby']));
      const friends = acc.friends.map((f, i) => {
        let state = onlineNames.get(f.name.toLowerCase());
        if (!state) {
          if (f.bot) state = ((f.name.charCodeAt(0) + f.name.length + Math.floor(Date.now() / 90000)) % 4 === 0) ? 'In match' : 'Online';
          else if (db.accounts[f.name.toLowerCase()]) state = 'Offline';
          else state = 'Offline';
        }
        return { name: f.name, bot: !!f.bot, status: state, online: state !== 'Offline', level: levelFor((db.accounts[f.name.toLowerCase()]?.xp) || ((f.name.charCodeAt(0) * 13) % 2400) + 120) };
      });
      return sendJson(res, 200, { friends, suggested: BOT_NAMES.filter((n) => !acc.friends.some((f) => f.name === n) && n.toLowerCase() !== acc.name.toLowerCase()).slice(0, 6) });
    }
    if (url.pathname === '/api/friends' && req.method === 'POST') {
      const body = await readBody(req);
      const name = String(body.name || '').trim();
      if (body.action === 'add') {
        if (!publicNameOk(name)) return sendJson(res, 400, { error: 'Enter a valid callsign (3–16 letters, numbers, underscores).' });
        if (name.toLowerCase() === acc.name.toLowerCase()) return sendJson(res, 400, { error: 'That is your own callsign.' });
        if (acc.friends.length >= 30) return sendJson(res, 400, { error: 'Friends list is full (30).' });
        if (acc.friends.some((f) => f.name.toLowerCase() === name.toLowerCase())) return sendJson(res, 409, { error: 'Already in your friends list.' });
        const exists = db.accounts[name.toLowerCase()]; const bot = BOT_NAMES.some((n) => n.toLowerCase() === name.toLowerCase());
        if (!exists && !bot) return sendJson(res, 404, { error: 'No player found with that callsign.' });
        acc.friends.push({ name: exists ? exists.name : BOT_NAMES.find((n) => n.toLowerCase() === name.toLowerCase()), bot: !exists }); saveDb();
        return sendJson(res, 200, { ok: true });
      }
      if (body.action === 'remove') {
        acc.friends = acc.friends.filter((f) => f.name.toLowerCase() !== name.toLowerCase()); saveDb();
        return sendJson(res, 200, { ok: true });
      }
    }
    if (url.pathname === '/api/leaderboard' && req.method === 'GET') {
      const rows = [];
      for (const a of Object.values(db.accounts)) if (!a.guest) rows.push({ name: a.name, xp: a.xp, level: levelFor(a.xp), wins: a.stats.wins, you: a.name === acc.name });
      BOT_NAMES.slice(0, 12).forEach((n, i) => rows.push({ name: n, xp: 3200 - i * 190 + (n.charCodeAt(2) % 90), level: levelFor(3200 - i * 190), wins: 26 - i, you: false }));
      rows.sort((a, b) => b.xp - a.xp);
      return sendJson(res, 200, { rows: rows.slice(0, 10) });
    }
    sendJson(res, 404, { error: 'Not found' });
  } catch (e) {
    sendJson(res, 400, { error: e.message === 'too large' ? 'Request too large.' : 'Invalid request.' });
  }
}

// ------------------------------------------------------------------ static files
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.resolve(ROOT, '.' + rel);
  if (!file.startsWith(ROOT + path.sep) || BLOCKED.has(path.basename(file)) || rel.startsWith('/data') || rel.startsWith('/.') || rel.includes('/.git')) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return;
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      if (!path.extname(rel)) {
        const fallback = path.join(ROOT, 'index.html');
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' }); fs.createReadStream(fallback).pipe(res);
      } else { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); }
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Content-Length': stat.size, 'Cache-Control': path.extname(file) === '.html' ? 'no-cache' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
    });
    fs.createReadStream(file).pipe(res);
  });
}

// ------------------------------------------------------------------ WebSocket (RFC 6455) minimal server
class WS {
  constructor(socket) {
    this.socket = socket; this.buf = Buffer.alloc(0); this.open = true; this.alive = true; this.buffered = 0;
    this.onmessage = null; this.onclose = null;
    socket.on('data', (c) => this.feed(c));
    socket.on('close', () => this.closed());
    socket.on('error', () => this.closed());
    socket.setNoDelay(true);
  }
  feed(chunk) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    if (this.buf.length > 131072) { this.close(1009); return; }
    while (this.open && this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0, len0 = b1 & 0x7f;
      let off = 2, len = len0;
      if (len0 === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len0 === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (len > 65536) { this.close(1009); return; }
      const need = off + (masked ? 4 : 0) + len;
      if (this.buf.length < need) return;
      let payload;
      if (masked) {
        const mask = this.buf.subarray(off, off + 4); off += 4;
        payload = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) payload[i] = this.buf[off + i] ^ mask[i & 3];
      } else payload = Buffer.from(this.buf.subarray(off, off + len));
      this.buf = this.buf.subarray(need);
      if (op === 0x8) { this.close(); return; }
      if (op === 0x9) { this.sendFrame(payload, 0xa); continue; }
      if (op === 0xa) { this.alive = true; continue; }
      if (op === 0x1 && fin) { try { this.onmessage?.(payload.toString('utf8')); } catch (e) { console.error('ws message error', e); } }
    }
  }
  sendFrame(data, op = 0x1) {
    if (!this.open) return;
    const len = data.length; let head;
    if (len < 126) { head = Buffer.from([0x80 | op, len]); }
    else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    try { this.socket.write(Buffer.concat([head, data])); this.buffered = this.socket.writableLength; } catch { this.closed(); }
  }
  send(text) { if (this.buffered > 262144) return; this.sendFrame(Buffer.from(text, 'utf8'), 0x1); }
  ping() { this.sendFrame(Buffer.alloc(0), 0x9); }
  close(code = 1000) {
    if (!this.open) return;
    try { const b = Buffer.alloc(2); b.writeUInt16BE(code, 0); this.sendFrame(b, 0x8); this.socket.end(); } catch {}
    this.closed();
  }
  closed() {
    if (!this.open) return; this.open = false; try { this.socket.destroy(); } catch {}
    this.onclose?.();
  }
  drop() { this.open = false; try { this.socket.destroy(); } catch {} this.onclose?.(); }
}

// ------------------------------------------------------------------ game state
let clientSeq = 0, matchSeq = 0;
const clients = new Map();          // clientId -> client
const queue = new Map();            // clientId -> { client, mode, joinedAt }
const matches = new Map();          // matchId -> match
const authedClients = () => [...clients.values()].filter((c) => c.account);

function send(client, obj) { if (client?.ws?.open) client.ws.send(JSON.stringify(obj)); }

function attachSocket(ws, req) {
  const id = ++clientSeq;
  const client = { id, ws, account: null, name: null, ip: ipOf(req), queueMode: null, qJoined: 0, match: null, playerId: null, tokenBucket: 90, lastRefill: Date.now(), closed: false, inMatch: false };
  clients.set(id, client);
  const authTimeout = setTimeout(() => { if (!client.account) ws.close(4001); }, 8000);
  ws.onmessage = (raw) => {
    const now = Date.now();
    client.tokenBucket = Math.min(120, client.tokenBucket + ((now - client.lastRefill) / 1000) * 40); client.lastRefill = now;
    if (client.tokenBucket < 1) return; client.tokenBucket -= 1;
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg.t !== 'string') return;
    if (!client.account) {
      if (msg.t === 'auth') {
        const acc = verifyToken(msg.token);
        if (!acc) { send(client, { t: 'authError', error: 'Session invalid or expired.' }); ws.close(4001); return; }
        clearTimeout(authTimeout); client.account = acc; client.name = acc.name;
        send(client, { t: 'welcome', profile: profileOf(acc), online: authedClients().length, you: id });
      }
      return;
    }
    handleMessage(client, msg, now);
  };
  ws.onclose = () => { if (!client.closed) handleDisconnect(client); };
}
function handleDisconnect(client) {
  if (client.closed) return; client.closed = true; clearTimeout(authTimeoutSafe(client));
  queue.delete(client.id);
  if (client.match && client.playerId != null) forfeitMatch(client);
  clients.delete(client.id);
}
function authTimeoutSafe() { return null; }

function handleMessage(client, msg, now) {
  if (msg.t === 'ping') { send(client, { t: 'pong', ct: msg.ct, st: now }); return; }
  if (msg.t === 'queue') {
    if (client.match) return;
    const mode = msg.mode === 'blitz' ? 'blitz' : 'classic';
    client.queueMode = mode; client.qJoined = now;
    queue.set(client.id, { client, mode, joinedAt: now });
    send(client, { t: 'queue', filled: 7, humans: 1, mode, wait: 0, search: 0 });
    return;
  }
  if (msg.t === 'cancelQueue') { queue.delete(client.id); client.queueMode = null; send(client, { t: 'queueCancelled' }); return; }
  if (msg.t === 'leave') { if (client.match) forfeitMatch(client); return; }
  if (msg.t === 'input') {
    const m = client.match; if (!m) return; const p = m.players.get(client.playerId); if (!p || !p.alive) return;
    const fin = (v, lim) => Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0;
    let mx = fin(msg.mx, 1), mz = fin(msg.mz, 1); const mag = Math.hypot(mx, mz); if (mag > 1) { mx /= mag; mz /= mag; }
    p.in = { mx, mz, sprint: !!msg.sprint, fire: !!msg.fire, yaw: fin(msg.yaw, 10), pitch: fin(msg.pitch, 1.2) };
    if (msg.jump) p.jumpQueued = true;
  }
  if (msg.t === 'vehicle') {
    const m = client.match; if (!m) return; const p = m.players.get(client.playerId); if (!p || !p.alive) return;
    if (p.vehicleId) {
      const v = m.vehicles.find((x) => x.id === p.vehicleId);
      if (v) {
        v.driver = null; p.vehicleId = null;
        const side = { x: v.x + Math.cos(v.yaw) * 2.8, z: v.z - Math.sin(v.yaw) * 2.8 };
        const pos = freeSpot(m.world, side.x, side.z, 0.6);
        p.x = pos.x; p.z = pos.z;
      }
      send(client, { t: 'toast', msg: 'Exited vehicle' });
    } else {
      let best = null, bd = 4.4;
      for (const v of m.vehicles) { if (v.driver != null) continue; const d = Math.hypot(v.x - p.x, v.z - p.z); if (d < bd) { bd = d; best = v; } }
      if (best) { best.driver = p.id; p.vehicleId = best.id; p.jump = 0; p.vy = 0; p.in.mx = 0; p.in.mz = 0; send(client, { t: 'toast', msg: `Driving ${best.name || 'Delta Jeep'}` }); }
      else send(client, { t: 'toast', msg: 'No free vehicle nearby' });
    }
  }
  if (msg.t === 'emote') {
    const m = client.match; if (!m) return; const p = m.players.get(client.playerId); if (p?.alive) { m.feed.push({ k: p.name, v: `👋 ${String(msg.text || 'Joy Bangla!').slice(0, 24)}`, w: 'emote' }); }
  }
}

function freeSpot(world, x, z, rad = 0.5) {
  let px = x, pz = z;
  for (let iter = 0; iter < 4; iter++) {
    for (const c of world.colliders) {
      if (Math.abs(px - c.x) < c.hw + rad && Math.abs(pz - c.z) < c.hd + rad) {
        const dx = px - c.x, dz = pz - c.z;
        const ox = c.hw + rad - Math.abs(dx), oz = c.hd + rad - Math.abs(dz);
        if (ox < oz) px += Math.sign(dx || 1) * ox; else pz += Math.sign(dz || 1) * oz;
      }
    }
  }
  const len = Math.hypot(px, pz); if (len > BOUNDARY - 1) { px *= (BOUNDARY - 1) / len; pz *= (BOUNDARY - 1) / len; }
  return { x: px, z: pz };
}

// ------------------------------------------------------------------ matchmaking
function tickQueue(now) {
  const waiting = [...queue.values()];
  if (!waiting.length) return;
  const readyModes = new Set();
  for (const q of waiting) {
    const wait = (now - q.joinedAt) / 1000;
    if (wait >= 2.4) readyModes.add(q.mode);
  }
  for (const q of waiting) {
    const wait = (now - q.joinedAt) / 1000;
    const humans = waiting.length;
    const p = Math.min(1, wait / 2.4);
    let filled = Math.min(50, Math.max(humans, Math.round(humans + (50 - humans) * (1 - Math.pow(1 - p, 2.2)) + (p > 0 ? 4 : 0))));
    filled = Math.min(50, filled);
    send(q.client, { t: 'queue', filled, humans, mode: q.mode, wait, ready: readyModes.has(q.mode) });
  }
  for (const mode of readyModes) {
    const group = waiting.filter((q) => q.mode === mode && (now - q.joinedAt) / 1000 >= 2.2).slice(0, 50);
    if (!group.length) continue;
    for (const q of group) queue.delete(q.client.id);
    createMatch(group, mode);
  }
}

const STAGES = [
  { wait: 20, shrink: 16, r: 86 },
  { wait: 10, shrink: 16, r: 62 },
  { wait: 9, shrink: 14, r: 40 },
  { wait: 7, shrink: 12, r: 20 },
  { wait: 5, shrink: 10, r: 5 },
  { wait: 3, shrink: 8, r: 0 },
];
const START_R = 114;

function zoneAt(match, now) {
  const real = (now - match.startedAt) / 1000 / match.mode.scale;
  let t = real, r = START_R;
  for (let i = 0; i < STAGES.length; i++) {
    const s = STAGES[i];
    if (t < s.wait) return { r, nextR: s.r, phase: 'wait', remaining: s.wait - t, stage: i + 1 };
    t -= s.wait;
    if (t < s.shrink) return { r: r + (s.r - r) * (t / s.shrink), nextR: s.r, phase: 'shrink', remaining: s.shrink - t, stage: i + 1 };
    t -= s.shrink; r = s.r;
  }
  return { r: 0, nextR: 0, phase: 'final', remaining: 0, stage: STAGES.length };
}

function createMatch(group, mode) {
  const matchId = 'M' + (++matchSeq);
  const seed = (WORLD_SEED + matchSeq * 7919) >>> 0;
  const world = seed === WORLD_SEED ? generateWorld(seed) : generateWorld(seed);
  const players = new Map();
  const humans = Math.min(50, group.length);
  const shuffledBots = [...BOT_NAMES].filter((n) => !group.some((q) => q.client.name.toLowerCase() === n.toLowerCase())).sort(() => Math.random() - 0.5);
  let botIdx = 0;
  for (let i = 0; i < 50; i++) {
    const sp = world.spawns[i % world.spawns.length];
    let name, bot, client = null, skin;
    if (i < humans) {
      const q = group[i]; client = q.client; name = client.name; bot = false; skin = client.account.skin || 0;
    } else { bot = true; name = shuffledBots[botIdx++ % shuffledBots.length] || `Bot_${i}`; skin = (i * 5 + 1) % SKINS.length; }
    const p = {
      id: i, name, bot, skin, x: sp.x, z: sp.z, y: 0, vy: 0, groundY: heightAt(sp.x, sp.z), yaw: sp.yaw, pitch: 0,
      hp: 100, alive: true, kills: 0, placement: 0, in: { mx: 0, mz: 0, sprint: false, fire: false, yaw: sp.yaw, pitch: 0 },
      jumpQueued: false, vehicleId: null, fireReady: 0, ammo: 30, reloadUntil: 0, lastDamage: 0, lastStep: 0, walk: 0,
      think: Math.random() * 0.5, target: null, nextShot: 0.8 + Math.random() * 2, strafe: 0, skinIdx: skin,
    };
    players.set(i, p);
    if (client) { client.match = matchId; client.playerId = i; client.inMatch = true; client.queueMode = null; }
  }
  const match = {
    id: matchId, mode, seed, world, players, humansLeft: humans, startedAt: Date.now(), tick: 0, shots: [], feed: [],
    vehicles: world.vehicles.map((v) => ({ ...v, driver: null })), alive: 50, ended: false, zone: { r: START_R, nextR: STAGES[0].r, phase: 'wait', remaining: STAGES[0].wait, stage: 1 },
  };
  matches.set(matchId, match);
  for (const [id, p] of players) {
    if (p.bot) continue;
    const client = group.find((q) => q.client.playerId === id && q.client.match === matchId)?.client || [...clients.values()].find((c) => c.match === matchId && c.playerId === id);
    if (!client) continue;
    send(client, {
      t: 'matchStart', matchId, seed, mode, you: id, startedAt: match.startedAt,
      players: [...players.values()].map((q) => ({ id: q.id, name: q.name, skin: q.skin, bot: q.bot })),
      vehicles: match.vehicles.map((v) => ({ id: v.id, x: v.x, z: v.z, yaw: v.yaw, color: v.color, name: v.name })),
      zone: match.zone, serverTime: Date.now(),
    });
  }
  console.log(`[match] ${matchId} ${mode} seed=${seed} humans=${humans} total=50`);
}

// ------------------------------------------------------------------ simulation
function moveWithCollision(world, x, z, dx, dz, radius = 0.5) {
  let nx = x + dx, nz = z + dz;
  for (let iter = 0; iter < 2; iter++) {
    for (const c of world.colliders) {
      const cx = c.x, cz = c.z;
      if (Math.abs(nx - cx) < c.hw + radius && Math.abs(nz - cz) < c.hd + radius) {
        const ox = c.hw + radius - Math.abs(nx - cx), oz = c.hd + radius - Math.abs(nz - cz);
        if (ox < oz) nx += Math.sign(nx - cx || 1) * ox; else nz += Math.sign(nz - cz || 1) * oz;
      }
    }
  }
  const len = Math.hypot(nx, nz);
  if (len > BOUNDARY) { nx *= BOUNDARY / len; nz *= BOUNDARY / len; }
  return { x: nx, z: nz };
}

function applyMove(p, dx, dz, speed, dt, world) {
  p.x += dx; p.z += dz;
  const pos = moveWithCollision(world, p.x - dx, p.z - dz, dx, dz, 0.5);
  p.x = pos.x; p.z = pos.z;
  p.groundY = heightAt(p.x, p.z);
}

function updateJump(p, dt) {
  if (p.jumpQueued) { if (p.y <= 0.001 && !p.vehicleId) { p.vy = 6.4; p.y = 0.01; } p.jumpQueued = false; }
  if (p.y > 0 || p.vy > 0) {
    p.vy -= 19 * dt; p.y += p.vy * dt;
    if (p.y <= 0) { p.y = 0; p.vy = 0; }
  }
}

function rayTarget(match, shooter, yaw, pitch) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const ox = shooter.x, oz = shooter.z, oy = shooter.groundY + shooter.y + 1.45;
  let best = null, bestD = 999;
  const maxRange = 48;
  for (const p of match.players.values()) {
    if (!p.alive || p.id === shooter.id) continue;
    const dx = p.x - ox, dz = p.z - oz; const dist = Math.hypot(dx, dz);
    if (dist < 0.6 || dist > maxRange) continue;
    const dot = (dx * fx + dz * fz) / dist;
    const half = Math.max(0.03, Math.min(0.18, Math.atan2(0.95 + dist * 0.014, dist)));
    if (dot < Math.cos(half)) continue;
    const aimY = oy + Math.tan(pitch) * dist;
    const targetY = p.groundY + p.y + 1.25;
    if (Math.abs(aimY - targetY) > 1.05 + dist * 0.055) continue;
    if (dist < bestD) { bestD = dist; best = p; }
  }
  return { target: best, dist: bestD, fx, fz, ox, oz, oy };
}

function damagePlayer(match, victim, amount, attacker, cause, now) {
  if (!victim.alive) return false;
  victim.hp = Math.max(0, victim.hp - amount); victim.lastDamage = now;
  if (victim.hp <= 0) { killPlayer(match, victim, attacker, cause); return true; }
  return false;
}

function killPlayer(match, victim, killer, cause) {
  if (!victim.alive) return;
  victim.alive = false; victim.hp = 0;
  if (victim.vehicleId) { const v = match.vehicles.find((x) => x.id === victim.vehicleId); if (v) v.driver = null; victim.vehicleId = null; }
  match.alive = Math.max(0, match.alive - 1);
  victim.placement = Math.max(1, match.alive);
  if (killer && killer !== victim) killer.kills++;
  match.feed.push({
    k: killer ? killer.name : (cause === 'zone' ? '☠ STORM' : '☠ DELTA'),
    v: victim.name, w: cause === 'zone' ? 'zone' : 'rifle', h: victim.bot ? 'bot' : 'human', ik: killer && !killer.bot, iv: !victim.bot,
  });
  if (!victim.bot) finalizeHuman(match, victim, { placement: victim.placement, won: false, killer: killer?.name || (cause === 'zone' ? 'The Storm' : 'The Delta') });
  // last one standing?
  if (match.alive <= 1) {
    const winner = [...match.players.values()].find((p) => p.alive);
    if (winner) {
      winner.placement = 1;
      if (!winner.bot) finalizeHuman(match, winner, { placement: 1, won: true, killer: null });
      else { winner.alive = true; }
    }
    match.ended = true; match.alive = 0;
  }
  // if nobody human remains, remove match
  if (![...match.players.values()].some((p) => !p.bot && p.alive) ) match.ended = true;
}

function finalizeHuman(match, p, result) {
  const client = [...clients.values()].find((c) => c.match === match.id && c.playerId === p.id);
  const acc = db.accounts[p.name.toLowerCase()] || client?.account;
  let xpGained = 40 + p.kills * 25 + (50 - result.placement) * 4 + (result.won ? 150 : 0);
  if (acc) {
    acc.stats.matches += 1; acc.stats.kills += p.kills;
    if (result.won) acc.stats.wins += 1;
    if (result.placement < acc.stats.bestPlacement) acc.stats.bestPlacement = result.placement;
    if (result.placement <= 5) acc.stats.top5 += 1;
    acc.xp += xpGained; saveDb();
  }
  p.alive = false;
  if (client) {
    client.match = null; client.playerId = null; client.inMatch = false;
    send(client, {
      t: 'matchEnd', placement: result.placement, total: 50, won: result.won, kills: p.kills, xpGained,
      killerName: result.killer, duration: Math.round((Date.now() - match.startedAt) / 1000), profile: acc ? profileOf(acc) : null,
    });
  }
}

function forfeitMatch(client) {
  const match = matches.get(client.match); const p = match?.players.get(client.playerId);
  if (match && p && p.alive) {
    const placement = Math.max(1, match.alive);
    p.alive = false; match.alive = Math.max(0, match.alive - 1);
    if (p.vehicleId) { const v = match.vehicles.find((x) => x.id === p.vehicleId); if (v) v.driver = null; p.vehicleId = null; }
    match.feed.push({ k: '⚑ DESERTER', v: p.name, w: 'leave', h: 'bot', ik: false, iv: true });
    if (client.closed) {
      const acc = db.accounts[p.name.toLowerCase()] || client.account;
      if (acc) { acc.stats.matches += 1; acc.stats.kills += p.kills; if (placement < acc.stats.bestPlacement) acc.stats.bestPlacement = placement; acc.xp += 30 + p.kills * 15; saveDb(); }
    } else {
      finalizeHuman(match, p, { placement, won: false, killer: 'Left match' });
    }
  }
  client.match = null; client.playerId = null; client.inMatch = false;
  if (match && ![...match.players.values()].some((q) => !q.bot && q.alive)) match.ended = true;
}

function fireWeapon(match, p, now) {
  if (!p.alive) return;
  if (p.reloadUntil) { if (now >= p.reloadUntil) { p.reloadUntil = 0; p.ammo = 30; } else return; }
  if (p.ammo <= 0) { p.reloadUntil = now + 1700; return; }
  if (now < p.fireReady) return;
  p.fireReady = now + 220;
  if (p.vehicleId) return; // hands on the wheel
  p.ammo--;
  const yaw = p.in.yaw, pitch = p.in.pitch;
  p.yaw = yaw; p.pitch = pitch;
  const r = rayTarget(match, p, yaw, pitch);
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let ex = p.x + fx * 30, ez = p.z + fz * 30;
  if (r.target) {
    const t = r.target;
    ex = t.x; ez = t.z;
    const dist = Math.hypot(t.x - p.x, t.z - p.z);
    let dmg = 26 + Math.random() * 9;
    if (dist > 32) dmg *= 0.8;
    const died = damagePlayer(match, t, dmg, p, 'rifle', now);
    match.shots.push({ s: p.id, t: t.id, hit: 1, kill: died ? 1 : 0, x1: p.x, z1: p.z, y1: p.groundY + p.y + 1.5, x2: ex, z2: ez, y2: t.groundY + t.y + 1.25 });
  } else {
    match.shots.push({ s: p.id, t: -1, hit: 0, kill: 0, x1: p.x, z1: p.z, y1: p.groundY + p.y + 1.5, x2: ex, z2: ez, y2: p.groundY + p.y + 1.45 + Math.tan(pitch) * 30 });
  }
  if (p.ammo <= 0) p.reloadUntil = now + 1700;
}

function botThink(match, b, now, zone) {
  const world = match.world;
  const distC = Math.hypot(b.x, b.z);
  const outside = distC > Math.max(2, zone.r - 3);
  b.think -= 0.05;
  if (b.think <= 0) {
    b.think = 0.25 + Math.random() * 0.5;
    if (outside || !b.target || Math.hypot(b.target.x - b.x, b.target.z - b.z) < 2.5) {
      // head for a point inside the safe zone (or random if already safe)
      let tx, tz, tries = 0;
      do {
        const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * Math.max(1, Math.min(zone.r * 0.72, zone.nextR + 9));
        tx = Math.cos(a) * rr; tz = Math.sin(a) * rr; tries++;
      } while (tries < 4 && world.waterDist(tx, tz) < 1.2);
      b.target = { x: tx, z: tz };
    }
    // threat search
    let best = null, bd = 25;
    for (const q of match.players.values()) {
      if (!q.alive || q.id === b.id) continue;
      const d = Math.hypot(q.x - b.x, q.z - b.z);
      if (d < bd) { bd = d; best = q; }
    }
    b.threat = best; b.threatDist = bd;
    b.strafe = (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.6 ? 1 : 0);
  }
  let mx = 0, mz = 0, speed = 4.3;
  const threat = b.threat;
  if (threat && threat.alive && b.threatDist < 26) {
    const dx = threat.x - b.x, dz = threat.z - b.z, d = Math.hypot(dx, dz) || 1;
    b.yaw = Math.atan2(-dx, -dz);
    mx = dx / d; mz = dz / d;
    if (outside) { /* keep running to zone, but shoot while moving */ }
    else if (b.strafe) { mx = (-dz / d) * b.strafe + (dx / d) * 0.25; mz = (dx / d) * b.strafe + (dz / d) * 0.25; }
    else if (d < 8) { mx = -dx / d * 0.4; mz = -dz / d * 0.4; }
    // shooting
    if (now >= b.nextShot) {
      b.nextShot = now + (threat.bot ? 0.85 + Math.random() * 0.7 : 1.25 + Math.random() * 0.9);
      const acc = threat.bot ? 0.42 : Math.max(0.10, 0.30 - d * 0.006);
      if (Math.random() < acc) {
        const dmg = threat.bot ? 15 + Math.random() * 12 : 7 + Math.random() * 6;
        const died = damagePlayer(match, threat, dmg, b, 'rifle', now);
        match.shots.push({ s: b.id, t: threat.id, hit: 1, kill: died ? 1 : 0, x1: b.x, z1: b.z, y1: b.groundY + 1.5, x2: threat.x, z2: threat.z, y2: threat.groundY + threat.y + 1.25 });
      } else {
        match.shots.push({ s: b.id, t: -1, hit: 0, kill: 0, x1: b.x, z1: b.z, y1: b.groundY + 1.5, x2: threat.x + (Math.random() - 0.5) * 4, z2: threat.z + (Math.random() - 0.5) * 4, y2: threat.groundY + 1.5 });
      }
    }
  } else if (outside || !b.target) {
    const dx = -b.x, dz = -b.z, d = Math.hypot(dx, dz) || 1;
    mx = dx / d; mz = dz / d; b.yaw = Math.atan2(-mx, -mz); speed = distC > zone.r + 10 ? 6.0 : 4.6;
  } else {
    const dx = b.target.x - b.x, dz = b.target.z - b.z, d = Math.hypot(dx, dz) || 1;
    mx = dx / d; mz = dz / d; b.yaw = Math.atan2(-mx, -mz); speed = b.strafe ? 3.2 : 4.1;
  }
  const len = Math.hypot(mx, mz);
  if (len > 0.01) {
    if (len > 1) { mx /= len; mz /= len; }
    const pos = moveWithCollision(world, b.x, b.z, mx * speed * 0.05, mz * speed * 0.05, 0.45);
    // if blocked, pick new target soon
    if (Math.hypot(pos.x - b.x, pos.z - b.z) < 0.005) { b.target = null; b.think = 0.05; }
    b.x = pos.x; b.z = pos.z; b.groundY = heightAt(b.x, b.z); b.walk += 1;
  }
}

let tickCount = 0;
function tickMatches(now) {
  tickCount++;
  for (const match of matches.values()) {
    if (match.ended) { cleanupMatch(match); continue; }
    const dt = 0.05, zone = zoneAt(match, now); match.zone = zone;
    const world = match.world;
    // humans
    for (const p of match.players.values()) {
      if (!p.alive || p.bot) continue;
      const inp = p.in; p.lastStep = now;
      p.yaw = inp.yaw; p.pitch = inp.pitch;
      if (p.vehicleId) {
        const v = match.vehicles.find((x) => x.id === p.vehicleId);
        if (v) {
          const mag = Math.hypot(inp.mx, inp.mz);
          if (mag > 0.05) {
            const sp = (inp.sprint ? 21 : 15);
            const pos = moveWithCollision(world, v.x, v.z, inp.mx * sp * dt, inp.mz * sp * dt, 1.5);
            v.x = pos.x; v.z = pos.z; v.yaw = Math.atan2(-inp.mx, -inp.mz); p.yaw = v.yaw;
            p.groundY = heightAt(v.x, v.z); p.walk += 1;
          }
          p.x = v.x; p.z = v.z; p.y = 0; p.vy = 0;
        }
      } else {
        const mag = Math.hypot(inp.mx, inp.mz);
        if (mag > 0.05) {
          const sp = inp.sprint ? 8.2 : 5.6;
          applyMove(p, inp.mx * sp * dt, inp.mz * sp * dt, sp, dt, world);
          p.walk += mag;
        }
        updateJump(p, dt);
      }
      if (inp.fire) fireWeapon(match, p, now);
      p.ammoHeld = true;
    }
    // bots
    for (const b of match.players.values()) {
      if (!b.alive || !b.bot) continue;
      botThink(match, b, now, zone);
    }
    // zone damage + regen (both humans and bots)
    for (const p of match.players.values()) {
      if (!p.alive) continue;
      const dist = Math.hypot(p.x, p.z);
      if (dist > zone.r + 0.2) {
        const dps = 2.6 + (zone.stage - 1) * 0.9;
        p.hp -= dps * dt; p.lastDamage = now;
        if (p.hp <= 0) { killPlayer(match, p, null, 'zone'); }
      } else if (now - p.lastDamage > 6500 && p.hp < 100) {
        p.hp = Math.min(100, p.hp + 3.5 * dt);
      }
    }
    match.tick++;
    // broadcast at ~15Hz
    if (tickCount % 3 === 0 || match.shots.length) broadcastState(match);
    if (match.ended) cleanupMatch(match);
  }
}

function cleanupMatch(match) {
  if (match.cleaned) return; match.cleaned = true;
  for (const c of clients.values()) if (c.match === match.id) { c.match = null; c.playerId = null; c.inMatch = false; }
  matches.delete(match.id);
}

function broadcastState(match) {
  const zone = match.zone;
  const round2 = (n) => Math.round(n * 100) / 100;
  const players = [];
  for (const p of match.players.values()) if (p.alive) players.push([p.id, round2(p.x), round2(p.z), round2(p.groundY + p.y), Math.round(p.yaw * 100) / 100, Math.round(p.hp), p.vehicleId ? 1 : 0, Math.round(p.pitch * 100) / 100]);
  const vehicles = match.vehicles.map((v) => [v.id, round2(v.x), round2(v.z), Math.round(v.yaw * 100) / 100, v.driver == null ? -1 : v.driver]);
  const payload = JSON.stringify({ t: 'state', tick: match.tick, zone: { r: round2(zone.r), nextR: round2(zone.nextR), phase: zone.phase, rem: round2(zone.remaining), stage: zone.stage }, alive: match.alive, players, vehicles, shots: match.shots, feed: match.feed });
  for (const c of clients.values()) {
    if (c.match !== match.id) continue;
    c.ws.send(payload);
  }
  match.shots = []; match.feed = [];
}

// ------------------------------------------------------------------ network heartbeat + loops
function heartbeat() {
  const now = Date.now();
  for (const c of clients.values()) {
    if (!c.ws.open) { handleDisconnect(c); continue; }
    c.ws.ping();
  }
}
const server = http.createServer((req, res) => {
  let url; try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); res.end(); return; }
  if (url.pathname.startsWith('/api/')) { handleApi(req, res, url); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
  serveStatic(req, res, url);
});

server.on('upgrade', (req, socket) => {
  let url; try { url = new URL(req.url, 'http://localhost'); } catch { socket.destroy(); return; }
  if (url.pathname !== '/ws') { socket.write('HTTP/1.1 404 Not Found\r\n\r\n'); socket.destroy(); return; }
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') { socket.write('HTTP/1.1 400 Bad Request\r\n\r\n'); socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  const ws = new WS(socket);
  attachSocket(ws, req);
});

setInterval(() => { try { tickQueue(Date.now()); } catch (e) { console.error('queue error', e); } }, 150);
setInterval(() => { try { tickMatches(Date.now()); } catch (e) { console.error('match tick error', e); } }, 50);
setInterval(heartbeat, 15000);
setInterval(() => {
  const online = authedClients().length;
  for (const c of authedClients()) send(c, { t: 'presence', online, inMatch: c.inMatch });
}, 5000);

server.listen(PORT, '0.0.0.0', () => console.log(`FREEFIRE BANGLADESH server listening on :${PORT}`));
process.on('SIGTERM', () => { try { fs.writeFileSync(DB_FILE, JSON.stringify(db)); } catch {} process.exit(0); });
