import { handleDictionaryLookup } from './src/lib/external-dictionary.js';
import { handleParticipleLookup } from './src/lib/participle-dictionary.js';
import { listStagedElioVocabulary } from './src/lib/turso-content-api.js';
import { handleElioCore } from './src/core/elio/gateway.js';
import { runAIHealthCheck } from './src/core/elio/ai.js';
import { danielPolyglotRedirect, handleDanielPolyglotApi } from './src/core/elio/daniel-polyglot.js';
// ====================================================================
// SPRACHMEISTERSCHAFT — CLOUDFLARE WORKER EDGE RUNTIME
// Edge API Gateway for Secure Dynamic AI Model Discovery & Assets Serving
// ====================================================================

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/dictionary/lookup') return handleDictionaryLookup(request);
    if (url.pathname === '/api/dictionary/participle') return handleParticipleLookup(request);

    // Isolated migration API; disabled until explicit preview configuration.
    // It never serves or modifies the presentation assets.
    const danielApi = handleDanielPolyglotApi(request, env);
    if (danielApi) return danielApi;
    const danielRedirect = danielPolyglotRedirect(request);
    if (danielRedirect) return danielRedirect;
    if (url.pathname.startsWith('/api/core/')) return handleElioCore(request, env);

    // 0. CORS Preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        },
      });
    }

    // 1. Dynamic Admin List from Cloudflare Environment Variables / Secrets
    if (url.pathname === '/api/auth/admins' && (request.method === 'GET' || request.method === 'POST')) {
      return handleGetAdmins(request, env);
    }

    // 2. Dynamic Model Discovery Endpoint (CORS-free Edge Gateway)
    if (url.pathname === '/api/ai/discover' && request.method === 'POST') {
      return handleAiDiscover(request, env);
    }

    // 3. Dynamic Key Verification Endpoint
    if (url.pathname === '/api/ai/verify' && request.method === 'POST') {
      return handleAiVerify(request, env);
    }

    // 4. Native YouTube Playlist Parser Endpoint (CORS-free Edge Gateway)
    if (url.pathname === '/api/youtube/playlist' && (request.method === 'GET' || request.method === 'POST')) {
      return handleYoutubePlaylist(request, env);
    }

    // Read-only Elio content endpoint, disabled unless explicitly enabled in preview.
    // Never writes to Turso, never returns tokens, and never touches user data.
    if (url.pathname === '/api/content/elio-vocabulary' && request.method === 'GET') {
      if (env.ELIO_SHARED_VOCAB_ENABLED !== 'true') {
        return jsonResponse({ success: false, error: 'Shared vocabulary not enabled' }, 404);
      }
      const limit = Number(url.searchParams.get('limit') ?? 100);
      const offset = Number(url.searchParams.get('offset') ?? 0);
      try {
        const cards = await listStagedElioVocabulary(env, { limit, offset });
        return jsonResponse({ success: true, cards });
      } catch (error) {
        const invalid = error instanceof RangeError;
        return jsonResponse({ success: false, error: invalid ? 'Invalid pagination' : 'Shared vocabulary unavailable' }, invalid ? 400 : 503);
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ success: false, code: 'API_NOT_FOUND', error: 'API không tồn tại.' }, 404);
    }

    // 3. Fallback: Phục vụ toàn bộ tài nguyên Single Page Application từ thư mục dist
    // Cache: tài nguyên /assets/* của Vite có tên chứa hash nội dung nên
    // cache dài hạn an toàn (immutable, 1 năm) — lần mở sau trình duyệt
    // không cần tải lại bundle ~3 MB. Riêng index.html và trang SPA
    // fallback KHÔNG cache dài (no-cache) để sau mỗi lần deploy trình
    // duyệt luôn nhận HTML mới trỏ tới bundle mới.
    const isDanielPolyGlot = url.pathname === '/daniel-polyglot/' || url.pathname.startsWith('/daniel-polyglot/');
    let response;
    let isSpaFallback = false;
    if (isDanielPolyGlot && request.method === 'GET') {
      const danielPath = url.pathname.slice('/daniel-polyglot/'.length);
      const isKnownAsset = danielPath === '' || danielPath === 'index.html' || danielPath === 'sw.js' ||
        danielPath === 'manifest.webmanifest' || /^(?:css|js|data|icons)\//.test(danielPath);
      if (!isKnownAsset && !/\.[a-z0-9]+$/i.test(danielPath)) {
        // Assets SPA handling would otherwise return the Sprachmeisterschaft
        // shell for unknown Daniel routes.
        response = await env.ASSETS.fetch(new URL('/daniel-polyglot/', request.url));
        isSpaFallback = true;
      } else if (!isKnownAsset) {
        response = new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    }
    if (!response) response = await env.ASSETS.fetch(request);
    if (response.status === 404 && !url.pathname.startsWith('/api/') && !isDanielPolyGlot) {
      response = await env.ASSETS.fetch(new URL('/index.html', request.url));
      isSpaFallback = true;
    }
    if (request.method === 'GET' && !url.pathname.startsWith('/api/')) {
      const headers = new Headers(response.headers);
      if (url.pathname.startsWith('/assets/')) {
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (isDanielPolyGlot && (isSpaFallback || /\/(?:index\.html|sw\.js)$/.test(url.pathname))) {
        headers.set('Cache-Control', 'no-store');
      } else if (isDanielPolyGlot && /\.(?:html|js|css|json|webmanifest)$/.test(url.pathname)) {
        headers.set('Cache-Control', 'no-cache, must-revalidate');
      } else if (isDanielPolyGlot && url.pathname.endsWith('/')) {
        headers.set('Cache-Control', 'no-store');
      } else if (isSpaFallback || url.pathname === '/' || url.pathname === '/index.html') {
        headers.set('Cache-Control', 'no-cache');
      }
      response = new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
    return response;
  },

  // Lịch kiểm tra sức khỏe AI (Cloudflare Cron Trigger, xem [triggers]
  // trong wrangler.toml / wrangler.json): 6 giờ/lần, tự thử tất cả config
  // AI, tự tắt con hỏng 3 lần liên tiếp, tự bật lại khi hồi. Chạy nền
  // bằng ctx.waitUntil, không chặn request nào.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      runAIHealthCheck(env).then(
        (summary) => console.log('AI health check done', JSON.stringify(summary)),
        (error) => console.error('AI health check failed', error),
      ),
    );
  },
};

/**
 * Dynamic Admin Emails Resolver from Cloudflare Environment Variables & Secrets
 * Scans ALL environment variables matching ADMIN / OWNER / SUPERADMIN or Cloudflare KV
 */
async function handleGetAdmins(request, env) {
  try {
    const emails = new Set();

    if (env) {
      // 1. Direct env variable checks
      const knownKeys = [
        'ADMIN_EMAILS',
        'ADMIN_EMAIL',
        'ADMIN_LIST',
        'ADMINS',
        'SUPERADMIN_EMAIL',
        'SUPERADMIN_EMAILS',
        'PRIMARY_ADMIN_EMAIL',
      ];
      for (const k of knownKeys) {
        if (env[k] && typeof env[k] === 'string') {
          env[k].split(/[,;\s]+/).forEach((e) => {
            const clean = e.trim().toLowerCase();
            if (clean.includes('@')) emails.add(clean);
          });
        }
      }

      // 2. Scan ALL other env keys containing ADMIN or OWNER
      for (const [k, v] of Object.entries(env)) {
        if (typeof v === 'string' && (k.toUpperCase().includes('ADMIN') || k.toUpperCase().includes('OWNER'))) {
          v.split(/[,;\s]+/).forEach((e) => {
            const clean = e.trim().toLowerCase();
            if (clean.includes('@')) emails.add(clean);
          });
        }
      }

      // 3. Check Cloudflare KV if bound
      if (env.KV && typeof env.KV.get === 'function') {
        const raw = (await env.KV.get('ADMIN_EMAILS')) || (await env.KV.get('ADMIN_LIST'));
        if (raw) {
          raw.split(/[,;\s]+/).forEach((e) => {
            const clean = e.trim().toLowerCase();
            if (clean.includes('@')) emails.add(clean);
          });
        }
      }
    }

    // Always ensure primary admin emails are included
    [
      'dat.nguyenviet.1999@gmail.com',
      'elio.nv260399@gmail.com',
      'dat.nv260399@gmail.com',
      'dat.nguyenviet.99@gmail.com',
      'dat.uneti.1999@gmail.com',
      'dat.uneti.99@gmail.com',
      'dat.sunlife99@gmail.com',
      'admin@sprachmeisterschaft.de',
      'admin@sprach.de',
    ].forEach((e) => emails.add(e));

    return jsonResponse({
      success: true,
      source: emails.size > 2 ? 'cloudflare_env' : 'default_fallback',
      admins: Array.from(emails),
    });
  } catch (err) {
    return jsonResponse(
      {
        success: false,
        error: err.message,
        admins: ['dat.nguyenviet.1999@gmail.com', 'admin@sprachmeisterschaft.de'],
      },
      200
    );
  }
}

/**
 * Handle Model Discovery from Cloudflare Edge
 */
async function handleAiDiscover(request, env) {
  try {
    const body = await request.json();
    const { provider, apiKey, baseUrl } = body || {};

    if (!provider) {
      return jsonResponse({ success: false, error: 'Thiếu thông tin provider' }, 400);
    }

    let models = [];

    // --- 1. GOOGLE GEMINI ---
    if (provider === 'gemini') {
      if (!apiKey) return jsonResponse({ success: false, error: 'Thiếu API Key Gemini' }, 400);
      const rootUrl = baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
      const targetUrl = `${rootUrl}/models?key=${apiKey}&pageSize=100`;

      const res = await fetch(targetUrl, { method: 'GET' });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return jsonResponse({ success: false, error: `Google Gemini HTTP ${res.status}: ${txt.slice(0, 150)}` }, 400);
      }
      const data = await res.json();
      const rawList = data.models || [];

      models = rawList
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => {
          const rawName = m.name || '';
          const cleanId = rawName.startsWith('models/') ? rawName.replace('models/', '') : rawName;
          const lower = cleanId.toLowerCase();
          const isVision = lower.includes('flash') || lower.includes('pro') || lower.includes('ultra') || lower.includes('2.0') || lower.includes('2.5') || lower.includes('1.5');
          const isFree = lower.includes('flash') || lower.includes('exp');

          return {
            id: cleanId,
            rawId: m.name,
            name: m.displayName || cleanId,
            provider: 'gemini',
            desc: m.description || `Mô hình Gemini chính thức (${cleanId}).`,
            contextWindow: m.inputTokenLimit ? `${Math.round(m.inputTokenLimit / 1000)}k tokens` : '1M tokens',
            contextLimit: m.inputTokenLimit || 1048576,
            capabilities: {
              text: true,
              vision: isVision,
              audio: lower.includes('flash') || lower.includes('pro'),
              reasoning: lower.includes('thinking') || lower.includes('pro') || lower.includes('2.5'),
              json: true,
            },
            pricing: {
              prompt: 0,
              completion: 0,
              isFree: true,
              tier: isFree ? 'VERIFIED_FREE' : 'FREE_ELIGIBLE',
              note: 'Google AI Studio Free Tier (15 RPM)',
            },
            discoveredAt: new Date().toISOString(),
          };
        });
    }

    // --- 2. OPENROUTER ---
    else if (provider === 'openrouter') {
      const rootUrl = baseUrl || 'https://openrouter.ai/api/v1';
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

      const res = await fetch(`${rootUrl}/models`, { method: 'GET', headers });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return jsonResponse({ success: false, error: `OpenRouter HTTP ${res.status}: ${txt.slice(0, 150)}` }, 400);
      }
      const data = await res.json();
      const rawList = data.data || [];

      models = rawList.map((m) => {
        const pPrompt = parseFloat(m.pricing?.prompt || '0');
        const pComp = parseFloat(m.pricing?.completion || '0');
        const isFree = (m.id || '').endsWith(':free') || (pPrompt === 0 && pComp === 0);
        const lowerId = (m.id || '').toLowerCase();
        const modality = (m.architecture?.modality || '').toLowerCase();

        return {
          id: m.id,
          rawId: m.id,
          name: m.name || m.id,
          provider: 'openrouter',
          desc: m.description || `Mô hình ${m.id} trên OpenRouter.`,
          contextWindow: m.context_length ? `${Math.round(m.context_length / 1000)}k tokens` : '32k tokens',
          contextLimit: m.context_length || 32768,
          capabilities: {
            text: true,
            vision: modality.includes('image') || lowerId.includes('vision') || lowerId.includes('vl'),
            audio: modality.includes('audio') || lowerId.includes('audio'),
            reasoning: lowerId.includes('r1') || lowerId.includes('reason') || lowerId.includes('o1') || lowerId.includes('o3'),
            json: true,
          },
          pricing: {
            prompt: pPrompt,
            completion: pComp,
            isFree,
            tier: isFree ? 'VERIFIED_FREE' : 'PAID',
            note: isFree ? 'OpenRouter Free Tier (Miễn phí 100%)' : `$${pPrompt * 1000000}/1M tokens`,
          },
          releaseDate: m.created ? new Date(m.created * 1000).toISOString().split('T')[0] : null,
          discoveredAt: new Date().toISOString(),
        };
      });
    }

    // --- 3. GROQ ---
    else if (provider === 'groq') {
      if (!apiKey) return jsonResponse({ success: false, error: 'Thiếu API Key Groq' }, 400);
      const rootUrl = baseUrl || 'https://api.groq.com/openai/v1';
      const res = await fetch(`${rootUrl}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return jsonResponse({ success: false, error: `Groq HTTP ${res.status}: ${txt.slice(0, 150)}` }, 400);
      }
      const data = await res.json();
      const rawList = data.data || [];

      models = rawList.map((m) => {
        const lower = (m.id || '').toLowerCase();
        const isVision = lower.includes('vision') || lower.includes('vl');
        const isAudio = lower.includes('whisper') || lower.includes('audio');
        return {
          id: m.id,
          rawId: m.id,
          name: m.id,
          provider: 'groq',
          desc: `Groq LPU siêu tốc (${m.owned_by || 'Groq'}). Phản xạ đàm thoại tiếng Đức cực nhanh.`,
          contextWindow: m.context_window ? `${Math.round(m.context_window / 1000)}k tokens` : '128k tokens',
          contextLimit: m.context_window || 131072,
          capabilities: {
            text: !isAudio,
            vision: isVision,
            audio: isAudio,
            reasoning: lower.includes('r1') || lower.includes('reason'),
            json: true,
          },
          pricing: {
            prompt: 0,
            completion: 0,
            isFree: true,
            tier: 'FREE_ELIGIBLE',
            note: 'Groq Cloud Free Tier',
          },
          discoveredAt: new Date().toISOString(),
        };
      });
    }

    // --- 4. DEEPSEEK ---
    else if (provider === 'deepseek') {
      if (!apiKey) return jsonResponse({ success: false, error: 'Thiếu API Key DeepSeek' }, 400);
      const rootUrl = baseUrl || 'https://api.deepseek.com';
      const res = await fetch(`${rootUrl}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return jsonResponse({ success: false, error: `DeepSeek HTTP ${res.status}: ${txt.slice(0, 150)}` }, 400);
      }
      const data = await res.json();
      const rawList = data.data || [];

      models = rawList.map((m) => {
        const isR1 = (m.id || '').includes('reasoner') || (m.id || '').includes('r1');
        return {
          id: m.id,
          rawId: m.id,
          name: isR1 ? 'DeepSeek R1 (Reasoner)' : 'DeepSeek V3 (Chat)',
          provider: 'deepseek',
          desc: isR1 ? 'DeepSeek R1 mô hình tư duy suy luận chuỗi ý nghĩ.' : 'DeepSeek V3 hội thoại ngôn ngữ thông minh.',
          contextWindow: '64k tokens',
          contextLimit: 65536,
          capabilities: { text: true, vision: false, audio: false, reasoning: isR1, json: true },
          pricing: { prompt: isR1 ? 0.00055 : 0.00014, completion: isR1 ? 0.00219 : 0.00028, isFree: false, tier: 'PAID', note: 'DeepSeek API' },
          discoveredAt: new Date().toISOString(),
        };
      });
    }

    // --- 5. OPENAI / MISTRAL / CEREBRAS / TOGETHER / CUSTOM ---
    else {
      let endpoint = '';
      if (provider === 'openai') endpoint = 'https://api.openai.com/v1/models';
      else if (provider === 'mistral') endpoint = 'https://api.mistral.ai/v1/models';
      else if (provider === 'cerebras') endpoint = 'https://api.cerebras.ai/v1/models';
      else if (provider === 'together') endpoint = 'https://api.together.xyz/v1/models';
      else endpoint = `${(baseUrl || 'http://localhost:11434/v1').replace(/\/$/, '')}/models`;

      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

      const res = await fetch(endpoint, { method: 'GET', headers });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return jsonResponse({ success: false, error: `${provider.toUpperCase()} HTTP ${res.status}: ${txt.slice(0, 150)}` }, 400);
      }
      const data = await res.json();
      const rawList = data.data || (Array.isArray(data) ? data : data.models || []);

      models = rawList.map((m) => {
        const mId = m.id || m.name || 'model';
        const lower = mId.toLowerCase();
        const isFree = provider === 'cerebras' || provider === 'custom' || lower.includes('small') || lower.includes('open-');
        return {
          id: mId,
          rawId: mId,
          name: m.name || mId,
          provider,
          desc: `${provider.toUpperCase()} model: ${mId}`,
          contextWindow: '128k tokens',
          contextLimit: 131072,
          capabilities: {
            text: true,
            vision: lower.includes('vision') || lower.includes('4o') || lower.includes('4.5') || lower.includes('vl') || lower.includes('pixtral'),
            audio: lower.includes('whisper') || lower.includes('audio'),
            reasoning: lower.includes('o1') || lower.includes('o3') || lower.includes('r1') || lower.includes('reason') || lower.includes('3-7') || lower.includes('3.7'),
            json: true,
          },
          pricing: {
            prompt: isFree ? 0 : 0.001,
            completion: isFree ? 0 : 0.002,
            isFree,
            tier: isFree ? 'FREE_ELIGIBLE' : 'PAID',
            note: isFree ? `${provider.toUpperCase()} Free Tier` : 'Commercial API',
          },
          discoveredAt: new Date().toISOString(),
        };
      });
    }

    return jsonResponse({
      success: true,
      provider,
      models,
      totalCount: models.length,
      freeCount: models.filter((m) => m.pricing?.isFree).length,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse({ success: false, error: err.message || 'Lỗi xử lý phát hiện model tại Edge' }, 500);
  }
}

/**
 * Handle API Key Live Verification
 */
async function handleAiVerify(request, env) {
  try {
    const body = await request.json();
    const { provider, apiKey, baseUrl } = body || {};

    if (!provider || !apiKey) {
      return jsonResponse({ success: false, error: 'Thiếu provider hoặc apiKey' }, 400);
    }

    // Direct test call per provider
    if (provider === 'gemini') {
      const url = `${baseUrl || 'https://generativelanguage.googleapis.com/v1beta'}/models?key=${apiKey}&pageSize=1`;
      const res = await fetch(url);
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return jsonResponse({ success: false, error: `Gemini Key không hợp lệ (${res.status}): ${txt.slice(0, 150)}` }, 400);
      }
      return jsonResponse({ success: true, message: 'Google Gemini Key hợp lệ!' });
    }

    if (provider === 'openrouter') {
      const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return jsonResponse({ success: false, error: `OpenRouter Key không hợp lệ (${res.status}): ${txt.slice(0, 150)}` }, 400);
      }
      const data = await res.json();
      return jsonResponse({ success: true, message: 'OpenRouter Key hợp lệ!', info: data.data });
    }

    if (provider === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        return jsonResponse({ success: false, error: `Groq Key không hợp lệ (${res.status}): ${txt.slice(0, 150)}` }, 400);
      }
      return jsonResponse({ success: true, message: 'Groq Key hợp lệ!' });
    }

    // Default OpenAI-compatible verify
    let endpoint = 'https://api.openai.com/v1/models';
    if (provider === 'deepseek') endpoint = 'https://api.deepseek.com/models';
    else if (provider === 'mistral') endpoint = 'https://api.mistral.ai/v1/models';
    else if (provider === 'cerebras') endpoint = 'https://api.cerebras.ai/v1/models';
    else if (provider === 'custom') endpoint = `${(baseUrl || 'http://localhost:11434/v1').replace(/\/$/, '')}/models`;

    const res = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return jsonResponse({ success: false, error: `${provider.toUpperCase()} Key không hợp lệ (${res.status}): ${txt.slice(0, 150)}` }, 400);
    }
    return jsonResponse({ success: true, message: `${provider.toUpperCase()} Key hợp lệ!` });
  } catch (err) {
    return jsonResponse({ success: false, error: err.message }, 500);
  }
}

/**
 * Handle Native YouTube Playlist Parsing at Cloudflare Edge
 * Directly fetches YouTube Playlist HTML and extracts all video IDs and titles
 * Supports both YouTube lockupViewModel (modern) and playlistVideoRenderer (classic)
 */
async function handleYoutubePlaylist(request) {
  try {
    const url = new URL(request.url);
    let playlistId = url.searchParams.get('list') || url.searchParams.get('playlistId');

    if (!playlistId && request.method === 'POST') {
      try {
        const body = await request.json();
        playlistId = body?.playlistId || body?.list;
        if (!playlistId && body?.url) {
          const match = String(body.url).match(/[?&]list=([^#&?]+)/);
          if (match) playlistId = match[1];
        }
      } catch {}
    }

    if (!playlistId && url.searchParams.get('url')) {
      const match = url.searchParams.get('url').match(/[?&]list=([^#&?]+)/);
      if (match) playlistId = match[1];
    }

    if (!playlistId) {
      return jsonResponse({ success: false, error: 'Thiếu playlistId hoặc link YouTube chứa tham số list' }, 400);
    }

    // Clean playlist ID
    playlistId = playlistId.trim().replace(/^list=/, '');

    // Fetch trang playlist từ YouTube
    const ytUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
    const ytRes = await fetch(ytUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'vi,de,en;q=0.9',
      },
    });

    if (!ytRes.ok) {
      return jsonResponse({ success: false, error: 'Không thể kết nối đến YouTube hoặc playlist không công khai.' }, 502);
    }

    const html = await ytRes.text();
    const match = html.match(/var ytInitialData = ({.*?});<\/script>/s) || html.match(/ytInitialData = ({.*?});/s);

    let title = 'Playlist YouTube';
    const items = [];
    const seen = new Set();

    if (match) {
      try {
        const data = JSON.parse(match[1]);
        title = data.metadata?.playlistMetadataRenderer?.title ||
                data.header?.playlistHeaderRenderer?.title?.simpleText ||
                data.microformat?.microformatDataRenderer?.title ||
                'Playlist YouTube';

        // Đệ quy quét mọi video trong cấu trúc JSON
        function extractVideos(obj) {
          if (!obj || typeof obj !== 'object') return;

          // 1. Cấu trúc YouTube lockupViewModel (Hiện đại 2025-2026)
          if (obj.lockupViewModel) {
            const lockup = obj.lockupViewModel;
            const vTitle = lockup.metadata?.lockupMetadataViewModel?.title?.content || '';
            const endpoint = lockup.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint || {};
            const vId = endpoint.videoId || lockup.contentId;
            if (vId && !seen.has(vId) && typeof vId === 'string' && vId.length === 11) {
              seen.add(vId);
              items.push({
                id: vId,
                title: vTitle || `Tập ${items.length + 1}`,
                url: `https://www.youtube.com/watch?v=${vId}`,
              });
            }
          }

          // 2. Cấu trúc YouTube playlistVideoRenderer (Truyền thống)
          if (obj.playlistVideoRenderer) {
            const pvr = obj.playlistVideoRenderer;
            const vId = pvr.videoId;
            const vTitle = pvr.title?.runs?.[0]?.text || pvr.title?.simpleText || '';
            if (vId && !seen.has(vId) && typeof vId === 'string' && vId.length === 11) {
              seen.add(vId);
              items.push({
                id: vId,
                title: vTitle || `Tập ${items.length + 1}`,
                url: `https://www.youtube.com/watch?v=${vId}`,
              });
            }
          }

          for (const k of Object.keys(obj)) {
            extractVideos(obj[k]);
          }
        }

        extractVideos(data);
      } catch (e) {
        console.warn('Error parsing ytInitialData:', e);
      }
    }

    // Fallback regex trực tiếp nếu JSON parse chưa tìm thấy đủ
    if (items.length === 0) {
      const vidRegex = /"videoId":"([a-zA-Z0-9_-]{11})"/g;
      let m;
      while ((m = vidRegex.exec(html)) !== null) {
        const vId = m[1];
        if (!seen.has(vId) && vId.length === 11) {
          seen.add(vId);
          items.push({
            id: vId,
            title: `Tập ${items.length + 1}`,
            url: `https://www.youtube.com/watch?v=${vId}`,
          });
        }
      }
    }

    if (items.length === 0) {
      return jsonResponse({
        success: false,
        error: 'Chưa tìm thấy video nào trong playlist. Hãy kiểm tra lại link hoặc đảm bảo playlist đang ở chế độ Công khai (Public/Unlisted).',
      }, 404);
    }

    return jsonResponse({
      success: true,
      playlistId,
      title,
      total: items.length,
      items,
    });
  } catch (error) {
    return jsonResponse({ success: false, error: error.message || 'Lỗi xử lý playlist' }, 500);
  }
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json;charset=UTF-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}

