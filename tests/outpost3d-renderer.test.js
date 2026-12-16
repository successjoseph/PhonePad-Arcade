const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

function makeHarness() {
  let bufferId = 0, bound = null, now = 1000;
  const buffers = new Map(), deleted = new Set(), draws = [];
  const noop = () => {};
  const gl = new Proxy({
    ARRAY_BUFFER: 34962, STATIC_DRAW: 35044, DYNAMIC_DRAW: 35048, VERTEX_SHADER: 35633, FRAGMENT_SHADER: 35632,
    COMPILE_STATUS: 35713, DEPTH_TEST: 2929, SCISSOR_TEST: 3089, COLOR_BUFFER_BIT: 16384, DEPTH_BUFFER_BIT: 256, TRIANGLES: 4,
    createShader: () => ({}), shaderSource: noop, compileShader: noop, getShaderParameter: () => true, getShaderInfoLog: () => '',
    createProgram: () => ({}), attachShader: noop, linkProgram: noop,
    getAttribLocation: (program, name) => ({ p: 0, nm: 1, c: 2 })[name], getUniformLocation: (program, name) => name,
    createBuffer: () => { const buffer = { id: ++bufferId }; buffers.set(buffer, 0); return buffer; },
    deleteBuffer: (buffer) => { deleted.add(buffer); buffers.delete(buffer); },
    bindBuffer: (target, buffer) => { bound = buffer; },
    bufferData: (target, data) => { buffers.set(bound, data.length); },
    enable: noop, enableVertexAttribArray: noop, vertexAttribPointer: noop, useProgram: noop,
    viewport: noop, scissor: noop, clearColor: noop, clear: noop, uniformMatrix4fv: noop, uniform3fv: noop,
    uniform1f: noop, uniform4fv: noop,
    drawArrays: (mode, first, count) => draws.push({ buffer: bound, count }),
    getExtension: () => ({ loseContext: noop }),
  }, { get: (target, key) => key in target ? target[key] : noop });
  const ctx2d = new Proxy({}, {
    get: (target, key) => key in target ? target[key] : noop,
    set: (target, key, value) => { target[key] = value; return true; },
  });
  const context = vm.createContext({
    console, Math, Date, Float32Array, Uint8Array, Map, Set, WeakMap, Object, Array, JSON, Number, String, RegExp, Promise,
    GAMES: [], performance: { now: () => now }, navigator: {}, addEventListener: noop,
    document: { createElement: () => ({ width: 0, height: 0, getContext: (type) => type === 'webgl' ? gl : ctx2d }) },
    fetch: () => Promise.resolve({ json: () => Promise.resolve(null), ok: true }),
  });
  for (const file of ['public/games/kit.js', 'public/games/outpost.js', 'public/games/outpost3d.js']) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  }
  const player = {
    id: 'renderer-test', acct: 'renderer-test', label: 'Tester', tag: 'T', color: '#3366cc',
    bot: false, connected: true, input: { x: 0, y: 0, x2: 0, y2: 0 }, raw: {},
  };
  const hub = {
    skill: 1, hostId: player.id, newWorld: true, list: () => [player], roster: () => [player],
    tell: noop, tellAll: noop, send: noop,
  };
  const game = context.GAMES.find((definition) => definition.id === 'outpost3d').create(hub);
  return { buffers, deleted, draws, ctx2d, game, advance(ms) { now += ms; } };
}

test('dense building chunks render past the former shared-buffer limit and invalidate cleanly', async (t) => {
  const harness = makeHarness();
  const { buffers, deleted, draws, ctx2d, game } = harness;
  t.after(() => game.destroy());
  await new Promise((resolve) => setTimeout(resolve, 0));
  game.update(0.016);

  const view = game._base.view(), hero = [...view.heroes.values()][0], builds = game._base._test.builds;
  let added = 0;
  for (let y = Math.max(1, Math.floor(hero.y) - 27); y <= Math.min(view.H - 2, Math.floor(hero.y) + 27); y++) {
    for (let x = Math.max(1, Math.floor(hero.x) - 27); x <= Math.min(view.W - 2, Math.floor(hero.x) + 27); x++) {
      if ((x + 0.5 - hero.x) ** 2 + (y + 0.5 - hero.y) ** 2 > 27 ** 2) continue;
      builds.set(y * view.W + x, { k: 'base', hp: 24, n: 1, edges: {} });
      added++;
    }
  }

  game.draw(ctx2d, 1280, 720);
  const staticDraws = draws.filter((draw) => draw.buffer && draw.buffer.id > 2);
  const staticVertices = staticDraws.reduce((sum, draw) => sum + draw.count, 0);
  assert.ok(added > 1700, `expected a dense setup, added ${added} foundations`);
  assert.ok(staticVertices > 266666, `expected chunk geometry beyond the old cap, got ${staticVertices} vertices`);
  assert.ok(draws.some((draw) => draw.buffer?.id === 2 && draw.count > 0), 'dynamic player geometry should still draw');

  const oldChunkBuffers = [...buffers.keys()].filter((buffer) => buffer.id > 2);
  builds.clear();
  const x = Math.max(1, Math.min(view.W - 2, Math.floor(hero.x) + 2));
  const y = Math.max(1, Math.min(view.H - 2, Math.floor(hero.y)));
  builds.set(y * view.W + x, { k: 'base', hp: 24, n: 1, edges: {} });
  harness.advance(100);
  const firstNewDraw = draws.length;
  game.draw(ctx2d, 1280, 720);
  const rebuiltDraws = draws.slice(firstNewDraw).filter((draw) => draw.buffer && draw.buffer.id > 2);
  assert.ok(oldChunkBuffers.every((buffer) => deleted.has(buffer)), 'invalidated chunk GPU buffers should be released');
  assert.equal(rebuiltDraws.length, 1, 'the replacement building should be uploaded and drawn once');
});
