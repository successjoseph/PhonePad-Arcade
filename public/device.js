// Which kind of screen is this? 'tv', 'pc' (a laptop or desktop) or 'play' (a phone or tablet). A choice made by hand wins.
window.Device = {
  kinds: { tv: 'TV', pc: 'computer', play: 'phone or tablet' },
  detect() {
    try { const k = localStorage.getItem('isle.device'); if (k in Device.kinds) return k; } catch {}
    const ua = navigator.userAgent || '';
    if (/SMART-TV|SmartTV|Tizen|Web0S|WebOS|HbbTV|AppleTV|Android TV|GoogleTV|AFT[A-Z]|BRAVIA|CrKey|Roku|VIDAA|NetCast|Hisense|PlayStation|Xbox/i.test(ua)) return 'tv';
    const touchOnly = matchMedia('(pointer: coarse)').matches && !matchMedia('(hover: hover)').matches;
    if (touchOnly || /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua))) return 'play';
    return 'pc';
  },
  set(k) { try { localStorage.setItem('isle.device', k); } catch {} },
};
