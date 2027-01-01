'use strict';
const { newDb } = require('pg-mem');
const crypto = require('crypto');

async function main(){
  const db = newDb({ autoCreateForeignKeyIndices: true });
  db.public.registerFunction({ name: 'gen_random_uuid', returns: 'uuid', implementation: () => crypto.randomUUID(), impure: true });
  db.public.registerFunction({ name: 'now', returns: 'timestamptz', implementation: () => new Date(), impure: true });
  const pg = db.adapters.createPg();
  require.cache[require.resolve('pg')] = { id: require.resolve('pg'), filename: require.resolve('pg'), loaded: true, exports: pg };

  process.env.ADMIN_PASSWORD = 'test-admin-pass';
  const mod = require('./index.js');
  await mod.initDb();
  const seeded = await mod.seedContent();
  console.log('seed:', seeded);

  const server = mod.app.listen(0);
  await new Promise(r => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  const call = async (method, path, body, headers) => {
    const res = await fetch(base + path, {
      method,
      headers: Object.assign({ 'content-type': 'application/json' }, headers || {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch (e) {}
    return { status: res.status, json };
  };
  const ok = (cond, label, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); if (!cond) process.exitCode = 1; };

  const A = 'device-aaaa-1111', B = 'device-bbbb-2222';

  // 1. signup without consent -> refused
  let r = await call('POST', '/api/signup', { email: 'p1@test.com', password: 'secret123', name: 'يوسف', device_id: A,
    guardian_name: 'محمود', guardian_phone: '01012345678', consent: false });
  ok(r.status === 400 && r.json.error === 'guardian_consent_required', 'signup refused without guardian consent', r.json);

  // 2. signup with consent
  r = await call('POST', '/api/signup', { email: 'p1@test.com', password: 'secret123', name: 'يوسف', device_id: A,
    device_label: 'iPhone', guardian_name: 'محمود', guardian_phone: '01012345678', consent: true, consent_version: 'v1-2027-01' });
  ok(r.status === 200 && r.json.account.state === 'pending', 'signup with consent -> pending', r.json.account && r.json.account.state);
  const token1 = r.json.token;
  ok(r.json.account.guardian_name === 'محمود' && !!r.json.account.consent_at, 'guardian stored on account', r.json.account.guardian_name);

  // 3. content blocked before activation
  r = await call('GET', '/api/content', null, { authorization: 'Bearer ' + token1, 'x-device-id': A });
  ok(r.status === 402 && r.json.error === 'subscription_pending', 'content blocked before paying', r.json);

  // 4. admin creates a code and the account activates
  r = await call('POST', '/api/admin/login', { password: 'test-admin-pass' });
  const adminToken = r.json.token;
  r = await call('POST', '/api/admin/codes', { days: 180, count: 1, note: 'customer 1' }, { authorization: 'Bearer ' + adminToken });
  const code = r.json.codes[0].code;
  ok(!!code, 'admin issued a code', code);
  r = await call('POST', '/api/activate', { code }, { authorization: 'Bearer ' + token1, 'x-device-id': A });
  ok(r.status === 200 && r.json.account.state === 'active', 'activation makes account active', r.json.account && r.json.account.state);

  // 5. content now served
  r = await call('GET', '/api/content', null, { authorization: 'Bearer ' + token1, 'x-device-id': A });
  ok(r.status === 200 && Array.isArray(r.json.questions) && r.json.questions.length > 400, 'content served after activation', r.status + ' q=' + (r.json.questions ? r.json.questions.length : '-'));

  // 6. same code cannot be reused
  r = await call('POST', '/api/signup', { email: 'p2@test.com', password: 'secret123', name: 'سارة', device_id: B, guardian_name: 'أحمد', guardian_phone: '01111111111', consent: true });
  const token2 = r.json.token;
  r = await call('POST', '/api/activate', { code }, { authorization: 'Bearer ' + token2, 'x-device-id': B });
  ok(r.status === 409 && r.json.error === 'code_used', 'code cannot be reused', r.json);

  // 7. second device blocked for account 1
  r = await call('POST', '/api/login', { email: 'p1@test.com', password: 'secret123', device_id: B, device_label: 'Android' });
  ok(r.status === 403 && r.json.error === 'device_mismatch', 'login from a second device is refused', r.json);

  // 8. old session from a different device header is refused too
  r = await call('GET', '/api/content', null, { authorization: 'Bearer ' + token1, 'x-device-id': B });
  ok(r.status === 403 && r.json.error === 'device_mismatch', 'copied token does not work on another device', r.json);

  // 9. admin resets the device -> new phone can log in, old token revoked
  const overview = await call('GET', '/api/admin/overview', null, { authorization: 'Bearer ' + adminToken });
  const acc1 = overview.json.accounts.find(a => a.email === 'p1@test.com');
  r = await call('POST', '/api/admin/accounts/' + acc1.id + '/reset-device', {}, { authorization: 'Bearer ' + adminToken });
  ok(r.status === 200, 'admin reset device', r.json);
  r = await call('GET', '/api/content', null, { authorization: 'Bearer ' + token1, 'x-device-id': A });
  ok(r.status === 401, 'old session revoked after device reset', r.json);
  r = await call('POST', '/api/login', { email: 'p1@test.com', password: 'secret123', device_id: B, device_label: 'Android' });
  ok(r.status === 200, 'login works on the new device after reset', r.json.account && r.json.account.device_label);
  const token1b = r.json.token;
  r = await call('GET', '/api/content', null, { authorization: 'Bearer ' + token1b, 'x-device-id': B });
  ok(r.status === 200, 'content works on the new device', r.status);

  // 10. suspension cuts access
  r = await call('POST', '/api/admin/accounts/' + acc1.id + '/status', { status: 'suspended' }, { authorization: 'Bearer ' + adminToken });
  r = await call('GET', '/api/content', null, { authorization: 'Bearer ' + token1b, 'x-device-id': B });
  ok(r.status === 401 || r.status === 403, 'suspended account loses access', r.json);

  // 11. demo works without an account and is limited
  r = await call('GET', '/api/demo');
  ok(r.status === 200 && r.json.demo === true && r.json.questions.length < 40, 'demo open, limited questions', r.json.questions && r.json.questions.length);

  // 12. expiry
  await mod.app; // noop
  server.close();
  console.log('done');
}
main().catch(e => { console.error('TEST ERROR', e); process.exit(1); });
