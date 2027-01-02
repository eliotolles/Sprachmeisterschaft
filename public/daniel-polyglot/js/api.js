// Existing core gateway client. Shapes verified read-only in src/core/elio/gateway.js + ai.js + tutor.js:
//  GET  /api/core/config            -> {enabled, uiAuthEnabled, ..., version}
//  GET  /api/core/auth/me           -> {user:{id,email,name,role}} | 401
//  POST /api/core/auth/login|register {email,password,name?} -> {user} + session cookie
//  POST /api/core/auth/google/start {} -> {url};  POST /api/core/auth/logout (X-Elio-User required)
//  POST /api/core/ai {systemPrompt,userPrompt,purpose:'elio_chat',jsonMode:false} -> {text,...}
//       (all non-GET core calls after login require header X-Elio-User = user.id)
//  GET  /api/core/admin/ai/configs  -> {items:[{id,label,provider,model,enabled,...}]} (admin only)
//  GET  /api/core/admin/deepl/status-> {configured,exhausted,characterCount,characterLimit} (admin only)
export let currentUser = null;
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
export const api = {
  config: () => req('/api/core/config'),
  async me() { try { const d = await req('/api/core/auth/me'); currentUser = d.user; return d.user; } catch { currentUser = null; return null; } },
  async login(email, password) { const d = await req('/api/core/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }); currentUser = d.user; return d.user; },
  async register(email, password, name) { const d = await req('/api/core/auth/register', { method: 'POST', body: JSON.stringify({ email, password, name }) }); currentUser = d.user; return d.user; },
  async googleStart() { const d = await req('/api/core/auth/google/start', { method: 'POST', body: JSON.stringify({}) }); if (d.url) location.href = d.url; },
  async logout() { await req('/api/core/auth/logout', { method: 'POST', body: JSON.stringify({}) }); currentUser = null; },
  async askWinner(systemPrompt, userPrompt) {
    const d = await req('/api/core/ai', { method: 'POST', body: JSON.stringify({ systemPrompt, userPrompt, purpose: 'elio_chat', jsonMode: false }) });
    return d.text || d.value?.reply || '';
  },
  adminAiConfigs: () => req('/api/core/admin/ai/configs'),
  adminDeepl: () => req('/api/core/admin/deepl/status'),
  adminRouting: () => req('/api/core/admin/ai/routing'),
  getState: keys => req(`/api/core/state?keys=${encodeURIComponent(keys.join(','))}`),
  putState: (name, value, version) => req('/api/core/state', { method: 'PUT', body: JSON.stringify({ name, value, version }) }),
};
