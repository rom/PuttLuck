// Faces, scorecards and tables shared by the game and the menus.

import { RULESETS } from './core/rules.js';
import { t, N_ } from './i18n.js';
import { h } from './ui.js';

export const face = (p, cls = '') => { const el = h('span', { class: `face ${cls}` }, h('img', { src: `img/golfers/${p.character}-face.webp`, alt: '', draggable: 'false' })); if (p.color) el.style.setProperty('--pc', p.color); return el; };

const mark = (s, par, done) => (!done ? 'x' : s === 1 ? 'ace' : s < par ? 'under' : s > par + 1 ? 'over2' : s > par ? 'over' : '');

/** The card: a row for each player, a column for each hole. */
export function scorecard(R) {
  const H = R.holes, head = h('tr', {}, h('th', {}, t('Hole')), H.map((_, i) => h('th', { class: i === R.hole ? 'now' : '' }, i + 1)), h('th', {}, t('Total')), h('th', {}, '±'));
  const par = h('tr', { class: 'par' }, h('th', {}, t('Par')), H.map((x) => h('td', {}, x.par)), h('td', {}, H.reduce((a, x) => a + x.par, 0)), h('td', {}, ''));
  const rows = R.players.map((p, i) => { const d = R.toPar(i); return h('tr', {}, h('th', { class: 'who' }, face(p), h('span', {}, p.name)), H.map((x, k) => { const c = R.cards[i][k]; return h('td', {}, c ? h('span', { class: `s ${mark(c.strokes, x.par, c.done)}` }, c.strokes) : k < R.hole ? '†' : ''); }), h('td', { class: 'sum' }, R.strokes(i) || ''), h('td', { class: 'sum' }, R.cards[i].length ? (d > 0 ? `+${d}` : d || t('E')) : '')); });
  const wrap = h('div', { class: 'table-wrap', tabindex: '-1' }, h('table', { class: 'scorecard' }, h('thead', {}, head, par), h('tbody', {}, rows))); requestAnimationFrame(() => { const n = wrap.querySelector('.now'); if (n) wrap.scrollLeft = n.offsetLeft - wrap.clientWidth / 2; }); return wrap;
}
/** Who leads, in the unit of the rules. */
const ONE = { stroke: N_('1 stroke'), luck: N_('1 stroke'), teams: N_('1 stroke'), match: N_('1 hole won'), skins: N_('1 skin'), stableford: N_('1 point'), survivor: N_('1 life') };
export function standings(R) {
  const u = t(RULESETS[R.rules].unit); return h('ol', { class: 'standings' }, R.standings().map((s) => { const p = R.players[s.i]; const el = h('li', { class: `rank${s.rank}` }, h('b', {}, s.rank), face(p), h('span', {}, p.name, R.rules === 'teams' ? h('small', {}, ` ${t('Team {n}', { n: R.team(s.i) ? 'B' : 'A' })}`) : null), h('em', {}, s.value === 1 && ONE[R.rules] ? t(ONE[R.rules]) : `${s.value} ${u}`)); return el; }));
}
