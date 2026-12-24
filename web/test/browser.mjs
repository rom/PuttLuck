// Plays the game in a real browser against a running server.
// node web/test/browser.mjs http://127.0.0.1:8098 [part …]     needs Playwright
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [url = 'http://127.0.0.1:8098', ...only] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function open(settings = {}, opts = {}, query = '') {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 }, ...opts }), p = await ctx.newPage(); p.bad = [];
  p.on('pageerror', (e) => p.bad.push(e.stack)); p.on('console', (m) => { if (m.type() === 'error') p.bad.push(m.text()); }); p.on('response', (r) => { if (r.status() >= 400) p.bad.push(`${r.status()} ${r.url()}`); });
  await p.addInitScript((s) => { if (!localStorage.getItem('puttluck.settings.v1')) localStorage.setItem('puttluck.settings.v1', s); }, JSON.stringify({ view: '2d', lang: 'en', seenIntro: true, quality: 'low', ...settings }));
  await p.goto(`${url}/?debug${query}`); await p.waitForFunction(() => document.body.classList.contains('ready') && window.app?.stage); return p;
}
/** Runs the clock of the game quickly until a state (or null: that many seconds). */
const run = (p, state, max = 300) => p.evaluate(async ([state, max]) => {
  const A = window.app, t0 = performance.now(); if (!A.tick0) { A.tick0 = A.tick; A.tick = () => {}; }
  const st = () => (!A.sheetEl.hidden && A.scene?.done ? 'results' : A.scene?.state), wrap = () => { const s = A.stage; if (s && !s.full) { s.full = s.frame; let sum = 0, n = 0; s.frame = function (dt, t) { sum += dt; if (++n % 6 === 0) { s.full.call(this, sum, t); sum = 0; } }; } };
  for (let k = 0; k < max * 30; k++) { if (state && st() === state) break; wrap(); A.tick0(1 / 30); for (let i = 0; i < 4; i++) await null; if (k % 6 === 0) await new Promise((r) => setTimeout(r)); if (performance.now() - t0 > 50000) return `slow: ${st()} after ${(k / 30) | 0} s`; }
  return st();
}, [state, max]);
const play = (p, setup) => p.evaluate((s) => { const A = window.app, ids = ['birger', 'greta', 'bogey', 'hookshot', 'dolores', 'clanks', 'moose', 'zorp'], cols = ['#ff4d5e', '#2f8fff', '#ffc21f', '#2fc46b', '#b05cff', '#ff8a2a', '#ff6fc0', '#1fc7d4']; A.play({ rules: 'stroke', house: {}, difficulty: 'normal', quick: true, ...s, players: s.cpu.map((c, i) => ({ name: `P${i + 1}`, character: ids[i], ball: 'classic', color: cols[i], cpu: c })), holes: s.ids.map((id) => { const W = A.worlds.find((w) => id.startsWith(w.id)); return { world: W.id, def: W.levels.find((l) => l.id === id), ranked: true }; }) }); }, setup);
const clean = async (p) => { assert.deepEqual(p.bad, []); await p.context().close(); };

const parts = {
  async mouse() {
    const p = await open(); await play(p, { cpu: [null], ids: ['garden-1'] }); assert.equal(await run(p, 'aim'), 'aim'); const strokes = () => p.evaluate(() => window.app.scene.st[0].strokes);
    await p.mouse.move(500, 300); await p.mouse.down(); await p.mouse.move(400, 300, { steps: 4 }); const a = await p.evaluate(() => [window.app.scene.aim.angle, window.app.scene.aim.power]); assert.ok(Math.abs(a[0]) < 0.1, `angle ${a}`); assert.ok(a[1] > 0.2 && a[1] < 0.6, `power ${a}`);
    await p.mouse.move(500, 300); await p.mouse.up(); await run(p, null, 0.5); assert.equal(await strokes(), 0, 'pulled back: no stroke'); await p.mouse.down(); await p.mouse.move(420, 340, { steps: 3 }); await p.mouse.up(); assert.equal(await run(p, 'roll'), 'roll'); assert.equal(await strokes(), 1);
    // undo the stroke, then hole out with the best stroke the computer finds
    const next = await p.evaluate(async () => { window.app.scene.mulligans[0] = 1; return true; }); assert.ok(next); await p.evaluate(() => { const s = window.app.scene; s.state0 = 1; }); let st = await run(p, 'aim', 40);
    if (st === 'aim') { await p.keyboard.press('KeyU'); await run(p, null, 0.3); assert.equal(await strokes(), 0, 'mulligan'); }
    for (let k = 0; k < 12 && (st = await run(p, 'aim', 60)) === 'aim'; k++) { await p.evaluate(async () => { const { Field, think } = await import('./js/core/ai.js'), s = window.app.scene, g = think(s.world, s.ball, new Field(s.level), { tries: 200, waits: [0] }); let r; do r = g.next(); while (!r.done); s.aim.angle = r.value.angle; s.aim.power = r.value.power; }); await p.keyboard.press('Space'); await run(p, null, 0.5); }
    assert.equal(await run(p, 'results'), 'results'); await p.waitForSelector('.places li:not(.muted)'); const top = await p.evaluate(() => fetch('api/scores?difficulty=all').then((r) => r.json())); assert.ok(top.entries.some((e) => e.name === 'P1')); await clean(p);
  },
  async keyboard() {
    const p = await open(); await p.keyboard.press('Enter'); await p.waitForSelector('.page.setup'); await p.keyboard.press('Escape'); await p.waitForSelector('.title'); await play(p, { cpu: [null, 'pro'], ids: ['garden-2', 'garden-3'] }); await run(p, 'aim'); const aim = () => p.evaluate(() => ({ ...window.app.scene.aim })), a = await aim();
    await p.keyboard.down('ArrowRight'); await run(p, null, 0.5); await p.keyboard.up('ArrowRight'); const b = await aim(); assert.ok(b.angle > a.angle); await p.keyboard.down('ArrowUp'); await run(p, null, 0.4); await p.keyboard.up('ArrowUp'); assert.ok((await aim()).power > b.power);
    await p.keyboard.press('Escape'); await p.waitForSelector('.modal.pause'); await p.keyboard.press('Escape'); await p.waitForSelector('.modal.pause', { state: 'detached' }); await run(p, null, 0.1); assert.equal(await p.evaluate(() => window.app.scene.paused), false);
    await p.keyboard.press('KeyH'); await p.waitForSelector('.help-tabs'); await p.click('.help-tabs .tab:nth-child(8)'); await p.click('.modal-actions .btn'); await p.waitForSelector('.modal', { state: 'detached' }); await p.keyboard.press('Space'); assert.equal(await run(p, 'roll'), 'roll'); await clean(p);
  },
  async touch() {
    const p = await open({}, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await play(p, { cpu: [null], ids: ['pirate-1'] }); await run(p, 'aim'); const at = (type, id, x, y) => p.evaluate(([type, id, x, y]) => document.querySelector('#view').dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })), [type, id, x, y]);
    await at('pointerdown', 1, 200, 500); await at('pointerdown', 2, 100, 400); await at('pointermove', 2, 80, 380); await at('pointermove', 2, 40, 340); await at('pointerup', 2, 40, 340); await at('pointerup', 1, 200, 500); assert.equal(await p.evaluate(() => window.app.scene.state), 'aim', 'two fingers do not putt'); assert.ok(await p.evaluate(() => window.app.stage.cam.zoom > 1), 'zoomed in');
    await at('pointerdown', 3, 200, 500); await at('pointermove', 3, 200, 640); await at('pointerup', 3, 200, 640); assert.equal(await run(p, 'roll'), 'roll'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await clean(p);
  },
  async demo() { const p = await open({}, {}, '&demo'); await run(p, null, 12); await p.keyboard.press('Escape'); await p.waitForSelector('.title .menu'); await p.evaluate(() => { window.app.demo(); window.app.scene.stop(); window.app.next(); }); assert.equal(await run(p, 'roll'), 'roll'); assert.equal(await p.evaluate(() => window.app.where), 'demo'); await p.mouse.click(400, 300); assert.equal(await p.evaluate(() => window.app.where), 'title'); await clean(p); },
  async editor() {
    const p = await open(); await p.evaluate(() => window.app.goto('courses')); await p.click('.lead .btn-primary'); await p.waitForFunction(() => window.app.screens.editor?.stage?.level); await p.fill('.ed-head input', 'Test course'); await p.click('.ed-tabs .tab:nth-child(2)'); await p.click('.palette .tool:nth-child(3)');
    const spot = (x, y) => p.evaluate(([x, y]) => { const E = window.app.screens.editor, q = E.stage.project(x, y, 0), r = E.canvas.getBoundingClientRect(); return [q.x + r.left, q.y + r.top]; }, [x, y]); let [x, y] = await spot(5.5, 1.5); await p.mouse.click(x, y); assert.equal(await p.evaluate(() => window.app.screens.editor.g[1][5]), 's'); await p.keyboard.press('Control+z'); assert.equal(await p.evaluate(() => window.app.screens.editor.g[1][5]), '.');
    await p.click('.ed-tabs .tab:nth-child(6)'); await p.click('.palette .tool:nth-child(3)'); [x, y] = await spot(6.5, 0.5); await p.mouse.click(x, y); assert.ok(await p.evaluate(() => window.app.screens.editor.objs.some((o) => o.skin === 'gopher'))); await p.click('.ed-tabs .tab:first-child'); [x, y] = await spot(6.5, 0.5); await p.mouse.move(x, y); await p.mouse.down(); const [x2, y2] = await spot(8.5, 1.5); await p.mouse.move(x2, y2, { steps: 5 }); await p.mouse.up(); assert.deepEqual(await p.evaluate(() => { const o = window.app.screens.editor.objs.find((q) => q.skin === 'gopher'); return [o.x, o.y]; }), [8.5, 1.5]);
    await p.click('.ed-tabs .tab:first-child'); await p.evaluate(() => { const E = window.app.screens.editor; E.sel = null; E.form(); }); await p.getByText('Let the computer try it').click(); await p.waitForFunction(() => !window.app.screens.editor.solving, null, { timeout: 40000 }); await p.click('.ed-head .btn:text("Save")'); await p.getByRole('button', { name: 'Share' }).click(); await p.fill('.modal input', 'Tester'); await p.click('.modal .btn-primary'); await p.waitForFunction(() => !document.querySelector('.modal')); const list = await p.evaluate(() => fetch('api/courses').then((r) => r.json())); assert.ok(list.courses.some((c) => c.name === 'Test course'));
    await p.click('.ed-head .btn-primary'); assert.equal(await run(p, 'aim'), 'aim'); await p.keyboard.press('Escape'); await p.click('.modal .btn:nth-last-child(1)'); await p.waitForSelector('.editor'); await p.click('.ed-head .back'); await p.waitForSelector('.own-card'); await clean(p);
  },
  async settings() {
    const p = await open(); await p.click('#lang-flags button:nth-child(2)'); await p.waitForFunction(() => /Spela/.test(document.querySelector('.menu').textContent)); assert.equal(await p.evaluate(() => document.documentElement.lang), 'sv'); await p.evaluate(() => window.app.goto('options')); await p.click('.theme-pick[data-theme=candy]'); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'candy');
    await p.locator('.keyrow .key').first().click(); await p.keyboard.press('KeyZ'); await p.waitForFunction(() => window.localStorage.getItem('puttluck.settings.v1').includes('KeyZ')); await p.click('.langs .seg-btn:first-child'); await p.waitForFunction(() => document.querySelector('h1').textContent === 'Settings'); await p.reload(); await p.waitForFunction(() => document.body.classList.contains('ready')); assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'candy');
    for (const s of ['setup', 'scores', 'courses', 'options']) { await p.evaluate((n) => window.app.goto(n), s); await p.waitForTimeout(150); } for (let k = 1; k <= 10; k++) { await p.evaluate(() => { if (!document.querySelector('.help-tabs')) window.app.help(); }); await p.click(`.help-tabs .tab:nth-child(${k})`); } await clean(p);
  },
  async views() { const p = await open({ view: '3d' }); await play(p, { cpu: [null], ids: ['space-3'] }); await run(p, 'aim'); for (const v of ['2d', '3d']) { await p.keyboard.press('KeyV'); await p.waitForFunction((x) => !window.app.switching && !document.body.classList.contains('busy') && JSON.parse(localStorage.getItem('puttluck.settings.v1')).view === x, v, { timeout: 80000 }); } await p.keyboard.press('Space'); assert.equal(await run(p, 'roll'), 'roll'); await clean(p); },
};
for (const [k, [rules, n, house]] of Object.entries({ luck: ['luck', 2], match: ['match', 2], skins: ['skins', 3], stableford: ['stableford', 2, { order: 'alternate' }], survivor: ['survivor', 3], speed: ['speed', 2], teams: ['teams', 4], eight: ['stroke', 8, { ballHits: true }] })) parts[k] = async () => { const p = await open({ films: false }); await play(p, { rules, house: house || {}, difficulty: k === 'match' ? 'insane' : 'normal', cpu: Array(n).fill('robot'), ids: k === 'eight' ? ['casino-1'] : ['garden-1', 'frost-1'] }); const end = p.evaluate(() => new Promise((r) => { const i = setInterval(() => { document.querySelector('#sheet:not([hidden]) .next')?.click(); if (window.app.scene?.done) { clearInterval(i); r(); } }, 60); })); assert.equal(await run(p, 'results', 900), 'results'); await end; await clean(p); };

const names = Object.keys(parts).filter((n) => !only.length || only.includes(n)); let bad = 0;
const queue = [...names]; await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { const n = queue.shift(), t0 = Date.now(); try { await parts[n](); console.log(`ok   ${n} ${((Date.now() - t0) / 1000).toFixed(1)} s`); } catch (e) { bad++; console.log(`FAIL ${n}: ${String(e.stack || e).slice(0, 900)}`); } } }));
await browser.close(); process.exit(bad ? 1 : 0);
