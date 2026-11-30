// App state, offline persistence and cloud sync.
// Everything is saved to IndexedDB first, so the app works offline. When signed in,
// changed records are pushed to the Worker and newer copies are pulled back.
import { useEffect, useState } from 'preact/hooks';
import * as db from './db.js';
import { analyzeAll } from '../engine/index.js';

const state = {
  ready: false,
  tests: {},
  settings: { name: '', theme: 'dark', autoAdvance: true, updatedAt: 0 },
  ranks: { data: {}, updatedAt: 0 },
  presets: { list: [], updatedAt: 0 },
  features: { cloudImages: false },
  session: null,
  user: null,
  sync: { status: 'off' },
  toast: null,
};
let meta = { cursor: 0, dirty: {}, userId: null, snapDirty: {} };

const subs = new Set();
const emit = () => subs.forEach((f) => f());
export const getState = () => state;

export function useStore(sel) {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    subs.add(f);
    return () => subs.delete(f);
  }, []);
  return sel(state);
}

let cacheRef, cacheVal;
export function getAnalyses() {
  if (cacheRef !== state.tests) {
    cacheRef = state.tests;
    cacheVal = analyzeAll(Object.values(state.tests));
  }
  return cacheVal;
}
export const useAnalyses = () => (useStore((s) => s.tests), getAnalyses());

// ---------- api ----------

export async function api(path, body) {
  const opt = body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const r = await fetch(path, { credentials: 'same-origin', ...opt });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Request failed (${r.status})`), { status: r.status });
  return j;
}

// ---------- toast ----------

let toastTimer;
export function toast(msg, tone = 'info') {
  state.toast = { msg, tone, id: Date.now() };
  emit();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = null; emit(); }, 3500);
}

// ---------- init ----------

export function applyTheme(theme) {
  const root = document.documentElement;
  root.classList.toggle('light', theme === 'light');
  root.classList.toggle('dark', theme === 'dark');
  try { localStorage.setItem('attrack-theme', JSON.stringify(theme === 'system' ? null : theme)); } catch {}
}

export async function init() {
  const [tests, settings, ranks, session, m, presets] = await Promise.all(['tests', 'settings', 'ranks', 'session', 'meta', 'presets'].map((k) => db.get(k).catch(() => null)));
  if (presets) state.presets = presets;
  if (tests) state.tests = tests;
  if (settings) state.settings = { ...state.settings, ...settings };
  if (ranks) state.ranks = ranks;
  if (m) meta = { ...meta, ...m };
  if (session) {
    // a reload or closed tab pauses the test; the time it was closed is not counted
    if (!session.paused) { session.paused = true; session.events.push([session.elapsed, session.questions[session.cur].n, 'p']); }
    state.session = session;
  }
  applyTheme(state.settings.theme);
  state.ready = true;
  emit();
  try {
    const { user, features } = await api('/api/me');
    if (features) state.features = features;
    if (user) setUser(user); else { state.sync = { status: 'off' }; emit(); }
  } catch (e) {
    state.sync = { status: e.status === 401 ? 'off' : 'offline' };
    emit();
  }
  addEventListener('online', () => scheduleSync(300));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && scheduleSync(300));
}

// ---------- local writes ----------

const saveMeta = () => db.set('meta', meta);
function markDirty(id) {
  meta.dirty[id] = 1;
  saveMeta();
  scheduleSync();
}

function putTests(tests) {
  state.tests = tests;
  db.set('tests', tests);
  emit();
}

export function saveTest(test) {
  const t = { ...test, updatedAt: Date.now() };
  putTests({ ...state.tests, [t.id]: t });
  markDirty(t.id);
  return t;
}

// a test's PDF and snapshot images live only in this browser
const dropBlobs = (id) => { db.del(`pdf:${id}`).catch(() => {}); db.delPrefix(`snap:${id}:`).catch(() => {}); };

export async function storageInfo() {
  const all = await db.keys();
  const est = await navigator.storage?.estimate?.().catch(() => null);
  return { pdfs: all.filter((k) => String(k).startsWith('pdf:')).length, used: est?.usage || 0 };
}
export const clearPdfs = () => db.delPrefix('pdf:');

export function deleteTest(id) {
  dropBlobs(id);
  if (meta.snapDirty) delete meta.snapDirty[id];
  putTests({ ...state.tests, [id]: { id, deleted: true, updatedAt: Date.now() } });
  markDirty(id);
}

export function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch, updatedAt: Date.now() };
  db.set('settings', state.settings);
  if ('theme' in patch) applyTheme(patch.theme);
  emit();
  markDirty('settings');
}

export function setRanks(exam, points) {
  state.ranks = { data: { ...state.ranks.data, [exam]: points }, updatedAt: Date.now() };
  db.set('ranks', state.ranks);
  emit();
  markDirty('ranks');
}

export function savePresets(list) {
  state.presets = { list, updatedAt: Date.now() };
  db.set('presets', state.presets);
  emit();
  markDirty('presets');
}

let sessionTimer;
export function setSession(s, now = false) {
  state.session = s ? { ...s } : null;
  emit();
  clearTimeout(sessionTimer);
  const write = () => (state.session ? db.set('session', state.session) : db.del('session'));
  if (now || !s) write(); else sessionTimer = setTimeout(write, 800);
}

export function importBackup(data) {
  const list = Array.isArray(data?.tests) ? data.tests : [];
  const next = { ...state.tests };
  let n = 0;
  for (const t of list) {
    if (!t?.id || !Array.isArray(t.questions)) continue;
    if (!next[t.id] || (t.updatedAt || 0) > (next[t.id].updatedAt || 0)) { next[t.id] = { ...t, updatedAt: Date.now() }; meta.dirty[t.id] = 1; n++; }
  }
  putTests(next);
  if (data.ranks?.data) for (const [k, v] of Object.entries(data.ranks.data)) if (Array.isArray(v)) setRanks(k, v);
  saveMeta();
  scheduleSync();
  return n;
}

export const backup = () => ({ app: 'attrack', version: 2, exportedAt: new Date().toISOString(), tests: Object.values(state.tests).filter((t) => !t.deleted), ranks: state.ranks });

export async function wipeLocal() {
  await db.clear();
  location.reload();
}

// ---------- auth ----------

function setUser(user) {
  state.user = user;
  if (user && meta.userId !== user.id) {
    // new account on this device: upload everything local, pull everything remote
    meta = {
      cursor: 0, userId: user.id,
      dirty: Object.fromEntries([...Object.keys(state.tests), 'settings', 'ranks', 'presets'].map((k) => [k, 1])),
      snapDirty: Object.fromEntries(Object.values(state.tests).filter((t) => t.snaps && !t.deleted).map((t) => [t.id, 1])),
    };
    saveMeta();
  }
  emit();
  if (user) syncNow();
}

export async function signIn(mode, form) {
  const { user } = await api(`/api/auth/${mode}`, form);
  setUser(user);
  if (!state.settings.name && user.name) updateSettings({ name: user.name });
}

export async function signOut() {
  await api('/api/auth/logout', {}).catch(() => {});
  state.user = null;
  state.sync = { status: 'off' };
  meta = { cursor: 0, dirty: {}, userId: null, snapDirty: {} };
  saveMeta();
  emit();
}

export async function deleteAccount(password) {
  await api('/api/account/delete', { password });
  await signOut();
}

// ---------- question images ----------
// The device that drew the boxes uploads them. Other devices download on demand (see SnapImage).

export function markSnapsDirty(id) {
  (meta.snapDirty ||= {})[id] = 1;
  saveMeta();
  scheduleSync(300);
}
export const snapsPending = (id) => !!meta.snapDirty?.[id];

let uploading = null;
export const uploadSnaps = () => (uploading ||= doUpload().finally(() => { uploading = null; }));
async function doUpload() {
  if (!state.user || !state.features.cloudImages) return; // images stay on this device
  for (const id of Object.keys(meta.snapDirty || {})) {
    const t = state.tests[id];
    const list = t && !t.deleted && t.snaps ? Object.entries(t.snaps).flatMap(([n, parts]) => parts.map((_, i) => [n, i])) : [];
    // only upload copies that match the test's current snapshot version
    const blobs = (await Promise.all(list.map(([n, i]) => db.get(`snap:${id}:${n}:${i}`)))).map((e) => (e?.v === t.snapsAt ? e.blob : null));
    if (!blobs.some(Boolean)) { delete meta.snapDirty[id]; continue; } // images live on another device
    await api(`/api/snap/${id}/clear`, {});
    for (const [k, [n, i]] of list.entries()) {
      if (!blobs[k]) continue;
      const r = await fetch(`/api/snap/${id}/${n}/${i}`, { method: 'PUT', headers: { 'content-type': 'image/webp' }, body: blobs[k], credentials: 'same-origin' });
      if (!r.ok) throw Object.assign(new Error('Image upload failed'), { status: r.status });
    }
    delete meta.snapDirty[id];
    await saveMeta();
  }
}

// ---------- sync ----------

function recordFor(id) {
  if (id === 'settings') return state.settings.updatedAt ? { id, kind: 'settings', updatedAt: state.settings.updatedAt, data: state.settings } : null;
  if (id === 'presets') return state.presets.updatedAt ? { id, kind: 'presets', updatedAt: state.presets.updatedAt, data: state.presets } : null;
  if (id === 'ranks') return state.ranks.updatedAt ? { id, kind: 'ranks', updatedAt: state.ranks.updatedAt, data: state.ranks } : null;
  const t = state.tests[id];
  if (!t) return null;
  return t.deleted ? { id, kind: 'test', updatedAt: t.updatedAt, deleted: true } : { id, kind: 'test', updatedAt: t.updatedAt, data: t };
}

function applyRemote(changes) {
  let tests = null;
  for (const c of changes) {
    if (c.kind === 'settings' && c.data && c.updatedAt > state.settings.updatedAt) {
      state.settings = { ...state.settings, ...c.data, updatedAt: c.updatedAt };
      db.set('settings', state.settings);
      applyTheme(state.settings.theme);
    } else if (c.kind === 'presets' && c.data && c.updatedAt > state.presets.updatedAt) {
      state.presets = { list: Array.isArray(c.data.list) ? c.data.list : [], updatedAt: c.updatedAt };
      db.set('presets', state.presets);
    } else if (c.kind === 'ranks' && c.data && c.updatedAt > state.ranks.updatedAt) {
      state.ranks = { ...c.data, updatedAt: c.updatedAt };
      db.set('ranks', state.ranks);
    } else if (c.kind === 'test') {
      const local = (tests || state.tests)[c.id];
      if (local && local.updatedAt >= c.updatedAt) continue;
      tests ??= { ...state.tests };
      if (c.deleted) dropBlobs(c.id);
      tests[c.id] = c.deleted ? { id: c.id, deleted: true, updatedAt: c.updatedAt } : { ...c.data, updatedAt: c.updatedAt };
    }
  }
  if (tests) putTests(tests); else emit();
}

const setSync = (s) => { state.sync = { ...state.sync, ...s }; emit(); };
let syncing = false, again = false, syncTimer;
export function scheduleSync(ms = 1500) {
  if (!state.user) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, ms);
}

export async function syncNow() {
  if (!state.user) return;
  if (!navigator.onLine) return setSync({ status: 'offline' });
  if (syncing) { again = true; return; }
  syncing = true;
  setSync({ status: 'syncing', error: null });
  try {
    for (let loop = 0; loop < 50; loop++) {
      const batch = [];
      let size = 0;
      for (const id of Object.keys(meta.dirty)) {
        const rec = recordFor(id);
        if (!rec) { delete meta.dirty[id]; continue; }
        const s = JSON.stringify(rec).length;
        if (batch.length && (size + s > 1_500_000 || batch.length >= 100)) break;
        batch.push(rec);
        size += s;
      }
      const res = await api('/api/sync', { since: meta.cursor, changes: batch });
      for (const r of batch) if (recordFor(r.id)?.updatedAt === r.updatedAt) delete meta.dirty[r.id];
      applyRemote(res.changes);
      meta.cursor = res.cursor;
      await saveMeta();
      if (!res.more && !Object.keys(meta.dirty).length) break;
    }
    await uploadSnaps();
    setSync({ status: 'ok', last: Date.now() });
  } catch (e) {
    if (e.status === 401) state.user = null;
    setSync({ status: navigator.onLine ? 'error' : 'offline', error: e.message });
  } finally {
    syncing = false;
    if (again) { again = false; scheduleSync(500); }
  }
}
