// Plays every hole with the computer player and reports the strokes it needs.
// node web/test/solve.mjs [level id prefix] [tries per stroke]
import fs from 'node:fs';
import { Level, problems } from '../js/core/level.js';
import { World } from '../js/core/physics.js';
import { Field, blur, rngFrom, SKILL, think } from '../js/core/ai.js';

const dir = new URL('../levels/', import.meta.url);
export const WORLD_IDS = ['garden', 'pirate', 'candy', 'haunt', 'frost', 'dino', 'space', 'casino'];
export const levels = WORLD_IDS.flatMap((w) => JSON.parse(fs.readFileSync(new URL(`${w}.json`, dir))).levels);

/** Plays a hole. Returns { strokes, ok, log }. */
export function solve(def, { tries = 260, seed = 1, max = 10, skill = null } = {}) {
  const level = new Level(def), world = new World(level, def.phys), rng = rngFrom(seed), field = new Field(level);
  const ball = world.add(level.tee.x, level.tee.y), log = [];
  let strokes = 0;
  while (strokes < max && ball.mode !== 'holed') {
    const g = think(world, ball, field, { tries: skill ? SKILL[skill].tries : tries, rng, waits: [0, 60, 140, 240, 360] });
    let r; do r = g.next(); while (!r.done);
    const s = skill ? blur(r.value, SKILL[skill], rng) : r.value;
    for (let i = 0; i < s.wait; i++) world.tick();
    const from = [ball.x, ball.y];
    world.shoot(ball, s.angle, s.power); strokes++;
    for (let i = 0; i < 240 * 30 && world.busy; i++) world.tick();
    log.push(`${ball.x.toFixed(1)},${ball.y.toFixed(1)}${ball.mode === 'out' ? ':' + ball.out : ''}`);
    if (ball.mode === 'out') { const nb = world.level.heightAt(...from); Object.assign(ball, { x: from[0], y: from[1], z: nb ?? 0, vx: 0, vy: 0, vz: 0, mode: 'idle', path: null }); strokes++; }
  }
  return { strokes, ok: ball.mode === 'holed', log };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const [, , pre = '', tries = '260'] = process.argv;
  const pars = {};
  for (const l of levels.filter((x) => x.id.startsWith(pre))) {
    const p = problems(l), t0 = Date.now();
    if (p.length) { console.log(l.id, 'PROBLEMS', p.join()); continue; }
    const rs = [1, 2, 3].map((seed) => solve(l, { seed, tries: +tries }));
    const nr = ['normal', 'normal', 'normal', 'normal'].map((s, i) => solve(l, { seed: 10 + i, skill: s }));
    const avg = nr.reduce((a, b) => a + b.strokes, 0) / nr.length;
    pars[l.id] = Math.max(2, Math.min(5, Math.round(avg + 0.4)));
    console.log(l.id.padEnd(9), rs.map((r) => (r.ok ? r.strokes : 'X')).join(' '), ' normal', avg.toFixed(1), 'par', l.par, `${Date.now() - t0}ms`, rs.some((r) => !r.ok) || rs[0].strokes > 4 ? rs[0].log.join(' | ') : '', l.name);
  }
  if (process.env.PARS) fs.writeFileSync(process.env.PARS, JSON.stringify(pars));
}
