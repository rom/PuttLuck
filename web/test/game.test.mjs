// node --test web/test/*.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { CAST } from '../js/characters/cast.js';
import { Level, problems } from '../js/core/level.js';
import { World, simulate } from '../js/core/physics.js';
import { DIFFICULTIES, DIFF_IDS, HOUSE, RULESETS, RULE_IDS, Round, WHEEL, holeScore, resultName, stablefordPoints } from '../js/core/rules.js';
import sv from '../js/lang/sv.js';
import { ACTIONS, UI_THEMES } from '../js/settings.js';
import { levels, solve } from './solve.mjs';
import { texts } from './texts.mjs';

const web = new URL('../', import.meta.url);
const r = (strokes, x = {}) => ({ strokes, coins: 0, time: 5, done: true, ...x });
const round = (rules, n, holes = 3, house = {}) => new Round({ rules, house, players: Array.from({ length: n }, (_, i) => ({ name: `P${i}` })), holes: Array.from({ length: holes }, () => ({ par: 3 })) });

test('48 holes, each complete, unique and with a picture', () => {
  assert.equal(levels.length, 48); assert.equal(new Set(levels.map((l) => l.id)).size, 48);
  for (const l of levels) { assert.deepEqual(problems(l), [], l.id); assert.ok(l.name && l.tip && l.par >= 1, l.id); assert.ok(existsSync(new URL(`img/levels/${l.id}.webp`, web)), l.id); }
});

test('the computer finishes every hole', { timeout: 240000 }, async (t) => {
  for (const l of levels) await t.test(l.id, () => { let s; for (const seed of [1, 2, 3]) { s = solve(l, { tries: 140, seed, max: 12 }); if (s.ok) break; } assert.ok(s.ok, `${l.id}: ${s.log.join(' ')}`); });
});

test('the physics is repeatable and a simulation agrees with the real stroke', () => {
  for (const l of levels.filter((_, i) => i % 5 === 0)) {
    const L = new Level(l), run = () => { const w = new World(L), b = w.add(L.tee.x, L.tee.y); w.shoot(b, 0.2, 0.7); for (let i = 0; i < 240 * 20 && w.busy; i++) w.tick(); return [b.x, b.y, b.mode]; };
    const a = run(); assert.deepEqual(a, run(), l.id); assert.ok(a.every((v) => typeof v === 'string' || Number.isFinite(v)));
    const w = new World(L), b = w.add(L.tee.x, L.tee.y), s = simulate(w, b, 0.2, 0.7); assert.equal(s.mode === 'holed', a[2] === 'holed', l.id); assert.equal(b.x, L.tee.x);
  }
});

test('the ball never leaves the floor without a reason', () => {
  for (const l of levels) { const L = new Level(l); for (let k = 0; k < 12; k++) { const w = new World(L), b = w.add(L.tee.x, L.tee.y); w.shoot(b, (k / 12) * Math.PI * 2, 1); for (let i = 0; i < 240 * 25 && w.busy; i++) w.tick(); assert.ok(!w.busy, `${l.id}: still rolling at ${k}`); if (b.mode === 'idle') assert.ok(L.floor(b.x, b.y, {}), `${l.id}: stands in the air at ${k}`); } }
});

test('stroke play, match play, skins, stableford', () => {
  const a = round('stroke', 3); a.finishHole([r(3), r(2), r(5)]); assert.deepEqual(a.order(), [1, 0, 2]); assert.deepEqual(a.standings().map((s) => s.i), [1, 0, 2]); assert.equal(a.toPar(1), -1);
  const m = round('match', 2); m.finishHole([r(3), r(2)]); m.finishHole([r(3), r(3)]); assert.deepEqual([m.value(0), m.value(1)], [0, 1]);
  const s = round('skins', 2); s.finishHole([r(3), r(3)]); assert.equal(s.pot, 2); s.finishHole([r(2), r(3)]); assert.equal(s.value(0), 2); assert.equal(s.pot, 1);
  assert.deepEqual([1, 2, 3, 4, 5].map((n) => stablefordPoints(n, 3)), [5, 3, 2, 1, 0]); assert.equal(stablefordPoints(3, 3, false), 0);
});
test('survivor, speed and teams', () => {
  const v = round('survivor', 3, 9); for (let i = 0; i < 3; i++) v.finishHole([r(2), r(3), r(6)]); assert.equal(v.alive(2), false); v.finishHole([r(3), r(3), null]); assert.equal(v.lives[0], 3);
  for (let i = 0; i < 3; i++) v.finishHole([r(2), r(4), null]); assert.ok(v.over); assert.equal(v.standings()[0].i, 0);
  const s = round('speed', 2); s.finishHole([r(2, { time: 30 }), r(3, { time: 5 })]); assert.deepEqual(s.standings().map((x) => x.i), [1, 0]);
  const t = round('teams', 4); t.finishHole([r(5), r(2), r(2), r(9)]); assert.equal(t.teamScore(0), 2); assert.equal(t.standings()[0].rank, 1); assert.equal(t.standings()[3].rank, 1);
});
test('points and names', () => {
  assert.equal(holeScore(r(3) && { strokes: 3, par: 3, coins: 2, done: true }), 600); assert.equal(holeScore({ strokes: 1, par: 2, coins: 0, done: true }), 1200); assert.equal(holeScore({ strokes: 9, par: 2, coins: 0, done: true }), 50);
  assert.equal(resultName(1, 4), 'Hole in one!'); assert.equal(resultName(3, 3), 'Par'); assert.equal(RULE_IDS.length, 8); assert.deepEqual(DIFF_IDS.map((d) => DIFFICULTIES[d].name), ['Super easy', 'Easy', 'Normal', 'Hard', 'Super hard', 'Insane']);
});

test('everything has a Swedish text', () => {
  const missing = [...texts()].filter(([s]) => !sv[s]); assert.deepEqual(missing, []);
  for (const [en, s] of Object.entries(sv)) assert.deepEqual((s.match(/\{\w+\}/g) || []).sort(), (en.match(/\{\w+\}/g) || []).sort(), en);
});
test('eight golfers with all their pictures', () => { assert.equal(CAST.length, 8); for (const c of CAST) for (const f of ['', '-face', '-full']) assert.ok(existsSync(new URL(`img/golfers/${c.id}${f}.webp`, web)), c.id + f); });
test('keys, themes and rules are complete', () => {
  assert.equal(new Set(ACTIONS.map((a) => a.id)).size, ACTIONS.length); const css = readFileSync(new URL('css/themes.css', web), 'utf8'); for (const id of Object.keys(UI_THEMES)) assert.ok(css.includes(`[data-theme="${id}"]`), id);
  for (const H of Object.values(HOUSE)) assert.equal(H.values.length, H.labels.length); assert.ok(WHEEL.length >= 10); for (const x of Object.values(RULESETS)) assert.ok(x.name && x.blurb && x.icon);
});
