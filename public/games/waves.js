// Wave Survival: everyone (bots included) is on one team against waves of monsters. Clear a wave to reach the next.
GAMES.push({
  id: 'waves',
  name: 'Wave Survival',
  icon: '🧟',
  controls: 'twin',
  minPlayers: 1,
  desc: 'Team up against waves of monsters. Stand next to a fallen teammate to revive them. How far can you get?',

  create(hub) {
    const AW = 32, AH = 18, R = 0.5, SPEED = 6.5, HP = 5, SHOT_SPEED = 18, SHOT_LIFE = 1, COOLDOWN = 0.2, REVIVE = 1.5;
    // Bot teammates: aim error, delay between shots, rethink interval, whether they revive others and keep their distance well.
    const BOT_AIM_ERR = Kit.skill(hub, [0.3, 0.16, 0.08, 0.03]);
    const BOT_SLOW_FIRE = Kit.skill(hub, [0.4, 0.15, 0.05, 0]);
    const BOT_THINK = Kit.skill(hub, [0.4, 0.25, 0.12, 0.06]);
    const BOT_REVIVE = Kit.skill(hub, [false, true, true, true]);
    const BOT_CAUTION = Kit.skill(hub, [2, 3.5, 5, 6]);
    const KINDS = {
      grunt: { r: 0.45, speed: 3, hp: 2, color: '#ff6b6b', from: 1 },
      runner: { r: 0.35, speed: 5.2, hp: 1, color: '#ffa94d', from: 2 },
      tank: { r: 0.8, speed: 1.8, hp: 8, color: '#b197fc', from: 3 },
      spitter: { r: 0.5, speed: 2.4, hp: 3, color: '#63e6be', from: 4 },
    };
    const heroes = new Map(); // id -> { p, x, y, aim, hp, down, revive, kills, cool, hurt, score }
    let wave = 0, phase, timer, obs, foes, shots, spits, queue, spawnIn, over, best = 0;

    const all = () => Kit.entities(heroes, hub.roster(), () => ({ x: AW / 2, y: AH / 2, aim: 0, hp: HP, down: false, revive: 0, kills: 0, cool: 0, hurt: 0, think: 0, move: { x: 0, y: 0 }, err: 0, fireWait: 0 }));
    const standing = (e) => e.p.connected && !e.down;

    function start(restart) {
      if (restart) { wave = 0; for (const e of heroes.values()) { e.score = 0; e.kills = 0; } }
      obs = Kit.makeObstacles(AW, AH, 4);
      const placed = [];
      for (const e of all()) { Object.assign(e, Kit.freeSpot(AW, AH, obs, placed, 2), { hp: HP, down: false, revive: 0, hurt: 0 }); placed.push(e); }
      nextWave();
    }
    function nextWave() {
      wave++; over = false;
      foes = []; shots = []; spits = [];
      for (const e of all()) { if (e.down) Object.assign(e, { down: false, hp: 3 }); else e.hp = Math.min(HP, e.hp + 2); }
      const team = Math.max(1, all().filter((e) => e.p.connected).length);
      const count = Math.round((4 + wave * 3) * (0.6 + 0.4 * team));
      const kinds = Object.keys(KINDS).filter((k) => wave >= KINDS[k].from);
      queue = Array.from({ length: count }, () => Kit.pick(kinds));
      spawnIn = 1;
      phase = 'countdown'; timer = 3;
      hub.tellAll(`Wave ${wave}: get ready`);
    }

    function spawnFoe(kind) {
      const k = KINDS[kind], side = Math.floor(Math.random() * 4);
      const x = side === 0 ? 0.6 : side === 1 ? AW - 0.6 : Kit.rand(1, AW - 1);
      const y = side === 2 ? 0.6 : side === 3 ? AH - 0.6 : Kit.rand(1, AH - 1);
      const hp = k.hp + Math.floor(wave / 5);
      foes.push({ kind, ...k, x, y, hp, maxHp: hp, think: 0, dir: { x: 0, y: 0 }, cool: Kit.rand(1, 2.5) });
    }

    function nearest(from, list) {
      let best = null, bd = Infinity;
      for (const o of list) { const d = Math.hypot(o.x - from.x, o.y - from.y); if (d < bd) { bd = d; best = o; } }
      return best;
    }

    function heroBot(e, list) {
      const target = nearest(e, foes), danger = foes.filter((f) => Math.hypot(f.x - e.x, f.y - e.y) < BOT_CAUTION);
      const fallen = BOT_REVIVE && !danger.length ? nearest(e, list.filter((o) => o !== e && o.p.connected && o.down)) : null;
      e.target = target; e.err = (Math.random() * 2 - 1) * BOT_AIM_ERR;
      e.move = Kit.bestDir(e, 12, 3, obs, AW, AH, (dx, dy, free) => {
        const step = Math.min(free, 1.5), nx = e.x + dx * step, ny = e.y + dy * step;
        let score = Math.min(free, 3) * 0.4 - Math.hypot(nx - AW / 2, ny - AH / 2) * 0.08; // stay away from the edges
        if (fallen) score -= Math.hypot(nx - fallen.x, ny - fallen.y);
        for (const f of foes) { const d = Math.hypot(f.x - nx, f.y - ny); if (d < BOT_CAUTION) score -= (BOT_CAUTION - d) * 2; }
        for (const s of spits) { const d = Math.hypot(s.x + s.vx * 0.2 - nx, s.y + s.vy * 0.2 - ny); if (d < 1.4) score -= (1.4 - d) * 4; }
        return score + Math.random() * 0.4;
      });
    }

    function hurt(e, n) {
      if (e.hurt > 0 || e.down) return;
      e.hp -= n; e.hurt = 0.8;
      if (e.hp <= 0) { e.down = true; e.revive = 0; hub.tell(e.p.id, 'You are down! A teammate can revive you.'); }
    }

    function update(dt) {
      const list = all();
      if (phase === 'countdown') { timer -= dt; if (timer <= 0) { phase = 'play'; hub.tellAll('Go!'); } return; }
      if (phase !== 'play') return;
      // spawning
      spawnIn -= dt;
      if (queue.length && spawnIn <= 0) { spawnFoe(queue.pop()); spawnIn = Math.max(0.25, 0.9 - wave * 0.05); }
      const up = list.filter(standing);
      // heroes
      for (const e of list) {
        if (!e.p.connected || e.down) continue;
        e.cool -= dt; e.hurt -= dt;
        let mx, my, firing = false;
        if (e.p.bot) {
          e.think -= dt; e.fireWait -= dt;
          if (e.think <= 0) { e.think = BOT_THINK; heroBot(e, list); }
          ({ x: mx, y: my } = e.move);
          const t = e.target && foes.includes(e.target) ? e.target : null;
          if (t) {
            e.aim = Math.atan2(t.y - e.y, t.x - e.x) + e.err;
            if (Math.hypot(t.x - e.x, t.y - e.y) < 15 && Kit.sight(e.x, e.y, t.x, t.y, obs) && e.fireWait <= 0) { firing = true; e.fireWait = BOT_SLOW_FIRE; }
          }
        } else {
          ({ x: mx, y: my } = e.p.input);
          const { x2, y2 } = e.p.input;
          if (Math.hypot(x2, y2) > 0.3) e.aim = Math.atan2(y2, x2);
          else if (Math.hypot(mx, my) > 0.12) e.aim = Math.atan2(my, mx);
          firing = Math.hypot(x2, y2) > 0.6;
        }
        if (Math.hypot(mx, my) < 0.12) { mx = 0; my = 0; }
        Kit.moveCircle(e, mx * SPEED * dt, my * SPEED * dt, R, obs, AW, AH);
        if (firing && e.cool <= 0) {
          e.cool = COOLDOWN;
          const dx = Math.cos(e.aim), dy = Math.sin(e.aim);
          shots.push({ x: e.x + dx * 0.7, y: e.y + dy * 0.7, vx: dx * SHOT_SPEED, vy: dy * SHOT_SPEED, life: SHOT_LIFE, owner: e });
        }
      }
      // reviving: stand next to a fallen teammate
      for (const e of list) {
        if (!e.down || !e.p.connected) continue;
        const helper = up.some((o) => Math.hypot(o.x - e.x, o.y - e.y) < 1.4);
        e.revive = helper ? e.revive + dt : Math.max(0, e.revive - dt);
        if (e.revive >= REVIVE) { Object.assign(e, { down: false, hp: 2, hurt: 1 }); hub.tell(e.p.id, 'Revived!'); }
      }
      // monsters
      for (const f of foes) {
        const t = nearest(f, up);
        f.think -= dt;
        if (t && f.think <= 0) {
          f.think = 0.2 + Math.random() * 0.1;
          const keep = f.kind === 'spitter' ? 6 : 0;
          f.dir = Kit.bestDir(f, 8, 1.5, obs, AW, AH, (dx, dy, free) => {
            const d = Math.hypot(t.x - (f.x + dx), t.y - (f.y + dy));
            return -Math.abs(d - keep) - (free < 0.6 ? 4 : 0);
          }, f.r * 0.6);
        }
        Kit.moveCircle(f, f.dir.x * f.speed * dt, f.dir.y * f.speed * dt, f.r, obs, AW, AH);
        if (f.kind === 'spitter' && t) {
          f.cool -= dt;
          if (f.cool <= 0 && Kit.sight(f.x, f.y, t.x, t.y, obs)) {
            f.cool = 2.2; const a = Math.atan2(t.y - f.y, t.x - f.x);
            spits.push({ x: f.x, y: f.y, vx: Math.cos(a) * 7, vy: Math.sin(a) * 7, life: 2.5 });
          }
        }
        for (const e of up) if (Math.hypot(e.x - f.x, e.y - f.y) < R + f.r) hurt(e, 1);
      }
      for (let i = 0; i < foes.length; i++) for (let j = i + 1; j < foes.length; j++) { // monsters don't stack up
        const a = foes[i], b = foes[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, min = a.r + b.r;
        if (d < min) { const push = (min - d) / 2; a.x -= (dx / d) * push; a.y -= (dy / d) * push; b.x += (dx / d) * push; b.y += (dy / d) * push; }
      }
      // shots
      for (const s of shots) {
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
        if (Kit.solidAt(s.x, s.y, obs, AW, AH)) { s.life = 0; continue; }
        for (const f of foes) {
          if (f.hp <= 0 || Math.hypot(f.x - s.x, f.y - s.y) > f.r + 0.15) continue;
          s.life = 0; f.hp--;
          if (f.hp <= 0) { s.owner.kills++; s.owner.score++; }
          break;
        }
      }
      for (const s of spits) {
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
        if (Kit.solidAt(s.x, s.y, obs, AW, AH)) { s.life = 0; continue; }
        for (const e of up) if (Math.hypot(e.x - s.x, e.y - s.y) < R + 0.2) { hurt(e, 1); s.life = 0; break; }
      }
      foes = foes.filter((f) => f.hp > 0); shots = shots.filter((s) => s.life > 0); spits = spits.filter((s) => s.life > 0);

      if (!list.some(standing)) {
        over = true; phase = 'results'; best = Math.max(best, wave - 1);
        hub.tellAll(`Game over at wave ${wave}`);
      } else if (!queue.length && !foes.length) {
        phase = 'results'; best = Math.max(best, wave);
        hub.tellAll(`Wave ${wave} cleared!`);
      }
    }

    function draw(ctx, w, h) {
      Kit.clear(ctx, w, h);
      const list = all(), v = Kit.fit(w, h, AW, AH), s = v.s, t = performance.now() / 1000;
      Kit.drawArena(ctx, v, AW, AH, obs);
      for (const f of foes) {
        const x = v.ox + f.x * s, y = v.oy + f.y * s;
        ctx.fillStyle = f.color; ctx.shadowColor = f.color; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(x, y, f.r * s, 0, Kit.TAU); ctx.fill(); ctx.shadowBlur = 0;
        ctx.fillStyle = '#0d0f1c'; // angry eyes
        ctx.beginPath(); ctx.arc(x - f.r * s * 0.35, y - f.r * s * 0.15, f.r * s * 0.16, 0, Kit.TAU); ctx.arc(x + f.r * s * 0.35, y - f.r * s * 0.15, f.r * s * 0.16, 0, Kit.TAU); ctx.fill();
        if (f.maxHp > 2) { ctx.fillStyle = '#2a3050'; ctx.fillRect(x - f.r * s, y - f.r * s - 8, 2 * f.r * s, 4); ctx.fillStyle = f.color; ctx.fillRect(x - f.r * s, y - f.r * s - 8, (2 * f.r * s * f.hp) / f.maxHp, 4); }
      }
      for (const b of spits) { ctx.fillStyle = '#63e6be'; ctx.beginPath(); ctx.arc(v.ox + b.x * s, v.oy + b.y * s, 0.22 * s, 0, Kit.TAU); ctx.fill(); }
      for (const b of shots) { ctx.fillStyle = b.owner.p.color; ctx.beginPath(); ctx.arc(v.ox + b.x * s, v.oy + b.y * s, Math.max(2.5, 0.13 * s), 0, Kit.TAU); ctx.fill(); }
      for (const e of list) {
        if (!e.p.connected) continue;
        const x = v.ox + e.x * s, y = v.oy + e.y * s, r = R * s;
        if (e.down) {
          Kit.token(ctx, x, y, r, e.p, 0.35);
          ctx.strokeStyle = '#7cf0c5'; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(x, y, r + 6, -Math.PI / 2, -Math.PI / 2 + Kit.TAU * (e.revive / REVIVE)); ctx.stroke();
          ctx.fillStyle = '#ff5d73'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('HELP!', x, y - r - 12);
          continue;
        }
        ctx.strokeStyle = e.p.color; ctx.lineWidth = Math.max(3, s * 0.18); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(e.aim) * r * 1.7, y + Math.sin(e.aim) * r * 1.7); ctx.stroke();
        Kit.token(ctx, x, y, r, e.p, e.hurt > 0 ? 0.5 + 0.4 * Math.sin(t * 30) : 1);
        for (let i = 0; i < HP; i++) { ctx.fillStyle = i < e.hp ? '#7cf0c5' : '#2a3050'; ctx.fillRect(x - r + i * ((2 * r) / HP) + 1, y - r - 9, (2 * r) / HP - 2, 4); }
      }
      const board = [...list].sort((a, b) => b.kills - a.kills).map((e) => ({ p: e.p, value: `${e.kills} kills`, dim: !standing(e) }));
      Kit.hud(ctx, w, `Wave Survival · Wave ${wave}`, board, phase === 'play' ? `${foes.length + queue.length} monsters left` : '');
      if (phase === 'countdown') Kit.banner(ctx, w, h, `Wave ${wave}`, wave === 1 ? 'Turn your phone sideways. Left thumb moves, right thumb aims; push it far to fire.' : `Starting in ${Math.ceil(timer)}…`);
      if (phase === 'results') {
        if (over) Kit.banner(ctx, w, h, 'Game over', `Your team reached wave ${wave}. Best: wave ${Math.max(best, 1)}. Next starts again from wave 1.`, Kit.NEXT_HINT);
        else Kit.banner(ctx, w, h, `Wave ${wave} cleared!`, 'Fallen teammates are back, and everyone heals a little.', Kit.NEXT_HINT);
      }
    }

    start(true);
    return {
      update, draw,
      onLeave(p) { heroes.delete(p.id); },
      get ended() { return phase === 'results'; },
      get endText() { return over ? `Game over at wave ${wave}. Try again?` : `Wave ${wave} cleared. Next wave?`; },
      next() { if (over) start(true); else nextWave(); },
    };
  },
});
