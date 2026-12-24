// Outpost: a saved survival world. Gather, make tools, build a camp, and keep it lit when creatures come out at night.
// The world and each player's things are saved on the laptop (data/save-outpost.json), keyed by account name.
GAMES.push({
  id: 'outpost',
  name: 'Outpost',
  icon: '🏕️',
  controls: 'survive',
  minPlayers: 1,
  fixedBots: 8,
  newWorld: true,
  desc: 'Survive together on a wild island. Gather, make tools and build a camp before dark. Everything is saved.',

  create(hub) {
    let W = 384, H = 256, WH = W * H, gen = 2; // gen 1 is the old small island, kept so saved worlds still load
    const MAX_LV = 4, WALL_H = 2.2, DAY = 420, R = 0.32, SPEED = 4.2, MAXHP = 10, MAXFOOD = 10, MAXTHIRST = 10, SAVE_EVERY = 30;
    const BASE_BATCH = 4;
    const LEASH_W = 30, LEASH_H = 17; // players can't spread further apart than one screen
    const WATER = 0, SAND = 1, GRASS = 2, FOREST = 3, ROCKY = 4;
    const TREE = 1, ROCK = 2, ORE = 3, BUSH = 4, BOULDER = 5;
    const BOULDER_HEAL = 5; // seconds for a boulder to grow one stone back
    const NODES = {
      [TREE]: { hits: 6, regrow: 300, solid: true },
      [ROCK]: { hits: 6, regrow: 600, solid: true },
      [ORE]: { hits: 4, regrow: 900, solid: true },
      [BUSH]: { hits: 3, regrow: 180, solid: false },
      [BOULDER]: { hits: 40, regrow: 1000, solid: true }, // hits = the stones it holds; when they run out it vanishes, then returns empty and fills up again
    };
    // The sea around home: each island has its own feel (bias: + rockier, - greener; the rest scale what grows there).
    const ISLES = [
      { name: 'Home Island', cx: 185, cy: 128, rx: 118, ry: 84, bias: 0 },
      { name: 'Longwood', cx: 30, cy: 128, rx: 25, ry: 55, bias: -0.2, trees: 1.5, blurb: 'A long strip of thick forest.' },
      { name: 'Stoneback', cx: 345, cy: 62, rx: 36, ry: 30, bias: 0.32, boulder: 2.5, blurb: 'Bare rock and big boulders.' },
      { name: 'Orchard Isle', cx: 345, cy: 195, rx: 34, ry: 32, bias: -0.05, bush: 3, blurb: 'Berries grow everywhere.' },
      { name: 'Wolfpoint', cx: 38, cy: 228, rx: 26, ry: 22, bias: -0.15, trees: 1.3, blurb: 'Wolves watch from the trees.' },
      { name: 'Ember Isle', cx: 40, cy: 30, rx: 26, ry: 22, bias: 0.4, ore: 3, blurb: 'Iron lies close to the surface.' },
    ];
    // Single source of truth for all buildable pieces (rules, cost, and 2D/3D visual style).
    const PIECES = {
      base:      { icon: '🟫', name: 'Wood base',  use: 'place on the ground: everything else is built on a base', slot: 'base',  hp: 24, solid: false,       cost: { wood: 6 },           cat: 'struct', c2: '#a07a4a', c3: [0.62, 0.45, 0.27], leg3: [0.40, 0.28, 0.16] },
      stonebase: { icon: '⬜', name: 'Stone base', use: 'place on the ground: everything else is built on a base', slot: 'base',  hp: 48, solid: false,       cost: { stone: 6 },          cat: 'struct', c2: '#8d93a3', c3: [0.55, 0.57, 0.62], leg3: [0.40, 0.42, 0.46] },
      floor:     { icon: '🟨', name: 'Wood floor', use: 'above a wall-supported level: walk on a higher level',    slot: 'floor', hp: 20, solid: false,       cost: { wood: 4 },           cat: 'struct', c2: '#c29354', c3: [0.72, 0.54, 0.32] },
      roof:      { icon: '🏠', name: 'Roof',       use: 'above a wall-supported room: keeps out rain and dark',    slot: 'roof',  hp: 16, solid: false,       cost: { wood: 4 },           cat: 'struct', c2: '#8f4738', c3: [0.56, 0.28, 0.22] },
      stairs:    { icon: '🪜', name: 'Stairs',     use: 'on a base or floor: climb up one level',                  slot: 'top',   hp: 16, solid: false,       cost: { wood: 5 },           cat: 'struct', c2: '#9c6b3c', c3: [0.64, 0.45, 0.26], dir: true },
      wall:      { icon: '🪵', name: 'Wood wall',  use: 'place on the edge of a base or floor',                    slot: 'edge',  hp: 12, solid: true,        cost: { wood: 2 },           cat: 'walls',  c2: '#5b3d22', c3: [0.50, 0.33, 0.19], h: WALL_H, stacks: true },
      stonewall: { icon: '🧱', name: 'Stone wall', use: 'place on the edge of a base or floor',                    slot: 'edge',  hp: 30, solid: true,        cost: { stone: 2 },          cat: 'walls',  c2: '#cfd3de', c3: [0.50, 0.52, 0.57], h: WALL_H, stacks: true },
      fence:     { icon: '🌾', name: 'Fence',      use: 'on a base edge: low, you can see over it',                slot: 'edge',  hp: 8,  solid: true,        cost: { wood: 1 },           cat: 'walls',  c2: '#a57b45', c3: [0.55, 0.38, 0.22], h: 0.95 },
      door:      { icon: '🚪', name: 'Door',       use: 'on a base edge: players pass, creatures don\'t',          slot: 'edge',  hp: 12, solid: 'creatures', cost: { wood: 3 },           cat: 'walls',  c2: '#ffd166', c3: [0.86, 0.62, 0.34], h: WALL_H },
      fire:      { icon: '🔥', name: 'Campfire',   use: 'place: light that burns creatures',                       slot: 'top',   hp: 10, solid: true,        cost: { wood: 5, stone: 3 }, cat: 'stations', c2: '#ff9f1c', c3: [0.95, 0.62, 0.12], light: 5.5 },
      bed:       { icon: '🛏️', name: 'Bed',        use: 'place: you wake up and sleep here',                       slot: 'top',   hp: 8,  solid: false,       cost: { wood: 6, fiber: 5 }, cat: 'stations', c2: '#8c2f39', c3: [0.55, 0.18, 0.22], dir: true },
      chest:     { icon: '📦', name: 'Chest',      use: 'on a base: stores things',                                slot: 'top',   hp: 20, solid: true,        cost: { wood: 8, stone: 2 }, cat: 'stations', c2: '#7a5230', c3: [0.50, 0.33, 0.19], dir: true },
      post:      { icon: '🗼', name: 'Guard post', use: 'on a base: guards on duty stand watch here',               slot: 'top',   hp: 30, solid: true,        cost: { wood: 10, stone: 4 }, cat: 'stations', c2: '#c9a25f', c3: [0.55, 0.38, 0.22] },
      cook:      { icon: '🍲', name: 'Cooking station', use: 'on a base: cook meat and make stew',                 slot: 'top',   hp: 20, solid: true,        cost: { stone: 6, wood: 4 }, cat: 'stations', c2: '#d27a52', c3: [0.62, 0.34, 0.26], dir: true },
      plot:      { icon: '🌱', name: 'Planter',    use: 'on a base: grows vegetables, hit it when ripe',           slot: 'top',   hp: 8,  solid: false,       cost: { wood: 3, fiber: 2 }, cat: 'stations', c2: '#6b4a2b', c3: [0.36, 0.24, 0.14] },
      bench:     { icon: '🛠️', name: 'Workbench',  use: 'on a base: craft gear and building parts',                slot: 'top',   hp: 16, solid: true,        cost: { wood: 6, stone: 2 }, cat: 'stations', c2: '#b07d48', c3: [0.62, 0.42, 0.23], dir: true },
      storehouse: { icon: '🏛️', name: 'Storehouse', use: 'a big chest on four blocks: opens everything in all the clan chests on the island', slot: 'blueprint', hp: 0, solid: false, cost: {}, cat: 'stations', c2: '#c9a25f', c3: [0.5, 0.33, 0.19] },
      vault:     { icon: '🏛️', name: 'Storehouse', use: 'the storehouse', slot: 'top', hp: 40, solid: true, cost: { wood: 24, stone: 12 }, cat: 'stations', c2: '#c9a25f', c3: [0.5, 0.33, 0.19] },
      vaultpart: { icon: '🏛️', name: 'Storehouse', use: 'part of the storehouse', slot: 'top', hp: 40, solid: true, cost: {}, cat: 'stations', c2: '#c9a25f', c3: [0.5, 0.33, 0.19] },
      hut:       { icon: '🛖', name: 'Hut',        use: 'a home for every role: beds, a cooking spot, a well and a guard post. Near water',   slot: 'blueprint', hp: 0, solid: false, cost: {}, cat: 'stations', c2: '#b58a54', c3: [0.5, 0.4, 0.25] },
      farmlounge: { icon: '🧑‍🌾', name: "Farmers' lounge", use: 'beds for farmers. Within 10 blocks of a planter',        slot: 'blueprint', hp: 0, solid: false, cost: {}, cat: 'stations', c2: '#8fbf5a', c3: [0.4, 0.55, 0.25] },
      minelounge: { icon: '⛏️', name: "Miners' lounge", use: 'beds for miners, anywhere',                               slot: 'blueprint', hp: 0, solid: false, cost: {}, cat: 'stations', c2: '#9aa0b0', c3: [0.45, 0.47, 0.52] },
      well:      { icon: '🪣', name: 'Well',       use: 'on a base: drink fresh water',                            slot: 'top',   hp: 16, solid: true,        cost: { stone: 6, wood: 4 }, cat: 'stations', c2: '#4cc9f0', c3: [0.18, 0.49, 0.82] },
    };
    const ITEMS = {
      hand: { icon: '✋', name: 'Hands', dmg: 1, reach: 1.1, cool: 0.45, use: 'hit and gather' },
      axe: { icon: '🪓', name: 'Axe', dmg: 2, reach: 1.2, cool: 0.4, tool: 'axe', use: 'chops 3× faster' },
      pick: { icon: '⛏️', name: 'Pickaxe', dmg: 2, reach: 1.2, cool: 0.4, tool: 'pick', use: 'mines rock and iron' },
      ironaxe: { icon: '⚒️', name: 'Iron axe', dmg: 4, reach: 1.2, cool: 0.35, tool: 'axe', tier: 1, use: 'chops 5× faster' },
      ironpick: { icon: '⛏️', name: 'Iron pickaxe', dmg: 4, reach: 1.2, cool: 0.35, tool: 'pick', tier: 1, use: 'mines 5× faster' },
      rod: { icon: '🎣', name: 'Fishing rod', dmg: 1, reach: 1.2, cool: 0.8, tool: 'rod', use: 'face the water and cast' },
      armor: { icon: '🛡️', name: 'Iron armour', use: 'worn: softens every hit' },
      boat: { icon: '⛵', name: 'Boat', use: 'face water to sail, face land to step ashore' },
      spear: { icon: '🔱', name: 'Spear', dmg: 3, reach: 1.7, cool: 0.5, use: 'fight from further away' },
      sword: { icon: '🗡️', name: 'Iron sword', dmg: 5, reach: 1.4, cool: 0.35, use: 'fight' },
      torch: { icon: '🕯️', name: 'Torch', dmg: 1, reach: 1.1, cool: 0.45, light: 4.5, use: 'lights the dark' },
      ...Object.fromEntries(Object.entries(PIECES).map(([k, v]) => [k, { icon: v.icon, name: v.name, build: true, use: v.use }])),
      veg: { icon: '🥕', name: 'Vegetables', food: 2, thirst: 0.5, use: 'eat' },
      fish: { icon: '🐟', name: 'Fish', food: 3, use: 'eat' },
      berry: { icon: '🫐', name: 'Berries', food: 1, thirst: 1, use: 'eat' },
      meat: { icon: '🥩', name: 'Raw meat', food: 1, use: 'eat, or cook at a fire' },
      cooked: { icon: '🍖', name: 'Cooked meat', food: 4, heal: 1, use: 'eat' },
      stew: { icon: '🍲', name: 'Hot stew', food: 6, heal: 2, thirst: 2, use: 'eat' },
      bandage: { icon: '🩹', name: 'Bandage', heal: 3, use: 'heal' },
      wood: { icon: '🪵', name: 'Wood' },
      stone: { icon: '🪨', name: 'Stone' },
      fiber: { icon: '🌿', name: 'Fiber' },
      metal: { icon: '🔩', name: 'Iron' },
    };
    const FOODS = ['stew', 'cooked', 'veg', 'berry', 'meat']; // what a bot eats, best first
    const TARGET = { wood: 400, stone: 300, metal: 80 }; // gatherers rest once the clan holds this much
    const TOOLS = ['axe', 'pick', 'spear', 'sword', 'torch', 'ironaxe', 'ironpick', 'rod', 'armor', 'boat'];
    const BUILD = PIECES;
    const RECIPES = [
      { k: 'axe', cost: { wood: 3, stone: 2 } },
      { k: 'pick', cost: { wood: 3, stone: 3 } },
      { k: 'bench', cost: BUILD.bench.cost },
      { k: 'spear', cost: { wood: 3, stone: 1, fiber: 2 }, near: 'bench' },
      { k: 'torch', cost: { wood: 2, fiber: 2 } },
      { k: 'fire', cost: BUILD.fire.cost },
      { k: 'base', cost: { wood: BUILD.base.cost.wood * BASE_BATCH } },
      { k: 'stonebase', cost: { stone: BUILD.stonebase.cost.stone * BASE_BATCH }, near: 'bench' },
      { k: 'chest', cost: BUILD.chest.cost, near: 'bench' },
      { k: 'wall', cost: BUILD.wall.cost, near: 'bench' },
      { k: 'door', cost: BUILD.door.cost, near: 'bench' },
      { k: 'bed', cost: BUILD.bed.cost, near: 'bench' },
      { k: 'well', cost: BUILD.well.cost, near: 'bench' },
      { k: 'stonewall', cost: BUILD.stonewall.cost, near: 'bench' },
      { k: 'floor', cost: BUILD.floor.cost, near: 'bench' },
      { k: 'roof', cost: BUILD.roof.cost, near: 'bench' },
      { k: 'stairs', cost: BUILD.stairs.cost, near: 'bench' },
      { k: 'bandage', cost: { fiber: 3 } },
      { k: 'cooked', cost: { meat: 1 }, near: 'fire' },
      { k: 'plot', cost: BUILD.plot.cost, near: 'bench' },
      { k: 'rod', cost: { wood: 2, fiber: 3 }, near: 'bench' },
      { k: 'boat', cost: { wood: 30, fiber: 8 }, near: 'bench' },
      { k: 'ironaxe', cost: { metal: 3, wood: 2 }, near: 'bench' },
      { k: 'ironpick', cost: { metal: 3, wood: 2 }, near: 'bench' },
      { k: 'armor', cost: { metal: 6, fiber: 4 }, near: 'bench' },
      { k: 'stew', cost: { meat: 1, berry: 2 }, near: 'cook' },
      { k: 'fence', cost: BUILD.fence.cost, near: 'bench' },
      { k: 'post', cost: BUILD.post.cost, near: 'bench' },
      { k: 'cook', cost: BUILD.cook.cost, near: 'bench' },
      { k: 'sword', cost: { metal: 4, wood: 2 }, near: 'bench' },
    ];
    const MOBS = {
      deer: { r: 0.35, hp: 3, speed: 3.6, color: '#c89f6a', drop: { meat: 2 } },
      wolf: { r: 0.38, hp: 5, speed: 3.9, color: '#8d8f9e', dmg: 1, aggro: 7, drop: { meat: 1 } },
      crawler: { r: 0.4, hp: 4, speed: 3.3, color: '#4b1d6b', dmg: 1, aggro: 40, drop: {} },
    };
    // Bot helpers: hit strength, how often they rethink, and how slowly they swing.
    const BOT_DMG = Kit.skill(hub, [1, 2, 3, 4]);
    let botErrShown = false;
    const BOT_THINK = Kit.skill(hub, [0.5, 0.35, 0.25, 0.15]);
    const BOT_SLOW = Kit.skill(hub, [0.5, 0.25, 0.1, 0]);
    const BOT_YIELD = Kit.skill(hub, [1, 1, 2, 2]);

    // ---- World state ----
    let ready = false, seed = 0, time = 20, spawn = { x: ISLES[0].cx, y: ISLES[0].cy };
    let islands = [], own = null, sailing = false; // own: which island each tile belongs to (gen 2)
    let terrain, baseT, baseA, nodeT, nodeA, terrainPic = null;
    const changed = new Set(); // node tiles that differ from the generated world
    let regrow = [];           // [tile, time]
    // tile -> a base { k, hp, n, edges: {0..3: {k,hp,n}}, top: {k,hp} }, or an old whole-tile block { k, hp, n }
    let buildRev = 0;          // goes up whenever a building changes (the renderer caches by it)
    const builds = new Map();
    const pendingTimers = new Set();
    for (const m of ['set', 'delete', 'clear']) { const fn = builds[m].bind(builds); builds[m] = (...a) => { buildRev++; return fn(...a); }; }
    let bags = [];             // dropped belongings: { x, y, inv, owner }
    let chars = {};            // saved characters by account key
    let bagsRescued = false, rescueNote = 0;
    let hostStash = {};        // what came out of the old mixed chests, waiting for the host to log in
    let stock = {};            // materials the bots keep, shared between them
    const hostTurn = {};
    let custom = null;         // a building drawn on a phone, replacing the starter house
    const STACKS = { wall: true, stonewall: true };
    const TALL = 2; // max walls stacked per level before requiring a floor
    let deprecatedQueue = [], deprecatedIn = 0, unsupportedList = [], migrateMode = null; // 'prompt' | 'rebuild' | null
    const heroes = new Map();  // account key (bots: bot id) -> hero
    let mobs = [], floaters = [], shake = new Map();
    let field = new Uint16Array(W * H), fieldIn = 0, fireCost = new Uint8Array(W * H), fireDirty = true;
    let saveIn = SAVE_EVERY, savedAt = -1, saving = false, spawnIn = 1, regrowIn = 5, healIn = 5, kitIn = 0, lastPhase = '', banner = null;
    let weather = 'clear', weatherIn = 120;
    const BOT_ROLES = ['builder', 'lumberjack', 'miner', 'farmer', 'guard', 'guard', 'lumberjack', 'miner'];
    const ATTRS = ['str', 'agi', 'end', 'wit', 'lck'], ATTR_CAP = 10;
    const ATTR_MAIN = { guard: 'str', hunter: 'agi', miner: 'end', lumberjack: 'str', cook: 'wit', builder: 'wit', farmer: 'lck' };
    const ROLE_FIT = { builder: { wit: 2, str: 1 }, guard: { str: 2, end: 1 }, hunter: { agi: 2, lck: 1 }, cook: { wit: 2, lck: 1 }, farmer: { wit: 1, lck: 2 }, lumberjack: { str: 2, end: 1 }, miner: { str: 1, end: 2 } };
    const fitList = (a) => Object.entries(ROLE_FIT).map(([r, d]) => [r, Object.entries(d).reduce((t, [k, w]) => t + (a[k] || 0) * w, 0)]).sort((x, y) => y[1] - x[1]);
    function rollAttr(role, from) { // luck of the draw at birth, leaning toward a parent's strengths
      const a = {};
      for (const k of ATTRS) a[k] = Kit.clamp(Math.round((from ? (from[k] || 0) * 0.5 : 0) + Math.random() * (from ? 4 : 5)), 0, ATTR_CAP);
      if (role && ATTR_MAIN[role]) a[ATTR_MAIN[role]] = Math.min(ATTR_CAP, a[ATTR_MAIN[role]] + 2);
      return a;
    }
    function roleFromAttr(a, parentRole) {
      if (parentRole && Math.random() < 0.4) return parentRole;
      return fitList(a)[0][0];
    }
    const ALL_ROLES = ['builder', 'lumberjack', 'miner', 'farmer', 'guard', 'hunter', 'cook'];
    const CLAN_MAX = 16, BOT_PAL = ['#cfd3e6', '#a3b1ff', '#ffb4a2', '#b5e48c', '#f9c74f', '#90e0ef', '#e0aaff', '#ffd6a5'];
    let clan = {};             // the bots' lives, by bot id: { n, g: 'm'|'f', role, banished, camp, preg, inv }
    let banned = {};           // banished players: account -> name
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
    function setGen(g) {
      gen = g; W = g === 2 ? 384 : 128; H = g === 2 ? 256 : 88; WH = W * H;
      field = new Uint16Array(WH); fireCost = new Uint8Array(WH); islC = null; own = null; islands = [];
    }
    function generate() { if (gen === 2) generateIslands(); else generateOld(); }
    function generateIslands() {
      const r = rng(seed), big = noise(r, 28), mid = noise(r, 10), kind = noise(r, 16), fine = noise(r, 5);
      islands = ISLES.map((s) => ({ ...s }));
      terrain = new Uint8Array(WH); baseT = new Uint8Array(WH); baseA = new Uint8Array(WH); own = new Uint8Array(WH);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let e = Infinity, at = 0;
        for (let k = 0; k < islands.length; k++) { const s = islands[k], dx = (x - s.cx) / s.rx, dy = (y - s.cy) / s.ry, d = dx * dx + dy * dy; if (d < e) { e = d; at = k; } }
        const h = big(x, y) * 0.55 + mid(x, y) * 0.3 + fine(x, y) * 0.15 - e * 0.75 + 0.2, k = kind(x, y) + (islands[at].bias || 0);
        const t = h < 0.2 ? WATER : h < 0.25 ? SAND : k > 0.62 ? ROCKY : k < 0.42 ? FOREST : GRASS;
        own[idx(x, y)] = at; terrain[idx(x, y)] = x < 2 || y < 2 || x >= W - 2 || y >= H - 2 ? WATER : t;
      }
      let best = null, bd = Infinity;
      for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
        const t = terrain[idx(x, y)];
        if (t !== GRASS && t !== FOREST) continue;
        const d = Math.hypot(x - ISLES[0].cx, y - ISLES[0].cy); if (d < bd) { bd = d; best = { x, y }; }
      }
      best = best || { x: ISLES[0].cx, y: ISLES[0].cy };
      for (let y = best.y - 2; y <= best.y + 2; y++) for (let x = best.x - 2; x <= best.x + 2; x++) if (inMap(x, y)) terrain[idx(x, y)] = GRASS;
      spawn = { x: best.x + 0.5, y: best.y + 0.5 };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = idx(x, y), t = terrain[i], v = r(), s = islands[own[i]], tr = s.trees || 1, bu = s.bush || 1, bo = s.boulder || 1, oo = s.ore || 1;
        if (Math.abs(x + 0.5 - spawn.x) < 3.5 && Math.abs(y + 0.5 - spawn.y) < 3.5) continue;
        let n = 0;
        if (t === FOREST) n = v < 0.12 * tr ? TREE : v < 0.12 * tr + 0.02 * bu ? BUSH : v < 0.12 * tr + 0.02 * bu + 0.002 * bo ? BOULDER : 0;
        else if (t === GRASS) n = v < 0.018 * tr ? TREE : v < 0.018 * tr + 0.022 * bu ? BUSH : v < 0.018 * tr + 0.022 * bu + 0.0025 * bo ? BOULDER : 0;
        else if (t === ROCKY) n = v < 0.012 * bo ? BOULDER : v < 0.012 * bo + 0.03 * oo ? ORE : v < 0.012 * bo + 0.03 * oo + 0.012 ? TREE : 0;
        else if (t === SAND) n = v < 0.007 ? TREE : v < 0.0078 * bo ? BOULDER : 0;
        baseT[i] = n; baseA[i] = n ? NODES[n].hits : 0;
      }
      // A few boulders within reach of the start, so the first pickaxe is possible.
      for (let placed = 0, tries = 0; placed < 3 && tries < 400; tries++) {
        const a = r() * Kit.TAU, d = 7 + r() * 8, x = Math.floor(spawn.x + Math.cos(a) * d), y = Math.floor(spawn.y + Math.sin(a) * d);
        if (!inMap(x, y)) continue;
        const i = idx(x, y);
        if (terrain[i] === WATER || baseT[i] === BOULDER) continue;
        baseT[i] = BOULDER; baseA[i] = NODES[BOULDER].hits; placed++;
      }
      nodeT = baseT.slice(); nodeA = baseA.slice();
      terrainPic = null;
    }
    const namedIsle = (e) => { const i = idx(Math.floor(e.x), Math.floor(e.y)); return own && inMap(Math.floor(e.x), Math.floor(e.y)) && terrain[i] !== WATER ? own[i] : -1; };
    function generateOld() {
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

    // ---- Goals: a short chain that teaches the game and gives it a point ----
    let goalIdx = 0, visited = new Set(), goalIn = 0, goalDoneShown = false;
    function pieceKinds(b, out) {
      out.push(b.k); if (b.top) out.push(b.top.k);
      if (b.edges) for (const c of Object.values(b.edges)) if (c) out.push(c.k);
      if (b.levels) for (const l of Object.values(b.levels)) { if (!l) continue; out.push(l.k); if (l.top) out.push(l.top.k); if (l.edges) for (const c of Object.values(l.edges)) if (c) out.push(c.k); }
    }
    function countKind(...ks) { let n = 0; const o = []; for (const b of builds.values()) { o.length = 0; pieceKinds(b, o); for (const k of o) if (ks.includes(k)) n++; } return n; }
    function carried(...ks) { let n = 0; for (const e of heroes.values()) if (!e.p.bot) for (const k of ks) n += e.inv?.[k] || 0; for (const k of ks) n += stock[k] || 0; return n; }
    function settled() { if (!own) return 0; const s = new Set(); for (const i of builds.keys()) s.add(own[i]); return s.size; }
    const GOALS = [
      { t: 'Gather 10 wood', h: 'Walk up to a tree and swing', ok: () => carried('wood') >= 10 },
      { t: 'Collect 6 stone', h: 'Rocks and boulders give stone', ok: () => carried('stone') >= 6 },
      { t: 'Put a base on the ground', h: 'Open the build menu and place a base', ok: () => countKind('base', 'stonebase') > 0 },
      { t: 'Place a campfire on it', h: 'Fire keeps the night creatures away', ok: () => countKind('fire') > 0 },
      { t: 'Place a workbench', h: 'Gear is made at a workbench', ok: () => countKind('bench') > 0 },
      { t: 'Make an axe', h: 'Stand at the workbench and craft', ok: () => carried('axe', 'ironaxe') > 0 },
      { t: 'Raise four walls', h: 'Walls go on the edge of a base', ok: () => countKind('wall', 'stonewall') >= 4 },
      { t: 'Place a bed', h: 'You wake up in your bed', ok: () => countKind('bed') > 0 },
      { t: 'Build a boat', h: '30 wood and 8 fiber, at a workbench', ok: () => carried('boat') > 0 || [...heroes.values()].some((e) => e.boat), isl: 1 },
      { t: 'Sail to another island', h: 'Use the boat facing the water', ok: () => visited.size >= 2, isl: 1 },
      { t: 'Settle every island', h: 'Build something on each island', ok: () => settled() >= islands.length, prog: () => `${settled()}/${islands.length}`, isl: 1 },
    ];
    const activeGoals = () => GOALS.filter((g) => !g.isl || own);
    function goalInfo() {
      const gs = activeGoals(), n = gs.length;
      if (goalIdx >= n) return { n, total: n, done: true, text: 'The islands are yours', hint: 'Keep building, or start over somewhere new' };
      const g = gs[goalIdx];
      return { n: goalIdx + 1, total: n, text: g.t, hint: g.h, prog: g.prog ? g.prog() : '' };
    }
    function goalTick(list) {
      const gs = activeGoals();
      if (goalIdx < gs.length) {
        let last = -1; for (let j = gs.length - 1; j >= goalIdx; j--) if (gs[j].ok()) { last = j; break; }
        if (last >= goalIdx) {
          const gone = goalIdx; goalIdx = last + 1;
          if (goalIdx >= gs.length) { banner = { big: 'The islands are yours', small: 'You have settled them all. Keep playing as long as you like.', t: 8 }; hub.tellAll('Goal complete: ' + gs[gs.length - 1].t); }
          else { banner = { big: 'Goal done: ' + gs[last].t, small: 'Next: ' + gs[goalIdx].t, t: 4 }; hub.tellAll(`Goal ${last + 1} done. Next: ${gs[goalIdx].t}`); }
          if (gone !== last) hub.tellAll('Some goals were already done');
          save();
        }
      }
      const info = JSON.stringify({ t: 'goal', ...goalInfo() });
      for (const e of list) if (!e.p.bot && e.p.goalSent !== info) { e.p.goalSent = info; hub.send(e.p.id, JSON.parse(info)); }
    }

    // ---- Loading and saving ----
    function fresh() {
      seed = (Math.random() * 2 ** 31) | 0; time = 20; weather = 'clear'; weatherIn = 120; setGen(2);
      changed.clear(); regrow = []; builds.clear(); bags = []; chars = {}; stock = {}; custom = []; lounges = []; clan = {}; banned = {}; goalIdx = 0; visited = new Set(); replan(); // no starter house outline: you plan what you want
      generate();
    }
    function restore(d) {
      seed = d.seed | 0; time = +d.time || 20; setGen(d.gen === 2 ? 2 : 1);
      generate();
      changed.clear();
      for (const [i, t, a] of d.changed || []) if (i >= 0 && i < W * H) { nodeT[i] = t; nodeA[i] = a; changed.add(i); }
      regrow = (d.regrow || []).filter((r) => Array.isArray(r));
      builds.clear();
      clan = d.clan && typeof d.clan === 'object' ? d.clan : {}; banned = d.banned && typeof d.banned === 'object' ? d.banned : {};
      for (const [i, k, hp, n = 1, edges, top, levels, own] of d.builds || []) if (BUILD[k]) {
        const b = { k, n, hp: Math.min(hp, BUILD[k].hp * n) };
        if (own) b.own = own;
        if (BUILD[k].slot === 'base') b.edges = edges || {};
        if (top) b.top = top;
        if (levels && typeof levels === 'object') b.levels = levels;
        builds.set(i, b);
      }
      custom = Array.isArray(d.plan) ? d.plan : null; replan(); lounges = Array.isArray(d.lounges) ? d.lounges : [];
      bags = (d.bags || []).filter((b) => b && b.inv);
      bagsRescued = !!d.bagsRescued;
      if (!bagsRescued) { // once: old bags that ended up inside trees or walls are put back on open ground
        for (const b of bags) { const at = freeNear(b.x, b.y); b.x = +at.x.toFixed(2); b.y = +at.y.toFixed(2); }
        bagsRescued = true; rescueNote = bags.length;
      }
      chars = d.chars || {};
      goalIdx = Math.max(0, d.goal | 0); visited = new Set(Array.isArray(d.visited) ? d.visited.filter((n) => Number.isInteger(n)) : []);
      stock = { ...d.stock };
      weather = d.weather || 'clear'; weatherIn = +d.weatherIn || 120;
      hostStash = d.hostStash && typeof d.hostStash === 'object' ? { ...d.hostStash } : {};
      if (!d.chestTypes) { // once: chests now hold one kind each, so whatever was in them goes to the host
        for (const b of builds.values()) for (const t of [b.top, ...Object.values(b.levels || {}).map((l) => l.top)]) if (t?.k === 'chest' && t.inv) { for (const [k, n] of Object.entries(t.inv)) if (n > 0) hostStash[k] = (hostStash[k] || 0) + n; t.inv = {}; delete t.type; }
      }
      scanMigration();
    }
    function scanMigration() {
      deprecatedQueue = [];
      // Old whole-tile blocks are kept and still work; nothing is removed without the owner asking.
      unsupportedList = [];
      for (const [i, b] of builds) {
        if (!b.levels) continue;
        for (const lvStr of Object.keys(b.levels).sort((a, b2) => +a - +b2)) {
          const lv = +lvStr;
          if (!hasSupport(i, lv)) unsupportedList.push({ i, lv, k: b.levels[lv].k });
        }
      }
      migrateMode = unsupportedList.length ? 'prompt' : null;
    }
    function pack(e) {
      return { name: e.p.label, x: +e.x.toFixed(2), y: +e.y.toFixed(2), lv: e.lv || 0, boat: e.boat ? 1 : 0, hp: +e.hp.toFixed(2), food: +e.food.toFixed(2), thirst: +(e.thirst ?? MAXTHIRST).toFixed(2), inv: e.inv, sel: e.sel, pins: e.pins, bed: e.bed, dead: e.dead > 0 };
    }
    function snapshot() {
      for (const e of heroes.values()) {
        if (!e.p.bot) { chars[e.key] = pack(e); continue; }
        const c = clan[e.key]; if (!c) continue;
        c.homed = !!e.homed; c.autoHome = !!e.autoHome; c.role = e.role; c.stay = !!e.stay; c.kid = e.kidUntil || 0; c.follow = e.follow || null; c.home = e.home || null; c.banished = !!e.banished; c.camp = e.camp || null; c.preg = Math.round(e.preg || 0); c.inv = e.banished ? e.inv : undefined;
      }
      return JSON.stringify({
        v: 1, game: 'outpost', gen, seed, time: Math.round(time * 10) / 10, weather, weatherIn: Math.round(weatherIn),
        changed: [...changed].map((i) => [i, nodeT[i], nodeA[i]]), regrow,
        builds: [...builds].map(([i, b]) => [i, b.k, Math.round(b.hp * 10) / 10, b.n || 1, b.edges && Object.keys(b.edges).length ? b.edges : 0, b.top || 0, b.levels && Object.keys(b.levels).length ? b.levels : 0, b.own || 0]), clan, banned, chestTypes: 1, lounges, hostStash, bags, bagsRescued, chars, stock, plan: custom, goal: goalIdx, visited: [...visited],
      });
    }
    // Online or solo play keeps the island through Isle.store (cloud.js); otherwise server.js does.
    const store = typeof window !== 'undefined' && window.Isle ? window.Isle.store('game') : null;
    function save(force) {
      if (!ready || (saving && !force) || typeof fetch !== 'function') return;
      saving = true;
      if (store) { store.save(snapshot()).then(() => { savedAt = time; }).catch((e) => { hub.tellAll('The cloud refused this save: ' + (e.message || e)); }).finally(() => { saving = false; }); return; }
      fetch('/save/outpost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: snapshot() })
        .then((r) => { if (r.ok) savedAt = time; }).catch(() => {}).finally(() => { saving = false; });
    }
    const onUnload = () => { if (ready && store) { store.flush?.(snapshot()); return; } if (ready && navigator.sendBeacon) navigator.sendBeacon('/save/outpost', new Blob([snapshot()], { type: 'application/json' })); };
    if (typeof addEventListener === 'function') addEventListener('beforeunload', onUnload);

    function start(data) {
      if (data && data.v === 1 && !hub.newWorld) restore(data); else fresh();
      ensureClanBots();
      ready = true;
      if (hub.newWorld || !data || data.v !== 1) save();
      hub.tellAll(`Day ${dayNum()}: gather wood and stone, and build a fire before dark`);
    }

    // ---- Tiles ----
    const levelData = (b, lv = 0) => (!b ? null : lv === 0 ? b : b.levels?.[lv] || null);
    const hasFloorAt = (i, lv = 0) => (lv === 0 ? true : !!builds.get(i)?.levels?.[lv]?.k);
    const hasStairsAt = (i, lv = 0) => levelData(builds.get(i), lv)?.top?.k === 'stairs';
    function blockedFor(i, creature, lv = 0) { // while sailing, water is open and land is not
      if (lv > 0) {
        const ld = levelData(builds.get(i), lv);
        return !!(ld?.top && BUILD[ld.top.k].solid === true);
      }
      if (terrain[i] === WATER) return !sailing;
      if (sailing) return true;
      if (nodeT[i] && NODES[nodeT[i]].solid) return true;
      const b = builds.get(i);
      if (b) { const s = BUILD[b.k].solid; if (b.top && BUILD[b.top.k].solid === true) return true; return s === true || (s === 'creatures' && creature); }
      return false;
    }
    // Walls sit on the edges of bases (sides: 0 north, 1 east, 2 south, 3 west).
    const SIDE_DX = [0, 1, 0, -1], SIDE_DY = [-1, 0, 1, 0];
    const edgeSolid = (c, creature) => !!c && (BUILD[c.k].solid === true || (BUILD[c.k].solid === 'creatures' && creature));
    function edgeHit(x, y, r, creature, lv = 0) {
      for (let ty = Math.floor(y - r - 0.1); ty <= Math.floor(y + r + 0.1); ty++)
        for (let tx = Math.floor(x - r - 0.1); tx <= Math.floor(x + r + 0.1); tx++) {
          if (!inMap(tx, ty)) continue;
          const eg = levelData(builds.get(idx(tx, ty)), lv)?.edges;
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
    function edgeBetween(a, b, creature, lv = 0) {
      const dx = (b % W) - (a % W), dy = Math.floor(b / W) - Math.floor(a / W), sd = dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0;
      const ea = levelData(builds.get(a), lv)?.edges?.[sd];
      if (edgeSolid(ea, creature)) return { tile: a, side: sd, piece: ea };
      const opp = (sd + 2) % 4, eb = levelData(builds.get(b), lv)?.edges?.[opp];
      if (edgeSolid(eb, creature)) return { tile: b, side: opp, piece: eb };
      return null;
    }
    const wallBetween = (a, b, lv = 0) => !!edgeBetween(a, b, false, lv); // a thin wall between two neighbouring tiles (doors are open to players)
    const usable = (e, st) => reachN(st.i).includes(tileOf(e)); // you are next to it with no wall between
    const reachN = (i) => neighbours4(i).filter((n) => !wallBetween(i, n)); // the tiles you can use something from: a wall between does not count
    const blockedAt = (x, y, creature, lv = 0) => !inMap(Math.floor(x), Math.floor(y)) || blockedFor(idx(Math.floor(x), Math.floor(y)), creature, lv);
    function boxBlocked(x, y, r, creature, lv = 0) {
      for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++)
        for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) if (!inMap(tx, ty) || blockedFor(idx(tx, ty), creature, lv)) return true;
      return edgeHit(x, y, r, creature, lv);
    }
    // Move in small steps, one axis at a time, so bodies slide along walls.
    function move(e, vx, vy, r, creature) {
      const n = Math.max(1, Math.ceil(Math.hypot(vx, vy) / 0.1)), lv = e.lv || 0;
      let moved = 0;
      for (let k = 0; k < n; k++) {
        if (!boxBlocked(e.x + vx / n, e.y, r, creature, lv)) { e.x += vx / n; moved += Math.abs(vx / n); }
        if (!boxBlocked(e.x, e.y + vy / n, r, creature, lv)) { e.y += vy / n; moved += Math.abs(vy / n); }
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
    const stations = (kind) => {
      const out = [];
      for (const [i, b] of builds) {
        if (b.k === kind || b.top?.k === kind) out.push({ i, lv: 0, x: (i % W) + 0.5, y: Math.floor(i / W) + 0.5 });
        if (b.levels) for (const [lv, l] of Object.entries(b.levels)) if (l.top?.k === kind) out.push({ i, lv: +lv, x: (i % W) + 0.5, y: Math.floor(i / W) + 0.5 });
      }
      return out;
    };
    const nearStation = (e, kind, d) => stations(kind).some((s) => dist(s, e) < d);
    const fires = () => stations('fire');
    // ---- Items you can name and put to work: their state decides what can be done with them ----
    const ITEM_KINDS = { post: ['🗼', 'Guard post', 'guard'], bed: ['🛏️', 'Bed', null], chest: ['📦', 'Chest', null], vault: ['🏛️', 'Storehouse', null], cook: ['🍲', 'Cooking station', 'cook'], bench: ['🛠️', 'Workbench', null], plot: ['🌱', 'Planter', 'farmer'] };
    const NAME_PRE = ['', 'Gate watch', 'North tower', 'Beach post', 'Back door', 'Lookout', 'Home', 'Kitchen', 'Store', 'Farm'];
    const CHEST_TYPES = ['materials', 'food', 'tools'];
    const typeOf = (k) => (ITEMS[k]?.food || ITEMS[k]?.heal ? 'food' : TOOLS.includes(k) ? 'tools' : 'materials');
    const chestFree = (c) => !Object.values(c.inv || {}).some((n) => n > 0);
    const chestTakes = (c, t) => c.k === 'vault' || c.type === t || (!c.type && chestFree(c)); // a chest holds one kind of thing; an empty one takes up the first kind put in
    const SHIFTS = ['both', 'day', 'night'], SHIFT_TXT = { both: 'day and night', day: 'day only', night: 'night only' }, RADS = [6, 10, 14];
    const pieceOf = (s, kind) => { const b = builds.get(s.i), ld = s.lv ? b?.levels?.[s.lv] : b; return ld?.top?.k === kind ? ld.top : ld?.k === kind ? ld : null; };
    let itemC = null; // one scan of the buildings per tick is shared by every bot
    const items = (kind) => {
      if (!itemC || itemC.t !== time || itemC.rev !== buildRev || itemC.size !== builds.size) itemC = { t: time, rev: buildRev, size: builds.size, by: {} };
      return itemC.by[kind] || (itemC.by[kind] = stations(kind).map((s) => ({ ...s, kind, pc: pieceOf(s, kind) })).filter((s) => s.pc));
    };
    const nameOf = (s) => s.pc.name || `${ITEM_KINDS[s.kind][1]} ${items(s.kind).findIndex((o) => o.i === s.i && o.lv === s.lv) + 1}`;
    const shiftNow = () => (isNight() ? 'night' : 'day');
    const onShift = (pc) => !pc.sh || pc.sh === 'both' || pc.sh === shiftNow();
    const overlapSh = (a = 'both', b = 'both') => a === 'both' || b === 'both' || a === b;
    const groupOf = (kind) => (kind === 'bed' ? 'bed' : 'work');
    const farmOf = (s) => { // planters touching, or one empty block apart in a line, form one farm
      const all = items('plot').filter((q) => q.lv === s.lv), seen = new Set([s]), todo = [s];
      while (todo.length) { const c = todo.pop(); for (const q of all) { if (seen.has(q)) continue; const dx = Math.abs((q.i % W) - (c.i % W)), dy = Math.abs(Math.floor(q.i / W) - Math.floor(c.i / W)); if (Math.max(dx, dy) <= 1 || ((dx === 0 || dy === 0) && dx + dy === 2)) { seen.add(q); todo.push(q); } } }
      return [...seen];
    };
    const plotW = (s) => farmOf(s).map((q) => q.pc.w).find(Boolean);
    const mineOf = (key, kind) => items(kind).filter((s) => (kind === 'plot' ? plotW(s) : s.pc.w) === key);
    const postNow = (e) => mineOf(e.key, 'post').find((s) => onShift(s.pc)) || null;
    function busyAt(key, exclPc, shift, group) {
      const skip = new Set(exclPc ? [exclPc] : []);
      const me = exclPc && items('plot').find((z) => z.pc === exclPc); if (me) for (const q of farmOf(me)) skip.add(q.pc); // is this bot already doing something at the same time?
      for (const kind of Object.keys(ITEM_KINDS)) if (groupOf(kind) === group) for (const s of items(kind)) if (!skip.has(s.pc) && s.pc.w === key && overlapSh(s.pc.sh, shift)) return s;
      return null;
    }
    function refreshHomed(key) {
      const b = heroes.get(key); if (!b) return;
      const mine = Object.keys(ITEM_KINDS).flatMap((k) => k === 'bed' || k === 'chest' ? [] : mineOf(key, k));
      if (mine.length) { b.home = { x: mine[0].x, y: mine[0].y }; b.homed = true; b.job = null; b.follow = null; } else if (b.homed && b.autoHome) { b.homed = false; }
      b.autoHome = mine.length > 0;
    }
    function assignTo(s, key) {
      for (const q of s.kind === 'plot' ? farmOf(s) : [s]) {
        const old = q.pc.w; q.pc.w = key || undefined;
        if (old) { forgetPost(old, q); refreshHomed(old); }
        if (key) { rememberPost(key, q); refreshHomed(key); }
      }
    }
    // A guard remembers its post: if it is destroyed and built again, it is his again.
    function rememberPost(key, s) {
      if (s.kind !== 'post' || !clan[key]) return;
      const c = clan[key], list = (c.posts = (c.posts || []).filter((m) => !(m.i === s.i && m.lv === s.lv)));
      list.push({ i: s.i, lv: s.lv, name: s.pc.name, sh: s.pc.sh, rad: s.pc.rad, tier: s.pc.tier });
    }
    function forgetPost(key, s) { if (s.kind === 'post' && clan[key]?.posts) clan[key].posts = clan[key].posts.filter((m) => !(m.i === s.i && m.lv === s.lv)); }
    function reclaimPosts() {
      for (const [key, c] of Object.entries(clan)) for (const m of c.posts || []) {
        const s = items('post').find((q) => q.i === m.i && q.lv === m.lv);
        if (s && !s.pc.w && heroes.get(key)) { Object.assign(s.pc, { name: m.name, sh: m.sh, rad: m.rad, tier: m.tier }); assignTo(s, key); hub.tellAll(`${heroes.get(key).p.label} is back on its rebuilt post`); }
      }
    }
    const cyc = (arr, cur, d) => arr[(Math.max(0, arr.indexOf(cur)) + d + arr.length) % arr.length];
    const itemRef = (ref) => (ref && ITEM_KINDS[ref.kind] ? items(ref.kind).find((x) => x.i === ref.i && x.lv === (ref.lv || 0)) : null);
    function itemLooked(e, yaw) {
      let best = null, bd = 1e9;
      for (const kind of Object.keys(ITEM_KINDS)) for (const s of items(kind)) {
        const dx = s.x - e.x, dy = s.y - e.y, d = Math.hypot(dx, dy);
        if (d > 3.5 || d < 0.2 || s.lv !== (e.lv || 0)) continue;
        if (d > 0.6 && (dx * Math.cos(yaw) + dy * Math.sin(yaw)) / d < 0.86) continue; // only what you are facing
        if (d < bd) { bd = d; best = { i: s.i, lv: s.lv, kind }; }
      }
      return best;
    }
    // Things you work with by pressing USE while facing them: well, fire, cooking station, planter.
    const TOUCH = { well: 'DRINK', fire: 'COOK', cook: 'COOK', plot: 'WATER', bench: 'CRAFT' };
    function stationLooked(e, yaw) {
      let best = null, bd = 1e9;
      for (const kind of Object.keys(TOUCH)) for (const s of items(kind)) {
        const dx = s.x - e.x, dy = s.y - e.y, d = Math.hypot(dx, dy);
        if (d > (kind === 'bench' ? 2.5 : 3) || d < 0.2 || s.lv !== (e.lv || 0)) continue;
        if (d > 0.6 && (dx * Math.cos(yaw) + dy * Math.sin(yaw)) / d < 0.86) continue;
        if (d < bd) { bd = d; best = { i: s.i, lv: s.lv, kind, pc: s.pc }; }
      }
      if (best) best.label = best.kind === 'plot' ? (best.pc.g >= 1 ? 'PICK' : 'WATER') : best.kind === 'well' ? 'DRINK' : 'COOK';
      return best;
    }
    function touch(e, list) { // USE on what you face: drink at a well, cook at a fire or station, water or pick a planter
      if (mobs.some((m) => m.kind !== 'deer' && dist(m, e) - m.r < 2)) return false;
      const t = stationLooked(e, e.aim || 0); if (!t) return false;
      if (t.kind === 'bench') return false; // the pad opens the craft list
      e.cool = 0.6;
      if (t.kind === 'well') { if ((e.thirst ?? MAXTHIRST) >= MAXTHIRST - 0.5) float(e.x, e.y - 0.7, 'Not thirsty', '#9aa0c3'); else { e.thirst = MAXTHIRST; float(e.x, e.y - 0.7, '💧 Refreshed', '#4cc9f0'); } return true; }
      if (t.kind === 'plot') {
        if (t.pc.g >= 1) harvest(e, t.i, list);
        else if (t.pc.wet > time) float(e.x, e.y - 0.7, 'Already watered', '#9aa0c3');
        else { t.pc.wet = time + 90; buildRev++; float((t.i % W) + 0.5, Math.floor(t.i / W) + 0.2, '💧', '#4cc9f0'); }
        return true;
      }
      if ((e.inv.meat || 0) <= 0) { float(e.x, e.y - 0.7, 'No raw meat', '#9aa0c3'); return true; }
      e.inv.meat--; if (!e.inv.meat) delete e.inv.meat; give(e, 'cooked', 1); float(e.x, e.y - 0.7, '🍖 cooked', '#d6ffe9'); return true;
    }
    const cardSeen = new Map(); // an item whose card is open is not handed out by the bots meanwhile
    const pickFrom = new Map(); // the bot the picker last stopped on, so left/right keep moving even when that bot is busy elsewhere
    const seen = (s) => cardSeen.get(s.i + ':' + s.lv) > time - 3;
    function itemCard(ref, p0) {
      const s = itemRef(ref); if (!s) return null;
      cardSeen.set(s.i + ':' + s.lv, time);
      const pc = s.pc, kind = ref.kind, ww = kind === 'plot' ? plotW(s) : pc.w, w = ww ? heroes.get(ww) : null, rows = [{ k: 'name', label: 'Name', val: nameOf(s) }];
      const wl = { post: 'Guard / archer', cook: 'Cook', plot: 'Farmer', bed: 'Belongs to' }[kind];
      if (wl) rows.push({ k: 'w', label: wl, val: w ? w.p.label : kind === 'bed' ? 'first come' : 'none' });
      if (kind === 'post') rows.push({ k: 'sh', label: 'Manned', val: SHIFT_TXT[pc.sh || 'both'] }, { k: 'rad', label: 'Watch radius', val: (pc.rad || 10) + ' tiles' + (pc.tier === 2 ? ' +4' : '') }, { k: 'up', label: 'Upgrade', val: pc.tier === 2 ? 'watchtower' : `10🪵 10🪨 (have ${haveMat(heroOf(p0), 'wood')}🪵 ${haveMat(heroOf(p0), 'stone')}🪨)` });
      if (kind === 'chest') rows.push({ k: 'takes', label: 'Holds', val: pc.type || 'first thing put in' }, { k: 'open', label: 'Who can open', val: pc.open === 'me' ? 'owner only' : 'everyone' });
      if (kind === 'bench') rows.push({ k: 'rep', label: 'Guards repair armour', val: pc.rep === false ? 'no' : 'yes' });
      if (kind === 'plot') rows.push({ k: 'crop', label: 'Grows', val: pc.crop === 'berry' ? 'berries' : 'vegetables' });
      if (kind === 'bed') rows.push({ k: 'resp', label: 'Respawn here', val: [...heroes.values()].some((h) => !h.p.bot && h.bed === s.i) ? 'someone spawns here' : 'no' });
      let note = '';
      if (kind === 'post') note = !w ? 'Empty: nobody is watching here' : w.dead > 0 ? w.p.label + ' is down' : onShift(pc) ? w.p.label + ' is on watch' : w.p.label + ' is off shift';
      else if (kind === 'chest') note = Object.entries(pc.inv || {}).filter(([, n]) => n > 0).map(([k, n]) => n + ITEMS[k].icon).join(' ') || 'Empty';
      else if (kind === 'plot') note = pc.g >= 1 ? 'Ripe' : 'Growing';
      else if (kind === 'bed') note = (w ? w.p.label + (w.sleeping ? ' is asleep here' : ' sleeps here') : 'Unclaimed: a bot without a bed will take it at dusk') + (sheltered(s) ? '' : ' · open to the weather');
      else if (kind === 'bench') note = `In stock: ${stock.metal || 0} metal, ${stock.fiber || 0} fibre`;
      else if (kind === 'cook') note = (w ? w.p.label + ' cooks here' : 'No cook') + ' · raw meat in chests: ' + chests().reduce((n, [, c]) => n + (c.inv?.meat || 0), 0);
      return { kind, icon: ITEM_KINDS[kind][0], title: nameOf(s), type: ITEM_KINDS[kind][1], hp: Math.round(pc.hp || 0), rows, note };
    }
    function workerKeys(kind, s) {
      const need = ITEM_KINDS[kind][2];
      return [null, ...[...heroes.values()].filter((h) => h.p.bot && !h.banished && (!need || h.role === need || (kind === 'post' && s.pc.tier === 2 && h.role === 'hunter'))).sort((a, b) => (a.key < b.key ? -1 : 1)).map((h) => h.key)]; // a fixed order, so left/right always reach every bot
    }
    const canEdit = (p, s) => { const e = heroOf(p), own = builds.get(s.i)?.own; return !!e && (!own || own === e.key || isHost(e)); };
    // What the clan has of a material: the shared stock the bots carry, your own bag, and every chest.
    const chestSum = (k) => chests().reduce((n, [, c]) => n + (c.inv?.[k] || 0), 0);
    const haveMat = (e, k) => (stock[k] || 0) + (e?.inv?.[k] || 0) + chestSum(k);
    function takeMat(e, k, n) { // stock first, then your bag, then the chests
      const a = Math.min(n, stock[k] || 0); if (a) { stock[k] -= a; if (!stock[k]) delete stock[k]; n -= a; }
      const b = Math.min(n, e?.inv?.[k] || 0); if (b) { e.inv[k] -= b; if (!e.inv[k]) delete e.inv[k]; n -= b; }
      for (const [, c] of chests()) { if (n <= 0) break; const t = Math.min(n, c.inv?.[k] || 0); if (t) { c.inv[k] -= t; if (!c.inv[k]) delete c.inv[k]; n -= t; } }
    }
    function stockInfo() { const out = { stock: { ...stock }, chests: {} }; for (const [, c] of chests()) for (const [k, n] of Object.entries(c.inv || {})) if (n > 0) out.chests[k] = (out.chests[k] || 0) + n; return out; }
    function itemRename(p, ref, key) { // typing on the laptop keyboard names the item
      const q = itemRef(ref); if (!q || !canEdit(p, q)) return;
      const cur = q.pc.name || ''; q.pc.name = key === 'Backspace' ? cur.slice(0, -1) : (cur + key).slice(0, 18); buildRev++;
    }
    function itemAdjust(p, ref, row, d) { // returns { conflict } if the choice needs TRANSFER HERE; otherwise it is saved at once
      const s = itemRef(ref); if (!s) return {};
      const pc = s.pc, kind = ref.kind;
      if (!canEdit(p, s)) { hub.tell(p.id, 'Only its owner or the host can change this'); return {}; }
      if (row === 'name') pc.name = cyc(NAME_PRE, pc.name || '', d);
      else if (row === 'rad') pc.rad = cyc(RADS, pc.rad || 10, d);
      else if (row === 'takes') { if (!chestFree(pc)) { hub.tell(p.id, 'Empty the chest before changing what it holds'); return {}; } pc.type = cyc(CHEST_TYPES, pc.type || 'materials', d); }
      else if (row === 'open') { pc.open = pc.open === 'me' ? 'all' : 'me'; pc.ok = pc.open === 'me' ? heroOf(p).key : undefined; }
      else if (row === 'rep') pc.rep = pc.rep === false;
      else if (row === 'resp') { const e = heroOf(p); e.bed = e.bed === s.i ? null : s.i; hub.tell(p.id, e.bed === s.i ? 'You will wake up in this bed' : 'Bed no longer your spawn'); }
      else if (row === 'crop') { if ((pc.g || 0) > 0 && (pc.g || 0) < 1) { hub.tell(p.id, 'Growing: wait until it is picked'); return {}; } pc.crop = pc.crop === 'berry' ? 'veg' : 'berry'; }
      else if (row === 'up') {
        if (pc.tier === 2) return {};
        const me = heroOf(p);
        if (haveMat(me, 'wood') < 10 || haveMat(me, 'stone') < 10) { hub.tell(p.id, `Upgrading needs 10 wood and 10 stone (clan stock, your bag and chests together have ${haveMat(me, 'wood')} wood, ${haveMat(me, 'stone')} stone)`); return {}; }
        takeMat(me, 'wood', 10); takeMat(me, 'stone', 10);
        pc.tier = 2; hub.tell(p.id, 'Upgraded to a watchtower: longer reach, and an archer can stand here');
      }
      else if (row === 'sh') {
        const nx = cyc(SHIFTS, pc.sh || 'both', d), clash = pc.w && busyAt(pc.w, pc, nx, 'work');
        if (clash) { hub.tell(p.id, `${heroes.get(pc.w).p.label} is also on ${nameOf(clash)} then`); return {}; }
        pc.sh = nx;
      } else if (row === 'w') {
        const keys = workerKeys(kind, s), pf = pickFrom.get(p.id + ':' + s.i + ':' + s.lv), from = pf && pf.t > time - 10 ? pf.key : ((kind === 'plot' ? plotW(s) : pc.w) || null), key = cyc(keys, from, d);
        pickFrom.set(p.id + ':' + s.i + ':' + s.lv, { key, t: time });
        if (key) {
          const clash = busyAt(key, pc, kind === 'bed' ? 'both' : pc.sh || 'both', groupOf(kind));
          if (clash) return { conflict: { key, label: heroes.get(key).p.label, at: nameOf(clash), when: SHIFT_TXT[clash.pc.sh || 'both'] } };
        }
        assignTo(s, key);
      }
      if (kind === 'post' && pc.w) rememberPost(pc.w, s);
      if (kind === 'plot' && row === 'crop') for (const q of farmOf(s)) q.pc.crop = pc.crop;
      buildRev++; save(); return {};
    }
    function itemTransfer(p, ref, key) {
      const s = itemRef(ref); if (!s || !key || !heroes.get(key)) return false;
      const kind = ref.kind;
      for (let c; (c = busyAt(key, s.pc, kind === 'bed' ? 'both' : s.pc.sh || 'both', groupOf(kind)));) { hub.tell(p.id, `${heroes.get(key).p.label} moved from ${nameOf(c)}`); assignTo(c, null); }
      assignTo(s, key); buildRev++; save(); return true;
    }
    // A cooking station cooks like a fire does; a stew needs the station itself.
    const nearKind = (e, kind, d) => (kind === 'fire' ? nearStation(e, 'fire', d) || nearStation(e, 'cook', d) : nearStation(e, kind, d));
    const nearFire = (e, d) => nearStation(e, 'fire', d);
    function nearWater(e, d) {
      if (nearStation(e, 'well', d)) return true;
      const r = Math.ceil(d);
      for (let ty = Math.floor(e.y - r); ty <= Math.floor(e.y + r); ty++)
        for (let tx = Math.floor(e.x - r); tx <= Math.floor(e.x + r); tx++)
          if (inMap(tx, ty) && terrain[idx(tx, ty)] === WATER && Math.hypot(tx + 0.5 - e.x, ty + 0.5 - e.y) < d) return true;
      return false;
    }
    function bedAt(e) {
      for (const s of stations('bed')) if (dist(s, e) < 1.5) return s.i;
      return null;
    }
    const sheltered = (e) => {
      if (e.i != null) { const b = builds.get(e.i); return !!(b?.levels && Object.values(b.levels).some((lv) => lv.k === 'roof' || lv.k === 'floor')); }
      const b = builds.get(idx(Math.floor(e.x), Math.floor(e.y)));
      return !!(b?.levels && Object.values(b.levels).some((lv) => lv.k === 'roof' || lv.k === 'floor'));
    };

    // ---- Day and night ----
    const dayNum = () => Math.floor(time / DAY) + 1;
    const clock = () => time % DAY;
    const isNight = () => clock() >= 290 && clock() < 405;
    const duskNow = () => clock() >= 250 && clock() < 290; // the last stretch of day: the non-fighters go home
    function darkness() {
      const c = clock();
      const base = c < 270 ? 0 : c < 300 ? ((c - 270) / 30) * 0.86 : c < 400 ? 0.86 : (1 - (c - 400) / 20) * 0.86;
      return Math.min(0.92, base + (weather === 'storm' ? 0.12 : weather === 'rain' ? 0.05 : 0));
    }

    // ---- Heroes (players and bot helpers) ----
    function heroFor(p) {
      const key = p.bot ? p.id : p.acct || p.id;
      let e = heroes.get(key);
      if (!e) {
        const c = !p.bot && chars[key];
        const botIdx = p.bot ? [...heroes.values()].filter((h) => h.p.bot).length : 0;
        e = { key, x: spawn.x, y: spawn.y, lv: 0, hp: MAXHP, food: MAXFOOD - 2, thirst: MAXTHIRST - 1, inv: {}, sel: 'hand', bed: null, dead: 0, sleeping: false,
          role: p.bot ? BOT_ROLES[botIdx % BOT_ROLES.length] : null, gender: null, banished: false, camp: null, preg: 0,
          aim: 0, cool: 0, hurt: 0, swing: 0, think: 0, stairCool: 0, goal: null, job: null, jobAt: 0, skip: new Map(), kitSent: '', useHeld: false };
        if (p.bot) {
          const n = +String(p.id).replace(/\D/g, '') || botIdx + 1;
          const lf = clan[key] || (clan[key] = { n, g: n % 2 ? 'm' : 'f', role: BOT_ROLES[(n - 1) % BOT_ROLES.length], banished: false, camp: null, preg: 0 });
          if (!lf.attr) lf.attr = rollAttr(lf.role);
          if ('grit' in lf.attr) { lf.attr.end = lf.attr.grit; delete lf.attr.grit; }
          for (const k of ATTRS) if (lf.attr[k] === undefined) lf.attr[k] = Kit.clamp(Math.round(Math.random() * 4), 0, ATTR_CAP);
          if (!lf.ptsDays) lf.ptsDays = Array(lf.pts ?? 2).fill(dayNum());
          Object.assign(e, { homed: !!lf.homed, autoHome: !!lf.autoHome, kidUntil: lf.kid || 0, stay: !!lf.stay, follow: lf.follow || null, home: lf.home || null, role: lf.role, gender: lf.g, banished: !!lf.banished, camp: lf.camp || null, preg: lf.preg || 0 });
          if (lf.inv) e.inv = { ...lf.inv };
        }
        if (c) {
          Object.assign(e, { x: c.x, y: c.y, lv: c.lv || 0, boat: !!c.boat, hp: c.hp, food: c.food, thirst: c.thirst ?? MAXTHIRST - 1, inv: { ...c.inv }, sel: c.sel || 'hand', pins: c.pins || [], bed: c.bed ?? null });
          if (c.dead || e.hp <= 0) respawn(e);
          sailing = !!e.boat; const stuck = blockedAt(e.x, e.y, false); sailing = false;
          if (stuck) { e.boat = false; Object.assign(e, freeNear(e.x, e.y)); }
        } else if (p.bot) {
          const lead = e.banished && e.camp ? e.camp : [...heroes.values()].find((h) => !h.p.bot) || spawn;
          Object.assign(e, freeNear(lead.x + Kit.rand(-1.5, 1.5), lead.y + Kit.rand(-1.5, 1.5)));
        } else Object.assign(e, freeNear(spawn.x + Kit.rand(-1.5, 1.5), spawn.y + Kit.rand(-1.5, 1.5)));
        heroes.set(key, e);
        if (!p.bot) hub.tell(p.id, c ? `Welcome back, ${p.label}` : `Welcome to the island, ${p.label}`);
      }
      e.p = p;
      return e;
    }
    const isBanned = (p) => !p.bot && !!banned[p.acct || p.id];
    const present = () => hub.roster().filter((p) => p.connected && !isBanned(p)).map(heroFor);
    const alive = (list) => list.filter((e) => e.dead <= 0);
    const humansOf = (list) => list.filter((e) => !e.p.bot);

    function respawn(e) {
      const bed = e.bed != null && (builds.get(e.bed)?.k === 'bed' || builds.get(e.bed)?.top?.k === 'bed') ? { x: (e.bed % W) + 0.5, y: Math.floor(e.bed / W) + 0.5 } : null;
      if (e.bed != null && !bed) e.bed = null;
      Object.assign(e, freeNear((bed || spawn).x, (bed || spawn).y), { lv: 0, boat: false, hp: MAXHP, food: Math.max(e.food, 6), thirst: Math.max(e.thirst ?? MAXTHIRST, 6), sleeping: false, dead: 0, hurt: 1.5 });
    }
    function hurt(e, n) {
      if (e.hurt > 0 || e.dead > 0) return;
      if ((e.inv?.armor || 0) > 0) { e.arm = (e.arm ?? 20) - 1; if (e.arm <= 0) { e.inv.armor--; e.arm = 20; float(e.x, e.y - 1, '🛡️ broke', '#ff9f6b'); } n = n >= 2 ? n - 1 : (Math.random() < 0.5 ? 0 : 1); if (n <= 0) { e.hurt = 0.4; float(e.x, e.y - 0.6, '🛡️', '#cfd3de'); return; } }
      e.hp -= n; e.hurt = 0.7;
      float(e.x, e.y - 0.6, `-${n}`, '#ff6b6b');
      if (e.hp <= 0) die(e);
    }
    function die(e) {
      e.hp = 0; e.dead = e.p.bot ? 8 : 6;
      if (e.p.bot) { e.onPost = false; e.fly = 0; }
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
    // At nightfall the bots store what they are carrying in a nearby chest, or hand it to you if there is no chest.
    function handOver(list) {
      const to = humansOf(list).find((h) => h.p.id === hub.hostId) || humansOf(list)[0];
      if (!to) return;
      const got = Object.entries(stock).filter(([, n]) => n > 0);
      if (!got.length) return;
      const allChests = chests();
      if (allChests.length) {
        const [, chest] = allChests.reduce((best, cur) => (dist(centreOf(cur[0]), to) < dist(centreOf(best[0]), to) ? cur : best));
        for (const [k, n] of got) chest.inv[k] = (chest.inv[k] || 0) + n;
        stock = {};
        const what = got.map(([k, n]) => `${n}${ITEMS[k].icon}`).join(' ');
        float(to.x, to.y - 1, `Bots stored: ${what}`, '#d6ffe9');
        hub.tell(to.p.id, `Your bots stored ${what} in a chest`);
        return;
      }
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

    // Each bot works for one player (shared out evenly); a banished bot works for nobody.
    const botOwner = (e, list) => {
      if (e.banished) return null;
      const hs = humansOf(list).sort((a, b) => (a.key < b.key ? -1 : 1));
      return hs.length ? hs[(clan[e.key]?.n || 0) % hs.length] : null;
    };
    const isHost = (e) => e.p.id === hub.hostId;
    const nameOfKey = (k) => chars[k]?.name || [...heroes.values()].find((h) => h.key === k)?.p.label || 'another player';
    function canTouch(e, i) { // buildings belong to whoever put them down; the host may touch anything
      const o = builds.get(i)?.own;
      if (!o || o === e.key || isHost(e)) return true;
      hub.tell(e.p.id, `That belongs to ${nameOfKey(o)}`);
      return false;
    }

    // Half of what bots collect goes to the host, half into the bots' own stock (which they build with).
    function share(e, got, list) {
      if (e.role === 'hunter' && !e.banished) { for (const [k, n] of got) stock[k] = Math.min(botCap(), (stock[k] || 0) + n); return; } // a hunter's catch goes to the clan, ready for the chest
      const lck = clan[e.key]?.attr?.lck || 0; if (lck && Math.random() < lck * 0.04) got = got.map(([k, n]) => [k, n * 2]); // luck: a double haul now and then
      if (e.banished) { for (const [k, n] of got) give(e, k, n); return; } // a camp bot keeps what it finds
      const to = botOwner(e, list);
      for (const [k, n] of got) for (let u = 0; u < n; u++) {
        hostTurn[k] = !hostTurn[k];
        if (hostTurn[k] && to) give(to, k, 1); else if ((stock[k] || 0) < botCap()) stock[k] = (stock[k] || 0) + 1;
      }
    }

    // ---- Using what you hold ----
    function aimTile(e, d) { return { x: Math.floor(e.x + Math.cos(e.aim) * d), y: Math.floor(e.y + Math.sin(e.aim) * d) }; }
    // Whole buildings: placing one outlines all its pieces and the builders put them up. The pieces are ordinary pieces.
    const BLUEPRINTS = {
      storehouse: { w: 2, h: 2, role: null, walls: false, door: [-1, -1], parts: [['vault', 0, 0], ['vaultpart', 1, 0], ['vaultpart', 0, 1], ['vaultpart', 1, 1]] },
      farmlounge: { w: 4, h: 3, role: 'farmer', door: [1, 2], parts: [['bed', 0, 0], ['bed', 1, 0], ['bed', 2, 0], ['chest', 3, 0]] },
      minelounge: { w: 4, h: 3, role: 'miner', door: [1, 2], parts: [['bed', 0, 0], ['bed', 1, 0], ['bed', 2, 0], ['chest', 3, 0]] },
      hut: { w: 5, h: 5, role: null, door: [2, 4], parts: [['cook', 0, 0], ['post', 4, 0], ['well', 4, 1], ['bed', 0, 2], ['bed', 0, 3], ['bed', 1, 3]] },
    };
    const bpRot = (e) => (sideFacing(e) - 2) & 3; // quarter-turns so that the door faces you
    function bpOf(k, r = 0) {
      let b = { ...BLUEPRINTS[k], doorSide: 2, rot: 0 };
      for (let n = 0; n < r; n++) { const h = b.h; b = { ...b, w: b.h, h: b.w, door: [h - 1 - b.door[1], b.door[0]], doorSide: (b.doorSide + 1) & 3, parts: b.parts.map(([pk, x, y]) => [pk, h - 1 - y, x]), rot: n + 1 }; }
      return b;
    }
    let lounges = []; // where the role buildings stand: their beds belong to that role
    const roleOfBed = (s) => lounges.find((l) => s.x >= l.x && s.x < l.x + l.w && s.y >= l.y && s.y < l.y + l.h)?.role || null;
    function blueprintEntries(k, x0, y0, own, r = 0) {
      const b = bpOf(k, r), out = [], land = (lx, ly) => terrain[idx(x0 + lx, y0 + ly)] !== WATER;
      for (let ly = 0; ly < b.h; ly++) for (let lx = 0; lx < b.w; lx++) if (land(lx, ly) && k !== 'storehouse') out.push([x0 + lx, y0 + ly, 'base', 1, undefined, 0, 0, own]);
      if (b.walls !== false) for (let ly = 0; ly < b.h; ly++) for (let lx = 0; lx < b.w; lx++) if (land(lx, ly)) {
        for (const side of [ly === 0 ? 0 : -1, lx === b.w - 1 ? 1 : -1, ly === b.h - 1 ? 2 : -1, lx === 0 ? 3 : -1]) if (side >= 0) out.push([x0 + lx, y0 + ly, side === b.doorSide && lx === b.door[0] && ly === b.door[1] ? 'door' : 'wall', 1, side, 0, 0, own]);
      }
      for (const [pk, lx, ly] of b.parts) if (land(lx, ly)) out.push([x0 + lx, y0 + ly, pk, 1, 4, 0, (2 + b.rot) & 3, own]);
      return out;
    }
    function blueprintWhy(k, x0, y0, r = 0) {
      const b = bpOf(k, r), plan = housePlan();
      if (!inMap(x0, y0) || !inMap(x0 + b.w - 1, y0 + b.h - 1)) return 'It must fit on the island';
      if (k === 'storehouse') { // like a chest: it stands on foundations, all four blocks of it
        for (let ly = 0; ly < 2; ly++) for (let lx = 0; lx < 2; lx++) {
          const i = idx(x0 + lx, y0 + ly);
          if (!isBaseAt(i) && !plan.some((q) => q.i === i && q.slot === 'base')) return 'Needs a foundation under all four blocks';
          if (builds.get(i)?.top || plan.some((q) => q.i === i && !q.lv && q.slot === 'top')) return 'Something is already there';
        }
        return '';
      }
      let landN = 0;
      for (let ly = 0; ly < b.h; ly++) for (let lx = 0; lx < b.w; lx++) {
        const i = idx(x0 + lx, y0 + ly);
        if (terrain[i] !== WATER) landN++;
        if (builds.has(i) || plan.some((q) => q.i === i)) return 'Something is already there';
      }
      if (landN < b.w * b.h * 0.7 || (k === 'storehouse' && landN < 4)) return 'Too much water';
      const cx = x0 + b.w / 2, cy = y0 + b.h / 2;
      if (k === 'farmlounge' && !plan.some((q) => q.k === 'plot' && Math.hypot(q.x + 0.5 - cx, q.y + 0.5 - cy) <= 10)) return 'Needs a planter within 10 blocks';
      if (k === 'hut') {
        let near = false;
        for (let y = y0 - 3; y <= y0 + b.h + 2 && !near; y++) for (let x = x0 - 3; x <= x0 + b.w + 2; x++) if (inMap(x, y) && terrain[idx(x, y)] === WATER) { near = true; break; }
        if (!near) return 'Needs water within 3 blocks';
      }
      return '';
    }
    function placeBlueprint(p, x0, y0, k) {
      const r = bpRot(heroOf(p)), why = blueprintWhy(k, x0, y0, r), say = (m) => hub.tell(p.id, m);
      if (why) return say(why);
      const b = bpOf(k, r), entries = blueprintEntries(k, x0, y0, p.acct || p.id, r);
      custom = [...housePlan().map(toArr), ...entries]; replan();
      if (b.parts.some(([pk]) => pk === 'bed')) lounges.push({ x: x0, y: y0, w: b.w, h: b.h, role: b.role });
      for (const h of heroes.values()) h.job = null;
      say(`${BUILD[k].name} outlined. The builders will put it up.`); save();
    }
    const foundationCells = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
    // Stairs climb the way you face; chests, ovens and benches turn their front to you.
    const FACE_YOU = new Set(['chest', 'cook', 'bench']);
    const facingDir = (k, e) => { const h = Math.round((e.aim || 0) / (Math.PI / 2)) & 3; return FACE_YOU.has(k) ? (h + 1) & 3 : (h + 3) & 3; };
    const sideFacing = (e) => { const c = Math.cos(e.aim), sn = Math.sin(e.aim); return Math.abs(c) > Math.abs(sn) ? (c > 0 ? 3 : 1) : (sn > 0 ? 0 : 2); }; // the edge facing you
    const isBaseAt = (i) => { const b = builds.get(i); return !!b && BUILD[b.k].slot === 'base'; };
    function hasWallBelow(i, lv) {
      if (lv <= 0 || !isBaseAt(i)) return false;
      const below = levelData(builds.get(i), lv - 1);
      if (!below) return false;
      if (Object.values(below.edges || {}).some((e) => e.k === 'wall' || e.k === 'stonewall' || e.k === 'door')) return true;
      const x = i % W, y = Math.floor(i / W);
      return [0, 1, 2, 3].some((sd) => {
        const nx = x + SIDE_DX[sd], ny = y + SIDE_DY[sd];
        return inMap(nx, ny) && !!levelData(builds.get(idx(nx, ny)), lv - 1)?.edges?.[(sd + 2) % 4];
      });
    }
    // A floor at lv > 0 must be supported by a wall on its own tile below or an adjacent floor at lv that traces to a wall.
    function hasSupport(i, lv) {
      if (lv <= 0 || !isBaseAt(i)) return false;
      if (hasWallBelow(i, lv)) return true;
      const seen = new Set([i]), q = [i];
      for (let h = 0; h < q.length && q.length < 256; h++) {
        const cur = q[h], x = cur % W, y = Math.floor(cur / W);
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (!inMap(nx, ny)) continue;
          const n = idx(nx, ny);
          if (seen.has(n) || !hasFloorAt(n, lv)) continue;
          if (hasWallBelow(n, lv)) return true;
          seen.add(n); q.push(n);
        }
      }
      return false;
    }
    function whyNot(i, k, side, lv = 0) { // '' when this piece can be built here now
      const slot = BUILD[k].slot, on = builds.get(i);
      if (terrain[i] === WATER) return "You can't build on water";
      if (slot === 'base') return on ? 'Something is already there' : nodeT[i] ? 'Clear that first' : '';
      if (!isBaseAt(i)) return 'Build a base here first';
      if (slot === 'floor' || slot === 'roof') {
        if (lv < 1 || lv > MAX_LV) return `Floors must be between level 1 and ${MAX_LV}`;
        if (on.levels?.[lv]) return 'A floor or roof is already at that level';
        if (!hasSupport(i, lv)) return 'Needs a supporting wall below (or an attached wall-supported floor)';
        return '';
      }
      if (lv > 0 && !hasFloorAt(i, lv)) return 'Build a floor at this level first';
      const ld = levelData(on, lv);
      if (slot === 'top') return ld?.top ? 'Something is already there' : '';
      const cur = ld?.edges?.[side], nx = (i % W) + SIDE_DX[side], ny = Math.floor(i / W) + SIDE_DY[side];
      const opp = inMap(nx, ny) ? levelData(builds.get(idx(nx, ny)), lv)?.edges?.[(side + 2) % 4] : null;
      if (cur) return cur.k === k && STACKS[k] && (cur.n || 1) < TALL ? '' : 'That edge is taken';
      return opp ? 'That edge is taken' : '';
    }
    function ghost(e) {
      const t = aimTile(e, 1.3), k = e.sel;
      if (!inMap(t.x, t.y) || !BUILD[k]) return null;
      if (BUILD[k].slot === 'blueprint') { const r = bpRot(e), b = bpOf(k, r), x0 = t.x - (b.w >> 1), y0 = t.y - (b.h >> 1), why = blueprintWhy(k, x0, y0, r); return { x: x0, y: y0, i: inMap(x0, y0) ? idx(x0, y0) : 0, k, slot: 'blueprint', side: 4, lv: 0, dir: 0, footprint: null, ok: !why, why, level: 0, w: b.w, h: b.h }; }
      const i = idx(t.x, t.y), slot = BUILD[k].slot, side = slot === 'edge' ? sideFacing(e) : 4;
      const lv = (slot === 'floor' || slot === 'roof') ? Math.max(1, e.lv || 0) : (e.lv || 0);
      let why = '';
      let footprint = slot === 'base' ? foundationCells(t.x, t.y).map(([x, y]) => inMap(x, y) ? idx(x, y) : -1) : null;
      if (footprint) {
        if (isBaseAt(i)) why = 'A foundation is already there';
        else if (builds.get(i)) why = 'Something is already there';
        else {
          const toFill = [];
          for (const tile of footprint) {
            if (tile < 0) { why = "The four foundation tiles must fit on the island"; break; }
            if (builds.get(tile)?.k === k) continue; // allow filling empty holes next to an existing foundation
            why = whyNot(tile, k, side, lv);
            if (why) break;
            toFill.push(tile);
          }
          if (!why && !toFill.length) why = 'A foundation is already there';
          if (!why) footprint = toFill;
        }
      } else why = whyNot(i, k, side, lv);
      if (!why && k === 'fire') for (const o of [...heroes.values(), ...mobs]) {
        const cx = Kit.clamp(o.x, t.x, t.x + 1), cy = Kit.clamp(o.y, t.y, t.y + 1);
        if (Math.hypot(o.x - cx, o.y - cy) < (o.r || R) - 0.02 && (o.dead === undefined || o.dead <= 0) && !o.fly) { why = 'Someone is in the way'; break; }
      }
      const cur = slot === 'edge' ? levelData(builds.get(i), lv)?.edges?.[side] : null;
      return { ...t, i, k, slot, side, lv, dir: facingDir(k, e), footprint, ok: !why, why, level: cur ? cur.n || 1 : 0 };
    }
    function addPiece(i, k, side, whole, lv = 0, dir = 0, own) { // whole: an old-style whole-tile block (from an older plan or save)
      replan();
      const slot = BUILD[k].slot, b = builds.get(i);
      if (whole) { if (b) { b.n = (b.n || 1) + 1; b.hp += BUILD[k].hp; } else builds.set(i, { k, hp: BUILD[k].hp, n: 1 }); }
      else if (slot !== 'base' && !b) return false; // no base there (it was demolished meanwhile)
      else if (slot === 'base') builds.set(i, { k, hp: BUILD[k].hp, n: 1, edges: {}, ...(own ? { own } : {}) });
      else if (slot === 'floor' || slot === 'roof') {
        if (lv < 1 || lv > MAX_LV) return false;
        b.levels = b.levels || {};
        if (!b.levels[lv]) b.levels[lv] = { k, hp: BUILD[k].hp, edges: {} };
      } else {
        const target = lv > 0 ? b.levels?.[lv] : b;
        if (!target) return false;
        if (slot === 'top') { target.top = { k, hp: BUILD[k].hp, dir: dir & 3 }; if (k === 'chest') target.top.inv = {}; if (k === 'plot') target.top.g = 0; }
        else { target.edges = target.edges || {}; const c = target.edges[side]; if (c) { c.n = (c.n || 1) + 1; c.hp += BUILD[k].hp; } else target.edges[side] = { k, hp: BUILD[k].hp, n: 1 }; }
      }
      buildRev++; fireDirty = true; fieldIn = 0;
      for (const h of heroes.values()) if (!h.fly && boxBlocked(h.x, h.y, R, false, h.lv || 0)) Object.assign(h, freeNear(h.x, h.y)); // step out of the way
      return true;
    }
    function addFoundationSet(cells, k, own) {
      if (!cells || !cells.length) return;
      replan();
      const placeOne = (i) => {
        if (!builds.has(i)) builds.set(i, { k, hp: BUILD[k].hp, n: 1, edges: {}, ...(own ? { own } : {}) });
        buildRev++; fireDirty = true; fieldIn = 0;
        for (const h of heroes.values()) if (!h.fly && boxBlocked(h.x, h.y, R, false, h.lv || 0)) Object.assign(h, freeNear(h.x, h.y));
      };
      for (const tile of cells) placeOne(tile); // all four at once, so a save never catches half a foundation
    }
    function use(e, list) {
      const k = e.inv[e.sel] > 0 || e.sel === 'hand' ? e.sel : 'hand', it = ITEMS[k];
      e.sel = k;
      if (k === 'boat') return boatUse(e);
      if (BUILD[k]?.slot === 'blueprint') return;
      if (it.build) {
        const g = ghost(e);
        e.cool = 0.3;
        if (g && !g.ok && g.why) hub.tell(e.p.id, g.why);
        if (!g || !g.ok) return;
        if (g.slot === 'base') addFoundationSet(g.footprint, k, e.key);
        else addPiece(g.i, k, g.side, false, g.lv || 0, g.dir || 0, e.key);
        e.inv[k]--; fireDirty = true; fieldIn = 0;
        if (k === 'bed') { e.bed = g.i; hub.tell(e.p.id, "Bed placed: you'll wake up here"); }
        if (!e.inv[k]) e.sel = 'hand';
        return;
      }
      if ((it.food || it.heal) && !it.dmg) {
        e.cool = 0.6;
        if (it.food && !it.heal && e.food >= MAXFOOD - 0.5 && (!it.thirst || e.thirst >= MAXTHIRST - 0.5)) { float(e.x, e.y - 0.7, 'Full', '#9aa0c3'); return; }
        if (!it.food && e.hp >= MAXHP) { float(e.x, e.y - 0.7, 'Not hurt', '#9aa0c3'); return; }
        e.inv[k]--;
        e.food = Math.min(MAXFOOD, e.food + (it.food || 0)); e.hp = Math.min(MAXHP, e.hp + (it.heal || 0));
        if (it.thirst) e.thirst = Math.min(MAXTHIRST, (e.thirst ?? MAXTHIRST) + it.thirst);
        float(e.x, e.y - 0.7, it.icon, '#fff');
        if (!e.inv[k]) e.sel = 'hand';
        return;
      }
      if (!e.p.bot && !it.build && !(it.dmg > 3) && touch(e, list)) return;
      if (k === 'hand' && nearWater(e, 1.9) && (e.thirst ?? MAXTHIRST) < MAXTHIRST - 0.5) {
        e.cool = 0.5; e.thirst = MAXTHIRST; float(e.x, e.y - 0.7, '💧 Refreshed', '#4cc9f0'); return;
      }
      if (k === 'hand' && bedAt(e) != null) {
        e.cool = 0.5; e.bed = bedAt(e); e.sleeping = !e.sleeping;
        float(e.x, e.y - 0.7, e.sleeping ? '💤 Sleeping' : '☀️ Awake', '#d6ffe9');
        if (e.sleeping && clock() < 255) hub.tell(e.p.id, 'Bed set as spawn. Rest here at dusk/night to skip to morning.');
        else if (e.sleeping) hub.tell(e.p.id, 'Resting in bed (waiting for everyone to sleep to skip night)');
        return;
      }
      swing(e, it, list);
    }
    // The boat: face open water to climb in and sail, face land to step ashore. Water is open to you and land is not while you are in it.
    function boatUse(e) {
      e.cool = 0.7;
      const ahead = [0.9, 1.4, 2, 2.8];
      if (!e.boat) {
        for (const d of ahead) { const t = aimTile(e, d); if (inMap(t.x, t.y) && terrain[idx(t.x, t.y)] === WATER) { e.boat = true; e.x = t.x + 0.5; e.y = t.y + 0.5; e.sleeping = false; float(e.x, e.y - 0.7, '⛵ Sailing', '#9fd8ff'); return; } }
        float(e.x, e.y - 0.7, 'Face the water', '#9aa0c3'); return;
      }
      for (const d of [...ahead, 3.6]) {
        const t = aimTile(e, d);
        if (inMap(t.x, t.y) && terrain[idx(t.x, t.y)] !== WATER && !blockedFor(idx(t.x, t.y), false)) { e.boat = false; e.x = t.x + 0.5; e.y = t.y + 0.5; float(e.x, e.y - 0.7, 'Ashore', '#d6ffe9'); return; }
      }
      float(e.x, e.y - 0.7, 'Face the shore', '#9aa0c3');
    }
    function swing(e, it, list) {
      e.cool = it.cool + (e.p.bot ? BOT_SLOW : 0); e.swing = 0.18;
      const dmg = e.p.bot ? BOT_DMG + Math.floor((clan[e.key]?.attr?.str || 0) / 3) : it.dmg, reach = it.reach;
      let best = null, bd = Infinity;
      for (const m of mobs) {
        const d = dist(m, e) - m.r, a = Math.atan2(m.y - e.y, m.x - e.x);
        if (d < reach && (Math.abs(Kit.angDiff(e.aim, a)) < 0.9 || d < 0.35) && d < bd) { bd = d; best = m; }
      }
      if (best) return hitMob(best, dmg, e, list);
      if (it.tool === 'rod') return fish(e);
      for (const d of [0.55, 0.95, reach]) {
        const t = aimTile(e, d);
        if (!inMap(t.x, t.y)) return;
        const i = idx(t.x, t.y);
        if (nodeT[i]) return gather(e, i, it, list);
        if (builds.get(i)?.top?.k === 'plot' && builds.get(i).top.g >= 1) return harvest(e, i, list);
        if (builds.has(i)) return; // swings never damage your own buildings; take them down from the bag
      }
    }
    // Planters ripen on their own (faster in the rain); hit a ripe one to pick it, and it is replanted at once.
    let plotIn = 0;
    const ripe = (i) => builds.get(i)?.top?.k === 'plot' && builds.get(i).top.g >= 1;
    function harvest(e, i, list) {
      const top = builds.get(i).top, got = [[top.crop === 'berry' ? 'berry' : 'veg', 3], ['fiber', 1]];
      if (e.p.bot && e.role === 'farmer') got[0][1]++; // a farmer picks one more
      top.g = 0; e.cool = 0.5; e.swing = 0.18; buildRev++; fieldIn = 0;
      if (e.p.bot) share(e, got, list); else for (const [k, n] of got) give(e, k, n);
      float((i % W) + 0.5, Math.floor(i / W) + 0.2, got.map(([k, n]) => `+${n} ${ITEMS[k].icon}`).join(' '), '#d6ffe9');
    }
    function plantMore(e, lead, walkTo, hold) { // a farmer lays a foundation and a planter next to its farm, then tends it
      if (e.plantCool > time) return false;
      const mine = items('plot').filter((q) => !q.lv && plotMine(q, e) && dist(q, lead) < 40).sort((a, b) => dist(a, e) - dist(b, e));
      if (!mine.length) return false;
      const farmTiles = farmOf(mine[0]); if (farmTiles.length >= 8) return false;
      const spot = (() => {
        for (const q of farmTiles) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = (q.i % W) + dx, y = Math.floor(q.i / W) + dy; if (!inMap(x, y)) continue;
          const i = idx(x, y), b = builds.get(i);
          if (b && b.k === 'base' && !b.top && !b.levels?.[1]) return { i, base: false };
          if (!b && !nodeT[i] && terrain[i] !== WATER && clearOf(i)) return { i, base: true };
        }
        return null;
      })();
      if (!spot) { e.plantCool = time + 30; return false; }
      const need = { ...BUILD.plot.cost }; if (spot.base) for (const [m, n] of Object.entries(BUILD.base.cost)) need[m] = (need[m] || 0) + n;
      if (!drawFor(e, need)) { e.plantCool = time + 20; return false; }
      const c = centreOf(spot.i);
      if (dist(e, c) < 2.3 && dist(e, c) > 0.85) {
        e.aim = Math.atan2(c.y - e.y, c.x - e.x); hold();
        if (e.cool > 0) return true;
        for (const [m, n] of Object.entries(need)) stock[m] -= n;
        if (spot.base) addPiece(spot.i, 'base', undefined, false, 0, 0);
        if (addPiece(spot.i, 'plot', undefined, false, 0, 0)) { float(c.x, c.y - 0.5, `${e.p.label} planted 🌱`, '#d6ffe9'); e.plantCool = time + 15; }
        e.cool = 1.2; e.swing = 0.18; return true;
      }
      const found = search(e, (i) => { const dd = dist(centreOf(i), c); return dd < 2.1 && dd > 0.9 ? i : null; }, 2500);
      if (found) { walkTo(found.step); return true; }
      e.plantCool = time + 20; return false;
    }
    function farm(e, lead, walkTo, hold, list) { // farmers pick ripe planters, and water the growing ones
      if (e.role !== 'farmer') return false;
      if (!items('plot').some((q) => !q.lv && ripe(q.i) && plotMine(q, e) && dist(q, lead) < 30)) {
        const dry = items('plot').filter((q) => !q.lv && q.pc.g < 1 && !(q.pc.wet > time) && plotMine(q, e) && dist(q, lead) < 30).sort((a, b) => dist(a, e) - dist(b, e))[0];
        if (dry) {
          if (dist(dry, e) < 1.6) { e.aim = Math.atan2(dry.y - e.y, dry.x - e.x); dry.pc.wet = time + 90; buildRev++; float(dry.x, dry.y - 0.4, '💧', '#4cc9f0'); e.cool = 0.6; hold(); return true; }
          const fw = search(e, (i) => (i !== dry.i && dist(centreOf(i), dry) < 1.3 ? i : null), 3000);
          if (fw) { walkTo(fw.step); return true; }
        }
      }
      const t = items('plot').filter((q) => !q.lv && ripe(q.i) && plotMine(q, e) && dist(q, lead) < 30).sort((a, b) => dist(a, e) - dist(b, e))[0];
      if (!t) return false;
      if (dist(t, e) < 1.5) { e.aim = Math.atan2(t.y - e.y, t.x - e.x); if (e.cool <= 0 || e.cool === undefined) harvest(e, t.i, list); hold(); return true; }
      const found = search(e, (i) => (i !== t.i && dist(centreOf(i), t) < 1.2 ? i : null), 3000);
      if (found) { walkTo(found.step); return true; }
      return false;
    }
    function fish(e) {
      let water = false;
      for (const d of [1.0, 1.6, 2.2]) { const t = aimTile(e, d); if (inMap(t.x, t.y) && terrain[idx(t.x, t.y)] === WATER) { water = true; break; } }
      if (!water) { if (!e.p.bot) float(e.x, e.y - 0.7, 'Face the water', '#9aa0c3'); return; }
      float(e.x + Math.cos(e.aim) * 1.6, e.y + Math.sin(e.aim) * 1.6, '〰️', '#9fd8ff');
      if (Math.random() < 0.35) { give(e, 'fish', 1); float(e.x, e.y - 0.7, '+1 🐟', '#d6ffe9'); }
    }
    function gather(e, i, it, list) {
      const type = nodeT[i], x = (i % W) + 0.5, y = Math.floor(i / W) + 0.5;
      let got = [];
      if (type === TREE) got = [['wood', e.p.bot ? BOT_YIELD : it.tool === 'axe' ? (it.tier ? 5 : 3) : 1]];
      else if (type === ROCK) got = [['stone', e.p.bot ? BOT_YIELD : it.tool === 'pick' ? (it.tier ? 5 : 3) : 1]];
      else if (type === BOULDER) {
        if (nodeA[i] <= 0) { if (!e.p.bot) float(x, y - 0.6, 'Still growing back', '#ffd166'); return; }
        got = [['stone', Math.min(nodeA[i], e.p.bot ? BOT_YIELD : it.tool === 'pick' ? (it.tier ? 5 : 3) : 1)]];
      }
      else if (type === ORE) {
        if (it.tool !== 'pick') { if (!e.p.bot) float(x, y - 0.6, 'Needs a pickaxe', '#ffd166'); return; }
        got = [['metal', 1]];
      } else if (type === BUSH) got = [['berry', 1], ['fiber', 1]];
      shake.set(i, 0.15);
      if (e.p.bot && got.length && Math.random() < 0.25 && ((e.role === 'lumberjack' && type === TREE) || (e.role === 'miner' && (type === ROCK || type === BOULDER || type === ORE)))) got[0][1] = Math.min(got[0][1] + 1, type === BOULDER ? nodeA[i] : 99); // the trade's knack: now and then a double haul
      if (e.p.bot) share(e, got, list); else for (const [k, n] of got) give(e, k, n);
      float(x, y - 0.6, got.map(([k, n]) => `+${n} ${ITEMS[k].icon}`).join(' '), '#d6ffe9');
      if (type === BOULDER) { nodeA[i] = Math.max(0, nodeA[i] - got[0][1]); if (nodeA[i] <= 0) { nodeT[i] = 0; regrow.push([i, Math.round(time + NODES[type].regrow)]); fieldIn = 0; } }
      else if (--nodeA[i] <= 0) { nodeT[i] = 0; nodeA[i] = 0; regrow.push([i, Math.round(time + NODES[type].regrow)]); fieldIn = 0; }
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
    const toArr = (b) => {
      return [b.x, b.y, b.k, b.n, b.side, b.lv || 0, b.dir || 0, b.own || 0];
    };
    const unplanWhere = (fn) => { replan(); custom = housePlan().filter((b) => !fn(b)).map(toArr); };
    function refund(e, b, count) {
      const mult = count ?? (b.n || 1);
      for (const [k, n] of Object.entries(BUILD[b.k].cost)) { const half = Math.floor((n * mult) / 2); if (half) give(e, k, half); }
    }
    // side 0-3: that edge of a base. 4: its furniture, else the whole tile. Demolishing a stacked wall removes 1 layer at a time.
      function vaultCells(i) {
      for (const a of [i, i - 1, i - W, i - W - 1]) { if (builds.get(a)?.top?.k !== 'vault') continue; const cells = [a, a + 1, a + W, a + W + 1]; if (cells.includes(i)) return cells; }
      return null;
    }
    function removeAt(e, i, side, lv = 0) {
      const b = builds.get(i);
      if (!b) return null;
      const vc = lv === 0 && side === 4 && (b.top?.k === 'vault' || b.top?.k === 'vaultpart') ? vaultCells(i) : null;
      if (vc) {
        for (const ci of vc) { const t = builds.get(ci)?.top; if (!t) continue; refund(e, t); for (const [k, n] of Object.entries(t.inv || {})) give(e, k, n); delete builds.get(ci).top; unplanWhere((q) => q.i === ci && !q.lv && q.slot === 'top'); }
        buildRev++; fireDirty = true; fieldIn = 0; return 'Storehouse';
      }
      const isBase = BUILD[b.k].slot === 'base';
      let name;
      const removeEdgeLayer = (edges, matchFn) => {
        const c = edges?.[side];
        if (!c) return null;
        if ((c.n || 1) > 1) {
          c.n -= 1; c.hp = Math.min(c.hp, BUILD[c.k].hp * c.n);
          refund(e, c, 1);
          replan();
          custom = housePlan().map((p) => (matchFn(p) && p.n > c.n ? toArr({ ...p, n: c.n }) : toArr(p)));
          replan();
          return ITEMS[c.k].name + ' (1 layer)';
        }
        refund(e, c, 1); delete edges[side]; unplanWhere(matchFn);
        return ITEMS[c.k].name;
      };
      if (isBase && lv > 0) {
        const lobj = b.levels?.[lv];
        if (!lobj) return null;
        if (side < 4) {
          name = removeEdgeLayer(lobj.edges, (p) => p.i === i && p.lv === lv && p.slot === 'edge' && p.side === side);
          if (!name) return null;
        } else if (lobj.top) {
          refund(e, lobj.top); for (const [k, n] of Object.entries(lobj.top.inv || {})) give(e, k, n); name = ITEMS[lobj.top.k].name; delete lobj.top; unplanWhere((p) => p.i === i && p.lv === lv && p.slot === 'top');
        } else {
          refund(e, lobj); for (const c of Object.values(lobj.edges || {})) refund(e, c);
          if (lobj.top) { refund(e, lobj.top); for (const [k, n] of Object.entries(lobj.top.inv || {})) give(e, k, n); }
          delete b.levels[lv]; if (!Object.keys(b.levels).length) delete b.levels;
          name = ITEMS[lobj.k].name; unplanWhere((p) => p.i === i && p.lv >= lv);
        }
      } else if (isBase && side < 4) {
        name = removeEdgeLayer(b.edges, (p) => p.i === i && !p.lv && p.slot === 'edge' && p.side === side);
        if (!name) return null;
      } else if (isBase && b.top) {
        refund(e, b.top); for (const [k, n] of Object.entries(b.top.inv || {})) give(e, k, n); name = ITEMS[b.top.k].name; delete b.top; unplanWhere((p) => p.i === i && !p.lv && p.slot === 'top');
      } else {
        refund(e, b); for (const c of Object.values(b.edges || {})) refund(e, c);
        if (b.top) { refund(e, b.top); for (const [k, n] of Object.entries(b.top.inv || {})) give(e, k, n); }
        for (const lobj of Object.values(b.levels || {})) {
          refund(e, lobj); for (const c of Object.values(lobj.edges || {})) refund(e, c);
          if (lobj.top) { refund(e, lobj.top); for (const [k, n] of Object.entries(lobj.top.inv || {})) give(e, k, n); }
        }
        builds.delete(i); name = ITEMS[b.k].name; unplanWhere((p) => p.i === i);
      }
      buildRev++; fireDirty = true; fieldIn = 0;
      return name;
    }
    // Chests: the list is rebuilt only when buildings change.
    let chestRev = -1, chestList = [];
    const chests = () => {
      if (chestRev !== buildRev) {
        chestRev = buildRev; chestList = [];
        for (const [i, b] of builds) {
          if (b.top?.k === 'chest' || b.top?.k === 'vault') chestList.push([i, b.top, 0]);
          if (b.levels) for (const [lv, l] of Object.entries(b.levels)) if (l.top?.k === 'chest' || l.top?.k === 'vault') chestList.push([i, l.top, +lv]);
        }
      }
      return chestList;
    };
    let islC = null; // which island every land tile is on
    function islandIds() {
      if (islC && islC.t === terrain) return islC.ids;
      const ids = new Int16Array(W * H); let n = 0;
      for (let st = 0; st < W * H; st++) {
        if (ids[st] || terrain[st] === WATER) continue;
        ids[st] = ++n; const q = [st];
        for (let h = 0; h < q.length; h++) { const i = q[h]; for (const j of neighbours4(i)) if (!ids[j] && terrain[j] !== WATER) { ids[j] = n; q.push(j); } }
      }
      islC = { t: terrain, ids }; return ids;
    }
    const islandChests = (i) => { const ids = islandIds(); return chests().filter(([ci]) => ids[ci] === ids[i]); };
    function portalOf(i, vault) { // a storehouse shows everything in all the clan chests on its island
      const inv = {};
      for (const [, c] of islandChests(i)) for (const [k, n] of Object.entries(c.inv || {})) if (n > 0) inv[k] = (inv[k] || 0) + n;
      return { ...vault, inv, virtual: true, vault, vi: i };
    }
    function chestFor(p) { // the chest next to you, if any
      const e = [...heroes.values()].find((h) => h.p === p);
      if (!e) return null;
      let best = null, bd = 3.2, bi = 0;
      for (const [i, c] of chests()) { if (c.open === 'me' && c.ok && c.ok !== e.key && !isHost(e)) continue; const big = c.k === 'vault' ? 1 : 0.5, d = Math.hypot((i % W) + big - e.x, Math.floor(i / W) + big - e.y); if (d < bd) { bd = d; best = c; bi = i; } }
      return best && best.k === 'vault' ? portalOf(bi, best) : best;
    }
    function chestMove(p, k, dir, qty = 10) {
      const e = [...heroes.values()].find((h) => h.p === p), c = chestFor(p);
      if (!e || !c || !ITEMS[k]) return;
      if (c.virtual) return portalMove(e, c, k, dir, qty);
      if (dir !== 'put') { const ci = chests().find(([, x]) => x === c)?.[0]; if (ci != null && !canTouch(e, ci)) return; }
      if (dir === 'put') { c.inv = c.inv || {}; if (!chestTakes(c, typeOf(k))) { hub.tell(p.id, `This chest holds ${c.type} only`); return; } }
      const from = dir === 'put' ? e.inv : c.inv, to = dir === 'put' ? c.inv : e.inv;
      const amt = qty === 'all' ? (from[k] || 0) : Math.min(+qty || 10, from[k] || 0);
      if (!amt) return;
      from[k] -= amt; if (!from[k]) delete from[k];
      to[k] = (to[k] || 0) + amt;
      if (dir === 'put' && e.sel === k && !e.inv[k]) e.sel = 'hand';
      if (dir === 'put' && !c.type) c.type = typeOf(k);
      e.kitSent = ''; kitIn = 0;
    }
    function portalMove(e, c, k, dir, qty) { // put: into a chest that takes it (else the storehouse itself); take: out of whichever chests hold it
      const all = islandChests(c.vi).sort((a, b) => Math.hypot(a[0] % W - c.vi % W, Math.floor(a[0] / W) - Math.floor(c.vi / W)) - Math.hypot(b[0] % W - c.vi % W, Math.floor(b[0] / W) - Math.floor(c.vi / W)));
      if (dir === 'put') {
        let amt = qty === 'all' ? (e.inv[k] || 0) : Math.min(+qty || 10, e.inv[k] || 0); if (!amt) return;
        const to = all.find(([, x]) => x.k !== 'vault' && x.type === typeOf(k))?.[1] || all.find(([, x]) => x.k !== 'vault' && !x.type && chestFree(x))?.[1] || c.vault;
        to.inv = to.inv || {}; to.inv[k] = (to.inv[k] || 0) + amt; if (to.k !== 'vault' && !to.type) to.type = typeOf(k);
        e.inv[k] -= amt; if (!e.inv[k]) delete e.inv[k];
        if (e.sel === k && !e.inv[k]) e.sel = 'hand';
      } else {
        let want = qty === 'all' ? Infinity : +qty || 10, got = 0;
        for (const [, x] of all) { if (want <= 0) break; const t = Math.min(want, x.inv?.[k] || 0); if (t) { x.inv[k] -= t; if (!x.inv[k]) delete x.inv[k]; want -= t; got += t; } }
        if (got) e.inv[k] = (e.inv[k] || 0) + got;
      }
      e.kitSent = ''; kitIn = 0;
    }
    function chestRefFor(p) {
      const e = heroOf(p), c0 = chestFor(p), c = c0?.virtual ? c0.vault : c0; if (!e || !c) return null;
      const hit = chests().find(([, x]) => x === c); return hit ? { kind: c.k === 'vault' ? 'vault' : 'chest', i: hit[0], lv: hit[2] || 0 } : null;
    }
    function dismantle(e) {
      const i = facing(e);
      if (i == null) return hub.tell(e.p.id, 'Face a building and stand next to it to take it down');
      if (!canTouch(e, i)) return;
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
      const me = [...heroes.values()].find((h) => h.p === p)?.key;
      custom = [...housePlan().filter((b) => !drawn.has(b.i)).map(toArr), ...placed.map(([x, y, k, n]) => [x, y, k, n, undefined, 0, 0, me || 0])];
      replan();
      for (const h of heroes.values()) h.job = null;
      save();
    }
    // PLACE on the map only draws an outline; the bots gather the materials and build it.
    function placeAt(p, x, y, k, side, lv = 0, dir = 0) {
      if (!ready || !inMap(x, y) || !BUILD[k]) return;
      if (BUILD[k].slot === 'blueprint') return placeBlueprint(p, x, y, k);
      if (dir < 0) { const h = heroOf(p); dir = h ? facingDir(k, h) : 0; } // -1: face the way the piece should
      const slot = BUILD[k].slot, i = idx(x, y), on = builds.get(i), plan = housePlan(), say = (m) => hub.tell(p.id, m), ownKey = p.acct || p.id;
      lv = slot === 'base' ? 0 : (slot === 'floor' || slot === 'roof') ? Math.max(1, lv | 0) : Kit.clamp(lv | 0, 0, MAX_LV);
      if (terrain[i] === WATER) return say("You can't build on water");
      if (slot === 'edge' && !(side >= 0 && side < 4)) return say('Pick a side first');
      if (slot === 'base') {
        if (isBaseAt(i)) return say('A foundation is already there');
        if (on) return say('Something is already there. DEMOLISH it first.');
        const cells = foundationCells(x, y), toAdd = [];
        for (const [cx, cy] of cells) {
          if (!inMap(cx, cy)) return say('The four foundation tiles must fit on the island');
          const tile = idx(cx, cy), built = builds.get(tile), pending = plan.find((q) => q.i === tile && q.slot === 'base');
          if (terrain[tile] === WATER) return say("All four foundation tiles must be on dry land");
          if (built) {
            if (built.k === k) continue; // allow filling in a hole next to an existing same-kind foundation
            return say('Something is already there. DEMOLISH it first.');
          }
          if (pending && pending.k !== k) return say('A different foundation is already planned there');
          if (!pending) toAdd.push([cx, cy]);
        }
        if (!toAdd.length) return say('These foundation tiles are already planned');
        custom = [...plan.map(toArr), ...toAdd.map(([cx, cy]) => [cx, cy, k, 1, undefined, 0, 0, ownKey])];
        replan();
        for (const h of heroes.values()) h.job = null;
        const needs = Object.entries(BUILD[k].cost).map(([item, n]) => `${n * toAdd.length}${ITEMS[item].icon}`).join(' ');
        say(`${toAdd.length === 1 ? 'Foundation tile' : toAdd.length + ' foundation tiles'} outlined. Bots will build (${needs}).`);
        save();
        return;
      }
      const same = (q) => q.i === i && q.lv === lv && (slot === 'base' ? q.slot === 'base' : (slot === 'floor' || slot === 'roof') ? (q.slot === 'floor' || q.slot === 'roof') : slot === 'top' ? q.slot === 'top' : q.slot === 'edge' && q.side === side);
      const planned = plan.find(same);
      if (!isBaseAt(i) && !plan.some((q) => q.i === i && q.slot === 'base')) return say('Place a base on that square first');
      if (slot === 'floor' || slot === 'roof') {
        if (lv < 1 || lv > MAX_LV) return say(`Floors must be between level 1 and ${MAX_LV}`);
        if (on?.levels?.[lv] || planned) return say('A floor or roof is already at that level');
      } else {
        if (lv > 0 && !hasFloorAt(i, lv) && !plan.some((q) => q.i === i && q.lv === lv && (q.slot === 'floor' || q.slot === 'roof'))) return say('Place a floor at this level first');
        const ld = levelData(on, lv);
        if (slot === 'top' && (ld?.top || planned)) return say('Something is already there');
        if (slot === 'edge') {
          const cur = ld?.edges?.[side], nx = x + SIDE_DX[side], ny = y + SIDE_DY[side];
          const opp = inMap(nx, ny) ? levelData(builds.get(idx(nx, ny)), lv)?.edges?.[(side + 2) % 4] : null;
          if (opp || (cur && cur.k !== k) || (planned && planned.k !== k)) return say('That edge is taken');
          if (!STACKS[k] && (cur || planned)) return say('Already placed there');
        }
      }
      const ld = levelData(on, lv);
      const now = slot === 'edge' ? Math.max(ld?.edges?.[side]?.n || 0, planned?.n || 0) : 0, target = STACKS[k] ? now + 1 : 1;
      if (target > TALL) return say(`Walls stop at ${TALL} high (add a floor to go higher)`);
      const entry = [x, y, k, target, slot === 'base' ? undefined : (slot === 'top' || slot === 'floor' || slot === 'roof') ? 4 : side, lv, dir & 3, ownKey];
      custom = [...plan.filter((q) => !same(q)).map(toArr), entry];
      replan();
      for (const h of heroes.values()) h.job = null;
      const needs = Object.entries(BUILD[k].cost).map(([item, n]) => `${n}${ITEMS[item].icon}`).join(' ');
      say(`Outline${lv ? ' L' + (lv + 1) : ''}${STACKS[k] ? ' ' + target + ' high' : ''} placed. Bots will build it (${needs}).`);
      save();
    }
    // Demolish what's under the cursor: an edge (side 0-3) or the middle (4): built (half back) or just an outline.
    // What the demolish button would remove: the wall on the side you face, else the furniture on the tile, else the tile itself (built or just an outline).
    function demoTarget(e) {
      if (!ready) return null;
      const lv = e.lv || 0, sf = sideFacing(e), plan = housePlan();
      const edgeIn = (i, sd) => { // a wall on this side of the tile, whichever of its two tiles it is stored on
        const x = i % W, y = Math.floor(i / W), nx = x + SIDE_DX[sd], ny = y + SIDE_DY[sd];
        for (const [ti, ts] of [[i, sd], ...(inMap(nx, ny) ? [[idx(nx, ny), (sd + 2) % 4]] : [])]) {
          const c = levelData(builds.get(ti), lv)?.edges?.[ts];
          if (c) return { i: ti, side: ts, k: c.k, n: c.n, built: true };
          const q = plan.find((q) => q.i === ti && q.lv === lv && q.slot === 'edge' && q.side === ts);
          if (q) return { i: ti, side: ts, k: q.k, n: q.n, built: false };
        }
        return null;
      };
      for (const d of [0.7, 1.0, 1.3, 1.8, 2.4]) { // walk out along where you look: the nearest wall or piece of furniture
        const t = aimTile(e, d); if (!inMap(t.x, t.y)) continue;
        const i = idx(t.x, t.y);
        for (const sd of [sf, (sf + 2) % 4]) { const h = edgeIn(i, sd); if (h) return { x: h.i % W, y: Math.floor(h.i / W), k: h.k, slot: 'edge', side: h.side, lv, level: Math.max(0, (h.n || 1) - 1), ok: false, built: h.built }; }
        if (d >= 1) { const top = levelData(builds.get(i), lv)?.top || plan.find((q) => q.i === i && q.lv === lv && q.slot === 'top'); if (top) return { x: t.x, y: t.y, k: top.k, slot: 'top', side: 4, lv, level: 0, ok: false, built: !!levelData(builds.get(i), lv)?.top }; }
      }
      const t = aimTile(e, 1.3); if (!inMap(t.x, t.y)) return null;
      const i = idx(t.x, t.y), b = builds.get(i), ld = levelData(b, lv);
      const upper = lv === 0 && b?.levels ? Object.keys(b.levels).map(Number).sort((a, c) => c - a)[0] : 0;
      if (upper) return { x: t.x, y: t.y, k: b.levels[upper].k, slot: 'top', side: 4, lv: upper, level: 0, ok: false, built: true }; // a floor above: take that first, not the foundation under it
      const whole = lv === 0 ? b : ld; if (whole) return { x: t.x, y: t.y, k: whole.k, slot: 'top', side: 4, lv, level: 0, ok: false, built: true };
      return null;
    }
    function demolishAt(p, x, y, side = 4, lv = 0) {
      const e = [...heroes.values()].find((h) => h.p === p);
      if (!ready || !e || !inMap(x, y)) return;
      const i = idx(x, y), b = builds.get(i), plan = housePlan();
      const ld = levelData(b, lv);
      const outline = side < 4 ? plan.find((q) => q.i === i && q.lv === lv && q.slot === 'edge' && q.side === side) : plan.find((q) => q.i === i && q.lv === lv && q.slot === 'top' && !ld?.top);
      if (side === 4 && outline) { unplanWhere((q) => q.i === i && q.lv === lv && q.slot === 'top'); hub.tell(p.id, 'Outline removed'); for (const h of heroes.values()) h.job = null; return; }
      if (b && !canTouch(e, i)) return;
      const name = b ? removeAt(e, i, side, lv) : null;
      if (name) { for (const h of heroes.values()) h.job = null; return hub.tell(p.id, `Demolished ${name.toLowerCase()}: half back`); }
      const rest = outline || (side === 4 ? plan.find((q) => q.i === i && q.lv === lv) : null);
      if (!rest) return hub.tell(p.id, 'Nothing there');
      unplanWhere((q) => q.i === i && q.lv === lv && (side < 4 ? q.slot === 'edge' && q.side === side : true));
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
      if (r.near && !nearKind(e, r.near, 2.6)) return hub.tell(e.p.id, r.near === 'fire' ? 'Stand next to a campfire to cook' : r.near === 'cook' ? 'Stand next to a cooking station' : 'Stand next to a workbench to make that');
      if (!has(e, r.cost)) return hub.tell(e.p.id, `Not enough for ${ITEMS[r.k].name.toLowerCase()}`);
      for (const [k, c] of Object.entries(r.cost)) e.inv[k] -= c;
      give(e, r.k, 1);
      if ((TOOLS.includes(r.k) && r.k !== 'armor') || ITEMS[r.k].build) e.sel = r.k;
      float(e.x, e.y - 0.8, `Made ${ITEMS[r.k].icon}`, '#fff');
      hub.tell(e.p.id, `Made: ${ITEMS[r.k].name}`);
    }
    function kitFor(e) {
      const hold = holdables(e).map((k) => ({ k, icon: ITEMS[k].icon, name: ITEMS[k].name, n: k === 'hand' ? 0 : e.inv[k], sel: e.sel === k, use: ITEMS[k].use }));
      const craftList = RECIPES.map((r) => ({
        k: r.k, icon: ITEMS[r.k].icon, name: ITEMS[r.k].name,
        cost: Object.entries(r.cost).map(([k, n]) => `${n}${ITEMS[k].icon}`).join(' '),
        ok: has(e, r.cost) && !(TOOLS.includes(r.k) && e.inv[r.k] > 0) && (!r.near || nearKind(e, r.near, 2.6)),
        note: TOOLS.includes(r.k) && e.inv[r.k] > 0 ? 'you have one' : r.near === 'fire' ? 'next to a fire' : r.near === 'cook' ? 'at a cooking station' : r.near === 'bench' ? 'next to a workbench' : '',
      }));
      const f = facing(e);
      craftList.push({ icon: '🔨', name: 'Take down', cost: f != null ? ITEMS[builds.get(f).k].name + ': get half back' : 'face a building first', ok: f != null, note: '' });
      const inv = Object.entries(e.inv).filter(([, n]) => n > 0).map(([k, n]) => ({ icon: ITEMS[k].icon, name: ITEMS[k].name, n }));
      return { t: 'kit', hp: Math.ceil(e.hp), food: Math.ceil(e.food), thirst: Math.ceil(e.thirst ?? MAXTHIRST), hold, craft: craftList, inv };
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
            const b = builds.get(n);
            const solidTile = b && (BUILD[b.k].solid || (b.top && BUILD[b.top.k].solid === true));
            const nd = d + 1 + (solidTile ? 8 : 0) + (edgeBetween(i, n, true) ? 8 : 0) + fireCost[n];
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
            const hereIdx = idx(x, y), bi = idx(best.x, best.y), b = builds.get(bi), edge = edgeBetween(hereIdx, bi, true);
            if (edge) {
              const ex = (x + best.x + 1) / 2, ey = (y + best.y + 1) / 2;
              if (Math.hypot(ex - m.x, ey - m.y) < m.r + 0.55) {
                if (m.cool <= 0) {
                  m.cool = 0.9; edge.piece.hp -= k.dmg || 1; shake.set(edge.tile, 0.15);
                  if (edge.piece.hp <= 0) { delete builds.get(edge.tile).edges[edge.side]; buildRev++; fireDirty = true; fieldIn = 0; float(ex, ey, 'Broken!', '#ff6b6b'); }
                }
              } else { vx = ex - m.x; vy = ey - m.y; }
            } else if (b && (BUILD[b.k].solid || (b.top && BUILD[b.top.k].solid === true))) {
              const bx = best.x + 0.5, by = best.y + 0.5;
              if (Math.hypot(bx - m.x, by - m.y) < 1.05 + 0.1) {
                if (m.cool <= 0) {
                  m.cool = 0.9;
                  const hit = b.top && BUILD[b.top.k].solid === true ? b.top : b;
                  hit.hp -= k.dmg || 1; shake.set(bi, 0.15);
                  if (hit.hp <= 0) {
                    if (hit === b.top) delete b.top; else builds.delete(bi);
                    buildRev++; fireDirty = true; fieldIn = 0; float(bx, by, 'Broken!', '#ff6b6b');
                  }
                }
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
      for (let i = 1; i < n; i++) {
        const px = a.x + ((b.x - a.x) * i) / n, py = a.y + ((b.y - a.y) * i) / n;
        if (blockedAt(px, py, true) || edgeHit(px, py, 0.12, true)) return false;
      }
      return true;
    }

    // ---- Bot helpers: stay with the players, fight what attacks them, and gather for them by day ----
    const tileOf = (o) => idx(Math.floor(o.x), Math.floor(o.y));
    const neighbours4 = (i) => { const x = i % W, y = (i - x) / W; return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => inMap(a, b)).map(([a, b]) => idx(a, b)); };
    // Walks outward from the bot and returns the first reachable tile that matches, plus the next step towards it.
    function search(e, match, limit = 1400) {
      const start = tileOf(e), from = new Map([[start, -1]]), q = [start];
      const botTiles = new Set(others(e).map(tileOf));
      for (let h = 0; h < q.length; h++) {
        const i = q[h], hit = match(i);
        if (hit !== null) {
          let step = i; while (from.get(step) !== start && from.get(step) !== -1) step = from.get(step);
          return { step, hit };
        }
        if (q.length >= limit) continue;
        for (const n of neighbours4(i)) {
          if (from.has(n) || blockedFor(n, false) || wallBetween(i, n)) continue;
          if (i === start && botTiles.has(n)) continue;
          from.set(n, i); q.push(n);
        }
      }
      // Fallback: if all first steps were blocked by other bots, allow stepping through them.
      if (botTiles.size) {
        const from2 = new Map([[start, -1]]), q2 = [start];
        for (let h = 0; h < q2.length; h++) {
          const i = q2[h], hit = match(i);
          if (hit !== null) { let step = i; while (from2.get(step) !== start && from2.get(step) !== -1) step = from2.get(step); return { step, hit }; }
          if (q2.length >= limit) continue;
          for (const n of neighbours4(i)) if (!from2.has(n) && !blockedFor(n, false) && !wallBetween(i, n)) { from2.set(n, i); q2.push(n); }
        }
      }
      return null;
    }
    // Multi-level search: state = lv * WH + tile.
    function searchLv(e, match, limit = 2500) {
      const startLv = e.lv || 0, start = startLv * WH + tileOf(e), from = new Map([[start, -1]]), q = [start];
      const botStates = new Set(others(e).map((o) => (o.lv || 0) * WH + tileOf(o)));
      for (let h = 0; h < q.length; h++) {
        const st = q[h], lv = Math.floor(st / WH), i = st % WH, hit = match(i, lv);
        if (hit !== null) {
          let step = st; while (from.get(step) !== start && from.get(step) !== -1) step = from.get(step);
          return { step: step % WH, stepLv: Math.floor(step / WH), hit };
        }
        if (q.length >= limit) continue;
        for (const n of neighbours4(i)) {
          const ns = lv * WH + n;
          if (from.has(ns) || blockedFor(n, false, lv) || wallBetween(i, n, lv)) continue;
          if (lv > 0 && !hasFloorAt(n, lv) && !hasStairsAt(n, lv - 1)) continue;
          if (st === start && botStates.has(ns)) continue;
          from.set(ns, st); q.push(ns);
        }
        if (lv < MAX_LV && hasStairsAt(i, lv) && (hasFloorAt(i, lv + 1) || neighbours4(i).some((n) => hasFloorAt(n, lv + 1)))) {
          const up = (lv + 1) * WH + i;
          if (!from.has(up)) { from.set(up, st); q.push(up); }
        }
        if (lv > 0 && hasStairsAt(i, lv - 1)) {
          const dn = (lv - 1) * WH + i;
          if (!from.has(dn)) { from.set(dn, st); q.push(dn); }
        }
      }
      return null;
    }
    const centreOf = (i) => ({ x: (i % W) + 0.5, y: Math.floor(i / W) + 0.5 });
    const toolFor = (type) => (type === TREE ? 'axe' : type === BUSH ? 'hand' : 'pick');
    const GIVES = { [TREE]: ['wood'], [ROCK]: ['stone'], [BOULDER]: ['stone'], [ORE]: ['metal'], [BUSH]: ['berry', 'fiber'] };
    const others = (e) => [...heroes.values()].filter((o) => o !== e && o.p.bot);
    const botCap = () => Infinity; // the bots can store any amount
    const roomFor = (n) => GIVES[nodeT[n]].some((k) => (stock[k] || 0) < botCap());
    const climb = (e, s) => { e.onPost = true; e.fly = 2; e.x = s.x; e.y = s.y; e.holdUntil = time + 1.2; }; // a guard climbs up and watches from the top
    const descend = (e) => { if (!e.onPost) return; e.onPost = false; e.fly = 0; Object.assign(e, freeNear(e.x, e.y)); };
    // The clan's chests are all connected: bots never walk to one. They draw from and store into every chest on their island from where they stand.
    const isleOf = (e) => islandChests(tileOf(e));
    function pullFromChests(e, k, n) {
      let got = 0;
      for (const [, c] of isleOf(e)) { if (got >= n) break; const t = Math.min(n - got, c.inv?.[k] || 0); if (t) { c.inv[k] -= t; if (!c.inv[k]) delete c.inv[k]; got += t; } }
      if (got) stock[k] = (stock[k] || 0) + got;
      return got;
    }
    function pushToChests(e, k, n) {
      const t = typeOf(k), isle = isleOf(e);
      const to = isle.find(([, c]) => c.k !== 'vault' && c.type === t)?.[1] || isle.find(([, c]) => c.k !== 'vault' && !c.type && chestFree(c))?.[1] || isle.find(([, c]) => c.k === 'vault')?.[1];
      if (!to) return 0;
      to.inv = to.inv || {}; to.inv[k] = (to.inv[k] || 0) + n; if (to.k !== 'vault' && !to.type) to.type = t;
      return n;
    }
    const drawFor = (e, cost, times = 1) => { for (const [k, n] of Object.entries(cost)) { const lack = n * times - (stock[k] || 0); if (lack > 0) pullFromChests(e, k, lack); } return Object.entries(cost).every(([k, n]) => (stock[k] || 0) >= n * times); };
    const clanTotal = (k, e) => (stock[k] || 0) + isleOf(e).reduce((n, [, c]) => n + (c.inv?.[k] || 0), 0);
    const plotMine = (q, e) => { const o = plotW(q); if (!o || o === e.key) return true; const h = heroes.get(o); return !h || h.banished || h.role !== 'farmer'; }; // a farm nobody tends is taken over
    function lineClear(a, b) { // can a see b with no wall between: walk the straight line tile by tile
      const n = Math.max(1, Math.ceil(dist(a, b) * 2)); let prev = tileOf(a);
      for (let st = 1; st <= n; st++) {
        const x = Math.floor(a.x + (b.x - a.x) * st / n), y = Math.floor(a.y + (b.y - a.y) * st / n);
        if (!inMap(x, y)) return false;
        const t = idx(x, y); if (t === prev) continue;
        if (Math.abs((prev % W) - x) + Math.abs(Math.floor(prev / W) - y) === 1 && !reachN(prev).includes(t)) return false;
        prev = t;
      }
      return true;
    }
    let dmgC = null; // pieces below 70% health, rescanned every few seconds
    function damaged() {
      if (dmgC && time - dmgC.t < 3) return dmgC.list;
      const list = [];
      for (const [i, b] of builds) {
        const chk = (p, max) => { if (p && p.k !== undefined && p.hp < max * 0.7) list.push({ i, p, max, k: p.k, x: (i % W) + 0.5, y: Math.floor(i / W) + 0.5 }); };
        chk(b, BUILD[b.k].hp * (b.n || 1));
        for (const c of Object.values(b.edges || {})) chk(c, BUILD[c.k].hp * (c.n || 1));
        if (b.top) chk(b.top, BUILD[b.top.k].hp);
      }
      dmgC = { t: time, list };
      return list;
    }
    function botThink(e, list) {
      const inp = { x: 0, y: 0, x2: 0, y2: 0 };
      e.p.input = inp; e.goal = null;
      if (e.banished) return campThink(e, list, inp);
      // Bots live their own lives round a home spot. Only a bot someone asked to follow them follows.
      if (!e.home) e.home = { x: e.x, y: e.y };
      const who = e.follow ? humansOf(list).find((h) => h.key === e.follow) : null, following = !!who;
      const nearH = humansOf(list).filter((h) => h.dead <= 0).sort((a, b) => dist(a, e) - dist(b, e))[0];
      if (e.role !== 'builder' && !e.homed) { const lg = lounges.filter((l) => l.role === e.role).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0]; if (lg) e.home = { x: lg.x + lg.w / 2, y: lg.y + lg.h / 2 }; } // a role with a lounge lives there
      const lead = who || (e.homed || e.role !== 'builder' ? e.home : (nearH || e.home)); // only builders trail the player; everyone else works round their own home
      if (e.stay) { descend(e); e.holdUntil = time + 1.2; e.job = null; return; } // told to wait here
      if (e.onPost && !onDuty(e)) descend(e);
      if (following && dist(e, lead) > (e.hunting ? 60 : 48)) { Object.assign(e, freeNear(lead.x + Kit.rand(-2, 2), lead.y + Kit.rand(-2, 2))); e.job = null; return; }
      const hold = () => { e.holdUntil = time + 1.2; }; // busy at a bed, chest or work spot: don't get pushed away
      const walkTo = (step, stepLv) => {
        descend(e);
        if (stepLv !== undefined && stepLv !== (e.lv || 0) && step === tileOf(e)) { e.lv = stepLv; e.stairCool = 0.55; }
        e.goal = centreOf(step);
      };
      const face = (o) => { e.aim = Math.atan2(o.y - e.y, o.x - e.x); inp.x2 = Math.cos(e.aim) * 0.4; inp.y2 = Math.sin(e.aim) * 0.4; };

      // 0. Badly hurt (under 40%): back off to a fire or to the player and rest until nearly healed.
      if (e.hp < MAXHP * 0.4) e.resting = true; else if (e.hp >= MAXHP * 0.75) e.resting = false;
      if (e.resting && e.food >= 4 && (e.thirst ?? MAXTHIRST) >= 4 && !mobs.some((m) => m.kind !== 'deer' && dist(m, e) - m.r < 1.4)) {
        const fs0 = fires().filter((q) => !q.lv).sort((a, b) => dist(a, e) - dist(b, e))[0];
        const refuge = fs0 && dist(fs0, e) < 25 ? fs0 : lead;
        if (dist(refuge, e) > 2.2) {
          const found = search(e, (i) => (dist(centreOf(i), refuge) < 2.2 ? i : null), 3000);
          if (found) { walkTo(found.step); return; }
        }
        hold(); e.job = null;
        if (isNight() && bedAt(e) != null) e.sleeping = true;
        return;
      }
      // 1. Fight anything dangerous.
      const myPost = postNow(e), fighter = e.role === 'guard' || e.role === 'hunter', threatRange = onDuty(e) ? 12 : 7;
      const desperate = e.food < 2 || (e.thirst ?? MAXTHIRST) < 2, close = (m) => dist(m, e) - m.r < 2.5;
      const helpPosts = e.role === 'guard' && onDuty(e) ? items('post').filter((q) => !q.lv && q.pc.w && q.pc.w !== e.key) : []; // a guard on duty runs to help any manned post under attack
      const threats = mobs.filter((m) => m.kind !== 'deer' && (!fighter ? close(m) : (dist(m, e) < threatRange || dist(m, lead) < 6 || (myPost && dist(m, myPost) < (myPost.pc.rad || 10) + (myPost.pc.tier === 2 ? 4 : 0)) || helpPosts.some((q) => dist(m, q) < (q.pc.rad || 10) * 0.6)) && (close(m) || (!desperate && !(e.fightSkip > time) && (e.onPost || dist(m, e) > 14 || lineClear(e, m))))));
      if (threats.length) {
        e.sleeping = false;
        const m = threats.reduce((x, y) => (dist(x, e) < dist(y, e) ? x : y));
        e.sel = 'sword'; e.job = null;
        if (e.role === 'guard') descend(e);
        if (e.role === 'hunter' && dist(m, e) - m.r > 1.6 && dist(m, e) < 9) { face(m); shoot(e, m, list); return; }
        if (dist(m, e) - m.r < 1.2) { face(m); if (e.cool <= 0) swing(e, ITEMS.sword, list); return; }
        const t = tileOf(m), found = search(e, (i) => (i === t || reachN(t).includes(i) ? i : null));
        if (found) walkTo(found.step); else e.fightSkip = time + 8; // can't get to it: carry on with other things
        return;
      }
      // 1b. Bot needs: eat, drink, and sleep at night.
      const hMorn = e.role === 'hunter' && !isNight() && clock() < 140 && !postNow(e);
      if (!isNight() && !hMorn) e.sleeping = false;
      if (e.food < 4) {
        for (const fk of FOODS) if (!(stock[fk] > 0)) pullFromChests(e, fk, 1);
        for (const fk of FOODS) {
          if ((stock[fk] || 0) > 0) {
            stock[fk]--; if (!stock[fk]) delete stock[fk];
            e.food = Math.min(MAXFOOD, e.food + ITEMS[fk].food);
            if (ITEMS[fk].thirst) e.thirst = Math.min(MAXTHIRST, (e.thirst ?? MAXTHIRST) + ITEMS[fk].thirst);
            float(e.x, e.y - 0.6, ITEMS[fk].icon, '#d6ffe9');
            return;
          }
        }
      }
      if ((e.thirst ?? MAXTHIRST) < 4) {
        if (reachN(tileOf(e)).some((n) => terrain[n] === WATER || builds.get(n)?.top?.k === 'well')) { hold(); e.thirst = MAXTHIRST; float(e.x, e.y - 0.6, '💧', '#4cc9f0'); return; }
        const waterSpot = search(e, (i) => reachN(i).some((n) => terrain[n] === WATER || builds.get(n)?.top?.k === 'well') ? i : null, 2500);
        if (waterSpot) { walkTo(waterSpot.step); return; }
      }
      if (!isNight()) e.bedI = null;
      if (!fighter && e.role !== 'builder' && !isNight() && clock() >= 130 && clock() < 155 && !((e.kidUntil || 0) > dayNum())) { // midday: stop work, eat and rest at home
        if (e.food < 8) for (const fk of FOODS) {
          if (!(stock[fk] > 0)) pullFromChests(e, fk, 1);
          if (stock[fk] > 0) { stock[fk]--; if (!stock[fk]) delete stock[fk]; e.food = Math.min(MAXFOOD, e.food + ITEMS[fk].food); float(e.x, e.y - 0.6, ITEMS[fk].icon, '#d6ffe9'); e.job = null; return; }
        }
        const hm = e.home;
        if (dist(e, hm) > 4) { const f = search(e, (i) => (dist(centreOf(i), hm) < 3.5 ? i : null), 3000); if (f) { walkTo(f.step); return; } }
        hold(); e.job = null; return;
      }
      // A hungry bot sometimes (by chance) goes hunting for a while, then cooks the meat at a fire.
      if (e.food < 5 && !FOODS.some((fk) => (stock[fk] || 0) > 0) && !(e.huntUntil > time) && !(e.huntCool > time)) {
        e.huntCool = time + 60; if (Math.random() < 0.5) e.huntUntil = time + 40;
      }
      if (e.role === 'hunter' && !hMorn && !isNight() && !(e.huntUntil > time) && !(e.huntCool > time) && (e.food < 5 || FOODS.reduce((n, k) => n + clanTotal(k, e), 0) < 60)) { /* no hunting while the larder is full */ e.huntCool = time + 6; e.huntUntil = time + 60; } // hunters hunt from noon until dusk
      if (e.huntUntil > time && hunt(e, list, walkTo, face)) return;
      if (e.role === 'hunter' && (stock.meat || 0) > 0 && depositMeat(e)) return;
      if (e.role === 'cook' && cookChest(e, lead, walkTo, hold)) return;
      if ((stock.meat || 0) > 0 && cookAt(e, stock, walkTo)) return;
      if ((isNight() && !onDuty(e) && e.role !== 'hunter') || hMorn || (duskNow() && !fighter && !onDuty(e))) {
        const beds = items('bed').filter((s) => !s.lv);
        let own = beds.find((s) => s.pc.w === e.key);
        if (!own) { // claim the nearest bed nobody owns
          own = beds.filter((s) => !s.pc.w && dist(s, e) < 80 && (!roleOfBed(s) || roleOfBed(s) === e.role) && !seen(s)).sort((a, b) => (roleOfBed(a) ? 0 : 1) - (roleOfBed(b) ? 0 : 1) || dist(a, e) - dist(b, e))[0]; // a bed in your own role's lounge comes first
          if (own) own.pc.w = e.key;
        } else if (!roleOfBed(own) && e.role !== 'guard') { const lb = beds.find((s) => !s.pc.w && roleOfBed(s) === e.role && !seen(s)); if (lb) { own.pc.w = null; own = lb; own.pc.w = e.key; } } // move into the lounge when it has a free bed
        e.bedI = own ? own.i : null;
        if (e.bedI != null) { // go to the front of the bed (the side its foot faces) and sleep there
          const bi = e.bedI, d = (builds.get(bi)?.top?.dir || 0) & 3, bx = bi % W, by = Math.floor(bi / W);
          const fx = bx + Math.round(-Math.sin(d * Math.PI / 2)), fy = by + Math.round(Math.cos(d * Math.PI / 2));
          const front = inMap(fx, fy) && !blockedFor(idx(fx, fy), false) ? idx(fx, fy) : null;
          if (front != null ? tileOf(e) === front : (tileOf(e) === bi || reachN(bi).includes(tileOf(e)))) { e.sleeping = isNight() || hMorn; hold(); return; }
          const found = search(e, (i) => (front != null ? (i === front ? i : null) : (i === bi || reachN(bi).includes(i) ? i : null)), 3000);
          if (found) { walkTo(found.step); return; }
          e.bedI = null; // can't be reached: try another next time
        }
        if (isNight() && !hMorn && e.role !== 'guard') { // no bed to go to (fighters don't huddle): huddle by the nearest guard post with a guard assigned, else a fire, else the player
          const posts = items('post').filter((q) => !q.lv).sort((a, b) => dist(a, e) - dist(b, e)), gp = posts.find((q) => q.pc.w && heroes.get(q.pc.w)?.dead <= 0 && !heroes.get(q.pc.w)?.banished) || posts[0]; // the nearest manned post, else the nearest post
          const fs1 = fires().filter((q) => !q.lv).sort((a, b) => dist(a, e) - dist(b, e))[0], shelter = gp || (fs1 && dist(fs1, e) < 40 ? fs1 : lead);
          if (dist(shelter, e) > 2.5) { const f = search(e, (i) => (dist(centreOf(i), shelter) < 2.5 ? i : null), 3000); if (f) { walkTo(f.step); return; } }
          hold(); e.job = null; if (dist(shelter, e) <= 2.5) e.sleeping = true; return;
        }
      }
      if (e.role === 'hunter' && isNight() && !onDuty(e)) { // off the hunt at night: wait beside the nearest guard post
        const gp = items('post').filter((q) => !q.lv).sort((a, b) => dist(a, e) - dist(b, e))[0];
        if (gp) { if (dist(gp, e) > 3) { const f = search(e, (i) => (dist(centreOf(i), gp) < 2.8 ? i : null), 3000); if (f) { walkTo(f.step); return; } } else { hold(); return; } }
      }
      if (e.role === 'guard' && !mineOf(e.key, 'post').length) { const empty = items('post').filter((s) => !s.lv && !s.pc.w && !seen(s) && !Object.values(clan).some((c) => (c.posts || []).some((m) => m.i === s.i && m.lv === s.lv))).sort((a, b) => dist(a, e) - dist(b, e))[0]; if (empty) assignTo(empty, e.key); } // a guard with no post takes an empty one
      if (e.role === 'guard' && armourCare(e, walkTo, hold)) return;
      // Guards on duty stand watch near the player instead of working. Guards swap day and night shifts each day.
      if (onDuty(e)) {
        const post = myPost || stations('post').filter((q) => !q.lv && !pieceOf(q, 'post')?.w && dist(q, lead) < 22).sort((a, b) => dist(a, e) - dist(b, e))[0];
        const watch = post || lead; // guards stand at a guard post if there is one, otherwise by you
        if (dist(e, watch) > (post ? 2.4 : 5)) { const found = search(e, (i) => (dist(centreOf(i), watch) < (post ? 2 : 4) ? i : null), 4000); if (found) walkTo(found.step); }
        else { if (post && !e.onPost) climb(e, post); hold(); }
        return;
      }
      if ((e.kidUntil || 0) > dayNum()) { // a child plays near home and does no work until it has grown a little
        if (dist(e, lead) > 5) { const f = search(e, (i) => (dist(centreOf(i), lead) < 3.5 ? i : null), 3000); if (f) walkTo(f.step); } else hold();
        return;
      }
      // 2. Too far from you: come back, and keep coming until properly close (so they don't bounce at the edge).
      const farWork = e.role === 'builder' && (missing().some((b) => !b.wait) || damaged().length > 0);
      if (e.hunting || farWork) e.returning = false;
      else if (dist(e, lead) > 15) e.returning = true;
      else if (dist(e, lead) < 6) e.returning = false;
      if (e.returning) {
        const found = search(e, (i) => (dist(centreOf(i), lead) < 4 ? i : null), 9000);
        if (found) { walkTo(found.step); return; }
        e.returning = false;
      }
      if (farm(e, lead, walkTo, hold, list)) return;
      if (e.role === 'farmer' && plantMore(e, lead, walkTo, hold)) return;
      const hasBuilder = Object.values(clan).some((c) => c.role === 'builder' && !c.banished), mayBuild = e.role === 'builder' || !hasBuilder, supplier = mayBuild || e.role === 'lumberjack' || e.role === 'miner';
      // Give up on a job that is going nowhere.
      if (e.job != null && time - e.jobAt > (e.jobLim || (e.hunting ? 30 : 12))) { e.skip.set(e.job, time + 40); e.job = null; }
      const ids = islandIds(), here = ids[tileOf(e)]; // a builder sees everything unbuilt on its whole island; the others only what is near the player
      const building = missing().filter((b) => (e.role === 'builder' ? ids[b.i] === here : Math.abs(b.x - lead.x) < 13 && Math.abs(b.y - lead.y) < 13))
        .sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y));
      if (supplier) { // the next batch of up to 12 pieces: draw what it costs from the connected chests
        const need = {}; for (const b of building.slice(0, 12)) for (const [k, n] of Object.entries(BUILD[b.k].cost)) need[k] = (need[k] || 0) + n * (b.n - b.level);
        let took = ''; for (const [k, n] of Object.entries(need)) { const lack = n - (stock[k] || 0); if (lack > 0) { const g = pullFromChests(e, k, lack); if (g) took += `${g}${ITEMS[k].icon} `; } }
        if (took) float(e.x, e.y - 0.9, `${e.p.label} drew ${took}`, '#d6ffe9');
      }
      // 3. You're at the house site: put up the next piece the bots can afford.
      const solidPiece = (b) => b.slot === 'tile' || b.k === 'fire';
      const piece = !mayBuild ? null : building.find((b) => !b.wait && affordable(b.k) && (!solidPiece(b) || clearOf(b.i)) && !others(e).some((o) => o.job === b.key) && !(e.skip.get(b.key) > time));
      if (piece) {
        e.hunting = false;
        if (e.job !== piece.key) { e.job = piece.key; e.jobAt = time; e.jobLim = e.role === 'builder' ? 15 + dist(e, centreOf(piece.i)) / 2 : 0; }
        const c = centreOf(piece.i), d = dist(e, c), targetLv = piece.lv || 0, atLv = (e.lv || 0) === targetLv || ((piece.slot === 'floor' || piece.slot === 'roof') && Math.abs((e.lv || 0) - targetLv) <= 1);
        e.sel = piece.k;
        if (atLv && d < 2.3 && d > 0.85) {
          face(c); hold();
          if (e.cool <= 0 && (!solidPiece(piece) || clearOf(piece.i))) {
            if (piece.slot !== 'edge' && !targetLv) { nodeT[piece.i] = 0; nodeA[piece.i] = 0; changed.add(piece.i); }
            for (const [k, n] of Object.entries(BUILD[piece.k].cost)) stock[k] -= n;
            if (!addPiece(piece.i, piece.k, piece.side, piece.slot === 'tile', targetLv, piece.dir || 0, piece.own)) { e.skip.set(piece.key, time + 20); e.job = null; return; }
            e.cool = 1.2 * (e.role === 'builder' ? 0.7 : 1) * (1 - 0.03 * (clan[e.key]?.attr?.wit || 0)); e.swing = 0.18; e.job = null;
            float(c.x, c.y - 0.5, `${e.p.label} built ${ITEMS[piece.k].icon}`, '#d6ffe9');
            if (!missing().length) hub.tellAll('The building is finished!');
          }
          return;
        }
        const needLv = (piece.slot === 'floor' || piece.slot === 'roof') && !hasFloorAt(piece.i, targetLv) ? Math.max(0, targetLv - 1) : targetLv;
        const found = searchLv(e, (i, lv) => {
          if (lv !== needLv) return null;
          const dd = dist(centreOf(i), c); return dd < 2.1 && dd > 0.9 ? i : null;
        }, e.role === 'builder' ? 20000 : 2500);
        if (found) walkTo(found.step, found.stepLv); else e.skip.set(piece.key, time + 20);
        return;
      }
      // 3b. Nothing to put up: a builder mends what is damaged.
      if (mayBuild && e.role === 'builder' && !(e.repairSkip > time)) {
        const bad = damaged().filter((d) => !(e.skip.get(9e8 + d.i) > time) && ids[d.i] === here).sort((a, b) => dist(a, e) - dist(b, e))[0];
        if (bad) {
          const c = centreOf(bad.i), mat = Object.keys(BUILD[bad.k].cost)[0];
          if (!drawFor(e, { [mat]: 1 })) e.skip.set(9e8 + bad.i, time + 30);
          else if (dist(e, c) < 2.3) {
            face(c); hold();
            if (e.cool <= 0) { stock[mat]--; bad.p.hp = bad.max; e.cool = 1.2; e.swing = 0.18; e.job = null; float(c.x, c.y - 0.5, `${e.p.label} mended ${ITEMS[bad.k].icon}`, '#d6ffe9'); }
            return;
          } else {
            const fnd = search(e, (i) => { const dd = dist(centreOf(i), c); return dd < 2.1 && dd > 0.9 ? i : null; }, 20000);
            if (fnd) { walkTo(fnd.step); return; }
            e.skip.set(9e8 + bad.i, time + 30);
          }
        }
      }
      // If bot is on an upper floor and needs to gather/return on ground, head down stairs first.
      if ((e.lv || 0) > 0) {
        const down = searchLv(e, (i, lv) => (lv === 0 ? i : null), 2000);
        if (down) { walkTo(down.step, down.stepLv); return; }
      }
      // 4. Mine whatever is around: first what the house still needs.
      const short = {}; // what the next batch still lacks after drawing from every chest: only that is worth going out to gather
      for (const b of building.slice(0, 12)) for (const [k, n] of Object.entries(BUILD[b.k].cost)) short[k] = (short[k] || 0) + n * (b.n - b.level);
      for (const k of Object.keys(short)) if ((stock[k] || 0) >= short[k] || !supplier) delete short[k];
      e.hunting = Object.keys(short).length > 0; // something is missing: go and find it, however far
      const gshort = short;
      // 4b. Store surplus into the connected chests, from where you stand.
      const surplus = Object.entries(stock).map(([k, n]) => [k, n - (short[k] || 0)]).filter(([, n]) => n > 0);
      if (surplus.reduce((a, [, n]) => a + n, 0) >= 8) {
        let put = '';
        for (const [k, n] of surplus) if (pushToChests(e, k, n)) { stock[k] -= n; if (!stock[k]) delete stock[k]; put += `${n}${ITEMS[k].icon} `; }
        if (put) float(e.x, e.y - 0.9, `${e.p.label} stored ${put}`, '#d6ffe9');
      }
      const taken = new Set(others(e).map((o) => o.job));
      const wantWood = clanTotal('wood', e) < TARGET.wood, wantStone = clanTotal('stone', e) < TARGET.stone, wantMetal = clanTotal('metal', e) < TARGET.metal;
      const roleMatch = (n) => {
        if (e.food < 4) return nodeT[n] === BUSH;
        if (e.role === 'lumberjack') return nodeT[n] === TREE && wantWood;
        if (e.role === 'miner') return ((nodeT[n] === ROCK || nodeT[n] === BOULDER) && wantStone) || (nodeT[n] === ORE && wantMetal);
        if (e.role === 'farmer') return nodeT[n] === BUSH;
        return e.role === 'builder' && Object.keys(gshort).length > 0; // cooks, guards and hunters don't gather; a builder only fetches what a job needs
      };
      const ok = (n, wanted, byRole) => nodeT[n] && !(nodeT[n] === BOULDER && nodeA[n] <= 0) && roomFor(n) && !taken.has(n) && !(e.skip.get(n) > time) && dist(centreOf(n), lead) < (wanted ? 45 : 13) && (!wanted || GIVES[nodeT[n]].some((k) => gshort[k])) && (!byRole || roleMatch(n));
      let job = e.job != null && nodeT[e.job] && roomFor(e.job) && dist(centreOf(e.job), lead) < (e.hunting ? 46 : 15) ? e.job : null;
      if (job != null && reachN(job).includes(tileOf(e))) {
        const type = nodeT[job];
        e.sel = toolFor(type); face(centreOf(job));
        hold();
        if (e.cool <= 0) { e.cool = (0.55 + BOT_SLOW) * (e.role === 'lumberjack' || e.role === 'miner' ? 0.7 : 1); e.swing = 0.18; e.jobAt = time; gather(e, job, ITEMS[e.sel], list); if (!nodeT[job]) e.job = null; }
        return;
      }
      let found = job != null ? search(e, (i) => (reachN(job).includes(i) ? job : null), e.hunting ? 7000 : 1400) : null;
      for (const wanted of Object.keys(gshort).length ? [true, false] : [false]) {
        if (!found) found = search(e, (i) => reachN(i).find((n) => ok(n, wanted, true)) ?? null, wanted ? 7000 : 1400);
        if (!found && e.role === 'builder' && wanted) found = search(e, (i) => reachN(i).find((n) => ok(n, wanted, false)) ?? null, wanted ? 7000 : 1400);
      }
      if (found) {
        if (e.job !== found.hit) { e.job = found.hit; e.jobAt = time; }
        e.sel = toolFor(nodeT[found.hit]);
        if (found.step !== tileOf(e) || !reachN(found.hit).includes(tileOf(e))) walkTo(found.step);
        else walkTo(tileOf(e));
        return;
      }
      // 5. Nothing left nearby: stay with you (and now and then trade with a bot living in its own camp).
      e.job = null; e.hunting = false;
      if (Math.random() < 0.1) { const camper = others(e).find((o) => o.banished && dist(o, e) < 6); if (camper) tradeWith(camper); }
      if (dist(e, lead) > 3) { const f = search(e, (i) => (dist(centreOf(i), lead) < 2.5 ? i : null)); if (f) walkTo(f.step); }
    }

    // ---- The clan: lives of the bots ----
    const heroOf = (p) => [...heroes.values()].find((h) => h.p === p);
    const onDuty = (e) => postNow(e) ? true : e.role === 'guard' && (!mineOf(e.key, 'post').length && ((isNight() ? 0 : 1) + (clan[e.key]?.n || 0) + dayNum()) % 2 === 0); // two guards swap day and night each day
    const newBotObj = (n) => ({ id: '#b' + n, num: n, label: 'B' + n, tag: 'B' + n, color: BOT_PAL[(n - 1) % BOT_PAL.length], bot: true, connected: true, input: { x: 0, y: 0, x2: 0, y2: 0 } });
    function ensureClanBots() { // bots born in earlier sessions come back with the world
      if (!Array.isArray(hub.bots)) return;
      for (const [id, c] of Object.entries(clan)) if (!hub.bots.some((b) => b.id === id) && hub.bots.length < CLAN_MAX) hub.bots.push(newBotObj(c.n));
    }
    function pickCamp(list) {
      const ref = humansOf(list)[0] || spawn, taken = Object.values(clan).map((c) => c.camp).filter(Boolean);
      for (let tries = 0; tries < 400; tries++) {
        const a = Math.random() * Kit.TAU, d = Kit.rand(22, 45), x = Math.floor(ref.x + Math.cos(a) * d), y = Math.floor(ref.y + Math.sin(a) * d);
        if (!inMap(x, y) || !inMap(x + 1, y) || terrain[idx(x, y)] === WATER || terrain[idx(x + 1, y)] === WATER || nodeT[idx(x, y)] || nodeT[idx(x + 1, y)] || builds.has(idx(x, y)) || builds.has(idx(x + 1, y))) continue;
        if (taken.some((c) => Math.hypot(c.x - x, c.y - y) < 12)) continue;
        return { x: x + 0.5, y: y + 0.5 };
      }
      return null;
    }
    function fight(e, threats, list, walkTo, face) {
      const m = threats.reduce((a, b) => (dist(a, e) < dist(b, e) ? a : b));
      e.sel = 'sword'; e.job = null; e.sleeping = false;
      if (dist(m, e) - m.r < 1.2) { face(m); if (e.cool <= 0) swing(e, ITEMS.sword, list); return; }
      const t = tileOf(m), found = search(e, (i) => (i === t || reachN(t).includes(i) ? i : null));
      if (found) walkTo(found.step); else e.fightSkip = time + 8;
    }
    function shoot(e, m, list) { // hunters are archers
      if (e.cool > 0) return;
      e.cool = (1.3 + BOT_SLOW) * (1 - 0.04 * (clan[e.key]?.attr?.agi || 0)); e.swing = 0.18; e.aim = Math.atan2(m.y - e.y, m.x - e.x);
      float((e.x + m.x) / 2, (e.y + m.y) / 2, '➶', '#e8d8a8');
      hitMob(m, BOT_DMG + 1 + Math.floor((clan[e.key]?.attr?.str || 0) / 3), e, list);
    }
    function hunt(e, list, walkTo, face) {
      const deer = mobs.filter((m) => (m.kind === 'deer' || (e.role === 'hunter' && m.kind === 'wolf')) && dist(m, e) < (e.role === 'hunter' ? 80 : 30)).sort((a, b) => dist(a, e) - dist(b, e))[0];
      if (!deer) return false;
      e.sel = 'sword';
      if (e.role === 'hunter' && dist(deer, e) - deer.r > 1.6 && dist(deer, e) < 9) { face(deer); shoot(e, deer, list); return true; }
      if (dist(deer, e) - deer.r < 1.2) { face(deer); if (e.cool <= 0) swing(e, ITEMS.sword, list); return true; }
      const t = tileOf(deer), found = search(e, (i) => (i === t || reachN(t).includes(i) ? i : null), 2000);
      if (found) { walkTo(found.step); return true; }
      return false;
    }
    function armourCare(e, walkTo, hold) { // a guard with no armour, or worn armour, goes to a workbench to make or mend it
      const worn = e.inv.armor || 0;
      if (worn > 0 && (e.arm ?? 20) >= 8) return false;
      const cost = worn ? { metal: 3, fiber: 2 } : { metal: 6, fiber: 4 };
      if (!drawFor(e, cost)) return false;
      const bench = items('bench').filter((s) => !s.lv && s.pc.rep !== false).sort((a, b) => dist(a, e) - dist(b, e))[0];
      if (!bench || dist(bench, e) > 50) return false;
      if (usable(e, bench)) {
        for (const [k, n] of Object.entries(cost)) stock[k] -= n;
        if (!worn) e.inv.armor = 1; e.arm = 20; hold(); float(e.x, e.y - 0.8, '🛡️ armour ready', '#d6ffe9'); return true;
      }
      const found = search(e, (i) => (reachN(bench.i).includes(i) ? i : null), 3000);
      if (found) { walkTo(found.step); return true; }
      return false;
    }
    const takesMeat = (c) => chestTakes(c, 'food');
    function depositMeat(e) { // a hunter's catch goes straight into the connected food chest
      if (!(stock.meat > 0)) return false;
      const n = stock.meat; if (!pushToChests(e, 'meat', n)) return false;
      delete stock.meat; float(e.x, e.y - 0.9, `${e.p.label} stored ${n}🥩`, '#d6ffe9'); return true;
    }
    function cookChest(e, lead, walkTo, hold) { // a cook at its station makes stew and cooks the raw meat of every connected chest
      const station = mineOf(e.key, 'cook')[0] || [...stations('cook'), ...fires()].filter((q) => !q.lv).sort((a, b) => dist(a, e) - dist(b, e))[0];
      if (!station) return false;
      const isle = isleOf(e), sum = (k) => isle.reduce((n, [, c]) => n + (c.inv?.[k] || 0), 0);
      const atStation = stations('cook').some((q) => q.i === station.i), stewN = atStation ? Math.min(4, sum('meat'), Math.floor(sum('berry') / 2)) : 0;
      if (!sum('meat')) { if (mineOf(e.key, 'cook')[0] && !usable(e, station)) { const f = search(e, (i) => (reachN(station.i).includes(i) ? i : null), 3000); if (f) { walkTo(f.step); return true; } } return false; }
      if (!usable(e, station)) { const f = search(e, (i) => (reachN(station.i).includes(i) ? i : null), 3000); if (f) { walkTo(f.step); return true; } return false; }
      hold(); let total = 0, bowls = 0;
      if (stewN > 0) {
        const m = pullFromChests(e, 'meat', stewN), b = pullFromChests(e, 'berry', stewN * 2), n = Math.min(m, Math.floor(b / 2));
        stock.meat -= n; stock.berry -= 2 * n; if (!stock.meat) delete stock.meat; if (!stock.berry) delete stock.berry;
        if (n > 0) { pushToChests(e, 'stew', n); bowls = n; }
      }
      for (const [, c] of isleOf(e).filter(([, c]) => (c.inv?.meat || 0) > 0)) { const n = c.inv.meat, extra = Math.random() < 0.15 + (clan[e.key]?.attr?.wit || 0) * 0.08 ? 1 : 0; delete c.inv.meat; c.inv.cooked = (c.inv.cooked || 0) + n + extra; total += n + extra; }
      float(station.x, station.y - 0.5, `${e.p.label} ${bowls ? 'made ' + bowls + '🍲 ' : ''}${total ? 'cooked ' + total + '🍖' : ''}`, '#d6ffe9'); return true;
    }
    function cookAt(e, store, walkTo) { // meat becomes cooked meat next to a campfire
      const fr = [...fires(), ...stations('cook')].filter((q) => !q.lv).sort((a, b) => dist(a, e) - dist(b, e))[0];
      if (!fr || dist(fr, e) > 40) return false;
      if (usable(e, fr)) {
        const n = store.meat; delete store.meat; store.cooked = (store.cooked || 0) + n;
        e.holdUntil = time + 1.2; float(e.x, e.y - 0.6, `🍖 cooked ${n}`, '#d6ffe9'); return true;
      }
      const found = search(e, (i) => (reachN(fr.i).includes(i) ? i : null), 3000);
      if (found) { walkTo(found.step); return true; }
      return false;
    }
    function tradeWith(camper) { // a bot from a camp swaps 4 of its biggest pile for 4 of something it lacks
      const give4 = Object.entries(camper.inv).filter(([k, n]) => n >= 12 && ITEMS[k] && !ITEMS[k].dmg && !ITEMS[k].build).sort((a, b) => b[1] - a[1])[0];
      const want = ['wood', 'stone', 'fiber', 'berry', 'cooked'].find((k) => (camper.inv[k] || 0) < 6 && (stock[k] || 0) >= 10);
      if (!give4 || !want || give4[0] === want) return false;
      camper.inv[give4[0]] -= 4; stock[give4[0]] = (stock[give4[0]] || 0) + 4; stock[want] -= 4; camper.inv[want] = (camper.inv[want] || 0) + 4;
      float(camper.x, camper.y - 0.8, `🤝 ${ITEMS[give4[0]].icon}↔${ITEMS[want].icon}`, '#ffd166');
      return true;
    }
    // A banished bot lives on its own: it builds a small camp (two bases, a fire and a bed) from what it gathers, eats, drinks, sleeps and fights.
    function campThink(e, list, inp) {
      const hold = () => { e.holdUntil = time + 1.2; };
      const walkTo = (step) => { e.goal = centreOf(step); };
      const face = (o) => { e.aim = Math.atan2(o.y - e.y, o.x - e.x); inp.x2 = Math.cos(e.aim) * 0.4; inp.y2 = Math.sin(e.aim) * 0.4; };
      if (!e.camp) { e.camp = pickCamp(list); if (!e.camp) { e.banished = false; return; } }
      const camp = e.camp, A = idx(Math.floor(camp.x), Math.floor(camp.y)), B = A + 1;
      if (e.hp < MAXHP * 0.4) e.resting = true; else if (e.hp >= MAXHP * 0.75) e.resting = false;
      const threats = mobs.filter((m) => m.kind !== 'deer' && dist(m, e) < 8 && (!e.resting || dist(m, e) - m.r < 1.4) && !(e.fightSkip > time && dist(m, e) > 2.5));
      if (threats.length) return fight(e, threats, list, walkTo, face);
      if (!isNight()) e.sleeping = false;
      if (e.food < 4) {
        for (const fk of FOODS) if ((e.inv[fk] || 0) > 0) { e.inv[fk]--; e.food = Math.min(MAXFOOD, e.food + ITEMS[fk].food); float(e.x, e.y - 0.6, ITEMS[fk].icon, '#d6ffe9'); return; }
        if (hunt(e, list, walkTo, face)) return;
      }
      if (e.inv.meat > 0 && cookAt(e, e.inv, walkTo)) return;
      if ((e.thirst ?? MAXTHIRST) < 4) {
        if (reachN(tileOf(e)).some((n) => terrain[n] === WATER || builds.get(n)?.top?.k === 'well')) { hold(); e.thirst = MAXTHIRST; float(e.x, e.y - 0.6, '💧', '#4cc9f0'); return; }
        const w = search(e, (i) => (reachN(i).some((n) => terrain[n] === WATER) ? i : null), 3000);
        if (w) { walkTo(w.step); return; }
      }
      if (isNight() && isBaseAt(B)) {
        if (dist(centreOf(B), e) < 1.5) { e.sleeping = true; hold(); return; }
        const found = search(e, (i) => (i === B || reachN(B).includes(i) ? i : null), 2000);
        if (found) { walkTo(found.step); return; }
      }
      if (e.resting) { hold(); return; }
      // Build the camp from its own materials.
      const need = [];
      if (!isBaseAt(A)) need.push([A, 'base']); else if (!builds.get(A).top) need.push([A, 'fire']);
      if (!isBaseAt(B)) need.push([B, 'base']); else if (!builds.get(B).top) need.push([B, 'bed']);
      const pay = (k) => Object.entries(BUILD[k].cost).every(([it, n]) => (e.inv[it] || 0) >= n);
      const ready1 = need.find(([i, k]) => pay(k) && (BUILD[k].slot === 'base' || isBaseAt(i)));
      if (ready1) {
        const [i, k] = ready1, c = centreOf(i), d = dist(e, c);
        if (d < 2.3 && d > 0.85) {
          face(c); hold();
          if (e.cool <= 0) { for (const [it, n] of Object.entries(BUILD[k].cost)) e.inv[it] -= n; addPiece(i, k, 4, false, 0, 0); e.cool = 1.2; e.swing = 0.18; }
          return;
        }
        const found = search(e, (q) => { const dd = dist(centreOf(q), c); return dd < 2.1 && dd > 0.9 ? q : null; }, 2000);
        if (found) { walkTo(found.step); return; }
      }
      if (need.length) { // gather what is missing near the camp
        const lack = {};
        for (const [, k] of need) for (const [it, n] of Object.entries(BUILD[k].cost)) lack[it] = (lack[it] || 0) + n;
        for (const it of Object.keys(lack)) if ((e.inv[it] || 0) >= lack[it]) delete lack[it];
        const okNode = (n) => nodeT[n] && dist(centreOf(n), camp) < 22 && GIVES[nodeT[n]].some((it) => lack[it]) && !(e.skip.get(n) > time) && !others(e).some((o) => o.job === n);
        const found = search(e, (i) => reachN(i).find(okNode) ?? null, 4000);
        if (found) {
          if (reachN(found.hit).includes(tileOf(e))) {
            e.job = found.hit; e.sel = toolFor(nodeT[found.hit]); face(centreOf(found.hit)); hold();
            if (e.cool <= 0) { e.cool = (0.55 + BOT_SLOW) * (e.role === 'lumberjack' || e.role === 'miner' ? 0.7 : 1); e.swing = 0.18; gather(e, found.hit, ITEMS[e.sel], list); if (!nodeT[found.hit]) e.job = null; }
          } else walkTo(found.step);
          return;
        }
      }
      // Camp is done (or nothing to gather): berries when hungry, now and then a trip to trade, otherwise stay close to the fire.
      if (e.food < 6) {
        const bush = search(e, (i) => reachN(i).find((n) => nodeT[n] === BUSH && dist(centreOf(n), camp) < 25) ?? null, 3000);
        if (bush) { if (reachN(bush.hit).includes(tileOf(e))) { e.sel = 'hand'; face(centreOf(bush.hit)); hold(); if (e.cool <= 0) { e.cool = 0.8; gather(e, bush.hit, ITEMS.hand, list); } } else walkTo(bush.step); return; }
      }
      if (!(e.tripUntil > time) && Math.random() < 0.004) e.tripUntil = time + 45;
      if (e.tripUntil > time) {
        const mate = list.find((o) => o !== e && !o.banished && o.dead <= 0);
        if (mate) {
          if (dist(mate, e) < 4) { tradeWith(e) || tradeWith(e); e.tripUntil = 0; return; }
          const found = search(e, (i) => (dist(centreOf(i), mate) < 3 ? i : null), 9000);
          if (found) { walkTo(found.step); return; }
        }
      }
      if (dist(e, camp) > 5) { const found = search(e, (i) => (dist(centreOf(i), camp) < 3 ? i : null), 6000); if (found) walkTo(found.step); }
      else if (Math.random() < 0.3) { const t = freeNear(camp.x + Kit.rand(-3, 3), camp.y + Kit.rand(-3, 3)); walkTo(idx(Math.floor(t.x), Math.floor(t.y))); }
    }
    function giveBirth(mother) {
      const n = Math.max(0, ...Object.values(clan).map((c) => c.n || 0)) + 1;
      if (Object.keys(clan).length >= CLAN_MAX || !Array.isArray(hub.bots)) return;
      clan['#b' + n] = { n, g: Math.random() < 0.5 ? 'm' : 'f', banished: false, camp: null, preg: 0, kid: dayNum() + 2 };
      const mAttr = clan[mother.key]?.attr; clan['#b' + n].attr = rollAttr(null, mAttr); clan['#b' + n].role = roleFromAttr(clan['#b' + n].attr, mother.role); clan['#b' + n].parents = [mother.p.label];
      hub.bots.push(newBotObj(n));
      float(mother.x, mother.y - 1, '👶 A baby bot!', '#ffd1e8');
      hub.tellAll(`${mother.p.label} had a child: B${n} joined the clan`);
      save();
    }
    function conceive(list) { // at nightfall, by chance, a bot that has a mate close by becomes pregnant, if there is room (beds) for another
      const adults = list.filter((e) => e.p.bot && !e.banished && e.dead <= 0);
      const cap = Math.min(CLAN_MAX, 8 + stations('bed').length);
      let total = Object.keys(clan).length + adults.filter((e) => e.preg > 0).length;
      for (const f of adults.filter((e) => e.gender === 'f' && !(e.preg > 0))) {
        if (total >= cap) break;
        if (f.food >= 4 && adults.some((m) => m.gender === 'm' && dist(m, f) < 10) && Math.random() < 0.25) { f.preg = DAY; total++; hub.tellAll(`${f.p.label} is expecting`); }
      }
    }
    function newDawn(list) { // by chance, a bot takes up a different job
      for (const e of list) { // a point to spend each dawn; one left unspent for 10 days is spent by the bot itself, for good
        const c = e.p.bot && clan[e.key]; if (!c?.attr) continue;
        (c.ptsDays = c.ptsDays || []).push(dayNum());
        while (c.ptsDays.length && dayNum() - c.ptsDays[0] >= 10) {
          c.ptsDays.shift();
          const open = Object.keys(c.attr).filter((k) => c.attr[k] < ATTR_CAP); if (!open.length) continue;
          const main = ATTR_MAIN[e.role], k = main && open.includes(main) && Math.random() < 0.6 ? main : Kit.pick(open);
          c.attr[k]++; hub.tellAll(`${e.p.label} put a point into ${k} by itself`);
        }
        c.pts = c.ptsDays.length;
      }
    }
    let clanIn = 0;
    function clanTick(list, dt) {
      if ((clanIn -= dt) > 0) return; clanIn = 1;
      reclaimPosts();
      for (const kind of Object.keys(ITEM_KINDS)) for (const it of items(kind)) { const w = it.pc.w; if (w && (!clan[w] || heroes.get(w)?.banished)) { assignTo(it, null); } }
      for (const e of list) if (e.p.bot && !e.banished) releaseWrongPosts(e);
      if (Object.keys(hostStash).length) { const hh = list.find((h) => !h.p.bot && h.p.id === hub.hostId); if (hh) { for (const [k, n] of Object.entries(hostStash)) give(hh, k, n); hostStash = {}; hub.tell(hh.p.id, 'Everything from the old chests is now in your bag'); save(); } }
      for (const e of list) if (e.p.bot && e.preg > 0 && !e.banished && (e.preg -= 1) <= 0) { e.preg = 0; giveBirth(e); }
      const deer = mobs.filter((m) => m.kind === 'deer');
      for (const m of deer) if (m.breed > 0) m.breed -= 1;
      if (deer.length < 9) for (let i = 0; i < deer.length; i++) for (let j = i + 1; j < deer.length; j++) {
        const a = deer[i], b = deer[j];
        if (!(a.breed > 0) && !(b.breed > 0) && dist(a, b) < 1.8 && Math.random() < 0.1) {
          a.breed = b.breed = 90;
          const k = MOBS.deer;
          mobs.push({ kind: 'deer', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: k.r, hp: k.hp, maxHp: k.hp, dir: Math.random() * Kit.TAU, wander: 0, cool: 0, flash: 0, scared: 0, stuck: 0, lurk: 0, nerve: 0, breed: 90 });
          return;
        }
      }
    }
    // The host can send a bot away to live in its own camp (with a tenth of the stock), or call it back.
    function banishBot(p, key) {
      const e = heroOf(p), b = heroes.get(key);
      if (!e || !isHost(e) || !b || !b.p.bot) return false;
      if (b.banished) {
        for (const [k, n] of Object.entries(b.inv)) stock[k] = (stock[k] || 0) + n;
        b.inv = {}; b.banished = false; b.camp = null; b.job = null;
        hub.tellAll(`${b.p.label} was called back to the clan`);
      } else {
        for (const [k, n] of Object.entries(stock)) { const t = Math.floor(n * 0.1); if (t > 0) { give(b, k, t); stock[k] -= t; } }
        b.banished = true; b.camp = null; b.job = null; b.sleeping = false; b.preg = 0;
        hub.tellAll(`${b.p.label} was banished and will start its own camp`);
      }
      save(); return true;
    }
    function banPlayer(p, acct) {
      const e = heroOf(p);
      if (!e || !isHost(e)) return false;
      if (acct === e.key) { hub.tell(p.id, "You can't banish yourself"); return false; }
      if (banned[acct]) { delete banned[acct]; hub.tellAll(`${nameOfKey(acct)} may play again`); save(); return true; }
      const t = [...heroes.values()].find((h) => !h.p.bot && h.key === acct), ch = chars[acct], name = nameOfKey(acct);
      const inv = Object.fromEntries(Object.entries((t ? t.inv : ch?.inv) || {}).filter(([, n]) => n > 0));
      const at = freeNear(t ? t.x : ch?.x ?? spawn.x, t ? t.y : ch?.y ?? spawn.y);
      if (Object.keys(inv).length) bags.push({ x: +at.x.toFixed(2), y: +at.y.toFixed(2), inv, owner: name }); // their things stay in the world
      if (t) { hub.tell(t.p.id, 'The host banished you from this world.'); hub.kick?.(t.p.id); heroes.delete(acct); }
      if (ch) { ch.inv = {}; ch.bed = null; }
      for (const b of builds.values()) if (b.own === acct) delete b.own; // their buildings are free for everyone now
      if (custom) custom = housePlan().map((b) => toArr(b.own === acct ? { ...b, own: 0 } : b));
      banned[acct] = name; replan();
      hub.tellAll(`${name} was banished`); save(); return true;
    }
    function clanList(p) {
      const e = heroOf(p), host = !!e && isHost(e), out = [];
      for (const [key, c] of Object.entries(clan)) {
        const b = heroes.get(key), sex = c.g === 'f' ? '♀' : '♂';
        const detail = c.banished ? 'Banished: lives in its own camp' : b?.preg > 0 ? 'Expecting a child' : b?.dead > 0 ? 'Down' : b ? `${Math.ceil(b.hp)}hp · ${b.resting ? 'resting' : b.sleeping ? 'asleep' : onDuty(b) ? 'on guard' : 'working'}` : 'away';
        out.push({ kind: 'clan', what: 'bot', id: key, icon: c.banished ? '⛺' : '🤖', name: `B${c.n} ${sex} ${c.role}`, detail, hint: host ? (c.banished ? 'ENTER: call back to the clan' : 'ENTER: banish to its own camp') : 'Only the host can banish' });
      }
      const keys = new Set([...Object.keys(chars), ...Object.keys(banned), ...[...heroes.values()].filter((h) => !h.p.bot).map((h) => h.key)]);
      for (const k of keys) {
        if (e && k === e.key) continue;
        const on = [...heroes.values()].some((h) => !h.p.bot && h.key === k);
        out.push({ kind: 'clan', what: 'player', id: k, icon: banned[k] ? '🚫' : '🧑', name: nameOfKey(k), detail: banned[k] ? 'Banished' : on ? 'Online' : 'Away', hint: host ? (banned[k] ? 'ENTER: let them play again' : 'ENTER: banish this player') : 'Only the host can banish' });
      }
      return out;
    }
    // Orders given to a bot you are looking at: its job, wait here or follow, banish.
    function orderBot(p, key, what) {
      const e = heroOf(p), b = heroes.get(key);
      if (!e || !b || !b.p.bot || b.banished) return false;
      if (what.startsWith('role:')) {
        if (!isHost(e) && b.follow && b.follow !== e.key) return hub.tell(p.id, `${b.p.label} is with someone else`), false;
        const r = what.slice(5); if (!ALL_ROLES.includes(r)) return false;
        b.role = r; b.job = null; hub.tell(p.id, `${b.p.label} is now a ${r}`);
      }
      else if (what === 'follow') { b.follow = e.key; b.stay = false; b.homed = false; b.job = null; hub.tell(p.id, `${b.p.label} follows you`); }
      else if (what === 'free') { b.follow = null; b.stay = false; b.homed = false; b.job = null; hub.tell(p.id, `${b.p.label} stays with whoever is nearest`); }
      else if (what === 'here') { b.follow = null; b.stay = false; b.homed = true; b.autoHome = false; b.job = null; b.home = { x: e.x, y: e.y }; hub.tell(p.id, `${b.p.label} will work around here`); }
      else if (what === 'stay') { b.stay = true; b.job = null; hub.tell(p.id, `${b.p.label} will wait here`); }
      else return false;
      save(); return true;
    }
    // ---- The bot card: role, attributes, post and free time ----
    function botCard(p, key) {
      const b = heroes.get(key), c = clan[key]; if (!b || !c?.attr) return null;
      const fit = fitList(c.attr), undo = c.undo || [], post = mineOf(key, 'post')[0];
      const saved = {}; for (const k of ATTRS) saved[k] = c.attr[k] - undo.filter((u) => u.k === k).length;
      return { key, name: b.p.label, role: b.role, attr: { ...c.attr }, saved, pts: c.ptsDays?.length || 0, lv: ATTRS.reduce((t, k) => t + c.attr[k], 0), rank: fit.findIndex((x) => x[0] === b.role) + 1, tends: fit[0][0],
        parents: c.parents || [], hp: b.hp / MAXHP, food: (b.food ?? MAXFOOD) / MAXFOOD, thirst: (b.thirst ?? MAXTHIRST) / MAXTHIRST, post: post ? nameOf(post) : 'none',
        follow: b.stay ? 3 : b.follow ? 0 : b.homed && !b.autoHome ? 2 : 1, state: b.dead > 0 ? 'down' : b.sleeping ? 'asleep' : b.resting ? 'resting' : b.banished ? 'in its own camp' : 'awake' };
    }
    function releaseWrongPosts(b) { // a bot whose role no longer fits lets go of its station
      for (const [kind, role] of [['post', 'guard'], ['cook', 'cook'], ['plot', 'farmer']]) for (const s of mineOf(b.key, kind)) if (b.role !== role && !(kind === 'post' && b.role === 'hunter' && s.pc.tier === 2)) assignTo(s, null);
    }
    function botAdjust(p, key, row, d) { // returns { conflict } when a post is held by someone else (TRANSFER)
      const b = heroes.get(key), c = clan[key], e = heroOf(p); if (!b || !c?.attr || !e) return {};
      if (row === 'role') { const r = cyc(ALL_ROLES, b.role, d); if (orderBot(p, key, 'role:' + r)) releaseWrongPosts(b); }
      else if (ATTRS.includes(row)) {
        c.undo = c.undo || [];
        if (d > 0) { if (c.ptsDays?.length && c.attr[row] < ATTR_CAP) { c.attr[row]++; c.undo.push({ k: row, day: c.ptsDays.shift() }); } }
        else { const at = c.undo.map((u) => u.k).lastIndexOf(row); if (at >= 0) { c.attr[row]--; c.ptsDays.unshift(c.undo.splice(at, 1)[0].day); } }
        c.pts = c.ptsDays.length;
      } else if (row === 'post') {
        const posts = [null, ...items('post').filter((q) => !q.lv)], cur = mineOf(key, 'post')[0] || null;
        const next = cyc(posts, posts.find((q) => q && cur && q.i === cur.i) || null, d);
        if (next && !(b.role === 'guard' || (b.role === 'hunter' && next.pc.tier === 2))) { hub.tell(p.id, 'Only guards stand a post (archers need a watchtower)'); return {}; }
        if (next && next.pc.w && next.pc.w !== key && overlapSh(next.pc.sh, 'both')) return { conflict: { ref: { kind: 'post', i: next.i, lv: next.lv }, key, label: heroes.get(next.pc.w)?.p.label || 'someone', at: nameOf(next), when: 'stands there now' } };
        for (const q of mineOf(key, 'post')) assignTo(q, null);
        if (next) assignTo(next, key);
      } else if (row === 'follow') {
        const st = ['follow', 'free', 'here', 'stay'], cur = botCard(p, key).follow;
        orderBot(p, key, st[(cur + d + 4) % 4]);
      }
      save(); return {};
    }
    function clanAct(p, what, id) { return what === 'bot' ? banishBot(p, id) : what === 'player' ? banPlayer(p, id) : false; }

    // ---- The house: an outline at the middle of the island that you and the bots can build ----
    const PLAN = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
      if ((Math.abs(dx) === 2 || Math.abs(dy) === 2) && !(dx === 0 && dy === 2)) PLAN.push([dx, dy, 'wall']);
    PLAN.push([-1, -1, 'bed'], [1, -1, 'fire'], [0, 2, 'door']);
    const housePlan = () => (custom || PLAN.map(([dx, dy, k]) => [Math.floor(spawn.x) + dx, Math.floor(spawn.y) + dy, k, 1]))
      .map(([x, y, k, n, side, lv = 0, dir = 0, own]) => {
        side = side == null ? undefined : side;
        const slot = BUILD[k].slot === 'base' ? 'base' : (BUILD[k].slot === 'floor' || BUILD[k].slot === 'roof') ? BUILD[k].slot : side === undefined ? 'tile' : BUILD[k].slot; // 'tile' = an old whole-tile block
        const i = idx(x, y);
        return { x, y, k, n, i, side, lv: lv | 0, dir: dir & 3, own: own || undefined, slot, key: 1e6 + ((lv | 0) * WH + i) * 8 + (slot === 'edge' ? 1 + side : slot === 'top' ? 5 : (slot === 'floor' || slot === 'roof') ? 7 : slot === 'base' ? 0 : 6) };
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
      else if (b.slot === 'floor' || b.slot === 'roof') {
        wait = !hasSupport(b.i, b.lv);
        level = on?.levels?.[b.lv] ? b.n : 0;
      } else {
        const hasBase = b.lv > 0 ? hasFloorAt(b.i, b.lv) : base;
        wait = !hasBase;
        const ld = hasBase ? levelData(on, b.lv) : null;
        const c = ld ? (b.slot === 'edge' ? ld.edges?.[b.side] : ld.top) : null;
        level = c ? (b.slot === 'edge' && c.k === b.k && STACKS[b.k] ? c.n || 1 : b.n) : 0;
      }
      return { ...b, level, wait };
    }).filter((b) => b.level < b.n);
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
      const me = e.key;
      custom = [...(custom ? housePlan().filter((b) => b.own !== me).map(toArr) : []), ...placed.map(([x, y, k, n]) => [x, y, k, n, undefined, 0, 0, me])]; replan();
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

    function botSteer(e, dt) {
      if (!e.goal) { e.vx = 0; e.vy = 0; e.stuckT = 0; e.sidestep = 0; e.sidesteps = 0; e.anchor = null; return; }
      // Going back and forth is not progress: if 4 s of walking never got the bot 3 tiles from where it started, give the job up.
      if (!e.anchor) e.anchor = { x: e.x, y: e.y, t: time };
      else if (Math.hypot(e.x - e.anchor.x, e.y - e.anchor.y) > 3) e.anchor = { x: e.x, y: e.y, t: time };
      else if (time - e.anchor.t > 4 && Math.hypot(e.goal.x - e.x, e.goal.y - e.y) > 0.4) {
        if (e.job != null) { e.skip.set(e.job, time + 15); e.job = null; } else Object.assign(e, freeNear(e.x, e.y));
        e.goal = null; e.anchor = null; e.stuckT = 0; e.sidesteps = 0; e.sidestep = 0; e.p.input.x = 0; e.p.input.y = 0;
        return;
      }
      const dx = e.goal.x - e.x, dy = e.goal.y - e.y, d = Math.hypot(dx, dy);
      if (d < 0.15) { e.p.input.x = 0; e.p.input.y = 0; e.stuckT = 0; e.sidesteps = 0; e.anchor = null; return; }
      if ((e.sidestep || 0) > 0) {
        e.sidestep -= dt;
        const side = e.sideDir || 1;
        e.p.input.x = (-dy / d) * side; e.p.input.y = (dx / d) * side;
        return;
      }
      const k = Math.min(1, dt * 5); e.vx = (e.vx || 0) + (dx / Math.max(d, 0.5) - (e.vx || 0)) * k; e.vy = (e.vy || 0) + (dy / Math.max(d, 0.5) - (e.vy || 0)) * k; // speed up and turn gradually, not instantly
      e.p.input.x = e.vx; e.p.input.y = e.vy;
      // Progress-based deadlock detection.
      e.stuckCheck = (e.stuckCheck || 0) + dt;
      if (e.stuckCheck >= 0.5) {
        const moved = e.stuckX == null ? 1 : Math.hypot(e.x - e.stuckX, e.y - e.stuckY);
        e.stuckX = e.x; e.stuckY = e.y;
        if (moved < 0.2 && d > 0.4) {
          e.stuckT = (e.stuckT || 0) + e.stuckCheck;
          if (e.stuckT > 5.5 || (e.sidesteps || 0) >= 2) {
            if (e.job != null) { e.skip.set(e.job, time + 15); e.job = null; }
            else Object.assign(e, freeNear(e.x, e.y));
            e.goal = null; e.stuckT = 0; e.sidesteps = 0;
          } else if (e.stuckT > 1.0) {
            e.sidestep = 0.5; e.sideDir = Math.random() < 0.5 ? 1 : -1; e.sidesteps = (e.sidesteps || 0) + 1; e.stuckT = 0;
          }
        } else e.stuckT = 0;
        e.stuckCheck = 0;
      }
    }

    // Bots keep a box between each other when idle, and narrow their spacing when passing through doors.
    function spaceBots(list, dt) {
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], bots = (a.p.bot ? 1 : 0) + (b.p.bot ? 1 : 0);
        if (!bots || (a.lv || 0) !== (b.lv || 0)) continue;
        const moving = bots === 2 && a.goal && b.goal;
        const min = bots === 2 ? (moving ? 0.85 : 1.4) : 1.15, d = dist(a, b);
        if (d >= min) continue;
        const ang = d > 0.01 ? Math.atan2(b.y - a.y, b.x - a.x) : i * 2 + j;
        const push = Math.min((min - d) / bots, 6 * dt), ux = Math.cos(ang) * push, uy = Math.sin(ang) * push;
        if (a.p.bot && !(a.holdUntil > time)) move(a, -ux, -uy, R, false);
        if (b.p.bot && !(b.holdUntil > time)) move(b, ux, uy, R, false);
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
          if (phase === 'night') { hub.tellAll(`Night ${dayNum()}: stay near the light`); handOver(list); conceive(list); }
          if (phase === 'dawn') { newDawn(list); banner = { big: `Morning of day ${dayNum() + 1}`, small: 'You made it through the night.', t: 4 }; hub.tellAll('Morning! The creatures burn in the sun'); }
        }
        lastPhase = phase;
      }
      if (banner && (banner.t -= dt) <= 0) banner = null;
      if ((goalIn -= dt) <= 0) { goalIn = 1; goalTick(list); }
      if (deprecatedQueue.length && (deprecatedIn -= dt) <= 0) {
        deprecatedIn = 0.08;
        const di = deprecatedQueue.shift(), b = builds.get(di);
        if (b && BUILD[b.k]?.slot !== 'base') {
          const lead = humansOf(list)[0];
          if (lead) refund(lead, b);
          builds.delete(di); buildRev++; fireDirty = true; fieldIn = 0;
          float((di % W) + 0.5, Math.floor(di / W) + 0.5, `Removed ${ITEMS[b.k].icon}`, '#ffd166');
          if (!deprecatedQueue.length) { hub.tellAll('Finished removing deprecated structures'); save(); }
        }
      }
      if ((weatherIn -= dt) <= 0) {
        const r = Math.random();
        weather = r < 0.55 ? 'clear' : r < 0.85 ? 'rain' : 'storm';
        weatherIn = Kit.rand(90, 180);
      }

      for (const e of list) {
        const p = e.p;
        e.hurt = Math.max(0, e.hurt - dt); e.swing = Math.max(0, e.swing - dt); e.cool -= dt; e.stairCool = Math.max(0, (e.stairCool || 0) - dt);
        if (e.dead > 0) {
          e.dead -= dt;
          if (e.dead <= 0) { if (p.bot) { const l = nearestHuman(e, list), bd = items('bed').find((q) => !q.lv && q.pc.w === e.key), at = bd || l || spawn; Object.assign(e, freeNear(at.x, at.y), { hp: MAXHP, dead: 0, hurt: 1.5 }); } else respawn(e); }
          continue;
        }
        if (p.bot) { e.think -= dt; if (e.think <= 0) { e.think = BOT_THINK; try { botThink(e, list); } catch (err) { e.job = null; if (!botErrShown) { botErrShown = true; console.error('bot error', err); } } } botSteer(e, dt); }
        const inp = p.input || { x: 0, y: 0, x2: 0, y2: 0 };
        const aimMag = Math.hypot(inp.x2, inp.y2);
        if (aimMag > 0.25) e.aim = Math.atan2(inp.y2, inp.x2);
        else if (Math.hypot(inp.x, inp.y) > 0.2) e.aim = Math.atan2(inp.y, inp.x);
        e.aiming = aimMag > 0.25;
        // Move, but don't leave the screen the others are on.
        const ox = e.x, oy = e.y, m = Math.min(1, Math.hypot(inp.x, inp.y));
        e.alt = (e.alt || 0) + ((e.fly || 0) - (e.alt || 0)) * Math.min(1, dt * 4);
        if (m > 0.15) {
          e.sleeping = false;
          const len = Math.hypot(inp.x, inp.y), vx = (inp.x / len) * m * SPEED * dt, vy = (inp.y / len) * m * SPEED * dt;
          if (e.fly) { e.x = Kit.clamp(e.x + vx * 1.7, 2, W - 2); e.y = Kit.clamp(e.y + vy * 1.7, 2, H - 2); }
          else { sailing = !!e.boat; const f = e.boat ? 1.5 : 1; move(e, vx * f, vy * f, R, false); sailing = false; }
        }
        if (e.boat && !p.bot && !(e.inv.boat > 0)) { e.boat = false; Object.assign(e, freeNear(e.x, e.y)); hub.tell(p.id, 'Without the boat you wash ashore'); }
        if (!p.bot && own) { // arriving on another island
          const k = namedIsle(e);
          if (k >= 0) visited.add(k);
          if (k !== e.isle) { if (k > 0 && e.isle !== undefined) { banner = { big: islands[k].name, small: islands[k].blurb || '', t: 5 }; hub.tell(p.id, 'You reach ' + islands[k].name); } if (k >= 0 || e.isle === undefined) e.isle = k; }
        }
        if (!e.fly) {
          const ti = tileOf(e), lv = e.lv || 0;
          if (lv > 0 && !hasFloorAt(ti, lv) && !hasStairsAt(ti, lv - 1)) {
            let nl = lv - 1;
            while (nl > 0 && !hasFloorAt(ti, nl)) nl--;
            e.lv = nl;
          } else if (e.stairCool <= 0 && m > 0.2 && !p.bot && e.stairTile !== ti) {
            if (lv < MAX_LV && hasStairsAt(ti, lv) && (hasFloorAt(ti, lv + 1) || neighbours4(ti).some((n) => hasFloorAt(n, lv + 1)))) {
              e.lv = lv + 1; e.stairCool = 0.55;
            } else if (lv > 0 && hasStairsAt(ti, lv - 1)) {
              e.lv = lv - 1; e.stairCool = 0.55;
            }
          }
          e.stairTile = ti; // a level change happens when you step onto the stairs, not while you stand on them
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
        // Hunger, thirst, sleep, and health.
        if (weather !== 'clear' && !sheltered(e)) e.thirst = Math.min(MAXTHIRST, (e.thirst ?? MAXTHIRST) + dt * 0.12);
        if (e.sleeping) e.hp = Math.min(MAXHP, e.hp + dt * 0.4);
        if (!p.bot) {
          e.food = Math.max(0, e.food - dt / 42);
          e.thirst = Math.max(0, (e.thirst ?? MAXTHIRST) - dt / 38);
          if (e.food <= 0 || e.thirst <= 0) { e.hp -= dt / 8; if (e.hp <= 0) die(e); }
          else if (e.food >= 5 && e.thirst >= 5 && e.hp < MAXHP) e.hp = Math.min(MAXHP, e.hp + dt / (nearFire(e, 4) ? 4 : 12));
        } else {
          e.food = Math.max(0, (e.food ?? MAXFOOD) - dt / 60 * ({ cook: 0.7, guard: 1.25, hunter: 1.25 }[e.role] || 1) * (1.2 - 0.05 * (clan[e.key]?.attr?.end || 0)));
          e.thirst = Math.max(0, (e.thirst ?? MAXTHIRST) - dt / 55);
          if ((e.food <= 0 || e.thirst <= 0) && e.hp > 1) e.hp = Math.max(1, e.hp - dt / 12);
          else if (e.food >= 4 && e.thirst >= 4 && e.hp < MAXHP) e.hp = Math.min(MAXHP, e.hp + dt / 10);
        }
      }
      // Sleep to skip the night when all living humans are resting in a bed.
      const livingHumans = humansOf(standing), bedList = stations('bed');
      const nearBed = livingHumans.filter((h) => bedList.some((b) => dist(b, h) < 30)); // someone far from every bed, or with no bed, doesn't hold the night up
      if (clock() >= 255 && clock() < 405 && nearBed.length && nearBed.every((h) => h.sleeping && bedAt(h) != null)) {
        time += 405 - clock();
        for (const h of standing) { h.sleeping = false; h.hp = Math.min(MAXHP, h.hp + 3); }
        mobs = mobs.filter((m) => m.kind !== 'crawler');
        banner = { big: 'Good morning!', small: 'You slept through the night.', t: 4 };
        hub.tellAll('Everyone slept through the night!');
      }
      spaceBots(alive(list).filter((e) => !e.fly), dt);
      clanTick(list, dt);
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

      // Planters ripen: about three minutes, twice as fast in the rain.
      if ((plotIn = (plotIn || 0) - dt) <= 0) {
        plotIn = 1;
        const rate = (weather === 'rain' || weather === 'storm' ? 2 : 1) / 180;
        for (const b of builds.values()) if (b.top?.k === 'plot' && b.top.g < 1) { const was = Math.floor(b.top.g * 3); b.top.g = Math.min(1, b.top.g + (b.top.wet > time ? rate * 2 : rate)); if (Math.floor(b.top.g * 3) !== was || b.top.g >= 1) buildRev++; }
      }
      // Boulders slowly grow their stones back.
      if ((healIn -= dt) <= 0) {
        healIn = BOULDER_HEAL;
        for (const i of changed) if (nodeT[i] === BOULDER && nodeA[i] < NODES[BOULDER].hits && ++nodeA[i] >= NODES[BOULDER].hits && baseT[i] === BOULDER) changed.delete(i);
      }
      // Regrowing trees, rocks and bushes.
      if ((regrowIn -= dt) <= 0) {
        regrowIn = 5;
        regrow = regrow.filter(([i, at]) => {
          if (time < at) return true;
          const busy = builds.has(i) || bags.some((b) => Math.floor(b.y) * W + Math.floor(b.x) === i) || [...heroes.values(), ...mobs].some((o) => tileOf(o) === i);
          if (busy) return true;
          nodeT[i] = baseT[i]; nodeA[i] = baseA[i]; changed.delete(i); fieldIn = 0;
          if (baseT[i] === BOULDER) { nodeA[i] = 0; changed.add(i); } // a boulder comes back empty and fills up again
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
        } else if (t === ROCK || t === ORE || t === BOULDER) {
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
        ctx.fillText(e.p.label + ((e.lv || 0) > 0 ? ` L${e.lv + 1}` : ''), cx, cy - s * 0.7);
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
      // Weather overlay (rain/storm).
      if (weather !== 'clear') {
        ctx.strokeStyle = weather === 'storm' ? 'rgba(180,210,255,.35)' : 'rgba(160,200,255,.22)';
        ctx.lineWidth = 1.5;
        const nDrops = weather === 'storm' ? 90 : 45;
        for (let i = 0; i < nDrops; i++) {
          const rx = ((i * 97 + time * 260) % w), ry = top + ((i * 53 + time * 520) % viewH);
          ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 14); ctx.stroke();
        }
      }
      ctx.restore();

      // Top bar
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#eef0ff';
      ctx.font = 'bold 24px system-ui'; ctx.fillText('🏕️ Outpost', 24, top / 2);
      const c = clock(), night = c >= 300 && c < 405;
      const left = night ? 405 - c : c < 300 ? 300 - c : DAY - c + 300;
      const mmss = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
      const wIcon = weather === 'storm' ? '⛈️' : weather === 'rain' ? '🌧️' : '';
      ctx.font = 'bold 18px system-ui';
      ctx.fillText(`Day ${dayNum()}   ${night ? '🌙 Morning in ' + mmss : c < 270 ? '☀️ Dark in ' + mmss : '🌆 Dark in ' + mmss} ${wIcon}`, 230, top / 2);
      ctx.textAlign = 'right'; ctx.fillStyle = '#9aa0c3'; ctx.font = '14px system-ui';
      ctx.fillText(savedAt < 0 ? 'Not saved yet' : `Saved ${Math.max(0, Math.round(time - savedAt))} s ago`, w - 230, top / 2);

      // Bottom: each player's health, food and what they hold.
      let px = 16;
      for (const e of list) {
        const pw = 230, py = h - PANEL + 8;
        ctx.fillStyle = '#161a2e'; ctx.beginPath(); ctx.roundRect(px, py, pw, PANEL - 16, 12); ctx.fill();
        ctx.fillStyle = e.p.color; ctx.beginPath(); ctx.arc(px + 16, py + 24, 7, 0, Kit.TAU); ctx.fill();
        ctx.textAlign = 'left'; ctx.fillStyle = '#eef0ff'; ctx.font = 'bold 14px system-ui';
        ctx.fillText(e.p.label.slice(0, 12) + (e.role ? ` (${e.role[0].toUpperCase()})` : ''), px + 30, py + 15);
        bar(ctx, px + 30, py + 24, 120, e.hp / MAXHP, '#ff5d73');
        bar(ctx, px + 30, py + 33, 120, e.food / MAXFOOD, '#ffd166');
        bar(ctx, px + 30, py + 42, 120, (e.thirst ?? MAXTHIRST) / MAXTHIRST, '#4cc9f0');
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
          ctx.strokeStyle = c.k === 'door' ? '#ffd166' : c.k === 'wall' ? '#5b3d22' : c.k === 'fence' ? '#a57b45' : '#cfd3de'; ctx.lineWidth = Math.max(3, s * 0.12);
          ctx.beginPath(); if (h) { ctx.moveTo(x, y + at); ctx.lineTo(x + s, y + at); } else { ctx.moveTo(x + at, y); ctx.lineTo(x + at, y + s); } ctx.stroke();
        }
        if (b.top) drawBuild(ctx, { k: b.top.k, hp: b.top.hp, n: 1 }, x, y, s, -1);
        return;
      }
      if (b.k === 'wall') { ctx.fillStyle = '#7a5230'; ctx.fillRect(x + 1, y + 1, s - 2, s - 2); ctx.strokeStyle = '#5b3d22'; ctx.lineWidth = 2; for (let k = 1; k < 3; k++) { ctx.beginPath(); ctx.moveTo(x + 2, y + (k * s) / 3); ctx.lineTo(x + s - 2, y + (k * s) / 3); ctx.stroke(); } }
      else if (b.k === 'stonewall') { ctx.fillStyle = '#80838f'; ctx.fillRect(x + 1, y + 1, s - 2, s - 2); ctx.strokeStyle = '#5c5f6b'; ctx.lineWidth = 2; ctx.strokeRect(x + 3, y + 3, s / 2 - 4, s / 2 - 4); ctx.strokeRect(x + s / 2 + 1, y + s / 2 + 1, s / 2 - 4, s / 2 - 4); }
      else if (b.k === 'door') { ctx.fillStyle = '#9c6b3c'; ctx.fillRect(x + s * 0.1, y + 1, doorOpen(i) ? s * 0.18 : s * 0.8, s - 2); ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(x + s * 0.72, y + s / 2, s * 0.06, 0, Kit.TAU); ctx.fill(); }
      else if (b.k === 'chest') { ctx.fillStyle = '#7a5230'; ctx.fillRect(x + s * 0.18, y + s * 0.28, s * 0.64, s * 0.46); ctx.fillStyle = '#ffd166'; ctx.fillRect(x + s * 0.45, y + s * 0.45, s * 0.1, s * 0.14); }
      else if (b.k === 'bench') { ctx.fillStyle = '#9c6b3c'; ctx.fillRect(x + s * 0.14, y + s * 0.2, s * 0.72, s * 0.6); ctx.fillStyle = '#5c5f6b'; ctx.fillRect(x + s * 0.22, y + s * 0.28, s * 0.26, s * 0.18); }
      else if (b.k === 'well') { ctx.fillStyle = '#8d93a3'; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.36, 0, Kit.TAU); ctx.fill(); ctx.fillStyle = '#2d7dd2'; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.24, 0, Kit.TAU); ctx.fill(); }
      else if (b.k === 'post') { ctx.fillStyle = '#7a5230'; ctx.fillRect(x + s * 0.18, y + s * 0.18, s * 0.64, s * 0.64); ctx.fillStyle = '#8f4738'; ctx.fillRect(x + s * 0.1, y + s * 0.1, s * 0.8, s * 0.2); ctx.fillStyle = '#ffd166'; ctx.fillRect(x + s * 0.44, y + s * 0.5, s * 0.12, s * 0.12); }
      else if (b.k === 'cook') { ctx.fillStyle = '#b36a4a'; ctx.fillRect(x + s * 0.16, y + s * 0.22, s * 0.68, s * 0.6); ctx.fillStyle = '#2b2b33'; ctx.fillRect(x + s * 0.3, y + s * 0.5, s * 0.4, s * 0.22); ctx.fillStyle = '#ff9f1c'; ctx.fillRect(x + s * 0.4, y + s * 0.58, s * 0.2, s * 0.1); }
      else if (b.k === 'stairs') { ctx.fillStyle = '#9c6b3c'; for (let k = 0; k < 4; k++) ctx.fillRect(x + s * 0.2, y + s * (0.15 + k * 0.18), s * 0.6, s * 0.12); }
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
    if (store) store.load().then(start).catch(() => start(null));
    else if (typeof fetch === 'function') fetch('/save/outpost').then((r) => r.json()).then(start).catch(() => start(null));
    else start(null);

    function migrateAction(p, act) {
      const e = [...heroes.values()].find((h) => h.p === p);
      if (!e) return;
      if (act === 'rebuild') { migrateMode = 'rebuild'; return; }
      if (act === 'back') { migrateMode = 'prompt'; return; }
      if (act === 'skip') { migrateMode = null; return; }
      if (act === 'demolish') {
        for (const u of unsupportedList) removeAt(e, u.i, 4, u.lv);
        unsupportedList = []; migrateMode = null; save();
        hub.tellAll('Demolished unsupported upper-level structures (half back)');
        return;
      }
      if (act === 'confirm') {
        for (const u of unsupportedList) {
          const b = builds.get(u.i);
          if (!b || !b.levels?.[u.lv]) continue;
          const below = levelData(b, u.lv - 1);
          if (below) { below.edges = below.edges || {}; if (!Object.keys(below.edges).length) below.edges[0] = { k: 'wall', hp: BUILD.wall.hp, n: 1 }; }
        }
        buildRev++; fireDirty = true; fieldIn = 0;
        unsupportedList = []; migrateMode = null; save();
        hub.tellAll('Rebuilt supporting walls for highlighted structures');
      }
    }
    return {
      update, draw, onButton, onLeave, onPlan, addPlan, placeAt, demolishAt, itemRename, chestFor, chestMove, clanList, clanAct, orderBot, chestRefFor, stationLooked, stockInfo, botCard, botAdjust, botOpen: (key) => { if (clan[key]) clan[key].undo = []; }, attrOf: (key) => (clan[key]?.attr ? { ...clan[key].attr, pts: clan[key].ptsDays?.length || 0 } : null), itemLooked, itemCard, itemAdjust, itemTransfer, banishBot, banPlayer, demolishAll, setFly, migrateAction,
      get ended() { return false; }, endText: '', next() {},
      destroy() { for (const t of pendingTimers) clearTimeout(t); pendingTimers.clear(); save(true); if (typeof removeEventListener === 'function') removeEventListener('beforeunload', onUnload); },
      // Read-only look at the world, for the 3D view.
      view: () => ({ ready, goal: ready ? goalInfo() : null, seed, W, H, gen, islands, own,WALL_H, terrain, nodeT, nodeA, builds, mobs, heroes, bags, floaters, banner, PIECES, ITEMS, BUILD, MAXHP, MAXFOOD, MAXTHIRST,
        weather, buildRev, day: dayNum(), clock: clock(), dark: darkness(), present: ready ? present() : [], ghost, kitFor, house: ready ? missing() : [], doorOpen, stock, demoTarget,
        unsupported: unsupportedList, migrateMode }),
      _debug: () => ({
        day: dayNum(), clock: Math.round(clock()), mobs: mobs.map((m) => m.kind).join(','), builds: builds.size, changed: changed.size, bags: bags.length,
        heroes: [...heroes.values()].map((e) => `${e.p.label}:${e.hp.toFixed(1)}hp ${e.food.toFixed(1)}f ${JSON.stringify(e.inv)} @${e.x.toFixed(1)},${e.y.toFixed(1)}${e.dead > 0 ? ' dead' : ''}`),
        land: terrain ? terrain.filter((t) => t !== WATER).length / (W * H) : 0, snapshot: ready ? snapshot().length : 0,
      }),
      _test: { starterPlan: () => { custom = null; replan(); }, use, lineClear, bpOf, clanTotal, lounges: () => lounges, clearPlan: () => { custom = []; replan(); }, craft: (p, n) => onButton(p, 'c' + n), heroes, builds, time: (t) => { if (t !== undefined) time = t; return time; }, onDuty, clan, banned, snapshot, restore, ITEMS, RECIPES },
    };
  },
});
