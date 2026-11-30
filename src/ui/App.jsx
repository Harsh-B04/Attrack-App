import { useEffect, useState } from 'preact/hooks';
import { useStore, useAnalyses } from '../lib/store.js';
import { streak } from '../engine/index.js';
import { Icon, Toast } from './kit.jsx';
import { cls } from '../lib/util.js';
import { Dashboard } from './pages/Dashboard.jsx';
import { NewTest } from './pages/NewTest.jsx';
import { Exam } from './pages/Exam.jsx';
import { KeyEntry } from './pages/KeyEntry.jsx';
import { Results } from './pages/Results.jsx';
import { Insights } from './pages/Insights.jsx';
import { History } from './pages/History.jsx';
import { Badges } from './pages/Badges.jsx';
import { Coach } from './pages/Coach.jsx';
import { Account } from './pages/Account.jsx';
import { Shared } from './pages/Shared.jsx';
import { Snap } from './pages/Snap.jsx';

const parse = () => (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);

function useRoute() {
  const [r, setR] = useState(parse);
  useEffect(() => {
    const f = () => { setR(parse()); scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

// Desktop "track": the main places as stations on one line. Mobile keeps a bottom tab bar.
const STATIONS = [['', 'Home'], ['history', 'Tests'], ['insights', 'Insights'], ['badges', 'Badges'], ['coach', 'Coach']];
const TABS = [['', 'home', 'Home'], ['new', 'play', 'New'], ['history', 'list', 'Tests'], ['insights', 'chart', 'Insights'], ['coach', 'bot', 'Coach'], ['account', 'user', 'Account']];
// result, key and snapshot pages belong to the Tests station
const stationOf = (page) => (['test', 'key', 'snap'].includes(page) ? 'history' : page || '');

export const Logo = ({ size = 30 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="var(--tx)" />
    <circle cx="16" cy="18" r="8" fill="none" stroke="var(--bg)" stroke-width="2.4" />
    <path d="M16 18V13.5M13.5 7.5h5M16 7.5v2.5" stroke="var(--bg)" stroke-width="2.4" stroke-linecap="round" />
    <circle cx="25.5" cy="6.5" r="3" fill="var(--ac)" />
  </svg>
);

function Streak() {
  const all = useAnalyses();
  const days = new Set(all.map((a) => new Date(a.createdAt).toDateString()));
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return days.has(d.toDateString()); });
  const n = streak(all);
  return (
    <div class="streak" title={`Tests on ${week.filter(Boolean).length} of the last 7 days`}>
      <div class="streak-bars" aria-hidden="true">{week.map((on, i) => <i key={i} class={cls(on && 'on', i === 6 && 'today')} />)}</div>
      <div class="streak-txt"><strong>{n} day{n === 1 ? '' : 's'}</strong><span>streak</span></div>
    </div>
  );
}

function Avatar() {
  const { user, sync, name } = useStore((s) => ({ user: s.user, sync: s.sync, name: s.settings.name }));
  const status = user ? sync.status : 'off';
  const label = !user ? 'Not syncing' : { syncing: 'Syncing', ok: 'Synced', error: 'Sync failed', offline: 'Offline' }[status] || 'Signed in';
  const initial = (name || user?.name || user?.email || '?').trim()[0]?.toUpperCase() || '?';
  return <a href="#/account" class="avatar" aria-label={`Account · ${label}`} title={sync.error || label}>{initial}<i class={`s-${status}`} /></a>;
}

export function App() {
  const shareId = (location.pathname.match(/^\/r\/([a-f0-9]{32})$/) || [])[1];
  if (shareId || location.pathname.startsWith('/r/')) return <div class="main"><Shared id={shareId || 'none'} /></div>;
  return <MainApp />;
}

function MainApp() {
  const ready = useStore((s) => s.ready);
  const session = useStore((s) => s.session);
  const [page, id] = useRoute();

  if (!ready) return <div class="boot">Loading…</div>;
  if (page === 'exam' && session) return <><Exam /><Toast /></>;

  const view = {
    '': <Dashboard />, new: <NewTest />, key: <KeyEntry id={id} />, test: <Results id={id} />,
    snap: <Snap id={id} />, insights: <Insights />, history: <History />, badges: <Badges />, coach: <Coach />, account: <Account />,
  }[page || ''] ?? <Dashboard />;

  return (
    <div class="shell">
      <header class="track">
        <a href="#/" class="logo" aria-label="Attrack home"><Logo /><span>attrack</span></a>
        <nav class="stations" aria-label="Main">
          {STATIONS.map(([p, label]) => {
            const on = stationOf(page) === p;
            return <a key={p} href={`#/${p}`} class={cls('station', on && 'on')} aria-current={on ? 'page' : undefined}><i /><span>{label}</span></a>;
          })}
        </nav>
        <div class="track-right">
          <Streak />
          <a class="cta" href="#/new">+ New test</a>
          <Avatar />
        </div>
      </header>
      <main class="main">
        {session && page !== 'exam' && (
          <div class="banner">
            <span>You have a test in progress{session.paused ? ' (paused)' : ''}.</span>
            <a class="btn btn-sm" href="#/exam">Continue test</a>
          </div>
        )}
        {view}
      </main>
      <nav class="tabbar" aria-label="Main">
        {TABS.map(([p, icon, label]) => {
          const on = (p === 'history' ? stationOf(page) : page || '') === p;
          return <a key={p} href={`#/${p}`} class={cls(on && 'on')} aria-current={on ? 'page' : undefined}><Icon name={icon} /><span>{label}</span></a>;
        })}
      </nav>
      <Toast />
    </div>
  );
}
