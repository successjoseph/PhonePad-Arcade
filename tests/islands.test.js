const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function makeEnv() {
  const noop = () => {};
  const messages = [];
  const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => { t[k] = v; return true; } });
  const context = vm.createContext({
    console, Math, Date, Float32Array, Uint8Array, Uint16Array, Int16Array, Map, Set, WeakMap, Object, Array, JSON, Number, String, RegExp, Promise,
    GAMES: [], performance: { now: () => 1000 }, navigator: {}, addEventListener: noop,
    document: { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) },
    fetch: () => Promise.resolve({ json: () => Promise.resolve(null), ok: true }),
  });
  for (const file of ['public/games/kit.js', 'public/games/outpost.js', 'public/games/outpost3d.js']) vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  const host = { id: 'p1', acct: 'p1', label: 'Host', tag: 'H', color: '#3366cc', bot: false, connected: true, input: { x: 0, y: 0, x2: 0, y2: 0 }, raw: {} };
  const roster = [host];
  const hub = { skill: 1, hostId: host.id, newWorld: true, list: () => roster, roster: () => roster, tell: (id, m) => messages.push({ id, m }), tellAll: noop, send: noop };
  const game = context.GAMES.find((g) => g.id === 'outpost3d').create(hub);
  return { game, base: game._base, host, messages, context };
}
const ready = async (env) => { await new Promise((r) => setTimeout(r, 0)); env.base.update(0.016); return env.base.view(); };
const clearAround = (v, x, y) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) v.nodeT[(y + dy) * v.W + x + dx] = 0; v.mobs.length = 0; };

test('a new world is a big home island with five more islands in the sea', async () => {
  const env = makeEnv(), v = await ready(env);
  assert.equal(v.gen, 2); assert.ok(v.W >= 384 && v.H >= 256);
  assert.equal(v.islands.length, 6);
  const land = new Array(6).fill(0);
  for (let i = 0; i < v.terrain.length; i++) if (v.terrain[i]) land[v.own[i]]++;
  assert.ok(land[0] > 15000, 'home island is large: ' + land[0]);
  for (let k = 1; k < 6; k++) assert.ok(land[k] > 400, v.islands[k].name + ' has land: ' + land[k]);
  let boulders = 0, near = 0; const h = v.heroes.get('p1');
  for (let i = 0; i < v.nodeT.length; i++) if (v.nodeT[i] === 5) { boulders++; if (Math.hypot((i % v.W) - h.x, Math.floor(i / v.W) - h.y) < 16) near++; }
  assert.ok(boulders > 20 && boulders < 600, 'boulders are rare: ' + boulders);
  assert.ok(near >= 3, 'a few boulders near the start: ' + near);
});

test('a boulder holds stones that grow back, vanishes when empty, and returns empty', async () => {
  const env = makeEnv(), v = await ready(env), T = env.base._test, h = v.heroes.get('p1'), list = [...v.heroes.values()];
  let at = -1;
  for (let i = 0; i < v.nodeT.length && at < 0; i++) {
    if (v.nodeT[i] !== 5) continue;
    const x = i % v.W, y = Math.floor(i / v.W);
    if (v.terrain[i - 1] && v.terrain[i - 1] !== 0 && !v.nodeT[i - 1]) at = i;
  }
  assert.ok(at > 0); const bx = (at % v.W) - 1, by = Math.floor(at / v.W);
  Object.assign(h, { x: bx + 0.5, y: by + 0.5, aim: 0, sel: 'hand', cool: 0, lv: 0, thirst: 10 }); v.mobs.length = 0;
  T.use(h, list);
  assert.equal(h.inv.stone, 1); assert.equal(v.nodeA[at], 39);
  for (let k = 0; k < 7; k++) env.base.update(1);
  assert.equal(v.nodeA[at], 40, 'a stone grew back');
  h.inv.pick = 1; h.sel = 'pick';
  for (let k = 0; k < 40 && v.nodeT[at] === 5; k++) { h.cool = 0; T.use(h, list); }
  assert.equal(v.nodeT[at], 0, 'emptied: the boulder is gone');
  assert.ok(h.inv.stone >= 40, 'all its stones came out: ' + h.inv.stone);
  T.time(T.time() + 1100);
  for (let k = 0; k < 8; k++) env.base.update(1);
  assert.equal(v.nodeT[at], 5, 'it came back'); assert.ok(v.nodeA[at] <= 2, 'with hardly any stones: ' + v.nodeA[at]); v.nodeA[at] = 0;
  const had = h.inv.stone; h.cool = 0; T.use(h, list);
  assert.equal(h.inv.stone, had, 'an empty boulder gives nothing'); assert.equal(v.nodeT[at], 5, 'and does not vanish');
  for (let k = 0; k < 12; k++) env.base.update(1);
  assert.ok(v.nodeA[at] >= 2, 'it fills up again: ' + v.nodeA[at]);
});

test('a boat sails over water, cannot enter land, and lets you step ashore', async () => {
  const env = makeEnv(), v = await ready(env), T = env.base._test, h = v.heroes.get('p1'), list = [...v.heroes.values()], W = v.W;
  let shore = -1; // a land tile with water to its east and open land under the hero
  for (let y = 100; y < 160 && shore < 0; y++) for (let x = 100; x < 300; x++) {
    const i = y * W + x;
    let open = !!v.terrain[i] && !v.nodeT[i]; for (let k = 1; k <= 14 && open; k++) if (v.terrain[i + k] || v.terrain[i + k - W] || v.terrain[i + k + W]) open = false;
    if (open) { shore = i; break; }
  }
  assert.ok(shore > 0); const sx = shore % W, sy = Math.floor(shore / W);
  clearAround(v, sx, sy);
  Object.assign(h, { x: sx + 0.5, y: sy + 0.5, aim: 0, sel: 'boat', cool: 0, lv: 0 }); h.inv.boat = 1;
  T.use(h, list);
  assert.equal(h.boat, true, 'in the boat'); assert.equal(v.terrain[Math.floor(h.y) * W + Math.floor(h.x)], 0, 'on the water');
  env.host.input = { x: 1, y: 0, x2: 0, y2: 0 }; const x0 = h.x;
  for (let k = 0; k < 20; k++) env.base.update(0.1);
  assert.ok(h.x - x0 > 6, 'sailing moves quickly: ' + (h.x - x0));
  assert.equal(v.terrain[Math.floor(h.y) * W + Math.floor(h.x)], 0, 'still on the water');
  env.host.input = { x: -1, y: 0, x2: 0, y2: 0 };
  for (let k = 0; k < 120; k++) env.base.update(0.1);
  assert.ok(h.x > sx + 0.9, 'the shore stops the boat: ' + h.x + ' vs ' + sx);
  assert.equal(h.boat, true);
  env.host.input = { x: 0, y: 0, x2: -1, y2: 0 }; env.base.update(0.05); h.cool = 0; env.host.input = { x: 0, y: 0, x2: 0, y2: 0 };
  h.aim = Math.PI; T.use(h, list);
  assert.equal(h.boat, false, 'stepped ashore'); assert.ok(v.terrain[Math.floor(h.y) * W + Math.floor(h.x)] !== 0);
  // The boat is saved with you, and without one you wash ashore.
  h.inv.boat = 1; h.cool = 0; h.aim = 0; T.use(h, list); assert.equal(h.boat, true);
  const snap = JSON.parse(T.snapshot()); assert.equal(snap.chars.p1.boat, 1); assert.equal(snap.gen, 2);
  h.inv.boat = 0; env.base.update(0.1);
  assert.equal(h.boat, false, 'washed ashore'); assert.ok(v.terrain[Math.floor(h.y) * W + Math.floor(h.x)] !== 0);
});

test('reaching another island is announced, and an old small world still loads', async () => {
  const env = makeEnv(), v = await ready(env), T = env.base._test, h = v.heroes.get('p1');
  let at = -1;
  for (let i = 0; i < v.terrain.length && at < 0; i++) if (v.terrain[i] && v.own[i] === 2 && !v.nodeT[i] && !v.nodeT[i + 1] && v.terrain[i + 1]) at = i;
  Object.assign(h, { x: (at % v.W) + 0.5, y: Math.floor(at / v.W) + 0.5 });
  env.base.update(0.1);
  assert.equal(env.base.view().banner?.big, 'Stoneback');
  const old = JSON.parse(T.snapshot()); delete old.gen; old.chars = {};
  T.restore(old);
  const w = env.base.view(); assert.equal(w.gen, 1); assert.equal(w.W, 128); assert.equal(w.H, 88);
});

test('the goal chain teaches the game step by step and never goes backwards', async () => {
  const env = makeEnv(), v = await ready(env), h = v.heroes.get('p1');
  const step = () => { env.base.update(1.1); return env.base.view().goal; };
  assert.equal(step().n, 1); assert.match(step().text, /wood/);
  h.inv.wood = 10; assert.equal(step().n, 2);
  h.inv.stone = 6; assert.equal(step().n, 3);
  const at = (dx) => Math.floor(h.y) * v.W + Math.floor(h.x) + dx;
  v.builds.set(at(3), { k: 'base', n: 1, hp: 24, edges: {} });
  assert.equal(step().n, 4);
  v.builds.get(at(3)).top = { k: 'fire', hp: 10 }; assert.equal(step().n, 5);
  v.builds.set(at(4), { k: 'base', n: 1, hp: 24, edges: {}, top: { k: 'bench', hp: 16 } }); assert.equal(step().n, 6);
  h.inv.axe = 1; assert.equal(step().n, 7);
  v.builds.set(at(5), { k: 'base', n: 1, hp: 24, edges: { 0: { k: 'wall', hp: 12 }, 1: { k: 'wall', hp: 12 }, 2: { k: 'wall', hp: 12 }, 3: { k: 'wall', hp: 12 } } }); assert.equal(step().n, 8);
  v.builds.set(at(6), { k: 'base', n: 1, hp: 24, edges: {}, top: { k: 'bed', hp: 8 } }); assert.equal(step().n, 9);
  h.inv.boat = 1; const g = step(); assert.equal(g.n, 10); assert.match(g.text, /Sail/);
  h.inv.wood = 0; h.inv.axe = 0; assert.equal(step().n, 10, 'goals do not undo');
});
