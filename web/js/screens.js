// The menus: title, preparing a round, top list, settings, own courses.

import { api, errorText } from './api.js';
import { face } from './cards.js';
import { CAST, byId } from './characters/cast.js';
import { DIFFICULTIES, DIFF_IDS, HOUSE, RULESETS, RULE_IDS } from './core/rules.js';
import { Editor, shareDialog } from './editor.js';
import { LANGS, N_, lang, locale, setLang, t } from './i18n.js';
import { captureKey } from './input.js';
import { CPU } from './play.js';
import { BALLS, BALL_IDS, COLORS, drawBall } from './render3d/balls.js';
import * as settings from './settings.js';
import { h, modal, navigate, segmented, slider, toast, toggle } from './ui.js';

const shuffled = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const btn = (label, fn, cls = '', attr = {}) => h('button', { type: 'button', class: `btn ${cls}`, onClick: fn, ...attr }, label);
const ballPic = new Map();
function ball(id, color) { const k = id + color; if (!ballPic.has(k)) { const s = drawBall(id, color, 192), c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.beginPath(); x.arc(32, 32, 30, 0, 7); x.clip(); x.drawImage(s, 96, 0, 96, 96, 0, 0, 64, 64); const g = x.createRadialGradient(22, 18, 2, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.8)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); ballPic.set(k, c.toDataURL()); } return h('img', { class: 'ball', src: ballPic.get(k), alt: '' }); }

export class Screens {
  constructor(app) { this.app = app; this.open = null; this.tab = 0; this.load(); }

  show(name, arg) { this.editor?.close(); this.editor = null; this.open = name; this.arg = arg; this.app.main.className = `screen-${name}`; this.app.main.hidden = false; this.refresh(true); }
  hide() { this.editor?.close(); this.editor = null; this.open = null; this.app.main.hidden = true; this.app.main.replaceChildren(); }
  refresh(focus) { if (!this.open) return; if (this.open === 'editor') { if (this.editor) this.editor.relabel(); else { this.editor = new Editor(this.app, this, this.arg); this.app.main.replaceChildren(this.editor.el); this.editor.start(); } return; } const m = this.app.main, y = m.querySelector('.scroll')?.scrollTop || 0; m.replaceChildren(this[this.open]()); const s = m.querySelector('.scroll'); if (s && !focus) s.scrollTop = y; if (focus) m.querySelector('[data-first]')?.focus({ preventScroll: true }); }
  action(a) {
    if (this.open === 'editor') return this.editor.action(a);
    if (['left', 'right', 'up', 'down'].includes(a)) { navigate(a, this.app.main); return true; }
    if (a === 'confirm') { const e = document.activeElement; if (e && this.app.main.contains(e) && e.matches('button, a, input[type=checkbox]')) { e.click(); return true; } return false; }
    if (a === 'menu' || a === 'cancel') { if (this.open === 'title') return false; this.app.title(); return true; } if (a === 'help') { this.app.help(); return true; } return false;
  }
  page(title, body, foot, cls = '') { return h('div', { class: `page ${cls}` }, h('header', { class: 'page-head' }, h('button', { type: 'button', class: 'btn back', 'aria-label': t('Back'), onClick: () => this.app.title() }, '←'), h('h1', {}, title)), h('div', { class: 'scroll' }, body), foot && h('footer', { class: 'page-foot' }, foot)); }

  /* --------------------------------------------------------------- title */

  title() {
    const A = this.app, it = (label, fn, cls, first) => btn(label, fn, cls, first ? { 'data-first': true } : {});
    return h('div', { class: 'title' }, h('div', { class: 'logo', 'aria-label': 'Putt Luck' }, h('span', {}, 'PUTT'), h('span', { class: 'l2' }, 'L', h('i', {}, '⛳'), 'CK')), h('p', { class: 'tagline' }, t('Crazy golf for sensible people. And the other way round.')),
      h('nav', { class: 'menu' }, it(t('Play'), () => (settings.get().seenIntro || !settings.get().films ? A.goto('setup') : A.intro(() => { A.title(); A.goto('setup'); })), 'btn-primary big', true), it(t('Quick round'), () => this.quickRound()), it(t('Course editor'), () => A.goto('courses')), it(t('Top 10'), () => A.goto('scores')), it(t('Demo'), () => A.demo()), it(t('Watch the film'), () => A.intro()), it(t('How to play'), () => A.help()), it(t('Settings'), () => A.goto('options')), A.canExit() && it(t('Exit'), () => A.exit(), 'btn-quiet')),
      h('p', { class: 'version' }, `v${A.info.version || '1.0'} · GPL-3.0`));
  }
  quickRound() { const w = shuffled(this.app.worlds).slice(0, 3); this.app.play({ rules: 'stroke', house: {}, difficulty: this.s.difficulty, quick: true, players: [this.s.players.find((p) => !p.cpu) || this.fresh(0), { ...this.fresh(1), cpu: 'regular' }], holes: w.map((x) => ({ world: x.id, def: shuffled(x.levels)[0], ranked: true })) }); }

  /* --------------------------------------------------------------- setup */

  fresh(i) { const used = new Set((this.s?.players || []).map((p) => p.character)), c = CAST.find((x) => !used.has(x.id)) || CAST[i % 8], cols = new Set((this.s?.players || []).map((p) => p.color)); return { name: c.name.slice(0, 16), character: c.id, ball: BALL_IDS[i % BALL_IDS.length], color: COLORS.find((x) => !cols.has(x)) || COLORS[i % 8], cpu: false }; }
  load() {
    const d = this.app.info.defaults || {}, l = settings.get().lastSetup, ok = l && Array.isArray(l.players) && l.players.length && l.players.length <= 8 && l.players.every((p) => byId[p.character] && BALLS[p.ball] && /^#[0-9a-f]{6}$/i.test(p.color) && (!p.cpu || CPU[p.cpu])) && RULESETS[l.rules] && DIFFICULTIES[l.difficulty];
    this.s = ok ? structuredClone(l) : { players: [], rules: RULESETS[d.rules] ? d.rules : 'stroke', difficulty: DIFFICULTIES[d.difficulty] ? d.difficulty : 'normal', house: {}, course: { kind: 'world', id: this.app.worlds.some((w) => w.id === d.world) ? d.world : 'garden' } };
    if (!ok) { this.s.players.push(this.fresh(0)); this.s.players.push({ ...this.fresh(1), cpu: 'regular' }); }
  }
  players() { return this.s.players.filter((p) => !p.cpu).concat(this.s.players); }
  save() { settings.set({ lastSetup: structuredClone(this.s) }); }

  setup() {
    const T = [N_('Players'), N_('Course'), N_('Rules')], go = (k) => { this.tab = k; this.refresh(); this.app.main.querySelector('.scroll').scrollTop = 0; this.app.main.querySelector('.page-foot .btn-primary')?.focus({ preventScroll: true }); }, body = [() => this.tabPlayers(), () => this.tabCourse(), () => this.tabRules()][this.tab]();
    const s = this.s, C = this.courseInfo(), sum = h('div', { class: 'summary' }, h('span', { class: 'faces' }, s.players.map((p) => face(p))), h('span', {}, h('b', {}, C.name), ` · ${t('{n} holes', { n: C.n })} · ${t(RULESETS[s.rules].name)} · ${DIFFICULTIES[s.difficulty].icon} ${t(DIFFICULTIES[s.difficulty].name)}`));
    return this.page(t('New round'), [h('div', { class: 'tabs', role: 'tablist' }, T.map((n, k) => h('button', { type: 'button', role: 'tab', class: `tab ${k === this.tab ? 'on' : ''}`, 'aria-selected': String(k === this.tab), onClick: () => go(k) }, h('b', {}, k + 1), t(n)))), body], [sum, this.tab < 2 && btn(t('Next'), () => go(this.tab + 1)), btn(t('Tee off!'), () => this.tee(), 'btn-primary', { 'data-first': true })], 'setup');
  }
  tabPlayers() {
    const s = this.s, ch = () => { this.save(); this.refresh(); }, step = (list, v, d) => list[(list.indexOf(v) + d + list.length) % list.length];
    const cards = s.players.map((p, i) => {
      const c = byId[p.character], kinds = [false, ...Object.keys(CPU)], next = (d) => { const named = p.name === c.name.slice(0, 16); p.character = step(CAST.map((x) => x.id), p.character, d); if (named) p.name = byId[p.character].name.slice(0, 16); ch(); };
      const el = h('div', { class: 'player' }, h('div', { class: 'portrait' }, h('button', { type: 'button', class: 'arrow', 'aria-label': t('Previous golfer'), onClick: () => next(-1) }, '‹'), h('img', { src: `img/golfers/${p.character}-full.webp`, alt: c.name, draggable: 'false' }), h('button', { type: 'button', class: 'arrow r', 'aria-label': t('Next golfer'), onClick: () => next(1) }, '›'), s.players.length > 1 && h('button', { type: 'button', class: 'x', 'aria-label': t('Remove the player'), onClick: () => { s.players.splice(i, 1); ch(); } }, '×')), h('small', { class: 'job' }, t(c.title)),
        h('input', { type: 'text', maxlength: 16, value: p.name, 'aria-label': t('Name'), spellcheck: 'false', onChange: (e) => { p.name = e.target.value.replace(/[^\p{L}\p{N} \-_.']/gu, '').trim().slice(0, 16) || c.name.slice(0, 16); e.target.value = p.name; this.save(); } }),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'pick', title: t(BALLS[p.ball]), 'aria-label': `${t('Ball')}: ${t(BALLS[p.ball])}`, onClick: () => { p.ball = step(BALL_IDS, p.ball, 1); ch(); } }, ball(p.ball, p.color)), h('button', { type: 'button', class: 'pick swatch', 'aria-label': t('Colour'), onClick: () => { p.color = step(COLORS, p.color, 1); ch(); } }), h('button', { type: 'button', class: `kind ${p.cpu ? 'cpu' : ''}`, onClick: () => { p.cpu = step(kinds, p.cpu || false, 1); ch(); } }, p.cpu ? `🤖 ${t(CPU[p.cpu].name)}` : `🙂 ${t('Human')}`))); el.style.setProperty('--pc', p.color); return el;
    });
    if (s.players.length < 8) cards.push(h('div', { class: 'player add' }, btn(`+ ${t('Human')}`, () => { s.players.push(this.fresh(s.players.length)); ch(); }), btn(`+ ${t('Computer')}`, () => { s.players.push({ ...this.fresh(s.players.length), cpu: 'regular' }); ch(); })));
    return h('div', { class: 'players' }, cards);
  }
  courseInfo() {
    const c = this.s.course, w = this.app.worlds.find((x) => x.id === c.id); switch (c.kind) { case 'tour': return { name: t('The grand tour'), n: 48 }; case 'mix3': return { name: t('Three of the best'), n: 3 }; case 'mix9': return { name: t('Nine at random'), n: 9 }; case 'mix18': return { name: t('Eighteen at random'), n: 18 }; case 'hole': { const [q] = c.id.split('-'), d = this.app.worlds.find((x) => x.id === q)?.levels.find((l) => l.id === c.id); return { name: d ? t(d.name) : '?', n: 1 }; } case 'own': return { name: t('My courses'), n: settings.get().courses.length }; default: return { name: t(w?.name || ''), n: 6 }; }
  }
  tabCourse() {
    const c = this.s.course, set = (kind, id = '') => { this.s.course = { kind, id }; this.save(); this.refresh(); }, card = (kind, id, img, name, sub) => h('button', { type: 'button', class: `course ${c.kind === kind && (c.id || '') === id ? 'on' : ''}`, onClick: () => set(kind, id) }, img.startsWith('img/') ? h('img', { src: img, alt: '', loading: 'lazy' }) : h('span', { class: 'icon' }, img), h('b', {}, name), h('small', {}, sub));
    const own = settings.get().courses.length, wid = c.kind === 'hole' ? c.id.split('-')[0] : c.kind === 'world' ? c.id : null, W = this.app.worlds.find((w) => w.id === wid);
    return [h('h2', {}, t('Eight worlds')), h('div', { class: 'courses' }, this.app.worlds.map((w) => card('world', w.id, `img/levels/${w.id}-${{ garden: 3, candy: 6, haunt: 6, pirate: 6, casino: 6, dino: 2, space: 2, frost: 4 }[w.id] || 1}.webp`, t(w.name), t('{n} holes', { n: 6 })))), W && [h('h3', {}, t('…or just one hole in {world}', { world: t(W.name) })), h('div', { class: 'courses small' }, W.levels.map((l) => card('hole', l.id, `img/levels/${l.id}.webp`, t(l.name), t('Par {n}', { n: l.par }))))], h('h2', {}, t('Mixed bags')), h('div', { class: 'courses mix' }, card('mix3', '', '🥨', t('Three of the best'), t('{n} holes', { n: 3 })), card('mix9', '', '🎲', t('Nine at random'), t('{n} holes', { n: 9 })), card('mix18', '', '🎒', t('Eighteen at random'), t('{n} holes', { n: 18 })), card('tour', '', '🌍', t('The grand tour'), t('{n} holes', { n: 48 })), own ? card('own', '', '🛠️', t('My courses'), t('{n} holes', { n: own })) : null)];
  }
  tabRules() {
    const s = this.s, ch = () => { this.save(); this.refresh(); }, n = s.players.length;
    return [h('h2', {}, t('Rules')), h('div', { class: 'rules' }, RULE_IDS.map((id) => { const r = RULESETS[id]; return h('button', { type: 'button', class: `rule ${s.rules === id ? 'on' : ''}`, disabled: n < r.min, onClick: () => { s.rules = id; ch(); } }, h('i', {}, r.icon), h('b', {}, t(r.name)), h('small', {}, t(r.blurb), n < r.min ? ` (${t('from {n} players', { n: r.min })})` : '')); })),
      h('h2', {}, t('Difficulty')), h('div', { class: 'diffs' }, DIFF_IDS.map((id) => { const d = DIFFICULTIES[id]; return h('button', { type: 'button', class: `diff ${s.difficulty === id ? 'on' : ''}`, onClick: () => { s.difficulty = id; ch(); } }, h('i', {}, d.icon), h('b', {}, t(d.name)), h('small', {}, t('points ×{n}', { n: d.score.toLocaleString(locale()) }))); })), h('p', { class: 'muted' }, t(DIFF_TEXT[s.difficulty])),
      h('h2', {}, t('House rules')), h('div', { class: 'house' }, Object.entries(HOUSE).filter(([k]) => !(k === 'wheel' && RULESETS[s.rules].wheel) && !(n < 2 && (k === 'order' || k === 'ballHits'))).map(([k, H]) => h('div', { class: 'field' }, h('span', {}, t(H.name)), segmented(H.values.map((v, i) => ({ value: v, label: t(H.labels[i]) })), s.house[k] ?? H.def, (v) => { s.house[k] = v; this.save(); }))))];
  }
  tee() {
    const s = this.s, c = s.course, W = this.app.worlds, of = (w, l) => ({ world: w.id, def: l, ranked: true }), all = W.flatMap((w) => w.levels.map((l) => of(w, l))); if (s.players.length < RULESETS[s.rules].min) s.rules = 'stroke'; this.save(); let holes;
    switch (c.kind) { case 'tour': holes = all; break; case 'mix3': holes = shuffled(all).slice(0, 3); break; case 'mix9': holes = shuffled(all).slice(0, 9); break; case 'mix18': holes = shuffled(all).slice(0, 18); break; case 'hole': holes = all.filter((x) => x.def.id === c.id); break; case 'own': holes = settings.get().courses.map((q) => ({ world: q.theme, def: { ...q, id: `own-${q.id}` } })); break; default: holes = all.filter((x) => x.world === c.id); }
    if (!holes.length) holes = all.slice(0, 6); this.app.play({ ...structuredClone(s), holes });
  }

  /* --------------------------------------------------------------- top 10 */

  scores() {
    const d = this.diff ||= 'all', list = h('div', { class: 'top' }, h('p', { class: 'muted' }, t('Fetching the big book…'))), show = async () => {
      try { const { entries } = await api.scores(this.diff); list.replaceChildren(entries.length ? h('ol', { class: 'top10' }, entries.map((e, i) => { const el = h('li', { class: `n${i + 1}` }, h('b', { class: 'no' }, i + 1), face({ character: byId[e.character] ? e.character : 'birger', color: COLORS[i % 8] }), h('span', { class: 'who' }, h('strong', {}, e.name), h('small', {}, `${t(RULESETS[e.rules]?.name || '')} · ${t('{n} holes', { n: e.holes })} · ${e.toPar > 0 ? '+' : ''}${e.toPar} ${e.aces ? ` · ⭐×${e.aces}` : ''}`)), h('span', { class: 'when' }, h('span', { title: t(DIFFICULTIES[e.difficulty]?.name || '') }, DIFFICULTIES[e.difficulty]?.icon || ''), h('small', {}, new Date(e.date).toLocaleDateString(locale()))), h('em', {}, e.score.toLocaleString(locale()))); return el; })) : h('p', { class: 'empty' }, t('Nobody here yet. Fame has never been this cheap.'))); } catch (e) { list.replaceChildren(h('p', { class: 'empty' }, errorText(e))); }
    }; show();
    return this.page(t('Top 10'), [h('div', { class: 'filter' }, segmented([{ value: 'all', label: t('All') }, ...DIFF_IDS.map((id) => ({ value: id, label: `${DIFFICULTIES[id].icon} ${t(DIFFICULTIES[id].name)}` }))], d, (v) => { this.diff = v; show(); })), list], null, 'narrow');
  }

  /* ------------------------------------------------------------- settings */

  options() { return this.page(t('Settings'), this.settingsBody()(), null, 'narrow'); }
  settingsBody() {
    const S = () => settings.get(), set = (k) => (v) => settings.set({ [k]: v }), field = (label, el) => h('div', { class: 'field' }, h('span', {}, label), el), opt = (o) => Object.entries(o).map(([value, label]) => ({ value, label: t(label) }));
    return () => {
      const keys = h('div', { class: 'keys' }), drawKeys = () => keys.replaceChildren(...[...new Set(settings.ACTIONS.map((a) => a.group))].map((g) => h('div', { class: 'keygroup' }, h('h4', {}, t(g)), settings.ACTIONS.filter((a) => a.group === g).map((a) => h('div', { class: 'keyrow' }, h('span', {}, t(a.label)), [0, 1].map((i) => h('button', { type: 'button', class: 'key', 'aria-label': `${t(a.label)}: ${settings.keyName(S().keys[a.id][i])}`, onClick: async (e) => { const b = e.currentTarget; b.textContent = '…'; b.classList.add('wait'); const c = await captureKey(); if (c) { const k = structuredClone(S().keys); for (const x of Object.keys(k)) k[x] = k[x].filter((q) => q !== c); if (i < k[a.id].length) k[a.id][i] = c; else k[a.id].push(c); const lost = settings.ACTIONS.find((x) => ['menu', 'confirm'].includes(x.id) && !k[x.id].length); if (lost) toast(t('“{name}” needs at least one key', { name: t(lost.label) }), 'error'); else settings.set({ keys: k }); } drawKeys(); } }, settings.keyName(S().keys[a.id][i])))))))); drawKeys();
      const accent = h('div', { class: 'swatches' }, ['', '#ff4d5e', '#ff8a2a', '#ffc21f', '#2fc46b', '#1fc7d4', '#2f8fff', '#b05cff', '#ff6fc0'].map((c) => { const b = h('button', { type: 'button', class: `swatch ${S().accent === c ? 'on' : ''}`, 'aria-label': c || t('As the theme'), onClick: () => { settings.set({ accent: c }); for (const x of accent.children) x.classList.toggle('on', x === b); } }, c ? '' : 'A'); if (c) b.style.setProperty('--pc', c); return b; }), h('input', { type: 'color', value: S().accent || '#ffc21f', 'aria-label': t('Own colour'), onInput: (e) => settings.set({ accent: e.target.value }) }));
      return h('div', { class: 'settings' },
        h('section', {}, h('h3', {}, t('Language')), h('div', { class: 'langs' }, segmented(Object.entries(LANGS).map(([value, label]) => ({ value, label: `${{ en: '🇬🇧', sv: '🇸🇪' }[value]} ${label}` })), lang(), (v) => { settings.set({ lang: v }); setLang(v); }))),
        h('section', {}, h('h3', {}, t('Look')), field(t('Theme'), h('div', { class: 'themes' }, Object.entries(settings.UI_THEMES).map(([id, n]) => h('button', { type: 'button', class: `theme-pick ${S().theme === id ? 'on' : ''}`, 'data-theme': id, onClick: (e) => { settings.set({ theme: id }); for (const b of e.currentTarget.parentNode.children) b.classList.toggle('on', b === e.currentTarget); } }, h('i'), t(n))))), field(t('Accent colour'), accent), field(t('Text size'), segmented([{ value: 0.9, label: 'A' }, { value: 1, label: 'A' }, { value: 1.2, label: 'A' }, { value: 1.45, label: 'A' }], S().textSize, set('textSize'), 'sizes')), toggle(t('Less movement in the menus'), S().reduceMotion, set('reduceMotion'))),
        h('section', {}, h('h3', {}, t('Graphics')), field(t('View'), segmented([{ value: '3d', label: '3D' }, { value: '2d', label: '2D' }], S().view, (v) => { settings.set({ view: v }); this.app.setView(v); })), field(t('Quality of the 3D view'), segmented(settings.QUALITIES.map((q) => ({ value: q.value, label: t(q.label) })), S().quality, set('quality'))), field(t('Camera'), segmented(opt({ follow: N_('Behind the ball'), top: N_('Whole course') }), S().camera, set('camera'))), toggle(t('Films and replays'), S().films, set('films')), toggle(t('Speech bubbles'), S().bubbles, set('bubbles'))),
        h('section', {}, h('h3', {}, t('Sound')), slider({ label: t('Music'), value: S().music, onInput: set('music') }), slider({ label: t('Sound effects'), value: S().sfx, onInput: (v) => { settings.set({ sfx: v }); this.app.sound.sfx('coin'); } }), toggle(t('The golfers talk gibberish'), S().voices, set('voices')), toggle(t('Everything off'), S().muted, set('muted')), h('div', { class: 'jukebox' }, this.app.sound.musicTracks.map((m) => h('button', { type: 'button', class: 'btn small', onClick: () => this.app.sound.playMusic(m.id) }, `♪ ${t(m.name)}`)))),
        h('section', {}, h('h3', {}, t('Controls')), field(t('Dragging'), segmented(opt({ pull: N_('Pull back like a slingshot'), push: N_('Drag the way the ball goes') }), S().drag, set('drag'))), field(t('Putting with keys'), segmented(opt({ set: N_('Set the power, then putt'), meter: N_('Moving power meter') }), S().swing, set('swing'))), slider({ label: t('Aiming speed'), min: 0.3, max: 2.5, step: 0.1, value: S().aimSpeed, fmt: (v) => `×${v.toLocaleString(locale())}`, onInput: set('aimSpeed') }), toggle(t('Aiming guide'), S().guide, set('guide'), t('How long it is depends on the difficulty.')), 'vibrate' in navigator && toggle(t('Vibrate'), S().vibrate, set('vibrate')), h('p', { class: 'muted' }, t('Click a key to change it, then press the new key. Esc keeps the old one.')), keys, btn(t('Reset the keys'), () => { settings.resetKeys(); drawKeys(); }), h('p', { class: 'muted' }, t('Gamepad: left stick aims, triggers set the power, A putts, B backs, X camera, Y 2D/3D, right stick turns the camera.'))));
    };
  }

  /* ---------------------------------------------------------- own courses */

  courses() {
    const A = this.app, list = settings.get().courses, box = h('div', { class: 'own' }, list.length ? list.map((c, i) => h('div', { class: 'own-card' }, h('b', {}, c.name), h('small', {}, `${t(A.worlds.find((w) => w.id === c.theme)?.name || '')} · ${t('Par {n}', { n: c.par })}`), h('div', { class: 'row' }, btn(t('Play'), () => this.test(c, () => A.goto('courses')), 'small'), btn(t('Edit'), () => this.edit(c), 'small'), A.info.courseSharing && btn(t('Share'), () => shareDialog(c), 'small'), btn(t('Delete'), () => modal({}, () => ({ title: t('Delete “{name}”?', { name: c.name }), body: h('p', {}, t('It cannot be undone.')), actions: [{ label: t('Delete'), className: 'btn-danger', onClick: (close) => { settings.set({ courses: settings.get().courses.filter((_, k) => k !== i) }); close(); this.refresh(); } }, { label: t('Keep it'), primary: true }] })), 'small btn-quiet')))) : h('p', { class: 'empty' }, t('No courses yet. The empty meadow awaits its architect.')));
    const shared = h('div', { class: 'own' }); if (A.info.courseSharing) api.courses().then(({ courses }) => shared.replaceChildren(...(courses.length ? courses.map((c) => h('div', { class: 'own-card' }, h('b', {}, c.name), h('small', {}, `${t('by {name}', { name: c.author })} · ${t(A.worlds.find((w) => w.id === c.theme)?.name || '')} · ${t('Par {n}', { n: c.par })}`), h('div', { class: 'row' }, btn(t('Play'), () => api.course(c.id).then((r) => this.test({ ...r.course, id: r.id }, () => A.goto('courses')), (e) => toast(errorText(e), 'error')), 'small'), btn(t('Copy'), () => api.course(c.id).then((r) => { settings.set({ courses: [...settings.get().courses, { ...r.course, id: crypto.randomUUID?.() || String(Date.now()) }] }); this.refresh(); toast(t('Copied to my courses')); }, (e) => toast(errorText(e), 'error')), 'small')))) : [h('p', { class: 'empty' }, t('Nobody has shared a course yet.'))])), (e) => shared.replaceChildren(h('p', { class: 'empty' }, errorText(e))));
    return this.page(t('Course editor'), [h('div', { class: 'row lead' }, btn(`+ ${t('New course')}`, () => this.edit(null), 'btn-primary', { 'data-first': true }), btn(t('Change one of ours'), () => this.copyFrom()), h('label', { class: 'btn' }, t('Import a file'), h('input', { type: 'file', accept: '.json,application/json', class: 'hidden', onChange: (e) => this.import(e.target.files[0]) }))), h('h2', {}, t('My courses')), box, A.info.courseSharing && [h('h2', {}, t('Shared by others')), shared]], null, 'narrow');
  }
  copyFrom() { modal({ className: 'wide' }, () => ({ title: t('Which hole shall we ruin?'), actions: [{ label: t('Back') }], body: h('div', { class: 'courses small' }, this.app.worlds.flatMap((w) => w.levels.map((l) => h('button', { type: 'button', class: 'course', onClick: () => { document.querySelector('#modal-root .modal-actions .btn')?.click(); const { map, hgt, objs, par, tip } = structuredClone(l); this.edit({ id: '', name: t(l.name), theme: w.id, par, tip: tip ? t(tip) : '', map, hgt, objs }); } }, h('img', { src: `img/levels/${l.id}.webp`, alt: '', loading: 'lazy' }), h('b', {}, t(l.name)))))) })); }
  async import(f) { if (!f) return; try { const c = JSON.parse(await f.text()); const { clean } = await import('./editor.js'); this.edit(clean(c)); } catch (e) { console.warn(e); toast(t('This file is not a Putt Luck course'), 'error'); } }
  edit(c) { this.show('editor', c); }
  test(c, back) { this.app.play({ rules: 'stroke', house: {}, difficulty: 'normal', quick: true, players: [this.s.players.find((p) => !p.cpu) || this.fresh(0)], holes: [{ world: c.theme, def: { ...structuredClone(c), id: `own-${c.id}` } }], back }); }
}

export const DIFF_TEXT = {
  superEasy: N_('A hole like a bathtub, slow obstacles, a long guide and a hole that helps.'), easy: N_('A bigger hole, relaxed obstacles and a good long guide.'), normal: N_('The way it was meant to be.'),
  hard: N_('Short guide, hurried obstacles, slightly shaky hands.'), superHard: N_('Hardly any guide, nervous hands and 30 seconds per stroke.'), insane: N_('No guide, tiny hole, 15 seconds, obstacles on espresso. We warned you.'),
};
