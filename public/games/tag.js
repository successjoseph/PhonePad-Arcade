// Tag: one player is "it" and chases the rest. Touch someone to pass it on. Least time spent as "it" wins the round.
GAMES.push({
  id: 'tag',
  name: 'Tag',
  icon: '🏃',
  controls: 'stick',
  minPlayers: 2,
  desc: 'Whoever is "it" chases everyone else. Touch someone to pass it on. Spend the least time as "it".',

  create(hub) {
    const AW = 32, AH = 18, R = 0.45, SPEED = 7, IT_SPEED = 8.6, ROUND_TIME = 45, FREEZE = 1.2, NO_TAGBACK = 1.5;
    // Bots: speed, how often they rethink, how far ahead the chaser aims, and randomness.
    const BOT_SPEED = Kit.skill(hub, [0.72, 0.86, 0.95, 1]);
    const BOT_THINK = Kit.skill(hub, [0.45, 0.25, 0.12, 0.05]);
    const BOT_LEAD = Kit.skill(hub, [0, 0.2, 0.35, 0.4]);
    const BOT_NOISE = Kit.skill(hub, [3, 1.5, 0.6, 0.1]);
    const BOT_PATHS = Kit.skill(hub, [false, true, true, true]);
    const runners = new Map(); // id -> { p, x, y, vx, vy, itTime, frozen, safe, score, think, aim }
    let round = 0, phase, timer, left, obs, it, ranked = [];

    const all = () => Kit.entities(runners, hub.roster(), () => ({ x: AW / 2, y: AH / 2, vx: 0, vy: 0, itTime: 0, frozen: 0, safe: 0, think: 0, aim: { x: 0, y: 0 } }));
    const active = () => all().filter((e) => e.p.connected);

    function newRound() {
      round++;
      obs = Kit.makeObstacles(AW, AH, 7);
      const placed = [];
      for (const e of all()) {
        Object.assign(e, Kit.freeSpot(AW, AH, obs, placed, 5), { vx: 0, vy: 0, itTime: 0, frozen: 0, safe: 0, think: 0 });
        placed.push(e);
      }
      const list = active();
      it = Kit.pick(list.length ? list : all());
      it.frozen = 0;
      left = ROUND_TIME; ranked = [];
      phase = 'countdown'; timer = 3;
      hub.tellAll(`Round ${round}: ${it.p.label} is it!`);
      hub.tell(it.p.id, "You're it! Chase someone.");
    }

    function chase(e) {
      const targets = active().filter((o) => o !== e && o.safe <= 0);
      if (!targets.length) return { x: 0, y: 0 };
      const t = targets.reduce((a, b) => (Math.hypot(a.x - e.x, a.y - e.y) < Math.hypot(b.x - e.x, b.y - e.y) ? a : b));
      const gx = Kit.clamp(t.x + t.vx * BOT_LEAD, 0.5, AW - 0.5), gy = Kit.clamp(t.y + t.vy * BOT_LEAD, 0.5, AH - 0.5);
      // Close and in plain sight (or an Easy bot): head straight for them. Otherwise follow a path around the obstacles.
      const direct = !BOT_PATHS || (Math.hypot(t.x - e.x, t.y - e.y) < 3 && Kit.sight(e.x, e.y, t.x, t.y, obs));
      const field = direct ? null : pathField(gx, gy);
      return Kit.bestDir(e, 16, 3, obs, AW, AH, (dx, dy, free) => {
        const step = Math.min(free, 1), nx = e.x + dx * step, ny = e.y + dy * step;
        const cost = field ? (field[Math.floor(ny) * AW + Math.floor(nx)] ?? 99) + Math.hypot(nx - gx, ny - gy) * 0.1
          : Math.hypot(nx - gx, ny - gy);
        return -cost - (free < 0.5 ? 5 : 0) + Math.random() * BOT_NOISE * 0.3;
      });
    }
    // Steps from every 1x1 cell of the arena to (x, y), going around obstacles.
    function pathField(x, y) {
      const d = new Float64Array(AW * AH).fill(99), q = [Math.floor(x), Math.floor(y)];
      d[q[1] * AW + q[0]] = 0;
      for (let i = 0; i < q.length; i += 2) {
        const cx = q[i], cy = q[i + 1], k = d[cy * AW + cx] + 1;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= AW || ny >= AH || d[ny * AW + nx] <= k || Kit.solidAt(nx + 0.5, ny + 0.5, obs, AW, AH, 0.3)) continue;
          d[ny * AW + nx] = k; q.push(nx, ny);
        }
      }
      return d;
    }
    function flee(e) {
      const dist = Math.hypot(it.x - e.x, it.y - e.y);
      if (dist > 11) return { x: e.aim.x * 0.3, y: e.aim.y * 0.3 }; // far away: drift
      const ix = it.x + it.vx * BOT_LEAD, iy = it.y + it.vy * BOT_LEAD;
      return Kit.bestDir(e, 16, 4, obs, AW, AH, (dx, dy, free) => {
        const step = Math.min(free, 2.5), nx = e.x + dx * step, ny = e.y + dy * step;
        const edge = Math.min(nx, ny, AW - nx, AH - ny);
        return Math.hypot(nx - ix, ny - iy) + Math.min(free, 4) * 0.8 - (edge < 2 ? (2 - edge) * 1.5 : 0) + Math.random() * BOT_NOISE;
      });
    }

    function update(dt) {
      const list = all();
      if (phase === 'countdown') { timer -= dt; if (timer <= 0) { phase = 'play'; hub.tellAll('Go!'); } return; }
      if (phase !== 'play') return;
      if (!it.p.connected || !list.includes(it)) { // "it" left: pass it on to someone random
        const others = active(); if (others.length) { it = Kit.pick(others); it.frozen = FREEZE; hub.tell(it.p.id, "You're it!"); }
      }
      for (const e of list) {
        if (!e.p.connected) continue;
        e.safe -= dt; e.frozen -= dt;
        let input = e.p.input;
        if (e.p.bot) {
          e.think -= dt;
          if (e.think <= 0) { e.think = BOT_THINK; e.aim = e === it ? chase(e) : flee(e); }
          input = { x: e.aim.x * BOT_SPEED, y: e.aim.y * BOT_SPEED };
        }
        const mag = Math.hypot(input.x, input.y);
        const sp = e.frozen > 0 ? 0 : (e === it ? IT_SPEED : SPEED) * (mag < 0.12 ? 0 : Math.min(1, mag));
        const ux = mag ? input.x / mag : 0, uy = mag ? input.y / mag : 0, ox = e.x, oy = e.y;
        Kit.moveCircle(e, ux * sp * dt, uy * sp * dt, R, obs, AW, AH);
        e.vx = (e.x - ox) / dt; e.vy = (e.y - oy) / dt;
      }
      it.itTime += dt;
      if (it.frozen <= 0) for (const e of list) {
        if (e === it || !e.p.connected || e.safe > 0 || Math.hypot(e.x - it.x, e.y - it.y) > R * 2) continue;
        it.safe = NO_TAGBACK; it = e; e.frozen = FREEZE;
        hub.tell(e.p.id, "Tagged! You're it."); break;
      }
      left -= dt;
      if (left <= 0) {
        phase = 'results';
        ranked = list.filter((e) => e.p.connected).sort((a, b) => a.itTime - b.itTime);
        Kit.award(ranked);
        hub.tellAll(`Round ${round} over`);
      }
    }

    function draw(ctx, w, h) {
      Kit.clear(ctx, w, h);
      const list = all(), v = Kit.fit(w, h, AW, AH), t = performance.now() / 1000;
      Kit.drawArena(ctx, v, AW, AH, obs);
      for (const e of list) {
        const x = v.ox + e.x * v.s, y = v.oy + e.y * v.s, r = R * v.s;
        if (e === it) {
          ctx.strokeStyle = '#ff5d73'; ctx.lineWidth = 4; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 8);
          ctx.beginPath(); ctx.arc(x, y, r + 7, 0, Kit.TAU); ctx.stroke(); ctx.globalAlpha = 1;
          ctx.fillStyle = '#ff5d73'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'center'; ctx.fillText(e.frozen > 0 ? 'IT (counting…)' : 'IT', x, y - r - 16);
        }
        Kit.token(ctx, x, y, r, e.p, !e.p.connected ? 0.25 : e.safe > 0 && e !== it ? 0.6 : 1);
      }
      const board = [...list].sort((a, b) => b.score - a.score).map((e) => ({ p: e.p, value: `${e.score}  (${e.itTime.toFixed(0)}s it)`, dim: !e.p.connected }));
      Kit.hud(ctx, w, `Tag · Round ${round}`, board, phase === 'play' ? `${Math.ceil(left)}s left` : '');
      if (phase === 'countdown') Kit.banner(ctx, w, h, String(Math.ceil(timer)), `${it.p.label} is it! Run, or chase if it's you. Least time as "it" wins.`);
      if (phase === 'results') Kit.banner(ctx, w, h, `Round ${round} results`, Kit.resultLine(ranked, (e) => ` (${e.itTime.toFixed(1)}s)`), Kit.NEXT_HINT);
    }

    newRound();
    return {
      update, draw,
      onLeave(p) { runners.delete(p.id); },
      get ended() { return phase === 'results'; },
      get endText() { return `Round ${round} over. Next round?`; },
      next: newRound,
      _debug: () => ({ tags: [...runners.values()].map((e) => e.itTime.toFixed(1)) }),
    };
  },
});
