import { useState, useMemo } from 'preact/hooks';
import { useStore, saveTest, toast, getState } from '../../lib/store.js';
import { analyzeTest, parseKey, topicOf } from '../../engine/index.js';
import { parseKeyList } from './NewTest.jsx';
import { Card, Empty, Icon } from '../kit.jsx';
import { cls, nav } from '../../lib/util.js';

export function KeyEntry({ id }) {
  const orig = useStore((s) => s.tests[id]);
  const [key, setKey] = useState(() => ({ ...(orig?.key || {}) }));
  const [qs, setQs] = useState(() => (orig?.questions || []).map((q) => ({ ...q })));
  const [bulk, setBulk] = useState('');
  const [range, setRange] = useState({ from: 1, to: orig?.questions.length || 1, pos: 4, neg: -1 });
  const [tags, setTags] = useState(() => ({ ...(orig?.tags || {}) }));
  const [tagRange, setTagRange] = useState({ from: 1, to: orig?.questions.length || 1, s: '', c: '' });
  const preview = useMemo(() => (orig ? analyzeTest({ ...orig, key, questions: qs, tags }) : null), [key, qs, tags]);
  // suggestions: preset subjects, section names, and every subject/chapter used before for this exam
  const sugg = useMemo(() => {
    const subj = new Set([...(orig?.config?.subjects || []), ...(orig?.config?.sections || []).map((x) => x.name)]);
    const chap = new Set();
    for (const t of Object.values(getState().tests)) {
      if (t.deleted || t.exam !== orig?.exam) continue;
      for (const v of Object.values(t.tags || {})) { if (v.s) subj.add(v.s); if (v.c) chap.add(v.c); }
    }
    return { subj: [...subj], chap: [...chap] };
  }, [id]);

  if (!orig || orig.deleted) return <div class="page"><Empty title="Test not found"><a href="#/history">Back to tests</a></Empty></div>;

  const setQ = (i, patch) => setQs(qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const applyBulk = () => {
    const parsed = parseKeyList(bulk);
    if (!Object.keys(parsed).length) return toast('Nothing to paste.', 'warn');
    setKey({ ...key, ...parsed });
    toast(`Filled ${Object.keys(parsed).length} answers.`, 'good');
  };
  const applyRange = () => {
    setQs(qs.map((q) => (q.n >= range.from && q.n <= range.to ? { ...q, pos: +range.pos, neg: +range.neg } : q)));
    toast(`Updated marks for Q${range.from}–Q${range.to}.`, 'good');
  };
  const setTag = (n, k, v) => setTags({ ...tags, [n]: { ...(tags[n] || {}), [k]: v } });
  const applyTags = () => {
    const next = { ...tags };
    for (let n = Math.max(1, tagRange.from); n <= Math.min(qs.length, tagRange.to); n++) {
      next[n] = { ...(next[n] || {}), ...(tagRange.s.trim() ? { s: tagRange.s.trim() } : {}), c: tagRange.c.trim() };
    }
    setTags(next);
    toast(`Tagged Q${tagRange.from}–Q${tagRange.to}.`, 'good');
  };
  const save = () => {
    const clean = Object.fromEntries(Object.entries(key).filter(([, v]) => String(v ?? '').trim()));
    const cleanTags = Object.fromEntries(Object.entries(tags).map(([n, v]) => [n, { s: (v.s || '').trim().slice(0, 60), c: (v.c || '').trim().slice(0, 60) }]).filter(([, v]) => v.s || v.c));
    saveTest({ ...orig, key: clean, questions: qs, tags: cleanTags });
    toast('Saved.', 'good');
    nav(`/test/${id}`);
  };
  const missing = preview.n - preview.keyed;

  return (
    <div class="page narrow">
      <header class="page-h">
        <div><h1>Answer key and topics</h1><p class="dim">{orig.title || orig.exam} · {qs.length} questions</p></div>
        <div class="row-btns"><a class="btn" href={`#/test/${id}`}>Skip for now</a><button class="btn btn-p" onClick={save}>Save and see results</button></div>
      </header>

      <Card title="Paste the whole key">
        <textarea rows="3" value={bulk} onInput={(e) => setBulk(e.target.value)} placeholder="ABCDA… or comma separated: B, C, 2.4:2.6, AC, *" />
        <div class="row-btns"><button class="btn" onClick={applyBulk}>Fill from text</button>
          <span class="dim small">Numeric range: <code>2.4:2.6</code> · Multiple correct: <code>AC</code> · Bonus marks for everyone: <code>*</code></span></div>
      </Card>

      <Card title="Change marks for a range" action={<span class="dim small">For re-evaluated or mis-set papers</span>}>
        <div class="inline-form">
          <label>From<input type="number" min="1" value={range.from} onInput={(e) => setRange({ ...range, from: +e.target.value })} /></label>
          <label>To<input type="number" min="1" value={range.to} onInput={(e) => setRange({ ...range, to: +e.target.value })} /></label>
          <label>Right<input type="number" step="0.25" value={range.pos} onInput={(e) => setRange({ ...range, pos: e.target.value })} /></label>
          <label>Wrong<input type="number" step="0.01" value={range.neg} onInput={(e) => setRange({ ...range, neg: e.target.value })} /></label>
          <button class="btn" onClick={applyRange}>Apply</button>
        </div>
      </Card>

      <Card title="Topics" action={<span class="dim small">Optional. Sections already count as subjects.</span>}>
        <div class="inline-form">
          <label>From<input type="number" min="1" value={tagRange.from} onInput={(e) => setTagRange({ ...tagRange, from: +e.target.value })} /></label>
          <label>To<input type="number" min="1" value={tagRange.to} onInput={(e) => setTagRange({ ...tagRange, to: +e.target.value })} /></label>
          <label style="width:220px">Subject<input list="subj-list" value={tagRange.s} onInput={(e) => setTagRange({ ...tagRange, s: e.target.value })} placeholder="e.g. Heat Transfer" /></label>
          <label style="width:200px">Chapter (optional)<input list="chap-list" value={tagRange.c} onInput={(e) => setTagRange({ ...tagRange, c: e.target.value })} placeholder="e.g. Conduction" /></label>
          <button class="btn" onClick={applyTags} disabled={!tagRange.s.trim() && !tagRange.c.trim()}>Tag range</button>
        </div>
        <datalist id="subj-list">{sugg.subj.map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="chap-list">{sugg.chap.map((x) => <option key={x} value={x} />)}</datalist>
      </Card>

      <Card title={`Questions${missing ? ` · ${missing} without a key` : ' · all keyed'}`} action={<strong>{preview.score} / {preview.maxScore}</strong>}>
        <div class="tbl-wrap">
          <table class="tbl key-tbl">
            <thead><tr><th>Q</th><th>Type</th><th>Your answer</th><th>Correct answer</th><th>Marks</th><th>Result</th><th>Subject</th><th>Chapter</th></tr></thead>
            <tbody>
              {qs.map((q, i) => {
                const r = preview.questions[i];
                const bad = key[q.n] && !parseKey(key[q.n], q.type);
                return (
                  <tr key={q.n}>
                    <td>{q.n}</td>
                    <td><select value={q.type} onChange={(e) => setQ(i, { type: e.target.value })}><option value="mcq">MCQ</option><option value="msq">MSQ</option><option value="nat">Numeric</option></select></td>
                    <td class="mono">{q.answer ?? <span class="dim">—</span>}</td>
                    <td><input class={cls('key-in', bad && 'bad')} value={key[q.n] ?? ''} onInput={(e) => setKey({ ...key, [q.n]: e.target.value })} placeholder={q.type === 'nat' ? '2.5 or 2.4:2.6' : q.type === 'msq' ? 'AC' : 'A–D'} aria-label={`Key for question ${q.n}`} /></td>
                    <td class="small">+{+(+q.pos).toFixed(2)} / {+(+q.neg).toFixed(2)}</td>
                    <td><span class={`res r-${r.result}`}>{r.result === 'ungraded' ? 'no key' : r.result}</span></td>
                    <td><input list="subj-list" class="tag-in" value={tags[q.n]?.s ?? ''} placeholder={topicOf({ config: orig.config }, q.n).s} onInput={(e) => setTag(q.n, 's', e.target.value)} aria-label={`Subject for question ${q.n}`} /></td>
                    <td><input list="chap-list" class="tag-in" value={tags[q.n]?.c ?? ''} onInput={(e) => setTag(q.n, 'c', e.target.value)} aria-label={`Chapter for question ${q.n}`} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <div class="row-btns end"><button class="btn btn-p btn-lg" onClick={save}><Icon name="key" /> Save and see results</button></div>
    </div>
  );
}
