// Drawn icons in the game's blocky look. Icons.get('axe') returns an image URL. Add a new icon = add one line to DRAW.
(function () {
  const P = (x, y, z) => [24 + (x - y) * 17, 31 + (x + y) * 8.5 - z * 20]; // a unit cube seen from the front-left
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, v * f | 0))); return `rgb(${c})`; };
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  function poly(c, pts, col, line = 'rgba(0,0,0,.4)') { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = col; c.fill(); if (line) { c.strokeStyle = line; c.lineWidth = 1; c.stroke(); } }
  function tex(c, q, kind) { // q = 4 corners: q0->q1 across, q0->q3 down
    const at = (u, v) => [0, 1].map((k) => q[0][k] + (q[1][k] - q[0][k]) * u + (q[3][k] - q[0][k]) * v);
    const ln = (a, b, col) => { c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = col; c.lineWidth = 1; c.stroke(); };
    if (kind === 'planks') for (let i = 1; i < 4; i++) ln(at(0, i / 4), at(1, i / 4), 'rgba(0,0,0,.28)');
    if (kind === 'brick') for (let r = 0; r < 4; r++) { if (r) ln(at(0, r / 4), at(1, r / 4), 'rgba(0,0,0,.32)'); for (let k = 0; k < 2; k++) { const u = (k + (r % 2 ? .75 : .25)) / 2; ln(at(u, r / 4), at(u, (r + 1) / 4), 'rgba(0,0,0,.32)'); } }
    if (kind === 'stone' || kind === 'dirt') for (let i = 0; i < 14; i++) { const p = at(rnd(), rnd()); c.fillStyle = rnd() > .5 ? 'rgba(255,255,255,.2)' : 'rgba(0,0,0,.22)'; c.fillRect(p[0], p[1], 2, 2); }
  }
  function box(c, x, y, z, dx, dy, dz, base, t) {
    const L = [P(x, y + dy, z + dz), P(x + dx, y + dy, z + dz), P(x + dx, y + dy, z), P(x, y + dy, z)];
    const R = [P(x + dx, y + dy, z + dz), P(x + dx, y, z + dz), P(x + dx, y, z), P(x + dx, y + dy, z)];
    const T = [P(x, y, z + dz), P(x + dx, y, z + dz), P(x + dx, y + dy, z + dz), P(x, y + dy, z + dz)];
    poly(c, L, shade(base, .86)); tex(c, L, t); poly(c, R, shade(base, .66)); tex(c, R, t); poly(c, T, shade(base, 1.18)); tex(c, T, t);
  }
  const line = (c, a, b, col, w) => { c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.stroke(); };
  const disc = (c, x, y, r, col) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = col; c.fill(); c.strokeStyle = 'rgba(0,0,0,.35)'; c.stroke(); };
  const WOOD = '#a9794a', STONE = '#8d9096', DARK = '#6b4a2b';
  const DRAW = {
    // build pieces
    floor_wood: (c) => box(c, 0, 0, 0, 1, 1, .18, WOOD, 'planks'),
    floor_stone: (c) => box(c, 0, 0, 0, 1, 1, .18, STONE, 'stone'),
    foundation: (c) => box(c, 0, 0, 0, 1, 1, .35, '#7a5a36', 'dirt'),
    wall_wood: (c) => { box(c, 0, 0, 0, 1, 1, .08, '#6b5a40'); box(c, 0, .76, .08, 1, .24, .92, WOOD, 'planks'); },
    wall_stone: (c) => { box(c, 0, 0, 0, 1, 1, .08, '#6b6b6b'); box(c, 0, .76, .08, 1, .24, .92, STONE, 'brick'); },
    fence: (c) => { for (const x of [0, .46, .92]) box(c, x, .8, 0, .08, .08, .65, WOOD, 'planks'); box(c, 0, .84, .45, 1, .05, .08, '#8a5f36'); box(c, 0, .84, .2, 1, .05, .08, '#8a5f36'); },
    door: (c) => { box(c, 0, .76, 0, 1, .24, 1, WOOD, 'planks'); box(c, .3, .72, 0, .4, .06, .78, '#5a3a1e', 'planks'); disc(c, ...P(.62, .72, .4), 1.6, '#e6c15a'); },
    roof: (c) => { poly(c, [P(0, 1, .35), P(1, 1, .35), P(1, .5, 1), P(0, .5, 1)], '#b5503c'); poly(c, [P(1, 0, .35), P(1, 1, .35), P(1, .5, 1)], shade('#b5503c', .66)); for (let i = 1; i < 4; i++) line(c, P(0, 1 - i * .125, .35 + i * .1625), P(1, 1 - i * .125, .35 + i * .1625), 'rgba(0,0,0,.3)', 1); },
    roof_flat: (c) => box(c, 0, 0, .6, 1, 1, .16, DARK, 'planks'),
    bed: (c) => { box(c, 0, 0, 0, 1, 1, .25, '#7a5230', 'planks'); box(c, .05, .05, .25, .9, .9, .12, '#c9d4e8'); box(c, .05, .4, .25, .9, .55, .15, '#c0392b'); box(c, .1, .08, .37, .3, .3, .06, '#fff'); },
    chest: (c) => { box(c, .08, .12, 0, .84, .76, .45, '#8a5a2b', 'planks'); box(c, .08, .12, .3, .84, .76, .15, '#a56d34'); box(c, .42, .88, .24, .16, .04, .14, '#e6c15a'); },
    bench: (c) => { box(c, 0, .2, .32, 1, .6, .12, WOOD, 'planks'); box(c, .06, .26, 0, .1, .1, .32, DARK); box(c, .84, .26, 0, .1, .1, .32, DARK); box(c, .06, .64, 0, .1, .1, .32, DARK); box(c, .84, .64, 0, .1, .1, .32, DARK); },
    well: (c) => { box(c, .1, .1, 0, .8, .8, .5, STONE, 'brick'); box(c, .25, .25, .5, .5, .5, .02, '#3b7fd1'); box(c, .1, .1, .5, .08, .08, .5, DARK); box(c, .82, .1, .5, .08, .08, .5, DARK); box(c, .1, .1, .96, .8, .08, .06, DARK); },
    cook: (c) => { box(c, .05, .05, 0, .9, .9, .5, STONE, 'brick'); poly(c, [P(.35, .5, .5), P(.5, .35, .5), P(.5, .5, 1), P(.65, .5, .5), P(.5, .65, .5)], '#ff9f1c', 'rgba(120,40,0,.6)'); poly(c, [P(.45, .5, .5), P(.5, .5, .85), P(.56, .5, .5)], '#ffe066', null); },
    bench_work: (c) => { box(c, 0, .1, .4, 1, .8, .14, WOOD, 'planks'); for (const [x, y] of [[.05, .15], [.85, .15], [.05, .75], [.85, .75]]) box(c, x, y, 0, .1, .1, .4, DARK); box(c, .2, .35, .54, .3, .12, .06, '#bbb'); },
    storehouse: (c) => { box(c, .02, .1, 0, .96, .8, .5, '#8a5a2b', 'planks'); box(c, 0, .08, .5, 1, .84, .18, '#a56d34'); box(c, .2, .1, 0, .08, .8, .68, DARK); box(c, .72, .1, 0, .08, .8, .68, DARK); box(c, .44, .9, .3, .12, .04, .18, '#e6c15a'); },
    hut: (c) => { box(c, .08, .08, 0, .84, .84, .5, '#a57b45', 'planks'); box(c, .02, .02, .5, .96, .96, .1, '#7a3b24'); box(c, .12, .12, .6, .76, .76, .1, '#8f4738'); box(c, .26, .26, .7, .48, .48, .1, '#a84f3e'); box(c, .4, .06, 0, .2, .04, .32, '#e0a458'); },
    farmlounge: (c) => { box(c, .08, .08, 0, .84, .84, .4, '#b08c55', 'planks'); box(c, .02, .02, .4, .96, .96, .1, '#6f8f3c'); box(c, .14, .14, .5, .72, .72, .1, '#86ad48'); for (const x of [.22, .5, .72]) box(c, x, .02, .1, .08, .05, .26, '#3a9a2a'); box(c, .4, .06, 0, .2, .04, .3, '#e0a458'); },
    minelounge: (c) => { box(c, .08, .08, 0, .84, .84, .4, '#6b6f78', 'brick'); box(c, .02, .02, .4, .96, .96, .1, '#4c4f58'); box(c, .14, .14, .5, .72, .72, .1, '#5e626c'); box(c, .3, .3, .6, .08, .4, .22, '#c9a25f'); box(c, .3, .3, .78, .4, .08, .06, '#9aa0b0'); box(c, .4, .06, 0, .2, .04, .3, '#e0a458'); },
    post: (c) => { box(c, .4, .4, 0, .2, .2, 1, WOOD, 'planks'); box(c, .6, .45, .55, .38, .05, .3, '#c0392b'); },
    plot: (c) => { box(c, .02, .02, 0, .96, .96, .16, '#5a3a22', 'dirt'); for (const [x, y, g] of [[.2, .2, 0], [.65, .2, 0], [.2, .65, 0], [.65, .65, 1]]) { box(c, x + .06, y + .06, .16, .08, .08, .28, g ? '#e08a1e' : '#3a9a2a'); box(c, x, y, .44, .2, .2, .08, g ? '#f0c040' : '#2f8a2a'); } },
    // tools and things held (flat)
    hand: (c) => { c.fillStyle = '#e8b48a'; c.strokeStyle = 'rgba(0,0,0,.4)'; for (let i = 0; i < 4; i++) { c.fillRect(14 + i * 5, 8 + (i === 1 || i === 2 ? -2 : 1), 4, 17); c.strokeRect(14 + i * 5, 8 + (i === 1 || i === 2 ? -2 : 1), 4, 17); } c.fillRect(12, 24, 24, 16); c.strokeRect(12, 24, 24, 16); c.save(); c.translate(11, 30); c.rotate(-.7); c.fillRect(-2, -3, 5, 15); c.strokeRect(-2, -3, 5, 15); c.restore(); },
    axe: (c, hc = '#b9bec6') => { line(c, [12, 41], [31, 12], '#7a4f27', 4); poly(c, [[27, 7], [41, 13], [37, 26], [27, 20]], hc); poly(c, [[28, 9], [38, 13], [36, 17], [28, 14]], '#e5e9ee', null); },
    ironaxe: (c) => DRAW.axe(c, '#5f7fa8'),
    pick: (c, hc = '#b9bec6') => { line(c, [12, 41], [28, 14], '#7a4f27', 4); c.beginPath(); c.moveTo(8, 18); c.quadraticCurveTo(26, 0, 44, 18); c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 8; c.stroke(); c.strokeStyle = hc; c.lineWidth = 5; c.stroke(); },
    ironpick: (c) => DRAW.pick(c, '#5f7fa8'),
    rod: (c) => { line(c, [9, 41], [34, 8], '#7a4f27', 3); line(c, [34, 8], [40, 28], '#ddd', 1); disc(c, 40, 31, 3, '#e03b3b'); },
    armor: (c) => { poly(c, [[10, 12], [18, 8], [24, 12], [30, 8], [38, 12], [36, 24], [32, 40], [16, 40], [12, 24]], '#7a8da3'); poly(c, [[20, 14], [28, 14], [28, 38], [20, 38]], '#9fb2c8', null); },
    sword: (c) => { line(c, [10, 40], [36, 8], '#cfd6de', 5); line(c, [13, 28], [24, 36], '#7a4f27', 4); },
    // food
    berries: (c) => { for (const [x, y] of [[17, 28], [29, 28], [23, 18], [14, 38], [32, 38]]) disc(c, x, y, 6, '#6b3fb5'); poly(c, [[22, 8], [30, 12], [24, 14]], '#3a9a2a'); },
    meat: (c) => { c.save(); c.translate(24, 26); c.rotate(-.5); c.beginPath(); c.ellipse(0, 0, 14, 10, 0, 0, 7); c.fillStyle = '#b5493a'; c.fill(); c.strokeStyle = 'rgba(0,0,0,.4)'; c.stroke(); c.beginPath(); c.ellipse(-3, -3, 6, 3, 0, 0, 7); c.fillStyle = '#d9776a'; c.fill(); c.fillStyle = '#f4efe2'; c.fillRect(11, -3, 10, 6); disc(c, 22, -3, 3, '#f4efe2'); disc(c, 22, 3, 3, '#f4efe2'); c.restore(); },
    stew: (c) => { c.beginPath(); c.ellipse(24, 26, 16, 6, 0, 0, 7); c.fillStyle = '#d9822b'; c.fill(); poly(c, [[8, 26], [40, 26], [34, 40], [14, 40]], '#6b4a2b'); c.beginPath(); c.ellipse(24, 26, 16, 6, 0, 0, 7); c.fillStyle = '#d9822b'; c.fill(); c.stroke(); line(c, [18, 20], [20, 10], 'rgba(255,255,255,.5)', 2); line(c, [28, 20], [30, 8], 'rgba(255,255,255,.5)', 2); },
    veg: (c) => { poly(c, [[16, 16], [34, 16], [26, 42]], '#e07a1e'); line(c, [22, 15], [18, 6], '#3a9a2a', 3); line(c, [26, 15], [28, 5], '#3a9a2a', 3); line(c, [30, 15], [36, 8], '#3a9a2a', 3); },
    // materials
    wood: (c) => { c.fillStyle = '#7a4f27'; c.fillRect(6, 16, 30, 18); c.strokeStyle = 'rgba(0,0,0,.4)'; c.strokeRect(6, 16, 30, 18); line(c, [10, 22], [32, 22], 'rgba(0,0,0,.25)', 1); line(c, [10, 28], [32, 28], 'rgba(0,0,0,.25)', 1); c.beginPath(); c.ellipse(36, 25, 6, 9, 0, 0, 7); c.fillStyle = '#d2a56a'; c.fill(); c.stroke(); c.beginPath(); c.ellipse(36, 25, 3, 5, 0, 0, 7); c.strokeStyle = '#8a5f36'; c.stroke(); },
    stone: (c) => { poly(c, [[8, 36], [12, 20], [24, 12], [38, 18], [42, 34], [30, 40]], '#8d9096'); poly(c, [[12, 20], [24, 12], [28, 24], [14, 28]], '#aab0b8', null); },
    fibre: (c) => { for (let i = 0; i < 7; i++) line(c, [14 + i * 3, 42], [10 + i * 4.5, 10 + (i % 3) * 3], i % 2 ? '#7ab83a' : '#5a9a2a', 2.5); line(c, [10, 30], [38, 30], '#c9a25f', 3); },
    stairs: (c) => { for (let i = 0; i < 4; i++) box(c, 0, 0, i * .22, 1, 1 - i * .25, .22, WOOD, 'planks'); },
    fire: (c) => { box(c, .15, .15, 0, .7, .7, .08, '#5a4a3a', 'stone'); box(c, .2, .42, .08, .6, .12, .12, '#7a4f27'); box(c, .42, .2, .08, .12, .6, .12, '#6b4a2b'); poly(c, [P(.3, .5, .2), P(.5, .3, .2), P(.5, .5, .95), P(.7, .5, .2), P(.5, .7, .2)], '#ff9f1c', 'rgba(120,40,0,.6)'); poly(c, [P(.42, .5, .2), P(.5, .5, .7), P(.58, .5, .2)], '#ffe066', null); },
    spear: (c) => { line(c, [10, 42], [34, 12], '#7a4f27', 3); poly(c, [[30, 14], [40, 4], [42, 18]], '#cfd6de'); },
    torch: (c) => { line(c, [14, 42], [28, 20], '#7a4f27', 5); poly(c, [[22, 22], [28, 6], [36, 22], [29, 26]], '#ff9f1c', 'rgba(120,40,0,.6)'); poly(c, [[26, 22], [29, 12], [32, 22]], '#ffe066', null); },
    fish: (c) => { c.beginPath(); c.ellipse(22, 25, 15, 8, 0, 0, 7); c.fillStyle = '#6aa5d8'; c.fill(); c.strokeStyle = 'rgba(0,0,0,.4)'; c.stroke(); poly(c, [[34, 25], [44, 16], [44, 34]], '#4d86bd'); disc(c, 12, 22, 2, '#fff'); },
    bandage: (c) => { c.save(); c.translate(24, 24); c.rotate(-.6); c.fillStyle = '#f2ead6'; c.fillRect(-18, -7, 36, 14); c.strokeStyle = 'rgba(0,0,0,.4)'; c.strokeRect(-18, -7, 36, 14); c.fillStyle = '#d33'; c.fillRect(-2, -5, 4, 10); c.fillRect(-5, -2, 10, 4); c.restore(); },
    metal: (c) => { poly(c, [[8, 34], [16, 14], [38, 14], [42, 34]], '#7a8da3'); poly(c, [[16, 14], [38, 14], [36, 22], [14, 22]], '#a9bbd0', null); },
    cooked: (c) => { DRAW.meat(c); c.fillStyle = 'rgba(80,30,0,.35)'; c.fillRect(0, 0, 48, 48); },
    ui_fly: (c) => { c.beginPath(); c.ellipse(24, 28, 11, 7, -.3, 0, 7); c.fillStyle = '#f4f6fb'; c.fill(); c.strokeStyle = 'rgba(0,0,0,.35)'; c.stroke(); poly(c, [[20, 26], [6, 10], [28, 20]], '#dfe6f5'); poly(c, [[26, 24], [40, 8], [34, 28]], '#c9d4ea'); disc(c, 35, 22, 4, '#f4f6fb'); poly(c, [[38, 22], [44, 24], [38, 25]], '#f0a33a', null); poly(c, [[14, 32], [4, 38], [18, 35]], '#dfe6f5'); },
    ui_bag: (c) => { c.fillStyle = '#c0392b'; c.beginPath(); c.roundRect(10, 10, 28, 32, 8); c.fill(); c.strokeStyle = 'rgba(0,0,0,.4)'; c.stroke(); c.fillStyle = '#a02a20'; c.beginPath(); c.roundRect(14, 26, 20, 12, 4); c.fill(); c.stroke(); c.strokeStyle = '#6b1a14'; c.lineWidth = 3; c.beginPath(); c.arc(24, 10, 7, Math.PI, 0); c.stroke(); disc(c, 24, 30, 2, '#e6c15a'); },
    ui_build: (c) => { box(c, .05, .05, 0, .9, .9, .5, WOOD, 'planks'); poly(c, [P(0, 1, .5), P(1, 1, .5), P(1, .5, 1.05), P(0, .5, 1.05)], '#b5503c'); poly(c, [P(1, 0, .5), P(1, 1, .5), P(1, .5, 1.05)], shade('#b5503c', .66)); },
    ui_map: (c) => { poly(c, [[6, 10], [18, 6], [30, 10], [42, 6], [42, 38], [30, 42], [18, 38], [6, 42]], '#e8d9a8'); line(c, [18, 6], [18, 38], 'rgba(0,0,0,.25)', 1); line(c, [30, 10], [30, 42], 'rgba(0,0,0,.25)', 1); c.setLineDash([3, 3]); line(c, [10, 34], [22, 22], '#c0392b', 2); line(c, [22, 22], [36, 18], '#c0392b', 2); c.setLineDash([]); line(c, [32, 14], [38, 20], '#c0392b', 3); line(c, [38, 14], [32, 20], '#c0392b', 3); },
    // type icons reuse the pictures above
  };
  const ALIAS = { base: 'foundation', stonebase: 'floor_stone', floor: 'floor_wood', wall: 'wall_wood', stonewall: 'wall_stone', bench: 'bench_work', berry: 'berries', fiber: 'fibre', cooked: 'cooked' };
  const cache = {}, canv = {};
  window.Icons = {
    canvas(id) {
      id = ALIAS[id] || id;
      if (canv[id]) return canv[id];
      const k = document.createElement('canvas'); k.width = k.height = 48; const c = k.getContext('2d'); seed = 7;
      (DRAW[id] || DRAW.stone)(c);
      return (canv[id] = k);
    },
    get(id) { id = ALIAS[id] || id; return cache[id] || (cache[id] = this.canvas(id).toDataURL()); },
    img(id) { const i = new Image(); i.src = this.get(id); i.draggable = false; i.style.cssText = 'width:100%;height:100%;image-rendering:pixelated;pointer-events:none'; return i; },
  };
})();
