import { useAnalyses, useStore } from '../../lib/store.js';
import { streak, aggregate, tips, BADGES } from '../../engine/index.js';
import { Card, Stat, Empty, Lines } from '../kit.jsx';
import { fmtDate, nOr, dur } from '../../lib/util.js';

export const TestRow = ({ a }) => (
  <a class="row" href={a.pending ? `#/key/${a.id}` : `#/test/${a.id}`}>
    <div class="row-main">
      <strong>{a.title || a.exam}</strong>
      <span class="dim">{a.exam !== a.title && a.title ? `${a.exam} · ` : ''}{fmtDate(a.createdAt)} · {a.n} Qs · {dur(a.timeUsed)}</span>
    </div>
    {a.pending
      ? <span class="pill t-warn">Add key</span>
      : <div class="row-end"><strong>{a.score}<span class="dim">/{a.maxScore}</span></strong><span class="dim">DQ {a.decisionQuality}</span></div>}
  </a>
);

export function Dashboard() {
  const name = useStore((s) => s.settings.name);
  const all = useAnalyses();
  const graded = all.filter((a) => !a.pending);
  const g = aggregate(graded);
  const last = all[all.length - 1];
  const s = streak(all);
  const earned = new Set(graded.flatMap((a) => a.badges)).size;
  const pending = all.filter((a) => a.pending);
  const recent = graded.slice(-12);

  return (
    <div class="page">
      <header class="page-h">
        <div>
          <h1>{name ? `Hi, ${name}` : 'Welcome to Attrack'}</h1>
          <p class="dim">Take a mock test. Attrack records how you take it, not only what you score.</p>
        </div>
        <a class="btn btn-p" href="#/new">Start a test</a>
      </header>

      {!all.length ? (
        <Card>
          <Empty title="No tests yet">
            <p>Upload a question paper as a PDF, use your own printed paper, or try the 8-question demo.</p>
            <ol class="steps">
              <li>Set the exam, the time limit and the marking.</li>
              <li>Answer each question and tap how confident you are.</li>
              <li>Add the answer key afterwards to see your score, your mistakes and your patterns.</li>
            </ol>
            <a class="btn btn-p" href="#/new">Set up your first test</a>
          </Empty>
        </Card>
      ) : (
        <>
          <div class="stats">
            <Stat label="Tests taken" value={all.length} />
            <Stat label="Average score" value={`${g.avgPercent}%`} />
            <Stat label="Decision quality" value={nOr(g.avgDQ)} sub="out of 100" />
            <Stat label="Day streak" value={s} sub={s ? 'keep it going' : 'take a test today'} tone={s >= 3 ? 'good' : undefined} />
            <Stat label="Badges" value={`${earned}/${BADGES.length}`} />
          </div>

          {pending.length > 0 && (
            <div class="banner warn">
              <span>{pending.length} test{pending.length > 1 ? 's need' : ' needs'} an answer key before it can be scored.</span>
              <a class="btn btn-sm" href={`#/key/${pending[pending.length - 1].id}`}>Add key</a>
            </div>
          )}

          <div class="grid2">
            {recent.length >= 2 && (
              <Card title="Your trend" action={<a href="#/insights" class="link">All insights</a>}>
                <Lines labels={recent.map((a, i) => `#${all.indexOf(a) + 1 || i + 1}`)} series={[
                  { name: 'Score %', color: 'var(--acc)', values: recent.map((a) => a.percent) },
                  { name: 'Decision quality', color: 'var(--warn)', values: recent.map((a) => a.decisionQuality) },
                ]} />
                <div class="legend"><span class="sw" style="--c:var(--acc)" />Score %<span class="sw" style="--c:var(--warn)" />Decision quality</div>
              </Card>
            )}
            {last && !last.pending && (
              <Card title="From your last test" action={<a class="link" href={`#/test/${last.id}`}>Full report</a>}>
                <ul class="tips">
                  {tips(last).slice(0, 3).map((t) => <li key={t.title} class={`t-${t.tone}`}><strong>{t.title}</strong><span>{t.body}</span></li>)}
                  {!tips(last).length && <li class="t-good"><strong>Clean test</strong><span>Nothing stood out. Try a harder paper.</span></li>}
                </ul>
              </Card>
            )}
          </div>

          <Card title="Recent tests" action={<a href="#/history" class="link">See all</a>}>
            <div class="rows">{all.slice(-5).reverse().map((a) => <TestRow key={a.id} a={a} />)}</div>
          </Card>
        </>
      )}
    </div>
  );
}
