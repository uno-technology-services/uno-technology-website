'use strict';
/* Tiny static file server for browser tests. Serves the repo root over
   127.0.0.1 on an ephemeral port, with an in-memory override map so a
   test can point assets/config.js at its temp API server without
   touching the working tree. Local only: no external fetches. */
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.ttf': 'font/ttf', '.apk': 'application/vnd.android.package-archive'
};

function start(root, overrides) {
  const base = path.resolve(root);
  const map = overrides || {};
  const srv = http.createServer((req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (Object.prototype.hasOwnProperty.call(map, p)) {
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
        return res.end(map[p]);
      }
      if (p.endsWith('/')) p += 'index.html';
      const file = path.normalize(path.join(base, p));
      if (file !== base && !file.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(data);
      });
    } catch (e) { res.writeHead(500); res.end(); }
  });
  return new Promise((resolve, reject) => {
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => resolve({
      port: srv.address().port,
      url: 'http://127.0.0.1:' + srv.address().port,
      close: () => new Promise((r) => srv.close(r))
    }));
  });
}

module.exports = { start };
