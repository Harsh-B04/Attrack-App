import { test } from 'node:test';
import assert from 'node:assert/strict';
import { topicOf, parseKey, normalizeAnswer, analyzeTest, analyzeAll, predictRank, streak, aggregate, tips, coachPrompt } from './index.js';

const q = (n, o = {}) => ({ n, type: 'mcq', pos: 4, neg: -1, answer: null, first: null, changes: 0, visits: 1, time: 30, conf: null, skip: '', ...o });

// The old app's demo test, rebuilt in the new format. Old results: score 11, accuracy 80, 2 changes.
const demo = {
  id: 't1', exam: 'JEE', createdAt: 1, date: '2026-11-20', timeUsed: 260,
  config: { duration: 360, predicted: 12 },
  key: { 1: 'A', 2: 'C', 3: 'B', 4: 'A', 5: 'B' },
  questions: [
    q(1, { answer: 'A', first: 'A', time: 20, conf: 'high' }),
    q(2, { answer: 'C', first: 'C', time: 35, conf: 'medium' }),
    q(3, { answer: 'B', first: 'C', changes: 1, visits: 2, time: 40, conf: 'medium' }),
    q(4, { answer: 'D', first: 'A', changes: 1, visits: 3, time: 120, conf: 'low' }),
    q(5, { answer: 'B', first: 'B', time: 45, conf: 'tukka' }),
  ],
  events: [[0, 1, 'v'], [10, 1, 'a'], [20, 2, 'v'], [40, 2, 'a'], [55, 3, 'v'], [70, 3, 'a'], [95, 4, 'v'], [200, 4, 'a'], [215, 5, 'v'], [250, 5, 'a']],
};

test('keys and answers normalise', () => {
  assert.deepEqual(parseKey('b', 'mcq'), { letters: 'B' });
  assert.deepEqual(parseKey('ca', 'msq'), { letters: 'AC' });
  assert.deepEqual(parseKey('2.6:2.4', 'nat'), { min: 2.4, max: 2.6 });
  assert.deepEqual(parseKey('-1.5 to -1.2', 'nat'), { min: -1.5, max: -1.2 });
  assert.deepEqual(parseKey('*', 'mcq'), { bonus: true });
  assert.equal(parseKey('', 'mcq'), null);
  assert.equal(normalizeAnswer('ba', 'msq'), 'AB');
  assert.equal(normalizeAnswer('abc', 'mcq'), 'A');
});

test('demo test matches the old engine where the old engine was right', () => {
  const a = analyzeTest(demo);
  assert.equal(a.score, 15);          // 4 right x4, 1 wrong x-1
  assert.equal(a.maxScore, 20);
  assert.equal(a.accuracy, 80);
  assert.equal(a.attemptRate, 100);
  assert.equal(a.review.changed, 2);
  assert.equal(a.review.corrective, 1);
  assert.equal(a.review.overthink, 1);
  assert.equal(a.review.net, 0);       // +5 on Q3, -5 on Q4
  assert.equal(a.guess.rate, 100);
  assert.equal(a.pending, false);
  // Q4: overthink (12) + time sink (6, 120s > 2x median 40s)
  assert.equal(a.decisionQuality, 82);
});

test('NAT, MSQ and bonus questions grade correctly', () => {
  const t = {
    id: 'x', createdAt: 1, timeUsed: 60, config: {}, key: { 1: '2.4:2.6', 2: 'AC', 3: '*', 4: 'B' },
    questions: [q(1, { type: 'nat', answer: '2.5', neg: 0 }), q(2, { type: 'msq', answer: 'CA', neg: 0 }), q(3), q(4, { answer: 'C' })],
  };
  const a = analyzeTest(t);
  assert.deepEqual(a.questions.map((x) => x.result), ['correct', 'correct', 'bonus', 'wrong']);
  assert.equal(a.score, 11);
});

test('missing key leaves the test pending, with no badges', () => {
  const t = { ...demo, id: 'p', key: { 1: 'A' } };
  const [a] = analyzeAll([t]);
  assert.equal(a.pending, true);
  assert.equal(a.ungraded, 4);
  assert.deepEqual(a.badges, []);
  assert.equal(tips(a)[0].title, 'Answer key missing');
});

test('first visit is not counted as a revisit and Nostradamus uses a tolerance', () => {
  const [a] = analyzeAll([{ ...demo, config: { duration: 360, predicted: 15 } }]);
  assert.ok(a.badges.includes('nostradamus'));
  assert.ok(a.badges.includes('tukka_genius') === false); // one guess only
});

test('attempt collapse is detected after a run of wrong/skipped questions', () => {
  const qs = [], ev = [], key = {};
  for (let i = 1; i <= 12; i++) {
    key[i] = 'A';
    const answered = i <= 4 ? 'A' : i <= 7 ? (i === 6 ? null : 'B') : i === 9 ? 'A' : null;
    qs.push(q(i, { answer: answered, first: answered }));
    ev.push([i * 30, i, 'v']);
    if (answered) ev.push([i * 30 + 10, i, 'a']);
  }
  const a = analyzeTest({ id: 'c', createdAt: 1, timeUsed: 400, config: {}, key, questions: qs, events: ev });
  assert.ok(a.collapse, 'collapse expected');
  assert.equal(a.collapse.wallStart, 5);
});

test('rank prediction interpolates in log space', () => {
  const pts = [{ marks: 80, rank: 10 }, { marks: 60, rank: 100 }, { marks: 40, rank: 1000 }];
  assert.equal(predictRank(70, pts).rank, 32);
  assert.equal(predictRank(60, pts).rank, 100);
  assert.ok(predictRank(90, pts).extrapolated);
  assert.equal(predictRank(50, [{ marks: 60, rank: 100 }]), null);
});

test('streak counts consecutive days', () => {
  const day = (d) => ({ createdAt: Date.parse(`2026-11-${d}T10:00:00Z`) });
  const now = Date.parse('2026-11-26T12:00:00Z');
  assert.equal(streak([day(26), day(25), day(24), day(22)], now), 3);
  assert.equal(streak([day(25), day(24)], now), 2);
  assert.equal(streak([day(23)], now), 0);
});

test('aggregate and coach prompt build without errors', () => {
  const all = analyzeAll([demo, { ...demo, id: 't2', createdAt: 2 }]);
  const g = aggregate(all);
  assert.equal(g.count, 2);
  assert.equal(g.review.overthink, 2);
  assert.ok(coachPrompt(all).length < 6000);
});

test('section results add up and follow the copied ranges', () => {
  const t = { ...demo, config: { ...demo.config, sections: [{ name: 'A', from: 1, to: 2, minutes: 2 }, { name: 'B', from: 3, to: 5, minutes: 4 }] } };
  const a = analyzeTest(t);
  assert.equal(a.sections.length, 2);
  assert.equal(a.sections[0].score + a.sections[1].score, a.score);
  assert.equal(a.sections[1].wrong, 1);
  assert.equal(a.sections[0].time, 55);
  assert.equal(a.sections[1].allowed, 240);
  assert.deepEqual(analyzeTest(demo).sections, []);
});

test('topics: tags beat sections, marks lost and causes add up', () => {
  const t = {
    ...demo,
    config: { ...demo.config, sections: [{ name: 'Maths', from: 1, to: 3 }, { name: 'Physics', from: 4, to: 5 }] },
    tags: { 2: { s: 'Algebra', c: 'Matrices' } },
    questions: demo.questions.map((x) => (x.n === 4 ? { ...x, cause: 'calc' } : x.n === 5 ? { ...x, answer: null, first: null, skip: 'concept' } : x)),
  };
  assert.deepEqual(topicOf(t, 2), { s: 'Algebra', c: 'Matrices' });
  assert.deepEqual(topicOf(t, 1), { s: 'Maths', c: '' });
  const a = analyzeTest(t);
  const phy = a.topics.subject.find((x) => x.name === 'Physics');
  assert.equal(phy.lost, 9);            // Q4 wrong: 4 - (-1) = 5, Q5 skipped: 4
  assert.equal(phy.topCause, 'calc');
  assert.equal(phy.topSkip, 'concept');
  assert.equal(a.topics.subject[0].name, 'Physics'); // sorted by marks lost
  assert.equal(a.topics.chapter[0].name, 'Algebra › Matrices');
  const g = aggregate(analyzeAll([t, { ...t, id: 't9', createdAt: 9 }]));
  assert.equal(g.topics.subject.find((x) => x.name === 'Physics').lost, 18);
  assert.equal(g.causes.calc, 2);
  assert.equal(topicOf({ config: { sections: [{ name: 'Only', from: 1, to: 9 }] } }, 3).s, 'Untagged');
});
