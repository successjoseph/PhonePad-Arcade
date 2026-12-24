// Islemates server (formerly PhonePad Arcade).
// Serves the game screen (laptop) and the controller page (phones), and passes
// controller input from each phone to the game over WebSockets. No packages needed.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { exec } = require('child_process');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

// Network addresses phones can reach this laptop on (real Wi-Fi adapters first).
function lanAddresses() {
  const virtual = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Bluetooth/i;
  const wifi = /wi-?fi|wlan|wireless/i;
  const list = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      if (v4 && !a.internal && !a.address.startsWith('169.254.')) list.push({ name, address: a.address });
    }
  }
  const rank = (a) => (virtual.test(a.name) ? 2 : 0) + (wifi.test(a.name) ? 0 : 1);
  return list.sort((a, b) => rank(a) - rank(b));
}

const isLocal = (req) => /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '');

// ---- Saved data: everything lives in the data folder next to this file ----
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
function writeFileSafe(file, text) {
  fs.mkdirSync(DATA, { recursive: true });
  if (fs.existsSync(file)) { try { fs.copyFileSync(file, file + '.bak'); } catch {} } // keep the previous save
  fs.writeFileSync(file + '.tmp', text);
  fs.renameSync(file + '.tmp', file);
}
function readJson(file, fallback) {
  for (const f of [file, file + '.bak']) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch {} }
  return fallback;
}

// Game saves (for example the survival world). Only the laptop itself may read or write them.
function handleSave(req, res, key) {
  const file = path.join(DATA, `save-${key}.json`);
  if (req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(readJson(file, {})));
  }
  if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
  const chunks = []; let size = 0;
  req.on('data', (c) => { size += c.length; if (size > 50e6) req.destroy(); else chunks.push(c); });
  req.on('end', () => {
    const text = Buffer.concat(chunks).toString();
    try { JSON.parse(text); writeFileSafe(file, text); res.writeHead(204); res.end(); }
    catch (e) { res.writeHead(400); res.end(String(e.message)); }
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const save = /^\/save\/([a-z0-9-]{1,30})$/.exec(url.pathname);
  if (save) {
    if (!isLocal(req)) { res.writeHead(403); return res.end(); }
    return handleSave(req, res, save[1]);
  }
  if (url.pathname === '/info') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ port: PORT, addresses: lanAddresses() }));
  }
  // Phones that open the bare address get the controller; the laptop gets the game.
  let p = url.pathname;
  if (p === '/') p = isLocal(req) ? '/index.html' : '/pad.html';
  if (p === '/pad') p = '/pad.html';
  if (p === '/tv' || p === '/pc' || p === '/play') p = '/device.html';
  if (p === '/auth') p = '/auth.html';
  if (p === '/start') p = '/start.html';
  if (p === '/screen') p = '/screen.html';
  if (p === '/go') { res.writeHead(302, { Location: '/pc' }); return res.end(); }
  if (p === '/join') { res.writeHead(302, { Location: '/play' }); return res.end(); }
  if (p === '/solo') { res.writeHead(302, { Location: '/screen?solo=1' }); return res.end(); }
  let file;
  try { file = path.normalize(path.join(PUBLIC, decodeURIComponent(p))); } catch { file = ''; }
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---- Minimal WebSocket support (text messages, JSON) ----
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  const key = req.headers['sec-websocket-key'];
  if (url.pathname !== '/ws' || !key) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true); // send each joystick move immediately
  const conn = wrap(socket);
  conn.ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (url.searchParams.get('role') === 'game' && isLocal(req)) onGame(conn);
  else onPad(conn, url.searchParams.get('id'));
});

function wrap(socket) {
  const conn = { open: true, last: Date.now(), onmessage() {}, onclose() {} };
  let buf = Buffer.alloc(0);
  conn.send = (obj) => {
    if (!conn.open) return;
    const data = Buffer.from(JSON.stringify(obj));
    let head;
    if (data.length < 126) head = Buffer.from([0x81, data.length]);
    else if (data.length < 65536) { head = Buffer.from([0x81, 126, 0, 0]); head.writeUInt16BE(data.length, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(data.length), 2); }
    socket.write(Buffer.concat([head, data]));
  };
  conn.close = () => {
    if (conn.open) { conn.open = false; conn.onclose(); }
    socket.destroy();
  };
  socket.on('data', (chunk) => {
    conn.last = Date.now();
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const op = buf[0] & 0x0f, masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 65536) return conn.close();
      const start = off + (masked ? 4 : 0), end = start + len;
      if (buf.length < end) return;
      const payload = Buffer.from(buf.subarray(start, end));
      if (masked) for (let i = 0; i < len; i++) payload[i] ^= buf[off + (i & 3)];
      buf = buf.subarray(end);
      if (op === 8) return conn.close();
      if (op === 9) { socket.write(Buffer.concat([Buffer.from([0x8a, len]), payload])); continue; }
      if (op === 1) { let msg; try { msg = JSON.parse(payload.toString()); } catch { continue; } conn.onmessage(msg); }
    }
  });
  socket.on('close', conn.close);
  socket.on('error', conn.close);
  return conn;
}

// ---- The host phone: the phone sharing its hotspot is this laptop's default gateway ----
let gateways = [];
const isGateway = (conn) => gateways.includes(conn.ip);
function refreshGateways() {
  const win = process.platform === 'win32';
  exec(win ? 'route print -4 0.0.0.0' : 'ip -4 route show default', { windowsHide: true }, (err, out) => {
    if (err) return;
    const re = win ? /^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)/gm : /default via (\d+\.\d+\.\d+\.\d+)/g;
    const found = [...String(out).matchAll(re)].map((m) => m[1]).sort();
    if (found.join() === gateways.join()) return;
    gateways = found;
    for (const [id, conn] of pads) game?.send({ t: 'gw', id, gw: isGateway(conn) });
  });
}
refreshGateways();
setInterval(refreshGateways, 4000);

// ---- Player accounts: a name and a PIN. Each phone remembers its own ID, so known phones sign in by themselves. ----
const ACCOUNTS = path.join(DATA, 'accounts.json');
const accounts = readJson(ACCOUNTS, { accounts: {} }).accounts || {}; // key (lower-case name) -> account
let saveTimer = null;
function saveAccounts() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { writeFileSafe(ACCOUNTS, JSON.stringify({ accounts }, null, 1)); } catch (e) { console.error('Could not save accounts:', e.message); } }, 300);
}
const keyOf = (name) => name.toLowerCase();
const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim();
const NAME_OK = /^[\p{L}\p{N} _'.-]{2,12}$/u, PIN_OK = /^\d{4,6}$/;
const hashPin = (pin, salt) => crypto.scryptSync(pin, salt, 32).toString('hex');
function pinMatches(acc, pin) {
  const a = Buffer.from(hashPin(pin, acc.salt), 'hex'), b = Buffer.from(acc.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function setPin(acc, pin) { acc.salt = crypto.randomBytes(16).toString('hex'); acc.hash = hashPin(pin, acc.salt); }
const accountOfPhone = (id) => Object.values(accounts).find((a) => a.phones.includes(id));
// Too many wrong PINs for one name locks that name for 30 seconds.
const fails = new Map(); // account key -> { n, until }
const lockedFor = (key) => Math.max(0, Math.ceil(((fails.get(key)?.until || 0) - Date.now()) / 1000));
function wrongPin(key) {
  const f = fails.get(key) || { n: 0, until: 0 };
  if (++f.n >= 5) { f.n = 0; f.until = Date.now() + 30000; }
  fails.set(key, f);
}

// ---- Game screen and phones ----
let game = null;
const pads = new Map(); // phone id -> connection (conn.acct is the signed-in account key, or null)
const num = (v) => (Number.isFinite(Number(v)) ? Math.max(-1, Math.min(1, Number(v))) : 0);
const joinMsg = (id, conn) => ({ t: 'join', id, gw: isGateway(conn), name: accounts[conn.acct].name, acct: conn.acct });
const padOf = (key) => [...pads].find(([, c]) => c.acct === key);

function accountList() {
  return Object.values(accounts).sort((a, b) => (b.seen || 0) - (a.seen || 0))
    .map((a) => ({ name: a.name, key: keyOf(a.name), phones: a.phones.length, seen: a.seen, online: !!padOf(keyOf(a.name)), reset: !a.hash }));
}

function onGame(conn) {
  if (game) { game.send({ t: 'replaced' }); game.close(); } // only one game screen: the newest tab takes over
  game = conn;
  for (const [id, pad] of pads) if (pad.acct) conn.send(joinMsg(id, pad));
  conn.onmessage = (m) => {
    if (m.t === 'to') pads.get(m.id)?.send(m.msg);
    else if (m.t === 'kick') {
      const pad = pads.get(m.id), acc = pad && accounts[pad.acct];
      if (acc) { acc.phones = acc.phones.filter((p) => p !== m.id); saveAccounts(); signOut(m.id, pad, 'The host banished you'); }
    }
    else if (m.t === 'accounts') conn.send({ t: 'accounts', list: accountList() });
    else if (m.t === 'resetpin' && accounts[m.key]) {
      delete accounts[m.key].hash; delete accounts[m.key].salt; fails.delete(m.key); saveAccounts();
      conn.send({ t: 'accounts', list: accountList() });
    }
  };
  conn.onclose = () => { if (game === conn) game = null; };
}

function signIn(id, conn, acc) {
  const key = keyOf(acc.name), other = padOf(key);
  if (other && other[1] !== conn) signOut(other[0], other[1], `${acc.name} signed in on another phone`);
  for (const a of Object.values(accounts)) a.phones = a.phones.filter((p) => p !== id); // a phone belongs to one account
  acc.phones = [id, ...acc.phones].slice(0, 10);
  acc.seen = Date.now(); saveAccounts();
  conn.acct = key;
  conn.send({ t: 'auth', ok: true, name: acc.name });
  if (acc.pad) conn.send({ t: 'padcfg', cfg: acc.pad }); // where this account likes its pad buttons
  if (game) game.send(joinMsg(id, conn));
  else conn.send({ t: 'layout', kind: 'wait', text: 'Waiting for the game screen on the laptop' });
}
function signOut(id, conn, note) {
  if (conn.acct) { conn.acct = null; game?.send({ t: 'leave', id }); }
  conn.send({ t: 'auth', need: true, note });
}

function onPad(conn, id) {
  if (!id || !/^[\w-]{1,40}$/.test(id)) id = crypto.randomUUID();
  const old = pads.get(id);
  if (old) { old.onclose = () => {}; old.close(); } // same phone reconnected
  pads.set(id, conn);
  conn.acct = null;
  if (old?.acct) game?.send({ t: 'leave', id });
  const known = accountOfPhone(id);
  if (known && !padOf(keyOf(known.name))) signIn(id, conn, known);
  else conn.send({ t: 'auth', need: true, note: known ? `${known.name} is playing on another phone` : '' });

  conn.onmessage = (m) => {
    if (conn.acct) {
      if (m.t === 'in') game?.send({ t: 'in', id, x: num(m.x), y: num(m.y), x2: num(m.x2), y2: num(m.y2) });
      else if (m.t === 'btn' && /^[a-z0-9:_]{1,24}$/.test(m.b)) game?.send({ t: 'btn', id, b: m.b });
      else if (m.t === 'view') { // where the phone's map is looking
        const within = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
        game?.send({ t: 'view', id, x: within(m.x, 0, 512), y: within(m.y, 0, 512), z: within(m.z, 8, 400) });
      }
      else if (m.t === 'padcfg') { // the pad layout belongs to the account, not the phone
        const acc = accounts[conn.acct];
        if (!acc) return;
        if (!m.cfg) delete acc.pad;
        else {
          const f01 = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0)), out = {};
          for (const k of ['move', 'A', 'B', 'hot', 'bFly', 'bBag', 'bBuild', 'bMap', 'bClan', 'bDemo', 'bX100', 'bX1000']) if (m.cfg[k]) out[k] = { x: f01(m.cfg[k].x, 0, 1), y: f01(m.cfg[k].y, 0, 1), s: f01(m.cfg[k].s, 0.05, 0.8) };
          acc.pad = out;
        }
        saveAccounts();
      }
      else if (m.t === 'signout') {
        const acc = accounts[conn.acct];
        if (acc) { acc.phones = acc.phones.filter((p) => p !== id); saveAccounts(); }
        signOut(id, conn, '');
      }
      return;
    }
    if (m.t !== 'new' && m.t !== 'login') return;
    const name = cleanName(m.name), pin = String(m.pin || ''), key = keyOf(name), err = (text, step) => conn.send({ t: 'auth', err: text, step });
    if (!NAME_OK.test(name)) return err('Names are 2 to 12 letters or numbers.', 'name');
    if (!PIN_OK.test(pin)) return err('The PIN is 4 to 6 digits.', 'pin');
    const acc = accounts[key];
    if (m.t === 'new') {
      if (acc) return err(`${acc.name} is already taken. Pick another name, or go back and tap "I have an account".`, 'name');
      const fresh = { name, phones: [], created: Date.now() };
      setPin(fresh, pin); accounts[key] = fresh;
      return signIn(id, conn, fresh);
    }
    if (!acc) return err(`There's no player called ${name}. Check the spelling, or make a new player.`, 'name');
    const wait = lockedFor(key);
    if (wait) return err(`Too many wrong PINs. Try again in ${wait} s.`, 'pin');
    if (!acc.hash) setPin(acc, pin); // the host reset this PIN: the one typed now becomes the new PIN
    else if (!pinMatches(acc, pin)) { wrongPin(key); return err('That PIN is wrong.', 'pin'); }
    fails.delete(key);
    signIn(id, conn, acc);
  };
  conn.onclose = () => {
    if (pads.get(id) !== conn) return;
    pads.delete(id);
    if (conn.acct) game?.send({ t: 'leave', id });
  };
}

// Phones send a heartbeat every 2 s; drop ones that went quiet (left the hotspot).
setInterval(() => {
  for (const conn of pads.values()) if (Date.now() - conn.last > 7000) conn.close();
}, 2000);

function openBrowser() { if (!process.env.NO_BROWSER) exec(`start "" "http://localhost:${PORT}/"`); }

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} is already in use. Islemates may already be running in another window.`);
    openBrowser();
  } else console.error(e);
});

server.listen(PORT, '0.0.0.0', () => {
  const a = lanAddresses();
  console.log('\n  Islemates is running.\n');
  if (a.length) console.log(`  Phones join at: http://${a[0].address}:${PORT}/pad  (or scan the QR code)`);
  else console.log('  No network yet. Connect this laptop to your phone hotspot; the QR code will appear.');
  console.log('\n  Close this window to stop the game.\n');
  openBrowser();
});
