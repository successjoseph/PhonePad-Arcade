// Tiny static server for the mockups folder. Edit pad.html and reload the page: nothing is cached.
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.env.PORT || 3020, DIR = __dirname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/pad.html';
  const file = path.join(DIR, path.normalize(p));
  if (!file.startsWith(DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, () => console.log('Mockups on http://localhost:' + PORT));
