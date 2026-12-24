// JSON API client for the PuttLuck server. The game works without it (no top
// list and no shared courses then).

import { t, N_ } from './i18n.js';

async function call(method, path, body) {
  const opts = { method, headers: {}, credentials: 'same-origin', cache: 'no-store' };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(path, opts); } catch { throw new Error(N_('The clubhouse cannot be reached. Check your connection.')); }
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) { const e = new Error((data && data.error) || N_('Request failed ({n})').replace('{n}', res.status)); e.status = res.status; throw e; }
  return data;
}

/** An error for the player. The server's details after a colon stay English. */
export function errorText(e) {
  const text = e.message.replace(/: .*/s, ''), n = text.match(/\d+/)?.[0], s = t(text.replace(/\d+/, '{n}'), { n });
  return s === text ? e.message : s;
}

export const api = {
  info: () => call('GET', 'api/info'),
  scores: (difficulty = 'all') => call('GET', `api/scores?difficulty=${encodeURIComponent(difficulty)}`),
  startRound: (setup) => call('POST', 'api/rounds', setup),
  finishHole: (id, report) => call('POST', `api/rounds/${id}/holes`, report),
  // The arcade launcher watches POSTs to /api/scores to know that a round ended;
  // "score" is informational (the server uses its own).
  submit: (round, name, score, difficulty) => call('POST', 'api/scores', { round, name, score, difficulty }),
  courses: () => call('GET', 'api/courses'),
  course: (id) => call('GET', `api/courses/${encodeURIComponent(id)}`),
  share: (body) => call('POST', 'api/courses', body),
  unshare: (id, secret) => call('POST', `api/courses/${encodeURIComponent(id)}/delete`, { secret }),
};
