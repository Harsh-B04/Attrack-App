import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore, toast } from '../../lib/store.js';
import * as X from '../../lib/exam.js';
import * as db from '../../lib/db.js';
import { DEMO } from '../../lib/demo.js';
import { SKIP_REASONS, EARLY_REASONS, CONF_LABEL } from '../../lib/presets.js';
import { mmss, cls, loadPdf, nav } from '../../lib/util.js';
import { Icon, Modal, Seg } from '../kit.jsx';
import { PdfPage } from '../pdf.jsx';
import { Logo } from '../App.jsx';

const LETTERS = ['A', 'B', 'C', 'D'];
const CONFS = ['high', 'medium', 'low', 'tukka'];
const fmtMark = (v) => (Number.isInteger(v) ? v : (+v).toFixed(2));

// Re-renders itself every second; the rest of the screen only re-renders on real changes.
function Clock({ s, onTimeUp }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => tick((x) => x + 1), 500);
    return () => clearInterval(i);
  }, []);
  const left = X.timeLeft(s);
  useEffect(() => { if (left <= 0 && !s.paused) onTimeUp(); }, [left <= 0, s.sec]);
  return <span class={cls('clock', left < 300 && 'low')} role="timer" aria-live="off">{mmss(left)}</span>;
}

function QClock({ s }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, []);
  const q = s.questions[s.cur];
  return <span class="dim">{mmss(q.time + (s.paused ? 0 : (Date.now() - s.qAt) / 1000))} on this one</span>;
}

function PdfViewer({ follow, qn }) {
  const [doc, setDoc] = useState(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(700);
  const box = useRef();
  const pages = useRef({});
  useEffect(() => {
    db.get('pdf').then((b) => (b ? loadPdf(b) : Promise.reject())).then(setDoc).catch(() => setFailed(true));
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, e.contentRect.width - 32)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (follow && doc) pages.current[Math.min(qn, doc.numPages)]?.scrollIntoView({ block: 'start' });
  }, [qn, follow, doc]);
  const w = Math.round(Math.min(width, 1000) * zoom);
  return (
    <div class="pdf" ref={box}>
      <div class="pdf-tools">
        <button class="icon-btn" onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))} aria-label="Zoom out"><Icon name="minus" size={16} /></button>
        <span class="dim small">{Math.round(zoom * 100)}%</span>
        <button class="icon-btn" onClick={() => setZoom((z) => Math.min(2.5, z + 0.15))} aria-label="Zoom in"><Icon name="plus" size={16} /></button>
      </div>
      {failed && <div class="paper-own"><p>The PDF isn't available on this device any more. Keep answering. Your answers are still recorded.</p></div>}
      {!doc && !failed && <div class="paper-own dim">Opening PDF…</div>}
      {doc && Array.from({ length: doc.numPages }, (_, i) => <PdfPage key={i} doc={doc} n={i + 1} width={w} onRef={(n, el) => (pages.current[n] = el)} />)}
    </div>
  );
}

function Paper({ s }) {
  const q = s.questions[s.cur];
  if (s.mode === 'pdf') return <PdfViewer follow={s.follow} qn={q.n} />;
  if (s.mode === 'demo') {
    const d = DEMO[s.cur];
    return (
      <div class="paper-demo sheet">
        <div class="dim small">Question {q.n}</div>
        <p class="q-text">{d.q}</p>
        <ol class="opts">{d.o.map((o, i) => <li key={i}><b>{LETTERS[i]}.</b> {o}</li>)}</ol>
      </div>
    );
  }
  return <div class="paper-own"><div class="big-q">Q{q.n}</div><p class="dim">Read question {q.n} on your paper, then answer here.</p></div>;
}

function NatInput({ q }) {
  const [v, setV] = useState(q.answer ?? '');
  useEffect(() => setV(q.answer ?? ''), [q.n, q.answer]);
  return (
    <form class="nat" onSubmit={(e) => { e.preventDefault(); X.answer(v); }}>
      <label class="sr-only" for="nat-in">Numeric answer</label>
      <input id="nat-in" inputMode="decimal" value={v} onInput={(e) => setV(e.target.value)} onBlur={() => X.answer(v)} placeholder="Type your answer" />
      <button class="btn">Save</button>
    </form>
  );
}

// Question palette. On phones it opens as a sheet from the bottom bar.
function Palette({ s, inSec, onPick }) {
  return (
    <>
      <div class="palette" role="list">
        {s.questions.map((x, i) => inSec(x) && (
          <button key={x.n} role="listitem" onClick={() => onPick(i)}
            aria-label={`Question ${x.n}${x.answer !== null ? ', answered' : x.visits ? ', seen' : ''}${x.flag ? ', flagged' : ''}`}
            class={cls('pq', i === s.cur && 'cur', x.answer !== null ? (x.conf === 'tukka' ? 'guess' : 'done') : x.visits ? 'seen' : '', x.flag && 'flag')}>{x.n}</button>
        ))}
      </div>
      <div class="legend small">
        <span><i class="lg lg-done" />Answered</span><span><i class="lg lg-guess" />Tukka</span>
        <span><i class="lg lg-seen" />Seen, no answer</span><span><i class="lg lg-flag" />Flagged</span>
      </div>
    </>
  );
}

function Panel({ s, onSubmit, onNextSection }) {
  const [sheet, setSheet] = useState(false);
  const q = s.questions[s.cur];
  const last = s.questions.length - 1;
  const secs = X.sections(s);
  const k = s.sec || 0;
  const sec = secs.length > 1 ? secs[k] : null;
  const endOfSec = s.config.sectional && sec && q.n === sec.to && k < secs.length - 1;
  const inSec = (x) => !sec || (x.n >= sec.from && x.n <= sec.to);
  const answered = s.questions.filter((x) => x.answer !== null && inSec(x)).length;
  const total = s.questions.filter(inSec).length;
  const pick = (L) => {
    if (q.type === 'msq') {
      const cur = new Set(q.answer || '');
      cur.has(L) ? cur.delete(L) : cur.add(L);
      X.answer([...cur].join(''));
    } else X.answer(q.answer === L ? null : L);
  };
  const neg = q.type !== 'mcq' && s.config.negMcqOnly ? 0 : fmtMark(Math.abs(q.neg));
  const next = endOfSec
    ? <button class="btn btn-p nx" onClick={onNextSection}>Next section</button>
    : s.cur < last ? <button class="btn btn-p nx" onClick={() => X.go(s.cur + 1)}>Save &amp; next <Icon name="right" size={16} /></button>
    : <button class="btn btn-p nx" onClick={onSubmit}>Save &amp; submit</button>;
  return (
    <aside class="panel" aria-label="Answer panel">
      <div class="panel-sec q-head">
        <div class="q-no"><strong>Q{q.n}</strong><span>of {s.questions.length}</span></div>
        <span class="marks">+{fmtMark(q.pos)} · −{neg}</span>
        <button class={cls('flag-btn', q.flag && 'on')} onClick={X.toggleFlag} aria-pressed={q.flag} aria-label={q.flag ? 'Remove flag' : 'Flag for review'}><Icon name="flag" size={18} /></button>
      </div>
      <div class="panel-sec q-sub">
        <span class="dim">Question type</span>
        <Seg small value={q.type} onChange={X.setType} options={[['mcq', 'MCQ'], ['msq', 'MSQ'], ['nat', 'Numeric']]} />
      </div>

      <div class="panel-sec">
        <h4>Answer {q.type === 'msq' && <span class="dim">· select all that apply</span>}</h4>
        {q.type === 'nat' ? <NatInput q={q} /> : (
          <div class="opts-grid">
            {LETTERS.map((L) => <button key={L} class={cls('opt', (q.answer || '').includes(L) && 'on')} onClick={() => pick(L)} aria-pressed={(q.answer || '').includes(L)}>{L}</button>)}
          </div>
        )}
        {q.answer !== null && <button class="link small clear" onClick={() => X.answer(null)}>Clear answer</button>}
      </div>

      <div class="panel-sec">
        <h4>How sure are you?</h4>
        <div class="conf-grid">
          {CONFS.map((c, i) => <button key={c} class={cls('conf', `c-${c}`, q.conf === c && 'on')} aria-pressed={q.conf === c} onClick={() => X.confidence(c)}>{CONF_LABEL[c]}<kbd>{i + 1}</kbd></button>)}
        </div>
      </div>

      {q.answer === null && (
        <div class="panel-sec">
          <h4>Why skip? <span class="dim">· optional</span></h4>
          <div class="chips chips-sm skip-chips">
            {SKIP_REASONS.map(([k, l]) => <button key={k} class={cls('chip', q.skip === k && 'on')} aria-pressed={q.skip === k} onClick={() => X.skipReason(k)}>{l}</button>)}
          </div>
          {q.skip === 'other' && <input class="mt" aria-label="Skip reason" value={q.skipNote} onInput={(e) => X.skipReason('other', e.target.value)} placeholder="What made you skip?" maxLength={120} />}
        </div>
      )}

      <div class="panel-sec nav-row">
        <button class="btn pv" onClick={() => X.go(s.cur - 1)} disabled={s.cur === 0} aria-label="Previous question"><Icon name="left" /> <span>Prev</span></button>
        <button class="btn pal-btn" onClick={() => setSheet(true)} aria-label={`Question palette, ${answered} of ${total} answered`}><Icon name="grid" size={16} /> {answered}/{total}</button>
        {next}
      </div>

      <div class={cls('panel-sec pal-wrap', sheet && 'open')}>
        <div class="pal-sheet-h">
          <h4>All questions · {answered}/{total} answered</h4>
          <button class="icon-btn" onClick={() => setSheet(false)} aria-label="Close palette"><Icon name="x" /></button>
        </div>
        <Palette s={s} inSec={inSec} onPick={(i) => { X.go(i); setSheet(false); }} />
        <p class="dim small kbd-help">Keys: A–D answer · 1–4 confidence · ← → move · F flag</p>
      </div>
    </aside>
  );
}

export function Exam() {
  const raw = useStore((x) => x.session);
  return raw ? <ExamScreen raw={raw} /> : null;
}

function ExamScreen({ raw }) {
  const autoAdvance = useStore((x) => x.settings.autoAdvance);
  const [follow, setFollow] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [pages, setPages] = useState(0);
  const s = { ...raw, autoAdvance, follow: follow ?? (pages > 0 && pages === raw.questions.length) };

  useEffect(() => {
    if (raw.mode === 'pdf') db.get('pdf').then((b) => b && loadPdf(b)).then((d) => d && setPages(d.numPages)).catch(() => {});
    const vis = () => X.visibility(document.visibilityState === 'hidden');
    const cp = setInterval(X.checkpoint, 5000);
    let lock;
    navigator.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {});
    document.addEventListener('visibilitychange', vis);
    addEventListener('pagehide', X.checkpoint);
    return () => { clearInterval(cp); document.removeEventListener('visibilitychange', vis); removeEventListener('pagehide', X.checkpoint); lock?.release().catch(() => {}); };
  }, []);

  useEffect(() => {
    const key = (e) => {
      if (submitting || e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      const cur = raw.questions[raw.cur];
      const k = e.key.toUpperCase();
      if (LETTERS.includes(k) && cur.type !== 'nat') {
        if (cur.type === 'msq') { const set = new Set(cur.answer || ''); set.has(k) ? set.delete(k) : set.add(k); X.answer([...set].join('')); }
        else X.answer(cur.answer === k ? null : k);
      } else if ('1234'.includes(e.key) && e.key) X.confidence(CONFS[+e.key - 1]);
      else if (e.key === 'ArrowRight') X.go(raw.cur + 1);
      else if (e.key === 'ArrowLeft') X.go(raw.cur - 1);
      else if (k === 'F') X.toggleFlag();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [raw, submitting]);

  const done = (early) => {
    const t = X.finish(early);
    if (!t) return;
    nav(Object.keys(t.key || {}).length >= t.questions.length ? `/test/${t.id}` : `/key/${t.id}`);
  };
  const timeUp = () => {
    if (raw.config.sectional && X.nextSection()) return toast('Section time is over. The next section has started.', 'warn');
    toast('Time is up. Your test was submitted.', 'warn');
    done(null);
  };
  const [confirmSec, setConfirmSec] = useState(false);
  const [full, setFull] = useState(false);

  const left = s.config.duration - X.elapsed(s);
  const early = left > s.config.duration * 0.1;
  const answered = s.questions.filter((q) => q.answer !== null).length;
  const flagged = s.questions.filter((q) => q.flag).length;

  const secs = X.sections(s);
  return (
    <div class="exam">
      <header class="exam-top">
        <div class="exam-title"><Logo size={26} /><strong>{s.title || s.exam}</strong></div>
        {secs.length > 1 && (
          <div class="sec-tabs" role="group" aria-label="Sections">
            {secs.map((x, j) => (
              <button key={j} class={cls('sec-tab', j === (s.sec || 0) && 'on', s.config.sectional && j < (s.sec || 0) && 'done')} disabled={s.config.sectional && j !== (s.sec || 0)} aria-current={j === (s.sec || 0) ? 'true' : undefined} onClick={() => X.go(x.from - 1)}>
                <span>{x.name}</span><small>{s.questions.filter((y) => y.n >= x.from && y.n <= x.to && y.answer !== null).length}/{x.to - x.from + 1}</small>
              </button>
            ))}
          </div>
        )}
        <div class="time"><span class="time-l">Time left</span><Clock s={s} onTimeUp={timeUp} /></div>
        <div class="exam-actions">
          {s.paused
            ? <button class="btn" onClick={X.resume}><Icon name="play" size={14} /> Resume</button>
            : <button class="btn" onClick={X.pause}><Icon name="pause" size={14} /> Pause</button>}
          <button class="btn btn-inv" onClick={() => { X.checkpoint(); setSubmitting(true); }}>Submit</button>
        </div>
      </header>
      <div class="exam-body">
        <div class={cls('paper', s.paused && 'hide', full && 'full')}>
          <div class="paper-bar">
            {s.mode === 'pdf' && <button class={cls('btn btn-sm', s.follow && 'on')} aria-pressed={!!s.follow} onClick={() => setFollow(!s.follow)} title="Scroll the PDF to the page that matches the question number">Follow pages</button>}
            <button class="btn btn-sm full-btn" onClick={() => setFull(!full)} aria-label={full ? 'Exit full screen' : 'Full screen paper'}><Icon name={full ? 'x' : 'expand'} size={16} /></button>
          </div>
          <Paper s={s} />
        </div>
        <Panel s={s} onSubmit={() => setSubmitting(true)} onNextSection={() => setConfirmSec(true)} />
        {s.paused && (
          <div class="pause-cover">
            <h2>Paused</h2>
            <p class="dim">The clock is stopped and the paper is hidden.</p>
            <button class="btn btn-p btn-lg" onClick={X.resume}>Resume</button>
            <button class="link" onClick={() => { if (confirm('Discard this test? Nothing will be saved.')) { X.discard(); nav('/'); } }}>Discard test</button>
          </div>
        )}
      </div>

      <Modal open={confirmSec} onClose={() => setConfirmSec(false)} title="Move to the next section?">
        <div class="stack">
          <p>You won't be able to come back to {s.config.sectional && X.sections(s)[s.sec || 0]?.name}. Unused time in this section is lost, as in the real exam.</p>
          <div class="row-btns end">
            <button class="btn" onClick={() => setConfirmSec(false)}>Stay</button>
            <button class="btn btn-p" onClick={() => { setConfirmSec(false); X.nextSection(); }}>Next section</button>
          </div>
        </div>
      </Modal>

      <Modal open={submitting} onClose={() => setSubmitting(false)} title="Submit test?">
        <div class="stack">
          <p>{answered} answered, {s.questions.length - answered} unanswered{flagged ? `, ${flagged} flagged` : ''}. {Math.max(0, Math.round(left / 60))} min left.</p>
          {early && (
            <>
              <h4>Why are you finishing early?</h4>
              <div class="chips">{EARLY_REASONS.map((r) => <button key={r} class={cls('chip', reason === r && 'on')} onClick={() => setReason(r)}>{r}</button>)}</div>
              {reason === 'Other' && <input value={note} onInput={(e) => setNote(e.target.value)} placeholder="Your reason" maxLength={120} />}
            </>
          )}
          <div class="row-btns end">
            <button class="btn" onClick={() => setSubmitting(false)}>Keep going</button>
            <button class="btn btn-p" disabled={early && !reason} onClick={() => done(early ? (reason === 'Other' ? note.trim() || 'Other' : reason) : null)}>Submit</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
