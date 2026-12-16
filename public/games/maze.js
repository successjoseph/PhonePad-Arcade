// Maze Race: a new random maze every round. First to the exit scores most.
GAMES.push({
  id: 'maze',
  name: 'Maze Race',
  icon: '🏁',
  controls: 'stick',
  minPlayers: 1,
  desc: 'A new random maze every round. Race to the exit; first, second and third score points.',

  create(hub) {
    const SPEED = 6, R = 0.3, HUD = Kit.HUD;
    // Bots: top speed, chance of a wrong turn at a junction, and how long they take to set off.
    const BOT_SPEED = Kit.skill(hub, [0.6, 0.75, 0.88, 0.97]);
    const BOT_MISTAKE = Kit.skill(hub, [0.5, 0.25, 0.08, 0]);
    const BOT_DELAY = Kit.skill(hub, [1.2, 0.7, 0.35, 0.1]);
    const racers = new Map(); // id -> { p, x, y, place, score, ... }
    let round = 0, phase, timer, endIn, finished, m, exit, field, mazeImg = null, tileSize = 0;

    const reset = (r) => Object.assign(r, { x: 1.5, y: 1.5, place: 0, goal: null, prev: null, lost: 0, wait: BOT_DELAY * Kit.rand(0.7, 1.3) });
    const all = () => Kit.entities(racers, hub.roster(), () => reset({}));

    function newRound() {
      round++;
      const cols = Math.min(10 + round * 2, 26);
      const rows = Math.max(6, Math.round((cols * (innerHeight - HUD - 40)) / (innerWidth - 40)));
      m = Kit.maze(cols, rows);
      exit = { x: m.W - 2, y: m.H - 2 };
      field = Kit.distField(m, exit.x, exit.y);
      mazeImg = null; finished = []; endIn = 0;
      for (const r of racers.values()) reset(r);
      phase = 'countdown'; timer = 3;
      hub.tellAll(`Round ${round}: get ready`);
    }

    // Bots walk tile to tile towards the exit; sometimes they take a wrong turn and wander for a bit.
    function botInput(r) {
      if (r.wait > 0) return { x: 0, y: 0 };
      if (!r.goal || Math.hypot(r.goal.x + 0.5 - r.x, r.goal.y + 0.5 - r.y) < 0.15) {
        const here = r.goal || { x: Math.floor(r.x), y: Math.floor(r.y) };
        const opts = Kit.openNeighbours(m, here.x, here.y);
        const notBack = opts.filter((t) => !(r.prev && t.x === r.prev.x && t.y === r.prev.y));
        if (!r.lost && opts.length >= 3 && Math.random() < BOT_MISTAKE) r.lost = 3 + Math.floor(Math.random() * 6);
        let next;
        if (r.lost > 0) { r.lost--; next = Kit.pick(notBack.length ? notBack : opts); }
        else next = Kit.downhill(m, field, here.x, here.y);
        r.prev = here; r.goal = next;
      }
      return Kit.towardTile(r, r.goal, BOT_SPEED);
    }

    function update(dt) {
      const list = all();
      if (phase === 'countdown') { timer -= dt; if (timer <= 0) { phase = 'race'; hub.tellAll('Go!'); } return; }
      if (phase !== 'race') return;
      for (const r of list) {
        if (!r.p.connected || r.place) continue;
        let input = r.p.input;
        if (r.p.bot) { r.wait -= dt; input = botInput(r); }
        Kit.gridMove(m, r, input.x, input.y, SPEED * dt, R);
        if (Math.floor(r.x) === exit.x && Math.floor(r.y) === exit.y) {
          finished.push(r);
          r.place = finished.length;
          r.score += Kit.POINTS[r.place - 1] || 0;
          hub.tell(r.p.id, `You finished ${Kit.ordinal(r.place)}!`);
          if (r.place === 1) endIn = 15;
        }
      }
      if (finished.length) endIn -= dt;
      const stillRacing = list.some((r) => r.p.connected && !r.place);
      if (finished.length && (!stillRacing || endIn <= 0)) {
        phase = 'results';
        hub.tellAll(`Round ${round} over`);
      }
    }

    function draw(ctx, w, h) {
      Kit.clear(ctx, w, h);
      const list = all();
      const tile = Math.floor(Math.min((w - 40) / m.W, (h - HUD - 20) / m.H));
      const ox = Math.floor((w - m.W * tile) / 2), oy = HUD + Math.floor((h - HUD - 10 - m.H * tile) / 2);
      if (!mazeImg || tileSize !== tile) {
        tileSize = tile; mazeImg = Kit.renderMaze(m, tile);
        const g = mazeImg.getContext('2d');
        g.fillStyle = 'rgba(124,240,197,.15)'; g.fillRect(tile, tile, tile, tile); // start
        const n = 4, s = tile / n; // chequered finish
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(exit.x * tile + i * s, exit.y * tile + j * s, s, s);
        }
      }
      ctx.drawImage(mazeImg, ox, oy, m.W * tile, m.H * tile);
      const t = performance.now() / 1000;
      ctx.save(); ctx.globalAlpha = 0.4 + 0.3 * Math.sin(t * 4); ctx.strokeStyle = '#7cf0c5'; ctx.lineWidth = 3;
      ctx.strokeRect(ox + exit.x * tile - 2, oy + exit.y * tile - 2, tile + 4, tile + 4); ctx.restore();

      for (const r of list) Kit.token(ctx, ox + r.x * tile, oy + r.y * tile, tile * 0.38, r.p, r.p.connected ? (r.place ? 0.45 : 1) : 0.25);

      const board = [...list].sort((a, b) => b.score - a.score).map((r) => ({ p: r.p, value: r.score, dim: !r.p.connected }));
      Kit.hud(ctx, w, `Maze Race · Round ${round}`, board, phase === 'race' && finished.length ? `Round ends in ${Math.max(0, Math.ceil(endIn))}s` : '');

      if (phase === 'countdown') Kit.banner(ctx, w, h, String(Math.ceil(timer)), 'Steer with your phone. Reach the chequered square.');
      if (phase === 'results') Kit.banner(ctx, w, h, `Round ${round} results`, Kit.resultLine(finished), Kit.NEXT_HINT);
    }

    newRound();
    return {
      update, draw,
      onLeave(p) { racers.delete(p.id); },
      get ended() { return phase === 'results'; },
      get endText() { return `Round ${round} over. Next round?`; },
      next: newRound,
    };
  },
});
