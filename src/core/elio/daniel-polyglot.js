// Daniel PolyGlot phase-2 account/data/admin backend.
// No new tables / destructive migration: records live in existing ee_state CAS
// store under Daniel owners/keys. Security/admin/token/challenge/passkey-index
// keys are NOT in DANIEL_POLYGLOT_STATE_KEYS, so /api/core/state can never
// read/overwrite them from browser. Thin Worker work: small bodies, bounded
// queries. Nothing faked: email needs configured webhook, WebAuthn signatures
// verified with WebCrypto, TOTP is RFC 6238, CPU/queue report not-connected.
import { coreError, query } from './database.js';
import { digest, passwordHash, passwordMatches, randomToken, supportedPassword } from './passwords.js';
import { encryptSecret, decryptSecret } from './secret-box.js';

export const DANIEL_POLYGLOT_STATE_KEYS = [
  'daniel_polyglot_profile', 'daniel_polyglot_settings',
  'daniel_polyglot_progress_en', 'daniel_polyglot_progress_zh', 'daniel_polyglot_progress_de',
  'daniel_polyglot_data_center', 'daniel_polyglot_planner', 'daniel_polyglot_library',
];
const SECURITY_KEY = 'daniel_polyglot_security_v1';
const ADMIN_OWNER = 'daniel:admin', ADMIN_KEY = 'daniel_polyglot_admin_v1';
const TOKEN_OWNER = 'daniel:tokens', CHALLENGE_OWNER = 'daniel:challenges';
const PASSKEY_INDEX_OWNER = 'daniel:passkey-index';
const TOKEN_TTL_MS = 30 * 60000, CHALLENGE_TTL_MS = 5 * 60000, DELETION_WAIT_MS = 7 * 86400000;

export const isDanielPolyglotEnabled = env => env?.DANIEL_POLYGLOT_ENABLED !== 'false';
export const emailConfigured = env => {
  try { return new URL(String(env?.DANIEL_EMAIL_WEBHOOK_URL || '')).protocol === 'https:'; } catch { return false; }
};
export function danielCapabilities(env = {}, request = null) {
  let rpId = null;
  try { rpId = request ? new URL(request.url).hostname : null; } catch { /* null */ }
  return {
    email: { configured: emailConfigured(env), transport: emailConfigured(env) ? 'webhook' : null },
    google: { configured: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) },
    passkey: { supported: true, rpId, attestation: 'none', algorithms: ['ES256', 'RS256', 'EdDSA'] },
    totp: { supported: true, algorithm: 'SHA1', digits: 6, period: 30, recoveryCodes: true },
    cpu: { connected: false, reason: 'Chưa có endpoint CPU/1102 của Cloudflare nối vào Worker; không hiển thị số giả.' },
    queue: { connected: false, reason: 'Chưa có binding Queue/Durable Object; việc nặng chạy ngoài Worker.' },
  };
}
export function danielPolyglotConfig(env = {}, request = null) {
  return {
    ok: true, app: 'Daniel PolyGlot', version: 2,
    enabled: isDanielPolyglotEnabled(env), coreEnabled: env.ELIO_CORE_ENABLED === 'true',
    stateKeys: [...DANIEL_POLYGLOT_STATE_KEYS],
    features: { languages: ['en', 'zh', 'de'], embeddedVideo: true, dataCenter: true, progressCenter: true, winnerDrawer: true, account: true, planner: true, library: true, admin: true },
    capabilities: danielCapabilities(env, request),
  };
}
export function handleDanielPolyglotApi(request, env) {
  const url = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method)) return null;
  if (!['/api/daniel-polyglot/health', '/api/daniel-polyglot/config'].includes(url.pathname)) return null;
  return new Response(request.method === 'HEAD' ? null : JSON.stringify(danielPolyglotConfig(env, request)), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60', 'X-Content-Type-Options': 'nosniff' },
  });
}
export function danielPolyglotRedirect(request) {
  const url = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method) || url.pathname !== '/daniel-polyglot') return null;
  url.pathname = '/daniel-polyglot/';
  return Response.redirect(url.href, 308);
}

/* pure helpers (exported for tests) */
const encoder = new TextEncoder();
export const b64urlEncode = bytes => {
  let bin = '';
  for (const b of new Uint8Array(bytes)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export function b64urlDecode(value) {
  if (typeof value !== 'string' || value.length > 100000 || !/^[A-Za-z0-9_-]*$/.test(value)) throw coreError(400, 'WEBAUTHN_INPUT', 'Dữ liệu passkey không hợp lệ.');
  const s = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(bytes) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(text) {
  const clean = String(text || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0; const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw coreError(400, 'TOTP_INPUT', 'Khóa TOTP không hợp lệ.');
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Uint8Array.from(out);
}
export async function totpCode(secretBytes, counter) {
  const msg = new Uint8Array(8); let c = BigInt(counter);
  for (let i = 7; i >= 0; i--) { msg[i] = Number(c & 255n); c >>= 8n; }
  const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const offset = sig[sig.length - 1] & 15;
  const binary = ((sig[offset] & 127) << 24) | (sig[offset + 1] << 16) | (sig[offset + 2] << 8) | sig[offset + 3];
  return String(binary % 1000000).padStart(6, '0');
}
export async function totpMatches(secretBytes, code, now = Date.now()) {
  const clean = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  const counter = Math.floor(now / 30000);
  for (const delta of [-1, 0, 1]) if (await totpCode(secretBytes, counter + delta) === clean) return true;
  return false;
}
// Minimal CBOR decoder for COSE_Key/attestation (ints, bytes, text, arrays, maps, bool/null).
export function cborDecode(bytes, offset = 0) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let pos = offset;
  const read = () => {
    if (pos >= view.length) throw coreError(400, 'WEBAUTHN_INPUT', 'Dữ liệu passkey bị cắt ngắn.');
    const first = view[pos++], major = first >> 5;
    let arg = first & 31;
    if (arg === 24) arg = view[pos++];
    else if (arg === 25) { arg = (view[pos] << 8) | view[pos + 1]; pos += 2; }
    else if (arg === 26) { arg = view[pos] * 2 ** 24 + (view[pos + 1] << 16) + (view[pos + 2] << 8) + view[pos + 3]; pos += 4; }
    else if (arg === 27) { let big = 0n; for (let i = 0; i < 8; i++) big = (big << 8n) | BigInt(view[pos++]); arg = big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : big; }
    else if (arg > 27) throw coreError(400, 'WEBAUTHN_INPUT', 'CBOR không được hỗ trợ.');
    switch (major) {
      case 0: return arg;
      case 1: return typeof arg === 'bigint' ? -1n - arg : -1 - arg;
      case 2: { const out = view.slice(pos, pos + arg); pos += arg; return out; }
      case 3: { const out = new TextDecoder().decode(view.slice(pos, pos + arg)); pos += arg; return out; }
      case 4: { const out = []; for (let i = 0; i < arg; i++) out.push(read()); return out; }
      case 5: { const out = new Map(); for (let i = 0; i < arg; i++) { const k = read(); out.set(k, read()); } return out; }
      case 7: return arg === 20 ? false : arg === 21 ? true : arg === 22 ? null : arg;
      default: throw coreError(400, 'WEBAUTHN_INPUT', 'CBOR không được hỗ trợ.');
    }
  };
  const value = read();
  return { value, bytesRead: pos - offset };
}
export function derToRawSignature(der, size = 32) {
  if (der[0] !== 0x30) throw coreError(400, 'WEBAUTHN_INPUT', 'Chữ ký passkey không hợp lệ.');
  let pos = 2;
  if (der[1] & 0x80) pos += der[1] & 0x7f;
  const readInt = () => {
    if (der[pos++] !== 0x02) throw coreError(400, 'WEBAUTHN_INPUT', 'Chữ ký passkey không hợp lệ.');
    const len = der[pos++];
    let bytes = der.slice(pos, pos + len); pos += len;
    while (bytes.length > size && bytes[0] === 0) bytes = bytes.slice(1);
    if (bytes.length > size) throw coreError(400, 'WEBAUTHN_INPUT', 'Chữ ký passkey không hợp lệ.');
    const out = new Uint8Array(size); out.set(bytes, size - bytes.length); return out;
  };
  const raw = new Uint8Array(size * 2);
  raw.set(readInt()); raw.set(readInt(), size);
  return raw;
}

/* ee_state records */
async function readRecord(env, owner, key) {
  const row = (await query(env, 'SELECT value,revision FROM ee_state WHERE owner=? AND key=?', [owner, key])).rows[0];
  if (!row) return null;
  try { return { value: JSON.parse(row.value), version: row.revision }; }
  catch { throw coreError(503, 'DANIEL_STATE_CORRUPT', 'Bản ghi Daniel PolyGlot bị hỏng; chưa ghi đè.'); }
}
async function writeRecord(env, owner, key, value, version) {
  const text = JSON.stringify(value);
  const result = version === 0
    ? await query(env, 'INSERT INTO ee_state(owner,key,value,revision) VALUES(?,?,?,1) ON CONFLICT(owner,key) DO NOTHING RETURNING revision', [owner, key, text])
    : await query(env, 'UPDATE ee_state SET value=?,revision=revision+1 WHERE owner=? AND key=? AND revision=? RETURNING revision', [text, owner, key, version]);
  return result.rows.length ? result.rows[0].revision : null;
}
async function updateRecord(env, owner, key, mutator, fallback = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readRecord(env, owner, key);
    const next = mutator(current ? structuredClone(current.value) : structuredClone(fallback));
    if (next === undefined) return current?.value ?? fallback;
    if (await writeRecord(env, owner, key, next, current?.version ?? 0) !== null) return next;
  }
  throw coreError(409, 'VERSION_CONFLICT', 'Có dữ liệu mới hơn; thử lại sau ít giây.');
}
const deleteRecord = (env, owner, key) => query(env, 'DELETE FROM ee_state WHERE owner=? AND key=?', [owner, key]);
const blankSecurity = () => ({ v: 1, emailVerified: false, totp: null, pendingTotp: null, recoveryHashes: [], passkeys: [], deletion: null });
const getSecurity = async (env, userId) => (await readRecord(env, userId, SECURITY_KEY))?.value || blankSecurity();
const updateSecurity = (env, userId, mutator) => updateRecord(env, userId, SECURITY_KEY, mutator, blankSecurity());
const DEFAULT_FLAGS = { winner: true, videoLibrary: true, dataCenter: true, planner: true, community: false, betaFeatures: true };
const blankAdmin = () => ({ v: 1, flags: { ...DEFAULT_FLAGS }, notices: [], sources: [], deviceChecks: [], bugReports: [] });
const getAdmin = async env => {
  const value = (await readRecord(env, ADMIN_OWNER, ADMIN_KEY))?.value;
  return value ? { ...blankAdmin(), ...value, flags: { ...DEFAULT_FLAGS, ...(value.flags || {}) } } : blankAdmin();
};
const updateAdmin = (env, mutator) => updateRecord(env, ADMIN_OWNER, ADMIN_KEY, current => mutator({ ...blankAdmin(), ...current }), blankAdmin());

/* email webhook transport */
async function sendEmail(env, { to, subject, text, link, purpose }) {
  if (!emailConfigured(env)) throw coreError(503, 'EMAIL_NOT_CONFIGURED', 'Chưa cấu hình gửi email phía server (DANIEL_EMAIL_WEBHOOK_URL). Chưa gửi thư nào.');
  const headers = { 'Content-Type': 'application/json' };
  if (typeof env.DANIEL_EMAIL_WEBHOOK_TOKEN === 'string' && env.DANIEL_EMAIL_WEBHOOK_TOKEN) headers.Authorization = 'Bearer ' + env.DANIEL_EMAIL_WEBHOOK_TOKEN;
  let response;
  try {
    response = await fetch(env.DANIEL_EMAIL_WEBHOOK_URL, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000), headers, body: JSON.stringify({ app: 'Daniel PolyGlot', to, subject, text, link, purpose }) });
  } catch { throw coreError(503, 'EMAIL_SEND_FAILED', 'Không gửi được email qua webhook đã cấu hình.'); }
  if (!response.ok) throw coreError(503, 'EMAIL_SEND_FAILED', 'Webhook email trả lỗi HTTP ' + response.status + '.');
}
async function createToken(env, user, purpose) {
  const token = randomToken();
  await writeRecord(env, TOKEN_OWNER, await digest(token), { userId: user.id, email: user.email, purpose, expires: Date.now() + TOKEN_TTL_MS }, 0);
  return token;
}
async function peekToken(env, token, purpose) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw coreError(400, 'TOKEN_INVALID', 'Liên kết không hợp lệ hoặc đã hết hạn.');
  const key = await digest(token);
  const record = await readRecord(env, TOKEN_OWNER, key);
  if (!record || record.value.purpose !== purpose || record.value.expires <= Date.now()) {
    if (record) await deleteRecord(env, TOKEN_OWNER, key).catch(() => {});
    throw coreError(400, 'TOKEN_INVALID', 'Liên kết không hợp lệ hoặc đã hết hạn.');
  }
  return { key, value: record.value };
}
const userByEmail = async (env, email) => (await query(env, 'SELECT id,email,name,role,blocked,password FROM ee_users WHERE lower(email)=?', [email])).rows[0] || null;
const userById = async (env, id) => (await query(env, 'SELECT id,email,name,role,blocked,password FROM ee_users WHERE id=?', [id])).rows[0] || null;

/* TOTP gate for gateway password login + magic consume */
export async function verifyDanielTotpGate(env, userId, code) {
  let security;
  try { security = await getSecurity(env, userId); } catch { return { required: true, ok: false, code: 'TOTP_STATE_ERROR' }; }
  if (!security.totp?.enabled) return { required: false, ok: true };
  if (!code) return { required: true, ok: false, code: 'TOTP_REQUIRED' };
  let secret;
  try { secret = base32Decode(await decryptSecret(env, security.totp.secretEnc)); }
  catch { return { required: true, ok: false, code: 'TOTP_STATE_ERROR' }; }
  if (await totpMatches(secret, code)) return { required: true, ok: true };
  const hash = await digest(String(code).trim().toUpperCase());
  if ((security.recoveryHashes || []).includes(hash)) {
    await updateSecurity(env, userId, current => { current.recoveryHashes = (current.recoveryHashes || []).filter(h => h !== hash); return current; });
    return { required: true, ok: true, recovery: true };
  }
  return { required: true, ok: false, code: 'TOTP_INVALID' };
}

/* WebAuthn */
async function createChallenge(env, kind, userId = null) {
  const id = randomToken().slice(0, 32);
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  await writeRecord(env, CHALLENGE_OWNER, id, { hash: await digest(b64urlEncode(challenge)), kind, userId, expires: Date.now() + CHALLENGE_TTL_MS }, 0);
  return { id, challenge: b64urlEncode(challenge) };
}
async function takeChallenge(env, id, kind) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) throw coreError(400, 'WEBAUTHN_CHALLENGE', 'Phiên passkey không hợp lệ.');
  const record = await readRecord(env, CHALLENGE_OWNER, id);
  await deleteRecord(env, CHALLENGE_OWNER, id).catch(() => {});
  if (!record || record.value.kind !== kind || record.value.expires <= Date.now()) throw coreError(400, 'WEBAUTHN_CHALLENGE', 'Phiên passkey đã hết hạn; thử lại.');
  return record.value;
}
async function parseClientData(request, credential, expectedType, challengeHash) {
  const response = credential?.response;
  if (!credential || typeof credential.id !== 'string' || !response?.clientDataJSON) throw coreError(400, 'WEBAUTHN_INPUT', 'Dữ liệu passkey không hợp lệ.');
  let clientData;
  try { clientData = JSON.parse(new TextDecoder().decode(b64urlDecode(response.clientDataJSON))); }
  catch { throw coreError(400, 'WEBAUTHN_INPUT', 'clientDataJSON của passkey không hợp lệ.'); }
  if (clientData.type !== expectedType || clientData.origin !== new URL(request.url).origin || await digest(String(clientData.challenge || '')) !== challengeHash) {
    throw coreError(401, 'WEBAUTHN_VERIFY', 'Passkey không khớp phiên đăng nhập này.');
  }
  return { response, clientDataHash: await crypto.subtle.digest('SHA-256', b64urlDecode(response.clientDataJSON)) };
}
async function parseAuthData(request, authData) {
  if (authData.length < 37) throw coreError(400, 'WEBAUTHN_INPUT', 'authenticatorData quá ngắn.');
  const expectedHash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(new URL(request.url).hostname)));
  if (!expectedHash.every((b, i) => authData[i] === b)) throw coreError(401, 'WEBAUTHN_VERIFY', 'Passkey thuộc tên miền khác.');
  const flags = authData[32];
  if (!(flags & 1)) throw coreError(401, 'WEBAUTHN_VERIFY', 'Passkey chưa xác nhận hiện diện người dùng.');
  return { flags, userVerified: !!(flags & 4), attested: !!(flags & 64), signCount: authData[33] * 2 ** 24 + (authData[34] << 16) + (authData[35] << 8) + authData[36] };
}
function coseToJwk(cose) {
  if (!(cose instanceof Map)) throw coreError(400, 'WEBAUTHN_INPUT', 'Khóa passkey không hợp lệ.');
  const kty = cose.get(1), alg = cose.get(3);
  if (kty === 2 && alg === -7) return { alg, jwk: { kty: 'EC', crv: 'P-256', x: b64urlEncode(cose.get(-2)), y: b64urlEncode(cose.get(-3)), ext: true } };
  if (kty === 3 && alg === -257) return { alg, jwk: { kty: 'RSA', n: b64urlEncode(cose.get(-1)), e: b64urlEncode(cose.get(-2)), ext: true } };
  if (kty === 1 && alg === -8) return { alg, jwk: { kty: 'OKP', crv: 'Ed25519', x: b64urlEncode(cose.get(-2)), ext: true } };
  throw coreError(400, 'WEBAUTHN_UNSUPPORTED', 'Thuật toán passkey này chưa được hỗ trợ (chỉ ES256/RS256/EdDSA).');
}
async function verifyAssertionSignature(cred, authData, clientDataHash, signature) {
  const signed = new Uint8Array(authData.length + 32);
  signed.set(authData); signed.set(new Uint8Array(clientDataHash), authData.length);
  try {
    if (cred.alg === -7) {
      const key = await crypto.subtle.importKey('jwk', cred.publicKeyJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRawSignature(signature), signed);
    }
    if (cred.alg === -257) {
      const key = await crypto.subtle.importKey('jwk', cred.publicKeyJwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signed);
    }
    if (cred.alg === -8) {
      const key = await crypto.subtle.importKey('jwk', cred.publicKeyJwk, { name: 'Ed25519' }, false, ['verify']);
      return await crypto.subtle.verify({ name: 'Ed25519' }, key, signature, signed);
    }
  } catch (error) {
    if (error?.code) throw error;
    throw coreError(401, 'WEBAUTHN_VERIFY', 'Không xác minh được chữ ký passkey trên máy chủ này.');
  }
  throw coreError(400, 'WEBAUTHN_UNSUPPORTED', 'Thuật toán passkey này chưa được hỗ trợ.');
}

const cleanText = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const isAdmin = user => ['admin', 'super_admin'].includes(user.role);
const publicSecurity = security => ({
  emailVerified: !!security.emailVerified, totpEnabled: !!security.totp?.enabled,
  recoveryCodesLeft: (security.recoveryHashes || []).length,
  passkeys: (security.passkeys || []).map(p => ({ id: p.id, label: p.label, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt || null, userVerified: !!p.userVerified })),
  deletion: security.deletion || null,
});

export async function handleDanielCore(request, env, helpers) {
  const { json, body, throttle, authenticate, issueSession, publicUser, cookieValue } = helpers;
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/core/daniel', '');
  const method = request.method;
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const requireUser = async () => {
    const user = await authenticate(request, env);
    if (!['GET', 'HEAD'].includes(method) && request.headers.get('X-Elio-User') !== user.id) throw coreError(409, 'ACCOUNT_CHANGED', 'Cần xác nhận đúng tài khoản trước khi ghi dữ liệu.');
    return user;
  };
  const requireAdmin = async () => {
    const user = await requireUser();
    if (!isAdmin(user)) throw coreError(403, 'ADMIN_REQUIRED', 'Chỉ Admin được thực hiện.');
    return user;
  };

  if (path === '/capabilities' && method === 'GET') return json({ capabilities: danielCapabilities(env, request) });

  if (['/auth/magic/request', '/auth/password/forgot'].includes(path) && method === 'POST') {
    const data = await body(request, 2000);
    const email = cleanText(data.email, 254).toLowerCase();
    if (!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)) throw coreError(400, 'AUTH_INPUT', 'Email không hợp lệ.');
    await throttle(env, 'daniel-email-ip:' + await digest(ip), 20, 15 * 60000);
    await throttle(env, 'daniel-email-user:' + await digest(ip + ':' + email), 5, 15 * 60000);
    if (!emailConfigured(env)) throw coreError(503, 'EMAIL_NOT_CONFIGURED', 'Chưa cấu hình gửi email phía server (DANIEL_EMAIL_WEBHOOK_URL). Chưa gửi thư nào; hãy đăng nhập bằng mật khẩu/Google/passkey.');
    const user = await userByEmail(env, email);
    if (user && !user.blocked) {
      const purpose = path.includes('magic') ? 'magic' : 'reset';
      const token = await createToken(env, user, purpose);
      const link = `${url.origin}/daniel-polyglot/#/auth?${purpose === 'magic' ? 'magic' : 'reset'}=${token}`;
      await sendEmail(env, { to: user.email, purpose, link, subject: purpose === 'magic' ? 'Liên kết đăng nhập Daniel PolyGlot' : 'Đặt lại mật khẩu Daniel PolyGlot', text: `${purpose === 'magic' ? 'Bấm để đăng nhập' : 'Bấm để đặt lại mật khẩu'} Daniel PolyGlot (hết hạn sau 30 phút): ${link}` });
    }
    return json({ ok: true, message: 'Nếu email có tài khoản, liên kết đã được gửi. Liên kết hết hạn sau 30 phút.' });
  }

  if (path === '/auth/magic/consume' && method === 'POST') {
    const data = await body(request, 2000);
    await throttle(env, 'daniel-token:' + await digest(ip), 30, 15 * 60000);
    const { key, value } = await peekToken(env, data.token, 'magic');
    const user = await userById(env, value.userId);
    if (!user || user.blocked) throw coreError(403, 'ACCOUNT_BLOCKED', 'Tài khoản không được phép đăng nhập.');
    const gate = await verifyDanielTotpGate(env, user.id, data.totp);
    if (gate.required && !gate.ok) throw coreError(401, gate.code, 'Tài khoản bật 2FA: nhập mã 6 số (hoặc mã khôi phục). Liên kết chưa bị dùng.');
    await deleteRecord(env, TOKEN_OWNER, key);
    await updateSecurity(env, user.id, current => { current.emailVerified = true; return current; });
    return issueSession(env, user);
  }

  if (path === '/auth/password/reset' && method === 'POST') {
    const data = await body(request, 2000);
    await throttle(env, 'daniel-token:' + await digest(ip), 30, 15 * 60000);
    if (typeof data.password !== 'string' || data.password.length < 8 || data.password.length > 128) throw coreError(400, 'AUTH_INPUT', 'Mật khẩu mới cần 8–128 ký tự.');
    const { key, value } = await peekToken(env, data.token, 'reset');
    const user = await userById(env, value.userId);
    if (!user || user.blocked) throw coreError(403, 'ACCOUNT_BLOCKED', 'Tài khoản không được phép đăng nhập.');
    await query(env, 'UPDATE ee_users SET password=? WHERE id=?', [await passwordHash(data.password), user.id]);
    await query(env, 'DELETE FROM sprach_core_sessions WHERE user_id=?', [user.id]);
    await deleteRecord(env, TOKEN_OWNER, key);
    await updateSecurity(env, user.id, current => { current.emailVerified = true; return current; });
    return json({ ok: true, message: 'Đã đặt lại mật khẩu và đăng xuất mọi phiên cũ. Hãy đăng nhập lại.' });
  }

  if (path === '/auth/email/verify/consume' && method === 'POST') {
    const data = await body(request, 2000);
    const { key, value } = await peekToken(env, data.token, 'verify');
    await deleteRecord(env, TOKEN_OWNER, key);
    await updateSecurity(env, value.userId, current => { current.emailVerified = true; return current; });
    return json({ ok: true, emailVerified: true });
  }

  if (path === '/auth/passkey/login/options' && method === 'POST') {
    const data = await body(request, 2000);
    await throttle(env, 'daniel-passkey:' + await digest(ip), 30, 15 * 60000);
    let allowCredentials = [];
    const email = cleanText(data.email, 254).toLowerCase();
    if (email) {
      const user = await userByEmail(env, email);
      if (user) allowCredentials = ((await getSecurity(env, user.id)).passkeys || []).map(p => ({ type: 'public-key', id: p.id, transports: p.transports || [] }));
    }
    const { id, challenge } = await createChallenge(env, 'passkey-login');
    return json({ challengeId: id, publicKey: { challenge, rpId: url.hostname, allowCredentials, userVerification: 'preferred', timeout: 300000 } });
  }

  if (path === '/auth/passkey/login/verify' && method === 'POST') {
    const data = await body(request, 30000);
    await throttle(env, 'daniel-passkey:' + await digest(ip), 30, 15 * 60000);
    const challenge = await takeChallenge(env, data.challengeId, 'passkey-login');
    const credential = data.credential;
    const { response, clientDataHash } = await parseClientData(request, credential, 'webauthn.get', challenge.hash);
    const index = await readRecord(env, PASSKEY_INDEX_OWNER, credential.id);
    if (!index) throw coreError(401, 'WEBAUTHN_VERIFY', 'Passkey này chưa được liên kết với tài khoản nào.');
    const user = await userById(env, index.value.userId);
    if (!user || user.blocked) throw coreError(403, 'ACCOUNT_BLOCKED', 'Tài khoản không được phép đăng nhập.');
    const cred = ((await getSecurity(env, user.id)).passkeys || []).find(p => p.id === credential.id);
    if (!cred) throw coreError(401, 'WEBAUTHN_VERIFY', 'Passkey này chưa được liên kết với tài khoản nào.');
    const authData = b64urlDecode(response.authenticatorData);
    const parsed = await parseAuthData(request, authData);
    if (!await verifyAssertionSignature(cred, authData, clientDataHash, b64urlDecode(response.signature))) throw coreError(401, 'WEBAUTHN_VERIFY', 'Chữ ký passkey không hợp lệ.');
    if (parsed.signCount > 0 && cred.signCount > 0 && parsed.signCount <= cred.signCount) throw coreError(401, 'WEBAUTHN_CLONE', 'Bộ đếm passkey bất thường; đăng nhập bị chặn để bảo vệ tài khoản.');
    await updateSecurity(env, user.id, current => {
      const target = (current.passkeys || []).find(p => p.id === cred.id);
      if (target) { target.signCount = parsed.signCount; target.lastUsedAt = new Date().toISOString(); target.userVerified = parsed.userVerified; }
      return current;
    });
    return issueSession(env, user); // passkey possession+UV replaces TOTP step
  }

  if (path === '/account' && method === 'GET') {
    const user = await requireUser();
    const [security, google, sessions, full] = await Promise.all([
      getSecurity(env, user.id),
      query(env, 'SELECT google_sub FROM ee_google_identities WHERE user_id=? LIMIT 1', [user.id]),
      query(env, 'SELECT created_at,expires FROM sprach_core_sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 20', [user.id]),
      userById(env, user.id),
    ]);
    return json({
      user: publicUser(user), security: publicSecurity(security),
      linked: { google: google.rows.length > 0, passwordUsable: supportedPassword(full?.password), sharedLegacyAccount: true, note: 'Cùng một tài khoản ee_users với Elio Einfach/Sprachmeisterschaft; không tạo tài khoản trùng.' },
      sessions: sessions.rows.map(row => ({ createdAt: row.created_at, expiresAt: row.expires })),
      capabilities: danielCapabilities(env, request),
    });
  }

  if (path === '/account/profile' && method === 'POST') {
    const user = await requireUser();
    const name = cleanText((await body(request, 2000)).name, 100);
    if (!name) throw coreError(400, 'PROFILE_INPUT', 'Tên hiển thị không được trống.');
    await query(env, 'UPDATE ee_users SET name=? WHERE id=?', [name, user.id]);
    return json({ ok: true, user: { ...publicUser(user), name } });
  }

  if (path === '/account/password' && method === 'POST') {
    const user = await requireUser();
    const data = await body(request, 2000);
    if (typeof data.newPassword !== 'string' || data.newPassword.length < 8 || data.newPassword.length > 128) throw coreError(400, 'AUTH_INPUT', 'Mật khẩu mới cần 8–128 ký tự.');
    const full = await userById(env, user.id);
    // Google-created accounts may have no usable password; live session authorizes first set.
    if (supportedPassword(full.password) && !await passwordMatches(String(data.currentPassword || ''), full.password)) throw coreError(401, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng.');
    await query(env, 'UPDATE ee_users SET password=? WHERE id=?', [await passwordHash(data.newPassword), user.id]);
    await query(env, 'DELETE FROM sprach_core_sessions WHERE user_id=? AND token_hash<>?', [user.id, await digest(cookieValue(request) || '')]);
    return json({ ok: true, message: 'Đã đổi mật khẩu; các phiên khác đã bị đăng xuất.' });
  }

  if (path === '/account/sessions/revoke-others' && method === 'POST') {
    const user = await requireUser();
    await body(request, 1000).catch(() => ({}));
    const result = await query(env, 'DELETE FROM sprach_core_sessions WHERE user_id=? AND token_hash<>?', [user.id, await digest(cookieValue(request) || '')]);
    return json({ ok: true, revoked: result.changes || 0 });
  }

  if (path === '/auth/email/verify/request' && method === 'POST') {
    const user = await requireUser();
    await body(request, 1000).catch(() => ({}));
    await throttle(env, 'daniel-email-user:' + await digest(user.id), 5, 15 * 60000);
    if (!emailConfigured(env)) throw coreError(503, 'EMAIL_NOT_CONFIGURED', 'Chưa cấu hình gửi email phía server (DANIEL_EMAIL_WEBHOOK_URL). Chưa gửi thư nào.');
    const token = await createToken(env, user, 'verify');
    const link = `${url.origin}/daniel-polyglot/#/auth?verify=${token}`;
    await sendEmail(env, { to: user.email, purpose: 'verify', link, subject: 'Xác minh email Daniel PolyGlot', text: `Bấm để xác minh email cho Daniel PolyGlot (hết hạn sau 30 phút): ${link}` });
    return json({ ok: true, message: 'Đã gửi thư xác minh tới ' + user.email + '.' });
  }

  if (path === '/auth/totp/setup' && method === 'POST') {
    const user = await requireUser();
    await body(request, 1000).catch(() => ({}));
    const secretBase32 = base32Encode(crypto.getRandomValues(new Uint8Array(20)));
    let secretEnc;
    try { secretEnc = await encryptSecret(env, secretBase32); }
    catch { throw coreError(503, 'TOTP_ENCRYPTION_CONFIG', 'Cần khóa mã hóa phía server (AI_ENCRYPTION_KEY) trước khi bật 2FA.'); }
    await updateSecurity(env, user.id, current => { current.pendingTotp = { secretEnc, createdAt: new Date().toISOString() }; return current; });
    const label = encodeURIComponent('Daniel PolyGlot:' + user.email);
    return json({ secret: secretBase32, otpauthUrl: `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent('Daniel PolyGlot')}&algorithm=SHA1&digits=6&period=30`, message: 'Thêm khóa vào app xác thực rồi nhập mã 6 số để bật. Khóa chỉ hiện lần này.' });
  }

  if (path === '/auth/totp/enable' && method === 'POST') {
    const user = await requireUser();
    const data = await body(request, 1000);
    const security = await getSecurity(env, user.id);
    if (!security.pendingTotp?.secretEnc) throw coreError(400, 'TOTP_NOT_STARTED', 'Hãy tạo khóa 2FA trước.');
    if (!await totpMatches(base32Decode(await decryptSecret(env, security.pendingTotp.secretEnc)), data.code)) throw coreError(401, 'TOTP_INVALID', 'Mã 6 số không đúng; 2FA chưa bật.');
    const recoveryCodes = Array.from({ length: 8 }, () => randomToken().slice(0, 8).toUpperCase().replace(/(.{4})(.{4})/, '$1-$2'));
    const recoveryHashes = await Promise.all(recoveryCodes.map(code => digest(code)));
    await updateSecurity(env, user.id, current => {
      current.totp = { enabled: true, secretEnc: current.pendingTotp.secretEnc, enabledAt: new Date().toISOString() };
      current.pendingTotp = null; current.recoveryHashes = recoveryHashes; return current;
    });
    return json({ ok: true, totpEnabled: true, recoveryCodes, message: 'Đã bật 2FA. Lưu mã khôi phục ở nơi an toàn — chỉ hiện lần này.' });
  }

  if (path === '/auth/totp/disable' && method === 'POST') {
    const user = await requireUser();
    const data = await body(request, 2000);
    const full = await userById(env, user.id);
    if (supportedPassword(full.password) && !await passwordMatches(String(data.password || ''), full.password)) throw coreError(401, 'INVALID_CREDENTIALS', 'Mật khẩu không đúng; 2FA vẫn bật.');
    const gate = await verifyDanielTotpGate(env, user.id, data.code);
    if (!gate.ok) throw coreError(401, gate.code || 'TOTP_INVALID', 'Mã 2FA không đúng; 2FA vẫn bật.');
    await updateSecurity(env, user.id, current => { current.totp = null; current.pendingTotp = null; current.recoveryHashes = []; return current; });
    return json({ ok: true, totpEnabled: false });
  }

  if (path === '/auth/passkey/register/options' && method === 'POST') {
    const user = await requireUser();
    await body(request, 1000).catch(() => ({}));
    const security = await getSecurity(env, user.id);
    const { id, challenge } = await createChallenge(env, 'passkey-register', user.id);
    return json({ challengeId: id, publicKey: {
      challenge, rp: { id: url.hostname, name: 'Daniel PolyGlot' },
      user: { id: b64urlEncode(encoder.encode(user.id)), name: user.email, displayName: user.name || user.email },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }, { type: 'public-key', alg: -8 }],
      excludeCredentials: (security.passkeys || []).map(p => ({ type: 'public-key', id: p.id, transports: p.transports || [] })),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
      attestation: 'none', timeout: 300000,
    } });
  }

  if (path === '/auth/passkey/register/verify' && method === 'POST') {
    const user = await requireUser();
    const data = await body(request, 60000);
    const challenge = await takeChallenge(env, data.challengeId, 'passkey-register');
    if (challenge.userId !== user.id) throw coreError(401, 'WEBAUTHN_VERIFY', 'Phiên passkey thuộc tài khoản khác.');
    const credential = data.credential;
    const { response } = await parseClientData(request, credential, 'webauthn.create', challenge.hash);
    const attestation = cborDecode(b64urlDecode(response.attestationObject)).value;
    if (!(attestation instanceof Map) || attestation.get('fmt') !== 'none') throw coreError(400, 'WEBAUTHN_ATTESTATION', 'Chỉ hỗ trợ attestation "none"; thiết bị trả định dạng khác nên chưa lưu passkey.');
    const authData = attestation.get('authData');
    if (!(authData instanceof Uint8Array)) throw coreError(400, 'WEBAUTHN_INPUT', 'authenticatorData không hợp lệ.');
    const parsed = await parseAuthData(request, authData);
    if (!parsed.attested || authData.length < 55) throw coreError(400, 'WEBAUTHN_INPUT', 'Passkey thiếu dữ liệu khóa công khai.');
    const credIdLength = (authData[53] << 8) | authData[54];
    const credId = b64urlEncode(authData.slice(55, 55 + credIdLength));
    if (credId !== credential.id) throw coreError(401, 'WEBAUTHN_VERIFY', 'Mã passkey không khớp.');
    const { alg, jwk } = coseToJwk(cborDecode(authData, 55 + credIdLength).value);
    const existing = await readRecord(env, PASSKEY_INDEX_OWNER, credId);
    if (existing && existing.value.userId !== user.id) throw coreError(409, 'WEBAUTHN_ALREADY_LINKED', 'Passkey này đã thuộc tài khoản khác.');
    const record = { id: credId, alg, publicKeyJwk: jwk, signCount: parsed.signCount, transports: Array.isArray(credential.transports) ? credential.transports.slice(0, 8).map(t => cleanText(t, 32)) : [], label: cleanText(data.label, 80) || 'Passkey', createdAt: new Date().toISOString(), lastUsedAt: null, userVerified: parsed.userVerified };
    await updateSecurity(env, user.id, current => { current.passkeys = [...(current.passkeys || []).filter(p => p.id !== credId), record].slice(-10); return current; });
    if (!existing) await writeRecord(env, PASSKEY_INDEX_OWNER, credId, { userId: user.id }, 0);
    return json({ ok: true, passkey: { id: credId, label: record.label } });
  }

  if (path === '/auth/passkey/delete' && method === 'POST') {
    const user = await requireUser();
    const id = cleanText((await body(request, 2000)).id, 200);
    await updateSecurity(env, user.id, current => { current.passkeys = (current.passkeys || []).filter(p => p.id !== id); return current; });
    const index = await readRecord(env, PASSKEY_INDEX_OWNER, id);
    if (index?.value.userId === user.id) await deleteRecord(env, PASSKEY_INDEX_OWNER, id);
    return json({ ok: true });
  }

  if (path === '/account/delete/request' && method === 'POST') {
    const user = await requireUser();
    const data = await body(request, 2000);
    if (data.confirm !== 'DELETE' || data.backupAck !== true) throw coreError(400, 'DELETE_CONFIRM', 'Cần xác nhận đã sao lưu và gõ DELETE.');
    const full = await userById(env, user.id);
    if (supportedPassword(full.password) && !await passwordMatches(String(data.password || ''), full.password)) throw coreError(401, 'INVALID_CREDENTIALS', 'Mật khẩu không đúng; chưa lên lịch xóa.');
    const gate = await verifyDanielTotpGate(env, user.id, data.totp);
    if (gate.required && !gate.ok) throw coreError(401, gate.code, 'Tài khoản bật 2FA: nhập mã 6 số để lên lịch xóa.');
    const deletion = { status: 'pending', requestedAt: new Date().toISOString(), executeAfter: new Date(Date.now() + DELETION_WAIT_MS).toISOString(), note: 'Tài khoản dùng chung với Elio Einfach nên xóa vĩnh viễn cần admin thực hiện sau thời gian chờ; hủy được trước hạn.' };
    await updateSecurity(env, user.id, current => { current.deletion = deletion; return current; });
    return json({ ok: true, deletion });
  }

  if (path === '/account/delete/cancel' && method === 'POST') {
    const user = await requireUser();
    await body(request, 1000).catch(() => ({}));
    await updateSecurity(env, user.id, current => { current.deletion = null; return current; });
    return json({ ok: true, deletion: null });
  }

  if (path === '/report' && method === 'POST') {
    const user = await requireUser();
    const data = await body(request, 4000);
    await throttle(env, 'daniel-report:' + user.id, 20, 3600000);
    const message = cleanText(data.message, 2000);
    if (!message) throw coreError(400, 'REPORT_INPUT', 'Nội dung báo lỗi đang trống.');
    const report = { id: randomToken().slice(0, 16), userId: user.id, email: user.email, context: cleanText(data.context, 200), lang: cleanText(data.lang, 8), lessonId: cleanText(data.lessonId, 120), message, status: 'open', at: new Date().toISOString() };
    await updateAdmin(env, current => { current.bugReports = [report, ...(current.bugReports || [])].slice(0, 200); return current; });
    return json({ ok: true, id: report.id });
  }

  if (path === '/notices' && method === 'GET') {
    await requireUser();
    const admin = await getAdmin(env);
    return json({ flags: admin.flags, notices: (admin.notices || []).slice(0, 20) });
  }

  if (path === '/admin/overview' && method === 'GET') {
    await requireAdmin();
    const admin = await getAdmin(env);
    const [users, sessions, danielRows, progressRows, securityRows] = await Promise.all([
      query(env, 'SELECT COUNT(*) AS n FROM ee_users'),
      query(env, 'SELECT COUNT(*) AS n FROM sprach_core_sessions WHERE expires>?', [Date.now()]),
      query(env, `SELECT COUNT(*) AS n FROM ee_state WHERE key IN (${DANIEL_POLYGLOT_STATE_KEYS.map(() => '?').join(',')})`, DANIEL_POLYGLOT_STATE_KEYS),
      query(env, "SELECT value FROM ee_state WHERE key IN ('daniel_polyglot_progress_en','daniel_polyglot_progress_zh','daniel_polyglot_progress_de') AND length(value)<200000 LIMIT 200"),
      query(env, 'SELECT owner,value FROM ee_state WHERE key=? AND length(value)<200000 LIMIT 200', [SECURITY_KEY]),
    ]);
    const byLang = {}, topQuestions = new Map();
    let sampledErrors = 0;
    for (const row of progressRows.rows) {
      try {
        for (const error of JSON.parse(row.value).errors || []) {
          sampledErrors++;
          byLang[error.lang || '?'] = (byLang[error.lang || '?'] || 0) + 1;
          const q = String(error.q || '').slice(0, 120);
          if (q) topQuestions.set(q, (topQuestions.get(q) || 0) + 1);
        }
      } catch { /* skip malformed sample */ }
    }
    const pendingDeletions = [];
    let totpUsers = 0, passkeyUsers = 0;
    for (const row of securityRows.rows) {
      try {
        const security = JSON.parse(row.value);
        if (security.totp?.enabled) totpUsers++;
        if (security.passkeys?.length) passkeyUsers++;
        if (security.deletion?.status === 'pending') pendingDeletions.push({ userId: row.owner, ...security.deletion });
      } catch { /* skip */ }
    }
    return json({
      system: { serverTime: new Date().toISOString(), version: 2, coreEnabled: env.ELIO_CORE_ENABLED === 'true', danielEnabled: isDanielPolyglotEnabled(env), capabilities: danielCapabilities(env, request) },
      counts: { users: Number(users.rows[0]?.n || 0), activeSessions: Number(sessions.rows[0]?.n || 0), danielStateRecords: Number(danielRows.rows[0]?.n || 0), totpUsers, passkeyUsers },
      difficulty: { sampledProgressRecords: progressRows.rows.length, sampledErrors, errorsByLang: byLang, topQuestions: [...topQuestions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([question, count]) => ({ question, count })) },
      pendingDeletions, flags: admin.flags, notices: admin.notices || [], sources: admin.sources || [], deviceChecks: admin.deviceChecks || [], bugReports: admin.bugReports || [],
    });
  }

  if (path === '/admin/flags' && method === 'POST') {
    await requireAdmin();
    const data = await body(request, 4000);
    if (!data.flags || typeof data.flags !== 'object' || Array.isArray(data.flags)) throw coreError(400, 'FLAGS_INPUT', 'Cờ tính năng không hợp lệ.');
    const clean = {};
    for (const [key, value] of Object.entries(data.flags).slice(0, 30)) if (/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(key) && typeof value === 'boolean') clean[key] = value;
    const admin = await updateAdmin(env, current => { current.flags = { ...DEFAULT_FLAGS, ...current.flags, ...clean }; return current; });
    return json({ ok: true, flags: admin.flags });
  }

  if (['/admin/notices', '/admin/sources', '/admin/device-checks'].includes(path) && method === 'POST') {
    const user = await requireAdmin();
    const data = await body(request, 8000);
    const field = path.endsWith('notices') ? 'notices' : path.endsWith('sources') ? 'sources' : 'deviceChecks';
    if (data.deleteId) {
      const admin = await updateAdmin(env, current => { current[field] = (current[field] || []).filter(item => item.id !== data.deleteId); return current; });
      return json({ ok: true, [field]: admin[field] });
    }
    const item = { id: randomToken().slice(0, 16), at: new Date().toISOString(), by: user.email };
    if (field === 'notices') {
      item.title = cleanText(data.title, 160); item.body = cleanText(data.body, 1000);
      item.level = ['info', 'warn', 'maintenance'].includes(data.level) ? data.level : 'info';
      if (!item.title || !item.body) throw coreError(400, 'NOTICE_INPUT', 'Thông báo cần tiêu đề và nội dung.');
    } else if (field === 'sources') {
      item.name = cleanText(data.name, 200); item.url = cleanText(data.url, 500);
      item.license = cleanText(data.license, 200); item.scope = cleanText(data.scope, 300);
      if (!item.name) throw coreError(400, 'SOURCE_INPUT', 'Nguồn cần tên.');
      if (item.url && !/^https:\/\//.test(item.url)) throw coreError(400, 'SOURCE_INPUT', 'URL nguồn phải là https.');
    } else {
      item.device = cleanText(data.device, 160); item.result = cleanText(data.result, 40); item.notes = cleanText(data.notes, 1000);
      if (!item.device || !['pass', 'fail', 'partial'].includes(item.result)) throw coreError(400, 'DEVICE_CHECK_INPUT', 'Nghiệm thu cần thiết bị và kết quả pass/fail/partial.');
    }
    const admin = await updateAdmin(env, current => { current[field] = [item, ...(current[field] || [])].slice(0, 100); return current; });
    return json({ ok: true, item, [field]: admin[field] });
  }

  if (path === '/admin/bug-reports/resolve' && method === 'POST') {
    await requireAdmin();
    const data = await body(request, 2000);
    const status = ['open', 'fixed', 'wontfix'].includes(data.status) ? data.status : 'fixed';
    const admin = await updateAdmin(env, current => {
      const target = (current.bugReports || []).find(report => report.id === data.id);
      if (target) { target.status = status; target.resolvedAt = new Date().toISOString(); }
      return current;
    });
    return json({ ok: true, bugReports: admin.bugReports });
  }

  throw coreError(404, 'NOT_FOUND', 'API Daniel PolyGlot chưa có đường này.');
}
