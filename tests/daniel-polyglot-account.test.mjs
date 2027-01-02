import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleElioCore, CORE_KEYS } from '../src/core/elio/gateway.js';
import { passwordHash } from '../src/core/elio/passwords.js';
import {
  DANIEL_POLYGLOT_STATE_KEYS, danielPolyglotConfig, base32Encode, base32Decode,
  totpCode, totpMatches, cborDecode, derToRawSignature, b64urlEncode,
} from '../src/core/elio/daniel-polyglot.js';
import { normalizeState, mergeStates, ankiTsv, parseAnkiTsv, parseImportText, searchState, defaultState } from '../public/daniel-polyglot/js/store.js';
import { applyRecord } from '../public/daniel-polyglot/js/sync.js';

const hash = await passwordHash('Existing-user-493!');
const ORIGIN = 'https://migration.test';

function fixture(extraEnv = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE ee_users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,blocked INTEGER NOT NULL DEFAULT 0,role TEXT NOT NULL DEFAULT 'user');
    CREATE TABLE ee_state(owner TEXT NOT NULL,key TEXT NOT NULL,value TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(owner,key));
    CREATE TABLE ee_google_identities(google_sub TEXT PRIMARY KEY,user_id TEXT NOT NULL);`);
  db.exec(readFileSync(new URL('../db/elio-core-additive.sql', import.meta.url), 'utf8'));
  for (const [id, email, role] of [['owner', 'owner@example.invalid', 'super_admin'], ['alice', 'alice@example.invalid', 'user']]) {
    db.prepare('INSERT INTO ee_users(id,email,name,password,role) VALUES(?,?,?,?,?)').run(id, email, id, hash, role);
  }
  const env = {
    ELIO_CORE_ENABLED: 'true',
    AI_ENCRYPTION_KEY: 'only-a-long-test-fixture-not-a-live-secret',
    TEST_CORE_DB: async (sql, args = []) => {
      const statement = db.prepare(sql);
      if (/^SELECT/i.test(sql.trim()) || /\bRETURNING\b/i.test(sql)) return { rows: statement.all(...args), changes: 0 };
      const result = statement.run(...args);
      return { rows: [], changes: Number(result.changes) };
    },
    ...extraEnv,
  };
  const call = async (path, method = 'GET', data, session, extraHeaders = {}) => {
    const headers = {
      Origin: ORIGIN,
      ...(data ? { 'Content-Type': 'application/json' } : {}),
      ...(session ? { Cookie: session.cookie, 'X-Elio-User': session.user.id } : {}),
      ...extraHeaders,
    };
    const response = await handleElioCore(new Request(ORIGIN + '/api/core' + path, {
      method, headers, body: data ? JSON.stringify(data) : undefined,
    }), env);
    const payload = await response.json().catch(() => ({}));
    return {
      status: response.status, body: payload, headers: response.headers,
      cookie: response.headers.get('Set-Cookie')?.split(';')[0],
      user: payload.user,
    };
  };
  return { db, env, call, login: (email = 'alice@example.invalid', extra = {}) => call('/auth/login', 'POST', { email, password: 'Existing-user-493!', ...extra }) };
}

test('config exposes honest capabilities and no secrets; security keys are not client-writable', () => {
  const cfg = danielPolyglotConfig({ ELIO_CORE_ENABLED: 'true', DANIEL_EMAIL_WEBHOOK_TOKEN: 'nope-secret' }, new Request(ORIGIN + '/api/daniel-polyglot/config'));
  assert.equal(cfg.version, 2);
  assert.equal(cfg.capabilities.email.configured, false);
  assert.equal(cfg.capabilities.cpu.connected, false);
  assert.equal(cfg.capabilities.queue.connected, false);
  assert.equal(cfg.capabilities.passkey.rpId, 'migration.test');
  assert.equal(JSON.stringify(cfg).includes('nope-secret'), false);
  for (const key of DANIEL_POLYGLOT_STATE_KEYS) assert.equal(CORE_KEYS.has(key), true, key);
  assert.equal(CORE_KEYS.has('daniel_polyglot_security_v1'), false);
  assert.equal(CORE_KEYS.has('daniel_polyglot_admin_v1'), false);
});

test('TOTP matches RFC 6238 vector and base32 round-trips', async () => {
  const secret = new TextEncoder().encode('12345678901234567890');
  assert.equal(await totpCode(secret, 1), '287082'); // T=59s, RFC 6238 SHA-1 94287082
  assert.equal(await totpMatches(secret, '287082', 59000), true);
  assert.equal(await totpMatches(secret, '000000', 59000), false);
  assert.deepEqual(base32Decode(base32Encode(secret)), secret);
});

test('CBOR and DER helpers decode WebAuthn-shaped data', () => {
  // {"fmt":"none"} minimal map
  const bytes = Uint8Array.from([0xa1, 0x63, 0x66, 0x6d, 0x74, 0x64, 0x6e, 0x6f, 0x6e, 0x65]);
  assert.equal(cborDecode(bytes).value.get('fmt'), 'none');
  const der = Uint8Array.from([0x30, 0x06, 0x02, 0x01, 0x01, 0x02, 0x01, 0x02]);
  const raw = derToRawSignature(der);
  assert.equal(raw.length, 64);
  assert.equal(raw[31], 1);
  assert.equal(raw[63], 2);
});

test('magic link and password reset are honest without email, real with webhook transport', async () => {
  const noMail = fixture();
  try {
    const res = await noMail.call('/daniel/auth/magic/request', 'POST', { email: 'alice@example.invalid' });
    assert.equal(res.status, 503);
    assert.equal(res.body.code, 'EMAIL_NOT_CONFIGURED');
  } finally { noMail.db.close(); }

  const sent = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => { sent.push({ url, body: JSON.parse(opts.body) }); return new Response('{}', { status: 200 }); };
  const fx = fixture({ DANIEL_EMAIL_WEBHOOK_URL: 'https://mail.example.invalid/hook' });
  try {
    // Unknown email: generic 200, nothing sent (no enumeration).
    assert.equal((await fx.call('/daniel/auth/magic/request', 'POST', { email: 'ghost@example.invalid' })).status, 200);
    assert.equal(sent.length, 0);
    assert.equal((await fx.call('/daniel/auth/magic/request', 'POST', { email: 'alice@example.invalid' })).status, 200);
    assert.equal(sent.length, 1);
    const token = sent[0].body.link.split('magic=')[1];
    const consumed = await fx.call('/daniel/auth/magic/consume', 'POST', { token });
    assert.equal(consumed.status, 200);
    assert.equal(consumed.user.id, 'alice');
    assert.match(consumed.headers.get('Set-Cookie'), /HttpOnly/);
    assert.equal((await fx.call('/daniel/auth/magic/consume', 'POST', { token })).status, 400); // single use

    await fx.call('/daniel/auth/password/forgot', 'POST', { email: 'alice@example.invalid' });
    const resetToken = sent[1].body.link.split('reset=')[1];
    assert.equal((await fx.call('/daniel/auth/password/reset', 'POST', { token: resetToken, password: 'New-password-493!' })).status, 200);
    assert.equal((await fx.call('/auth/login', 'POST', { email: 'alice@example.invalid', password: 'Existing-user-493!' })).status, 401);
    assert.equal((await fx.call('/auth/login', 'POST', { email: 'alice@example.invalid', password: 'New-password-493!' })).status, 200);
  } finally { globalThis.fetch = originalFetch; fx.db.close(); }
});

test('TOTP enable gates password login; recovery code works once', async () => {
  const fx = fixture();
  try {
    const alice = await fx.login();
    const setup = await fx.call('/daniel/auth/totp/setup', 'POST', {}, alice);
    assert.equal(setup.status, 200);
    const secret = base32Decode(setup.body.secret);
    const code = await totpCode(secret, Math.floor(Date.now() / 30000));
    const enabled = await fx.call('/daniel/auth/totp/enable', 'POST', { code }, alice);
    assert.equal(enabled.status, 200);
    assert.equal(enabled.body.recoveryCodes.length, 8);
    const noCode = await fx.login();
    assert.equal(noCode.status, 401);
    assert.equal(noCode.body.code, 'TOTP_REQUIRED');
    const withCode = await fx.login('alice@example.invalid', { totp: await totpCode(secret, Math.floor(Date.now() / 30000)) });
    assert.equal(withCode.status, 200);
    const recovery = enabled.body.recoveryCodes[0];
    assert.equal((await fx.login('alice@example.invalid', { totp: recovery })).status, 200);
    assert.equal((await fx.login('alice@example.invalid', { totp: recovery })).status, 401);
    const account = await fx.call('/daniel/account', 'GET', undefined, withCode);
    assert.equal(account.body.security.totpEnabled, true);
    assert.equal(account.body.security.recoveryCodesLeft, 7);
    assert.equal(JSON.stringify(account.body).includes(setup.body.secret), false);
  } finally { fx.db.close(); }
});

/* --- WebAuthn fixture: real ES256 keypair, hand-built attestation/assertion --- */
const cborHead = (major, arg) => {
  if (arg < 24) return [(major << 5) | arg];
  if (arg < 256) return [(major << 5) | 24, arg];
  return [(major << 5) | 25, arg >> 8, arg & 255];
};
const cborBytes = bytes => [...cborHead(2, bytes.length), ...bytes];
const cborText = text => { const b = new TextEncoder().encode(text); return [...cborHead(3, b.length), ...b]; };
const cborInt = n => n >= 0 ? cborHead(0, n) : cborHead(1, -1 - n);
function rawToDer(raw) {
  const part = bytes => {
    let b = [...bytes];
    while (b.length > 1 && b[0] === 0) b = b.slice(1);
    if (b[0] & 0x80) b = [0, ...b];
    return [0x02, b.length, ...b];
  };
  const body = [...part(raw.slice(0, 32)), ...part(raw.slice(32))];
  return Uint8Array.from([0x30, body.length, ...body]);
}
async function makePasskeyFixture(fx, session) {
  const options = await fx.call('/daniel/auth/passkey/register/options', 'POST', {}, session);
  assert.equal(options.status, 200);
  const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const fromB64 = v => Uint8Array.from(atob(v.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - v.length % 4) % 4)), c => c.charCodeAt(0));
  const credId = crypto.getRandomValues(new Uint8Array(16));
  const cose = Uint8Array.from([
    ...cborHead(5, 5),
    ...cborInt(1), ...cborInt(2),
    ...cborInt(3), ...cborInt(-7),
    ...cborInt(-1), ...cborInt(1),
    ...cborInt(-2), ...cborBytes(fromB64(jwk.x)),
    ...cborInt(-3), ...cborBytes(fromB64(jwk.y)),
  ]);
  const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('migration.test')));
  const authData = new Uint8Array(37 + 16 + 2 + credId.length + cose.length);
  authData.set(rpHash); authData[32] = 0x45; // UP + UV + AT
  authData.set(credId, 55);
  authData[53] = credId.length >> 8; authData[54] = credId.length & 255;
  authData.set(cose, 55 + credId.length);
  const attestation = Uint8Array.from([
    ...cborHead(5, 3),
    ...cborText('fmt'), ...cborText('none'),
    ...cborText('attStmt'), ...cborHead(5, 0),
    ...cborText('authData'), ...cborBytes(authData),
  ]);
  const clientData = new TextEncoder().encode(JSON.stringify({
    type: 'webauthn.create', challenge: options.body.publicKey.challenge, origin: ORIGIN, crossOrigin: false,
  }));
  const registered = await fx.call('/daniel/auth/passkey/register/verify', 'POST', {
    challengeId: options.body.challengeId, label: 'Test phone',
    credential: { id: b64urlEncode(credId), type: 'public-key', transports: ['internal'], response: { clientDataJSON: b64urlEncode(clientData), attestationObject: b64urlEncode(attestation) } },
  }, session);
  return { keyPair, credId, registered };
}

test('passkey register + login verify real ES256 signatures; tampering and challenge reuse fail', async () => {
  const fx = fixture();
  try {
    const alice = await fx.login();
    const { keyPair, credId, registered } = await makePasskeyFixture(fx, alice);
    assert.equal(registered.status, 200, JSON.stringify(registered.body));

    const loginOptions = await fx.call('/daniel/auth/passkey/login/options', 'POST', { email: 'alice@example.invalid' });
    assert.equal(loginOptions.body.publicKey.allowCredentials.length, 1);
    const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('migration.test')));
    const authData = new Uint8Array(37);
    authData.set(rpHash); authData[32] = 0x05; authData[36] = 1; // UP+UV, signCount 1
    const clientData = new TextEncoder().encode(JSON.stringify({
      type: 'webauthn.get', challenge: loginOptions.body.publicKey.challenge, origin: ORIGIN, crossOrigin: false,
    }));
    const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', clientData));
    const signed = new Uint8Array(authData.length + 32);
    signed.set(authData); signed.set(clientHash, authData.length);
    const rawSig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, signed));
    const credential = {
      id: b64urlEncode(credId), type: 'public-key',
      response: { clientDataJSON: b64urlEncode(clientData), authenticatorData: b64urlEncode(authData), signature: b64urlEncode(rawToDer(rawSig)) },
    };
    const loggedIn = await fx.call('/daniel/auth/passkey/login/verify', 'POST', { challengeId: loginOptions.body.challengeId, credential });
    assert.equal(loggedIn.status, 200, JSON.stringify(loggedIn.body));
    assert.equal(loggedIn.user.id, 'alice');
    // Challenge is single-use.
    assert.equal((await fx.call('/daniel/auth/passkey/login/verify', 'POST', { challengeId: loginOptions.body.challengeId, credential })).status, 400);
    // Tampered signature fails.
    const options2 = await fx.call('/daniel/auth/passkey/login/options', 'POST', {});
    const clientData2 = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge: options2.body.publicKey.challenge, origin: ORIGIN }));
    const bad = { ...credential, response: { ...credential.response, clientDataJSON: b64urlEncode(clientData2), signature: b64urlEncode(rawToDer(rawSig)) } };
    assert.equal((await fx.call('/daniel/auth/passkey/login/verify', 'POST', { challengeId: options2.body.challengeId, credential: bad })).status, 401);
  } finally { fx.db.close(); }
});

test('account linking status, profile, password change revokes other sessions, deletion wait/cancel', async () => {
  const fx = fixture();
  try {
    const alice = await fx.login();
    const otherDevice = await fx.login();
    let account = await fx.call('/daniel/account', 'GET', undefined, alice);
    assert.equal(account.body.linked.google, false);
    assert.equal(account.body.linked.passwordUsable, true);
    fx.db.prepare('INSERT INTO ee_google_identities(google_sub,user_id) VALUES(?,?)').run('sub-1', 'alice');
    account = await fx.call('/daniel/account', 'GET', undefined, alice);
    assert.equal(account.body.linked.google, true);
    assert.equal(JSON.stringify(account.body).includes('sub-1'), false);
    assert.equal((await fx.call('/daniel/account/profile', 'POST', { name: 'Elio Daniel' }, alice)).body.user.name, 'Elio Daniel');
    assert.equal((await fx.call('/daniel/account/password', 'POST', { currentPassword: 'wrong', newPassword: 'New-password-493!' }, alice)).status, 401);
    assert.equal((await fx.call('/daniel/account/password', 'POST', { currentPassword: 'Existing-user-493!', newPassword: 'New-password-493!' }, alice)).status, 200);
    assert.equal((await fx.call('/auth/me', 'GET', undefined, otherDevice)).status, 401);
    assert.equal((await fx.call('/auth/me', 'GET', undefined, alice)).status, 200);
    assert.equal((await fx.call('/daniel/account/delete/request', 'POST', { password: 'New-password-493!', confirm: 'x', backupAck: true }, alice)).status, 400);
    const deletion = await fx.call('/daniel/account/delete/request', 'POST', { password: 'New-password-493!', confirm: 'DELETE', backupAck: true }, alice);
    assert.equal(deletion.status, 200);
    assert.ok(Date.parse(deletion.body.deletion.executeAfter) > Date.now() + 6 * 86400000);
    assert.equal((await fx.call('/daniel/account/delete/cancel', 'POST', {}, alice)).body.deletion, null);
  } finally { fx.db.close(); }
});

test('admin overview, flags, notices, sources, device checks, bug reports; non-admin blocked', async () => {
  const fx = fixture();
  try {
    const alice = await fx.login();
    const owner = await fx.login('owner@example.invalid');
    assert.equal((await fx.call('/daniel/admin/overview', 'GET', undefined, alice)).status, 403);
    // Seed a progress record with errors for difficulty analytics.
    await fx.call('/state', 'PUT', { name: 'daniel_polyglot_progress_de', version: 0, value: { errors: [{ lang: 'de', q: 'der/die/das?', at: new Date().toISOString() }, { lang: 'de', q: 'der/die/das?', at: new Date().toISOString() }] } }, alice);
    const report = await fx.call('/daniel/report', 'POST', { message: 'Video không phát', context: '#/video', lang: 'de' }, alice);
    assert.equal(report.status, 200);
    let overview = await fx.call('/daniel/admin/overview', 'GET', undefined, owner);
    assert.equal(overview.status, 200);
    assert.equal(overview.body.counts.users, 2);
    assert.equal(overview.body.difficulty.errorsByLang.de, 2);
    assert.equal(overview.body.difficulty.topQuestions[0].count, 2);
    assert.equal(overview.body.bugReports.length, 1);
    assert.equal(overview.body.system.capabilities.cpu.connected, false);
    assert.equal((await fx.call('/daniel/admin/flags', 'POST', { flags: { community: true } }, owner)).body.flags.community, true);
    assert.equal((await fx.call('/daniel/admin/notices', 'POST', { title: 'Bảo trì', body: 'Chủ nhật 2h', level: 'maintenance' }, owner)).status, 200);
    const notices = await fx.call('/daniel/notices', 'GET', undefined, alice);
    assert.equal(notices.body.notices[0].title, 'Bảo trì');
    assert.equal(notices.body.flags.community, true);
    assert.equal((await fx.call('/daniel/admin/sources', 'POST', { name: 'HSK PDFs', license: 'Anh cung cấp', scope: 'HSK 1-9' }, owner)).status, 200);
    assert.equal((await fx.call('/daniel/admin/device-checks', 'POST', { device: 'Điện thoại anh', result: 'partial', notes: 'Video chạy, passkey chưa thử' }, owner)).status, 200);
    assert.equal((await fx.call('/daniel/admin/bug-reports/resolve', 'POST', { id: report.body.id, status: 'fixed' }, owner)).body.bugReports[0].status, 'fixed');
    overview = await fx.call('/daniel/admin/overview', 'GET', undefined, owner);
    assert.equal(overview.body.sources.length, 1);
    assert.equal(overview.body.deviceChecks.length, 1);
  } finally { fx.db.close(); }
});

test('google start with returnTo=daniel sets return cookie; callback error lands on Daniel', async () => {
  const fx = fixture({ GOOGLE_CLIENT_ID: 'client-id', GOOGLE_CLIENT_SECRET: 'client-secret' });
  try {
    const start = await fx.call('/auth/google/start', 'POST', { returnTo: 'daniel' });
    assert.equal(start.status, 200);
    assert.match(start.body.url, /^https:\/\/accounts\.google\.com\//);
    const cookies = start.headers.getSetCookie ? start.headers.getSetCookie() : [start.headers.get('Set-Cookie')];
    assert.ok(cookies.some(c => c.includes('__Host-daniel_return=1')), JSON.stringify(cookies));
    const callback = await handleElioCore(new Request(ORIGIN + '/api/core/auth/google/callback?state=bad&code=x', {
      headers: { Cookie: '__Host-daniel_return=1' },
    }), fx.env);
    assert.equal(callback.status, 303);
    assert.match(callback.headers.get('Location'), /\/daniel-polyglot\/#\/auth\?coreAuthError=/);
  } finally { fx.db.close(); }
});

test('client state: normalize old saves, merge guest data, Anki/import/search round-trips', () => {
  const old = normalizeState({ theme: 'light', progress: { de: { minutes: 30 } }, customItems: [{ id: '1', term: 'die Schicht', vi: 'ca làm', lang: 'de' }] });
  assert.equal(old.theme, 'light');
  assert.equal(old.progress.de.minutes, 30);
  assert.equal(old.progress.en.minutes, 0);
  assert.ok(Array.isArray(old.planner.events));
  assert.ok(Array.isArray(old.library.jobs));

  const guest = defaultState();
  guest.progress.de.minutes = 50;
  guest.customItems = [{ id: 'g1', term: '上班', reading: 'shàngbān', vi: 'đi làm', lang: 'zh' }];
  guest.srs = { c1: { id: 'c1', lang: 'zh', front: '上班', back: 'đi làm', due: 1, reps: 2, updatedAt: '2027-01-03T00:00:00Z' } };
  const account = defaultState();
  account.progress.de.minutes = 20;
  account.progress.de.lessonsDone = ['de-1'];
  account.errors = [{ id: 'e1', lang: 'de', q: 'Kasus?', at: '2027-01-02T00:00:00Z' }];
  const merged = mergeStates(guest, account);
  assert.equal(merged.progress.de.minutes, 50);
  assert.deepEqual(merged.progress.de.lessonsDone, ['de-1']);
  assert.equal(merged.customItems.length, 1);
  assert.equal(merged.errors.length, 1);
  assert.ok(merged.srs.c1);

  const tsv = ankiTsv(merged);
  assert.match(tsv, /#separator:tab/);
  const parsed = parseAnkiTsv(tsv, 'de');
  assert.ok(parsed.rows.some(r => r.term === '上班' && r.lang === 'zh'));

  assert.equal(parseImportText('1\n00:00:01,000 --> 00:00:02,000\nGuten Morgen\n', 'x.srt').format, 'srt');
  assert.equal(parseImportText('term,reading,vi,example,lang\ndie Pause,,giờ nghỉ,,de').format, 'csv');
  assert.equal(parseImportText('%PDF-1.4', 'bai.pdf').format, 'binary-unsupported');
  const backup = parseImportText(JSON.stringify({ app: 'Daniel PolyGlot', state: merged }));
  assert.equal(backup.format, 'daniel-backup');

  assert.ok(searchState('上班', merged).length >= 1);
  assert.equal(searchState('x', merged).length, 0);
});

test('sync applyRecord merges progress instead of overwriting', () => {
  applyRecord('daniel_polyglot_progress_de', {
    progress: { minutes: 999, exp: 10, lessonsDone: ['de-remote'], days: ['2027-01-01'], skills: { listening: 40 } },
    srs: {}, errors: [{ id: 'remote-e', lang: 'de', q: 'Remote?', at: '2027-01-01T00:00:00Z' }],
    videoProgress: {}, updatedAt: '2027-01-01T00:00:00Z',
  });
  // Local singleton state now carries merged remote progress (max/union semantics).
  return import('../public/daniel-polyglot/js/store.js').then(({ S }) => {
    assert.ok(S().progress.de.minutes >= 999);
    assert.ok(S().progress.de.lessonsDone.includes('de-remote'));
    assert.ok(S().errors.some(e => e.id === 'remote-e'));
  });
});
