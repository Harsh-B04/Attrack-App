import { useState } from 'preact/hooks';
import { useAnalyses, useStore, setRanks, toast } from '../../lib/store.js';
import { aggregate, predictRank } from '../../engine/index.js';
import { SKIP_LABEL, CONF_LABEL } from '../../lib/presets.js';
import { Card, Stat, Empty, Lines, Bars, Icon, Seg, LostBars } from '../kit.jsx';
import { Calibration, Sections, TopicTable } from './Results.jsx';
import { CAUSE_LABEL } from '../../lib/presets.js';
import { CAUSE_TEXT } from '../../engine/index.js';
import { nOr, cls } from '../../lib/util.js';

function RankTable({ exam, latest }) {
  const pts = useStore((s) => s.ranks.data[exam]) || [];
  const [m, setM] = useState('');
  const [r, setR] = useState('');
  const [probe, setProbe] = useState('');
  const add = (e) => {
    e.preventDefault();
    if (m === '' || !(+r > 0)) return toast('Enter marks and a rank above 0.', 'warn');
    setRanks(exam, [...pts.filter((p) => p.marks !== +m), { marks: +m, rank: Math.round(+r) }].sort((a, b) => b.marks - a.marks));
    setM(''); setR('');
  };
  const est = probe !== '' && predictRank(+probe, pts);
  return (
    <Card title={`Likely rank · ${exam}`} action={<span class="dim small">Add marks → rank pairs from last year's results</span>}>
      <form class="inline-form" onSubmit={add}>
        <label>Marks<input type="number" step="0.01" value={m} onInput={(e) => setM(e.target.value)} /></label>
        <label>Rank<input type="number" min="1" value={r} onInput={(e) => setR(e.target.value)} /></label>
        <button class="btn">Add point</button>
      </form>
      {pts.length > 0 && (
        <div class="chips">{pts.map((p) => (
          <span key={p.marks} class="chip on">{p.marks} → {p.rank.toLocaleString()}
            <button class="chip-x" aria-label="Remove" onClick={() => setRanks(exam, pts.filter((x) => x !== p))}><Icon name="x" size={12} /></button></span>
        ))}</div>
      )}
      {pts.length < 2 ? <p class="dim small">Add at least 2 points. Results pages then show your likely rank for this exam.</p> : (
        <div class="inline-form">
          <label>Try a score<input type="number" value={probe} onInput={(e) => setProbe(e.target.value)} /></label>
          {est && <strong class="big">~{est.rank.toLocaleString()} <span class="dim small">({est.low.toLocaleString()}–{est.high.toLocaleString()}{est.extrapolated ? ', outside your data' : ''})</span></strong>}
        </div>
      )}
      {pts.length >= 2 && latest !== undefined && (
        <ul class="whatif">
          {[0, 5, 10, 20].map((d) => { const r = predictRank(latest + d, pts); return r && (
            <li key={d}><span>{d ? `+${d} marks (${Math.round((latest + d) * 100) / 100})` : `Your last score (${latest})`}</span><strong>{r.low.toLocaleString()}–{r.high.toLocaleString()}</strong></li>
          ); })}
        </ul>
      )}
    </Card>
  );
}

const RANGES = [['5', 'Last 5'], ['10', 'Last 10'], ['all', 'All']];

// The habits that cost the most marks, worst first.
function costs(list, g) {
  const n = Math.max(1, list.length), per = (x) => Math.round((x / n) * 10) / 10, out = [];
  const neg = list.reduce((t, a) => t + a.questions.reduce((u, q) => u + (q.marks < 0 ? -q.marks : 0), 0), 0);
  if (neg > 0) {
    const top = Object.entries(g.causes).sort((x, y) => y[1] - x[1])[0];
    out.push({ v: per(neg), name: 'Negative marking', ev: `${g.wrong ?? list.reduce((t, a) => t + a.wrong, 0)} wrong answers${top ? `, most tagged "${CAUSE_LABEL[top[0]].toLowerCase()}"` : ''}.` });
  }
  if (g.review.overthink > 0 && g.review.net < 0) out.push({ v: per(-g.review.net), name: 'Second-guessing', ev: `Changed ${g.review.overthink} right answer${g.review.overthink > 1 ? 's' : ''} to wrong ones. Only ${g.review.corrective} changes helped.` });
  if (g.guess.total && g.guess.net < 0) out.push({ v: per(-g.guess.net), name: 'Tukka guesses', ev: `${g.guess.rate}% of guesses were right, not enough to beat the negative marking.` });
  const weak = g.topics.subject.filter((t) => t.name !== 'Untagged' && t.lost > 0)[0];
  if (weak) out.push({ v: per(weak.lost), name: `Weak spot: ${weak.name}`, ev: `${weak.accuracy ?? 0}% accuracy over ${weak.n} questions.` });
  return out.sort((x, y) => y.v - x.v).slice(0, 3);
}

function CalibrationCompare({ a, b }) {
  const lv = ['high', 'medium', 'low', 'tukka'];
  return (
    <>
      <div class="gbars" role="img" aria-label="Accuracy at each confidence level, first five tests against the last five">
        {lv.map((c) => (
          <div key={c} class="gb">
            <div class="gb-pair">
              <span class="gb-bar old" style={{ height: `${a[c].rate ?? 0}%` }}><b>{a[c].rate ?? '—'}</b></span>
              <span class="gb-bar new" style={{ height: `${b[c].rate ?? 0}%` }}><b>{b[c].rate ?? '—'}</b></span>
            </div>
            <span class="gb-l">{CONF_LABEL[c]}</span>
          </div>
        ))}
      </div>
      <div class="legend small"><span><i class="lg" style="background:var(--mu)" />First 5 tests</span><span><i class="lg" style="background:var(--ac)" />Last 5 tests</span><span class="dim">% right at each level</span></div>
    </>
  );
}

export function Insights() {
  const every = useAnalyses().filter((a) => !a.pending).sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0));
  const exams = [...new Set(every.map((a) => a.exam))];
  const [exam, setExam] = useState('all');
  const [range, setRange] = useState('all');
  const byExam = exam === 'all' ? every : every.filter((a) => a.exam === exam);
  const list = range === 'all' ? byExam : byExam.slice(-range);
  const g = aggregate(list);
  const skips = Object.entries(g.skips).sort((a, b) => b[1] - a[1]);
  const named = g.topics.subject.filter((t) => t.name !== 'Untagged');
  const hasTopics = named.length > 0;
  const habits = list.length ? costs(list, g) : [];
  const half = Math.floor(list.length / 2);
  const trend = {};
  if (half >= 1) {
    const older = aggregate(list.slice(0, half)).topics, recent = aggregate(list.slice(half)).topics;
    for (const lvl of ['subject', 'chapter']) for (const t of recent[lvl]) {
      const o = older[lvl].find((x) => x.name === t.name);
      if (o && o.accuracy !== null && t.accuracy !== null) trend[t.name] = t.accuracy - o.accuracy;
    }
  }
  const rv = g.review, ww = Math.max(0, rv.changed - rv.corrective - rv.overthink);
  const latest = list.length ? list[list.length - 1] : null;

  return (
    <div class="page">
      <header class="page-h">
        <div><h1>Insights</h1><p class="dim">Patterns across {list.length} test{list.length === 1 ? '' : 's'}.</p></div>
        <div class="row-btns">
          <Seg value={range} onChange={setRange} options={RANGES} />
          {exams.length > 1 && <select value={exam} onChange={(e) => setExam(e.target.value)} aria-label="Exam"><option value="all">All exams</option>{exams.map((e) => <option key={e}>{e}</option>)}</select>}
        </div>
      </header>
      {!list.length ? <Card><Empty title="Nothing to show yet">Finish a test and add its answer key. Patterns appear from the first test, and get sharper with every one after.</Empty></Card> : (
        <>
          {habits.length > 0 && (
            <section>
              <h2 class="label next">What keeps costing you</h2>
              <div class="habits">
                {habits.map((h) => (
                  <div key={h.name} class="card habit">
                    <div class="big-num t-bad">−{h.v}<span class="unit">marks / test</span></div>
                    <strong>{h.name}</strong>
                    <p class="dim small">{h.ev}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
          <div class="stats">
            <Stat label="Tests" value={g.count} />
            <Stat label="Average score" value={<>{g.avgPercent}<small>%</small></>} />
            <Stat label="Accuracy" value={<>{nOr(g.accuracy)}<small>%</small></>} />
            <Stat label="Attempt rate" value={<>{nOr(g.attemptRate)}<small>%</small></>} />
            <Stat label="Decision quality" value={g.avgDQ} tone="ac" />
            <Stat label="Time wasted" value={<>{Math.round(g.wasted / 60)}<small> min</small></>} sub="on questions that earned nothing" />
          </div>
          <div class="grid2">
            <Card title="Trend">
              <Lines labels={g.trend.map((t, i) => `#${i + 1}`)} series={[
                { name: 'Score %', color: 'var(--ac)', values: g.trend.map((t) => t.percent) },
                { name: 'Decision quality', color: 'var(--mu)', dash: true, values: g.trend.map((t) => t.dq) },
              ]} />
              <div class="legend small"><span><i class="lg" style="background:var(--ac)" />Score %</span><span><i class="sw dash" style="--c:var(--mu)" /> Decision quality</span></div>
            </Card>
            {hasTopics && <Card title="Weakest topics"><LostBars rows={named.filter((t) => t.lost > 0).slice(0, 6).map((t) => ({ name: t.name, value: t.lost, note: `${t.accuracy ?? 0}% accuracy · ${t.n} questions${t.topCause ? ` · mostly ${CAUSE_TEXT[t.topCause]}` : ''}` }))} /></Card>}
            <Card title="Confidence vs reality">
              {list.length >= 6 ? <CalibrationCompare a={aggregate(list.slice(0, 5)).calibration} b={aggregate(list.slice(-5)).calibration} /> : <Calibration cal={g.calibration} />}
            </Card>
            <Card title="Second-guessing" action={<span class={cls('small', rv.net >= 0 ? 't-good' : 't-bad')}>{rv.net >= 0 ? '+' : ''}{rv.net} marks net</span>}>
              {rv.changed ? (
                <>
                  <div class="stack-bar" role="img" aria-label={`${rv.corrective} wrong to right, ${rv.overthink} right to wrong, ${ww} wrong to wrong`}>
                    {rv.corrective > 0 && <span class="sb-ok" style={{ flex: rv.corrective }}>{rv.corrective}</span>}
                    {rv.overthink > 0 && <span class="sb-bad" style={{ flex: rv.overthink }}>{rv.overthink}</span>}
                    {ww > 0 && <span class="sb-sk" style={{ flex: ww }}>{ww}</span>}
                  </div>
                  <div class="legend small"><span><i class="lg" style="background:var(--ok)" />Wrong → right</span><span><i class="lg" style="background:var(--bad)" />Right → wrong</span><span><i class="lg" style="background:var(--sk)" />Wrong → wrong</span></div>
                </>
              ) : <p class="dim">You haven't changed any answers yet.</p>}
              <div class="kv">
                <span>Guesses</span><strong>{g.guess.total ? `${g.guess.rate}% right · ${g.guess.net >= 0 ? '+' : ''}${g.guess.net} marks` : 'None'}</strong>
                <span>Tests with an attempt collapse</span><strong>{g.collapses}</strong>
                <span>Tests with late fatigue</span><strong>{g.fatigued}</strong>
              </div>
            </Card>
            <Card title="Why you skip">
              {skips.length ? <Bars unit="" max={Math.max(...skips.map((s) => s[1]))} bars={skips.slice(0, 6).map(([k, v]) => ({ label: (SKIP_LABEL[k] || k).split(' ').slice(0, 2).join(' '), value: v, color: 'var(--warn)' }))} />
                : <p class="dim">Tag a reason when you skip a question and the breakdown shows here.</p>}
            </Card>
          </div>
          {hasTopics && <TopicTable topics={g.topics} trend={trend} />}
          {g.sections.length > 0 && <Sections list={g.sections} title={`Sections (totals across ${g.count} test${g.count > 1 ? 's' : ''})`} />}
        </>
      )}
      {(exam !== 'all' ? [exam] : exams.slice(0, 3)).map((e) => <RankTable key={e} exam={e} latest={[...list].reverse().find((a) => a.exam === e)?.score} />)}
    </div>
  );
}
