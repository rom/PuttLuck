// Ball designs, drawn on a canvas and wrapped around the ball. The same
// drawings are used for the buttons in the menus and by the 2D view.

import { N_ } from '../i18n.js';

export const BALLS = { classic: N_('Classic'), swirl: N_('Swirl'), eye: N_('Eyeball'), smile: N_('Smiley'), melon: N_('Watermelon'), beach: N_('Beach ball'), planet: N_('Planet'), eight: N_('Lucky eight'), bun: N_('Cinnamon bun'), disco: N_('Disco') };
export const BALL_IDS = Object.keys(BALLS);
export const COLORS = ['#ff4d5e', '#2f8fff', '#ffc21f', '#2fc46b', '#b05cff', '#ff8a2a', '#1fc7d4', '#ff6fc0'];

/** Paints design `id` in the player's colour as an equirectangular map. */
export function drawBall(id, color, w = 512) {
  const c = document.createElement('canvas'), h = w / 2; c.width = w; c.height = h;
  const x = c.getContext('2d'), P = Math.PI, fill = (col) => { x.fillStyle = col; x.fillRect(0, 0, w, h); }, dot = (u, v, r, col, sx = 1) => { x.fillStyle = col; for (const d of [-1, 0, 1]) { x.beginPath(); x.ellipse((u + d) * w, v * h, (r * h * sx) / Math.max(0.2, Math.sin(v * P)), r * h, 0, 0, P * 2); x.fill(); } };
  switch (id) {
    case 'swirl': fill('#ffffff'); x.fillStyle = color; for (let i = 0; i < 6; i++) { x.beginPath(); for (let j = 0; j <= 40; j++) { const v = j / 40, u = i / 6 + v * 0.5; x.lineTo(u * w, v * h); } for (let j = 40; j >= 0; j--) { const v = j / 40, u = i / 6 + v * 0.5 + 1 / 12; x.lineTo(u * w, v * h); } x.fill(); x.save(); x.translate(-w, 0); x.fill(); x.restore(); } break;
    case 'eye': fill('#fffaf2'); x.strokeStyle = '#e2586a'; x.lineWidth = w / 260; for (let i = 0; i < 26; i++) { let u = i / 26, v = i % 2 ? 0.02 : 0.98; x.beginPath(); x.moveTo(u * w, v * h); for (let k = 0; k < 6; k++) { u += Math.sin(i * 7 + k * 3) * 0.012; v += (i % 2 ? 1 : -1) * 0.045; x.lineTo(u * w, v * h); } x.stroke(); } for (const u of [0.25, 0.75]) { dot(u, 0.5, 0.2, color); dot(u, 0.5, 0.155, '#00000033'); dot(u, 0.5, 0.1, '#111'); dot(u - 0.025, 0.44, 0.035, '#fff'); } break;
    case 'smile': fill('#ffd92e'); for (const u of [0.25, 0.75]) { dot(u - 0.055, 0.4, 0.05, '#2a1d00', 0.7); dot(u + 0.055, 0.4, 0.05, '#2a1d00', 0.7); x.strokeStyle = '#2a1d00'; x.lineWidth = h * 0.035; x.lineCap = 'round'; x.beginPath(); x.ellipse(u * w, h * 0.5, w * 0.09, h * 0.2, 0, 0.25, P - 0.25); x.stroke(); dot(u - 0.11, 0.55, 0.035, '#ff9a5a'); dot(u + 0.11, 0.55, 0.035, '#ff9a5a'); } x.fillStyle = color; x.fillRect(0, 0, w, h * 0.12); break;
    case 'melon': fill('#2f9a3c'); x.fillStyle = '#155c22'; for (let i = 0; i < 9; i++) { x.beginPath(); for (let j = 0; j <= 30; j++) x.lineTo((i / 9 + Math.sin(j * 1.9 + i) * 0.008) * w, (j / 30) * h); for (let j = 30; j >= 0; j--) x.lineTo((i / 9 + 0.045 + Math.sin(j * 2.3 + i) * 0.01) * w, (j / 30) * h); x.fill(); } dot(0.5, 0.5, 0.3, '#eaffd0'); dot(0.5, 0.5, 0.27, '#ff4a5a'); for (let i = 0; i < 9; i++) dot(0.5 + Math.cos(i * 2.4) * 0.03 * Math.sqrt(i), 0.5 + Math.sin(i * 2.4) * 0.065 * Math.sqrt(i), 0.018, '#2a1015', 0.7); dot(0, 0.5, 0.12, color); break;
    case 'beach': { const q = [color, '#ffffff', '#ffd23f', '#ffffff', '#3fb6ff', '#ffffff']; q.forEach((col, i) => { x.fillStyle = col; x.fillRect((i / 6) * w, 0, w / 6 + 1, h); }); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h * 0.08); x.fillRect(0, h * 0.92, w, h * 0.08); break; }
    case 'planet': fill(color); for (let i = 0; i < 11; i++) { x.fillStyle = i % 2 ? '#ffffff55' : '#00000026'; x.beginPath(); const y = (i / 11) * h; x.moveTo(0, y); for (let k = 0; k <= 60; k++) x.lineTo((k / 60) * w, y + Math.sin((k / 60) * P * 4 + i * 2) * h * 0.014); for (let k = 60; k >= 0; k--) x.lineTo((k / 60) * w, y + h * 0.05 + Math.sin((k / 60) * P * 6 + i) * h * 0.012); x.fill(); } dot(0.3, 0.63, 0.085, '#00000040', 1.8); dot(0.3, 0.63, 0.055, '#ffffff88', 1.8); break;
    case 'eight': fill('#16181f'); for (const u of [0.25, 0.75]) { dot(u, 0.5, 0.24, '#ffffff'); x.fillStyle = '#16181f'; x.font = `bold ${h * 0.36}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('8', u * w, h * 0.52); } x.fillStyle = color; x.fillRect(0, 0, w, h * 0.09); x.fillRect(0, h * 0.91, w, h * 0.09); break;
    case 'bun': fill('#d9954e'); x.strokeStyle = '#7a3d17'; x.lineWidth = h * 0.045; for (const u of [0.25, 0.75]) { x.beginPath(); for (let i = 0; i < 90; i++) { const a = i * 0.22, r = i * 0.0052; x.lineTo((u + (Math.cos(a) * r) / 2) * w, (0.5 + Math.sin(a) * r) * h); } x.stroke(); } for (let i = 0; i < 60; i++) dot((i * 0.618) % 1, 0.12 + ((i * 0.37) % 0.76), 0.017, '#ffffff'); x.fillStyle = color; x.fillRect(0, h * 0.94, w, h * 0.06); break;
    case 'disco': { const col = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)); for (let j = 0; j < 16; j++) for (let i = 0; i < 32; i++) { const l = 0.45 + ((i * 7 + j * 13) % 10) * 0.055, k = (i * 5 + j * 3) % 4 ? 0.8 : 0.2; x.fillStyle = `rgb(${col.map((q) => Math.round((q + (255 - q) * k) * l)).join()})`; x.fillRect((i / 32) * w + 1, (j / 16) * h + 1, w / 32 - 2, h / 16 - 2); } break; }
    default: fill('#fdfdf8'); x.fillStyle = color; x.fillRect(0, h * 0.44, w, h * 0.12); x.fillStyle = '#fdfdf8'; x.fillRect(0, h * 0.485, w, h * 0.03);
  }
  return c;
}
/** Golf ball dimples as a height map. */
export function dimples(w = 1024) {
  const c = document.createElement('canvas'), h = w / 2; c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  const n = 220; for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, v = Math.acos(y) / Math.PI, u = (i * 0.61803398875) % 1, r = h * 0.036, sx = 1 / Math.max(0.12, Math.sin(v * Math.PI)); for (const d of [-1, 0, 1]) { x.save(); x.translate((u + d) * w, v * h); x.scale(sx, 1); const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, '#777'); g.addColorStop(0.7, '#aaa'); g.addColorStop(1, '#fff'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill(); x.restore(); } }
  return c;
}
