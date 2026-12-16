// Snake Battle: everyone is a snake on one grid. Eat to grow; crash and you're out. Last snake alive wins the round.
GAMES.push({
  id: 'snake',
  name: 'Snake Battle',
  icon: '🐍',
  controls: 'stick',
  minPlayers: 1,
  desc: 'Eat to grow and make the others crash. The last snake alive wins the round.',

  create(hub) {
    const HUD = Kit.HUD, DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // right, down, left, up
    // Bots: chance of not looking where they go, randomness, whether they check for dead ends and head-on crashes.
    const BOT_BLIND = Kit.skill(hub, [0.18, 0.03, 0, 0]);
    const BOT_NOISE = Kit.skill(hub, [6, 2.5, 0.8, 0]);
    const BOT_SPACE = Kit.skill(hub, [false, false, true, true]);
    const BOT_HEADS = Kit.skill(hub, [false, false, false, true]);
    const snakes = new Map(); // id -> { p, body: [{x,y}] head first, dir, queue, alive, grow, score, best }
    let GW = 48, GH = 26, round = 0, lastRanked = [], phase, timer, clock, acc, food, deaths, occ, solo;

    const all = () => Kit.entities(snakes, hub.roster(), () => ({ body: [], alive: false, best: 0 }));
    const key = (x, y) => y * GW + x;
    const inside = (x, y) => x >= 0 && y >= 0 && x < GW && y < GH;

    function newRound() {
      round++;
      GW = 48; GH = Math.max(20, Math.round((GW * (innerHeight - HUD - 30)) / (innerWidth - 40)));
      const list = all(), perSide = Math.ceil(list.length / 2);
      list.forEach((s, i) => {
        const left = i % 2 === 0, k = Math.floor(i / 2);
        const y = Math.round(((k + 1) * GH) / (perSide + 1)), x = left ? 4 : GW - 5, dir = left ? 0 : 2;
        s.body = [0, 1, 2].map((j) => ({ x: x - DIRS[dir][0] * j, y }));
        Object.assign(s, { dir, queue: [], alive: s.p.connected, grow: 0 });
      });
      solo = list.length === 1;
      food = []; deaths = []; clock = 0; acc = 0;
      buildOcc();
      while (food.length < list.length + 3) addFood();
      phase = 'countdown'; timer = 3;
      hub.tellAll(`Round ${round}: get ready`);
    }

    function buildOcc() {
      occ = new Uint8Array(GW * GH);
      for (const s of snakes.values()) if (s.alive) for (const c of s.body) occ[key(c.x, c.y)] = 1;
    }
    function addFood(x, y) {
      if (x === undefined) {
        for (let i = 0; i < 200; i++) {
          x = Math.floor(Math.random() * GW); y = Math.floor(Math.random() * GH);
          if (!occ[key(x, y)] && !food.some((f) => f.x === x && f.y === y)) break;
        }
      }
      food.push({ x, y });
    }

    // Stick to direction: the strongest axis wins; turns are queued so quick flicks aren't lost.
    function readStick(s) {
      const { x, y } = s.p.input;
      if (Math.hypot(x, y) < 0.45) return;
      const d = Math.abs(x) > Math.abs(y) ? (x > 0 ? 0 : 2) : (y > 0 ? 1 : 3);
      const lastDir = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
      if (d !== lastDir && (d + 2) % 4 !== lastDir && s.queue.length < 2) s.queue.push(d);
    }

    // Free cells reachable from (x, y), counted up to `limit`.
    function space(x, y, limit) {
      const seen = new Set([key(x, y)]), q = [x, y];
      for (let i = 0; i < q.length && seen.size < limit; i += 2) {
        for (const [dx, dy] of DIRS) {
          const nx = q[i] + dx, ny = q[i + 1] + dy, k = key(nx, ny);
          if (inside(nx, ny) && !occ[k] && !seen.has(k)) { seen.add(k); q.push(nx, ny); }
        }
      }
      return seen.size;
    }

    function botDir(s) {
      const h = s.body[0];
      let best = s.dir, bestScore = -Infinity;
      for (const d of [s.dir, (s.dir + 1) % 4, (s.dir + 3) % 4]) {
        const nx = h.x + DIRS[d][0], ny = h.y + DIRS[d][1];
        let score = 0;
        if ((!inside(nx, ny) || occ[key(nx, ny)]) && Math.random() >= BOT_BLIND) score -= 1000;
        else {
          let near = Infinity;
          for (const f of food) near = Math.min(near, Math.abs(f.x - nx) + Math.abs(f.y - ny));
          score -= near;
          if (BOT_SPACE) { const need = Math.min(160, s.body.length * 2 + 20), got = space(nx, ny, need); if (got < need) score -= (need - got) * 8; }
          if (BOT_HEADS) for (const o of snakes.values()) {
            if (o === s || !o.alive) continue;
            const oh = o.body[0];
            if (Math.abs(oh.x - nx) + Math.abs(oh.y - ny) === 1 && o.body.length >= s.body.length) score -= 200;
          }
        }
        score += Math.random() * BOT_NOISE + (d === s.dir ? 0.5 : 0);
        if (score > bestScore) { bestScore = score; best = d; }
      }
      return best;
    }

    function step() {
      const alive = [...snakes.values()].filter((s) => s.alive);
      for (const s of alive) {
        if (s.p.bot) s.dir = botDir(s);
        else if (s.queue.length) s.dir = s.queue.shift();
        s.next = { x: s.body[0].x + DIRS[s.dir][0], y: s.body[0].y + DIRS[s.dir][1] };
      }
      for (const s of alive) { if (s.grow > 0) s.grow--; else s.body.pop(); }
      buildOcc();
      const heads = new Map();
      for (const s of alive) heads.set(key(s.next.x, s.next.y), (heads.get(key(s.next.x, s.next.y)) || 0) + 1);
      const dead = alive.filter((s) => !inside(s.next.x, s.next.y) || occ[key(s.next.x, s.next.y)] || heads.get(key(s.next.x, s.next.y)) > 1);
      for (const s of alive) {
        if (dead.includes(s)) continue;
        s.body.unshift(s.next);
        const fi = food.findIndex((f) => f.x === s.next.x && f.y === s.next.y);
        if (fi >= 0) { food.splice(fi, 1); s.grow += 2; addFood(); }
      }
      for (const s of dead) {
        s.alive = false; deaths.push(s);
        s.body.forEach((c, i) => { if (i % 2 === 0 && inside(c.x, c.y)) addFood(c.x, c.y); }); // a crashed snake turns into food
        hub.tell(s.p.id, 'You crashed!');
      }
      buildOcc();
    }

    function update(dt) {
      const list = all();
      if (phase === 'countdown') { timer -= dt; if (timer <= 0) { phase = 'play'; hub.tellAll('Go!'); } return; }
      if (phase !== 'play') return;
      for (const s of list) if (s.alive && !s.p.bot) readStick(s);
      for (const s of list) if (s.alive && !s.p.connected) { s.alive = false; deaths.push(s); }
      clock += dt; acc += dt;
      const tick = clock > 60 ? 0.07 : 0.1; // sudden death: faster after a minute
      while (acc >= tick && phase === 'play') {
        acc -= tick; step();
        const left = list.filter((s) => s.alive);
        if (solo ? left.length === 0 : left.length <= 1) finish(left);
      }
    }

    function finish(left) {
      phase = 'results';
      const ranked = [...left, ...deaths.slice().reverse()].filter((s, i, a) => a.indexOf(s) === i);
      if (solo) { const s = ranked[0]; s.best = Math.max(s.best, s.body.length); s.score = s.best; }
      else Kit.award(ranked);
      lastRanked = ranked;
      hub.tellAll(`Round ${round} over`);
    }

    function draw(ctx, w, h) {
      Kit.clear(ctx, w, h);
      const list = all(), v = Kit.fit(w, h, GW, GH), c = v.s;
      ctx.fillStyle = '#12152a'; ctx.fillRect(v.ox, v.oy, GW * c, GH * c);
      ctx.strokeStyle = '#343c6e'; ctx.lineWidth = 3; ctx.strokeRect(v.ox, v.oy, GW * c, GH * c);
      const t = performance.now() / 1000;
      for (const f of food) {
        ctx.fillStyle = '#ffd166'; ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(v.ox + (f.x + 0.5) * c, v.oy + (f.y + 0.5) * c, c * (0.26 + 0.04 * Math.sin(t * 5 + f.x)), 0, Kit.TAU); ctx.fill();
      }
      ctx.shadowBlur = 0;
      for (const s of list) {
        if (!s.alive && phase !== 'countdown') continue;
        ctx.fillStyle = s.p.color;
        s.body.forEach((b, i) => {
          if (i === 0) return;
          ctx.globalAlpha = 0.55 + 0.45 * (1 - i / s.body.length);
          ctx.beginPath(); ctx.roundRect(v.ox + b.x * c + 1, v.oy + b.y * c + 1, c - 2, c - 2, c * 0.25); ctx.fill();
        });
        ctx.globalAlpha = 1;
        const hd = s.body[0];
        if (hd) Kit.token(ctx, v.ox + (hd.x + 0.5) * c, v.oy + (hd.y + 0.5) * c, c * 0.62, s.p);
      }
      const board = [...list].sort((a, b) => b.score - a.score).map((s) => ({ p: s.p, value: solo ? `best ${s.score}` : s.score, dim: !s.alive }));
      Kit.hud(ctx, w, `Snake Battle · Round ${round}`, board, phase === 'play' && clock > 60 ? 'Sudden death: faster!' : '');
      if (phase === 'countdown') Kit.banner(ctx, w, h, String(Math.ceil(timer)), 'Push the stick to turn. Eat the gold, avoid every wall and snake.');
      if (phase === 'results') {
        const line = solo ? `Your snake reached length ${lastRanked[0]?.body.length ?? 0}` : Kit.resultLine(lastRanked, (s) => ` (${s.body.length})`);
        Kit.banner(ctx, w, h, solo ? 'Crashed!' : `${lastRanked[0]?.p.label ?? '?'} wins round ${round}`, line, Kit.NEXT_HINT);
      }
    }

    newRound();
    return {
      update, draw,
      onLeave(p) { snakes.delete(p.id); },
      get ended() { return phase === 'results'; },
      get endText() { return `Round ${round} over. Next round?`; },
      next: newRound,
    };
  },
});
