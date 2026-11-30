import { useAnalyses, useStore } from '../../lib/store.js';
import { streak, aggregate, tips, BADGES } from '../../engine/index.js';
import { Card, Stat, Empty, Lines, PaceStrip } from '../kit.jsx';
import { fmtDate, nOr, dur } from '../../lib/util.js';

export const TestRow = ({ a }) => (
  <a class="row" href={a.pending ? `#/key/${a.id}` : `#/test/${a.id}`}>
    <div class="row-main">
      <strong>{a.title || a.exam}</strong>
      <span class="dim">{a.exam !== a.title && a.title ? `${a.exam} · ` : ''}{fmtDate(a.createdAt)} · {a.n} Qs · {dur(a.timeUsed)}</span>
    </div>
    {a.pending
      ? <span class="pill-sm warn">Add key</span>
      : <div class="row-end"><strong>{a.score}<span class="dim">/{a.maxScore}</span></strong><span class="dim">DQ {a.decisionQuality}</span></div>}
  </a>
);

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export const StripLegend = () => (
  <div class="strip-legend" aria-hidden="true">
    <span><i style="background:var(--ok)" />Right</span><span><i style="background:var(--bad)" />Wrong</span>
    <span><i style="background:var(--gs)" />Right guess</span><span><i style="background:var(--sk)" />Skipped</span>
    <span>Bar height = time spent</span>
  </div>
);

export function Dashboard() {
  const name = useStore((s) => s.settings.name);
  const all = useAnalyses();
  const graded = all.filter((a) => !a.pending);
  const g = aggregate(graded);
  const last = graded[graded.length - 1];
  const s = streak(all);
  const earned = new Set(graded.flatMap((a) => a.badges)).size;
  const pending = all.filter((a) => a.pending);
  const recent = graded.slice(-12);
  const next = last ? tips(last).filter((t) => t.tone !== 'good').slice(0, 3) : [];
  const last5 = graded.slice(-5);
  const avg5 = last5.length ? Math.round(last5.reduce((t, a) => t + a.percent, 0) / last5.length) : null;

  return (
    <div class="page">
      <header class="page-h home-h">
        <div>
          <p class="dim">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>{greeting()}{name ? `, ${name}` : ''}</h1>
        </div>
      </header>

      {pending.length > 0 && (
        <div class="banner warn">
          <span>{pending.length} test{pending.length > 1 ? 's need' : ' needs'} an answer key before it can be scored.</span>
          <a class="btn btn-sm" href={`#/key/${pending[pending.length - 1].id}`}>Add key</a>
        </div>
      )}

      {!all.length ? (
        <Card>
          <Empty title="No tests yet">
            <p>Upload a question paper as a PDF, use your own printed paper, or try the 8-question demo.</p>
            <ol class="steps">
              <li>Pick your exam. Presets fill in the sections, timing and marking.</li>
              <li>Answer each question and tap how sure you are.</li>
              <li>Add the answer key afterwards to see what to fix next.</li>
            </ol>
            <a class="cta" href="#/new">Set up your first test</a>
          </Empty>
        </Card>
      ) : (
        <>
          {last && (
            <div class="grid2">
              <Card>
                <div class="label next">Your next move</div>
                {next.length ? (
                  <ol class="next-list">{next.map((t) => <li key={t.title}><strong>{t.title}</strong><span>{t.body}</span></li>)}</ol>
                ) : <p class="dim">Nothing stood out in your last test. Try a harder paper next.</p>}
              </Card>
              <Card>
                <div class="card-h">
                  <div class="label" style="margin:0">Last test</div>
                  <a class="link small" href={`#/test/${last.id}`}>Full report</a>
                </div>
                <div class="dim small">{last.title || last.exam} · {fmtDate(last.createdAt)}</div>
                <div class="last-nums">
                  <div><div class="label">Score</div><div class="big-num">{last.score}<span class="unit">/{last.maxScore}</span></div></div>
                  <div><div class="label">Decision quality</div><div class="big-num">{last.decisionQuality}<span class="unit">/100</span></div></div>
                </div>
                <PaceStrip questions={last.questions} collapse={last.collapse} />
                <StripLegend />
              </Card>
            </div>
          )}

          <div class="stats">
            <Stat label="Tests taken" value={all.length} sub={`${graded.length} scored`} />
            <Stat label="Average score" value={`${g.avgPercent}%`} sub={avg5 !== null ? `last 5: ${avg5}%` : ''} />
            <Stat label="Decision quality" value={nOr(g.avgDQ)} sub="average, out of 100" />
            <Stat label="Day streak" value={s} sub={s ? 'keep it going' : 'take a test today'} />
            <Stat label="Badges" value={earned} sub={`of ${BADGES.length}`} />
          </div>

          <div class="grid2">
            {recent.length >= 2 ? (
              <Card title="Trend" action={<a href="#/insights" class="link small">All insights</a>}>
                <Lines labels={recent.map((a, i) => `#${i + 1}`)} series={[
                  { name: 'Score %', color: 'var(--ac)', values: recent.map((a) => a.percent) },
                  { name: 'Decision quality', color: 'var(--mu)', dash: true, values: recent.map((a) => a.decisionQuality) },
                ]} />
                <div class="legend"><span class="sw" style="--c:var(--ac)" />Score %<span class="sw dash" style="--c:var(--mu)" />Decision quality</div>
              </Card>
            ) : <Card title="Trend"><p class="dim">Your trend appears after two scored tests.</p></Card>}
            <Card title="Recent tests" action={<a href="#/history" class="link small">See all</a>}>
              <div class="rows">{all.slice(-5).reverse().map((a) => <TestRow key={a.id} a={a} />)}</div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
