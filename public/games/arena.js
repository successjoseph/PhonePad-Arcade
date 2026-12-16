// Arena Blasters: top-down shoot-out. Left stick moves, right stick aims and fires. First to 5 knock-outs wins the round.
GAMES.push({
  id: 'arena',
  name: 'Arena Blasters',
  icon: '💥',
  controls: 'twin',
  minPlayers: 2,
  desc: 'Move with one stick, aim and fire with the other. Use cover. First to 5 knock-outs wins the round.',

  create(hub) {
    const AW = 32, AH = 18, R = 0.5, SPEED = 6.5, HP = 3, KO_TARGET = 5, ROUND_TIME = 90;
    const SHOT_SPEED = 16, SHOT_LIFE = 1.3, COOLDOWN = 0.28, RESPAWN = 2, SHIELD = 1.2;
    // Bots: aim error (radians), extra delay between shots, rethink interval, whether they lead moving targets,
    // need a clear line before firing, and dodge shots.
    const BOT_AIM_ERR = Kit.skill(hub, [0.32, 0.17, 0.08, 0.03]);
    const BOT_SLOW_FIRE = Kit.skill(hub, [0.45, 0.2, 0.06, 0]);
    const BOT_THINK = Kit.skill(hub, [0.4, 0.25, 0.12, 0.06]);
    const BOT_LEAD = Kit.skill(hub, [false, false, true, true]);
    const BOT_SIGHT = Kit.skill(hub, [false, true, true, true]);
    const BOT_DODGE = Kit.skill(hub, [0, 0, 6, 12]);
    const BOT_SPEED = Kit.skill(hub, [0.75, 0.88, 0.95, 1]);
    const fighters = new Map(); // id -> { p, x, y, vx, vy, aim, hp, kos, deaths, down, shield, cool, score, ... }
    let round = 0, phase, timer, left, obs, shots, sparks, ranked = [];

    const all = () => Kit.entities(fighters, hub.roster(), (p) => ({ x: AW / 2, y: AH / 2, vx: 0, vy: 0, aim: 0, hp: HP, kos: 0, deaths: 0, down: 0, shield: 0, cool: 0, think: 0, move: { x: 0, y: 0 }, err: 0, fireWait: 0 }));
    const alive = (e) => e.p.connected && e.down <= 0;

    function spawn(e) {
      const others = [...fighters.values()].filter((o) => o !== e && alive(o));
      Object.assign(e, Kit.freeSpot(AW, AH, obs, others, 8), { vx: 0, vy: 0, hp: HP, down: 0, shield: SHIELD });
    }

    function newRound() {
      round++;
      obs = Kit.makeObstacles(AW, AH, 8);
      shots = []; sparks = []; ranked = [];
      for (const e of all()) { e.kos = 0; e.deaths = 0; spawn(e); }
      left = ROUND_TIME; phase = 'countdown'; timer = 3;
      hub.tellAll(`Round ${round}: get ready`);
    }

    function fire(e) {
      if (e.cool > 0) return;
      e.cool = COOLDOWN;
      const dx = Math.cos(e.aim), dy = Math.sin(e.aim);
      shots.push({ x: e.x + dx * (R + 0.2), y: e.y + dy * (R + 0.2), vx: dx * SHOT_SPEED, vy: dy * SHOT_SPEED, life: SHOT_LIFE, owner: e });
    }

    function botThink(e) {
      const foes = [...fighters.values()].filter((o) => o !== e && alive(o));
      if (!foes.length) { e.move = { x: 0, y: 0 }; e.target = null; return; }
      const seen = foes.filter((o) => Kit.sight(e.x, e.y, o.x, o.y, obs));
      const pool = BOT_SIGHT && seen.length ? seen : foes;
      const t = pool.reduce((a, b) => (Math.hypot(a.x - e.x, a.y - e.y) + a.hp < Math.hypot(b.x - e.x, b.y - e.y) + b.hp ? a : b));
      e.target = t;
      e.err = (Math.random() * 2 - 1) * BOT_AIM_ERR;
      const range = 7, dist = Math.hypot(t.x - e.x, t.y - e.y), strafe = e.strafe || (e.strafe = Math.random() < 0.5 ? 1 : -1);
      if (Math.random() < 0.05) e.strafe = -e.strafe;
      const incoming = shots.filter((s) => s.owner !== e);
      e.move = Kit.bestDir(e, 12, 3, obs, AW, AH, (dx, dy, free) => {
        const step = Math.min(free, 1.5), nx = e.x + dx * step, ny = e.y + dy * step;
        const d = Math.hypot(t.x - nx, t.y - ny);
        let score = -Math.abs(d - range) + (dx * (t.y - e.y) - dy * (t.x - e.x)) / (dist || 1) * strafe * 0.8 + Math.min(free, 3) * 0.5;
        for (const s of incoming) { // where will each shot be in a moment? stay out of its way
          const sx = s.x + s.vx * 0.15, sy = s.y + s.vy * 0.15, near = Math.hypot(sx - nx, sy - ny);
          if (near < 1.6) score -= (1.6 - near) * BOT_DODGE;
        }
        return score + Math.random() * 0.6;
      });
    }

    function update(dt) {
      const list = all();
      if (phase === 'countdown') { timer -= dt; if (timer <= 0) { phase = 'play'; hub.tellAll('Go!'); } return; }
      if (phase !== 'play') return;
      left -= dt;
      for (const e of list) {
        if (!e.p.connected) continue;
        if (e.down > 0) { e.down -= dt; if (e.down <= 0) spawn(e); continue; }
        e.cool -= dt; e.shield -= dt;
        let mx, my, firing = false;
        if (e.p.bot) {
          e.think -= dt; e.fireWait -= dt;
          if (e.think <= 0) { e.think = BOT_THINK; botThink(e); }
          mx = e.move.x * BOT_SPEED; my = e.move.y * BOT_SPEED;
          const t = e.target;
          if (t && alive(t)) {
            let tx = t.x, ty = t.y;
            if (BOT_LEAD) { const k = Math.hypot(t.x - e.x, t.y - e.y) / SHOT_SPEED; tx += t.vx * k; ty += t.vy * k; }
            e.aim = Math.atan2(ty - e.y, tx - e.x) + e.err;
            const clear = !BOT_SIGHT || Kit.sight(e.x, e.y, t.x, t.y, obs);
            if (clear && Math.hypot(t.x - e.x, t.y - e.y) < 14 && e.fireWait <= 0 && e.cool <= 0) { firing = true; e.fireWait = BOT_SLOW_FIRE; }
          }
        } else {
          ({ x: mx, y: my } = e.p.input);
          const { x2, y2 } = e.p.input;
          if (Math.hypot(x2, y2) > 0.3) e.aim = Math.atan2(y2, x2);
          firing = Math.hypot(x2, y2) > 0.6;
          if (Math.hypot(mx, my) < 0.12) { mx = 0; my = 0; }
          else if (Math.hypot(x2, y2) <= 0.3) e.aim = Math.atan2(my, mx); // not aiming: face where you walk
        }
        const ox = e.x, oy = e.y;
        Kit.moveCircle(e, mx * SPEED * dt, my * SPEED * dt, R, obs, AW, AH);
        e.vx = (e.x - ox) / dt; e.vy = (e.y - oy) / dt;
        if (firing) fire(e);
      }
      for (const s of shots) {
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
        if (Kit.solidAt(s.x, s.y, obs, AW, AH)) { s.life = 0; sparks.push({ x: s.x, y: s.y, t: 0.25, c: '#9aa0c3' }); continue; }
        for (const e of list) {
          if (e === s.owner || !alive(e) || Math.hypot(e.x - s.x, e.y - s.y) > R + 0.15) continue;
          s.life = 0;
          if (e.shield > 0) break;
          e.hp--; sparks.push({ x: s.x, y: s.y, t: 0.3, c: e.p.color });
          if (e.hp <= 0) knockOut(e, s.owner);
          break;
        }
      }
      shots = shots.filter((s) => s.life > 0);
      for (const k of sparks) k.t -= dt;
      sparks = sparks.filter((k) => k.t > 0);
      const leader = list.reduce((a, b) => (b.kos > a.kos ? b : a), list[0]);
      if (left <= 0 || (leader && leader.kos >= KO_TARGET)) {
        phase = 'results';
        ranked = list.filter((e) => e.p.connected).sort((a, b) => b.kos - a.kos || a.deaths - b.deaths);
        Kit.award(ranked);
        hub.tellAll(`Round ${round} over`);
      }
    }

    function knockOut(e, by) {
      e.down = RESPAWN; e.deaths++;
      if (by && by !== e) { by.kos++; hub.tell(by.p.id, `You knocked out ${e.p.label}! (${by.kos})`); }
      hub.tell(e.p.id, `Knocked out by ${by ? by.p.label : '?'}. Back in ${RESPAWN}s`);
      sparks.push({ x: e.x, y: e.y, t: 0.6, c: e.p.color, big: true });
    }

    function draw(ctx, w, h) {
      Kit.clear(ctx, w, h);
      const list = all(), v = Kit.fit(w, h, AW, AH), s = v.s, t = performance.now() / 1000;
      Kit.drawArena(ctx, v, AW, AH, obs);
      for (const k of sparks) {
        ctx.globalAlpha = Math.min(1, k.t * 4); ctx.strokeStyle = k.c; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(v.ox + k.x * s, v.oy + k.y * s, (k.big ? 1.8 : 0.5) * s * (1 - k.t), 0, Kit.TAU); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (const b of shots) {
        ctx.fillStyle = b.owner.p.color; ctx.shadowColor = b.owner.p.color; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(v.ox + b.x * s, v.oy + b.y * s, Math.max(2.5, 0.15 * s), 0, Kit.TAU); ctx.fill();
      }
      ctx.shadowBlur = 0;
      for (const e of list) {
        if (!alive(e)) continue;
        const x = v.ox + e.x * s, y = v.oy + e.y * s, r = R * s;
        ctx.strokeStyle = e.p.color; ctx.lineWidth = Math.max(3, s * 0.18); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(e.aim) * r * 1.7, y + Math.sin(e.aim) * r * 1.7); ctx.stroke();
        Kit.token(ctx, x, y, r, e.p, e.shield > 0 ? 0.5 + 0.3 * Math.sin(t * 20) : 1);
        for (let i = 0; i < HP; i++) { // health pips
          ctx.fillStyle = i < e.hp ? '#7cf0c5' : '#2a3050';
          ctx.fillRect(x - r + i * ((2 * r) / HP) + 1, y - r - 9, (2 * r) / HP - 2, 4);
        }
      }
      const board = [...list].sort((a, b) => b.score - a.score).map((e) => ({ p: e.p, value: `${e.score}  (${e.kos} KO)`, dim: !alive(e) }));
      Kit.hud(ctx, w, `Arena Blasters · Round ${round}`, board, phase === 'play' ? `${Math.ceil(left)}s left` : '');
      if (phase === 'countdown') Kit.banner(ctx, w, h, String(Math.ceil(timer)), 'Turn your phone sideways. Left thumb moves, right thumb aims; push it far to fire.');
      if (phase === 'results') Kit.banner(ctx, w, h, `${ranked[0]?.p.label ?? '?'} wins round ${round}`, Kit.resultLine(ranked, (e) => ` (${e.kos} KO)`), Kit.NEXT_HINT);
    }

    newRound();
    return {
      update, draw,
      onLeave(p) { fighters.delete(p.id); },
      get ended() { return phase === 'results'; },
      get endText() { return `Round ${round} over. Next round?`; },
      next: newRound,
    };
  },
});
