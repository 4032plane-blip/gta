#!/usr/bin/env node
// Tiny static server: node tools/serve.mjs [port]. Listens on the LAN so a phone can open it.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), port = +(process.argv[2] || 8080);
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.png': 'image/png', '.css': 'text/css' };
http.createServer((q, r) => {
  let p; try { p = path.join(root, decodeURIComponent(q.url.split('?')[0])); } catch { r.writeHead(400).end(); return; }
  if (p !== root && !p.startsWith(root + path.sep)) { r.writeHead(403).end(); return; }
  if (p === root || p.endsWith(path.sep)) p = path.join(p, 'index.html');
  fs.stat(p, (e, s) => {
    if (e || !s.isFile()) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream', 'content-length': s.size, 'cache-control': 'no-cache' }); fs.createReadStream(p).pipe(r);
  });
}).listen(port, () => console.log(`http://localhost:${port}`));
