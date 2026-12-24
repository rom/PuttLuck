// Collects every text that the game can show, for the check of the dictionaries.
import { readFileSync, readdirSync, statSync } from 'node:fs';
const root = new URL('../', import.meta.url).pathname;
const files = (d) => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? (/^(lang|vendor)$/.test(f) ? [] : files(p)) : p.endsWith('.js') ? [p] : []; });
export function texts() {
  const out = new Map(), add = (s, from) => { if (s && !out.has(s)) out.set(s, from); };
  for (const f of files(`${root}js`)) { const src = readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, ''); for (const m of src.matchAll(/\b(?:t|N_)\(\s*('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")/g)) add(m[1].slice(1, -1).replace(/\\(.)/g, '$1'), f.slice(root.length)); }
  for (const f of readdirSync(`${root}levels`)) { const w = JSON.parse(readFileSync(`${root}levels/${f}`)); add(w.name, f); for (const l of w.levels) { add(l.name, f); add(l.tip, f); } }
  return out;
}
if (process.argv[1]?.endsWith('texts.mjs')) { const { default: sv } = await import('../js/lang/sv.js'); for (const [s, f] of texts()) if (process.argv[2] === 'all' || !sv[s]) console.log(`${f}\t${JSON.stringify(s)}`); }
