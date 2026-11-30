import { useAnalyses } from '../../lib/store.js';
import { BADGES, badgeCounts } from '../../engine/index.js';
import { cls } from '../../lib/util.js';

export function Badges() {
  const counts = badgeCounts(useAnalyses());
  const earned = BADGES.filter((b) => counts[b.id]).length;
  return (
    <div class="page">
      <header class="page-h"><div><h1>Badges</h1><p class="dim">{earned} of {BADGES.length} earned. Some are good habits, some are warnings.</p></div></header>
      <div class="badges">
        {BADGES.map((b) => (
          <div key={b.id} class={cls('badge', !counts[b.id] && 'locked')}>
            <div class="badge-i" aria-hidden="true">{b.name.split(' ').map((w) => w[0]).join('').slice(0, 2)}</div>
            <strong>{b.name}</strong>
            <p class="dim small">{b.desc}</p>
            {counts[b.id] ? <span class="pill on">Earned ×{counts[b.id]}</span> : <span class="pill dim">Not yet</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
