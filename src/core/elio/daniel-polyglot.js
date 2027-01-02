// Daniel PolyGlot phase-1 edge helpers. Pure/thin: no DB, no secrets, no heavy work.
export const DANIEL_POLYGLOT_STATE_KEYS = [
  'daniel_polyglot_profile',
  'daniel_polyglot_settings',
  'daniel_polyglot_progress_en',
  'daniel_polyglot_progress_zh',
  'daniel_polyglot_progress_de',
  'daniel_polyglot_data_center',
];

export const isDanielPolyglotEnabled = env => env?.DANIEL_POLYGLOT_ENABLED !== 'false';

export function danielPolyglotConfig(env = {}) {
  return {
    ok: true,
    app: 'Daniel PolyGlot',
    version: 1,
    enabled: isDanielPolyglotEnabled(env),
    coreEnabled: env.ELIO_CORE_ENABLED === 'true',
    stateKeys: [...DANIEL_POLYGLOT_STATE_KEYS],
    features: {
      languages: ['en', 'zh', 'de'],
      embeddedVideo: true,
      dataCenter: true,
      progressCenter: true,
      winnerDrawer: true,
    },
  };
}

export function handleDanielPolyglotApi(request, env) {
  const url = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method)) return null;
  if (!['/api/daniel-polyglot/health', '/api/daniel-polyglot/config'].includes(url.pathname)) return null;
  const body = JSON.stringify(danielPolyglotConfig(env));
  return new Response(request.method === 'HEAD' ? null : body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function danielPolyglotRedirect(request) {
  const url = new URL(request.url);
  if (!['GET', 'HEAD'].includes(request.method) || url.pathname !== '/daniel-polyglot') return null;
  url.pathname = '/daniel-polyglot/';
  return Response.redirect(url.href, 308);
}
