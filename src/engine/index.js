// Attrack scoring engine. Pure functions, no DOM, no storage.
// A test record is stored raw; every metric is derived here on demand,
// so synced copies on different devices can never disagree.

export const CONFIDENCE = ['high', 'medium', 'low', 'tukka'];

// ---------- answers and keys ----------

const num = (s) => {
  const v = parseFloat(String(s).trim());
  return Number.isFinite(v) ? v : null;
};

// NAT keys: "2.5", "2.4:2.6", "2.4..2.6" or "2.4 to 2.6". MSQ keys: "AC". Bonus: "*" or "X".
export function parseKey(raw, type) {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim().toUpperCase();
  if (!s) return null;
  if (s === '*' || s === 'X' || s === 'BONUS') return { bonus: true };
  if (type === 'nat') {
    const m = s.match(/^(-?[\d.]+)\s*(?::|\.\.|TO)\s*(-?[\d.]+)$/);
    if (m) {
      const a = num(m[1]), b = num(m[2]);
      return a === null || b === null ? null : { min: Math.min(a, b), max: Math.max(a, b) };
    }
    const v = num(s);
    return v === null ? null : { min: v, max: v };
  }
  const letters = [...new Set(s.replace(/[^A-D]/g, ''))].sort().join('');
  if (!letters) return null;
  return { letters: type === 'msq' ? letters : letters[0] };
}

export function normalizeAnswer(ans, type) {
  if (ans === null || ans === undefined || ans === '') return null;
  if (type === 'nat') return num(ans) === null ? null : String(num(ans));
  const letters = [...new Set(String(ans).toUpperCase().replace(/[^A-D]/g, ''))].sort().join('');
  return letters ? (type === 'msq' ? letters : letters[0]) : null;
}

function judge(answer, key, type) {
  if (!key) return answer === null ? 'skipped' : 'ungraded';
  if (key.bonus) return 'bonus';
  if (answer === null) return 'skipped';
  if (type === 'nat') {
    const v = num(answer);
    return v !== null && v >= key.min - 1e-9 && v <= key.max + 1e-9 ? 'correct' : 'wrong';
  }
  return answer === key.letters ? 'correct' : 'wrong';
}

const marksFor = (result, q) =>
  result === 'correct' || result === 'bonus' ? q.pos : result === 'wrong' ? q.neg : 0;

// ---------- helpers ----------

const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);
const r1 = (x) => Math.round(x * 10) / 10;

// ---------- single test ----------

export const CAUSES = ['concept', 'calc', 'misread', 'careless', 'guess', 'time'];

// Topic of question n: an explicit tag wins; otherwise the section name (when the test has 2+ sections).
export function topicOf(test, n) {
  const t = test.tags?.[n] || {};
  const secs = test.config?.sections || [];
  const sec = secs.length > 1 ? secs.find((x) => n >= x.from && n <= x.to) : null;
  return { s: (t.s || '').trim() || sec?.name || 'Untagged', c: (t.c || '').trim() };
}

export function gradeTest(test) {
  const key = test.key || {};
  const mcqOnly = !!test.config?.negMcqOnly; // GATE/CAT style: no negative marks for NAT/MSQ
  return test.questions.map((q0) => {
    const q = mcqOnly && q0.type !== 'mcq' ? { ...q0, neg: 0 } : q0;
    const k = parseKey(key[q.n], q.type);
    const answer = normalizeAnswer(q.answer, q.type);
    const first = normalizeAnswer(q.first, q.type);
    const result = judge(answer, k, q.type);
    const firstResult = first === null ? null : judge(first, k, q.type);
    return { ...q, answer, first, result, firstResult, marks: marksFor(result, q), keyed: !!k, topic: topicOf(test, q.n) };
  });
}

export function analyzeTest(test) {
  const qs = gradeTest(test);
  const n = qs.length;
  const attempted = qs.filter((q) => q.answer !== null);
  const correct = qs.filter((q) => q.result === 'correct' || q.result === 'bonus').length;
  const wrong = qs.filter((q) => q.result === 'wrong').length;
  const ungraded = qs.filter((q) => q.result === 'ungraded').length;
  const keyed = qs.filter((q) => q.keyed).length;
  const score = r1(qs.reduce((s, q) => s + q.marks, 0));
  const maxScore = qs.reduce((s, q) => s + q.pos, 0);
  const timeUsed = test.timeUsed || 0;
  const visitedTimes = qs.filter((q) => q.time > 0).map((q) => q.time);
  const med = median(visitedTimes);
  const sinkLimit = Math.max(60, 2 * med);

  // Decision quality: start at 100, every deduction is listed so the number is explainable.
  const deductions = [];
  const deduct = (q, pts, why) => deductions.push({ q: q.n, pts, why });
  for (const q of qs) {
    if (q.time > sinkLimit && q.result !== 'correct' && q.result !== 'bonus') deduct(q, 6, `spent ${Math.round(q.time)}s for no marks`);
    if (q.visits > 3) deduct(q, 3, `opened ${q.visits} times`);
    if (q.conf === 'high' && q.result === 'wrong') deduct(q, 6, 'high confidence but wrong');
    if (q.firstResult === 'correct' && q.result === 'wrong') deduct(q, 12, 'changed a right answer to a wrong one');
    if (q.conf === 'tukka' && q.result === 'wrong' && q.neg < 0) deduct(q, 3, 'guess cost negative marks');
  }
  const decisionQuality = Math.max(0, 100 - deductions.reduce((s, d) => s + d.pts, 0));

  // Confidence calibration
  const calibration = {};
  for (const c of CONFIDENCE) {
    const set = attempted.filter((q) => q.conf === c && q.result !== 'ungraded');
    const ok = set.filter((q) => q.result === 'correct' || q.result === 'bonus').length;
    calibration[c] = { total: set.length, correct: ok, rate: pct(ok, set.length) };
  }
  const gradedAttempted = attempted.filter((q) => q.result !== 'ungraded').length;
  const highWrong = attempted.filter((q) => q.conf === 'high' && q.result === 'wrong').length;
  const lowRight = attempted.filter((q) => q.conf === 'low' && q.result === 'correct').length;

  // Guessing
  const guesses = attempted.filter((q) => q.conf === 'tukka' && q.result !== 'ungraded');
  const guess = {
    total: guesses.length,
    correct: guesses.filter((q) => q.result === 'correct').length,
    net: r1(guesses.reduce((s, q) => s + q.marks, 0)),
  };
  guess.rate = pct(guess.correct, guess.total);

  // Answer changes
  const changed = qs.filter((q) => q.first !== null && q.answer !== q.first);
  const review = {
    changed: changed.length,
    corrective: changed.filter((q) => q.firstResult === 'wrong' && q.result === 'correct').length,
    overthink: changed.filter((q) => q.firstResult === 'correct' && q.result !== 'correct').length,
    net: r1(changed.reduce((s, q) => s + q.marks - (q.first === null ? 0 : marksFor(q.firstResult, q)), 0)),
    items: changed.map((q) => ({
      n: q.n, from: q.first, to: q.answer ?? '—',
      kind: q.firstResult === 'correct' && q.result !== 'correct' ? 'overthink'
        : q.firstResult === 'wrong' && q.result === 'correct' ? 'corrective' : 'neutral',
    })),
  };

  const timeSinks = qs
    .filter((q) => q.time > sinkLimit && q.result !== 'correct' && q.result !== 'bonus')
    .map((q) => ({ n: q.n, time: Math.round(q.time), result: q.result }))
    .sort((a, b) => b.time - a.time);

  const skips = {};
  for (const q of qs) if (q.answer === null && q.skip) skips[q.skip] = (skips[q.skip] || 0) + 1;

  const timeline = analyzeTimeline(test, qs, med);
  const sections = bySection(test.config?.sections, qs);
  const topics = { subject: byTopic(qs, (q) => q.topic.s), chapter: byTopic(qs.filter((q) => q.topic.c), (q) => `${q.topic.s} › ${q.topic.c}`) };

  return {
    id: test.id, exam: test.exam, title: test.title, date: test.date, createdAt: test.createdAt,
    n, score, maxScore, percent: maxScore > 0 ? r1((score / maxScore) * 100) : 0,
    predicted: test.config?.predicted ?? null,
    correct, wrong, ungraded, keyed, skipped: n - attempted.length, attempted: attempted.length,
    pending: keyed < n,
    accuracy: pct(correct, correct + wrong),
    attemptRate: pct(attempted.length, n),
    timeUsed, duration: test.config?.duration || 0, avgTime: n ? Math.round(timeUsed / n) : 0, medianTime: Math.round(med),
    decisionQuality, deductions,
    calibration, confidenceGap: pct(highWrong + lowRight, gradedAttempted), highWrong, lowRight,
    guess, review, timeSinks, wasted: timeSinks.reduce((s, t) => s + t.time, 0), skips,
    early: test.early || null,
    ...timeline,
    sections, topics,
    questions: qs,
  };
}

// ---------- topics ----------
// "Marks lost" on a question = what it was worth minus what you got (a wrong 2-mark GATE MCQ loses 2.67).
const top = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
function topicRow(name) {
  return { name, n: 0, attempted: 0, correct: 0, wrong: 0, skipped: 0, lost: 0, time: 0, causes: {}, skips: {} };
}
function finishRow(r) {
  return { ...r, lost: r1(r.lost), accuracy: pct(r.correct, r.correct + r.wrong), avgTime: r.n ? Math.round(r.time / r.n) : 0, topCause: top(r.causes), topSkip: top(r.skips) };
}
function byTopic(qs, keyFn) {
  const m = new Map();
  for (const q of qs) {
    if (q.result === 'ungraded') continue;
    const k = keyFn(q);
    const r = m.get(k) || topicRow(k);
    r.n++;
    r.time += q.time;
    if (q.answer !== null) r.attempted++;
    if (q.result === 'correct' || q.result === 'bonus') r.correct++;
    else {
      r.lost += q.pos - q.marks;
      if (q.result === 'wrong') { r.wrong++; if (q.cause) r.causes[q.cause] = (r.causes[q.cause] || 0) + 1; }
      else { r.skipped++; if (q.skip) r.skips[q.skip] = (r.skips[q.skip] || 0) + 1; }
    }
    m.set(k, r);
  }
  return [...m.values()].map(finishRow).sort((a, b) => b.lost - a.lost);
}
function mergeTopics(lists) {
  const m = new Map();
  for (const list of lists) for (const x of list) {
    const r = m.get(x.name) || topicRow(x.name);
    for (const k of ['n', 'attempted', 'correct', 'wrong', 'skipped', 'lost', 'time']) r[k] += x[k];
    for (const [k, v] of Object.entries(x.causes)) r.causes[k] = (r.causes[k] || 0) + v;
    for (const [k, v] of Object.entries(x.skips)) r.skips[k] = (r.skips[k] || 0) + v;
    m.set(x.name, r);
  }
  return [...m.values()].map(finishRow).sort((a, b) => b.lost - a.lost);
}

// Per-section results. sections: [{ name, from, to, minutes? }] copied into the test at start.
function bySection(sections, qs) {
  if (!Array.isArray(sections) || sections.length < 2) return [];
  return sections.map((s) => {
    const set = qs.filter((q) => q.n >= s.from && q.n <= s.to);
    const right = set.filter((q) => q.result === 'correct' || q.result === 'bonus').length;
    const wrong = set.filter((q) => q.result === 'wrong').length;
    const attempted = set.filter((q) => q.answer !== null).length;
    return {
      name: s.name, from: s.from, to: s.to, n: set.length, attempted, correct: right, wrong,
      score: r1(set.reduce((t, q) => t + q.marks, 0)), maxScore: r1(set.reduce((t, q) => t + q.pos, 0)),
      accuracy: pct(right, right + wrong), attemptRate: pct(attempted, set.length),
      time: Math.round(set.reduce((t, q) => t + q.time, 0)), allowed: s.minutes ? s.minutes * 60 : null,
    };
  });
}

// Reads the event log: [t seconds, question n, code]. Codes: v visit, a answer, c clear, h hidden, s shown, p pause, r resume.
function analyzeTimeline(test, qs, med) {
  const ev = test.events || [];
  const T = Math.max(test.timeUsed || 0, 1);
  const byN = Object.fromEntries(qs.map((q) => [q.n, q]));

  // when each question received its final answer
  const lastAns = {};
  for (const [t, n, c] of ev) {
    if (c === 'a') lastAns[n] = t;
    if (c === 'c') delete lastAns[n];
  }

  // pace by quarter
  const quarters = [0, 1, 2, 3].map((i) => ({ i, answered: 0, correct: 0, wrong: 0 }));
  for (const [n, t] of Object.entries(lastAns)) {
    const q = byN[n];
    if (!q || q.answer === null) continue;
    const b = quarters[Math.min(3, Math.floor((t / T) * 4))];
    b.answered++;
    if (q.result === 'correct' || q.result === 'bonus') b.correct++;
    if (q.result === 'wrong') b.wrong++;
  }
  for (const b of quarters) b.accuracy = pct(b.correct, b.correct + b.wrong);

  // cumulative attempts curve (for the chart)
  const curve = Object.values(lastAns).sort((a, b) => a - b).map((t, i) => [Math.round(t), i + 1]);

  // tab-away time and idle gaps
  let hidden = 0, hiddenCount = 0, hideAt = null, pausedAt = null;
  const gaps = [];
  const idleLimit = Math.max(120, 3 * med);
  let prev = 0;
  for (const [t, , c] of ev) {
    // a gap counts as idle only if the test was running and the tab was visible during it
    if (pausedAt === null && hideAt === null && t - prev > idleLimit) gaps.push({ from: Math.round(prev), to: Math.round(t) });
    if (c === 'h') { hideAt = t; hiddenCount++; }
    if (c === 's' && hideAt !== null) { hidden += t - hideAt; hideAt = null; }
    if (c === 'p') pausedAt = t;
    if (c === 'r') pausedAt = null;
    prev = t;
  }
  if (hideAt !== null) hidden += T - hideAt;

  // Attempt collapse after a knowledge wall: 3+ questions in a row (in the order first opened)
  // that ended wrong or skipped, after which the attempt rate falls to under half of what it was.
  const order = [];
  const seen = new Set();
  for (const [t, n, c] of ev) if (c === 'v' && !seen.has(n) && byN[n]) { seen.add(n); order.push({ q: byN[n], t }); }
  let collapse = null;
  let run = 0;
  for (let i = 0; i < order.length && !collapse; i++) {
    const r = order[i].q.result;
    run = r === 'wrong' || r === 'skipped' ? run + 1 : 0;
    if (run >= 3) {
      const before = order.slice(0, i - 2), after = order.slice(i + 1);
      const rate = (arr) => (arr.length ? arr.filter((o) => o.q.answer !== null).length / arr.length : 0);
      const rb = rate(before), ra = rate(after);
      if (before.length >= 3 && after.length >= 3 && rb >= 0.5 && ra < rb * 0.5) {
        collapse = { wallStart: order[i - 2].q.n, wallEnd: order[i].q.n, at: Math.round(order[i].t), before: Math.round(rb * 100), after: Math.round(ra * 100) };
      }
    }
  }

  // Late-test fatigue: accuracy in the last quarter vs the first half
  const firstHalf = quarters[0].correct + quarters[1].correct, firstHalfN = firstHalf + quarters[0].wrong + quarters[1].wrong;
  const lastN = quarters[3].correct + quarters[3].wrong;
  let fatigue = null;
  if (firstHalfN >= 3 && lastN >= 3) {
    const a = (firstHalf / firstHalfN) * 100, b = (quarters[3].correct / lastN) * 100;
    if (a - b >= 25) fatigue = { early: Math.round(a), late: Math.round(b) };
  }

  return { quarters, curve, hidden: Math.round(hidden), hiddenCount, idleGaps: gaps, collapse, fatigue };
}

// ---------- history: badges, streak, trends ----------

export const BADGES = [
  { id: 'tukka_genius', icon: '🎲', name: 'Tukka Genius', desc: 'Two or more guesses, at least 60% of them right.' },
  { id: 'false_prophet', icon: '🔮', name: 'False Prophet', desc: 'Two or more high-confidence answers that were wrong.' },
  { id: 'ice_cold', icon: '🧊', name: 'Ice Cold', desc: 'Two or more low-confidence answers that were right.' },
  { id: 'roy_mustang', icon: '🔥', name: 'Roy Mustang', desc: 'Scored 20+ percentage points above your previous test of the same exam.' },
  { id: 'sniper', icon: '🎯', name: 'Sniper', desc: '80%+ of questions right, averaging under 45 s each.' },
  { id: 'haaland_mode', icon: '⚡', name: 'Haaland Mode', desc: 'Decision quality 90+ and 80%+ of questions right.' },
  { id: 'sunk_cost', icon: '⚓', name: 'Sunk Cost Fallacy', desc: 'Two or more questions past 3 minutes that earned nothing.' },
  { id: 'professor_delusion', icon: '🎓', name: 'Professor Delusion', desc: 'Over 4 minutes on a high-confidence answer that was wrong.' },
  { id: 'magnum_opus', icon: '👑', name: 'Magnum Opus', desc: 'A new personal best after at least 4 earlier tests.' },
  { id: 'character_arc', icon: '📈', name: 'Character Arc', desc: '15+ points above your worst test.' },
  { id: 'nostradamus', icon: '🧙', name: 'Nostradamus', desc: 'Predicted score within 2% of the maximum marks.' },
  { id: 'panic_swapper', icon: '😵', name: 'Panic Swapper', desc: 'Changed one answer 3+ times and still got it wrong.' },
  { id: 'pure_instinct', icon: '🦅', name: 'Pure Instinct', desc: 'Right in under 15 s, first look, no changes.' },
  { id: 'iron_focus', icon: '🛡️', name: 'Iron Focus', desc: 'Used 90%+ of the time with no tab switches or idle gaps.' },
  { id: 'clean_sheet', icon: '🧤', name: 'Clean Sheet', desc: 'Attempted at least half and got none wrong.' },
];

function badgesFor(a, prev) {
  if (a.pending) return [];
  const qs = a.questions, b = [];
  const ok = (q) => q.result === 'correct';
  if (a.guess.total >= 2 && a.guess.rate >= 60) b.push('tukka_genius');
  if (a.highWrong >= 2) b.push('false_prophet');
  if (a.lowRight >= 2) b.push('ice_cold');
  const sameExam = prev.filter((p) => p.exam === a.exam);
  if (sameExam.length && a.percent - sameExam[sameExam.length - 1].percent >= 20) b.push('roy_mustang');
  const right = qs.filter(ok);
  if (a.n && right.length / a.n >= 0.8 && right.reduce((s, q) => s + q.time, 0) / right.length < 45) b.push('sniper');
  if (a.n && a.decisionQuality >= 90 && a.correct / a.n >= 0.8) b.push('haaland_mode');
  if (qs.filter((q) => q.time > 180 && q.marks <= 0).length >= 2) b.push('sunk_cost');
  if (qs.some((q) => q.conf === 'high' && q.time > 240 && q.result === 'wrong')) b.push('professor_delusion');
  if (prev.length >= 4 && prev.every((p) => a.percent > p.percent)) b.push('magnum_opus');
  if (prev.length && a.percent - Math.min(...prev.map((p) => p.percent)) >= 15) b.push('character_arc');
  if (a.predicted !== null && a.predicted !== undefined && a.maxScore > 0 && Math.abs(a.predicted - a.score) <= Math.max(1, a.maxScore * 0.02)) b.push('nostradamus');
  if (qs.some((q) => q.changes >= 3 && q.result === 'wrong')) b.push('panic_swapper');
  if (qs.some((q) => ok(q) && q.time < 15 && q.visits <= 1 && !q.changes)) b.push('pure_instinct');
  if (a.duration && a.timeUsed >= a.duration * 0.9 && !a.hiddenCount && !a.idleGaps.length) b.push('iron_focus');
  if (a.attemptRate >= 50 && a.wrong === 0 && a.correct > 0) b.push('clean_sheet');
  return b;
}

// Analyze every test in creation order so history-based badges are stable.
export function analyzeAll(tests) {
  const sorted = [...tests].filter((t) => !t.deleted).sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0));
  const out = [];
  const graded = [];
  for (const t of sorted) {
    const a = analyzeTest(t);
    a.badges = badgesFor(a, graded);
    if (!a.pending) graded.push(a);
    out.push(a);
  }
  return out;
}

export function badgeCounts(analyses) {
  const c = {};
  for (const a of analyses) for (const id of a.badges) c[id] = (c[id] || 0) + 1;
  return c;
}

const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
export function streak(analyses, now = Date.now()) {
  const days = new Set(analyses.map((a) => dayKey(a.createdAt || a.date)));
  let s = 0;
  let d = now;
  if (!days.has(dayKey(d))) d -= 864e5; // a streak survives until the end of today
  while (days.has(dayKey(d))) { s++; d -= 864e5; }
  return s;
}

// Combine several analyses into one view for "all tests" analytics.
export function aggregate(list) {
  const g = list.filter((a) => !a.pending);
  const sum = (f) => g.reduce((s, a) => s + f(a), 0);
  const calibration = {};
  for (const c of CONFIDENCE) {
    const total = sum((a) => a.calibration[c].total), correct = sum((a) => a.calibration[c].correct);
    calibration[c] = { total, correct, rate: pct(correct, total) };
  }
  const guessTotal = sum((a) => a.guess.total), guessCorrect = sum((a) => a.guess.correct);
  const skips = {};
  for (const a of g) for (const [k, v] of Object.entries(a.skips)) skips[k] = (skips[k] || 0) + v;
  const correct = sum((a) => a.correct), wrong = sum((a) => a.wrong);
  const secMap = new Map();
  for (const a of g) for (const x of a.sections || []) {
    const m = secMap.get(x.name) || { name: x.name, n: 0, attempted: 0, correct: 0, wrong: 0, score: 0, maxScore: 0, time: 0, allowed: 0, tests: 0 };
    for (const k of ['n', 'attempted', 'correct', 'wrong', 'score', 'maxScore', 'time']) m[k] += x[k];
    m.allowed += x.allowed || 0;
    m.tests++;
    secMap.set(x.name, m);
  }
  const sections = [...secMap.values()].map((m) => ({ ...m, score: r1(m.score), maxScore: r1(m.maxScore), accuracy: pct(m.correct, m.correct + m.wrong), allowed: m.allowed || null }));
  const causes = {};
  for (const a of g) for (const q of a.questions) if (q.result === 'wrong' && q.cause) causes[q.cause] = (causes[q.cause] || 0) + 1;
  return {
    sections,
    topics: { subject: mergeTopics(g.map((a) => a.topics.subject)), chapter: mergeTopics(g.map((a) => a.topics.chapter)) },
    causes,
    count: g.length,
    avgPercent: g.length ? r1(sum((a) => a.percent) / g.length) : 0,
    avgDQ: g.length ? Math.round(sum((a) => a.decisionQuality) / g.length) : 0,
    accuracy: pct(correct, correct + wrong),
    attemptRate: pct(sum((a) => a.attempted), sum((a) => a.n)),
    calibration,
    guess: { total: guessTotal, correct: guessCorrect, rate: pct(guessCorrect, guessTotal), net: r1(sum((a) => a.guess.net)) },
    review: { changed: sum((a) => a.review.changed), corrective: sum((a) => a.review.corrective), overthink: sum((a) => a.review.overthink), net: r1(sum((a) => a.review.net)) },
    wasted: sum((a) => a.wasted),
    skips,
    collapses: g.filter((a) => a.collapse).length,
    fatigued: g.filter((a) => a.fatigue).length,
    trend: g.map((a) => ({ id: a.id, date: a.date, exam: a.exam, percent: a.percent, accuracy: a.accuracy, dq: a.decisionQuality })),
  };
}

// ---------- advice ----------

export const CAUSE_TEXT = { concept: 'concept gaps', calc: 'calculation slips', misread: 'misread questions', careless: 'careless mistakes', guess: 'guesses', time: 'rushed for time' };
const fmtQ = (ns) => (ns.length > 3 ? `Q${ns.slice(0, 3).join(', Q')} and ${ns.length - 3} more` : `Q${ns.join(', Q')}`);

export function tips(a) {
  const t = [];
  if (a.pending) t.push({ tone: 'info', title: 'Answer key missing', body: `${a.n - a.keyed} question(s) have no key yet. Add it to see your full score and badges.` });
  const worst = a.topics.subject.find((x) => x.name !== 'Untagged' && x.lost > 0 && x.correct + x.wrong + x.skipped >= 2 && x.n - x.correct >= 2);
  if (worst && a.topics.subject.filter((x) => x.name !== 'Untagged').length > 1) {
    const why = worst.topCause && worst.causes[worst.topCause] * 2 >= worst.wrong ? ` Most wrong answers there were ${CAUSE_TEXT[worst.topCause]}.` : '';
    t.push({ tone: 'warn', title: `${worst.name} cost the most`, body: `You lost ${worst.lost} marks in ${worst.name} (${worst.wrong} wrong, ${worst.skipped} skipped).${why}` });
  }
  if (a.timeSinks.length) t.push({ tone: 'warn', title: 'Cut losses sooner', body: `${fmtQ(a.timeSinks.map((s) => s.n))} took ${a.wasted}s and earned nothing. Your median question takes ${a.medianTime}s, so set a cap near ${Math.max(60, a.medianTime * 2)}s and move on when you hit it.` });
  if (a.review.overthink) t.push({ tone: 'bad', title: 'Trust your first answer', body: `You changed ${a.review.overthink} right answer(s) to wrong ones. Only change an answer when you find a specific mistake in your working.` });
  if (a.review.corrective && !a.review.overthink) t.push({ tone: 'good', title: 'Your reviews pay off', body: `Changes gained you ${a.review.net} marks. Keep leaving a few minutes at the end for review.` });
  const rev = Object.entries(a.skips).filter(([k]) => ['revision', 'fatigued', 'bored'].includes(k)).reduce((s, [, v]) => s + v, 0);
  if (rev) t.push({ tone: 'warn', title: 'Marks you could have had', body: `${rev} skipped question(s) were marked as needing revision, fatigue or boredom. Those are topics you nearly know, so revise them first.` });
  if (a.calibration.high.total >= 3 && a.calibration.high.rate < 75) t.push({ tone: 'bad', title: 'High confidence is not reliable yet', body: `Only ${a.calibration.high.rate}% of your "high" answers were right. Recheck units and signs before marking something as certain.` });
  if (a.guess.total >= 2 && a.guess.net < 0) t.push({ tone: 'bad', title: 'Guessing is costing you', body: `Guesses earned ${a.guess.net} marks in total. With negative marking, guess only when you can rule out two options.` });
  if (a.guess.total >= 2 && a.guess.net > 0) t.push({ tone: 'good', title: 'Your guesses are educated', body: `Guesses earned ${a.guess.net} marks. Your elimination is working.` });
  if (a.collapse) t.push({ tone: 'bad', title: 'Attempt collapse', body: `After Q${a.collapse.wallStart}–Q${a.collapse.wallEnd} went badly, your attempt rate fell from ${a.collapse.before}% to ${a.collapse.after}%. When you hit a hard patch, skip ahead to an easier section and come back.` });
  if (a.fatigue) t.push({ tone: 'warn', title: 'Late-test fatigue', body: `Accuracy dropped from ${a.fatigue.early}% in the first half to ${a.fatigue.late}% in the last quarter. Practise full-length tests to build stamina.` });
  if (a.hiddenCount) t.push({ tone: 'warn', title: 'You left the tab', body: `You switched away ${a.hiddenCount} time(s) for ${a.hidden}s in total.` });
  if (a.early && a.duration && a.timeUsed < a.duration * 0.85) t.push({ tone: 'warn', title: 'Use the full time', body: `You submitted with ${Math.round((a.duration - a.timeUsed) / 60)} min left (reason: ${a.early}). Use spare minutes to recheck high-mark questions.` });
  if (a.predicted !== null && a.predicted !== undefined && !a.pending) {
    const d = r1(a.score - a.predicted);
    if (Math.abs(d) > a.maxScore * 0.1) t.push({ tone: 'info', title: d > 0 ? 'You undersold yourself' : 'You overestimated', body: `You predicted ${a.predicted} and scored ${a.score}.` });
  }
  return t;
}

// ---------- rank predictor ----------

// points: [{ marks, rank }]. Interpolates in log(rank), which follows real rank curves much better than straight lines.
export function predictRank(score, points) {
  const p = (points || []).filter((x) => x.rank > 0).sort((a, b) => a.marks - b.marks);
  if (p.length < 2) return null;
  const L = (x) => Math.log(x.rank);
  let i = p.findIndex((x) => x.marks >= score);
  if (i <= 0) i = i === 0 ? 1 : p.length - 1;
  const a = p[i - 1], b = p[i];
  const f = (score - a.marks) / (b.marks - a.marks || 1);
  const rank = Math.max(1, Math.round(Math.exp(L(a) + f * (L(b) - L(a)))));
  const m = Math.max(5, Math.round(rank * 0.15));
  return { rank, low: Math.max(1, rank - m), high: rank + m, extrapolated: score < p[0].marks || score > p[p.length - 1].marks };
}

// ---------- AI coach input ----------

// Small, structured summary so the model gets the patterns, not thousands of raw numbers.
export function coachSummary(analyses) {
  const recent = analyses.filter((a) => !a.pending).slice(-8);
  return {
    overall: (({ trend, topics, sections, ...rest }) => ({
      ...rest,
      weakestTopics: topics.subject.filter((t) => t.name !== 'Untagged').slice(0, 6).map((t) => ({ topic: t.name, questions: t.n, accuracy: t.accuracy, marksLost: t.lost, avgSeconds: t.avgTime, mainMistake: t.topCause, mainSkipReason: t.topSkip })),
      sections: sections.map((x) => ({ name: x.name, score: `${x.score}/${x.maxScore}`, accuracy: x.accuracy })),
    }))(aggregate(recent)),
    tests: recent.map((a) => ({
      date: a.date, exam: a.exam, score: `${a.score}/${a.maxScore}`, predicted: a.predicted,
      accuracy: a.accuracy, attemptRate: a.attemptRate, dq: a.decisionQuality,
      minutesUsed: Math.round(a.timeUsed / 60), minutesAllowed: Math.round(a.duration / 60),
      calibration: Object.fromEntries(CONFIDENCE.map((c) => [c, a.calibration[c].rate === null ? null : `${a.calibration[c].rate}% of ${a.calibration[c].total}`])),
      guessNet: a.guess.net, overthink: a.review.overthink, corrective: a.review.corrective,
      timeSinks: a.timeSinks.slice(0, 4), skips: a.skips, collapse: a.collapse, fatigue: a.fatigue,
      tabSwitches: a.hiddenCount, earlySubmit: a.early,
    })),
  };
}

export function coachPrompt(analyses) {
  return `You are an exam strategy coach. Below is a summary of my recent mock tests from Attrack, which records how I take each test: time per question, answer changes, my confidence (high, medium, low, or "tukka" meaning a guess), why I skipped questions, and whether my attempts collapsed after a run of hard questions.

Please give me:
1. The two or three patterns that cost me the most marks, with the numbers that show them.
2. Whether my confidence matches reality, and what to change.
3. Exactly what to do differently in my next test, as 3 short rules.

Keep it direct and specific. No generic study advice.

Data:
${JSON.stringify(coachSummary(analyses))}`;
}
