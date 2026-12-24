// Renders everything in web/img with headless Chromium:
//   node tools/images.mjs [sprites] [golfers] [portraits] [levels]
// Needs Playwright and a static server on the repository root is started here.
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url)), out = join(root, 'web/img'), what = new Set(process.argv.slice(2)), all = !what.size;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const srv = createServer(async (q, s) => { try { const p = normalize(decodeURIComponent(q.url.split('?')[0])); if (p.includes('..')) throw 0; const b = await readFile(join(root, p)); s.setHeader('Content-Type', mime[extname(p)] || 'application/octet-stream'); s.end(b); } catch { s.statusCode = 404; s.end(); } }).listen(0, '127.0.0.1');
await new Promise((r) => srv.on('listening', r)); const base = `http://127.0.0.1:${srv.address().port}`;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const save = (name, url) => writeFile(join(out, name), Buffer.from(url.split(',')[1], 'base64'));
const open = async (path, view) => { const p = await b.newPage({ viewport: view || { width: 900, height: 900 } }); p.on('pageerror', (e) => console.error(path, e.message)); await p.goto(base + path); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 120000 }); return p; };
async function pool(list, n, fn) { const q = [...list]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); }
await mkdir(join(out, 'golfers'), { recursive: true }); await mkdir(join(out, 'levels'), { recursive: true });
const cast = ['birger', 'greta', 'bogey', 'hookshot', 'dolores', 'clanks', 'moose', 'zorp'];
if (all || what.has('sprites')) { const p = await open('/tools/images.html'), s = await p.evaluate(() => sprites()); await save('sprites.webp', s.png); await writeFile(join(out, 'sprites.json'), JSON.stringify(s.json)); await p.close(); console.log('sprites'); }
if (all || what.has('golfers')) await pool(cast, 3, async (id) => { const p = await open('/tools/images.html'); await save(`golfers/${id}.webp`, await p.evaluate((i) => golfer(i), id)); await p.close(); console.log(id); });
if (all || what.has('portraits')) await pool(cast, 3, async (id) => { const p = await open('/tools/images.html'), s = await p.evaluate((i) => portrait(i), id); await save(`golfers/${id}-full.webp`, s.full); await save(`golfers/${id}-face.webp`, s.face); await p.close(); console.log('portrait', id); });
if (all || what.has('levels')) {
  const ids = []; for (const w of ['garden', 'pirate', 'candy', 'haunt', 'frost', 'dino', 'space', 'casino']) for (const l of JSON.parse(await readFile(join(root, `web/levels/${w}.json`))).levels) ids.push(l.id);
  await pool(ids, 4, async (id) => { const p = await open(`/tools/stage.html?l=${id}&cam=top&q=low&who=none`, { width: 960, height: 540 }); await save(`levels/${id}.webp`, await p.evaluate(() => { S.dots.visible = S.arrow.visible = false; S.shot('top', { tilt: 0.8, cut: true }); S.cam.zoom = 0.86; S.frame(0.01, 1.3); const c = document.createElement('canvas'); c.width = 480; c.height = 270; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(S.canvas, 0, 0, 480, 270); return c.toDataURL('image/webp', 0.8); })); await p.close(); });
  console.log('levels');
}
await b.close(); srv.close();
