// Shared UI pieces: icons, charts, cards, modal, toast.
import { useEffect } from 'preact/hooks';
import { useStore } from '../lib/store.js';
import { cls } from '../lib/util.js';

const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  play: 'M7 4.5v15l12-7.5z',
  chart: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  medal: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zm-4 0-1.5 7L12 19l5.5 3L16 15',
  bot: 'M12 3v3m-7 3h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zm4 5h.01M15 14h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0',
  pause: 'M8 5v14M16 5v14',
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
  left: 'M15 18l-6-6 6-6',
  right: 'M9 6l6 6-6 6',
  upload: 'M12 16V4m0 0-5 5m5-5 5 5M4 20h16',
  cloud: 'M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.5 4.5 0 0 0 7 18z',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  trash: 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13',
  key: 'M14 10a4 4 0 1 0-4 4l2 2h2v2h2v2h3v-3l-5-5',
};
export const Icon = ({ name, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={P[name]} />
  </svg>
);

export const Card = ({ title, action, children, class: c }) => (
  <section class={cls('card', c)}>
    {(title || action) && <header class="card-h"><h3>{title}</h3>{action}</header>}
    {children}
  </section>
);

export const Stat = ({ label, value, sub, tone }) => (
  <div class={cls('stat', tone && `t-${tone}`)}>
    <div class="stat-v">{value}</div>
    <div class="stat-l">{label}</div>
    {sub && <div class="stat-s">{sub}</div>}
  </div>
);

export const Empty = ({ title, children }) => (
  <div class="empty"><h3>{title}</h3><div>{children}</div></div>
);

export function Modal({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === 'Escape' && onClose?.();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [open]);
  if (!open) return null;
  return (
    <div class="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div class="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header class="card-h"><h3>{title}</h3>{onClose && <button class="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>}</header>
        {children}
      </div>
    </div>
  );
}

export function Toast() {
  const t = useStore((s) => s.toast);
  return t ? <div key={t.id} class={cls('toast', `t-${t.tone}`)} role="status">{t.msg}</div> : null;
}

export const Seg = ({ value, options, onChange, small }) => (
  <div class={cls('seg', small && 'seg-sm')} role="group">
    {options.map(([v, label]) => (
      <button type="button" key={v} class={cls(value === v && 'on')} aria-pressed={value === v} onClick={() => onChange(v)}>{label}</button>
    ))}
  </div>
);

// ---------- charts (plain SVG; no chart library) ----------

const W = 600;
// bars: [{ label, value, color, ref }]; ref draws a marker for the "ideal" value
export function Bars({ bars, max = 100, unit = '%', h = 200 }) {
  const n = bars.length || 1, bw = W / n, top = 18, bottom = 34, ih = h - top - bottom;
  const hi = Math.max(max, ...bars.map((b) => b.value || 0)), lo = Math.min(0, ...bars.map((b) => b.value || 0));
  const y = (v) => top + ih * (1 - (v - lo) / (hi - lo || 1));
  return (
    <svg class="chart" viewBox={`0 0 ${W} ${h}`} role="img">
      <line x1="0" x2={W} y1={y(0)} y2={y(0)} class="axis" />
      {bars.map((b, i) => {
        const v = b.value ?? 0, x = i * bw + bw * 0.2, w = bw * 0.6;
        return (
          <g key={i}>
            <rect x={x} y={Math.min(y(v), y(0))} width={w} height={Math.max(1, Math.abs(y(v) - y(0)))} rx="4" fill={b.color || 'var(--acc)'} opacity={b.value === null ? 0.25 : 0.9} />
            {b.ref !== undefined && <line x1={x - 4} x2={x + w + 4} y1={y(b.ref)} y2={y(b.ref)} class="ref" />}
            <text x={x + w / 2} y={Math.min(y(v), y(0)) - 5} class="lbl" text-anchor="middle">{b.value === null ? '—' : `${b.value}${unit}`}</text>
            <text x={x + w / 2} y={h - 12} class="lbl dim" text-anchor="middle">{b.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

// series: [{ name, color, values }], labels on x
export function Lines({ series, labels, max = 100, h = 220 }) {
  const n = labels.length, top = 14, bottom = 28, left = 30, iw = W - left - 10, ih = h - top - bottom;
  const x = (i) => left + (n <= 1 ? iw / 2 : (iw * i) / (n - 1));
  const y = (v) => top + ih * (1 - v / max);
  const every = Math.ceil(n / 8);
  return (
    <svg class="chart" viewBox={`0 0 ${W} ${h}`} role="img">
      {[0, 25, 50, 75, 100].map((g) => g <= max && (
        <g key={g}><line x1={left} x2={W - 10} y1={y(g)} y2={y(g)} class="grid" /><text x={left - 6} y={y(g) + 4} class="lbl dim" text-anchor="end">{g}</text></g>
      ))}
      {series.map((s) => (
        <g key={s.name}>
          <polyline fill="none" stroke={s.color} stroke-width="2.5" stroke-linejoin="round" points={s.values.map((v, i) => `${x(i)},${y(v ?? 0)}`).join(' ')} />
          {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v ?? 0)} r="3.5" fill={s.color}><title>{`${s.name}: ${v}`}</title></circle>)}
        </g>
      ))}
      {labels.map((l, i) => i % every === 0 && <text key={i} x={x(i)} y={h - 8} class="lbl dim" text-anchor="middle">{l}</text>)}
    </svg>
  );
}

// cumulative attempts vs time, with the ideal steady pace as a dashed line
export function Pace({ curve, total, seconds, h = 200, marks = [] }) {
  const top = 12, bottom = 26, left = 30, iw = W - left - 10, ih = h - top - bottom;
  const T = Math.max(seconds, 1), N = Math.max(total, 1);
  const x = (t) => left + (iw * Math.min(t, T)) / T, y = (k) => top + ih * (1 - k / N);
  const pts = [[0, 0], ...curve, [T, curve.length ? curve[curve.length - 1][1] : 0]];
  const path = pts.map(([t, k], i) => (i ? `H${x(t)}V${y(k)}` : `M${x(t)},${y(k)}`)).join('');
  return (
    <svg class="chart" viewBox={`0 0 ${W} ${h}`} role="img">
      <line x1={x(0)} y1={y(0)} x2={x(T)} y2={y(N)} class="ref" />
      <path d={path} fill="none" stroke="var(--acc)" stroke-width="2.5" />
      {marks.map((m, i) => <g key={i}><line x1={x(m.t)} x2={x(m.t)} y1={top} y2={top + ih} stroke="var(--bad)" stroke-dasharray="4 4" /><text x={x(m.t) + 4} y={top + 12} class="lbl" fill="var(--bad)">{m.label}</text></g>)}
      <text x={left - 6} y={y(N) + 4} class="lbl dim" text-anchor="end">{N}</text>
      <text x={left - 6} y={y(0) + 4} class="lbl dim" text-anchor="end">0</text>
      <text x={x(0)} y={h - 6} class="lbl dim">0 min</text>
      <text x={x(T)} y={h - 6} class="lbl dim" text-anchor="end">{Math.round(T / 60)} min</text>
    </svg>
  );
}
