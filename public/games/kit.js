// Shared helpers for the games: drawing, mazes and moving through them, open arenas with obstacles, bot helpers.
const Kit = (() => {
  const HUD = 90, POINTS = [3, 2, 1], TAU = Math.PI * 2;
  const NEXT_HINT = 'Host: tap Next or Home on your phone   ·   Laptop: Enter or Esc';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)); // signed turn from a to b
  // A value for the bot skill chosen on the menu: [Easy, Normal, Hard, Expert]
  const skill = (hub, values) => values[hub.skill] ?? values[1];

  // ---- Drawing ----
  function clear(ctx, w, h) { ctx.fillStyle = '#0d0f1c'; ctx.fillRect(0, 0, w, h); }

  function banner(ctx, w, h, big, small, smaller) {
    ctx.fillStyle = 'rgba(13,15,28,.86)'; ctx.fillRect(0, h / 2 - 120, w, 240);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#eef0ff';
    ctx.font = 'bold 64px system-ui'; ctx.fillText(big, w / 2, h / 2 - 40);
    ctx.font = '20px system-ui';
    if (small) { ctx.fillStyle = '#d6d9f5'; ctx.fillText(small, w / 2, h / 2 + 26); }
    if (smaller) { ctx.fillStyle = '#9aa0c3'; ctx.fillText(smaller, w / 2, h / 2 + 64); }
  }

  // Top bar: the title, then a colour dot, name and value per entry ({ p, value, dim }); `note` sits on the right.
  function hud(ctx, w, title, entries, note) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#eef0ff';
    ctx.font = 'bold 24px system-ui'; ctx.fillText(title, 24, HUD / 2);
    let x = Math.max(300, ctx.measureText(title).width + 60);
    ctx.font = 'bold 16px system-ui';
    for (const e of entries) {
      const text = `${e.p.label}  ${e.value}`;
      ctx.globalAlpha = e.dim ? 0.4 : 1;
      ctx.fillStyle = e.p.color; ctx.beginPath(); ctx.arc(x + 6, HUD / 2, 6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#eef0ff'; ctx.fillText(text, x + 18, HUD / 2);
      x += ctx.measureText(text).width + 38;
    }
    ctx.globalAlpha = 1;
    if (note) { ctx.textAlign = 'right'; ctx.fillStyle = '#ffd166'; ctx.fillText(note, w - 230, HUD / 2); }
  }

  // A player's disc with their number (or B1, B2… for bots).
  function token(ctx, x, y, r, p, alpha = 1) {
    ctx.globalAlpha = alpha; ctx.fillStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#0d0f1c'; ctx.font = `bold ${Math.max(8, r * (p.bot ? 0.75 : 1.05))}px system-ui`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.tag, x, y + 1);
    ctx.globalAlpha = 1;
  }

  // Scale and offset that fit a world of AW x AH units under the top bar.
  function fit(w, h, AW, AH) {
    const s = Math.min((w - 40) / AW, (h - HUD - 20) / AH);
    return { s, ox: (w - AW * s) / 2, oy: HUD + (h - HUD - 10 - AH * s) / 2 };
  }

  // Ranking helpers: 3, 2 and 1 points to the first three. Entries are { p, score }.
  function award(ranked) { ranked.forEach((e, i) => { e.score += POINTS[i] || 0; }); }
  function resultLine(ranked, extra = () => '') {
    return ranked.slice(0, 6).map((e, i) => `${ordinal(i + 1)} ${e.p.label}${extra(e)} +${POINTS[i] || 0}`).join('     ');
  }
  // Entities kept per player id; drops nobody, adds newcomers, refreshes the player object.
  function entities(map, roster, make) {
    for (const p of roster) {
      let e = map.get(p.id);
      if (!e) { e = make(p); e.score = e.score || 0; map.set(p.id, e); }
      e.p = p;
    }
    return roster.map((p) => map.get(p.id));
  }

  // ---- Mazes (tile grids: true = wall) ----
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function maze(cols, rows, extra = 0.12) {
    const W = cols * 2 + 1, H = rows * 2 + 1;
    const grid = Array.from({ length: H }, () => new Array(W).fill(true));
    const seen = new Set(['0,0']), stack = [[0, 0]];
    grid[1][1] = false;
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const next = DIRS.map(([dx, dy]) => [x + dx, y + dy, dx, dy])
        .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen.has(nx + ',' + ny));
      if (!next.length) { stack.pop(); continue; }
      const [nx, ny, dx, dy] = pick(next);
      grid[y * 2 + 1 + dy][x * 2 + 1 + dx] = false;
      grid[ny * 2 + 1][nx * 2 + 1] = false;
      seen.add(nx + ',' + ny); stack.push([nx, ny]);
    }
    // Knock out some extra walls so there are several routes.
    for (let i = 0; i < cols * rows * extra; i++) {
      const x = 1 + Math.floor(Math.random() * (W - 2)), y = 1 + Math.floor(Math.random() * (H - 2));
      if ((x + y) % 2 === 1) grid[y][x] = false;
    }
    return { grid, W, H };
  }
  const wallAt = (m, x, y) => x < 0 || y < 0 || x >= m.W || y >= m.H || m.grid[y][x];
  const openNeighbours = (m, x, y) => DIRS.map(([dx, dy]) => ({ x: x + dx, y: y + dy })).filter((t) => !wallAt(m, t.x, t.y));
  const centreIn = (m) => { const c = []; for (let y = 1; y < m.H; y += 2) for (let x = 1; x < m.W; x += 2) c.push({ x, y }); return c; };

  // Steps from every tile to (tx, ty); Infinity where unreachable.
  function distField(m, tx, ty) {
    const d = new Float64Array(m.W * m.H).fill(Infinity), q = [tx, ty];
    d[ty * m.W + tx] = 0;
    for (let i = 0; i < q.length; i += 2) {
      const x = q[i], y = q[i + 1], k = d[y * m.W + x] + 1;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (!wallAt(m, nx, ny) && d[ny * m.W + nx] > k) { d[ny * m.W + nx] = k; q.push(nx, ny); }
      }
    }
    return d;
  }
  // The neighbouring tile one step closer, following a distance field.
  function downhill(m, field, x, y) {
    let best = { x, y }, bd = field[y * m.W + x];
    for (const t of openNeighbours(m, x, y)) if (field[t.y * m.W + t.x] < bd) { bd = field[t.y * m.W + t.x]; best = t; }
    return best;
  }

  function boxBlocked(m, x, y, R) {
    for (let ty = Math.floor(y - R); ty <= Math.floor(y + R); ty++)
      for (let tx = Math.floor(x - R); tx <= Math.floor(x + R); tx++) if (wallAt(m, tx, ty)) return true;
    return false;
  }
  // Move a body of half-size R through the maze. Pushing into a wall next to an opening slides you into it.
  function gridMove(m, e, ix, iy, dist, R) {
    const mag = Math.hypot(ix, iy);
    if (mag < 0.15) return; // dead zone
    dist *= Math.min(1, mag); ix /= mag; iy /= mag;
    const steps = Math.ceil(dist / 0.05), sx = (ix * dist) / steps, sy = (iy * dist) / steps;
    const horiz = Math.abs(ix) >= Math.abs(iy);
    for (let i = 0; i < steps; i++) {
      if (!boxBlocked(m, e.x + sx, e.y, R)) e.x += sx;
      else if (horiz) nudge(m, e, 'y', Math.sign(sx), Math.abs(sx), R);
      if (!boxBlocked(m, e.x, e.y + sy, R)) e.y += sy;
      else if (!horiz) nudge(m, e, 'x', Math.sign(sy), Math.abs(sy), R);
    }
  }
  function nudge(m, e, axis, dir, amount, R) {
    const tx = Math.floor(e.x), ty = Math.floor(e.y);
    const ahead = axis === 'y' ? !wallAt(m, tx + dir, ty) : !wallAt(m, tx, ty + dir);
    if (!ahead) return;
    const centre = (axis === 'y' ? ty : tx) + 0.5, diff = centre - e[axis];
    const step = Math.sign(diff) * Math.min(Math.abs(diff), amount);
    const nx = axis === 'x' ? e.x + step : e.x, ny = axis === 'y' ? e.y + step : e.y;
    if (!boxBlocked(m, nx, ny, R)) { e.x = nx; e.y = ny; }
  }
  // Is the straight line between two points free of walls?
  function mazeSight(m, x1, y1, x2, y2) {
    const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.2);
    for (let i = 1; i < n; i++) if (wallAt(m, Math.floor(x1 + ((x2 - x1) * i) / n), Math.floor(y1 + ((y2 - y1) * i) / n))) return false;
    return true;
  }
  // Pre-drawn maze picture (redrawn only when the tile size changes).
  function renderMaze(m, tile, wall = '#343c6e', floor = '#12152a') {
    const c = document.createElement('canvas'), dpr = window.devicePixelRatio || 1;
    c.width = Math.ceil(m.W * tile * dpr); c.height = Math.ceil(m.H * tile * dpr);
    const g = c.getContext('2d'); g.scale(dpr, dpr);
    g.fillStyle = floor; g.fillRect(0, 0, m.W * tile, m.H * tile);
    g.fillStyle = wall;
    for (let y = 0; y < m.H; y++) for (let x = 0; x < m.W; x++) if (m.grid[y][x]) g.fillRect(x * tile, y * tile, tile + 0.5, tile + 0.5);
    return c;
  }
  // Input pointing a bot from where it is to the centre of tile t.
  function towardTile(e, t, speed = 1) {
    const dx = t.x + 0.5 - e.x, dy = t.y + 0.5 - e.y, d = Math.hypot(dx, dy) || 1;
    return { x: (dx / d) * speed, y: (dy / d) * speed };
  }

  // ---- Open arenas with rectangular obstacles (units, not pixels) ----
  function makeObstacles(AW, AH, n) {
    const obs = [];
    for (let tries = 0; obs.length < n && tries < 500; tries++) {
      const long = rand(2.2, 5), short = rand(0.8, 1.5), horiz = Math.random() < 0.5;
      const o = Math.random() < 0.3 ? { w: rand(1.4, 2.4), h: 0 } : { w: horiz ? long : short, h: horiz ? short : long };
      if (!o.h) o.h = o.w;
      o.x = rand(2, AW - 2 - o.w); o.y = rand(2, AH - 2 - o.h);
      const gap = 1.9;
      if (obs.every((q) => o.x > q.x + q.w + gap || q.x > o.x + o.w + gap || o.y > q.y + q.h + gap || q.y > o.y + o.h + gap)) obs.push(o);
    }
    return obs;
  }
  const inRect = (x, y, o, pad = 0) => x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad;
  const solidAt = (x, y, obs, AW, AH, pad = 0) => x < pad || y < pad || x > AW - pad || y > AH - pad || obs.some((o) => inRect(x, y, o, pad));
  // How far you can go from (x, y) in direction (dx, dy) before hitting something (up to max).
  function rayDist(x, y, dx, dy, max, obs, AW, AH, pad = 0) {
    for (let d = 0.25; d <= max; d += 0.25) if (solidAt(x + dx * d, y + dy * d, obs, AW, AH, pad)) return d - 0.25;
    return max;
  }
  function sight(x1, y1, x2, y2, obs) {
    const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.25);
    for (let i = 1; i < n; i++) { const t = i / n; if (obs.some((o) => inRect(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, o))) return false; }
    return true;
  }
  // Push a circle out of obstacles and keep it inside the arena.
  function pushOut(e, r, obs, AW, AH) {
    for (const o of obs) {
      const cx = clamp(e.x, o.x, o.x + o.w), cy = clamp(e.y, o.y, o.y + o.h);
      const dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy);
      if (d >= r) continue;
      if (d > 0) { e.x = cx + (dx / d) * r; e.y = cy + (dy / d) * r; continue; }
      const l = e.x - o.x, rt = o.x + o.w - e.x, t = e.y - o.y, b = o.y + o.h - e.y, mn = Math.min(l, rt, t, b);
      if (mn === l) e.x = o.x - r; else if (mn === rt) e.x = o.x + o.w + r; else if (mn === t) e.y = o.y - r; else e.y = o.y + o.h + r;
    }
    e.x = clamp(e.x, r, AW - r); e.y = clamp(e.y, r, AH - r);
  }
  // Move a circle by (vx, vy) in small steps so it can't pass through thin walls.
  function moveCircle(e, vx, vy, r, obs, AW, AH) {
    const n = Math.max(1, Math.ceil(Math.hypot(vx, vy) / (r * 0.5)));
    for (let i = 0; i < n; i++) { e.x += vx / n; e.y += vy / n; pushOut(e, r, obs, AW, AH); }
  }
  // A random open spot, preferably at least minDist from everything in `avoid`.
  function freeSpot(AW, AH, obs, avoid = [], minDist = 4) {
    let best = null, bestD = -1;
    for (let i = 0; i < 80; i++) {
      const x = rand(1.2, AW - 1.2), y = rand(1.2, AH - 1.2);
      if (solidAt(x, y, obs, AW, AH, 0.9)) continue;
      const d = Math.min(99, ...avoid.map((a) => Math.hypot(a.x - x, a.y - y)));
      if (d >= minDist) return { x, y };
      if (d > bestD) { bestD = d; best = { x, y }; }
    }
    return best || { x: AW / 2, y: AH / 2 };
  }
  // Bots: try n directions and return the one with the best score(dx, dy, free), free = clear distance that way.
  function bestDir(e, n, look, obs, AW, AH, score, pad = 0.3) {
    let best = { x: 0, y: 0 }, bestS = -Infinity;
    const turn = Math.random() * TAU; // so ties don't always pick the same direction
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU, dx = Math.cos(a), dy = Math.sin(a);
      const s = score(dx, dy, rayDist(e.x, e.y, dx, dy, look, obs, AW, AH, pad));
      if (s > bestS) { bestS = s; best = { x: dx, y: dy }; }
    }
    return best;
  }
  function drawArena(ctx, v, AW, AH, obs) {
    ctx.fillStyle = '#12152a'; ctx.fillRect(v.ox, v.oy, AW * v.s, AH * v.s);
    ctx.strokeStyle = 'rgba(255,255,255,.035)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 1; x < AW; x++) { ctx.moveTo(v.ox + x * v.s, v.oy); ctx.lineTo(v.ox + x * v.s, v.oy + AH * v.s); }
    for (let y = 1; y < AH; y++) { ctx.moveTo(v.ox, v.oy + y * v.s); ctx.lineTo(v.ox + AW * v.s, v.oy + y * v.s); }
    ctx.stroke();
    ctx.strokeStyle = '#343c6e'; ctx.lineWidth = 3; ctx.strokeRect(v.ox, v.oy, AW * v.s, AH * v.s);
    ctx.fillStyle = '#343c6e';
    for (const o of obs) { ctx.beginPath(); ctx.roundRect(v.ox + o.x * v.s, v.oy + o.y * v.s, o.w * v.s, o.h * v.s, Math.min(6, v.s * 0.3)); ctx.fill(); }
  }

  return {
    HUD, POINTS, TAU, NEXT_HINT, clamp, rand, pick, ordinal, angDiff, skill,
    clear, banner, hud, token, fit, award, resultLine, entities,
    maze, wallAt, openNeighbours, centreIn, distField, downhill, boxBlocked, gridMove, mazeSight, renderMaze, towardTile,
    makeObstacles, inRect, solidAt, rayDist, sight, pushOut, moveCircle, freeSpot, bestDir, drawArena,
  };
})();
