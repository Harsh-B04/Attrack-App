// Public, read-only report at /r/<id>. No account needed; nothing here can change data.
import { useEffect, useState } from 'preact/hooks';
import { BADGES } from '../../engine/index.js';
import { Card, Stat, Pace } from '../kit.jsx';
import { Tips, Calibration, Sections, TopicTable, hasOwnTopics } from './Results.jsx';
import { dur, fmtDate, nOr } from '../../lib/util.js';
import { SnapImage } from './Snap.jsx';

const B = Object.fromEntries(BADGES.map((b) => [b.id, b]));

// The frozen copy that a share link stores: report numbers only, no answer key, no email, no raw answers.
export function buildReport(a, tipsList, snaps = null) {
  const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
  return {
    v: 1,
    ...pick(a, ['exam', 'title', 'date', 'n', 'score', 'maxScore', 'percent', 'predicted', 'correct', 'wrong', 'skipped', 'attempted', 'accuracy',
      'attemptRate', 'decisionQuality', 'timeUsed', 'duration', 'medianTime', 'calibration', 'wasted', 'quarters', 'curve', 'hidden', 'hiddenCount',
      'collapse', 'fatigue', 'early', 'sections', 'topics', 'badges']),
    guess: pick(a.guess, ['total', 'correct', 'rate', 'net']),
    review: pick(a.review, ['changed', 'corrective', 'overthink', 'net']),
    timeSinks: a.timeSinks.slice(0, 10),
    idleGaps: a.idleGaps.length,
    tips: tipsList.filter((t) => t.title !== 'Answer key missing'),
    // only when the sharer chose to include images: wrong and skipped questions that have one
    reviewQs: snaps ? a.questions.filter((q) => snaps[q.n] && (q.result === 'wrong' || q.result === 'skipped')).slice(0, 80)
      .map((q) => ({ n: q.n, result: q.result, parts: snaps[q.n].length, topic: q.topic.s === 'Untagged' ? '' : q.topic.s + (q.topic.c ? ` › ${q.topic.c}` : '') })) : undefined,
  };
}

export function Shared({ id }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    fetch(`/api/share/${id}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => setState(d)).catch(() => setState({ gone: true }));
  }, [id]);

  if (state.loading) return <div class="boot">Loading report…</div>;
  if (state.gone) {
    return (
      <div class="page narrow shared">
        <Card><div class="empty"><h3>This link is no longer available</h3><p class="dim">It may have expired or been turned off by the person who shared it.</p><a class="btn btn-p" href="/">Try Attrack</a></div></Card>
      </div>
    );
  }
  const r = state.report;
  const marks = r.collapse ? [{ t: r.collapse.at, label: `collapse after Q${r.collapse.wallEnd}` }] : [];
  return (
    <div class="page shared">
      <header class="page-h">
        <div>
          <div class="brand-sm"><img src="/icon.svg" alt="" width="20" height="20" /> Attrack report</div>
          <h1>{r.title || r.exam}</h1>
          <p class="dim">{r.exam} · {fmtDate(r.date)} · {r.n} questions · {dur(r.timeUsed)}{r.duration ? ` of ${dur(r.duration)}` : ''}{r.sharedBy ? ` · shared by ${r.sharedBy}` : ''}</p>
        </div>
      </header>
      <div class="stats">
        <Stat label="Score" value={<>{r.score}<small>/{r.maxScore}</small></>} sub={`${r.percent}%`} />
        <Stat label="Accuracy" value={`${nOr(r.accuracy)}%`} sub={`${r.correct} right · ${r.wrong} wrong`} />
        <Stat label="Attempted" value={`${r.attemptRate}%`} sub={`${r.skipped} skipped`} />
        <Stat label="Decision quality" value={r.decisionQuality} sub="out of 100" />
        {r.predicted !== null && r.predicted !== undefined && <Stat label="Predicted" value={r.predicted} />}
      </div>
      {r.badges?.length > 0 && <div class="badge-strip">{r.badges.map((b) => B[b] && <span key={b} class="badge-chip" title={B[b].desc}>{B[b].icon} {B[b].name}</span>)}</div>}
      {r.sections?.length > 0 && <Sections list={r.sections} />}
      {hasOwnTopics(r) && <TopicTable topics={r.topics} />}
      <div class="grid2">
        {r.tips?.length > 0 && <Card title="What to work on"><Tips list={r.tips} /></Card>}
        <Card title="Pace"><Pace curve={r.curve} total={r.n} seconds={r.duration || r.timeUsed} marks={marks} /></Card>
        <Card title="Confidence vs reality"><Calibration cal={r.calibration} /></Card>
        <Card title="Decisions">
          <div class="kv">
            <span>Answers changed</span><strong>{r.review.changed} ({r.review.corrective} fixed, {r.review.overthink} overthought)</strong>
            <span>Guesses</span><strong>{r.guess.total ? `${r.guess.correct}/${r.guess.total} right · ${r.guess.net >= 0 ? '+' : ''}${r.guess.net} marks` : 'None'}</strong>
            <span>Time on questions that earned nothing</span><strong>{dur(r.wasted)}</strong>
            <span>Tab switches</span><strong>{r.hiddenCount || 'None'}</strong>
            <span>Attempt collapse</span><strong>{r.collapse ? `After Q${r.collapse.wallStart}–${r.collapse.wallEnd}` : 'Not detected'}</strong>
            <span>Late-test fatigue</span><strong>{r.fatigue ? `${r.fatigue.early}% → ${r.fatigue.late}%` : 'Not detected'}</strong>
          </div>
        </Card>
      </div>
      {r.reviewQs?.length > 0 && (
        <Card title={`Questions to review (${r.reviewQs.length})`}>
          {r.reviewQs.map((q) => (
            <div key={q.n} class="cause-row">
              <strong class="mono">Q{q.n}</strong>
              <div class="stack" style="gap:6px">
                <SnapImage id="" n={q.n} parts={q.parts} shareId={id} />
                <span class="small dim"><span class={`res r-${q.result}`}>{q.result}</span>{q.topic ? ` · ${q.topic}` : ''}</span>
              </div>
            </div>
          ))}
        </Card>
      )}
      <p class="dim small center">A frozen copy made {fmtDate(state.createdAt)}{state.expiresAt ? `, available until ${fmtDate(state.expiresAt)}` : ''}. <a href="/">Make your own with Attrack</a></p>
    </div>
  );
}
