// Runs the sculpting in worker threads, so that the game stays smooth while
// the cast is made. Falls back to the main thread where workers are missing.

import { byId } from './cast.js';
import { hasModel, keepModel, modelData } from '../render3d/models.js';
import { cached, keep, sculptData } from './rig.js';

let pool = null, seq = 0;
const jobs = new Map();

function workers() {
  if (pool) return pool;
  pool = [];
  try {
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./sculpt-worker.js', import.meta.url), { type: 'module' });
      w.load = 0;
      w.onmessage = (e) => { const j = jobs.get(e.data.id); w.load--; jobs.delete(e.data.id); if (e.data.data) j?.ok(e.data.data); else j?.no(new Error(e.data.error)); };
      w.onerror = () => { pool = []; for (const [id, j] of jobs) { jobs.delete(id); j.no(new Error('worker')); } };
      pool.push(w);
    }
  } catch { pool = []; }
  return pool;
}

const running = new Map();
function once(key, job, done, make) {
  if (running.has(key)) return running.get(key);
  const p = (async () => {
    let data = null;
    const ws = workers();
    if (ws.length) {
      const w = ws.reduce((a, b) => (b.load < a.load ? b : a));
      w.load++;
      try { data = await new Promise((ok, no) => { const n = ++seq; jobs.set(n, { ok, no }); w.postMessage({ id: n, ...job }); }); } catch { data = null; }
    }
    done(data || make());
    running.delete(key);
  })();
  running.set(key, p);
  return p;
}

/** Makes sure that a golfer is sculpted. */
export const prepare = (id, quality = 1) => (cached(id, quality) ? Promise.resolve() : once(`${id}@${quality}`, { who: id, quality }, (d) => keep(byId[id], quality, d), () => sculptData(byId[id], quality)));
/** ... and a prop (see render3d/models.js). */
export const prepareModel = (key) => (hasModel(key) ? Promise.resolve() : once(key, { model: key }, (d) => keepModel(key, d), () => modelData(key)));
