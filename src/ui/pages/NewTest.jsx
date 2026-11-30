import { useState } from 'preact/hooks';
import { buildQuestions } from '../../lib/presets.js';
import { BUILT_IN, GROUPS, withRanges, totalCount, cleanPreset, GATE_BRANCHES, gateSubjects, SUBJECTS } from '../../presets/index.js';
import { DEMO, DEMO_SECTIONS, demoKey } from '../../lib/demo.js';
import { start } from '../../lib/exam.js';
import { getState, toast, useStore, savePresets, useAnalyses } from '../../lib/store.js';
import * as db from '../../lib/db.js';
import { loadPdf, nav, download, cls } from '../../lib/util.js';
import { Card, Seg, Icon } from '../kit.jsx';

const TYPES = [['mcq', 'MCQ'], ['msq', 'MSQ'], ['nat', 'Numeric']];
const shortName = (p) => p.name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
const copy = (x) => JSON.parse(JSON.stringify(x));

export function NewTest() {
  const session = useStore((s) => s.session);
  const mine = useStore((s) => s.presets.list);
  const all = [...BUILT_IN, ...mine];
  const first = BUILT_IN[0];

  const [presetId, setPresetId] = useState(first.id);
  const [exam, setExam] = useState(shortName(first));
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState('pdf');
  const [sections, setSections] = useState(copy(first.sections));
  const [sectional, setSectional] = useState(false);
  const [minutes, setMinutes] = useState(first.minutes);
  const [rules, setRules] = useState(copy(first.rules));
  const [negMcqOnly, setNegMcqOnly] = useState(first.negMcqOnly);
  const [predicted, setPredicted] = useState('');
  const [keyNow, setKeyNow] = useState(false);
  const [keyText, setKeyText] = useState('');
  const [pdf, setPdf] = useState(null); // { name, buffer, pages }
  const [busy, setBusy] = useState(false);
  const [branch, setBranch] = useState('ME');
  const preset = all.find((p) => p.id === presetId);
  const past = useAnalyses().filter((a) => !a.pending && a.exam === (exam.trim() || 'Custom') && a.maxScore).slice(-5);

  const pick = (p) => {
    setPresetId(p.id);
    if (p.id !== 'custom') setExam(shortName(p));
    setSections(copy(p.sections));
    setSectional(p.sections.every((s) => s.minutes));
    setMinutes(p.minutes);
    setRules(copy(p.rules));
    setNegMcqOnly(p.negMcqOnly);
  };

  const demo = mode === 'demo';
  const secs = demo ? DEMO_SECTIONS : sections;
  const count = totalCount(secs);
  const totalMin = demo ? 10 : sectional ? sections.reduce((t, s) => t + (+s.minutes || 0), 0) : minutes;
  const qs = demo ? buildQuestions(count, [{ from: 1, to: count, pos: 4, neg: -1, type: 'mcq' }]) : buildQuestions(count, rules);
  const maxMarks = Math.round(qs.reduce((s, q) => s + q.pos, 0) * 100) / 100;

  const setSec = (i, k, v) => setSections(sections.map((s, j) => (j === i ? { ...s, [k]: k === 'name' ? v : Math.max(1, Math.round(+v) || 1) } : s)));
  const setRule = (i, k, v) => setRules(rules.map((r, j) => (j === i ? { ...r, [k]: k === 'type' ? v : Number(v) } : r)));
  const toggleSectional = (on) => {
    setSectional(on);
    if (on) setSections(sections.map((s) => ({ ...s, minutes: s.minutes || Math.max(1, Math.round(minutes / sections.length)) })));
  };

  const current = () => ({ name: `${exam.trim() || 'My exam'} (my pattern)`, negMcqOnly, minutes, rules,
    sections: sections.map((s) => (sectional ? { name: s.name, count: s.count, minutes: s.minutes } : { name: s.name, count: s.count })) });
  const saveMine = () => {
    const name = prompt('Name for this preset', presetId.startsWith('my-') ? preset.name : current().name);
    if (!name) return;
    try {
      const p = cleanPreset({ ...current(), name, id: presetId.startsWith('my-') ? presetId : undefined });
      savePresets([...mine.filter((x) => x.id !== p.id), p]);
      setPresetId(p.id);
      toast('Preset saved. It syncs to your other devices.', 'good');
    } catch (e) { toast(e.message, 'bad'); }
  };
  const deleteMine = () => {
    if (!confirm(`Delete the preset "${preset.name}"?`)) return;
    savePresets(mine.filter((x) => x.id !== presetId));
    pick(first);
  };
  const exportPreset = () => {
    const p = { ...current(), name: preset && presetId !== 'custom' ? preset.name : current().name, app: 'attrack-preset' };
    download(`${p.name.replace(/[^\w-]+/g, '-').toLowerCase()}.attrack-preset.json`, JSON.stringify(p, null, 2), 'application/json');
  };
  const importPreset = async (file) => {
    if (!file) return;
    try {
      const p = cleanPreset({ ...JSON.parse(await file.text()), id: undefined });
      savePresets([...mine, p]);
      pick(p);
      toast(`Imported "${p.name}".`, 'good');
    } catch (e) { toast(e.message.startsWith('Not a valid') ? e.message : 'That file is not an Attrack preset.', 'bad'); }
  };

  const onFile = async (file) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) return toast('That is not a PDF file.', 'bad');
    setBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const doc = await loadPdf(buffer);
      setPdf({ name: file.name, buffer, pages: doc.numPages });
      toast(`Loaded ${doc.numPages} pages.`, 'good');
    } catch {
      toast('Could not read that PDF.', 'bad');
    } finally { setBusy(false); }
  };

  const begin = async (e) => {
    e.preventDefault();
    if (getState().session && !confirm('A test is already in progress. Discard it and start a new one?')) return;
    if (mode === 'pdf' && !pdf) return toast('Choose a PDF first, or switch to "My own paper".', 'warn');
    if (!count) return toast('Add at least one section.', 'warn');
    const pred = predicted === '' ? null : Number(predicted);
    if (pred !== null && (!Number.isFinite(pred) || pred > maxMarks)) return toast(`Predicted score must be at most ${maxMarks}.`, 'warn');
    let key = {};
    if (demo) key = demoKey();
    else if (keyNow && keyText.trim()) key = parseKeyList(keyText);
    if (mode === 'pdf') await db.set('pdf', pdf.buffer);
    start({
      exam: demo ? 'Demo' : exam.trim() || 'Custom', title: title.trim(), mode, pdfName: pdf?.name,
      config: {
        duration: Math.round(totalMin * 60), predicted: pred, negMcqOnly: demo ? false : negMcqOnly,
        sections: withRanges(secs), sectional: !demo && sectional, preset: demo ? 'demo' : presetId,
        ...(presetId === 'gate' && !demo ? { branch, subjects: gateSubjects(branch) } : SUBJECTS[presetId]?.length && !demo ? { subjects: SUBJECTS[presetId] } : {}),
      },
      questions: qs, key,
    });
    nav('/exam');
  };

  const range = past.length ? (() => {
    const v = past.map((a) => (a.score / a.maxScore) * maxMarks);
    const r = (x) => Math.round(x);
    return `${r(Math.min(...v))}–${r(Math.max(...v))}`;
  })() : null;
  const SOURCES = [['pdf', 'Upload a PDF', 'The paper shows next to the answer panel. It never leaves this device.'], ['paper', 'My own paper', 'Printed, or open on another screen. Attrack runs the clock and records answers.'], ['demo', 'Try the demo', '8 short questions, 10 minutes, key filled in. See what a report looks like.']];

  return (
    <div class="page">
      <header class="page-h"><div><h1>New test</h1><p class="dim">Set it up once. Presets fill in the sections, timing and marking.</p></div></header>
      {session && <div class="banner warn"><span>Starting a new test will replace the one in progress.</span></div>}
      <form onSubmit={begin} class="setup">
        <ol class="steps-col">
          <li class="step">
            <h2 class="step-h"><i>1</i>Paper source</h2>
            <div class="src-cards" role="radiogroup" aria-label="Paper source">
              {SOURCES.map(([v, t, d]) => (
                <button type="button" key={v} role="radio" aria-checked={mode === v} class={cls('src', mode === v && 'on')} onClick={() => setMode(v)}>
                  <strong>{t}</strong><span>{d}</span>
                </button>
              ))}
            </div>
            {mode === 'pdf' && (
              <label class="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}>
                <input type="file" accept="application/pdf" hidden onChange={(e) => onFile(e.target.files[0])} />
                <Icon name="upload" size={22} />
                <span>{busy ? 'Reading…' : pdf ? `${pdf.name} (${pdf.pages} pages)` : 'Drop a PDF here or click to choose'}</span>
              </label>
            )}
          </li>

          {!demo && (
            <li class="step">
              <h2 class="step-h"><i>2</i>Exam preset</h2>
              <div class="preset-rows">
                {GROUPS.map((g) => {
                  const list = all.filter((p) => p.group === g);
                  return list.length ? (
                    <div key={g} class="preset-row">
                      <div class="preset-group">{g === 'Mine' ? 'My presets' : g}</div>
                      <div class="chips">{list.map((p) => <button type="button" key={p.id} aria-pressed={presetId === p.id} class={cls('chip', presetId === p.id && 'on')} onClick={() => pick(p)}>{p.name}</button>)}</div>
                    </div>
                  ) : null;
                })}
              </div>
              {preset?.note && <p class="note">{preset.note}</p>}
              {presetId === 'gate' && (
                <label style="max-width:260px">GATE paper (for topic lists)
                  <select value={branch} onChange={(e) => setBranch(e.target.value)}>{Object.keys(GATE_BRANCHES).map((b) => <option key={b}>{b}</option>)}</select>
                </label>
              )}
              {preset?.checked && <p class="dim small">Pattern checked {preset.checked}. Exams change their pattern; edit anything below if yours differs.</p>}
              <div class="form-grid">
                <label>Exam name<input value={exam} onInput={(e) => setExam(e.target.value)} maxLength={40} required /></label>
                <label>Test name (optional)<input value={title} onInput={(e) => setTitle(e.target.value)} placeholder="e.g. Mock 3 from my test series" maxLength={80} /></label>
              </div>
              <div class="row-btns">
                <button type="button" class="btn btn-sm" onClick={exportPreset}>Export preset</button>
                <label class="btn btn-sm">Import preset<input type="file" accept=".json,application/json" hidden onChange={(e) => { importPreset(e.target.files[0]); e.target.value = ''; }} /></label>
                {presetId.startsWith('my-') && <button type="button" class="link small" onClick={deleteMine}>Delete this preset</button>}
              </div>
            </li>
          )}

          {!demo && (
            <li class="step">
              <h2 class="step-h"><i>3</i>Sections <span class="dim">· {count} questions · {totalMin} min</span></h2>
              <label class="switch"><input type="checkbox" role="switch" checked={sectional} onChange={(e) => toggleSectional(e.target.checked)} /><span class="sw-track" aria-hidden="true" /> Separate timers <span class="dim">· each section locks when its time ends</span></label>
              <div class="tbl-wrap">
                <table class="tbl">
                  <thead><tr><th>Section</th><th>Questions</th>{sectional && <th>Minutes</th>}<th /></tr></thead>
                  <tbody>
                    {sections.map((s, i) => (
                      <tr key={i}>
                        <td><input value={s.name} onInput={(e) => setSec(i, 'name', e.target.value)} maxLength={40} aria-label="Section name" /></td>
                        <td><input type="number" min="1" max="300" value={s.count} onInput={(e) => setSec(i, 'count', e.target.value)} aria-label="Questions" /></td>
                        {sectional && <td><input type="number" min="1" max="600" value={s.minutes} onInput={(e) => setSec(i, 'minutes', e.target.value)} aria-label="Minutes" /></td>}
                        <td>{sections.length > 1 && <button type="button" class="icon-btn" aria-label="Remove section" onClick={() => setSections(sections.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div class="row-btns">
                <button type="button" class="btn btn-sm" onClick={() => setSections([...sections, { name: `Section ${sections.length + 1}`, count: 10, ...(sectional ? { minutes: 20 } : {}) }])}><Icon name="plus" size={14} /> Add section</button>
                {!sectional && <label class="inline-form" style="gap:8px;align-items:center">Total time (minutes)<input type="number" min="1" max="600" style="width:90px" value={minutes} onInput={(e) => setMinutes(Math.max(1, +e.target.value || 1))} /></label>}
              </div>
            </li>
          )}

          {!demo && (
            <li class="step">
              <h2 class="step-h"><i>4</i>Marking <span class="dim">· max {maxMarks} marks</span></h2>
              <div class="tbl-wrap">
                <table class="tbl">
                  <thead><tr><th>From Q</th><th>To Q</th><th>Right</th><th>Wrong</th><th>Type</th><th /></tr></thead>
                  <tbody>
                    {rules.map((r, i) => (
                      <tr key={i}>
                        <td><input type="number" min="1" value={r.from} aria-label="From question" onInput={(e) => setRule(i, 'from', e.target.value)} /></td>
                        <td><input type="number" min="1" value={r.to} aria-label="To question" onInput={(e) => setRule(i, 'to', e.target.value)} /></td>
                        <td><input type="number" step="any" value={+(+r.pos).toFixed(3)} aria-label="Marks if right" onInput={(e) => setRule(i, 'pos', e.target.value)} /></td>
                        <td><input type="number" step="any" max="0" value={+(+r.neg).toFixed(3)} aria-label="Marks if wrong" onInput={(e) => setRule(i, 'neg', e.target.value)} /></td>
                        <td><select value={r.type} aria-label="Question type" onChange={(e) => setRule(i, 'type', e.target.value)}>{TYPES.map(([v, l]) => <option value={v}>{l}</option>)}</select></td>
                        <td><button type="button" class="icon-btn" aria-label="Remove rule" onClick={() => setRules(rules.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div class="row-btns">
                <button type="button" class="btn btn-sm" onClick={() => setRules([...rules, { from: 1, to: count, pos: 4, neg: -1, type: 'mcq' }])}><Icon name="plus" size={14} /> Add rule</button>
                <label class="check"><input type="checkbox" checked={negMcqOnly} onChange={(e) => setNegMcqOnly(e.target.checked)} /> No negative marks for MSQ and numeric</label>
              </div>
              <p class="dim small">Question numbers run on across sections. Later rules override earlier ones.</p>
            </li>
          )}

          {!demo && (
            <li class="step">
              <h2 class="step-h"><i>5</i>Answer key <span class="dim">· optional</span></h2>
              <label class="check"><input type="checkbox" checked={keyNow} onChange={(e) => setKeyNow(e.target.checked)} /> I have the answer key now (it stays hidden during the test)</label>
              {keyNow ? <label class="sr-only" for="key-now">Answer key</label> : null}
              {keyNow ? <textarea id="key-now" rows="3" value={keyText} onInput={(e) => setKeyText(e.target.value)} placeholder="ABCDA… or B, C, 2.5:2.6, AC (one per question)" />
                : <p class="dim small">Most people add the key after the test, so they can't see answers before they start.</p>}
            </li>
          )}
        </ol>

        <aside class="card summary">
          <h2 class="label">Summary</h2>
          <div>
            <div class="sum-name">{demo ? 'Demo test' : title.trim() || exam.trim() || 'Custom test'}</div>
            {!demo && title.trim() && <div class="dim small">{exam}</div>}
          </div>
          <div class="sum-nums">
            <div><strong>{count}</strong><span>questions</span></div>
            <div><strong>{totalMin}</strong><span>minutes</span></div>
            <div><strong>{maxMarks}</strong><span>marks</span></div>
          </div>
          {range && <div class="sum-range"><span class="label next">Likely score</span><strong>{range}</strong><span class="dim small">from your last {past.length} {exam} test{past.length > 1 ? 's' : ''}</span></div>}
          <label>Your own guess (optional)<input type="number" step="any" value={predicted} onInput={(e) => setPredicted(e.target.value)} placeholder={`out of ${maxMarks}`} /></label>
          <button class="btn btn-p btn-lg" type="submit" disabled={busy}>Start the clock</button>
          {!demo && <button type="button" class="btn" onClick={saveMine}>{presetId.startsWith('my-') ? 'Update my preset' : 'Save as preset'}</button>}
          <p class="dim small">Once the clock starts, nothing on screen moves except the timer.</p>
        </aside>
      </form>
    </div>
  );
}

// "ABCD", "A B C D", "A, 2.5:2.6, AC" or one per line → { 1: 'A', 2: '2.5:2.6', 3: 'AC' }
export function parseKeyList(text) {
  const t = text.trim();
  const parts = /[\s,;]/.test(t) ? t.split(/[\s,;]+/) : [...t];
  return Object.fromEntries(parts.filter(Boolean).map((v, i) => [i + 1, v]));
}
