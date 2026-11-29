// A lazily rendered PDF page. Children are drawn on top (used for snapshot boxes).
import { useEffect, useRef, useState } from 'preact/hooks';

export function PdfPage({ doc, n, width, onRef, children }) {
  const canvas = useRef();
  const wrap = useRef();
  const [ratio, setRatio] = useState(1.414);
  useEffect(() => {
    let task, cancelled = false, seen = false;
    const draw = async () => {
      const page = await doc.getPage(n);
      if (cancelled) return;
      const vp1 = page.getViewport({ scale: 1 });
      setRatio(vp1.height / vp1.width);
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: (width / vp1.width) * dpr });
      const c = canvas.current;
      c.width = vp.width; c.height = vp.height;
      task = page.render({ canvasContext: c.getContext('2d'), viewport: vp });
      task.promise.catch(() => {});
    };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !seen) { seen = true; draw(); } }, { rootMargin: '800px' });
    io.observe(wrap.current);
    return () => { cancelled = true; io.disconnect(); task?.cancel(); };
  }, [doc, n, width]);
  return (
    <div ref={(el) => { wrap.current = el; onRef?.(n, el); }} class="pdf-page" style={{ width, height: width * ratio }}>
      <canvas ref={canvas} style={{ width: '100%', height: '100%' }} />
      <span class="pdf-n">{n}</span>
      {children}
    </div>
  );
}

// Crop every box out of the PDF as a WebP image. boxes: { [n]: [{ p, x, y, w, h }] } in page fractions.
export async function cropAll(doc, boxes, onProgress) {
  const byPage = {};
  for (const [n, list] of Object.entries(boxes)) list.forEach((b, i) => (byPage[b.p] ||= []).push({ n, i, b }));
  const out = [];
  const pages = Object.keys(byPage).map(Number);
  for (const [k, p] of pages.entries()) {
    const page = await doc.getPage(p);
    const vp1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 1600 / vp1.width });
    const src = document.createElement('canvas');
    src.width = vp.width; src.height = vp.height;
    await page.render({ canvasContext: src.getContext('2d'), viewport: vp }).promise;
    for (const { n, i, b } of byPage[p]) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(b.w * src.width)); c.height = Math.max(1, Math.round(b.h * src.height));
      c.getContext('2d').drawImage(src, b.x * src.width, b.y * src.height, c.width, c.height, 0, 0, c.width, c.height);
      const blob = await new Promise((res) => trimBottom(c).toBlob(res, 'image/webp', 0.82));
      out.push({ n: +n, i, blob });
    }
    onProgress?.((k + 1) / pages.length);
  }
  return out;
}

// Cut blank rows off the bottom (boxes often run to the page end), keeping a small margin.
function trimBottom(c) {
  const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  let last = 0;
  for (let y = height - 1; y >= 0 && !last; y--) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      if (data[i] < 225 || data[i + 1] < 225 || data[i + 2] < 225) { last = y; break; }
    }
  }
  const h = Math.min(height, last + 16);
  if (!last || h >= height - 8) return c;
  const t = document.createElement('canvas');
  t.width = width; t.height = h;
  t.getContext('2d').drawImage(c, 0, 0);
  return t;
}

// Suggest one box per question by finding "1.", "Q.1", "Q1", "Question 1" at the start of lines in the text layer.
export async function detectBoxes(doc, count) {
  const RE = /^\s*(?:Q(?:uestion|\.?\s*No\.?)?\s*\.?\s*)?(\d{1,3})\s*[.):]?(?:\s|$)/i;
  const starts = [];
  let expect = 1;
  for (let p = 1; p <= doc.numPages && expect <= count; p++) {
    const page = await doc.getPage(p);
    const [x0, y0, x1, y1] = page.view;
    const W = x1 - x0, H = y1 - y0;
    const items = (await page.getTextContent()).items
      .filter((t) => t.str && t.str.trim())
      .map((t) => ({ s: t.str, x: (t.transform[4] - x0) / W, y: 1 - (t.transform[5] - y0) / H, h: Math.abs(t.transform[3]) / H }))
      .sort((a, b) => a.y - b.y || a.x - b.x);
    for (const t of items) {
      const m = t.s.match(RE);
      if (m && +m[1] === expect && t.x < 0.4) { starts.push({ n: expect, p, y: Math.max(0, t.y - t.h * 1.4) }); expect++; }
      if (expect > count) break;
    }
  }
  const boxes = {};
  starts.forEach((s, i) => {
    const next = starts[i + 1];
    const end = next && next.p === s.p ? next.y : 0.97;
    if (end - s.y > 0.02) boxes[s.n] = [{ p: s.p, x: 0.04, y: s.y, w: 0.92, h: Math.min(end, 0.97) - s.y }];
  });
  return boxes;
}
