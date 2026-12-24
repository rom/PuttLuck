/**
 * PuttLuck – procedural audio engine.
 *
 * Everything is synthesised in real time with WebAudio: no audio files.
 *  - Music: a lookahead step sequencer drives small synth voices (piano, e-piano,
 *    organ, strings, brass, reeds, plucked strings, upright/tuba/sub bass, mallets)
 *    and drum hits rendered once into AudioBuffers (brushes, ride,
 *    hats, kick, snare, rim, shaker, clap...). Each world has its own song and every
 *    hole its own arrangement of it: another key, tempo, lead instrument and
 *    melody, generated from the chord changes, the same every time.
 *  - Mixing: per-instrument channels (level, pan, reverb send) -> per-song bus
 *    (for crossfades) -> tension filter -> ducking -> music volume, a generated
 *    convolution reverb, glue compressor, brick-wall limiter and a bounded soft
 *    clipper so the output can never exceed full scale.
 *  - SFX: putts, bumps, splashes, cannons, applause, fanfares and gibberish voices.
 *
 * All public methods fail silently when WebAudio is unavailable.
 */

import { N_ } from './i18n.js';

const TAU = Math.PI * 2;
const BASIC = new Set(['sine', 'square', 'sawtooth', 'triangle']);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const pcOf = (m) => ((m % 12) + 12) % 12;
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;

/** FNV-1a string hash. */
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Small seeded PRNG (mulberry32). */
function rngFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];

/** Nearest midi note with pitch class `pc` to `ref` inside [lo, hi]. */
function near(pc, ref, lo, hi) {
  let best = lo, bd = 1e9;
  for (let m = lo; m <= hi; m++) {
    if (pcOf(m) !== pc) continue;
    const d = Math.abs(m - ref);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

/* ------------------------------------------------------------------ chords */

const NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUALITIES = {
  '': [0, 4, 7], maj: [0, 4, 7], m: [0, 3, 7], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9],
  7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9], dim: [0, 3, 6], 9: [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14], '7b9': [0, 4, 7, 10, 13], '7#9': [0, 4, 7, 10, 15],
  13: [0, 4, 7, 10, 14, 21], '7sus': [0, 5, 7, 10], sus: [0, 5, 7], '6/9': [0, 4, 7, 9, 14],
};
const CHORD_CACHE = new Map();
/** Parse a chord symbol like "Bbm7b5", "D/A", "G7#9". Cached, so identity == symbol. */
function chord(sym, shift = 0) {
  const key = shift ? `${sym}|${shift}` : sym;
  let c = CHORD_CACHE.get(key);
  if (c) return c;
  const m = /^([A-G])([b#]?)(.*?)(?:\/([A-G][b#]?))?$/.exec(sym) || ['', 'C', '', ''];
  const acc = (x) => (x === '#' ? 1 : x === 'b' ? -1 : 0);
  const root = pcOf(NOTE_PC[m[1]] + acc(m[2]) + shift);
  const ivs = QUALITIES[m[3]] || [0, 4, 7];
  const bass = m[4] ? pcOf(NOTE_PC[m[4][0]] + acc(m[4][1]) + shift) : root;
  c = { sym, root, ivs, bass, pcs: ivs.map((i) => (root + i) % 12), core: ivs.filter((i) => i < 12).map((i) => (root + i) % 12) };
  CHORD_CACHE.set(key, c);
  return c;
}

const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10], blues: [0, 3, 5, 6, 7, 10],
};
/** Notes usable over a chord: strong = chord tones, weak = chord tones + non-clashing scale tones. */
function chordScale(c, keyRoot, mode) {
  const scale = MODES[mode].map((i) => (i + keyRoot) % 12);
  const strong = c.core.slice();
  if (mode === 'blues') return { strong, weak: [...new Set([...scale, ...strong])] };
  const weak = new Set(c.pcs);
  for (const pc of scale) {
    let ok = true;
    for (const ct of c.pcs) { const d = Math.abs(pc - ct); if (Math.min(d, 12 - d) === 1) ok = false; }
    if (ok) weak.add(pc);
  }
  return { strong, weak: [...weak] };
}

/* --------------------------------------------------------- melody rhythms */

// [step, length] pairs on a 16th-note grid (16 steps per 4/4 bar, 12 per 3/4 bar).
const RHYTHMS = {
  swing: {
    pats: [[[0, 4], [4, 2], [6, 2], [8, 4], [12, 4]], [[0, 6], [6, 2], [8, 4], [12, 4]], [[2, 2], [4, 2], [6, 2], [8, 6]],
      [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 6]], [[0, 4], [4, 4], [8, 6], [14, 2]], [[0, 6], [6, 10]]],
    breath: [[[0, 8], [8, 2], [10, 6]], [[0, 10]], [[0, 4], [4, 2], [6, 8]], [[2, 2], [4, 10]]],
    cadence: [[[0, 12]], [[0, 4], [4, 10]]],
  },
  rag: {
    pats: [[[0, 2], [2, 2], [4, 3], [7, 1], [8, 4], [12, 4]], [[0, 3], [3, 3], [6, 2], [8, 2], [10, 2], [12, 4]],
      [[0, 1], [1, 2], [3, 1], [4, 2], [6, 2], [8, 4], [12, 4]], [[0, 2], [2, 1], [3, 3], [6, 2], [8, 3], [11, 1], [12, 4]]],
    breath: [[[0, 4], [4, 4], [8, 8]], [[0, 3], [3, 3], [6, 10]]],
    cadence: [[[0, 4], [4, 4], [8, 8]]],
  },
  bossa: {
    pats: [[[0, 4], [4, 2], [6, 6], [12, 4]], [[2, 2], [4, 4], [8, 2], [10, 6]], [[0, 6], [6, 2], [8, 8]],
      [[0, 2], [2, 2], [4, 2], [6, 2], [8, 8]]],
    breath: [[[0, 12]], [[0, 4], [4, 10]], [[0, 6], [6, 8]]],
    cadence: [[[0, 14]]],
  },
  blues: {
    pats: [[[0, 2], [2, 2], [4, 8], [12, 2], [14, 2]], [[2, 2], [4, 2], [6, 6], [12, 4]], [[0, 4], [6, 2], [8, 8]],
      [[0, 2], [2, 2], [4, 2], [6, 2], [8, 8]]],
    breath: [[[0, 10]], [[0, 4], [4, 10]], [[8, 2], [10, 2], [12, 4]]],
    cadence: [[[0, 14]]],
  },
  waltz: {
    pats: [[[0, 8], [8, 4]], [[0, 4], [4, 4], [8, 4]], [[0, 6], [6, 2], [8, 4]], [[0, 2], [2, 2], [4, 4], [8, 4]]],
    breath: [[[0, 12]], [[0, 8], [8, 4]]],
    cadence: [[[0, 12]]],
  },
  house: {
    pats: [[[0, 3], [3, 3], [6, 4]], [[2, 2], [4, 2], [6, 6]], [[0, 2], [3, 3], [8, 2], [10, 6]], [[0, 6], [6, 2], [10, 6]]],
    breath: [[], [[0, 10]], [[8, 2], [10, 6]]],
    cadence: [[[0, 12]]],
  },
};

function chordInDef(def, step, S, shift) {
  const arr = Array.isArray(def) ? def : [def];
  return chord(arr[Math.min(arr.length - 1, Math.floor(step / (S / arr.length)))], shift);
}

/**
 * Deterministic melody for one section. Variant 1 shares the first half with
 * variant 0 and answers it differently, like a real AABA tune.
 */
function genMelody(song, sec, variant) {
  const defs = song.sections[sec];
  const S = song.bpb * 4;
  const lib = RHYTHMS[song.rhythm];
  const [lo, hi] = song.leadRange;
  let rng = rngFrom(hashStr(`${song.id}:${sec}`));
  let a = pick(rng, lib.pats), b = pick(rng, lib.pats);
  const c = pick(rng, lib.breath), cad = pick(rng, lib.cadence);
  const half = Math.floor(defs.length / 2);
  let prev = Math.round((lo + hi) / 2 - 2), dir = 1;
  const out = [];
  for (let i = 0; i < defs.length; i++) {
    if (variant === 1 && i === half) {
      rng = rngFrom(hashStr(`${song.id}:${sec}:answer`));
      a = pick(rng, lib.pats); b = pick(rng, lib.pats);
    }
    const last = i === defs.length - 1;
    const pat = last ? cad : (i % 4 === 3 ? c : i % 4 === 1 ? b : a);
    if (i % 2 === 0) dir = rng() < 0.55 ? 1 : -1;
    const notes = [];
    pat.forEach(([st, len], k) => {
      const ch = chordInDef(defs[i], st, S, song.shift);
      const cs = chordScale(ch, song.key, song.mode);
      const strong = st % 4 === 0 || len >= 6;
      const final = last && k === pat.length - 1;
      let pool = strong ? cs.strong : cs.weak;
      if (final) pool = [ch.root, ch.pcs[1]];
      const target = prev + dir * (strong ? 3 : 2) + ((lo + hi) / 2 - prev) * 0.18;
      let best = prev, bs = 1e9;
      for (let m = lo; m <= hi; m++) {
        if (!pool.includes(pcOf(m))) continue;
        const leap = Math.abs(m - prev);
        let sc = Math.abs(m - target) + (leap > 7 ? 8 : 0) + (m === prev ? 2.5 : 0) + rng() * 1.6;
        if (final) sc = leap + rng();
        if (sc < bs) { bs = sc; best = m; }
      }
      if (best >= hi - 2) dir = -1; else if (best <= lo + 2) dir = 1; else if (rng() < 0.18) dir = -dir;
      notes.push({ s: st, l: len, m: best, v: 0.72 + (st % 8 === 0 ? 0.16 : st % 4 === 0 ? 0.08 : 0) + rng() * 0.1 });
      prev = best;
    });
    out.push(notes);
  }
  return out;
}

/* ----------------------------------------------------------- synth voices */

const WAVES = {
  piano: (n) => (n === 2 ? 0.75 : 1) / Math.pow(n, 1.55) * (n % 7 === 0 ? 0.4 : 1),
  organ: (n) => ({ 1: 1, 2: 0.75, 3: 0.55, 4: 0.4, 6: 0.28, 8: 0.2 })[n] || 0,
  clarinet: (n) => (n % 2 ? 1 / Math.pow(n, 1.1) : 0.04 / n),
  reed: (n) => (n < 16 ? 1 / Math.pow(n, 1.05) : 0.2 / n),
  pluck: (n) => 1 / Math.pow(n, 1.25) * (n % 5 === 0 ? 0.5 : 1),
};

class Synth {
  constructor(ctx, noise) { this.ctx = ctx; this.noise = noise; this.w = {}; }

  wave(name) {
    if (this.w[name]) return this.w[name];
    const N = 40, re = new Float32Array(N), im = new Float32Array(N);
    for (let n = 1; n < N; n++) im[n] = WAVES[name](n);
    return (this.w[name] = this.ctx.createPeriodicWave(re, im));
  }

  osc(type, f, t, stop, detune = 0) {
    const o = this.ctx.createOscillator();
    if (BASIC.has(type)) o.type = type; else o.setPeriodicWave(this.wave(type));
    o.frequency.setValueAtTime(f, t);
    if (detune) o.detune.setValueAtTime(detune, t);
    o.start(t); o.stop(stop);
    return o;
  }

  gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }

  filt(type, f, q = 0.707, gain = 0) {
    const b = this.ctx.createBiquadFilter();
    b.type = type; b.frequency.value = clamp(f, 20, 20000); b.Q.value = q;
    if (gain) b.gain.value = gain;
    return b;
  }

  /** Amp envelope: attack to peak, decay (time-constant tau) to peak*sus, release r at end. */
  vca(t, end, a, peak, tau, sus, r) {
    const g = this.ctx.createGain(), p = g.gain;
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + a);
    if (tau) p.setTargetAtTime(peak * sus, t + a, tau);
    const e = Math.max(end, t + a + 0.005);
    p.setTargetAtTime(0, e, r / 4);
    return { g, stop: e + r * 1.3 + 0.03 };
  }

  vib(t, stop, rate, cents, delay, params) {
    const l = this.ctx.createOscillator(), lg = this.ctx.createGain();
    l.frequency.value = rate;
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(cents, t + delay + 0.01);
    l.connect(lg);
    params.forEach((p) => lg.connect(p));
    l.start(t); l.stop(stop);
  }

  noiseSrc(t, stop) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise; s.loop = true;
    s.start(t, Math.random() * 1.5); s.stop(stop);
    return s;
  }

  piano(t, m, dur, vel, dest, o) {
    const f = mtof(m), tau = clamp(1.4 * Math.pow(2, -(m - 60) / 20), 0.25, 3.2);
    const { g, stop } = this.vca(t, t + Math.max(0.06, dur), 0.003, vel * (o.detune ? 0.17 : 0.3), tau, 0, 0.28);
    const lp = this.filt('lowpass', Math.min(f * (2.5 + 8 * vel), 12000), 0.5);
    lp.frequency.setTargetAtTime(Math.max(f * 2, 300), t + 0.02, tau * 0.6);
    if (o.detune) {
      this.osc('piano', f, t, stop, -o.detune).connect(lp);
      this.osc('piano', f, t, stop, o.detune).connect(lp);
    } else {
      this.osc('piano', f, t, stop, 0).connect(lp);
    }
    lp.connect(g); g.connect(dest);
  }

  honky(t, m, dur, vel, dest) { this.piano(t, m, dur, vel, dest, { detune: 13 }); }

  epiano(t, m, dur, vel, dest) {
    const f = mtof(m), tau = clamp(1.8 * Math.pow(2, -(m - 60) / 24), 0.4, 3);
    const { g, stop } = this.vca(t, t + Math.max(0.08, dur), 0.002, vel * 0.22, tau, 0, 0.35);
    const car = this.osc('sine', f, t, stop), mod = this.osc('sine', f, t, stop), mg = this.ctx.createGain();
    mg.gain.setValueAtTime(f * (0.3 + 1.4 * vel), t);
    mg.gain.setTargetAtTime(f * 0.15, t, 0.22);
    mod.connect(mg); mg.connect(car.frequency);
    const tine = this.osc('sine', f * 4, t, Math.min(stop, t + 0.5)), tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.2 * vel, t); tg.gain.setTargetAtTime(0, t, 0.04);
    tine.connect(tg); tg.connect(g);
    car.connect(g); g.connect(dest);
  }

  organ(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + dur, 0.012, vel * 0.08, 0, 1, 0.1);
    const o1 = this.osc('organ', f, t, stop), o2 = this.osc('sine', f / 2, t, stop);
    const g2 = this.gain(0.45), lp = this.filt('lowpass', 3600, 0.5);
    o2.connect(g2); g2.connect(lp); o1.connect(lp); lp.connect(g); g.connect(dest);
    this.vib(t, stop, 6.4, 6, 0, [o1.detune, o2.detune]);
  }

  strings(t, m, dur, vel, dest, o) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + dur, o.attack ?? 0.3, vel * 0.06, 0, 1, o.release ?? 0.6);
    const lp = this.filt('lowpass', clamp(o.cutoff ?? f * 5, 600, 6000), 0.4);
    const os = [-8, 7].map((d) => this.osc('sawtooth', f, t, stop, d));
    os.forEach((x) => x.connect(lp)); lp.connect(g); g.connect(dest);
    this.vib(t, stop, 5.2, 6, 0.2, os.map((x) => x.detune));
  }

  violin(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + dur, 0.07, vel * 0.08, 0.4, 0.85, 0.22);
    const hp = this.filt('highpass', 280, 0.7), pk = this.filt('peaking', 2800, 1.2, 5), lp = this.filt('lowpass', 6000, 0.5);
    const o1 = this.osc('sawtooth', f, t, stop), o2 = this.osc('sawtooth', f, t, stop, 5);
    o1.connect(hp); o2.connect(hp); hp.connect(pk); pk.connect(lp); lp.connect(g); g.connect(dest);
    this.vib(t, stop, 5.6, 15, 0.3, [o1.detune, o2.detune]);
  }

  brass(t, m, dur, vel, dest, o = {}) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + Math.max(0.08, dur), 0.025, vel * (o.mute ? 0.16 : 0.1), 0.25, 0.75, 0.09);
    const lp = this.filt('lowpass', f * 1.2, 1.1);
    lp.frequency.setValueAtTime(f * 1.2, t);
    lp.frequency.linearRampToValueAtTime(Math.min(f * (2.5 + 5 * vel), 9000), t + 0.05);
    lp.frequency.setTargetAtTime(Math.min(f * (1.8 + 2.5 * vel), 7000), t + 0.05, 0.2);
    const os = [0, 7].map((d) => {
      const x = this.osc('sawtooth', f, t, stop);
      x.detune.setValueAtTime(d - 35, t); x.detune.linearRampToValueAtTime(d, t + 0.06);
      x.connect(lp);
      return x;
    });
    let out = lp;
    if (o.mute) {
      const hp = this.filt('highpass', 700, 0.8), pk = this.filt('peaking', 1700, 2.5, 9);
      lp.connect(hp); hp.connect(pk); out = pk;
    }
    out.connect(g); g.connect(dest);
    if (dur > 0.35) this.vib(t, stop, 5.5, 10, 0.25, os.map((x) => x.detune));
  }

  mute(t, m, dur, vel, dest) { this.brass(t, m, dur, vel, dest, { mute: true }); }

  clarinet(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + dur, 0.035, vel * 0.12, 0.3, 0.85, 0.08);
    const lp = this.filt('lowpass', Math.min(f * 6, 5000), 0.6), o1 = this.osc('clarinet', f, t, stop);
    o1.connect(lp); lp.connect(g); g.connect(dest);
    this.vib(t, stop, 5, 7, 0.3, [o1.detune]);
  }

  sax(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + dur, 0.045, vel * 0.12, 0.4, 0.8, 0.12);
    const lp = this.filt('lowpass', f * 2, 0.9), pk = this.filt('peaking', 1200, 1.4, 6);
    lp.frequency.setValueAtTime(f * 2, t);
    lp.frequency.linearRampToValueAtTime(Math.min(f * (3 + 5 * vel), 6000), t + 0.06);
    lp.frequency.setTargetAtTime(Math.min(f * 3.2, 5000), t + 0.06, 0.3);
    const o1 = this.osc('sawtooth', f, t, stop);
    o1.detune.setValueAtTime(-45, t); o1.detune.linearRampToValueAtTime(0, t + 0.08);
    o1.connect(lp); lp.connect(pk); pk.connect(g); g.connect(dest);
    const n = this.noiseSrc(t, Math.min(stop, t + 0.5)), bp = this.filt('bandpass', f * 2.5, 1.5), ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(vel * 0.5, t + 0.02); ng.gain.setTargetAtTime(0.05, t + 0.02, 0.08);
    n.connect(bp); bp.connect(ng); ng.connect(g);
    this.vib(t, stop, 5.2, 14, 0.35, [o1.detune]);
  }

  accordion(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + dur, 0.03, vel * 0.065, 0, 1, 0.08);
    const lp = this.filt('lowpass', 3200, 0.5), pk = this.filt('peaking', 1400, 1, 4), sub = this.gain(0.45);
    this.osc('reed', f, t, stop, -11).connect(lp);
    this.osc('reed', f, t, stop, 11).connect(lp);
    this.osc('reed', f / 2, t, stop).connect(sub);
    sub.connect(lp); lp.connect(pk); pk.connect(g); g.connect(dest);
  }

  vibes(t, m, dur, vel, dest) {
    const f = mtof(m), tau = clamp(2.2 * Math.pow(2, -(m - 60) / 24), 0.5, 3);
    const { g, stop } = this.vca(t, t + Math.max(0.1, dur), 0.002, vel * 0.2, tau, 0, 0.5);
    const tg = this.gain(0.78), lfo = this.ctx.createOscillator(), lg = this.gain(0.22);
    lfo.frequency.value = 4.8; lfo.connect(lg); lg.connect(tg.gain); lfo.start(t); lfo.stop(stop);
    this.osc('sine', f, t, stop).connect(tg);
    const o2 = this.osc('sine', f * 4, t, Math.min(stop, t + 1)), g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.22, t); g2.gain.setTargetAtTime(0, t, 0.2); o2.connect(g2); g2.connect(tg);
    const o3 = this.osc('sine', f * 9.9, t, t + 0.2), g3 = this.ctx.createGain();
    g3.gain.setValueAtTime(0.06, t); g3.gain.setTargetAtTime(0, t, 0.03); o3.connect(g3); g3.connect(tg);
    tg.connect(g); g.connect(dest);
  }

  flute(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + dur, 0.06, vel * 0.13, 0, 1, 0.12);
    const o1 = this.osc('sine', f, t, stop), o2 = this.osc('triangle', f * 2, t, stop), g2 = this.gain(0.1);
    o1.connect(g); o2.connect(g2); g2.connect(g);
    const n = this.noiseSrc(t, stop), bp = this.filt('bandpass', f * 2, 3), bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0, t); bg.gain.linearRampToValueAtTime(0.9, t + 0.03); bg.gain.setTargetAtTime(0.25, t + 0.03, 0.08);
    n.connect(bp); bp.connect(bg); bg.connect(g); g.connect(dest);
    this.vib(t, stop, 5, 9, 0.25, [o1.detune, o2.detune]);
  }

  _pluck(t, m, dur, vel, dest, { peak, tau, cut, cutEnd, cutTau, rel, wave = 'pluck', hp, pk }) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + Math.max(0.05, dur), 0.003, vel * peak, tau, 0, rel);
    const lp = this.filt('lowpass', Math.min(f * cut, 12000), 0.8);
    lp.frequency.setTargetAtTime(Math.max(f * cutEnd, 200), t + 0.004, cutTau);
    this.osc(wave, f, t, stop).connect(lp);
    let out = lp;
    if (hp) { const h = this.filt('highpass', hp, 0.7); out.connect(h); out = h; }
    if (pk) { const p = this.filt('peaking', pk, 1.5, 5); out.connect(p); out = p; }
    out.connect(g); g.connect(dest);
  }

  nylon(t, m, dur, vel, dest) {
    this._pluck(t, m, dur, vel, dest, { peak: 0.2, tau: clamp(1.1 * Math.pow(2, -(m - 55) / 24), 0.3, 2), cut: 7, cutEnd: 1.8, cutTau: 0.18, rel: 0.15 });
  }
  banjo(t, m, dur, vel, dest) {
    this._pluck(t, m, dur, vel, dest, { peak: 0.16, tau: 0.3, cut: 14, cutEnd: 3, cutTau: 0.05, rel: 0.06, hp: 200, pk: 2500 });
  }
  manouche(t, m, dur, vel, dest) {
    this._pluck(t, m, dur, vel, dest, { peak: 0.16, tau: 0.4, cut: 10, cutEnd: 2.2, cutTau: 0.08, rel: 0.05, hp: 120 });
  }
  pizz(t, m, dur, vel, dest) {
    this._pluck(t, m, dur, vel, dest, { peak: 0.22, tau: 0.25, cut: 4, cutEnd: 1.3, cutTau: 0.06, rel: 0.1, wave: 'sawtooth' });
  }
  pluck(t, m, dur, vel, dest) {
    this._pluck(t, m, dur, vel, dest, { peak: 0.1, tau: 0.3, cut: 10, cutEnd: 1.5, cutTau: 0.09, rel: 0.1, wave: 'sawtooth' });
  }

  harp(t, m, dur, vel, dest) {
    const f = mtof(m), tau = clamp(2.5 * Math.pow(2, -(m - 60) / 24), 0.6, 4);
    const { g, stop } = this.vca(t, t + Math.max(dur, 0.3), 0.002, vel * 0.16, tau, 0, 0.8);
    this.osc('sine', f, t, stop).connect(g);
    const tri = this.osc('triangle', f, t, stop), tg = this.gain(0.4);
    tri.connect(tg); tg.connect(g);
    const h = this.osc('sine', f * 2, t, Math.min(stop, t + 0.6)), hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.25, t); hg.gain.setTargetAtTime(0, t, 0.12); h.connect(hg); hg.connect(g);
    g.connect(dest);
  }

  bass(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + Math.max(dur, 0.08), 0.006, vel * 0.115, 0.6, 0, 0.08);
    const lp = this.filt('lowpass', f * 8, 1);
    lp.frequency.setTargetAtTime(f * 2.5, t + 0.004, 0.07);
    this.osc('sine', f, t, stop).connect(lp);
    const tri = this.osc('triangle', f, t, stop), tg = this.gain(0.5);
    tri.connect(tg); tg.connect(lp); lp.connect(g); g.connect(dest);
  }

  tuba(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + dur, 0.03, vel * 0.13, 0.2, 0.7, 0.07);
    const lp = this.filt('lowpass', f * 2, 0.8);
    lp.frequency.setValueAtTime(f * 2, t);
    lp.frequency.linearRampToValueAtTime(f * (3 + 2 * vel), t + 0.04);
    lp.frequency.setTargetAtTime(f * 2.5, t + 0.04, 0.15);
    const o = this.osc('sawtooth', f, t, stop);
    o.detune.setValueAtTime(-30, t); o.detune.linearRampToValueAtTime(0, t + 0.05);
    o.connect(lp); lp.connect(g); g.connect(dest);
  }

  sub(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + dur, 0.004, vel * 0.12, 0.4, 0.6, 0.06);
    const lp = this.filt('lowpass', 700, 0.7);
    this.osc('sine', f, t, stop).connect(lp);
    const tri = this.osc('triangle', f, t, stop), tg = this.gain(0.25);
    tri.connect(tg); tg.connect(lp); lp.connect(g); g.connect(dest);
  }

  bell(t, m, dur, vel, dest) {
    const f = mtof(m);
    const { g, stop } = this.vca(t, t + Math.max(dur, 0.2), 0.001, vel * 0.15, 1.2, 0, 0.6);
    [[1, 1, 2], [2.756, 0.4, 0.8], [5.404, 0.2, 0.4], [8.933, 0.08, 0.15]].forEach(([r, a, d]) => {
      if (f * r > 18000) return;
      const o = this.osc('sine', f * r, t, Math.min(stop, t + d * 5)), pg = this.ctx.createGain();
      pg.gain.setValueAtTime(a, t); pg.gain.setTargetAtTime(0, t, d);
      o.connect(pg); pg.connect(g);
    });
    g.connect(dest);
  }
}

/* -------------------------------------------------- buffers (drums, reverb) */

function renderBuf(ctx, dur, fn, peak = 0.9) {
  const sr = ctx.sampleRate, n = Math.max(1, Math.floor(dur * sr));
  const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  fn(d, sr, n);
  let pk = 0;
  for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i]));
  if (pk > 0) for (let i = 0; i < n; i++) d[i] *= peak / pk;
  return buf;
}
/** One-pole filter helper for buffer rendering. */
function onePole(fc, sr) { const a = 1 - Math.exp(-TAU * fc / sr); let y = 0; return (x) => (y += a * (x - y)); }
function bandNoise(lo, hi, sr) {
  const l1 = onePole(lo, sr), l2 = onePole(lo, sr), h1 = onePole(hi, sr), h2 = onePole(hi, sr);
  return () => { const x = Math.random() * 2 - 1; const lp = h2(h1(x)); return lp - l2(l1(lp)); };
}
function metal(freqs, sr) {
  const ph = freqs.map(() => Math.random());
  return (i) => { let s = 0; for (let k = 0; k < freqs.length; k++) s += ((freqs[k] * i / sr + ph[k]) % 1) < 0.5 ? 1 : -1; return s / freqs.length; };
}

function buildDrums(ctx) {
  const D = {};
  D.kick = renderBuf(ctx, 0.5, (d, sr, n) => {
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, f = 48 + 90 * Math.exp(-t * 28);
      ph += TAU * f / sr;
      d[i] = Math.sin(ph) * Math.exp(-t * 7) * Math.min(1, t * 800) + (Math.random() * 2 - 1) * Math.exp(-t * 300) * 0.12;
    }
 }, 0.45);
  D.snare = renderBuf(ctx, 0.35, (d, sr, n) => {
    const bn = bandNoise(1500, 8000, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] = 0.5 * (Math.sin(TAU * 185 * t) * Math.exp(-t * 30) + 0.5 * Math.sin(TAU * 330 * t) * Math.exp(-t * 45)) + bn() * Math.exp(-t * 16) * 1.4;
    }
  });
  D.brush = renderBuf(ctx, 0.3, (d, sr, n) => {
    const bn = bandNoise(900, 7000, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; d[i] = bn() * (t < 0.004 ? t / 0.004 : Math.exp(-(t - 0.004) * 20)); }
  });
  D.swish = renderBuf(ctx, 0.5, (d, sr, n) => {
    const bn = bandNoise(1200, 5000, sr);
    for (let i = 0; i < n; i++) { const x = i / n; d[i] = bn() * Math.pow(Math.sin(Math.PI * x), 2) * (1 - 0.3 * x); }
  });
  D.ride = renderBuf(ctx, 1.8, (d, sr, n) => {
    const fr = [2952, 3620, 4710, 5280, 6170, 7330].map((f) => [f, Math.random() * TAU]);
    const hp = onePole(1500, sr), bn = bandNoise(4000, 12000, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let s = 0;
      for (const [f, p] of fr) s += Math.sin(TAU * f * t + p);
      s = s / 6 * (0.6 * Math.exp(-t * 2.5) + 0.4 * Math.exp(-t * 18)) + 0.2 * Math.sin(TAU * 5100 * t) * Math.exp(-t * 6);
      s += bn() * 0.25 * Math.exp(-t * 4);
      d[i] = s - hp(s);
    }
  });
  const hat = (dur, decay) => renderBuf(ctx, dur, (d, sr, n) => {
    const mt = metal([205.3, 304.4, 369.6, 522.7, 800, 540].map((f) => f * 1.7), sr);
    const h1 = onePole(6000, sr), h2 = onePole(6000, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr, x = mt(i) * 0.6 + (Math.random() * 2 - 1) * 0.5;
      const a = x - h1(x), b = a - h2(a);
      d[i] = b * Math.exp(-t * decay) * Math.min(1, t * 2000);
    }
  });
  D.hatc = hat(0.09, 70);
  D.hato = hat(0.5, 8);
  D.shaker = renderBuf(ctx, 0.1, (d, sr, n) => {
    const h1 = onePole(4500, sr), h2 = onePole(4500, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr, x = Math.random() * 2 - 1, a = x - h1(x), b = a - h2(a);
      d[i] = b * (t < 0.012 ? t / 0.012 : Math.exp(-(t - 0.012) * 40));
    }
  });
  D.rim = renderBuf(ctx, 0.08, (d, sr, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] = Math.sin(TAU * 1750 * t) * Math.exp(-t * 110) * 0.6 + Math.sin(TAU * 520 * t) * Math.exp(-t * 70) * 0.5 + (Math.random() * 2 - 1) * Math.exp(-t * 250) * 0.4;
    }
  });
  D.wood = renderBuf(ctx, 0.15, (d, sr, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] = (Math.sin(TAU * 1000 * t) * Math.exp(-t * 45) + 0.4 * Math.sin(TAU * 1560 * t) * Math.exp(-t * 60)) * Math.min(1, t * 3000);
    }
  });
  D.clap = renderBuf(ctx, 0.35, (d, sr, n) => {
    const bn = bandNoise(900, 3500, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let e = 0;
      for (const b of [0, 0.011, 0.022]) if (t >= b) e += Math.exp(-(t - b) * 180);
      if (t > 0.03) e += 0.7 * Math.exp(-(t - 0.03) * 22);
      d[i] = bn() * e;
    }
  });
  D.tri = renderBuf(ctx, 1.6, (d, sr, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] = (Math.sin(TAU * 2600 * t) + 0.6 * Math.sin(TAU * 5420 * t) + 0.3 * Math.sin(TAU * 8800 * t)) * Math.exp(-t * 2.2) * Math.min(1, t * 4000);
    }
  });
  D.timp = renderBuf(ctx, 1.8, (d, sr, n) => {
    let ph = 0;
    const lp = onePole(400, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr, f = 98 * (1 + 0.04 * Math.exp(-t * 20));
      ph += TAU * f / sr;
      d[i] = (Math.sin(ph) + 0.4 * Math.sin(ph * 1.5) + 0.25 * Math.sin(ph * 2)) * Math.exp(-t * 2.8) * Math.min(1, t * 600) + lp(Math.random() * 2 - 1) * Math.exp(-t * 30) * 2;
    }
  });
  D.crash = renderBuf(ctx, 2.5, (d, sr, n) => {
    const bn = bandNoise(3000, 14000, sr), mt = metal([302, 457, 611, 783, 1021, 1390], sr);
    for (let i = 0; i < n; i++) { const t = i / sr; d[i] = (bn() + mt(i) * 0.25) * Math.exp(-t * 1.5) * Math.min(1, t * 1500); }
  });
  D.swell = renderBuf(ctx, 0.7, (d, sr, n) => {
    const bn = bandNoise(2500, 12000, sr);
    for (let i = 0; i < n; i++) { const x = i / n; d[i] = bn() * Math.pow(x, 3) * (x > 0.97 ? (1 - x) / 0.03 : 1); }
  });
  return D;
}

/** Stereo reverb impulse: early reflections + exponentially decaying, progressively darker noise. */
function buildImpulse(ctx, seconds, decay, bright = 0.85) {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr), pre = Math.floor(0.012 * sr);
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let y = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr, a = bright * Math.exp(-t * 2.2) + 0.08;
      y += a * ((Math.random() * 2 - 1) - y);
      d[i] = y * Math.exp(-t * 6.9 / decay);
    }
    for (let k = 0; k < 9; k++) {
      const i = pre + Math.floor((0.004 + Math.random() * 0.06) * sr);
      if (i < n) d[i] += (Math.random() < 0.5 ? -1 : 1) * (0.5 - k * 0.04);
    }
    let pk = 0;
    for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i]));
    for (let i = 0; i < n; i++) d[i] *= 0.6 / (pk || 1);
  }
  return buf;
}

/* ----------------------------------------------------------------- grooves */

/** Brushes kit: sweeps, taps on 2 & 4, feathered kick, hi-hat foot; ride when intense. */
function brushes(P, s, o = {}) {
  const { t, beat, sub, I } = s;
  const lv = o.level ?? 1, rideAt = o.rideAt ?? 2;
  if (sub === 0) {
    const per = o.swishBeats ?? 2;
    if (beat % per === 0) P.hit('swish', 'drums', t, 0.55 * lv, clamp(0.5 / (s.beatDur * per), 0.35, 1.6));
    if (beat % 2 === 1) P.hit('brush', 'drums', t, (0.42 + 0.2 * I) * lv);
    if (o.kick !== false) P.hit('kick', 'kick', t, (beat % 2 ? 0.12 : 0.2) * lv);
    if (beat % 2 === 1) P.hit('hatc', 'drums', t, (I >= rideAt ? 0.22 : 0.1) * lv);
  }
  if (I >= rideAt) {
    if (sub === 0) P.hit('ride', 'ride', t, (0.3 + (beat % 2 ? 0.06 : 0)) * lv);
    if (sub === 2 && (o.rideTrip || beat % 2 === 1)) P.hit('ride', 'ride', t, 0.2 * lv);
  }
  if (s.lastBar && beat === s.bpb - 1 && (sub === 0 || sub === 2) && I > 0.15) P.hit('snare', 'drums', t, (sub ? 0.22 : 0.15) * lv);
}

const COMP_SWING = [[[0, 3], [6, 2]], [[4, 2], [12, 2]], [[2, 2], [10, 3]], [[0, 2], [6, 3], [14, 2]], [[6, 2], [14, 2]], [[0, 5], [10, 2]]];

/** Ascending chord-tone arpeggio note #idx in [lo, hi]. */
function arpNote(c, lo, hi, idx, down) {
  const notes = [];
  for (let m = lo; m <= hi; m++) if (c.pcs.includes(pcOf(m))) notes.push(m);
  if (!notes.length) return lo;
  const i = idx % notes.length;
  return down ? notes[notes.length - 1 - i] : notes[i];
}

/* ------------------------------------------------------------------- songs */

const SONGS = {
  menu: {
    id: 'menu', name: 'Lobby Bossa', style: N_('Bossa nova'), bpm: 120, bpb: 4, swing: 0.52, key: 5, mode: 'major', keyName: 'F major',
    rhythm: 'bossa', leadRange: [69, 88], humanize: 0.008, gain: 1.0, verb: 0.9,
    sections: {
      A: ['Fmaj7', 'Fmaj7', 'Gm7', 'C7', 'Am7', 'D7b9', 'Gm7', 'C7'],
      B: ['Bbmaj7', 'Bbm6', 'Am7', 'D7', 'Gm7', 'C7', 'Fmaj7', ['Gm7', 'C7']],
    },
    form: ['A', 'A', 'B', 'A'],
    mix: { bass: { g: 0.95, rev: 0.06 }, gtr: { g: 0.8, pan: -0.25, rev: 0.2 }, lead: { g: 0.75, pan: 0.15, rev: 0.35 },
      perc: { g: 0.5, pan: 0.3, rev: 0.12 }, shaker: { g: 0.35, pan: -0.4, rev: 0.1 }, kick: { g: 0.6, rev: 0 }, pad: { g: 0.6, pan: 0.1, rev: 0.4 } },
    step(P, s) {
      const { t, step, sub, beat, I } = s, sd = s.stepDur;
      if (step === 0) P.bassNote(s, 'bass', 'bass', s.chord.bass, sd * 5.5, 0.85);
      else if (step === 6) P.bassNote(s, 'bass', 'bass', (s.chord.root + 7) % 12, sd * 1.8, 0.6);
      else if (step === 8) P.bassNote(s, 'bass', 'bass', s.changed ? s.chord.bass : (s.chord.root + 7) % 12, sd * 5.5, 0.8);
      else if (step === 14) P.bassNote(s, 'bass', 'bass', s.nextBeatChord.bass, sd * 1.8, 0.6);
      const gp = s.bar % 2 === 0 ? [0, 6, 12] : [4, 10];
      if (gp.includes(step)) P.strum('nylon', 'gtr', t, P.voicing('gtr', s.chord, { lo: 53, hi: 70, max: 4 }), sd * 3.4, step % 4 ? 0.5 : 0.62, 0.011);
      const clave = s.bar % 2 === 0 ? [0, 6, 12] : [4, 8];
      if (clave.includes(step)) P.hit('rim', 'perc', t, 0.3);
      if (sub % 2 === 0) P.hit('shaker', 'shaker', t, sub === 0 ? 0.16 : 0.24);
      else if (I > 0.3) P.hit('shaker', 'shaker', t, 0.1);
      if (step === 0 || step === 8) P.hit('kick', 'kick', t, 0.32);
      if (step === 6 || step === 14) P.hit('kick', 'kick', t, 0.16);
      if (I > 0.5 && sub === 0 && beat % 2) P.hit('hatc', 'perc', t, 0.12);
      P.lead(s, 'flute', 'lead');
      if (I > 0.45 && step === 0) P.chord('strings', 'pad', t, P.voicing('pad', s.chord, { lo: 57, hi: 74, max: 4 }), s.beatDur * 3.9, 0.4 + (I - 0.45));
    },
  },

  vegas: {
    id: 'vegas', name: 'Neon Lounge Swing', style: N_('Lounge swing'), bpm: 132, bpb: 4, swing: 0.64, key: 10, mode: 'major', keyName: 'B♭ major',
    rhythm: 'swing', leadRange: [65, 84], humanize: 0.009, gain: 1.0, verb: 0.8,
    sections: {
      A: [['Bb6', 'G7'], ['Cm7', 'F7'], ['Dm7', 'G7'], ['Cm7', 'F7'], ['Fm7', 'Bb7'], ['Ebmaj7', 'Ebm6'], ['Dm7', 'G7'], ['Cm7', 'F7']],
      B: ['D7', 'D7', 'G7', 'G7', 'C7', 'C7', 'Cm7', 'F7'],
    },
    form: ['A', 'A', 'B', 'A'],
    mix: { bass: { g: 0.95, rev: 0.06 }, piano: { g: 0.75, pan: -0.25, rev: 0.18 }, lead: { g: 0.8, pan: 0.2, rev: 0.3 },
      drums: { g: 0.65, pan: 0.15, rev: 0.12 }, ride: { g: 0.45, pan: -0.3, rev: 0.12 }, kick: { g: 0.6, rev: 0 }, brass: { g: 0.7, pan: 0.05, rev: 0.25 } },
    step(P, s) {
      const { t, step, sub, I } = s, sd = s.stepDur;
      P.walk(s, 'bass', 'bass', 31, 50, 0.85);
      if (step === 0) P.state.comp = pick(P.rng, COMP_SWING);
      for (const [st, len] of P.state.comp || []) {
        if (st !== step) continue;
        const ch = sub === 2 && s.nextBeatChord !== s.chord ? s.nextBeatChord : s.chord;
        P.chord('piano', 'piano', t, P.voicing('piano', ch, { lo: 52, hi: 71, rootless: true, max: 4 }), sd * len, 0.5 + 0.1 * P.rng());
      }
      brushes(P, s, { rideAt: 0.35 });
      P.lead(s, 'vibes', 'lead');
      if (I > 0.55) {
        const hits = s.lastBar ? [0, 6, 12] : s.secBar % 2 ? [6] : [];
        if (hits.includes(step)) P.chord('brass', 'brass', t, P.voicing('brass', s.chord, { lo: 57, hi: 76, max: 4 }), sd * (step === 12 ? 3 : 1.5), 0.45 + 0.4 * (I - 0.55));
      }
    },
  },

  kitchen: {
    id: 'kitchen', name: 'Kitchen Musette', style: N_('Jazz manouche / musette'), bpm: 144, bpb: 4, swing: 0.6, key: 9, mode: 'harmonic', keyName: 'A minor',
    rhythm: 'swing', leadRange: [62, 81], humanize: 0.008, gain: 1.0, verb: 0.55,
    sections: {
      A: ['Am6', 'Am6', 'Dm6', 'Dm6', 'E7', 'E7', 'Am6', ['Bm7b5', 'E7']],
      B: ['Dm6', 'Dm6', 'Am6', 'Am6', 'F7', 'E7', 'Am6', 'E7'],
    },
    form: ['A', 'A', 'B', 'A'],
    mix: { bass: { g: 0.95, rev: 0.05 }, gtr: { g: 0.75, pan: -0.3, rev: 0.12 }, lead: { g: 0.8, pan: 0.2, rev: 0.22 },
      lead2: { g: 0.6, pan: -0.1, rev: 0.3 }, drums: { g: 0.5, pan: 0.2, rev: 0.1 } },
    step(P, s) {
      const { t, sub, beat, I } = s, sd = s.stepDur;
      if (sub === 0) {
        const v = P.voicing('gtr', s.chord, { lo: 52, hi: 68, max: 4 });
        const acc = beat % 2 === 1;
        P.strum('manouche', 'gtr', t, v, sd * (acc ? 1.3 : 2.2), acc ? 0.62 : 0.4, 0.009);
      }
      if (I > 0.5 && sub === 3 && beat % 2 === 1) P.strum('manouche', 'gtr', t, P.voicings.gtr || [], sd * 0.8, 0.18, 0.006, true);
      if (I > 0.4 || s.sec === 'B') P.walk(s, 'bass', 'bass', 33, 50, 0.8); else P.twoFeel(s, 'bass', 'bass', 33, 50, 0.85);
      P.lead(s, 'accordion', 'lead');
      if (I > 0.62) P.lead(s, 'violin', 'lead2', { transpose: 12, vel: 0.55 });
      if (I > 0.5) brushes(P, s, { level: 0.6, kick: false });
    },
  },

  cellar: {
    id: 'cellar', name: 'Cellar Blues', style: N_('Slow minor blues'), bpm: 64, bpb: 4, swing: 0.67, key: 0, mode: 'blues', keyName: 'C minor',
    rhythm: 'blues', leadRange: [58, 77], humanize: 0.012, gain: 1.0, verb: 1.25,
    sections: {
      A: ['Cm7', 'Fm7', 'Cm7', 'Cm7', 'Fm7', 'Fm7', 'Cm7', 'Cm7', 'Ab7', 'G7#9', 'Cm7', ['Ab7', 'G7#9']],
      B: ['Cm9', 'Fm9', 'Cm9', 'C7#9', 'Fm9', 'Fm9', 'Cm9', 'Am7b5', 'Ab7', 'G7#9', 'Cm9', ['Dm7b5', 'G7#9']],
    },
    form: ['A', 'B'],
    mix: { bass: { g: 0.95, rev: 0.1 }, organ: { g: 0.55, pan: -0.2, rev: 0.3 }, piano: { g: 0.6, pan: 0.25, rev: 0.3 },
      lead: { g: 0.85, pan: 0.05, rev: 0.4 }, drums: { g: 0.6, pan: 0.15, rev: 0.25 }, ride: { g: 0.4, pan: -0.3, rev: 0.25 }, kick: { g: 0.6, rev: 0.05 } },
    step(P, s) {
      const { t, sub, beat, I } = s, sd = s.stepDur;
      if (sub === 0 && (s.changed || s.step === 0)) {
        P.chord('organ', 'organ', t, P.voicing('organ', s.chord, { lo: 53, hi: 70, max: 4, rootless: true }), sd * Math.min(s.chordSteps, s.S - s.step) * 0.98, 0.6 + 0.2 * I);
      }
      if (sub === 0 && beat % 2 === 1) P.chord('epiano', 'piano', t, P.voicing('piano', s.chord, { lo: 58, hi: 76, max: 4, rootless: true }), sd * 2.5, 0.42);
      if (I > 0.35 && sub === 2 && beat % 2 === 1) P.chord('epiano', 'piano', t, P.voicings.piano || [], sd * 1.2, 0.3);
      P.walk(s, 'bass', 'bass', 28, 48, 0.8);
      brushes(P, s, { swishBeats: 1, rideAt: 0.6, rideTrip: true });
      P.lead(s, 'sax', 'lead');
    },
  },

  saloon: {
    id: 'saloon', name: 'Honky-Tonk Saloon', style: N_('Ragtime / honky-tonk piano'), bpm: 100, bpb: 4, swing: 0.56, key: 7, mode: 'major', keyName: 'G major',
    rhythm: 'rag', leadRange: [67, 86], humanize: 0.01, gain: 1.0, verb: 0.5,
    sections: {
      A: ['G', 'G', 'A7', 'A7', 'D7', 'D7', 'G', 'D7'],
      B: ['C', 'C#dim7', 'G/D', 'E7', 'A7', 'D7', 'G', 'D7'],
    },
    form: ['A', 'A', 'B', 'A'],
    mix: { lh: { g: 0.85, pan: -0.15, rev: 0.15 }, rh: { g: 0.8, pan: 0.15, rev: 0.18 }, banjo: { g: 0.55, pan: -0.45, rev: 0.12 }, perc: { g: 0.45, pan: 0.4, rev: 0.1 } },
    step(P, s) {
      const { t, sub, beat, I } = s, sd = s.stepDur;
      if (sub === 0) {
        if (beat % 2 === 0) {
          const m = P.bassPitch(beat === 0 || s.changed ? s.chord.bass : (s.chord.root + 7) % 12, 40, 52);
          P.note('honky', 'lh', t, m, sd * 3, 0.62);
          P.note('honky', 'lh', t, m - 12, sd * 3, 0.5);
        } else {
          P.chord('honky', 'lh', t, P.voicing('lh', s.chord, { lo: 55, hi: 67, max: 3 }), sd * 2.2, 0.45);
        }
      }
      P.lead(s, 'honky', 'rh', { double: -12 });
      if (I > 0.35 && (sub === 0 && beat % 2 === 1 || I > 0.6 && sub === 2)) P.strum('banjo', 'banjo', t, P.voicing('banjo', s.chord, { lo: 57, hi: 71, max: 4 }), sd * 1.5, sub ? 0.25 : 0.4, 0.007);
      if (I > 0.6) {
        if (sub === 2) P.hit('shaker', 'perc', t, 0.25);
        if (sub === 0 && beat % 2) P.hit('wood', 'perc', t, 0.3);
      }
    },
  },

  riverboat: {
    id: 'riverboat', name: 'Riverboat Stomp', style: N_('Dixieland'), bpm: 176, bpb: 4, swing: 0.6, key: 0, mode: 'major', keyName: 'C major',
    rhythm: 'swing', leadRange: [60, 79], humanize: 0.008, gain: 1.25, verb: 0.6,
    sections: {
      A: ['C', 'C', 'G7', 'G7', 'G7', 'G7', 'C', 'C7'],
      B: ['F', 'F#dim7', 'C/G', 'A7', 'D7', 'G7', 'C', ['Dm7', 'G7']],
    },
    form: ['A', 'B', 'A', 'B'],
    mix: { banjo: { g: 0.6, pan: -0.35, rev: 0.12 }, tuba: { g: 0.9, rev: 0.08 }, lead: { g: 0.8, pan: 0.1, rev: 0.25 },
      clar: { g: 0.55, pan: 0.4, rev: 0.25 }, bone: { g: 0.55, pan: -0.3, rev: 0.25 }, drums: { g: 0.55, pan: 0.2, rev: 0.12 }, kick: { g: 0.6, rev: 0 }, perc: { g: 0.4, pan: -0.2, rev: 0.1 } },
    step(P, s) {
      const { t, sub, beat, I } = s, sd = s.stepDur;
      if (sub === 0) P.strum('banjo', 'banjo', t, P.voicing('banjo', s.chord, { lo: 55, hi: 70, max: 4 }), sd * 1.8, beat % 2 ? 0.5 : 0.36, 0.007);
      P.twoFeel(s, 'tuba', 'tuba', 29, 46, 0.85, 1.4);
      P.lead(s, 'brass', 'lead');
      if (I > 0.4 && (sub === 0 || sub === 2)) P.noodle(s, 'clarinet', 'clar', 70, 86, 0.36);
      if (I > 0.65 && s.changed && sub === 0) P.note('brass', 'bone', t, near(s.chord.pcs[1], 54, 46, 60), sd * Math.min(s.chordSteps, 32) * 0.85, 0.45);
      if (sub === 0) {
        if (beat % 2) { P.hit('snare', 'drums', t, 0.2); P.hit('hatc', 'drums', t, 0.18); } else P.hit('kick', 'kick', t, 0.3);
      }
      if (I > 0.5 && sub === 2) P.hit('rim', 'perc', t, 0.14);
      if (s.lastBar && beat === 3 && (sub === 0 || sub === 2)) P.hit('snare', 'drums', t, 0.25);
    },
  },

  montecarlo: {
    id: 'montecarlo', name: 'Valse de Monte-Carlo', style: N_('Viennese-style waltz'), bpm: 150, bpb: 3, swing: 0.5, key: 2, mode: 'major', keyName: 'D major',
    rhythm: 'waltz', leadRange: [67, 88], humanize: 0.01, gain: 1.35, verb: 1.1,
    sections: {
      A: ['D', 'D', 'Em7', 'A7', 'A7', 'Em7', 'A7', 'D', 'D', 'D7', 'G', 'Gm6', 'D/A', 'B7', 'Em7', 'A7'],
      B: ['D', 'Bm', 'Em', 'A7', 'A7', 'A7', 'D', 'D', 'Bm', 'F#7', 'Bm', 'Bm', 'Em7', 'A7', 'D', 'A7'],
    },
    form: ['A', 'B'],
    mix: { bass: { g: 0.85, pan: -0.1, rev: 0.25 }, pah: { g: 0.65, pan: 0.2, rev: 0.3 }, pad: { g: 0.6, pan: -0.15, rev: 0.4 },
      lead: { g: 0.8, pan: 0.05, rev: 0.4 }, harp: { g: 0.6, pan: -0.35, rev: 0.4 }, perc: { g: 0.35, pan: 0.4, rev: 0.4 } },
    step(P, s) {
      const { t, sub, beat, I } = s, sd = s.stepDur;
      if (sub === 0) {
        if (beat === 0) {
          const m = P.bassPitch(s.changed || s.bar % 2 === 0 ? s.chord.bass : (s.chord.root + 7) % 12, 38, 52);
          P.note('pizz', 'bass', t, m, sd * 3, 0.8);
          P.note('bass', 'bass', t, m, sd * 3, 0.5);
        } else {
          P.chord('pizz', 'pah', t, P.voicing('pah', s.chord, { lo: 57, hi: 72, max: 3 }), sd * 2, beat === 1 ? 0.42 : 0.34);
        }
        if (s.changed) P.chord('strings', 'pad', t, P.voicing('pad', s.chord, { lo: 50, hi: 67, max: 4 }), sd * Math.min(s.chordSteps, 48) * 0.97, 0.3 + 0.45 * I, { attack: 0.4 });
      }
      P.lead(s, 'violin', 'lead');
      if (I > 0.55 && (sub === 0 || sub === 2)) P.note('harp', 'harp', t, arpNote(s.chord, 62, 86, beat * 2 + sub / 2, s.bar % 2 === 1), sd * 6, 0.35);
      if (I > 0.75 && s.step === 0 && s.bar % 2 === 0) P.hit('tri', 'perc', t, 0.18);
    },
  },

  speakeasy: {
    id: 'speakeasy', name: 'Speakeasy Charleston', style: N_('Hot jazz / Charleston'), bpm: 168, bpb: 4, swing: 0.62, key: 3, mode: 'major', keyName: 'E♭ major',
    rhythm: 'swing', leadRange: [62, 80], humanize: 0.008, gain: 1.0, verb: 0.65,
    sections: {
      A: ['Eb6', 'C7', 'F7', 'Bb7', 'Eb6', 'C7', 'F7', 'Bb7'],
      B: ['Ab6', 'Abm6', 'Eb6', 'C7', 'F7', 'F7', 'Bb7', 'Bb7'],
    },
    form: ['A', 'A', 'B', 'A'],
    mix: { bass: { g: 0.95, rev: 0.06 }, piano: { g: 0.7, pan: -0.25, rev: 0.18 }, lead: { g: 0.85, pan: 0.15, rev: 0.28 },
      clar: { g: 0.5, pan: 0.4, rev: 0.3 }, brass: { g: 0.6, pan: -0.05, rev: 0.25 }, drums: { g: 0.6, pan: 0.15, rev: 0.12 }, ride: { g: 0.4, pan: -0.3, rev: 0.12 }, kick: { g: 0.6, rev: 0 } },
    step(P, s) {
      const { t, step, sub, beat, I } = s, sd = s.stepDur;
      if (sub === 0 && beat % 2 === 1) P.chord('piano', 'piano', t, P.voicing('piano', s.chord, { lo: 55, hi: 70, max: 4 }), sd * 2, 0.5);
      if (sub === 0 && beat === 0) P.note('piano', 'piano', t, P.bassPitch(s.chord.bass, 43, 54, true), sd * 2.5, 0.35);
      if (s.sec === 'B' || I > 0.4) P.walk(s, 'bass', 'bass', 31, 50, 0.8); else P.twoFeel(s, 'bass', 'bass', 31, 50, 0.85);
      brushes(P, s, { rideAt: 0.5 });
      if ((step === 0 || step === 6) && s.secBar % 2 === 0) P.hit('kick', 'kick', t, 0.3);
      P.lead(s, 'mute', 'lead');
      if (I > 0.7) { if (sub === 0 || sub === 2) P.noodle(s, 'clarinet', 'clar', 67, 84, 0.32); }
      else if (I > 0.35 && s.changed && sub === 0) P.note('clarinet', 'clar', t, near((s.chord.root + 7) % 12, 74, 67, 82), sd * Math.min(s.chordSteps, 32) * 0.9, 0.4);
      if (I > 0.6 && s.secBar % 2 === 1 && (step === 0 || step === 6)) P.chord('brass', 'brass', t, P.voicing('brass', s.chord, { lo: 58, hi: 76, max: 4 }), sd * 1.5, 0.5);
    },
  },

  penthouse: {
    id: 'penthouse', name: 'Skyline Deep House', style: N_('Chill deep house'), bpm: 118, bpb: 4, swing: 0.5, key: 5, mode: 'minor', keyName: 'F minor',
    rhythm: 'house', leadRange: [72, 88], humanize: 0.002, gain: 1.0, verb: 0.8,
    sections: {
      A: ['Fm9', 'Dbmaj9', 'Bbm9', 'C7sus', 'Fm9', 'Dbmaj9', 'Bbm9', 'Cm7'],
      B: ['Dbmaj9', 'Eb6', 'Cm7', 'Fm9', 'Dbmaj9', 'Eb6', 'Abmaj7', 'C7sus'],
    },
    form: ['A', 'B', 'A', 'B'],
    mix: { kick: { g: 0.75, rev: 0 }, clap: { g: 0.45, pan: 0.05, rev: 0.25 }, hat: { g: 0.4, pan: 0.3, rev: 0.08 }, shaker: { g: 0.3, pan: -0.35, rev: 0.08 },
      bass: { g: 0.85, rev: 0 }, keys: { g: 0.65, pan: -0.2, rev: 0.3 }, pad: { g: 0.55, pan: 0.15, rev: 0.45 }, arp: { g: 0.45, pan: 0.35, rev: 0.35 },
      lead: { g: 0.6, pan: -0.1, rev: 0.45 }, drums: { g: 0.4, rev: 0.3 } },
    step(P, s) {
      const { t, step, sub, beat, I } = s, sd = s.stepDur;
      if (sub === 0) P.hit('kick', 'kick', t, 0.55);
      if (sub === 0 && beat % 2) P.hit('clap', 'clap', t, 0.38);
      if (sub === 2) P.hit('hato', 'hat', t, 0.2 + 0.1 * I);
      if (I > 0.3 && sub % 2) P.hit('hatc', 'hat', t, sub === 3 ? 0.16 : 0.1);
      if (I > 0.55) P.hit('shaker', 'shaker', t, sub === 2 ? 0.14 : 0.08);
      const bp = { 0: [0, 3], 6: [0, 2], 10: [12, 2], 14: [7, 2] }[step];
      if (bp) P.note('sub', 'bass', t, 29 + pcOf(s.chord.bass - 29) + bp[0], sd * bp[1] * 0.85, 0.8);
      const stabs = s.bar % 2 === 0 ? [[3, 3], [10, 4]] : [[0, 3], [6, 2], [11, 4]];
      for (const [st, len] of stabs) if (st === step) P.chord('epiano', 'keys', t, P.voicing('keys', s.chord, { lo: 55, hi: 72, max: 4, rootless: true }), sd * len, 0.5);
      if (step === 0) P.chord('strings', 'pad', t, P.voicing('pad', s.chord, { lo: 53, hi: 70, max: 4 }), s.beatDur * 3.95, 0.3 + 0.2 * I, { attack: 0.5, cutoff: 1400 + 2500 * I, release: 1 });
      if ((I > 0.5 && sub % 2 === 0) || (I > 0.8 && sub % 2 === 1)) P.note('pluck', 'arp', t, arpNote(s.chord, 60, 84, (step >> (I > 0.8 ? 0 : 1)), s.bar % 2 === 1), sd * 1.5, 0.32);
      if (s.sec === 'B' || s.loop % 2 === 1) P.lead(s, 'bell', 'lead');
      if (I > 0.7 && step === 0 && s.secBar === 0) P.hit('crash', 'drums', t, 0.22);
    },
  },
};

/** The song of each world, and who may play its tune. */
const WORLD_SONGS = {
  title: { song: 'menu', name: N_('Clubhouse Bossa'), leads: ['flute'] },
  garden: { song: 'saloon', name: N_('Rhubarb Rag'), leads: [null, 'clarinet', 'banjo', 'pizz', 'flute', 'accordion'] },
  pirate: { song: 'kitchen', name: N_('The Leaky Shanty'), leads: [null, 'violin', 'banjo', 'clarinet', 'flute', 'brass'] },
  candy: { song: 'speakeasy', name: N_('Sugar Rush Charleston'), leads: [null, 'vibes', 'clarinet', 'bell', 'pizz', 'flute'] },
  haunt: { song: 'cellar', name: N_('Boo Boo Blues'), leads: [null, 'organ', 'clarinet', 'vibes', 'violin', 'organ'] },
  frost: { song: 'montecarlo', name: N_('Waltz of the Moose'), leads: [null, 'bell', 'flute', 'violin', 'harp', 'clarinet'] },
  dino: { song: 'riverboat', name: N_('Jurassic Stomp'), leads: [null, 'tuba', 'brass', 'clarinet', 'sax', 'banjo'] },
  space: { song: 'penthouse', name: N_('Low Gravity Groove'), leads: [null, 'flute', 'vibes', 'epiano', 'bell', 'organ'] },
  casino: { song: 'vegas', name: N_('All In Swing'), leads: [null, 'sax', 'piano', 'brass', 'vibes', 'clarinet'] },
};
const SHIFTS = [0, 2, -3, 5, -1, 3], TEMPI = [1, 0.95, 1.05, 0.98, 1.08, 1.12];
/** A little something of each world on top of the band. */
const SPICE = {
  frost: (P, s) => { if (s.sub === 0) P.hit('tri', 'spice', s.t, s.beat ? 0.05 : 0.1); if (s.sub === 2) P.hit('shaker', 'spice', s.t, 0.12); },
  candy: (P, s) => { if (s.secBar % 2 && s.sub % 2 === 0) P.note('bell', 'spice', s.t, 84 + ((s.chord.core[(s.step / 2) % s.chord.core.length] - 0 + 12) % 12), s.stepDur, 0.16); },
  haunt: (P, s) => { if (s.step === 0 && s.secBar % 2 === 0) P.note('organ', 'spice', s.t, 36 + s.chord.root, s.beatDur * 7, 0.16); if (s.step === 12 && s.secBar % 4 === 3) P.note('bell', 'spice', s.t, 60 + s.chord.root, 2, 0.3); },
  pirate: (P, s) => { if (s.sub === 0 && s.beat % 2) P.hit('clap', 'spice', s.t, 0.12); },
  dino: (P, s) => { if (s.step === 0 || (s.step === 10 && s.secBar % 2)) P.hit('timp', 'spice', s.t, 0.35); },
  space: (P, s) => { if (s.sub % 2 === 0) P.note('pluck', 'spice', s.t, 72 + s.chord.core[(s.step / 2 + s.secBar) % s.chord.core.length], s.stepDur, 0.14); },
  casino: (P, s) => { if (s.lastBar && s.sub % 2 === 0) P.note('bell', 'spice', s.t, 84 + s.chord.core[(s.step / 2) % s.chord.core.length], s.stepDur, 0.2); },
};
const arranged = new Map();
/** 'garden:3' → the garden's song as played on its third hole. */
function arrange(track) {
  if (arranged.has(track)) return arranged.get(track);
  const [w, n = 1] = String(track).split(':'), W = WORLD_SONGS[w] || WORLD_SONGS.title, base = SONGS[W.song], k = Math.max(0, (+n || 1) - 1), i = k % 6;
  const song = { ...base, id: `${base.id}:${k || ''}`, track, world: w, shift: SHIFTS[i], key: pcOf(base.key + SHIFTS[i]), bpm: base.bpm * TEMPI[i], voice: W.leads[i % W.leads.length], leadRange: base.leadRange.map((m) => m + (SHIFTS[i] > 2 ? 2 : SHIFTS[i])) };
  if (k % 2 && base.form.length > 3) song.form = [...base.form.slice(1), base.form[0]];
  arranged.set(track, song);
  return song;
}

/* ------------------------------------------------------------- song player */

function flatten(song) {
  const S = song.bpb * 4, out = [], occ = {};
  for (const sec of song.form) {
    const o = (occ[sec] = (occ[sec] ?? -1) + 1);
    const defs = song.sections[sec];
    defs.forEach((d, i) => {
      const arr = Array.isArray(d) ? d : [d];
      const len = S / arr.length;
      out.push({ sec, i, len: defs.length, occ: o, chords: arr.map((sym, k) => ({ c: chord(sym, song.shift), from: k * len, to: (k + 1) * len })) });
    });
  }
  return out;
}
const chordIn = (bar, step) => (bar.chords.find((c) => step >= c.from && step < c.to) || bar.chords[0]).c;

class SongPlayer {
  constructor(eng, song, when, fadeIn) {
    const ctx = (this.ctx = eng.ctx);
    this.e = eng; this.song = song; this.S = song.bpb * 4;
    this.bars = flatten(song);
    this.mel = {};
    for (const sec of Object.keys(song.sections)) this.mel[sec] = [genMelody(song, sec, 0), genMelody(song, sec, 1)];
    this.rng = rngFrom(hashStr(song.id) ^ 0x9e3779b9);
    this.state = {}; this.voicings = {}; this.ch = {};
    this.lastBass = null; this.walkDir = 1; this.nd = null; this.ndDir = 1;
    this.prevChord = null; this.velScale = 1;
    this.barIdx = 0; this.beat = 0; this.sub = 0; this.loop = 0; this.barCount = 0;
    this.beatDur = 60 / song.bpm; this.beatStart = when; this.nextTime = when; this.stopAt = 0;
    const lvl = song.gain ?? 1;
    this.dry = ctx.createGain(); this.wet = ctx.createGain();
    for (const [g, v] of [[this.dry, lvl], [this.wet, lvl * (song.verb ?? 1)]]) {
      g.gain.setValueAtTime(0, Math.max(0, when - 0.01));
      g.gain.linearRampToValueAtTime(v, when + fadeIn);
    }
    this.dry.connect(eng.musicBus); this.wet.connect(eng.musicVerb);
  }

  fadeOut(t, dur) {
    for (const g of [this.dry, this.wet]) {
      const p = g.gain;
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); }
      p.setTargetAtTime(0, t, dur / 5);
    }
    this.stopAt = t + dur;
  }

  dispose() { try { this.dry.disconnect(); this.wet.disconnect(); } catch { /* already gone */ } }

  channel(name) {
    let c = this.ch[name];
    if (c) return c;
    const ctx = this.ctx, m = (this.song.mix && this.song.mix[name]) || {};
    c = ctx.createGain(); c.gain.value = m.g ?? 0.7;
    let out = c;
    if (m.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = m.pan; c.connect(p); out = p; }
    out.connect(this.dry);
    const rv = m.rev ?? 0.2;
    if (rv > 0) { const r = ctx.createGain(); r.gain.value = rv; out.connect(r); r.connect(this.wet); }
    return (this.ch[name] = c);
  }

  pump(until) {
    const now = this.ctx.currentTime;
    let guard = 0;
    while (this.nextTime < until && guard++ < 4096) {
      if (this.stopAt && this.nextTime >= this.stopAt) return;
      this._step(this.nextTime >= now - 0.03);
    }
  }

  _step(play) {
    const song = this.song, S = this.S, bar = this.bars[this.barIdx], step = this.beat * 4 + this.sub;
    const I = this.e._smoothI();
    this.velScale = 0.85 + 0.25 * I;
    const ch = chordIn(bar, step);
    const changed = ch !== this.prevChord;
    this.prevChord = ch;
    if (play) {
      const self = this, bi = this.barIdx;
      const nb = step + 4 < S ? chordIn(bar, step + 4) : chordIn(this.bars[(bi + 1) % this.bars.length], step + 4 - S);
      const s = {
        t: this.nextTime, step, beat: this.beat, sub: this.sub, S, bpb: song.bpb,
        bar: this.barCount, sec: bar.sec, secBar: bar.i, secLen: bar.len, occ: bar.occ, loop: this.loop,
        lastBar: bar.i === bar.len - 1, I, beatDur: this.beatDur, stepDur: this.beatDur / 4,
        chord: ch, changed, nextBeatChord: nb, barRef: bar,
        get chordSteps() { return self._chordRun(bi, step, ch); },
      };
      try { song.step(this, s); SPICE[song.world]?.(this, s); } catch { /* a bad step must never kill the music */ }
    }
    this.sub++;
    if (this.sub === 4) {
      this.sub = 0; this.beat++;
      this.beatStart += this.beatDur;
      this.beatDur = 60 / (song.bpm * (1 + 0.06 * I));
      if (this.beat === song.bpb) {
        this.beat = 0; this.barIdx++; this.barCount++;
        if (this.barIdx >= this.bars.length) { this.barIdx = 0; this.loop++; }
      }
    }
    const r = song.swing;
    this.nextTime = this.beatStart + this.beatDur * [0, r / 2, r, r + (1 - r) / 2][this.sub];
  }

  _chordRun(bi, step, c) {
    let n = 0, st = step, b = bi;
    while (n < this.S * 4) {
      if (chordIn(this.bars[b], st) !== c) break;
      n++; st++;
      if (st >= this.S) { st = 0; b = (b + 1) % this.bars.length; }
    }
    return n;
  }

  /* --- helpers used by song step functions --- */

  note(inst, ch, t, m, dur, vel, opt) {
    const fn = this.e.synth[inst];
    if (typeof fn !== 'function') return;
    const jit = (this.rng() - 0.5) * 2 * this.song.humanize;
    const v = clamp(vel * (0.92 + this.rng() * 0.16) * this.velScale, 0.05, 1.2);
    fn.call(this.e.synth, Math.max(this.ctx.currentTime, t + jit), m, Math.max(0.03, dur), v, this.channel(ch), opt || {});
  }

  chord(inst, ch, t, notes, dur, vel, opt) { for (const m of notes) this.note(inst, ch, t, m, dur, vel, opt); }

  strum(inst, ch, t, notes, dur, vel, spread, up = false) {
    const order = up ? notes.slice().reverse() : notes;
    order.forEach((m, i) => this.note(inst, ch, t + i * spread, m, dur - i * spread, vel * (1 - i * 0.04)));
  }

  hit(name, ch, t, vel, rate = 1) {
    const buf = this.e.drums && this.e.drums[name];
    if (!buf) return;
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate * (0.97 + this.rng() * 0.06);
    g.gain.value = clamp(vel * (0.9 + this.rng() * 0.2) * this.velScale, 0, 1.5);
    src.connect(g); g.connect(this.channel(ch));
    src.start(Math.max(ctx.currentTime, t + (this.rng() - 0.5) * this.song.humanize));
  }

  /** Voice-led chord voicing inside [lo, hi]; remembers the previous voicing per key. */
  voicing(key, c, { lo = 52, hi = 70, rootless = false, max = 4 } = {}) {
    let ivs = c.ivs.slice();
    if (rootless && ivs.length >= 4) ivs = ivs.filter((i) => i !== 0);
    while (ivs.length > max) {
      const k = ivs.indexOf(7);
      ivs.splice(k >= 0 ? k : ivs.indexOf(0) >= 0 ? ivs.indexOf(0) : ivs.length - 1, 1);
    }
    const pcs = ivs.map((i) => (c.root + i) % 12), prev = this.voicings[key], mid = (lo + hi) / 2;
    let best = null, bs = 1e9;
    for (let r = 0; r < pcs.length; r++) {
      const order = pcs.slice(r).concat(pcs.slice(0, r));
      const v = [near(order[0], lo + 5, lo, lo + 11)];
      for (let k = 1; k < order.length; k++) { let m = v[k - 1] + 1; while (pcOf(m) !== order[k]) m++; v.push(m); }
      if (v[v.length - 1] > hi + 2) continue;
      let sc = Math.abs(avg(v) - mid) * 0.35;
      if (prev) for (const m of v) { let d = 99; for (const q of prev) d = Math.min(d, Math.abs(m - q)); sc += d; }
      for (let k = 1; k < v.length; k++) if (v[k] - v[k - 1] === 1) sc += 2.5;
      if (sc < bs) { bs = sc; best = v; }
    }
    if (!best) best = pcs.map((pc) => near(pc, mid, lo, hi + 12)).sort((a, b) => a - b);
    return (this.voicings[key] = best);
  }

  bassPitch(pc, lo, hi, fixed = false) {
    const m = fixed ? lo + pcOf(pc - lo) : near(pc, this.lastBass ?? (lo + hi) / 2, lo, hi);
    if (!fixed) this.lastBass = m;
    return m;
  }

  bassNote(s, ch, inst, pc, dur, vel, lo = 36, hi = 52) {
    this.note(inst, ch, s.t, this.bassPitch(pc, lo, hi), dur, vel);
  }

  /** Walking quarter-note bass with chromatic/fifth approaches into chord changes. */
  walk(s, ch, inst, lo, hi, vel) {
    if (s.sub !== 0) return;
    const prev = this.lastBass ?? Math.round((lo + hi) / 2);
    const ref = prev * 0.7 + ((lo + hi) / 2) * 0.3;
    const cur = s.chord, nxt = s.nextBeatChord;
    let m;
    if (s.changed || (s.beat === 0 && this.rng() < 0.6)) m = near(cur.bass, ref, lo, hi);
    else if (nxt !== cur) {
      const tgt = near(nxt.bass, ref, lo + 1, hi - 1), r = this.rng();
      m = r < 0.4 ? tgt - 1 : r < 0.75 ? tgt + 1 : tgt + 7 <= hi ? tgt + 7 : tgt - 5;
    } else {
      const pool = new Set(cur.core);
      pool.add((cur.root + 2) % 12);
      let best = null, bs = 1e9;
      for (let x = prev - 5; x <= prev + 5; x++) {
        if (x < lo || x > hi || x === prev || !pool.has(pcOf(x))) continue;
        const sc = Math.abs(x - (prev + this.walkDir * 3)) + this.rng() * 2.5;
        if (sc < bs) { bs = sc; best = x; }
      }
      m = best ?? near(cur.root, ref, lo, hi);
    }
    m = clamp(m, lo, hi);
    if (m >= hi - 2) this.walkDir = -1; else if (m <= lo + 2) this.walkDir = 1; else if (this.rng() < 0.25) this.walkDir *= -1;
    this.note(inst, ch, s.t, m, s.beatDur * 0.95, vel * (s.beat % 2 ? 0.88 : 1));
    this.lastBass = m;
  }

  /** Two-beat bass: root on 1, fifth on 3 (root again if the chord changes). */
  twoFeel(s, ch, inst, lo, hi, vel, beats = 1.7) {
    if (s.sub !== 0 || s.beat % 2 !== 0) return;
    const pc = s.beat === 0 || s.changed ? s.chord.bass : (s.chord.root + 7) % 12;
    this.note(inst, ch, s.t, this.bassPitch(pc, lo, hi), s.beatDur * beats, vel * (s.beat === 0 ? 1 : 0.85));
  }

  /** Improvised chord-tone obbligato line (clarinet style). */
  noodle(s, inst, ch, lo, hi, vel) {
    if (this.rng() < 0.18) return;
    const prev = this.nd ?? Math.round((lo + hi) / 2);
    let m = null;
    for (let k = 1; k <= 5 && m === null; k++) {
      const x = prev + this.ndDir * k;
      if (x >= lo && x <= hi && s.chord.pcs.includes(pcOf(x))) m = x;
    }
    if (m === null) { this.ndDir *= -1; m = near(s.chord.root, prev, lo, hi); }
    if (this.rng() < 0.15) this.ndDir *= -1;
    this.nd = m;
    this.note(inst, ch, s.t, m, s.stepDur * 1.8, vel * (s.sub === 0 ? 1 : 0.8));
  }

  /** Play the generated melody notes that start on this step. */
  lead(s, inst, ch, o = {}) {
    if (ch === 'lead' && this.song.voice) inst = this.song.voice;
    const bar = s.barRef, notes = this.mel[bar.sec][(bar.occ + s.loop) % 2][bar.i];
    for (const n of notes) {
      if (n.s !== s.step) continue;
      const m = n.m + (o.transpose || 0), dur = n.l * s.stepDur * (o.legato ?? 0.92), v = n.v * (o.vel ?? 1);
      this.note(inst, ch, s.t, m, dur, v);
      if (o.double) this.note(inst, ch, s.t, m + o.double, dur, v * 0.55);
    }
  }
}

/* -------------------------------------------------------------------- SFX */

const PENTA = [84, 86, 88, 91, 93, 96, 98, 100];

const SFX = {
  // --- on the course: o.v = strength 0..1, o.pan = stereo position ------
  putt(e, t, o) {
    const v = clamp(o.v ?? 0.5, 0.05, 1), d = e._out(o.pan, 0.06);
    e._nz(t, d, { type: 'bandpass', f: 1700 + v * 1500, q: 1.2, g: 0.35 + v * 0.45, a: 0.0006, d: 0.03 });
    e._tn(t, d, { type: 'triangle', f: 620 + v * 260, f2: 330, g: 0.16 + v * 0.22, a: 0.0005, d: 0.06 });
  },
  wall(e, t, o) {
    const v = clamp(o.v ?? 0.5, 0.03, 1), d = e._out(o.pan, 0.06), pm = 0.94 + Math.random() * 0.12;
    e._tn(t, d, { type: 'triangle', f: 340 * pm + v * 120, f2: 190, g: 0.12 + v * 0.34, a: 0.0008, d: 0.07 });
    e._nz(t, d, { type: 'bandpass', f: 1300, q: 1, g: 0.1 + v * 0.35, a: 0.0006, d: 0.025 });
  },
  post(e, t, o) {
    const v = clamp(o.v ?? 0.5, 0.05, 1), d = e._out(o.pan, 0.12);
    e.synth.vibes(t, 74 + Math.floor(Math.random() * 5), 0.12, 0.3 + v * 0.4, d); SFX.wall(e, t, o);
  },
  bumper(e, t, o) {
    const d = e._out(o.pan, 0.2), m = 76 + [0, 3, 7, 10][Math.floor(Math.random() * 4)];
    e._tn(t, d, { type: 'square', f: 180, f2: 620, glide: 0.07, g: 0.13, a: 0.001, d: 0.12 });
    e.synth.bell(t, m, 0.25, 0.5, d); e.synth.bell(t + 0.05, m + 12, 0.2, 0.3, d);
  },
  ball(e, t, o) {
    const v = clamp(o.v ?? 0.5, 0.05, 1), d = e._out(o.pan, 0.08);
    [2300, 3700].forEach((f, k) => e._tn(t, d, { f, g: (0.12 + v * 0.25) / (k + 1), a: 0.0003, d: 0.035 }));
    e._nz(t, d, { type: 'bandpass', f: 3300, q: 1.5, g: 0.2 + v * 0.5, a: 0.0003, d: 0.014 });
  },
  coin(e, t, o) { const d = e._out(o.pan, 0.25); e._tn(t, d, { type: 'square', f: 988, g: 0.09, a: 0.001, d: 0.07 }); e._tn(t + 0.07, d, { type: 'square', f: 1319, g: 0.1, a: 0.001, d: 0.32 }); e.synth.bell(t + 0.07, 100, 0.4, 0.3, d); },
  sink(e, t, o) {
    // drops, then rattles around the bottom of the cup
    const d = e._out(o.pan, 0.18);
    e._tn(t, d, { type: 'triangle', f: 330, f2: 170, g: 0.5, a: 0.001, d: 0.1 }); e._nz(t, d, { type: 'bandpass', f: 1500, q: 1.6, g: 0.4, a: 0.0006, d: 0.03 });
    for (let i = 0; i < 6; i++) { const q = t + 0.09 + i * 0.062 * (1 - i * 0.06); e._tn(q, d, { type: 'triangle', f: 420 + (i % 2) * 90, g: 0.24 * (1 - i / 7), a: 0.0008, d: 0.045 }); e._nz(q, d, { type: 'bandpass', f: 2100, q: 2, g: 0.16 * (1 - i / 7), a: 0.0005, d: 0.016 }); }
  },
  lip(e, t, o) { const d = e._out(o.pan, 0.1); for (let i = 0; i < 3; i++) e._tn(t + i * 0.045, d, { type: 'triangle', f: 560 - i * 60, g: 0.2, a: 0.001, d: 0.04 }); },
  splash(e, t, o) {
    const d = e._out(o.pan, 0.25);
    e._nz(t, d, { type: 'bandpass', f: 900, f2: 2600, sw: 0.18, q: 0.6, g: 0.55, a: 0.006, d: 0.4 }); e._tn(t, d, { f: 240, f2: 70, g: 0.4, a: 0.002, d: 0.16 });
    for (let i = 0; i < 5; i++) { const f = 500 + Math.random() * 700; e._tn(t + 0.28 + i * 0.09 + Math.random() * 0.04, d, { f, f2: f * 1.9, glide: 0.06, g: 0.12, a: 0.004, d: 0.07 }); }
  },
  sizzle(e, t, o) { const d = e._out(o.pan, 0.2); e._nz(t, d, { type: 'highpass', f: 3200, q: 0.7, g: 0.35, a: 0.02, d: 1.1 }); e._nz(t, d, { type: 'lowpass', f: 300, g: 0.5, a: 0.01, d: 0.4 }); for (let i = 0; i < 9; i++) e._nz(t + 0.1 + Math.random() * 0.7, d, { type: 'bandpass', f: 2600, q: 3, g: 0.2, a: 0.001, d: 0.02 }); },
  oob(e, t, o) { const d = e._out(o.pan, 0.25); e._tn(t, d, { f: 1500, f2: 260, glide: 0.75, g: 0.16, a: 0.02, d: 1.0 }); e._nz(t + 0.85, d, { type: 'lowpass', f: 420, g: 0.4, a: 0.002, d: 0.12 }); },
  spring(e, t, o) { const d = e._out(o.pan, 0.18); for (let i = 0; i < 6; i++) e._tn(t + i * 0.055, d, { type: 'triangle', f: 190 + i * 40, f2: 420 + i * 60, glide: 0.05, g: 0.3 * (1 - i / 7), a: 0.002, d: 0.07 }); },
  load(e, t, o) { const d = e._out(o.pan, 0.05); e._tn(t, d, { type: 'triangle', f: 180, f2: 110, g: 0.4, a: 0.002, d: 0.12 }); e._nz(t + 0.18, d, { type: 'highpass', f: 4200, q: 0.8, g: 0.14, a: 0.05, d: 0.6 }); },
  cannon(e, t, o) { const d = e._out(o.pan, 0.4); e._tn(t, d, { f: 130, f2: 32, glide: 0.3, g: 0.95, a: 0.002, d: 0.5 }); e._nz(t, d, { type: 'lowpass', f: 1500, f2: 160, sw: 0.4, g: 0.9, a: 0.002, d: 0.55 }); e._tn(t + 0.16, d, { f: 700, f2: 1500, glide: 0.4, g: 0.06, a: 0.05, d: 0.5 }); },
  pipe(e, t, o) { const d = e._out(o.pan, 0.3); e._nz(t, d, { type: 'bandpass', f: 380, f2: 900, sw: 0.4, q: 3, g: 0.5, a: 0.03, d: 0.5 }); for (let i = 0; i < 4; i++) e._tn(t + i * 0.09, d, { type: 'triangle', f: 210 + i * 26, g: 0.16, a: 0.002, d: 0.05 }); },
  pipeout(e, t, o) { const d = e._out(o.pan, 0.2); e._tn(t, d, { f: 260, f2: 880, glide: 0.05, g: 0.42, a: 0.002, d: 0.08 }); },
  loop(e, t, o) { const d = e._out(o.pan, 0.25); e._tn(t, d, { f: 420, f2: 1250, glide: 0.35, g: 0.17, a: 0.02, d: 0.42 }); e._tn(t + 0.36, d, { f: 1250, f2: 420, glide: 0.35, g: 0.15, a: 0.02, d: 0.42 }); },
  loopfail(e, t, o) { const d = e._out(o.pan, 0.2); e._tn(t, d, { type: 'triangle', f: 640, f2: 180, glide: 0.5, g: 0.22, a: 0.01, d: 0.6 }); },
  boost(e, t, o) { const d = e._out(o.pan, 0.2); e._tn(t, d, { type: 'sawtooth', f: 200, f2: 900, glide: 0.25, g: 0.1, a: 0.01, d: 0.3 }); e._nz(t, d, { type: 'bandpass', f: 700, f2: 3400, sw: 0.25, q: 1, g: 0.28, a: 0.02, d: 0.3 }); },
  fly(e, t, o) { e._tn(t, e._out(o.pan, 0.2), { f: 480, f2: 1050, glide: 0.35, g: 0.1, a: 0.03, d: 0.45 }); },
  land(e, t, o) { const v = clamp(o.v ?? 0.5, 0.05, 1), d = e._out(o.pan, 0.06); e._tn(t, d, { f: 190, f2: 90, g: 0.15 + v * 0.35, a: 0.001, d: 0.08 }); e._nz(t, d, { type: 'lowpass', f: 700, g: 0.1 + v * 0.3, a: 0.001, d: 0.05 }); },
  step(e, t, o) { e._nz(t, e._out(o.pan, 0.03), { type: 'bandpass', f: 480 + Math.random() * 160, q: 0.9, g: 0.13, a: 0.004, d: 0.06 }); },
  poof(e, t, o) { e._nz(t, e._out(o.pan, 0.2), { type: 'bandpass', f: 1800, f2: 400, sw: 0.25, q: 0.7, g: 0.3, a: 0.01, d: 0.28 }); },
  wheel(e, t) { const d = e._out(0, 0.05); e._nz(t, d, { type: 'bandpass', f: 2700, q: 2, g: 0.35, a: 0.0004, d: 0.016 }); e._tn(t, d, { type: 'triangle', f: 900, g: 0.16, a: 0.0005, d: 0.025 }); },
  aww(e, t) { const d = e._out(0, 0.4); for (let i = 0; i < 9; i++) { const f = 180 + Math.random() * 190; e._tn(t + Math.random() * 0.12, d, { type: 'sawtooth', f, f2: f * 0.72, glide: 0.9, g: 0.05, a: 0.14, d: 1.0 }); } e._nz(t, d, { type: 'bandpass', f: 620, f2: 420, sw: 0.8, q: 2.2, g: 0.34, a: 0.15, d: 0.9 }); },
  cheer(e, t, o) { const d = e._out(0, 0.4); for (let i = 0; i < 9; i++) { const f = 260 + Math.random() * 280; e._tn(t + Math.random() * 0.15, d, { type: 'sawtooth', f, f2: f * 1.45, glide: 0.5, g: 0.045, a: 0.1, d: 1.1 }); } e._nz(t, d, { type: 'bandpass', f: 1000, f2: 1700, sw: 0.6, q: 1.1, g: 0.38, a: 0.12, d: 1.4 }); SFX.applause(e, t + 0.1, o); },
  /** Nobody understands what they say, hence the speech bubbles. */
  talk(e, t, o) {
    const [f0, type, wob] = { birger: [105, 'sawtooth', 0.25], greta: [330, 'triangle', 0.35], bogey: [215, 'sawtooth', 0.6], hookshot: [175, 'sawtooth', 0.4], dolores: [250, 'triangle', 0.5], clanks: [140, 'square', 0.2], moose: [82, 'sawtooth', 0.15], zorp: [480, 'sine', 0.9] }[o.who] || [200, 'sawtooth', 0.3];
    const n = clamp(Math.round((o.text?.length || 20) / 4), 3, 12), d = e._out(o.pan, o.who === 'clanks' ? 0.5 : 0.12), ctx = e.ctx;
    for (let i = 0; i < n; i++) {
      const q = t + i * 0.105 + Math.random() * 0.02, f = f0 * (1 + (Math.random() - 0.5) * wob + (i === n - 1 ? 0.12 : 0)), osc = ctx.createOscillator(), env = ctx.createGain(), a = ctx.createBiquadFilter(), len = 0.07 + Math.random() * 0.05;
      osc.type = type; osc.frequency.setValueAtTime(f, q); osc.frequency.linearRampToValueAtTime(f * (0.85 + Math.random() * 0.35), q + len);
      a.type = 'bandpass'; a.Q.value = 2.6; const v0 = [700, 420, 1100, 600, 900][Math.floor(Math.random() * 5)] * (f0 > 220 ? 1.35 : 1); a.frequency.setValueAtTime(v0, q); a.frequency.linearRampToValueAtTime(v0 * (0.6 + Math.random()), q + len);
      env.gain.setValueAtTime(0, q); env.gain.linearRampToValueAtTime(0.34, q + 0.015); env.gain.setTargetAtTime(0, q + len * 0.7, 0.018);
      osc.connect(a); a.connect(env); env.connect(d); osc.start(q); osc.stop(q + len + 0.12);
    }
  },
  applause(e, t, o) {
    const d = e._out(0, 0.35), n = Math.round(60 * (o.amount ?? 1));
    for (let i = 0; i < n; i++) {
      const x = Math.random();
      e._nz(t + x * 2.2, d, { type: 'bandpass', f: 1200 + Math.random() * 2200, q: 1.2, g: 0.12 * (1 - x * 0.6), a: 0.001, d: 0.02 });
    }
  },
  win(e, t, o) {
    const d = e._out(o.pan, 0.25);
    e._duck(t, 0.4, 1.3);
    [72, 76, 79, 84].forEach((m, i) => e.synth.bell(t + i * 0.085, m, 0.6, 0.55, d));
    [60, 64, 67, 72].forEach((m) => e.synth.brass(t + 0.34, m, 0.7, 0.55, d));
    SFX.xp(e, t + 0.34, { pan: o.pan, quiet: true });
  },
  bigwin(e, t, o) {
    const d = e._out(o.pan, 0.3);
    e._duck(t, 0.6, 3.2);
    const fan = [[0, 67, 0.1], [0.13, 67, 0.1], [0.26, 67, 0.1], [0.39, 72, 0.35], [0.78, 76, 0.15], [0.95, 74, 0.15], [1.12, 79, 1.2]];
    fan.forEach(([dt, m, len]) => { e.synth.brass(t + dt, m, len, 0.75, d); e.synth.brass(t + dt, m - (m === 72 ? 3 : 4), len, 0.5, d); });
    [48, 55, 60, 64, 67].forEach((m) => e.synth.brass(t + 1.12, m, 1.2, 0.5, d));
    [48, 55, 64].forEach((m) => e.synth.strings(t + 1.0, m, 1.4, 0.8, d, { attack: 0.15, release: 0.8 }));
    for (let i = 0; i < 10; i++) e._hit('timp', t + 0.6 + i * 0.05, d, 0.12 + i * 0.03, 1.02);
    e._hit('timp', t + 1.12, d, 0.7);
    e._hit('crash', t + 1.12, d, 0.3);
    [84, 88, 91, 96, 100].forEach((m, i) => e.synth.bell(t + 1.15 + i * 0.07, m, 0.8, 0.4, d));
  },
  lose(e, t, o) {
    const d = e._out(o.pan, 0.3);
    e._duck(t, 0.3, 1.6);
    e.synth.vibes(t, 72, 0.3, 0.45, d);
    e.synth.vibes(t + 0.22, 68, 0.3, 0.42, d);
    [65, 68, 72].forEach((m) => e.synth.vibes(t + 0.45, m, 1.3, 0.38, d));
    [53, 60].forEach((m) => e.synth.strings(t + 0.45, m, 1.1, 0.5, d, { attack: 0.2, release: 0.7 }));
  },
  xp(e, t, o) {
    const n = o.quiet ? 6 : 9;
    for (let i = 0; i < n; i++) {
      const d = e._out(clamp((o.pan || 0) + (Math.random() - 0.5) * 0.9, -1, 1), 0.35);
      e.synth.bell(t + i * 0.045 + Math.random() * 0.01, PENTA[Math.min(PENTA.length - 1, i + Math.floor(Math.random() * 2))], 0.3, (o.quiet ? 0.2 : 0.32) * (1 - i / 14), d);
    }
    e._nz(t, e._out(o.pan, 0.3), { type: 'highpass', f: 7000, q: 0.7, g: 0.06, a: 0.08, d: 0.35 });
  },
  levelup(e, t, o) {
    const d = e._out(o.pan, 0.3);
    e._duck(t, 0.45, 2);
    [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => { e.synth.bell(t + i * 0.07, m, 0.4, 0.45, d); e.synth.brass(t + i * 0.07, m - 12, 0.2, 0.35, d); });
    [60, 64, 67, 72].forEach((m) => e.synth.brass(t + 0.52, m, 0.9, 0.55, d));
    [84, 88, 91].forEach((m) => e.synth.bell(t + 0.52, m, 1.2, 0.35, d));
    [48, 55, 64].forEach((m) => e.synth.strings(t + 0.45, m, 1.1, 0.7, d, { attack: 0.1, release: 0.7 }));
    e._hit('tri', t + 0.52, d, 0.2);
  },
  tick(e, t, o) {
    const d = e._out(o.pan, 0);
    e._tn(t, d, { type: 'triangle', f: 1800, g: 0.4, a: 0.0005, d: 0.03 });
    e._nz(t, d, { type: 'highpass', f: 5000, g: 0.08, a: 0.0005, d: 0.01 });
  },
  click(e, t, o) {
    const d = e._out(o.pan, 0.02);
    e._tn(t, d, { f: 1000, f2: 700, g: 0.4, a: 0.001, d: 0.04 });
    e._nz(t, d, { type: 'bandpass', f: 3000, q: 1, g: 0.12, a: 0.0005, d: 0.012 });
  },
  hover(e, t, o) { e._tn(t, e._out(o.pan, 0), { f: 2100, g: 0.045, a: 0.004, d: 0.04 }); },
  bust(e, t, o) {
    const d = e._out(o.pan, 0.25);
    e._duck(t, 0.55, 2.4);
    [[0, 55], [0.38, 54], [0.76, 53]].forEach(([dt, m]) => e.synth.mute(t + dt, m, 0.3, 0.6, d));
    e.synth.mute(t + 1.14, 52, 1.0, 0.6, d);
    [36, 40, 43].forEach((m) => e.synth.piano(t + 1.14, m, 1.5, 0.5, d, {}));
  },
  button(e, t, o) {
    const d = e._out(o.pan, 0.05);
    e._nz(t, d, { type: 'lowpass', f: 1600, f2: 700, sw: 0.2, q: 0.7, g: 0.22, a: 0.03, d: 0.18 });
    e._tn(t + 0.2, d, { type: 'triangle', f: 650, g: 0.25, a: 0.001, d: 0.05 });
    e._nz(t + 0.2, d, { type: 'bandpass', f: 2200, q: 1, g: 0.15, a: 0.0005, d: 0.02 });
  },
  error(e, t, o) {
    const d = e._out(o.pan, 0.05);
    e._tn(t, d, { type: 'triangle', f: 233, g: 0.3, a: 0.003, d: 0.1 });
    e._tn(t + 0.12, d, { type: 'triangle', f: 185, g: 0.3, a: 0.003, d: 0.16 });
  },
};

/* ------------------------------------------------------------------ engine */

/** Soft-knee clipper curve: linear to 0.7, saturates smoothly, bounded below 0.98. */
function clipCurve() {
  const n = 4096, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, ax = Math.abs(x);
    c[i] = Math.sign(x) * (ax < 0.7 ? ax : 0.7 + 0.28 * Math.tanh((ax - 0.7) / 0.28));
  }
  return c;
}

export class AudioEngine {
  /**
   * @param {{context?: BaseAudioContext, musicVolume?: number, sfxVolume?: number}} [opts]
   *   `context` injects an existing (e.g. Offline) AudioContext, mainly for tests.
   */
  constructor(opts = {}) {
    this.ctx = null;
    this.offline = false;
    this._musicVol = clamp(opts.musicVolume ?? 0.6, 0, 1);
    this._sfxVol = clamp(opts.sfxVolume ?? 0.8, 0, 1);
    this._muted = false;
    this._intensity = 0; this._intTarget = 0;
    this.players = []; this.current = null;
    this._pending = null; this._timer = null; this._last = {};
    this._unlocked = false;
    if (opts.context) this._init(opts.context);
    try {
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => this._onVisibility());
    } catch { /* no DOM */ }
  }

  _init(ctx) {
    try {
      this.ctx = ctx;
      this.offline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
      const sr = ctx.sampleRate;
      const noise = ctx.createBuffer(1, Math.floor(sr * 2), sr), nd = noise.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      this.noise = noise;
      this.synth = new Synth(ctx, noise);
      this.drums = buildDrums(ctx);

      // master: comp -> limiter -> volume/mute -> bounded soft clip -> out
      this.master = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20; comp.knee.value = 10; comp.ratio.value = 2.5; comp.attack.value = 0.015; comp.release.value = 0.3;
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -4; lim.knee.value = 2; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
      this.out = ctx.createGain();
      this.out.gain.value = 0.9;
      const clip = ctx.createWaveShaper();
      clip.curve = clipCurve();
      this.master.connect(comp); comp.connect(lim); lim.connect(this.out); this.out.connect(clip); clip.connect(ctx.destination);

      // music path
      this.musicBus = ctx.createGain();
      this.musicFilter = ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass'; this.musicFilter.frequency.value = 9000; this.musicFilter.Q.value = 0.5;
      this.musicDuck = ctx.createGain();
      this.musicGain = ctx.createGain();
      this.musicVerb = ctx.createConvolver();
      this.musicVerb.buffer = buildImpulse(ctx, 2.8, 2.4);
      const mvRet = ctx.createGain(); mvRet.gain.value = 2.4;
      const mvHp = ctx.createBiquadFilter(); mvHp.type = 'highpass'; mvHp.frequency.value = 220; mvHp.Q.value = 0.6;
      const rumble = ctx.createBiquadFilter(); rumble.type = 'highpass'; rumble.frequency.value = 32; rumble.Q.value = 0.7;
      this.musicBus.connect(rumble); rumble.connect(this.musicFilter);
      this.musicVerb.connect(mvHp); mvHp.connect(mvRet); mvRet.connect(this.musicFilter);
      this.musicFilter.connect(this.musicDuck); this.musicDuck.connect(this.musicGain); this.musicGain.connect(this.master);

      // sfx path
      this.sfxBus = ctx.createGain();
      this.sfxVerb = ctx.createConvolver();
      this.sfxVerb.buffer = buildImpulse(ctx, 1.4, 1.1, 0.95);
      const svRet = ctx.createGain(); svRet.gain.value = 1.8;
      this.sfxGain = ctx.createGain();
      this.sfxBus.connect(this.sfxGain); this.sfxVerb.connect(svRet); svRet.connect(this.sfxGain); this.sfxGain.connect(this.master);

      this._applyVolumes(true);
      this.setIntensity(this._intTarget);
      if (this.offline) this._unlocked = true;
    } catch {
      this.ctx = null;
    }
  }

  /** Call from the first user gesture: creates/resumes the AudioContext. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) return;
        this._init(new AC({ latencyHint: 'interactive' }));
        if (!this.ctx) return;
      }
      if (this.ctx.state === 'suspended' && this.ctx.resume && !this.offline) this.ctx.resume().catch(() => {});
      if (!this._unlocked && !this.offline) {
        const b = this.ctx.createBuffer(1, 1, this.ctx.sampleRate), s = this.ctx.createBufferSource();
        s.buffer = b; s.connect(this.ctx.destination); s.start(0);
      }
      this._unlocked = true;
      if (!this.offline && !this._timer) this._timer = setInterval(() => this._tick(), 25);
      if (this._pending) { const p = this._pending; this._pending = null; this.playMusic(p); }
    } catch { /* ignore */ }
  }

  get unlocked() { return this._unlocked; }
  get currentTrack() { return this.current ? this.current.song.track : this._pending; }
  get intensity() { return this._intTarget; }

  /** Music volume 0..1 (perceptual curve). */
  setMusicVolume(v) { this._musicVol = clamp(+v || 0, 0, 1); this._applyVolumes(); }
  /** SFX volume 0..1 (perceptual curve). */
  setSfxVolume(v) { this._sfxVol = clamp(+v || 0, 0, 1); this._applyVolumes(); }
  /** Mute/unmute everything. */
  setMuted(m) { this._muted = !!m; this._applyVolumes(); }

  _applyVolumes(now = false) {
    if (!this.ctx || !this.musicGain) return;
    try {
      const t = this.ctx.currentTime, tc = now ? 0.001 : 0.06;
      this.musicGain.gain.setTargetAtTime(this._musicVol * this._musicVol * 1.1, t, tc);
      this.sfxGain.gain.setTargetAtTime(this._sfxVol * this._sfxVol * 1.0, t, tc);
      this.out.gain.setTargetAtTime(this._muted ? 0 : 0.9, t, tc);
    } catch { /* ignore */ }
  }

  /** Start (or crossfade to) the song of a world: 'title', 'garden', or 'garden:3' for its third hole. Loops forever. */
  playMusic(trackId) {
    try {
      const song = arrange(trackId || 'title');
      if (!this.ctx) { this._pending = song.track; return; }
      if (this.current && this.current.song === song && !this.current.stopAt) return;
      const now = this.ctx.currentTime, first = !this.current;
      if (this.current) this.current.fadeOut(now, 1.6);
      const p = new SongPlayer(this, song, now + (first ? 0.06 : 0.9), first ? 0.4 : 1.2);
      this.players.push(p);
      this.current = p;
      if (!this.offline) this._tick();
    } catch { /* ignore */ }
  }

  stopMusic() {
    try {
      this._pending = null;
      if (this.current && this.ctx) this.current.fadeOut(this.ctx.currentTime, 1.2);
      this.current = null;
    } catch { /* ignore */ }
  }

  /** Tension 0..1: adds layers, opens the filter, nudges tempo (+6% max) and dynamics. */
  setIntensity(x) {
    this._intTarget = clamp(+x || 0, 0, 1);
    if (!this.ctx || !this.musicFilter) return;
    try {
      const f = 9000 + 11000 * Math.pow(this._intTarget, 1.3);
      this.musicFilter.frequency.setTargetAtTime(Math.min(f, this.ctx.sampleRate * 0.45), this.ctx.currentTime, 0.8);
    } catch { /* ignore */ }
  }

  _smoothI() {
    this._intensity += (this._intTarget - this._intensity) * 0.04;
    if (Math.abs(this._intTarget - this._intensity) < 0.002) this._intensity = this._intTarget;
    return this._intensity;
  }

  /** Scheduler tick (also usable by tests): schedule all music events up to `until` seconds. */
  _pump(until) {
    if (!this.ctx) return;
    for (const p of this.players) p.pump(until);
    const now = this.ctx.currentTime;
    this.players = this.players.filter((p) => {
      if (p.stopAt && now > p.stopAt + 0.5) { p.dispose(); return false; }
      return true;
    });
  }

  _tick() {
    if (!this.ctx) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    this._pump(this.ctx.currentTime + (hidden ? 1.2 : 0.16));
  }

  _onVisibility() {
    if (!this.ctx || this.offline) return;
    try {
      if (document.hidden) this.ctx.suspend && this.ctx.suspend().catch(() => {});
      else if (this._unlocked) this.ctx.resume && this.ctx.resume().catch(() => {});
    } catch { /* ignore */ }
  }

  /** Play a sound effect. opts.pan -1..1, opts.amount 0..1, opts.delay seconds. */
  sfx(name, opts = {}) {
    try {
      const fn = SFX[name];
      if (!this.ctx || !fn) return;
      const now = this.ctx.currentTime;
      if (this._last[name] !== undefined && now - this._last[name] < 0.025 && !this.offline) return;
      this._last[name] = now;
      fn(this, now + 0.005 + (opts.delay || 0), opts || {});
    } catch { /* ignore */ }
  }

  /** Songs for the settings. */
  get musicTracks() { return Object.entries(WORLD_SONGS).map(([id, w]) => ({ id, name: w.name, style: SONGS[w.song].style })); }

  /** Stop everything and close the context. */
  destroy() {
    try {
      clearInterval(this._timer); this._timer = null;
      this.players.forEach((p) => p.dispose());
      this.players = []; this.current = null;
      if (this.ctx && !this.offline && this.ctx.close) this.ctx.close().catch(() => {});
    } catch { /* ignore */ }
    this.ctx = null;
  }

  /* --- sfx building blocks --- */

  _out(pan = 0, rev = 0.12) {
    const ctx = this.ctx, g = ctx.createGain();
    let o = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); o = p; }
    o.connect(this.sfxBus);
    if (rev > 0) { const r = ctx.createGain(); r.gain.value = rev; o.connect(r); r.connect(this.sfxVerb); }
    return g;
  }

  _nz(t, dest, { type = 'bandpass', f = 2000, f2, sw, q = 0.7, g = 0.5, a = 0.003, d = 0.1 } = {}) {
    const ctx = this.ctx, src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), env = ctx.createGain();
    src.buffer = this.noise; src.loop = true;
    fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + (sw ?? a + d));
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(g, t + a);
    env.gain.setTargetAtTime(0, t + a, d / 4);
    src.connect(fl); fl.connect(env); env.connect(dest);
    src.start(t, Math.random() * 1.5); src.stop(t + a + d * 1.3 + 0.05);
  }

  _tn(t, dest, { type = 'sine', f = 440, f2, glide, g = 0.3, a = 0.002, d = 0.1 } = {}) {
    const ctx = this.ctx, o = ctx.createOscillator(), env = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + (glide ?? d));
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(g, t + a);
    env.gain.setTargetAtTime(0, t + a, d / 4);
    o.connect(env); env.connect(dest);
    o.start(t); o.stop(t + a + d * 1.3 + 0.05);
  }

  _hit(name, t, dest, vel, rate = 1) {
    const buf = this.drums && this.drums[name];
    if (!buf) return;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate; g.gain.value = vel;
    src.connect(g); g.connect(dest); src.start(t);
  }

  /** Briefly lower the music under a fanfare. */
  _duck(t, depth, dur) {
    if (!this.musicDuck) return;
    const p = this.musicDuck.gain;
    p.setTargetAtTime(1 - depth, t, 0.05);
    p.setTargetAtTime(1, t + dur, 0.4);
  }
}

export default AudioEngine;
