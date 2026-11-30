import { useState } from 'preact/hooks';
import { useAnalyses, useStore, deleteTest, toast, saveTest, getState } from '../../lib/store.js';
import { tips, predictRank, BADGES, coachPrompt } from '../../engine/index.js';
import { SKIP_LABEL, CONF_LABEL, CAUSES, CAUSE_LABEL } from '../../lib/presets.js';
import { Card, Stat, Empty, Bars, Pace, Seg, Modal, Tabs, LostBars } from '../kit.jsx';
import { buildReport } from './Shared.jsx';
import { SnapImage } from './Snap.jsx';
import { api, uploadSnaps, snapsPending } from '../../lib/store.js';
import { mmss, dur, fmtDate, nOr, cls, download, questionsCSV, nav } from '../../lib/util.js';

const B = Object.fromEntries(BADGES.map((b) => [b.id, b]));
const IDEAL = { high: 90, medium: 65, low: 40, tukka: 25 };
const CONF_COLOR = { high: 'var(--ac)', medium: 'var(--ac)', low: 'var(--warn)', tukka: 'var(--gs)' };

export const Tips = ({ list }) => (
  <ol class="next-list">{list.map((t) => <li key={t.title}><strong>{t.title}</strong><span>{t.body}</span></li>)}</ol>
);

const calLine = (cal) => {
  const off = ['high', 'medium', 'low', 'tukka'].filter((c) => cal[c].total >= 2 && cal[c].rate !== null).map((c) => ({ c, d: cal[c].rate - IDEAL[c] }));
  if (!off.length) return 'Not enough answers at each level to judge yet.';
  const worst = off.sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
  if (Math.abs(worst.d) < 12) return 'Your confidence matches your accuracy well.';
  if (worst.d < 0) return `When you feel "${CONF_LABEL[worst.c]}", you're right less often than you think (${cal[worst.c].rate}%).`;
  return worst.c === 'tukka' ? `Your tukka guesses landed more often than chance (${cal.tukka.rate}%). Some of them were probably informed guesses.` : `Your "${CONF_LABEL[worst.c]}" answers are right more often than you expect (${cal[worst.c].rate}%). Trust them more.`;
};

export const Calibration = ({ cal }) => (
  <>
    <Bars bars={['high', 'medium', 'low', 'tukka'].map((c) => ({ label: `${CONF_LABEL[c]} (${cal[c].total})`, value: cal[c].rate, color: CONF_COLOR[c], ref: IDEAL[c] }))} />
    <p class="takeaway">{calLine(cal)}</p>
    <p class="dim small">How often each confidence level was actually right. The dashed tick is roughly where a well-calibrated student lands.</p>
  </>
);

// Only worth showing when tags add something beyond the section table.
export const hasOwnTopics = (r) => !!r.topics && (r.topics.chapter.length > 0 || r.topics.subject.some((t) => t.name !== 'Untagged' && !(r.sections || []).some((x) => x.name === t.name)));

export function TopicTable({ topics, limit, trend }) {
  const [level, setLevel] = useState('subject');
  const [sort, setSort] = useState('lost');
  const rows = [...(topics[level] || [])].sort((a, b) => (sort === 'accuracy' ? (a.accuracy ?? 101) - (b.accuracy ?? 101) : b[sort] - a[sort])).slice(0, limit || 999);
  return (
    <Card title="Topics" action={<div class="row-btns">
      {topics.chapter.length > 0 && <Seg small value={level} onChange={setLevel} options={[['subject', 'Subjects'], ['chapter', 'Chapters']]} />}
      <Seg small value={sort} onChange={setSort} options={[['lost', 'Marks lost'], ['accuracy', 'Accuracy'], ['avgTime', 'Time']]} />
    </div>}>
      {rows.length ? (
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Topic</th><th>Qs</th><th>Accuracy</th><th>Avg time</th><th>Marks lost</th><th>Main mistake</th><th>Main skip reason</th>{trend && <th>Trend</th>}</tr></thead>
            <tbody>{rows.map((t) => (
              <tr key={t.name}>
                <td><strong>{t.name}</strong></td><td>{t.n}</td>
                <td>{t.accuracy === null ? '—' : `${t.accuracy}%`}</td><td>{mmss(t.avgTime)}</td>
                <td class={t.lost > 0 ? 't-bad' : ''}>{t.lost}</td>
                <td class="small">{t.topCause ? CAUSE_LABEL[t.topCause] : ''}</td>
                <td class="small">{t.topSkip ? SKIP_LABEL[t.topSkip] : ''}</td>
                {trend && <td class={cls('small', trend[t.name] > 0 ? 't-good' : trend[t.name] < 0 ? 't-bad' : 'dim')}>{trend[t.name] === undefined ? '—' : `${trend[t.name] > 0 ? '↑ +' : trend[t.name] < 0 ? '↓ ' : ''}${trend[t.name]} pts`}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p class="dim">No chapters tagged yet.</p>}
    </Card>
  );
}

export const Sections = ({ list, title = 'Sections' }) => (
  <Card title={title}>
    <div class="tbl-wrap">
      <table class="tbl">
        <thead><tr><th>Section</th><th>Score</th><th>Accuracy</th><th>Attempted</th><th>Time</th></tr></thead>
        <tbody>
          {list.map((x) => (
            <tr key={x.name}>
              <td><strong>{x.name}</strong></td>
              <td>{x.score}<span class="dim">/{x.maxScore}</span></td>
              <td>{x.accuracy === null ? '—' : `${x.accuracy}%`}</td>
              <td>{x.attempted}/{x.n}</td>
              <td>{dur(x.time)}{x.allowed ? <span class="dim"> of {dur(x.allowed)}</span> : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </Card>
);

function ShareModal({ open, onClose, a, list, snaps }) {
  const user = useStore((s) => s.user);
  const [withSnaps, setWithSnaps] = useState(false);
  const cloudImages = useStore((s) => s.features.cloudImages);
  const [showName, setShowName] = useState(false);
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState(null);
  const make = async () => {
    setBusy(true);
    try {
      if (withSnaps && snapsPending(a.id)) await uploadSnaps();
      setLink((await api('/api/shares', { testId: a.id, report: buildReport(a, list, withSnaps ? snaps : null), showName, withSnaps, days: days || null })).url);
    }
    catch (e) { toast(e.message, 'bad'); }
    finally { setBusy(false); }
  };
  const close = () => { setLink(null); setWithSnaps(false); setShowName(false); onClose(); };
  const copyLink = async () => { await navigator.clipboard.writeText(link); toast('Link copied.', 'good'); };
  return (
    <Modal open={open} onClose={close} title="Share this report">
      {!user ? <p><a href="#/account" onClick={close}>Sign in</a> to create share links. They're stored in your account so you can turn them off later.</p>
        : link ? (
          <div class="stack">
            <p class="dim">Anyone with this link can see a read-only copy of this report. It won't change if you edit the test later.</p>
            <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Share link" />
            <div class="row-btns end">
              {navigator.share && <button class="btn" onClick={() => navigator.share({ title: 'My mock test report', url: link }).catch(() => {})}>Share…</button>}
              <button class="btn btn-p" onClick={copyLink}>Copy link</button>
            </div>
            <p class="dim small">Turn links off any time from Account.</p>
          </div>
        ) : (
          <div class="stack">
            <p class="dim">Creates a read-only copy: scores, charts, tips, sections and topics. Your answer key, your email and the question paper are never included.</p>
            <label class="check"><input type="checkbox" checked={showName} onChange={(e) => setShowName(e.target.checked)} /> Show my name on the report</label>
            {snaps && cloudImages && <label class="check"><input type="checkbox" checked={withSnaps} onChange={(e) => setWithSnaps(e.target.checked)} /> Include images of the questions I got wrong or skipped</label>}
            {withSnaps && <p class="dim small">Question papers from coaching institutes are usually their copyright. Share images only with people you'd show the paper to anyway.</p>}
            <div><div class="lbl-t">Link works for</div><Seg value={days} onChange={setDays} options={[[7, '7 days'], [30, '30 days'], [0, 'Until I turn it off']]} /></div>
            <div class="row-btns end"><button class="btn" onClick={close}>Cancel</button><button class="btn btn-p" disabled={busy} onClick={make}>{busy ? 'Creating…' : 'Create link'}</button></div>
          </div>
        )}
    </Modal>
  );
}

export function Results({ id }) {
  const all = useAnalyses();
  const ranks = useStore((s) => s.ranks.data);
  const raw = useStore((s) => s.tests[id]);
  const key = raw?.key || {};
  const [tab, setTab] = useState('overview');
  const [sort, setSort] = useState('n');
  const [sharing, setSharing] = useState(false);
  const a = all.find((x) => x.id === id);
  if (!a) return <div class="page"><Empty title="Test not found"><a href="#/history">Back to tests</a></Empty></div>;

  const rank = !a.pending && predictRank(a.score, ranks[a.exam]);
  const list = tips(a);
  const qs = [...a.questions].sort((x, y) => (sort === 'n' ? x.n - y.n : y[sort] - x[sort]));
  const marks = a.collapse ? [{ t: a.collapse.at, label: `collapse after Q${a.collapse.wallEnd}` }] : [];

  const setCause = (n, c) => {
    const t = getState().tests[id];
    saveTest({ ...t, questions: t.questions.map((q) => (q.n === n ? { ...q, cause: q.cause === c ? undefined : c } : q)) });
  };
  const remove = () => { if (confirm('Delete this test? This also removes it from your other devices.')) { deleteTest(a.id); nav('/history'); } };
  const copy = async () => { await navigator.clipboard.writeText(coachPrompt([a])); toast('Prompt copied. Paste it into any AI chat.', 'good'); };

  const lost = Math.round(a.questions.reduce((t, q) => t + (q.marks < 0 ? -q.marks : 0), 0) * 100) / 100;
  const topLost = !a.pending && a.topics ? [...a.topics.subject].filter((t) => t.lost > 0).sort((x, y) => y.lost - x.lost).slice(0, 6) : [];

  return (
    <div class="page">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/history">Tests</a><span aria-hidden="true">/</span><span aria-current="page">{a.title || a.exam}</span></nav>
      <header class="page-h">
        <div>
          <h1>{a.title || a.exam}</h1>
          <p class="dim">{a.exam} · {fmtDate(a.createdAt)} · {a.n} questions · {dur(a.timeUsed)} of {dur(a.duration)}</p>
        </div>
        <div class="row-btns">
          <a class="btn" href={`#/key/${a.id}`}>{a.pending ? 'Add answer key' : 'Edit key'}</a>
          <button class="btn" onClick={copy}>Copy AI prompt</button>
          <button class="btn" onClick={() => download(`attrack-${a.date}-${a.exam}.csv`, questionsCSV([a]), 'text/csv')}>Export</button>
          <button class="btn btn-p" onClick={() => setSharing(true)} disabled={a.pending} title={a.pending ? 'Add the answer key first' : ''}>Share report</button>
          <button class="btn btn-ghost-bad" onClick={remove}>Delete</button>
        </div>
      </header>

      <section class="card verdict">
        <h2 class="label next">The short version</h2>
        {a.pending
          ? <p class="verdict-t">Add the answer key to see how this test went. {a.n - a.keyed} questions still need a key.</p>
          : <p class="verdict-t">You scored {a.score} out of {a.maxScore}{lost > 0 ? <> and lost <mark class="lost">{lost} mark{lost === 1 ? '' : 's'}</mark> to wrong answers</> : ' with no marks lost to wrong answers'}.{list[0] ? ` ${list[0].title}.` : ''}</p>}
      </section>

      <div class="stats six">
        <Stat label="Score" value={<>{a.score}<small> /{a.maxScore}</small></>} sub={a.pending ? `${a.n - a.keyed} without key` : `${a.percent}%`} />
        <Stat label="Accuracy" value={<>{nOr(a.accuracy)}<small>%</small></>} sub={`${a.correct} right · ${a.wrong} wrong`} />
        <Stat label="Attempted" value={<>{a.attemptRate}<small>%</small></>} sub={`${a.skipped} skipped`} />
        <Stat label="Decision quality" value={<>{a.decisionQuality}<small> /100</small></>} sub="how well you chose what to attempt" tone="ac" />
        <Stat label="You predicted" value={a.predicted ?? '—'} sub={a.predicted === null ? 'no prediction made' : a.pending ? '' : `${a.score >= a.predicted ? '+' : ''}${Math.round((a.score - a.predicted) * 10) / 10} vs actual`} />
        <Stat label="Likely rank" value={rank ? `~${rank.rank.toLocaleString()}` : '—'} sub={rank ? `${rank.low.toLocaleString()}–${rank.high.toLocaleString()}${rank.extrapolated ? ' (rough)' : ''}` : 'no rank data for this exam'} />
      </div>

      {a.badges.length > 0 && (
        <div class="badge-strip" aria-label="Badges earned">{a.badges.map((b) => <span key={b} class="badge-chip" title={B[b].desc}>{B[b].name}</span>)}</div>
      )}

      <Tabs label="Report views" value={tab} onChange={setTab} options={[['overview', 'Overview'], ['mistakes', `Review · ${a.wrong + a.skipped}`], ['decisions', 'Decisions'], ['questions', 'Every question']]} />

      {tab === 'overview' && (
        <div class="grid2">
          <Card title="Your pace" action={<span class="dim small">answers over time vs even pace</span>}>
            <Pace curve={a.curve} total={a.n} seconds={a.duration || a.timeUsed} marks={marks} zone={a.collapse?.at} />
            <div class="quarters">
              {a.quarters.map((q) => <div key={q.i}><span class="dim small">Quarter {q.i + 1}</span><strong>{q.answered} answered</strong><span class="small dim">{q.accuracy === null ? '—' : `${q.accuracy}% right`}</span></div>)}
            </div>
          </Card>
          {!a.pending && <Card title="Confidence vs reality"><Calibration cal={a.calibration} /></Card>}
          <Card title="Decision quality" action={<span class="big-num sm">{a.decisionQuality}<span class="unit">/100</span></span>}>
            <ul class="ledger">
              <li><span>Start</span><span /><strong>100</strong></li>
              {a.deductions.map((d, i) => <li key={i}><span class="mono">Q{d.q}</span><span class="dim">{d.why}</span><strong class="t-bad">−{d.pts}</strong></li>)}
              {!a.deductions.length && <li><span /><span class="dim">No deductions. Every decision held up.</span><span /></li>}
            </ul>
          </Card>
          {topLost.length > 0 && <Card title="Marks lost by topic"><LostBars rows={topLost.map((t) => ({ name: t.name, value: t.lost, note: t.topCause ? CAUSE_LABEL[t.topCause] : '' }))} /></Card>}
          <Card title="What to work on">{list.length ? <Tips list={list} /> : <p class="dim">Nothing stood out in this test.</p>}</Card>
          <Card title="Focus">
            <div class="kv">
              <span>Tab switches</span><strong>{a.hiddenCount ? `${a.hiddenCount} (${dur(a.hidden)})` : 'None'}</strong>
              <span>Idle stretches</span><strong>{a.idleGaps.length ? a.idleGaps.map((g) => `${mmss(g.from)}–${mmss(g.to)}`).join(', ') : 'None'}</strong>
              <span>Median time per question</span><strong>{a.medianTime}s</strong>
              <span>Submitted early</span><strong>{a.early || 'No'}</strong>
              <span>Late-test fatigue</span><strong>{a.fatigue ? `${a.fatigue.early}% → ${a.fatigue.late}%` : 'Not detected'}</strong>
              <span>Attempt collapse</span><strong>{a.collapse ? `After Q${a.collapse.wallStart}–${a.collapse.wallEnd} (${a.collapse.before}% → ${a.collapse.after}%)` : 'Not detected'}</strong>
            </div>
          </Card>
        </div>
      )}
      {tab === 'overview' && a.sections.length > 0 && <Sections list={a.sections} />}
      {tab === 'overview' && !a.pending && hasOwnTopics(a) && <TopicTable topics={a.topics} />}

      <ShareModal open={sharing} onClose={() => setSharing(false)} a={a} list={list} snaps={raw?.snaps} />

      {tab === 'mistakes' && (
        <Card title="Why was each one wrong?" action={<div class="row-btns"><a class="link small" href={`#/key/${a.id}`}>Tag topics</a>{raw?.mode === 'pdf' && <a class="link small" href={`#/snap/${a.id}`}>{raw.snaps ? 'Edit snapshots' : 'Add question images'}</a>}</div>}>
          {raw?.mode === 'pdf' && !raw.snaps && a.wrong > 0 && <p class="note">Draw a box around each question once and its image shows up here, next to every mistake. <a href={`#/snap/${a.id}`}>Add question images</a></p>}
          {a.pending && <p class="dim">Add the answer key first.</p>}
          {!a.pending && !a.wrong && <p class="dim">No wrong answers in this test.</p>}
          {a.questions.filter((q) => q.result === 'wrong').map((q) => (
            <div key={q.n} class="cause-row">
              <strong class="mono">Q{q.n}</strong>
              <div class="stack" style="gap:6px">
                {raw?.snaps?.[q.n] && <SnapImage id={a.id} n={q.n} parts={raw.snaps[q.n].length} v={raw.snapsAt} />}
                <span class="small dim">{q.topic.s !== 'Untagged' && `${q.topic.s}${q.topic.c ? ` › ${q.topic.c}` : ''} · `}you: <b class="mono">{q.answer}</b> · key: <b class="mono">{key[q.n]}</b> · {mmss(q.time)}{q.conf ? ` · ${CONF_LABEL[q.conf]}` : ''}</span>
                <div class="chips chips-sm">{CAUSES.map(([c, l]) => (
                  <button key={c} class={cls('chip', q.cause === c && 'on')} onClick={() => setCause(q.n, c)}>{l}</button>
                ))}</div>
              </div>
            </div>
          ))}
          {!a.pending && a.skipped > 0 && <h4 class="mt">Skipped ({a.skipped})</h4>}
          {!a.pending && a.questions.filter((q) => q.answer === null && q.result !== 'bonus').map((q) => (
            <div key={q.n} class="cause-row">
              <strong class="mono">Q{q.n}</strong>
              <div class="stack" style="gap:6px">
                {raw?.snaps?.[q.n] && <SnapImage id={a.id} n={q.n} parts={raw.snaps[q.n].length} v={raw.snapsAt} />}
                <span class="small dim">{q.topic.s !== 'Untagged' && `${q.topic.s}${q.topic.c ? ` › ${q.topic.c}` : ''} · `}key: <b class="mono">{key[q.n]}</b> · {mmss(q.time)}{q.skip ? ` · ${SKIP_LABEL[q.skip]}` : ''}</span>
              </div>
            </div>
          ))}
          {a.wrong > 0 && <p class="dim small">Your choices feed the topic table and the Insights page: "lost 9 marks in Heat Transfer, mostly calculation slips".</p>}
        </Card>
      )}

      {tab === 'decisions' && (
        <div class="grid2">
          <Card title={`Decision quality: ${a.decisionQuality}`}>
            {a.deductions.length ? (
              <ul class="ded">{a.deductions.map((d, i) => <li key={i}><span class="mono">Q{d.q}</span><span>{d.why}</span><span class="t-bad">−{d.pts}</span></li>)}</ul>
            ) : <p class="dim">No deductions. Every decision held up.</p>}
          </Card>
          <Card title="Answer changes" action={<span class={cls('small', a.review.net >= 0 ? 't-good' : 't-bad')}>{a.review.net >= 0 ? '+' : ''}{a.review.net} marks net</span>}>
            {a.review.items.length ? (
              <ul class="ded">{a.review.items.map((c) => <li key={c.n}><span class="mono">Q{c.n}</span><span>{c.from} → {c.to}</span><span class={c.kind === 'overthink' ? 't-bad' : c.kind === 'corrective' ? 't-good' : 'dim'}>{c.kind === 'overthink' ? 'overthought' : c.kind === 'corrective' ? 'fixed' : 'no effect'}</span></li>)}</ul>
            ) : <p class="dim">You didn't change any answers.</p>}
          </Card>
          <Card title="Time sinks" action={<span class="dim small">{a.wasted}s for nothing</span>}>
            {a.timeSinks.length ? (
              <ul class="ded">{a.timeSinks.map((t) => <li key={t.n}><span class="mono">Q{t.n}</span><span>{mmss(t.time)}</span><span class={`res r-${t.result}`}>{t.result}</span></li>)}</ul>
            ) : <p class="dim">No question ate time without paying back.</p>}
          </Card>
          <Card title="Guesses and skips">
            <div class="kv">
              <span>Guesses</span><strong>{a.guess.total ? `${a.guess.correct}/${a.guess.total} right · ${a.guess.net >= 0 ? '+' : ''}${a.guess.net} marks` : 'None'}</strong>
              {Object.entries(a.skips).map(([k, v]) => [<span key={k}>{SKIP_LABEL[k] || k}</span>, <strong key={k + 'v'}>{v}</strong>])}
            </div>
          </Card>
        </div>
      )}

      {tab === 'questions' && (
        <Card title="Every question" action={<Seg small value={sort} onChange={setSort} options={[['n', 'By number'], ['time', 'By time'], ['visits', 'By visits']]} />}>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead><tr><th>Q</th><th>Result</th><th>Answer</th><th>First</th><th>Key</th><th>Time</th><th>Visits</th><th>Changes</th><th>Confidence</th><th>Skip reason</th></tr></thead>
              <tbody>
                {qs.map((q) => (
                  <tr key={q.n} class={q.flag ? 'flagged' : ''}>
                    <td>{q.n}{q.flag ? <span class="t-warn small"> flagged</span> : ''}</td>
                    <td><span class={`res r-${q.result}`}>{q.result === 'ungraded' ? 'no key' : q.result}</span> <span class="dim small">{q.marks > 0 ? '+' : ''}{+q.marks.toFixed(2)}</span></td>
                    <td class="mono">{q.answer ?? '—'}</td><td class="mono dim">{q.first ?? '—'}</td>
                    <td class="mono dim">{key[q.n] || '—'}</td>
                    <td>{mmss(q.time)}</td><td>{q.visits}</td><td>{q.changes || ''}</td>
                    <td>{q.conf ? CONF_LABEL[q.conf] : ''}</td><td class="small">{q.skip ? SKIP_LABEL[q.skip] : ''}{q.skipNote ? `: ${q.skipNote}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
