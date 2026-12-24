// Islemates online: sign-in, pairing a phone with a screen, and saving the island. Used by go.html, join.html, index.html and pad.html.
// Without a Supabase project in config.js nothing here runs, and the game works as before through server.js.
(() => {
  const cfg = window.ISLE_CONFIG || {};
  const enabled = !!(cfg.url && cfg.anonKey);
  const qs = new URLSearchParams(location.search);
  const read = (k) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && (!v.exp || v.exp > Date.now()) ? v : null; } catch { return null; } };
  const write = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch {} };
  const num = (v) => (Number.isFinite(Number(v)) ? Math.max(-1, Math.min(1, Number(v))) : 0);
  const within = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));

  // ---- Supabase ----
  let sbp = null;
  const sb = () => (sbp ||= import('https://esm.sh/@supabase/supabase-js@2').then((m) => m.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true }, realtime: { params: { eventsPerSecond: 30 } } })));
  async function rpc(name, args) {
    const { data, error } = await (await sb()).rpc(name, args || {});
    if (error) throw new Error(String(error.message || error).replace(/^save refused: /, ''));
    return data;
  }

  // ---- Which way this page talks ----
  // solo: game and pad on one phone; cloud: a paired screen or phone; null: the local server as before
  function mode(role) {
    if (qs.has('solo')) return 'solo';
    if (!enabled) return null;
    return read(role === 'game' ? 'isle.screen' : 'isle.pair') ? 'cloud' : null;
  }

  // ---- Accounts ----
  const auth = {
    async user() { if (!enabled) return null; const { data } = await (await sb()).auth.getUser(); return data?.user || null; },
    async signInGoogle(next) { write('isle.next', { to: next || '/start', exp: Date.now() + 600000 }); const { error } = await (await sb()).auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/auth' } }); if (error) throw new Error(error.message); },
    // After signing in, carry on to the page the person was heading for.
    async resume() { const n = read('isle.next'); if (!n || !(await auth.user())) return false; write('isle.next', null); location.replace(n.to); return true; },
    async signUp(email, password, name) { const { data, error } = await (await sb()).auth.signUp({ email, password, options: { data: { name } } }); if (error) throw new Error(error.message); return data; },
    async signIn(email, password) { const { data, error } = await (await sb()).auth.signInWithPassword({ email, password }); if (error) throw new Error(error.message); const p = await rpc('my_profile'); write('isle.me', { uid: data.user.id, name: p?.name || 'Player' }); return data; },
    async signOut() { write('isle.pair', null); write('isle.me', null); if (enabled) { try { await rpc('close_my_pairings'); } catch {} await (await sb()).auth.signOut(); } },
    profile: () => rpc('my_profile'),
  };

  // ---- Pairing ----
  const pair = {
    start: async () => { const r = await rpc('create_pairing'); return { code: r.code, secret: r.secret, exp: Date.parse(r.expires_at) }; },
    // The screen waits here until a phone types its code. Resolves with the player's name.
    async wait(secret, onTick, code) {
      for (;;) {
        const s = await rpc('pairing_status', { p_secret: secret });
        if (s.state === 'claimed') { write('isle.screen', { secret, code, name: s.name, exp: Date.parse(s.expires_at) }); return s.name; }
        if (s.state === 'expired') throw new Error('expired');
        onTick?.(); await new Promise((r) => setTimeout(r, 2000));
      }
    },
    async claim(code) { const r = await rpc('claim_pairing', { p_code: code }); write('isle.pair', { secret: r.secret, name: r.name, uid: r.uid, exp: Date.parse(r.expires_at) }); return r; },
    async end() { const s = read('isle.screen'); write('isle.screen', null); if (s) try { await rpc('pairing_close', { p_secret: s.secret }); } catch {} },
    joinUrl: (code) => `${location.origin}/play?code=${code}`,
  };

  // ---- Messages between a screen and a pad. These look like the sockets server.js gives. ----
  const fake = () => {
    const s = { readyState: 0, onopen: null, onmessage: null, onclose: null, send() {}, close() { s.readyState = 3; s.onclose?.(); }, emit(o) { s.onmessage?.({ data: JSON.stringify(o) }); } };
    s.open = () => { s.readyState = 1; s.onopen?.(); };
    return s;
  };
  // transport: { send(kind, payload), on(kind, cb), start(cb) }; kind is 'pad' (pad to screen) or 'game' (screen to pad)
  function gameSocket(tr) {
    const s = fake(), seen = new Map();
    const drop = (id) => { if (seen.delete(id)) s.emit({ t: 'leave', id }); };
    tr.on('pad', (p) => {
      const id = String(p?.id || '').slice(0, 40), m = p?.m; if (!id || !m) return;
      if (m.t === 'hello' && seen.has(id)) drop(id); // a phone that reloaded: introduce it to the game again
      if (!seen.has(id)) { seen.set(id, 0); s.emit({ t: 'join', id, gw: false, name: String(m.name || 'Player').slice(0, 12), acct: id }); }
      seen.set(id, Date.now());
      if (m.t === 'in') s.emit({ t: 'in', id, x: num(m.x), y: num(m.y), x2: num(m.x2), y2: num(m.y2) });
      else if (m.t === 'btn' && /^[a-z0-9:_]{1,24}$/.test(m.b)) s.emit({ t: 'btn', id, b: m.b });
      else if (m.t === 'view') s.emit({ t: 'view', id, x: within(m.x, 0, 512), y: within(m.y, 0, 512), z: within(m.z, 8, 400) });
      else if (m.t === 'signout') drop(id);
      else if (m.t === 'rename') s.emit({ t: 'rename', id, name: String(m.name || '').slice(0, 12) });
    });
    const timer = setInterval(() => { for (const [id, at] of seen) if (Date.now() - at > 7000) drop(id); }, 2000);
    s.send = (str) => {
      const o = JSON.parse(str);
      if (o.t === 'to') tr.send('game', { id: o.id, msg: o.msg });
      else if (o.t === 'kick') { tr.send('game', { id: o.id, msg: { t: 'auth', need: true, note: 'The host removed you' } }); drop(o.id); }
      else if (o.t === 'accounts') s.emit({ t: 'accounts', list: [] });
    };
    const close = s.close; s.close = () => { clearInterval(timer); close(); };
    tr.start(() => s.open());
    return s;
  }
  function padSocket(tr, id, name) {
    const s = fake(); let pend = null, lastAt = 0, timer = null;
    tr.on('game', (p) => { if (p?.id === id && p.msg) s.emit(p.msg); });
    const push = (m) => tr.send('pad', { id, m: { ...m, name } });
    s.send = (str) => {
      const m = JSON.parse(str);
      if (m.t === 'in') { // about 25 a second; a stick let go is sent at once
        const still = !m.x && !m.y && !m.x2 && !m.y2, now = Date.now();
        if (still || now - lastAt > 40) { clearTimeout(timer); pend = null; lastAt = now; push(m); }
        else { pend = m; clearTimeout(timer); timer = setTimeout(() => { if (pend) { lastAt = Date.now(); push(pend); pend = null; } }, 40); }
      } else if (m.t === 'padcfg') { write('isle.padcfg', m.cfg || null); if (enabled && mode('pad') === 'cloud') rpc('save_pad_cfg', { p_cfg: m.cfg || null }).catch(() => {}); }
      else if (m.t === 'signout') { push(m); auth.signOut().then(() => { location.href = '/auth'; }); }
      else if (m.t === 'rename') { // the account's display name, kept in the profile
        rpc('set_my_name', { p_name: m.name }).then((r) => {
          name = r.name;
          const me = read('isle.me'), pr = read('isle.pair');
          if (me) write('isle.me', { ...me, name }); if (pr) write('isle.pair', { ...pr, name });
          push({ t: 'rename', name }); s.emit({ t: 'named', name });
        }).catch((e) => s.emit({ t: 'named', err: String(e.message || e).replace(/^.*?:\s*/, '') }));
      }
      else push(m);
    };
    tr.start(async () => {
      s.open();
      s.emit({ t: 'auth', ok: true, name });
      let cfgSaved = read('isle.padcfg');
      if (enabled && mode('pad') === 'cloud') { try { cfgSaved = (await auth.profile())?.pad_cfg || cfgSaved; } catch {} }
      if (cfgSaved) s.emit({ t: 'padcfg', cfg: cfgSaved });
      push({ t: 'hello' });
    });
    return s;
  }

  // The online channel: both sides join one room named by the secret.
  function channel(secret) {
    let ch = null; const subs = [];
    return {
      on(kind, cb) { subs.push([kind, cb]); },
      send(kind, payload) { ch?.send({ type: 'broadcast', event: kind, payload }); },
      async start(ready) {
        const c = await sb(); ch = c.channel('isle:' + secret, { config: { broadcast: { self: false } } });
        for (const [kind, cb] of subs) ch.on('broadcast', { event: kind }, ({ payload }) => cb(payload));
        let started = false;
        ch.subscribe((st) => { if (st === 'SUBSCRIBED' && !started) { started = true; ready(); } });
      },
    };
  }
  // Game and pad on the same phone: the pad lives in an iframe over the game.
  function loop(side) {
    const subs = [];
    window.addEventListener('message', (ev) => {
      if (ev.origin !== location.origin || !ev.data?.isle) return;
      if (side === 'game' && ev.source !== Isle.frame?.contentWindow) return;
      for (const [kind, cb] of subs) if (ev.data.isle === kind) cb(ev.data.payload);
    });
    return {
      on(kind, cb) { subs.push([kind, cb]); },
      send(kind, payload) { (side === 'game' ? Isle.frame?.contentWindow : parent)?.postMessage({ isle: kind, payload }, location.origin); },
      start(ready) { setTimeout(ready, 0); },
    };
  }

  // ---- A tiny store for worlds kept on this device ----
  const idb = (() => {
    const open = () => new Promise((res, rej) => { const r = indexedDB.open('islemates', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error); }); };
    return { get: (k) => tx('readonly', (s) => s.get(k)).catch(() => null), set: (k, v) => tx('readwrite', (s) => s.put(v, k)).catch(() => {}) };
  })();

  // ---- Where the island is kept ----
  let lastWarn = 0;
  function store(role = 'game') {
    const m = mode(role); if (!m) return null;
    const screen = read('isle.screen');
    const warn = (e) => { if (Date.now() - lastWarn > 300000) { lastWarn = Date.now(); console.warn('Cloud save:', e.message); window.dispatchEvent(new CustomEvent('isle-save-refused', { detail: e.message })); } throw e; };
    if (m === 'cloud') return {
      async load() { const w = await rpc('pairing_world', { p_secret: screen.secret }); return w?.snapshot || {}; },
      async save(text) { idb.set('copy:' + screen.secret.slice(0, 8), text); try { await rpc('pairing_save', { p_secret: screen.secret, p_snapshot: JSON.parse(text) }); } catch (e) { warn(e); } },
      flush(text) { idb.set('copy:' + screen.secret.slice(0, 8), text); },
    };
    const signed = enabled ? auth.user().then((u) => !!u).catch(() => false) : Promise.resolve(false);
    return { // solo: the signed-in island, or one kept on this device
      async load() {
        if (await signed) { try { const w = await rpc('my_world'); if (w?.snapshot) return w.snapshot; } catch {} }
        const local = await idb.get('solo'); try { return local ? JSON.parse(local) : {}; } catch { return {}; }
      },
      async save(text) {
        await idb.set('solo', text);
        if (await signed) { try { await rpc('save_my_world', { p_snapshot: JSON.parse(text) }); } catch (e) { warn(e); } }
      },
      flush(text) { idb.set('solo', text); },
    };
  }

  function mountSolo() { // the controller sits over the game on the same phone
    const f = document.createElement('iframe');
    f.src = '/pad.html?solo=1' + (qs.has('kb') ? '&kb=1' : ''); f.id = 'soloPad'; f.allow = 'fullscreen';
    f.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:50;background:transparent';
    f.onload = () => f.contentWindow?.focus(); addEventListener('focus', () => f.contentWindow?.focus()); // keys go to the controller
    document.body.appendChild(f); Isle.frame = f; return f;
  }

  const Isle = {
    enabled, mode, auth, pair, store, mountSolo, frame: null, _test: { gameSocket, padSocket },
    gameSocket() { const m = mode('game'); return gameSocket(m === 'solo' ? loop('game') : channel(read('isle.screen').secret)); },
    me: () => read('isle.me'),
    padSocket() { // a player is the same character on every screen: their account id
      const m = mode('pad'), me = read('isle.me'), pr = read('isle.pair');
      const id = m === 'cloud' ? (pr.uid || me?.uid) : (me?.uid || 'solo'), name = m === 'cloud' ? pr.name : (me?.name || 'Me');
      return padSocket(m === 'solo' ? loop('pad') : channel(pr.secret), id, name);
    },
    screenName: () => read('isle.screen')?.name || '',
    screenCode: () => read('isle.screen')?.code || '',
  };
  if (qs.has('solo') && window.parent !== window) document.documentElement.classList.add('solo');
  window.Isle = Isle;
})();
