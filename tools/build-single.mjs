// Packs the whole game into one HTML file that opens without a server.
// usage: node tools/build-single.mjs out.html      (needs esbuild: npm i --no-save esbuild, or set ESBUILD to its folder)
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.resolve(process.argv[2] || 'port-verity.html');
const esbuild = createRequire(import.meta.url)(process.env.ESBUILD || 'esbuild'), BASE = 'https://game.invalid/';
const three = { name: 'three', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: path.join(root, 'vendor/three/three.module.js') })); b.onResolve({ filter: /^three\/addons\// }, a => ({ path: path.join(root, 'vendor/three/addons', a.path.slice(13)) })); } };
const r = await esbuild.build({ entryPoints: [path.join(root, 'src/main.js')], bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8', define: { 'import.meta.url': JSON.stringify(BASE + 'src/main.js') }, plugins: [three] });
const files = fs.readdirSync(path.join(root, 'assets')).filter(f => fs.statSync(path.join(root, 'assets', f)).isFile()).map(f => 'assets/' + f);
for (const d of ['draco', 'basis']) for (const f of fs.readdirSync(path.join(root, 'vendor/three/addons/libs', d))) files.push(`vendor/three/addons/libs/${d}/${f}`);
const T = { png: 'image/png', webp: 'image/webp', json: 'application/json', js: 'text/javascript', wasm: 'application/wasm' };
const data = files.map(f => `<script type="text/plain" data-f="${f}" data-t="${T[f.split('.').pop()] || 'application/octet-stream'}">${fs.readFileSync(path.join(root, f)).toString('base64')}</script>`).join('\n');
// Serves the embedded files to fetch() and to image elements.
const shim = `{ const B = ${JSON.stringify(BASE)}, urls = new Map(), find = u => { u = String(u?.url ?? u); return u.startsWith(B) ? document.querySelector('script[data-f="' + u.slice(B.length) + '"]') : null; };
const bytes = e => { const s = atob(e.textContent), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }, real = window.fetch.bind(window);
window.fetch = async (u, o) => { const e = find(u); if (!e) return String(u?.url ?? u).startsWith(B) ? new Response('', { status: 404 }) : real(u, o); const a = bytes(e); return new Response(a, { headers: { 'content-type': e.dataset.t, 'content-length': a.length } }); };
const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src'); Object.defineProperty(HTMLImageElement.prototype, 'src', { ...d, set(u) { const e = find(u); if (e && !urls.has(e)) urls.set(e, URL.createObjectURL(new Blob([bytes(e)], { type: e.dataset.t }))); d.set.call(this, e ? urls.get(e) : u); } }); }`;
let h = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); const put = (a, b) => { if (!h.includes(a)) throw new Error('index.html changed, missing ' + a); h = h.replace(a, () => b); };
put('<link rel="stylesheet" href="style.css">', '<style>\n' + fs.readFileSync(path.join(root, 'style.css'), 'utf8') + '</style>'); put('<link rel="modulepreload" href="src/main.js">\n', ''); h = h.replace(/<script type="importmap">.*?<\/script>\n/s, '');
put('<script type="module" src="src/main.js"></script>', ''); h = h.replace('</body>', () => data + '\n<script>' + shim + '</script>\n<script type="module">\n' + r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '\n</script>\n</body>');
fs.writeFileSync(out, h); console.log(out, (h.length / 1e6).toFixed(1) + ' MB');
