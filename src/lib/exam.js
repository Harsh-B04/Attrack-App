// Live test session. Time is measured from timestamps (not by counting interval ticks),
// so it stays accurate when the tab is in the background or the device is slow.
import { getState, setSession, saveTest } from './store.js';
import { normalizeAnswer } from '../engine/index.js';
import * as db from './db.js';
import { uid } from './util.js';

const now = () => Date.now();
export const elapsed = (s) => s.elapsed + (s.paused ? 0 : (now() - s.runAt) / 1000);
const stamp = (s) => Math.round(elapsed(s) * 10) / 10;
const log = (s, n, c) => s.events.push([stamp(s), n, c]);

// add the time spent on the current question so far
function settle(s) {
  if (s.paused) return;
  const q = s.questions[s.cur];
  q.time = Math.round((q.time + (now() - s.qAt) / 1000) * 10) / 10;
  s.elapsed = elapsed(s);
  s.runAt = s.qAt = now();
}

function mutate(fn, persistNow = false) {
  const s = getState().session;
  if (!s) return;
  if (fn(s) === false) return;
  setSession(s, persistNow);
}

// ---- sections ----
// config.sections: [{ name, from, to, minutes? }]. config.sectional = every section has its own timer and locks when it ends.
export const sections = (s) => s.config.sections || [];
export const secOf = (s, i) => Math.max(0, sections(s).findIndex((x) => i + 1 >= x.from && i + 1 <= x.to));
export function sectionUsed(s, k = s.sec || 0) {
  const sec = sections(s)[k];
  if (!sec) return 0;
  let t = 0;
  for (const q of s.questions) if (q.n >= sec.from && q.n <= sec.to) t += q.time;
  if (!s.paused && secOf(s, s.cur) === k) t += (now() - s.qAt) / 1000;
  return t;
}
export const timeLeft = (s) => (s.config.sectional ? sections(s)[s.sec || 0].minutes * 60 - sectionUsed(s) : s.config.duration - elapsed(s));

export function start({ exam, title, config, questions, key, mode, pdfName }) {
  const t = now();
  const s = { id: uid(), exam, title, config, questions, key: key || {}, mode, pdfName, events: [], elapsed: 0, paused: false, runAt: t, qAt: t, cur: 0, sec: 0, createdAt: t };
  s.questions[0].visits = 1;
  log(s, 1, 'v');
  setSession(s, true);
}

export const go = (i) => mutate((s) => {
  if (s.paused || i === s.cur || i < 0 || i >= s.questions.length) return false;
  if (s.config.sectional && secOf(s, i) !== (s.sec || 0)) return false; // timed sections are locked
  settle(s);
  s.cur = i;
  s.sec = secOf(s, i);
  const q = s.questions[i];
  q.visits++;
  log(s, q.n, 'v');
});

export const answer = (raw) => mutate((s) => {
  if (s.paused) return false;
  const q = s.questions[s.cur];
  const v = normalizeAnswer(raw, q.type);
  if (v === q.answer) return false;
  if (v === null) { q.answer = null; log(s, q.n, 'c'); return; }
  if (q.first === null) q.first = v; else q.changes++;
  q.answer = v;
  q.skip = '';
  log(s, q.n, 'a');
});

export const setType = (type) => mutate((s) => {
  const q = s.questions[s.cur];
  q.type = type;
  if (q.answer !== null && normalizeAnswer(q.answer, type) !== q.answer) { q.answer = null; log(s, q.n, 'c'); }
});

export function confidence(c) {
  let advance = false;
  mutate((s) => {
    const q = s.questions[s.cur];
    q.conf = q.conf === c ? null : c;
    advance = !s.paused && q.conf !== null && q.answer !== null && getState().settings.autoAdvance && s.cur < s.questions.length - 1;
  });
  if (advance) { const at = getState().session.cur; setTimeout(() => getState().session?.cur === at && go(at + 1), 250); }
}

export const toggleFlag = () => mutate((s) => { const q = s.questions[s.cur]; q.flag = !q.flag; });
export const skipReason = (r, note = '') => mutate((s) => { const q = s.questions[s.cur]; q.skip = q.skip === r && !note ? '' : r; q.skipNote = note; });

// Timed sections only: close the current one and open the next. Returns false if it was the last.
export function nextSection() {
  const s = getState().session;
  if (!s || !s.config.sectional) return false;
  const k = (s.sec || 0) + 1;
  const sec = sections(s)[k];
  if (!sec) return false;
  mutate((x) => {
    settle(x);
    x.events.push([stamp(x), k, 'S']);
    x.sec = k;
    x.cur = sec.from - 1;
    x.questions[x.cur].visits++;
    log(x, sec.from, 'v');
  }, true);
  return true;
}

export const pause = () => mutate((s) => { if (s.paused) return false; settle(s); s.paused = true; log(s, s.questions[s.cur].n, 'p'); }, true);
export const resume = () => mutate((s) => { if (!s.paused) return false; s.paused = false; s.runAt = s.qAt = now(); log(s, s.questions[s.cur].n, 'r'); }, true);

export const visibility = (hidden) => mutate((s) => {
  if (s.paused) return false;
  settle(s);
  log(s, s.questions[s.cur].n, hidden ? 'h' : 's');
}, hidden);

// called every few seconds so a crash or closed tab loses almost nothing
export const checkpoint = () => mutate((s) => { if (s.paused) return false; settle(s); });

export function finish(early = null) {
  const s = getState().session;
  if (!s) return null;
  settle(s);
  const test = {
    id: s.id, v: 2, exam: s.exam, title: s.title || '', mode: s.mode, pdfName: s.pdfName || '',
    date: new Date(s.createdAt).toLocaleDateString('en-CA'), createdAt: s.createdAt,
    config: s.config, key: s.key, early,
    timeUsed: Math.round(Math.min(s.elapsed, s.config.duration || Infinity)),
    questions: s.questions, events: s.events,
  };
  const saved = saveTest(test);
  setSession(null);
  // keep the paper (on this device only) so questions can be snapshotted for review
  if (s.mode === 'pdf') db.get('pdf').then((b) => b && db.set(`pdf:${s.id}`, b)).then(() => db.del('pdf')).catch(() => {});
  else db.del('pdf');
  return saved;
}

export function discard() {
  setSession(null);
  db.del('pdf');
}
