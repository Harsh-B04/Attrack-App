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
            <div class="badge-i">{b.icon}</div>
            <strong>{b.name}</strong>
            <p class="dim small">{b.desc}</p>
            {counts[b.id] ? <span class="pill">×{counts[b.id]}</span> : <span class="pill dim">locked</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
