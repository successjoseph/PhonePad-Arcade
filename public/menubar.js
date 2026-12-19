// One menu bar for everything. Give it a tree of {id, kids?}; a type (with kids) opens another bar above the current one.
// Normal items menu, build menu, and any future activity menu are all just a different tree.
//   const m = MenuBar({ items, cur: 'axe', onPick: (id) => ... });
//   m.render([{ row, up, cls }, ...])   // draws into every host (phone, laptop screen)
//   m.tap(id)  m.next(±1)  m.back()
(function () {
  window.MenuBar = function ({ items, cur, onPick, onChange, remote, onTap, onBack }) { // remote: the game owns the state; taps are sent on and sync() redraws
    let stack = []; // ids of the types that are open, outermost first
    const hosts = [];
    const find = (id, list = items) => { for (const it of list) { if (it.id === id) return it; const f = it.kids && find(id, it.kids); if (f) return f; } return null; };
    const leaves = (list = items) => list.flatMap((it) => (it.kids ? leaves(it.kids) : [it]));
    const depthOf = (id, list = items, d = 0) => { for (const it of list) { if (it.id === id) return d; const r = it.kids && depthOf(id, it.kids, d + 1); if (r !== null && r !== undefined) return r; } return null; };
    const holds = (it, id) => it.kids && it.kids.some((k) => k.id === id || holds(k, id));
    const api = {
      sync(list, c, open) { items = list; cur = c; stack = open || []; api.draw(); },
      get cur() { return cur; },
      get open() { return stack.length > 0; },
      set(id) { cur = id; stack = []; api.draw(); },
      tap(id) {
        if (remote) return onTap && onTap(id);
        const it = find(id); if (!it) return;
        if (it.kids) { const i = stack.indexOf(id); stack = i >= 0 ? stack.slice(0, i) : stack.slice(0, depthOf(id)).concat(id); } // opening one closes its neighbour
        else { cur = id; stack = []; onPick && onPick(id); }
        api.draw(); onChange && onChange();
      },
      next(d) { const l = leaves(), i = Math.max(0, l.findIndex((x) => x.id === cur)); cur = l[(i + d + l.length) % l.length].id; onPick && onPick(cur); api.draw(); onChange && onChange(); },
      back() { if (remote) return onBack && onBack(); if (!stack.length) return false; stack.pop(); api.draw(); onChange && onChange(); return true; },
      attach(h) { hosts.push(h); api.draw(); },
      draw() {
        for (const h of hosts) {
          const rows = [items, ...stack.map((id) => find(id).kids)];
          h.row.innerHTML = ''; h.up.innerHTML = '';
          rows.forEach((list, depth) => {
            const bar = document.createElement('div'); bar.className = 'mbar';
            for (const it of list) {
              const cell = document.createElement('div');
              cell.className = h.cls + (it.kids ? ' kids' : '') + (it.id === cur ? ' sel' : '') + (stack[depth] === it.id ? ' open' : '') + (holds(it, cur) ? ' has' : '');
              if (it.e) { cell.textContent = it.e; cell.style.fontSize = 'calc(var(--slot, 40px) * .55)'; } else cell.appendChild(Icons.img(it.icon || it.id));
              if (h.live) cell.onclick = () => api.tap(it.id);
              bar.appendChild(cell);
            }
            (depth === 0 ? h.row : h.up).appendChild(bar);
          });
          const sel = h.row.querySelector('.sel'); if (sel && h.row.scrollWidth > h.row.clientWidth) h.row.scrollLeft = sel.offsetLeft - (h.row.clientWidth - sel.offsetWidth) / 2; // keep the held item in view
        }
      },
    };
    return api;
  };
})();
