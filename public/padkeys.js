// Keyboard, mouse and gamepad for the pad page: they drive the same controls the phone's touch circles do.
// Loaded by pad.html after its own script, so it can use the pad's `send`, `J`, `move3`, `yaw`, `pitch`, `stepBar` and `inMenu`.
(() => {
  const held = new Set(), hasPad = () => [...(navigator.getGamepads?.() || [])].some((x) => x && x.connected);
  const play = () => kind === 'tpp' && !inMenu();
  const btn = (b) => send({ t: 'btn', b });
  const BTN = { KeyF: 'fly', KeyI: 'bag', Tab: 'bag', KeyB: 'design', KeyC: 'clan', KeyM: 'map' };
  let using = false;
  const use = (on) => { if (on === using) return; using = on; if (J.mode) { if (on) btn('enter'); } else btn(on ? 'usedown' : 'useup'); };
  const back = () => { if (J.mode) btn('exit'); else if (J.menuOpen) btn('mback'); else if (J.secondary?.id) btn(J.secondary.id); };

  function steer() { // WASD and the arrows move you while you play
    if (!held.size && hasPad()) return; // the gamepad is steering
    if (!play()) { move3.x = move3.y = 0; return; }
    const k = (c) => (held.has(c) ? 1 : 0);
    move3.x = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'); move3.y = k('KeyS') + k('ArrowDown') - k('KeyW') - k('ArrowUp');
    const m = Math.hypot(move3.x, move3.y); if (m > 1) { move3.x /= m; move3.y /= m; }
  }
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    const c = e.code;
    if (BTN[c] || c === 'Space' || c.startsWith('Arrow') || c === 'Enter' || c === 'Escape') e.preventDefault();
    if (e.repeat && !c.startsWith('Arrow')) return;
    held.add(c);
    if (BTN[c]) return btn(BTN[c]);
    if (c === 'Space') return use(true);
    if (c === 'KeyQ' || c === 'BracketLeft') return stepBar(-1);
    if (c === 'KeyE' || c === 'BracketRight') return stepBar(1);
    if (c === 'Escape') return back();
    if (c === 'Enter') { if (J.mode) return btn('enter'); btn('usedown'); return void setTimeout(() => btn('useup'), 80); }
    if (inMenu() || kind === 'menu' || kind === 'next') { const d = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' }[c]; if (d) return btn(d); }
    if (/^Digit[1-9]$/.test(c)) return btn('s' + (+c.slice(5) - 1));
  });
  addEventListener('keyup', (e) => { held.delete(e.code); if (e.code === 'Space') use(false); });
  addEventListener('blur', () => { held.clear(); use(false); });

  // Mouse: click once to capture it, then it looks around; left click uses, right click is B, the wheel changes what you hold.
  const locked = () => document.pointerLockElement === document.body;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.target.closest('button, input, #bag, #acctBox')) return;
    if (play() && !locked()) { document.body.requestPointerLock?.(); return; }
    if (e.button === 2) back(); else if (e.button === 0) use(true);
  });
  document.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse' && e.button === 0) use(false); });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('mousemove', (e) => {
    if (!locked() || !play()) return;
    yaw += e.movementX * 0.0035; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); pitch = Math.max(-1, Math.min(1, pitch + e.movementY * 0.003));
  });
  document.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > 4) stepBar(e.deltaY > 0 ? 1 : -1); }, { passive: true });

  // Gamepad: left stick moves, right stick looks, A uses, B backs out, X bag, Y build, bumpers change what you hold, D-pad moves in menus.
  const prev = [];
  const PAD = { 2: 'bag', 3: 'design', 8: 'map', 9: 'clan', 10: 'fly' };
  (function poll() {
    const g = [...(navigator.getGamepads?.() || [])].find((x) => x && x.connected);
    if (g) {
      const dz = (v) => (Math.abs(v) < 0.2 ? 0 : v);
      if (play()) { move3.x = dz(g.axes[0] || 0); move3.y = dz(g.axes[1] || 0); }
      if (play()) { yaw += dz(g.axes[2] || 0) * 0.05; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); pitch = Math.max(-1, Math.min(1, pitch + dz(g.axes[3] || 0) * 0.04)); }
      const down = (i) => !!g.buttons[i]?.pressed, edge = (i) => down(i) && !prev[i];
      if (edge(0)) { if (J.mode) btn('enter'); else btn('usedown'); }
      if (!down(0) && prev[0] && !J.mode) btn('useup');
      if (edge(1)) back();
      for (const [i, b] of Object.entries(PAD)) if (edge(+i)) btn(b);
      if (edge(4)) stepBar(-1); if (edge(5)) stepBar(1);
      for (const [i, d] of [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']]) if (edge(i)) btn(d);
      for (let i = 0; i < g.buttons.length; i++) prev[i] = down(i);
    }
    requestAnimationFrame(poll);
  })();
  setInterval(steer, 16);
})();
