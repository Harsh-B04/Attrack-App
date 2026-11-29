export const mmss = (s) => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m)) + ':' + String(x).padStart(2, '0');
};
export const dur = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m` : s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)}s`);
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const fmtDate = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const cls = (...a) => a.filter(Boolean).join(' ');
export const nOr = (v, d = '—') => (v === null || v === undefined || Number.isNaN(v) ? d : v);

export function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  // guard against spreadsheet formula injection
  const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCSV = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n');

export function testsCSV(analyses) {
  const head = ['Date', 'Exam', 'Title', 'Score', 'Max', 'Percent', 'Predicted', 'Accuracy %', 'Attempt %', 'Decision quality', 'Minutes used', 'Overthinks', 'Corrective changes', 'Guess net marks', 'Badges'];
  return toCSV([head, ...analyses.map((a) => [a.date, a.exam, a.title, a.score, a.maxScore, a.percent, a.predicted, a.accuracy, a.attemptRate, a.decisionQuality, Math.round(a.timeUsed / 60), a.review.overthink, a.review.corrective, a.guess.net, a.badges.join(' ')])]);
}

export function questionsCSV(analyses) {
  const head = ['Date', 'Exam', 'Q', 'Type', 'Result', 'Marks', 'Answer', 'First answer', 'Time (s)', 'Visits', 'Changes', 'Confidence', 'Skip reason', 'Flagged'];
  const rows = [head];
  for (const a of analyses) for (const q of a.questions) rows.push([a.date, a.exam, q.n, q.type, q.result, q.marks, q.answer, q.first, Math.round(q.time), q.visits, q.changes, q.conf, q.skip, q.flag ? 'yes' : '']);
  return toCSV(rows);
}

// pdf.js is ~400 KB, so it only loads when someone actually opens a PDF.
let pdfjs;
export async function loadPdf(buffer) {
  if (!pdfjs) {
    const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    pdfjs = lib;
  }
  return pdfjs.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise;
}
export const nav = (path) => { location.hash = path; };
