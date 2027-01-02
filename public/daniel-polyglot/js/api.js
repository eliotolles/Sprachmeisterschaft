// Core gateway client for Daniel PolyGlot (existing /api/core/* + phase-2
// /api/core/daniel/*). All non-GET calls after login send X-Elio-User, matching
// the gateway account-change guard. Errors keep server code/status.
export let currentUser = null;
export const setCurrentUser = user => { currentUser = user; };
async function req(path, opts = {}) {
  const headers = { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) };
  if (currentUser && opts.method && opts.method !== 'GET') headers['X-Elio-User'] = currentUser.id;
  let res;
  try { res = await fetch(path, { credentials: 'same-origin', ...opts, headers }); }
  catch { throw new Error('Không kết nối được máy chủ (offline hoặc đang chạy bản tĩnh local).'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `Máy chủ trả ${res.status}`); e.status = res.status; e.code = data.code; throw e; }
  return data;
}
const post = (path, data = {}) => req(path, { method: 'POST', body: JSON.stringify(data) });

/* WebAuthn client helpers (base64url <-> ArrayBuffer) */
const b64urlToBuffer = value => {
  const s = String(value).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0)).buffer;
};
const bufferToB64url = buffer => {
  let bin = '';
  for (const b of new Uint8Array(buffer)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const passkeySupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;

export const api = {
  config: () => req('/api/core/config'),
  danielConfig: () => req('/api/daniel-polyglot/config'),
  capabilities: () => req('/api/core/daniel/capabilities'),
  async me() { try { const d = await req('/api/core/auth/me'); currentUser = d.user; return d.user; } catch { currentUser = null; return null; } },
  async login(email, password, totp) {
    const d = await post('/api/core/auth/login', { email, password, ...(totp ? { totp } : {}) });
    currentUser = d.user; return d.user;
  },
  async register(email, password, name) { const d = await post('/api/core/auth/register', { email, password, name }); currentUser = d.user; return d.user; },
  async googleStart({ link = false } = {}) {
    const d = await post('/api/core/auth/google/start', { returnTo: 'daniel', ...(link ? { link: true } : {}) });
    if (d.url) location.href = d.url;
  },
  async logout() { await post('/api/core/auth/logout'); currentUser = null; },
  async askWinner(systemPrompt, userPrompt) {
    const d = await post('/api/core/ai', { systemPrompt, userPrompt, purpose: 'elio_chat', jsonMode: false });
    return d.text || d.value?.reply || '';
  },
  /* account / security */
  account: () => req('/api/core/daniel/account'),
  updateProfileName: name => post('/api/core/daniel/account/profile', { name }),
  changePassword: (currentPassword, newPassword) => post('/api/core/daniel/account/password', { currentPassword, newPassword }),
  revokeOtherSessions: () => post('/api/core/daniel/account/sessions/revoke-others'),
  magicRequest: email => post('/api/core/daniel/auth/magic/request', { email }),
  async magicConsume(token, totp) {
    const d = await post('/api/core/daniel/auth/magic/consume', { token, ...(totp ? { totp } : {}) });
    currentUser = d.user; return d.user;
  },
  forgotPassword: email => post('/api/core/daniel/auth/password/forgot', { email }),
  resetPassword: (token, password) => post('/api/core/daniel/auth/password/reset', { token, password }),
  verifyEmailRequest: () => post('/api/core/daniel/auth/email/verify/request'),
  verifyEmailConsume: token => post('/api/core/daniel/auth/email/verify/consume', { token }),
  totpSetup: () => post('/api/core/daniel/auth/totp/setup'),
  totpEnable: code => post('/api/core/daniel/auth/totp/enable', { code }),
  totpDisable: (password, code) => post('/api/core/daniel/auth/totp/disable', { password, code }),
  deleteAccountRequest: data => post('/api/core/daniel/account/delete/request', data),
  deleteAccountCancel: () => post('/api/core/daniel/account/delete/cancel'),
  async passkeyRegister(label) {
    if (!passkeySupported()) throw new Error('Trình duyệt/thiết bị này không hỗ trợ passkey (WebAuthn).');
    const options = await post('/api/core/daniel/auth/passkey/register/options');
    const pk = options.publicKey;
    pk.challenge = b64urlToBuffer(pk.challenge);
    pk.user.id = b64urlToBuffer(pk.user.id);
    pk.excludeCredentials = (pk.excludeCredentials || []).map(c => ({ ...c, id: b64urlToBuffer(c.id) }));
    const credential = await navigator.credentials.create({ publicKey: pk });
    return post('/api/core/daniel/auth/passkey/register/verify', {
      challengeId: options.challengeId, label,
      credential: {
        id: credential.id, type: credential.type,
        transports: credential.response.getTransports?.() || [],
        response: {
          clientDataJSON: bufferToB64url(credential.response.clientDataJSON),
          attestationObject: bufferToB64url(credential.response.attestationObject),
        },
      },
    });
  },
  async passkeyLogin(email) {
    if (!passkeySupported()) throw new Error('Trình duyệt/thiết bị này không hỗ trợ passkey (WebAuthn).');
    const options = await post('/api/core/daniel/auth/passkey/login/options', email ? { email } : {});
    const pk = options.publicKey;
    pk.challenge = b64urlToBuffer(pk.challenge);
    pk.allowCredentials = (pk.allowCredentials || []).map(c => ({ ...c, id: b64urlToBuffer(c.id) }));
    const credential = await navigator.credentials.get({ publicKey: pk });
    const d = await post('/api/core/daniel/auth/passkey/login/verify', {
      challengeId: options.challengeId,
      credential: {
        id: credential.id, type: credential.type,
        response: {
          clientDataJSON: bufferToB64url(credential.response.clientDataJSON),
          authenticatorData: bufferToB64url(credential.response.authenticatorData),
          signature: bufferToB64url(credential.response.signature),
          userHandle: credential.response.userHandle ? bufferToB64url(credential.response.userHandle) : null,
        },
      },
    });
    currentUser = d.user; return d.user;
  },
  passkeyDelete: id => post('/api/core/daniel/auth/passkey/delete', { id }),
  reportBug: data => post('/api/core/daniel/report', data),
  notices: () => req('/api/core/daniel/notices'),
  /* admin (server enforces role) */
  adminOverview: () => req('/api/core/daniel/admin/overview'),
  adminFlags: flags => post('/api/core/daniel/admin/flags', { flags }),
  adminNotice: data => post('/api/core/daniel/admin/notices', data),
  adminSource: data => post('/api/core/daniel/admin/sources', data),
  adminDeviceCheck: data => post('/api/core/daniel/admin/device-checks', data),
  adminBugResolve: (id, status) => post('/api/core/daniel/admin/bug-reports/resolve', { id, status }),
  adminAiConfigs: () => req('/api/core/admin/ai/configs'),
  adminAiTest: id => post('/api/core/admin/ai/test', { id }),
  adminDeepl: () => req('/api/core/admin/deepl/status'),
  adminRouting: () => req('/api/core/admin/ai/routing'),
  adminUsers: () => req('/api/core/admin/users'),
  /* CAS state sync */
  getState: keys => req(`/api/core/state?keys=${encodeURIComponent(keys.join(','))}`),
  putState: (name, value, version) => req('/api/core/state', { method: 'PUT', body: JSON.stringify({ name, value, version }) }),
};
