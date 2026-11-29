// Attrack API. Static files are served by Workers Assets; only /api/* reaches this code.

const SESSION_DAYS = 30;
const KINDS = new Set(['test', 'settings', 'ranks', 'presets']);
const MAX_BODY = 2_000_000;
const MAX_RECORD = 600_000;
const PULL_LIMIT = 300;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/r/')) return sharePage(req, env, url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      if (req.method !== 'GET' && !sameOrigin(req, url)) return err(403, 'Cross-site request blocked');
      const route = `${req.method} ${url.pathname}`;
      // question images need the optional R2 bucket; without it these routes simply say no
      if (!env.SNAPS && /^\/api\/(snap|share\/[a-f0-9]{32}\/snap)\//.test(url.pathname)) return err(404, 'Cloud images are turned off');
      const sn = url.pathname.match(/^\/api\/snap\/([\w-]{1,100})\/(\d{1,3})\/([01])$/);
      if (sn && req.method === 'PUT') return await withUser(req, env, (u) => putSnap(req, env, u, sn));
      if (sn && req.method === 'GET') return await withUser(req, env, (u) => snapResponse(env, `u/${u.id}/${sn[1]}/${sn[2]}-${sn[3]}.webp`, 'private, max-age=86400'));
      const sc = url.pathname.match(/^\/api\/snap\/([\w-]{1,100})\/clear$/);
      if (sc && req.method === 'POST') return await withUser(req, env, async (u) => { await deletePrefix(env, `u/${u.id}/${sc[1]}/`); return json({ ok: true }); });
      const ss = url.pathname.match(/^\/api\/share\/([a-f0-9]{32})\/snap\/(\d{1,3})\/([01])$/);
      if (ss && req.method === 'GET') return await shareSnap(env, ss);
      const sm = url.pathname.match(/^\/api\/shares?\/([a-f0-9]{32})(\/revoke)?$/);
      if (sm && req.method === 'GET' && !sm[2]) return await getShare(env, sm[1]);
      if (sm && req.method === 'POST' && sm[2]) return await withUser(req, env, (u) => revokeShare(env, u, sm[1]));
      switch (route) {
        case 'POST /api/auth/signup': return await signup(req, env);
        case 'POST /api/auth/login': return await login(req, env);
        case 'POST /api/auth/logout': return await logout(req, env);
        case 'GET /api/me': return await me(req, env);
        case 'POST /api/sync': return await withUser(req, env, (u) => sync(req, env, u));
        case 'POST /api/coach': return await withUser(req, env, (u) => coach(req, env, u));
        case 'POST /api/shares': return await withUser(req, env, (u) => createShare(req, env, u));
        case 'GET /api/shares': return await withUser(req, env, (u) => listShares(env, u));
        case 'POST /api/account/delete': return await withUser(req, env, (u) => deleteAccount(req, env, u));
        default: return err(404, 'Not found');
      }
    } catch (e) {
      if (e instanceof HttpError) return err(e.status, e.message);
      console.error(e);
      return err(500, 'Server error');
    }
  },
};

// ---------- helpers ----------

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
const err = (status, message) => json({ error: message }, status);

function sameOrigin(req, url) {
  const origin = req.headers.get('origin');
  if (origin) return origin === url.origin;
  return req.headers.get('sec-fetch-site') !== 'cross-site';
}

async function body(req) {
  if (!(req.headers.get('content-type') || '').includes('application/json')) throw new HttpError(415, 'Expected JSON');
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) throw new HttpError(413, 'Request too large');
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'Request too large');
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'Invalid JSON'); }
}

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  // 100k is the Workers runtime maximum for PBKDF2
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, key, 256));
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const cookie = (token, maxAge) =>
  `sid=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;

function getSid(req) {
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)sid=([a-f0-9]{64})/);
  return m ? m[1] : null;
}

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name });

async function me(req, env) {
  const features = { cloudImages: !!env.SNAPS };
  const res = await withUser(req, env, (u) => json({ user: publicUser(u), features }));
  return res.status === 401 ? json({ user: null, features }) : res;
}

async function withUser(req, env, fn) {
  const sid = getSid(req);
  if (!sid) return err(401, 'Not signed in');
  const u = await env.DB.prepare(
    'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?'
  ).bind(await sha256(sid), Date.now()).first();
  if (!u) return err(401, 'Session expired');
  return fn(u);
}

async function startSession(env, userId) {
  const token = randomHex(32);
  const exp = Date.now() + SESSION_DAYS * 864e5;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at < ?').bind(userId, Date.now()),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, exp),
  ]);
  return cookie(token, SESSION_DAYS * 86400);
}

const cleanEmail = (e) => String(e || '').trim().toLowerCase();
const validEmail = (e) => e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// ---------- auth ----------

async function signup(req, env) {
  const { email: rawEmail, password, name } = await body(req);
  const email = cleanEmail(rawEmail);
  if (!validEmail(email)) throw new HttpError(400, 'Enter a valid email');
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) throw new HttpError(400, 'Password must be at least 8 characters');
  const exists = await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first();
  if (exists) throw new HttpError(409, 'An account with this email already exists');
  const id = crypto.randomUUID();
  const salt = randomHex(16);
  await env.DB.prepare('INSERT INTO users (id, email, name, pass_hash, salt, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, email, String(name || '').slice(0, 60), await hashPassword(password, salt), salt, Date.now()).run();
  const user = { id, email, name: String(name || '').slice(0, 60) };
  return json({ user }, 201, { 'set-cookie': await startSession(env, id) });
}

async function login(req, env) {
  const { email: rawEmail, password } = await body(req);
  const email = cleanEmail(rawEmail);
  const now = Date.now();
  const fail = await env.DB.prepare('SELECT count, window_start FROM login_fail WHERE email = ?').bind(email).first();
  if (fail && fail.count >= 8 && now - fail.window_start < 15 * 60e3) throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  const ok = u && typeof password === 'string' && safeEqual(await hashPassword(password, u.salt), u.pass_hash);
  if (!ok) {
    const reset = !fail || now - fail.window_start >= 15 * 60e3;
    await env.DB.prepare(
      'INSERT INTO login_fail (email, count, window_start) VALUES (?, 1, ?) ON CONFLICT(email) DO UPDATE SET count = CASE WHEN ? THEN 1 ELSE count + 1 END, window_start = CASE WHEN ? THEN excluded.window_start ELSE window_start END'
    ).bind(email, now, reset ? 1 : 0, reset ? 1 : 0).run();
    throw new HttpError(401, 'Wrong email or password');
  }
  await env.DB.prepare('DELETE FROM login_fail WHERE email = ?').bind(email).run();
  return json({ user: publicUser(u) }, 200, { 'set-cookie': await startSession(env, u.id) });
}

async function logout(req, env) {
  const sid = getSid(req);
  if (sid) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(sid)).run();
  return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
}

async function deleteAccount(req, env, u) {
  const { password } = await body(req);
  if (typeof password !== 'string' || !safeEqual(await hashPassword(password, u.salt), u.pass_hash)) throw new HttpError(401, 'Wrong password');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM records WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM coach_usage WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM shares WHERE user_id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id),
  ]);
  await deletePrefix(env, `u/${u.id}/`);
  return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
}

// ---------- sync ----------
// Client sends local changes and its cursor. Server stores them (newest updated_at wins)
// and returns everything changed since the cursor.

async function sync(req, env, u) {
  const { since = 0, changes = [] } = await body(req);
  if (!Array.isArray(changes) || changes.length > 100) throw new HttpError(400, 'Send at most 100 changes per request');
  const base = Date.now() * 1000;
  const stmts = [];
  changes.forEach((c, i) => {
    if (typeof c?.id !== 'string' || c.id.length > 100 || !KINDS.has(c.kind) || !Number.isFinite(c.updatedAt)) throw new HttpError(400, 'Bad change record');
    const data = c.deleted ? null : JSON.stringify(c.data ?? null);
    if (data && data.length > MAX_RECORD) throw new HttpError(413, `Record ${c.id} is too large`);
    stmts.push(env.DB.prepare(
      `INSERT INTO records (user_id, id, kind, data, updated_at, deleted, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET kind = excluded.kind, data = excluded.data, updated_at = excluded.updated_at,
         deleted = excluded.deleted, synced_at = excluded.synced_at
       WHERE excluded.updated_at >= records.updated_at`
    ).bind(u.id, c.id, c.kind, data, Math.floor(c.updatedAt), c.deleted ? 1 : 0, base + i));
  });
  // deleting a test also kills its share links
  for (const c of changes) if (c.deleted && c.kind === 'test') stmts.push(env.DB.prepare('UPDATE shares SET revoked = 1 WHERE user_id = ? AND test_id = ?').bind(u.id, c.id));
  if (stmts.length) await env.DB.batch(stmts);
  for (const c of changes) if (c.deleted && c.kind === 'test') await deletePrefix(env, `u/${u.id}/${c.id}/`);

  const { results } = await env.DB.prepare(
    'SELECT id, kind, data, updated_at, deleted, synced_at FROM records WHERE user_id = ? AND synced_at > ? ORDER BY synced_at LIMIT ?'
  ).bind(u.id, Number(since) || 0, PULL_LIMIT + 1).all();
  const more = results.length > PULL_LIMIT;
  const rows = results.slice(0, PULL_LIMIT);
  return json({
    cursor: rows.length ? rows[rows.length - 1].synced_at : Number(since) || 0,
    more,
    changes: rows.map((r) => ({ id: r.id, kind: r.kind, updatedAt: r.updated_at, deleted: !!r.deleted, data: r.data ? JSON.parse(r.data) : null })),
  });
}

// ---------- AI coach ----------

const COACH_SYSTEM = `You are Attrack's exam coach. You read structured data about how a student took their mock tests and give blunt, specific, practical advice.
Rules: quote the student's own numbers; never invent data that is not in the input; no generic study tips; no motivational filler; use short paragraphs and simple "- " bullet lists; plain text only, no markdown headings or bold; under 350 words.
"tukka" means a guess. "dq" is decision quality out of 100. A "collapse" means attempts dropped sharply after a run of hard questions. "timeSinks" are questions that took far longer than usual and earned nothing.`;

async function coach(req, env, u) {
  const { summary, question } = await body(req);
  if (!summary || typeof summary !== 'object') throw new HttpError(400, 'Missing test summary');
  const data = JSON.stringify(summary);
  if (data.length > 20_000) throw new HttpError(413, 'Summary too large');
  const q = typeof question === 'string' ? question.slice(0, 500).trim() : '';

  const limit = Number(env.COACH_DAILY_LIMIT || 15);
  const day = new Date().toISOString().slice(0, 10);
  const row = await env.DB.prepare(
    'INSERT INTO coach_usage (user_id, day, count) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1 RETURNING count'
  ).bind(u.id, day).first();
  if (row.count > limit) throw new HttpError(429, `Daily coach limit reached (${limit}). It resets at midnight UTC.`);

  const task = q
    ? `My question: ${q}\nAnswer it using my data.`
    : 'Find the 2-3 patterns costing me the most marks, say whether my confidence matches reality, then give exactly 3 rules for my next test.';
  const out = await env.AI.run(env.AI_MODEL, {
    messages: [
      { role: 'system', content: COACH_SYSTEM },
      { role: 'user', content: `${task}\n\nMy data:\n${data}` },
    ],
    max_tokens: 800,
    temperature: 0.4,
  });
  const text = typeof out === 'string' ? out : out?.response ?? out?.choices?.[0]?.message?.content ?? '';
  if (!text) throw new HttpError(502, 'The coach returned nothing. Try again.');
  return json({ text: text.trim(), remaining: Math.max(0, limit - row.count) });
}

// ---------- share links ----------

const SHARE_LIMIT_PER_DAY = 30;
const MAX_SHARE = 300_000;

async function createShare(req, env, u) {
  const { testId, report, showName, days, withSnaps } = await body(req);
  if (typeof testId !== 'string' || testId.length > 100 || !report || typeof report !== 'object') throw new HttpError(400, 'Missing report');
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM shares WHERE user_id = ? AND created_at > ?').bind(u.id, Date.now() - 864e5).first();
  if (n >= SHARE_LIMIT_PER_DAY) throw new HttpError(429, `You can create ${SHARE_LIMIT_PER_DAY} links a day. Try again tomorrow.`);
  const clean = { ...report, sharedBy: showName && u.name ? u.name : null };
  delete clean.key; delete clean.email;
  const data = JSON.stringify(clean);
  if (data.length > MAX_SHARE) throw new HttpError(413, 'Report too large to share');
  const id = randomHex(16);
  const now = Date.now();
  const exp = [7, 30].includes(days) ? now + days * 864e5 : null;
  const title = String(report.title || report.exam || 'Mock test').slice(0, 80);
  await env.DB.prepare('INSERT INTO shares (id, user_id, test_id, title, data, show_name, with_snaps, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, u.id, testId, title, data, showName ? 1 : 0, withSnaps ? 1 : 0, now, exp).run();
  return json({ id, url: `${new URL(req.url).origin}/r/${id}`, expiresAt: exp }, 201);
}

async function listShares(env, u) {
  const { results } = await env.DB.prepare(
    'SELECT id, test_id, title, created_at, expires_at FROM shares WHERE user_id = ? AND revoked = 0 AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC LIMIT 100'
  ).bind(u.id, Date.now()).all();
  return json({ shares: results });
}

async function revokeShare(env, u, id) {
  await env.DB.prepare('UPDATE shares SET revoked = 1 WHERE id = ? AND user_id = ?').bind(id, u.id).run();
  return json({ ok: true });
}

const liveShare = (env, id) =>
  env.DB.prepare('SELECT data, created_at, expires_at FROM shares WHERE id = ? AND revoked = 0 AND (expires_at IS NULL OR expires_at > ?)').bind(id, Date.now()).first();

async function getShare(env, id) {
  const row = await liveShare(env, id);
  if (!row) return err(404, 'This link is no longer available');
  return new Response(JSON.stringify({ report: JSON.parse(row.data), createdAt: row.created_at, expiresAt: row.expires_at }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });
}

// Serves the app for /r/<id>, with link-preview tags filled in for WhatsApp, Telegram and friends.
async function sharePage(req, env, url) {
  const page = await env.ASSETS.fetch(new Request(new URL('/', url), req));
  const id = (url.pathname.match(/^\/r\/([a-f0-9]{32})$/) || [])[1];
  const row = id ? await liveShare(env, id).catch(() => null) : null;
  let title = 'Attrack report', desc = 'This link is no longer available.';
  if (row) {
    const r = JSON.parse(row.data);
    title = `${r.title || r.exam} · ${r.score}/${r.maxScore}`;
    desc = `Accuracy ${r.accuracy ?? '—'}% · Decision quality ${r.decisionQuality} · ${r.n} questions. Shared from Attrack.`;
  }
  const meta = (el, attrs) => el.append(`<meta ${Object.entries(attrs).map(([k, v]) => `${k}="${v.replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c])}"`).join(' ')}>`, { html: true });
  const res = new HTMLRewriter()
    .on('title', { element: (el) => el.setInnerContent(title) })
    .on('head', { element: (el) => {
      meta(el, { property: 'og:title', content: title });
      meta(el, { property: 'og:description', content: desc });
      meta(el, { property: 'og:type', content: 'website' });
      meta(el, { name: 'twitter:card', content: 'summary' });
      meta(el, { name: 'robots', content: 'noindex' });
    } })
    .transform(page);
  const headers = new Headers(res.headers);
  headers.set('x-robots-tag', 'noindex');
  headers.set('cache-control', 'no-store');
  return new Response(res.body, { status: row ? 200 : 404, headers });
}

// ---------- question images (R2, private) ----------
// Key: u/<userId>/<testId>/<n>-<part>.webp. Only the owner can read them, or anyone holding a share link made with images on.

const MAX_SNAP = 400_000;

async function putSnap(req, env, u, [, testId, n, i]) {
  if ((req.headers.get('content-type') || '') !== 'image/webp') throw new HttpError(415, 'Images must be WebP');
  if (+n < 1 || +n > 400) throw new HttpError(400, 'Bad question number');
  const buf = await req.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > MAX_SNAP) throw new HttpError(413, 'Image too large');
  await env.SNAPS.put(`u/${u.id}/${testId}/${+n}-${i}.webp`, buf, { httpMetadata: { contentType: 'image/webp' } });
  return json({ ok: true });
}

async function snapResponse(env, key, cache) {
  const obj = await env.SNAPS.get(key);
  if (!obj) return err(404, 'No image');
  return new Response(obj.body, { headers: { 'content-type': 'image/webp', 'cache-control': cache, 'x-robots-tag': 'noindex' } });
}

async function shareSnap(env, [, id, n, i]) {
  const row = await env.DB.prepare(
    'SELECT user_id, test_id FROM shares WHERE id = ? AND revoked = 0 AND with_snaps = 1 AND (expires_at IS NULL OR expires_at > ?)'
  ).bind(id, Date.now()).first();
  if (!row) return err(404, 'No image');
  return snapResponse(env, `u/${row.user_id}/${row.test_id}/${+n}-${i}.webp`, 'public, max-age=300');
}

async function deletePrefix(env, prefix) {
  if (!env.SNAPS) return;
  let cursor;
  do {
    const list = await env.SNAPS.list({ prefix, cursor });
    if (list.objects.length) await env.SNAPS.delete(list.objects.map((o) => o.key));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
}
