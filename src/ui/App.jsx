import { useEffect, useState } from 'preact/hooks';
import { useStore } from '../lib/store.js';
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

const NAV = [
  ['', 'home', 'Home'],
  ['new', 'play', 'New test'],
  ['history', 'list', 'Tests'],
  ['insights', 'chart', 'Insights'],
  ['badges', 'medal', 'Badges'],
  ['coach', 'bot', 'Coach'],
  ['account', 'user', 'Account'],
];

function SyncDot() {
  const { user, sync } = useStore((s) => ({ user: s.user, sync: s.sync }));
  const label = !user ? 'Not syncing' : { syncing: 'Syncing…', ok: 'Synced', error: 'Sync failed', offline: 'Offline' }[sync.status] || 'Signed in';
  return (
    <a href="#/account" class={cls('sync', `s-${user ? sync.status : 'off'}`)} title={sync.error || label}>
      <Icon name="cloud" size={16} /><span>{label}</span>
    </a>
  );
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
      <nav class="side" aria-label="Main">
        <a href="#/" class="brand"><img src="/icon.svg" alt="" width="28" height="28" /><span>Attrack</span></a>
        {NAV.map(([p, icon, label]) => (
          <a key={p} href={`#/${p}`} class={cls('nav-i', (page || '') === p && 'on', p === 'account' && 'nav-acc')} aria-current={(page || '') === p ? 'page' : undefined}>
            <Icon name={icon} /><span>{label}</span>
          </a>
        ))}
        <SyncDot />
      </nav>
      <main class="main">
        {session && page !== 'exam' && (
          <div class="banner">
            <span>You have a test in progress{session.paused ? ' (paused)' : ''}.</span>
            <a class="btn btn-sm" href="#/exam">Continue test</a>
          </div>
        )}
        {view}
      </main>
      <Toast />
    </div>
  );
}
