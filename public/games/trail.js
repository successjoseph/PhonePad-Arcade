// Trail Racers: racers never stop and leave a solid trail behind them. Hit a trail or the edge and you're out.
GAMES.push({
  id: 'trail',
  name: 'Trail Racers',
  icon: '🏍️',
  controls: 'stick',
  minPlayers: 1,
  desc: 'You never stop and leave a solid trail. Box the others in; last one riding wins.',

  create(hub) {
    const HUD = Kit.HUD, GW = 120, TURN = 3.4, SELF_GRACE = 0.35;
    // Bots: how far ahead they look, how often they rethink, chance of a careless choice, and whether they try to cut you off.
    const BOT_LOOK = Kit.skill(hub, [12, 24, 42, 60]);
    const BOT_THINK = Kit.skill(hub, [0.25, 0.14, 0.08, 0.04]);
    const BOT_CARELESS = Kit.skill(hub, [0.12, 0.03, 0, 0]);
    const BOT_HUNT = Kit.skill(hub, [false, false, false, true]);
    const BOT_DODGE = Kit.skill(hub, [false, true, true, true]);
    const BOT_ROOM = Kit.skill(hub, [false, false, false, true]);
    const riders = new Map(); // id -> { p, x, y, a, alive, steer, cell, trail: [[x,y]...], score, best, think }
    let GH = 60, round = 0, phase, timer, clock, occ, stamp, deaths, ranked = [], solo;

    const all = () => Kit.entities(riders, hub.roster(), () => ({ alive: false, trail: [], best: 0 }));
    const speed = () => 14 + clock * 0.2; // cells per second, slowly rising

    function newRound() {
      round++;
      GH = Math.max(40, Math.round((GW * (innerHeight - HUD - 30)) / (innerWidth - 40)));
      occ = new Int16Array(GW * GH); stamp = new Float32Array(GW * GH);
      const list = all(), n = list.length;
      list.forEach((r, i) => { // spread around an oval, all riding the same way round it
        const a = (i / n) * Kit.TAU + 0.3;
        const x = GW / 2 + Math.cos(a) * GW * 0.36, y = GH / 2 + Math.sin(a) * GH * 0.36;
        Object.assign(r, { x, y, a: a + Math.PI / 2, alive: r.p.connected, steer: 0, cell: -1, trail: [[x, y]], think: 0, idx: i + 1 });
      });
      solo = n === 1; deaths = []; ranked = []; clock = 0;
      phase = 'countdown'; timer = 3;
      hub.tellAll(`Round ${round}: get ready`);
    }

    const cellOf = (x, y) => (x < 0 || y < 0 || x >= GW || y >= GH ? -1 : Math.floor(y) * GW + Math.floor(x));
    // Is this cell deadly for rider r? (its own trail is safe for a moment so it doesn't hit itself while turning)
    const deadly = (r, c) => c < 0 || (occ[c] && !(occ[c] === r.idx && clock - stamp[c] < SELF_GRACE));

    function crash(r) {
      r.alive = false; deaths.push(r);
      hub.tell(r.p.id, 'You crashed!');
    }

    // Move forward in half-cell steps, claiming every cell entered. Diagonal moves also claim the corner cell, so there are no gaps to slip through.
    function advance(r, dist) {
      const n = Math.ceil(dist / 0.5);
      for (let i = 0; i < n && r.alive; i++) {
        r.x += (Math.cos(r.a) * dist) / n; r.y += (Math.sin(r.a) * dist) / n;
        const c = cellOf(r.x, r.y);
        if (c === r.cell) continue;
        const cells = [];
        if (r.cell >= 0 && c >= 0 && c % GW !== r.cell % GW && Math.floor(c / GW) !== Math.floor(r.cell / GW)) cells.push(Math.floor(c / GW) * GW + (r.cell % GW));
        cells.push(c);
        for (const k of cells) {
          if (deadly(r, k)) { crash(r); return; }
          occ[k] = r.idx; stamp[k] = clock;
        }
        r.cell = c;
      }
    }

    // How many cells a rider could travel holding a steering value before hitting something.
    function freeRun(r, steer, look) {
      let x = r.x, y = r.y, a = r.a, last = r.cell;
      const stepT = 0.5 / speed(); // half-cell steps, so diagonal trails can't be skipped over
      for (let i = 1; i <= look * 2; i++) {
        a += steer * TURN * stepT; x += Math.cos(a) * 0.5; y += Math.sin(a) * 0.5;
        const c = cellOf(x, y);
        if (c !== last && (c < 0 || (occ[c] && occ[c] !== r.idx) || (occ[c] === r.idx && i > 6))) return i / 2;
        last = c;
      }
      return look;
    }
    // Open cells reachable from where an option leads (up to limit): avoids driving into pockets.
    function room(r, steer, run, limit) {
      let x = r.x, y = r.y, a = r.a;
      const n = Math.max(1, Math.min(10, run - 1) * 2);
      for (let i = 0; i < n; i++) { a += steer * TURN * (0.5 / speed()); x += Math.cos(a) * 0.5; y += Math.sin(a) * 0.5; }
      const start = cellOf(x, y);
      if (start < 0 || occ[start]) return 0;
      const seen = new Set([start]), q = [start];
      for (let i = 0; i < q.length && seen.size < limit; i++) {
        const c = q[i], cx = c % GW;
        for (const nc of [cx > 0 ? c - 1 : -1, cx < GW - 1 ? c + 1 : -1, c - GW, c + GW]) {
          if (nc >= 0 && nc < GW * GH && !occ[nc] && !seen.has(nc)) { seen.add(nc); q.push(nc); }
        }
      }
      return seen.size;
    }
    function botSteer(r) {
      const options = [-1, -0.5, 0, 0.5, 1];
      if (Math.random() < BOT_CARELESS) return Kit.pick(options);
      let target = null;
      if (BOT_HUNT) {
        let near = Infinity;
        for (const o of riders.values()) if (o !== r && o.alive) { const d = Math.hypot(o.x - r.x, o.y - r.y); if (d < near) { near = d; target = o; } }
      }
      let best = 0, bestScore = -Infinity;
      for (const s of options) {
        const run = freeRun(r, s, BOT_LOOK);
        let score = run * 10 - Math.abs(s - r.steer) * 2;
        if (BOT_ROOM) { const got = room(r, s, run, 300); if (got < 300) score -= (300 - got) * 2; }
        if (BOT_DODGE) { // keep away from where the other riders' heads are going
          const ax = r.x + Math.cos(r.a + s * 0.5) * 8, ay = r.y + Math.sin(r.a + s * 0.5) * 8;
          for (const o of riders.values()) {
            if (o === r || !o.alive) continue;
            const d = Math.hypot(o.x + Math.cos(o.a) * 8 - ax, o.y + Math.sin(o.a) * 8 - ay);
            if (d < 6) score -= (6 - d) * 15;
          }
        }
        if (target && run >= BOT_LOOK) { // plenty of room: aim ahead of the nearest rival to cut them off
          const ahead = 10, tx = target.x + Math.cos(target.a) * ahead, ty = target.y + Math.sin(target.a) * ahead;
          score -= Math.abs(Kit.angDiff(r.a + s * 0.4, Math.atan2(ty - r.y, tx - r.x))) * 6;
        }
        if (score > bestScore) { bestScore = score; best = s; }
      }
      return best;
    }

    function update(dt) {
      const list = all();
      if (phase === 'countdown') { timer -= dt; if (timer <= 0) { phase = 'play'; hub.tellAll('Go!'); } return; }
      if (phase !== 'play') return;
      clock += dt;
      for (const r of list) {
        if (!r.alive) continue;
        if (!r.p.connected) { crash(r); continue; }
        if (r.p.bot) {
          r.think -= dt;
          if (r.think <= 0) { r.think = BOT_THINK; r.steer = botSteer(r); }
          r.a += r.steer * TURN * dt;
        } else {
          const { x, y } = r.p.input;
          if (Math.hypot(x, y) > 0.35) r.a += Kit.clamp(Kit.angDiff(r.a, Math.atan2(y, x)), -TURN * dt, TURN * dt);
        }
        advance(r, speed() * dt);
        const lastPt = r.trail[r.trail.length - 1];
        if (Math.hypot(lastPt[0] - r.x, lastPt[1] - r.y) > 1.5) r.trail.push([r.x, r.y]);
      }
      const left = list.filter((r) => r.alive);
      if (solo ? !left.length : left.length <= 1) {
        phase = 'results';
        ranked = [...left, ...deaths.slice().reverse()];
        if (solo) { ranked[0].best = Math.max(ranked[0].best, clock); ranked[0].score = Math.round(ranked[0].best); }
        else Kit.award(ranked);
        hub.tellAll(`Round ${round} over`);
      }
    }

    function draw(ctx, w, h) {
      Kit.clear(ctx, w, h);
      const list = all(), v = Kit.fit(w, h, GW, GH), s = v.s;
      ctx.fillStyle = '#12152a'; ctx.fillRect(v.ox, v.oy, GW * s, GH * s);
      ctx.strokeStyle = 'rgba(255,255,255,.035)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = 10; x < GW; x += 10) { ctx.moveTo(v.ox + x * s, v.oy); ctx.lineTo(v.ox + x * s, v.oy + GH * s); }
      for (let y = 10; y < GH; y += 10) { ctx.moveTo(v.ox, v.oy + y * s); ctx.lineTo(v.ox + GW * s, v.oy + y * s); }
      ctx.stroke();
      ctx.strokeStyle = '#343c6e'; ctx.lineWidth = 3; ctx.strokeRect(v.ox, v.oy, GW * s, GH * s);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const r of list) {
        if (!r.trail.length) continue;
        ctx.strokeStyle = r.p.color; ctx.globalAlpha = r.alive ? 1 : 0.35; ctx.lineWidth = Math.max(2, s * 1.1);
        ctx.shadowColor = r.p.color; ctx.shadowBlur = r.alive ? 8 : 0;
        ctx.beginPath(); ctx.moveTo(v.ox + r.trail[0][0] * s, v.oy + r.trail[0][1] * s);
        for (const [x, y] of r.trail) ctx.lineTo(v.ox + x * s, v.oy + y * s);
        ctx.lineTo(v.ox + r.x * s, v.oy + r.y * s); ctx.stroke();
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      for (const r of list) if (r.trail.length) Kit.token(ctx, v.ox + r.x * s, v.oy + r.y * s, Math.max(9, s * 1.6), r.p, r.alive ? 1 : 0.4);
      const board = [...list].sort((a, b) => b.score - a.score).map((r) => ({ p: r.p, value: solo ? `best ${r.score}s` : r.score, dim: !r.alive }));
      Kit.hud(ctx, w, `Trail Racers · Round ${round}`, board, phase === 'play' ? `${clock.toFixed(0)}s` : '');
      if (phase === 'countdown') Kit.banner(ctx, w, h, String(Math.ceil(timer)), 'Point the stick where you want to go. Never touch a trail or the edge.');
      if (phase === 'results') {
        Kit.banner(ctx, w, h, solo ? `You lasted ${clock.toFixed(1)}s` : `${ranked[0]?.p.label ?? '?'} wins round ${round}`,
          solo ? `Best: ${ranked[0]?.best.toFixed(1)}s` : Kit.resultLine(ranked), Kit.NEXT_HINT);
      }
    }

    newRound();
    return {
      update, draw,
      onLeave(p) { riders.delete(p.id); },
      get ended() { return phase === 'results'; },
      get endText() { return `Round ${round} over. Next round?`; },
      next: newRound,
    };
  },
});
