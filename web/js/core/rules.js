// Rule sets and house rules. Pure bookkeeping: who plays next, what a hole
// was worth, who leads. The texts are English keys for i18n (see N_).

import { N_ } from '../i18n.js';

export const RULESETS = {
  stroke: { name: N_('Stroke play'), icon: '⛳', min: 1, unit: N_('strokes'), low: true,
    blurb: N_('The classic. Count every stroke, fewest wins.') },
  luck: { name: N_('Putt Luck'), icon: '🎡', min: 1, unit: N_('strokes'), low: true, wheel: true,
    blurb: N_('Stroke play, but the Wheel of Luck changes the laws of nature before every hole.') },
  match: { name: N_('Match play'), icon: '🤺', min: 2, unit: N_('holes won'),
    blurb: N_('Win the most holes. A disaster only costs you one of them.') },
  skins: { name: N_('Skins'), icon: '💰', min: 2, unit: N_('skins'),
    blurb: N_('Win a hole outright to take the skin. After a tie, it rolls over to the next hole.') },
  stableford: { name: N_('Stableford'), icon: '🌟', min: 1, unit: N_('points'),
    blurb: N_('Points against par: bogey 1, par 2, birdie 3, eagle 4, hole in one 5.') },
  survivor: { name: N_('Last putter standing'), icon: '💀', min: 2, unit: N_('lives'),
    blurb: N_('Three lives each. The worst score on a hole costs one. The last one alive wins.') },
  speed: { name: N_('Speed golf'), icon: '⏱️', min: 1, unit: N_('seconds'), low: true,
    blurb: N_('Every stroke costs ten seconds on top of the clock. Do not think. Putt.') },
  teams: { name: N_('Team best ball'), icon: '🤝', min: 2, unit: N_('strokes'), low: true,
    blurb: N_('Two teams, odd against even. The best ball of each team counts on every hole.') },
};
export const RULE_IDS = Object.keys(RULESETS);
export const LIVES = 3;

export const HOUSE = {
  maxStrokes: { name: N_('Stroke limit'), values: [6, 10, 0], labels: [N_('6, then +1 (tournament)'), N_('10'), N_('None')], def: 10 },
  penalty: { name: N_('Water, lava and outer space'), values: [1, 0, 2], labels: [N_('+1 stroke'), N_('Free drop'), N_('+2 strokes')], def: 1 },
  order: { name: N_('Turns'), values: ['hole', 'alternate'], labels: [N_('Finish the hole, then next player'), N_('One stroke each, farthest first')], def: 'hole' },
  ballHits: { name: N_('Balls hit each other'), values: [false, true], labels: [N_('No, they are ghosts'), N_('Yes, get out of my way')], def: false },
  mulligans: { name: N_('Mulligans (undo a stroke)'), values: [0, 1, 3], labels: [N_('None'), N_('1 per player'), N_('3 per player')], def: 1 },
  wheel: { name: N_('Wheel of Luck'), values: [false, true], labels: [N_('Off'), N_('Spin before every hole')], def: false },
};

/** The Wheel of Luck. phys changes the physics of the hole (see PHYS). */
export const WHEEL = [
  { id: 'moon', icon: '🌙', name: N_('Moon gravity'), text: N_('Everything is lighter. Including your confidence.'), phys: { gravity: 0.35 } },
  { id: 'big', icon: '🏐', name: N_('Beach ball'), text: N_('Bigger ball, bigger hole, bigger ego.'), phys: { ball: 1.6, hole: 1.5 } },
  { id: 'tiny', icon: '🫛', name: N_('Pea putting'), text: N_('Someone washed the balls at 90 degrees.'), phys: { ball: 0.6 } },
  { id: 'bouncy', icon: '🦘', name: N_('Rubber walls'), text: N_('Boing. That is the whole explanation.'), phys: { bounce: 1.3 } },
  { id: 'ice', icon: '🧊', name: N_('Black ice'), text: N_('The greenkeeper used the wrong hose.'), phys: { friction: 0.4 } },
  { id: 'molasses', icon: '🍯', name: N_('Syrup day'), text: N_('Hit it harder. No, harder than that.'), phys: { friction: 1.9 } },
  { id: 'wind', icon: '🌬️', name: N_('Hold on to your hat'), text: N_('A steady wind blows across the course.'), phys: { wind: 1.0 } },
  { id: 'turbo', icon: '⚡', name: N_('Double espresso'), text: N_('All obstacles have had too much coffee.'), phys: { speed: 1.8 } },
  { id: 'magnet', icon: '🧲', name: N_('Magnetic hole'), text: N_('The hole has a crush on your ball.'), phys: { magnet: 3 } },
  { id: 'bucket', icon: '🪣', name: N_('Bucket hole'), text: N_('Today the hole is a bucket. You are welcome.'), phys: { hole: 2 } },
  { id: 'slow', icon: '🦥', name: N_('Sloth hour'), text: N_('The obstacles are on a coffee break.'), phys: { speed: 0.4 } },
  { id: 'free', icon: '🍀', name: N_('Pure luck'), text: N_('Nothing happens. Suspicious.'), phys: {} },
];

/** What difficulty changes. score = multiplier (mirrored in internal/game). */
export const DIFFICULTIES = {
  superEasy: { name: N_('Super easy'), icon: '🐣', score: 0.5, guide: 9, phys: { hole: 1.45, speed: 0.6, magnet: 1.6, catch: 6.5 }, sway: 0, limit: 0 },
  easy: { name: N_('Easy'), icon: '🐥', score: 0.75, guide: 5, phys: { hole: 1.2, speed: 0.8, magnet: 0.7, catch: 5.4 }, sway: 0, limit: 0 },
  normal: { name: N_('Normal'), icon: '🦆', score: 1, guide: 2.4, phys: {}, sway: 0, limit: 0 },
  hard: { name: N_('Hard'), icon: '🦅', score: 1.4, guide: 1.1, phys: { speed: 1.15, catch: 4 }, sway: 0.012, limit: 0 },
  superHard: { name: N_('Super hard'), icon: '🦖', score: 1.9, guide: 0.6, phys: { hole: 0.92, speed: 1.35, catch: 3.5 }, sway: 0.028, limit: 30 },
  insane: { name: N_('Insane'), icon: '🤡', score: 2.5, guide: 0, phys: { hole: 0.85, speed: 1.6, catch: 3 }, sway: 0.05, limit: 15 },
};
export const DIFF_IDS = Object.keys(DIFFICULTIES);

/** Name of a result against par. */
export function resultName(strokes, par) {
  if (strokes === 1) return N_('Hole in one!');
  const d = strokes - par;
  if (d <= -3) return N_('Albatross!');
  if (d === -2) return N_('Eagle!');
  if (d === -1) return N_('Birdie!');
  if (d === 0) return N_('Par');
  if (d === 1) return N_('Bogey');
  if (d === 2) return N_('Double bogey');
  if (d === 3) return N_('Triple bogey');
  return N_('Let us never speak of this');
}
export const stablefordPoints = (strokes, par, done = true) => (!done ? 0 : strokes === 1 ? 5 : Math.max(0, Math.min(5, par + 2 - strokes)));

/** Points on the top list. The server computes the same (internal/game/score.go). */
export function holeScore({ strokes, par, coins, done }) {
  if (!done) return coins * 50;
  return Math.max(50, 500 + (par - strokes) * 200) + (strokes === 1 ? 500 : 0) + coins * 50;
}

/** The state of a round. players: [{ name, ... }], holes: [{ id, par }]. */
export class Round {
  constructor({ rules = 'stroke', house = {}, players, holes }) {
    this.rules = rules;
    this.house = Object.fromEntries(Object.entries(HOUSE).map(([k, h]) => [k, house[k] ?? h.def]));
    if (RULESETS[rules].wheel) this.house.wheel = true;
    this.players = players;
    this.holes = holes;
    this.cards = players.map(() => []); // per player: { strokes, coins, time, done }
    this.lives = players.map(() => LIVES);
    this.won = players.map(() => 0); // holes or skins
    this.pot = 1;
    this.log = []; // per hole: { winner, pot, lost }
  }

  get hole() { return this.log.length; }
  alive(i) { return this.rules !== 'survivor' || this.lives[i] > 0; }
  get active() { return this.players.map((_, i) => i).filter((i) => this.alive(i)); }
  get over() { return this.hole >= this.holes.length || (this.rules === 'survivor' && this.active.length <= 1); }
  team(i) { return i % 2; }

  /** Strokes written down when the limit is reached without holing out. */
  get cap() { return this.house.maxStrokes ? this.house.maxStrokes + 1 : 0; }

  /** Order of play: the winner of the last hole has the honour. */
  order() {
    const a = this.active;
    if (!this.hole) return a;
    const prev = (i) => this.cards[i][this.hole - 1]?.strokes ?? 99;
    return a.slice().sort((x, y) => prev(x) - prev(y) || x - y);
  }

  /** results[i] = { strokes, coins, time, done } for each active player (others null). */
  finishHole(results) {
    results.forEach((r, i) => this.cards[i].push(r || null));
    const act = this.active, val = (i) => (this.rules === 'speed' ? results[i].time : results[i].strokes + (results[i].done ? 0 : 0.5));
    const best = Math.min(...act.map(val)), first = act.filter((i) => val(i) === best);
    const entry = { winner: null, pot: 0, lost: [] };
    if (this.rules === 'match' && first.length === 1) { this.won[first[0]]++; entry.winner = first[0]; entry.pot = 1; }
    if (this.rules === 'skins') {
      if (first.length === 1) { this.won[first[0]] += this.pot; entry.winner = first[0]; entry.pot = this.pot; this.pot = 1; } else this.pot++;
    }
    if (this.rules === 'survivor') {
      const worst = Math.max(...act.map(val)), last = act.filter((i) => val(i) === worst);
      if (last.length < act.length) for (const i of last) { this.lives[i]--; entry.lost.push(i); }
    }
    this.log.push(entry);
    return entry;
  }

  sum(i, key) { return this.cards[i].reduce((a, c) => a + (c ? c[key] : 0), 0); }
  strokes(i) { return this.sum(i, 'strokes'); }
  toPar(i) { return this.cards[i].reduce((a, c, h) => a + (c ? c.strokes - this.holes[h].par : 0), 0); }
  points(i) { return this.cards[i].reduce((a, c, h) => a + (c ? holeScore({ ...c, par: this.holes[h].par }) : 0), 0); }
  teamScore(k) { return this.log.reduce((a, _, h) => a + Math.min(...this.players.map((p, i) => (this.team(i) === k && this.cards[i][h] ? this.cards[i][h].strokes : 99))), 0); }

  /** The number that decides, per player. */
  value(i) {
    switch (this.rules) {
      case 'match': case 'skins': return this.won[i];
      case 'stableford': return this.cards[i].reduce((a, c, h) => a + (c ? stablefordPoints(c.strokes, this.holes[h].par, c.done) : 0), 0);
      case 'survivor': return this.lives[i];
      case 'speed': return Math.round(this.sum(i, 'time') + this.strokes(i) * 10);
      case 'teams': return this.teamScore(this.team(i));
      default: return this.strokes(i);
    }
  }

  /** [{ i, value, rank }], best first; equal values share a rank. */
  standings() {
    const low = RULESETS[this.rules].low;
    const list = this.players.map((_, i) => ({ i, value: this.value(i), last: this.cards[i].filter(Boolean).length }));
    list.sort((a, b) => (low ? a.value - b.value : b.value - a.value) || (this.rules === 'survivor' ? b.last - a.last : 0) || (this.rules === 'teams' ? a.i % 2 - (b.i % 2) : 0) || this.strokes(a.i) - this.strokes(b.i) || a.i - b.i);
    const tie = (a, b) => a.value === b.value && (this.rules === 'teams' || ((this.rules !== 'survivor' || a.last === b.last)));
    list.forEach((s, k) => { s.rank = k && tie(s, list[k - 1]) ? list[k - 1].rank : k + 1; });
    return list;
  }
}
