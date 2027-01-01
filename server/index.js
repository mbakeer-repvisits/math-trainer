'use strict';
/* Math Trainer — accounts, subscriptions, activation codes, device binding.
   Storage: Postgres (Neon). Content: the question bank, served only to active accounts. */
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const PORT = process.env.PORT || 8080;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'change-me-admin';
const CONTENT_PATH = process.env.CONTENT_PATH || (fs.existsSync(path.join(__dirname, 'content.js'))
  ? path.join(__dirname, 'content.js')
  : path.join(__dirname, '..', 'questions.js'));
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || '*';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('sslmode')
    ? { rejectUnauthorized: false }
    : (process.env.PGSSL === '1' ? { rejectUnauthorized: false } : false),
});

const q = (text, params) => pool.query(text, params);

/* ---------- schema ---------- */
async function initDb() {
  await q(`
    create table if not exists accounts(
      id uuid primary key default gen_random_uuid(),
      email text unique not null,
      pass_hash text not null,
      name text,
      status text not null default 'pending',
      plan text,
      expires_at timestamptz,
      device_id text,
      device_label text,
      guardian_name text,
      guardian_phone text,
      consent_at timestamptz,
      consent_version text,
      created_at timestamptz not null default now(),
      last_login timestamptz
    );
    create table if not exists codes(
      code text primary key,
      days integer not null,
      plan text not null default 'term1',
      note text,
      used_by uuid references accounts(id),
      used_at timestamptz,
      created_at timestamptz not null default now()
    );
    create table if not exists sessions(
      token text primary key,
      account_id uuid not null references accounts(id) on delete cascade,
      device_id text not null,
      revoked boolean not null default false,
      created_at timestamptz not null default now(),
      last_seen timestamptz not null default now()
    );
    create table if not exists admin_sessions(
      token text primary key,
      created_at timestamptz not null default now()
    );
    create table if not exists content(
      id integer primary key,
      payload jsonb not null,
      updated_at timestamptz not null default now()
    );
    create table if not exists audit(
      id bigserial primary key,
      ts timestamptz not null default now(),
      actor text,
      action text,
      detail jsonb
    );
  `);
}

async function seedContent() {
  const { rows } = await q('select count(*)::int as n from content');
  if (rows[0].n > 0) return 'already seeded';
  let raw;
  try { raw = fs.readFileSync(CONTENT_PATH, 'utf8'); } catch (e) { return 'no content file: ' + e.message; }
  const m = raw.match(/window\.DATA\s*=\s*([\s\S]*?);\s*$/);
  if (!m) return 'content file not parseable';
  const data = JSON.parse(m[1]);
  await q('insert into content(id, payload) values(1, $1) on conflict (id) do update set payload=excluded.payload, updated_at=now()', [data]);
  return 'seeded ' + (data.questions || []).length + ' questions';
}

/* ---------- helpers ---------- */
function hashPassword(password, salt) {
  salt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return salt + ':' + hash;
}
function verifyPassword(password, stored) {
  if (!stored || stored.indexOf(':') < 0) return false;
  const salt = stored.split(':')[0];
  const expected = stored.split(':')[1];
  const got = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(got, 'hex'), Buffer.from(expected, 'hex'));
}
const newToken = () => crypto.randomBytes(32).toString('hex');
const normEmail = (e) => String(e || '').trim().toLowerCase();
const deviceOf = (req) => String(req.get('x-device-id') || req.body.device_id || '').trim();

async function audit(actor, action, detail) {
  try { await q('insert into audit(actor, action, detail) values($1,$2,$3)', [actor, action, detail || null]); } catch (e) {}
}

function subscriptionState(acc) {
  if (acc.status === 'suspended') return 'suspended';
  if (acc.status !== 'active') return 'pending';
  if (acc.expires_at && new Date(acc.expires_at).getTime() < Date.now()) return 'expired';
  return 'active';
}

async function auth(req, res, next) {
  try {
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return res.status(401).json({ error: 'no_token' });
    const { rows } = await q('select s.token, s.device_id as session_device, s.revoked, a.* from sessions s join accounts a on a.id = s.account_id where s.token=$1', [token]);
    if (!rows.length) return res.status(401).json({ error: 'bad_token' });
    const acc = rows[0];
    if (acc.revoked) return res.status(401).json({ error: 'revoked_session' });
    const dev = deviceOf(req);
    if (!dev) return res.status(400).json({ error: 'no_device' });
    if (acc.device_id && acc.device_id !== dev) return res.status(403).json({ error: 'device_mismatch' });
    await q('update sessions set last_seen=now() where token=$1', [token]);
    req.account = acc;
    req.token = token;
    next();
  } catch (e) { next(e); }
}

async function adminAuth(req, res, next) {
  try {
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return res.status(401).json({ error: 'no_admin_token' });
    const { rows } = await q('select token from admin_sessions where token=$1', [token]);
    if (!rows.length) return res.status(401).json({ error: 'bad_admin_token' });
    next();
  } catch (e) { next(e); }
}

const app = express();
app.use(express.json({ limit: '256kb' }));
app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', ALLOW_ORIGIN);
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Device-Id');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/healthz', async (req, res) => {
  try { await q('select 1'); res.json({ ok: true, service: 'math-trainer', ts: new Date().toISOString() }); }
  catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* ---------- signup / login ---------- */
app.post('/api/signup', async (req, res, next) => {
  try {
    const email = normEmail(req.body.email);
    const password = String(req.body.password || '');
    const name = String(req.body.name || '').trim().slice(0, 60);
    const guardianName = String(req.body.guardian_name || '').trim().slice(0, 60);
    const guardianPhone = String(req.body.guardian_phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
    const consent = req.body.consent === true || req.body.consent === 'true';
    const device = deviceOf(req);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'bad_email' });
    if (password.length < 6) return res.status(400).json({ error: 'weak_password' });
    if (!device) return res.status(400).json({ error: 'no_device' });
    if (guardianName.length < 3) return res.status(400).json({ error: 'guardian_name_required' });
    if (guardianPhone.replace(/\D/g, '').length < 8) return res.status(400).json({ error: 'guardian_phone_required' });
    if (!consent) return res.status(400).json({ error: 'guardian_consent_required' });
    const exists = await q('select 1 from accounts where email=$1', [email]);
    if (exists.rows.length) return res.status(409).json({ error: 'email_taken' });
    const { rows } = await q(
      `insert into accounts(email, pass_hash, name, status, device_id, device_label,
                            guardian_name, guardian_phone, consent_at, consent_version, last_login)
       values($1,$2,$3,'pending',$4,$5,$6,$7,now(),$8,now()) returning *`,
      [email, hashPassword(password), name, device, String(req.body.device_label || '').slice(0, 60),
       guardianName, guardianPhone, String(req.body.consent_version || 'v1-2027-01').slice(0, 30)]
    );
    const acc = rows[0];
    const token = newToken();
    await q('insert into sessions(token, account_id, device_id) values($1,$2,$3)', [token, acc.id, device]);
    await audit(email, 'signup', { device_label: acc.device_label, guardian: guardianName, consent_version: acc.consent_version });
    res.json({ token, account: publicAccount(acc) });
  } catch (e) { next(e); }
});

app.post('/api/login', async (req, res, next) => {
  try {
    const email = normEmail(req.body.email);
    const password = String(req.body.password || '');
    const device = deviceOf(req);
    if (!device) return res.status(400).json({ error: 'no_device' });
    const { rows } = await q('select * from accounts where email=$1', [email]);
    if (!rows.length || !verifyPassword(password, rows[0].pass_hash)) {
      await audit(email, 'login_failed', null);
      return res.status(401).json({ error: 'bad_credentials' });
    }
    const acc = rows[0];
    if (acc.status === 'suspended') return res.status(403).json({ error: 'suspended' });
    if (!acc.device_id) {
      await q('update accounts set device_id=$2, device_label=$3 where id=$1', [acc.id, device, String(req.body.device_label || '').slice(0, 60)]);
      acc.device_id = device;
    } else if (acc.device_id !== device) {
      await audit(email, 'device_blocked', { tried: device.slice(0, 12) });
      return res.status(403).json({ error: 'device_mismatch', message: 'الحساب مربوط بجهاز تاني. اطلب من الإدارة فصل الجهاز.' });
    }
    const token = newToken();
    await q('insert into sessions(token, account_id, device_id) values($1,$2,$3)', [token, acc.id, device]);
    await q('update accounts set last_login=now() where id=$1', [acc.id]);
    await audit(email, 'login', null);
    res.json({ token, account: publicAccount(acc) });
  } catch (e) { next(e); }
});

app.post('/api/activate', auth, async (req, res, next) => {
  try {
    const code = String(req.body.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: 'no_code' });
    const { rows } = await q('select * from codes where code=$1', [code]);
    if (!rows.length) return res.status(404).json({ error: 'code_not_found' });
    const c = rows[0];
    if (c.used_by) return res.status(409).json({ error: 'code_used' });
    const acc = req.account;
    const base = (acc.expires_at && new Date(acc.expires_at).getTime() > Date.now()) ? new Date(acc.expires_at) : new Date();
    const expires = new Date(base.getTime() + c.days * 86400000);
    await q('update codes set used_by=$1, used_at=now() where code=$2', [acc.id, code]);
    await q("update accounts set status='active', plan=$2, expires_at=$3 where id=$1", [acc.id, c.plan, expires]);
    await audit(acc.email, 'activate', { code, days: c.days });
    res.json({ ok: true, account: publicAccount({ ...acc, status: 'active', plan: c.plan, expires_at: expires }) });
  } catch (e) { next(e); }
});

app.post('/api/me/delete-request', auth, async (req, res, next) => {
  try {
    await audit(req.account.email, 'delete_requested', { account: req.account.id });
    await q('update accounts set status=$2 where id=$1', [req.account.id, 'pending']);
    res.json({ ok: true, message: 'تم تسجيل طلب الحذف، وهيتنفذ من الإدارة.' });
  } catch (e) { next(e); }
});

app.get('/api/me', auth, async (req, res) => {
  res.json({ account: publicAccount(req.account), state: subscriptionState(req.account) });
});

app.get('/api/content', auth, async (req, res, next) => {
  try {
    const state = subscriptionState(req.account);
    if (state !== 'active') return res.status(402).json({ error: 'subscription_' + state });
    const { rows } = await q('select payload from content where id=1');
    if (!rows.length) return res.status(503).json({ error: 'no_content' });
    res.json(rows[0].payload);
  } catch (e) { next(e); }
});

/* ---------- demo (no account) ---------- */
app.get('/api/demo', async (req, res, next) => {
  try {
    const { rows } = await q('select payload from content where id=1');
    if (!rows.length) return res.status(503).json({ error: 'no_content' });
    const data = rows[0].payload;
    const perSubject = 3;
    const seen = {};
    const questions = (data.questions || []).filter((item) => {
      const s = item.s;
      seen[s] = (seen[s] || 0) + 1;
      return seen[s] <= perSubject;
    });
    res.json({ subjects: data.subjects, lessons: {}, units: data.units, questions, demo: true, note: 'نسخة تجريبية: ٣ أسئلة لكل مادة' });
  } catch (e) { next(e); }
});

/* ---------- admin ---------- */
app.post('/api/admin/login', async (req, res) => {
  const pass = String(req.body.password || '');
  if (!pass || pass !== ADMIN_PASSWORD) return res.status(401).json({ error: 'bad_admin_password' });
  const token = newToken();
  await q('insert into admin_sessions(token) values($1)', [token]);
  res.json({ token });
});

app.get('/api/admin/overview', adminAuth, async (req, res, next) => {
  try {
    const accounts = await q(`
      select a.id, a.email, a.name, a.status, a.plan, a.expires_at, a.device_label,
             a.created_at, a.last_login, a.guardian_name, a.guardian_phone, a.consent_at, a.consent_version,
             coalesce(c.codes_used, 0) as codes_used
      from accounts a
      left join (select used_by, count(*)::int as codes_used from codes group by used_by) c on c.used_by = a.id
      order by a.created_at desc limit 500`);
    const codes = await q(`
      select c.code, c.days, c.plan, c.note, c.created_at, c.used_at,
             a.email as used_by_email
      from codes c left join accounts a on a.id = c.used_by
      order by c.created_at desc limit 500`);
    const stats = await q(`
      select
        (select count(*)::int from accounts) as accounts,
        (select count(*)::int from accounts where status='active') as active,
        (select count(*)::int from codes) as codes,
        (select count(*)::int from codes where used_by is null) as codes_unused`);
    res.json({ accounts: accounts.rows, codes: codes.rows, stats: stats.rows[0] });
  } catch (e) { next(e); }
});

app.post('/api/admin/codes', adminAuth, async (req, res, next) => {
  try {
    const days = Math.max(1, Math.min(3650, parseInt(req.body.days, 10) || 180));
    const plan = String(req.body.plan || 'term1').slice(0, 20);
    const count = Math.max(1, Math.min(200, parseInt(req.body.count, 10) || 1));
    const note = String(req.body.note || '').slice(0, 120);
    const made = [];
    for (let i = 0; i < count; i++) {
      const code = 'MATH-' + crypto.randomBytes(3).toString('hex').toUpperCase() + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
      await q('insert into codes(code, days, plan, note) values($1,$2,$3,$4)', [code, days, plan, note]);
      made.push({ code, days, plan, note });
    }
    await audit('admin', 'codes_created', { count, days, plan });
    res.json({ codes: made });
  } catch (e) { next(e); }
});

app.post('/api/admin/accounts/:id/delete', adminAuth, async (req, res, next) => {
  try {
    const id = req.params.id;
    await q('delete from sessions where account_id=$1', [id]);
    await q('update codes set used_by=null, used_at=null where used_by=$1', [id]);
    await q('delete from accounts where id=$1', [id]);
    await audit('admin', 'account_deleted', { account: id });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

app.post('/api/admin/accounts/:id/reset-device', adminAuth, async (req, res, next) => {
  try {
    await q('update accounts set device_id=null, device_label=null where id=$1', [req.params.id]);
    await q('update sessions set revoked=true where account_id=$1', [req.params.id]);
    await audit('admin', 'device_reset', { account: req.params.id });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

app.post('/api/admin/accounts/:id/status', adminAuth, async (req, res, next) => {
  try {
    const status = String(req.body.status || '');
    if (['active', 'suspended', 'pending'].indexOf(status) < 0) return res.status(400).json({ error: 'bad_status' });
    await q('update accounts set status=$2 where id=$1', [req.params.id, status]);
    if (status === 'suspended') await q('update sessions set revoked=true where account_id=$1', [req.params.id]);
    await audit('admin', 'status_change', { account: req.params.id, status });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

app.post('/api/admin/accounts/:id/extend', adminAuth, async (req, res, next) => {
  try {
    const days = Math.max(1, Math.min(3650, parseInt(req.body.days, 10) || 30));
    await q(`update accounts set expires_at = greatest(coalesce(expires_at, now()), now()) + ($2 || ' days')::interval, status='active' where id=$1`, [req.params.id, days]);
    await audit('admin', 'extend', { account: req.params.id, days });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

function publicAccount(a) {
  return {
    id: a.id, email: a.email, name: a.name, status: a.status, plan: a.plan,
    expires_at: a.expires_at, device_label: a.device_label, state: subscriptionState(a),
    guardian_name: a.guardian_name, consent_at: a.consent_at, consent_version: a.consent_version,
  };
}

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'server_error', message: String(err && err.message || err) });
});

async function start() {
  await initDb();
  const seed = await seedContent();
  console.log('db ready;', seed);
  app.listen(PORT, () => console.log('listening on ' + PORT));
}

if (require.main === module) {
  start().catch((e) => { console.error('startup failed', e); process.exit(1); });
}

module.exports = { app, initDb, seedContent, hashPassword, verifyPassword, subscriptionState };
