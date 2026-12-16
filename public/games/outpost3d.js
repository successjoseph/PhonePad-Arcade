// Outpost 3D: the same island, rules and save as Outpost, seen in third person with one view per player (up to 4).
// A small WebGL renderer of its own, so there is nothing to download.
GAMES.push({
  id: 'outpost3d',
  name: 'Outpost 3D',
  icon: '🌲',
  controls: 'tpp',
  minPlayers: 1,
  newWorld: true,
  desc: 'The Outpost island in 3D, with your own camera. Up to 4 views. Same saved world as Outpost.',

  create(hub) {
    const roaming = Object.create(hub, { freeRoam: { value: true } }); // players may split up
    const base = GAMES.find((g) => g.id === 'outpost').create(roaming);
    const WATER = 0, TREE = 1, ROCK = 2, ORE = 3, BUSH = 4;
    const states = new Map(); // player id -> { use, bag, tab, cur, step, hp, buzzNight }
    const st = (p) => { let s = states.get(p.id); if (!s) states.set(p.id, (s = { use: false, bag: false, design: false, tab: 0, cur: 0, hp: null, grid: {}, gx: 50, gy: 50, row: 0, mx: 0, brush: 0, side: 4, sure: false })); return s; };
    const yawOf = (p) => (p.raw?.x2 || 0) * Math.PI;
    const heroOf = (v, p) => [...v.heroes.values()].find((h) => h.p === p);
    // Maps turn in quarter steps so the way you face is always up. 0 east, 1 south, 2 west, 3 north.
    const headingOf = (p) => Math.round(yawOf(p) / (Math.PI / 2)) & 3;
    const AHEAD = [[1, 0], [0, 1], [-1, 0], [0, -1]];

    // ---- Controls: turn camera-relative input into the world directions the rules understand ----
    function update(dt) {
      const v = base.view(), saved = [];
      for (const p of hub.list()) {
        const s = st(p), yaw = yawOf(p), sx = p.raw?.x || 0, sy = p.raw?.y || 0;
        const fx = Math.cos(yaw), fy = Math.sin(yaw);
        saved.push([p, p.input]);
        if (s.map && v.ready && (s.mapIn = (s.mapIn || 0) - dt) <= 0) { s.mapIn = 0.5; sendMap(p, v); }
        if (s.bag || s.design || s.map) {
          p.input = { x: 0, y: 0, x2: fx * 0.4, y2: fy * 0.4 };
        } else {
          const aim = s.use ? 1 : 0.4; // 0.4 only turns the character; 1 also uses what you hold
          p.input = { x: -fy * sx - fx * sy, y: fx * sx - fy * sy, x2: fx * aim, y2: fy * aim };
        }
      }
      base.update(dt);
      for (const [p, input] of saved) p.input = input;
      const w = base.view();
      if (!w.ready) return;
      for (const p of hub.list()) {
        const e = heroOf(w, p), s = st(p);
        if (!e) continue;
        if (s.hp !== null && e.hp < s.hp - 0.5) { s.flash = 0.5; hub.send(p.id, { t: 'buzz', ms: 120 }); }
        s.hp = e.hp; s.flash = Math.max(0, (s.flash || 0) - dt);
      }
      const night = w.clock >= 290 && w.clock < 405;
      if (night && wasNight === false) for (const p of hub.list()) hub.send(p.id, { t: 'buzz', ms: [150, 100, 150] });
      wasNight = night;
    }
    let wasNight = null;
    // The bag sorts everything into tabs by what it is, so new items find their own place.
    const TABS = ['Tools', 'Build', 'Food', 'Materials', 'Chest'];
    const tabOf = (it) => (!it ? 1 : it.build ? 1 : it.food || it.heal ? 2 : it.dmg ? 0 : 3);
    function bagList(v, e, tab) {
      if (tab === 4) { // the chest next to you: what is in it, then what you carry
        const c = base.chestFor(e.p), out = [];
        if (!c) return [{ kind: 'none', icon: '📦', name: 'Stand next to a chest' }];
        for (const [k, n] of Object.entries(c.inv)) out.push({ kind: 'take', k, n, icon: v.ITEMS[k].icon, name: v.ITEMS[k].name });
        for (const [k, n] of Object.entries(e.inv)) if (n > 0 && v.ITEMS[k]) out.push({ kind: 'put', k, n, icon: v.ITEMS[k].icon, name: v.ITEMS[k].name });
        return out;
      }
      const kit = v.kitFor(e), out = [];
      kit.hold.forEach((h, i) => { if (tabOf(v.ITEMS[h.k]) === tab) out.push({ ...h, kind: 'hold', i }); });
      if (tab === 3) for (const [k, n] of Object.entries(e.inv)) if (n > 0 && tabOf(v.ITEMS[k]) === 3) out.push({ k, n, icon: v.ITEMS[k].icon, name: v.ITEMS[k].name, kind: 'have' });
      kit.craft.forEach((c, i) => { if (tabOf(v.ITEMS[c.k]) === tab) out.push({ ...c, kind: 'make', i }); });
      return out;
    }
    // The quick bar: your pinned items (plus hands and what you're holding). Nothing pinned: everything.
    function quickBar(e, kit) {
      const all = kit.hold.map((h, i) => ({ ...h, i })), pins = e.pins || [];
      return pins.length ? all.filter((h) => h.k === 'hand' || h.sel || pins.includes(h.k)) : all;
    }

    // The phone shows a D-pad while the bag or the design board is open.
    function menu(p, which) {
      const s = st(p);
      s.bag = which === 'bag'; s.design = which === 'design'; s.map = which === 'map'; s.use = false; s.cur = 0; s.sure = false; s.row = 0;
      hub.send(p.id, { t: 'mode', menu: which, brush: s.brush, view: s.view });
    }
    const BRUSHES = [['base', '🟫', '#a07a4a'], ['stonebase', '⬜', '#9aa0b0'], ['wall', '🪵', '#8a5a30'], ['stonewall', '🧱', '#8a8e9c'], ['door', '🚪', '#d9a05a'], ['bed', '🛏️', '#a03040'], ['fire', '🔥', '#e07a10'], ['chest', '📦', '#9c6b3c']];
    const isEdge = (v, s) => v.BUILD[BRUSHES[s.brush][0]].slot === 'edge';
    // The side picked on the phone is relative to the way you face; the rules want a real side.
    const worldSide = (s) => (s.side === 4 ? 4 : (s.side + (s.k || 0) + 1) % 4);
    const viewSide = (s, ws) => (((ws - (s.k || 0) - 1) % 4) + 4) % 4;
    const echo = (p, s) => hub.send(p.id, { t: 'mode', menu: 'design', brush: s.brush, side: s.side });

    function onButton(p, b) {
      const s = st(p), v = base.view();
      const e = v.ready ? heroOf(v, p) : null;
      if (b === 'useup') { s.use = false; return true; }
      if (b === 'usedown') { if (!s.bag && !s.design) s.use = true; return true; }
      if (b === 'bag') { menu(p, s.bag ? null : 'bag'); return true; }
      if (b === 'map') { // the small square button: opens and closes the big map
        if (!s.map && e) { s.view = { x: e.x, y: e.y, z: 40 }; s.mapIn = 0; }
        menu(p, s.map || !e ? null : 'map');
        return true;
      }
      if (b === 'design') {
        menu(p, s.design ? null : 'design');
        if (s.design && e) { s.gx = Math.floor(e.x); s.gy = Math.floor(e.y); s.vx = null; s.k = headingOf(p); } // centred on you, facing up
        return true;
      }
      if (b === 'exit') { menu(p, null); return true; }
      if (s.design && /^k[0-7]$/.test(b)) { s.brush = +b[1]; s.side = isEdge(v, s) ? (s.side === 4 ? 0 : s.side) : 4; echo(p, s); return true; } // piece picked on the phone
      if (s.design && /^sd[0-4]$/.test(b)) { s.side = +b[2]; echo(p, s); return true; }
      if (b === 'fly') { base.setFly(p); return true; }
      if (s.bag && (b === 'tabprev' || b === 'tabnext')) { s.tab = (s.tab + (b === 'tabnext' ? 1 : TABS.length - 1)) % TABS.length; s.cur = 0; return true; }
      if (s.bag && b === 'pin' && e) {
        const it = bagList(v, e, s.tab)[s.cur];
        if (!it || !it.k || it.k === 'hand' || tabOf(v.ITEMS[it.k]) === 3) { hub.tell(p.id, "That one can't be pinned"); return true; }
        const pins = e.pins || [], had = pins.includes(it.k);
        e.pins = had ? pins.filter((k) => k !== it.k) : [...pins, it.k];
        hub.tell(p.id, had ? `Unpinned ${it.name}` : `Pinned ${it.name} to your quick bar`);
        return true;
      }
      if (['up', 'down', 'left', 'right', 'enter', 'demolish'].includes(b)) {
        if (s.design) { // the cursor moves over the island; PLACE and DEMOLISH act on that square
          if (!v.ready) return true;
          const [fx, fy] = AHEAD[s.k || 0], step = { up: [fx, fy], down: [-fx, -fy], left: [fy, -fx], right: [-fy, fx] }[b];
          if (step) { s.gx = Kit.clamp(s.gx + step[0], 0, v.W - 1); s.gy = Kit.clamp(s.gy + step[1], 0, v.H - 1); }
          else if (b === 'enter') base.placeAt(p, s.gx, s.gy, BRUSHES[s.brush][0], worldSide(s));
          else base.demolishAt(p, s.gx, s.gy, worldSide(s));
        }
        else if (s.bag && e && b !== 'demolish') {
          const list = bagList(v, e, s.tab), it = list[s.cur];
          if (b === 'enter') {
            if (it && (it.kind === 'take' || it.kind === 'put')) base.chestMove(p, it.k, it.kind);
            else if (it && it.kind !== 'have' && it.kind !== 'none') {
              base.onButton(p, (it.kind === 'make' ? 'c' : 's') + it.i);
              hub.send(p.id, { t: 'buzz', ms: 30 });
              if (it.kind === 'hold') menu(p, null);
              else s.cur = Math.max(0, bagList(base.view(), e, s.tab).findIndex((x) => x.kind === 'make' && x.i === it.i)); // stay on it, to make more
            }
          } else s.cur = Kit.clamp(s.cur + { up: -3, down: 3, left: -1, right: 1 }[b], 0, Math.max(0, list.length - 1));
        }
        return true;
      }
      if ((b === 'hprev' || b === 'hnext') && e) {
        const bar = quickBar(e, v.kitFor(e)), i = Math.max(0, bar.findIndex((h) => h.sel));
        base.onButton(p, 's' + bar[(i + (b === 'hnext' ? 1 : -1) + bar.length) % bar.length].i);
        return true;
      }
      return false;
    }

    // ---- WebGL ----
    const glc = document.createElement('canvas');
    const gl = glc.getContext('webgl', { antialias: false });
    let prog, loc, terrainBuf, terrainCount = 0, terrainSeed = null, dynBuf;
    let dyn = new Float32Array(65536);
    let scratch = new Float32Array(65536);
    let n = 0;
    if (gl) {
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, `
        attribute vec3 p, nm, c; uniform mat4 vp; varying vec3 vP, vN, vC;
        void main() { vP = p; vN = nm; vC = c; gl_Position = vp * vec4(p, 1.0); }`));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `
        precision mediump float; varying vec3 vP, vN, vC;
        uniform vec3 eye, sky; uniform float day, fogEnd; uniform vec4 L[8];
        void main() {
          if (vC.r > 1.5) { gl_FragColor = vec4(vC - 2.0, 1.0); return; }
          float sun = max(dot(vN, normalize(vec3(0.5, 0.8, 0.3))), 0.0);
          vec3 col = vC * mix(vec3(0.10, 0.12, 0.22), vec3(0.55 + 0.55 * sun), day);
          float glow = 0.0;
          for (int i = 0; i < 8; i++) {
            if (L[i].w <= 0.0) continue;
            float k = clamp(1.0 - distance(vP, L[i].xyz) / L[i].w, 0.0, 1.0);
            glow = max(glow, k);
          }
          col += vC * vec3(0.95, 0.62, 0.32) * glow * (1.0 - day);
          float fog = clamp((distance(vP, eye) - fogEnd * 0.55) / (fogEnd * 0.45), 0.0, 1.0);
          gl_FragColor = vec4(mix(col, sky, fog), 1.0);
        }`));
      gl.linkProgram(prog);
      loc = { p: gl.getAttribLocation(prog, 'p'), nm: gl.getAttribLocation(prog, 'nm'), c: gl.getAttribLocation(prog, 'c') };
      for (const u of ['vp', 'eye', 'sky', 'day', 'fogEnd', 'L']) loc[u] = gl.getUniformLocation(prog, u);
      terrainBuf = gl.createBuffer(); dynBuf = gl.createBuffer();
    }

    // Gentle hills for looks only; the rules stay flat, so saves work in both versions.
    let corner = null;
    function makeHeights(v) {
      const { W, H, terrain } = v, s = (v.seed % 1000) * 0.013;
      corner = new Float32Array((W + 1) * (H + 1));
      for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++) {
        let wet = false;
        for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
          const tx = x + dx, ty = y + dy;
          if (tx < 0 || ty < 0 || tx >= W || ty >= H || terrain[ty * W + tx] === WATER) wet = true;
        }
        const hill = Math.sin(x * 0.17 + s) * Math.cos(y * 0.21 - s) * 0.8 + Math.sin((x + y) * 0.09 + s * 3) * 0.6;
        corner[y * (W + 1) + x] = wet ? -0.15 : Math.max(0, hill + 0.5);
      }
    }
    const BASEK = { base: 1, stonebase: 1 };
    // Each connected group of bases is one level platform, a little above its highest ground; legs reach down to the ground.
    let plat = new Map(), platRev = -1;
    const chunks = new Map(), CH = 16;
    function clearChunks() {
      if (gl) for (const c of chunks.values()) if (c.buffer) gl.deleteBuffer(c.buffer);
      chunks.clear();
    }
    function ensurePlat(v) {
      if (platRev === v.buildRev) return;
      platRev = v.buildRev; clearChunks(); plat = new Map();
      const seen = new Set();
      for (const [start, b0] of v.builds) {
        if (!BASEK[b0.k] || seen.has(start)) continue;
        const group = [start]; seen.add(start); let top = 0;
        for (let h = 0; h < group.length; h++) {
          const i = group[h], x = i % v.W, y = (i - x) / v.W;
          for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) top = Math.max(top, corner[cy * (v.W + 1) + cx]);
          for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
            if (nx < 0 || ny < 0 || nx >= v.W || ny >= v.H) continue;
            const j = ny * v.W + nx;
            if (!seen.has(j) && BASEK[v.builds.get(j)?.k]) { seen.add(j); group.push(j); }
          }
        }
        for (const i of group) plat.set(i, top + 0.35);
      }
    }
    function height(v, x, y) {
      const raw = rawHeight(v, x, y);
      if (!plat.size) return raw;
      const p = plat.get(Kit.clamp(Math.floor(y), 0, v.H - 1) * v.W + Kit.clamp(Math.floor(x), 0, v.W - 1));
      return p === undefined ? raw : Math.max(raw, p);
    }
    function rawHeight(v, x, y) {
      const ix = Kit.clamp(Math.floor(x), 0, v.W - 1), iy = Kit.clamp(Math.floor(y), 0, v.H - 1), tx = x - ix, ty = y - iy, R = v.W + 1;
      const a = corner[iy * R + ix], b = corner[iy * R + ix + 1], c = corner[(iy + 1) * R + ix], d = corner[(iy + 1) * R + ix + 1];
      return Math.max(0, (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
    }

    function ensureCapacity(required) {
      if (required <= dyn.length) return;
      let size = dyn.length;
      while (size < required) size *= 2;
      const next = new Float32Array(size);
      next.set(dyn.subarray(0, n));
      dyn = next;
    }
    function tri(a, b, c, col) {
      ensureCapacity(n + 27);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const p of [a, b, c]) { dyn[n++] = p[0]; dyn[n++] = p[1]; dyn[n++] = p[2]; dyn[n++] = nx; dyn[n++] = ny; dyn[n++] = nz; dyn[n++] = col[0]; dyn[n++] = col[1]; dyn[n++] = col[2]; }
    }
    // A box centred on (x, z) with its bottom at y: sx along the facing direction, sz across it.
    function box(x, y, z, sx, sy, sz, col, yaw = 0) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const P = (i, j, k) => [x + (i * sx * c - k * sz * s) / 2, y + j * sy, z + (i * sx * s + k * sz * c) / 2];
      const q = [P(-1, 0, -1), P(1, 0, -1), P(1, 0, 1), P(-1, 0, 1), P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1)];
      for (const [a, b, d, e] of [[4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]) { tri(q[a], q[b], q[d], col); tri(q[a], q[d], q[e], col); }
    }
    function cone(x, y, z, r, h, col, sides = 6) {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Kit.TAU, b = ((i + 1) / sides) * Kit.TAU;
        tri([x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x, y + h, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], col);
      }
    }
    const rgb = (hex) => { const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex; return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };

    function buildTerrain(v) {
      makeHeights(v);
      const cols = [[0.13, 0.28, 0.5], [0.79, 0.7, 0.48], [0.34, 0.58, 0.27], [0.24, 0.45, 0.21], [0.48, 0.48, 0.43]];
      n = 0;
      const R = v.W + 1;
      for (let y = 0; y < v.H; y++) for (let x = 0; x < v.W; x++) {
        const t = v.terrain[y * v.W + x], k = 0.93 + (((x * 73 + y * 151) % 13) / 13) * 0.12, col = cols[t].map((c) => c * k);
        const h = (cx, cy) => (t === WATER ? -0.15 : corner[cy * R + cx]);
        const a = [x, h(x, y), y], b = [x + 1, h(x + 1, y), y], c = [x + 1, h(x + 1, y + 1), y + 1], d = [x, h(x, y + 1), y + 1];
        tri(a, d, c, col); tri(a, c, b, col);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, terrainBuf);
      gl.bufferData(gl.ARRAY_BUFFER, dyn.subarray(0, n), gl.STATIC_DRAW);
      terrainCount = n / 9; terrainSeed = v.seed;
    }

    const walk = new WeakMap(); // entity -> { x, y, phase, dir }
    function gait(o) {
      let w = walk.get(o);
      if (!w) walk.set(o, (w = { x: o.x, y: o.y, phase: 0, dir: 0 }));
      const d = Math.hypot(o.x - w.x, o.y - w.y);
      if (d > 0.004) { w.dir = Math.atan2(o.y - w.y, o.x - w.x); w.phase += d * 5; } else w.phase = 0;
      w.x = o.x; w.y = o.y;
      return w;
    }

    // Pieces on the edge of a tile: side 0 north, 1 east, 2 south, 3 west.
    const edgeFrame = (x, y, sd) => (sd === 0 || sd === 2 ? { horiz: true, cx: x + 0.5, cz: y + (sd === 2 ? 1 : 0) } : { horiz: false, cx: x + (sd === 1 ? 1 : 0), cz: y + 0.5 });
    const along = (f, a, y0, h, len, thick, col) => (f.horiz ? box(f.cx + a, y0, f.cz, len, h, thick, col) : box(f.cx, y0, f.cz + a, thick, h, len, col));
    const WOOD = [0.5, 0.33, 0.19], STONE = [0.5, 0.52, 0.57], DOORC = [0.86, 0.62, 0.34], FRAME = [0.36, 0.23, 0.12];
    // The parts that never move: baked once per chunk and reused every frame.
    function drawStatic(v, i, b, live) {
      const x = i % v.W, y = (i - x) / v.W, X = x + 0.5, Z = y + 0.5;
      if (BASEK[b.k]) {
        const L = plat.get(i), stone = b.k === 'stonebase';
        box(X, L - 0.16, Z, 1, 0.16, 1, stone ? [0.55, 0.57, 0.62] : [0.62, 0.45, 0.27]);
        for (const [cx, cz] of [[x + 0.07, y + 0.07], [x + 0.93, y + 0.07], [x + 0.07, y + 0.93], [x + 0.93, y + 0.93]]) {
          const g = rawHeight(v, cx, cz) - 0.05;
          box(cx, g, cz, 0.11, L - 0.16 - g, 0.11, stone ? [0.4, 0.42, 0.46] : [0.4, 0.28, 0.16]);
        }
        for (const [sd, c] of Object.entries(b.edges || {})) {
          if (c.k === 'door') { live.push({ i, kind: 'edoor', sd: +sd, L }); continue; }
          along(edgeFrame(x, y, +sd), 0, L, (c.n || 1) * 1.4 - 0.04, 1.02, 0.14, c.k === 'wall' ? WOOD : STONE);
        }
        if (b.top?.k === 'bed') { box(X, L, Z, 0.7, 0.3, 0.95, [0.55, 0.18, 0.22]); box(X, L + 0.3, Z - 0.3, 0.55, 0.12, 0.25, [0.95, 0.95, 0.95]); }
        else if (b.top?.k === 'fire') live.push({ i, kind: 'fire', L });
        else if (b.top?.k === 'chest') { box(X, L, Z, 0.72, 0.42, 0.52, [0.5, 0.33, 0.19]); box(X, L + 0.42, Z, 0.76, 0.12, 0.56, [0.42, 0.27, 0.15]); box(X, L + 0.3, Z + 0.27, 0.12, 0.14, 0.05, [3, 2.6, 1.4]); }
        return;
      }
      const G = rawHeight(v, X, Z) - 0.05;
      if (b.k === 'wall' || b.k === 'stonewall') box(X, G, Z, 1, (b.n || 1) * 1.4 - 0.04, 1, b.k === 'wall' ? WOOD : STONE);
      else if (b.k === 'door' || b.k === 'fire') live.push({ i, kind: b.k, L: G });
      else if (b.k === 'bed') { box(X, G, Z, 0.7, 0.3, 0.95, [0.55, 0.18, 0.22]); box(X, G + 0.3, Z - 0.3, 0.55, 0.12, 0.25, [0.95, 0.95, 0.95]); }
    }
    // Doors and fires change every frame, so they are drawn fresh.
    function drawLive(v, d) {
      const x = d.i % v.W, y = (d.i - x) / v.W, X = x + 0.5, Z = y + 0.5, open = v.doorOpen(d.i);
      if (d.kind === 'edoor') {
        const f = edgeFrame(x, y, d.sd);
        along(f, -0.46, d.L, 1.25, 0.1, 0.16, FRAME); along(f, 0.46, d.L, 1.25, 0.1, 0.16, FRAME); along(f, 0, d.L + 1.25, 0.2, 1.02, 0.16, FRAME);
        if (open) (f.horiz ? box(f.cx - 0.42, d.L, f.cz + 0.38, 0.1, 1.2, 0.76, DOORC) : box(f.cx + 0.38, d.L, f.cz - 0.42, 0.76, 1.2, 0.1, DOORC));
        else { along(f, 0, d.L, 1.2, 0.82, 0.1, DOORC); along(f, 0.25, d.L + 0.55, 0.14, 0.1, 0.16, [3, 2.82, 2.3]); }
      } else if (d.kind === 'door') {
        if (open) { box(X - 0.42, d.L, Z - 0.42, 0.16, 1.25, 0.16, FRAME); box(X + 0.42, d.L, Z + 0.42, 0.16, 1.25, 0.16, FRAME); box(X - 0.42, d.L, Z + 0.05, 0.12, 1.2, 0.75, DOORC); }
        else { box(X, d.L, Z, 0.9, 1.25, 0.9, DOORC); box(X, d.L + 1.25, Z, 1, 0.2, 1, FRAME); }
      } else {
        for (let k = 0; k < 6; k++) box(X + Math.cos(k) * 0.35, d.L, Z + Math.sin(k) * 0.35, 0.18, 0.16, 0.18, [0.42, 0.44, 0.48]);
        const fl = 0.85 + Math.random() * 0.3;
        cone(X, d.L + 0.05, Z, 0.24, 0.65 * fl, [3, 2.6, 2.1]); cone(X, d.L + 0.1, Z, 0.13, 0.45 * fl, [3, 2.85, 2.35]);
      }
    }
    function chunkOf(v, cx, cy) {
      const key = cy * 64 + cx;
      let c = chunks.get(key);
      if (c) return c;
      const sd = dyn, sn = n, live = [];
      dyn = scratch; n = 0;
      try {
        for (let y = cy * CH; y < Math.min(v.H, cy * CH + CH); y++) for (let x = cx * CH; x < Math.min(v.W, cx * CH + CH); x++) {
          const i = y * v.W + x, b = v.builds.get(i);
          if (b) drawStatic(v, i, b, live);
        }
        const count = n / 9, buffer = count ? gl.createBuffer() : null;
        if (count && !buffer) throw new Error('Unable to allocate a building chunk buffer');
        if (buffer) {
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, dyn.subarray(0, n), gl.STATIC_DRAW);
        }
        c = { buffer, count, live };
      } finally {
        scratch = dyn;
        dyn = sd; n = sn;
      }
      chunks.set(key, c);
      return c;
    }

    function buildObjects(v, centres) {
      n = 0;
      const R = 28, seen = new Set(), liveDone = new Set(), visibleChunks = new Set(), byCentre = new Map();
      for (const c of centres) {
        const nearby = [];
        for (let cy = Math.max(0, Math.floor((c.y - R) / CH)); cy <= Math.min((v.H - 1) / CH | 0, Math.floor((c.y + R) / CH)); cy++)
          for (let cx = Math.max(0, Math.floor((c.x - R) / CH)); cx <= Math.min((v.W - 1) / CH | 0, Math.floor((c.x + R) / CH)); cx++) {
            const key = cy * 64 + cx;
            const ch = chunkOf(v, cx, cy);
            nearby.push(ch);
            visibleChunks.add(ch);
            if (!liveDone.has(key)) {
              liveDone.add(key);
              for (const d of ch.live) drawLive(v, d);
            }
          }
        byCentre.set(c, nearby);
        for (let y = Math.max(0, Math.floor(c.y - R)); y < Math.min(v.H, c.y + R); y++)
          for (let x = Math.max(0, Math.floor(c.x - R)); x < Math.min(v.W, c.x + R); x++) {
            const i = y * v.W + x;
            if (!v.nodeT[i] || seen.has(i) || (x - c.x) ** 2 + (y - c.y) ** 2 > R * R) continue;
            seen.add(i);
            const X = x + 0.5, Z = y + 0.5, G = height(v, X, Z) - 0.05, t = v.nodeT[i];
            if (t === TREE) {
              const k = 0.85 + ((i * 37) % 10) / 30;
              box(X, G, Z, 0.24, 0.9 * k, 0.24, [0.36, 0.24, 0.13]);
              cone(X, G + 0.7 * k, Z, 0.7 * k, 1.3 * k, [0.14, 0.36, 0.17]);
              cone(X, G + 1.35 * k, Z, 0.52 * k, 1.1 * k, [0.18, 0.46, 0.21]);
            } else if (t === ROCK || t === ORE) {
              cone(X, G, Z, 0.55, 0.75, [0.55, 0.56, 0.62], 5);
              if (t === ORE) { box(X + 0.22, G + 0.3, Z + 0.1, 0.18, 0.18, 0.18, [0.95, 0.65, 0.2]); box(X - 0.2, G + 0.2, Z - 0.2, 0.18, 0.18, 0.18, [0.95, 0.65, 0.2]); }
            } else if (t === BUSH) {
              cone(X, G, Z, 0.4, 0.55, [0.25, 0.58, 0.28]);
              for (let k = 0; k < 3; k++) box(X + Math.cos(k * 2.1) * 0.24, G + 0.25, Z + Math.sin(k * 2.1) * 0.24, 0.1, 0.1, 0.1, [0.55, 0.42, 1]);
            }
          }
      }
      // The house outline on the ground.
      for (const b of v.house) {
        if (!centres.some((c) => Math.abs(b.x - c.x) < 16 && Math.abs(b.y - c.y) < 16)) continue;
        const col = [2.95, 2.95, 2.95];
        if (b.slot === 'edge') {
          const f = edgeFrame(b.x, b.y, b.side);
          for (const L of b.n - 1 > b.level ? [b.level, b.n - 1] : [b.level]) along(f, 0, height(v, b.x + 0.5, b.y + 0.5) + 0.03 + L * 1.4, 0.05, 0.96, 0.08, col);
          continue;
        }
        for (const L of b.n - 1 > b.level ? [b.level, b.n - 1] : [b.level]) {
          const G = height(v, b.x + 0.5, b.y + 0.5) + 0.03 + L * 1.4;
          for (const d of [0.08, 0.92]) { box(b.x + 0.5, G, b.y + d, 0.84, 0.05, 0.07, col); box(b.x + d, G, b.y + 0.5, 0.07, 0.05, 0.84, col); }
        }
      }
      for (const m of v.mobs) {
        const w = gait(m), g = height(v, m.x, m.y), c = Math.cos(w.dir), s = Math.sin(w.dir), r = m.r;
        const col = m.flash > 0 ? [1, 1, 1] : m.kind === 'deer' ? [0.78, 0.62, 0.42] : m.kind === 'wolf' ? [0.55, 0.56, 0.62] : [0.3, 0.12, 0.42];
        const at = (f, side) => [m.x + c * f - s * side, m.y + s * f + c * side];
        for (const [f, side, k] of [[0.7, 0.5, 0], [0.7, -0.5, 1], [-0.7, 0.5, 1], [-0.7, -0.5, 0]]) {
          const [x, z] = at(f * r + Math.sin(w.phase + k * Math.PI) * 0.1, side * r);
          box(x, g, z, 0.13, 0.35, 0.13, col, w.dir);
        }
        box(m.x, g + 0.3, m.y, r * 2.1, r * 1.1, r * 1.2, col, w.dir);
        const [hx, hz] = at(r * 1.25, 0);
        box(hx, g + 0.3 + r * 0.7, hz, r * 0.9, r * 0.8, r * 0.8, col, w.dir);
        const eye = m.kind === 'crawler' ? [2.9, 2.65, 3] : [0.1, 0.08, 0.05];
        for (const side of [-0.22, 0.22]) { const [ex, ez] = at(r * 1.72, side * r); box(ex, g + 0.35 + r * 1.15, ez, 0.07, 0.07, 0.07, eye, w.dir); }
      }
      for (const e of v.present) {
        const g = height(v, e.x, e.y) + (e.alt || 0), w = gait(e), a = e.aim, c = Math.cos(a), s = Math.sin(a);
        if (e.dead > 0) { box(e.x, g, e.y, 1.1, 0.25, 0.45, [0.4, 0.4, 0.45], a); continue; }
        const col = e.hurt > 0 && Math.floor(e.hurt * 12) % 2 ? [1, 1, 1] : rgb(e.p.color), skin = [0.93, 0.74, 0.58];
        const at = (f, side) => [e.x + c * f - s * side, e.y + s * f + c * side];
        const step = Math.sin(w.phase) * 0.2;
        for (const [side, k] of [[0.13, 1], [-0.13, -1]]) { const [x, z] = at(step * k, side); box(x, g, z, 0.17, 0.5, 0.17, [0.2, 0.23, 0.35], a); }
        box(e.x, g + 0.5, e.y, 0.3, 0.55, 0.5, col, a);
        box(e.x, g + 1.08, e.y, 0.34, 0.34, 0.34, skin, a);
        const [lx, lz] = at(-step, -0.33); box(lx, g + 0.58, lz, 0.14, 0.45, 0.13, skin, a);
        const reach = e.swing > 0 ? 0.5 : 0.18;
        const [rx, rz] = at(reach, 0.33); box(rx, g + (e.swing > 0 ? 0.75 : 0.6), rz, e.swing > 0 ? 0.45 : 0.16, 0.14, 0.13, skin, a);
        const held = { axe: [0.7, 0.72, 0.8], pick: [0.6, 0.62, 0.68], spear: [0.65, 0.46, 0.25], sword: [0.85, 0.9, 1], torch: [3, 2.7, 2.15] }[e.sel];
        if (held) { const [tx, tz] = at(reach + 0.2, 0.33); box(tx, g + 0.65, tz, 0.09, e.sel === 'spear' ? 1 : 0.55, 0.09, held); }
      }
      for (const b of v.bags) { const gy = height(v, b.x, b.y); box(b.x, gy, b.y, 0.45, 0.35, 0.35, [0.75, 0.5, 0.2]); box(b.x, gy + 0.4, b.y, 0.12, 5, 0.12, [2.4, 2, 0.6]); } // a gold beam marks it
      staticVerts = [...visibleChunks].reduce((sum, ch) => sum + ch.count, 0);
      return byCentre;
    }

    // ---- Camera maths ----
    function viewProj(eye, at, aspect) {
      const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const z = norm(sub(eye, at)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
      const V = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
      const f = 1 / Math.tan(0.5), near = 0.1, far = 80;
      const P = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
      const M = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) M[c * 4 + r] += P[k * 4 + r] * V[c * 4 + k];
      return M;
    }
    function camera(v, e, p) {
      // Holding something to build: look from higher up, so your body doesn't hide the spot.
      const building = !!v.ITEMS[e.sel]?.build;
      const yaw = yawOf(p), el = building ? 1.15 + (p.raw?.y2 || 0) * 0.15 : 0.55 + (p.raw?.y2 || 0) * 0.4, fx = Math.cos(yaw), fy = Math.sin(yaw);
      const px = e.x - fy * 0.75, py = e.y + fx * 0.75, g = height(v, e.x, e.y) + (e.alt || 0); // over the right shoulder
      const full = 5;
      let dist = full;
      // Move in closer when a tree, rock or wall is between the camera and you.
      for (let d = 0.6; d <= full && (e.alt || 0) < 1; d += 0.3) {
        const x = Math.floor(px - fx * d * Math.cos(el)), y = Math.floor(py - fy * d * Math.cos(el));
        if (x < 0 || y < 0 || x >= v.W || y >= v.H) break;
        const i = y * v.W + x, t = v.nodeT[i], b = v.builds.get(i);
        if ((t === TREE || (b && /wall|door/.test(b.k))) && 1.2 + d * Math.sin(el) < 2.2) { dist = Math.max(1.4, d - 0.4); break; }
      }
      const ex = px - fx * dist * Math.cos(el), ey = py - fy * dist * Math.cos(el);
      const eye = [ex, Math.max(height(v, ex, ey) + 0.5, g + 1.2 + dist * Math.sin(el)), ey];
      return { eye, at: [px + fx * 1.6, g + (building ? 0 : 0.7), py + fy * 1.6] };
    }

    // ---- Drawing ----
    let lastDraw = 0, scale = 0.85, avg = 0, staticVerts = 0;
    function draw(ctx, w, h) {
      const v = base.view();
      if (!gl) { Kit.clear(ctx, w, h); Kit.banner(ctx, w, h, 'No 3D here', 'This browser has WebGL turned off. Play Outpost instead.', ''); return; }
      if (!v.ready) { Kit.clear(ctx, w, h); Kit.banner(ctx, w, h, 'Loading the island…', '', ''); return; }
      const mine = v.present.filter((e) => !e.p.bot).slice(0, 4), count = mine.length;
      if (!count) { Kit.clear(ctx, w, h); Kit.banner(ctx, w, h, 'Waiting for players', '', ''); return; }
      // Steady frame rate: 60 for one or two views, 30 for three or four. Resolution drops if the laptop falls behind.
      const target = count > 2 ? 1000 / 30 : 1000 / 60, now = performance.now(), since = now - lastDraw;
      if (since < target - 4) return;
      lastDraw = now;
      if (since < 500) {
        avg = avg ? avg * 0.95 + since * 0.05 : since;
        if (avg > target * 1.25 && scale > 0.6) { scale -= 0.1; avg = target; }
        else if (avg < target * 1.08 && scale < 1) scale = Math.min(1, scale + 0.003);
      }
      const gw = Math.round(w * scale), gh = Math.round(h * scale);
      if (glc.width !== gw || glc.height !== gh) { glc.width = gw; glc.height = gh; }
      if (terrainSeed !== v.seed) buildTerrain(v);
      ensurePlat(v);
      const chunkViews = buildObjects(v, mine);

      const day = 1 - v.dark / 0.86;
      const sky = [0.03 + 0.5 * day, 0.04 + 0.71 * day, 0.1 + 0.82 * day];
      gl.useProgram(prog);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.SCISSOR_TEST);
      gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
      gl.bufferData(gl.ARRAY_BUFFER, dyn.subarray(0, n), gl.DYNAMIC_DRAW);
      const attribs = () => { for (const [i, k] of ['p', 'nm', 'c'].entries()) { gl.enableVertexAttribArray(loc[k]); gl.vertexAttribPointer(loc[k], 3, gl.FLOAT, false, 36, i * 12); } };
      const fires = [...v.builds].filter(([, b]) => b.k === 'fire' || b.top?.k === 'fire').map(([i]) => ({ x: (i % v.W) + 0.5, y: Math.floor(i / v.W) + 0.5, r: 7 }));
      const torches = v.present.filter((e) => e.dead <= 0).map((e) => ({ x: e.x, y: e.y, r: e.sel === 'torch' ? 6 : 2.5 }));

      const cols = count > 1 ? 2 : 1, rows = count > 2 ? 2 : 1;
      const views = mine.map((e, i) => ({ e, x: (i % cols) * (w / cols), y: Math.floor(i / cols) * (h / rows), w: w / cols, h: h / rows }));
      gl.clearColor(0, 0, 0, 1); gl.scissor(0, 0, gw, gh); gl.clear(gl.COLOR_BUFFER_BIT);
      for (const q of views) {
        const cam = camera(v, q.e, q.e.p), M = viewProj(cam.eye, cam.at, q.w / q.h);
        q.M = M;
        const r = [Math.round(q.x * scale), Math.round(gh - (q.y + q.h) * scale), Math.round(q.w * scale), Math.round(q.h * scale)];
        gl.viewport(...r); gl.scissor(...r);
        gl.clearColor(...sky, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(loc.vp, false, M);
        gl.uniform3fv(loc.eye, cam.eye); gl.uniform3fv(loc.sky, sky);
        gl.uniform1f(loc.day, day); gl.uniform1f(loc.fogEnd, scale < 0.65 ? 20 : 28);
        const lights = [...fires, ...torches].sort((a, b) => Math.hypot(a.x - q.e.x, a.y - q.e.y) - Math.hypot(b.x - q.e.x, b.y - q.e.y)).slice(0, 8);
        const L = new Float32Array(32);
        lights.forEach((l, i) => L.set([l.x, height(v, l.x, l.y) + 1, l.y, l.r], i * 4));
        gl.uniform4fv(loc.L, L);
        gl.bindBuffer(gl.ARRAY_BUFFER, terrainBuf); attribs(); gl.drawArrays(gl.TRIANGLES, 0, terrainCount);
        for (const ch of chunkViews.get(q.e) || []) {
          if (!ch.buffer) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, ch.buffer); attribs(); gl.drawArrays(gl.TRIANGLES, 0, ch.count);
        }
        if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf); attribs(); gl.drawArrays(gl.TRIANGLES, 0, n / 9); }
      }
      ctx.drawImage(glc, 0, 0, w, h);
      for (const q of views) hud(ctx, v, q);
      if (count > 1) { ctx.fillStyle = '#0d0f1c'; ctx.fillRect(w / 2 - 2, 0, 4, h); if (rows > 1) ctx.fillRect(0, h / 2 - 2, w, 4); }
      if (v.banner) Kit.banner(ctx, w, h, v.banner.big, v.banner.small, '');
    }

    function project(q, x, y, z) {
      const M = q.M, cx = M[0] * x + M[4] * y + M[8] * z + M[12], cy = M[1] * x + M[5] * y + M[9] * z + M[13], cw = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (cw < 0.2 || cw > 22) return null;
      return { x: q.x + (cx / cw / 2 + 0.5) * q.w, y: q.y + (0.5 - cy / cw / 2) * q.h };
    }
    // A see-through footprint: green if it fits, red if not.
    function outline(ctx, v, q, g) {
      const t = 0.07, edge = g.slot === 'edge', base = g.slot === 'base', span = base ? 2 : 1;
      const tall = edge ? 1.4 : base ? 0.16 : g.k === 'fire' ? 0.65 : 0.4;
      const y = height(v, g.x + span / 2, g.y + span / 2) + (edge ? g.level * 1.4 : base ? 0.2 : 0);
      let [x0, x1, z0, z1] = [g.x, g.x + span, g.y, g.y + span];
      if (edge) { if (g.side === 0) { z0 = g.y - t; z1 = g.y + t; } else if (g.side === 2) { z0 = g.y + 1 - t; z1 = g.y + 1 + t; } else if (g.side === 1) { x0 = g.x + 1 - t; x1 = g.x + 1 + t; } else { x0 = g.x - t; x1 = g.x + t; } }
      const pts = [0, tall].flatMap((up) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([px, pz]) => project(q, px, y + up + 0.03, pz)));
      if (pts.some((p) => !p)) return;
      const path = (ids) => { ctx.beginPath(); ids.forEach((i, k) => ctx[k ? 'lineTo' : 'moveTo'](pts[i].x, pts[i].y)); ctx.closePath(); };
      ctx.fillStyle = g.ok ? 'rgba(124,240,197,.35)' : 'rgba(255,93,115,.35)';
      ctx.strokeStyle = g.ok ? '#7cf0c5' : '#ff5d73'; ctx.lineWidth = 2;
      path([0, 1, 2, 3]); ctx.fill(); ctx.stroke();
      path([4, 5, 6, 7]); ctx.fill(); ctx.stroke();
      for (let i = 0; i < 4; i++) { path([i, i + 4]); ctx.stroke(); }
    }
    // Tiny top-down map of what's around you (the way you face is up).
    let mapPic = null, mapSeed = null;
    function minimap(ctx, v, q) {
      if (mapSeed !== v.seed) {
        mapSeed = v.seed;
        mapPic = document.createElement('canvas'); mapPic.width = v.W; mapPic.height = v.H;
        const g = mapPic.getContext('2d'), cols = ['#1b3a6b', '#c9b27a', '#4f8a43', '#3a6b35', '#77776c'];
        for (let y = 0; y < v.H; y++) for (let x = 0; x < v.W; x++) { g.fillStyle = cols[v.terrain[y * v.W + x]]; g.fillRect(x, y, 1, 1); }
      }
      const size = q.w < 700 || q.h < 400 ? 100 : 140, span = 32, k = size / span, e = q.e;
      const mx = q.x + 10, my = q.y + 44, x0 = e.x - span / 2, y0 = e.y - span / 2;
      const X = (x) => mx + (x - x0) * k, Y = (y) => my + (y - y0) * k;
      ctx.save(); ctx.beginPath(); ctx.roundRect(mx, my, size, size, 8); ctx.clip();
      ctx.fillStyle = '#1b3a6b'; ctx.fillRect(mx, my, size, size);
      ctx.translate(mx + size / 2, my + size / 2); ctx.rotate(-e.aim - Math.PI / 2); ctx.translate(-mx - size / 2, -my - size / 2);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(mapPic, X(0), Y(0), v.W * k, v.H * k); ctx.imageSmoothingEnabled = true;
      const dots = [null, '#1d4a22', '#b4b8c4', '#e8a33d', '#8a6cff'], made = { wall: '#7a5230', door: '#e0a458', stonewall: '#d0d3dd', fire: '#ff9f1c', bed: '#e04858', base: '#a07a4a', stonebase: '#9aa0b0' };
      const pad = span / 4;
      for (let y = Math.max(0, Math.floor(y0 - pad)); y < Math.min(v.H, y0 + span + pad); y++)
        for (let x = Math.max(0, Math.floor(x0 - pad)); x < Math.min(v.W, x0 + span + pad); x++) {
          const i = y * v.W + x, b = v.builds.get(i);
          if (!b && !v.nodeT[i]) continue;
          ctx.fillStyle = b ? made[b.k] : dots[v.nodeT[i]];
          const s = b ? k : k * 0.7;
          ctx.fillRect(X(x + 0.5) - s / 2, Y(y + 0.5) - s / 2, s, s);
        }
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
      for (const b of v.house) if (Math.abs(b.x - e.x) < span * 0.75 && Math.abs(b.y - e.y) < span * 0.75) ctx.strokeRect(X(b.x), Y(b.y), k, k);
      const dot = (x, y, r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X(x), Y(y), r, 0, Kit.TAU); ctx.fill(); };
      for (const b of v.bags) dot(b.x, b.y, 5, '#ffd166');
      for (const m of v.mobs) dot(m.x, m.y, 2.5, m.kind === 'deer' ? '#e6c49a' : '#ff3355');
      for (const o of v.present) if (o !== e) dot(o.x, o.y, 3.5, o.p.color);
      // You: an arrow showing which way you face.
      ctx.translate(X(e.x), Y(e.y)); ctx.rotate(e.aim);
      ctx.fillStyle = e.p.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, 5); ctx.lineTo(-5, -5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.roundRect(mx, my, size, size, 8); ctx.stroke();
    }
    function panel(ctx, x, y, w, h, fill = 'rgba(13,15,28,.7)') { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill(); }
    function hud(ctx, v, q) {
      const e = q.e, s = st(e.p), small = q.w < 700, u = small ? 0.8 : 1;
      ctx.save(); ctx.beginPath(); ctx.rect(q.x, q.y, q.w, q.h); ctx.clip();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const o of v.present) {
        if (o === e) continue;
        const at = project(q, o.x, height(v, o.x, o.y) + (o.alt || 0) + 1.8, o.y);
        if (at) { ctx.font = 'bold 14px system-ui'; ctx.fillStyle = o.p.color; ctx.fillText(o.p.label, at.x, at.y); }
      }
      ctx.font = 'bold 15px system-ui';
      for (const f of v.floaters) {
        if (Math.hypot(f.x - e.x, f.y - e.y) > 6) continue;
        const at = project(q, f.x, height(v, f.x, f.y) + 1.5 + (1.4 - f.t) * 0.5, f.y);
        if (at) { ctx.fillStyle = f.color; ctx.fillText(f.text, at.x, at.y); }
      }
      // Where you'll hit or build.
      const g = e.dead <= 0 && !s.bag && !s.design && v.ITEMS[e.sel]?.build ? v.ghost(e) : null;
      if (g) outline(ctx, v, q, g);
      else if (e.dead <= 0 && !s.bag && !s.design && !e.fly) {
        const tx = e.x + Math.cos(e.aim) * 1.8, ty = e.y + Math.sin(e.aim) * 1.8, at = project(q, tx, height(v, tx, ty) + 1, ty);
        if (at) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(at.x, at.y, 7, 0, Kit.TAU); ctx.stroke(); }
      }
      if (s.flash > 0) { ctx.strokeStyle = `rgba(255,60,80,${s.flash * 1.6})`; ctx.lineWidth = 18; ctx.strokeRect(q.x, q.y, q.w, q.h); }

      const kit = v.kitFor(e), night = v.clock >= 300 && v.clock < 405;
      panel(ctx, q.x + 10, q.y + 10, 190, 28);
      ctx.fillStyle = e.p.color; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'left';
      ctx.fillText(`${e.p.label}  ·  Day ${v.day} ${night ? '🌙' : '☀️'}`, q.x + 18, q.y + 24);

      minimap(ctx, v, q);

      // Hotbar with health and food above it.
      const size = 46 * u, slots = quickBar(e, kit), sel = Math.max(0, slots.findIndex((x) => x.sel));
      const from = Kit.clamp(sel - 2, 0, Math.max(0, slots.length - 6)), shown = slots.slice(from, from + 6);
      const bw = shown.length * (size + 4), bx = q.x + (q.w - bw) / 2, by = q.y + q.h - size - 10;
      shown.forEach((it, i) => {
        const x = bx + i * (size + 4);
        panel(ctx, x, by, size, size);
        if (it.sel) { ctx.strokeStyle = e.p.color; ctx.lineWidth = 3; ctx.strokeRect(x, by, size, size); }
        ctx.textAlign = 'center'; ctx.font = `${22 * u}px system-ui`; ctx.fillStyle = '#fff'; ctx.fillText(it.icon, x + size / 2, by + size / 2);
        if (it.n) { ctx.font = `bold ${11 * u}px system-ui`; ctx.fillText(it.n, x + size - 10, by + size - 9); }
      });
      for (const [i, [val, col]] of [[e.hp / v.MAXHP, '#ff5d73'], [e.food / v.MAXFOOD, '#ffd166']].entries()) {
        const x = q.x + q.w / 2 - 100 + i * 105;
        ctx.fillStyle = 'rgba(13,15,28,.7)'; ctx.fillRect(x, by - 14, 95, 8);
        ctx.fillStyle = col; ctx.fillRect(x, by - 14, 95 * Kit.clamp(val, 0, 1), 8);
      }
      if (e.dead > 0) { ctx.textAlign = 'center'; ctx.font = 'bold 28px system-ui'; ctx.fillStyle = '#fff'; ctx.fillText(`You fainted. Waking in ${Math.ceil(e.dead)}`, q.x + q.w / 2, q.y + q.h / 2); }
      if (s.bag) bagPanel(ctx, v, q, s);
      if (s.design) designPanel(ctx, v, q, s);
      if (s.map && s.view) mapPanel(ctx, v, q, s);
      ctx.restore();
    }
    // One letter per square: ground type and what's on it. The phone draws the same letters.
    const MADE = { wall: 5, stonewall: 6, door: 7, bed: 8, fire: 9, base: 11, stonebase: 12 };
    function squares(v) {
      const planned = new Set(v.house.map((b) => b.i));
      let out = '';
      for (let i = 0; i < v.W * v.H; i++) {
        const b = v.builds.get(i), on = b ? MADE[b.top?.k || b.k] || 5 : planned.has(i) ? 10 : v.nodeT[i];
        out += String.fromCharCode(40 + v.terrain[i] * 16 + on);
      }
      return out;
    }
    function sendMap(p, v) {
      const people = v.present.map((o) => [+o.x.toFixed(1), +o.y.toFixed(1), +o.aim.toFixed(2), o.p.color, o.p === p ? 1 : 0]);
      hub.send(p.id, { t: 'island', w: v.W, h: v.H, cells: squares(v), people });
    }
    function onView(p, m) { const s = st(p); if (s.map) s.view = { x: m.x, y: m.y, z: m.z }; }
    // The laptop shows the same spot and zoom as the phone.
    function mapPanel(ctx, v, q, s) {
      const px = q.x + 12, py = q.y + 12, pw = q.w - 24, ph = q.h - 24, cell = pw / s.view.z;
      const x0 = s.view.x - pw / cell / 2, y0 = s.view.y - ph / cell / 2;
      panel(ctx, px, py, pw, ph, '#12152a');
      ctx.save(); ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 8); ctx.clip();
      const ground = ['#1b3a6b', '#8f8058', '#3f6b36', '#2f562b', '#5d5d55'];
      const on = [null, '#163c1b', '#c3c7d2', '#e8a33d', '#a78bff', '#8a5a30', '#b9bdca', '#e0a458', '#e04858', '#ff9f1c', null, '#a07a4a', '#9aa0b0'];
      const planned = new Set(v.house.map((b) => b.i));
      for (let y = Math.max(0, Math.floor(y0)); y < Math.min(v.H, y0 + ph / cell); y++)
        for (let x = Math.max(0, Math.floor(x0)); x < Math.min(v.W, x0 + pw / cell); x++) {
          const i = y * v.W + x, b = v.builds.get(i), X = px + (x - x0) * cell, Y = py + (y - y0) * cell;
          ctx.fillStyle = ground[v.terrain[i]]; ctx.fillRect(X, Y, cell + 0.5, cell + 0.5);
          if (b) { ctx.fillStyle = on[MADE[b.top?.k || b.k] || 5]; ctx.fillRect(X + 1, Y + 1, cell - 2, cell - 2); }
          else if (v.nodeT[i]) { ctx.fillStyle = on[v.nodeT[i]]; ctx.fillRect(X + cell * 0.22, Y + cell * 0.22, cell * 0.56, cell * 0.56); }
          if (!b && planned.has(i)) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(X + 1.5, Y + 1.5, cell - 3, cell - 3); }
        }
      for (const o of v.present) {
        ctx.save(); ctx.translate(px + (o.x - x0) * cell, py + (o.y - y0) * cell);
        const r = Math.max(7, cell * 0.6);
        ctx.fillStyle = o.p.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath();
        if (o === q.e) { ctx.rotate(o.aim); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.7, r * 0.75); ctx.lineTo(-r * 0.7, -r * 0.75); ctx.closePath(); }
        else ctx.arc(0, 0, r * 0.55, 0, Kit.TAU);
        ctx.fill(); ctx.stroke(); ctx.restore();
      }
      ctx.restore();
    }
    function designPanel(ctx, v, q, s) {
      const cell = q.w < 700 || q.h < 500 ? 18 : 26;
      const cols = Kit.clamp(Math.floor((q.w - 40) / cell), 9, 33), rows = Kit.clamp(Math.floor((q.h - 70) / cell), 7, 27);
      const wide = cell * cols, tall = cell * rows;
      const pw = Math.max(wide + 20, 320), ph = tall + 42, px = q.x + (q.w - pw) / 2, py = q.y + (q.h - ph) / 2, gx = px + (pw - wide) / 2;
      panel(ctx, px, py, pw, ph, 'rgba(18,21,40,.96)');
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const ground = ['#1b3a6b', '#8f8058', '#3f6b36', '#2f562b', '#5d5d55'], dots = [null, '#163c1b', '#c3c7d2', '#e8a33d', '#a78bff'];
      const kindOf = (k) => BRUSHES.find((b) => b[0] === k);
      const planAt = new Map();
      for (const b of v.house) { if (!planAt.has(b.i)) planAt.set(b.i, []); planAt.get(b.i).push(b); }
      // (u, d) are squares across and down the turned map; (x, y) are squares on the island.
      const [fx, fy] = AHEAD[s.k || 0], rx = -fy, ry = fx;
      const ou = (rx < 0 ? v.W - 1 : 0) + (ry < 0 ? v.H - 1 : 0), od = (fx > 0 ? v.W - 1 : 0) + (fy > 0 ? v.H - 1 : 0);
      const across = (x, y) => rx * x + ry * y + ou, down = (x, y) => od - fx * x - fy * y;
      const VW = rx ? v.W : v.H, VH = rx ? v.H : v.W, cu = across(s.gx, s.gy), cd = down(s.gx, s.gy);
      if (s.vx == null) { s.vx = cu - (cols >> 1); s.vy = cd - (rows >> 1); }
      s.vx = Kit.clamp(Kit.clamp(s.vx, cu - cols + 1, cu), 0, VW - cols);
      s.vy = Kit.clamp(Kit.clamp(s.vy, cd - rows + 1, cd), 0, VH - rows);
      const left = s.vx, top = s.vy;
      const bar = (cx, cy, vs, col, w, dash) => { // a coloured line along one edge of a square
        ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash ? [3, 2] : []); ctx.beginPath();
        if (vs === 0) { ctx.moveTo(cx, cy); ctx.lineTo(cx + cell, cy); } else if (vs === 2) { ctx.moveTo(cx, cy + cell); ctx.lineTo(cx + cell, cy + cell); }
        else if (vs === 3) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + cell); } else { ctx.moveTo(cx + cell, cy); ctx.lineTo(cx + cell, cy + cell); }
        ctx.stroke(); ctx.setLineDash([]);
      };
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const u = left + i - ou, d = top + j - od, x = rx * u - fx * d, y = ry * u - fy * d, t = y * v.W + x, cx = gx + i * cell, cy = py + 8 + j * cell, mid = [cx + cell / 2, cy + cell / 2];
        ctx.fillStyle = ground[v.terrain[t]]; ctx.fillRect(cx + 0.5, cy + 0.5, cell - 1, cell - 1);
        const built = v.builds.get(t), plans = planAt.get(t) || [], isBase = built && v.BUILD[built.k].slot === 'base';
        if (v.nodeT[t]) { ctx.fillStyle = dots[v.nodeT[t]]; ctx.beginPath(); ctx.arc(...mid, cell * 0.28, 0, Kit.TAU); ctx.fill(); }
        const label = (k, n) => { ctx.fillStyle = '#fff'; ctx.font = `bold ${cell * 0.55}px system-ui`; ctx.fillText(/wall/.test(k) ? n : kindOf(k)[1], ...mid); };
        if (built) {
          ctx.fillStyle = kindOf(built.k)[2]; ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
          if (!isBase) label(built.k, built.n || 1);
          else if (built.top) label(built.top.k, 1);
        }
        for (const pl of plans) {
          if (pl.slot === 'edge') { if (!built?.edges?.[pl.side]) bar(cx, cy, viewSide(s, pl.side), '#fff', 3, true); }
          else if (pl.slot === 'top') { if (!built?.top) { ctx.globalAlpha = 0.65; label(pl.k, 1); ctx.globalAlpha = 1; } }
          else if (!built) { ctx.setLineDash([3, 2]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(cx + 2, cy + 2, cell - 4, cell - 4); ctx.setLineDash([]); ctx.globalAlpha = 0.65; label(pl.k, pl.n); ctx.globalAlpha = 1; }
        }
        if (isBase) for (const [sd, c] of Object.entries(built.edges || {})) bar(cx, cy, viewSide(s, +sd), kindOf(c.k)[2], 3 + Math.min(4, (c.n || 1) * 0.6), false);
      }
      // You (arrow) and the others (dots).
      for (const o of v.present) {
        const i = across(o.x - 0.5, o.y - 0.5) + 0.5 - left, j = down(o.x - 0.5, o.y - 0.5) + 0.5 - top;
        if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
        ctx.save(); ctx.translate(gx + i * cell, py + 8 + j * cell);
        ctx.fillStyle = o.p.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath();
        if (o === q.e) { ctx.rotate(o.aim - (s.k || 0) * Math.PI / 2 - Math.PI / 2); ctx.moveTo(cell * 0.55, 0); ctx.lineTo(-cell * 0.35, cell * 0.4); ctx.lineTo(-cell * 0.35, -cell * 0.4); ctx.closePath(); }
        else ctx.arc(0, 0, cell * 0.25, 0, Kit.TAU);
        ctx.fill(); ctx.stroke(); ctx.restore();
      }
      // The white cursor: a bar on the chosen edge, or the whole square for the middle.
      const kx = gx + (cu - left) * cell, ky = py + 8 + (cd - top) * cell, ws = worldSide(s);
      if (ws < 4) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.strokeRect(kx, ky, cell, cell); bar(kx, ky, viewSide(s, ws), '#fff', 5, false); }
      else { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(kx, ky, cell, cell); }
      // One line under the map: what's picked and what's under the highlight.
      const at = s.gy * v.W + s.gx, here = v.builds.get(at), brush = BRUSHES[s.brush], mine = planAt.get(at) || [];
      const piece = ws < 4 ? here?.edges?.[ws] : here?.top || here;
      const out = mine.find((b) => (ws < 4 ? b.slot === 'edge' && b.side === ws : true));
      const what = piece ? `${v.ITEMS[piece.k].name}${piece.n > 1 ? ' ×' + piece.n : ''}` : out ? 'Outline' : 'Empty';
      ctx.fillStyle = '#eef0ff'; ctx.font = 'bold 13px system-ui';
      ctx.fillText(`Placing ${brush[1]} ${v.ITEMS[brush[0]].name} on the ${['front', 'right', 'back', 'left', 'middle'][s.side]}   ·   Here: ${what}`, px + pw / 2, py + tall + 24, pw - 12);
    }
    function bagPanel(ctx, v, q, s) {
      const pw = Math.min(560, q.w - 20), ph = Math.min(400, q.h - 20), px = q.x + (q.w - pw) / 2, py = q.y + (q.h - ph) / 2;
      panel(ctx, px, py, pw, ph, 'rgba(18,21,40,.95)');
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = (pw - 20) / TABS.length;
      TABS.forEach((t, i) => {
        if (s.tab === i) panel(ctx, px + 10 + i * tw + 2, py + 6, tw - 4, 26, '#34406e');
        ctx.fillStyle = s.tab === i ? '#7cf0c5' : '#9aa0c3'; ctx.font = 'bold 14px system-ui';
        ctx.fillText(t, px + 10 + (i + 0.5) * tw, py + 19, tw - 8);
      });
      const e = q.e, list = bagList(v, e, s.tab);
      s.cur = Kit.clamp(s.cur, 0, Math.max(0, list.length - 1));
      const cols = 3, cw = (pw - 20) / cols, ch = 46, fit = Math.max(1, Math.floor((ph - 100) / ch));
      const first = Math.max(0, Math.floor(s.cur / cols) - fit + 1) * cols;
      list.slice(first, first + fit * cols).forEach((it, k) => {
        const i = first + k, x = px + 10 + (k % cols) * cw, y = py + 38 + Math.floor(k / cols) * ch;
        panel(ctx, x + 2, y + 2, cw - 4, ch - 4, i === s.cur ? '#34406e' : '#161a2e');
        if (i === s.cur) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y + 2, cw - 4, ch - 4); }
        const pinned = it.kind !== 'make' && (e.pins || []).includes(it.k);
        ctx.globalAlpha = it.kind === 'make' && !it.ok ? 0.45 : 1;
        ctx.textAlign = 'left'; ctx.fillStyle = '#eef0ff'; ctx.font = 'bold 13px system-ui';
        ctx.fillText(`${it.icon} ${it.kind === 'make' && it.k ? 'Make ' : it.kind === 'take' ? 'Take ' : it.kind === 'put' ? 'Put in ' : ''}${it.name}${pinned ? ' ★' : ''}`, x + 8, y + 16, cw - 14);
        ctx.fillStyle = '#9aa0c3'; ctx.font = '12px system-ui';
        ctx.fillText(it.kind === 'make' ? it.cost : it.kind === 'take' ? it.n + ' in the chest' : it.sel ? 'in your hand' : it.n ? 'you have ' + it.n : '', x + 8, y + 32, cw - 14);
        ctx.globalAlpha = 1;
      });
      if (!list.length) { ctx.textAlign = 'center'; ctx.fillStyle = '#9aa0c3'; ctx.font = '13px system-ui'; ctx.fillText('Nothing here yet', px + pw / 2, py + 70); }
      // About the highlighted item.
      const it = list[s.cur];
      const about = !it ? '' : it.kind === 'make' ? `ENTER: make · costs ${it.cost}${it.note ? ' · ' + it.note : ''}` : it.kind === 'hold' ? `ENTER: hold · ${it.use || ''}` : it.kind === 'take' || it.kind === 'put' ? 'ENTER: move 10' : it.kind === 'none' ? 'Walk up to a chest to use it' : 'Used for making and building';
      ctx.textAlign = 'center'; ctx.fillStyle = '#7cf0c5'; ctx.font = 'bold 13px system-ui';
      ctx.fillText(about, px + pw / 2, py + ph - 58, pw - 20);
      const kit = v.kitFor(e);
      ctx.textAlign = 'center'; ctx.fillStyle = '#eef0ff'; ctx.font = '12px system-ui';
      ctx.fillText(kit.inv.map((x) => `${x.icon}${x.n}`).join('  ') || 'Carrying nothing yet', px + pw / 2, py + ph - 38, pw - 20);
      ctx.fillStyle = '#9aa0c3';
      ctx.fillText('TAB: category   ★ PIN: quick bar   EXIT: close', px + pw / 2, py + ph - 16, pw - 20);
    }

    return {
      update, draw, onButton,
      onView,
      onLeave(p) { states.delete(p.id); base.onLeave(p); },
      get ended() { return false; }, endText: '', next() {},
      destroy() { clearChunks(); base.destroy(); gl?.getExtension('WEBGL_lose_context')?.loseContext(); },
      _base: base, _stats: () => ({ scale, avg, verts: n / 9 + staticVerts }),
    };
  },
});
