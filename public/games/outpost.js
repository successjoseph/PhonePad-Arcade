// Outpost: a saved survival world. Gather, make tools, build a camp, and keep it lit when creatures come out at night.
// The world and each player's things are saved on the laptop (data/save-outpost.json), keyed by account name.
GAMES.push({
  id: 'outpost',
  name: 'Outpost',
  icon: '🏕️',
  controls: 'survive',
  minPlayers: 1,
  newWorld: true,
  desc: 'Survive together on a wild island. Gather, make tools and build a camp before dark. Everything is saved.',

  create(hub) {
    const W = 128, H = 88, DAY = 420, R = 0.32, SPEED = 4.2, MAXHP = 10, MAXFOOD = 10, SAVE_EVERY = 30;
    const BASE_BATCH = 4;
    const LEASH_W = 30, LEASH_H = 17; // players can't spread further apart than one screen
    const WATER = 0, SAND = 1, GRASS = 2, FOREST = 3, ROCKY = 4;
    const TREE = 1, ROCK = 2, ORE = 3, BUSH = 4;
    const NODES = {
      [TREE]: { hits: 6, regrow: 300, solid: true },
      [ROCK]: { hits: 6, regrow: 600, solid: true },
      [ORE]: { hits: 4, regrow: 900, solid: true },
      [BUSH]: { hits: 3, regrow: 180, solid: false },
    };
    const ITEMS = {
      hand: { icon: '✋', name: 'Hands', dmg: 1, reach: 1.1, cool: 0.45, use: 'hit and gather' },
      axe: { icon: '🪓', name: 'Axe', dmg: 2, reach: 1.2, cool: 0.4, tool: 'axe', use: 'chops 3× faster' },
      pick: { icon: '⛏️', name: 'Pickaxe', dmg: 2, reach: 1.2, cool: 0.4, tool: 'pick', use: 'mines rock and iron' },
      spear: { icon: '🔱', name: 'Spear', dmg: 3, reach: 1.7, cool: 0.5, use: 'fight from further away' },
      sword: { icon: '🗡️', name: 'Iron sword', dmg: 5, reach: 1.4, cool: 0.35, use: 'fight' },
      torch: { icon: '🕯️', name: 'Torch', dmg: 1, reach: 1.1, cool: 0.45, light: 4.5, use: 'lights the dark' },
      base: { icon: '🟫', name: 'Wood base', build: true, use: 'place on the ground: everything else is built on a base' },
      stonebase: { icon: '⬜', name: 'Stone base', build: true, use: 'place on the ground: everything else is built on a base' },
      chest: { icon: '📦', name: 'Chest', build: true, use: 'on a base: stores things. Bots take a little (5%) for building' },
      wall: { icon: '🚧', name: 'Wood wall', build: true, use: 'place on the edge of a base' },
      door: { icon: '🚪', name: 'Door', build: true, use: 'on a base edge: players pass, creatures don\'t' },
      stonewall: { icon: '🧱', name: 'Stone wall', build: true, use: 'place on the edge of a base' },
      fire: { icon: '🔥', name: 'Campfire', build: true, use: 'place: light that burns creatures' },
      bed: { icon: '🛏️', name: 'Bed', build: true, use: 'place: you wake up here' },
      berry: { icon: '🫐', name: 'Berries', food: 1, use: 'eat' },
      meat: { icon: '🥩', name: 'Raw meat', food: 1, use: 'eat, or cook at a fire' },
      cooked: { icon: '🍖', name: 'Cooked meat', food: 4, heal: 1, use: 'eat' },
      bandage: { icon: '🩹', name: 'Bandage', heal: 3, use: 'heal' },
      wood: { icon: '🪵', name: 'Wood' },
      stone: { icon: '🪨', name: 'Stone' },
      fiber: { icon: '🌿', name: 'Fiber' },
      metal: { icon: '🔩', name: 'Iron' },
    };
    const TOOLS = ['axe', 'pick', 'spear', 'sword', 'torch'];
    const BUILD = {
      base: { hp: 24, solid: false, slot: 'base', cost: { wood: 6 } },
      stonebase: { hp: 48, solid: false, slot: 'base', cost: { stone: 6 } },
      wall: { hp: 12, solid: true, slot: 'edge', cost: { wood: 2 } },
      door: { hp: 12, solid: 'creatures', slot: 'edge', cost: { wood: 3 } },
      stonewall: { hp: 30, solid: true, slot: 'edge', cost: { stone: 2 } },
      chest: { hp: 20, solid: true, slot: 'top', cost: { wood: 8, stone: 2 } },
      fire: { hp: 10, solid: true, slot: 'top', light: 5.5, cost: { wood: 5, stone: 3 } },
      bed: { hp: 8, solid: false, slot: 'top', cost: { wood: 6, fiber: 5 } },
    };
    const RECIPES = [
      { k: 'axe', cost: { wood: 3, stone: 2 } },
      { k: 'pick', cost: { wood: 3, stone: 3 } },
      { k: 'spear', cost: { wood: 3, stone: 1, fiber: 2 } },
      { k: 'torch', cost: { wood: 2, fiber: 2 } },
      { k: 'fire', cost: BUILD.fire.cost },
      { k: 'base', cost: { wood: BUILD.base.cost.wood * BASE_BATCH } },
      { k: 'stonebase', cost: { stone: BUILD.stonebase.cost.stone * BASE_BATCH } },
      { k: 'chest', cost: BUILD.chest.cost },
      { k: 'wall', cost: BUILD.wall.cost },
      { k: 'door', cost: BUILD.door.cost },
      { k: 'bed', cost: BUILD.bed.cost },
      { k: 'stonewall', cost: BUILD.stonewall.cost },
      { k: 'bandage', cost: { fiber: 3 } },
      { k: 'cooked', cost: { meat: 1 }, near: 'fire' },
      { k: 'sword', cost: { metal: 4, wood: 2 } },
    ];
    const MOBS = {
      deer: { r: 0.35, hp: 3, speed: 3.6, color: '#c89f6a', drop: { meat: 2 } },
      wolf: { r: 0.38, hp: 5, speed: 3.9, color: '#8d8f9e', dmg: 1, aggro: 7, drop: { meat: 1 } },
      crawler: { r: 0.4, hp: 4, speed: 3.3, color: '#4b1d6b', dmg: 1, aggro: 40, drop: {} },
    };
    // Bot helpers: hit strength, how often they rethink, and how slowly they swing.
    const BOT_DMG = Kit.skill(hub, [1, 2, 3, 4]);
    const BOT_THINK = Kit.skill(hub, [0.5, 0.35, 0.25, 0.15]);
    const BOT_SLOW = Kit.skill(hub, [0.5, 0.25, 0.1, 0]);
    const BOT_YIELD = Kit.skill(hub, [1, 1, 2, 2]);

    // ---- World state ----
    let ready = false, seed = 0, time = 20, spawn = { x: W / 2, y: H / 2 };
    let terrain, baseT, baseA, nodeT, nodeA, terrainPic = null;
    const changed = new Set(); // node tiles that differ from the generated world
    let regrow = [];           // [tile, time]
    // tile -> a base { k, hp, n, edges: {0..3: {k,hp,n}}, top: {k,hp} }, or an old whole-tile block { k, hp, n }
    let buildRev = 0;          // goes up whenever a building changes (the renderer caches by it)
    const builds = new Map();
    for (const m of ['set', 'delete', 'clear']) { const fn = builds[m].bind(builds); builds[m] = (...a) => { buildRev++; return fn(...a); }; }
    let bags = [];             // dropped belongings: { x, y, inv, owner }
    let chars = {};            // saved characters by account key
    let bagsRescued = false, rescueNote = 0;
    let stock = {};            // materials the bots keep, shared between them
    const hostTurn = {};
    let custom = null;         // a building drawn on a phone, replacing the starter house
    const STACKS = { wall: true, stonewall: true };
    const TALL = 10; // wall height limit
    const heroes = new Map();  // account key (bots: bot id) -> hero
    let mobs = [], floaters = [], shake = new Map();
    let field = new Uint16Array(W * H), fieldIn = 0, fireCost = new Uint8Array(W * H), fireDirty = true;
    let saveIn = SAVE_EVERY, savedAt = -1, saving = false, spawnIn = 1, regrowIn = 5, kitIn = 0, lastPhase = '', banner = null;
    const cam = { x: W / 2, y: H / 2, s: 30, set: false };
    const idx = (x, y) => y * W + x;
    const inMap = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

    // ---- Generating an island from a seed (the same seed always gives the same island) ----
    function rng(s) {
      return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    function noise(r, cell) {
      const gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2, g = Array.from({ length: gw * gh }, r);
      return (x, y) => {
        const fx = x / cell, fy = y / cell, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
        return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
      };
    }
    function generate() {
      const r = rng(seed), big = noise(r, 18), mid = noise(r, 7), kind = noise(r, 12), fine = noise(r, 4);
      terrain = new Uint8Array(W * H); baseT = new Uint8Array(W * H); baseA = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const dx = (x - W / 2) / (W / 2), dy = (y - H / 2) / (H / 2), edge = dx * dx + dy * dy;
        const h = big(x, y) * 0.55 + mid(x, y) * 0.3 + fine(x, y) * 0.15 - edge * 0.75 + 0.2;
        const k = kind(x, y);
        const t = h < 0.2 ? WATER : h < 0.25 ? SAND : k > 0.62 ? ROCKY : k < 0.42 ? FOREST : GRASS;
        terrain[idx(x, y)] = x < 2 || y < 2 || x >= W - 2 || y >= H - 2 ? WATER : t;
      }
      // Spawn: the grass or forest tile closest to the middle.
      let best = null, bd = Infinity;
      for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
        const t = terrain[idx(x, y)];
        if (t !== GRASS && t !== FOREST) continue;
        const d = Math.hypot(x - W / 2, y - H / 2); if (d < bd) { bd = d; best = { x, y }; }
      }
      best = best || { x: W / 2, y: H / 2 };
      for (let y = best.y - 2; y <= best.y + 2; y++) for (let x = best.x - 2; x <= best.x + 2; x++) if (inMap(x, y)) terrain[idx(x, y)] = GRASS;
      spawn = { x: best.x + 0.5, y: best.y + 0.5 };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = idx(x, y), t = terrain[i], v = r();
        if (Math.abs(x + 0.5 - spawn.x) < 3.5 && Math.abs(y + 0.5 - spawn.y) < 3.5) continue;
        let n = 0;
        if (t === FOREST) n = v < 0.12 ? TREE : v < 0.14 ? BUSH : 0;
        else if (t === GRASS) n = v < 0.018 ? TREE : v < 0.04 ? BUSH : v < 0.048 ? ROCK : 0;
        else if (t === ROCKY) n = v < 0.07 ? ROCK : v < 0.095 ? ORE : v < 0.105 ? TREE : 0;
        else if (t === SAND) n = v < 0.007 ? ROCK : 0;
        baseT[i] = n; baseA[i] = n ? NODES[n].hits : 0;
      }
      nodeT = baseT.slice(); nodeA = baseA.slice();
      terrainPic = null;
    }

    // ---- Loading and saving ----
    function fresh() {
      seed = (Math.random() * 2 ** 31) | 0; time = 20;
      changed.clear(); regrow = []; builds.clear(); bags = []; chars = {}; stock = {}; custom = null; replan();
      generate();
    }
    function restore(d) {
      seed = d.seed | 0; time = +d.time || 20;
      generate();
      changed.clear();
      for (const [i, t, a] of d.changed || []) if (i >= 0 && i < W * H) { nodeT[i] = t; nodeA[i] = a; changed.add(i); }
      regrow = (d.regrow || []).filter((r) => Array.isArray(r));
      builds.clear();
      for (const [i, k, hp, n = 1, edges, top] of d.builds || []) if (BUILD[k]) {
        const b = { k, n, hp: Math.min(hp, BUILD[k].hp * n) };
        if (BUILD[k].slot === 'base') b.edges = edges || {};
        if (top) b.top = top;
        builds.set(i, b);
      }
      custom = Array.isArray(d.plan) ? d.plan : null; replan();
      bags = (d.bags || []).filter((b) => b && b.inv);
      bagsRescued = !!d.bagsRescued;
      if (!bagsRescued) { // once: old bags that ended up inside trees or walls are put back on open ground
        for (const b of bags) { const at = freeNear(b.x, b.y); b.x = +at.x.toFixed(2); b.y = +at.y.toFixed(2); }
        bagsRescued = true; rescueNote = bags.length;
      }
      chars = d.chars || {};
      stock = { ...d.stock };
    }
    function pack(e) {
      return { name: e.p.label, x: +e.x.toFixed(2), y: +e.y.toFixed(2), hp: +e.hp.toFixed(2), food: +e.food.toFixed(2), inv: e.inv, sel: e.sel, pins: e.pins, bed: e.bed, dead: e.dead > 0 };
    }
    function snapshot() {
      for (const e of heroes.values()) if (!e.p.bot) chars[e.key] = pack(e);
      return JSON.stringify({
        v: 1, game: 'outpost', seed, time: Math.round(time * 10) / 10,
        changed: [...changed].map((i) => [i, nodeT[i], nodeA[i]]), regrow,
        builds: [...builds].map(([i, b]) => [i, b.k, Math.round(b.hp * 10) / 10, b.n || 1, b.edges && Object.keys(b.edges).length ? b.edges : 0, b.top || 0]), bags, bagsRescued, chars, stock, plan: custom,
      });
    }
    function save(force) {
      if (!ready || (saving && !force) || typeof fetch !== 'function') return;
      saving = true;
      fetch('/save/outpost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: snapshot() })
        .then((r) => { if (r.ok) savedAt = time; }).catch(() => {}).finally(() => { saving = false; });
    }
    const onUnload = () => { if (ready && navigator.sendBeacon) navigator.sendBeacon('/save/outpost', new Blob([snapshot()], { type: 'application/json' })); };
    if (typeof addEventListener === 'function') addEventListener('beforeunload', onUnload);

    function start(data) {
      if (data && data.v === 1 && !hub.newWorld) restore(data); else fresh();
      ready = true;
      if (hub.newWorld || !data || data.v !== 1) save();
      hub.tellAll(`Day ${dayNum()}: gather wood and stone, and build a fire before dark`);
    }

    // ---- Tiles ----
    function blockedFor(i, creature) {
      if (terrain[i] === WATER) return true;
      if (nodeT[i] && NODES[nodeT[i]].solid) return true;
      const b = builds.get(i);
      if (b) { const s = BUILD[b.k].solid; if (b.top && BUILD[b.top.k].solid === true) return true; return s === true || (s === 'creatures' && creature); }
      return false;
    }
    // Walls sit on the edges of bases (sides: 0 north, 1 east, 2 south, 3 west).
    const SIDE_DX = [0, 1, 0, -1], SIDE_DY = [-1, 0, 1, 0];
    const edgeSolid = (c, creature) => !!c && (BUILD[c.k].solid === true || (BUILD[c.k].solid === 'creatures' && creature));
    function edgeHit(x, y, r, creature) {
      for (let ty = Math.floor(y - r - 0.1); ty <= Math.floor(y + r + 0.1); ty++)
        for (let tx = Math.floor(x - r - 0.1); tx <= Math.floor(x + r + 0.1); tx++) {
          if (!inMap(tx, ty)) continue;
          const eg = builds.get(idx(tx, ty))?.edges;
          if (!eg) continue;
          for (const sd in eg) {
            if (!edgeSolid(eg[sd], creature)) continue;
            const horiz = sd === '0' || sd === '2', at = (sd === '1' || sd === '2' ? 1 : 0) + (horiz ? ty : tx);
            const [x0, x1, y0, y1] = horiz ? [tx, tx + 1, at - 0.07, at + 0.07] : [at - 0.07, at + 0.07, ty, ty + 1];
            if (x + r > x0 && x - r < x1 && y + r > y0 && y - r < y1) return true;
          }
        }
      return false;
    }
    function wallBetween(a, b) { // a thin wall between two neighbouring tiles (doors are open to players)
      const dx = (b % W) - (a % W), dy = Math.floor(b / W) - Math.floor(a / W), sd = dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0;
      return edgeSolid(builds.get(a)?.edges?.[sd], false) || edgeSolid(builds.get(b)?.edges?.[(sd + 2) % 4], false);
    }
    const blockedAt = (x, y, creature) => !inMap(Math.floor(x), Math.floor(y)) || blockedFor(idx(Math.floor(x), Math.floor(y)), creature);
    function boxBlocked(x, y, r, creature) {
      for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++)
        for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) if (!inMap(tx, ty) || blockedFor(idx(tx, ty), creature)) return true;
      return edgeHit(x, y, r, creature);
    }
    // Move in small steps, one axis at a time, so bodies slide along walls.
    function move(e, vx, vy, r, creature) {
      const n = Math.max(1, Math.ceil(Math.hypot(vx, vy) / 0.1));
      let moved = 0;
      for (let k = 0; k < n; k++) {
        if (!boxBlocked(e.x + vx / n, e.y, r, creature)) { e.x += vx / n; moved += Math.abs(vx / n); }
        if (!boxBlocked(e.x, e.y + vy / n, r, creature)) { e.y += vy / n; moved += Math.abs(vy / n); }
      }
      return moved;
    }
    function freeNear(x, y) { // closest open tile centre to (x, y)
      const cx = Math.floor(x), cy = Math.floor(y);
      for (let rad = 0; rad < 30; rad++)
        for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
          const tx = cx + dx, ty = cy + dy;
          if (inMap(tx, ty) && !blockedFor(idx(tx, ty), false)) return { x: tx + 0.5, y: ty + 0.5 };
        }
      return { ...spawn };
    }
    const fires = () => [...builds].filter(([, b]) => b.k === 'fire' || b.top?.k === 'fire').map(([i]) => ({ x: (i % W) + 0.5, y: Math.floor(i / W) + 0.5 }));
    function nearFire(e, d) { return fires().some((f) => dist(f, e) < d); }

    // ---- Day and night ----
    const dayNum = () => Math.floor(time / DAY) + 1;
    const clock = () => time % DAY;
    const isNight = () => clock() >= 290 && clock() < 405;
    function darkness() {
      const c = clock();
      return c < 270 ? 0 : c < 300 ? ((c - 270) / 30) * 0.86 : c < 400 ? 0.86 : (1 - (c - 400) / 20) * 0.86;
    }

    // ---- Heroes (players and bot helpers) ----
    function heroFor(p) {
      const key = p.bot ? p.id : p.acct || p.id;
      let e = heroes.get(key);
      if (!e) {
        const c = !p.bot && chars[key];
        e = { key, x: spawn.x, y: spawn.y, hp: MAXHP, food: MAXFOOD - 2, inv: {}, sel: 'hand', bed: null, dead: 0,
          aim: 0, cool: 0, hurt: 0, swing: 0, think: 0, goal: null, job: null, jobAt: 0, skip: new Map(), kitSent: '', useHeld: false };
        if (c) {
          Object.assign(e, { x: c.x, y: c.y, hp: c.hp, food: c.food, inv: { ...c.inv }, sel: c.sel || 'hand', pins: c.pins || [], bed: c.bed ?? null });
          if (c.dead || e.hp <= 0) respawn(e);
          if (blockedAt(e.x, e.y, false)) Object.assign(e, freeNear(e.x, e.y));
        } else if (p.bot) {
          const lead = [...heroes.values()].find((h) => !h.p.bot) || spawn;
          Object.assign(e, freeNear(lead.x + Kit.rand(-1.5, 1.5), lead.y + Kit.rand(-1.5, 1.5)));
        } else Object.assign(e, freeNear(spawn.x + Kit.rand(-1.5, 1.5), spawn.y + Kit.rand(-1.5, 1.5)));
        heroes.set(key, e);
        if (!p.bot) hub.tell(p.id, c ? `Welcome back, ${p.label}` : `Welcome to the island, ${p.label}`);
      }
      e.p = p;
      return e;
    }
    const present = () => hub.roster().filter((p) => p.connected).map(heroFor);
    const alive = (list) => list.filter((e) => e.dead <= 0);
    const humansOf = (list) => list.filter((e) => !e.p.bot);

    function respawn(e) {
      const bed = e.bed != null && (builds.get(e.bed)?.k === 'bed' || builds.get(e.bed)?.top?.k === 'bed') ? { x: (e.bed % W) + 0.5, y: Math.floor(e.bed / W) + 0.5 } : null;
      if (e.bed != null && !bed) e.bed = null;
      Object.assign(e, freeNear((bed || spawn).x, (bed || spawn).y), { hp: MAXHP, food: Math.max(e.food, 6), dead: 0, hurt: 1.5 });
    }
    function hurt(e, n) {
      if (e.hurt > 0 || e.dead > 0) return;
      e.hp -= n; e.hurt = 0.7;
      float(e.x, e.y - 0.6, `-${n}`, '#ff6b6b');
      if (e.hp <= 0) die(e);
    }
    function die(e) {
      e.hp = 0; e.dead = e.p.bot ? 8 : 6;
      if (!e.p.bot) {
        const inv = Object.fromEntries(Object.entries(e.inv).filter(([, n]) => n > 0));
        if (Object.keys(inv).length) { const at = freeNear(e.x, e.y); bags.push({ x: +at.x.toFixed(2), y: +at.y.toFixed(2), inv, owner: e.p.label }); }
        e.inv = {}; e.sel = 'hand';
        hub.tell(e.p.id, 'You fainted. Your things are in a bag where you fell.');
      }
    }
    const give = (e, k, n) => { e.inv[k] = (e.inv[k] || 0) + n; };
    const has = (e, cost) => Object.entries(cost).every(([k, n]) => (e.inv[k] || 0) >= n);
    function holdables(e) {
      return Object.keys(ITEMS).filter((k) => k === 'hand' || ((e.inv[k] || 0) > 0 && (ITEMS[k].dmg || ITEMS[k].build || ITEMS[k].food || ITEMS[k].heal)));
    }
    // At nightfall the bots give you everything they are carrying.
    function handOver(list) {
      const bot = list.find((e) => e.p.bot), to = bot && botOwner(bot, list);
      if (!to) return;
      const got = Object.entries(stock).filter(([, n]) => n > 0);
      if (!got.length) return;
      for (const [k, n] of got) give(to, k, n);
      stock = {};
      const what = got.map(([k, n]) => `${n}${ITEMS[k].icon}`).join(' ');
      float(to.x, to.y - 1, `From your bots: ${what}`, '#d6ffe9');
      hub.tell(to.p.id, `Your bots handed you ${what}`);
    }
    function float(x, y, text, color = '#eef0ff') { floaters.push({ x, y, text, color, t: 1.4 }); if (floaters.length > 60) floaters.shift(); }
    function nearestHuman(from, list) {
      let best = null, bd = Infinity;
      for (const h of humansOf(alive(list))) { const d = dist(h, from); if (d < bd) { bd = d; best = h; } }
      return best;
    }

    const botOwner = (e, list) => humansOf(list).find((h) => h.p.id === hub.hostId) || nearestHuman(e, list);

    // Half of what bots collect goes to the host, half into the bots' own stock (which they build with).
    function share(e, got, list) {
      const to = botOwner(e, list);
      for (const [k, n] of got) for (let u = 0; u < n; u++) {
        hostTurn[k] = !hostTurn[k];
        if (hostTurn[k] && to) give(to, k, 1); else if ((stock[k] || 0) < botCap()) stock[k] = (stock[k] || 0) + 1;
      }
    }

    // ---- Using what you hold ----
    function aimTile(e, d) { return { x: Math.floor(e.x + Math.cos(e.aim) * d), y: Math.floor(e.y + Math.sin(e.aim) * d) }; }
    const foundationCells = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
    const sideFacing = (e) => { const c = Math.cos(e.aim), sn = Math.sin(e.aim); return Math.abs(c) > Math.abs(sn) ? (c > 0 ? 3 : 1) : (sn > 0 ? 0 : 2); }; // the edge facing you
    const isBaseAt = (i) => { const b = builds.get(i); return !!b && BUILD[b.k].slot === 'base'; };
    function whyNot(i, k, side) { // '' when this piece can be built here now
      const slot = BUILD[k].slot, on = builds.get(i);
      if (terrain[i] === WATER) return "You can't build on water";
      if (slot === 'base') return on ? 'Something is already there' : nodeT[i] ? 'Clear that first' : '';
      if (!isBaseAt(i)) return 'Build a base here first';
      if (slot === 'top') return on.top ? 'Something is already there' : '';
      const cur = on.edges?.[side], nx = (i % W) + SIDE_DX[side], ny = Math.floor(i / W) + SIDE_DY[side];
      const opp = inMap(nx, ny) ? builds.get(idx(nx, ny))?.edges?.[(side + 2) % 4] : null;
      if (cur) return cur.k === k && STACKS[k] && (cur.n || 1) < TALL ? '' : 'That edge is taken';
      return opp ? 'That edge is taken' : '';
    }
    function ghost(e) {
      const t = aimTile(e, 1.3), k = e.sel;
      if (!inMap(t.x, t.y) || !BUILD[k]) return null;
      const i = idx(t.x, t.y), slot = BUILD[k].slot, side = slot === 'edge' ? sideFacing(e) : 4;
      let why = '';
      const footprint = slot === 'base' ? foundationCells(t.x, t.y).map(([x, y]) => inMap(x, y) ? idx(x, y) : -1) : null;
      if (footprint) {
        for (const tile of footprint) {
          if (tile < 0) { why = "The four foundation tiles must fit on the island"; break; }
          why = whyNot(tile, k, side);
          if (why) break;
        }
      } else why = whyNot(i, k, side);
      if (!why && k === 'fire') for (const o of [...heroes.values(), ...mobs]) {
        const cx = Kit.clamp(o.x, t.x, t.x + 1), cy = Kit.clamp(o.y, t.y, t.y + 1);
        if (Math.hypot(o.x - cx, o.y - cy) < (o.r || R) - 0.02 && (o.dead === undefined || o.dead <= 0) && !o.fly) { why = 'Someone is in the way'; break; }
      }
      const cur = slot === 'edge' ? builds.get(i)?.edges?.[side] : null;
      return { ...t, i, k, slot, side, footprint, ok: !why, why, level: cur ? cur.n || 1 : 0 };
    }
    function addPiece(i, k, side, whole) { // whole: an old-style whole-tile block (from an older plan or save)
      replan();
      const slot = BUILD[k].slot, b = builds.get(i);
      if (whole) { if (b) { b.n = (b.n || 1) + 1; b.hp += BUILD[k].hp; } else builds.set(i, { k, hp: BUILD[k].hp, n: 1 }); }
      else if (slot !== 'base' && !b) return false; // no base there (it was demolished meanwhile)
      else if (slot === 'base') builds.set(i, { k, hp: BUILD[k].hp, n: 1, edges: {} });
      else if (slot === 'top') { b.top = { k, hp: BUILD[k].hp }; if (k === 'chest') b.top.inv = {}; }
      else { b.edges = b.edges || {}; const c = b.edges[side]; if (c) { c.n = (c.n || 1) + 1; c.hp += BUILD[k].hp; } else b.edges[side] = { k, hp: BUILD[k].hp, n: 1 }; }
      buildRev++; fireDirty = true; fieldIn = 0;
      for (const h of heroes.values()) if (!h.fly && boxBlocked(h.x, h.y, R, false)) Object.assign(h, freeNear(h.x, h.y)); // step out of the way
      return true;
    }
    function addFoundationSet(cells, k) {
      replan();
      for (const i of cells) builds.set(i, { k, hp: BUILD[k].hp, n: 1, edges: {} });
      buildRev++; fireDirty = true; fieldIn = 0;
      for (const h of heroes.values()) if (!h.fly && boxBlocked(h.x, h.y, R, false)) Object.assign(h, freeNear(h.x, h.y));
    }
    function use(e, list) {
      const k = e.inv[e.sel] > 0 || e.sel === 'hand' ? e.sel : 'hand', it = ITEMS[k];
      e.sel = k;
      if (it.build) {
        const g = ghost(e);
        e.cool = 0.3;
        if (g && !g.ok && g.why) hub.tell(e.p.id, g.why);
        if (!g || !g.ok) return;
        if (g.slot === 'base') addFoundationSet(g.footprint, k);
        else addPiece(g.i, k, g.side);
        e.inv[k]--; fireDirty = true; fieldIn = 0;
        if (k === 'bed') { e.bed = g.i; hub.tell(e.p.id, "Bed placed: you'll wake up here"); }
        if (!e.inv[k]) e.sel = 'hand';
        return;
      }
      if ((it.food || it.heal) && !it.dmg) {
        e.cool = 0.6;
        if (it.food && !it.heal && e.food >= MAXFOOD - 0.5) { float(e.x, e.y - 0.7, 'Full', '#9aa0c3'); return; }
        if (!it.food && e.hp >= MAXHP) { float(e.x, e.y - 0.7, 'Not hurt', '#9aa0c3'); return; }
        e.inv[k]--;
        e.food = Math.min(MAXFOOD, e.food + (it.food || 0)); e.hp = Math.min(MAXHP, e.hp + (it.heal || 0));
        float(e.x, e.y - 0.7, it.icon, '#fff');
        if (!e.inv[k]) e.sel = 'hand';
        return;
      }
      swing(e, it, list);
    }
    function swing(e, it, list) {
      e.cool = it.cool + (e.p.bot ? BOT_SLOW : 0); e.swing = 0.18;
      const dmg = e.p.bot ? BOT_DMG : it.dmg, reach = it.reach;
      let best = null, bd = Infinity;
      for (const m of mobs) {
        const d = dist(m, e) - m.r, a = Math.atan2(m.y - e.y, m.x - e.x);
        if (d < reach && (Math.abs(Kit.angDiff(e.aim, a)) < 0.9 || d < 0.35) && d < bd) { bd = d; best = m; }
      }
      if (best) return hitMob(best, dmg, e, list);
      for (const d of [0.55, 0.95, reach]) {
        const t = aimTile(e, d);
        if (!inMap(t.x, t.y)) return;
        const i = idx(t.x, t.y);
        if (nodeT[i]) return gather(e, i, it, list);
        if (builds.has(i)) return; // swings never damage your own buildings; take them down from the bag
      }
    }
    function gather(e, i, it, list) {
      const type = nodeT[i], x = (i % W) + 0.5, y = Math.floor(i / W) + 0.5;
      let got = [];
      if (type === TREE) got = [['wood', e.p.bot ? BOT_YIELD : it.tool === 'axe' ? 3 : 1]];
      else if (type === ROCK) got = [['stone', e.p.bot ? BOT_YIELD : it.tool === 'pick' ? 3 : 1]];
      else if (type === ORE) {
        if (it.tool !== 'pick') { if (!e.p.bot) float(x, y - 0.6, 'Needs a pickaxe', '#ffd166'); return; }
        got = [['metal', 1]];
      } else if (type === BUSH) got = [['berry', 1], ['fiber', 1]];
      shake.set(i, 0.15);
      if (e.p.bot) share(e, got, list); else for (const [k, n] of got) give(e, k, n);
      float(x, y - 0.6, got.map(([k, n]) => `+${n} ${ITEMS[k].icon}`).join(' '), '#d6ffe9');
      if (--nodeA[i] <= 0) { nodeT[i] = 0; nodeA[i] = 0; regrow.push([i, Math.round(time + NODES[type].regrow)]); fieldIn = 0; }
      changed.add(i);
    }
    // The building in front of you (within reach), if any.
    function facing(e) {
      for (const d of [0.55, 0.95, 1.4]) {
        const t = aimTile(e, d);
        if (inMap(t.x, t.y) && builds.has(idx(t.x, t.y))) return idx(t.x, t.y);
      }
      return null;
    }
    const toArr = (b) => [b.x, b.y, b.k, b.n, b.side];
    const unplanWhere = (fn) => { replan(); custom = housePlan().filter((b) => !fn(b)).map(toArr); };
    function refund(e, b) { for (const [k, n] of Object.entries(BUILD[b.k].cost)) { const half = Math.floor((n * (b.n || 1)) / 2); if (half) give(e, k, half); } }
    // side 0-3: that edge of a base. 4: its furniture, else the whole tile. Returns what was removed, or null.
    function removeAt(e, i, side) {
      const b = builds.get(i);
      if (!b) return null;
      const isBase = BUILD[b.k].slot === 'base';
      let name;
      if (isBase && side < 4) {
        const c = b.edges?.[side];
        if (!c) return null;
        refund(e, c); delete b.edges[side]; name = ITEMS[c.k].name; unplanWhere((p) => p.i === i && p.slot === 'edge' && p.side === side);
      } else if (isBase && b.top) {
        refund(e, b.top); for (const [k, n] of Object.entries(b.top.inv || {})) give(e, k, n); name = ITEMS[b.top.k].name; delete b.top; unplanWhere((p) => p.i === i && p.slot === 'top');
      } else {
        refund(e, b); for (const c of Object.values(b.edges || {})) refund(e, c);
        if (b.top) { refund(e, b.top); for (const [k, n] of Object.entries(b.top.inv || {})) give(e, k, n); }
        builds.delete(i); name = ITEMS[b.k].name; unplanWhere((p) => p.i === i);
      }
      buildRev++; fireDirty = true; fieldIn = 0;
      return name;
    }
    // Chests: the list is rebuilt only when buildings change.
    let chestRev = -1, chestList = [];
    const chests = () => { if (chestRev !== buildRev) { chestRev = buildRev; chestList = [...builds].filter(([, b]) => b.top?.k === 'chest').map(([i, b]) => [i, b.top]); } return chestList; };
    function chestFor(p) { // the chest next to you, if any
      const e = [...heroes.values()].find((h) => h.p === p);
      if (!e) return null;
      let best = null, bd = 2.3;
      for (const [i, c] of chests()) { const d = Math.hypot((i % W) + 0.5 - e.x, Math.floor(i / W) + 0.5 - e.y); if (d < bd) { bd = d; best = c; } }
      return best;
    }
    function chestMove(p, k, dir) { // 10 at a time
      const e = [...heroes.values()].find((h) => h.p === p), c = chestFor(p);
      if (!e || !c || !ITEMS[k]) return;
      const from = dir === 'put' ? e.inv : c.inv, to = dir === 'put' ? c.inv : e.inv, n = Math.min(10, from[k] || 0);
      if (!n) return;
      from[k] -= n; if (!from[k]) delete from[k];
      to[k] = (to[k] || 0) + n;
      if (dir === 'put' && e.sel === k && !e.inv[k]) e.sel = 'hand';
      e.kitSent = ''; kitIn = 0;
    }
    function dismantle(e) {
      const i = facing(e);
      if (i == null) return hub.tell(e.p.id, 'Face a building and stand next to it to take it down');
      const name = removeAt(e, i, sideFacing(e)) || removeAt(e, i, 4);
      float((i % W) + 0.5, Math.floor(i / W), `Took down ${name}: half back`, '#d6ffe9');
    }
    function demolishAll(p) {
      const e = [...heroes.values()].find((h) => h.p === p);
      if (!ready || !e) return;
      const count = builds.size;
      for (const i of [...builds.keys()]) removeAt(e, i, 4);
      custom = []; replan();
      for (const h of heroes.values()) h.job = null;
      hub.tellAll(`${p.label} demolished ${count} building${count === 1 ? '' : 's'} and got half back`);
      save();
    }
    // Squares drawn on the island map join the building plan.
    function addPlan(p, cells) {
      if (!ready) return;
      const placed = cells.filter(([x, y, k]) => inMap(x, y) && BUILD[k] && terrain[idx(x, y)] !== WATER)
        .map(([x, y, k, n]) => [x, y, k, STACKS[k] ? Kit.clamp(n | 0, 1, TALL) : 1]);
      if (!placed.length) return;
      const drawn = new Set(placed.map(([x, y]) => idx(x, y)));
      custom = [...housePlan().filter((b) => !drawn.has(b.i)).map(toArr), ...placed];
      replan();
      for (const h of heroes.values()) h.job = null;
      save();
    }
    // PLACE on the map only draws an outline; the bots gather the materials and build it.
    function placeAt(p, x, y, k, side) {
      if (!ready || !inMap(x, y) || !BUILD[k]) return;
      const slot = BUILD[k].slot, i = idx(x, y), on = builds.get(i), plan = housePlan(), say = (m) => hub.tell(p.id, m);
      if (terrain[i] === WATER) return say("You can't build on water");
      if (slot === 'edge' && !(side >= 0 && side < 4)) return say('Pick a side first');
      if (slot === 'base') {
        const cells = foundationCells(x, y);
        for (const [cx, cy] of cells) {
          if (!inMap(cx, cy)) return say('The four foundation tiles must fit on the island');
          const tile = idx(cx, cy), built = builds.get(tile), pending = plan.find((q) => q.i === tile && q.slot === 'base');
          if (terrain[tile] === WATER) return say("All four foundation tiles must be on dry land");
          if (built) return say(isBaseAt(tile) ? 'A foundation is already there' : 'Something is already there. DEMOLISH it first.');
          if (pending && pending.k !== k) return say('A different foundation is already planned there');
        }
        const toAdd = cells.filter(([cx, cy]) => !plan.some((q) => q.i === idx(cx, cy) && q.slot === 'base'));
        if (!toAdd.length) return say('These four foundation tiles are already planned');
        custom = [...plan.map(toArr), ...toAdd.map(([cx, cy]) => [cx, cy, k, 1])];
        replan();
        for (const h of heroes.values()) h.job = null;
        const needs = Object.entries(BUILD[k].cost).map(([item, n]) => `${n * BASE_BATCH}${ITEMS[item].icon}`).join(' ');
        say(`Four foundation tiles outlined. Bots will build each (${needs}).`);
        save();
        return;
      }
      const same = (q) => q.i === i && (slot === 'base' ? q.slot === 'base' : slot === 'top' ? q.slot === 'top' : q.slot === 'edge' && q.side === side);
      const planned = plan.find(same);
      if (!isBaseAt(i) && !plan.some((q) => q.i === i && q.slot === 'base')) return say('Place a base on that square first');
      if (slot === 'top' && (on?.top || planned)) return say('Something is already there');
      if (slot === 'edge') {
        const cur = on?.edges?.[side], nx = x + SIDE_DX[side], ny = y + SIDE_DY[side];
        const opp = inMap(nx, ny) ? builds.get(idx(nx, ny))?.edges?.[(side + 2) % 4] : null;
        if (opp || (cur && cur.k !== k) || (planned && planned.k !== k)) return say('That edge is taken');
        if (!STACKS[k] && (cur || planned)) return say('Already placed there');
      }
      const now = slot === 'edge' ? Math.max(on?.edges?.[side]?.n || 0, planned?.n || 0) : 0, target = STACKS[k] ? now + 1 : 1;
      if (target > TALL) return say(`Walls stop at ${TALL} high`);
      custom = [...plan.filter((q) => !same(q)).map(toArr), [x, y, k, target, slot === 'base' ? undefined : slot === 'top' ? 4 : side]];
      replan();
      for (const h of heroes.values()) h.job = null;
      const needs = Object.entries(BUILD[k].cost).map(([item, n]) => `${n}${ITEMS[item].icon}`).join(' ');
      say(`Outline${STACKS[k] ? ' ' + target + ' high' : ''} placed. Bots will build it (${needs}).`);
      save();
    }
    // Demolish what's under the cursor: an edge (side 0-3) or the middle (4): built (half back) or just an outline.
    function demolishAt(p, x, y, side = 4) {
      const e = [...heroes.values()].find((h) => h.p === p);
      if (!ready || !e || !inMap(x, y)) return;
      const i = idx(x, y), b = builds.get(i), plan = housePlan();
      const outline = side < 4 ? plan.find((q) => q.i === i && q.slot === 'edge' && q.side === side) : plan.find((q) => q.i === i && q.slot === 'top' && !b?.top);
      if (side === 4 && outline) { unplanWhere((q) => q.i === i && q.slot === 'top'); hub.tell(p.id, 'Outline removed'); for (const h of heroes.values()) h.job = null; return; }
      const name = b ? removeAt(e, i, side) : null;
      if (name) { for (const h of heroes.values()) h.job = null; return hub.tell(p.id, `Demolished ${name.toLowerCase()}: half back`); }
      const rest = outline || (side === 4 ? plan.find((q) => q.i === i) : null);
      if (!rest) return hub.tell(p.id, 'Nothing there');
      unplanWhere((q) => q.i === i && (side < 4 ? q.slot === 'edge' && q.side === side : true));
      for (const h of heroes.values()) h.job = null;
      hub.tell(p.id, 'Outline removed');
    }
    // Flying: ground, then high, then very high, then back down.
    function setFly(p) {
      const e = [...heroes.values()].find((h) => h.p === p);
      if (!e || e.dead > 0) return;
      e.fly = !e.fly ? 4 : e.fly === 4 ? 12 : 0;
      if (!e.fly && boxBlocked(e.x, e.y, R, false)) Object.assign(e, freeNear(e.x, e.y));
    }
    function hitMob(m, dmg, e, list) {
      m.hp -= dmg; m.flash = 0.12;
      const a = Math.atan2(m.y - e.y, m.x - e.x);
      move(m, Math.cos(a) * 0.35, Math.sin(a) * 0.35, m.r, true);
      if (m.kind === 'deer') m.scared = 3;
      if (m.hp > 0) return;
      mobs = mobs.filter((o) => o !== m);
      const drop = Object.entries(MOBS[m.kind].drop);
      if (drop.length) {
        if (e.p.bot) share(e, drop, list); else for (const [k, n] of drop) give(e, k, n);
        float(m.x, m.y - 0.5, drop.map(([k, n]) => `+${n} ${ITEMS[k].icon}`).join(' '), '#d6ffe9');
      }
      else float(m.x, m.y - 0.5, '✦', '#c77dff');
    }
    function craft(e, n) {
      const r = RECIPES[n];
      if (!r) return;
      if (TOOLS.includes(r.k) && e.inv[r.k] > 0) return hub.tell(e.p.id, `You already have a ${ITEMS[r.k].name.toLowerCase()}`);
      if (r.near === 'fire' && !nearFire(e, 2.6)) return hub.tell(e.p.id, 'Stand next to a campfire to cook');
      if (!has(e, r.cost)) return hub.tell(e.p.id, `Not enough for ${ITEMS[r.k].name.toLowerCase()}`);
      for (const [k, c] of Object.entries(r.cost)) e.inv[k] -= c;
      give(e, r.k, 1);
      if (TOOLS.includes(r.k) || ITEMS[r.k].build) e.sel = r.k;
      float(e.x, e.y - 0.8, `Made ${ITEMS[r.k].icon}`, '#fff');
      hub.tell(e.p.id, `Made: ${ITEMS[r.k].name}`);
    }
    function kitFor(e) {
      const hold = holdables(e).map((k) => ({ k, icon: ITEMS[k].icon, name: ITEMS[k].name, n: k === 'hand' ? 0 : e.inv[k], sel: e.sel === k, use: ITEMS[k].use }));
      const craftList = RECIPES.map((r) => ({
        k: r.k, icon: ITEMS[r.k].icon, name: ITEMS[r.k].name,
        cost: Object.entries(r.cost).map(([k, n]) => `${n}${ITEMS[k].icon}`).join(' '),
        ok: has(e, r.cost) && !(TOOLS.includes(r.k) && e.inv[r.k] > 0) && (!r.near || nearFire(e, 2.6)),
        note: TOOLS.includes(r.k) && e.inv[r.k] > 0 ? 'you have one' : r.near ? 'next to a fire' : '',
      }));
      const f = facing(e);
      craftList.push({ icon: '🔨', name: 'Take down', cost: f != null ? ITEMS[builds.get(f).k].name + ': get half back' : 'face a building first', ok: f != null, note: '' });
      const inv = Object.entries(e.inv).filter(([, n]) => n > 0).map(([k, n]) => ({ icon: ITEMS[k].icon, name: ITEMS[k].name, n }));
      return { t: 'kit', hp: Math.ceil(e.hp), food: Math.ceil(e.food), hold, craft: craftList, inv };
    }

    // ---- Creatures ----
    function computeFireCost() {
      fireCost.fill(0);
      for (const f of fires()) for (let y = Math.floor(f.y - 5); y <= f.y + 5; y++) for (let x = Math.floor(f.x - 5); x <= f.x + 5; x++)
        if (inMap(x, y) && Math.hypot(x + 0.5 - f.x, y + 0.5 - f.y) < 4.5) fireCost[idx(x, y)] = 6;
      fireDirty = false;
    }
    // Distance (in steps) from every tile to the nearest standing hero. Walls cost extra: creatures break through when there's no way round.
    function buildField(targets) {
      if (fireDirty) computeFireCost();
      field.fill(65535);
      const buckets = [[]];
      for (const e of targets) { const i = idx(Math.floor(e.x), Math.floor(e.y)); field[i] = 0; buckets[0].push(i); }
      for (let d = 0; d < buckets.length && d < 400; d++) {
        const b = buckets[d]; if (!b) continue;
        for (const i of b) {
          if (field[i] !== d) continue;
          const x = i % W, y = (i - x) / W;
          for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
            if (!inMap(nx, ny)) continue;
            const n = idx(nx, ny);
            if (terrain[n] === WATER || (nodeT[n] && NODES[nodeT[n]].solid)) continue;
            const nd = d + 1 + (builds.has(n) && BUILD[builds.get(n).k].solid ? 8 : 0) + fireCost[n];
            if (nd < field[n]) { field[n] = nd; (buckets[nd] = buckets[nd] || []).push(n); }
          }
        }
      }
    }
    function spawnMobs(list) {
      const hs = alive(humansOf(list));
      if (!hs.length) return;
      const near = (m) => hs.some((h) => dist(h, m) < 45);
      const count = (k) => mobs.filter((m) => m.kind === k && near(m)).length;
      const day = dayNum();
      let kind = null;
      if (isNight() && clock() < 395) { if (count('crawler') < Math.min(16, 2 + day + Math.floor(hs.length * 1.5))) kind = 'crawler'; }
      else if (count('deer') < 5 && Math.random() < 0.7) kind = 'deer';
      else if (day >= 2 && count('wolf') < Math.min(3, 1 + Math.floor(day / 3))) kind = 'wolf';
      if (!kind) return;
      const from = Kit.pick(hs), fs = fires();
      for (let tries = 0; tries < 30; tries++) {
        const a = Math.random() * Kit.TAU, d = Kit.rand(15, 22), x = from.x + Math.cos(a) * d, y = from.y + Math.sin(a) * d;
        if (!inMap(Math.floor(x), Math.floor(y))) continue;
        const t = terrain[idx(Math.floor(x), Math.floor(y))];
        if (blockedAt(x, y, true) || hs.some((h) => dist(h, { x, y }) < 13) || fs.some((f) => dist(f, { x, y }) < 8)) continue;
        if (kind === 'deer' && t !== GRASS) continue;
        if (kind === 'wolf' && t !== FOREST) continue;
        const k = MOBS[kind], hp = kind === 'crawler' ? Math.min(12, k.hp + Math.floor(day / 2)) : k.hp;
        mobs.push({ kind, x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5, r: k.r, hp, maxHp: hp, dir: Math.random() * Kit.TAU, wander: 0, cool: 0, flash: 0, scared: 0, stuck: 0, lurk: 0, nerve: Kit.rand(20, 45) - Math.min(15, day * 2) });
        return;
      }
    }
    function updateMob(m, dt, list, standing) {
      const k = MOBS[m.kind];
      m.flash = Math.max(0, m.flash - dt); m.cool -= dt;
      let target = null, td = Infinity;
      for (const e of standing) { const d = dist(e, m); if (d < td) { td = d; target = e; } }
      let vx = 0, vy = 0, speed = k.speed;
      if (m.kind === 'crawler') {
        if (!isNight()) { m.hp -= dt * 1.5; if (Math.random() < dt * 4) float(m.x, m.y - 0.4, '·', '#9aa0c3'); }
        if (fireCost[idx(Math.floor(m.x), Math.floor(m.y))]) m.hp -= dt * 2.5; // fire light burns them
      }
      const hunting = k.aggro && target && td < k.aggro && (m.kind !== 'wolf' || !isNight() || td < 4);
      if (hunting) {
        if (td < 1.6 && sightLine(m, target)) { vx = target.x - m.x; vy = target.y - m.y; }
        else {
          // Follow the distance field downhill; a wall in the way gets attacked.
          const x = Math.floor(m.x), y = Math.floor(m.y), here = field[idx(x, y)];
          let best = null, bd = here;
          for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
            if (!inMap(nx, ny)) continue;
            const v = field[idx(nx, ny)];
            if (v < bd) { bd = v; best = { x: nx, y: ny }; }
          }
          if (best) {
            const bi = idx(best.x, best.y), b = builds.get(bi);
            if (b && BUILD[b.k].solid) {
              const bx = best.x + 0.5, by = best.y + 0.5;
              if (Math.hypot(bx - m.x, by - m.y) < 1.05 + 0.1) {
                if (m.cool <= 0) { m.cool = 0.9; b.hp -= k.dmg || 1; shake.set(bi, 0.15); if (b.hp <= 0) { builds.delete(bi); fireDirty = true; fieldIn = 0; float(bx, by, 'Broken!', '#ff6b6b'); } }
              } else { vx = bx - m.x; vy = by - m.y; }
            } else { vx = best.x + 0.5 - m.x; vy = best.y + 0.5 - m.y; }
          } else if (target) { vx = target.x - m.x; vy = target.y - m.y; }
        }
        if (td < m.r + R + 0.3 && m.cool <= 0) { m.cool = 1; hurt(target, k.dmg + (m.kind === 'crawler' && dayNum() >= 5 ? 1 : 0)); }
      } else if (m.kind === 'deer' && target && (td < 4.5 || m.scared > 0)) {
        m.scared -= dt; speed = 4.6;
        let best = null, bs = -Infinity;
        for (let a = 0; a < Kit.TAU; a += Kit.TAU / 12) {
          const dx = Math.cos(a), dy = Math.sin(a);
          if (blockedAt(m.x + dx * 0.9, m.y + dy * 0.9, true)) continue;
          const s = dx * (m.x - target.x) + dy * (m.y - target.y) + Math.random() * 0.5;
          if (s > bs) { bs = s; best = { dx, dy }; }
        }
        if (best) { vx = best.dx; vy = best.dy; }
      } else {
        m.wander -= dt;
        if (m.wander <= 0) { m.wander = Kit.rand(1.5, 4); m.dir = Math.random() < 0.3 ? null : Math.random() * Kit.TAU; }
        if (m.dir !== null) { vx = Math.cos(m.dir); vy = Math.sin(m.dir); speed *= 0.35; }
      }
      // Creatures of the dark hang back at the edge of firelight; after a while they get bold and rush in.
      if (m.kind === 'crawler' && (vx || vy)) {
        const l0 = Math.hypot(vx, vy), ahead = idx(Math.floor(m.x + (vx / l0) * 0.6), Math.floor(m.y + (vy / l0) * 0.6));
        const lit = fireCost[idx(Math.floor(m.x), Math.floor(m.y))];
        if (!lit && fireCost[ahead]) {
          m.lurk = (m.lurk || 0) + dt;
          if (m.lurk < m.nerve) { m.dir = (m.dir || 0) + dt; vx = Math.cos(m.dir) * 0.3; vy = Math.sin(m.dir) * 0.3; if (blockedAt(m.x + vx, m.y + vy, true) || fireCost[idx(Math.floor(m.x + vx * 2), Math.floor(m.y + vy * 2))]) vx = vy = 0; }
        } else if (!lit) m.lurk = Math.max(0, (m.lurk || 0) - dt * 0.5);
      }
      const l = Math.hypot(vx, vy);
      if (l > 0.01) {
        const moved = move(m, (vx / l) * speed * dt, (vy / l) * speed * dt, m.r, true);
        if (moved < speed * dt * 0.2) { m.stuck += dt; if (m.stuck > 0.6 && !hunting) { m.dir = Math.random() * Kit.TAU; m.stuck = 0; } } else m.stuck = 0;
      }
    }
    function sightLine(a, b) {
      const n = Math.ceil(dist(a, b) / 0.25);
      for (let i = 1; i < n; i++) if (blockedAt(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, true)) return false;
      return true;
    }

    // ---- Bot helpers: stay with the players, fight what attacks them, and gather for them by day ----
    function pathStep(e, isGoal, limit = 1500) {
      const start = idx(Math.floor(e.x), Math.floor(e.y));
      if (isGoal(start)) return start;
      const from = new Map([[start, -1]]), q = [start];
      for (let h = 0; h < q.length && q.length < limit; h++) {
        const i = q[h], x = i % W, y = (i - x) / W;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (!inMap(nx, ny)) continue;
          const n = idx(nx, ny);
          if (from.has(n) || blockedFor(n, false)) continue;
          from.set(n, i);
          if (isGoal(n)) { let s = n; while (from.get(s) !== start && from.get(s) !== -1) s = from.get(s); return s; }
          q.push(n);
        }
      }
      return null;
    }
    const tileOf = (o) => idx(Math.floor(o.x), Math.floor(o.y));
    const neighbours4 = (i) => { const x = i % W, y = (i - x) / W; return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => inMap(a, b)).map(([a, b]) => idx(a, b)); };
    // Walks outward from the bot and returns the first reachable tile that matches, plus the next step towards it.
    function search(e, match, limit = 1400) {
      const start = tileOf(e), from = new Map([[start, -1]]), q = [start];
      for (let h = 0; h < q.length; h++) {
        const i = q[h], hit = match(i);
        if (hit !== null) {
          let step = i; while (from.get(step) !== start && from.get(step) !== -1) step = from.get(step);
          return { step, hit };
        }
        if (q.length >= limit) continue;
        for (const n of neighbours4(i)) if (!from.has(n) && !blockedFor(n, false) && !wallBetween(i, n)) { from.set(n, i); q.push(n); } // doors count as open
      }
      return null;
    }
    const centreOf = (i) => ({ x: (i % W) + 0.5, y: Math.floor(i / W) + 0.5 });
    const toolFor = (type) => (type === TREE ? 'axe' : type === BUSH ? 'hand' : 'pick');
    const GIVES = { [TREE]: ['wood'], [ROCK]: ['stone'], [ORE]: ['metal'], [BUSH]: ['berry', 'fiber'] };
    const others = (e) => [...heroes.values()].filter((o) => o !== e && o.p.bot);
    const botCap = () => Infinity; // the bots can store any amount
    const roomFor = (n) => GIVES[nodeT[n]].some((k) => (stock[k] || 0) < botCap());
    function botThink(e, list) {
      const lead = botOwner(e, list), inp = { x: 0, y: 0, x2: 0, y2: 0 };
      e.p.input = inp; e.goal = null;
      if (!lead) return;
      if (dist(e, lead) > (e.hunting ? 60 : 48)) { Object.assign(e, freeNear(lead.x + Kit.rand(-2, 2), lead.y + Kit.rand(-2, 2))); e.job = null; return; }
      const walkTo = (step) => { e.goal = centreOf(step); };
      const face = (o) => { e.aim = Math.atan2(o.y - e.y, o.x - e.x); inp.x2 = Math.cos(e.aim) * 0.4; inp.y2 = Math.sin(e.aim) * 0.4; };

      // 1. Fight anything dangerous.
      const threats = mobs.filter((m) => m.kind !== 'deer' && (dist(m, e) < 7 || dist(m, lead) < 6));
      if (threats.length) {
        const m = threats.reduce((x, y) => (dist(x, e) < dist(y, e) ? x : y));
        e.sel = 'sword'; e.job = null;
        if (dist(m, e) - m.r < 1.2) { face(m); if (e.cool <= 0) swing(e, ITEMS.sword, list); return; }
        const t = tileOf(m), found = search(e, (i) => (i === t || neighbours4(t).includes(i) ? i : null));
        if (found) walkTo(found.step);
        return;
      }
      // 2. Too far from you: come back, and keep coming until properly close (so they don't bounce at the edge).
      if (e.hunting) e.returning = false;
      else if (dist(e, lead) > 15) e.returning = true;
      else if (dist(e, lead) < 6) e.returning = false;
      if (e.returning) {
        const found = search(e, (i) => (dist(centreOf(i), lead) < 4 ? i : null), 9000);
        if (found) { walkTo(found.step); return; }
        e.returning = false;
      }
      // Give up on a job that is going nowhere.
      if (e.job != null && time - e.jobAt > (e.hunting ? 30 : 12)) { e.skip.set(e.job, time + 40); e.job = null; }
      const building = missing().filter((b) => Math.abs(b.x - lead.x) < 13 && Math.abs(b.y - lead.y) < 13)
        .sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y));
      // 3. You're at the house site: put up the next piece the bots can afford.
      const solidPiece = (b) => b.slot === 'tile' || b.k === 'fire';
      const piece = building.find((b) => !b.wait && affordable(b.k) && (!solidPiece(b) || clearOf(b.i)) && !others(e).some((o) => o.job === b.key) && !(e.skip.get(b.key) > time));
      if (piece) {
        e.hunting = false;
        if (e.job !== piece.key) { e.job = piece.key; e.jobAt = time; }
        const c = centreOf(piece.i), d = dist(e, c);
        e.sel = piece.k;
        if (d < 2.3 && d > 0.85) {
          face(c);
          if (e.cool <= 0 && (!solidPiece(piece) || clearOf(piece.i))) {
            if (piece.slot !== 'edge') { nodeT[piece.i] = 0; nodeA[piece.i] = 0; changed.add(piece.i); }
            for (const [k, n] of Object.entries(BUILD[piece.k].cost)) stock[k] -= n;
            if (!addPiece(piece.i, piece.k, piece.side, piece.slot === 'tile')) { e.skip.set(piece.key, time + 20); e.job = null; return; }
            e.cool = 1.2; e.swing = 0.18; e.job = null;
            float(c.x, c.y - 0.5, `${e.p.label} built ${ITEMS[piece.k].icon}`, '#d6ffe9');
            if (!missing().length) hub.tellAll('The building is finished!');
          }
          return;
        }
        const found = search(e, (i) => { const dd = dist(centreOf(i), c); return dd < 2.1 && dd > 0.9 ? i : null; }, 2500);
        if (found) walkTo(found.step); else e.skip.set(piece.key, time + 20);
        return;
      }
      // 4. Mine whatever is around: first what the house still needs.
      const short = {};
      for (const b of building) for (const [k, n] of Object.entries(BUILD[b.k].cost)) short[k] = (short[k] || 0) + n * (b.n - b.level);
      for (const k of Object.keys(short)) if ((stock[k] || 0) >= short[k]) delete short[k];
      e.hunting = Object.keys(short).length > 0; // something is missing: go and find it, however far
      if (e.hunting) { // first, a chest: bots may take up to 5% of what is in it (at least 1) per visit
        e.chestSkip = e.chestSkip || new Map();
        const cand = new Map(chests().filter(([i, c]) => !(e.chestSkip.get(i) > time) && Object.keys(short).some((k) => (c.inv[k] || 0) > 0) && dist(centreOf(i), lead) < 45));
        const near = cand.size ? search(e, (i) => neighbours4(i).find((n) => cand.has(n)) ?? null, 2500) : null;
        if (near) {
          if (!neighbours4(near.hit).includes(tileOf(e))) { walkTo(near.step); return; }
          const c = cand.get(near.hit); let took = '';
          for (const k of Object.keys(short)) {
            const have = c.inv[k] || 0, n = Math.min(short[k] - (stock[k] || 0), Math.max(1, Math.floor(have * 0.05)), have);
            if (n > 0) { c.inv[k] -= n; if (!c.inv[k]) delete c.inv[k]; stock[k] = (stock[k] || 0) + n; took += `${n}${ITEMS[k].icon} `; }
          }
          e.chestSkip.set(near.hit, time + 30); e.swing = 0.18;
          if (took) float(centreOf(near.hit).x, centreOf(near.hit).y - 0.5, `${e.p.label} took ${took}`, '#d6ffe9');
          return;
        }
      }
      const taken = new Set(others(e).map((o) => o.job));
      const ok = (n, wanted) => nodeT[n] && roomFor(n) && !taken.has(n) && !(e.skip.get(n) > time) && dist(centreOf(n), lead) < (wanted ? 45 : 13) && (!wanted || GIVES[nodeT[n]].some((k) => short[k]));
      let job = e.job != null && nodeT[e.job] && roomFor(e.job) && dist(centreOf(e.job), lead) < (e.hunting ? 46 : 15) ? e.job : null;
      if (job != null && neighbours4(job).includes(tileOf(e))) {
        const type = nodeT[job];
        e.sel = toolFor(type); face(centreOf(job));
        if (e.cool <= 0) { e.cool = 0.55 + BOT_SLOW; e.swing = 0.18; e.jobAt = time; gather(e, job, ITEMS[e.sel], list); if (!nodeT[job]) e.job = null; }
        return;
      }
      let found = job != null ? search(e, (i) => (neighbours4(job).includes(i) ? job : null), e.hunting ? 7000 : 1400) : null;
      for (const wanted of Object.keys(short).length ? [true, false] : [false]) {
        if (!found) found = search(e, (i) => neighbours4(i).find((n) => ok(n, wanted)) ?? null, wanted ? 7000 : 1400);
      }
      if (found) {
        if (e.job !== found.hit) { e.job = found.hit; e.jobAt = time; }
        e.sel = toolFor(nodeT[found.hit]);
        if (found.step !== tileOf(e) || !neighbours4(found.hit).includes(tileOf(e))) walkTo(found.step);
        else walkTo(tileOf(e));
        return;
      }
      // 5. Nothing left nearby: stay with you.
      e.job = null; e.hunting = false;
      if (dist(e, lead) > 3) { const f = search(e, (i) => (dist(centreOf(i), lead) < 2.5 ? i : null)); if (f) walkTo(f.step); }
    }

    // ---- The house: an outline at the middle of the island that you and the bots can build ----
    const PLAN = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
      if ((Math.abs(dx) === 2 || Math.abs(dy) === 2) && !(dx === 0 && dy === 2)) PLAN.push([dx, dy, 'wall']);
    PLAN.push([-1, -1, 'bed'], [1, -1, 'fire'], [0, 2, 'door']);
    const housePlan = () => (custom || PLAN.map(([dx, dy, k]) => [Math.floor(spawn.x) + dx, Math.floor(spawn.y) + dy, k, 1]))
      .map(([x, y, k, n, side]) => {
        side = side == null ? undefined : side;
        const slot = BUILD[k].slot === 'base' ? 'base' : side === undefined ? 'tile' : BUILD[k].slot; // 'tile' = an old whole-tile block
        const i = idx(x, y);
        return { x, y, k, n, i, side, slot, key: 1e6 + i * 8 + (slot === 'edge' ? 1 + side : slot === 'top' ? 5 : slot === 'base' ? 0 : 6) };
      });
    // Pieces not finished yet; `level` is how many blocks are already there.
    let missList = null, missAt = 0;
    const replan = () => { missList = null; };
    const missing = () => {
      if (!missList || Math.abs(time - missAt) > 0.25) { missAt = time; missList = unfinished(); }
      return missList;
    };
    const unfinished = () => housePlan().map((b) => {
      const on = builds.get(b.i), base = isBaseAt(b.i);
      let level = 0, wait = false;
      if (b.slot === 'tile') level = on ? (on.k === b.k && STACKS[b.k] ? on.n || 1 : b.n) : 0;
      else if (b.slot === 'base') { level = base ? b.n : 0; wait = !!on && !base; }
      else {
        wait = !base;
        const c = base ? (b.slot === 'edge' ? on.edges?.[b.side] : on.top) : null;
        level = c ? (b.slot === 'edge' && c.k === b.k && STACKS[b.k] ? c.n || 1 : b.n) : 0;
      }
      return { ...b, level, wait };
    }).filter((b) => b.level < b.n);
    function planCentre() {
      const p = housePlan();
      return p.length ? { x: p.reduce((s, b) => s + b.x + 0.5, 0) / p.length, y: p.reduce((s, b) => s + b.y + 0.5, 0) / p.length } : spawn;
    }
    // A drawing from a phone: cells [column, row, kind, height] on a 9 x 9 board. The top of the board points the way you face.
    function onPlan(p, cells) {
      const e = [...heroes.values()].find((h) => h.p === p);
      if (!ready || !e || !Array.isArray(cells) || !cells.length) return;
      const cs = cells.filter((c) => Array.isArray(c) && BUILD[c[2]]).slice(0, 10000);
      if (!cs.length) return;
      const xs = cs.map((c) => c[0]), ys = cs.map((c) => c[1]);
      const midX = Math.round((Math.min(...xs) + Math.max(...xs)) / 2), midY = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
      let fx = Math.round(Math.cos(e.aim)), fy = Math.round(Math.sin(e.aim));
      if (fx && fy) fy = 0;
      const away = Math.max(...ys) - midY + 2;
      // A big drawing is shifted as needed to stay on the island.
      const half = Math.ceil(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2) + 2;
      const keep = (v, size) => Kit.clamp(v, Math.min(half, size >> 1), Math.max(size - half, size >> 1));
      const ox = keep(Math.floor(e.x) + fx * away, W), oy = keep(Math.floor(e.y) + fy * away, H);
      const placed = [];
      for (const [cx, cy, k, n] of cs) {
        const u = cx - midX, v = midY - cy, x = ox - fy * u + fx * v, y = oy + fx * u + fy * v;
        if (inMap(x, y) && terrain[idx(x, y)] !== WATER) placed.push([x, y, k, STACKS[k] ? Kit.clamp(n | 0, 1, TALL) : 1]);
      }
      if (!placed.length) return hub.tell(p.id, 'No dry land there. Turn and try again.');
      custom = placed; replan();
      if (placed.length < cs.length) hub.tell(p.id, `${cs.length - placed.length} squares were over water or off the island`);
      for (const h of heroes.values()) h.job = null;
      hub.tellAll(`${p.label} placed a new building plan`);
      float(e.x, e.y - 1, 'Plan placed', '#d6ffe9');
      save();
    }
    const affordable = (k) => Object.entries(BUILD[k].cost).every(([item, n]) => (stock[item] || 0) >= n);
    function clearOf(i) { // no player or creature standing where the piece goes (bots step aside)
      const x = i % W, y = Math.floor(i / W);
      return ![...[...heroes.values()].filter((h) => !h.p.bot && !h.fly), ...mobs].some((o) => !(o.dead > 0) && Math.hypot(o.x - Kit.clamp(o.x, x, x + 1), o.y - Kit.clamp(o.y, y, y + 1)) < (o.r || R) - 0.02);
    }

    function botSteer(e) {
      if (!e.goal) return;
      const dx = e.goal.x - e.x, dy = e.goal.y - e.y, d = Math.hypot(dx, dy);
      if (d < 0.15) { e.p.input.x = 0; e.p.input.y = 0; return; }
      e.p.input.x = dx / Math.max(d, 0.5); e.p.input.y = dy / Math.max(d, 0.5);
    }

    // Bots keep a box between each other, and don't stand on top of players.
    function spaceBots(list, dt) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], bots = (a.p.bot ? 1 : 0) + (b.p.bot ? 1 : 0);
        if (!bots) continue;
        const min = bots === 2 ? 1.5 : 1.2, d = dist(a, b);
        if (d >= min) continue;
        const ang = d > 0.01 ? Math.atan2(b.y - a.y, b.x - a.x) : i * 2 + j;
        const push = Math.min((min - d) / bots, 6 * dt), ux = Math.cos(ang) * push, uy = Math.sin(ang) * push;
        if (a.p.bot) move(a, -ux, -uy, R, false);
        if (b.p.bot) move(b, ux, uy, R, false);
      }
    }

    // ---- Each frame ----
    function update(dt) {
      if (!ready) return;
      time += dt;
      const list = present(), standing = alive(list);
      if (rescueNote && list.length) { hub.tellAll(`${rescueNote} lost bag${rescueNote > 1 ? 's were' : ' was'} put back on open ground. Look for the gold beam.`); rescueNote = 0; save(true); }
      // Day and night messages
      const c = clock(), phase = c < 255 ? 'day' : c < 300 ? 'dusk' : c < 405 ? 'night' : 'dawn';
      if (phase !== lastPhase) {
        if (lastPhase) {
          if (phase === 'dusk') { banner = { big: 'Night is coming', small: 'Get to a campfire, or build one. Creatures come out in the dark.', t: 5 }; hub.tellAll('Night is coming: get near a fire'); }
          if (phase === 'night') { hub.tellAll(`Night ${dayNum()}: stay near the light`); handOver(list); }
          if (phase === 'dawn') { banner = { big: `Morning of day ${dayNum() + 1}`, small: 'You made it through the night.', t: 4 }; hub.tellAll('Morning! The creatures burn in the sun'); }
        }
        lastPhase = phase;
      }
      if (banner && (banner.t -= dt) <= 0) banner = null;

      for (const e of list) {
        const p = e.p;
        e.hurt = Math.max(0, e.hurt - dt); e.swing = Math.max(0, e.swing - dt); e.cool -= dt;
        if (e.dead > 0) {
          e.dead -= dt;
          if (e.dead <= 0) { if (p.bot) { const l = nearestHuman(e, list); Object.assign(e, freeNear((l || spawn).x, (l || spawn).y), { hp: MAXHP, dead: 0, hurt: 1.5 }); } else respawn(e); }
          continue;
        }
        if (p.bot) { e.think -= dt; if (e.think <= 0) { e.think = BOT_THINK; try { botThink(e, list); } catch (err) { e.job = null; if (!window.__botErr) { window.__botErr = 1; console.error('bot error', err); } } } botSteer(e); }
        const inp = p.input || { x: 0, y: 0, x2: 0, y2: 0 };
        const aimMag = Math.hypot(inp.x2, inp.y2);
        if (aimMag > 0.25) e.aim = Math.atan2(inp.y2, inp.x2);
        else if (Math.hypot(inp.x, inp.y) > 0.2) e.aim = Math.atan2(inp.y, inp.x);
        e.aiming = aimMag > 0.25;
        // Move, but don't leave the screen the others are on.
        const ox = e.x, oy = e.y, m = Math.min(1, Math.hypot(inp.x, inp.y));
        e.alt = (e.alt || 0) + ((e.fly || 0) - (e.alt || 0)) * Math.min(1, dt * 4);
        if (m > 0.15) {
          const len = Math.hypot(inp.x, inp.y), vx = (inp.x / len) * m * SPEED * dt, vy = (inp.y / len) * m * SPEED * dt;
          if (e.fly) { e.x = Kit.clamp(e.x + vx * 1.7, 2, W - 2); e.y = Kit.clamp(e.y + vy * 1.7, 2, H - 2); }
          else move(e, vx, vy, R, false);
        }
        const others = humansOf(standing).filter((o) => o !== e);
        if (others.length && !hub.freeRoam) {
          const xs = others.map((o) => o.x), ys = others.map((o) => o.y);
          if ((Math.max(...xs) - e.x > LEASH_W && e.x < ox) || (e.x - Math.min(...xs) > LEASH_W && e.x > ox)) e.x = ox;
          if ((Math.max(...ys) - e.y > LEASH_H && e.y < oy) || (e.y - Math.min(...ys) > LEASH_H && e.y > oy)) e.y = oy;
        }
        if (aimMag > 0.6 && e.cool <= 0) use(e, list);
        // Pick up bags (your own, or anyone's).
        if (!p.bot) for (const b of bags) if (Math.hypot(b.x - e.x, b.y - e.y) < 1.4) {
          for (const [k, n] of Object.entries(b.inv)) give(e, k, n);
          b.taken = true; float(b.x, b.y - 0.5, 'Picked up the bag', '#d6ffe9');
        }
        // Hunger and health (bots don't get hungry).
        if (!p.bot) {
          e.food = Math.max(0, e.food - dt / 42);
          if (e.food <= 0) { e.hp -= dt / 8; if (e.hp <= 0) die(e); }
          else if (e.food >= 5 && e.hp < MAXHP) e.hp = Math.min(MAXHP, e.hp + dt / (nearFire(e, 4) ? 4 : 12));
        } else if (e.hp < MAXHP) e.hp = Math.min(MAXHP, e.hp + dt / 10);
      }
      spaceBots(alive(list).filter((e) => !e.fly), dt);
      if (bags.some((b) => b.taken)) bags = bags.filter((b) => !b.taken);

      // Creatures
      const hostile = mobs.some((m) => m.kind !== 'deer');
      if (hostile && (fieldIn -= dt) <= 0) { fieldIn = 0.6; buildField(standing.filter((e) => !e.fly)); }
      for (const m of mobs) updateMob(m, dt, list, standing.filter((e) => !e.fly)); // creatures can't reach flyers
      for (let i = 0; i < mobs.length; i++) for (let j = i + 1; j < mobs.length; j++) { // keep them from stacking
        const a = mobs[i], b = mobs[j], d = dist(a, b), min = a.r + b.r;
        if (d > 0.001 && d < min) { const push = (min - d) / 2, ux = (b.x - a.x) / d, uy = (b.y - a.y) / d; move(a, -ux * push, -uy * push, a.r, true); move(b, ux * push, uy * push, b.r, true); }
      }
      const hs = humansOf(list);
      mobs = mobs.filter((m) => m.hp > 0 && hs.some((h) => dist(h, m) < 48));
      if ((spawnIn -= dt) <= 0) { spawnIn = isNight() ? 1.5 : 4; spawnMobs(list); }

      // Regrowing trees, rocks and bushes.
      if ((regrowIn -= dt) <= 0) {
        regrowIn = 5;
        regrow = regrow.filter(([i, at]) => {
          if (time < at) return true;
          const busy = builds.has(i) || bags.some((b) => Math.floor(b.y) * W + Math.floor(b.x) === i) || [...heroes.values(), ...mobs].some((o) => tileOf(o) === i);
          if (busy) return true;
          nodeT[i] = baseT[i]; nodeA[i] = baseA[i]; changed.delete(i); fieldIn = 0;
          return false;
        });
      }
      for (const [i, t] of shake) { if (t - dt <= 0) shake.delete(i); else shake.set(i, t - dt); }
      for (const f of floaters) { f.t -= dt; f.y -= dt * 0.6; }
      floaters = floaters.filter((f) => f.t > 0);

      // Phones: health, food and the bag.
      if ((kitIn -= dt) <= 0) {
        kitIn = 0.25;
        for (const e of list) {
          if (e.p.bot) continue;
          const k = kitFor(e), s = JSON.stringify(k);
          if (s !== e.kitSent) { e.kitSent = s; hub.send(e.p.id, k); }
        }
      }
      if ((saveIn -= dt) <= 0) { saveIn = SAVE_EVERY; save(); }
    }

    function onButton(p, b) {
      const e = [...heroes.values()].find((h) => h.p === p);
      let m = /^s(\d+)$/.exec(b);
      if (m) { if (e) { const k = holdables(e)[+m[1]]; if (k) { e.sel = k; e.kitSent = ''; kitIn = 0; } } return true; }
      m = /^c(\d+)$/.exec(b);
      if (m) { if (e && e.dead <= 0) { if (+m[1] === RECIPES.length) dismantle(e); else craft(e, +m[1]); e.kitSent = ''; kitIn = 0; } return true; }
      return false;
    }
    function onLeave(p) {
      for (const [key, e] of heroes) if (e.p === p) { if (!p.bot) chars[key] = pack(e); heroes.delete(key); }
    }

    // ---- Drawing ----
    const COLORS = { [WATER]: [27, 58, 107], [SAND]: [201, 178, 122], [GRASS]: [79, 138, 67], [FOREST]: [58, 107, 53], [ROCKY]: [119, 119, 108] };
    const TP = 10; // pixels per tile in the pre-drawn map
    function paintTerrain() {
      const c = document.createElement('canvas'); c.width = W * TP; c.height = H * TP;
      const g = c.getContext('2d'), r = rng(seed ^ 0x5bd1);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const [cr, cg, cb] = COLORS[terrain[idx(x, y)]], v = 0.93 + r() * 0.12;
        g.fillStyle = `rgb(${cr * v | 0},${cg * v | 0},${cb * v | 0})`;
        g.fillRect(x * TP, y * TP, TP, TP);
      }
      terrainPic = c;
    }
    let darkPic = null;
    function draw(ctx, w, h) {
      Kit.clear(ctx, w, h);
      if (!ready) { Kit.banner(ctx, w, h, 'Loading the island…', '', ''); return; }
      if (!terrainPic) paintTerrain();
      const list = present(), standing = alive(list), hs = humansOf(list);
      const PANEL = 64, top = Kit.HUD, viewH = h - top - PANEL;
      // Camera: fit everyone, smoothly.
      const pts = hs.length ? hs : list;
      if (pts.length) {
        const xs = pts.map((e) => e.x), ys = pts.map((e) => e.y);
        const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
        const s = Kit.clamp(Math.min(w / (maxX - minX + 12), viewH / (maxY - minY + 8)), 14, 52);
        const tx = (minX + maxX) / 2, ty = (minY + maxY) / 2;
        if (!cam.set) Object.assign(cam, { x: tx, y: ty, s, set: true });
        cam.x += (tx - cam.x) * 0.08; cam.y += (ty - cam.y) * 0.08; cam.s += (s - cam.s) * 0.05;
      }
      const s = cam.s, ox = w / 2 - cam.x * s, oy = top + viewH / 2 - cam.y * s;
      const X = (x) => ox + x * s, Y = (y) => oy + y * s;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, top, w, viewH); ctx.clip();
      ctx.fillStyle = 'rgb(27,58,107)'; ctx.fillRect(0, top, w, viewH);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(terrainPic, X(0), Y(0), W * s, H * s);
      ctx.imageSmoothingEnabled = true;
      const x0 = Math.max(0, Math.floor(cam.x - w / 2 / s) - 1), x1 = Math.min(W - 1, Math.ceil(cam.x + w / 2 / s) + 1);
      const y0 = Math.max(0, Math.floor(cam.y - viewH / 2 / s) - 1), y1 = Math.min(H - 1, Math.ceil(cam.y + viewH / 2 / s) + 1);

      // The house outline: dashed squares where pieces are still missing.
      ctx.setLineDash([5, 4]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const b of missing()) {
        ctx.strokeRect(X(b.x) + 2, Y(b.y) + 2, s - 4, s - 4);
        if (b.n > 1) { ctx.fillStyle = '#fff'; ctx.font = `bold ${s * 0.35}px system-ui`; ctx.fillText(`${b.level}/${b.n}`, X(b.x + 0.5), Y(b.y + 0.5)); }
        if (b.k !== 'wall') { ctx.globalAlpha = 0.5; ctx.font = `${s * 0.5}px system-ui`; ctx.fillStyle = '#fff'; ctx.fillText(ITEMS[b.k].icon, X(b.x + 0.5), Y(b.y + 0.5)); ctx.globalAlpha = 1; }
      }
      ctx.setLineDash([]);

      // Bags, buildings, then trees and rocks (so tree tops sit over things behind them).
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const b of bags) { ctx.font = `${s * 0.6}px system-ui`; ctx.fillText('🎒', X(b.x), Y(b.y)); }
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = idx(x, y), b = builds.get(i);
        if (b) drawBuild(ctx, b, X(x), Y(y), s, i);
      }
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = idx(x, y), t = nodeT[i];
        if (!t) continue;
        const j = shake.has(i) ? Math.sin(shake.get(i) * 80) * s * 0.05 : 0, cx = X(x + 0.5) + j, cy = Y(y + 0.5);
        if (t === TREE) {
          ctx.fillStyle = '#5b3d22'; ctx.fillRect(cx - s * 0.07, cy, s * 0.14, s * 0.4);
          ctx.fillStyle = '#245a2b'; ctx.beginPath(); ctx.arc(cx, cy - s * 0.05, s * 0.46, 0, Kit.TAU); ctx.fill();
          ctx.fillStyle = '#2f7a38'; ctx.beginPath(); ctx.arc(cx - s * 0.1, cy - s * 0.15, s * 0.28, 0, Kit.TAU); ctx.fill();
        } else if (t === ROCK || t === ORE) {
          ctx.fillStyle = '#8a8d99'; ctx.beginPath(); ctx.roundRect(cx - s * 0.4, cy - s * 0.32, s * 0.8, s * 0.66, s * 0.22); ctx.fill();
          ctx.fillStyle = '#a5a9b6'; ctx.beginPath(); ctx.roundRect(cx - s * 0.3, cy - s * 0.28, s * 0.4, s * 0.25, s * 0.1); ctx.fill();
          if (t === ORE) { ctx.fillStyle = '#e8a33d'; for (const [a, b2] of [[-0.15, 0.1], [0.18, -0.05], [0.05, 0.18]]) { ctx.beginPath(); ctx.arc(cx + a * s, cy + b2 * s, s * 0.07, 0, Kit.TAU); ctx.fill(); } }
        } else if (t === BUSH) {
          ctx.fillStyle = '#3d8f45'; ctx.beginPath(); ctx.arc(cx, cy, s * 0.3, 0, Kit.TAU); ctx.fill();
          ctx.fillStyle = '#8a6cff';
          for (let k = 0; k < nodeA[i]; k++) { const a = k * 2.1; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * s * 0.15, cy + Math.sin(a) * s * 0.15, s * 0.06, 0, Kit.TAU); ctx.fill(); }
        }
      }

      // Where a building would go.
      for (const e of standing) {
        if (e.p.bot || !ITEMS[e.sel]?.build || !e.aiming) continue;
        const g = ghost(e); if (!g) continue;
        ctx.fillStyle = g.ok ? 'rgba(124,240,197,.3)' : 'rgba(255,93,115,.3)';
        ctx.strokeStyle = g.ok ? '#7cf0c5' : '#ff5d73'; ctx.lineWidth = 2;
        ctx.fillRect(X(g.x), Y(g.y), s, s); ctx.strokeRect(X(g.x), Y(g.y), s, s);
      }

      // Creatures
      for (const m of mobs) {
        const k = MOBS[m.kind], cx = X(m.x), cy = Y(m.y);
        ctx.fillStyle = m.flash > 0 ? '#fff' : k.color;
        if (m.kind === 'crawler') { ctx.shadowColor = '#c77dff'; ctx.shadowBlur = 14; }
        ctx.beginPath(); ctx.arc(cx, cy, m.r * s, 0, Kit.TAU); ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = m.kind === 'crawler' ? '#e0aaff' : m.kind === 'wolf' ? '#ffd166' : '#2b2118';
        for (const sd of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + sd * m.r * s * 0.4, cy - m.r * s * 0.2, Math.max(1.5, s * 0.05), 0, Kit.TAU); ctx.fill(); }
        if (m.hp < m.maxHp) { ctx.fillStyle = '#0008'; ctx.fillRect(cx - s * 0.4, cy - m.r * s - 8, s * 0.8, 4); ctx.fillStyle = '#ff6b6b'; ctx.fillRect(cx - s * 0.4, cy - m.r * s - 8, s * 0.8 * (m.hp / m.maxHp), 4); }
      }

      // Players and bots
      for (const e of list) {
        const cx = X(e.x), cy = Y(e.y);
        if (e.dead > 0) {
          ctx.globalAlpha = 0.5; ctx.font = `bold ${s * 0.4}px system-ui`; ctx.fillStyle = '#fff';
          ctx.fillText(`${e.p.label} wakes in ${Math.ceil(e.dead)}`, cx, cy); ctx.globalAlpha = 1; continue;
        }
        const it = ITEMS[e.sel] || ITEMS.hand;
        if (e.swing > 0) {
          ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 3; ctx.beginPath();
          ctx.arc(cx, cy, (it.reach || 1.1) * s, e.aim - 0.7, e.aim + 0.7); ctx.stroke();
        }
        Kit.token(ctx, cx, cy, R * s * 1.15, e.p, e.hurt > 0 && Math.floor(e.hurt * 12) % 2 ? 0.4 : 1);
        ctx.font = `${Math.max(12, s * 0.42)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(it.icon, cx + Math.cos(e.aim) * s * 0.62, cy + Math.sin(e.aim) * s * 0.62);
        ctx.font = `bold ${Math.max(11, s * 0.3)}px system-ui`; ctx.fillStyle = '#fff';
        ctx.fillText(e.p.label, cx, cy - s * 0.7);
      }
      for (const f of floaters) {
        ctx.globalAlpha = Math.min(1, f.t * 2); ctx.fillStyle = f.color; ctx.font = `bold ${Math.max(12, s * 0.36)}px system-ui`;
        ctx.fillText(f.text, X(f.x), Y(f.y));
      }
      ctx.globalAlpha = 1;

      // Night: darkness with holes of light around fires, torches and each player.
      const dark = darkness();
      if (dark > 0.01) {
        if (!darkPic) darkPic = document.createElement('canvas');
        if (darkPic.width !== Math.round(w) || darkPic.height !== Math.round(h)) { darkPic.width = Math.round(w); darkPic.height = Math.round(h); }
        const g = darkPic.getContext('2d');
        g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h);
        g.fillStyle = `rgba(4,6,20,${dark})`; g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'destination-out';
        const lights = fires().map((f) => [f.x, f.y, BUILD.fire.light * (0.95 + Math.random() * 0.05)]);
        for (const e of standing) lights.push([e.x, e.y, e.sel === 'torch' ? ITEMS.torch.light : 1.8]);
        for (const [lx, ly, lr] of lights) {
          const gr = g.createRadialGradient(X(lx), Y(ly), 0, X(lx), Y(ly), lr * s);
          gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.6, 'rgba(0,0,0,.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr; g.beginPath(); g.arc(X(lx), Y(ly), lr * s, 0, Kit.TAU); g.fill();
        }
        ctx.drawImage(darkPic, 0, 0, w, h);
      }
      ctx.restore();

      // Top bar
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#eef0ff';
      ctx.font = 'bold 24px system-ui'; ctx.fillText('🏕️ Outpost', 24, top / 2);
      const c = clock(), night = c >= 300 && c < 405;
      const left = night ? 405 - c : c < 300 ? 300 - c : DAY - c + 300;
      const mmss = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
      ctx.font = 'bold 18px system-ui';
      ctx.fillText(`Day ${dayNum()}   ${night ? '🌙 Morning in ' + mmss : c < 270 ? '☀️ Dark in ' + mmss : '🌆 Dark in ' + mmss}`, 230, top / 2);
      ctx.textAlign = 'right'; ctx.fillStyle = '#9aa0c3'; ctx.font = '14px system-ui';
      ctx.fillText(savedAt < 0 ? 'Not saved yet' : `Saved ${Math.max(0, Math.round(time - savedAt))} s ago`, w - 230, top / 2);

      // Bottom: each player's health, food and what they hold.
      let px = 16;
      for (const e of list) {
        const pw = 230, py = h - PANEL + 8;
        ctx.fillStyle = '#161a2e'; ctx.beginPath(); ctx.roundRect(px, py, pw, PANEL - 16, 12); ctx.fill();
        ctx.fillStyle = e.p.color; ctx.beginPath(); ctx.arc(px + 16, py + 24, 7, 0, Kit.TAU); ctx.fill();
        ctx.textAlign = 'left'; ctx.fillStyle = '#eef0ff'; ctx.font = 'bold 14px system-ui';
        ctx.fillText(e.p.label.slice(0, 12), px + 30, py + 15);
        bar(ctx, px + 30, py + 28, 120, e.hp / MAXHP, '#ff5d73');
        if (!e.p.bot) bar(ctx, px + 30, py + 38, 120, e.food / MAXFOOD, '#ffd166');
        ctx.font = '22px system-ui'; ctx.textAlign = 'center'; ctx.fillText((ITEMS[e.sel] || ITEMS.hand).icon, px + pw - 30, py + 24);
        px += pw + 10;
        if (px + pw > w) break;
      }
      if (banner) Kit.banner(ctx, w, h, banner.big, banner.small, '');
    }
    function bar(ctx, x, y, w, v, color) {
      ctx.fillStyle = '#0d0f1c'; ctx.fillRect(x, y, w, 6);
      ctx.fillStyle = color; ctx.fillRect(x, y, w * Kit.clamp(v, 0, 1), 6);
    }
    const doorOpen = (i) => [...heroes.values()].some((h) => h.dead <= 0 && Math.hypot(h.x - (i % W) - 0.5, h.y - Math.floor(i / W) - 0.5) < 1.3);
    function drawBuild(ctx, b, x, y, s, i) {
      const j = shake.has(i) ? Math.sin(shake.get(i) * 80) * s * 0.05 : 0;
      x += j;
      if (BUILD[b.k].slot === 'base') {
        ctx.fillStyle = b.k === 'base' ? '#a07a4a' : '#8d93a3'; ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
        for (const [sd, c] of Object.entries(b.edges || {})) {
          const h = sd === '0' || sd === '2', at = (sd === '1' || sd === '2' ? s : 0);
          ctx.strokeStyle = c.k === 'door' ? '#ffd166' : c.k === 'wall' ? '#5b3d22' : '#cfd3de'; ctx.lineWidth = Math.max(3, s * 0.12);
          ctx.beginPath(); if (h) { ctx.moveTo(x, y + at); ctx.lineTo(x + s, y + at); } else { ctx.moveTo(x + at, y); ctx.lineTo(x + at, y + s); } ctx.stroke();
        }
        if (b.top) drawBuild(ctx, { k: b.top.k, hp: b.top.hp, n: 1 }, x, y, s, -1);
        return;
      }
      if (b.k === 'wall') { ctx.fillStyle = '#7a5230'; ctx.fillRect(x + 1, y + 1, s - 2, s - 2); ctx.strokeStyle = '#5b3d22'; ctx.lineWidth = 2; for (let k = 1; k < 3; k++) { ctx.beginPath(); ctx.moveTo(x + 2, y + (k * s) / 3); ctx.lineTo(x + s - 2, y + (k * s) / 3); ctx.stroke(); } }
      else if (b.k === 'stonewall') { ctx.fillStyle = '#80838f'; ctx.fillRect(x + 1, y + 1, s - 2, s - 2); ctx.strokeStyle = '#5c5f6b'; ctx.lineWidth = 2; ctx.strokeRect(x + 3, y + 3, s / 2 - 4, s / 2 - 4); ctx.strokeRect(x + s / 2 + 1, y + s / 2 + 1, s / 2 - 4, s / 2 - 4); }
      else if (b.k === 'door') { ctx.fillStyle = '#9c6b3c'; ctx.fillRect(x + s * 0.1, y + 1, doorOpen(i) ? s * 0.18 : s * 0.8, s - 2); ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(x + s * 0.72, y + s / 2, s * 0.06, 0, Kit.TAU); ctx.fill(); }
      else if (b.k === 'chest') { ctx.fillStyle = '#7a5230'; ctx.fillRect(x + s * 0.18, y + s * 0.28, s * 0.64, s * 0.46); ctx.fillStyle = '#ffd166'; ctx.fillRect(x + s * 0.45, y + s * 0.45, s * 0.1, s * 0.14); }
      else if (b.k === 'bed') { ctx.fillStyle = '#8c2f39'; ctx.fillRect(x + s * 0.15, y + s * 0.05, s * 0.7, s * 0.9); ctx.fillStyle = '#f1f1f1'; ctx.fillRect(x + s * 0.22, y + s * 0.1, s * 0.56, s * 0.22); }
      else if (b.k === 'fire') {
        ctx.fillStyle = '#6c6f7b';
        for (let k = 0; k < 7; k++) { const a = (k / 7) * Kit.TAU; ctx.beginPath(); ctx.arc(x + s / 2 + Math.cos(a) * s * 0.36, y + s / 2 + Math.sin(a) * s * 0.36, s * 0.1, 0, Kit.TAU); ctx.fill(); }
        const f = 0.85 + Math.random() * 0.15;
        ctx.fillStyle = '#ff9f1c'; ctx.shadowColor = '#ff9f1c'; ctx.shadowBlur = 20;
        ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.22 * f, 0, Kit.TAU); ctx.fill();
        ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.12 * f, 0, Kit.TAU); ctx.fill(); ctx.shadowBlur = 0;
      }
      const max = BUILD[b.k].hp * (b.n || 1);
      if (b.n > 1) { ctx.fillStyle = '#fff'; ctx.font = `bold ${s * 0.4}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('×' + b.n, x + s / 2, y + s / 2); }
      if (b.hp < max) { ctx.fillStyle = '#0008'; ctx.fillRect(x + 2, y - 6, s - 4, 4); ctx.fillStyle = '#ffd166'; ctx.fillRect(x + 2, y - 6, (s - 4) * (b.hp / max), 4); }
    }

    // Load the saved island (or make one), now that everything above is defined.
    if (typeof fetch === 'function') fetch('/save/outpost').then((r) => r.json()).then(start).catch(() => start(null));
    else start(null);

    return {
      update, draw, onButton, onLeave, onPlan, addPlan, placeAt, demolishAt, chestFor, chestMove, demolishAll, setFly,
      get ended() { return false; }, endText: '', next() {},
      destroy() { save(true); if (typeof removeEventListener === 'function') removeEventListener('beforeunload', onUnload); },
      // Read-only look at the world, for the 3D view.
      view: () => ({ ready, seed, W, H, terrain, nodeT, builds, mobs, heroes, bags, floaters, banner, ITEMS, BUILD, MAXHP, MAXFOOD,
        buildRev, day: dayNum(), clock: clock(), dark: darkness(), present: ready ? present() : [], ghost, kitFor, house: ready ? missing() : [], doorOpen, stock }),
      _debug: () => ({
        day: dayNum(), clock: Math.round(clock()), mobs: mobs.map((m) => m.kind).join(','), builds: builds.size, changed: changed.size, bags: bags.length,
        heroes: [...heroes.values()].map((e) => `${e.p.label}:${e.hp.toFixed(1)}hp ${e.food.toFixed(1)}f ${JSON.stringify(e.inv)} @${e.x.toFixed(1)},${e.y.toFixed(1)}${e.dead > 0 ? ' dead' : ''}`),
        land: terrain ? terrain.filter((t) => t !== WATER).length / (W * H) : 0, snapshot: ready ? snapshot().length : 0,
      }),
      _test: { craft: (p, n) => onButton(p, 'c' + n), heroes, builds, time: (t) => { time = t; }, snapshot, restore, ITEMS, RECIPES },
    };
  },
});
