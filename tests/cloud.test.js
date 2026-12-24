const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function load() {
  const store = new Map();
  const window = { ISLE_CONFIG: {}, dispatchEvent() {}, addEventListener() {} };
  const context = vm.createContext({
    window, console, JSON, Math, Date, Number, String, Map, Promise, setTimeout, clearTimeout, setInterval, clearInterval,
    URLSearchParams, CustomEvent: class {}, parent: window,
    location: { search: '', origin: 'http://x', protocol: 'http:' }, document: { documentElement: { classList: { add() {} } } },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
  });
  vm.runInContext(fs.readFileSync('public/cloud.js', 'utf8'), context);
  return { Isle: window.Isle, vm: context };
}
// Two ends of an in-memory room, like the online channel but instant.
function room() {
  const subs = { game: [], pad: [] };
  const end = (listen) => ({ on(k, cb) { subs[k].push(cb); }, send(k, p) { for (const cb of subs[k]) cb(p); }, start(ready) { ready(); }, listen });
  return [end(), end()];
}
const collect = (sock) => { const got = []; sock.onmessage = (e) => got.push(JSON.parse(e.data)); return got; };

test('a pad joins a paired screen, steers it, and is dropped when it goes quiet', async () => {
  const { Isle } = load();
  const [g, p] = room();
  // both ends share one room: a message sent on one is heard by subscribers on either
  const shared = { subs: { game: [], pad: [] } };
  const tr = () => ({ on(k, cb) { shared.subs[k].push(cb); }, send(k, pl) { for (const cb of shared.subs[k]) cb(pl); }, start(ready) { setTimeout(ready, 0); } });
  const screen = Isle._test.gameSocket(tr());
  const sg = collect(screen);
  const pad = Isle._test.padSocket(tr(), 'user-1', 'Ayo');
  const pg = collect(pad);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(pad.readyState, 1); assert.deepEqual(pg[0], { t: 'auth', ok: true, name: 'Ayo' });
  assert.deepEqual(sg[0], { t: 'join', id: 'user-1', gw: false, name: 'Ayo', acct: 'user-1' });
  pad.send(JSON.stringify({ t: 'in', x: 2, y: -0.5, x2: 0, y2: 0 }));
  pad.send(JSON.stringify({ t: 'btn', b: 'enter' }));
  pad.send(JSON.stringify({ t: 'btn', b: 'bad button!' }));
  assert.deepEqual(sg.slice(1), [{ t: 'in', id: 'user-1', x: 1, y: -0.5, x2: 0, y2: 0 }, { t: 'btn', id: 'user-1', b: 'enter' }]);
  screen.send(JSON.stringify({ t: 'to', id: 'user-1', msg: { t: 'msg', text: 'hello' } }));
  screen.send(JSON.stringify({ t: 'to', id: 'someone-else', msg: { t: 'msg', text: 'not for you' } }));
  assert.deepEqual(pg.slice(1), [{ t: 'msg', text: 'hello' }]);
  pad.send(JSON.stringify({ t: 'signout' }).replace('signout', 'bye'));
  screen.send(JSON.stringify({ t: 'kick', id: 'user-1' }));
  assert.ok(pg.some((m) => m.t === 'auth' && m.need), 'a kicked pad is told to sign in again');
  assert.ok(sg.some((m) => m.t === 'leave'), 'the screen lets go of it');
  screen.close();
});

test('a stick that is let go is sent at once, and a flood of moves is thinned', async () => {
  const { Isle } = load();
  const shared = { subs: { game: [], pad: [] } }, seen = [];
  const tr = () => ({ on(k, cb) { shared.subs[k].push(cb); }, send(k, pl) { for (const cb of shared.subs[k]) cb(pl); }, start(ready) { setTimeout(ready, 0); } });
  const screen = Isle._test.gameSocket(tr()); const sg = collect(screen);
  const pad = Isle._test.padSocket(tr(), 'u', 'Bo');
  await new Promise((r) => setTimeout(r, 5));
  for (let i = 0; i < 50; i++) pad.send(JSON.stringify({ t: 'in', x: 0.5, y: i / 100, x2: 0, y2: 0 }));
  pad.send(JSON.stringify({ t: 'in', x: 0, y: 0, x2: 0, y2: 0 }));
  const moves = sg.filter((m) => m.t === 'in');
  assert.ok(moves.length < 8, 'thinned to ' + moves.length);
  assert.deepEqual(moves[moves.length - 1], { t: 'in', id: 'u', x: 0, y: 0, x2: 0, y2: 0 });
  screen.close();
});

test('without a Supabase project nothing goes online', () => {
  const { Isle } = load();
  assert.equal(Isle.enabled, false);
  assert.equal(Isle.mode('game'), null);
  assert.equal(Isle.store('game'), null);
});

test('a phone that reloads is introduced to the game again instead of waiting for ever', async () => {
  const { Isle } = load();
  const shared = { subs: { game: [], pad: [] } };
  const tr = () => ({ on(k, cb) { shared.subs[k].push(cb); }, send(k, pl) { for (const cb of shared.subs[k]) cb(pl); }, start(ready) { setTimeout(ready, 0); } });
  const screen = Isle._test.gameSocket(tr()); const sg = collect(screen);
  Isle._test.padSocket(tr(), 'u', 'Bo');
  await new Promise((r) => setTimeout(r, 5));
  Isle._test.padSocket(tr(), 'u', 'Bo'); // the same phone after a page reload
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(sg.map((m) => m.t), ['join', 'leave', 'join'], 'the game sees it go and come back, so it sends the controller again');
  screen.close();
});
