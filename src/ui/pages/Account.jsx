import { useState, useEffect } from 'preact/hooks';
import { storageInfo, clearPdfs, api, useStore, signIn, signOut, syncNow, updateSettings, deleteAccount, wipeLocal, toast } from '../../lib/store.js';
import { Card, Seg } from '../kit.jsx';

function AuthForm() {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ email: '', password: '', name: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await signIn(mode, f); toast('Signed in. Your tests now sync.', 'good'); }
    catch (er) { toast(er.status === undefined ? "Can't reach the server. Check your connection." : er.message, 'bad'); }
    finally { setBusy(false); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <form class="stack" onSubmit={submit}>
      <Seg value={mode} onChange={setMode} options={[['login', 'Sign in'], ['signup', 'Create account']]} />
      {mode === 'signup' && <label>Name<input value={f.name} onInput={set('name')} maxLength={60} autocomplete="name" /></label>}
      <label>Email<input type="email" required value={f.email} onInput={set('email')} autocomplete="email" /></label>
      <label>Password<input type="password" required minLength={mode === 'signup' ? 8 : 1} value={f.password} onInput={set('password')} autocomplete={mode === 'signup' ? 'new-password' : 'current-password'} /></label>
      <button class="btn btn-p" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}</button>
      <p class="dim small">Sync keeps your tests on your phone and laptop. Without an account everything still works on this device only.</p>
    </form>
  );
}

function ShareLinks() {
  const [list, setList] = useState(null);
  const load = () => api('/api/shares').then((r) => setList(r.shares)).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  const revoke = async (id) => {
    if (!confirm('Turn this link off? Anyone who opens it will see "no longer available".')) return;
    try { await api(`/api/shares/${id}/revoke`, {}); load(); toast('Link turned off.', 'info'); } catch (e) { toast(e.message, 'bad'); }
  };
  if (!list) return <p class="dim">Loading…</p>;
  if (!list.length) return <p class="dim">No active links. Use Share on any result to create one.</p>;
  return (
    <div class="rows">{list.map((x) => (
      <div key={x.id} class="row">
        <div class="row-main"><strong>{x.title}</strong><span class="dim">Made {new Date(x.created_at).toLocaleDateString()} · {x.expires_at ? `until ${new Date(x.expires_at).toLocaleDateString()}` : 'no expiry'}</span></div>
        <div class="row-btns">
          <button class="btn btn-sm" onClick={() => navigator.clipboard.writeText(`${location.origin}/r/${x.id}`).then(() => toast('Link copied.', 'good'))}>Copy</button>
          <button class="btn btn-sm btn-ghost-bad" onClick={() => revoke(x.id)}>Turn off</button>
        </div>
      </div>
    ))}</div>
  );
}

function Storage() {
  const [info, setInfo] = useState(null);
  const load = () => storageInfo().then(setInfo).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!info) return null;
  return (
    <div class="row-btns">
      <span class="dim small">Using {(info.used / 1048576).toFixed(1)} MB · {info.pdfs} saved question paper{info.pdfs === 1 ? '' : 's'}</span>
      {info.pdfs > 0 && <button class="btn btn-sm" onClick={async () => { if (confirm('Remove all saved question PDFs? Question images you already saved stay.')) { await clearPdfs(); load(); toast('PDFs removed.', 'info'); } }}>Remove saved PDFs</button>}
    </div>
  );
}

export function Account() {
  const { user, sync, settings } = useStore((s) => ({ user: s.user, sync: s.sync, settings: s.settings }));
  const del = async () => {
    const pw = prompt('This deletes your account and every synced test. Type your password to confirm.');
    if (!pw) return;
    try { await deleteAccount(pw); toast('Account deleted.', 'info'); } catch (e) { toast(e.message, 'bad'); }
  };
  return (
    <div class="page narrow">
      <header class="page-h"><div><h1>Account and settings</h1></div></header>
      <Card title="Cloud sync">
        {user ? (
          <div class="stack">
            <div class="kv">
              <span>Signed in as</span><strong>{user.email}</strong>
              <span>Status</span><strong>{{ syncing: 'Syncing…', ok: 'Up to date', error: `Failed: ${sync.error}`, offline: 'Offline, will retry' }[sync.status] || '—'}</strong>
              {sync.last && <><span>Last synced</span><strong>{new Date(sync.last).toLocaleTimeString()}</strong></>}
            </div>
            <div class="row-btns">
              <button class="btn" onClick={syncNow}>Sync now</button>
              <button class="btn" onClick={signOut}>Sign out</button>
              <button class="btn btn-ghost-bad" onClick={del}>Delete account</button>
            </div>
          </div>
        ) : <AuthForm />}
      </Card>
      {user && <Card title="Share links"><ShareLinks /></Card>}
      <Card title="Preferences">
        <div class="stack">
          <label>Your name<input value={settings.name} onChange={(e) => updateSettings({ name: e.target.value.slice(0, 40) })} /></label>
          <div><div class="lbl-t">Theme</div><Seg value={settings.theme} onChange={(theme) => updateSettings({ theme })} options={[['dark', 'Dark'], ['light', 'Light'], ['system', 'System']]} /></div>
          <label class="check"><input type="checkbox" checked={settings.autoAdvance} onChange={(e) => updateSettings({ autoAdvance: e.target.checked })} /> Move to the next question after I pick a confidence level</label>
        </div>
      </Card>
      <Card title="This device">
        <Storage />
        <p class="dim small">Removes all tests and settings stored in this browser. Synced copies stay in your account.</p>
        <button class="btn btn-ghost-bad" onClick={() => confirm('Remove all Attrack data from this browser?') && wipeLocal()}>Clear local data</button>
      </Card>
    </div>
  );
}
