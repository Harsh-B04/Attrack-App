import { useState } from 'preact/hooks';
import { useAnalyses, useStore, setRanks, toast } from '../../lib/store.js';
import { aggregate, predictRank } from '../../engine/index.js';
import { SKIP_LABEL } from '../../lib/presets.js';
import { Card, Stat, Empty, Lines, Bars, Icon } from '../kit.jsx';
import { Calibration, Sections, TopicTable } from './Results.jsx';
import { CAUSE_LABEL } from '../../lib/presets.js';
import { CAUSE_TEXT } from '../../engine/index.js';
import { nOr } from '../../lib/util.js';

function RankTable({ exam }) {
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
    <Card title={`Rank predictor · ${exam}`} action={<span class="dim small">Add marks → rank pairs from last year's results</span>}>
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
    </Card>
  );
}

export function Insights() {
  const all = useAnalyses().filter((a) => !a.pending);
  const exams = [...new Set(all.map((a) => a.exam))];
  const [exam, setExam] = useState('all');
  const list = exam === 'all' ? all : all.filter((a) => a.exam === exam);
  const g = aggregate(list);
  const skips = Object.entries(g.skips).sort((a, b) => b[1] - a[1]);
  const named = g.topics.subject.filter((t) => t.name !== 'Untagged');
  const hasTopics = named.length > 0;
  const weak = named.filter((t) => t.lost > 0).slice(0, 3);

  return (
    <div class="page">
      <header class="page-h">
        <div><h1>Insights</h1><p class="dim">Patterns across your tests.</p></div>
        {exams.length > 1 && <select value={exam} onChange={(e) => setExam(e.target.value)} aria-label="Exam"><option value="all">All exams</option>{exams.map((e) => <option key={e}>{e}</option>)}</select>}
      </header>
      {!list.length ? <Card><Empty title="Nothing to show yet">Finish a test and add its answer key. Patterns appear from the first test, and get sharper with every one after.</Empty></Card> : (
        <>
          <div class="stats">
            <Stat label="Tests" value={g.count} />
            <Stat label="Average score" value={`${g.avgPercent}%`} />
            <Stat label="Accuracy" value={`${nOr(g.accuracy)}%`} />
            <Stat label="Attempt rate" value={`${nOr(g.attemptRate)}%`} />
            <Stat label="Decision quality" value={g.avgDQ} />
            <Stat label="Time wasted" value={`${Math.round(g.wasted / 60)} min`} sub="on questions that earned nothing" />
          </div>
          {weak.length > 0 && (
            <Card title="Weakest topics">
              <ul class="tips">{weak.map((t) => (
                <li key={t.name} class="t-warn"><strong>{t.name}</strong>
                  <span>Lost {t.lost} marks over {t.n} question{t.n === 1 ? "" : "s"}{t.accuracy !== null ? `, ${t.accuracy}% accuracy` : ''}.{t.topCause && t.causes[t.topCause] * 2 >= t.wrong ? ` Mostly ${CAUSE_TEXT[t.topCause]}.` : ''}{t.topSkip ? ` Skips: mostly "${SKIP_LABEL[t.topSkip].toLowerCase()}".` : ''}</span></li>
              ))}</ul>
            </Card>
          )}
          {hasTopics && <TopicTable topics={g.topics} />}
          {g.sections.length > 0 && <Sections list={g.sections} title={`Sections (totals across ${g.count} test${g.count > 1 ? 's' : ''})`} />}
          <div class="grid2">
            <Card title="Trend">
              <Lines labels={g.trend.map((t, i) => `#${i + 1}`)} series={[
                { name: 'Score %', color: 'var(--acc)', values: g.trend.map((t) => t.percent) },
                { name: 'Accuracy %', color: 'var(--good)', values: g.trend.map((t) => t.accuracy ?? 0) },
                { name: 'Decision quality', color: 'var(--warn)', values: g.trend.map((t) => t.dq) },
              ]} />
              <div class="legend"><span class="sw" style="--c:var(--acc)" />Score %<span class="sw" style="--c:var(--good)" />Accuracy<span class="sw" style="--c:var(--warn)" />Decision quality</div>
            </Card>
            <Card title="Confidence vs reality"><Calibration cal={g.calibration} /></Card>
            <Card title="Second-guessing">
              <div class="kv">
                <span>Answers changed</span><strong>{g.review.changed}</strong>
                <span>Wrong → right</span><strong class="t-good">{g.review.corrective}</strong>
                <span>Right → wrong</span><strong class="t-bad">{g.review.overthink}</strong>
                <span>Net effect</span><strong>{g.review.net >= 0 ? '+' : ''}{g.review.net} marks</strong>
                <span>Guesses</span><strong>{g.guess.total ? `${g.guess.rate}% right · ${g.guess.net >= 0 ? '+' : ''}${g.guess.net} marks` : 'None'}</strong>
                <span>Tests with an attempt collapse</span><strong>{g.collapses}</strong>
                <span>Tests with late fatigue</span><strong>{g.fatigued}</strong>
                {Object.entries(g.causes).sort((x, y) => y[1] - x[1]).map(([k, v]) => [<span key={k}>Wrong: {CAUSE_LABEL[k].toLowerCase()}</span>, <strong key={k + 'v'}>{v}</strong>])}
              </div>
            </Card>
            <Card title="Why you skip">
              {skips.length ? <Bars unit="" max={Math.max(...skips.map((s) => s[1]))} bars={skips.slice(0, 7).map(([k, v]) => ({ label: (SKIP_LABEL[k] || k).split(' ').slice(0, 2).join(' '), value: v, color: 'var(--warn)' }))} />
                : <p class="dim">Tag a reason when you skip a question and the breakdown shows here.</p>}
            </Card>
          </div>
        </>
      )}
      {(exam !== 'all' ? [exam] : exams.slice(0, 3)).map((e) => <RankTable key={e} exam={e} />)}
    </div>
  );
}
