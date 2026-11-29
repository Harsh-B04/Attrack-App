// Draw a box around each question once; the crops are saved as images for reviewing mistakes.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore, saveTest, toast, markSnapsDirty, getState } from '../../lib/store.js';
import * as db from '../../lib/db.js';
import { loadPdf, cls, nav } from '../../lib/util.js';
import { PdfPage, cropAll, detectBoxes } from '../pdf.jsx';
import { Card, Empty, Icon } from '../kit.jsx';

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const clamp = (v) => Math.min(1, Math.max(0, v));

function Layer({ page, boxes, cur, draw, onBox, onPick }) {
  const [temp, setTemp] = useState(null);
  const start = useRef(null);
  const pos = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const rect = (a, b) => ({ p: page, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
  return (
    <div class={cls('snap-layer', draw && 'drawing')}
      onPointerDown={(e) => { if (!draw || e.button > 0) return; e.currentTarget.setPointerCapture(e.pointerId); start.current = pos(e); setTemp(null); }}
      onPointerMove={(e) => { if (start.current) setTemp(rect(start.current, pos(e))); }}
      onPointerUp={(e) => { if (!start.current) return; const b = rect(start.current, pos(e)); start.current = null; setTemp(null); if (b.w > 0.03 && b.h > 0.015) onBox(b); }}>
      {Object.entries(boxes).flatMap(([n, list]) => list.map((b, i) => b.p === page && (
        <div key={`${n}-${i}`} class={cls('snap-box', +n === cur && 'cur')} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}
          onPointerDown={(e) => { e.stopPropagation(); onPick(+n); }}>
          <span>Q{n}{list.length > 1 ? ` (${i + 1})` : ''}</span>
        </div>
      )))}
      {temp && <div class="snap-box temp" style={{ left: `${temp.x * 100}%`, top: `${temp.y * 100}%`, width: `${temp.w * 100}%`, height: `${temp.h * 100}%` }} />}
    </div>
  );
}

export function Snap({ id }) {
  const test = useStore((s) => s.tests[id]);
  const count = test?.questions?.length || 0;
  const [doc, setDoc] = useState(null);
  const [status, setStatus] = useState('loading');
  const [boxes, setBoxes] = useState(() => JSON.parse(JSON.stringify(test?.snaps || {})));
  const [cur, setCur] = useState(() => { for (let n = 1; n <= count; n++) if (!test?.snaps?.[n]) return n; return 1; });
  const [append, setAppend] = useState(false);
  const [draw, setDraw] = useState(!coarse);
  const [width, setWidth] = useState(700);
  const [busy, setBusy] = useState('');
  const box = useRef();
  const pages = useRef({});

  const open = (buf) => loadPdf(buf).then((d) => { setDoc(d); setStatus('ready'); });
  useEffect(() => {
    db.get(`pdf:${id}`).then((b) => (b ? open(b) : setStatus('nopdf'))).catch(() => setStatus('nopdf'));
  }, [id]);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.min(1000, e.contentRect.width - 24))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [status]);

  if (!test || test.deleted) return <div class="page"><Empty title="Test not found"><a href="#/history">Back to tests</a></Empty></div>;

  const reupload = async (file) => {
    if (!file) return;
    try { const b = await file.arrayBuffer(); await open(b); await db.set(`pdf:${id}`, b); }
    catch { toast('Could not read that PDF.', 'bad'); }
  };

  const pick = (n) => {
    setCur(n);
    setAppend(false);
    const b = boxes[n]?.[0];
    if (b) pages.current[b.p]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const onBox = (b) => {
    setBoxes((all) => ({ ...all, [cur]: append ? [...(all[cur] || []), b].slice(0, 2) : [b] }));
    if (!append && cur < count) setCur(cur + 1);
    setAppend(false);
  };
  const removeCur = () => setBoxes((all) => { const x = { ...all }; delete x[cur]; return x; });

  const auto = async () => {
    setBusy('Reading the paper…');
    try {
      const found = await detectBoxes(doc, count);
      const n = Object.keys(found).length;
      if (!n) toast('No question numbers found. This may be a scanned PDF, so draw the boxes yourself.', 'warn');
      else { setBoxes((all) => ({ ...found, ...all })); toast(`Found ${n} of ${count} questions. Check them and redraw any that are off.`, 'good'); }
    } finally { setBusy(''); }
  };

  const save = async () => {
    setBusy('Saving images… 0%');
    try {
      const imgs = await cropAll(doc, boxes, (f) => setBusy(`Saving images… ${Math.round(f * 100)}%`));
      await db.delPrefix(`snap:${id}:`);
      const v = Date.now(); // version: other devices refetch when it changes
      for (const { n, i, blob } of imgs) await db.set(`snap:${id}:${n}:${i}`, { v, blob });
      saveTest({ ...test, snaps: boxes, snapsAt: v });
      markSnapsDirty(id);
      toast(`Saved ${Object.keys(boxes).length} question images.`, 'good');
      nav(`/test/${id}`);
    } catch { toast('Could not save the images.', 'bad'); }
    finally { setBusy(''); }
  };

  const done = Object.keys(boxes).length;
  return (
    <div class="page">
      <header class="page-h">
        <div><h1>Question snapshots</h1><p class="dim">{test.title || test.exam} · draw a box around each question once. Images are saved on this device.</p></div>
        <div class="row-btns">
          <a class="btn" href={`#/test/${id}`}>Cancel</a>
          <button class="btn btn-p" disabled={!doc || !done || !!busy} onClick={save}>{busy || `Save ${done} image${done === 1 ? '' : 's'}`}</button>
        </div>
      </header>

      {status === 'loading' && <Card><p class="dim">Opening the paper…</p></Card>}
      {status === 'nopdf' && (
        <Card>
          <Empty title="The PDF isn't on this device">
            <p>It may have been taken on another device or cleared. Choose the same PDF again to continue.</p>
            <label class="btn btn-p">Choose PDF<input type="file" accept="application/pdf" hidden onChange={(e) => reupload(e.target.files[0])} /></label>
          </Empty>
        </Card>
      )}

      {status === 'ready' && (
        <div class="snap-wrap">
          <div class="snap-pages" ref={box}>
            {Array.from({ length: doc.numPages }, (_, i) => (
              <PdfPage key={i} doc={doc} n={i + 1} width={width} onRef={(n, el) => (pages.current[n] = el)}>
                <Layer page={i + 1} boxes={boxes} cur={cur} draw={draw} onBox={onBox} onPick={pick} />
              </PdfPage>
            ))}
          </div>
          <aside class="snap-side card">
            <div class="q-head">
              <button class="icon-btn" onClick={() => pick(Math.max(1, cur - 1))} aria-label="Previous"><Icon name="left" /></button>
              <h2>Question {cur}</h2>
              <button class="icon-btn" onClick={() => pick(Math.min(count, cur + 1))} aria-label="Next"><Icon name="right" /></button>
            </div>
            <p class="dim small">{boxes[cur] ? `Boxed${boxes[cur].length > 1 ? ' in 2 parts' : ''}. Drag again to replace it.` : 'Drag a box around this question on the paper.'}</p>
            <div class="row-btns">
              {boxes[cur]?.length === 1 && <button class={cls('btn btn-sm', append && 'on')} onClick={() => setAppend(!append)}>{append ? 'Drawing part 2…' : 'Add a 2nd part'}</button>}
              {boxes[cur] && <button class="btn btn-sm btn-ghost-bad" onClick={removeCur}>Remove</button>}
              {coarse && <button class={cls('btn btn-sm', draw && 'on')} onClick={() => setDraw(!draw)}>{draw ? 'Drawing (tap to scroll)' : 'Scrolling (tap to draw)'}</button>}
            </div>
            <button class="btn" disabled={!!busy} onClick={auto}>Auto-detect questions</button>
            <div class="dim small">{done} of {count} boxed</div>
            <div class="palette">
              {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
                <button key={n} class={cls('pq', n === cur && 'cur', boxes[n] && 'done')} onClick={() => pick(n)}>{n}</button>
              ))}
            </div>
            <p class="dim small">Tip: a question split across two pages can have a second box. Auto-detect works on text PDFs, not scanned ones.</p>
          </aside>
        </div>
      )}
    </div>
  );
}

// Shows the saved image(s) for one question, if this device has them.
// Order: this device → your cloud copy (signed in) → a share link's copy (shareId).
async function loadSnap(id, n, i, shareId, v) {
  if (shareId) {
    const r = await fetch(`/api/share/${shareId}/snap/${n}/${i}`);
    return r.ok ? r.blob() : null;
  }
  const key = `snap:${id}:${n}:${i}`;
  const e = await db.get(key);
  if (e?.blob && e.v === v) return e.blob;
  if (getState().user && getState().features.cloudImages) {
    const r = await fetch(`/api/snap/${id}/${n}/${i}?v=${v || 0}`, { credentials: 'same-origin' });
    if (r.ok) { const b = await r.blob(); db.set(key, { v, blob: b }); return b; }
  }
  return e?.blob || null;
}

export function SnapImage({ id, n, parts = 1, shareId, v }) {
  const [urls, setUrls] = useState([]);
  useEffect(() => {
    let made = [];
    Promise.all(Array.from({ length: parts }, (_, i) => loadSnap(id, n, i, shareId, v).catch(() => null))).then((blobs) => {
      made = blobs.filter(Boolean).map((b) => URL.createObjectURL(b));
      setUrls(made);
    });
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [id, n, parts, v]);
  return urls.length ? <div class="snap-imgs">{urls.map((u) => <img key={u} src={u} alt={`Question ${n}`} loading="lazy" />)}</div> : null;
}
