// Islemates: the Outpost engine (rules, islands, save) seen in third person with one view per player (up to 4).
// A small WebGL renderer of its own, so there is nothing to download.
GAMES.push({
  id: 'outpost3d',
  name: 'Islemates',
  icon: '🏝️',
  controls: 'tpp',
  minPlayers: 1,
  fixedBots: 2,
  newWorld: false,
  desc: 'Survive, build, and sail between islands with your clan. Your own camera, up to 4 views.',

  create(hub) {
    const roaming = Object.create(hub, { freeRoam: { value: true } }); // players may split up
    const base = (GAMES.engine || GAMES).find((g) => g.id === 'outpost').create(roaming);
    const WATER = 0, TREE = 1, ROCK = 2, ORE = 3, BUSH = 4, BOULDER = 5;
    const states = new Map(); // player id -> { use, bag, tab, cur, step, hp, buzzNight }
    const st = (p) => { let s = states.get(p.id); if (!s) states.set(p.id, (s = { use: false, bag: false, design: false, tab: 0, cur: 0, hp: null, grid: {}, gx: 50, gy: 50, lv: 0, dir: 0, qty: 10, row: 0, mx: 0, brush: 0, side: 4, sure: false, ctxSent: '', mopen: [] })); return s; };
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
        if (s.bag || s.map || s.orders || s.wheel || s.clan) {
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
        if (s.hp !== null && e.hp < s.hp - 0.5) { beep(110, 0.18, 'sawtooth', 0.07, -50); s.flash = 0.5; hub.send(p.id, { t: 'buzz', ms: 120 }); }
        s.hp = e.hp; s.flash = Math.max(0, (s.flash || 0) - dt);
        if (s.design) { // building: you move and look freely; the spot you look at is where it goes
          const key = brushesOf(w)[s.brush]?.[0];
          if (key) { if (e.sel !== key) { if (s.prevSel === undefined || s.prevSel === null) s.prevSel = e.sel; e.sel = key; } const g = w.ghost(e); if (g) { s.gx = g.x; s.gy = g.y; s.lv = g.lv; } s.k = headingOf(p); }
        }
        const ctxMsg = ctxFor(w, e, s);
        if (ctxMsg.mode === 'play' || ctxMsg.mode === 'design') ctxMsg.menu = menuOf(w, e, s);
        const raw = JSON.stringify(ctxMsg);
        if (raw !== s.ctxSent) { s.ctxSent = raw; hub.send(p.id, ctxMsg); }
      }
      const night = w.clock >= 290 && w.clock < 405;
      sounds(w);
      if (night && wasNight === false) beep(392, 0.6, 'sine', 0.06, -120);
      if (night && wasNight === false) for (const p of hub.list()) hub.send(p.id, { t: 'buzz', ms: [150, 100, 150] });
      wasNight = night;
    }
    let wasNight = null;
    // Small sounds from the laptop: a thud when someone is hurt, a tock when something is built, a pop for pickups, a chime at dusk.
    let ac = null, lastRev = -1, seenFloat = 0;
    const lastPos = new Map(), visAim = new Map();
    const wake = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch {} };
    addEventListener('keydown', (ev) => { // the laptop keyboard names the item whose card is open on the name row
      const p = hub.list().find((x) => x.id === hub.hostId), q = p && st(p);
      if (!q || !q.orders || !q.item || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const card = base.itemCard(q.item, p); if (!card || card.rows[q.cur]?.k !== 'name') return;
      if (ev.key === 'Backspace' || ev.key.length === 1) { base.itemRename(p, q.item, ev.key); ev.preventDefault(); }
    });
    addEventListener('keydown', wake); addEventListener('pointerdown', wake);
    // Painted item icons (public/art/items), used where one exists; the drawn or emoji icon is the fallback.
    const ART = new Set(['wood', 'stone', 'metal', 'fiber', 'berry', 'meat', 'cooked', 'stew', 'veg', 'fish', 'bandage', 'axe', 'pick', 'spear', 'sword', 'torch', 'rod', 'armor', 'boat', 'fire', 'bed', 'chest', 'bench', 'plot']), artImg = {};
    const art = (id) => { if (!ART.has(id) || typeof Image === 'undefined') return null; let i = artImg[id]; if (!i) { i = artImg[id] = new Image(); i.src = '/art/items/' + id + '.png'; } return i.complete && i.naturalWidth ? i : null; };
    function beep(freq, dur = 0.12, type = 'sine', vol = 0.06, slide = 0) {
      if (!ac || ac.state !== 'running') return;
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
    }
    // Quiet music: a slow pentatonic wander by day, lower and softer at night. N turns it off.
    let musicOn = true, nextNote = 0, noteI = 0;
    addEventListener('keydown', (ev) => { if (ev.code === 'KeyN' && !ev.ctrlKey && !ev.metaKey && !/^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) musicOn = !musicOn; });
    function music(night) {
      if (!musicOn || !ac || ac.state !== 'running' || ac.currentTime < nextNote) return;
      const scale = night ? [0, 3, 7, 10, 12] : [0, 2, 4, 7, 9, 12], root = night ? 110 : 196;
      noteI = Math.max(0, Math.min(scale.length - 1, noteI + Math.floor(Math.random() * 3) - 1));
      const f = root * 2 ** (scale[noteI] / 12), t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(night ? 0.018 : 0.026, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 3.3);
      nextNote = t + (night ? 2.6 : 1.8) + Math.random() * 1.6;
    }
    function sounds(w) {
      music(w.clock >= 290 && w.clock < 405);
      const me = w.present.find((o) => !o.p.bot);
      if (me && ac && ac.state === 'running') { // footsteps and blows of whoever is close, crickets at night
        for (const o of w.present) {
          const d = Math.hypot(o.x - me.x, o.y - me.y); if (d > 11 || o.dead > 0) continue;
          const L = lastPos.get(o.p.id) || { x: o.x, y: o.y, s: 0, sw: 0 }, vol = (1 - d / 11) ** 2;
          L.s += Math.hypot(o.x - L.x, o.y - L.y);
          if (L.s > 1.1) { L.s = 0; beep(85 + Math.random() * 40, 0.05, 'triangle', 0.045 * vol, -30); }
          if (o.swing > 0.1 && !L.sw) beep(o.sel === 'sword' ? 190 : 130, 0.07, 'square', 0.07 * vol, -90);
          L.sw = o.swing > 0.1 ? 1 : 0; L.x = o.x; L.y = o.y; lastPos.set(o.p.id, L);
        }
        if (w.clock >= 290 && w.clock < 405 && Math.random() < 0.03) beep(3300 + Math.random() * 300, 0.06, 'sine', 0.012);
      }
      if (w.buildRev !== lastRev) { if (lastRev >= 0) beep(220, 0.08, 'square', 0.04, -80); lastRev = w.buildRev; }
      const n = w.floaters.length; if (n > seenFloat) { const f = w.floaters[n - 1]; if (/^[+]/.test(f.text || '')) beep(660, 0.09, 'triangle', 0.05, 220); } seenFloat = n;
    }
    // The bag sorts everything into tabs by what it is, so new items find their own place.
    const TABS = ['Tools', 'Build', 'Food']; // the chest has its own page: stand next to it and press OPEN
    const tabOf = (it) => (!it ? 1 : it.build ? 1 : it.food || it.heal ? 2 : 0);
    const curList = (v, e, s) => s.chestMode === 'craft' ? v.kitFor(e).craft.map((c, i) => ({ ...c, kind: 'make', i })) : bagList(v, e, s.chestMode ? 'chest' : s.tab); // 'craft': the workbench list, everything you can make here
    function bagList(v, e, tab) {
      if (tab === 'chest') { // the chest next to you: what is in it, then what you carry
        const c = base.chestFor(e.p), out = [];
        if (!c) return [{ kind: 'none', icon: '📦', name: 'Stand next to a chest' }];
        for (const [k, n] of Object.entries(c.inv)) out.push({ kind: 'take', k, n, icon: v.ITEMS[k].icon, name: v.ITEMS[k].name });
        for (const [k, n] of Object.entries(e.inv)) if (n > 0 && v.ITEMS[k]) out.push({ kind: 'put', k, n, icon: v.ITEMS[k].icon, name: v.ITEMS[k].name });
        out.push({ kind: 'settings', icon: '⚙️', name: 'Chest settings' });
        return out;
      }
      const kit = v.kitFor(e), out = [];
      kit.hold.forEach((h, i) => { if (tabOf(v.ITEMS[h.k]) === tab) out.push({ ...h, kind: 'hold', i }); });
      kit.craft.forEach((c, i) => { if (tabOf(v.ITEMS[c.k]) === tab) out.push({ ...c, kind: 'make', i }); });
      return out;
    }
    // ---- The shared menu bar: types, each opening a bar of what is in it. The phone and the laptop draw the same tree. ----
    const BUILD_GROUPS = [['floors', 'base', ['base', 'stonebase', 'floor', 'stairs', 'roof']], ['walls', 'stonewall', ['wall', 'stonewall', 'fence', 'door']], ['furn', 'bed', ['bed', 'chest', 'storehouse', 'bench', 'well']], ['stations', 'cook', ['fire', 'cook']], ['homes', 'hut', ['hut', 'farmlounge', 'minelounge', 'post']], ['farm', 'plot', ['plot']]];
    const groupTree = (groups, have, emoji) => groups.map(([id, icon, keys, em]) => ({ id, icon, ...(emoji ? { e: em } : {}), kids: keys.filter((k) => have.has(k)).map((k) => ({ id: k, n: have.get(k) || undefined, ...(emoji ? { e: emoji[k] } : {}) })) })).filter((g) => g.kids.length);
    function menuOf(v, e, s) {
      if (s.design) { const keys = brushesOf(v).map((b) => b[0]), br = keys[s.brush] || keys[0]; return { tree: groupTree(BUILD_GROUPS, new Map(keys.map((k) => [k, 0]))), cur: br, open: s.mopen }; }
      const kit = v.kitFor(e);
      return { tree: kit.hold.map((h) => ({ id: h.k, icon: h.k, e: h.icon, n: h.n || undefined })), cur: e.sel, open: s.mopen };
    }
    const leavesOf = (tree) => tree.flatMap((t) => t.kids || [t]);
    const nodeOf = (tree, id) => { for (const t of tree) { if (t.id === id) return t; const f = t.kids && nodeOf(t.kids, id); if (f) return f; } return null; };
    function pickLeaf(p, s, v, e, id) {
      if (s.design) { const i = brushesOf(v).findIndex((b) => b[0] === id); if (i >= 0) onButton(p, 'k' + i); }
      else { const i = v.kitFor(e).hold.findIndex((h) => h.k === id); if (i >= 0) base.onButton(p, 's' + i); }
      s.mopen = [];
    }
    function menuTap(p, s, v, e, id) {
      const m = menuOf(v, e, s), t = nodeOf(m.tree, id); if (!t) return;
      if (t.kids) { const i = s.mopen.indexOf(id); s.mopen = i >= 0 ? s.mopen.slice(0, i) : [id]; }
      else pickLeaf(p, s, v, e, id);
    }
    const ROLES = [['builder', '🔨'], ['lumberjack', '🪓'], ['miner', '⛏️'], ['farmer', '🌾'], ['guard', '🛡️'], ['hunter', '🏹'], ['cook', '🍲']];
    const ROLE_ICON = Object.fromEntries(ROLES);
    // Whoever you are looking at, within reach.
    function targetOf(v, e) {
      const yaw = yawOf(e.p), fx = Math.cos(yaw), fy = Math.sin(yaw);
      let best = null, bd = 1e9;
      for (const o of v.present) {
        if (o === e || o.dead > 0) continue;
        const dx = o.x - e.x, dy = o.y - e.y, d = Math.hypot(dx, dy);
        if (d > 6 || d < 0.1) continue;
        if ((dx * fx + dy * fy) / d < 0.93) continue; // about 20 degrees either side
        if (d < bd) { bd = d; best = o; }
      }
      return best;
    }
    const BOT_ATTR = [['str', '💪', 'STR', 'hits harder'], ['agi', '🏃', 'AGI', 'shoots and works faster'], ['end', '❤️', 'END', 'hungers slower'], ['wit', '🧠', 'WIT', 'cooks, builds faster'], ['lck', '🍀', 'LCK', 'double hauls']];
    const botRows = (e) => ['role', ...BOT_ATTR.map((a) => a[0]), 'post', 'follow', ...(e.p.id === hub.hostId ? ['banish'] : [])];
    const ROLE_PERKS0 = { builder: ['Rebuilds anything missing by itself', 'Builds 30% faster'], guard: ['Stands the post you give it', 'Hungers faster'], hunter: ['Archer: shoots from range, hunts wolves', 'Sleeps mornings, out at noon', 'Hungers faster'], cook: ['Cooks the raw meat in chests', 'Hungers slower'], farmer: ['Picks and replants its farm', 'Luck doubles hauls'], lumberjack: ['Chops 30% faster'], miner: ['Mines 30% faster'] };
    const ROLE_PERKS = { ...ROLE_PERKS0, cook: ['Cooks raw meat and makes stew from the chests', 'Sometimes cooks an extra portion', 'Hungers slower'], farmer: ['Picks and replants its farm, takes over farms nobody tends', 'Picks one extra per harvest', 'Luck doubles hauls'], lumberjack: ['Chops 30% faster', 'One haul in four is doubled'], miner: ['Mines 30% faster', 'One haul in four is doubled'] };
    const FOLLOW_TXT = ['🤝 Follows you', '🚶 Stays with whoever is near', '📍 Works here', '✋ Waits here'];
    function ordersList(v, e, t) { // only players are listed here; a bot has its own card
      return t && !t.p.bot && e.p.id === hub.hostId ? [{ act: 'ban', icon: '🚫', name: 'Banish ' + t.p.label }] : [];
    }
    const heroOf2 = (v, key) => v.present.find((o) => o.key === key);
    // The phone shows a D-pad while the bag or the design board is open.
    function menu(p, which) {
      const s = st(p);
      if (s.design && which !== 'design' && s.prevSel) { const he = heroOf(base.view(), p); if (he) he.sel = s.prevSel; }
      if (which !== 'design') s.prevSel = null;
      s.mopen = []; s.wheel = which === 'wheel'; s.piece = false; s.tabRow = false; s.chestMode = false; s.orders = which === 'orders'; s.clan = which === 'clan'; s.bag = which === 'bag'; s.design = which === 'design'; s.demo = false; s.map = which === 'map'; s.use = false; s.cur = 0; s.sure = false; s.row = 0;
      hub.send(p.id, { t: 'mode', menu: which, brush: s.brush, view: s.view });
    }
    const brushesOf = (v) => Object.entries(v.PIECES || {}).map(([k, p]) => [k, p.icon, p.c2, p.cat, p]);
    const isEdge = (v, s) => { const b = brushesOf(v)[s.brush]; return b && v.BUILD[b[0]]?.slot === 'edge'; };
    const isDir = (v, s) => { const b = brushesOf(v)[s.brush]; return !!(b && v.PIECES[b[0]]?.dir); };
    // The side picked on the phone is relative to the way you face; the rules want a real side.
    const worldSide = (s) => (s.side === 4 ? 4 : (s.side + (s.k || 0) + 1) % 4);
    const viewSide = (s, ws) => (((ws - (s.k || 0) - 1) % 4) + 4) % 4;
    const echo = (p, s) => hub.send(p.id, { t: 'mode', menu: 'design', brush: s.brush, side: s.side, lv: s.lv || 0, dir: s.dir || 0 });
    const lookingAtChest = (e, p) => base.chestFor(p) && ['chest', 'vault'].includes(base.itemLooked(e, yawOf(p))?.kind);
    function ctxFor(v, e, s) {
      const pieces = brushesOf(v).map(([k, icon, , cat, p]) => ({ k, icon, name: p.name, cat, edge: p.slot === 'edge', dir: !!p.dir }));
      if (v.migrateMode) return { t: 'ctx', migrate: v.migrateMode, count: v.unsupported.length };
      if (s.wheel) return { t: 'ctx', mode: 'wheel', primary: { id: 'enter', label: 'OPEN' }, secondary: null };
      if (s.map) return { t: 'ctx', mode: 'map', primary: { id: 'enter', label: 'ZOOM' }, secondary: null };
      if (s.clan) return { t: 'ctx', mode: 'bag', primary: { id: 'enter', label: 'OPEN' }, secondary: null, chest: false, qty: s.qty };
      if (s.orders) return { t: 'ctx', mode: 'bag', primary: { id: 'enter', label: s.item || heroOf2(v, s.target)?.p.bot ? (s.pend ? 'TRANSFER' : 'DONE') : 'ORDER' }, secondary: null, chest: false, qty: s.qty };
      if (s.bag) {
        const list = curList(v, e, s), it = list[s.cur];
        let primary = { id: 'enter', label: 'SELECT' }, secondary = null, chest = false;
        if (s.chestMode && it && it.kind === 'settings') primary = { id: 'enter', label: 'OPEN' };
        else if (s.chestMode && it && (it.kind === 'put' || it.kind === 'take')) {
          chest = true;
          primary = { id: 'enter', label: it.kind === 'put' ? 'DEPOSIT' : 'TAKE', item: it.icon + ' ' + it.name };
        } else if (it?.kind === 'make') {
          primary = { id: 'enter', label: 'CRAFT', ok: it.ok };
        } else if (it?.kind === 'hold') {
          primary = { id: 'enter', label: 'HOLD' };
          if (it.k && it.k !== 'hand') secondary = { id: 'pin', label: (e.pins || []).includes(it.k) ? 'UNPIN' : '★ PIN' };
        }
        if (s.tabRow && !s.chestMode) primary = { id: 'enter', label: 'NEXT' };
        return { t: 'ctx', mode: 'bag', primary, secondary, chest, qty: s.qty };
      }
      if (s.design) return { t: 'ctx', mode: 'design', primary: { id: 'enter', label: s.demo ? 'DEMOLISH' : 'PLACE' }, secondary: null, demo: !!s.demo };
      const it = v.ITEMS[e.sel] || v.ITEMS.hand;
      const stL = base.stationLooked(e, yawOf(e.p));
      let primary = { id: 'use', label: lookingAtChest(e, e.p) ? 'OPEN' : stL ? stL.label : it.build ? 'BUILD' : it.food ? 'EAT' : it.heal ? 'HEAL' : it.dmg > 1 ? 'ATTACK' : 'USE', icon: it.icon };
      let secondary = null;
      if (targetOf(v, e)) secondary = { id: 'orders', label: 'ORDERS' };
      else if (base.itemLooked(e, yawOf(e.p)) && !lookingAtChest(e, e.p)) secondary = { id: 'orders', label: 'OPEN' };
      return { t: 'ctx', mode: 'play', primary, secondary };
    }

    function onButton(p, b) {
      const s = st(p), v = base.view();
      const e = v.ready ? heroOf(v, p) : null;
      if (b === 'useup') { s.use = false; return true; }
      if (b.startsWith('m:')) { if (e) menuTap(p, s, v, e, b.slice(2)); return true; }
      if ((b === 'mback' || b === 'exit') && s.mopen.length && !s.bag && !s.map && !s.orders && !s.wheel && !s.clan) { s.mopen.pop(); return true; }
      if (b === 'usedown' && e && !s.bag && !s.design && !s.orders && !s.wheel && !s.map && !s.clan && lookingAtChest(e, p)) { menu(p, 'bag'); s.chestMode = true; return true; } // USE on a chest opens it
      if (b === 'usedown' && e && !s.bag && !s.design && !s.orders && !s.wheel && !s.map && !s.clan && base.stationLooked(e, yawOf(p))?.kind === 'bench') { menu(p, 'bag'); s.chestMode = 'craft'; return true; } // USE on a workbench opens the craft list
      if (b === 'usedown') { if (!s.bag && !s.design && !s.orders && !s.wheel && !s.map && !s.clan) s.use = true; return true; }
      if (b === 'demo') { if (s.design) s.demo = !s.demo; return true; } // the red X: switch between placing and demolishing
      if (b === 'bag') { menu(p, s.bag ? null : 'bag'); return true; }
      if (b === 'chest') { if (e && base.chestFor(e.p)) { menu(p, 'bag'); s.chestMode = true; } return true; }
      if (b === 'wheel') { menu(p, s.wheel ? null : 'wheel'); s.wsel = 0; return true; }
      if (b === 'piece') { if (s.design) { s.piece = !s.piece; } return true; }
      if (b === 'move100' || b === 'move1000') { // the two small buttons in a chest: move that many of the picked item (a take row takes, a drop row drops)
        const it = s.bag && s.chestMode === true ? curList(v, e, s)[s.cur] : null;
        if (it && (it.kind === 'take' || it.kind === 'put')) base.chestMove(p, it.k, it.kind, b === 'move100' ? 100 : 1000);
        return true;
      }
      if (b === 'qty') { if (s.bag) s.qty = s.qty === 10 ? 100 : s.qty === 100 ? 'all' : 10; return true; }
      if (b === 'zoomout') { if (s.map && s.view) s.view.z = Kit.clamp(s.view.z * 1.33, 10, 400); return true; }
      if (b === 'orders') {
        const t = e && targetOf(v, e), it = !t && e ? base.itemLooked(e, yawOf(p)) : null;
        if (t) { s.target = t.key; s.item = null; s.fromClan = false; s.pend = null; if (t.p.bot) base.botOpen(t.key); menu(p, 'orders'); } else if (it) { s.item = it; s.pend = null; s.target = null; menu(p, 'orders'); }
        return true;
      }
      if (b === 'map') { // the small square button: opens and closes the big map
        if (!s.map && e) { s.view = { x: e.x, y: e.y, z: 60 }; s.mapIn = 0; }
        menu(p, s.map || !e ? null : 'map');
        return true;
      }
      if (b === 'design') {
        menu(p, s.design ? null : 'design');
        if (s.design && e) { s.dirSet = false; s.gx = Math.floor(e.x); s.gy = Math.floor(e.y); s.vx = null; s.k = headingOf(p); s.dir = headingOf(p); s.lv = e.lv || 0; } // centred on you, facing up
        return true;
      }
      if (b === 'exit') { if (s.orders && s.fromClan) { const c = s.clanCur; s.fromClan = false; menu(p, 'clan'); s.cur = c || 0; } else menu(p, null); return true; }
      if (b === 'clan') { menu(p, s.clan ? null : 'clan'); return true; }
      if (b === 'qty10' || b === 'qty100' || b === 'qtyall') { s.qty = b === 'qtyall' ? 'all' : +b.slice(3); return true; }
      if (b === 'migrebuild' || b === 'migdemolish' || b === 'migskip' || b === 'migconfirm' || b === 'migback') {
        base.migrateAction(p, b.slice(3));
        return true;
      }
      if (s.design && /^k\d+$/.test(b)) { const bi = +b.slice(1), br = brushesOf(v); if (br[bi]) { s.brush = bi; s.dirSet = false; s.side = isEdge(v, s) ? (s.side === 4 ? 0 : s.side) : 4; if (['floor', 'roof'].includes(br[bi][0]) && s.lv === 0) s.lv = 1; echo(p, s); } return true; } // piece picked on the phone
      if (s.design && b === 'rot') { s.dirSet = true; s.dir = ((s.dir || 0) + 1) & 3; echo(p, s); return true; }
      if (s.design && (b === 'lvup' || b === 'lvdn')) { s.lv = Kit.clamp((s.lv || 0) + (b === 'lvup' ? 1 : -1), 0, 4); echo(p, s); return true; }
      if (s.design && /^sd[0-4]$/.test(b)) { s.side = +b[2]; echo(p, s); return true; }
      if (b === 'fly') { base.setFly(p); return true; }
      if (s.orders && s.item && (b === 'tabprev' || b === 'tabnext')) return onButton(p, b === 'tabnext' ? 'right' : 'left'); // the ◀ ▶ bar steps the picked row, like left and right
      if (s.orders && s.fromClan && !s.item && (b === 'tabprev' || b === 'tabnext')) { // switch to the next or previous bot
        const ids = base.clanList(p).filter((c) => c.what === 'bot' || heroOf2(v, c.id)).map((c) => c.id), i = Math.max(0, ids.indexOf(s.target));
        if (ids.length) { s.target = ids[(i + (b === 'tabnext' ? 1 : ids.length - 1)) % ids.length]; s.cur = 0; }
        return true;
      }
      if (s.bag && !s.chestMode && (b === 'tabprev' || b === 'tabnext')) { s.tab = (s.tab + (b === 'tabnext' ? 1 : TABS.length - 1)) % TABS.length; s.cur = 0; return true; }
      if (s.bag && b === 'pin' && e) {
        const it = curList(v, e, s)[s.cur];
        if (!it || !it.k || it.k === 'hand') { hub.tell(p.id, "That one can't be pinned"); return true; }
        const pins = e.pins || [], had = pins.includes(it.k);
        e.pins = had ? pins.filter((k) => k !== it.k) : [...pins, it.k];
        hub.tell(p.id, had ? `Unpinned ${it.name}` : `Pinned ${it.name} to your quick bar`);
        return true;
      }
      if (['up', 'down', 'left', 'right', 'enter', 'demolish'].includes(b)) {
        if (s.wheel) {
          const dirs = ['up', 'right', 'down', 'left'];
          if (b === 'enter') { const go = ['bag', 'design', 'map', 'fly'][s.wsel || 0]; if (go === 'fly') { menu(p, null); base.setFly(p); } else { menu(p, null); onButton(p, go); } }
          else if (dirs.includes(b)) s.wsel = dirs.indexOf(b);
        }
        else if (s.map && s.view) {
          const step = s.view.z * 0.18;
          if (b === 'enter') s.view.z = Kit.clamp(s.view.z * 0.75, 10, 400);
          else { s.view.x = Kit.clamp(s.view.x + ({ left: -step, right: step }[b] || 0), 0, v.W); s.view.y = Kit.clamp(s.view.y + ({ up: -step, down: step }[b] || 0), 0, v.H); }
        }
        else if (s.design) { // A places an outline where you look; the red button removes (after a confirm on the phone)
          if (s.demo) { const d = v.ready && e ? v.demoTarget(e) : null; if (d && b === 'enter') base.demolishAt(p, d.x, d.y, d.side, d.lv); }
          else { const g = v.ready && e ? v.ghost(e) : null; if (g && b === 'enter') base.placeAt(p, g.x, g.y, g.k, g.side, g.lv, -1); }
        }
        else if (s.orders && e && s.item) { // an item card: up/down pick a row, left/right change it, A saves (or transfers)
          const card = base.itemCard(s.item, p);
          if (!card) menu(p, null);
          else if (b === 'enter') { if (s.pend) { base.itemTransfer(p, s.item, s.pend.key); s.pend = null; } else menu(p, null); }
          else if (b === 'up' || b === 'down') { s.cur = Kit.clamp(s.cur + (b === 'down' ? 1 : -1), 0, card.rows.length - 1); s.pend = null; }
          else if (b === 'left' || b === 'right') { const r = card.rows[Kit.clamp(s.cur, 0, card.rows.length - 1)], res = base.itemAdjust(p, s.item, r.k, b === 'right' ? 1 : -1); s.pend = res.conflict || null; if (s.pend) s.pend.row = r.k; }
        }
        else if (s.clan && e) { // the clan page: pick a bot or player, A opens its card
          const list = base.clanList(p);
          if (b === 'enter') {
            const it = list[Kit.clamp(s.cur, 0, list.length - 1)];
            if (it && (it.what === 'bot' || heroOf2(v, it.id))) { s.clanCur = s.cur; s.target = it.id; s.item = null; s.fromClan = true; s.pend = null; base.botOpen(it.id); menu(p, 'orders'); }
            else if (it) base.clanAct(p, it.what, it.id);
          } else s.cur = Kit.clamp(s.cur + ({ up: -1, left: -1, down: 1, right: 1 }[b] || 0), 0, Math.max(0, list.length - 1));
        }
        else if (s.orders && e && heroOf2(v, s.target)?.p.bot) { // a bot's card
          const t = heroOf2(v, s.target), card = base.botCard(p, t.key), rows = botRows(e);
          s.cur = Kit.clamp(s.cur, 0, rows.length - 1);
          if (!card) menu(p, null);
          else if (b === 'enter') {
            if (s.pend) { base.itemTransfer(p, s.pend.ref, s.pend.key); s.pend = null; }
            else if (rows[s.cur] === 'banish') { base.clanAct(p, 'bot', t.key); menu(p, null); }
            else onButton(p, 'exit');
          } else if (b === 'up' || b === 'down') { s.cur = Kit.clamp(s.cur + (b === 'down' ? 1 : -1), 0, rows.length - 1); s.pend = null; }
          else if ((b === 'left' || b === 'right') && rows[s.cur] !== 'banish') { const res = base.botAdjust(p, t.key, rows[s.cur], b === 'right' ? 1 : -1); s.pend = res.conflict || null; }
        }
        else if (s.orders && e) {
          const t = heroOf2(v, s.target), list = ordersList(v, e, t);
          if (!t) menu(p, null);
          else if (b === 'enter') {
            const it = list[s.cur];
            if (it?.act === 'ban') { base.clanAct(p, t.p.bot ? 'bot' : 'player', t.key); if (!t.p.bot) menu(p, null); }
            else if (it) base.orderBot(p, t.key, it.act);
          } else s.cur = Kit.clamp(s.cur + ({ up: -1, left: -1, down: 1, right: 1 }[b] || 0), 0, Math.max(0, list.length - 1));
        }
        else if (s.bag && e && b !== 'demolish') {
          const list = curList(v, e, s), it = list[s.cur];
          if (s.chestMode && it && it.kind === 'settings' && b === 'enter') { const ref = base.chestRefFor(p); if (ref) { s.item = ref; s.target = null; s.pend = null; s.fromClan = false; menu(p, 'orders'); } }
          else if (s.tabRow && !s.chestMode) { // the tab row sits above the first row of items
            if (b === 'left' || b === 'right' || b === 'enter') { s.tab = (s.tab + (b === 'left' ? TABS.length - 1 : 1)) % TABS.length; s.cur = 0; }
            else if (b === 'down') s.tabRow = false;
          }
          else if (b === 'up' && s.cur < 3 && !s.chestMode) s.tabRow = true;
          else if (b === 'enter') {
            if (it && (it.kind === 'take' || it.kind === 'put')) base.chestMove(p, it.k, it.kind, s.qty);
            else if (it && it.kind !== 'none') {
              base.onButton(p, (it.kind === 'make' ? 'c' : 's') + it.i);
              hub.send(p.id, { t: 'buzz', ms: 30 });
              if (it.kind === 'hold') menu(p, null);
              else s.cur = Math.max(0, curList(base.view(), e, s).findIndex((x) => x.kind === 'make' && x.i === it.i)); // stay on it, to make more
            }
          } else s.cur = Kit.clamp(s.cur + { up: -3, down: 3, left: -1, right: 1 }[b], 0, Math.max(0, list.length - 1));
        }
        return true;
      }
      if ((b === 'hprev' || b === 'hnext') && e) { // step through everything in the menu, in order
        const m = menuOf(v, e, s), flat = leavesOf(m.tree), i = Math.max(0, flat.findIndex((x) => x.id === m.cur));
        pickLeaf(p, s, v, e, flat[(i + (b === 'hnext' ? 1 : -1) + flat.length) % flat.length].id);
        return true;
      }
      return false;
    }

    // ---- WebGL ----
    const glc = document.createElement('canvas');
    const gl = glc.getContext('webgl', { antialias: false });
    let prog, loc, terrainBuf, terrainCount = 0, terrainSeed = null, dynBuf, planBuf = null;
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
        uniform vec3 eye, sky; uniform float day, fogEnd, alpha, grey; uniform vec4 L[8];
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // The surface type rides in the length of the normal: 1 plain, then planks, bricks, cobble, boards, roof tiles, ground.
        vec3 surface(vec3 base, vec3 N, float m) {
          bool top = abs(N.y) > 0.6;
          float u = top ? vP.x : (abs(N.x) > abs(N.z) ? vP.z : vP.x);
          float w = top ? vP.z : vP.y;
          float k = 1.0;
          if (m < 1.5) {
            float r = w / 0.2, f = fract(r), id = floor(r);
            k = mix(0.58, 1.0, smoothstep(0.0, 0.1, min(f, 1.0 - f)));
            k *= 0.88 + 0.24 * hash(vec2(id, floor(u / 1.3 + id)));
            k *= 0.95 + 0.05 * sin(u * 30.0 + id * 5.0);
          } else if (m < 2.5) {
            float r = w / 0.2, id = floor(r), uo = u / 0.45 + mod(id, 2.0) * 0.5;
            vec2 f = vec2(fract(uo), fract(r));
            float mortar = (min(f.x, 1.0 - f.x) < 0.05 || min(f.y, 1.0 - f.y) < 0.1) ? 1.0 : 0.0;
            base = mix(base * (0.8 + 0.34 * hash(vec2(floor(uo), id))), vec3(0.62, 0.62, 0.6), mortar * 0.8);
          } else if (m < 3.5) {
            vec2 g = vec2(u, w) * 4.0, f = fract(g);
            k = (0.74 + 0.44 * hash(floor(g))) * (0.8 + 0.2 * smoothstep(0.0, 0.18, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))));
          } else if (m < 4.5) {
            float r = u / 0.14, f = fract(r), id = floor(r);
            k = mix(0.6, 1.0, smoothstep(0.0, 0.12, min(f, 1.0 - f))) * (0.9 + 0.2 * hash(vec2(id, 3.0)));
          } else if (m < 5.5) {
            float r = w / 0.15, id = floor(r), uo = u / 0.3 + mod(id, 2.0) * 0.5;
            k = (0.66 + 0.34 * fract(r)) * (0.88 + 0.24 * hash(vec2(floor(uo), id)));
          } else {
            k = 0.9 + 0.2 * hash(floor(vP.xz * 7.0)) + 0.06 * (hash(floor(vP.xz * 2.0)) - 0.5);
          }
          return base * k;
        }
        void main() {
          if (vC.r > 1.5) { gl_FragColor = vec4(vC - 2.0, alpha); return; }
          vec3 N = normalize(vN); float m = floor((length(vN) - 1.0) * 4.0 + 0.5);
          vec3 vC2 = m > 0.5 ? surface(vC, N, m) : vC;
          float sun = max(dot(N, normalize(vec3(0.5, 0.8, 0.3))), 0.0);
          vec3 col = vC2 * mix(vec3(0.10, 0.12, 0.22), vec3(0.55 + 0.55 * sun), day);
          float glow = 0.0;
          for (int i = 0; i < 8; i++) {
            if (L[i].w <= 0.0) continue;
            float k = clamp(1.0 - distance(vP, L[i].xyz) / L[i].w, 0.0, 1.0);
            glow = max(glow, k);
          }
          col += vC2 * vec3(0.95, 0.62, 0.32) * glow * (1.0 - day);
          float fog = clamp((distance(vP, eye) - fogEnd * 0.55) / (fogEnd * 0.45), 0.0, 1.0);
          vec3 oc = mix(col, sky, fog);
          oc = mix(oc, vec3(dot(oc, vec3(0.3, 0.59, 0.11))), grey);
          gl_FragColor = vec4(oc, alpha);
        }`));
      gl.linkProgram(prog);
      loc = { p: gl.getAttribLocation(prog, 'p'), nm: gl.getAttribLocation(prog, 'nm'), c: gl.getAttribLocation(prog, 'c') };
      for (const u of ['vp', 'eye', 'sky', 'day', 'fogEnd', 'alpha', 'grey', 'L']) loc[u] = gl.getUniformLocation(prog, u);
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
      platRev = v.buildRev; plat = new Map();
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
      for (const [key, c] of chunks) { // keep every chunk whose buildings did not change
        const cx = key % 64, cy = (key - cx) / 64;
        if (c.sig === chunkSig(v, cx, cy)) continue;
        if (gl && c.buffer) gl.deleteBuffer(c.buffer);
        chunks.delete(key);
      }
    }
    // A short description of everything that decides how a chunk's buildings look.
    function chunkSig(v, cx, cy) {
      const part = (p) => (p ? `${p.k}${p.n || 1}${p.dir || 0}${p.g !== undefined ? 'g' + Math.floor(p.g * 3) + (p.g >= 1 ? 'r' : '') : ''}` : '');
      const lvl = (d) => (d ? part(d) + Object.entries(d.edges || {}).map(([sd, e]) => sd + part(e)).join(',') + '/' + part(d.top) : '');
      let sig = '';
      for (let y = cy * CH; y < Math.min(v.H, cy * CH + CH); y++) for (let x = cx * CH; x < Math.min(v.W, cx * CH + CH); x++) {
        const i = y * v.W + x, b = v.builds.get(i);
        if (!b) continue;
        sig += `|${i}:${lvl(b)}:${plat.get(i) || 0}`;
        if (b.levels) for (const [l, d] of Object.entries(b.levels)) sig += `#${l}${lvl(d)}`;
      }
      return sig;
    }
    function height(v, x, y, lv = 0) {
      const raw = rawHeight(v, x, y);
      if (!plat.size) return raw;
      const p = plat.get(Kit.clamp(Math.floor(y), 0, v.H - 1) * v.W + Kit.clamp(Math.floor(x), 0, v.W - 1));
      return p === undefined ? raw : Math.max(raw, p + lv * (v.WALL_H || 2.2));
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
    let curMat = 0;
    function tri(a, b, c, col) {
      ensureCapacity(n + 27);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = (Math.hypot(nx, ny, nz) || 1) / (1 + curMat * 0.25); nx /= l; ny /= l; nz /= l;
      for (const p of [a, b, c]) { dyn[n++] = p[0]; dyn[n++] = p[1]; dyn[n++] = p[2]; dyn[n++] = nx; dyn[n++] = ny; dyn[n++] = nz; dyn[n++] = col[0]; dyn[n++] = col[1]; dyn[n++] = col[2]; }
    }
    // A box centred on (x, z) with its bottom at y: sx along the facing direction, sz across it.
    function box(x, y, z, sx, sy, sz, col, yaw = 0, mat = 0) {
      curMat = mat;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const P = (i, j, k) => [x + (i * sx * c - k * sz * s) / 2, y + j * sy, z + (i * sx * s + k * sz * c) / 2];
      const q = [P(-1, 0, -1), P(1, 0, -1), P(1, 0, 1), P(-1, 0, 1), P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1)];
      for (const [a, b, d, e] of [[4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]) { tri(q[a], q[b], q[d], col); tri(q[a], q[d], q[e], col); }
      curMat = 0;
    }
    function cone(x, y, z, r, h, col, sides = 6) {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Kit.TAU, b = ((i + 1) / sides) * Kit.TAU;
        tri([x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x, y + h, z], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], col);
      }
    }
    // A rounded-looking clump of leaves or stone: two boxes turned against each other make an eight-sided lump.
    function lump(x, y, z, r, h, col) { box(x, y, z, r * 2, h, r * 2, col, 0); box(x, y, z, r * 2, h, r * 2, col, Math.PI / 4); }
    const shade = (c, f) => [c[0] * f, c[1] * f, c[2] * f];
    function drawTree(v, i, X, G, Z) {
      const h = (i * 37) % 10, k = 0.85 + h / 30, ground = v.terrain[i], T = performance.now() / 900;
      const sway = Math.sin(T + i * 0.7) * 0.04, yaw0 = (i % 7) * 0.9;
      if (ground === 1) { // palm on the sand: a leaning trunk and a crown of drooping fronds
        const lean = 0.07 * (h % 3 - 1) + 0.05;
        for (let j = 0; j < 4; j++) box(X + lean * j + sway * (j / 3), G + j * 0.5 * k, Z, 0.2 - j * 0.015, 0.52 * k, 0.2 - j * 0.015, [0.52 + j * 0.02, 0.38, 0.22]);
        const tx = X + lean * 4 + sway, ty = G + 2 * k, tz = Z;
        for (let a = 0; a < 6; a++) {
          const yaw = yaw0 + a * 1.047, cx = Math.cos(yaw), cz = Math.sin(yaw);
          box(tx + cx * 0.45, ty, tz + cz * 0.45, 0.95, 0.05, 0.2, [0.2, 0.55, 0.22], -yaw);
          box(tx + cx * 1.0, ty - 0.22, tz + cz * 1.0, 0.45, 0.05, 0.17, [0.17, 0.48, 0.2], -yaw);
        }
        box(tx, ty - 0.1, tz, 0.16, 0.16, 0.16, [0.4, 0.28, 0.12]);
      } else if (ground === 4) { // a wind-bent tree on the rocks
        box(X, G, Z, 0.22, 0.55 * k, 0.22, [0.3, 0.22, 0.16]);
        box(X + 0.1, G + 0.55 * k, Z, 0.2, 0.55 * k, 0.2, [0.32, 0.23, 0.16]);
        lump(X + 0.3 + sway, G + 1.0 * k, Z, 0.85 * k, 0.3 * k, [0.17, 0.33, 0.22]);
        lump(X - 0.05 + sway, G + 1.2 * k, Z + 0.1, 0.5 * k, 0.25 * k, [0.2, 0.38, 0.25]);
      } else if (h === 9) { // birch: pale trunk, light narrow crown
        box(X, G, Z, 0.17, 1.5 * k, 0.17, [0.9, 0.9, 0.84]); box(X, G + 0.55 * k, Z, 0.19, 0.08, 0.19, [0.2, 0.2, 0.2]); box(X, G + 1.0 * k, Z, 0.19, 0.07, 0.19, [0.2, 0.2, 0.2]);
        lump(X + sway, G + 1.2 * k, Z, 0.5 * k, 0.6 * k, [0.5, 0.68, 0.26]); lump(X + sway * 1.4, G + 1.7 * k, Z, 0.34 * k, 0.45 * k, [0.58, 0.75, 0.3]);
      } else { // a broad oak, a few turning gold
        const leaf = h === 8 ? [0.78, 0.45, 0.14] : h < 4 ? [0.2, 0.5, 0.2] : [0.3, 0.58, 0.22];
        box(X, G, Z, 0.32, 0.8 * k, 0.32, [0.38, 0.26, 0.15]);
        lump(X + sway * 0.6, G + 0.65 * k, Z, 0.68 * k, 0.5 * k, shade(leaf, 0.85));
        lump(X + 0.22 * k + sway, G + 1.0 * k, Z - 0.1, 0.46 * k, 0.45 * k, leaf);
        lump(X - 0.15 * k + sway, G + 1.22 * k, Z + 0.08, 0.5 * k, 0.45 * k, shade(leaf, 1.1));
      }
    }
    function drawBoulder(v, i, X, G, Z) { // big and grey; it shrinks as it is mined and swells as it heals
      const s = 0.5 + 0.5 * Math.min(1, v.nodeA[i] / 40), yaw = (i % 11) * 0.6;
      lump(X, G, Z, 0.95 * s, 0.85 * s, [0.5, 0.51, 0.57]);
      lump(X + 0.2 * s, G + 0.7 * s, Z - 0.1 * s, 0.68 * s, 0.7 * s, [0.58, 0.59, 0.65]);
      lump(X - 0.55 * s, G, Z + 0.35 * s, 0.5 * s, 0.55 * s, [0.45, 0.46, 0.52]);
      lump(X + 0.55 * s, G, Z + 0.5 * s, 0.34 * s, 0.38 * s, [0.55, 0.56, 0.6]);
      box(X + 0.15 * s, G + 1.38 * s, Z - 0.1 * s, 0.5 * s, 0.08, 0.4 * s, [0.3, 0.48, 0.25], yaw); // moss on top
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
        curMat = t === WATER ? 0 : 6; tri(a, d, c, col); tri(a, c, b, col); curMat = 0;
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
    const along = (f, a, y0, h, len, thick, col, mat = 0) => (f.horiz ? box(f.cx + a, y0, f.cz, len, h, thick, col, 0, mat) : box(f.cx, y0, f.cz + a, thick, h, len, col, 0, mat));
    const offs = (X, Z, yaw, a, b) => [X + a * Math.cos(yaw) - b * Math.sin(yaw), Z + a * Math.sin(yaw) + b * Math.cos(yaw)]; // a along the piece's width, b towards its front
    const WOOD = [0.5, 0.33, 0.19], STONE = [0.5, 0.52, 0.57], DOORC = [0.86, 0.62, 0.34], FRAME = [0.36, 0.23, 0.12];
    let obj_g = 0;
    function drawTopPiece(v, X, L, Z, tk, dir = 0) {
      const P = v.PIECES || {}, yaw = (dir & 3) * (Math.PI / 2), WH = v.WALL_H || 2.2;
      const at = (a, b) => offs(X, Z, yaw, a, b);
      if (tk === 'bed') {
        const [hx, hz] = at(0, -0.3);
        box(X, L + 0.12, Z, 0.7, 0.18, 0.95, P.bed?.c3 || [0.55, 0.18, 0.22], yaw);
        for (const [a, b] of [[-0.33, -0.45], [0.33, -0.45], [-0.33, 0.45], [0.33, 0.45]]) { const [px, pz] = at(a, b); box(px, L, pz, 0.08, 0.14, 0.08, FRAME, yaw, 1); }
        const [bx, bz] = at(0, -0.5); box(bx, L, bz, 0.74, 0.55, 0.08, [0.42, 0.27, 0.15], yaw, 1);
        box(hx, L + 0.3, hz, 0.55, 0.12, 0.25, [0.95, 0.95, 0.95], yaw);
        const [qx, qz] = at(0, 0.18); box(qx, L + 0.3, qz, 0.68, 0.04, 0.5, [0.7, 0.24, 0.3], yaw);
      }
      else if (tk === 'vault') { // a big chest over four blocks; its other three blocks are drawn as nothing
        const cx = X + 0.5, cz = Z + 0.5;
        box(cx, L, cz, 1.8, 0.8, 1.4, P.chest?.c3 || WOOD, 0, 1); box(cx, L + 0.8, cz, 1.9, 0.22, 1.5, [0.42, 0.27, 0.15], 0, 1);
        for (const a of [-0.55, 0.55]) box(cx + a, L, cz, 0.12, 1.02, 1.56, [0.3, 0.3, 0.34]);
        box(cx, L + 0.45, cz + 0.72, 0.22, 0.26, 0.08, [3, 2.6, 1.4]);
      }
      else if (tk === 'chest') {
        box(X, L, Z, 0.72, 0.42, 0.52, P.chest?.c3 || WOOD, yaw, 1); box(X, L + 0.42, Z, 0.76, 0.12, 0.56, [0.42, 0.27, 0.15], yaw, 1);
        for (const a of [-0.25, 0.25]) { const [px, pz] = at(a, 0); box(px, L, pz, 0.07, 0.54, 0.6, [0.3, 0.3, 0.34], yaw); }
        const [lx, lz] = at(0, 0.28); box(lx, L + 0.3, lz, 0.12, 0.14, 0.05, [3, 2.6, 1.4], yaw);
      }
      else if (tk === 'bench') {
        for (const [lx, lz] of [[-0.3, -0.22], [0.3, -0.22], [-0.3, 0.22], [0.3, 0.22]]) box(X + lx, L, Z + lz, 0.1, 0.52, 0.1, [0.42, 0.27, 0.15], 0, 1);
        box(X, L + 0.52, Z, 0.86, 0.12, 0.66, P.bench?.c3 || [0.62, 0.42, 0.23], yaw, 1);
        const [vx, vz] = at(-0.25, -0.05); box(vx, L + 0.64, vz, 0.24, 0.14, 0.18, [0.38, 0.4, 0.45], yaw, 3);
        const [sx, sz] = at(0.2, 0.05); box(sx, L + 0.64, sz, 0.34, 0.04, 0.05, [0.7, 0.7, 0.75], yaw); box(sx, L + 0.64, sz, 0.05, 0.14, 0.05, [0.5, 0.35, 0.2], yaw);
      }
      else if (tk === 'well') {
        box(X, L, Z, 0.78, 0.55, 0.78, [0.55, 0.57, 0.62], 0, 3); box(X, L + 0.45, Z, 0.56, 0.12, 0.56, P.well?.c3 || [0.18, 0.49, 0.82]);
        box(X - 0.3, L + 0.55, Z, 0.08, 0.7, 0.08, WOOD, 0, 1); box(X + 0.3, L + 0.55, Z, 0.08, 0.7, 0.08, WOOD, 0, 1); box(X, L + 1.25, Z, 0.76, 0.1, 0.32, WOOD, 0, 1);
        box(X, L + 1.0, Z, 0.03, 0.25, 0.03, [0.8, 0.75, 0.55]); box(X, L + 0.85, Z, 0.14, 0.16, 0.14, [0.45, 0.3, 0.18], 0, 1);
      }
      else if (tk === 'stairs') {
        const sh = WH / 4;
        for (let st = 0; st < 4; st++) {
          const [px, pz] = at(0, -0.33 + st * 0.22);
          box(px, L + st * sh, pz, 0.82, sh, 0.24, P.stairs?.c3 || [0.64, 0.45, 0.26], yaw, 1);
        }
      }
      else if (tk === 'cook') {
        box(X, L, Z, 0.84, 0.56, 0.7, P.cook?.c3 || [0.62, 0.34, 0.26], yaw, 2);
        box(X, L + 0.56, Z, 0.9, 0.07, 0.76, [0.38, 0.38, 0.42], yaw, 3);
        const [mx, mz] = at(0, 0.33); box(mx, L + 0.1, mz, 0.4, 0.28, 0.06, [0.08, 0.08, 0.1], yaw);
        const [fx, fz] = at(0, 0.36); box(fx, L + 0.14, fz, 0.22, 0.12, 0.04, [3, 2.4, 1.6], yaw);
        const [cx, cz] = at(-0.27, -0.18); box(cx, L + 0.56, cz, 0.18, 0.62, 0.18, [0.5, 0.3, 0.24], yaw, 2);
        const [px, pz] = at(0.12, 0.0); box(px, L + 0.63, pz, 0.34, 0.2, 0.34, [0.16, 0.16, 0.19], yaw); box(px, L + 0.83, pz, 0.28, 0.03, 0.28, [0.55, 0.45, 0.3], yaw);
      }
      else if (tk === 'plot') {
        box(X, L, Z, 0.9, 0.14, 0.9, [0.36, 0.24, 0.14], yaw, 6);
        const g = obj_g, stage = g >= 1 ? 3 : Math.floor(g * 3) + 1, h = [0.12, 0.3, 0.5, 0.62][stage], col = g >= 1 ? [0.9, 0.55, 0.15] : [0.3, 0.62, 0.22];
        for (const [a, b] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25], [0, 0]]) { box(X + a, L + 0.14, Z + b, 0.1, h, 0.1, col); if (stage > 1) box(X + a, L + 0.14 + h, Z + b, 0.2, 0.08, 0.2, g >= 1 ? [0.95, 0.7, 0.2] : [0.25, 0.55, 0.2]); }
      }
      else if (tk === 'post') {
        const top = L + 1.55;
        for (const [a, b] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) box(X + a, L, Z + b, 0.13, 2.25, 0.13, FRAME, 0, 1);
        box(X, top, Z, 0.96, 0.1, 0.96, WOOD, 0, 1);
        for (const [a, b, sa, sb] of [[0, -0.43, 0.9, 0.05], [0, 0.43, 0.9, 0.05], [-0.43, 0, 0.05, 0.9], [0.43, 0, 0.05, 0.9]]) box(X + a, top + 0.1, Z + b, sa, 0.38, sb, WOOD, 0, 1);
        box(X, L + 2.0, Z, 1.2, 0.1, 1.2, [0.56, 0.28, 0.22], 0, 5); box(X, L + 2.1, Z, 0.84, 0.1, 0.84, [0.56, 0.28, 0.22], 0, 5); box(X, L + 2.2, Z, 0.46, 0.1, 0.46, [0.5, 0.24, 0.19], 0, 5);
        for (let r = 0; r < 5; r++) box(X, L + 0.2 + r * 0.26, Z + 0.4, 0.5, 0.05, 0.05, WOOD, 0, 1);
        box(X + 0.36, top + 0.1, Z + 0.36, 0.1, 0.1, 0.1, [3, 2.4, 1.2]);
      }
    }
    function drawLevel(v, i, x, y, X, Z, L, obj, live) {
      const P = v.PIECES || {}, WH = v.WALL_H || 2.2;
      for (const [sd, c] of Object.entries(obj.edges || {})) {
        if (c.k === 'door') { live.push({ i, kind: 'edoor', sd: +sd, L }); continue; }
        const f = edgeFrame(x, y, +sd), col = P[c.k]?.c3 || (c.k === 'wall' ? WOOD : STONE);
        if (c.k === 'fence') {
          for (const a of [-0.46, 0.46]) along(f, a, L, 1.0, 0.1, 0.1, FRAME, 1);
          for (const h0 of [0.3, 0.64]) along(f, 0, L + h0, 0.09, 1.0, 0.05, col, 1);
          continue;
        }
        const tall = (c.n || 1) * WH - 0.04;
        if (c.k === 'stonewall') { along(f, 0, L, tall, 1.02, 0.16, col, 2); along(f, 0, L + tall, 0.07, 1.1, 0.24, [0.4, 0.42, 0.47], 3); along(f, 0, L, 0.14, 1.06, 0.2, [0.42, 0.44, 0.49], 3); }
        else { along(f, 0, L, tall, 1.02, 0.12, col, 1); for (const a of [-0.5, 0.5]) along(f, a, L, tall + 0.1, 0.14, 0.18, FRAME, 1); along(f, 0, L + tall - 0.06, 0.07, 1.02, 0.2, FRAME, 1); }
      }
      const tk = obj.top?.k;
      if (tk === 'fire') live.push({ i, kind: 'fire', L });
      else if (tk) { obj_g = obj.top.g || 0; drawTopPiece(v, X, L, Z, tk, obj.top.dir || 0); }
    }
    // The parts that never move: baked once per chunk and reused every frame.
    function drawStatic(v, i, b, live) {
      const x = i % v.W, y = (i - x) / v.W, X = x + 0.5, Z = y + 0.5, P = v.PIECES || {}, WH = v.WALL_H || 2.2;
      if (BASEK[b.k]) {
        const L = plat.get(i), pDef = P[b.k] || {};
        box(X, L - 0.16, Z, 1, 0.16, 1, pDef.c3 || (b.k === 'stonebase' ? [0.55, 0.57, 0.62] : [0.62, 0.45, 0.27]), 0, b.k === 'stonebase' ? 3 : 1);
        for (const [cx, cz] of [[x + 0.07, y + 0.07], [x + 0.93, y + 0.07], [x + 0.07, y + 0.93], [x + 0.93, y + 0.93]]) {
          const g = rawHeight(v, cx, cz) - 0.05;
          box(cx, g, cz, 0.11, L - 0.16 - g, 0.11, pDef.leg3 || [0.4, 0.28, 0.16], 0, 1);
        }
        drawLevel(v, i, x, y, X, Z, L, b, live);
        for (const [lvStr, lobj] of Object.entries(b.levels || {})) {
          const lv = +lvStr, yLv = L + lv * WH;
          box(X, yLv - 0.14, Z, 1.02, 0.14, 1.02, P[lobj.k]?.c3 || [0.72, 0.54, 0.32], 0, lobj.k === 'roof' ? 5 : 1);
          drawLevel(v, i, x, y, X, Z, yLv, lobj, live);
        }
        return;
      }
      const G = rawHeight(v, X, Z) - 0.05;
      if (b.k === 'wall' || b.k === 'stonewall') box(X, G, Z, 1, (b.n || 1) * WH - 0.04, 1, P[b.k]?.c3 || (b.k === 'wall' ? WOOD : STONE), 0, b.k === 'wall' ? 1 : 2);
      else if (b.k === 'door' || b.k === 'fire') live.push({ i, kind: b.k, L: G });
      else if (b.k === 'bed') drawTopPiece(v, X, G, Z, 'bed', 0);
    }
    // Doors and fires change every frame, so they are drawn fresh.
    function drawLive(v, d) {
      const x = d.i % v.W, y = (d.i - x) / v.W, X = x + 0.5, Z = y + 0.5, open = v.doorOpen(d.i);
      const WH = v.WALL_H || 2.2, dh = WH - 0.3, lh = 0.26;
      if (d.kind === 'edoor') {
        const f = edgeFrame(x, y, d.sd);
        along(f, -0.46, d.L, dh, 0.1, 0.16, FRAME); along(f, 0.46, d.L, dh, 0.1, 0.16, FRAME); along(f, 0, d.L + dh, lh, 1.02, 0.16, FRAME);
        if (open) (f.horiz ? box(f.cx - 0.42, d.L, f.cz + 0.38, 0.1, dh - 0.05, 0.76, DOORC) : box(f.cx + 0.38, d.L, f.cz - 0.42, 0.76, dh - 0.05, 0.1, DOORC));
        else { along(f, 0, d.L, dh - 0.05, 0.82, 0.1, DOORC, 4); along(f, 0.25, d.L + dh * 0.45, 0.14, 0.1, 0.16, [3, 2.82, 2.3]); }
      } else if (d.kind === 'door') {
        if (open) { box(X - 0.42, d.L, Z - 0.42, 0.16, dh, 0.16, FRAME); box(X + 0.42, d.L, Z + 0.42, 0.16, dh, 0.16, FRAME); box(X - 0.42, d.L, Z + 0.05, 0.12, dh - 0.05, 0.75, DOORC); }
        else { box(X, d.L, Z, 0.9, dh, 0.9, DOORC, 0, 4); box(X, d.L + dh, Z, 1, lh, 1, FRAME); }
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
        c = { buffer, count, live, sig: chunkSig(v, cx, cy) };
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
            if (t === TREE) drawTree(v, i, X, G, Z);
            else if (t === BOULDER) drawBoulder(v, i, X, G, Z);
            else if (t === ROCK || t === ORE) {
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
          const G = height(v, b.x + 0.5, b.y + 0.5, b.lv || 0) + 0.03 + L * (v.WALL_H || 2.2);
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
        const g = height(v, e.x, e.y, e.lv || 0) + (e.alt || 0) + (e.boat ? 0.3 + Math.sin(performance.now() / 500) * 0.03 : 0), w = gait(e), a = smoothAim(e), c = Math.cos(a), s = Math.sin(a);
        if (e.boat && e.dead <= 0) { // a small sailing boat under the hero
          const hull = [0.5, 0.33, 0.18];
          box(e.x, g - 0.32, e.y, 1.7, 0.3, 0.85, hull, a); box(e.x + c * 0.95, g - 0.22, e.y + s * 0.95, 0.45, 0.2, 0.4, hull, a);
          for (const side of [-0.45, 0.45]) box(e.x - s * side, g - 0.05, e.y + c * side, 1.6, 0.08, 0.06, [0.62, 0.43, 0.22], a);
          box(e.x - c * 0.45, g - 0.1, e.y - s * 0.45, 0.07, 1.7, 0.07, [0.4, 0.28, 0.15]);
          box(e.x - c * 0.45 + c * 0.05, g + 0.35, e.y - s * 0.45 + s * 0.05, 0.04, 1.0, 0.7, [0.95, 0.93, 0.85], a + Math.PI / 2);
        }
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
      { // butterflies by day, fireflies at night, drifting round each viewer
        const T = performance.now() / 1000, dark = v.clock >= 290 && v.clock < 405;
        if (dark || v.weather !== 'rain' && v.weather !== 'storm') for (const c of centres) for (let k = 0; k < 7; k++) {
          const ph = T * (0.25 + k * 0.03) + k * 1.9 + c.x * 0.1, rr = 3 + 6 * ((k * 37) % 7) / 7, bx = c.x + Math.cos(ph) * rr, bz = c.y + Math.sin(ph * 0.83) * rr;
          if (bx < 0 || bz < 0 || bx >= v.W || bz >= v.H || v.terrain[Math.floor(bz) * v.W + Math.floor(bx)] === 0) continue;
          const gy = height(v, bx, bz) + 0.7 + (k % 3) * 0.35 + Math.sin(T * 2.5 + k) * 0.18;
          if (dark) box(bx, gy, bz, 0.05, 0.05, 0.05, Math.sin(T * 3 + k * 2) > -0.3 ? [2.8, 2.5, 0.7] : [0.2, 0.2, 0.1]);
          else box(bx, gy, bz, 0.04 + Math.abs(Math.sin(T * 13 + k)) * 0.12, 0.02, 0.07, k % 2 ? [1, 0.75, 0.2] : [0.95, 0.45, 0.75], ph);
        }
      }
      for (const b of v.bags) { const gy = height(v, b.x, b.y); box(b.x, gy, b.y, 0.45, 0.35, 0.35, [0.75, 0.5, 0.2]); box(b.x, gy + 0.4, b.y, 0.12, 5, 0.12, [2.4, 2, 0.6]); } // a gold beam marks it
      staticVerts = [...visibleChunks].reduce((sum, ch) => sum + ch.count, 0);
      return byCentre;
    }
    // Semi-transparent 3D meshes for planned pieces (used in 3D Build Sandbox mode).
    function buildPlan3D(v, centres) {
      const sd = dyn, sn = n, P = v.PIECES || {}, WH = v.WALL_H || 2.2;
      dyn = scratch; n = 0;
      let count = 0;
      try {
        for (const b of v.house) {
          if (!centres.some((c) => Math.abs(b.x - c.x) < 28 && Math.abs(b.y - c.y) < 28)) continue;
          const X = b.x + 0.5, Z = b.y + 0.5, baseY = height(v, X, Z, b.lv || 0), pDef = P[b.k] || {};
          const col = pDef.c3 || [0.7, 0.85, 1.0];
          if (b.slot === 'base') {
            const L = Math.max(rawHeight(v, X, Z) + 0.35, baseY);
            box(X, L - 0.16, Z, 1, 0.16, 1, col);
          } else if (b.slot === 'floor' || b.slot === 'roof') {
            box(X, baseY - 0.14, Z, 1.02, 0.14, 1.02, col);
          } else if (b.slot === 'edge') {
            const f = edgeFrame(b.x, b.y, b.side);
            along(f, 0, baseY + b.level * WH, (b.n - b.level) * WH - 0.04, 1.02, 0.14, col);
          } else if (b.slot === 'top') {
            if (b.k === 'fire') cone(X, baseY + 0.05, Z, 0.24, 0.65, col);
            else drawTopPiece(v, X, baseY, Z, b.k, b.dir || 0);
          }
        }
        count = n / 9;
        if (count) {
          if (!planBuf) planBuf = gl.createBuffer();
          if (planBuf) { gl.bindBuffer(gl.ARRAY_BUFFER, planBuf); gl.bufferData(gl.ARRAY_BUFFER, dyn.subarray(0, n), gl.DYNAMIC_DRAW); }
        }
      } finally {
        scratch = dyn; dyn = sd; n = sn;
      }
      return count;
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
    function camera(v, e, p, s) {
      if (false) {
        const cx = (s.gx ?? Math.floor(e.x)) + 0.5, cz = (s.gy ?? Math.floor(e.y)) + 0.5;
        const g = height(v, cx, cz, s.lv || 0), yaw = (s.k || 0) * (Math.PI / 2), fx = Math.cos(yaw), fy = Math.sin(yaw);
        return { eye: [cx - fx * 7.5, g + 8.5, cz - fy * 7.5], at: [cx, g + 0.6, cz] };
      }
      // Holding something to build: look from higher up, so your body doesn't hide the spot.
      const building = !!v.ITEMS[e.sel]?.build;
      const yaw = yawOf(p), el = building ? Kit.clamp(0.95 + (p.raw?.y2 || 0) * 0.6, 0.2, 1.45) : 0.55 + (p.raw?.y2 || 0) * 0.4, // building starts higher but you can still tilt it all the way down to ground level
      fx = Math.cos(yaw), fy = Math.sin(yaw);
      const px = e.x - fy * 0.75, py = e.y + fx * 0.75, g = height(v, e.x, e.y, e.lv || 0) + (e.alt || 0); // over the right shoulder
      const full = 5;
      let dist = full;
      // Move in closer when a tree, rock or wall is between the camera and you.
      for (let d = 0.6; d <= full && (e.alt || 0) < 1; d += 0.3) {
        const x = Math.floor(px - fx * d * Math.cos(el)), y = Math.floor(py - fy * d * Math.cos(el));
        if (x < 0 || y < 0 || x >= v.W || y >= v.H) break;
        const i = y * v.W + x, t = v.nodeT[i], b = v.builds.get(i);
        const walled = b && (/wall|door/.test(b.k) || (b.edges && Object.values(b.edges).some((ed) => ed && !/fence/.test(ed.k || 'wall'))) || (b.levels && Object.keys(b.levels).length)); // walls and roofs of the new building system
        if ((t === TREE || t === BOULDER || walled) && 1.2 + d * Math.sin(el) < (v.WALL_H || 2.2) + 0.6) { dist = Math.max(walled ? 2.4 : 1.4, d - 0.4); break; }
      }
      const ex = px - fx * dist * Math.cos(el), ey = py - fy * dist * Math.cos(el);
      const eye = [ex, Math.max(height(v, ex, ey) + 0.5, g + 1.2 + dist * Math.sin(el)), ey];
      return { eye, at: [px + fx * 1.6, g + (building ? 0 : 0.7), py + fy * 1.6] };
    }

    // ---- Drawing ----
    let lastDraw = 0, scale = 0.85, avg = 0, staticVerts = 0;
    function draw(ctx, w, h) {
      const v = base.view();
      if (!gl) { Kit.clear(ctx, w, h); Kit.banner(ctx, w, h, 'No 3D here', 'This browser has WebGL turned off. Turn it on to play.', ''); return; }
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
      const anyDesign = mine.some((e) => st(e.p).design);
      const planCount = anyDesign ? buildPlan3D(v, mine.map((e) => { const s = st(e.p); return s.design ? { x: s.gx + 0.5, y: s.gy + 0.5 } : e; })) : 0;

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
        const s = st(q.e.p), cam = camera(v, q.e, q.e.p, s), M = viewProj(cam.eye, cam.at, q.w / q.h);
        q.M = M;
        const r = [Math.round(q.x * scale), Math.round(gh - (q.y + q.h) * scale), Math.round(q.w * scale), Math.round(q.h * scale)];
        gl.viewport(...r); gl.scissor(...r);
        const lum = sky[0] * 0.3 + sky[1] * 0.59 + sky[2] * 0.11, skyV = s.design ? [lum, lum, lum] : sky; // building turns the world grey
        gl.clearColor(...skyV, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(loc.vp, false, M);
        gl.uniform3fv(loc.eye, cam.eye); gl.uniform3fv(loc.sky, skyV); gl.uniform1f(loc.grey, s.design ? 1 : 0);
        gl.uniform1f(loc.day, day); gl.uniform1f(loc.fogEnd, scale < 0.65 ? 20 : 28);
        gl.uniform1f(loc.alpha, 1.0);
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
        if (s.design && planCount && planBuf && gl.enable) {
          gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
          gl.uniform1f(loc.alpha, 0.55); gl.uniform1f(loc.grey, 0); // planned pieces stay in colour, as ghosts
          gl.bindBuffer(gl.ARRAY_BUFFER, planBuf); attribs(); gl.drawArrays(gl.TRIANGLES, 0, planCount);
          gl.uniform1f(loc.alpha, 1.0); gl.depthMask(true); gl.disable(gl.BLEND);
        }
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
      const t = 0.07, edge = g.slot === 'edge', base = g.slot === 'base' || g.slot === 'blueprint', span = g.slot === 'base' ? 2 : 1, WH = v.WALL_H || 2.2;
      const tall = edge ? (v.PIECES?.[g.k]?.h || WH) : base ? 0.16 : g.k === 'fire' ? 0.65 : 0.4;
      const y = height(v, g.x + span / 2, g.y + span / 2, g.lv || 0) + (edge ? g.level * WH : base ? 0.2 : 0);
      let [x0, x1, z0, z1] = [g.x, g.x + (g.w || span), g.y, g.y + (g.h || span)];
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
    function smoothAim(e) { // bots turn gradually instead of snapping
      if (!e.p.bot) return e.aim;
      let a = visAim.get(e.p.id); const t = e.aim;
      if (a === undefined) a = t; else a += Math.atan2(Math.sin(t - a), Math.cos(t - a)) * 0.2;
      visAim.set(e.p.id, a); return a;
    }
    function ensureMapPic(v) {
      if (mapSeed === v.seed && mapPic && mapPic.width === v.W) return;
      mapSeed = v.seed;
      mapPic = document.createElement('canvas'); mapPic.width = v.W; mapPic.height = v.H;
      const g = mapPic.getContext('2d'), cols = ['#1b3a6b', '#c9b27a', '#4f8a43', '#3a6b35', '#77776c'];
      for (let y = 0; y < v.H; y++) for (let x = 0; x < v.W; x++) { g.fillStyle = cols[v.terrain[y * v.W + x]]; g.fillRect(x, y, 1, 1); }
    }
    function minimap(ctx, v, q) {
      ensureMapPic(v);
      const size = q.w < 700 || q.h < 400 ? 100 : 140, span = 32, k = size / span, e = q.e;
      const mx = q.x + 10, my = q.y + 44, x0 = e.x - span / 2, y0 = e.y - span / 2;
      const X = (x) => mx + (x - x0) * k, Y = (y) => my + (y - y0) * k;
      ctx.save(); ctx.beginPath(); ctx.roundRect(mx, my, size, size, 8); ctx.clip();
      ctx.fillStyle = '#1b3a6b'; ctx.fillRect(mx, my, size, size);
      ctx.translate(mx + size / 2, my + size / 2); ctx.rotate(-e.aim - Math.PI / 2); ctx.translate(-mx - size / 2, -my - size / 2);
      ctx.imageSmoothingEnabled = false; ctx.drawImage(mapPic, X(0), Y(0), v.W * k, v.H * k); ctx.imageSmoothingEnabled = true;
      const dots = [null, '#1d4a22', '#b4b8c4', '#e8a33d', '#8a6cff'], made = { fence: '#a57b45', post: '#c9a25f', cook: '#d27a52', wall: '#7a5230', door: '#e0a458', stonewall: '#d0d3dd', fire: '#ff9f1c', bed: '#e04858', base: '#a07a4a', stonebase: '#9aa0b0' };
      const pad = span / 4, empties = [];
      for (let y = Math.max(0, Math.floor(y0 - pad)); y < Math.min(v.H, y0 + span + pad); y++)
        for (let x = Math.max(0, Math.floor(x0 - pad)); x < Math.min(v.W, x0 + span + pad); x++) {
          const i = y * v.W + x, b = v.builds.get(i);
          if (!b && !v.nodeT[i]) continue;
          ctx.fillStyle = b ? made[b.k] : dots[v.nodeT[i]] || '#c9ccd8';
          const s = b ? k : k * 0.7;
          ctx.fillRect(X(x + 0.5) - s / 2, Y(y + 0.5) - s / 2, s, s);
          if (b?.top?.k === 'post' && !b.top.w) empties.push([x, y]);
        }
      if (v.clock >= 290 && v.clock < 405) { ctx.strokeStyle = '#ff3355'; ctx.lineWidth = 2; for (const [x, y] of empties) { ctx.beginPath(); ctx.arc(X(x + 0.5), Y(y + 0.5), k * 1.3 + Math.sin(performance.now() / 200) * 1.2, 0, Kit.TAU); ctx.stroke(); } } // nobody is watching this post tonight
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
        const at = project(q, o.x, height(v, o.x, o.y, o.lv || 0) + (o.alt || 0) + 1.8, o.y);
        if (at) { ctx.font = 'bold 14px system-ui'; ctx.fillStyle = o.p.color; ctx.fillText((ROLE_ICON[o.role] && !o.banished ? ROLE_ICON[o.role] + ' ' : '') + o.p.label, at.x, at.y); }
      }
      ctx.font = 'bold 15px system-ui';
      for (const f of v.floaters) {
        if (Math.hypot(f.x - e.x, f.y - e.y) > 6) continue;
        const at = project(q, f.x, height(v, f.x, f.y) + 1.5 + (1.4 - f.t) * 0.5, f.y);
        if (at) { ctx.fillStyle = f.color; ctx.fillText(f.text, at.x, at.y); }
      }
      // Where you'll hit or build.
      const dt = s.design && s.demo && e.dead <= 0 ? v.demoTarget(e) : null;
      const g = !(s.design && s.demo) && e.dead <= 0 && !s.bag && v.ITEMS[e.sel]?.build ? v.ghost(e) : null;
      if (dt) outline(ctx, v, q, dt);
      else if (g) outline(ctx, v, q, g);
      if (g && !g.ok && g.why && s.design) { ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'center'; const tw = ctx.measureText(g.why).width + 24, ty = q.y + q.h * 0.62; ctx.fillStyle = 'rgba(13,15,28,.8)'; ctx.fillRect(q.x + q.w / 2 - tw / 2, ty - 18, tw, 28); ctx.fillStyle = '#ff9aa8'; ctx.fillText(g.why, q.x + q.w / 2, ty + 1); } // why it can't go here
      else if (e.dead <= 0 && !s.bag && !s.design && !e.fly) {
        const tx = e.x + Math.cos(e.aim) * 1.8, ty = e.y + Math.sin(e.aim) * 1.8, at = project(q, tx, height(v, tx, ty) + 1, ty);
        if (at) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(at.x, at.y, 7, 0, Kit.TAU); ctx.stroke(); }
      }
      if (s.flash > 0) { ctx.strokeStyle = `rgba(255,60,80,${s.flash * 1.6})`; ctx.lineWidth = 18; ctx.strokeRect(q.x, q.y, q.w, q.h); }

      const kit = v.kitFor(e), night = v.clock >= 300 && v.clock < 405;
      const wIcon = v.weather === 'storm' ? ' ⛈️' : v.weather === 'rain' ? ' 🌧️' : '';
      panel(ctx, q.x + 10, q.y + 10, 210, 28);
      ctx.fillStyle = e.p.color; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'left';
      ctx.fillText(`${e.p.label}  ·  Day ${v.day} ${night ? '🌙' : '☀️'}${wIcon}`, q.x + 18, q.y + 24);
      if (v.weather && v.weather !== 'clear') {
        ctx.strokeStyle = v.weather === 'storm' ? 'rgba(180,210,255,.3)' : 'rgba(160,200,255,.18)';
        ctx.lineWidth = 1.5;
        const nDrops = v.weather === 'storm' ? 40 : 20, t = performance.now() * 0.001;
        for (let i = 0; i < nDrops; i++) {
          const rx = q.x + ((i * 97 + t * 240) % q.w), ry = q.y + ((i * 53 + t * 500) % q.h);
          ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 12); ctx.stroke();
        }
      }

      minimap(ctx, v, q);

      // Hotbar with health and food above it.
      const size = 46 * u, by = q.y + q.h - size - 10;
      for (const [i, [val, col]] of [[e.hp / v.MAXHP, '#ff5d73'], [e.food / v.MAXFOOD, '#ffd166'], [(e.thirst ?? v.MAXTHIRST) / v.MAXTHIRST, '#4cc9f0']].entries()) {
        const x = q.x + q.w / 2 - 140 + i * 95;
        ctx.fillStyle = 'rgba(13,15,28,.7)'; ctx.fillRect(x, by - 14, 88, 8);
        ctx.fillStyle = col; ctx.fillRect(x, by - 14, 88 * Kit.clamp(val, 0, 1), 8);
      }
      drawMenuBar(ctx, q, u, menuOf(v, e, s), e.p.color);
      if (e.dead > 0) { ctx.textAlign = 'center'; ctx.font = 'bold 28px system-ui'; ctx.fillStyle = '#fff'; ctx.fillText(`You fainted. Waking in ${Math.ceil(e.dead)}`, q.x + q.w / 2, q.y + q.h / 2); }
      if (v.migrateMode === 'rebuild') {
        panel(ctx, q.x + 20, q.y + 42, q.w - 40, 30, 'rgba(255,93,115,.9)');
        ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui';
        ctx.fillText('All highlighted items will be changed — confirm or go back on your phone', q.x + q.w / 2, q.y + 57, q.w - 50);
      }
      if (v.unsupported?.length) {
        for (const u of v.unsupported) outline(ctx, v, q, { x: u.i % v.W, y: Math.floor(u.i / v.W), k: u.k, slot: 'floor', side: 4, lv: u.lv, ok: false, level: 0 });
      }
      if (!s.orders && !s.bag && !s.design) { const t = targetOf(v, e); if (t) { const at = project(q, t.x, height(v, t.x, t.y, t.lv || 0) + (t.alt || 0) + 2.3, t.y); if (at) { ctx.fillStyle = '#7cf0c5'; ctx.beginPath(); ctx.moveTo(at.x - 7, at.y - 8); ctx.lineTo(at.x + 7, at.y - 8); ctx.lineTo(at.x, at.y + 3); ctx.fill(); } } }
      if (s.wheel) wheelPanel(ctx, v, q, s);
      if (s.orders) ordersPanel(ctx, v, q, s);
      if (s.clan) clanPanel(ctx, v, q, s);
      if (s.bag) bagPanel(ctx, v, q, s);
      if (s.design) designPanel(ctx, v, q, s);
      if (s.map && s.view) mapPanel(ctx, v, q, s);
      ctx.restore();
    }
    // One letter per square: ground type and what's on it. The phone draws the same letters.
    const MADE = { plot: 20, fence: 5, post: 18, cook: 19, wall: 5, stonewall: 6, door: 7, bed: 8, fire: 9, base: 11, stonebase: 12, bench: 13, well: 14, floor: 15, roof: 16, stairs: 17 };
    function onView(p, m) { const s = st(p), v = base.view(); if (s.map) s.view = { x: Kit.clamp(m.x, 0, v.W), y: Kit.clamp(m.y, 0, v.H), z: Kit.clamp(m.z, 10, 400) }; }
    // The laptop shows the same spot and zoom as the phone.
    function mapPanel(ctx, v, q, s) {
      const px = q.x + 12, py = q.y + 12, pw = q.w - 24, ph = q.h - 24, cell = pw / s.view.z;
      const x0 = s.view.x - pw / cell / 2, y0 = s.view.y - ph / cell / 2;
      panel(ctx, px, py, pw, ph, '#12152a');
      ctx.save(); ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 8); ctx.clip();
      const ground = ['#1b3a6b', '#8f8058', '#3f6b36', '#2f562b', '#5d5d55'];
      const on = [null, '#163c1b', '#c3c7d2', '#e8a33d', '#a78bff', '#8a5a30', '#b9bdca', '#e0a458', '#e04858', '#ff9f1c', null, '#a07a4a', '#9aa0b0', '#b07d48', '#4cc9f0', '#c29354', '#8f4738', '#b07d48', '#c9a25f', '#d27a52', '#6b4a2b'];
      const planned = new Set(v.house.map((b) => b.i));
      if (cell < 4) { // zoomed far out: paint the whole picture of the world at once, then mark the buildings
        ensureMapPic(v);
        ctx.fillStyle = ground[0]; ctx.fillRect(px, py, pw, ph);
        ctx.imageSmoothingEnabled = false; ctx.drawImage(mapPic, px + (0 - x0) * cell, py + (0 - y0) * cell, v.W * cell, v.H * cell); ctx.imageSmoothingEnabled = true;
        ctx.fillStyle = '#e8a33d';
        for (const [i] of v.builds) ctx.fillRect(px + ((i % v.W) - x0) * cell - 1, py + (Math.floor(i / v.W) - y0) * cell - 1, Math.max(3, cell), Math.max(3, cell));
      }
      else for (let y = Math.max(0, Math.floor(y0)); y < Math.min(v.H, y0 + ph / cell); y++)
        for (let x = Math.max(0, Math.floor(x0)); x < Math.min(v.W, x0 + pw / cell); x++) {
          const i = y * v.W + x, b = v.builds.get(i), X = px + (x - x0) * cell, Y = py + (y - y0) * cell;
          ctx.fillStyle = ground[v.terrain[i]]; ctx.fillRect(X, Y, cell + 0.5, cell + 0.5);
          if (b) { ctx.fillStyle = on[MADE[b.top?.k || b.k] || 5]; ctx.fillRect(X + 1, Y + 1, cell - 2, cell - 2); }
          else if (v.nodeT[i]) { ctx.fillStyle = v.nodeT[i] === BOULDER ? '#c9ccd8' : on[v.nodeT[i]]; ctx.fillRect(X + cell * 0.22, Y + cell * 0.22, cell * 0.56, cell * 0.56); }
          if (!b && planned.has(i)) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(X + 1.5, Y + 1.5, cell - 3, cell - 3); }
        }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 14px system-ui'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,12,24,.85)'; ctx.fillStyle = '#eef0ff';
      for (const isle of v.islands || []) { const lx = px + (isle.cx - x0) * cell, ly = py + (isle.cy - y0) * cell; if (lx > px && lx < px + pw && ly > py && ly < py + ph) { ctx.strokeText(isle.name, lx, ly); ctx.fillText(isle.name, lx, ly); } }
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
      const cell = q.w < 700 || q.h < 500 ? 18 : 22;
      const cols = 9, rows = 7, wide = cell * cols, tall = cell * rows;
      const pw = wide + 16, ph = tall + 38, px = q.x + q.w - pw - 12, py = q.y + 12, gx = px + 8;
      panel(ctx, px, py, pw, ph, 'rgba(18,21,40,.88)');
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const ground = ['#1b3a6b', '#8f8058', '#3f6b36', '#2f562b', '#5d5d55'], dots = [null, '#163c1b', '#c3c7d2', '#e8a33d', '#a78bff'];
      const brList = brushesOf(v), kindOf = (k) => brList.find((b) => b[0] === k) || brList[0];
      const planAt = new Map();
      for (const b of v.house) { if ((b.lv || 0) !== (s.lv || 0)) continue; if (!planAt.has(b.i)) planAt.set(b.i, []); planAt.get(b.i).push(b); }
      const [fx, fy] = AHEAD[s.k || 0], rx = -fy, ry = fx;
      const ou = (rx < 0 ? v.W - 1 : 0) + (ry < 0 ? v.H - 1 : 0), od = (fx > 0 ? v.W - 1 : 0) + (fy > 0 ? v.H - 1 : 0);
      const across = (x, y) => rx * x + ry * y + ou, down = (x, y) => od - fx * x - fy * y;
      const VW = rx ? v.W : v.H, VH = rx ? v.H : v.W, cu = across(s.gx, s.gy), cd = down(s.gx, s.gy);
      s.vx = Kit.clamp(cu - (cols >> 1), 0, VW - cols);
      s.vy = Kit.clamp(cd - (rows >> 1), 0, VH - rows);
      const left = s.vx, top = s.vy;
      const bar = (cx, cy, vs, col, w, dash, num) => {
        ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash ? [3, 2] : []); ctx.beginPath();
        let mx = cx + cell / 2, my = cy + cell / 2;
        if (vs === 0) { ctx.moveTo(cx, cy); ctx.lineTo(cx + cell, cy); my = cy; }
        else if (vs === 2) { ctx.moveTo(cx, cy + cell); ctx.lineTo(cx + cell, cy + cell); my = cy + cell; }
        else if (vs === 3) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + cell); mx = cx; }
        else { ctx.moveTo(cx + cell, cy); ctx.lineTo(cx + cell, cy + cell); mx = cx + cell; }
        ctx.stroke(); ctx.setLineDash([]);
        if (num) { ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(9, cell * 0.42)}px system-ui`; ctx.fillText(String(num), mx, my); }
      };
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const u = left + i - ou, d = top + j - od, x = rx * u - fx * d, y = ry * u - fy * d, t = y * v.W + x, cx = gx + i * cell, cy = py + 8 + j * cell, mid = [cx + cell / 2, cy + cell / 2];
        ctx.fillStyle = ground[v.terrain[t]]; ctx.fillRect(cx + 0.5, cy + 0.5, cell - 1, cell - 1);
        const built = v.builds.get(t), plans = planAt.get(t) || [], isBase = built && v.BUILD[built.k].slot === 'base';
        const lvData = (s.lv || 0) > 0 ? built?.levels?.[s.lv] : built;
        if (v.nodeT[t] && !(s.lv > 0)) { ctx.fillStyle = dots[v.nodeT[t]] || '#c9ccd8'; ctx.beginPath(); ctx.arc(...mid, cell * 0.25, 0, Kit.TAU); ctx.fill(); }
        const label = (k, n) => { ctx.fillStyle = '#fff'; ctx.font = `bold ${cell * 0.5}px system-ui`; ctx.fillText(/wall/.test(k) ? n : kindOf(k)[1], ...mid); };
        if (lvData) {
          ctx.fillStyle = kindOf(lvData.k)[2]; ctx.fillRect(cx + 1, cy + 1, cell - 2, cell - 2);
          if (s.lv === 0 && !isBase) label(lvData.k, lvData.n || 1);
          else if (lvData.top) label(lvData.top.k, 1);
        }
        for (const pl of plans) {
          if (pl.slot === 'edge') { if (!lvData?.edges?.[pl.side]) bar(cx, cy, viewSide(s, pl.side), '#fff', 2.5, true, pl.n); }
          else if (pl.slot === 'top') { if (!lvData?.top) { ctx.globalAlpha = 0.65; label(pl.k, 1); ctx.globalAlpha = 1; } }
          else if (!lvData) { ctx.setLineDash([3, 2]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(cx + 2, cy + 2, cell - 4, cell - 4); ctx.setLineDash([]); ctx.globalAlpha = 0.65; label(pl.k, pl.n); ctx.globalAlpha = 1; }
        }
        if (lvData?.edges) for (const [sd, c] of Object.entries(lvData.edges)) bar(cx, cy, viewSide(s, +sd), kindOf(c.k)[2], 3 + (c.n || 1), false, c.n || 1);
      }
      const kx = gx + (cu - left) * cell, ky = py + 8 + (cd - top) * cell, ws = worldSide(s);
      if (ws < 4) { ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1; ctx.strokeRect(kx, ky, cell, cell); bar(kx, ky, viewSide(s, ws), '#fff', 4, false); }
      else { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.strokeRect(kx, ky, cell, cell); }
      const at = s.gy * v.W + s.gx, here = v.builds.get(at), hereLv = (s.lv || 0) > 0 ? here?.levels?.[s.lv] : here, brush = brList[s.brush] || brList[0], mine = planAt.get(at) || [];
      const piece = ws < 4 ? hereLv?.edges?.[ws] : hereLv?.top || hereLv;
      const out = mine.find((b) => (ws < 4 ? b.slot === 'edge' && b.side === ws : true));
      const what = piece ? `${v.ITEMS[piece.k].name}${piece.n > 1 ? ' ×' + piece.n : ''}` : out ? `Plan${out.n > 1 ? ' ×' + out.n : ''}` : 'Empty';
      const dirLbl = isDir(v, s) ? ` · ${['N', 'E', 'S', 'W'][s.dir || 0]}` : '';
      ctx.fillStyle = '#eef0ff'; ctx.font = 'bold 12px system-ui';
      ctx.fillText(`L${(s.lv || 0) + 1} · ${brush[1]} ${v.ITEMS[brush[0]].name}${dirLbl} · ${what}`, px + pw / 2, py + tall + 22, pw - 12);
    }
    // Four choices round the left circle's four points: up, right, down, left.
    function wheelPanel(ctx, v, q, s) {
      const R = Math.min(q.w, q.h) * 0.22, cx = q.x + q.w / 2, cy = q.y + q.h / 2, r = R * 0.5;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ['🎒', '📐', '🗺️', '🕊️'].forEach((ic, i) => {
        const a = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][i], x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R, on = (s.wsel || 0) === i;
        ctx.fillStyle = on ? '#34406e' : 'rgba(18,21,40,.92)'; ctx.beginPath(); ctx.arc(x, y, r, 0, Kit.TAU); ctx.fill();
        ctx.strokeStyle = on ? '#fff' : '#3a4270'; ctx.lineWidth = on ? 4 : 2; ctx.stroke();
        ctx.font = (r * 1.0) + 'px system-ui'; ctx.fillStyle = '#fff'; ctx.fillText(ic, x, y + 2);
      });
    }
    // The pieces you can build, in one row along the bottom; the pill on the phone moves you onto it.
    // The shared bar, drawn on the laptop: the types along the bottom, and a bar above for each type that is open.
    function drawMenuBar(ctx, q, u, m, color) {
      const gap = 6 * u, size = Math.min(46 * u, (q.w - 20) / m.tree.length - gap), rows = [m.tree];
      for (const id of m.open || []) { const t = nodeOf(m.tree, id); if (t?.kids) rows.push(t.kids); }
      const holds = (t) => t.kids && t.kids.some((k) => k.id === m.cur);
      rows.forEach((list, depth) => {
        const bw = list.length * (size + gap) - gap, bx = q.x + (q.w - bw) / 2, by = q.y + q.h - size - 10 - depth * (size + gap);
        list.forEach((it, i) => {
          const x = bx + i * (size + gap), open = (m.open || [])[depth] === it.id, sel = it.id === m.cur;
          panel(ctx, x, by, size, size, open ? 'rgba(58,51,32,.95)' : sel ? 'rgba(35,48,90,.95)' : 'rgba(13,15,28,.8)');
          if (sel || open || holds(it)) { ctx.strokeStyle = open ? '#ffd166' : sel ? color : '#5d6aa8'; ctx.lineWidth = sel || open ? 3 : 2; ctx.strokeRect(x, by, size, size); }
          const pic = art(it.id);
          if (pic) { ctx.imageSmoothingEnabled = true; ctx.drawImage(pic, x + size * 0.08, by + size * 0.08, size * 0.84, size * 0.84); }
          else if (it.e) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${size * 0.55}px system-ui`; ctx.fillStyle = '#fff'; ctx.fillText(it.e, x + size / 2, by + size / 2 + 1); }
          else if (globalThis.Icons) { ctx.imageSmoothingEnabled = false; ctx.drawImage(globalThis.Icons.canvas(it.icon || it.id), x + size * 0.1, by + size * 0.1, size * 0.8, size * 0.8); }
          if (it.kids) { ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.moveTo(x + size - 5, by + 3); ctx.lineTo(x + size - 11, by + 11); ctx.lineTo(x + size - 3, by + 11); ctx.fill(); }
          if (it.n) { ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.font = `bold ${11 * u}px system-ui`; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeText(it.n, x + size - 3, by + size - 3); ctx.fillText(it.n, x + size - 3, by + size - 3); }
        });
      });
      ctx.textBaseline = 'middle';
    }
    function itemPanel(ctx, v, q, s) {
      const card = base.itemCard(s.item, q.e.p); if (!card) return;
      const rows = card.rows, pw = Math.min(380, q.w - 20), ph = 96 + rows.length * 38 + 40, px = q.x + (q.w - pw) / 2, py = q.y + Math.max(8, (q.h - ph) / 2);
      panel(ctx, px, py, pw, ph, 'rgba(18,21,40,.95)');
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff'; ctx.font = 'bold 18px system-ui'; ctx.fillText(card.icon + ' ' + card.title, px + 14, py + 22, pw - 28);
      ctx.fillStyle = '#9aa0c3'; ctx.font = '12px system-ui'; ctx.fillText(card.type + ' · ' + card.hp + ' hp', px + 14, py + 44, pw - 28);
      ctx.fillStyle = '#7cf0c5'; ctx.fillText(card.note, px + 14, py + 64, pw - 28);
      s.cur = Kit.clamp(s.cur, 0, rows.length - 1);
      rows.forEach((r, i) => {
        const y = py + 80 + i * 38;
        panel(ctx, px + 8, y, pw - 16, 34, i === s.cur ? '#34406e' : '#161a2e');
        if (i === s.cur) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(px + 8, y, pw - 16, 34); }
        ctx.fillStyle = '#9aa0c3'; ctx.font = '13px system-ui'; ctx.textAlign = 'left'; ctx.fillText(r.label, px + 18, y + 17, 120);
        ctx.fillStyle = '#eef0ff'; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'right'; ctx.fillText('◀  ' + r.val + '  ▶', px + pw - 18, y + 17, pw - 160);
        if (s.pend && s.pend.row === r.k) { ctx.fillStyle = '#ffb347'; ctx.font = '11px system-ui'; ctx.textAlign = 'right'; ctx.fillText(s.pend.label + ' is on ' + s.pend.at + ' · ' + s.pend.when + ' — press TRANSFER', px + pw - 18, y + 31, pw - 30); }
      });
      ctx.textAlign = 'left'; ctx.fillStyle = '#9aa0c3'; ctx.font = '11px system-ui';
      ctx.fillText('Changes save when you close. A busy worker only moves if you press TRANSFER.', px + 14, py + ph - 14, pw - 28);
    }
    function clanPanel(ctx, v, q, s) {
      const list = base.clanList(q.e.p), pw = Math.min(420, q.w - 20), rowH = 34, fit = Math.max(1, Math.floor((q.h - 90) / rowH)), ph = 78 + Math.min(list.length, fit) * rowH + 14, px = q.x + (q.w - pw) / 2, py = q.y + Math.max(8, (q.h - ph) / 2);
      panel(ctx, px, py, pw, ph, 'rgba(18,21,40,.95)');
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui'; ctx.fillText('👥 Clan', px + 14, py + 22);
      ctx.fillStyle = '#9aa0c3'; ctx.font = '11px system-ui'; ctx.fillText('A opens a card · ◀ ▶ on the card switch between bots', px + 80, py + 24, pw - 90);
      const si = base.stockInfo(), fmt = (o) => Object.entries(o).filter(([k, n]) => n > 0 && v.ITEMS[k]).map(([k, n]) => n + v.ITEMS[k].icon).join(' ') || 'nothing';
      ctx.fillStyle = '#7cf0c5'; ctx.font = '12px system-ui'; ctx.fillText('Stock ' + fmt(si.stock) + '   ·   chests ' + fmt(si.chests), px + 14, py + 44, pw - 28);
      s.cur = Kit.clamp(s.cur, 0, Math.max(0, list.length - 1));
      const first = Math.max(0, s.cur - fit + 1);
      list.slice(first, first + fit).forEach((it, k) => {
        const i = first + k, y = py + 68 + k * rowH;
        panel(ctx, px + 8, y, pw - 16, rowH - 4, i === s.cur ? '#34406e' : '#161a2e');
        if (i === s.cur) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(px + 8, y, pw - 16, rowH - 4); }
        ctx.fillStyle = '#eef0ff'; ctx.font = 'bold 13px system-ui'; ctx.fillText(it.icon + ' ' + it.name, px + 16, y + 15, pw * 0.55);
        ctx.fillStyle = '#9aa0c3'; ctx.font = '11px system-ui'; ctx.textAlign = 'right'; ctx.fillText(it.detail || '', px + pw - 16, y + 15, pw * 0.4); ctx.textAlign = 'left';
      });
    }
    function botPanel(ctx, v, q, s, card) {
      const rows = botRows(q.e), pw = Math.min(700, q.w - 16), ph = Math.min(q.h - 16, 380), px = q.x + (q.w - pw) / 2, py = q.y + (q.h - ph) / 2, rh = Math.min(32, (ph - 60) / (rows.length + 1.4));
      panel(ctx, px, py, pw, ph, 'rgba(18,21,40,.95)');
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      // who
      const col1 = 150;
      ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui'; ctx.fillText(card.name + ' ' + (ROLE_ICON[card.role] || ''), px + 14, py + 26, col1);
      ctx.fillStyle = '#9aa0c3'; ctx.font = '11px system-ui'; ctx.fillText('level ' + card.lv + (card.parents.length ? ' · born of ' + card.parents.join(' + ') : ''), px + 14, py + 46, col1);
      ctx.fillText(card.state, px + 14, py + 62, col1);
      [[card.hp, '#ff5d73'], [card.food, '#ffd166'], [card.thirst, '#4cc9f0']].forEach(([f, c], i) => { panel(ctx, px + 14, py + 76 + i * 14, col1 - 20, 8, '#0d0f1c'); ctx.fillStyle = c; ctx.fillRect(px + 14, py + 76 + i * 14, Math.max(0, (col1 - 20) * Kit.clamp(f, 0, 1)), 8); });
      ctx.fillStyle = '#9aa0c3'; ctx.fillText('tends toward ' + (ROLE_ICON[card.tends] || ''), px + 14, py + 128, col1);
      // rows
      const rx = px + col1 + 20, rw = pw - col1 - 20 - 190, label = (r) => ({ role: 'Role', post: 'Guard post', follow: 'Free time', banish: 'Banish to its own camp' }[r]);
      rows.forEach((r, i) => {
        const y = py + 12 + i * (rh + 2), sel = i === s.cur;
        panel(ctx, rx, y, rw, rh, sel ? '#34406e' : '#161a2e'); if (sel) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(rx, y, rw, rh); }
        ctx.fillStyle = '#eef0ff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'left';
        const at = BOT_ATTR.find((a) => a[0] === r);
        if (at) {
          ctx.fillText(at[1] + ' ' + at[2], rx + 8, y + rh / 2, 60);
          for (let k = 0; k < 10; k++) { ctx.fillStyle = k < card.saved[r] ? '#7cf0c5' : k < card.attr[r] ? '#ffd166' : '#2a3050'; ctx.fillRect(rx + 70 + k * 15, y + rh / 2 - 5, 11, 10); }
          ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.fillText(card.attr[r], rx + rw - 8, y + rh / 2);
        } else {
          ctx.fillText((r === 'role' ? (ROLE_ICON[card.role] || '') : r === 'post' ? '🗼' : r === 'follow' ? '🧭' : '⛺') + ' ' + label(r), rx + 8, y + rh / 2, 120);
          const val = r === 'role' ? card.role + '  (fit ' + card.rank + '/7)' : r === 'post' ? card.post : r === 'follow' ? FOLLOW_TXT[card.follow] : '';
          if (val) { ctx.textAlign = 'right'; ctx.fillText('◀ ' + val + ' ▶', rx + rw - 8, y + rh / 2, rw - 130); }
        }
      });
      const yb = py + 12 + rows.length * (rh + 2) + 6;
      ctx.textAlign = 'left'; ctx.fillStyle = card.pts ? '#ffd166' : '#9aa0c3'; ctx.font = '12px system-ui';
      ctx.fillText(card.pts ? 'points to give: ' + card.pts + ' (▶ spends, ◀ takes back until you close; unspent ones are used by the bot after 10 days)' : 'no points to give', rx, yb, rw + 180);
      if (s.pend) { ctx.fillStyle = '#ffb347'; ctx.fillText(s.pend.label + ' ' + s.pend.when + ' at ' + s.pend.at + ' — press TRANSFER', rx, yb + 16, rw + 180); }
      // perks
      const ex = px + pw - 180;
      ctx.fillStyle = '#7cf0c5'; ctx.font = 'bold 11px system-ui'; ctx.fillText('PERKS', ex, py + 18);
      ctx.fillStyle = '#eef0ff'; ctx.font = '11px system-ui';
      let yy = py + 36; for (const t of ROLE_PERKS[card.role] || []) { ctx.fillText('• ' + t, ex, yy, 170); yy += 16; }
      yy += 8; ctx.fillStyle = '#7cf0c5'; ctx.font = 'bold 11px system-ui'; ctx.fillText('ATTRIBUTES', ex, yy); yy += 18; ctx.fillStyle = '#9aa0c3'; ctx.font = '11px system-ui';
      for (const a of BOT_ATTR) { ctx.fillText(a[1] + ' ' + a[2] + ' ' + a[3], ex, yy, 170); yy += 16; }
    }
    function ordersPanel(ctx, v, q, s) {
      if (s.item) return itemPanel(ctx, v, q, s);
      { const t0 = heroOf2(v, s.target); if (t0?.p.bot) { const card = base.botCard(q.e.p, t0.key); if (card) return botPanel(ctx, v, q, s, card); } }
      const e = q.e, t = heroOf2(v, s.target), list = ordersList(v, e, t);
      if (!t) return;
      const pw = Math.min(300, q.w - 20), ph = 70 + list.length * 34 + 14, px = q.x + 16, py = q.y + (q.h - ph) / 2;
      panel(ctx, px, py, pw, ph, 'rgba(18,21,40,.95)');
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = t.p.color || '#fff'; ctx.font = 'bold 16px system-ui';
      ctx.fillText((t.p.bot ? '🤖 ' : '🧑 ') + t.p.label, px + 14, py + 20, pw - 28);
      ctx.fillStyle = '#9aa0c3'; ctx.font = '12px system-ui';
      const state = t.dead > 0 ? 'down' : t.sleeping ? 'asleep' : t.resting ? 'resting' : t.stay ? 'waiting' : t.follow === e.key ? 'with you' : t.p.bot ? (t.role === 'guard' ? 'on guard' : 'working') : 'online';
      const at = t.p.bot && base.attrOf ? base.attrOf(t.key) : null;
      ctx.fillText(`${Math.ceil(t.hp)} hp · food ${Math.round(t.food ?? 0)} · ${t.role || 'player'} · ${state}` + (at ? ` · 💪${at.str} 🧱${at.grit} 🧠${at.wit}${at.pts ? ' · ' + at.pts + ' pts' : ''}` : ''), px + 14, py + 42, pw - 28);
      list.forEach((it, i) => {
        const y = py + 62 + i * 34;
        panel(ctx, px + 8, y, pw - 16, 30, i === s.cur ? '#34406e' : '#161a2e');
        if (i === s.cur) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(px + 8, y, pw - 16, 30); }
        ctx.fillStyle = '#eef0ff'; ctx.font = 'bold 13px system-ui';
        ctx.fillText(`${it.icon} ${it.name}${it.on ? '  ✓' : ''}`, px + 18, y + 15, pw - 36);
      });
    }
    function bagPanel(ctx, v, q, s) {
      const pw = Math.min(560, q.w - 20), ph = Math.min(400, q.h - 20), px = q.x + (q.w - pw) / 2, py = q.y + (q.h - ph) / 2;
      panel(ctx, px, py, pw, ph, 'rgba(18,21,40,.95)');
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = (pw - 20) / TABS.length;
      if (s.chestMode) { ctx.fillStyle = '#7cf0c5'; ctx.font = 'bold 15px system-ui'; ctx.fillText(s.chestMode === 'craft' ? '🛠️ Workbench' : base.chestFor(q.e.p)?.virtual ? '🏛️ Storehouse: all clan chests' : '📦 Chest', px + pw / 2, py + 19); }
      else TABS.forEach((t, i) => {
        if (s.tab === i) panel(ctx, px + 10 + i * tw + 2, py + 6, tw - 4, 26, '#34406e');
        if (s.tab === i && s.tabRow) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(px + 10 + i * tw + 2, py + 6, tw - 4, 26); }
        ctx.fillStyle = s.tab === i ? '#7cf0c5' : '#9aa0c3'; ctx.font = 'bold 14px system-ui';
        ctx.fillText(t, px + 10 + (i + 0.5) * tw, py + 19, tw - 8);
      });
      const e = q.e, list = curList(v, e, s);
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
      ctx.textAlign = 'center'; ctx.fillStyle = '#7cf0c5'; ctx.font = 'bold 13px system-ui';
      const kit = v.kitFor(e);
      ctx.textAlign = 'center'; ctx.fillStyle = '#eef0ff'; ctx.font = '12px system-ui';
      ctx.fillText(kit.inv.map((x) => `${x.icon}${x.n}`).join('  ') || 'Carrying nothing yet', px + pw / 2, py + ph - 38, pw - 20);
      ctx.fillStyle = '#9aa0c3';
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
